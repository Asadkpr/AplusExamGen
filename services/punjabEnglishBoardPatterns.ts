import { PaperPattern, PaperPatternSection } from '../types';
import { pickFullBoardPattern } from './questionTypeService';

export type PunjabEnglishGrade = '9th' | '10th' | '11th' | '12th';

/**
 * Extracts normalized Punjab Board high/higher-secondary grade (9th, 10th, 11th, 12th)
 * from any class label variant (e.g. "9th Class", "Class 9", "1st Year", "12th Class", "2nd Year").
 */
export const getEnglishBoardGrade = (classLevel: string): PunjabEnglishGrade | null => {
  const c = (classLevel || '').trim().toLowerCase();
  if (!c) return null;
  if (/\b(12th|12|2nd\s*year|second\s*year|inter\s*part[\s-]*2|part[\s-]*ii|xii)\b/i.test(c)) {
    return '12th';
  }
  if (/\b(11th|11|1st\s*year|first\s*year|inter\s*part[\s-]*1|part[\s-]*i|xi)\b/i.test(c)) {
    return '11th';
  }
  if (/\b(10th|10|matric\s*part[\s-]*2)\b/i.test(c)) {
    return '10th';
  }
  if (/\b(9th|9|matric\s*part[\s-]*1)\b/i.test(c)) {
    return '9th';
  }
  return null;
};

/**
 * Returns true when the selected class & subject is English for 9th, 10th, 11th, or 12th.
 */
export const isPunjabEnglishBoardClass = (classLevel: string, subject: string): boolean => {
  const s = (subject || '').trim().toLowerCase();
  if (!s.includes('english')) return false;
  return getEnglishBoardGrade(classLevel) !== null;
};

/**
 * Returns true specifically for 9th Class English.
 */
export const is9thEnglishClass = (classLevel: string, subject: string): boolean => {
  const s = (subject || '').trim().toLowerCase();
  if (!s.includes('english')) return false;
  return getEnglishBoardGrade(classLevel) === '9th';
};

/**
 * Returns true specifically for 10th Class English.
 */
export const is10thEnglishClass = (classLevel: string, subject: string): boolean => {
  const s = (subject || '').trim().toLowerCase();
  if (!s.includes('english')) return false;
  return getEnglishBoardGrade(classLevel) === '10th';
};

/**
 * Returns true specifically for 11th Class English.
 */
export const is11thEnglishClass = (classLevel: string, subject: string): boolean => {
  const s = (subject || '').trim().toLowerCase();
  if (!s.includes('english')) return false;
  return getEnglishBoardGrade(classLevel) === '11th';
};

/**
 * Returns true specifically for 12th Class English.
 */
export const is12thEnglishClass = (classLevel: string, subject: string): boolean => {
  const s = (subject || '').trim().toLowerCase();
  if (!s.includes('english')) return false;
  return getEnglishBoardGrade(classLevel) === '12th';
};

export type ElementaryEnglishGrade = '4th' | '5th' | '6th' | '7th' | '8th';

/**
 * Extracts normalized elementary/middle grade (4th, 5th, 6th, 7th, 8th)
 * from any class label variant (e.g. "4th Class", "Class 4", "8th", "Grade 7").
 * Returns null for 9th-12th so there is zero overlap with high/inter board grades.
 */
export const getElementaryEnglishGrade = (classLevel: string): ElementaryEnglishGrade | null => {
  const c = (classLevel || '').trim().toLowerCase();
  if (!c) return null;
  if (getEnglishBoardGrade(c) !== null) return null;
  if (/\b(8th|8|eight|eighth)\b/i.test(c)) return '8th';
  if (/\b(7th|7|seven|seventh)\b/i.test(c)) return '7th';
  if (/\b(6th|6|six|sixth)\b/i.test(c)) return '6th';
  if (/\b(5th|5|five|fifth)\b/i.test(c)) return '5th';
  if (/\b(4th|4|four|fourth)\b/i.test(c)) return '4th';
  return null;
};

/**
 * Returns true when the selected class & subject is English for 4th, 5th, 6th, 7th, or 8th class.
 */
export const is4thTo8thEnglishClass = (classLevel: string, subject: string): boolean => {
  const s = (subject || '').trim().toLowerCase();
  if (!s.includes('english')) return false;
  return getElementaryEnglishGrade(classLevel) !== null;
};

/**
 * Returns true when a section type represents a main MCQ/Objective section ('MCQ' or 'MCQs').
 */
export const isMcqSectionType = (type?: string): boolean => {
  const upper = (type || '').trim().toUpperCase();
  return upper === 'MCQ' || upper === 'MCQS';
};

/**
 * Returns true for non-MCQ sections with sub-parts where each sub-part holds
 * its own independent group of questions (e.g. 10th English Q.5 with 3 Essay
 * topics OR 3 Paragraph topics), rather than interleaved 1-per-subpart units.
 */
export const isGroupedSubPartSection = (sec?: PaperPatternSection | null): boolean => {
  if (!sec || !sec.subParts || sec.subParts.length === 0) return false;
  if (isMcqSectionType(sec.type)) return false;
  return (
    sec.subParts.some(p => (p.questionCount || 1) > 1) ||
    ['ESSAY', 'PARAGRAPH'].includes((sec.type || '').trim().toUpperCase())
  );
};

/**
 * Exact canonical question types allowed for 10th Class English in both
 * Admin Paper Pattern Builder and User Customise Paper Pattern Builder.
 */
export const ENGLISH_10TH_ALLOWED_TYPES: string[] = [
  'Verb',
  'Spelling',
  'Meaning',
  'Grammar',
  'Short',
  'Translation',
  'Translate',
  'Summary',
  'Paraphrase',
  'Essay',
  'Paragraph',
  'Narration',
  'Pair of Words',
  'UrduTranslation'
];

/**
 * Exact canonical main section question types allowed for 11th Class English in both
 * Admin Paper Pattern Builder and User Customise Paper Pattern Builder.
 */
export const ENGLISH_11TH_ALLOWED_TYPES: string[] = [
  'MCQs',
  'SHORT',
  'SHORT-Poetry',
  'SHORT-Drama',
  'Letter',
  'Application',
  'Story',
  'Paraphrase',
  'Punctuation',
  'Pair of Words',
  'Translation'
];

/**
 * Exact canonical MCQ sub-part types for 11th Class English Q.1 (Main Type "MCQs").
 */
export const ENGLISH_11TH_MCQ_SUBTYPES: string[] = [
  'Meaning',
  'MCQ',
  'Verb'
];

/**
 * Complete list of all 11th Class English question types (for Upload / Manage Content / DB registration).
 */
export const ENGLISH_11TH_ALL_CONTENT_TYPES: string[] = [
  'MCQs',
  'Meaning',
  'MCQ',
  'Verb',
  'SHORT',
  'SHORT-Poetry',
  'SHORT-Drama',
  'Letter',
  'Application',
  'Story',
  'Paraphrase',
  'Punctuation',
  'Pair of Words',
  'Translation'
];

/**
 * Exact canonical main section question types allowed for 12th Class English in both
 * Admin Paper Pattern Builder and User Customise Paper Pattern Builder.
 */
export const ENGLISH_12TH_ALLOWED_TYPES: string[] = [
  'MCQs',
  'SHORT-prose',
  'SHORT-Drama',
  'SHORT-Novel',
  'Critical Appreciation',
  'Essay',
  'Idioms',
  'Translate',
  'Alternate'
];

/**
 * Exact canonical MCQ sub-part types for 12th Class English Q.1 (Main Type "MCQs").
 */
export const ENGLISH_12TH_MCQ_SUBTYPES: string[] = [
  'Meaning',
  'Antonym',
  'Preposition',
  'Grammar'
];

/**
 * Complete list of all 12th Class English question types (for Upload / Manage Content / DB registration).
 */
export const ENGLISH_12TH_ALL_CONTENT_TYPES: string[] = [
  'MCQs',
  'Meaning',
  'Antonym',
  'Preposition',
  'Grammar',
  'SHORT-prose',
  'SHORT-Drama',
  'SHORT-Novel',
  'Critical Appreciation',
  'Essay',
  'Idioms',
  'Translate',
  'Alternate'
];

/**
 * Exact canonical question types allowed for 4th, 5th, 6th, 7th, and 8th Class English
 * in Upload, Manage Content, Admin Paper Pattern Builder, and User Customize Paper Pattern.
 */
export const ENGLISH_4TH_TO_8TH_ALLOWED_TYPES: string[] = [
  'MCQ',
  'Short',
  'Translation',
  'Summary',
  'Paraphrase',
  'Application',
  'Letter',
  'Story',
  'Essay',
  'Paragraph',
  'Dialogue'
];

export const FIXED_4TH_TO_8TH_ENGLISH_HEADINGS = {
  Q1_BODY: 'Choose the correct option and fill up the bubbles.',
  Q4_PARAPHRASE: 'Paraphrase the following lines into simple English with reference to the context.',
  Q8_ESSAY: 'Write an essay of 150–200 words on any ONE of the following topics.',
  Q8_PARAGRAPH: 'Write a paragraph of 100–150 words on any ONE of the following topics.'
} as const;

export const FIXED_9TH_ENGLISH_HEADINGS = {
  Q1_BODY: 'Choose the correct option and fill up the bubbles.',
  Q1_MAIN: 'Q.1 Choose the correct option and fill up the bubbles.',
  Q1_VERB: '(A) Choose the correct form of verb and fill up the bubble sheet.',
  Q1_SPELLING: '(B) Choose the correct word with correct spellings and fill up the bubble sheet.',
  Q1_MEANING: '(C) Choose the correct meanings of the underlined words and fill up the bubble sheet.',
  Q1_GRAMMAR: '(D) Choose the correct option according to the Grammar and fill up the bubble sheet.',
  Q2_A_BODY: 'Answer any THREE of the following questions.',
  Q2_B_BODY: 'Answer any ONE of the following questions.',
  Q2_A: 'Q.2 (a) Answer any THREE of the following questions.',
  Q2_B: 'Q.2 (b) Answer any ONE of the following questions.',
  Q3_BODY: 'Translate any two of the following paragraphs into Urdu. OR Rewrite any two paragraphs into simple English.',
  Q3: 'Q.3 Translate any two of the following paragraphs into Urdu. OR Rewrite any two paragraphs into simple English.',
  Q4_PARAPHRASE: 'Paraphrase the following lines into simple English with reference to the context.',
  Q5_BODY: 'Use any five of the following Words / Phrases / Idioms in your own Sentences.',
  Q5: 'Q.5 Use any five of the following Words / Phrases / Idioms in your own Sentences.',
  Q6_PREFIX: 'Q6.',
  Q7_BODY: 'Read the following passage carefully and answer the questions given at the end.',
  Q7: 'Q.7 Read the following passage carefully and answer the questions given at the end.',
  Q8_BODY: 'Translate any FIVE of the following sentences into English.',
  Q8: 'Q.8 Translate any FIVE of the following sentences into English.',
  Q8_ALTERNATIVE: 'Write ten sentences about "A Pleasant Dream" (for English Medium / Foreign Candidates).',
  Q9_BODY: 'Change the voice of the following sentences.',
  Q9: 'Q.9 Change the voice of the following sentences.'
} as const;

export const FIXED_10TH_ENGLISH_HEADINGS = {
  Q1_BODY: 'Choose the correct option and fill up the bubbles.',
  Q1_MAIN: 'Q.1 Choose the correct option and fill up the bubbles.',
  Q1_VERB: '(A) Choose the correct forms of verbs and fill up the bubble sheet.',
  Q1_SPELLING: '(B) Choose the words with the correct spellings and fill up the bubble sheet.',
  Q1_MEANING: '(C) Choose the correct meanings of the underlined words and fill up the bubble sheet.',
  Q1_GRAMMAR: '(D) Choose the correct option according to grammar and fill up the bubble sheet.',
  Q2_BODY: 'Answer any FIVE of the following questions.',
  Q3_BODY: 'Translate any ONE of the following paragraphs into Urdu (OR) Rewrite any ONE of the following paragraphs in simple English.',
  Q4_SUMMARY: 'Write down the summary of the poem.',
  Q4_PARAPHRASE: 'Paraphrase the following lines into simple English with reference to the context.',
  Q5_ESSAY: 'Write an essay of 150–200 words on any ONE of the following topics.',
  Q5_PARAGRAPH: 'Write a paragraph of 100–150 words on any ONE of the following topics.',
  Q6_BODY: 'Change any FIVE of the following sentences into indirect forms.',
  Q7_BODY: 'Use any FIVE of the following pairs of words in your own sentences.',
  Q8_BODY: 'Translate the following paragraph into English.',
  Q8_ALTERNATIVE: 'Write ten sentences about "A Pleasant Dream" (for English Medium / Foreign Candidates).'
} as const;

const getFixed10thMcqSubpartLabel = (type?: string, fallbackIdx: number = 0): string => {
  const t = (type || '').trim().toLowerCase();
  if (t.includes('verb')) return FIXED_10TH_ENGLISH_HEADINGS.Q1_VERB;
  if (t.includes('spell')) return FIXED_10TH_ENGLISH_HEADINGS.Q1_SPELLING;
  if (t.includes('mean') || t.includes('synonym')) return FIXED_10TH_ENGLISH_HEADINGS.Q1_MEANING;
  if (t.includes('grammar')) return FIXED_10TH_ENGLISH_HEADINGS.Q1_GRAMMAR;
  const fallbacks = [
    FIXED_10TH_ENGLISH_HEADINGS.Q1_VERB,
    FIXED_10TH_ENGLISH_HEADINGS.Q1_SPELLING,
    FIXED_10TH_ENGLISH_HEADINGS.Q1_MEANING,
    FIXED_10TH_ENGLISH_HEADINGS.Q1_GRAMMAR
  ];
  return fallbacks[fallbackIdx] || '';
};

export const applyFixed10thEnglishHeadings = (sections: PaperPatternSection[]): PaperPatternSection[] => {
  let qNum = 0;
  return (sections || []).map((sec) => {
    const rawType = (sec.type || '').trim().toLowerCase();
    qNum += 1;

    if (rawType === 'mcq' || rawType === 'mcqs' || rawType === 'objective') {
      const nextSubParts = (sec.subParts || []).map((p, pIdx) => ({
        ...p,
        label: getFixed10thMcqSubpartLabel(p.type, pIdx) || p.label
      }));
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q1_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    if (rawType === 'short' || rawType === 'short questions' || rawType === 'sq') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q2_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    const idLower = (sec.id || '').toLowerCase();
    if (rawType === 'translation' && !idLower.includes('q8')) {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q3_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Q.4 Summary OR Paraphrase — NO main heading bar; "Q.4" inline before Summary,
    // and after (OR), "Paraphrase the following lines into simple English with reference to the context." before the Paraphrase lines
    if (rawType === 'summary' || rawType === 'paraphrase') {
      if (rawType === 'paraphrase' && (!sec.subParts || sec.subParts.length === 0)) {
        return {
          ...sec,
          title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q4_PARAPHRASE}`,
          titleUrdu: '',
          fixedHeading: true,
          hideMainHeading: false,
          firstPartPrefix: undefined,
          alternativeFooterText: undefined
        };
      }
      const nextSubParts = (sec.subParts || []).map((p) => {
        const pType = (p.type || '').trim().toLowerCase();
        if (pType.includes('paraphrase')) {
          return {
            ...p,
            label: FIXED_10TH_ENGLISH_HEADINGS.Q4_PARAPHRASE
          };
        }
        return {
          ...p,
          label: ''
        };
      });
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q.${qNum}`,
        alternativeFooterText: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    if (rawType === 'essay' || rawType === 'paragraph') {
      const hasSubParts = Boolean(sec.subParts && sec.subParts.length > 0);
      if (rawType === 'paragraph' && !hasSubParts) {
        return {
          ...sec,
          title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH}`,
          titleUrdu: '',
          fixedHeading: true,
          hideMainHeading: false,
          firstPartPrefix: undefined
        };
      }
      const nextSubParts = (sec.subParts || []).map((p, pIdx) => {
        const pType = (p.type || '').trim().toLowerCase();
        if (pType.includes('paragraph')) {
          return {
            ...p,
            label: pIdx === 0 && !p.isAlternative ? '' : FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH
          };
        }
        return {
          ...p,
          label: ''
        };
      });
      const firstSubType = (sec.subParts?.[0]?.type || '').trim().toLowerCase();
      const mainBody =
        firstSubType.includes('paragraph')
          ? FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH
          : FIXED_10TH_ENGLISH_HEADINGS.Q5_ESSAY;
      return {
        ...sec,
        title: `Q.${qNum} ${mainBody}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        hideSubPartMarks: hasSubParts ? true : sec.hideSubPartMarks,
        firstPartPrefix: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    if (rawType === 'narration' || rawType === 'voice') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q6_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    if (rawType === 'pair of words' || rawType === 'idioms' || rawType === 'pairs') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q7_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    if (idLower.includes('q8') || rawType === 'translate' || rawType === 'urdutranslation' || rawType === 'translate passage to english' || rawType === 'sentences') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q8_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q8_ALTERNATIVE}`
      };
    }

    const cleanedTitle = (sec.title || '').trim().replace(/^Q\.?\s*\d+\.?\s*/i, '');
    return {
      ...sec,
      title: cleanedTitle ? `Q.${qNum} ${cleanedTitle}` : `Q.${qNum} ${sec.type}`,
      fixedHeading: true,
      firstPartPrefix: undefined
    };
  });
};

const isShortSectionType = (type?: string): boolean => {
  const raw = (type || '').trim().toLowerCase();
  return raw === 'short' || raw === 'short questions' || raw === 'short question' || raw === 'sq';
};

const isLongSectionType = (type?: string): boolean => {
  const raw = (type || '').trim().toLowerCase();
  return raw === 'long' || raw === 'long questions' || raw === 'long question' || raw === 'lq' || raw === 'extensive';
};

const is9thQ2PartType = (type?: string): boolean =>
  isShortSectionType(type) || isLongSectionType(type);

const getFixed9thMcqSubpartLabel = (type?: string, fallbackIdx: number = 0): string => {
  const t = (type || '').trim().toLowerCase();
  if (t.includes('verb')) return FIXED_9TH_ENGLISH_HEADINGS.Q1_VERB;
  if (t.includes('spell')) return FIXED_9TH_ENGLISH_HEADINGS.Q1_SPELLING;
  if (t.includes('mean') || t.includes('synonym')) return FIXED_9TH_ENGLISH_HEADINGS.Q1_MEANING;
  if (t.includes('grammar')) return FIXED_9TH_ENGLISH_HEADINGS.Q1_GRAMMAR;
  const fallbacks = [
    FIXED_9TH_ENGLISH_HEADINGS.Q1_VERB,
    FIXED_9TH_ENGLISH_HEADINGS.Q1_SPELLING,
    FIXED_9TH_ENGLISH_HEADINGS.Q1_MEANING,
    FIXED_9TH_ENGLISH_HEADINGS.Q1_GRAMMAR
  ];
  return fallbacks[fallbackIdx] || '';
};

/**
 * Computes sequential question number labels (e.g. "Q.1", "Q.2 (a)", "Q.2 (b)", "Q.3", ...)
 * for any pattern's sections. If a middle question is deleted, remaining questions automatically
 * shift sequentially with zero gaps.
 */
export const getSequentialQuestionLabels = (
  sections: PaperPatternSection[],
  is9thEnglish: boolean = false
): string[] => {
  if (is9thEnglish) {
    const totalQ2Parts = (sections || []).filter(s => is9thQ2PartType(s.type)).length;
    let qNum = 0;
    let q2GroupNum: number | null = null;
    let q2PartIdx = 0;

    return (sections || []).map((sec) => {
      if (is9thQ2PartType(sec.type)) {
        if (q2GroupNum === null) {
          qNum += 1;
          q2GroupNum = qNum;
        }
        if (totalQ2Parts >= 2) {
          const letter = String.fromCharCode(97 + q2PartIdx);
          q2PartIdx += 1;
          return `Q.${q2GroupNum} (${letter})`;
        }
        return `Q.${q2GroupNum}`;
      }

      q2GroupNum = null;
      q2PartIdx = 0;
      qNum += 1;
      return `Q.${qNum}`;
    });
  }

  let qNum = 0;
  let activeSubGroupSource: string | null = null;

  return (sections || []).map((sec) => {
    const title = (sec.title || '').trim();
    const subMatch = title.match(/^Q\.?\s*(\d+)\s*\(([a-z])\)/i);
    if (subMatch) {
      const sourceNum = subMatch[1];
      const letter = subMatch[2].toLowerCase();
      if (activeSubGroupSource !== sourceNum) {
        qNum += 1;
        activeSubGroupSource = sourceNum;
      }
      return `Q.${qNum} (${letter})`;
    }
    activeSubGroupSource = null;
    qNum += 1;
    return `Q.${qNum}`;
  });
};

/**
 * Enforces the permanent 9th Class English main question headings and sub-part headings
 * with automatic sequential numbering: if any question is deleted from the middle, all
 * following questions automatically re-number in sequence (Q.1, Q.2, Q.3, ...).
 */
export const applyFixed9thEnglishHeadings = (sections: PaperPatternSection[]): PaperPatternSection[] => {
  const totalQ2Parts = (sections || []).filter(s => is9thQ2PartType(s.type)).length;
  let qNum = 0;
  let q2GroupNum: number | null = null;
  let q2Occurrence = 0;

  return (sections || []).map((sec) => {
    const rawType = (sec.type || '').trim().toLowerCase();
    const idLower = (sec.id || '').trim().toLowerCase();

    // Q.2 (a) [Short] and Q.2 (b) [Long] share one sequential Q number when 2+ Q.2 parts exist
    if (is9thQ2PartType(sec.type)) {
      if (q2GroupNum === null) {
        qNum += 1;
        q2GroupNum = qNum;
      }
      q2Occurrence += 1;
      const isPartB =
        isLongSectionType(sec.type) ||
        idLower.includes('q2b') ||
        idLower.includes('q2-b') ||
        idLower.includes('q2_b') ||
        (q2Occurrence >= 2 && !idLower.includes('q2a') && !idLower.includes('q2-a'));
      const partLetter = String.fromCharCode(97 + (q2Occurrence - 1));
      const body = isPartB ? FIXED_9TH_ENGLISH_HEADINGS.Q2_B_BODY : FIXED_9TH_ENGLISH_HEADINGS.Q2_A_BODY;
      const prefix = totalQ2Parts >= 2 ? `Q.${q2GroupNum} (${partLetter})` : `Q.${q2GroupNum}`;

      return {
        ...sec,
        title: `${prefix} ${body}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Any non-Q.2 section resets the Q.2 sub-part group and advances qNum sequentially
    q2GroupNum = null;
    q2Occurrence = 0;
    qNum += 1;

    // Q.1 MCQs + (A)-(D) sub-parts
    if (rawType === 'mcq' || rawType === 'mcqs' || rawType === 'objective') {
      const nextSubParts = (sec.subParts || []).map((p, pIdx) => ({
        ...p,
        label: getFixed9thMcqSubpartLabel(p.type, pIdx) || p.label
      }));
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_9TH_ENGLISH_HEADINGS.Q1_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    // Q.3 Translation Paragraphs
    if (rawType === 'translate' || rawType === 'translation') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_9TH_ENGLISH_HEADINGS.Q3_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Q.4 Summary OR Paraphrase — NO main heading bar; "Q.4" inline before Summary,
    // and after (OR), "Paraphrase the following lines into simple English with reference to the context." before the Paraphrase lines
    if (rawType === 'summary' || rawType === 'paraphrase') {
      const nextSubParts = (sec.subParts || []).map((p) => {
        const pType = (p.type || '').trim().toLowerCase();
        if (pType.includes('paraphrase')) {
          return {
            ...p,
            label: FIXED_9TH_ENGLISH_HEADINGS.Q4_PARAPHRASE
          };
        }
        return {
          ...p,
          label: ''
        };
      });
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q.${qNum}`,
        alternativeFooterText: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    // Q.5 Words / Phrases / Idioms
    if (rawType === 'idioms' || rawType === 'idiom' || rawType.includes('idiom')) {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_9TH_ENGLISH_HEADINGS.Q5_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Q.6 Letter / Story / Dialogue — NO main heading; "Q6." (or dynamic "Q5." etc.) inline with the first part (Letter)
    if (rawType === 'letter' || rawType === 'story' || rawType === 'dialogue') {
      const nextSubParts = (sec.subParts || []).map((p) => ({
        ...p,
        label: ''
      }));
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q${qNum}.`,
        alternativeFooterText: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    // Q.7 Comprehension Passage
    if (rawType === 'passage' || rawType === 'comprehension') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_9TH_ENGLISH_HEADINGS.Q7_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Q.8 Sentences + (Alternative) line
    if (rawType === 'sentences' || rawType === 'sentence') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_9TH_ENGLISH_HEADINGS.Q8_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: FIXED_9TH_ENGLISH_HEADINGS.Q8_ALTERNATIVE
      };
    }

    // Q.9 Change the Voice
    if (rawType === 'voice' || rawType.includes('voice')) {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_9TH_ENGLISH_HEADINGS.Q9_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Any extra custom uploaded type for 9th English still gets sequential Q.N numbering
    const cleanedTitle = (sec.title || '').trim().replace(/^Q\.?\s*\d+\.?\s*/i, '');
    return {
      ...sec,
      title: cleanedTitle ? `Q.${qNum} ${cleanedTitle}` : `Q.${qNum} ${sec.type}`,
      fixedHeading: true
    };
  });
};

const build9thEnglishPunjabSections = (): PaperPatternSection[] => [
  {
    id: 'pb-eng-9-q1-mcq',
    type: 'MCQ',
    heading: 'OBJECTIVE PART',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q1_MAIN,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 19,
    attemptCount: 19,
    marksPerQuestion: 1,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-9-q1-verb',
        label: FIXED_9TH_ENGLISH_HEADINGS.Q1_VERB,
        marks: 1,
        type: 'Verb',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-9-q1-spelling',
        label: FIXED_9TH_ENGLISH_HEADINGS.Q1_SPELLING,
        marks: 1,
        type: 'Spelling',
        specificChapters: [],
        questionCount: 4,
        attemptCount: 4,
        isAlternative: false
      },
      {
        id: 'pb-eng-9-q1-meaning',
        label: FIXED_9TH_ENGLISH_HEADINGS.Q1_MEANING,
        marks: 1,
        type: 'Meaning',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-9-q1-grammar',
        label: FIXED_9TH_ENGLISH_HEADINGS.Q1_GRAMMAR,
        marks: 1,
        type: 'Grammar',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      }
    ]
  },
  {
    id: 'pb-eng-9-q2a-short',
    type: 'Short',
    heading: 'SECTION – I',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q2_A,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 5,
    attemptCount: 3,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-9-q2b-long',
    type: 'Long',
    heading: 'None',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q2_B,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 2,
    attemptCount: 1,
    marksPerQuestion: 4,
    specificChapters: []
  },
  {
    id: 'pb-eng-9-q3-translate',
    type: 'Translate',
    heading: 'None',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q3,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 3,
    attemptCount: 2,
    marksPerQuestion: 4,
    specificChapters: []
  },
  {
    id: 'pb-eng-9-q4-summary',
    type: 'Summary',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.4',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-9-q4-part-summary',
        label: '',
        marks: 5,
        type: 'Summary',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: 'pb-eng-9-q4-part-paraphrase',
        label: FIXED_9TH_ENGLISH_HEADINGS.Q4_PARAPHRASE,
        marks: 5,
        type: 'Paraphrase',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: 'pb-eng-9-q5-idioms',
    type: 'Idioms',
    heading: 'None',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q5,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 1,
    specificChapters: []
  },
  {
    id: 'pb-eng-9-q6-letter',
    type: 'Letter',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: FIXED_9TH_ENGLISH_HEADINGS.Q6_PREFIX,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 8,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-9-q6-part-letter',
        label: '',
        marks: 8,
        type: 'Letter',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: 'pb-eng-9-q6-part-story',
        label: '',
        marks: 8,
        type: 'Story',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: true
      },
      {
        id: 'pb-eng-9-q6-part-dialogue',
        label: '',
        marks: 8,
        type: 'Dialogue',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: 'pb-eng-9-q7-passage',
    type: 'Passage',
    heading: 'None',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q7,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 10,
    specificChapters: []
  },
  {
    id: 'pb-eng-9-q8-sentences',
    type: 'Sentences',
    heading: 'None',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q8,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    alternativeFooterText: FIXED_9TH_ENGLISH_HEADINGS.Q8_ALTERNATIVE,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 1,
    specificChapters: []
  },
  {
    id: 'pb-eng-9-q9-voice',
    type: 'Voice',
    heading: 'None',
    title: FIXED_9TH_ENGLISH_HEADINGS.Q9,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 5,
    attemptCount: 5,
    marksPerQuestion: 1,
    specificChapters: []
  }
];

const build10thEnglishPunjabSections = (): PaperPatternSection[] => [
  {
    id: 'pb-eng-10-q1-mcq',
    type: 'MCQ',
    heading: 'OBJECTIVE PART',
    title: FIXED_10TH_ENGLISH_HEADINGS.Q1_MAIN,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 19,
    attemptCount: 19,
    marksPerQuestion: 1,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-10-q1-verb',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q1_VERB,
        marks: 1,
        type: 'Verb',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-10-q1-spelling',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q1_SPELLING,
        marks: 1,
        type: 'Spelling',
        specificChapters: [],
        questionCount: 4,
        attemptCount: 4,
        isAlternative: false
      },
      {
        id: 'pb-eng-10-q1-meaning',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q1_MEANING,
        marks: 1,
        type: 'Meaning',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-10-q1-grammar',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q1_GRAMMAR,
        marks: 1,
        type: 'Grammar',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      }
    ]
  },
  {
    id: 'pb-eng-10-q2-short',
    type: 'Short',
    heading: 'SUBJECTIVE PART',
    title: `Q.2 ${FIXED_10TH_ENGLISH_HEADINGS.Q2_BODY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-10-q3-translate',
    type: 'Translation',
    heading: 'None',
    title: `Q.3 ${FIXED_10TH_ENGLISH_HEADINGS.Q3_BODY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 2,
    attemptCount: 1,
    marksPerQuestion: 8,
    specificChapters: []
  },
  {
    id: 'pb-eng-10-q4-summary',
    type: 'Summary',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.4',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-10-q4-part-summary',
        label: '',
        marks: 5,
        type: 'Summary',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: 'pb-eng-10-q4-part-paraphrase',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q4_PARAPHRASE,
        marks: 5,
        type: 'Paraphrase',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: 'pb-eng-10-q5-essay',
    type: 'Essay',
    heading: 'None',
    title: `Q.5 ${FIXED_10TH_ENGLISH_HEADINGS.Q5_ESSAY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: true,
    fixedHeading: true,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 15,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-10-q5-part-essay',
        label: '',
        marks: 15,
        type: 'Essay',
        specificChapters: [],
        questionCount: 3,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: 'pb-eng-10-q5-part-paragraph',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH,
        marks: 15,
        type: 'Paragraph',
        specificChapters: [],
        questionCount: 3,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: 'pb-eng-10-q6-narration',
    type: 'Narration',
    heading: 'None',
    title: `Q.6 ${FIXED_10TH_ENGLISH_HEADINGS.Q6_BODY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 1,
    specificChapters: []
  },
  {
    id: 'pb-eng-10-q7-pairs',
    type: 'Pair of Words',
    heading: 'None',
    title: `Q.7 ${FIXED_10TH_ENGLISH_HEADINGS.Q7_BODY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 1,
    specificChapters: []
  },
  {
    id: 'pb-eng-10-q8-translate',
    type: 'Translate',
    heading: 'None',
    title: `Q.8 ${FIXED_10TH_ENGLISH_HEADINGS.Q8_BODY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    alternativeFooterText: `Q.8 ${FIXED_10TH_ENGLISH_HEADINGS.Q8_ALTERNATIVE}`,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 8,
    specificChapters: []
  }
];

export const FIXED_11TH_ENGLISH_ALTERNATIVE = {
  Q8_HEADER: 'Alternate Question for Foreign / English Medium Candidates',
  Q8_BODY: 'Foreign and English Medium candidate can write an essay on the given topic instead of translation.',
  Q8_TOPIC: '“Village Life”'
} as const;

const numberToWordUpper = (n: number): string => {
  const words: Record<number, string> = {
    1: 'ONE',
    2: 'TWO',
    3: 'THREE',
    4: 'FOUR',
    5: 'FIVE',
    6: 'SIX',
    7: 'SEVEN',
    8: 'EIGHT',
    9: 'NINE',
    10: 'TEN',
    11: 'ELEVEN',
    12: 'TWELVE'
  };
  return words[n] || String(n);
};

const getFixed11thMcqSubpartBody = (type?: string, fallbackLabel?: string): string => {
  const t = (type || '').trim().toLowerCase();
  if (t.includes('mean') || t.includes('synonym')) {
    return 'Choose the right option of the underlined words (Book-I & Book-III).';
  }
  if (t.includes('verb')) {
    return 'Choose the correct form of verb and fill up the bubbles.';
  }
  if (t === 'mcq' || t === 'mcqs') {
    return 'Choose the right option for the following statements (Book-I & Book-III).';
  }
  return (fallbackLabel || '').trim().replace(/^(?:\([A-Z]\)|[A-Z][.)])\s*/i, '');
};

const getFixed12thMcqSubpartBody = (type?: string, fallbackLabel?: string): string => {
  const t = (type || '').trim().toLowerCase();
  if (t.includes('antonym')) {
    return 'Choose the right option of the underlined words (Antonym).';
  }
  if (t.includes('mean') || t.includes('synonym')) {
    return 'Choose the right option of the underlined words (Meaning).';
  }
  if (t.includes('prepos')) {
    return 'Choose the right option of the appropriate prepositions and fill up the bubbles.';
  }
  if (t.includes('grammar')) {
    return 'Choose the correct option according to grammar and fill up the bubbles.';
  }
  return (fallbackLabel || '').trim().replace(/^(?:\([A-Z]\)|[A-Z][.)])\s*/i, '');
};

/**
 * Applies permanent 11th Class English main headings, sub-part instructions, and Paper Preview adjustments
 * so both full-board and custom/saved 11th English papers render with:
 * - (A), (B), (C) prefixed on MCQs sub-part headings
 * - Dynamic sequential numbering (Q1..Q8 with Q7(a)/(b)/(c) grouping)
 * - Q.5 Letter / Application with no main heading, sequential Q.N inline on Letter, and clean sub-part labels
 * - Q.8 Translation alternate question block for Foreign / English Medium candidates
 */
export const apply11thEnglishPreviewAdjustments = (sections: PaperPatternSection[]): PaperPatternSection[] => {
  const q7GroupTypes = new Set(['paraphrase', 'punctuation', 'pair of words', 'pairs']);
  let currentQNum = 0;
  let q7GroupNum: number | null = null;
  let q7Occurrence = 0;
  const totalQ7Parts = (sections || []).filter(s => q7GroupTypes.has((s.type || '').trim().toLowerCase())).length;

  return (sections || []).map((sec) => {
    const rawType = (sec.type || '').trim().toLowerCase();
    const attempt = Math.max(1, Number(sec.attemptCount) || 1);

    if (q7GroupTypes.has(rawType)) {
      if (q7GroupNum === null) {
        currentQNum += 1;
        q7GroupNum = currentQNum;
      }
      const partLetter = String.fromCharCode(97 + q7Occurrence);
      q7Occurrence += 1;
      const prefix = totalQ7Parts >= 2 ? `Q${q7GroupNum}(${partLetter}).` : `Q${q7GroupNum}.`;

      if (rawType === 'paraphrase') {
        return {
          ...sec,
          title: `${prefix} Explain the following lines with reference to the context.`,
          titleUrdu: '',
          fixedHeading: true,
          hideMainHeading: false,
          firstPartPrefix: undefined
        };
      }
      if (rawType === 'punctuation') {
        return {
          ...sec,
          title: `${prefix} Punctuate the following extract from Book-I.`,
          titleUrdu: '',
          fixedHeading: true,
          hideMainHeading: false,
          firstPartPrefix: undefined
        };
      }
      return {
        ...sec,
        title: `${prefix} Use any ${numberToWordUpper(attempt)} (${attempt}) of the following pairs of words in your own sentences.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    q7GroupNum = null;
    q7Occurrence = 0;
    currentQNum += 1;
    const qNum = currentQNum;

    // Q.1 MCQs — ensure (A), (B), (C) prefixes & permanent instructions on sub-part headings
    if (isMcqSectionType(sec.type)) {
      let activeIdx = 0;
      const nextSubParts = Array.isArray(sec.subParts)
        ? sec.subParts.map((part) => {
            const hasQuestions = (part.questionCount ?? 1) > 0;
            const letter = String.fromCharCode(65 + (hasQuestions ? activeIdx++ : activeIdx));
            const body = getFixed11thMcqSubpartBody(part.type, part.label);
            return {
              ...part,
              label: body ? `(${letter}) ${body}` : `(${letter})`
            };
          })
        : sec.subParts;
      return {
        ...sec,
        title: `Q${qNum}. Choose the right option and fill up the bubbles.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        subParts: nextSubParts
      };
    }

    // Q.2 SHORT (Book-I Short Stories)
    if (rawType === 'short' || rawType === 'short questions' || rawType === 'sq') {
      return {
        ...sec,
        title: `Q${qNum}. Answer (in 3-5 lines) any ${numberToWordUpper(attempt)} (${attempt}) of the following questions from Book-I (Short Stories).`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.3 SHORT-Drama (Book-III One-Act Plays)
    if (rawType === 'short-drama' || rawType === 'short drama') {
      return {
        ...sec,
        title: `Q${qNum}. Answer (in 3-5 lines) any ${numberToWordUpper(attempt)} (${attempt}) of the following questions from Book-III (One-Act Plays).`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.4 SHORT-Poetry (Book-III Poems)
    if (rawType === 'short-poetry' || rawType === 'short poetry') {
      return {
        ...sec,
        title: `Q${qNum}. Answer (in 3-5 lines) any ${numberToWordUpper(attempt)} (${attempt}) of the following questions from Book-III (Poems).`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.5 Letter OR Application — hide main heading, put Q.N directly on the Letter question,
    // clear redundant sub-part labels so "OR" sits cleanly between Letter and Application data
    if (rawType === 'letter' || rawType === 'application') {
      const nextSubParts = sec.subParts
        ? sec.subParts.map((part) => ({
            ...part,
            label: ''
          }))
        : sec.subParts;
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q.${qNum}`,
        subParts: nextSubParts
      };
    }

    // Q.6 Story
    if (rawType === 'story') {
      return {
        ...sec,
        title: `Q${qNum}. Write a story on any ${numberToWordUpper(attempt)} (${attempt}) of the following morals.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.8 Translation — attach Alternate Question block for Foreign / English Medium Candidates
    if (rawType === 'translation' || rawType === 'translate') {
      return {
        ...sec,
        title: `Q${qNum}. Translate the following passage into Urdu (Book-I Short Stories).`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterHeader: FIXED_11TH_ENGLISH_ALTERNATIVE.Q8_HEADER,
        alternativeFooterPrefix: `Q.${qNum}`,
        alternativeFooterText: FIXED_11TH_ENGLISH_ALTERNATIVE.Q8_BODY,
        alternativeFooterTopic: FIXED_11TH_ENGLISH_ALTERNATIVE.Q8_TOPIC
      };
    }

    const cleanedTitle = (sec.title || '').trim().replace(/^Q\.?\s*\d+\.?\s*/i, '');
    return {
      ...sec,
      title: cleanedTitle ? `Q${qNum}. ${cleanedTitle}` : `Q${qNum}. ${sec.type}`,
      fixedHeading: true
    };
  });
};

export const FIXED_12TH_ENGLISH_ALTERNATIVE = {
  Q8_BODY: 'English Medium / Foreign candidates will write a paragraph (150-200 words) on',
  Q8_TOPIC: '“Artificial Intelligence.”'
} as const;

/**
 * Applies permanent 12th Class English main headings, sub-part instructions, and Paper Preview adjustments
 * so both full-board and custom/saved 12th English papers render with:
 * - (A), (B), (C), (D) prefixed on MCQs sub-part headings
 * - Dynamic sequential numbering (Q.1..Q.8)
 * - Critical Appreciation (Q.5) with no main heading and sequential Q.N inline with the question text
 * - Translate (Q.8) without OR and with the English Medium / Foreign candidates alternate footer
 */
export const apply12thEnglishPreviewAdjustments = (sections: PaperPatternSection[]): PaperPatternSection[] => {
  return (sections || []).map((sec, idx) => {
    const qNum = idx + 1;
    const rawType = (sec.type || '').trim().toLowerCase();
    const attempt = Math.max(1, Number(sec.attemptCount) || 1);

    // Q.1 MCQs — ensure (A), (B), (C), (D) prefixes & permanent instructions on sub-part headings
    if (isMcqSectionType(sec.type)) {
      let activeIdx = 0;
      const nextSubParts = Array.isArray(sec.subParts)
        ? sec.subParts.map((part) => {
            const hasQuestions = (part.questionCount ?? 1) > 0;
            const letter = String.fromCharCode(65 + (hasQuestions ? activeIdx++ : activeIdx));
            const body = getFixed12thMcqSubpartBody(part.type, part.label);
            return {
              ...part,
              label: body ? `(${letter}) ${body}` : `(${letter})`
            };
          })
        : sec.subParts;
      return {
        ...sec,
        title: `Q.${qNum} Choose the right option and fill up the bubbles.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        subParts: nextSubParts
      };
    }

    // Q.2 SHORT-prose
    if (rawType === 'short-prose' || rawType === 'short prose') {
      return {
        ...sec,
        title: `Q.${qNum} Write short answers (in 3-5 lines) to any ${numberToWordUpper(attempt)} (${attempt}) questions from Prose.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.3 SHORT-Drama
    if (rawType === 'short-drama' || rawType === 'short drama') {
      return {
        ...sec,
        title: `Q.${qNum} Write short answers (in 3-5 lines) to any ${numberToWordUpper(attempt)} (${attempt}) questions from Drama.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.4 SHORT-Novel
    if (rawType === 'short-novel' || rawType === 'short novel') {
      return {
        ...sec,
        title: `Q.${qNum} Write short answers (in 3-5 lines) to any ${numberToWordUpper(attempt)} (${attempt}) questions from the Novel.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.5 Critical Appreciation — hide main heading, place Q.N directly inline with question data
    if (rawType === 'critical appreciation' || rawType === 'critical-appreciation') {
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q.${qNum}`
      };
    }

    // Q.6 Essay
    if (rawType === 'essay') {
      return {
        ...sec,
        title: `Q.${qNum} Write an essay (300-400 words) on any ${numberToWordUpper(attempt)} (${attempt}) of the following topics.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.7 Idioms
    if (rawType === 'idioms' || rawType === 'idiom') {
      return {
        ...sec,
        title: `Q.${qNum} Use any ${numberToWordUpper(attempt)} (${attempt}) of the following idioms / phrasal verbs in sentences of your own.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.8 Translate — no OR sub-part; attach English Medium / Foreign candidates alternate heading below
    if (rawType === 'translate' || rawType === 'translation') {
      const nonAltSubParts = sec.subParts
        ? sec.subParts.filter(p => !p.isAlternative && (p.type || '').trim().toLowerCase() !== 'alternate')
        : undefined;
      return {
        ...sec,
        title: `Q.${qNum} Translate the following passage into English.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        subParts: nonAltSubParts && nonAltSubParts.length > 1 ? nonAltSubParts : undefined,
        alternativeFooterHeader: undefined,
        alternativeFooterPrefix: `Q.${qNum}`,
        alternativeFooterText: FIXED_12TH_ENGLISH_ALTERNATIVE.Q8_BODY,
        alternativeFooterTopic: FIXED_12TH_ENGLISH_ALTERNATIVE.Q8_TOPIC
      };
    }

    // Alternate standalone section (if ever added separately)
    if (rawType === 'alternate') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_12TH_ENGLISH_ALTERNATIVE.Q8_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    const cleanedTitle = (sec.title || '').trim().replace(/^Q\.?\s*\d+\.?\s*/i, '');
    return {
      ...sec,
      title: cleanedTitle ? `Q.${qNum} ${cleanedTitle}` : `Q.${qNum} ${sec.type}`,
      fixedHeading: true
    };
  });
};

const build11thEnglishPunjabSections = (): PaperPatternSection[] => [
  {
    id: 'pb-eng-11-q1-mcq',
    type: 'MCQs',
    heading: 'OBJECTIVE PART',
    title: 'Q1. Choose the right option and fill up the bubbles.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 20,
    attemptCount: 20,
    marksPerQuestion: 1,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-11-q1-meaning',
        label: '(A) Choose the right option of the underlined words (Book-I & Book-III).',
        marks: 1,
        type: 'Meaning',
        specificChapters: [],
        questionCount: 10,
        attemptCount: 10,
        isAlternative: false
      },
      {
        id: 'pb-eng-11-q1-mcq',
        label: '(B) Choose the right option for the following statements (Book-I & Book-III).',
        marks: 1,
        type: 'MCQ',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-11-q1-verb',
        label: '(C) Choose the correct form of verb and fill up the bubbles.',
        marks: 1,
        type: 'Verb',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      }
    ]
  },
  {
    id: 'pb-eng-11-q2-short-book1',
    type: 'SHORT',
    heading: 'SECTION – I',
    title: 'Q2. Answer (in 3-5 lines) any SEVEN (7) of the following questions from Book-I (Short Stories).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 10,
    attemptCount: 7,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q3-short-plays',
    type: 'SHORT-Drama',
    heading: 'None',
    title: 'Q3. Answer (in 3-5 lines) any FIVE (5) of the following questions from Book-III (One-Act Plays).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q4-short-poems',
    type: 'SHORT-Poetry',
    heading: 'None',
    title: 'Q4. Answer (in 3-5 lines) any THREE (3) of the following questions from Book-III (Poems).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 5,
    attemptCount: 3,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q5-letter-app',
    type: 'Letter',
    heading: 'SECTION – II',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    hideMainHeading: true,
    firstPartPrefix: 'Q.5',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 10,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-11-q5-part-letter',
        label: '',
        marks: 10,
        type: 'Letter',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: 'pb-eng-11-q5-part-application',
        label: '',
        marks: 10,
        type: 'Application',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: 'pb-eng-11-q6-story',
    type: 'Story',
    heading: 'None',
    title: 'Q6. Write a story on any ONE (1) of the following morals.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 2,
    attemptCount: 1,
    marksPerQuestion: 10,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q7a-stanza',
    type: 'Paraphrase',
    heading: 'None',
    title: 'Q7(a). Explain the following lines with reference to the context.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q7b-punctuation',
    type: 'Punctuation',
    heading: 'None',
    title: 'Q7(b). Punctuate the following extract from Book-I.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q7c-pairs',
    type: 'Pair of Words',
    heading: 'None',
    title: 'Q7(c). Use any FIVE (5) of the following pairs of words in your own sentences.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 7,
    attemptCount: 5,
    marksPerQuestion: 1,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q8-translate',
    type: 'Translation',
    heading: 'None',
    title: 'Q8. Translate the following passage into Urdu (Book-I Short Stories).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    alternativeFooterHeader: FIXED_11TH_ENGLISH_ALTERNATIVE.Q8_HEADER,
    alternativeFooterPrefix: 'Q.8',
    alternativeFooterText: FIXED_11TH_ENGLISH_ALTERNATIVE.Q8_BODY,
    alternativeFooterTopic: FIXED_11TH_ENGLISH_ALTERNATIVE.Q8_TOPIC,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 15,
    specificChapters: []
  }
];

const build12thEnglishPunjabSections = (): PaperPatternSection[] => [
  {
    id: 'pb-eng-12-q1-mcq',
    type: 'MCQs',
    heading: 'OBJECTIVE PART',
    title: 'Q.1 Choose the right option and fill up the bubbles.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 20,
    attemptCount: 20,
    marksPerQuestion: 1,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-12-q1-meaning',
        label: '(A) Choose the right option of the underlined words (Meaning).',
        marks: 1,
        type: 'Meaning',
        specificChapters: [],
        questionCount: 7,
        attemptCount: 7,
        isAlternative: false
      },
      {
        id: 'pb-eng-12-q1-antonym',
        label: '(B) Choose the right option of the underlined words (Antonym).',
        marks: 1,
        type: 'Antonym',
        specificChapters: [],
        questionCount: 3,
        attemptCount: 3,
        isAlternative: false
      },
      {
        id: 'pb-eng-12-q1-preposition',
        label: '(C) Choose the right option of the appropriate prepositions and fill up the bubbles.',
        marks: 1,
        type: 'Preposition',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-12-q1-grammar',
        label: '(D) Choose the correct option according to grammar and fill up the bubbles.',
        marks: 1,
        type: 'Grammar',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      }
    ]
  },
  {
    id: 'pb-eng-12-q2-short-prose',
    type: 'SHORT-prose',
    heading: 'SECTION – I',
    title: 'Q.2 Write short answers (in 3-5 lines) to any FIVE (5) questions from Prose.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q3-short-drama',
    type: 'SHORT-Drama',
    heading: 'None',
    title: 'Q.3 Write short answers (in 3-5 lines) to any FIVE (5) questions from Drama.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q4-short-novel',
    type: 'SHORT-Novel',
    heading: 'None',
    title: 'Q.4 Write short answers (in 3-5 lines) to any FIVE (5) questions from the Novel.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q5-critical-appreciation',
    type: 'Critical Appreciation',
    heading: 'SECTION – II',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    hideMainHeading: true,
    firstPartPrefix: 'Q.5',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q6-essay',
    type: 'Essay',
    heading: 'None',
    title: 'Q.6 Write an essay (300-400 words) on any ONE (1) of the following topics.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 4,
    attemptCount: 1,
    marksPerQuestion: 15,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q7-idioms',
    type: 'Idioms',
    heading: 'None',
    title: 'Q.7 Use any FIVE (5) of the following idioms / phrasal verbs in sentences of your own.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q8-translate',
    type: 'Translate',
    heading: 'None',
    title: 'Q.8 Translate the following passage into English.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    alternativeFooterPrefix: 'Q.8',
    alternativeFooterText: FIXED_12TH_ENGLISH_ALTERNATIVE.Q8_BODY,
    alternativeFooterTopic: FIXED_12TH_ENGLISH_ALTERNATIVE.Q8_TOPIC,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 15,
    specificChapters: []
  }
];

/**
 * Returns the complete official Punjab Board (BISE Punjab) Full Paper Pattern
 * for 9th, 10th, 11th, or 12th Class English.
 */
export const getPunjabEnglishFullBoardPattern = (
  classLevel: string,
  subject: string = 'English'
): PaperPattern | null => {
  if (!isPunjabEnglishBoardClass(classLevel, subject)) return null;
  const grade = getEnglishBoardGrade(classLevel);
  if (!grade) return null;

  if (grade === '9th') {
    const sections = build9thEnglishPunjabSections();
    return {
      id: 'punjab-board-english-9th-full',
      name: '9th English Punjab Full Board Pattern',
      description: 'Official Punjab Board (BISE) 9th Class English Full Paper Pattern (75 Marks).',
      totalMarks: 75,
      timeAllowed: '2:30 Hours',
      classLevel: classLevel || '9th Class',
      subject: subject || 'English',
      sections
    };
  }

  if (grade === '10th') {
    const sections = build10thEnglishPunjabSections();
    return {
      id: 'punjab-board-english-10th-full',
      name: '10th English Punjab Full Board Pattern',
      description: 'Official Punjab Board (BISE) 10th Class English Full Paper Pattern (75 Marks).',
      totalMarks: 75,
      timeAllowed: '2:30 Hours',
      classLevel: classLevel || '10th Class',
      subject: subject || 'English',
      sections
    };
  }

  if (grade === '11th') {
    const sections = build11thEnglishPunjabSections();
    return {
      id: 'punjab-board-english-11th-full',
      name: '11th English Punjab Full Board Pattern',
      description: 'Official Punjab Board (BISE) 11th Class English Full Paper Pattern (100 Marks).',
      totalMarks: 100,
      timeAllowed: '3:00 Hours',
      classLevel: classLevel || '11th Class',
      subject: subject || 'English',
      sections
    };
  }

  const sections = build12thEnglishPunjabSections();
  return {
    id: 'punjab-board-english-12th-full',
    name: '12th English Punjab Full Board Pattern',
    description: 'Official Punjab Board (BISE) 12th Class English Full Paper Pattern (100 Marks).',
    totalMarks: 100,
    timeAllowed: '3:00 Hours',
    classLevel: classLevel || '12th Class',
    subject: subject || 'English',
    sections
  };
};

const build4thTo8thEnglishSections = (grade: ElementaryEnglishGrade): PaperPatternSection[] => [
  {
    id: `pb-eng-${grade}-q1-mcq`,
    type: 'MCQ',
    heading: 'OBJECTIVE PART',
    title: `Q.1 ${FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q1_BODY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 10,
    attemptCount: 10,
    marksPerQuestion: 1,
    specificChapters: []
  },
  {
    id: `pb-eng-${grade}-q2-short`,
    type: 'Short',
    heading: 'SUBJECTIVE PART',
    title: 'Q.2 Answer any FIVE of the following questions.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 8,
    attemptCount: 5,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: `pb-eng-${grade}-q3-translation`,
    type: 'Translation',
    heading: 'None',
    title: 'Q.3 Translate any ONE of the following paragraphs into Urdu.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 2,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: `pb-eng-${grade}-q4-summary`,
    type: 'Summary',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.4',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: [],
    subParts: [
      {
        id: `pb-eng-${grade}-q4-part-summary`,
        label: '',
        marks: 5,
        type: 'Summary',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: `pb-eng-${grade}-q4-part-paraphrase`,
        label: FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q4_PARAPHRASE,
        marks: 5,
        type: 'Paraphrase',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: `pb-eng-${grade}-q5-letter`,
    type: 'Letter',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.5',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: `pb-eng-${grade}-q6-application`,
    type: 'Application',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.6',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: `pb-eng-${grade}-q7-story`,
    type: 'Story',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.7',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  },
  {
    id: `pb-eng-${grade}-q8-essay`,
    type: 'Essay',
    heading: 'None',
    title: `Q.8 ${FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q8_ESSAY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: true,
    fixedHeading: true,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 10,
    specificChapters: [],
    subParts: [
      {
        id: `pb-eng-${grade}-q8-part-essay`,
        label: '',
        marks: 10,
        type: 'Essay',
        specificChapters: [],
        questionCount: 3,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: `pb-eng-${grade}-q8-part-paragraph`,
        label: FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q8_PARAGRAPH,
        marks: 10,
        type: 'Paragraph',
        specificChapters: [],
        questionCount: 3,
        attemptCount: 1,
        isAlternative: true
      }
    ]
  },
  {
    id: `pb-eng-${grade}-q9-dialogue`,
    type: 'Dialogue',
    heading: 'None',
    title: '',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: true,
    firstPartPrefix: 'Q.9',
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: []
  }
];

/**
 * Applies dynamic sequential numbering and clean headings for 4th, 5th, 6th, 7th, and 8th Class English:
 * - Q.1 MCQ (10/10)
 * - Q.2 Short (5/8)
 * - Q.3 Translation (1/2)
 * - Q.4 Summary OR Paraphrase (like 9th Class English — Q.N inline on Summary, Paraphrase heading after OR)
 * - Q.5 Letter, Q.6 Application, Q.7 Story (no main heading, Q.N inline with the data question)
 * - Q.8 Essay OR Paragraph (main heading for Essay, Paragraph heading after OR)
 * - Q.9 Dialogue (no main heading, Q.N inline with the data question)
 */
export const apply4thTo8thEnglishAdjustments = (sections: PaperPatternSection[]): PaperPatternSection[] => {
  return (sections || []).map((sec, idx) => {
    const qNum = idx + 1;
    const rawType = (sec.type || '').trim().toLowerCase();
    const attempt = Math.max(1, Number(sec.attemptCount) || 1);

    // Q.1 MCQ
    if (isMcqSectionType(sec.type)) {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q1_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.2 Short
    if (rawType === 'short' || rawType === 'short questions' || rawType === 'sq') {
      return {
        ...sec,
        title: `Q.${qNum} Answer any ${numberToWordUpper(attempt)} of the following questions.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined
      };
    }

    // Q.3 Translation
    if (rawType === 'translation' || rawType === 'translate') {
      return {
        ...sec,
        title: `Q.${qNum} Translate any ${numberToWordUpper(attempt)} of the following paragraphs into Urdu.`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        firstPartPrefix: undefined,
        alternativeFooterText: undefined
      };
    }

    // Q.4 Summary OR Paraphrase (exact same pattern as 9th Class English)
    if (rawType === 'summary' || rawType === 'paraphrase') {
      if (rawType === 'paraphrase' && (!sec.subParts || sec.subParts.length === 0)) {
        return {
          ...sec,
          title: `Q.${qNum} ${FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q4_PARAPHRASE}`,
          titleUrdu: '',
          fixedHeading: true,
          hideMainHeading: false,
          firstPartPrefix: undefined,
          alternativeFooterText: undefined
        };
      }
      const nextSubParts = (sec.subParts || []).map((p) => {
        const pType = (p.type || '').trim().toLowerCase();
        if (pType.includes('paraphrase')) {
          return {
            ...p,
            label: FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q4_PARAPHRASE
          };
        }
        return {
          ...p,
          label: ''
        };
      });
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q.${qNum}`,
        alternativeFooterText: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    // Q.5 Letter, Q.6 Application, Q.7 Story, Q.9 Dialogue — NO main heading, just Q.N inline with data question
    if (
      rawType === 'letter' ||
      rawType === 'application' ||
      rawType === 'story' ||
      rawType === 'dialogue'
    ) {
      return {
        ...sec,
        title: '',
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: true,
        firstPartPrefix: `Q.${qNum}`,
        alternativeFooterText: undefined
      };
    }

    // Q.8 Essay OR Paragraph (like 10th Class English Q.5)
    if (rawType === 'essay' || rawType === 'paragraph') {
      const hasSubParts = Boolean(sec.subParts && sec.subParts.length > 0);
      if (rawType === 'paragraph' && !hasSubParts) {
        return {
          ...sec,
          title: `Q.${qNum} ${FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q8_PARAGRAPH}`,
          titleUrdu: '',
          fixedHeading: true,
          hideMainHeading: false,
          firstPartPrefix: undefined
        };
      }
      const nextSubParts = (sec.subParts || []).map((p, pIdx) => {
        const pType = (p.type || '').trim().toLowerCase();
        if (pType.includes('paragraph')) {
          return {
            ...p,
            label: pIdx === 0 && !p.isAlternative ? '' : FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q8_PARAGRAPH
          };
        }
        return {
          ...p,
          label: ''
        };
      });
      const firstSubType = (sec.subParts?.[0]?.type || '').trim().toLowerCase();
      const mainBody =
        firstSubType.includes('paragraph')
          ? FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q8_PARAGRAPH
          : FIXED_4TH_TO_8TH_ENGLISH_HEADINGS.Q8_ESSAY;
      return {
        ...sec,
        title: `Q.${qNum} ${mainBody}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        hideSubPartMarks: hasSubParts ? true : sec.hideSubPartMarks,
        firstPartPrefix: undefined,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    const cleanedTitle = (sec.title || '').trim().replace(/^Q\.?\s*\d+\.?\s*/i, '');
    return {
      ...sec,
      title: cleanedTitle ? `Q.${qNum} ${cleanedTitle}` : `Q.${qNum} ${sec.type}`,
      fixedHeading: true
    };
  });
};

/**
 * Returns the complete default Paper Pattern for 4th, 5th, 6th, 7th, or 8th Class English (60 Marks).
 */
export const get4thTo8thEnglishDefaultPattern = (
  classLevel: string,
  subject: string = 'English'
): PaperPattern | null => {
  if (!is4thTo8thEnglishClass(classLevel, subject)) return null;
  const grade = getElementaryEnglishGrade(classLevel);
  if (!grade) return null;

  const sections = build4thTo8thEnglishSections(grade);
  return {
    id: `punjab-board-english-${grade}-full`,
    name: `${grade} English Full Paper Pattern`,
    description: `${grade} Class English Complete Paper Pattern (60 Marks).`,
    totalMarks: 60,
    timeAllowed: '2:00 Hours',
    classLevel: classLevel || `${grade} Class`,
    subject: subject || 'English',
    sections
  };
};

/**
 * Resolves the default Full Board Pattern for any class & subject:
 * - For English 4th, 5th, 6th, 7th, 8th: guarantees the built-in Q.1–Q.9 English pattern.
 * - For English 9th, 10th, 11th, 12th: prefers a complete saved Full Board Pattern from DB
 *   (75+ marks for 9th/10th, 90+ marks for 11th/12th, with >= 5 sections) if available;
 *   otherwise guarantees the built-in official Punjab Full Board Paper Pattern.
 * - For all other subjects/classes: delegates to pickFullBoardPattern(availablePatterns).
 */
export const resolveDefaultBoardPattern = (
  availablePatterns: PaperPattern[],
  classLevel: string,
  subject: string
): PaperPattern | null => {
  const dbFullBoard = pickFullBoardPattern(availablePatterns);

  if (is4thTo8thEnglishClass(classLevel, subject)) {
    return get4thTo8thEnglishDefaultPattern(classLevel, subject) || dbFullBoard;
  }

  if (isPunjabEnglishBoardClass(classLevel, subject)) {
    const grade = getEnglishBoardGrade(classLevel);
    // For 9th, 11th, and 12th Class English, always use the official built-in Punjab Board pattern
    // so canonical types (e.g., 11th/12th MCQs sub-parts, SHORT-prose/Drama/Novel, etc.) and headings are guaranteed.
    if (grade === '9th' || grade === '11th' || grade === '12th') {
      return getPunjabEnglishFullBoardPattern(classLevel, subject) || dbFullBoard;
    }

    const minExpectedMarks = 70;

    if (dbFullBoard && Array.isArray(dbFullBoard.sections) && dbFullBoard.sections.length >= 5) {
      const dbMarks =
        Number(dbFullBoard.totalMarks) ||
        dbFullBoard.sections.reduce((acc, s) => acc + (s.attemptCount || 0) * (s.marksPerQuestion || 0), 0);
      if (dbMarks >= minExpectedMarks) {
        return dbFullBoard;
      }
    }

    return getPunjabEnglishFullBoardPattern(classLevel, subject) || dbFullBoard;
  }

  return dbFullBoard;
};

