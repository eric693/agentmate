// 洽談紀錄：物件、帶看、客戶三邊同步。在任一邊新增，另外兩邊都看得到。
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquarePlus, Pencil, Trash2 } from 'lucide-react';
import api from '../api/client';
import { Note } from '../types';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';
import { fmtDate, toDateInput } from '../lib/labels';
import { ClientPicker, Empty, Field, Modal } from './ui';

export const NOTE_METHODS = ['電話', 'LINE', '見面', '帶看', '簡訊', '其他'];

/** 一筆紀錄：時間・方式・誰寫的，連到另一邊（物件／客戶） */
export function NoteItem({ n, show, onChanged }: { n: Note; show: ('client' | 'listing')[]; onChanged: () => void }) {
  const { user } = useAuth();
  const [edit, setEdit] = useState<{ content: string; method: string } | null>(null);
  const mine = isAdmin(user) || n.userId === user?.id;
  async function save() {
    if (!edit?.content.trim()) return;
    await api.put(`/notes/${n.id}`, edit);
    setEdit(null);
    onChanged();
  }
  async function remove() {
    if (!confirm('刪除這筆紀錄？物件、客戶、帶看三邊都會一起刪除。')) return;
    await api.delete(`/notes/${n.id}`);
    onChanged();
  }
  if (edit) {
    return (
      <div className="p-3 space-y-2">
        <textarea className="input min-h-[60px]" value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
        <div className="flex gap-2 flex-wrap">
          <select className="input w-auto" value={edit.method} onChange={(e) => setEdit({ ...edit, method: e.target.value })}>{NOTE_METHODS.map((m) => <option key={m}>{m}</option>)}</select>
          <button type="button" onClick={() => setEdit(null)} className="btn-secondary text-sm">取消</button>
          <button type="button" onClick={save} className="btn-primary text-sm">儲存</button>
        </div>
      </div>
    );
  }
  return (
    <div className="p-3">
      <div className="text-xs text-gray-400 flex items-center gap-1 flex-wrap">
        <span className="flex-1 min-w-0">
          {fmtDate(n.createdAt, true)}・{n.method ?? ''}・{n.user?.name ?? ''}
          {n.nextAt ? `・下次 ${fmtDate(n.nextAt)}` : ''}
          {show.includes('listing') && n.listing && <> ・<Link to={`/listings/${n.listing.id}`} className="text-brand">{n.listing.code} {n.listing.title}</Link></>}
          {show.includes('client') && n.client && <> ・<Link to={`/clients/${n.client.id}`} className="text-brand">{n.client.name}</Link></>}
          {n.showing && <span className="ml-1 text-[10px] bg-blue-50 text-blue-600 rounded px-1">帶看 {fmtDate(n.showing.scheduledAt)}</span>}
        </span>
        {mine && (
          <>
            <button onClick={() => setEdit({ content: n.content, method: n.method ?? '電話' })} className="p-1 hover:text-brand" title="修改"><Pencil className="w-3 h-3" /></button>
            <button onClick={remove} className="p-1 hover:text-red-500" title="刪除"><Trash2 className="w-3 h-3" /></button>
          </>
        )}
      </div>
      <div className="text-sm text-gray-700 whitespace-pre-wrap">{n.content}</div>
    </div>
  );
}

/**
 * 洽談紀錄面板
 * - 物件頁：listingId（可選擇是跟哪位客戶談）
 * - 帶看：showingId（自動帶入物件與客戶）
 */
export function NotesPanel({ listingId, showingId, onCount }: { listingId?: string; showingId?: string; onCount?: (n: number) => void }) {
  const base = showingId ? `/showings/${showingId}/notes` : `/listings/${listingId}/notes`;
  const [list, setList] = useState<Note[] | null>(null);
  const [f, setF] = useState({ content: '', method: showingId ? '帶看' : '電話', clientId: '', nextAt: '' });
  const [saving, setSaving] = useState(false);

  function load() {
    api.get(base).then((r) => { setList(r.data); onCount?.(r.data.length); }).catch(() => setList([]));
  }
  useEffect(load, [base]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!f.content.trim()) return;
    setSaving(true);
    try {
      await api.post(base, { ...f, clientId: f.clientId || undefined, nextAt: f.nextAt ? new Date(`${f.nextAt}T09:00:00`).toISOString() : null });
      setF({ ...f, content: '', nextAt: '' });
      load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={add} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-2">
        <textarea className="input min-h-[70px]" placeholder={showingId ? '帶看時客戶的反應、出價意願、在意的點…' : '跟屋主／客戶談了什麼？價格、條件、下一步…'} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
          <Field label="方式"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{NOTE_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          {!showingId && <Field label="跟哪位客戶談（選填）"><ClientPicker value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} /></Field>}
          {(showingId || f.clientId) && <Field label="客戶下次追蹤（選填）"><input className="input" type="date" value={f.nextAt} min={toDateInput(new Date())} onChange={(e) => setF({ ...f, nextAt: e.target.value })} /></Field>}
          <button disabled={saving} className="btn-primary text-sm flex items-center justify-center gap-1 h-[42px] disabled:opacity-60"><MessageSquarePlus className="w-4 h-4" />記錄</button>
        </div>
        <p className="text-[11px] text-gray-400">
          {showingId ? '會同步出現在這個物件的「洽談紀錄」和客戶的「追蹤」裡。' : '有選客戶的話，客戶頁的「追蹤」也會同步看到。'}
        </p>
      </form>
      {list === null ? <div className="text-sm text-gray-400 py-4 text-center">載入中...</div> : list.length === 0 ? <Empty>還沒有洽談紀錄</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
          {list.map((n) => <NoteItem key={n.id} n={n} show={showingId ? [] : ['client']} onChanged={load} />)}
        </div>
      )}
    </div>
  );
}

/** 帶看卡片上的「洽談」視窗 */
export function ShowingNotesModal({ showing, onClose }: { showing: any; onClose: () => void }) {
  return (
    <Modal title={`洽談紀錄・${showing.listing.code} ${showing.client.name}`} onClose={onClose}>
      <NotesPanel showingId={showing.id} />
    </Modal>
  );
}
