import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  LayoutDashboard, Building2, UserRound, Users, CalendarDays, Handshake, BadgeDollarSign, BarChart3,
  Settings, ShieldCheck, LogOut, KeyRound, Menu, X, Eye, Footprints, LineChart,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InstallPrompt from './InstallPrompt';
import { can, isAdmin } from '../lib/permissions';

type Item = { to: string; label: string; icon: React.FC<{ className?: string }>; module?: string; exact?: boolean; admin?: boolean };

const NAV: Item[] = [
  { to: '/', label: '總覽', icon: LayoutDashboard, module: 'dashboard', exact: true },
  { to: '/calendar', label: '行事曆', icon: CalendarDays, module: 'dashboard' },
  { to: '/prospects', label: '開發', icon: Footprints, module: 'prospects' },
  { to: '/listings', label: '物件', icon: Building2, module: 'listings' },
  { to: '/owners', label: '屋主', icon: KeyRound, module: 'owners' },
  { to: '/clients', label: '客戶', icon: Users, module: 'clients' },
  { to: '/showings', label: '帶看', icon: Eye, module: 'showings' },
  { to: '/offers', label: '出價', icon: Handshake, module: 'offers' },
  { to: '/deals', label: '成交', icon: BadgeDollarSign, module: 'deals' },
  { to: '/realprice', label: '實價登錄', icon: LineChart, module: 'listings' },
  { to: '/reports', label: '業績報表', icon: BarChart3, module: 'reports' },
  { to: '/settings', label: '設定', icon: Settings, module: 'settings' },
  { to: '/accounts', label: '帳號權限', icon: ShieldCheck },
];

const MOBILE: string[] = ['/', '/listings', '/clients', '/showings'];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((i) => !i.module || can(user, i.module));

  function handleLogout() {
    logout();
    navigate('/login');
  }

  const sidebar = (
    <>
      <div className="px-4 py-4 border-b border-gray-100 flex items-center gap-2.5">
        <div className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center flex-shrink-0">
          <UserRound className="w-4 h-4 text-white" strokeWidth={2.5} />
        </div>
        <div className="min-w-0">
          <div className="font-bold text-gray-800 text-sm leading-tight">AgentMate</div>
          <div className="text-xs text-gray-400 truncate">{user?.storeName || '房仲管理系統'}</div>
        </div>
      </div>
      <div className="mx-3 mt-3 mb-1 bg-warm rounded-xl p-3 flex items-center gap-2">
        <div className="w-8 h-8 bg-brand rounded-full flex items-center justify-center flex-shrink-0">
          <span className="text-white text-sm font-bold">{user?.name?.charAt(0)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-gray-700 text-sm truncate">{user?.name}</div>
          <div className="text-xs text-gray-400">{isAdmin(user) ? '店長' : '業務'}</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
        {items.map((i) => (
          <NavLink
            key={i.to}
            to={i.to}
            end={i.exact}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${isActive ? 'bg-brand text-white' : 'text-gray-600 hover:bg-gray-50'}`
            }
          >
            <i.icon className="w-4 h-4" />
            {i.label}
          </NavLink>
        ))}
      </nav>
      <button onClick={handleLogout} className="m-3 flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-gray-500 hover:bg-gray-50">
        <LogOut className="w-4 h-4" />登出
      </button>
    </>
  );

  return (
    <div className="flex h-screen bg-warm overflow-hidden">
      <InstallPrompt />
      <aside className="hidden md:flex flex-col w-56 bg-white border-r border-gray-100 flex-shrink-0">{sidebar}</aside>

      {open && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <aside className="relative flex flex-col w-64 bg-white h-full">{sidebar}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-gray-100">
          <button onClick={() => setOpen(true)} aria-label="選單"><Menu className="w-5 h-5 text-gray-600" /></button>
          <span className="font-bold text-gray-800 text-sm">{user?.storeName || 'AgentMate'}</span>
          <span className="w-5" />
        </header>
        <main className="flex-1 overflow-y-auto pb-20 md:pb-0">
          <Outlet />
        </main>
      </div>

      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 flex z-40 shadow-lg">
        {items.filter((i) => MOBILE.includes(i.to)).map((i) => (
          <NavLink
            key={i.to}
            to={i.to}
            end={i.exact}
            className={({ isActive }) => `flex-1 flex flex-col items-center gap-0.5 py-2 text-xs ${isActive ? 'text-brand' : 'text-gray-400'}`}
          >
            <i.icon className="w-5 h-5" />
            {i.label}
          </NavLink>
        ))}
        <button onClick={() => setOpen(true)} className="flex-1 flex flex-col items-center gap-0.5 py-2 text-xs text-gray-400">
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}更多
        </button>
      </nav>
    </div>
  );
}

/** 共用頁面外框 */
export function Page({ title, sub, actions, children }: { title: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="px-4 md:px-6 py-5 max-w-6xl">
      <div className="flex items-start justify-between gap-3 mb-5 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-gray-800">{title}</h1>
          {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
        </div>
        {actions && <div className="flex gap-2 flex-wrap">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
