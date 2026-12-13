import * as line from '@line/bot-sdk';
import { prisma } from '../app';
import { taipeiYMD } from '../utils/dates';

let client: line.messagingApi.MessagingApiClient | null = null;

function getClient() {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || token.startsWith('your_')) return null;
  if (!client) client = new line.messagingApi.MessagingApiClient({ channelAccessToken: token });
  return client;
}

export function lineEnabled() {
  return Boolean(getClient());
}

/** 推播給某位使用者（店長或業務）；沒綁 LINE 或沒設定 LINE 時回 false */
export async function sendUserMessage(userId: string, text: string): Promise<boolean> {
  const cl = getClient();
  if (!cl) return false;
  const binding = await prisma.lineBinding.findUnique({ where: { userId } });
  // pending_ 為產生綁定碼時的佔位值，尚未完成 LINE 綁定
  if (!binding?.lineUserId || binding.lineUserId.startsWith('pending_')) return false;
  try {
    await cl.pushMessage({ to: binding.lineUserId, messages: [{ type: 'text', text: text.slice(0, 4900) }] });
    return true;
  } catch (err) {
    console.error('LINE push error:', err);
    return false;
  }
}

/** 推播給負責業務；業務沒綁就退給店長 */
export async function sendAgentOrStore(agentId: string | null | undefined, storeId: string, text: string) {
  if (agentId && (await sendUserMessage(agentId, text))) return true;
  if (agentId === storeId) return false;
  return sendUserMessage(storeId, text);
}

/** LINE 官方帳號屬於哪一家店：.env 的 LINE_STORE_ID，沒設就用第一個店長帳號 */
async function oaStore() {
  const id = process.env.LINE_STORE_ID;
  return prisma.user.findFirst({
    where: id ? { id } : { role: 'ADMIN', active: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true, storeName: true, name: true, phone: true, lineAutoReply: true },
  });
}

function defaultReply(store: { storeName: string | null; name: string; phone: string | null }) {
  return `您好，感謝您聯繫${store.storeName || '我們'}！\n專人會盡快回覆您${store.phone ? `，急件請來電 ${store.phone}` : ''}。\n\n想看物件可以直接傳物件編號（例如 S0001），馬上收到物件資料與照片連結。`;
}

/** 同一位客人一天只自動回覆一次，避免每句話都回 */
async function firstToday(key: string) {
  try {
    await prisma.notifyLog.create({ data: { key: `${key}:${taipeiYMD()}` } });
    return true;
  } catch {
    return false;
  }
}

/** 客人傳物件編號 → 回物件資料與分享連結 */
async function listingReply(storeId: string, text: string) {
  const code = /\b([SR]\d{4,})\b/i.exec(text)?.[1]?.toUpperCase();
  if (!code) return null;
  const l = await prisma.listing.findFirst({ where: { storeId, code } });
  if (!l || !l.published || !['ACTIVE', 'NEGOTIATING'].includes(l.status) || !l.publicToken) {
    return `查不到物件 ${code}，可能已成交或下架。專人會再跟您聯繫，謝謝！`;
  }
  const price = l.price == null ? '價格洽詢' : l.dealType === 'SALE' ? `${Number(l.price).toLocaleString()} 萬` : `${Number(l.price).toLocaleString()} 元／月`;
  const spec = [l.buildingPing ? `${Number(l.buildingPing)} 坪` : '', l.rooms != null ? `${l.rooms} 房` : '', l.floor ? `${l.floor} 樓` : ''].filter(Boolean).join('・');
  return `【${l.title}】${price}\n${l.city}${l.district}${l.addressPublic ? ` ${l.addressPublic}` : ''}${spec ? `\n${spec}` : ''}\n\n看照片與詳細資料：${process.env.APP_URL ?? ''}/l/${l.publicToken}\n\n想預約看屋請直接回覆時間，專人會跟您確認。`;
}

export async function handleWebhookEvent(event: line.WebhookEvent): Promise<void> {
  const cl = getClient();
  if (!cl) return;
  const lineUserId = event.source.userId;
  if (!lineUserId) return;

  // 加好友 → 歡迎訊息
  if (event.type === 'follow') {
    const store = await oaStore();
    if (store) await cl.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: store.lineAutoReply || defaultReply(store) }] });
    return;
  }
  if (event.type !== 'message' || event.message.type !== 'text') return;
  const raw = event.message.text.trim();
  const text = raw.toUpperCase();

  // 1. 員工傳綁定碼
  const binding = await prisma.lineBinding.findFirst({
    where: { bindingCode: text, bindingCodeExpiry: { gt: new Date() } },
    include: { user: true },
  });
  if (binding) {
    // 同一個 LINE 帳號只能綁一個系統帳號：先解除舊的
    await prisma.lineBinding.deleteMany({ where: { lineUserId, id: { not: binding.id } } });
    await prisma.lineBinding.update({
      where: { id: binding.id },
      data: { lineUserId, bindingCode: null, bindingCodeExpiry: null, boundAt: new Date() },
    });
    await cl.replyMessage({
      replyToken: event.replyToken,
      messages: [{ type: 'text', text: `✅ 綁定成功！${binding.user.name} 您好，委託到期、帶看與客戶追蹤提醒都會傳到這裡。` }],
    });
    return;
  }

  // 2. 已綁定的員工
  const staff = await prisma.lineBinding.findUnique({ where: { lineUserId }, include: { user: { select: { name: true } } } });
  if (staff) {
    await cl.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: `${staff.user.name} 您好，這個帳號已綁定 AgentMate，提醒會自動傳到這裡。` }] });
    return;
  }

  // 3. 客人：物件編號查詢、自動回覆，並把訊息轉給店長
  const store = await oaStore();
  if (!store) return;
  const reply = (await listingReply(store.id, raw)) ?? ((await firstToday(`oa-reply:${lineUserId}`)) ? store.lineAutoReply || defaultReply(store) : null);
  if (reply) await cl.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: reply.slice(0, 4900) }] });
  const name = await cl.getProfile(lineUserId).then((p) => p.displayName).catch(() => '（未知）');
  await sendUserMessage(store.id, `💬 LINE 官方帳號有新訊息\n\n${name}：${raw.slice(0, 1000)}\n\n請到 LINE 官方帳號後台（OA Manager）回覆客人。`);
}
