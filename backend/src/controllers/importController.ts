// 貼 591 網址 → 回傳讀到的物件資料（不直接建檔，由業務在表單確認後儲存）
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';
import { fetch591, download591Photos, parse591Url, Import591Error } from '../services/import591';

// 每人每分鐘最多讀 10 次：只給業務一次貼一個網址用，不做大量抓取
const WINDOW_MS = 60_000;
const LIMIT = 10;
const hits = new Map<string, number[]>();

function throttled(userId: string) {
  const now = Date.now();
  const list = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= LIMIT) return true;
  list.push(now);
  hits.set(userId, list);
  return false;
}

/** 同店已經用這個 591 網址建過的開發／物件 */
async function existing(storeId: string, url: string) {
  const [prospects, listings] = await Promise.all([
    prisma.prospect.findMany({ where: { storeId, sourceUrl: url }, select: { id: true, ownerName: true, agent: { select: { name: true } } } }),
    prisma.listing.findMany({ where: { storeId, sourceUrl: url }, select: { id: true, code: true, title: true } }),
  ]);
  return [
    ...prospects.map((p) => ({ kind: 'prospect' as const, id: p.id, label: `開發「${p.ownerName}」（${p.agent?.name ?? '未指派'}）` })),
    ...listings.map((l) => ({ kind: 'listing' as const, id: l.id, label: `物件 ${l.code} ${l.title}` })),
  ];
}

export async function import591(req: AuthRequest, res: Response) {
  const url = String(req.body?.url ?? '').trim();
  if (!parse591Url(url)) {
    res.status(400).json({ error: '看不懂這個網址：請貼 591 租屋或中古屋的物件頁網址（例：https://rent.591.com.tw/12345678）' });
    return;
  }
  if (throttled(req.authUserId!)) {
    res.status(429).json({ error: '讀取太頻繁，請一分鐘後再試' });
    return;
  }
  try {
    const data = await fetch591(url);
    const photos = req.body?.photos ? await download591Photos(data.photos) : undefined;
    res.json({ ...data, localPhotos: photos, existing: await existing(req.userId!, data.sourceUrl) });
  } catch (e) {
    if (e instanceof Import591Error) {
      res.status(422).json({ error: e.message });
      return;
    }
    console.warn('[591] fetch failed', url, e);
    res.status(502).json({ error: '連不上 591，讀不到資料，請稍後再試或手動填寫' });
  }
}
