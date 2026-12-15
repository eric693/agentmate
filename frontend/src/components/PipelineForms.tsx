import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api from '../api/client';
import { Listing } from '../types';
import { AgentSelect, ClientPicker, Field, ListingPicker, Modal, useTeam } from './ui';
import { toDateInput, toLocalInput } from '../lib/labels';
import { useAuth } from '../context/AuthContext';

function useSave(onSaved: (data?: any) => void) {
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setErr('');
    setSaving(true);
    try {
      const r = await fn();
      onSaved((r as { data?: unknown } | undefined)?.data);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    } finally {
      setSaving(false);
    }
  }
  return { err, setErr, saving, run };
}

function Buttons({ onClose, saving, label = '儲存' }: { onClose: () => void; saving: boolean; label?: string }) {
  return (
    <div className="flex gap-2 pt-2">
      <button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button>
      <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? '儲存中...' : label}</button>
    </div>
  );
}

// ── 預約帶看 ──
export function ShowingForm({ listingId = '', clientId = '', showing, onClose, onSaved }: { listingId?: string; clientId?: string; showing?: any; onClose: () => void; onSaved: (r?: any) => void }) {
  const { user } = useAuth();
  const next = new Date();
  next.setHours(next.getHours() + 1, 0, 0, 0);
  const [f, setF] = useState(showing
    ? { listingId: showing.listing.id, clientId: showing.client.id, scheduledAt: toLocalInput(new Date(showing.scheduledAt)), agentId: showing.agent?.id ?? showing.agentId ?? '' }
    : { listingId, clientId, scheduledAt: toLocalInput(next), agentId: user?.id ?? '' });
  const { err, saving, run } = useSave(onSaved);
  return (
    <Modal title={showing ? '修改帶看' : '預約帶看'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const body = { ...f, scheduledAt: new Date(f.scheduledAt).toISOString() };
          run(() => (showing ? api.put(`/showings/${showing.id}`, body) : api.post('/showings', body)));
        }}
        className="space-y-3"
      >
        <Field label="物件"><ListingPicker value={f.listingId} onChange={(v) => setF({ ...f, listingId: v })} /></Field>
        <Field label="客戶"><ClientPicker value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} /></Field>
        <Field label="時間"><input className="input" type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} required /></Field>
        <Field label="帶看業務"><AgentSelect value={f.agentId} onChange={(v) => setF({ ...f, agentId: v })} /></Field>
        <p className="text-xs text-gray-400">帶看前 2 小時，系統會 LINE 提醒帶看業務（含地址、鑰匙資訊）。店長在「設定」開啟簡訊後，預約完成與帶看前一天也會自動傳簡訊給客戶。</p>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <Buttons onClose={onClose} saving={saving} label={showing ? '儲存' : '預約'} />
      </form>
    </Modal>
  );
}

// ── 帶看回饋 ──
export function ShowingFeedback({ showing, onClose, onSaved }: { showing: { id: string; status: string; interest?: number | null; feedback?: string | null }; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState(showing.status === 'SCHEDULED' ? 'DONE' : showing.status);
  const [interest, setInterest] = useState(showing.interest ?? 3);
  const [feedback, setFeedback] = useState(showing.feedback ?? '');
  const { err, saving, run } = useSave(onSaved);
  return (
    <Modal title="帶看結果" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => api.put(`/showings/${showing.id}`, { status, interest, feedback })); }} className="space-y-3">
        <Field label="結果">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="DONE">已帶看</option><option value="NO_SHOW">客戶未到</option><option value="CANCELLED">取消</option><option value="SCHEDULED">仍預約中</option>
          </select>
        </Field>
        {status === 'DONE' && (
          <Field label={`客戶喜好度：${'★'.repeat(interest)}${'☆'.repeat(5 - interest)}`}>
            <input type="range" min={1} max={5} value={interest} onChange={(e) => setInterest(Number(e.target.value))} className="w-full" />
          </Field>
        )}
        <Field label="看後回饋"><textarea className="input min-h-[90px]" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="喜歡哪裡、在意什麼、可接受價格…" /></Field>
        {err && <p className="text-sm text-red-500">{err}</p>}
        <Buttons onClose={onClose} saving={saving} />
      </form>
    </Modal>
  );
}

// ── 出價 ──
export function OfferForm({ listingId = '', clientId = '', offer, onClose, onSaved }: { listingId?: string; clientId?: string; offer?: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(offer
    ? { listingId: offer.listing.id, clientId: offer.client.id, kind: offer.kind, price: String(Number(offer.price)), deposit: offer.deposit ? String(offer.deposit) : '', validUntil: offer.validUntil ? toDateInput(new Date(offer.validUntil)) : '', note: offer.note ?? '', agentId: offer.agent?.id ?? offer.agentId ?? '' }
    : { listingId, clientId, kind: 'DEPOSIT', price: '', deposit: '', validUntil: toDateInput(new Date(Date.now() + 3 * 86400000)), note: '', agentId: '' });
  const [listing, setListing] = useState<Listing | undefined>();
  const { err, saving, run } = useSave(onSaved);
  useEffect(() => {
    const id = offer?.listing.id ?? listingId;
    if (id) api.get(`/listings/${id}`).then((r) => setListing(r.data)).catch(() => {});
  }, [listingId]);
  const unit = listing?.dealType === 'RENT' ? '元/月' : '萬';
  return (
    <Modal title={offer ? '修改出價' : '登記出價'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const body = { ...f, agentId: f.agentId || undefined, validUntil: f.validUntil ? new Date(`${f.validUntil}T23:59:59`).toISOString() : null };
          run(() => (offer ? api.put(`/offers/${offer.id}`, body) : api.post('/offers', body)));
        }}
        className="space-y-3"
      >
        {offer ? (
          <div className="text-sm bg-warm rounded-lg px-3 py-2">{offer.listing.code} {offer.listing.title}・{offer.client.name}</div>
        ) : (
          <>
            <Field label="物件"><ListingPicker value={f.listingId} onChange={(v, l) => { setF({ ...f, listingId: v }); setListing(l); }} /></Field>
            <Field label="客戶"><ClientPicker value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} /></Field>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="方式">
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              <option value="DEPOSIT">斡旋金</option><option value="OFFER">要約書</option>
            </select>
          </Field>
          <Field label={`出價（${unit}）`}><input className="input" type="number" step="any" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} required /></Field>
          {f.kind === 'DEPOSIT' && <Field label="斡旋金（元）"><input className="input" type="number" value={f.deposit} onChange={(e) => setF({ ...f, deposit: e.target.value })} /></Field>}
          <Field label="有效期限"><input className="input" type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} /></Field>
        </div>
        {listing && <p className="text-xs text-gray-500">開價 {Number(listing.price ?? 0).toLocaleString()} {unit}{listing.floorPrice ? `・底價 ${Number(listing.floorPrice).toLocaleString()} ${unit}` : ''}</p>}
        <Field label="備註"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {offer && <Field label="承辦業務"><AgentSelect value={f.agentId} onChange={(v) => setF({ ...f, agentId: v })} /></Field>}
        {!offer && <p className="text-xs text-gray-400">登記後物件會自動變成「議價中」；過了有效期限沒結果，系統會自動標逾期並提醒退斡旋金。</p>}
        {err && <p className="text-sm text-red-500">{err}</p>}
        <Buttons onClose={onClose} saving={saving} label={offer ? '儲存' : '登記'} />
      </form>
    </Modal>
  );
}

// ── 成交 ──
type Split = { userId: string; role: string; percent: number };

export function DealForm({ listingId = '', clientId = '', price = '', deal, onClose, onSaved }: { listingId?: string; clientId?: string; price?: string; deal?: any; onClose: () => void; onSaved: (warning?: string | null) => void }) {
  const { user } = useAuth();
  const team = useTeam();
  const [listing, setListing] = useState<Listing | undefined>();
  const [f, setF] = useState(deal
    ? { listingId: deal.listing.id, clientId: deal.client?.id ?? '', price: String(Number(deal.price)), signedAt: toDateInput(new Date(deal.signedAt)), sellerFee: String(deal.sellerFee), buyerFee: String(deal.buyerFee), note: deal.note ?? '' }
    : { listingId, clientId, price, signedAt: toDateInput(new Date()), sellerFee: '', buyerFee: '', note: '' });
  const [splits, setSplits] = useState<Split[]>(deal ? deal.splits.map((s: any) => ({ userId: s.userId ?? s.user?.id, role: s.role, percent: Number(s.percent) })) : []);
  const touched = useState(!deal);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  // 出租成交：同時建立租約（公司代管／包租）
  const [lease, setLease] = useState({ on: false, kind: '代管', tenantName: '', tenantPhone: '', startDate: '', endDate: '', deposit: '', payDay: '' });

  useEffect(() => {
    if (!f.listingId) return;
    api.get(`/listings/${f.listingId}`).then((r) => setListing(r.data)).catch(() => {});
  }, [f.listingId]);

  // 預設分配：開發（物件負責人）／銷售（自己）各半；同一人就 100%
  useEffect(() => {
    if (!listing || splits.length) return;
    const dev = listing.agentId ?? user?.id ?? '';
    const sales = user?.id ?? '';
    setSplits(dev && dev !== sales ? [{ userId: dev, role: '開發', percent: 50 }, { userId: sales, role: '銷售', percent: 50 }] : [{ userId: sales, role: '開發＋銷售', percent: 100 }]);
  }, [listing]);

  // 依物件費率帶入服務費建議值
  useEffect(() => {
    if (!touched[0]) return; // 修改既有成交：不要自動覆蓋原本的服務費
    if (!listing || !f.price) return;
    const p = Number(f.price);
    const base = listing.dealType === 'SALE' ? p * 10000 : p;
    const s = listing.sellerFeeRate != null ? Math.round((base * Number(listing.sellerFeeRate)) / 100) : '';
    const b = listing.buyerFeeRate != null ? Math.round((base * Number(listing.buyerFeeRate)) / 100) : '';
    setF((x) => ({ ...x, sellerFee: String(s), buyerFee: String(b) }));
  }, [listing, f.price]);

  const total = (Number(f.sellerFee) || 0) + (Number(f.buyerFee) || 0);
  const sum = splits.reduce((t, s) => t + (Number(s.percent) || 0), 0);
  const sale = listing?.dealType !== 'RENT';
  const limit = listing && f.price ? (sale ? Number(f.price) * 10000 * 0.06 : Number(f.price) * 1.5) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (Math.abs(sum - 100) > 0.01) return setErr(`業績分配加總要是 100%（目前 ${sum}%）`);
    setSaving(true);
    try {
      const leaseBody = !deal && !sale && lease.on ? {
        kind: lease.kind, tenantName: lease.tenantName || undefined, tenantPhone: lease.tenantPhone || undefined,
        startDate: lease.startDate ? new Date(`${lease.startDate}T00:00:00+08:00`).toISOString() : undefined,
        endDate: lease.endDate ? new Date(`${lease.endDate}T00:00:00+08:00`).toISOString() : undefined,
        deposit: lease.deposit || undefined, payDay: lease.payDay || undefined,
      } : undefined;
      const body = { ...f, clientId: f.clientId || null, signedAt: new Date(`${f.signedAt}T12:00:00`).toISOString(), splits, lease: leaseBody };
      if (deal) {
        await api.put(`/deals/${deal.id}`, body);
        onSaved(null);
      } else {
        const { data } = await api.post('/deals', body);
        onSaved(data.warning);
      }
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={deal ? '修改成交' : '登錄成交'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        {deal ? <div className="text-sm bg-warm rounded-lg px-3 py-2">{deal.listing.code} {deal.listing.title}</div> : <Field label="物件"><ListingPicker value={f.listingId} onChange={(v) => { setF({ ...f, listingId: v }); setSplits([]); }} /></Field>}
        <Field label="買方／承租方（選填）"><ClientPicker value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={sale ? '成交價（萬）' : '成交月租（元）'}><input className="input" type="number" step="any" value={f.price} onChange={(e) => { touched[1](true); setF({ ...f, price: e.target.value }); }} required /></Field>
          <Field label="簽約日"><input className="input" type="date" value={f.signedAt} onChange={(e) => setF({ ...f, signedAt: e.target.value })} /></Field>
          <Field label={sale ? '賣方服務費（元）' : '出租方服務費（元）'}><input className="input" type="number" value={f.sellerFee} onChange={(e) => setF({ ...f, sellerFee: e.target.value })} /></Field>
          <Field label={sale ? '買方服務費（元）' : '承租方服務費（元）'}><input className="input" type="number" value={f.buyerFee} onChange={(e) => setF({ ...f, buyerFee: e.target.value })} /></Field>
        </div>
        <div className={`text-xs rounded-lg px-3 py-2 ${limit && total > limit ? 'bg-red-50 text-red-600' : 'bg-warm text-gray-600'}`}>
          服務費合計 NT${total.toLocaleString()}
          {limit != null && `（法定上限 NT$${Math.round(limit).toLocaleString()}${total > limit ? '，已超過！' : ''}）`}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-gray-500">業績分配（加總 {sum}%）</span>
            <button type="button" onClick={() => setSplits([...splits, { userId: team[0]?.id ?? '', role: '協助', percent: 0 }])} className="text-xs text-brand flex items-center gap-0.5"><Plus className="w-3 h-3" />加一位</button>
          </div>
          <div className="space-y-2">
            {splits.map((s, i) => (
              <div key={i} className="flex gap-2 items-center">
                <select className="input flex-1" value={s.userId} onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, userId: e.target.value } : x)))}>
                  {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <input className="input w-20" value={s.role} onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
                <input className="input w-20" type="number" value={s.percent} onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) } : x)))} />
                <span className="text-xs text-gray-400 w-20 text-right">{Math.round((total * (Number(s.percent) || 0)) / 100).toLocaleString()}</span>
                <button type="button" onClick={() => setSplits(splits.filter((_, j) => j !== i))} className="text-gray-300 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
        <Field label="備註"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {!deal && listing && !sale && (
          <div className="bg-warm rounded-xl p-3 space-y-2">
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" checked={lease.on} onChange={(e) => setLease({ ...lease, on: e.target.checked })} />
              <span><span className="font-semibold">同時建立租約</span>（公司代管／包租的物件）<br /><span className="text-xs text-gray-500">建立後在「租約」頁收租、到期與逾期都會自動提醒。月租帶成交月租，承租人沒填就用上面選的客戶。</span></span>
            </label>
            {lease.on && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="類型"><select className="input" value={lease.kind} onChange={(e) => setLease({ ...lease, kind: e.target.value })}><option>代管</option><option>包租</option><option>其他</option></select></Field>
                <Field label="每月繳租日（預設起租日）"><input className="input" type="number" min={1} max={31} value={lease.payDay} onChange={(e) => setLease({ ...lease, payDay: e.target.value })} /></Field>
                <Field label="承租人（選填）"><input className="input" value={lease.tenantName} onChange={(e) => setLease({ ...lease, tenantName: e.target.value })} placeholder="預設：客戶姓名" /></Field>
                <Field label="承租人電話（選填）"><input className="input" value={lease.tenantPhone} onChange={(e) => setLease({ ...lease, tenantPhone: e.target.value })} placeholder="預設：客戶電話" /></Field>
                <Field label="起租日（預設簽約日）"><input className="input" type="date" value={lease.startDate} onChange={(e) => setLease({ ...lease, startDate: e.target.value })} /></Field>
                <Field label="到期日（預設一年）"><input className="input" type="date" value={lease.endDate} onChange={(e) => setLease({ ...lease, endDate: e.target.value })} /></Field>
                <Field label="押金（元）"><input className="input" type="number" value={lease.deposit} onChange={(e) => setLease({ ...lease, deposit: e.target.value })} /></Field>
              </div>
            )}
          </div>
        )}
        {!deal && <p className="text-xs text-gray-400">成交後物件標為「已成交」、客戶標為「已成交」，同物件其他出價自動結束。</p>}
        {err && <p className="text-sm text-red-500">{err}</p>}
        <Buttons onClose={onClose} saving={saving} label={deal ? '儲存' : '登錄成交'} />
      </form>
    </Modal>
  );
}
