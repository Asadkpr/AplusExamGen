import React, { useState, useEffect, useMemo } from 'react';
import { Button } from './Button';
import { Input } from './Input'; 
import { CLASSES, SUBJECTS_BY_CLASS, CARD_COLORS, ADMIN_INSTITUTE_NAME } from '../constants';
import { getSubjects } from '../services/subjectService';
import { getChapters } from '../services/chapterService';
import { getPatterns, getPatternsByClassAndSubject } from '../services/patternService';
import { getQuestionsForChapters } from '../services/questionService';
import { BubbleSheetPosition, Chapter, QuestionType, Question, PaperPatternSection, User, PaperPattern, Subtopic, SavedPaper, PaperPatternSectionPart } from '../types';
import { savePaper, updatePaper } from '../services/paperService';
import { syncService } from '../services/syncService';
import { updateUser, touchUserActivity, refreshUserProfile } from '../services/authService';
import {
  evaluateUserAccess,
  verifyAndRecordPaperGeneration,
  UserAccessEvaluation,
  isAdminAccount,
} from '../services/subscriptionService';
import { SubscriptionLockModal } from './SubscriptionLockModal';
import { PrintablePaper } from './PrintablePaper';
import { CustomPatternModal } from './CustomPatternModal';
import { sortSectionsByStandardSequence, getSectionSortRank } from './PaperPatterns';
import {
  matchesQuestionType,
  sortSectionsByBoardSequence,
  renumberSectionTitlesInPlace,
  deduplicateTypes,
  canonicalizeTypeForDisplay,
  getStrictSubjectDefaultTypes
} from '../services/questionTypeService';
import {
  isPunjabEnglishBoardClass,
  is9thEnglishClass,
  is10thEnglishClass,
  is11thEnglishClass,
  is12thEnglishClass,
  is4thTo8thEnglishClass,
  isMcqSectionType,
  isGroupedSubPartSection,
  ENGLISH_10TH_ALLOWED_TYPES,
  ENGLISH_11TH_ALLOWED_TYPES,
  ENGLISH_12TH_ALLOWED_TYPES,
  ENGLISH_4TH_TO_8TH_ALLOWED_TYPES,
  resolveDefaultBoardPattern,
  applyFixed9thEnglishHeadings,
  applyFixed10thEnglishHeadings,
  apply11thEnglishPreviewAdjustments,
  apply12thEnglishPreviewAdjustments,
  apply4thTo8thEnglishAdjustments
} from '../services/punjabEnglishBoardPatterns';
import { useBackHandler, pushBackGuard } from '../services/backNavigationService';
import { renderFormattedTextWithLatex } from '../services/latexTableRenderer';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { 
  ArrowLeft, CheckSquare, Square, ChevronRight, ChevronDown, CheckCircle, 
  Printer, RefreshCw, AlertCircle, Save, GraduationCap, 
  FileText, Check, Plus, Trash2, Download, Wand2, Fingerprint,
  Eraser, FileType, FileDown, Key, Database, Home, Type as TypeIcon, Layout, Layers,
  Shuffle, Repeat, MoreVertical, X, AlignJustify, Settings, Lock, ListFilter,
  Tag, AlertTriangle, BookOpen, Search, MousePointer2, Scissors, Sliders, Sparkles, Clock
} from 'lucide-react';


interface GeneratePaperProps {
  user: User;
  onBack: () => void;
  initialPattern?: PaperPattern; 
  initialPaper?: SavedPaper;
  onUserUpdated?: (updatedUser: User) => void;
}

const STEPS_INFO = [
  { num: 1, label: "Class" },
  { num: 2, label: "Subject" },
  { num: 3, label: "Chapters" },
  { num: 4, label: "Pattern" },
  { num: 5, label: "Questions" },
  { num: 6, label: "Medium" },
  { num: 7, label: "Preview" },
];

const isUrdu = (text: string) => /[\u0600-\u06FF]/.test(text || '');

const isUrduStyleSubject = (subject: string) => {
  const s = (subject || '').toLowerCase();
  return s.includes('urdu') || s.includes('islam') || s.includes('pak study') || s.includes('pak studies') || s.includes('arab') || s.includes('per') || s.includes('ethic') || s.includes('quran') || /[\u0600-\u06FF]/.test(subject || '');
};

const isEnglishSubject = (subject: string) => {
  return (subject || '').toLowerCase().includes('english');
};

// Internal utility to render formatted text, equations, and LaTeX tables in selection UI
const renderFormattedPreview = (text: string) => {
  if (!text) return null;
  const hasUrdu = /[\u0600-\u06FF]/.test(text);
  return (
    <span className={`${hasUrdu ? 'font-urdu text-right block' : ''} whitespace-pre-wrap`} dir={hasUrdu ? 'rtl' : 'ltr'}>
      {renderFormattedTextWithLatex(text, { variant: 'preview', isUrduContext: hasUrdu })}
    </span>
  );
};

const getSectionTagStyles = (type: string) => {
  const upper = type.toUpperCase();
  
  // 🔹 URDU & ISLAMIYAT TYPES (GOLD)
  if (isUrdu(type) || upper.includes('تشریح') || upper.includes('ترجمہ') || upper.includes('خلاصہ')) {
    return 'bg-[#FBF6EE] text-[#94703C] border-[#E6D5B8] ring-[#E6D5B8]/30';
  }
  
  // 🔹 OBJECTIVE / GRAMMAR (BLUE)
  if (isMcqSectionType(upper) || ['VERB', 'SPELLING', 'MEANING', 'ANTONYM', 'PREPOSITION', 'GRAMMAR', 'SYNONYM'].some(t => upper.includes(t))) {
    return 'bg-blue-100 text-blue-700 border-blue-200 ring-blue-100';
  }
  
  // 🔹 CONCEPTUAL / SHORT (EMERALD)
  if (upper.includes('SHORT')) {
    return 'bg-emerald-100 text-emerald-700 border-emerald-200 ring-emerald-100';
  }
  
  // 🔹 THEORY / LONG (PURPLE)
  if (upper.includes('LONG') || upper.includes('THEORY')) {
    return 'bg-purple-100 text-purple-700 border-purple-200 ring-purple-100';
  }
  
  // 🔹 APPLIED / MATH (ORANGE)
  if (upper.includes('NUMERICAL') || upper.includes('PROBLEM') || upper.includes('CALC')) {
    return 'bg-orange-100 text-orange-700 border-orange-200 ring-orange-100';
  }
  
  // 🔹 CREATIVE WRITING (ROSE)
  if (['ESSAY', 'LETTER', 'STORY', 'DIALOGUE', 'APPLICATION'].some(t => upper.includes(t))) {
    return 'bg-rose-100 text-rose-700 border-rose-200 ring-rose-100';
  }
  
  // 🔹 COMPREHENSION / ANALYSIS (CYAN)
  if (['TRANSLATE', 'SUMMARY', 'PARAPHRASE', 'PASSAGE', 'VOICE', 'COMPREHENSION', 'CRITICAL'].some(t => upper.includes(t))) {
    return 'bg-cyan-100 text-cyan-700 border-cyan-200 ring-cyan-100';
  }
  
  // 🔹 VOCABULARY / OTHER (AMBER)
  if (['IDIOMS', 'SENTENCES', 'ALTERNATE', 'PAIR', 'PUNCTUATION'].some(t => upper.includes(t))) {
    return 'bg-amber-100 text-amber-700 border-amber-200 ring-amber-100';
  }

  return 'bg-slate-100 text-slate-700 border-slate-200 ring-slate-100';
};

const isChapterMandatory = (chapterName: string, mandatoryNumbers: string[]) => {
  if (!mandatoryNumbers || mandatoryNumbers.length === 0) return false;
  const match = chapterName.match(/\d+/);
  const key = match ? match[0] : chapterName;
  return mandatoryNumbers.includes(key) || mandatoryNumbers.includes(chapterName);
};

export const GeneratePaper: React.FC<GeneratePaperProps> = ({ user, onBack, initialPattern, initialPaper, onUserUpdated }) => {
  const [step, setStep] = useState(1);
  const isUserAdmin = isAdminAccount(user);
  const effectiveInstituteProfile = useMemo(() => {
    if (!isUserAdmin) return user.instituteProfile;
    return {
      instituteType: 'College / Higher Secondary',
      address: '',
      city: '',
      contactNumber: '',
      showLogoOnPapers: true,
      showContactOnPapers: true,
      saveAsDefault: true,
      ...(user.instituteProfile || {}),
      instituteName: ADMIN_INSTITUTE_NAME,
    };
  }, [isUserAdmin, user.instituteProfile]);
  const [lockModalEval, setLockModalEval] = useState<UserAccessEvaluation | null>(null);
  const [isVerifyingQuota, setIsVerifyingQuota] = useState(false);
  const [isRefreshingAccess, setIsRefreshingAccess] = useState(false);
  const hasConsumedQuotaRef = React.useRef<boolean>(Boolean(initialPaper?.id));
  const currentAccessEval = useMemo(() => evaluateUserAccess(user), [user]);

  // Verify live Firestore subscription on mount for non-admin users creating a new paper
  useEffect(() => {
    if (isUserAdmin || initialPaper) return;
    let active = true;
    const checkLiveAccess = async () => {
      try {
        const fresh = await refreshUserProfile(user.id);
        if (!active) return;
        const target = fresh ? { ...user, ...fresh, id: user.id } : user;
        if (fresh && onUserUpdated) {
          onUserUpdated(target);
        }
        const evalResult = evaluateUserAccess(target);
        if (!evalResult.canGeneratePaper) {
          setLockModalEval(evalResult);
        }
      } catch (_) {
        if (!active) return;
        const evalResult = evaluateUserAccess(user);
        if (!evalResult.canGeneratePaper) {
          setLockModalEval(evalResult);
        }
      }
    };
    checkLiveAccess();
    return () => { active = false; };
  }, [user.id, isUserAdmin, initialPaper]);

  const handleRefreshAccessInGenerator = async () => {
    setIsRefreshingAccess(true);
    try {
      const fresh = await refreshUserProfile(user.id);
      const target = fresh ? { ...user, ...fresh, id: user.id } : user;
      if (fresh && onUserUpdated) {
        onUserUpdated(target);
      }
      const evalResult = evaluateUserAccess(target);
      if (evalResult.canGeneratePaper) {
        setLockModalEval(null);
      } else {
        setLockModalEval(evalResult);
      }
    } finally {
      setIsRefreshingAccess(false);
    }
  };
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [selectedSubtopics, setSelectedSubtopics] = useState<string[]>([]);
  const [isSavingPaper, setIsSavingPaper] = useState(false);
  
  const [availablePatterns, setAvailablePatterns] = useState<PaperPattern[]>([]);
  const [selectedPatternId, setSelectedPatternId] = useState<string>('');
  const [originalSections, setOriginalSections] = useState<PaperPatternSection[]>([]);
  const [customPatternDraftSections, setCustomPatternDraftSections] = useState<PaperPatternSection[] | null>(null);
  const [effectiveSections, setEffectiveSections] = useState<PaperPatternSection[]>([]);
  const [paperTime, setPaperTime] = useState<string>('2:00 Hours');
  const [paperCode, setPaperCode] = useState<string>('');
  
  const [autoSelectQuestions, setAutoSelectQuestions] = useState(true);
  const [selectedMedium, setSelectedMedium] = useState<'English' | 'Urdu' | 'Both'>('English');
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [fontSize, setFontSize] = useState(15);
  const [lineSpacing, setLineSpacing] = useState(0); // -10 to 10 scale, 0 is compact default
  const getInitialHeaderStyle = (): 'default' | 'sba' | 'layout3' | 'layout4' | 'layout5' | 'layout6' | 'layout7' | 'layout8' => {
    if (initialPaper?.headerStyle) return initialPaper.headerStyle;
    try {
      const savedLocal = localStorage.getItem(`aplus_default_header_${user.id}`);
      if (savedLocal && ['default', 'sba', 'layout3', 'layout4', 'layout5', 'layout6', 'layout7', 'layout8'].includes(savedLocal)) {
        return savedLocal as any;
      }
    } catch (_) {}
    return user.instituteProfile?.defaultHeaderStyle || 'default';
  };

  const [headerStyle, setHeaderStyle] = useState<'default' | 'sba' | 'layout3' | 'layout4' | 'layout5' | 'layout6' | 'layout7' | 'layout8'>(
    getInitialHeaderStyle()
  );
  const [pageBreakAfterMCQ, setPageBreakAfterMCQ] = useState(false);
  const [bubbleSheetPosition, setBubbleSheetPosition] = useState<BubbleSheetPosition>('none');
  const [papersPerSheet, setPapersPerSheet] = useState<1 | 2>(initialPaper?.papersPerSheet || 1);
  const [showQuestionBorder, setShowQuestionBorder] = useState<boolean>(() => {
    if (initialPaper?.showQuestionBorder !== undefined) return initialPaper.showQuestionBorder;
    try {
      const saved = localStorage.getItem(`aplus_question_border_${user.id}`);
      if (saved !== null) return saved === 'true';
    } catch (_) {}
    return true;
  });

  const handleToggleQuestionBorder = (nextVal: boolean) => {
    setShowQuestionBorder(nextVal);
    try {
      localStorage.setItem(`aplus_question_border_${user.id}`, String(nextVal));
    } catch (_) {}
  };
  const normalizeWatermarkLevel = (val?: number): number => {
    if (val === undefined || val === null || Number.isNaN(Number(val))) return 3;
    const n = Number(val);
    if (n > 10) {
      return Math.max(0, Math.min(10, Math.round((n - 6) / 2)));
    }
    return Math.max(0, Math.min(10, Math.round(n)));
  };

  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(
    normalizeWatermarkLevel(initialPaper?.watermarkOpacity ?? user.instituteProfile?.watermarkOpacity)
  );

  const handleHeaderStyleChange = (newStyle: 'default' | 'sba' | 'layout3' | 'layout4' | 'layout5' | 'layout6' | 'layout7' | 'layout8') => {
    setHeaderStyle(newStyle);
    try {
      localStorage.setItem(`aplus_default_header_${user.id}`, newStyle);
    } catch (_) {}
    if (user.instituteProfile) {
      user.instituteProfile.defaultHeaderStyle = newStyle;
      updateUser({
        ...user,
        instituteProfile: {
          ...user.instituteProfile,
          defaultHeaderStyle: newStyle
        }
      }).catch(() => {});
    }
  };

  useEffect(() => {
    if (!initialPaper?.headerStyle) {
      try {
        const savedLocal = localStorage.getItem(`aplus_default_header_${user.id}`);
        if (savedLocal && ['default', 'sba', 'layout3', 'layout4', 'layout5', 'layout6', 'layout7', 'layout8'].includes(savedLocal)) {
          setHeaderStyle(savedLocal as any);
        } else if (user.instituteProfile?.defaultHeaderStyle) {
          setHeaderStyle(user.instituteProfile.defaultHeaderStyle);
        }
      } catch (_) {
        if (user.instituteProfile?.defaultHeaderStyle) {
          setHeaderStyle(user.instituteProfile.defaultHeaderStyle);
        }
      }
    }
    if (initialPaper?.watermarkOpacity === undefined) {
      setWatermarkOpacity(
        normalizeWatermarkLevel(user.instituteProfile?.watermarkOpacity)
      );
    }
  }, [user.id, user.instituteProfile?.defaultHeaderStyle, user.instituteProfile?.showWatermarkOnPapers, user.instituteProfile?.watermarkOpacity, initialPaper?.headerStyle, initialPaper?.watermarkOpacity]);
  
  // 🔹 Custom Pattern Modal State & Scoped Pool Stats
  const [showCustomPatternModal, setShowCustomPatternModal] = useState(false);
  const [customPoolQuestions, setCustomPoolQuestions] = useState<Question[]>([]);
  const [isLoadingCustomPool, setIsLoadingCustomPool] = useState(false);
  
  // 🔹 Improved State for instant subject loading
  const [subjectsMap, setSubjectsMap] = useState<Record<string, string[]>>(SUBJECTS_BY_CLASS || {});
  const [availableChapters, setAvailableChapters] = useState<Chapter[]>([]);
  const [questionPool, setQuestionPool] = useState<Question[]>([]);
  
  const [sectionSelections, setSectionSelections] = useState<Record<string, string[]>>({});
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>('All');
  
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [isLoadingChapters, setIsLoadingChapters] = useState(false);
  const [isLoadingPatterns, setIsLoadingPatterns] = useState(false);
  const [isSmartSkipping, setIsSmartSkipping] = useState(false);
  const [isInitialLoad, setIsInitialLoad] = useState(true);

  const [mandatoryChapterIds, setMandatoryChapterIds] = useState<string[]>([]);
  const [saveStatusMessage, setSaveStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savedPaperId, setSavedPaperId] = useState<string | null>(initialPaper?.id || null);
  const hasRecordedTodayGenRef = React.useRef<boolean>(Boolean(initialPaper?.id));
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuRef = React.useRef<HTMLDivElement>(null);
  const previewOuterRef = React.useRef<HTMLDivElement>(null);
  const previewScalerRef = React.useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);

  useEffect(() => {
    if (step !== 7) return;
    const SHEET_WIDTH_PX = papersPerSheet === 2 ? 1123 : 794;

    const updateScale = () => {
      const outer = previewOuterRef.current;
      const scaler = previewScalerRef.current;
      if (!outer || !scaler) return;

      const availableWidth = outer.clientWidth;
      if (availableWidth > 0 && availableWidth < SHEET_WIDTH_PX) {
        const nextScale = availableWidth / SHEET_WIDTH_PX;
        setPreviewScale(nextScale);
        setScaledHeight(Math.ceil(scaler.scrollHeight * nextScale));
      } else {
        setPreviewScale(1);
        setScaledHeight(null);
      }
    };

    const t1 = setTimeout(updateScale, 30);
    const t2 = setTimeout(updateScale, 250);
    window.addEventListener('resize', updateScale);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScale);
      if (previewOuterRef.current) observer.observe(previewOuterRef.current);
      if (previewScalerRef.current) observer.observe(previewScalerRef.current);
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', updateScale);
      if (observer) observer.disconnect();
    };
  }, [step, fontSize, lineSpacing, selectedMedium, showAnswerKey, headerStyle, pageBreakAfterMCQ, bubbleSheetPosition, papersPerSheet, showQuestionBorder, sectionSelections]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setIsActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const [swappingSlot, setSwappingSlot] = useState<{ 
    sectionId: string; 
    unitIndex: number; 
    partIndex: number;
    partType?: string;
    partChapters?: string[];
  } | null>(null);

  useEffect(() => {
    pushBackGuard();
  }, [step, showCustomPatternModal, swappingSlot]);

  useBackHandler(() => {
    if (showCustomPatternModal) {
      setShowCustomPatternModal(false);
      return true;
    }
    if (swappingSlot) {
      setSwappingSlot(null);
      return true;
    }
    if (isActionsMenuOpen) {
      setIsActionsMenuOpen(false);
      return true;
    }
    if (step > 1) {
      setStep(prev => prev - 1);
      return true;
    }
    onBack();
    return true;
  });

  const isAdmin = user.email === 'admin' || user.email === 'admin@aplusexamgen.com' || user.id === 'local-admin';
  const isUrduPaper = isUrduStyleSubject(selectedSubject);
  const isEnglish = isEnglishSubject(selectedSubject);

  // 🔹 Pre-fetch all subjects on mount for instant loading (quota-safe cached fetch)
  useEffect(() => {
    const preFetchSubjects = async () => {
      try {
        const allSubjects = await getSubjects(false);
        setSubjectsMap(allSubjects);
      } finally {
        setIsInitialLoad(false);
      }
    };
    preFetchSubjects();
  }, []);

  useEffect(() => {
    if (initialPaper) {
      const paper = initialPaper;
      setSelectedClass(paper.classLevel);
      setSelectedSubject(paper.subject);
      setSelectedChapters(paper.selectedChapterIds || []);
      setSelectedSubtopics(paper.selectedSubtopicIds || []);
      setEffectiveSections(paper.sections);
      setOriginalSections(paper.sections); 
      setSelectedMedium(paper.medium || 'English');
      setFontSize(Math.max(8, Math.min(paper.fontSize || 15, 20)));
      setLineSpacing(paper.lineSpacing !== undefined && paper.lineSpacing !== 2 ? paper.lineSpacing : 0);
      setPaperTime(paper.timeAllowed || '2:00 Hours');
      setPaperCode(paper.paperCode || '');
      setPageBreakAfterMCQ(Boolean(paper.pageBreakAfterMCQ));
      setHeaderStyle(paper.headerStyle || getInitialHeaderStyle());
      setBubbleSheetPosition(paper.bubbleSheetPosition || 'none');
      if (paper.papersPerSheet) setPapersPerSheet(paper.papersPerSheet);
      if (paper.showQuestionBorder !== undefined) setShowQuestionBorder(paper.showQuestionBorder);
      if (paper.watermarkOpacity !== undefined) setWatermarkOpacity(normalizeWatermarkLevel(paper.watermarkOpacity));
      
      const selections: Record<string, string[]> = {};
      paper.questions.forEach(q => {
        if (q.targetSectionId) {
          if (!selections[q.targetSectionId]) selections[q.targetSectionId] = [];
          selections[q.targetSectionId].push(q.id);
        }
      });
      setSectionSelections(selections);
      setStep(7);
      
      const loadBgData = async () => {
         const chs = await getChapters(paper.subject, paper.classLevel, true);
         const activeChs = chs.filter(ch => ch.subtopics && ch.subtopics.length > 0);
         setAvailableChapters(activeChs);
         const chapterIds: string[] = paper.selectedChapterIds ? [...paper.selectedChapterIds] : [];
         const pool = await getQuestionsForChapters(paper.subject, activeChs, chapterIds, false);
         setQuestionPool(pool);
         if (paper.sections.length > 0) setActiveTabId(paper.sections[0].id);
      };
      loadBgData();
    } else if (initialPattern) {
      setSelectedClass(initialPattern.classLevel || '');
      setSelectedSubject(initialPattern.subject || '');
      setSelectedMedium(isUrduStyleSubject(initialPattern.subject || '') ? 'Urdu' : 'English');
      setOriginalSections(initialPattern.sections);
      setEffectiveSections(initialPattern.sections);
      setSelectedPatternId(initialPattern.id);
      setPaperTime(initialPattern.timeAllowed || '2:00 Hours');
      setIsSmartSkipping(true);
      setStep(3);
    } else {
      setStep(1);
    }
  }, [initialPaper, initialPattern, isAdmin]);

  useEffect(() => {
    if (availableChapters.length > 0 && originalSections.length > 0) {
      const allMandatoryNums: string[] = Array.from(new Set(
        originalSections.flatMap((s: PaperPatternSection) => [
          ...(s.specificChapters || []),
          ...(s.subParts?.flatMap((p: PaperPatternSectionPart) => p.specificChapters || []) || [])
        ])
      ));
      
      if (allMandatoryNums.length > 0) {
        const matchingIds = availableChapters
          .filter(ch => isChapterMandatory(ch.name, allMandatoryNums))
          .map(ch => ch.id);
        
        setMandatoryChapterIds(matchingIds);
        setSelectedChapters(prev => [...new Set([...prev, ...matchingIds])]);
        setSelectedSubtopics(prev => {
          const mandatorySubtopicIds = availableChapters
            .filter(ch => matchingIds.includes(ch.id))
            .flatMap(ch => ch.subtopics.map(s => s.id));
          return [...new Set([...prev, ...mandatorySubtopicIds])];
        });
      } else {
        setMandatoryChapterIds([]);
      }
    }
  }, [availableChapters, originalSections]);

  useEffect(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise();
    }
  }, [questionPool, activeTabId, step, sectionSelections, swappingSlot, selectedTopicFilter]);

  const scopedChaptersForCustom = useMemo(() => {
    if (selectedChapters.length === 0) return availableChapters;
    return availableChapters.filter(ch => selectedChapters.includes(ch.id));
  }, [availableChapters, selectedChapters]);

  const isPunjabEnglishDefault = useMemo(
    () => isPunjabEnglishBoardClass(selectedClass, selectedSubject),
    [selectedClass, selectedSubject]
  );

  // Subject's official Full Board Pattern used as default template & sequence reference
  const defaultBoardPattern = useMemo(
    () => resolveDefaultBoardPattern(availablePatterns, selectedClass, selectedSubject),
    [availablePatterns, selectedClass, selectedSubject]
  );

  // Filter any chapter question pool strictly to the user's selected chapters & topics, ordered by chapter/topic sequence
  const filterPoolBySelectedScope = (rawPool: Question[]): Question[] => {
    let pool = rawPool.filter(q => !q.chapterId || selectedChapters.includes(q.chapterId));
    if (selectedSubtopics.length > 0) {
      const allowedTopics = new Set<string>();
      selectedSubtopics.forEach(st => {
        const clean = String(st || '').trim().toLowerCase();
        if (clean) allowedTopics.add(clean);
      });
      availableChapters.forEach(ch => {
        (ch.subtopics || []).forEach(sub => {
          if (selectedSubtopics.includes(sub.id) || selectedSubtopics.includes(sub.name)) {
            if (sub.id) allowedTopics.add(sub.id.trim().toLowerCase());
            if (sub.name) allowedTopics.add(sub.name.trim().toLowerCase());
          }
        });
      });
      pool = pool.filter(q => {
        const qt = (q.subtopic || '').trim().toLowerCase();
        return qt && allowedTopics.has(qt);
      });
    }

    // Order questions cleanly by the user's selected chapter sequence & subtopic sequence
    const chapterOrderMap = new Map<string, number>();
    const topicOrderMap = new Map<string, number>();
    availableChapters.forEach((ch, cIdx) => {
      chapterOrderMap.set(ch.id, cIdx);
      (ch.subtopics || []).forEach((sub, tIdx) => {
        topicOrderMap.set(`${ch.id}__${(sub.name || '').trim().toLowerCase()}`, tIdx);
      });
    });

    return [...pool].sort((a, b) => {
      const chA = chapterOrderMap.get(a.chapterId) ?? 9999;
      const chB = chapterOrderMap.get(b.chapterId) ?? 9999;
      if (chA !== chB) return chA - chB;
      const tA = topicOrderMap.get(`${a.chapterId}__${(a.subtopic || '').trim().toLowerCase()}`) ?? 9999;
      const tB = topicOrderMap.get(`${b.chapterId}__${(b.subtopic || '').trim().toLowerCase()}`) ?? 9999;
      return tA - tB;
    });
  };

  // Preview badges for the Custom Pattern card:
  // For English 9th-12th, always preview the complete Punjab Full Board Pattern sections;
  // for other subjects, preview the selected topics' types in Board Pattern order.
  const customCardPreviewTypes = useMemo(() => {
    if (is12thEnglishClass(selectedClass, selectedSubject)) {
      return [...ENGLISH_12TH_ALLOWED_TYPES];
    }
    if (is11thEnglishClass(selectedClass, selectedSubject)) {
      return [...ENGLISH_11TH_ALLOWED_TYPES];
    }
    if (is10thEnglishClass(selectedClass, selectedSubject)) {
      return [...ENGLISH_10TH_ALLOWED_TYPES];
    }
    if (is4thTo8thEnglishClass(selectedClass, selectedSubject)) {
      return [...ENGLISH_4TH_TO_8TH_ALLOWED_TYPES];
    }
    const boardSecs = defaultBoardPattern?.sections || [];
    const hasEngMcqSubtypes =
      isEnglish &&
      customPoolQuestions.some(q =>
        ['verb', 'spelling', 'meaning', 'grammar'].includes((q.type || '').trim().toLowerCase())
      );
    const poolExtraTypes = customPoolQuestions.length > 0
      ? deduplicateTypes([
          ...(hasEngMcqSubtypes ? ['MCQ'] : []),
          ...customPoolQuestions
            .map(q => canonicalizeTypeForDisplay(q.type || '', isEnglish))
            .filter(t => t && (!isEnglish || !['verb', 'spelling', 'meaning', 'grammar'].includes(t.toLowerCase())))
        ])
      : [];

    const strictTranslateSplit = is10thEnglishClass(selectedClass, selectedSubject);
    if (isPunjabEnglishDefault && boardSecs.length > 0) {
      const boardTypes = deduplicateTypes(boardSecs.map(s => s.type));
      const extrasNotInBoard = poolExtraTypes.filter(
        t => !boardTypes.some(bt => matchesQuestionType(t, bt, isEnglish, strictTranslateSplit))
      );
      return deduplicateTypes([...boardTypes, ...extrasNotInBoard]);
    }
    if (customPoolQuestions.length > 0) {
      const mapped = deduplicateTypes(
        poolExtraTypes.map(t => {
          const bMatch = boardSecs.find(bs => matchesQuestionType(t, bs.type, isEnglish, strictTranslateSplit));
          return bMatch ? bMatch.type : t;
        })
      );
      return [...mapped].sort((a, b) => {
        const idxA = boardSecs.findIndex(bs => matchesQuestionType(a, bs.type, isEnglish, strictTranslateSplit));
        const idxB = boardSecs.findIndex(bs => matchesQuestionType(b, bs.type, isEnglish, strictTranslateSplit));
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return getSectionSortRank(a) - getSectionSortRank(b);
      });
    }
    if (boardSecs.length > 0) {
      return deduplicateTypes(boardSecs.map(s => s.type));
    }
    return getStrictSubjectDefaultTypes(selectedSubject);
  }, [customPoolQuestions, defaultBoardPattern, isEnglish, isPunjabEnglishDefault, selectedClass, selectedSubject]);

  useEffect(() => {
    if (!selectedSubject || !selectedClass || selectedChapters.length === 0) {
      setCustomPoolQuestions([]);
      return;
    }
    if (step !== 4 && !showCustomPatternModal) return;

    let cancelled = false;
    const loadScopedPool = async () => {
      setIsLoadingCustomPool(true);
      try {
        const rawPool = await getQuestionsForChapters(
          selectedSubject,
          availableChapters,
          selectedChapters,
          false,
          selectedClass
        );
        const pool = filterPoolBySelectedScope(rawPool);
        if (!cancelled) {
          setCustomPoolQuestions(pool);
        }
      } catch (e) {
        console.error('Failed loading scoped question pool for custom pattern:', e);
      } finally {
        if (!cancelled) {
          setIsLoadingCustomPool(false);
        }
      }
    };

    loadScopedPool();
    return () => {
      cancelled = true;
    };
  }, [step, showCustomPatternModal, selectedSubject, selectedClass, availableChapters, selectedChapters, selectedSubtopics]);

  useEffect(() => {
    if (selectedSubject && selectedClass) {
      const loadAsyncData = async () => {
        setIsLoadingChapters(true);
        setIsLoadingPatterns(true);
        
        try {
          const chapters = await getChapters(selectedSubject, selectedClass, true);
          setAvailableChapters(chapters.filter(ch => ch.subtopics && ch.subtopics.length > 0));
        } catch (e) {
          console.error(e);
        } finally {
          setIsLoadingChapters(false);
        }

        try {
          const filtered = await getPatternsByClassAndSubject(selectedClass, selectedSubject);
          setAvailablePatterns(filtered);
        } catch (e) {
          console.error(e);
        } finally {
          setIsLoadingPatterns(false);
        }

        if (isSmartSkipping) {
          setStep(3);
          setIsSmartSkipping(false);
        }
      };
      loadAsyncData();
    }
  }, [selectedSubject, selectedClass, isAdmin, isSmartSkipping]);

  const handleClassSelect = (cls: string) => {
    if (cls !== selectedClass) {
      setSelectedClass(cls);
      setSelectedSubject('');
      setSelectedChapters([]);
      setSelectedSubtopics([]);
      setSelectedPatternId('');
      setCustomPatternDraftSections(null);
      setSectionSelections({});
      setQuestionPool([]);
      setAvailableChapters([]);
      setAvailablePatterns([]);
      setMandatoryChapterIds([]);
    }
    getSubjects(true).then(allSubjects => setSubjectsMap(allSubjects)).catch(() => {});
    setStep(2);
  };

  const handleSubjectSelect = (subj: string) => {
    if (subj !== selectedSubject) {
      setSelectedSubject(subj);
      setSelectedMedium(isUrduStyleSubject(subj) ? 'Urdu' : 'English');
      setSelectedChapters([]);
      setSelectedSubtopics([]);
      setSelectedPatternId('');
      setCustomPatternDraftSections(null);
      setSectionSelections({});
      setQuestionPool([]);
      setAvailableChapters([]);
      setAvailablePatterns([]);
      setMandatoryChapterIds([]);
    }
    setStep(3);
  };

  const getSelectedQuestions = (): Question[] => {
    const finalQuestions: Question[] = [];
    const orderedSections = effectiveSections.length > 0 ? effectiveSections : originalSections;
    const visitedIds = new Set<string>();

    // Emit questions strictly in Board Pattern / section sequence
    orderedSections.forEach(sec => {
      visitedIds.add(sec.id);
      const qIds = sectionSelections[sec.id] || [];
      qIds.forEach(id => {
        const found = questionPool.find(q => q.id === id);
        if (found) {
          finalQuestions.push({ ...found, targetSectionId: sec.id });
        }
      });
    });

    (Object.entries(sectionSelections) as [string, string[]][]).forEach(([sectionId, qIds]) => {
      if (visitedIds.has(sectionId)) return;
      qIds.forEach(id => {
        const found = questionPool.find(q => q.id === id);
        if (found) {
          finalQuestions.push({ ...found, targetSectionId: sectionId });
        }
      });
    });

    return finalQuestions;
  };

  const getChaptersDisplay = () => {
    return availableChapters
      .filter(ch => selectedChapters.includes(ch.id))
      .map(ch => {
        const match = ch.name.match(/\d+/);
        return match ? match[0] : ch.name;
      })
      .sort((a, b) => {
        const numA = parseInt(a);
        const numB = parseInt(b);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return a.localeCompare(b);
      })
      .join(', ');
  };

  const matchesType = (questionType: string, patternType: string) => {
    return matchesQuestionType(
      questionType,
      patternType,
      isEnglish,
      is10thEnglishClass(selectedClass, selectedSubject),
      is11thEnglishClass(selectedClass, selectedSubject)
    );
  };

  const triggerAutoSelect = () => {
    const sectionsToUse = originalSections.length > 0 ? originalSections : effectiveSections;
    const newSelections: Record<string, string[]> = {};
    const usedQuestionIds = new Set<string>();
    
    sectionsToUse.forEach(section => {
      const selectionForThisSection: string[] = [];
      const isMCQ = isMcqSectionType(section.type);
      const sectionPool = section.specificChapters && section.specificChapters.length > 0
        ? questionPool.filter(q => {
            const ch = availableChapters.find(c => c.id === q.chapterId);
            return ch && isChapterMandatory(ch.name, section.specificChapters!);
          })
        : questionPool;

      const isGroupedParts = isGroupedSubPartSection(section);
      if ((isMCQ || isGroupedParts) && section.subParts && section.subParts.length > 0) {
        section.subParts.forEach(part => {
           let partPool = sectionPool;
           if (part.specificChapters && part.specificChapters.length > 0) {
             partPool = questionPool.filter(q => {
               const ch = availableChapters.find(c => c.id === q.chapterId);
               return ch && isChapterMandatory(ch.name, part.specificChapters!);
             });
           }
           const targetCount = isMCQ ? (part.questionCount || 0) : Math.max(1, part.questionCount || 1);
           const isTopicPart = ['ESSAY', 'PARAGRAPH'].includes((part.type || section.type || '').trim().toUpperCase());
           const rawMatches = partPool.filter(q =>
             matchesType(q.type, part.type || section.type) &&
             !selectionForThisSection.includes(q.id) &&
             !usedQuestionIds.has(q.id)
           );
           const cleanTopicMatches = (isTopicPart && targetCount > 1)
             ? rawMatches.filter(q => !/^\s*write\s+an?\s+(essay|paragraph)\b/i.test((q.text || '').trim()))
             : rawMatches;
           const preferredMatches = cleanTopicMatches.length >= targetCount ? cleanTopicMatches : rawMatches;
           const fallbackPool = preferredMatches.length >= targetCount
             ? [...preferredMatches]
             : partPool.filter(q => matchesType(q.type, part.type || section.type) && !selectionForThisSection.includes(q.id));

           const usedTexts = new Set<string>();
           for (let k = 0; k < targetCount; k++) {
              const distinctCandidates = fallbackPool.filter(q => {
                const norm = (q.text || q.textUrdu || '').trim().toLowerCase();
                return !norm || !usedTexts.has(norm);
              });
              const pickSource = distinctCandidates.length > 0 ? distinctCandidates : fallbackPool;
              const random = pickSource[Math.floor(Math.random() * pickSource.length)];
              if (random) {
                selectionForThisSection.push(random.id);
                usedQuestionIds.add(random.id);
                const norm = (random.text || random.textUrdu || '').trim().toLowerCase();
                if (norm) usedTexts.add(norm);
                const rmIdx = fallbackPool.indexOf(random);
                if (rmIdx > -1) fallbackPool.splice(rmIdx, 1);
              }
           }
        });
      } else {
        for (let unitIdx = 0; unitIdx < section.questionCount; unitIdx++) {
          if (section.subParts && section.subParts.length > 0) {
            section.subParts.forEach(part => {
              const targetType = part.type || section.type;
              let partPool = sectionPool;
              if (part.specificChapters && part.specificChapters.length > 0) {
                 partPool = questionPool.filter(q => {
                   const ch = availableChapters.find(c => c.id === q.chapterId);
                   return ch && isChapterMandatory(ch.name, part.specificChapters!);
                 });
              }
              const available = partPool.filter(q => 
                matchesType(q.type, targetType) && 
                !selectionForThisSection.includes(q.id) &&
                !usedQuestionIds.has(q.id)
              );
              const pickPool = available.length > 0 ? available : partPool.filter(q => matchesType(q.type, targetType) && !selectionForThisSection.includes(q.id));
              const random = pickPool[Math.floor(Math.random() * pickPool.length)];
              if (random) {
                selectionForThisSection.push(random.id);
                usedQuestionIds.add(random.id);
              }
            });
          } else {
            const available = sectionPool.filter(q => 
              matchesType(q.type, section.type) && 
              !selectionForThisSection.includes(q.id) &&
              !usedQuestionIds.has(q.id)
            );
            const pickPool = available.length > 0 ? available : sectionPool.filter(q => matchesType(q.type, section.type) && !selectionForThisSection.includes(q.id));
            const random = pickPool[Math.floor(Math.random() * pickPool.length)];
            if (random) {
              selectionForThisSection.push(random.id);
              usedQuestionIds.add(random.id);
            }
          }
        }
      }
      newSelections[section.id] = selectionForThisSection;
    });
    setSectionSelections(newSelections);
  };

  const clearCurrentTab = () => {
    if (!activeTabId) return;
    setSectionSelections(prev => ({ ...prev, [activeTabId]: [] }));
  };

  const initializeQuestionSelection = async (forceBypassCache: boolean = false, overrideSections?: PaperPatternSection[]) => {
    setIsLoadingQuestions(true);
    const rawPool = await getQuestionsForChapters(selectedSubject, availableChapters, selectedChapters, forceBypassCache, selectedClass);
    const pool = filterPoolBySelectedScope(rawPool);
    setQuestionPool(pool);
    
    const sectionsToUse = overrideSections || (originalSections.length > 0 ? originalSections : effectiveSections);
    if (sectionsToUse.length > 0) {
      setActiveTabId(sectionsToUse[0].id);
      
      const newSelections: Record<string, string[]> = {};
      const usedQuestionIds = new Set<string>();

      if (autoSelectQuestions) {
        sectionsToUse.forEach(section => {
          const selectionForThisSection: string[] = [];
          const isMCQ = isMcqSectionType(section.type);
          const sectionPool = section.specificChapters && section.specificChapters.length > 0
            ? pool.filter(q => {
                const ch = availableChapters.find(c => c.id === q.chapterId);
                return ch && isChapterMandatory(ch.name, section.specificChapters!);
              })
            : pool;

          const isGroupedParts = isGroupedSubPartSection(section);
          if ((isMCQ || isGroupedParts) && section.subParts && section.subParts.length > 0) {
             section.subParts.forEach(part => {
               let partPool = sectionPool;
               if (part.specificChapters && part.specificChapters.length > 0) {
                 partPool = pool.filter(q => {
                   const ch = availableChapters.find(c => c.id === q.chapterId);
                   return ch && isChapterMandatory(ch.name, part.specificChapters!);
                 });
               }
               const targetCount = isMCQ ? (part.questionCount || 0) : Math.max(1, part.questionCount || 1);
               const isTopicPart = ['ESSAY', 'PARAGRAPH'].includes((part.type || section.type || '').trim().toUpperCase());
               const rawMatches = partPool.filter(q =>
                 matchesType(q.type, part.type || section.type) &&
                 !selectionForThisSection.includes(q.id) &&
                 !usedQuestionIds.has(q.id)
               );
               const cleanTopicMatches = (isTopicPart && targetCount > 1)
                 ? rawMatches.filter(q => !/^\s*write\s+an?\s+(essay|paragraph)\b/i.test((q.text || '').trim()))
                 : rawMatches;
               const preferredMatches = cleanTopicMatches.length >= targetCount ? cleanTopicMatches : rawMatches;
               const fallbackPool = preferredMatches.length >= targetCount
                 ? [...preferredMatches]
                 : partPool.filter(q => matchesType(q.type, part.type || section.type) && !selectionForThisSection.includes(q.id));

               const usedTexts = new Set<string>();
               for (let k = 0; k < targetCount; k++) {
                  const distinctCandidates = fallbackPool.filter(q => {
                    const norm = (q.text || q.textUrdu || '').trim().toLowerCase();
                    return !norm || !usedTexts.has(norm);
                  });
                  const pickSource = distinctCandidates.length > 0 ? distinctCandidates : fallbackPool;
                  const random = pickSource[Math.floor(Math.random() * pickSource.length)];
                  if (random) {
                    selectionForThisSection.push(random.id);
                    usedQuestionIds.add(random.id);
                    const norm = (random.text || random.textUrdu || '').trim().toLowerCase();
                    if (norm) usedTexts.add(norm);
                    const rmIdx = fallbackPool.indexOf(random);
                    if (rmIdx > -1) fallbackPool.splice(rmIdx, 1);
                  }
               }
             });
          } else {
            for (let unitIdx = 0; unitIdx < section.questionCount; unitIdx++) {
              if (section.subParts && section.subParts.length > 0) {
                section.subParts.forEach(part => {
                  const targetType = part.type || section.type;
                  let partPool = pool;
                  if (part.specificChapters && part.specificChapters.length > 0) {
                     partPool = pool.filter(q => {
                       const ch = availableChapters.find(c => c.id === q.chapterId);
                       return ch && isChapterMandatory(ch.name, part.specificChapters!);
                     });
                  }
                  const available = partPool.filter(q => 
                    matchesType(q.type, targetType) && 
                    !selectionForThisSection.includes(q.id) &&
                    !usedQuestionIds.has(q.id)
                  );
                  const pickPool = available.length > 0 ? available : partPool.filter(q => matchesType(q.type, targetType) && !selectionForThisSection.includes(q.id));
                  const random = pickPool[Math.floor(Math.random() * pickPool.length)];
                  if (random) {
                    selectionForThisSection.push(random.id);
                    usedQuestionIds.add(random.id);
                  }
                });
              } else {
                const available = sectionPool.filter(q => 
                  matchesType(q.type, section.type) && 
                  !selectionForThisSection.includes(q.id) &&
                  !usedQuestionIds.has(q.id)
                );
                const pickPool = available.length > 0 ? available : sectionPool.filter(q => matchesType(q.type, section.type) && !selectionForThisSection.includes(q.id));
                const random = pickPool[Math.floor(Math.random() * pickPool.length)];
                if (random) {
                  selectionForThisSection.push(random.id);
                  usedQuestionIds.add(random.id);
                }
              }
            }
          }
          newSelections[section.id] = selectionForThisSection;
        });
        setSectionSelections(newSelections);
      } else {
        sectionsToUse.forEach(s => newSelections[s.id] = []);
      }
    }
    setIsLoadingQuestions(false);
  };

  const totalSelectedCount = (Object.values(sectionSelections) as string[][]).reduce((acc, curr) => acc + curr.length, 0);

  const handleNext = async () => {
    if (step === 1 && selectedClass) setStep(2);
    else if (step === 2 && selectedSubject) setStep(3);
    else if (step === 3 && selectedChapters.length > 0) setStep(4);
    else if (step === 4 && selectedPatternId) { 
        await initializeQuestionSelection(false); 
        setStep(5); 
    }
    else if (step === 5 && totalSelectedCount > 0) {
      const baseSections = originalSections.length > 0 ? originalSections : effectiveSections;
      const updatedSections = baseSections.map(sec => {
        const isMCQ = isMcqSectionType(sec.type);
        if (isMCQ && sec.subParts && sec.subParts.length > 0) {
            return sec;
        }
        if (isGroupedSubPartSection(sec)) {
            return (sectionSelections[sec.id] || []).length > 0 ? sec : null;
        }
        const partsPerQuestion = (sec.subParts && sec.subParts.length > 0) ? sec.subParts.length : 1;
        const totalIds = (sectionSelections[sec.id] || []).length;
        const completeQuestions = Math.floor(totalIds / partsPerQuestion);
        return completeQuestions > 0 ? { 
          ...sec, 
          questionCount: completeQuestions, 
          attemptCount: Math.min(completeQuestions, sec.attemptCount) 
        } : null;
      }).filter((s): s is PaperPatternSection => s !== null);
      // Preserve exact Board Pattern sequence (re-number sequentially if any empty section was removed)
      const sortedUpdated = is9thEnglishClass(selectedClass, selectedSubject)
        ? applyFixed9thEnglishHeadings(updatedSections)
        : is10thEnglishClass(selectedClass, selectedSubject)
        ? applyFixed10thEnglishHeadings(updatedSections)
        : is11thEnglishClass(selectedClass, selectedSubject)
        ? apply11thEnglishPreviewAdjustments(updatedSections)
        : is12thEnglishClass(selectedClass, selectedSubject)
        ? apply12thEnglishPreviewAdjustments(updatedSections)
        : is4thTo8thEnglishClass(selectedClass, selectedSubject)
        ? apply4thTo8thEnglishAdjustments(updatedSections)
        : renumberSectionTitlesInPlace(updatedSections);
      setEffectiveSections(sortedUpdated);
      setStep(6);
    }
    else if (step === 6) {
      if (isVerifyingQuota) return;
      if (!isUserAdmin && !initialPaper && !savedPaperId && !hasConsumedQuotaRef.current) {
        setIsVerifyingQuota(true);
        try {
          const result = await verifyAndRecordPaperGeneration(user);
          if (onUserUpdated) {
            onUserUpdated(result.updatedUser);
          }
          if (!result.allowed) {
            setLockModalEval(result.evaluation);
            return;
          }
          hasConsumedQuotaRef.current = true;
        } finally {
          setIsVerifyingQuota(false);
        }
      }
      if (!paperCode) {
        const code = Math.floor(1000 + Math.random() * 9000).toString();
        setPaperCode(code);
      }
      if (!hasRecordedTodayGenRef.current && !savedPaperId && !initialPaper) {
        hasRecordedTodayGenRef.current = true;
        syncService.optimisticTodayPaperGenerated();
      }
      if (!isUserAdmin && user.id) {
        touchUserActivity(user.id, true).catch(() => {});
      }
      setStep(7);
    }
  };

  const handlePatternSelect = async (p: PaperPattern, draftSections?: PaperPatternSection[]) => {
    // Keep predefined Board Pattern order exact; sort custom patterns strictly in the subject's Board Pattern sequence
    const rawSorted = p.id.startsWith('custom-')
      ? sortSectionsByBoardSequence(p.sections, defaultBoardPattern, isEnglish, sortSectionsByStandardSequence, getSectionSortRank)
      : renumberSectionTitlesInPlace(p.sections);
    const sortedSections = is9thEnglishClass(selectedClass, selectedSubject)
      ? applyFixed9thEnglishHeadings(rawSorted)
      : is10thEnglishClass(selectedClass, selectedSubject)
      ? applyFixed10thEnglishHeadings(rawSorted)
      : is11thEnglishClass(selectedClass, selectedSubject)
      ? apply11thEnglishPreviewAdjustments(rawSorted)
      : is12thEnglishClass(selectedClass, selectedSubject)
      ? apply12thEnglishPreviewAdjustments(rawSorted)
      : is4thTo8thEnglishClass(selectedClass, selectedSubject)
      ? apply4thTo8thEnglishAdjustments(rawSorted)
      : rawSorted;
    setSelectedPatternId(p.id);
    if (p.id.startsWith('custom-') && draftSections && draftSections.length > 0) {
      setCustomPatternDraftSections(draftSections);
    } else if (!p.id.startsWith('custom-')) {
      setCustomPatternDraftSections(null);
    }
    setOriginalSections(sortedSections);
    setEffectiveSections(sortedSections);
    setPaperTime(p.timeAllowed || '2:00 Hours');
    setSectionSelections({});
    await initializeQuestionSelection(false, sortedSections);
    setTimeout(() => setStep(5), 150);
  };

  const clearStaleCustomPattern = () => {
    if (selectedPatternId.startsWith('custom-')) {
      setSelectedPatternId('');
    }
    setCustomPatternDraftSections(null);
  };

  const toggleChapter = (chapterId: string, chapterSubtopics: Subtopic[]) => {
    if (mandatoryChapterIds.includes(chapterId)) return;
    clearStaleCustomPattern();
    const isSelected = selectedChapters.includes(chapterId);
    if (isSelected) {
      setSelectedChapters(prev => prev.filter(id => id !== chapterId));
      const subtopicIds = chapterSubtopics.map(s => s.id);
      setSelectedSubtopics(prev => prev.filter(id => !subtopicIds.includes(id)));
    } else {
      setSelectedChapters(prev => [...prev, chapterId]);
      const subtopicIds = chapterSubtopics.map(s => s.id);
      setSelectedSubtopics(prev => [...new Set([...prev, ...subtopicIds])]);
    }
  };

  const selectAllChapters = () => {
    clearStaleCustomPattern();
    const selectableChapters = availableChapters.filter(ch => ch.subtopics.length > 0);
    const allIds = selectableChapters.map(ch => ch.id);
    setSelectedChapters(allIds);
    const allSubtopicIds = selectableChapters.flatMap(ch => ch.subtopics.map(s => s.id));
    setSelectedSubtopics(allSubtopicIds);
  };

  const deselectAllChapters = () => {
    clearStaleCustomPattern();
    setSelectedChapters(mandatoryChapterIds);
    const mandatorySubtopicIds = availableChapters
      .filter(ch => mandatoryChapterIds.includes(ch.id))
      .flatMap(ch => ch.subtopics.map(s => s.id));
    setSelectedSubtopics(mandatorySubtopicIds);
  };

  const selectAllSubtopics = (chapterId: string) => {
    clearStaleCustomPattern();
    const chapter = availableChapters.find(ch => ch.id === chapterId);
    if (!chapter) return;
    const subtopicIds = chapter.subtopics.map(s => s.id);
    setSelectedSubtopics(prev => [...new Set([...prev, ...subtopicIds])]);
  };

  const deselectAllSubtopics = (chapterId: string) => {
    clearStaleCustomPattern();
    const chapter = availableChapters.find(ch => ch.id === chapterId);
    if (!chapter) return;
    const subtopicIds = chapter.subtopics.map(s => s.id);
    setSelectedSubtopics(prev => prev.filter(id => !subtopicIds.includes(id)));
  };

  const toggleSubtopic = (subtopicId: string, parentChapterId: string) => {
    clearStaleCustomPattern();
    setSelectedSubtopics(prev => prev.includes(subtopicId) ? prev.filter(id => id !== subtopicId) : [...prev, subtopicId]);
  };

  const executeSave = async (showNotification: boolean = true, customSuccessMsg?: string): Promise<boolean> => {
    if (isSavingPaper) return false;
    setIsSavingPaper(true);
    try {
      const questions = getSelectedQuestions();
      const totalMarks = effectiveSections.reduce((acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 0);
      const isUserAdmin = user.email === 'admin' || user.email === 'admin@aplusexamgen.com' || user.id === 'local-admin';
      const paperData = {
        title: `${selectedClass} - ${selectedSubject}`,
        classLevel: selectedClass,
        subject: selectedSubject,
        totalMarks: totalMarks,
        sections: effectiveSections,
        questions: questions,
        instituteProfile: effectiveInstituteProfile || undefined,
        userId: user.id || 'admin',
        createdBy: isUserAdmin ? 'Master Admin' : (user.name || 'User'),
        selectedChapterIds: selectedChapters || [],
        selectedSubtopicIds: selectedSubtopics || [],
        formattedChapters: getChaptersDisplay() || '',
        medium: selectedMedium || 'English',
        fontSize: fontSize || 15,
        lineSpacing: lineSpacing ?? 0,
        timeAllowed: paperTime || '2:00 Hours',
        paperCode: paperCode || '',
        pageBreakAfterMCQ: Boolean(pageBreakAfterMCQ),
        headerStyle: headerStyle || 'default',
        bubbleSheetPosition: bubbleSheetPosition || 'none',
        papersPerSheet: papersPerSheet || 1,
        watermarkOpacity: watermarkOpacity,
        showQuestionBorder: Boolean(showQuestionBorder)
      };

      const targetId = savedPaperId || initialPaper?.id;
      let isSuccess = false;
      let msg = '';

      if (targetId) {
        const result = await updatePaper(targetId, paperData);
        isSuccess = result.success;
        msg = result.success ? (customSuccessMsg || "Paper updated successfully! پیپر کامیابی سے اپڈیٹ ہو گیا ہے۔") : (result.message || "Failed to update paper");
      } else {
        const alreadyCountedToday = hasRecordedTodayGenRef.current;
        hasRecordedTodayGenRef.current = true;
        const result = await savePaper(paperData, alreadyCountedToday);
        isSuccess = result.success;
        if (result.id) {
          setSavedPaperId(result.id);
        }
        msg = result.success ? (customSuccessMsg || "Paper saved successfully! پیپر کامیابی سے محفوظ ہو گیا ہے۔") : (result.message || "Failed to save paper");
      }

      if (isSuccess && !isUserAdmin && user.id) {
        touchUserActivity(user.id, true).catch(() => {});
      }

      if (showNotification) {
        setSaveStatusMessage({
          type: isSuccess ? 'success' : 'error',
          text: msg
        });
        setTimeout(() => {
          setSaveStatusMessage(null);
        }, 4500);
      }
      return isSuccess;
    } catch (e: any) {
      console.error("Save paper error:", e);
      if (showNotification) {
        setSaveStatusMessage({
          type: 'error',
          text: "Error saving paper: " + (e?.message || "Unknown error")
        });
        setTimeout(() => setSaveStatusMessage(null), 5000);
      }
      return false;
    } finally {
      setIsSavingPaper(false);
    }
  };

  const handlePrint = () => {
    setIsActionsMenuOpen(false);
    const originalTitle = document.title;
    const cleanFileName = `${selectedClass}_${selectedSubject}_Exam_Paper`.replace(/[^a-zA-Z0-9_\u0600-\u06FF-]/g, '_');
    document.title = cleanFileName;
    setTimeout(() => {
      window.print();
      setTimeout(() => { document.title = originalTitle; }, 2000);
    }, 150);
  };

  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsActionsMenuOpen(false);
    const cleanFileName = `${selectedClass}_${selectedSubject}_Exam_Paper`.replace(/[^a-zA-Z0-9_\u0600-\u06FF-]/g, '_');
    const sourceElement = document.getElementById('printable-section');

    if (!sourceElement) {
      handlePrint();
      return;
    }

    setIsDownloadingPdf(true);
    const savedScrollX = window.scrollX;
    const savedScrollY = window.scrollY;
    let tempWrapper: HTMLDivElement | null = null;

    try {
      // Wait for web fonts (including Urdu Nastaleeq) to finish loading
      if ((document as any).fonts && (document as any).fonts.ready) {
        try {
          await Promise.race([
            (document as any).fonts.ready,
            new Promise(resolve => setTimeout(resolve, 1500))
          ]);
        } catch {
          // ignore font wait errors
        }
      }

      // 🔹 DISCRETE PAGE-BY-PAGE PDF EXPORT (Exact Print Preview Parity for 1-Up & 2-Up)
      const logicalPageNodes = Array.from(
        sourceElement.querySelectorAll('[data-logical-page-canvas="true"]')
      ) as HTMLElement[];

      if (logicalPageNodes.length > 0) {
        const a4DomWidth = 794;
        const pageCanvases: HTMLCanvasElement[] = [];

        tempWrapper = document.createElement('div');
        tempWrapper.id = 'pdf-render-sandbox';
        tempWrapper.style.cssText = [
          'position: absolute',
          'top: 0px',
          'left: 0px',
          `width: ${a4DomWidth}px`,
          'background-color: #ffffff',
          'color: #000000',
          'z-index: -10',
          'opacity: 1',
          'visibility: visible',
          'display: block',
          'pointer-events: none',
          'overflow: visible',
          'margin: 0',
          'padding: 0',
          'box-sizing: border-box'
        ].join(';');
        document.body.appendChild(tempWrapper);

        window.scrollTo(0, 0);

        for (const pageNode of logicalPageNodes) {
          tempWrapper.innerHTML = '';
          const clonedPage = pageNode.cloneNode(true) as HTMLElement;
          clonedPage.classList.add('pdf-exporting');
          clonedPage.style.transform = 'none';
          clonedPage.style.width = `${a4DomWidth}px`;
          clonedPage.style.minHeight = '1123px';
          clonedPage.style.backgroundColor = '#ffffff';
          clonedPage.style.color = '#000000';
          clonedPage.style.margin = '0';
          clonedPage.style.border = 'none';
          clonedPage.style.boxShadow = 'none';
          clonedPage.style.boxSizing = 'border-box';
          clonedPage.querySelectorAll('.page-boundary-marker, .print\\:hidden, .print-hidden').forEach(el => el.remove());

          const imgs = Array.from(clonedPage.querySelectorAll('img'));
          imgs.forEach(img => {
            if (img.src && !img.src.startsWith('data:')) {
              img.crossOrigin = 'anonymous';
            }
          });

          tempWrapper.appendChild(clonedPage);

          await Promise.all(
            imgs.map(
              img =>
                new Promise<void>(resolve => {
                  if (img.complete && img.naturalWidth > 0) {
                    resolve();
                    return;
                  }
                  const timer = setTimeout(resolve, 1200);
                  img.onload = () => { clearTimeout(timer); resolve(); };
                  img.onerror = () => { clearTimeout(timer); img.style.display = 'none'; resolve(); };
                })
            )
          );

          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

          const pageHeight = Math.max(1123, clonedPage.scrollHeight, clonedPage.offsetHeight);
          const pageCanvas = await html2canvas(clonedPage, {
            scale: 2,
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            logging: false,
            width: a4DomWidth,
            height: pageHeight,
            windowWidth: 1024,
            scrollX: 0,
            scrollY: 0,
            x: 0,
            y: 0,
            onclone: clonedDoc => {
              const rootEl = clonedDoc.getElementById('root');
              if (rootEl) rootEl.style.display = 'none';
              clonedDoc.body.style.backgroundColor = '#ffffff';
              clonedDoc.body.style.margin = '0';
              clonedDoc.body.style.padding = '0';
              const fixStyle = clonedDoc.createElement('style');
              fixStyle.textContent = `
                img[width="1"][height="1"],
                body > div > img {
                  display: inline !important;
                  vertical-align: baseline !important;
                }
                mjx-assistive-mml {
                  display: none !important;
                }
              `;
              clonedDoc.head.appendChild(fixStyle);
              const sandbox = clonedDoc.getElementById('pdf-render-sandbox');
              if (sandbox) {
                sandbox.style.zIndex = '99999';
                sandbox.style.opacity = '1';
                sandbox.style.visibility = 'visible';
                sandbox.style.display = 'block';
                sandbox.style.top = '0px';
                sandbox.style.left = '0px';
              }
            }
          });
          pageCanvases.push(pageCanvas);
        }

        window.scrollTo(savedScrollX, savedScrollY);

        if (papersPerSheet === 2) {
          const pdf = new jsPDF({
            orientation: 'landscape',
            unit: 'mm',
            format: 'a4',
            compress: true
          });

          const marginMm = 4;
          const centerGapMm = 4;
          const slotWidthMm = (297 - marginMm * 2 - centerGapMm) / 2; // 142.5mm
          const slotMaxHeightMm = 210 - marginMm * 2; // 202mm

          const drawSlot = (canvasEl: HTMLCanvasElement, slotX: number) => {
            const aspectH = (canvasEl.height / canvasEl.width) * slotWidthMm;
            let drawW = slotWidthMm;
            let drawH = aspectH;
            if (drawH > slotMaxHeightMm) {
              const shrink = slotMaxHeightMm / drawH;
              drawH = slotMaxHeightMm;
              drawW = slotWidthMm * shrink;
            }
            const imgData = canvasEl.toDataURL('image/jpeg', 0.96);
            pdf.addImage(imgData, 'JPEG', slotX + (slotWidthMm - drawW) / 2, marginMm, drawW, drawH);
          };

          for (let i = 0; i < pageCanvases.length; i++) {
            if (i > 0) {
              pdf.addPage('a4', 'landscape');
            }
            drawSlot(pageCanvases[i], marginMm);

            // Subtle center fold/cut guide line
            pdf.setDrawColor(210, 214, 220);
            pdf.setLineWidth(0.2);
            pdf.line(148.5, marginMm, 148.5, 210 - marginMm);

            // Exact same page duplicated on the right half
            drawSlot(pageCanvases[i], marginMm + slotWidthMm + centerGapMm);
          }

          pdf.save(`${cleanFileName}.pdf`);
          setSaveStatusMessage({
            type: 'success',
            text: "PDF downloaded successfully (2 Pages / Sheet)! (پی ڈی ایف کامیابی سے ڈاؤن لوڈ ہو گئی ہے)"
          });
          setTimeout(() => setSaveStatusMessage(null), 4000);
          return;
        }

        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
          compress: true
        });
        const marginMm = 4;
        const pageW = 210 - marginMm * 2; // 202mm
        const pageMaxH = 297 - marginMm * 2; // 289mm

        pageCanvases.forEach((canvasEl, idx) => {
          if (idx > 0) {
            pdf.addPage('a4', 'portrait');
          }
          const aspectH = (canvasEl.height / canvasEl.width) * pageW;
          let drawW = pageW;
          let drawH = aspectH;
          if (drawH > pageMaxH) {
            const shrink = pageMaxH / drawH;
            drawH = pageMaxH;
            drawW = pageW * shrink;
          }
          const imgData = canvasEl.toDataURL('image/jpeg', 0.96);
          pdf.addImage(imgData, 'JPEG', marginMm + (pageW - drawW) / 2, marginMm, drawW, drawH);
        });

        pdf.save(`${cleanFileName}.pdf`);
        setSaveStatusMessage({
          type: 'success',
          text: "PDF downloaded successfully! (پی ڈی ایف کامیابی سے ڈاؤن لوڈ ہو گئی ہے)"
        });
        setTimeout(() => setSaveStatusMessage(null), 4000);
        return;
      }

      // Create an isolated A4-width render container at (0, 0) behind #root
      const a4DomWidth = 794; // 210mm at 96 DPI
      tempWrapper = document.createElement('div');
      tempWrapper.id = 'pdf-render-sandbox';
      tempWrapper.style.cssText = [
        'position: absolute',
        'top: 0px',
        'left: 0px',
        `width: ${a4DomWidth}px`,
        'background-color: #ffffff',
        'color: #000000',
        'z-index: -10',
        'opacity: 1',
        'visibility: visible',
        'display: block',
        'pointer-events: none',
        'overflow: visible',
        'margin: 0',
        'padding: 0',
        'box-sizing: border-box'
      ].join(';');

      const clonedPaper = sourceElement.cloneNode(true) as HTMLElement;
      clonedPaper.id = 'printable-section-pdf-clone';
      clonedPaper.classList.add('pdf-exporting');
      clonedPaper.style.width = `${a4DomWidth}px`;
      clonedPaper.style.maxWidth = `${a4DomWidth}px`;
      clonedPaper.style.backgroundColor = '#ffffff';
      clonedPaper.style.color = '#000000';
      clonedPaper.style.margin = '0';
      clonedPaper.style.padding = '10px 12px';
      clonedPaper.style.boxSizing = 'border-box';

      // Remove screen-only page boundary banners and print:hidden elements from clone
      clonedPaper.querySelectorAll('.page-boundary-marker, .print\\:hidden, .print-hidden').forEach(el => {
        el.remove();
      });

      // Ensure images inside the cloned paper are ready or safely handled
      const imgs = Array.from(clonedPaper.querySelectorAll('img'));
      imgs.forEach(img => {
        if (img.src && !img.src.startsWith('data:')) {
          img.crossOrigin = 'anonymous';
        }
      });

      tempWrapper.appendChild(clonedPaper);
      document.body.appendChild(tempWrapper);

      // Wait briefly for layout & images in the clone
      await Promise.all(
        imgs.map(
          img =>
            new Promise<void>(resolve => {
              if (img.complete && img.naturalWidth > 0) {
                resolve();
                return;
              }
              const timer = setTimeout(resolve, 1200);
              img.onload = () => {
                clearTimeout(timer);
                resolve();
              };
              img.onerror = () => {
                clearTimeout(timer);
                img.style.display = 'none';
                resolve();
              };
            })
        )
      );

      // Temporarily reset scroll so html2canvas bounding coordinates start at (0, 0)
      window.scrollTo(0, 0);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const paperRect = clonedPaper.getBoundingClientRect();
      const domWidth = a4DomWidth;
      const domHeight = Math.max(clonedPaper.scrollHeight, clonedPaper.offsetHeight, Math.ceil(paperRect.height));

      const marginMm = 5;
      const contentWidthMm = 210 - marginMm * 2; // 200mm
      const contentHeightMm = 297 - marginMm * 2; // 287mm
      const maxPageHeightDomPx = domWidth * (contentHeightMm / contentWidthMm);

      // Measure manual page breaks (.page-break-before) and atomic question blocks
      const manualBreakYs: number[] = [];
      clonedPaper.querySelectorAll('.page-break-before').forEach(el => {
        const r = (el as HTMLElement).getBoundingClientRect();
        const relTop = Math.round(r.top - paperRect.top);
        if (relTop > 20 && relTop < domHeight - 10) {
          manualBreakYs.push(relTop);
        }
      });
      manualBreakYs.sort((a, b) => a - b);

      const atomicBlocks: { top: number; bottom: number }[] = [];
      clonedPaper.querySelectorAll('[data-block-id], .break-inside-avoid').forEach(el => {
        const r = (el as HTMLElement).getBoundingClientRect();
        const top = Math.round(r.top - paperRect.top);
        const bottom = Math.round(r.bottom - paperRect.top);
        if (bottom > top && bottom - top < maxPageHeightDomPx * 0.85) {
          atomicBlocks.push({ top, bottom });
        }
      });

      const canvas = await html2canvas(clonedPaper, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: domWidth,
        height: domHeight,
        windowWidth: 1024,
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0,
        onclone: clonedDoc => {
          const rootEl = clonedDoc.getElementById('root');
          if (rootEl) rootEl.style.display = 'none';
          clonedDoc.body.style.backgroundColor = '#ffffff';
          clonedDoc.body.style.margin = '0';
          clonedDoc.body.style.padding = '0';
          const fixStyle = clonedDoc.createElement('style');
          fixStyle.textContent = `
            img[width="1"][height="1"],
            body > div > img {
              display: inline !important;
              vertical-align: baseline !important;
            }
            mjx-assistive-mml {
              display: none !important;
            }
          `;
          clonedDoc.head.appendChild(fixStyle);
          const sandbox = clonedDoc.getElementById('pdf-render-sandbox');
          if (sandbox) {
            sandbox.style.zIndex = '99999';
            sandbox.style.opacity = '1';
            sandbox.style.visibility = 'visible';
            sandbox.style.display = 'block';
            sandbox.style.top = '0px';
            sandbox.style.left = '0px';
          }
        }
      });

      // Restore scroll position immediately after canvas capture
      window.scrollTo(savedScrollX, savedScrollY);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      const scaleFactor = canvas.width / domWidth;
      const slices: { startY: number; endY: number }[] = [];
      let currentY = 0;

      while (currentY < domHeight - 5) {
        let targetEndY = Math.min(domHeight, currentY + maxPageHeightDomPx);

        // 1. Respect manual page break (.page-break-before)
        const manualBreak = manualBreakYs.find(y => y > currentY + 20 && y <= targetEndY);
        if (manualBreak !== undefined) {
          targetEndY = manualBreak;
        } else if (targetEndY < domHeight) {
          // 2. Avoid slicing through a question block across pages
          const straddling = atomicBlocks.filter(
            b => b.top > currentY + 40 && b.top < targetEndY - 4 && b.bottom > targetEndY + 2
          );
          if (straddling.length > 0) {
            const earliestTop = Math.min(...straddling.map(b => b.top));
            if (earliestTop > currentY + 60) {
              targetEndY = earliestTop - 2;
            }
          }
        }

        if (targetEndY <= currentY) {
          targetEndY = Math.min(domHeight, currentY + maxPageHeightDomPx);
        }

        slices.push({ startY: currentY, endY: targetEndY });
        currentY = targetEndY;
      }

      if (slices.length === 0) {
        slices.push({ startY: 0, endY: domHeight });
      }

      slices.forEach((slice, idx) => {
        const srcY = Math.max(0, Math.round(slice.startY * scaleFactor));
        const srcH = Math.max(1, Math.min(canvas.height - srcY, Math.round((slice.endY - slice.startY) * scaleFactor)));

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = srcH;

        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
        }

        const imgData = pageCanvas.toDataURL('image/jpeg', 0.96);
        const sliceHeightMm = ((slice.endY - slice.startY) / domWidth) * contentWidthMm;

        if (idx > 0) {
          pdf.addPage('a4', 'portrait');
        }
        pdf.addImage(imgData, 'JPEG', marginMm, marginMm, contentWidthMm, Math.min(contentHeightMm, sliceHeightMm));
      });

      pdf.save(`${cleanFileName}.pdf`);

      setSaveStatusMessage({
        type: 'success',
        text: "PDF downloaded successfully! (پی ڈی ایف کامیابی سے ڈاؤن لوڈ ہو گئی ہے)"
      });
      setTimeout(() => setSaveStatusMessage(null), 4000);
    } catch (err) {
      console.error("PDF download error:", err);
      window.scrollTo(savedScrollX, savedScrollY);
      handlePrint();
    } finally {
      if (tempWrapper && tempWrapper.parentNode) {
        tempWrapper.parentNode.removeChild(tempWrapper);
      }
      setIsDownloadingPdf(false);
    }
  };

  const handleSaveOrUpdate = () => executeSave(true);
  const getClassIcon = (cls: string) => <GraduationCap size={32} />;
  const activeSection = originalSections.find(s => s.id === activeTabId);

  const swapQuestionPart = (newId: string) => {
    if (!swappingSlot || !activeTabId) return;
    const currentIds = [...(sectionSelections[activeTabId] || [])];
    const targetIdx = (swappingSlot.unitIndex * ((activeSection?.subParts?.length) || 1)) + swappingSlot.partIndex;
    currentIds[targetIdx] = newId;
    setSectionSelections(prev => ({ ...prev, [activeTabId]: currentIds }));
    setSwappingSlot(null);
  };

  const currentSectionTopics = useMemo(() => {
    if (!activeSection) return ['All'];
    const relevantPool = questionPool.filter(q => {
      const typeMatch = matchesType(q.type, activeSection.type);
      if (!typeMatch) return false;
      if (activeSection.specificChapters && activeSection.specificChapters.length > 0) {
        const ch = availableChapters.find(c => c.id === q.chapterId);
        if (!ch || !isChapterMandatory(ch.name, activeSection.specificChapters)) return false;
      }
      return true;
    });
    const topics = Array.from(new Set(relevantPool.map(q => q.subtopic || 'General')));
    return ['All', ...topics.sort()];
  }, [activeSection, questionPool, availableChapters]);

  const currentSwappingPool = useMemo(() => {
    if (!swappingSlot || !activeSection) return [];
    return questionPool.filter(q => {
       const typeMatch = matchesType(q.type, swappingSlot.partType || activeSection.type);
       if (!typeMatch) return false;
       if (swappingSlot.partChapters && swappingSlot.partChapters.length > 0) {
         const ch = availableChapters.find(c => c.id === q.chapterId);
         if (!ch || !isChapterMandatory(ch.name, swappingSlot.partChapters)) return false;
       } else if (activeSection.specificChapters && activeSection.specificChapters.length > 0) {
         const ch = availableChapters.find(c => c.id === q.chapterId);
         if (!ch || !isChapterMandatory(ch.name, activeSection.specificChapters)) return false;
       }
       return true;
    });
  }, [swappingSlot, activeSection, questionPool, availableChapters]);

  const isTopicActiveInSelection = (topic: string) => {
    if (!activeTabId) return false;
    const currentSelections = sectionSelections[activeTabId] || [];
    if (currentSelections.length === 0) return false;
    return currentSelections.some(qId => {
      const q = questionPool.find(item => item.id === qId);
      if (!q) return false;
      const qTopic = q.subtopic || 'General';
      return topic === 'All' ? true : qTopic === topic;
    });
  };

  // Helper to render MCQ Options respecting selectedMedium ('Urdu' -> only Urdu, 'English' -> only English, 'Both' -> both)
  const renderMCQOptionsSelection = (q: Question) => {
    const engOpts = Array.isArray(q.options) ? q.options.map(o => (o || '').trim()).filter(Boolean) : [];
    const urduOpts = Array.isArray(q.optionsUrdu) ? q.optionsUrdu.map(o => (o || '').trim()).filter(Boolean) : [];
    const hasEng = engOpts.length > 0;
    const hasUrdu = urduOpts.length > 0;

    if (!hasEng && !hasUrdu) return null;

    const areIdentical = hasEng && hasUrdu && engOpts.join('|') === urduOpts.join('|');

    let showEng = false;
    let showUrdu = false;

    if (selectedMedium === 'Urdu') {
      showUrdu = hasUrdu;
      showEng = !hasUrdu && hasEng;
    } else if (selectedMedium === 'English') {
      showEng = hasEng;
      showUrdu = !hasEng && hasUrdu;
    } else {
      // Both
      if (areIdentical) {
        if (urduOpts.some(o => isUrdu(o))) {
          showUrdu = true;
        } else {
          showEng = true;
        }
      } else {
        showEng = hasEng;
        showUrdu = hasUrdu;
      }
    }

    const isDual = showEng && showUrdu;

    const containerClass = isDual
      ? "grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 mt-1.5 pt-1.5 border-t border-surface-700/30"
      : "flex flex-wrap gap-x-6 gap-y-1 mt-1.5 pt-1.5 border-t border-surface-700/30";

    return (
      <div className={containerClass}>
        {showEng && (
          <div className={isDual ? "grid grid-cols-2 gap-x-4 gap-y-0.5" : "flex flex-wrap gap-x-6 gap-y-1"}>
            {engOpts.map((opt, i) => (
              <div key={i} className={`flex items-start gap-1.5 text-[11px] leading-snug ${q.correctAnswer === String.fromCharCode(65 + i) ? 'text-gold-500 font-black' : 'text-theme-text-muted'}`}>
                <span className="opacity-50 font-bold shrink-0">{String.fromCharCode(65 + i)}.</span>
                <span className="break-words">{renderFormattedPreview(opt)}</span>
              </div>
            ))}
          </div>
        )}
        {showUrdu && (
          <div className={isDual ? "grid grid-cols-2 gap-x-4 gap-y-0.5 text-right font-urdu" : "flex flex-wrap flex-row-reverse gap-x-6 gap-y-1 font-urdu w-full"} dir="rtl">
            {urduOpts.map((opt, i) => (
              <div key={i} className={`flex items-start gap-1.5 text-[12px] leading-snug ${q.correctAnswer === String.fromCharCode(65 + i) ? 'text-gold-500 font-black' : 'text-theme-text-muted opacity-80'}`}>
                <span className="opacity-30 font-bold shrink-0">({String.fromCharCode(65 + i)})</span>
                <span className="break-words">{renderFormattedPreview(opt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderQuestionSlot = (unitIdx: number, partIdx: number, partLabel: string, partType?: string, partChapters?: string[]) => {
    const sectionIds = sectionSelections[activeTabId!] || [];
    const partsPerQuestion = activeSection?.subParts?.length || 1;
    const globalIdx = (unitIdx * partsPerQuestion) + partIdx;
    const qId = sectionIds[globalIdx];
    const question = questionPool.find(q => q.id === qId);

    return (
      <div 
        key={`${unitIdx}-${partIdx}`}
        onClick={() => setSwappingSlot({ sectionId: activeTabId!, unitIndex: unitIdx, partIndex: partIdx, partType, partChapters })}
        className={`group p-3 rounded-xl border-2 transition-all cursor-pointer flex flex-col gap-2 ${question ? 'bg-gold-500/5 border-gold-500/30 hover:border-gold-500' : 'bg-gray-900/40 border-dashed border-gray-700 hover:border-gold-500/50'}`}
      >
        <div className="flex items-start justify-between gap-4 w-full">
          <div className="flex items-start gap-3 overflow-hidden">
            <div className={`min-w-[24px] h-6 px-1.5 rounded flex items-center justify-center shrink-0 font-black text-[10px] mt-1 ${question ? 'bg-gold-500 text-black' : 'bg-gray-800 text-gray-500'}`}>
              {(partLabel && partLabel.trim().length <= 12) ? partLabel : (partType || `(${String.fromCharCode(97 + partIdx)})`)}
            </div>
            <div className="flex-grow overflow-hidden">
              {question ? (
                <div>
                  <div className={`text-[11px] text-theme-text-main leading-tight font-medium whitespace-pre-wrap ${(question.text || question.textUrdu || '').includes('\\begin{') ? '' : 'line-clamp-2'}`}>{renderFormattedPreview(question.text || question.textUrdu || '')}</div>
                  {question.text && question.textUrdu && (
                    <div className={`text-[11px] text-right text-theme-text-muted font-urdu mt-0.5 whitespace-pre-wrap ${question.textUrdu.includes('\\begin{') ? '' : 'line-clamp-1'}`} dir="rtl">{renderFormattedPreview(question.textUrdu)}</div>
                  )}
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[8px] bg-gold-500/10 text-gold-500 px-1.5 py-0.5 rounded font-black uppercase tracking-tighter border border-gold-500/20 [.light-theme_&]:bg-gold-100 [.light-theme_&]:text-gold-700 [.light-theme_&]:border-gold-200">{question.type}</span>
                    {question.subtopic && <span className="text-[8px] text-theme-text-sub font-bold italic truncate">/ {question.subtopic}</span>}
                  </div>
                </div>
              ) : (
                <span className="text-[10px] text-theme-text-muted font-black uppercase tracking-widest italic group-hover:text-gold-500/70 transition-colors">Click to Select Question</span>
              )}
            </div>
          </div>
          <div className="shrink-0 transition-transform group-hover:translate-x-1">
            {question ? <CheckCircle size={18} className="text-gold-500" /> : <ChevronRight size={18} className="text-gray-700" />}
          </div>
        </div>
        {question && (isMcqSectionType(question.type) || Boolean(question.options?.length || question.optionsUrdu?.length)) && renderMCQOptionsSelection(question)}
      </div>
    );
  };

  // 🔹 Derive subjects instantly from map
  const classSubjects = subjectsMap[selectedClass] || [];

  return (
    <div className={`${step === 7 ? 'min-h-screen lg:h-screen lg:overflow-hidden print:h-auto print:overflow-visible' : 'min-h-screen'} bg-surface-900 flex flex-col relative print:bg-white font-sans transition-colors duration-300 tex2jax_process`}>
      <header className="bg-surface-800 border-b border-surface-700 min-h-[60px] sm:min-h-[72px] shrink-0 sticky top-0 z-[100] print:hidden py-1.5 sm:py-0 flex flex-col justify-center px-2.5 sm:px-6 shadow-2xl transition-colors">
          <div className={`${step === 5 || step === 7 ? 'max-w-[1460px]' : 'max-w-7xl'} mx-auto w-full flex items-center justify-between gap-1.5 sm:gap-4`}>
              {step === 7 ? (
                <>
                  {/* Left: Brand & Paper Editor Title */}
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gold-500/15 border border-gold-500/30 flex items-center justify-center text-gold-600 shrink-0">
                      <GraduationCap size={20} />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-theme-text-main font-black text-sm sm:text-lg tracking-tight truncate">APlus ExamGen</span>
                      <span className="hidden sm:inline text-surface-600 font-light text-lg">|</span>
                      <span className="hidden sm:inline text-gold-600 font-bold text-sm sm:text-base truncate">Paper Editor</span>
                    </div>
                  </div>

                  {/* Right: Live Preview Badge, Navigation & Mobile Settings Toggler */}
                  <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                    <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FBF6EE] border border-[#E6D5B8] text-[#94703C] text-xs font-extrabold">
                      <CheckCircle size={14} className="text-gold-600" />
                      <span>Live Preview</span>
                    </div>

                    <button
                      type="button"
                      onClick={onBack}
                      title="Dashboard"
                      className="text-theme-text-muted hover:text-gold-500 p-1.5 sm:p-2 hover:bg-surface-750 rounded-lg transition-all cursor-pointer"
                    >
                      <Home size={18} />
                    </button>

                    <button
                      type="button"
                      onClick={() => step > 1 ? setStep(step - 1) : onBack()}
                      className="text-theme-text-muted hover:text-gold-500 px-2.5 py-1.5 rounded-lg hover:bg-surface-750 transition-colors flex items-center gap-1 text-xs font-extrabold cursor-pointer"
                    >
                      <ArrowLeft size={15} />
                      <span className="hidden sm:inline">Back</span>
                    </button>

                    {/* Mobile / Tablet Top-Right Settings Toggler Button */}
                    <button
                      type="button"
                      onClick={() => setIsActionsMenuOpen(prev => !prev)}
                      className="lg:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-black font-black text-xs shadow-md transition-all cursor-pointer"
                      title="Open Print Settings"
                    >
                      <Settings size={15} className={`transition-transform duration-300 ${isActionsMenuOpen ? 'rotate-90' : ''}`} />
                      <span>Settings</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    <button onClick={() => step > 1 ? setStep(step - 1) : onBack()} className="text-theme-text-muted hover:text-gold-500 p-1 sm:p-2 transition-colors flex items-center gap-0.5 sm:gap-1 group">
                      <ArrowLeft size={16} className="sm:w-5 sm:h-5 group-hover:-translate-x-1 transition-transform" />
                      <span className="text-[9px] sm:text-xs font-black uppercase tracking-widest hidden sm:inline">Back</span>
                    </button>
                    <button onClick={onBack} title="Dashboard" className="hidden md:block text-theme-text-muted hover:text-gold-500 p-2 hover:bg-surface-700 rounded-lg transition-all"><Home size={18} /></button>
                  </div>

                  <div className="flex-grow min-w-0 flex items-center justify-center">
                    <nav className="flex items-center w-full max-w-2xl">
                      {STEPS_INFO.map((s, idx) => (
                        <React.Fragment key={s.num}>
                          <div className="flex flex-col items-center group relative">
                            <div className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center font-bold text-[9px] sm:text-xs transition-all duration-500 border-2 ${step === s.num ? 'bg-gold-500 text-black border-gold-500 scale-110 shadow-[0_0_15px_rgba(245,158,11,0.4)] z-10' : step > s.num ? 'bg-gold-500/20 text-gold-500 border-gold-500/60' : 'bg-surface-800 text-theme-text-muted border-surface-700'}`}>
                              {step > s.num ? <Check size={12} strokeWidth={4} /> : s.num}
                            </div>
                            <span className={`absolute -bottom-6 text-[7px] sm:text-[9px] font-black uppercase tracking-tighter sm:tracking-widest whitespace-nowrap transition-colors duration-300 ${step === s.num ? 'text-gold-500' : 'text-theme-text-muted'}`}>{s.label}</span>
                          </div>
                          {idx < STEPS_INFO.length - 1 && (
                            <div className="flex-1 h-[1.5px] bg-surface-700 mx-1 sm:mx-2 relative overflow-hidden">
                              <div className="absolute inset-0 bg-gold-500 transition-all duration-700 ease-in-out" style={{ transform: `translateX(${step > s.num ? '0%' : '-100%'})` }} />
                            </div>
                          )}
                        </React.Fragment>
                      ))}
                    </nav>
                  </div>

                  <div className="min-w-[40px] sm:min-w-[120px] flex items-center justify-end gap-2">
                     {!isUserAdmin && !initialPaper && (
                       <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FBF9F5] border border-[#E6D5B8] text-[10px] font-bold text-[#9E763B] whitespace-nowrap">
                         <span>
                           {currentAccessEval.subscription.status === 'paid' ? 'Paid' : 'Demo'}:{' '}
                           {currentAccessEval.dailyUsed}/{currentAccessEval.dailyLimit > 0 ? currentAccessEval.dailyLimit : '∞'} today
                         </span>
                       </span>
                     )}
                     { (step >= 3 && step <= 5) && (
                       <Button onClick={handleNext} disabled={(step === 3 && selectedChapters.length === 0) || (step === 4 && !selectedPatternId) || (step === 5 && totalSelectedCount === 0)} className="!w-auto py-1.5 px-3 sm:px-5 flex items-center text-[10px] sm:text-xs h-8 sm:h-9">
                         <span className="hidden sm:inline mr-1">Next</span> <ChevronRight size={14} />
                       </Button>
                     )}
                     { step === 6 && (
                        <Button onClick={handleNext} disabled={isVerifyingQuota} className="!w-auto py-1.5 px-3 sm:px-5 flex items-center text-[10px] sm:text-xs h-8 sm:h-9">
                          {isVerifyingQuota ? 'Checking...' : 'Preview'} <ChevronRight size={14} className="ml-1" />
                        </Button>
                     )}
                  </div>
                </>
              )}
          </div>
      </header>

      <main className={`flex-grow ${step === 5 ? 'max-w-none w-full px-2 sm:px-4 lg:px-6 py-2' : step === 7 ? 'max-w-[1460px] px-2 sm:px-4 lg:px-6 py-3 sm:py-4 lg:h-[calc(100vh-72px)] lg:overflow-hidden print:h-auto print:overflow-visible' : `${step <= 2 ? 'max-w-6xl' : 'max-w-4xl'} px-4 py-8 sm:py-12`} mx-auto w-full print:p-0`}>
          {step === 1 && (
            <div className="animate-fadeIn grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-6 max-w-5xl mx-auto justify-items-center">
              {CLASSES.map((cls, idx) => {
                const color = CARD_COLORS[idx % CARD_COLORS.length];
                return (
                <div key={cls} onClick={() => handleClassSelect(cls)} className={`group relative cursor-pointer rounded-2xl border-2 p-6 flex flex-col items-center justify-center gap-4 transition-all duration-300 w-full aspect-square md:aspect-[4/3] overflow-hidden bg-white shadow-sm ${selectedClass === cls ? `border-[#C29B61] bg-[#FBF6EE] shadow-md scale-[1.03]` : `${color.border} ${color.hoverBorder} hover:bg-[#FBF9F5] hover:-translate-y-1 ${color.shadow}`}`}>
                  <div className={`absolute inset-0 bg-gradient-to-br ${color.from} ${color.to} transition-opacity duration-500 ${selectedClass === cls ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} />
                  <div className={`relative z-10 transition-all duration-300 ${selectedClass === cls ? `scale-110 text-[#B0894F]` : `${color.icon} ${color.groupHoverIcon} group-hover:scale-110`}`}>{getClassIcon(cls)}</div>
                  <span className={`relative z-10 font-black text-sm md:text-lg whitespace-nowrap transition-all duration-300 ${selectedClass === cls ? 'text-[#0F172A] tracking-wide' : 'text-[#0F172A] group-hover:text-[#94703C] group-hover:tracking-wide'}`}>{cls}</span>
                </div>
              )})}
            </div>
          )}

          {step === 2 && (
            <div className="animate-fadeIn flex flex-col">
              {isInitialLoad && classSubjects.length === 0 ? (
                <div className="py-20 text-center flex flex-col items-center gap-4">
                  <RefreshCw size={48} className="animate-spin text-gold-500 opacity-50" />
                  <p className="text-theme-text-muted font-bold uppercase tracking-widest text-xs">Instantly Loading Subjects...</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6 justify-items-center max-w-6xl mx-auto">
                  {classSubjects.map((subj, idx) => {
                    const color = CARD_COLORS[idx % CARD_COLORS.length];
                    return (
                    <div key={subj} onClick={() => handleSubjectSelect(subj)} className={`group relative cursor-pointer rounded-2xl border-2 p-5 flex flex-col items-center justify-center text-center transition-all duration-300 w-full h-32 sm:h-36 overflow-hidden bg-white shadow-sm ${selectedSubject === subj ? `border-[#C29B61] bg-[#FBF6EE] shadow-md scale-[1.03]` : `${color.border} ${color.hoverBorder} hover:bg-[#FBF9F5] hover:-translate-y-1 ${color.shadow}`}`}>
                      <div className={`absolute inset-0 bg-gradient-to-br ${color.from} ${color.to} transition-opacity duration-500 ${selectedSubject === subj ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} />
                      <div className={`relative z-10 transition-colors duration-300 mb-2 ${selectedSubject === subj ? 'text-[#B0894F]' : `${color.icon} ${color.groupHoverIcon}`}`}>
                         <Layers size={28} className={`transition-transform duration-300 ${selectedSubject === subj ? 'scale-110' : 'group-hover:scale-110'}`} />
                      </div>
                      <span className={`relative z-10 font-extrabold text-base md:text-lg leading-tight transition-all duration-300 ${selectedSubject === subj ? 'text-[#0F172A] tracking-wide' : 'text-[#0F172A] group-hover:text-[#94703C] group-hover:tracking-wide'}`}>{subj}</span>
                    </div>
                  )})}
                  {classSubjects.length === 0 && (
                    <div className="col-span-full py-20 text-center opacity-50">
                      <AlertTriangle size={48} className="mx-auto mb-4" />
                      <p className="font-bold uppercase tracking-widest text-xs">No subjects found for {selectedClass}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="animate-fadeIn space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-bold text-theme-text-main">Select Chapters</h2>
                <p className="text-theme-text-muted text-sm mt-1">Choose chapters for the paper content.</p>
              </div>

              {isLoadingChapters ? (
                <div className="py-20 text-center flex flex-col items-center gap-4">
                  <RefreshCw size={48} className="animate-spin text-gold-500 opacity-50" />
                  <p className="text-theme-text-muted font-bold uppercase tracking-widest text-xs">Loading Chapters...</p>
                </div>
              ) : availableChapters.length === 0 ? (
                <div className="bg-surface-800 border-2 border-dashed border-surface-700 rounded-2xl p-12 text-center animate-fadeIn max-w-2xl mx-auto">
                   <div className="bg-red-500/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6 border border-red-500/20">
                      <AlertTriangle size={32} className="text-red-500" />
                   </div>
                   <h3 className="text-xl font-bold text-theme-text-main uppercase tracking-tighter mb-2">No Chapters Available</h3>
                   <p className="text-theme-text-muted text-sm leading-relaxed mb-8">
                     Currently, there are no chapters found for <span className="text-gold-500 font-bold">{selectedSubject}</span> in <span className="text-gold-500 font-bold">{selectedClass}</span>.
                   </p>
                   <Button onClick={() => setStep(2)} variant="secondary" className="!w-auto px-8">
                      <ArrowLeft size={16} className="mr-2" /> Change Subject
                   </Button>
                </div>
              ) : (
                <>
                  <div className="flex justify-center gap-4 mb-2">
                    <button 
                      onClick={selectAllChapters} 
                      className="text-[10px] font-black uppercase tracking-widest text-gold-500 hover:text-gold-400 transition-colors flex items-center gap-1.5 bg-gold-500/5 px-3 py-1.5 rounded-lg border border-gold-500/20"
                    >
                      <CheckSquare size={14} /> Select All Chapters
                    </button>
                    <button 
                      onClick={deselectAllChapters} 
                      className="text-[10px] font-black uppercase tracking-widest text-theme-text-muted hover:text-red-400 transition-colors flex items-center gap-1.5 bg-surface-800 px-3 py-1.5 rounded-lg border border-surface-700"
                    >
                      <Square size={14} /> Deselect All
                    </button>
                  </div>
                  {mandatoryChapterIds.length > 0 && (
                    <div className="bg-[#FBF6EE] border border-[#E6D5B8] rounded-xl p-3 flex items-center gap-3 max-w-2xl mx-auto mb-4 animate-fadeIn">
                       <Lock className="text-[#B0894F] shrink-0" size={18} />
                       <p className="text-[10px] text-[#785A31] uppercase font-black tracking-widest leading-relaxed">Some chapters are <span className="text-[#0F172A]">Locked</span> because they are mandatory for the selected board pattern.</p>
                    </div>
                  )}
                  <div className="space-y-3">
                    {availableChapters.map(chapter => {
                      const hasContent = chapter.subtopics.length > 0;
                      const isChecked = selectedChapters.includes(chapter.id);
                      const isMandatory = mandatoryChapterIds.includes(chapter.id);
                      return (
                        <div key={chapter.id} className="group">
                          <div onClick={() => hasContent && toggleChapter(chapter.id, chapter.subtopics)} className={`p-4 rounded-xl border transition-all flex items-center justify-between ${hasContent ? isChecked ? isMandatory ? 'border-gold-500/50 bg-surface-800/80 cursor-default opacity-90' : 'border-gold-500 bg-surface-800 shadow-[0_0_10px_rgba(245,158,11,0.1)] cursor-pointer' : 'border-surface-700 bg-surface-800/50 cursor-pointer hover:border-surface-500' : 'border-surface-900 bg-surface-900/30 opacity-50 cursor-not-allowed grayscale'}`}>
                            <div className="flex items-center gap-4">
                              {hasContent ? (isChecked ? (isMandatory ? <Lock size={20} className="text-gold-500" /> : <CheckSquare className="text-gold-500" />) : <Square className="text-theme-text-muted" />) : <AlertCircle size={20} className="text-theme-text-muted" />}
                              <div>
                                <span className={`font-bold block ${hasContent ? 'text-theme-text-main' : 'text-theme-text-muted'} ${isUrduPaper ? 'font-urdu text-lg' : ''}`}>{chapter.name}{isMandatory && <span className="ml-3 text-[8px] bg-gold-500 text-black px-1.5 py-0.5 rounded-full font-black uppercase tracking-tighter">Required</span>}</span>
                                {!hasContent && <span className="text-[10px] text-red-500/70 font-bold uppercase tracking-widest">No Content Found</span>}
                              </div>
                            </div>
                            {hasContent && (<span className={`text-[10px] font-bold px-2 py-0.5 rounded ${isChecked ? 'bg-gold-500 text-black' : 'bg-surface-700 text-theme-text-muted'}`}>{chapter.subtopics.length} Topics</span>)}
                          </div>
                          {isChecked && chapter.subtopics.length > 0 && (
                            <div className="mt-2 ml-10 p-4 bg-surface-900/50 border-l-2 border-gold-500/30 rounded-r-xl grid grid-cols-1 sm:grid-cols-2 gap-2 animate-fadeIn">
                              <div className="col-span-full flex items-center gap-4 mb-2 pb-2 border-b border-surface-700/50">
                                <button 
                                  onClick={(e) => { e.stopPropagation(); selectAllSubtopics(chapter.id); }} 
                                  className="text-[9px] font-bold uppercase text-gold-500/80 hover:text-gold-500 transition-colors flex items-center gap-1"
                                >
                                  <CheckCircle size={10} /> Select All Topics
                                </button>
                                <button 
                                  onClick={(e) => { e.stopPropagation(); deselectAllSubtopics(chapter.id); }} 
                                  className="text-[9px] font-bold uppercase text-theme-text-muted hover:text-red-400 transition-colors flex items-center gap-1"
                                >
                                  <X size={10} /> Deselect All
                                </button>
                              </div>
                              {chapter.subtopics.map(sub => (
                                <div key={sub.id} onClick={() => toggleSubtopic(sub.id, chapter.id)} className="flex items-center gap-2 cursor-pointer group/sub">
                                  {selectedSubtopics.includes(sub.id) ? <CheckCircle size={16} className="text-gold-500" /> : <div className="w-4 h-4 rounded-full border border-surface-600 group-hover/sub:border-gold-500/50 transition-colors" />}
                                  <span className={`text-xs ${selectedSubtopics.includes(sub.id) ? 'text-theme-text-main font-medium' : 'text-theme-text-muted'} ${isUrduPaper ? 'font-urdu text-base' : ''}`}>{sub.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="animate-fadeIn space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-bold text-theme-text-main">Select Paper Pattern</h2>
                <p className="text-theme-text-muted text-sm mt-1">Choose a predefined pattern or create your own custom pattern.</p>
              </div>

              {isLoadingPatterns ? (
                <div className="py-20 text-center flex flex-col items-center gap-4">
                  <RefreshCw size={48} className="animate-spin text-gold-500 opacity-50" />
                  <p className="text-theme-text-muted font-bold uppercase tracking-widest text-xs">Loading Layouts...</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* 1. CUSTOM PATTERN CARD (ALWAYS FIRST) */}
                  <div 
                    onClick={() => setShowCustomPatternModal(true)} 
                    className={`relative bg-surface-800 border-2 rounded-xl p-6 hover:border-gold-500 flex flex-col h-full transition-all group cursor-pointer ${
                      selectedPatternId.startsWith('custom-') 
                        ? 'border-gold-500 shadow-[0_0_20px_rgba(245,158,11,0.2)]' 
                        : 'border-dashed border-gold-500/60 hover:border-gold-500'
                    }`}
                  >
                    {selectedPatternId.startsWith('custom-') && (
                      <div className="absolute -top-2 -right-2 bg-gold-500 text-black rounded-full p-1 shadow-lg z-10 animate-scaleIn">
                        <CheckCircle size={20} />
                      </div>
                    )}
                    <div className="flex justify-between items-start mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gold-500/10 border border-gold-500/30 flex items-center justify-center text-gold-500 group-hover:bg-gold-500 group-hover:text-black transition-all">
                          <Sliders size={20} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-theme-text-main text-lg leading-tight group-hover:text-gold-500 transition-colors">
                              Custom Paper Pattern
                            </h3>
                            <span className="text-[9px] bg-gold-500 text-black px-1.5 py-0.5 rounded font-black uppercase tracking-tighter">
                              Custom
                            </span>
                          </div>
                          <span className="text-[11px] text-theme-text-muted font-bold block mt-0.5">
                            {defaultBoardPattern
                              ? `Default: ${defaultBoardPattern.name}${defaultBoardPattern.totalMarks ? ` (${defaultBoardPattern.totalMarks} Marks)` : ''}`
                              : 'Create custom layout for selected topics'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="mb-6 flex-grow">
                      <p className="text-xs text-theme-text-muted leading-relaxed mb-3">
                        {isPunjabEnglishDefault && defaultBoardPattern
                          ? `Pre-built with the complete Punjab Full Board Paper Pattern (${defaultBoardPattern.totalMarks} Marks) by default — edit marks, questions, or sections anytime.`
                          : defaultBoardPattern
                            ? `Starts with ${selectedSubject} Full Board Pattern sequence, showing only your selected topics' question types.`
                            : 'Configure question types and marks for your selected topics in Board Pattern sequence.'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {customCardPreviewTypes.slice(0, 8).map((t, i) => (
                          <span
                            key={`${t}-${i}`}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold tracking-tight ${getSectionTagStyles(t)} ${isUrdu(t) ? 'font-urdu py-0.5' : ''}`}
                          >
                            {t}
                          </span>
                        ))}
                        {customCardPreviewTypes.length > 8 && (
                          <span className="px-2 py-1 rounded-lg border border-surface-700 bg-surface-900 text-theme-text-muted text-[10px] font-bold">
                            +{customCardPreviewTypes.length - 8} more
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-surface-700/50 pt-4 mt-auto">
                      <div className="flex flex-col">
                        <span className="text-[9px] text-theme-text-muted uppercase font-black tracking-widest">Type</span>
                        <span className="text-sm font-black text-gold-500">
                          {selectedPatternId.startsWith('custom-') ? 'Custom Configured' : 'Board Base (Custom)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 bg-gold-500/10 px-3 py-1.5 rounded-lg text-gold-500 group-hover:bg-gold-500 group-hover:text-black font-black text-xs transition-all">
                        <span>{selectedPatternId.startsWith('custom-') ? 'Edit Pattern' : 'Customize Pattern'}</span>
                        <ChevronRight size={16} />
                      </div>
                    </div>
                  </div>

                  {/* 2. PREDEFINED PATTERNS */}
                  {availablePatterns.map(pattern => (
                    <div key={pattern.id} onClick={() => handlePatternSelect(pattern)} className={`relative bg-surface-800 border-2 rounded-xl p-6 hover:border-gold-500 flex flex-col h-full transition-all group cursor-pointer ${selectedPatternId === pattern.id ? 'border-gold-500 shadow-[0_0_20px_rgba(245,158,11,0.2)]' : 'border-surface-700'}`}>
                      {selectedPatternId === pattern.id && (<div className="absolute -top-2 -right-2 bg-gold-500 text-black rounded-full p-1 shadow-lg z-10 animate-scaleIn"><CheckCircle size={20} /></div>)}
                      <div className="flex justify-between items-start mb-3">
                        <h3 className="font-bold text-theme-text-main text-lg leading-tight group-hover:text-gold-500 transition-colors">{pattern.name}</h3>
                        {pattern.classLevel && <span className="text-[9px] bg-surface-900 text-theme-text-muted px-1.5 py-0.5 rounded border border-surface-700 font-bold uppercase">{pattern.classLevel}</span>}
                      </div>
                      <div className="mb-6 flex-grow">
                        <div className="flex flex-wrap gap-2 mt-3">
                          {pattern.sections.map((s, i) => (
                            <span key={i} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold tracking-tight shadow-inner transition-all hover:brightness-110 ring-1 ${getSectionTagStyles(s.type)} ${isUrdu(s.type) ? 'font-urdu py-0.5' : ''}`}>
                              <span className="uppercase opacity-90">{s.type}</span>
                              <span className="w-px h-2.5 bg-current opacity-20"></span>
                              <span className="brightness-125 font-black">{s.attemptCount}/{s.questionCount}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center justify-between border-t border-surface-700/50 pt-4 mt-auto">
                        <div className="flex flex-col">
                          <span className="text-[9px] text-theme-text-muted uppercase font-black tracking-widest">Total Weight</span>
                          <span className="text-lg font-black text-gold-500 leading-none">{pattern.totalMarks} Marks</span>
                        </div>
                        <div className="bg-gold-500/10 p-2 rounded-lg text-gold-500 group-hover:bg-gold-500 group-hover:text-black transition-all">
                          <ChevronRight size={18} className={selectedPatternId === pattern.id ? 'translate-x-1' : ''} />
                        </div>
                      </div>
                    </div>
                  ))}

                  {availablePatterns.length === 0 && (
                    <div className="bg-surface-800/60 border border-surface-700 rounded-xl p-6 flex flex-col justify-center items-center text-center">
                      <Sparkles size={32} className="text-gold-500/40 mb-2" />
                      <p className="text-xs text-theme-text-muted font-bold">
                        No predefined patterns found for {selectedSubject}.
                      </p>
                      <p className="text-[11px] text-theme-text-muted/70 mt-1">
                        Click the Custom Pattern card to generate your paper!
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* 3. CUSTOM PATTERN BUILDER MODAL */}
              {showCustomPatternModal && (
                <CustomPatternModal
                  isOpen={showCustomPatternModal}
                  onClose={() => setShowCustomPatternModal(false)}
                  onApplyPattern={handlePatternSelect}
                  classLevel={selectedClass}
                  subject={selectedSubject}
                  availableChapters={scopedChaptersForCustom}
                  scopedQuestionPool={customPoolQuestions}
                  isLoadingQuestionPool={isLoadingCustomPool}
                  boardPattern={defaultBoardPattern}
                  subjectPatterns={availablePatterns}
                  user={user}
                  initialPattern={
                    selectedPatternId.startsWith('custom-') && ((customPatternDraftSections && customPatternDraftSections.length > 0) || originalSections.length > 0)
                      ? {
                          id: selectedPatternId,
                          name: defaultBoardPattern?.name
                            ? `${defaultBoardPattern.name} (Custom)`
                            : `${selectedSubject || 'Class'} Custom Test Pattern`,
                          description: 'Custom pattern configured by user',
                          totalMarks: originalSections.reduce((acc, s) => acc + s.attemptCount * s.marksPerQuestion, 0),
                          timeAllowed: paperTime,
                          classLevel: selectedClass,
                          subject: selectedSubject,
                          sections: customPatternDraftSections && customPatternDraftSections.length > 0
                            ? customPatternDraftSections
                            : originalSections
                        }
                      : null
                  }
                />
              )}
            </div>
          )}

          {step === 5 && (
            <div className="animate-fadeIn flex flex-col h-full w-full">
                <div className="bg-surface-800 border border-surface-700 rounded-2xl overflow-hidden flex flex-col relative shadow-2xl w-full h-[calc(100vh-78px)] sm:h-[calc(100vh-108px)] min-h-[540px]">
                    <div className="flex-shrink-0 z-40 bg-surface-900 border-b border-gold-500/30 shadow-md">
                        {/* Compact Top Header + Inline Auto / Manual / Clear Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 border-b border-surface-700/60 bg-surface-800/95">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <h2 className="text-sm sm:text-base font-black text-theme-text-main uppercase tracking-wider whitespace-nowrap">
                              Select Questions
                            </h2>
                            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-gold-500/10 border border-gold-500/30 text-[10px] font-bold text-[#94703C] whitespace-nowrap">
                              {selectedSubject} • {selectedClass}
                            </span>
                            <div className="inline-flex items-center bg-surface-900 border border-surface-700 rounded-lg p-0.5">
                              {(['English', 'Urdu', 'Both'] as const).map(m => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => setSelectedMedium(m)}
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase transition-all cursor-pointer ${
                                    selectedMedium === m
                                      ? 'bg-gold-500 text-black shadow-2xs'
                                      : 'text-theme-text-muted hover:text-theme-text-main'
                                  }`}
                                  title={`Show ${m} MCQ Options & Text`}
                                >
                                  {m === 'English' ? 'Eng' : m}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <button
                              type="button"
                              onClick={triggerAutoSelect}
                              className="bg-surface-900 border border-gold-500/50 hover:bg-gold-500 hover:text-black text-gold-500 px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all group"
                            >
                              <Wand2 size={14} className="group-hover:scale-110 transition-transform" />
                              <span className="text-[10px] font-black uppercase tracking-wider">Auto</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {}}
                              className="bg-surface-900 border border-surface-700 hover:border-gold-500 text-theme-text-main px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all group"
                            >
                              <Fingerprint size={14} className="group-hover:scale-110 transition-transform text-gold-500" />
                              <span className="text-[10px] font-black uppercase tracking-wider">Manual</span>
                            </button>
                            <button
                              type="button"
                              onClick={clearCurrentTab}
                              className="bg-surface-900 border border-surface-700 hover:border-red-500 text-red-400 px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all group"
                            >
                              <Eraser size={14} className="group-hover:scale-110 transition-transform" />
                              <span className="text-[10px] font-black uppercase tracking-wider">Clear</span>
                            </button>
                          </div>
                        </div>

                        {/* Single-Row Section Tabs */}
                        <div className="flex gap-1.5 px-2.5 py-1.5 overflow-x-auto custom-scrollbar border-b border-surface-700/50">
                            {originalSections.map(s => {
                               const isMCQ = isMcqSectionType(s.type);
                               const isGrouped = isGroupedSubPartSection(s);
                               const partsMultiplier = (!isMCQ && !isGrouped && s.subParts && s.subParts.length > 0) ? s.subParts.length : 1;
                               const groupedTarget = isGrouped
                                 ? (s.subParts || []).reduce((sum, p) => sum + Math.max(1, p.questionCount || 1), 0)
                                 : s.questionCount;
                               const tabLabel = s.title || (s.firstPartPrefix ? `${s.firstPartPrefix} ${s.type}` : s.type);
                               return (
                                <button
                                  key={s.id}
                                  type="button"
                                  title={tabLabel}
                                  onClick={() => { setActiveTabId(s.id); setSelectedTopicFilter('All'); }}
                                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase transition-all whitespace-nowrap flex items-center gap-2 border shrink-0 ${activeTabId === s.id ? 'bg-gold-500 text-black border-gold-500 shadow-sm' : 'bg-surface-800 text-theme-text-muted border-surface-700 hover:border-gold-500'}`}
                                >
                                  <span className="max-w-[230px] truncate">{tabLabel}</span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-black tabular-nums ${activeTabId === s.id ? 'bg-black/20 text-black' : 'bg-surface-900 text-gold-500'}`}>
                                    { (isMCQ || isGrouped) ? (sectionSelections[s.id] || []).length : Math.floor((sectionSelections[s.id] || []).length / partsMultiplier) }/{groupedTarget}
                                  </span>
                                </button>
                               )
                            })}
                        </div>

                        {/* Compact Topic Filter Row */}
                        {activeSection && !isMcqSectionType(activeSection.type) && !(activeSection.subParts && activeSection.subParts.length > 0) && (
                          <div className="bg-surface-900 px-2.5 py-1.5 overflow-x-auto custom-scrollbar flex items-center gap-1.5 no-scrollbar">
                             <div className="flex items-center gap-1.5 px-2 text-gold-500/70 border-r border-surface-700 mr-0.5 shrink-0"><Tag size={12} /><span className="text-[10px] font-black uppercase tracking-tighter">Topics</span></div>
                             {currentSectionTopics.map(topic => {
                               const hasSelection = isTopicActiveInSelection(topic);
                               return (<button key={topic} onClick={() => setSelectedTopicFilter(topic)} className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase whitespace-nowrap transition-all border flex items-center gap-1 ${selectedTopicFilter === topic ? 'bg-gold-500 text-black border-gold-500' : hasSelection ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200' : 'bg-surface-800 text-theme-text-muted border-surface-700 hover:border-gold-500'}`}>{hasSelection && <Check size={10} className="stroke-[4]" />}{topic}</button>);
                             })}
                          </div>
                        )}
                    </div>

                    <div className="flex-grow min-h-0 overflow-y-auto px-3 sm:px-4 py-2.5 space-y-2 custom-scrollbar bg-surface-900/20 pb-6">
                        {isLoadingQuestions ? <div className="text-center py-10"><RefreshCw className="animate-spin mx-auto text-gold-500" size={32} /></div> : (
                            activeSection && (activeSection.subParts && activeSection.subParts.length > 0) && !isMcqSectionType(activeSection.type) && !isGroupedSubPartSection(activeSection) ? (
                                <div className="space-y-4">
                                    {Array.from({ length: activeSection.questionCount }).map((_, unitIdx) => (
                                      <div key={unitIdx} className="animate-fadeIn bg-surface-800/50 border border-surface-700 rounded-2xl p-3.5 sm:p-4 shadow-inner">
                                        <div className="flex items-center gap-2.5 mb-2.5">
                                          <div className="w-7 h-7 rounded-full bg-gold-500 flex items-center justify-center font-black text-black text-xs">
                                            {unitIdx + 1}
                                          </div>
                                          <h3 className="text-xs sm:text-sm font-black text-theme-text-main uppercase tracking-widest">Question Block</h3>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                          {activeSection.subParts!.map((part, pIdx) => (
                                            renderQuestionSlot(unitIdx, pIdx, part.label, part.type, part.specificChapters)
                                          ))}
                                        </div>
                                      </div>
                                    ))}
                                </div>
                            ) : activeSection && (isMcqSectionType(activeSection.type) || isGroupedSubPartSection(activeSection)) && (activeSection.subParts && activeSection.subParts.length > 0) ? (
                              <div className="space-y-4">
                                  {activeSection.subParts.map((part, pIdx) => {
                                      const isMCQSec = isMcqSectionType(activeSection.type);
                                      const selectionForSection = sectionSelections[activeTabId!] || [];
                                      const partLimit = isMCQSec ? (part.questionCount || 0) : Math.max(1, part.questionCount || 1);
                                      let offset = 0;
                                      for (let j = 0; j < pIdx; j++) {
                                        offset += isMCQSec ? (activeSection.subParts![j].questionCount || 0) : Math.max(1, activeSection.subParts![j].questionCount || 1);
                                      }
                                      const partIds = isMCQSec
                                        ? selectionForSection.slice(offset, offset + partLimit)
                                        : selectionForSection.filter(id => {
                                            const item = questionPool.find(qItem => qItem.id === id);
                                            return item ? matchesType(item.type, part.type || activeSection.type) : false;
                                          });
                                      const eligiblePartQuestions = questionPool.filter(q => {
                                        if (!matchesType(q.type, part.type || activeSection.type)) return false;
                                        if (part.specificChapters && part.specificChapters.length > 0) {
                                          const ch = availableChapters.find(c => c.id === q.chapterId);
                                          if (!ch || !isChapterMandatory(ch.name, part.specificChapters)) return false;
                                        }
                                        return true;
                                      });
                                      return (
                                        <div key={pIdx} className="space-y-2 animate-fadeIn border-l-2 border-gold-500/20 pl-3 mb-4">
                                          <div className="bg-surface-700/50 px-3 py-1.5 border-b border-gold-500/20 flex justify-between items-center rounded-xl">
                                            <div className="flex items-center gap-2 min-w-0">
                                              <span className="text-[10px] font-black uppercase text-gold-500 tracking-widest shrink-0">
                                                {part.isAlternative && pIdx > 0 ? `OR • ${part.type}` : part.type}
                                              </span>
                                              {Boolean(part.label?.trim()) && (
                                                <span className="italic text-theme-text-muted text-[11px] truncate">— {part.label}</span>
                                              )}
                                            </div>
                                            <span className="text-[9px] bg-gold-500 text-black px-2 py-0.5 rounded-full font-bold shrink-0">{partIds.length} / {partLimit} Selected</span>
                                          </div>
                                          {eligiblePartQuestions.map(q => {
                                              const isSelected = partIds.includes(q.id);
                                              return (
                                                <div key={q.id} onClick={() => {
                                                    const currentIds = [...(sectionSelections[activeTabId!] || [])];
                                                    const exists = partIds.includes(q.id);
                                                    if (exists) {
                                                      const globalIdx = currentIds.indexOf(q.id);
                                                      if (globalIdx > -1) {
                                                        currentIds.splice(globalIdx, 1);
                                                        setSectionSelections(prev => ({ ...prev, [activeTabId!]: currentIds }));
                                                      }
                                                    } else {
                                                      if (partIds.length >= partLimit) {
                                                        return;
                                                      }
                                                      if (isMCQSec) {
                                                        currentIds.splice(offset + partIds.length, 0, q.id);
                                                        setSectionSelections(prev => ({ ...prev, [activeTabId!]: currentIds }));
                                                      } else {
                                                        const nextWithNew = [...currentIds, q.id];
                                                        // Keep selected IDs cleanly grouped in subPart order
                                                        const orderedIds: string[] = [];
                                                        const placed = new Set<string>();
                                                        activeSection.subParts!.forEach(sp => {
                                                          nextWithNew.forEach(id => {
                                                            if (placed.has(id)) return;
                                                            const qItem = questionPool.find(x => x.id === id);
                                                            if (qItem && matchesType(qItem.type, sp.type || activeSection.type)) {
                                                              orderedIds.push(id);
                                                              placed.add(id);
                                                            }
                                                          });
                                                        });
                                                        nextWithNew.forEach(id => {
                                                          if (!placed.has(id)) orderedIds.push(id);
                                                        });
                                                        setSectionSelections(prev => ({ ...prev, [activeTabId!]: orderedIds }));
                                                      }
                                                    }
                                                }} className={`p-2.5 rounded-xl border flex flex-col gap-1.5 cursor-pointer transition-all ${isSelected ? 'border-gold-500 bg-gold-500/10' : 'border-surface-700 bg-surface-800/40 hover:border-surface-500'}`}>
                                                    <div className="flex items-start gap-2.5">
                                                      {isSelected ? <CheckSquare className="text-gold-500 shrink-0 mt-0.5" size={20} /> : <Square className="text-theme-text-muted shrink-0 mt-0.5" size={20} />}
                                                      <div className="flex-grow min-w-0">
                                                          <p className="text-[12px] sm:text-sm text-theme-text-main font-medium whitespace-pre-wrap leading-snug">{renderFormattedPreview(q.text)}</p>
                                                          {q.textUrdu && <p className="text-[13px] text-right text-theme-text-muted font-urdu mt-1 whitespace-pre-wrap" dir="rtl">{renderFormattedPreview(q.textUrdu)}</p>}
                                                      </div>
                                                    </div>
                                                    {renderMCQOptionsSelection(q)}
                                                </div>
                                              );
                                          })}
                                        </div>
                                      )
                                   })}
                              </div>
                            ) : (
                                <div className="space-y-2">
                                  {(() => {
                                    const filteredQuestions = questionPool.filter(q => {
                                      const typeMatch = activeSection && matchesType(q.type, activeSection.type);
                                      if (!typeMatch) return false;
                                      if (activeSection?.specificChapters && activeSection.specificChapters.length > 0) {
                                        const ch = availableChapters.find(c => c.id === q.chapterId);
                                        if (ch && !isChapterMandatory(ch.name, activeSection.specificChapters)) return false;
                                      }
                                      if (selectedTopicFilter !== 'All') {
                                        const topic = q.subtopic || 'General';
                                        if (topic !== selectedTopicFilter) return false;
                                      }
                                      return true;
                                    });

                                    if (filteredQuestions.length === 0) {
                                      return (
                                        <div className="p-12 text-center text-theme-text-muted flex flex-col items-center">
                                          <AlertTriangle size={36} className="text-gold-500/40 mb-3" />
                                          <p className="font-bold text-sm text-theme-text-main">
                                            No questions found matching "{activeSection?.title || activeSection?.type}".
                                          </p>
                                          <p className="text-xs text-theme-text-muted mt-1">
                                            Make sure chapters and questions are uploaded for this subject ({selectedSubject}).
                                          </p>
                                        </div>
                                      );
                                    }

                                    return filteredQuestions.map(q => {
                                      const isSelected = activeTabId ? (sectionSelections[activeTabId] || []).includes(q.id) : false;
                                      const hasObjectiveOptions =
                                        isMcqSectionType(q.type) ||
                                        matchesType(q.type, (is11thEnglishClass(selectedClass, selectedSubject) || is12thEnglishClass(selectedClass, selectedSubject)) ? 'MCQs' : 'MCQ') ||
                                        Boolean(q.options && q.options.length > 0) ||
                                        Boolean(q.optionsUrdu && q.optionsUrdu.length > 0);
                                      return (
                                        <div key={q.id} onClick={() => {
                                            if (!activeTabId) return;
                                            const currentIds = sectionSelections[activeTabId] || [];
                                            const exists = currentIds.includes(q.id);
                                            if (exists) setSectionSelections(prev => ({ ...prev, [activeTabId]: currentIds.filter(id => id !== q.id) }));
                                            else {
                                              if (activeSection && currentIds.length >= activeSection.questionCount) { alert("Selection Limit Reached"); return; }
                                              setSectionSelections(prev => ({ ...prev, [activeTabId]: [...currentIds, q.id] }));
                                            }
                                        }} className={`p-2.5 sm:p-3 rounded-xl border flex flex-col gap-1.5 cursor-pointer transition-all ${isSelected ? 'border-gold-500 bg-gold-500/10 shadow-sm' : 'border-surface-700 bg-surface-800/40 hover:border-surface-500'}`}>
                                            <div className="flex items-start gap-2.5">
                                              {isSelected ? <CheckSquare className="text-gold-500 shrink-0 mt-0.5" size={20} /> : <Square className="text-theme-text-muted shrink-0 mt-0.5" size={20} />}
                                              <div className="flex-grow min-w-0">
                                                <div className={`grid grid-cols-1 ${q.textUrdu ? 'md:grid-cols-2' : ''} gap-3 items-start`}>
                                                  <div>
                                                    <p className="text-xs sm:text-sm text-theme-text-main leading-snug font-medium whitespace-pre-wrap">{renderFormattedPreview(q.text)}</p>
                                                    {q.subtopic && <p className={`text-[8px] text-theme-text-muted mt-1 uppercase tracking-widest font-black border-t border-surface-700/50 pt-0.5 inline-block ${isUrduPaper ? 'font-urdu' : ''}`}>Topic: {renderFormattedPreview(q.subtopic)}</p>}
                                                  </div>
                                                  {q.textUrdu && (<div className="border-t md:border-t-0 md:border-l border-surface-700/50 pt-1.5 md:pt-0 md:pl-4"><p className="text-base sm:text-lg text-right text-theme-text-main leading-relaxed font-urdu whitespace-pre-wrap" dir="rtl">{renderFormattedPreview(q.textUrdu)}</p></div>)}
                                                </div>
                                              </div>
                                            </div>
                                            {hasObjectiveOptions && renderMCQOptionsSelection(q)}
                                        </div>
                                      );
                                    });
                                  })()}
                                </div>
                            )
                        )}
                    </div>
                </div>

                {swappingSlot && (
                  <div className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-md animate-fadeIn">
                     <div className="bg-surface-800 border-2 border-gold-500/50 rounded-2xl w-full max-w-5xl max-h-[88vh] flex flex-col shadow-2xl animate-scaleIn">
                        <div className="px-5 py-3.5 border-b border-surface-700">
                           <div className="flex justify-between items-start">
                             <div>
                                <h3 className="text-lg sm:text-xl font-bold text-theme-text-main uppercase tracking-tighter">Choose Part Replacement</h3>
                                <p className="text-xs text-theme-text-muted mt-0.5">Replacing Unit {swappingSlot.unitIndex + 1}, Part {String.fromCharCode(97 + swappingSlot.partIndex)}</p>
                             </div>
                             <button onClick={() => setSwappingSlot(null)} className="p-1.5 text-theme-text-muted hover:text-[#0F172A]"><X size={22} /></button>
                           </div>
                        </div>
                        <div className="flex-grow overflow-y-auto p-3 sm:p-4 space-y-2.5 custom-scrollbar bg-surface-900/30">
                           {currentSwappingPool.length === 0 ? (
                             <div className="p-20 text-center text-theme-text-muted flex flex-col items-center">
                               <AlertTriangle size={48} className="opacity-20 mb-4" />
                               <p className="font-black uppercase tracking-widest text-[10px]">No questions found matching this part's criteria.</p>
                             </div>
                           ) : (
                             currentSwappingPool.map(q => {
                                const isAlreadyInSection = (sectionSelections[swappingSlot.sectionId] || []).includes(q.id);
                                const isMCQ = isMcqSectionType(q.type) || matchesType(q.type, (is11thEnglishClass(selectedClass, selectedSubject) || is12thEnglishClass(selectedClass, selectedSubject)) ? 'MCQs' : 'MCQ');
                                return (
                                  <div key={q.id} onClick={() => !isAlreadyInSection && swapQuestionPart(q.id)} className={`p-3 rounded-xl border transition-all ${isAlreadyInSection ? 'opacity-30 border-surface-700 cursor-not-allowed grayscale' : 'border-surface-700 bg-surface-800/60 cursor-pointer hover:border-gold-500 group shadow-md'}`}>
                                     <div className="flex items-start justify-between gap-4">
                                        <div className="flex-grow">
                                           <p className="text-[13px] text-theme-text-main leading-snug font-medium whitespace-pre-wrap">{renderFormattedPreview(q.text)}</p>
                                           {q.textUrdu && <p className="text-[12px] text-right text-theme-text-muted font-urdu mt-2 whitespace-pre-wrap" dir="rtl">{renderFormattedPreview(q.textUrdu)}</p>}
                                           <div className="mt-2 flex items-center gap-2">
                                              <span className="text-[8px] bg-surface-900 text-theme-text-muted px-1.5 py-0.5 rounded font-bold uppercase border border-surface-700">{q.type}</span>
                                              {q.subtopic && <span className="text-[8px] text-theme-text-muted font-bold">/ {q.subtopic}</span>}
                                           </div>
                                           {isMCQ && renderMCQOptionsSelection(q)}
                                        </div>
                                        <div className={`shrink-0 p-1 rounded-full border ${isAlreadyInSection ? 'border-surface-700 text-surface-700' : 'border-gold-500/20 text-gold-500 group-hover:bg-gold-500 group-hover:text-black transition-all'}`}>
                                           {isAlreadyInSection ? <Check size={14} /> : <MousePointer2 size={14} />}
                                        </div>
                                     </div>
                                  </div>
                                );
                             })
                           )}
                        </div>
                        <div className="p-4 border-t border-surface-700 bg-surface-900/30 flex justify-end"><Button variant="secondary" onClick={() => setSwappingSlot(null)} className="!w-auto px-6">Cancel Selection</Button></div>
                     </div>
                  </div>
                )}
            </div>
          )}

          {step === 6 && (
            <div className="animate-fadeIn flex flex-col items-center">
                <h2 className="text-2xl font-bold text-theme-text-main mb-8 uppercase tracking-widest">Select Medium</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-2xl">
                    {['English', 'Urdu', 'Both'].map(m => (
                        <div key={m} onClick={() => { setSelectedMedium(m as any); handleNext(); }} className={`bg-surface-800 border-2 rounded-2xl p-8 text-center cursor-pointer transition-all hover:-translate-y-1 ${selectedMedium === m ? 'border-gold-500 shadow-[0_0_20px_rgba(245,158,11,0.2)]' : 'border-surface-700 shadow-md'}`}>
                            <FileType className="mx-auto text-gold-500 mb-4" size={48} />
                            <span className="font-bold text-theme-text-main text-xl uppercase tracking-tighter">{m}</span>
                        </div>
                    ))}
                </div>
            </div>
          )}

          {step === 7 && (() => {
            const renderPrintSettingsCard = (isMobileDrawer: boolean = false) => (
              <div className={`bg-surface-800 border border-surface-700 h-full flex flex-col ${isMobileDrawer ? '' : 'rounded-2xl shadow-xl overflow-hidden'}`}>
                {/* Top App-Theme Banner: Print Settings */}
                <div className="bg-[#FBF6EE] border-b border-[#E6D5B8] px-5 py-4 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gold-500/15 border border-gold-500/30 flex items-center justify-center text-gold-600 shrink-0">
                      <Settings size={22} />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-black tracking-tight leading-none text-theme-text-main">Print Settings</h3>
                      <p className="text-xs text-[#94703C] font-semibold mt-1">Customize your paper</p>
                    </div>
                  </div>
                  {isMobileDrawer && (
                    <button
                      type="button"
                      onClick={() => setIsActionsMenuOpen(false)}
                      className="w-8 h-8 rounded-lg bg-gold-500/10 hover:bg-gold-500/20 text-gold-700 flex items-center justify-center transition-colors cursor-pointer"
                      title="Close Settings"
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>

                {/* Settings Body (Independently Scrollable) */}
                <div className="p-4 sm:p-5 space-y-5 text-theme-text-main flex-1 overflow-y-auto custom-scrollbar">
                  {/* 1. Typography Section */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2.5 pb-1.5 border-b border-surface-700">
                      <span className="w-7 h-7 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-gold-600 font-black text-xs flex items-center justify-center shrink-0">
                        Aa
                      </span>
                      <h4 className="font-extrabold text-sm text-theme-text-main tracking-tight">Typography</h4>
                    </div>

                    {/* Font Size */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Font Size</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFontSize(prev => Math.max(8, prev - 1))}
                          disabled={fontSize <= 8}
                          className="w-7 h-7 rounded-full border border-surface-700 bg-surface-900 hover:bg-[#FBF6EE] hover:border-gold-400 text-theme-text-main font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none"
                          title="Decrease Font Size (-)"
                        >
                          -
                        </button>
                        <span className="px-3 py-1 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-[#94703C] font-black text-xs min-w-[60px] text-center select-none">
                          {fontSize} px
                        </span>
                        <button
                          type="button"
                          onClick={() => setFontSize(prev => Math.min(20, prev + 1))}
                          disabled={fontSize >= 20}
                          className="w-7 h-7 rounded-full border border-[#E6D5B8] bg-[#FBF6EE] hover:bg-gold-500 hover:text-black text-gold-700 font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none"
                          title="Increase Font Size (+)"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Line Spacing */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Line Spacing</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLineSpacing(prev => Math.max(-10, prev - 1))}
                          disabled={lineSpacing <= -10}
                          className="w-7 h-7 rounded-full border border-surface-700 bg-surface-900 hover:bg-[#FBF6EE] hover:border-gold-400 text-theme-text-main font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none"
                          title="Decrease Line Spacing (-)"
                        >
                          -
                        </button>
                        <span className="px-3 py-1 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-[#94703C] font-black text-xs min-w-[60px] text-center select-none">
                          {lineSpacing}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLineSpacing(prev => Math.min(10, prev + 1))}
                          disabled={lineSpacing >= 10}
                          className="w-7 h-7 rounded-full border border-[#E6D5B8] bg-[#FBF6EE] hover:bg-gold-500 hover:text-black text-gold-700 font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none"
                          title="Increase Line Spacing (+)"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 2. Page Layout Section */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2.5 pb-1.5 border-b border-surface-700">
                      <span className="w-7 h-7 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-gold-600 flex items-center justify-center shrink-0">
                        <Layout size={15} />
                      </span>
                      <h4 className="font-extrabold text-sm text-theme-text-main tracking-tight">Page Layout</h4>
                    </div>

                    {/* Medium Selector */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Medium</span>
                      <select
                        value={selectedMedium}
                        onChange={(e) => setSelectedMedium(e.target.value as 'English' | 'Urdu' | 'Both')}
                        className="bg-surface-900 border border-surface-700 hover:border-gold-500 text-theme-text-main text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-gold-500/30 transition-all cursor-pointer min-w-[140px]"
                        title="Select Paper Medium"
                      >
                        <option value="English">English Only</option>
                        <option value="Urdu">Urdu Only</option>
                        <option value="Both">Both (Eng + Urdu)</option>
                      </select>
                    </div>

                    {/* Header Style */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Header Style</span>
                      <select
                        value={headerStyle}
                        onChange={(e) => handleHeaderStyleChange(e.target.value as any)}
                        className="bg-surface-900 border border-surface-700 hover:border-gold-500 text-theme-text-main text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-gold-500/30 transition-all cursor-pointer min-w-[140px]"
                        title="Select Paper Header Style"
                      >
                        <option value="default">Default Header</option>
                        <option value="sba">SBA Header</option>
                        <option value="layout3">Layout 3</option>
                        <option value="layout4">Layout 4</option>
                        <option value="layout5">Layout 5</option>
                        <option value="layout6">Layout 6</option>
                        <option value="layout7">Layout 7</option>
                        <option value="layout8">Layout 8</option>
                      </select>
                    </div>

                    {/* Pages Per Sheet */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Pages Per Sheet</span>
                      <select
                        value={papersPerSheet}
                        onChange={(e) => setPapersPerSheet(Number(e.target.value) as 1 | 2)}
                        className="bg-surface-900 border border-surface-700 hover:border-gold-500 text-theme-text-main text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-gold-500/30 transition-all cursor-pointer min-w-[140px]"
                        title="Select Pages Per Sheet"
                      >
                        <option value={1}>1 Page / Sheet</option>
                        <option value={2}>2 Pages / Sheet</option>
                      </select>
                    </div>

                    {/* Page Break after MCQs */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Page Break after MCQs</span>
                      <button
                        type="button"
                        onClick={() => setPageBreakAfterMCQ(!pageBreakAfterMCQ)}
                        className={`relative inline-flex items-center h-7 rounded-full px-2 transition-colors cursor-pointer select-none border ${
                          pageBreakAfterMCQ
                            ? 'bg-gold-500 border-gold-600 text-black'
                            : 'bg-surface-900 border-surface-700 text-theme-text-muted'
                        } min-w-[68px] justify-between`}
                        title="Toggle Page Break After MCQs"
                      >
                        {pageBreakAfterMCQ ? (
                          <>
                            <span className="text-[10px] font-black uppercase pl-1">ON</span>
                            <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                          </>
                        ) : (
                          <>
                            <span className="w-4 h-4 rounded-full bg-surface-600 shadow-xs" />
                            <span className="text-[10px] font-black uppercase pr-1">OFF</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Question Outline / Border */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Question Outline</span>
                      <button
                        type="button"
                        onClick={() => handleToggleQuestionBorder(!showQuestionBorder)}
                        className={`relative inline-flex items-center h-7 rounded-full px-2 transition-colors cursor-pointer select-none border ${
                          showQuestionBorder
                            ? 'bg-gold-500 border-gold-600 text-black'
                            : 'bg-surface-900 border-surface-700 text-theme-text-muted'
                        } min-w-[68px] justify-between`}
                        title="Toggle Question Outline / Border"
                      >
                        {showQuestionBorder ? (
                          <>
                            <span className="text-[10px] font-black uppercase pl-1">ON</span>
                            <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                          </>
                        ) : (
                          <>
                            <span className="w-4 h-4 rounded-full bg-surface-600 shadow-xs" />
                            <span className="text-[10px] font-black uppercase pr-1">OFF</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 3. MCQ & Appearance Section */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2.5 pb-1.5 border-b border-surface-700">
                      <span className="w-7 h-7 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-gold-600 flex items-center justify-center shrink-0">
                        <CheckCircle size={15} />
                      </span>
                      <h4 className="font-extrabold text-sm text-theme-text-main tracking-tight">MCQ & Appearance</h4>
                    </div>

                    {/* Bubble Sheet */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Bubble Sheet</span>
                      <select
                        value={bubbleSheetPosition}
                        onChange={(e) => setBubbleSheetPosition(e.target.value as BubbleSheetPosition)}
                        className="bg-surface-900 border border-surface-700 hover:border-gold-500 text-theme-text-main text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-gold-500/30 transition-all cursor-pointer min-w-[140px]"
                        title="Select MCQ Bubble Sheet Position"
                      >
                        <option value="above_mcq">Above MCQs</option>
                        <option value="below_mcq">Below MCQs</option>
                        <option value="paper_end">End of Paper</option>
                        <option value="none">Off / Hide</option>
                      </select>
                    </div>

                    {/* Background Logo */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Background Logo</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWatermarkOpacity(prev => Math.max(0, prev - 1))}
                          disabled={watermarkOpacity <= 0}
                          className="w-7 h-7 rounded-full border border-surface-700 bg-surface-900 hover:bg-[#FBF6EE] hover:border-gold-400 text-theme-text-main font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none"
                          title="Decrease Watermark Opacity (-)"
                        >
                          -
                        </button>
                        <span className="px-3 py-1 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-[#94703C] font-black text-xs min-w-[60px] text-center select-none">
                          {watermarkOpacity} / 10
                        </span>
                        <button
                          type="button"
                          onClick={() => setWatermarkOpacity(prev => Math.min(10, prev + 1))}
                          disabled={watermarkOpacity >= 10}
                          className="w-7 h-7 rounded-full border border-[#E6D5B8] bg-[#FBF6EE] hover:bg-gold-500 hover:text-black text-gold-700 font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none"
                          title="Increase Watermark Opacity (+)"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 4. Answer Key Section */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2.5 pb-1.5 border-b border-surface-700">
                      <span className="w-7 h-7 rounded-lg bg-[#FBF6EE] border border-[#E6D5B8] text-gold-600 flex items-center justify-center shrink-0">
                        <Key size={15} />
                      </span>
                      <h4 className="font-extrabold text-sm text-theme-text-main tracking-tight">Answer Key</h4>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-theme-text-muted">Answer Key</span>
                      <select
                        value={showAnswerKey ? 'visible' : 'hidden'}
                        onChange={(e) => setShowAnswerKey(e.target.value === 'visible')}
                        className="bg-surface-900 border border-surface-700 hover:border-gold-500 text-theme-text-main text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-gold-500/30 transition-all cursor-pointer min-w-[140px]"
                      >
                        <option value="hidden">Hidden</option>
                        <option value="visible">Visible</option>
                      </select>
                    </div>
                  </div>

                  {/* 5. Action Buttons */}
                  <div className="pt-2 space-y-2.5">
                    <button
                      type="button"
                      onClick={handlePrint}
                      disabled={isSavingPaper || isDownloadingPdf}
                      className="w-full py-3 px-4 rounded-xl bg-gold-500 hover:bg-gold-400 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <Printer size={16} />
                      <span>PRINT PAPER</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={isDownloadingPdf || isSavingPaper}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#FBF6EE] hover:bg-[#F5EAD8] text-[#94703C] border border-[#E6D5B8] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <FileDown size={16} className={isDownloadingPdf ? 'animate-bounce' : ''} />
                      <span>{isDownloadingPdf ? 'PREPARING PDF...' : 'DOWNLOAD PDF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsActionsMenuOpen(false);
                        executeSave(true);
                      }}
                      disabled={isSavingPaper}
                      className="w-full py-2.5 px-4 rounded-xl bg-surface-900 hover:bg-[#FBF6EE] text-theme-text-main hover:text-[#94703C] border border-surface-700 hover:border-[#E6D5B8] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <Save size={16} className={`text-gold-600 ${isSavingPaper ? 'animate-spin' : ''}`} />
                      <span>{isSavingPaper ? 'SAVING...' : (savedPaperId || initialPaper ? 'UPDATE PAPER' : 'SAVE PAPER')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );

            return (
              <div className="animate-fadeIn w-full pb-8 lg:pb-0 lg:h-full print:h-auto print:pb-0">
                <div className="flex flex-col lg:flex-row items-start lg:items-stretch gap-4 lg:gap-6 w-full lg:h-full print:h-auto">
                  {/* LEFT SIDE: Paper Preview Area (Independently Scrollable) */}
                  <div className="flex-1 min-w-0 w-full lg:h-full flex flex-col bg-surface-800 rounded-2xl border border-surface-700 shadow-lg overflow-hidden print:p-0 print:bg-white print:border-none print:shadow-none print:h-auto print:overflow-visible">
                    {/* Preview Top Toolbar Bar (hidden in print) */}
                    <div className="bg-[#FBF9F5] border-b border-surface-700 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0 print:hidden">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-surface-700 text-theme-text-main text-xs font-bold shadow-2xs">
                          <Search size={13} className="text-gold-600" />
                          <span>{Math.round(previewScale * 100)}%</span>
                        </span>
                        <span className="hidden sm:inline text-xs font-bold text-theme-text-muted truncate">
                          {selectedClass} • {selectedSubject}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-[#94703C] bg-[#FBF6EE] border border-[#E6D5B8] px-3 py-1 rounded-lg shadow-2xs">
                          {papersPerSheet === 2 ? '2 Pages / Sheet' : '1 Page / Sheet'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsActionsMenuOpen(true)}
                          className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gold-500 hover:bg-gold-600 text-black text-xs font-black shadow-xs cursor-pointer"
                        >
                          <Settings size={13} />
                          <span>Settings</span>
                        </button>
                      </div>
                    </div>

                    {/* Scaled A4 Paper Container (Print-Preview Style Separated Pages) */}
                    <div className="flex-1 lg:overflow-y-auto custom-scrollbar p-2 sm:p-6 bg-slate-200/75 print:p-0 print:bg-white print:overflow-visible">
                      <div
                        ref={previewOuterRef}
                        className={`a4-preview-outer w-full mx-auto relative ${previewScale < 1 ? 'overflow-hidden' : 'overflow-visible'} print:overflow-visible`}
                        style={{
                          maxWidth: papersPerSheet === 2 ? '1123px' : '794px',
                          height: scaledHeight ? `${scaledHeight}px` : 'auto'
                        }}
                      >
                        <div
                          ref={previewScalerRef}
                          className="a4-preview-scaler mx-auto print:shadow-none transition-transform relative group/paper"
                          style={{
                            width: papersPerSheet === 2 ? '1123px' : '794px',
                            minHeight: 'auto',
                            color: '#000000',
                            backgroundColor: 'transparent',
                            transform: previewScale < 1 ? `scale(${previewScale})` : 'none',
                            transformOrigin: 'top left'
                          }}
                        >
                          <PrintablePaper
                            instituteProfile={effectiveInstituteProfile}
                            classLevel={selectedClass}
                            subject={selectedSubject}
                            totalMarks={effectiveSections.reduce((acc, s) => acc + (s.attemptCount * s.marksPerQuestion), 0)}
                            sections={effectiveSections}
                            questions={getSelectedQuestions()}
                            layoutMode={papersPerSheet}
                            papersPerSheet={papersPerSheet}
                            medium={selectedMedium}
                            showAnswerKey={showAnswerKey}
                            baseFontSize={fontSize}
                            lineSpacing={lineSpacing}
                            timeAllowed={paperTime}
                            paperCode={paperCode}
                            chaptersDisplay={getChaptersDisplay()}
                            headerStyle={headerStyle}
                            pageBreakAfterMCQ={pageBreakAfterMCQ}
                            bubbleSheetPosition={bubbleSheetPosition}
                            watermarkOpacity={watermarkOpacity}
                            isPaidUser={isUserAdmin || currentAccessEval.subscription.status === 'paid' || user.subscription?.status === 'paid'}
                            showQuestionBorder={showQuestionBorder}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* RIGHT SIDE: Print Settings Sidebar (Independently Scrollable on Desktop) */}
                  <aside className="hidden lg:flex lg:flex-col w-[330px] xl:w-[360px] shrink-0 lg:h-full print:hidden">
                    {renderPrintSettingsCard(false)}
                  </aside>
                </div>

                {/* MOBILE / TABLET RIGHT-SIDE DRAWER (Opened via top-right Settings toggler) */}
                {isActionsMenuOpen && (
                  <div className="lg:hidden fixed inset-0 z-[200] flex justify-end print:hidden animate-fadeIn">
                    <div
                      className="fixed inset-0 bg-black/50 backdrop-blur-xs"
                      onClick={() => setIsActionsMenuOpen(false)}
                    />
                    <div
                      ref={actionsMenuRef}
                      className="relative z-10 w-[330px] max-w-[88vw] h-full bg-surface-800 shadow-2xl overflow-hidden"
                    >
                      {renderPrintSettingsCard(true)}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
      </main>

      {/* Save / Action Toast Notification */}
      {saveStatusMessage && (
        <div className="fixed top-20 sm:top-24 left-1/2 -translate-x-1/2 z-[250] animate-fadeIn max-w-lg w-full px-4 print:hidden">
          <div className={`p-4 rounded-2xl shadow-[0_15px_40px_rgba(0,0,0,0.6)] border flex items-center gap-3 backdrop-blur-xl transition-all ${
            saveStatusMessage.type === 'success' 
              ? 'bg-emerald-950/95 border-emerald-500 text-emerald-100 shadow-[0_0_30px_rgba(16,185,129,0.35)]' 
              : 'bg-red-950/95 border-red-500 text-red-100 shadow-[0_0_30px_rgba(239,68,68,0.35)]'
          }`}>
            {saveStatusMessage.type === 'success' ? (
              <div className="w-9 h-9 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/40">
                <Check size={20} strokeWidth={3} />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center shrink-0 border border-red-500/40">
                <AlertCircle size={20} strokeWidth={2.5} />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="font-extrabold text-sm leading-snug">{saveStatusMessage.text}</p>
            </div>
            <button 
              onClick={() => setSaveStatusMessage(null)}
              className="text-theme-text-muted hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}
      {/* Subscription Lock / Daily or Monthly Quota Reached Modal */}
      {lockModalEval && (
        <SubscriptionLockModal
          isOpen={true}
          user={user}
          evaluation={lockModalEval}
          onClose={() => {
            setLockModalEval(null);
            onBack();
          }}
          onRefreshAccess={handleRefreshAccessInGenerator}
          isRefreshing={isRefreshingAccess}
        />
      )}
    </div>
  );
};
