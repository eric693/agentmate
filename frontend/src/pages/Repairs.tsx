// 維修管理：報修 → 派工 → 完工 → 驗收 → 請款；物件清單、備品進出、統計圖表、公開報修連結
import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Pencil, Trash2, Printer, Link2, Copy, RefreshCw, ImagePlus, X, AlertTriangle, Wrench, Phone, MapPin, ExternalLink, Receipt,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import QRCode from 'qrcode';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Badge, Empty, ExportButton, Field, Modal, SearchInput, Toast, useDebounced, useToast } from '../components/ui';
import { fmtDate, money, toDateInput } from '../lib/labels';
import { exportXlsx } from '../lib/download';
import { shrinkImage } from '../lib/image';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';

export const REPAIR_STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待處理', cls: 'bg-red-50 text-red-600' },
  SCHEDULED: { label: '已派工', cls: 'bg-blue-100 text-blue-700' },
  IN_PROGRESS: { label: '處理中', cls: 'bg-amber-100 text-amber-700' },
  DONE: { label: '已完工', cls: 'bg-teal-100 text-teal-700' },
  ACCEPTED: { label: '已驗收', cls: 'bg-green-100 text-green-700' },
  CANCELLED: { label: '取消', cls: 'bg-gray-100 text-gray-400' },
};
const URGENCY: Record<string, { label: string; cls: string }> = {
  HIGH: { label: '高', cls: 'bg-red-500 text-white' },
  MID: { label: '中', cls: 'bg-amber-100 text-amber-700' },
  LOW: { label: '低', cls: 'bg-gray-100 text-gray-500' },
};
const OPEN = ['PENDING', 'SCHEDULED', 'IN_PROGRESS'];
const KIND: Record<string, string> = { LONG: '長租', DAILY: '日租' };
const C = { brand: '#1f4e79', light: '#7fa3c7', amber: '#e0a030', green: '#3a9d7a', red: '#c8553d', gray: '#a0aab4', teal: '#2f8f9d' };
const PALETTE = [C.brand, C.amber, C.green, C.red, C.light, C.teal, '#8a6fb0', C.gray, '#b5895a', '#5a7d9a', '#c27ba0', '#7a9a5a'];
const tip = { contentStyle: { borderRadius: 12, border: '1px solid #eef0f2', fontSize: 12 }, cursor: { fill: 'rgba(31,78,121,0.06)' } };
const axis = { tick: { fontSize: 11, fill: '#9aa3ad' }, axisLine: false, tickLine: false };

const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));
const isOverdue = (r: any) => OPEN.includes(r.status) && r.scheduledAt && new Date(r.scheduledAt) < new Date(new Date().toDateString());
const dayIso = (d: string) => (d ? new Date(`${d}T00:00:00+08:00`).toISOString() : null);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const where = (r: any) => [r.site?.name, r.location].filter(Boolean).join('・') || r.address || '—';

type Tab = 'cases' | 'stats' | 'sites' | 'spares';

export default function Repairs() {
  const [tab, setTab] = useState<Tab>('cases');
  const [kind, setKind] = useState('');
  const [sites, setSites] = useState<any[]>([]);
  const [opts, setOpts] = useState<{ trades: string[]; assignees: string[]; liabilities: string[] }>({ trades: [], assignees: [], liabilities: [] });
  const [link, setLink] = useState(false);
  const [toast, showToast] = useToast();

  function loadMeta() {
    api.get('/repairs/sites').then((r) => setSites(r.data)).catch(() => {});
    api.get('/repairs/options').then((r) => setOpts(r.data)).catch(() => {});
  }
  useEffect(loadMeta, []);

  return (
    <Page title="維修" sub="報修、派工、完工驗收、請款一條龍；房客可用報修連結自己報修"
      actions={<button onClick={() => setLink(true)} className="btn-secondary text-sm flex items-center gap-1.5"><Link2 className="w-4 h-4" />報修連結</button>}>
      <div className="flex flex-wrap gap-2 items-center mb-3">
        <div className="flex bg-white border border-gray-100 rounded-xl p-0.5">
          {([['cases', '案件'], ['stats', '統計'], ['sites', '物件'], ['spares', '備品']] as [Tab, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`text-sm px-3.5 py-1.5 rounded-lg ${tab === k ? 'bg-brand text-white' : 'text-gray-600'}`}>{l}</button>
          ))}
        </div>
        {tab !== 'spares' && (
          <div className="flex bg-white border border-gray-100 rounded-xl p-0.5 ml-auto sm:ml-0">
            {[['', '全部'], ['LONG', '長租'], ['DAILY', '日租']].map(([k, l]) => (
              <button key={k} onClick={() => setKind(k)} className={`text-sm px-3 py-1.5 rounded-lg ${kind === k ? 'bg-gray-800 text-white' : 'text-gray-600'}`}>{l}</button>
            ))}
          </div>
        )}
      </div>
      {tab === 'cases' && <Cases kind={kind} sites={sites} opts={opts} showToast={showToast} onChanged={loadMeta} />}
      {tab === 'stats' && <Stats kind={kind} sites={sites} />}
      {tab === 'sites' && <Sites kind={kind} sites={sites} onChanged={loadMeta} showToast={showToast} />}
      {tab === 'spares' && <Spares showToast={showToast} />}
      {link && <ReportLink onClose={() => setLink(false)} />}
      <Toast msg={toast} />
    </Page>
  );
}

// ───────────────────────── 案件 ─────────────────────────

function Cases({ kind, sites, opts, showToast, onChanged }: {
  kind: string; sites: any[]; opts: { trades: string[]; assignees: string[]; liabilities: string[] }; showToast: (m: string) => void; onChanged: () => void;
}) {
  const [list, setList] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [kpi, setKpi] = useState<any>(null);
  const [status, setStatus] = useState('open');
  const [siteId, setSiteId] = useState('');
  const [trade, setTrade] = useState('');
  const [assignee, setAssignee] = useState('');
  const [liability, setLiability] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const params = () => ({
    kind: kind || undefined, status: status || undefined, siteId: siteId || undefined, trade: trade || undefined, assignee: assignee || undefined,
    liability: liability || undefined, from: from || undefined, to: to || undefined, q: dq.trim() || undefined,
  });
  function load() {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params())) if (v) p.set(k, v);
    api.get(`/repairs?${p}`).then((r) => { setList(r.data); setTotal(Number(r.headers['x-total-count'] ?? r.data.length)); setLoaded(true); }).catch(() => {});
    const s = new URLSearchParams();
    if (kind) s.set('kind', kind);
    api.get(`/repairs/stats?${s}`).then((r) => setKpi(r.data.kpi)).catch(() => {});
  }
  useEffect(load, [kind, status, siteId, trade, assignee, liability, from, to, dq]);
  useEffect(() => { if (siteId && !sites.some((s) => s.id === siteId && (!kind || s.kind === kind))) setSiteId(''); }, [kind]);

  const changed = () => { load(); onChanged(); };
  const sitesOfKind = sites.filter((s) => !kind || s.kind === kind);
  const filtered = !!(siteId || trade || assignee || liability || from || to || dq);

  return (
    <>
      {kpi && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-3">
          <Kpi label="待處理" value={kpi.pending} tone={kpi.pending ? 'red' : undefined} onClick={() => setStatus('PENDING')} />
          <Kpi label="派工／處理中" value={kpi.inProgress} onClick={() => setStatus('open')} />
          <Kpi label="逾期未完工" value={kpi.overdue} tone={kpi.overdue ? 'red' : undefined} onClick={() => setStatus('overdue')} />
          <Kpi label="完工待驗收" value={kpi.unaccepted} tone={kpi.unaccepted ? 'amber' : undefined} onClick={() => setStatus('DONE')} />
          <Kpi label="本月完工" value={kpi.doneMonth} sub={`成本 ${money(kpi.costMonth)}`} onClick={() => setStatus('')} />
          <Kpi label="完工未請款" value={kpi.unbilled} tone={kpi.unbilled ? 'amber' : undefined} onClick={() => setStatus('unbilled')} />
        </div>
      )}
      <div className="flex gap-1 overflow-x-auto mb-2 pb-1">
        {[['open', '進行中'], ['PENDING', '待處理'], ['SCHEDULED', '已派工'], ['IN_PROGRESS', '處理中'], ['DONE', '待驗收'], ['ACCEPTED', '已驗收'],
          ['overdue', '逾期'], ['unbilled', '未請款'], ['CANCELLED', '取消'], ['', '全部']].map(([k, l]) => (
          <button key={k} onClick={() => setStatus(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${status === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{l}</button>
        ))}
      </div>
      <div className="flex gap-2 mb-3 flex-wrap items-center">
        <SearchInput value={q} onChange={setQ} placeholder="搜尋編號、地址、問題、通報人、師傅" />
        <select className="input w-auto" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
          <option value="">全部物件</option>{sitesOfKind.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className="input w-auto" value={trade} onChange={(e) => setTrade(e.target.value)}>
          <option value="">全部工種</option>{opts.trades.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select className="input w-auto" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">全部師傅</option>{opts.assignees.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select className="input w-auto" value={liability} onChange={(e) => setLiability(e.target.value)}>
          <option value="">費用歸屬</option>{opts.liabilities.map((t) => <option key={t}>{t}</option>)}<option value="none">未填</option>
        </select>
        <span className="flex items-center gap-1 text-xs text-gray-400">
          通報 <input type="date" className="input w-auto py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} />～
          <input type="date" className="input w-auto py-1.5" value={to} onChange={(e) => setTo(e.target.value)} />
        </span>
        {filtered && <button onClick={() => { setSiteId(''); setTrade(''); setAssignee(''); setLiability(''); setFrom(''); setTo(''); setQ(''); }} className="text-xs text-gray-400 hover:text-brand">清除篩選</button>}
        <div className="ml-auto flex gap-2">
          <ExportButton onExport={() => exportXlsx('/repairs/export.xlsx', params(), '維修案件')} />
          <button onClick={() => setEdit('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增報修</button>
        </div>
      </div>
      <div className="text-xs text-gray-400 mb-2">共 {total} 筆{total > list.length ? `（顯示最新 ${list.length} 筆，可用篩選縮小範圍）` : ''}</div>
      {!loaded ? null : list.length === 0 ? <Empty>{status === 'open' ? '目前沒有進行中的維修，按「新增報修」或把報修連結給房客' : '沒有符合條件的維修案件'}</Empty> : (
        <>
          {/* 桌機：表格 */}
          <div className="hidden md:block bg-white rounded-2xl border border-gray-100 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-gray-400 border-b border-gray-100">
                <tr className="text-left">
                  <th className="px-3 py-2 font-medium">編號</th><th className="px-2 py-2 font-medium">通報</th><th className="px-2 py-2 font-medium">物件／位置</th>
                  <th className="px-2 py-2 font-medium">問題</th><th className="px-2 py-2 font-medium">工種</th><th className="px-2 py-2 font-medium">師傅</th>
                  <th className="px-2 py-2 font-medium">預計</th><th className="px-2 py-2 font-medium">狀態</th><th className="px-3 py-2 font-medium text-right">成本／報價</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {list.map((r) => (
                  <tr key={r.id} onClick={() => setDetail(r.id)} className="hover:bg-warm/60 cursor-pointer align-top">
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-xs text-gray-500">{r.caseNo}</td>
                    <td className="px-2 py-2 whitespace-nowrap text-xs text-gray-500">{fmtDate(r.reportedAt)}</td>
                    <td className="px-2 py-2 max-w-[180px]"><div className="truncate text-gray-700">{where(r)}</div></td>
                    <td className="px-2 py-2 max-w-[320px]">
                      <div className="flex items-start gap-1">
                        {r.urgency === 'HIGH' && <Badge cls={URGENCY.HIGH.cls}>急</Badge>}
                        <span className="line-clamp-2 text-gray-700">{r.description}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-xs text-gray-500">{r.trade ?? '—'}</td>
                    <td className="px-2 py-2 max-w-[90px] truncate text-xs text-gray-500">{r.assignee ?? <span className="text-red-400">未派</span>}</td>
                    <td className={`px-2 py-2 whitespace-nowrap text-xs ${isOverdue(r) ? 'text-red-500 font-medium' : 'text-gray-500'}`}>{r.scheduledAt ? fmtDate(r.scheduledAt) : '—'}</td>
                    <td className="px-2 py-2 whitespace-nowrap"><Badge cls={REPAIR_STATUS[r.status]?.cls ?? ''}>{REPAIR_STATUS[r.status]?.label ?? r.status}</Badge>{r.billed && <span className="ml-1 text-[10px] text-green-600">已請款</span>}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs text-right text-gray-600">{num(r.cost) || num(r.quote) ? `${num(r.cost).toLocaleString()}／${num(r.quote).toLocaleString()}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* 手機：卡片 */}
          <div className="md:hidden space-y-2">
            {list.map((r) => (
              <button key={r.id} onClick={() => setDetail(r.id)} className="w-full text-left bg-white rounded-2xl border border-gray-100 p-3">
                <div className="flex items-center gap-1.5 text-xs text-gray-400">
                  <span className="font-mono">{r.caseNo}</span><span>{fmtDate(r.reportedAt)}</span>
                  {r.urgency === 'HIGH' && <Badge cls={URGENCY.HIGH.cls}>急</Badge>}
                  <span className="ml-auto"><Badge cls={REPAIR_STATUS[r.status]?.cls ?? ''}>{REPAIR_STATUS[r.status]?.label}</Badge></span>
                </div>
                <div className="text-sm text-gray-800 mt-1 line-clamp-2">{r.description}</div>
                <div className="text-xs text-gray-500 mt-1 flex flex-wrap gap-x-2">
                  <span>{where(r)}</span><span>{r.trade ?? ''}</span><span>{r.assignee ?? '未派工'}</span>
                  {r.scheduledAt && <span className={isOverdue(r) ? 'text-red-500' : ''}>預計 {fmtDate(r.scheduledAt)}</span>}
                </div>
              </button>
            ))}
          </div>
        </>
      )}
      {edit && <RepairForm r={edit === 'new' ? null : edit} defaultKind={kind} sites={sites} opts={opts}
        onClose={() => setEdit(null)} onSaved={(saved) => { setEdit(null); changed(); showToast(`已儲存 ${saved.caseNo}`); }} />}
      {detail && <RepairDetail id={detail} onClose={() => setDetail(null)} onChanged={changed} onEdit={(r) => { setDetail(null); setEdit(r); }} showToast={showToast} />}
    </>
  );
}

function Kpi({ label, value, sub, tone, onClick }: { label: string; value: number | string; sub?: string; tone?: 'red' | 'amber'; onClick?: () => void }) {
  const cls = tone === 'red' ? 'text-red-500' : tone === 'amber' ? 'text-amber-600' : 'text-gray-800';
  return (
    <button onClick={onClick} className="bg-white rounded-2xl border border-gray-100 px-3 py-2.5 text-left hover:border-brand/30">
      <div className="text-xs text-gray-400">{label}</div>
      <div className={`text-xl font-bold ${cls}`}>{value}</div>
      {sub && <div className="text-[11px] text-gray-400 truncate">{sub}</div>}
    </button>
  );
}

function PhotoField({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const add: string[] = [];
      for (const f of Array.from(files).slice(0, 10)) if (f.type.startsWith('image/')) add.push(await shrinkImage(f));
      onChange([...value, ...add]);
    } finally { setBusy(false); }
  }
  return (
    <Field label={label}>
      <div className="flex flex-wrap gap-2">
        {value.map((p, i) => (
          <div key={i} className="relative">
            {p.startsWith('data:') || p.startsWith('/uploads/')
              ? <img src={p} alt="" className="w-16 h-16 object-cover rounded-lg border border-gray-100" />
              : <a href={p} target="_blank" rel="noreferrer" className="w-16 h-16 rounded-lg border border-gray-100 bg-warm text-[10px] text-brand flex flex-col items-center justify-center gap-0.5"><ExternalLink className="w-4 h-4" />連結 {i + 1}</a>}
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 bg-white rounded-full shadow p-0.5 text-gray-500 hover:text-red-500" aria-label="移除"><X className="w-3 h-3" /></button>
          </div>
        ))}
        <label className="w-16 h-16 rounded-lg border border-dashed border-gray-200 flex flex-col items-center justify-center text-[10px] text-gray-400 cursor-pointer hover:border-brand hover:text-brand">
          <ImagePlus className="w-4 h-4" />{busy ? '處理中' : '加照片'}
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
        </label>
      </div>
      <div className="flex gap-2 mt-2">
        <input className="input text-xs" placeholder="或貼上雲端硬碟／影片連結" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" disabled={!/^https?:\/\//.test(url.trim())} onClick={() => { onChange([...value, url.trim()]); setUrl(''); }} className="btn-secondary text-xs whitespace-nowrap disabled:opacity-50">加入</button>
      </div>
    </Field>
  );
}

function RepairForm({ r, defaultKind, sites, opts, onClose, onSaved }: {
  r: any | null; defaultKind: string; sites: any[]; opts: { trades: string[]; assignees: string[]; liabilities: string[] }; onClose: () => void; onSaved: (r: any) => void;
}) {
  const d = (v: unknown) => (v ? toDateInput(new Date(v as string)) : '');
  const [f, setF] = useState({
    kind: r?.kind ?? (defaultKind || 'LONG'), siteId: r?.siteId ?? '', address: r?.address ?? '', location: r?.location ?? '',
    description: r?.description ?? '', urgency: r?.urgency ?? 'MID', reporter: r?.reporter ?? '', reporterPhone: r?.reporterPhone ?? '',
    trade: r?.trade ?? '', assignee: r?.assignee ?? '', assigneePhone: r?.assigneePhone ?? '', scheduledAt: d(r?.scheduledAt),
    status: r?.status ?? 'PENDING', reportedAt: d(r?.reportedAt) || toDateInput(new Date()), doneAt: d(r?.doneAt), result: r?.result ?? '',
    accepted: r?.accepted ?? false, liability: r?.liability ?? '', cost: r?.cost != null ? String(Number(r.cost)) : '',
    quote: r?.quote != null ? String(Number(r.quote)) : '', billed: r?.billed ?? false, note: r?.note ?? '',
  });
  const [photos, setPhotos] = useState<string[]>(r?.photos ?? []);
  const [donePhotos, setDonePhotos] = useState<string[]>(r?.donePhotos ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const site = sites.find((s) => s.id === f.siteId);
  const kindSites = sites.filter((s) => s.kind === f.kind);
  const showDone = ['DONE', 'ACCEPTED'].includes(f.status) || !!r?.doneAt;

  function pickSite(id: string) {
    const s = sites.find((x) => x.id === id);
    setF((p) => ({ ...p, siteId: id, address: s?.address ?? p.address }));
  }
  function pickAssignee(v: string) {
    set('assignee', v);
    if (v && f.status === 'PENDING') set('status', 'SCHEDULED');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const body = {
      ...f, siteId: f.siteId || null, scheduledAt: dayIso(f.scheduledAt), reportedAt: dayIso(f.reportedAt), doneAt: dayIso(f.doneAt),
      cost: f.cost || null, quote: f.quote || null, liability: f.liability || null, trade: f.trade || null, photos, donePhotos,
    };
    try {
      const { data } = r ? await api.put(`/repairs/${r.id}`, body) : await api.post('/repairs', body);
      onSaved(data);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    } finally { setBusy(false); }
  }

  return (
    <Modal title={r ? `修改 ${r.caseNo}` : '新增報修'} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4">
        <section className="space-y-3">
          <div className="text-xs font-semibold text-gray-400">報修內容</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="長租／日租"><select className="input" value={f.kind} disabled={!!r} onChange={(e) => setF((p) => ({ ...p, kind: e.target.value, siteId: '' }))}><option value="LONG">長租</option><option value="DAILY">日租</option></select></Field>
            <Field label="物件"><select className="input" value={f.siteId} onChange={(e) => pickSite(e.target.value)}><option value="">（不在清單）</option>{kindSites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="房號／位置">
              <input className="input" list="repair-rooms" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="3F Room B、公共區域" />
              <datalist id="repair-rooms">{(site?.rooms ?? []).map((x: string) => <option key={x} value={x} />)}<option value="公共區域" /><option value="整層" /></datalist>
            </Field>
            <Field label="通報日期"><input className="input" type="date" value={f.reportedAt} onChange={(e) => set('reportedAt', e.target.value)} /></Field>
          </div>
          <Field label="維修地址"><input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
          <Field label="問題描述"><textarea className="input min-h-[70px]" value={f.description} onChange={(e) => set('description', e.target.value)} required placeholder="例：浴室水龍頭漏水、冷氣不冷" /></Field>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="緊急程度"><select className="input" value={f.urgency} onChange={(e) => set('urgency', e.target.value)}>{Object.entries(URGENCY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
            <Field label="工種"><select className="input" value={f.trade} onChange={(e) => set('trade', e.target.value)}><option value="">未分類</option>{opts.trades.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="通報人"><input className="input" value={f.reporter} onChange={(e) => set('reporter', e.target.value)} /></Field>
            <Field label="通報人／驗收人電話"><input className="input" value={f.reporterPhone} onChange={(e) => set('reporterPhone', e.target.value)} /></Field>
          </div>
          <PhotoField label="報修照片／影片" value={photos} onChange={setPhotos} />
        </section>
        <section className="space-y-3 border-t border-gray-100 pt-3">
          <div className="text-xs font-semibold text-gray-400">派工</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="維修人員">
              <input className="input" list="repair-assignees" value={f.assignee} onChange={(e) => pickAssignee(e.target.value)} />
              <datalist id="repair-assignees">{opts.assignees.map((x) => <option key={x} value={x} />)}</datalist>
            </Field>
            <Field label="維修人員電話"><input className="input" value={f.assigneePhone} onChange={(e) => set('assigneePhone', e.target.value)} /></Field>
            <Field label="預計維修日"><input className="input" type="date" value={f.scheduledAt} onChange={(e) => set('scheduledAt', e.target.value)} /></Field>
            <Field label="狀態"><select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{Object.entries(REPAIR_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
          </div>
        </section>
        {showDone && (
          <section className="space-y-3 border-t border-gray-100 pt-3">
            <div className="text-xs font-semibold text-gray-400">完工與請款</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Field label="實際完成日"><input className="input" type="date" value={f.doneAt} onChange={(e) => set('doneAt', e.target.value)} /></Field>
              <Field label="費用歸屬"><select className="input" value={f.liability} onChange={(e) => set('liability', e.target.value)}><option value="">未填</option>{opts.liabilities.map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="內部成本"><input className="input" type="number" min="0" value={f.cost} onChange={(e) => set('cost', e.target.value)} /></Field>
              <Field label="外部報價"><input className="input" type="number" min="0" value={f.quote} onChange={(e) => set('quote', e.target.value)} /></Field>
            </div>
            <Field label="維修結果說明"><textarea className="input min-h-[60px]" value={f.result} onChange={(e) => set('result', e.target.value)} /></Field>
            <PhotoField label="完工照片／影片" value={donePhotos} onChange={setDonePhotos} />
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.accepted} onChange={(e) => set('accepted', e.target.checked)} />管理單位已驗收</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.billed} onChange={(e) => set('billed', e.target.checked)} />已請款</label>
            </div>
          </section>
        )}
        <Field label="備註"><textarea className="input min-h-[50px]" value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="flex gap-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button disabled={busy} className="btn-primary flex-1 disabled:opacity-60">{busy ? '儲存中…' : '儲存'}</button></div>
      </form>
    </Modal>
  );
}

function Photos({ list }: { list: string[] }) {
  if (!list?.length) return <span className="text-gray-400">無</span>;
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((p, i) => p.startsWith('/uploads/')
        ? <a key={i} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="w-20 h-20 object-cover rounded-lg border border-gray-100" /></a>
        : <a key={i} href={p} target="_blank" rel="noreferrer" className="text-xs text-brand bg-warm rounded-lg px-2 py-1 flex items-center gap-1"><ExternalLink className="w-3 h-3" />{/drive\.google/.test(p) ? '雲端' : '連結'} {i + 1}</a>)}
    </div>
  );
}

function RepairDetail({ id, onClose, onChanged, onEdit, showToast }: { id: string; onClose: () => void; onChanged: () => void; onEdit: (r: any) => void; showToast: (m: string) => void }) {
  const { user } = useAuth();
  const [r, setR] = useState<any>(null);
  const [bill, setBill] = useState(false);
  function load() { api.get(`/repairs/${id}`).then((x) => setR(x.data)).catch(() => onClose()); }
  useEffect(load, [id]);
  if (!r) return null;

  async function quick(body: Record<string, unknown>, msg: string) {
    await api.put(`/repairs/${r.id}`, body);
    load();
    onChanged();
    showToast(msg);
  }
  async function remove() {
    if (!confirm(`刪除維修案件 ${r.caseNo}？`)) return;
    await api.delete(`/repairs/${r.id}`);
    onChanged();
    onClose();
  }
  const row = (label: string, v: React.ReactNode) => (
    <div className="flex gap-3 py-1"><div className="w-20 shrink-0 text-xs text-gray-400 pt-0.5">{label}</div><div className="flex-1 text-sm text-gray-700 whitespace-pre-wrap break-words">{v || <span className="text-gray-300">—</span>}</div></div>
  );

  return (
    <Modal title={`維修 ${r.caseNo}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge cls={REPAIR_STATUS[r.status]?.cls ?? ''}>{REPAIR_STATUS[r.status]?.label}</Badge>
          <Badge cls={URGENCY[r.urgency]?.cls ?? ''}>緊急：{URGENCY[r.urgency]?.label}</Badge>
          <span className="text-xs text-gray-400">{KIND[r.kind]}・{r.source ?? ''}・通報 {fmtDate(r.reportedAt)}</span>
          {isOverdue(r) && <span className="text-xs text-red-500 flex items-center gap-0.5"><AlertTriangle className="w-3.5 h-3.5" />已過預計維修日</span>}
          <div className="ml-auto flex gap-1">
            <button onClick={() => printWorkOrder(r)} className="btn-secondary text-xs flex items-center gap-1"><Printer className="w-3.5 h-3.5" />派工單</button>
            <button onClick={() => setBill(true)} className="btn-secondary text-xs flex items-center gap-1"><Receipt className="w-3.5 h-3.5" />請款單</button>
            <button onClick={() => onEdit(r)} className="btn-secondary text-xs flex items-center gap-1"><Pencil className="w-3.5 h-3.5" />修改</button>
          </div>
        </div>
        <div className="text-base text-gray-800 whitespace-pre-wrap">{r.description}</div>
        <div className="grid sm:grid-cols-2 gap-x-6">
          <div>
            {row('物件', <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-gray-400" />{where(r)}</span>)}
            {row('地址', r.address)}
            {row('工種', r.trade)}
            {row('通報人', <>{r.reporter}{r.reporterPhone && <a href={`tel:${r.reporterPhone.split(/\s/)[0]}`} className="ml-2 text-brand inline-flex items-center gap-0.5"><Phone className="w-3 h-3" />{r.reporterPhone}</a>}</>)}
          </div>
          <div>
            {row('維修人員', <>{r.assignee}{r.assigneePhone && <a href={`tel:${r.assigneePhone.split(/\s/)[0]}`} className="ml-2 text-brand inline-flex items-center gap-0.5"><Phone className="w-3 h-3" />{r.assigneePhone}</a>}</>)}
            {row('預計維修', r.scheduledAt ? fmtDate(r.scheduledAt) : null)}
            {row('完成日', r.doneAt ? fmtDate(r.doneAt) : null)}
            {row('費用歸屬', r.liability)}
            {row('成本／報價', num(r.cost) || num(r.quote) ? `${money(r.cost)}／${money(r.quote)}` : null)}
          </div>
        </div>
        {row('維修結果', r.result)}
        {row('報修照片', <Photos list={r.photos} />)}
        {row('完工照片', <Photos list={r.donePhotos} />)}
        {row('驗收／請款', `${r.accepted ? '已驗收' : '未驗收'}・${r.billed ? `已請款${r.billedAt ? `（${fmtDate(r.billedAt)}）` : ''}` : '未請款'}`)}
        {row('備註', r.note)}
        <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
          {r.status === 'PENDING' && <button onClick={() => onEdit(r)} className="btn-primary text-sm flex items-center gap-1"><Wrench className="w-4 h-4" />派工</button>}
          {(r.status === 'SCHEDULED') && <button onClick={() => quick({ status: 'IN_PROGRESS' }, '已改為處理中')} className="btn-secondary text-sm">開始處理</button>}
          {OPEN.includes(r.status) && <button onClick={() => onEdit({ ...r, status: 'DONE' })} className="btn-primary text-sm">回報完工</button>}
          {r.status === 'DONE' && <button onClick={() => quick({ status: 'ACCEPTED', accepted: true }, '已驗收')} className="btn-primary text-sm">驗收通過</button>}
          {['DONE', 'ACCEPTED'].includes(r.status) && !r.billed && <button onClick={() => quick({ billed: true }, '已標記請款')} className="btn-secondary text-sm">標記已請款</button>}
          {OPEN.includes(r.status) && <button onClick={() => { if (confirm('取消這張維修單？')) quick({ status: 'CANCELLED' }, '已取消'); }} className="btn-secondary text-sm text-gray-500">取消案件</button>}
          {r.status === 'CANCELLED' && <button onClick={() => quick({ status: 'PENDING' }, '已重新開啟')} className="btn-secondary text-sm">重新開啟</button>}
          {isAdmin(user) && <button onClick={remove} className="ml-auto text-xs text-gray-400 hover:text-red-500 flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" />刪除</button>}
        </div>
      </div>
      {bill && <BillModal r={r} onClose={() => setBill(false)} onSaved={() => { load(); onChanged(); }} />}
    </Modal>
  );
}

// ───────────────────────── 列印：派工單／請款單 ─────────────────────────

function printDoc(title: string, body: string) {
  const w = window.open('', '_blank');
  if (!w) { alert('瀏覽器擋住了彈出視窗，請允許後再試'); return; }
  w.document.write(`<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;color:#222;margin:0;padding:28px;font-size:13px}
    h1{text-align:center;font-size:22px;margin:0 0 4px}.sub{text-align:center;color:#666;margin-bottom:16px}
    table{width:100%;border-collapse:collapse;margin-bottom:12px}td,th{border:1px solid #888;padding:7px 8px;vertical-align:top;text-align:left}
    th{background:#f1f4f8;width:110px;font-weight:600}.blank{height:70px}.sign td{height:80px;text-align:center;vertical-align:bottom;color:#666}
    .items th{width:auto;text-align:center}.r{text-align:right}.c{text-align:center}.total{font-size:16px;font-weight:700}
    @media print{body{padding:0}.noprint{display:none}}
  </style></head><body>${body}<p class="noprint" style="text-align:center;margin-top:20px"><button onclick="print()" style="font-size:15px;padding:8px 20px">列印</button></p></body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 300);
}

function printWorkOrder(r: any) {
  const tr = (k: string, v: unknown) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`;
  printDoc(`派工單 ${r.caseNo}`, `
    <h1>維修派工單</h1><div class="sub">案件編號 ${esc(r.caseNo)}・派工日期 ${esc(fmtDate(new Date().toISOString()))}</div>
    <table>
      ${tr('維修地址', [r.address, r.location].filter(Boolean).join('　'))}
      ${tr('物件', r.site?.name ?? '')}${tr('工種', r.trade ?? '')}
      ${tr('問題描述', r.description)}${tr('緊急程度', URGENCY[r.urgency]?.label ?? '')}
      ${tr('通報人／驗收人', [r.reporter, r.reporterPhone].filter(Boolean).join('　'))}
      ${tr('指派維修人員', r.assignee ?? '')}${tr('聯絡方式', r.assigneePhone ?? '')}
      ${tr('預計維修日', r.scheduledAt ? fmtDate(r.scheduledAt) : '')}
    </table>
    <table>
      <tr><th>師傅現場回報紀錄</th><td class="blank"></td></tr>
      <tr><th>現場查驗實際狀況</th><td class="blank"></td></tr>
      <tr><th>更換零件或處置</th><td class="blank"></td></tr>
      <tr><th>完工日期</th><td></td></tr>
    </table>
    <table class="sign"><tr><td>師傅簽名</td><td>驗收人簽名</td></tr></table>`);
}

type BillItem = { item: string; qty: number | string; unit: string; price: number | string; note: string };

function BillModal({ r, onClose, onSaved }: { r: any; onClose: () => void; onSaved: () => void }) {
  const init: BillItem[] = Array.isArray(r.billItems) && r.billItems.length
    ? r.billItems
    : [{ item: r.result || r.description, qty: 1, unit: '式', price: num(r.quote) || num(r.cost) || '', note: '' }];
  const [items, setItems] = useState<BillItem[]>(init);
  const total = items.reduce((s, i) => s + num(i.qty) * num(i.price), 0);
  const upd = (i: number, k: keyof BillItem, v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  async function save(print: boolean) {
    await api.put(`/repairs/${r.id}`, { billItems: items.filter((i) => String(i.item).trim()) });
    onSaved();
    if (print) {
      const rows = items.filter((i) => String(i.item).trim()).map((i, n) => `<tr><td class="c">${n + 1}</td><td>${esc(i.item)}</td><td class="c">${esc(i.qty)}</td><td class="c">${esc(i.unit)}</td>
        <td class="r">${num(i.price).toLocaleString()}</td><td class="r">${(num(i.qty) * num(i.price)).toLocaleString()}</td><td>${esc(i.note)}</td></tr>`).join('');
      printDoc(`請款單 ${r.caseNo}`, `
        <h1>維修請款單</h1><div class="sub">案件編號 ${esc(r.caseNo)}・請款日期 ${esc(fmtDate(new Date().toISOString()))}</div>
        <table>
          <tr><th>維修地址</th><td colspan="3">${esc([r.address, r.location].filter(Boolean).join('　'))}</td></tr>
          <tr><th>責任歸屬</th><td>${esc(r.liability ?? '')}</td><th>完工日期</th><td>${esc(r.doneAt ? fmtDate(r.doneAt) : '')}</td></tr>
          <tr><th>負責維修人員</th><td colspan="3">${esc(r.assignee ?? '')}</td></tr>
        </table>
        <table class="items"><tr><th>項次</th><th>維修項目明細描述</th><th>數量</th><th>單位</th><th>單價</th><th>小計</th><th>備註</th></tr>${rows}
          <tr><td colspan="5" class="r total">總計請款金額</td><td class="r total">NT$ ${total.toLocaleString()}</td><td></td></tr></table>
        <table class="sign"><tr><td>經辦公務師傅</td><td>物業主管審核</td><td>老闆／財務覆核</td></tr></table>`);
    }
    onClose();
  }

  return (
    <Modal title={`請款單 ${r.caseNo}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="text-xs text-gray-500">{where(r)}・{r.liability ?? '費用歸屬未填'}・{r.assignee ?? ''}</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead className="text-xs text-gray-400"><tr className="text-left"><th className="py-1">項目明細</th><th className="w-16">數量</th><th className="w-16">單位</th><th className="w-24">單價</th><th className="w-24 text-right">小計</th><th>備註</th><th className="w-6" /></tr></thead>
            <tbody>
              {items.map((i, n) => (
                <tr key={n}>
                  <td className="pr-1 py-1"><input className="input py-1.5" value={i.item} onChange={(e) => upd(n, 'item', e.target.value)} /></td>
                  <td className="pr-1"><input className="input py-1.5" type="number" min="0" step="any" value={i.qty} onChange={(e) => upd(n, 'qty', e.target.value)} /></td>
                  <td className="pr-1"><input className="input py-1.5" value={i.unit} onChange={(e) => upd(n, 'unit', e.target.value)} /></td>
                  <td className="pr-1"><input className="input py-1.5" type="number" min="0" value={i.price} onChange={(e) => upd(n, 'price', e.target.value)} /></td>
                  <td className="text-right pr-2 text-gray-600">{(num(i.qty) * num(i.price)).toLocaleString()}</td>
                  <td className="pr-1"><input className="input py-1.5" value={i.note} onChange={(e) => upd(n, 'note', e.target.value)} /></td>
                  <td><button onClick={() => setItems(items.filter((_, j) => j !== n))} className="text-gray-400 hover:text-red-500" aria-label="刪除"><X className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button onClick={() => setItems([...items, { item: '', qty: 1, unit: '式', price: '', note: '' }])} className="text-sm text-brand flex items-center gap-1"><Plus className="w-4 h-4" />加一列</button>
        <div className="text-right font-bold text-gray-800">總計 NT${total.toLocaleString()}</div>
        <div className="flex gap-2"><button onClick={() => save(false)} className="btn-secondary flex-1">只儲存</button><button onClick={() => save(true)} className="btn-primary flex-1 flex items-center justify-center gap-1"><Printer className="w-4 h-4" />儲存並列印</button></div>
      </div>
    </Modal>
  );
}

// ───────────────────────── 統計 ─────────────────────────

function ChartBox({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="font-semibold text-gray-700 text-sm">{title}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
      <div className="mt-2">{children}</div>
    </div>
  );
}

function HBar({ data, color = C.brand }: { data: { name: string; value: number }[]; color?: string }) {
  if (!data.length) return <div className="h-[160px] flex items-center justify-center text-xs text-gray-400">沒有資料</div>;
  return (
    <ResponsiveContainer width="100%" height={Math.max(140, data.length * 28 + 20)}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="name" width={110} {...axis} tickFormatter={(v: string) => (v.length > 9 ? `${v.slice(0, 9)}…` : v)} />
        <Tooltip {...tip} formatter={(v: number) => [`${v} 件`, '案件']} />
        <Bar dataKey="value" fill={color} radius={[0, 6, 6, 0]} barSize={16} label={{ position: 'right', fontSize: 11, fill: '#6b7280' }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Stats({ kind, sites }: { kind: string; sites: any[] }) {
  const [s, setS] = useState<any>(null);
  const [siteId, setSiteId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => {
    const p = new URLSearchParams();
    if (kind) p.set('kind', kind);
    if (siteId) p.set('siteId', siteId);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    api.get(`/repairs/stats?${p}`).then((r) => setS(r.data)).catch(() => {});
  }, [kind, siteId, from, to]);
  if (!s) return null;
  const k = s.kpi;
  const liab = s.byLiability.filter((x: any) => x.value > 0);
  const liabTotal = liab.reduce((t: number, x: any) => t + x.value, 0);
  return (
    <div className="space-y-3">
      <div className="flex gap-2 flex-wrap items-center">
        <select className="input w-auto" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
          <option value="">全部物件</option>{sites.filter((x) => !kind || x.kind === kind).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <span className="flex items-center gap-1 text-xs text-gray-400">通報 <input type="date" className="input w-auto py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} />～<input type="date" className="input w-auto py-1.5" value={to} onChange={(e) => setTo(e.target.value)} /></span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <Kpi label="案件數（不含取消）" value={k.total} />
        <Kpi label="進行中" value={k.pending + k.inProgress} sub={`高急迫 ${k.highOpen}`} tone={k.highOpen ? 'red' : undefined} />
        <Kpi label="平均處理天數" value={k.avgDays ?? '—'} sub="通報 → 完工" />
        <Kpi label="內部成本合計" value={money(k.costTotal)} />
        <Kpi label="外部報價合計" value={money(k.quoteTotal)} sub={k.quoteTotal ? `差額 ${money(k.quoteTotal - k.costTotal)}` : undefined} />
        <Kpi label="完工未請款" value={k.unbilled} tone={k.unbilled ? 'amber' : undefined} />
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        <ChartBox title="每月案件量" sub="通報件數與完工件數（近 12 個月）">
          {s.monthly.length === 0 ? <div className="h-[220px] flex items-center justify-center text-xs text-gray-400">沒有資料</div> : (
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={s.monthly} margin={{ left: -16, right: 8 }}>
                <CartesianGrid vertical={false} stroke="#f1f3f5" />
                <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => `${Number(v.slice(5))}月`} />
                <YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="reported" name="通報" fill={C.light} radius={[6, 6, 0, 0]} barSize={18} />
                <Line dataKey="done" name="完工" stroke={C.brand} strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </ChartBox>
        <ChartBox title="每月維修費用" sub="依完工月份：內部成本 vs 外部報價">
          {s.monthly.length === 0 ? <div className="h-[220px] flex items-center justify-center text-xs text-gray-400">沒有資料</div> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={s.monthly} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} stroke="#f1f3f5" />
                <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => `${Number(v.slice(5))}月`} />
                <YAxis {...axis} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                <Tooltip {...tip} formatter={(v: number) => `NT$${v.toLocaleString()}`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="cost" name="內部成本" fill={C.brand} radius={[6, 6, 0, 0]} barSize={14} />
                <Bar dataKey="quote" name="外部報價" fill={C.amber} radius={[6, 6, 0, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartBox>
        <ChartBox title="工種分布"><HBar data={s.byTrade} /></ChartBox>
        <ChartBox title="費用責任歸屬">
          {liabTotal === 0 ? <div className="h-[180px] flex items-center justify-center text-xs text-gray-400">沒有資料</div> : (
            <div className="flex items-center gap-3">
              <div className="w-[160px] h-[160px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={liab} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={2} stroke="none">
                      {liab.map((x: any, i: number) => <Cell key={i} fill={x.name === '未填' ? '#d5dae0' : PALETTE[i % PALETTE.length]} />)}
                    </Pie>
                    <Tooltip {...tip} formatter={(v: number) => `${v} 件`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 space-y-1 text-xs">
                {liab.map((x: any, i: number) => (
                  <div key={x.name} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: x.name === '未填' ? '#d5dae0' : PALETTE[i % PALETTE.length] }} />
                    <span className="flex-1 text-gray-600 truncate">{x.name}</span>
                    <span className="text-gray-800 font-medium">{x.value}</span>
                    <span className="text-gray-400 w-9 text-right">{Math.round((x.value / liabTotal) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartBox>
        <ChartBox title="報修最多的物件" sub="前 10 名"><HBar data={s.bySite} color={C.teal} /></ChartBox>
        <ChartBox title="維修人員案件量" sub="前 10 名"><HBar data={s.byAssignee} color={C.green} /></ChartBox>
      </div>
    </div>
  );
}

// ───────────────────────── 物件 ─────────────────────────

function Sites({ kind, sites, onChanged, showToast }: { kind: string; sites: any[]; onChanged: () => void; showToast: (m: string) => void }) {
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const list = sites.filter((s) => !kind || s.kind === kind);
  async function remove(s: any) {
    if (!confirm(`刪除物件「${s.name}」？維修案件會保留（只是不再連到這個物件）`)) return;
    await api.delete(`/repairs/sites/${s.id}`);
    onChanged();
  }
  return (
    <>
      <div className="flex justify-between items-center mb-3">
        <div className="text-xs text-gray-400">報修時可直接選物件、房號，地址會自動帶入</div>
        <button onClick={() => setEdit('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增物件</button>
      </div>
      {list.length === 0 ? <Empty>還沒有物件</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => (
            <div key={s.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-col">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <div className="font-semibold text-gray-800">{s.name} <span className="text-xs font-normal text-gray-400">{KIND[s.kind]}</span></div>
                  <div className="text-xs text-gray-500">{s.address ?? '未填地址'}</div>
                </div>
                {s.openCount > 0 && <Badge cls="bg-red-50 text-red-600">進行中 {s.openCount}</Badge>}
              </div>
              {s.rooms.length > 0 && <div className="flex flex-wrap gap-1 mt-2">{s.rooms.map((r: string) => <span key={r} className="text-[11px] bg-warm text-gray-600 rounded px-1.5 py-0.5">{r}</span>)}</div>}
              <div className="flex items-center gap-1 mt-auto pt-2">
                <span className="text-xs text-gray-400 flex-1">累計維修 {s._count?.cases ?? 0} 件</span>
                <button onClick={() => setEdit(s)} className="p-1 text-gray-400 hover:text-brand" title="修改"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(s)} className="p-1 text-gray-400 hover:text-red-500" title="刪除"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <SiteForm s={edit === 'new' ? null : edit} defaultKind={kind} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); onChanged(); showToast('已儲存'); }} />}
    </>
  );
}

function SiteForm({ s, defaultKind, onClose, onSaved }: { s: any | null; defaultKind: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ kind: s?.kind ?? (defaultKind || 'LONG'), name: s?.name ?? '', address: s?.address ?? '', rooms: (s?.rooms ?? []).join('\n'), note: s?.note ?? '' });
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      s ? await api.put(`/repairs/sites/${s.id}`, f) : await api.post('/repairs/sites', f);
      onSaved();
    } catch (e: any) { setErr(e.response?.data?.error ?? '儲存失敗'); }
  }
  return (
    <Modal title={s ? `修改物件 ${s.name}` : '新增物件'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="類型"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="LONG">長租</option><option value="DAILY">日租</option></select></Field>
          <Field label="物件簡稱" className="col-span-2"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        </div>
        <Field label="完整地址"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="房間（一行一間）"><textarea className="input min-h-[100px]" value={f.rooms} onChange={(e) => setF({ ...f, rooms: e.target.value })} placeholder={'3F Room A\n3F Room B'} /></Field>
        <Field label="備註"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="flex gap-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button className="btn-primary flex-1">儲存</button></div>
      </form>
    </Modal>
  );
}

// ───────────────────────── 備品 ─────────────────────────

function Spares({ showToast }: { showToast: (m: string) => void }) {
  const [data, setData] = useState<{ logs: any[]; stock: any[] }>({ logs: [], stock: [] });
  const [view, setView] = useState<'stock' | 'logs'>('stock');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [edit, setEdit] = useState<any | null>(null);
  function load() { api.get(`/repairs/spares${dq.trim() ? `?q=${encodeURIComponent(dq.trim())}` : ''}`).then((r) => setData(r.data)).catch(() => {}); }
  useEffect(load, [dq]);
  const stock = useMemo(() => data.stock.filter((s) => !dq.trim() || `${s.name}${s.category ?? ''}`.includes(dq.trim())), [data.stock, dq]);
  const cats = useMemo(() => [...new Set(data.stock.map((s) => s.category).filter(Boolean))] as string[], [data.stock]);
  async function remove(l: any) {
    if (!confirm(`刪除備品紀錄「${l.name}」？`)) return;
    await api.delete(`/repairs/spares/${l.id}`);
    load();
  }
  return (
    <>
      <div className="flex gap-2 mb-3 flex-wrap items-center">
        <div className="flex bg-white border border-gray-100 rounded-xl p-0.5">
          {[['stock', '庫存總覽'], ['logs', '進出紀錄']].map(([k, l]) => (
            <button key={k} onClick={() => setView(k as 'stock' | 'logs')} className={`text-sm px-3 py-1.5 rounded-lg ${view === k ? 'bg-gray-800 text-white' : 'text-gray-600'}`}>{l}</button>
          ))}
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="搜尋品名、分類、領用人、案件編號" />
        <div className="ml-auto flex gap-2">
          <button onClick={() => setEdit({ type: 'OUT' })} className="btn-secondary text-sm">領用</button>
          <button onClick={() => setEdit({ type: 'IN' })} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />入庫</button>
        </div>
      </div>
      {view === 'stock' ? (stock.length === 0 ? <Empty>還沒有備品</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-400 border-b border-gray-100"><tr className="text-left"><th className="px-3 py-2 font-medium">分類</th><th className="px-2 py-2 font-medium">品名</th><th className="px-2 py-2 font-medium text-right">入庫</th><th className="px-2 py-2 font-medium text-right">領用</th><th className="px-2 py-2 font-medium text-right">庫存</th><th className="px-3 py-2 font-medium text-right">入庫金額</th></tr></thead>
            <tbody className="divide-y divide-gray-50">
              {stock.map((s) => (
                <tr key={`${s.category}|${s.name}`}>
                  <td className="px-3 py-2 text-xs text-gray-500">{s.category ?? '—'}</td><td className="px-2 py-2 text-gray-700">{s.name}</td>
                  <td className="px-2 py-2 text-right text-gray-500">{s.inQty}</td><td className="px-2 py-2 text-right text-gray-500">{s.outQty}</td>
                  <td className={`px-2 py-2 text-right font-semibold ${s.qty <= 0 ? 'text-red-500' : 'text-gray-800'}`}>{s.qty}</td>
                  <td className="px-3 py-2 text-right text-xs text-gray-500">{s.value ? money(s.value) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )) : (data.logs.length === 0 ? <Empty>沒有進出紀錄</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="text-xs text-gray-400 border-b border-gray-100"><tr className="text-left"><th className="px-3 py-2 font-medium">日期</th><th className="px-2 py-2 font-medium">類型</th><th className="px-2 py-2 font-medium">品名</th><th className="px-2 py-2 font-medium text-right">數量</th><th className="px-2 py-2 font-medium text-right">單價</th><th className="px-2 py-2 font-medium">領用人／位置</th><th className="px-2 py-2 font-medium">案件</th><th className="w-14" /></tr></thead>
            <tbody className="divide-y divide-gray-50">
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{fmtDate(l.date)}</td>
                  <td className="px-2 py-2"><Badge cls={l.type === 'OUT' ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}>{l.type === 'OUT' ? '領用' : '入庫'}</Badge></td>
                  <td className="px-2 py-2 text-gray-700">{l.name}<div className="text-[11px] text-gray-400">{l.category}</div></td>
                  <td className="px-2 py-2 text-right">{l.qty}</td>
                  <td className="px-2 py-2 text-right text-xs text-gray-500">{l.unitPrice != null ? num(l.unitPrice).toLocaleString() : '—'}</td>
                  <td className="px-2 py-2 text-xs text-gray-500">{[l.taker, l.location].filter(Boolean).join('・') || '—'}</td>
                  <td className="px-2 py-2 text-xs font-mono text-gray-500">{l.caseNo ?? ''}</td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <button onClick={() => setEdit(l)} className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => remove(l)} className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {edit && <SpareForm l={edit} cats={cats} names={data.stock.map((s) => s.name)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); showToast('已儲存'); }} />}
    </>
  );
}

function SpareForm({ l, cats, names, onClose, onSaved }: { l: any; cats: string[]; names: string[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    type: l.type ?? 'IN', name: l.name ?? '', category: l.category ?? '', qty: String(l.qty ?? 1), unitPrice: l.unitPrice != null ? String(Number(l.unitPrice)) : '',
    date: l.date ? toDateInput(new Date(l.date)) : toDateInput(new Date()), taker: l.taker ?? '', location: l.location ?? '', caseNo: l.caseNo ?? '', note: l.note ?? '',
  });
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = { ...f, date: dayIso(f.date), unitPrice: f.unitPrice || null };
    l.id ? await api.put(`/repairs/spares/${l.id}`, body) : await api.post('/repairs/spares', body);
    onSaved();
  }
  return (
    <Modal title={l.id ? '修改備品紀錄' : f.type === 'OUT' ? '備品領用' : '備品入庫'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="類型"><select className="input" value={f.type} onChange={(e) => set('type', e.target.value)}><option value="IN">入庫</option><option value="OUT">領用</option></select></Field>
          <Field label="日期"><input className="input" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="品名"><input className="input" list="spare-names" value={f.name} onChange={(e) => set('name', e.target.value)} required /><datalist id="spare-names">{[...new Set(names)].map((n) => <option key={n} value={n} />)}</datalist></Field>
          <Field label="分類"><input className="input" list="spare-cats" value={f.category} onChange={(e) => set('category', e.target.value)} /><datalist id="spare-cats">{cats.map((n) => <option key={n} value={n} />)}</datalist></Field>
          <Field label="數量"><input className="input" type="number" min="0" value={f.qty} onChange={(e) => set('qty', e.target.value)} /></Field>
          <Field label="單價"><input className="input" type="number" min="0" value={f.unitPrice} onChange={(e) => set('unitPrice', e.target.value)} /></Field>
          {f.type === 'OUT' && <>
            <Field label="領用人"><input className="input" value={f.taker} onChange={(e) => set('taker', e.target.value)} /></Field>
            <Field label="使用位置"><input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
            <Field label="關聯案件編號"><input className="input" value={f.caseNo} onChange={(e) => set('caseNo', e.target.value)} placeholder="長-0123" /></Field>
          </>}
        </div>
        <Field label="備註"><input className="input" value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
        <div className="flex gap-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button className="btn-primary flex-1">儲存</button></div>
      </form>
    </Modal>
  );
}

// ───────────────────────── 報修連結 ─────────────────────────

function ReportLink({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  useEffect(() => { api.get('/repairs/report-link').then((r) => setToken(r.data.token)).catch(() => setToken(null)); }, []);
  const url = token ? `${window.location.origin}/repair/${token}` : '';
  const [qr, setQr] = useState('');
  useEffect(() => { if (url) QRCode.toDataURL(url, { width: 320, margin: 1 }).then(setQr).catch(() => setQr('')); else setQr(''); }, [url]);
  async function reset(disable = false) {
    if (token && !confirm(disable ? '停用後，舊連結就不能再報修。確定？' : '重新產生後，舊連結會失效。確定？')) return;
    const { data } = await api.post('/repairs/report-link', { disable });
    setToken(data.token);
  }
  return (
    <Modal title="房客報修連結" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-gray-600">把這個連結放在 LINE 記事本、房間門後 QR Code 或租約上，房客填完就會自動變成一張「待處理」的維修單（取代 Google 表單）。</p>
        {token === undefined ? null : token ? (
          <>
            <div className="flex gap-2"><input className="input text-xs" readOnly value={url} onFocus={(e) => e.target.select()} />
              <button onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="btn-secondary text-sm flex items-center gap-1 whitespace-nowrap"><Copy className="w-4 h-4" />{copied ? '已複製' : '複製'}</button></div>
            {qr && <div className="flex flex-col items-center gap-1"><img alt="報修 QR Code" className="w-40 h-40" src={qr} /><a href={qr} download="報修QR.png" className="text-xs text-gray-400 hover:text-brand">下載 QR Code</a></div>}
            <a href={url} target="_blank" rel="noreferrer" className="text-brand text-sm flex items-center gap-1 justify-center"><ExternalLink className="w-4 h-4" />打開看看</a>
          </>
        ) : <div className="bg-warm rounded-xl p-3 text-gray-500 text-center">還沒有報修連結</div>}
        {isAdmin(user) ? (
          <div className="flex gap-2 pt-1">
            <button onClick={() => reset(false)} className="btn-primary flex-1 text-sm flex items-center justify-center gap-1"><RefreshCw className="w-4 h-4" />{token ? '重新產生' : '產生報修連結'}</button>
            {token && <button onClick={() => reset(true)} className="btn-secondary text-sm">停用</button>}
          </div>
        ) : <p className="text-xs text-gray-400">只有店長可以產生或重設連結。</p>}
      </div>
    </Modal>
  );
}
