// 業績趨勢線型圖：個人（業績＋行動量）或全部業務比較
import { useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

type Agent = { id: string; name: string; role: string; active: boolean; fee: number[]; deals: number[]; showings: number[]; newListings: number[]; followUps: number[] };
type Trend = { months: string[]; agents: Agent[] };

const COLORS = ['#1f4e79', '#3a9d7a', '#e0a030', '#c8553d', '#7a5ea8', '#2a9bb8', '#a0aab4', '#d97a9c'];
const ACTIONS: [keyof Agent, string, string][] = [['deals', '成交', '#c8553d'], ['showings', '帶看', '#3a9d7a'], ['newListings', '新開發', '#e0a030'], ['followUps', '追蹤', '#a0aab4']];
const wan = (v: number) => (v >= 10000 ? `${(v / 10000).toLocaleString(undefined, { maximumFractionDigits: 1 })} 萬` : v.toLocaleString());
const tip = { contentStyle: { borderRadius: 12, border: '1px solid #eef0f2', fontSize: 12 } };
const axis = { tick: { fontSize: 11, fill: '#9aa3ad' }, axisLine: false, tickLine: false };

/** mode="self"：只看自己（總覽用，不需要報表權限）；mode="team"：可選業務或全部比較 */
export default function TrendChart({ mode }: { mode: 'self' | 'team' }) {
  const { user } = useAuth();
  const [data, setData] = useState<Trend | null>(null);
  const [months, setMonths] = useState(12);
  const [who, setWho] = useState<string>(user?.id ?? '');

  useEffect(() => {
    api.get(`${mode === 'self' ? '/me/trend' : '/reports/trend'}?months=${months}`).then((r) => setData(r.data)).catch(() => setData({ months: [], agents: [] }));
  }, [mode, months]);

  if (!data) return <div className="h-[260px] flex items-center justify-center text-xs text-gray-400">載入中...</div>;
  const compare = who === 'all';
  const agent = data.agents.find((a) => a.id === who) ?? data.agents[0];
  if (!agent) return null;

  const rows = data.months.map((m, i) => ({
    month: m,
    fee: agent.fee[i],
    ...Object.fromEntries(ACTIONS.map(([k]) => [k, (agent[k] as number[])[i]])),
    ...Object.fromEntries(data.agents.map((a) => [a.id, a.fee[i]])),
  }));
  const total = agent.fee.reduce((t, v) => t + v, 0);
  const best = Math.max(...agent.fee);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="font-semibold text-gray-700 text-sm flex-1">{mode === 'self' ? '我的業績趨勢' : '業績趨勢'}</div>
        {mode === 'team' && (
          <select className="input w-auto text-sm py-1" value={who} onChange={(e) => setWho(e.target.value)}>
            {data.agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.id === user?.id ? '（我）' : ''}{a.active ? '' : '（停用）'}</option>)}
            <option value="all">全部業務比較</option>
          </select>
        )}
        <select className="input w-auto text-sm py-1" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          <option value={6}>近 6 個月</option><option value={12}>近 12 個月</option><option value={24}>近 24 個月</option>
        </select>
      </div>
      {!compare && (
        <div className="text-xs text-gray-400 mt-1">
          期間業績 <b className="text-brand">NT${total.toLocaleString()}</b>・單月最高 NT${best.toLocaleString()}・成交 {agent.deals.reduce((t, v) => t + v, 0)} 件
        </div>
      )}
      <div className="h-[260px] mt-2">
        <ResponsiveContainer width="100%" height="100%">
          {compare ? (
            <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#f1f3f5" vertical={false} />
              <XAxis dataKey="month" {...axis} />
              <YAxis {...axis} tickFormatter={wan} width={56} />
              <Tooltip {...tip} formatter={(v: number, name) => [`NT$${v.toLocaleString()}`, name]} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {data.agents.map((a, i) => <Line key={a.id} type="monotone" dataKey={a.id} name={a.name} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 2 }} />)}
            </LineChart>
          ) : (
            <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#f1f3f5" vertical={false} />
              <XAxis dataKey="month" {...axis} />
              <YAxis yAxisId="fee" {...axis} tickFormatter={wan} width={56} />
              <YAxis yAxisId="cnt" orientation="right" {...axis} allowDecimals={false} width={28} />
              <Tooltip {...tip} formatter={(v: number, name) => (name === '業績' ? [`NT$${v.toLocaleString()}`, name] : [`${v}`, name])} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line yAxisId="fee" type="monotone" dataKey="fee" name="業績" stroke="#1f4e79" strokeWidth={3} dot={{ r: 3 }} />
              {ACTIONS.map(([k, label, color]) => <Line key={k} yAxisId="cnt" type="monotone" dataKey={k} name={label} stroke={color} strokeWidth={1.5} strokeDasharray={k === 'deals' ? undefined : '4 3'} dot={false} />)}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <p className="text-[11px] text-gray-400 mt-1">{compare ? '每條線是一位業務的每月業績（依業績分配）' : '粗線：每月業績（左軸，依業績分配）；細線：成交、帶看、新開發、追蹤次數（右軸）'}</p>
    </div>
  );
}
