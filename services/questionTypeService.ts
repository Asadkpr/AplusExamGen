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
  'MCQ', 'Short', 'Long', 'Translate', 'Translation', 'Translate passage to English', 'Summary', 'Paraphrase',
  'Idioms', 'Pair of Words', 'Essay', 'Paragraph', 'Passage', 'Sentences',
  'Alternate', 'Voice', 'Punctuation', 'Letter', 'Application', 'Story', 'Dialogue'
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
      const mergedBySubject: Record<string, string[]> = {};

      if (localData.bySubject && typeof localData.bySubject === 'object') {
        Object.entries(localData.bySubject).forEach(([k, arr]) => {
          const normKey = normalizeSubjectKey(k);
          if (normKey && Array.isArray(arr)) {
            mergedBySubject[normKey] = deduplicateTypes(arr);
          }
        });
      }

      if (raw.bySubject && typeof raw.bySubject === 'object') {
        Object.entries(raw.bySubject).forEach(([k, arr]) => {
          const normKey = normalizeSubjectKey(k);
          if (normKey && Array.isArray(arr)) {
            mergedBySubject[normKey] = deduplicateTypes([
              ...(mergedBySubject[normKey] || []),
              ...arr
            ]);
          }
        });
      }

      const cloudDoc: StoredQuestionTypesDoc = {
        globalTypes: deduplicateTypes([
          ...(Array.isArray(raw.globalTypes) ? raw.globalTypes : []),
          ...(localData.globalTypes || [])
        ]),
        bySubject: mergedBySubject,
        updatedAt: Math.max(Number(raw.updatedAt || 0), Number(localData.updatedAt || 0), Date.now())
      };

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

const URDU_ONLY_TYPES = new Set([
  'تشریح اشعار',
  'سیاق و سباق کے حوالے سے تشریح',
  'سبق کا خلاصہ',
  'نظم کا مرکزی خیال',
  'مکالمہ',
  'درخواست',
  'تلخیص نگاری',
  'الفاظ معنی'
]);

const ISLAMIAT_ONLY_TYPES = new Set([
  'آیات کا ترجمہ',
  'احادیث کی تشریح'
]);

const ENGLISH_COMPOSITION_ONLY_TYPES = new Set([
  'letter',
  'application',
  'story',
  'dialogue',
  'punctuation',
  'pair of words',
  'translate',
  'translation',
  'translate passage in urdu',
  'translate passage to english',
  'urdutranslation',
  'urdu translation',
  'essay',
  'paragraph',
  'narration',
  'summary',
  'paraphrase',
  'idioms',
  'passage',
  'sentences',
  'alternate',
  'voice',
  'verb',
  'spelling',
  'meaning',
  'antonym',
  'preposition',
  'grammar',
  'mcqs',
  'short-poetry',
  'short poetry',
  'short-drama',
  'short drama',
  'short-prose',
  'short prose',
  'short-novel',
  'short novel',
  'critical appreciation',
  'critical-appreciation'
]);

const hasUrduScript = (text: string): boolean => /[\u0600-\u06FF]/.test(text || '');

const isUrduSubjectName = (subject: string): boolean => {
  const s = normalizeSubjectKey(subject);
  return s.includes('urdu') || s.includes('اردو');
};

const isIslamiatOrQuranSubjectName = (subject: string): boolean => {
  const s = normalizeSubjectKey(subject);
  return (
    s.includes('islam') ||
    s.includes('quran') ||
    s.includes('ترجم') ||
    s.includes('اسلام') ||
    s.includes('قرآن')
  );
};

const isNumericalSubjectName = (subject: string): boolean => {
  const s = normalizeSubjectKey(subject);
  return (
    s.includes('physic') ||
    s.includes('chem') ||
    s.includes('math') ||
    s.includes('stat') ||
    s.includes('account') ||
    s.includes('حساب') ||
    s.includes('ریاضی') ||
    s.includes('شماریات')
  );
};

/**
 * Detects the legacy hardcoded 6-item default array stamped on older chapters before dynamic types.
 */
export const isLegacyDefaultChapterTypes = (types?: string[]): boolean => {
  if (!Array.isArray(types) || types.length !== 6) return false;
  const legacy = ['MCQ', 'SHORT', 'LONG', 'NUMERICAL', 'ESSAY', 'TRANSLATION'];
  return legacy.every((t, idx) => String(types[idx] || '').trim().toUpperCase() === t);
};

/**
 * Extracts clean chapter-level types, ignoring the old hardcoded 6-item fallback on empty chapters
 * while preserving ALL real/custom uploaded types on chapters.
 */
export const extractCleanChapterTypes = (
  chapters: { availableQuestionTypes?: string[] }[],
  subject: string
): string[] => {
  const collected: string[] = [];
  for (const ch of chapters || []) {
    const list = ch?.availableQuestionTypes;
    if (!Array.isArray(list) || list.length === 0) continue;
    if (isLegacyDefaultChapterTypes(list)) {
      collected.push(...list.filter(t => isTypeValidForSubject(t, subject)));
    } else {
      collected.push(...list);
    }
  }
  return deduplicateTypes(collected);
};

/**
 * Returns ONLY the clean default question types that belong to a specific subject
 * (never mixing Urdu, Islamiat, English, and Numerical types across unrelated subjects).
 */
export const getStrictSubjectDefaultTypes = (subject: string): string[] => {
  if (isEnglishSubjectName(subject)) {
    return [...DEFAULT_ENGLISH_TYPES];
  }
  if (isUrduSubjectName(subject)) {
    return [
      'MCQ', 'Short', 'Long',
      'تشریح اشعار', 'سیاق و سباق کے حوالے سے تشریح', 'سبق کا خلاصہ',
      'نظم کا مرکزی خیال', 'مکالمہ', 'درخواست', 'تلخیص نگاری', 'الفاظ معنی'
    ];
  }
  if (isIslamiatOrQuranSubjectName(subject)) {
    return ['MCQ', 'Short', 'Long', 'آیات کا ترجمہ', 'احادیث کی تشریح'];
  }
  if (isNumericalSubjectName(subject)) {
    return ['MCQ', 'Short', 'Long', 'Numerical'];
  }
  return ['MCQ', 'Short', 'Long'];
};

/**
 * Guards against legacy cross-subject types leaking from shared caches into a subject's dropdown.
 */
export const isTypeValidForSubject = (rawType: string, subject: string): boolean => {
  const clean = String(rawType || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();

  if (isEnglishSubjectName(subject)) {
    if (hasUrduScript(clean)) return false;
    if (lower === 'numerical' || lower === 'numericals') return false;
    return true;
  }

  if (isUrduSubjectName(subject)) {
    if (ENGLISH_COMPOSITION_ONLY_TYPES.has(lower)) return false;
    if (lower === 'numerical' || lower === 'numericals') return false;
    if (ISLAMIAT_ONLY_TYPES.has(clean)) return false;
    return true;
  }

  if (isIslamiatOrQuranSubjectName(subject)) {
    if (ENGLISH_COMPOSITION_ONLY_TYPES.has(lower)) return false;
    if (lower === 'numerical' || lower === 'numericals') return false;
    if (URDU_ONLY_TYPES.has(clean)) return false;
    return true;
  }

  // Science, Math, Computer, Pak Studies, Arts, etc.
  if (ENGLISH_COMPOSITION_ONLY_TYPES.has(lower)) return false;
  if (URDU_ONLY_TYPES.has(clean) || ISLAMIAT_ONLY_TYPES.has(clean)) return false;
  if (!isNumericalSubjectName(subject) && (lower === 'numerical' || lower === 'numericals')) {
    return false;
  }
  return true;
};

/**
 * Synchronous helper returning ONLY stored DB types registered specifically for `subject`.
 * All types explicitly stored in `bySubject[subject]` are preserved (including any custom/new admin uploads).
 */
export const getCachedStrictSubjectTypesSync = (subject: string): string[] => {
  const isEnglish = isEnglishSubjectName(subject);
  const subjectKey = normalizeSubjectKey(subject);
  const stored = cachedTypesDoc || readLocalStoredTypes();
  const subjectStored = subjectKey ? (stored.bySubject[subjectKey] || []) : [];

  return deduplicateTypes(
    subjectStored
      .map(t => canonicalizeTypeForDisplay(t, isEnglish))
      .filter(t => Boolean(t) && t.toUpperCase() !== 'OTHER')
  );
};

/**
 * Async helper returning ONLY stored DB types registered specifically for `subject`.
 * All types explicitly stored in `bySubject[subject]` are preserved (including any custom/new admin uploads).
 */
export const getStrictSubjectTypes = async (
  subject: string,
  forceRefresh: boolean = false
): Promise<string[]> => {
  const stored = await getStoredQuestionTypes(forceRefresh);
  const isEnglish = isEnglishSubjectName(subject);
  const subjectKey = normalizeSubjectKey(subject);
  const subjectStored = subjectKey ? (stored.bySubject[subjectKey] || []) : [];

  return deduplicateTypes(
    subjectStored
      .map(t => canonicalizeTypeForDisplay(t, isEnglish))
      .filter(t => Boolean(t) && t.toUpperCase() !== 'OTHER')
  );
};

/**
 * Synchronous helper for Admin Pattern Builder & Upload detection:
 * Strictly THIS subject's clean defaults + THIS subject's stored DB types + optional extra chapter/pattern types.
 * Never mixes unrelated subjects' defaults or other subjects' globalTypes.
 */
export const getAdminSubjectTypesSync = (
  subject: string,
  extraTypes: string[] = []
): string[] => {
  const isEnglish = isEnglishSubjectName(subject);
  const baseDefaults = getStrictSubjectDefaultTypes(subject);
  const subjectStored = getCachedStrictSubjectTypesSync(subject);
  const normalizedExtras = extraTypes
    .map(t => canonicalizeTypeForDisplay(t, isEnglish))
    .filter(t => Boolean(t) && t.toUpperCase() !== 'OTHER');

  return deduplicateTypes([
    ...baseDefaults,
    ...subjectStored,
    ...normalizedExtras
  ]);
};

/**
 * Async helper for Admin Pattern Builder & Upload detection:
 * Strictly THIS subject's clean defaults + THIS subject's stored DB types + optional extra chapter/pattern types.
 */
export const getAdminSubjectTypes = async (
  subject: string,
  forceRefresh: boolean = false,
  extraTypes: string[] = []
): Promise<string[]> => {
  const isEnglish = isEnglishSubjectName(subject);
  const baseDefaults = getStrictSubjectDefaultTypes(subject);
  const subjectStored = await getStrictSubjectTypes(subject, forceRefresh);
  const normalizedExtras = extraTypes
    .map(t => canonicalizeTypeForDisplay(t, isEnglish))
    .filter(t => Boolean(t) && t.toUpperCase() !== 'OTHER');

  return deduplicateTypes([
    ...baseDefaults,
    ...subjectStored,
    ...normalizedExtras
  ]);
};

/**
 * Synchronous helper returning cached types (or localStorage) merged with subject defaults
 * so UI dropdowns never flicker while async refresh completes.
 */
export const getCachedQuestionTypesForSubjectSync = (
  subject: string,
  extraTypes: string[] = []
): string[] => {
  return getAdminSubjectTypesSync(subject, extraTypes);
};

/**
 * Returns the complete list of question types for a subject:
 * Strict Subject Defaults + Subject's Stored DB Types + Optional Live Pool/Chapter Types.
 */
export const getQuestionTypesForSubject = async (
  subject: string,
  forceRefresh: boolean = false,
  extraTypes: string[] = []
): Promise<string[]> => {
  return getAdminSubjectTypes(subject, forceRefresh, extraTypes);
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
 * Returns the list of newly discovered types that were added to the database for this subject.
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
  const subjectStrictDefaults = isEnglish
    ? [...getStrictSubjectDefaultTypes(subject), ...DEFAULT_ENGLISH_MCQ_SUBTYPES]
    : getStrictSubjectDefaultTypes(subject);
  const allDefaultsLower = new Set(
    [...DEFAULT_PREDEFINED_TYPES, ...DEFAULT_ENGLISH_TYPES, ...DEFAULT_ENGLISH_MCQ_SUBTYPES].map(t => t.toLowerCase())
  );
  const subjectDefaultsLower = new Set(subjectStrictDefaults.map(t => t.toLowerCase()));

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
 * custom multi-word types (e.g., "Short Notes" stays "SHORT NOTES", not "SHORT";
 * "Translate passage to English" stays distinct from "Translate").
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
  if (['URDUTRANSLATION', 'URDU TRANSLATION', 'TRANSLATE PASSAGE TO ENGLISH', 'TRANSLATE INTO ENGLISH'].includes(upper)) return 'URDUTRANSLATION';
  if (['SUMMARY', 'SUMMARIES', 'خلاصہ'].includes(upper)) return 'SUMMARY';
  if (['PARAPHRASE', 'PARAPHRASING'].includes(upper)) return 'PARAPHRASE';
  if (['ESSAY', 'ESSAYS', 'مضمون'].includes(upper)) return 'ESSAY';
  if (['PARAGRAPH', 'PARAGRAPHS'].includes(upper)) return 'PARAGRAPH';
  if (['NARRATION', 'NARRATIONS', 'DIRECT INDIRECT', 'DIRECT/INDIRECT', 'DIRECT AND INDIRECT'].includes(upper)) return 'NARRATION';
  if (['LETTER', 'LETTERS', 'خط'].includes(upper)) return 'LETTER';
  if (['APPLICATION', 'APPLICATIONS', 'درخواست'].includes(upper)) return 'APPLICATION';
  if (['STORY', 'STORIES', 'کہانی'].includes(upper)) return 'STORY';
  if (['DIALOGUE', 'DIALOGUES', 'مکالمہ'].includes(upper)) return 'DIALOGUE';
  if (['IDIOM', 'IDIOMS', 'محاورات'].includes(upper)) return 'IDIOMS';
  if (['PAIR', 'PAIRS', 'PAIR OF WORDS', 'PAIRS OF WORDS'].includes(upper)) return 'PAIR OF WORDS';
  if (['SENTENCE', 'SENTENCES'].includes(upper)) return 'SENTENCES';
  if (['PASSAGE', 'PASSAGES'].includes(upper)) return 'PASSAGE';
  if (['SHORT-POETRY', 'SHORT POETRY', 'SHORT-POEM', 'SHORT POEM', 'SHORT-POEMS', 'SHORT POEMS', 'POETRY SHORT'].includes(upper)) return 'SHORT-POETRY';
  if (['SHORT-DRAMA', 'SHORT DRAMA', 'SHORT-PLAY', 'SHORT PLAY', 'SHORT-PLAYS', 'SHORT PLAYS', 'DRAMA SHORT'].includes(upper)) return 'SHORT-DRAMA';
  if (['SHORT-PROSE', 'SHORT PROSE', 'PROSE SHORT', 'PROSE-SHORT'].includes(upper)) return 'SHORT-PROSE';
  if (['SHORT-NOVEL', 'SHORT NOVEL', 'NOVEL SHORT', 'NOVEL-SHORT'].includes(upper)) return 'SHORT-NOVEL';
  if (['CRITICAL APPRECIATION', 'CRITICAL-APPRECIATION'].includes(upper)) return 'CRITICAL APPRECIATION';
  if (['ALTERNATE', 'ALTERNATIVE', 'ALTERNATE QUESTION'].includes(upper)) return 'ALTERNATE';
  if (['PUNCTUATION'].includes(upper)) return 'PUNCTUATION';
  if (['VERB', 'VERBS'].includes(upper)) return 'VERB';
  if (['SPELLING', 'SPELLINGS'].includes(upper)) return 'SPELLING';
  if (['MEANING', 'MEANINGS', 'SYNONYM', 'SYNONYMS'].includes(upper)) return 'MEANING';
  if (['ANTONYM', 'ANTONYMS', 'OPPOSITE', 'OPPOSITES'].includes(upper)) return 'ANTONYM';
  if (['PREPOSITION', 'PREPOSITIONS'].includes(upper)) return 'PREPOSITION';
  return upper;
};

/**
 * Matches a question's type against a pattern section/sub-part type consistently
 * across CustomPatternModal, GeneratePaper, and PrintablePaper.
 * Uses exact and canonical alias matching so brand-new custom types are never swallowed.
 */
export const matchesQuestionType = (
  questionType: string,
  patternType: string,
  isEnglish: boolean = false,
  strictTranslateSplit: boolean = false,
  strictMcqSubtypeSplit: boolean = false
): boolean => {
  const qT = (questionType || '').toUpperCase().trim().replace(/\s+/g, ' ');
  const pT = (patternType || '').toUpperCase().trim().replace(/\s+/g, ' ');
  if (!qT || !pT) return false;

  if (strictMcqSubtypeSplit) {
    const normQStrict = normalizeTypeKey(qT);
    // In 11th English, Main Type "MCQs" encompasses Meaning / MCQ / Verb,
    // while sub-part type "MCQ" strictly matches only MCQ / MCQs (NOT Meaning or Verb).
    if (pT === 'MCQS') {
      return ['MCQ', 'MEANING', 'VERB'].includes(normQStrict) || ['MCQ', 'MCQS', 'MEANING', 'VERB'].includes(qT);
    }
    if (pT === 'MCQ') {
      return normQStrict === 'MCQ';
    }
  }

  if (strictTranslateSplit) {
    const urduTranslateAliases = ['URDUTRANSLATION', 'URDU TRANSLATION', 'TRANSLATE PASSAGE TO ENGLISH', 'TRANSLATE INTO ENGLISH'];
    const qIsEnglishTranslation = qT === 'TRANSLATION';
    const qIsUrduTranslate = qT === 'TRANSLATE' || urduTranslateAliases.includes(qT);
    if (pT === 'TRANSLATION') return qIsEnglishTranslation;
    if (pT === 'TRANSLATE' || urduTranslateAliases.includes(pT)) return qIsUrduTranslate;
  }

  if (qT === pT) return true;

  const normQ = normalizeTypeKey(qT);
  const normP = normalizeTypeKey(pT);
  if (normQ && normP && normQ === normP) return true;

  if (isEnglish) {
    if (normP === 'MCQ' && ['VERB', 'SPELLING', 'MEANING', 'ANTONYM', 'PREPOSITION', 'GRAMMAR'].includes(normQ)) return true;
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

    if (!isPartial && /\b(punjab\s*board|full\s*book|full\s*board|board\s*pattern|annual|complete\s*book|full\s*syllabus|full\s*paper)\b/i.test(name)) {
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
  let currentQuestionNumber = 0;
  let activeSubQuestionSourceNum: string | null = null;

  return sections.map((sec) => {
    if (sec.fixedHeading) {
      return sec;
    }
    let nextTitle = sec.title || '';
    let nextTitleUrdu = sec.titleUrdu || '';

    const subPartTitleMatch = nextTitle.trim().match(/^Q(\.?)\s*(\d+)\s*\(([a-z])\)(\.?)\s*/i);
    if (subPartTitleMatch) {
      const dotAfterQ = subPartTitleMatch[1] || '';
      const sourceNum = subPartTitleMatch[2];
      const partLetter = subPartTitleMatch[3].toLowerCase();
      const dotAfterParen = subPartTitleMatch[4] || '';
      if (activeSubQuestionSourceNum !== sourceNum) {
        currentQuestionNumber += 1;
        activeSubQuestionSourceNum = sourceNum;
      }
      const replacementPrefix = dotAfterQ
        ? `Q.${currentQuestionNumber} (${partLetter})${dotAfterParen} `
        : `Q${currentQuestionNumber}(${partLetter})${dotAfterParen || '.'} `;
      nextTitle = nextTitle.replace(/^Q\.?\s*\d+\s*\([a-z]\)\.?\s*/i, replacementPrefix);
    } else {
      activeSubQuestionSourceNum = null;
      currentQuestionNumber += 1;
      if (nextTitle.trim()) {
        if (/^Q\.\s*\d+\.?\s*/i.test(nextTitle)) {
          nextTitle = nextTitle.replace(/^Q\.\s*\d+\.?\s*/i, `Q.${currentQuestionNumber} `);
        } else if (/^Q\d+\.\s*/i.test(nextTitle)) {
          nextTitle = nextTitle.replace(/^Q\d+\.\s*/i, `Q${currentQuestionNumber}. `);
        } else if (/^سوال نمبر\s*\d+[.۔]\s*/.test(nextTitle)) {
          nextTitle = nextTitle.replace(/^سوال نمبر\s*\d+[.۔]\s*/, `سوال نمبر ${currentQuestionNumber}. `);
        }
      }
    }

    if (nextTitleUrdu.trim()) {
      if (/^سوال نمبر\s*\d+[.۔]\s*/.test(nextTitleUrdu)) {
        nextTitleUrdu = nextTitleUrdu.replace(/^سوال نمبر\s*\d+[.۔]\s*/, `سوال نمبر ${currentQuestionNumber}۔ `);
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
  const strictTranslateSplit =
    isEnglishSubject &&
    boardSections.some(bs => (bs.type || '').trim().toLowerCase() === 'translation') &&
    boardSections.some(bs => (bs.type || '').trim().toLowerCase() === 'translate');
  const strictMcqSubtypeSplit =
    isEnglishSubject &&
    boardSections.some(bs => (bs.type || '').trim().toUpperCase() === 'MCQS');

  const getBoardIndex = (sec: PaperPatternSection): number => {
    // 1. Direct ID or cloned board ID match preserves exact position even for duplicate types (e.g., Q2 Short, Q3 Short, Q4 Short)
    const exactIdIdx = boardSections.findIndex(
      bs => bs.id === sec.id || (sec.id && sec.id.startsWith(`${bs.id}__`))
    );
    if (exactIdIdx !== -1) return exactIdIdx;

    // 2. Match by section type against Board Pattern order
    const typeIdx = boardSections.findIndex(bs =>
      matchesQuestionType(sec.type, bs.type, isEnglishSubject, strictTranslateSplit, strictMcqSubtypeSplit)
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

