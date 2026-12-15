import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';
import { canSeeAllClients, findSamePhone, matchScore } from '../services/domain';
import { audit, diff } from '../services/audit';
import { TW_DISTRICTS, idNoProblem, parseTwAddress } from '../services/twAddress';
import { startOfTodayTaipei, DAY_MS } from '../utils/dates';

const str = (v: unknown) => (v === undefined ? undefined : String(v ?? '').trim() || null);
const dec = (v: unknown) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const int = (v: unknown) => (v === undefined ? undefined : v === null || v === '' ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const strArr = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim()).filter(Boolean))].slice(0, 30) : undefined);
const idNo = (v: unknown) => (v === undefined ? undefined : String(v ?? '').replace(/\s/g, '').toUpperCase() || null);
const PROPERTY_TYPES = ['APARTMENT', 'MANSION', 'BUILDING', 'TOWNHOUSE', 'SUITE', 'STORE', 'OFFICE', 'FACTORY', 'LAND', 'PARKING'];

/** 地址有改 → 重新判斷縣市、行政區（判斷不出來就清空，避免留著舊的） */
function regionOf(address: string | null | undefined) {
  if (address === undefined) return {};
  const r = parseTwAddress(address);
  return { city: r.city, district: r.district };
}

/** 身分證欄位檢查，回傳第一個錯誤 */
function idErrors(pairs: [string, string | null | undefined][]) {
  for (const [label, v] of pairs) {
    const p = idNoProblem(v);
    if (p) return `${label}：${p}`;
  }
  return null;
}

// ══ 屋主 ═════════════════════════════════════════════════════
export async function listOwners(req: AuthRequest, res: Response) {
  const s = req.query.q ? String(req.query.q) : '';
  const where: Prisma.OwnerWhereInput = {
    storeId: req.userId!,
    ...(s ? { OR: [
      { name: { contains: s } }, { phone: { contains: s } }, { phone2: { contains: s } }, { note: { contains: s } },
      { address: { contains: s } }, { idNo: { contains: s.toUpperCase() } },
      { listings: { some: { OR: [{ code: { contains: s, mode: 'insensitive' } }, { title: { contains: s, mode: 'insensitive' } }] } } },
    ] } : {}),
    ...(req.query.has === 'active' ? { listings: { some: { status: { in: ['DEVELOPING', 'ACTIVE', 'NEGOTIATING'] } } } } : {}),
    ...(req.query.has === 'none' ? { listings: { none: { status: { in: ['DEVELOPING', 'ACTIVE', 'NEGOTIATING'] } } } } : {}),
  };
  if (req.query.city) where.city = String(req.query.city);
  if (req.query.district) where.district = String(req.query.district);
  const [owners, clients] = await Promise.all([
    prisma.owner.findMany({
      where,
      include: { listings: { select: { id: true, code: true, title: true, status: true, dealType: true, mandateEnd: true, city: true, district: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.client.findMany({ where: { storeId: req.userId! }, select: { id: true, phone: true, dealType: true, status: true, agentId: true } }),
  ]);
  // 同時也是買方／租方（同電話的客戶）
  const all = canSeeAllClients(req.role, req.permissions);
  res.json(owners.map((o) => {
    const c = findSamePhone(clients, o.phone) ?? (o.phone2 ? findSamePhone(clients, o.phone2) : undefined);
    return { ...o, asClient: c ? { id: c.id, dealType: c.dealType, status: c.status, mine: all || c.agentId === req.authUserId } : null };
  }));
}

function ownerFields(b: any) {
  const address = str(b.address);
  return {
    name: b.name === undefined ? undefined : String(b.name).trim(),
    phone: b.phone === undefined ? undefined : String(b.phone).trim(),
    phone2: str(b.phone2),
    lineId: str(b.lineId),
    idNo: idNo(b.idNo),
    address,
    ...regionOf(address),
    note: str(b.note),
  };
}

/** 屋主同時要買／租屋：建立同電話的客戶（已經有就沿用） */
async function ensureClientForOwner(req: AuthRequest, o: { name: string; phone: string; lineId: string | null; idNo: string | null; address: string | null; city: string | null; district: string | null }, dealType: unknown) {
  if (dealType !== 'SALE' && dealType !== 'RENT') return null;
  const clients = await prisma.client.findMany({ where: { storeId: req.userId! }, select: { id: true, phone: true } });
  const hit = findSamePhone(clients, o.phone);
  if (hit) return hit.id;
  const c = await prisma.client.create({
    data: {
      storeId: req.userId!, agentId: req.authUserId!, name: o.name, phone: o.phone, lineId: o.lineId, idNo: o.idNo,
      address: o.address, city: o.city, district: o.district, dealType, source: '舊客', note: '屋主同時有買／租需求',
      nextFollowUpAt: new Date(startOfTodayTaipei().getTime() + 2 * DAY_MS + 9 * 3600000),
    },
  });
  await audit(req, 'create', 'client', c.id, c.name, { 來源: [null, '由屋主資料建立'] });
  return c.id;
}

export async function createOwner(req: AuthRequest, res: Response) {
  const f = ownerFields(req.body);
  if (!f.name || !f.phone) {
    res.status(400).json({ error: '請填寫屋主姓名與電話' });
    return;
  }
  const idErr = idErrors([['身分證字號', f.idNo]]);
  if (idErr) {
    res.status(400).json({ error: idErr });
    return;
  }
  const owners = await prisma.owner.findMany({ where: { storeId: req.userId! }, select: { id: true, name: true, phone: true, phone2: true } });
  const dup = findSamePhone(owners, f.phone, ['phone', 'phone2']);
  // 從物件表單快速新增：同電話的屋主已存在就直接沿用，不重複建立
  if (dup && req.body.reuseExisting) {
    res.json({ ...(await prisma.owner.findUnique({ where: { id: dup.id } })), reused: true });
    return;
  }
  if (dup && !req.body.allowDuplicate) {
    res.status(409).json({ error: `電話 ${f.phone} 已經是屋主「${dup.name}」`, duplicateId: dup.id });
    return;
  }
  const owner = await prisma.owner.create({ data: { ...(f as any), storeId: req.userId! } });
  await audit(req, 'create', 'owner', owner.id, owner.name);
  const clientId = await ensureClientForOwner(req, owner, req.body.alsoClient);
  res.status(201).json({ ...owner, clientId });
}

export async function updateOwner(req: AuthRequest, res: Response) {
  const cur = await prisma.owner.findFirst({ where: { id: req.params.id, storeId: req.userId! } });
  if (!cur) {
    res.status(404).json({ error: '找不到屋主' });
    return;
  }
  const f = ownerFields(req.body);
  if (f.name === '' || f.phone === '') {
    res.status(400).json({ error: '姓名與電話不能空白' });
    return;
  }
  const idErr = idErrors([['身分證字號', f.idNo]]);
  if (idErr) {
    res.status(400).json({ error: idErr });
    return;
  }
  if (f.phone && !req.body.allowDuplicate) {
    const owners = await prisma.owner.findMany({ where: { storeId: req.userId!, id: { not: cur.id } }, select: { id: true, name: true, phone: true, phone2: true } });
    const dup = findSamePhone(owners, f.phone, ['phone', 'phone2']);
    if (dup) {
      res.status(409).json({ error: `電話 ${f.phone} 已經是屋主「${dup.name}」`, duplicateId: dup.id });
      return;
    }
  }
  const owner = await prisma.owner.update({ where: { id: cur.id }, data: f as any });
  await audit(req, 'update', 'owner', cur.id, cur.name, diff(cur, owner));
  const clientId = await ensureClientForOwner(req, owner, req.body.alsoClient);
  res.json({ ...owner, clientId });
}

export async function deleteOwner(req: AuthRequest, res: Response) {
  const cur = await prisma.owner.findFirst({ where: { id: req.params.id, storeId: req.userId! } });
  if (!cur) {
    res.status(404).json({ error: '找不到屋主' });
    return;
  }
  await prisma.owner.delete({ where: { id: cur.id } }); // 物件的 ownerId 會清空
  await audit(req, 'delete', 'owner', cur.id, cur.name, { 電話: [cur.phone, null] });
  res.json({ ok: true });
}

// ══ 區域快速篩選：屋主／客戶地址自動分好的縣市、行政區（含筆數）══
// 客戶另外把「需求區域」也算進去（找想買／租某區的人）
export async function listRegions(req: AuthRequest, res: Response) {
  const rows: { city: string | null; district: string | null; cities?: string[]; districts?: string[] }[] = req.query.of === 'clients'
    ? await prisma.client.findMany({ where: clientScope(req), select: { city: true, district: true, cities: true, districts: true } })
    : await prisma.owner.findMany({ where: { storeId: req.userId! }, select: { city: true, district: true } });
  const cityCount = new Map<string, number>();
  const distCount = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const pairs = new Set<string>();
    if (r.city) pairs.add(`${r.city}|${r.district ?? ''}`);
    for (const c of r.cities ?? []) pairs.add(`${c}|`);
    for (const d of r.districts ?? []) {
      // 需求行政區只存名稱（例：中山區）→ 對回縣市：先看客戶選的縣市，沒有就看名稱是否只屬於一個縣市
      const cs = Object.entries(TW_DISTRICTS).filter(([c, list]) => list.includes(d) && (!r.cities?.length || r.cities.includes(c))).map(([c]) => c);
      if (cs.length === 1) pairs.add(`${cs[0]}|${d}`);
    }
    const cities = new Set<string>();
    for (const p of pairs) {
      const [c, d] = p.split('|');
      cities.add(c);
      if (d) {
        const m = distCount.get(c) ?? new Map<string, number>();
        m.set(d, (m.get(d) ?? 0) + 1);
        distCount.set(c, m);
      }
    }
    for (const c of cities) cityCount.set(c, (cityCount.get(c) ?? 0) + 1);
  }
  res.json([...cityCount.entries()]
    .map(([city, count]) => ({ city, count, districts: [...(distCount.get(city) ?? new Map()).entries()].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count) }))
    .sort((a, b) => b.count - a.count));
}

// ══ 客戶 ═════════════════════════════════════════════════════
/** 業務只能看自己負責的客戶（除非有「可看全店客戶」權限） */
function clientScope(req: AuthRequest): Prisma.ClientWhereInput {
  return canSeeAllClients(req.role, req.permissions) ? { storeId: req.userId! } : { storeId: req.userId!, agentId: req.authUserId! };
}

async function findClient(req: AuthRequest, id: string) {
  return prisma.client.findFirst({ where: { id, ...clientScope(req) } });
}

function clientFields(b: any) {
  const address = str(b.address);
  return {
    name: b.name === undefined ? undefined : String(b.name).trim(),
    phone: b.phone === undefined ? undefined : String(b.phone).trim(),
    lineId: str(b.lineId),
    idNo: idNo(b.idNo),
    address,
    ...regionOf(address),
    source: str(b.source),
    dealType: b.dealType === 'SALE' || b.dealType === 'RENT' ? b.dealType : undefined,
    grade: ['A', 'B', 'C'].includes(b.grade) ? b.grade : undefined,
    status: ['ACTIVE', 'CLOSED', 'LOST'].includes(b.status) ? b.status : undefined,
    cities: strArr(b.cities),
    districts: strArr(b.districts),
    propertyTypes: Array.isArray(b.propertyTypes) ? b.propertyTypes.filter((t: string) => PROPERTY_TYPES.includes(t)) : undefined,
    budgetMin: dec(b.budgetMin),
    budgetMax: dec(b.budgetMax),
    pingMin: dec(b.pingMin),
    pingMax: dec(b.pingMax),
    roomsMin: int(b.roomsMin),
    needParking: typeof b.needParking === 'boolean' ? b.needParking : undefined,
    maxAge: int(b.maxAge),
    requirement: str(b.requirement),
    guarantorName: str(b.guarantorName),
    guarantorPhone: str(b.guarantorPhone),
    guarantorIdNo: idNo(b.guarantorIdNo),
    note: str(b.note),
    nextFollowUpAt: b.nextFollowUpAt === undefined ? undefined : b.nextFollowUpAt ? new Date(b.nextFollowUpAt) : null,
  };
}

export async function listClients(req: AuthRequest, res: Response) {
  const q = req.query;
  const where: Prisma.ClientWhereInput = { ...clientScope(req) };
  const and: Prisma.ClientWhereInput[] = [];
  if (q.status && ['ACTIVE', 'CLOSED', 'LOST'].includes(String(q.status))) where.status = String(q.status) as any;
  if (q.grade && ['A', 'B', 'C'].includes(String(q.grade))) where.grade = String(q.grade) as any;
  if (q.dealType === 'SALE' || q.dealType === 'RENT') where.dealType = q.dealType;
  if (q.agentId) where.agentId = q.agentId === 'me' ? req.authUserId! : String(q.agentId);
  if (q.due === '1') where.nextFollowUpAt = { lt: new Date(startOfTodayTaipei().getTime() + DAY_MS) };
  // 區域：住在這區，或需求區域包含這區
  if (q.district && q.city) {
    const c = String(q.city), d = String(q.district);
    // 住在這區，或需求區域有這區（需求沒選縣市、或選了這個縣市）
    and.push({ OR: [{ city: c, district: d }, { districts: { has: d }, OR: [{ cities: { isEmpty: true } }, { cities: { has: c } }] }] });
  } else if (q.city) and.push({ OR: [{ city: String(q.city) }, { cities: { has: String(q.city) } }] });
  if (q.q) {
    const s = String(q.q);
    and.push({ OR: [
      { name: { contains: s } }, { phone: { contains: s } }, { requirement: { contains: s } }, { note: { contains: s } },
      { address: { contains: s } }, { idNo: { contains: s.toUpperCase() } }, { guarantorName: { contains: s } },
    ] });
  }
  if (and.length) where.AND = and;
  const args = {
    where,
    include: { agent: { select: { id: true, name: true } }, _count: { select: { showings: true } } },
    orderBy: [{ nextFollowUpAt: { sort: 'asc' as const, nulls: 'last' as const } }, { updatedAt: 'desc' as const }],
  };
  if (!q.page) {
    res.json(await prisma.client.findMany({ ...args, take: (req as any).exportAll ? 20000 : 500 }));
    return;
  }
  const page = Math.max(1, Number(q.page) || 1);
  const size = Math.min(100, Math.max(10, Number(q.size) || 30));
  const [items, total] = await Promise.all([prisma.client.findMany({ ...args, skip: (page - 1) * size, take: size }), prisma.client.count({ where })]);
  res.json({ items, total, page, size });
}

export async function getClient(req: AuthRequest, res: Response) {
  const c = await prisma.client.findFirst({
    where: { id: req.params.id, ...clientScope(req) },
    include: {
      agent: { select: { id: true, name: true } },
      followUps: {
        include: { user: { select: { name: true } }, listing: { select: { id: true, code: true, title: true } }, showing: { select: { id: true, scheduledAt: true } } },
        orderBy: { createdAt: 'desc' },
      },
      showings: { include: { listing: { select: { id: true, code: true, title: true, price: true, dealType: true } } }, orderBy: { scheduledAt: 'desc' } },
      offers: { include: { listing: { select: { id: true, code: true, title: true } } }, orderBy: { createdAt: 'desc' } },
      deals: { include: { listing: { select: { id: true, code: true, title: true } } } },
    },
  });
  if (!c) {
    res.status(404).json({ error: '找不到客戶' });
    return;
  }
  // 同時也是屋主（同電話）
  const owners = await prisma.owner.findMany({
    where: { storeId: req.userId! },
    select: { id: true, name: true, phone: true, phone2: true, listings: { select: { id: true, code: true, title: true, status: true } } },
  });
  const o = findSamePhone(owners, c.phone, ['phone', 'phone2']);
  res.json({ ...c, asOwner: o ? { id: o.id, name: o.name, listings: o.listings } : null });
}

/** 客戶同時也是屋主：建立同電話的屋主（已經有就沿用） */
async function ensureOwnerForClient(req: AuthRequest, c: { name: string; phone: string; lineId: string | null; idNo: string | null; address: string | null; city: string | null; district: string | null }) {
  const owners = await prisma.owner.findMany({ where: { storeId: req.userId! }, select: { id: true, phone: true, phone2: true } });
  const hit = findSamePhone(owners, c.phone, ['phone', 'phone2']);
  if (hit) return hit.id;
  const o = await prisma.owner.create({
    data: { storeId: req.userId!, name: c.name, phone: c.phone, lineId: c.lineId, idNo: c.idNo, address: c.address, city: c.city, district: c.district, note: '客戶同時是屋主' },
  });
  await audit(req, 'create', 'owner', o.id, o.name, { 來源: [null, '由客戶資料建立'] });
  return o.id;
}

export async function createClient(req: AuthRequest, res: Response) {
  const f = clientFields(req.body);
  if (!f.name || !f.phone) {
    res.status(400).json({ error: '請填寫客戶姓名與電話' });
    return;
  }
  const idErr = idErrors([['身分證字號', f.idNo], ['保證人身分證字號', f.guarantorIdNo]]);
  if (idErr) {
    res.status(400).json({ error: idErr });
    return;
  }
  // 同店同電話視為重複客戶（避免兩個業務搶同一位客戶）；電話格式不同（有沒有 -）也算同一支
  const all = await prisma.client.findMany({ where: { storeId: req.userId! }, select: { id: true, name: true, phone: true, agent: { select: { name: true } } } });
  const dup = findSamePhone(all, f.phone);
  if (dup && !req.body.allowDuplicate) {
    res.status(409).json({ error: `電話 ${f.phone} 已經是客戶「${dup.name}」（負責：${dup.agent?.name ?? '未指派'}）`, duplicateId: dup.id });
    return;
  }
  let agentId = req.authUserId!;
  if (req.body.agentId && canSeeAllClients(req.role, req.permissions)) {
    const ok = await prisma.user.findFirst({ where: { id: String(req.body.agentId), OR: [{ id: req.userId! }, { ownerId: req.userId! }] } });
    if (ok) agentId = ok.id;
  }
  const client = await prisma.client.create({ data: { ...(f as any), storeId: req.userId!, agentId } });
  await audit(req, 'create', 'client', client.id, client.name);
  const ownerId = req.body.alsoOwner ? await ensureOwnerForClient(req, client) : null;
  res.status(201).json({ ...client, ownerId });
}

export async function updateClient(req: AuthRequest, res: Response) {
  const cur = await findClient(req, req.params.id);
  if (!cur) {
    res.status(404).json({ error: '找不到客戶' });
    return;
  }
  const f = clientFields(req.body);
  if (f.name === '' || f.phone === '') {
    res.status(400).json({ error: '姓名與電話不能空白' });
    return;
  }
  const idErr = idErrors([['身分證字號', f.idNo], ['保證人身分證字號', f.guarantorIdNo]]);
  if (idErr) {
    res.status(400).json({ error: idErr });
    return;
  }
  if (f.phone && !req.body.allowDuplicate) {
    const others = await prisma.client.findMany({ where: { storeId: req.userId!, id: { not: cur.id } }, select: { id: true, name: true, phone: true, agent: { select: { name: true } } } });
    const dup = findSamePhone(others, f.phone);
    if (dup) {
      res.status(409).json({ error: `電話 ${f.phone} 已經是客戶「${dup.name}」（負責：${dup.agent?.name ?? '未指派'}）`, duplicateId: dup.id });
      return;
    }
  }
  let agentId: string | undefined;
  if (req.body.agentId !== undefined && canSeeAllClients(req.role, req.permissions)) {
    const ok = req.body.agentId
      ? await prisma.user.findFirst({ where: { id: String(req.body.agentId), OR: [{ id: req.userId! }, { ownerId: req.userId! }] } })
      : null;
    if (req.body.agentId && !ok) {
      res.status(400).json({ error: '找不到業務' });
      return;
    }
    agentId = ok?.id;
  }
  const client = await prisma.client.update({ where: { id: cur.id }, data: { ...(f as any), ...(agentId ? { agentId } : {}) } });
  await audit(req, 'update', 'client', cur.id, cur.name, diff(cur, client));
  const ownerId = req.body.alsoOwner ? await ensureOwnerForClient(req, client) : null;
  res.json({ ...client, ownerId });
}

export async function deleteClient(req: AuthRequest, res: Response) {
  const cur = await findClient(req, req.params.id);
  if (!cur) {
    res.status(404).json({ error: '找不到客戶' });
    return;
  }
  // 有帶看、出價、成交紀錄：預設擋下（刪除會一起刪掉帶看與出價），建議改成「流失／暫停」；再確認一次（force）才刪
  const [showings, offers, deals] = await Promise.all([
    prisma.showing.count({ where: { clientId: cur.id } }),
    prisma.offer.count({ where: { clientId: cur.id } }),
    prisma.deal.count({ where: { clientId: cur.id } }),
  ]);
  if ((showings || offers || deals) && req.query.force !== '1') {
    const parts = [showings && `帶看 ${showings} 筆`, offers && `出價 ${offers} 筆`, deals && `成交 ${deals} 筆`].filter(Boolean).join('、');
    res.status(409).json({
      error: `這位客戶有 ${parts}。刪除會一起刪掉帶看與出價紀錄（成交會保留，但不再連到客戶）。建議改成「流失／暫停」就好。`,
      needForce: true, counts: { showings, offers, deals },
    });
    return;
  }
  await prisma.client.delete({ where: { id: cur.id } }); // 追蹤、帶看、出價一起刪；成交保留但不再連到客戶
  await audit(req, 'delete', 'client', cur.id, cur.name, { 電話: [cur.phone, null], 等級: [cur.grade, null], ...(showings || offers ? { 一併刪除: [null, `帶看 ${showings}、出價 ${offers}`] } : {}) });
  res.json({ ok: true });
}

export async function addFollowUp(req: AuthRequest, res: Response) {
  const cur = await findClient(req, req.params.id);
  if (!cur) {
    res.status(404).json({ error: '找不到客戶' });
    return;
  }
  const content = String(req.body.content ?? '').trim();
  if (!content) {
    res.status(400).json({ error: '請填寫追蹤內容' });
    return;
  }
  // 可以指定是在談哪個物件 → 物件頁的「洽談紀錄」也看得到
  const listing = req.body.listingId ? await prisma.listing.findFirst({ where: { id: String(req.body.listingId), storeId: req.userId! }, select: { id: true } }) : null;
  const nextAt = req.body.nextAt ? new Date(req.body.nextAt) : null;
  const [fu] = await prisma.$transaction([
    prisma.followUp.create({ data: { storeId: req.userId!, clientId: cur.id, listingId: listing?.id ?? null, userId: req.authUserId!, method: str(req.body.method), content, nextAt } }),
    prisma.client.update({
      where: { id: cur.id },
      data: { lastContactAt: new Date(), nextFollowUpAt: nextAt, ...(['A', 'B', 'C'].includes(req.body.grade) ? { grade: req.body.grade } : {}) },
    }),
  ]);
  res.status(201).json(fu);
}

/** 追蹤紀錄：修改／刪除（只能改自己寫的，店長可改全部） */
async function findFollowUp(req: AuthRequest) {
  const cur = await findClient(req, req.params.id);
  if (!cur) return null;
  const fu = await prisma.followUp.findFirst({ where: { id: req.params.fid, clientId: cur.id } });
  if (!fu || (req.role !== 'ADMIN' && fu.userId !== req.authUserId)) return null;
  return fu;
}

export async function updateFollowUp(req: AuthRequest, res: Response) {
  const fu = await findFollowUp(req);
  if (!fu) {
    res.status(404).json({ error: '找不到追蹤紀錄（只能修改自己寫的）' });
    return;
  }
  const content = req.body.content === undefined ? undefined : String(req.body.content).trim();
  if (content === '') {
    res.status(400).json({ error: '請填寫追蹤內容' });
    return;
  }
  const updated = await prisma.followUp.update({
    where: { id: fu.id },
    data: {
      content,
      method: req.body.method === undefined ? undefined : str(req.body.method),
      nextAt: req.body.nextAt === undefined ? undefined : req.body.nextAt ? new Date(req.body.nextAt) : null,
    },
  });
  res.json(updated);
}

export async function deleteFollowUp(req: AuthRequest, res: Response) {
  const fu = await findFollowUp(req);
  if (!fu) {
    res.status(404).json({ error: '找不到追蹤紀錄（只能刪除自己寫的）' });
    return;
  }
  await prisma.followUp.delete({ where: { id: fu.id } });
  res.json({ ok: true });
}

// ══ 洽談紀錄：物件、帶看、客戶三邊同步 ══════════════════════════════
// 同一筆紀錄可以同時掛在客戶、物件（和帶看）上；在任何一邊新增，另外兩邊都看得到。
const noteInclude = {
  user: { select: { name: true } },
  client: { select: { id: true, name: true } },
  listing: { select: { id: true, code: true, title: true } },
  showing: { select: { id: true, scheduledAt: true } },
};

/** 看不到全店客戶的業務：別人客戶的洽談內容不顯示 */
function noteVisible(req: AuthRequest): Prisma.FollowUpWhereInput {
  return canSeeAllClients(req.role, req.permissions) ? {} : { OR: [{ clientId: null }, { client: { agentId: req.authUserId! } }, { userId: req.authUserId! }] };
}

async function createNote(req: AuthRequest, data: { clientId: string | null; listingId: string | null; showingId?: string | null }) {
  const content = String(req.body.content ?? '').trim();
  if (!content) return null;
  const nextAt = req.body.nextAt ? new Date(req.body.nextAt) : null;
  const note = await prisma.followUp.create({
    data: { storeId: req.userId!, ...data, userId: req.authUserId!, method: str(req.body.method), content, nextAt },
    include: noteInclude,
  });
  // 有掛客戶 → 算一次聯繫；有填下次追蹤日就更新
  if (data.clientId) {
    await prisma.client.update({ where: { id: data.clientId }, data: { lastContactAt: new Date(), ...(nextAt ? { nextFollowUpAt: nextAt } : {}) } });
  }
  return note;
}

export async function listingNotes(req: AuthRequest, res: Response) {
  const l = await prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId! }, select: { id: true } });
  if (!l) {
    res.status(404).json({ error: '找不到物件' });
    return;
  }
  res.json(await prisma.followUp.findMany({ where: { listingId: l.id, ...noteVisible(req) }, include: noteInclude, orderBy: { createdAt: 'desc' } }));
}

export async function addListingNote(req: AuthRequest, res: Response) {
  const l = await prisma.listing.findFirst({ where: { id: req.params.id, storeId: req.userId! }, select: { id: true } });
  if (!l) {
    res.status(404).json({ error: '找不到物件' });
    return;
  }
  const client = req.body.clientId ? await findClient(req, String(req.body.clientId)) : null;
  if (req.body.clientId && !client) {
    res.status(400).json({ error: '找不到這位客戶（或不是你負責的客戶）' });
    return;
  }
  const note = await createNote(req, { clientId: client?.id ?? null, listingId: l.id });
  if (!note) {
    res.status(400).json({ error: '請填寫洽談內容' });
    return;
  }
  res.status(201).json(note);
}

async function visibleShowing(req: AuthRequest) {
  const mine = !canSeeAllClients(req.role, req.permissions);
  return prisma.showing.findFirst({
    where: { id: req.params.id, storeId: req.userId!, ...(mine ? { OR: [{ agentId: req.authUserId! }, { client: { agentId: req.authUserId! } }] } : {}) },
  });
}

/** 帶看的洽談紀錄：這次帶看寫的，加上同一位客戶對同一個物件的其他洽談 */
export async function showingNotes(req: AuthRequest, res: Response) {
  const s = await visibleShowing(req);
  if (!s) {
    res.status(404).json({ error: '找不到帶看紀錄' });
    return;
  }
  res.json(await prisma.followUp.findMany({
    where: { storeId: req.userId!, OR: [{ showingId: s.id }, { listingId: s.listingId, clientId: s.clientId }] },
    include: noteInclude,
    orderBy: { createdAt: 'desc' },
  }));
}

export async function addShowingNote(req: AuthRequest, res: Response) {
  const s = await visibleShowing(req);
  if (!s) {
    res.status(404).json({ error: '找不到帶看紀錄' });
    return;
  }
  const note = await createNote(req, { clientId: s.clientId, listingId: s.listingId, showingId: s.id });
  if (!note) {
    res.status(400).json({ error: '請填寫洽談內容' });
    return;
  }
  res.status(201).json(note);
}

/** 修改／刪除任一筆紀錄（只能改自己寫的，店長可改全部） */
async function findNote(req: AuthRequest) {
  const n = await prisma.followUp.findFirst({ where: { id: req.params.nid, storeId: req.userId!, ...noteVisible(req) } });
  if (!n || (req.role !== 'ADMIN' && n.userId !== req.authUserId)) return null;
  return n;
}

export async function updateNote(req: AuthRequest, res: Response) {
  const n = await findNote(req);
  if (!n) {
    res.status(404).json({ error: '找不到紀錄（只能修改自己寫的）' });
    return;
  }
  const content = req.body.content === undefined ? undefined : String(req.body.content).trim();
  if (content === '') {
    res.status(400).json({ error: '請填寫內容' });
    return;
  }
  res.json(await prisma.followUp.update({
    where: { id: n.id },
    data: { content, method: req.body.method === undefined ? undefined : str(req.body.method) },
    include: noteInclude,
  }));
}

export async function deleteNote(req: AuthRequest, res: Response) {
  const n = await findNote(req);
  if (!n) {
    res.status(404).json({ error: '找不到紀錄（只能刪除自己寫的）' });
    return;
  }
  await prisma.followUp.delete({ where: { id: n.id } });
  res.json({ ok: true });
}

/** 符合這位客戶需求的物件 */
export async function clientMatches(req: AuthRequest, res: Response) {
  const c = await findClient(req, req.params.id);
  if (!c) {
    res.status(404).json({ error: '找不到客戶' });
    return;
  }
  const listings = await prisma.listing.findMany({
    where: { storeId: req.userId!, dealType: c.dealType, status: { in: ['ACTIVE', 'NEGOTIATING'] } },
    include: { agent: { select: { name: true } } },
  });
  const seen = new Set((await prisma.showing.findMany({ where: { clientId: c.id }, select: { listingId: true } })).map((s) => s.listingId));
  const out = listings
    .map((l) => ({ l, m: matchScore(l, c) }))
    .filter((x) => x.m && x.m.score >= 50)
    .sort((a, b) => b.m!.score - a.m!.score)
    .slice(0, 50)
    .map(({ l, m }) => ({
      id: l.id, code: l.code, title: l.title, district: l.district, price: l.price, dealType: l.dealType,
      propertyType: l.propertyType, buildingPing: l.buildingPing, rooms: l.rooms, status: l.status,
      photo: l.photos[0] ?? null, agentName: l.agent?.name ?? null, seen: seen.has(l.id), ...m!,
    }));
  res.json(out);
}
