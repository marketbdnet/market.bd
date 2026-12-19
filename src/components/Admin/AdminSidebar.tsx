import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Power,
  X,
} from 'lucide-react';
import marketBdLogoImg from '../../assets/images/marketbd_official_logo.jpg';
import {
  ADMIN_LOGICAL_GROUPS,
  AdminLogicalGroupId,
  AdminNavItem,
  AdminTabType,
} from './adminNavigationConfig';
import { canAccessTab } from '../../services/adminRbacService';

interface AdminSidebarProps {
  language: 'bn' | 'en';
  customLogoUrl?: string;
  activeTab: AdminTabType;
  activeNavKey: string;
  onSelectNavItem: (item: AdminNavItem) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  adminRole: string;
  customPermissions?: import('../../types/adminAuth').AdminPermission[];
  siteMaintenance: {
    isMaintenance?: boolean;
    isMasterLockdown?: boolean;
  };
  onLogout: () => void;
  counts: {
    pendingAds: number;
    rejectedAds: number;
    activeAds: number;
    totalAds: number;
    reports: number;
    pendingPayments: number;
    registeredUsers: number;
    adComments?: number;
  };
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  language,
  customLogoUrl,
  activeTab,
  activeNavKey,
  onSelectNavItem,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  adminRole,
  customPermissions,
  siteMaintenance,
  onLogout,
  counts,
}) => {
  const bn = language === 'bn';
  const [expandedGroups, setExpandedGroups] = useState<Record<AdminLogicalGroupId, boolean>>({
    dashboard_analytics: true,
    ads_moderation: true,
    customers_support: true,
    catalog_branding: false,
    finance_gateways: true,
    system_security: false,
  });

  // Automatically keep the group containing the active item expanded
  useEffect(() => {
    const ownerGroup = ADMIN_LOGICAL_GROUPS.find(g =>
      g.items.some(item => item.key === activeNavKey || item.tab === activeTab)
    );
    if (ownerGroup) {
      setExpandedGroups(prev => (prev[ownerGroup.id] ? prev : { ...prev, [ownerGroup.id]: true }));
    }
  }, [activeNavKey, activeTab]);

  const toggleGroup = (groupId: AdminLogicalGroupId) => {
    if (collapsed) {
      onToggleCollapse();
      setExpandedGroups(prev => ({ ...prev, [groupId]: true }));
      return;
    }
    setExpandedGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const getBadgeForItem = (item: AdminNavItem): { text: string; tone: 'red' | 'amber' | 'slate' } | null => {
    if (item.key === 'pending' && counts.pendingAds > 0) {
      return { text: String(counts.pendingAds), tone: 'amber' };
    }
    if (item.key === 'reports' && counts.reports > 0) {
      return { text: String(counts.reports), tone: 'red' };
    }
    if (item.key === 'payment-verification' && counts.pendingPayments > 0) {
      return { text: String(counts.pendingPayments), tone: 'amber' };
    }
    if (item.key === 'rejected' && counts.rejectedAds > 0) {
      return { text: String(counts.rejectedAds), tone: 'slate' };
    }
    if (item.key === 'ad-comments' && counts.adComments && counts.adComments > 0) {
      return { text: String(counts.adComments), tone: 'amber' };
    }
    return null;
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const isRail = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full mbd-admin-sidebar text-slate-200 select-none">
        {/* Top Official Logo + Collapse Control */}
        <div
          className={`flex items-center border-b border-white/15 px-3.5 py-3.5 shrink-0 bg-white/[0.03] ${
            isRail ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              const homeItem = ADMIN_LOGICAL_GROUPS[0].items[0];
              onSelectNavItem(homeItem);
              if (isMobileDrawer) onCloseMobile();
            }}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
            title="MarketBD.Net Admin Home"
          >
            <img
              src={customLogoUrl || marketBdLogoImg}
              alt="MarketBD.Net Official Logo"
              className="w-9 h-9 rounded-xl object-cover border border-red-500/80 bg-white shrink-0 shadow-xs"
              onError={e => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = marketBdLogoImg;
              }}
            />
            {!isRail && (
              <div className="min-w-0">
                <div className="text-base font-black tracking-tight leading-none truncate">
                  <span className="text-red-500">M</span>
                  <span className="text-white">arketBD.</span>
                  <span className="text-red-500">Net</span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mt-1">
                  {bn ? 'এন্টারপ্রাইজ এডমিন' : 'Enterprise Admin'}
                </span>
              </div>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            !isRail && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
                title={bn ? 'সাইডবার ছোট করুন' : 'Collapse sidebar'}
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {isRail && (
          <div className="flex justify-center py-2 border-b border-white/10">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title={bn ? 'সাইডবার বড় করুন' : 'Expand sidebar'}
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 6 Logical Groups Navigation */}
        <nav
          aria-label="Enterprise Admin Navigation"
          className="flex-1 overflow-y-auto px-2.5 py-3 space-y-2"
        >
          {ADMIN_LOGICAL_GROUPS.map(group => {
            const GroupIcon = group.icon;
            const accessibleItems = group.items.filter(item => canAccessTab(adminRole, item.tab, customPermissions));
            if (accessibleItems.length === 0) return null;

            const isGroupExpanded = Boolean(expandedGroups[group.id]);
            const hasActiveChild = accessibleItems.some(
              item => item.key === activeNavKey || (item.tab === activeTab && item.key !== 'sold-expired')
            );

            if (isRail) {
              return (
                <div key={group.id} className="space-y-1 pb-2 border-b border-white/10 last:border-b-0">
                  {accessibleItems.map(item => {
                    const ItemIcon = item.icon;
                    const isActive = item.key === activeNavKey;
                    const badge = getBadgeForItem(item);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => onSelectNavItem(item)}
                        title={bn ? item.labelBn : item.labelEn}
                        className={`relative w-full flex items-center justify-center p-2.5 rounded-xl transition cursor-pointer ${
                          isActive
                            ? 'mbd-btn-crimson text-white shadow-sm'
                            : 'text-slate-300 hover:bg-white/12 hover:text-white'
                        }`}
                      >
                        <ItemIcon className="w-4 h-4 shrink-0" />
                        {badge && (
                          <span
                            className={`absolute top-1 right-1 w-2 h-2 rounded-full ${
                              badge.tone === 'amber' ? 'bg-amber-400' : 'bg-red-400'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            }

            return (
              <div key={group.id} className="rounded-xl">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                    hasActiveChild
                      ? 'text-white bg-white/10'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GroupIcon
                      className={`w-4 h-4 shrink-0 ${
                        hasActiveChild ? 'text-red-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="text-[11px] font-extrabold uppercase tracking-wide truncate">
                      {bn ? group.titleBn : group.titleEn}
                    </span>
                  </div>
                  {isGroupExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>

                {isGroupExpanded && (
                  <div className="mt-1 ml-2 pl-2 border-l border-white/10 space-y-0.5">
                    {accessibleItems.map(item => {
                      const ItemIcon = item.icon;
                      const isActive = item.key === activeNavKey;
                      const badge = getBadgeForItem(item);

                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            onSelectNavItem(item);
                            if (isMobileDrawer) onCloseMobile();
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition cursor-pointer ${
                            isActive
                              ? 'mbd-btn-crimson text-white font-bold shadow-sm'
                              : 'text-slate-300 hover:bg-white/12 hover:text-white font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isActive ? 'bg-white' : 'bg-emerald-400/75'
                              }`}
                            />
                            <ItemIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-white' : 'text-slate-400'
                              }`}
                            />
                            <span className="truncate">
                              {bn ? item.shortLabelBn : item.shortLabelEn}
                            </span>
                          </div>
                          {badge && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-black tabular-nums shrink-0 ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : badge.tone === 'amber'
                                  ? 'bg-amber-400/20 text-amber-300'
                                  : badge.tone === 'red'
                                  ? 'bg-red-500/25 text-red-300'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {badge.text}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom Status & Logout Footer */}
        <div className="p-2.5 border-t border-white/10 space-y-1.5 shrink-0">
          {!isRail && canAccessTab(adminRole, 'maintenance', customPermissions) && (
            <button
              type="button"
              onClick={() => {
                const maintItem = ADMIN_LOGICAL_GROUPS[5].items.find(i => i.tab === 'maintenance');
                if (maintItem) onSelectNavItem(maintItem);
                if (isMobileDrawer) onCloseMobile();
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-bold transition cursor-pointer"
            >
              <span className="flex items-center gap-2 text-slate-300">
                <Power className="w-3.5 h-3.5 text-emerald-400" />
                <span>{bn ? 'সাইট স্ট্যাটাস' : 'Site Status'}</span>
              </span>
              <span
                className={`font-black ${
                  siteMaintenance.isMasterLockdown
                    ? 'text-red-400'
                    : siteMaintenance.isMaintenance
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {siteMaintenance.isMasterLockdown
                  ? 'LOCKED'
                  : siteMaintenance.isMaintenance
                  ? 'MAINT'
                  : 'LIVE'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            title={bn ? 'এডমিন লগআউট' : 'Exit Admin'}
            className={`w-full flex items-center ${
              isRail ? 'justify-center' : 'justify-start gap-2.5'
            } px-2.5 py-2 rounded-xl text-xs font-bold text-red-300 hover:bg-red-600/20 hover:text-white transition cursor-pointer`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isRail && <span>{bn ? 'লগআউট / বের হোন' : 'Exit Admin Portal'}</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Navy Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-sky-300/20 dark:border-cyan-400/20 transition-all duration-200 relative z-20 ${
          collapsed ? 'w-[76px]' : 'w-[272px]'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Tablet / Mobile Slide-Over Navy Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-[284px] max-w-[85vw] h-full shadow-2xl">
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  );
};
