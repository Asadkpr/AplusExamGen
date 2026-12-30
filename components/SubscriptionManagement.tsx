import React, { useState, useEffect, useMemo } from 'react';
import { User, SubscriptionPlanStatus, UserSubscription } from '../types';
import {
  getActiveSubscriptionUsers,
  getCachedActiveUsers3MSync,
  findUserByIdentifier,
  loadMoreSchoolsFromDb,
  isQuotaExceededError,
} from '../services/authService';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  evaluateUserAccess,
  updateUserSubscription,
  resetUserPaperUsage,
  getDefaultJuneSessionExpiryMs,
  getThreeDayTrialExpiryMs,
  syncTrialRolloutAnchor,
  grantThreeDayTrialToAllUnpaidUsers,
  formatExpiryInputValue,
  parseDateInputToEndOfDayMs,
  formatDisplayDate,
  isAdminAccount,
  DEMO_DAILY_PAPER_LIMIT,
  ADMIN_WHATSAPP_DISPLAY,
} from '../services/subscriptionService';
import {
  ArrowLeft,
  Crown,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  Users,
  MessageCircle,
  Sliders,
  X,
  RotateCcw,
  Calendar,
  BookOpen,
  AlertCircle,
  Infinity as InfinityIcon,
} from 'lucide-react';

interface SubscriptionManagementProps {
  user: User;
  onBack: () => void;
}

type StatusFilter = 'ALL' | 'PAID' | 'TRIAL' | 'EXPIRED_LOCKED';

interface WhatsAppPlanMessageOptions {
  phone?: string;
  userName?: string;
  schoolName?: string;
  planName?: string;
  expiresAt?: number | null;
  durationMonths?: number;
  dailyPaperLimit?: number;
  status?: SubscriptionPlanStatus;
}

const formatWhatsAppDirectLink = ({
  phone,
  userName,
  schoolName,
  planName,
  expiresAt,
  durationMonths,
  dailyPaperLimit,
  status = 'paid',
}: WhatsAppPlanMessageOptions): string | null => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  let intl = digits;
  if (digits.startsWith('0') && digits.length === 11) {
    intl = `92${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('3')) {
    intl = `92${digits}`;
  } else if (digits.startsWith('0092')) {
    intl = digits.slice(2);
  }

  const displaySchool =
    (schoolName && schoolName.trim()) ||
    (userName && userName.trim()) ||
    'Respected School / Institute';

  const resolvedPlanName =
    (planName && planName.trim()) ||
    (status === 'paid'
      ? durationMonths && durationMonths > 0
        ? `${durationMonths}-Month Paid Plan`
        : 'Paid Session Plan'
      : status === 'trial'
        ? '3-Day Free Trial'
        : 'Subscription Plan');

  const expiryLabel =
    expiresAt === null || expiresAt === undefined
      ? 'Unlimited Validity (No Expiry)'
      : formatDisplayDate(expiresAt);

  const monthPhrase =
    durationMonths && durationMonths > 0
      ? `for ${durationMonths} ${durationMonths === 1 ? 'Month' : 'Months'} (valid until *${expiryLabel}*)`
      : `valid until *${expiryLabel}*`;

  const limitLine =
    dailyPaperLimit && dailyPaperLimit > 0
      ? `• Daily Limit: Up to ${dailyPaperLimit} papers per day`
      : '• Paper Generation: Unlimited papers for all classes and subjects';

  const messageLines = [
    'Assalam-o-Alaikum,',
    `*${displaySchool}*`,
    '',
    'Welcome to *APLUS ExamGen*!',
    '',
    '*Subscription Plan Details:*',
    `• Plan: *${resolvedPlanName}*`,
    `• Valid Till: *${expiryLabel}*`,
    limitLine,
    '',
    `Your subscription access is active ${monthPhrase}. You can now easily generate papers for your school up to *${expiryLabel}*.`,
    '',
    'Thank you for choosing *APLUS ExamGen*!',
  ];

  return `https://wa.me/${intl}?text=${encodeURIComponent(messageLines.join('\n'))}`;
};

const formatLastActiveLabel = (ms?: number): string => {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return 'Active recently';
  const diffDays = Math.max(0, Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000)));
  if (diffDays === 0) return 'Active Today';
  if (diffDays === 1) return 'Active Yesterday';
  if (diffDays < 30) return `Active ${diffDays}d ago`;
  const months = Math.floor(diffDays / 30);
  return `Active ${months}mo ago`;
};

export const SubscriptionManagement: React.FC<SubscriptionManagementProps> = ({ user, onBack }) => {
  const [users, setUsers] = useState<User[]>(() => {
    return getCachedActiveUsers3MSync().filter((u) => !isAdminAccount(u));
  });
  const [activityMap, setActivityMap] = useState<Record<string, number>>({});
  const [visibleLimit, setVisibleLimit] = useState<number>(100);
  const [isLoading, setIsLoading] = useState<boolean>(() => getCachedActiveUsers3MSync().length === 0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [hasMoreInDb, setHasMoreInDb] = useState(false);
  const [lastDbDoc, setLastDbDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [isLoadingMoreDb, setIsLoadingMoreDb] = useState(false);
  const [isGrantingBulkTrial, setIsGrantingBulkTrial] = useState(false);
  const [isSearchingDb, setIsSearchingDb] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [showInstructions, setShowInstructions] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modal State
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editStatus, setEditStatus] = useState<SubscriptionPlanStatus>('paid');
  const [editPlanName, setEditPlanName] = useState('Session Plan (Till 30 June)');
  const [editNoExpiry, setEditNoExpiry] = useState(false);
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [editDurationMonths, setEditDurationMonths] = useState<number | ''>('');
  const [editChargedPrice, setEditChargedPrice] = useState('');
  const [editDailyUnlimited, setEditDailyUnlimited] = useState(true);
  const [editDailyLimit, setEditDailyLimit] = useState<number>(20);
  const [editMonthlyUnlimited, setEditMonthlyUnlimited] = useState(true);
  const [editMonthlyLimit, setEditMonthlyLimit] = useState<number>(200);
  const [editAdminNote, setEditAdminNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResettingUsage, setIsResettingUsage] = useState(false);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  const loadUsers = async (forceRefresh: boolean = false) => {
    if (forceRefresh) setIsRefreshing(true);
    else if (users.length === 0) setIsLoading(true);

    try {
      await syncTrialRolloutAnchor();
      const {
        users: activeList,
        activityMap: recentMap,
        quotaExceeded: isQuota,
        hasMore,
        lastDoc,
      } = await getActiveSubscriptionUsers(forceRefresh);
      const nonAdminUsers = (activeList || []).filter((u) => u && !isAdminAccount(u));
      setQuotaExceeded(Boolean(isQuota));
      setHasMoreInDb(Boolean(hasMore));
      setLastDbDoc(lastDoc || null);
      if (!isQuota) {
        if (nonAdminUsers.length > 0 || forceRefresh) {
          setUsers(nonAdminUsers);
        }
      } else if (nonAdminUsers.length > users.length) {
        setUsers(nonAdminUsers);
      }
      if (recentMap && Object.keys(recentMap).length > 0) {
        setActivityMap(recentMap);
      }
    } catch (err) {
      console.error('Failed to load schools for Paid Users Setup:', err);
      showToast('error', 'Could not sync latest schools. Showing cached data.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleLoadMoreFromDb = async () => {
    if (isLoadingMoreDb || !hasMoreInDb) return;
    setIsLoadingMoreDb(true);
    try {
      const page = await loadMoreSchoolsFromDb(lastDbDoc, 250);
      if (page.quotaExceeded) {
        setQuotaExceeded(true);
        showToast('error', 'Firebase daily read quota exceeded. Please try again after quota resets.');
        return;
      }
      const incoming = (page.users || []).filter((u) => u && !isAdminAccount(u));
      if (incoming.length > 0) {
        setUsers((prev) => {
          const map = new Map<string, User>();
          prev.forEach((u) => map.set(u.id, u));
          incoming.forEach((u) => {
            if (!map.has(u.id)) map.set(u.id, u);
          });
          return Array.from(map.values());
        });
        setVisibleLimit((prev) => prev + incoming.length);
      }
      setLastDbDoc(page.lastDoc);
      setHasMoreInDb(page.hasMore);
    } catch (_) {
      showToast('error', 'Could not load more schools from database.');
    } finally {
      setIsLoadingMoreDb(false);
    }
  };

  const handleGrantThreeDayTrialToAllUnpaid = async () => {
    if (isGrantingBulkTrial) return;
    setIsGrantingBulkTrial(true);
    try {
      const { updatedCount, trialSubscription } = await grantThreeDayTrialToAllUnpaidUsers(
        users,
        user.email || 'Admin'
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.subscription?.status === 'paid' || u.subscription?.status === 'revoked'
            ? u
            : { ...u, subscription: trialSubscription }
        )
      );
      showToast(
        'success',
        `3-Day Free Trial (Today, Tomorrow & Day After Tomorrow, valid till ${formatDisplayDate(
          trialSubscription.expiresAt
        )}) granted to ${updatedCount} unpaid active schools. Paid accounts remain unchanged.`
      );
    } catch (_) {
      showToast('error', 'Could not grant 3-day trial to unpaid accounts. Please try again.');
    } finally {
      setIsGrantingBulkTrial(false);
    }
  };

  const handleDirectDatabaseLookup = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setIsSearchingDb(true);
    try {
      const matched = await findUserByIdentifier(q, { throwOnQuota: true });
      if (matched?.user && !isAdminAccount(matched.user)) {
        const foundUser = matched.user;
        setUsers((prev) => {
          const exists = prev.some((u) => u.id === foundUser.id);
          if (exists) {
            return prev.map((u) => (u.id === foundUser.id ? foundUser : u));
          }
          return [foundUser, ...prev];
        });
        setStatusFilter('ALL');
        showToast('success', `Found account: ${foundUser.instituteProfile?.instituteName || foundUser.name}`);
      } else {
        showToast('error', `No account found matching "${q}". Try exact email or mobile number.`);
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

  useEffect(() => {
    loadUsers(false);
  }, []);

  useEffect(() => {
    if (searchQuery.trim() || statusFilter !== 'ALL') {
      setVisibleLimit(Math.max(250, users.length));
    } else {
      setVisibleLimit(250);
    }
  }, [searchQuery, statusFilter, users.length]);

  const evaluatedUsers = useMemo(() => {
    return users.map((u) => ({
      user: u,
      evalData: evaluateUserAccess(u),
    }));
  }, [users]);

  const stats = useMemo(() => {
    let paidActive = 0;
    let trialActive = 0;
    let expiredOrLocked = 0;
    evaluatedUsers.forEach(({ evalData }) => {
      if (
        evalData.state === 'paid_active' ||
        ((evalData.state === 'daily_limit_reached' || evalData.state === 'monthly_limit_reached') &&
          evalData.subscription.status === 'paid')
      ) {
        paidActive++;
      } else if (
        evalData.state === 'trial_active' ||
        (evalData.state === 'daily_limit_reached' && evalData.subscription.status === 'trial')
      ) {
        trialActive++;
      } else {
        expiredOrLocked++;
      }
    });
    return {
      total: evaluatedUsers.length,
      paidActive,
      trialActive,
      expiredOrLocked,
    };
  }, [evaluatedUsers]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedUsers.filter(({ user: u, evalData }) => {
      const isPaidGroup =
        evalData.state === 'paid_active' ||
        ((evalData.state === 'daily_limit_reached' || evalData.state === 'monthly_limit_reached') &&
          evalData.subscription.status === 'paid');
      const isTrialGroup =
        evalData.state === 'trial_active' ||
        (evalData.state === 'daily_limit_reached' && evalData.subscription.status === 'trial');
      const isExpiredLockedGroup = !isPaidGroup && !isTrialGroup;

      if (statusFilter === 'PAID' && !isPaidGroup) return false;
      if (statusFilter === 'TRIAL' && !isTrialGroup) return false;
      if (statusFilter === 'EXPIRED_LOCKED' && !isExpiredLockedGroup) return false;

      if (!q) return true;
      const haystack = [
        u.name,
        u.email,
        u.mobile,
        u.whatsapp,
        u.instituteProfile?.instituteName,
        u.instituteProfile?.contactNumber,
        evalData.subscription.planName,
        evalData.subscription.chargedPrice,
        evalData.subscription.adminNote,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [evaluatedUsers, searchQuery, statusFilter]);

  // Automatically look up in Firestore when admin types an email/phone/name not yet in local list
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 4 || filteredUsers.length > 0 || isSearchingDb) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const matched = await findUserByIdentifier(q);
        if (!cancelled && matched?.user && !isAdminAccount(matched.user)) {
          const foundUser = matched.user;
          setUsers((prev) => {
            const exists = prev.some((u) => u.id === foundUser.id);
            if (exists) {
              return prev.map((u) => (u.id === foundUser.id ? foundUser : u));
            }
            return [foundUser, ...prev];
          });
        }
      } catch (_) {}
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, filteredUsers.length]);

  const openManageModal = (targetUser: User, quickGrantPaid: boolean = false) => {
    const evalData = evaluateUserAccess(targetUser);
    const currentSub = evalData.subscription;
    setEditingUser(targetUser);

    if (quickGrantPaid || currentSub.status !== 'paid') {
      if (quickGrantPaid) {
        const defaultJuneMs = getDefaultJuneSessionExpiryMs();
        setEditStatus('paid');
        setEditPlanName('Session Plan (Till 30 June)');
        setEditNoExpiry(false);
        setEditExpiryDate(formatExpiryInputValue(defaultJuneMs));
        setEditDurationMonths(currentSub.durationMonths || '');
        setEditChargedPrice(currentSub.chargedPrice || '');
        setEditDailyUnlimited(true);
        setEditDailyLimit(20);
        setEditMonthlyUnlimited(true);
        setEditMonthlyLimit(200);
        setEditAdminNote(currentSub.adminNote || '');
        return;
      }
    }

    setEditStatus(currentSub.status);
    setEditPlanName(
      currentSub.planName ||
        (currentSub.status === 'paid'
          ? 'Session Plan (Till 30 June)'
          : currentSub.status === 'trial'
            ? '3-Day Free Trial'
            : 'Access Revoked')
    );

    if (currentSub.expiresAt === null) {
      setEditNoExpiry(true);
      setEditExpiryDate(formatExpiryInputValue(getDefaultJuneSessionExpiryMs()));
    } else {
      setEditNoExpiry(false);
      setEditExpiryDate(formatExpiryInputValue(currentSub.expiresAt));
    }

    setEditDurationMonths(currentSub.durationMonths || '');
    setEditChargedPrice(currentSub.chargedPrice || '');

    const dLimit = Number(currentSub.dailyPaperLimit || 0);
    setEditDailyUnlimited(dLimit <= 0);
    setEditDailyLimit(dLimit > 0 ? dLimit : 20);

    const mLimit = Number(currentSub.monthlyPaperLimit || 0);
    setEditMonthlyUnlimited(mLimit <= 0);
    setEditMonthlyLimit(mLimit > 0 ? mLimit : 200);

    setEditAdminNote(currentSub.adminNote || '');
  };

  const handleStatusChangeInModal = (nextStatus: SubscriptionPlanStatus) => {
    setEditStatus(nextStatus);
    if (nextStatus === 'paid') {
      if (
        !editPlanName ||
        editPlanName.toLowerCase().includes('demo') ||
        editPlanName.toLowerCase().includes('trial') ||
        editPlanName.toLowerCase().includes('revoked')
      ) {
        setEditPlanName('Session Plan (Till 30 June)');
      }
      // If current expiry is already passed or less than 7 days away, default to 30 June
      const currentExpiryMs = parseDateInputToEndOfDayMs(editExpiryDate);
      if (!editNoExpiry && (!currentExpiryMs || currentExpiryMs < Date.now() + 7 * 24 * 60 * 60 * 1000)) {
        setEditExpiryDate(formatExpiryInputValue(getDefaultJuneSessionExpiryMs()));
      }
      if (!editDailyUnlimited && editDailyLimit === DEMO_DAILY_PAPER_LIMIT) {
        setEditDailyUnlimited(true);
      }
    } else if (nextStatus === 'trial') {
      setEditPlanName('3-Day Free Trial');
      setEditNoExpiry(false);
      setEditDurationMonths('');
      const threeDayTrialEndMs = getThreeDayTrialExpiryMs(Date.now());
      setEditExpiryDate(formatExpiryInputValue(threeDayTrialEndMs));
      setEditDailyUnlimited(false);
      setEditDailyLimit(DEMO_DAILY_PAPER_LIMIT);
      setEditMonthlyUnlimited(true);
    } else {
      setEditPlanName('Access Revoked');
    }
  };

  const applyMonthsDuration = (months: number) => {
    if (!Number.isFinite(months) || months <= 0) return;
    const cleanMonths = Math.max(1, Math.min(60, Math.floor(months)));
    setEditNoExpiry(false);
    setEditDurationMonths(cleanMonths);
    const d = new Date();
    d.setMonth(d.getMonth() + cleanMonths);
    const endOfDayMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
    setEditExpiryDate(formatExpiryInputValue(endOfDayMs));
    if (editStatus === 'paid') {
      setEditPlanName(
        cleanMonths === 12
          ? '1-Year Paid Plan'
          : `${cleanMonths}-Month Paid Plan (Till ${formatDisplayDate(endOfDayMs)})`
      );
    }
  };

  const applyExpiryPreset = (preset: '1m' | '2m' | '3m' | '6m' | '7m' | '1y' | 'june30' | 'none') => {
    if (preset === 'none') {
      setEditNoExpiry(true);
      setEditDurationMonths('');
      return;
    }
    setEditNoExpiry(false);
    if (preset === 'june30') {
      setEditDurationMonths('');
      setEditExpiryDate(formatExpiryInputValue(getDefaultJuneSessionExpiryMs()));
      if (editStatus === 'paid') setEditPlanName('Session Plan (Till 30 June)');
      return;
    }
    if (preset === '1m') return applyMonthsDuration(1);
    if (preset === '2m') return applyMonthsDuration(2);
    if (preset === '3m') return applyMonthsDuration(3);
    if (preset === '6m') return applyMonthsDuration(6);
    if (preset === '7m') return applyMonthsDuration(7);
    if (preset === '1y') return applyMonthsDuration(12);
  };

  const handleSaveSubscription = async () => {
    if (!editingUser) return;
    setIsSaving(true);
    try {
      const expiresAtMs = editNoExpiry
        ? null
        : parseDateInputToEndOfDayMs(editExpiryDate) ?? getDefaultJuneSessionExpiryMs();

      const dailyPaperLimit = editDailyUnlimited
        ? 0
        : Math.max(1, Math.floor(Number(editDailyLimit) || 1));
      const monthlyPaperLimit = editMonthlyUnlimited
        ? 0
        : Math.max(1, Math.floor(Number(editMonthlyLimit) || 1));

      const nextSub: UserSubscription = {
        status: editStatus,
        planName:
          editPlanName.trim() ||
          (editStatus === 'paid'
            ? 'Paid Session Plan'
            : editStatus === 'trial'
              ? '3-Day Free Trial'
              : 'Access Revoked'),
        startedAt: editingUser.subscription?.startedAt || Date.now(),
        expiresAt: editStatus === 'revoked' ? editingUser.subscription?.expiresAt ?? null : expiresAtMs,
        dailyPaperLimit,
        monthlyPaperLimit,
        chargedPrice: editChargedPrice.trim() || undefined,
        durationMonths:
          typeof editDurationMonths === 'number' && editDurationMonths > 0
            ? editDurationMonths
            : undefined,
        updatedAt: Date.now(),
        updatedBy: user.email || 'Admin',
        adminNote: editAdminNote.trim() || undefined,
      };

      const ok = await updateUserSubscription(editingUser.id, nextSub);
      if (!ok) {
        showToast('error', 'Could not save subscription changes. Please try again.');
        return;
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === editingUser.id ? { ...u, subscription: nextSub } : u))
      );
      showToast(
        'success',
        `Updated access for ${editingUser.instituteProfile?.instituteName || editingUser.name} (${nextSub.status.toUpperCase()}).`
      );
      setEditingUser(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetUsage = async (scope: 'daily' | 'monthly') => {
    if (!editingUser) return;
    setIsResettingUsage(true);
    try {
      const updatedUsage = await resetUserPaperUsage(editingUser.id, scope);
      if (updatedUsage) {
        setUsers((prev) =>
          prev.map((u) => (u.id === editingUser.id ? { ...u, paperUsage: updatedUsage } : u))
        );
        setEditingUser((prev) => (prev ? { ...prev, paperUsage: updatedUsage } : prev));
        showToast(
          'success',
          scope === 'daily'
            ? "Today's paper generation count has been reset to 0."
            : "This month's paper generation count has been reset to 0."
        );
      } else {
        showToast('error', 'Failed to reset paper usage counter.');
      }
    } finally {
      setIsResettingUsage(false);
    }
  };

  const renderStatusBadge = (u: User) => {
    const evalData = evaluateUserAccess(u);
    switch (evalData.state) {
      case 'paid_active':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={13} />
            <span>PAID ACTIVE</span>
          </span>
        );
      case 'trial_active':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#FBF6EE] text-[#9E763B] border border-[#E6D5B8]">
            <Clock size={13} />
            <span>
              3-DAY TRIAL · {evalData.daysRemaining ?? 0}d left
            </span>
          </span>
        );
      case 'daily_limit_reached':
      case 'monthly_limit_reached':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <AlertCircle size={13} />
            <span>
              {evalData.subscription.status === 'paid' ? 'PAID' : 'TRIAL'} · LIMIT REACHED
            </span>
          </span>
        );
      case 'trial_expired':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
            <Lock size={13} />
            <span>TRIAL EXPIRED</span>
          </span>
        );
      case 'paid_expired':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
            <Lock size={13} />
            <span>PLAN EXPIRED</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
            <Lock size={13} />
            <span>LOCKED / REVOKED</span>
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F172A] flex flex-col font-sans">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB] shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
              title="Back to Dashboard"
            >
              <ArrowLeft size={20} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-[#C29B61] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Crown size={19} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight truncate">
                Paid Users Setup
              </h1>
              <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
                Manage 3-Day Free Trials, Manual WhatsApp Paid Activations &amp; Paper Generation Limits
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGrantThreeDayTrialToAllUnpaid}
              disabled={isGrantingBulkTrial}
              className="px-3 py-2 rounded-lg bg-[#C29B61] hover:bg-[#B0894F] text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
              title="Grant 3-Day Free Trial (Today, Tomorrow & Day After Tomorrow) to all unpaid active schools"
            >
              <Clock size={14} className={isGrantingBulkTrial ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">
                {isGrantingBulkTrial ? 'Granting 3-Day Trial...' : 'Grant 3-Day Trial (Unpaid)'}
              </span>
              <span className="sm:hidden">3-Day Trial</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInstructions((prev) => !prev)}
              className="px-3 py-2 rounded-lg bg-[#FBF9F5] hover:bg-[#F3ECE0] border border-[#E6D5B8] text-[#9E763B] font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <BookOpen size={14} />
              <span className="hidden sm:inline">{showInstructions ? 'Hide Guide' : 'Admin Guide'}</span>
            </button>
            <button
              type="button"
              onClick={() => loadUsers(true)}
              disabled={isRefreshing}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] font-semibold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin text-[#C29B61]' : 'text-[#475569]'} />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6 flex-1">
        {/* Toast Banner */}
        {toast && (
          <div
            className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-3 shadow-sm ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
              {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Admin Instructions Panel (In Clear Detailed English as requested) */}
        {showInstructions && (
          <section className="bg-white border border-[#E6D5B8] rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FBF6EE] border border-[#E6D5B8] text-[#B58B4C] flex items-center justify-center shrink-0">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#0F172A]">
                    Admin Guide: How to Verify Payments &amp; Grant Paid Access
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Step-by-step instructions for managing 3-Day Free Trials, Paid Session Plans, and Daily/Monthly Paper Limits
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="text-xs font-semibold text-[#64748B] hover:text-[#0F172A] px-2 py-1 rounded-lg hover:bg-[#F1F5F9] cursor-pointer shrink-0"
              >
                Hide
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3.5">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#B58B4C] mb-1">
                  Step 1 · 3-Day Free Trial (5/Day)
                </span>
                <p className="text-xs text-[#334155] leading-relaxed">
                  All active unpaid schools and newly registered users receive a <strong>3-Day Free Trial</strong> limited to <strong>5 papers per day</strong>. After 3 days, they can still open the app, but paper generation is locked until a Paid Plan is activated.
                </p>
              </div>

              <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3.5">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#B58B4C] mb-1">
                  Step 2 · WhatsApp Payment Verification
                </span>
                <p className="text-xs text-[#334155] leading-relaxed">
                  Users tap the <strong>WhatsApp</strong> button (<strong>{ADMIN_WHATSAPP_DISPLAY}</strong>) to contact you, send their fee via <strong>JazzCash, EasyPaisa, or Bank Transfer</strong>, and share their payment screenshot along with their registered email/school name.
                </p>
              </div>

              <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3.5">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#B58B4C] mb-1">
                  Step 3 · Activate &amp; Set Validity
                </span>
                <p className="text-xs text-[#334155] leading-relaxed">
                  Search the user below by name, school, email, or phone and click <strong>Grant Paid Access</strong> (or <strong>Manage</strong>). Select <strong>Paid (Full Access)</strong> and choose the expiry date (default <strong>Till 30 June</strong>, +6/7 Months, or any custom date).
                </p>
              </div>

              <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3.5">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#B58B4C] mb-1">
                  Step 4 · Paper Limits &amp; Instant Unlock
                </span>
                <p className="text-xs text-[#334155] leading-relaxed">
                  Set custom <strong>Daily</strong> and/or <strong>Monthly paper limits</strong> (or leave as <strong>Unlimited</strong>), add an optional payment note, and click <strong>Save Access</strong>. The user&apos;s features unlock immediately according to your exact limits. You can also reset usage or revoke access anytime.
                </p>
              </div>
            </div>
          </section>
        )}

        {quotaExceeded && (
          <section className="px-4 py-3.5 rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-2.5">
              <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-amber-900">
                  Firebase Daily Read Quota Exceeded — Showing Cached Schools Only
                </p>
                <p className="text-amber-800 mt-0.5">
                  Firestore project <strong>aplus-examgen</strong> is currently returning <code>Quota exceeded</code>. Once the free daily quota resets (midnight Pacific) or the project is upgraded to Blaze in Firebase Console, click Retry to fetch all Active Schools (3M), Paid Active, and 3-Day Free Demo accounts.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadUsers(true)}
              disabled={isRefreshing}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
              <span>{isRefreshing ? 'Retrying...' : 'Retry Sync'}</span>
            </button>
          </section>
        )}

        {/* Summary KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-2xl p-2 border border-[#ECEAE4] shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="bg-[#FBF9F5] rounded-xl px-4 py-3.5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#4B5563] text-white flex items-center justify-center shrink-0">
                <Users size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-[#64748B] font-medium truncate">Active Schools (3M)</p>
                <p className="text-xl font-extrabold text-[#0F172A] tabular-nums">
                  {stats.total.toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-2 border border-[#ECEAE4] shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="bg-[#FBF9F5] rounded-xl px-4 py-3.5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Crown size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-[#64748B] font-medium truncate">Paid Active</p>
                <p className="text-xl font-extrabold text-emerald-700 tabular-nums">{stats.paidActive}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-2 border border-[#ECEAE4] shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="bg-[#FBF9F5] rounded-xl px-4 py-3.5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#C29B61] text-white flex items-center justify-center shrink-0">
                <Clock size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-[#64748B] font-medium truncate">3-Day Free Demo</p>
                <p className="text-xl font-extrabold text-[#9E763B] tabular-nums">{stats.trialActive}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-2 border border-[#ECEAE4] shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="bg-[#FBF9F5] rounded-xl px-4 py-3.5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <Lock size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-[#64748B] font-medium truncate">Expired / Locked</p>
                <p className="text-xl font-extrabold text-red-600 tabular-nums">{stats.expiredOrLocked}</p>
              </div>
            </div>
          </div>
        </section>

        {/* Search & Filter Toolbar */}
        <section className="bg-white border border-[#ECEAE4] rounded-2xl p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F1F5F9]">
            <div className="text-xs font-bold text-[#0F172A] flex items-center gap-2">
              <span>All Registered, Active, Paid &amp; Expired Schools</span>
              <span className="px-2 py-0.5 rounded-md bg-[#FBF6EE] border border-[#E6D5B8] text-[#9E763B] text-[11px] font-extrabold tabular-nums">
                {stats.total} loaded
              </span>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Includes Active, Paid, 3-Day Free Demo &amp; Expired/Trial-Ended accounts for quick Paid Access activation
            </span>
          </div>

          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            {/* Search Input + Direct DB Lookup */}
            <div className="flex items-center gap-2 flex-1 max-w-lg">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchQuery.trim().length >= 3 && filteredUsers.length === 0) {
                      handleDirectDatabaseLookup();
                    }
                  }}
                  placeholder="Search by school, name, email, or WhatsApp..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#C29B61] focus:bg-white transition-colors"
                />
              </div>
              {searchQuery.trim().length >= 3 && (
                <button
                  type="button"
                  onClick={handleDirectDatabaseLookup}
                  disabled={isSearchingDb}
                  title="Search full database by exact email or phone"
                  className="px-3 py-2.5 rounded-xl bg-[#FBF9F5] hover:bg-[#F3ECE0] border border-[#E2D9C8] text-xs font-bold text-[#9E763B] whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {isSearchingDb ? 'Finding...' : 'Find in DB'}
                </button>
              )}
            </div>

            {/* Filter Segmented Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 bg-[#F4F6F9] p-1 rounded-xl border border-[#E2E8F0]">
              {(
                [
                  { id: 'ALL', label: `All (${stats.total})` },
                  { id: 'PAID', label: `Paid (${stats.paidActive})` },
                  { id: 'TRIAL', label: `Free Demo (${stats.trialActive})` },
                  { id: 'EXPIRED_LOCKED', label: `Expired / Trial Ended (${stats.expiredOrLocked})` },
                ] as { id: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#0F172A] shadow-sm border border-[#E2E8F0]'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Users Table / Responsive Cards */}
          {isLoading && users.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#64748B] font-medium">
              Loading active schools from the last 3 months...
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <p className="text-sm font-bold text-[#0F172A]">
                {users.length === 0
                  ? 'Active schools could not be loaded right now'
                  : 'No matching active schools found'}
              </p>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                {users.length === 0
                  ? 'Click Retry below to load active schools (last 3 months), or enter a user email / mobile number above and click Find in DB.'
                  : 'Try clearing your search filter, or click Find in DB to search older accounts by exact email or phone number.'}
              </p>
              <div className="flex items-center justify-center gap-2">
                {searchQuery.trim().length >= 3 && (
                  <button
                    type="button"
                    onClick={handleDirectDatabaseLookup}
                    disabled={isSearchingDb}
                    className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <Search size={13} />
                    <span>{isSearchingDb ? 'Searching...' : `Search Full DB for "${searchQuery.trim()}"`}</span>
                  </button>
                )}
                {users.length === 0 && (
                  <button
                    type="button"
                    onClick={() => loadUsers(true)}
                    disabled={isRefreshing}
                    className="px-4 py-2 rounded-lg bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
                    <span>{isRefreshing ? 'Retrying...' : 'Retry Loading Active Schools'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="border-y border-[#E5E7EB] bg-[#FBF9F5] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-4">School / User</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Access Status</th>
                    <th className="py-3 px-4">Validity / Expiry</th>
                    <th className="py-3 px-4">Paper Limits &amp; Usage</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-sm">
                  {filteredUsers.slice(0, visibleLimit).map(({ user: u, evalData }) => {
                    const waLink = formatWhatsAppDirectLink({
                      phone: u.whatsapp || u.mobile || u.instituteProfile?.contactNumber,
                      userName: u.name,
                      schoolName: u.instituteProfile?.instituteName,
                      planName: evalData.subscription.planName,
                      expiresAt: evalData.expiresAt,
                      durationMonths: evalData.subscription.durationMonths,
                      dailyPaperLimit: evalData.dailyLimit,
                      status: evalData.subscription.status,
                    });
                    const isCurrentlyPaidActive =
                      evalData.subscription.status === 'paid' && evalData.state !== 'paid_expired';

                    return (
                      <tr key={u.id} className="hover:bg-[#FBF9F5]/70 transition-colors">
                        {/* School / User */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-bold text-[#0F172A] text-sm leading-snug">
                            {u.instituteProfile?.instituteName || u.name || 'Unnamed User'}
                          </div>
                          <div className="text-xs text-[#64748B] mt-0.5">
                            {u.instituteProfile?.instituteName ? `${u.name} · ` : ''}
                            {u.email}
                          </div>
                          {(evalData.subscription.chargedPrice || evalData.subscription.adminNote) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {evalData.subscription.chargedPrice && (
                                <span className="inline-block text-[11px] font-bold bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded">
                                  Price: Rs. {evalData.subscription.chargedPrice}
                                </span>
                              )}
                              {evalData.subscription.adminNote && (
                                <span className="inline-block text-[11px] bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] px-2 py-0.5 rounded">
                                  Note: {evalData.subscription.adminNote}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Contact */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="text-xs font-semibold text-[#1E293B] tabular-nums">
                            {u.whatsapp || u.mobile || u.instituteProfile?.contactNumber || '—'}
                          </div>
                          <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                            {formatLastActiveLabel(
                              Math.max(
                                u.lastActiveAt || 0,
                                u.createdAt || 0,
                                u.paperUsage?.lastGeneratedAt || 0,
                                activityMap[u.id] || 0
                              )
                            )}
                          </div>
                          <div className="text-[10px] text-[#94A3B8] mt-0.5">
                            Joined {formatDisplayDate(u.createdAt)}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 align-top">
                          <div>{renderStatusBadge(u)}</div>
                          <div className="text-[11px] text-[#64748B] font-medium mt-1">
                            {evalData.subscription.planName}
                          </div>
                        </td>

                        {/* Validity */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="text-xs font-bold text-[#0F172A]">
                            {evalData.subscription.status === 'revoked'
                              ? 'Revoked'
                              : formatDisplayDate(evalData.expiresAt)}
                          </div>
                          {evalData.daysRemaining !== null &&
                            evalData.subscription.status !== 'revoked' && (
                              <div className="text-[11px] text-[#64748B] mt-0.5">
                                {evalData.daysRemaining > 0
                                  ? `${evalData.daysRemaining} day${evalData.daysRemaining === 1 ? '' : 's'} remaining`
                                  : 'Expired'}
                              </div>
                            )}
                        </td>

                        {/* Usage & Limits */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="text-xs text-[#1E293B] font-semibold tabular-nums">
                            Today:{' '}
                            <span className="font-extrabold">
                              {evalData.dailyUsed} /{' '}
                              {evalData.dailyLimit > 0 ? evalData.dailyLimit : 'Unlimited'}
                            </span>
                          </div>
                          <div className="text-xs text-[#475569] mt-0.5 tabular-nums">
                            Month:{' '}
                            <span className="font-bold">
                              {evalData.monthlyUsed} /{' '}
                              {evalData.monthlyLimit > 0 ? evalData.monthlyLimit : 'Unlimited'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                            Total generated: {evalData.totalGenerated}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 align-top text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {waLink && (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Message user on WhatsApp"
                                className="p-2 rounded-lg bg-[#25D366]/10 hover:bg-[#25D366] text-[#16A34A] hover:text-white border border-[#25D366]/30 transition-colors"
                              >
                                <MessageCircle size={15} />
                              </a>
                            )}

                            {!isCurrentlyPaidActive ? (
                              <button
                                type="button"
                                onClick={() => openManageModal(u, true)}
                                className="px-3 py-1.5 rounded-lg bg-[#C29B61] hover:bg-[#B0894F] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                              >
                                <Crown size={13} />
                                <span>Grant Paid Access</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openManageModal(u, false)}
                                className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#FBF6EE] text-[#0F172A] border border-[#D8CFC0] font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Sliders size={13} className="text-[#B58B4C]" />
                                <span>Manage Access</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {(filteredUsers.length > visibleLimit || hasMoreInDb) && (
                <div className="pt-4 pb-2 flex flex-wrap items-center justify-center gap-2.5">
                  {filteredUsers.length > visibleLimit && (
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 150)}
                      className="px-4 py-2 rounded-xl bg-[#FBF9F5] hover:bg-[#F3ECE0] border border-[#E2D9C8] text-xs font-bold text-[#9E763B] transition-colors cursor-pointer"
                    >
                      Show More Loaded ({filteredUsers.length - visibleLimit} remaining)
                    </button>
                  )}
                  {hasMoreInDb && (
                    <button
                      type="button"
                      onClick={handleLoadMoreFromDb}
                      disabled={isLoadingMoreDb}
                      className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw size={13} className={isLoadingMoreDb ? 'animate-spin' : ''} />
                      <span>{isLoadingMoreDb ? 'Fetching More Schools...' : 'Load More Schools from Database'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* Manage Access & Paper Limits Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 backdrop-blur-[2px] animate-fadeIn"
          onClick={() => !isSaving && setEditingUser(null)}
        >
          <div
            className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#EFECE6] bg-[#FBF9F5] flex items-center justify-between gap-3 sticky top-0 z-10">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#B58B4C]">
                  Manage Subscription &amp; Paper Limits
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate">
                  {editingUser.instituteProfile?.instituteName || editingUser.name}
                </h2>
                <p className="text-xs text-[#64748B] truncate">
                  {editingUser.name} · {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setEditingUser(null)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#E5E7EB]/60 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5">
              {/* 1. Access Status Selector */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-2">
                  1. Account Access Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleStatusChangeInModal('paid')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      editStatus === 'paid'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-500/20'
                        : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-extrabold text-xs">
                      <Crown size={14} className={editStatus === 'paid' ? 'text-emerald-600' : 'text-[#94A3B8]'} />
                      <span>Paid Access</span>
                    </div>
                    <p className="text-[10px] opacity-80 mt-1">All features unlocked</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleStatusChangeInModal('trial')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      editStatus === 'trial'
                        ? 'bg-[#FBF6EE] border-[#C29B61] text-[#0F172A] ring-2 ring-[#C29B61]/20'
                        : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-extrabold text-xs">
                      <Clock size={14} className={editStatus === 'trial' ? 'text-[#B58B4C]' : 'text-[#94A3B8]'} />
                      <span>Free Demo</span>
                    </div>
                    <p className="text-[10px] opacity-80 mt-1">3 days · 5/day limit</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleStatusChangeInModal('revoked')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      editStatus === 'revoked'
                        ? 'bg-red-50 border-red-500 text-red-900 ring-2 ring-red-500/20'
                        : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-extrabold text-xs">
                      <Lock size={14} className={editStatus === 'revoked' ? 'text-red-600' : 'text-[#94A3B8]'} />
                      <span>Revoked</span>
                    </div>
                    <p className="text-[10px] opacity-80 mt-1">Lock paper generator</p>
                  </button>
                </div>
              </div>

              {/* 2. Plan Name, Duration in Months & Expiry Date */}
              {editStatus !== 'revoked' && (
                <div className="space-y-4 bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1.5">
                        Plan Label
                      </label>
                      <input
                        type="text"
                        value={editPlanName}
                        onChange={(e) => setEditPlanName(e.target.value)}
                        placeholder="e.g., 3-Month Paid Plan"
                        className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#D8CFC0] text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1.5">
                        Access Duration (Months)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={editDurationMonths}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) {
                              setEditDurationMonths('');
                              return;
                            }
                            const num = Math.max(1, Math.min(60, Number(val) || 1));
                            applyMonthsDuration(num);
                          }}
                          placeholder="e.g., 3 or 6"
                          className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#D8CFC0] text-sm font-bold text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                        />
                        <span className="text-xs font-semibold text-[#64748B] whitespace-nowrap">
                          Months
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                        <Calendar size={14} className="text-[#C29B61]" />
                        <span>Validity / Expiry Date</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editNoExpiry}
                          onChange={(e) => setEditNoExpiry(e.target.checked)}
                          className="rounded border-slate-300 accent-[#C29B61]"
                        />
                        <span>No Expiry</span>
                      </label>
                    </div>

                    {/* Quick Month & Session Presets */}
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('1m')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          editDurationMonths === 1
                            ? 'bg-[#C29B61] text-white border-[#C29B61]'
                            : 'bg-white hover:bg-[#F3ECE0] border-[#E2D9C8] text-[#475569]'
                        }`}
                      >
                        +1 Month
                      </button>
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('2m')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          editDurationMonths === 2
                            ? 'bg-[#C29B61] text-white border-[#C29B61]'
                            : 'bg-white hover:bg-[#F3ECE0] border-[#E2D9C8] text-[#475569]'
                        }`}
                      >
                        +2 Months
                      </button>
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('3m')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          editDurationMonths === 3
                            ? 'bg-[#C29B61] text-white border-[#C29B61]'
                            : 'bg-white hover:bg-[#F3ECE0] border-[#E2D9C8] text-[#475569]'
                        }`}
                      >
                        +3 Months
                      </button>
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('6m')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          editDurationMonths === 6
                            ? 'bg-[#C29B61] text-white border-[#C29B61]'
                            : 'bg-white hover:bg-[#F3ECE0] border-[#E2D9C8] text-[#475569]'
                        }`}
                      >
                        +6 Months
                      </button>
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('7m')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          editDurationMonths === 7
                            ? 'bg-[#C29B61] text-white border-[#C29B61]'
                            : 'bg-white hover:bg-[#F3ECE0] border-[#E2D9C8] text-[#475569]'
                        }`}
                      >
                        +7 Months
                      </button>
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('june30')}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F3ECE0] border border-[#E2D9C8] text-[11px] font-bold text-[#9E763B] transition-colors cursor-pointer"
                      >
                        Till 30 June
                      </button>
                      <button
                        type="button"
                        onClick={() => applyExpiryPreset('1y')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          editDurationMonths === 12
                            ? 'bg-[#C29B61] text-white border-[#C29B61]'
                            : 'bg-white hover:bg-[#F3ECE0] border-[#E2D9C8] text-[#475569]'
                        }`}
                      >
                        +1 Year
                      </button>
                    </div>

                    {!editNoExpiry && (
                      <input
                        type="date"
                        value={editExpiryDate}
                        onChange={(e) => setEditExpiryDate(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#D8CFC0] text-sm font-semibold text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* 3. Paper Generation Limits (Daily & Monthly) */}
              {editStatus !== 'revoked' && (
                <div className="space-y-4 border border-[#E2E8F0] rounded-xl p-4">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      2. Paper Generation Limits
                    </h3>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      Control exactly how many papers this user can generate per day and per month.
                    </p>
                  </div>

                  {/* Daily Limit */}
                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A]">Daily Paper Limit</span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editDailyUnlimited}
                          onChange={(e) => setEditDailyUnlimited(e.target.checked)}
                          className="rounded border-slate-300 accent-[#C29B61]"
                        />
                        <span className="inline-flex items-center gap-1">
                          <InfinityIcon size={13} /> Unlimited
                        </span>
                      </label>
                    </div>

                    {!editDailyUnlimited && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={editDailyLimit}
                          onChange={(e) => setEditDailyLimit(Math.max(1, Number(e.target.value) || 1))}
                          className="w-28 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-sm font-bold text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                        />
                        <span className="text-xs text-[#64748B] font-medium">papers / day</span>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {[5, 10, 20, 50].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setEditDailyUnlimited(false);
                            setEditDailyLimit(preset);
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                            !editDailyUnlimited && editDailyLimit === preset
                              ? 'bg-[#C29B61] text-white border-[#C29B61]'
                              : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#C29B61]'
                          }`}
                        >
                          {preset}/day
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setEditDailyUnlimited(true)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                          editDailyUnlimited
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#0F172A]'
                        }`}
                      >
                        Unlimited
                      </button>
                    </div>
                  </div>

                  {/* Monthly Limit */}
                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A]">Monthly Paper Limit</span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editMonthlyUnlimited}
                          onChange={(e) => setEditMonthlyUnlimited(e.target.checked)}
                          className="rounded border-slate-300 accent-[#C29B61]"
                        />
                        <span className="inline-flex items-center gap-1">
                          <InfinityIcon size={13} /> Unlimited
                        </span>
                      </label>
                    </div>

                    {!editMonthlyUnlimited && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={10000}
                          value={editMonthlyLimit}
                          onChange={(e) => setEditMonthlyLimit(Math.max(1, Number(e.target.value) || 1))}
                          className="w-28 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-sm font-bold text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                        />
                        <span className="text-xs text-[#64748B] font-medium">papers / month</span>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {[50, 100, 250, 500].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setEditMonthlyUnlimited(false);
                            setEditMonthlyLimit(preset);
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                            !editMonthlyUnlimited && editMonthlyLimit === preset
                              ? 'bg-[#C29B61] text-white border-[#C29B61]'
                              : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#C29B61]'
                          }`}
                        >
                          {preset}/month
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setEditMonthlyUnlimited(true)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                          editMonthlyUnlimited
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#0F172A]'
                        }`}
                      >
                        Unlimited
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. Price Charged & Admin Payment Note (Visible only to Admin) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    Price Charged (Rs. · Admin Record Only)
                  </label>
                  <input
                    type="text"
                    value={editChargedPrice}
                    onChange={(e) => setEditChargedPrice(e.target.value)}
                    placeholder="e.g., 1250 (3M) or 2500 (6M)"
                    className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    Admin Payment Note (Admin Record Only)
                  </label>
                  <input
                    type="text"
                    value={editAdminNote}
                    onChange={(e) => setEditAdminNote(e.target.value)}
                    placeholder="e.g., JazzCash verified on WhatsApp"
                    className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#E2E8F0] text-sm text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                  />
                </div>
              </div>

              {/* 5. Current Usage & Reset Tools */}
              {(() => {
                const liveEval = evaluateUserAccess(editingUser);
                return (
                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-[#334155]">
                      <span className="font-bold text-[#0F172A]">Current Usage:</span> Today{' '}
                      <strong>{liveEval.dailyUsed}</strong> · This Month{' '}
                      <strong>{liveEval.monthlyUsed}</strong> · Total{' '}
                      <strong>{liveEval.totalGenerated}</strong>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleResetUsage('daily')}
                        disabled={isResettingUsage}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[11px] font-bold text-[#334155] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw size={12} />
                        <span>Reset Today</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetUsage('monthly')}
                        disabled={isResettingUsage}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[11px] font-bold text-[#334155] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw size={12} />
                        <span>Reset Month</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-[#EFECE6] bg-[#FBF9F5] flex flex-wrap items-center justify-between gap-2.5 sticky bottom-0">
              {(() => {
                const previewExpiryMs = editNoExpiry
                  ? null
                  : parseDateInputToEndOfDayMs(editExpiryDate) ?? getDefaultJuneSessionExpiryMs();
                const previewDailyLimit = editDailyUnlimited
                  ? 0
                  : Math.max(1, Math.floor(Number(editDailyLimit) || 1));
                const modalWaLink = formatWhatsAppDirectLink({
                  phone:
                    editingUser.whatsapp ||
                    editingUser.mobile ||
                    editingUser.instituteProfile?.contactNumber,
                  userName: editingUser.name,
                  schoolName: editingUser.instituteProfile?.instituteName,
                  planName: editPlanName,
                  expiresAt: previewExpiryMs,
                  durationMonths:
                    typeof editDurationMonths === 'number' && editDurationMonths > 0
                      ? editDurationMonths
                      : undefined,
                  dailyPaperLimit: previewDailyLimit,
                  status: editStatus,
                });
                return modalWaLink ? (
                  <a
                    href={modalWaLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#1EB958] text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition-colors"
                    title="Send English subscription confirmation message on WhatsApp"
                  >
                    <MessageCircle size={14} />
                    <span>Send WhatsApp Message</span>
                  </a>
                ) : (
                  <span />
                );
              })()}

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-bold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSubscription}
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs font-bold shadow-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 size={15} />
                  <span>{isSaving ? 'Saving Access...' : 'Save Access Settings'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
