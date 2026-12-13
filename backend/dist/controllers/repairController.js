"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIABILITIES = exports.TRADES = exports.URGENCIES = exports.OPEN_STATUSES = exports.REPAIR_STATUSES = void 0;
exports.nextCaseNo = nextCaseNo;
exports.repairWhere = repairWhere;
exports.listRepairs = listRepairs;
exports.getRepair = getRepair;
exports.createRepair = createRepair;
exports.updateRepair = updateRepair;
exports.deleteRepair = deleteRepair;
exports.repairStats = repairStats;
exports.repairOptions = repairOptions;
exports.listSites = listSites;
exports.createSite = createSite;
exports.updateSite = updateSite;
exports.deleteSite = deleteSite;
exports.listSpares = listSpares;
exports.createSpare = createSpare;
exports.updateSpare = updateSpare;
exports.deleteSpare = deleteSpare;
exports.getReportLink = getReportLink;
exports.resetReportLink = resetReportLink;
exports.publicRepairForm = publicRepairForm;
exports.submitPublicRepair = submitPublicRepair;
// 維修管理：報修 → 派工 → 完工 → 驗收 → 請款，加上物件（站點）清單與備品進出。
// 房客／房東可用公開報修連結自行報修（取代 Google 表單）。
const crypto_1 = __importDefault(require("crypto"));
const client_1 = require("@prisma/client");
const app_1 = require("../app");
const audit_1 = require("../services/audit");
const uploadService_1 = require("../services/uploadService");
const dates_1 = require("../utils/dates");
exports.REPAIR_STATUSES = ['PENDING', 'SCHEDULED', 'IN_PROGRESS', 'DONE', 'ACCEPTED', 'CANCELLED'];
exports.OPEN_STATUSES = ['PENDING', 'SCHEDULED', 'IN_PROGRESS'];
exports.URGENCIES = ['HIGH', 'MID', 'LOW'];
exports.TRADES = ['水電', '給排水', '冷氣', '家電', '衛浴設備', '門窗鎖具', '油漆', '牆面天花板地板', '防水', '網路', '清潔', '其他'];
exports.LIABILITIES = ['自然耗損(房東出)', '人為破壞(房客出)', '保固內(免費)', '房東房客各一半'];
const str = (v) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dec = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const dt = (v) => {
    if (v === undefined)
        return undefined;
    if (!v)
        return null;
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d;
};
const kindOf = (v) => (v === 'LONG' || v === 'DAILY' ? v : undefined);
const prefix = (kind) => (kind === 'DAILY' ? '日' : '長');
/** 照片：保留既有網址（http 或 /uploads/repairs/），新的 data URL 存檔 */
function photoList(v) {
    if (v === undefined)
        return undefined;
    if (!Array.isArray(v))
        return [];
    const keep = v.filter((p) => typeof p === 'string' && (/^https?:\/\//.test(p) || p.startsWith('/uploads/repairs/')));
    const fresh = v.filter((p) => typeof p === 'string' && p.startsWith('data:image/'));
    return [...keep, ...(0, uploadService_1.saveBase64Images)(fresh, 'repairs', 10)].slice(0, 30);
}
function billItems(v) {
    if (v === undefined)
        return undefined;
    if (!Array.isArray(v))
        return client_1.Prisma.DbNull;
    const items = v
        .map((i) => ({
        item: String(i?.item ?? '').trim().slice(0, 200),
        qty: Number(i?.qty) || 0,
        unit: String(i?.unit ?? '').trim().slice(0, 20),
        price: Math.round(Number(i?.price) || 0),
        note: String(i?.note ?? '').trim().slice(0, 200),
    }))
        .filter((i) => i.item)
        .slice(0, 50);
    return items.length ? items : client_1.Prisma.DbNull;
}
function fields(b) {
    return {
        kind: kindOf(b.kind),
        address: str(b.address),
        location: str(b.location),
        description: b.description === undefined ? undefined : String(b.description ?? '').trim(),
        urgency: exports.URGENCIES.includes(b.urgency) ? b.urgency : undefined,
        reporter: str(b.reporter),
        reporterPhone: str(b.reporterPhone),
        trade: str(b.trade),
        assignee: str(b.assignee),
        assigneePhone: str(b.assigneePhone),
        scheduledAt: dt(b.scheduledAt),
        status: exports.REPAIR_STATUSES.includes(b.status) ? b.status : undefined,
        reportedAt: b.reportedAt ? dt(b.reportedAt) ?? undefined : undefined,
        doneAt: dt(b.doneAt),
        result: str(b.result),
        accepted: typeof b.accepted === 'boolean' ? b.accepted : undefined,
        liability: str(b.liability),
        cost: dec(b.cost),
        quote: dec(b.quote),
        billed: typeof b.billed === 'boolean' ? b.billed : undefined,
        billedAt: dt(b.billedAt),
        note: str(b.note),
    };
}
async function storeSite(storeId, id) {
    if (!id)
        return null;
    return app_1.prisma.repairSite.findFirst({ where: { id: String(id), storeId } });
}
/** 下一個案件編號：長-0156 / 日-0080 */
async function nextCaseNo(storeId, kind, tx = app_1.prisma) {
    const p = prefix(kind);
    const rows = await tx.repairCase.findMany({ where: { storeId, caseNo: { startsWith: `${p}-` } }, select: { caseNo: true } });
    const max = rows.reduce((m, r) => Math.max(m, Number(r.caseNo.slice(2)) || 0), 0);
    return `${p}-${String(max + 1).padStart(4, '0')}`;
}
const include = { site: { select: { id: true, name: true, kind: true, address: true } } };
/** 列表篩選條件（列表、統計、匯出共用） */
function repairWhere(req) {
    const q = req.query;
    const where = { storeId: req.userId };
    const kind = kindOf(q.kind);
    if (kind)
        where.kind = kind;
    if (q.status === 'open')
        where.status = { in: exports.OPEN_STATUSES };
    else if (q.status === 'overdue') {
        where.status = { in: exports.OPEN_STATUSES };
        where.scheduledAt = { lt: (0, dates_1.startOfTodayTaipei)() };
    }
    else if (q.status === 'unbilled') {
        where.status = { in: ['DONE', 'ACCEPTED'] };
        where.billed = false;
        where.OR = [{ cost: { gt: 0 } }, { quote: { gt: 0 } }];
    }
    else if (q.status && exports.REPAIR_STATUSES.includes(String(q.status)))
        where.status = String(q.status);
    if (q.siteId)
        where.siteId = String(q.siteId);
    if (q.trade)
        where.trade = String(q.trade);
    if (q.assignee)
        where.assignee = { contains: String(q.assignee) };
    if (q.liability)
        where.liability = q.liability === 'none' ? null : String(q.liability);
    if (q.urgency && exports.URGENCIES.includes(String(q.urgency)))
        where.urgency = String(q.urgency);
    const from = q.from ? dt(q.from) : null;
    const to = q.to ? dt(q.to) : null;
    if (from || to)
        where.reportedAt = { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86400000) } : {}) };
    if (q.q) {
        const s = String(q.q).trim();
        const or = [
            { caseNo: { contains: s } }, { address: { contains: s } }, { location: { contains: s } }, { description: { contains: s } },
            { reporter: { contains: s } }, { assignee: { contains: s } }, { result: { contains: s } }, { note: { contains: s } },
            { site: { name: { contains: s } } },
        ];
        where.AND = [{ OR: or }];
    }
    return where;
}
async function listRepairs(req, res) {
    const take = req.exportAll ? 5000 : Math.min(Number(req.query.take) || 300, 1000);
    const where = repairWhere(req);
    const [rows, total] = await Promise.all([
        app_1.prisma.repairCase.findMany({ where, include, orderBy: [{ reportedAt: 'desc' }, { caseNo: 'desc' }], take }),
        app_1.prisma.repairCase.count({ where }),
    ]);
    if (typeof res.setHeader === 'function')
        res.setHeader('X-Total-Count', String(total)); // 匯出時 res 是攔截用的假物件
    res.json(rows);
}
async function getRepair(req, res) {
    const r = await app_1.prisma.repairCase.findFirst({ where: { id: req.params.id, storeId: req.userId }, include });
    if (!r) {
        res.status(404).json({ error: '找不到維修案件' });
        return;
    }
    res.json(r);
}
async function createRepair(req, res) {
    const b = req.body ?? {};
    const f = fields(b);
    if (!f.description) {
        res.status(400).json({ error: '請填寫問題描述' });
        return;
    }
    const site = await storeSite(req.userId, b.siteId);
    const kind = f.kind ?? site?.kind ?? 'LONG';
    const storeId = req.userId;
    let caseNo = str(b.caseNo);
    if (caseNo && (await app_1.prisma.repairCase.findUnique({ where: { storeId_caseNo: { storeId, caseNo } } }))) {
        res.status(400).json({ error: `案件編號 ${caseNo} 已存在` });
        return;
    }
    let created;
    for (let i = 0; i < 3; i++) {
        try {
            created = await app_1.prisma.repairCase.create({
                data: {
                    ...f, kind, storeId, description: f.description, caseNo: caseNo || (await nextCaseNo(storeId, kind)),
                    siteId: site?.id ?? null, address: f.address ?? site?.address ?? null,
                    photos: photoList(b.photos) ?? [], donePhotos: photoList(b.donePhotos) ?? [],
                    billItems: billItems(b.billItems), source: '手動',
                },
                include,
            });
            break;
        }
        catch (e) {
            if (e?.code !== 'P2002' || caseNo)
                throw e; // 編號撞號就重取
        }
    }
    if (!created) {
        res.status(409).json({ error: '案件編號產生失敗，請再試一次' });
        return;
    }
    await (0, audit_1.audit)(req, 'create', 'repair', created.id, `${created.caseNo} ${created.description.slice(0, 30)}`);
    res.status(201).json(created);
}
async function updateRepair(req, res) {
    const before = await app_1.prisma.repairCase.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!before) {
        res.status(404).json({ error: '找不到維修案件' });
        return;
    }
    const b = req.body ?? {};
    const f = fields(b);
    if (f.description === '') {
        res.status(400).json({ error: '請填寫問題描述' });
        return;
    }
    const data = {
        ...f,
        photos: photoList(b.photos),
        donePhotos: photoList(b.donePhotos),
        billItems: billItems(b.billItems),
    };
    if (b.siteId !== undefined) {
        const site = await storeSite(req.userId, b.siteId);
        data.siteId = site?.id ?? null;
    }
    // 狀態變成已完工／已驗收時自動補完成日；標記已請款補請款日
    if ((f.status === 'DONE' || f.status === 'ACCEPTED') && !before.doneAt && f.doneAt === undefined)
        data.doneAt = new Date();
    if (f.status === 'ACCEPTED' && f.accepted === undefined)
        data.accepted = true;
    if (f.billed === true && !before.billed && f.billedAt === undefined)
        data.billedAt = new Date();
    if (f.billed === false)
        data.billedAt = null;
    const after = await app_1.prisma.repairCase.update({ where: { id: before.id }, data, include });
    await (0, audit_1.audit)(req, 'update', 'repair', after.id, `${after.caseNo} ${after.description.slice(0, 30)}`, (0, audit_1.diff)(before, after, REPAIR_AUDIT_KEYS));
    res.json(after);
}
const REPAIR_AUDIT_KEYS = [
    'status', 'description', 'urgency', 'trade', 'assignee', 'scheduledAt', 'doneAt', 'result', 'accepted', 'liability', 'cost', 'quote',
    'billed', 'address', 'location', 'photos', 'donePhotos', 'note',
];
async function deleteRepair(req, res) {
    const r = await app_1.prisma.repairCase.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!r) {
        res.status(404).json({ error: '找不到維修案件' });
        return;
    }
    await app_1.prisma.repairCase.delete({ where: { id: r.id } });
    await (0, audit_1.audit)(req, 'delete', 'repair', r.id, `${r.caseNo} ${r.description.slice(0, 30)}`);
    res.json({ ok: true });
}
/** 統計：KPI + 圖表（依目前的長租／日租、物件、日期區間篩選） */
async function repairStats(req, res) {
    const base = repairWhere({ userId: req.userId, query: { kind: req.query.kind, siteId: req.query.siteId, from: req.query.from, to: req.query.to } });
    const rows = await app_1.prisma.repairCase.findMany({
        where: base,
        select: {
            status: true, reportedAt: true, doneAt: true, scheduledAt: true, trade: true, liability: true, cost: true, quote: true,
            billed: true, assignee: true, urgency: true, site: { select: { name: true } }, address: true,
        },
    });
    const today = (0, dates_1.startOfTodayTaipei)();
    const nowTw = new Date(Date.now() + 8 * 3600000);
    const monthStart = (0, dates_1.startOfMonthTaipei)(nowTw.getUTCFullYear(), nowTw.getUTCMonth() + 1);
    const ym = (d) => new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 7);
    const num = (v) => (v == null ? 0 : Number(v));
    const count = (key) => {
        const m = new Map();
        for (const r of rows) {
            if (r.status === 'CANCELLED')
                continue;
            const k = key(r) || '未填';
            m.set(k, (m.get(k) ?? 0) + 1);
        }
        return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    };
    const months = new Map();
    const mrow = (k) => {
        if (!months.has(k))
            months.set(k, { month: k, reported: 0, done: 0, cost: 0, quote: 0 });
        return months.get(k);
    };
    for (const r of rows) {
        if (r.status === 'CANCELLED')
            continue;
        mrow(ym(r.reportedAt)).reported += 1;
        if (r.doneAt) {
            const m = mrow(ym(r.doneAt));
            m.done += 1;
            m.cost += num(r.cost);
            m.quote += num(r.quote);
        }
    }
    const live = rows.filter((r) => r.status !== 'CANCELLED');
    const doneThisMonth = live.filter((r) => r.doneAt && r.doneAt >= monthStart);
    const doneRows = live.filter((r) => r.doneAt);
    const avgDays = doneRows.length
        ? Math.round((doneRows.reduce((s, r) => s + (r.doneAt.getTime() - r.reportedAt.getTime()) / 86400000, 0) / doneRows.length) * 10) / 10
        : null;
    res.json({
        kpi: {
            total: live.length,
            pending: live.filter((r) => r.status === 'PENDING').length,
            inProgress: live.filter((r) => r.status === 'SCHEDULED' || r.status === 'IN_PROGRESS').length,
            overdue: live.filter((r) => exports.OPEN_STATUSES.includes(r.status) && r.scheduledAt && r.scheduledAt < today).length,
            highOpen: live.filter((r) => exports.OPEN_STATUSES.includes(r.status) && r.urgency === 'HIGH').length,
            doneMonth: doneThisMonth.length,
            costMonth: doneThisMonth.reduce((s, r) => s + num(r.cost), 0),
            quoteMonth: doneThisMonth.reduce((s, r) => s + num(r.quote), 0),
            costTotal: live.reduce((s, r) => s + num(r.cost), 0),
            quoteTotal: live.reduce((s, r) => s + num(r.quote), 0),
            unbilled: live.filter((r) => (r.status === 'DONE' || r.status === 'ACCEPTED') && !r.billed && (num(r.cost) > 0 || num(r.quote) > 0)).length,
            unaccepted: live.filter((r) => r.status === 'DONE').length,
            avgDays,
        },
        monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
        byTrade: count((r) => r.trade),
        byLiability: count((r) => r.liability),
        byAssignee: count((r) => r.assignee?.split(/[\n、,，/]/)[0]?.trim()).slice(0, 10),
        bySite: count((r) => r.site?.name ?? r.address).slice(0, 10),
        byStatus: exports.REPAIR_STATUSES.map((s) => ({ name: s, value: rows.filter((r) => r.status === s).length })),
    });
}
/** 篩選選單用：出現過的工種、維修人員 */
async function repairOptions(req, res) {
    const storeId = req.userId;
    const [trades, assignees, liabilities] = await Promise.all([
        app_1.prisma.repairCase.groupBy({ by: ['trade'], where: { storeId, trade: { not: null } }, _count: true }),
        app_1.prisma.repairCase.groupBy({ by: ['assignee'], where: { storeId, assignee: { not: null } }, _count: true }),
        app_1.prisma.repairCase.groupBy({ by: ['liability'], where: { storeId, liability: { not: null } }, _count: true }),
    ]);
    const names = new Map();
    for (const a of assignees) {
        for (const n of String(a.assignee).split(/[\n、,，/]/).map((s) => s.trim()).filter(Boolean))
            names.set(n, (names.get(n) ?? 0) + a._count);
    }
    res.json({
        trades: [...new Set([...exports.TRADES, ...trades.map((t) => t.trade)])],
        assignees: [...names.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n),
        liabilities: [...new Set([...exports.LIABILITIES, ...liabilities.map((l) => l.liability)])],
    });
}
// ── 物件（站點） ──
async function listSites(req, res) {
    const sites = await app_1.prisma.repairSite.findMany({
        where: { storeId: req.userId, ...(kindOf(req.query.kind) ? { kind: kindOf(req.query.kind) } : {}) },
        include: { _count: { select: { cases: true } } },
        orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
    const open = await app_1.prisma.repairCase.groupBy({ by: ['siteId'], where: { storeId: req.userId, status: { in: exports.OPEN_STATUSES } }, _count: true });
    const om = new Map(open.map((o) => [o.siteId, o._count]));
    res.json(sites.map((s) => ({ ...s, openCount: om.get(s.id) ?? 0 })));
}
function siteFields(b) {
    const rooms = b.rooms === undefined ? undefined
        : (Array.isArray(b.rooms) ? b.rooms : String(b.rooms ?? '').split(/[\n,，、]/)).map((r) => String(r).trim()).filter(Boolean).slice(0, 200);
    return {
        kind: kindOf(b.kind),
        name: b.name === undefined ? undefined : String(b.name ?? '').trim(),
        address: str(b.address),
        rooms,
        note: str(b.note),
    };
}
async function createSite(req, res) {
    const f = siteFields(req.body ?? {});
    if (!f.name) {
        res.status(400).json({ error: '請填寫物件名稱' });
        return;
    }
    try {
        const s = await app_1.prisma.repairSite.create({ data: { ...f, name: f.name, kind: f.kind ?? 'LONG', rooms: f.rooms ?? [], storeId: req.userId } });
        res.status(201).json(s);
    }
    catch (e) {
        if (e?.code === 'P2002')
            res.status(400).json({ error: '已有同名的物件' });
        else
            throw e;
    }
}
async function updateSite(req, res) {
    const s = await app_1.prisma.repairSite.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!s) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const f = siteFields(req.body ?? {});
    if (f.name === '') {
        res.status(400).json({ error: '請填寫物件名稱' });
        return;
    }
    try {
        res.json(await app_1.prisma.repairSite.update({ where: { id: s.id }, data: f }));
    }
    catch (e) {
        if (e?.code === 'P2002')
            res.status(400).json({ error: '已有同名的物件' });
        else
            throw e;
    }
}
async function deleteSite(req, res) {
    const s = await app_1.prisma.repairSite.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!s) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    await app_1.prisma.repairSite.delete({ where: { id: s.id } }); // 案件保留（地址仍在），只解除關聯
    res.json({ ok: true });
}
// ── 備品 ──
async function listSpares(req, res) {
    const where = { storeId: req.userId };
    if (req.query.category)
        where.category = String(req.query.category);
    if (req.query.q) {
        const s = String(req.query.q);
        where.OR = [{ name: { contains: s } }, { taker: { contains: s } }, { location: { contains: s } }, { caseNo: { contains: s } }, { note: { contains: s } }];
    }
    const logs = await app_1.prisma.spareLog.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 1000 });
    // 庫存：同品名＋分類加總（入庫 - 領用）
    const all = await app_1.prisma.spareLog.findMany({ where: { storeId: req.userId }, select: { name: true, category: true, type: true, qty: true, unitPrice: true } });
    const stock = new Map();
    for (const l of all) {
        const k = `${l.category ?? ''}|${l.name}`;
        if (!stock.has(k))
            stock.set(k, { name: l.name, category: l.category, inQty: 0, outQty: 0, value: 0 });
        const s = stock.get(k);
        if (l.type === 'OUT')
            s.outQty += l.qty;
        else {
            s.inQty += l.qty;
            s.value += l.qty * Number(l.unitPrice ?? 0);
        }
    }
    res.json({
        logs,
        stock: [...stock.values()]
            .map((s) => ({ ...s, qty: s.inQty - s.outQty }))
            .sort((a, b) => (a.category ?? '').localeCompare(b.category ?? '') || a.name.localeCompare(b.name)),
    });
}
function spareFields(b) {
    return {
        name: b.name === undefined ? undefined : String(b.name ?? '').trim(),
        date: b.date ? dt(b.date) ?? undefined : undefined,
        type: b.type === 'IN' || b.type === 'OUT' ? b.type : undefined,
        category: str(b.category),
        qty: b.qty === undefined ? undefined : Math.max(0, Math.round(Number(b.qty) || 0)),
        unitPrice: dec(b.unitPrice),
        taker: str(b.taker),
        location: str(b.location),
        caseNo: str(b.caseNo),
        note: str(b.note),
    };
}
async function createSpare(req, res) {
    const f = spareFields(req.body ?? {});
    if (!f.name) {
        res.status(400).json({ error: '請填寫品名' });
        return;
    }
    res.status(201).json(await app_1.prisma.spareLog.create({ data: { ...f, name: f.name, storeId: req.userId } }));
}
async function updateSpare(req, res) {
    const s = await app_1.prisma.spareLog.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!s) {
        res.status(404).json({ error: '找不到備品紀錄' });
        return;
    }
    const f = spareFields(req.body ?? {});
    if (f.name === '') {
        res.status(400).json({ error: '請填寫品名' });
        return;
    }
    res.json(await app_1.prisma.spareLog.update({ where: { id: s.id }, data: f }));
}
async function deleteSpare(req, res) {
    const s = await app_1.prisma.spareLog.findFirst({ where: { id: req.params.id, storeId: req.userId } });
    if (!s) {
        res.status(404).json({ error: '找不到備品紀錄' });
        return;
    }
    await app_1.prisma.spareLog.delete({ where: { id: s.id } });
    res.json({ ok: true });
}
// ── 公開報修連結 ──
async function getReportLink(req, res) {
    const u = await app_1.prisma.user.findUnique({ where: { id: req.userId }, select: { repairToken: true } });
    res.json({ token: u?.repairToken ?? null });
}
/** 產生（或重新產生，舊連結失效）公開報修連結：只有店長能做 */
async function resetReportLink(req, res) {
    if (req.role !== 'ADMIN') {
        res.status(403).json({ error: '只有店長可以設定報修連結' });
        return;
    }
    const token = req.body?.disable ? null : crypto_1.default.randomBytes(12).toString('base64url');
    await app_1.prisma.user.update({ where: { id: req.userId }, data: { repairToken: token } });
    res.json({ token });
}
async function storeByToken(token) {
    if (!token || token.length < 10)
        return null;
    return app_1.prisma.user.findFirst({ where: { repairToken: token, role: 'ADMIN', active: true }, select: { id: true, storeName: true, name: true } });
}
async function publicRepairForm(req, res) {
    const store = await storeByToken(req.params.token);
    if (!store) {
        res.status(404).json({ error: '報修連結無效或已停用' });
        return;
    }
    const sites = await app_1.prisma.repairSite.findMany({
        where: { storeId: store.id },
        select: { id: true, kind: true, name: true, rooms: true },
        orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
    res.json({ storeName: store.storeName || store.name, sites, trades: exports.TRADES });
}
// 簡單的防灌：同一 IP 每小時最多 20 筆
const hits = new Map();
function tooMany(ip) {
    const now = Date.now();
    const list = (hits.get(ip) ?? []).filter((t) => now - t < 3600000);
    list.push(now);
    hits.set(ip, list);
    if (hits.size > 5000)
        hits.clear();
    return list.length > 20;
}
async function submitPublicRepair(req, res) {
    const store = await storeByToken(req.params.token);
    if (!store) {
        res.status(404).json({ error: '報修連結無效或已停用' });
        return;
    }
    if (tooMany(req.ip ?? 'x')) {
        res.status(429).json({ error: '送出太多次了，請稍後再試' });
        return;
    }
    const b = req.body ?? {};
    const description = String(b.description ?? '').trim().slice(0, 2000);
    const reporter = String(b.reporter ?? '').trim().slice(0, 50);
    const phone = String(b.reporterPhone ?? '').trim().slice(0, 30);
    if (!description || !reporter || !phone) {
        res.status(400).json({ error: '請填寫姓名、電話與問題描述' });
        return;
    }
    const site = b.siteId ? await app_1.prisma.repairSite.findFirst({ where: { id: String(b.siteId), storeId: store.id } }) : null;
    const kind = site?.kind ?? (b.kind === 'DAILY' ? 'DAILY' : 'LONG');
    const extra = [
        b.preferredTime ? `方便維修時段：${String(b.preferredTime).slice(0, 100)}` : '',
        b.tried ? `是否已自行處理：${String(b.tried).slice(0, 100)}` : '',
        b.other ? `補充：${String(b.other).slice(0, 500)}` : '',
    ].filter(Boolean).join('\n');
    const photos = Array.isArray(b.photos) ? (0, uploadService_1.saveBase64Images)(b.photos.filter((p) => typeof p === 'string'), 'repairs', 6) : [];
    for (let i = 0; i < 3; i++) {
        try {
            const c = await app_1.prisma.repairCase.create({
                data: {
                    storeId: store.id, caseNo: await nextCaseNo(store.id, kind), kind, siteId: site?.id ?? null,
                    address: site?.address ?? (str(b.address) ?? null), location: str(b.location) ?? null,
                    description, urgency: exports.URGENCIES.includes(b.urgency) ? b.urgency : 'MID',
                    reporter, reporterPhone: phone, trade: exports.TRADES.includes(b.trade) ? b.trade : null,
                    photos, note: extra || null, source: '報修表單',
                },
            });
            res.status(201).json({ ok: true, caseNo: c.caseNo });
            return;
        }
        catch (e) {
            if (e?.code !== 'P2002')
                throw e;
        }
    }
    res.status(409).json({ error: '送出失敗，請再試一次' });
}
