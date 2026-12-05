import * as line from '@line/bot-sdk';
import { prisma } from '../app';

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

export async function handleWebhookEvent(event: line.WebhookEvent): Promise<void> {
  const cl = getClient();
  if (!cl || event.type !== 'message' || event.message.type !== 'text') return;
  const lineUserId = event.source.userId;
  if (!lineUserId) return;
  const text = event.message.text.trim().toUpperCase();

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

  await cl.replyMessage({
    replyToken: event.replyToken,
    messages: [{ type: 'text', text: '您好！請在 AgentMate「設定 → LINE 通知」取得綁定碼，傳到這裡完成綁定。' }],
  });
}
