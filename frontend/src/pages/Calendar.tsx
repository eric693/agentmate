import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { ShowingForm } from '../components/PipelineForms';

const TYPE_CLS: Record<string, string> = {
  showing: 'bg-blue-100 text-blue-700',
  followup: 'bg-amber-100 text-amber-700',
  mandate: 'bg-red-100 text-red-600',
};

/** 月曆：帶看、客戶追蹤、委託到期 */
export default function Calendar() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [events, setEvents] = useState<any[]>([]);
  const [selected, setSelected] = useState<string>(() => new Date().toDateString());
  const [showAdd, setShowAdd] = useState(false);

  const gridStart = new Date(month);
  gridStart.setDate(1 - month.getDay());
  const days = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));

  function load() {
    const end = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + 42);
    api.get(`/calendar?from=${gridStart.toISOString()}&to=${end.toISOString()}`).then((r) => setEvents(r.data)).catch(() => {});
  }
  useEffect(load, [month]);

  const on = (d: Date) => events.filter((e) => new Date(e.at).toDateString() === d.toDateString());
  const dayEvents = events.filter((e) => new Date(e.at).toDateString() === selected);

  return (
    <Page title="行事曆" actions={<button onClick={() => setShowAdd(true)} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />預約帶看</button>}>
      <div className="bg-white rounded-2xl border border-gray-100 p-3">
        <div className="flex items-center justify-between mb-2">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1"><ChevronLeft className="w-5 h-5" /></button>
          <span className="font-semibold text-gray-700">{month.getFullYear()} 年 {month.getMonth() + 1} 月</span>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1"><ChevronRight className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-gray-400 mb-1">{'日一二三四五六'.split('').map((w) => <div key={w}>{w}</div>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const ev = on(d);
            const isToday = d.toDateString() === new Date().toDateString();
            return (
              <button
                key={d.toISOString()}
                onClick={() => setSelected(d.toDateString())}
                className={`min-h-[64px] rounded-lg p-1 text-left align-top border ${selected === d.toDateString() ? 'border-brand' : 'border-transparent'} ${d.getMonth() === month.getMonth() ? 'bg-warm/50' : 'opacity-40'}`}
              >
                <div className={`text-xs ${isToday ? 'bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center' : 'text-gray-600'}`}>{d.getDate()}</div>
                <div className="space-y-0.5 mt-0.5 hidden sm:block">
                  {ev.slice(0, 3).map((e) => <div key={e.type + e.id} className={`text-[10px] truncate rounded px-1 ${TYPE_CLS[e.type]}`}>{e.title}</div>)}
                  {ev.length > 3 && <div className="text-[10px] text-gray-400">+{ev.length - 3}</div>}
                </div>
                {ev.length > 0 && <div className="sm:hidden text-[10px] text-brand">● {ev.length}</div>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <div className="text-sm font-semibold text-gray-700 mb-2">{new Date(selected).toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'short' })}</div>
        {dayEvents.length === 0 ? <div className="text-sm text-gray-400">這天沒有行程</div> : (
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {dayEvents.map((e) => (
              <Link key={e.type + e.id} to={e.listingId && e.type !== 'followup' ? `/listings/${e.listingId}` : `/clients/${e.clientId}`} className="p-3 flex items-center gap-3 hover:bg-gray-50">
                <span className={`text-xs px-2 py-0.5 rounded-full ${TYPE_CLS[e.type]}`}>{{ showing: '帶看', followup: '追蹤', mandate: '委託到期' }[e.type as string]}</span>
                {e.type === 'showing' && <span className="text-sm font-bold text-brand">{new Date(e.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>}
                <div className="flex-1 min-w-0"><div className="text-sm text-gray-800 truncate">{e.title}</div>{e.sub && <div className="text-xs text-gray-400">{e.sub}</div>}</div>
              </Link>
            ))}
          </div>
        )}
      </div>
      {showAdd && <ShowingForm onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
    </Page>
  );
}
