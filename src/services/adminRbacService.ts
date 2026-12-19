// Enterprise Role-Based Access Control (RBAC) & Security Policy Service for MarketBD

import {
  AdminRole,
  AdminPermission,
  StaffAdminAccount,
  AdminSessionRecord,
  SecurityEventRecord
} from '../types/adminAuth';

export const ALL_ADMIN_ROLES: AdminRole[] = [
  'Super Admin',
  'Security Admin',
  'Marketplace Admin',
  'Payment Admin',
  'User Admin',
  'Order Admin',
  'Content/Category Admin',
  'Support Admin',
  'Analyst / Read Only'
];

export const ROLE_DESCRIPTIONS: Record<AdminRole, { bn: string; en: string }> = {
  'Super Admin': {
    bn: 'সর্বোচ্চ ক্ষমতা সম্পন্ন এডমিন। সাইটের সকল সেটিংস, সিকিউরিটি ও অপারেশন নিয়ন্ত্রণের পূর্ণ এক্সেস রয়েছে।',
    en: 'Full enterprise authority over all settings, security, finance, ads, users, and production switches.'
  },
  'Security Admin': {
    bn: 'সিকিউরিটি সেন্টার, এডমিন একাউন্টস, পারমিশন, এমএফএ, সেশন ও অডিট লগ নিয়ন্ত্রক।',
    en: 'Manages security center, staff credentials, MFA enforcement, active sessions, and audit logs.'
  },
  'Marketplace Admin': {
    bn: 'বিজ্ঞাপন অনুমোদন, রিজেক্ট, এডিট ও বিজ্ঞাপনের সার্বিক তদারকি কারী।',
    en: 'Moderates ads, reviews pending submissions, rejects violations, and monitors catalog quality.'
  },
  'Payment Admin': {
    bn: 'ম্যানুয়াল পেমেন্ট ভেরিফিকেশন (bKash/Nagad/Rocket), ইনভয়েস ও ট্রানজেকশন অনুমোদন কারী।',
    en: 'Handles manual payment approvals, transaction ID verification, and financial reconciliations.'
  },
  'User Admin': {
    bn: 'ইউজার প্রোফাইল তদারকি, সাসপেন্ড, ভেরিফিকেশন ও এবিউজ রিপোর্ট ব্যবস্থাপনা কারী।',
    en: 'Manages registered customers, verifies identity badges, reviews abuse reports, and suspends offenders.'
  },
  'Order Admin': {
    bn: 'অর্ডার ট্র্যাকিং, ডেলিভারি স্ট্যাটাস ও ট্রানজেকশন আপডেট কারী।',
    en: 'Oversees order lifecycles, shipping statuses, and fulfillment tracking.'
  },
  'Content/Category Admin': {
    bn: 'ক্যাটাগরি, সাব-ক্যাটাগরি, ব্র্যান্ড, লোগো ও সিএমএস কনটেন্ট নিয়ন্ত্রক।',
    en: 'Curates product categories, subcategories, brand taxonomies, logos, and policy banners.'
  },
  'Support Admin': {
    bn: 'গ্রাহক সেবা, সাপোর্ট টিকিট ও বিরোধ মীমাংসা কারী।',
    en: 'Resolves customer complaints, responds to support inquiries, and assists buyers & sellers.'
  },
  'Analyst / Read Only': {
    bn: 'শুধুমাত্র রিপোর্ট ও অ্যানালিটিক্স পর্যবেক্ষণ কারী (কোনো ডাটা পরিবর্তনের অধিকার নেই)।',
    en: 'Read-only access to operational dashboards, metrics, and traffic analytics. Cannot modify data.'
  }
};

// Default Granular Permission Matrix (Strict Deny-by-Default Policy)
export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  'Super Admin': [
    // All 36 granular permissions granted
    'ads.view', 'ads.create', 'ads.edit', 'ads.approve', 'ads.reject', 'ads.delete',
    'users.view', 'users.edit', 'users.suspend', 'users.delete', 'reports.view', 'reports.resolve',
    'payments.view', 'payments.verify', 'payments.approve', 'payments.reject', 'billing.view', 'billing.edit',
    'categories.view', 'categories.create', 'categories.edit', 'categories.delete',
    'orders.view', 'orders.edit', 'orders.status',
    'settings.view', 'settings.edit', 'maintenance.manage',
    'admins.view', 'admins.create', 'admins.edit', 'admins.remove', 'roles.manage',
    'security.view', 'security.manage', 'mfa.manage', 'sessions.view', 'sessions.revoke',
    'audit.view', 'audit.export',
    'analytics.view',
    'production.view', 'production.manage'
  ],

  'Security Admin': [
    'security.view', 'security.manage',
    'admins.view', 'admins.create', 'admins.edit', 'admins.remove', 'roles.manage',
    'mfa.manage', 'sessions.view', 'sessions.revoke',
    'audit.view', 'audit.export',
    'users.view', 'users.suspend',
    'reports.view',
    'settings.view',
    'analytics.view'
  ],

  'Marketplace Admin': [
    'ads.view', 'ads.create', 'ads.edit', 'ads.approve', 'ads.reject', 'ads.delete',
    'categories.view',
    'reports.view',
    'analytics.view'
  ],

  'Payment Admin': [
    'payments.view', 'payments.verify', 'payments.approve', 'payments.reject',
    'billing.view', 'billing.edit',
    'orders.view',
    'audit.view'
  ],

  'User Admin': [
    'users.view', 'users.edit', 'users.suspend',
    'reports.view', 'reports.resolve',
    'audit.view'
  ],

  'Order Admin': [
    'orders.view', 'orders.edit', 'orders.status',
    'payments.view',
    'billing.view'
  ],

  'Content/Category Admin': [
    'categories.view', 'categories.create', 'categories.edit', 'categories.delete',
    'ads.view'
  ],

  'Support Admin': [
    'reports.view', 'reports.resolve',
    'users.view',
    'ads.view'
  ],

  'Analyst / Read Only': [
    'analytics.view',
    'reports.view',
    'ads.view',
    'users.view',
    'payments.view',
    'orders.view',
    'audit.view'
  ]
};

// Tabs strictly reserved for Super Admin only (regular/staff admins cannot access even with partial overrides)
export const SUPER_ADMIN_ONLY_TABS: ReadonlyArray<string> = [
  'staff',
  'maintenance',
  'gateways',
  'hosting',
  'app-update',
  'accounts',
  'partners',
];

export const PRIMARY_SUPER_ADMIN_EMAILS: ReadonlyArray<string> = [
  'admin@marketbd.net',
  'official.marketbd@gmail.com',
  'official.marketsbd@gmail.com',
  'graphicsdesign23@gmail.com',
];

export interface ResolvedAdminAccess {
  isAdmin: boolean;
  isSuperAdmin: boolean;
  adminRole: AdminRole | null;
  customPermissions: AdminPermission[];
}

function normalizePhoneTail(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^880?/, '').replace(/^0+/, '');
}

export function isSuperAdminRole(role?: AdminRole | string | null): boolean {
  return role === 'Super Admin';
}

export function isValidAdminRoleName(role: unknown): role is AdminRole {
  return typeof role === 'string' && ALL_ADMIN_ROLES.includes(role as AdminRole);
}

/**
 * Single source of truth for resolving whether a logged-in user is:
 * - a customer / guest (isAdmin: false, isSuperAdmin: false, adminRole: null)
 * - a regular / staff Admin (isAdmin: true, isSuperAdmin: false, exact assigned AdminRole)
 * - a Super Admin (isAdmin: true, isSuperAdmin: true, adminRole: 'Super Admin')
 * Never silently escalates a regular or unknown admin to 'Super Admin'.
 */
export function resolveEffectiveAdminAccess(
  user: {
    id?: string | null;
    email?: string | null;
    phone?: string | null;
    role?: string | null;
    staffRole?: string | null;
    customPermissions?: AdminPermission[] | null;
    isBlocked?: boolean;
    status?: string | null;
  } | null | undefined,
  staffAccounts: StaffAdminAccount[] = [],
  options?: {
    isLoggedIn?: boolean;
    userRole?: string | null;
  }
): ResolvedAdminAccess {
  const denied: ResolvedAdminAccess = {
    isAdmin: false,
    isSuperAdmin: false,
    adminRole: null,
    customPermissions: [],
  };

  if (options?.isLoggedIn === false) return denied;
  if (!user || typeof user !== 'object' || !user.id || !String(user.id).trim()) return denied;
  if (user.isBlocked === true || user.status === 'blocked') return denied;

  const hasAdminFlag =
    options?.userRole === 'admin' ||
    user.role === 'admin' ||
    user.id === 'admin-master';

  if (!hasAdminFlag) {
    return denied;
  }

  const emailClean = String(user.email || '').trim().toLowerCase();
  const phoneClean = normalizePhoneTail(user.phone);

  // Explicit staff account match takes precedence when assigned a specific non-Super-Admin role
  const matchedStaff = Array.isArray(staffAccounts)
    ? staffAccounts.find(acc => {
        if (!acc || acc.status === 'Suspended') return false;
        const staffEmail = String(acc.email || '').trim().toLowerCase();
        const staffPhone = normalizePhoneTail(acc.phone);
        if (emailClean && staffEmail && emailClean === staffEmail) return true;
        if (phoneClean.length >= 10 && staffPhone.length >= 10 && phoneClean === staffPhone) return true;
        return false;
      })
    : undefined;

  if (matchedStaff && isValidAdminRoleName(matchedStaff.role)) {
    const isSuper = matchedStaff.role === 'Super Admin';
    return {
      isAdmin: true,
      isSuperAdmin: isSuper,
      adminRole: matchedStaff.role,
      customPermissions: Array.isArray(matchedStaff.customPermissions)
        ? matchedStaff.customPermissions
        : [],
    };
  }

  // If suspended staff record matches, explicitly deny admin access
  const suspendedStaff = Array.isArray(staffAccounts)
    ? staffAccounts.find(acc => {
        if (!acc || acc.status !== 'Suspended') return false;
        const staffEmail = String(acc.email || '').trim().toLowerCase();
        return Boolean(emailClean && staffEmail && emailClean === staffEmail);
      })
    : undefined;
  if (suspendedStaff) {
    return denied;
  }

  // Primary owner / Super Admin identity check (explicit allowlist)
  const isOwnerEmail = Boolean(emailClean && PRIMARY_SUPER_ADMIN_EMAILS.includes(emailClean));
  if (user.id === 'admin-master' || isOwnerEmail) {
    return {
      isAdmin: true,
      isSuperAdmin: true,
      adminRole: 'Super Admin',
      customPermissions: [],
    };
  }

  // Server-provided non-Super-Admin staffRole on the authenticated session
  if (isValidAdminRoleName(user.staffRole)) {
    return {
      isAdmin: true,
      isSuperAdmin: user.staffRole === 'Super Admin',
      adminRole: user.staffRole,
      customPermissions: Array.isArray(user.customPermissions) ? user.customPermissions : [],
    };
  }

  // Unknown admin without a verified Super Admin identity or active staff record:
  // fail closed to least-privilege (no admin access to sensitive controls)
  return denied;
}

// Check if a role + optional custom overrides possesses a granular permission
export function hasPermission(
  role: AdminRole | string | null | undefined,
  permission: AdminPermission,
  customPermissions?: AdminPermission[]
): boolean {
  if (!role) return false;

  // Strictly ONLY 'Super Admin' possesses unrestricted privileges
  if (role === 'Super Admin') {
    return true;
  }

  // Explicit custom permission override for staff admins (cannot grant Super-Admin-only roles/system takeover)
  const superAdminOnlyPerms: AdminPermission[] = ['roles.manage', 'admins.create', 'admins.remove', 'maintenance.manage'];
  if (customPermissions && Array.isArray(customPermissions)) {
    if (customPermissions.includes(permission) && !superAdminOnlyPerms.includes(permission)) {
      return true;
    }
  }

  if (!isValidAdminRoleName(role)) {
    return false; // Strict Deny by Default (rejects generic 'admin', 'buyer', 'seller', etc.)
  }

  const rolePermissions = ROLE_DEFAULT_PERMISSIONS[role];
  if (!rolePermissions) {
    return false; // Strict Deny by Default
  }

  return rolePermissions.includes(permission);
}

// Map Admin Panel tabs to their required minimum permission
export const TAB_PERMISSION_MAPPING: Record<string, AdminPermission[]> = {
  'overview': ['analytics.view', 'ads.view', 'reports.view', 'payments.view', 'orders.view', 'users.view', 'categories.view', 'audit.view'],
  'all-ads': ['ads.view'],
  'pending': ['ads.approve', 'ads.reject'],
  'rejected': ['ads.reject', 'ads.approve'],
  'live': ['production.view', 'production.manage'],
  'users': ['users.view'],
  'reports': ['reports.view'],
  'business': ['users.view', 'ads.view'],
  'categories': ['categories.view'],
  'logo': ['settings.edit', 'categories.edit'],
  'festival': ['settings.edit', 'categories.edit'],
  'banner-ads': ['settings.edit', 'categories.edit'],
  'analytics-reports': ['analytics.view', 'billing.view', 'audit.view'],
  'notice': ['settings.edit'],
  'maintenance': ['maintenance.manage'],
  'clock': ['settings.edit'],
  'locations': ['settings.edit', 'categories.edit'],
  'seo': ['settings.edit'],
  'gateways': ['production.manage'],
  'accounts': ['billing.edit'],
  'partners': ['settings.edit'],
  'payment-verification': ['payments.verify', 'payments.approve', 'payments.reject'],
  'billing': ['billing.view', 'orders.view'],
  'staff': ['admins.view', 'roles.manage'],
  'security': ['security.view', 'security.manage'],
  'activities': ['audit.view'],
  'app-update': ['production.manage'],
  'cms': ['categories.edit', 'settings.edit'],
  'tickets': ['reports.resolve', 'reports.view'],
  'reviews': ['ads.edit', 'reports.resolve', 'users.edit'],
  'ad-comments': ['reports.view', 'reports.resolve'],
  'hosting': ['production.manage']
};

export function canAccessTab(
  role: AdminRole | string | null | undefined,
  tab: string,
  customPermissions?: AdminPermission[]
): boolean {
  if (!role) return false;
  if (role === 'Super Admin') return true;

  // Non-Super-Admin accounts can NEVER access Super-Admin-only tabs
  if (SUPER_ADMIN_ONLY_TABS.includes(tab)) {
    return false;
  }

  // Must be a recognized staff AdminRole (never generic 'admin', 'buyer', 'seller', etc.)
  if (!isValidAdminRoleName(role)) {
    return false;
  }

  const required = TAB_PERMISSION_MAPPING[tab];
  // Strict deny-by-default for unmapped tabs
  if (!required || required.length === 0) return false;

  // If staff admin has ANY of the required permissions for the tab, allow entry
  return required.some(perm => hasPermission(role, perm, customPermissions));
}

export function getFirstAccessibleTab(
  role: AdminRole | string | null | undefined,
  customPermissions?: AdminPermission[]
): string | null {
  if (!role) return null;
  if (role === 'Super Admin') return 'overview';
  for (const tab of Object.keys(TAB_PERMISSION_MAPPING)) {
    if (canAccessTab(role, tab, customPermissions)) {
      return tab;
    }
  }
  return null;
}

// Sensitive Actions that enforce Two-Factor Re-authentication (2FA / PIN)
export const SENSITIVE_ACTIONS_REGISTRY: Record<
  string,
  {
    nameBn: string;
    nameEn: string;
    requiredPermission: AdminPermission;
    requires2FA: boolean;
    severity: 'critical' | 'high' | 'medium';
  }
> = {
  'payments.approve': {
    nameBn: 'ম্যানুয়াল পেমেন্ট অনুমোদন',
    nameEn: 'Approve Manual Payment',
    requiredPermission: 'payments.approve',
    requires2FA: true,
    severity: 'high'
  },
  'payments.reject': {
    nameBn: 'ম্যানুয়াল পেমেন্ট বাতিল / রিজেক্ট',
    nameEn: 'Reject Manual Payment',
    requiredPermission: 'payments.reject',
    requires2FA: true,
    severity: 'high'
  },
  'users.delete': {
    nameBn: 'ইউজার অ্যাকাউন্ট স্থায়ীভাবে ডিলিট',
    nameEn: 'Permanent User Deletion',
    requiredPermission: 'users.delete',
    requires2FA: true,
    severity: 'critical'
  },
  'users.suspend': {
    nameBn: 'ইউজার অ্যাকাউন্ট সাসপেন্ড / ব্যান',
    nameEn: 'Suspend User Account',
    requiredPermission: 'users.suspend',
    requires2FA: true,
    severity: 'high'
  },
  'admins.create': {
    nameBn: 'নতুন এডমিন অ্যাকাউন্ট সৃষ্টি',
    nameEn: 'Create New Staff Admin',
    requiredPermission: 'admins.create',
    requires2FA: true,
    severity: 'critical'
  },
  'admins.remove': {
    nameBn: 'এডমিন একাউন্ট অপসরণ / বাতিল',
    nameEn: 'Remove Admin Access',
    requiredPermission: 'admins.remove',
    requires2FA: true,
    severity: 'critical'
  },
  'roles.change': {
    nameBn: 'এডমিন রোল ও পারমিশন পরিবর্তন',
    nameEn: 'Change Admin Role & Permissions',
    requiredPermission: 'roles.manage',
    requires2FA: true,
    severity: 'critical'
  },
  'maintenance.toggle': {
    nameBn: 'সাইট মেইনটেন্যান্স ও মাস্টার সুইচ পরিবর্তন',
    nameEn: 'Toggle Maintenance & Master Lockdown',
    requiredPermission: 'maintenance.manage',
    requires2FA: true,
    severity: 'critical'
  },
  'security.modify': {
    nameBn: 'সিকিউরিটি পলিসি ও এমএফএ কনফিগারেশন',
    nameEn: 'Modify Security Policies & MFA',
    requiredPermission: 'security.manage',
    requires2FA: true,
    severity: 'critical'
  }
};

// Initial Seed Staff Admin Accounts
export const INITIAL_STAFF_ACCOUNTS: StaffAdminAccount[] = [
  {
    id: 'staff-master-super',
    name: 'Official Super Admin',
    email: 'official.marketbd@gmail.com',
    phone: '+8801723230230',
    role: 'Super Admin',
    status: 'Active',
    mfaEnabled: true,
    lastLogin: new Date().toISOString(),
    lastLoginIp: '103.110.22.4',
    createdAt: '2025-01-01T00:00:00.000Z',
    createdBy: 'System Root'
  },
  {
    id: 'staff-sec-01',
    name: 'Chief Security Officer',
    email: 'security@marketbd.net',
    phone: '+8801634025151',
    role: 'Security Admin',
    status: 'Active',
    mfaEnabled: true,
    lastLogin: '2026-03-10T14:20:00.000Z',
    lastLoginIp: '103.110.22.18',
    createdAt: '2025-02-15T00:00:00.000Z',
    createdBy: 'official.marketbd@gmail.com'
  },
  {
    id: 'staff-fin-01',
    name: 'Payment Verification Officer',
    email: 'payments@marketbd.net',
    phone: '+8801533830784',
    role: 'Payment Admin',
    status: 'Active',
    mfaEnabled: true,
    lastLogin: '2026-03-10T15:45:00.000Z',
    lastLoginIp: '103.110.22.35',
    createdAt: '2025-03-01T00:00:00.000Z',
    createdBy: 'official.marketbd@gmail.com'
  },
  {
    id: 'staff-mkt-01',
    name: 'Senior Ad Moderator',
    email: 'moderator@marketbd.net',
    phone: '+8801811223344',
    role: 'Marketplace Admin',
    status: 'Active',
    mfaEnabled: false,
    lastLogin: '2026-03-10T11:10:00.000Z',
    lastLoginIp: '103.110.22.92',
    createdAt: '2025-03-05T00:00:00.000Z',
    createdBy: 'official.marketbd@gmail.com'
  },
  {
    id: 'staff-usr-01',
    name: 'User Support Manager',
    email: 'support@marketbd.net',
    phone: '+8801911223344',
    role: 'User Admin',
    status: 'Active',
    mfaEnabled: false,
    lastLogin: '2026-03-09T18:00:00.000Z',
    lastLoginIp: '103.110.22.41',
    createdAt: '2025-03-08T00:00:00.000Z',
    createdBy: 'official.marketbd@gmail.com'
  }
];
