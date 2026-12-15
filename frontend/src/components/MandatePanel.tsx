// 委託書線上簽署（物件頁「文件」分頁）：產生簽署連結 → 傳給屋主 → 屋主手機簽名 → 自動歸檔
import { useEffect, useState } from 'react';
import { PenLine, Copy, Check, X, Send, ShieldCheck } from 'lucide-react';
import api from '../api/client';
import { Badge, Field, Modal } from './ui';
import { fmtDate, toDateInput } from '../lib/labels';

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待屋主簽署', cls: 'bg-amber-50 text-amber-700' },
  SIGNING: { label: '簽署中', cls: 'bg-amber-50 text-amber-700' },
  SIGNED: { label: '已簽署', cls: 'bg-green-50 text-green-700' },
  CANCELLED: { label: '已取消', cls: 'bg-gray-100 text-gray-500' },
};
const linkOf = (token: string) => `${window.location.origin}/sign/${token}`;

export default function MandatePanel({ l, onChanged }: { l: any; onChanged: () => void }) {
  const [list, setList] = useState<any[]>([]);
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState('');

  function load() {
    api.get(`/listings/${l.id}/mandate-signs`).then((r) => setList(r.data)).catch(() => {});
  }
  useEffect(load, [l.id]);
  // 有待簽的就每 15 秒看一下屋主簽了沒
  const pending = list.some((s) => s.status === 'PENDING');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => {
      api.get(`/listings/${l.id}/mandate-signs`).then((r) => {
        if (r.data.some((s: any) => s.status === 'SIGNED' && !list.find((x) => x.id === s.id && x.status === 'SIGNED'))) onChanged();
        setList(r.data);
      }).catch(() => {});
    }, 15000);
    return () => clearInterval(t);
  }, [pending, list]);

  async function copy(s: any) {
    const url = linkOf(s.token);
    try { await navigator.clipboard.writeText(url); } catch { prompt('請複製連結：', url); }
    setCopied(s.id);
    setTimeout(() => setCopied(''), 1500);
  }
  async function cancel(s: any) {
    if (!confirm('取消這份待簽的委託書？取消後連結就不能用了。')) return;
    await api.delete(`/listings/${l.id}/mandate-signs/${s.id}`);
    load();
  }
  const lineShare = (s: any) => `https://line.me/R/share?text=${encodeURIComponent(`${s.ownerName} 您好，這是「${l.title}」的委託書，請用手機開啟確認內容後簽名：\n${linkOf(s.token)}`)}`;
  const recent = list.filter((s) => s.status !== 'CANCELLED').slice(0, 3);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-3">
      <div className="flex items-center gap-2 flex-wrap">
        <PenLine className="w-4 h-4 text-brand" />
        <span className="text-sm font-semibold text-gray-700">委託書線上簽署</span>
        <span className="text-xs text-gray-400 flex-1">屋主用手機就能簽，簽好自動存成 PDF 放到下方文件</span>
        <button onClick={() => setShow(true)} className="btn-primary text-sm flex items-center gap-1.5"><Send className="w-4 h-4" />發送簽署連結</button>
      </div>
      {recent.length > 0 && (
        <div className="mt-2 divide-y divide-gray-50">
          {recent.map((s) => {
            const st = STATUS[s.status] ?? STATUS.PENDING;
            const t = s.terms ?? {};
            return (
              <div key={s.id} className="py-2 flex items-center gap-2 flex-wrap text-sm">
                <Badge cls={st.cls}>{st.label}</Badge>
                <span className="text-gray-700">{s.ownerName}</span>
                <span className="text-xs text-gray-400">{t.mandateType === 'GENERAL' ? '一般' : '專任'} {t.start}～{t.end}</span>
                {s.requireOtp
                  ? <span className={`text-xs inline-flex items-center gap-0.5 ${s.otpVerifiedAt ? 'text-green-600' : 'text-gray-400'}`} title="簡訊驗證身分"><ShieldCheck className="w-3.5 h-3.5" />{s.otpVerifiedAt ? '簡訊已驗證' : '需簡訊驗證'}</span>
                  : <span className="text-xs text-orange-500" title={s.otpSkipReason ?? ''}>未簡訊驗證</span>}
                {s.status === 'PENDING' && s.firstViewedAt && <span className="text-xs text-gray-400">屋主已開啟</span>}
                {s.status === 'SIGNED' && s.pdfHash && <span className="text-[10px] text-gray-300 font-mono" title={`PDF SHA-256：${s.pdfHash}`}>#{s.pdfHash.slice(0, 8)}</span>}
                <span className="text-xs text-gray-400 ml-auto">
                  {s.status === 'SIGNED' ? `${fmtDate(s.signedAt, true)} 簽署` : `${s.createdBy?.name ?? ''} ${fmtDate(s.createdAt)} 發送・${fmtDate(s.expiresAt)} 前有效`}
                </span>
                {s.status === 'PENDING' && (
                  <span className="flex gap-1">
                    <button onClick={() => copy(s)} className="text-xs text-brand flex items-center gap-0.5 px-1.5">{copied === s.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{copied === s.id ? '已複製' : '複製連結'}</button>
                    <a href={lineShare(s)} target="_blank" rel="noreferrer" className="text-xs text-green-600 px-1.5">LINE 傳送</a>
                    <button onClick={() => cancel(s)} title="取消" className="text-gray-400 hover:text-red-500 p-0.5"><X className="w-3.5 h-3.5" /></button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {show && <CreateModal l={l} onClose={() => setShow(false)} onCreated={() => { setShow(false); load(); }} />}
    </div>
  );
}

function CreateModal({ l, onClose, onCreated }: { l: any; onClose: () => void; onCreated: () => void }) {
  const sale = l.dealType === 'SALE';
  const today = toDateInput(new Date());
  const in3m = (() => { const d = new Date(); d.setMonth(d.getMonth() + 3); d.setDate(d.getDate() - 1); return toDateInput(d); })();
  const [f, setF] = useState({
    ownerName: l.owner?.name ?? '', ownerPhone: l.owner?.phone ?? '',
    mandateType: l.mandateType ?? 'EXCLUSIVE',
    start: l.mandateStart && new Date(l.mandateEnd) > new Date() ? toDateInput(l.mandateStart) : today,
    end: l.mandateEnd && new Date(l.mandateEnd) > new Date() ? toDateInput(l.mandateEnd) : in3m,
    price: l.price ?? '', feeRate: l.sellerFeeRate ?? (sale ? 4 : 50), extra: '',
  });
  const [otp, setOtp] = useState(true);
  const [skipReason, setSkipReason] = useState('');
  const [smsOn, setSmsOn] = useState<boolean | null>(null);
  useEffect(() => {
    api.get('/mandate-signs/config').then((r) => { setSmsOn(r.data.smsEnabled); if (!r.data.smsEnabled) setOtp(false); }).catch(() => setSmsOn(null));
  }, []);
  const mobileOk = /^09\d{8}$/.test(f.ownerPhone.replace(/\D/g, '').replace(/^886/, '0'));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      if (otp && !mobileOk) throw { response: { data: { error: '簡訊驗證需要屋主的手機號碼（09 開頭）' } } };
      if (!otp && !skipReason.trim()) throw { response: { data: { error: '不使用簡訊驗證時，請填寫原因' } } };
      await api.post(`/listings/${l.id}/mandate-signs`, { ...f, requireOtp: otp, otpSkipReason: otp ? undefined : skipReason.trim() });
      onCreated();
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '建立失敗');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="發送委託書簽署連結" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-gray-500">確認委託條件後產生連結，用 LINE 傳給屋主。屋主在手機上看完條款、收簡訊驗證碼確認身分、手寫簽名就完成，簽好的委託書會自動存成 PDF（含簽署歷程與防竄改雜湊值），物件的委託期間與價格也會同步更新。連結 14 天內有效；屋主首次開啟起有三日審閱期，未滿三日簽署需屋主勾選自願提前簽署。</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="委託人（屋主）"><input className="input" value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} required /></Field>
          <Field label={otp ? '屋主手機（收驗證碼）' : '屋主電話'}><input className="input" value={f.ownerPhone} onChange={(e) => set('ownerPhone', e.target.value)} inputMode="tel" placeholder="0912345678" /></Field>
          <Field label="委託種類">
            <select className="input" value={f.mandateType} onChange={(e) => set('mandateType', e.target.value)}><option value="EXCLUSIVE">專任委託</option><option value="GENERAL">一般委託</option></select>
          </Field>
          <Field label={sale ? '委託售價（萬）' : '委託租金（元／月）'}><input className="input" type="number" step="any" value={f.price} onChange={(e) => set('price', e.target.value)} /></Field>
          <Field label="委託起"><input className="input" type="date" value={f.start} onChange={(e) => set('start', e.target.value)} required /></Field>
          <Field label="委託到期"><input className="input" type="date" value={f.end} onChange={(e) => set('end', e.target.value)} required /></Field>
          <Field label={sale ? '屋主服務費 %' : '出租方服務費（月租 %）'}><input className="input" type="number" step="any" value={f.feeRate} onChange={(e) => set('feeRate', e.target.value)} /></Field>
        </div>
        <div className="bg-warm rounded-xl p-3 space-y-2">
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-1" checked={otp} disabled={smsOn === false} onChange={(e) => setOtp(e.target.checked)} />
            <span><span className="font-semibold">簡訊驗證屋主身分（建議）</span><br /><span className="text-xs text-gray-500">簽名前系統會傳 6 位數驗證碼到上面的手機，屋主輸入後才能簽，證明是本人簽署。驗證碼只有屋主看得到。</span></span>
          </label>
          {smsOn === false && <p className="text-xs text-red-500">系統尚未設定簡訊帳號（三竹簡訊），目前無法使用簡訊驗證，請聯絡系統管理員設定。</p>}
          {otp && f.ownerPhone && !mobileOk && <p className="text-xs text-red-500">簡訊驗證要填手機號碼（09 開頭）。</p>}
          {!otp && <Field label="不使用簡訊驗證的原因（會印在委託書上）"><input className="input" value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="例：屋主人在國外，無台灣手機" /></Field>}
        </div>
        <Field label="其他約定（選填）"><textarea className="input min-h-[60px]" value={f.extra} onChange={(e) => set('extra', e.target.value)} placeholder="例：含車位一席；屋況現況交屋" /></Field>
        {err && <div className="text-sm text-red-500">{err}</div>}
        <div className="flex gap-2"><button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button><button disabled={busy} className="btn-primary flex-1 disabled:opacity-60">{busy ? '建立中…' : '產生簽署連結'}</button></div>
      </form>
    </Modal>
  );
}
