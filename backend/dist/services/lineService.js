"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.lineEnabled = lineEnabled;
exports.sendUserMessage = sendUserMessage;
exports.sendAgentOrStore = sendAgentOrStore;
exports.handleWebhookEvent = handleWebhookEvent;
const line = __importStar(require("@line/bot-sdk"));
const app_1 = require("../app");
let client = null;
function getClient() {
    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!token || token.startsWith('your_'))
        return null;
    if (!client)
        client = new line.messagingApi.MessagingApiClient({ channelAccessToken: token });
    return client;
}
function lineEnabled() {
    return Boolean(getClient());
}
/** 推播給某位使用者（店長或業務）；沒綁 LINE 或沒設定 LINE 時回 false */
async function sendUserMessage(userId, text) {
    const cl = getClient();
    if (!cl)
        return false;
    const binding = await app_1.prisma.lineBinding.findUnique({ where: { userId } });
    // pending_ 為產生綁定碼時的佔位值，尚未完成 LINE 綁定
    if (!binding?.lineUserId || binding.lineUserId.startsWith('pending_'))
        return false;
    try {
        await cl.pushMessage({ to: binding.lineUserId, messages: [{ type: 'text', text: text.slice(0, 4900) }] });
        return true;
    }
    catch (err) {
        console.error('LINE push error:', err);
        return false;
    }
}
/** 推播給負責業務；業務沒綁就退給店長 */
async function sendAgentOrStore(agentId, storeId, text) {
    if (agentId && (await sendUserMessage(agentId, text)))
        return true;
    if (agentId === storeId)
        return false;
    return sendUserMessage(storeId, text);
}
async function handleWebhookEvent(event) {
    const cl = getClient();
    if (!cl || event.type !== 'message' || event.message.type !== 'text')
        return;
    const lineUserId = event.source.userId;
    if (!lineUserId)
        return;
    const text = event.message.text.trim().toUpperCase();
    const binding = await app_1.prisma.lineBinding.findFirst({
        where: { bindingCode: text, bindingCodeExpiry: { gt: new Date() } },
        include: { user: true },
    });
    if (binding) {
        // 同一個 LINE 帳號只能綁一個系統帳號：先解除舊的
        await app_1.prisma.lineBinding.deleteMany({ where: { lineUserId, id: { not: binding.id } } });
        await app_1.prisma.lineBinding.update({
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
