"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateShowingSop = updateShowingSop;
exports.updateDealSop = updateDealSop;
exports.listOnboarding = listOnboarding;
exports.updateOnboarding = updateOnboarding;
const app_1 = require("../app");
const audit_1 = require("../services/audit");
const sopDefs_1 = require("../services/sopDefs");
const pipelineController_1 = require("./pipelineController");
/** body: { key, done: boolean } 勾選／取消；或 { key, text } 填文字；或 { all: true } 全部勾選 */
function applySop(defs, cur, body, by, dealType) {
    const state = { c: { ...(cur?.c ?? {}) }, t: { ...(cur?.t ?? {}) } };
    const items = (0, sopDefs_1.sopSections)(defs, dealType).flatMap((s) => s.items);
    const now = new Date().toISOString();
    if (body?.all === true) {
        for (const i of items)
            if (!i.text && !state.c[i.key])
                state.c[i.key] = { at: now, by };
        return { state, label: '全部', change: '全部勾選' };
    }
    const item = items.find((i) => i.key === String(body?.key ?? ''));
    if (!item)
        return { error: '找不到這個 SOP 項目' };
    if (item.text) {
        if (typeof body.text !== 'string')
            return { error: '請填寫內容' };
        const v = body.text.trim().slice(0, 1000);
        if (v)
            state.t[item.key] = v;
        else
            delete state.t[item.key];
        return { state, label: item.label, change: v ? `填寫：${v.slice(0, 50)}` : '清空' };
    }
    if (typeof body.done !== 'boolean')
        return { error: '缺少 done' };
    if (body.done)
        state.c[item.key] = state.c[item.key] ?? { at: now, by };
    else
        delete state.c[item.key];
    return { state, label: item.label, change: body.done ? '完成' : '取消勾選' };
}
function send(res, r) {
    if ('error' in r) {
        res.status(400).json({ error: r.error });
        return false;
    }
    return true;
}
// ── 帶看 ─────────────────────────────────────────────────────
async function updateShowingSop(req, res) {
    const cur = await app_1.prisma.showing.findFirst({
        where: { id: req.params.id, storeId: req.userId, ...((0, pipelineController_1.mineOnly)(req) ? { OR: [{ agentId: req.authUserId }, { client: { agentId: req.authUserId } }] } : {}) },
        include: { listing: { select: { code: true } }, client: { select: { name: true } } },
    });
    if (!cur) {
        res.status(404).json({ error: '找不到帶看紀錄' });
        return;
    }
    const r = applySop(sopDefs_1.SHOWING_SOP, cur.sop, req.body, req.userName ?? '');
    if (!send(res, r) || 'error' in r)
        return;
    await app_1.prisma.showing.update({ where: { id: cur.id }, data: { sop: r.state } });
    await (0, audit_1.audit)(req, 'update', 'showing', cur.id, `${cur.listing.code} ${cur.client.name}`, { [`SOP・${r.label}`]: [null, r.change] });
    res.json({ sop: r.state, progress: (0, sopDefs_1.sopProgress)(sopDefs_1.SHOWING_SOP, r.state) });
}
// ── 成交（簽約點交） ─────────────────────────────────────────
async function updateDealSop(req, res) {
    const cur = await app_1.prisma.deal.findFirst({ where: { id: req.params.id, ...(0, pipelineController_1.scopeDeals)(req) }, include: { listing: { select: { code: true } } } });
    if (!cur) {
        res.status(404).json({ error: '找不到成交紀錄' });
        return;
    }
    const r = applySop(sopDefs_1.DEAL_SOP, cur.sop, req.body, req.userName ?? '', cur.dealType);
    if (!send(res, r) || 'error' in r)
        return;
    await app_1.prisma.deal.update({ where: { id: cur.id }, data: { sop: r.state } });
    await (0, audit_1.audit)(req, 'update', 'deal', cur.id, cur.listing.code, { [`SOP・${r.label}`]: [null, r.change] });
    res.json({ sop: r.state, progress: (0, sopDefs_1.sopProgress)(sopDefs_1.DEAL_SOP, r.state, cur.dealType) });
}
// ── 新進員工報到 ─────────────────────────────────────────────
const onboardSelect = { id: true, name: true, role: true, active: true, createdAt: true, onboarding: true };
/** 店長：全店業務的進度；業務：只有自己 */
async function listOnboarding(req, res) {
    const admin = req.role === 'ADMIN';
    const users = await app_1.prisma.user.findMany({
        where: admin ? { ownerId: req.userId, role: 'STAFF' } : { id: req.authUserId },
        select: onboardSelect,
        orderBy: { createdAt: 'desc' },
    });
    res.json(users.map((u) => ({ ...u, progress: (0, sopDefs_1.sopProgress)(sopDefs_1.ONBOARDING_SOP, u.onboarding) })));
}
async function updateOnboarding(req, res) {
    const admin = req.role === 'ADMIN';
    const id = req.params.userId === 'me' ? req.authUserId : req.params.userId;
    if (!admin && id !== req.authUserId) {
        res.status(403).json({ error: '只能勾自己的報到清單' });
        return;
    }
    const u = await app_1.prisma.user.findFirst({ where: { id, OR: [{ id: req.userId }, { ownerId: req.userId }] }, select: onboardSelect });
    if (!u) {
        res.status(404).json({ error: '找不到這位同仁' });
        return;
    }
    const r = applySop(sopDefs_1.ONBOARDING_SOP, u.onboarding, req.body, req.userName ?? '');
    if (!send(res, r) || 'error' in r)
        return;
    await app_1.prisma.user.update({ where: { id: u.id }, data: { onboarding: r.state } });
    await (0, audit_1.audit)(req, 'update', 'user', u.id, u.name, { [`報到・${r.label}`]: [null, r.change] });
    res.json({ ...u, onboarding: r.state, progress: (0, sopDefs_1.sopProgress)(sopDefs_1.ONBOARDING_SOP, r.state) });
}
