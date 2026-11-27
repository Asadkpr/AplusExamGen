import { db } from '../firebaseConfig';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { executeAsAdmin } from './authService';
import { PaperPattern, PaperPatternSection } from '../types';

const VISIBILITY_COLLECTION = 'visibility_settings';
const CUSTOM_TYPES_DOC = 'custom_question_types';
const LOCAL_KEY = 'aplus_custom_question_types_v1';

// Standardized default types (matching PaperPatterns.tsx)
export const DEFAULT_PREDEFINED_TYPES: string[] = [
  'MCQ', 'Short', 'Long', 'Numerical', 'Letter', 'Application', 'Story', 'Dialogue', 'Punctuation',
  'Pair of words', 'Translate passage In urdu', 'Translate passage to English', 'Essay',
  'تشریح اشعار', 'سیاق و سباق کے حوالے سے تشریح', 'سبق کا خلاصہ', 'نظم کا مرکزی خیال',
  'مکالمہ', 'درخواست', 'تلخیص نگاری', 'الفاظ معنی', 'آیات کا ترجمہ', 'احادیث کی تشریح'
];

export const DEFAULT_ENGLISH_TYPES: string[] = [
  'MCQ', 'Short', 'Long', 'Translate', 'Summary', 'Idioms', 'Essay', 'Passage', 'Sentences',
  'Alternate', 'Voice', 'Paraphrase', 'Letter', 'Story', 'Dialogue'
];

export const DEFAULT_ENGLISH_MCQ_SUBTYPES: string[] = ['Verb', 'Spelling', 'Meaning', 'Grammar'];

export interface StoredQuestionTypesDoc {
  globalTypes: string[];
  bySubject: Record<string, string[]>;
  updatedAt: number;
}

// Memory cache
let cachedTypesDoc: StoredQuestionTypesDoc | null = null;
let lastFetchTime = 0;
const CACHE_DURATION = 60 * 1000; // 1 minute

export const resetQuestionTypeCache = () => {
  cachedTypesDoc = null;
  lastFetchTime = 0;
};

export const normalizeSubjectKey = (subject: string): string => {
  return String(subject || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
};

const isEnglishSubjectName = (subject: string): boolean => {
  const s = normalizeSubjectKey(subject);
  return s === 'english' || s.startsWith('english ');
};

const withTimeout = <T>(promise: Promise<T>, timeoutMs: number = 6000): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Network/Quota timeout')), timeoutMs))
  ]);
};

/**
 * Deduplicates an array of type strings case-insensitively while preserving first-seen casing.
 */
export const deduplicateTypes = (types: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of types) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
};

/**
 * Maps canonical built-in aliases (e.g., "SHORT" -> "Short", "LONG" -> "Long")
 * to match existing dropdown casing cleanly so duplicates aren't created.
 */
export const canonicalizeTypeForDisplay = (rawType: string, isEnglish: boolean = false): string => {
  const clean = String(rawType || '').trim();
  if (!clean) return '';

  const baseList = isEnglish
    ? [...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES]
    : DEFAULT_PREDEFINED_TYPES;

  const exactInBase = baseList.find(t => t.toLowerCase() === clean.toLowerCase());
  if (exactInBase) return exactInBase;

  const otherList = isEnglish ? DEFAULT_PREDEFINED_TYPES : [...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES];
  const exactInOther = otherList.find(t => t.toLowerCase() === clean.toLowerCase());
  if (exactInOther) return exactInOther;

  return clean;
};

const readLocalStoredTypes = (): StoredQuestionTypesDoc => {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        globalTypes: Array.isArray(parsed?.globalTypes) ? parsed.globalTypes : [],
        bySubject: parsed?.bySubject && typeof parsed.bySubject === 'object' ? parsed.bySubject : {},
        updatedAt: Number(parsed?.updatedAt || 0)
      };
    }
  } catch (_) {}
  return { globalTypes: [], bySubject: {}, updatedAt: 0 };
};

const writeLocalStoredTypes = (data: StoredQuestionTypesDoc) => {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  } catch (_) {}
};

/**
 * Fetches stored dynamic question types from Firestore `visibility_settings/custom_question_types`
 * with memory cache and localStorage fallback.
 */
export const getStoredQuestionTypes = async (forceRefresh: boolean = false): Promise<StoredQuestionTypesDoc> => {
  const now = Date.now();
  if (!forceRefresh && cachedTypesDoc && (now - lastFetchTime < CACHE_DURATION)) {
    return cachedTypesDoc;
  }

  const localData = readLocalStoredTypes();

  try {
    const docRef = doc(db, VISIBILITY_COLLECTION, CUSTOM_TYPES_DOC);
    const snap = await withTimeout(getDoc(docRef), 6000);
    if (snap.exists()) {
      const raw = snap.data() as Partial<StoredQuestionTypesDoc>;
      const cloudDoc: StoredQuestionTypesDoc = {
        globalTypes: deduplicateTypes(Array.isArray(raw.globalTypes) ? raw.globalTypes : []),
        bySubject: {},
        updatedAt: Number(raw.updatedAt || Date.now())
      };

      if (raw.bySubject && typeof raw.bySubject === 'object') {
        Object.entries(raw.bySubject).forEach(([k, arr]) => {
          const normKey = normalizeSubjectKey(k);
          if (normKey && Array.isArray(arr)) {
            cloudDoc.bySubject[normKey] = deduplicateTypes(arr);
          }
        });
      }

      cachedTypesDoc = cloudDoc;
      lastFetchTime = Date.now();
      writeLocalStoredTypes(cloudDoc);
      return cloudDoc;
    }
  } catch (e) {
    console.warn('Could not fetch custom_question_types from Firestore (using local cache):', e);
  }

  cachedTypesDoc = localData;
  lastFetchTime = Date.now();
  return localData;
};

/**
 * Synchronous helper returning cached types (or localStorage) merged with subject defaults
 * so UI dropdowns never flicker while async refresh completes.
 */
export const getCachedQuestionTypesForSubjectSync = (
  subject: string,
  extraTypes: string[] = []
): string[] => {
  const isEnglish = isEnglishSubjectName(subject);
  const subjectKey = normalizeSubjectKey(subject);
  const stored = cachedTypesDoc || readLocalStoredTypes();
  const baseDefaults = isEnglish ? DEFAULT_ENGLISH_TYPES : DEFAULT_PREDEFINED_TYPES;
  const subjectStored = subjectKey ? (stored.bySubject[subjectKey] || []) : [];
  const normalizedExtras = extraTypes.map(t => canonicalizeTypeForDisplay(t, isEnglish)).filter(Boolean);

  return deduplicateTypes([
    ...baseDefaults,
    ...subjectStored,
    ...stored.globalTypes,
    ...normalizedExtras
  ]);
};

/**
 * Returns the complete list of question types for a subject:
 * Default Subject Types + Subject's Stored DB Types + Global Stored DB Types + Optional Live Pool Types.
 */
export const getQuestionTypesForSubject = async (
  subject: string,
  forceRefresh: boolean = false,
  extraTypes: string[] = []
): Promise<string[]> => {
  const stored = await getStoredQuestionTypes(forceRefresh);
  const isEnglish = isEnglishSubjectName(subject);
  const subjectKey = normalizeSubjectKey(subject);
  const baseDefaults = isEnglish ? DEFAULT_ENGLISH_TYPES : DEFAULT_PREDEFINED_TYPES;
  const subjectStored = subjectKey ? (stored.bySubject[subjectKey] || []) : [];
  const normalizedExtras = extraTypes.map(t => canonicalizeTypeForDisplay(t, isEnglish)).filter(Boolean);

  return deduplicateTypes([
    ...baseDefaults,
    ...subjectStored,
    ...stored.globalTypes,
    ...normalizedExtras
  ]);
};

/**
 * Returns all known types across all subjects (used by ManageContent and global selectors).
 */
export const getAllKnownQuestionTypes = async (
  subject?: string,
  forceRefresh: boolean = false,
  extraTypes: string[] = []
): Promise<string[]> => {
  const stored = await getStoredQuestionTypes(forceRefresh);
  const isEnglish = subject ? isEnglishSubjectName(subject) : false;
  const subjectKey = subject ? normalizeSubjectKey(subject) : '';
  const subjectStored = subjectKey ? (stored.bySubject[subjectKey] || []) : [];
  const allSubjectStored = Object.values(stored.bySubject).flat();
  const normalizedExtras = extraTypes.map(t => canonicalizeTypeForDisplay(t, isEnglish)).filter(Boolean);

  const defaults = isEnglish
    ? [...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES, ...DEFAULT_PREDEFINED_TYPES]
    : [...DEFAULT_PREDEFINED_TYPES, ...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES];

  return deduplicateTypes([
    ...defaults,
    ...subjectStored,
    ...stored.globalTypes,
    ...allSubjectStored,
    ...normalizedExtras
  ]);
};

/**
 * Checks uploaded/edited/pattern types and automatically persists any NEW types
 * into Firestore `visibility_settings/custom_question_types` (both subject-specific and global)
 * as well as localStorage & memory cache.
 *
 * Returns the list of newly discovered types that were added to the database.
 */
export const registerQuestionTypes = async (
  subject: string,
  incomingTypes: string[]
): Promise<string[]> => {
  const cleanIncoming = deduplicateTypes(incomingTypes).filter(
    t => t && t.toUpperCase() !== 'OTHER'
  );
  if (cleanIncoming.length === 0) return [];

  const isEnglish = isEnglishSubjectName(subject);
  const subjectKey = normalizeSubjectKey(subject);
  const baseDefaultsForSubject = isEnglish
    ? [...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES]
    : DEFAULT_PREDEFINED_TYPES;
  const allDefaultsLower = new Set(
    [...DEFAULT_PREDEFINED_TYPES, ...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES].map(t => t.toLowerCase())
  );
  const subjectDefaultsLower = new Set(baseDefaultsForSubject.map(t => t.toLowerCase()));

  // Load latest from cloud/cache before merging so we never overwrite another admin's types
  const current = await getStoredQuestionTypes(true);
  const nextGlobal = [...current.globalTypes];
  const nextBySubject: Record<string, string[]> = { ...current.bySubject };
  const currentSubjectList = subjectKey ? [...(nextBySubject[subjectKey] || [])] : [];

  const globalLower = new Set(nextGlobal.map(t => t.toLowerCase()));
  const subjectLower = new Set(currentSubjectList.map(t => t.toLowerCase()));

  const newlyAdded: string[] = [];
  let changed = false;

  for (const rawType of cleanIncoming) {
    const displayType = canonicalizeTypeForDisplay(rawType, isEnglish);
    if (!displayType) continue;
    const lower = displayType.toLowerCase();

    const isNewForGlobal = !allDefaultsLower.has(lower) && !globalLower.has(lower);
    const isNewForSubject =
      Boolean(subjectKey) && !subjectDefaultsLower.has(lower) && !subjectLower.has(lower);

    if (isNewForGlobal) {
      nextGlobal.push(displayType);
      globalLower.add(lower);
      changed = true;
    }

    if (isNewForSubject) {
      currentSubjectList.push(displayType);
      subjectLower.add(lower);
      changed = true;
    }

    if (isNewForGlobal || isNewForSubject) {
      newlyAdded.push(displayType);
    }
  }

  if (!changed) {
    return [];
  }

  if (subjectKey) {
    nextBySubject[subjectKey] = deduplicateTypes(currentSubjectList);
  }

  const updatedDoc: StoredQuestionTypesDoc = {
    globalTypes: deduplicateTypes(nextGlobal),
    bySubject: nextBySubject,
    updatedAt: Date.now()
  };

  // Immediately update memory cache & localStorage
  cachedTypesDoc = updatedDoc;
  lastFetchTime = Date.now();
  writeLocalStoredTypes(updatedDoc);

  // Persist to Firestore `visibility_settings/custom_question_types`
  const writeOp = async () => {
    const docRef = doc(db, VISIBILITY_COLLECTION, CUSTOM_TYPES_DOC);
    await withTimeout(setDoc(docRef, updatedDoc, { merge: true }), 10000);
  };

  try {
    await writeOp();
  } catch (err: any) {
    if (
      err?.code === 'permission-denied' ||
      err?.message?.toLowerCase().includes('permission') ||
      err?.message?.toLowerCase().includes('insufficient')
    ) {
      try {
        await executeAsAdmin(writeOp);
      } catch (adminErr) {
        console.warn('Could not save custom_question_types via admin fallback:', adminErr);
      }
    } else {
      console.warn('Could not save custom_question_types to Firestore (saved locally):', err);
    }
  }

  return newlyAdded;
};

/**
 * Normalizes standard question type aliases without falsely collapsing distinct
 * custom multi-word types (e.g., "Short Notes" stays "SHORT NOTES", not "SHORT").
 */
export const normalizeTypeKey = (t: string): string => {
  const upper = (t || '').toUpperCase().trim().replace(/\s+/g, ' ');
  if (!upper) return '';
  if ([
    'MCQ', 'MCQS', 'M.C.Q', 'M.C.QS', 'MULTIPLE CHOICE',
    'MULTIPLE CHOICE QUESTION', 'MULTIPLE CHOICE QUESTIONS',
    'OBJECTIVE', 'OBJECTIVE TYPE', 'معروضی', 'کثیر الانتخابی', 'کثیرالانتخابی'
  ].includes(upper)) return 'MCQ';
  if ([
    'SHORT', 'SHORTS', 'SQ', 'SQS', 'S.Q', 'S.Q.S',
    'SHORT QUESTION', 'SHORT QUESTIONS', 'SHORT ANSWER', 'SHORT ANSWERS',
    'مختصر', 'مختصر سوالات', 'مختصر جوابات'
  ].includes(upper)) return 'SHORT';
  if ([
    'LONG', 'LONGS', 'LQ', 'LQS', 'L.Q', 'L.Q.S',
    'LONG QUESTION', 'LONG QUESTIONS', 'EXTENSIVE', 'EXTENSIVE QUESTION', 'EXTENSIVE QUESTIONS',
    'DETAILED', 'DETAILED QUESTION', 'DETAILED QUESTIONS',
    'THEORY', 'SUBJECTIVE', 'تفصیلی', 'تفصیلی سوالات', 'انشائیہ'
  ].includes(upper)) return 'LONG';
  if ([
    'NUMERICAL', 'NUMERICALS', 'NUMERICAL PROBLEM', 'NUMERICAL PROBLEMS',
    'PROBLEM', 'PROBLEMS', 'حسابی', 'حسابی سوالات', 'عددی', 'عددی سوالات'
  ].includes(upper)) return 'NUMERICAL';
  if (['TRANSLATE', 'TRANSLATION', 'ترجمہ'].includes(upper)) return 'TRANSLATION';
  if (['SUMMARY', 'SUMMARIES', 'خلاصہ'].includes(upper)) return 'SUMMARY';
  if (['ESSAY', 'ESSAYS', 'مضمون'].includes(upper)) return 'ESSAY';
  if (['LETTER', 'LETTERS', 'خط'].includes(upper)) return 'LETTER';
  if (['APPLICATION', 'APPLICATIONS', 'درخواست'].includes(upper)) return 'APPLICATION';
  if (['STORY', 'STORIES', 'کہانی'].includes(upper)) return 'STORY';
  if (['DIALOGUE', 'DIALOGUES', 'مکالمہ'].includes(upper)) return 'DIALOGUE';
  if (['IDIOM', 'IDIOMS', 'محاورات'].includes(upper)) return 'IDIOMS';
  if (['PAIR', 'PAIRS', 'PAIR OF WORDS', 'PAIRS OF WORDS'].includes(upper)) return 'PAIR OF WORDS';
  return upper;
};

/**
 * Matches a question's type against a pattern section/sub-part type consistently
 * across CustomPatternModal and GeneratePaper.
 */
export const matchesQuestionType = (
  questionType: string,
  patternType: string,
  isEnglish: boolean = false
): boolean => {
  const qT = (questionType || '').toUpperCase().trim().replace(/\s+/g, ' ');
  const pT = (patternType || '').toUpperCase().trim().replace(/\s+/g, ' ');
  if (!qT || !pT) return false;
  if (qT === pT) return true;

  const normQ = normalizeTypeKey(qT);
  const normP = normalizeTypeKey(pT);
  if (normQ && normP && normQ === normP) return true;

  if (isEnglish) {
    if (normP === 'MCQ' && ['VERB', 'SPELLING', 'MEANING', 'GRAMMAR'].includes(qT)) return true;
    const coreGeneric = ['MCQ', 'SHORT', 'LONG', 'NUMERICAL'];
    if (!coreGeneric.includes(normP) && !coreGeneric.includes(normQ) && (pT.includes(qT) || qT.includes(pT))) {
      return true;
    }
  }
  return false;
};

/**
 * Selects the default Full Board Pattern for a given subject/class from available patterns.
 * Prioritizes explicit Full Book / Full Board / Board Pattern / Annual patterns, then
 * falls back to the pattern with the highest totalMarks (and most sections).
 */
export const pickFullBoardPattern = (patterns: PaperPattern[]): PaperPattern | null => {
  const valid = (patterns || []).filter(p => p && Array.isArray(p.sections) && p.sections.length > 0 && !p.id.startsWith('custom-'));
  if (valid.length === 0) return null;

  const scorePattern = (p: PaperPattern): number => {
    const name = `${p.name || ''} ${p.description || ''}`.toLowerCase();
    const isPartial = /\b(half|1st\s*half|2nd\s*half|first\s*half|second\s*half|chapter|ch\b|unit|monthly|weekly|test\s*\d|smart|short\s*test)\b/i.test(name);
    let score = 0;

    if (!isPartial && /\b(full\s*book|full\s*board|board\s*pattern|annual|complete\s*book|full\s*syllabus|full\s*paper)\b/i.test(name)) {
      score += 2000;
    } else if (!isPartial && /\b(board|full)\b/i.test(name)) {
      score += 1000;
    } else if (isPartial) {
      score -= 500;
    }

    const marks = Number(p.totalMarks) || p.sections.reduce((acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 0);
    score += marks;
    score += p.sections.length * 0.5;
    return score;
  };

  return [...valid].sort((a, b) => scorePattern(b) - scorePattern(a))[0] || null;
};

/**
 * Re-numbers leading question prefixes (Q1., Q2., ... / سوال نمبر 1۔، سوال نمبر 2۔)
 * while preserving the exact section sequence and custom title text.
 */
export const renumberSectionTitlesInPlace = (sections: PaperPatternSection[]): PaperPatternSection[] => {
  return sections.map((sec, newIdx) => {
    let nextTitle = sec.title || '';
    let nextTitleUrdu = sec.titleUrdu || '';

    if (nextTitle.trim()) {
      if (/^Q\d+\.\s*/i.test(nextTitle)) {
        nextTitle = nextTitle.replace(/^Q\d+\.\s*/i, `Q${newIdx + 1}. `);
      } else if (/^سوال نمبر\s*\d+[.۔]\s*/.test(nextTitle)) {
        nextTitle = nextTitle.replace(/^سوال نمبر\s*\d+[.۔]\s*/, `سوال نمبر ${newIdx + 1}. `);
      }
    }

    if (nextTitleUrdu.trim()) {
      if (/^سوال نمبر\s*\d+[.۔]\s*/.test(nextTitleUrdu)) {
        nextTitleUrdu = nextTitleUrdu.replace(/^سوال نمبر\s*\d+[.۔]\s*/, `سوال نمبر ${newIdx + 1}۔ `);
      }
    }

    return {
      ...sec,
      title: nextTitle,
      titleUrdu: nextTitleUrdu
    };
  });
};

/**
 * Sorts sections strictly according to the subject's Full Board Pattern sequence!
 * If a section matches a board section by ID (or cloned ID prefix) or type, it takes
 * that board section's exact sequence position; any extra types not in the board pattern
 * are placed after board sections using fallbackRankFn.
 */
export const sortSectionsByBoardSequence = (
  sections: PaperPatternSection[],
  boardPattern: PaperPattern | null | undefined,
  isEnglishSubject: boolean,
  fallbackSortFn: (secs: PaperPatternSection[], isEng?: boolean) => PaperPatternSection[],
  fallbackRankFn?: (type: string) => number
): PaperPatternSection[] => {
  if (!boardPattern || !Array.isArray(boardPattern.sections) || boardPattern.sections.length === 0) {
    return fallbackSortFn(sections, isEnglishSubject);
  }

  const boardSections = boardPattern.sections;

  const getBoardIndex = (sec: PaperPatternSection): number => {
    // 1. Direct ID or cloned board ID match preserves exact position even for duplicate types (e.g., Q2 Short, Q3 Short, Q4 Short)
    const exactIdIdx = boardSections.findIndex(
      bs => bs.id === sec.id || (sec.id && sec.id.startsWith(`${bs.id}__`))
    );
    if (exactIdIdx !== -1) return exactIdIdx;

    // 2. Match by section type against Board Pattern order
    const typeIdx = boardSections.findIndex(bs =>
      matchesQuestionType(sec.type, bs.type, isEnglishSubject)
    );
    if (typeIdx !== -1) return typeIdx;

    // 3. Extra custom type not present in the Board Pattern
    const extraRank = fallbackRankFn ? fallbackRankFn(sec.type) : 99;
    return 1000 + extraRank;
  };

  const indexed = sections.map((s, originalIndex) => ({
    s,
    originalIndex,
    boardIdx: getBoardIndex(s)
  }));

  indexed.sort((a, b) => {
    if (a.boardIdx !== b.boardIdx) return a.boardIdx - b.boardIdx;
    return a.originalIndex - b.originalIndex;
  });

  return renumberSectionTitlesInPlace(indexed.map(item => item.s));
};

