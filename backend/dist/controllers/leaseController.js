"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listLeases = listLeases;
exports.leaseSummary = leaseSummary;
exports.createLease = createLease;
exports.updateLease = updateLease;
exports.renewLease = renewLease;
exports.deleteLease = deleteLease;
exports.setPayment = setPayment;
exports.listLeaseSites = listLeaseSites;
exports.updateLeaseSite = updateLeaseSite;
exports.expiringLeases = expiringLeases;
const app_1 = require("../app");
const audit_1 = require("../services/audit");
const dates_1 = require("../utils/dates");
const str = (v, max = 500) => (v === undefined ? undefined : String(v ?? '').trim().slice(0, max) || null);
const int = (v) => {
    if (v === undefined)
        return undefined;
    if (v === null || v === '')
        return null;
    const n = Math.round(Number(String(v).replace(/[,，\s]/g, '')));
    return Number.isFinite(n) ? n : null;
};
const day = (v) => {
    if (v === undefined)
        return undefined;
    if (!v)
        return null;
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? `${v}T00:00:00+08:00` : String(v));
    return isNaN(d.getTime()) ? null : d;
};
const KINDS = ['包租', '代管', '其他'];
const CYCLES = ['MONTHLY', 'QUARTERLY', 'YEARLY'];
const PAY_STATUS = ['PAID', 'PREPAID', 'SKIP', 'NOTE'];
function leaseData(b) {
    return {
        room: str(b.room, 50),
        kind: b.kind === undefined ? undefined : KINDS.includes(b.kind) ? b.kind : '其他',
        category: str(b.category, 200),
        landlord: str(b.landlord, 100),
        tenantName: b.tenantName === undefined ? undefined : String(b.tenantName ?? '').trim().slice(0, 100),
        tenantPhone: str(b.tenantPhone, 50),
        rent: int(b.rent),
        deposit: int(b.deposit),
        subsidy: str(b.subsidy, 300),
        account: str(b.account, 100),
        payDay: b.payDay === undefined ? undefined : (() => { const n = int(b.payDay); return n && n >= 1 && n <= 31 ? n : null; })(),
        payCycle: b.payCycle === undefined ? undefined : CYCLES.includes(b.payCycle) ? b.payCycle : 'MONTHLY',
        startDate: day(b.startDate),
        endDate: day(b.endDate),
        status: b.status === undefined ? undefined : b.status === 'ENDED' ? 'ENDED' : 'ACTIVE',
        last5: str(b.last5, 100),
        note: str(b.note, 2000),
    };
}
async function storeSite(req, id) {
    if (!id)
        return null;
    return app_1.prisma.repairSite.findFirst({ where: { id: String(id), storeId: req.userId } });
}
const siteSelect = { id: true, name: true, kind: true, address: true, landlord: true, manageType: true, accessNote: true, utilityNote: true, rooms: true, note: true };
async function listLeases(req, res) {
    const q = req.query;
    const year = Number(q.year) || new Date().getFullYear();
    const where = { storeId: req.userId };
    if (q.status === 'ACTIVE' || q.status === 'ENDED')
        where.status = q.status;
    if (q.siteId)
        where.siteId = String(q.siteId);
    if (q.kind)
        where.kind = String(q.kind);
    if (q.q) {
        const s = String(q.q).trim();
        where.OR = [
            { tenantName: { contains: s } }, { tenantPhone: { contains: s } }, { room: { contains: s } },
            { landlord: { contains: s } }, { category: { contains: s } }, { note: { contains: s } },
            { site: { name: { contains: s } } }, { site: { address: { contains: s } } },
        ];
    }
    const rows = await app_1.prisma.lease.findMany({
        where,
        include: { site: { select: siteSelect }, payments: { where: { month: { startsWith: `${year}-` } }, orderBy: { month: 'asc' } } },
        orderBy: [{ site: { name: 'asc' } }, { room: 'asc' }, { startDate: 'desc' }],
        take: 2000,
    });
    res.json(rows);
}
async function leaseSummary(req, res) {
    const storeId = req.userId;
    const today = (0, dates_1.startOfTodayTaipei)();
    const ymd = (0, dates_1.taipeiYMD)(today);
    const month = ymd.slice(0, 7);
    const dom = Number(ymd.slice(8, 10));
    const active = await app_1.prisma.lease.findMany({
        where: { storeId, status: 'ACTIVE' },
        select: { id: true, rent: true, endDate: true, payDay: true, payCycle: true, payments: { where: { month }, select: { id: true } } },
    });
    const in60 = new Date(today.getTime() + 60 * dates_1.DAY_MS);
    res.json({
        active: active.length,
        monthlyRent: active.reduce((t, l) => t + (l.rent ?? 0), 0),
        expiring: active.filter((l) => l.endDate && l.endDate >= today && l.endDate < in60).length,
        expired: active.filter((l) => l.endDate && l.endDate < today).length,
        unpaid: active.filter((l) => l.payCycle === 'MONTHLY' && (l.payDay ?? 5) < dom && l.payments.length === 0).length,
        month,
    });
}
async function createLease(req, res) {
    const b = req.body ?? {};
    const data = leaseData(b);
    if (!data.tenantName) {
        res.status(400).json({ error: '請填承租人' });
        return;
    }
    const site = b.siteId ? await storeSite(req, b.siteId) : null;
    if (b.siteId && !site) {
        res.status(400).json({ error: '找不到物業' });
        return;
    }
    const lease = await app_1.prisma.lease.create({
        data: { ...data, storeId: req.userId, siteId: site?.id ?? null, source: '手動' },
        include: { site: { select: siteSelect }, payments: true },
    });
    if (site && lease.room && !site.rooms.includes(lease.room))
        await app_1.prisma.repairSite.update({ where: { id: site.id }, data: { rooms: [...site.rooms, lease.room] } });
    await (0, audit_1.audit)(req, 'create', 'lease', lease.id, `${site?.name ?? ''} ${lease.room ?? ''} ${lease.tenantName}`.trim());
    res.status(201).json(lease);
}
async function updateLease(req, res) {
    const cur = await app_1.prisma.lease.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到租約' });
        return;
    }
    const b = req.body ?? {};
    const data = leaseData(b);
    if (data.tenantName === '') {
        res.status(400).json({ error: '請填承租人' });
        return;
    }
    if (b.siteId !== undefined) {
        const site = b.siteId ? await storeSite(req, b.siteId) : null;
        if (b.siteId && !site) {
            res.status(400).json({ error: '找不到物業' });
            return;
        }
        data.siteId = site?.id ?? null;
    }
    const lease = await app_1.prisma.lease.update({ where: { id: cur.id }, data, include: { site: { select: siteSelect }, payments: true } });
    const changes = {};
    for (const k of ['tenantName', 'tenantPhone', 'rent', 'deposit', 'startDate', 'endDate', 'status', 'room', 'kind']) {
        const a = cur[k], z = lease[k];
        if (String(a ?? '') !== String(z ?? ''))
            changes[k] = [a instanceof Date ? (0, dates_1.taipeiYMD)(a) : a, z instanceof Date ? (0, dates_1.taipeiYMD)(z) : z];
    }
    await (0, audit_1.audit)(req, 'update', 'lease', cur.id, `${lease.site?.name ?? ''} ${lease.room ?? ''} ${lease.tenantName}`.trim(), changes);
    res.json(lease);
}
/** 續約：舊約標成已結束，複製一份新約（日期、租金可改） */
async function renewLease(req, res) {
    const cur = await app_1.prisma.lease.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到租約' });
        return;
    }
    const b = req.body ?? {};
    const startDate = day(b.startDate) ?? (cur.endDate ? new Date(cur.endDate.getTime() + dates_1.DAY_MS) : null);
    const endDate = day(b.endDate) ?? (startDate ? new Date(startDate.getTime() + 365 * dates_1.DAY_MS - dates_1.DAY_MS) : null);
    const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = cur;
    const [, lease] = await app_1.prisma.$transaction([
        app_1.prisma.lease.update({ where: { id: cur.id }, data: { status: 'ENDED' } }),
        app_1.prisma.lease.create({
            data: { ...rest, startDate, endDate, status: 'ACTIVE', rent: int(b.rent) ?? cur.rent, deposit: int(b.deposit) ?? cur.deposit, note: str(b.note, 2000) ?? null, source: '續約' },
            include: { site: { select: siteSelect }, payments: true },
        }),
    ]);
    await (0, audit_1.audit)(req, 'create', 'lease', lease.id, `續約 ${lease.room ?? ''} ${lease.tenantName}`.trim(), { 合約: [null, `${startDate ? (0, dates_1.taipeiYMD)(startDate) : ''}～${endDate ? (0, dates_1.taipeiYMD)(endDate) : ''}`] });
    res.status(201).json(lease);
}
async function deleteLease(req, res) {
    if (req.role !== 'ADMIN') {
        res.status(403).json({ error: '只有店長可以刪除租約' });
        return;
    }
    const cur = await app_1.prisma.lease.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到租約' });
        return;
    }
    await app_1.prisma.lease.delete({ where: { id: cur.id } });
    await (0, audit_1.audit)(req, 'delete', 'lease', cur.id, `${cur.room ?? ''} ${cur.tenantName}`.trim(), { 承租人: [cur.tenantName, null] });
    res.json({ ok: true });
}
/** 收租：PUT /leases/:id/payments/2026-05 { status, paidAt, note }；status 空 = 清除 */
async function setPayment(req, res) {
    const cur = await app_1.prisma.lease.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到租約' });
        return;
    }
    const month = req.params.month;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        res.status(400).json({ error: '月份格式不正確' });
        return;
    }
    const b = req.body ?? {};
    const label = `${cur.room ?? ''} ${cur.tenantName} ${month}`.trim();
    if (!b.status) {
        await app_1.prisma.rentPayment.deleteMany({ where: { leaseId: cur.id, month } });
        await (0, audit_1.audit)(req, 'update', 'lease', cur.id, label, { 收租: ['', '清除'] });
        res.json({ ok: true, payment: null });
        return;
    }
    if (!PAY_STATUS.includes(b.status)) {
        res.status(400).json({ error: '收租狀態不正確' });
        return;
    }
    const paidAt = b.status === 'PAID' ? day(b.paidAt) ?? (0, dates_1.startOfTodayTaipei)() : null;
    const data = { status: b.status, paidAt, note: str(b.note, 200) ?? null };
    const payment = await app_1.prisma.rentPayment.upsert({ where: { leaseId_month: { leaseId: cur.id, month } }, create: { leaseId: cur.id, month, ...data }, update: data });
    await (0, audit_1.audit)(req, 'update', 'lease', cur.id, label, { 收租: [null, `${b.status}${paidAt ? ` ${(0, dates_1.taipeiYMD)(paidAt)}` : ''}${data.note ? ` ${data.note}` : ''}`] });
    res.json({ ok: true, payment });
}
// ── 物業 ─────────────────────────────────────────────────────
async function listLeaseSites(req, res) {
    const sites = await app_1.prisma.repairSite.findMany({
        where: { storeId: req.userId },
        select: { ...siteSelect, _count: { select: { leases: { where: { status: 'ACTIVE' } } } } },
        orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
    res.json(sites);
}
async function updateLeaseSite(req, res) {
    const cur = await app_1.prisma.repairSite.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!cur) {
        res.status(404).json({ error: '找不到物業' });
        return;
    }
    const b = req.body ?? {};
    const site = await app_1.prisma.repairSite.update({
        where: { id: cur.id },
        data: {
            address: str(b.address, 200), landlord: str(b.landlord, 100), manageType: str(b.manageType, 30),
            accessNote: str(b.accessNote, 2000), utilityNote: str(b.utilityNote, 4000), note: str(b.note, 2000),
        },
        select: siteSelect,
    });
    await (0, audit_1.audit)(req, 'update', 'repair', cur.id, `物業 ${cur.name}`, { 物業資料: [null, '更新'] });
    res.json(site);
}
/** 通知中心用：60 天內到期、已過期仍在租約中的合約 */
async function expiringLeases(storeId) {
    const today = (0, dates_1.startOfTodayTaipei)();
    return app_1.prisma.lease.findMany({
        where: { storeId, status: 'ACTIVE', endDate: { lt: new Date(today.getTime() + 31 * dates_1.DAY_MS), gte: new Date(today.getTime() - 15 * dates_1.DAY_MS) } },
        select: { id: true, room: true, tenantName: true, tenantPhone: true, endDate: true, site: { select: { name: true } } },
        orderBy: { endDate: 'asc' },
        take: 30,
    });
}
