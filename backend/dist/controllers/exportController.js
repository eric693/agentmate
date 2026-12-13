"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.exportListings = exportListings;
exports.exportClients = exportClients;
exports.exportDeals = exportDeals;
exports.exportPerformance = exportPerformance;
exports.exportRepairs = exportRepairs;
// 匯出 Excel：物件、客戶、成交、業績報表。沿用各列表的篩選條件（畫面上篩了什麼，就匯出什麼）。
const exceljs_1 = __importDefault(require("exceljs"));
const listingController_1 = require("./listingController");
const peopleController_1 = require("./peopleController");
const pipelineController_1 = require("./pipelineController");
const overviewController_1 = require("./overviewController");
const repairController_1 = require("./repairController");
const domain_1 = require("../services/domain");
const dates_1 = require("../utils/dates");
const PT = {
    APARTMENT: '公寓', MANSION: '華廈', BUILDING: '電梯大樓', TOWNHOUSE: '透天', SUITE: '套房', STORE: '店面',
    OFFICE: '辦公', FACTORY: '廠房', LAND: '土地', PARKING: '車位',
};
const LS = {
    DEVELOPING: '開發中', ACTIVE: '銷售中', NEGOTIATING: '議價中', SOLD: '已成交', WITHDRAWN: '已下架', EXPIRED: '委託到期',
};
const CS = { ACTIVE: '追蹤中', CLOSED: '已成交', LOST: '流失／暫停' };
const DS = { SIGNED: '簽約', STAMPED: '用印', TAX_PAID: '完稅', HANDED_OVER: '交屋', CANCELLED: '解約' };
const MT = { EXCLUSIVE: '專任', GENERAL: '一般' };
const deal = (t) => (t === 'SALE' ? '售' : '租');
const n = (v) => (v == null || v === '' ? null : Number(v));
const d = (v) => (v ? (0, dates_1.taipeiYMD)(new Date(v)) : '');
/** 呼叫列表 API 的 handler，把回應攔下來（不重寫一份篩選邏輯） */
function capture(handler, req) {
    return new Promise((resolve, reject) => {
        let code = 200;
        const fake = {
            status(c) { code = c; return fake; },
            json(body) { if (code >= 400)
                reject(Object.assign(new Error('export'), { status: code, body }));
            else
                resolve(body); return fake; },
        };
        req.exportAll = true;
        handler(req, fake).catch(reject);
    });
}
function sheet(wb, name, cols, rows) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width ?? Math.max(10, c.header.length * 2 + 2), style: c.fmt ? { numFmt: c.fmt } : {} }));
    ws.addRows(rows);
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    head.alignment = { vertical: 'middle' };
    head.height = 22;
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    return ws;
}
async function send(res, wb, name) {
    const buf = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${name}-${(0, dates_1.taipeiYMD)()}.xlsx`)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(Buffer.from(buf));
}
function book() {
    const wb = new exceljs_1.default.Workbook();
    wb.creator = 'AgentMate';
    wb.created = new Date();
    return wb;
}
async function exportListings(req, res) {
    delete req.query.page;
    const list = await capture(listingController_1.listListings, req);
    const admin = req.role === 'ADMIN';
    const rows = list
        .map((l) => ({ ...l, score: (0, domain_1.completenessScore)(l) }))
        .filter((l) => (req.query.quality === 'low' ? l.score < 80 : true))
        .map((l) => ({
        code: l.code, title: l.title, dealType: deal(l.dealType), type: PT[l.propertyType] ?? l.propertyType, status: LS[l.status] ?? l.status,
        city: l.city, district: l.district, address: l.address, community: l.community ?? '',
        price: n(l.price), floorPrice: n(l.floorPrice), buildingPing: n(l.buildingPing), mainPing: n(l.mainPing), landPing: n(l.landPing),
        layout: [l.rooms != null && `${l.rooms}房`, l.livingRooms != null && `${l.livingRooms}廳`, l.bathrooms != null && `${l.bathrooms}衛`].filter(Boolean).join(''),
        floor: [l.floor, l.totalFloors && `/${l.totalFloors}F`].filter(Boolean).join(''), builtYear: l.builtYear ?? null, parking: l.parking ?? '',
        mandateType: l.mandateType ? MT[l.mandateType] : '', mandateEnd: d(l.mandateEnd),
        owner: l.owner?.name ?? '', ownerPhone: l.owner?.phone ?? '', agent: l.agent?.name ?? '',
        showings: l._count?.showings ?? 0, photos: l.photos?.length ?? 0, score: l.score,
        hasMandate: l.documents?.some((x) => x.kind === '委託書') ? '有' : '', createdAt: d(l.createdAt), updatedAt: d(l.updatedAt),
    }));
    const wb = book();
    sheet(wb, '物件', [
        { header: '編號', key: 'code', width: 9 }, { header: '案名', key: 'title', width: 22 }, { header: '租售', key: 'dealType', width: 6 },
        { header: '類型', key: 'type' }, { header: '狀態', key: 'status' }, { header: '縣市', key: 'city' }, { header: '行政區', key: 'district' },
        { header: '地址', key: 'address', width: 30 }, { header: '社區', key: 'community', width: 14 },
        { header: '價格（售：萬／租：元）', key: 'price', width: 14, fmt: '#,##0.##' },
        ...(admin ? [{ header: '底價', key: 'floorPrice', fmt: '#,##0.##' }] : []),
        { header: '權狀坪數', key: 'buildingPing', fmt: '0.00' }, { header: '主建物坪數', key: 'mainPing', fmt: '0.00' }, { header: '土地坪數', key: 'landPing', fmt: '0.00' },
        { header: '格局', key: 'layout' }, { header: '樓層', key: 'floor' }, { header: '建築年', key: 'builtYear' }, { header: '車位', key: 'parking', width: 12 },
        { header: '委託', key: 'mandateType', width: 7 }, { header: '委託到期', key: 'mandateEnd', width: 12 }, { header: '委託書', key: 'hasMandate', width: 7 },
        { header: '屋主', key: 'owner' }, { header: '屋主電話', key: 'ownerPhone', width: 13 }, { header: '負責業務', key: 'agent' },
        { header: '帶看次數', key: 'showings' }, { header: '照片張數', key: 'photos' }, { header: '完整度', key: 'score' },
        { header: '建立日', key: 'createdAt', width: 12 }, { header: '更新日', key: 'updatedAt', width: 12 },
    ], rows);
    await send(res, wb, '物件清單');
}
async function exportClients(req, res) {
    delete req.query.page;
    const list = await capture(peopleController_1.listClients, req);
    const budget = (c) => {
        const u = c.dealType === 'SALE' ? '萬' : '元';
        const a = n(c.budgetMin), b = n(c.budgetMax);
        return a && b ? `${a.toLocaleString()}～${b.toLocaleString()}${u}` : b ? `${b.toLocaleString()}${u}以內` : a ? `${a.toLocaleString()}${u}以上` : '';
    };
    const wb = book();
    sheet(wb, '客戶', [
        { header: '姓名', key: 'name' }, { header: '電話', key: 'phone', width: 13 }, { header: 'LINE', key: 'lineId' }, { header: '等級', key: 'grade', width: 6 },
        { header: '買／租', key: 'dealType', width: 7 }, { header: '狀態', key: 'status' }, { header: '需求區域', key: 'area', width: 20 },
        { header: '類型', key: 'types', width: 14 }, { header: '預算', key: 'budget', width: 16 }, { header: '坪數', key: 'ping' }, { header: '房數', key: 'rooms', width: 7 },
        { header: '其他需求', key: 'requirement', width: 24 }, { header: '來源', key: 'source' }, { header: '負責業務', key: 'agent' },
        { header: '帶看次數', key: 'showings' }, { header: '上次聯繫', key: 'last', width: 12 }, { header: '下次追蹤', key: 'next', width: 12 },
        { header: '備註', key: 'note', width: 24 }, { header: '建立日', key: 'createdAt', width: 12 },
    ], list.map((c) => ({
        name: c.name, phone: c.phone, lineId: c.lineId ?? '', grade: c.grade, dealType: c.dealType === 'SALE' ? '買' : '租', status: CS[c.status] ?? c.status,
        area: (c.districts.length ? c.districts : c.cities).join('、'), types: c.propertyTypes.map((t) => PT[t] ?? t).join('、'),
        budget: budget(c), ping: [n(c.pingMin), n(c.pingMax)].some((x) => x) ? `${n(c.pingMin) ?? ''}～${n(c.pingMax) ?? ''}` : '',
        rooms: c.roomsMin ? `${c.roomsMin}房+` : '', requirement: c.requirement ?? '', source: c.source ?? '', agent: c.agent?.name ?? '',
        showings: c._count?.showings ?? 0, last: d(c.lastContactAt), next: d(c.nextFollowUpAt), note: c.note ?? '', createdAt: d(c.createdAt),
    })));
    await send(res, wb, '客戶清單');
}
const DEAL_COLS = [
    { header: '簽約日', key: 'signedAt', width: 12 }, { header: '物件編號', key: 'code', width: 9 }, { header: '案名', key: 'title', width: 22 },
    { header: '客戶', key: 'client' }, { header: '租售', key: 'dealType', width: 6 }, { header: '成交價（售：萬／租：元）', key: 'price', width: 14, fmt: '#,##0.##' },
    { header: '賣方服務費', key: 'sellerFee', fmt: '#,##0' }, { header: '買方服務費', key: 'buyerFee', fmt: '#,##0' }, { header: '服務費合計', key: 'fee', fmt: '#,##0' },
    { header: '階段', key: 'stage', width: 7 }, { header: '業績分配', key: 'splits', width: 34 }, { header: '備註', key: 'note', width: 20 },
];
async function exportDeals(req, res) {
    const list = await capture(pipelineController_1.listDeals, req);
    const wb = book();
    const ws = sheet(wb, '成交', DEAL_COLS, list.map((x) => ({
        signedAt: d(x.signedAt), code: x.listing?.code, title: x.listing?.title, client: x.client?.name ?? '', dealType: deal(x.dealType),
        price: n(x.price), sellerFee: x.sellerFee, buyerFee: x.buyerFee, fee: x.sellerFee + x.buyerFee, stage: DS[x.stage] ?? x.stage,
        splits: x.splits.map((s) => `${s.user?.name ?? '（已刪除）'} ${s.role} ${Number(s.percent)}%`).join('、'), note: x.note ?? '',
    })));
    const live = list.filter((x) => x.stage !== 'CANCELLED');
    ws.addRow({});
    ws.addRow({ signedAt: '合計（不含解約）', sellerFee: live.reduce((t, x) => t + x.sellerFee, 0), buyerFee: live.reduce((t, x) => t + x.buyerFee, 0), fee: live.reduce((t, x) => t + x.sellerFee + x.buyerFee, 0) }).font = { bold: true };
    await send(res, wb, '成交清單');
}
async function exportPerformance(req, res) {
    const r = await capture(overviewController_1.performance, req);
    const wb = book();
    const ws = sheet(wb, '業務業績', [
        { header: '業務', key: 'name', width: 12 }, { header: '新開發物件', key: 'newListings' }, { header: '完成帶看', key: 'showings' },
        { header: '客戶追蹤', key: 'followUps' }, { header: '出價', key: 'offers' }, { header: '成交件數', key: 'deals' },
        { header: '業績（服務費分配）', key: 'fee', width: 18, fmt: '#,##0' },
    ], r.agents.map((a) => ({ ...a, name: `${a.name}${a.active ? '' : '（停用）'}` })));
    ws.addRow({});
    ws.addRow({ name: '合計', deals: r.totals.deals, fee: r.totals.fee }).font = { bold: true };
    ws.addRow({ name: `期間：${d(r.from)} ～ ${(0, dates_1.taipeiYMD)(new Date(new Date(r.to).getTime() - 1))}` }).font = { italic: true, color: { argb: 'FF888888' } };
    sheet(wb, '成交明細', DEAL_COLS.filter((c) => !['sellerFee', 'buyerFee', 'note'].includes(c.key)), r.deals.map((x) => ({
        signedAt: d(x.signedAt), code: x.code, title: x.title, client: x.client ?? '', dealType: deal(x.dealType), price: n(x.price), fee: x.fee,
        stage: DS[x.stage] ?? x.stage, splits: x.splits,
    })));
    await send(res, wb, '業績報表');
}
const RS = { PENDING: '待處理', SCHEDULED: '已派工', IN_PROGRESS: '處理中', DONE: '已完工', ACCEPTED: '已驗收', CANCELLED: '取消' };
const UG = { HIGH: '高', MID: '中', LOW: '低' };
async function exportRepairs(req, res) {
    const list = await capture(repairController_1.listRepairs, req);
    const wb = book();
    sheet(wb, '維修案件', [
        { header: '案件編號', key: 'caseNo', width: 10 }, { header: '長／日', key: 'kind', width: 7 }, { header: '通報日期', key: 'reportedAt', width: 12 },
        { header: '物件', key: 'site', width: 16 }, { header: '維修地址', key: 'address', width: 30 }, { header: '位置', key: 'location', width: 12 },
        { header: '問題描述', key: 'description', width: 40 }, { header: '緊急程度', key: 'urgency', width: 8 }, { header: '通報人', key: 'reporter', width: 10 },
        { header: '聯絡方式', key: 'reporterPhone', width: 14 }, { header: '工種', key: 'trade', width: 10 }, { header: '維修人員', key: 'assignee', width: 10 },
        { header: '維修人員電話', key: 'assigneePhone', width: 14 }, { header: '預計維修日', key: 'scheduledAt', width: 12 }, { header: '狀態', key: 'status', width: 8 },
        { header: '完成日', key: 'doneAt', width: 12 }, { header: '維修結果', key: 'result', width: 30 }, { header: '驗收', key: 'accepted', width: 7 },
        { header: '費用歸屬', key: 'liability', width: 16 }, { header: '內部成本', key: 'cost', fmt: '#,##0' }, { header: '外部報價', key: 'quote', fmt: '#,##0' },
        { header: '已請款', key: 'billed', width: 7 }, { header: '報修照片', key: 'photos', width: 30 }, { header: '完工照片', key: 'donePhotos', width: 30 },
        { header: '備註', key: 'note', width: 24 },
    ], list.map((r) => ({
        ...r, kind: r.kind === 'DAILY' ? '日租' : '長租', reportedAt: d(r.reportedAt), site: r.site?.name ?? '', urgency: UG[r.urgency] ?? r.urgency,
        scheduledAt: d(r.scheduledAt), status: RS[r.status] ?? r.status, doneAt: d(r.doneAt), accepted: r.accepted ? '是' : '', cost: n(r.cost), quote: n(r.quote),
        billed: r.billed ? '是' : '', photos: (r.photos ?? []).join('\n'), donePhotos: (r.donePhotos ?? []).join('\n'),
    })));
    await send(res, wb, '維修案件');
}
