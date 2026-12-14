import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { canRoute, firstAllowedRoute } from './lib/permissions';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';

// 每一頁拆開按需載入，手機第一次開啟只下載登入頁與總覽需要的程式
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Listings = lazy(() => import('./pages/Listings'));
const ListingDetail = lazy(() => import('./pages/ListingDetail'));
const Owners = lazy(() => import('./pages/Owners'));
const Clients = lazy(() => import('./pages/Clients'));
const ClientDetail = lazy(() => import('./pages/ClientDetail'));
const Showings = lazy(() => import('./pages/Pipeline').then((m) => ({ default: m.Showings })));
const Offers = lazy(() => import('./pages/Pipeline').then((m) => ({ default: m.Offers })));
const Deals = lazy(() => import('./pages/Pipeline').then((m) => ({ default: m.Deals })));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Accounts = lazy(() => import('./pages/Accounts'));
const PublicListing = lazy(() => import('./pages/PublicListing'));
const Prospects = lazy(() => import('./pages/Prospects'));
const RealPrice = lazy(() => import('./pages/RealPrice'));
const Audit = lazy(() => import('./pages/Audit'));
const SignMandate = lazy(() => import('./pages/SignMandate'));
const Repairs = lazy(() => import('./pages/Repairs'));
const PublicRepair = lazy(() => import('./pages/PublicRepair'));
const Sop = lazy(() => import('./pages/Sop'));
const Leases = lazy(() => import('./pages/Leases'));

const Loading = () => <div className="flex items-center justify-center py-24 text-gray-400 text-sm">載入中...</div>;
const S = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<Loading />}>{children}</Suspense>;

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen text-gray-400">載入中...</div>;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

function Gate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (canRoute(user, pathname)) return <>{children}</>;
  if (pathname === '/') return <Navigate to={firstAllowedRoute(user)} replace />;
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center px-6">
      <div className="text-gray-700 font-semibold mb-1">您沒有使用此功能的權限</div>
      <div className="text-sm text-gray-400">如需開通，請聯絡店長到「帳號權限」設定。</div>
    </div>
  );
}

const PAGES: [string, React.ReactNode][] = [
  ['calendar', <Calendar />],
  ['prospects', <Prospects />],
  ['realprice', <RealPrice />],
  ['listings', <Listings />],
  ['listings/:id', <ListingDetail />],
  ['owners', <Owners />],
  ['clients', <Clients />],
  ['clients/:id', <ClientDetail />],
  ['showings', <Showings />],
  ['offers', <Offers />],
  ['deals', <Deals />],
  ['repairs', <Repairs />],
  ['reports', <Reports />],
  ['settings', <Settings />],
  ['accounts', <Accounts />],
  ['audit', <Audit />],
  ['sop', <Sop />],
  ['leases', <Leases />],
];

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/l/:token" element={<S><PublicListing /></S>} />
          <Route path="/sign/:token" element={<S><SignMandate /></S>} />
          <Route path="/repair/:token" element={<S><PublicRepair /></S>} />
          <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
            <Route index element={<Gate><S><Dashboard /></S></Gate>} />
            {PAGES.map(([p, el]) => <Route key={p} path={p} element={<Gate><S>{el}</S></Gate>} />)}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
