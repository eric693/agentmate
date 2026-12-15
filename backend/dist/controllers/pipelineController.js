"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mineOnly = mineOnly;
exports.listShowings = listShowings;
exports.createShowing = createShowing;
exports.updateShowing = updateShowing;
exports.deleteShowing = deleteShowing;
exports.listOffers = listOffers;
exports.createOffer = createOffer;
exports.updateOffer = updateOffer;
exports.deleteOffer = deleteOffer;
exports.scopeDeals = scopeDeals;
exports.listDeals = listDeals;
exports.createDeal = createDeal;
exports.updateDeal = updateDeal;
exports.deleteDeal = deleteDeal;
const app_1 = require("../app");
const audit_1 = require("../services/audit");
const domain_1 = require("../services/domain");
const showingSms_1 = require("../services/showingSms");
const dates_1 = require("../utils/dates");
const str = (v) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dateOrNull = (v) => (v ? new Date(String(v)) : null);
/** 看不到全店客戶的業務：只看自己負責、或自己客戶的資料 */
function mineOnly(req) {
    return !(0, domain_1.canSeeAllClients)(req.role, req.permissions);
}
async function visibleClient(req, clientId) {
    return app_1.prisma.client.findFirst({
        where: { id: clientId, storeId: req.userId, ...(mineOnly(req) ? { agentId: req.authUserId } : {}) },
    });
}
async function storeListing(req, listingId) {
    return app_1.prisma.listing.findFirst({ where: { id: listingId, storeId: req.userId } });
}
async function storeAgent(req, agentId) {
    if (!agentId)
        return null;
    return app_1.prisma.user.findFirst({ where: { id: String(agentId), OR: [{ id: req.userId }, { ownerId: req.userId }] } });
}
// ══ 帶看 ═════════════════════════════════════════════════════
const showingInclude = {
    listing: { select: { id: true, code: true, title: true, address: true, city: true, district: true, addressPublic: true, keyStatus: true, keyNote: true } },
    client: { select: { id: true, name: true, phone: true } },
    agent: { select: { id: true, name: true } },
    _count: { select: { followUps: true } },
};
/** 搜尋：物件編號／案名／地址、客戶姓名／電話 */
function searchListingClient(s) {
    return [
        { listing: { code: { contains: s, mode: 'insensitive' } } },
        { listing: { title: { contains: s, mode: 'insensitive' } } },
        { listing: { address: { contains: s, mode: 'insensitive' } } },
        { client: { name: { contains: s } } },
        { client: { phone: { contains: s } } },
    ];
}
async function listShowings(req, res) {
    const q = req.query;
    const where = { storeId: req.userId };
    if (q.from || q.to)
        where.scheduledAt = { gte: q.from ? new Date(String(q.from)) : undefined, lt: q.to ? new Date(String(q.to)) : undefined };
    if (q.status)
        where.status = String(q.status);
    if (q.agentId)
        where.agentId = q.agentId === 'me' ? req.authUserId : String(q.agentId);
    const and = [];
    if (mineOnly(req))
        and.push({ OR: [{ agentId: req.authUserId }, { client: { agentId: req.authUserId } }] });
    if (q.q)
        and.push({ OR: searchListingClient(String(q.q)) });
    if (and.length)
        where.AND = and;
    res.json(await app_1.prisma.showing.findMany({ where, include: showingInclude, orderBy: { scheduledAt: 'asc' }, take: 1000 }));
}
async function createShowing(req, res) {
    const b = req.body;
    const listing = await storeListing(req, String(b.listingId ?? ''));
    const client = await visibleClient(req, String(b.clientId ?? ''));
    if (!listing || !client) {
        res.status(400).json({ error: '請選擇物件與客戶' });
        return;
    }
    const scheduledAt = dateOrNull(b.scheduledAt);
    if (!scheduledAt || isNaN(scheduledAt.getTime())) {
        res.status(400).json({ error: '請填寫帶看時間' });
        return;
    }
    const agent = (await storeAgent(req, b.agentId)) ?? { id: req.authUserId };
    const showing = await app_1.prisma.showing.create({
        data: {
            storeId: req.userId, listingId: listing.id, clientId: client.id, agentId: agent.id, scheduledAt,
            status: b.status === 'DONE' ? 'DONE' : 'SCHEDULED', interest: b.interest ? Math.min(5, Math.max(1, Number(b.interest))) : null,
            feedback: str(b.feedback),
        },
        include: showingInclude,
    });
    await (0, audit_1.audit)(req, 'create', 'showing', showing.id, `${showing.listing.code} ${showing.client.name}`);
    // 店長有開「預約後自動發簡訊」→ 傳確認簡訊給客戶（失敗不影響預約）
    const sms = showing.status === 'SCHEDULED' && b.sms !== false ? await (0, showingSms_1.smsShowingConfirm)(showing).catch(() => null) : null;
    res.status(201).json({ ...showing, sms });
}
async function updateShowing(req, res) {
    const cur = await app_1.prisma.showing.findFirst({
        where: { id: req.params.id, storeId: req.userId, ...(mineOnly(req) ? { OR: [{ agentId: req.authUserId }, { client: { agentId: req.authUserId } }] } : {}) },
    });
    if (!cur) {
        res.status(404).json({ error: '找不到帶看紀錄' });
        return;
    }
    const b = req.body;
    const scheduledAt = b.scheduledAt ? new Date(b.scheduledAt) : undefined;
    if (scheduledAt && isNaN(scheduledAt.getTime())) {
        res.status(400).json({ error: '帶看時間格式不正確' });
        return;
    }
    const listing = b.listingId ? await storeListing(req, String(b.listingId)) : undefined;
    const client = b.clientId ? await visibleClient(req, String(b.clientId)) : undefined;
    const agent = b.agentId ? await storeAgent(req, b.agentId) : undefined;
    if (listing === null || client === null || agent === null) {
        res.status(400).json({ error: '找不到選擇的物件、客戶或業務' });
        return;
    }
    const showing = await app_1.prisma.showing.update({
        where: { id: cur.id },
        data: {
            scheduledAt,
            listingId: listing?.id, clientId: client?.id, agentId: agent?.id,
            status: ['SCHEDULED', 'DONE', 'CANCELLED', 'NO_SHOW'].includes(b.status) ? b.status : undefined,
            interest: b.interest === undefined ? undefined : b.interest ? Math.min(5, Math.max(1, Number(b.interest))) : null,
            feedback: str(b.feedback),
            ...(scheduledAt && scheduledAt.getTime() !== cur.scheduledAt.getTime() ? { remindedAt: null } : {}),
        },
        include: showingInclude,
    });
    // 帶看完成 → 算一次客戶聯繫
    if (b.status === 'DONE')
        await app_1.prisma.client.update({ where: { id: cur.clientId }, data: { lastContactAt: new Date() } });
    await (0, audit_1.audit)(req, 'update', 'showing', cur.id, `${showing.listing.code} ${showing.client.name}`, (0, audit_1.diff)(cur, showing, ['scheduledAt', 'status', 'interest', 'feedback', 'agentId', 'listingId', 'clientId']));
    res.json(showing);
}
async function deleteShowing(req, res) {
    const cur = await app_1.prisma.showing.findFirst({
        where: { id: req.params.id, storeId: req.userId, ...(mineOnly(req) ? { agentId: req.authUserId } : {}) },
    });
    if (!cur) {
        res.status(404).json({ error: '找不到帶看紀錄' });
        return;
    }
    await app_1.prisma.showing.delete({ where: { id: cur.id } });
    await (0, audit_1.audit)(req, 'delete', 'showing', cur.id, null, { 帶看時間: [cur.scheduledAt.toISOString(), null] });
    res.json({ ok: true });
}
// ══ 出價 ═════════════════════════════════════════════════
const offerInclude = {
    listing: { select: { id: true, code: true, title: true, price: true, floorPrice: true, dealType: true, status: true } },
    client: { select: { id: true, name: true, phone: true } },
    agent: { select: { id: true, name: true } },
};
async function listOffers(req, res) {
    const where = { storeId: req.userId };
    const q = req.query;
    if (q.status)
        where.status = String(q.status);
    if (q.kind === 'DEPOSIT' || q.kind === 'OFFER')
        where.kind = q.kind;
    if (q.dealType === 'SALE' || q.dealType === 'RENT')
        where.listing = { dealType: q.dealType };
    if (q.agentId)
        where.agentId = q.agentId === 'me' ? req.authUserId : String(q.agentId);
    const and = [];
    if (mineOnly(req))
        and.push({ OR: [{ agentId: req.authUserId }, { client: { agentId: req.authUserId } }] });
    if (q.q)
        and.push({ OR: searchListingClient(String(q.q)) });
    if (and.length)
        where.AND = and;
    res.json(await app_1.prisma.offer.findMany({ where, include: offerInclude, orderBy: { createdAt: 'desc' }, take: 500 }));
}
async function createOffer(req, res) {
    const b = req.body;
    const listing = await storeListing(req, String(b.listingId ?? ''));
    const client = await visibleClient(req, String(b.clientId ?? ''));
    if (!listing || !client) {
        res.status(400).json({ error: '請選擇物件與客戶' });
        return;
    }
    if (['CLOSED', 'WITHDRAWN'].includes(listing.status)) {
        res.status(400).json({ error: '這個物件已成交或下架，不能再出價' });
        return;
    }
    const price = Number(b.price);
    if (!(price > 0)) {
        res.status(400).json({ error: '請填寫出價' });
        return;
    }
    const [offer] = await app_1.prisma.$transaction([
        app_1.prisma.offer.create({
            data: {
                storeId: req.userId, listingId: listing.id, clientId: client.id, agentId: req.authUserId,
                kind: b.kind === 'OFFER' ? 'OFFER' : 'DEPOSIT', price,
                deposit: b.deposit ? Math.round(Number(b.deposit)) : null,
                validUntil: dateOrNull(b.validUntil), note: str(b.note),
            },
            include: offerInclude,
        }),
        ...(listing.status === 'ACTIVE' ? [app_1.prisma.listing.update({ where: { id: listing.id }, data: { status: 'NEGOTIATING' } })] : []),
    ]);
    await (0, audit_1.audit)(req, 'create', 'offer', offer.id, `${offer.listing.code} ${offer.client.name}`, { 出價: [null, Number(offer.price)] });
    res.status(201).json(offer);
}
/** 沒有其他議價中的出價了 → 物件從「議價中」回到「委託中」 */
async function releaseListingIfIdle(listingId) {
    const pending = await app_1.prisma.offer.count({ where: { listingId, status: 'PENDING' } });
    if (pending === 0)
        await app_1.prisma.listing.updateMany({ where: { id: listingId, status: 'NEGOTIATING' }, data: { status: 'ACTIVE' } });
}
async function updateOffer(req, res) {
    const cur = await app_1.prisma.offer.findFirst({
        where: { id: req.params.id, storeId: req.userId, ...(mineOnly(req) ? { OR: [{ agentId: req.authUserId }, { client: { agentId: req.authUserId } }] } : {}) },
    });
    if (!cur) {
        res.status(404).json({ error: '找不到出價紀錄' });
        return;
    }
    const b = req.body;
    const agent = b.agentId ? await storeAgent(req, b.agentId) : undefined;
    if (agent === null) {
        res.status(400).json({ error: '找不到這位業務' });
        return;
    }
    const offer = await app_1.prisma.offer.update({
        where: { id: cur.id },
        data: {
            kind: b.kind === 'DEPOSIT' || b.kind === 'OFFER' ? b.kind : undefined,
            agentId: agent?.id,
            price: b.price !== undefined && Number(b.price) > 0 ? Number(b.price) : undefined,
            counterPrice: b.counterPrice === undefined ? undefined : b.counterPrice ? Number(b.counterPrice) : null,
            deposit: b.deposit === undefined ? undefined : b.deposit ? Math.round(Number(b.deposit)) : null,
            validUntil: b.validUntil === undefined ? undefined : dateOrNull(b.validUntil),
            status: ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(b.status) ? b.status : undefined,
            note: str(b.note),
        },
        include: offerInclude,
    });
    if (['REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(offer.status))
        await releaseListingIfIdle(cur.listingId);
    else if (offer.status === 'PENDING')
        await app_1.prisma.listing.updateMany({ where: { id: cur.listingId, status: 'ACTIVE' }, data: { status: 'NEGOTIATING' } });
    await (0, audit_1.audit)(req, 'update', 'offer', cur.id, `${offer.listing.code} ${offer.client.name}`, (0, audit_1.diff)(cur, offer, ['price', 'counterPrice', 'deposit', 'validUntil', 'status', 'kind', 'agentId', 'note']));
    res.json(offer);
}
async function deleteOffer(req, res) {
    const cur = await app_1.prisma.offer.findFirst({ where: { id: req.params.id, storeId: req.userId, ...(mineOnly(req) ? { agentId: req.authUserId } : {}) } });
    if (!cur) {
        res.status(404).json({ error: '找不到出價紀錄' });
        return;
    }
    await app_1.prisma.offer.delete({ where: { id: cur.id } });
    await (0, audit_1.audit)(req, 'delete', 'offer', cur.id, null, { 出價: [Number(cur.price), null], 狀態: [cur.status, null] });
    await releaseListingIfIdle(cur.listingId);
    res.json({ ok: true });
}
/** 物件、客戶狀態跟著成交紀錄走：還有有效（未解約）成交 → 已成交，否則回到委託中／追蹤中 */
async function syncAfterDeal(tx, listingId, clientIds) {
    const liveL = await tx.deal.count({ where: { listingId, stage: { not: 'CANCELLED' } } });
    if (liveL > 0)
        await tx.listing.update({ where: { id: listingId }, data: { status: 'CLOSED' } });
    else {
        const pending = await tx.offer.count({ where: { listingId, status: 'PENDING' } });
        await tx.listing.updateMany({ where: { id: listingId, status: 'CLOSED' }, data: { status: pending ? 'NEGOTIATING' : 'ACTIVE' } });
    }
    for (const id of new Set(clientIds.filter(Boolean))) {
        const liveC = await tx.deal.count({ where: { clientId: id, stage: { not: 'CANCELLED' } } });
        if (liveC > 0)
            await tx.client.update({ where: { id }, data: { status: 'CLOSED' } });
        else
            await tx.client.updateMany({ where: { id, status: 'CLOSED' }, data: { status: 'ACTIVE' } });
    }
}
const dealInclude = {
    listing: { select: { id: true, code: true, title: true, district: true, dealType: true, agentId: true } },
    client: { select: { id: true, name: true, phone: true } },
    splits: { include: { user: { select: { id: true, name: true } } } },
};
async function buildSplits(req, input, totalFee, fallbackAgents) {
    let splits = Array.isArray(input)
        ? input.map((s) => ({ userId: String(s.userId ?? ''), role: String(s.role ?? '銷售').slice(0, 10), percent: Number(s.percent) }))
        : [];
    if (splits.length === 0) {
        const ids = [...new Set(fallbackAgents.filter(Boolean))];
        splits = ids.length === 2
            ? [{ userId: ids[0], role: '開發', percent: 50 }, { userId: ids[1], role: '銷售', percent: 50 }]
            : [{ userId: ids[0] ?? req.authUserId, role: '開發＋銷售', percent: 100 }];
    }
    for (const s of splits) {
        if (!(await storeAgent(req, s.userId)))
            throw new Error('業績分配裡有找不到的業務');
        if (!(s.percent > 0 && s.percent <= 100))
            throw new Error('業績分配比例要介於 0～100');
    }
    const sum = splits.reduce((t, s) => t + s.percent, 0);
    if (Math.abs(sum - 100) > 0.01)
        throw new Error(`業績分配加總要是 100%（目前 ${sum}%）`);
    // 金額四捨五入後把誤差補給第一位，確保加總等於總服務費
    const rows = splits.map((s) => ({ ...s, amount: Math.round((totalFee * s.percent) / 100) }));
    rows[0].amount += totalFee - rows.reduce((t, r) => t + r.amount, 0);
    return rows;
}
/** 業績分配文字：林志明 開發 50%、店長 銷售 50% */
function splitText(splits) {
    return splits.map((s) => `${s.user?.name ?? '—'} ${s.role} ${Number(s.percent)}%`).join('、');
}
function scopeDeals(req) {
    return mineOnly(req)
        ? { storeId: req.userId, OR: [{ splits: { some: { userId: req.authUserId } } }, { client: { agentId: req.authUserId } }] }
        : { storeId: req.userId };
}
async function listDeals(req, res) {
    const q = req.query;
    const where = { ...scopeDeals(req) };
    if (q.from || q.to)
        where.signedAt = { gte: q.from ? new Date(String(q.from)) : undefined, lt: q.to ? new Date(String(q.to)) : undefined };
    if (q.stage)
        where.stage = String(q.stage);
    if (q.dealType === 'SALE' || q.dealType === 'RENT')
        where.dealType = q.dealType;
    const and = [];
    if (q.agentId)
        and.push({ splits: { some: { userId: q.agentId === 'me' ? req.authUserId : String(q.agentId) } } });
    if (q.q)
        and.push({ OR: searchListingClient(String(q.q)) });
    if (and.length)
        where.AND = [...(where.AND ?? []), ...and];
    res.json(await app_1.prisma.deal.findMany({ where, include: dealInclude, orderBy: { signedAt: 'desc' }, take: req.exportAll ? 20000 : 500 }));
}
async function createDeal(req, res) {
    const b = req.body;
    const listing = await storeListing(req, String(b.listingId ?? ''));
    if (!listing) {
        res.status(400).json({ error: '請選擇物件' });
        return;
    }
    const client = b.clientId ? await visibleClient(req, String(b.clientId)) : null;
    if (b.clientId && !client) {
        res.status(400).json({ error: '找不到客戶' });
        return;
    }
    if (listing.status === 'CLOSED' && (await app_1.prisma.deal.count({ where: { listingId: listing.id, stage: { not: 'CANCELLED' } } }))) {
        res.status(409).json({ error: '這個物件已經有成交紀錄了；要重新成交（例：出租物件再出租）請先把物件狀態改回「委託中」' });
        return;
    }
    const price = Number(b.price);
    const signedAt = dateOrNull(b.signedAt) ?? new Date();
    if (!(price > 0)) {
        res.status(400).json({ error: '請填寫成交價' });
        return;
    }
    const sellerFee = Math.max(0, Math.round(Number(b.sellerFee) || 0));
    const buyerFee = Math.max(0, Math.round(Number(b.buyerFee) || 0));
    let splits;
    try {
        splits = await buildSplits(req, b.splits, sellerFee + buyerFee, [listing.agentId ?? '', client?.agentId ?? req.authUserId]);
    }
    catch (e) {
        res.status(400).json({ error: e.message });
        return;
    }
    // 出租成交同時建立租約（公司代管／包租）
    const lz = listing.dealType === 'RENT' && b.lease && typeof b.lease === 'object' ? b.lease : null;
    const leaseTenant = lz ? String(lz.tenantName ?? client?.name ?? '').trim() : '';
    if (lz && !leaseTenant) {
        res.status(400).json({ error: '建立租約要填承租人（或先選客戶）' });
        return;
    }
    const leaseLandlord = lz && listing.ownerId ? (await app_1.prisma.owner.findUnique({ where: { id: listing.ownerId }, select: { name: true } }))?.name ?? null : null;
    const deal = await app_1.prisma.$transaction(async (tx) => {
        const d = await tx.deal.create({
            data: {
                storeId: req.userId, listingId: listing.id, clientId: client?.id ?? null, dealType: listing.dealType,
                price, signedAt, sellerFee, buyerFee, note: str(b.note),
                splits: { create: splits.map((s) => ({ userId: s.userId, role: s.role, percent: s.percent, amount: s.amount })) },
            },
            include: dealInclude,
        });
        await tx.listing.update({ where: { id: listing.id }, data: { status: 'CLOSED' } });
        if (client) {
            await tx.client.update({ where: { id: client.id }, data: { status: 'CLOSED' } });
            await tx.offer.updateMany({ where: { listingId: listing.id, clientId: client.id, status: 'PENDING' }, data: { status: 'ACCEPTED' } });
        }
        await tx.offer.updateMany({ where: { listingId: listing.id, status: 'PENDING' }, data: { status: 'REJECTED', note: '物件已成交' } });
        // 出租成交 + 勾選「建立租約」（公司代管／包租）：同時建立租約，之後收租、到期提醒都在租約頁
        if (lz) {
            const start = dateOrNull(lz.startDate) ?? signedAt;
            const end = dateOrNull(lz.endDate) ?? new Date(new Date(start).setFullYear(start.getFullYear() + 1) - dates_1.DAY_MS);
            const tenantName = leaseTenant;
            await tx.lease.create({
                data: {
                    storeId: req.userId, dealId: d.id, kind: ['包租', '代管', '其他'].includes(lz.kind) ? lz.kind : '代管',
                    tenantName, tenantPhone: String(lz.tenantPhone ?? client?.phone ?? '').trim() || null,
                    landlord: leaseLandlord, rent: Math.round(price), deposit: Number(lz.deposit) > 0 ? Math.round(Number(lz.deposit)) : null,
                    payDay: Number(lz.payDay) >= 1 && Number(lz.payDay) <= 31 ? Math.round(Number(lz.payDay)) : Number((0, dates_1.taipeiYMD)(start).slice(8, 10)),
                    startDate: start, endDate: end, status: 'ACTIVE', source: '出租成交',
                    note: `由成交建立：${listing.code} ${listing.title}（${listing.address}）`,
                },
            });
        }
        return d;
    });
    await (0, audit_1.audit)(req, 'create', 'deal', deal.id, `${listing.code} ${listing.title}`, {
        成交價: [null, price], 服務費: [null, sellerFee + buyerFee], 業績分配: [null, splitText(deal.splits)],
    });
    const limit = (0, domain_1.feeLimit)(listing.dealType, price);
    res.status(201).json({
        ...deal,
        warning: sellerFee + buyerFee > limit
            ? `服務費合計 ${(sellerFee + buyerFee).toLocaleString()} 元，超過法定上限 ${limit.toLocaleString()} 元（${listing.dealType === 'SALE' ? '成交價 6%' : '一個半月租金'}），請再確認`
            : null,
    });
}
async function updateDeal(req, res) {
    const cur = await app_1.prisma.deal.findFirst({ where: { id: req.params.id, ...scopeDeals(req) }, include: { listing: true, splits: { include: { user: { select: { name: true } } } } } });
    if (!cur) {
        res.status(404).json({ error: '找不到成交紀錄' });
        return;
    }
    const b = req.body;
    const stage = ['SIGNED', 'STAMPED', 'TAX_PAID', 'HANDED_OVER', 'CANCELLED'].includes(b.stage) ? b.stage : undefined;
    const sellerFee = b.sellerFee !== undefined ? Math.max(0, Math.round(Number(b.sellerFee) || 0)) : cur.sellerFee;
    const buyerFee = b.buyerFee !== undefined ? Math.max(0, Math.round(Number(b.buyerFee) || 0)) : cur.buyerFee;
    const feeChanged = sellerFee !== cur.sellerFee || buyerFee !== cur.buyerFee;
    let splits;
    if (b.splits !== undefined) {
        try {
            splits = await buildSplits(req, b.splits, sellerFee + buyerFee, [cur.listing.agentId ?? '', req.authUserId]);
        }
        catch (e) {
            res.status(400).json({ error: e.message });
            return;
        }
    }
    else if (feeChanged) {
        const total = sellerFee + buyerFee;
        const rows = (await app_1.prisma.dealSplit.findMany({ where: { dealId: cur.id }, orderBy: { id: 'asc' } }))
            .map((s) => ({ userId: s.userId, role: s.role, percent: Number(s.percent), amount: Math.round((total * Number(s.percent)) / 100) }));
        if (rows.length) {
            rows[0].amount += total - rows.reduce((t, r) => t + r.amount, 0);
            splits = rows;
        }
    }
    let clientId;
    if (b.clientId !== undefined) {
        if (!b.clientId)
            clientId = null;
        else {
            const c = await visibleClient(req, String(b.clientId));
            if (!c) {
                res.status(400).json({ error: '找不到這位客戶' });
                return;
            }
            clientId = c.id;
        }
    }
    const now = new Date();
    // 階段往回改（點錯時）：清掉後面階段的完成日期
    const ORDER = ['SIGNED', 'STAMPED', 'TAX_PAID', 'HANDED_OVER'];
    const back = stage && stage !== 'CANCELLED' ? ORDER.indexOf(stage) : -1;
    const clearDates = back >= 0 ? {
        ...(back < 1 ? { stampedAt: null } : {}),
        ...(back < 2 ? { taxPaidAt: null } : {}),
        ...(back < 3 ? { handoverAt: null } : {}),
    } : {};
    const deal = await app_1.prisma.$transaction(async (tx) => {
        if (splits) {
            await tx.dealSplit.deleteMany({ where: { dealId: cur.id } });
            await tx.dealSplit.createMany({ data: splits.map((s) => ({ dealId: cur.id, userId: s.userId, role: s.role, percent: s.percent, amount: s.amount })) });
        }
        const d = await tx.deal.update({
            where: { id: cur.id },
            data: {
                price: b.price !== undefined && Number(b.price) > 0 ? Number(b.price) : undefined,
                signedAt: b.signedAt ? new Date(b.signedAt) : undefined,
                sellerFee, buyerFee,
                clientId,
                note: str(b.note),
                stage,
                ...clearDates,
                ...(stage === 'STAMPED' && !cur.stampedAt ? { stampedAt: now } : {}),
                ...(stage === 'TAX_PAID' && !cur.taxPaidAt ? { taxPaidAt: now } : {}),
                ...(stage === 'HANDED_OVER' && !cur.handoverAt ? { handoverAt: now } : {}),
            },
            include: dealInclude,
        });
        // 解約／取消解約／換客戶：物件與客戶狀態重新對齊
        if ((stage && stage !== cur.stage && (stage === 'CANCELLED' || cur.stage === 'CANCELLED')) || (clientId !== undefined && clientId !== cur.clientId)) {
            await syncAfterDeal(tx, cur.listingId, [cur.clientId, d.clientId]);
        }
        // 解約：由這筆成交建立的租約一起結束；取消解約則恢復
        if (stage === 'CANCELLED' && cur.stage !== 'CANCELLED')
            await tx.lease.updateMany({ where: { dealId: cur.id, status: 'ACTIVE' }, data: { status: 'ENDED' } });
        if (cur.stage === 'CANCELLED' && stage && stage !== 'CANCELLED')
            await tx.lease.updateMany({ where: { dealId: cur.id, status: 'ENDED' }, data: { status: 'ACTIVE' } });
        return d;
    });
    const beforeSplits = splitText(cur.splits);
    await (0, audit_1.audit)(req, 'update', 'deal', cur.id, `${cur.listing.code} ${cur.listing.title}`, {
        ...(0, audit_1.diff)(cur, deal, ['price', 'signedAt', 'stage', 'sellerFee', 'buyerFee', 'clientId', 'note']),
        ...(beforeSplits !== splitText(deal.splits) ? { splits: [beforeSplits, splitText(deal.splits)] } : {}),
    });
    res.json(deal);
}
async function deleteDeal(req, res) {
    if (req.role !== 'ADMIN') {
        res.status(403).json({ error: '成交紀錄只有店長可以刪除（業務請改成「解約」）' });
        return;
    }
    const cur = await app_1.prisma.deal.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到成交紀錄' });
        return;
    }
    const full = await app_1.prisma.deal.findUnique({ where: { id: cur.id }, include: { listing: true, splits: { include: { user: { select: { name: true } } } } } });
    // 由這筆成交建立的租約：還沒收過租就一起刪；收過租就保留，只解除連結
    const leases = await app_1.prisma.lease.findMany({ where: { dealId: cur.id }, select: { id: true, _count: { select: { payments: true } } } });
    await app_1.prisma.$transaction([
        app_1.prisma.lease.deleteMany({ where: { id: { in: leases.filter((l) => !l._count.payments).map((l) => l.id) } } }),
        app_1.prisma.lease.updateMany({ where: { id: { in: leases.filter((l) => l._count.payments).map((l) => l.id) } }, data: { dealId: null } }),
        app_1.prisma.deal.delete({ where: { id: cur.id } }),
    ]);
    await (0, audit_1.audit)(req, 'delete', 'deal', cur.id, full ? `${full.listing.code} ${full.listing.title}` : null, {
        成交價: [Number(cur.price), null], 服務費: [cur.sellerFee + cur.buyerFee, null], 業績分配: [full ? splitText(full.splits) : '', null],
    });
    await syncAfterDeal(app_1.prisma, cur.listingId, [cur.clientId]);
    res.json({ ok: true });
}
