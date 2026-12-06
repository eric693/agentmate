import { useEffect, useState } from 'react';
import { Copy, Check, MessageCircle } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Field } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/permissions';

export default function Settings() {
  const { user, refresh } = useAuth();
  const [storeName, setStoreName] = useState('');
  const [wm, setWm] = useState({ watermark: true, watermarkText: '' });
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [line, setLine] = useState<{ enabled: boolean; bound: boolean; boundAt: string | null } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/settings/store').then((r) => {
      setStoreName(r.data?.storeName ?? '');
      setWm({ watermark: r.data?.watermark ?? true, watermarkText: r.data?.watermarkText ?? '' });
    }).catch(() => {});
    api.get('/line/binding').then((r) => setLine(r.data)).catch(() => {});
  }, []);

  function flash(m: string) {
    setMsg(m);
    setTimeout(() => setMsg(''), 2500);
  }
  async function saveStore() {
    await api.put('/settings/store', { storeName, ...wm });
    await refresh();
    flash('已儲存店家資料');
  }
  async function savePhone() {
    await api.put('/auth/me', { phone });
    await refresh();
    flash('已儲存電話');
  }
  async function genCode() {
    const { data } = await api.post('/line/binding/generate');
    setCode(data.code);
  }
  async function unbind() {
    if (!confirm('解除 LINE 綁定？之後不會再收到提醒。')) return;
    await api.delete('/line/binding');
    setLine((l) => l && { ...l, bound: false });
  }

  return (
    <Page title="設定">
      <div className="space-y-4 max-w-xl">
        {isAdmin(user) && (
          <div className="card space-y-3">
            <h2 className="font-semibold text-gray-700">店家資料</h2>
            <Field label="店名（顯示在物件分享頁與系統左上角）">
              <input className="input" value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="例：幸福房屋 中山加盟店" />
            </Field>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={wm.watermark} onChange={(e) => setWm({ ...wm, watermark: e.target.checked })} />
              刊登照片自動加浮水印
            </label>
            {wm.watermark && (
              <Field label="浮水印文字（空白 = 用店名）">
                <input className="input" value={wm.watermarkText} onChange={(e) => setWm({ ...wm, watermarkText: e.target.value })} placeholder={storeName || '例：幸福房屋 02-2345-6789'} maxLength={30} />
              </Field>
            )}
            <p className="text-xs text-gray-400 -mt-1">在物件頁按「一鍵刊登 → 下載全部照片」時，照片會印上浮水印（原圖不會被改動）。</p>
            <button onClick={saveStore} className="btn-primary text-sm">儲存</button>
          </div>
        )}
        <div className="card space-y-3">
          <h2 className="font-semibold text-gray-700">我的聯絡電話</h2>
          <p className="text-xs text-gray-400">顯示在你負責物件的分享頁上，客戶可以直接撥打。</p>
          <div className="flex gap-2">
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0912-345-678" />
            <button onClick={savePhone} className="btn-primary text-sm whitespace-nowrap">儲存</button>
          </div>
        </div>
        <div className="card space-y-3">
          <h2 className="font-semibold text-gray-700 flex items-center gap-2"><MessageCircle className="w-4 h-4 text-green-600" />LINE 通知</h2>
          <p className="text-xs text-gray-400">綁定後，帶看前 2 小時提醒、每天早上 9 點的「今天要追蹤的客戶」、委託到期（30/14/7/1 天前）、出價逾期都會傳到你的 LINE。每位業務各自綁定自己的 LINE。</p>
          {!line ? null : !line.enabled ? (
            <div className="text-sm text-orange-600 bg-orange-50 rounded-xl p-3">系統還沒設定 LINE 官方帳號，請店長聯絡系統管理員開通。</div>
          ) : line.bound ? (
            <div className="flex items-center justify-between">
              <span className="text-sm text-green-700">✅ 已綁定{line.boundAt ? `（${new Date(line.boundAt).toLocaleDateString('zh-TW')}）` : ''}</span>
              <button onClick={unbind} className="text-xs text-red-400">解除綁定</button>
            </div>
          ) : code ? (
            <div className="bg-warm rounded-xl p-3 text-sm space-y-2">
              <div>加入本系統的 LINE 官方帳號好友，傳送下面這組綁定碼（30 分鐘內有效）：</div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl font-bold tracking-widest text-brand">{code}</span>
                <button onClick={() => { navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="text-gray-400">
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <button onClick={() => api.get('/line/binding').then((r) => setLine(r.data))} className="text-xs text-brand">我傳好了，重新整理</button>
            </div>
          ) : (
            <button onClick={genCode} className="btn-primary text-sm">取得綁定碼</button>
          )}
        </div>
        {msg && <p className="text-sm text-green-600">{msg}</p>}
      </div>
    </Page>
  );
}
