#!/usr/bin/env node
// 匯入公司原本的 Excel：
//   長租合約.xlsx   → 租約管理（物業、房客合約、每月收租）、物業資料（房東、門禁、水電號、網路）、維修（待修事項）
//   業務報件表.xlsx → 物件（現有租賃總表、04 月募集中、下架／成交）、屋主、開發（01～03 月募集中）、成交、客戶（媒合客需）
//
// 用法：node scripts/import-sheets.mjs --email 店長帳號 [--leases 長租合約.xlsx] [--sales 業務報件表.xlsx] [--create-agents] [--dry]
//   --dry            只檢查、列出會匯入什麼，不寫入
//   --create-agents  試算表上的業務（Esther、MARCO…）在系統找不到帳號時，自動建立「停用」的業務帳號
//                    （店長到「帳號權限」設密碼、啟用後就能登入）；沒加這個參數時，業務名字記在備註
// 可以重複執行：已經匯入過的資料（同地址物件、同電話客戶、同一份合約…）會略過或更新，不會重複。
import ExcelJS from 'exceljs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const tw0 = require('../dist/services/twAddress.js');
/** 地址只有「中山區…」沒寫縣市時，依序試台北市、新北市 */
function parseTwAddress(a) {
  a = (a ?? '').replace(/^\s*台灣/, '');
  const r = tw0.parseTwAddress(a);
  if (r.city && r.district) return r;
  for (const c of ['台北市', '新北市']) { const x = tw0.parseTwAddress(`${c}${(a ?? '').replace(/^\s+/, '')}`); if (x.city === c && x.district) return x; }
  return r;
}

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const email = opt('email');
const leaseFile = opt('leases');
const salesFile = opt('sales');
const dry = args.includes('--dry');
const createAgents = args.includes('--create-agents');
if (!email || (!leaseFile && !salesFile)) {
  console.error('用法：node scripts/import-sheets.mjs --email 店長帳號 [--leases 長租合約.xlsx] [--sales 業務報件表.xlsx] [--create-agents] [--dry]');
  process.exit(1);
}
const prisma = new PrismaClient();
const SOURCE = '試算表匯入';
const warn = [];
const stat = {};
const count = (k, n = 1) => { stat[k] = (stat[k] ?? 0) + n; };

// ══ 儲存格解析 ════════════════════════════════════════════════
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
const clean = (v) => text(v).replace(/\r/g, '').replace(/[ \t　]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
const oneLine = (v) => clean(v).replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
const firstLine = (v) => clean(v).split('\n')[0].replace(/\s{2,}.*$/, '').trim();
const tw = (y, m, d) => new Date(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T00:00:00+08:00`);

/** 日期：Excel 日期（無時區，當台北日期）、2026-01-08、2026/1/8、民國 115/5/22、0109/7/1、115.05.22(五) */
function date(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object' && !(v instanceof Date) && 'result' in v) return date(v.result);
  if (v instanceof Date) return isNaN(v.getTime()) ? null : tw(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return tw(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  const s = clean(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(Number(m[1]) === 226 ? 2026 : Number(m[1]), m[2], m[3]);
  m = s.match(/^0?(1\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(Number(m[1]) + 1911, m[2], m[3]);
  m = s.match(/^0?(2\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/); // 0226/2/11 → 2026
  if (m) return valid(Number(m[1]) + 1800, m[2], m[3]);
  return null;
}
function valid(y, m, d) {
  m = Number(m); d = Number(d);
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return tw(y, m, d);
}
function int(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Math.round(v);
  if (typeof v === 'object' && 'result' in v) return int(v.result);
  const s = clean(v).replace(/[,，NT$元\s]/g, '');
  const n = Number(s);
  return s && Number.isFinite(n) ? Math.round(n) : null;
}
/** 租金＋管理費：6.9W+1250、170000+3300、5.6W含管理費(未稅)、25w、27500 */
function rentText(v) {
  const s = oneLine(v).replace(/\s/g, '');
  if (!s) return { price: null, fee: null, note: null };
  const m = s.match(/^([\d.]+)([wW萬])?(?:\+([\d.]+)([wW萬])?)?(.*)$/);
  if (!m) return { price: null, fee: null, note: `租金：${s}` };
  const num = (x, w) => (x ? Math.round(Number(x) * (w ? 10000 : 1)) : null);
  return { price: num(m[1], m[2]), fee: num(m[3], m[4]), note: m[5] ? `租金備註：${s}` : null };
}
/** 電話：只留 09 開頭手機或市話數字；「加賴」等文字放備註 */
function phoneOf(v) {
  const s = oneLine(v);
  const d = s.replace(/[^\d#]/g, '');
  if (/^09\d{8}/.test(d)) return { phone: d.slice(0, 10), note: d.length > 10 ? `電話：${s}` : null };
  if (/^9\d{8}$/.test(d)) return { phone: `0${d}`, note: null };
  if (/^0\d{7,9}/.test(d)) return { phone: d.split('#')[0], note: d.includes('#') ? `電話：${s}` : null };
  return { phone: null, note: s ? `電話：${s}` : null };
}
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** 地址比對用：去縣市、行政區、括號、空白，段數轉國字，F→樓，- → 之 */
function addrKey(a) {
  return (a ?? '').replace(/\s+/g, '').replace(/臺/g, '台').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\(.*?\)|（.*?）/g, '').replace(/^(台北市|新北市|桃園市|基隆市)/, '').replace(/^[^區路街]{1,3}區/, '')
    .replace(/([0-9])段/g, (_, d) => `${CN[Number(d)]}段`).replace(/(\d+)[Ff]/g, '$1樓').replace(/樓-/g, '樓之').replace(/樓$/, '');
}

// ══ 工作表讀取 ════════════════════════════════════════════════
function table(ws) {
  const head = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { head[i] = clean(c.value).replace(/\s+/g, ''); });
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const cells = [];
    for (let i = 1; i <= Math.max(head.length, 20); i++) cells[i] = row.getCell(i).value;
    if (cells.filter((c) => clean(c)).length < 2) return;
    rows.push({ n, cells, get: (name, nth = 0) => { let k = -1; for (let i = 1; i < head.length; i++) if (head[i] === name && ++k === nth) return cells[i]; return null; } });
  });
  return rows;
}

// ══ 業務名字 → 帳號 ═══════════════════════════════════════════
const AGENT_EN = { esther: 'Esther', vicky: 'Vicky', vick: 'Vicky', marco: 'Marco', leo: 'Leo', michael: 'Michael', jeff: 'Jeff', bill: 'Bill', yang: 'Yang' };
const agentInfo = new Map(); // en → { en, zh }
function agentKey(raw) {
  const s = oneLine(raw);
  if (!s) return null;
  const en = (s.match(/[A-Za-z]+/g) ?? []).map((x) => x.toLowerCase()).find((x) => AGENT_EN[x]);
  if (!en) return null;
  const key = AGENT_EN[en];
  const zh = (s.match(/[一-鿿]{2,3}/) ?? [])[0];
  const cur = agentInfo.get(key) ?? { en: key, zh: null };
  if (zh && !cur.zh) cur.zh = zh;
  agentInfo.set(key, cur);
  return key;
}
const agentLabel = (key) => { const a = agentInfo.get(key); return a ? (a.zh ? `${a.zh} ${a.en}` : a.en) : ''; };

// ══ 主程式 ═══════════════════════════════════════════════════
async function main() {
  const store = await prisma.user.findFirst({ where: { email, role: 'ADMIN' } });
  if (!store) throw new Error(`找不到店長帳號 ${email}`);
  const storeId = store.id;
  console.log(`店家：${store.storeName ?? store.name}（${email}）${dry ? '　【--dry 只檢查，不寫入】' : ''}\n`);

  const plan = { sales: null, leases: null };
  if (salesFile) plan.sales = await readSales(salesFile);
  if (leaseFile) plan.leases = await readLeases(leaseFile);

  // 業務帳號對應
  const staff = await prisma.user.findMany({ where: { OR: [{ id: storeId }, { ownerId: storeId }] }, select: { id: true, name: true, email: true, active: true } });
  const agentId = new Map();
  for (const [key, a] of agentInfo) {
    const hit = staff.find((u) => u.name.toLowerCase().includes(a.en.toLowerCase()) || (a.zh && u.name.includes(a.zh)));
    if (hit) agentId.set(key, hit.id);
  }
  const missing = [...agentInfo.keys()].filter((k) => !agentId.has(k));
  console.log(`業務：${[...agentInfo.keys()].map((k) => `${agentLabel(k)}${agentId.has(k) ? '（已有帳號）' : ''}`).join('、') || '—'}`);
  if (missing.length) console.log(createAgents ? `  → 會建立停用的業務帳號：${missing.map(agentLabel).join('、')}` : `  → 系統沒有這些業務的帳號：${missing.map(agentLabel).join('、')}（加 --create-agents 自動建立；沒建立時業務名字記在備註）`);

  if (plan.sales) printSales(plan.sales);
  if (plan.leases) printLeases(plan.leases);
  for (const w of warn) console.log('  !', w);
  if (dry) { console.log('\n（--dry：沒有寫入）'); return; }

  if (createAgents) {
    for (const key of missing) {
      const a = agentInfo.get(key);
      let account = a.en.toLowerCase();
      for (let i = 2; await prisma.user.findUnique({ where: { email: account } }); i++) account = `${a.en.toLowerCase()}${i}`;
      const u = await prisma.user.create({
        data: {
          email: account, name: agentLabel(key), role: 'STAFF', ownerId: storeId, active: false,
          password: await bcrypt.hash(crypto.randomBytes(18).toString('base64url'), 10),
          permissions: ['dashboard', 'prospects', 'listings', 'owners', 'clients', 'showings', 'offers', 'deals'],
        },
      });
      agentId.set(key, u.id);
      count('建立業務帳號');
      console.log(`  建立業務帳號 ${u.name}（帳號 ${account}，停用中）`);
    }
  }
  const ctx = { storeId, agentId, adminId: store.id };
  if (plan.sales) await writeSales(ctx, plan.sales);
  if (plan.leases) await writeLeases(ctx, plan.leases);
  console.log('\n完成：', JSON.stringify(stat));
}

// ══ 業務報件表 ═══════════════════════════════════════════════
const PTYPE = [
  [/店鋪|店面/, 'STORE'], [/獨立套房|套房|雅房/, 'SUITE'], [/廠辦|商辦|辦公|商用/, 'OFFICE'], [/廠房|倉庫/, 'FACTORY'],
  [/透天/, 'TOWNHOUSE'], [/華廈/, 'MANSION'], [/公寓/, 'APARTMENT'], [/電梯|大樓/, 'BUILDING'],
];
const ptypeOf = (...xs) => { for (const x of xs) for (const [re, t] of PTYPE) if (re.test(x ?? '')) return t; return null; };
const layoutOf = (s) => { const m = (s ?? '').match(/(\d)房(?:(\d)廳)?(?:(\d)衛)?/); return m ? { rooms: Number(m[1]), livingRooms: m[2] ? Number(m[2]) : null, bathrooms: m[3] ? Number(m[3]) : null } : {}; };
const KEY_WORDS = /屋主開門|聯繫業務|磁扣|磁釦|鑰匙|KEY|管理室|代理人/i;
const OA_WORDS = /line\s*oa|忘記了/i;
function keyOf(s) {
  if (!s) return { keyStatus: 'NONE', keyNote: null };
  if (/密碼|磁扣|磁釦/.test(s)) return { keyStatus: 'CODE_LOCK', keyNote: s };
  if (/有KEY|業務有鑰匙|有鑰匙/i.test(s)) return { keyStatus: 'IN_STORE', keyNote: s };
  return { keyStatus: 'NONE', keyNote: s === '屋主開門' ? '約屋主開門' : s };
}
const mandateOf = (s) => (/專任/.test(s ?? '') ? 'EXCLUSIVE' : s ? 'GENERAL' : null);

function listingFrom(src, f) {
  const cityDist = f.city && f.district ? { city: f.city.replace('臺', '台'), district: f.district } : parseTwAddress(f.address);
  if (!cityDist.city || !cityDist.district) { const p = parseTwAddress(f.address); cityDist.city ||= p.city; cityDist.district ||= p.district; }
  const rent = rentText(f.rent);
  const lay = layoutOf(f.layout);
  const ph = phoneOf(f.phone);
  const notes = [
    `【${src}】`, rent.note, /口頭/.test(f.contract ?? '') ? `合約型態：${f.contract}` : null, f.priority ? `優先狀態：${f.priority}` : null,
    f.adStatus ? `狀態：${f.adStatus}` : null, f.note ? `備註：${f.note}` : null, f.oa ? `公司 LINE@：${f.oa}` : null, ph.note,
    f.agentRaw && !f.agentKey ? `開發：${f.agentRaw}` : null,
  ].filter(Boolean);
  const road = addrKey(f.address).replace(/\d.*$/, '') || f.address;
  return {
    src, addr: addrKey(f.address), address: f.address, city: cityDist.city, district: cityDist.district,
    title: `${cityDist.district ?? ''}${road} ${f.layout && /房|套房|店/.test(f.layout) ? f.layout : f.building ?? ''}`.trim().slice(0, 60),
    status: f.status, price: rent.price, managementFee: rent.fee, buildingPing: f.ping ? Number(String(f.ping).match(/[\d.]+/)?.[0]) || null : null,
    propertyType: ptypeOf(f.layout, f.building) ?? 'BUILDING', ...lay,
    mandateType: mandateOf(f.contract), mandateStart: date(f.start), mandateEnd: date(f.end),
    ...keyOf(f.key), agentKey: f.agentKey, ownerName: f.owner || null, ownerPhone: ph.phone, notes,
  };
}

async function readSales(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = (n) => wb.getWorksheet(n);
  const out = { listings: [], prospects: [], deals: [], clients: [], skipped: [] };

  // 物件：現有租賃總表（主檔）→ 04 月募集中 → 下架、成交
  const seen = new Map();
  const addListing = (l) => {
    if (!l.addr) return;
    const prev = seen.get(l.addr);
    if (prev) { prev.notes.push(`（也出現在「${l.src}」）`); return; }
    seen.set(l.addr, l);
    out.listings.push(l);
  };
  for (const [sheet, base] of [['現有租賃總表', 'ACTIVE'], ['04月募集中', 'ACTIVE']]) {
    if (!ws(sheet)) continue;
    for (const r of table(ws(sheet))) {
      const address = oneLine(r.get('地址'));
      if (!address) { out.skipped.push(`${sheet} 第 ${r.n} 列沒有地址`); continue; }
      const agentRaw = oneLine(r.get('開發專員'));
      addListing(listingFrom(sheet, {
        city: oneLine(r.get('縣市')), district: oneLine(r.get('行政區')), address, contract: oneLine(r.get('合約型態')), rent: r.get('租金+管理費'),
        ping: oneLine(r.get('坪數')), adStatus: oneLine(r.get('狀態')), priority: oneLine(r.get('優先狀態')), layout: oneLine(r.get('房型', 0)), building: oneLine(r.get('房型', 1)),
        start: r.get('委託日'), end: r.get('委託結束日'), agentRaw, agentKey: agentKey(agentRaw), owner: oneLine(r.get('屋主')), phone: r.get('電話'),
        key: oneLine(r.get('鑰匙')), note: oneLine(r.get('備註')), oa: oneLine(r.get('公司@oa')), status: base,
      }));
    }
  }
  if (ws('05月募集中')) {
    const rows = table(ws('05月募集中'));
    const noAddr = rows.filter((r) => !oneLine(r.get('地址')));
    if (noAddr.length) out.skipped.push(`05月募集中 ${noAddr.length} 列沒有地址、屋主、電話（只有行政區和房型），無法建立物件`);
    for (const r of rows.filter((x) => oneLine(x.get('地址')))) {
      const agentRaw = oneLine(r.get('開發專員'));
      addListing(listingFrom('05月募集中', { city: oneLine(r.get('縣市')), district: oneLine(r.get('行政區')), address: oneLine(r.get('地址')), agentRaw, agentKey: agentKey(agentRaw), status: 'ACTIVE', layout: oneLine(r.get('房型', 0)), building: oneLine(r.get('房型', 1)) }));
    }
  }
  if (ws('下架、成交')) {
    // 這張表有幾列是從別的表貼過來、欄位錯位，所以 G 欄以後依內容判斷
    for (const r of table(ws('下架、成交'))) {
      const c = r.cells.map((x) => oneLine(x));
      const address = c[3];
      if (!address) continue;
      const st = c[6];
      const f = { city: c[1], district: c[2], address, contract: c[4], rent: r.cells[5], status: /賀成交/.test(st) ? 'CLOSED' : 'WITHDRAWN', note: [] };
      if (/同行成交|未知/.test(st)) f.note.push(st);
      let afterAgent = false;
      const dates = [];
      for (let i = 7; i <= 18; i++) {
        const v = c[i];
        const raw = r.cells[i];
        if (!v) continue;
        if (date(raw) || /^\d{6,8}$|^\d{4,5}\/\d{1,2}$/.test(v)) { const d = date(raw); if (d) dates.push(d); else f.note.push(`開始日：${v}`); continue; }
        const ak = agentKey(v);
        if (ak || /^BILL$/i.test(v)) { f.agentKey = ak; f.agentRaw = v; afterAgent = true; continue; }
        if (/\d房|店鋪|獨立套房|^其他$/.test(v) && !f.layout) { f.layout = v; continue; }
        if (/電梯|公寓|透天|大樓|華廈/.test(v) && !f.building) { f.building = v; continue; }
        if (/^廣告中$|房\d廳/.test(v)) continue;
        if (OA_WORDS.test(v)) { f.oa = v; continue; }
        if (KEY_WORDS.test(v)) { if (!f.key) f.key = v; continue; }
        if (/^[\d\-#\s]{8,}$/.test(v) || /^加賴$/.test(v)) { if (!f.phone) f.phone = v; continue; }
        if (afterAgent && !f.owner && v.length <= 8) { f.owner = v; continue; }
        f.note.push(v);
      }
      f.start = dates[0] ? dates[0].toISOString() : null;
      f.end = dates[1] ? dates[1].toISOString() : null;
      f.note = f.note.join('；');
      const l = listingFrom('下架、成交', f);
      l.mandateStart = dates[0] ?? null;
      l.mandateEnd = dates[1] ?? null;
      const prev = seen.get(l.addr);
      if (prev) { prev.status = l.status; prev.notes.push(`（下架、成交表：${st}）`); } else addListing(l);
    }
  }

  // 開發：01～03 月募集中（同一地址或電話合併成一筆，每個月的紀錄變成追蹤紀錄）
  const pBy = new Map();
  for (const sheet of ['01月募集中', '02月募集中', '03月募集中']) {
    if (!ws(sheet)) continue;
    for (const r of table(ws(sheet))) {
      const address = oneLine(r.get('地址'));
      const ph = phoneOf(r.get('電話'));
      const owner = oneLine(r.get('屋主(聯絡人)'));
      if (!address && !ph.phone) continue;
      const k = addrKey(address) || `tel:${ph.phone}`;
      const agentRaw = oneLine(r.get('業務'));
      const when = date(r.get('日期'));
      const mandate = oneLine(r.get('屋主委託'));
      const level = oneLine(r.get('分層處理'));
      const result = oneLine(r.get('結果'));
      const note = oneLine(r.get('備註'));
      const link = oneLine(r.get('連結網址'));
      const status = /已上架|完成代租委託|^一般委託$/.test(`${result}|${mandate}`) ? 'SIGNED'
        : /屋主拒絕|屋主自租|同業出租|不委託|自租|有代管/.test(`${result}|${mandate}`) && !/可介紹/.test(result) ? 'LOST'
          : /已約拍照|已拍照/.test(result) ? 'VISITED' : mandate || result ? 'CONTACTING' : 'NEW';
      const log = [`${sheet}`, mandate && `屋主委託：${mandate}`, level && `分層：${level}`, result && `結果：${result}`, note && `備註：${note}`, ph.note].filter(Boolean).join('；');
      const b = oneLine(r.get('建築物類型'));
      const lay = oneLine(r.get('房屋類型'));
      let p = pBy.get(k);
      if (!p) {
        const cd = parseTwAddress(address);
        p = {
          key: k, addr: addrKey(address), address: address || null, city: cd.city, district: cd.district, ownerName: owner || '屋主', phone: ph.phone,
          propertyType: ptypeOf(lay, b), expectedPrice: int(r.get('租金')), source: oneLine(r.get('來源')) || null, agentKey: agentKey(agentRaw), agentRaw,
          createdAt: when, links: [], logs: [], layout: lay, building: b,
        };
        pBy.set(k, p);
        out.prospects.push(p);
      }
      p.status = status;
      p.lastAt = when ?? p.lastAt;
      if (link && !p.links.includes(link)) p.links.push(link);
      p.logs.push({ at: when, content: log });
    }
  }

  // 成交紀錄
  if (ws('業務成交紀錄表')) {
    for (const r of table(ws('業務成交紀錄表'))) {
      const address = oneLine(r.get('地址'));
      const signedAt = date(r.get('簽約日'));
      const rent = int(r.get('租金'));
      if (!address || !signedAt) { if (address || rent) out.skipped.push(`業務成交紀錄表 第 ${r.n} 列缺地址或簽約日`); continue; }
      const devRaw = oneLine(r.get('開發方'));
      const saleRaw = oneLine(r.get('銷售方'));
      const sellerFee = int(r.get('房東-服務費')) ?? 0;
      let buyerFee = int(r.get('房客-服務費')) ?? 0;
      const total = int(r.get('成交總傭收'));
      const notes = [];
      if (total != null && total !== sellerFee + buyerFee) notes.push(`成交總傭收 ${total.toLocaleString()}（房東 ${sellerFee.toLocaleString()}＋房客 ${buyerFee.toLocaleString()}）`);
      if (!sellerFee && !buyerFee && total) buyerFee = total;
      const manage = oneLine(r.get('是否代管＋500'));
      if (manage) notes.push(`代管＋500：${manage}`);
      const remark = oneLine(r.get('備註'));
      if (remark) notes.push(remark);
      if (!agentKey(devRaw) && devRaw) notes.push(`開發方：${devRaw}`);
      if (!agentKey(saleRaw) && saleRaw) notes.push(`銷售方：${saleRaw}`);
      out.deals.push({ no: oneLine(r.get('項目')), address, addr: addrKey(address), signedAt, rent, sellerFee, buyerFee, dev: agentKey(devRaw), devRaw, sale: agentKey(saleRaw), saleRaw, contract: oneLine(r.get('合約型態')), note: notes.join('；') || null });
    }
  }

  // 客戶：媒合客需
  if (ws('媒合客需')) {
    for (const r of table(ws('媒合客需'))) {
      const name = oneLine(r.get('客戶貴姓'));
      if (!name) continue;
      const ph = phoneOf(r.get('手機'));
      const agentRaw = oneLine(r.get('業務'));
      const types = oneLine(r.get('物件類型'));
      const seenHouse = oneLine(r.get('是否賞屋過'));
      out.clients.push({
        name, phone: ph.phone, agentKey: agentKey(agentRaw), createdAt: date(r.get('日期')),
        cities: oneLine(r.get('縣市')) ? [oneLine(r.get('縣市')).replace('臺', '台')] : [],
        districts: oneLine(r.get('行政區')).split(/[,，、\s]+/).filter(Boolean),
        propertyTypes: /套房|雅房/.test(types) ? ['SUITE'] : [], roomsMin: Number(types.match(/(\d)/)?.[1]) || null,
        requirement: [types && `物件類型：${types}`, oneLine(r.get('備註特別需求'))].filter(Boolean).join('；') || null,
        note: [`【媒合客需】詢問物件：${oneLine(r.get('訊問物件')) || '—'}`, seenHouse && `賞屋：${seenHouse}`, oneLine(r.get('是否加入@line')) === '是' ? '已加入 LINE@' : null, ph.note, !ph.phone ? '原表沒有手機' : null].filter(Boolean).join('；'),
        status: /成交/.test(seenHouse) ? 'CLOSED' : 'ACTIVE', lineOa: oneLine(r.get('是否加入@line')) === '是',
      });
    }
  }
  return out;
}

function printSales(s) {
  const by = (arr, f) => arr.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] ?? 0) + 1 }), {});
  console.log('\n── 業務報件表 ──');
  console.log(`物件 ${s.listings.length}：`, by(s.listings, (l) => `${l.src}/${l.status}`));
  console.log(`  有屋主 ${s.listings.filter((l) => l.ownerName).length}、有租金 ${s.listings.filter((l) => l.price).length}、縣市行政區判斷不到 ${s.listings.filter((l) => !l.city || !l.district).length}`);
  console.log(`開發 ${s.prospects.length}（原始 ${s.prospects.reduce((t, p) => t + p.logs.length, 0)} 列，同地址／電話合併）：`, by(s.prospects, (p) => p.status));
  const linked = s.prospects.filter((p) => p.addr && s.listings.some((l) => l.addr === p.addr)).length;
  console.log(`  其中 ${linked} 筆已有對應物件（狀態改為「已簽委託」）`);
  const dl = s.deals.filter((d) => s.listings.some((l) => l.addr === d.addr)).length;
  console.log(`成交 ${s.deals.length}（對應到物件 ${dl}，其餘建立「已成交」物件），服務費合計 ${s.deals.reduce((t, d) => t + d.sellerFee + d.buyerFee, 0).toLocaleString()}`);
  console.log(`客戶 ${s.clients.length}（沒有手機 ${s.clients.filter((c) => !c.phone).length}）`);
  for (const x of s.skipped) console.log('  略過：', x);
}

async function writeSales(ctx, s) {
  const { storeId, agentId } = ctx;
  const aid = (k) => (k ? agentId.get(k) ?? null : null);
  const existing = await prisma.listing.findMany({ where: { storeId }, select: { id: true, address: true, code: true } });
  const byAddr = new Map(existing.map((l) => [addrKey(l.address), l.id]));
  const codes = existing.filter((l) => l.code.startsWith('R')).map((l) => Number(l.code.slice(1)) || 0);
  let nextR = codes.length ? Math.max(...codes) + 1 : 1;
  const owners = await prisma.owner.findMany({ where: { storeId }, select: { id: true, name: true, phone: true } });

  async function ownerFor(name, phone) {
    if (!name) return null;
    const hit = owners.find((o) => (phone && o.phone.replace(/\D/g, '') === phone) || (!phone && o.name === name && !o.phone));
    if (hit) return hit.id;
    const o = await prisma.owner.create({ data: { storeId, name, phone: phone ?? '', note: `【${SOURCE}】${phone ? '' : '原表沒有電話'}` } });
    owners.push(o);
    count('屋主');
    return o.id;
  }
  async function createListing(l) {
    const ownerId = await ownerFor(l.ownerName, l.ownerPhone);
    const row = await prisma.listing.create({
      data: {
        storeId, code: `R${String(nextR++).padStart(4, '0')}`, dealType: 'RENT', propertyType: l.propertyType, status: l.status,
        title: l.title || l.address, city: l.city ?? '台北市', district: l.district ?? '', address: l.address,
        price: l.price, managementFee: l.managementFee, buildingPing: l.buildingPing, rooms: l.rooms ?? null, livingRooms: l.livingRooms ?? null, bathrooms: l.bathrooms ?? null,
        mandateType: l.mandateType, mandateStart: l.mandateStart, mandateEnd: l.mandateEnd, keyStatus: l.keyStatus, keyNote: l.keyNote,
        ownerId, agentId: aid(l.agentKey), publicToken: crypto.randomBytes(12).toString('base64url'), published: l.status === 'ACTIVE',
        createdAt: l.mandateStart ?? undefined,
      },
    });
    const agentNote = l.agentKey && !aid(l.agentKey) ? `開發：${agentLabel(l.agentKey)}` : null;
    await prisma.followUp.create({ data: { storeId, listingId: row.id, userId: ctx.adminId, method: '其他', content: [...l.notes, agentNote].filter(Boolean).join('\n') } });
    byAddr.set(l.addr, row.id);
    count('物件');
    return row.id;
  }

  for (const l of s.listings) {
    if (byAddr.has(l.addr)) { count('物件（已存在略過）'); continue; }
    await createListing(l);
  }

  // 開發
  const prospects = await prisma.prospect.findMany({ where: { storeId }, select: { address: true, phone: true } });
  const pKeys = new Set(prospects.map((p) => addrKey(p.address) || `tel:${p.phone}`));
  for (const p of s.prospects) {
    if (pKeys.has(p.key)) { count('開發（已存在略過）'); continue; }
    const lastLog = p.logs[p.logs.length - 1];
    const row = await prisma.prospect.create({
      data: {
        storeId, agentId: aid(p.agentKey), ownerName: p.ownerName, phone: p.phone, dealType: 'RENT', propertyType: p.propertyType,
        city: p.city, district: p.district, address: p.address, expectedPrice: p.expectedPrice, source: p.source, status: p.status,
        lastContactAt: lastLog?.at ?? null, listingId: p.addr ? byAddr.get(p.addr) ?? null : null,
        ...(p.addr && byAddr.has(p.addr) ? { status: 'SIGNED' } : {}),
        note: [`【${SOURCE}】${[p.layout, p.building].filter(Boolean).join(' ')}`, ...p.links, p.agentKey && !aid(p.agentKey) ? `業務：${agentLabel(p.agentKey)}` : null].filter(Boolean).join('\n'),
        createdAt: p.createdAt ?? undefined,
      },
    });
    for (const g of p.logs) await prisma.prospectLog.create({ data: { prospectId: row.id, userId: aid(p.agentKey), method: '其他', content: g.content, createdAt: g.at ?? undefined } });
    pKeys.add(p.key);
    count('開發');
  }

  // 成交
  for (const d of s.deals) {
    let listingId = byAddr.get(d.addr);
    if (!listingId) {
      const cd = parseTwAddress(d.address);
      listingId = await createListing({
        src: '業務成交紀錄表', addr: d.addr, address: d.address, city: cd.city, district: cd.district, title: `${cd.district ?? ''}${d.addr.replace(/\d.*$/, '')} 成交`.trim(),
        status: 'CLOSED', price: d.rent, propertyType: 'BUILDING', mandateType: mandateOf(d.contract), mandateStart: null, mandateEnd: null,
        keyStatus: 'NONE', keyNote: null, agentKey: d.dev ?? d.sale, notes: [`【業務成交紀錄表】合約型態：${d.contract || '—'}`],
      });
    } else {
      await prisma.listing.update({ where: { id: listingId }, data: { status: 'CLOSED' } });
    }
    const dup = await prisma.deal.findFirst({ where: { storeId, listingId, signedAt: d.signedAt, price: d.rent ?? 0 } });
    if (dup) { count('成交（已存在略過）'); continue; }
    const fee = d.sellerFee + d.buyerFee;
    const parts = d.dev && d.sale && d.dev !== d.sale ? [[d.dev, '開發', 50], [d.sale, '銷售', 50]]
      : d.dev && d.sale ? [[d.sale, '開發＋銷售', 100]]
        : [[d.sale ?? d.dev ?? null, d.sale ? '銷售' : '開發', 100]];
    const splits = parts.map(([k, role, pct]) => ({ userId: aid(k), role: String(role).slice(0, 10), percent: pct, amount: Math.round((fee * Number(pct)) / 100) }));
    splits[0].amount += fee - splits.reduce((t, x) => t + x.amount, 0);
    const names = parts.map(([k]) => (k && !aid(k) ? agentLabel(k) : null)).filter(Boolean);
    await prisma.deal.create({
      data: {
        storeId, listingId, dealType: 'RENT', price: d.rent ?? 0, signedAt: d.signedAt, stage: 'HANDED_OVER', handoverAt: d.signedAt,
        sellerFee: d.sellerFee, buyerFee: d.buyerFee, note: [`【${SOURCE}】項目 ${d.no}`, d.note, names.length ? `業務：${names.join('、')}` : null].filter(Boolean).join('；'),
        splits: { create: splits },
      },
    });
    count('成交');
  }

  // 客戶
  const clients = await prisma.client.findMany({ where: { storeId }, select: { name: true, phone: true } });
  for (const c of s.clients) {
    if (clients.some((x) => (c.phone && x.phone.replace(/\D/g, '') === c.phone) || (!c.phone && x.name === c.name && !x.phone))) { count('客戶（已存在略過）'); continue; }
    await prisma.client.create({
      data: {
        storeId, name: c.name, phone: c.phone ?? '', dealType: 'RENT', grade: 'B', status: c.status, source: '媒合客需表',
        cities: c.cities, districts: c.districts, propertyTypes: c.propertyTypes, roomsMin: c.roomsMin, requirement: c.requirement,
        note: [c.note, c.agentKey && !aid(c.agentKey) ? `業務：${agentLabel(c.agentKey)}` : null].filter(Boolean).join('；'),
        agentId: aid(c.agentKey), createdAt: c.createdAt ?? undefined, lastContactAt: c.createdAt,
      },
    });
    clients.push({ name: c.name, phone: c.phone ?? '' });
    count('客戶');
  }
}

// ══ 長租合約 ═════════════════════════════════════════════════
const siteName = (s) => oneLine(s).replace(/\(.*?\)|（.*?）|[*＊]/g, '').replace(/汀州/g, '汀洲').replace(/保建/g, '保健').replace(/\s/g, '');
const COMPANY = /^(沐築|旻哥|公司|辦公室|地下室)$/;
const kindOf = (cat) => (/包租/.test(cat) ? '包租' : /代管/.test(cat) ? '代管' : '其他');
function landlordOf(cat) {
  const m = cat.match(/代管\s*[（(]\s*([^）)可不]+?)\s*[）)]/);
  if (m) return m[1].trim();
  if (/旻哥母親/.test(cat)) return '旻哥母親';
  return null;
}
function payCycleOf(s) {
  if (/年繳/.test(s)) return { payCycle: 'YEARLY', payDay: null };
  if (/季繳/.test(s)) return { payCycle: 'QUARTERLY', payDay: null };
  const d = Number((s.match(/(\d{1,2})\s*號/) ?? [])[1]);
  return { payCycle: 'MONTHLY', payDay: d >= 1 && d <= 31 ? d : null };
}
/** 收租欄：日期 → 已收；年繳／季繳 → 已預收；X → 不收；其他文字 → 備註 */
function paymentOf(raw, y, m) {
  const v = oneLine(raw);
  if (!v) return null;
  const d = date(raw);
  if (d) {
    // 打成「12/24」時 Excel 自動補今年 → 一月份欄位出現同年 12 月，其實是前一年 12 月預繳
    let paidAt = d;
    const colStart = tw(y, m, 1);
    if (paidAt.getTime() - colStart.getTime() > 120 * 86400000) paidAt = new Date(paidAt.getTime() - 365 * 86400000);
    return { status: 'PAID', paidAt, note: null };
  }
  if (/^x$/i.test(v)) return { status: 'SKIP', paidAt: null, note: null };
  if (/年繳|季繳/.test(v)) return { status: 'PREPAID', paidAt: null, note: v === '年繳' || v === '季繳' ? null : v };
  return { status: 'NOTE', paidAt: null, note: v };
}

async function readLeases(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = (n) => wb.getWorksheet(n);
  const out = { sites: new Map(), leases: [], repairs: [], skipped: [], year: null };
  const site = (name, address, kind = 'LONG') => {
    const n = siteName(name);
    if (!n) return null;
    const k = `${kind}|${n}`;
    let s = out.sites.get(k);
    if (!s) { s = { name: n, kind, address: null, rooms: [], access: new Set(), utility: [], note: [], landlord: null, manageType: null }; out.sites.set(k, s); }
    const extra = oneLine(name).match(/\((.*?)\)|（(.*?)）/);
    if (extra) s.access.add(extra[1] ?? extra[2]);
    if (address && !s.address) s.address = firstLine(address);
    return s;
  };
  /** 對到既有物業（可限定長租／日租）：同名 → 其中一個是另一個的開頭（汀洲 ↔ 汀洲路）→ 前兩字相同；回傳所有符合的 */
  const findSites = (label, kind) => {
    const n = siteName(label);
    if (!n) return [];
    const all = [...out.sites.values()].filter((s) => !kind || s.kind === kind);
    const exact = all.filter((s) => s.name === n);
    if (exact.length) return exact;
    const pre = all.filter((s) => n.startsWith(s.name) || s.name.startsWith(n));
    if (pre.length) return pre;
    return n.length >= 2 ? all.filter((s) => s.name.slice(0, 2) === n.slice(0, 2)) : [];
  };
  const findSite = (label, kind) => { const m = findSites(label, kind); return m.length === 1 ? m[0] : null; };

  // 今年合約（工作表名稱是民國年，例如 115）
  const cur = wb.worksheets.find((w) => /^1\d{2}$/.test(w.name.trim()));
  if (cur) {
    const year = Number(cur.name.trim()) + 1911;
    out.year = year;
    for (const r of table(cur)) {
      const s = site(r.get('房源'), r.get('地點'));
      const room = oneLine(r.get('房號'));
      const tenant = oneLine(r.get('承租人'));
      if (s) {
        if (room && !s.rooms.includes(room)) s.rooms.push(room);
        const access = clean(r.get('房型'));
        if (access && access !== '代管') s.access.add(access);
        const addrMore = clean(r.get('地點')).split('\n').slice(1).join(' ').trim() || (clean(r.get('地點')).match(/\s{3,}(.+)$/)?.[1] ?? '');
        if (addrMore) s.access.add(addrMore.trim());
      }
      if (!tenant) { if (room) out.skipped.push(`${cur.name} 第 ${r.n} 列（${s?.name ?? ''} ${room}）沒有承租人，只登記房間`); continue; }
      const cat = oneLine(r.get('類別'));
      const pay = oneLine(r.get('付款方式'));
      const payments = [];
      for (let m = 1; m <= 12; m++) {
        const p = paymentOf(r.get(`${cur.name.trim()}/${m}`), year, m);
        if (p) payments.push({ month: `${year}-${String(m).padStart(2, '0')}`, ...p });
      }
      const ph = phoneOf(r.get('電話'));
      out.leases.push({
        site: s, room: room || null, tenantName: tenant, tenantPhone: ph.phone, rent: int(r.get('實收月租金')), deposit: int(r.get('押金')),
        kind: kindOf(cat), category: cat || null, landlord: landlordOf(cat), subsidy: oneLine(r.get('租補')) || (/不可租補/.test(cat) ? 'N（不可租補）' : /可租補/.test(cat) ? '可租補' : null),
        account: oneLine(r.get('匯款帳戶')) || null, ...payCycleOf(pay), startDate: date(r.get('合約起')), endDate: date(r.get('合約迄')),
        last5: oneLine(r.get('後五碼')) || null, note: [oneLine(r.get('備註', 0)), oneLine(r.get('備註', 1)), ph.note, pay && !/號|年繳|季繳/.test(pay) ? `付款方式：${pay}` : null].filter(Boolean).join('；') || null,
        status: 'ACTIVE', payments,
      });
    }
    // 同一間房有兩筆：開始日較新的那筆是現在的房客，其他標成已結束
    const byRoom = new Map();
    for (const l of out.leases) {
      if (!l.room) continue;
      const k = `${l.site?.name}|${l.room}`;
      byRoom.set(k, [...(byRoom.get(k) ?? []), l]);
    }
    for (const list of byRoom.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => (b.startDate?.getTime() ?? 0) - (a.startDate?.getTime() ?? 0));
      for (const l of list.slice(1)) l.status = 'ENDED';
    }
  }

  // 舊合約（和今年合約重複的那幾列略過，以今年的為準）
  const curKey = (l) => `${l.site?.name}|${l.room ?? ''}|${l.tenantName}|${l.startDate?.getTime() ?? ''}`;
  const current = new Set(out.leases.map(curKey));
  if (ws('舊合約')) {
    for (const r of table(ws('舊合約'))) {
      const tenant = oneLine(r.get('承租人'));
      if (!tenant) continue;
      const s = site(r.get('房源'), r.get('地點'));
      const room = oneLine(r.get('房號'));
      if (current.has(curKey({ site: s, room: room || null, tenantName: tenant, startDate: date(r.get('合約起')) }))) { out.skipped.push(`舊合約 第 ${r.n} 列（${s?.name ?? ''} ${room} ${tenant}）和今年合約重複，以今年的為準`); continue; }
      if (s && room && !s.rooms.includes(room)) s.rooms.push(room);
      const cat = oneLine(r.get('類別'));
      const ph = phoneOf(r.get('電話'));
      out.leases.push({
        site: s, room: room || null, tenantName: tenant, tenantPhone: ph.phone, rent: int(r.get('實收月租金')), deposit: int(r.get('押金')),
        kind: kindOf(cat), category: cat || null, landlord: null, subsidy: oneLine(r.get('租補')) || null, account: null, payCycle: 'MONTHLY', payDay: null,
        startDate: date(r.get('合約起')), endDate: date(r.get('合約迄')), last5: null, note: '【舊合約】', status: 'ENDED', payments: [],
      });
    }
  }

  // 房東歸屬
  if (ws('房東歸屬')) {
    for (const r of table(ws('房東歸屬'))) {
      const name = oneLine(r.get('物業'));
      if (!name) continue;
      const type = oneLine(r.get('種類'));
      const kind = /airbnb/i.test(type) ? 'DAILY' : 'LONG';
      // 日租（Airbnb）是另一批物件，只比同名；長租可比對簡稱（玖原臨江街 → 玖原）
      const s = (kind === 'DAILY' ? out.sites.get(`DAILY|${siteName(name)}`) : findSite(name, 'LONG')) ?? site(name, null, kind);
      s.manageType = type || null;
      s.landlord = oneLine(r.get('房東')) || null;
    }
  }

  // 水號電號瓦斯（第一欄：華陰4-1 = 物業＋房號）
  if (ws('水號電號瓦斯')) {
    for (const r of table(ws('水號電號瓦斯'))) {
      const label = oneLine(r.cells[1]);
      if (!label) continue;
      if (COMPANY.test(label)) { out.skipped.push(`水號電號「${label}」是公司自用，不屬於物業，未匯入`); continue; }
      // 華陰4-1 → 物業「華陰4」房間 1；南京-2 → 南京…；木柵4(旻) → 木柵4
      const base = siteName(label);
      const name = base.replace(/-\d+$/, '');
      const room = base.slice(name.length).replace(/^-/, '');
      let targets = findSites(name);
      if (!targets.length) targets = findSites(name.replace(/\d+$/, ''));
      if (!targets.length) targets = [site(name.replace(/\d+$/, '') || name, null)];
      const parts = [['電號', r.get('電號')], ['水號', r.get('水號')], ['瓦斯', r.get('瓦斯號')], ['第四台', r.get('第四台訂戶編號')]]
        .map(([k, v]) => [k, oneLine(v)]).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
      if (parts.length) for (const s of targets) s.utility.push(`${label}${room ? '' : ''}：${parts.join('／')}${targets.length > 1 ? '（同名物業，請確認是哪一間）' : ''}`);
    }
  }

  // 中華電信（網路、Wi-Fi）
  if (ws('中華電信')) {
    for (const r of table(ws('中華電信'))) {
      const label = oneLine(r.get('房源'));
      const acct = oneLine(r.cells[2]);
      if (!label || !acct) continue;
      const line = [`中華電信 ${acct}`, oneLine(r.get('費用')) && `月費 ${oneLine(r.get('費用'))}`, oneLine(r.get('WI-FI名稱')) && `Wi-Fi ${oneLine(r.get('WI-FI名稱'))}`, oneLine(r.get('WI-FI密碼')) && `密碼 ${oneLine(r.get('WI-FI密碼'))}`].filter(Boolean).join('／');
      if (COMPANY.test(label)) { out.skipped.push(`中華電信「${label}」${acct} 是公司／個人門號，不屬於物業，未匯入`); continue; }
      let targets = findSites(label);
      if (!targets.length) targets = findSites(label.replace(/\d+$/, ''));
      if (!targets.length) targets = [site(label, null)];
      for (const s of targets) s.utility.push(`${label !== s.name ? `${label}：` : ''}${line}${targets.length > 1 ? '（同名物業，請確認是哪一間）' : ''}`);
    }
  }

  // 設備清單（只匯入有填的格子）
  if (ws('設備清單')) {
    const t = table(ws('設備清單'));
    for (const r of t) {
      const s = findSite(r.cells[1]);
      const room = oneLine(r.get('房號'));
      const items = ['冷氣', '電視', '網路', '電冰箱', '洗衣機', '熱水器', '電磁(陶)爐'].map((k) => [k, oneLine(r.get(k))]).filter(([, v]) => v);
      if (s && items.length) s.note.push(`${room} 設備：${items.map(([k, v]) => `${k} ${v}`).join('、')}`);
    }
  }

  // 待修事項 → 維修案件（沒填反應日期的，用表上最接近的下一筆日期）
  if (ws('待修事項')) {
    const rows = table(ws('待修事項'));
    const dates = rows.map((r) => date(r.get('反應日期與時間')));
    for (let i = dates.length - 2; i >= 0; i--) if (!dates[i]) dates[i] = dates[i + 1];
    for (let i = 1; i < dates.length; i++) if (!dates[i]) dates[i] = dates[i - 1];
    for (const [i, r] of rows.entries()) {
      const desc = clean(r.get('問題'));
      const where = oneLine(r.get('地點'));
      if (!desc && !where) continue;
      const s = findSite(where, 'LONG') ?? findSite(where.slice(0, 2), 'LONG');
      const location = s ? (where.startsWith(s.name) ? where.slice(s.name.length) : where.replace(/^[一-鿿]{2}/, '')) || null : where || null;
      const done = /v/i.test(oneLine(r.get('是否完成')));
      const reported = oneLine(r.get('反應日期與時間'));
      out.repairs.push({
        site: s, location: location ? (s ? location : where) : null, description: desc || '（未填問題）', assignee: oneLine(r.get('維修人員')) || null,
        reportedAt: dates[i], status: done ? 'ACCEPTED' : 'PENDING',
        note: [oneLine(r.get('備註')), oneLine(r.get('備註2')), !s && where ? `地點：${where}` : null, reported && !date(reported) ? `反應時間：${reported}` : null, !reported ? '原表沒填反應日期' : null].filter(Boolean).join('；') || null,
      });
    }
  }
  return out;
}

function printLeases(L) {
  const by = (arr, f) => arr.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] ?? 0) + 1 }), {});
  console.log('\n── 長租合約 ──');
  const sites = [...L.sites.values()];
  console.log(`物業 ${sites.length}（長租 ${sites.filter((s) => s.kind === 'LONG').length}、日租 ${sites.filter((s) => s.kind === 'DAILY').length}），房間 ${sites.reduce((t, s) => t + s.rooms.length, 0)}；有房東資料 ${sites.filter((s) => s.landlord).length}、有門禁說明 ${sites.filter((s) => s.access.size).length}、有水電網路 ${sites.filter((s) => s.utility.length).length}`);
  console.log(`  ${sites.map((s) => `${s.name}${s.rooms.length ? `(${s.rooms.length})` : ''}`).join('、')}`);
  console.log(`租約 ${L.leases.length}：`, by(L.leases, (l) => `${l.status}/${l.kind}`), `　沒對到物業 ${L.leases.filter((l) => !l.site).length}`);
  console.log(`  收租紀錄 ${L.leases.reduce((t, l) => t + l.payments.length, 0)} 格（${L.year} 年）：`, by(L.leases.flatMap((l) => l.payments), (p) => p.status));
  const act = L.leases.filter((l) => l.status === 'ACTIVE');
  console.log(`  租約中 ${act.length} 間，月租合計 ${act.reduce((t, l) => t + (l.rent ?? 0), 0).toLocaleString()}；沒有合約日期 ${act.filter((l) => !l.endDate).length}`);
  console.log(`維修（待修事項）${L.repairs.length}：`, by(L.repairs, (r) => r.status), `　對到物業 ${L.repairs.filter((r) => r.site).length}`);
  for (const x of L.skipped) console.log('  略過：', x);
}

async function writeLeases(ctx, L) {
  const { storeId } = ctx;
  const siteIds = new Map();
  for (const s of L.sites.values()) {
    const prev = await prisma.repairSite.findUnique({ where: { storeId_kind_name: { storeId, kind: s.kind, name: s.name } } });
    const rooms = [...new Set([...(prev?.rooms ?? []), ...s.rooms])];
    const join = (a, b) => [...new Set([...(a ? a.split('\n') : []), ...b])].join('\n') || null;
    const data = {
      address: prev?.address ?? s.address, rooms, landlord: prev?.landlord ?? s.landlord, manageType: prev?.manageType ?? s.manageType,
      accessNote: join(prev?.accessNote, [...s.access]), utilityNote: join(prev?.utilityNote, s.utility), note: join(prev?.note, s.note),
    };
    const row = prev ? await prisma.repairSite.update({ where: { id: prev.id }, data }) : await prisma.repairSite.create({ data: { storeId, kind: s.kind, name: s.name, ...data } });
    if (!prev) count('物業');
    siteIds.set(s, row.id);
  }
  for (const l of L.leases) {
    const siteId = l.site ? siteIds.get(l.site) : null;
    const where = { storeId, siteId, room: l.room, tenantName: l.tenantName, startDate: l.startDate };
    const { site: _s, payments, ...data } = l;
    const prev = await prisma.lease.findFirst({ where });
    // 重跑時：系統上已改過的狀態（續約、退租）不被試算表蓋掉
    const lease = prev
      ? await prisma.lease.update({ where: { id: prev.id }, data: { ...data, status: prev.status } })
      : await prisma.lease.create({ data: { ...data, storeId, siteId, source: SOURCE } });
    count(prev ? '租約（更新）' : '租約');
    for (const p of payments) {
      const before = await prisma.rentPayment.findUnique({ where: { leaseId_month: { leaseId: lease.id, month: p.month } } });
      if (before) continue; // 系統上已登記的收租不被試算表蓋掉
      await prisma.rentPayment.create({ data: { leaseId: lease.id, ...p } });
      count('收租紀錄');
    }
  }
  // 維修案件
  const rows = await prisma.repairCase.findMany({ where: { storeId, caseNo: { startsWith: '長-' } }, select: { caseNo: true, description: true, siteId: true, location: true } });
  let no = rows.reduce((m, r) => Math.max(m, Number(r.caseNo.slice(2)) || 0), 0);
  for (const r of L.repairs) {
    const siteId = r.site ? siteIds.get(r.site) : null;
    if (rows.some((x) => x.description === r.description && x.siteId === siteId && (x.location ?? null) === (r.location ?? null))) { count('維修（已存在略過）'); continue; }
    no++;
    await prisma.repairCase.create({
      data: {
        storeId, caseNo: `長-${String(no).padStart(4, '0')}`, kind: 'LONG', siteId, address: r.site?.address ?? null, location: r.location, description: r.description,
        assignee: r.assignee, status: r.status, reportedAt: r.reportedAt ?? new Date(), doneAt: r.status === 'ACCEPTED' ? r.reportedAt : null, accepted: r.status === 'ACCEPTED', note: r.note, source: SOURCE,
      },
    });
    count('維修');
  }
}

main().catch((e) => { console.error(e.stack ?? e.message ?? e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
