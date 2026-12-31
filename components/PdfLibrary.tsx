import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GraduationCap,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
  AlertCircle,
  type LucideIcon,
} from 'lucide-react';
import { PdfCategory, PdfResource, User } from '../types';
import {
  PDF_CATEGORIES,
  PDF_CLASS_OPTIONS,
  MAX_PDF_UPLOAD_BYTES,
  getPdfCategoryMeta,
  getCachedPdfResourcesSync,
  getPdfResources,
  savePdfResource,
  deletePdfResource,
  getUploadedPdfBlobUrl,
  downloadPdfResource,
  getExternalPreviewUrl,
  getExternalDownloadUrl,
  formatFileSize,
  isSafeHttpUrl,
} from '../services/pdfLibraryService';
import { getSubjects } from '../services/subjectService';
import { useBackHandler, pushBackGuard } from '../services/backNavigationService';
import { hasArabicScript, getRtlFontClass } from '../services/scriptUtils';

const CATEGORY_ICON_MAP: Record<PdfCategory, LucideIcon> = {
  smart_syllabus: BookOpen,
  pairing_scheme: Layers,
  model_paper: FileCheck2,
  mock_test: ClipboardList,
  past_papers: FolderArchive,
  pectaa_test_series: GraduationCap,
  esheet_creation: FileSpreadsheet,
  kids_pdf_books: Sparkles,
};

interface PdfLibraryProps {
  user: User;
  onBack: () => void;
}

export const PdfLibrary: React.FC<PdfLibraryProps> = ({ user, onBack }) => {
  const isAdmin =
    user.email === 'admin' ||
    user.email === 'admin@aplusexamgen.com' ||
    user.id === 'local-admin';

  const [items, setItems] = useState<PdfResource[]>(() => getCachedPdfResourcesSync());
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'all' | PdfCategory>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');

  // Toast / status banner
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Subject suggestions for Upload modal
  const [subjectsMap, setSubjectsMap] = useState<Record<string, string[]>>({});

  // Upload / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PdfResource | null>(null);
  const [sourceType, setSourceType] = useState<'upload' | 'link'>('upload');
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<PdfCategory>('smart_syllabus');
  const [formClass, setFormClass] = useState('9th Class');
  const [formSubject, setFormSubject] = useState('');
  const [formYear, setFormYear] = useState(String(new Date().getFullYear()));
  const [formDescription, setFormDescription] = useState('');
  const [formLink, setFormLink] = useState('');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<PdfResource | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Preview viewer modal
  const [previewItem, setPreviewItem] = useState<PdfResource | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Per-card download busy indicator
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const loadLibrary = async (force = false) => {
    if (force) setIsRefreshing(true);
    else if (items.length === 0) setIsLoading(true);
    try {
      const list = await getPdfResources(force);
      setItems(list);
    } catch (_) {
      showToast('error', 'Could not refresh PDF Library. Showing cached list.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadLibrary(false);
    if (isAdmin) {
      getSubjects(false).then(setSubjectsMap).catch(() => {});
    }
  }, []);

  // Back button closes topmost modal before returning to Dashboard
  useEffect(() => {
    if (isModalOpen || previewItem || deleteTarget) {
      pushBackGuard();
    }
  }, [isModalOpen, previewItem, deleteTarget]);

  useBackHandler(() => {
    if (previewItem) {
      setPreviewItem(null);
      setPreviewUrl(null);
      setPreviewError(null);
      return true;
    }
    if (deleteTarget) {
      if (!isDeleting) setDeleteTarget(null);
      return true;
    }
    if (isModalOpen) {
      if (!isSaving) setIsModalOpen(false);
      return true;
    }
    onBack();
    return true;
  });

  const categoryCounts = useMemo(() => {
    const counts: Record<PdfCategory, number> = {
      smart_syllabus: 0,
      pairing_scheme: 0,
      model_paper: 0,
      mock_test: 0,
      past_papers: 0,
      pectaa_test_series: 0,
      esheet_creation: 0,
      kids_pdf_books: 0,
    };
    for (const item of items) {
      if (counts[item.category] !== undefined) counts[item.category] += 1;
    }
    return counts;
  }, [items]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    items.forEach(item => {
      if (item.year?.trim()) set.add(item.year.trim());
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [items]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    items.forEach(item => {
      if (item.classLevel?.trim()) set.add(item.classLevel.trim());
    });
    return Array.from(set);
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter(item => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (classFilter !== 'All' && item.classLevel !== classFilter) return false;
      if (yearFilter !== 'All' && (item.year || '') !== yearFilter) return false;
      if (q) {
        const hay = [
          item.title,
          item.classLevel,
          item.subject || '',
          item.year || '',
          item.description || '',
          item.fileName || '',
          getPdfCategoryMeta(item.category).label,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, activeCategory, classFilter, yearFilter, searchTerm]);

  const classSubjectSuggestions = useMemo(() => {
    return subjectsMap[formClass] || [];
  }, [subjectsMap, formClass]);

  const openUploadModal = (defaultCat?: PdfCategory) => {
    setEditingItem(null);
    setSourceType('upload');
    setFormTitle('');
    setFormCategory(defaultCat || (activeCategory === 'all' ? 'smart_syllabus' : activeCategory));
    setFormClass(defaultCat === 'kids_pdf_books' ? 'Kids / Playgroup - Prep' : '9th Class');
    setFormSubject('');
    setFormYear(String(new Date().getFullYear()));
    setFormDescription('');
    setFormLink('');
    setFormFile(null);
    setUploadProgress(0);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: PdfResource) => {
    setEditingItem(item);
    setSourceType(item.sourceType);
    setFormTitle(item.title);
    setFormCategory(item.category);
    setFormClass(item.classLevel || 'All Classes');
    setFormSubject(item.subject || '');
    setFormYear(item.year || '');
    setFormDescription(item.description || '');
    setFormLink(item.externalUrl || '');
    setFormFile(null);
    setUploadProgress(0);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSelectedFile = (file: File | null) => {
    if (!file) return;
    setFormError(null);
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setFormError('Please choose a valid .pdf file.');
      return;
    }
    if (file.size > MAX_PDF_UPLOAD_BYTES) {
      setFormError('File is larger than 5 MB. Switch to "Drive / PDF Link" tab to add large books or bundles.');
      return;
    }
    setFormFile(file);
    if (!formTitle.trim()) {
      const cleanTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      setFormTitle(cleanTitle);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formTitle.trim()) {
      setFormError('Please enter a title for this PDF.');
      return;
    }

    if (sourceType === 'upload' && !formFile && !(editingItem && editingItem.sourceType === 'upload' && editingItem.chunkCount)) {
      setFormError('Please select a PDF file to upload (max 5 MB).');
      return;
    }

    if (sourceType === 'link' && !isSafeHttpUrl(formLink)) {
      setFormError('Please enter a valid Google Drive or direct PDF link starting with https://');
      return;
    }

    setIsSaving(true);
    setUploadProgress(sourceType === 'upload' ? 2 : 30);

    try {
      const saved = await savePdfResource({
        id: editingItem?.id,
        title: formTitle,
        category: formCategory,
        classLevel: formClass,
        subject: formSubject,
        year: formYear,
        description: formDescription,
        sourceType,
        externalUrl: sourceType === 'link' ? formLink : undefined,
        file: sourceType === 'upload' ? formFile : null,
        uploadedBy: user.name || 'Admin',
        onProgress: setUploadProgress,
      });

      setItems(prev => {
        const exists = prev.some(i => i.id === saved.id);
        const next = exists ? prev.map(i => (i.id === saved.id ? saved : i)) : [saved, ...prev];
        return next.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });

      setIsModalOpen(false);
      showToast('success', editingItem ? 'PDF updated successfully!' : 'PDF uploaded successfully!');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save PDF. Please try again.');
    } finally {
      setIsSaving(false);
      setUploadProgress(0);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deletePdfResource(deleteTarget);
      setItems(prev => prev.filter(i => i.id !== deleteTarget.id));
      if (previewItem?.id === deleteTarget.id) {
        setPreviewItem(null);
        setPreviewUrl(null);
      }
      setDeleteTarget(null);
      showToast('success', 'PDF removed from library.');
    } catch (err: any) {
      showToast('error', err?.message || 'Could not delete PDF. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenPreview = async (item: PdfResource) => {
    setPreviewItem(item);
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewProgress(0);

    if (item.sourceType === 'link' && item.externalUrl) {
      setPreviewUrl(getExternalPreviewUrl(item.externalUrl));
      return;
    }

    setPreviewLoading(true);
    try {
      const url = await getUploadedPdfBlobUrl(item, setPreviewProgress);
      setPreviewUrl(url);
    } catch (err: any) {
      setPreviewError(err?.message || 'Could not load PDF preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (item: PdfResource) => {
    setDownloadingId(item.id);
    try {
      await downloadPdfResource(item);
    } catch (err: any) {
      showToast('error', err?.message || 'Download failed. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  const formatDate = (ts?: number) => {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleDateString('en-PK', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F172A] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB] shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl bg-[#FBF9F5] hover:bg-[#F5EFE4] border border-[#EFECE6] text-[#0F172A] transition-colors shrink-0"
              aria-label="Back to Dashboard"
            >
              <ArrowLeft size={19} />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight truncate">
                PDF Library & Resources
              </h1>
              <p className="text-[11px] sm:text-xs text-[#64748B] font-medium truncate">
                Smart Syllabus, Pairing Schemes, Model Papers, Past Papers, PECTAA, E-Sheets & Kids Books
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadLibrary(true)}
              disabled={isRefreshing}
              className="px-3 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin text-[#C29B61]' : 'text-[#475569]'} />
              <span className="hidden sm:inline">{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => openUploadModal()}
                className="px-4 py-2 rounded-xl bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Plus size={16} />
                <span>Upload PDF</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Toast Banner */}
        {toast && (
          <div
            className={`rounded-xl px-4 py-3 border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 animate-fadeIn ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
              <span>{toast.message}</span>
            </div>
            <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X size={16} />
            </button>
          </div>
        )}

        {/* 8-Category Grid */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#475569]">
              Browse Categories
            </h2>
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-3 py-1 rounded-lg border text-xs font-extrabold transition-all ${
                activeCategory === 'all'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#475569] border-slate-200 hover:border-[#C29B61]'
              }`}
            >
              All PDFs ({items.length})
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {PDF_CATEGORIES.map(cat => {
              const Icon = CATEGORY_ICON_MAP[cat.id];
              const isSelected = activeCategory === cat.id;
              const count = categoryCounts[cat.id] || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(isSelected ? 'all' : cat.id)}
                  className={`group text-left rounded-2xl border-2 p-3.5 sm:p-4 transition-all duration-200 flex items-start gap-3 shadow-sm ${
                    isSelected
                      ? `${cat.accentBg} ${cat.accentBorder} ring-2 ring-[#C29B61]/30 -translate-y-0.5 shadow-md`
                      : 'bg-white border-[#ECEAE4] hover:border-[#C29B61] hover:bg-[#FBF9F5]'
                  }`}
                >
                  <div className={`w-10 h-10 rounded-xl ${cat.iconBg} text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform`}>
                    <Icon size={19} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <h3 className="text-xs sm:text-[13px] font-extrabold text-[#0F172A] leading-tight">
                        {cat.label}
                      </h3>
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md border shrink-0 ${cat.accentBg} ${cat.accentText} ${cat.accentBorder}`}>
                        {count}
                      </span>
                    </div>
                    <p className="font-urdu text-xs text-[#64748B] mt-0.5 leading-snug" dir="rtl">
                      {cat.labelUrdu}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Search & Filter Bar */}
        <section className="bg-white border border-[#ECEAE4] rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search title, class, subject, year..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#C29B61] focus:bg-white transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            <select
              value={classFilter}
              onChange={e => setClassFilter(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs sm:text-sm font-semibold text-[#0F172A] focus:outline-none focus:border-[#C29B61] min-w-[140px]"
            >
              <option value="All">All Classes</option>
              {availableClasses.map(cls => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>

            {availableYears.length > 0 && (
              <select
                value={yearFilter}
                onChange={e => setYearFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs sm:text-sm font-semibold text-[#0F172A] focus:outline-none focus:border-[#C29B61] min-w-[110px]"
              >
                <option value="All">All Years</option>
                {availableYears.map(yr => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            )}
          </div>
        </section>

        {/* Active Category Heading */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
              {activeCategory === 'all' ? 'All PDF Resources' : getPdfCategoryMeta(activeCategory).label}
            </h2>
            <span className="text-xs font-bold text-[#64748B] bg-white border border-slate-200 px-2.5 py-0.5 rounded-md">
              {filteredItems.length} {filteredItems.length === 1 ? 'File' : 'Files'}
            </span>
          </div>

          {isAdmin && activeCategory !== 'all' && (
            <button
              type="button"
              onClick={() => openUploadModal(activeCategory)}
              className="text-xs font-bold text-[#94703C] bg-[#FBF6EE] hover:bg-[#F5EAD8] border border-[#E6D5B8] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus size={14} />
              <span>Add to {getPdfCategoryMeta(activeCategory).label}</span>
            </button>
          )}
        </div>

        {/* Resource Cards Grid */}
        {isLoading ? (
          <div className="bg-white border border-[#ECEAE4] rounded-2xl py-20 text-center flex flex-col items-center gap-3">
            <RefreshCw size={32} className="animate-spin text-[#C29B61]" />
            <p className="text-sm font-bold text-[#64748B]">Loading PDF Library...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white border-2 border-dashed border-[#E2D9C8] rounded-2xl py-16 px-6 text-center flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-[#FBF6EE] border border-[#E6D5B8] text-[#B0894F] flex items-center justify-center">
              <FileText size={28} />
            </div>
            <h3 className="text-base font-extrabold text-[#0F172A]">
              {items.length === 0 ? 'No PDFs Uploaded Yet' : 'No Matching PDFs Found'}
            </h3>
            <p className="text-xs sm:text-sm text-[#64748B] max-w-md">
              {isAdmin
                ? 'Click "Upload PDF" to add Smart Syllabus, Pairing Schemes, Model Papers, Mock Tests, Past Papers, PECTAA Series, E-Sheets, or Kids PDF Books.'
                : 'New PDF resources uploaded by Admin will appear here automatically.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => openUploadModal()}
                className="mt-2 px-5 py-2.5 rounded-xl bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-colors"
              >
                <UploadCloud size={17} />
                <span>Upload First PDF</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map(item => {
              const meta = getPdfCategoryMeta(item.category);
              const CatIcon = CATEGORY_ICON_MAP[item.category];
              const isRtlTitle = hasArabicScript(item.title);
              const isRtlDesc = hasArabicScript(item.description);
              const isBusyDownload = downloadingId === item.id;

              return (
                <article
                  key={item.id}
                  className="bg-white border border-[#ECEAE4] hover:border-[#C29B61]/70 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-3">
                    {/* Top Meta Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={`w-9 h-9 rounded-xl ${meta.iconBg} text-white flex items-center justify-center shrink-0 shadow-sm`}>
                          <CatIcon size={17} />
                        </div>
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border truncate ${meta.accentBg} ${meta.accentText} ${meta.accentBorder}`}>
                          {meta.label}
                        </span>
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white transition-colors"
                            title="Edit PDF"
                          >
                            <Edit size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1.5 rounded-lg bg-red-50 text-red-600 border border-red-200 hover:bg-red-600 hover:text-white transition-colors"
                            title="Delete PDF"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Title & Description */}
                    <div>
                      <h3
                        dir={isRtlTitle ? 'rtl' : 'ltr'}
                        className={`font-extrabold text-[#0F172A] leading-snug line-clamp-2 ${
                          isRtlTitle ? `${getRtlFontClass(item.title, item.subject)} text-base text-right` : 'text-sm sm:text-[15px]'
                        }`}
                      >
                        {item.title}
                      </h3>
                      {item.description && (
                        <p
                          dir={isRtlDesc ? 'rtl' : 'ltr'}
                          className={`text-xs text-[#64748B] mt-1 line-clamp-2 ${
                            isRtlDesc ? `${getRtlFontClass(item.description, item.subject)} text-right text-sm` : ''
                          }`}
                        >
                          {item.description}
                        </p>
                      )}
                    </div>

                    {/* Metadata Tags */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {item.classLevel}
                      </span>
                      {item.subject && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FBF6EE] text-[#94703C] border border-[#E6D5B8]">
                          {item.subject}
                        </span>
                      )}
                      {item.year && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
                          <Calendar size={10} />
                          {item.year}
                        </span>
                      )}
                      {item.sourceType === 'upload' && item.fileSize ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                          PDF • {formatFileSize(item.fileSize)}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 inline-flex items-center gap-1">
                          <Link2 size={10} />
                          Drive / Link
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-slate-400 truncate">
                      {formatDate(item.createdAt)}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(item)}
                        className="px-3 py-1.5 rounded-lg bg-[#FBF9F5] hover:bg-[#F5EFE4] border border-[#E6D5B8] text-[#94703C] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Eye size={13} />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        disabled={isBusyDownload}
                        className="px-3 py-1.5 rounded-lg bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
                      >
                        {isBusyDownload ? <RefreshCw size={13} className="animate-spin" /> : <Download size={13} />}
                        <span>{isBusyDownload ? 'Loading...' : 'Download'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* UPLOAD / EDIT MODAL (Admin Only) */}
      {isModalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
          onClick={() => !isSaving && setIsModalOpen(false)}
        >
          <div
            className="bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto custom-scrollbar"
            onClick={e => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                  {editingItem ? 'Edit PDF Resource' : 'Upload New PDF'}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Add PDF directly (up to 5 MB) or attach a Google Drive / PDF link for large books.
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-red-700 flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Source Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => { setSourceType('upload'); setFormError(null); }}
                  className={`py-2 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all ${
                    sourceType === 'upload'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <UploadCloud size={15} className={sourceType === 'upload' ? 'text-[#C29B61]' : ''} />
                  <span>Upload PDF File (≤ 5 MB)</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setSourceType('link'); setFormError(null); }}
                  className={`py-2 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all ${
                    sourceType === 'link'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <Link2 size={15} className={sourceType === 'link' ? 'text-blue-600' : ''} />
                  <span>Drive / PDF Link (Any Size)</span>
                </button>
              </div>

              {/* File Dropzone or URL Input */}
              {sourceType === 'upload' ? (
                <div
                  onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={e => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleSelectedFile(e.dataTransfer.files?.[0] || null);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
                    isDragging
                      ? 'border-[#C29B61] bg-[#FBF6EE]'
                      : formFile
                        ? 'border-emerald-400 bg-emerald-50/50'
                        : 'border-slate-300 bg-[#F8FAFC] hover:border-[#C29B61] hover:bg-[#FBF9F5]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={e => handleSelectedFile(e.target.files?.[0] || null)}
                  />
                  {formFile ? (
                    <div className="space-y-1">
                      <CheckCircle2 size={28} className="mx-auto text-emerald-600" />
                      <p className="text-sm font-extrabold text-[#0F172A] break-all">{formFile.name}</p>
                      <p className="text-xs font-bold text-emerald-700">{formatFileSize(formFile.size)} • Ready to upload</p>
                      <p className="text-[11px] text-slate-500">Click to choose a different PDF</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <UploadCloud size={30} className="mx-auto text-[#B0894F]" />
                      <p className="text-sm font-bold text-[#0F172A]">
                        {editingItem?.fileName ? `Current: ${editingItem.fileName} (${formatFileSize(editingItem.fileSize)})` : 'Drag & drop PDF here, or click to browse'}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {editingItem?.fileName
                          ? 'Leave empty to keep current file, or select a new PDF to replace it.'
                          : 'Supports .pdf files up to 5 MB • Stored securely across all devices'}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#1E293B]">
                    Google Drive or Direct PDF URL *
                  </label>
                  <input
                    type="url"
                    value={formLink}
                    onChange={e => setFormLink(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:border-[#C29B61] focus:bg-white"
                  />
                  <p className="text-[11px] text-[#64748B]">
                    Google Drive links are automatically converted for in-app preview and one-click download. Make sure link sharing is set to <strong>"Anyone with the link can view"</strong>.
                  </p>
                </div>
              )}

              {/* Category Picker */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1E293B]">
                  Category *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PDF_CATEGORIES.map(cat => {
                    const Icon = CATEGORY_ICON_MAP[cat.id];
                    const selected = formCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFormCategory(cat.id)}
                        className={`p-2 rounded-xl border text-left flex items-center gap-1.5 text-[11px] font-bold transition-all ${
                          selected
                            ? `${cat.activeBg} shadow-sm`
                            : 'bg-white border-slate-200 text-[#334155] hover:border-[#C29B61]'
                        }`}
                      >
                        <Icon size={13} className="shrink-0" />
                        <span className="truncate">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#1E293B]">
                  PDF Title *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="e.g., 9th Class Physics Pairing Scheme 2026"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:border-[#C29B61] focus:bg-white"
                  required
                />
              </div>

              {/* Class / Subject / Year */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1E293B]">
                    Class *
                  </label>
                  <select
                    value={formClass}
                    onChange={e => setFormClass(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 text-xs sm:text-sm font-semibold text-[#0F172A] focus:outline-none focus:border-[#C29B61]"
                  >
                    {PDF_CLASS_OPTIONS.map(cls => (
                      <option key={cls} value={cls}>{cls}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1E293B]">
                    Subject (Optional)
                  </label>
                  <input
                    type="text"
                    list="pdf-subject-suggestions"
                    value={formSubject}
                    onChange={e => setFormSubject(e.target.value)}
                    placeholder="e.g., Physics / All"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 text-xs sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#C29B61] focus:bg-white"
                  />
                  <datalist id="pdf-subject-suggestions">
                    <option value="All Subjects" />
                    {classSubjectSuggestions.map(s => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1E293B]">
                    Year / Session
                  </label>
                  <input
                    type="text"
                    value={formYear}
                    onChange={e => setFormYear(e.target.value)}
                    placeholder="2026"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 text-xs sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#C29B61] focus:bg-white"
                  />
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#1E293B]">
                  Short Note / Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  placeholder="Optional details (e.g., Punjab Board, Urdu/English Medium, Full Book)"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:border-[#C29B61] focus:bg-white resize-none"
                />
              </div>

              {/* Progress bar */}
              {isSaving && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-[#94703C]">
                    <span>{sourceType === 'upload' ? 'Uploading PDF...' : 'Saving link...'}</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C29B61] transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs sm:text-sm font-bold shadow-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  {isSaving ? <RefreshCw size={15} className="animate-spin" /> : <UploadCloud size={15} />}
                  <span>{isSaving ? 'Saving...' : editingItem ? 'Save Changes' : 'Upload to Library'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && isAdmin && (
        <div
          className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 size={22} />
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-base font-extrabold text-[#0F172A]">Delete PDF Resource?</h3>
              <p className="text-xs sm:text-sm text-[#64748B]">
                "<strong className="text-[#0F172A]">{deleteTarget.title}</strong>" will be permanently removed from the library.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {isDeleting ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>{isDeleting ? 'Deleting...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF PREVIEW VIEWER MODAL */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 animate-fadeIn"
          onClick={() => { setPreviewItem(null); setPreviewUrl(null); setPreviewError(null); }}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[92vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Viewer Header */}
            <div className="px-4 py-3 border-b border-slate-200 bg-[#FBF9F5] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] truncate">
                  {previewItem.title}
                </h3>
                <p className="text-[11px] text-[#64748B] truncate">
                  {getPdfCategoryMeta(previewItem.category).label} • {previewItem.classLevel}
                  {previewItem.subject ? ` • ${previewItem.subject}` : ''}
                  {previewItem.year ? ` • ${previewItem.year}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewItem.sourceType === 'link' && previewItem.externalUrl && (
                  <a
                    href={getExternalDownloadUrl(previewItem.externalUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[#0F172A] hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink size={13} />
                    <span className="hidden sm:inline">Open</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleDownload(previewItem)}
                  className="px-3 py-1.5 rounded-lg bg-[#C29B61] hover:bg-[#B0894F] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Download size={13} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setPreviewItem(null); setPreviewUrl(null); setPreviewError(null); }}
                  className="p-2 rounded-full bg-slate-200/70 hover:bg-slate-300 text-slate-700"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Viewer Body */}
            <div className="flex-1 bg-slate-100 relative flex items-center justify-center overflow-hidden">
              {previewLoading ? (
                <div className="text-center space-y-3 p-6">
                  <RefreshCw size={32} className="animate-spin mx-auto text-[#C29B61]" />
                  <p className="text-sm font-bold text-[#0F172A]">Loading PDF ({previewProgress}%)...</p>
                  <div className="w-56 h-2 bg-slate-200 rounded-full overflow-hidden mx-auto">
                    <div className="h-full bg-[#C29B61] transition-all" style={{ width: `${previewProgress}%` }} />
                  </div>
                </div>
              ) : previewError ? (
                <div className="text-center space-y-3 p-6 max-w-md">
                  <AlertCircle size={32} className="mx-auto text-red-500" />
                  <p className="text-sm font-bold text-red-700">{previewError}</p>
                  <button
                    type="button"
                    onClick={() => handleOpenPreview(previewItem)}
                    className="px-4 py-2 rounded-xl bg-[#C29B61] text-white text-xs font-bold"
                  >
                    Retry
                  </button>
                </div>
              ) : previewUrl ? (
                <iframe
                  src={previewUrl}
                  title={previewItem.title}
                  className="w-full h-full border-0 bg-white"
                  allow="autoplay"
                />
              ) : null}
            </div>

            {/* Mobile Helpful Footer */}
            <div className="px-4 py-2 bg-white border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] text-[#64748B] shrink-0">
              <span>If preview does not load on mobile, tap Download to open directly.</span>
              <button
                type="button"
                onClick={() => handleDownload(previewItem)}
                className="font-bold text-[#94703C] hover:underline shrink-0"
              >
                Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
