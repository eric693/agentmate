import { useState } from 'react';
import { CheckSquare, Square, ClipboardCheck } from 'lucide-react';
import api from '../api/client';
import { Modal } from './ui';
import { DEAL_SOP, SHOWING_SOP, SopSection, SopState, sopProgress, sopSections } from '../lib/sop';
import { fmtDate } from '../lib/labels';

const DAY = 86400000;

/** 簽約日 + N 天的期限 */
export function dueOf(signedAt: string, days: number) {
  const d = new Date(signedAt);
  d.setHours(0, 0, 0, 0);
  return new Date(d.getTime() + days * DAY);
}
function daysLeft(due: Date) {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - t.getTime()) / DAY);
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${pct === 100 ? 'bg-green-500' : 'bg-brand'}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500 w-12 text-right">{done}/{total}</span>
    </div>
  );
}

/** 一張 SOP 檢核表：勾選即存，文字欄離開欄位時存 */
export function SopChecklist({ defs, state, dealType, signedAt, readOnly, onChange }: {
  defs: SopSection[]; state: SopState | null | undefined; dealType?: string | null; signedAt?: string;
  readOnly?: boolean; onChange?: (body: Record<string, unknown>) => Promise<void>;
}) {
  const c = state?.c ?? {};
  const t = state?.t ?? {};
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});

  async function run(key: string, body: Record<string, unknown>) {
    if (readOnly || !onChange) return;
    setBusy(key);
    try {
      await onChange(body);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      {sopSections(defs, dealType).map((s) => (
        <div key={s.id}>
          <div className="text-sm font-semibold text-gray-700 mb-1">{s.title}{s.who && <span className="ml-2 text-xs font-normal text-gray-400">{s.who}</span>}</div>
          <div className="space-y-1">
            {s.items.map((i) => {
              if (i.text) {
                const v = draft[i.key] ?? t[i.key] ?? '';
                return (
                  <label key={i.key} className="block">
                    <span className="text-xs text-gray-500">{i.label}</span>
                    <textarea
                      className="input min-h-[60px] text-sm" value={v} disabled={readOnly} placeholder={readOnly ? '' : '填寫後離開欄位就會儲存'}
                      onChange={(e) => setDraft({ ...draft, [i.key]: e.target.value })}
                      onBlur={() => { if (draft[i.key] !== undefined && draft[i.key] !== (t[i.key] ?? '')) run(i.key, { key: i.key, text: draft[i.key] }); }}
                    />
                  </label>
                );
              }
              const done = c[i.key];
              const due = i.dueDays && signedAt ? dueOf(signedAt, i.dueDays) : null;
              const left = due ? daysLeft(due) : null;
              return (
                <button
                  key={i.key} type="button" disabled={readOnly || busy === i.key}
                  onClick={() => run(i.key, { key: i.key, done: !done })}
                  className={`w-full flex items-start gap-2 text-left px-2 py-1.5 rounded-lg ${readOnly ? 'cursor-default' : 'hover:bg-gray-50'} ${busy === i.key ? 'opacity-50' : ''}`}
                >
                  {done ? <CheckSquare className="w-4 h-4 mt-0.5 text-green-600 flex-shrink-0" /> : <Square className="w-4 h-4 mt-0.5 text-gray-300 flex-shrink-0" />}
                  <span className="flex-1 min-w-0">
                    <span className={`text-sm ${done ? 'text-gray-400 line-through' : 'text-gray-700'}`}>{i.label}</span>
                    {i.hint && <span className="block text-xs text-gray-400">{i.hint}</span>}
                    {due && !done && (
                      <span className={`block text-xs ${left! < 0 ? 'text-red-600 font-semibold' : left! <= 3 ? 'text-red-500' : left! <= 7 ? 'text-amber-600' : 'text-gray-500'}`}>
                        期限 {fmtDate(due.toISOString())}（{left! < 0 ? `已逾期 ${-left!} 天` : left === 0 ? '今天' : `剩 ${left} 天`}）
                      </span>
                    )}
                    {done && <span className="block text-xs text-gray-400">{done.by ? `${done.by}・` : ''}{new Date(done.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 列表上的「SOP 3/12」按鈕 */
export function SopButton({ defs, state, dealType, onClick }: { defs: SopSection[]; state: unknown; dealType?: string | null; onClick: () => void }) {
  const p = sopProgress(defs, state, dealType);
  const full = p.done === p.total;
  return (
    <button onClick={onClick} className={`text-xs flex items-center gap-0.5 ${full ? 'text-green-600' : 'text-gray-500 hover:text-brand'}`}>
      <ClipboardCheck className="w-3 h-3" />SOP {p.done}/{p.total}
    </button>
  );
}

/** 申報期限提醒（成交卡片上） */
export function filingAlerts(deal: { dealType: string; signedAt: string; stage: string; sop?: SopState | null }) {
  if (deal.stage === 'CANCELLED') return [];
  const c = deal.sop?.c ?? {};
  return sopSections(DEAL_SOP, deal.dealType).flatMap((s) => s.items)
    .filter((i) => i.dueDays && !c[i.key])
    .map((i) => ({ label: i.label, left: daysLeft(dueOf(deal.signedAt, i.dueDays!)) }))
    .filter((x) => x.left <= 7);
}

function useSopModal(url: string, initial: SopState | null | undefined) {
  const [state, setState] = useState<SopState | null | undefined>(initial);
  const [err, setErr] = useState('');
  async function onChange(body: Record<string, unknown>) {
    setErr('');
    try {
      const r = await api.put(url, body);
      setState(r.data.sop ?? r.data.onboarding);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    }
  }
  return { state, err, onChange };
}

export function ShowingSopModal({ showing, onClose }: { showing: any; onClose: () => void }) {
  const { state, err, onChange } = useSopModal(`/showings/${showing.id}/sop`, showing.sop);
  const p = sopProgress(SHOWING_SOP, state);
  return (
    <Modal title="帶看 SOP 檢核" onClose={onClose}>
      <div className="text-sm text-gray-600 mb-1">{showing.listing.code} {showing.listing.title}・{showing.client.name}</div>
      <div className="mb-4"><ProgressBar {...p} /></div>
      <SopChecklist defs={SHOWING_SOP} state={state} onChange={onChange} />
      {err && <p className="text-sm text-red-500 mt-3">{err}</p>}
      <p className="text-xs text-gray-400 mt-4">勾選會立即儲存。「沒有簽約時」的理由也可以在「洽談」記一筆，客戶頁會同步看到。</p>
    </Modal>
  );
}

export function DealSopModal({ deal, onClose }: { deal: any; onClose: () => void }) {
  const { state, err, onChange } = useSopModal(`/deals/${deal.id}/sop`, deal.sop);
  const p = sopProgress(DEAL_SOP, state, deal.dealType);
  return (
    <Modal title={deal.dealType === 'SALE' ? '簽約交屋 SOP 檢核' : '簽約點交 SOP 檢核'} onClose={onClose}>
      <div className="text-sm text-gray-600 mb-1">{deal.listing.code} {deal.listing.title}・{deal.client?.name ?? '—'}・{fmtDate(deal.signedAt)} 簽約</div>
      <div className="mb-4"><ProgressBar {...p} /></div>
      <SopChecklist defs={DEAL_SOP} state={state} dealType={deal.dealType} signedAt={deal.signedAt} onChange={onChange} />
      {err && <p className="text-sm text-red-500 mt-3">{err}</p>}
      <p className="text-xs text-gray-400 mt-4">15／30 日申報沒勾完，系統會在右下角通知，並在剩 3 天、當天、逾期 1 天各 LINE 提醒一次。</p>
    </Modal>
  );
}
