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
  sortSectionsByStandardSequence
} from './PaperPatterns';
import { Button } from './Button';
import { savePattern } from '../services/patternService';
import {
  getQuestionTypesForSubject,
  getCachedQuestionTypesForSubjectSync,
  registerQuestionTypes,
  deduplicateTypes,
  canonicalizeTypeForDisplay,
  matchesQuestionType,
  renumberSectionTitlesInPlace,
  sortSectionsByBoardSequence
} from '../services/questionTypeService';
import { 
  X, Plus, Trash2, Clock, Layers, BookOpen, 
  Eye, EyeOff, Hash, ListTree, Sparkles, AlertTriangle, 
  Sliders, ChevronRight, Check, BookmarkCheck, Edit
} from 'lucide-react';

interface CustomPatternModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyPattern: (pattern: PaperPattern) => void;
  classLevel: string;
  subject: string;
  availableChapters: Chapter[];
  user?: User;
  initialPattern?: PaperPattern | null;
  boardPattern?: PaperPattern | null;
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
  scopedQuestionPool = [],
  isLoadingQuestionPool = false
}) => {
  const isEnglishSubject = (subject || '').toLowerCase() === 'english';

  const [patternName, setPatternName] = useState(
    initialPattern?.name || boardPattern?.name || `${subject || 'Class'} Custom Test Pattern`
  );
  const [timeAllowed, setTimeAllowed] = useState(
    initialPattern?.timeAllowed || boardPattern?.timeAllowed || '2:00 Hours'
  );
  const [sections, setSections] = useState<PaperPatternSection[]>([]);
  const [customTitleModes, setCustomTitleModes] = useState<Record<string, boolean>>({});
  const [expandedSectionParts, setExpandedSectionParts] = useState<Record<string, boolean>>({});
  const [openChapterDropdownId, setOpenChapterDropdownId] = useState<string | null>(null);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [dynamicSubjectTypes, setDynamicSubjectTypes] = useState<string[]>(() =>
    getCachedQuestionTypesForSubjectSync(subject)
  );
  const userHasEditedRef = useRef(false);

  // Reset edit guard when modal closes
  useEffect(() => {
    if (!isOpen) {
      userHasEditedRef.current = false;
    }
  }, [isOpen]);

  // Sync dynamic question types from database + quietly backfill any uploaded types found in scopedQuestionPool
  useEffect(() => {
    if (!isOpen) return;
    const poolTypes = deduplicateTypes(scopedQuestionPool.map(q => q.type || ''));
    const chapterTypes = deduplicateTypes(availableChapters.flatMap(ch => ch.availableQuestionTypes || []));
    const extraTypes = deduplicateTypes([...poolTypes, ...chapterTypes]);

    setDynamicSubjectTypes(getCachedQuestionTypesForSubjectSync(subject, extraTypes));

    let cancelled = false;
    getQuestionTypesForSubject(subject, false, extraTypes)
      .then(merged => {
        if (!cancelled) setDynamicSubjectTypes(merged);
      })
      .catch(() => {});

    if (poolTypes.length > 0 && subject) {
      registerQuestionTypes(subject, poolTypes).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, subject, scopedQuestionPool, availableChapters]);

  // Helper: order any list of types strictly according to the subject's Full Board Pattern sequence
  const sortTypesByBoardOrder = useMemo(() => {
    return (typesList: string[]): string[] => {
      const unique = deduplicateTypes(typesList);
      const boardSecs = boardPattern?.sections || [];
      return [...unique].sort((a, b) => {
        const idxA = boardSecs.findIndex(bs => matchesQuestionType(a, bs.type, isEnglishSubject));
        const idxB = boardSecs.findIndex(bs => matchesQuestionType(b, bs.type, isEnglishSubject));
        const inBoardA = idxA !== -1;
        const inBoardB = idxB !== -1;
        if (inBoardA && inBoardB) return idxA - idxB;
        if (inBoardA) return -1;
        if (inBoardB) return 1;
        return getSectionSortRank(a) - getSectionSortRank(b);
      });
    };
  }, [boardPattern, isEnglishSubject]);

  // STRICTLY the question types that actually exist in the selected subject & selected chapters/topics
  const topicAvailableTypes = useMemo(() => {
    if (scopedQuestionPool.length > 0) {
      const rawPoolTypes = scopedQuestionPool
        .map(q => canonicalizeTypeForDisplay(q.type || '', isEnglishSubject))
        .filter(Boolean);

      // If English MCQ subtypes exist in selected topics, ensure 'MCQ' is available as a section type
      const hasEnglishMcqSubtype =
        isEnglishSubject &&
        rawPoolTypes.some(t =>
          ENGLISH_MCQ_SUBTYPES.some(sub => sub.toLowerCase() === t.toLowerCase())
        );

      const sectionTypes = rawPoolTypes.filter(t => {
        if (!isEnglishSubject) return true;
        // Keep English MCQ subtypes in sub-part selectors rather than cluttering main section types unless no MCQ exists
        return !ENGLISH_MCQ_SUBTYPES.some(sub => sub.toLowerCase() === t.toLowerCase());
      });

      if (hasEnglishMcqSubtype) {
        sectionTypes.unshift('MCQ');
      }

      // If a matching Board Pattern section type label exists (e.g. Urdu casing), prefer its clean label
      const boardSecs = boardPattern?.sections || [];
      const mappedToBoardLabels = sectionTypes.map(t => {
        const boardMatch = boardSecs.find(bs => matchesQuestionType(t, bs.type, isEnglishSubject));
        return boardMatch ? boardMatch.type : t;
      });

      const finalList = sortTypesByBoardOrder(mappedToBoardLabels);
      if (finalList.length > 0) return finalList;
    }

    // Fallback while loading or if selected chapters have no uploaded questions yet:
    // Use the subject's Board Pattern types first, then selected chapters' metadata types
    if (boardPattern && boardPattern.sections && boardPattern.sections.length > 0) {
      return deduplicateTypes(boardPattern.sections.map(s => s.type));
    }
    const chapterMetaTypes = deduplicateTypes(
      availableChapters.flatMap(ch => ch.availableQuestionTypes || []).map(t => canonicalizeTypeForDisplay(t, isEnglishSubject))
    );
    if (chapterMetaTypes.length > 0) {
      return sortTypesByBoardOrder(chapterMetaTypes);
    }
    return dynamicSubjectTypes.length > 0
      ? dynamicSubjectTypes
      : (isEnglishSubject ? ENGLISH_SPECIFIC_TYPES : PREDEFINED_TYPES);
  }, [scopedQuestionPool, boardPattern, availableChapters, dynamicSubjectTypes, isEnglishSubject, sortTypesByBoardOrder]);

  // English MCQ subtypes actually present in selected topics
  const topicEnglishMcqSubtypes = useMemo(() => {
    if (!isEnglishSubject) return ENGLISH_MCQ_SUBTYPES;
    if (scopedQuestionPool.length === 0) return ENGLISH_MCQ_SUBTYPES;
    const present = ENGLISH_MCQ_SUBTYPES.filter(sub =>
      scopedQuestionPool.some(q => matchesQuestionType(q.type, sub, true))
    );
    return present.length > 0 ? present : ENGLISH_MCQ_SUBTYPES;
  }, [isEnglishSubject, scopedQuestionPool]);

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

  // Initialize sections from existing custom pattern OR by default from the subject's Full Board Pattern
  // filtered to ONLY the types present in the selected subject & topics, strictly in Board Pattern sequence.
  useEffect(() => {
    if (!isOpen) return;
    if (userHasEditedRef.current) return;
    // Wait until scoped question pool finishes loading so topic-based filtering is exact
    if (isLoadingQuestionPool) return;

    const validChapterNums = new Set(
      availableChapters.map(ch => {
        const match = ch.name.match(/\d+/);
        return match ? match[0] : ch.name;
      })
    );

    const hasPool = scopedQuestionPool.length > 0;
    const poolHasType = (typeStr: string) =>
      !hasPool || scopedQuestionPool.some(q => matchesQuestionType(q.type, typeStr, isEnglishSubject));

    const buildSectionFromType = (type: string, idx: number): PaperPatternSection => {
      const upper = type.toUpperCase();
      const isMcq = upper === 'MCQ' || matchesQuestionType(type, 'MCQ', isEnglishSubject);
      const isShort = upper === 'SHORT' || matchesQuestionType(type, 'SHORT', isEnglishSubject);
      const isLong = upper === 'LONG' || matchesQuestionType(type, 'LONG', isEnglishSubject);
      const poolCount = scopedQuestionPool.filter(q => matchesQuestionType(q.type, type, isEnglishSubject)).length;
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
        const isMCQSec = s.type.toUpperCase() === 'MCQ';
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
        processed.push({
          ...s,
          heading: (!s.heading || s.heading === 'None') && autoHeading !== 'None' ? autoHeading : (s.heading || 'None'),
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
      setTimeAllowed(initialPattern.timeAllowed || boardPattern?.timeAllowed || '2:00 Hours');
      const prepared = prepareSectionsFromTemplate(initialPattern.sections, false);
      const sorted = sortSectionsByBoardSequence(
        prepared,
        boardPattern,
        isEnglishSubject,
        sortSectionsByStandardSequence,
        getSectionSortRank
      ).map((s, index) => ({
        ...s,
        title: s.title || getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject) || `Q${index + 1}. Attempt all.`,
        titleUrdu: s.titleUrdu || getAutoUrduTitle(s.type, s.attemptCount, s.marksPerQuestion, index) || ''
      }));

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
    } else if (boardPattern && boardPattern.sections && boardPattern.sections.length > 0) {
      // DEFAULT: Load the subject's Full Board Pattern filtered to the user's selected topics,
      // preserving exact Board Pattern sequence!
      const filteredBoardSections = prepareSectionsFromTemplate(boardPattern.sections, true);
      let finalSections: PaperPatternSection[];

      if (filteredBoardSections.length > 0) {
        // Keep exact Board Pattern order and cleanly re-number Q1, Q2, Q3...
        finalSections = renumberSectionTitlesInPlace(filteredBoardSections).map((s, index) => ({
          ...s,
          title: s.title || getAutoTitle(s.type, s.attemptCount, s.marksPerQuestion, index, isEnglishSubject) || `Q${index + 1}. Attempt all.`,
          titleUrdu: s.titleUrdu || getAutoUrduTitle(s.type, s.attemptCount, s.marksPerQuestion, index) || ''
        }));
      } else {
        // Selected topics only contain custom types not present in the board pattern -> build from those types
        finalSections = topicAvailableTypes.map((type, idx) => buildSectionFromType(type, idx));
      }

      const baseLabel = boardPattern.name
        ? (boardPattern.name.toLowerCase().includes('custom') ? boardPattern.name : `${boardPattern.name} (Custom)`)
        : `${subject || 'Class'} Custom Pattern`;
      setPatternName(baseLabel);
      setTimeAllowed(boardPattern.timeAllowed || '2:00 Hours');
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
    } else {
      // No predefined Board Pattern exists for this subject -> build from selected topics' available types
      const fallbackTypes = topicAvailableTypes.length > 0 ? topicAvailableTypes : ['MCQ', 'Short', 'Long'];
      const built = sortSectionsByStandardSequence(
        fallbackTypes.map((type, idx) => buildSectionFromType(type, idx)),
        isEnglishSubject
      );
      setPatternName(`${subject || 'Class'} Custom Test Pattern`);
      setTimeAllowed('2:00 Hours');
      setSections(built);
      setCustomTitleModes({});
      setExpandedSectionParts({});
    }
  }, [isOpen, initialPattern, boardPattern, subject, isEnglishSubject, availableChapters, scopedQuestionPool, isLoadingQuestionPool, topicAvailableTypes]);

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

  const handleAddSection = () => {
    userHasEditedRef.current = true;
    const sectionId = generateId();
    // Pick the next available type from the user's selected subject & topics (preferring one not yet added)
    const unusedType = topicAvailableTypes.find(
      t => !sections.some(s => matchesQuestionType(s.type, t, isEnglishSubject))
    );
    const type = unusedType || topicAvailableTypes[0] || 'Short';

    // Borrow defaults from subject's Full Board Pattern if a matching section exists
    const boardTemplate = boardPattern?.sections?.find(bs =>
      matchesQuestionType(type, bs.type, isEnglishSubject)
    );

    const isMcq = matchesQuestionType(type, 'MCQ', isEnglishSubject);
    const isShort = matchesQuestionType(type, 'SHORT', isEnglishSubject);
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
      return sortSectionsByBoardSequence(
        combined,
        boardPattern,
        isEnglishSubject,
        sortSectionsByStandardSequence,
        getSectionSortRank
      );
    });
  };

  const getMaxQuestionsForType = (typeVal: string): number => {
    const upper = (typeVal || '').trim().toUpperCase();
    if (upper === 'MCQ') return 100;
    if (upper === 'LONG') return 20;
    if (upper === 'SHORT') return 50;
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

        // When section type changes, auto-assign heading and clear stale subParts if type changed
        if (field === 'type') {
          const autoHeading = getAutoSectionHeading(String(value));
          if (autoHeading !== 'None') {
            nextSection.heading = autoHeading;
          }
          if (!matchesQuestionType(String(value), s.type, isEnglishSubject)) {
            nextSection.subParts = [];
            setExpandedSectionParts(p => ({ ...p, [id]: false }));
          }
        }

        // Auto-update display titles if not in manual/custom title mode
        if (field === 'type' || field === 'attemptCount' || field === 'marksPerQuestion' || field === 'heading' || field === 'questionCount') {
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
        return sortSectionsByBoardSequence(
          updated,
          boardPattern,
          isEnglishSubject,
          sortSectionsByStandardSequence,
          getSectionSortRank
        );
      }

      return updated;
    });
  };

  const handleToggleParts = (id: string) => {
    setExpandedSectionParts(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddPart = (sectionId: string) => {
    userHasEditedRef.current = true;
    setSections(prev => prev.map(s => {
      if (s.id !== sectionId) return s;
      const isMCQSec = s.type.toUpperCase() === 'MCQ';
      const isLongSec = s.type.toUpperCase() === 'LONG';
      const hasExistingSubParts = Boolean(s.subParts && s.subParts.length > 0);
      if (!isLongSec && !isMCQSec && !hasExistingSubParts) return s;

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
  };

  const handleUpdatePart = (sectionId: string, partId: string, field: keyof PaperPatternSectionPart, value: any) => {
    userHasEditedRef.current = true;
    setSections(prev => prev.map(s => {
      if (s.id !== sectionId) return s;
      const isMCQSec = s.type.toUpperCase() === 'MCQ';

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
    }));
  };

  const handleRemovePart = (sectionId: string, partId: string) => {
    userHasEditedRef.current = true;
    setSections(prev => prev.map(s => {
      if (s.id !== sectionId) return s;
      const isMCQSec = s.type.toUpperCase() === 'MCQ';
      const parts = s.subParts?.filter(p => p.id !== partId);
      if (isMCQSec && parts && parts.length > 0) {
        const totalPartQs = parts.reduce((acc, p) => acc + (p.questionCount || 0), 0);
        const totalPartAttempts = parts.reduce((acc, p) => acc + (p.attemptCount || 0), 0);
        return { ...s, subParts: parts, questionCount: totalPartQs, attemptCount: totalPartAttempts };
      }
      const totalPartMarks = calculateMarksFromSubParts(parts, s.marksPerQuestion);
      return { ...s, subParts: parts, marksPerQuestion: totalPartMarks };
    }));
  };

  const handleRemoveSection = (id: string) => {
    if (sections.length <= 1) {
      alert("At least 1 section is required in the pattern.");
      return;
    }

    userHasEditedRef.current = true;
    setSections(prev => {
      const filtered = prev.filter(s => s.id !== id);
      return sortSectionsByBoardSequence(
        filtered,
        boardPattern,
        isEnglishSubject,
        sortSectionsByStandardSequence,
        getSectionSortRank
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

    setIsSaving(true);
    // Guarantee strict Board Pattern sequence before applying
    const sortedSections = sortSectionsByBoardSequence(
      sections,
      boardPattern,
      isEnglishSubject,
      sortSectionsByStandardSequence,
      getSectionSortRank
    );
    const calculatedTotal = sortedSections.reduce(
      (acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 
      0
    );

    const patternId = initialPattern?.id || `custom-pattern-${Date.now()}`;
    const patternObj: PaperPattern = {
      id: patternId,
      name: patternName.trim(),
      description: boardPattern?.name ? `Customized from ${boardPattern.name}` : 'Custom pattern configured by user',
      totalMarks: calculatedTotal,
      timeAllowed: timeAllowed,
      classLevel: classLevel,
      subject: subject,
      sections: sortedSections
    };

    try {
      onApplyPattern(patternObj);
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
        count: scopedQuestionPool.filter(q => matchesQuestionType(q.type, type, isEnglishSubject)).length
      }))
      .filter(e => e.count > 0);

    const compactLabel = entries.length > 0
      ? entries
          .slice(0, 3)
          .map(e => {
            const upper = e.type.toUpperCase();
            const shortTag = upper === 'MCQ' ? 'M' : upper === 'SHORT' ? 'S' : upper === 'LONG' ? 'L' : e.type;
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
  }, [scopedQuestionPool, topicAvailableTypes, isEnglishSubject]);

  if (!isOpen) return null;

  const totalCalculatedMarks = sections.reduce(
    (acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 
    0
  );
  const totalQuestionsCount = sections.reduce(
    (acc, s) => acc + (s.questionCount || 0), 
    0
  );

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
                  {boardPattern?.name
                    ? `Board Pattern Base: ${boardPattern.name} • Showing only selected chapters/topics' types in Board sequence.`
                    : `Showing only selected chapters/topics' question types in Board sequence.`}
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
            <div className="col-span-2 lg:col-span-4">
              <label className="text-[10px] font-black uppercase text-theme-text-muted tracking-wider block mb-1">
                Pattern Title
              </label>
              <input
                type="text"
                value={patternName}
                onChange={e => setPatternName(e.target.value)}
                placeholder="e.g. Mid Term Exam Pattern"
                className="w-full bg-gray-800 text-theme-text-main text-xs font-bold px-3 py-2 rounded-lg border border-gray-700 outline-none focus:border-gold-500 transition-colors"
              />
            </div>

            <div className="col-span-2 sm:col-span-1 lg:col-span-2">
              <label className="text-[10px] font-black uppercase text-theme-text-muted tracking-wider block mb-1 flex items-center gap-1">
                <Clock size={12} className="text-gold-500" /> Time Allowed
              </label>
              <input
                type="text"
                value={timeAllowed}
                onChange={e => setTimeAllowed(e.target.value)}
                placeholder="e.g. 2:00 Hours"
                className="w-full bg-gray-800 text-theme-text-main text-xs font-semibold px-3 py-2 rounded-lg border border-gray-700 outline-none focus:border-gold-500 transition-colors"
              />
            </div>

            <div className="col-span-2 sm:col-span-1 lg:col-span-6 flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2.5 sm:gap-3.5 pt-2 sm:pt-0 border-t sm:border-t-0 lg:border-l border-gray-700 lg:pl-3">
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
          <div className="flex justify-between items-center mb-2 pb-2 border-b border-gray-700/60 lg:shrink-0">
            <h3 className="text-xs sm:text-sm font-bold text-theme-text-main uppercase tracking-widest flex items-center gap-2">
              <Layers className="text-gold-500" size={16} /> Part Configuration
            </h3>
            <Button 
              onClick={handleAddSection} 
              variant="secondary" 
              className="!w-auto text-[11px] py-1 px-3 font-black"
            >
              <Plus size={14} className="mr-1" /> Add New Part
            </Button>
          </div>

          {/* TABLE COLUMN LABELS (Desktop/Laptop only - Mobile shows inline labels per card) */}
          <div className="hidden lg:grid lg:grid-cols-12 gap-2 text-[10px] font-black text-theme-text-sub px-2 uppercase tracking-widest lg:shrink-0">
            <div className="col-span-1 text-center">Heading</div>
            <div className="col-span-1 text-center">Type</div>
            <div className="col-span-3">Display Titles (Eng & Urdu)</div>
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
            // Strictly show ONLY the types available in the user's selected subject & topics (plus current section type so select never breaks)
            const typesToRender = deduplicateTypes([
              ...topicAvailableTypes,
              ...(s.type ? [s.type] : [])
            ]);
            const matchedTypeOption = typesToRender.find(
              t => t.toLowerCase() === (s.type || '').trim().toLowerCase()
            );
            const isCustomType = !matchedTypeOption;
            const isCustomTitleMode = customTitleModes[s.id] || isCustomType;
            const rawSuggestions = TYPE_TITLE_MAPPING[s.type] || TYPE_TITLE_MAPPING[matchedTypeOption || ''] || [];
            const isExpanded = expandedSectionParts[s.id];
            const isMCQ = s.type.toUpperCase() === 'MCQ';
            const isLong = s.type.toUpperCase() === 'LONG';
            const supportsSubParts = isLong || Boolean(s.subParts && s.subParts.length > 0) || (isMCQ && isEnglishSubject);

            const baseSuggestions = rawSuggestions.map(rs => {
              const isUrduType = isUrdu(s.type);
              const clean = rs.replace('(?)', s.attemptCount.toString()).split(' (')[0];

              if (isUrduType) {
                let urduBody = clean;
                if (s.type.toUpperCase() === 'SHORT') urduBody = `کوئی سے ${s.attemptCount} مختصر سوالات کے جوابات دیں`;
                if (s.type.toUpperCase() === 'LONG') urduBody = `کوئی سے ${s.attemptCount} تفصیلی سوالات کے جوابات دیں`;
                if (s.type.toUpperCase() === 'MCQ') urduBody = "تمام سوالات کے جوابات دیں";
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

            return (
              <div key={s.id} className="space-y-2">
                <div className="bg-gray-900/60 border border-gray-700 p-3 lg:p-2.5 rounded-xl grid grid-cols-12 gap-2.5 lg:gap-2 items-center hover:border-gold-500/50 transition-colors">
                  
                  {/* HEADING (Mobile: 6 cols, Desktop: 1 col) */}
                  <div className="col-span-6 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub mb-1">
                      Heading
                    </label>
                    <select
                      value={s.heading || 'None'}
                      onChange={e => handleUpdateSection(s.id, 'heading', e.target.value)}
                      className="w-full bg-gray-800 text-theme-text-main text-[11px] lg:text-[10px] p-2 lg:p-1.5 rounded-lg border border-gray-700 outline-none focus:border-gold-500 cursor-pointer font-bold"
                    >
                      {SECTION_HEADINGS.map(h => (
                        <option key={h} value={h} className="bg-gray-800">{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* TYPE (Mobile: 6 cols, Desktop: 1 col) */}
                  <div className="col-span-6 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub mb-1">
                      Type
                    </label>
                    {isCustomType ? (
                      <div className="flex gap-1">
                        <input
                          value={s.type}
                          onChange={e => handleUpdateSection(s.id, 'type', e.target.value)}
                          className="w-full bg-gray-800 text-theme-text-main text-[11px] lg:text-[10px] p-2 lg:p-1.5 rounded-lg border border-gold-500/50 outline-none font-urdu"
                          placeholder="Type..."
                          autoFocus
                        />
                        <button 
                          type="button"
                          onClick={() => handleUpdateSection(s.id, 'type', 'MCQ')} 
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
                        className={`w-full bg-gray-800 text-theme-text-main text-[11px] lg:text-[10px] p-2 lg:p-1.5 rounded-lg border border-gray-700 outline-none focus:border-gold-500 cursor-pointer font-bold ${isUrdu(s.type) ? 'font-urdu' : ''}`}
                      >
                        {typesToRender.map(t => (
                          <option key={t} value={t} className={`bg-gray-800 ${isUrdu(t) ? 'font-urdu' : ''}`}>
                            {t}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* DISPLAY TITLES - ENG & URDU (Mobile: 12 cols, Desktop: 3 cols) */}
                  <div className="col-span-12 lg:col-span-3">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub mb-1">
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
                              className="p-1 text-gold-500 hover:bg-gold-500/10 rounded shrink-0"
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
                        className="w-full bg-gray-800 text-gold-500 text-[11px] lg:text-[10px] p-1.5 rounded-md border border-gray-700 outline-none focus:border-gold-500 font-urdu text-right resize-none overflow-hidden min-h-[32px] lg:min-h-[30px]"
                        placeholder="اردو عنوان"
                        dir="rtl"
                        rows={1}
                      />
                    </div>
                  </div>

                  {/* MARKS VISIBILITY (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className="col-span-3 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub text-center mb-1 truncate">
                      Marks Vis.
                    </label>
                    <div className="flex items-center justify-center gap-1 bg-gray-800 p-1.5 lg:p-1 rounded-lg border border-gray-700">
                      <button
                        type="button"
                        onClick={() => handleUpdateSection(s.id, 'hideSectionMarks', !s.hideSectionMarks)}
                        className={`p-1 rounded transition-colors ${s.hideSectionMarks ? 'text-red-400 bg-red-500/10' : 'text-emerald-400 bg-emerald-500/10'}`}
                        title={s.hideSectionMarks ? "Section Total Marks Hidden" : "Section Total Marks Visible"}
                      >
                        {s.hideSectionMarks ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateSection(s.id, 'hideSubPartMarks', !s.hideSubPartMarks)}
                        className={`p-1 rounded transition-colors ${s.hideSubPartMarks ? 'text-red-400 bg-red-500/10' : 'text-emerald-400 bg-emerald-500/10'}`}
                        title={s.hideSubPartMarks ? "Individual Question Marks Hidden" : "Individual Question Marks Visible"}
                      >
                        <Hash size={13} />
                      </button>
                    </div>
                  </div>

                  {/* TOTAL QS (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className="col-span-3 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub text-center mb-1 truncate">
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
                      className="w-full bg-gray-800 text-theme-text-main text-[11px] p-1.5 rounded-lg border border-gray-700 text-center outline-none focus:border-gold-500 font-bold"
                    />
                  </div>

                  {/* ATTEMPT (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className="col-span-3 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub text-center mb-1 truncate">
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
                      className="w-full bg-gray-800 text-gold-500 font-bold text-[11px] p-1.5 rounded-lg border border-gray-700 text-center outline-none focus:border-gold-500"
                    />
                  </div>

                  {/* MARKS / Q (Mobile: 3 cols, Desktop: 1 col) */}
                  <div className="col-span-3 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub text-center mb-1 truncate">
                      Marks/Q
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      disabled={isLong && !!(s.subParts && s.subParts.length > 0)}
                      value={s.marksPerQuestion}
                      onChange={e => handleUpdateSection(s.id, 'marksPerQuestion', Math.max(1, parseInt(e.target.value) || 1))}
                      className={`w-full bg-gray-800 text-theme-text-main text-[11px] p-1.5 rounded-lg border border-gray-700 text-center outline-none focus:border-gold-500 font-bold ${isLong && s.subParts && s.subParts.length > 0 ? 'opacity-50 cursor-not-allowed bg-gray-950' : ''}`}
                    />
                  </div>

                  {/* MANDATORY CHAPTERS (Mobile: 8 cols, Desktop: 2 cols) */}
                  <div className="col-span-8 lg:col-span-2">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub mb-1">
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
                  <div className="col-span-4 lg:col-span-1">
                    <label className="block lg:hidden text-[9px] font-black uppercase tracking-wider text-theme-text-sub text-center mb-1">
                      Actions
                    </label>
                    <div className="flex justify-center items-center gap-1 bg-gray-800/60 lg:bg-transparent p-1 lg:p-0 rounded-lg border border-gray-700/60 lg:border-0">
                      {supportsSubParts && (
                        <button
                          type="button"
                          onClick={() => handleToggleParts(s.id)}
                          className={`p-1.5 rounded transition-all ${isExpanded ? 'bg-gold-500 text-black' : 'text-gold-500 hover:bg-gold-500/10'}`}
                          title="Configure Sub-parts (a, b) or Alternatives (OR)"
                        >
                          <ListTree size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveSection(s.id)}
                        className="text-red-400 p-1.5 hover:bg-red-500/10 rounded transition-all"
                        title="Remove Part"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* EXPANDED SUB-PARTS (LONG, ENGLISH MCQS, AND BOARD OR-SECTIONS) */}
                {supportsSubParts && isExpanded && (
                  <div className="ml-2 lg:ml-6 p-3 bg-gray-850/80 border border-gold-500/30 rounded-xl animate-fadeIn space-y-2">
                    <div className="flex justify-between items-center mb-1 text-[10px] font-black uppercase tracking-widest text-gold-500">
                      <div className="flex items-center gap-2">
                        <span>Manage Sub-parts for Question {idx + 1} ({s.type})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddPart(s.id)}
                        className="bg-gold-500/10 text-gold-500 border border-gold-500/30 px-2.5 py-0.5 rounded hover:bg-gold-500 hover:text-black transition-all flex items-center gap-1 text-[10px]"
                      >
                        <Plus size={10} /> Add Part
                      </button>
                    </div>

                    <div className="space-y-2 lg:space-y-1.5">
                      <div className="hidden lg:grid lg:grid-cols-12 gap-2 text-[8px] font-black uppercase text-theme-text-sub tracking-tighter px-1">
                        <div className="col-span-2 text-center">Type</div>
                        <div className="col-span-2">Instructions</div>
                        <div className="col-span-1 text-center">Marks</div>
                        <div className="col-span-1 text-center">Total Qs</div>
                        <div className="col-span-1 text-center">Attempt</div>
                        <div className="col-span-2 text-center">Chapters</div>
                        <div className="col-span-2 text-center">Alternative?</div>
                        <div className="col-span-1 text-center">Action</div>
                      </div>

                      {s.subParts?.map((part, pIdx) => {
                        const basePartTypes = (isMCQ && isEnglishSubject)
                          ? topicEnglishMcqSubtypes
                          : typesToRender;
                        const partTypes = deduplicateTypes([
                          ...basePartTypes,
                          ...(part.type ? [part.type] : [])
                        ]);
                        const matchedPartType = partTypes.find(
                          pt => pt.toLowerCase() === (part.type || s.type || '').trim().toLowerCase()
                        );
                        const maxPartQuestions = getMaxQuestionsForType(part.type || s.type);

                        return (
                          <div key={part.id} className="grid grid-cols-12 gap-2 items-center bg-gray-950/40 p-2.5 lg:p-2 rounded-lg border border-gray-700/50">
                            <div className="col-span-6 lg:col-span-2">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub mb-0.5">Type</label>
                              <select
                                value={matchedPartType || part.type || s.type}
                                onChange={e => handleUpdatePart(s.id, part.id, 'type', e.target.value)}
                                className="w-full bg-gray-900 border border-gray-700 rounded p-1 text-[10px] text-theme-text-main outline-none focus:border-gold-500 font-bold"
                              >
                                {partTypes.map(pt => (
                                  <option key={pt} value={pt} className="bg-gray-800">{pt}</option>
                                ))}
                              </select>
                            </div>

                            <div className="col-span-6 lg:col-span-2">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub mb-0.5">Instructions</label>
                              <input
                                value={part.label}
                                onChange={e => handleUpdatePart(s.id, part.id, 'label', e.target.value)}
                                className="w-full bg-gray-900 border border-gray-700 rounded p-1 text-[10px] text-theme-text-main outline-none focus:border-gold-500"
                                placeholder="Instruction Text"
                              />
                            </div>

                            <div className="col-span-4 lg:col-span-1">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub text-center mb-0.5">Marks</label>
                              <input
                                type="number"
                                value={part.marks}
                                onChange={e => handleUpdatePart(s.id, part.id, 'marks', parseInt(e.target.value) || 0)}
                                className="w-full bg-gray-900 border border-gray-700 rounded p-1 text-[10px] text-gold-500 font-black text-center outline-none focus:border-gold-500"
                              />
                            </div>

                            <div className="col-span-4 lg:col-span-1">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub text-center mb-0.5">Total Qs</label>
                              <input
                                type="number"
                                min="1"
                                max={maxPartQuestions}
                                value={part.questionCount || 0}
                                onChange={e => handleUpdatePart(s.id, part.id, 'questionCount', Math.min(maxPartQuestions, Math.max(1, parseInt(e.target.value) || 1)))}
                                className="w-full bg-gray-900 border border-gray-700 rounded p-1 text-[10px] text-theme-text-main font-bold text-center outline-none focus:border-gold-500"
                              />
                            </div>

                            <div className="col-span-4 lg:col-span-1">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub text-center mb-0.5">Attempt</label>
                              <input
                                type="number"
                                min="1"
                                max={Math.min(part.questionCount || maxPartQuestions, maxPartQuestions)}
                                value={part.attemptCount || 0}
                                onChange={e => handleUpdatePart(s.id, part.id, 'attemptCount', Math.min(part.questionCount || maxPartQuestions, maxPartQuestions, Math.max(1, parseInt(e.target.value) || 1)))}
                                className="w-full bg-gray-900 border border-gray-700 rounded p-1 text-[10px] text-gold-500 font-bold text-center outline-none focus:border-gold-500"
                              />
                            </div>

                            <div className="col-span-6 lg:col-span-2">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub mb-0.5">Chapters</label>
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

                            <div className="col-span-4 lg:col-span-2 flex flex-col lg:flex-row justify-center items-center">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub mb-0.5">Alternative?</label>
                              {pIdx > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePart(s.id, part.id, 'isAlternative', !part.isAlternative)}
                                  className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-tighter transition-all ${part.isAlternative ? 'bg-gold-500 text-black border-gold-500' : 'bg-gray-800 text-theme-text-sub border border-gray-700 hover:text-theme-text-main'}`}
                                >
                                  {part.isAlternative ? <Check size={10} /> : null}
                                  {part.isAlternative ? 'OR (Alternative)' : 'Sequential'}
                                </button>
                              ) : (
                                <span className="lg:hidden text-[9px] text-gray-500 font-bold">—</span>
                              )}
                            </div>

                            <div className="col-span-2 lg:col-span-1 flex flex-col lg:flex-row justify-center items-center">
                              <label className="block lg:hidden text-[8px] font-black uppercase text-theme-text-sub mb-0.5">Action</label>
                              <button
                                type="button"
                                onClick={() => handleRemovePart(s.id, part.id)}
                                className="text-red-400 p-1 hover:bg-red-500/10 rounded transition-all"
                                title="Remove sub-part"
                              >
                                <Trash2 size={13} />
                              </button>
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
              disabled={isSaving || sections.length === 0}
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
