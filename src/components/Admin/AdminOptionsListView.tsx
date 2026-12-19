import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Grid, Search } from 'lucide-react';
import {
  ADMIN_LOGICAL_GROUPS,
  AdminLogicalGroupId,
  AdminNavItem,
  AdminTabType,
} from './adminNavigationConfig';
import { canAccessTab } from '../../services/adminRbacService';

export type { AdminTabType };

interface AdminOptionsListViewProps {
  adminTab: AdminTabType;
  activeNavKey?: string;
  setAdminTab: (tab: AdminTabType, navItem?: AdminNavItem) => void;
  language: 'bn' | 'en';
  adminRole?: string;
  customPermissions?: import('../../types/adminAuth').AdminPermission[];
  expandTrigger?: number;
  counts: {
    pendingAds: number;
    rejectedAds: number;
    activeAds: number;
    activities: number;
    reports: number;
    registeredUsers?: number;
    adComments?: number;
  };
}

export const AdminOptionsListView: React.FC<AdminOptionsListViewProps> = ({
  adminTab,
  activeNavKey,
  setAdminTab,
  language,
  adminRole = '',
  customPermissions,
  expandTrigger = 0,
  counts,
}) => {
  const bn = language === 'bn';
  const [isDirectoryExpanded, setIsDirectoryExpanded] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<'all' | AdminLogicalGroupId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (expandTrigger > 0) {
      setIsDirectoryExpanded(true);
    }
  }, [expandTrigger]);

  const filteredGroups = ADMIN_LOGICAL_GROUPS.filter(
    g => selectedGroup === 'all' || g.id === selectedGroup
  )
    .map(group => {
      const q = searchQuery.trim().toLowerCase();
      const items = group.items.filter(item => {
        if (!canAccessTab(adminRole, item.tab, customPermissions)) return false;
        if (!q) return true;
        return (
          item.labelBn.toLowerCase().includes(q) ||
          item.labelEn.toLowerCase().includes(q) ||
          item.descBn.toLowerCase().includes(q) ||
          item.descEn.toLowerCase().includes(q) ||
          item.keywords.some(k => k.toLowerCase().includes(q))
        );
      });
      return { ...group, items };
    })
    .filter(g => g.items.length > 0);

  const getBadgeText = (item: AdminNavItem): string | undefined => {
    if (item.key === 'pending' && counts.pendingAds > 0) return `${counts.pendingAds}`;
    if (item.key === 'rejected' && counts.rejectedAds > 0) return `${counts.rejectedAds}`;
    if (item.key === 'reports' && counts.reports > 0) return `${counts.reports}`;
    if (item.key === 'users' && counts.registeredUsers) return `${counts.registeredUsers}`;
    if (item.key === 'activities' && counts.activities > 0) return `${counts.activities}`;
    if (item.key === 'ad-comments' && counts.adComments && counts.adComments > 0) return `${counts.adComments}`;
    return undefined;
  };

  return (
    <div className="mbd-admin-surface rounded-2xl overflow-hidden">
      <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-red-500/12 border border-red-400/25 text-red-600 dark:text-red-400">
            <Grid className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              {bn
                ? 'সকল এডমিন মডিউল ডিরেক্টরি (৬টি গ্রুপ • ১৬+ টুলস)'
                : 'Enterprise Module Directory (6 Logical Groups • All Admin Tools)'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {bn
                ? 'এক জায়গায় ৬টি লজিক্যাল গ্রুপে সাজানো ১৬টি মূল অপশন ও সকল অ্যাডভান্সড টুলস'
                : 'Browse all 16 primary admin options and additional system tools across 6 logical groups'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsDirectoryExpanded(prev => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl mbd-glass-subcard hover:border-red-400/50 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-red-600 transition cursor-pointer self-start sm:self-auto"
        >
          <span>
            {isDirectoryExpanded
              ? bn
                ? 'ডিরেক্টরি বন্ধ করুন'
                : 'Collapse Directory'
              : bn
              ? 'সকল মডিউল দেখুন'
              : 'Browse All Modules'}
          </span>
          {isDirectoryExpanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>
      </div>

      {isDirectoryExpanded && (
        <div className="p-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
          {/* Search + 6 Group Filter Tabs */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                name="admin_directory_filter"
                autoComplete="off"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={bn ? 'অপশন বা টুলস খুঁজুন...' : 'Filter admin modules...'}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedGroup('all')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  selectedGroup === 'all'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {bn ? 'সব গ্রুপ (৬)' : 'All Groups (6)'}
              </button>
              {ADMIN_LOGICAL_GROUPS.filter(g => g.items.some(item => canAccessTab(adminRole, item.tab, customPermissions))).map(g => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGroup(g.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    selectedGroup === g.id
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {bn ? g.titleBn : g.titleEn}
                </button>
              ))}
            </div>
          </div>

          {/* 6 Logical Groups Cards */}
          <div className="space-y-5">
            {filteredGroups.map(group => {
              const GroupIcon = group.icon;
              return (
                <div key={group.id} className="space-y-2.5">
                  <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                    <GroupIcon className="w-4 h-4 text-red-600 shrink-0" />
                    <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wide">
                      {bn ? group.titleBn : group.titleEn}
                    </h4>
                    <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                      — {bn ? group.descBn : group.descEn}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {group.items.map(item => {
                      const Icon = item.icon;
                      const isActive = activeNavKey
                        ? activeNavKey === item.key
                        : adminTab === item.tab;
                      const badge = getBadgeText(item);

                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            setAdminTab(item.tab, item);
                            setIsDirectoryExpanded(false);
                          }}
                          className={`p-3 rounded-xl border text-left transition flex items-start gap-3 cursor-pointer ${
                            isActive
                              ? 'border-red-500/60 bg-red-500/12 dark:bg-red-500/20 shadow-sm'
                              : 'mbd-glass-subcard border-white/60 dark:border-sky-300/15 hover:border-red-400/50'
                          }`}
                        >
                          <div
                            className={`p-2 rounded-lg shrink-0 ${
                              isActive
                                ? 'bg-red-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {bn ? item.labelBn : item.labelEn}
                              </span>
                              {badge && (
                                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 tabular-nums shrink-0">
                                  {badge}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {bn ? item.descBn : item.descEn}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
