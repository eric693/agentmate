import { useEffect, useState } from 'react';
import { X, FileSpreadsheet } from 'lucide-react';
import api from '../api/client';
import { Client, Listing, TeamMember } from '../types';
import { priceText } from '../lib/labels';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4">
      <div className={`bg-white w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} rounded-t-2xl sm:rounded-2xl max-h-[94vh] overflow-y-auto`}>
        <div className="sticky top-0 bg-white flex items-center justify-between px-5 py-4 border-b border-gray-100 z-10">
          <h2 className="font-bold text-gray-800">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="關閉"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="text-xs text-gray-500">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

export function Badge({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${cls}`}>{children}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="bg-white rounded-2xl border border-gray-100 py-12 text-center text-sm text-gray-400">{children}</div>;
}

export function Chips({ options, value, onChange }: { options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])}
          className={`text-xs px-2.5 py-1 rounded-lg border ${value.includes(k) ? 'bg-brand text-white border-brand' : 'border-gray-200 text-gray-600 hover:border-brand'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

let teamCache: Promise<TeamMember[]> | null = null;
export function useTeam() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  useEffect(() => {
    teamCache ??= api.get('/me/team').then((r) => r.data).catch(() => { teamCache = null; return []; });
    teamCache.then(setTeam);
  }, []);
  return team;
}

export function AgentSelect({ value, onChange, allowEmpty }: { value: string; onChange: (v: string) => void; allowEmpty?: boolean }) {
  const team = useTeam();
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty && <option value="">（不指定）</option>}
      {team.map((t) => <option key={t.id} value={t.id}>{t.name}{t.role === 'ADMIN' ? '（店長）' : ''}</option>)}
    </select>
  );
}

/** 選物件（可搜尋） */
export function ListingPicker({ value, onChange, open = true }: { value: string; onChange: (id: string, l?: Listing) => void; open?: boolean }) {
  const [list, setList] = useState<Listing[]>([]);
  useEffect(() => {
    api.get(`/listings${open ? '?status=open' : ''}`).then((r) => setList(r.data)).catch(() => {});
  }, [open]);
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value, list.find((l) => l.id === e.target.value))}>
      <option value="">請選擇物件</option>
      {list.map((l) => <option key={l.id} value={l.id}>{l.code} {l.title}（{priceText(l.dealType, l.price)}）</option>)}
    </select>
  );
}

export function ClientPicker({ value, onChange }: { value: string; onChange: (id: string, c?: Client) => void }) {
  const [list, setList] = useState<Client[]>([]);
  useEffect(() => {
    api.get('/clients?status=ACTIVE').then((r) => setList(r.data)).catch(() => {});
  }, []);
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value, list.find((c) => c.id === e.target.value))}>
      <option value="">請選擇客戶</option>
      {list.map((c) => <option key={c.id} value={c.id}>{c.name}（{c.grade}）{c.phone}</option>)}
    </select>
  );
}

export function Toast({ msg }: { msg: string }) {
  if (!msg) return null;
  return <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-sm px-4 py-2 rounded-xl z-[70]">{msg}</div>;
}

export function useToast(): [string, (m: string) => void] {
  const [msg, setMsg] = useState('');
  return [msg, (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); }];
}

// ── 列表上方的搜尋框與篩選 ──
export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1 min-w-[180px]">
      <svg className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input className="input pl-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** 依業務篩選：全部／我的／某位業務 */
export function AgentFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const team = useTeam();
  return (
    <select className="input w-auto" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">全部業務</option>
      <option value="me">只看我的</option>
      {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}

/** 輸入停頓 300ms 再搜尋 */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** 匯出 Excel 按鈕 */
export function ExportButton({ onExport }: { onExport: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button onClick={async () => { setBusy(true); try { await onExport(); } catch { alert('匯出失敗，請稍後再試'); } finally { setBusy(false); } }}
      disabled={busy} className="btn-secondary text-sm flex items-center gap-1.5 disabled:opacity-60" title="依目前的篩選條件匯出">
      <FileSpreadsheet className="w-4 h-4 text-green-600" />{busy ? '匯出中…' : '匯出 Excel'}
    </button>
  );
}
