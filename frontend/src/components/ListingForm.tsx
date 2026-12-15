import { useEffect, useState } from 'react';
import { ImagePlus, X, ArrowLeft, ArrowRight } from 'lucide-react';
import api from '../api/client';
import { Listing, Owner } from '../types';
import { CITIES, KEY_STATUS, LISTING_FEATURES, LISTING_STATUS, PROPERTY_TYPES, toDateInput } from '../lib/labels';
import { shrinkImage } from '../lib/image';
import { parseTwAddress } from '../lib/twAddress';
import { AgentSelect, Chips, Field, Modal } from './ui';
import Import591, { Import591Data, cityOf } from './Import591';
import { useAuth } from '../context/AuthContext';

type Form = Record<string, any>;

function initial(l?: Listing | null, userId?: string): Form {
  return {
    dealType: l?.dealType ?? 'SALE', propertyType: l?.propertyType ?? 'BUILDING', status: l?.status ?? 'ACTIVE',
    title: l?.title ?? '', city: l?.city ?? '台北市', district: l?.district ?? '', address: l?.address ?? '',
    addressPublic: l?.addressPublic ?? '', community: l?.community ?? '',
    price: l?.price ?? '', floorPrice: l?.floorPrice ?? '', managementFee: l?.managementFee ?? '',
    landPing: l?.landPing ?? '', buildingPing: l?.buildingPing ?? '', mainPing: l?.mainPing ?? '',
    rooms: l?.rooms ?? '', livingRooms: l?.livingRooms ?? '', bathrooms: l?.bathrooms ?? '',
    floor: l?.floor ?? '', totalFloors: l?.totalFloors ?? '', builtYear: l?.builtYear ?? '',
    parking: l?.parking ?? '', orientation: l?.orientation ?? '', features: l?.features ?? [], description: l?.description ?? '',
    photos: l?.photos ?? [],
    mandateType: l?.mandateType ?? 'GENERAL', mandateStart: toDateInput(l?.mandateStart ?? new Date()),
    mandateEnd: toDateInput(l?.mandateEnd ?? (l ? null : new Date(Date.now() + 90 * 86400000))),
    sellerFeeRate: l?.sellerFeeRate ?? (l ? '' : 4), buyerFeeRate: l?.buyerFeeRate ?? (l ? '' : 2),
    keyStatus: l?.keyStatus ?? 'NONE', keyNote: l?.keyNote ?? '', published: l?.published ?? true,
    ownerId: l?.ownerId ?? '', agentId: l?.agentId ?? userId ?? '', sourceUrl: l?.sourceUrl ?? '',
  };
}

export default function ListingForm({ listing, onClose, onSaved }: { listing?: Listing | null; onClose: () => void; onSaved: (l: Listing) => void }) {
  const { user } = useAuth();
  const [f, setF] = useState<Form>(() => initial(listing, user?.id));
  const [owners, setOwners] = useState<Owner[]>([]);
  const [newOwner, setNewOwner] = useState<{ name: string; phone: string } | null>(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const sale = f.dealType === 'SALE';

  useEffect(() => {
    api.get('/owners').then((r) => setOwners(r.data)).catch(() => {});
  }, []);

  // 切換租售時，費率預設：售 賣方 4% 買方 2%；租 出租方 50%、承租方 50%（各半個月租金）
  function switchDeal(v: string) {
    setF((p) => ({ ...p, dealType: v, sellerFeeRate: v === 'SALE' ? 4 : 50, buyerFeeRate: v === 'SALE' ? 2 : 50 }));
  }

  const [uploading, setUploading] = useState(0);
  /** 選照片：縮圖後逐張上傳，成功就放進清單（儲存時只送網址） */
  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 30 - f.photos.length);
    let failed = 0;
    setUploading((n) => n + list.length);
    for (const file of list) {
      try {
        const dataUrl = await shrinkImage(file);
        const { data } = await api.post('/listings/photos', { data: dataUrl });
        setF((p) => ({ ...p, photos: [...p.photos, data.url] }));
      } catch {
        failed++;
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (failed) setErr(`有 ${failed} 張照片上傳失敗（格式不支援或檔案太大），其他已上傳`);
  }

  function movePhoto(i: number, d: number) {
    const p = [...f.photos];
    const j = i + d;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]];
    set('photos', p);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!f.title || !f.district || !f.address) return setErr('請填寫案名、行政區與地址');
    setSaving(true);
    try {
      let ownerId = f.ownerId;
      if (newOwner?.name && newOwner.phone) {
        // 同電話的屋主已經存在 → 直接沿用，不重複建立
        const { data } = await api.post('/owners', { ...newOwner, reuseExisting: true });
        ownerId = data.id;
      }
      const body = { ...f, ownerId: ownerId || null, mandateStart: f.mandateStart || null, mandateEnd: f.mandateEnd || null, mandateType: f.status === 'DEVELOPING' && !f.mandateEnd ? null : f.mandateType };
      const { data } = listing ? await api.put(`/listings/${listing.id}`, body) : await api.post('/listings', body);
      onSaved(data);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    } finally {
      setSaving(false);
    }
  }

  /** 從 591 帶入：有讀到的欄位才覆蓋；新物件預設「開發中」（還沒簽委託） */
  function apply591(d: Import591Data) {
    const sale = d.dealType === 'SALE';
    setF((p) => {
      const v = (k: string, x: unknown) => (x === null || x === undefined || x === '' ? p[k] : x);
      const addr = d.address ?? '';
      return {
        ...p,
        dealType: d.dealType, sellerFeeRate: sale ? 4 : 50, buyerFeeRate: sale ? 2 : 50,
        status: 'DEVELOPING', mandateEnd: '',
        propertyType: v('propertyType', d.propertyType),
        title: v('title', d.title?.slice(0, 40)),
        city: v('city', cityOf(d.city)), district: v('district', d.district),
        address: v('address', addr), addressPublic: v('addressPublic', addr.replace(/^.{2}[市縣]/, '').replace(/\d+號.*$/, '')),
        community: v('community', d.community), price: v('price', d.price), managementFee: v('managementFee', d.managementFee),
        builtYear: v('builtYear', d.builtYear), buildingPing: v('buildingPing', d.buildingPing), mainPing: v('mainPing', d.mainPing),
        rooms: v('rooms', d.rooms), livingRooms: v('livingRooms', d.livingRooms), bathrooms: v('bathrooms', d.bathrooms),
        floor: v('floor', d.floor), totalFloors: v('totalFloors', d.totalFloors), parking: v('parking', d.parking),
        features: [...new Set([...p.features, ...d.features])],
        description: v('description', d.description),
        photos: [...p.photos, ...(d.localPhotos ?? [])].slice(0, 30),
        sourceUrl: d.sourceUrl,
      };
    });
    // 屋主自己刊登的才帶入屋主姓名電話（仲介刊登的聯絡人不是屋主）
    if (d.posterRole !== '仲介' && (d.ownerName || d.phone)) setNewOwner({ name: d.ownerName ?? '', phone: d.phone ?? '' });
  }

  /** 地址打完 → 自動帶入縣市、行政區（行政區已經有填就不動） */
  function fillRegion() {
    const r = parseTwAddress(f.address);
    const r2 = r.city ? r : parseTwAddress(`${f.city}${f.address}`);
    if (!r2.city) return;
    setF((p) => (p.district && p.city === r2.city ? p : { ...p, city: r2.city, district: r2.district ?? p.district }));
  }

  const num = (k: string, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label}><input className="input" type="number" step="any" value={f[k]} onChange={(e) => set(k, e.target.value)} {...props} /></Field>
  );
  const text = (k: string, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label}><input className="input" value={f[k]} onChange={(e) => set(k, e.target.value)} {...props} /></Field>
  );

  return (
    <Modal title={listing ? `編輯物件 ${listing.code}` : '新增物件'} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-5">
        {!listing && <Import591 withPhotos onLoaded={apply591} hint="看到 591 上的屋主物件：貼網址，自動填入標題、價格、坪數、格局、樓層、地址與照片；屋主姓名電話讀得到也會帶入。" />}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="租售">
            <select className="input" value={f.dealType} onChange={(e) => switchDeal(e.target.value)} disabled={!!listing}>
              <option value="SALE">出售</option><option value="RENT">出租</option>
            </select>
          </Field>
          <Field label="類型">
            <select className="input" value={f.propertyType} onChange={(e) => set('propertyType', e.target.value)}>
              {Object.entries(PROPERTY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="狀態">
            <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
              {Object.entries(LISTING_STATUS).filter(([k]) => listing || ['DEVELOPING', 'ACTIVE'].includes(k)).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="負責業務"><AgentSelect value={f.agentId} onChange={(v) => set('agentId', v)} /></Field>
          <div className="col-span-2 sm:col-span-4">{text('title', '案名 *', { placeholder: '例：中山捷運三房車位' })}</div>
          <Field label="縣市">
            <select className="input" value={f.city} onChange={(e) => set('city', e.target.value)}>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          {text('district', '行政區 *', { placeholder: '中山區' })}
          <div className="col-span-2">{text('community', '社區名稱')}</div>
          <div className="col-span-2">{text('address', '完整地址 *（不公開，會自動帶入縣市、行政區）', { onBlur: () => fillRegion() })}</div>
          <div className="col-span-2">{text('addressPublic', '對外顯示地址', { placeholder: '例：中山區南京東路二段' })}</div>
          <div className="col-span-2 sm:col-span-4">{text('sourceUrl', '來源網址（591 等，不公開）', { placeholder: 'https://rent.591.com.tw/…' })}</div>
        </section>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {num('price', sale ? '開價（萬）' : '租金（元/月）')}
          {num('floorPrice', sale ? '底價（萬，不公開）' : '底價（元，不公開）')}
          {num('managementFee', '管理費（元/月）')}
          {num('builtYear', '建築完成年（西元）', { placeholder: '2012' })}
          {num('buildingPing', '權狀坪數')}
          {num('mainPing', '主建物坪數')}
          {num('landPing', '土地坪數')}
          {text('parking', '車位', { placeholder: '坡道平面／機械／無' })}
          {num('rooms', '房')}
          {num('livingRooms', '廳')}
          {num('bathrooms', '衛')}
          {text('orientation', '座向', { placeholder: '坐北朝南' })}
          {text('floor', '樓層', { placeholder: '8' })}
          {num('totalFloors', '總樓層')}
        </section>

        <Field label="特色"><Chips options={LISTING_FEATURES.map((x) => [x, x])} value={f.features} onChange={(v) => set('features', v)} /></Field>
        <Field label="物件介紹（會顯示在分享頁）">
          <textarea className="input min-h-[100px]" value={f.description} onChange={(e) => set('description', e.target.value)} />
        </Field>

        <section>
          <div className="text-xs text-gray-500 mb-1">照片（第一張為封面，最多 30 張）</div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {f.photos.map((p: string, i: number) => (
              <div key={i} className="relative aspect-[4/3] rounded-xl overflow-hidden bg-gray-100 group">
                <img src={p} alt="" className="w-full h-full object-cover" />
                {i === 0 && <span className="absolute top-1 left-1 text-[10px] bg-brand text-white px-1.5 rounded">封面</span>}
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/40 p-0.5">
                  <button type="button" onClick={() => movePhoto(i, -1)} className="text-white p-0.5"><ArrowLeft className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => set('photos', f.photos.filter((_: string, j: number) => j !== i))} className="text-white p-0.5"><X className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => movePhoto(i, 1)} className="text-white p-0.5"><ArrowRight className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
            {uploading > 0 && Array.from({ length: uploading }).map((_, i) => (
              <div key={`u${i}`} className="aspect-[4/3] rounded-xl bg-gray-100 flex items-center justify-center text-xs text-gray-400 animate-pulse">上傳中…</div>
            ))}
            {f.photos.length + uploading < 30 && (
              <label className="aspect-[4/3] border-2 border-dashed border-gray-200 rounded-xl flex flex-col items-center justify-center text-xs text-gray-400 cursor-pointer hover:border-brand">
                <ImagePlus className="w-5 h-5 mb-1" />加照片
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />
              </label>
            )}
          </div>
        </section>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-warm rounded-xl p-3">
          <div className="col-span-2 sm:col-span-4 text-sm font-semibold text-gray-700">委託與屋主</div>
          <Field label="委託類型">
            <select className="input" value={f.mandateType} onChange={(e) => set('mandateType', e.target.value)}>
              <option value="EXCLUSIVE">專任委託</option><option value="GENERAL">一般委託</option>
            </select>
          </Field>
          <Field label="委託起"><input className="input" type="date" value={f.mandateStart} onChange={(e) => set('mandateStart', e.target.value)} /></Field>
          <Field label="委託到期"><input className="input" type="date" value={f.mandateEnd} onChange={(e) => set('mandateEnd', e.target.value)} /></Field>
          <div />
          {num('sellerFeeRate', sale ? '賣方服務費 %' : '出租方服務費（月租 %）')}
          {num('buyerFeeRate', sale ? '買方服務費 %' : '承租方服務費（月租 %）')}
          <div className="col-span-2 text-xs text-gray-400 self-end pb-2">
            {sale ? '法定上限：買賣雙方合計不超過成交價 6%' : '法定上限：雙方合計不超過一個半月租金（150%）'}
          </div>
          <div className="col-span-2">
            <Field label="屋主">
              {newOwner ? (
                <div className="flex gap-2">
                  <input className="input" placeholder="姓名" value={newOwner.name} onChange={(e) => setNewOwner({ ...newOwner, name: e.target.value })} />
                  <input className="input" placeholder="電話" value={newOwner.phone} onChange={(e) => setNewOwner({ ...newOwner, phone: e.target.value })} />
                  <button type="button" onClick={() => setNewOwner(null)} className="text-gray-400"><X className="w-4 h-4" /></button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <select className="input" value={f.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
                    <option value="">（未指定）</option>
                    {owners.map((o) => <option key={o.id} value={o.id}>{o.name} {o.phone}</option>)}
                  </select>
                  <button type="button" onClick={() => setNewOwner({ name: '', phone: '' })} className="text-xs text-brand whitespace-nowrap">＋新屋主</button>
                </div>
              )}
            </Field>
          </div>
          <Field label="鑰匙">
            <select className="input" value={f.keyStatus} onChange={(e) => set('keyStatus', e.target.value)}>
              {Object.entries(KEY_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          {text('keyNote', '鑰匙／開門備註', { placeholder: '密碼、鑰匙編號' })}
          <label className="col-span-2 sm:col-span-4 flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={f.published} onChange={(e) => set('published', e.target.checked)} />
            開放物件分享頁（可把連結傳給客戶）
          </label>
        </section>

        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="flex gap-2 sticky bottom-0 bg-white pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button>
          <button type="submit" disabled={saving || uploading > 0} className="btn-primary flex-1 disabled:opacity-60">{saving ? '儲存中...' : uploading > 0 ? `照片上傳中（${uploading}）…` : '儲存'}</button>
        </div>
      </form>
    </Modal>
  );
}
