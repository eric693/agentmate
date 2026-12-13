import { Prisma } from '@prisma/client';
import { prisma } from '../app';

export const PROPERTY_TYPE_ZH: Record<string, string> = {
  APARTMENT: '公寓', MANSION: '華廈', BUILDING: '電梯大樓', TOWNHOUSE: '透天', SUITE: '套房',
  STORE: '店面', OFFICE: '辦公', FACTORY: '廠房／倉庫', LAND: '土地', PARKING: '車位',
};

const num = (v: Prisma.Decimal | number | null | undefined) => (v == null ? null : Number(v));

/** 物件價格顯示：售 = 萬，租 = 元／月 */
export function priceText(dealType: string, price: Prisma.Decimal | number | null | undefined) {
  const p = num(price);
  if (p == null) return '價格洽詢';
  return dealType === 'SALE' ? `${p.toLocaleString()} 萬` : `${p.toLocaleString()} 元／月`;
}

/** 新物件編號：售 S0001、租 R0001（店內流水號） */
export async function nextListingCode(storeId: string, dealType: 'SALE' | 'RENT') {
  const prefix = dealType === 'SALE' ? 'S' : 'R';
  const last = await prisma.listing.findMany({
    where: { storeId, code: { startsWith: prefix } },
    select: { code: true },
  });
  const max = last.reduce((m, l) => Math.max(m, Number(l.code.slice(1)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

// ── 服務費（不動產經紀業報酬計收標準）───────────────────────────
// 買賣：雙方合計不超過成交價 6%；租賃：雙方合計不超過一個半月租金。
export function feeLimit(dealType: 'SALE' | 'RENT', price: number) {
  return dealType === 'SALE' ? Math.round(price * 10000 * 0.06) : Math.round(price * 1.5);
}

/** 依費率算服務費（元）。售：價格單位為萬；租：費率以「月租金的 %」計（100% = 一個月） */
export function feeFromRate(dealType: 'SALE' | 'RENT', price: number, ratePercent: number) {
  const base = dealType === 'SALE' ? price * 10000 : price;
  return Math.round((base * ratePercent) / 100);
}

// ── 客戶需求 × 物件配對 ─────────────────────────────────────────
type MatchListing = {
  dealType: string; propertyType: string; city: string; district: string;
  price: Prisma.Decimal | null; buildingPing: Prisma.Decimal | null; mainPing: Prisma.Decimal | null;
  rooms: number | null; parking: string | null; builtYear: number | null;
};
type MatchClient = {
  dealType: string; cities: string[]; districts: string[]; propertyTypes: string[];
  budgetMin: Prisma.Decimal | null; budgetMax: Prisma.Decimal | null;
  pingMin: Prisma.Decimal | null; pingMax: Prisma.Decimal | null;
  roomsMin: number | null; needParking: boolean; maxAge: number | null;
};

/**
 * 回傳 0-100 分與理由；不符合硬條件（買賣別、縣市、區域、類型、超出預算 15% 以上）回傳 null。
 * 條件沒填就不扣分。
 */
export function matchScore(l: MatchListing, c: MatchClient): { score: number; reasons: string[]; warnings: string[] } | null {
  if (l.dealType !== c.dealType) return null;
  if (c.cities.length && !c.cities.includes(l.city)) return null;
  if (c.districts.length && !c.districts.includes(l.district)) return null;
  if (c.propertyTypes.length && !c.propertyTypes.includes(l.propertyType)) return null;

  const reasons: string[] = [];
  const warnings: string[] = [];
  let score = 40; // 通過硬條件的底分

  if (c.districts.length || c.cities.length) reasons.push(`區域符合（${l.district}）`);
  if (c.propertyTypes.length) reasons.push(`類型符合（${PROPERTY_TYPE_ZH[l.propertyType] ?? l.propertyType}）`);

  const price = num(l.price);
  const bMin = num(c.budgetMin);
  const bMax = num(c.budgetMax);
  if (price != null && (bMin != null || bMax != null)) {
    if (bMax != null && price > bMax * 1.15) return null;
    if ((bMin == null || price >= bMin * 0.85) && (bMax == null || price <= bMax)) {
      score += 25;
      reasons.push('價格在預算內');
    } else if (bMax != null && price > bMax) {
      score += 5;
      warnings.push(`超出預算 ${Math.round(((price - bMax) / bMax) * 100)}%（有議價空間可推）`);
    } else {
      score += 10;
      warnings.push('低於預算下限');
    }
  } else {
    score += 10;
  }

  const ping = num(l.buildingPing) ?? num(l.mainPing);
  const pMin = num(c.pingMin);
  const pMax = num(c.pingMax);
  if (ping != null && (pMin != null || pMax != null)) {
    if ((pMin == null || ping >= pMin * 0.9) && (pMax == null || ping <= pMax * 1.1)) {
      score += 15;
      reasons.push(`坪數符合（${ping} 坪）`);
    } else {
      warnings.push(`坪數 ${ping} 坪不在需求範圍`);
    }
  } else {
    score += 7;
  }

  if (c.roomsMin != null) {
    if (l.rooms != null && l.rooms >= c.roomsMin) {
      score += 10;
      reasons.push(`${l.rooms} 房`);
    } else {
      warnings.push(`房數不足（需 ${c.roomsMin} 房）`);
    }
  } else {
    score += 5;
  }

  if (c.needParking) {
    if (l.parking) {
      score += 5;
      reasons.push('有車位');
    } else {
      score -= 10;
      warnings.push('沒有車位');
    }
  }

  if (c.maxAge != null && l.builtYear) {
    const age = new Date().getFullYear() - l.builtYear;
    if (age <= c.maxAge) {
      score += 5;
      reasons.push(`屋齡 ${age} 年`);
    } else {
      warnings.push(`屋齡 ${age} 年，超過需求 ${c.maxAge} 年`);
    }
  }

  return { score: Math.max(0, Math.min(100, score)), reasons, warnings };
}

/** 業務能不能看全店客戶 */
export function canSeeAllClients(role?: string, permissions?: string[]) {
  return role === 'ADMIN' || Boolean(permissions?.includes('clients_all'));
}

// ── 物件資料完整度（與前端 lib/listingTools.ts 相同規則）──
export function completenessScore(l: {
  photos: string[]; price: unknown; buildingPing: unknown; landPing: unknown; propertyType: string; rooms: number | null;
  floor: string | null; builtYear: number | null; description: string | null; features: string[]; addressPublic: string | null;
  ownerId: string | null; mandateEnd: Date | null; documents?: { kind: string }[];
}) {
  const land = l.propertyType === 'LAND' || l.propertyType === 'PARKING';
  const checks: [boolean, number][] = [
    [l.photos.length >= 5, 20], [l.price != null, 10], [l.buildingPing != null || (land && l.landPing != null), 10],
    [land || l.rooms != null, 5], [land || !!l.floor, 5], [land || l.builtYear != null, 5],
    [(l.description ?? '').length >= 80, 10], [l.features.length >= 3, 5], [!!l.addressPublic, 5],
    [!!l.ownerId, 5], [!!l.mandateEnd, 10], [(l.documents ?? []).some((d) => d.kind === '委託書'), 10],
  ];
  const total = checks.reduce((t, [, w]) => t + w, 0);
  return Math.round((checks.filter(([ok]) => ok).reduce((t, [, w]) => t + w, 0) / total) * 100);
}

/** 電話比對用：只留數字，+886 開頭換成 0（0912-345-678 與 0912345678 視為同一支） */
export function phoneKey(p?: string | null) {
  let d = String(p ?? '').replace(/\D/g, '');
  if (d.startsWith('886')) d = `0${d.slice(3)}`;
  return d;
}

/** 在一群資料裡找同電話的（電話欄位可能有多支：phone、phone2） */
export function findSamePhone<T extends Record<string, any>>(rows: T[], phone: string | null | undefined, fields: string[] = ['phone']) {
  const k = phoneKey(phone);
  if (k.length < 6) return undefined;
  return rows.find((r) => fields.some((f) => phoneKey(r[f]) === k));
}
