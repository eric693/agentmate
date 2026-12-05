import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Phone, MapPin, Building2, AlertCircle } from 'lucide-react';
import api from '../api/client';
import { PROPERTY_TYPES, layoutText, priceText } from '../lib/labels';

/** 對外物件頁：客戶不用登入就能看（不含完整地址、底價、屋主資料） */
export default function PublicListing() {
  const { token } = useParams();
  const [l, setL] = useState<any>(null);
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState(0);

  useEffect(() => {
    api.get(`/public/listings/${token}`).then((r) => {
      setL(r.data);
      document.title = `${r.data.title}｜${priceText(r.data.dealType, r.data.price)}`;
    }).catch((e) => setErr(e.response?.data?.error ?? '物件不存在或已下架'));
  }, [token]);

  if (err) {
    return (
      <div className="min-h-screen bg-warm flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-sm w-full text-center border border-gray-100">
          <AlertCircle className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">{err}</p>
        </div>
      </div>
    );
  }
  if (!l) return <div className="min-h-screen bg-warm flex items-center justify-center text-sm text-gray-400">載入中...</div>;

  const sale = l.dealType === 'SALE';
  const spec: [string, string | null][] = [
    ['類型', PROPERTY_TYPES[l.propertyType]],
    ['格局', layoutText(l) || null],
    ['權狀坪數', l.buildingPing ? `${Number(l.buildingPing)} 坪` : null],
    ['主建物', l.mainPing ? `${Number(l.mainPing)} 坪` : null],
    ['土地坪數', l.landPing ? `${Number(l.landPing)} 坪` : null],
    ['樓層', l.floor ? `${l.floor}${l.totalFloors ? ` / ${l.totalFloors}` : ''} 樓` : null],
    ['屋齡', l.builtYear ? `${new Date().getFullYear() - l.builtYear} 年` : null],
    ['車位', l.parking],
    ['座向', l.orientation],
    ['管理費', l.managementFee ? `${l.managementFee.toLocaleString()} 元/月` : null],
    ['社區', l.community],
    ['單價', sale && l.price && l.buildingPing ? `${(Number(l.price) / Number(l.buildingPing)).toFixed(1)} 萬/坪` : null],
  ];

  return (
    <div className="min-h-screen bg-warm pb-24">
      <div className="max-w-2xl mx-auto">
        <div className="aspect-[4/3] bg-gray-200 relative">
          {l.photos.length ? <img src={l.photos[photo]} alt={l.title} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-gray-300"><Building2 className="w-16 h-16" /></div>}
          {l.photos.length > 1 && <span className="absolute bottom-2 right-2 text-xs bg-black/50 text-white px-2 py-0.5 rounded-full">{photo + 1} / {l.photos.length}</span>}
          {l.status === 'CLOSED' && <span className="absolute top-3 left-3 bg-red-500 text-white text-sm font-bold px-3 py-1 rounded-lg">已成交</span>}
        </div>
        {l.photos.length > 1 && (
          <div className="flex gap-1.5 p-2 overflow-x-auto bg-white">
            {l.photos.map((p: string, i: number) => (
              <button key={i} onClick={() => setPhoto(i)} className={`w-16 h-12 flex-shrink-0 rounded-lg overflow-hidden border-2 ${i === photo ? 'border-brand' : 'border-transparent'}`}><img src={p} alt="" className="w-full h-full object-cover" /></button>
            ))}
          </div>
        )}
        <div className="bg-white p-4 mt-2">
          <div className="text-xs text-gray-400">{sale ? '出售' : '出租'}・{l.code}</div>
          <h1 className="text-xl font-bold text-gray-800">{l.title}</h1>
          <div className="text-sm text-gray-500 flex items-center gap-1 mt-0.5"><MapPin className="w-4 h-4" />{l.city}{l.district}{l.addressPublic ? ` ${l.addressPublic}` : ''}</div>
          <div className="text-3xl font-bold text-brand mt-2">{priceText(l.dealType, l.price)}</div>
          {l.features.length > 0 && <div className="flex flex-wrap gap-1 mt-2">{l.features.map((f: string) => <span key={f} className="text-xs bg-warm text-gray-600 px-2 py-0.5 rounded-full">{f}</span>)}</div>}
        </div>
        <div className="bg-white p-4 mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {spec.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between border-b border-gray-50 pb-1"><span className="text-gray-400">{k}</span><span className="text-gray-700">{v}</span></div>)}
        </div>
        {l.description && <div className="bg-white p-4 mt-2 text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{l.description}</div>}
        <div className="text-center text-xs text-gray-400 mt-4">{l.storeName ?? ''}</div>
      </div>
      {l.agent?.phone && (
        <div className="fixed bottom-0 inset-x-0 bg-white border-t border-gray-100 p-3">
          <div className="max-w-2xl mx-auto flex items-center gap-3">
            <div className="flex-1"><div className="text-sm font-semibold text-gray-800">{l.agent.name}</div><div className="text-xs text-gray-400">{l.storeName ?? '專屬經紀人'}</div></div>
            <a href={`tel:${l.agent.phone}`} className="bg-brand text-white rounded-xl px-5 py-3 font-bold flex items-center gap-2"><Phone className="w-4 h-4" />{l.agent.phone}</a>
          </div>
        </div>
      )}
    </div>
  );
}
