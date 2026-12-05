// 實價登錄行情查詢（內政部開放資料）
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Database } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Chips, Modal, useDebounced } from '../components/ui';
import { RealPriceTable, unitText } from '../components/ListingExtras';
import { CITIES, PROPERTY_TYPES, fmtDate } from '../lib/labels';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';

const TYPES = ['APARTMENT', 'MANSION', 'BUILDING', 'TOWNHOUSE', 'STORE', 'OFFICE', 'FACTORY'];

export default function RealPrice() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [status, setStatus] = useState<any>(null);
  const [f, setF] = useState({
    city: params.get('city') ?? '', district: params.get('district') ?? '', kind: params.get('kind') ?? 'SALE',
    type: params.get('type') ?? '', road: '', pingMin: '', pingMax: '', months: '24', ageMax: '',
  });
  const road = useDebounced(f.road, 500);
  const [districts, setDistricts] = useState<string[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [showImport, setShowImport] = useState(false);

  function loadStatus() {
    api.get('/realprice/status').then((r) => {
      setStatus(r.data);
      setF((x) => (x.city ? x : { ...x, city: r.data.cities[0] ?? '台北市' }));
    }).catch(() => {});
  }
  useEffect(loadStatus, []);
  // 匯入中每 5 秒更新進度
  useEffect(() => {
    if (!status?.job?.running) return;
    const t = setInterval(loadStatus, 5000);
    return () => clearInterval(t);
  }, [status?.job?.running]);

  useEffect(() => {
    if (!f.city) return;
    api.get(`/realprice/districts?city=${encodeURIComponent(f.city)}`).then((r) => setDistricts(r.data)).catch(() => {});
  }, [f.city, status?.job?.running]);

  useEffect(() => {
    if (!f.city) return;
    const p = new URLSearchParams();
    Object.entries({ ...f, road }).forEach(([k, v]) => v && p.set(k, v));
    setLoading(true);
    api.get(`/realprice/search?${p}`).then((r) => setData(r.data)).catch(() => setData(null)).finally(() => setLoading(false));
  }, [f.city, f.district, f.kind, f.type, road, f.pingMin, f.pingMax, f.months, f.ageMax]);

  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v, ...(k === 'city' ? { district: '' } : {}) }));
  const total = (status?.counts ?? []).reduce((t: number, c: any) => t + c._count, 0);
  const latest = (status?.counts ?? []).reduce((m: string, c: any) => (c._max.transDate > m ? c._max.transDate : m), '');
  const s = data?.stats;
  const kind = f.kind;

  return (
    <Page title="實價登錄" sub="內政部不動產成交案件實際資訊，每月 2、12、22 日自動更新"
      actions={isAdmin(user) && <button onClick={() => setShowImport(true)} className="btn-secondary text-sm flex items-center gap-1.5"><Database className="w-4 h-4" />資料管理</button>}>
      {status?.job?.running && (
        <div className="mb-3 text-sm bg-blue-50 text-blue-700 rounded-xl px-3 py-2 flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" />更新中：{status.job.step}（已新增 {status.job.inserted.toLocaleString()} 筆）
        </div>
      )}
      {status && total === 0 && !status.job.running && (
        <div className="mb-3 text-sm bg-amber-50 text-amber-700 rounded-xl px-3 py-2">還沒有實價登錄資料。{isAdmin(user) ? '請按右上角「資料管理」選擇縣市並更新。' : '請店長到這一頁更新資料。'}</div>
      )}
      <div className="bg-white rounded-2xl border border-gray-100 p-3 mb-4 space-y-2">
        <div className="flex gap-2 flex-wrap">
          <select className="input w-auto" value={f.kind} onChange={(e) => set('kind', e.target.value)}><option value="SALE">買賣</option><option value="RENT">租賃</option></select>
          <select className="input w-auto" value={f.city} onChange={(e) => set('city', e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
          <select className="input w-auto" value={f.district} onChange={(e) => set('district', e.target.value)}><option value="">全部行政區</option>{districts.map((d) => <option key={d}>{d}</option>)}</select>
          <select className="input w-auto" value={f.type} onChange={(e) => set('type', e.target.value)}><option value="">全部型態</option>{TYPES.map((t) => <option key={t} value={t}>{PROPERTY_TYPES[t]}</option>)}</select>
          <input className="input flex-1 min-w-[140px]" placeholder="路段或社區地址，例：南京東路三段" value={f.road} onChange={(e) => set('road', e.target.value)} />
        </div>
        <div className="flex gap-2 flex-wrap items-center text-sm">
          <span className="text-gray-500">坪數</span>
          <input className="input w-20" type="number" value={f.pingMin} onChange={(e) => set('pingMin', e.target.value)} placeholder="最小" />
          <span className="text-gray-400">～</span>
          <input className="input w-20" type="number" value={f.pingMax} onChange={(e) => set('pingMax', e.target.value)} placeholder="最大" />
          <span className="text-gray-500 ml-2">屋齡</span>
          <select className="input w-auto" value={f.ageMax} onChange={(e) => set('ageMax', e.target.value)}><option value="">不限</option><option value="5">5 年內</option><option value="10">10 年內</option><option value="20">20 年內</option><option value="30">30 年內</option></select>
          <span className="text-gray-500 ml-2">期間</span>
          <select className="input w-auto" value={f.months} onChange={(e) => set('months', e.target.value)}><option value="6">近半年</option><option value="12">近 1 年</option><option value="24">近 2 年</option><option value="36">近 3 年</option></select>
        </div>
      </div>

      {loading && !data ? <div className="text-sm text-gray-400">查詢中...</div> : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
            <Card label="成交筆數（排除特殊交易）" value={s.count.toLocaleString()} />
            <Card label="單價中位數" value={unitText(kind, s.median)} brand />
            <Card label="平均單價（去極端值）" value={unitText(kind, s.avg)} />
            <Card label="常見單價帶（中間 80%）" value={s.p10 ? `${unitText(kind, s.p10).replace(/ .*/, '')}～${unitText(kind, s.p90)}` : '—'} />
          </div>
          {s.byQuarter.length > 1 && (
            <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-3">
              <div className="text-sm font-semibold text-gray-700">每季單價中位數走勢</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={s.byQuarter.map((x: any) => ({ ...x, v: kind === 'SALE' ? +(x.median / 10000).toFixed(1) : x.median }))} margin={{ top: 10, right: 5, left: -15, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#f1f3f5" />
                  <XAxis dataKey="q" tick={{ fontSize: 11, fill: '#9aa3ad' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#9aa3ad' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v: number, _n, p: any) => [`${v} ${kind === 'SALE' ? '萬/坪' : '元/坪'}（${p.payload.count} 筆）`, '中位數']} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="v" fill="#1f4e79" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="text-xs text-gray-400 mb-1">最近 {data.rows.length} 筆明細{kind === 'SALE' ? '（總價含車位，單價依內政部公布，已扣除車位）' : ''}。標示「特殊交易」的（親友、員工、法拍…）不列入統計。</div>
          <RealPriceTable kind={kind} rows={data.rows} />
        </>
      )}
      {status && <p className="text-xs text-gray-400 mt-4">資料庫共 {total.toLocaleString()} 筆，最新成交日 {latest ? fmtDate(latest) : '—'}。資料來源：內政部不動產交易實價查詢服務網（開放資料）。</p>}
      {showImport && status && <ImportModal status={status} onClose={() => setShowImport(false)} onStarted={() => { setShowImport(false); loadStatus(); }} />}
    </Page>
  );
}

function Card({ label, value, brand }: { label: string; value: string; brand?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ${brand ? 'bg-brand text-white' : 'bg-white border border-gray-100'}`}>
      <div className={`text-xs ${brand ? 'text-white/70' : 'text-gray-400'}`}>{label}</div>
      <div className={`text-xl font-bold ${brand ? '' : 'text-gray-800'}`}>{value}</div>
    </div>
  );
}

function ImportModal({ status, onClose, onStarted }: { status: any; onClose: () => void; onStarted: () => void }) {
  const [cities, setCities] = useState<string[]>(status.configured.length ? status.configured : status.cities);
  const [seasons, setSeasons] = useState('8');
  const byCity = new Map<string, { SALE?: number; RENT?: number; max?: string }>();
  for (const c of status.counts) {
    const o = byCity.get(c.city) ?? {};
    o[c.kind as 'SALE' | 'RENT'] = c._count;
    if (!o.max || c._max.transDate > o.max) o.max = c._max.transDate;
    byCity.set(c.city, o);
  }
  async function start() {
    await api.post('/realprice/import', { cities, seasons: Number(seasons) });
    onStarted();
  }
  return (
    <Modal title="實價登錄資料管理" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-gray-500">選擇店家營業的縣市，系統會從內政部下載最近幾季的買賣與租賃成交資料（每季約 15MB，需要幾分鐘）。之後每月 2、12、22 日自動更新最近三季。</p>
        <Chips options={status.allCities.map((c: string) => [c, c])} value={cities} onChange={setCities} />
        <label className="text-sm text-gray-600 flex items-center gap-2">下載最近
          <select className="input w-auto" value={seasons} onChange={(e) => setSeasons(e.target.value)}><option value="4">4 季（1 年）</option><option value="8">8 季（2 年）</option><option value="12">12 季（3 年）</option></select>
        </label>
        {byCity.size > 0 && (
          <div className="text-xs bg-warm rounded-xl p-3 space-y-0.5">
            {[...byCity.entries()].map(([c, o]) => <div key={c} className="flex justify-between"><span>{c}</span><span className="text-gray-500">買賣 {(o.SALE ?? 0).toLocaleString()}・租賃 {(o.RENT ?? 0).toLocaleString()}・最新 {o.max ? fmtDate(o.max) : '—'}</span></div>)}
          </div>
        )}
        {status.job.finishedAt && <p className="text-xs text-gray-400">上次更新：{fmtDate(status.job.finishedAt, true)}，{status.job.step}{status.job.error ? `（${status.job.error}）` : ''}</p>}
        <div className="flex gap-2"><button onClick={onClose} className="btn-secondary flex-1">取消</button><button onClick={start} disabled={!cities.length || status.job.running} className="btn-primary flex-1 disabled:opacity-50">{status.job.running ? '更新中…' : '開始更新'}</button></div>
      </div>
    </Modal>
  );
}
