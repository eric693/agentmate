// 租約管理：長租房客合約（包租／代管）、每月收租、物業資料（房東、門禁、水電網路）
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Phone, Pencil, Trash2, RefreshCw, LogOut, Building, KeyRound, Zap } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Badge, Empty, Field, Modal, SearchInput, Toast, useDebounced, useToast } from '../components/ui';
import { isAdmin } from '../lib/permissions';
import { useAuth } from '../context/AuthContext';

type Pay = { month: string; status: 'PAID' | 'PREPAID' | 'SKIP' | 'NOTE'; paidAt: string | null; note: string | null };
type Site = { id: string; name: string; kind: string; address: string | null; landlord: string | null; manageType: string | null; accessNote: string | null; utilityNote: string | null; rooms: string[]; note: string | null; _count?: { leases: number } };
type Lease = {
  id: string; siteId: string | null; site: Site | null; room: string | null; kind: string; category: string | null; landlord: string | null;
  tenantName: string; tenantPhone: string | null; rent: number | null; deposit: number | null; subsidy: string | null; account: string | null;
  payDay: number | null; payCycle: string; startDate: string | null; endDate: string | null; status: string; last5: string | null; note: string | null; payments: Pay[];
};
type Tab = 'leases' | 'rent' | 'sites' | 'ended';

const CYCLE: Record<string, string> = { MONTHLY: '月繳', QUARTERLY: '季繳', YEARLY: '年繳' };
const DAY = 86400000;
const ymd = (s: string | null) => (s ? new Date(s).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }) : '');
const md = (s: string | null) => (s ? new Date(s).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric' }) : '');
const money = (n: number | null) => (n == null ? '—' : n.toLocaleString());
function daysLeft(end: string | null) {
  if (!end) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(ymd(end) + 'T00:00:00').getTime() - t.getTime()) / DAY);
}
function EndBadge({ l }: { l: Lease }) {
  if (l.status === 'ENDED') return <Badge cls="bg-gray-100 text-gray-500">已結束</Badge>;
  const d = daysLeft(l.endDate);
  if (d == null) return <Badge cls="bg-gray-100 text-gray-500">沒有合約日期</Badge>;
  if (d < 0) return <Badge cls="bg-red-50 text-red-600">已過期 {-d} 天</Badge>;
  if (d <= 60) return <Badge cls="bg-amber-50 text-amber-700">{d} 天後到期</Badge>;
  return null;
}

export default function Leases() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') === 'ended' ? 'ended' : params.get('tab') === 'rent' ? 'rent' : params.get('tab') === 'sites' ? 'sites' : 'leases'));
  const [expiringOnly, setExpiringOnly] = useState(params.get('tab') === 'expiring');
  const [list, setList] = useState<Lease[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [siteId, setSiteId] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [year, setYear] = useState(new Date().getFullYear());
  const [modal, setModal] = useState<null | { edit: Lease | 'new' } | { renew: Lease } | { site: Site } | { pay: Lease; month: string }>(null);
  const [toast, showToast] = useToast();

  function load() {
    const p = new URLSearchParams({ status: tab === 'ended' ? 'ENDED' : 'ACTIVE', year: String(year) });
    if (siteId) p.set('siteId', siteId);
    if (kind) p.set('kind', kind);
    if (dq.trim()) p.set('q', dq.trim());
    api.get(`/leases?${p}`).then((r) => setList(r.data)).catch(() => {});
    api.get('/leases/summary').then((r) => setSummary(r.data)).catch(() => {});
  }
  const loadSites = () => api.get('/leases/sites').then((r) => setSites(r.data)).catch(() => {});
  useEffect(load, [tab, siteId, kind, dq, year]);
  useEffect(() => { loadSites(); }, []);
  useEffect(() => { if (params.get('tab')) setParams({}, { replace: true }); }, []);

  const shown = expiringOnly && tab === 'leases' ? list.filter((l) => { const d = daysLeft(l.endDate); return d != null && d <= 60; }) : list;
  const groups = useMemo(() => {
    const m = new Map<string, { site: Site | null; rows: Lease[] }>();
    for (const l of shown) {
      const k = l.site?.id ?? '';
      if (!m.has(k)) m.set(k, { site: l.site, rows: [] });
      m.get(k)!.rows.push(l);
    }
    return [...m.values()];
  }, [shown]);

  async function endLease(l: Lease) {
    if (!confirm(`${l.site?.name ?? ''} ${l.room ?? ''} ${l.tenantName} 退租，租約改為「已結束」？`)) return;
    await api.put(`/leases/${l.id}`, { status: 'ENDED' });
    load(); loadSites();
    showToast('已改為已結束');
  }
  async function remove(l: Lease) {
    if (!confirm(`刪除這份租約？（${l.tenantName}）收租紀錄也會一起刪除。一般退租請用「退租」。`)) return;
    await api.delete(`/leases/${l.id}`);
    load(); loadSites();
  }

  const thisMonth = new Date().getMonth() + 1;
  return (
    <Page title="租約管理" sub="房客合約・收租・物業資料" actions={<button onClick={() => setModal({ edit: 'new' })} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增租約</button>}>
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-4">
          {[
            ['租約中', `${summary.active} 間`, () => { setTab('leases'); setExpiringOnly(false); }],
            ['月租合計', `NT$${summary.monthlyRent.toLocaleString()}`, null],
            ['60 天內到期', `${summary.expiring} 間`, () => { setTab('leases'); setExpiringOnly(true); }],
            ['已過期未續約', `${summary.expired} 間`, () => { setTab('leases'); setExpiringOnly(true); }],
            [`${thisMonth} 月還沒收`, `${summary.unpaid} 間`, () => setTab('rent')],
          ].map(([l, v, fn]: any) => (
            <button key={l} onClick={fn ?? undefined} className={`bg-white rounded-xl border border-gray-100 p-3 text-left ${fn ? 'hover:border-brand/40' : 'cursor-default'}`}>
              <div className="text-xs text-gray-500">{l}</div>
              <div className={`text-lg font-bold ${/過期|沒收/.test(l) && parseInt(v) > 0 ? 'text-red-600' : /到期/.test(l) && parseInt(v) > 0 ? 'text-amber-600' : 'text-gray-800'}`}>{v}</div>
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-1 mb-3 overflow-x-auto">
        {([['leases', '租約'], ['rent', '收租'], ['sites', '物業'], ['ended', '已結束／舊合約']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => { setTab(k); if (k !== 'leases') setExpiringOnly(false); }} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${tab === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{l}</button>
        ))}
      </div>
      {tab !== 'sites' && (
        <div className="flex gap-2 mb-4 flex-wrap">
          <SearchInput value={q} onChange={setQ} placeholder="搜尋承租人、電話、房號、物業、房東" />
          <select className="input w-auto" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">全部物業</option>
            {sites.filter((s) => s.kind === 'LONG').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">包租＋代管</option><option value="包租">包租</option><option value="代管">代管</option><option value="其他">其他</option>
          </select>
          {tab === 'rent' && (
            <select className="input w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[0, 1, 2].map((i) => <option key={i} value={new Date().getFullYear() - i}>{new Date().getFullYear() - i} 年</option>)}
            </select>
          )}
          {expiringOnly && tab === 'leases' && <button onClick={() => setExpiringOnly(false)} className="text-xs px-2 py-1 rounded-lg bg-amber-50 text-amber-700">只看 60 天內到期／已過期 ✕</button>}
        </div>
      )}

      {(tab === 'leases' || tab === 'ended') && (shown.length === 0 ? <Empty>沒有租約</Empty> : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.site?.id ?? 'none'} className="bg-white rounded-2xl border border-gray-100">
              <div className="px-4 py-3 border-b border-gray-50 flex items-center gap-2 flex-wrap">
                <Building className="w-4 h-4 text-brand" />
                <span className="font-semibold text-gray-800">{g.site?.name ?? '未指定物業'}</span>
                {g.site?.manageType && <Badge cls="bg-brand/10 text-brand">{g.site.manageType}</Badge>}
                {g.site?.landlord && <span className="text-xs text-gray-500">房東：{g.site.landlord}</span>}
                <span className="text-xs text-gray-400 truncate flex-1 min-w-0">{g.site?.address}</span>
                {g.site && <button onClick={() => setModal({ site: g.site! })} className="text-xs text-gray-500 hover:text-brand">物業資料</button>}
              </div>
              <div className="divide-y divide-gray-50">
                {g.rows.map((l) => (
                  <div key={l.id} className="px-4 py-2.5 flex items-start gap-3 flex-wrap">
                    <div className="w-20 text-sm font-medium text-gray-700">{l.room ?? '—'}</div>
                    <div className="flex-1 min-w-[180px]">
                      <div className="text-sm text-gray-800">{l.tenantName}
                        {l.tenantPhone && <a href={`tel:${l.tenantPhone}`} className="ml-2 text-xs text-brand"><Phone className="w-3 h-3 inline" />{l.tenantPhone}</a>}
                      </div>
                      <div className="text-xs text-gray-500">
                        {ymd(l.startDate) || '?'} ～ {ymd(l.endDate) || '?'}・{l.kind}{l.landlord ? `（${l.landlord}）` : ''}・{CYCLE[l.payCycle]}{l.payDay ? ` ${l.payDay} 號` : ''}{l.account ? `・${l.account}` : ''}{l.subsidy ? `・租補 ${l.subsidy}` : ''}
                      </div>
                      {l.note && <div className="text-xs text-gray-400 truncate">{l.note}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-gray-800">{money(l.rent)}</div>
                      <div className="text-xs text-gray-400">押 {money(l.deposit)}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1 w-28">
                      <EndBadge l={l} />
                      <div className="flex gap-1">
                        {l.status === 'ACTIVE' && <button onClick={() => setModal({ renew: l })} title="續約" className="p-1 text-gray-400 hover:text-brand"><RefreshCw className="w-3.5 h-3.5" /></button>}
                        {l.status === 'ACTIVE' && <button onClick={() => endLease(l)} title="退租" className="p-1 text-gray-400 hover:text-amber-600"><LogOut className="w-3.5 h-3.5" /></button>}
                        <button onClick={() => setModal({ edit: l })} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                        {isAdmin(user) && <button onClick={() => remove(l)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}

      {tab === 'rent' && <RentGrid list={list} year={year} onCell={(l, month) => setModal({ pay: l, month })} />}
      {tab === 'sites' && <Sites sites={sites} onEdit={(s) => setModal({ site: s })} />}

      {modal && 'edit' in modal && <LeaseForm lease={modal.edit === 'new' ? null : modal.edit} sites={sites} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); loadSites(); showToast('已儲存租約'); }} />}
      {modal && 'renew' in modal && <RenewForm lease={modal.renew} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); showToast('已續約，舊約改為已結束'); }} />}
      {modal && 'site' in modal && <SiteForm site={modal.site} onClose={() => setModal(null)} onSaved={() => { setModal(null); loadSites(); load(); showToast('已更新物業資料'); }} />}
      {modal && 'pay' in modal && <PayForm lease={modal.pay} month={modal.month} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      <Toast msg={toast} />
    </Page>
  );
}

// ── 收租表 ─────────────────────────────────────────────────
function RentGrid({ list, year, onCell }: { list: Lease[]; year: number; onCell: (l: Lease, month: string) => void }) {
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  if (!list.length) return <Empty>沒有租約</Empty>;
  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
      <table className="text-xs w-full min-w-[980px]">
        <thead>
          <tr className="text-gray-500 border-b border-gray-100">
            <th className="text-left px-3 py-2 sticky left-0 bg-white">物業／房號／承租人</th>
            <th className="text-right px-2">月租</th>
            {months.map((m) => <th key={m} className="px-1 font-normal">{Number(m.slice(5))} 月</th>)}
          </tr>
        </thead>
        <tbody>
          {list.map((l) => {
            const pays = new Map(l.payments.map((p) => [p.month, p]));
            return (
              <tr key={l.id} className="border-b border-gray-50">
                <td className="px-3 py-1.5 sticky left-0 bg-white whitespace-nowrap"><span className="text-gray-400">{l.site?.name}</span> {l.room} <span className="text-gray-700">{l.tenantName}</span></td>
                <td className="text-right px-2 text-gray-700">{money(l.rent)}</td>
                {months.map((m) => {
                  const p = pays.get(m);
                  const [y, mo] = m.split('-').map(Number);
                  const due = new Date(y, mo - 1, l.payDay ?? 5);
                  const inLease = (!l.startDate || new Date(ymd(l.startDate)) <= new Date(y, mo, 0)) && (!l.endDate || new Date(ymd(l.endDate)) >= new Date(y, mo - 1, 1));
                  const overdue = !p && l.payCycle === 'MONTHLY' && inLease && due < now;
                  const cls = p?.status === 'PAID' ? 'bg-green-50 text-green-700' : p?.status === 'PREPAID' ? 'bg-blue-50 text-blue-700' : p?.status === 'SKIP' ? 'bg-gray-100 text-gray-400' : p ? 'bg-amber-50 text-amber-700' : overdue ? 'bg-red-50 text-red-600' : 'text-gray-300';
                  const label = p?.status === 'PAID' ? md(p.paidAt) : p?.status === 'PREPAID' ? (p.note ?? '預收') : p?.status === 'SKIP' ? '不收' : p ? (p.note ?? '備註') : overdue ? '未收' : inLease ? '—' : '';
                  return (
                    <td key={m} className="px-0.5 py-1">
                      <button onClick={() => onCell(l, m)} title={p?.note ?? ''} className={`w-full rounded px-1 py-1 truncate max-w-[72px] ${cls} hover:ring-1 hover:ring-brand/40`}>{label || '·'}</button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="px-3 py-2 text-xs text-gray-400">點格子登記收租。綠色＝已收（收款日）、藍色＝年繳／季繳已預收、灰色＝不收（空房、退租）、紅色＝過了繳款日還沒收。</div>
    </div>
  );
}

function PayForm({ lease, month, onClose, onSaved }: { lease: Lease; month: string; onClose: () => void; onSaved: () => void }) {
  const cur = lease.payments.find((p) => p.month === month);
  const [status, setStatus] = useState<string>(cur?.status ?? 'PAID');
  const [paidAt, setPaidAt] = useState(ymd(cur?.paidAt ?? null) || new Date().toLocaleDateString('sv-SE'));
  const [note, setNote] = useState(cur?.note ?? '');
  const [err, setErr] = useState('');
  async function save(s: string) {
    try {
      await api.put(`/leases/${lease.id}/payments/${month}`, { status: s, paidAt, note });
      onSaved();
    } catch (e: any) { setErr(e.response?.data?.error ?? '儲存失敗'); }
  }
  return (
    <Modal title={`${Number(month.slice(5))} 月收租`} onClose={onClose}>
      <div className="text-sm text-gray-600 mb-3">{lease.site?.name} {lease.room}・{lease.tenantName}・月租 {money(lease.rent)}{lease.payDay ? `・每月 ${lease.payDay} 號` : ''}</div>
      <div className="grid grid-cols-4 gap-1 mb-3">
        {[['PAID', '已收'], ['PREPAID', '年／季繳預收'], ['SKIP', '不收'], ['NOTE', '其他']].map(([k, l]) => (
          <button key={k} onClick={() => setStatus(k)} className={`text-sm py-1.5 rounded-lg ${status === k ? 'bg-brand text-white' : 'bg-gray-100 text-gray-600'}`}>{l}</button>
        ))}
      </div>
      {status === 'PAID' && <Field label="收款日"><input type="date" className="input" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field>}
      <Field label="備註"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：轉帳後五碼、退租、斡旋…" /></Field>
      {err && <p className="text-sm text-red-500">{err}</p>}
      <div className="flex gap-2 pt-3">
        {cur && <button onClick={() => save('')} className="btn-secondary">清除</button>}
        <button onClick={onClose} className="btn-secondary flex-1">取消</button>
        <button onClick={() => save(status)} className="btn-primary flex-1">儲存</button>
      </div>
    </Modal>
  );
}

// ── 物業 ───────────────────────────────────────────────────
function Sites({ sites, onEdit }: { sites: Site[]; onEdit: (s: Site) => void }) {
  if (!sites.length) return <Empty>還沒有物業。新增租約時選物業，或從維修頁新增物件。</Empty>;
  return (
    <div className="grid md:grid-cols-2 gap-3">
      {sites.map((s) => (
        <div key={s.id} className="bg-white rounded-2xl border border-gray-100 p-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="font-semibold text-gray-800">{s.name}</span>
            <Badge cls={s.kind === 'DAILY' ? 'bg-purple-50 text-purple-700' : 'bg-brand/10 text-brand'}>{s.manageType ?? (s.kind === 'DAILY' ? '日租' : '長租')}</Badge>
            {s.landlord && <span className="text-xs text-gray-500">房東：{s.landlord}</span>}
            <span className="flex-1" />
            {s._count && s.kind === 'LONG' && <span className="text-xs text-gray-400">租約中 {s._count.leases}</span>}
            <button onClick={() => onEdit(s)} className="p-1 text-gray-400 hover:text-brand" title="修改"><Pencil className="w-3.5 h-3.5" /></button>
          </div>
          {s.address && <div className="text-xs text-gray-500 mb-1">{s.address}</div>}
          {s.rooms.length > 0 && <div className="text-xs text-gray-500 mb-1">房間：{s.rooms.join('、')}</div>}
          {s.accessNote && <div className="text-xs text-gray-600 whitespace-pre-line mt-1 flex gap-1"><KeyRound className="w-3 h-3 mt-0.5 flex-shrink-0 text-gray-400" /><span>{s.accessNote}</span></div>}
          {s.utilityNote && <div className="text-xs text-gray-600 whitespace-pre-line mt-1 flex gap-1"><Zap className="w-3 h-3 mt-0.5 flex-shrink-0 text-gray-400" /><span>{s.utilityNote}</span></div>}
          {s.note && <div className="text-xs text-gray-400 whitespace-pre-line mt-1">{s.note}</div>}
        </div>
      ))}
    </div>
  );
}

function SiteForm({ site, onClose, onSaved }: { site: Site; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ address: site.address ?? '', landlord: site.landlord ?? '', manageType: site.manageType ?? '', accessNote: site.accessNote ?? '', utilityNote: site.utilityNote ?? '', note: site.note ?? '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try { await api.put(`/leases/sites/${site.id}`, f); onSaved(); } catch (x: any) { setErr(x.response?.data?.error ?? '儲存失敗'); }
  }
  return (
    <Modal title={`物業資料：${site.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="地址"><input className="input" value={f.address} onChange={set('address')} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="種類"><select className="input" value={f.manageType} onChange={set('manageType')}><option value="">—</option><option>包租</option><option>代管</option><option>Airbnb</option></select></Field>
          <Field label="房東"><input className="input" value={f.landlord} onChange={set('landlord')} placeholder="公司／外部房東／人名" /></Field>
        </div>
        <Field label="門禁與進出（大門、鎖盒、電子鎖密碼）"><textarea className="input min-h-[70px]" value={f.accessNote} onChange={set('accessNote')} /></Field>
        <Field label="水電瓦斯、網路（電號、水號、Wi-Fi）"><textarea className="input min-h-[90px]" value={f.utilityNote} onChange={set('utilityNote')} /></Field>
        <Field label="備註（設備等）"><textarea className="input min-h-[50px]" value={f.note} onChange={set('note')} /></Field>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="flex gap-2 pt-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button className="btn-primary flex-1">儲存</button></div>
      </form>
    </Modal>
  );
}

// ── 租約表單 ───────────────────────────────────────────────
function LeaseForm({ lease, sites, onClose, onSaved }: { lease: Lease | null; sites: Site[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    siteId: lease?.siteId ?? '', room: lease?.room ?? '', kind: lease?.kind ?? '代管', landlord: lease?.landlord ?? '', category: lease?.category ?? '',
    tenantName: lease?.tenantName ?? '', tenantPhone: lease?.tenantPhone ?? '', rent: lease?.rent?.toString() ?? '', deposit: lease?.deposit?.toString() ?? '',
    subsidy: lease?.subsidy ?? '', account: lease?.account ?? '', payCycle: lease?.payCycle ?? 'MONTHLY', payDay: lease?.payDay?.toString() ?? '5',
    startDate: ymd(lease?.startDate ?? null), endDate: ymd(lease?.endDate ?? null), last5: lease?.last5 ?? '', note: lease?.note ?? '', status: lease?.status ?? 'ACTIVE',
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const site = sites.find((s) => s.id === f.siteId);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setSaving(true);
    try {
      if (lease) await api.put(`/leases/${lease.id}`, f); else await api.post('/leases', f);
      onSaved();
    } catch (x: any) { setErr(x.response?.data?.error ?? '儲存失敗'); } finally { setSaving(false); }
  }
  return (
    <Modal title={lease ? '修改租約' : '新增租約'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid sm:grid-cols-3 gap-2">
          <Field label="物業"><select className="input" value={f.siteId} onChange={set('siteId')}><option value="">—</option>{sites.filter((s) => s.kind === 'LONG').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="房號"><input className="input" list="lease-rooms" value={f.room} onChange={set('room')} /><datalist id="lease-rooms">{site?.rooms.map((r) => <option key={r} value={r} />)}</datalist></Field>
          <Field label="類別"><select className="input" value={f.kind} onChange={set('kind')}><option>包租</option><option>代管</option><option>其他</option></select></Field>
        </div>
        <div className="grid sm:grid-cols-3 gap-2">
          <Field label="承租人 *"><input className="input" value={f.tenantName} onChange={set('tenantName')} required /></Field>
          <Field label="電話"><input className="input" value={f.tenantPhone} onChange={set('tenantPhone')} /></Field>
          <Field label="房東／業主"><input className="input" value={f.landlord} onChange={set('landlord')} /></Field>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Field label="實收月租金"><input className="input" inputMode="numeric" value={f.rent} onChange={set('rent')} /></Field>
          <Field label="押金"><input className="input" inputMode="numeric" value={f.deposit} onChange={set('deposit')} /></Field>
          <Field label="繳法"><select className="input" value={f.payCycle} onChange={set('payCycle')}><option value="MONTHLY">月繳</option><option value="QUARTERLY">季繳</option><option value="YEARLY">年繳</option></select></Field>
          <Field label="每月幾號繳"><input className="input" inputMode="numeric" value={f.payDay} onChange={set('payDay')} disabled={f.payCycle !== 'MONTHLY'} /></Field>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Field label="合約起"><input type="date" className="input" value={f.startDate} onChange={set('startDate')} /></Field>
          <Field label="合約迄"><input type="date" className="input" value={f.endDate} onChange={set('endDate')} /></Field>
          <Field label="匯款帳戶"><input className="input" value={f.account} onChange={set('account')} placeholder="中信、富邦…" /></Field>
          <Field label="後五碼"><input className="input" value={f.last5} onChange={set('last5')} /></Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          <Field label="租補"><input className="input" value={f.subsidy} onChange={set('subsidy')} placeholder="Y／N、申請說明" /></Field>
          {lease && <Field label="狀態"><select className="input" value={f.status} onChange={set('status')}><option value="ACTIVE">租約中</option><option value="ENDED">已結束</option></select></Field>}
        </div>
        <Field label="類別說明（申報日期等）"><input className="input" value={f.category} onChange={set('category')} /></Field>
        <Field label="備註"><textarea className="input min-h-[60px]" value={f.note} onChange={set('note')} /></Field>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="flex gap-2 pt-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button disabled={saving} className="btn-primary flex-1">{saving ? '儲存中...' : '儲存'}</button></div>
      </form>
    </Modal>
  );
}

function RenewForm({ lease, onClose, onSaved }: { lease: Lease; onClose: () => void; onSaved: () => void }) {
  const nextStart = lease.endDate ? new Date(new Date(ymd(lease.endDate)).getTime() + DAY) : new Date();
  const nextEnd = new Date(nextStart); nextEnd.setFullYear(nextEnd.getFullYear() + 1); nextEnd.setDate(nextEnd.getDate() - 1);
  const [f, setF] = useState({ startDate: nextStart.toLocaleDateString('sv-SE'), endDate: nextEnd.toLocaleDateString('sv-SE'), rent: lease.rent?.toString() ?? '', deposit: lease.deposit?.toString() ?? '', note: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try { await api.post(`/leases/${lease.id}/renew`, f); onSaved(); } catch (x: any) { setErr(x.response?.data?.error ?? '續約失敗'); }
  }
  return (
    <Modal title="續約" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="text-sm text-gray-600">{lease.site?.name} {lease.room}・{lease.tenantName}・原合約到 {ymd(lease.endDate) || '—'}</div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="新合約起"><input type="date" className="input" value={f.startDate} onChange={set('startDate')} /></Field>
          <Field label="新合約迄"><input type="date" className="input" value={f.endDate} onChange={set('endDate')} /></Field>
          <Field label="月租金"><input className="input" value={f.rent} onChange={set('rent')} /></Field>
          <Field label="押金"><input className="input" value={f.deposit} onChange={set('deposit')} /></Field>
        </div>
        <Field label="備註"><input className="input" value={f.note} onChange={set('note')} /></Field>
        <p className="text-xs text-gray-400">舊合約會改成「已結束」保留紀錄，房東、帳戶、繳法等沿用。</p>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="flex gap-2 pt-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button className="btn-primary flex-1">續約</button></div>
      </form>
    </Modal>
  );
}
