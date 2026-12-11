import React, { useState, useEffect, useMemo, useRef } from 'react';
import { User, PaperPattern, PaperPatternSection, PaperPatternSectionPart, Chapter, Question } from '../types';
import { 
  PREDEFINED_TYPES, 
  ENGLISH_SPECIFIC_TYPES, 
  ENGLISH_MCQ_SUBTYPES, 
  ENGLISH_SUBTYPE_INSTRUCTIONS, 
  SECTION_HEADINGS, 
  TYPE_TITLE_MAPPING,
  getAutoSectionHeading,
  isUrdu, 
  getAutoTitle, 
  getAutoUrduTitle, 
  generateId, 
  ChapterSelector,
  getSectionSortRank,
  sortSectionsByStandardSequence,
  getSectionBoxBorderStyles
} from './PaperPatterns';
import { Button } from './Button';
import { TimeDurationPicker } from './TimeDurationPicker';
import { savePattern } from '../services/patternService';
import {
  getStrictSubjectTypes,
  getCachedStrictSubjectTypesSync,
  getStrictSubjectDefaultTypes,
  extractCleanChapterTypes,
  isTypeValidForSubject,
  registerQuestionTypes,
  deduplicateTypes,
  canonicalizeTypeForDisplay,
  matchesQuestionType,
  renumberSectionTitlesInPlace,
  sortSectionsByBoardSequence
} from '../services/questionTypeService';
import {
  isPunjabEnglishBoardClass,
  is9thEnglishClass,
  is10thEnglishClass,
  is11thEnglishClass,
  is12thEnglishClass,
  is4thTo8thEnglishClass,
  isMcqSectionType,
  ENGLISH_10TH_ALLOWED_TYPES,
  ENGLISH_11TH_ALLOWED_TYPES,
  ENGLISH_11TH_MCQ_SUBTYPES,
  ENGLISH_12TH_ALLOWED_TYPES,
  ENGLISH_12TH_MCQ_SUBTYPES,
  ENGLISH_4TH_TO_8TH_ALLOWED_TYPES,
  getPunjabEnglishFullBoardPattern,
  get4thTo8thEnglishDefaultPattern,
  applyFixed9thEnglishHeadings,
  applyFixed10thEnglishHeadings,
  apply11thEnglishPreviewAdjustments,
  apply12thEnglishPreviewAdjustments,
  apply4thTo8thEnglishAdjustments,
  getSequentialQuestionLabels
} from '../services/punjabEnglishBoardPatterns';
import { 
  X, Plus, Trash2, Clock, Layers, BookOpen, 
  Eye, EyeOff, Hash, ListTree, Sparkles, AlertTriangle, 
  Sliders, ChevronRight, Check, BookmarkCheck, Edit, RotateCcw
} from 'lucide-react';

interface CustomPatternModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyPattern: (pattern: PaperPattern, draftSections?: PaperPatternSection[]) => void;
  classLevel: string;
  subject: string;
  availableChapters: Chapter[];
  user?: User;
  initialPattern?: PaperPattern | null;
  boardPattern?: PaperPattern | null;
  subjectPatterns?: PaperPattern[];
  scopedQuestionPool?: Question[];
  isLoadingQuestionPool?: boolean;
}

export const CustomPatternModal: React.FC<CustomPatternModalProps> = ({
  isOpen,
  onClose,
  onApplyPattern,
  classLevel,
  subject,
  availableChapters,
  user,
  initialPattern,
  boardPattern = null,
  subjectPatterns = [],
  scopedQuestionPool = [],
  isLoadingQuestionPool = false
}) => {
  const isEnglishSubject = (subject || '').trim().toLowerCase().includes('english');
  const isPunjabEnglishDefault = isPunjabEnglishBoardClass(classLevel, subject);
  const is9thEnglish = is9thEnglishClass(classLevel, subject);
  const is10thEnglish = is10thEnglishClass(classLevel, subject);
  const is11thEnglish = is11thEnglishClass(classLevel, subject);
  const is12thEnglish = is12thEnglishClass(classLevel, subject);
  const is4thTo8thEnglish = is4thTo8thEnglishClass(classLevel, subject);
  const isFixedEnglish = is9thEnglish || is10thEnglish || is11thEnglish || is12thEnglish || is4thTo8thEnglish;
  const finalizeSectionsForSubject = (list: PaperPatternSection[]): PaperPatternSection[] =>
    is9thEnglish
      ? applyFixed9thEnglishHeadings(list)
      : is10thEnglish
      ? applyFixed10thEnglishHeadings(list)
      : is11thEnglish
      ? apply11thEnglishPreviewAdjustments(list)
      : is12thEnglish
      ? apply12thEnglishPreviewAdjustments(list)
      : is4thTo8thEnglish
      ? apply4thTo8thEnglishAdjustments(list)
      : list;
  const effectiveBoardPattern = useMemo(() => {
    if (is4thTo8thEnglish) {
      return get4thTo8thEnglishDefaultPattern(classLevel, subject) || boardPattern;
    }
    if (is9thEnglish || is10thEnglish || is11thEnglish || is12thEnglish) {
      return getPunjabEnglishFullBoardPattern(classLevel, subject) || boardPattern;
    }
    if (boardPattern && boardPattern.sections && boardPattern.sections.length > 0) {
      return boardPattern;
    }
    if (isPunjabEnglishDefault) {
      return getPunjabEnglishFullBoardPattern(classLevel, subject);
    }
    return boardPattern;
  }, [boardPattern, isPunjabEnglishDefault, is9thEnglish, is10thEnglish, is11thEnglish, is12thEnglish, is4thTo8thEnglish, classLevel, subject]);

  const [patternName, setPatternName] = useState(
    initialPattern?.name || effectiveBoardPattern?.name || `${subject || 'Class'} Custom Test Pattern`
  );
  const [timeAllowed, setTimeAllowed] = useState(
    initialPattern?.timeAllowed || effectiveBoardPattern?.timeAllowed || '2:00 Hours'
  );
  const [sections, setSections] = useState<PaperPatternSection[]>([]);
  const [customTitleModes, setCustomTitleModes] = useState<Record<string, boolean>>({});
  const [expandedSectionParts, setExpandedSectionParts] = useState<Record<string, boolean>>({});
  const [openChapterDropdownId, setOpenChapterDropdownId] = useState<string | null>(null);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [strictSubjectStoredTypes, setStrictSubjectStoredTypes] = useState<string[]>(() =>
    getCachedStrictSubjectTypesSync(subject)
  );
  const userHasEditedRef = useRef(false);
  const initializedForOpenRef = useRef(false);

  // Reset edit & init guards when modal closes
  useEffect(() => {
    if (!isOpen) {
      userHasEditedRef.current = false;
      initializedForOpenRef.current = false;
    }
  }, [isOpen]);

  // Sync strictly subject-scoped stored question types (force-refreshed from Firestore so newly uploaded types appear immediately)
  useEffect(() => {
    if (!isOpen) return;
    const poolTypes = deduplicateTypes(scopedQuestionPool.map(q => q.type || ''));

    setStrictSubjectStoredTypes(getCachedStrictSubjectTypesSync(subject));

    let cancelled = false;
    const syncTypes = async () => {
      try {
        const subjectOnlyTypes = await getStrictSubjectTypes(subject, true);
        if (!cancelled) setStrictSubjectStoredTypes(subjectOnlyTypes);
      } catch (_) {}

      if (poolTypes.length > 0 && subject) {
        try {
          const added = await registerQuestionTypes(subject, poolTypes);
          if (!cancelled && added.length > 0) {
            const refreshed = await getStrictSubjectTypes(subject, false);
            if (!cancelled) setStrictSubjectStoredTypes(refreshed);
          }
        } catch (_) {}
      }
    };

    syncTypes();

    return () => {
      cancelled = true;
    };
  }, [isOpen, subject, scopedQuestionPool]);

  // Helper: order any list of types strictly according to the subject's Full Board Pattern sequence
  const sortTypesByBoardOrder = useMemo(() => {
    return (typesList: string[]): string[] => {
      const unique = deduplicateTypes(typesList);
      const boardSecs = effectiveBoardPattern?.sections || [];
      return [...unique].sort((a, b) => {
        const idxA = boardSecs.findIndex(bs => matchesQuestionType(a, bs.type, isEnglishSubject, is10thEnglish, is11thEnglish));
        const idxB = boardSecs.findIndex(bs => matchesQuestionType(b, bs.type, isEnglishSubject, is10thEnglish, is11thEnglish));
        const inBoardA = idxA !== -1;
        const inBoardB = idxB !== -1;
        if (inBoardA && inBoardB) return idxA - idxB;
        if (inBoardA) return -1;
        if (inBoardB) return 1;
        return getSectionSortRank(a) - getSectionSortRank(b);
      });
    };
  }, [effectiveBoardPattern, isEnglishSubject, is10thEnglish, is11thEnglish]);

  // STRICTLY the question types belonging ONLY to the selected subject:
  // Combines only this subject's own pool questions, this subject's patterns, this subject's chapters,
  // and this subject's isolated DB entries — NEVER leaking globalTypes or other subjects' types!
  const topicAvailableTypes = useMemo(() => {
    if (is12thEnglish) {
      return [...ENGLISH_12TH_ALLOWED_TYPES];
    }
    if (is11thEnglish) {
      return [...ENGLISH_11TH_ALLOWED_TYPES];
    }
    if (is10thEnglish) {
      return [...ENGLISH_10TH_ALLOWED_TYPES];
    }
    if (is4thTo8thEnglish) {
      return [...ENGLISH_4TH_TO_8TH_ALLOWED_TYPES];
    }
    const normalizedSubject = (subject || '').trim().toLowerCase();
    const boardSecs = effectiveBoardPattern?.sections || [];

    const cleanAndMapToBoardLabels = (rawList: string[]): string[] => {
      const canonicalized = rawList
        .map(t => canonicalizeTypeForDisplay(t || '', isEnglishSubject))
        .filter(Boolean);

      const hasEnglishMcqSubtype =
        isEnglishSubject &&
        canonicalized.some(t =>
          ENGLISH_MCQ_SUBTYPES.some(sub => sub.toLowerCase() === t.toLowerCase())
        );

      const filtered = canonicalized.filter(t => {
        if (isEnglishSubject && ENGLISH_MCQ_SUBTYPES.some(sub => sub.toLowerCase() === t.toLowerCase())) {
          return false;
        }
        return true;
      });

      if (hasEnglishMcqSubtype) {
        filtered.unshift('MCQ');
      }

      // Map aliases (e.g. SHORT -> Short, MCQs -> MCQ) cleanly onto board labels without duplicates
      const result: string[] = [];
      for (const raw of filtered) {
        const boardMatch = boardSecs.find(bs => matchesQuestionType(raw, bs.type, isEnglishSubject, is10thEnglish));
        const candidate = boardMatch ? boardMatch.type : raw;
        if (!result.some(existing => matchesQuestionType(existing, candidate, isEnglishSubject, is10thEnglish))) {
          result.push(candidate);
        }
      }
      return result;
    };

    const extractPatternTypes = (patternList: PaperPattern[]): string[] =>
      patternList.flatMap(p =>
        (p.sections || []).flatMap(s => [
          s.type,
          ...(s.subParts || [])
            .map(part => part.type || '')
            .filter(pt => pt && (!isEnglishSubject || !ENGLISH_MCQ_SUBTYPES.some(sub => sub.toLowerCase() === pt.toLowerCase())))
        ])
      );

    // 1. Types from this subject's Board Pattern
    const boardPatternRawTypes = (effectiveBoardPattern ? extractPatternTypes([effectiveBoardPattern]) : [])
      .filter(t => isTypeValidForSubject(t, subject));

    // 2. Types from other saved patterns explicitly tagged with THIS exact subject
    const strictMatchedSubjectPatterns = (subjectPatterns || []).filter(p => {
      const pSubj = (p.subject || '').trim().toLowerCase();
      return Boolean(pSubj) && pSubj === normalizedSubject;
    });
    const subjectPatternsRawTypes = extractPatternTypes(strictMatchedSubjectPatterns)
      .filter(t => isTypeValidForSubject(t, subject));

    // 3. Types actually uploaded in this subject's selected chapters/topics (100% authoritative for this subject)
    const poolRawTypes = scopedQuestionPool.map(q => q.type || '').filter(Boolean);

    // 4. Types recorded on this subject's own chapters (ignoring legacy hardcoded 6-item pollution, keeping ALL real/custom uploaded types)
    const chapterMetaRawTypes = extractCleanChapterTypes(availableChapters, subject);

    // 5. Types stored specifically under bySubject[subject] in DB (100% authoritative for this subject, never stripped)
    const subjectStoredRawTypes = strictSubjectStoredTypes;

    if (isPunjabEnglishDefault) {
      const combined = cleanAndMapToBoardLabels([
        ...boardPatternRawTypes,
        ...poolRawTypes,
        ...subjectPatternsRawTypes,
        ...chapterMetaRawTypes,
        ...subjectStoredRawTypes
      ]);

      if (combined.length > 0) {
        return sortTypesByBoardOrder(combined);
      }
      return sortTypesByBoardOrder(getStrictSubjectDefaultTypes(subject));
    }

    // For all other subjects: strictly ONLY this subject's own types (pool + subject patterns + subject chapters + bySubject)
    const authoritativeSubjectTypes = cleanAndMapToBoardLabels([
      ...poolRawTypes,
      ...boardPatternRawTypes,
      ...subjectPatternsRawTypes,
      ...chapterMetaRawTypes,
      ...subjectStoredRawTypes
    ]);

    if (authoritativeSubjectTypes.length > 0) {
      return sortTypesByBoardOrder(authoritativeSubjectTypes);
    }

    // Last-resort fallback when a brand-new subject has zero questions/patterns/chapters yet:
    // ONLY this subject's clean defaults (never mixed PREDEFINED_TYPES!)
    return sortTypesByBoardOrder(getStrictSubjectDefaultTypes(subject));
  }, [
    scopedQuestionPool,
    effectiveBoardPattern,
    subjectPatterns,
    availableChapters,
    strictSubjectStoredTypes,
    subject,
    isEnglishSubject,
    isPunjabEnglishDefault,
    is10thEnglish,
    is11thEnglish,
    is12thEnglish,
    is4thTo8thEnglish,
    sortTypesByBoardOrder
  ]);

  // English MCQ subtypes (keep exact 11th/12th subtypes for 11th & 12th English, and standard subtypes for other English classes)
  const topicEnglishMcqSubtypes = useMemo(() => {
    if (is12thEnglish) return [...ENGLISH_12TH_MCQ_SUBTYPES];
    if (is11thEnglish) return [...ENGLISH_11TH_MCQ_SUBTYPES];
    if (!isEnglishSubject) return ENGLISH_MCQ_SUBTYPES;
    if (isPunjabEnglishDefault || scopedQuestionPool.length === 0) return ENGLISH_MCQ_SUBTYPES;
    const present = ENGLISH_MCQ_SUBTYPES.filter(sub =>
      scopedQuestionPool.some(q => matchesQuestionType(q.type, sub, true))
    );
    return present.length > 0 ? present : ENGLISH_MCQ_SUBTYPES;
  }, [is11thEnglish, is12thEnglish, isEnglishSubject, isPunjabEnglishDefault, scopedQuestionPool]);

  const calculateMarksFromSubParts = (parts: PaperPatternSectionPart[] | undefined, fallbackMarks: number): number => {
    if (!parts || parts.length === 0) return fallbackMarks;
    const nonAlternativeSum = parts
      .filter((p, idx) => idx === 0 || !p.isAlternative)
      .reduce((acc, p) => acc + (p.marks || 0), 0);
    return nonAlternativeSum > 0 ? nonAlternativeSum : fallbackMarks;
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, id: string, field: 'title' | 'titleUrdu') => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = e.currentTarget.selectionStart;
      const end = e.currentTarget.selectionEnd;
      const value = e.currentTarget.value;
      const newValue = value.substring(0, start) + "\n" + value.substring(end);
      handleUpdateSection(id, field, newValue);

      const target = e.currentTarget;
      setTimeout(() => {
        target.selectionStart = target.selectionEnd = start + 1;
      }, 0);
    }
  };

  // Returns true if the given question type has at least 1 matching question in the user's selected chapters/subtopics.
  // While the scoped question pool is still loading, treat types as available to avoid premature blur flicker.
  const hasContentForType = (typeStr: string): boolean => {
    if (isLoadingQuestionPool) return true;
    if (!typeStr || !typeStr.trim()) return false;
    return scopedQuestionPool.some(q => matchesQuestionType(q.type, typeStr, isEnglishSubject, is10thEnglish, is11thEnglish));
  };

  // Returns true if a specific sub-part has matching content in the user's selected chapters/subtopics.
  const isSubPartAvailable = (section: PaperPatternSection, part: PaperPatternSectionPart): boolean => {
    return hasContentForType(part.type || section.type);
  };

  // Returns true if a section has matching content in the user's selected chapters/subtopics.
  // For sections with sub-parts, the section is available if at least one sub-part has content.
  const isSectionAvailable = (section: PaperPatternSection): boolean => {
    if (isLoadingQuestionPool) return true;
    if (section.subParts && section.subParts.length > 0) {
      return section.subParts.some(part => isSubPartAvailable(section, part));
    }
    return hasContentForType(section.type);
  };

  // Filters out unavailable (blurred) sections and sub-parts for accurate paper totals and generation.
  const getActiveSectionsForPaper = (sourceSections: PaperPatternSection[]): PaperPatternSection[] => {
    if (isLoadingQuestionPool) return sourceSections;
    const active: PaperPatternSection[] = [];
    for (const s of sourceSections) {
      if (!isSectionAvailable(s)) continue;
      if (s.subParts && s.subParts.length > 0) {
        const activeSubParts = s.subParts
          .filter(part => isSubPartAvailable(s, part))
          .map((part, pIdx) => ({
            ...part,
            isAlternative: pIdx === 0 ? false : part.isAlternative
          }));
        if (activeSubParts.length === 0) continue;
        const isMCQSec = isMcqSectionType(s.type);
        let nextQuestionCount = s.questionCount;
        let nextAttemptCount = s.attemptCount;
        let nextMarksPerQuestion = s.marksPerQuestion;
        if (activeSubParts.length !== s.subParts.length) {
          if (isMCQSec) {
            const totalPartQs = activeSubParts.reduce((acc, p) => acc + (p.questionCount || 0), 0);
            const totalPartAttempts = activeSubParts.reduce((acc, p) => acc + (p.attemptCount || 0), 0);
            if (totalPartQs > 0) nextQuestionCount = totalPartQs;
            if (totalPartAttempts > 0) nextAttemptCount = Math.min(totalPartAttempts, nextQuestionCount);
          } else {
            nextMarksPerQuestion = calculateMarksFromSubParts(activeSubParts, s.marksPerQuestion);
          }
        }
        active.push({
          ...s,
          questionCount: nextQuestionCount,
          attemptCount: Math.min(nextAttemptCount, nextQuestionCount),
          marksPerQuestion: nextMarksPerQuestion,
          subParts: activeSubParts
        });
      } else {
        active.push(s);
      }
    }
    return active;
  };

  // Initialize sections from existing custom pattern OR by default from the subject's Full Board Pattern.
  // Keep all pattern sections in sequence for every class & subject; sections whose type has no content
  // in the user's selected chapters remain visible in sequence (blurred) and are excluded from the generated paper.
  useEffect(() => {
    if (!isOpen) return;
    if (userHasEditedRef.current) return;
    if (initializedForOpenRef.current) return;
    const hasTemplatePattern = Boolean(
      (initialPattern && initialPattern.sections && initialPattern.sections.length > 0) ||
      (effectiveBoardPattern && effectiveBoardPattern.sections && effectiveBoardPattern.sections.length > 0)
    );
    // Only wait for question pool when building fallback sections from scratch (no template pattern)
    if (!hasTemplatePattern && isLoadingQuestionPool) return;

    const validChapterNums = new Set(
      availableChapters.map(ch => {
        const match = ch.name.match(/\d+/);
        return match ? match[0] : ch.name;
      })
    );

    const hasPool = scopedQuestionPool.length > 0;
    const poolHasType = (typeStr: string) =>
      !hasPool || scopedQuestionPool.some(q => matchesQuestionType(q.type, typeStr, isEnglishSubject, is10thEnglish, is11thEnglish));

    const buildSectionFromType = (type: string, idx: number): PaperPatternSection => {
      const upper = type.toUpperCase();
      const isMcq = isMcqSectionType(upper) || matchesQuestionType(type, is11thEnglish ? 'MCQs' : 'MCQ', isEnglishSubject, is10thEnglish, is11thEnglish);
      const isShort = upper === 'SHORT' || upper.startsWith('SHORT-') || matchesQuestionType(type, 'SHORT', isEnglishSubject, is10thEnglish, is11thEnglish);
      const isLong = upper === 'LONG' || matchesQuestionType(type, 'LONG', isEnglishSubject, is10thEnglish, is11thEnglish);
      const poolCount = scopedQuestionPool.filter(q => matchesQuestionType(q.type, type, isEnglishSubject, is10thEnglish, is11thEnglish)).length;
      const defaultCount = isMcq
        ? Math.min(12, Math.max(1, poolCount || 10))
        : isShort
          ? Math.min(8, Math.max(1, poolCount || 8))
          : isLong
            ? Math.min(3, Math.max(1, poolCount || 3))
            : Math.min(2, Math.max(1, poolCount || 1));
      const defaultAttempt = isMcq
        ? defaultCount
        : isShort
          ? Math.min(5, defaultCount)
          : isLong
            ? Math.min(2, defaultCount)
            : 1;
      const defaultMarks = isMcq ? 1 : isShort ? 2 : isLong ? 5 : 5;
      const autoHeading = getAutoSectionHeading(type);

      return {
        id: generateId(),
        type,
        heading: autoHeading,
        title: getAutoTitle(type, defaultAttempt, defaultMarks, idx, isEnglishSubject) || `Q${idx + 1}. Attempt all.`,
        titleUrdu: getAutoUrduTitle(type, defaultAttempt, defaultMarks, idx) || '',
        titleFontSize: 10,
        hideSectionMarks: false,
        hideSubPartMarks: false,
        questionCount: defaultCount,
        attemptCount: defaultAttempt,
        marksPerQuestion: defaultMarks,
        specificChapters: []
      };
    };

    const prepareSectionsFromTemplate = (
      templateSections: PaperPatternSection[],
      filterToSelectedTopics: boolean
    ): PaperPatternSection[] => {
      const cloned: PaperPatternSection[] = JSON.parse(JSON.stringify(templateSections));
      const processed: PaperPatternSection[] = [];

      for (const s of cloned) {
        const isMCQSec = isMcqSectionType(s.type);
        const filteredChapters = (s.specificChapters || []).filter(n => validChapterNums.has(n));
        let sanitizedSubParts = (s.subParts || []).map(p => ({
          ...p,
          specificChapters: (p.specificChapters || []).filter(n => validChapterNums.has(n))
        }));

        let nextQuestionCount = s.questionCount;
        let nextAttemptCount = s.attemptCount;
        let nextMarksPerQuestion = s.marksPerQuestion;

        if (filterToSelectedTopics && hasPool) {
          if (sanitizedSubParts.length > 0) {
            const matchingParts = sanitizedSubParts.filter(p =>
              poolHasType(p.type || s.type)
            );
            if (matchingParts.length > 0) {
              sanitizedSubParts = matchingParts;
              if (isMCQSec) {
                const totalPartQs = matchingParts.reduce((acc, p) => acc + (p.questionCount || 0), 0);
                const totalPartAttempts = matchingParts.reduce((acc, p) => acc + (p.attemptCount || 0), 0);
                if (totalPartQs > 0) nextQuestionCount = totalPartQs;
                if (totalPartAttempts > 0) nextAttemptCount = totalPartAttempts;
              } else {
                nextMarksPerQuestion = calculateMarksFromSubParts(matchingParts, s.marksPerQuestion);
              }
            } else if (poolHasType(s.type)) {
              sanitizedSubParts = [];
            } else {
              // Neither section nor any of its subParts has questions in selected topics -> skip
              continue;
            }
          } else if (!poolHasType(s.type)) {
            // Type does not exist in user's selected topics -> skip
            continue;
          }
        }

        const autoHeading = getAutoSectionHeading(s.type);
        const resolvedHeading =
          s.fixedHeading || isFixedEnglish
            ? (s.heading || 'None')
            : ((!s.heading || s.heading === 'None') && autoHeading !== 'None' ? autoHeading : (s.heading || 'None'));
        processed.push({
          ...s,
          heading: resolvedHeading,
          questionCount: nextQuestionCount,
          attemptCount: Math.min(nextAttemptCount, nextQuestionCount),
          marksPerQuestion: nextMarksPerQuestion,
          specificChapters: filteredChapters,
          subParts: sanitizedSubParts
        });
      }

      return processed;
    };

    if (initialPattern && initialPattern.sections && initialPattern.sections.length > 0) {
      // Re-opening an already-edited custom pattern: preserve edits in Board Pattern sequence
      setPatternName(initialPattern.name || `${subject} Custom Pattern`);
      setTimeAllowed(initialPattern.timeAllowed || effectiveBoardPattern?.timeAllowed || '2:00 Hours');
      const prepared = prepareSectionsFromTemplate(initialPattern.sections, false);
      const sorted = finalizeSectionsForSubject(
        sortSectionsByBoardSequence(
          prepared,
          effectiveBoardPattern,
          isEnglishSubject,
          sortSectionsByStandardSequence,
          getSectionSortRank
        ).map((s, index) => (
          s.fixedHeading
            ? s
            : {
                ...s,
                title: s.title || getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject) || `Q${index + 1}. Attempt all.`,
                titleUrdu: s.titleUrdu || getAutoUrduTitle(s.type, s.attemptCount, s.marksPerQuestion, index) || ''
              }
        ))
      );

      setSections(sorted);
      const modes: Record<string, boolean> = {};
      const expanded: Record<string, boolean> = {};
      sorted.forEach((s, index) => {
        const autoTitle = getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject);
        if (s.title && s.title !== autoTitle) modes[s.id] = true;
        if (s.subParts && s.subParts.length > 0) expanded[s.id] = true;
      });
      setCustomTitleModes(modes);
      setExpandedSectionParts(expanded);
      initializedForOpenRef.current = true;
    } else if (effectiveBoardPattern && effectiveBoardPattern.sections && effectiveBoardPattern.sections.length > 0) {
      // Load the COMPLETE Board Pattern in exact sequence for every class & subject.
      // Any question type missing from the selected chapters is rendered blurred ("Content not selected")
      // with its sequence-wise Q. No preserved and automatically excluded from the generated paper.
      const preparedBoardSections = prepareSectionsFromTemplate(effectiveBoardPattern.sections, false);
      let finalSections: PaperPatternSection[];

      if (preparedBoardSections.length > 0) {
        // Keep exact Board Pattern order and cleanly re-number Q1, Q2, Q3...
        finalSections = finalizeSectionsForSubject(
          renumberSectionTitlesInPlace(preparedBoardSections).map((s, index) => (
            s.fixedHeading
              ? s
              : {
                  ...s,
                  title: s.title || getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject) || `Q${index + 1}. Attempt all.`,
                  titleUrdu: s.titleUrdu || getAutoUrduTitle(s.type, s.attemptCount, s.marksPerQuestion, index) || ''
                }
          ))
        );
      } else {
        // Selected topics only contain custom types not present in the board pattern -> build from those types
        finalSections = finalizeSectionsForSubject(topicAvailableTypes.map((type, idx) => buildSectionFromType(type, idx)));
      }

      const baseLabel = effectiveBoardPattern.name
        ? (effectiveBoardPattern.name.toLowerCase().includes('custom') ? effectiveBoardPattern.name : `${effectiveBoardPattern.name} (Custom)`)
        : `${subject || 'Class'} Custom Pattern`;
      setPatternName(baseLabel);
      setTimeAllowed(effectiveBoardPattern.timeAllowed || '2:00 Hours');
      setSections(finalSections);

      const modes: Record<string, boolean> = {};
      const expanded: Record<string, boolean> = {};
      finalSections.forEach((s, index) => {
        const autoTitle = getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject);
        if (s.title && s.title !== autoTitle) modes[s.id] = true;
        if (s.subParts && s.subParts.length > 0) expanded[s.id] = true;
      });
      setCustomTitleModes(modes);
      setExpandedSectionParts(expanded);
      initializedForOpenRef.current = true;
    } else {
      // No predefined Board Pattern exists for this subject -> build from selected topics' available types
      const fallbackTypes = topicAvailableTypes.length > 0 ? topicAvailableTypes : ['MCQ', 'Short', 'Long'];
      const built = finalizeSectionsForSubject(
        sortSectionsByStandardSequence(
          fallbackTypes.map((type, idx) => buildSectionFromType(type, idx)),
          isEnglishSubject
        )
      );
      setPatternName(`${subject || 'Class'} Custom Test Pattern`);
      setTimeAllowed('2:00 Hours');
      setSections(built);
      setCustomTitleModes({});
      setExpandedSectionParts({});
      initializedForOpenRef.current = true;
    }
  }, [isOpen, initialPattern, effectiveBoardPattern, subject, isEnglishSubject, isPunjabEnglishDefault, is9thEnglish, is10thEnglish, is11thEnglish, is12thEnglish, is4thTo8thEnglish, availableChapters, scopedQuestionPool, isLoadingQuestionPool, topicAvailableTypes]);

  // Close chapter dropdowns if clicked outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('.chapter-dropdown-container')) {
        setOpenChapterDropdownId(null);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const handleResetToBoardPattern = () => {
    if (!effectiveBoardPattern || !effectiveBoardPattern.sections?.length) return;
    userHasEditedRef.current = true;
    const validChapterNums = new Set(
      availableChapters.map(ch => {
        const match = ch.name.match(/\d+/);
        return match ? match[0] : ch.name;
      })
    );
    const cloned: PaperPatternSection[] = JSON.parse(JSON.stringify(effectiveBoardPattern.sections));
    const prepared = cloned.map((s) => {
      const autoHeading = getAutoSectionHeading(s.type);
      const resolvedHeading =
        s.fixedHeading || isFixedEnglish
          ? (s.heading || 'None')
          : ((!s.heading || s.heading === 'None') && autoHeading !== 'None' ? autoHeading : (s.heading || 'None'));
      return {
        ...s,
        heading: resolvedHeading,
        specificChapters: (s.specificChapters || []).filter(n => validChapterNums.has(n)),
        subParts: (s.subParts || []).map(p => ({
          ...p,
          specificChapters: (p.specificChapters || []).filter(n => validChapterNums.has(n))
        }))
      };
    });
    const renumbered = finalizeSectionsForSubject(renumberSectionTitlesInPlace(prepared));
    setSections(renumbered);
    setPatternName(
      effectiveBoardPattern.name.toLowerCase().includes('custom')
        ? effectiveBoardPattern.name
        : `${effectiveBoardPattern.name} (Custom)`
    );
    setTimeAllowed(effectiveBoardPattern.timeAllowed || '2:00 Hours');
    const modes: Record<string, boolean> = {};
    const expanded: Record<string, boolean> = {};
    renumbered.forEach((s, index) => {
      const autoTitle = getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject);
      if (s.title && s.title !== autoTitle) modes[s.id] = true;
      if (s.subParts && s.subParts.length > 0) expanded[s.id] = true;
    });
    setCustomTitleModes(modes);
    setExpandedSectionParts(expanded);
  };

  const handleAddSection = () => {
    userHasEditedRef.current = true;
    const sectionId = generateId();
    // Pick the next available type from the user's selected subject & topics (preferring one with content that isn't yet added)
    const unusedAvailableType = topicAvailableTypes.find(
      t => hasContentForType(t) && !sections.some(s => matchesQuestionType(s.type, t, isEnglishSubject, is10thEnglish, is11thEnglish))
    );
    const unusedType = unusedAvailableType || topicAvailableTypes.find(
      t => !sections.some(s => matchesQuestionType(s.type, t, isEnglishSubject, is10thEnglish, is11thEnglish))
    );
    const firstAvailableType = topicAvailableTypes.find(t => hasContentForType(t));
    const type = unusedType || firstAvailableType || topicAvailableTypes[0] || 'Short';

    // Borrow defaults from subject's Full Board Pattern if a matching section exists
    const boardTemplate = effectiveBoardPattern?.sections?.find(bs =>
      matchesQuestionType(type, bs.type, isEnglishSubject, is10thEnglish, is11thEnglish)
    );

    const isMcq = isMcqSectionType(type) || matchesQuestionType(type, (is11thEnglish || is12thEnglish) ? 'MCQs' : 'MCQ', isEnglishSubject, is10thEnglish, is11thEnglish);
    const isShort = type.toUpperCase() === 'SHORT' || type.toUpperCase().startsWith('SHORT-') || matchesQuestionType(type, 'SHORT', isEnglishSubject, is10thEnglish, is11thEnglish);
    const defaultCount = boardTemplate?.questionCount || (isMcq ? 10 : isShort ? 8 : 3);
    const defaultAttempt = boardTemplate?.attemptCount || (isMcq ? 10 : isShort ? 5 : 2);
    const defaultMarks = boardTemplate?.marksPerQuestion || (isMcq ? 1 : isShort ? 2 : 5);
    const index = sections.length;

    const defaultHeading = boardTemplate?.heading || getAutoSectionHeading(type);
    const autoTitle = boardTemplate?.title || getAutoTitle(type, defaultAttempt, defaultMarks, index, isEnglishSubject);
    const autoUrduTitle = boardTemplate?.titleUrdu || getAutoUrduTitle(type, defaultAttempt, defaultMarks, index);

    const newSection: PaperPatternSection = {
      id: sectionId,
      type: type,
      heading: defaultHeading,
      title: autoTitle || `Q${index + 1}. Attempt all.`,
      titleUrdu: autoUrduTitle || `سوال نمبر ${index + 1}۔ تمام سوالات کے جوابات دیں۔`,
      titleFontSize: 10,
      hideSectionMarks: false,
      hideSubPartMarks: false,
      questionCount: defaultCount,
      attemptCount: defaultAttempt,
      marksPerQuestion: defaultMarks,
      specificChapters: []
    };

    // Keep sections strictly in the subject's Board Pattern sequence
    setSections(prev => {
      const combined = [...prev, newSection];
      return finalizeSectionsForSubject(
        sortSectionsByBoardSequence(
          combined,
          effectiveBoardPattern,
          isEnglishSubject,
          sortSectionsByStandardSequence,
          getSectionSortRank
        )
      );
    });
  };

  const getMaxQuestionsForType = (typeVal: string): number => {
    const upper = (typeVal || '').trim().toUpperCase();
    if (isMcqSectionType(upper)) return 100;
    if (upper === 'LONG') return 20;
    if (upper === 'SHORT' || upper.startsWith('SHORT-')) return 50;
    const rank = getSectionSortRank(typeVal);
    if (rank === 1) return 100;
    if (rank === 3) return 20;
    return 50;
  };

  const handleUpdateSection = (id: string, field: keyof PaperPatternSection, value: any) => {
    userHasEditedRef.current = true;
    setSections(prev => {
      const updated = prev.map((s, idx) => {
        if (s.id !== id) return s;

        let nextValue = value;
        if (field === 'specificChapters' && typeof value === 'string') {
          nextValue = value.split(',').map(n => n.trim()).filter(Boolean);
        }

        let nextSection = { ...s, [field]: nextValue };

        // Enforce Max Questions limit: MCQ max 100, Short max 50, Long max 20
        const maxAllowed = getMaxQuestionsForType(nextSection.type);
        if ((nextSection.questionCount || 1) > maxAllowed) {
          nextSection.questionCount = maxAllowed;
        }
        if ((nextSection.attemptCount || 1) > nextSection.questionCount) {
          nextSection.attemptCount = nextSection.questionCount;
        }

        // When section type changes, auto-assign heading (except fixed English sections) and clear stale subParts if type changed
        if (field === 'type') {
          if (!isFixedEnglish && !nextSection.fixedHeading) {
            const autoHeading = getAutoSectionHeading(String(value));
            if (autoHeading !== 'None') {
              nextSection.heading = autoHeading;
            }
          }
          if (!matchesQuestionType(String(value), s.type, isEnglishSubject, is10thEnglish, is11thEnglish)) {
            nextSection.subParts = [];
            setExpandedSectionParts(p => ({ ...p, [id]: false }));
          }
        }

        // Auto-update display titles if not in manual/custom title mode (never overwrite fixed English headings)
        if (!isFixedEnglish && !nextSection.fixedHeading && (field === 'type' || field === 'attemptCount' || field === 'marksPerQuestion' || field === 'heading' || field === 'questionCount')) {
          if (!customTitleModes[id]) {
            const updatedType = nextSection.type;
            const updatedCount = nextSection.attemptCount;
            const updatedMarks = nextSection.marksPerQuestion;

            const autoTitle = getAutoTitle(updatedType, updatedCount, updatedMarks, idx, isEnglishSubject);
            if (autoTitle) {
              nextSection.title = autoTitle;
            }

            const autoUrduTitle = getAutoUrduTitle(updatedType, updatedCount, updatedMarks, idx);
            if (autoUrduTitle) {
              nextSection.titleUrdu = autoUrduTitle;
            }
          }
        }

        return nextSection;
      });

      // If section type changed, immediately re-sort into the subject's Board Pattern sequence
      if (field === 'type') {
        return finalizeSectionsForSubject(
          sortSectionsByBoardSequence(
            updated,
            effectiveBoardPattern,
            isEnglishSubject,
            sortSectionsByStandardSequence,
            getSectionSortRank
          )
        );
      }

      return finalizeSectionsForSubject(updated);
    });
  };

  const handleToggleParts = (id: string) => {
    setExpandedSectionParts(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddPart = (sectionId: string) => {
    userHasEditedRef.current = true;
    setSections(prev => prev.map(s => {
      if (s.id !== sectionId) return s;
      const isMCQSec = isMcqSectionType(s.type);
      const isLongSec = s.type.toUpperCase() === 'LONG';
      const isEnglishSubPartEligible = isEnglishSubject && ['SUMMARY', 'LETTER', 'ESSAY', 'TRANSLATE'].includes(s.type.toUpperCase());
      const hasExistingSubParts = Boolean(s.subParts && s.subParts.length > 0);
      if (!isLongSec && !isMCQSec && !isEnglishSubPartEligible && !hasExistingSubParts) return s;

      const parts = [...(s.subParts || [])];
      const nextLabelChar = String.fromCharCode(97 + parts.length);

      let partType = s.type;
      let partLabel = `(${nextLabelChar})`;
      if (isMCQSec && isEnglishSubject) {
        const unusedSubtype = topicEnglishMcqSubtypes.find(
          st => !parts.some(p => (p.type || '').toLowerCase() === st.toLowerCase())
        );
        partType = unusedSubtype || topicEnglishMcqSubtypes[parts.length % topicEnglishMcqSubtypes.length] || 'Verb';
        partLabel = ENGLISH_SUBTYPE_INSTRUCTIONS[partType] || partLabel;
      }

      parts.push({
        id: generateId(),
        label: partLabel,
        marks: isMCQSec ? 1 : 0,
        type: partType,
        specificChapters: [],
        questionCount: isMCQSec ? 5 : 1,
        attemptCount: isMCQSec ? 5 : 1,
        isAlternative: false
      });

      if (isMCQSec) {
        const totalPartQs = parts.reduce((acc, p) => acc + (p.questionCount || 0), 0);
        const totalPartAttempts = parts.reduce((acc, p) => acc + (p.attemptCount || 0), 0);
        return {
          ...s,
          subParts: parts,
          questionCount: totalPartQs,
          attemptCount: totalPartAttempts
        };
      }

      return { ...s, subParts: parts };
    }));
    if (isFixedEnglish) {
      setSections(prev => finalizeSectionsForSubject(prev));
    }
  };

  const handleUpdatePart = (sectionId: string, partId: string, field: keyof PaperPatternSectionPart, value: any) => {
    userHasEditedRef.current = true;
    setSections(prev => finalizeSectionsForSubject(prev.map(s => {
      if (s.id !== sectionId) return s;
      const isMCQSec = isMcqSectionType(s.type);

      const parts = s.subParts?.map(p => {
        if (p.id !== partId) return p;

        let nextValue = value;
        if (field === 'specificChapters' && typeof value === 'string') {
          nextValue = value.split(',').map(n => n.trim()).filter(Boolean);
        }

        const updatedPart = { ...p, [field]: nextValue };
        if (field === 'type' && isEnglishSubject && isMCQSec) {
          const instruction = ENGLISH_SUBTYPE_INSTRUCTIONS[String(value)];
          if (instruction) updatedPart.label = instruction;
        }

        const maxPartQs = getMaxQuestionsForType(updatedPart.type || s.type);
        if ((updatedPart.questionCount || 0) > maxPartQs) {
          updatedPart.questionCount = maxPartQs;
        }
        if ((updatedPart.attemptCount || 0) > (updatedPart.questionCount || maxPartQs)) {
          updatedPart.attemptCount = updatedPart.questionCount || maxPartQs;
        }
        return updatedPart;
      });

      if (isMCQSec && parts) {
        const totalPartQs = parts.reduce((acc, p) => acc + (p.questionCount || 0), 0);
        const totalPartAttempts = parts.reduce((acc, p) => acc + (p.attemptCount || 0), 0);
        return {
          ...s,
          subParts: parts,
          questionCount: totalPartQs || s.questionCount,
          attemptCount: totalPartAttempts || s.attemptCount
        };
      }

      const totalPartMarks = calculateMarksFromSubParts(parts, s.marksPerQuestion);
      return { ...s, subParts: parts, marksPerQuestion: totalPartMarks };
    })));
  };

  const handleRemovePart = (sectionId: string, partId: string) => {
    userHasEditedRef.current = true;
    setSections(prev => finalizeSectionsForSubject(prev.map(s => {
      if (s.id !== sectionId) return s;
      const isMCQSec = isMcqSectionType(s.type);
      const parts = s.subParts?.filter(p => p.id !== partId);
      if (isMCQSec && parts && parts.length > 0) {
        const totalPartQs = parts.reduce((acc, p) => acc + (p.questionCount || 0), 0);
        const totalPartAttempts = parts.reduce((acc, p) => acc + (p.attemptCount || 0), 0);
        return { ...s, subParts: parts, questionCount: totalPartQs, attemptCount: totalPartAttempts };
      }
      const totalPartMarks = calculateMarksFromSubParts(parts, s.marksPerQuestion);
      return { ...s, subParts: parts, marksPerQuestion: totalPartMarks };
    })));
  };

  const handleRemoveSection = (id: string) => {
    if (sections.length <= 1) {
      alert("At least 1 section is required in the pattern.");
      return;
    }

    userHasEditedRef.current = true;
    setSections(prev => {
      const filtered = prev.filter(s => s.id !== id);
      return finalizeSectionsForSubject(
        sortSectionsByBoardSequence(
          filtered,
          effectiveBoardPattern,
          isEnglishSubject,
          sortSectionsByStandardSequence,
          getSectionSortRank
        )
      );
    });
    setCustomTitleModes(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleApply = async () => {
    if (!patternName.trim()) {
      alert("Please enter a Pattern Title.");
      return;
    }
    if (sections.length === 0) {
      alert("Please add at least one section.");
      return;
    }

    const activeSections = getActiveSectionsForPaper(sections);
    if (activeSections.length === 0) {
      alert("No content is available in the selected chapters for any question type in this pattern.");
      return;
    }

    setIsSaving(true);
    // Guarantee strict Board Pattern sequence & sequential numbering on included sections (excluding blurred/unavailable ones)
    const sortedSections = finalizeSectionsForSubject(
      sortSectionsByBoardSequence(
        activeSections,
        effectiveBoardPattern,
        isEnglishSubject,
        sortSectionsByStandardSequence,
        getSectionSortRank
      )
    );
    // Preserve full draft (including blurred sections) in Board sequence so re-opening keeps the user's view intact
    const sortedDraftSections = finalizeSectionsForSubject(
      sortSectionsByBoardSequence(
        sections,
        effectiveBoardPattern,
        isEnglishSubject,
        sortSectionsByStandardSequence,
        getSectionSortRank
      )
    );
    const calculatedTotal = sortedSections.reduce(
      (acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 
      0
    );

    const patternId = initialPattern?.id || `custom-pattern-${Date.now()}`;
    const patternObj: PaperPattern = {
      id: patternId,
      name: patternName.trim(),
      description: effectiveBoardPattern?.name ? `Customized from ${effectiveBoardPattern.name}` : 'Custom pattern configured by user',
      totalMarks: calculatedTotal,
      timeAllowed: timeAllowed,
      classLevel: classLevel,
      subject: subject,
      sections: sortedSections
    };

    try {
      onApplyPattern(patternObj, sortedDraftSections);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const chapterNumbersDisplay = useMemo(() => {
    if (!availableChapters || availableChapters.length === 0) return 'None';
    const labels = availableChapters
      .map(ch => {
        const match = ch.name.match(/\d+/);
        return match ? match[0] : ch.name;
      })
      .sort((a, b) => {
        const na = parseInt(a, 10);
        const nb = parseInt(b, 10);
        if (!isNaN(na) && !isNaN(nb)) return na - nb;
        return a.localeCompare(b);
      });
    return `Ch ${labels.join(', ')}`;
  }, [availableChapters]);

  const bankCounts = useMemo(() => {
    const entries = topicAvailableTypes
      .map(type => ({
        type,
        count: scopedQuestionPool.filter(q => matchesQuestionType(q.type, type, isEnglishSubject, is10thEnglish, is11thEnglish)).length
      }))
      .filter(e => e.count > 0);

    const compactLabel = entries.length > 0
      ? entries
          .slice(0, 3)
          .map(e => {
            const upper = e.type.toUpperCase();
            const shortTag = isMcqSectionType(upper) ? 'M' : upper === 'SHORT' ? 'S' : upper === 'LONG' ? 'L' : e.type;
            return `${shortTag}:${e.count}`;
          })
          .join(' · ') + (entries.length > 3 ? ` +${entries.length - 3}` : '')
      : '0 Types';

    const fullTooltip = entries.map(e => `${e.type}: ${e.count}`).join(' | ');

    return {
      total: scopedQuestionPool.length,
      entries,
      compactLabel,
      fullTooltip
    };
  }, [scopedQuestionPool, topicAvailableTypes, isEnglishSubject, is10thEnglish, is11thEnglish]);

  if (!isOpen) return null;

  const activeSectionsPreview = getActiveSectionsForPaper(sections);
  const totalCalculatedMarks = activeSectionsPreview.reduce(
    (acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 
    0
  );
  const totalQuestionsCount = activeSectionsPreview.reduce(
    (acc, s) => acc + (s.questionCount || 0), 
    0
  );
  const sequentialQuestionLabels = getSequentialQuestionLabels(sections, is9thEnglish);

  return (
    <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-center justify-center p-1.5 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-gray-800 border-2 border-gold-500/40 rounded-2xl max-w-6xl w-full p-2.5 sm:p-6 shadow-2xl relative my-auto h-[95dvh] max-h-[95dvh] lg:h-auto lg:max-h-[94vh] flex flex-col overflow-hidden text-theme-text-main animate-scaleIn">
        
        {/* HEADER */}
        <div className="flex items-center lg:items-start justify-between pb-2 lg:pb-4 border-b border-gray-700 shrink-0">
          <div>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="p-1.5 sm:p-2 bg-gold-500/10 border border-gold-500/30 rounded-xl text-gold-500 shrink-0">
                <Sliders size={18} className="sm:w-5 sm:h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-xl font-black text-theme-text-main uppercase tracking-tight flex flex-wrap items-center gap-1.5 sm:gap-2">
                  Custom Paper Pattern Builder
                  <span className="text-[10px] bg-gold-500 text-black px-2 py-0.5 rounded-full font-bold">
                    {subject} • {classLevel}
                  </span>
                </h2>
                <p className="hidden lg:block text-xs text-theme-text-muted mt-0.5">
                  {isPunjabEnglishDefault && effectiveBoardPattern?.name
                    ? `Punjab Full Board Default: ${effectiveBoardPattern.name} • Question types without selected content are blurred and excluded from the paper.`
                    : effectiveBoardPattern?.name
                      ? `Board Pattern Base: ${effectiveBoardPattern.name} • Question types without selected content are blurred and excluded from the paper.`
                      : `Question types without selected content in the chosen chapters are blurred and excluded from the paper.`}
                </p>
              </div>
            </div>
          </div>

          <button 
            type="button"
            onClick={onClose} 
            className="p-1.5 rounded-lg text-theme-text-muted hover:text-[#0F172A] hover:bg-gray-700/60 transition-colors shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* SCROLLABLE BODY (Unified smooth scroll on Mobile; fixed top bars + scrollable sections on Desktop) */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden lg:flex lg:flex-col overscroll-contain pr-0.5 lg:pr-0 custom-scrollbar">
          {/* TOP CONFIG BAR: Pattern Name, Time, Selected Chapters, Bank Qs Breakdown, Paper Qs, Total Marks */}
          <div className="grid grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 p-3 my-2.5 sm:my-3 bg-gray-900/80 rounded-xl border border-gray-700/80 lg:shrink-0 items-center">
            <div className="col-span-2 lg:col-span-3">
              <label className="text-[10px] font-black uppercase text-theme-text-muted tracking-wider block mb-1">
                Pattern Title
              </label>
              <input
                type="text"
                value={patternName}
                onChange={e => setPatternName(e.target.value)}
                placeholder="e.g. Mid Term Exam Pattern"
                className="w-full bg-gray-800 text-theme-text-main text-xs font-bold px-3 py-2.5 rounded-lg border border-gray-700 outline-none focus:border-gold-500 transition-colors"
              />
            </div>

            <div className="col-span-2 sm:col-span-2 lg:col-span-3">
              <TimeDurationPicker
                label="Time Allowed"
                value={timeAllowed}
                onChange={setTimeAllowed}
                compact
              />
            </div>

            <div className="col-span-2 lg:col-span-6 flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2.5 sm:gap-3.5 pt-2 sm:pt-0 border-t sm:border-t-0 lg:border-l border-gray-700 lg:pl-3">
              <div
                className="text-left sm:text-right min-w-0"
                title={availableChapters.map(c => c.name).join(', ')}
              >
                <span className="text-[8px] sm:text-[9px] uppercase font-black tracking-widest text-theme-text-muted block">Chapters</span>
                <span className="text-base sm:text-lg font-black text-[#0F172A] tabular-nums leading-tight block">{availableChapters.length}</span>
                <span className="text-[10px] font-semibold text-slate-600 block truncate max-w-[90px] sm:max-w-[105px]">
                  {chapterNumbersDisplay}
                </span>
              </div>
              <div className="h-9 w-px bg-gray-700 hidden sm:block" />
              <div className="text-left sm:text-right" title={bankCounts.fullTooltip}>
                <span className="text-[8px] sm:text-[9px] uppercase font-black tracking-widest text-theme-text-muted block">Bank Qs</span>
                <span className="text-base sm:text-lg font-black text-[#0F172A] tabular-nums leading-tight block">
                  {isLoadingQuestionPool ? '...' : bankCounts.total}
                </span>
                <span className="text-[10px] font-bold text-[#94703C] tabular-nums whitespace-nowrap block truncate max-w-[140px]">
                  {isLoadingQuestionPool ? 'Loading...' : bankCounts.compactLabel}
                </span>
              </div>
              <div className="h-9 w-px bg-gray-700" />
              <div className="text-right">
                <span className="text-[8px] sm:text-[9px] uppercase font-black tracking-widest text-theme-text-muted block">Paper Qs</span>
                <span className="text-base sm:text-lg font-black text-[#0F172A] tabular-nums leading-tight block">{totalQuestionsCount}</span>
                <span className="text-[10px] font-semibold text-slate-500 block whitespace-nowrap">In Pattern</span>
              </div>
              <div className="h-9 w-px bg-gray-700" />
              <div className="text-right">
                <span className="text-[8px] sm:text-[9px] uppercase font-black tracking-widest text-[#B0894F] block">Total Marks</span>
                <span className="text-xl sm:text-2xl font-black text-[#B0894F] tabular-nums leading-none block">{totalCalculatedMarks}</span>
                <span className="text-[10px] font-semibold text-[#94703C] block whitespace-nowrap">Exam Total</span>
              </div>
            </div>
          </div>

          {/* SECTION CONFIGURATION TITLE & ADD BUTTON */}
          <div className="flex flex-wrap justify-between items-center gap-2 mb-2 pb-2 border-b border-gray-700/60 lg:shrink-0">
            <h3 className="text-xs sm:text-sm font-bold text-theme-text-main uppercase tracking-widest flex items-center gap-2">
              <Layers className="text-gold-500" size={16} /> Part Configuration
            </h3>
            <div className="flex items-center gap-2">
              {effectiveBoardPattern && effectiveBoardPattern.sections?.length > 0 && (
                <Button
                  type="button"
                  onClick={handleResetToBoardPattern}
                  variant="outline"
                  className="!w-auto text-[11px] py-1 px-3 font-bold"
                >
                  <RotateCcw size={13} className="mr-1" /> Reset Board Pattern
                </Button>
              )}
              <Button 
                onClick={handleAddSection} 
                variant="secondary" 
                className="!w-auto text-[11px] py-1 px-3 font-black"
              >
                <Plus size={14} className="mr-1" /> Add New Part
              </Button>
            </div>
          </div>

          {/* TABLE COLUMN LABELS (Desktop/Laptop only - Mobile shows inline labels per card) */}
          <div className="hidden lg:grid lg:grid-cols-12 gap-2 text-[10px] font-black text-theme-text-sub px-2 uppercase tracking-widest lg:shrink-0">
            <div className="col-span-1 text-center">Q. No</div>
            <div className={`${isFixedEnglish ? 'col-span-2' : 'col-span-1'} text-center`}>Heading</div>
            <div className={`${isFixedEnglish ? 'col-span-2' : 'col-span-1'} text-center`}>Type</div>
            {!isFixedEnglish && <div className="col-span-2">Display Titles (Eng & Urdu)</div>}
            <div className="col-span-1 text-center">Marks Vis.</div>
            <div className="col-span-1 text-center">Total Qs</div>
            <div className="col-span-1 text-center">Attempt</div>
            <div className="col-span-1 text-center">Marks/Q</div>
            <div className="col-span-2 text-center">Chapters</div>
            <div className="col-span-1 text-center">Actions</div>
          </div>

          {/* SECTIONS LIST */}
          <div className="space-y-3 my-1 pb-2 lg:pb-0 lg:overflow-y-auto lg:pr-1 custom-scrollbar lg:flex-1 lg:min-h-0">
          {isLoadingQuestionPool && sections.length === 0 && (
            <div className="py-12 text-center text-xs font-bold text-theme-text-muted uppercase tracking-widest">
              Loading Board Pattern & Selected Topics...
            </div>
          )}
          {sections.map((s, idx) => {
            // Strictly show ONLY the types available in the user's selected subject & topics (or exact canonical types for 4th-8th / 10th / 11th / 12th Class English)
            const typesToRender = is12thEnglish
              ? [...ENGLISH_12TH_ALLOWED_TYPES]
              : is11thEnglish
              ? [...ENGLISH_11TH_ALLOWED_TYPES]
              : is10thEnglish
              ? deduplicateTypes([
                  ...(s.type && isMcqSectionType(s.type) ? ['MCQ'] : []),
                  ...ENGLISH_10TH_ALLOWED_TYPES
                ])
              : is4thTo8thEnglish
              ? [...ENGLISH_4TH_TO_8TH_ALLOWED_TYPES]
              : deduplicateTypes([
                  ...topicAvailableTypes,
                  ...(s.type ? [s.type] : [])
                ]);
            const matchedTypeOption = typesToRender.find(
              t => t.toLowerCase() === (s.type || '').trim().toLowerCase()
            );
            const isCustomType = !matchedTypeOption;
            const isCustomTitleMode = customTitleModes[s.id] || isCustomType;
            const rawSuggestions = TYPE_TITLE_MAPPING[s.type] || TYPE_TITLE_MAPPING[matchedTypeOption || ''] || [];
            const sectionAvailable = isSectionAvailable(s);
            const unavailableFieldClass = !sectionAvailable ? 'blur-[1.5px] opacity-60 pointer-events-none select-none' : '';
            const isExpanded = Boolean(expandedSectionParts[s.id]) && sectionAvailable;
            const isMCQ = isMcqSectionType(s.type);
            const isLong = s.type.toUpperCase() === 'LONG';
            const supportsSubParts =
              isLong ||
              Boolean(s.subParts && s.subParts.length > 0) ||
              (isMCQ && isEnglishSubject && !is4thTo8thEnglish) ||
              (isEnglishSubject && ['SUMMARY', 'LETTER', 'ESSAY', 'TRANSLATE'].includes(s.type.toUpperCase()));

            const baseSuggestions = rawSuggestions.map(rs => {
              const isUrduType = isUrdu(s.type);
              const clean = rs.replace('(?)', s.attemptCount.toString()).split(' (')[0];

              if (isUrduType) {
                let urduBody = clean;
                if (s.type.toUpperCase() === 'SHORT') urduBody = `کوئی سے ${s.attemptCount} مختصر سوالات کے جوابات دیں`;
                if (s.type.toUpperCase() === 'LONG') urduBody = `کوئی سے ${s.attemptCount} تفصیلی سوالات کے جوابات دیں`;
                if (isMcqSectionType(s.type)) urduBody = "تمام سوالات کے جوابات دیں";
                return `سوال نمبر ${idx + 1}. ${urduBody}`;
              }
              return `Q${idx + 1}. ${clean}`;
            });

            // Include explicit "any X out of Y" suggestion and current title so dropdown always matches
            const outOfSuggestion = s.type.toUpperCase() === 'SHORT'
              ? `Q${idx + 1}. Write short answers to any ${s.attemptCount} out of ${s.questionCount} questions.`
              : s.type.toUpperCase() === 'LONG'
                ? `Q${idx + 1}. Attempt any ${s.attemptCount} out of ${s.questionCount} long questions.`
                : null;

            const suggestions = Array.from(new Set([
              ...(s.title ? [s.title] : []),
              ...baseSuggestions,
              ...(outOfSuggestion ? [outOfSuggestion] : [])
            ]));

            const sectionBorderStyle = getSectionBoxBorderStyles(s.type);
            const questionNumberLabel = sequentialQuestionLabels[idx] || `Q.${idx + 1}`;

            return (
              <div
                key={s.id}
                className={`space-y-2 ${!sectionAvailable ? 'relative group cursor-not-allowed' : ''}`}
                title={!sectionAvailable ? 'Content not selected' : undefined}
              >
                {!sectionAvailable && (
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute inset-0 z-30 flex items-center justify-center rounded-xl bg-slate-900/15">
                    <div className="bg-slate-900 text-white text-xs font-black tracking-wide px-4 py-1.5 rounded-lg shadow-xl border border-white/25 flex items-center gap-2">
                      <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                      <span>Content not selected</span>
                    </div>
                  </div>
                )}
                <div className={`${sectionBorderStyle.boxBorder} p-3 lg:p-2.5 rounded-xl grid grid-cols-12 gap-2.5 lg:gap-2 items-center transition-all shadow-sm ${!sectionAvailable ? 'opacity-65 saturate-50 select-none' : ''}`}>
                  
                  {/* QUESTION NUMBER (Auto-sequenced Q.1, Q.2 (a), Q.2 (b), Q.3...) */}
                  <div className="col-span-3 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 text-center mb-1">
                      Q. No
                    </label>
                    <div className={`w-full bg-slate-900 border border-slate-900 text-white text-[11px] lg:text-[11px] font-black py-2 lg:py-1.5 px-1 rounded-lg text-center whitespace-nowrap tabular-nums shadow-xs ${!sectionAvailable ? 'opacity-85' : ''}`}>
                      {questionNumberLabel}
                    </div>
                  </div>

                  {/* HEADING (Mobile: 4 cols, Desktop: 1 or 2 cols) */}
                  <div className={`col-span-4 ${isFixedEnglish ? 'lg:col-span-2' : 'lg:col-span-1'} ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 mb-1">
                      Heading
                    </label>
                    <select
                      value={s.heading || 'None'}
                      onChange={e => handleUpdateSection(s.id, 'heading', e.target.value)}
                      className="w-full bg-white text-slate-900 text-[11px] lg:text-[10px] p-2 lg:p-1.5 rounded-lg border border-slate-300 outline-none focus:border-slate-900 cursor-pointer font-bold"
                    >
                      {SECTION_HEADINGS.map(h => (
                        <option key={h} value={h} className="bg-white text-slate-900">{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* TYPE (Mobile: 5 cols, Desktop: 1 or 2 cols) */}
                  <div className={`col-span-5 ${isFixedEnglish ? 'lg:col-span-2' : 'lg:col-span-1'} ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 mb-1">
                      Type
                    </label>
                    {isCustomType ? (
                      <div className="flex gap-1">
                        <input
                          value={s.type}
                          onChange={e => handleUpdateSection(s.id, 'type', e.target.value)}
                          className={`w-full text-[11px] lg:text-[10px] p-2 lg:p-1.5 rounded-lg border outline-none font-bold font-urdu ${sectionBorderStyle.typeSelect}`}
                          placeholder="Type..."
                          autoFocus
                        />
                        <button 
                          type="button"
                          onClick={() => handleUpdateSection(s.id, 'type', is12thEnglish ? ENGLISH_12TH_ALLOWED_TYPES[0] : (is11thEnglish ? ENGLISH_11TH_ALLOWED_TYPES[0] : (is4thTo8thEnglish ? ENGLISH_4TH_TO_8TH_ALLOWED_TYPES[0] : 'MCQ')))} 
                          className="p-1 text-gold-500 hover:text-theme-text-main" 
                          title="Reset to list"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <select
                        value={matchedTypeOption || s.type}
                        onChange={e => handleUpdateSection(s.id, 'type', e.target.value)}
                        className={`w-full text-[11px] lg:text-[10px] p-2 lg:p-1.5 rounded-lg border outline-none cursor-pointer font-bold ${sectionBorderStyle.typeSelect} ${isUrdu(s.type) ? 'font-urdu' : ''}`}
                      >
                        {typesToRender.map(t => (
                          <option key={t} value={t} className={`bg-gray-800 text-theme-text-main ${isUrdu(t) ? 'font-urdu' : ''}`}>
                            {t}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* DISPLAY TITLES - ENG & URDU (Hidden for Fixed English; permanent headings appear in Paper Preview) */}
                  {!isFixedEnglish && (
                    <div className={`col-span-12 lg:col-span-2 ${unavailableFieldClass}`}>
                      <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 mb-1">
                        Display Titles (Eng & Urdu)
                      </label>
                      <div className="flex flex-col gap-1.5">
                        {/* English Title Input */}
                        <div className="flex gap-1 items-center">
                          {isCustomTitleMode ? (
                            <>
                              <textarea
                                value={s.title}
                                onChange={e => handleUpdateSection(s.id, 'title', e.target.value)}
                                onKeyDown={e => handleTitleKeyDown(e, s.id, 'title')}
                                className="w-full bg-gray-800 text-theme-text-main text-[11px] lg:text-[10px] p-1.5 rounded-md border border-gold-500/60 outline-none resize-none overflow-hidden min-h-[32px] lg:min-h-[30px]"
                                placeholder="English Title (e.g. Q2. Attempt any 5 out of 8 questions)"
                                rows={1}
                              />
                              {!isCustomType && (
                                <button
                                  type="button"
                                  onClick={() => setCustomTitleModes(prev => ({ ...prev, [s.id]: false }))}
                                  className="p-1 text-gold-500 hover:text-[#0F172A] shrink-0"
                                  title="Switch back to preset titles"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <select
                                value={s.title}
                                onChange={e => {
                                  if (e.target.value === 'OTHER_TITLE') {
                                    setCustomTitleModes(prev => ({ ...prev, [s.id]: true }));
                                  } else {
                                    handleUpdateSection(s.id, 'title', e.target.value);
                                  }
                                }}
                                className="w-full bg-gray-800 text-theme-text-main text-[11px] lg:text-[10px] p-1.5 rounded-md border border-gray-700 outline-none focus:border-gold-500"
                              >
                                {suggestions.map(title => (
                                  <option key={title} value={title} className="bg-gray-800">{title}</option>
                                ))}
                                <option value="OTHER_TITLE" className="bg-gray-800">Manual Entry...</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => setCustomTitleModes(prev => ({ ...prev, [s.id]: true }))}
                                className="p-1 bg-white text-slate-900 border border-slate-300 hover:bg-slate-900 hover:text-white rounded shrink-0 transition-colors"
                                title="Write custom English title"
                              >
                                <Edit size={12} />
                              </button>
                            </>
                          )}
                        </div>

                        {/* Urdu Title Input */}
                        <textarea
                          value={s.titleUrdu || ''}
                          onChange={e => handleUpdateSection(s.id, 'titleUrdu', e.target.value)}
                          onKeyDown={e => handleTitleKeyDown(e, s.id, 'titleUrdu')}
                          className="w-full bg-white text-slate-900 font-semibold text-[11px] lg:text-[10px] p-1.5 rounded-md border border-slate-300 outline-none focus:border-slate-900 font-urdu text-right resize-none overflow-hidden min-h-[32px] lg:min-h-[30px]"
                          placeholder="اردو عنوان"
                          dir="rtl"
                          rows={1}
                        />
                      </div>
                    </div>
                  )}

                  {/* MARKS VISIBILITY (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className={`col-span-3 lg:col-span-1 ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 text-center mb-1 truncate">
                      Marks Vis.
                    </label>
                    <div className="flex items-center justify-center gap-1 bg-white p-1.5 lg:p-1 rounded-lg border border-slate-300">
                      <button
                        type="button"
                        onClick={() => handleUpdateSection(s.id, 'hideSectionMarks', !s.hideSectionMarks)}
                        className={`p-1 rounded transition-colors ${s.hideSectionMarks ? 'text-red-600 bg-red-50' : 'text-emerald-700 bg-emerald-50'}`}
                        title={s.hideSectionMarks ? "Section Total Marks Hidden" : "Section Total Marks Visible"}
                      >
                        {s.hideSectionMarks ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateSection(s.id, 'hideSubPartMarks', !s.hideSubPartMarks)}
                        className={`p-1 rounded transition-colors ${s.hideSubPartMarks ? 'text-red-600 bg-red-50' : 'text-emerald-700 bg-emerald-50'}`}
                        title={s.hideSubPartMarks ? "Individual Question Marks Hidden" : "Individual Question Marks Visible"}
                      >
                        <Hash size={13} />
                      </button>
                    </div>
                  </div>

                  {/* TOTAL QS (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className={`col-span-3 lg:col-span-1 ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 text-center mb-1 truncate">
                      Total Qs
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={getMaxQuestionsForType(s.type)}
                      value={s.questionCount}
                      onChange={e => {
                        const maxQs = getMaxQuestionsForType(s.type);
                        const val = Math.min(maxQs, Math.max(1, parseInt(e.target.value) || 1));
                        handleUpdateSection(s.id, 'questionCount', val);
                      }}
                      className="w-full bg-white text-slate-900 text-[11px] p-1.5 rounded-lg border border-slate-300 text-center outline-none focus:border-slate-900 font-bold"
                    />
                  </div>

                  {/* ATTEMPT (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className={`col-span-3 lg:col-span-1 ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 text-center mb-1 truncate">
                      Attempt
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={Math.min(s.questionCount, getMaxQuestionsForType(s.type))}
                      value={s.attemptCount}
                      onChange={e => {
                        const maxAttempt = Math.min(s.questionCount, getMaxQuestionsForType(s.type));
                        handleUpdateSection(s.id, 'attemptCount', Math.min(maxAttempt, Math.max(1, parseInt(e.target.value) || 1)));
                      }}
                      className="w-full bg-white text-slate-900 font-black text-[11px] p-1.5 rounded-lg border border-slate-300 text-center outline-none focus:border-slate-900"
                    />
                  </div>

                  {/* MARKS / Q (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className={`col-span-3 lg:col-span-1 ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 text-center mb-1 truncate">
                      Marks/Q
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      disabled={isLong && !!(s.subParts && s.subParts.length > 0)}
                      value={s.marksPerQuestion}
                      onChange={e => handleUpdateSection(s.id, 'marksPerQuestion', Math.max(1, parseInt(e.target.value) || 1))}
                      className={`w-full bg-white text-slate-900 text-[11px] p-1.5 rounded-lg border border-slate-300 text-center outline-none focus:border-slate-900 font-bold ${isLong && s.subParts && s.subParts.length > 0 ? 'opacity-60 cursor-not-allowed bg-slate-100' : ''}`}
                    />
                  </div>

                  {/* MANDATORY CHAPTERS (Mobile: 8 cols, Desktop: 2 cols) */}
                  <div className={`col-span-8 lg:col-span-2 ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 mb-1">
                      Chapters
                    </label>
                    <ChapterSelector
                      id={s.id}
                      selectedChapters={s.specificChapters || []}
                      availableChapters={availableChapters}
                      onChange={chapters => handleUpdateSection(s.id, 'specificChapters', chapters)}
                      isOpen={openChapterDropdownId === s.id}
                      onToggle={() => setOpenChapterDropdownId(openChapterDropdownId === s.id ? null : s.id)}
                      emptyLabel={`All Selected (${availableChapters.length})`}
                    />
                  </div>

                  {/* ACTIONS (Mobile: 4 cols, Desktop: 1 col) */}
                  <div className={`col-span-4 lg:col-span-1 ${unavailableFieldClass}`}>
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-slate-900 text-center mb-1">
                      Actions
                    </label>
                    <div className="flex justify-center items-center gap-1 p-0.5 lg:p-0 rounded-lg">
                      {supportsSubParts && (
                        <button
                          type="button"
                          onClick={() => handleToggleParts(s.id)}
                          className={`p-1.5 rounded-lg border transition-all ${isExpanded ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-900 hover:text-white'}`}
                          title="Configure Sub-parts (a, b) or Alternatives (OR)"
                        >
                          <ListTree size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveSection(s.id)}
                        className="bg-white text-red-600 border border-red-300 p-1.5 hover:bg-red-600 hover:text-white rounded-lg transition-all"
                        title="Remove Part"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* EXPANDED SUB-PARTS (LONG, ENGLISH MCQS, AND BOARD OR-SECTIONS) */}
                {supportsSubParts && isExpanded && (
                  <div className={`ml-2 lg:ml-6 p-3 ${sectionBorderStyle.subPartsWrapper} rounded-xl animate-fadeIn space-y-2`}>
                    <div className="flex justify-between items-center mb-1 text-[10px] font-black uppercase tracking-widest text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>Manage Sub-parts for {questionNumberLabel} ({s.type})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddPart(s.id)}
                        className="bg-slate-900 text-white border border-slate-900 px-2.5 py-0.5 rounded hover:bg-slate-800 transition-all flex items-center gap-1 text-[10px] font-bold"
                      >
                        <Plus size={10} /> Add Part
                      </button>
                    </div>

                    <div className="space-y-2 lg:space-y-1.5">
                      <div className="hidden lg:grid lg:grid-cols-12 gap-2 text-[8px] font-black uppercase text-slate-900 tracking-tighter px-1">
                        <div className={`${isFixedEnglish ? 'col-span-3' : 'col-span-2'} text-center`}>Type</div>
                        {!isFixedEnglish && <div className="col-span-2">Instructions</div>}
                        <div className="col-span-1 text-center">Marks</div>
                        <div className={`${isFixedEnglish ? 'col-span-2' : 'col-span-1'} text-center`}>Total Qs</div>
                        <div className={`${isFixedEnglish ? 'col-span-2' : 'col-span-1'} text-center`}>Attempt</div>
                        <div className="col-span-2 text-center">Chapters</div>
                        <div className={`${isFixedEnglish ? 'col-span-1' : 'col-span-2'} text-center`}>Alternative?</div>
                        <div className="col-span-1 text-center">Action</div>
                      </div>

                      {s.subParts?.map((part, pIdx) => {
                        const basePartTypes = (isMCQ && isEnglishSubject)
                          ? topicEnglishMcqSubtypes
                          : typesToRender;
                        const partTypes = is12thEnglish
                          ? (isMCQ ? [...ENGLISH_12TH_MCQ_SUBTYPES] : [...ENGLISH_12TH_ALLOWED_TYPES])
                          : is11thEnglish
                          ? (isMCQ ? [...ENGLISH_11TH_MCQ_SUBTYPES] : [...ENGLISH_11TH_ALLOWED_TYPES])
                          : is10thEnglish
                          ? (isMCQ ? [...ENGLISH_MCQ_SUBTYPES] : [...ENGLISH_10TH_ALLOWED_TYPES])
                          : is4thTo8thEnglish
                          ? [...ENGLISH_4TH_TO_8TH_ALLOWED_TYPES]
                          : deduplicateTypes([
                              ...basePartTypes,
                              ...(part.type ? [part.type] : [])
                            ]);
                        const matchedPartType = partTypes.find(
                          pt => pt.toLowerCase() === (part.type || s.type || '').trim().toLowerCase()
                        );
                        const maxPartQuestions = getMaxQuestionsForType(part.type || s.type);
                        const partBorderStyle = getSectionBoxBorderStyles(part.type || s.type);
                        const partAvailable = isSubPartAvailable(s, part);

                        return (
                          <div
                            key={part.id}
                            className={`relative group ${!partAvailable ? 'cursor-not-allowed' : ''}`}
                            title={!partAvailable ? 'Content not selected' : undefined}
                          >
                            {!partAvailable && (
                              <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute inset-0 z-30 flex items-center justify-center rounded-lg bg-slate-900/15">
                                <div className="bg-slate-900 text-white text-[11px] font-black tracking-wide px-3 py-1 rounded-lg shadow-xl border border-white/25 flex items-center gap-1.5">
                                  <AlertTriangle size={12} className="text-amber-400 shrink-0" />
                                  <span>Content not selected</span>
                                </div>
                              </div>
                            )}
                            <div className={`grid grid-cols-12 gap-2 items-center p-2.5 lg:p-2 rounded-lg ${partBorderStyle.subPartRow} ${!partAvailable ? 'blur-[1.5px] opacity-55 saturate-50 pointer-events-none select-none' : ''}`}>
                              <div className={isFixedEnglish ? 'col-span-12 lg:col-span-3' : 'col-span-6 lg:col-span-2'}>
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 mb-0.5">Type</label>
                                <select
                                  value={matchedPartType || part.type || s.type}
                                  onChange={e => handleUpdatePart(s.id, part.id, 'type', e.target.value)}
                                  className={`w-full border rounded p-1 text-[10px] outline-none font-bold ${partBorderStyle.typeSelect}`}
                                >
                                  {partTypes.map(pt => (
                                    <option key={pt} value={pt} className="bg-white text-slate-900">{pt}</option>
                                  ))}
                                </select>
                              </div>

                              {!isFixedEnglish && (
                                <div className="col-span-6 lg:col-span-2">
                                  <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 mb-0.5">Instructions</label>
                                  <input
                                    value={part.label}
                                    onChange={e => handleUpdatePart(s.id, part.id, 'label', e.target.value)}
                                    className="w-full bg-white border border-slate-300 rounded p-1 text-[10px] text-slate-900 font-semibold outline-none focus:border-slate-900"
                                    placeholder="Instruction Text"
                                  />
                                </div>
                              )}

                              <div className="col-span-4 lg:col-span-1">
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 text-center mb-0.5">Marks</label>
                                <input
                                  type="number"
                                  value={part.marks}
                                  onChange={e => handleUpdatePart(s.id, part.id, 'marks', parseInt(e.target.value) || 0)}
                                  className="w-full bg-white border border-slate-300 rounded p-1 text-[10px] text-slate-900 font-black text-center outline-none focus:border-slate-900"
                                />
                              </div>

                              <div className={`col-span-4 ${isFixedEnglish ? 'lg:col-span-2' : 'lg:col-span-1'}`}>
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 text-center mb-0.5">Total Qs</label>
                                <input
                                  type="number"
                                  min="1"
                                  max={maxPartQuestions}
                                  value={part.questionCount || 0}
                                  onChange={e => handleUpdatePart(s.id, part.id, 'questionCount', Math.min(maxPartQuestions, Math.max(1, parseInt(e.target.value) || 1)))}
                                  className="w-full bg-white border border-slate-300 rounded p-1 text-[10px] text-slate-900 font-bold text-center outline-none focus:border-slate-900"
                                />
                              </div>

                              <div className={`col-span-4 ${isFixedEnglish ? 'lg:col-span-2' : 'lg:col-span-1'}`}>
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 text-center mb-0.5">Attempt</label>
                                <input
                                  type="number"
                                  min="1"
                                  max={Math.min(part.questionCount || maxPartQuestions, maxPartQuestions)}
                                  value={part.attemptCount || 0}
                                  onChange={e => handleUpdatePart(s.id, part.id, 'attemptCount', Math.min(part.questionCount || maxPartQuestions, maxPartQuestions, Math.max(1, parseInt(e.target.value) || 1)))}
                                  className="w-full bg-white border border-slate-300 rounded p-1 text-[10px] text-slate-900 font-black text-center outline-none focus:border-slate-900"
                                />
                              </div>

                              <div className="col-span-6 lg:col-span-2">
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 mb-0.5">Chapters</label>
                                <ChapterSelector
                                  id={part.id}
                                  selectedChapters={part.specificChapters || []}
                                  availableChapters={availableChapters}
                                  onChange={chapters => handleUpdatePart(s.id, part.id, 'specificChapters', chapters)}
                                  isOpen={openChapterDropdownId === part.id}
                                  onToggle={() => setOpenChapterDropdownId(openChapterDropdownId === part.id ? null : part.id)}
                                  emptyLabel={`All Selected (${availableChapters.length})`}
                                />
                              </div>

                              <div className={`col-span-4 ${isFixedEnglish ? 'lg:col-span-1' : 'lg:col-span-2'} flex flex-col lg:flex-row justify-center items-center`}>
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 mb-0.5">Alternative?</label>
                                {pIdx > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdatePart(s.id, part.id, 'isAlternative', !part.isAlternative)}
                                    className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-tighter transition-all ${part.isAlternative ? 'bg-slate-900 text-white border border-slate-900' : 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-900 hover:text-white'}`}
                                  >
                                    {part.isAlternative ? <Check size={10} /> : null}
                                    {part.isAlternative ? 'OR' : 'Seq'}
                                  </button>
                                ) : (
                                  <span className="lg:hidden text-[9px] text-slate-700 font-bold">—</span>
                                )}
                              </div>

                              <div className="col-span-2 lg:col-span-1 flex flex-col lg:flex-row justify-center items-center">
                                <label className="block lg:hidden text-[8px] font-black uppercase text-slate-900 mb-0.5">Action</label>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePart(s.id, part.id)}
                                  className="bg-white text-red-600 border border-red-300 p-1 hover:bg-red-600 hover:text-white rounded-lg transition-all"
                                  title="Remove sub-part"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </div>

        {/* FOOTER ACTION BAR */}
        <div className="pt-2.5 sm:pt-3 mt-1 sm:mt-2 border-t border-gray-700 flex items-center justify-end gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              className="!w-auto px-4 text-xs h-9"
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleApply}
              disabled={isSaving || isLoadingQuestionPool || activeSectionsPreview.length === 0}
              className="!w-auto px-5 text-xs h-9 font-black"
            >
              <span>{isSaving ? "Saving..." : "Use Pattern & Generate Paper"}</span>
              <ChevronRight size={15} className="ml-1" />
            </Button>
          </div>
        </div>

      </div>
    </div>
  );
};
