import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LISTING_STATUS, PROPERTY_TYPES } from '../lib/labels';

/** 圖表配色：品牌藍為主，輔以易區分的色相 */
const C = { brand: '#1f4e79', light: '#7fa3c7', amber: '#e0a030', green: '#3a9d7a', red: '#c8553d', gray: '#a0aab4' };
const STATUS_COLOR: Record<string, string> = { DEVELOPING: C.gray, ACTIVE: C.green, NEGOTIATING: C.amber, CLOSED: C.brand, WITHDRAWN: '#d5dae0', EXPIRED: C.red };
const GRADE_COLOR: Record<string, string> = { A: C.red, B: C.amber, C: C.gray };

const wan = (v: number) => (v >= 10000 ? `${Math.round(v / 10000).toLocaleString()} 萬` : v.toLocaleString());
const tip = { contentStyle: { borderRadius: 12, border: '1px solid #eef0f2', fontSize: 12 }, cursor: { fill: 'rgba(31,78,121,0.06)' } };
const axis = { tick: { fontSize: 11, fill: '#9aa3ad' }, axisLine: false, tickLine: false };

export interface Charts {
  listingStatus: { key: string; value: number }[];
  propertyTypes: { key: string; sale: number; rent: number }[];
  monthly: { month: string; deals: number; fee: number; newListings: number; showings: number; offers: number }[];
  clientGrades: { key: string; value: number }[];
  agentFees: { name: string; fee: number }[];
}

function Box({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="font-semibold text-gray-700 text-sm">{title}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
      <div className="mt-2">{children}</div>
    </div>
  );
}

function EmptyChart({ text }: { text: string }) {
  return <div className="h-[180px] flex items-center justify-center text-xs text-gray-400">{text}</div>;
}

function Donut({ data, colors, labels, empty }: { data: { key: string; value: number }[]; colors: Record<string, string>; labels: (k: string) => string; empty: string }) {
  const total = data.reduce((t, d) => t + d.value, 0);
  if (total === 0) return <EmptyChart text={empty} />;
  const rows = data.filter((d) => d.value > 0).map((d) => ({ name: labels(d.key), value: d.value, color: colors[d.key] ?? C.gray }));
  return (
    <div className="flex items-center gap-3">
      <div className="relative w-[150px] h-[150px] flex-shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="value" innerRadius={48} outerRadius={70} paddingAngle={2} stroke="none">
              {rows.map((r) => <Cell key={r.name} fill={r.color} />)}
            </Pie>
            <Tooltip {...tip} formatter={(v: number) => [`${v}（${Math.round((v / total) * 100)}%）`, '']} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="text-xl font-bold text-gray-800">{total}</div>
          <div className="text-[10px] text-gray-400">合計</div>
        </div>
      </div>
      <div className="flex-1 space-y-1">
        {rows.map((r) => (
          <div key={r.name} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: r.color }} />
            <span className="text-gray-600 flex-1">{r.name}</span>
            <span className="text-gray-800 font-medium">{r.value}</span>
            <span className="text-gray-400 w-9 text-right">{Math.round((r.value / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DashboardCharts({ c }: { c: Charts }) {
  const types = c.propertyTypes.map((t) => ({ ...t, name: PROPERTY_TYPES[t.key] ?? t.key }));
  const agents = c.agentFees.filter((a) => a.fee > 0);
  return (
    <div className="grid lg:grid-cols-2 gap-4 mt-4">
      <Box title="近 6 個月業績" sub="長條：全店服務費；折線：成交件數">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={c.monthly} margin={{ top: 5, right: 0, left: -10, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f3f5" />
            <XAxis dataKey="month" {...axis} />
            <YAxis yAxisId="fee" {...axis} tickFormatter={wan} width={60} />
            <YAxis yAxisId="n" orientation="right" {...axis} allowDecimals={false} width={30} />
            <Tooltip {...tip} formatter={(v: number, n: string) => (n === '服務費' ? [`NT$${v.toLocaleString()}`, n] : [`${v} 件`, n])} />
            <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
            <Bar yAxisId="fee" dataKey="fee" name="服務費" fill={C.brand} radius={[6, 6, 0, 0]} maxBarSize={36} />
            <Line yAxisId="n" dataKey="deals" name="成交件數" stroke={C.amber} strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </Box>

      <Box title="近 6 個月行動量" sub="新開發物件、完成帶看、出價、成交">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={c.monthly} margin={{ top: 5, right: 0, left: -20, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f3f5" />
            <XAxis dataKey="month" {...axis} />
            <YAxis {...axis} allowDecimals={false} />
            <Tooltip {...tip} />
            <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="newListings" name="新開發" fill={C.light} radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Bar dataKey="showings" name="帶看" fill={C.green} radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Bar dataKey="offers" name="出價" fill={C.amber} radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Bar dataKey="deals" name="成交" fill={C.brand} radius={[4, 4, 0, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </Box>

      <Box title="物件狀態分布" sub="全部物件">
        <Donut data={c.listingStatus} colors={STATUS_COLOR} labels={(k) => LISTING_STATUS[k]?.label ?? k} empty="還沒有物件" />
      </Box>

      <Box title="客戶等級分布" sub="追蹤中的客戶（A 積極、B 觀望、C 冷淡）">
        <Donut data={c.clientGrades} colors={GRADE_COLOR} labels={(k) => `${k} 級`} empty="還沒有客戶" />
      </Box>

      <Box title="銷售中物件類型" sub="委託中＋議價中，依出售／出租">
        {types.length === 0 ? <EmptyChart text="目前沒有銷售中物件" /> : (
          <ResponsiveContainer width="100%" height={Math.max(160, types.length * 34 + 40)}>
            <BarChart data={types} layout="vertical" margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke="#f1f3f5" />
              <XAxis type="number" {...axis} allowDecimals={false} />
              <YAxis type="category" dataKey="name" {...axis} width={72} />
              <Tooltip {...tip} />
              <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="sale" name="出售" stackId="a" fill={C.brand} maxBarSize={18} />
              <Bar dataKey="rent" name="出租" stackId="a" fill={C.light} radius={[0, 6, 6, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Box>

      <Box title="本月業務業績排行" sub="依業績分配後的服務費">
        {agents.length === 0 ? <EmptyChart text="本月還沒有成交" /> : (
          <ResponsiveContainer width="100%" height={Math.max(160, agents.length * 34 + 20)}>
            <BarChart data={agents} layout="vertical" margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke="#f1f3f5" />
              <XAxis type="number" {...axis} tickFormatter={wan} />
              <YAxis type="category" dataKey="name" {...axis} width={72} />
              <Tooltip {...tip} formatter={(v: number) => [`NT$${v.toLocaleString()}`, '業績']} />
              <Bar dataKey="fee" name="業績" fill={C.brand} radius={[0, 6, 6, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Box>
    </div>
  );
}
