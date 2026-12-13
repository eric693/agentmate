#!/usr/bin/env node
// 從「維修排程」Google 試算表（下載成 .xlsx）匯入維修模組。
// 用法：node scripts/import-repairs.mjs --file 維修.xlsx --email 店長帳號 [--dry]
//   匯入：長租／日租物件清單 → RepairSite；維修排程主表 → RepairCase（依案件編號更新，不會重複）；
//         備品進出紀錄 → SpareLog（先刪掉之前匯入的再重新匯入）。
// 可以重複執行：同一個案件編號會更新成試算表上的最新內容。
import ExcelJS from 'exceljs';
import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const file = opt('file');
const email = opt('email');
const dry = args.includes('--dry');
if (!file || !email) {
  console.error('用法：node scripts/import-repairs.mjs --file 維修.xlsx --email 店長帳號 [--dry]');
  process.exit(1);
}

const prisma = new PrismaClient();
const SOURCE = '試算表匯入';

/** 儲存格 → 文字（處理超連結、rich text、公式結果） */
function text(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('result' in v) return text(v.result);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return text(v.text);
    if ('hyperlink' in v) return String(v.hyperlink);
    return '';
  }
  return String(v);
}
const clean = (v) => text(v).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
const oneLine = (v) => clean(v).replace(/\s*\n\s*/g, ' ').trim();

/** 試算表的日期沒有時區（exceljs 當成 UTC 讀進來），視為台北時間 */
function date(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object' && 'result' in v) return date(v.result);
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : new Date(v.getTime() - 8 * 3600000);
  const s = clean(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${(m[4] ?? '0').padStart(2, '0')}:${m[5] ?? '00'}:00+08:00`);
  m = s.match(/^(1\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/); // 民國年 115/5/22
  if (m) return new Date(`${Number(m[1]) + 1911}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T00:00:00+08:00`);
  return null;
}
function money(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Math.round(v);
  const s = clean(v).replace(/[,，NT$元\s]/g, '');
  const n = Number(s);
  return s && Number.isFinite(n) ? Math.round(n) : null;
}
const links = (v) => clean(v).split(/[\n,，\s]+/).map((s) => s.trim()).filter((s) => /^https?:\/\//.test(s));
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const normAddr = (s) => (s ?? '').replace(/\s+/g, '').replace(/臺/g, '台').replace(/^(台北市|新北市)/, '')
  .replace(/^([^區]{1,3}區)[^區巷路街段號]{1,4}里/, '$1') // 行政里
  .replace(/([0-9])段/g, (_, d) => `${CN[Number(d)]}段`).replace(/\(.*?\)|（.*?）/g, '').replace(/[Ff樓]$/, '');

const STATUS = {
  待處理: 'PENDING', 未處理: 'PENDING', 已派工: 'SCHEDULED', 派工中: 'SCHEDULED', 處理中: 'IN_PROGRESS', 維修中: 'IN_PROGRESS',
  已完工: 'DONE', 完工: 'DONE', 已完成: 'DONE', 已驗收: 'ACCEPTED', 取消: 'CANCELLED', 已取消: 'CANCELLED',
};
const URGENCY = { 高: 'HIGH', 中: 'MID', 低: 'LOW' };

function rowsOf(ws) {
  const head = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { head[i] = clean(c.value); });
  const out = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const o = {};
    head.forEach((h, i) => { if (h) o[h] = row.getCell(i).value; });
    out.push(o);
  });
  return out;
}

async function main() {
  const store = await prisma.user.findFirst({ where: { email, role: 'ADMIN' } });
  if (!store) throw new Error(`找不到店長帳號 ${email}`);
  const storeId = store.id;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = (name) => {
    const s = wb.getWorksheet(name);
    if (!s) throw new Error(`試算表缺少工作表「${name}」`);
    return s;
  };

  // ── 物件清單 ──
  const sites = [];
  for (const [sheet, kind] of [['長租物件清單', 'LONG'], ['日租物件清單', 'DAILY']]) {
    let cur = null;
    for (const r of rowsOf(ws(sheet))) {
      const name = oneLine(r['物件簡稱']);
      const room = oneLine(r['房間']);
      if (name) {
        cur = { kind, name, address: oneLine(r['完整地址']) || null, rooms: [] };
        sites.push(cur);
      }
      if (cur && room && !cur.rooms.includes(room)) cur.rooms.push(room);
    }
  }

  // ── 維修主表 ──
  const cases = [];
  const seen = new Set();
  const warn = [];
  for (const r of rowsOf(ws('維修排程主表'))) {
    let caseNo = oneLine(r['案件編號']);
    const description = clean(r['問題描述']);
    if (!caseNo || !/^[長日]-\d+$/.test(caseNo)) { if (caseNo || description) warn.push(`略過：編號「${caseNo}」格式不對`); continue; }
    let dupNote = '';
    if (seen.has(caseNo)) {
      // 試算表上同一個編號用了兩次（不同案件）：第二筆加 -2 保留下來
      let n = 2;
      while (seen.has(`${caseNo}-${n}`)) n++;
      dupNote = `試算表上與 ${caseNo} 編號重複，匯入時改為 ${caseNo}-${n}`;
      warn.push(dupNote);
      caseNo = `${caseNo}-${n}`;
    }
    seen.add(caseNo);
    const statusText = oneLine(r['處理狀態']);
    const doneAt = date(r['實際完成日期']);
    let status = STATUS[statusText] ?? (statusText ? null : doneAt ? 'DONE' : 'PENDING');
    if (!status) { warn.push(`${caseNo} 狀態「${statusText}」不認得，先設為待處理`); status = 'PENDING'; }
    const scheduledRaw = r['預計維修日期'];
    const scheduledAt = date(scheduledRaw);
    const notes = [clean(r['備註']), dupNote];
    if (scheduledRaw && !scheduledAt) notes.push(`預計維修：${oneLine(scheduledRaw)}`);
    const cost = money(r['內部成本']);
    const quote = money(r['外部報價']);
    if (r['內部成本'] != null && clean(r['內部成本']) && cost == null) notes.push(`內部成本：${oneLine(r['內部成本'])}`);
    if (r['外部報價'] != null && clean(r['外部報價']) && quote == null) notes.push(`外部報價：${oneLine(r['外部報價'])}`);
    const billedText = oneLine(r['已請款']);
    cases.push({
      caseNo, kind: caseNo.startsWith('日') ? 'DAILY' : 'LONG',
      reportedAt: date(r['通報日期']), address: oneLine(r['維修地址']) || null, location: oneLine(r['維修位置']) || null,
      description: description || '（未填問題描述）', urgency: URGENCY[oneLine(r['緊急程度'])] ?? 'MID',
      reporter: oneLine(r['通報人']) || null, reporterPhone: oneLine(r['驗收人聯絡方式']) || null, trade: oneLine(r['工種']) || null,
      assignee: oneLine(r['指派維修人員']) || null, assigneePhone: oneLine(r['維修人員聯絡方式']) || null, scheduledAt,
      status, doneAt, photos: links(r['報修照片/影片連結']), result: clean(r['維修結果說明']) || null,
      accepted: oneLine(r['房源管理單位驗收']) === '已驗收' || status === 'ACCEPTED',
      note: notes.filter(Boolean).join('\n') || null, liability: oneLine(r['費用責任歸屬']) || null, cost, quote,
      donePhotos: links(r['完工照片/影片連結']),
      billed: billedText === 'TRUE' || billedText === 'true' || billedText === '1' || billedText === '是' || r['已請款'] === true || r['已請款'] === 1,
    });
  }

  // 依地址對應物件（日租地址沒有縣市，比對時去掉縣市）
  const siteByAddr = (kind, addr) => {
    const a = normAddr(addr);
    if (!a) return null;
    return sites.find((s) => s.kind === kind && s.address && (normAddr(s.address) === a || a.includes(normAddr(s.address)) || normAddr(s.address).includes(a)))
      ?? sites.find((s) => s.address && normAddr(s.address) === a) ?? null;
  };

  // ── 備品 ──
  const spares = [];
  for (const r of rowsOf(ws('備品進出紀錄'))) {
    const name = oneLine(r['品名']);
    if (!name) continue;
    const t = oneLine(r['類型']);
    spares.push({
      name, date: date(r['登記日期']) ?? new Date(), type: /領|出/.test(t) ? 'OUT' : 'IN', category: oneLine(r['分類']) || null,
      qty: Math.max(0, Math.round(Number(text(r['數量'])) || 0)), unitPrice: money(r['單價']), taker: oneLine(r['領用人']) || null,
      location: oneLine(r['使用位置']) || null, caseNo: oneLine(r['關聯案件編號']) || null,
      note: [oneLine(r['備註']), r['領用時間'] ? `領用時間：${oneLine(r['領用時間']).slice(0, 16)}` : ''].filter(Boolean).join('；') || null,
    });
  }

  const matched = cases.filter((c) => siteByAddr(c.kind, c.address)).length;
  const byStatus = cases.reduce((m, c) => ({ ...m, [c.status]: (m[c.status] ?? 0) + 1 }), {});
  console.log(`店家：${store.storeName ?? store.name}（${email}）`);
  console.log(`物件 ${sites.length}（長租 ${sites.filter((s) => s.kind === 'LONG').length}、日租 ${sites.filter((s) => s.kind === 'DAILY').length}），房間 ${sites.reduce((t, s) => t + s.rooms.length, 0)}`);
  console.log(`案件 ${cases.length}（長 ${cases.filter((c) => c.kind === 'LONG').length}、日 ${cases.filter((c) => c.kind === 'DAILY').length}），對應到物件 ${matched}，狀態`, byStatus);
  console.log(`備品紀錄 ${spares.length}`);
  for (const w of warn) console.log('  !', w);
  if (dry) { console.log('（--dry：沒有寫入）'); return; }

  // 寫入
  const siteId = new Map();
  for (const s of sites) {
    const row = await prisma.repairSite.upsert({
      where: { storeId_kind_name: { storeId, kind: s.kind, name: s.name } },
      create: { storeId, ...s },
      update: { address: s.address, rooms: s.rooms },
    });
    siteId.set(s, row.id);
  }
  let created = 0, updated = 0;
  for (const c of cases) {
    const site = siteByAddr(c.kind, c.address);
    const data = { ...c, reportedAt: c.reportedAt ?? new Date(), siteId: site ? siteId.get(site) : null, billedAt: null };
    const before = await prisma.repairCase.findUnique({ where: { storeId_caseNo: { storeId, caseNo: c.caseNo } }, select: { id: true, billed: true, billedAt: true } });
    if (before) {
      // 系統上已標記請款的不要被試算表蓋掉
      if (before.billed && !c.billed) { data.billed = true; data.billedAt = before.billedAt; }
      await prisma.repairCase.update({ where: { id: before.id }, data });
      updated++;
    } else {
      await prisma.repairCase.create({ data: { ...data, storeId, source: SOURCE } });
      created++;
    }
  }
  await prisma.spareLog.deleteMany({ where: { storeId, note: { startsWith: '[匯入]' } } });
  await prisma.spareLog.createMany({ data: spares.map((s) => ({ ...s, storeId, note: `[匯入]${s.note ? ` ${s.note}` : ''}` })) });
  console.log(`完成：物件 ${sites.length}、案件新增 ${created}／更新 ${updated}、備品 ${spares.length}`);
}

main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
