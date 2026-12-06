// 全系統 API 煙霧測試：建立臨時店長＋業務，跑過所有主要流程後刪除。
// 用法：npm run test:smoke（可用 API=http://localhost:3018/api 指定）
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import ExcelJS from 'exceljs';
import sharp from 'sharp';

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env') });
const prisma = new PrismaClient();
const API = process.env.API ?? `http://localhost:${process.env.PORT ?? 3018}/api`;
const BASE = API;
const DOC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'private', 'docs');
const stamp = Date.now().toString(36);
const results = [];

async function call(method, p, { token, body, expect = [200, 201], label } = {}) {
  const started = Date.now();
  let status = 0;
  let data = null;
  try {
    const res = await fetch(API + p, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    status = res.status;
    const text = await res.text();
    try { data = JSON.parse(text); } catch { data = text; }
  } catch (e) {
    data = String(e);
  }
  const ok = expect.includes(status);
  results.push({ ok, method, path: label ?? p, status, ms: Date.now() - started, error: ok ? '' : JSON.stringify(data).slice(0, 160) });
  return { status, data };
}
const check = (ok, label, status = '') => results.push({ ok: !!ok, method: 'CHECK', path: label, status: String(status), ms: 0, error: '' });
const id = (r) => r?.data?.id;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function cleanup() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: 'zz-smoke-' }, role: 'ADMIN' }, select: { id: true } });
  for (const { id: storeId } of users) {
    const docs = await prisma.listingDocument.findMany({ where: { storeId }, select: { path: true } });
    for (const d of docs) fs.rmSync(path.join(DOC_DIR, path.basename(d.path)), { force: true });
    await prisma.prospect.deleteMany({ where: { storeId } });
    await prisma.auditLog.deleteMany({ where: { storeId } });
    await prisma.deal.deleteMany({ where: { storeId } });
    const ph = await prisma.listing.findMany({ where: { storeId }, select: { photos: true } });
    for (const f of ph.flatMap((l) => l.photos)) if (f.startsWith('/uploads/listings/')) fs.rmSync(path.join(DOC_DIR, '..', '..', f), { force: true });
    await prisma.listing.deleteMany({ where: { storeId } });
    await prisma.client.deleteMany({ where: { storeId } });
    await prisma.owner.deleteMany({ where: { storeId } });
  }
  await prisma.user.deleteMany({ where: { email: { startsWith: 'zz-smoke-' }, role: 'STAFF' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'zz-smoke-' } } });
}

async function main() {
  // ── 帳號 ──
  await call('POST', '/auth/register', { body: { email: `zz-smoke-x-${stamp}`, password: 'smoke12345', name: 'x' }, expect: [403], label: '/auth/register (應關閉)' });
  await prisma.user.create({ data: { email: `zz-smoke-${stamp}`, password: await bcrypt.hash('smoke12345', 10), name: '測試店長' } });
  const T = (await call('POST', '/auth/login', { body: { email: `zz-smoke-${stamp}`, password: 'smoke12345' } })).data?.token;
  await call('POST', '/auth/login', { body: { email: `zz-smoke-${stamp}`, password: 'bad' }, expect: [401], label: '/auth/login (錯誤密碼)' });
  await call('GET', '/auth/me', { token: T });
  await call('PUT', '/auth/me', { token: T, body: { phone: '0912000000' } });
  await call('PUT', '/settings/store', { token: T, body: { storeName: '測試房屋 中山店' } });
  await call('GET', '/users/modules', { token: T });
  const staff = await call('POST', '/users', { token: T, body: { email: `zz-smoke-a-${stamp}`, password: 'smoke12345', name: '業務小美', phone: '0922000000' } });
  check(Array.isArray(staff.data?.permissions) && staff.data.permissions.includes('listings') && !staff.data.permissions.includes('reports'), '新業務預設權限');
  const S = (await call('POST', '/auth/login', { body: { email: `zz-smoke-a-${stamp}`, password: 'smoke12345' } })).data?.token;
  await call('GET', '/me/team', { token: S });
  await call('GET', '/line/binding', { token: S });
  await call('POST', '/line/binding/generate', { token: S });
  await call('GET', '/reports/performance', { token: S, expect: [403], label: '/reports/performance (業務無權限)' });
  await call('GET', '/users', { token: S, expect: [403], label: '/users (業務不可管帳號)' });

  // ── 屋主＋物件 ──
  const O = id(await call('POST', '/owners', { token: T, body: { name: '王屋主', phone: '0933111222' } }));
  await call('POST', '/owners', { token: T, body: { name: '重複', phone: '0933111222' }, expect: [409], label: '/owners (重複電話)' });
  await call('GET', '/owners?q=王', { token: T });
  await call('POST', '/listings', { token: T, body: { title: '缺地址' }, expect: [400], label: '/listings (缺欄位)' });
  const mandateEnd = new Date(Date.now() + 10 * 86400000).toISOString();
  const L1r = await call('POST', '/listings', { token: T, body: {
    dealType: 'SALE', propertyType: 'BUILDING', title: '中山捷運三房車位', city: '台北市', district: '中山區',
    address: '台北市中山區南京東路二段 100 號 8 樓', addressPublic: '中山區南京東路二段', price: 2680, floorPrice: 2500,
    buildingPing: 35.5, rooms: 3, livingRooms: 2, bathrooms: 2, floor: '8', totalFloors: 12, builtYear: 2012, parking: '坡道平面',
    features: ['近捷運', '有陽台'], mandateType: 'EXCLUSIVE', mandateStart: new Date().toISOString(), mandateEnd,
    sellerFeeRate: 4, buyerFeeRate: 2, ownerId: O, keyStatus: 'IN_STORE', photos: [PNG],
  } });
  const L1 = id(L1r);
  check(L1r.data?.code === 'S0001' && L1r.data?.photos?.[0]?.startsWith('/uploads/listings/'), '物件編號與照片上傳', L1r.data?.code);
  const L2r = await call('POST', '/listings', { token: S, body: { dealType: 'RENT', propertyType: 'SUITE', title: '大安套房', city: '台北市', district: '大安區', address: '台北市大安區和平東路一段 1 號', price: 15000, buildingPing: 8 } });
  const L2 = id(L2r);
  check(L2r.data?.code === 'R0001' && L2r.data?.agent?.name === '業務小美', '租賃編號與負責業務', L2r.data?.code);
  await call('GET', '/listings?status=open', { token: S });
  await call('GET', '/listings?q=中山', { token: T });
  await call('PUT', `/listings/${L1}`, { token: T, body: { price: 2580 } });
  const det = await call('GET', `/listings/${L1}`, { token: T });
  check(det.data?.priceLogs?.length === 1 && Number(det.data.priceLogs[0].newPrice) === 2580, '調價紀錄');
  check(String(det.data?.shareUrl ?? '').includes('/l/'), '分享連結');
  const token = String(det.data?.shareUrl ?? '').split('/l/')[1];
  const pub = await call('GET', `/public/listings/${token}`);
  check(pub.data?.title && pub.data.address === undefined && pub.data.floorPrice === undefined && pub.data.agent?.phone, '分享頁不外流地址／底價');
  await call('GET', '/public/listings/nope', { expect: [404], label: '/public/listings (無效)' });
  await call('POST', `/listings/${L1}/key/out`, { token: S, body: { purpose: '帶看' } });
  await call('POST', `/listings/${L1}/key/out`, { token: S, expect: [409], label: '/listings/:id/key/out (未歸還)' });
  await call('POST', `/listings/${L1}/key/return`, { token: S });

  // ── 客戶＋配對 ──
  const C1 = id(await call('POST', '/clients', { token: S, body: {
    name: '陳買方', phone: '0955000111', dealType: 'SALE', grade: 'A', districts: ['中山區', '松山區'], propertyTypes: ['BUILDING', 'MANSION'],
    budgetMin: 2000, budgetMax: 2800, pingMin: 30, roomsMin: 3, needParking: true, source: '網路',
  } }));
  await call('POST', '/clients', { token: T, body: { name: 'x', phone: '0955000111' }, expect: [409], label: '/clients (重複電話)' });
  const C2 = id(await call('POST', '/clients', { token: T, body: { name: '店長的客戶', phone: '0966000222', dealType: 'RENT', districts: ['大安區'], budgetMax: 18000 } }));
  const sl = await call('GET', '/clients', { token: S });
  check(sl.data?.length === 1 && sl.data[0].id === C1, '業務只看到自己的客戶', sl.data?.length);
  await call('GET', `/clients/${C2}`, { token: S, expect: [404], label: '/clients/:id (看不到別人的客戶)' });
  const cm = await call('GET', `/clients/${C1}/matches`, { token: S });
  check(cm.data?.[0]?.id === L1 && cm.data[0].score >= 80, '客戶配對到物件', cm.data?.[0]?.score);
  const lm = await call('GET', `/listings/${L2}/matches`, { token: T });
  check(lm.data?.some?.((c) => c.id === C2), '物件配對到客戶');
  await call('POST', `/clients/${C1}/follow-ups`, { token: S, body: { content: '電話聊需求，週末可看屋', method: '電話', nextAt: new Date().toISOString() } });
  await call('GET', '/clients?due=1', { token: S });
  const FU = (await call('GET', `/clients/${C1}`, { token: S })).data?.followUps?.[0]?.id;
  await call('PUT', `/clients/${C1}/follow-ups/${FU}`, { token: S, body: { content: '改過的追蹤內容' } });
  const FU2 = id(await call('POST', `/clients/${C1}/follow-ups`, { token: S, body: { content: '要刪的紀錄' } }));
  await call('DELETE', `/clients/${C1}/follow-ups/${FU2}`, { token: S });
  check((await call('GET', `/clients/${C1}`, { token: S })).data?.followUps?.length === 1, '追蹤紀錄改／刪');
  const ownF = await call('GET', '/owners?has=active', { token: T });
  check(Array.isArray(ownF.data), '屋主篩選（有委託中物件）');

  // ── 帶看 → 出價 → 成交 ──
  const SH = id(await call('POST', '/showings', { token: S, body: { listingId: L1, clientId: C1, scheduledAt: new Date(Date.now() + 3600e3).toISOString() } }));
  await call('POST', '/showings', { token: S, body: { listingId: L1, clientId: C2, scheduledAt: new Date().toISOString() }, expect: [400], label: '/showings (別人的客戶)' });
  await call('GET', '/showings', { token: S });
  const shQ = await call('GET', `/showings?q=${encodeURIComponent('S0')}&status=SCHEDULED&agentId=me`, { token: S });
  check(shQ.data?.length === 1, '帶看搜尋＋篩選', shQ.data?.length);
  const newAt = new Date(Date.now() + 7200e3).toISOString();
  const shE = await call('PUT', `/showings/${SH}`, { token: S, body: { scheduledAt: newAt, agentId: staff.data?.id } });
  check(shE.data?.scheduledAt === newAt, '修改帶看時間');
  await call('PUT', `/showings/${SH}`, { token: S, body: { status: 'DONE', interest: 4, feedback: '喜歡格局，嫌價格高' } });
  const OF = await call('POST', '/offers', { token: S, body: { listingId: L1, clientId: C1, price: 2400, deposit: 100000, validUntil: new Date(Date.now() + 3 * 86400e3).toISOString() } });
  check((await call('GET', `/listings/${L1}`, { token: T })).data?.status === 'NEGOTIATING', '出價後物件變議價中');
  await call('PUT', `/offers/${id(OF)}`, { token: S, body: { counterPrice: 2500 } });
  await call('GET', '/offers?status=PENDING', { token: T });
  const ofQ = await call('GET', '/offers?kind=DEPOSIT&dealType=SALE&q=S0', { token: T });
  check(ofQ.data?.length === 1, '出價搜尋＋篩選', ofQ.data?.length);
  check((await call('GET', '/offers?dealType=RENT', { token: T })).data?.length === 0, '出價篩選（租賃無資料）');
  const ofE = await call('PUT', `/offers/${id(OF)}`, { token: S, body: { price: 2420, kind: 'OFFER' } });
  check(Number(ofE.data?.price) === 2420 && ofE.data?.kind === 'OFFER', '修改出價');
  await call('POST', '/deals', { token: S, body: { listingId: L1, clientId: C1, price: 2450, sellerFee: 1000000, buyerFee: 500000, splits: [{ userId: 'nope', role: '銷售', percent: 100 }] }, expect: [400], label: '/deals (分配錯)' });
  const me = (await call('GET', '/auth/me', { token: T })).data;
  const staffId = staff.data?.id;
  const D = await call('POST', '/deals', { token: S, body: {
    listingId: L1, clientId: C1, price: 2450, signedAt: new Date().toISOString(), sellerFee: 980000, buyerFee: 490000,
    splits: [{ userId: me.id, role: '開發', percent: 40 }, { userId: staffId, role: '銷售', percent: 60 }],
  } });
  check(D.data?.splits?.reduce?.((t, s) => t + s.amount, 0) === 1470000 && !D.data?.warning, '成交業績分配');
  const after = await call('GET', `/listings/${L1}`, { token: T });
  check(after.data?.status === 'CLOSED' && after.data?.offers?.[0]?.status === 'ACCEPTED', '成交後物件／出價狀態');
  await call('PUT', `/deals/${id(D)}`, { token: S, body: { stage: 'STAMPED' } });
  await call('PUT', `/deals/${id(D)}`, { token: T, body: { buyerFee: 400000 } });
  const W = await call('POST', '/deals', { token: T, body: { listingId: id(L2r), price: 15000, sellerFee: 15000, buyerFee: 15000 } });
  check(String(W.data?.warning ?? '').includes('上限'), '租賃服務費超過上限警告');
  await call('DELETE', `/deals/${id(W)}`, { token: S, expect: [403], label: '/deals/:id (業務不可刪)' });
  await call('DELETE', `/deals/${id(W)}`, { token: T });
  await call('DELETE', `/listings/${L1}`, { token: T, expect: [409], label: '/listings/:id (有成交不可刪)' });
  await call('GET', '/deals', { token: S });
  check((await call('GET', `/deals?agentId=${staffId}&dealType=SALE&q=S0`, { token: T })).data?.length === 1, '成交搜尋＋篩選');
  const dE = await call('PUT', `/deals/${id(D)}`, { token: T, body: { price: 2460, note: '改價', clientId: C1 } });
  check(Number(dE.data?.price) === 2460, '修改成交');

  // ── 物件文件、照片打包 ──
  const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%smoke\n').toString('base64')}`;
  const DOC = id(await call('POST', `/listings/${L1}/documents`, { token: S, body: { kind: '委託書', name: '委託書.pdf', data: PDF } }));
  await call('POST', `/listings/${L1}/documents`, { token: S, body: { kind: '委託書', name: 'x.exe', data: 'data:application/x-msdownload;base64,AAAA' }, expect: [400], label: '/listings/:id/documents (拒絕執行檔)' });
  const dl = await fetch(`${BASE}/listings/${L1}/documents/${DOC}/file`, { headers: { Authorization: `Bearer ${S}` } });
  check(dl.status === 200 && (await dl.text()).startsWith('%PDF'), '文件下載（需登入）');
  check((await fetch(`${BASE}/listings/${L1}/documents/${DOC}/file`)).status === 401, '文件不能未登入下載');
  check((await fetch(`${BASE.replace('/api', '')}/uploads/../private/docs/x`)).status !== 200, '文件不在公開路徑');
  await call('PUT', `/listings/${L1}/documents/${DOC}`, { token: S, body: { note: '屋主已簽' } });
  check((await call('GET', `/listings/${L1}`, { token: T })).data?.documents?.length === 1, '物件帶出文件清單');
  const zip = await fetch(`${BASE}/listings/${L1}/photos.zip`, { headers: { Authorization: `Bearer ${T}` } });
  const zb = Buffer.from(await zip.arrayBuffer());
  check(zip.status === 200 && zb[0] === 0x50 && zb[1] === 0x4b, '照片打包 zip');
  await call('DELETE', `/listings/${L1}/documents/${DOC}`, { token: T });

  // ── 照片浮水印 ──
  await call('PUT', '/settings/store', { token: T, body: { storeName: '煙霧不動產', watermark: true } });
  check((await call('GET', '/settings/store', { token: T })).data?.watermark === true, '浮水印設定');
  const wz = await fetch(`${BASE}/listings/${L1}/photos.zip`, { headers: { Authorization: `Bearer ${T}` } });
  const wzip = new AdmZip(Buffer.from(await wz.arrayBuffer()));
  check(decodeURIComponent(wz.headers.get('content-disposition') ?? '').includes('浮水印') && wzip.getEntries().every((e) => e.entryName.endsWith('.jpg')), '照片打包有浮水印（轉成 JPG）');
  const rz = await fetch(`${BASE}/listings/${L1}/photos.zip?wm=0`, { headers: { Authorization: `Bearer ${T}` } });
  check(!decodeURIComponent(rz.headers.get('content-disposition') ?? '').includes('浮水印'), '照片打包可下載原圖');
  await call('PUT', '/settings/store', { token: S, body: { watermark: false }, expect: [403], label: '/settings/store (業務不能改)' });

  // ── 委託書線上簽署 ──
  await call('POST', `/listings/${L1}/mandate-signs`, { token: S, body: { start: '2026-12-10', end: '2026-12-01' }, expect: [400], label: '/mandate-signs (期間錯誤)' });
  const MS = await call('POST', `/listings/${L1}/mandate-signs`, { token: S, body: { mandateType: 'EXCLUSIVE', start: '2026-12-06', end: '2027-03-05', price: 1888, feeRate: 4, extra: '含車位' } });
  const mtok = MS.data?.token;
  const mpub = await call('GET', `/public/mandate/${mtok}`, { label: '/public/mandate/:token' });
  check(mpub.data?.clauses?.length >= 9 && mpub.data?.status === 'PENDING' && !JSON.stringify(mpub.data).includes('floorPrice'), '簽署頁顯示條款（不含底價）');
  await call('POST', `/public/mandate/${mtok}`, { body: { signerName: '王屋主', agreed: true }, expect: [400], label: '/public/mandate (沒簽名)' });
  await call('POST', `/public/mandate/${mtok}`, { body: { signerName: '王屋主', agreed: true, idNo: 'X123', signature: 'x' }, expect: [400], label: '/public/mandate (身分證格式)' });
  const sigPng = await sharp(crypto.randomBytes(240 * 80 * 4), { raw: { width: 240, height: 80, channels: 4 } }).png().toBuffer();
  const SIG = `data:image/png;base64,${sigPng.toString('base64')}`;
  await call('POST', `/public/mandate/${mtok}`, { body: { signerName: '王屋主', agreed: true, idNo: 'a123456789', signature: SIG }, label: '/public/mandate/:token (簽署)' });
  await call('POST', `/public/mandate/${mtok}`, { body: { signerName: '王屋主', agreed: true, signature: SIG }, expect: [409], label: '/public/mandate (不能重簽)' });
  const signedL = (await call('GET', `/listings/${L1}`, { token: T })).data;
  const mdoc = (await call('GET', `/listings/${L1}/documents`, { token: T })).data?.find((d) => d.kind === '委託書' && d.name?.includes('線上簽署'));
  check(mdoc && signedL.mandateType === 'EXCLUSIVE' && Number(signedL.price) === 1888, '簽好自動歸檔＋物件委託資料同步');
  const mpdf = await fetch(`${BASE}/listings/${L1}/documents/${mdoc?.id}/file`, { headers: { Authorization: `Bearer ${T}` } });
  check(mpdf.status === 200 && Buffer.from(await mpdf.arrayBuffer()).subarray(0, 4).toString() === '%PDF', '委託書 PDF 可下載');
  const opdf = await fetch(`${BASE}/public/mandate/${mtok}/pdf`);
  check(opdf.status === 200, '屋主可下載副本');
  const msl = (await call('GET', `/listings/${L1}/mandate-signs`, { token: T })).data;
  check(msl?.[0]?.status === 'SIGNED' && msl[0].signerIdNo === 'A12****789', '簽署紀錄（身分證遮罩）');
  const MS2 = await call('POST', `/listings/${L1}/mandate-signs`, { token: S, body: { start: '2027-03-06', end: '2027-06-05' } });
  await call('DELETE', `/listings/${L1}/mandate-signs/${id(MS2)}`, { token: S });
  await call('GET', `/public/mandate/${MS2.data?.token}`, { expect: [410], label: '/public/mandate (取消後失效)' });

  // ── 匯出 Excel ──
  for (const [p, sheetName, tok] of [['/listings/export.xlsx?status=open', '物件', S], ['/clients/export.xlsx', '客戶', T], ['/deals/export.xlsx', '成交', T], ['/reports/performance.xlsx', '業務業績', T]]) {
    const r = await fetch(BASE + p, { headers: { Authorization: `Bearer ${tok}` } });
    const wb = new ExcelJS.Workbook();
    let rows = -1;
    try { await wb.xlsx.load(Buffer.from(await r.arrayBuffer())); rows = wb.getWorksheet(sheetName)?.rowCount ?? -1; } catch { /* */ }
    check(r.status === 200 && rows >= 2, `匯出 ${p}`, `${r.status} ${rows}列`);
  }
  check((await fetch(`${BASE}/listings/export.xlsx`)).status === 401, '匯出需登入');

  // ── 分頁 ──
  const pg = (await call('GET', '/listings?page=1&size=6&status=all', { token: T })).data;
  check(Array.isArray(pg?.items) && pg.total >= 2 && typeof pg.items[0]?.score === 'number', '物件分頁＋完整度');
  const pc = (await call('GET', '/clients?page=1&size=10&status=', { token: T })).data;
  check(Array.isArray(pc?.items) && pc.total >= 1, '客戶分頁');

  // ── 修改紀錄 ──
  const au = (await call('GET', '/audit?size=100', { token: T })).data;
  check(au?.items?.some((a) => a.action === 'sign' && a.entity === 'mandate') && au.items.some((a) => a.entity === 'listing' && a.action === 'create'), '修改紀錄（含屋主簽署）');
  await call('GET', '/audit', { token: S, expect: [403], label: '/audit (業務不能看)' });

  // ── 實價登錄 ──
  const rps = await call('GET', '/realprice/status', { token: T });
  check(Array.isArray(rps.data?.counts) && rps.data.cities.includes('台北市'), '實價登錄狀態（依物件縣市）');
  await call('POST', '/realprice/import', { token: S, body: { cities: ['台北市'] }, expect: [403], label: '/realprice/import (業務不可)' });
  await call('GET', '/realprice/search', { token: S, expect: [400], label: '/realprice/search (缺縣市)' });
  const rpq = await call('GET', `/realprice/search?city=${encodeURIComponent('台北市')}&district=${encodeURIComponent('中山區')}&kind=SALE&type=BUILDING&months=12`, { token: S });
  check(rpq.data?.stats && Array.isArray(rpq.data.rows), '實價登錄查詢', rpq.data?.stats?.count);
  const lrp = await call('GET', `/listings/${L1}/realprice`, { token: S });
  check(lrp.data?.criteria?.road === '南京東路二段' && lrp.data.myUnit > 0, '物件附近行情（路段、開價單價）', lrp.data?.criteria?.road);
  await call('GET', `/realprice/districts?city=${encodeURIComponent('台北市')}`, { token: S });

  // ── 開發紀錄 ──
  const P1 = id(await call('POST', '/prospects', { token: S, body: { ownerName: '趙先生', phone: '0911222333', dealType: 'SALE', city: '台北市', district: '中山區', source: '踩線' } }));
  await call('POST', '/prospects', { token: S, body: { phone: '1' }, expect: [400], label: '/prospects (缺屋主)' });
  const P2 = id(await call('POST', '/prospects', { token: T, body: { ownerName: '店長的名單', dealType: 'RENT' } }));
  check((await call('GET', '/prospects', { token: S })).data?.length === 1, '業務只看到自己的開發');
  await call('GET', `/prospects/${P2}`, { token: S, expect: [404], label: '/prospects/:id (看不到別人的)' });
  const plog = id(await call('POST', `/prospects/${P1}/logs`, { token: S, body: { content: '屋主有意願', method: '電話', nextAt: new Date().toISOString() } }));
  check((await call('GET', `/prospects/${P1}`, { token: S })).data?.status === 'CONTACTING', '記錄後狀態變聯繫中');
  await call('PUT', `/prospects/${P1}/logs/${plog}`, { token: S, body: { content: '改內容' } });
  check((await call('GET', '/prospects?due=1&q=趙&source=踩線&status=open', { token: S })).data?.length === 1, '開發搜尋＋篩選');
  await call('POST', `/prospects/${P1}/convert`, { token: S, expect: [400], label: '/prospects/:id/convert (缺地址)' });
  await call('PUT', `/prospects/${P1}`, { token: S, body: { address: '台北市中山區民生東路二段 1 號 5 樓', expectedPrice: 2000, propertyType: 'BUILDING' } });
  const cv = await call('POST', `/prospects/${P1}/convert`, { token: S });
  const conv = (await call('GET', `/listings/${cv.data?.listingId}`, { token: S })).data;
  check(conv?.status === 'DEVELOPING' && conv?.owner?.phone === '0911222333' && Number(conv?.price) === 2000, '開發轉物件（含屋主）');
  await call('POST', `/prospects/${P1}/convert`, { token: S, expect: [409], label: '/prospects/:id/convert (重複)' });
  await call('DELETE', `/prospects/${P1}/logs/${plog}`, { token: S });
  await call('DELETE', `/prospects/${P2}`, { token: T });
  await call('DELETE', `/listings/${cv.data?.listingId}`, { token: T });

  // ── 總覽／行事曆／報表 ──
  const dash = await call('GET', '/dashboard', { token: T });
  check(dash.data?.charts?.monthly?.length === 6 && dash.data.charts.monthly[5].deals === 1 && dash.data.charts.agentFees?.length >= 2, '儀表板圖表資料');
  check(dash.data?.month?.deals === 1 && dash.data.month.fee === 1380000, '總覽本月業績', dash.data?.month?.fee);
  await call('GET', '/dashboard', { token: S });
  await call('GET', '/calendar', { token: S });
  const rep = await call('GET', '/reports/performance', { token: T });
  const sRow = rep.data?.agents?.find?.((a) => a.id === staffId);
  check(sRow?.fee === 828000 && sRow?.showings === 1 && sRow?.followUps === 1, '業績報表（業務 60%）', sRow?.fee);

  // ── 資料同步（改一個地方，其他頁面跟著變）──
  const getL = async (lid) => (await call('GET', `/listings/${lid}`, { token: T })).data;
  const allL = (await call('GET', '/listings', { token: T })).data;
  const dash2 = (await call('GET', '/dashboard', { token: T })).data;
  check(dash2.charts.listingStatus.reduce((t, x) => t + x.value, 0) === allL.length, '同步：儀表板物件數＝物件列表');
  const rep2 = (await call('GET', '/reports/performance', { token: T })).data;
  check(rep2.agents.reduce((t, a) => t + a.fee, 0) === rep2.totals.fee, '同步：業績報表各業務加總＝全店');
  check(dash2.month.fee === rep2.totals.fee, '同步：儀表板本月服務費＝報表', `${dash2.month.fee}/${rep2.totals.fee}`);
  check(allL.some((l) => l.id === L2), '同步：業務建立的物件店長看得到');
  // 屋主改名 → 物件頁顯示新名字
  await call('PUT', `/owners/${O}`, { token: T, body: { name: '王屋主（改）' } });
  check((await getL(L1)).owner?.name === '王屋主（改）', '同步：屋主改名後物件頁跟著變');
  // 出價 → 物件議價中；刪除出價 → 回到委託中
  const L2now = await getL(L2);
  const OF2 = id(await call('POST', '/offers', { token: T, body: { listingId: L2, clientId: C2, price: 14000 } }));
  check((await getL(L2)).status === 'NEGOTIATING', '同步：出價後物件變議價中');
  check((await call('GET', '/dashboard', { token: T })).data.listings.negotiating >= 1, '同步：儀表板議價中數字更新');
  await call('DELETE', `/offers/${OF2}`, { token: T });
  check((await getL(L2)).status === L2now.status, '同步：刪除出價後物件狀態還原');
  // 帶看完成 → 客戶最後聯繫時間更新
  const SH2 = id(await call('POST', '/showings', { token: T, body: { listingId: L2, clientId: C2, scheduledAt: new Date().toISOString() } }));
  await call('PUT', `/showings/${SH2}`, { token: T, body: { status: 'DONE', interest: 3 } });
  const c2 = (await call('GET', `/clients/${C2}`, { token: T })).data;
  check(c2.lastContactAt && Date.now() - new Date(c2.lastContactAt).getTime() < 60e3 && c2.showings.length === 1, '同步：帶看完成更新客戶聯繫時間與帶看紀錄');
  check((await getL(L2)).showings.length === 1, '同步：物件頁帶看紀錄');
  // 追蹤紀錄 → 客戶下次追蹤日、儀表板今日追蹤
  await call('POST', `/clients/${C2}/follow-ups`, { token: T, body: { content: '同步測試', nextAt: new Date().toISOString() } });
  check((await call('GET', '/dashboard', { token: T })).data.dueClients.some((c) => c.id === C2), '同步：追蹤後出現在儀表板今日追蹤');
  // 改價 → 調價紀錄
  await call('PUT', `/listings/${L2}`, { token: T, body: { price: 14500 } });
  check((await getL(L2)).priceLogs.length === 1, '同步：改價產生調價紀錄');
  // 成交解約 → 物件、客戶回復，儀表板與報表扣掉
  await call('PUT', `/deals/${id(D)}`, { token: T, body: { stage: 'CANCELLED' } });
  const l1c = await getL(L1);
  check(l1c.status === 'ACTIVE' && (await call('GET', `/clients/${C1}`, { token: T })).data.status === 'ACTIVE', '同步：解約後物件與客戶回到進行中');
  check((await call('GET', '/dashboard', { token: T })).data.month.deals === 0, '同步：解約後儀表板本月成交扣掉');
  check((await call('GET', '/reports/performance', { token: T })).data.totals.fee === 0, '同步：解約後報表業績扣掉');
  await call('DELETE', `/showings/${SH2}`, { token: T });

  // ── 刪除 ──
  await call('DELETE', `/showings/${SH}`, { token: S });
  await call('DELETE', `/clients/${C2}`, { token: T });
  await call('DELETE', `/owners/${O}`, { token: T });
  await call('DELETE', `/listings/${id(L2r)}`, { token: T });
  await call('DELETE', `/users/${staffId}`, { token: T });
}

try {
  await main();
} catch (e) {
  results.push({ ok: false, method: 'ERROR', path: 'script', status: 0, ms: 0, error: String(e?.stack ?? e).slice(0, 300) });
} finally {
  await cleanup().catch((e) => console.warn('清除失敗：', e));
  await prisma.$disconnect();
}

for (const r of results) {
  console.log(`${r.ok ? '✅' : '❌'} ${r.method.padEnd(6)} ${r.path.padEnd(48)} ${String(r.status).padEnd(8)} ${r.ms}ms ${r.error}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n共 ${results.length} 項，通過 ${results.length - failed}，失敗 ${failed}`);
process.exit(failed ? 1 : 0);
