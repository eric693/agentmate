import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { canRoute, firstAllowedRoute } from './lib/permissions';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Calendar from './pages/Calendar';
import Listings from './pages/Listings';
import ListingDetail from './pages/ListingDetail';
import Owners from './pages/Owners';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import { Showings, Offers, Deals } from './pages/Pipeline';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import Accounts from './pages/Accounts';
import PublicListing from './pages/PublicListing';
import Prospects from './pages/Prospects';
import RealPrice from './pages/RealPrice';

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
  ['reports', <Reports />],
  ['settings', <Settings />],
  ['accounts', <Accounts />],
];

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/l/:token" element={<PublicListing />} />
          <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
            <Route index element={<Gate><Dashboard /></Gate>} />
            {PAGES.map(([p, el]) => <Route key={p} path={p} element={<Gate>{el}</Gate>} />)}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
