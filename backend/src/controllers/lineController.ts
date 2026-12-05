import { Request, Response } from 'express';
import * as line from '@line/bot-sdk';
import crypto from 'crypto';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';
import { handleWebhookEvent, lineEnabled } from '../services/lineService';

export async function webhook(req: Request, res: Response) {
  const secret = process.env.LINE_CHANNEL_SECRET ?? '';
  if (!secret || secret.startsWith('your_')) {
    res.status(503).json({ error: 'LINE not configured' });
    return;
  }
  const signature = String(req.headers['x-line-signature'] ?? '');
  const hash = crypto.createHmac('sha256', secret).update(JSON.stringify(req.body)).digest('base64');
  if (!signature || hash !== signature) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }
  const events: line.WebhookEvent[] = req.body.events ?? [];
  await Promise.all(events.map((e) => handleWebhookEvent(e).catch((err) => console.error('LINE event error:', err))));
  res.json({ ok: true });
}

// 每個帳號（店長、業務）各自綁定自己的 LINE
export async function getMyBinding(req: AuthRequest, res: Response) {
  const b = await prisma.lineBinding.findUnique({
    where: { userId: req.authUserId! },
    select: { lineUserId: true, boundAt: true, bindingCode: true, bindingCodeExpiry: true },
  });
  res.json({
    enabled: lineEnabled(),
    bound: Boolean(b?.lineUserId && !b.lineUserId.startsWith('pending_')),
    boundAt: b?.boundAt ?? null,
  });
}

export async function generateMyBindingCode(req: AuthRequest, res: Response) {
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const expiry = new Date(Date.now() + 30 * 60 * 1000);
  await prisma.lineBinding.upsert({
    where: { userId: req.authUserId! },
    create: { userId: req.authUserId!, lineUserId: `pending_${req.authUserId}`, bindingCode: code, bindingCodeExpiry: expiry },
    update: { bindingCode: code, bindingCodeExpiry: expiry },
  });
  res.json({ code, expiry });
}

export async function unbindMe(req: AuthRequest, res: Response) {
  await prisma.lineBinding.deleteMany({ where: { userId: req.authUserId! } });
  res.json({ ok: true });
}
