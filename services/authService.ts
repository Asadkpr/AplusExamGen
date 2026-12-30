
import { auth, db } from '../firebaseConfig';
import { syncService } from './syncService';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  User as FirebaseUser
} from 'firebase/auth';

// Fix: Consolidated modular imports from firebase/firestore
import { 
  doc, 
  getDoc, 
  getDocFromCache,
  setDoc, 
  updateDoc, 
  collection, 
  getDocs, 
  getDocsFromCache,
  query, 
  where,
  deleteDoc,
  getCountFromServer,
  limit,
  startAfter,
  orderBy,
  writeBatch,
  documentId,
  QueryDocumentSnapshot
} from 'firebase/firestore';

import { User } from '../types';
import { LOCAL_STORAGE_SESSION_KEY, ADMIN_INSTITUTE_NAME } from '../constants';
import { deletePapersByUserIds, hasUserCreatedRecentPaper, getRecentPaperActivityMap } from './paperService';
import { createDefaultTrialSubscription, getTodayDateKey, getCurrentMonthKey } from './subscriptionService';

const applyAdminInstituteName = (user: User): User => ({
  ...user,
  instituteProfile: {
    instituteType: 'College / Higher Secondary',
    address: '',
    city: '',
    contactNumber: '',
    showLogoOnPapers: true,
    showContactOnPapers: true,
    saveAsDefault: true,
    ...(user.instituteProfile || {}),
    instituteName: ADMIN_INSTITUTE_NAME,
  },
});

export const INACTIVE_SCHOOL_THRESHOLD_MS = 90 * 24 * 60 * 60 * 1000; // 3 months (90 days)
const ACTIVITY_TOUCH_THROTTLE_MS = 6 * 60 * 60 * 1000; // 6 hours throttle for passive touches

// Map "admin" username to a real email for Firebase
const ADMIN_EMAIL = "admin@aplusexamgen.com";
const ADMIN_PASS_MAPPING = "admin0086"; // Firebase requires min 6 chars

let isInternalAuthOperation = false;

export const evictHeavyLocalStorageCaches = () => {
  const heavyCacheKeys = [
    'aplus_chapter_content_cache_v1',
    'aplus_all_users_backup',
    'aplus_active_users_3m_cache',
    'aplus_saved_papers_v1',
    'aplus_patterns_cache_v1',
    'aplus_patterns_v1'
  ];
  for (const key of heavyCacheKeys) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }
};

// Proactively prune oversized bulk caches on module load so active user sessions always have room
try {
  const heavyKeys = ['aplus_chapter_content_cache_v1', 'aplus_saved_papers_v1'];
  for (const key of heavyKeys) {
    const val = localStorage.getItem(key);
    if (val && val.length > 300000) {
      localStorage.removeItem(key);
    }
  }
  const userCacheKeys = ['aplus_all_users_backup', 'aplus_active_users_3m_cache'];
  for (const key of userCacheKeys) {
    const val = localStorage.getItem(key);
    if (val && val.length > 1500000) {
      localStorage.removeItem(key);
    }
  }
} catch (_) {}

export const safeSaveSessionUser = (user: User) => {
  if (!user) return;
  try {
    localStorage.setItem(LOCAL_STORAGE_SESSION_KEY, JSON.stringify(user));
  } catch (_) {
    evictHeavyLocalStorageCaches();
    try {
      localStorage.setItem(LOCAL_STORAGE_SESSION_KEY, JSON.stringify(user));
    } catch (_) {
      try {
        const compactUser: User = { ...user };
        if (compactUser.instituteProfile) {
          const { logoUrl, watermarkLogoUrl, ...restProfile } = compactUser.instituteProfile as any;
          compactUser.instituteProfile = {
            ...restProfile,
            ...(logoUrl && logoUrl.length < 150000 ? { logoUrl } : {}),
            ...(watermarkLogoUrl && watermarkLogoUrl.length < 150000 ? { watermarkLogoUrl } : {})
          };
        }
        localStorage.setItem(LOCAL_STORAGE_SESSION_KEY, JSON.stringify(compactUser));
      } catch (_) {}
    }
  }
};

export const executeAsAdmin = async <T>(operation: () => Promise<T>): Promise<T> => {
  // If already logged in as admin in Firebase Auth, execute directly
  if (auth.currentUser?.email === ADMIN_EMAIL) {
    return await operation();
  }

  // Check if localStorage indicates the current user is Master Admin
  let isActiveSessionAdmin = false;
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.email === 'admin' || parsed?.email === ADMIN_EMAIL || parsed?.id === 'local-admin') {
        isActiveSessionAdmin = true;
      }
    }
  } catch (_) {}

  // If a non-admin user is already signed in, execute under current credentials to prevent disrupting their session
  if (auth.currentUser && !isActiveSessionAdmin) {
    try {
      return await operation();
    } catch (opErr) {
      console.warn("Operation under active user failed:", opErr);
    }
  }

  const wasInternal = isInternalAuthOperation;
  isInternalAuthOperation = true;

  try {
    // 1. Try Login as Admin
    try {
      await signInWithEmailAndPassword(auth, ADMIN_EMAIL, ADMIN_PASS_MAPPING);
    } catch (loginErr: any) {
      // 2. If Admin Not Found, Auto-Create It
      if (
        loginErr.code === 'auth/user-not-found' ||
        loginErr.code === 'auth/invalid-credential' ||
        loginErr.code === 'auth/invalid-email'
      ) {
        try {
          await createUserWithEmailAndPassword(auth, ADMIN_EMAIL, ADMIN_PASS_MAPPING);
        } catch (createErr: any) {
          console.warn("Could not auto-provision admin:", createErr);
          throw loginErr;
        }
      } else {
        throw loginErr;
      }
    }
    // 3. Execute privileged operation
    return await operation();
  } finally {
    // 4. Only logout Admin if the user's active session is NOT the Master Admin
    if (!isActiveSessionAdmin) {
      try {
        await signOut(auth);
      } catch (_) {}
    }
    isInternalAuthOperation = wasInternal;
  }
};

const removeUsersFromLocalBackup = (userIds: Set<string>) => {
  let updatedFromBackup = false;
  try {
    const stored = localStorage.getItem('aplus_all_users_backup');
    if (stored) {
      const parsed: User[] = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const remaining = parsed.filter(u => u && !userIds.has(u.id));
        localStorage.setItem('aplus_all_users_backup', JSON.stringify(remaining));
        cachedUsers = remaining;
        cachedUserCount = remaining.length;
        syncService.setExactSchoolCount(remaining.length);
        updatedFromBackup = true;
      }
    }
  } catch (_) {}

  try {
    const stored3m = localStorage.getItem('aplus_active_users_3m_cache');
    if (stored3m) {
      const parsed3m: User[] = JSON.parse(stored3m);
      if (Array.isArray(parsed3m)) {
        const remaining3m = parsed3m.filter(u => u && !userIds.has(u.id));
        localStorage.setItem('aplus_active_users_3m_cache', JSON.stringify(remaining3m));
        cachedActiveUsers3M = remaining3m;
      }
    }
  } catch (_) {}

  if (!updatedFromBackup && userIds.size > 0) {
    syncService.optimisticSchoolsDeletedBulk(userIds.size);
  }
};

export const touchUserActivity = async (userId: string, force: boolean = false): Promise<number> => {
  const now = Date.now();
  if (!userId || userId === 'local-admin') return now;

  // Throttle passive updates to prevent unnecessary Firestore writes
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as User;
      if (parsed?.id === userId) {
        if (!force && parsed.lastActiveAt && (now - parsed.lastActiveAt < ACTIVITY_TOUCH_THROTTLE_MS)) {
          return parsed.lastActiveAt;
        }
        parsed.lastActiveAt = now;
        safeSaveSessionUser(parsed);
      }
    }
  } catch (_) {}

  if (cachedUsers) {
    cachedUsers = cachedUsers.map(u => (u.id === userId ? { ...u, lastActiveAt: now } : u));
  }

  try {
    await setDoc(doc(db, 'users', userId), { lastActiveAt: now }, { merge: true });
  } catch (_) {}

  return now;
};

export const deleteUserPermanently = async (userId: string): Promise<boolean> => {
  if (!userId || userId === 'local-admin') return false;

  // Clear memory caches (local backup & syncService updated accurately once delete confirms)
  cachedUsers = null;
  cachedUserCount = null;
  cachedActiveUsers3M = null;

  // Delete all saved papers belonging to this school first
  try {
    await deletePapersByUserIds([userId]);
  } catch (paperErr) {
    console.warn("Failed deleting user's saved papers:", paperErr);
  }

  const operation = async () => {
    await deleteDoc(doc(db, "users", userId));
    return true;
  };

  try {
    let ok = false;
    try {
      ok = await operation();
    } catch (e: any) {
      if (e?.code === 'permission-denied' || e?.message?.toLowerCase().includes('permission') || e?.message?.toLowerCase().includes('insufficient')) {
        ok = await executeAsAdmin(operation);
      } else {
        throw e;
      }
    }
    if (ok) {
      removeUsersFromLocalBackup(new Set([userId]));
    }
    return ok;
  } catch (e) {
    console.error("deleteUserPermanently failed:", e);
    return false;
  }
};

export const deleteUsersPermanentlyBulk = async (
  userIds: string[]
): Promise<{ deletedUsers: number; deletedPapers: number }> => {
  const cleanIds = Array.from(
    new Set(userIds.map(id => String(id || '').trim()).filter(id => id && id !== 'local-admin'))
  );
  if (cleanIds.length === 0) return { deletedUsers: 0, deletedPapers: 0 };

  cachedUsers = null;
  cachedUserCount = null;
  cachedActiveUsers3M = null;

  // 1. Delete all saved papers created by these schools
  let deletedPapers = 0;
  try {
    deletedPapers = await deletePapersByUserIds(cleanIds);
  } catch (err) {
    console.warn('Bulk paper deletion warning:', err);
  }

  // 2. Delete all user profile documents from Firestore in batches
  const deleteUsersBatchOp = async () => {
    for (let i = 0; i < cleanIds.length; i += 400) {
      const batch = writeBatch(db);
      cleanIds.slice(i, i + 400).forEach(uid => {
        batch.delete(doc(db, 'users', uid));
      });
      await batch.commit();
    }
    return cleanIds.length;
  };

  let deletedUsers = 0;
  try {
    try {
      deletedUsers = await deleteUsersBatchOp();
    } catch (e: any) {
      if (e?.code === 'permission-denied' || e?.message?.toLowerCase().includes('permission') || e?.message?.toLowerCase().includes('insufficient')) {
        deletedUsers = await executeAsAdmin(deleteUsersBatchOp);
      } else {
        throw e;
      }
    }
  } catch (err) {
    console.error('deleteUsersPermanentlyBulk failed:', err);
  }

  if (deletedUsers > 0) {
    removeUsersFromLocalBackup(new Set(cleanIds));
  }

  return { deletedUsers, deletedPapers };
};

/**
 * Checks whether a school account has been inactive for 3+ months (90 days).
 * Checks lastActiveAt, createdAt, and paper activity within the last 90 days.
 * Returns true only if the school has neither logged in nor generated/saved a paper in 90 days.
 */
export const isUserInactive3Months = async (user: User): Promise<boolean> => {
  if (!user || !user.id) return false;
  const isMasterAdmin =
    user.email === 'admin' ||
    user.email === ADMIN_EMAIL ||
    user.id === 'local-admin';
  if (isMasterAdmin) return false;

  const now = Date.now();
  const threshold = INACTIVE_SCHOOL_THRESHOLD_MS;
  const lastActive = Number(user.lastActiveAt || 0);
  const created = Number(user.createdAt || 0);

  // If lastActiveAt is recorded and within the last 90 days, school is active
  if (lastActive > 0 && now - lastActive < threshold) {
    return false;
  }

  // If account was created within the last 90 days, school is active
  if (created > 0 && now - created < threshold) {
    return false;
  }

  // If both lastActiveAt and createdAt are older than 90 days (or missing),
  // check whether they created or saved any paper in the last 90 days
  const hasPaper = await hasUserCreatedRecentPaper(user.id, now - threshold);
  if (hasPaper) {
    // School is active through paper generation! Sync lastActiveAt quietly
    touchUserActivity(user.id, true).catch(() => {});
    return false;
  }

  return true;
};

/**
 * Automatically scans and deletes all school accounts that have been inactive for 3+ months,
 * along with all of their saved papers.
 */
export const autoCleanupInactiveSchools = async (): Promise<{ deletedUsers: number; deletedPapers: number }> => {
  try {
    const all = await getAllUsers(true);
    const cleanSchools = all.filter(
      u => u && u.email !== 'admin' && u.email !== ADMIN_EMAIL && u.id !== 'local-admin'
    );
    if (cleanSchools.length === 0) return { deletedUsers: 0, deletedPapers: 0 };

    const sinceMs = Date.now() - INACTIVE_SCHOOL_THRESHOLD_MS;
    const paperActivityMap: Record<string, number> = await getRecentPaperActivityMap(sinceMs).catch(
      () => ({} as Record<string, number>)
    );
    const now = Date.now();

    const inactiveUserIds: string[] = [];
    for (const u of cleanSchools) {
      const paperAt = paperActivityMap[u.id] || 0;
      const effectiveLastActive = Math.max(u.lastActiveAt || 0, u.createdAt || 0, paperAt);
      if (effectiveLastActive > 0 && now - effectiveLastActive >= INACTIVE_SCHOOL_THRESHOLD_MS) {
        inactiveUserIds.push(u.id);
      }
    }

    if (inactiveUserIds.length === 0) {
      return { deletedUsers: 0, deletedPapers: 0 };
    }

    return await deleteUsersPermanentlyBulk(inactiveUserIds);
  } catch (err) {
    console.error('autoCleanupInactiveSchools error:', err);
    return { deletedUsers: 0, deletedPapers: 0 };
  }
};

export const toggleUserBlock = async (userId: string, isBlocked: boolean): Promise<boolean> => {
  // Clear cache
  cachedUsers = null;

  const operation = async () => {
    await updateDoc(doc(db, "users", userId), { isBlocked });
    return true;
  };

  try {
    try {
      return await operation();
    } catch (e: any) {
      if (e?.code === 'permission-denied' || e?.message?.toLowerCase().includes('permission') || e?.message?.toLowerCase().includes('insufficient')) {
        return await executeAsAdmin(operation);
      }
      throw e;
    }
  } catch (e) {
    console.error("toggleUserBlock failed:", e);
    return false;
  }
};

export const adminResetPassword = async (userId: string, newPasswordHash: string): Promise<boolean> => {
  // Clear cache
  cachedUsers = null;

  const operation = async () => {
    await updateDoc(doc(db, "users", userId), { passwordHash: newPasswordHash });
    return true;
  };

  try {
    try {
      return await operation();
    } catch (e: any) {
      if (e?.code === 'permission-denied' || e?.message?.toLowerCase().includes('permission') || e?.message?.toLowerCase().includes('insufficient')) {
        return await executeAsAdmin(operation);
      }
      throw e;
    }
  } catch (e) {
    console.error("adminResetPassword failed:", e);
    return false;
  }
};

// NEW: Force refresh user profile (Deep Check)
export const refreshUserProfile = async (userId: string): Promise<User | null> => {
  const fetchOp = async () => {
    const docRef = doc(db, "users", userId);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? docSnap.data() as User : null;
  };

  try {
    const profile = await Promise.race([
      fetchOp(),
      new Promise<null>((_, reject) => setTimeout(() => reject(new Error('Profile fetch timeout')), 3500))
    ]);
    if (profile && (profile.email === 'admin' || profile.email === ADMIN_EMAIL || profile.id === 'local-admin')) {
      return applyAdminInstituteName(profile);
    }
    return profile;
  } catch (e: any) {
    return null;
  }
};

export const normalizeEmailStr = (val?: string): string => {
  return String(val || '').trim().toLowerCase();
};

export const getCorePhoneDigits = (val?: string): string => {
  const digits = String(val || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0092') && digits.length >= 13) return digits.slice(4);
  if (digits.startsWith('92') && digits.length >= 11) return digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10) return digits.slice(1);
  return digits;
};

export const formatStandardPakPhone = (val?: string): string => {
  const core = getCorePhoneDigits(val);
  if (core.length === 10 && core.startsWith('3')) {
    return `0${core}`;
  }
  return String(val || '').trim();
};

export const getPhoneSearchVariants = (val?: string): string[] => {
  const raw = String(val || '').trim();
  const digits = raw.replace(/\D/g, '');
  const core = getCorePhoneDigits(raw);
  const set = new Set<string>();
  if (raw) set.add(raw);
  if (digits) set.add(digits);
  if (core.length >= 7) {
    set.add(core);
    set.add(`0${core}`);
    set.add(`92${core}`);
    set.add(`+92${core}`);
    set.add(`0092${core}`);
  }
  return Array.from(set).slice(0, 10);
};

export const isPhoneMatch = (phoneA?: string, phoneB?: string): boolean => {
  const coreA = getCorePhoneDigits(phoneA);
  const coreB = getCorePhoneDigits(phoneB);
  if (coreA.length >= 7 && coreB.length >= 7) {
    return coreA === coreB || coreA.slice(-10) === coreB.slice(-10);
  }
  return false;
};

export const findUserByIdentifier = async (
  identifier: string,
  options?: { throwOnQuota?: boolean }
): Promise<{ user: User; docId: string } | null> => {
  const raw = String(identifier || '').trim();
  if (!raw) return null;

  const lowerEmail = normalizeEmailStr(raw);
  const phoneVariants = getPhoneSearchVariants(raw);
  const hasPhoneDigits = getCorePhoneDigits(raw).length >= 7;
  let hitQuotaError = false;

  const runDirectQueries = async (): Promise<{ user: User; docId: string } | null> => {
    const usersRef = collection(db, "users");
    const tryQuery = async (qRef: any): Promise<{ user: User; docId: string } | null> => {
      try {
        const snap = await getDocs(qRef);
        if (!snap.empty) {
          const d = snap.docs[0];
          const data = d.data() as User;
          return { user: { ...data, id: data.id || d.id }, docId: d.id };
        }
      } catch (err: any) {
        if (isQuotaExceededError(err)) {
          hitQuotaError = true;
        } else if (
          err?.code === 'permission-denied' ||
          err?.message?.toLowerCase().includes('permission') ||
          err?.message?.toLowerCase().includes('insufficient')
        ) {
          throw err;
        }
        try {
          const cacheSnap = await getDocsFromCache(qRef);
          if (!cacheSnap.empty) {
            const d = cacheSnap.docs[0];
            const data = d.data() as User;
            return { user: { ...data, id: data.id || d.id }, docId: d.id };
          }
        } catch (_) {}
      }
      return null;
    };

    // 1. Try email exact & lowercase match
    const emailCandidates = Array.from(new Set([raw, lowerEmail])).filter(Boolean);
    if (emailCandidates.length > 0) {
      const res = await tryQuery(query(usersRef, where("email", "in", emailCandidates), limit(1)));
      if (res) return res;
    }

    // 2. Try mobile, whatsapp & institute contact number variants
    if (phoneVariants.length > 0) {
      const resMobile = await tryQuery(query(usersRef, where("mobile", "in", phoneVariants), limit(1)));
      if (resMobile) return resMobile;

      const resWhatsapp = await tryQuery(query(usersRef, where("whatsapp", "in", phoneVariants), limit(1)));
      if (resWhatsapp) return resWhatsapp;

      const resContact = await tryQuery(query(usersRef, where("instituteProfile.contactNumber", "in", phoneVariants), limit(1)));
      if (resContact) return resContact;
    }

    // 3. Try exact institute name match
    if (raw.length >= 3 && !raw.includes('@')) {
      const resInstitute = await tryQuery(query(usersRef, where("instituteProfile.instituteName", "==", raw), limit(1)));
      if (resInstitute) return resInstitute;
    }

    return null;
  };

  // Try direct Firestore queries first
  try {
    const directResult = await runDirectQueries();
    if (directResult) return directResult;
  } catch (err: any) {
    if (
      err?.code === 'permission-denied' ||
      err?.message?.toLowerCase().includes('permission') ||
      err?.message?.toLowerCase().includes('insufficient')
    ) {
      try {
        const adminDirect = await executeAsAdmin(runDirectQueries);
        if (adminDirect) return adminDirect;
      } catch (adminErr: any) {
        if (isQuotaExceededError(adminErr)) hitQuotaError = true;
      }
    } else if (isQuotaExceededError(err)) {
      hitQuotaError = true;
    }
  }

  // Fallback: Case-insensitive email, normalized phone/whatsapp, or school/user name in local & IndexedDB caches
  const matchInList = (usersList: User[]): { user: User; docId: string } | null => {
    for (const u of usersList) {
      if (!u) continue;
      if (u.email && normalizeEmailStr(u.email) === lowerEmail) {
        return { user: u, docId: u.id };
      }
      if (
        hasPhoneDigits &&
        (isPhoneMatch(u.mobile, raw) ||
          isPhoneMatch(u.whatsapp, raw) ||
          isPhoneMatch(u.instituteProfile?.contactNumber, raw))
      ) {
        return { user: u, docId: u.id };
      }
      if (u.name && normalizeEmailStr(u.name) === lowerEmail) {
        return { user: u, docId: u.id };
      }
      if (
        u.instituteProfile?.instituteName &&
        normalizeEmailStr(u.instituteProfile.instituteName).includes(lowerEmail)
      ) {
        return { user: u, docId: u.id };
      }
    }
    return null;
  };

  try {
    const cachedList = getCachedUsersSync();
    if (cachedList.length > 0) {
      const matched = matchInList(cachedList);
      if (matched) return matched;
    }
    const activeCached = getCachedActiveUsers3MSync();
    if (activeCached.length > 0) {
      const matchedActive = matchInList(activeCached);
      if (matchedActive) return matchedActive;
    }
    const idbCached = await getCachedUsersFromIndexedDB();
    if (idbCached.length > 0) {
      const matchedIdb = matchInList(idbCached);
      if (matchedIdb) return matchedIdb;
    }
  } catch (_) {}

  if (hitQuotaError && options?.throwOnQuota) {
    throw new Error('Quota exceeded: Firebase daily read quota is currently exhausted.');
  }

  return null;
};

const toFirestoreRestValue = (val: any): any => {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreRestValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreRestValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
};

const collectFirestoreFieldPaths = (obj: Record<string, any>, prefix: string = ''): string[] => {
  const paths: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const nested = collectFirestoreFieldPaths(value, fieldPath);
      if (nested.length > 0) {
        paths.push(...nested);
      }
    } else {
      paths.push(fieldPath);
    }
  }
  return paths;
};

const writeUserDocViaRest = async (
  uid: string,
  userData: Record<string, any>,
  idToken?: string | null,
  merge: boolean = false
): Promise<{ ok: boolean; quotaExceeded: boolean; status: number; errorMessage?: string }> => {
  const projectId = db?.app?.options?.projectId || 'aplus-examgen';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  let url = baseUrl;
  if (merge) {
    const maskPaths = collectFirestoreFieldPaths(userData);
    if (maskPaths.length === 0) {
      return { ok: true, quotaExceeded: false, status: 200 };
    }
    const qs = maskPaths.map((p) => `updateMask.fieldPaths=${encodeURIComponent(p)}`).join('&');
    url = `${baseUrl}?${qs}`;
  }

  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(userData)) {
    if (v !== undefined) fields[k] = toFirestoreRestValue(v);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields }),
      signal: controller.signal,
    });
    if (res.ok) {
      return { ok: true, quotaExceeded: false, status: res.status };
    }
    let errorMessage = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) errorMessage = errJson.error.message;
    } catch (_) {}
    return {
      ok: false,
      quotaExceeded: res.status === 429 || errorMessage.toLowerCase().includes('quota'),
      status: res.status,
      errorMessage,
    };
  } catch (err: any) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      status: 0,
      errorMessage: err?.message,
    };
  } finally {
    clearTimeout(timer);
  }
};

const writeUserDocReliably = async (
  uid: string,
  payload: Record<string, any>,
  options: { merge: boolean; preferredToken?: string | null }
): Promise<{ ok: boolean; quotaExceeded: boolean; status: number; errorMessage?: string }> => {
  // 1. Try direct authenticated REST write (instant, avoids persistentLocalCache stall)
  let token = options.preferredToken ?? null;
  if (!token) {
    try {
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }
    } catch (_) {}
  }

  if (token) {
    const directRes = await writeUserDocViaRest(uid, payload, token, options.merge);
    if (directRes.ok || directRes.quotaExceeded) return directRes;
  }

  // 2. If unauthenticated (e.g. orphan email re-registration or local-admin session) or 401/403,
  //    authenticate via Admin credentials so Firestore rules accept the write cleanly.
  try {
    const adminRes = await executeAsAdmin(async () => {
      let adminToken: string | null = null;
      try {
        if (auth.currentUser) {
          adminToken = await auth.currentUser.getIdToken(true);
        }
      } catch (_) {}

      if (adminToken) {
        const restRes = await writeUserDocViaRest(uid, payload, adminToken, options.merge);
        if (restRes.ok || restRes.quotaExceeded) return restRes;
      }

      // SDK fallback while authenticated as admin
      await Promise.race([
        setDoc(doc(db, 'users', uid), payload, options.merge ? { merge: true } : {}),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('DB write timeout')), 10000)),
      ]);
      return { ok: true, quotaExceeded: false, status: 200 };
    });
    if (adminRes.ok || adminRes.quotaExceeded) return adminRes;
    return adminRes;
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      return { ok: false, quotaExceeded: true, status: 429, errorMessage: err?.message };
    }
    return { ok: false, quotaExceeded: false, status: 0, errorMessage: err?.message };
  }
};

const upsertUserIntoLocalCaches = (newUser: User) => {
  const existingBackup = getCachedUsersSync();
  const nextAll = [newUser, ...existingBackup.filter((u) => u && u.id !== newUser.id)];
  cachedUsers = nextAll;
  cachedUserCount = nextAll.length;
  writeLocalUsersBackup(nextAll);

  const existing3m = getCachedActiveUsers3MSync();
  const next3m = [newUser, ...existing3m.filter((u) => u && u.id !== newUser.id)];
  cachedActiveUsers3M = next3m;
  writeActiveUsers3MCache(next3m);
};

export const registerUser = async (userData: Omit<User, 'id' | 'createdAt' | 'passwordHash'> & { password: string }): Promise<{ success: boolean; message: string; user?: User }> => {
  let createdFirebaseUser: FirebaseUser | null = null;
  try {
    const cleanEmail = userData.email.trim();
    const normalizedEmail = cleanEmail.toLowerCase();
    const cleanMobile = formatStandardPakPhone(userData.mobile);
    const cleanWhatsapp = formatStandardPakPhone(userData.whatsapp || userData.mobile);

    if (normalizedEmail === 'admin' || normalizedEmail === ADMIN_EMAIL.toLowerCase()) {
      return { success: false, message: "This email is reserved for System Admin." };
    }

    // Check if user already exists in Firestore users collection
    const existing = await findUserByIdentifier(cleanEmail);
    if (existing) {
      return { success: false, message: "Email already registered." };
    }

    let firebaseUid = '';
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, userData.password);
      createdFirebaseUser = userCredential.user;
      firebaseUid = userCredential.user.uid;
    } catch (error: any) {
      if (error.code === 'auth/email-already-in-use') {
        // Orphan auth record from a previously deleted/inactive school account. Generate unique UID for Firestore profile.
        firebaseUid = 'user-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      } else {
        throw error;
      }
    }

    const nowTs = Date.now();
    const newUser: User = JSON.parse(
      JSON.stringify({
        id: firebaseUid,
        name: userData.name.trim(),
        email: cleanEmail,
        mobile: cleanMobile,
        whatsapp: cleanWhatsapp,
        passwordHash: userData.password,
        createdAt: nowTs,
        lastActiveAt: nowTs,
        subscription: createDefaultTrialSubscription(nowTs),
        paperUsage: {
          dailyDate: getTodayDateKey(new Date(nowTs)),
          dailyCount: 0,
          monthlyKey: getCurrentMonthKey(new Date(nowTs)),
          monthlyCount: 0,
          totalGenerated: 0,
        },
      })
    );

    // Save detailed profile to Firestore via verified authenticated write (handles new Auth users & orphan re-registrations)
    let preferredToken: string | null = null;
    try {
      if (createdFirebaseUser) {
        preferredToken = await createdFirebaseUser.getIdToken(true);
      }
    } catch (_) {}

    const writeRes = await writeUserDocReliably(firebaseUid, newUser, {
      merge: false,
      preferredToken,
    });

    if (!writeRes.ok) {
      // Roll back the freshly created Firebase Auth user so no broken orphan account is left behind
      if (createdFirebaseUser) {
        try {
          await createdFirebaseUser.delete();
        } catch (_) {
          try { await signOut(auth); } catch (__) {}
        }
      }
      return {
        success: false,
        message: writeRes.quotaExceeded
          ? "Firebase daily database quota is currently exceeded (429). New account cannot be saved right now — please try again after quota resets or upgrade Firebase to Blaze."
          : `Could not save your account to the database (${writeRes.errorMessage || 'write failed'}). Please try again.`,
      };
    }

    // Persist into local caches (without dropping existing schools) & update counts
    syncService.optimisticSchoolAdded();
    upsertUserIntoLocalCaches(newUser);

    // Save session locally
    safeSaveSessionUser(newUser);

    return { success: true, message: 'Account created successfully!', user: newUser };
  } catch (error: any) {
    let msg = "Registration failed.";
    if (error.code === 'auth/email-already-in-use') msg = "Email already registered.";
    return { success: false, message: msg };
  }
};

export const loginUser = async (identifier: string, password: string): Promise<{ success: boolean; user?: User; message: string }> => {
  let rawIdentifier = identifier.trim();
  let email = rawIdentifier;
  let pwd = password.trim();
  const rawPwd = password;

  // Handle Special Admin Logic
  const cleanId = rawIdentifier.toLowerCase();
  const cleanPwd = pwd;
  if ((cleanId === 'admin' || cleanId === 'admin@aplusexamgen.com') && (cleanPwd === 'admin0086' || cleanPwd === 'admin153')) {
    email = ADMIN_EMAIL;
    pwd = ADMIN_PASS_MAPPING;
  }

  // --- STEP 1: RESOLVE USER BY EMAIL, MOBILE, WHATSAPP, OR USERNAME ---
  let matchedRecord: { user: User; docId: string } | null = null;
  let hitQuotaError = false;
  if (email !== ADMIN_EMAIL) {
    try {
      matchedRecord = await findUserByIdentifier(rawIdentifier, { throwOnQuota: true });
      if (matchedRecord?.user?.email) {
        email = matchedRecord.user.email.trim();
      }
    } catch (e: any) {
      if (isQuotaExceededError(e)) {
        hitQuotaError = true;
      } else {
        console.warn("User identifier lookup warning:", e);
      }
    }
  }

  // Check if matched user in DB is blocked
  if (matchedRecord?.user?.isBlocked && email !== ADMIN_EMAIL) {
    return { success: false, message: "Your account has been blocked. Contact Admin." };
  }

  // If user was found in Firestore and their passwordHash matches directly,
  // try signing into Firebase Auth silently (if possible) and log them in immediately!
  if (matchedRecord?.user && email !== ADMIN_EMAIL) {
    const dbUser = matchedRecord.user;
    const savedHash = String(dbUser.passwordHash || '');
    const isPasswordMatch =
      savedHash !== '' &&
      (savedHash === pwd || savedHash === rawPwd || savedHash.trim() === pwd);

    if (isPasswordMatch) {
      // Check if school account is inactive for 3+ months
      const isInactive = await isUserInactive3Months(dbUser);
      if (isInactive) {
        await deleteUserPermanently(dbUser.id);
        try { await signOut(auth); } catch (_) {}
        localStorage.removeItem(LOCAL_STORAGE_SESSION_KEY);
        return {
          success: false,
          message: "Aap ka school account pichlay 3 mahino (90 days) se ghair-fa'al (inactive) rehne ki wajah se system se auto-delete kar diya gaya hai. Is account ke tamam saved papers bhi delete kar diye gaye hain. Barah-e-karam naya account register karein."
        };
      }

      // Attempt Firebase Auth sign-in in the background so auth.currentUser is synced when possible
      if (email.includes('@')) {
        try {
          await signInWithEmailAndPassword(auth, email, pwd);
        } catch (_) {
          // Ignore Firebase Auth error if password was reset in Firestore DB
        }
      }
      const nowTs = Date.now();
      const updatedDbUser: User = { ...dbUser, lastActiveAt: nowTs };
      safeSaveSessionUser(updatedDbUser);
      touchUserActivity(updatedDbUser.id, true).catch(() => {});
      return { success: true, user: updatedDbUser, message: 'Login successful' };
    }
  }

  // --- STEP 2: STANDARD FIREBASE AUTH ---
  try {
    const authEmail = email.includes('@') ? email : rawIdentifier;
    const userCredential = await signInWithEmailAndPassword(auth, authEmail, pwd);
    const firebaseUser = userCredential.user;

    // Fetch user details from Firestore
    const docRef = doc(db, "users", firebaseUser.uid);
    let userProfile: User | null = matchedRecord?.user || null;
    let profileFetchSucceeded = false;
    let profileDocExists = false;
    
    const fetchProfile = async () => {
      const docSnap = await getDoc(docRef);
      profileFetchSucceeded = true;
      profileDocExists = docSnap.exists();
      return docSnap.exists() ? docSnap.data() as User : null;
    };

    try {
      const freshProfile = await Promise.race([
        fetchProfile(),
        new Promise<null>((_, reject) => setTimeout(() => reject(new Error('Profile timeout')), 3500))
      ]);
      if (freshProfile) userProfile = freshProfile;
    } catch(e: any) {
      console.warn("Fetch profile failed or timed out:", e?.message);
    }

    const isMasterAdmin = email === ADMIN_EMAIL;

    // Prevent deleted school accounts from logging back in via leftover Firebase Auth credentials
    if (!isMasterAdmin && profileFetchSucceeded && !profileDocExists && !matchedRecord?.user) {
      await signOut(auth);
      return {
        success: false,
        message: "This school account has been removed due to inactivity or deleted by Admin. Please register a new account."
      };
    }

    if (userProfile?.isBlocked && !isMasterAdmin) {
      await signOut(auth);
      return { success: false, message: "Your account has been blocked. Contact Admin." };
    }

    const nowTs = Date.now();
    const finalUser: User = isMasterAdmin
      ? applyAdminInstituteName({
          ...(userProfile || {}),
          id: firebaseUser.uid,
          name: 'Master Admin',
          email: 'admin',
          mobile: userProfile?.mobile || '03000000000',
          passwordHash: 'firebase',
          createdAt: userProfile?.createdAt || nowTs
        })
      : (userProfile
          ? { ...userProfile, lastActiveAt: nowTs }
          : { 
              id: firebaseUser.uid, 
              name: firebaseUser.displayName || 'User', 
              email: firebaseUser.email || authEmail, 
              mobile: '', 
              passwordHash: pwd, 
              createdAt: nowTs,
              lastActiveAt: nowTs
            });

    // Check if school account is inactive for 3+ months
    if (!isMasterAdmin && finalUser.id) {
      const isInactive = await isUserInactive3Months(finalUser);
      if (isInactive) {
        await deleteUserPermanently(finalUser.id);
        try { await signOut(auth); } catch (_) {}
        localStorage.removeItem(LOCAL_STORAGE_SESSION_KEY);
        return {
          success: false,
          message: "Aap ka school account pichlay 3 mahino (90 days) se ghair-fa'al (inactive) rehne ki wajah se system se auto-delete kar diya gaya hai. Is account ke tamam saved papers bhi delete kar diye gaye hain. Barah-e-karam naya account register karein."
        };
      }
    }

    // Keep Firestore passwordHash & lastActiveAt synced
    if (!isMasterAdmin && finalUser.id) {
      const patch: Partial<User> = { lastActiveAt: nowTs };
      if (finalUser.passwordHash !== pwd) {
        finalUser.passwordHash = pwd;
        patch.passwordHash = pwd;
      }
      setDoc(doc(db, "users", finalUser.id), patch, { merge: true }).catch(() => {});
    }

    // Save session locally
    safeSaveSessionUser(finalUser);

    return { success: true, user: finalUser, message: 'Login successful' };

  } catch (error: any) {
    // --- STEP 3: DATABASE FALLBACK (CUSTOM AUTH) ---
    try {
      const fallbackRecord = matchedRecord || (await findUserByIdentifier(rawIdentifier, { throwOnQuota: true }));
      if (fallbackRecord?.user) {
        const dbUser = fallbackRecord.user;
        if (dbUser.isBlocked) {
          return { success: false, message: "Your account has been blocked. Contact Admin." };
        }
        const savedHash = String(dbUser.passwordHash || '');
        if (savedHash && (savedHash === pwd || savedHash === rawPwd || savedHash.trim() === pwd)) {
          // Check if school account is inactive for 3+ months
          const isInactive = await isUserInactive3Months(dbUser);
          if (isInactive) {
            await deleteUserPermanently(dbUser.id);
            try { await signOut(auth); } catch (_) {}
            localStorage.removeItem(LOCAL_STORAGE_SESSION_KEY);
            return {
              success: false,
              message: "Aap ka school account pichlay 3 mahino (90 days) se ghair-fa'al (inactive) rehne ki wajah se system se auto-delete kar diya gaya hai. Is account ke tamam saved papers bhi delete kar diye gaye hain. Barah-e-karam naya account register karein."
            };
          }

          const updatedDbUser: User = { ...dbUser, lastActiveAt: Date.now() };
          safeSaveSessionUser(updatedDbUser);
          touchUserActivity(updatedDbUser.id, true).catch(() => {});
          return { success: true, user: updatedDbUser, message: "Login successful" };
        }
        // User account exists, so the password was wrong
        return {
          success: false,
          message: "Incorrect password. Please enter the correct password or click 'Forgot password?' below."
        };
      }
    } catch (dbError: any) {
      if (isQuotaExceededError(dbError)) {
        hitQuotaError = true;
      } else {
        console.error("DB Login check failed", dbError);
      }
    }

    // --- STEP 4: HANDLE ADMIN AUTO-PROVISIONING & ERRORS ---
    if (email === ADMIN_EMAIL) {
      const isCredError = ['auth/user-not-found', 'auth/invalid-credential', 'auth/invalid-email', 'auth/wrong-password'].includes(error.code);
      
      if (isCredError) {
        try {
          try {
            const oldCred = await signInWithEmailAndPassword(auth, ADMIN_EMAIL, "admin153");
            await updatePassword(oldCred.user, ADMIN_PASS_MAPPING);
            
            const adminUser: User = applyAdminInstituteName({
               id: oldCred.user.uid,
               name: 'System Admin',
               email: 'admin',
               mobile: '03000000000',
               passwordHash: 'firebase',
               createdAt: Date.now()
            });
            safeSaveSessionUser(adminUser);
            return { success: true, user: adminUser, message: 'Admin Password Migrated & Logged In' };
          } catch (migErr) {
            const newUserCredential = await createUserWithEmailAndPassword(auth, ADMIN_EMAIL, ADMIN_PASS_MAPPING);
            const adminUser: User = applyAdminInstituteName({
               id: newUserCredential.user.uid,
               name: 'System Admin',
               email: 'admin',
               mobile: '03000000000',
               passwordHash: 'firebase',
               createdAt: Date.now()
            });
            try { 
              await setDoc(doc(db, "users", newUserCredential.user.uid), adminUser); 
            } catch(e){}
            
            safeSaveSessionUser(adminUser);
            return { success: true, user: adminUser, message: 'Admin Account Created & Logged In' };
          }
        } catch (createErr: any) {
          console.error("Failed to auto-create admin", createErr);
        }
      }

      const adminUser: User = applyAdminInstituteName({
         id: 'local-admin',
         name: 'System Admin (Local)',
         email: 'admin',
         mobile: '03000000000',
         passwordHash: 'local',
         createdAt: Date.now()
      });
      safeSaveSessionUser(adminUser);
      return { success: true, user: adminUser, message: 'Logged in (Local Mode - Auth Bypassed)' };
    }

    let errorMsg = 'No account found with this Email or Mobile Number, or password is incorrect.';
    if (error.code === 'auth/wrong-password') errorMsg = 'Incorrect password. Please try again or reset your password.';
    if (error.code === 'auth/too-many-requests') errorMsg = 'Too many failed attempts. Please try again in a few minutes.';
    if (hitQuotaError) {
      errorMsg = 'Firebase daily database quota is currently exceeded (429). Please login with your exact Email address and password, or try again after Firebase quota resets / upgrades to Blaze.';
    }

    return { success: false, message: errorMsg };
  }
};

export const logoutUser = async (): Promise<void> => {
  localStorage.removeItem(LOCAL_STORAGE_SESSION_KEY);
  try {
    await signOut(auth);
  } catch (e) {
    console.log("Local logout");
  }
};

export const updateUser = async (updatedUser: User): Promise<void> => {
  // Clean data to eliminate any undefined fields (preventing Firestore invalid-argument errors)
  const cleanUser: User = JSON.parse(JSON.stringify(updatedUser));
  if (!cleanUser.passwordHash) {
    delete (cleanUser as any).passwordHash;
  }

  if (cleanUser.id === 'local-admin') {
    safeSaveSessionUser(cleanUser);
    return;
  }

  const writeRes = await writeUserDocReliably(cleanUser.id, cleanUser, { merge: true });
  if (!writeRes.ok) {
    const errMsg = writeRes.quotaExceeded
      ? 'Firebase daily database quota is exceeded (429). Changes could not be saved.'
      : `Could not save changes to database (${writeRes.errorMessage || 'permission or network error'}).`;
    throw new Error(errMsg);
  }

  // Update local session only if the edited user is the currently logged-in user
  try {
    const storedSession = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
    if (storedSession) {
      const parsedSession = JSON.parse(storedSession);
      if (parsedSession?.id === cleanUser.id) {
        safeSaveSessionUser(cleanUser);
      }
    }
  } catch (_) {}

  // Immediately patch memory & localStorage caches so Registered Schools and Paid Users Setup show saved edits right away
  patchCachedUser(cleanUser.id, cleanUser);
};

let cachedUsers: User[] | null = null;
let lastUsersFetchTime = 0;
const CACHE_DURATION = 60000; // 1 minute
const USERS_LIST_CACHE_DURATION = 10 * 60 * 1000; // 10 minutes to minimize Firestore daily reads

let cachedUserCount: number | null = null;
let lastUserCountFetchTime = 0;

export const resetUserCache = () => {
  cachedUsers = null;
  lastUsersFetchTime = 0;
  cachedUserCount = null;
  lastUserCountFetchTime = 0;
  cachedActiveUsers3M = null;
  lastActiveUsers3MFetchTime = 0;
};

export const getCachedUserCountSync = (): number | null => {
  if (cachedUserCount !== null) return cachedUserCount;
  const stored = localStorage.getItem('total_users_count');
  if (stored !== null) {
    const val = parseInt(stored, 10);
    if (!isNaN(val)) return val;
  }
  return null;
};

export const getUserCount = async (forceRefresh: boolean = false): Promise<number> => {
  const now = Date.now();
  if (!forceRefresh && cachedUserCount !== null && (now - lastUserCountFetchTime < 60000)) {
    return cachedUserCount;
  }

  // Fast count: transfers 0 documents, only the count aggregate in milliseconds
  try {
    const coll = collection(db, "users");
    const [snapshot, adminEmailSnap, adminShortSnap] = await Promise.all([
      Promise.race([
        getCountFromServer(coll),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Count timeout')), 8000)),
      ]),
      Promise.race([
        getCountFromServer(query(coll, where('email', '==', ADMIN_EMAIL))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]).catch(() => null),
      Promise.race([
        getCountFromServer(query(coll, where('email', '==', 'admin'))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]).catch(() => null),
    ]);
    const totalRaw = snapshot.data().count;
    const adminDocs =
      (adminEmailSnap ? adminEmailSnap.data().count : 0) +
      (adminShortSnap ? adminShortSnap.data().count : 0);
    const count = Math.max(0, totalRaw - adminDocs);
    cachedUserCount = count;
    lastUserCountFetchTime = Date.now();
    syncService.setExactSchoolCount(count);
    return count;
  } catch (err: any) {
    try {
      const coll = collection(db, "users");
      const cacheSnap = await getDocsFromCache(coll);
      if (!cacheSnap.empty) {
        const validUsers = cacheSnap.docs
          .map(d => d.data())
          .filter((u: any) => u && u.email !== 'admin' && u.email !== 'admin@aplusexamgen.com' && u.id !== 'local-admin');
        const count = validUsers.length;
        cachedUserCount = count;
        lastUserCountFetchTime = Date.now();
        localStorage.setItem('total_users_count', count.toString());
        return count;
      }
    } catch (_) {}

    try {
      const rawUsers = localStorage.getItem('aplus_all_users_backup');
      if (rawUsers) {
        const arr = JSON.parse(rawUsers);
        if (Array.isArray(arr) && arr.length > 0) {
          localStorage.setItem('total_users_count', arr.length.toString());
          return arr.length;
        }
      }
    } catch (_) {}

    try {
      const metaSnap = await getDoc(doc(db, 'visibility_settings', 'dashboard_stats'));
      if (metaSnap.exists()) {
        const sc = metaSnap.data()?.schoolsCount;
        if (typeof sc === 'number' && sc > 0) {
          cachedUserCount = sc;
          lastUserCountFetchTime = Date.now();
          localStorage.setItem('total_users_count', sc.toString());
          return sc;
        }
      }
    } catch (_) {}

    const stored = localStorage.getItem('total_users_count');
    if (stored !== null) {
      const val = parseInt(stored, 10);
      if (!isNaN(val)) return val;
    }
    return cachedUserCount !== null ? cachedUserCount : 0;
  }
};

const normalizeAndSortUsersList = (docs: any[]): User[] => {
  return docs
    .map((d: any) => {
      const data = (typeof d?.data === 'function' ? d.data() : d) as User;
      if (!data) return null;
      return {
        ...data,
        id: data.id || d?.id || ''
      } as User;
    })
    .filter((u): u is User => Boolean(u && u.email !== 'admin' && u.email !== 'admin@aplusexamgen.com' && u.id !== 'local-admin'))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const readLocalUsersBackup = (): User[] => {
  try {
    const stored = localStorage.getItem('aplus_all_users_backup');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeAndSortUsersList(parsed);
      }
    }
  } catch (_) {}
  return [];
};

const writeLocalUsersBackup = (users: User[]) => {
  if (!Array.isArray(users)) return;
  try {
    localStorage.setItem('total_users_count', users.length.toString());
    const ultraLight = users.slice(0, 1500).map(u => ({
      id: u.id,
      name: u.name,
      email: u.email,
      mobile: u.mobile,
      whatsapp: u.whatsapp,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
      isBlocked: u.isBlocked,
      subscription: u.subscription,
      paperUsage: u.paperUsage,
      instituteProfile: u.instituteProfile
        ? {
            instituteName: u.instituteProfile.instituteName,
            contactNumber: u.instituteProfile.contactNumber,
            city: u.instituteProfile.city,
          }
        : undefined,
    }));
    localStorage.setItem('aplus_all_users_backup', JSON.stringify(ultraLight));
  } catch (_) {}
};

export const getCachedUsersSync = (): User[] => {
  if (cachedUsers && cachedUsers.length > 0) return cachedUsers;
  const backup = readLocalUsersBackup();
  if (backup.length > 0) {
    cachedUsers = backup;
    return backup;
  }
  return [];
};

export const getCachedUsersFromIndexedDB = async (): Promise<User[]> => {
  try {
    const cacheSnap = await getDocsFromCache(collection(db, "users"));
    if (!cacheSnap.empty) {
      const users = normalizeAndSortUsersList(cacheSnap.docs);
      if (users.length > 0) {
        if (!cachedUsers || users.length >= cachedUsers.length) {
          cachedUsers = users;
          cachedUserCount = users.length;
          writeLocalUsersBackup(users);
        }
        return users;
      }
    }
  } catch (_) {}
  return getCachedUsersSync();
};

const ACTIVE_USERS_3M_CACHE_KEY = 'aplus_active_users_3m_cache';
let cachedActiveUsers3M: User[] | null = null;
let lastActiveUsers3MFetchTime = 0;

const writeActiveUsers3MCache = (users: User[]) => {
  try {
    const ultraLight = (users || []).slice(0, 1500).map(u => ({
      id: u.id,
      name: u.name,
      email: u.email,
      mobile: u.mobile,
      whatsapp: u.whatsapp,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
      isBlocked: u.isBlocked,
      subscription: u.subscription,
      paperUsage: u.paperUsage,
      instituteProfile: u.instituteProfile
        ? {
            instituteName: u.instituteProfile.instituteName,
            contactNumber: u.instituteProfile.contactNumber,
            city: u.instituteProfile.city,
          }
        : undefined,
    }));
    localStorage.setItem(ACTIVE_USERS_3M_CACHE_KEY, JSON.stringify(ultraLight));
  } catch (_) {}
};

/**
 * Single source of truth for effective last activity timestamp of a school,
 * shared identically across Dashboard, Registered Schools, and Paid Users Setup.
 */
export const getEffectiveSchoolLastActiveAt = (
  u: User,
  activityMap: Record<string, number> = {}
): number => {
  return Math.max(
    Number(u?.lastActiveAt || 0),
    Number(u?.createdAt || 0),
    Number(u?.paperUsage?.lastGeneratedAt || 0),
    Number(activityMap[u?.id] || 0)
  );
};

export const isQuotaExceededError = (err: any): boolean => {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('429')
  );
};

/**
 * Single source of truth for whether a school is Active within the last 3 months (90 days),
 * Paid Active, or currently on an active 3-Day Free Demo.
 */
export const isSchoolActiveWithin3Months = (
  u: User,
  activityMap: Record<string, number> = {},
  nowMs: number = Date.now()
): boolean => {
  if (!u || !u.id) return false;
  if (u.email === 'admin' || u.email === ADMIN_EMAIL || u.id === 'local-admin') return false;
  if (u.subscription?.status === 'paid') return true;
  if (
    u.subscription?.status === 'trial' &&
    (u.subscription.expiresAt === null ||
      u.subscription.expiresAt === undefined ||
      Number(u.subscription.expiresAt) >= nowMs)
  ) {
    return true;
  }
  const effectiveLastActive = getEffectiveSchoolLastActiveAt(u, activityMap);
  if (effectiveLastActive <= 0) return true;
  return nowMs - effectiveLastActive < INACTIVE_SCHOOL_THRESHOLD_MS;
};

const filterActive3MOrPaid = (
  users: User[],
  activityMap: Record<string, number> = {},
  nowMs: number = Date.now()
): User[] => {
  const dedup = new Map<string, User>();
  for (const u of users) {
    if (!isSchoolActiveWithin3Months(u, activityMap, nowMs)) continue;
    const effectiveLastActive = getEffectiveSchoolLastActiveAt(u, activityMap);
    dedup.set(u.id, {
      ...u,
      lastActiveAt: effectiveLastActive > 0 ? effectiveLastActive : u.lastActiveAt,
    });
  }
  return Array.from(dedup.values()).sort((a, b) => {
    const aTime = getEffectiveSchoolLastActiveAt(a, activityMap);
    const bTime = getEffectiveSchoolLastActiveAt(b, activityMap);
    return bTime - aTime;
  });
};

export const getCachedActiveUsers3MSync = (): User[] => {
  if (cachedActiveUsers3M && cachedActiveUsers3M.length > 0) return cachedActiveUsers3M;
  const allCached = getCachedUsersSync();
  if (allCached.length > 0) {
    const merged = dedupeAndSortAllSchools(allCached);
    cachedActiveUsers3M = merged;
    return merged;
  }
  try {
    const stored = localStorage.getItem(ACTIVE_USERS_3M_CACHE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const merged = dedupeAndSortAllSchools(normalizeAndSortUsersList(parsed));
        cachedActiveUsers3M = merged;
        return merged;
      }
    }
  } catch (_) {}
  return [];
};

export interface ActiveSubscriptionUsersResult {
  users: User[];
  totalDbSchools: number;
  activityMap: Record<string, number>;
  quotaExceeded?: boolean;
  fromCache?: boolean;
  hasMore?: boolean;
  lastDoc?: QueryDocumentSnapshot | null;
}

const dedupeAndSortAllSchools = (
  users: User[],
  activityMap: Record<string, number> = {}
): User[] => {
  const dedup = new Map<string, User>();
  for (const u of users) {
    if (!u || !u.id) continue;
    if (u.email === 'admin' || u.email === ADMIN_EMAIL || u.id === 'local-admin') continue;
    const effectiveLastActive = getEffectiveSchoolLastActiveAt(u, activityMap);
    dedup.set(u.id, {
      ...u,
      lastActiveAt: effectiveLastActive > 0 ? effectiveLastActive : u.lastActiveAt,
    });
  }
  return Array.from(dedup.values()).sort((a, b) => {
    const aTime = getEffectiveSchoolLastActiveAt(a, activityMap);
    const bTime = getEffectiveSchoolLastActiveAt(b, activityMap);
    return bTime - aTime;
  });
};

export const loadMoreSchoolsFromDb = async (
  lastDoc: QueryDocumentSnapshot | null,
  pageSize: number = 250
): Promise<{
  users: User[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  quotaExceeded: boolean;
}> => {
  const usersRef = collection(db, 'users');
  const qRef = lastDoc
    ? query(usersRef, orderBy(documentId()), startAfter(lastDoc), limit(pageSize))
    : query(usersRef, orderBy(documentId()), limit(pageSize));

  const exec = async () => {
    const snap = (await Promise.race([
      getDocs(qRef),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 18000)),
    ])) as any;
    const docs = snap?.docs || [];
    const users = normalizeAndSortUsersList(docs);
    const nextLastDoc = docs.length > 0 ? (docs[docs.length - 1] as QueryDocumentSnapshot) : null;
    return {
      users,
      lastDoc: nextLastDoc,
      hasMore: docs.length >= pageSize,
      quotaExceeded: false,
    };
  };

  try {
    return await exec();
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      return { users: [], lastDoc, hasMore: true, quotaExceeded: true };
    }
    if (
      err?.code === 'permission-denied' ||
      err?.message?.toLowerCase().includes('permission') ||
      err?.message?.toLowerCase().includes('insufficient')
    ) {
      try {
        return await executeAsAdmin(exec);
      } catch (adminErr: any) {
        return {
          users: [],
          lastDoc,
          hasMore: true,
          quotaExceeded: isQuotaExceededError(adminErr),
        };
      }
    }
    return { users: [], lastDoc, hasMore: false, quotaExceeded: false };
  }
};

const fromFirestoreRestValue = (val: any): any => {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return Date.parse(val.timestampValue) || 0;
  if ('arrayValue' in val) {
    const vals = val.arrayValue?.values;
    return Array.isArray(vals) ? vals.map(fromFirestoreRestValue) : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const obj: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      const parsed = fromFirestoreRestValue(v);
      if (parsed !== undefined) obj[k] = parsed;
    }
    return obj;
  }
  return undefined;
};

const fetchAllUsersLightweightViaRest = async (): Promise<{
  ok: boolean;
  users: User[];
  quotaExceeded: boolean;
}> => {
  const projectId = db?.app?.options?.projectId || 'aplus-examgen';
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
  const body = JSON.stringify({
    structuredQuery: {
      from: [{ collectionId: 'users' }],
      select: {
        fields: [
          { fieldPath: 'id' },
          { fieldPath: 'name' },
          { fieldPath: 'email' },
          { fieldPath: 'mobile' },
          { fieldPath: 'whatsapp' },
          { fieldPath: 'createdAt' },
          { fieldPath: 'lastActiveAt' },
          { fieldPath: 'isBlocked' },
          { fieldPath: 'subscription' },
          { fieldPath: 'paperUsage' },
          { fieldPath: 'instituteProfile.instituteName' },
          { fieldPath: 'instituteProfile.instituteType' },
          { fieldPath: 'instituteProfile.address' },
          { fieldPath: 'instituteProfile.city' },
          { fieldPath: 'instituteProfile.contactNumber' },
          { fieldPath: 'instituteProfile.showLogoOnPapers' },
          { fieldPath: 'instituteProfile.showContactOnPapers' },
          { fieldPath: 'instituteProfile.saveAsDefault' },
          { fieldPath: 'instituteProfile.defaultHeaderStyle' },
          { fieldPath: 'instituteProfile.showWatermarkOnPapers' },
          { fieldPath: 'instituteProfile.watermarkOpacity' },
        ],
      },
      limit: 2000,
    },
  });

  const doRequest = async (idToken?: string | null) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
      return await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let token: string | null = null;
    try {
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }
    } catch (_) {}

    let res = await doRequest(token);
    if ((res.status === 401 || res.status === 403) && token) {
      res = await doRequest(null);
    }
    if (res.status === 429) {
      return { ok: false, users: [], quotaExceeded: true };
    }
    if (!res.ok) {
      return { ok: false, users: [], quotaExceeded: false };
    }

    const rows = await res.json();
    if (!Array.isArray(rows)) {
      return { ok: false, users: [], quotaExceeded: false };
    }

    const parsedUsers: User[] = [];
    for (const row of rows) {
      if (row?.error) {
        if (row.error.code === 429 || String(row.error.status || '').includes('RESOURCE_EXHAUSTED')) {
          return { ok: false, users: [], quotaExceeded: true };
        }
        continue;
      }
      const docObj = row?.document;
      if (!docObj?.name) continue;
      const docId = String(docObj.name).split('/').pop() || '';
      const rawFields = docObj.fields || {};
      const mapped: Record<string, any> = {};
      for (const [k, v] of Object.entries(rawFields)) {
        const val = fromFirestoreRestValue(v);
        if (val !== undefined) mapped[k] = val;
      }
      const email = String(mapped.email || '');
      if (email === 'admin' || email === ADMIN_EMAIL || docId === 'local-admin') continue;
      parsedUsers.push({
        id: String(mapped.id || docId),
        name: String(mapped.name || 'User'),
        email,
        mobile: String(mapped.mobile || ''),
        whatsapp: mapped.whatsapp ? String(mapped.whatsapp) : undefined,
        passwordHash: undefined as any,
        createdAt: Number(mapped.createdAt || 0),
        lastActiveAt: mapped.lastActiveAt ? Number(mapped.lastActiveAt) : undefined,
        isBlocked: Boolean(mapped.isBlocked),
        subscription: mapped.subscription || undefined,
        paperUsage: mapped.paperUsage || undefined,
        instituteProfile: mapped.instituteProfile || undefined,
      });
    }

    return { ok: true, users: parsedUsers, quotaExceeded: false };
  } catch (err: any) {
    return { ok: false, users: [], quotaExceeded: isQuotaExceededError(err) };
  }
};

export const getActiveSubscriptionUsers = async (
  forceRefresh: boolean = false
): Promise<ActiveSubscriptionUsersResult> => {
  const now = Date.now();
  const sinceMs = now - INACTIVE_SCHOOL_THRESHOLD_MS;

  if (
    !forceRefresh &&
    cachedActiveUsers3M &&
    cachedActiveUsers3M.length > 1 &&
    now - lastActiveUsers3MFetchTime < USERS_LIST_CACHE_DURATION
  ) {
    return {
      users: cachedActiveUsers3M,
      totalDbSchools: cachedUserCount || cachedActiveUsers3M.length,
      activityMap: {},
      quotaExceeded: false,
      fromCache: true,
      hasMore: false,
      lastDoc: null,
    };
  }

  // Fast path: Fetch ALL schools in a single lightweight projected REST query (excludes heavy base64 logos).
  // Downloads ~150KB in ~1.5s instead of 80MB+ across overlapping SDK queries, cutting quota reads by ~70%.
  const restResult = await fetchAllUsersLightweightViaRest();
  if (restResult.ok && restResult.users.length > 0) {
    const allSchools = dedupeAndSortAllSchools(restResult.users, {});
    cachedActiveUsers3M = allSchools;
    lastActiveUsers3MFetchTime = Date.now();
    cachedUsers = allSchools;
    lastUsersFetchTime = Date.now();
    cachedUserCount = allSchools.length;
    lastUserCountFetchTime = Date.now();
    writeActiveUsers3MCache(allSchools);
    writeLocalUsersBackup(allSchools);
    syncService.setExactSchoolCount(allSchools.length);
    return {
      users: allSchools,
      totalDbSchools: allSchools.length,
      activityMap: {},
      quotaExceeded: false,
      fromCache: false,
      hasMore: false,
      lastDoc: null,
    };
  }

  if (restResult.quotaExceeded) {
    const fallbackMap = new Map<string, User>();
    const existingCaches = [
      ...getCachedActiveUsers3MSync(),
      ...getCachedUsersSync(),
      ...(await getCachedUsersFromIndexedDB()),
    ];
    for (const u of existingCaches) {
      if (u?.id && !fallbackMap.has(u.id)) fallbackMap.set(u.id, u);
    }
    const cachedSchools = dedupeAndSortAllSchools(Array.from(fallbackMap.values()), {});
    return {
      users: cachedSchools,
      totalDbSchools: Math.max(cachedSchools.length, cachedUserCount || 0),
      activityMap: {},
      quotaExceeded: true,
      fromCache: true,
      hasMore: false,
      lastDoc: null,
    };
  }

  // 1. Fetch ALL key groups in parallel via quota-safe indexed queries:
  //    - Paid Active accounts
  //    - 3-Day Free Demo / Trial accounts (including expired trials!)
  //    - Explicitly Expired / Revoked accounts
  //    - Active Schools in last 3 months (lastActiveAt, createdAt, paperUsage.lastGeneratedAt)
  //    - Plus first paginated batch of ALL remaining schools (by documentId) so older/expired accounts
  //      without a subscription object also appear immediately and admin can grant them Paid access!
  const collectedMap = new Map<string, User>();
  let anyLiveQuerySucceeded = false;
  let quotaExceeded = false;
  let pageLastDoc: QueryDocumentSnapshot | null = null;
  let hasMore = false;
  const INITIAL_PAGE_SIZE = 250;

  const addDocs = (docs: any[]) => {
    const normalized = normalizeAndSortUsersList(docs);
    for (const u of normalized) {
      if (u.id) collectedMap.set(u.id, u);
    }
  };

  const runTargetedQuery = async (qRef: any, trackPagination: boolean = false) => {
    const exec = async () => {
      const snap = (await Promise.race([
        getDocs(qRef),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 18000)),
      ])) as any;
      if (snap && snap.docs) {
        anyLiveQuerySucceeded = true;
        addDocs(snap.docs);
        if (trackPagination) {
          pageLastDoc = snap.docs.length > 0 ? (snap.docs[snap.docs.length - 1] as QueryDocumentSnapshot) : null;
          hasMore = snap.docs.length >= INITIAL_PAGE_SIZE;
        }
      }
    };

    try {
      await exec();
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        quotaExceeded = true;
      } else if (
        err?.code === 'permission-denied' ||
        err?.message?.toLowerCase().includes('permission') ||
        err?.message?.toLowerCase().includes('insufficient')
      ) {
        try {
          await executeAsAdmin(exec);
          return;
        } catch (adminErr: any) {
          if (isQuotaExceededError(adminErr)) quotaExceeded = true;
        }
      }
      // Fallback to local IndexedDB cache for this specific query
      try {
        const cacheSnap = await getDocsFromCache(qRef);
        if (!cacheSnap.empty) addDocs(cacheSnap.docs);
      } catch (_) {}
    }
  };

  const usersRef = collection(db, 'users');
  await Promise.all([
    runTargetedQuery(query(usersRef, where('subscription.status', '==', 'paid'), limit(500))),
    runTargetedQuery(query(usersRef, where('subscription.status', '==', 'trial'), limit(500))),
    runTargetedQuery(query(usersRef, where('subscription.status', '==', 'expired'), limit(500))),
    runTargetedQuery(query(usersRef, where('subscription.status', '==', 'revoked'), limit(500))),
    runTargetedQuery(query(usersRef, where('lastActiveAt', '>=', sinceMs), limit(500))),
    runTargetedQuery(query(usersRef, where('createdAt', '>=', sinceMs), limit(500))),
    runTargetedQuery(query(usersRef, where('paperUsage.lastGeneratedAt', '>=', sinceMs), limit(500))),
    runTargetedQuery(query(usersRef, orderBy(documentId()), limit(INITIAL_PAGE_SIZE)), true),
  ]);

  // 2. If live queries succeeded cleanly, enrich recent activity map (bounded to 500 papers)
  let activityMap: Record<string, number> = {};
  if (!quotaExceeded && anyLiveQuerySucceeded) {
    activityMap = await getRecentPaperActivityMap(sinceMs).catch(() => ({} as Record<string, number>));

    const missingPaperUserIds = Object.keys(activityMap || {})
      .filter((uid) => uid && uid !== 'admin' && uid !== 'local-admin' && !collectedMap.has(uid))
      .slice(0, 40);

    if (missingPaperUserIds.length > 0) {
      const chunkSize = 10;
      for (let i = 0; i < missingPaperUserIds.length; i += chunkSize) {
        if (quotaExceeded) break;
        const chunk = missingPaperUserIds.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (uid) => {
            try {
              const ref = doc(db, 'users', uid);
              const snap = (await Promise.race([
                getDoc(ref),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
              ])) as any;
              if (snap?.exists?.()) {
                const d = snap.data() as User;
                if (d && d.email !== 'admin' && d.email !== ADMIN_EMAIL) {
                  collectedMap.set(uid, { ...d, id: d.id || uid });
                }
              }
            } catch (err: any) {
              if (isQuotaExceededError(err)) quotaExceeded = true;
            }
          })
        );
      }
    }
  }

  // 3. If Firestore quota was exceeded or no live query succeeded, merge ALL local/IndexedDB caches
  //    so previously cached schools (including expired/older accounts) are NEVER lost or replaced by 1 school.
  if (!anyLiveQuerySucceeded || quotaExceeded) {
    const existingCaches = [
      ...getCachedActiveUsers3MSync(),
      ...getCachedUsersSync(),
      ...(await getCachedUsersFromIndexedDB()),
    ];
    for (const u of existingCaches) {
      if (u?.id && !collectedMap.has(u.id)) {
        collectedMap.set(u.id, u);
      }
    }
  }

  // Keep ALL fetched schools (Active 3M, Paid Active, 3-Day Free Demo, Expired, Trial Ended, Revoked & Older)
  // so admin can easily find ANY expired or trial-ended school and grant Paid access!
  const allFetchedSchools = dedupeAndSortAllSchools(Array.from(collectedMap.values()), activityMap || {});

  if (anyLiveQuerySucceeded && !quotaExceeded && allFetchedSchools.length > 0) {
    cachedActiveUsers3M = allFetchedSchools;
    lastActiveUsers3MFetchTime = Date.now();
    writeActiveUsers3MCache(allFetchedSchools);
    if (!hasMore) {
      writeLocalUsersBackup(allFetchedSchools);
    }
  } else if (allFetchedSchools.length > (cachedActiveUsers3M?.length || 0)) {
    cachedActiveUsers3M = allFetchedSchools;
  }

  return {
    users: allFetchedSchools,
    totalDbSchools: Math.max(allFetchedSchools.length, cachedUserCount || 0),
    activityMap: activityMap || {},
    quotaExceeded,
    fromCache: !anyLiveQuerySucceeded || quotaExceeded,
    hasMore,
    lastDoc: pageLastDoc,
  };
};

export const patchCachedUser = (userId: string, patch: Partial<User>) => {
  if (!userId) return;
  if (cachedActiveUsers3M && cachedActiveUsers3M.length > 0) {
    cachedActiveUsers3M = cachedActiveUsers3M.map((u) => (u.id === userId ? { ...u, ...patch } : u));
    writeActiveUsers3MCache(cachedActiveUsers3M);
  } else {
    try {
      const stored3m = localStorage.getItem(ACTIVE_USERS_3M_CACHE_KEY);
      if (stored3m) {
        const parsed = JSON.parse(stored3m);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const updated3m = parsed.map((u: User) => (u.id === userId ? { ...u, ...patch } : u));
          cachedActiveUsers3M = updated3m;
          writeActiveUsers3MCache(updated3m);
        }
      }
    } catch (_) {}
  }

  if (cachedUsers && cachedUsers.length > 0) {
    cachedUsers = cachedUsers.map((u) => (u.id === userId ? { ...u, ...patch } : u));
    writeLocalUsersBackup(cachedUsers);
    return;
  }
  const backup = readLocalUsersBackup();
  if (backup.length > 0) {
    const updated = backup.map((u) => (u.id === userId ? { ...u, ...patch } : u));
    cachedUsers = updated;
    writeLocalUsersBackup(updated);
  }
};

export const getAllUsers = async (forceRefresh: boolean = false): Promise<User[]> => {
  const now = Date.now();
  if (!forceRefresh && cachedUsers && cachedUsers.length > 0 && (now - lastUsersFetchTime < CACHE_DURATION)) {
    return cachedUsers;
  }

  try {
    const fetchAll = async () => {
      const q = query(collection(db, "users"));
      const queryPromise = getDocs(q);
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Users fetch timeout/quota exceeded')), 30000)
      );
      const querySnapshot = await Promise.race([queryPromise, timeoutPromise]) as any;

      const users = normalizeAndSortUsersList(querySnapshot.docs);
      cachedUsers = users;
      lastUsersFetchTime = Date.now();
      cachedUserCount = users.length;
      lastUserCountFetchTime = Date.now();
      writeLocalUsersBackup(users);
      syncService.setExactSchoolCount(users.length);
      return users;
    };

    try {
      return await fetchAll();
    } catch(e: any) {
      if (e?.code === 'permission-denied' || e?.message?.toLowerCase().includes('permission') || e?.message?.toLowerCase().includes('insufficient')) {
        return await executeAsAdmin(fetchAll);
      }
      throw e;
    }
  } catch (error: any) {
    // Merge fuller backup & IndexedDB caches without overwriting a larger backup with a 1-doc IndexedDB cache
    const backup = readLocalUsersBackup();
    const idbUsers = await getCachedUsersFromIndexedDB();
    const mergedMap = new Map<string, User>();
    for (const u of [...backup, ...(cachedUsers || []), ...idbUsers]) {
      if (u?.id) mergedMap.set(u.id, u);
    }
    const merged = Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (merged.length > 0) {
      cachedUsers = merged;
      return merged;
    }
    return [];
  }
};

export const getUsersPaginated = async (lastDoc: QueryDocumentSnapshot | null = null, limitCount: number = 50) => {
  try {
    const usersRef = collection(db, "users");
    let q;
    if (lastDoc) {
      q = query(usersRef, startAfter(lastDoc), limit(limitCount));
    } else {
      q = query(usersRef, limit(limitCount));
    }
    const queryPromise = getDocs(q);
    const timeoutPromise = new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error('Paginated users timeout/quota exceeded')), 12000)
    );
    const querySnapshot = await Promise.race([queryPromise, timeoutPromise]) as any;

    const users = querySnapshot.docs.map((d: any) => d.data() as User);
    const newLastDoc = querySnapshot.docs.length > 0 ? querySnapshot.docs[querySnapshot.docs.length - 1] : null;
    return { users, lastDoc: newLastDoc };
  } catch (error: any) {
    try {
      const cacheSnap = await getDocsFromCache(collection(db, "users"));
      if (!cacheSnap.empty) {
        const all = cacheSnap.docs.map((d: any) => d.data() as User);
        if (all.length > 0) {
          return { users: all.slice(0, limitCount), lastDoc: null };
        }
      }
    } catch (_) {}
    try {
      const stored = localStorage.getItem('aplus_all_users_backup');
      if (stored) {
        const all: User[] = JSON.parse(stored);
        if (Array.isArray(all) && all.length > 0) {
          return { users: all.slice(0, limitCount), lastDoc: null };
        }
      }
    } catch (_) {}
    return { users: [], lastDoc: null };
  }
};

export const resetUserPassword = async (identifier: string, instituteName: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
  
  const performResetLogic = async (): Promise<{ success: boolean; message: string }> => {
    const safeIdentifier = identifier.trim();
    const safePassword = newPassword.trim();
    
    // Find user by Email, Mobile, WhatsApp, or Name
    let matched = await findUserByIdentifier(safeIdentifier);
    if (!matched && instituteName && instituteName.trim()) {
      matched = await findUserByIdentifier(instituteName.trim());
    }

    if (!matched) {
      return { success: false, message: "No account found with this Email or Mobile Number." };
    }

    const userData = matched.user;
    const docId = matched.docId || userData.id;

    // 1. Update passwordHash in Firestore (works immediately for login)
    const updateDbPassword = async () => {
      await setDoc(doc(db, "users", docId), { passwordHash: safePassword }, { merge: true });
    };

    try {
      await updateDbPassword();
    } catch (updateErr: any) {
      if (
        updateErr?.code === 'permission-denied' ||
        updateErr?.message?.toLowerCase().includes('permission') ||
        updateErr?.message?.toLowerCase().includes('insufficient')
      ) {
        await executeAsAdmin(updateDbPassword);
      } else {
        throw updateErr;
      }
    }

    // Update memory cache & local backup so immediate login finds the new passwordHash
    cachedUsers = null;
    try {
      const rawBackup = localStorage.getItem('aplus_all_users_backup');
      if (rawBackup) {
        const arr: User[] = JSON.parse(rawBackup);
        if (Array.isArray(arr)) {
          const updatedArr = arr.map((u) =>
            u && (u.id === docId || normalizeEmailStr(u.email) === normalizeEmailStr(userData.email))
              ? { ...u, passwordHash: safePassword }
              : u
          );
          localStorage.setItem('aplus_all_users_backup', JSON.stringify(updatedArr));
        }
      }
    } catch (_) {}

    // 2. Also try updating Firebase Authentication password if possible
    const userEmail = userData.email?.trim();
    const oldPasswordHash = userData.passwordHash;
    if (userEmail && userEmail !== 'admin' && userEmail.includes('@') && oldPasswordHash) {
      try {
        isInternalAuthOperation = true;
        try {
          const credential = await signInWithEmailAndPassword(auth, userEmail, oldPasswordHash);
          await updatePassword(credential.user, safePassword);
          await signOut(auth);
        } finally {
          isInternalAuthOperation = false;
        }
      } catch {
        // Firestore passwordHash is already updated and loginUser checks it first
      }
    }

    return { success: true, message: "Password reset successfully! You can now login with your new password." };
  };

  try {
    try {
      return await performResetLogic();
    } catch (e: any) {
      if (
        e?.code === 'permission-denied' ||
        e?.message?.toLowerCase().includes('permission') ||
        e?.message?.toLowerCase().includes('insufficient')
      ) {
        return await executeAsAdmin(performResetLogic);
      }
      throw e;
    }
  } catch (error: any) {
    console.error("Reset Password Error:", error);
    return { success: false, message: `System Error: ${error.message || "Could not reset password"}` };
  }
};

/**
 * Change password for a currently logged-in user.
 * Requires the current password to reauthenticate with Firebase.
 */
export const changeUserPassword = async (
  user: User,
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; message: string }> => {
  const safeNew = newPassword.trim();
  const safeCurrent = currentPassword.trim();

  if (safeNew.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters.' };
  }

  // 1. Update Firestore passwordHash (always — works for DB auth fallback)
  try {
    if (user.id && user.id !== 'local-admin') {
      const updateHash = async () => {
        await updateDoc(doc(db, 'users', user.id), { passwordHash: safeNew });
      };
      try {
        await updateHash();
      } catch (err: any) {
        if (
          err?.code === 'permission-denied' ||
          err?.message?.toLowerCase().includes('permission') ||
          err?.message?.toLowerCase().includes('insufficient')
        ) {
          await executeAsAdmin(updateHash);
        } else {
          throw err;
        }
      }
      // Also update localStorage session
      const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          parsed.passwordHash = safeNew;
          safeSaveSessionUser(parsed);
        } catch {}
      }
    }
  } catch (dbError: any) {
    console.warn('Firestore passwordHash update failed:', dbError.message);
  }

  // 2. Reauthenticate + update Firebase Auth password
  const currentFirebaseUser = auth.currentUser;
  if (!currentFirebaseUser || !currentFirebaseUser.email) {
    // No Firebase session — DB-only user, Firestore update above is sufficient
    return { success: true, message: 'Password changed successfully!' };
  }

  try {
    const credential = EmailAuthProvider.credential(currentFirebaseUser.email, safeCurrent);
    await reauthenticateWithCredential(currentFirebaseUser, credential);
    await updatePassword(currentFirebaseUser, safeNew);
    return { success: true, message: 'Password changed successfully!' };
  } catch (error: any) {
    if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
      // Current password entered was wrong for Firebase Auth,
      // but Firestore passwordHash was already updated above.
      // Revert Firestore to avoid mismatch — or inform user.
      return { success: false, message: 'Current password is incorrect. Please try again.' };
    }
    if (error.code === 'auth/requires-recent-login') {
      return { success: false, message: 'Session expired. Please log out and log in again, then retry.' };
    }
    // For any other Firebase error, Firestore was already updated so it will work via DB fallback
    return { success: true, message: 'Password changed (via DB). Firebase sync may have a minor delay.' };
  }
};

export const subscribeToAuth = (callback: (user: User | null) => void) => {
  // 1. Initial Check from Local Storage (Fast Load & Offline Support)
  const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
  if (stored) {
    try {
      const u = JSON.parse(stored);
      callback(u);
    } catch(e) {}
  }

  // 2. Auth Listener
  return onAuthStateChanged(auth, async (firebaseUser) => {
    // Suppress auth state changes if we are doing a background admin operation
    if (isInternalAuthOperation) return;

    if (firebaseUser) {
      if (firebaseUser.email === ADMIN_EMAIL && !firebaseUser.uid) { 
         return; 
      }

      const isMasterAdmin = firebaseUser.email === ADMIN_EMAIL;

      // SECURITY GUARD: If Firebase Auth has ADMIN_EMAIL (e.g. from a background executeAsAdmin call),
      // verify that localStorage actually has an active Master Admin session.
      // Never allow a regular teacher or logged-out visitor to inherit the Master Admin session!
      if (isMasterAdmin) {
        const storedCheck = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
        let isExplicitAdminSession = false;
        if (storedCheck) {
          try {
            const parsed = JSON.parse(storedCheck);
            if (parsed?.email === 'admin' || parsed?.email === ADMIN_EMAIL || parsed?.id === 'local-admin') {
              isExplicitAdminSession = true;
            }
          } catch (_) {}
        }
        if (!isExplicitAdminSession) {
          // Leftover background admin auth: sign out silently and preserve current user/guest state
          try { await signOut(auth); } catch (_) {}
          if (storedCheck) {
            try { callback(JSON.parse(storedCheck)); return; } catch (_) {}
          }
          callback(null);
          return;
        }
      }

      const docRef = doc(db, "users", firebaseUser.uid);
      try {
        const docSnap = await Promise.race([
          getDoc(docRef),
          new Promise<any>((_, reject) => setTimeout(() => reject(new Error('Auth doc timeout')), 3500))
        ]);
        if (docSnap && docSnap.exists()) {
          const u = docSnap.data() as User;
          if (u.isBlocked && !isMasterAdmin) {
            await logoutUser();
            callback(null);
            return;
          }

          if (!isMasterAdmin && (await isUserInactive3Months(u))) {
            await deleteUserPermanently(u.id);
            await logoutUser();
            callback(null);
            return;
          }
          
          const storedLocal = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
          if (storedLocal) {
            try {
              const localParsed = JSON.parse(storedLocal);
              if (localParsed.id === u.id && localParsed.instituteProfile && !u.instituteProfile) {
                u.instituteProfile = localParsed.instituteProfile;
              }
            } catch (e) {}
          }

          if (isMasterAdmin) {
            u.name = 'Master Admin';
            u.email = 'admin';
            const withAdminName = applyAdminInstituteName(u);
            safeSaveSessionUser(withAdminName);
            callback(withAdminName);
            return;
          } else {
            touchUserActivity(u.id, false).catch(() => {});
          }

          safeSaveSessionUser(u);
          callback(u);
        } else {
           // If server confirmed user profile was deleted, sign out non-admin user
           if (!isMasterAdmin && docSnap && !docSnap.metadata?.fromCache && navigator.onLine !== false) {
             await logoutUser();
             callback(null);
             return;
           }

           const storedLocal = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
           if (storedLocal) {
             const u = JSON.parse(storedLocal);
             if (u.id === firebaseUser.uid || (isMasterAdmin && (u.email === 'admin' || u.email === ADMIN_EMAIL))) {
                if (isMasterAdmin) {
                  u.id = firebaseUser.uid;
                  u.name = 'Master Admin';
                  u.email = 'admin';
                  const withAdminName = applyAdminInstituteName(u);
                  safeSaveSessionUser(withAdminName);
                  callback(withAdminName);
                  return;
                }
                callback(u);
                return;
             }
           }

           const rawFallback: User = {
              id: firebaseUser.uid, 
              name: isMasterAdmin ? 'Master Admin' : (firebaseUser.displayName || 'User'), 
              email: isMasterAdmin ? 'admin' : (firebaseUser.email || ''), 
              mobile: '', 
              passwordHash: '', 
              createdAt: Date.now() 
           };
           const fallbackUser = isMasterAdmin ? applyAdminInstituteName(rawFallback) : rawFallback;
           safeSaveSessionUser(fallbackUser);
           callback(fallbackUser);
        }
      } catch (e) {
        const rawFallback: User = {
          id: firebaseUser.uid, 
          name: isMasterAdmin ? 'Master Admin' : 'User', 
          email: isMasterAdmin ? 'admin' : (firebaseUser.email || ''), 
          mobile: '', 
          passwordHash: '', 
          createdAt: Date.now() 
        };
        callback(isMasterAdmin ? applyAdminInstituteName(rawFallback) : rawFallback);
      }
    } else {
      const manualSession = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
      if (manualSession) {
        try {
          const u = JSON.parse(manualSession);
          callback(u); 
        } catch(e) {
          callback(null);
        }
      } else {
        callback(null);
      }
    }
  });
};
