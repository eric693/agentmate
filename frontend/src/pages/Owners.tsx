import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Phone, Pencil, Trash2, MapPin, UserRound } from 'lucide-react';
import api from '../api/client';
import { Owner } from '../types';
import { Page } from '../components/Layout';
import { Badge, Empty, Field, Modal } from '../components/ui';
import { RegionFilter } from '../components/RegionFilter';
import { SmsButton } from '../components/SmsButton';
import { LISTING_STATUS } from '../lib/labels';
import { idNoProblem, maskIdNo, parseTwAddress } from '../lib/twAddress';

export default function Owners() {
  const [list, setList] = useState<Owner[]>([]);
  const [q, setQ] = useState('');
  const [has, setHas] = useState('');
  const [region, setRegion] = useState({ city: '', district: '' });
  const [edit, setEdit] = useState<Owner | 'new' | null>(null);
  const [regionKey, setRegionKey] = useState(0);

  function load() {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (has) p.set('has', has);
    if (region.city) p.set('city', region.city);
    if (region.district) p.set('district', region.district);
    api.get(`/owners?${p}`).then((r) => setList(r.data)).catch(() => {});
  }
  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, has, region.city, region.district]);

  async function remove(o: Owner) {
    if (!confirm(`刪除屋主 ${o.name}？物件不會刪除，只是不再連到這位屋主。`)) return;
    await api.delete(`/owners/${o.id}`);
    load();
    setRegionKey((k) => k + 1);
  }

  return (
    <Page title="屋主" sub={`共 ${list.length} 位委託人`} actions={<button onClick={() => setEdit('new')} className="btn-primary text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" />新增屋主</button>}>
      <div className="flex gap-2 mb-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input pl-9" placeholder="搜尋姓名、電話、地址、身分證、物件編號／案名" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={has} onChange={(e) => setHas(e.target.value)}>
          <option value="">全部屋主</option>
          <option value="active">有委託中物件</option>
          <option value="none">目前沒有委託（可再開發）</option>
        </select>
      </div>
      <RegionFilter key={regionKey} of="owners" value={region} onChange={setRegion} />
      {list.length === 0 ? <Empty>{region.city || q || has ? '沒有符合的屋主' : '還沒有屋主資料（新增物件時也可以順便建立）'}</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((o) => (
            <div key={o.id} className="bg-white rounded-2xl border border-gray-100 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-gray-800 flex items-center gap-1.5 flex-wrap">
                    {o.name}
                    {o.asClient && (
                      o.asClient.mine
                        ? <Link to={`/clients/${o.asClient.id}`} className="text-[11px] font-normal bg-blue-50 text-blue-600 rounded-full px-2 py-0.5 hover:bg-blue-100">也是{o.asClient.dealType === 'SALE' ? '買方' : '租方'} →</Link>
                        : <span className="text-[11px] font-normal bg-blue-50 text-blue-600 rounded-full px-2 py-0.5">也是{o.asClient.dealType === 'SALE' ? '買方' : '租方'}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <a href={`tel:${o.phone}`} className="text-sm text-brand flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{o.phone}</a>
                    <SmsButton phone={o.phone} name={o.name} />
                  </div>
                  {o.phone2 && <div className="text-xs text-gray-500">{o.phone2}</div>}
                  {o.lineId && <div className="text-xs text-gray-500">LINE：{o.lineId}</div>}
                  {o.idNo && <div className="text-xs text-gray-500">身分證：{maskIdNo(o.idNo)}</div>}
                  {o.address && (
                    <div className="text-xs text-gray-500 flex items-start gap-0.5"><MapPin className="w-3 h-3 mt-0.5 flex-shrink-0" />
                      <span>{o.district && <span className="text-brand mr-1">{o.city}{o.district}</span>}{o.address}</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <button onClick={() => setEdit(o)} className="p-1.5 text-gray-400 hover:text-brand" title="編輯"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => remove(o)} className="p-1.5 text-gray-400 hover:text-red-500" title="刪除"><Trash2 className="w-4 h-4" /></button>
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
      {edit && <OwnerForm owner={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); setRegionKey((k) => k + 1); }} />}
    </Page>
  );
}

function OwnerForm({ owner, onClose, onSaved }: { owner: Owner | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: owner?.name ?? '', phone: owner?.phone ?? '', phone2: owner?.phone2 ?? '', lineId: owner?.lineId ?? '',
    idNo: owner?.idNo ?? '', address: owner?.address ?? '', note: owner?.note ?? '', alsoClient: '',
  });
  const [err, setErr] = useState('');
  const [dup, setDup] = useState(false);
  const [saving, setSaving] = useState(false);
  const region = parseTwAddress(f.address);
  const idErr = idNoProblem(f.idNo);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      const body = { ...f, alsoClient: f.alsoClient || undefined, allowDuplicate: dup };
      owner ? await api.put(`/owners/${owner.id}`, body) : await api.post('/owners', body);
      onSaved();
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
      if (e.response?.status === 409) setDup(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title={owner ? '編輯屋主' : '新增屋主'} onClose={onClose}>
      <form onSubmit={save} className="grid grid-cols-2 gap-3">
        <Field label="姓名 *"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="電話 *"><input className="input" value={f.phone} onChange={(e) => { setF({ ...f, phone: e.target.value }); setDup(false); }} required /></Field>
        <Field label="第二支電話"><input className="input" value={f.phone2} onChange={(e) => setF({ ...f, phone2: e.target.value })} /></Field>
        <Field label="LINE ID"><input className="input" value={f.lineId} onChange={(e) => setF({ ...f, lineId: e.target.value })} /></Field>
        <Field label="身分證字號" className="col-span-2">
          <input className="input uppercase" value={f.idNo} onChange={(e) => setF({ ...f, idNo: e.target.value.toUpperCase() })} placeholder="A123456789" maxLength={10} />
          {idErr && <p className="text-xs text-orange-600 mt-1">{idErr}</p>}
        </Field>
        <Field label="聯絡地址（自動分區）" className="col-span-2">
          <input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="台北市大安區忠孝東路四段 1 號" />
          {f.address && <p className={`text-xs mt-1 ${region.district ? 'text-green-600' : 'text-gray-400'}`}>{region.district ? `✓ 自動分到：${region.city}${region.district}` : region.city ? `縣市：${region.city}（行政區判斷不出來，請確認地址）` : '請從縣市開始寫，系統才能自動分區'}</p>}
        </Field>
        {!owner?.asClient && (
          <Field label="這位屋主同時也要買／租屋嗎？" className="col-span-2">
            <select className="input" value={f.alsoClient} onChange={(e) => setF({ ...f, alsoClient: e.target.value })}>
              <option value="">不需要</option><option value="SALE">也要買屋（同時建立客戶資料）</option><option value="RENT">也要租屋（同時建立客戶資料）</option>
            </select>
          </Field>
        )}
        <Field label="備註" className="col-span-2"><textarea className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {err && <p className="col-span-2 text-sm text-red-500">{err}{dup && '。確定是不同人、要另外建立，請再按一次儲存。'}</p>}
        <div className="col-span-2 flex gap-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button>
          <button disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? '儲存中...' : dup ? '仍要儲存' : '儲存'}</button>
        </div>
        {f.alsoClient && <p className="col-span-2 text-xs text-gray-400 flex items-center gap-1"><UserRound className="w-3 h-3" />儲存後會用同樣的姓名、電話建立一位客戶（已經有同電話的客戶就直接連結），需求條件再到客戶頁補。</p>}
      </form>
    </Modal>
  );
}
