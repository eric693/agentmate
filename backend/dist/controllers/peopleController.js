"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listOwners = listOwners;
exports.createOwner = createOwner;
exports.updateOwner = updateOwner;
exports.deleteOwner = deleteOwner;
exports.listClients = listClients;
exports.getClient = getClient;
exports.createClient = createClient;
exports.updateClient = updateClient;
exports.deleteClient = deleteClient;
exports.addFollowUp = addFollowUp;
exports.updateFollowUp = updateFollowUp;
exports.deleteFollowUp = deleteFollowUp;
exports.clientMatches = clientMatches;
const app_1 = require("../app");
const domain_1 = require("../services/domain");
const audit_1 = require("../services/audit");
const dates_1 = require("../utils/dates");
const str = (v) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dec = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const int = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const strArr = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim()).filter(Boolean))].slice(0, 30) : undefined);
const PROPERTY_TYPES = ['APARTMENT', 'MANSION', 'BUILDING', 'TOWNHOUSE', 'SUITE', 'STORE', 'OFFICE', 'FACTORY', 'LAND', 'PARKING'];
// ══ 屋主 ═════════════════════════════════════════════════════
async function listOwners(req, res) {
    const s = req.query.q ? String(req.query.q) : '';
    const owners = await app_1.prisma.owner.findMany({
        where: {
            storeId: req.userId,
            ...(s ? { OR: [{ name: { contains: s } }, { phone: { contains: s } }, { phone2: { contains: s } }, { note: { contains: s } }, { listings: { some: { OR: [{ code: { contains: s, mode: 'insensitive' } }, { title: { contains: s, mode: 'insensitive' } }] } } }] } : {}),
            ...(req.query.has === 'active' ? { listings: { some: { status: { in: ['DEVELOPING', 'ACTIVE', 'NEGOTIATING'] } } } } : {}),
            ...(req.query.has === 'none' ? { listings: { none: { status: { in: ['DEVELOPING', 'ACTIVE', 'NEGOTIATING'] } } } } : {}),
        },
        include: { listings: { select: { id: true, code: true, title: true, status: true, dealType: true, mandateEnd: true } } },
        orderBy: { createdAt: 'desc' },
    });
    res.json(owners);
}
function ownerFields(b) {
    return {
        name: b.name === undefined ? undefined : String(b.name).trim(),
        phone: b.phone === undefined ? undefined : String(b.phone).trim(),
        phone2: str(b.phone2),
        lineId: str(b.lineId),
        address: str(b.address),
        note: str(b.note),
    };
}
async function createOwner(req, res) {
    const f = ownerFields(req.body);
    if (!f.name || !f.phone) {
        res.status(400).json({ error: '請填寫屋主姓名與電話' });
        return;
    }
    const dup = await app_1.prisma.owner.findFirst({ where: { storeId: req.userId, phone: f.phone } });
    if (dup && !req.body.allowDuplicate) {
        res.status(409).json({ error: `電話 ${f.phone} 已經是屋主「${dup.name}」`, duplicateId: dup.id });
        return;
    }
    const owner = await app_1.prisma.owner.create({ data: { ...f, storeId: req.userId } });
    await (0, audit_1.audit)(req, 'create', 'owner', owner.id, owner.name);
    res.status(201).json(owner);
}
async function updateOwner(req, res) {
    const cur = await app_1.prisma.owner.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到屋主' });
        return;
    }
    const f = ownerFields(req.body);
    if (f.name === '' || f.phone === '') {
        res.status(400).json({ error: '姓名與電話不能空白' });
        return;
    }
    const owner = await app_1.prisma.owner.update({ where: { id: cur.id }, data: f });
    await (0, audit_1.audit)(req, 'update', 'owner', cur.id, cur.name, (0, audit_1.diff)(cur, owner));
    res.json(owner);
}
async function deleteOwner(req, res) {
    const cur = await app_1.prisma.owner.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到屋主' });
        return;
    }
    await app_1.prisma.owner.delete({ where: { id: cur.id } }); // 物件的 ownerId 會清空
    await (0, audit_1.audit)(req, 'delete', 'owner', cur.id, cur.name, { 電話: [cur.phone, null] });
    res.json({ ok: true });
}
// ══ 客戶 ═════════════════════════════════════════════════════
/** 業務只能看自己負責的客戶（除非有「可看全店客戶」權限） */
function clientScope(req) {
    return (0, domain_1.canSeeAllClients)(req.role, req.permissions) ? { storeId: req.userId } : { storeId: req.userId, agentId: req.authUserId };
}
async function findClient(req, id) {
    return app_1.prisma.client.findFirst({ where: { id, ...clientScope(req) } });
}
function clientFields(b) {
    return {
        name: b.name === undefined ? undefined : String(b.name).trim(),
        phone: b.phone === undefined ? undefined : String(b.phone).trim(),
        lineId: str(b.lineId),
        source: str(b.source),
        dealType: b.dealType === 'SALE' || b.dealType === 'RENT' ? b.dealType : undefined,
        grade: ['A', 'B', 'C'].includes(b.grade) ? b.grade : undefined,
        status: ['ACTIVE', 'CLOSED', 'LOST'].includes(b.status) ? b.status : undefined,
        cities: strArr(b.cities),
        districts: strArr(b.districts),
        propertyTypes: Array.isArray(b.propertyTypes) ? b.propertyTypes.filter((t) => PROPERTY_TYPES.includes(t)) : undefined,
        budgetMin: dec(b.budgetMin),
        budgetMax: dec(b.budgetMax),
        pingMin: dec(b.pingMin),
        pingMax: dec(b.pingMax),
        roomsMin: int(b.roomsMin),
        needParking: typeof b.needParking === 'boolean' ? b.needParking : undefined,
        maxAge: int(b.maxAge),
        requirement: str(b.requirement),
        note: str(b.note),
        nextFollowUpAt: b.nextFollowUpAt === undefined ? undefined : b.nextFollowUpAt ? new Date(b.nextFollowUpAt) : null,
    };
}
async function listClients(req, res) {
    const q = req.query;
    const where = { ...clientScope(req) };
    if (q.status && ['ACTIVE', 'CLOSED', 'LOST'].includes(String(q.status)))
        where.status = String(q.status);
    if (q.grade && ['A', 'B', 'C'].includes(String(q.grade)))
        where.grade = String(q.grade);
    if (q.dealType === 'SALE' || q.dealType === 'RENT')
        where.dealType = q.dealType;
    if (q.agentId)
        where.agentId = q.agentId === 'me' ? req.authUserId : String(q.agentId);
    if (q.due === '1')
        where.nextFollowUpAt = { lt: new Date((0, dates_1.startOfTodayTaipei)().getTime() + dates_1.DAY_MS) };
    if (q.q) {
        const s = String(q.q);
        where.OR = [{ name: { contains: s } }, { phone: { contains: s } }, { requirement: { contains: s } }, { note: { contains: s } }];
    }
    const args = {
        where,
        include: { agent: { select: { id: true, name: true } }, _count: { select: { showings: true } } },
        orderBy: [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }],
    };
    if (!q.page) {
        res.json(await app_1.prisma.client.findMany({ ...args, take: req.exportAll ? 20000 : 500 }));
        return;
    }
    const page = Math.max(1, Number(q.page) || 1);
    const size = Math.min(100, Math.max(10, Number(q.size) || 30));
    const [items, total] = await Promise.all([app_1.prisma.client.findMany({ ...args, skip: (page - 1) * size, take: size }), app_1.prisma.client.count({ where })]);
    res.json({ items, total, page, size });
}
async function getClient(req, res) {
    const c = await app_1.prisma.client.findFirst({
        where: { id: req.params.id, ...clientScope(req) },
        include: {
            agent: { select: { id: true, name: true } },
            followUps: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'desc' } },
            showings: { include: { listing: { select: { id: true, code: true, title: true, price: true, dealType: true } } }, orderBy: { scheduledAt: 'desc' } },
            offers: { include: { listing: { select: { id: true, code: true, title: true } } }, orderBy: { createdAt: 'desc' } },
            deals: { include: { listing: { select: { id: true, code: true, title: true } } } },
        },
    });
    if (!c) {
        res.status(404).json({ error: '找不到客戶' });
        return;
    }
    res.json(c);
}
async function createClient(req, res) {
    const f = clientFields(req.body);
    if (!f.name || !f.phone) {
        res.status(400).json({ error: '請填寫客戶姓名與電話' });
        return;
    }
    // 同店同電話視為重複客戶（避免兩個業務搶同一位客戶）
    const dup = await app_1.prisma.client.findFirst({ where: { storeId: req.userId, phone: f.phone }, include: { agent: { select: { name: true } } } });
    if (dup && !req.body.allowDuplicate) {
        res.status(409).json({ error: `電話 ${f.phone} 已經是客戶「${dup.name}」（負責：${dup.agent?.name ?? '未指派'}）` });
        return;
    }
    let agentId = req.authUserId;
    if (req.body.agentId && (0, domain_1.canSeeAllClients)(req.role, req.permissions)) {
        const ok = await app_1.prisma.user.findFirst({ where: { id: String(req.body.agentId), OR: [{ id: req.userId }, { ownerId: req.userId }] } });
        if (ok)
            agentId = ok.id;
    }
    const client = await app_1.prisma.client.create({ data: { ...f, storeId: req.userId, agentId } });
    await (0, audit_1.audit)(req, 'create', 'client', client.id, client.name);
    res.status(201).json(client);
}
async function updateClient(req, res) {
    const cur = await findClient(req, req.params.id);
    if (!cur) {
        res.status(404).json({ error: '找不到客戶' });
        return;
    }
    const f = clientFields(req.body);
    if (f.name === '' || f.phone === '') {
        res.status(400).json({ error: '姓名與電話不能空白' });
        return;
    }
    let agentId;
    if (req.body.agentId !== undefined && (0, domain_1.canSeeAllClients)(req.role, req.permissions)) {
        const ok = req.body.agentId
            ? await app_1.prisma.user.findFirst({ where: { id: String(req.body.agentId), OR: [{ id: req.userId }, { ownerId: req.userId }] } })
            : null;
        if (req.body.agentId && !ok) {
            res.status(400).json({ error: '找不到業務' });
            return;
        }
        agentId = ok?.id;
    }
    const client = await app_1.prisma.client.update({ where: { id: cur.id }, data: { ...f, ...(agentId ? { agentId } : {}) } });
    await (0, audit_1.audit)(req, 'update', 'client', cur.id, cur.name, (0, audit_1.diff)(cur, client));
    res.json(client);
}
async function deleteClient(req, res) {
    const cur = await findClient(req, req.params.id);
    if (!cur) {
        res.status(404).json({ error: '找不到客戶' });
        return;
    }
    await app_1.prisma.client.delete({ where: { id: cur.id } }); // 追蹤、帶看、出價一起刪；成交保留但不再連到客戶
    await (0, audit_1.audit)(req, 'delete', 'client', cur.id, cur.name, { 電話: [cur.phone, null], 等級: [cur.grade, null] });
    res.json({ ok: true });
}
async function addFollowUp(req, res) {
    const cur = await findClient(req, req.params.id);
    if (!cur) {
        res.status(404).json({ error: '找不到客戶' });
        return;
    }
    const content = String(req.body.content ?? '').trim();
    if (!content) {
        res.status(400).json({ error: '請填寫追蹤內容' });
        return;
    }
    const nextAt = req.body.nextAt ? new Date(req.body.nextAt) : null;
    const [fu] = await app_1.prisma.$transaction([
        app_1.prisma.followUp.create({ data: { clientId: cur.id, userId: req.authUserId, method: str(req.body.method), content, nextAt } }),
        app_1.prisma.client.update({
            where: { id: cur.id },
            data: { lastContactAt: new Date(), nextFollowUpAt: nextAt, ...(['A', 'B', 'C'].includes(req.body.grade) ? { grade: req.body.grade } : {}) },
        }),
    ]);
    res.status(201).json(fu);
}
/** 追蹤紀錄：修改／刪除（只能改自己寫的，店長可改全部） */
async function findFollowUp(req) {
    const cur = await findClient(req, req.params.id);
    if (!cur)
        return null;
    const fu = await app_1.prisma.followUp.findFirst({ where: { id: req.params.fid, clientId: cur.id } });
    if (!fu || (req.role !== 'ADMIN' && fu.userId !== req.authUserId))
        return null;
    return fu;
}
async function updateFollowUp(req, res) {
    const fu = await findFollowUp(req);
    if (!fu) {
        res.status(404).json({ error: '找不到追蹤紀錄（只能修改自己寫的）' });
        return;
    }
    const content = req.body.content === undefined ? undefined : String(req.body.content).trim();
    if (content === '') {
        res.status(400).json({ error: '請填寫追蹤內容' });
        return;
    }
    const updated = await app_1.prisma.followUp.update({
        where: { id: fu.id },
        data: {
            content,
            method: req.body.method === undefined ? undefined : str(req.body.method),
            nextAt: req.body.nextAt === undefined ? undefined : req.body.nextAt ? new Date(req.body.nextAt) : null,
        },
    });
    res.json(updated);
}
async function deleteFollowUp(req, res) {
    const fu = await findFollowUp(req);
    if (!fu) {
        res.status(404).json({ error: '找不到追蹤紀錄（只能刪除自己寫的）' });
        return;
    }
    await app_1.prisma.followUp.delete({ where: { id: fu.id } });
    res.json({ ok: true });
}
/** 符合這位客戶需求的物件 */
async function clientMatches(req, res) {
    const c = await findClient(req, req.params.id);
    if (!c) {
        res.status(404).json({ error: '找不到客戶' });
        return;
    }
    const listings = await app_1.prisma.listing.findMany({
        where: { storeId: req.userId, dealType: c.dealType, status: { in: ['ACTIVE', 'NEGOTIATING'] } },
        include: { agent: { select: { name: true } } },
    });
    const seen = new Set((await app_1.prisma.showing.findMany({ where: { clientId: c.id }, select: { listingId: true } })).map((s) => s.listingId));
    const out = listings
        .map((l) => ({ l, m: (0, domain_1.matchScore)(l, c) }))
        .filter((x) => x.m && x.m.score >= 50)
        .sort((a, b) => b.m.score - a.m.score)
        .slice(0, 50)
        .map(({ l, m }) => ({
        id: l.id, code: l.code, title: l.title, district: l.district, price: l.price, dealType: l.dealType,
        propertyType: l.propertyType, buildingPing: l.buildingPing, rooms: l.rooms, status: l.status,
        photo: l.photos[0] ?? null, agentName: l.agent?.name ?? null, seen: seen.has(l.id), ...m,
    }));
    res.json(out);
}
