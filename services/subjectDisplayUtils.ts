export type SubjectCategory = 'compulsory' | 'science' | 'arts' | 'tech';

export interface SubjectCategoryMeta {
  id: SubjectCategory;
  label: string;
  labelUrdu: string;
  shortLabel: string;
  headerText: string;
  headerBorder: string;
  headerBg: string;
  badgeText: string;
  badgeBg: string;
  badgeBorder: string;
  cardBorder: string;
  cardHoverBorder: string;
  cardIcon: string;
  cardHoverIcon: string;
  cardGradFrom: string;
  cardGradTo: string;
  tabActive: string;
}

export const SUBJECT_CATEGORY_ORDER: SubjectCategory[] = [
  'compulsory',
  'science',
  'arts',
  'tech',
];

export const SUBJECT_CATEGORY_META: Record<SubjectCategory, SubjectCategoryMeta> = {
  compulsory: {
    id: 'compulsory',
    label: 'Compulsory',
    labelUrdu: 'لازمی',
    shortLabel: 'Compulsory',
    headerText: 'text-[#94703C]',
    headerBorder: 'border-[#E6D5B8]',
    headerBg: 'bg-[#FBF6EE]',
    badgeText: 'text-[#94703C]',
    badgeBg: 'bg-[#FBF6EE]',
    badgeBorder: 'border-[#E6D5B8]',
    cardBorder: 'border-[#E6D5B8]',
    cardHoverBorder: 'hover:border-[#C29B61]',
    cardIcon: 'text-[#B0894F]',
    cardHoverIcon: 'group-hover:text-[#785A31]',
    cardGradFrom: 'from-[#C29B61]/10',
    cardGradTo: 'to-[#B0894F]/15',
    tabActive: 'bg-[#B0894F] text-white border-[#94703C] shadow-sm',
  },
  science: {
    id: 'science',
    label: 'Science',
    labelUrdu: 'سائنس',
    shortLabel: 'Science',
    headerText: 'text-emerald-800',
    headerBorder: 'border-emerald-200',
    headerBg: 'bg-emerald-50',
    badgeText: 'text-emerald-700',
    badgeBg: 'bg-emerald-50',
    badgeBorder: 'border-emerald-200',
    cardBorder: 'border-emerald-200',
    cardHoverBorder: 'hover:border-emerald-600',
    cardIcon: 'text-emerald-700',
    cardHoverIcon: 'group-hover:text-emerald-800',
    cardGradFrom: 'from-emerald-500/10',
    cardGradTo: 'to-teal-500/15',
    tabActive: 'bg-emerald-600 text-white border-emerald-700 shadow-sm',
  },
  arts: {
    id: 'arts',
    label: 'Arts',
    labelUrdu: 'آرٹس',
    shortLabel: 'Arts',
    headerText: 'text-purple-800',
    headerBorder: 'border-purple-200',
    headerBg: 'bg-purple-50',
    badgeText: 'text-purple-700',
    badgeBg: 'bg-purple-50',
    badgeBorder: 'border-purple-200',
    cardBorder: 'border-purple-200',
    cardHoverBorder: 'hover:border-purple-600',
    cardIcon: 'text-purple-700',
    cardHoverIcon: 'group-hover:text-purple-800',
    cardGradFrom: 'from-purple-500/10',
    cardGradTo: 'to-fuchsia-500/15',
    tabActive: 'bg-purple-600 text-white border-purple-700 shadow-sm',
  },
  tech: {
    id: 'tech',
    label: 'Tech',
    labelUrdu: 'ٹیکنیکل',
    shortLabel: 'Tech',
    headerText: 'text-blue-800',
    headerBorder: 'border-blue-200',
    headerBg: 'bg-blue-50',
    badgeText: 'text-blue-700',
    badgeBg: 'bg-blue-50',
    badgeBorder: 'border-blue-200',
    cardBorder: 'border-blue-200',
    cardHoverBorder: 'hover:border-blue-600',
    cardIcon: 'text-blue-700',
    cardHoverIcon: 'group-hover:text-blue-800',
    cardGradFrom: 'from-blue-500/10',
    cardGradTo: 'to-indigo-500/15',
    tabActive: 'bg-blue-600 text-white border-blue-700 shadow-sm',
  },
};

export const SUBJECT_CATEGORY_OVERRIDES_KEY = 'aplus_subject_category_overrides_v1';

const VALID_SUBJECT_CATEGORIES: SubjectCategory[] = ['compulsory', 'science', 'arts', 'tech'];

export const isValidSubjectCategory = (value: unknown): value is SubjectCategory => {
  return typeof value === 'string' && VALID_SUBJECT_CATEGORIES.includes(value as SubjectCategory);
};

export const makeSubjectCategoryKey = (classLevel: string, subject: string): string => {
  return `${(classLevel || '').trim().toLowerCase()}::${(subject || '').trim().toLowerCase()}`;
};

let categoryOverrides: Record<string, SubjectCategory> = (() => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SUBJECT_CATEGORY_OVERRIDES_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const clean: Record<string, SubjectCategory> = {};
        Object.entries(parsed).forEach(([k, v]) => {
          if (isValidSubjectCategory(v)) clean[k] = v;
        });
        return clean;
      }
    }
  } catch (_) {}
  return {};
})();

const overrideListeners = new Set<() => void>();

const notifyOverrideListeners = () => {
  overrideListeners.forEach(listener => {
    try {
      listener();
    } catch (_) {}
  });
};

export const getSubjectCategoryOverridesSync = (): Record<string, SubjectCategory> => {
  return { ...categoryOverrides };
};

export const applySubjectCategoryOverrides = (overrides: Record<string, SubjectCategory>) => {
  const clean: Record<string, SubjectCategory> = {};
  Object.entries(overrides || {}).forEach(([k, v]) => {
    if (k && isValidSubjectCategory(v)) {
      clean[k] = v;
    }
  });
  categoryOverrides = clean;
  try {
    localStorage.setItem(SUBJECT_CATEGORY_OVERRIDES_KEY, JSON.stringify(clean));
  } catch (_) {}
  notifyOverrideListeners();
};

export const subscribeSubjectCategoryOverrides = (listener: () => void): (() => void) => {
  overrideListeners.add(listener);
  return () => {
    overrideListeners.delete(listener);
  };
};

const isUpperCollegeClass = (classLevel?: string): boolean => {
  const c = (classLevel || '').toLowerCase();
  return c.includes('11') || c.includes('12');
};

/**
 * Classifies a subject into Compulsory, Science, Arts, or Tech.
 * Respects any admin-saved category override for that class+subject first,
 * then falls back to curriculum heuristics (Tech before Science).
 */
export const getSubjectCategory = (subject: string, classLevel?: string): SubjectCategory => {
  if (classLevel && subject) {
    const override = categoryOverrides[makeSubjectCategoryKey(classLevel, subject)];
    if (isValidSubjectCategory(override)) {
      return override;
    }
  }

  const s = (subject || '').toLowerCase().trim();

  // 1. TECH (Technical / Vocational / Computer / ICT)
  if (
    /\btech\b/.test(s) ||
    s.includes('-tech') ||
    s.includes('tech-') ||
    s.includes('computer') ||
    s.includes('ict') ||
    s.includes('electrical wiring') ||
    s.includes('wiring') ||
    s.includes('fashion') ||
    s.includes('communication skill') ||
    s.includes('personal grooming') ||
    s.includes('it ') ||
    s.includes('graphic') ||
    s.includes('wood') ||
    s.includes('metal')
  ) {
    return 'tech';
  }

  // 2. SCIENCE
  if (
    s.includes('physics') ||
    s.includes('chemistry') ||
    s.includes('biology') ||
    s.includes('health science') ||
    s.includes('science') ||
    s.includes('statistics') ||
    s.includes('agri')
  ) {
    return 'science';
  }

  // Mathematics: Compulsory for 3rd–10th, Science elective for 11th–12th
  if (s.includes('math') || s.includes('ریاضی')) {
    return isUpperCollegeClass(classLevel) ? 'science' : 'compulsory';
  }

  // 3. COMPULSORY
  if (
    s.includes('english') ||
    s.includes('urdu') ||
    s.includes('اردو') ||
    s.includes('islam') ||
    s.includes('اسلام') ||
    s.includes('pak stud') ||
    s.includes('مطالعہ پاکستان') ||
    s.includes('quran') ||
    s.includes("qur'an") ||
    s.includes('قرآن') ||
    s.includes('ethic') ||
    s.includes('اخلاق') ||
    s.includes('مسیح') ||
    s.includes('christian') ||
    s.includes('social stud') ||
    s.includes('general knowledge') ||
    s.includes('history and geo') ||
    s.includes('history & geo')
  ) {
    return 'compulsory';
  }

  // 4. ARTS (Humanities / Electives)
  if (
    s.includes('civics') ||
    s.includes('علم شہریت') ||
    s.includes('economics') ||
    s.includes('home econ') ||
    s.includes('education') ||
    s.includes('physical education') ||
    s.includes('health and physical') ||
    s.includes('psychology') ||
    s.includes('geography') ||
    s.includes('logic') ||
    s.includes('philosophy') ||
    s.includes('فلسفہ') ||
    s.includes('food and nutrition') ||
    s.includes('ghiza') ||
    s.includes('غذا') ||
    s.includes('پارچہ') ||
    s.includes('arabic') ||
    s.includes('عربی') ||
    s.includes('persian') ||
    s.includes('فارسی') ||
    s.includes('punjabi') ||
    s.includes('پنجابی') ||
    s.includes('drawing') ||
    s.includes('fine art') ||
    s.includes('sociology')
  ) {
    return 'arts';
  }

  // Fallback for unknown custom subjects
  return 'arts';
};

/**
 * Strips class suffixes (e.g. "-10TH", " 11TH", "-6th", "- نہم", "- 12")
 * and shortens long subject titles purely for clean display on cards.
 * Never mutates the raw subject key used in Firestore queries or patterns.
 */
export const getShortSubjectName = (subject: string): string => {
  const raw = (subject || '').trim();
  if (!raw) return '';

  // Keep parenthetical qualifiers we want to preserve
  const hasAlp = /\balp\b/i.test(raw);
  const hasTopper = /\btopper\b/i.test(raw);
  const hasMediocre = /\bmediocre\b/i.test(raw);
  const hasRevised = /\brevised\b/i.test(raw);
  const hasPectaa = /\bpectaa\b/i.test(raw);
  const hasCompTag = /\(\s*c\s*\)/i.test(raw);

  // Special Urdu / bilingual exact titles
  if (raw.includes('علم شہریت')) return 'علم شہریت';
  if (raw.includes('مبادیات فلسفہ')) return 'فلسفہ';
  if (raw.includes('مسیحی تعلیم')) return 'مسیحی تعلیم';
  if (raw.includes('مسیحیت')) return 'مسیحیت';
  if (raw.includes('غذا اور غذائیت')) return 'غذا و غذائیت';
  if (raw.includes('پارچہ بافی')) return 'پارچہ بافی';

  // Remove trailing/embedded class tokens & qualifiers for normalization
  let clean = raw
    .replace(/\(\s*(?:topper|mediocre|pectaa|c|alp)\s*\)/gi, '')
    .replace(/[-\s]*\b(?:alp|revised)\b/gi, '')
    .replace(/[-\s]*(?:3rd|4th|5th|6th|7th|8th|9th|10th|11th|12th|3|4|5|6|7|8|9|10|11|12)\b(?:\s*-\s*)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—/\s]+|[-–—/\s]+$/g, '')
    .trim();

  const lower = clean.toLowerCase();

  const suffix = hasAlp
    ? ' (ALP)'
    : hasTopper
      ? ' (Top)'
      : hasMediocre
        ? ' (Mid)'
        : hasRevised
          ? ' (Rev)'
          : hasPectaa
            ? ' (PEC)'
            : hasCompTag
              ? ' (C)'
              : '';

  // Concise canonical labels
  if (lower.includes('communication skill')) return `Comm. Skills${suffix}`;
  if (lower.includes('health and physical')) return `Health & P.E.${suffix}`;
  if (lower === 'physical education') return `Physical Edu.${suffix}`;
  if (lower.includes('computer science') && lower.includes('tech')) return `Comp. Tech${suffix}`;
  if (lower === 'computer science' || lower === 'computer') return `Computer${suffix}`;
  if (lower.includes('general science') && lower.includes('tech')) return `G. Sci. Tech${suffix}`;
  if (lower === 'g science' || lower === 'general science') return `G. Science${suffix}`;
  if (lower.includes('agriculture science')) return `Agri Sci.${suffix}`;
  if (lower.includes('agri') && lower.includes('tech')) return `Agri Tech${suffix}`;
  if (lower === 'agriculture') return `Agriculture${suffix}`;
  if (lower.includes('physics') && lower.includes('tech')) return `Physics Tech${suffix}`;
  if (lower.includes('chemistry') && lower.includes('tech')) return `Chem. Tech${suffix}`;
  if ((lower.includes('bio') || lower.includes('biology')) && lower.includes('tech')) return `Bio Tech${suffix}`;
  if (lower.includes('health science')) return `Health Sci.${suffix}`;
  if (lower.includes('electrical wiring')) return `Elec. Wiring${suffix}`;
  if (lower.includes('fashion')) return `Fashion Des.${suffix}`;
  if (lower.includes('food and nutrition')) return `Food & Nutr.${suffix}`;
  if (lower.includes('ghiza aur ghizayat')) return `Ghiza & Ghiz.${suffix}`;
  if (lower.includes('home economics')) return `Home Econ.${suffix}`;
  if (lower.includes('physical geography')) return `Phys. Geog.${suffix}`;
  if (lower.includes('human geography')) return `Human Geog.${suffix}`;
  if (lower.includes('history and geo')) return `Hist. & Geo${suffix}`;
  if (lower.includes('social study')) return `Social St.${suffix}`;
  if (lower.includes('general knowledge')) return `G.K.${suffix}`;
  if (lower === 'mathematics' || lower === 'math') return `Math${suffix}`;
  if (lower === 'pak study' || lower === 'pak studies') return `Pak Studies${suffix}`;
  if (lower === 'islamiyat' || lower === 'islamiat') return `Islamiat${suffix}`;
  if (lower === 'quran pak') return `Quran Pak${suffix}`;
  if (lower === "qur'an" || lower === 'quran') return `Quran${suffix}`;
  if (lower === 'ict') return `ICT${suffix}`;
  if (lower === 'statistics') return `Statistics${suffix}`;

  // Generic Title-Case fallback for any newly added subject
  const titled = clean
    .split(' ')
    .map(w => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');

  return `${titled}${suffix}`;
};

export interface CategorizedSubjectGroup {
  category: SubjectCategory;
  meta: SubjectCategoryMeta;
  subjects: string[];
}

/**
 * Groups subjects in fixed curriculum order: Compulsory, Science, Arts, Tech.
 * Omits empty groups so each class only shows relevant categories.
 */
export const groupSubjectsByCategory = (
  subjects: string[],
  classLevel?: string
): CategorizedSubjectGroup[] => {
  const buckets: Record<SubjectCategory, string[]> = {
    compulsory: [],
    science: [],
    arts: [],
    tech: [],
  };

  for (const subj of subjects) {
    const cat = getSubjectCategory(subj, classLevel);
    buckets[cat].push(subj);
  }

  return SUBJECT_CATEGORY_ORDER.filter(cat => buckets[cat].length > 0).map(cat => ({
    category: cat,
    meta: SUBJECT_CATEGORY_META[cat],
    subjects: buckets[cat],
  }));
};
