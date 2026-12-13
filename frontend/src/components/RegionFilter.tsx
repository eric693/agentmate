// 地區快速篩選：依地址自動分好的縣市 → 行政區（附筆數），點一下就篩
import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import api from '../api/client';

type Region = { city: string; count: number; districts: { name: string; count: number }[] };

export function RegionFilter({ of, value, onChange }: { of: 'owners' | 'clients'; value: { city: string; district: string }; onChange: (v: { city: string; district: string }) => void }) {
  const [regions, setRegions] = useState<Region[]>([]);
  useEffect(() => {
    api.get(`/regions?of=${of}`).then((r) => setRegions(r.data)).catch(() => {});
  }, [of]);
  if (regions.length === 0) return null;
  const cur = regions.find((r) => r.city === value.city);
  const chip = (active: boolean) => `text-xs px-2.5 py-1 rounded-lg border whitespace-nowrap ${active ? 'bg-brand text-white border-brand' : 'bg-white border-gray-100 text-gray-600 hover:border-brand'}`;
  return (
    <div className="mb-4 space-y-1.5">
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        <MapPin className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
        <button onClick={() => onChange({ city: '', district: '' })} className={chip(!value.city)}>全部地區</button>
        {regions.map((r) => (
          <button key={r.city} onClick={() => onChange({ city: r.city, district: '' })} className={chip(value.city === r.city)}>
            {r.city}{r.count ? <span className="opacity-60 ml-0.5">{r.count}</span> : null}
          </button>
        ))}
      </div>
      {cur && cur.districts.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 pl-4">
          <button onClick={() => onChange({ city: cur.city, district: '' })} className={chip(!value.district)}>{cur.city}全部</button>
          {cur.districts.map((d) => (
            <button key={d.name} onClick={() => onChange({ city: cur.city, district: d.name })} className={chip(value.district === d.name)}>
              {d.name}<span className="opacity-60 ml-0.5">{d.count}</span>
            </button>
          ))}
        </div>
      )}
      {of === 'clients' && value.city && <p className="text-[11px] text-gray-400 pl-4">包含住在這區、或需求區域有這區的客戶</p>}
    </div>
  );
}
