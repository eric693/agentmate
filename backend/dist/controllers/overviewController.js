"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dashboard = dashboard;
exports.calendar = calendar;
exports.performance = performance;
exports.getStore = getStore;
exports.updateStore = updateStore;
exports.publicListing = publicListing;
const app_1 = require("../app");
const domain_1 = require("../services/domain");
const audit_1 = require("../services/audit");
const dates_1 = require("../utils/dates");
// ── 總覽 ─────────────────────────────────────────────────────
/** 儀表板圖表資料 */
async function dashboardCharts(storeId, me, mine, y, m) {
    var _a;
    // 近 6 個月的月初（台北時間）
    const months = [];
    for (let i = 5; i >= 0; i--) {
        let yy = y, mm = m - i;
        while (mm < 1) {
            mm += 12;
            yy -= 1;
        }
        const end = mm === 12 ? (0, dates_1.startOfMonthTaipei)(yy + 1, 1) : (0, dates_1.startOfMonthTaipei)(yy, mm + 1);
        months.push({ label: `${mm}月`, start: (0, dates_1.startOfMonthTaipei)(yy, mm), end });
    }
    const from = months[0].start;
    const monthStart = months[5].start;
    const clientScope = mine ? { agentId: me } : {};
    const [byStatus, byType, deals, newListings, showings, offers, grades, splits, team] = await Promise.all([
        app_1.prisma.listing.groupBy({ by: ['status'], where: { storeId }, _count: true }),
        app_1.prisma.listing.groupBy({ by: ['propertyType', 'dealType'], where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING'] } }, _count: true }),
        app_1.prisma.deal.findMany({ where: { storeId, signedAt: { gte: from }, stage: { not: 'CANCELLED' } }, select: { signedAt: true, sellerFee: true, buyerFee: true, dealType: true } }),
        app_1.prisma.listing.findMany({ where: { storeId, createdAt: { gte: from } }, select: { createdAt: true } }),
        app_1.prisma.showing.findMany({ where: { storeId, scheduledAt: { gte: from }, status: 'DONE' }, select: { scheduledAt: true } }),
        app_1.prisma.offer.findMany({ where: { storeId, createdAt: { gte: from } }, select: { createdAt: true } }),
        app_1.prisma.client.groupBy({ by: ['grade'], where: { storeId, status: 'ACTIVE', ...clientScope }, _count: true }),
        app_1.prisma.dealSplit.findMany({ where: { deal: { storeId, signedAt: { gte: monthStart }, stage: { not: 'CANCELLED' } } }, select: { userId: true, amount: true } }),
        app_1.prisma.user.findMany({ where: { OR: [{ id: storeId }, { ownerId: storeId }], active: true }, select: { id: true, name: true } }),
    ]);
    const inMonth = (d, mo) => d >= mo.start && d < mo.end;
    const typeMap = {};
    for (const r of byType) {
        typeMap[_a = r.propertyType] ?? (typeMap[_a] = { sale: 0, rent: 0 });
        typeMap[r.propertyType][r.dealType === 'SALE' ? 'sale' : 'rent'] += r._count;
    }
    return {
        listingStatus: byStatus.map((r) => ({ key: r.status, value: r._count })),
        propertyTypes: Object.entries(typeMap).map(([key, v]) => ({ key, ...v })).sort((a, b) => b.sale + b.rent - a.sale - a.rent),
        monthly: months.map((mo) => {
            const ds = deals.filter((d) => inMonth(d.signedAt, mo));
            return {
                month: mo.label,
                deals: ds.length,
                fee: ds.reduce((t, d) => t + d.sellerFee + d.buyerFee, 0),
                newListings: newListings.filter((x) => inMonth(x.createdAt, mo)).length,
                showings: showings.filter((x) => inMonth(x.scheduledAt, mo)).length,
                offers: offers.filter((x) => inMonth(x.createdAt, mo)).length,
            };
        }),
        clientGrades: grades.map((g) => ({ key: g.grade, value: g._count })),
        agentFees: team
            .map((u) => ({ name: u.name, fee: splits.filter((s) => s.userId === u.id).reduce((t, s) => t + s.amount, 0) }))
            .sort((a, b) => b.fee - a.fee),
    };
}
async function dashboard(req, res) {
    const storeId = req.userId;
    const me = req.authUserId;
    const mine = !(0, domain_1.canSeeAllClients)(req.role, req.permissions);
    const today = (0, dates_1.startOfTodayTaipei)();
    const tomorrow = new Date(today.getTime() + dates_1.DAY_MS);
    const [y, m] = (0, dates_1.taipeiYMD)().split('-').map(Number);
    const monthStart = (0, dates_1.startOfMonthTaipei)(y, m);
    const in30 = new Date(today.getTime() + 30 * dates_1.DAY_MS);
    const [listingCounts, expiring, todayShowings, dueClients, pendingOffers, monthDeals, myMonthSplits] = await Promise.all([
        app_1.prisma.listing.groupBy({ by: ['status', 'dealType'], where: { storeId }, _count: true }),
        app_1.prisma.listing.findMany({
            where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING'] }, mandateEnd: { gte: today, lte: in30 } },
            select: { id: true, code: true, title: true, mandateEnd: true, mandateType: true, agent: { select: { name: true } } },
            orderBy: { mandateEnd: 'asc' },
        }),
        app_1.prisma.showing.findMany({
            where: {
                storeId, scheduledAt: { gte: today, lt: tomorrow }, status: { in: ['SCHEDULED', 'DONE'] },
                ...(mine ? { OR: [{ agentId: me }, { client: { agentId: me } }] } : {}),
            },
            include: { listing: { select: { id: true, code: true, title: true, address: true } }, client: { select: { id: true, name: true, phone: true } }, agent: { select: { name: true } } },
            orderBy: { scheduledAt: 'asc' },
        }),
        app_1.prisma.client.findMany({
            where: { storeId, status: 'ACTIVE', nextFollowUpAt: { lt: tomorrow }, ...(mine ? { agentId: me } : {}) },
            select: { id: true, name: true, phone: true, grade: true, nextFollowUpAt: true, agent: { select: { name: true } } },
            orderBy: { nextFollowUpAt: 'asc' },
            take: 30,
        }),
        app_1.prisma.offer.findMany({
            where: { storeId, status: 'PENDING', ...(mine ? { OR: [{ agentId: me }, { client: { agentId: me } }] } : {}) },
            include: { listing: { select: { id: true, code: true, title: true } }, client: { select: { id: true, name: true } } },
            orderBy: { createdAt: 'desc' },
        }),
        app_1.prisma.deal.findMany({ where: { storeId, signedAt: { gte: monthStart }, stage: { not: 'CANCELLED' } }, select: { sellerFee: true, buyerFee: true } }),
        app_1.prisma.dealSplit.findMany({ where: { userId: me, deal: { storeId, signedAt: { gte: monthStart }, stage: { not: 'CANCELLED' } } }, select: { amount: true } }),
    ]);
    const count = (statuses, dealType) => listingCounts.filter((c) => statuses.includes(c.status) && (!dealType || c.dealType === dealType)).reduce((t, c) => t + c._count, 0);
    const charts = await dashboardCharts(storeId, me, mine, y, m);
    res.json({
        charts,
        listings: {
            saleOpen: count(['ACTIVE', 'NEGOTIATING'], 'SALE'),
            rentOpen: count(['ACTIVE', 'NEGOTIATING'], 'RENT'),
            developing: count(['DEVELOPING']),
            negotiating: count(['NEGOTIATING']),
        },
        month: {
            deals: monthDeals.length,
            fee: monthDeals.reduce((t, d) => t + d.sellerFee + d.buyerFee, 0),
            myFee: myMonthSplits.reduce((t, s) => t + s.amount, 0),
        },
        expiring,
        todayShowings,
        dueClients,
        pendingOffers,
    });
}
// ── 行事曆：帶看、追蹤、委託到期 ───────────────────────────────────
async function calendar(req, res) {
    const storeId = req.userId;
    const me = req.authUserId;
    const mine = !(0, domain_1.canSeeAllClients)(req.role, req.permissions);
    const from = req.query.from ? new Date(String(req.query.from)) : (0, dates_1.startOfTodayTaipei)();
    const to = req.query.to ? new Date(String(req.query.to)) : new Date(from.getTime() + 42 * dates_1.DAY_MS);
    const allProspects = req.role === 'ADMIN' || (req.permissions ?? []).includes('clients_all');
    const [showings, followUps, mandates, prospects] = await Promise.all([
        app_1.prisma.showing.findMany({
            where: { storeId, scheduledAt: { gte: from, lt: to }, status: { not: 'CANCELLED' }, ...(mine ? { OR: [{ agentId: me }, { client: { agentId: me } }] } : {}) },
            include: { listing: { select: { id: true, code: true, title: true } }, client: { select: { id: true, name: true } }, agent: { select: { name: true } } },
        }),
        app_1.prisma.client.findMany({
            where: { storeId, status: 'ACTIVE', nextFollowUpAt: { gte: from, lt: to }, ...(mine ? { agentId: me } : {}) },
            select: { id: true, name: true, grade: true, nextFollowUpAt: true },
        }),
        app_1.prisma.listing.findMany({
            where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING', 'DEVELOPING'] }, mandateEnd: { gte: from, lt: to } },
            select: { id: true, code: true, title: true, mandateEnd: true },
        }),
        app_1.prisma.prospect.findMany({
            where: { storeId, status: { in: ['NEW', 'CONTACTING', 'VISITED'] }, nextAt: { gte: from, lt: to }, ...(allProspects ? {} : { agentId: me }) },
            select: { id: true, ownerName: true, address: true, community: true, nextAt: true, agent: { select: { name: true } } },
        }),
    ]);
    res.json([
        ...showings.map((s) => ({
            type: 'showing', id: s.id, at: s.scheduledAt, status: s.status,
            title: `帶看 ${s.listing.code} ${s.listing.title}`, sub: `${s.client.name}${s.agent ? `・${s.agent.name}` : ''}`,
            listingId: s.listing.id, clientId: s.client.id,
            // 行事曆上直接修改用
            showing: { id: s.id, status: s.status, scheduledAt: s.scheduledAt, agentId: s.agentId, interest: s.interest, feedback: s.feedback, listing: s.listing, client: s.client, agent: s.agent },
        })),
        ...followUps.map((c) => ({ type: 'followup', id: c.id, at: c.nextFollowUpAt, title: `追蹤 ${c.name}（${c.grade}）`, clientId: c.id })),
        ...mandates.map((l) => ({ type: 'mandate', id: l.id, at: l.mandateEnd, title: `委託到期 ${l.code} ${l.title}`, listingId: l.id })),
        ...prospects.map((p) => ({ type: 'prospect', id: p.id, at: p.nextAt, title: `開發 ${p.ownerName}`, sub: [p.community || p.address, p.agent?.name].filter(Boolean).join('・'), prospectId: p.id })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()));
}
// ── 業績報表：每位業務在期間內的行動量與業績 ───────────────────────────
async function performance(req, res) {
    const storeId = req.userId;
    const [y, m] = (0, dates_1.taipeiYMD)().split('-').map(Number);
    const from = req.query.from ? new Date(String(req.query.from)) : (0, dates_1.startOfMonthTaipei)(y, m);
    const to = req.query.to ? new Date(String(req.query.to)) : (m === 12 ? (0, dates_1.startOfMonthTaipei)(y + 1, 1) : (0, dates_1.startOfMonthTaipei)(y, m + 1));
    const range = { gte: from, lt: to };
    const agents = await app_1.prisma.user.findMany({
        where: { OR: [{ id: storeId }, { ownerId: storeId }] },
        select: { id: true, name: true, role: true, active: true },
        orderBy: { createdAt: 'asc' },
    });
    const [listings, showings, followUps, offers, splits, deals] = await Promise.all([
        app_1.prisma.listing.groupBy({ by: ['agentId'], where: { storeId, createdAt: range }, _count: true }),
        app_1.prisma.showing.groupBy({ by: ['agentId'], where: { storeId, scheduledAt: range, status: 'DONE' }, _count: true }),
        app_1.prisma.followUp.groupBy({ by: ['userId'], where: { client: { storeId }, createdAt: range }, _count: true }),
        app_1.prisma.offer.groupBy({ by: ['agentId'], where: { storeId, createdAt: range }, _count: true }),
        app_1.prisma.dealSplit.findMany({ where: { deal: { storeId, signedAt: range, stage: { not: 'CANCELLED' } } }, select: { userId: true, amount: true, dealId: true } }),
        app_1.prisma.deal.findMany({
            where: { storeId, signedAt: range, stage: { not: 'CANCELLED' } },
            include: { listing: { select: { code: true, title: true } }, client: { select: { name: true } }, splits: { include: { user: { select: { name: true } } } } },
            orderBy: { signedAt: 'desc' },
        }),
    ]);
    const by = (rows, key, id) => rows.find((r) => r[key] === id)?._count ?? 0;
    const rows = agents.map((a) => {
        const mySplits = splits.filter((s) => s.userId === a.id);
        return {
            id: a.id, name: a.name, role: a.role, active: a.active,
            newListings: by(listings, 'agentId', a.id),
            showings: by(showings, 'agentId', a.id),
            followUps: by(followUps, 'userId', a.id),
            offers: by(offers, 'agentId', a.id),
            deals: new Set(mySplits.map((s) => s.dealId)).size,
            fee: mySplits.reduce((t, s) => t + s.amount, 0),
        };
    }).sort((a, b) => b.fee - a.fee || b.showings - a.showings);
    res.json({
        from, to, agents: rows,
        totals: { deals: deals.length, fee: deals.reduce((t, d) => t + d.sellerFee + d.buyerFee, 0) },
        deals: deals.map((d) => ({
            id: d.id, signedAt: d.signedAt, code: d.listing.code, title: d.listing.title, client: d.client?.name ?? null,
            dealType: d.dealType, price: d.price, fee: d.sellerFee + d.buyerFee, stage: d.stage,
            splits: d.splits.map((s) => `${s.user?.name ?? '（已刪除）'} ${s.role} ${Number(s.percent)}%`).join('、'),
        })),
    });
}
// ── 店家設定 ───────────────────────────────────────────────────
async function getStore(req, res) {
    const u = await app_1.prisma.user.findUnique({ where: { id: req.userId }, select: { storeName: true, name: true, phone: true, watermark: true, watermarkText: true } });
    res.json(u);
}
async function updateStore(req, res) {
    if (req.role !== 'ADMIN') {
        res.status(403).json({ error: '只有店長可以修改店家資料' });
        return;
    }
    const b = req.body ?? {};
    const data = {
        storeName: b.storeName === undefined ? undefined : String(b.storeName ?? '').trim().slice(0, 50) || null,
        watermark: typeof b.watermark === 'boolean' ? b.watermark : undefined,
        watermarkText: b.watermarkText === undefined ? undefined : String(b.watermarkText ?? '').trim().slice(0, 30) || null,
    };
    const select = { storeName: true, watermark: true, watermarkText: true };
    const before = await app_1.prisma.user.findUnique({ where: { id: req.userId }, select });
    const after = await app_1.prisma.user.update({ where: { id: req.userId }, data, select });
    await (0, audit_1.audit)(req, 'update', 'store', req.userId, '店家資料', (0, audit_1.diff)(before, after, ['storeName', 'watermark', 'watermarkText']));
    res.json(after);
}
// ── 對外物件頁（公開，不需登入）─────────────────────────────────────
async function publicListing(req, res) {
    const l = await app_1.prisma.listing.findUnique({
        where: { publicToken: req.params.token },
        include: { agent: { select: { name: true, phone: true } } },
    });
    if (!l || !l.published || ['WITHDRAWN', 'DEVELOPING'].includes(l.status)) {
        res.status(404).json({ error: '物件不存在或已下架' });
        return;
    }
    const store = await app_1.prisma.user.findUnique({ where: { id: l.storeId }, select: { storeName: true, name: true, phone: true } });
    // 只回傳可公開的欄位：不含完整地址、底價、屋主、鑰匙資訊
    res.json({
        code: l.code, dealType: l.dealType, propertyType: l.propertyType, status: l.status, title: l.title,
        city: l.city, district: l.district, addressPublic: l.addressPublic, community: l.community,
        price: l.price, managementFee: l.managementFee, landPing: l.landPing, buildingPing: l.buildingPing, mainPing: l.mainPing,
        rooms: l.rooms, livingRooms: l.livingRooms, bathrooms: l.bathrooms, floor: l.floor, totalFloors: l.totalFloors,
        builtYear: l.builtYear, parking: l.parking, orientation: l.orientation, features: l.features,
        description: l.description, photos: l.photos, updatedAt: l.updatedAt,
        agent: { name: l.agent?.name ?? store?.name ?? '', phone: l.agent?.phone ?? store?.phone ?? '' },
        storeName: store?.storeName ?? null,
    });
}
