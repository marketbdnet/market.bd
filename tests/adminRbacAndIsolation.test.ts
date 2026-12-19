import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  SUPER_ADMIN_ONLY_TABS,
  TAB_PERMISSION_MAPPING,
  canAccessTab,
  getFirstAccessibleTab,
  hasPermission,
  isSuperAdminRole,
  resolveEffectiveAdminAccess,
} from '../src/services/adminRbacService';
import {
  getAdminRequestClaims,
  parseAdminTokenClaims,
  signAdminToken,
  verifyAdminPermission,
  verifyAdminRequest,
  verifySuperAdminRequest,
} from '../api/admin-auth';
import staffHandler from '../api/admin/staff';
import type { StaffAdminAccount } from '../src/types/adminAuth';

const SAMPLE_STAFF: StaffAdminAccount[] = [
  {
    id: 'staff-mod-1',
    name: 'Ad Moderator',
    email: 'moderator@marketbd.net',
    phone: '+8801811223344',
    role: 'Marketplace Admin',
    status: 'Active',
    mfaEnabled: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'staff-pay-1',
    name: 'Payment Officer',
    email: 'payments@marketbd.net',
    phone: '+8801533830784',
    role: 'Payment Admin',
    status: 'Active',
    mfaEnabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'staff-susp-1',
    name: 'Suspended Staff',
    email: 'suspended@marketbd.net',
    phone: '+8801711999888',
    role: 'Support Admin',
    status: 'Suspended',
    mfaEnabled: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

function createMockRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

describe('Customer Isolation & Admin vs Super Admin RBAC Binding', () => {
  it('strictly blocks customers, guests, blocked users, and spoofed admin profiles', () => {
    expect(resolveEffectiveAdminAccess(null, SAMPLE_STAFF, { isLoggedIn: false }).isAdmin).toBe(false);
    expect(
      resolveEffectiveAdminAccess(
        { id: 'cust-1', email: 'buyer@example.com', phone: '01700001111', role: 'buyer' },
        SAMPLE_STAFF,
        { isLoggedIn: true, userRole: 'buyer' }
      )
    ).toEqual({ isAdmin: false, isSuperAdmin: false, adminRole: null, customPermissions: [] });

    expect(
      resolveEffectiveAdminAccess(
        { id: 'seller-1', email: 'seller@example.com', phone: '01700002222', role: 'seller' },
        SAMPLE_STAFF,
        { isLoggedIn: true, userRole: 'seller' }
      ).isAdmin
    ).toBe(false);

    // Unknown user claiming role:'admin' without owner allowlist or active staff record fails closed
    expect(
      resolveEffectiveAdminAccess(
        { id: 'hacker-1', email: 'stranger@example.com', phone: '01900009999', role: 'admin' },
        SAMPLE_STAFF,
        { isLoggedIn: true, userRole: 'admin' }
      )
    ).toEqual({ isAdmin: false, isSuperAdmin: false, adminRole: null, customPermissions: [] });

    // Suspended staff record fails closed
    expect(
      resolveEffectiveAdminAccess(
        { id: 'u-susp', email: 'suspended@marketbd.net', role: 'admin' },
        SAMPLE_STAFF,
        { isLoggedIn: true, userRole: 'admin' }
      ).isAdmin
    ).toBe(false);

    // Blocked owner fails closed
    expect(
      resolveEffectiveAdminAccess(
        { id: 'admin-master', email: 'graphicsdesign23@gmail.com', role: 'admin', isBlocked: true },
        SAMPLE_STAFF,
        { isLoggedIn: true, userRole: 'admin' }
      ).isAdmin
    ).toBe(false);
  });

  it('grants exact scoped roles to staff admins and full authority only to Super Admin', () => {
    const mod = resolveEffectiveAdminAccess(
      { id: 'u-mod', email: 'moderator@marketbd.net', role: 'admin' },
      SAMPLE_STAFF,
      { isLoggedIn: true, userRole: 'admin' }
    );
    expect(mod.isAdmin).toBe(true);
    expect(mod.isSuperAdmin).toBe(false);
    expect(mod.adminRole).toBe('Marketplace Admin');

    const superAdm = resolveEffectiveAdminAccess(
      { id: 'owner-1', email: 'graphicsdesign23@gmail.com', role: 'admin' },
      SAMPLE_STAFF,
      { isLoggedIn: true, userRole: 'admin' }
    );
    expect(superAdm.isAdmin).toBe(true);
    expect(superAdm.isSuperAdmin).toBe(true);
    expect(superAdm.adminRole).toBe('Super Admin');
    expect(isSuperAdminRole(superAdm.adminRole)).toBe(true);
    expect(isSuperAdminRole(mod.adminRole)).toBe(false);
  });

  it('removes generic admin wildcard and denies Super-Admin-only tabs to all staff roles', () => {
    expect(hasPermission('admin', 'roles.manage')).toBe(false);
    expect(hasPermission('admin', 'maintenance.manage')).toBe(false);
    expect(canAccessTab('admin', 'staff')).toBe(false);
    expect(canAccessTab('buyer', 'overview')).toBe(false);
    expect(canAccessTab('seller', 'all-ads')).toBe(false);
    expect(canAccessTab('Marketplace Admin', 'unknown-future-tab')).toBe(false);

    const staffRoles = [
      'Security Admin',
      'Marketplace Admin',
      'Payment Admin',
      'User Admin',
      'Order Admin',
      'Content/Category Admin',
      'Support Admin',
      'Analyst / Read Only',
    ];

    for (const role of staffRoles) {
      for (const tab of SUPER_ADMIN_ONLY_TABS) {
        expect(canAccessTab(role, tab, ['roles.manage', 'maintenance.manage', 'admins.create', 'admins.remove'])).toBe(false);
      }
    }

    // Staff admins can access their assigned tabs
    expect(canAccessTab('Marketplace Admin', 'all-ads')).toBe(true);
    expect(canAccessTab('Marketplace Admin', 'pending')).toBe(true);
    expect(canAccessTab('Marketplace Admin', 'payment-verification')).toBe(false);

    expect(canAccessTab('Payment Admin', 'payment-verification')).toBe(true);
    expect(canAccessTab('Payment Admin', 'billing')).toBe(true);
    expect(canAccessTab('Payment Admin', 'all-ads')).toBe(false);
    expect(canAccessTab('Payment Admin', 'users')).toBe(false);

    expect(getFirstAccessibleTab('Marketplace Admin')).toBe('overview');
    expect(getFirstAccessibleTab('buyer')).toBeNull();

    // Super Admin can access every mapped tab
    for (const tab of Object.keys(TAB_PERMISSION_MAPPING)) {
      expect(canAccessTab('Super Admin', tab)).toBe(true);
    }
  });

  it('preserves role claims in signed tokens and rejects forged/expired tokens', () => {
    const superToken = signAdminToken(60_000, { role: 'Super Admin', email: 'graphicsdesign23@gmail.com' });
    const modToken = signAdminToken(60_000, { role: 'Marketplace Admin', email: 'moderator@marketbd.net' });
    const expiredToken = signAdminToken(-1_000, { role: 'Super Admin' });

    expect(parseAdminTokenClaims(superToken)?.role).toBe('Super Admin');
    expect(parseAdminTokenClaims(modToken)?.role).toBe('Marketplace Admin');
    expect(parseAdminTokenClaims(expiredToken)).toBeNull();
    expect(parseAdminTokenClaims(modToken.slice(0, -4) + 'abcd')).toBeNull();

    const superReq = { headers: { authorization: `Bearer ${superToken}` } };
    const modReq = { headers: { authorization: `Bearer ${modToken}` } };
    const guestReq = { headers: {} };

    expect(verifyAdminRequest(guestReq)).toBe(false);
    expect(verifySuperAdminRequest(guestReq)).toBe(false);

    expect(verifyAdminRequest(modReq)).toBe(true);
    expect(verifySuperAdminRequest(modReq)).toBe(false);
    expect(verifyAdminPermission(modReq, 'ads.approve')).toBe(true);
    expect(verifyAdminPermission(modReq, 'roles.manage')).toBe(false);

    expect(verifySuperAdminRequest(superReq)).toBe(true);
    expect(verifyAdminPermission(superReq, 'roles.manage')).toBe(true);
    expect(getAdminRequestClaims(superReq)?.email).toBe('graphicsdesign23@gmail.com');
  });

  it('returns 401 for customers and 403 for staff admins on /api/admin/staff', async () => {
    const guestRes = createMockRes();
    await staffHandler({ method: 'GET', headers: {} }, guestRes);
    expect(guestRes.statusCode).toBe(401);

    const modToken = signAdminToken(60_000, { role: 'Marketplace Admin', email: 'moderator@marketbd.net' });
    const staffRes = createMockRes();
    await staffHandler({ method: 'POST', headers: { authorization: `Bearer ${modToken}` }, body: {} }, staffRes);
    expect(staffRes.statusCode).toBe(403);
  });

  it('confirms UI isolation guards and no hardcoded Super Admin fallbacks in core admin pages', () => {
    const adminPageSrc = fs.readFileSync(path.join(process.cwd(), 'src/pages/AdminPage.tsx'), 'utf-8');
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf-8');
    const optionsListSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Admin/AdminOptionsListView.tsx'), 'utf-8');
    const staffPanelSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Admin/StaffRolesAdminPanel.tsx'), 'utf-8');
    const secPanelSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Admin/SecurityLogsAdminPanel.tsx'), 'utf-8');

    expect(adminPageSrc).not.toContain("userRole === 'admin' ? 'Super Admin'");
    expect(adminPageSrc).not.toContain('placeholder="official.marketsbd@gmail.com / graphicsdesign23@gmail.com"');
    expect(staffPanelSrc).not.toContain("|| 'Super Admin'");
    expect(secPanelSrc).not.toContain('adminRole="Super Admin"');
    expect(optionsListSrc).not.toContain("adminRole = 'Super Admin'");
    expect(appSrc).toContain('!isAdmin && (isLoggedIn || !isExplicitAdminLoginRoute)');
  });
});
