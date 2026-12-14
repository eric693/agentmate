// SOP：新進員工報到清單、帶看／簽約點交檢核表
import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';
import { audit } from '../services/audit';
import { DEAL_SOP, ONBOARDING_SOP, SHOWING_SOP, SopSection, SopState, sopProgress, sopSections } from '../services/sopDefs';
import { mineOnly, scopeDeals } from './pipelineController';

type Applied = { state: SopState; label: string; change: string } | { error: string };

/** body: { key, done: boolean } 勾選／取消；或 { key, text } 填文字；或 { all: true } 全部勾選 */
function applySop(defs: SopSection[], cur: unknown, body: any, by: string, dealType?: string | null): Applied {
  const state: SopState = { c: { ...((cur as SopState)?.c ?? {}) }, t: { ...((cur as SopState)?.t ?? {}) } };
  const items = sopSections(defs, dealType).flatMap((s) => s.items);
  const now = new Date().toISOString();
  if (body?.all === true) {
    for (const i of items) if (!i.text && !state.c![i.key]) state.c![i.key] = { at: now, by };
    return { state, label: '全部', change: '全部勾選' };
  }
  const item = items.find((i) => i.key === String(body?.key ?? ''));
  if (!item) return { error: '找不到這個 SOP 項目' };
  if (item.text) {
    if (typeof body.text !== 'string') return { error: '請填寫內容' };
    const v = body.text.trim().slice(0, 1000);
    if (v) state.t![item.key] = v;
    else delete state.t![item.key];
    return { state, label: item.label, change: v ? `填寫：${v.slice(0, 50)}` : '清空' };
  }
  if (typeof body.done !== 'boolean') return { error: '缺少 done' };
  if (body.done) state.c![item.key] = state.c![item.key] ?? { at: now, by };
  else delete state.c![item.key];
  return { state, label: item.label, change: body.done ? '完成' : '取消勾選' };
}

function send(res: Response, r: Applied) {
  if ('error' in r) {
    res.status(400).json({ error: r.error });
    return false;
  }
  return true;
}

// ── 帶看 ─────────────────────────────────────────────────────
export async function updateShowingSop(req: AuthRequest, res: Response) {
  const cur = await prisma.showing.findFirst({
    where: { id: req.params.id, storeId: req.userId!, ...(mineOnly(req) ? { OR: [{ agentId: req.authUserId! }, { client: { agentId: req.authUserId! } }] } : {}) },
    include: { listing: { select: { code: true } }, client: { select: { name: true } } },
  });
  if (!cur) {
    res.status(404).json({ error: '找不到帶看紀錄' });
    return;
  }
  const r = applySop(SHOWING_SOP, cur.sop, req.body, req.userName ?? '');
  if (!send(res, r) || 'error' in r) return;
  await prisma.showing.update({ where: { id: cur.id }, data: { sop: r.state as Prisma.InputJsonValue } });
  await audit(req, 'update', 'showing', cur.id, `${cur.listing.code} ${cur.client.name}`, { [`SOP・${r.label}`]: [null, r.change] });
  res.json({ sop: r.state, progress: sopProgress(SHOWING_SOP, r.state) });
}

// ── 成交（簽約點交） ─────────────────────────────────────────
export async function updateDealSop(req: AuthRequest, res: Response) {
  const cur = await prisma.deal.findFirst({ where: { id: req.params.id, ...scopeDeals(req) }, include: { listing: { select: { code: true } } } });
  if (!cur) {
    res.status(404).json({ error: '找不到成交紀錄' });
    return;
  }
  const r = applySop(DEAL_SOP, cur.sop, req.body, req.userName ?? '', cur.dealType);
  if (!send(res, r) || 'error' in r) return;
  await prisma.deal.update({ where: { id: cur.id }, data: { sop: r.state as Prisma.InputJsonValue } });
  await audit(req, 'update', 'deal', cur.id, cur.listing.code, { [`SOP・${r.label}`]: [null, r.change] });
  res.json({ sop: r.state, progress: sopProgress(DEAL_SOP, r.state, cur.dealType) });
}

// ── 新進員工報到 ─────────────────────────────────────────────
const onboardSelect = { id: true, name: true, role: true, active: true, createdAt: true, onboarding: true } as const;

/** 店長：全店業務的進度；業務：只有自己 */
export async function listOnboarding(req: AuthRequest, res: Response) {
  const admin = req.role === 'ADMIN';
  const users = await prisma.user.findMany({
    where: admin ? { ownerId: req.userId!, role: 'STAFF' } : { id: req.authUserId! },
    select: onboardSelect,
    orderBy: { createdAt: 'desc' },
  });
  res.json(users.map((u) => ({ ...u, progress: sopProgress(ONBOARDING_SOP, u.onboarding) })));
}

export async function updateOnboarding(req: AuthRequest, res: Response) {
  const admin = req.role === 'ADMIN';
  const id = req.params.userId === 'me' ? req.authUserId! : req.params.userId;
  if (!admin && id !== req.authUserId) {
    res.status(403).json({ error: '只能勾自己的報到清單' });
    return;
  }
  const u = await prisma.user.findFirst({ where: { id, OR: [{ id: req.userId! }, { ownerId: req.userId! }] }, select: onboardSelect });
  if (!u) {
    res.status(404).json({ error: '找不到這位同仁' });
    return;
  }
  const r = applySop(ONBOARDING_SOP, u.onboarding, req.body, req.userName ?? '');
  if (!send(res, r) || 'error' in r) return;
  await prisma.user.update({ where: { id: u.id }, data: { onboarding: r.state as Prisma.InputJsonValue } });
  await audit(req, 'update', 'user', u.id, u.name, { [`報到・${r.label}`]: [null, r.change] });
  res.json({ ...u, onboarding: r.state, progress: sopProgress(ONBOARDING_SOP, r.state) });
}
