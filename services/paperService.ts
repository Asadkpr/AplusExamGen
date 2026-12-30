import { db } from '../firebaseConfig';
import { 
  collection, 
  getDocs, 
  getDocsFromCache,
  setDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  orderBy,
  updateDoc,
  limit,
  getCountFromServer,
  onSnapshot,
  writeBatch,
  Unsubscribe
} from 'firebase/firestore';
import { SavedPaper } from '../types';
import { executeAsAdmin } from './authService';
import { syncService, getStartOfTodayMs, getTodayDateKey } from './syncService';

const COLLECTION = 'papers';
const LOCAL_STORAGE_KEY = 'aplus_papers_v1';

// 🔹 Memory Cache
let cachedPapers: Record<string, SavedPaper[]> = {};
let lastFetchTime: Record<string, number> = {};
const CACHE_DURATION = 25 * 1000; // 25 seconds for fast cross-client sync

let cachedPaperCount: Record<string, number> = {};
let lastPaperCountFetchTime: Record<string, number> = {};

export const resetPaperCache = () => {
  cachedPapers = {};
  lastFetchTime = {};
  cachedPaperCount = {};
  lastPaperCountFetchTime = {};
};

// Helper: withTimeout to avoid hanging promises
const withTimeout = <T>(promise: Promise<T>, timeoutMs: number = 3500): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Network timeout')), timeoutMs))
  ]);
};

// Helper: Deep clean objects for Firestore (removes undefined which Firestore rejects)
const cleanForFirestore = (obj: any): any => {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj;
  if (Array.isArray(obj)) {
    return obj.map(item => cleanForFirestore(item)).filter(item => item !== undefined);
  }
  const result: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val !== undefined) {
      result[key] = cleanForFirestore(val);
    }
  }
  return result;
};

export const getCachedPaperCountSync = (userId?: string): number | null => {
  const key = userId || 'admin';
  if (cachedPaperCount[key] !== undefined) return cachedPaperCount[key];
  const stored = localStorage.getItem(`total_papers_count_${key}`);
  if (stored !== null) {
    const val = parseInt(stored, 10);
    if (!isNaN(val)) return val;
  }
  return null;
};

export const getCachedTodayPaperCountSync = (): number => {
  const todayKey = getTodayDateKey();
  const storedDate = localStorage.getItem('today_papers_date');
  if (storedDate === todayKey) {
    const val = parseInt(localStorage.getItem('today_papers_count') || '0', 10);
    if (!isNaN(val) && val >= 0) return val;
  }
  return 0;
};

export const getPaperCount = async (userId?: string, forceRefresh: boolean = false): Promise<number> => {
  const key = userId || 'admin';
  const now = Date.now();

  if (!forceRefresh && cachedPaperCount[key] !== undefined && (now - (lastPaperCountFetchTime[key] || 0) < 60000)) {
    return cachedPaperCount[key];
  }

  try {
    let q = query(collection(db, COLLECTION));
    if (userId) {
       q = query(collection(db, COLLECTION), where("userId", "==", userId));
    }
    // Instant aggregation query: transfers 0 documents, only the count number
    const snapshot = await withTimeout(getCountFromServer(q), 8000);
    const count = snapshot.data().count;
    cachedPaperCount[key] = count;
    lastPaperCountFetchTime[key] = now;
    localStorage.setItem(`total_papers_count_${key}`, count.toString());
    return count;
  } catch (error: any) {
    try {
      let q = query(collection(db, COLLECTION));
      if (userId) {
         q = query(collection(db, COLLECTION), where("userId", "==", userId));
      }
      const cacheSnap = await getDocsFromCache(q);
      if (!cacheSnap.empty) {
        const count = cacheSnap.docs.length;
        cachedPaperCount[key] = count;
        lastPaperCountFetchTime[key] = now;
        localStorage.setItem(`total_papers_count_${key}`, count.toString());
        return count;
      }
    } catch (_) {}

    try {
      const localStored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (localStored) {
        const localPapers: SavedPaper[] = JSON.parse(localStored);
        const count = userId ? localPapers.filter(p => p.userId === userId).length : localPapers.length;
        if (count > 0) {
          localStorage.setItem(`total_papers_count_${key}`, count.toString());
          return count;
        }
      }
      const stored = localStorage.getItem(`total_papers_count_${key}`);
      if (stored !== null) {
        const val = parseInt(stored, 10);
        if (!isNaN(val)) return val;
      }
    } catch (_) {}
    return cachedPaperCount[key] !== undefined ? cachedPaperCount[key] : 0;
  }
};

const generateId = () => Date.now().toString(36) + Math.random().toString(36).substr(2, 9);

export const savePaper = async (
  paper: Omit<SavedPaper, 'id' | 'createdAt'>,
  skipTodayIncrement: boolean = false
): Promise<{ success: boolean; message: string; id: string }> => {
  const id = generateId();
  const newPaper: SavedPaper = {
    ...paper,
    id,
    createdAt: Date.now(),
  };

  const sanitizedPaper = cleanForFirestore(JSON.parse(JSON.stringify(newPaper)));

  // Clear memory cache
  cachedPapers = {};
  lastFetchTime = {};
  cachedPaperCount = {};
  lastPaperCountFetchTime = {};

  try {
    const adminStored = localStorage.getItem('total_papers_count_admin');
    if (adminStored !== null) {
      const prev = parseInt(adminStored, 10);
      if (!isNaN(prev)) localStorage.setItem('total_papers_count_admin', (prev + 1).toString());
    }
    if (paper.userId) {
      const userStored = localStorage.getItem(`total_papers_count_${paper.userId}`);
      if (userStored !== null) {
        const prev = parseInt(userStored, 10);
        if (!isNaN(prev)) localStorage.setItem(`total_papers_count_${paper.userId}`, (prev + 1).toString());
      }
    }
  } catch (_) {}

  // 1. Save to LocalStorage immediately (Guaranteed local preservation)
  let savedLocally = false;
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    const papers: SavedPaper[] = stored ? JSON.parse(stored) : [];
    const existingIndex = papers.findIndex((p: SavedPaper) => p.id === id);
    if (existingIndex >= 0) {
      papers[existingIndex] = sanitizedPaper;
    } else {
      papers.unshift(sanitizedPaper);
    }
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(papers));
    savedLocally = true;
    syncService.optimisticPaperAdded(paper.userId, skipTodayIncrement);
  } catch (localError) {
    console.warn("Local storage save failed", localError);
  }

  // 2. Save to Firebase (Primary Cloud Sync)
  const saveOp = async () => {
    // Add expiresAt for Firestore TTL (Time-To-Live) auto-deletion after 4 months
    const expirationDate = new Date();
    expirationDate.setDate(expirationDate.getDate() + 120);
    await setDoc(doc(db, COLLECTION, id), { ...sanitizedPaper, expiresAt: expirationDate });
    if (paper.userId && paper.userId !== 'admin' && paper.userId !== 'local-admin') {
      setDoc(doc(db, 'users', paper.userId), { lastActiveAt: Date.now() }, { merge: true }).catch(() => {});
    }
  };

  try {
    await withTimeout(saveOp(), 6000);
    return { success: true, message: 'Paper saved successfully!', id };
  } catch (error: any) {
    console.warn("Direct Firebase save failed, attempting admin retry / fallback:", error?.code, error?.message);

    // If permission-denied, retry with elevated admin credentials
    const isPermissionError = error?.code === 'permission-denied' || 
      error?.message?.toLowerCase().includes('permission') || 
      error?.message?.toLowerCase().includes('insufficient');

    if (isPermissionError) {
      try {
        await withTimeout(executeAsAdmin(saveOp), 6000);
        return { success: true, message: 'Paper saved successfully!', id };
      } catch (adminErr: any) {
        console.warn("Admin fallback save failed:", adminErr?.code, adminErr?.message);
      }
    }

    // If local save succeeded, report success so user does not lose paper
    if (savedLocally) {
      return { 
        success: true, 
        message: 'Paper saved successfully to device storage!', 
        id 
      };
    }

    return { 
      success: false, 
      message: 'Failed to save paper. Please check internet connection or storage.', 
      id 
    };
  }
};

export const updatePaper = async (id: string, paperUpdate: Partial<SavedPaper>): Promise<{ success: boolean; message: string }> => {
  const sanitizedUpdate = cleanForFirestore(JSON.parse(JSON.stringify(paperUpdate)));

  // Clear cache
  cachedPapers = {};
  lastFetchTime = {};

  // 1. Update LocalStorage
  let localUpdated = false;
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const papers = JSON.parse(stored);
      const index = papers.findIndex((p: SavedPaper) => p.id === id);
      if (index !== -1) {
        papers[index] = { ...papers[index], ...sanitizedUpdate };
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(papers));
        localUpdated = true;
      }
    }
  } catch (localError) {
    console.warn("Local update failed", localError);
  }

  // 2. Update Firebase
  const updateOp = async () => {
    const docRef = doc(db, COLLECTION, id);
    await updateDoc(docRef, sanitizedUpdate);
  };

  try {
    await withTimeout(updateOp(), 6000);
    return { success: true, message: 'Paper updated successfully!' };
  } catch (error: any) {
    console.warn("Direct Firebase update failed:", error?.code, error?.message);

    const isPermissionError = error?.code === 'permission-denied' || 
      error?.message?.toLowerCase().includes('permission') || 
      error?.message?.toLowerCase().includes('insufficient');

    if (isPermissionError) {
      try {
        await withTimeout(executeAsAdmin(updateOp), 6000);
        return { success: true, message: 'Paper updated successfully!' };
      } catch (adminErr: any) {
        console.warn("Admin fallback update failed:", adminErr?.code);
      }
    }

    if (localUpdated) {
      return { success: true, message: 'Paper updated in device storage!' };
    }

    return { success: false, message: 'Failed to update paper. Please check connection.' };
  }
};

const ADMIN_CREATOR_NAMES = new Set([
  'master admin',
  'system admin',
  'system admin (local)',
  'admin',
  'admin access'
]);

const isPaperCreatedByAdmin = (p: SavedPaper): boolean => {
  if (!p) return false;
  const creator = String(p.createdBy || '').trim().toLowerCase();
  const uid = String(p.userId || '').trim();
  if (uid === 'admin' || uid === 'local-admin') {
    if (creator && !ADMIN_CREATOR_NAMES.has(creator)) {
      return false;
    }
    return true;
  }
  if (creator && ADMIN_CREATOR_NAMES.has(creator)) {
    return true;
  }
  return false;
};

const isUserOwnPaper = (p: SavedPaper, userId: string, isAdmin: boolean): boolean => {
  if (!p) return false;
  if (isAdmin) {
    return isPaperCreatedByAdmin(p) && (p.userId === userId || p.userId === 'admin' || p.userId === 'local-admin');
  }
  if (!userId || p.userId !== userId) return false;
  if (p.userId === 'admin' || p.userId === 'local-admin') return false;
  const creator = String(p.createdBy || '').trim().toLowerCase();
  if (creator && ADMIN_CREATOR_NAMES.has(creator)) return false;
  return true;
};

export const getSavedPapers = async (userId: string, isAdmin: boolean, forceRefresh: boolean = false): Promise<SavedPaper[]> => {
  const cacheKey = `${userId}-${isAdmin}`;
  const now = Date.now();
  
  if (forceRefresh) {
    delete cachedPapers[cacheKey];
    delete lastFetchTime[cacheKey];
  } else if (cachedPapers[cacheKey] && (now - (lastFetchTime[cacheKey] || 0) < CACHE_DURATION)) {
    return cachedPapers[cacheKey];
  }

  // 1. Always load LocalStorage papers filtered strictly to this user's own saved papers
  let localPapers: SavedPaper[] = [];
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const parsed: SavedPaper[] = JSON.parse(stored);
      localPapers = parsed.filter((p: SavedPaper) => isUserOwnPaper(p, userId, isAdmin));
    }
  } catch (e) {
    console.warn("Local papers fetch failed", e);
  }

  // 2. Fetch from Firebase Cloud (strictly scoped to the current user's own papers)
  let cloudPapers: SavedPaper[] = [];
  const adminIds = Array.from(new Set([userId, 'admin', 'local-admin'].filter(Boolean)));
  const fetchOp = async () => {
    let q;
    if (isAdmin) {
      try {
        q = query(collection(db, COLLECTION), where("userId", "in", adminIds), limit(250));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as SavedPaper).filter(p => isUserOwnPaper(p, userId, isAdmin));
      } catch (err) {
        q = query(collection(db, COLLECTION), where("userId", "==", userId), limit(250));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as SavedPaper).filter(p => isUserOwnPaper(p, userId, isAdmin));
      }
    } else {
      try {
        q = query(collection(db, COLLECTION), where("userId", "==", userId), orderBy("createdAt", "desc"), limit(250));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as SavedPaper);
      } catch (indexErr: any) {
        console.warn("Composite index query failed, falling back to simple where query", indexErr?.message);
        q = query(collection(db, COLLECTION), where("userId", "==", userId), limit(250));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as SavedPaper);
      }
    }
  };

  let cloudFetchSucceeded = false;
  try {
    cloudPapers = await withTimeout(fetchOp(), 20000);
    cloudFetchSucceeded = true;
  } catch (error: any) {
    if (error?.code === 'permission-denied') {
      try {
        cloudPapers = await withTimeout(executeAsAdmin(fetchOp), 20000);
        cloudFetchSucceeded = true;
      } catch (adminErr) {
        console.warn("Admin fallback cloud fetch failed", adminErr);
      }
    }
    if (!cloudFetchSucceeded) {
      try {
        const cacheQ = isAdmin
          ? query(collection(db, COLLECTION), where("userId", "in", adminIds))
          : query(collection(db, COLLECTION), where("userId", "==", userId));
        const cacheSnap = await getDocsFromCache(cacheQ);
        if (!cacheSnap.empty) {
          cloudPapers = cacheSnap.docs.map(doc => doc.data() as SavedPaper).filter(p => isUserOwnPaper(p, userId, isAdmin));
        }
      } catch (_) {}
    }
  }

  // 3. Reconcile Cloud & Local Papers (Cloud is authoritative when online; keep only <30s in-flight local papers)
  const paperMap = new Map<string, SavedPaper>();
  if (cloudFetchSucceeded) {
    localPapers.forEach(p => {
      if (p && p.id && isUserOwnPaper(p, userId, isAdmin) && (now - (p.createdAt || 0) < 30000)) {
        paperMap.set(p.id, p);
      }
    });
    cloudPapers.forEach(p => { if (p && p.id && isUserOwnPaper(p, userId, isAdmin)) paperMap.set(p.id, p); });
  } else {
    localPapers.forEach(p => { if (p && p.id && isUserOwnPaper(p, userId, isAdmin)) paperMap.set(p.id, p); });
    cloudPapers.forEach(p => { if (p && p.id && isUserOwnPaper(p, userId, isAdmin)) paperMap.set(p.id, p); });
  }

  const mergedPapers = Array.from(paperMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  // Sync to device localStorage while preserving other users' local papers if any
  if (cloudFetchSucceeded || mergedPapers.length > localPapers.length) {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      const allLocal: SavedPaper[] = stored ? JSON.parse(stored) : [];
      const otherUsersPapers = allLocal.filter(p => p && !isUserOwnPaper(p, userId, isAdmin));
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([...mergedPapers, ...otherUsersPapers]));
    } catch (_) {}
  }

  const startOfToday = getStartOfTodayMs();
  const todayMergedCount = mergedPapers.filter(p => (p.createdAt || 0) >= startOfToday).length;

  // Only update personal paper counter for non-admin teachers; Admin Dashboard counters show global generated counts
  if (!isAdmin && (mergedPapers.length > 0 || cloudFetchSucceeded)) {
    syncService.setExactPaperCount(mergedPapers.length, userId, isAdmin, todayMergedCount);
  }
  
  // Update memory cache
  cachedPapers[cacheKey] = mergedPapers;
  lastFetchTime[cacheKey] = now;

  return mergedPapers;
};

export const deletePaper = async (id: string): Promise<void> => {
  // Clear cache
  cachedPapers = {};
  lastFetchTime = {};
  cachedPaperCount = {};
  lastPaperCountFetchTime = {};

  try {
    const adminStored = localStorage.getItem('total_papers_count_admin');
    if (adminStored !== null) {
      const prev = parseInt(adminStored, 10);
      if (!isNaN(prev)) localStorage.setItem('total_papers_count_admin', Math.max(0, prev - 1).toString());
    }
  } catch (_) {}

  // 1. Delete from LocalStorage immediately
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const papers: SavedPaper[] = JSON.parse(stored);
      const targetPaper = papers.find((p: SavedPaper) => p.id === id);
      const wasCreatedToday = Boolean(targetPaper && (targetPaper.createdAt || 0) >= getStartOfTodayMs());
      const updatedPapers = papers.filter((p: SavedPaper) => p.id !== id);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedPapers));
      syncService.optimisticPaperDeleted(undefined, wasCreatedToday);
    }
  } catch (e) {
    console.warn("Local delete failed", e);
  }

  // 2. Delete from Cloud
  const deleteOp = async () => {
    await deleteDoc(doc(db, COLLECTION, id));
  };

  try {
    await withTimeout(deleteOp(), 6000);
  } catch (error: any) {
    console.warn("Cloud delete failed, trying admin:", error?.code);
    if (error?.code === 'permission-denied') {
      try {
        await withTimeout(executeAsAdmin(deleteOp), 6000);
      } catch (adminErr) {
        console.warn("Admin fallback cloud delete failed", adminErr);
      }
    }
  }
};

/**
 * Real-time subscription for Saved Papers with cloud-authoritative reconciliation
 */
export const subscribeToSavedPapers = (
  userId: string, 
  isAdmin: boolean, 
  callback: (papers: SavedPaper[], isFromCloud?: boolean) => void
): Unsubscribe => {
  const getMergedPapers = (cloudPapers: SavedPaper[] = [], isAuthoritativeCloud: boolean = false): SavedPaper[] => {
    let localPapers: SavedPaper[] = [];
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed: SavedPaper[] = JSON.parse(stored);
        localPapers = parsed.filter((p: SavedPaper) => isUserOwnPaper(p, userId, isAdmin));
      }
    } catch (_) {}

    const now = Date.now();
    const paperMap = new Map<string, SavedPaper>();
    if (isAuthoritativeCloud) {
      localPapers.forEach(p => {
        if (p && p.id && (now - (p.createdAt || 0) < 30000)) {
          paperMap.set(p.id, p);
        }
      });
      cloudPapers.forEach(p => { if (p && p.id) paperMap.set(p.id, p); });
    } else {
      localPapers.forEach(p => { if (p && p.id) paperMap.set(p.id, p); });
      cloudPapers.forEach(p => { if (p && p.id) paperMap.set(p.id, p); });
    }

    return Array.from(paperMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  };

  // 1. Immediately emit local data if available for instant 0ms render
  const initialLocal = getMergedPapers([], false);
  if (initialLocal.length > 0) {
    callback(initialLocal, false);
  }

  // 2. Fetch cloud papers via quota-safe cached getSavedPapers (avoids duplicate 1000-doc stream reads)
  let isCancelled = false;
  getSavedPapers(userId, isAdmin, false).then((papers) => {
    if (!isCancelled) {
      callback(papers, true);
    }
  }).catch(() => {
    if (!isCancelled) {
      callback(getMergedPapers([], false), true);
    }
  });

  return () => {
    isCancelled = true;
  };
};

/**
 * Returns a map of userId -> latest paper createdAt timestamp for papers created since `sinceMs`.
 * Used to accurately detect schools active within the last 3 months even for historical accounts
 * that predate `lastActiveAt` tracking.
 */
export const getRecentPaperActivityMap = async (sinceMs: number): Promise<Record<string, number>> => {
  const activityMap: Record<string, number> = {};

  const recordPaper = (p: any) => {
    if (!p || !p.userId) return;
    if (p.userId === 'admin' || p.userId === 'local-admin') return;
    const ts = Number(p.createdAt || 0);
    if (ts >= sinceMs && ts > (activityMap[p.userId] || 0)) {
      activityMap[p.userId] = ts;
    }
  };

  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const parsed: SavedPaper[] = JSON.parse(stored);
      if (Array.isArray(parsed)) parsed.forEach(recordPaper);
    }
  } catch (_) {}

  const fetchRecent = async () => {
    const q = query(collection(db, COLLECTION), where('createdAt', '>=', sinceMs), limit(500));
    const snap = await getDocs(q);
    snap.docs.forEach(d => recordPaper(d.data()));
  };

  try {
    await withTimeout(fetchRecent(), 12000);
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      try {
        await withTimeout(executeAsAdmin(fetchRecent), 12000);
      } catch (_) {}
    } else {
      try {
        const cacheQ = query(collection(db, COLLECTION), where('createdAt', '>=', sinceMs), limit(500));
        const cacheSnap = await getDocsFromCache(cacheQ);
        cacheSnap.docs.forEach(d => recordPaper(d.data()));
      } catch (_) {}
    }
  }

  return activityMap;
};

/**
 * Checks if a specific user has created or saved any paper since `sinceMs`.
 * Used during login and session checks to verify if a user has recent paper activity.
 */
export const hasUserCreatedRecentPaper = async (userId: string, sinceMs: number): Promise<boolean> => {
  if (!userId || userId === 'admin' || userId === 'local-admin') return true;

  // 1. Check LocalStorage cache
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const parsed: SavedPaper[] = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const found = parsed.some(p => p && p.userId === userId && Number(p.createdAt || 0) >= sinceMs);
        if (found) return true;
      }
    }
  } catch (_) {}

  // 2. Query Firestore with limit(1)
  const queryRecentDoc = async () => {
    const q = query(
      collection(db, COLLECTION),
      where('userId', '==', userId),
      where('createdAt', '>=', sinceMs),
      limit(1)
    );
    const snap = await getDocs(q);
    return !snap.empty;
  };

  try {
    return await withTimeout(queryRecentDoc(), 5000);
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      try {
        return await withTimeout(executeAsAdmin(queryRecentDoc), 5000);
      } catch (_) {}
    } else {
      try {
        const cacheQ = query(
          collection(db, COLLECTION),
          where('userId', '==', userId),
          where('createdAt', '>=', sinceMs),
          limit(1)
        );
        const cacheSnap = await getDocsFromCache(cacheQ);
        if (!cacheSnap.empty) return true;
      } catch (_) {}
    }
  }

  return false;
};

/**
 * Permanently deletes all saved papers belonging to the specified user IDs
 * from both LocalStorage and Cloud Firestore.
 */
export const deletePapersByUserIds = async (userIds: string[]): Promise<number> => {
  const cleanIds = Array.from(
    new Set(userIds.map(id => String(id || '').trim()).filter(id => id && id !== 'admin' && id !== 'local-admin'))
  );
  if (cleanIds.length === 0) return 0;

  const targetSet = new Set(cleanIds);
  let deletedCount = 0;

  // Clear caches immediately
  cachedPapers = {};
  lastFetchTime = {};
  cachedPaperCount = {};
  lastPaperCountFetchTime = {};

  // 1. Delete from LocalStorage immediately
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const papers: SavedPaper[] = JSON.parse(stored);
      if (Array.isArray(papers)) {
        const remaining: SavedPaper[] = [];
        for (const p of papers) {
          if (p && p.userId && targetSet.has(p.userId) && !isPaperCreatedByAdmin(p)) {
            deletedCount += 1;
          } else {
            remaining.push(p);
          }
        }
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(remaining));
      }
    }
  } catch (_) {}

  // 2. Delete all matching cloud paper docs in batches (Firestore `in` supports up to 10 values per query)
  const deleteCloudBatch = async (): Promise<number> => {
    const refsToDelete: any[] = [];
    const seenDocIds = new Set<string>();
    const startOfToday = getStartOfTodayMs();
    let cloudDeletedToday = 0;

    for (let i = 0; i < cleanIds.length; i += 10) {
      const chunk = cleanIds.slice(i, i + 10);
      const q = query(collection(db, COLLECTION), where('userId', 'in', chunk));
      const snap = await getDocs(q);
      snap.docs.forEach(d => {
        const data = d.data() as SavedPaper;
        if (!seenDocIds.has(d.id) && !isPaperCreatedByAdmin(data)) {
          seenDocIds.add(d.id);
          refsToDelete.push(d.ref);
          if ((data?.createdAt || 0) >= startOfToday) {
            cloudDeletedToday += 1;
          }
        }
      });
    }

    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      refsToDelete.slice(i, i + 400).forEach(ref => batch.delete(ref));
      await batch.commit();
    }

    if (refsToDelete.length > 0) {
      for (let k = 0; k < refsToDelete.length; k += 1) {
        syncService.optimisticPaperDeleted(undefined, k < cloudDeletedToday);
      }
    }

    return refsToDelete.length;
  };

  try {
    const cloudCount = await withTimeout(deleteCloudBatch(), 20000);
    deletedCount = Math.max(deletedCount, cloudCount);
  } catch (error: any) {
    if (error?.code === 'permission-denied' || error?.message?.toLowerCase().includes('permission')) {
      try {
        const cloudCount = await withTimeout(executeAsAdmin(deleteCloudBatch), 20000);
        deletedCount = Math.max(deletedCount, cloudCount);
      } catch (adminErr) {
        console.warn('Admin fallback deletePapersByUserIds failed:', adminErr);
      }
    } else {
      console.warn('deletePapersByUserIds cloud error:', error);
    }
  }

  return deletedCount;
};

