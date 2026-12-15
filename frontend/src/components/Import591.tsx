// 貼 591 網址 → 讀取公開資料帶入表單（開發、物件共用）
import { useState } from 'react';
import { Link2, Loader2, ExternalLink } from 'lucide-react';
import api from '../api/client';
import { CITIES } from '../lib/labels';

export interface Import591Data {
  kind: 'rent' | 'sale';
  id: string;
  sourceUrl: string;
  dealType: 'SALE' | 'RENT';
  propertyType: string | null;
  title: string | null;
  price: number | null;
  city: string | null;
  district: string | null;
  address: string | null;
  community: string | null;
  buildingPing: number | null;
  mainPing: number | null;
  rooms: number | null;
  livingRooms: number | null;
  bathrooms: number | null;
  floor: string | null;
  totalFloors: number | null;
  builtYear: number | null;
  managementFee: number | null;
  parking: string | null;
  features: string[];
  description: string | null;
  ownerName: string | null;
  phone: string | null;
  posterRole: '屋主' | '代理人' | '仲介' | null;
  photos: string[];
  localPhotos?: string[];
  missing: string[];
  existing: { kind: 'prospect' | 'listing'; id: string; label: string }[];
}

/** 縣市只收系統清單裡的（591 偶爾寫「臺北市」） */
export function cityOf(c: string | null) {
  if (!c) return null;
  const t = c.replace(/^臺/, '台');
  return CITIES.includes(t) ? t : null;
}

/** 591 物件一行摘要：3房2廳2衛・19坪・2/7樓 */
export function specText(d: Import591Data) {
  return [
    d.rooms != null ? `${d.rooms}房${d.livingRooms ?? 0}廳${d.bathrooms ?? 0}衛` : '',
    d.buildingPing ? `${d.buildingPing}坪` : '',
    d.floor ? `${d.floor}${d.totalFloors ? `/${d.totalFloors}` : ''}樓` : '',
    d.builtYear ? `屋齡${new Date().getFullYear() - d.builtYear}年` : '',
    d.managementFee ? `管理費${d.managementFee.toLocaleString()}元` : '',
  ].filter(Boolean).join('・');
}

export default function Import591({ onLoaded, withPhotos = false, hint }: { onLoaded: (d: Import591Data) => void; withPhotos?: boolean; hint?: string }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<Import591Data | null>(null);

  async function load() {
    if (!url.trim()) return;
    setErr('');
    setDone(null);
    setLoading(true);
    try {
      const { data } = await api.post('/import/591', { url: url.trim(), photos: withPhotos }, { silent: true } as any);
      setDone(data);
      onLoaded(data);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '讀不到，請手動填寫');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-warm rounded-xl p-3 space-y-2">
      <div className="text-sm font-semibold text-gray-700 flex items-center gap-1.5"><Link2 className="w-4 h-4" />從 591 帶入</div>
      <div className="flex gap-2">
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="貼上 591 物件網址，例：https://rent.591.com.tw/12345678"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); load(); } }} />
        <button type="button" onClick={load} disabled={loading || !url.trim()} className="btn-primary text-sm whitespace-nowrap disabled:opacity-60 flex items-center gap-1">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}{loading ? (withPhotos ? '讀取中（含照片）…' : '讀取中…') : '讀取'}
        </button>
      </div>
      {!done && !err && <p className="text-xs text-gray-500">{hint ?? '會自動填入標題、價格、坪數、格局、樓層、地址；讀不到的欄位請手動補。'}</p>}
      {err && <p className="text-sm text-red-500">{err}</p>}
      {done && (
        <div className="text-xs space-y-1">
          <p className="text-green-700">
            已帶入 591 {done.kind === 'rent' ? '租屋' : '售屋'}資料{withPhotos && done.localPhotos ? `（照片 ${done.localPhotos.length} 張）` : ''}，請檢查下方欄位再儲存。
            <a href={done.sourceUrl} target="_blank" rel="noreferrer" className="text-brand inline-flex items-center gap-0.5 ml-1">看 591 原頁<ExternalLink className="w-3 h-3" /></a>
          </p>
          {done.missing.length > 0 && <p className="text-orange-600">讀不到：{done.missing.join('、')}，請手動填。</p>}
          {done.posterRole === '仲介' && <p className="text-red-500">注意：這筆是仲介刊登的，不是屋主自售／自租。</p>}
          {done.posterRole === '代理人' && <p className="text-orange-600">這筆是代理人刊登的，聯絡人不一定是屋主本人。</p>}
          {done.existing.length > 0 && <p className="text-red-500">這個 591 物件店內已經建過：{done.existing.map((x) => x.label).join('、')}</p>}
        </div>
      )}
    </div>
  );
}
