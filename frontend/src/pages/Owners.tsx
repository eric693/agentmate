import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Phone, Pencil, Trash2 } from 'lucide-react';
import api from '../api/client';
import { Owner } from '../types';
import { Page } from '../components/Layout';
import { Badge, Empty, Field, Modal } from '../components/ui';
import { LISTING_STATUS } from '../lib/labels';

export default function Owners() {
  const [list, setList] = useState<Owner[]>([]);
  const [q, setQ] = useState('');
  const [has, setHas] = useState('');
  const [edit, setEdit] = useState<Owner | 'new' | null>(null);

  function load() {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (has) p.set('has', has);
    api.get(`/owners?${p}`).then((r) => setList(r.data)).catch(() => {});
  }
  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, has]);

  async function remove(o: Owner) {
    if (!confirm(`刪除屋主 ${o.name}？物件不會刪除，只是不再連到這位屋主。`)) return;
    await api.delete(`/owners/${o.id}`);
    load();
  }

  return (
    <Page title="屋主" sub={`共 ${list.length} 位委託人`} actions={<button onClick={() => setEdit('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增屋主</button>}>
      <div className="flex gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input pl-9" placeholder="搜尋姓名、電話、備註、物件編號／案名" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={has} onChange={(e) => setHas(e.target.value)}>
          <option value="">全部屋主</option>
          <option value="active">有委託中物件</option>
          <option value="none">目前沒有委託（可再開發）</option>
        </select>
      </div>
      {list.length === 0 ? <Empty>還沒有屋主資料（新增物件時也可以順便建立）</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((o) => (
            <div key={o.id} className="bg-white rounded-2xl border border-gray-100 p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold text-gray-800">{o.name}</div>
                  <a href={`tel:${o.phone}`} className="text-sm text-brand flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{o.phone}</a>
                  {o.phone2 && <div className="text-xs text-gray-500">{o.phone2}</div>}
                  {o.lineId && <div className="text-xs text-gray-500">LINE：{o.lineId}</div>}
                </div>
                <div className="flex gap-1">
                  <button onClick={() => setEdit(o)} className="p-1.5 text-gray-400 hover:text-brand"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => remove(o)} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
              {o.note && <div className="text-xs text-gray-500 mt-1">{o.note}</div>}
              <div className="mt-2 space-y-1">
                {o.listings?.map((l) => (
                  <Link key={l.id} to={`/listings/${l.id}`} className="flex items-center gap-2 text-sm bg-warm rounded-lg px-2 py-1 hover:text-brand">
                    <span className="text-xs text-gray-400">{l.code}</span><span className="flex-1 truncate">{l.title}</span>
                    <Badge cls={LISTING_STATUS[l.status].cls}>{LISTING_STATUS[l.status].label}</Badge>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <OwnerForm owner={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </Page>
  );
}

function OwnerForm({ owner, onClose, onSaved }: { owner: Owner | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: owner?.name ?? '', phone: owner?.phone ?? '', phone2: owner?.phone2 ?? '', lineId: owner?.lineId ?? '', address: owner?.address ?? '', note: owner?.note ?? '' });
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      owner ? await api.put(`/owners/${owner.id}`, f) : await api.post('/owners', f);
      onSaved();
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    }
  }
  return (
    <Modal title={owner ? '編輯屋主' : '新增屋主'} onClose={onClose}>
      <form onSubmit={save} className="grid grid-cols-2 gap-3">
        <Field label="姓名 *"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="電話 *"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
        <Field label="第二支電話"><input className="input" value={f.phone2} onChange={(e) => setF({ ...f, phone2: e.target.value })} /></Field>
        <Field label="LINE ID"><input className="input" value={f.lineId} onChange={(e) => setF({ ...f, lineId: e.target.value })} /></Field>
        <Field label="聯絡地址" className="col-span-2"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="備註" className="col-span-2"><textarea className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {err && <p className="col-span-2 text-sm text-red-500">{err}</p>}
        <div className="col-span-2 flex gap-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button>
          <button className="btn-primary flex-1">儲存</button>
        </div>
      </form>
    </Modal>
  );
}
