// 自動提醒（每天 09:00 由 scheduler 呼叫；同一件事用 NotifyLog 只通知一次）：
//   租約到期：60／30／7 天前推播給店長與有「租約管理」權限的人
//   房租逾期：過繳租日 1／5／10 天還沒登記收款 → 推播；店長在設定開啟時，逾期第 1 天傳簡訊提醒房客
//   委託書沒簽：發出 2 天沒開、開了 3 天沒簽、連結 2 天內過期 → 提醒發送的業務
//   維修逾期：報修後沒派工（緊急 1 天、一般 3 天、不急 7 天）、預計維修日過了還沒完工 → 推播給維修負責人
// 另外：物件第一次變成「委託中」時，配對到的客戶推播給各自的業務（notifyListingMatches）。
import { prisma } from '../app';
import { config } from '../config';
import { sendUserMessage, sendAgentOrStore } from './lineService';
import { sendSms, mobileOf } from './smsService';
import { matchScore, PROPERTY_TYPE_ZH } from './domain';
import { startOfTodayTaipei, taipeiYMD, fmtTaipei, DAY_MS } from '../utils/dates';

async function once(key: string) {
  try {
    await prisma.notifyLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

/** 店長 + 有某權限的店員 */
async function staffWith(storeId: string, permission: string) {
  const staff = await prisma.user.findMany({
    where: { ownerId: storeId, active: true, permissions: { has: permission } },
    select: { id: true },
  });
  return [storeId, ...staff.map((s) => s.id)];
}

async function notifyStaff(storeId: string, permission: string, text: string) {
  let sent = 0;
  for (const id of await staffWith(storeId, permission)) if (await sendUserMessage(id, text)) sent++;
  return sent;
}

const daysBetween = (a: Date, b: Date) => Math.round((startOfTodayTaipei(a).getTime() - startOfTodayTaipei(b).getTime()) / DAY_MS);
const leaseName = (l: { room: string | null; site: { name: string } | null }) => [l.site?.name, l.room].filter(Boolean).join(' ') || '（未指定物業）';

// ── 租約到期 ──
export async function leaseExpiryJob(now = new Date()) {
  const today = startOfTodayTaipei(now);
  const leases = await prisma.lease.findMany({
    where: { status: 'ACTIVE', endDate: { gte: today, lt: new Date(today.getTime() + 61 * DAY_MS) } },
    include: { site: { select: { name: true } } },
    orderBy: { endDate: 'asc' },
  });
  const byStore = new Map<string, string[]>();
  for (const l of leases) {
    const left = daysBetween(l.endDate!, today);
    if (![60, 30, 7].includes(left)) continue;
    if (!(await once(`lease-end:${l.id}:${taipeiYMD(l.endDate!)}:${left}`))) continue;
    byStore.set(l.storeId, [...(byStore.get(l.storeId) ?? []), `・${leaseName(l)} ${l.tenantName}${l.tenantPhone ? ` ${l.tenantPhone}` : ''}：${fmtTaipei(l.endDate!, false)} 到期（剩 ${left} 天）`]);
  }
  let sent = 0;
  for (const [storeId, lines] of byStore) {
    sent += await notifyStaff(storeId, 'leases', `📅 租約即將到期 ${lines.length} 筆\n\n${lines.join('\n')}\n\n請聯絡房客確認是否續租，續約可在租約頁一鍵完成。\n${config.appUrl}/leases`);
  }
  return { leaseExpiry: sent };
}

// ── 房租逾期 ──
export async function rentOverdueJob(now = new Date()) {
  const today = startOfTodayTaipei(now);
  const ymd = taipeiYMD(today);
  const month = ymd.slice(0, 7);
  const dom = Number(ymd.slice(8, 10));
  const leases = await prisma.lease.findMany({
    where: { status: 'ACTIVE', payCycle: 'MONTHLY', OR: [{ startDate: null }, { startDate: { lt: today } }] },
    include: { site: { select: { name: true } }, payments: { where: { month }, select: { id: true } } },
  });
  const stores = new Map<string, { storeName: string | null; name: string; smsRentRemind: boolean; phone: string | null } | null>();
  const byStore = new Map<string, string[]>();
  let sms = 0;
  for (const l of leases) {
    if (l.payments.length) continue;
    if (l.endDate && l.endDate < today) continue; // 已過租期的交給租約到期處理
    const payDay = l.payDay ?? 5; // 與租約頁「本月未收」相同規則
    const late = dom - payDay;
    if (![1, 5, 10].includes(late)) continue;
    if (!(await once(`rent-late:${l.id}:${month}:${late}`))) continue;
    byStore.set(l.storeId, [...(byStore.get(l.storeId) ?? []), `・${leaseName(l)} ${l.tenantName}${l.tenantPhone ? ` ${l.tenantPhone}` : ''}：${l.rent ? `${l.rent.toLocaleString()} 元，` : ''}每月 ${payDay} 號繳，已逾期 ${late} 天`]);
    // 逾期第 1 天：店長有開啟才傳簡訊給房客
    if (late === 1 && mobileOf(l.tenantPhone)) {
      if (!stores.has(l.storeId)) stores.set(l.storeId, await prisma.user.findUnique({ where: { id: l.storeId }, select: { storeName: true, name: true, smsRentRemind: true, phone: true } }));
      const st = stores.get(l.storeId);
      if (st?.smsRentRemind && (await once(`rent-sms:${l.id}:${month}`))) {
        const r = await sendSms({
          storeId: l.storeId, phone: l.tenantPhone!, kind: 'RENT_REMIND',
          body: `【${st.storeName || st.name}】${l.tenantName} 您好，${Number(month.slice(5))} 月租金${l.rent ? ` ${l.rent.toLocaleString()} 元` : ''}繳款日為 ${payDay} 號，目前尚未收到款項。如已繳納請忽略本訊息，謝謝！${st.phone ? `洽詢：${st.phone}` : ''}`,
        });
        if (r.ok) sms++;
      }
    }
  }
  let sent = 0;
  for (const [storeId, lines] of byStore) {
    sent += await notifyStaff(storeId, 'leases', `💰 房租尚未收到 ${lines.length} 筆（${month}）\n\n${lines.join('\n')}\n\n收到後請在租約頁登記，就不會再提醒。\n${config.appUrl}/leases`);
  }
  return { rentOverdue: sent, rentSms: sms };
}

// ── 委託書沒簽 ──
export async function mandateSignJob(now = new Date()) {
  const signs = await prisma.mandateSign.findMany({
    where: { status: 'PENDING', expiresAt: { gt: now } },
    include: { listing: { select: { code: true, title: true, agentId: true } } },
  });
  let sent = 0;
  for (const s of signs) {
    const link = `${config.appUrl}/listings/${s.listingId}`;
    const who = s.createdById ?? s.listing.agentId;
    let msg: string | null = null;
    if (s.expiresAt.getTime() - now.getTime() < 2 * DAY_MS) {
      if (await once(`mandate-expiring:${s.id}`)) msg = `⌛ 委託書簽署連結 ${fmtTaipei(s.expiresAt, false)} 就要過期，${s.ownerName} 還沒簽\n\n${s.listing.code} ${s.listing.title}\n請聯絡屋主盡快簽署，過期後要重新發送。`;
    } else if (!s.firstViewedAt && now.getTime() - s.createdAt.getTime() > 2 * DAY_MS) {
      if (await once(`mandate-unopened:${s.id}`)) msg = `📨 委託書連結發出 2 天，${s.ownerName} 還沒開啟\n\n${s.listing.code} ${s.listing.title}\n請確認屋主有收到連結（可在物件頁重新複製、用 LINE 傳送）。`;
    } else if (s.firstViewedAt && now.getTime() - s.firstViewedAt.getTime() > 3 * DAY_MS) {
      if (await once(`mandate-unsigned:${s.id}`)) msg = `✍️ ${s.ownerName} 開啟委託書已超過 3 天，還沒簽署\n\n${s.listing.code} ${s.listing.title}\n審閱期已滿，可以聯絡屋主問問有沒有疑問。`;
    }
    if (msg && (await sendAgentOrStore(who, s.storeId, `${msg}\n${link}`))) sent++;
  }
  return { mandateSign: sent };
}

// ── 維修逾期 ──
const URGENCY_DAYS: Record<string, number> = { HIGH: 1, MID: 3, LOW: 7 };
const URGENCY_ZH: Record<string, string> = { HIGH: '緊急', MID: '一般', LOW: '不急' };
export async function repairOverdueJob(now = new Date()) {
  const today = startOfTodayTaipei(now);
  const cases = await prisma.repairCase.findMany({
    where: { status: { in: ['PENDING', 'SCHEDULED', 'IN_PROGRESS'] } },
    include: { site: { select: { name: true } } },
    orderBy: { reportedAt: 'asc' },
  });
  const byStore = new Map<string, string[]>();
  for (const c of cases) {
    const where = [c.site?.name ?? c.address, c.location].filter(Boolean).join(' ');
    let line: string | null = null;
    if (c.status === 'PENDING') {
      const age = daysBetween(today, c.reportedAt);
      if (age >= (URGENCY_DAYS[c.urgency] ?? 3) && (await once(`repair-unassigned:${c.id}`))) {
        line = `・${c.caseNo}【${URGENCY_ZH[c.urgency] ?? c.urgency}】${where}：${c.description.slice(0, 30)}——報修 ${age} 天還沒派工`;
      }
    } else if (c.scheduledAt && startOfTodayTaipei(c.scheduledAt) < today) {
      if (await once(`repair-overdue:${c.id}:${taipeiYMD(c.scheduledAt)}`)) {
        line = `・${c.caseNo} ${where}：${c.description.slice(0, 30)}——預計 ${fmtTaipei(c.scheduledAt, false)} 維修，還沒完工${c.assignee ? `（${c.assignee}）` : ''}`;
      }
    }
    if (line) byStore.set(c.storeId, [...(byStore.get(c.storeId) ?? []), line]);
  }
  let sent = 0;
  for (const [storeId, lines] of byStore) {
    sent += await notifyStaff(storeId, 'repairs', `🔧 維修案件需要處理 ${lines.length} 筆\n\n${lines.slice(0, 25).join('\n')}${lines.length > 25 ? `\n…還有 ${lines.length - 25} 筆` : ''}\n\n${config.appUrl}/repairs`);
  }
  return { repairOverdue: sent };
}

export async function automationJobs(now = new Date()) {
  const out = {};
  for (const job of [leaseExpiryJob, rentOverdueJob, mandateSignJob, repairOverdueJob]) {
    try {
      Object.assign(out, await job(now));
    } catch (e) {
      console.error(`[automation] ${job.name}`, e);
    }
  }
  return out;
}

// ── 新物件配對推播 ──
/** 物件第一次變成「委託中」：配對 60 分以上的客戶，依負責業務各推一則（同物件只推一次） */
export async function notifyListingMatches(listingId: string) {
  const l = await prisma.listing.findUnique({ where: { id: listingId } });
  if (!l || l.status !== 'ACTIVE') return 0;
  const clients = await prisma.client.findMany({ where: { storeId: l.storeId, status: 'ACTIVE', dealType: l.dealType, agentId: { not: null } } });
  const byAgent = new Map<string, { name: string; phone: string; grade: string; score: number }[]>();
  for (const c of clients) {
    const m = matchScore(l, c);
    if (!m || m.score < 60) continue;
    byAgent.set(c.agentId!, [...(byAgent.get(c.agentId!) ?? []), { name: c.name, phone: c.phone, grade: c.grade, score: m.score }]);
  }
  if (!byAgent.size || !(await once(`match-new:${l.id}`))) return 0;
  const price = l.price == null ? '價格另議' : l.dealType === 'SALE' ? `${Number(l.price).toLocaleString()} 萬` : `${Number(l.price).toLocaleString()} 元/月`;
  let sent = 0;
  for (const [agentId, list] of byAgent) {
    list.sort((a, b) => b.score - a.score);
    const lines = list.slice(0, 10).map((c) => `・${c.name}（${c.grade}）${c.phone}　符合度 ${c.score}`);
    const ok = await sendUserMessage(agentId,
      `✨ 新物件配對到你的 ${list.length} 位客戶\n\n${l.code} ${l.title}\n${l.district}・${PROPERTY_TYPE_ZH[l.propertyType] ?? ''}・${price}${l.buildingPing ? `・${Number(l.buildingPing)} 坪` : ''}\n\n${lines.join('\n')}${list.length > 10 ? `\n…還有 ${list.length - 10} 位` : ''}\n\n趕快約帶看！\n${config.appUrl}/listings/${l.id}`);
    if (ok) sent++;
  }
  return sent;
}
