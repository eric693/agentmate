import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Share2, KeyRound, Eye, Handshake, BadgeDollarSign, Trash2, Phone, Copy, Building2, Sparkles, RefreshCw, Megaphone, FileText, LineChart } from 'lucide-react';
import { CompletenessCard, DocumentsTab, PostingModal, RealPriceTab } from '../components/ListingExtras';
import MandatePanel from '../components/MandatePanel';
import { NotesPanel } from '../components/Notes';
import api from '../api/client';
import { HelpButton } from '../components/Layout';
import { Badge, Empty, Toast, useToast } from '../components/ui';
import ListingForm from '../components/ListingForm';
import { DealForm, OfferForm, ShowingFeedback, ShowingForm } from '../components/PipelineForms';
import {
  GRADE_CLS, KEY_STATUS, LISTING_STATUS, OFFER_STATUS, PROPERTY_TYPES, SHOWING_STATUS, DEAL_STAGES,
  daysUntil, fmtDate, layoutText, money, priceText,
} from '../lib/labels';

type Tab = 'notes' | 'showings' | 'offers' | 'matches' | 'realprice' | 'docs' | 'keys' | 'history';

export default function ListingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [l, setL] = useState<any>(null);
  const [tab, setTab] = useState<Tab>('showings');
  const [photo, setPhoto] = useState(0);
  const [matches, setMatches] = useState<any[] | null>(null);
  const [modal, setModal] = useState<null | 'edit' | 'showing' | 'offer' | 'deal' | 'posting' | { feedback: any } | { editShowing: any } | { editOffer: any }>(null);
  const [toast, showToast] = useToast();
  const [dealPrefill, setDealPrefill] = useState<{ clientId?: string; price?: string }>({});
  const [noteCount, setNoteCount] = useState<number | null>(null);
  useEffect(() => {
    api.get(`/listings/${id}/notes`).then((r) => setNoteCount(r.data.length)).catch(() => {});
  }, [id]);

  function load() {
    api.get(`/listings/${id}`).then((r) => setL(r.data)).catch(() => setL(false));
  }
  useEffect(load, [id]);
  useEffect(() => {
    if (tab === 'matches' && matches === null) api.get(`/listings/${id}/matches`).then((r) => setMatches(r.data)).catch(() => setMatches([]));
  }, [tab]);

  if (l === null) return <div className="p-10 text-center text-sm text-gray-400">載入中...</div>;
  if (l === false) return <div className="p-10 text-center text-sm text-gray-400">找不到物件</div>;

  const st = LISTING_STATUS[l.status];
  const left = daysUntil(l.mandateEnd);
  const sale = l.dealType === 'SALE';

  async function copyShare() {
    const text = `【${l.title}】${priceText(l.dealType, l.price)}\n${l.city}${l.district}${l.addressPublic ? ` ${l.addressPublic}` : ''}・${[l.buildingPing ? `${Number(l.buildingPing)}坪` : '', layoutText(l)].filter(Boolean).join('・')}\n${l.shareUrl}`;
    try { await navigator.clipboard.writeText(text); showToast('已複製物件介紹與連結，貼到 LINE 即可'); } catch { prompt('請複製：', text); }
  }
  async function regenShare() {
    if (!confirm('重新產生分享連結？舊連結會失效。')) return;
    await api.post(`/listings/${l.id}/share`);
    load();
    showToast('已重新產生分享連結');
  }
  async function keyAction() {
    if (l.keyStatus === 'OUT') {
      await api.post(`/listings/${l.id}/key/return`);
      showToast('已登記鑰匙歸還');
    } else {
      const purpose = prompt('借鑰匙用途（帶看、量屋、友店借用…）', '帶看');
      if (purpose === null) return;
      await api.post(`/listings/${l.id}/key/out`, { purpose });
      showToast('已登記鑰匙借出');
    }
    load();
  }
  async function setStatus(status: string) {
    await api.put(`/listings/${l.id}`, { status });
    load();
  }
  async function remove() {
    if (!confirm(`刪除物件 ${l.code}？帶看、出價、鑰匙紀錄會一起刪除。`)) return;
    await api.delete(`/listings/${l.id}`);
    navigate('/listings');
  }
  async function offerStatus(o: any, status: string) {
    if (status === 'ACCEPTED') {
      setDealPrefill({ clientId: o.client.id, price: String(Number(o.counterPrice ?? o.price)) });
      setModal('deal');
      return;
    }
    await api.put(`/offers/${o.id}`, { status });
    load();
  }
  async function removeShowing(s: any) {
    if (!confirm('刪除這筆帶看？')) return;
    await api.delete(`/showings/${s.id}`);
    load();
  }
  async function removeOffer(o: any) {
    if (!confirm('刪除這筆出價？')) return;
    await api.delete(`/offers/${o.id}`);
    load();
  }
  async function counter(o: any) {
    const v = prompt(`屋主回價（${sale ? '萬' : '元'}）`, o.counterPrice ? String(Number(o.counterPrice)) : '');
    if (v === null) return;
    await api.put(`/offers/${o.id}`, { counterPrice: v || null });
    load();
  }

  const info: [string, string | null][] = [
    ['類型', PROPERTY_TYPES[l.propertyType]],
    ['格局', layoutText(l) || null],
    ['權狀坪數', l.buildingPing ? `${Number(l.buildingPing)} 坪` : null],
    ['主建物', l.mainPing ? `${Number(l.mainPing)} 坪` : null],
    ['土地', l.landPing ? `${Number(l.landPing)} 坪` : null],
    ['樓層', l.floor ? `${l.floor}${l.totalFloors ? ` / ${l.totalFloors}` : ''} 樓` : null],
    ['屋齡', l.builtYear ? `${new Date().getFullYear() - l.builtYear} 年（${l.builtYear}）` : null],
    ['車位', l.parking],
    ['座向', l.orientation],
    ['管理費', l.managementFee ? `${l.managementFee.toLocaleString()} 元/月` : null],
    ['社區', l.community],
    ['單價', sale && l.price && l.buildingPing ? `${(Number(l.price) / Number(l.buildingPing)).toFixed(1)} 萬/坪` : null],
  ];

  return (
    <div className="px-4 md:px-6 py-5 max-w-6xl">
      <button onClick={() => navigate(-1)} className="text-sm text-gray-500 flex items-center gap-1 mb-3"><ArrowLeft className="w-4 h-4" />返回</button>

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-3">
          <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
            <div className="aspect-[16/10] bg-gray-100">
              {l.photos.length ? <img src={l.photos[photo]} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-gray-300"><Building2 className="w-14 h-14" /></div>}
            </div>
            {l.photos.length > 1 && (
              <div className="flex gap-1.5 p-2 overflow-x-auto">
                {l.photos.map((p: string, i: number) => (
                  <button key={i} onClick={() => setPhoto(i)} className={`w-16 h-12 flex-shrink-0 rounded-lg overflow-hidden border-2 ${i === photo ? 'border-brand' : 'border-transparent'}`}>
                    <img src={p} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
          {l.description && <div className="bg-white rounded-2xl border border-gray-100 p-4 text-sm text-gray-700 whitespace-pre-wrap">{l.description}</div>}
        </div>

        <div className="lg:col-span-2 space-y-3">
          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <div className="flex items-center gap-1.5 mb-1 flex-wrap">
              <Badge cls={sale ? 'bg-brand text-white' : 'bg-blue-600 text-white'}>{sale ? '出售' : '出租'}</Badge>
              <Badge cls={st.cls}>{st.label}</Badge>
              <span className="text-xs text-gray-400 ml-auto">{l.code}</span>
            </div>
            <div className="flex items-center gap-2"><h1 className="text-lg font-bold text-gray-800">{l.title}</h1><HelpButton /></div>
            <div className="text-xs text-gray-500">{l.address}{l.sourceUrl && <a href={l.sourceUrl} target="_blank" rel="noreferrer" className="text-brand ml-2">來源網頁 ↗</a>}</div>
            <div className="text-2xl font-bold text-brand mt-2">{priceText(l.dealType, l.price)}</div>
            {l.floorPrice && <div className="text-xs text-gray-400">底價 {priceText(l.dealType, l.floorPrice)}（內部）</div>}
            <div className="flex flex-wrap gap-1 mt-2">{l.features.map((x: string) => <Badge key={x} cls="bg-warm text-gray-600">{x}</Badge>)}</div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 text-sm">
              {info.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 border-b border-gray-50 pb-1"><dt className="text-gray-400">{k}</dt><dd className="text-gray-700 text-right">{v}</dd></div>
              ))}
            </dl>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 p-4 text-sm space-y-1.5">
            <div className="flex justify-between"><span className="text-gray-400">負責業務</span><span>{l.agent?.name ?? '未指派'}</span></div>
            <div className="flex justify-between"><span className="text-gray-400">屋主</span>
              <span>{l.owner ? <>{l.owner.name} <a href={`tel:${l.owner.phone}`} className="text-brand inline-flex items-center gap-0.5"><Phone className="w-3 h-3" />{l.owner.phone}</a></> : '—'}</span>
            </div>
            <div className="flex justify-between"><span className="text-gray-400">委託</span>
              <span className={left !== null && left <= 14 ? 'text-red-500' : ''}>
                {l.mandateType ? `${l.mandateType === 'EXCLUSIVE' ? '專任' : '一般'}・至 ${fmtDate(l.mandateEnd)}${left !== null ? `（${left >= 0 ? `剩 ${left} 天` : '已過期'}）` : ''}` : '未簽委託'}
              </span>
            </div>
            <div className="flex justify-between"><span className="text-gray-400">服務費</span><span>{sale ? '賣' : '出租'} {l.sellerFeeRate ?? '—'}%／{sale ? '買' : '承租'} {l.buyerFeeRate ?? '—'}%</span></div>
            <div className="flex justify-between"><span className="text-gray-400">鑰匙</span><span>{KEY_STATUS[l.keyStatus]}{l.keyNote ? `（${l.keyNote}）` : ''}</span></div>
          </div>

          <CompletenessCard l={l} onEdit={() => setModal('edit')} onDocs={() => setTab('docs')} />

          <div className="grid grid-cols-3 gap-2">
            <Action icon={Eye} label="預約帶看" onClick={() => setModal('showing')} />
            <Action icon={Handshake} label="登記出價" onClick={() => setModal('offer')} disabled={['CLOSED', 'WITHDRAWN'].includes(l.status)} />
            <Action icon={BadgeDollarSign} label="登錄成交" onClick={() => { setDealPrefill({}); setModal('deal'); }} disabled={l.status === 'CLOSED'} />
            <Action icon={Share2} label={l.published ? '複製分享' : '分享已關閉'} onClick={copyShare} disabled={!l.published || !l.shareUrl} />
            <Action icon={KeyRound} label={l.keyStatus === 'OUT' ? '歸還鑰匙' : '借鑰匙'} onClick={keyAction} />
            <Action icon={Megaphone} label="一鍵刊登" onClick={() => setModal('posting')} />
            <Action icon={LineChart} label="實價行情" onClick={() => { setTab('realprice'); setTimeout(() => document.getElementById('tabs')?.scrollIntoView({ behavior: 'smooth' }), 50); }} />
            <Action icon={Pencil} label="編輯" onClick={() => setModal('edit')} />
          </div>
          <div className="flex gap-2 text-xs flex-wrap">
            {l.shareUrl && <a href={l.shareUrl} target="_blank" rel="noreferrer" className="text-brand underline">預覽分享頁</a>}
            {l.shareUrl && <button onClick={regenShare} className="text-gray-400 flex items-center gap-0.5"><RefreshCw className="w-3 h-3" />換連結</button>}
            <span className="flex-1" />
            {l.status !== 'WITHDRAWN' && l.status !== 'CLOSED' && <button onClick={() => setStatus('WITHDRAWN')} className="text-gray-400">下架</button>}
            {['WITHDRAWN', 'EXPIRED'].includes(l.status) && <button onClick={() => setStatus('ACTIVE')} className="text-brand">重新上架</button>}
            {l.deals.length === 0 && <button onClick={remove} className="text-red-400 flex items-center gap-0.5"><Trash2 className="w-3 h-3" />刪除</button>}
          </div>
        </div>
      </div>

      {l.deals.length > 0 && (
        <div className="mt-4 bg-blue-50 border border-blue-100 rounded-2xl p-4 text-sm">
          {l.deals.map((d: any) => (
            <div key={d.id} className="flex flex-wrap gap-x-4 gap-y-1">
              <b className="text-blue-800">成交 {priceText(l.dealType, d.price)}</b>
              <span>{fmtDate(d.signedAt)} 簽約</span>
              <span>買方：{d.client?.name ?? '—'}</span>
              <span>服務費 {money(d.sellerFee + d.buyerFee)}</span>
              <span>進度：{d.stage === 'CANCELLED' ? '解約' : DEAL_STAGES.find((s) => s.key === d.stage)?.label}</span>
              <Link to="/deals" className="text-brand ml-auto">成交管理 →</Link>
            </div>
          ))}
        </div>
      )}

      <div id="tabs" className="mt-5 flex gap-1 overflow-x-auto">
        {([['notes', `洽談紀錄${noteCount != null ? `（${noteCount}）` : ''}`], ['showings', `帶看（${l.showings.length}）`], ['offers', `出價（${l.offers.length}）`], ['matches', '適合的客戶'], ['realprice', '實價行情'], ['docs', `文件（${l.documents?.length ?? 0}）`], ['keys', '鑰匙紀錄'], ['history', '調價紀錄']] as [Tab, string][]).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${tab === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>
            {k === 'matches' && <Sparkles className="w-3.5 h-3.5 inline mr-0.5" />}{k === 'realprice' && <LineChart className="w-3.5 h-3.5 inline mr-0.5" />}{k === 'docs' && <FileText className="w-3.5 h-3.5 inline mr-0.5" />}{label}
          </button>
        ))}
      </div>
      <div className="mt-3">
        {tab === 'showings' && (l.showings.length === 0 ? <Empty>還沒有帶看紀錄</Empty> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {l.showings.map((s: any) => (
              <div key={s.id} className="p-3 flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-800"><Link to={`/clients/${s.client.id}`} className="hover:text-brand">{s.client.name}</Link> <span className="text-xs text-gray-400">{s.client.phone}</span></div>
                  <div className="text-xs text-gray-500">{fmtDate(s.scheduledAt, true)}・{s.agent?.name}{s.interest ? `・${'★'.repeat(s.interest)}` : ''}</div>
                  {s.feedback && <div className="text-xs text-gray-600 mt-0.5">{s.feedback}</div>}
                </div>
                <Badge cls={SHOWING_STATUS[s.status].cls}>{SHOWING_STATUS[s.status].label}</Badge>
                <button onClick={() => setModal({ feedback: s })} className="text-xs text-brand">回饋</button>
                <button onClick={() => setModal({ editShowing: { ...s, listing: { id: l.id } } })} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => removeShowing(s)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        ))}
        {tab === 'offers' && (l.offers.length === 0 ? <Empty>沒有出價紀錄</Empty> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {l.offers.map((o: any) => (
              <div key={o.id} className="p-3 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[180px]">
                  <div className="text-sm font-medium text-gray-800">{o.client.name}：出價 {priceText(l.dealType, o.price)}{o.counterPrice && <span className="text-amber-600">・屋主回 {priceText(l.dealType, o.counterPrice)}</span>}</div>
                  <div className="text-xs text-gray-500">{o.kind === 'DEPOSIT' ? `斡旋金 ${o.deposit ? money(o.deposit) : '—'}` : '要約書'}・至 {fmtDate(o.validUntil)}・{o.agent?.name}</div>
                </div>
                <Badge cls={OFFER_STATUS[o.status].cls}>{OFFER_STATUS[o.status].label}</Badge>
                <button onClick={() => setModal({ editOffer: { ...o, listing: { id: l.id, code: l.code, title: l.title } } })} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => removeOffer(o)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                {o.status === 'PENDING' && (
                  <div className="flex gap-1">
                    <button onClick={() => counter(o)} className="text-xs px-2 py-1 border border-gray-200 rounded-lg">回價</button>
                    <button onClick={() => offerStatus(o, 'REJECTED')} className="text-xs px-2 py-1 border border-gray-200 rounded-lg">不同意</button>
                    <button onClick={() => offerStatus(o, 'WITHDRAWN')} className="text-xs px-2 py-1 border border-gray-200 rounded-lg">撤回</button>
                    <button onClick={() => offerStatus(o, 'ACCEPTED')} className="text-xs px-2 py-1 bg-brand text-white rounded-lg">同意→成交</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
        {tab === 'matches' && (matches === null ? <div className="text-sm text-gray-400 py-6 text-center">配對中...</div> : matches.length === 0 ? <Empty>目前沒有符合需求的客戶</Empty> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {matches.map((c) => (
              <div key={c.id} className="p-3 flex items-start gap-3">
                <div className="w-11 text-center"><div className="text-lg font-bold text-brand">{c.score}</div><div className="text-[10px] text-gray-400">配對分</div></div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium"><Link to={`/clients/${c.id}`} className="hover:text-brand">{c.name}</Link> <Badge cls={GRADE_CLS[c.grade]}>{c.grade}</Badge> <a href={`tel:${c.phone}`} className="text-xs text-brand">{c.phone}</a></div>
                  <div className="text-xs text-green-700">{c.reasons.join('・')}</div>
                  {c.warnings.length > 0 && <div className="text-xs text-orange-600">{c.warnings.join('・')}</div>}
                  <div className="text-xs text-gray-400">負責：{c.agentName ?? '—'}</div>
                </div>
                <button onClick={copyShare} className="text-xs text-brand flex items-center gap-0.5 whitespace-nowrap"><Copy className="w-3 h-3" />複製物件</button>
              </div>
            ))}
          </div>
        ))}
        {tab === 'notes' && <NotesPanel listingId={l.id} onCount={setNoteCount} />}
        {tab === 'realprice' && <RealPriceTab l={l} />}
        {tab === 'docs' && <div className="space-y-3"><MandatePanel l={l} onChanged={load} /><DocumentsTab key={l.updatedAt} listingId={l.id} onChanged={load} /></div>}
        {tab === 'keys' && (l.keyLogs.length === 0 ? <Empty>沒有鑰匙借還紀錄</Empty> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50 text-sm">
            {l.keyLogs.map((k: any) => (
              <div key={k.id} className="p-3 flex justify-between gap-2">
                <span>{k.user?.name ?? k.borrower ?? '—'}・{k.purpose ?? ''}</span>
                <span className="text-xs text-gray-500">{fmtDate(k.outAt, true)} 借出 → {k.returnedAt ? `${fmtDate(k.returnedAt, true)} 歸還` : <b className="text-red-500">未歸還</b>}</span>
              </div>
            ))}
          </div>
        ))}
        {tab === 'history' && (l.priceLogs.length === 0 ? <Empty>沒有調價紀錄</Empty> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50 text-sm">
            {l.priceLogs.map((p: any) => (
              <div key={p.id} className="p-3 flex justify-between">
                <span>{priceText(l.dealType, p.oldPrice)} → <b>{priceText(l.dealType, p.newPrice)}</b></span>
                <span className="text-xs text-gray-500">{fmtDate(p.createdAt)}・{p.byName}</span>
              </div>
            ))}
          </div>
        ))}
      </div>

      {modal === 'posting' && <PostingModal l={l} onClose={() => setModal(null)} />}
      {modal === 'edit' && <ListingForm listing={l} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal === 'showing' && <ShowingForm listingId={l.id} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); showToast('已預約帶看'); }} />}
      {modal === 'offer' && <OfferForm listingId={l.id} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal === 'deal' && (
        <DealForm
          listingId={l.id} clientId={dealPrefill.clientId} price={dealPrefill.price}
          onClose={() => setModal(null)}
          onSaved={(w) => { setModal(null); load(); if (w) alert(w); else showToast('已登錄成交 🎉'); }}
        />
      )}
      {modal && typeof modal === 'object' && 'editShowing' in modal && <ShowingForm showing={modal.editShowing} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'editOffer' in modal && <OfferForm offer={modal.editOffer} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'feedback' in modal && (
        <ShowingFeedback showing={modal.feedback} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />
      )}
      <Toast msg={toast} />
    </div>
  );
}

function Action({ icon: Icon, label, onClick, disabled }: { icon: React.FC<{ className?: string }>; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="bg-white border border-gray-100 rounded-xl py-2.5 flex flex-col items-center gap-1 text-xs text-gray-600 hover:border-brand hover:text-brand disabled:opacity-40 disabled:hover:border-gray-100 disabled:hover:text-gray-600">
      <Icon className="w-4 h-4" />{label}
    </button>
  );
}
