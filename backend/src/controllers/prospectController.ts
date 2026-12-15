// 開發紀錄：還沒簽委託的潛在屋主／物件。簽約後一鍵轉成物件（含屋主資料）。
import crypto from 'crypto';
import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';
import { findSamePhone, nextListingCode } from '../services/domain';
import { parseTwAddress } from '../services/twAddress';
import { audit, diff } from '../services/audit';
import { startOfTodayTaipei, DAY_MS } from '../utils/dates';
import { download591Photos } from '../services/import591';

const STATUSES = ['NEW', 'CONTACTING', 'VISITED', 'SIGNED', 'LOST'];
const PROPERTY_TYPES = ['APARTMENT', 'MANSION', 'BUILDING', 'TOWNHOUSE', 'SUITE', 'STORE', 'OFFICE', 'FACTORY', 'LAND', 'PARKING'];
const str = (v: unknown) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dec = (v: unknown) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const dt = (v: unknown) => (v === undefined ? undefined : v ? new Date(String(v)) : null);
const url = (v: unknown) => (v === undefined ? undefined : /^https?:\/\/\S+$/i.test(String(v ?? '').trim()) ? String(v).trim().slice(0, 500) : null);

/** 匯入時讀到的 591 資料（只留轉物件會用到的欄位） */
const SOURCE_KEYS = ['title', 'propertyType', 'price', 'buildingPing', 'mainPing', 'rooms', 'livingRooms', 'bathrooms', 'floor', 'totalFloors',
  'builtYear', 'managementFee', 'parking', 'features', 'description', 'photos', 'posterRole'] as const;
function sourceData(v: unknown) {
  if (v === undefined) return undefined;
  if (!v || typeof v !== 'object') return Prisma.DbNull;
  const src = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of SOURCE_KEYS) if (src[k] !== undefined && src[k] !== null) out[k] = src[k];
  if (Array.isArray(out.photos)) out.photos = out.photos.map(String).filter((u) => /^https:\/\/img\d*\.591\.com\.tw\//.test(u)).slice(0, 30);
  if (Array.isArray(out.features)) out.features = out.features.map(String).slice(0, 20);
  if (typeof out.description === 'string') out.description = out.description.slice(0, 3000);
  return JSON.stringify(out).length > 20000 ? Prisma.DbNull : (out as Prisma.InputJsonObject);
}

/** 業務只看自己的開發名單（有「可看全店客戶」權限或店長看全部） */
function scope(req: AuthRequest): Prisma.ProspectWhereInput {
  const all = req.role === 'ADMIN' || (req.permissions ?? []).includes('clients_all');
  return { storeId: req.userId!, ...(all ? {} : { agentId: req.authUserId! }) };
}

async function storeAgent(req: AuthRequest, id: unknown) {
  if (!id) return null;
  return prisma.user.findFirst({ where: { id: String(id), OR: [{ id: req.userId! }, { ownerId: req.userId! }] } });
}

/** 地址有填、行政區沒填 → 由地址自動判斷（地址沒寫縣市就用選的縣市） */
function fillRegion<T extends { city?: string | null; district?: string | null; address?: string | null }>(f: T): T {
  if (!f.address || f.district) return f;
  const r = parseTwAddress(f.address);
  const r2 = r.city ? r : parseTwAddress(`${f.city ?? ''}${f.address}`);
  return { ...f, city: r2.city ?? f.city, district: r2.district ?? f.district };
}

/** 防呆：開發電話不能重複（同店的開發名單、屋主都算）。回傳錯誤訊息；沒重複回 null */
async function duplicatePhone(req: AuthRequest, phone: string | null | undefined, exceptId?: string) {
  if (!phone) return null;
  const [prospects, owners] = await Promise.all([
    prisma.prospect.findMany({ where: { storeId: req.userId!, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true, ownerName: true, phone: true, status: true, agent: { select: { name: true } } } }),
    prisma.owner.findMany({ where: { storeId: req.userId! }, select: { id: true, name: true, phone: true, phone2: true } }),
  ]);
  const p = findSamePhone(prospects, phone);
  if (p) return { error: `電話 ${phone} 已經在開發名單裡：「${p.ownerName}」（負責：${p.agent?.name ?? '未指派'}）`, duplicateId: p.id, kind: 'prospect' };
  const o = findSamePhone(owners, phone, ['phone', 'phone2']);
  if (o) return { error: `電話 ${phone} 已經是屋主「${o.name}」`, duplicateId: o.id, kind: 'owner' };
  return null;
}

function fields(b: any) {
  return {
    ownerName: b.ownerName === undefined ? undefined : String(b.ownerName).trim(),
    phone: str(b.phone),
    dealType: b.dealType === 'SALE' || b.dealType === 'RENT' ? b.dealType : undefined,
    propertyType: b.propertyType === undefined ? undefined : PROPERTY_TYPES.includes(b.propertyType) ? b.propertyType : null,
    city: str(b.city), district: str(b.district), address: str(b.address), community: str(b.community),
    expectedPrice: dec(b.expectedPrice),
    source: str(b.source),
    status: STATUSES.includes(b.status) ? b.status : undefined,
    nextAt: dt(b.nextAt),
    note: str(b.note),
    sourceUrl: url(b.sourceUrl),
    sourceData: sourceData(b.sourceData),
  };
}

const include = {
  agent: { select: { id: true, name: true } },
  listing: { select: { id: true, code: true, title: true, status: true } },
  _count: { select: { logs: true } },
};

export async function listProspects(req: AuthRequest, res: Response) {
  const q = req.query;
  const where: Prisma.ProspectWhereInput = { ...scope(req) };
  if (q.status === 'open') where.status = { in: ['NEW', 'CONTACTING', 'VISITED'] };
  else if (q.status && STATUSES.includes(String(q.status))) where.status = String(q.status) as any;
  if (q.source) where.source = String(q.source);
  if (q.dealType === 'SALE' || q.dealType === 'RENT') where.dealType = q.dealType;
  if (q.district) where.district = String(q.district);
  if (q.agentId) where.agentId = q.agentId === 'me' ? req.authUserId! : String(q.agentId);
  if (q.due === '1') where.nextAt = { lt: new Date(startOfTodayTaipei().getTime() + DAY_MS) };
  if (q.q) {
    const s = String(q.q);
    where.OR = [
      { ownerName: { contains: s } }, { phone: { contains: s } }, { address: { contains: s } },
      { community: { contains: s } }, { note: { contains: s } },
    ];
  }
  res.json(await prisma.prospect.findMany({ where, include, orderBy: [{ nextAt: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }], take: 500 }));
}

export async function getProspect(req: AuthRequest, res: Response) {
  const p = await prisma.prospect.findFirst({
    where: { id: req.params.id, ...scope(req) },
    include: { ...include, logs: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'desc' } } },
  });
  if (!p) {
    res.status(404).json({ error: '找不到開發紀錄' });
    return;
  }
  res.json(p);
}

export async function createProspect(req: AuthRequest, res: Response) {
  const f = fillRegion(fields(req.body));
  if (!f.ownerName) {
    res.status(400).json({ error: '請填寫屋主姓名（不知道全名可填「王先生」）' });
    return;
  }
  const dup = req.body.allowDuplicate ? null : await duplicatePhone(req, f.phone);
  if (dup) {
    res.status(409).json(dup);
    return;
  }
  const agent = (await storeAgent(req, req.body.agentId)) ?? { id: req.authUserId! };
  const p = await prisma.prospect.create({
    data: { ...(f as any), ownerName: f.ownerName, storeId: req.userId!, agentId: agent.id, status: f.status ?? 'NEW' },
    include,
  });
  await audit(req, 'create', 'prospect', p.id, p.ownerName);
  res.status(201).json(p);
}

export async function updateProspect(req: AuthRequest, res: Response) {
  const cur = await prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
  if (!cur) {
    res.status(404).json({ error: '找不到開發紀錄' });
    return;
  }
  const f = fillRegion(fields(req.body));
  if (f.ownerName === '') {
    res.status(400).json({ error: '請填寫屋主姓名' });
    return;
  }
  const dup = req.body.allowDuplicate || !f.phone || f.phone === cur.phone ? null : await duplicatePhone(req, f.phone, cur.id);
  if (dup) {
    res.status(409).json(dup);
    return;
  }
  const agent = req.body.agentId ? await storeAgent(req, req.body.agentId) : undefined;
  if (agent === null) {
    res.status(400).json({ error: '找不到這位業務' });
    return;
  }
  const updated = await prisma.prospect.update({ where: { id: cur.id }, data: { ...(f as any), agentId: agent?.id }, include });
  await audit(req, 'update', 'prospect', cur.id, cur.ownerName, diff(cur, updated, ['ownerName', 'phone', 'address', 'expectedPrice', 'status', 'source', 'agentId', 'nextAt', 'note']));
  res.json(updated);
}

export async function deleteProspect(req: AuthRequest, res: Response) {
  const cur = await prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
  if (!cur) {
    res.status(404).json({ error: '找不到開發紀錄' });
    return;
  }
  await prisma.prospect.delete({ where: { id: cur.id } });
  await audit(req, 'delete', 'prospect', cur.id, cur.ownerName, { 狀態: [cur.status, null] });
  res.json({ ok: true });
}

// ── 追蹤紀錄 ──
export async function addProspectLog(req: AuthRequest, res: Response) {
  const cur = await prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
  if (!cur) {
    res.status(404).json({ error: '找不到開發紀錄' });
    return;
  }
  const content = String(req.body.content ?? '').trim();
  if (!content) {
    res.status(400).json({ error: '請填寫內容' });
    return;
  }
  const nextAt = req.body.nextAt ? new Date(req.body.nextAt) : null;
  const status = STATUSES.includes(req.body.status) && req.body.status !== 'SIGNED' ? req.body.status : cur.status === 'NEW' ? 'CONTACTING' : undefined;
  const [log] = await prisma.$transaction([
    prisma.prospectLog.create({ data: { prospectId: cur.id, userId: req.authUserId!, method: str(req.body.method), content, nextAt } }),
    prisma.prospect.update({ where: { id: cur.id }, data: { lastContactAt: new Date(), nextAt, status } }),
  ]);
  res.status(201).json(log);
}

async function findLog(req: AuthRequest) {
  const cur = await prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
  if (!cur) return null;
  const log = await prisma.prospectLog.findFirst({ where: { id: req.params.lid, prospectId: cur.id } });
  if (!log || (req.role !== 'ADMIN' && log.userId !== req.authUserId)) return null;
  return log;
}

export async function updateProspectLog(req: AuthRequest, res: Response) {
  const log = await findLog(req);
  if (!log) {
    res.status(404).json({ error: '找不到紀錄（只能修改自己寫的）' });
    return;
  }
  const content = req.body.content === undefined ? undefined : String(req.body.content).trim();
  if (content === '') {
    res.status(400).json({ error: '請填寫內容' });
    return;
  }
  res.json(await prisma.prospectLog.update({
    where: { id: log.id },
    data: { content, method: req.body.method === undefined ? undefined : str(req.body.method), nextAt: dt(req.body.nextAt) },
  }));
}

export async function deleteProspectLog(req: AuthRequest, res: Response) {
  const log = await findLog(req);
  if (!log) {
    res.status(404).json({ error: '找不到紀錄（只能刪除自己寫的）' });
    return;
  }
  await prisma.prospectLog.delete({ where: { id: log.id } });
  res.json({ ok: true });
}

/** 簽到委託：建立（或沿用同電話的）屋主 + 物件（開發中），開發紀錄標為已簽 */
export async function convertProspect(req: AuthRequest, res: Response) {
  const p = await prisma.prospect.findFirst({ where: { id: req.params.id, ...scope(req) } });
  if (!p) {
    res.status(404).json({ error: '找不到開發紀錄' });
    return;
  }
  if (p.listingId) {
    res.status(409).json({ error: '這筆已經轉成物件了', listingId: p.listingId });
    return;
  }
  if (!p.city || !p.district || !p.address) {
    res.status(400).json({ error: '轉成物件前，請先補上縣市、行政區與地址' });
    return;
  }
  // 從 591 匯入的開發：帶入規格、介紹、照片（照片下載失敗不影響轉物件）
  const s = (p.sourceData ?? {}) as Record<string, any>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const photos = Array.isArray(s.photos) && s.photos.length ? await download591Photos(s.photos).catch(() => []) : [];
  const owner = (p.phone && (await prisma.owner.findFirst({ where: { storeId: req.userId!, phone: p.phone } })))
    || (await prisma.owner.create({ data: { storeId: req.userId!, name: p.ownerName, phone: p.phone ?? '', address: p.address, note: '由開發紀錄轉入' } }));
  for (let i = 0; i < 3; i++) {
    try {
      const listing = await prisma.$transaction(async (tx) => {
        const l = await tx.listing.create({
          data: {
            storeId: req.userId!, code: await nextListingCode(req.userId!, p.dealType), dealType: p.dealType,
            propertyType: p.propertyType ?? 'BUILDING', status: 'DEVELOPING',
            title: (typeof s.title === 'string' && s.title.slice(0, 40)) || p.community || `${p.district}${p.address!.replace(/\s/g, '').replace(/^.{2,3}[市縣]/, '').replace(/^.{1,4}?[區鄉鎮市]/, '').replace(/\d.*$/, '')}`,
            city: p.city!, district: p.district!, address: p.address!, community: p.community,
            price: p.expectedPrice, ownerId: owner.id, agentId: p.agentId ?? req.authUserId!,
            publicToken: crypto.randomBytes(12).toString('base64url'), published: false,
            description: (typeof s.description === 'string' && s.description) || p.note,
            sourceUrl: p.sourceUrl, photos,
            buildingPing: n(s.buildingPing), mainPing: n(s.mainPing), rooms: n(s.rooms), livingRooms: n(s.livingRooms), bathrooms: n(s.bathrooms),
            floor: typeof s.floor === 'string' ? s.floor : null, totalFloors: n(s.totalFloors), builtYear: n(s.builtYear),
            managementFee: n(s.managementFee), parking: typeof s.parking === 'string' ? s.parking : null,
            features: Array.isArray(s.features) ? s.features.map(String) : [],
          },
        });
        await tx.prospect.update({ where: { id: p.id }, data: { status: 'SIGNED', listingId: l.id } });
        return l;
      });
      await audit(req, 'create', 'listing', listing.id, `${listing.code} ${listing.title}`, { 來源: [null, `開發紀錄：${p.ownerName}`] });
      res.status(201).json({ listingId: listing.id, code: listing.code, ownerId: owner.id });
      return;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && i < 2) continue;
      throw e;
    }
  }
}
