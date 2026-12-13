import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Phone, AlarmClock } from 'lucide-react';
import api from '../api/client';
import { Client } from '../types';
import { Page } from '../components/Layout';
import { Badge, Empty, ExportButton } from '../components/ui';
import { exportXlsx } from '../lib/download';
import ClientForm from '../components/ClientForm';
import { RegionFilter } from '../components/RegionFilter';
import { CLIENT_STATUS, GRADE_CLS, PROPERTY_TYPES, budgetText, daysUntil, fmtDate } from '../lib/labels';

export default function Clients() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [list, setList] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [status, setStatus] = useState('ACTIVE');
  const [grade, setGrade] = useState('');
  const [dealType, setDealType] = useState('');
  const [due, setDue] = useState(params.get('due') === '1');
  const [q, setQ] = useState('');
  const [region, setRegion] = useState({ city: '', district: '' });
  const [showAdd, setShowAdd] = useState(false);

  const filterKey = JSON.stringify([status, grade, dealType, due, q, region]);
  const lastKey = useRef(filterKey);
  useEffect(() => {
    // 篩選改變 → 回到第 1 頁（由下一輪載入）
    if (lastKey.current !== filterKey) {
      lastKey.current = filterKey;
      if (page !== 1) { setPage(1); return; }
    }
    const t = setTimeout(() => {
      if (page === 1) setLoading(true);
      const p = new URLSearchParams();
      if (status) p.set('status', status);
      if (grade) p.set('grade', grade);
      if (dealType) p.set('dealType', dealType);
      if (due) p.set('due', '1');
      if (q.trim()) p.set('q', q.trim());
      if (region.city) p.set('city', region.city);
      if (region.district) p.set('district', region.district);
      p.set('page', String(page));
      p.set('size', '30');
      if (page > 1) setMore(true);
      api.get(`/clients?${p}`).then((r) => {
        setTotal(r.data.total);
        setList((x) => (page > 1 ? [...x, ...r.data.items] : r.data.items));
      }).finally(() => { setLoading(false); setMore(false); });
    }, q && page === 1 ? 300 : 0);
    return () => clearTimeout(t);
  }, [filterKey, page]);

  return (
    <Page title="客戶" sub={`共 ${total} 位`} actions={<><ExportButton onExport={() => exportXlsx('/clients/export.xlsx', { status, grade, dealType, due, q: q.trim() }, '客戶清單')} /><button onClick={() => setShowAdd(true)} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增客戶</button></>}>
      <div className="flex gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input pl-9" placeholder="搜尋姓名、電話、地址、需求、身分證" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">全部狀態</option>
          {Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input w-auto" value={grade} onChange={(e) => setGrade(e.target.value)}>
          <option value="">全部等級</option><option value="A">A</option><option value="B">B</option><option value="C">C</option>
        </select>
        <select className="input w-auto" value={dealType} onChange={(e) => setDealType(e.target.value)}>
          <option value="">買／租</option><option value="SALE">買屋</option><option value="RENT">租屋</option>
        </select>
        <button onClick={() => setDue(!due)} className={`text-sm px-3 rounded-xl border flex items-center gap-1 ${due ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-100'}`}>
          <AlarmClock className="w-4 h-4" />今天要追蹤
        </button>
      </div>
      <RegionFilter of="clients" value={region} onChange={setRegion} />

      {loading ? <div className="text-sm text-gray-400 py-10 text-center">載入中...</div> : list.length === 0 ? <Empty>沒有符合的客戶</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
          {list.map((c) => {
            const d = daysUntil(c.nextFollowUpAt);
            return (
              <Link key={c.id} to={`/clients/${c.id}`} className="flex items-center gap-3 p-3 hover:bg-gray-50">
                <Badge cls={GRADE_CLS[c.grade]}>{c.grade}</Badge>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-800">{c.name}</span>
                    <span className="text-xs text-gray-400">{c.dealType === 'SALE' ? '買' : '租'}</span>
                    {c.status !== 'ACTIVE' && <Badge cls="bg-gray-100 text-gray-500">{CLIENT_STATUS[c.status]}</Badge>}
                  </div>
                  <div className="text-xs text-gray-500 truncate">
                    {[c.districts.join('、') || c.cities.join('、'), c.propertyTypes.map((t) => PROPERTY_TYPES[t]).join('/'), budgetText(c.dealType, c.budgetMin, c.budgetMax), c.roomsMin ? `${c.roomsMin}房+` : ''].filter(Boolean).join('・')}
                  </div>
                  <div className="text-xs text-gray-400">{c.district ? `住 ${c.city}${c.district}・` : ''}{c.agent?.name ?? '未指派'}・帶看 {c._count?.showings ?? 0} 次{c.lastContactAt ? `・上次聯繫 ${fmtDate(c.lastContactAt)}` : ''}</div>
                </div>
                <div className="text-right text-xs">
                  {d !== null && c.status === 'ACTIVE' && (
                    <div className={d < 0 ? 'text-red-500 font-medium' : d === 0 ? 'text-orange-500 font-medium' : 'text-gray-400'}>
                      {d < 0 ? `追蹤過期 ${-d} 天` : d === 0 ? '今天追蹤' : `${d} 天後追蹤`}
                    </div>
                  )}
                  <span onClick={(e) => { e.preventDefault(); window.location.href = `tel:${c.phone}`; }} className="text-brand inline-flex items-center gap-0.5 mt-1"><Phone className="w-3 h-3" />{c.phone}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {!loading && list.length < total && (
        <button onClick={() => setPage((n) => n + 1)} disabled={more} className="btn-secondary w-full mt-3 text-sm">{more ? '載入中…' : `載入更多（還有 ${total - list.length} 位）`}</button>
      )}
      {showAdd && <ClientForm onClose={() => setShowAdd(false)} onSaved={(c) => { setShowAdd(false); navigate(`/clients/${c.id}`); }} />}
    </Page>
  );
}
