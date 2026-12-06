import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, Building2, Eye, Handshake, KeyRound } from 'lucide-react';
import api from '../api/client';
import { exportXlsx } from '../lib/download';
import { Listing } from '../types';
import { Page } from '../components/Layout';
import { Badge, Empty, ExportButton } from '../components/ui';
import ListingForm from '../components/ListingForm';
import { completeness, scoreCls } from '../lib/listingTools';
import { LISTING_STATUS, PROPERTY_TYPES, daysUntil, layoutText, priceText } from '../lib/labels';

const STATUS_TABS: [string, string][] = [['open', '銷售中'], ['DEVELOPING', '開發中'], ['NEGOTIATING', '議價中'], ['CLOSED', '已成交'], ['EXPIRED', '委託到期'], ['WITHDRAWN', '下架'], ['', '全部']];

export default function Listings() {
  const navigate = useNavigate();
  const [list, setList] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('open');
  const [dealType, setDealType] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [quality, setQuality] = useState('');
  const [sort, setSort] = useState('updated');

  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);

  const filterKey = JSON.stringify([status, dealType, propertyType, mine, q, quality, sort]);
  const lastKey = useRef(filterKey);
  useEffect(() => {
    // 篩選改變 → 回到第 1 頁（由下一輪載入）
    if (lastKey.current !== filterKey) {
      lastKey.current = filterKey;
      if (page !== 1) { setPage(1); return; }
    }
    const t = setTimeout(() => {
      if (page === 1) setLoading(true); else setMore(true);
      const p = new URLSearchParams();
      if (status) p.set('status', status);
      if (dealType) p.set('dealType', dealType);
      if (propertyType) p.set('propertyType', propertyType);
      if (mine) p.set('agentId', 'me');
      if (q.trim()) p.set('q', q.trim());
      if (quality) p.set('quality', quality);
      if (sort !== 'updated') p.set('sort', sort);
      p.set('page', String(page));
      p.set('size', '24');
      api.get(`/listings?${p}`).then((r) => {
        setTotal(r.data.total);
        setList((x) => (page > 1 ? [...x, ...r.data.items] : r.data.items));
      }).finally(() => { setLoading(false); setMore(false); });
    }, q && page === 1 ? 300 : 0);
    return () => clearTimeout(t);
  }, [filterKey, page]);

  const shown = list.map((l) => ({ l, score: (l as any).score ?? completeness(l).score }));

  return (
    <Page
      title="物件"
      sub={`共 ${total} 筆`}
      actions={<><ExportButton onExport={() => exportXlsx('/listings/export.xlsx', { status, dealType, propertyType, agentId: mine ? 'me' : '', q: q.trim(), quality }, '物件清單')} /><button onClick={() => setShowAdd(true)} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增物件</button></>}
    >
      <div className="flex gap-1 overflow-x-auto mb-3 pb-1">
        {STATUS_TABS.map(([k, label]) => (
          <button key={k} onClick={() => setStatus(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${status === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{label}</button>
        ))}
      </div>
      <div className="flex gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input pl-9" placeholder="搜尋案名、編號、地址、社區、屋主" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={dealType} onChange={(e) => setDealType(e.target.value)}>
          <option value="">租售不拘</option><option value="SALE">出售</option><option value="RENT">出租</option>
        </select>
        <select className="input w-auto" value={propertyType} onChange={(e) => setPropertyType(e.target.value)}>
          <option value="">類型不拘</option>
          {Object.entries(PROPERTY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input w-auto" value={quality} onChange={(e) => setQuality(e.target.value)}>
          <option value="">完整度不拘</option><option value="low">資料待補（80 分以下）</option><option value="nodoc">還沒上傳委託書</option>
        </select>
        <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="updated">最近更新</option><option value="priceDesc">價格高→低</option><option value="priceAsc">價格低→高</option><option value="mandate">委託先到期</option><option value="score">完整度低→高</option>
        </select>
        <label className="flex items-center gap-1.5 text-sm text-gray-600 bg-white border border-gray-100 rounded-xl px-3">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />我負責的
        </label>
      </div>

      {loading ? (
        <div className="text-sm text-gray-400 py-10 text-center">載入中...</div>
      ) : shown.length === 0 ? (
        <Empty>沒有符合的物件</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map(({ l, score }) => {
            const st = LISTING_STATUS[l.status];
            const left = daysUntil(l.mandateEnd);
            return (
              <Link key={l.id} to={`/listings/${l.id}`} className="bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-sm transition-shadow">
                <div className="aspect-[16/9] bg-gray-100 relative">
                  {l.photos[0] ? <img src={l.photos[0]} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-gray-300"><Building2 className="w-10 h-10" /></div>}
                  <div className="absolute top-2 left-2 flex gap-1">
                    <Badge cls={l.dealType === 'SALE' ? 'bg-brand text-white' : 'bg-blue-600 text-white'}>{l.dealType === 'SALE' ? '售' : '租'}</Badge>
                    <Badge cls={st.cls}>{st.label}</Badge>
                  </div>
                  <span className="absolute top-2 right-2 text-xs bg-black/50 text-white px-1.5 py-0.5 rounded">{l.code}</span>
                  <span title="資料完整度" className={`absolute bottom-2 right-2 text-[11px] font-semibold px-1.5 py-0.5 rounded ${scoreCls(score)}`}>完整度 {score}</span>
                </div>
                <div className="p-3">
                  <div className="font-semibold text-gray-800 truncate">{l.title}</div>
                  <div className="text-xs text-gray-400 truncate">{l.city}{l.district}・{PROPERTY_TYPES[l.propertyType]}{l.community ? `・${l.community}` : ''}</div>
                  <div className="flex items-end justify-between mt-2">
                    <div className="text-lg font-bold text-brand">{priceText(l.dealType, l.price)}</div>
                    <div className="text-xs text-gray-500 text-right">
                      {[l.buildingPing ? `${Number(l.buildingPing)} 坪` : '', layoutText(l)].filter(Boolean).join('・')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 mt-2 pt-2 border-t border-gray-50 text-xs text-gray-400">
                    <span>{l.agent?.name ?? '未指派'}</span>
                    <span className="flex items-center gap-0.5"><Eye className="w-3 h-3" />{l._count?.showings ?? 0}</span>
                    {(l._count?.offers ?? 0) > 0 && <span className="flex items-center gap-0.5 text-amber-600"><Handshake className="w-3 h-3" />{l._count?.offers}</span>}
                    {l.keyStatus === 'OUT' && <span className="flex items-center gap-0.5 text-red-500"><KeyRound className="w-3 h-3" />借出</span>}
                    {left !== null && left <= 30 && ['ACTIVE', 'NEGOTIATING'].includes(l.status) && (
                      <span className={`ml-auto ${left <= 7 ? 'text-red-500' : 'text-orange-500'}`}>委託剩 {left} 天</span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {!loading && list.length < total && (
        <button onClick={() => setPage((n) => n + 1)} disabled={more} className="btn-secondary w-full mt-3 text-sm">{more ? '載入中…' : `載入更多（還有 ${total - list.length} 筆）`}</button>
      )}

      {showAdd && <ListingForm onClose={() => setShowAdd(false)} onSaved={(l) => { setShowAdd(false); navigate(`/listings/${l.id}`); }} />}
    </Page>
  );
}
