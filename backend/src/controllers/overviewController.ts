import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';
import { config } from '../config';
import { canSeeAllClients, matchScore } from '../services/domain';
import { audit, diff } from '../services/audit';
import { sendSms, smsEnabled } from '../services/smsService';
import { lineEnabled } from '../services/lineService';
import { DEAL_SOP, SopState, sopChecks } from '../services/sopDefs';
import { expiringLeases } from './leaseController';
import { startOfTodayTaipei, startOfMonthTaipei, DAY_MS, taipeiYMD } from '../utils/dates';

// ── 總覽 ─────────────────────────────────────────────────────
/** 儀表板圖表資料 */
async function dashboardCharts(storeId: string, me: string, mine: boolean, y: number, m: number) {
  // 近 6 個月的月初（台北時間）
  const months: { label: string; start: Date; end: Date }[] = [];
  for (let i = 5; i >= 0; i--) {
    let yy = y, mm = m - i;
    while (mm < 1) { mm += 12; yy -= 1; }
    const end = mm === 12 ? startOfMonthTaipei(yy + 1, 1) : startOfMonthTaipei(yy, mm + 1);
    months.push({ label: `${mm}月`, start: startOfMonthTaipei(yy, mm), end });
  }
  const from = months[0].start;
  const monthStart = months[5].start;
  const clientScope = mine ? { agentId: me } : {};
  const [byStatus, byType, deals, newListings, showings, offers, grades, splits, team] = await Promise.all([
    prisma.listing.groupBy({ by: ['status'], where: { storeId }, _count: true }),
    prisma.listing.groupBy({ by: ['propertyType', 'dealType'], where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING'] } }, _count: true }),
    prisma.deal.findMany({ where: { storeId, signedAt: { gte: from }, stage: { not: 'CANCELLED' } }, select: { signedAt: true, sellerFee: true, buyerFee: true, dealType: true } }),
    prisma.listing.findMany({ where: { storeId, createdAt: { gte: from } }, select: { createdAt: true } }),
    prisma.showing.findMany({ where: { storeId, scheduledAt: { gte: from }, status: 'DONE' }, select: { scheduledAt: true } }),
    prisma.offer.findMany({ where: { storeId, createdAt: { gte: from } }, select: { createdAt: true } }),
    prisma.client.groupBy({ by: ['grade'], where: { storeId, status: 'ACTIVE', ...clientScope }, _count: true }),
    prisma.dealSplit.findMany({ where: { deal: { storeId, signedAt: { gte: monthStart }, stage: { not: 'CANCELLED' } } }, select: { userId: true, amount: true } }),
    prisma.user.findMany({ where: { OR: [{ id: storeId }, { ownerId: storeId }], active: true }, select: { id: true, name: true } }),
  ]);
  const inMonth = (d: Date, mo: { start: Date; end: Date }) => d >= mo.start && d < mo.end;
  const typeMap: Record<string, { sale: number; rent: number }> = {};
  for (const r of byType) {
    typeMap[r.propertyType] ??= { sale: 0, rent: 0 };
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

export async function dashboard(req: AuthRequest, res: Response) {
  const storeId = req.userId!;
  const me = req.authUserId!;
  const mine = !canSeeAllClients(req.role, req.permissions);
  const today = startOfTodayTaipei();
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const [y, m] = taipeiYMD().split('-').map(Number);
  const monthStart = startOfMonthTaipei(y, m);
  const in30 = new Date(today.getTime() + 30 * DAY_MS);

  const [listingCounts, expiring, todayShowings, dueClients, pendingOffers, monthDeals, myMonthSplits] = await Promise.all([
    prisma.listing.groupBy({ by: ['status', 'dealType'], where: { storeId }, _count: true }),
    prisma.listing.findMany({
      where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING'] }, mandateEnd: { gte: today, lte: in30 } },
      select: { id: true, code: true, title: true, mandateEnd: true, mandateType: true, agent: { select: { name: true } } },
      orderBy: { mandateEnd: 'asc' },
    }),
    prisma.showing.findMany({
      where: {
        storeId, scheduledAt: { gte: today, lt: tomorrow }, status: { in: ['SCHEDULED', 'DONE'] },
        ...(mine ? { OR: [{ agentId: me }, { client: { agentId: me } }] } : {}),
      },
      include: { listing: { select: { id: true, code: true, title: true, address: true } }, client: { select: { id: true, name: true, phone: true } }, agent: { select: { name: true } } },
      orderBy: { scheduledAt: 'asc' },
    }),
    prisma.client.findMany({
      where: { storeId, status: 'ACTIVE', nextFollowUpAt: { lt: tomorrow }, ...(mine ? { agentId: me } : {}) },
      select: { id: true, name: true, phone: true, grade: true, nextFollowUpAt: true, agent: { select: { name: true } } },
      orderBy: { nextFollowUpAt: 'asc' },
      take: 30,
    }),
    prisma.offer.findMany({
      where: { storeId, status: 'PENDING', ...(mine ? { OR: [{ agentId: me }, { client: { agentId: me } }] } : {}) },
      include: { listing: { select: { id: true, code: true, title: true } }, client: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.deal.findMany({ where: { storeId, signedAt: { gte: monthStart }, stage: { not: 'CANCELLED' } }, select: { sellerFee: true, buyerFee: true } }),
    prisma.dealSplit.findMany({ where: { userId: me, deal: { storeId, signedAt: { gte: monthStart }, stage: { not: 'CANCELLED' } } }, select: { amount: true } }),
  ]);

  const count = (statuses: string[], dealType?: string) =>
    listingCounts.filter((c) => statuses.includes(c.status) && (!dealType || c.dealType === dealType)).reduce((t, c) => t + c._count, 0);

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
export async function calendar(req: AuthRequest, res: Response) {
  const storeId = req.userId!;
  const me = req.authUserId!;
  const mine = !canSeeAllClients(req.role, req.permissions);
  const from = req.query.from ? new Date(String(req.query.from)) : startOfTodayTaipei();
  const to = req.query.to ? new Date(String(req.query.to)) : new Date(from.getTime() + 42 * DAY_MS);
  const allProspects = req.role === 'ADMIN' || (req.permissions ?? []).includes('clients_all');
  const [showings, followUps, mandates, prospects] = await Promise.all([
    prisma.showing.findMany({
      where: { storeId, scheduledAt: { gte: from, lt: to }, status: { not: 'CANCELLED' }, ...(mine ? { OR: [{ agentId: me }, { client: { agentId: me } }] } : {}) },
      include: { listing: { select: { id: true, code: true, title: true } }, client: { select: { id: true, name: true } }, agent: { select: { name: true } } },
    }),
    prisma.client.findMany({
      where: { storeId, status: 'ACTIVE', nextFollowUpAt: { gte: from, lt: to }, ...(mine ? { agentId: me } : {}) },
      select: { id: true, name: true, grade: true, nextFollowUpAt: true },
    }),
    prisma.listing.findMany({
      where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING', 'DEVELOPING'] }, mandateEnd: { gte: from, lt: to } },
      select: { id: true, code: true, title: true, mandateEnd: true },
    }),
    prisma.prospect.findMany({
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
  ].sort((a, b) => new Date(a.at!).getTime() - new Date(b.at!).getTime()));
}

// ── 業績報表：每位業務在期間內的行動量與業績 ───────────────────────────
export async function performance(req: AuthRequest, res: Response) {
  const storeId = req.userId!;
  const [y, m] = taipeiYMD().split('-').map(Number);
  const from = req.query.from ? new Date(String(req.query.from)) : startOfMonthTaipei(y, m);
  const to = req.query.to ? new Date(String(req.query.to)) : (m === 12 ? startOfMonthTaipei(y + 1, 1) : startOfMonthTaipei(y, m + 1));
  const range = { gte: from, lt: to };

  const agents = await prisma.user.findMany({
    where: { OR: [{ id: storeId }, { ownerId: storeId }] },
    select: { id: true, name: true, role: true, active: true },
    orderBy: { createdAt: 'asc' },
  });
  const [listings, showings, followUps, offers, splits, deals] = await Promise.all([
    prisma.listing.groupBy({ by: ['agentId'], where: { storeId, createdAt: range }, _count: true }),
    prisma.showing.groupBy({ by: ['agentId'], where: { storeId, scheduledAt: range, status: 'DONE' }, _count: true }),
    prisma.followUp.groupBy({ by: ['userId'], where: { storeId, createdAt: range }, _count: true }),
    prisma.offer.groupBy({ by: ['agentId'], where: { storeId, createdAt: range }, _count: true }),
    prisma.dealSplit.findMany({ where: { deal: { storeId, signedAt: range, stage: { not: 'CANCELLED' } } }, select: { userId: true, amount: true, dealId: true } }),
    prisma.deal.findMany({
      where: { storeId, signedAt: range, stage: { not: 'CANCELLED' } },
      include: { listing: { select: { code: true, title: true } }, client: { select: { name: true } }, splits: { include: { user: { select: { name: true } } } } },
      orderBy: { signedAt: 'desc' },
    }),
  ]);
  const by = <T extends { _count: number }>(rows: T[], key: keyof T, id: string) => rows.find((r) => r[key] === id)?._count ?? 0;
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

// ── 業績趨勢（線型圖）：每位業務近 N 個月的業績與行動量 ───────────────────
export async function performanceTrend(req: AuthRequest, res: Response) {
  const storeId = req.userId!;
  const n = Math.min(24, Math.max(3, Number(req.query.months) || 12));
  const [y, m] = taipeiYMD().split('-').map(Number);
  const months: { label: string; start: Date; end: Date }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    let yy = y, mm = m - i;
    while (mm < 1) { mm += 12; yy -= 1; }
    const end = mm === 12 ? startOfMonthTaipei(yy + 1, 1) : startOfMonthTaipei(yy, mm + 1);
    months.push({ label: `${String(yy).slice(2)}/${mm}`, start: startOfMonthTaipei(yy, mm), end });
  }
  const range = { gte: months[0].start, lt: months[n - 1].end };
  const [agents, splits, showings, listings, followUps] = await Promise.all([
    prisma.user.findMany({
      where: (req as AuthRequest & { selfOnly?: boolean }).selfOnly ? { id: req.authUserId! } : { OR: [{ id: storeId }, { ownerId: storeId }] },
      select: { id: true, name: true, role: true, active: true }, orderBy: { createdAt: 'asc' },
    }),
    prisma.dealSplit.findMany({ where: { deal: { storeId, signedAt: range, stage: { not: 'CANCELLED' } } }, select: { userId: true, amount: true, dealId: true, deal: { select: { signedAt: true } } } }),
    prisma.showing.findMany({ where: { storeId, scheduledAt: range, status: 'DONE' }, select: { agentId: true, scheduledAt: true } }),
    prisma.listing.findMany({ where: { storeId, createdAt: range }, select: { agentId: true, createdAt: true } }),
    prisma.followUp.findMany({ where: { storeId, createdAt: range }, select: { userId: true, createdAt: true } }),
  ]);
  const idx = (d: Date) => months.findIndex((mo) => d >= mo.start && d < mo.end);
  const series = agents.map((a) => {
    const zero = () => months.map(() => 0);
    const fee = zero(), deals = zero(), show = zero(), list = zero(), fu = zero();
    const seenDeals = new Set<string>();
    for (const s of splits) {
      if (s.userId !== a.id) continue;
      const i = idx(s.deal.signedAt);
      if (i < 0) continue;
      fee[i] += s.amount;
      if (!seenDeals.has(s.dealId)) { seenDeals.add(s.dealId); deals[i]++; }
    }
    for (const s of showings) if (s.agentId === a.id) { const i = idx(s.scheduledAt); if (i >= 0) show[i]++; }
    for (const l of listings) if (l.agentId === a.id) { const i = idx(l.createdAt); if (i >= 0) list[i]++; }
    for (const f of followUps) if (f.userId === a.id) { const i = idx(f.createdAt); if (i >= 0) fu[i]++; }
    return { id: a.id, name: a.name, role: a.role, active: a.active, fee, deals, showings: show, newListings: list, followUps: fu };
  });
  res.json({ months: months.map((mo) => mo.label), agents: series });
}

// ── 右下角通知：配對建議、委託快到期 ─────────────────────────────────
// 前端每幾分鐘抓一次，已經看過（關掉）的通知用 key 記在瀏覽器，不會重複跳出。
export async function notifications(req: AuthRequest, res: Response) {
  const storeId = req.userId!;
  const me = req.authUserId!;
  const admin = req.role === 'ADMIN';
  const today = startOfTodayTaipei();
  const in14 = new Date(today.getTime() + 15 * DAY_MS);
  const since = new Date(today.getTime() - 14 * DAY_MS);

  const [expiring, fresh, clients, filings] = await Promise.all([
    prisma.listing.findMany({
      where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING'] }, mandateEnd: { gte: today, lt: in14 }, ...(admin ? {} : { agentId: me }) },
      select: { id: true, code: true, title: true, mandateEnd: true, mandateType: true, owner: { select: { name: true, phone: true } }, agent: { select: { name: true } } },
      orderBy: { mandateEnd: 'asc' },
    }),
    // 近 14 天新上架或降價的物件
    prisma.listing.findMany({
      where: { storeId, status: { in: ['ACTIVE', 'NEGOTIATING'] }, OR: [{ createdAt: { gte: since } }, { priceLogs: { some: { createdAt: { gte: since } } } }] },
      include: { priceLogs: { where: { createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    prisma.client.findMany({ where: { storeId, status: 'ACTIVE', agentId: me }, include: { showings: { select: { listingId: true } } } }),
    // 簽約後 15／30 日內的法規申報
    prisma.deal.findMany({
      where: { storeId, stage: { not: 'CANCELLED' }, signedAt: { gte: new Date(today.getTime() - 50 * DAY_MS) }, ...(admin ? {} : { splits: { some: { userId: me } } }) },
      select: { id: true, dealType: true, signedAt: true, sop: true, listing: { select: { code: true, title: true } }, client: { select: { name: true } }, splits: { select: { user: { select: { name: true } } } } },
    }),
  ]);

  const items: { key: string; type: 'mandate' | 'match' | 'filing' | 'lease'; title: string; body: string; link: string; at: string; level: 'info' | 'warn' | 'danger' }[] = [];
  for (const l of expiring) {
    const left = Math.round((startOfTodayTaipei(l.mandateEnd!).getTime() - today.getTime()) / DAY_MS);
    const bucket = left <= 3 ? 3 : left <= 7 ? 7 : 14; // 越接近到期會再提醒一次
    items.push({
      key: `mandate:${l.id}:${taipeiYMD(l.mandateEnd!)}:${bucket}`, type: 'mandate',
      title: left === 0 ? '委託今天到期' : `委託 ${left} 天後到期`,
      body: `${l.code} ${l.title}（${l.mandateType === 'EXCLUSIVE' ? '專任' : '一般'}）${l.owner ? `・屋主 ${l.owner.name} ${l.owner.phone}` : ''}${admin && l.agent ? `・${l.agent.name}` : ''}`,
      link: `/listings/${l.id}`, at: l.mandateEnd!.toISOString(), level: left <= 3 ? 'danger' : left <= 7 ? 'warn' : 'info',
    });
  }
  for (const d of filings) {
    const done = ((d.sop ?? {}) as SopState).c ?? {};
    for (const i of sopChecks(DEAL_SOP, d.dealType)) {
      if (!i.dueDays || done[i.key]) continue;
      const due = new Date(startOfTodayTaipei(d.signedAt).getTime() + i.dueDays * DAY_MS);
      const left = Math.round((due.getTime() - today.getTime()) / DAY_MS);
      if (left > 7) continue;
      const bucket = left < 0 ? 'over' : left <= 3 ? 3 : 7;
      items.push({
        key: `filing:${d.id}:${i.key}:${bucket}`, type: 'filing',
        title: left < 0 ? `${i.label}已逾期 ${-left} 天` : left === 0 ? `${i.label}今天到期` : `${i.label}剩 ${left} 天`,
        body: `${d.listing.code} ${d.listing.title}${d.client ? `・${d.client.name}` : ''}・${taipeiYMD(d.signedAt)} 簽約（${i.hint ?? ''}）${admin ? `・${d.splits.map((x) => x.user?.name).filter(Boolean).join('、')}` : ''}`,
        link: `/deals?sop=${d.id}`, at: due.toISOString(), level: left <= 3 ? 'danger' : 'warn',
      });
    }
  }
  // 房客租約 30 天內到期（有租約管理權限的人）
  if (admin || (req.permissions ?? []).includes('leases')) {
    for (const l of await expiringLeases(storeId)) {
      const left = Math.round((startOfTodayTaipei(l.endDate!).getTime() - today.getTime()) / DAY_MS);
      const bucket = left < 0 ? 'over' : left <= 7 ? 7 : 30;
      items.push({
        key: `lease:${l.id}:${taipeiYMD(l.endDate!)}:${bucket}`, type: 'lease',
        title: left < 0 ? `租約已到期 ${-left} 天` : left === 0 ? '租約今天到期' : `租約 ${left} 天後到期`,
        body: `${l.site?.name ?? ''} ${l.room ?? ''}・${l.tenantName}${l.tenantPhone ? ` ${l.tenantPhone}` : ''}・到期 ${taipeiYMD(l.endDate!)}（續約或退租）`,
        link: '/leases?tab=expiring', at: l.endDate!.toISOString(), level: left <= 7 ? 'warn' : 'info',
      });
    }
  }
  const matches: (typeof items[number] & { score: number })[] = [];
  for (const l of fresh) {
    for (const c of clients) {
      if (c.showings.some((s) => s.listingId === l.id)) continue;
      const m = matchScore(l, c);
      if (!m || m.score < 60) continue;
      const drop = l.priceLogs[0];
      matches.push({
        key: `match:${l.id}:${c.id}`, type: 'match', score: m.score,
        title: `配對建議 ${m.score} 分`,
        body: `${l.code} ${l.title}${drop ? '（剛降價）' : '（新物件）'} 適合 ${c.name}（${c.grade}）・${m.reasons.slice(0, 2).join('、')}`,
        link: `/clients/${c.id}`, at: (drop?.createdAt ?? l.createdAt).toISOString(), level: 'info',
      });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  items.push(...matches.slice(0, 15).map(({ score: _s, ...x }) => x));
  res.json(items);
}

// ── 店家設定 ───────────────────────────────────────────────────
export async function getStore(req: AuthRequest, res: Response) {
  const u = await prisma.user.findUnique({
    where: { id: req.userId! },
    select: { storeName: true, name: true, phone: true, watermark: true, watermarkText: true, lineAutoReply: true, smsShowingConfirm: true, smsShowingRemind: true, smsRentRemind: true },
  });
  res.json({ ...u, smsEnabled: smsEnabled(), lineEnabled: lineEnabled(), webhookUrl: `${config.appUrl}/api/line/webhook` });
}

export async function updateStore(req: AuthRequest, res: Response) {
  if (req.role !== 'ADMIN') {
    res.status(403).json({ error: '只有店長可以修改店家資料' });
    return;
  }
  const b = req.body ?? {};
  const data = {
    storeName: b.storeName === undefined ? undefined : String(b.storeName ?? '').trim().slice(0, 50) || null,
    watermark: typeof b.watermark === 'boolean' ? b.watermark : undefined,
    watermarkText: b.watermarkText === undefined ? undefined : String(b.watermarkText ?? '').trim().slice(0, 30) || null,
    lineAutoReply: b.lineAutoReply === undefined ? undefined : String(b.lineAutoReply ?? '').trim().slice(0, 1000) || null,
    smsShowingConfirm: typeof b.smsShowingConfirm === 'boolean' ? b.smsShowingConfirm : undefined,
    smsShowingRemind: typeof b.smsShowingRemind === 'boolean' ? b.smsShowingRemind : undefined,
    smsRentRemind: typeof b.smsRentRemind === 'boolean' ? b.smsRentRemind : undefined,
  };
  const select = { storeName: true, watermark: true, watermarkText: true, lineAutoReply: true, smsShowingConfirm: true, smsShowingRemind: true, smsRentRemind: true };
  const before = await prisma.user.findUnique({ where: { id: req.userId! }, select });
  const after = await prisma.user.update({ where: { id: req.userId! }, data, select });
  await audit(req, 'update', 'store', req.userId!, '店家資料', diff(before, after, ['storeName', 'watermark', 'watermarkText', 'lineAutoReply', 'smsShowingConfirm', 'smsShowingRemind', 'smsRentRemind']));
  res.json(after);
}

// ── 簡訊：手動發送、發送紀錄 ───────────────────────────────────────
export async function sendSmsManual(req: AuthRequest, res: Response) {
  const phone = String(req.body?.phone ?? '').trim();
  const body = String(req.body?.body ?? '').trim();
  if (!phone || !body) {
    res.status(400).json({ error: '請填寫手機號碼與簡訊內容' });
    return;
  }
  const r = await sendSms({ storeId: req.userId!, userId: req.authUserId!, phone, body, kind: 'MANUAL' });
  if (!r.ok) {
    res.status(400).json({ error: r.error });
    return;
  }
  // 發給客戶 → 記一筆追蹤
  if (req.body.clientId) {
    const c = await prisma.client.findFirst({ where: { id: String(req.body.clientId), storeId: req.userId! }, select: { id: true } });
    if (c) {
      await prisma.followUp.create({ data: { storeId: req.userId!, clientId: c.id, userId: req.authUserId!, method: '簡訊', content: body } });
      await prisma.client.update({ where: { id: c.id }, data: { lastContactAt: new Date() } });
    }
  }
  res.json({ ok: true });
}

export async function listSmsLogs(req: AuthRequest, res: Response) {
  res.json(await prisma.smsLog.findMany({
    where: { storeId: req.userId!, ...(req.role === 'ADMIN' ? {} : { userId: req.authUserId! }) },
    orderBy: { createdAt: 'desc' }, take: 100,
  }));
}

// ── 對外物件頁（公開，不需登入）─────────────────────────────────────
export async function publicListing(req: Request, res: Response) {
  const l = await prisma.listing.findUnique({
    where: { publicToken: req.params.token },
    include: { agent: { select: { name: true, phone: true } } },
  });
  if (!l || !l.published || ['WITHDRAWN', 'DEVELOPING'].includes(l.status)) {
    res.status(404).json({ error: '物件不存在或已下架' });
    return;
  }
  const store = await prisma.user.findUnique({ where: { id: l.storeId }, select: { storeName: true, name: true, phone: true } });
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
