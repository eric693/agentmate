// 屋主線上簽委託書（公開頁，不需登入）：看條款 → 簡訊驗證身分 → 填姓名 → 手寫簽名 → 送出
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Download, Eraser, ShieldCheck } from 'lucide-react';
import api from '../api/client';

export default function SignMandate() {
  const { token } = useParams();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [idNo, setIdNo] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const [waive, setWaive] = useState(false);
  // 簡訊驗證
  const [code, setCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMsg, setOtpMsg] = useState('');
  const [otpErr, setOtpErr] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);
  const reload = () => api.get(`/public/mandate/${token}`).then((r) => setD(r.data));
  async function sendOtp() {
    setOtpErr('');
    setOtpBusy(true);
    try {
      const { data } = await api.post(`/public/mandate/${token}/otp`, {}, { silent: true } as any);
      setOtpSent(true);
      setResendIn(data.resendIn);
      setOtpMsg(`驗證碼已傳送到 ${data.phone}，10 分鐘內有效。`);
    } catch (e: any) {
      setOtpErr(e.response?.data?.error ?? '寄送失敗，請稍後再試');
    } finally {
      setOtpBusy(false);
    }
  }
  async function verifyOtp() {
    setOtpErr('');
    if (!/^\d{6}$/.test(code.trim())) return setOtpErr('請輸入 6 位數驗證碼');
    setOtpBusy(true);
    try {
      await api.post(`/public/mandate/${token}/otp/verify`, { code: code.trim() }, { silent: true } as any);
      await reload();
    } catch (e: any) {
      setOtpErr(e.response?.data?.error ?? '驗證失敗，請再試一次');
    } finally {
      setOtpBusy(false);
    }
  }

  useEffect(() => {
    api.get(`/public/mandate/${token}`).then((r) => { setD(r.data); setName(r.data.terms.ownerName ?? ''); setResendIn(r.data.otpResendIn ?? 0); })
      .catch((e) => setErr(e.response?.data?.error ?? '無法開啟這份委託書'));
  }, [token]);

  // 簽名板（手指、觸控筆、滑鼠都可以）
  useEffect(() => {
    const c = canvas.current;
    if (!c || d?.status !== 'PENDING' || (d?.requireOtp && !d?.otpVerified)) return;
    const ratio = window.devicePixelRatio || 1;
    const fit = () => {
      const w = c.clientWidth, h = c.clientHeight;
      c.width = w * ratio;
      c.height = h * ratio;
      const ctx = c.getContext('2d')!;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111827';
      setDrawn(false);
    };
    fit();
    let last: { x: number; y: number } | null = null;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e: PointerEvent) => { e.preventDefault(); c.setPointerCapture(e.pointerId); last = pos(e); };
    const move = (e: PointerEvent) => {
      if (!last) return;
      e.preventDefault();
      const p = pos(e);
      const ctx = c.getContext('2d')!;
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
      setDrawn(true);
    };
    const up = () => { last = null; };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    window.addEventListener('resize', fit);
    return () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
      window.removeEventListener('resize', fit);
    };
  }, [d?.status, d?.otpVerified]);

  function clear() {
    const c = canvas.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setDrawn(false);
  }

  async function submit() {
    setFormErr('');
    if (!name.trim()) return setFormErr('請填寫您的姓名');
    if (!drawn) return setFormErr('請在簽名框內簽名');
    if (!agreed) return setFormErr('請勾選「我已閱讀並同意以上條款」');
    if (early && !waive) return setFormErr('尚未滿三日審閱期：請勾選自願提前簽署，或於審閱期滿後再簽署');
    setBusy(true);
    try {
      await api.post(`/public/mandate/${token}`, { signerName: name.trim(), idNo: idNo.trim(), agreed, reviewWaived: waive, signature: canvas.current!.toDataURL('image/png') }, { silent: true } as any);
      const r = await api.get(`/public/mandate/${token}`);
      setD(r.data);
      window.scrollTo(0, 0);
    } catch (e: any) {
      setFormErr(e.response?.data?.error ?? '送出失敗，請稍後再試');
      if (e.response?.data?.needOtp) reload();
    } finally {
      setBusy(false);
    }
  }

  if (err) return <Shell><div className="text-center py-16"><div className="text-gray-700 font-semibold mb-1">無法開啟</div><div className="text-sm text-gray-500">{err}</div></div></Shell>;
  if (!d) return <Shell><div className="text-center py-16 text-gray-400 text-sm">載入中...</div></Shell>;
  const t = d.terms;
  const early = d.reviewUntil ? new Date(d.reviewUntil).getTime() > Date.now() : true;
  const ymdhm = (v: string) => new Date(v).toLocaleString('zh-TW', { hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  if (d.status === 'SIGNED') {
    return (
      <Shell store={t.storeName}>
        <div className="text-center py-10">
          <CheckCircle2 className="w-14 h-14 text-green-500 mx-auto mb-3" />
          <div className="text-lg font-bold text-gray-800">委託書已簽署完成</div>
          <div className="text-sm text-gray-500 mt-1">{d.signerName}・{new Date(d.signedAt).toLocaleString('zh-TW', { hour12: false })}</div>
          <p className="text-sm text-gray-500 mt-4">感謝您的委託！承辦業務 {t.agentName} 會再與您聯繫。</p>
          <a href={`/api/public/mandate/${token}/pdf`} className="btn-primary inline-flex items-center gap-1.5 mt-5 text-sm"><Download className="w-4 h-4" />下載委託書副本（PDF）</a>
          {d.pdfHash && <p className="text-[11px] text-gray-400 mt-4 break-all">文件指紋（SHA-256）：{d.pdfHash}<br />可用來確認您手上的副本與公司存檔一致、未被修改。</p>}
        </div>
      </Shell>
    );
  }

  return (
    <Shell store={t.storeName}>
      <h1 className="text-lg font-bold text-gray-800 text-center">{d.title}</h1>
      <p className="text-xs text-gray-400 text-center mb-4">{d.mandateTypeZh}・物件編號 {t.listingCode}</p>

      <div className="bg-warm rounded-2xl p-4 text-sm space-y-1.5 mb-4">
        <Row k="物件" v={`${t.title}`} />
        <Row k="地址" v={t.address} />
        <Row k={t.dealType === 'SALE' ? '委託售價' : '委託租金'} v={d.priceZh} strong />
        <Row k="委託期間" v={`${t.start} ～ ${t.end}`} strong />
        <Row k="委託種類" v={d.mandateTypeZh} />
        <Row k="服務報酬" v={d.feeZh} />
        <Row k="受託人" v={`${t.storeName}（承辦：${t.agentName}${t.agentPhone ? ` ${t.agentPhone}` : ''}）`} />
      </div>

      <div className="space-y-3 mb-5">
        {d.clauses.map(([h, body]: [string, string], i: number) => (
          <div key={i}>
            <div className="text-sm font-semibold text-gray-800">第 {i + 1} 條　{h}</div>
            <p className="text-sm text-gray-600 leading-relaxed">{body}</p>
          </div>
        ))}
      </div>

      <div className="text-xs text-gray-500 bg-gray-50 rounded-xl p-3 mb-4 space-y-1">
        <div><span className="font-semibold text-gray-600">審閱期：</span>您於 {d.firstViewedAt ? ymdhm(d.firstViewedAt) : '今天'} 開啟本委託書，依規定享有三日審閱期（至 {d.reviewUntil ? ymdhm(d.reviewUntil) : '三日後'}）。您可以先仔細閱讀、詢問家人或專業人士，不必急著簽署。</div>
        <div><span className="font-semibold text-gray-600">個人資料告知：</span>{t.storeName} 蒐集您的姓名、電話、身分證字號（選填）、簽名及簽署紀錄（時間、IP、裝置），僅用於本委託契約的成立、履行與舉證，依個人資料保護法妥善保存；您可依法向本公司請求查詢、閱覽或製給複本。</div>
      </div>

      {d.requireOtp && !d.otpVerified ? (
        <div className="border-t border-gray-100 pt-4 space-y-3">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><ShieldCheck className="w-5 h-5 text-brand" />第一步：簡訊驗證身分</div>
          <p className="text-sm text-gray-600">為確認是委託人本人簽署，我們會傳 6 位數驗證碼到您的手機 <span className="font-semibold">{d.otpPhone}</span>。若號碼不是您的，請不要繼續，並聯絡承辦業務 {t.agentName}。</p>
          {!otpSent ? (
            <button onClick={sendOtp} disabled={otpBusy || resendIn > 0 || d.otpSendsLeft <= 0} className="btn-primary w-full py-3 disabled:opacity-60">
              {otpBusy ? '寄送中…' : resendIn > 0 ? `請稍候 ${resendIn} 秒` : '寄送驗證碼'}
            </button>
          ) : (
            <>
              {otpMsg && <p className="text-sm text-green-700">{otpMsg}</p>}
              <input className="input text-center text-xl tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric" autoComplete="one-time-code" placeholder="______" maxLength={6} />
              <button onClick={verifyOtp} disabled={otpBusy} className="btn-primary w-full py-3 disabled:opacity-60">{otpBusy ? '驗證中…' : '驗證'}</button>
              <button onClick={sendOtp} disabled={otpBusy || resendIn > 0} className="text-sm text-brand w-full disabled:text-gray-400">{resendIn > 0 ? `沒收到？${resendIn} 秒後可重寄` : '沒收到？重新寄送'}</button>
            </>
          )}
          {otpErr && <div className="text-sm text-red-500">{otpErr}</div>}
          <p className="text-xs text-gray-400">請勿將驗證碼告訴任何人，包含業務人員。</p>
        </div>
      ) : (
      <div className="border-t border-gray-100 pt-4 space-y-3">
        {d.requireOtp && <div className="text-sm text-green-700 flex items-center gap-1"><ShieldCheck className="w-4 h-4" />已完成簡訊驗證（{d.otpPhone}），請於 30 分鐘內完成簽署</div>}
        <label className="block">
          <span className="text-xs text-gray-500">委託人姓名</span>
          <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="block">
          <span className="text-xs text-gray-500">身分證字號（選填，委託書上只會顯示部分）</span>
          <input className="input mt-1 uppercase" value={idNo} onChange={(e) => setIdNo(e.target.value)} maxLength={10} placeholder="A123456789" />
        </label>
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-gray-500">請在框內手寫簽名</span>
            <button type="button" onClick={clear} className="text-xs text-gray-500 flex items-center gap-1"><Eraser className="w-3.5 h-3.5" />重簽</button>
          </div>
          <canvas ref={canvas} className="w-full h-40 bg-white border-2 border-dashed border-gray-300 rounded-xl touch-none" />
        </div>
        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>我已閱讀並同意以上條款，並同意以電子方式簽署本委託書。</span>
        </label>
        {early && (
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-1" checked={waive} onChange={(e) => setWaive(e.target.checked)} />
            <span>本人已充分審閱本委託書內容，自願於三日審閱期滿前簽署。</span>
          </label>
        )}
        {formErr && <div className="text-sm text-red-500">{formErr}</div>}
        <button onClick={submit} disabled={busy} className="btn-primary w-full py-3 disabled:opacity-60">{busy ? '送出中…' : '確認簽署'}</button>
        <p className="text-xs text-gray-400 text-center">簽署後會產生 PDF 委託書（含簽署紀錄與防竄改指紋），您可以下載副本留存。連結有效期限至 {new Date(d.expiresAt).toLocaleDateString('zh-TW')}。</p>
      </div>
      )}
    </Shell>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className="flex gap-3"><span className="text-gray-400 w-16 flex-shrink-0">{k}</span><span className={strong ? 'font-semibold text-gray-800' : 'text-gray-700'}>{v}</span></div>;
}

function Shell({ store, children }: { store?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-brand text-white px-4 py-3 text-sm font-semibold">{store ?? 'AgentMate'}・委託書線上簽署</div>
      <div className="max-w-xl mx-auto bg-white min-h-[calc(100vh-44px)] px-5 py-6">{children}</div>
    </div>
  );
}
