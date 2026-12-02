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
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    if (rawType === 'short' || rawType === 'short questions' || rawType === 'sq') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q2_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false
      };
    }

    if (rawType === 'translate' || rawType === 'translation') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q3_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false
      };
    }

    if (rawType === 'summary') {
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
          label: FIXED_10TH_ENGLISH_HEADINGS.Q4_SUMMARY
        };
      });
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q4_SUMMARY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    if (rawType === 'essay' || rawType === 'paragraph') {
      const nextSubParts = (sec.subParts || []).map((p) => {
        const pType = (p.type || '').trim().toLowerCase();
        if (pType.includes('paragraph')) {
          return {
            ...p,
            label: FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH
          };
        }
        return {
          ...p,
          label: FIXED_10TH_ENGLISH_HEADINGS.Q5_ESSAY
        };
      });
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q5_ESSAY} (OR) ${FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        subParts: sec.subParts ? nextSubParts : sec.subParts
      };
    }

    if (rawType === 'narration' || rawType === 'voice') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q6_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false
      };
    }

    if (rawType === 'pair of words' || rawType === 'idioms' || rawType === 'pairs') {
      return {
        ...sec,
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q7_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false
      };
    }

    if (rawType === 'translate' || rawType === 'translation' || rawType === 'urdutranslation' || rawType === 'translate passage to english' || rawType === 'sentences') {
      return {
        ...sec,
        type: 'Translate',
        title: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q8_BODY}`,
        titleUrdu: '',
        fixedHeading: true,
        hideMainHeading: false,
        alternativeFooterText: `Q.${qNum} ${FIXED_10TH_ENGLISH_HEADINGS.Q8_ALTERNATIVE}`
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
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 8,
    specificChapters: []
  },
  {
    id: 'pb-eng-10-q4-summary',
    type: 'Summary',
    heading: 'None',
    title: `Q.4 ${FIXED_10TH_ENGLISH_HEADINGS.Q4_SUMMARY}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    hideMainHeading: false,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 5,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-10-q4-part-summary',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q4_SUMMARY,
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
    title: `Q.5 ${FIXED_10TH_ENGLISH_HEADINGS.Q5_ESSAY} (OR) ${FIXED_10TH_ENGLISH_HEADINGS.Q5_PARAGRAPH}`,
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    fixedHeading: true,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 15,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-10-q5-part-essay',
        label: FIXED_10TH_ENGLISH_HEADINGS.Q5_ESSAY,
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

const build11thEnglishPunjabSections = (): PaperPatternSection[] => [
  {
    id: 'pb-eng-11-q1-mcq',
    type: 'MCQ',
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
        label: 'Choose the right option of the underlined words (Book-I & Book-III).',
        marks: 1,
        type: 'Meaning',
        specificChapters: [],
        questionCount: 10,
        attemptCount: 10,
        isAlternative: false
      },
      {
        id: 'pb-eng-11-q1-grammar',
        label: 'Choose the right option for the following statements (Book-I & Book-III).',
        marks: 1,
        type: 'Grammar',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-11-q1-verb',
        label: 'Choose the correct form of verb and fill up the bubbles.',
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
    type: 'Short',
    heading: 'SECTION – I',
    title: 'Q2. Answer (in 3-5 lines) any SIX (6) of the following questions from Book-I (Short Stories).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 9,
    attemptCount: 6,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q3-short-plays',
    type: 'Short',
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
    type: 'Short',
    heading: 'None',
    title: 'Q4. Answer (in 3-5 lines) any FOUR (4) of the following questions from Book-III (Poems).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 6,
    attemptCount: 4,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-11-q5-letter-app',
    type: 'Letter',
    heading: 'SECTION – II',
    title: 'Q5. Write a Letter OR an Application.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 10,
    specificChapters: [],
    subParts: [
      {
        id: 'pb-eng-11-q5-part-letter',
        label: 'Write a Letter to...',
        marks: 10,
        type: 'Letter',
        specificChapters: [],
        questionCount: 1,
        attemptCount: 1,
        isAlternative: false
      },
      {
        id: 'pb-eng-11-q5-part-application',
        label: 'Write an Application to the Principal...',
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
    type: 'Pair of words',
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
    type: 'Translate',
    heading: 'None',
    title: 'Q8. Translate the following passage into Urdu (Book-I Short Stories).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 1,
    attemptCount: 1,
    marksPerQuestion: 15,
    specificChapters: []
  }
];

const build12thEnglishPunjabSections = (): PaperPatternSection[] => [
  {
    id: 'pb-eng-12-q1-mcq',
    type: 'MCQ',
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
        id: 'pb-eng-12-q1-meaning',
        label: 'Choose the right option of the underlined words (Book-II & Mr. Chips).',
        marks: 1,
        type: 'Meaning',
        specificChapters: [],
        questionCount: 10,
        attemptCount: 10,
        isAlternative: false
      },
      {
        id: 'pb-eng-12-q1-prepositions',
        label: 'Choose the right option of the appropriate prepositions and fill up the bubbles.',
        marks: 1,
        type: 'Grammar',
        specificChapters: [],
        questionCount: 5,
        attemptCount: 5,
        isAlternative: false
      },
      {
        id: 'pb-eng-12-q1-correction',
        label: 'Choose the correct sentence and fill up the bubbles.',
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
    type: 'Short',
    heading: 'SECTION – I',
    title: 'Q2. Write short answers (in 3-5 lines) to any SIX (6) questions from Book-II (Modern Prose, Part-I).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 9,
    attemptCount: 6,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q3-short-heroes',
    type: 'Short',
    heading: 'None',
    title: 'Q3. Write short answers (in 3-5 lines) to any SIX (6) questions from Book-II (Heroes, Part-II).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 8,
    attemptCount: 6,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q4-short-chips',
    type: 'Short',
    heading: 'None',
    title: 'Q4. Write short answers (in 3-5 lines) to any EIGHT (8) questions from the Novel (Goodbye, Mr. Chips).',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
    questionCount: 12,
    attemptCount: 8,
    marksPerQuestion: 2,
    specificChapters: []
  },
  {
    id: 'pb-eng-12-q5-essay',
    type: 'Essay',
    heading: 'SECTION – II',
    title: 'Q5. Write an essay (300-400 words) on any ONE (1) of the following topics.',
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
    id: 'pb-eng-12-q6-idioms',
    type: 'Idioms',
    heading: 'None',
    title: 'Q6. Use any FIVE (5) of the following idioms / phrasal verbs in sentences of your own.',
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
    id: 'pb-eng-12-q7-translate-eng',
    type: 'Translate passage to English',
    heading: 'None',
    title: 'Q7. Translate the following passage into English.',
    titleUrdu: '',
    titleFontSize: 10,
    hideSectionMarks: false,
    hideSubPartMarks: false,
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

/**
 * Resolves the default Full Board Pattern for any class & subject:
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

  if (isPunjabEnglishBoardClass(classLevel, subject)) {
    const grade = getEnglishBoardGrade(classLevel);
    // For 9th Class English, always use the permanent official 9th English Full Board Pattern
    // so the fixed Q.1–Q.9 main question headings (including Q.2 (a) & Q.2 (b), Q.6, Q.8 Alternative) are guaranteed.
    if (grade === '9th') {
      return getPunjabEnglishFullBoardPattern(classLevel, subject) || dbFullBoard;
    }

    const minExpectedMarks = grade === '11th' || grade === '12th' ? 90 : 70;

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
