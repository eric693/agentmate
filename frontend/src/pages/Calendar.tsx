import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2, ExternalLink, ClipboardCheck } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Field, Modal, Toast, useToast } from '../components/ui';
import { ShowingFeedback, ShowingForm } from '../components/PipelineForms';
import { toDateInput, toLocalInput } from '../lib/labels';

const TYPE_CLS: Record<string, string> = {
  showing: 'bg-blue-100 text-blue-700',
  followup: 'bg-amber-100 text-amber-700',
  prospect: 'bg-purple-100 text-purple-700',
  mandate: 'bg-red-100 text-red-600',
};
const TYPE_ZH: Record<string, string> = { showing: '帶看', followup: '客戶追蹤', prospect: '開發追蹤', mandate: '委託到期' };
const DONE_CLS = 'line-through opacity-60';

/** 把某個行程搬到另一天（保留原本的時間） */
async function moveTo(e: any, day: Date) {
  const at = new Date(e.at);
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate(), at.getHours(), at.getMinutes());
  if (e.type === 'showing') await api.put(`/showings/${e.id}`, { scheduledAt: next.toISOString() });
  else if (e.type === 'followup') await api.put(`/clients/${e.id}`, { nextFollowUpAt: next.toISOString() });
  else if (e.type === 'prospect') await api.put(`/prospects/${e.id}`, { nextAt: next.toISOString() });
  else if (e.type === 'mandate') await api.put(`/listings/${e.id}`, { mandateEnd: toDateInput(next) });
}

/** 月曆：帶看、客戶追蹤、開發追蹤、委託到期。點行程可直接修改；電腦上可把行程拖到別天。 */
export default function Calendar() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [events, setEvents] = useState<any[]>([]);
  const [selected, setSelected] = useState<string>(() => new Date().toDateString());
  const [showAdd, setShowAdd] = useState(false);
  const [open, setOpen] = useState<any>(null);
  const [types, setTypes] = useState<string[]>(Object.keys(TYPE_ZH));
  const [dragOver, setDragOver] = useState('');
  const [toast, showToast] = useToast();

  const gridStart = new Date(month);
  gridStart.setDate(1 - month.getDay());
  const days = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));

  function load() {
    const end = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + 42);
    api.get(`/calendar?from=${gridStart.toISOString()}&to=${end.toISOString()}`).then((r) => setEvents(r.data)).catch(() => {});
  }
  useEffect(load, [month]);

  const shown = events.filter((e) => types.includes(e.type));
  const on = (d: Date) => shown.filter((e) => new Date(e.at).toDateString() === d.toDateString());
  const dayEvents = shown.filter((e) => new Date(e.at).toDateString() === selected);

  async function drop(day: Date, raw: string) {
    setDragOver('');
    const e = events.find((x) => `${x.type}:${x.id}` === raw);
    if (!e || new Date(e.at).toDateString() === day.toDateString()) return;
    try {
      await moveTo(e, day);
      showToast(`已改到 ${day.getMonth() + 1}/${day.getDate()}`);
      setSelected(day.toDateString());
      load();
    } catch (err: any) {
      alert(err.response?.data?.error ?? '修改失敗');
    }
  }

  return (
    <Page title="行事曆" sub="點行程可以直接修改；用電腦時可以把行程拖到別天"
      actions={<button onClick={() => setShowAdd(true)} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />預約帶看</button>}>
      <div className="flex gap-1.5 flex-wrap mb-3">
        {Object.entries(TYPE_ZH).map(([k, v]) => (
          <button key={k} onClick={() => setTypes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]))}
            className={`text-xs px-2.5 py-1 rounded-full border ${types.includes(k) ? `${TYPE_CLS[k]} border-transparent` : 'bg-white text-gray-400 border-gray-200'}`}>
            {v} {events.filter((e) => e.type === k).length}
          </button>
        ))}
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 p-3">
        <div className="flex items-center justify-between mb-2">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1" aria-label="上個月"><ChevronLeft className="w-5 h-5" /></button>
          <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(d.toDateString()); }} className="font-semibold text-gray-700">{month.getFullYear()} 年 {month.getMonth() + 1} 月</button>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1" aria-label="下個月"><ChevronRight className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-gray-400 mb-1">{'日一二三四五六'.split('').map((w) => <div key={w}>{w}</div>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const ev = on(d);
            const key = d.toDateString();
            const isToday = key === new Date().toDateString();
            return (
              <div
                key={d.toISOString()}
                role="button"
                onClick={() => setSelected(key)}
                onDragOver={(e) => { e.preventDefault(); setDragOver(key); }}
                onDragLeave={() => setDragOver((k) => (k === key ? '' : k))}
                onDrop={(e) => { e.preventDefault(); drop(d, e.dataTransfer.getData('text/plain')); }}
                className={`min-h-[64px] rounded-lg p-1 text-left align-top border cursor-pointer ${dragOver === key ? 'border-brand bg-blue-50' : selected === key ? 'border-brand' : 'border-transparent'} ${d.getMonth() === month.getMonth() ? 'bg-warm/50' : 'opacity-40'}`}
              >
                <div className={`text-xs ${isToday ? 'bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center' : 'text-gray-600'}`}>{d.getDate()}</div>
                <div className="space-y-0.5 mt-0.5 hidden sm:block">
                  {ev.slice(0, 3).map((e) => (
                    <div key={e.type + e.id} draggable
                      onDragStart={(x) => { x.dataTransfer.setData('text/plain', `${e.type}:${e.id}`); x.dataTransfer.effectAllowed = 'move'; }}
                      onClick={(x) => { x.stopPropagation(); setSelected(key); setOpen(e); }}
                      title={`${e.title}（拖曳可改日期）`}
                      className={`text-[10px] truncate rounded px-1 cursor-grab active:cursor-grabbing ${TYPE_CLS[e.type]} ${e.status === 'DONE' ? DONE_CLS : ''}`}>{e.title}</div>
                  ))}
                  {ev.length > 3 && <div className="text-[10px] text-gray-400">+{ev.length - 3}</div>}
                </div>
                {ev.length > 0 && <div className="sm:hidden text-[10px] text-brand">● {ev.length}</div>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <div className="text-sm font-semibold text-gray-700 mb-2">{new Date(selected).toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'short' })}</div>
        {dayEvents.length === 0 ? <div className="text-sm text-gray-400">這天沒有行程</div> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {dayEvents.map((e) => (
              <button key={e.type + e.id} onClick={() => setOpen(e)} className="w-full p-3 flex items-center gap-3 hover:bg-gray-50 text-left">
                <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${TYPE_CLS[e.type]}`}>{TYPE_ZH[e.type]}</span>
                {e.type !== 'mandate' && <span className="text-sm font-bold text-brand">{new Date(e.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>}
                <div className="flex-1 min-w-0">
                  <div className={`text-sm text-gray-800 truncate ${e.status === 'DONE' ? DONE_CLS : ''}`}>{e.title}{e.status === 'DONE' ? '（已帶看）' : ''}</div>
                  {e.sub && <div className="text-xs text-gray-400">{e.sub}</div>}
                </div>
                <Pencil className="w-4 h-4 text-gray-300" />
              </button>
            ))}
          </div>
        )}
      </div>
      {showAdd && <ShowingForm onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
      {open && <EventModal e={open} onClose={() => setOpen(null)} onSaved={(m) => { setOpen(null); load(); if (m) showToast(m); }} />}
      <Toast msg={toast} />
    </Page>
  );
}

/** 點行程後的編輯視窗（依類型） */
function EventModal({ e, onClose, onSaved }: { e: any; onClose: () => void; onSaved: (msg?: string) => void }) {
  const [mode, setMode] = useState<'menu' | 'edit' | 'feedback'>('menu');
  const [at, setAt] = useState(e.type === 'mandate' ? toDateInput(e.at) : toLocalInput(new Date(e.at)));
  const [content, setContent] = useState('');
  const [nextAt, setNextAt] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (e.type === 'showing' && mode === 'edit') return <ShowingForm showing={e.showing} onClose={onClose} onSaved={() => onSaved('已修改帶看')} />;
  if (e.type === 'showing' && mode === 'feedback') return <ShowingFeedback showing={e.showing} onClose={onClose} onSaved={() => onSaved('已記錄帶看結果')} />;

  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    setErr('');
    try {
      await fn();
      onSaved(msg);
    } catch (x: any) {
      setErr(x.response?.data?.error ?? '儲存失敗');
    } finally {
      setBusy(false);
    }
  }
  const iso = (v: string) => (v ? new Date(v).toISOString() : null);
  const link = e.type === 'showing' || e.type === 'mandate' ? `/listings/${e.listingId}` : e.type === 'followup' ? `/clients/${e.clientId}` : '/prospects';

  return (
    <Modal title={`${TYPE_ZH[e.type]}：${e.title.replace(/^(帶看|追蹤|開發|委託到期) /, '')}`} onClose={onClose}>
      <div className="space-y-3">
        {e.sub && <div className="text-sm text-gray-500">{e.sub}</div>}

        {e.type === 'showing' && (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setMode('edit')} className="btn-secondary text-sm flex items-center justify-center gap-1.5"><Pencil className="w-4 h-4" />修改時間／內容</button>
            <button onClick={() => setMode('feedback')} className="btn-secondary text-sm flex items-center justify-center gap-1.5"><ClipboardCheck className="w-4 h-4" />填寫帶看結果</button>
            <button disabled={busy} onClick={() => confirm('刪除這筆帶看？') && run(() => api.delete(`/showings/${e.id}`), '已刪除帶看')} className="btn-secondary text-sm text-red-500 flex items-center justify-center gap-1.5"><Trash2 className="w-4 h-4" />刪除</button>
            <Link to={`/clients/${e.clientId}`} className="btn-secondary text-sm flex items-center justify-center gap-1.5"><ExternalLink className="w-4 h-4" />客戶資料</Link>
          </div>
        )}

        {(e.type === 'followup' || e.type === 'prospect') && (
          <>
            <Field label="改追蹤時間">
              <div className="flex gap-2">
                <input type="datetime-local" className="input" value={at} onChange={(x) => setAt(x.target.value)} />
                <button disabled={busy || !at} onClick={() => run(() => (e.type === 'followup' ? api.put(`/clients/${e.id}`, { nextFollowUpAt: iso(at) }) : api.put(`/prospects/${e.id}`, { nextAt: iso(at) })), '已改追蹤時間')} className="btn-primary text-sm whitespace-nowrap">儲存</button>
              </div>
            </Field>
            <div className="border-t border-gray-100 pt-3 space-y-2">
              <div className="text-sm font-semibold text-gray-700">已經聯絡了？記錄這次追蹤</div>
              <textarea className="input min-h-[70px]" value={content} onChange={(x) => setContent(x.target.value)} placeholder={e.type === 'followup' ? '例：電話聯絡，週末想看大安區兩房' : '例：屋主考慮中，下週再談委託價'} />
              <Field label="下次追蹤（選填，不填就從行事曆移除）"><input type="datetime-local" className="input" value={nextAt} onChange={(x) => setNextAt(x.target.value)} /></Field>
              <button disabled={busy || !content.trim()} onClick={() => run(() => api.post(e.type === 'followup' ? `/clients/${e.id}/follow-ups` : `/prospects/${e.id}/logs`, { content: content.trim(), method: '電話', nextAt: iso(nextAt) }), '已記錄追蹤')} className="btn-primary w-full text-sm disabled:opacity-50">記錄追蹤</button>
            </div>
            <button disabled={busy} onClick={() => run(() => (e.type === 'followup' ? api.put(`/clients/${e.id}`, { nextFollowUpAt: null }) : api.put(`/prospects/${e.id}`, { nextAt: null })), '已移除提醒')} className="text-xs text-gray-400 hover:text-red-500">不用追蹤了，從行事曆移除</button>
          </>
        )}

        {e.type === 'mandate' && (
          <Field label="委託到期日（續約後改這裡）">
            <div className="flex gap-2">
              <input type="date" className="input" value={at} onChange={(x) => setAt(x.target.value)} />
              <button disabled={busy || !at} onClick={() => run(() => api.put(`/listings/${e.id}`, { mandateEnd: at }), '已更新委託到期日')} className="btn-primary text-sm whitespace-nowrap">儲存</button>
            </div>
          </Field>
        )}

        {err && <div className="text-sm text-red-500">{err}</div>}
        <Link to={link} className="text-sm text-brand flex items-center gap-1"><ExternalLink className="w-4 h-4" />開啟{e.type === 'showing' || e.type === 'mandate' ? '物件' : e.type === 'followup' ? '客戶' : '開發紀錄'}</Link>
      </div>
    </Modal>
  );
}
