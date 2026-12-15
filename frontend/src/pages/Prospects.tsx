// 開發紀錄：還沒簽委託的潛在屋主／物件（踩線、電話開發、轉介…），簽約後一鍵轉成物件
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Phone, Pencil, Trash2, MessageSquarePlus, ArrowRightCircle, MapPin, ExternalLink } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { AgentFilter, AgentSelect, Badge, Empty, Field, Modal, SearchInput, Toast, useDebounced, useToast } from '../components/ui';
import { CITIES, PROPERTY_TYPES, daysUntil, fmtDate, priceText, toDateInput } from '../lib/labels';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';
import { parseTwAddress } from '../lib/twAddress';
import Import591, { Import591Data, cityOf, specText } from '../components/Import591';

export const PROSPECT_STATUS: Record<string, { label: string; cls: string }> = {
  NEW: { label: '新名單', cls: 'bg-gray-100 text-gray-600' },
  CONTACTING: { label: '聯繫中', cls: 'bg-blue-100 text-blue-700' },
  VISITED: { label: '已拜訪', cls: 'bg-amber-100 text-amber-700' },
  SIGNED: { label: '已簽委託', cls: 'bg-green-100 text-green-700' },
  LOST: { label: '放棄', cls: 'bg-gray-100 text-gray-400' },
};
export const PROSPECT_SOURCES = ['踩線', '電話開發', '轉介', '網路（591 屋主自售）', '社區駐點', '舊客戶', '其他'];
const METHODS = ['電話', 'LINE', '拜訪', '看屋', '其他'];

export default function Prospects() {
  const [params] = useSearchParams();
  const [list, setList] = useState<any[]>([]);
  const [status, setStatus] = useState(params.get('due') ? '' : 'open');
  const [due, setDue] = useState(params.get('due') === '1');
  const [source, setSource] = useState('');
  const [dealType, setDealType] = useState('');
  const [agent, setAgent] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [toast, showToast] = useToast();

  function load() {
    const p = new URLSearchParams();
    if (status) p.set('status', status);
    if (due) p.set('due', '1');
    if (source) p.set('source', source);
    if (dealType) p.set('dealType', dealType);
    if (agent) p.set('agentId', agent);
    if (dq.trim()) p.set('q', dq.trim());
    api.get(`/prospects?${p}`).then((r) => setList(r.data)).catch(() => {});
  }
  useEffect(load, [status, due, source, dealType, agent, dq]);

  async function remove(p: any) {
    if (!confirm(`刪除開發紀錄「${p.ownerName}」？`)) return;
    await api.delete(`/prospects/${p.id}`);
    load();
  }

  const counts: Record<string, number> = {};
  for (const p of list) counts[p.status] = (counts[p.status] ?? 0) + 1;

  return (
    <Page title="開發" sub="還沒簽委託的潛在屋主：踩線、電話開發、轉介，簽約後一鍵轉成物件"
      actions={<button onClick={() => setEdit('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增開發</button>}>
      <div className="flex gap-1 overflow-x-auto mb-3 pb-1">
        {[['open', '進行中'], ['NEW', '新名單'], ['CONTACTING', '聯繫中'], ['VISITED', '已拜訪'], ['SIGNED', '已簽委託'], ['LOST', '放棄'], ['', '全部']].map(([k, l]) => (
          <button key={k} onClick={() => setStatus(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${status === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{l}</button>
        ))}
        <button onClick={() => setDue(!due)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ml-1 ${due ? 'bg-red-500 text-white' : 'bg-white text-red-500 border border-red-100'}`}>今天要追蹤</button>
      </div>
      <div className="flex gap-2 mb-4 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="搜尋屋主、電話、地址、社區、備註" />
        <select className="input w-auto" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">全部來源</option>{PROSPECT_SOURCES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input w-auto" value={dealType} onChange={(e) => setDealType(e.target.value)}>
          <option value="">售／租</option><option value="SALE">要賣</option><option value="RENT">要租</option>
        </select>
        <AgentFilter value={agent} onChange={setAgent} />
      </div>
      {status === 'open' && list.length > 0 && (
        <div className="flex gap-2 mb-3 text-xs text-gray-500">
          {['NEW', 'CONTACTING', 'VISITED'].map((k) => <span key={k}>{PROSPECT_STATUS[k].label} {counts[k] ?? 0}</span>)}
        </div>
      )}
      {list.length === 0 ? <Empty>沒有開發紀錄</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const left = daysUntil(p.nextAt);
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-col">
                <div className="flex items-start gap-2">
                  <button onClick={() => setDetail(p.id)} className="flex-1 text-left">
                    <div className="font-semibold text-gray-800">{p.ownerName} <span className="text-xs text-gray-400 font-normal">{p.dealType === 'SALE' ? '要賣' : '要租'}{p.propertyType ? `・${PROPERTY_TYPES[p.propertyType]}` : ''}</span></div>
                    <div className="text-xs text-gray-500 flex items-center gap-0.5"><MapPin className="w-3 h-3" />{[p.district, p.community, p.address].filter(Boolean).join('・') || '未填地址'}</div>
                  </button>
                  <Badge cls={PROSPECT_STATUS[p.status].cls}>{PROSPECT_STATUS[p.status].label}</Badge>
                </div>
                <div className="text-xs text-gray-500 mt-1.5 space-y-0.5">
                  {p.phone && <a href={`tel:${p.phone}`} className="text-brand flex items-center gap-0.5"><Phone className="w-3 h-3" />{p.phone}</a>}
                  <div>{p.source ?? '—'}・{p.agent?.name ?? '未指派'}・追蹤 {p._count?.logs ?? 0} 次</div>
                  {p.expectedPrice && <div>屋主期望 {priceText(p.dealType, p.expectedPrice)}</div>}
                  {p.nextAt && p.status !== 'SIGNED' && p.status !== 'LOST' && <div className={left !== null && left < 0 ? 'text-red-500' : left === 0 ? 'text-orange-500' : ''}>下次追蹤 {fmtDate(p.nextAt)}{left !== null && left < 0 ? '（過期）' : left === 0 ? '（今天）' : ''}</div>}
                  {p.listing && <Link to={`/listings/${p.listing.id}`} className="text-green-700">→ 已轉物件 {p.listing.code} {p.listing.title}</Link>}
                </div>
                {p.note && <div className="text-xs text-gray-600 mt-1 line-clamp-2">{p.note}</div>}
                <div className="flex gap-1 mt-auto pt-2 justify-end">
                  <button onClick={() => setDetail(p.id)} className="text-xs text-brand px-2 py-1">追蹤紀錄</button>
                  <button onClick={() => setEdit(p)} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                  <button onClick={() => remove(p)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {edit && <ProspectForm p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); showToast('已儲存'); }} />}
      {detail && <ProspectDetail id={detail} onClose={() => { setDetail(null); load(); }} onEdit={(p) => { setDetail(null); setEdit(p); }} />}
      <Toast msg={toast} />
    </Page>
  );
}

function ProspectForm({ p, onClose, onSaved }: { p: any | null; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const [f, setF] = useState({
    ownerName: p?.ownerName ?? '', phone: p?.phone ?? '', dealType: p?.dealType ?? 'SALE', propertyType: p?.propertyType ?? '',
    city: p?.city ?? '台北市', district: p?.district ?? '', address: p?.address ?? '', community: p?.community ?? '',
    expectedPrice: p?.expectedPrice != null ? String(Number(p.expectedPrice)) : '', source: p?.source ?? '踩線',
    status: p?.status ?? 'NEW', nextAt: p?.nextAt ? toDateInput(new Date(p.nextAt)) : toDateInput(new Date(Date.now() + 2 * 86400000)),
    note: p?.note ?? '', agentId: p?.agent?.id ?? user?.id ?? '', sourceUrl: p?.sourceUrl ?? '',
  });
  const [sourceData, setSourceData] = useState<Import591Data | undefined>(undefined);
  /** 從 591 帶入：屋主（刊登者）、電話、地址、期望價，物件規格寫進備註；簽約轉物件時規格與照片會一起帶過去 */
  function apply591(d: Import591Data) {
    setSourceData(d);
    setDup(false);
    setF((x) => ({
      ...x,
      ownerName: d.ownerName ?? x.ownerName, phone: d.phone ?? x.phone, dealType: d.dealType,
      propertyType: d.propertyType ?? x.propertyType, city: cityOf(d.city) ?? x.city, district: d.district ?? x.district,
      address: d.address ?? x.address, community: d.community ?? x.community,
      expectedPrice: d.price != null ? String(d.price) : x.expectedPrice,
      source: d.posterRole === '仲介' ? '其他' : '網路（591 屋主自售）', sourceUrl: d.sourceUrl,
      note: [x.note, `591：${d.title ?? ''}`, specText(d), d.posterRole && d.posterRole !== '屋主' ? `刊登者：${d.posterRole}` : ''].filter(Boolean).join('\n'),
    }));
  }
  const [err, setErr] = useState('');
  const [dup, setDup] = useState(false);
  const set = (k: string, v: string) => { setF({ ...f, [k]: v }); if (k === 'phone') setDup(false); };
  /** 地址打完 → 自動帶入縣市、行政區 */
  function fillRegion() {
    const r = parseTwAddress(f.address);
    const r2 = r.city ? r : parseTwAddress(`${f.city}${f.address}`);
    if (r2.city) setF((x) => (x.district && x.city === r2.city ? x : { ...x, city: r2.city!, district: r2.district ?? x.district }));
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const body = { ...f, sourceData, propertyType: f.propertyType || null, expectedPrice: f.expectedPrice || null, nextAt: f.nextAt ? new Date(`${f.nextAt}T09:00:00`).toISOString() : null, allowDuplicate: dup };
    try {
      p ? await api.put(`/prospects/${p.id}`, body) : await api.post('/prospects', body);
      onSaved();
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
      if (e.response?.status === 409) setDup(true);
    }
  }
  return (
    <Modal title={p ? '修改開發紀錄' : '新增開發'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        {!p && <Import591 onLoaded={apply591} hint="看到 591 屋主自售／自租的物件：貼網址，自動填入屋主稱呼、電話、地址、期望價與物件規格（讀不到的請手動補）。" />}
        <div className="grid grid-cols-2 gap-3">
          <Field label="屋主稱呼"><input className="input" value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} placeholder="王先生" required /></Field>
          <Field label="電話"><input className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="想要"><select className="input" value={f.dealType} onChange={(e) => set('dealType', e.target.value)}><option value="SALE">賣</option><option value="RENT">租</option></select></Field>
          <Field label="類型"><select className="input" value={f.propertyType} onChange={(e) => set('propertyType', e.target.value)}><option value="">未知</option>{Object.entries(PROPERTY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="縣市"><select className="input" value={f.city} onChange={(e) => set('city', e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="行政區"><input className="input" value={f.district} onChange={(e) => set('district', e.target.value)} placeholder="中山區" /></Field>
        </div>
        <Field label="地址（打完會自動帶入縣市、行政區）"><input className="input" value={f.address} onBlur={fillRegion} onChange={(e) => set('address', e.target.value)} placeholder="踩線看到的門牌，轉物件時必填" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="社區"><input className="input" value={f.community} onChange={(e) => set('community', e.target.value)} /></Field>
          <Field label={`屋主期望（${f.dealType === 'SALE' ? '萬' : '元/月'}）`}><input className="input" type="number" step="any" value={f.expectedPrice} onChange={(e) => set('expectedPrice', e.target.value)} /></Field>
          <Field label="來源"><select className="input" value={f.source} onChange={(e) => set('source', e.target.value)}>{PROSPECT_SOURCES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="狀態"><select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{Object.entries(PROSPECT_STATUS).filter(([k]) => k !== 'SIGNED' || p?.status === 'SIGNED').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
          <Field label="下次追蹤"><input className="input" type="date" value={f.nextAt} onChange={(e) => set('nextAt', e.target.value)} /></Field>
          {isAdmin(user) && <Field label="負責業務"><AgentSelect value={f.agentId} onChange={(v) => set('agentId', v)} /></Field>}
        </div>
        <Field label="備註"><textarea className="input min-h-[70px]" value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="屋況、屋主想法、為什麼要賣…" /></Field>
        {err && <p className="text-sm text-red-500">{err}{dup && '。請先確認是不是同一位屋主；確定要另外建立，請再按一次「仍要儲存」。'}</p>}
        <div className="flex gap-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button className="btn-primary flex-1">{dup ? '仍要儲存' : '儲存'}</button></div>
      </form>
    </Modal>
  );
}

function ProspectDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (p: any) => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [p, setP] = useState<any>(null);
  const [log, setLog] = useState({ content: '', method: '電話', nextAt: toDateInput(new Date(Date.now() + 3 * 86400000)), status: '' });
  const [editLog, setEditLog] = useState<any>(null);
  function load() {
    api.get(`/prospects/${id}`).then((r) => setP(r.data)).catch(() => onClose());
  }
  useEffect(load, [id]);
  if (!p) return null;

  async function addLog(e: React.FormEvent) {
    e.preventDefault();
    if (!log.content.trim()) return;
    await api.post(`/prospects/${id}/logs`, { ...log, status: log.status || undefined, nextAt: log.nextAt ? new Date(`${log.nextAt}T09:00:00`).toISOString() : null });
    setLog({ ...log, content: '', status: '' });
    load();
  }
  async function saveLog() {
    await api.put(`/prospects/${id}/logs/${editLog.id}`, { content: editLog.content, method: editLog.method });
    setEditLog(null);
    load();
  }
  async function removeLog(l: any) {
    if (!confirm('刪除這筆紀錄？')) return;
    await api.delete(`/prospects/${id}/logs/${l.id}`);
    load();
  }
  async function convert() {
    if (!confirm(`${p.ownerName} 簽委託了？會建立屋主資料與一筆「開發中」物件，接著請到物件頁補齊資料。`)) return;
    try {
      const { data } = await api.post(`/prospects/${id}/convert`);
      navigate(`/listings/${data.listingId}`);
    } catch { /* 錯誤訊息已由 api 顯示 */ }
  }

  return (
    <Modal title={`開發：${p.ownerName}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="text-sm space-y-0.5">
          <div className="flex items-center gap-2"><Badge cls={PROSPECT_STATUS[p.status].cls}>{PROSPECT_STATUS[p.status].label}</Badge><span className="text-gray-500">{p.source}・{p.agent?.name}</span>
            <button onClick={() => onEdit(p)} className="ml-auto text-xs text-brand flex items-center gap-0.5"><Pencil className="w-3 h-3" />修改</button></div>
          {p.phone && <a href={`tel:${p.phone}`} className="text-brand text-sm flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{p.phone}</a>}
          <div className="text-gray-600">{[p.city, p.district, p.address].filter(Boolean).join('')}{p.community ? `（${p.community}）` : ''}</div>
          {p.expectedPrice && <div className="text-gray-600">屋主期望 {priceText(p.dealType, p.expectedPrice)}</div>}
          {p.note && <div className="text-gray-500 text-xs whitespace-pre-wrap">{p.note}</div>}
          {p.sourceUrl && <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="text-brand text-xs inline-flex items-center gap-0.5">看來源網頁（591）<ExternalLink className="w-3 h-3" /></a>}
        </div>
        {p.listing ? (
          <Link to={`/listings/${p.listing.id}`} className="block text-sm bg-green-50 text-green-700 rounded-xl px-3 py-2">已轉成物件 {p.listing.code} {p.listing.title} →</Link>
        ) : p.status !== 'LOST' && (
          <button onClick={convert} className="w-full btn-primary text-sm flex items-center justify-center gap-1.5"><ArrowRightCircle className="w-4 h-4" />簽到委託，轉成物件</button>
        )}
        <form onSubmit={addLog} className="bg-warm rounded-xl p-3 space-y-2">
          <textarea className="input min-h-[60px]" placeholder="這次聯繫的內容、屋主態度…" value={log.content} onChange={(e) => setLog({ ...log, content: e.target.value })} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
            <select className="input" value={log.method} onChange={(e) => setLog({ ...log, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
            <input className="input" type="date" value={log.nextAt} onChange={(e) => setLog({ ...log, nextAt: e.target.value })} title="下次追蹤" />
            <select className="input" value={log.status} onChange={(e) => setLog({ ...log, status: e.target.value })}>
              <option value="">狀態不變</option><option value="CONTACTING">聯繫中</option><option value="VISITED">已拜訪</option><option value="LOST">放棄</option>
            </select>
            <button className="btn-primary text-sm flex items-center justify-center gap-1"><MessageSquarePlus className="w-4 h-4" />記錄</button>
          </div>
        </form>
        {p.logs.length === 0 ? <div className="text-xs text-gray-400 text-center py-3">還沒有追蹤紀錄</div> : (
          <div className="divide-y divide-gray-50 max-h-[40vh] overflow-y-auto">
            {p.logs.map((l: any) => (
              <div key={l.id} className="py-2">
                {editLog?.id === l.id ? (
                  <div className="space-y-1.5">
                    <textarea className="input min-h-[50px]" value={editLog.content} onChange={(e) => setEditLog({ ...editLog, content: e.target.value })} />
                    <div className="flex gap-2"><select className="input w-auto" value={editLog.method ?? '電話'} onChange={(e) => setEditLog({ ...editLog, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
                      <button type="button" onClick={() => setEditLog(null)} className="btn-secondary text-sm">取消</button><button type="button" onClick={saveLog} className="btn-primary text-sm">儲存</button></div>
                  </div>
                ) : (
                  <>
                    <div className="text-xs text-gray-400 flex items-center gap-1">
                      <span className="flex-1">{fmtDate(l.createdAt, true)}・{l.method ?? ''}・{l.user?.name ?? ''}{l.nextAt ? `・下次 ${fmtDate(l.nextAt)}` : ''}</span>
                      {(isAdmin(user) || l.userId === user?.id) && <>
                        <button onClick={() => setEditLog(l)} className="p-1 hover:text-brand"><Pencil className="w-3 h-3" /></button>
                        <button onClick={() => removeLog(l)} className="p-1 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                      </>}
                    </div>
                    <div className="text-sm text-gray-700 whitespace-pre-wrap">{l.content}</div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
