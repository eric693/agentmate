import { User } from '../types';

/** 前端路由 → 模組鍵（對應後端 middleware/permissions.ts） */
const ROUTE_MODULES: [RegExp, string][] = [
  [/^\/$/, 'dashboard'],
  [/^\/calendar/, 'dashboard'],
  [/^\/prospects/, 'prospects'],
  [/^\/(listings|realprice)/, 'listings'],
  [/^\/owners/, 'owners'],
  [/^\/clients/, 'clients'],
  [/^\/showings/, 'showings'],
  [/^\/offers/, 'offers'],
  [/^\/deals/, 'deals'],
  [/^\/repairs/, 'repairs'],
  [/^\/leases/, 'leases'],
  [/^\/reports/, 'reports'],
  [/^\/settings/, 'settings'],
];

export const isAdmin = (user: User | null) => !!user && user.role !== 'STAFF';

export function can(user: User | null, module: string) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  return (user.permissions ?? []).includes(module);
}

export function moduleOfRoute(path: string): string | null {
  for (const [re, key] of ROUTE_MODULES) if (re.test(path)) return key;
  return null;
}

export function canRoute(user: User | null, path: string) {
  if (path.startsWith('/audit')) return isAdmin(user);
  if (path.startsWith('/accounts') || path.startsWith('/settings')) return !!user; // 個人電話、LINE 綁定每個人都要能設
  const m = moduleOfRoute(path);
  return m ? can(user, m) : true;
}

export function firstAllowedRoute(user: User | null) {
  const order = ['/', '/listings', '/clients', '/showings', '/deals', '/settings'];
  return order.find((p) => canRoute(user, p)) ?? '/accounts';
}
