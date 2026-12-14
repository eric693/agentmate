// 右下角通知：配對建議、委託快到期、簽約後 15／30 日申報期限、房客租約快到期。
// 新通知會從右下角跳出（15 秒後自動收起），鈴鐺裡可以隨時再看全部。看過的記在這台裝置，不會重複跳出。
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Sparkles, FileWarning, FileClock, ScrollText, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

type Item = { key: string; type: 'mandate' | 'match' | 'filing' | 'lease'; title: string; body: string; link: string; at: string; level: 'info' | 'warn' | 'danger' };

const POLL_MS = 5 * 60 * 1000;
const SHOW_MS = 15000;

function seenStore(userId: string) {
  const k = `am-notify-seen:${userId}`;
  const read = (): string[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]'); } catch { return []; } };
  return {
    has: (key: string) => read().includes(key),
    add: (keys: string[]) => localStorage.setItem(k, JSON.stringify([...new Set([...read(), ...keys])].slice(-500))),
  };
}

const LEVEL_CLS: Record<Item['level'], string> = {
  info: 'border-l-brand', warn: 'border-l-orange-400', danger: 'border-l-red-500',
};

export default function NotificationCenter() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<Item[]>([]);
  const [popups, setPopups] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const seen = user ? seenStore(user.id) : null;

  const dismiss = useCallback((key: string) => {
    seen?.add([key]);
    setPopups((p) => p.filter((x) => x.key !== key));
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
  }, [user?.id]);

  const load = useCallback(() => {
    if (!user || !seen) return;
    api.get('/notifications').then((r) => {
      const list: Item[] = r.data;
      setItems(list);
      const fresh = list.filter((x) => !seen.has(x.key));
      setPopups((p) => {
        const add = fresh.filter((x) => !p.some((y) => y.key === x.key)).slice(0, 3 - Math.min(3, p.length));
        for (const x of add) timers.current.set(x.key, setTimeout(() => dismiss(x.key), SHOW_MS));
        return [...p, ...add];
      });
    }).catch(() => {});
  }, [user?.id, dismiss]);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); timers.current.forEach(clearTimeout); };
  }, [load]);

  if (!user) return null;
  const unread = items.filter((x) => !seen?.has(x.key)).length;

  function go(x: Item) {
    dismiss(x.key);
    setOpen(false);
    navigate(x.link);
  }

  return (
    <div className="fixed right-3 md:right-5 bottom-[84px] md:bottom-5 z-40 flex flex-col items-end gap-2 pointer-events-none">
      {popups.map((x) => (
        <div key={x.key} role="status" className={`pointer-events-auto w-[min(340px,calc(100vw-24px))] bg-white rounded-xl shadow-lg border border-gray-100 border-l-4 ${LEVEL_CLS[x.level]} p-3 flex gap-2`}>
          <Icon type={x.type} />
          <button onClick={() => go(x)} className="flex-1 text-left min-w-0">
            <div className="text-sm font-semibold text-gray-800">{x.title}</div>
            <div className="text-xs text-gray-600 line-clamp-2">{x.body}</div>
          </button>
          <button onClick={() => dismiss(x.key)} className="text-gray-300 hover:text-gray-500 self-start" aria-label="關閉"><X className="w-4 h-4" /></button>
        </div>
      ))}

      {open && (
        <div className="pointer-events-auto w-[min(360px,calc(100vw-24px))] max-h-[60vh] overflow-y-auto bg-white rounded-2xl shadow-xl border border-gray-100">
          <div className="sticky top-0 bg-white flex items-center justify-between px-4 py-3 border-b border-gray-50">
            <span className="font-semibold text-gray-700 text-sm">通知</span>
            <div className="flex items-center gap-3">
              {unread > 0 && <button onClick={() => { seen?.add(items.map((x) => x.key)); setPopups([]); force((n) => n + 1); }} className="text-xs text-brand">全部標為已讀</button>}
              <button onClick={() => setOpen(false)} className="text-gray-400" aria-label="關閉"><X className="w-4 h-4" /></button>
            </div>
          </div>
          {items.length === 0 ? <div className="text-xs text-gray-400 py-8 text-center">目前沒有通知</div> : (
            <div className="divide-y divide-gray-50">
              {items.map((x) => (
                <button key={x.key} onClick={() => go(x)} className={`w-full text-left px-4 py-2.5 flex gap-2 hover:bg-gray-50 ${seen?.has(x.key) ? 'opacity-60' : ''}`}>
                  <Icon type={x.type} />
                  <div className="min-w-0">
                    <div className="text-sm text-gray-800">{x.title}</div>
                    <div className="text-xs text-gray-500">{x.body}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        className="pointer-events-auto relative w-11 h-11 rounded-full bg-white shadow-lg border border-gray-100 flex items-center justify-center text-gray-600 hover:text-brand"
        aria-label={`通知${unread ? `（${unread} 則未讀）` : ''}`}
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{unread > 99 ? '99+' : unread}</span>}
      </button>
    </div>
  );
}

function Icon({ type }: { type: Item['type'] }) {
  if (type === 'match') return <Sparkles className="w-4 h-4 text-brand flex-shrink-0 mt-0.5" />;
  if (type === 'lease') return <ScrollText className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />;
  if (type === 'filing') return <FileClock className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />;
  return <FileWarning className="w-4 h-4 text-orange-500 flex-shrink-0 mt-0.5" />;
}
