// 修改紀錄：記錄誰在什麼時候新增／修改／刪除了什麼。寫入失敗不影響主要操作。
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';

export type AuditEntity = 'listing' | 'client' | 'owner' | 'deal' | 'offer' | 'showing' | 'prospect' | 'document' | 'user' | 'store' | 'mandate' | 'repair' | 'lease';

/** 欄位中文名稱（只記錄這裡列到的欄位，避免記到雜訊） */
export const FIELD_ZH: Record<string, string> = {
  title: '案名', status: '狀態', price: '價格', floorPrice: '底價', dealType: '租售', propertyType: '類型', address: '地址',
  addressPublic: '對外地址', city: '縣市', district: '行政區', community: '社區', buildingPing: '權狀坪數', mainPing: '主建物',
  landPing: '土地坪數', rooms: '房', livingRooms: '廳', bathrooms: '衛', floor: '樓層', totalFloors: '總樓層', builtYear: '建築年',
  managementFee: '管理費', parking: '車位', mandateType: '委託類型', mandateStart: '委託起', mandateEnd: '委託到期',
  sellerFeeRate: '賣方費率', buyerFeeRate: '買方費率', keyStatus: '鑰匙', ownerId: '屋主', agentId: '負責業務', published: '分享頁',
  photos: '照片張數', description: '介紹', features: '特色',
  name: '姓名', phone: '電話', grade: '等級', budgetMin: '預算下限', budgetMax: '預算上限', note: '備註', requirement: '需求',
  stage: '成交階段', sellerFee: '賣方服務費', buyerFee: '買方服務費', signedAt: '簽約日', clientId: '客戶', splits: '業績分配',
  counterPrice: '屋主回價', deposit: '斡旋金', validUntil: '有效期限', kind: '方式', scheduledAt: '帶看時間', interest: '喜好度',
  feedback: '回饋', ownerName: '屋主', expectedPrice: '期望價', source: '來源', nextAt: '下次追蹤', role: '角色',
  permissions: '權限', active: '啟用', email: '帳號', storeName: '店名', listingId: '物件', watermark: '照片浮水印', watermarkText: '浮水印文字',
  urgency: '緊急程度', trade: '工種', assignee: '維修人員', doneAt: '完成日', result: '維修結果', accepted: '驗收',
  liability: '費用歸屬', cost: '內部成本', quote: '外部報價', billed: '已請款', location: '位置', donePhotos: '完工照片數',
};

function norm(v: unknown): unknown {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (v instanceof Date) return v.toISOString();
  if (Prisma.Decimal.isDecimal(v)) return Number(v);
  if (typeof v === 'bigint') return Number(v);
  if (Array.isArray(v)) return v.map(norm);
  return v;
}

/** 比較兩個物件，回傳 { 欄位: [舊, 新] }（照片只比張數） */
export function diff(before: Record<string, any> | null, after: Record<string, any> | null, keys = Object.keys(FIELD_ZH)) {
  const out: Record<string, [unknown, unknown]> = {};
  for (const k of keys) {
    if (!(k in (after ?? {})) && !(k in (before ?? {}))) continue;
    let a = norm(before?.[k]);
    let b = norm(after?.[k]);
    if (k === 'photos') { a = Array.isArray(a) ? a.length : a; b = Array.isArray(b) ? b.length : b; }
    if (k === 'description' && typeof a === 'string' && typeof b === 'string' && a !== b) { a = `${a.length} 字`; b = `${b.length} 字`; }
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out[k] = [a ?? null, b ?? null];
  }
  return out;
}

export async function audit(
  req: AuthRequest, action: 'create' | 'update' | 'delete', entity: AuditEntity, entityId: string, label: string | null,
  changes?: Record<string, unknown> | null,
) {
  if (action === 'update' && changes && Object.keys(changes).length === 0) return; // 沒有實際變更不記
  try {
    await prisma.auditLog.create({
      data: {
        storeId: req.userId!, userId: req.authUserId ?? null, userName: req.userName ?? null,
        action, entity, entityId, label, changes: (changes ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  } catch (e) {
    console.error('[audit]', e);
  }
}
