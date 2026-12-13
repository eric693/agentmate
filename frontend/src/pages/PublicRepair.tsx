// 房客報修表單（公開頁，不需登入）：選物件、房號 → 描述問題 → 附照片 → 送出就變成「待處理」維修單
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, ImagePlus, Wrench, X } from 'lucide-react';
import api from '../api/client';
import { shrinkImage } from '../lib/image';

export default function PublicRepair() {
  const { token } = useParams();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState({
    kind: 'LONG', siteId: '', location: '', address: '', reporter: '', reporterPhone: '', trade: '', description: '', urgency: 'MID',
    preferredTime: '', tried: '', other: '',
  });
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    api.get(`/public/repair/${token}`).then((r) => setD(r.data)).catch((e) => setErr(e.response?.data?.error ?? '無法開啟報修表單'));
  }, [token]);

  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const sites = (d?.sites ?? []).filter((s: any) => s.kind === f.kind);
  const site = sites.find((s: any) => s.id === f.siteId);
  const hasDaily = (d?.sites ?? []).some((s: any) => s.kind === 'DAILY');

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    const add: string[] = [];
    for (const file of Array.from(files).slice(0, 6 - photos.length)) if (file.type.startsWith('image/')) add.push(await shrinkImage(file, 1280));
    setPhotos([...photos, ...add].slice(0, 6));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr('');
    if (!f.siteId && !f.address.trim()) { setFormErr('請選擇物件或填寫地址'); return; }
    setBusy(true);
    try {
      const { data } = await api.post(`/public/repair/${token}`, { ...f, photos });
      setDone(data.caseNo);
    } catch (e: any) {
      setFormErr(e.response?.data?.error ?? '送出失敗，請稍後再試');
    } finally { setBusy(false); }
  }

  if (err) return <Shell><div className="text-center text-gray-500 py-16">{err}</div></Shell>;
  if (!d) return <Shell><div className="text-center text-gray-400 py-16">載入中…</div></Shell>;
  if (done) {
    return (
      <Shell title={d.storeName}>
        <div className="text-center py-12 space-y-3">
          <CheckCircle2 className="w-14 h-14 text-green-500 mx-auto" />
          <div className="text-lg font-bold text-gray-800">報修已送出</div>
          <div className="text-gray-600">案件編號 <span className="font-mono font-semibold">{done}</span></div>
          <p className="text-sm text-gray-500">我們會盡快安排師傅並與您聯繫。緊急狀況（漏水、停電、門鎖打不開）請直接打電話給管理人員。</p>
          <button onClick={() => { setDone(null); setF((p) => ({ ...p, description: '', trade: '', other: '', tried: '' })); setPhotos([]); }} className="text-sm text-brand">再報修一筆</button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title={d.storeName}>
      <form onSubmit={submit} className="space-y-4">
        {hasDaily && (
          <div className="flex bg-gray-100 rounded-xl p-0.5">
            {[['LONG', '長租'], ['DAILY', '日租']].map(([k, l]) => (
              <button type="button" key={k} onClick={() => setF((p) => ({ ...p, kind: k, siteId: '', location: '' }))}
                className={`flex-1 text-sm py-2 rounded-lg ${f.kind === k ? 'bg-white shadow text-gray-800' : 'text-gray-500'}`}>{l}</button>
            ))}
          </div>
        )}
        <L label="物件／社區 *">
          <select className="input" value={f.siteId} onChange={(e) => setF((p) => ({ ...p, siteId: e.target.value, location: '' }))}>
            <option value="">請選擇（找不到就選這個，下面填地址）</option>
            {sites.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </L>
        {!f.siteId && <L label="地址 *"><input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} /></L>}
        <L label="房號／樓層">
          {site?.rooms?.length ? (
            <select className="input" value={f.location} onChange={(e) => set('location', e.target.value)}>
              <option value="">請選擇</option>{site.rooms.map((r: string) => <option key={r}>{r}</option>)}<option>公共區域</option>
            </select>
          ) : <input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="例：3F Room B" />}
        </L>
        <div className="grid grid-cols-2 gap-3">
          <L label="您的姓名 *"><input className="input" value={f.reporter} onChange={(e) => set('reporter', e.target.value)} required /></L>
          <L label="聯絡電話 *"><input className="input" type="tel" value={f.reporterPhone} onChange={(e) => set('reporterPhone', e.target.value)} required /></L>
        </div>
        <L label="報修類別">
          <select className="input" value={f.trade} onChange={(e) => set('trade', e.target.value)}>
            <option value="">不確定</option>{(d.trades ?? []).map((t: string) => <option key={t}>{t}</option>)}
          </select>
        </L>
        <L label="問題描述 *"><textarea className="input min-h-[100px]" value={f.description} onChange={(e) => set('description', e.target.value)} required placeholder="哪裡壞了、什麼時候開始、現在的狀況" /></L>
        <L label="急迫程度">
          <div className="flex gap-2">
            {[['HIGH', '緊急（漏水、停電、無法使用）'], ['MID', '一般'], ['LOW', '不急']].map(([k, l]) => (
              <button type="button" key={k} onClick={() => set('urgency', k)}
                className={`flex-1 text-xs py-2 px-1 rounded-lg border ${f.urgency === k ? (k === 'HIGH' ? 'bg-red-500 text-white border-red-500' : 'bg-brand text-white border-brand') : 'bg-white text-gray-600 border-gray-200'}`}>{l}</button>
            ))}
          </div>
        </L>
        <L label="照片（最多 6 張）">
          <div className="flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <div key={i} className="relative">
                <img src={p} alt="" className="w-20 h-20 object-cover rounded-lg" />
                <button type="button" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 bg-white rounded-full shadow p-0.5" aria-label="移除"><X className="w-3.5 h-3.5" /></button>
              </div>
            ))}
            {photos.length < 6 && (
              <label className="w-20 h-20 rounded-lg border border-dashed border-gray-300 flex flex-col items-center justify-center text-xs text-gray-400 cursor-pointer">
                <ImagePlus className="w-5 h-5" />加照片
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
              </label>
            )}
          </div>
        </L>
        <L label="方便維修的時段"><input className="input" value={f.preferredTime} onChange={(e) => set('preferredTime', e.target.value)} placeholder="例：平日晚上 7 點後、週六全天" /></L>
        <L label="是否已自行嘗試處理？"><input className="input" value={f.tried} onChange={(e) => set('tried', e.target.value)} placeholder="例：已重開總電源，還是不行" /></L>
        <L label="其他補充"><textarea className="input min-h-[60px]" value={f.other} onChange={(e) => set('other', e.target.value)} /></L>
        {formErr && <p className="text-sm text-red-500">{formErr}</p>}
        <button disabled={busy} className="btn-primary w-full py-3 disabled:opacity-60">{busy ? '送出中…' : '送出報修'}</button>
      </form>
    </Shell>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-sm text-gray-600">{label}</span><div className="mt-1">{children}</div></label>;
}

function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-warm">
      <div className="max-w-lg mx-auto px-4 py-6">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-9 h-9 rounded-xl bg-brand text-white flex items-center justify-center"><Wrench className="w-5 h-5" /></div>
          <div><div className="font-bold text-gray-800">線上報修</div>{title && <div className="text-xs text-gray-500">{title}</div>}</div>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm">{children}</div>
      </div>
    </div>
  );
}
