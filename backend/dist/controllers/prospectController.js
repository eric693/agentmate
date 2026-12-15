"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listProspects = listProspects;
exports.getProspect = getProspect;
exports.createProspect = createProspect;
exports.updateProspect = updateProspect;
exports.deleteProspect = deleteProspect;
exports.addProspectLog = addProspectLog;
exports.updateProspectLog = updateProspectLog;
exports.deleteProspectLog = deleteProspectLog;
exports.convertProspect = convertProspect;
// 開發紀錄：還沒簽委託的潛在屋主／物件。簽約後一鍵轉成物件（含屋主資料）。
const crypto_1 = __importDefault(require("crypto"));
const client_1 = require("@prisma/client");
const app_1 = require("../app");
const domain_1 = require("../services/domain");
const twAddress_1 = require("../services/twAddress");
const audit_1 = require("../services/audit");
const dates_1 = require("../utils/dates");
const import591_1 = require("../services/import591");
const STATUSES = ['NEW', 'CONTACTING', 'VISITED', 'SIGNED', 'LOST'];
const PROPERTY_TYPES = ['APARTMENT', 'MANSION', 'BUILDING', 'TOWNHOUSE', 'SUITE', 'STORE', 'OFFICE', 'FACTORY', 'LAND', 'PARKING'];
const str = (v) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dec = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const dt = (v) => (v === undefined ? undefined : v ? new Date(String(v)) : null);
const url = (v) => (v === undefined ? undefined : /^https?:\/\/\S+$/i.test(String(v ?? '').trim()) ? String(v).trim().slice(0, 500) : null);
/** 匯入時讀到的 591 資料（只留轉物件會用到的欄位） */
const SOURCE_KEYS = ['title', 'propertyType', 'price', 'buildingPing', 'mainPing', 'rooms', 'livingRooms', 'bathrooms', 'floor', 'totalFloors',
    'builtYear', 'managementFee', 'parking', 'features', 'description', 'photos', 'posterRole'];
function sourceData(v) {
    if (v === undefined)
        return undefined;
    if (!v || typeof v !== 'object')
        return client_1.Prisma.DbNull;
    const src = v;
    const out = {};
    for (const k of SOURCE_KEYS)
        if (src[k] !== undefined && src[k] !== null)
            out[k] = src[k];
    if (Array.isArray(out.photos))
        out.photos = out.photos.map(String).filter((u) => /^https:\/\/img\d*\.591\.com\.tw\//.test(u)).slice(0, 30);
    if (Array.isArray(out.features))
        out.features = out.features.map(String).slice(0, 20);
    if (typeof out.description === 'string')
        out.description = out.description.slice(0, 3000);
    return JSON.stringify(out).length > 20000 ? client_1.Prisma.DbNull : out;
}
/** 業務只看自己的開發名單（有「可看全店客戶」權限或店長看全部） */
function scope(req) {
    const all = req.role === 'ADMIN' || (req.permissions ?? []).includes('clients_all');
    return { storeId: req.userId, ...(all ? {} : { agentId: req.authUserId }) };
}
async function storeAgent(req, id) {
    if (!id)
        return null;
    return app_1.prisma.user.findFirst({ where: { id: String(id), OR: [{ id: req.userId }, { ownerId: req.userId }] } });
}
/** 地址有填、行政區沒填 → 由地址自動判斷（地址沒寫縣市就用選的縣市） */
function fillRegion(f) {
    if (!f.address || f.district)
        return f;
    const r = (0, twAddress_1.parseTwAddress)(f.address);
    const r2 = r.city ? r : (0, twAddress_1.parseTwAddress)(`${f.city ?? ''}${f.address}`);
    return { ...f, city: r2.city ?? f.city, district: r2.district ?? f.district };
}
/** 防呆：開發電話不能重複（同店的開發名單、屋主都算）。回傳錯誤訊息；沒重複回 null */
async function duplicatePhone(req, phone, exceptId) {
    if (!phone)
        return null;
    const [prospects, owners] = await Promise.all([
        app_1.prisma.prospect.findMany({ where: { storeId: req.userId, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true, ownerName: true, phone: true, status: true, agent: { select: { name: true } } } }),
        app_1.prisma.owner.findMany({ where: { storeId: req.userId }, select: { id: true, name: true, phone: true, phone2: true } }),
    ]);
    const p = (0, domain_1.findSamePhone)(prospects, phone);
    if (p)
        return { error: `電話 ${phone} 已經在開發名單裡：「${p.ownerName}」（負責：${p.agent?.name ?? '未指派'}）`, duplicateId: p.id, kind: 'prospect' };
    const o = (0, domain_1.findSamePhone)(owners, phone, ['phone', 'phone2']);
    if (o)
        return { error: `電話 ${phone} 已經是屋主「${o.name}」`, duplicateId: o.id, kind: 'owner' };
    return null;
}
function fields(b) {
    return {
        ownerName: b.ownerName === undefined ? undefined : String(b.ownerName).trim(),
        phone: str(b.phone),
        dealType: b.dealType === 'SALE' || b.dealType === 'RENT' ? b.dealType : undefined,
        propertyType: b.propertyType === undefined ? undefined : PROPERTY_TYPES.includes(b.propertyType) ? b.propertyType : null,
        city: str(b.city), district: str(b.district), address: str(b.address), community: str(b.community),
        expectedPrice: dec(b.expectedPrice),
        source: str(b.source),
        status: STATUSES.includes(b.status) ? b.status : undefined,
        nextAt: dt(b.nextAt),
        note: str(b.note),
        sourceUrl: url(b.sourceUrl),
        sourceData: sourceData(b.sourceData),
    };
}
const include = {
    agent: { select: { id: true, name: true } },
    listing: { select: { id: true, code: true, title: true, status: true } },
    _count: { select: { logs: true } },
};
async function listProspects(req, res) {
    const q = req.query;
    const where = { ...scope(req) };
    if (q.status === 'open')
        where.status = { in: ['NEW', 'CONTACTING', 'VISITED'] };
    else if (q.status && STATUSES.includes(String(q.status)))
        where.status = String(q.status);
    if (q.source)
        where.source = String(q.source);
    if (q.dealType === 'SALE' || q.dealType === 'RENT')
        where.dealType = q.dealType;
    if (q.district)
        where.district = String(q.district);
    if (q.agentId)
        where.agentId = q.agentId === 'me' ? req.authUserId : String(q.agentId);
    if (q.due === '1')
        where.nextAt = { lt: new Date((0, dates_1.startOfTodayTaipei)().getTime() + dates_1.DAY_MS) };
    if (q.q) {
        const s = String(q.q);
        where.OR = [
            { ownerName: { contains: s } }, { phone: { contains: s } }, { address: { contains: s } },
            { community: { contains: s } }, { note: { contains: s } },
        ];
    }
    res.json(await app_1.prisma.prospect.findMany({ where, include, orderBy: [{ nextAt: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }], take: 500 }));
}
async function getProspect(req, res) {
    const p = await app_1.prisma.prospect.findFirst({
        where: { id: req.params.id, ...scope(req) },
        include: { ...include, logs: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'desc' } } },
    });
    if (!p) {
        res.status(404).json({ error: '找不到開發紀錄' });
        return;
    }
    res.json(p);
}
async function createProspect(req, res) {
    const f = fillRegion(fields(req.body));
    if (!f.ownerName) {
        res.status(400).json({ error: '請填寫屋主姓名（不知道全名可填「王先生」）' });
        return;
    }
    const dup = req.body.allowDuplicate ? null : await duplicatePhone(req, f.phone);
    if (dup) {
        res.status(409).json(dup);
        return;
    }
    const agent = (await storeAgent(req, req.body.agentId)) ?? { id: req.authUserId };
    const p = await app_1.prisma.prospect.create({
        data: { ...f, ownerName: f.ownerName, storeId: req.userId, agentId: agent.id, status: f.status ?? 'NEW' },
        include,
    });
    await (0, audit_1.audit)(req, 'create', 'prospect', p.id, p.ownerName);
    res.status(201).json(p);
}
async function updateProspect(req, res) {
    const cur = await app_1.prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
    if (!cur) {
        res.status(404).json({ error: '找不到開發紀錄' });
        return;
    }
    const f = fillRegion(fields(req.body));
    if (f.ownerName === '') {
        res.status(400).json({ error: '請填寫屋主姓名' });
        return;
    }
    const dup = req.body.allowDuplicate || !f.phone || f.phone === cur.phone ? null : await duplicatePhone(req, f.phone, cur.id);
    if (dup) {
        res.status(409).json(dup);
        return;
    }
    const agent = req.body.agentId ? await storeAgent(req, req.body.agentId) : undefined;
    if (agent === null) {
        res.status(400).json({ error: '找不到這位業務' });
        return;
    }
    const updated = await app_1.prisma.prospect.update({ where: { id: cur.id }, data: { ...f, agentId: agent?.id }, include });
    await (0, audit_1.audit)(req, 'update', 'prospect', cur.id, cur.ownerName, (0, audit_1.diff)(cur, updated, ['ownerName', 'phone', 'address', 'expectedPrice', 'status', 'source', 'agentId', 'nextAt', 'note']));
    res.json(updated);
}
async function deleteProspect(req, res) {
    const cur = await app_1.prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
    if (!cur) {
        res.status(404).json({ error: '找不到開發紀錄' });
        return;
    }
    await app_1.prisma.prospect.delete({ where: { id: cur.id } });
    await (0, audit_1.audit)(req, 'delete', 'prospect', cur.id, cur.ownerName, { 狀態: [cur.status, null] });
    res.json({ ok: true });
}
// ── 追蹤紀錄 ──
async function addProspectLog(req, res) {
    const cur = await app_1.prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
    if (!cur) {
        res.status(404).json({ error: '找不到開發紀錄' });
        return;
    }
    const content = String(req.body.content ?? '').trim();
    if (!content) {
        res.status(400).json({ error: '請填寫內容' });
        return;
    }
    const nextAt = req.body.nextAt ? new Date(req.body.nextAt) : null;
    const status = STATUSES.includes(req.body.status) && req.body.status !== 'SIGNED' ? req.body.status : cur.status === 'NEW' ? 'CONTACTING' : undefined;
    const [log] = await app_1.prisma.$transaction([
        app_1.prisma.prospectLog.create({ data: { prospectId: cur.id, userId: req.authUserId, method: str(req.body.method), content, nextAt } }),
        app_1.prisma.prospect.update({ where: { id: cur.id }, data: { lastContactAt: new Date(), nextAt, status } }),
    ]);
    res.status(201).json(log);
}
async function findLog(req) {
    const cur = await app_1.prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
    if (!cur)
        return null;
    const log = await app_1.prisma.prospectLog.findFirst({ where: { id: req.params.lid, prospectId: cur.id } });
    if (!log || (req.role !== 'ADMIN' && log.userId !== req.authUserId))
        return null;
    return log;
}
async function updateProspectLog(req, res) {
    const log = await findLog(req);
    if (!log) {
        res.status(404).json({ error: '找不到紀錄（只能修改自己寫的）' });
        return;
    }
    const content = req.body.content === undefined ? undefined : String(req.body.content).trim();
    if (content === '') {
        res.status(400).json({ error: '請填寫內容' });
        return;
    }
    res.json(await app_1.prisma.prospectLog.update({
        where: { id: log.id },
        data: { content, method: req.body.method === undefined ? undefined : str(req.body.method), nextAt: dt(req.body.nextAt) },
    }));
}
async function deleteProspectLog(req, res) {
    const log = await findLog(req);
    if (!log) {
        res.status(404).json({ error: '找不到紀錄（只能刪除自己寫的）' });
        return;
    }
    await app_1.prisma.prospectLog.delete({ where: { id: log.id } });
    res.json({ ok: true });
}
/** 簽到委託：建立（或沿用同電話的）屋主 + 物件（開發中），開發紀錄標為已簽 */
async function convertProspect(req, res) {
    const p = await app_1.prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
    if (!p) {
        res.status(404).json({ error: '找不到開發紀錄' });
        return;
    }
    if (p.listingId) {
        res.status(409).json({ error: '這筆已經轉成物件了', listingId: p.listingId });
        return;
    }
    if (!p.city || !p.district || !p.address) {
        res.status(400).json({ error: '轉成物件前，請先補上縣市、行政區與地址' });
        return;
    }
    // 從 591 匯入的開發：帶入規格、介紹、照片（照片下載失敗不影響轉物件）
    const s = (p.sourceData ?? {});
    const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const photos = Array.isArray(s.photos) && s.photos.length ? await (0, import591_1.download591Photos)(s.photos).catch(() => []) : [];
    const owner = (p.phone && (await app_1.prisma.owner.findFirst({ where: { storeId: req.userId, phone: p.phone } })))
        || (await app_1.prisma.owner.create({ data: { storeId: req.userId, name: p.ownerName, phone: p.phone ?? '', address: p.address, note: '由開發紀錄轉入' } }));
    for (let i = 0; i < 3; i++) {
        try {
            const listing = await app_1.prisma.$transaction(async (tx) => {
                const l = await tx.listing.create({
                    data: {
                        storeId: req.userId, code: await (0, domain_1.nextListingCode)(req.userId, p.dealType), dealType: p.dealType,
                        propertyType: p.propertyType ?? 'BUILDING', status: 'DEVELOPING',
                        title: (typeof s.title === 'string' && s.title.slice(0, 40)) || p.community || `${p.district}${p.address.replace(/\s/g, '').replace(/^.{2,3}[市縣]/, '').replace(/^.{1,4}?[區鄉鎮市]/, '').replace(/\d.*$/, '')}`,
                        city: p.city, district: p.district, address: p.address, community: p.community,
                        price: p.expectedPrice, ownerId: owner.id, agentId: p.agentId ?? req.authUserId,
                        publicToken: crypto_1.default.randomBytes(12).toString('base64url'), published: false,
                        description: (typeof s.description === 'string' && s.description) || p.note,
                        sourceUrl: p.sourceUrl, photos,
                        buildingPing: n(s.buildingPing), mainPing: n(s.mainPing), rooms: n(s.rooms), livingRooms: n(s.livingRooms), bathrooms: n(s.bathrooms),
                        floor: typeof s.floor === 'string' ? s.floor : null, totalFloors: n(s.totalFloors), builtYear: n(s.builtYear),
                        managementFee: n(s.managementFee), parking: typeof s.parking === 'string' ? s.parking : null,
                        features: Array.isArray(s.features) ? s.features.map(String) : [],
                    },
                });
                await tx.prospect.update({ where: { id: p.id }, data: { status: 'SIGNED', listingId: l.id } });
                return l;
            });
            await (0, audit_1.audit)(req, 'create', 'listing', listing.id, `${listing.code} ${listing.title}`, { 來源: [null, `開發紀錄：${p.ownerName}`] });
            res.status(201).json({ listingId: listing.id, code: listing.code, ownerId: owner.id });
            return;
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && i < 2)
                continue;
            throw e;
        }
    }
}
