import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Home, Handshake, BadgeDollarSign, Eye, Phone, AlarmClock, FileWarning, ClipboardCheck } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Badge } from '../components/ui';
import DashboardCharts from '../components/DashboardCharts';
import TrendChart from '../components/TrendChart';
import { GRADE_CLS, daysUntil, fmtDate, money } from '../lib/labels';
import { useAuth } from '../context/AuthContext';

export default function Dashboard() {
  const { user } = useAuth();
  const [d, setD] = useState<any>(null);
  const [onboard, setOnboard] = useState<any[]>([]);
  useEffect(() => {
    api.get('/dashboard').then((r) => setD(r.data)).catch(() => {});
    api.get('/sop/onboarding').then((r) => setOnboard(r.data)).catch(() => {});
  }, []);
  if (!d) return <div className="p-10 text-center text-sm text-gray-400">載入中...</div>;

  const hour = new Date().getHours();
  const kpis = [
    { label: '銷售中（售）', value: d.listings.saleOpen, icon: Building2, to: '/listings' },
    { label: '銷售中（租）', value: d.listings.rentOpen, icon: Home, to: '/listings' },
    { label: '議價中', value: d.listings.negotiating, icon: Handshake, to: '/offers' },
    { label: '本月成交', value: d.month.deals, icon: BadgeDollarSign, to: '/deals' },
  ];

  return (
    <Page title={`${hour < 12 ? '早安' : hour < 18 ? '午安' : '晚安'}，${user?.name}`} sub={new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}>
      <OnboardBanner rows={onboard} admin={user?.role !== 'STAFF'} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className="bg-white rounded-2xl border border-gray-100 p-4 hover:shadow-sm">
            <k.icon className="w-5 h-5 text-brand mb-2" />
            <div className="text-2xl font-bold text-gray-800">{k.value}</div>
            <div className="text-xs text-gray-400">{k.label}</div>
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 mt-3">
        <div className="bg-brand text-white rounded-2xl p-4">
          <div className="text-xs text-white/70">本月全店服務費</div>
          <div className="text-2xl font-bold">{money(d.month.fee)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <div className="text-xs text-gray-400">我的本月業績</div>
          <div className="text-2xl font-bold text-brand">{money(d.month.myFee)}</div>
        </div>
      </div>

      <div className="mt-3"><TrendChart mode="self" /></div>
      {d.charts && <DashboardCharts c={d.charts} />}

      <div className="grid lg:grid-cols-2 gap-4 mt-4">
        <Card title="今日帶看" icon={Eye} count={d.todayShowings.length} link="/showings">
          {d.todayShowings.map((s: any) => (
            <div key={s.id} className="py-2 flex items-center gap-3">
              <div className="text-sm font-bold text-brand w-12">{new Date(s.scheduledAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}</div>
              <div className="flex-1 min-w-0">
                <Link to={`/listings/${s.listing.id}`} className="text-sm text-gray-800 truncate block hover:text-brand">{s.listing.code} {s.listing.title}</Link>
                <div className="text-xs text-gray-400 truncate">{s.client.name} {s.client.phone}・{s.agent?.name}</div>
              </div>
            </div>
          ))}
        </Card>
        <Card title="今天要追蹤的客戶" icon={AlarmClock} count={d.dueClients.length} link="/clients?due=1">
          {d.dueClients.map((c: any) => {
            const late = (daysUntil(c.nextFollowUpAt) ?? 0) < 0;
            return (
              <div key={c.id} className="py-2 flex items-center gap-2">
                <Badge cls={GRADE_CLS[c.grade]}>{c.grade}</Badge>
                <Link to={`/clients/${c.id}`} className="flex-1 text-sm text-gray-800 hover:text-brand">{c.name}{late && <span className="text-xs text-red-500 ml-1">過期</span>}</Link>
                <a href={`tel:${c.phone}`} className="text-xs text-brand flex items-center gap-0.5"><Phone className="w-3 h-3" />{c.phone}</a>
              </div>
            );
          })}
        </Card>
        <Card title="30 天內委託到期" icon={FileWarning} count={d.expiring.length} link="/listings">
          {d.expiring.map((l: any) => {
            const left = daysUntil(l.mandateEnd) ?? 0;
            return (
              <div key={l.id} className="py-2 flex items-center gap-2">
                <Link to={`/listings/${l.id}`} className="flex-1 text-sm text-gray-800 truncate hover:text-brand">{l.code} {l.title}</Link>
                <span className="text-xs text-gray-400">{l.agent?.name}</span>
                <span className={`text-xs font-medium ${left <= 7 ? 'text-red-500' : 'text-orange-500'}`}>剩 {left} 天</span>
              </div>
            );
          })}
        </Card>
        <Card title="議價中" icon={Handshake} count={d.pendingOffers.length} link="/offers">
          {d.pendingOffers.map((o: any) => (
            <div key={o.id} className="py-2 flex items-center gap-2">
              <Link to={`/listings/${o.listing.id}`} className="flex-1 text-sm text-gray-800 truncate hover:text-brand">{o.listing.code} {o.listing.title}</Link>
              <span className="text-xs text-gray-500">{o.client.name} 出 {Number(o.price).toLocaleString()}</span>
              {o.validUntil && <span className="text-xs text-gray-400">至 {fmtDate(o.validUntil)}</span>}
            </div>
          ))}
        </Card>
      </div>
      {d.listings.developing > 0 && <p className="text-xs text-gray-400 mt-4">另有 {d.listings.developing} 筆開發中物件（尚未簽委託）。</p>}
    </Page>
  );
}

function Card({ title, icon: Icon, count, link, children }: { title: string; icon: React.FC<{ className?: string }>; count: number; link: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center gap-2 mb-1">
        <Icon className="w-4 h-4 text-brand" />
        <span className="font-semibold text-gray-700 text-sm">{title}</span>
        <span className="text-xs bg-warm text-gray-500 px-1.5 rounded-full">{count}</span>
        <Link to={link} className="ml-auto text-xs text-brand">全部 →</Link>
      </div>
      {count === 0 ? <div className="text-xs text-gray-400 py-4 text-center">目前沒有</div> : <div className="divide-y divide-gray-50">{children}</div>}
    </div>
  );
}

/** 新人報到還沒完成（建立 60 天內的帳號）→ 總覽上方提示 */
function OnboardBanner({ rows, admin }: { rows: any[]; admin: boolean }) {
  const recent = rows.filter((r) => r.active && r.progress.done < r.progress.total && Date.now() - new Date(r.createdAt).getTime() < 60 * 86400000);
  if (!recent.length) return null;
  const text = admin
    ? `新人報到清單未完成：${recent.map((r) => `${r.name} ${r.progress.done}/${r.progress.total}`).join('、')}`
    : `你的新人報到清單完成 ${recent[0].progress.done}/${recent[0].progress.total} 項，完成一項就勾一項`;
  return (
    <Link to="/sop" className="mb-3 flex items-center gap-2 bg-white border border-brand/20 rounded-xl px-3 py-2 text-sm text-brand hover:bg-brand/5">
      <ClipboardCheck className="w-4 h-4 flex-shrink-0" /><span className="flex-1">{text}</span><span className="text-xs">前往 →</span>
    </Link>
  );
}
