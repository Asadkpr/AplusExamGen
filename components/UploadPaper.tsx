import React, { useState, useEffect } from 'react';
import { Button } from './Button';
import { Input } from './Input';
import { CLASSES, SUBJECTS_BY_CLASS, CARD_COLORS } from '../constants';
import { getSubjects, addSubject, deleteSubject, renameSubject, setSubjectCategoryOverride } from '../services/subjectService';
import { getChapters, addChapter, deleteChapter, renameChapter } from '../services/chapterService';
import { saveUploadedChapterContent } from '../services/questionService';
import {
  getAdminSubjectTypes,
  registerQuestionTypes,
  canonicalizeTypeForDisplay,
  deduplicateTypes
} from '../services/questionTypeService';
import {
  is11thEnglishClass,
  is12thEnglishClass,
  is4thTo8thEnglishClass,
  isMcqSectionType,
  ENGLISH_11TH_ALL_CONTENT_TYPES,
  ENGLISH_12TH_ALL_CONTENT_TYPES,
  ENGLISH_4TH_TO_8TH_ALLOWED_TYPES
} from '../services/punjabEnglishBoardPatterns';
import { useBackHandler, pushBackGuard } from '../services/backNavigationService';
import { GoogleGenAI } from "@google/genai";
import * as XLSX from 'xlsx';
import { 
  ArrowLeft, UploadCloud, FileSpreadsheet, CheckCircle, X, Info, 
  GraduationCap, FileText, ChevronRight, Plus, Trash2, Edit, RefreshCw, 
  Database, ListChecks, AlertTriangle, FileDown, BookText, Layers, FolderInput
} from 'lucide-react';
import { Chapter, User, Question, Subtopic, QuestionType } from '../types';
import { renderFormattedTextWithLatex, validateQuestionLatex, LatexValidationError } from '../services/latexTableRenderer';
import { getRtlFontClass, getRtlLang, isArabicText } from '../services/scriptUtils';
import { CategorizedSubjectPicker } from './CategorizedSubjectPicker';
import {
  SubjectCategory,
  SUBJECT_CATEGORY_ORDER,
  SUBJECT_CATEGORY_META,
  getSubjectCategory
} from '../services/subjectDisplayUtils';

interface UploadPaperProps {
  user: User;
  onBack: () => void;
}

const generateId = () => {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
};

const isUrduStyleSubject = (subject: string) => {
  const s = (subject || '').toLowerCase();
  return s.includes('urdu') || s.includes('islam') || s.includes('pak study') || s.includes('pak studies') || s.includes('arab') || s.includes('per') || s.includes('ethic') || s.includes('quran') || /[\u0600-\u06FF]/.test(subject || '');
};

const isEnglishSubject = (subject: string) => {
  return subject.toLowerCase().includes('english');
};

const isMathOrStatsSubject = (subject: string) => {
  const s = (subject || '').toLowerCase();
  return s.includes('math') || s.includes('stat') || s.includes('hisab') || s.includes('حساب') || s.includes('ریاضی') || s.includes('شماریات');
};

const ENGLISH_SUBTYPES = [
  'MCQs', 'Verb', 'Spelling', 'Meaning', 'Antonym', 'Preposition', 'Grammar', 'MCQ',
  'SHORT', 'SHORT-Poetry', 'SHORT-Drama', 'SHORT-prose', 'SHORT-Novel',
  'Critical Appreciation',
  'Translate', 'Translation', 'Summary', 'Paraphrase', 'Idioms',
  'Letter', 'Application', 'Story', 'Essay', 'Dialogue',
  'Passage', 'Sentences', 'Alternate', 'Voice', 'Punctuation', 'Pair of Words'
];

// Utility to detect if text contains Urdu characters
const isUrduText = (text: string) => /[\u0600-\u06FF]/.test(text || '');

// Utility to render text with support for LaTeX tables (\begin{array}), equations, *bold*, **bold**, <b>bold</b> and :underline: in preview
const renderFormattedTextPreview = (text: string, subject?: string) => {
  if (!text) return null;
  const isUrdu = isUrduText(text);
  const rtlClass = isUrdu ? getRtlFontClass(text, subject) : '';
  const rtlLang = isUrdu ? getRtlLang(text, subject) : undefined;
  return (
    <span
      className={`${isUrdu ? `${rtlClass} text-right block text-lg` : ''} whitespace-pre-wrap`}
      dir={isUrdu ? 'rtl' : 'ltr'}
      lang={rtlLang}
    >
      {renderFormattedTextWithLatex(text, { variant: 'preview', isUrduContext: isUrdu, subject })}
    </span>
  );
};

const getSubtypeColor = (type: string) => {
  const t = type.toLowerCase();
  if (t === 'verb') return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 [.light-theme_&]:bg-emerald-100 [.light-theme_&]:text-emerald-700 [.light-theme_&]:border-emerald-200';
  if (t === 'spelling') return 'bg-sky-500/10 text-sky-400 border-sky-500/20 [.light-theme_&]:bg-sky-100 [.light-theme_&]:text-sky-700 [.light-theme_&]:border-sky-200';
  if (t === 'meaning' || t === 'synonym') return 'bg-purple-500/10 text-purple-400 border-purple-500/20 [.light-theme_&]:bg-purple-100 [.light-theme_&]:text-purple-700 [.light-theme_&]:border-purple-200';
  if (t === 'grammar' || t === 'punctuation') return 'bg-amber-500/10 text-amber-400 border-amber-500/20 [.light-theme_&]:bg-amber-100 [.light-theme_&]:text-amber-700 [.light-theme_&]:border-amber-200';
  if (t === 'short-poetry' || t === 'short-drama') return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 [.light-theme_&]:bg-emerald-100 [.light-theme_&]:text-emerald-700 [.light-theme_&]:border-emerald-200';
  if (t === 'essay' || t === 'story' || t === 'letter' || t === 'application' || t === 'dialogue') return 'bg-rose-500/10 text-rose-400 border-rose-500/20 [.light-theme_&]:bg-rose-100 [.light-theme_&]:text-rose-700 [.light-theme_&]:border-rose-200';
  if (t === 'translate' || t === 'translation' || t === 'voice') return 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20 [.light-theme_&]:bg-indigo-100 [.light-theme_&]:text-indigo-700 [.light-theme_&]:border-indigo-200';
  if (t === 'passage' || t === 'summary' || t === 'paraphrase') return 'bg-teal-500/10 text-teal-400 border-teal-500/20 [.light-theme_&]:bg-teal-100 [.light-theme_&]:text-teal-700 [.light-theme_&]:border-teal-200';
  if (t === 'idioms' || t === 'sentences' || t === 'pair of words') return 'bg-orange-500/10 text-orange-400 border-orange-500/20 [.light-theme_&]:bg-orange-100 [.light-theme_&]:text-orange-700 [.light-theme_&]:border-orange-200';
  return 'bg-blue-500/10 text-blue-400 border-blue-500/20 [.light-theme_&]:bg-blue-100 [.light-theme_&]:text-blue-700 [.light-theme_&]:border-blue-200';
};

export const UploadPaper: React.FC<UploadPaperProps> = ({ user, onBack }) => {
  const [step, setStep] = useState(1);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);
  
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([]);
  const [availableChapters, setAvailableChapters] = useState<Chapter[]>([]);
  
  const [file, setFile] = useState<File | null>(null);
  const [parsedQuestions, setParsedQuestions] = useState<Question[]>([]);
  const [parsedSubtopics, setParsedSubtopics] = useState<Subtopic[]>([]);
  
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [parsedCount, setParsedCount] = useState(0);
  const [isConvertingMath, setIsConvertingMath] = useState(false);
  const [latexValidationErrors, setLatexValidationErrors] = useState<LatexValidationError[]>([]);
  const [invalidQuestionIds, setInvalidQuestionIds] = useState<Set<string>>(new Set());
  const [detectedNewTypes, setDetectedNewTypes] = useState<string[]>([]);
  const [savedNewTypes, setSavedNewTypes] = useState<string[]>([]);

  const isAdmin = user.email === 'admin' || user.email === 'admin@aplusexamgen.com' || user.id === 'local-admin';
  const isUrduPaper = isUrduStyleSubject(selectedSubject);
  const isEnglish = isEnglishSubject(selectedSubject);
  const isMathOrStats = isMathOrStatsSubject(selectedSubject);

  useEffect(() => {
    if (parsedQuestions.length > 0 && window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise();
    }
  }, [parsedQuestions, isConvertingMath]);

  useEffect(() => {
    if (selectedClass) loadSubjects();
  }, [selectedClass]);

  const loadSubjects = async (cls: string = selectedClass) => {
    if (!cls) return;
    const staticSubjects = SUBJECTS_BY_CLASS[cls] || [];
    setAvailableSubjects(staticSubjects);
    try {
      const allSubjectsMap = await getSubjects(true);
      const dynamicSubjects = allSubjectsMap[cls];
      if (dynamicSubjects && dynamicSubjects.length > 0) {
        setAvailableSubjects(dynamicSubjects);
      } else {
        setAvailableSubjects(staticSubjects);
      }
    } catch (e) {
      console.error("Failed to load subjects", e);
    }
  };

  useEffect(() => {
    if (selectedClass && selectedSubject) loadChapters(selectedSubject, selectedClass);
  }, [selectedClass, selectedSubject]);

  const loadChapters = async (subj: string = selectedSubject, cls: string = selectedClass) => {
    if (!subj || !cls) return;
    setIsActionLoading(true);
    try {
      const chapters = await getChapters(subj, cls, false, true);
      setAvailableChapters(chapters);
    } catch (e) {
      console.error("Failed to load chapters", e);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleBack = () => {
    if (step === 1) onBack();
    else if (step === 2) { setSelectedClass(''); setStep(1); }
    else if (step === 3) { setSelectedSubject(''); setStep(2); }
    else if (step === 4) {
      setSelectedChapter(null);
      resetUploadState();
      setStep(3);
      if (selectedSubject && selectedClass) {
        loadChapters(selectedSubject, selectedClass);
      }
    }
  };

  const resetUploadState = () => {
    setFile(null);
    setParsedQuestions([]);
    setUploadSuccess(false);
    setIsConvertingMath(false);
    setLatexValidationErrors([]);
    setInvalidQuestionIds(new Set());
    setDetectedNewTypes([]);
    setSavedNewTypes([]);
  };

  const [newSubjectName, setNewSubjectName] = useState('');
  const [addSubjectModal, setAddSubjectModal] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [editingSubjectOriginalName, setEditingSubjectOriginalName] = useState('');
  const [editSubjectModal, setEditSubjectModal] = useState(false);
  const [moveSubjectModal, setMoveSubjectModal] = useState(false);
  const [movingSubjectName, setMovingSubjectName] = useState('');
  const [movingTargetCategory, setMovingTargetCategory] = useState<SubjectCategory>('compulsory');
  const [moveToast, setMoveToast] = useState<string | null>(null);
  const [addChapterModal, setAddChapterModal] = useState(false);
  const [newChapterName, setNewChapterName] = useState('');
  const [editChapterModal, setEditChapterModal] = useState(false);
  const [editingChapter, setEditingChapter] = useState<Chapter | null>(null);

  useEffect(() => {
    if (!moveToast) return;
    const t = setTimeout(() => setMoveToast(null), 3500);
    return () => clearTimeout(t);
  }, [moveToast]);

  useEffect(() => {
    pushBackGuard();
  }, [step, addSubjectModal, editSubjectModal, moveSubjectModal, addChapterModal, editChapterModal]);

  useBackHandler(() => {
    if (addSubjectModal) { setAddSubjectModal(false); return true; }
    if (editSubjectModal) { setEditSubjectModal(false); return true; }
    if (moveSubjectModal) { setMoveSubjectModal(false); return true; }
    if (addChapterModal) { setAddChapterModal(false); return true; }
    if (editChapterModal) { setEditChapterModal(false); return true; }
    if (step > 1) {
      setStep(step - 1);
      return true;
    }
    return false;
  });

  const handleSaveNewSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    setIsActionLoading(true);
    try {
      const success = await addSubject(selectedClass, newSubjectName.trim());
      if (success) { 
        await loadSubjects(selectedClass); 
        setAddSubjectModal(false); 
        setNewSubjectName(''); 
      } else {
        alert("Could not add subject. Please try again.");
      }
    } catch (err: any) {
      alert("Error adding subject: " + (err?.message || err));
    } finally { 
      setIsActionLoading(false); 
    }
  };

  const handleUpdateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNewName = newSubjectName.trim();
    if (cleanNewName && editingSubjectOriginalName && cleanNewName !== editingSubjectOriginalName) {
      setIsActionLoading(true);
      try {
        const success = await renameSubject(selectedClass, editingSubjectOriginalName, cleanNewName);
        if (success) {
          await loadSubjects(selectedClass);
          setEditSubjectModal(false);
          setNewSubjectName('');
          setEditingSubjectOriginalName('');
        } else {
          alert("Could not rename subject. Please check permissions.");
        }
      } catch (err) {
        console.error("Subject update failed", err);
      } finally { 
        setIsActionLoading(false); 
      }
    } else {
      setEditSubjectModal(false);
    }
  };

  const handleDeleteSubject = async (subj: string) => {
    if (!window.confirm(`Are you sure you want to delete ${subj}? All associated data for this subject will be hidden.`)) return;
    setIsActionLoading(true);
    try {
      await deleteSubject(selectedClass, subj);
      await loadSubjects(selectedClass);
    } catch (e) {
      console.error("Deletion failed", e);
    } finally {
      setIsActionLoading(false);
    }
  };

  const openMoveSubjectModal = (subj: string) => {
    const currentCat = getSubjectCategory(subj, selectedClass);
    setMovingSubjectName(subj);
    setMovingTargetCategory(currentCat);
    setMoveSubjectModal(true);
  };

  const handleMoveSubjectCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingSubjectName || !selectedClass) return;
    const currentCat = getSubjectCategory(movingSubjectName, selectedClass);
    if (movingTargetCategory === currentCat) {
      setMoveSubjectModal(false);
      return;
    }
    setIsActionLoading(true);
    try {
      const success = await setSubjectCategoryOverride(selectedClass, movingSubjectName, movingTargetCategory);
      if (success) {
        const meta = SUBJECT_CATEGORY_META[movingTargetCategory];
        setMoveToast(`"${movingSubjectName}" moved to ${meta.label} (${meta.labelUrdu}).`);
        setMoveSubjectModal(false);
        setMovingSubjectName('');
      }
    } catch (err) {
      console.error("Subject category move failed", err);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleSaveNewChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterName.trim()) return;
    setIsActionLoading(true);
    try {
      const success = await addChapter(selectedSubject, selectedClass, newChapterName.trim());
      if (success) {
        await loadChapters(selectedSubject, selectedClass);
        setAddChapterModal(false);
        setNewChapterName('');
      } else {
        alert("Failed to add chapter. Please try again.");
      }
    } catch (err: any) {
      alert("Error adding chapter: " + (err?.message || err));
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleUpdateChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newChapterName.trim() && editingChapter) {
      setIsActionLoading(true);
      try {
        const success = await renameChapter(editingChapter.id, newChapterName.trim());
        if (success) {
          await loadChapters(selectedSubject, selectedClass);
          setEditChapterModal(false);
          setNewChapterName('');
          setEditingChapter(null);
        }
      } finally {
        setIsActionLoading(false);
      }
    }
  };

  const handleDeleteChapterAction = async (chId: string, chName: string) => {
    if (!window.confirm(`Are you sure you want to delete chapter: ${chName}?`)) return;
    setIsActionLoading(true);
    try {
      await deleteChapter(chId);
      await loadChapters(selectedSubject, selectedClass);
    } catch (e) {
      console.error("Chapter deletion failed", e);
    } finally {
      setIsActionLoading(false);
    }
  };

  const TEMPLATE_HEADERS = [
    "Subtopic", "Type", "Question(Eng)", "Question(Urdu)", 
    "OptA(Eng)", "OptB(Eng)", "OptC(Eng)", "OptD(Eng)", 
    "OptA(Urdu)", "OptB(Urdu)", "OptC(Urdu)", "OptD(Urdu)", 
    "CorrectAnswer", "Marks"
  ];

  const getMathStatsTableSampleRows = (): string[][] => [
    [
      "Frequency Distribution",
      "SHORT",
      "Find the arithmetic mean $\\bar{X} = \\frac{\\sum fx}{\\sum f}$ from the following frequency table: @ $$\\begin{array}{|c|c|c|c|c|c|} \\hline x & 10 & 20 & 30 & 40 & 50 \\\\ \\hline f & 4 & 6 & 10 & 7 & 3 \\\\ \\hline \\end{array}$$",
      "درج ذیل تعددی جدول سے حسابی اوسط $\\bar{X} = \\frac{\\sum fx}{\\sum f}$ معلوم کریں: @ $$\\begin{array}{|c|c|c|c|c|c|} \\hline x & 10 & 20 & 30 & 40 & 50 \\\\ \\hline f & 4 & 6 & 10 & 7 & 3 \\\\ \\hline \\end{array}$$",
      "", "", "", "", "", "", "", "", "", "2"
    ],
    [
      "Grouped Data & Median",
      "LONG",
      "Compute the *Median* and *Mode* from the grouped frequency distribution given below: @ $$\\begin{array}{|c|c|c|} \\hline \\multicolumn{3}{|c|}{\\textbf{Grouped Marks Distribution}} \\\\ \\hline \\text{Class Interval} & \\text{Midpoint } (x_i) & \\text{Frequency } (f_i) \\\\ \\hline 0 - 10 & 5 & 4 \\\\ \\hline 10 - 20 & 15 & 8 \\\\ \\hline 20 - 30 & 25 & 12 \\\\ \\hline 30 - 40 & 35 & 6 \\\\ \\hline \\end{array}$$",
      "نیچے دیے گئے گروہی تعددی جدول سے *وسطانیہ* اور *عادہ* معلوم کریں: @ $$\\begin{array}{|c|c|c|} \\hline \\multicolumn{3}{|c|}{\\textbf{Marks Distribution}} \\\\ \\hline \\text{Class Interval} & x_i & f_i \\\\ \\hline 0 - 10 & 5 & 4 \\\\ \\hline 10 - 20 & 15 & 8 \\\\ \\hline 20 - 30 & 25 & 12 \\\\ \\hline 30 - 40 & 35 & 6 \\\\ \\hline \\end{array}$$",
      "", "", "", "", "", "", "", "", "", "5"
    ],
    [
      "Probability Distribution",
      "MCQ",
      "For the probability distribution table below, find the value of $k$: @ $$\\begin{array}{|c|c|c|c|c|} \\hline X & 0 & 1 & 2 & 3 \\\\ \\hline P(X) & 0.1 & k & 0.4 & 0.2 \\\\ \\hline \\end{array}$$",
      "درج ذیل احتمالی جدول کے لیے $k$ کی قیمت معلوم کریں: @ $$\\begin{array}{|c|c|c|c|c|} \\hline X & 0 & 1 & 2 & 3 \\\\ \\hline P(X) & 0.1 & k & 0.4 & 0.2 \\\\ \\hline \\end{array}$$",
      "$0.1$", "$0.2$", "$0.3$", "$0.5$",
      "$0.1$", "$0.2$", "$0.3$", "$0.5$",
      "C", "1"
    ],
    [
      "Variance & Standard Deviation",
      "LONG",
      "Complete the following table and calculate the variance $S^2 = \\frac{\\sum f(x - \\bar{x})^2}{\\sum f}$: @ $$\\begin{array}{|l|c|c|r|} \\hline \\text{Category} & x & f & f \\cdot x \\\\ \\hline \\text{Group A} & 12 & 5 & 60 \\\\ \\hline \\text{Group B} & 18 & 8 & 144 \\\\ \\hline \\text{Group C} & 24 & 7 & 168 \\\\ \\hline \\multicolumn{2}{|r|}{\\textbf{Total}} & \\sum f = 20 & \\sum fx = 372 \\\\ \\hline \\end{array}$$",
      "درج ذیل جدول کو مکمل کریں اور تغیر $S^2 = \\frac{\\sum f(x - \\bar{x})^2}{\\sum f}$ معلوم کریں: @ $$\\begin{array}{|l|c|c|r|} \\hline \\text{Group} & x & f & f \\cdot x \\\\ \\hline \\text{Group A} & 12 & 5 & 60 \\\\ \\hline \\text{Group B} & 18 & 8 & 144 \\\\ \\hline \\text{Group C} & 24 & 7 & 168 \\\\ \\hline \\multicolumn{2}{|r|}{\\textbf{Total}} & \\sum f = 20 & \\sum fx = 372 \\\\ \\hline \\end{array}$$",
      "", "", "", "", "", "", "", "", "", "5"
    ]
  ];

  const handleDownloadSampleExcel = (format: 'xlsx' | 'csv' = 'xlsx') => {
    const rows = getMathStatsTableSampleRows();
    const sheetData = [TEMPLATE_HEADERS, ...rows];

    if (format === 'xlsx') {
      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      ws['!cols'] = [
        { wch: 22 }, { wch: 10 }, { wch: 65 }, { wch: 65 },
        { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
        { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
        { wch: 14 }, { wch: 8 }
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Questions_Template');
      XLSX.writeFile(wb, `APLUS_${selectedSubject || 'Math_Statistics'}_LaTeX_Table_Sample.xlsx`);
      return;
    }

    const csvContent = [
      TEMPLATE_HEADERS.join(","),
      ...rows.map(row => row.map(cell => `"${(cell || '').replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `APLUS_${selectedSubject || 'Math_Statistics'}_LaTeX_Table_Sample.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadTemplate = () => {
    let rows: string[][] = [];

    if (is11thEnglishClass(selectedClass, selectedSubject)) {
       rows = [
         ["Synonyms", "Meaning", "The word :enormous: means:", "", "Small", "Huge", "Weak", "Fast", "", "", "", "", "B", "1"],
         ["Statements", "MCQ", "Norma found the package lying by the ___:", "", "Front door", "Kitchen", "Garden", "Garage", "", "", "", "", "A", "1"],
         ["Verbs", "Verb", "I ___ (read) this book since morning.", "", "read", "have been reading", "had read", "was reading", "", "", "", "", "B", "1"],
         ["Short Stories", "SHORT", "Why did Norma consider the tone and attitude of Mr. Steward offensive?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Poems", "SHORT-Poetry", "What is the central idea of the poem 'The Rain'?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["One-Act Plays", "SHORT-Drama", "Why couldn't the girl describe the killer?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Composition", "Letter", "Write a letter to your father requesting him to increase your monthly allowance.", "", "", "", "", "", "", "", "", "", "", "10"],
         ["Composition", "Application", "Write an application to the Principal of your college for full fee concession.", "", "", "", "", "", "", "", "", "", "", "10"],
         ["Composition", "Story", "Write a story on the moral: 'Union is Strength'.", "", "", "", "", "", "", "", "", "", "", "10"],
         ["Poetry", "Paraphrase", "I hear leaves drinking rain; @ I hear rich leaves on top", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Book-I", "Punctuation", "norma put the button unit beside her on the couch", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Vocabulary", "Pair of Words", "Accept, Except", "", "", "", "", "", "", "", "", "", "", "1"],
         ["Book-I", "Translation", "While she was stacking dishes, she turned abruptly, dried her hands, and took the package from the bottom cabinet.", "", "", "", "", "", "", "", "", "", "", "15"]
       ];
    } else if (is12thEnglishClass(selectedClass, selectedSubject)) {
       rows = [
         ["Synonyms", "Meaning", "The word :immense: means:", "", "Tiny", "Huge", "Slow", "Weak", "", "", "", "", "B", "1"],
         ["Antonyms", "Antonym", "The opposite of :abundant: is:", "", "Plentiful", "Scarce", "Rich", "Vast", "", "", "", "", "B", "1"],
         ["Prepositions", "Preposition", "He was absorbed ___ his studies.", "", "in", "on", "at", "with", "", "", "", "", "A", "1"],
         ["Grammar", "Grammar", "Choose the correct sentence:", "", "He is senior than me.", "He is senior to me.", "He is senior from me.", "He is senior of me.", "", "", "", "", "B", "1"],
         ["Prose", "SHORT-prose", "How did the earth come into existence?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Drama", "SHORT-Drama", "What is the central conflict in the drama?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Novel", "SHORT-Novel", "How did Mr. Chips feel on his first day at Brookfield?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Literature", "Critical Appreciation", "Write a critical appreciation of the given literary text.", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Composition", "Essay", "My Aim in Life", "", "", "", "", "", "", "", "", "", "", "15"],
         ["Vocabulary", "Idioms", "A bone of contention", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Composition", "Translate", "", "پاکستان ایک زرعی ملک ہے۔ اس کی زیادہ تر آبادی دیہات میں رہتی ہے۔", "", "", "", "", "", "", "", "", "", "15"],
         ["Alternate", "Alternate", "Write a paragraph on 'Village Life'.", "", "", "", "", "", "", "", "", "", "", "15"]
       ];
    } else if (is4thTo8thEnglishClass(selectedClass, selectedSubject)) {
       rows = [
         ["Objective", "MCQ", "Choose the correct plural of 'Child':", "", "Childs", "Children", "Childrens", "Childes", "", "", "", "", "B", "1"],
         ["Short Questions", "Short", "Why should we always speak the truth?", "", "", "", "", "", "", "", "", "", "", "2"],
         ["Translation", "Translation", "Pakistan is our dear homeland. We love it very much.", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Poetry", "Summary", "Write the summary of the poem 'A Nation's Strength'.", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Poetry", "Paraphrase", "Twinkle, twinkle, little star, @ How I wonder what you are!", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Composition", "Application", "Write an application to your Principal for sick leave.", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Composition", "Letter", "Write a letter to your friend inviting him/her to your birthday party.", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Composition", "Story", "Write a story with the moral 'Greed is a Curse'.", "", "", "", "", "", "", "", "", "", "", "5"],
         ["Composition", "Essay", "My Best Friend", "", "", "", "", "", "", "", "", "", "", "10"],
         ["Composition", "Paragraph", "My School", "", "", "", "", "", "", "", "", "", "", "10"],
         ["Composition", "Dialogue", "Write a dialogue between two friends about the importance of reading books.", "", "", "", "", "", "", "", "", "", "", "5"]
       ];
    } else if (isEnglish) {
       rows = [
         ["Verbs", "Verb", "I ___ (read) this book since morning.", "", "read", "have been reading", "had read", "was reading", "", "", "", "", "B", "1"],
         ["Spellings", "Spelling", "Choose correct spelling of :Received::", "", "Received", "Recieved", "Receved", "Ricieved", "", "", "", "", "A", "1"],
         ["Synonyms", "Meaning", "The word *Enormous* means:", "", "Small", "Huge", "Weak", "Fast", "", "", "", "", "B", "1"],
         ["Grammar", "Grammar", "He is fond ___ music.", "", "of", "to", "with", "at", "", "", "", "", "A", "1"],
         ["Vocabulary", "Sentences", "Magnificence", "", "", "", "", "", "", "", "", "", "", "1"],
         ["Composition", "Letter", "Write a letter to your mother who is worried about your health.", "", "", "", "", "", "", "", "", "", "", "8"],
         ["Composition", "Story", "A Friend in Need is a Friend Indeed.", "", "", "", "", "", "", "", "", "", "", "10"],
         ["Composition", "Dialogue", "Write a dialogue between two friends on the importance of time.", "", "", "", "", "", "", "", "", "", "", "8"],
         ["Poetry", "Paraphrase", "The waves beside them danced; @ but they Out-did the sparkling waves in glee.", "", "", "", "", "", "", "", "", "", "", "5"]
       ];
    } else if (isMathOrStats) {
       rows = getMathStatsTableSampleRows();
    } else if (isUrduPaper) {
       rows = [
         ["حمد و نعت", "MCQ", "", "قرآن مجید میں کل کتنی سورتیں ہیں؟", "", "", "", "", "112", "113", "114", "115", "C", "1"],
         ["عقائد و عبادات", "SHORT", "", "توحید سے کیا مراد ہے؟", "", "", "", "", "", "", "", "", "", "2"],
         ["سیرت طیبہ", "LONG", "", "فتح مکہ کے واقعہ پر تفصیلی نوٹ لکھیں۔", "", "", "", "", "", "", "", "", "", "5"]
       ];
    } else {
       rows = [
         ["Atomic Structure", "MCQ", "Who discovered the :electron:?", "الیکٹران کس نے دریافت کیا؟", "J.J. Thomson", "Rutherford", "Bohr", "Dalton", "جے جے ثامسن", "ردرفورڈ", "بوہر", "ڈالٹن", "A", "1"],
         ["Chemical Bonding", "SHORT", "Define *Ionic Bond*.", "آئیونک بانڈ کی تعریف کریں۔", "", "", "", "", "", "", "", "", "", "2"],
         ["Physics", "MCQ", "1 Newton is equal to:@10^5 Dynes", "1 نیوٹن برابر ہے:@10^5 ڈائنز", "1 kg m/s", "1 kg m/s^2", "1 kg m^2/s", "1 g m/s", "1 کلوگرام میٹر/سیکنڈ", "1 کلوگرام میٹر/سیکنڈ^2", "1 کلوگرام میٹر^2/سیکنڈ", "1 گرام میٹر/سیکنڈ", "B", "1"]
       ];
    }

    const csvContent = [
      TEMPLATE_HEADERS.join(","),
      ...rows.map(row => row.map(cell => `"${(cell || '').replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `APLUS_${selectedSubject}_Template.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Multi-line-safe RFC 4180 CSV parser so multi-line LaTeX tables inside CSV quotes never split mid-cell
  const parseCSVRows = (text: string): string[][] => {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let cell = '';
    let inQuotes = false;

    const cleanInput = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < cleanInput.length; i++) {
      const char = cleanInput[i];
      if (char === '"') {
        if (inQuotes && cleanInput[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        currentRow.push(cell.trim());
        cell = '';
      } else if ((char === '\n' || char === '\r') && !inQuotes) {
        if (char === '\r' && cleanInput[i + 1] === '\n') {
          i++;
        }
        currentRow.push(cell.trim());
        cell = '';
        if (currentRow.some(c => c !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else {
        cell += char;
      }
    }
    if (cell.trim() !== '' || currentRow.length > 0) {
      currentRow.push(cell.trim());
      if (currentRow.some(c => c !== '')) {
        rows.push(currentRow);
      }
    }
    return rows;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setUploadSuccess(false);
      setLatexValidationErrors([]);
      setInvalidQuestionIds(new Set());

      let allRows: string[][] = [];
      const lowerFileName = selectedFile.name.toLowerCase();
      if (lowerFileName.endsWith('.xlsx') || lowerFileName.endsWith('.xls')) {
        try {
          const arrayBuffer = await selectedFile.arrayBuffer();
          const workbook = XLSX.read(arrayBuffer, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const rawJson = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1, defval: '', raw: false });
          allRows = rawJson.map(r => (Array.isArray(r) ? r.map(c => String(c ?? '').trim()) : []));
        } catch (xlsxErr) {
          alert("Could not read Excel file. Please verify the file format (.xlsx or .csv).");
          setFile(null);
          return;
        }
      } else {
        const text = await selectedFile.text();
        allRows = parseCSVRows(text);
      }

      const questions: Question[] = [];
      const subtopicsSet = new Set<string>();
      const collectedLatexErrors: LatexValidationError[] = [];
      const badIds = new Set<string>();

      let startIndex = 0;
      let is14ColSheet = false;
      if (allRows.length > 0) {
        const firstRowJoined = allRows[0].join(' ').toLowerCase();
        if (firstRowJoined.includes('subtopic') || firstRowJoined.includes('type') || firstRowJoined.includes('question')) {
          startIndex = 1;
          if (allRows[0].length >= 11 || firstRowJoined.includes('opta(urdu)') || firstRowJoined.includes('urdu)')) {
            is14ColSheet = true;
          }
        }
        if (!is14ColSheet && allRows.some(r => Array.isArray(r) && r.length >= 11)) {
          is14ColSheet = true;
        }
      }

      // Helper to process text and replace '@' with '\n'
      const processValue = (val: string) => (val || '').replace(/@/g, '\n').trim();

      for (let i = startIndex; i < allRows.length; i++) {
          const cleanCols = allRows[i];
          if (!cleanCols || cleanCols.length < 3) continue;
          
          const rawSubtopic = cleanCols[0] ? processValue(cleanCols[0]) : '';
          let typeStr = cleanCols[1] ? cleanCols[1].trim() : 'MCQ';

          // Skip repeated header rows inside CSV/Excel
          if (rawSubtopic.toLowerCase() === 'subtopic' && typeStr.toLowerCase() === 'type') continue;

          let textEng = cleanCols[2] ? processValue(cleanCols[2]) : ''; 
          const textUrdu = cleanCols.length > 3 ? processValue(cleanCols[3]) : '';

          // Skip completely blank Excel rows (e.g. ,,,,,,,,,,,,,)
          if (!textEng && !textUrdu) continue;

          const subtopicName = rawSubtopic || 'General';
          
          const cleanedTypeStr = typeStr.replace(/\s+/g, ' ').trim();
          let normalizedType = 'MCQ';
          const upperType = cleanedTypeStr.toUpperCase();
          const lowerTypeStr = cleanedTypeStr.toLowerCase();

          const is11thEnglish = is11thEnglishClass(selectedClass, selectedSubject);
          const is12thEnglish = is12thEnglishClass(selectedClass, selectedSubject);
          const is4thTo8thEnglish = is4thTo8thEnglishClass(selectedClass, selectedSubject);

          // Exact canonical aliases only — NEVER use substring `.includes()` so brand-new custom types
          // (e.g. "Comprehension Passage", "Phrasal Verbs", "Translate passage to English", "Fill in the Blanks")
          // are preserved exactly as uploaded and registered into the system!
          const englishExactAliasMap: Record<string, string> = {
            'verb': 'Verb',
            'verbs': 'Verb',
            'form of verb': 'Verb',
            'correct form of verb': 'Verb',
            'spelling': 'Spelling',
            'spellings': 'Spelling',
            'correct spelling': 'Spelling',
            'meaning': 'Meaning',
            'meanings': 'Meaning',
            'synonym': 'Meaning',
            'synonyms': 'Meaning',
            'antonym': 'Antonym',
            'antonyms': 'Antonym',
            'opposite': 'Antonym',
            'opposites': 'Antonym',
            'preposition': 'Preposition',
            'prepositions': 'Preposition',
            'grammar': 'Grammar',
            'translate': (is11thEnglish || is4thTo8thEnglish) ? 'Translation' : 'Translate',
            'translation': is12thEnglish ? 'Translate' : 'Translation',
            'translate passage in urdu': is4thTo8thEnglish ? 'Translation' : 'Translate passage In urdu',
            'translate passage to english': is12thEnglish ? 'Translate' : (is4thTo8thEnglish ? 'Translation' : 'Translate passage to English'),
            'urdutranslation': is12thEnglish ? 'Translate' : (is4thTo8thEnglish ? 'Translation' : 'UrduTranslation'),
            'urdu translation': is12thEnglish ? 'Translate' : (is4thTo8thEnglish ? 'Translation' : 'UrduTranslation'),
            'summary': 'Summary',
            'summaries': 'Summary',
            'paraphrase': 'Paraphrase',
            'paraphrasing': 'Paraphrase',
            'idiom': 'Idioms',
            'idioms': 'Idioms',
            'letter': 'Letter',
            'letters': 'Letter',
            'application': 'Application',
            'applications': 'Application',
            'story': 'Story',
            'stories': 'Story',
            'essay': 'Essay',
            'essays': 'Essay',
            'paragraph': 'Paragraph',
            'paragraphs': 'Paragraph',
            'narration': 'Narration',
            'narrations': 'Narration',
            'dialogue': 'Dialogue',
            'dialogues': 'Dialogue',
            'passage': 'Passage',
            'passages': 'Passage',
            'sentence': 'Sentences',
            'sentences': 'Sentences',
            'alternate': 'Alternate',
            'alternative': 'Alternate',
            'alternate question': 'Alternate',
            'voice': 'Voice',
            'punctuation': 'Punctuation',
            'pair of words': 'Pair of Words',
            'pairs of words': 'Pair of Words',
            'short-poetry': 'SHORT-Poetry',
            'short poetry': 'SHORT-Poetry',
            'short-poem': 'SHORT-Poetry',
            'short poem': 'SHORT-Poetry',
            'short-poems': 'SHORT-Poetry',
            'short poems': 'SHORT-Poetry',
            'poetry short': 'SHORT-Poetry',
            'short-drama': 'SHORT-Drama',
            'short drama': 'SHORT-Drama',
            'short-play': 'SHORT-Drama',
            'short play': 'SHORT-Drama',
            'short-plays': 'SHORT-Drama',
            'short plays': 'SHORT-Drama',
            'drama short': 'SHORT-Drama',
            'short-prose': 'SHORT-prose',
            'short prose': 'SHORT-prose',
            'prose short': 'SHORT-prose',
            'prose-short': 'SHORT-prose',
            'short-novel': 'SHORT-Novel',
            'short novel': 'SHORT-Novel',
            'novel short': 'SHORT-Novel',
            'novel-short': 'SHORT-Novel',
            'critical appreciation': 'Critical Appreciation',
            'critical-appreciation': 'Critical Appreciation'
          };

          if ((is11thEnglish || is12thEnglish) && lowerTypeStr === 'mcqs') {
            normalizedType = 'MCQs';
          } else if (
            ['mcq', 'mcqs', 'm.c.q', 'm.c.qs', 'objective', 'objective type', 'multiple choice', 'multiple choice question', 'multiple choice questions', 'معروضی', 'معروضی سوالات', 'کثیر الانتخابی', 'کثیرالانتخابی'].includes(lowerTypeStr)
          ) {
            normalizedType = is12thEnglish ? 'MCQs' : 'MCQ';
          } else if (
            ['short', 'shorts', 'sq', 'sqs', 's.q', 's.q.s', 'short q', 'short qs', 'short question', 'short questions', 'short answer', 'short answers', 'مختصر', 'مختصر سوال', 'مختصر سوالات', 'مختصر جوابات'].includes(lowerTypeStr)
          ) {
            normalizedType = is4thTo8thEnglish ? 'Short' : 'SHORT';
          } else if (
            ['long', 'longs', 'lq', 'lqs', 'l.q', 'l.q.s', 'long q', 'long qs', 'long question', 'long questions', 'long answer', 'long answers', 'detailed', 'detailed question', 'detailed questions', 'تفصیلی', 'تفصیلی سوال', 'تفصیلی سوالات'].includes(lowerTypeStr)
          ) {
            normalizedType = 'LONG';
          } else if (
            ['num', 'numerical', 'numericals', 'numerical problem', 'numerical problems', 'حسابی', 'حسابی سوالات', 'عددی', 'عددی سوالات'].includes(lowerTypeStr)
          ) {
            normalizedType = 'NUMERICAL';
          } else if (isEnglish && englishExactAliasMap[lowerTypeStr]) {
            normalizedType = englishExactAliasMap[lowerTypeStr];
          } else if (upperType === 'ESSAY' || upperType === 'TRANSLATION') {
            normalizedType = isEnglish ? (englishExactAliasMap[lowerTypeStr] || cleanedTypeStr) : upperType;
          } else {
            // Preserve brand-new or subject-specific custom types cleanly with original casing
            normalizedType = cleanedTypeStr || 'MCQ';
          }
          
          if (isEnglish && (lowerTypeStr === 'paragraph' || lowerTypeStr === 'paragraphs' || lowerTypeStr.includes('paragraph'))) {
            normalizedType = 'Paragraph';
          }

          const type = normalizedType as QuestionType;
          
          if (isEnglish && type === 'Paraphrase') {
             textEng = textEng.replace(/\//g, '\n');
          }
          
          let optionsEng = [cleanCols[4], cleanCols[5], cleanCols[6], cleanCols[7]]
            .map(o => processValue(o || ''))
            .filter(o => o !== '');

          let optionsUrdu: string[] | undefined = undefined;
          let correctAnswerIndex = 8;
          let marksIndex = 9;

          const candidateUrduCols = [cleanCols[8], cleanCols[9], cleanCols[10], cleanCols[11]]
            .map(o => processValue(o || ''))
            .filter(o => o !== '');

          if (is14ColSheet || cleanCols.length >= 11 || (optionsEng.length === 0 && candidateUrduCols.length >= 2)) {
            optionsUrdu = candidateUrduCols;
            correctAnswerIndex = 12;
            marksIndex = 13;
          }

          // If only columns 4..7 were filled for an Urdu-only question (or with Urdu script options while Urdu option columns 8..11 were left blank),
          // treat them as Urdu options so Urdu/Islamiat/Arabic uploads never require English options.
          if ((!optionsUrdu || optionsUrdu.length === 0) && optionsEng.length > 0) {
            if ((!textEng && Boolean(textUrdu)) || (isUrduPaper && optionsEng.every(opt => isUrduText(opt)))) {
              optionsUrdu = optionsEng;
              optionsEng = [];
            }
          }

          // If an Urdu-only question (no English question text) had the exact same Urdu options duplicated into both Eng and Urdu columns, keep only optionsUrdu.
          if (!textEng && Boolean(textUrdu) && optionsUrdu && optionsUrdu.length > 0 && optionsEng.length > 0) {
            if (optionsEng.join('|') === optionsUrdu.join('|')) {
              optionsEng = [];
            }
          }
          const isObjective =
            isMcqSectionType(type) ||
            ['Verb', 'Spelling', 'Meaning', 'Antonym', 'Preposition', 'Grammar'].includes(type) ||
            optionsEng.length > 0 ||
            Boolean(optionsUrdu && optionsUrdu.length > 0);

          let rawCorrect = cleanCols.length > correctAnswerIndex && cleanCols[correctAnswerIndex] ? cleanCols[correctAnswerIndex].trim() : '';
          if (['a', 'b', 'c', 'd'].includes(rawCorrect.toLowerCase())) {
            rawCorrect = rawCorrect.toUpperCase();
          }
          const correctAnswer = rawCorrect;
          const marks = (cleanCols.length > marksIndex ? parseInt(cleanCols[marksIndex]) : NaN) || (isObjective ? 1 : (type === 'LONG' ? 5 : 2));
          
          if (subtopicName) subtopicsSet.add(subtopicName);
          const qObj: Question = { 
            id: generateId(), 
            chapterId: selectedChapter!.id, 
            subtopic: subtopicName, 
            type, 
            text: textEng, 
            textUrdu, 
            options: isObjective && optionsEng.length > 0 ? optionsEng : undefined, 
            optionsUrdu: isObjective && optionsUrdu && optionsUrdu.length > 0 ? optionsUrdu : undefined, 
            correctAnswer, 
            marks 
          };

          const rowErrors = validateQuestionLatex(qObj, i + 1);
          if (rowErrors.length > 0) {
            collectedLatexErrors.push(...rowErrors);
            badIds.add(qObj.id);
          }

          questions.push(qObj);
      }
      if (questions.length > 0 && subtopicsSet.size === 0) {
        subtopicsSet.add('General');
      }
      setParsedQuestions(questions);
      setParsedSubtopics(Array.from(subtopicsSet).map(name => ({ id: name, name: name })));
      setLatexValidationErrors(collectedLatexErrors);
      setInvalidQuestionIds(badIds);

      // Identify any brand-new question types for THIS subject that will be auto-saved to the database on upload
      try {
        const existingTypes = await getAdminSubjectTypes(selectedSubject, true);
        const existingLower = new Set(existingTypes.map(t => t.toLowerCase()));
        if (isEnglish) {
          ['verb', 'spelling', 'meaning', 'grammar'].forEach(st => existingLower.add(st));
        }
        if (is11thEnglishClass(selectedClass, selectedSubject)) {
          ENGLISH_11TH_ALL_CONTENT_TYPES.forEach(st => existingLower.add(st.toLowerCase()));
        }
        if (is12thEnglishClass(selectedClass, selectedSubject)) {
          ENGLISH_12TH_ALL_CONTENT_TYPES.forEach(st => existingLower.add(st.toLowerCase()));
        }
        if (is4thTo8thEnglishClass(selectedClass, selectedSubject)) {
          ENGLISH_4TH_TO_8TH_ALLOWED_TYPES.forEach(st => existingLower.add(st.toLowerCase()));
        }
        const seenNew = new Set<string>();
        const freshTypes: string[] = [];
        for (const q of questions) {
          const displayType = canonicalizeTypeForDisplay(q.type, isEnglish);
          if (!displayType) continue;
          const low = displayType.toLowerCase();
          if (!existingLower.has(low) && !seenNew.has(low)) {
            seenNew.add(low);
            freshTypes.push(displayType);
          }
        }
        setDetectedNewTypes(freshTypes);
      } catch (_) {
        setDetectedNewTypes([]);
      }
    }
  };

  const handleRemoveInvalidQuestions = async () => {
    const validQuestions = parsedQuestions.filter(q => !invalidQuestionIds.has(q.id));
    const remainingSubtopics = Array.from(new Set(validQuestions.map(q => q.subtopic || 'General'))).map(name => ({ id: name, name }));
    setParsedQuestions(validQuestions);
    setParsedSubtopics(remainingSubtopics);
    setLatexValidationErrors([]);
    setInvalidQuestionIds(new Set());
    try {
      const existingTypes = await getAdminSubjectTypes(selectedSubject, false);
      const existingLower = new Set(existingTypes.map(t => t.toLowerCase()));
      if (isEnglish) {
        ['verb', 'spelling', 'meaning', 'grammar'].forEach(st => existingLower.add(st));
      }
      const freshTypes = deduplicateTypes(
        validQuestions
          .map(q => canonicalizeTypeForDisplay(q.type, isEnglish))
          .filter(t => t && !existingLower.has(t.toLowerCase()))
      );
      setDetectedNewTypes(freshTypes);
    } catch (_) {}
  };

  const hasExplicitLatexOrTable = (q: Question): boolean => {
    const combined = [q.text, q.textUrdu, ...(q.options || []), ...(q.optionsUrdu || [])]
      .filter(Boolean)
      .join(' ');
    return /(\\begin\{|\\hline|\\multicolumn|\\frac|\\sqrt|\$)/.test(combined);
  };

  const convertMathToLatex = async (questions: Question[]) => {
    if (!process.env.API_KEY) {
      return questions;
    }

    // Never alter questions that already contain LaTeX tables (\begin{array}) or explicit LaTeX math
    const questionsNeedingConversion = questions.filter(q => !hasExplicitLatexOrTable(q));
    if (questionsNeedingConversion.length === 0) {
      return questions;
    }

    setIsConvertingMath(true);
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const batch = questionsNeedingConversion.map(q => ({
      id: q.id,
      text: q.text,
      textUrdu: q.textUrdu,
      options: q.options,
      optionsUrdu: q.optionsUrdu
    }));

    const prompt = `You are an expert Mathematics Professor and LaTeX specialist. 
    Your mission: Wrap mathematical expressions in single dollar signs '$' for inline rendering while preserving all tables and existing LaTeX.
    
    STRICT RULES:
    1. NEVER alter or strip \\begin{array}...\\end{array}, \\hline, \\multicolumn, or \\frac{a}{b}.
    2. DELIMITERS: Wrap mathematical expressions in single dollar signs '$' for inline rendering.
    3. LANGUAGES: Process both 'text' (English) and 'textUrdu' (Urdu) fields. Do NOT translate natural language.
    4. FORMATTING: If you see bold markers like *text*, **text** or <b>text</b>, YOU MUST PRESERVE THEM EXACTLY.
    5. OUTPUT: Return ONLY a valid JSON array of objects.

    Input JSON: ${JSON.stringify(batch)}`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: prompt,
        config: { 
          responseMimeType: "application/json" 
        }
      });

      const jsonStr = response.text?.trim() || '[]';
      const convertedBatch = JSON.parse(jsonStr);
      
      return questions.map((q) => {
        if (hasExplicitLatexOrTable(q)) return q;
        const converted = convertedBatch.find((c: any) => c.id === q.id);
        return {
          ...q,
          text: converted?.text || q.text,
          textUrdu: converted?.textUrdu || q.textUrdu,
          options: converted?.options || q.options,
          optionsUrdu: converted?.optionsUrdu || q.optionsUrdu
        };
      });
    } catch (e) {
      console.error("Math conversion failed.", e);
      return questions;
    } finally {
      setIsConvertingMath(false);
    }
  };

  const handleConfirmUpload = async () => {
    if (!selectedChapter || parsedQuestions.length === 0) return;
    if (latexValidationErrors.length > 0) {
      alert(`Cannot upload while ${latexValidationErrors.length} LaTeX syntax error(s) exist. Please fix the errors in your Excel file or click "Remove Invalid Questions" before uploading.`);
      return;
    }
    
    setIsUploading(true);
    try {
        let finalQuestions = parsedQuestions;
        const isMath = isMathOrStatsSubject(selectedSubject);
        
        if (isMath) {
          finalQuestions = await convertMathToLatex(parsedQuestions);
        }

        const success = await saveUploadedChapterContent(selectedChapter.id, selectedSubject, selectedClass, finalQuestions, parsedSubtopics);
        if (success) { 
          const uploadedTypes = deduplicateTypes(finalQuestions.map(q => String(q.type || '').trim()).filter(Boolean));
          const newlyRegistered = await registerQuestionTypes(selectedSubject.trim(), uploadedTypes).catch(() => [] as string[]);
          setParsedCount(finalQuestions.length); 
          setSavedNewTypes(deduplicateTypes([...detectedNewTypes, ...newlyRegistered]));
          setUploadSuccess(true); 
          await loadChapters(selectedSubject, selectedClass); 
        } else {
          alert("Could not complete upload. Please try again.");
        }
    } catch (error: any) { 
      alert(error.message || "Error uploading data."); 
    } finally { 
      setIsUploading(false); 
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col font-sans transition-colors duration-300 tex2jax_process">
      {/* Modals Logic */}
      {addSubjectModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 border border-gold-500/50 rounded-2xl p-6 w-full max-m-md shadow-2xl">
            <h3 className="text-xl font-bold text-[#0F172A] mb-4">Add New Subject</h3>
            <form onSubmit={handleSaveNewSubject}>
              <Input label="Subject Name" value={newSubjectName} onChange={(e) => setNewSubjectName(e.target.value)} placeholder="e.g. Physics" autoFocus />
              <div className="flex gap-3 mt-6">
                <Button variant="secondary" onClick={() => { setAddSubjectModal(false); setNewSubjectName(''); }} type="button">Cancel</Button>
                <Button type="submit" isLoading={isActionLoading}>Add Subject</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editSubjectModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 border border-gold-500/50 rounded-2xl p-6 w-full max-m-md shadow-2xl">
            <h3 className="text-xl font-bold text-[#0F172A] mb-4">Edit Subject</h3>
            <form onSubmit={handleUpdateSubject}>
              <div className="mb-4">
                <label className="block text-xs font-bold text-[#475569] uppercase mb-2">Original: {editingSubjectOriginalName}</label>
                <Input label="New Subject Name" value={newSubjectName} onChange={(e) => setNewSubjectName(e.target.value)} placeholder="e.g. Physics" autoFocus />
              </div>
              <div className="flex gap-3 mt-6">
                <Button variant="secondary" onClick={() => { setEditSubjectModal(false); setNewSubjectName(''); setEditingSubjectOriginalName(''); }} type="button">Cancel</Button>
                <Button type="submit" isLoading={isActionLoading}>Update Name</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {moveSubjectModal && movingSubjectName && (() => {
        const currentCategory = getSubjectCategory(movingSubjectName, selectedClass);
        const currentMeta = SUBJECT_CATEGORY_META[currentCategory];
        return (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
            onClick={() => !isActionLoading && setMoveSubjectModal(false)}
          >
            <div
              className="bg-white border-2 border-[#E6D5B8] rounded-2xl p-6 w-full max-w-md shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-[#0F172A] flex items-center gap-2">
                    <FolderInput size={19} className="text-[#B0894F] shrink-0" />
                    <span>Move Subject Category</span>
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    Only the category will change. Subject name, chapters, and questions stay untouched.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoveSubjectModal(false)}
                  disabled={isActionLoading}
                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition-colors shrink-0"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mb-4 p-3 rounded-xl bg-[#FBF9F5] border border-[#E6D5B8]">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#64748B]">
                  {selectedClass} · Subject
                </p>
                <p className="text-sm font-extrabold text-[#0F172A] mt-0.5 break-words">
                  {movingSubjectName}
                </p>
                <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider bg-white">
                  <span className={currentMeta.badgeText}>Current: {currentMeta.label}</span>
                  <span className="font-urdu text-[11px] text-[#64748B]">({currentMeta.labelUrdu})</span>
                </div>
              </div>

              <form onSubmit={handleMoveSubjectCategory}>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#475569] mb-2">
                  Select New Category
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {SUBJECT_CATEGORY_ORDER.map(cat => {
                    const meta = SUBJECT_CATEGORY_META[cat];
                    const isPicked = movingTargetCategory === cat;
                    const isCurrent = currentCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setMovingTargetCategory(cat)}
                        className={`text-left rounded-xl border-2 px-3 py-2.5 transition-all ${
                          isPicked
                            ? `${meta.headerBg} ${meta.headerBorder} ring-2 ring-[#C29B61]/40 shadow-sm`
                            : 'bg-white border-slate-200 hover:border-[#C29B61] hover:bg-[#FBF9F5]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-xs font-black uppercase tracking-wide ${isPicked ? meta.headerText : 'text-[#0F172A]'}`}>
                            {meta.label}
                          </span>
                          {isPicked && <CheckCircle size={14} className={meta.headerText} />}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="font-urdu text-xs text-[#64748B]">{meta.labelUrdu}</span>
                          {isCurrent && (
                            <span className="text-[9px] font-black uppercase text-[#64748B]">Current</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-3 mt-6">
                  <Button
                    variant="secondary"
                    onClick={() => setMoveSubjectModal(false)}
                    type="button"
                    disabled={isActionLoading}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    isLoading={isActionLoading}
                    disabled={movingTargetCategory === currentCategory}
                  >
                    Move Subject
                  </Button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Chapter Modals */}
      {addChapterModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 border border-gold-500/50 rounded-2xl p-6 w-full max-m-md shadow-2xl">
            <h3 className="text-xl font-bold text-[#0F172A] mb-4">Add New Chapter</h3>
            <form onSubmit={handleSaveNewChapter}>
              <Input label="Chapter Name" value={newChapterName} onChange={(e) => setNewChapterName(e.target.value)} placeholder="e.g. Chapter 1: Introduction" autoFocus />
              <div className="flex gap-3 mt-6">
                <Button variant="secondary" onClick={() => { setAddChapterModal(false); setNewChapterName(''); }} type="button">Cancel</Button>
                <Button type="submit" isLoading={isActionLoading}>Add Chapter</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editChapterModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 border border-gold-500/50 rounded-2xl p-6 w-full max-m-md shadow-2xl">
            <h3 className="text-xl font-bold text-[#0F172A] mb-4">Edit Chapter Name</h3>
            <form onSubmit={handleUpdateChapter}>
              <Input label="New Chapter Name" value={newChapterName} onChange={(e) => setNewChapterName(e.target.value)} placeholder="e.g. Chapter 1: Updated Title" autoFocus />
              <div className="flex gap-3 mt-6">
                <Button variant="secondary" onClick={() => { setEditChapterModal(false); setEditingChapter(null); setNewChapterName(''); }} type="button">Cancel</Button>
                <Button type="submit" isLoading={isActionLoading}>Update Name</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <header className="bg-gray-800 border-b border-gray-700 sticky top-0 z-10 h-20 flex items-center px-6 shadow-lg">
        <button onClick={handleBack} className="text-gray-400 hover:text-gold-500 flex items-center transition-colors">
          <ArrowLeft size={20} className="mr-1" /><span className="font-medium hidden sm:inline">Back</span>
        </button>
        <div className="flex-grow flex flex-col items-center">
          <span className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold mb-1">Step {step} of 4</span>
          <div className="w-48 h-1.5 bg-gray-700 rounded-full overflow-hidden">
            <div className="h-full bg-gold-500 transition-all duration-300" style={{width: `${(step/4)*100}%`}}></div>
          </div>
        </div>
      </header>

      <main className="flex-grow max-w-6xl mx-auto w-full px-4 py-8">
          {step === 1 && (
            <div className="animate-fadeIn grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-6">
              {CLASSES.map((cls, idx) => {
                const color = CARD_COLORS[idx % CARD_COLORS.length];
                return (
                <div key={cls} onClick={() => { setSelectedClass(cls); loadSubjects(cls); setStep(2); }} className={`group relative cursor-pointer rounded-2xl border-2 bg-surface-800/80 backdrop-blur-sm p-6 flex flex-col items-center justify-center gap-4 transition-all duration-300 overflow-hidden w-full aspect-square md:aspect-[4/3] ${color.border} ${color.hoverBorder} hover:bg-surface-800 hover:-translate-y-1 ${color.shadow}`}>
                  <div className={`absolute inset-0 bg-gradient-to-br ${color.from} ${color.to} opacity-0 group-hover:opacity-100 transition-opacity duration-500`} />
                  <div className={`relative z-10 text-theme-text-muted ${color.groupHoverIcon} transition-colors duration-300 transform group-hover:scale-110`}>
                      <GraduationCap size={40} />
                  </div>
                  <h3 className="relative z-10 font-black text-theme-text-main text-lg tracking-tight group-hover:tracking-wide transition-all duration-300 text-center leading-tight">{cls}</h3>
                </div>
              )})}
            </div>
          )}

          {step === 2 && (
            <div className="animate-fadeIn space-y-6">
              {moveToast && (
                <div className="rounded-xl px-4 py-3 border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 animate-fadeIn">
                  <div className="flex items-center gap-2">
                    <CheckCircle size={17} className="shrink-0" />
                    <span>{moveToast}</span>
                  </div>
                  <button type="button" onClick={() => setMoveToast(null)} className="opacity-70 hover:opacity-100">
                    <X size={16} />
                  </button>
                </div>
              )}
              <div className="flex justify-between items-center">
                 <h2 className="text-2xl font-extrabold text-[#0F172A] uppercase tracking-widest"><span className="text-[#B0894F]">{selectedClass}</span> Subjects</h2>
                 {isAdmin && (
                   <Button onClick={() => setAddSubjectModal(true)} className="!w-auto text-xs py-2 px-4">
                     <Plus size={16} className="mr-2" /> Add Subject
                   </Button>
                 )}
              </div>
              <div className="space-y-6">
                {isActionLoading && availableSubjects.length === 0 ? (
                  <div className="py-12 text-center text-[#475569] flex flex-col items-center">
                     <RefreshCw className="animate-spin mb-2" />
                     <span>Loading Subjects...</span>
                  </div>
                ) : (
                  <CategorizedSubjectPicker
                    subjects={availableSubjects}
                    classLevel={selectedClass}
                    selectedSubject={selectedSubject}
                    onSelectSubject={(subj) => { setSelectedSubject(subj); loadChapters(subj, selectedClass); setStep(3); }}
                    cardClassName={(subj) => isEnglishSubject(subj) ? 'ring-2 ring-emerald-500/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]' : ''}
                    renderBadge={(subj) =>
                      isEnglishSubject(subj) ? (
                        <div className="absolute top-1.5 left-1.5 bg-emerald-600 text-white px-1.5 py-0.5 rounded font-black text-[7px] uppercase tracking-tighter shadow z-20">
                          Smart Parse
                        </div>
                      ) : null
                    }
                    renderTopRight={(subj) =>
                      isAdmin ? (
                        <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                          <button
                            type="button"
                            title="Move to another category"
                            onClick={(e) => { e.stopPropagation(); openMoveSubjectModal(subj); }}
                            className="p-1 bg-amber-50 text-amber-700 border border-amber-200 rounded hover:bg-[#C29B61] hover:text-white hover:border-[#C29B61] transition-colors"
                          >
                            <FolderInput size={12} />
                          </button>
                          <button
                            type="button"
                            title="Edit subject name"
                            onClick={(e) => { e.stopPropagation(); setEditingSubjectOriginalName(subj); setNewSubjectName(subj); setEditSubjectModal(true); }}
                            className="p-1 bg-blue-50 text-blue-700 border border-blue-200 rounded hover:bg-blue-600 hover:text-white transition-colors"
                          >
                            <Edit size={12} />
                          </button>
                          <button
                            type="button"
                            title="Delete subject"
                            onClick={(e) => { e.stopPropagation(); handleDeleteSubject(subj); }}
                            className="p-1 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-600 hover:text-white transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ) : null
                    }
                  />
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="animate-fadeIn space-y-6">
              <div className="flex justify-between items-center">
                 <h2 className="text-2xl font-extrabold text-[#0F172A] uppercase tracking-widest"><span className="text-[#B0894F]">{selectedSubject}</span> Chapters</h2>
                 {isAdmin && (
                   <Button onClick={() => setAddChapterModal(true)} className="!w-auto text-xs py-2 px-4">
                     <Plus size={16} className="mr-2" /> Add Chapter
                   </Button>
                 )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {isActionLoading && availableChapters.length === 0 ? (
                  <div className="col-span-full py-12 text-center text-[#475569] flex flex-col items-center">
                     <RefreshCw className="animate-spin mb-2" />
                     <span>Loading Chapters...</span>
                  </div>
                ) : (
                  <>
                    {availableChapters.map(chapter => (
                      <div 
                        key={chapter.id} 
                        onClick={() => { setSelectedChapter(chapter); setStep(4); }} 
                        className={`p-5 rounded-xl border-2 flex items-center justify-between cursor-pointer transition-all relative group shadow-sm ${chapter.subtopics.length > 0 ? 'bg-[#FBF6EE] text-[#0F172A] border-[#C29B61]' : 'bg-white border-gray-700 hover:border-[#C29B61]'}`}
                      >
                          <div>
                            <h3 className={`font-extrabold text-lg text-[#0F172A] ${isUrduPaper ? 'font-urdu' : ''}`}>{chapter.name}</h3>
                            <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded inline-block mt-1 ${chapter.subtopics.length > 0 ? 'bg-[#C29B61] text-white' : 'text-[#475569] bg-slate-100 border border-slate-200'}`}>
                              {chapter.subtopics.length > 0 ? 'Content Uploaded' : 'Empty'}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            {isAdmin && (
                              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button onClick={(e) => { e.stopPropagation(); setEditingChapter(chapter); setNewChapterName(chapter.name); setEditChapterModal(true); }} className="p-2 rounded transition-all bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white"><Edit size={16} /></button>
                                <button onClick={(e) => { e.stopPropagation(); handleDeleteChapterAction(chapter.id, chapter.name); }} className="p-2 rounded transition-all bg-red-50 text-red-600 border border-red-200 hover:bg-red-600 hover:text-white"><Trash2 size={16} /></button>
                              </div>
                            )}
                            <div className={chapter.subtopics.length > 0 ? 'text-[#B0894F]' : 'text-[#64748B]'}>
                              {chapter.subtopics.length > 0 ? <CheckCircle size={28} /> : <ChevronRight size={28} />}
                            </div>
                          </div>
                      </div>
                    ))}
                    {availableChapters.length === 0 && (
                      <div className="col-span-full py-10 px-6 text-center border-2 border-dashed border-gray-700 rounded-2xl bg-white flex flex-col items-center">
                        <BookText size={40} className="text-[#64748B] mb-3" />
                        <p className="text-[#0F172A] font-bold mb-1">No chapters added yet for {selectedSubject}.</p>
                        <p className="text-[#475569] text-xs mb-4">Add your first chapter to upload questions or papers.</p>
                        {isAdmin && (
                          <Button onClick={() => setAddChapterModal(true)} className="!w-auto text-xs py-2 px-5">
                            <Plus size={16} className="mr-1.5" /> Add First Chapter
                          </Button>
                        )}
                      </div>
                    )}
                    {isAdmin && availableChapters.length > 0 && (
                      <div 
                        onClick={() => setAddChapterModal(true)}
                        className="group relative cursor-pointer rounded-xl border-2 border-dashed border-gray-700 bg-white/70 hover:bg-white p-5 flex items-center justify-center gap-3 text-center transition-all duration-300 hover:border-[#C29B61] hover:-translate-y-0.5 min-h-[80px]"
                      >
                        <Plus size={24} className="text-[#64748B] group-hover:text-[#B0894F] transition-transform group-hover:scale-110" />
                        <span className="text-sm font-bold text-[#0F172A] group-hover:text-[#B0894F] uppercase tracking-wider">+ Add New Chapter</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="animate-fadeIn max-w-5xl mx-auto space-y-6">
                <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 md:p-8 shadow-2xl">
                    <div className="text-center mb-6">
                      <div className="bg-gold-500/10 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 border border-gold-500/30">
                        <UploadCloud className="text-gold-500" size={24} />
                      </div>
                      <h2 className="text-xl font-extrabold text-[#0F172A] uppercase tracking-widest">Verify & Upload</h2>
                      <p className="text-[#B0894F] font-bold text-xs mt-1">{selectedSubject} / {selectedChapter?.name}</p>
                    </div>

                    {uploadSuccess ? (
                      <div className="bg-emerald-50 border border-emerald-400 rounded-xl p-10 text-center animate-scaleIn">
                        <CheckCircle className="text-emerald-600 mx-auto mb-4" size={56} />
                        <h3 className="text-2xl font-bold text-emerald-700">Upload Successful!</h3>
                        <p className="text-[#0F172A] mt-2 font-bold">{parsedCount} Questions saved to database.</p>
                        {savedNewTypes.length > 0 && (
                          <div className="mt-4 inline-flex flex-col items-center gap-1.5 bg-white border border-emerald-200 rounded-xl px-4 py-3 shadow-sm">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                              New Question Type{savedNewTypes.length === 1 ? '' : 's'} Auto-Saved to Database
                            </span>
                            <div className="flex flex-wrap justify-center gap-1.5">
                              {savedNewTypes.map(t => (
                                <span key={t} className="text-xs font-bold px-2.5 py-0.5 rounded bg-[#FBF6EE] text-[#94703C] border border-[#E6D5B8]">
                                  {t}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="mt-8 flex gap-4 justify-center">
                          <Button onClick={resetUploadState} className="!w-auto px-8">Upload More</Button>
                          <Button onClick={() => setStep(3)} variant="secondary" className="!w-auto px-8">Back to Chapters</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {!file ? (
                          <div className="space-y-6">
                            <div className="flex flex-col items-center gap-4">
                              <div className="flex flex-wrap items-center justify-center gap-3">
                                <button 
                                  onClick={handleDownloadTemplate}
                                  className="flex items-center gap-2 text-emerald-500 hover:text-emerald-400 text-xs sm:text-sm font-bold uppercase tracking-widest border border-emerald-500/30 px-5 py-3 rounded-xl bg-emerald-500/5 hover:bg-emerald-500/10 transition-all shadow-lg group"
                                >
                                  <FileDown size={18} className="group-hover:translate-y-0.5 transition-transform" />
                                  Download {isEnglish ? 'English Specialized' : isMathOrStats ? 'Math/Stats Table' : 'Standard'} CSV Template
                                </button>
                                <button 
                                  onClick={() => handleDownloadSampleExcel('xlsx')}
                                  className="flex items-center gap-2 text-gold-500 hover:text-gold-400 text-xs sm:text-sm font-bold uppercase tracking-widest border border-gold-500/40 px-5 py-3 rounded-xl bg-gold-500/10 hover:bg-gold-500/20 transition-all shadow-lg group"
                                >
                                  <FileSpreadsheet size={18} className="group-hover:translate-y-0.5 transition-transform" />
                                  Download Sample Excel (.xlsx) – LaTeX Tables
                                </button>
                              </div>
                              {isEnglish && <p className="text-[10px] text-emerald-500/70 uppercase font-black tracking-widest bg-emerald-500/5 px-4 py-1 rounded-full border border-emerald-500/10 flex items-center gap-2"><BookText size={12}/> English board-specific types supported</p>}
                              <p className="text-[10px] text-gold-500 uppercase font-bold tracking-widest text-center px-4">
                                Use <b>*asterisks*</b> for bold, <b>:colons:</b> for underlined words, <b>@</b> for line breaks, and <b>\begin&#123;array&#125;...&#92;end&#123;array&#125;</b> for tables.
                              </p>

                              {/* Quick LaTeX Table Reference for Math & Statistics */}
                              <div className="w-full max-w-3xl bg-gray-900/80 border border-gray-700 rounded-xl p-4 text-left space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-black uppercase tracking-wider text-gold-500 flex items-center gap-1.5">
                                    <Info size={14} /> LaTeX Table & Equation Format (14-Column Excel Compatible)
                                  </span>
                                  <span className="text-[10px] text-gray-400 font-mono">Supports \begin&#123;array&#125;, \hline, &amp;, \\, \multicolumn</span>
                                </div>
                                <pre className="text-[11px] text-emerald-300 bg-black/40 p-2.5 rounded-lg overflow-x-auto font-mono leading-relaxed select-all">
{`Find the mean $\\bar{X} = \\frac{\\sum fx}{\\sum f}$ from the table: @ $$\\begin{array}{|c|c|c|c|} \\hline \\multicolumn{4}{|c|}{\\textbf{Frequency Table}} \\\\ \\hline x & 10 & 20 & 30 \\\\ \\hline f & 4 & 6 & 10 \\\\ \\hline \\end{array}$$`}
                                </pre>
                              </div>
                            </div>
                            
                            <div className="border-2 border-dashed border-gray-600 rounded-2xl p-12 text-center hover:border-gold-500 bg-gray-900/50 cursor-pointer transition-all group relative">
                              <label className="cursor-pointer flex flex-col items-center">
                                <FileSpreadsheet className="text-gray-600 group-hover:text-gold-500 mb-4 transition-colors" size={64} />
                                <span className="text-gold-500 font-extrabold text-xl uppercase tracking-tighter">Select Excel (.xlsx) or CSV File</span>
                                <span className="text-xs text-gray-400 mt-1">14-Column APlus Question Bank Format (.xlsx, .xls, .csv)</span>
                                <input type="file" className="sr-only" accept=".csv,.xlsx,.xls" onChange={handleFileChange} />
                              </label>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-6 animate-fadeIn">
                             <div className="flex items-center justify-between bg-gray-900/80 p-4 rounded-xl border border-gray-700">
                               <div className="flex items-center gap-3">
                                 <div className="bg-[#C29B61] p-2 rounded-lg text-white"><FileSpreadsheet size={20} /></div>
                                 <div className="text-left">
                                   <p className="text-[#0F172A] font-bold text-sm truncate max-w-[260px]">{file.name}</p>
                                   <p className="text-[10px] text-[#475569]">Total Found: <span className="text-[#B0894F] font-bold">{parsedQuestions.length} Questions</span></p>
                                 </div>
                               </div>
                               <button onClick={resetUploadState} className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"><X size={20} /></button>
                             </div>

                             {detectedNewTypes.length > 0 && (
                               <div className="bg-[#FBF6EE] border border-[#C29B61]/60 rounded-xl p-3.5 flex flex-wrap items-center gap-2 text-xs text-[#0F172A]">
                                 <Info size={16} className="text-[#B0894F] shrink-0" />
                                 <span className="font-bold text-[#94703C]">
                                   New Type{detectedNewTypes.length === 1 ? '' : 's'} Detected (will auto-save to DB):
                                 </span>
                                 <div className="flex flex-wrap gap-1.5">
                                   {detectedNewTypes.map(t => (
                                     <span key={t} className="px-2 py-0.5 rounded bg-white border border-[#E6D5B8] font-bold text-[#0F172A]">
                                       {t}
                                     </span>
                                   ))}
                                 </div>
                               </div>
                             )}

                             {/* LaTeX Validation Error Panel */}
                             {latexValidationErrors.length > 0 && (
                               <div className="bg-red-50 border-2 border-red-500 rounded-xl p-4 space-y-3 animate-fadeIn">
                                 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-red-200 pb-3">
                                   <div className="flex items-center gap-2.5 text-red-700">
                                     <AlertTriangle size={22} className="shrink-0 text-red-600" />
                                     <div>
                                       <h4 className="text-sm font-black uppercase tracking-wider text-red-800">
                                         LaTeX Validation Failed ({latexValidationErrors.length} {latexValidationErrors.length === 1 ? 'Error' : 'Errors'} Found)
                                       </h4>
                                       <p className="text-xs text-red-700">
                                         Malformed LaTeX was detected in your file. Please fix the rows below in Excel and re-upload, or remove the invalid questions.
                                       </p>
                                     </div>
                                   </div>
                                   {parsedQuestions.length > invalidQuestionIds.size && (
                                     <button
                                       type="button"
                                       onClick={handleRemoveInvalidQuestions}
                                       className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-black text-[10px] uppercase tracking-wider rounded-lg transition-colors shrink-0"
                                     >
                                       Remove {invalidQuestionIds.size} Invalid {invalidQuestionIds.size === 1 ? 'Question' : 'Questions'}
                                     </button>
                                   )}
                                 </div>
                                 <div className="max-h-44 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                                   {latexValidationErrors.map((err, eIdx) => (
                                     <div key={eIdx} className="bg-white border border-red-200 rounded-lg p-2.5 text-xs">
                                       <div className="flex items-center gap-2 font-bold text-red-700">
                                         <span className="bg-red-100 border border-red-300 px-1.5 py-0.5 rounded text-[10px] text-red-800">
                                           Row {err.row ?? '?'}
                                         </span>
                                         <span className="text-[#94703C]">{err.field}</span>
                                         <span>— {err.message}</span>
                                       </div>
                                       {err.snippet && (
                                         <pre className="mt-1 text-[10px] text-[#475569] font-mono truncate">{err.snippet}</pre>
                                       )}
                                     </div>
                                   ))}
                                 </div>
                               </div>
                             )}

                             <div className="bg-gray-900 rounded-xl border border-gray-700 overflow-hidden flex flex-col shadow-inner">
                                <div className="bg-gray-800 px-4 py-2 border-b border-gray-700 flex items-center gap-2">
                                  <Database size={16} className="text-[#C29B61]" />
                                  <span className="text-[10px] font-black uppercase text-[#0F172A] tracking-widest">Question Bank Preview</span>
                                </div>
                                <div className="max-h-[400px] overflow-y-auto custom-scrollbar divide-y divide-gray-700 p-2 bg-white">
                                   {parsedQuestions.map((q, idx) => {
                                     const isSpecialType = isEnglish && ENGLISH_SUBTYPES.some(s => s.toLowerCase() === q.type.toLowerCase());
                                     const hasError = invalidQuestionIds.has(q.id);
                                     return (
                                       <div key={idx} className={`p-4 transition-colors flex flex-col gap-2 tex2jax_process ${hasError ? 'bg-red-50 border border-red-300 rounded-lg my-1' : 'hover:bg-[#FBF9F5]'}`}>
                                          <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-bold bg-[#FBF6EE] text-[#94703C] px-1.5 py-0.5 rounded border border-[#E6D5B8]">Q.{idx+1}</span>
                                            <span className={`text-[9px] font-black px-2 py-0.5 rounded border uppercase tracking-tighter ${isSpecialType ? getSubtypeColor(q.type) : getTypeColor(q.type)}`}>
                                              {q.type}
                                            </span>
                                            {hasError && (
                                              <span className="text-[9px] font-black px-2 py-0.5 rounded bg-red-600 text-white uppercase">
                                                Malformed LaTeX
                                              </span>
                                            )}
                                            <span className={`text-[9px] text-[#475569] font-semibold ml-auto italic ${isUrduPaper ? getRtlFontClass(q.subtopic, selectedSubject) : ''}`}>{renderFormattedTextPreview(q.subtopic || '', selectedSubject)}</span>
                                          </div>
                                          <div className={`grid grid-cols-1 ${q.text && q.textUrdu ? 'md:grid-cols-2' : ''} gap-4`}>
                                            {q.text && <div className="text-[12px] text-[#0F172A] font-medium leading-relaxed overflow-x-auto">{renderFormattedTextPreview(q.text, selectedSubject)}</div>}
                                            {q.textUrdu && <div className={`text-[13px] text-right text-[#0F172A] leading-relaxed ${getRtlFontClass(q.textUrdu, selectedSubject)} overflow-x-auto`} dir="rtl" lang={getRtlLang(q.textUrdu, selectedSubject)}>{renderFormattedTextPreview(q.textUrdu, selectedSubject)}</div>}
                                          </div>
                                          
                                          {((q.options && q.options.length > 0) || (q.optionsUrdu && q.optionsUrdu.length > 0)) && (
                                            <div className={`mt-2 grid ${q.options && q.options.length > 0 && q.optionsUrdu && q.optionsUrdu.length > 0 ? 'grid-cols-2' : 'grid-cols-1'} gap-x-4 gap-y-2 border-t border-gray-700 pt-3`}>
                                              {q.options && q.options.length > 0 && (
                                                <div className="space-y-1.5">
                                                  {q.options.map((opt, oIdx) => (
                                                    <div key={oIdx} className={`text-[12px] text-[#0F172A] flex items-center gap-1.5 px-1.5 py-0.5 rounded ${q.correctAnswer === String.fromCharCode(65 + oIdx) ? 'bg-[#FBF6EE] text-[#94703C] font-bold' : ''}`}>
                                                      <span className={`w-4 h-4 rounded-full flex items-center justify-center border text-[10px] ${q.correctAnswer === String.fromCharCode(65+oIdx) ? 'bg-[#C29B61] border-[#C29B61] text-white font-black' : 'border-slate-300 text-[#475569]'}`}>{String.fromCharCode(65+oIdx)}</span>
                                                      <div className="truncate">{renderFormattedTextPreview(opt, selectedSubject)}</div>
                                                    </div>
                                                  ))}
                                                </div>
                                              )}
                                              {q.optionsUrdu && q.optionsUrdu.length > 0 && (
                                                <div className="space-y-1" dir="rtl">
                                                  {q.optionsUrdu.map((opt, oIdx) => (
                                                    <div key={oIdx} className={`text-[13px] text-[#0F172A] ${getRtlFontClass(opt, selectedSubject)} flex items-center gap-1.5 px-1.5 py-0.5 rounded ${q.correctAnswer === String.fromCharCode(65 + oIdx) ? 'bg-[#FBF6EE] text-[#94703C] font-bold' : ''}`} lang={getRtlLang(opt, selectedSubject)}>
                                                      <span className={`w-4 h-4 rounded-full flex items-center justify-center border text-[10px] ${q.correctAnswer === String.fromCharCode(65+oIdx) ? 'bg-[#C29B61] border-[#C29B61] text-white font-black' : 'border-slate-300 text-[#475569]'}`}>{String.fromCharCode(65+oIdx)}</span>
                                                      <div>{renderFormattedTextPreview(opt, selectedSubject)}</div>
                                                    </div>
                                                  ))}
                                                </div>
                                              )}
                                            </div>
                                          )}
                                       </div>
                                     );
                                   })}
                                </div>
                             </div>

                             <div className="flex flex-col sm:flex-row gap-4 pt-4 border-t border-gray-700">
                               <Button onClick={handleConfirmUpload} isLoading={isUploading || isConvertingMath} disabled={parsedQuestions.length === 0 || latexValidationErrors.length > 0} className="flex-grow py-4 text-lg shadow-xl">
                                 {isConvertingMath ? "Optimizing Math Notation..." : latexValidationErrors.length > 0 ? `Fix ${latexValidationErrors.length} LaTeX Error(s) to Upload` : `Confirm & Save ${parsedQuestions.length} Questions`}
                                </Button>
                                <Button variant="secondary" onClick={resetUploadState} className="!w-auto px-8">Cancel</Button>
                             </div>
                          </div>
                        )}
                      </div>
                    )}
                </div>
            </div>
          )}
      </main>
    </div>
  );
};

const getTypeColor = (type: string) => {
  switch(type.toUpperCase()) {
      case 'MCQ': return 'bg-blue-900/50 text-blue-300 border-blue-500/30 [.light-theme_&]:bg-blue-100 [.light-theme_&]:text-blue-700 [.light-theme_&]:border-blue-200';
      case 'SHORT': return 'bg-green-900/50 text-green-300 border-green-500/30 [.light-theme_&]:bg-green-100 [.light-theme_&]:text-green-700 [.light-theme_&]:border-green-200';
      case 'LONG': return 'bg-purple-900/50 text-purple-300 border-purple-500/30 [.light-theme_&]:bg-purple-100 [.light-theme_&]:text-purple-700 [.light-theme_&]:border-purple-200';
      case 'NUMERICAL': return 'bg-orange-900/50 text-orange-300 border-orange-500/30 [.light-theme_&]:bg-orange-100 [.light-theme_&]:text-orange-700 [.light-theme_&]:border-orange-200';
      case 'ESSAY': return 'bg-rose-900/50 text-rose-300 border-rose-500/30 [.light-theme_&]:bg-rose-100 [.light-theme_&]:text-rose-700 [.light-theme_&]:border-rose-200';
      case 'TRANSLATION': return 'bg-indigo-900/50 text-indigo-300 border-indigo-500/30 [.light-theme_&]:bg-indigo-100 [.light-theme_&]:text-indigo-700 [.light-theme_&]:border-indigo-200';
      default: return 'bg-gray-800 text-gray-400 border-gray-600 [.light-theme_&]:bg-gray-100 [.light-theme_&]:text-gray-700 [.light-theme_&]:border-gray-200';
  }
};