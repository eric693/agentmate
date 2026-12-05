"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.webhook = webhook;
exports.getMyBinding = getMyBinding;
exports.generateMyBindingCode = generateMyBindingCode;
exports.unbindMe = unbindMe;
const crypto_1 = __importDefault(require("crypto"));
const app_1 = require("../app");
const lineService_1 = require("../services/lineService");
async function webhook(req, res) {
    const secret = process.env.LINE_CHANNEL_SECRET ?? '';
    if (!secret || secret.startsWith('your_')) {
        res.status(503).json({ error: 'LINE not configured' });
        return;
    }
    const signature = String(req.headers['x-line-signature'] ?? '');
    const hash = crypto_1.default.createHmac('sha256', secret).update(JSON.stringify(req.body)).digest('base64');
    if (!signature || hash !== signature) {
        res.status(401).json({ error: 'Invalid signature' });
        return;
    }
    const events = req.body.events ?? [];
    await Promise.all(events.map((e) => (0, lineService_1.handleWebhookEvent)(e).catch((err) => console.error('LINE event error:', err))));
    res.json({ ok: true });
}
// 每個帳號（店長、業務）各自綁定自己的 LINE
async function getMyBinding(req, res) {
    const b = await app_1.prisma.lineBinding.findUnique({
        where: { userId: req.authUserId },
        select: { lineUserId: true, boundAt: true, bindingCode: true, bindingCodeExpiry: true },
    });
    res.json({
        enabled: (0, lineService_1.lineEnabled)(),
        bound: Boolean(b?.lineUserId && !b.lineUserId.startsWith('pending_')),
        boundAt: b?.boundAt ?? null,
    });
}
async function generateMyBindingCode(req, res) {
    const code = crypto_1.default.randomBytes(4).toString('hex').toUpperCase();
    const expiry = new Date(Date.now() + 30 * 60 * 1000);
    await app_1.prisma.lineBinding.upsert({
        where: { userId: req.authUserId },
        create: { userId: req.authUserId, lineUserId: `pending_${req.authUserId}`, bindingCode: code, bindingCodeExpiry: expiry },
        update: { bindingCode: code, bindingCodeExpiry: expiry },
    });
    res.json({ code, expiry });
}
async function unbindMe(req, res) {
    await app_1.prisma.lineBinding.deleteMany({ where: { userId: req.authUserId } });
    res.json({ ok: true });
}
