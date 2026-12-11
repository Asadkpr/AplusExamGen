import React, { useState, useEffect } from 'react';
import { User, Chapter, Question, QuestionType, Subtopic } from '../types';
import { CLASSES, CARD_COLORS } from '../constants';
import { getSubjects } from '../services/subjectService';
import { getChapters, getChapterCountsByClass, getVisibilitySettings, toggleVisibility, VisibilityState, deleteChapterPermanently } from '../services/chapterService';
import { getQuestionsForChapters, updateChapterQuestion, deleteChapterQuestion, getAllClassUploadedContent, deleteSubtopicPermanently } from '../services/questionService';
import { getAllKnownQuestionTypes, registerQuestionTypes, deduplicateTypes, DEFAULT_PREDEFINED_TYPES } from '../services/questionTypeService';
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
import { Button } from './Button';
import { Input } from './Input'; 
import { 
  ArrowLeft, Search, Filter, Edit, Trash2, Save, X, 
  CheckCircle, AlertTriangle, Database, BookOpen, Layers,
  ChevronRight, RefreshCw, CheckSquare, Square, Check, Eye, EyeOff, LayoutList, Info
} from 'lucide-react';

interface ManageContentProps {
  user: User;
  onBack: () => void;
}

type Tab = 'QUESTIONS' | 'VISIBILITY';

const isUrduStyleSubject = (subject: string) => {
  const s = (subject || '').toLowerCase();
  return s.includes('urdu') || s.includes('islam') || s.includes('pak study') || s.includes('pak studies') || s.includes('arab') || s.includes('per') || s.includes('ethic') || s.includes('quran') || /[\u0600-\u06FF]/.test(subject || '');
};

import { renderFormattedTextWithLatex, validateQuestionLatex } from '../services/latexTableRenderer';

// Internal utility to render formatted text, equations, and LaTeX tables in management UI
const renderFormattedText = (text: string) => {
  if (!text) return null;
  const isUrdu = /[\u0600-\u06FF]/.test(text);
  return (
    <span className={`${isUrdu ? 'font-urdu text-right block text-lg' : ''} whitespace-pre-wrap`} dir={isUrdu ? 'rtl' : 'ltr'}>
      {renderFormattedTextWithLatex(text, { variant: 'preview', isUrduContext: isUrdu })}
    </span>
  );
};

export const ManageContent: React.FC<ManageContentProps> = ({ user, onBack }) => {
  const [step, setStep] = useState(1);
  const [activeTab, setActiveTab] = useState<Tab>('QUESTIONS');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([]);
  const [subjectCounts, setSubjectCounts] = useState<Record<string, number>>({});
  
  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [filteredQuestions, setFilteredQuestions] = useState<Question[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [visibility, setVisibility] = useState<VisibilityState>({ hiddenChapterIds: [], hiddenSubtopicNames: [] });
  const [visibleCount, setVisibleCount] = useState(20);
  
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [editForm, setEditForm] = useState<Partial<Question>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [availableTypes, setAvailableTypes] = useState<string[]>(DEFAULT_PREDEFINED_TYPES);
  const [isCustomEditType, setIsCustomEditType] = useState(false);

  const isAdmin = user.email === 'admin' || user.email === 'admin@aplusexamgen.com' || user.id === 'local-admin';
  const isUrduPaper = isUrduStyleSubject(selectedSubject);

  const hasOptionsBlock = (type?: string, options?: string[], optionsUrdu?: string[]) => {
    const upper = (type || '').toUpperCase().trim();
    if (isMcqSectionType(upper) || ['VERB', 'SPELLING', 'MEANING', 'GRAMMAR'].includes(upper)) return true;
    if (Array.isArray(options) && options.some(o => Boolean(o && o.trim()))) return true;
    if (Array.isArray(optionsUrdu) && optionsUrdu.some(o => Boolean(o && o.trim()))) return true;
    return false;
  };

  // Trigger MathJax rendering when questions or tabs change
  useEffect(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise();
    }
  }, [filteredQuestions, activeTab, editingQuestion]);

  useEffect(() => {
    if (selectedClass) {
      loadSubjectsAndCounts();
    }
  }, [selectedClass]);

  const loadSubjectsAndCounts = async () => {
    setIsLoading(true);
    try {
      const [allSubjectsMap, classChapterCounts] = await Promise.all([
        getSubjects(true),
        getChapterCountsByClass(selectedClass)
      ]);
      const subjects = allSubjectsMap[selectedClass] || [];
      setAvailableSubjects(subjects);
      
      const counts: Record<string, number> = {};
      subjects.forEach(subj => {
        const exact = classChapterCounts[subj];
        if (exact !== undefined) {
          counts[subj] = exact;
        } else {
          const matchKey = Object.keys(classChapterCounts).find(k => k.toLowerCase() === subj.toLowerCase());
          counts[subj] = matchKey ? classChapterCounts[matchKey] : 0;
        }
      });
      
      setSubjectCounts(counts);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubjectSelect = (subj: string) => {
    setSelectedSubject(subj);
    loadAllQuestions(subj);
    loadChaptersAndVisibility(subj);
    setStep(3);
  };

  const loadChaptersAndVisibility = async (subject: string) => {
    const chs = await getChapters(subject, selectedClass, false, true);
    const vis = await getVisibilitySettings();
    setChapters(chs);
    setVisibility(vis);
  };

  const loadAllQuestions = async (subject: string) => {
    setIsLoading(true);
    setSearchTerm('');
    setSelectedQuestionIds([]);
    try {
        const chaptersList = await getChapters(subject, selectedClass, false, true);
        const chapterIds = chaptersList.map(c => c.id);
        const questions = await getQuestionsForChapters(subject, chaptersList, chapterIds, true, selectedClass);
        setAllQuestions(questions);
        setFilteredQuestions(questions);
        setVisibleCount(20);

        // Load DB-stored types + any types present in loaded chapters/questions, and quietly backfill DB
        const loadedTypes = deduplicateTypes([
          ...questions.map(q => q.type).filter(Boolean),
          ...chaptersList.flatMap(ch => ch.availableQuestionTypes || [])
        ]);
        try {
          if (is11thEnglishClass(selectedClass, subject)) {
            setAvailableTypes(deduplicateTypes([...ENGLISH_11TH_ALL_CONTENT_TYPES, ...loadedTypes]));
          } else if (is12thEnglishClass(selectedClass, subject)) {
            setAvailableTypes(deduplicateTypes([...ENGLISH_12TH_ALL_CONTENT_TYPES, ...loadedTypes]));
          } else if (is4thTo8thEnglishClass(selectedClass, subject)) {
            setAvailableTypes(deduplicateTypes([...ENGLISH_4TH_TO_8TH_ALLOWED_TYPES, ...loadedTypes]));
          } else {
            const allTypes = await getAllKnownQuestionTypes(subject, false, loadedTypes);
            setAvailableTypes(allTypes);
          }
          if (loadedTypes.length > 0) {
            registerQuestionTypes(subject, loadedTypes).catch(() => {});
          }
        } catch (_) {}
    } catch (e) {
        alert("Failed to load questions.");
    } finally {
        setIsLoading(false);
    }
  };

  useEffect(() => {
    if (searchTerm.trim() === '') {
        setFilteredQuestions(allQuestions);
    } else {
        const term = searchTerm.toLowerCase();
        setFilteredQuestions(allQuestions.filter(q => 
            q.text.toLowerCase().includes(term) || 
            (q.subtopic && q.subtopic.toLowerCase().includes(term)) ||
            (q.textUrdu && q.textUrdu.includes(term))
        ));
    }
    setSelectedQuestionIds([]);
    setVisibleCount(20);
  }, [searchTerm, allQuestions]);

  const toggleSelectAll = () => {
    if (selectedQuestionIds.length === filteredQuestions.length) {
      setSelectedQuestionIds([]);
    } else {
      setSelectedQuestionIds(filteredQuestions.map(q => q.id));
    }
  };

  const toggleSelectQuestion = (id: string) => {
    setSelectedQuestionIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleEditClick = (q: Question) => {
    setEditingQuestion(q);
    setEditForm({ ...q });
    setIsCustomEditType(false);
    if (q.type) {
      setAvailableTypes(prev => deduplicateTypes([...prev, q.type]));
    }
  };

  const handleDeleteClick = async (q: Question) => {
    if (!window.confirm("Delete this question permanently?")) return;
    setIsLoading(true);
    const success = await deleteChapterQuestion(q.chapterId, q.id);
    setIsLoading(false);
    if (success) {
        setAllQuestions(prev => prev.filter(item => item.id !== q.id));
        setSelectedQuestionIds(prev => prev.filter(item => item !== q.id));
    } else {
        alert("Failed to delete.");
    }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Are you sure you want to delete ${selectedQuestionIds.length} selected questions permanently?`)) return;
    
    setIsLoading(true);
    let successCount = 0;
    
    for (const id of selectedQuestionIds) {
      const q = allQuestions.find(item => item.id === id);
      if (q) {
        const success = await deleteChapterQuestion(q.chapterId, q.id);
        if (success) successCount++;
      }
    }
    
    setIsLoading(false);
    if (successCount > 0) {
      setAllQuestions(prev => prev.filter(q => !selectedQuestionIds.includes(q.id)));
      setSelectedQuestionIds([]);
      alert(`Successfully deleted ${successCount} questions.`);
    } else {
      alert("Bulk delete failed.");
    }
  };

  const handleToggleVisibility = async (idOrName: string, type: 'chapter' | 'subtopic', currentHidden: boolean) => {
    await toggleVisibility(idOrName, type, !currentHidden);
    const vis = await getVisibilitySettings();
    setVisibility(vis);
  };

  const handleDeleteChapterPerm = async (ch: Chapter) => {
    if (!window.confirm(`WARNING: PERMANENT ACTION\nAre you sure you want to delete chapter "${ch.name}"? This will wipe ALL questions and topics in this chapter from the database.`)) return;
    
    setIsLoading(true);
    const success = await deleteChapterPermanently(ch.id);
    if (success) {
      alert("Chapter and its content deleted permanently.");
      loadChaptersAndVisibility(selectedSubject);
      loadAllQuestions(selectedSubject);
    } else {
      alert("Delete failed.");
    }
    setIsLoading(false);
  };

  const handleDeleteSubtopicPerm = async (chapterId: string, subtopicName: string) => {
    if (!window.confirm(`WARNING: PERMANENT ACTION\nAre you sure you want to delete the topic "${subtopicName}"? This will delete all questions associated with this topic in this chapter.`)) return;
    
    setIsLoading(true);
    const success = await deleteSubtopicPermanently(chapterId, subtopicName);
    if (success) {
      alert("Topic and its questions deleted permanently.");
      loadChaptersAndVisibility(selectedSubject);
      loadAllQuestions(selectedSubject);
    } else {
      alert("Delete failed.");
    }
    setIsLoading(false);
  };

  const handleSaveEdit = async () => {
    if (!editingQuestion || (!editForm.text && !editForm.textUrdu)) return;
    const latexErrors = validateQuestionLatex({
      text: editForm.text,
      textUrdu: editForm.textUrdu,
      options: editForm.options,
      optionsUrdu: editForm.optionsUrdu
    });
    if (latexErrors.length > 0) {
      alert(`LaTeX Validation Error in ${latexErrors[0].field}:\n${latexErrors[0].message}`);
      return;
    }
    setIsSaving(true);
    
    const cleanedType = String(editForm.type || 'MCQ').trim() || 'MCQ';
    const cleanedOptionsEng = Array.isArray(editForm.options)
      ? editForm.options.map(o => (o || '').trim()).filter(Boolean)
      : [];
    const cleanedOptionsUrdu = Array.isArray(editForm.optionsUrdu)
      ? editForm.optionsUrdu.map(o => (o || '').trim()).filter(Boolean)
      : [];
    const updatedQuestion: Question = {
        ...editingQuestion,
        text: editForm.text || '',
        textUrdu: editForm.textUrdu,
        type: cleanedType as QuestionType,
        marks: editForm.marks || 1,
        subtopic: editForm.subtopic,
        options: cleanedOptionsEng.length > 0 ? cleanedOptionsEng : undefined,
        optionsUrdu: cleanedOptionsUrdu.length > 0 ? cleanedOptionsUrdu : undefined,
        correctAnswer: editForm.correctAnswer,
        id: editingQuestion.id,
        chapterId: editingQuestion.chapterId
    };

    const success = await updateChapterQuestion(editingQuestion.chapterId, updatedQuestion);
    setIsSaving(false);

    if (success) {
        setAllQuestions(prev => prev.map(q => q.id === editingQuestion.id ? updatedQuestion : q));
        setAvailableTypes(prev => deduplicateTypes([...prev, cleanedType]));
        if (selectedSubject) {
          registerQuestionTypes(selectedSubject, [cleanedType]).catch(() => {});
        }
        setEditingQuestion(null);
        setIsCustomEditType(false);
    } else {
        alert("Failed to save.");
    }
  };

  const getTypeColor = (type: string) => {
    switch(type) {
        case 'MCQ': return 'bg-blue-100 text-blue-700 border-blue-200';
        case 'SHORT': return 'bg-emerald-100 text-emerald-700 border-emerald-200';
        case 'LONG': return 'bg-purple-100 text-purple-700 border-purple-200';
        default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  useEffect(() => {
    pushBackGuard();
  }, [step, editingQuestion]);

  useBackHandler(() => {
    if (editingQuestion) {
      setEditingQuestion(null);
      return true;
    }
    if (step === 3) {
      setSelectedSubject('');
      setStep(2);
      setActiveTab('QUESTIONS');
      return true;
    }
    if (step === 2) {
      setSelectedClass('');
      setStep(1);
      return true;
    }
    onBack();
    return true;
  });

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col font-sans tex2jax_process">
        <header className="bg-gray-800 shadow-sm border-b border-gray-700 sticky top-0 z-40">
            <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
                <button 
                  onClick={() => {
                      if (step === 1) onBack();
                      else if (step === 2) { setSelectedClass(''); setStep(1); }
                      else if (step === 3) { setSelectedSubject(''); setStep(2); setActiveTab('QUESTIONS'); }
                  }} 
                  className="text-[#475569] hover:text-[#B0894F] flex items-center transition-colors font-semibold"
                >
                    <ArrowLeft size={20} className="mr-1" /><span className="font-semibold">{step === 1 ? 'Dashboard' : 'Back'}</span>
                </button>
                <div className="text-xl font-extrabold text-[#0F172A] tracking-wider flex items-center gap-2">
                    <Database className="text-[#C29B61]" /> QUESTION BANK
                </div>
                <div className="w-20"></div>
            </div>
        </header>

        <main className="flex-grow p-4 sm:p-8 max-w-7xl mx-auto w-full pb-24">
            {step === 1 && (
                <div className="animate-fadeIn">
                    <h2 className="text-2xl font-extrabold text-[#0F172A] text-center mb-8 uppercase tracking-widest">Select Class</h2>
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-6">
                        {CLASSES.map((cls, idx) => {
                            const color = CARD_COLORS[idx % CARD_COLORS.length];
                            return (
                            <div key={cls} onClick={() => { setSelectedClass(cls); setStep(2); }} className={`group relative cursor-pointer rounded-2xl border-2 bg-white p-6 flex flex-col items-center justify-center gap-4 transition-all duration-300 overflow-hidden w-full aspect-square md:aspect-[4/3] ${color.border} ${color.hoverBorder} hover:bg-[#FBF9F5] hover:-translate-y-1 shadow-sm ${color.shadow}`}>
                                <div className={`absolute inset-0 bg-gradient-to-br ${color.from} ${color.to} opacity-0 group-hover:opacity-100 transition-opacity duration-500`} />
                                <div className={`relative z-10 ${color.icon} ${color.groupHoverIcon} transition-colors duration-300 transform group-hover:scale-110`}>
                                    <BookOpen size={40} />
                                </div>
                                <span className="relative z-10 font-black text-[#0F172A] group-hover:text-[#94703C] text-lg tracking-tight group-hover:tracking-wide transition-all duration-300 text-center leading-tight">{cls}</span>
                            </div>
                        )})}
                    </div>
                </div>
            )}

            {step === 2 && (
                <div className="animate-fadeIn">
                    <h2 className="text-2xl font-extrabold text-[#0F172A] text-center mb-1 uppercase tracking-wider">Select Subject</h2>
                    <p className="text-center text-[#B0894F] mb-8 font-extrabold text-base uppercase tracking-widest">{selectedClass}</p>
                    {isLoading ? (
                        <div className="text-center py-12"><RefreshCw className="animate-spin mx-auto text-[#C29B61]" size={32} /></div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                            {availableSubjects.map((subj, idx) => {
                                const count = subjectCounts[subj] || 0;
                                const color = CARD_COLORS[idx % CARD_COLORS.length];
                                return (
                                    <div key={subj} onClick={() => handleSubjectSelect(subj)} className={`group relative cursor-pointer rounded-2xl border-2 p-5 flex flex-col items-center justify-center gap-3 text-center transition-all duration-300 hover:-translate-y-1 w-full h-36 overflow-hidden bg-white shadow-sm ${count > 0 ? `${color.border} ${color.hoverBorder} ${color.shadow}` : 'border-slate-200 hover:border-[#C29B61]'}`}>
                                        <div className={`absolute inset-0 bg-gradient-to-br ${color.from} ${color.to} opacity-0 transition-opacity duration-500 group-hover:opacity-100`} />
                                        <div className={`relative z-10 transition-colors duration-300 ${count > 0 ? `${color.icon} ${color.groupHoverIcon}` : 'text-slate-500 group-hover:text-[#B0894F]'}`}>
                                            <Layers size={28} className="transition-transform duration-300 group-hover:scale-110" />
                                        </div>
                                        <span className="relative z-10 font-extrabold text-base md:text-lg leading-tight transition-all duration-300 text-[#0F172A] group-hover:text-[#94703C] group-hover:tracking-wide">{subj}</span>
                                        <span className={`relative z-10 mt-1 text-[10px] px-2.5 py-0.5 rounded-md font-black uppercase tracking-widest transition-colors ${count > 0 ? 'bg-[#FBF6EE] text-[#94703C] border border-[#E6D5B8]' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>{count > 0 ? `${count} Chapters` : 'Empty'}</span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {step === 3 && (
                <div className="animate-fadeIn h-full flex flex-col">
                    <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4">
                        <div>
                            <h2 className="text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
                                <span className="text-[#B0894F]">{selectedSubject}</span>
                                <span className="text-slate-400 text-lg">/</span>
                                <span className="text-[#0F172A]">{selectedClass}</span>
                            </h2>
                            <p className="text-sm text-[#475569] font-medium mt-1">{filteredQuestions.length} Questions found</p>
                        </div>
                        {activeTab === 'QUESTIONS' && (
                          <div className="relative w-full md:w-96">
                              <input type="text" placeholder="Search..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full bg-white border border-gray-700 text-[#0F172A] pl-10 pr-4 py-2 rounded-lg focus:border-[#C29B61] focus:outline-none shadow-sm" />
                              <Search className="absolute left-3 top-2.5 text-[#64748B]" size={18} />
                          </div>
                        )}
                    </div>

                    {isAdmin && (
                      <div className="flex bg-white p-1 rounded-xl mb-6 w-full max-w-md mx-auto border border-gray-700 shadow-sm">
                        <button 
                          onClick={() => setActiveTab('QUESTIONS')}
                          className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${activeTab === 'QUESTIONS' ? 'bg-[#C29B61] text-white shadow-md scale-105' : 'text-[#475569] hover:text-[#0F172A]'}`}
                        >
                          <Database size={14} /> Questions
                        </button>
                        <button 
                          onClick={() => setActiveTab('VISIBILITY')}
                          className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${activeTab === 'VISIBILITY' ? 'bg-[#C29B61] text-white shadow-md scale-105' : 'text-[#475569] hover:text-[#0F172A]'}`}
                        >
                          <Eye size={14} /> Visibility & Deletion
                        </button>
                      </div>
                    )}

                    {isLoading ? (
                        <div className="flex-grow flex items-center justify-center p-12"><RefreshCw className="animate-spin text-gold-500" size={40} /></div>
                    ) : (
                      <div className="space-y-4">
                        {activeTab === 'QUESTIONS' ? (
                          <>
                            {filteredQuestions.length > 0 && (
                              <div className="flex items-center gap-4 px-4 py-2 bg-gray-800/50 border border-gray-700 rounded-lg sticky top-16 z-30 backdrop-blur-md">
                                <button 
                                  onClick={toggleSelectAll}
                                  className="flex items-center gap-2 text-sm text-theme-text-muted hover:text-gold-500 transition-colors"
                                >
                                  {selectedQuestionIds.length === filteredQuestions.length && filteredQuestions.length > 0 
                                    ? <CheckSquare className="text-gold-500" size={20} /> 
                                    : <Square className="text-gray-600" size={20} />
                                  }
                                  <span className="font-bold uppercase tracking-widest text-[10px]">Select All {filteredQuestions.length}</span>
                                </button>
                                {selectedQuestionIds.length > 0 && (
                                  <div className="ml-auto flex items-center gap-3">
                                    <span className="text-[10px] text-gold-500 font-black uppercase tracking-widest">{selectedQuestionIds.length} Selected</span>
                                    <button 
                                      onClick={handleBulkDelete}
                                      className="flex items-center gap-1.5 px-3 py-1 bg-red-900/30 text-red-400 border border-red-500/30 rounded text-[10px] font-bold hover:bg-red-500 hover:text-white transition-all uppercase"
                                    >
                                      <Trash2 size={12} /> Delete Selected
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="grid grid-cols-1 gap-4">
                                {filteredQuestions.slice(0, visibleCount).map(q => {
                                  const isSelected = selectedQuestionIds.includes(q.id);
                                  return (
                                    <div 
                                      key={q.id} 
                                      className={`bg-gray-800 border transition-all rounded-lg p-4 flex gap-4 ${isSelected ? 'border-gold-500 bg-gold-500/10' : 'border-gray-700'}`}
                                    >
                                        <div className="flex items-start pt-1">
                                          <button 
                                            onClick={() => toggleSelectQuestion(q.id)}
                                            className="text-gray-400 hover:text-gold-500 transition-colors"
                                          >
                                            {isSelected ? <CheckSquare className="text-gold-500" size={22} /> : <Square className="text-gray-700" size={22} />}
                                          </button>
                                        </div>
                                        <div className="flex-grow cursor-pointer" onClick={() => toggleSelectQuestion(q.id)}>
                                            <div className="flex items-center justify-between mb-2">
                                                <div className="flex items-center gap-2">
                                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getTypeColor(q.type)}`}>{q.type}</span>
                                                  {q.subtopic && <span className={`text-[10px] text-theme-text-muted bg-gray-900 px-2 py-0.5 rounded border border-gray-700 ${isUrduPaper ? 'font-urdu' : ''}`}>{q.subtopic}</span>}
                                                </div>
                                                <span className="text-[10px] font-black text-theme-text-sub">Marks: {q.marks}</span>
                                            </div>
                                            
                                            <p className="text-theme-text-main font-medium text-[12px] leading-relaxed whitespace-pre-wrap">{renderFormattedText(q.text)}</p>
                                            {q.textUrdu && <p className="text-[13px] text-right text-[#0F172A] mt-3 font-urdu leading-loose whitespace-pre-wrap" dir="rtl">{renderFormattedText(q.textUrdu)}</p>}

                                            {hasOptionsBlock(q.type, q.options, q.optionsUrdu) && (
                                              <div className={`mt-4 grid grid-cols-1 ${(q.options && q.options.some(o => Boolean(o && o.trim()))) && (q.optionsUrdu && q.optionsUrdu.some(o => Boolean(o && o.trim()))) ? 'md:grid-cols-2' : ''} gap-3`}>
                                                 {q.options && q.options.some(o => Boolean(o && o.trim())) && (
                                                   <div className="space-y-1.5">
                                                      {q.options.filter(o => Boolean(o && o.trim())).map((opt, oIdx) => (
                                                        <div key={oIdx} className={`px-2.5 py-1 rounded text-[12px] flex items-center gap-2 border ${q.correctAnswer === String.fromCharCode(65 + oIdx) ? 'bg-[#FBF6EE] text-[#94703C] font-bold border-[#C29B61]' : 'bg-slate-50 text-[#0F172A] border-slate-200'}`}>
                                                           <span className="font-black text-[#475569]">{String.fromCharCode(65 + oIdx)}.</span> {renderFormattedText(opt)}
                                                        </div>
                                                      ))}
                                                   </div>
                                                 )}
                                                 {q.optionsUrdu && q.optionsUrdu.some(o => Boolean(o && o.trim())) && (
                                                   <div className="space-y-1.5">
                                                      {q.optionsUrdu.filter(o => Boolean(o && o.trim())).map((opt, oIdx) => (
                                                        <div key={oIdx} className={`px-2.5 py-1 rounded text-[13px] text-right font-urdu flex items-center justify-end gap-2 border ${q.correctAnswer === String.fromCharCode(65 + oIdx) ? 'bg-[#FBF6EE] text-[#94703C] font-bold border-[#C29B61]' : 'bg-slate-50 text-[#0F172A] border-slate-200'}`} dir="rtl">
                                                           <span className="font-black text-[#475569] text-xs">({String.fromCharCode(65 + oIdx)})</span> {renderFormattedText(opt)}
                                                        </div>
                                                      ))}
                                                   </div>
                                                 )}
                                              </div>
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-2 border-l border-gray-700 pl-4 justify-center">
                                            <button onClick={(e) => { e.stopPropagation(); handleEditClick(q); }} className="p-2 bg-blue-50 text-blue-700 border border-blue-200 rounded hover:bg-blue-600 hover:text-white transition-all shadow-sm"><Edit size={16} /></button>
                                            <button onClick={(e) => { e.stopPropagation(); handleDeleteClick(q); }} className="p-2 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-600 hover:text-white transition-all shadow-sm"><Trash2 size={16} /></button>
                                        </div>
                                    </div>
                                  );
                                })}
                            </div>

                            {visibleCount < filteredQuestions.length && (
                              <div className="flex justify-center mt-6 mb-4">
                                <Button onClick={() => setVisibleCount(prev => prev + 20)} variant="outline" className="w-full md:w-64 font-bold tracking-widest text-[12px] uppercase h-12">
                                  Load More
                                </Button>
                              </div>
                            )}

                            {filteredQuestions.length === 0 && !isLoading && (
                              <div className="text-center py-24 opacity-20">
                                <Database size={64} className="mx-auto mb-4" />
                                <p className="text-xl font-bold uppercase tracking-widest">No Questions Found</p>
                              </div>
                            )}
                          </>
                        ) : (
                          /* VISIBILITY & PERMANENT DELETION TAB */
                          <div className="space-y-6 max-w-4xl mx-auto animate-fadeIn">
                             <div className="bg-red-900/10 border border-red-500/30 p-4 rounded-xl flex items-center gap-4 text-sm mb-6 shadow-lg">
                                <AlertTriangle className="text-red-500 shrink-0" size={28} />
                                <div className="space-y-1">
                                  <p className="text-theme-text-main font-bold uppercase tracking-tighter">Admin Control: Visibility & Deletion</p>
                                  <p className="text-theme-text-muted text-xs">
                                    <strong>Visibility:</strong> Eye icons toggle item presence on the generation screen.<br/>
                                    <strong>Permanent Delete:</strong> Trash icons WIPE items and their associated questions from the database forever.
                                  </p>
                                </div>
                             </div>

                             <div className="space-y-4">
                               {chapters.map(ch => {
                                 const isHidden = visibility.hiddenChapterIds.includes(ch.id);
                                 return (
                                   <div key={ch.id} className={`bg-gray-800 border rounded-2xl overflow-hidden transition-all shadow-xl ${isHidden ? 'border-red-500/50 opacity-90' : 'border-gray-700 hover:border-gold-500/50'}`}>
                                      <div className={`p-5 flex items-center justify-between transition-colors ${isHidden ? 'bg-red-900/20' : 'bg-gray-750/50'}`}>
                                        <div className="flex items-center gap-4">
                                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold border transition-colors ${isHidden ? 'bg-red-900/20 border-red-500 text-red-400' : 'bg-gold-500/10 border-gold-500 text-gold-500'}`}>
                                            {ch.name.match(/\d+/) || 'CH'}
                                          </div>
                                          <div>
                                            <h3 className={`font-bold transition-colors ${isHidden ? 'text-red-400' : 'text-theme-text-main'} ${isUrduPaper ? 'font-urdu text-lg' : ''}`}>{ch.name}</h3>
                                            <span className="text-[10px] text-theme-text-sub uppercase font-black tracking-widest">{ch.subtopics.length} Topics total</span>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <button 
                                            onClick={() => handleToggleVisibility(ch.id, 'chapter', isHidden)}
                                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-bold uppercase tracking-widest text-[9px] transition-all border ${isHidden ? 'bg-red-500 text-white border-red-400' : 'bg-gray-900 text-theme-text-muted hover:text-theme-text-main border-gray-700'}`}
                                            title={isHidden ? "Click to show chapter" : "Click to hide chapter"}
                                          >
                                            {isHidden ? <><EyeOff size={14} /> Hidden</> : <><Eye size={14} /> Visible</>}
                                          </button>
                                          
                                          {/* PERMANENT DELETE CHAPTER */}
                                          <button 
                                            onClick={() => handleDeleteChapterPerm(ch)}
                                            className="p-2 bg-red-900/30 text-red-500 rounded-lg hover:bg-red-500 hover:text-white transition-all border border-red-500/30"
                                            title="Permanently Delete Chapter & Content"
                                          >
                                            <Trash2 size={16} />
                                          </button>
                                        </div>
                                      </div>
                                      
                                      <div className="p-4 grid grid-cols-1 gap-2 bg-gray-900/30">
                                        {ch.subtopics.map(st => {
                                          const stHidden = visibility.hiddenSubtopicNames.includes(st.name);
                                          return (
                                            <div key={st.id} className="flex items-center justify-between group/st py-2 px-4 rounded-xl hover:bg-gray-800/50 transition-all border border-transparent hover:border-gray-700">
                                              <span className={`text-[12px] font-medium transition-colors ${stHidden || isHidden ? 'text-gray-500' : 'text-theme-text-main'} ${isUrduPaper ? 'font-urdu text-base' : ''}`}>
                                                {st.name} {stHidden && <span className="text-[8px] text-red-500 font-black uppercase ml-2">(Hidden)</span>}
                                              </span>
                                              <div className="flex items-center gap-2 opacity-0 group-hover/st:opacity-100 transition-opacity">
                                                <button 
                                                  onClick={() => handleToggleVisibility(st.name, 'subtopic', stHidden)}
                                                  disabled={isHidden}
                                                  className={`p-1.5 rounded transition-all ${stHidden ? 'text-red-500 bg-red-900/20' : 'text-gray-400 hover:text-gold-500 hover:bg-gold-500/10'}`}
                                                  title={isHidden ? "Chapter must be visible" : stHidden ? "Click to Show" : "Click to Hide"}
                                                >
                                                  {stHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                                                </button>
                                                
                                                {/* PERMANENT DELETE TOPIC */}
                                                <button 
                                                  onClick={() => handleDeleteSubtopicPerm(ch.id, st.name)}
                                                  className="p-1.5 text-red-500 hover:bg-red-500 hover:text-white rounded transition-all"
                                                  title="Permanently Delete Topic & its Questions"
                                                >
                                                  <Trash2 size={14} />
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        })}
                                        {ch.subtopics.length === 0 && (
                                          <p className="text-center text-[10px] text-gray-700 uppercase py-4 font-black tracking-widest">No individual topics found in database</p>
                                        )}
                                      </div>
                                   </div>
                                 );
                               })}
                             </div>
                          </div>
                        )}
                      </div>
                    )}
                </div>
            )}

            {editingQuestion && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
                    <div className="bg-gray-800 rounded-xl shadow-2xl border border-gold-500 max-w-4xl w-full p-6 animate-scaleIn max-h-[90vh] overflow-y-auto custom-scrollbar">
                        <div className="flex justify-between items-center mb-6 border-b border-gray-700 pb-2">
                            <h3 className="text-xl font-bold text-[#0F172A]">Edit Question</h3>
                            <button onClick={() => setEditingQuestion(null)} className="text-gray-400 hover:text-[#0F172A]"><X size={24} /></button>
                        </div>
                        
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-xs text-gold-500 font-bold">Type</label>
                                    {isCustomEditType ? (
                                      <div className="flex gap-2">
                                        <input
                                          type="text"
                                          value={editForm.type || ''}
                                          onChange={(e) => setEditForm({...editForm, type: e.target.value as QuestionType})}
                                          placeholder="Enter new type..."
                                          className="w-full bg-gray-900 border border-gold-500 rounded p-2 text-theme-text-main text-sm focus:border-gold-500 outline-none"
                                          autoFocus
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setIsCustomEditType(false)}
                                          className="px-2.5 bg-gray-700 hover:bg-gray-600 text-xs text-white rounded font-bold shrink-0"
                                          title="Back to dropdown"
                                        >
                                          List
                                        </button>
                                      </div>
                                    ) : (
                                      <select
                                        value={
                                          availableTypes.find(t => t.toLowerCase() === (editForm.type || '').toLowerCase()) ||
                                          editForm.type ||
                                          'MCQ'
                                        }
                                        onChange={(e) => {
                                          if (e.target.value === '__OTHER__') {
                                            setIsCustomEditType(true);
                                          } else {
                                            setEditForm({...editForm, type: e.target.value as QuestionType});
                                          }
                                        }}
                                        className="w-full bg-gray-900 border border-gray-700 rounded p-2 text-theme-text-main text-sm focus:border-gold-500 outline-none"
                                      >
                                        {deduplicateTypes([...availableTypes, ...(editForm.type ? [editForm.type] : [])]).map(t => (
                                          <option key={t} value={t}>{t}</option>
                                        ))}
                                        <option value="__OTHER__">+ Other (Add New Type...)</option>
                                      </select>
                                    )}
                                </div>
                                <Input label="Subtopic" value={editForm.subtopic || ''} onChange={e => setEditForm({...editForm, subtopic: e.target.value})} className={isUrduStyleSubject(selectedSubject) ? 'font-urdu' : ''} />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-xs text-gold-500 font-bold">English Text</label>
                                    <textarea rows={3} value={editForm.text} onChange={e => setEditForm({...editForm, text: e.target.value})} className="w-full bg-gray-900 border border-gray-700 rounded p-2 text-theme-text-main text-[12px] focus:border-gold-500 outline-none" />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs text-gold-500 font-bold">Urdu Text (Nastaliq)</label>
                                    <textarea rows={3} dir="rtl" value={editForm.textUrdu || ''} onChange={e => setEditForm({...editForm, textUrdu: e.target.value})} className="w-full bg-gray-900 border border-gray-700 rounded p-2 text-theme-text-main text-[12px] focus:border-gold-500 outline-none font-urdu" />
                                </div>
                            </div>

                            {hasOptionsBlock(editForm.type, editForm.options, editForm.optionsUrdu) && (
                                <div className="bg-gray-900/50 p-4 rounded border border-gray-700">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <label className="text-xs text-gold-500 font-bold block mb-2 underline">Options (English)</label>
                                            <div className="space-y-2">
                                                {[0,1,2,3].map(i => (
                                                    <input key={i} value={editForm.options?.[i] || ''} onChange={e => {
                                                        const newOpts = [...(editForm.options || ['', '', '', ''])];
                                                        newOpts[i] = e.target.value;
                                                        setEditForm({...editForm, options: newOpts});
                                                    }} className="w-full bg-gray-800 border border-gray-600 rounded p-2 text-[12px] text-theme-text-main" placeholder={`Option ${String.fromCharCode(65+i)}`} />
                                                ))}
                                            </div>
                                        </div>
                                        <div>
                                            <label className="text-xs text-gold-500 font-bold block mb-2 underline">Options (Urdu)</label>
                                            <div className="space-y-2">
                                                {[0,1,2,3].map(i => (
                                                    <input key={i} dir="rtl" value={editForm.optionsUrdu?.[i] || ''} onChange={e => {
                                                        const newOpts = [...(editForm.optionsUrdu || ['', '', '', ''])];
                                                        newOpts[i] = e.target.value;
                                                        setEditForm({...editForm, optionsUrdu: newOpts});
                                                    }} className="w-full bg-gray-800 border border-gray-600 rounded p-2 text-[12px] text-theme-text-main font-urdu" placeholder={`آپشن ${String.fromCharCode(65+i)}`} />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="mt-4"><Input label="Correct Answer (A/B/C/D)" value={editForm.correctAnswer || ''} onChange={e => setEditForm({...editForm, correctAnswer: e.target.value.toUpperCase()})} /></div>
                                </div>
                            )}

                            <Input label="Marks" type="number" value={editForm.marks} onChange={e => setEditForm({...editForm, marks: parseInt(e.target.value) || 1})} />
                        </div>

                        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-700">
                            <Button variant="secondary" onClick={() => setEditingQuestion(null)} className="!w-auto">Cancel</Button>
                            <Button onClick={handleSaveEdit} isLoading={isSaving} className="!w-auto"><Save size={18} className="mr-2" /> Save Changes</Button>
                        </div>
                    </div>
                </div>
            )}
        </main>

        {selectedQuestionIds.length > 0 && step === 3 && activeTab === 'QUESTIONS' && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-fadeIn bg-gray-800 border-2 border-gold-500 px-6 py-4 rounded-full shadow-[0_10px_40px_rgba(0,0,0,0.6)] flex items-center gap-8 backdrop-blur-md">
            <div className="flex items-center gap-3 border-r border-gray-700 pr-8">
              <div className="bg-gold-500 text-black w-8 h-8 rounded-full flex items-center justify-center font-black shadow-lg">
                {selectedQuestionIds.length}
              </div>
              <span className="text-theme-text-main font-bold uppercase tracking-widest text-xs">Items Selected</span>
            </div>
            <div className="flex items-center gap-4">
              <button 
                onClick={handleBulkDelete}
                className="flex items-center gap-2 text-red-400 hover:text-red-300 font-bold uppercase tracking-widest text-[10px] transition-colors"
              >
                <Trash2 size={16} /> Delete Permanently
              </button>
              <button 
                onClick={() => setSelectedQuestionIds([])}
                className="flex items-center gap-2 text-theme-text-muted font-bold uppercase tracking-widest text-[10px] transition-colors"
              >
                <X size={16} /> Clear Selection
              </button>
            </div>
          </div>
        )}
    </div>
  );
};