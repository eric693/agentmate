import cron from 'node-cron';
import { prisma } from '../app';
import { config } from '../config';
import { sendAgentOrStore, sendUserMessage } from './lineService';
import { startOfTodayTaipei, DAY_MS, fmtTaipei } from '../utils/dates';
import { allStoreCities, startImport } from './realPriceService';
import { cleanupOrphanFiles } from './cleanup';
import { smsShowingRemind } from './showingSms';
import { DEAL_SOP, SopState, sopChecks } from './sopDefs';
import { automationJobs } from './automation';

// 自動提醒（LINE 推播給負責業務，業務沒綁就給店長）：
//   每 10 分鐘：2 小時內的帶看提醒
//   每天 09:00：委託到期（30/14/7/1 天前）、委託過期自動標「委託到期」、出價逾期、今日要追蹤的客戶與開發、
//              簽約後 15／30 日內法規申報（剩 3 天、當天、逾期 1 天各一次，SOP 勾完就不再提醒）
//   每月 2、12、22 日 04:30：更新實價登錄（內政部每 10 天更新一次，含本期最新資料）
//   每天 03:40：清掉沒用到的照片與文件檔
//   每天 18:00：明天的帶看發簡訊提醒客戶（店長在設定開啟才發）
//   每天 09:00 另外跑 automation.ts：租約到期、房租逾期、委託書沒簽、維修逾期

/** 同一件事只通知一次 */
async function once(key: string) {
  try {
    await prisma.notifyLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

export async function remindShowings(now = new Date()) {
  const soon = await prisma.showing.findMany({
    where: { status: 'SCHEDULED', remindedAt: null, scheduledAt: { gt: now, lte: new Date(now.getTime() + 2 * 3600 * 1000) } },
    include: { listing: true, client: true },
  });
  let sent = 0;
  for (const s of soon) {
    await prisma.showing.update({ where: { id: s.id }, data: { remindedAt: now } });
    const key = s.listing.keyStatus === 'CODE_LOCK' ? '密碼鎖' : s.listing.keyStatus === 'IN_STORE' ? '鑰匙在店，記得借出登記' : s.listing.keyStatus === 'OUT' ? '⚠️ 鑰匙借出中' : '需約屋主開門';
    const ok = await sendAgentOrStore(
      s.agentId, s.storeId,
      `🏠 帶看提醒 ${fmtTaipei(s.scheduledAt)}\n\n${s.listing.code} ${s.listing.title}\n📍 ${s.listing.address}\n👤 ${s.client.name} ${s.client.phone}\n🔑 ${key}${s.listing.keyNote ? `（${s.listing.keyNote}）` : ''}`,
    );
    if (ok) sent++;
  }
  return { sent };
}

export async function dailyJobs(now = new Date()) {
  const today = startOfTodayTaipei(now);
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const result = { mandate: 0, expired: 0, offers: 0, followUps: 0, filings: 0 };

  // 委託到期提醒
  for (const days of [30, 14, 7, 1]) {
    const dayStart = new Date(today.getTime() + days * DAY_MS);
    const list = await prisma.listing.findMany({
      where: { status: { in: ['ACTIVE', 'NEGOTIATING'] }, mandateEnd: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) } },
      include: { owner: true },
    });
    for (const l of list) {
      if (!(await once(`mandate:${l.id}:${l.mandateEnd!.toISOString().slice(0, 10)}:${days}`))) continue;
      await sendAgentOrStore(
        l.agentId, l.storeId,
        `📋 委託 ${days} 天後到期\n\n${l.code} ${l.title}\n${l.mandateType === 'EXCLUSIVE' ? '專任' : '一般'}委託至 ${fmtTaipei(l.mandateEnd!, false)}\n屋主：${l.owner ? `${l.owner.name} ${l.owner.phone}` : '—'}\n\n記得聯絡屋主續約。\n${config.appUrl}/listings/${l.id}`,
      );
      result.mandate++;
    }
  }

  // 委託已過期 → 標成「委託到期」
  const expired = await prisma.listing.findMany({ where: { status: 'ACTIVE', mandateEnd: { lt: today } } });
  for (const l of expired) {
    await prisma.listing.update({ where: { id: l.id }, data: { status: 'EXPIRED' } });
    await sendAgentOrStore(l.agentId, l.storeId, `⌛ 委託已到期\n\n${l.code} ${l.title} 已自動改為「委託到期」，分享頁也已停止顯示。續約後請把狀態改回「委託中」。`);
    result.expired++;
  }

  // 出價逾期
  const offers = await prisma.offer.findMany({ where: { status: 'PENDING', validUntil: { lt: today } }, include: { listing: true, client: true } });
  for (const o of offers) {
    await prisma.offer.update({ where: { id: o.id }, data: { status: 'EXPIRED' } });
    const pending = await prisma.offer.count({ where: { listingId: o.listingId, status: 'PENDING' } });
    if (pending === 0) await prisma.listing.updateMany({ where: { id: o.listingId, status: 'NEGOTIATING' }, data: { status: 'ACTIVE' } });
    await sendAgentOrStore(o.agentId, o.storeId, `⏰ 出價已逾期\n\n${o.listing.code} ${o.listing.title}\n客戶：${o.client.name}，出價 ${Number(o.price).toLocaleString()}${o.listing.dealType === 'SALE' ? ' 萬' : ' 元'}\n${o.deposit ? `記得處理斡旋金 ${o.deposit.toLocaleString()} 元退還。` : ''}`);
    result.offers++;
  }

  // 今天要追蹤的客戶（每位業務一則彙整）
  const due = await prisma.client.findMany({
    where: { status: 'ACTIVE', nextFollowUpAt: { lt: tomorrow }, agentId: { not: null } },
    select: { name: true, phone: true, grade: true, nextFollowUpAt: true, agentId: true },
    orderBy: [{ grade: 'asc' }, { nextFollowUpAt: 'asc' }],
  });
  const byAgent = new Map<string, typeof due>();
  for (const c of due) byAgent.set(c.agentId!, [...(byAgent.get(c.agentId!) ?? []), c]);
  for (const [agentId, list] of byAgent) {
    if (!(await once(`followup:${agentId}:${today.toISOString().slice(0, 10)}`))) continue;
    const lines = list.slice(0, 20).map((c) => `・${c.name}（${c.grade}）${c.phone}${c.nextFollowUpAt! < today ? ' ⚠️ 已過期' : ''}`);
    await sendUserMessage(agentId, `📞 今天要追蹤 ${list.length} 位客戶\n\n${lines.join('\n')}${list.length > 20 ? `\n…還有 ${list.length - 20} 位` : ''}\n\n${config.appUrl}/clients?due=1`);
    result.followUps++;
  }

  // 今天要追蹤的開發名單（潛在屋主）
  const dueP = await prisma.prospect.findMany({
    where: { status: { in: ['NEW', 'CONTACTING', 'VISITED'] }, nextAt: { lt: tomorrow }, agentId: { not: null } },
    select: { ownerName: true, phone: true, address: true, nextAt: true, agentId: true },
    orderBy: { nextAt: 'asc' },
  });
  const pByAgent = new Map<string, typeof dueP>();
  for (const p of dueP) pByAgent.set(p.agentId!, [...(pByAgent.get(p.agentId!) ?? []), p]);
  for (const [agentId, list] of pByAgent) {
    if (!(await once(`prospect:${agentId}:${today.toISOString().slice(0, 10)}`))) continue;
    const lines = list.slice(0, 20).map((p) => `・${p.ownerName} ${p.phone ?? ''}${p.address ? `（${p.address}）` : ''}`);
    await sendUserMessage(agentId, `🏠 今天要追蹤 ${list.length} 筆開發\n\n${lines.join('\n')}${list.length > 20 ? `\n…還有 ${list.length - 20} 筆` : ''}\n\n${config.appUrl}/prospects?due=1`);
  }

  // 法規申報（簽約點交 SOP 的 15／30 日項目）
  const deals = await prisma.deal.findMany({
    where: { stage: { not: 'CANCELLED' }, signedAt: { gte: new Date(today.getTime() - 35 * DAY_MS) } },
    include: { listing: true, client: true, splits: { orderBy: { percent: 'desc' } } },
  });
  for (const d of deals) {
    const done = ((d.sop ?? {}) as SopState).c ?? {};
    for (const i of sopChecks(DEAL_SOP, d.dealType)) {
      if (!i.dueDays || done[i.key]) continue;
      const left = Math.round((startOfTodayTaipei(d.signedAt).getTime() + i.dueDays * DAY_MS - today.getTime()) / DAY_MS);
      if (![3, 0, -1].includes(left)) continue;
      if (!(await once(`filing:${d.id}:${i.key}:${left}`))) continue;
      await sendAgentOrStore(
        d.splits[0]?.userId ?? null, d.storeId,
        `🧾 ${i.label}${left < 0 ? '已逾期' : left === 0 ? '今天到期' : `剩 ${left} 天`}\n\n${d.listing.code} ${d.listing.title}${d.client ? `\n客戶：${d.client.name}` : ''}\n${fmtTaipei(d.signedAt, false)} 簽約，${i.hint}\n\n完成後到成交的 SOP 打勾就不會再提醒。\n${config.appUrl}/deals?sop=${d.id}`,
      );
      result.filings++;
    }
  }
  return { ...result, ...(await automationJobs(now)) };
}

/** 每天 18:00：明天的帶看發簡訊提醒客戶（店長在設定開啟的店才發） */
export async function smsRemindTomorrow(now = new Date()) {
  const tomorrow = new Date(startOfTodayTaipei(now).getTime() + DAY_MS);
  const list = await prisma.showing.findMany({
    where: { status: 'SCHEDULED', scheduledAt: { gte: tomorrow, lt: new Date(tomorrow.getTime() + DAY_MS) } },
    include: { listing: true, client: true },
  });
  const stores = new Map<string, boolean>();
  let sent = 0;
  for (const s of list) {
    if (!stores.has(s.storeId)) stores.set(s.storeId, Boolean((await prisma.user.findUnique({ where: { id: s.storeId }, select: { smsShowingRemind: true } }))?.smsShowingRemind));
    if (!stores.get(s.storeId)) continue;
    if (!(await once(`sms-remind:${s.id}:${s.scheduledAt.toISOString()}`))) continue;
    if ((await smsShowingRemind(s)).ok) sent++;
  }
  return { sent };
}

export function startScheduler() {
  const run = (name: string, fn: () => Promise<unknown>) => () => fn().catch((e) => console.error(`[scheduler] ${name}`, e));
  cron.schedule('*/10 * * * *', run('showings', () => remindShowings()), { timezone: 'Asia/Taipei' });
  cron.schedule('0 9 * * *', run('daily', () => dailyJobs()), { timezone: 'Asia/Taipei' });
  cron.schedule('0 18 * * *', run('sms-remind', () => smsRemindTomorrow()), { timezone: 'Asia/Taipei' });
  cron.schedule('40 3 * * *', run('cleanup', () => cleanupOrphanFiles(prisma)), { timezone: 'Asia/Taipei' });
  cron.schedule('30 4 2,12,22 * *', run('realprice', async () => { const c = await allStoreCities(); if (c.length) startImport(c, 3); }), { timezone: 'Asia/Taipei' });
}
