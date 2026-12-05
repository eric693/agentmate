// 物件頁的延伸功能：刊登文案、資料完整度、文件、實價行情
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Check, Download, FileText, Trash2, Upload, Pencil, ExternalLink } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../api/client';
import { Badge, Empty, Field, Modal } from './ui';
import { completeness, postingTexts, scoreCls } from '../lib/listingTools';
import { fmtDate } from '../lib/labels';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    prompt('請複製：', text);
    return false;
  }
}

function CopyBtn({ text, label = '複製' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={async () => { await copy(text); setDone(true); setTimeout(() => setDone(false), 1500); }} className="text-xs text-brand flex items-center gap-1 whitespace-nowrap">
      {done ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{done ? '已複製' : label}
    </button>
  );
}

/** 下載需要登入的檔案（帶 token） */
export async function downloadAuthed(url: string, fallbackName: string, inline = false) {
  const r = await api.get(url, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(r.data);
  if (inline) {
    window.open(blobUrl, '_blank');
  } else {
    const cd = String(r.headers['content-disposition'] ?? '');
    const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = m ? decodeURIComponent(m[1]) : fallbackName;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

// ── 一鍵刊登 ──────────────────────────────────────────────
const PLATFORM_URL: Record<string, string> = {
  '591': 'https://www.591.com.tw/',
  rakuya: 'https://www.rakuya.com.tw/',
  fb: 'https://www.facebook.com/',
};

export function PostingModal({ l, onClose }: { l: any; onClose: () => void }) {
  const { user } = useAuth();
  const texts = postingTexts(l, l.agent ?? user, user?.storeName);
  const [key, setKey] = useState(texts[0].key);
  const t = texts.find((x) => x.key === key)!;
  const c = completeness(l);
  return (
    <Modal title="一鍵刊登文案" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-gray-500">591、樂屋網沒有開放自動上架，系統幫你把各平台的標題、內文排好，照片也能一次打包下載，複製貼上就能刊登。</p>
        {c.score < 80 && <div className="text-xs bg-amber-50 text-amber-700 rounded-lg px-3 py-2">資料完整度 {c.score} 分，建議先補：{c.missing.slice(0, 3).map((m) => m.label).join('、')}</div>}
        <div className="flex gap-1 flex-wrap">
          {texts.map((x) => (
            <button key={x.key} onClick={() => setKey(x.key)} className={`text-sm px-3 py-1.5 rounded-lg ${key === x.key ? 'bg-brand text-white' : 'bg-white border border-gray-100 text-gray-600'}`}>{x.name}</button>
          ))}
        </div>
        <p className="text-xs text-gray-400">{t.hint}</p>
        {t.title && (
          <div>
            <div className="flex items-center justify-between mb-1"><span className="text-xs text-gray-500">標題（{t.title.length} 字）</span><CopyBtn text={t.title} label="複製標題" /></div>
            <div className="input bg-warm">{t.title}</div>
          </div>
        )}
        <div>
          <div className="flex items-center justify-between mb-1"><span className="text-xs text-gray-500">內文</span><CopyBtn text={t.body} label="複製內文" /></div>
          <textarea readOnly className="input min-h-[240px] text-sm bg-warm" value={t.body} />
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => downloadAuthed(`/listings/${l.id}/photos.zip`, `${l.code}-照片.zip`).catch(() => alert('這個物件還沒有照片'))} disabled={!l.photos.length} className="btn-secondary text-sm flex items-center gap-1.5 disabled:opacity-40">
            <Download className="w-4 h-4" />下載全部照片（{l.photos.length} 張）
          </button>
          {PLATFORM_URL[key] && <a href={PLATFORM_URL[key]} target="_blank" rel="noreferrer" className="btn-secondary text-sm flex items-center gap-1.5"><ExternalLink className="w-4 h-4" />開啟 {t.name}</a>}
        </div>
      </div>
    </Modal>
  );
}

// ── 資料完整度 ────────────────────────────────────────────
export function CompletenessCard({ l, onEdit, onDocs }: { l: any; onEdit: () => void; onDocs: () => void }) {
  const c = completeness(l);
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3">
        <div className="relative w-12 h-12">
          <svg viewBox="0 0 36 36" className="w-12 h-12 -rotate-90">
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="#eef0f2" strokeWidth="3.5" />
            <circle cx="18" cy="18" r="15.9" fill="none" stroke={c.score >= 80 ? '#3a9d7a' : c.score >= 60 ? '#e0a030' : '#c8553d'} strokeWidth="3.5" strokeDasharray={`${c.score} 100`} strokeLinecap="round" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-gray-700">{c.score}</span>
        </div>
        <div className="flex-1 text-left">
          <div className="text-sm font-semibold text-gray-700">資料完整度</div>
          <div className="text-xs text-gray-400">{c.missing.length ? `還差 ${c.missing.length} 項：${c.missing.slice(0, 2).map((m) => m.label).join('、')}${c.missing.length > 2 ? '…' : ''}` : '資料齊全，可以刊登了 👍'}</div>
        </div>
        <span className="text-xs text-brand">{open ? '收合' : '明細'}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-1">
          {c.checks.map((x) => (
            <div key={x.label} className="flex items-start gap-2 text-xs">
              <span className={x.ok ? 'text-green-600' : 'text-gray-300'}>{x.ok ? '✔' : '○'}</span>
              <span className={`flex-1 ${x.ok ? 'text-gray-500' : 'text-gray-700'}`}>{x.label}{!x.ok && <span className="text-gray-400">　{x.tip}</span>}</span>
              <span className="text-gray-300">{x.weight}</span>
            </div>
          ))}
          <div className="flex gap-3 pt-2">
            <button onClick={onEdit} className="text-xs text-brand">去編輯物件 →</button>
            <button onClick={onDocs} className="text-xs text-brand">去上傳文件 →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 文件 ──────────────────────────────────────────────────
const DOC_KINDS = ['委託書', '要約書', '斡旋金收據', '不動產說明書', '買賣契約', '租賃契約', '權狀／謄本', '其他'];

function readFile(f: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}

export function DocumentsTab({ listingId, onChanged }: { listingId: string; onChanged: () => void }) {
  const { user } = useAuth();
  const [docs, setDocs] = useState<any[] | null>(null);
  const [kind, setKind] = useState('委託書');
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const input = useRef<HTMLInputElement>(null);

  function load() {
    api.get(`/listings/${listingId}/documents`).then((r) => setDocs(r.data)).catch(() => setDocs([]));
  }
  useEffect(load, [listingId]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        if (f.size > 10 * 1024 * 1024) { alert(`${f.name} 超過 10MB`); continue; }
        await api.post(`/listings/${listingId}/documents`, { kind, name: f.name, data: await readFile(f) });
      }
      load();
      onChanged();
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }
  async function remove(d: any) {
    if (!confirm(`刪除文件「${d.name}」？`)) return;
    await api.delete(`/listings/${listingId}/documents/${d.id}`);
    load();
    onChanged();
  }

  const shown = (docs ?? []).filter((d) => (!filter || d.kind === filter) && (!q || `${d.name}${d.note ?? ''}`.includes(q)));
  const has = new Set((docs ?? []).map((d) => d.kind));

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-gray-100 p-3 flex gap-2 flex-wrap items-center">
        <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>{DOC_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
        <input ref={input} type="file" multiple accept=".pdf,.doc,.docx,image/*" className="hidden" onChange={(e) => upload(e.target.files)} />
        <button onClick={() => input.current?.click()} disabled={busy} className="btn-primary text-sm flex items-center gap-1.5 disabled:opacity-60"><Upload className="w-4 h-4" />{busy ? '上傳中...' : '上傳文件'}</button>
        <span className="text-xs text-gray-400">PDF、Word、照片，單檔 10MB。文件不公開，只有登入的同仁能下載。</span>
      </div>
      <div className="flex gap-1.5 flex-wrap text-xs">
        {['委託書', '不動產說明書', '要約書'].map((k) => (
          <span key={k} className={`px-2 py-1 rounded-full ${has.has(k) ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-400'}`}>{has.has(k) ? '✔' : '○'} {k}</span>
        ))}
      </div>
      {(docs?.length ?? 0) > 0 && (
        <div className="flex gap-2 flex-wrap">
          <input className="input flex-1 min-w-[160px]" placeholder="搜尋檔名、備註" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">全部類別</option>{DOC_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </div>
      )}
      {docs === null ? <div className="text-sm text-gray-400">載入中...</div> : shown.length === 0 ? <Empty>{docs.length ? '沒有符合的文件' : '還沒有文件。簽好的委託書、不動產說明書都可以掃描或拍照上傳歸檔。'}</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
          {shown.map((d) => (
            <div key={d.id} className="p-3 flex items-center gap-3">
              <FileText className="w-5 h-5 text-brand flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <button onClick={() => downloadAuthed(`/listings/${listingId}/documents/${d.id}/file?inline=1`, d.name, true)} className="text-sm text-gray-800 hover:text-brand truncate block text-left">{d.name}</button>
                <div className="text-xs text-gray-400"><Badge cls="bg-warm text-gray-600">{d.kind}</Badge> {fmtDate(d.createdAt)}・{d.uploadedBy?.name ?? '—'}・{Math.ceil(d.size / 1024)} KB{d.note ? `・${d.note}` : ''}</div>
              </div>
              <button onClick={() => downloadAuthed(`/listings/${listingId}/documents/${d.id}/file`, d.name)} title="下載" className="p-1.5 text-gray-400 hover:text-brand"><Download className="w-4 h-4" /></button>
              <button onClick={() => setEdit(d)} title="修改" className="p-1.5 text-gray-400 hover:text-brand"><Pencil className="w-4 h-4" /></button>
              {(isAdmin(user) || d.uploadedById === user?.id) && <button onClick={() => remove(d)} title="刪除" className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>}
            </div>
          ))}
        </div>
      )}
      {edit && <DocEdit listingId={listingId} doc={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); onChanged(); }} />}
    </div>
  );
}

function DocEdit({ listingId, doc, onClose, onSaved }: { listingId: string; doc: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ kind: doc.kind, name: doc.name, note: doc.note ?? '' });
  return (
    <Modal title="修改文件資料" onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); await api.put(`/listings/${listingId}/documents/${doc.id}`, f); onSaved(); }} className="space-y-3">
        <Field label="類別"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{DOC_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="檔名"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="備註"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="例：專任委託 3 個月，屋主已簽名" /></Field>
        <div className="flex gap-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button className="btn-primary flex-1">儲存</button></div>
      </form>
    </Modal>
  );
}

// ── 實價行情 ──────────────────────────────────────────────
export const unitText = (kind: string, v: number | null | undefined) =>
  v == null ? '—' : kind === 'SALE' ? `${(v / 10000).toFixed(1)} 萬/坪` : `${v.toLocaleString()} 元/坪`;
export const totalText = (kind: string, v: number) => (kind === 'SALE' ? `${Math.round(v / 10000).toLocaleString()} 萬` : `${v.toLocaleString()} 元/月`);

export function RealPriceTab({ l }: { l: any }) {
  const [d, setD] = useState<any>(null);
  const [onlyRoad, setOnlyRoad] = useState(false);
  useEffect(() => {
    api.get(`/listings/${l.id}/realprice`).then((r) => setD(r.data)).catch(() => setD(false));
  }, [l.id]);
  if (d === null) return <div className="text-sm text-gray-400 py-6 text-center">查詢實價登錄中...</div>;
  if (d === false) return <Empty>查詢失敗</Empty>;
  if (!d.hasData) return <Empty>還沒有{d.criteria.city}的實價登錄資料。請店長到「實價登錄」頁按「更新資料」。</Empty>;
  const kind = l.dealType;
  const s = d.stats;
  const diff = d.myUnit && s.median ? Math.round(((d.myUnit - s.median) / s.median) * 100) : null;
  const rows = onlyRoad ? d.rows.filter((r: any) => r.sameRoad) : d.rows;
  return (
    <div className="space-y-3">
      <div className="text-xs text-gray-500">
        條件：{d.criteria.city}{d.criteria.district}・{d.criteria.types ? d.criteria.types.join('/') : '不限型態'}・近 {d.criteria.months} 個月
        {d.criteria.ping && !d.criteria.widened ? `・${Math.round(d.criteria.ping * 0.6)}～${Math.round(d.criteria.ping * 1.5)} 坪` : ''}
        {d.criteria.widened && '（坪數相近的太少，已放寬坪數）'}
        <Link to={`/realprice?city=${encodeURIComponent(d.criteria.city)}&district=${encodeURIComponent(d.criteria.district)}&kind=${kind}&type=${l.propertyType}`} className="text-brand ml-2">進階查詢 →</Link>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="區域中位數" value={unitText(kind, s.median)} sub={`${s.count} 筆`} />
        <Stat label={`同路段${d.sameRoad.road ? `（${d.sameRoad.road}）` : ''}`} value={unitText(kind, d.sameRoad.median)} sub={`${d.sameRoad.count} 筆`} />
        <Stat label="本物件開價" value={unitText(kind, d.myUnit)} sub={d.myUnit ? '' : '需填價格與坪數'} />
        <Stat label="比區域行情" value={diff == null ? '—' : `${diff > 0 ? '+' : ''}${diff}%`} sub={diff == null ? '' : diff > 15 ? '偏高，議價空間大' : diff < -10 ? '低於行情，好賣' : '接近行情'} hl={diff != null && Math.abs(diff) > 15} />
      </div>
      {s.byQuarter.length > 1 && (
        <div className="bg-white rounded-2xl border border-gray-100 p-3">
          <div className="text-xs text-gray-500 mb-1">每季成交單價中位數</div>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={s.byQuarter.map((x: any) => ({ ...x, v: kind === 'SALE' ? +(x.median / 10000).toFixed(1) : x.median }))} margin={{ top: 5, right: 5, left: -15, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#f1f3f5" />
              <XAxis dataKey="q" tick={{ fontSize: 11, fill: '#9aa3ad' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#9aa3ad' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number, _n, p: any) => [`${v} ${kind === 'SALE' ? '萬/坪' : '元/坪'}（${p.payload.count} 筆）`, '中位數']} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
              <Bar dataKey="v" fill="#1f4e79" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">成交明細（同路段排前面）</span>
        {d.sameRoad.count > 0 && <label className="text-xs text-gray-600 flex items-center gap-1"><input type="checkbox" checked={onlyRoad} onChange={(e) => setOnlyRoad(e.target.checked)} />只看同路段</label>}
      </div>
      <RealPriceTable kind={kind} rows={rows} />
    </div>
  );
}

function Stat({ label, value, sub, hl }: { label: string; value: string; sub?: string; hl?: boolean }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-3">
      <div className="text-[11px] text-gray-400 truncate">{label}</div>
      <div className={`text-base font-bold ${hl ? 'text-orange-600' : 'text-gray-800'}`}>{value}</div>
      {sub && <div className="text-[11px] text-gray-400">{sub}</div>}
    </div>
  );
}

export function RealPriceTable({ kind, rows }: { kind: string; rows: any[] }) {
  if (!rows.length) return <Empty>沒有符合條件的成交</Empty>;
  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-gray-50 text-gray-500">
          <tr><th className="p-2 text-left">日期</th><th className="p-2 text-left">地址</th><th className="p-2">型態</th><th className="p-2">樓層</th><th className="p-2">屋齡</th><th className="p-2">坪數</th><th className="p-2">格局</th><th className="p-2 text-right">{kind === 'SALE' ? '總價' : '月租'}</th><th className="p-2 text-right">單價</th></tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((r) => (
            <tr key={r.id} className={`${r.sameRoad ? 'bg-blue-50/40' : ''} ${r.special ? 'opacity-60' : ''}`}>
              <td className="p-2 whitespace-nowrap text-gray-500">{fmtDate(r.transDate)}</td>
              <td className="p-2 min-w-[180px] text-gray-700">{r.special && <span className="text-[10px] bg-gray-100 text-gray-500 px-1 rounded mr-1">特殊交易</span>}{r.address}{r.note && <div className="text-[10px] text-gray-400 truncate max-w-[240px]" title={r.note}>{r.note}</div>}</td>
              <td className="p-2 text-center text-gray-500">{(r.buildingType ?? '').replace(/\(.*?\)/, '').slice(0, 10)}</td>
              <td className="p-2 text-center whitespace-nowrap">{r.floor ?? ''}{r.totalFloors ? `/${r.totalFloors}` : ''}</td>
              <td className="p-2 text-center">{r.builtYear ? new Date().getFullYear() - r.builtYear : ''}</td>
              <td className="p-2 text-center">{r.ping ?? ''}</td>
              <td className="p-2 text-center whitespace-nowrap">{r.rooms != null ? `${r.rooms}/${r.halls ?? 0}/${r.baths ?? 0}` : ''}</td>
              <td className="p-2 text-right whitespace-nowrap">{totalText(kind, r.totalPrice)}{r.parkingPrice ? <div className="text-[10px] text-gray-400">含車位 {Math.round(r.parkingPrice / 10000)} 萬</div> : null}</td>
              <td className="p-2 text-right whitespace-nowrap font-medium text-brand">{unitText(kind, r.unitPrice)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { scoreCls };
