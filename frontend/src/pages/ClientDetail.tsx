import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Phone, Eye, Handshake, Trash2, Sparkles, MessageSquarePlus, Building2 } from 'lucide-react';
import api from '../api/client';
import { HelpButton } from '../components/Layout';
import { Badge, Empty, Field, ListingPicker, Toast, useToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';
import ClientForm from '../components/ClientForm';
import { NOTE_METHODS } from '../components/Notes';
import { SmsButton } from '../components/SmsButton';
import { maskIdNo } from '../lib/twAddress';
import { OfferForm, ShowingFeedback, ShowingForm } from '../components/PipelineForms';
import { CLIENT_STATUS, GRADE_CLS, OFFER_STATUS, PROPERTY_TYPES, SHOWING_STATUS, budgetText, fmtDate, layoutText, priceText, toDateInput } from '../lib/labels';

type Tab = 'followups' | 'matches' | 'showings' | 'offers';

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [c, setC] = useState<any>(null);
  const [tab, setTab] = useState<Tab>('followups');
  const [matches, setMatches] = useState<any[] | null>(null);
  const [modal, setModal] = useState<null | 'edit' | { showing: string } | { offer: string } | { feedback: any } | { editShowing: any } | { editOffer: any }>(null);
  const [fu, setFu] = useState({ content: '', method: '電話', nextAt: toDateInput(new Date(Date.now() + 3 * 86400000)), grade: '', listingId: '' });
  const [toast, showToast] = useToast();
  const { user } = useAuth();
  const [editFu, setEditFu] = useState<{ id: string; content: string; method: string; nextAt: string } | null>(null);
  const [showId, setShowId] = useState(false);

  function load() {
    api.get(`/clients/${id}`).then((r) => setC(r.data)).catch(() => setC(false));
  }
  useEffect(load, [id]);
  useEffect(() => {
    if (tab === 'matches' && matches === null) api.get(`/clients/${id}/matches`).then((r) => setMatches(r.data)).catch(() => setMatches([]));
  }, [tab]);

  if (c === null) return <div className="p-10 text-center text-sm text-gray-400">載入中...</div>;
  if (c === false) return <div className="p-10 text-center text-sm text-gray-400">找不到客戶（或不是你負責的客戶）</div>;

  async function addFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!fu.content.trim()) return;
    await api.post(`/clients/${c.id}/follow-ups`, { ...fu, grade: fu.grade || undefined, listingId: fu.listingId || undefined, nextAt: fu.nextAt ? new Date(`${fu.nextAt}T09:00:00`).toISOString() : null });
    setFu({ ...fu, content: '', grade: '', listingId: '' });
    load();
    showToast('已記錄追蹤');
  }
  async function saveFollowUp() {
    if (!editFu || !editFu.content.trim()) return;
    try {
      await api.put(`/clients/${c.id}/follow-ups/${editFu.id}`, { content: editFu.content, method: editFu.method, nextAt: editFu.nextAt ? new Date(`${editFu.nextAt}T09:00:00`).toISOString() : null });
      setEditFu(null);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error ?? '儲存失敗');
    }
  }
  async function removeFollowUp(f: any) {
    if (!confirm('刪除這筆追蹤紀錄？')) return;
    try {
      await api.delete(`/clients/${c.id}/follow-ups/${f.id}`);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error ?? '刪除失敗');
    }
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
  async function remove() {
    if (!confirm(`刪除客戶 ${c.name}？`)) return;
    try {
      await api.delete(`/clients/${c.id}`, { silent: true } as any);
    } catch (e: any) {
      if (!e.response?.data?.needForce) {
        alert(e.response?.data?.error ?? '刪除失敗');
        return;
      }
      // 有帶看／出價／成交紀錄：再確認一次
      if (!confirm(`${e.response.data.error}\n\n確定還是要刪除嗎？`)) return;
      await api.delete(`/clients/${c.id}?force=1`);
    }
    navigate('/clients');
  }

  const sale = c.dealType === 'SALE';
  const req: [string, string][] = [
    ['區域', [...c.cities, ...c.districts].join('、') || '不限'],
    ['類型', c.propertyTypes.map((t: string) => PROPERTY_TYPES[t]).join('、') || '不限'],
    ['預算', budgetText(c.dealType, c.budgetMin, c.budgetMax)],
    ['坪數', c.pingMin || c.pingMax ? `${c.pingMin ? Number(c.pingMin) : ''}～${c.pingMax ? Number(c.pingMax) : ''} 坪` : '不限'],
    ['房數', c.roomsMin ? `${c.roomsMin} 房以上` : '不限'],
    ['車位', c.needParking ? '需要' : '不需要'],
    ['屋齡', c.maxAge ? `${c.maxAge} 年內` : '不限'],
  ];

  return (
    <div className="px-4 md:px-6 py-5 max-w-5xl">
      <button onClick={() => navigate(-1)} className="text-sm text-gray-500 flex items-center gap-1 mb-3"><ArrowLeft className="w-4 h-4" />返回</button>
      <div className="grid md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-4 md:col-span-1 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2"><h1 className="text-lg font-bold text-gray-800">{c.name}</h1><HelpButton /></div>
            <Badge cls={GRADE_CLS[c.grade]}>{c.grade}</Badge>
            <Badge cls="bg-warm text-gray-600">{sale ? '買屋' : '租屋'}</Badge>
          </div>
          <div className="flex items-center gap-3">
            <a href={`tel:${c.phone}`} className="text-brand text-sm flex items-center gap-1"><Phone className="w-4 h-4" />{c.phone}</a>
            <SmsButton phone={c.phone} name={c.name} clientId={c.id} className="text-sm text-brand flex items-center gap-1" />
          </div>
          {c.lineId && <div className="text-sm text-gray-500">LINE：{c.lineId}</div>}
          {c.idNo && (
            <div className="text-sm text-gray-500">身分證：{showId ? c.idNo : maskIdNo(c.idNo)}
              <button onClick={() => setShowId(!showId)} className="text-xs text-brand ml-1">{showId ? '隱藏' : '顯示'}</button>
            </div>
          )}
          {c.address && <div className="text-sm text-gray-500">{c.district && <span className="text-brand mr-1">{c.city}{c.district}</span>}{c.address}</div>}
          {c.asOwner && (
            <div className="text-xs bg-blue-50 text-blue-700 rounded-lg px-2 py-1.5">
              <Link to="/owners" className="font-medium hover:underline">也是屋主</Link>
              {c.asOwner.listings.length > 0 && <>：{c.asOwner.listings.map((l: any) => <Link key={l.id} to={`/listings/${l.id}`} className="underline mr-1">{l.code} {l.title}</Link>)}</>}
            </div>
          )}
          {(c.guarantorName || c.guarantorPhone) && (
            <div className="text-xs bg-warm rounded-lg px-2 py-1.5 text-gray-600">
              保證人：{c.guarantorName ?? '—'}{c.guarantorPhone && <> <a href={`tel:${c.guarantorPhone}`} className="text-brand">{c.guarantorPhone}</a></>}
              {c.guarantorIdNo && `・${showId ? c.guarantorIdNo : maskIdNo(c.guarantorIdNo)}`}
            </div>
          )}
          <div className="text-xs text-gray-400">{CLIENT_STATUS[c.status]}・來源 {c.source ?? '—'}・負責 {c.agent?.name ?? '—'}</div>
          <dl className="text-sm space-y-1 pt-2 border-t border-gray-50">
            {req.map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-gray-400">{k}</dt><dd className="text-right text-gray-700">{v}</dd></div>)}
          </dl>
          {c.requirement && <div className="text-sm bg-warm rounded-lg p-2">{c.requirement}</div>}
          {c.note && <div className="text-xs text-gray-500">備註：{c.note}</div>}
          <div className="text-xs text-gray-400">下次追蹤：{fmtDate(c.nextFollowUpAt)}・上次聯繫：{fmtDate(c.lastContactAt)}</div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button onClick={() => setModal({ showing: '' })} className="btn-primary text-sm flex items-center justify-center gap-1"><Eye className="w-4 h-4" />預約帶看</button>
            <button onClick={() => setModal({ offer: '' })} className="btn-secondary text-sm flex items-center justify-center gap-1"><Handshake className="w-4 h-4" />出價</button>
            <button onClick={() => setModal('edit')} className="btn-secondary text-sm flex items-center justify-center gap-1"><Pencil className="w-4 h-4" />編輯</button>
            <button onClick={remove} className="text-sm text-red-400 border border-red-100 rounded-xl flex items-center justify-center gap-1"><Trash2 className="w-4 h-4" />刪除</button>
          </div>
        </div>

        <div className="md:col-span-2">
          <div className="flex gap-1 overflow-x-auto">
            {([['followups', `追蹤（${c.followUps.length}）`], ['matches', '推薦物件'], ['showings', `帶看（${c.showings.length}）`], ['offers', `出價（${c.offers.length}）`]] as [Tab, string][]).map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${tab === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>
                {k === 'matches' && <Sparkles className="w-3.5 h-3.5 inline mr-0.5" />}{label}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-3">
            {tab === 'followups' && (
              <>
                <form onSubmit={addFollowUp} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-2">
                  <textarea className="input min-h-[70px]" placeholder="這次聊了什麼？客戶的想法、下一步…" value={fu.content} onChange={(e) => setFu({ ...fu, content: e.target.value })} />
                  <Field label="談的是哪個物件（選填，物件頁的洽談紀錄也會同步看到）"><ListingPicker value={fu.listingId} onChange={(v) => setFu({ ...fu, listingId: v })} /></Field>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                    <Field label="方式"><select className="input" value={fu.method} onChange={(e) => setFu({ ...fu, method: e.target.value })}>{NOTE_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
                    <Field label="下次追蹤"><input className="input" type="date" value={fu.nextAt} onChange={(e) => setFu({ ...fu, nextAt: e.target.value })} /></Field>
                    <Field label="調整等級"><select className="input" value={fu.grade} onChange={(e) => setFu({ ...fu, grade: e.target.value })}><option value="">不變</option><option>A</option><option>B</option><option>C</option></select></Field>
                    <button className="btn-primary text-sm flex items-center justify-center gap-1 h-[42px]"><MessageSquarePlus className="w-4 h-4" />記錄</button>
                  </div>
                </form>
                {c.followUps.length === 0 ? <Empty>還沒有追蹤紀錄</Empty> : (
                  <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
                    {c.followUps.map((f: any) => (
                      <div key={f.id} className="p-3">
                        {editFu?.id === f.id ? (
                          <div className="space-y-2">
                            <textarea className="input min-h-[60px]" value={editFu!.content} onChange={(e) => setEditFu({ ...editFu!, content: e.target.value })} />
                            <div className="flex gap-2 flex-wrap">
                              <select className="input w-auto" value={editFu!.method} onChange={(e) => setEditFu({ ...editFu!, method: e.target.value })}>{NOTE_METHODS.map((m) => <option key={m}>{m}</option>)}</select>
                              <input className="input w-auto" type="date" value={editFu!.nextAt} onChange={(e) => setEditFu({ ...editFu!, nextAt: e.target.value })} />
                              <button type="button" onClick={() => setEditFu(null)} className="btn-secondary text-sm">取消</button>
                              <button type="button" onClick={saveFollowUp} className="btn-primary text-sm">儲存</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="text-xs text-gray-400 flex items-center gap-1">
                              <span className="flex-1">
                                {fmtDate(f.createdAt, true)}・{f.method ?? ''}・{f.user?.name ?? ''}{f.nextAt ? `・下次 ${fmtDate(f.nextAt)}` : ''}
                                {f.listing && <> ・<Link to={`/listings/${f.listing.id}`} className="text-brand">{f.listing.code} {f.listing.title}</Link></>}
                                {f.showing && <span className="ml-1 text-[10px] bg-blue-50 text-blue-600 rounded px-1">帶看 {fmtDate(f.showing.scheduledAt)}</span>}
                              </span>
                              {(isAdmin(user) || f.userId === user?.id) && (
                                <>
                                  <button onClick={() => setEditFu({ id: f.id, content: f.content, method: f.method ?? '電話', nextAt: f.nextAt ? toDateInput(new Date(f.nextAt)) : '' })} className="p-1 hover:text-brand"><Pencil className="w-3 h-3" /></button>
                                  <button onClick={() => removeFollowUp(f)} className="p-1 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                                </>
                              )}
                            </div>
                            <div className="text-sm text-gray-700 whitespace-pre-wrap">{f.content}</div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {tab === 'matches' && (matches === null ? <div className="text-sm text-gray-400 py-6 text-center">配對中...</div> : matches.length === 0 ? <Empty>目前沒有符合需求的物件</Empty> : (
              <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
                {matches.map((m) => (
                  <div key={m.id} className="p-3 flex items-start gap-3">
                    <div className="w-16 h-12 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                      {m.photo ? <img src={m.photo} alt="" className="w-full h-full object-cover" /> : <Building2 className="w-6 h-6 text-gray-300 m-3" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <Link to={`/listings/${m.id}`} className="text-sm font-medium text-gray-800 hover:text-brand">{m.code} {m.title}</Link>
                      <div className="text-xs text-gray-500">{m.district}・{PROPERTY_TYPES[m.propertyType]}・{priceText(m.dealType, m.price)}{m.buildingPing ? `・${Number(m.buildingPing)}坪` : ''}{m.rooms ? `・${layoutText(m)}` : ''}</div>
                      <div className="text-xs text-green-700">{m.reasons.join('・')}</div>
                      {m.warnings.length > 0 && <div className="text-xs text-orange-600">{m.warnings.join('・')}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-bold text-brand">{m.score}</div>
                      {m.seen ? <div className="text-[10px] text-gray-400">已帶看過</div> : <button onClick={() => setModal({ showing: m.id })} className="text-xs text-brand">約帶看</button>}
                    </div>
                  </div>
                ))}
              </div>
            ))}
            {tab === 'showings' && (c.showings.length === 0 ? <Empty>還沒有帶看</Empty> : (
              <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
                {c.showings.map((s: any) => (
                  <div key={s.id} className="p-3 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <Link to={`/listings/${s.listing.id}`} className="text-sm font-medium text-gray-800 hover:text-brand">{s.listing.code} {s.listing.title}</Link>
                      <div className="text-xs text-gray-500">{fmtDate(s.scheduledAt, true)}・{priceText(s.listing.dealType, s.listing.price)}{s.interest ? `・${'★'.repeat(s.interest)}` : ''}</div>
                      {s.feedback && <div className="text-xs text-gray-600">{s.feedback}</div>}
                    </div>
                    <Badge cls={SHOWING_STATUS[s.status].cls}>{SHOWING_STATUS[s.status].label}</Badge>
                    <button onClick={() => setModal({ feedback: s })} className="text-xs text-brand">回饋</button>
                    <button onClick={() => setModal({ editShowing: { ...s, client: { id: c.id } } })} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => removeShowing(s)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            ))}
            {tab === 'offers' && (c.offers.length === 0 ? <Empty>沒有出價紀錄</Empty> : (
              <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
                {c.offers.map((o: any) => (
                  <div key={o.id} className="p-3 flex items-center gap-3">
                    <div className="flex-1"><Link to={`/listings/${o.listing.id}`} className="text-sm font-medium hover:text-brand">{o.listing.code} {o.listing.title}</Link>
                      <div className="text-xs text-gray-500">出價 {Number(o.price).toLocaleString()}{o.counterPrice ? `・屋主回 ${Number(o.counterPrice).toLocaleString()}` : ''}・{fmtDate(o.createdAt)}</div></div>
                    <Badge cls={OFFER_STATUS[o.status].cls}>{OFFER_STATUS[o.status].label}</Badge>
                    <button onClick={() => setModal({ editOffer: { ...o, client: { id: c.id, name: c.name } } })} title="修改" className="p-1 text-gray-400 hover:text-brand"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => removeOffer(o)} title="刪除" className="p-1 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {modal === 'edit' && <ClientForm client={c} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'showing' in modal && <ShowingForm clientId={c.id} listingId={modal.showing} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); setMatches(null); showToast('已預約帶看'); }} />}
      {modal && typeof modal === 'object' && 'offer' in modal && <OfferForm clientId={c.id} listingId={modal.offer} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'editShowing' in modal && <ShowingForm showing={modal.editShowing} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'editOffer' in modal && <OfferForm offer={modal.editOffer} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal && typeof modal === 'object' && 'feedback' in modal && <ShowingFeedback showing={modal.feedback} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      <Toast msg={toast} />
    </div>
  );
}
