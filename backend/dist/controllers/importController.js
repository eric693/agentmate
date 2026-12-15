"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.import591 = import591;
const app_1 = require("../app");
const import591_1 = require("../services/import591");
// 每人每分鐘最多讀 10 次：只給業務一次貼一個網址用，不做大量抓取
const WINDOW_MS = 60000;
const LIMIT = 10;
const hits = new Map();
function throttled(userId) {
    const now = Date.now();
    const list = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
    if (list.length >= LIMIT)
        return true;
    list.push(now);
    hits.set(userId, list);
    return false;
}
/** 同店已經用這個 591 網址建過的開發／物件 */
async function existing(storeId, url) {
    const [prospects, listings] = await Promise.all([
        app_1.prisma.prospect.findMany({ where: { storeId, sourceUrl: url }, select: { id: true, ownerName: true, agent: { select: { name: true } } } }),
        app_1.prisma.listing.findMany({ where: { storeId, sourceUrl: url }, select: { id: true, code: true, title: true } }),
    ]);
    return [
        ...prospects.map((p) => ({ kind: 'prospect', id: p.id, label: `開發「${p.ownerName}」（${p.agent?.name ?? '未指派'}）` })),
        ...listings.map((l) => ({ kind: 'listing', id: l.id, label: `物件 ${l.code} ${l.title}` })),
    ];
}
async function import591(req, res) {
    const url = String(req.body?.url ?? '').trim();
    if (!(0, import591_1.parse591Url)(url)) {
        res.status(400).json({ error: '看不懂這個網址：請貼 591 租屋或中古屋的物件頁網址（例：https://rent.591.com.tw/12345678）' });
        return;
    }
    if (throttled(req.authUserId)) {
        res.status(429).json({ error: '讀取太頻繁，請一分鐘後再試' });
        return;
    }
    try {
        const data = await (0, import591_1.fetch591)(url);
        const photos = req.body?.photos ? await (0, import591_1.download591Photos)(data.photos) : undefined;
        res.json({ ...data, localPhotos: photos, existing: await existing(req.userId, data.sourceUrl) });
    }
    catch (e) {
        if (e instanceof import591_1.Import591Error) {
            res.status(422).json({ error: e.message });
            return;
        }
        console.warn('[591] fetch failed', url, e);
        res.status(502).json({ error: '連不上 591，讀不到資料，請稍後再試或手動填寫' });
    }
}
