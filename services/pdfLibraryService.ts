import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { PdfCategory, PdfResource } from '../types';
import { executeAsAdmin } from './authService';

const META_COLLECTION = 'visibility_settings';
const META_DOC_ID = 'pdf_library_v1';
const CHUNK_COLLECTION = 'uploaded_content';
const LOCAL_CACHE_KEY = 'aplus_pdf_library_meta_v1';

// Max direct PDF upload size: 5 MB (stored safely as 400 KB base64 chunks under Firestore 1 MB limit)
export const MAX_PDF_UPLOAD_BYTES = 5 * 1024 * 1024;
const BASE64_CHUNK_SIZE = 380 * 1024; // ~380 KB per Firestore doc (leaves ample room under 1 MB limit)

export interface PdfCategoryMeta {
  id: PdfCategory;
  label: string;
  labelUrdu: string;
  description: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  activeBg: string;
  iconBg: string;
}

export const PDF_CATEGORIES: PdfCategoryMeta[] = [
  {
    id: 'smart_syllabus',
    label: 'Smart Syllabus',
    labelUrdu: 'اسمارٹ سلیبس',
    description: 'Reduced & updated syllabus PDFs for all classes',
    accentBg: 'bg-[#FBF6EE]',
    accentText: 'text-[#94703C]',
    accentBorder: 'border-[#E6D5B8]',
    activeBg: 'bg-[#B0894F] text-white border-[#94703C]',
    iconBg: 'bg-[#C29B61]',
  },
  {
    id: 'pairing_scheme',
    label: 'Pairing Scheme',
    labelUrdu: 'پیئرنگ اسکیم',
    description: 'Board paper pairing & assessment schemes',
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-700',
    accentBorder: 'border-blue-200',
    activeBg: 'bg-blue-600 text-white border-blue-700',
    iconBg: 'bg-blue-600',
  },
  {
    id: 'model_paper',
    label: 'Model Paper',
    labelUrdu: 'ماڈل پیپر',
    description: 'Official sample & model examination papers',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
    accentBorder: 'border-emerald-200',
    activeBg: 'bg-emerald-600 text-white border-emerald-700',
    iconBg: 'bg-emerald-600',
  },
  {
    id: 'mock_test',
    label: 'Mock Test',
    labelUrdu: 'موک ٹیسٹ',
    description: 'Full-length practice & mock test series',
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-700',
    accentBorder: 'border-indigo-200',
    activeBg: 'bg-indigo-600 text-white border-indigo-700',
    iconBg: 'bg-indigo-600',
  },
  {
    id: 'past_papers',
    label: 'Past Papers',
    labelUrdu: 'پچھلے پیپرز',
    description: 'Previous board & annual examination papers',
    accentBg: 'bg-slate-100',
    accentText: 'text-slate-700',
    accentBorder: 'border-slate-300',
    activeBg: 'bg-slate-700 text-white border-slate-800',
    iconBg: 'bg-slate-700',
  },
  {
    id: 'pectaa_test_series',
    label: 'PECTAA Test Series',
    labelUrdu: 'پیکٹا ٹیسٹ سیریز',
    description: 'PECTAA aligned tests & practice assessments',
    accentBg: 'bg-amber-50',
    accentText: 'text-amber-800',
    accentBorder: 'border-amber-200',
    activeBg: 'bg-amber-600 text-white border-amber-700',
    iconBg: 'bg-amber-600',
  },
  {
    id: 'esheet_creation',
    label: 'E-Sheet Creation',
    labelUrdu: 'ای شیٹ',
    description: 'Printable e-sheets, bubble sheets & templates',
    accentBg: 'bg-teal-50',
    accentText: 'text-teal-700',
    accentBorder: 'border-teal-200',
    activeBg: 'bg-teal-600 text-white border-teal-700',
    iconBg: 'bg-teal-600',
  },
  {
    id: 'kids_pdf_books',
    label: 'Kids PDF Books',
    labelUrdu: 'بچوں کی کتابیں',
    description: 'Illustrated activity books & early learning PDFs',
    accentBg: 'bg-rose-50',
    accentText: 'text-rose-700',
    accentBorder: 'border-rose-200',
    activeBg: 'bg-rose-600 text-white border-rose-700',
    iconBg: 'bg-rose-600',
  },
];

export const getPdfCategoryMeta = (category: PdfCategory): PdfCategoryMeta =>
  PDF_CATEGORIES.find(c => c.id === category) || PDF_CATEGORIES[0];

export const PDF_CLASS_OPTIONS = [
  'All Classes',
  'Kids / Playgroup - Prep',
  '1st Class',
  '2nd Class',
  '3rd Class',
  '4th Class',
  '5th Class',
  '6th Class',
  '7th Class',
  '8th Class',
  '9th Class',
  '10th Class',
  '11th Class',
  '12th Class',
];

// Memory cache
let cachedItems: PdfResource[] | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 2 * 60 * 1000;
const blobUrlCache = new Map<string, string>();

export const resetPdfLibraryCache = () => {
  cachedItems = null;
  lastFetchTime = 0;
  blobUrlCache.forEach(url => {
    try { URL.revokeObjectURL(url); } catch (_) {}
  });
  blobUrlCache.clear();
};

const generateId = () =>
  `pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const chunkDocId = (pdfId: string, index: number) => `pdf_chunk_${pdfId}_${index}`;

const withTimeout = <T>(promise: Promise<T>, ms: number = 12000): Promise<T> =>
  Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Request timed out. Please try again.')), ms)),
  ]);

const cleanForFirestore = <T>(obj: T): T => {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(cleanForFirestore) as unknown as T;
  const out: Record<string, any> = {};
  for (const key of Object.keys(obj as Record<string, any>)) {
    const val = (obj as Record<string, any>)[key];
    if (val !== undefined) out[key] = cleanForFirestore(val);
  }
  return out as T;
};

const saveLocalMeta = (items: PdfResource[]) => {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(items));
  } catch (_) {}
};

const loadLocalMeta = (): PdfResource[] => {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

export const getCachedPdfResourcesSync = (): PdfResource[] => {
  if (cachedItems) return cachedItems;
  const local = loadLocalMeta();
  if (local.length > 0) cachedItems = local;
  return local;
};

/**
 * Validates and normalizes external PDF / Google Drive URLs.
 * Rejects unsafe protocols (e.g. javascript:).
 */
export const isSafeHttpUrl = (url?: string): boolean => {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\/.+/i.test(trimmed);
};

export const getGoogleDriveFileId = (url: string): string | null => {
  const m1 = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (m1?.[1]) return m1[1];
  const m2 = url.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
  if (m2?.[1]) return m2[1];
  const m3 = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  if (m3?.[1]) return m3[1];
  return null;
};

export const getExternalPreviewUrl = (url: string): string => {
  const clean = url.trim();
  const driveId = getGoogleDriveFileId(clean);
  if (driveId) return `https://drive.google.com/file/d/${driveId}/preview`;
  return clean;
};

export const getExternalDownloadUrl = (url: string): string => {
  const clean = url.trim();
  const driveId = getGoogleDriveFileId(clean);
  if (driveId) return `https://drive.google.com/uc?export=download&id=${driveId}`;
  return clean;
};

export const formatFileSize = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Fetches lightweight PDF library metadata (1 Firestore read).
 */
export const getPdfResources = async (forceRefresh = false): Promise<PdfResource[]> => {
  const now = Date.now();
  if (!forceRefresh && cachedItems && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedItems;
  }

  try {
    const snap = await withTimeout(getDoc(doc(db, META_COLLECTION, META_DOC_ID)), 8000);
    if (snap.exists()) {
      const data = snap.data();
      const list: PdfResource[] = Array.isArray(data?.items)
        ? data.items
            .filter((item: any) => item && item.id && item.title && item.category)
            .sort((a: PdfResource, b: PdfResource) => (b.createdAt || 0) - (a.createdAt || 0))
        : [];
      cachedItems = list;
      lastFetchTime = now;
      saveLocalMeta(list);
      return list;
    }
    cachedItems = [];
    lastFetchTime = now;
    saveLocalMeta([]);
    return [];
  } catch (err) {
    console.warn('Could not load PDF library metadata from cloud, using cache:', err);
    return loadLocalMeta();
  }
};

const writeMetaList = async (items: PdfResource[]): Promise<void> => {
  const sorted = [...items].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const payload = cleanForFirestore({
    items: sorted,
    updatedAt: Date.now(),
  });

  const writeOp = async () => {
    await setDoc(doc(db, META_COLLECTION, META_DOC_ID), payload, { merge: false });
  };

  try {
    await withTimeout(writeOp(), 8000);
  } catch (_) {
    await withTimeout(executeAsAdmin(writeOp), 10000);
  }

  cachedItems = sorted;
  lastFetchTime = Date.now();
  saveLocalMeta(sorted);
};

const readFileAsBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('Could not read PDF file content.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read selected PDF file.'));
    reader.readAsDataURL(file);
  });

const uploadPdfChunks = async (
  pdfId: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<number> => {
  onProgress?.(5);
  const base64 = await readFileAsBase64(file);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += BASE64_CHUNK_SIZE) {
    chunks.push(base64.slice(i, i + BASE64_CHUNK_SIZE));
  }

  for (let i = 0; i < chunks.length; i++) {
    const ref = doc(db, CHUNK_COLLECTION, chunkDocId(pdfId, i));
    const chunkPayload = {
      __kind: 'pdf_chunk',
      pdfId,
      chunkIndex: i,
      totalChunks: chunks.length,
      data: chunks[i],
      updatedAt: Date.now(),
    };

    const writeChunk = async () => {
      await setDoc(ref, chunkPayload);
    };

    try {
      await withTimeout(writeChunk(), 12000);
    } catch (_) {
      await withTimeout(executeAsAdmin(writeChunk), 15000);
    }

    onProgress?.(Math.min(92, Math.round(10 + ((i + 1) / chunks.length) * 82)));
  }

  return chunks.length;
};

const deletePdfChunks = async (pdfId: string, chunkCount: number): Promise<void> => {
  if (!chunkCount || chunkCount <= 0) return;
  for (let i = 0; i < chunkCount; i++) {
    const ref = doc(db, CHUNK_COLLECTION, chunkDocId(pdfId, i));
    try {
      await withTimeout(deleteDoc(ref), 6000);
    } catch (_) {
      try {
        await withTimeout(executeAsAdmin(() => deleteDoc(ref)), 6000);
      } catch (__) {}
    }
  }
  const cachedUrl = blobUrlCache.get(pdfId);
  if (cachedUrl) {
    try { URL.revokeObjectURL(cachedUrl); } catch (_) {}
    blobUrlCache.delete(pdfId);
  }
};

export interface SavePdfInput {
  id?: string;
  title: string;
  category: PdfCategory;
  classLevel: string;
  subject?: string;
  year?: string;
  description?: string;
  sourceType: 'upload' | 'link';
  externalUrl?: string;
  file?: File | null;
  uploadedBy: string;
  onProgress?: (pct: number) => void;
}

/**
 * Adds or updates a PDF resource (either uploaded file chunks or Google Drive / PDF URL).
 */
export const savePdfResource = async (input: SavePdfInput): Promise<PdfResource> => {
  const existingList = await getPdfResources(true);
  const existing = input.id ? existingList.find(item => item.id === input.id) : undefined;
  const pdfId = existing?.id || generateId();

  let fileName = existing?.fileName;
  let fileSize = existing?.fileSize;
  let chunkCount = existing?.chunkCount;
  let externalUrl = input.sourceType === 'link' ? input.externalUrl?.trim() : undefined;

  if (input.sourceType === 'upload') {
    if (input.file) {
      if (input.file.size > MAX_PDF_UPLOAD_BYTES) {
        throw new Error('PDF file exceeds 5 MB direct upload limit. Please use the Google Drive / PDF Link option for larger files.');
      }
      const isPdf =
        input.file.type === 'application/pdf' ||
        input.file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        throw new Error('Please select a valid .pdf file.');
      }

      // Clean up old chunks if replacing an existing uploaded file
      if (existing?.chunkCount && existing.chunkCount > 0) {
        await deletePdfChunks(pdfId, existing.chunkCount);
      }

      chunkCount = await uploadPdfChunks(pdfId, input.file, input.onProgress);
      fileName = input.file.name;
      fileSize = input.file.size;
      externalUrl = undefined;
    } else if (!existing || !existing.chunkCount) {
      throw new Error('Please choose a PDF file to upload.');
    }
  } else {
    if (!isSafeHttpUrl(externalUrl)) {
      throw new Error('Please enter a valid http:// or https:// PDF or Google Drive link.');
    }
    if (existing?.chunkCount && existing.chunkCount > 0) {
      await deletePdfChunks(pdfId, existing.chunkCount);
    }
    chunkCount = undefined;
    fileName = undefined;
    fileSize = undefined;
    input.onProgress?.(60);
  }

  const record: PdfResource = cleanForFirestore({
    id: pdfId,
    title: input.title.trim(),
    category: input.category,
    classLevel: input.classLevel || 'All Classes',
    subject: input.subject?.trim() || '',
    year: input.year?.trim() || '',
    description: input.description?.trim() || '',
    sourceType: input.sourceType,
    externalUrl,
    fileName,
    fileSize,
    chunkCount,
    uploadedBy: existing?.uploadedBy || input.uploadedBy || 'Admin',
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
  });

  const nextList = existing
    ? existingList.map(item => (item.id === pdfId ? record : item))
    : [record, ...existingList];

  await writeMetaList(nextList);
  input.onProgress?.(100);
  return record;
};

/**
 * Deletes a PDF resource and removes all its stored chunks from Firestore.
 */
export const deletePdfResource = async (item: PdfResource): Promise<void> => {
  if (item.sourceType === 'upload' && item.chunkCount && item.chunkCount > 0) {
    await deletePdfChunks(item.id, item.chunkCount);
  }
  const existingList = await getPdfResources(true);
  const nextList = existingList.filter(entry => entry.id !== item.id);
  await writeMetaList(nextList);
};

/**
 * Assembles an uploaded PDF's Firestore chunks into a browser Blob URL (cached in memory per session).
 */
export const getUploadedPdfBlobUrl = async (
  item: PdfResource,
  onProgress?: (pct: number) => void
): Promise<string> => {
  const existingUrl = blobUrlCache.get(item.id);
  if (existingUrl) {
    onProgress?.(100);
    return existingUrl;
  }

  if (!item.chunkCount || item.chunkCount <= 0) {
    throw new Error('This PDF file has no stored data.');
  }

  const base64Parts: string[] = [];
  for (let i = 0; i < item.chunkCount; i++) {
    const ref = doc(db, CHUNK_COLLECTION, chunkDocId(item.id, i));
    const snap = await withTimeout(getDoc(ref), 10000);
    if (!snap.exists()) {
      throw new Error('One or more PDF parts are missing from the server.');
    }
    const chunkData = snap.data()?.data;
    if (typeof chunkData !== 'string') {
      throw new Error('Invalid PDF data encountered.');
    }
    base64Parts.push(chunkData);
    onProgress?.(Math.round(((i + 1) / item.chunkCount) * 90));
  }

  const fullBase64 = base64Parts.join('');
  const binaryStr = atob(fullBase64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const objectUrl = URL.createObjectURL(blob);
  blobUrlCache.set(item.id, objectUrl);
  onProgress?.(100);
  return objectUrl;
};

/**
 * Triggers a clean browser download for either an uploaded PDF or an external link.
 */
export const downloadPdfResource = async (
  item: PdfResource,
  onProgress?: (pct: number) => void
): Promise<void> => {
  if (item.sourceType === 'link' && item.externalUrl) {
    const dlUrl = getExternalDownloadUrl(item.externalUrl);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  const blobUrl = await getUploadedPdfBlobUrl(item, onProgress);
  const safeName = (item.fileName || `${item.title}.pdf`).replace(/[\\/:*?"<>|]+/g, '_');
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};
