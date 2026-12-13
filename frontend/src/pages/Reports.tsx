import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { Page } from '../components/Layout';
import { ExportButton } from '../components/ui';
import { exportXlsx } from '../lib/download';
import TrendChart from '../components/TrendChart';
import { DEAL_STAGES, fmtDate, money, priceText, toDateInput } from '../lib/labels';

function monthRange(offset: number) {
  const d = new Date();
  const from = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  const to = new Date(d.getFullYear(), d.getMonth() + offset + 1, 1);
  return { from: toDateInput(from), to: toDateInput(to) };
}

export default function Reports() {
  const [range, setRange] = useState(monthRange(0));
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.get(`/reports/performance?from=${new Date(`${range.from}T00:00:00`).toISOString()}&to=${new Date(`${range.to}T00:00:00`).toISOString()}`)
      .then((r) => setData(r.data)).catch(() => {});
  }, [range]);

  const presets: [string, () => { from: string; to: string }][] = [
    ['本月', () => monthRange(0)],
    ['上月', () => monthRange(-1)],
    ['今年', () => { const y = new Date().getFullYear(); return { from: `${y}-01-01`, to: `${y + 1}-01-01` }; }],
  ];
  const max = Math.max(1, ...(data?.agents ?? []).map((a: any) => a.fee));

  return (
    <Page title="業績報表" sub="行動量（開發、帶看、追蹤、出價）與成交業績，依業績分配計算"
      actions={<ExportButton onExport={() => exportXlsx('/reports/performance.xlsx', { from: new Date(`${range.from}T00:00:00`).toISOString(), to: new Date(`${range.to}T00:00:00`).toISOString() }, '業績報表')} />}>
      <div className="flex gap-2 mb-4 flex-wrap items-center">
        {presets.map(([l, fn]) => <button key={l} onClick={() => setRange(fn())} className="text-sm px-3 py-1.5 rounded-lg bg-white border border-gray-100 text-gray-600 hover:border-brand">{l}</button>)}
        <input type="date" className="input w-auto" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        <span className="text-gray-400">～</span>
        <input type="date" className="input w-auto" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        <span className="text-xs text-gray-400">（不含結束日）</span>
      </div>
      {!data ? <div className="text-sm text-gray-400">載入中...</div> : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="bg-brand text-white rounded-2xl p-4"><div className="text-xs text-white/70">全店服務費</div><div className="text-2xl font-bold">{money(data.totals.fee)}</div></div>
            <div className="bg-white rounded-2xl border border-gray-100 p-4"><div className="text-xs text-gray-400">成交件數</div><div className="text-2xl font-bold text-gray-800">{data.totals.deals}</div></div>
          </div>
          <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr><th className="p-3 text-left">業務</th><th className="p-3">新開發</th><th className="p-3">帶看</th><th className="p-3">追蹤</th><th className="p-3">出價</th><th className="p-3">成交</th><th className="p-3 text-right">業績</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {data.agents.map((a: any) => (
                  <tr key={a.id} className={a.active ? '' : 'opacity-50'}>
                    <td className="p-3">
                      <div className="font-medium text-gray-800">{a.name}{a.role === 'ADMIN' ? '（店長）' : ''}</div>
                      <div className="h-1.5 bg-gray-100 rounded-full mt-1 w-32"><div className="h-full bg-brand rounded-full" style={{ width: `${(a.fee / max) * 100}%` }} /></div>
                    </td>
                    <td className="p-3 text-center">{a.newListings}</td>
                    <td className="p-3 text-center">{a.showings}</td>
                    <td className="p-3 text-center">{a.followUps}</td>
                    <td className="p-3 text-center">{a.offers}</td>
                    <td className="p-3 text-center">{a.deals}</td>
                    <td className="p-3 text-right font-semibold text-brand">{money(a.fee)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-6"><TrendChart mode="team" /></div>
          <h2 className="font-semibold text-gray-700 mt-6 mb-2">成交明細</h2>
          {data.deals.length === 0 ? <div className="text-sm text-gray-400">這段期間沒有成交</div> : (
            <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50 text-sm">
              {data.deals.map((d: any) => (
                <div key={d.id} className="p-3 flex flex-wrap gap-x-4 gap-y-1">
                  <span className="text-gray-400">{fmtDate(d.signedAt)}</span>
                  <Link to="/deals" className="font-medium text-gray-800">{d.code} {d.title}</Link>
                  <span>{priceText(d.dealType, d.price)}</span>
                  <span className="text-gray-500">{d.client ?? ''}</span>
                  <span className="text-xs text-gray-400">{DEAL_STAGES.find((s) => s.key === d.stage)?.label}</span>
                  <span className="ml-auto font-semibold text-brand">{money(d.fee)}</span>
                  <span className="w-full text-xs text-gray-400">{d.splits}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
