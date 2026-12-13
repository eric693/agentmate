// 傳簡訊（三竹簡訊）：客戶頁、屋主卡片使用
import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Field, Modal } from './ui';

const isMobile = (p?: string | null) => /^09\d{8}$/.test(String(p ?? '').replace(/\D/g, '').replace(/^886/, '0'));

export function SmsButton({ phone, name, clientId, className = '' }: { phone: string; name: string; clientId?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!isMobile(phone)) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className || 'text-xs text-brand flex items-center gap-0.5'} title="傳簡訊">
        <MessageSquareText className="w-3.5 h-3.5" />簡訊
      </button>
      {open && <SmsModal phone={phone} name={name} clientId={clientId} onClose={() => setOpen(false)} />}
    </>
  );
}

function SmsModal({ phone, name, clientId, onClose }: { phone: string; name: string; clientId?: string; onClose: () => void }) {
  const { user } = useAuth();
  const sign = user?.storeName ? `【${user.storeName}】` : '';
  const templates: [string, string][] = [
    ['空白', ''],
    ['新物件推薦', `${sign}${name}您好，有一間符合您需求的新物件，方便的話我傳資料給您參考，也可以約時間看屋。${user?.name ?? ''} ${user?.phone ?? ''}`],
    ['約看屋', `${sign}${name}您好，想跟您約時間看屋，請問這幾天哪個時段方便呢？${user?.name ?? ''} ${user?.phone ?? ''}`],
    ['感謝來電', `${sign}${name}您好，謝謝您今天的來電，我是${user?.name ?? ''}，之後有適合的物件會第一時間通知您。${user?.phone ?? ''}`],
  ];
  const [body, setBody] = useState(templates[1][1]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api.post('/sms', { phone, body, clientId });
      setDone(true);
      setTimeout(onClose, 1200);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '發送失敗');
    } finally {
      setBusy(false);
    }
  }
  const segs = Math.max(1, Math.ceil(body.length / 67));
  return (
    <Modal title={`傳簡訊給 ${name}`} onClose={onClose}>
      <form onSubmit={send} className="space-y-3">
        <div className="text-sm text-gray-500">{phone}</div>
        <div className="flex gap-1 flex-wrap">
          {templates.map(([k, v]) => <button key={k} type="button" onClick={() => setBody(v)} className="text-xs px-2.5 py-1 rounded-lg border border-gray-200 text-gray-600 hover:border-brand">{k}</button>)}
        </div>
        <Field label={`內容（${body.length} 字，約 ${segs} 則）`}>
          <textarea className="input min-h-[120px]" value={body} onChange={(e) => setBody(e.target.value)} maxLength={670} required />
        </Field>
        {clientId && <p className="text-xs text-gray-400">送出後會自動記一筆「簡訊」追蹤紀錄。</p>}
        {err && <p className="text-sm text-red-500">{err}</p>}
        {done && <p className="text-sm text-green-600">已送出</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button>
          <button disabled={busy || done || !body.trim()} className="btn-primary flex-1 disabled:opacity-60">{busy ? '發送中…' : '發送簡訊'}</button>
        </div>
      </form>
    </Modal>
  );
}
