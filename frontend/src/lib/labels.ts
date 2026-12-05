export const PROPERTY_TYPES: Record<string, string> = {
  APARTMENT: '公寓', MANSION: '華廈', BUILDING: '電梯大樓', TOWNHOUSE: '透天', SUITE: '套房',
  STORE: '店面', OFFICE: '辦公', FACTORY: '廠房／倉庫', LAND: '土地', PARKING: '車位',
};

export const LISTING_STATUS: Record<string, { label: string; cls: string }> = {
  DEVELOPING: { label: '開發中', cls: 'bg-gray-100 text-gray-600' },
  ACTIVE: { label: '委託中', cls: 'bg-green-100 text-green-700' },
  NEGOTIATING: { label: '議價中', cls: 'bg-amber-100 text-amber-700' },
  CLOSED: { label: '已成交', cls: 'bg-blue-100 text-blue-700' },
  WITHDRAWN: { label: '下架', cls: 'bg-gray-100 text-gray-400' },
  EXPIRED: { label: '委託到期', cls: 'bg-red-100 text-red-600' },
};

export const KEY_STATUS: Record<string, string> = {
  NONE: '無鑰匙（約屋主）', IN_STORE: '鑰匙在店', OUT: '鑰匙借出中', CODE_LOCK: '密碼鎖',
};

export const GRADE_CLS: Record<string, string> = {
  A: 'bg-red-100 text-red-600', B: 'bg-amber-100 text-amber-700', C: 'bg-gray-100 text-gray-500',
};

export const CLIENT_STATUS: Record<string, string> = { ACTIVE: '追蹤中', CLOSED: '已成交', LOST: '流失／暫停' };

export const SHOWING_STATUS: Record<string, { label: string; cls: string }> = {
  SCHEDULED: { label: '已預約', cls: 'bg-blue-100 text-blue-700' },
  DONE: { label: '已帶看', cls: 'bg-green-100 text-green-700' },
  CANCELLED: { label: '取消', cls: 'bg-gray-100 text-gray-400' },
  NO_SHOW: { label: '客戶未到', cls: 'bg-red-100 text-red-600' },
};

export const OFFER_STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '議價中', cls: 'bg-amber-100 text-amber-700' },
  ACCEPTED: { label: '屋主同意', cls: 'bg-green-100 text-green-700' },
  REJECTED: { label: '不同意', cls: 'bg-gray-100 text-gray-500' },
  WITHDRAWN: { label: '買方撤回', cls: 'bg-gray-100 text-gray-500' },
  EXPIRED: { label: '逾期', cls: 'bg-red-100 text-red-600' },
};

export const DEAL_STAGES: { key: string; label: string }[] = [
  { key: 'SIGNED', label: '簽約' },
  { key: 'STAMPED', label: '用印' },
  { key: 'TAX_PAID', label: '完稅' },
  { key: 'HANDED_OVER', label: '交屋' },
];

export const CLIENT_SOURCES = ['來店', '來電', '網路', '介紹', '舊客', '招牌', '其他'];

export const CITIES = ['台北市', '新北市', '基隆市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '台中市', '彰化縣', '南投縣', '雲林縣', '嘉義市', '嘉義縣', '台南市', '高雄市', '屏東縣', '宜蘭縣', '花蓮縣', '台東縣', '澎湖縣', '金門縣', '連江縣'];

export const LISTING_FEATURES = ['近捷運', '近學區', '近公園', '有陽台', '有電梯', '有管理', '邊間', '採光好', '景觀', '低總價', '屋況佳', '可寵物', '可報稅', '可開伙', '有車位'];

const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/** 售：2,680 萬；租：15,000 元／月 */
export function priceText(dealType: string, price: unknown) {
  const p = n(price);
  if (p === null) return '價格洽詢';
  return dealType === 'SALE' ? `${p.toLocaleString()} 萬` : `${p.toLocaleString()} 元/月`;
}

export function budgetText(dealType: string, min: unknown, max: unknown) {
  const a = n(min);
  const b = n(max);
  const unit = dealType === 'SALE' ? '萬' : '元';
  if (a === null && b === null) return '預算不拘';
  if (a !== null && b !== null) return `${a.toLocaleString()}～${b.toLocaleString()} ${unit}`;
  return a !== null ? `${a.toLocaleString()} ${unit} 以上` : `${b!.toLocaleString()} ${unit} 以內`;
}

export function layoutText(l: { rooms?: number | null; livingRooms?: number | null; bathrooms?: number | null }) {
  if (l.rooms == null && l.livingRooms == null && l.bathrooms == null) return '';
  return `${l.rooms ?? 0}房${l.livingRooms ?? 0}廳${l.bathrooms ?? 0}衛`;
}

export const money = (v: unknown) => `NT$${(n(v) ?? 0).toLocaleString()}`;

export function fmtDate(s?: string | null, withTime = false) {
  if (!s) return '—';
  const d = new Date(s);
  return d.toLocaleString('zh-TW', { year: withTime ? undefined : 'numeric', month: 'numeric', day: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) });
}

/** datetime-local 輸入框用的本地時間字串 */
export function toLocalInput(d: Date | string | null | undefined) {
  if (!d) return '';
  const x = new Date(d);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

export function toDateInput(d: Date | string | null | undefined) {
  return toLocalInput(d).slice(0, 10);
}

export function daysUntil(s?: string | null) {
  if (!s) return null;
  const d = new Date(s);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - today.getTime()) / 86400000);
}
