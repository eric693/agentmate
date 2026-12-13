// 帶看簡訊：預約確認、前一天提醒（店長在「設定」開啟才會自動發）
import { prisma } from '../app';
import { sendSms } from './smsService';
import { fmtTaipei } from '../utils/dates';

type S = {
  id: string; storeId: string; scheduledAt: Date; agentId: string | null;
  listing: { title: string; city?: string; district: string; addressPublic?: string | null };
  client: { name: string; phone: string };
};

async function compose(s: S, kind: 'confirm' | 'remind') {
  const [store, agent] = await Promise.all([
    prisma.user.findUnique({ where: { id: s.storeId }, select: { storeName: true, name: true, phone: true } }),
    s.agentId ? prisma.user.findUnique({ where: { id: s.agentId }, select: { name: true, phone: true } }) : null,
  ]);
  const sign = store?.storeName || store?.name || '';
  const place = `${s.listing.city ?? ''}${s.listing.district}${s.listing.addressPublic ? ` ${s.listing.addressPublic}` : ''}`;
  const who = agent ? `${agent.name}${agent.phone ? ` ${agent.phone}` : ''}` : (store?.phone ?? '');
  const head = sign ? `【${sign}】` : '';
  return kind === 'confirm'
    ? `${head}${s.client.name}您好，已為您預約 ${fmtTaipei(s.scheduledAt)} 看屋：${s.listing.title}（${place}）。如需改期請聯絡 ${who}，謝謝！`
    : `${head}${s.client.name}您好，提醒您明天 ${fmtTaipei(s.scheduledAt)} 約看屋：${s.listing.title}（${place}）。如需改期請聯絡 ${who}，謝謝！`;
}

export async function smsShowingConfirm(s: S) {
  const store = await prisma.user.findUnique({ where: { id: s.storeId }, select: { smsShowingConfirm: true } });
  if (!store?.smsShowingConfirm || s.scheduledAt.getTime() < Date.now()) return null;
  return sendSms({ storeId: s.storeId, phone: s.client.phone, body: await compose(s, 'confirm'), kind: 'SHOWING_CONFIRM' });
}

export async function smsShowingRemind(s: S) {
  return sendSms({ storeId: s.storeId, phone: s.client.phone, body: await compose(s, 'remind'), kind: 'SHOWING_REMIND' });
}
