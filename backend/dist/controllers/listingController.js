"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listListings = listListings;
exports.getListing = getListing;
exports.createListing = createListing;
exports.updateListing = updateListing;
exports.deleteListing = deleteListing;
exports.regenerateShare = regenerateShare;
exports.keyOut = keyOut;
exports.keyReturn = keyReturn;
exports.listingMatches = listingMatches;
exports.uploadListingPhoto = uploadListingPhoto;
const crypto_1 = __importDefault(require("crypto"));
const client_1 = require("@prisma/client");
const app_1 = require("../app");
const config_1 = require("../config");
const uploadService_1 = require("../services/uploadService");
const audit_1 = require("../services/audit");
const domain_1 = require("../services/domain");
const automation_1 = require("../services/automation");
const DEAL_TYPES = ['SALE', 'RENT'];
const PROPERTY_TYPES = ['APARTMENT', 'MANSION', 'BUILDING', 'TOWNHOUSE', 'SUITE', 'STORE', 'OFFICE', 'FACTORY', 'LAND', 'PARKING'];
const STATUSES = ['DEVELOPING', 'ACTIVE', 'NEGOTIATING', 'CLOSED', 'WITHDRAWN', 'EXPIRED'];
const KEY_STATUSES = ['NONE', 'IN_STORE', 'OUT', 'CODE_LOCK'];
const str = (v) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dec = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const int = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const date = (v) => (v === undefined ? undefined : v ? new Date(String(v)) : null);
/** 來源網址：只收 http(s)，避免存進 javascript: 之類的連結 */
const url = (v) => (v === undefined ? undefined : /^https?:\/\/\S+$/i.test(String(v ?? '').trim()) ? String(v).trim().slice(0, 500) : null);
const oneOf = (v, list) => (v === undefined ? undefined : list.includes(String(v)) ? String(v) : undefined);
/** 把表單資料轉成 Prisma 欄位（undefined = 不更新） */
function fields(b) {
    return {
        dealType: oneOf(b.dealType, DEAL_TYPES),
        propertyType: oneOf(b.propertyType, PROPERTY_TYPES),
        status: oneOf(b.status, STATUSES),
        title: b.title === undefined ? undefined : String(b.title).trim(),
        city: b.city === undefined ? undefined : String(b.city).trim(),
        district: b.district === undefined ? undefined : String(b.district).trim(),
        address: b.address === undefined ? undefined : String(b.address).trim(),
        addressPublic: str(b.addressPublic),
        community: str(b.community),
        price: dec(b.price),
        floorPrice: dec(b.floorPrice),
        managementFee: int(b.managementFee),
        landPing: dec(b.landPing),
        buildingPing: dec(b.buildingPing),
        mainPing: dec(b.mainPing),
        rooms: int(b.rooms),
        livingRooms: int(b.livingRooms),
        bathrooms: int(b.bathrooms),
        floor: str(b.floor),
        totalFloors: int(b.totalFloors),
        builtYear: int(b.builtYear),
        parking: str(b.parking),
        orientation: str(b.orientation),
        features: Array.isArray(b.features) ? b.features.map((f) => String(f).trim()).filter(Boolean).slice(0, 20) : undefined,
        description: str(b.description),
        mandateType: b.mandateType === undefined ? undefined : b.mandateType === 'EXCLUSIVE' || b.mandateType === 'GENERAL' ? b.mandateType : null,
        mandateStart: date(b.mandateStart),
        mandateEnd: date(b.mandateEnd),
        sellerFeeRate: dec(b.sellerFeeRate),
        buyerFeeRate: dec(b.buyerFeeRate),
        keyStatus: oneOf(b.keyStatus, KEY_STATUSES),
        keyNote: str(b.keyNote),
        published: typeof b.published === 'boolean' ? b.published : undefined,
        sourceUrl: url(b.sourceUrl),
    };
}
/** 照片：保留既有網址（必須是本系統上傳的），新的 data URL 存檔 */
function savePhotos(input) {
    if (!Array.isArray(input))
        return undefined;
    return input.slice(0, 30).map((p) => {
        const s = String(p);
        if (s.startsWith('/uploads/listings/'))
            return s;
        if (s.startsWith('data:image/'))
            return (0, uploadService_1.saveBase64Image)(s, 'listings');
        return null;
    }).filter((p) => Boolean(p));
}
async function validRefs(storeId, ownerId, agentId) {
    if (ownerId && !(await app_1.prisma.owner.findFirst({ where: { id: String(ownerId), storeId } })))
        return '找不到屋主';
    if (agentId && !(await app_1.prisma.user.findFirst({ where: { id: String(agentId), OR: [{ id: storeId }, { ownerId: storeId }] } })))
        return '找不到業務';
    return null;
}
const listInclude = {
    owner: { select: { id: true, name: true, phone: true } },
    agent: { select: { id: true, name: true } },
    _count: { select: { showings: true, offers: { where: { status: 'PENDING' } } } },
    documents: { select: { kind: true } },
};
async function listListings(req, res) {
    const q = req.query;
    const where = { storeId: req.userId };
    if (q.status && STATUSES.includes(String(q.status)))
        where.status = String(q.status);
    else if (q.status === 'open')
        where.status = { in: ['DEVELOPING', 'ACTIVE', 'NEGOTIATING'] };
    if (q.dealType && DEAL_TYPES.includes(String(q.dealType)))
        where.dealType = String(q.dealType);
    if (q.propertyType && PROPERTY_TYPES.includes(String(q.propertyType)))
        where.propertyType = String(q.propertyType);
    if (q.agentId)
        where.agentId = q.agentId === 'me' ? req.authUserId : String(q.agentId);
    if (q.district)
        where.district = String(q.district);
    if (q.priceMin || q.priceMax)
        where.price = { gte: q.priceMin ? Number(q.priceMin) : undefined, lte: q.priceMax ? Number(q.priceMax) : undefined };
    if (q.q) {
        const s = String(q.q);
        where.OR = [
            { title: { contains: s, mode: 'insensitive' } }, { code: { contains: s, mode: 'insensitive' } },
            { address: { contains: s, mode: 'insensitive' } }, { community: { contains: s, mode: 'insensitive' } },
            { owner: { name: { contains: s } } }, { owner: { phone: { contains: s } } },
        ];
    }
    if (q.quality === 'nodoc')
        where.documents = { none: { kind: '委託書' } };
    if (!q.page) {
        // 不分頁（下拉選單等）：最多 500 筆
        res.json(await app_1.prisma.listing.findMany({ where, include: listInclude, orderBy: { updatedAt: 'desc' }, take: req.exportAll ? 20000 : 500 }));
        return;
    }
    // 分頁：完整度要算過才能篩選／排序，所以先取出符合條件的（店內物件量級在數千筆內），再排序切頁
    const rows = (await app_1.prisma.listing.findMany({ where, include: listInclude, orderBy: { updatedAt: 'desc' }, take: 5000 }))
        .map((l) => ({ ...l, score: (0, domain_1.completenessScore)(l) }))
        .filter((l) => (q.quality === 'low' ? l.score < 80 : true));
    const price = (l) => Number(l.price ?? 0);
    const sorters = {
        priceDesc: (a, b) => price(b) - price(a),
        priceAsc: (a, b) => price(a) - price(b),
        score: (a, b) => a.score - b.score,
        mandate: (a, b) => (a.mandateEnd?.getTime() ?? Infinity) - (b.mandateEnd?.getTime() ?? Infinity),
        created: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    };
    if (sorters[String(q.sort)])
        rows.sort(sorters[String(q.sort)]);
    const page = Math.max(1, Number(q.page) || 1);
    const size = Math.min(100, Math.max(6, Number(q.size) || 24));
    res.json({ items: rows.slice((page - 1) * size, page * size), total: rows.length, page, size });
}
async function getListing(req, res) {
    const l = await app_1.prisma.listing.findFirst({
        where: { id: req.params.id, storeId: req.userId },
        include: {
            owner: true,
            agent: { select: { id: true, name: true, phone: true } },
            showings: { include: { client: { select: { id: true, name: true, phone: true } }, agent: { select: { name: true } } }, orderBy: { scheduledAt: 'desc' } },
            offers: { include: { client: { select: { id: true, name: true } }, agent: { select: { name: true } } }, orderBy: { createdAt: 'desc' } },
            deals: { include: { client: { select: { id: true, name: true } } }, orderBy: { signedAt: 'desc' } },
            keyLogs: { include: { user: { select: { name: true } } }, orderBy: { outAt: 'desc' }, take: 30 },
            priceLogs: { orderBy: { createdAt: 'desc' } },
            documents: { select: { kind: true } },
        },
    });
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    res.json({ ...l, shareUrl: l.publicToken ? `${config_1.config.appUrl}/l/${l.publicToken}` : null });
}
async function createListing(req, res) {
    const b = req.body;
    const f = fields(b);
    if (!f.title || !f.city || !f.district || !f.address) {
        res.status(400).json({ error: '請填寫案名、縣市、行政區與地址' });
        return;
    }
    const refErr = await validRefs(req.userId, b.ownerId, b.agentId);
    if (refErr) {
        res.status(400).json({ error: refErr });
        return;
    }
    const dealType = f.dealType ?? 'SALE';
    // 編號可能同時被兩個人搶到，撞號就重試
    for (let i = 0; i < 3; i++) {
        try {
            const listing = await app_1.prisma.listing.create({
                data: {
                    ...f,
                    dealType,
                    title: f.title,
                    city: f.city,
                    district: f.district,
                    address: f.address,
                    photos: savePhotos(b.photos) ?? [],
                    storeId: req.userId,
                    code: await (0, domain_1.nextListingCode)(req.userId, dealType),
                    ownerId: b.ownerId || null,
                    agentId: b.agentId || req.authUserId,
                    publicToken: crypto_1.default.randomBytes(12).toString('base64url'),
                },
                include: listInclude,
            });
            await (0, audit_1.audit)(req, 'create', 'listing', listing.id, `${listing.code} ${listing.title}`);
            if (listing.status === 'ACTIVE')
                (0, automation_1.notifyListingMatches)(listing.id).catch(() => { });
            res.status(201).json(listing);
            return;
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && i < 2)
                continue;
            throw e;
        }
    }
}
async function updateListing(req, res) {
    const cur = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const b = req.body;
    const refErr = await validRefs(req.userId, b.ownerId, b.agentId);
    if (refErr) {
        res.status(400).json({ error: refErr });
        return;
    }
    const f = fields(b);
    if (f.title === '' || f.city === '' || f.district === '' || f.address === '') {
        res.status(400).json({ error: '案名、縣市、行政區與地址不能空白' });
        return;
    }
    const priceChanged = f.price !== undefined && Number(cur.price ?? NaN) !== Number(f.price ?? NaN);
    // 委託到期的物件把委託期限延到以後（狀態沒有另外改）→ 自動回到委託中
    if (cur.status === 'EXPIRED' && (f.status === undefined || f.status === 'EXPIRED') && f.mandateEnd && f.mandateEnd.getTime() >= Date.now())
        f.status = 'ACTIVE';
    const me = priceChanged ? await app_1.prisma.user.findUnique({ where: { id: req.authUserId }, select: { name: true } }) : null;
    const listing = await app_1.prisma.listing.update({
        where: { id: cur.id },
        data: {
            ...f,
            photos: savePhotos(b.photos),
            ownerId: b.ownerId === undefined ? undefined : b.ownerId || null,
            agentId: b.agentId === undefined ? undefined : b.agentId || null,
            ...(priceChanged ? { priceLogs: { create: { oldPrice: cur.price, newPrice: f.price, byName: me?.name } } } : {}),
        },
        include: listInclude,
    });
    // 下架：還在議價的出價一併結束
    if (listing.status === 'WITHDRAWN' && cur.status !== 'WITHDRAWN') {
        await app_1.prisma.offer.updateMany({ where: { listingId: cur.id, status: 'PENDING' }, data: { status: 'REJECTED', note: '物件已下架' } });
    }
    await (0, audit_1.audit)(req, 'update', 'listing', cur.id, `${cur.code} ${cur.title}`, (0, audit_1.diff)(cur, listing));
    if (listing.status === 'ACTIVE' && cur.status !== 'ACTIVE')
        (0, automation_1.notifyListingMatches)(listing.id).catch(() => { });
    res.json(listing);
}
async function deleteListing(req, res) {
    const cur = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId }, include: { _count: { select: { deals: true } } } });
    if (!cur) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    if (cur._count.deals > 0) {
        res.status(409).json({ error: '這個物件有成交紀錄，不能刪除（可改成「下架」）' });
        return;
    }
    // 由開發轉來的物件被刪掉：開發回到「聯繫中」，並留一筆紀錄
    const fromProspects = await app_1.prisma.prospect.findMany({ where: { listingId: cur.id, status: 'SIGNED' }, select: { id: true } });
    await app_1.prisma.$transaction([
        ...fromProspects.flatMap((p) => [
            app_1.prisma.prospect.update({ where: { id: p.id }, data: { status: 'CONTACTING', listingId: null } }),
            app_1.prisma.prospectLog.create({ data: { prospectId: p.id, userId: req.authUserId, method: '其他', content: `轉成的物件 ${cur.code} ${cur.title} 已被刪除，開發狀態改回「聯繫中」。` } }),
        ]),
        app_1.prisma.listing.delete({ where: { id: cur.id } }),
    ]);
    await (0, audit_1.audit)(req, 'delete', 'listing', cur.id, `${cur.code} ${cur.title}`, { 價格: [Number(cur.price ?? 0), null], 狀態: [cur.status, null] });
    res.json({ ok: true });
}
/** 重新產生分享連結（舊連結失效） */
async function regenerateShare(req, res) {
    const cur = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const token = crypto_1.default.randomBytes(12).toString('base64url');
    await app_1.prisma.listing.update({ where: { id: cur.id }, data: { publicToken: token } });
    res.json({ shareUrl: `${config_1.config.appUrl}/l/${token}` });
}
// ── 鑰匙借還 ──
async function keyOut(req, res) {
    const cur = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const open = await app_1.prisma.keyLog.findFirst({ where: { listingId: cur.id, returnedAt: null } });
    if (open) {
        res.status(409).json({ error: '鑰匙還沒歸還，請先登記歸還' });
        return;
    }
    await app_1.prisma.$transaction([
        app_1.prisma.keyLog.create({ data: { listingId: cur.id, userId: req.authUserId, purpose: str(req.body.purpose), borrower: str(req.body.borrower) } }),
        app_1.prisma.listing.update({ where: { id: cur.id }, data: { keyStatus: 'OUT' } }),
    ]);
    res.json({ ok: true });
}
async function keyReturn(req, res) {
    const cur = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const open = await app_1.prisma.keyLog.findFirst({ where: { listingId: cur.id, returnedAt: null } });
    await app_1.prisma.$transaction([
        ...(open ? [app_1.prisma.keyLog.update({ where: { id: open.id }, data: { returnedAt: new Date() } })] : []),
        app_1.prisma.listing.update({ where: { id: cur.id }, data: { keyStatus: 'IN_STORE' } }),
    ]);
    res.json({ ok: true });
}
/** 這個物件適合推給哪些客戶 */
async function listingMatches(req, res) {
    const l = await app_1.prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const clients = await app_1.prisma.client.findMany({
        where: {
            storeId: req.userId,
            status: 'ACTIVE',
            dealType: l.dealType,
            ...((0, domain_1.canSeeAllClients)(req.role, req.permissions) ? {} : { agentId: req.authUserId }),
        },
        include: { agent: { select: { name: true } } },
    });
    const out = clients
        .map((c) => ({ c, m: (0, domain_1.matchScore)(l, c) }))
        .filter((x) => x.m && x.m.score >= 50)
        .sort((a, b) => b.m.score - a.m.score || a.c.grade.localeCompare(b.c.grade))
        .slice(0, 50)
        .map(({ c, m }) => ({ id: c.id, name: c.name, phone: c.phone, grade: c.grade, agentName: c.agent?.name ?? null, ...m }));
    res.json(out);
}
/** 單張照片上傳：表單選照片時就逐張上傳，儲存物件時只送網址（避免一次送幾十張超過大小上限） */
async function uploadListingPhoto(req, res) {
    const url = (0, uploadService_1.saveBase64Image)(String(req.body?.data ?? ''), 'listings');
    if (!url) {
        res.status(400).json({ error: '照片格式不支援或超過 8MB（請用 JPG、PNG、WebP）' });
        return;
    }
    res.status(201).json({ url });
}
