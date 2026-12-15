import { useEffect, useState } from 'react';
import { Copy, Check, MessageCircle, MessageSquareText, Bot } from 'lucide-react';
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
  const [oa, setOa] = useState({ lineAutoReply: '', lineEnabled: false, webhookUrl: '' });
  const [sms, setSms] = useState({ smsEnabled: false, smsShowingConfirm: false, smsShowingRemind: false, smsRentRemind: false });
  const [smsLogs, setSmsLogs] = useState<any[] | null>(null);

  useEffect(() => {
    api.get('/settings/store').then((r) => {
      setStoreName(r.data?.storeName ?? '');
      setWm({ watermark: r.data?.watermark ?? true, watermarkText: r.data?.watermarkText ?? '' });
      setOa({ lineAutoReply: r.data?.lineAutoReply ?? '', lineEnabled: !!r.data?.lineEnabled, webhookUrl: r.data?.webhookUrl ?? '' });
      setSms({ smsEnabled: !!r.data?.smsEnabled, smsShowingConfirm: !!r.data?.smsShowingConfirm, smsShowingRemind: !!r.data?.smsShowingRemind, smsRentRemind: !!r.data?.smsRentRemind });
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
  async function saveOa() {
    await api.put('/settings/store', { lineAutoReply: oa.lineAutoReply });
    flash('已儲存 LINE 自動回覆');
  }
  async function saveSms(next: typeof sms) {
    setSms(next);
    await api.put('/settings/store', { smsShowingConfirm: next.smsShowingConfirm, smsShowingRemind: next.smsShowingRemind, smsRentRemind: next.smsRentRemind });
    flash('已儲存簡訊設定');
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
        {isAdmin(user) && (
          <div className="card space-y-3">
            <h2 className="font-semibold text-gray-700 flex items-center gap-2"><Bot className="w-4 h-4 text-green-600" />公司 LINE 官方帳號・自動回覆</h2>
            <p className="text-xs text-gray-400">
              客人加好友或傳訊息時自動回覆（同一位客人一天回一次）；客人傳物件編號（例如 S0001）會直接收到物件資料與照片連結。
              客人的訊息也會轉傳到店長的 LINE，請到 LINE 官方帳號後台回覆。
            </p>
            {!oa.lineEnabled && <div className="text-xs text-orange-600 bg-orange-50 rounded-xl p-2">系統還沒設定 LINE 官方帳號，設定後才會生效。</div>}
            <Field label="自動回覆內容（空白 = 系統預設）">
              <textarea className="input min-h-[100px]" value={oa.lineAutoReply} onChange={(e) => setOa({ ...oa, lineAutoReply: e.target.value })} maxLength={1000}
                placeholder={`您好，感謝您聯繫${storeName || '我們'}！專人會盡快回覆您。想看物件可以直接傳物件編號（例如 S0001）。`} />
            </Field>
            {oa.webhookUrl && <p className="text-[11px] text-gray-400 break-all">Webhook 網址（LINE Developers 後台要填這個、並開啟 Use webhook）：{oa.webhookUrl}</p>}
            <button onClick={saveOa} className="btn-primary text-sm">儲存</button>
          </div>
        )}
        {isAdmin(user) && (
          <div className="card space-y-3">
            <h2 className="font-semibold text-gray-700 flex items-center gap-2"><MessageSquareText className="w-4 h-4 text-brand" />簡訊自動發送</h2>
            {!sms.smsEnabled && <div className="text-xs text-orange-600 bg-orange-50 rounded-xl p-2">系統還沒設定簡訊帳號（三竹簡訊），開啟後也不會真的發出。請聯絡系統管理員設定。</div>}
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" checked={sms.smsShowingConfirm} onChange={(e) => saveSms({ ...sms, smsShowingConfirm: e.target.checked })} />
              <span>預約帶看後，自動傳確認簡訊給客戶<span className="block text-xs text-gray-400">內容：看屋時間、案名、區域、負責業務電話（不含完整門牌）</span></span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" checked={sms.smsShowingRemind} onChange={(e) => saveSms({ ...sms, smsShowingRemind: e.target.checked })} />
              <span>帶看前一天晚上 6 點，自動傳提醒簡訊給客戶</span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" checked={sms.smsRentRemind} onChange={(e) => saveSms({ ...sms, smsRentRemind: e.target.checked })} />
              <span>房租過繳租日 1 天還沒登記收款，自動傳簡訊提醒房客<span className="block text-xs text-gray-400">每份租約每月最多一則；內容：月份、金額、繳款日，已繳請忽略</span></span>
            </label>
            <p className="text-xs text-gray-400">業務也可以在客戶頁、屋主卡片按「簡訊」手動發送。只能發給 09 開頭的手機。</p>
            <button onClick={() => api.get('/sms/logs').then((r) => setSmsLogs(r.data))} className="text-xs text-brand">看最近的簡訊紀錄</button>
            {smsLogs && (smsLogs.length === 0 ? <p className="text-xs text-gray-400">還沒有簡訊紀錄</p> : (
              <div className="divide-y divide-gray-50 text-xs max-h-64 overflow-y-auto">
                {smsLogs.map((s) => (
                  <div key={s.id} className="py-1.5">
                    <div className="flex justify-between text-gray-400">
                      <span>{new Date(s.createdAt).toLocaleString('zh-TW', { hour12: false })}・{s.phone}・{{ MANUAL: '手動', SHOWING_CONFIRM: '帶看確認', SHOWING_REMIND: '帶看提醒' }[s.kind as string] ?? s.kind}</span>
                      <span className={s.status === 'SENT' ? 'text-green-600' : 'text-red-500'}>{{ SENT: '已送出', FAILED: '失敗', DISABLED: '未設定帳號' }[s.status as string] ?? s.status}</span>
                    </div>
                    <div className="text-gray-600 truncate" title={s.body}>{s.body}</div>
                    {s.error && s.status === 'FAILED' && <div className="text-red-400">{s.error}</div>}
                  </div>
                ))}
              </div>
            ))}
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
