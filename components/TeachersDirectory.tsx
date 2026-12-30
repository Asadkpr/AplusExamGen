import React, { useState, useEffect, useMemo } from 'react';
import { User } from '../types';
import {
  getUserCount,
  getCachedUserCountSync,
  deleteUserPermanently,
  deleteUsersPermanentlyBulk,
  toggleUserBlock,
  adminResetPassword,
  updateUser,
  getActiveSubscriptionUsers,
  getCachedActiveUsers3MSync,
  loadMoreSchoolsFromDb,
  findUserByIdentifier,
  isQuotaExceededError,
  getCorePhoneDigits,
  INACTIVE_SCHOOL_THRESHOLD_MS,
  autoCleanupInactiveSchools,
  getEffectiveSchoolLastActiveAt,
  isSchoolActiveWithin3Months,
} from '../services/authService';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { syncService } from '../services/syncService';
import {
  ArrowLeft,
  School,
  Mail,
  Phone,
  Users,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  Ban,
  UserCheck,
  Key,
  X,
  Save,
  CheckSquare,
  Square,
  Clock,
  AlertTriangle,
  Filter,
  Zap,
} from 'lucide-react';
import { Button } from './Button';
import { Input } from './Input';

interface TeachersDirectoryProps {
  user: User;
  onBack: () => void;
}

type SchoolStatusFilter = 'ALL' | 'INACTIVE' | 'ACTIVE';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  isDanger?: boolean;
  onConfirm: () => Promise<void>;
}

const formatShortDate = (ms?: number) => {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return 'Unknown';
  try {
    return new Date(ms).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return 'Unknown';
  }
};

const formatDaysAgo = (ms?: number) => {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '';
  const diffDays = Math.max(0, Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000)));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 30) return `${diffDays}d ago`;
  const months = Math.floor(diffDays / 30);
  return `${months}mo ago (${diffDays}d)`;
};

export const TeachersDirectory: React.FC<TeachersDirectoryProps> = ({ user, onBack }) => {
  const [registeredUsers, setRegisteredUsers] = useState<User[]>(() => getCachedActiveUsers3MSync());
  const [recentPaperMap, setRecentPaperMap] = useState<Record<string, number>>({});
  const [visibleLimit, setVisibleLimit] = useState<number>(250);
  const [isLoading, setIsLoading] = useState<boolean>(() => getCachedActiveUsers3MSync().length === 0);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [hasMoreInDb, setHasMoreInDb] = useState(false);
  const [lastDbDoc, setLastDbDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [isLoadingMoreDb, setIsLoadingMoreDb] = useState(false);
  const [isSearchingDb, setIsSearchingDb] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<SchoolStatusFilter>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [totalUsersCount, setTotalUsersCount] = useState<number>(() => getCachedUserCountSync() || 0);
  const [isAutoPurgeEnabled, setIsAutoPurgeEnabled] = useState<boolean>(() => {
    return localStorage.getItem('aplus_auto_purge_inactive') === 'true';
  });

  // Modals & notifications state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [resettingUser, setResettingUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Load ALL registered schools (Active, Paid, 3-Day Free Demo, Expired & Older) via quota-safe queries
  const loadAllSchools = async (forceRefresh: boolean = false) => {
    if (registeredUsers.length === 0) setIsLoading(true);
    try {
      const {
        users: activeSchools,
        activityMap,
        quotaExceeded: isQuota,
        hasMore,
        lastDoc,
      } = await getActiveSubscriptionUsers(forceRefresh);
      const cleanSchools = (activeSchools || []).filter(
        (u: User) => u && u.email !== 'admin' && u.email !== 'admin@aplusexamgen.com' && u.id !== 'local-admin'
      );

      setQuotaExceeded(Boolean(isQuota));
      setHasMoreInDb(Boolean(hasMore));
      setLastDbDoc(lastDoc || null);
      if (!isQuota || cleanSchools.length >= registeredUsers.length) {
        setRegisteredUsers(cleanSchools);
        if (!isQuota && cleanSchools.length > 0) {
          setTotalUsersCount(cleanSchools.length);
          syncService.setExactSchoolCount(cleanSchools.length);
        }
      }
      if (activityMap && Object.keys(activityMap).length > 0) {
        setRecentPaperMap(activityMap);
      }
      setSelectedIds(new Set());
    } catch (e) {
      console.error('Failed to load schools:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadMoreSchoolsFromDb = async () => {
    if (isLoadingMoreDb || !hasMoreInDb) return;
    setIsLoadingMoreDb(true);
    try {
      const page = await loadMoreSchoolsFromDb(lastDbDoc, 250);
      if (page.quotaExceeded) {
        setQuotaExceeded(true);
        showToast('error', 'Firebase daily read quota exceeded. Please try again after quota resets.');
        return;
      }
      const incoming = (page.users || []).filter(
        (u: User) => u && u.email !== 'admin' && u.email !== 'admin@aplusexamgen.com' && u.id !== 'local-admin'
      );
      if (incoming.length > 0) {
        setRegisteredUsers((prev) => {
          const map = new Map<string, User>();
          prev.forEach((u) => map.set(u.id, u));
          incoming.forEach((u) => {
            if (!map.has(u.id)) map.set(u.id, u);
          });
          return Array.from(map.values());
        });
      }
      setLastDbDoc(page.lastDoc);
      setHasMoreInDb(page.hasMore);
    } catch (_) {
      showToast('error', 'Could not load more schools from database.');
    } finally {
      setIsLoadingMoreDb(false);
    }
  };

  useEffect(() => {
    loadAllSchools(false);
  }, []);

  const handleRefresh = async () => {
    await loadAllSchools(true);
  };

  const handleDirectDbSearch = async () => {
    const q = searchTerm.trim();
    if (!q) return;
    setIsSearchingDb(true);
    try {
      const matched = await findUserByIdentifier(q, { throwOnQuota: true });
      if (
        matched?.user &&
        matched.user.email !== 'admin' &&
        matched.user.email !== 'admin@aplusexamgen.com' &&
        matched.user.id !== 'local-admin'
      ) {
        const foundUser = matched.user;
        setRegisteredUsers((prev) => {
          const exists = prev.some((u) => u.id === foundUser.id);
          return exists ? prev.map((u) => (u.id === foundUser.id ? foundUser : u)) : [foundUser, ...prev];
        });
        setStatusFilter('ALL');
        showToast('success', `Found school: ${foundUser.instituteProfile?.instituteName || foundUser.name}`);
      } else {
        showToast('error', `No school found matching "${q}". Try exact email or mobile number.`);
      }
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        setQuotaExceeded(true);
        showToast(
          'error',
          'Firebase daily read quota is currently exceeded (429). Upgrade to Blaze or wait for daily reset, then click Find in DB again.'
        );
      } else {
        showToast('error', 'Database lookup failed. Please try again.');
      }
    } finally {
      setIsSearchingDb(false);
    }
  };

  const matchUser = (u: User, term: string) => {
    const name = (u.name || '').toLowerCase();
    const email = (u.email || '').toLowerCase();
    const mobile = (u.mobile || '').toLowerCase();
    const whatsapp = (u.whatsapp || '').toLowerCase();
    const instName = (u.instituteProfile?.instituteName || '').toLowerCase();
    const city = (u.instituteProfile?.city || '').toLowerCase();
    const address = (u.instituteProfile?.address || '').toLowerCase();
    const contact = (u.instituteProfile?.contactNumber || '').toLowerCase();

    if (
      name.includes(term) ||
      email.includes(term) ||
      mobile.includes(term) ||
      whatsapp.includes(term) ||
      instName.includes(term) ||
      city.includes(term) ||
      address.includes(term) ||
      contact.includes(term)
    ) {
      return true;
    }

    const termDigits = getCorePhoneDigits(term);
    if (termDigits.length >= 4) {
      const mDigits = getCorePhoneDigits(u.mobile);
      const wDigits = getCorePhoneDigits(u.whatsapp);
      const cDigits = getCorePhoneDigits(u.instituteProfile?.contactNumber);
      if (mDigits.includes(termDigits) || wDigits.includes(termDigits) || cDigits.includes(termDigits)) {
        return true;
      }
    }

    return false;
  };

  // Compute effective lastActiveAt and 3-month inactivity per school (exact same rule as Paid Users Setup)
  const enrichedUsers = useMemo(() => {
    const now = Date.now();
    return registeredUsers.map((u) => {
      const effectiveLastActiveAt = getEffectiveSchoolLastActiveAt(u, recentPaperMap);
      const isInactive3Months = !isSchoolActiveWithin3Months(u, recentPaperMap, now);
      return {
        user: u,
        effectiveLastActiveAt,
        isInactive3Months,
      };
    });
  }, [registeredUsers, recentPaperMap]);

  const { inactiveCount, activeCount, inactiveUserIds } = useMemo(() => {
    let inactive = 0;
    let active = 0;
    const inactiveIds: string[] = [];
    for (const item of enrichedUsers) {
      if (item.isInactive3Months) {
        inactive++;
        inactiveIds.push(item.user.id);
      } else {
        active++;
      }
    }
    return { inactiveCount: inactive, activeCount: active, inactiveUserIds: inactiveIds };
  }, [enrichedUsers]);

  const filteredEntries = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    return enrichedUsers.filter((entry) => {
      if (statusFilter === 'INACTIVE' && !entry.isInactive3Months) return false;
      if (statusFilter === 'ACTIVE' && entry.isInactive3Months) return false;
      if (term && !matchUser(entry.user, term)) return false;
      return true;
    });
  }, [enrichedUsers, statusFilter, searchTerm]);

  // Progressive rendering so all schools render smoothly without freezing the browser tab
  useEffect(() => {
    if (searchTerm.trim() || statusFilter !== 'ALL') {
      setVisibleLimit(filteredEntries.length || 250);
      return;
    }
    setVisibleLimit(250);
  }, [filteredEntries.length, searchTerm, statusFilter]);

  useEffect(() => {
    if (isLoading || visibleLimit >= filteredEntries.length) return;
    const timer = setTimeout(() => {
      setVisibleLimit((prev) => Math.min(filteredEntries.length, prev + 350));
    }, 60);
    return () => clearTimeout(timer);
  }, [isLoading, visibleLimit, filteredEntries.length]);

  // Clear stale selections when users list changes
  useEffect(() => {
    const validIds = new Set(registeredUsers.map((u) => u.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [registeredUsers]);

  const toggleSelectOne = (userId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const allFilteredSelected =
    filteredEntries.length > 0 && filteredEntries.every((e) => selectedIds.has(e.user.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredEntries.forEach((e) => next.delete(e.user.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredEntries.forEach((e) => next.add(e.user.id));
        return next;
      });
    }
  };

  const selectAllFiltered = () => {
    const next = new Set<string>(selectedIds);
    filteredEntries.forEach((e) => next.add(e.user.id));
    setSelectedIds(next);
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleToggleAutoPurge = async () => {
    const nextVal = !isAutoPurgeEnabled;
    setIsAutoPurgeEnabled(nextVal);
    localStorage.setItem('aplus_auto_purge_inactive', String(nextVal));

    if (nextVal) {
      if (inactiveUserIds.length > 0) {
        setIsActionLoading(true);
        const { deletedUsers, deletedPapers } = await deleteUsersPermanentlyBulk(inactiveUserIds);
        if (deletedUsers > 0) {
          const idSet = new Set(inactiveUserIds);
          setRegisteredUsers((prev) => prev.filter((u) => !idSet.has(u.id)));
          setSelectedIds(new Set());
          setTotalUsersCount((prev) => Math.max(0, prev - deletedUsers));
          showToast(
            'success',
            `Auto-Purge Enabled: ${deletedUsers} 3-month inactive school(s) and ${deletedPapers} saved paper(s) deleted immediately.`
          );
        }
        setIsActionLoading(false);
      } else {
        showToast(
          'success',
          'Auto-Purge Enabled: Any school inactive for 3+ months will be automatically deleted on detection.'
        );
      }
    } else {
      showToast(
        'success',
        'Auto-Purge Disabled: Inactive schools will not be automatically deleted until you choose to delete them.'
      );
    }
  };

  const handleDelete = (u: User) => {
    setConfirmDialog({
      title: 'Delete School Permanently',
      message: `Are you sure you want to delete "${u.name}" permanently? This will also delete ALL saved papers created by this school account. This action cannot be undone.`,
      confirmLabel: 'Delete Account & Papers',
      isDanger: true,
      onConfirm: async () => {
        setIsActionLoading(true);
        const success = await deleteUserPermanently(u.id);
        if (success) {
          setRegisteredUsers((prev) => {
            const next = prev.filter((item) => item.id !== u.id);
            setTotalUsersCount(next.length);
            syncService.setExactSchoolCount(next.length);
            return next;
          });
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(u.id);
            return next;
          });
          showToast('success', `Deleted "${u.name}" and all of their saved papers.`);
        } else {
          showToast('error', 'Failed to delete school account.');
        }
        setIsActionLoading(false);
        setConfirmDialog(null);
      },
    });
  };

  const handleBulkDelete = (targetIds: string[], label: string) => {
    if (targetIds.length === 0) return;
    setConfirmDialog({
      title: `Delete ${targetIds.length} School${targetIds.length === 1 ? '' : 's'} Permanently`,
      message: `You are about to delete ${label}. All selected school accounts AND all saved papers created by them will be permanently deleted. This cannot be undone.`,
      confirmLabel: `Delete ${targetIds.length} Account${targetIds.length === 1 ? '' : 's'} & Papers`,
      isDanger: true,
      onConfirm: async () => {
        setIsActionLoading(true);
        const { deletedUsers, deletedPapers } = await deleteUsersPermanentlyBulk(targetIds);
        if (deletedUsers > 0) {
          const idSet = new Set(targetIds);
          setRegisteredUsers((prev) => {
            const next = prev.filter((item) => !idSet.has(item.id));
            setTotalUsersCount(next.length);
            syncService.setExactSchoolCount(next.length);
            return next;
          });
          setSelectedIds((prev) => {
            const next = new Set(prev);
            targetIds.forEach((id) => next.delete(id));
            return next;
          });
          showToast(
            'success',
            `Deleted ${deletedUsers} school account${deletedUsers === 1 ? '' : 's'} and ${deletedPapers} saved paper${deletedPapers === 1 ? '' : 's'}.`
          );
        } else {
          showToast('error', 'Failed to delete selected school accounts.');
        }
        setIsActionLoading(false);
        setConfirmDialog(null);
      },
    });
  };

  const handleToggleBlock = (u: User) => {
    const nextStatus = !u.isBlocked;
    const actionLabel = nextStatus ? 'Block' : 'Unblock';
    setConfirmDialog({
      title: `${actionLabel} School Account`,
      message: `Do you want to ${actionLabel.toLowerCase()} "${u.name}"?`,
      confirmLabel: actionLabel,
      isDanger: nextStatus,
      onConfirm: async () => {
        setIsActionLoading(true);
        const success = await toggleUserBlock(u.id, nextStatus);
        if (success) {
          setRegisteredUsers((prev) =>
            prev.map((item) => (item.id === u.id ? { ...item, isBlocked: nextStatus } : item))
          );
          showToast('success', `${u.name} ${actionLabel.toLowerCase()}ed successfully.`);
        } else {
          showToast('error', `Failed to ${actionLabel.toLowerCase()} user.`);
        }
        setIsActionLoading(false);
        setConfirmDialog(null);
      },
    });
  };

  const handleResetPassword = async () => {
    if (!resettingUser || !newPassword) return;
    if (newPassword.length < 6) {
      showToast('error', 'Password must be at least 6 characters.');
      return;
    }

    setIsActionLoading(true);
    const success = await adminResetPassword(resettingUser.id, newPassword);
    if (success) {
      showToast('success', `Password for ${resettingUser.name} has been reset.`);
      setResettingUser(null);
      setNewPassword('');
    } else {
      showToast('error', 'Failed to reset password.');
    }
    setIsActionLoading(false);
  };

  const handleSaveEdit = async () => {
    if (!editingUser) return;
    setIsActionLoading(true);
    try {
      const normalizedUser: User = {
        ...editingUser,
        name: (editingUser.name || '').trim(),
        email: (editingUser.email || '').trim(),
        mobile: (editingUser.mobile || '').trim(),
      };
      await updateUser(normalizedUser);
      setRegisteredUsers((prev) => prev.map((u) => (u.id === normalizedUser.id ? normalizedUser : u)));
      showToast('success', 'School profile saved to database.');
      setEditingUser(null);
    } catch (e: any) {
      showToast('error', e?.message || 'Failed to save changes to database.');
    }
    setIsActionLoading(false);
  };

  const selectedCount = selectedIds.size;

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col font-sans transition-colors duration-300">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <button
            onClick={onBack}
            className="text-slate-600 hover:text-[#B0894F] flex items-center transition-colors font-semibold text-sm"
          >
            <ArrowLeft size={20} className="mr-1.5" />
            <span>Dashboard</span>
          </button>
          <div className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-wider flex items-center gap-2">
            <Users className="text-[#C29B61]" size={22} /> REGISTERED SCHOOLS
          </div>
          <div className="w-20" />
        </div>
      </header>

      <main className="flex-grow p-4 sm:p-8 max-w-7xl mx-auto w-full space-y-5">
        {toast && (
          <div
            className={`px-4 py-3 rounded-xl border text-sm font-semibold flex items-center justify-between shadow-sm animate-fadeIn ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <span>{toast.text}</span>
            <button onClick={() => setToast(null)} className="ml-4 opacity-70 hover:opacity-100">
              <X size={16} />
            </button>
          </div>
        )}

        {quotaExceeded && (
          <div className="px-4 py-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-amber-900">
                  Firebase Daily Quota Exceeded — Only Cached Schools Shown
                </p>
                <p className="text-amber-800 mt-0.5">
                  Your Firestore project (<strong>aplus-examgen</strong>) has reached its daily free read quota, so the database is temporarily returning <code>Quota exceeded</code>. Remaining Active Schools (3M), Paid Active, and 3-Day Free Demo accounts will load automatically once the quota resets (midnight Pacific) or after upgrading to the Firebase Blaze plan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors"
            >
              <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
              Retry Now
            </button>
          </div>
        )}

        {/* Top Filter, Search & Counters Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="flex items-center gap-2 flex-1 max-w-lg">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Search schools by name, email, phone or institute..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchTerm.trim().length >= 3 && filteredEntries.length === 0) {
                        handleDirectDbSearch();
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-300 text-[#0F172A] pl-10 pr-9 py-2.5 rounded-xl focus:bg-white focus:border-[#C29B61] focus:ring-2 focus:ring-[#C29B61]/20 outline-none transition-all text-sm"
                  />
                  <Search className="absolute left-3 top-3 text-slate-400" size={18} />
                  {searchTerm && (
                    <button
                      onClick={() => setSearchTerm('')}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 transition-colors p-0.5 rounded-full hover:bg-slate-200"
                      title="Clear search"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                {searchTerm.trim().length >= 3 && (
                  <button
                    type="button"
                    onClick={handleDirectDbSearch}
                    disabled={isSearchingDb}
                    className="px-3 py-2.5 rounded-xl bg-[#FBF9F5] hover:bg-[#F3ECE0] border border-[#E2D9C8] text-xs font-bold text-[#9E763B] whitespace-nowrap cursor-pointer disabled:opacity-60"
                    title="Search directly in Firestore by email, phone, or school name"
                  >
                    {isSearchingDb ? 'Finding...' : 'Find in DB'}
                  </button>
                )}
              </div>

              {/* Status Filter Dropdown: All / Inactive (3+ Months) / Active */}
              <div className="relative sm:w-64">
                <Filter className="absolute left-3 top-3 text-[#B0894F] pointer-events-none" size={16} />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as SchoolStatusFilter)}
                  aria-label="Filter schools by activity status"
                  className="w-full bg-slate-50 border border-slate-300 text-[#0F172A] font-semibold text-sm pl-9 pr-8 py-2.5 rounded-xl focus:bg-white focus:border-[#C29B61] focus:ring-2 focus:ring-[#C29B61]/20 outline-none transition-all cursor-pointer"
                >
                  <option value="ALL">All Schools ({isLoading ? totalUsersCount : registeredUsers.length})</option>
                  <option value="INACTIVE">Inactive 3+ Months ({inactiveCount})</option>
                  <option value="ACTIVE">Active Schools ({activeCount})</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4">
              <div className="text-xs text-slate-600 font-semibold flex items-center gap-3 tabular-nums">
                <span>
                  Active: <strong className="text-emerald-700 font-bold">{activeCount}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  Inactive (3m+): <strong className="text-rose-700 font-bold">{inactiveCount}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  Showing: <strong className="text-[#0F172A] font-bold">{filteredEntries.length}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleToggleAutoPurge}
                  disabled={isActionLoading}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-all ${
                    isAutoPurgeEnabled
                      ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 shadow-sm'
                      : 'bg-slate-50 text-slate-600 border-slate-300 hover:bg-slate-100'
                  }`}
                  title="When enabled, any school inactive for 3+ months (90 days) will be automatically deleted along with all their saved papers upon detection"
                >
                  <Zap
                    size={14}
                    className={isAutoPurgeEnabled ? 'text-rose-600 fill-rose-600' : 'text-slate-400'}
                  />
                  <span>Auto-Delete (90d): {isAutoPurgeEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  onClick={handleRefresh}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#94703C] bg-[#FBF6EE] hover:bg-[#F5EAD8] border border-[#E6D5B8] rounded-xl transition-colors"
                  title="Refresh school activity & list"
                >
                  <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>
            </div>
          </div>

          {/* Selection & Bulk Delete Action Bar */}
          {!isLoading && (selectedCount > 0 || statusFilter === 'INACTIVE') && (
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
                {selectedCount > 0 ? (
                  <span className="text-[#0F172A] font-bold tabular-nums">
                    {selectedCount} school{selectedCount === 1 ? '' : 's'} selected
                  </span>
                ) : (
                  <span className="text-rose-700 flex items-center gap-1.5">
                    <Clock size={14} />
                    Schools shown below have no login or paper activity in the last 3 months (90 days).
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {filteredEntries.length > 0 && (
                  <button
                    onClick={allFilteredSelected ? clearSelection : selectAllFiltered}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    {allFilteredSelected ? 'Deselect All' : `Select All (${filteredEntries.length})`}
                  </button>
                )}

                {selectedCount > 0 && (
                  <>
                    <button
                      onClick={clearSelection}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
                    >
                      Clear
                    </button>
                    <button
                      onClick={() =>
                        handleBulkDelete(
                          Array.from(selectedIds),
                          `${selectedCount} selected school${selectedCount === 1 ? '' : 's'}`
                        )
                      }
                      disabled={isActionLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-red-600 hover:bg-red-700 text-white shadow-sm transition-colors disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                      Delete Selected ({selectedCount})
                    </button>
                  </>
                )}

                {(statusFilter === 'INACTIVE' || inactiveUserIds.length > 0) && (
                  <button
                    onClick={() =>
                      handleBulkDelete(
                        inactiveUserIds,
                        `all ${inactiveUserIds.length} inactive schools (3+ months)`
                      )
                    }
                    disabled={isActionLoading || inactiveUserIds.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-rose-700 hover:bg-rose-800 text-white shadow-sm transition-colors disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    Auto-Delete All Inactive ({inactiveUserIds.length})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="bg-white border border-slate-200 rounded-2xl text-center py-20 px-6 flex flex-col items-center gap-4 shadow-sm">
            <div className="relative flex items-center justify-center">
              <div className="w-16 h-16 rounded-full border-4 border-slate-200 border-t-[#C29B61] animate-spin" />
              <School className="absolute text-[#C29B61]" size={24} />
            </div>
            <div className="space-y-1.5">
              <p className="text-[#0F172A] font-extrabold uppercase tracking-widest text-sm">
                Loading All Registered Schools...
              </p>
              <p className="text-slate-500 text-xs">
                Checking school accounts and 90-day paper activity...
              </p>
            </div>
          </div>
        ) : (
          <div className="animate-fadeIn">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              {filteredEntries.length === 0 ? (
                <div className="p-16 text-center text-slate-500">
                  {searchTerm.trim() ? (
                    <>
                      <p className="italic mb-2 text-slate-600">No schools match "{searchTerm}".</p>
                      <button
                        onClick={() => setSearchTerm('')}
                        className="text-xs text-[#B0894F] hover:text-[#94703C] font-semibold underline underline-offset-4"
                      >
                        Clear search filter
                      </button>
                    </>
                  ) : statusFilter === 'INACTIVE' ? (
                    <div className="max-w-md mx-auto space-y-2">
                      <UserCheck size={42} className="mx-auto text-emerald-600 opacity-75 mb-2" />
                      <p className="font-bold text-[#0F172A]">No 3-Month Inactive Schools Found</p>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Every registered school has logged in, registered, or generated/saved a paper within the last 90 days.
                      </p>
                      <button
                        onClick={() => setStatusFilter('ALL')}
                        className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-[#FBF6EE] hover:bg-[#F5EAD8] text-[#94703C] text-xs font-bold rounded-lg border border-[#E6D5B8]"
                      >
                        Show All Schools
                      </button>
                    </div>
                  ) : (
                    <div className="max-w-md mx-auto space-y-3">
                      <Users size={48} className="mx-auto text-slate-300 mb-2" />
                      <p className="font-bold text-[#0F172A]">No registered schools found.</p>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Unable to load school directory from cloud database. Click reload to try fetching again.
                      </p>
                      <button
                        onClick={handleRefresh}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FBF6EE] hover:bg-[#F5EAD8] text-[#94703C] text-xs font-bold rounded-lg transition-colors border border-[#E6D5B8]"
                      >
                        <RefreshCw size={14} /> Try Reloading
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm text-slate-600">
                    <thead className="bg-slate-50 text-[#94703C] uppercase text-xs font-bold border-b border-slate-200">
                      <tr>
                        <th className="pl-5 pr-2 py-3.5 w-10">
                          <button
                            onClick={toggleSelectAllFiltered}
                            className="text-slate-500 hover:text-[#B0894F] flex items-center"
                            title={allFilteredSelected ? 'Deselect all visible' : 'Select all visible'}
                          >
                            {allFilteredSelected ? (
                              <CheckSquare size={18} className="text-[#B0894F]" />
                            ) : (
                              <Square size={18} />
                            )}
                          </button>
                        </th>
                        <th className="px-4 py-3.5">Name / Institute</th>
                        <th className="px-4 py-3.5">Contact Details</th>
                        <th className="px-4 py-3.5">Location</th>
                        <th className="px-4 py-3.5">Activity (90d)</th>
                        <th className="px-4 py-3.5 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredEntries.slice(0, visibleLimit).map((entry, idx) => {
                        const u = entry.user;
                        const isSelected = selectedIds.has(u.id);
                        return (
                          <tr
                            key={u.id || idx}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-[#FBF6EE]/70'
                                : u.isBlocked
                                ? 'bg-red-50/50'
                                : entry.isInactive3Months
                                ? 'bg-rose-50/30 hover:bg-rose-50/60'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="pl-5 pr-2 py-4 align-top">
                              <button
                                onClick={() => toggleSelectOne(u.id)}
                                className="mt-1 text-slate-400 hover:text-[#B0894F] flex items-center"
                                aria-label={`Select ${u.name}`}
                              >
                                {isSelected ? (
                                  <CheckSquare size={18} className="text-[#B0894F]" />
                                ) : (
                                  <Square size={18} />
                                )}
                              </button>
                            </td>
                            <td className="px-4 py-4">
                              <div
                                className={`font-bold text-[#0F172A] text-sm flex items-center gap-2 ${
                                  u.isBlocked ? 'text-slate-400 line-through' : ''
                                }`}
                              >
                                <span>{u.name}</span>
                                {u.isBlocked && (
                                  <span className="text-[10px] font-bold uppercase text-red-700 no-underline">
                                    [Blocked]
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                                <School size={12} className="text-[#C29B61] shrink-0" />
                                <span>{u.instituteProfile?.instituteName || 'Profile not setup'}</span>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex items-center gap-2 text-xs text-slate-700 mb-1">
                                <Mail size={12} className="text-[#C29B61] shrink-0" />
                                <span className="break-all">{u.email}</span>
                              </div>
                              <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                                <Phone size={12} className="text-[#C29B61] shrink-0" />
                                <span>{u.mobile}</span>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <span className="text-xs font-medium text-slate-700">
                                {u.instituteProfile?.city || 'Unknown City'}
                              </span>
                            </td>
                            <td className="px-4 py-4 tabular-nums">
                              <div className="flex flex-col gap-0.5 text-xs">
                                <span
                                  className={`font-bold ${
                                    entry.isInactive3Months ? 'text-rose-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {entry.isInactive3Months ? 'Inactive 90d+' : 'Active'}
                                </span>
                                <span className="text-slate-600">
                                  Last: {formatShortDate(entry.effectiveLastActiveAt)}
                                  {entry.effectiveLastActiveAt > 0
                                    ? ` (${formatDaysAgo(entry.effectiveLastActiveAt)})`
                                    : ''}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  Joined: {formatShortDate(u.createdAt)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => setEditingUser(u)}
                                  className="p-1.5 bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white rounded-lg transition-all border border-blue-200"
                                  title="Edit Profile"
                                >
                                  <Edit size={15} />
                                </button>
                                <button
                                  onClick={() => setResettingUser(u)}
                                  className="p-1.5 bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white rounded-lg transition-all border border-amber-200"
                                  title="Reset Password"
                                >
                                  <Key size={15} />
                                </button>
                                <button
                                  onClick={() => handleToggleBlock(u)}
                                  className={`p-1.5 rounded-lg transition-all border ${
                                    u.isBlocked
                                      ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-600 hover:text-white border-emerald-200'
                                      : 'bg-orange-50 text-orange-600 hover:bg-orange-600 hover:text-white border-orange-200'
                                  }`}
                                  title={u.isBlocked ? 'Unblock User' : 'Block User'}
                                >
                                  {u.isBlocked ? <UserCheck size={15} /> : <Ban size={15} />}
                                </button>
                                <button
                                  onClick={() => handleDelete(u)}
                                  className="p-1.5 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white rounded-lg transition-all border border-red-200"
                                  title="Delete Account & Saved Papers Permanently"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {hasMoreInDb && (
                    <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex justify-center">
                      <button
                        type="button"
                        onClick={handleLoadMoreSchoolsFromDb}
                        disabled={isLoadingMoreDb}
                        className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw size={13} className={isLoadingMoreDb ? 'animate-spin' : ''} />
                        <span>{isLoadingMoreDb ? 'Loading More Schools...' : 'Load More Schools from Database'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* In-App Confirmation Modal (Safe inside iFrame preview) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-md shadow-2xl animate-scaleIn">
            <div className="flex items-start gap-3 mb-4">
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  confirmDialog.isDanger
                    ? 'bg-red-50 text-red-600 border border-red-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#0F172A]">{confirmDialog.title}</h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{confirmDialog.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                type="button"
                disabled={isActionLoading}
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isActionLoading}
                onClick={confirmDialog.onConfirm}
                className={`px-4 py-2 text-sm font-bold rounded-xl text-white transition-colors disabled:opacity-50 ${
                  confirmDialog.isDanger
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#B0894F] hover:bg-[#94703C]'
                }`}
              >
                {isActionLoading ? 'Processing...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-lg shadow-2xl animate-scaleIn">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-extrabold text-[#0F172A] uppercase tracking-wider">Edit School Profile</h3>
              <button onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-[#0F172A]">
                <X size={24} />
              </button>
            </div>
            <div className="space-y-4">
              <Input
                label="Full Name"
                value={editingUser.name}
                onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
              />
              <Input
                label="Email Address"
                type="email"
                value={editingUser.email}
                onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
              />
              <Input
                label="Mobile Number"
                value={editingUser.mobile}
                onChange={(e) => setEditingUser({ ...editingUser, mobile: e.target.value })}
              />
              <div className="border-t border-slate-200 pt-4">
                <p className="text-[10px] text-slate-500 font-bold uppercase mb-2">Institute Information</p>
                <Input
                  label="Institute Name"
                  value={editingUser.instituteProfile?.instituteName || ''}
                  onChange={(e) =>
                    setEditingUser({
                      ...editingUser,
                      instituteProfile: {
                        instituteType: 'School',
                        address: '',
                        city: '',
                        contactNumber: editingUser.mobile || '',
                        showLogoOnPapers: true,
                        showContactOnPapers: true,
                        saveAsDefault: true,
                        ...(editingUser.instituteProfile || {}),
                        instituteName: e.target.value,
                      },
                    })
                  }
                />
                <Input
                  label="City"
                  value={editingUser.instituteProfile?.city || ''}
                  onChange={(e) =>
                    setEditingUser({
                      ...editingUser,
                      instituteProfile: {
                        instituteName: '',
                        instituteType: 'School',
                        address: '',
                        contactNumber: editingUser.mobile || '',
                        showLogoOnPapers: true,
                        showContactOnPapers: true,
                        saveAsDefault: true,
                        ...(editingUser.instituteProfile || {}),
                        city: e.target.value,
                      },
                    })
                  }
                />
              </div>
            </div>
            <div className="flex gap-3 mt-8">
              <Button variant="secondary" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
              <Button onClick={handleSaveEdit} isLoading={isActionLoading}>
                <Save size={18} className="mr-2" /> Save Changes
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resettingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-sm shadow-2xl animate-scaleIn">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-amber-50 text-amber-700 rounded-full flex items-center justify-center mx-auto mb-4 border border-amber-200">
                <Key size={32} />
              </div>
              <h3 className="text-xl font-extrabold text-[#0F172A] uppercase">Reset Password</h3>
              <p className="text-xs text-slate-500 mt-1">
                For: <span className="text-[#B0894F] font-bold">{resettingUser.name}</span>
              </p>
            </div>
            <Input
              label="New Password"
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              autoFocus
            />
            <p className="text-[10px] text-slate-500 italic mt-2">
              Note: Inform the user of their new password after resetting.
            </p>
            <div className="flex gap-3 mt-8">
              <Button
                variant="secondary"
                onClick={() => {
                  setResettingUser(null);
                  setNewPassword('');
                }}
              >
                Cancel
              </Button>
              <Button onClick={handleResetPassword} isLoading={isActionLoading}>
                Reset Password
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
