/**
 * Roles inside a business account. 'accountant' is kept as an alias of 'staff' for old data.
 * The API enforces these rules (plugins/auth); the web app only hides what a role cannot use.
 */
export type TenantRole = 'admin' | 'staff' | 'accountant' | 'viewer';

export const ROLES: Record<'admin' | 'staff' | 'viewer', { name: string; description: string }> = {
  admin: { name: 'માલિક / Owner', description: 'Everything, including settings and users' },
  staff: { name: 'સ્ટાફ / Staff', description: 'Bookings, parties, payments — no settings' },
  viewer: { name: 'ફક્ત જોવા / Viewer', description: 'View only: calendar, bookings, ledgers' },
};
export const roleName = (r?: string | null) => (r === 'accountant' ? ROLES.staff.name : r && r in ROLES ? ROLES[r as keyof typeof ROLES].name : r ?? '');

export type Permission = 'settings' | 'write' | 'money';

export function can(role: string | null | undefined, p: Permission): boolean {
  if (role === 'admin') return true;
  if (role === 'staff' || role === 'accountant') return p !== 'settings';
  if (role === 'viewer') return p === 'money';
  return false;
}

/** Server-side route rules. Viewer is GET-only (plus own account actions). */
export function routeAllowed(role: string, method: string, url: string): boolean {
  const path = url.split('?')[0];
  if (role === 'admin' || role === 'staff' || role === 'accountant' || role === 'superadmin') return true;
  if (path === '/api/auth/change-password' || path === '/api/auth/me' || path === '/api/auth/language' || path === '/api/auth/switch' || path === '/api/companies') return true;
  if (role === 'viewer') return method === 'GET';
  return false;
}
