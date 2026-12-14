import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Phone, KeyRound, Pencil, Trash2, MessagesSquare, Undo2, AlertTriangle } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { AgentFilter, Badge, Empty, ExportButton, SearchInput, Toast, useDebounced, useToast } from '../components/ui';
import { exportXlsx } from '../lib/download';
import { DealForm, OfferForm, ShowingFeedback, ShowingForm } from '../components/PipelineForms';
import { ShowingNotesModal } from '../components/Notes';
import { DealSopModal, ShowingSopModal, SopButton, filingAlerts } from '../components/SopChecklist';
import { DEAL_SOP, SHOWING_SOP } from '../lib/sop';
import { DEAL_STAGES, KEY_STATUS, OFFER_STATUS, SHOWING_STATUS, fmtDate, money, priceText } from '../lib/labels';
import { isAdmin } from '../lib/permissions';
import { useAuth } from '../context/AuthContext';

// ══ 帶看 ═════════════════════════════════════════════════════
export function Showings() {
  const [list, setList] = useState<any[]>([]);
  const [range, setRange] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [agent, setAgent] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [modal, setModal] = useState<null | 'new' | { feedback: any } | { edit: any } | { notes: any } | { sop: any }>(null);
  const [toast, showToast] = useToast();

  function load() {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const p = new URLSearchParams(range === 'upcoming' ? { from: now.toISOString() } : range === 'past' ? { to: now.toISOString(), from: new Date(now.getTime() - 90 * 86400000).toISOString() } : {});
    if (agent) p.set('agentId', agent);
    if (status) p.set('status', status);
    if (dq.trim()) p.set('q', dq.trim());
    api.get(`/showings?${p}`).then((r) => setList(range === 'upcoming' ? r.data : r.data.reverse())).catch(() => {});
  }
  useEffect(load, [range, agent, status, dq]);

  async function remove(s: any) {
    if (!confirm(`刪除這筆帶看？（${s.listing.code} ${s.client.name}）`)) return;
    try {
      await api.delete(`/showings/${s.id}`);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error ?? '刪除失敗');
    }
  }

  let lastDay = '';
  return (
    <Page title="帶看" actions={<button onClick={() => setModal('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />預約帶看</button>}>
      <div className="flex gap-2 mb-2">
        {([['upcoming', '今天以後'], ['past', '過去 90 天'], ['all', '全部']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setRange(k)} className={`text-sm px-3 py-1.5 rounded-lg ${range === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{l}</button>
        ))}
      </div>
      <div className="flex gap-2 mb-4 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="搜尋物件編號、案名、地址、客戶姓名、電話" />
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">全部狀態</option>
          {Object.entries(SHOWING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <AgentFilter value={agent} onChange={setAgent} />
      </div>
      {list.length === 0 ? <Empty>沒有帶看</Empty> : (
        <div className="space-y-1">
          {list.map((s) => {
            const day = new Date(s.scheduledAt).toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'short' });
            const header = day !== lastDay ? day : null;
            lastDay = day;
            return (
              <div key={s.id}>
                {header && <div className="text-xs font-semibold text-gray-500 mt-3 mb-1">{header}</div>}
                <div className="bg-white rounded-xl border border-gray-100 p-3 flex items-start gap-3">
                  <div className="text-sm font-bold text-brand w-12">{new Date(s.scheduledAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}</div>
                  <div className="flex-1 min-w-0">
                    <Link to={`/listings/${s.listing.id}`} className="text-sm font-medium text-gray-800 hover:text-brand">{s.listing.code} {s.listing.title}</Link>
                    <div className="text-xs text-gray-500 truncate">{s.listing.address}</div>
                    <div className="text-xs text-gray-500">
                      <Link to={`/clients/${s.client.id}`} className="hover:text-brand">{s.client.name}</Link> <a href={`tel:${s.client.phone}`} className="text-brand"><Phone className="w-3 h-3 inline" />{s.client.phone}</a>・{s.agent?.name}
                    </div>
                    <div className="text-xs text-gray-400 flex items-center gap-1"><KeyRound className="w-3 h-3" />{KEY_STATUS[s.listing.keyStatus]}{s.listing.keyNote ? `（${s.listing.keyNote}）` : ''}</div>
                    {s.feedback && <div className="text-xs text-gray-600 mt-0.5">{s.interest ? `${'★'.repeat(s.interest)} ` : ''}{s.feedback}</div>}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge cls={SHOWING_STATUS[s.status].cls}>{SHOWING_STATUS[s.status].label}</Badge>
                    <button onClick={() => setModal({ feedback: s })} className="text-xs text-brand">{s.status === 'SCHEDULED' ? '填結果' : '改結果'}</button>
                    <button onClick={() => setModal({ notes: s })} className="text-xs text-gray-500 hover:text-brand flex items-center gap-0.5"><MessagesSquare className="w-3 h-3" />洽談{s._count?.followUps ? `（${s._count.followUps}）` : ''}</button>
                    <SopButton defs={SHOWING_SOP} state={s.sop} onClick={() => setModal({ sop: s })} />
                    <div className="flex gap-1">
                      <button onClick={() => setModal({ edit: s })} title="修改時間／業務" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => remove(s)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {modal === 'new' && <ShowingForm onClose={() => setModal(null)} onSaved={(r) => { setModal(null); load(); if (r?.sms) showToast(r.sms.ok ? '已預約，確認簡訊已傳給客戶' : `已預約（簡訊沒送出：${r.sms.error}）`); }} />}
      {modal && typeof modal === 'object' && 'sop' in modal && <ShowingSopModal showing={modal.sop} onClose={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'notes' in modal && <ShowingNotesModal showing={modal.notes} onClose={() => { setModal(null); load(); }} />}
      <Toast msg={toast} />
      {modal && typeof modal === 'object' && 'feedback' in modal && <ShowingFeedback showing={modal.feedback} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'edit' in modal && <ShowingForm showing={modal.edit} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </Page>
  );
}

// ══ 出價 ═════════════════════════════════════════════════════
export function Offers() {
  const [list, setList] = useState<any[]>([]);
  const [status, setStatus] = useState('PENDING');
  const [kind, setKind] = useState('');
  const [dealType, setDealType] = useState('');
  const [agent, setAgent] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [modal, setModal] = useState<null | 'new' | { deal: any } | { edit: any }>(null);
  const [toast, showToast] = useToast();

  function load() {
    const p = new URLSearchParams();
    if (status) p.set('status', status);
    if (kind) p.set('kind', kind);
    if (dealType) p.set('dealType', dealType);
    if (agent) p.set('agentId', agent);
    if (dq.trim()) p.set('q', dq.trim());
    api.get(`/offers?${p}`).then((r) => setList(r.data)).catch(() => {});
  }
  useEffect(load, [status, kind, dealType, agent, dq]);

  async function remove(o: any) {
    if (!confirm(`刪除這筆出價？（${o.listing.code} ${o.client.name}）`)) return;
    try {
      await api.delete(`/offers/${o.id}`);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error ?? '刪除失敗');
    }
  }

  async function update(o: any, body: Record<string, unknown>) {
    await api.put(`/offers/${o.id}`, body);
    load();
  }
  async function counter(o: any) {
    const v = prompt(`屋主回價（${o.listing.dealType === 'SALE' ? '萬' : '元'}）`, o.counterPrice ? String(Number(o.counterPrice)) : '');
    if (v !== null) update(o, { counterPrice: v || null });
  }

  return (
    <Page title="出價" actions={<button onClick={() => setModal('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />登記出價</button>}>
      <div className="flex gap-1 mb-4 overflow-x-auto">
        {[['PENDING', '議價中'], ['ACCEPTED', '屋主同意'], ['REJECTED', '不同意'], ['WITHDRAWN', '撤回'], ['EXPIRED', '逾期'], ['', '全部']].map(([k, l]) => (
          <button key={k} onClick={() => setStatus(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${status === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{l}</button>
        ))}
      </div>
      <div className="flex gap-2 mb-4 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="搜尋物件編號、案名、客戶姓名、電話" />
        <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">斡旋金＋要約書</option><option value="DEPOSIT">斡旋金</option><option value="OFFER">要約書</option>
        </select>
        <select className="input w-auto" value={dealType} onChange={(e) => setDealType(e.target.value)}>
          <option value="">買賣＋租賃</option><option value="SALE">買賣</option><option value="RENT">租賃</option>
        </select>
        <AgentFilter value={agent} onChange={setAgent} />
      </div>
      {list.length === 0 ? <Empty>沒有出價紀錄</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
          {list.map((o) => {
            const gap = o.listing.price ? Number(o.listing.price) - Number(o.price) : null;
            return (
              <div key={o.id} className="p-3 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[220px]">
                  <Link to={`/listings/${o.listing.id}`} className="text-sm font-medium text-gray-800 hover:text-brand">{o.listing.code} {o.listing.title}</Link>
                  <div className="text-xs text-gray-600">
                    {o.client.name} 出價 <b>{priceText(o.listing.dealType, o.price)}</b>
                    {o.counterPrice && <span className="text-amber-600">・屋主回 {priceText(o.listing.dealType, o.counterPrice)}</span>}
                    {gap !== null && gap > 0 && <span className="text-gray-400">・距開價 {gap.toLocaleString()}</span>}
                  </div>
                  <div className="text-xs text-gray-400">{o.kind === 'DEPOSIT' ? `斡旋金 ${o.deposit ? money(o.deposit) : '—'}` : '要約書'}・有效至 {fmtDate(o.validUntil)}・{o.agent?.name}</div>
                </div>
                <Badge cls={OFFER_STATUS[o.status].cls}>{OFFER_STATUS[o.status].label}</Badge>
                <button onClick={() => setModal({ edit: o })} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(o)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                {o.status === 'PENDING' && (
                  <div className="flex gap-1">
                    <button onClick={() => counter(o)} className="text-xs px-2 py-1 border border-gray-200 rounded-lg">回價</button>
                    <button onClick={() => update(o, { status: 'REJECTED' })} className="text-xs px-2 py-1 border border-gray-200 rounded-lg">不同意</button>
                    <button onClick={() => update(o, { status: 'WITHDRAWN' })} className="text-xs px-2 py-1 border border-gray-200 rounded-lg">撤回</button>
                    <button onClick={() => setModal({ deal: o })} className="text-xs px-2 py-1 bg-brand text-white rounded-lg">同意→成交</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {modal === 'new' && <OfferForm onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'edit' in modal && <OfferForm offer={modal.edit} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'deal' in modal && (
        <DealForm
          listingId={modal.deal.listing.id} clientId={modal.deal.client.id} price={String(Number(modal.deal.counterPrice ?? modal.deal.price))}
          onClose={() => setModal(null)}
          onSaved={(w) => { setModal(null); load(); if (w) alert(w); else showToast('已登錄成交 🎉'); }}
        />
      )}
      <Toast msg={toast} />
    </Page>
  );
}

// ══ 成交 ═════════════════════════════════════════════════════
export function Deals() {
  const { user } = useAuth();
  const [list, setList] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [params, setParams] = useSearchParams();
  const [sop, setSop] = useState<any>(null);
  const [stageF, setStageF] = useState('');
  const [dealType, setDealType] = useState('');
  const [agent, setAgent] = useState('');
  const [year, setYear] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [toast, showToast] = useToast();
  const thisYear = new Date().getFullYear();

  function dealParams() {
    const p = new URLSearchParams();
    if (stageF) p.set('stage', stageF);
    if (dealType) p.set('dealType', dealType);
    if (agent) p.set('agentId', agent);
    if (year) {
      p.set('from', new Date(Number(year), 0, 1).toISOString());
      p.set('to', new Date(Number(year) + 1, 0, 1).toISOString());
    }
    if (dq.trim()) p.set('q', dq.trim());
    return p;
  }
  function load() {
    api.get(`/deals?${dealParams()}`).then((r) => setList(r.data)).catch(() => {});
  }
  useEffect(load, [stageF, dealType, agent, year, dq]);
  // 從通知點進來（/deals?sop=id）直接打開那筆的 SOP
  const sopId = params.get('sop');
  useEffect(() => {
    if (!sopId) return;
    api.get('/deals').then((r) => {
      const d = r.data.find((x: any) => x.id === sopId);
      if (d) setSop(d);
      setParams((p) => { p.delete('sop'); return p; }, { replace: true });
    }).catch(() => {});
  }, [sopId]);

  async function stage(d: any, s: string) {
    const label = (k: string) => DEAL_STAGES.find((x) => x.key === k)?.label ?? k;
    const cur = DEAL_STAGES.findIndex((x) => x.key === d.stage);
    const next = DEAL_STAGES.findIndex((x) => x.key === s);
    if (s === d.stage) return;
    if (s === 'CANCELLED' && !confirm('確定解約？物件會回到「委託中」，客戶回到「追蹤中」，這筆不再計入業績。')) return;
    if (d.stage === 'CANCELLED' && !confirm(`取消解約，回到「${label(s)}」？物件、客戶會再改回「已成交」。`)) return;
    if (d.stage !== 'CANCELLED' && next >= 0 && next < cur && !confirm(`進度改回「${label(s)}」？（點錯時用）\n「${label(d.stage)}」等後面階段的完成日期會清掉。`)) return;
    await api.put(`/deals/${d.id}`, { stage: s });
    load();
    showToast(`進度已改為「${label(s)}」`);
  }
  async function remove(d: any) {
    if (!confirm('刪除這筆成交紀錄？（一般請用「解約」保留紀錄）')) return;
    await api.delete(`/deals/${d.id}`);
    load();
  }

  return (
    <Page title="成交" sub="簽約 → 用印 → 完稅 → 交屋" actions={<><ExportButton onExport={() => exportXlsx('/deals/export.xlsx', Object.fromEntries(dealParams()), '成交清單')} /><button onClick={() => setShowAdd(true)} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />登錄成交</button></>}>
      <div className="flex gap-2 mb-4 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="搜尋物件編號、案名、買方／承租方" />
        <select className="input w-auto" value={stageF} onChange={(e) => setStageF(e.target.value)}>
          <option value="">全部階段</option>
          {DEAL_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          <option value="CANCELLED">已解約</option>
        </select>
        <select className="input w-auto" value={dealType} onChange={(e) => setDealType(e.target.value)}>
          <option value="">買賣＋租賃</option><option value="SALE">買賣</option><option value="RENT">租賃</option>
        </select>
        <select className="input w-auto" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">全部年度</option>
          {[0, 1, 2, 3].map((i) => <option key={i} value={thisYear - i}>{thisYear - i} 年</option>)}
        </select>
        <AgentFilter value={agent} onChange={setAgent} />
      </div>
      {list.length === 0 ? <Empty>還沒有成交紀錄</Empty> : (
        <div className="space-y-3">
          {list.map((d) => {
            const idx = DEAL_STAGES.findIndex((s) => s.key === d.stage);
            const cancelled = d.stage === 'CANCELLED';
            return (
              <div key={d.id} className={`bg-white rounded-2xl border border-gray-100 p-4 ${cancelled ? 'opacity-60' : ''}`}>
                <div className="flex items-start gap-3 flex-wrap">
                  <div className="flex-1 min-w-[200px]">
                    <Link to={`/listings/${d.listing.id}`} className="font-semibold text-gray-800 hover:text-brand">{d.listing.code} {d.listing.title}</Link>
                    <div className="text-xs text-gray-500">{d.dealType === 'SALE' ? '買方' : '承租方'}：{d.client?.name ?? '—'}・{fmtDate(d.signedAt)} 簽約</div>
                    <div className="text-xs text-gray-500">分配：{d.splits.map((s: any) => `${s.user?.name ?? '—'} ${s.role} ${Number(s.percent)}%（${money(s.amount)}）`).join('、')}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-brand">{priceText(d.dealType, d.price)}</div>
                    <button onClick={() => setEdit(d)} className="text-xs text-gray-500 hover:text-brand">服務費 {money(d.sellerFee + d.buyerFee)}</button>
                  </div>
                </div>
                {cancelled ? (
                  <div className="text-xs text-red-500 mt-2 flex items-center gap-2">已解約
                    <button onClick={() => stage(d, 'SIGNED')} className="text-gray-500 hover:text-brand flex items-center gap-0.5"><Undo2 className="w-3 h-3" />取消解約（點錯時用）</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 mt-3">
                    {DEAL_STAGES.map((s, i) => (
                      <button key={s.key} onClick={() => stage(d, s.key)} title={i < idx ? '點錯了？按這裡改回這個階段' : i === idx ? '目前階段' : `進到「${s.label}」`}
                        className={`flex-1 text-xs py-1.5 rounded-lg ${i < idx ? 'bg-brand text-white hover:bg-brand/80' : i === idx ? 'bg-brand text-white ring-2 ring-brand/30 cursor-default' : 'bg-gray-100 text-gray-500 hover:bg-brand/10'}`}>
                        {s.label}
                      </button>
                    ))}
                    <button onClick={() => stage(d, 'CANCELLED')} className="text-xs px-2 text-gray-400 hover:text-red-500">解約</button>
                  </div>
                )}
                {filingAlerts(d).map((a) => (
                  <button key={a.label} onClick={() => setSop(d)} className={`mt-2 w-full text-left text-xs rounded-lg px-2 py-1 flex items-center gap-1 ${a.left <= 3 ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>
                    <AlertTriangle className="w-3 h-3" />{a.label}：{a.left < 0 ? `已逾期 ${-a.left} 天` : a.left === 0 ? '今天到期' : `剩 ${a.left} 天`}（完成後到 SOP 打勾）
                  </button>
                ))}
                <div className="flex justify-end items-center gap-3 mt-2 text-xs">
                  {!cancelled && <SopButton defs={DEAL_SOP} state={d.sop} dealType={d.dealType} onClick={() => setSop(d)} />}
                  <button onClick={() => setEdit(d)} className="text-gray-500 hover:text-brand flex items-center gap-1"><Pencil className="w-3 h-3" />修改</button>
                  {isAdmin(user) && <button onClick={() => remove(d)} className="text-gray-400 hover:text-red-500 flex items-center gap-1"><Trash2 className="w-3 h-3" />刪除</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {sop && <DealSopModal deal={sop} onClose={() => { setSop(null); load(); }} />}
      {edit && <DealForm deal={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); showToast('已更新成交資料'); }} />}
      {showAdd && <DealForm onClose={() => setShowAdd(false)} onSaved={(w) => { setShowAdd(false); load(); if (w) alert(w); else showToast('已登錄成交 🎉'); }} />}
      <Toast msg={toast} />
    </Page>
  );
}
