// 修改紀錄（店長）：誰在什麼時候新增／修改／刪除了什麼
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Badge, Empty, SearchInput, useDebounced, useTeam } from '../components/ui';
import { fmtDate } from '../lib/labels';

export const ENTITY_ZH: Record<string, string> = {
  listing: '物件', owner: '屋主', client: '客戶', showing: '帶看', offer: '出價', deal: '成交',
  user: '帳號', prospect: '開發', document: '文件', store: '店家設定', mandate: '委託書簽署', repair: '維修', lease: '租約',
};
const ACTION: Record<string, { label: string; cls: string }> = {
  create: { label: '新增', cls: 'bg-green-50 text-green-700' },
  update: { label: '修改', cls: 'bg-blue-50 text-blue-700' },
  delete: { label: '刪除', cls: 'bg-red-50 text-red-600' },
  convert: { label: '轉物件', cls: 'bg-purple-50 text-purple-700' },
  sign: { label: '簽署', cls: 'bg-amber-50 text-amber-700' },
};

/** 連到該筆資料（刪除的就不連） */
function linkOf(r: any) {
  if (r.action === 'delete' || !r.entityId) return null;
  if (r.entity === 'listing') return `/listings/${r.entityId}`;
  if (r.entity === 'client') return `/clients/${r.entityId}`;
  return null;
}

function fmtVal(v: unknown) {
  if (v === null || v === undefined || v === '') return '（空）';
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (Array.isArray(v)) return v.join('、') || '（空）';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return fmtDate(s, !s.includes('T00:00:00') && !s.endsWith('T16:00:00.000Z'));
  return s.length > 60 ? s.slice(0, 60) + '…' : s;
}

export function AuditList({ entity, entityId, compact }: { entity?: string; entityId?: string; compact?: boolean }) {
  const team = useTeam();
  const [f, setF] = useState({ entity: entity ?? '', action: '', userId: '', from: '', to: '', q: '' });
  const q = useDebounced(f.q, 400);
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify([f.entity, f.action, f.userId, f.from, f.to, q]);
  const last = useRef(key);

  useEffect(() => {
    if (last.current !== key) {
      last.current = key;
      if (page !== 1) { setPage(1); return; }
    }
    const p = new URLSearchParams({ page: String(page), size: compact ? '20' : '50' });
    Object.entries({ ...f, q }).forEach(([k, v]) => v && p.set(k, v));
    if (entityId) p.set('entityId', entityId);
    setLoading(true);
    api.get(`/audit?${p}`).then((r) => {
      setTotal(r.data.total);
      setRows((x) => (page > 1 ? [...x, ...r.data.items] : r.data.items));
    }).finally(() => setLoading(false));
  }, [key, page, entityId]);

  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <>
      {!compact && (
        <div className="flex gap-2 mb-3 flex-wrap">
          <div className="flex-1 min-w-[200px]"><SearchInput value={f.q} onChange={(v) => set('q', v)} placeholder="搜尋物件編號、客戶姓名…" /></div>
          <select className="input w-auto" value={f.entity} onChange={(e) => set('entity', e.target.value)}>
            <option value="">全部項目</option>{Object.entries(ENTITY_ZH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="input w-auto" value={f.action} onChange={(e) => set('action', e.target.value)}>
            <option value="">全部動作</option>{Object.entries(ACTION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select className="input w-auto" value={f.userId} onChange={(e) => set('userId', e.target.value)}>
            <option value="">全部人員</option>{team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <input type="date" className="input w-auto" value={f.from} onChange={(e) => set('from', e.target.value)} title="從" />
          <input type="date" className="input w-auto" value={f.to} onChange={(e) => set('to', e.target.value)} title="到" />
        </div>
      )}
      {loading && !rows.length ? <div className="text-sm text-gray-400 py-8 text-center">載入中...</div> : rows.length === 0 ? <Empty>沒有修改紀錄</Empty> : (
        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
          {rows.map((r) => {
            const a = ACTION[r.action] ?? { label: r.action, cls: 'bg-gray-100 text-gray-600' };
            const to = linkOf(r);
            const changes = Object.entries((r.changes ?? {}) as Record<string, [unknown, unknown]>);
            return (
              <div key={r.id} className="p-3 text-sm">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge cls={a.cls}>{a.label}</Badge>
                  <span className="text-gray-500">{ENTITY_ZH[r.entity] ?? r.entity}</span>
                  {to ? <Link to={to} className="font-medium text-brand hover:underline">{r.label}</Link> : <span className="font-medium text-gray-800">{r.label}</span>}
                  <span className="ml-auto text-xs text-gray-400">{r.userName ?? '系統'}・{fmtDate(r.createdAt, true)}</span>
                </div>
                {changes.length > 0 && (
                  <ul className="mt-1.5 text-xs text-gray-600 space-y-0.5">
                    {changes.map(([k, v]) => (
                      <li key={k}><span className="text-gray-400">{k}：</span>
                        {r.action === 'create' || v?.[0] === null && r.action !== 'update' ? fmtVal(v?.[1]) : r.action === 'delete' ? fmtVal(v?.[0]) : <><span className="line-through text-gray-400">{fmtVal(v?.[0])}</span> → <span className="text-gray-800">{fmtVal(v?.[1])}</span></>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      {rows.length < total && (
        <button onClick={() => setPage((n) => n + 1)} disabled={loading} className="btn-secondary w-full mt-3 text-sm">{loading ? '載入中…' : `載入更多（還有 ${total - rows.length} 筆）`}</button>
      )}
    </>
  );
}

export default function Audit() {
  return (
    <Page title="修改紀錄" sub="誰在什麼時候新增、修改、刪除了哪些資料（只有店長看得到）">
      <AuditList />
    </Page>
  );
}
