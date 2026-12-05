"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.realPriceStatus = realPriceStatus;
exports.realPriceImport = realPriceImport;
exports.realPriceDistricts = realPriceDistricts;
exports.realPriceSearch = realPriceSearch;
exports.listingRealPrice = listingRealPrice;
const app_1 = require("../app");
const realPriceService_1 = require("../services/realPriceService");
const n = (v) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
/** 匯入狀態與資料量 */
async function realPriceStatus(req, res) {
    const cities = await (0, realPriceService_1.storeCities)(req.userId);
    const counts = await app_1.prisma.realPrice.groupBy({ by: ['city', 'kind'], _count: true, _max: { transDate: true }, _min: { transDate: true } });
    const store = await app_1.prisma.user.findUnique({ where: { id: req.userId }, select: { realPriceCities: true } });
    res.json({ job: (0, realPriceService_1.importStatus)(), cities, configured: store?.realPriceCities ?? [], allCities: realPriceService_1.CITIES, counts });
}
/** 店長：設定縣市並開始匯入（背景執行） */
async function realPriceImport(req, res) {
    if (req.role !== 'ADMIN') {
        res.status(403).json({ error: '只有店長可以更新實價登錄資料' });
        return;
    }
    if (Array.isArray(req.body.cities)) {
        const cities = [...new Set(req.body.cities.map(realPriceService_1.normCity).filter((c) => realPriceService_1.CITIES.includes(c)))];
        await app_1.prisma.user.update({ where: { id: req.userId }, data: { realPriceCities: cities } });
    }
    const cities = await (0, realPriceService_1.storeCities)(req.userId);
    if (!cities.length) {
        res.status(400).json({ error: '請先選擇要匯入的縣市' });
        return;
    }
    const seasons = Math.min(12, Math.max(1, n(req.body.seasons) ?? 8));
    res.json((0, realPriceService_1.startImport)(cities, seasons));
}
async function realPriceDistricts(req, res) {
    const city = (0, realPriceService_1.normCity)(String(req.query.city ?? ''));
    const rows = await app_1.prisma.realPrice.findMany({ where: { city }, select: { district: true }, distinct: ['district'], orderBy: { district: 'asc' } });
    res.json(rows.map((r) => r.district));
}
/** 行情查詢 */
async function realPriceSearch(req, res) {
    const q = req.query;
    if (!q.city) {
        res.status(400).json({ error: '請選擇縣市' });
        return;
    }
    const query = {
        city: String(q.city), district: q.district ? String(q.district) : undefined,
        kind: q.kind === 'RENT' ? 'RENT' : 'SALE',
        types: q.type ? (0, realPriceService_1.typePrefixes)(String(q.type)) : null,
        road: q.road ? String(q.road).trim() : undefined,
        pingMin: n(q.pingMin), pingMax: n(q.pingMax), months: n(q.months) ?? 24, ageMax: n(q.ageMax),
    };
    const [stats, rows] = await Promise.all([(0, realPriceService_1.realPriceStats)(query), (0, realPriceService_1.searchRealPrice)({ ...query, take: 200 })]);
    res.json({ stats, rows });
}
/** 物件頁：附近成交行情（同區、同型態、坪數相近；同路段排前面） */
async function listingRealPrice(req, res) {
    const l = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const ping = l.buildingPing ? Number(l.buildingPing) : null;
    const types = (0, realPriceService_1.typePrefixes)(l.propertyType);
    const base = {
        city: l.city, district: l.district, kind: l.dealType, types,
        ...(ping ? { pingMin: Math.round(ping * 0.6), pingMax: Math.round(ping * 1.5) } : {}),
        months: l.dealType === 'SALE' ? 24 : 12,
    };
    let q = base;
    let all = await (0, realPriceService_1.realPriceStats)(q);
    let widened = false;
    if (all.count < 5 && ping) {
        q = { ...base, pingMin: undefined, pingMax: undefined };
        all = await (0, realPriceService_1.realPriceStats)(q);
        widened = true;
    }
    const road = (0, realPriceService_1.roadOf)(l.address);
    const onRoad = (r) => !!road && (r.road === road || r.address.includes(road));
    const [sameRoad, recent, roadRows] = await Promise.all([
        road ? (0, realPriceService_1.realPriceStats)(q, onRoad) : Promise.resolve(null),
        (0, realPriceService_1.searchRealPrice)({ ...q, take: 60 }),
        road ? (0, realPriceService_1.searchRealPrice)({ ...q, road, take: 30 }) : Promise.resolve([]),
    ]);
    const price = l.price ? Number(l.price) : null;
    const myUnit = price && ping ? Math.round((l.dealType === 'SALE' ? price * 10000 : price) / ping) : null;
    const seen = new Set(roadRows.map((r) => r.id));
    res.json({
        criteria: { city: (0, realPriceService_1.normCity)(l.city), district: l.district, types, ping, widened, road, months: base.months },
        myUnit,
        stats: all,
        sameRoad: { road, ...(sameRoad ?? { count: 0, median: null }) },
        rows: [...roadRows.map((r) => ({ ...r, sameRoad: true })), ...recent.filter((r) => !seen.has(r.id)).map((r) => ({ ...r, sameRoad: false }))].slice(0, 60),
        hasData: (await app_1.prisma.realPrice.count({ where: { city: (0, realPriceService_1.normCity)(l.city) } })) > 0,
    });
}
