// 屋主線上簽委託書（公開頁，不需登入）：看條款 → 填姓名 → 手寫簽名 → 送出
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Download, Eraser } from 'lucide-react';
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

  useEffect(() => {
    api.get(`/public/mandate/${token}`).then((r) => { setD(r.data); setName(r.data.terms.ownerName ?? ''); })
      .catch((e) => setErr(e.response?.data?.error ?? '無法開啟這份委託書'));
  }, [token]);

  // 簽名板（手指、觸控筆、滑鼠都可以）
  useEffect(() => {
    const c = canvas.current;
    if (!c || d?.status !== 'PENDING') return;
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
  }, [d?.status]);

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
    setBusy(true);
    try {
      await api.post(`/public/mandate/${token}`, { signerName: name.trim(), idNo: idNo.trim(), agreed, signature: canvas.current!.toDataURL('image/png') });
      const r = await api.get(`/public/mandate/${token}`);
      setD(r.data);
      window.scrollTo(0, 0);
    } catch (e: any) {
      setFormErr(e.response?.data?.error ?? '送出失敗，請稍後再試');
    } finally {
      setBusy(false);
    }
  }

  if (err) return <Shell><div className="text-center py-16"><div className="text-gray-700 font-semibold mb-1">無法開啟</div><div className="text-sm text-gray-500">{err}</div></div></Shell>;
  if (!d) return <Shell><div className="text-center py-16 text-gray-400 text-sm">載入中...</div></Shell>;
  const t = d.terms;

  if (d.status === 'SIGNED') {
    return (
      <Shell store={t.storeName}>
        <div className="text-center py-10">
          <CheckCircle2 className="w-14 h-14 text-green-500 mx-auto mb-3" />
          <div className="text-lg font-bold text-gray-800">委託書已簽署完成</div>
          <div className="text-sm text-gray-500 mt-1">{d.signerName}・{new Date(d.signedAt).toLocaleString('zh-TW', { hour12: false })}</div>
          <p className="text-sm text-gray-500 mt-4">感謝您的委託！承辦業務 {t.agentName} 會再與您聯繫。</p>
          <a href={`/api/public/mandate/${token}/pdf`} className="btn-primary inline-flex items-center gap-1.5 mt-5 text-sm"><Download className="w-4 h-4" />下載委託書副本（PDF）</a>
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

      <div className="border-t border-gray-100 pt-4 space-y-3">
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
        {formErr && <div className="text-sm text-red-500">{formErr}</div>}
        <button onClick={submit} disabled={busy} className="btn-primary w-full py-3 disabled:opacity-60">{busy ? '送出中…' : '確認簽署'}</button>
        <p className="text-xs text-gray-400 text-center">簽署後會產生 PDF 委託書，您可以下載副本留存。連結有效期限至 {new Date(d.expiresAt).toLocaleDateString('zh-TW')}。</p>
      </div>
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
