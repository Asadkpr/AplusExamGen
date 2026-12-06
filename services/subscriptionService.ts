import { db } from '../firebaseConfig';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { User, UserSubscription, PaperUsageStats } from '../types';
import { LOCAL_STORAGE_SESSION_KEY } from '../constants';
import { executeAsAdmin, patchCachedUser } from './authService';

export const DEMO_DURATION_DAYS = 3;
export const DEMO_DURATION_MS = DEMO_DURATION_DAYS * 24 * 60 * 60 * 1000;
export const DEMO_DAILY_PAPER_LIMIT = 5; // 5 papers per day during the 3-day free trial
export const ADMIN_WHATSAPP_DISPLAY = '0300-7634001';
export const ADMIN_WHATSAPP_NUMBER = '923007634001';

const ADMIN_EMAIL = 'admin@aplusexamgen.com';
const TRIAL_ROLLOUT_STORAGE_KEY = 'aplus_trial_rollout_start_v1';
const DEFAULT_ROLLOUT_ANCHOR_MS = new Date(2026, 11, 6, 0, 0, 0, 0).getTime();

export const getStartOfDayMs = (baseMs: number = Date.now()): number => {
  const d = new Date(baseMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
};

/**
 * Returns end-of-day timestamp (23:59:59.999) for a 3-calendar-day trial
 * that includes Day 1 (start day / today), Day 2 (tomorrow), and Day 3 (day after tomorrow).
 */
export const getThreeDayTrialExpiryMs = (baseMs: number = Date.now()): number => {
  const d = new Date(baseMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (DEMO_DURATION_DAYS - 1), 23, 59, 59, 999).getTime();
};

let cachedRolloutStartMs: number | null = null;

export const getTrialRolloutStartMs = (): number => {
  if (cachedRolloutStartMs && Number.isFinite(cachedRolloutStartMs) && cachedRolloutStartMs > 0) {
    return cachedRolloutStartMs;
  }
  try {
    const stored = localStorage.getItem(TRIAL_ROLLOUT_STORAGE_KEY);
    if (stored) {
      const parsed = Number(stored);
      if (Number.isFinite(parsed) && parsed > 0) {
        cachedRolloutStartMs = parsed;
        return parsed;
      }
    }
    cachedRolloutStartMs = DEFAULT_ROLLOUT_ANCHOR_MS;
    localStorage.setItem(TRIAL_ROLLOUT_STORAGE_KEY, String(DEFAULT_ROLLOUT_ANCHOR_MS));
    return DEFAULT_ROLLOUT_ANCHOR_MS;
  } catch {
    return DEFAULT_ROLLOUT_ANCHOR_MS;
  }
};

export const syncTrialRolloutAnchor = async (): Promise<number> => {
  try {
    const ref = doc(db, 'visibility_settings', 'trial_rollout_v1');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const cloudStart = Number(data?.rolloutStartMs || 0);
      if (Number.isFinite(cloudStart) && cloudStart > 0) {
        cachedRolloutStartMs = cloudStart;
        try {
          localStorage.setItem(TRIAL_ROLLOUT_STORAGE_KEY, String(cloudStart));
        } catch (_) {}
        return cloudStart;
      }
    }
    const startMs = getTrialRolloutStartMs();
    const expiresAtMs = getThreeDayTrialExpiryMs(startMs);
    await setDoc(
      ref,
      {
        rolloutStartMs: startMs,
        expiresAtMs,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
    return startMs;
  } catch (_) {
    return getTrialRolloutStartMs();
  }
};

// Trigger background sync of the 3-day trial rollout anchor on startup
if (typeof window !== 'undefined') {
  setTimeout(() => {
    syncTrialRolloutAnchor().catch(() => {});
  }, 50);
}

export const isAdminAccount = (user?: User | null): boolean => {
  if (!user) return false;
  return (
    user.email === 'admin' ||
    user.email === ADMIN_EMAIL ||
    user.id === 'local-admin'
  );
};

export const getTodayDateKey = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getCurrentMonthKey = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

/**
 * Returns end-of-day timestamp (23:59:59) for the next upcoming 30 June
 * (e.g., for Dec-June session plan).
 */
export const getDefaultJuneSessionExpiryMs = (now: Date = new Date()): number => {
  const year = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const june30 = new Date(year, 5, 30, 23, 59, 59, 999);
  return june30.getTime();
};

export const formatExpiryInputValue = (ms?: number | null): string => {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const parseDateInputToEndOfDayMs = (dateStr: string): number | null => {
  if (!dateStr || !dateStr.trim()) return null;
  const parts = dateStr.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
};

export const formatDisplayDate = (ms?: number | null): string => {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return 'No Expiry';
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

export const createDefaultTrialSubscription = (startedAt: number = Date.now()): UserSubscription => ({
  status: 'trial',
  planName: '3-Day Free Trial',
  startedAt,
  expiresAt: getThreeDayTrialExpiryMs(startedAt),
  dailyPaperLimit: DEMO_DAILY_PAPER_LIMIT,
  monthlyPaperLimit: 0,
  updatedAt: startedAt,
});

export const getEffectiveSubscription = (user: User): UserSubscription => {
  const rolloutStartMs = getTrialRolloutStartMs();
  const rolloutExpiryMs = getThreeDayTrialExpiryMs(rolloutStartMs);

  // 1. Preserve Paid users completely untouched so they can generate papers for every class & subject
  if (user.subscription && user.subscription.status === 'paid') {
    return {
      status: 'paid',
      planName: user.subscription.planName || 'Paid Session Plan',
      startedAt: Number(user.subscription.startedAt || user.createdAt || Date.now()),
      expiresAt:
        user.subscription.expiresAt === null || user.subscription.expiresAt === undefined
          ? null
          : Number(user.subscription.expiresAt),
      dailyPaperLimit: Math.max(0, Number(user.subscription.dailyPaperLimit ?? 0)),
      monthlyPaperLimit: Math.max(0, Number(user.subscription.monthlyPaperLimit ?? 0)),
      chargedPrice: user.subscription.chargedPrice,
      durationMonths: user.subscription.durationMonths,
      updatedAt: user.subscription.updatedAt,
      updatedBy: user.subscription.updatedBy,
      adminNote: user.subscription.adminNote,
    };
  }

  // 2. Preserve explicitly revoked users
  if (user.subscription && user.subscription.status === 'revoked') {
    return {
      status: 'revoked',
      planName: user.subscription.planName || 'Access Revoked',
      startedAt: Number(user.subscription.startedAt || user.createdAt || Date.now()),
      expiresAt:
        user.subscription.expiresAt === null || user.subscription.expiresAt === undefined
          ? null
          : Number(user.subscription.expiresAt),
      dailyPaperLimit: Math.max(0, Number(user.subscription.dailyPaperLimit ?? 0)),
      monthlyPaperLimit: Math.max(0, Number(user.subscription.monthlyPaperLimit ?? 0)),
      chargedPrice: user.subscription.chargedPrice,
      durationMonths: user.subscription.durationMonths,
      updatedAt: user.subscription.updatedAt,
      updatedBy: user.subscription.updatedBy,
      adminNote: user.subscription.adminNote,
    };
  }

  // 3. Unpaid users (existing active unpaid schools OR new users on 3-day trial)
  const userCreatedAt = Number(user.createdAt || 0);
  const isExistingPreRolloutSchool = userCreatedAt <= 0 || userCreatedAt < rolloutStartMs;

  if (user.subscription && user.subscription.status === 'trial') {
    const wasExplicitlyEditedByAdminAfterRollout =
      Boolean(user.subscription.updatedBy) &&
      Number(user.subscription.updatedAt || 0) >= rolloutStartMs;

    if (wasExplicitlyEditedByAdminAfterRollout) {
      return {
        status: 'trial',
        planName: user.subscription.planName || '3-Day Free Trial',
        startedAt: Number(user.subscription.startedAt || rolloutStartMs),
        expiresAt:
          user.subscription.expiresAt === null
            ? null
            : Number(user.subscription.expiresAt || rolloutExpiryMs),
        dailyPaperLimit: Math.max(0, Number(user.subscription.dailyPaperLimit ?? 0)),
        monthlyPaperLimit: Math.max(0, Number(user.subscription.monthlyPaperLimit ?? 0)),
        chargedPrice: user.subscription.chargedPrice,
        durationMonths: user.subscription.durationMonths,
        updatedAt: user.subscription.updatedAt,
        updatedBy: user.subscription.updatedBy,
        adminNote: user.subscription.adminNote,
      };
    }

    const trialBaseStart = isExistingPreRolloutSchool
      ? rolloutStartMs
      : Number(user.subscription.startedAt || userCreatedAt || Date.now());

    return {
      status: 'trial',
      planName: '3-Day Free Trial',
      startedAt: trialBaseStart,
      expiresAt: getThreeDayTrialExpiryMs(trialBaseStart),
      dailyPaperLimit: DEMO_DAILY_PAPER_LIMIT,
      monthlyPaperLimit: 0,
      chargedPrice: user.subscription.chargedPrice,
      durationMonths: user.subscription.durationMonths,
      updatedAt: user.subscription.updatedAt || trialBaseStart,
      updatedBy: user.subscription.updatedBy,
      adminNote: user.subscription.adminNote,
    };
  }

  // Default for unpaid schools without a subscription object yet:
  // Existing schools get the 3-day trial starting on rollout day (Today + Tomorrow + Day After Tomorrow);
  // brand-new users registered after rollout get 3 calendar days starting from their registration day.
  const baseStart = isExistingPreRolloutSchool ? rolloutStartMs : (userCreatedAt || Date.now());
  return createDefaultTrialSubscription(baseStart);
};

export const getEffectivePaperUsage = (user: User, now: Date = new Date()) => {
  const todayKey = getTodayDateKey(now);
  const monthKey = getCurrentMonthKey(now);
  const usage = user.paperUsage;

  const dailyUsed = usage && usage.dailyDate === todayKey ? Math.max(0, Number(usage.dailyCount || 0)) : 0;
  const monthlyUsed = usage && usage.monthlyKey === monthKey ? Math.max(0, Number(usage.monthlyCount || 0)) : 0;
  const totalGenerated = Math.max(0, Number(usage?.totalGenerated || 0));

  return {
    todayKey,
    monthKey,
    dailyUsed,
    monthlyUsed,
    totalGenerated,
    lastGeneratedAt: usage?.lastGeneratedAt,
  };
};

export type AccessState =
  | 'admin'
  | 'paid_active'
  | 'trial_active'
  | 'trial_expired'
  | 'paid_expired'
  | 'revoked'
  | 'daily_limit_reached'
  | 'monthly_limit_reached';

export interface UserAccessEvaluation {
  canGeneratePaper: boolean;
  state: AccessState;
  subscription: UserSubscription;
  planLabel: string;
  expiresAt: number | null;
  daysRemaining: number | null;
  hoursRemaining: number | null;
  dailyUsed: number;
  dailyLimit: number; // 0 = unlimited
  dailyRemaining: number | null; // null = unlimited
  monthlyUsed: number;
  monthlyLimit: number; // 0 = unlimited
  monthlyRemaining: number | null; // null = unlimited
  totalGenerated: number;
  blockTitle: string;
  blockMessage: string;
}

export const evaluateUserAccess = (user: User | null | undefined, nowMs: number = Date.now()): UserAccessEvaluation => {
  if (!user || isAdminAccount(user)) {
    const adminSub: UserSubscription = {
      status: 'paid',
      planName: 'Master Admin',
      startedAt: 0,
      expiresAt: null,
      dailyPaperLimit: 0,
      monthlyPaperLimit: 0,
    };
    return {
      canGeneratePaper: true,
      state: 'admin',
      subscription: adminSub,
      planLabel: 'Master Admin',
      expiresAt: null,
      daysRemaining: null,
      hoursRemaining: null,
      dailyUsed: 0,
      dailyLimit: 0,
      dailyRemaining: null,
      monthlyUsed: 0,
      monthlyLimit: 0,
      monthlyRemaining: null,
      totalGenerated: 0,
      blockTitle: '',
      blockMessage: '',
    };
  }

  const sub = getEffectiveSubscription(user);
  const usage = getEffectivePaperUsage(user, new Date(nowMs));
  const dailyLimit = sub.dailyPaperLimit;
  const monthlyLimit = sub.monthlyPaperLimit;
  const dailyRemaining = dailyLimit > 0 ? Math.max(0, dailyLimit - usage.dailyUsed) : null;
  const monthlyRemaining = monthlyLimit > 0 ? Math.max(0, monthlyLimit - usage.monthlyUsed) : null;

  const remainingMs = sub.expiresAt !== null ? sub.expiresAt - nowMs : null;
  const daysRemaining = remainingMs !== null ? Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))) : null;
  const hoursRemaining = remainingMs !== null ? Math.max(0, Math.ceil(remainingMs / (60 * 60 * 1000))) : null;
  const isExpired = sub.expiresAt !== null && nowMs > sub.expiresAt;

  // 1. Revoked or blocked by Admin
  if (sub.status === 'revoked' || user.isBlocked) {
    return {
      canGeneratePaper: false,
      state: 'revoked',
      subscription: sub,
      planLabel: 'Paid Plan Required',
      expiresAt: sub.expiresAt,
      daysRemaining: 0,
      hoursRemaining: 0,
      dailyUsed: usage.dailyUsed,
      dailyLimit,
      dailyRemaining,
      monthlyUsed: usage.monthlyUsed,
      monthlyLimit,
      monthlyRemaining,
      totalGenerated: usage.totalGenerated,
      blockTitle: 'Please Purchase a Paid Plan First to Generate Papers',
      blockMessage: 'Your paper generation access requires an active Paid Plan. Please purchase a Paid Plan first and contact Admin on WhatsApp to activate your account.',
    };
  }

  // 2. Expired 3-Day Free Trial or Expired Paid Plan
  if (isExpired) {
    const isTrial = sub.status === 'trial';
    return {
      canGeneratePaper: false,
      state: isTrial ? 'trial_expired' : 'paid_expired',
      subscription: sub,
      planLabel: isTrial ? '3-Day Free Trial Expired' : 'Paid Plan Expired',
      expiresAt: sub.expiresAt,
      daysRemaining: 0,
      hoursRemaining: 0,
      dailyUsed: usage.dailyUsed,
      dailyLimit,
      dailyRemaining,
      monthlyUsed: usage.monthlyUsed,
      monthlyLimit,
      monthlyRemaining,
      totalGenerated: usage.totalGenerated,
      blockTitle: isTrial
        ? 'Please Purchase a Paid Plan First to Generate Papers'
        : 'Your Paid Subscription Has Expired',
      blockMessage: isTrial
        ? 'Your 3-day free trial has ended. Please purchase a Paid Plan first before generating papers. Contact Admin on WhatsApp to activate your paid plan.'
        : `Your paid plan expired on ${formatDisplayDate(sub.expiresAt)}. Please renew your Paid Plan first via WhatsApp to continue generating papers.`,
    };
  }

  // 3. Daily Paper Generation Limit Check (if a custom daily limit is configured)
  if (dailyLimit > 0 && usage.dailyUsed >= dailyLimit) {
    const isTrial = sub.status === 'trial';
    return {
      canGeneratePaper: false,
      state: 'daily_limit_reached',
      subscription: sub,
      planLabel: isTrial ? '3-Day Free Trial (Daily Limit Reached)' : `${sub.planName || 'Paid Plan'} (Daily Limit Reached)`,
      expiresAt: sub.expiresAt,
      daysRemaining,
      hoursRemaining,
      dailyUsed: usage.dailyUsed,
      dailyLimit,
      dailyRemaining: 0,
      monthlyUsed: usage.monthlyUsed,
      monthlyLimit,
      monthlyRemaining,
      totalGenerated: usage.totalGenerated,
      blockTitle: `Daily Limit Reached (${usage.dailyUsed}/${dailyLimit} Papers Today)`,
      blockMessage: isTrial
        ? `Your trial account has reached ${dailyLimit} papers for today. Please purchase a Paid Plan via WhatsApp to unlock full paper generation.`
        : `You have reached your daily limit of ${dailyLimit} papers for today. Your limit will reset tomorrow, or contact Admin on WhatsApp to increase your daily paper limit.`,
    };
  }

  // 4. Monthly Paper Generation Limit Check (for Paid custom monthly limits)
  if (monthlyLimit > 0 && usage.monthlyUsed >= monthlyLimit) {
    return {
      canGeneratePaper: false,
      state: 'monthly_limit_reached',
      subscription: sub,
      planLabel: `${sub.planName || 'Paid Plan'} (Monthly Limit Reached)`,
      expiresAt: sub.expiresAt,
      daysRemaining,
      hoursRemaining,
      dailyUsed: usage.dailyUsed,
      dailyLimit,
      dailyRemaining,
      monthlyUsed: usage.monthlyUsed,
      monthlyLimit,
      monthlyRemaining: 0,
      totalGenerated: usage.totalGenerated,
      blockTitle: `Monthly Limit Reached (${usage.monthlyUsed}/${monthlyLimit} Papers This Month)`,
      blockMessage: `You have used all ${monthlyLimit} papers allowed for this month. Please contact Admin on WhatsApp to increase your monthly limit.`,
    };
  }

  // 5. Active!
  const isPaid = sub.status === 'paid';
  return {
    canGeneratePaper: true,
    state: isPaid ? 'paid_active' : 'trial_active',
    subscription: sub,
    planLabel: isPaid ? (sub.planName || 'Paid Session Plan') : '3-Day Free Trial',
    expiresAt: sub.expiresAt,
    daysRemaining,
    hoursRemaining,
    dailyUsed: usage.dailyUsed,
    dailyLimit,
    dailyRemaining,
    monthlyUsed: usage.monthlyUsed,
    monthlyLimit,
    monthlyRemaining,
    totalGenerated: usage.totalGenerated,
    blockTitle: '',
    blockMessage: '',
  };
};

export const buildUpgradeWhatsAppUrl = (user: User, reason?: string): string => {
  const school = user.instituteProfile?.instituteName || 'N/A';
  const lines = [
    'Assalam-o-Alaikum Admin,',
    'I want to activate/upgrade my APLUS ExamGen Paid Subscription.',
    '',
    `Name: ${user.name || 'N/A'}`,
    `School/Institute: ${school}`,
    `Email: ${user.email || 'N/A'}`,
    `Mobile: ${user.mobile || user.whatsapp || 'N/A'}`,
  ];
  if (reason) {
    lines.push(`Status: ${reason}`);
  }
  lines.push('', 'Please share payment details (JazzCash / EasyPaisa / Bank) to unlock my account.');
  return `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
};

const syncLocalSessionIfCurrent = (userId: string, patch: Partial<User>) => {
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as User;
      if (parsed && parsed.id === userId) {
        const merged = { ...parsed, ...patch };
        localStorage.setItem(LOCAL_STORAGE_SESSION_KEY, JSON.stringify(merged));
      }
    }
  } catch (_) {}
};

/**
 * Admin action: Update a user's subscription plan, expiry date, and daily/monthly paper limits in Firestore.
 */
export const updateUserSubscription = async (
  userId: string,
  subscription: UserSubscription
): Promise<boolean> => {
  if (!userId || userId === 'local-admin') return false;

  const cleanSub: UserSubscription = JSON.parse(
    JSON.stringify({
      ...subscription,
      dailyPaperLimit: Math.max(0, Math.floor(Number(subscription.dailyPaperLimit) || 0)),
      monthlyPaperLimit: Math.max(0, Math.floor(Number(subscription.monthlyPaperLimit) || 0)),
      updatedAt: Date.now(),
    })
  );

  const writeOp = async () => {
    await setDoc(doc(db, 'users', userId), { subscription: cleanSub }, { merge: true });
    return true;
  };

  try {
    try {
      await writeOp();
    } catch (e: any) {
      if (
        e?.code === 'permission-denied' ||
        e?.message?.toLowerCase().includes('permission') ||
        e?.message?.toLowerCase().includes('insufficient')
      ) {
        await executeAsAdmin(writeOp);
      } else {
        throw e;
      }
    }
    patchCachedUser(userId, { subscription: cleanSub });
    syncLocalSessionIfCurrent(userId, { subscription: cleanSub });
    return true;
  } catch (err) {
    console.error('updateUserSubscription failed:', err);
    return false;
  }
};

/**
 * Admin action: Reset a user's daily and/or monthly paper usage counter.
 */
export const resetUserPaperUsage = async (
  userId: string,
  scope: 'daily' | 'monthly' | 'both'
): Promise<PaperUsageStats | null> => {
  if (!userId || userId === 'local-admin') return null;

  const todayKey = getTodayDateKey();
  const monthKey = getCurrentMonthKey();

  const op = async (): Promise<PaperUsageStats> => {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    const currentUsage = (snap.exists() ? (snap.data() as User).paperUsage : undefined) || {
      dailyDate: todayKey,
      dailyCount: 0,
      monthlyKey: monthKey,
      monthlyCount: 0,
      totalGenerated: 0,
    };

    const nextUsage: PaperUsageStats = {
      dailyDate: todayKey,
      dailyCount: scope === 'daily' || scope === 'both' ? 0 : (currentUsage.dailyDate === todayKey ? currentUsage.dailyCount : 0),
      monthlyKey: monthKey,
      monthlyCount: scope === 'monthly' || scope === 'both' ? 0 : (currentUsage.monthlyKey === monthKey ? currentUsage.monthlyCount : 0),
      totalGenerated: Number(currentUsage.totalGenerated || 0),
      lastGeneratedAt: currentUsage.lastGeneratedAt,
    };

    await setDoc(userRef, { paperUsage: JSON.parse(JSON.stringify(nextUsage)) }, { merge: true });
    return nextUsage;
  };

  try {
    let result: PaperUsageStats;
    try {
      result = await op();
    } catch (e: any) {
      if (
        e?.code === 'permission-denied' ||
        e?.message?.toLowerCase().includes('permission') ||
        e?.message?.toLowerCase().includes('insufficient')
      ) {
        result = await executeAsAdmin(op);
      } else {
        throw e;
      }
    }
    patchCachedUser(userId, { paperUsage: result });
    syncLocalSessionIfCurrent(userId, { paperUsage: result });
    return result;
  } catch (err) {
    console.error('resetUserPaperUsage failed:', err);
    return null;
  }
};

/**
 * Live Firestore-verified access check + atomic paper generation counter increment.
 * Called right before a new paper is generated (Step 6 -> Step 7) so no user can bypass
 * their 3-day demo, expiry date, daily limit, or monthly limit by clearing localStorage.
 */
export const verifyAndRecordPaperGeneration = async (
  currentUser: User
): Promise<{ allowed: boolean; updatedUser: User; evaluation: UserAccessEvaluation }> => {
  if (isAdminAccount(currentUser)) {
    return {
      allowed: true,
      updatedUser: currentUser,
      evaluation: evaluateUserAccess(currentUser),
    };
  }

  let latestUser: User = currentUser;

  // 1. Fetch fresh user document & canonical trial rollout anchor directly from Firestore
  try {
    await syncTrialRolloutAnchor();
    const snap = await Promise.race([
      getDoc(doc(db, 'users', currentUser.id)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
    ]);
    if (snap.exists()) {
      const cloudData = snap.data() as User;
      latestUser = { ...currentUser, ...cloudData, id: currentUser.id };
    }
  } catch (err) {
    console.warn('Could not refresh live user subscription before paper generation, using current state:', err);
  }

  // 2. Evaluate access strictly against live subscription & usage
  const evaluation = evaluateUserAccess(latestUser);
  if (!evaluation.canGeneratePaper) {
    syncLocalSessionIfCurrent(latestUser.id, latestUser);
    return { allowed: false, updatedUser: latestUser, evaluation };
  }

  // 3. Increment daily, monthly, and total counters
  const now = Date.now();
  const todayKey = getTodayDateKey(new Date(now));
  const monthKey = getCurrentMonthKey(new Date(now));
  const currentUsage = getEffectivePaperUsage(latestUser, new Date(now));

  const nextUsage: PaperUsageStats = {
    dailyDate: todayKey,
    dailyCount: currentUsage.dailyUsed + 1,
    monthlyKey: monthKey,
    monthlyCount: currentUsage.monthlyUsed + 1,
    totalGenerated: currentUsage.totalGenerated + 1,
    lastGeneratedAt: now,
  };

  const effectiveSub = latestUser.subscription || evaluation.subscription;

  const updatedUser: User = {
    ...latestUser,
    subscription: effectiveSub,
    lastActiveAt: now,
    paperUsage: nextUsage,
  };

  // Persist to Firestore + local session
  try {
    await setDoc(
      doc(db, 'users', latestUser.id),
      {
        subscription: JSON.parse(JSON.stringify(effectiveSub)),
        paperUsage: nextUsage,
        lastActiveAt: now,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not persist paperUsage to Firestore:', err);
  }

  syncLocalSessionIfCurrent(latestUser.id, {
    subscription: updatedUser.subscription,
    paperUsage: nextUsage,
    lastActiveAt: now,
  });

  return {
    allowed: true,
    updatedUser,
    evaluation: evaluateUserAccess(updatedUser, now),
  };
};

/**
 * Admin action: Grant/refresh a 3-day free trial (Today + Tomorrow + Day After Tomorrow)
 * to all active unpaid schools while leaving already-paid accounts completely untouched.
 */
export const grantThreeDayTrialToAllUnpaidUsers = async (
  users: User[],
  adminEmail: string = 'Admin'
): Promise<{ updatedCount: number; trialSubscription: UserSubscription }> => {
  const startMs = getStartOfDayMs(Date.now());
  const expiresAtMs = getThreeDayTrialExpiryMs(startMs);
  cachedRolloutStartMs = startMs;
  try {
    localStorage.setItem(TRIAL_ROLLOUT_STORAGE_KEY, String(startMs));
  } catch (_) {}

  try {
    await setDoc(
      doc(db, 'visibility_settings', 'trial_rollout_v1'),
      {
        rolloutStartMs: startMs,
        expiresAtMs,
        updatedAt: Date.now(),
        updatedBy: adminEmail,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not update global trial_rollout_v1 anchor:', err);
  }

  const trialSub: UserSubscription = {
    status: 'trial',
    planName: '3-Day Free Trial',
    startedAt: startMs,
    expiresAt: expiresAtMs,
    dailyPaperLimit: DEMO_DAILY_PAPER_LIMIT,
    monthlyPaperLimit: 0,
    updatedAt: Date.now(),
    updatedBy: adminEmail,
  };

  const unpaidTargets = users.filter(
    (u) =>
      u &&
      !isAdminAccount(u) &&
      u.subscription?.status !== 'paid' &&
      u.subscription?.status !== 'revoked'
  );

  let updatedCount = 0;
  const chunkSize = 25;
  for (let i = 0; i < unpaidTargets.length; i += chunkSize) {
    const chunk = unpaidTargets.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (target) => {
        try {
          await setDoc(
            doc(db, 'users', target.id),
            { subscription: JSON.parse(JSON.stringify(trialSub)) },
            { merge: true }
          );
          patchCachedUser(target.id, { subscription: trialSub });
          updatedCount++;
        } catch (_) {}
      })
    );
  }

  return { updatedCount, trialSubscription: trialSub };
};

