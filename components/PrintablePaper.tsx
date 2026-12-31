import React, { useEffect, useMemo, useState, useRef } from 'react';
import { BubbleSheetPosition, InstituteProfile, PaperPatternSection, Question } from '../types';
import { ADMIN_INSTITUTE_NAME } from '../constants';
import { renderFormattedTextWithLatex } from '../services/latexTableRenderer';
import {
  ARABIC_FONT_STACK,
  URDU_FONT_STACK,
  ENGLISH_FONT_STACK,
  isArabicText,
  getRtlFontClass,
  getRtlFontStack,
  getRtlLang
} from '../services/scriptUtils';
import { matchesQuestionType } from '../services/questionTypeService';
import {
  is9thEnglishClass,
  is10thEnglishClass,
  is11thEnglishClass,
  is12thEnglishClass,
  is4thTo8thEnglishClass,
  isMcqSectionType,
  isGroupedSubPartSection,
  applyFixed9thEnglishHeadings,
  applyFixed10thEnglishHeadings,
  apply11thEnglishPreviewAdjustments,
  apply12thEnglishPreviewAdjustments,
  apply4thTo8thEnglishAdjustments
} from '../services/punjabEnglishBoardPatterns';

interface PrintablePaperProps {
  instituteProfile?: InstituteProfile;
  classLevel: string;
  subject: string;
  totalMarks: number;
  sections: PaperPatternSection[];
  questions: Question[];
  layoutMode: 1 | 2 | 3 | 4;
  medium?: 'English' | 'Urdu' | 'Both';
  showAnswerKey?: boolean;
  baseFontSize?: number;
  lineSpacing?: number; // 0-10 scale
  timeAllowed?: string;
  objectiveTime?: string;
  subjectiveTime?: string;
  paperCode?: string;
  chaptersDisplay?: string;
  headerStyle?: 'default' | 'sba' | 'layout3' | 'layout4' | 'layout5' | 'layout6' | 'layout7' | 'layout8';
  pageBreakAfterMCQ?: boolean;
  bubbleSheetPosition?: BubbleSheetPosition;
  watermarkOpacity?: number;
  papersPerSheet?: 1 | 2;
  isPaidUser?: boolean;
  showQuestionBorder?: boolean;
}

declare global {
  interface Window {
    MathJax: any;
  }
}

// Utility to detect if text contains Urdu characters
const isUrduText = (text: string) => /[\u0600-\u06FF]/.test(text || '');

// Utility to render text with support for LaTeX tables (\begin{array}), equations ($...$, $$...$$), *bold*, **bold**, <b>bold</b> and :underline:
const renderFormattedTextBase = (text: string, subject?: string) => renderFormattedTextWithLatex(text, { variant: 'paper', subject });

// Helper to convert numbers to lowercase Roman numerals (e.g., i, ii, iii)
const toRoman = (num: number): string => {
  const romanMap: [string, number][] = [
    ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]
  ];
  let result = '';
  let n = num;
  for (const [str, val] of romanMap) {
    while (n >= val) {
      result += str;
      n -= val;
    }
  }
  return result;
};

// Translate common section headings to Urdu
const translateHeadingToUrdu = (heading: string) => {
  if (!heading) return '';
  const h = heading.toUpperCase().replace(/–/g, '-').trim();
  if (h.includes('SECTION - IV') || h.includes('SECTION IV')) return 'حصہ چہارم';
  if (h.includes('SECTION - III') || h.includes('SECTION III')) return 'حصہ سوم';
  if (h.includes('SECTION - II') || h.includes('SECTION II')) return 'حصہ دوم';
  if (h.includes('SECTION - I') || h.includes('SECTION I')) return 'حصہ اول';
  if (h.includes('SECTION A') || h.includes('SECTION - A') || h === 'PART I' || h === 'PART A') return 'حصہ الف';
  if (h.includes('SECTION B') || h.includes('SECTION - B') || h === 'PART II' || h === 'PART B') return 'حصہ ب';
  if (h.includes('SECTION C') || h.includes('SECTION - C') || h === 'PART III' || h === 'PART C') return 'حصہ ج';
  if (h.includes('SECTION D') || h.includes('SECTION - D') || h === 'PART IV' || h === 'PART D') return 'حصہ د';
  if (h.includes('OBJECTIVE')) return 'معروضی حصہ';
  if (h.includes('SUBJECTIVE')) return 'انشائیہ حصہ';
  return '';
};

const formatPageEndLabel = (pageNum: number): string => {
  if (pageNum === 1) return 'First Page End';
  if (pageNum === 2) return '2nd Page End';
  if (pageNum === 3) return '3rd Page End';
  return `${pageNum}th Page End`;
};

const PageBoundaryBanner: React.FC<{ endedPage: number; nextPage: number; isManual?: boolean }> = ({ endedPage }) => (
  <div className="page-boundary-marker my-2 select-none print:hidden col-span-full w-full flex items-center gap-2" dir="ltr">
    <div className="flex-grow border-t-2 border-dashed border-red-500/70" />
    <span className="px-3 py-0.5 bg-red-50 border border-red-400 text-red-700 rounded text-[10px] font-black uppercase tracking-wider whitespace-nowrap">
      {formatPageEndLabel(endedPage)}
    </span>
    <div className="flex-grow border-t-2 border-dashed border-red-500/70" />
  </div>
);

export const PrintablePaper: React.FC<PrintablePaperProps> = ({
  instituteProfile,
  classLevel,
  subject = '',
  totalMarks,
  sections: rawSections = [],
  questions = [],
  layoutMode,
  medium = 'English',
  showAnswerKey = false,
  baseFontSize = 15,
  lineSpacing = 0,
  timeAllowed = '2:00 Hours',
  objectiveTime = '20 Mins',
  subjectiveTime,
  paperCode,
  chaptersDisplay,
  headerStyle = 'default',
  pageBreakAfterMCQ = false,
  bubbleSheetPosition = 'none',
  watermarkOpacity,
  papersPerSheet = 1,
  isPaidUser = false,
  showQuestionBorder = true
}) => {
  const renderFormattedText = (text: string) => renderFormattedTextBase(text, subject);
  const sections = useMemo(() => {
    if (is9thEnglishClass(classLevel, subject)) {
      return applyFixed9thEnglishHeadings(rawSections);
    }
    if (is10thEnglishClass(classLevel, subject)) {
      return applyFixed10thEnglishHeadings(rawSections);
    }
    if (is11thEnglishClass(classLevel, subject)) {
      return apply11thEnglishPreviewAdjustments(rawSections);
    }
    if (is12thEnglishClass(classLevel, subject)) {
      return apply12thEnglishPreviewAdjustments(rawSections);
    }
    if (is4thTo8thEnglishClass(classLevel, subject)) {
      return apply4thTo8thEnglishAdjustments(rawSections);
    }
    return rawSections;
  }, [classLevel, subject, rawSections]);
  const isTwoPerSheet = papersPerSheet === 2 || layoutMode === 2;
  const isBoardGradeClass = /\b(9|10|11|12)(?:th)?\b/i.test(classLevel || '');
  const isBoardEnglishPaper =
    (isBoardGradeClass || is4thTo8thEnglishClass(classLevel, subject)) &&
    (subject || '').toLowerCase().includes('english');
  const isBoldPromptHeadingType = (typeStr?: string): boolean => {
    const t = (typeStr || '').trim().toLowerCase();
    return (
      t === 'letter' ||
      t === 'application' ||
      t === 'story' ||
      t === 'dialogue' ||
      t === 'summary' ||
      t === 'critical appreciation' ||
      t === 'critical-appreciation'
    );
  };
  const boardMcqCount = useMemo(() => {
    const isEng = (subject || '').toLowerCase().includes('english');
    const is10th = is10thEnglishClass(classLevel, subject);
    const is11th = is11thEnglishClass(classLevel, subject);
    const is12th = is12thEnglishClass(classLevel, subject);
    let count = 0;
    sections.forEach(sec => {
      const secQs = questions.filter(
        q =>
          q.targetSectionId === sec.id ||
          (!q.targetSectionId && matchesQuestionType(q.type, sec.type, isEng, is10th, is11th))
      );
      if (secQs.length === 0) return;
      const isObj =
        isMcqSectionType(sec.type) ||
        matchesQuestionType(sec.type, (is11th || is12th) ? 'MCQs' : 'MCQ', isEng, is10th, is11th) ||
        secQs.some(q => (q.options && q.options.length > 0) || (q.optionsUrdu && q.optionsUrdu.length > 0));
      if (isObj) count += secQs.length;
    });
    return count;
  }, [sections, questions, classLevel, subject]);
  const shouldKeepMcqsOnPage1 = isBoardGradeClass && boardMcqCount > 0 && boardMcqCount <= 30;

  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [mcqFitScale, setMcqFitScale] = useState<number>(1);
  const [pageBreakMap, setPageBreakMap] = useState<Record<string, { endedPage: number; nextPage: number; isManual?: boolean }>>({});
  const [pageSummary, setPageSummary] = useState<{ totalPages: number; lastPageUsedPercent: number }>({ totalPages: 1, lastPageUsedPercent: 45 });
  const [anchorLayouts, setAnchorLayouts] = useState<Record<string, { centerOffset: number; wmSize: number }>>({});
  const [bwLogoUrl, setBwLogoUrl] = useState<string>('');
  const [watermarkLogoUrl, setWatermarkLogoUrl] = useState<string>('');

  // Reset MCQ Page-1 auto-fit scale whenever content or layout parameters change
  useEffect(() => {
    setMcqFitScale(1);
  }, [questions, sections, baseFontSize, lineSpacing, medium, headerStyle, pageBreakAfterMCQ, bubbleSheetPosition, showQuestionBorder, classLevel, subject, isTwoPerSheet]);

  const normalizeWatermarkLevel = (val?: number): number => {
    if (val === undefined || val === null || Number.isNaN(Number(val))) return 3;
    const n = Number(val);
    if (n > 10) {
      return Math.max(0, Math.min(10, Math.round((n - 6) / 2)));
    }
    return Math.max(0, Math.min(10, Math.round(n)));
  };

  const watermarkLevel =
    watermarkOpacity !== undefined
      ? normalizeWatermarkLevel(watermarkOpacity)
      : normalizeWatermarkLevel(instituteProfile?.watermarkOpacity);

  // Level 0 on the control starts at 6% visibility (0.06 opacity) and scales up to Level 10
  const effectiveWatermarkPercent =
    instituteProfile?.showWatermarkOnPapers === false && watermarkOpacity === undefined
      ? 0
      : 6 + watermarkLevel * 2;

  useEffect(() => {
    const rawLogo = instituteProfile?.logoUrl;
    if (!rawLogo) {
      setBwLogoUrl('');
      setWatermarkLogoUrl('');
      return;
    }

    let cancelled = false;
    const img = new Image();
    if (!rawLogo.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = img.naturalWidth || img.width || 240;
        const h = img.naturalHeight || img.height || 240;

        // 1. Header B&W Logo (preserves original background/alpha)
        const c1 = document.createElement('canvas');
        c1.width = w;
        c1.height = h;
        const ctx1 = c1.getContext('2d');
        if (ctx1) {
          ctx1.drawImage(img, 0, 0, w, h);
          const imgData1 = ctx1.getImageData(0, 0, w, h);
          const d1 = imgData1.data;
          for (let i = 0; i < d1.length; i += 4) {
            const gray = Math.round(0.299 * d1[i] + 0.587 * d1[i + 1] + 0.114 * d1[i + 2]);
            d1[i] = gray;
            d1[i + 1] = gray;
            d1[i + 2] = gray;
          }
          ctx1.putImageData(imgData1, 0, 0);
          setBwLogoUrl(c1.toDataURL('image/png'));
        } else {
          setBwLogoUrl(rawLogo);
        }

        // 2. Watermark B&W Logo (also strips pure white backgrounds so JPG logos blend cleanly)
        const c2 = document.createElement('canvas');
        c2.width = w;
        c2.height = h;
        const ctx2 = c2.getContext('2d');
        if (ctx2) {
          ctx2.drawImage(img, 0, 0, w, h);
          const imgData2 = ctx2.getImageData(0, 0, w, h);
          const d2 = imgData2.data;
          for (let i = 0; i < d2.length; i += 4) {
            const gray = Math.round(0.299 * d2[i] + 0.587 * d2[i + 1] + 0.114 * d2[i + 2]);
            d2[i] = gray;
            d2[i + 1] = gray;
            d2[i + 2] = gray;
            if (gray >= 248) {
              d2[i + 3] = 0;
            }
          }
          ctx2.putImageData(imgData2, 0, 0);
          setWatermarkLogoUrl(c2.toDataURL('image/png'));
        } else {
          setWatermarkLogoUrl(rawLogo);
        }
      } catch {
        setBwLogoUrl(rawLogo);
        setWatermarkLogoUrl(rawLogo);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setBwLogoUrl(rawLogo);
        setWatermarkLogoUrl(rawLogo);
      }
    };
    img.src = rawLogo;
    return () => {
      cancelled = true;
    };
  }, [instituteProfile?.logoUrl]);

  const displayLogoUrl = bwLogoUrl || instituteProfile?.logoUrl || '';
  const displayWatermarkUrl = watermarkLogoUrl || displayLogoUrl;

  const measureWatermarkAnchors = React.useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    if (containerRect.width === 0) return;

    const scaleRatio = containerRect.width / (container.offsetWidth || 794);
    const anchorEls = Array.from(container.querySelectorAll('[data-page-anchor]')) as HTMLElement[];
    const boundaryEls = Array.from(container.querySelectorAll('.page-boundary-marker, [data-cut-line="true"]')) as HTMLElement[];
    const boundaryTops = boundaryEls
      .map(b => (b.getBoundingClientRect().top - containerRect.top) / scaleRatio)
      .sort((a, b) => a - b);

    const nextLayouts: Record<string, { centerOffset: number; wmSize: number }> = {};
    for (const anchorEl of anchorEls) {
      const anchorId = anchorEl.getAttribute('data-page-anchor') || '';
      if (!anchorId) continue;
      const anchorTop = (anchorEl.getBoundingClientRect().top - containerRect.top) / scaleRatio;
      const nextBoundaryTop = boundaryTops.find(bt => bt > anchorTop + 40) ?? (containerRect.height / scaleRatio);
      const regionHeight = Math.max(200, nextBoundaryTop - anchorTop);
      const centerOffset = Math.round(regionHeight / 2);
      const wmSize = Math.min(260, Math.max(120, Math.round(regionHeight * 0.42)));
      nextLayouts[anchorId] = { centerOffset, wmSize };
    }

    setAnchorLayouts(prev => {
      const pKeys = Object.keys(prev);
      const nKeys = Object.keys(nextLayouts);
      if (
        pKeys.length === nKeys.length &&
        nKeys.every(
          k =>
            prev[k] &&
            Math.abs(prev[k].centerOffset - nextLayouts[k].centerOffset) <= 3 &&
            Math.abs(prev[k].wmSize - nextLayouts[k].wmSize) <= 3
        )
      ) {
        return prev;
      }
      return nextLayouts;
    });
  }, []);

  useEffect(() => {
    const calculatePagination = () => {
      const container = measureRef.current;
      if (!container) return;

      const containerRect = container.getBoundingClientRect();
      if (containerRect.width === 0) return;

      // Scale-invariant safe A4 printable height (reserves space for top/bottom padding + bottom page-number footer)
      const scaleRatio = containerRect.width / (container.offsetWidth || 794);
      const a4PageHeightPx = (containerRect.width / 794) * 1058;
      const minTopOffsetPx = 40 * scaleRatio;

      // Subtract any screen-only markers or repeated headers if present
      const injectedEls = Array.from(container.querySelectorAll('.page-boundary-marker, .repeated-page-header')) as HTMLElement[];
      const injectedRects = injectedEls.map(m => {
        const r = m.getBoundingClientRect();
        const style = window.getComputedStyle(m);
        const mt = (parseFloat(style.marginTop || '0') || 0) * scaleRatio;
        const mb = (parseFloat(style.marginBottom || '0') || 0) * scaleRatio;
        return {
          top: r.top - containerRect.top,
          totalHeight: r.height + mt + mb
        };
      });

      const getVirtualY = (screenY: number) => {
        let virtualY = screenY;
        for (const m of injectedRects) {
          if (m.top < screenY - 1) {
            virtualY -= m.totalHeight;
          }
        }
        return Math.max(0, virtualY);
      };

      // For 9th, 10th, 11th & 12th class papers, dynamically auto-fit all Objective MCQs onto Page 1
      if (shouldKeepMcqsOnPage1) {
        const mcqItems = Array.from(container.querySelectorAll('[data-mcq-page1-item="true"]')) as HTMLElement[];
        const mcqResizableItems = Array.from(container.querySelectorAll('[data-mcq-page1-resizable="true"]')) as HTMLElement[];
        if (mcqItems.length > 0) {
          let firstMcqTop = Infinity;
          let maxMcqBottom = 0;
          for (const el of mcqResizableItems.length > 0 ? mcqResizableItems : mcqItems) {
            const topY = getVirtualY(el.getBoundingClientRect().top - containerRect.top);
            if (topY < firstMcqTop) firstMcqTop = topY;
          }
          for (const el of mcqItems) {
            const botY = getVirtualY(el.getBoundingClientRect().bottom - containerRect.top);
            if (botY > maxMcqBottom) maxMcqBottom = botY;
          }
          const targetBottomLimit = a4PageHeightPx - 8 * scaleRatio;
          if (maxMcqBottom > targetBottomLimit && mcqFitScale > 0.58) {
            const mcqBlockHeight = Math.max(100, maxMcqBottom - firstMcqTop);
            const availableMcqHeight = Math.max(120, targetBottomLimit - firstMcqTop);
            const ratio = availableMcqHeight / mcqBlockHeight;
            const nextScale = Math.max(
              0.58,
              Math.min(
                Number((mcqFitScale - 0.025).toFixed(3)),
                Number((mcqFitScale * Math.max(0.72, Math.min(0.97, ratio * 0.975))).toFixed(3))
              )
            );
            if (nextScale < mcqFitScale - 0.004) {
              setMcqFitScale(nextScale);
              return;
            }
          }
        }
      }

      const mainHeaderEl = container.querySelector('[data-main-paper-header="true"]') as HTMLElement | null;
      const mainHeaderHeightPx = mainHeaderEl
        ? mainHeaderEl.getBoundingClientRect().height
        : 95 * scaleRatio;
      const repeatedHeaderOffsetPx = pageBreakAfterMCQ ? mainHeaderHeightPx : 0;

      const items = Array.from(container.querySelectorAll('[data-block-id]')) as HTMLElement[];
      const newBreakMap: Record<string, { endedPage: number; nextPage: number; isManual?: boolean }> = {};

      let currentPage = 1;
      let currentPageStartY = 0;
      let maxVirtualBottom = 0;

      for (const item of items) {
        const blockId = item.getAttribute('data-block-id');
        if (!blockId) continue;

        const isManualBreak = item.getAttribute('data-manual-break') === 'true';
        const isPage1McqLocked = shouldKeepMcqsOnPage1 && currentPage === 1 && item.getAttribute('data-mcq-page1-item') === 'true';
        const rect = item.getBoundingClientRect();
        const vTop = getVirtualY(rect.top - containerRect.top);
        let vBottom = getVirtualY(rect.bottom - containerRect.top);

        // If this is the last question of a section with an alternative footer (e.g. Q.8), include the footer height
        const lastSecKey = item.getAttribute('data-last-q-of');
        if (lastSecKey) {
          const secFooterEl = container.querySelector(`[data-section-footer-for="${lastSecKey}"]`) as HTMLElement | null;
          if (secFooterEl) {
            vBottom = Math.max(vBottom, getVirtualY(secFooterEl.getBoundingClientRect().bottom - containerRect.top));
          }
        }

        if (vBottom > maxVirtualBottom) maxVirtualBottom = vBottom;

        // Keep all Page-1 MCQs together on Page 1 for 9th–12th class papers
        if (isPage1McqLocked && !isManualBreak) {
          continue;
        }

        const secKey = item.getAttribute('data-section-header-for');
        if (secKey) {
          const firstQEl = container.querySelector(`[data-first-q-of="${secKey}"]`) as HTMLElement | null;
          const secFooterEl = container.querySelector(`[data-section-footer-for="${secKey}"]`) as HTMLElement | null;
          let checkBottom = firstQEl
            ? Math.max(vBottom, getVirtualY(firstQEl.getBoundingClientRect().bottom - containerRect.top))
            : vBottom;
          if (firstQEl && firstQEl.getAttribute('data-last-q-of') === secKey && secFooterEl) {
            checkBottom = Math.max(checkBottom, getVirtualY(secFooterEl.getBoundingClientRect().bottom - containerRect.top));
          }

          if (isManualBreak) {
            newBreakMap[blockId] = {
              endedPage: currentPage,
              nextPage: currentPage + 1,
              isManual: true
            };
            currentPage += 1;
            currentPageStartY = vTop - repeatedHeaderOffsetPx;
            continue;
          }

          if (checkBottom - currentPageStartY > a4PageHeightPx && vTop - currentPageStartY > minTopOffsetPx) {
            newBreakMap[blockId] = {
              endedPage: currentPage,
              nextPage: currentPage + 1,
              isManual: false
            };
            currentPage += 1;
            currentPageStartY = vTop - repeatedHeaderOffsetPx;
          }
          continue;
        }

        // First question of a section is already checked together with its section header above
        if (item.hasAttribute('data-first-q-of')) {
          continue;
        }

        if (isManualBreak) {
          newBreakMap[blockId] = {
            endedPage: currentPage,
            nextPage: currentPage + 1,
            isManual: true
          };
          currentPage += 1;
          currentPageStartY = vTop - repeatedHeaderOffsetPx;
          continue;
        }

        if (vBottom - currentPageStartY > a4PageHeightPx && vTop - currentPageStartY > minTopOffsetPx) {
          newBreakMap[blockId] = {
            endedPage: currentPage,
            nextPage: currentPage + 1,
            isManual: false
          };
          currentPage += 1;
          currentPageStartY = vTop - repeatedHeaderOffsetPx;
        }
      }

      const lastPageHeight = Math.max(0, maxVirtualBottom - currentPageStartY);
      const usedPercent = Math.min(100, Math.max(5, Math.round((lastPageHeight / a4PageHeightPx) * 100)));

      setPageBreakMap(prev => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(newBreakMap);
        if (
          prevKeys.length === nextKeys.length &&
          prevKeys.every(k => prev[k]?.endedPage === newBreakMap[k]?.endedPage && prev[k]?.isManual === newBreakMap[k]?.isManual)
        ) {
          return prev;
        }
        return newBreakMap;
      });

      setPageSummary(prev => {
        if (prev.totalPages === currentPage && Math.abs(prev.lastPageUsedPercent - usedPercent) <= 1) {
          return prev;
        }
        return { totalPages: currentPage, lastPageUsedPercent: usedPercent };
      });
    };

    const t1 = setTimeout(calculatePagination, 35);
    const t2 = setTimeout(calculatePagination, 180);
    const t3 = setTimeout(calculatePagination, 600);
    window.addEventListener('resize', calculatePagination);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && measureRef.current) {
      observer = new ResizeObserver(() => {
        calculatePagination();
      });
      observer.observe(measureRef.current);
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('resize', calculatePagination);
      if (observer) observer.disconnect();
    };
  }, [questions, sections, baseFontSize, lineSpacing, medium, showAnswerKey, headerStyle, pageBreakAfterMCQ, bubbleSheetPosition, showQuestionBorder, classLevel, subject, timeAllowed, objectiveTime, subjectiveTime, paperCode, isTwoPerSheet, shouldKeepMcqsOnPage1, mcqFitScale]);

  const getLayoutStyles = (mode: number, baseSize: number) => {
    // Flexible baseSize scaling between 8px and 20px
    const safeBaseSize = Math.max(8, Math.min(baseSize || 15, 20));
    const scale = safeBaseSize / 12;

    switch (mode) {
      case 2:
        return {
          headerTitle: '14px',
          headerInfo: '10px',
          sectionTitle: `${Math.round(10 * scale)}px`,
          questionText: `${Math.round(10 * scale)}px`,
          optionText: `${Math.round(9 * scale)}px`,
          spacing: 'space-y-0',
          logoSize: 'w-8 h-8',
          mcqGap: 'gap-y-0',
          optionGrid: 'grid-cols-2 gap-x-6 gap-y-1'
        };
      default:
        return {
          headerTitle: '18px',
          headerInfo: '11px',
          sectionTitle: `${safeBaseSize}px`,
          questionText: `${safeBaseSize}px`,
          optionText: `${Math.round(12 * scale)}px`,
          spacing: 'space-y-0',
          logoSize: 'w-14 h-14',
          mcqGap: 'gap-y-0',
          optionGrid: 'grid-cols-2 gap-x-8 gap-y-1.5'
        };
    }
  };

  const urduFontStack = URDU_FONT_STACK;
  const arabicFontStack = ARABIC_FONT_STACK;
  const englishFontStack = ENGLISH_FONT_STACK;

  const styles = getLayoutStyles(1, baseFontSize);
  const fontFamily = englishFontStack;
  
  // Dynamic Spacing Calculation (-10 to 10 scale, 0 is compact default — NEVER negative margins so questions/lines never overlap)
  const questionPaddingBottom = '0px';
  const questionMarginBottom = lineSpacing > 0
    ? `${(lineSpacing * 1.5).toFixed(1)}px`
    : '0px';

  const subPartMarginBottom = lineSpacing > 0
    ? `${(lineSpacing * 1.0).toFixed(1)}px`
    : '0px';

  const mcqPaddingBottom = '1px';
  const mcqMarginBottom = lineSpacing > 0
    ? `${(lineSpacing * 1.2).toFixed(1)}px`
    : '1px';

  const mcqGapValue = lineSpacing > 0 ? `${(lineSpacing * 0.5).toFixed(1)}px` : '1px';
  const sectionMarginBottom = lineSpacing > 0 ? `${(1.5 + lineSpacing * 1.2).toFixed(1)}px` : '1px';

  const dynamicLineHeight = (lineSpacing >= 0)
    ? (1.18 + lineSpacing * 0.035).toFixed(2)
    : Math.max(1.08, 1.18 + lineSpacing * 0.01).toFixed(2);

  const dynamicUrduLineHeight = (lineSpacing >= 0)
    ? (1.38 + lineSpacing * 0.045).toFixed(2)
    : Math.max(1.24, 1.38 + lineSpacing * 0.012).toFixed(2);

  const dynamicArabicLineHeight = (lineSpacing >= 0)
    ? (1.75 + lineSpacing * 0.05).toFixed(2)
    : Math.max(1.55, 1.75 + lineSpacing * 0.015).toFixed(2);

  const getRtlLineHeight = (txt: string, overrideUrdu?: string) =>
    isArabicText(txt, subject)
      ? (overrideUrdu ? Math.max(Number(overrideUrdu) + 0.3, 1.5).toFixed(2) : dynamicArabicLineHeight)
      : (overrideUrdu || dynamicUrduLineHeight);

  // Adaptive MCQ Page-1 fit typography & spacing (active only when 9th–12th class MCQs need compaction to stay on Page 1)
  const effectiveMcqScale = shouldKeepMcqsOnPage1 ? mcqFitScale : 1;
  const isCompactMcqMode = shouldKeepMcqsOnPage1 && effectiveMcqScale < 0.995;
  const safeBaseSizeNum = Math.max(8, Math.min(baseFontSize || 15, 20));
  const mcqQuestionFontSize = isCompactMcqMode
    ? `${Math.max(8, Number((safeBaseSizeNum * effectiveMcqScale).toFixed(2)))}px`
    : styles.questionText;
  const mcqOptionFontSize = isCompactMcqMode
    ? `${Math.max(7.5, Number((safeBaseSizeNum * effectiveMcqScale * 0.94).toFixed(2)))}px`
    : styles.optionText;
  const mcqLineHeightOverride = isCompactMcqMode
    ? {
        eng: Math.max(1.03, Number(dynamicLineHeight) - (1 - effectiveMcqScale) * 0.5).toFixed(2),
        urdu: Math.max(1.15, Number(dynamicUrduLineHeight) - (1 - effectiveMcqScale) * 0.7).toFixed(2)
      }
    : undefined;
  const effectiveMcqPaddingBottom = isCompactMcqMode ? '0px' : mcqPaddingBottom;
  const effectiveMcqMarginBottom = isCompactMcqMode ? '0px' : mcqMarginBottom;
  const effectiveMcqGapValue = isCompactMcqMode ? '0px' : mcqGapValue;
  const effectiveMcqOptionGrid = isCompactMcqMode ? 'grid-cols-2 gap-x-6 gap-y-0' : styles.optionGrid;

  // CRITICAL: baseDir follows MEDIUM, not SUBJECT. 
  const baseDir = (medium === 'Urdu') ? 'rtl' : 'ltr';

  const cleanText = (val?: string) => (val || '').replace(/\r\n/g, '\n').replace(/\n{2,}/g, '\n').trim();

  const renderQuestionText = (
    q: Question,
    counter?: any,
    textOverride?: string,
    urduOverride?: string,
    hideCounter: boolean = false,
    centerAlign: boolean = false,
    lineHeightOverride?: { eng: string; urdu: string },
    boldHeadingMode: boolean | 'first-line' = false
  ) => {
    const activeEngLH = lineHeightOverride?.eng || dynamicLineHeight;
    const activeUrduLH = lineHeightOverride?.urdu || dynamicUrduLineHeight;
    const rawEngText = cleanText(textOverride || q.text || '');
    const rawUrduText = cleanText(urduOverride || q.textUrdu || '');
    const mainText = rawEngText || rawUrduText;
    const urduText = rawUrduText || rawEngText;
    const isFullBoldHeading = boldHeadingMode === true;
    const renderStyledText = (textVal: string) => {
      if (boldHeadingMode === 'first-line') {
        if (textVal.includes('\n')) {
          const nlIdx = textVal.indexOf('\n');
          const firstLine = textVal.slice(0, nlIdx);
          const rest = textVal.slice(nlIdx);
          return (
            <>
              <span className="font-bold" style={{ fontWeight: 700 }}>{renderFormattedText(firstLine)}</span>
              {renderFormattedText(rest)}
            </>
          );
        }
        return <span className="font-bold" style={{ fontWeight: 700 }}>{renderFormattedText(textVal)}</span>;
      }
      return renderFormattedText(textVal);
    };
    
    const isDualCounter = counter && typeof counter === 'object' && 'eng' in counter && 'urdu' in counter;
    const cEng = isDualCounter ? counter.eng : counter;
    const cUrdu = isDualCounter ? counter.urdu : counter;
    
    const suffixEng = (typeof cEng === 'number') ? '.' : '';
    const suffixUrdu = (typeof cUrdu === 'number') ? '.' : '';
    
    const isParaphrase = q.type === 'Paraphrase' || (q as any).isParaphrase;
    
    let containerClass = "flex gap-1.5 w-full";
    let counterClass = "font-bold whitespace-nowrap text-black shrink-0";

    if (isParaphrase) {
      containerClass += " flex-col items-center text-center";
      counterClass += " mb-0.5";
    } else if (centerAlign) {
      containerClass += " flex-row justify-center items-baseline text-center";
      counterClass += " self-baseline";
    } else {
      containerClass += " items-baseline";
      counterClass += " self-baseline";
    }

    // Forced Urdu/Arabic detection for single medium papers (or Both medium when only RTL question text exists)
    if (
      medium === 'Urdu' ||
      (medium === 'English' && isUrduText(mainText)) ||
      (medium === 'Both' && (!rawEngText || rawEngText === rawUrduText) && isUrduText(urduText))
    ) {
      const displayContent = medium === 'Urdu' ? urduText : mainText;
      const counterHasUrdu = typeof cUrdu === 'string' && isUrduText(cUrdu);
      const displayIsArabic = isArabicText(displayContent, subject);
      const displayFontStack = displayIsArabic ? arabicFontStack : urduFontStack;
      const displayLH = displayIsArabic ? getRtlLineHeight(displayContent, lineHeightOverride?.urdu) : activeUrduLH;
      return (
        <div className={containerClass} style={{ lineHeight: displayLH }} dir="rtl">
          {!hideCounter && (
            <span
              className={counterClass}
              dir="ltr"
              style={{
                fontFamily: counterHasUrdu ? getRtlFontStack(cUrdu as string, subject) : englishFontStack,
                lineHeight: displayLH,
                unicodeBidi: 'isolate'
              }}
            >
              {cUrdu}{suffixUrdu}
            </span>
          )}
          <span
            lang={displayIsArabic ? 'ar' : undefined}
            style={{ fontFamily: displayFontStack, lineHeight: displayLH, fontWeight: isFullBoldHeading ? 700 : undefined }}
            className={`text-black whitespace-pre-wrap block flex-1 min-w-0 ${displayIsArabic ? 'font-arabic' : 'font-urdu'} ${isFullBoldHeading ? 'font-bold' : ''}`}
          >
            {renderStyledText(displayContent)}
          </span>
        </div>
      );
    }
    
    if (medium === 'Both' && rawEngText && rawUrduText && rawEngText !== rawUrduText) {
      const rightIsArabic = isArabicText(rawUrduText, subject);
      const rightFontStack = rightIsArabic ? arabicFontStack : urduFontStack;
      const rightLH = rightIsArabic ? getRtlLineHeight(rawUrduText, lineHeightOverride?.urdu) : activeUrduLH;
      return (
        <div className="grid grid-cols-2 gap-3 w-full items-start" dir="ltr">
          <div className={containerClass} style={{ fontFamily: englishFontStack, lineHeight: activeEngLH }}>
            {!hideCounter && <span className={counterClass} style={{ lineHeight: activeEngLH }}>{cEng}{suffixEng}</span>}
            <span
              className={`text-black whitespace-pre-wrap block flex-1 min-w-0 ${isFullBoldHeading ? 'font-bold' : ''}`}
              style={{ lineHeight: activeEngLH, fontWeight: isFullBoldHeading ? 700 : undefined }}
            >
              {renderStyledText(rawEngText)}
            </span>
          </div>
          <div 
            className={containerClass.replace('flex-row justify-center', 'justify-start')} 
            style={{ fontFamily: rightFontStack, lineHeight: rightLH }} 
            dir="rtl"
          >
            {!hideCounter && <span className={counterClass} dir="ltr" style={{ fontFamily: englishFontStack, lineHeight: rightLH, unicodeBidi: 'isolate' }}>{cUrdu}{suffixUrdu}</span>}
            <span
              lang={rightIsArabic ? 'ar' : undefined}
              className={`text-black whitespace-pre-wrap block flex-1 min-w-0 ${rightIsArabic ? 'font-arabic' : 'font-urdu'} ${isFullBoldHeading ? 'font-bold' : ''}`}
              style={{ fontFamily: rightFontStack, lineHeight: rightLH, fontWeight: isFullBoldHeading ? 700 : undefined }}
            >
              {renderStyledText(rawUrduText)}
            </span>
          </div>
        </div>
      );
    }

    // Default LTR
    return (
      <div className={containerClass} style={{ lineHeight: activeEngLH }} dir="ltr">
        {!hideCounter && <span className={counterClass} style={{ lineHeight: activeEngLH }}>{cEng}{suffixEng}</span>}
        <span 
          style={{ fontFamily: englishFontStack, lineHeight: activeEngLH, fontWeight: (isFullBoldHeading && !isParaphrase) ? 700 : undefined }} 
          className={`text-black flex-1 min-w-0 ${isParaphrase ? 'italic whitespace-pre-line max-w-[80%] border-l border-r border-black/10 px-8 py-1' : `whitespace-pre-wrap block ${isFullBoldHeading ? 'font-bold' : ''}`}`}
        >
          {renderStyledText(mainText)}
        </span>
      </div>
    );
  };

  const getGroupedSubPartQuestions = (section: PaperPatternSection, sectionQuestions: Question[]): Question[][] => {
    const parts = section.subParts || [];
    if (parts.length === 0) return [];
    const isEnglishPaperLocal = (subject || '').toLowerCase().includes('english');
    const partTypes = parts.map(p => (p.type || section.type || '').trim().toLowerCase());
    const allDistinctTypes = new Set(partTypes).size === parts.length;

    const is10thEnglishLocal = is10thEnglishClass(classLevel, subject);
    const is11thEnglishLocal = is11thEnglishClass(classLevel, subject);
    if (allDistinctTypes) {
      return parts.map(part =>
        sectionQuestions.filter(q => matchesQuestionType(q.type, part.type || section.type, isEnglishPaperLocal, is10thEnglishLocal, is11thEnglishLocal))
      );
    }
    let cursor = 0;
    return parts.map(part => {
      const count = Math.max(1, part.questionCount || 1);
      const slice = sectionQuestions.slice(cursor, cursor + count);
      cursor += count;
      return slice;
    });
  };

  const renderInlineTopicsRow = (topicQuestions: Question[], indentClass: string = 'pl-2') => {
    const normalizedItems: string[] = [];
    topicQuestions.forEach(q => {
      let raw = cleanText(q.text || q.textUrdu || '');
      if (!raw) return;
      // Strip redundant instruction prefix if stored inside a single combined Essay/Paragraph/Story entry
      raw = raw.replace(/^\s*write\s+an?\s+(?:essay|paragraph|story)\b[^:\n]*:\s*/i, '').trim();
      if (!raw) return;

      const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length > 1 && lines.every(l => l.length <= 75)) {
        normalizedItems.push(...lines);
      } else {
        normalizedItems.push(raw);
      }
    });

    if (normalizedItems.length === 0) return null;

    // Single combined string that already lists (i) ... (ii) ... inline
    if (normalizedItems.length === 1 && /\((?:i|a|1)\)\s+.+\((?:ii|b|2)\)/i.test(normalizedItems[0])) {
      return (
        <div
          className="w-full text-center text-black px-2"
          dir="ltr"
          style={{ fontSize: styles.questionText, fontFamily: englishFontStack, lineHeight: dynamicLineHeight }}
        >
          {renderFormattedText(normalizedItems[0])}
        </div>
      );
    }

    const hasExplicitPrefix = (str: string) => /^\s*(?:\([a-z0-9ivx]+\)|[a-z0-9ivx]+[.)])\s+/i.test(str);

    return (
      <div
        className="flex flex-wrap items-baseline justify-center gap-x-10 gap-y-1 w-full text-black px-2"
        dir="ltr"
        style={{ fontSize: styles.questionText, fontFamily: englishFontStack, lineHeight: dynamicLineHeight }}
      >
        {normalizedItems.map((topic, tIdx) => (
          <span key={tIdx} className={`inline-flex items-baseline gap-1 ${topic.length <= 48 ? 'whitespace-nowrap' : ''}`}>
            {!hasExplicitPrefix(topic) && (
              <span className="font-bold">({String.fromCharCode(97 + tIdx)})</span>
            )}
            <span>{renderFormattedText(topic)}</span>
          </span>
        ))}
      </div>
    );
  };

  const renderAlternativeFooter = (section: PaperPatternSection) => {
    if (!section.alternativeFooterText) return null;
    const altTextClass = isBoardEnglishPaper ? 'font-bold' : '';
    const altTextStyle = isBoardEnglishPaper ? { fontWeight: 700 as const } : undefined;
    if (section.alternativeFooterHeader) {
      return (
        <div
          className="mt-1.5 pt-1.5 border-t border-dashed border-black/40 text-black"
          dir="ltr"
          style={{ fontSize: styles.questionText, fontFamily: englishFontStack, lineHeight: dynamicLineHeight }}
        >
          <div className="text-center font-bold mb-0.5" style={{ fontWeight: 700 }}>
            {renderFormattedText(section.alternativeFooterHeader)}
          </div>
          <div className="flex gap-1.5 items-baseline">
            {section.alternativeFooterPrefix && (
              <span className="font-bold shrink-0" style={{ fontWeight: 700 }}>{section.alternativeFooterPrefix}</span>
            )}
            <span className={altTextClass} style={altTextStyle}>{renderFormattedText(section.alternativeFooterText)}</span>
          </div>
          {section.alternativeFooterTopic && (
            <div className="text-center font-bold mt-1" style={{ fontWeight: 700 }}>
              {renderFormattedText(section.alternativeFooterTopic)}
            </div>
          )}
        </div>
      );
    }
    return (
      <div
        className="mt-1.5 pt-1.5 border-t border-dashed border-black/40 text-black"
        dir="ltr"
        style={{ fontSize: styles.questionText, fontFamily: englishFontStack, lineHeight: dynamicLineHeight }}
      >
        <div className="flex gap-1.5 items-baseline">
          <span className="font-bold shrink-0" style={{ fontWeight: 700 }}>{section.alternativeFooterPrefix || '(Alternative)'}</span>
          <span className={altTextClass} style={altTextStyle}>{renderFormattedText(section.alternativeFooterText)}</span>
        </div>
        {section.alternativeFooterTopic && (
          <div className="text-center font-bold mt-1" style={{ fontWeight: 700 }}>
            {renderFormattedText(section.alternativeFooterTopic)}
          </div>
        )}
      </div>
    );
  };

  const getNonEmptyOptions = (arr?: string[]): string[] =>
    Array.isArray(arr) ? arr.map(o => cleanText(o || '')).filter(o => o.length > 0) : [];

  const getActiveOptionsForQuestion = (q: Question): string[] => {
    const engOpts = getNonEmptyOptions(q.options);
    const urduOpts = getNonEmptyOptions(q.optionsUrdu);
    if (medium === 'Urdu') {
      return urduOpts.length > 0 ? urduOpts : engOpts;
    }
    if (medium === 'English') {
      return engOpts.length > 0 ? engOpts : urduOpts;
    }
    // medium === 'Both'
    return engOpts.length >= urduOpts.length ? (engOpts.length > 0 ? engOpts : urduOpts) : urduOpts;
  };

  const renderOptionContent = (q: Question, oIdx: number, lineHeightOverride?: { eng: string; urdu: string }) => {
    const activeEngLH = lineHeightOverride?.eng || dynamicLineHeight;
    const activeUrduLH = lineHeightOverride?.urdu || dynamicUrduLineHeight;
    const rawEng = cleanText(q.options?.[oIdx] || '');
    const rawUrdu = cleanText(q.optionsUrdu?.[oIdx] || '');

    if (medium === 'Urdu') {
      const display = rawUrdu || rawEng;
      const hasUrdu = isUrduText(display);
      const isAr = hasUrdu && isArabicText(display, subject);
      return (
        <span
          lang={isAr ? 'ar' : undefined}
          style={{
            fontFamily: hasUrdu ? (isAr ? arabicFontStack : urduFontStack) : englishFontStack,
            lineHeight: hasUrdu ? (isAr ? getRtlLineHeight(display, lineHeightOverride?.urdu) : activeUrduLH) : activeEngLH,
            unicodeBidi: 'isolate'
          }}
          dir={hasUrdu ? 'rtl' : 'ltr'}
          className={`text-black inline-block ${hasUrdu ? `${isAr ? 'font-arabic' : 'font-urdu'} text-right` : 'text-left'} whitespace-pre-wrap`}
        >
          {renderFormattedText(display)}
        </span>
      );
    }

    if (medium === 'English') {
      const display = rawEng || rawUrdu;
      const hasUrdu = isUrduText(display);
      const isAr = hasUrdu && isArabicText(display, subject);
      return (
        <span
          lang={isAr ? 'ar' : undefined}
          style={{
            fontFamily: hasUrdu ? (isAr ? arabicFontStack : urduFontStack) : englishFontStack,
            lineHeight: hasUrdu ? (isAr ? getRtlLineHeight(display, lineHeightOverride?.urdu) : activeUrduLH) : activeEngLH,
            unicodeBidi: 'isolate'
          }}
          dir={hasUrdu ? 'rtl' : 'ltr'}
          className={`text-black inline-block ${hasUrdu ? `${isAr ? 'font-arabic' : 'font-urdu'} text-right` : 'text-left'} whitespace-pre-wrap`}
        >
          {renderFormattedText(display)}
        </span>
      );
    }

    // medium === 'Both'
    if (rawEng && rawUrdu && rawEng !== rawUrdu) {
      const hasUrduOpt = isUrduText(rawUrdu);
      const isArOpt = hasUrduOpt && isArabicText(rawUrdu, subject);
      const hasUrduInEng = isUrduText(rawEng);
      const isArEng = hasUrduInEng && isArabicText(rawEng, subject);
      return (
        <div className="inline-flex items-baseline gap-6" dir="ltr">
          <span
            lang={isArEng ? 'ar' : undefined}
            className={`text-left text-black whitespace-pre-wrap inline-block ${hasUrduInEng ? (isArEng ? 'font-arabic' : 'font-urdu') : ''}`}
            style={{
              fontFamily: hasUrduInEng ? (isArEng ? arabicFontStack : urduFontStack) : englishFontStack,
              lineHeight: hasUrduInEng ? (isArEng ? getRtlLineHeight(rawEng, lineHeightOverride?.urdu) : activeUrduLH) : activeEngLH,
              unicodeBidi: 'isolate'
            }}
            dir={hasUrduInEng ? 'rtl' : 'ltr'}
          >
            {renderFormattedText(rawEng)}
          </span>
          <span
            lang={isArOpt ? 'ar' : undefined}
            className={`text-right text-[0.9em] text-black whitespace-pre-wrap inline-block ${hasUrduOpt ? (isArOpt ? 'font-arabic' : 'font-urdu') : ''}`}
            style={{
              fontFamily: hasUrduOpt ? (isArOpt ? arabicFontStack : urduFontStack) : englishFontStack,
              lineHeight: hasUrduOpt ? (isArOpt ? getRtlLineHeight(rawUrdu, lineHeightOverride?.urdu) : activeUrduLH) : activeEngLH,
              unicodeBidi: 'isolate'
            }}
            dir={hasUrduOpt ? 'rtl' : 'ltr'}
          >
            {renderFormattedText(rawUrdu)}
          </span>
        </div>
      );
    }

    const singleDisplay = rawEng || rawUrdu;
    const singleHasUrdu = isUrduText(singleDisplay);
    const singleIsAr = singleHasUrdu && isArabicText(singleDisplay, subject);
    return (
      <span
        lang={singleIsAr ? 'ar' : undefined}
        style={{
          fontFamily: singleHasUrdu ? (singleIsAr ? arabicFontStack : urduFontStack) : englishFontStack,
          lineHeight: singleHasUrdu ? (singleIsAr ? getRtlLineHeight(singleDisplay, lineHeightOverride?.urdu) : activeUrduLH) : activeEngLH,
          unicodeBidi: 'isolate'
        }}
        dir={singleHasUrdu ? 'rtl' : 'ltr'}
        className={`text-black inline-block ${singleHasUrdu ? `${singleIsAr ? 'font-arabic' : 'font-urdu'} text-right` : 'text-left'} whitespace-pre-wrap`}
      >
        {renderFormattedText(singleDisplay)}
      </span>
    );
  };

  // Helper to generate marks calculation string
  const getMarksCalc = (section: PaperPatternSection, isUrduLayout: boolean) => {
    if (section.hideSectionMarks) return '';
    const total = section.attemptCount * section.marksPerQuestion;
    if (isUrduLayout) {
      return `(${total} = ${section.marksPerQuestion} × ${section.attemptCount})`;
    }
    return `(${section.attemptCount} x ${section.marksPerQuestion} = ${total})`;
  };

  const hasQuestions = questions && questions.length > 0;

  // Collect ordered MCQ questions and locate first/last MCQ sections (matching exact type aliases & MCQ options)
  const isEnglishPaperRoot = (subject || '').toLowerCase().includes('english');
  const is10thEnglishRoot = is10thEnglishClass(classLevel, subject);
  const is11thEnglishRoot = is11thEnglishClass(classLevel, subject);
  const is12thEnglishRoot = is12thEnglishClass(classLevel, subject);
  const getSectionQuestionsRoot = (sec: PaperPatternSection): Question[] =>
    questions.filter(
      q =>
        q.targetSectionId === sec.id ||
        (!q.targetSectionId && matchesQuestionType(q.type, sec.type, isEnglishPaperRoot, is10thEnglishRoot, is11thEnglishRoot))
    );
  const isObjectiveSectionRoot = (sec: PaperPatternSection, secQs: Question[]): boolean =>
    isMcqSectionType(sec.type) ||
    matchesQuestionType(sec.type, (is11thEnglishRoot || is12thEnglishRoot) ? 'MCQs' : 'MCQ', isEnglishPaperRoot, is10thEnglishRoot, is11thEnglishRoot) ||
    secQs.some(q => (q.options && q.options.length > 0) || (q.optionsUrdu && q.optionsUrdu.length > 0));

  let firstMCQSectionId: string | null = null;
  let lastMCQSectionId: string | null = null;
  const orderedMCQQuestions: Question[] = [];
  sections.forEach(sec => {
    const secQs = getSectionQuestionsRoot(sec);
    if (secQs.length === 0) return;
    if (!isObjectiveSectionRoot(sec, secQs)) return;
    if (!firstMCQSectionId) firstMCQSectionId = sec.id;
    lastMCQSectionId = sec.id;

    if (sec.subParts && sec.subParts.length > 0) {
      sec.subParts.forEach((part, pIdx) => {
        const start = sec.subParts!.slice(0, pIdx).reduce((sAcc, p) => sAcc + (p.questionCount || 0), 0);
        const partQs = secQs.slice(start, start + (part.questionCount || 0));
        orderedMCQQuestions.push(...partQs);
      });
    } else {
      orderedMCQQuestions.push(...secQs);
    }
  });
  const totalMCQCount = orderedMCQQuestions.length;

  // Determine if there is any MCQ section with questions
  const hasMCQWithQuestions = totalMCQCount > 0;

  const getCorrectBubbleLetter = (q: Question): 'A' | 'B' | 'C' | 'D' | null => {
    const raw = (q.correctAnswer || (q as any).answer || '').toString().trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (['A', 'B', 'C', 'D'].includes(upper)) return upper as 'A' | 'B' | 'C' | 'D';
    const parenMatch = upper.match(/^[\(\[\s]*([ABCD])[\)\]\.\:\-\s]*$/);
    if (parenMatch) return parenMatch[1] as 'A' | 'B' | 'C' | 'D';
    const optMatch = upper.match(/^(?:OPTION|OPT|ANS|ANSWER)\s*[\(\[\:\-\s]*([ABCD])[\)\]\.\s]*$/);
    if (optMatch) return optMatch[1] as 'A' | 'B' | 'C' | 'D';
    if (['1', '2', '3', '4'].includes(raw)) {
      return (['A', 'B', 'C', 'D'][parseInt(raw, 10) - 1]) as 'A' | 'B' | 'C' | 'D';
    }
    const urduMap: Record<string, 'A' | 'B' | 'C' | 'D'> = {
      'الف': 'A',
      'ا': 'A',
      'ب': 'B',
      'ج': 'C',
      'د': 'D'
    };
    const cleanUrdu = raw.replace(/[\(\)\[\]\.\-\s]/g, '');
    if (urduMap[cleanUrdu]) return urduMap[cleanUrdu];
    const norm = raw.toLowerCase();
    if (q.options && q.options.length > 0) {
      const idx = q.options.findIndex(o => (o || '').trim().toLowerCase() === norm);
      if (idx >= 0 && idx < 4) return (['A', 'B', 'C', 'D'][idx]) as 'A' | 'B' | 'C' | 'D';
    }
    if (q.optionsUrdu && q.optionsUrdu.length > 0) {
      const idx = q.optionsUrdu.findIndex(o => (o || '').trim().toLowerCase() === norm);
      if (idx >= 0 && idx < 4) return (['A', 'B', 'C', 'D'][idx]) as 'A' | 'B' | 'C' | 'D';
    }
    return null;
  };

  // Find the first Subjective (non-MCQ) section that has questions and occurs after an Objective (MCQ) section
  let firstSubjectiveSectionId: string | null = null;
  if (hasMCQWithQuestions) {
    let foundMCQ = false;
    for (const s of sections) {
      const secQs = getSectionQuestionsRoot(s);
      if (secQs.length === 0) continue;
      const isObj = isObjectiveSectionRoot(s, secQs);
      if (isObj) {
        foundMCQ = true;
      } else if (foundMCQ && !isObj) {
        firstSubjectiveSectionId = s.id;
        break;
      }
    }
  }

  const renderPageWatermark = (anchorId: string) => {
    if (!displayWatermarkUrl || effectiveWatermarkPercent <= 0) return null;
    const layout = anchorLayouts[anchorId];
    const wmSize = layout?.wmSize ?? (isTwoPerSheet ? 160 : 230);
    const centerOffset = layout?.centerOffset ?? (isTwoPerSheet ? 220 : 440);
    const isSamePageHalfSheet = isTwoPerSheet && !pageBreakMap['copy2-root-start'];

    return (
      <div
        data-page-anchor={anchorId}
        className="relative w-full h-0 overflow-visible pointer-events-none select-none z-0"
        dir="ltr"
        aria-hidden="true"
      >
        <div
          style={{
            position: 'absolute',
            top: `${centerOffset}px`,
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: `${wmSize}px`,
            height: `${wmSize}px`,
            opacity: effectiveWatermarkPercent / 100,
            pointerEvents: 'none'
          }}
          className={`flex items-center justify-center ${isSamePageHalfSheet ? 'watermark-half-page' : 'watermark-full-page'}`}
        >
          <img
            src={displayWatermarkUrl}
            alt=""
            className="w-full h-full object-contain grayscale"
            style={{ filter: 'grayscale(100%)' }}
          />
        </div>
      </div>
    );
  };

  const renderInstituteHeadingText = (rawName: string | undefined, fallback: string) => {
    const value = rawName || fallback;
    if (value.trim().toLowerCase() === ADMIN_INSTITUTE_NAME.toLowerCase()) {
      return <span className="normal-case">{ADMIN_INSTITUTE_NAME}</span>;
    }
    return value;
  };

  const renderPaperHeader = (partType?: 'objective' | 'subjective') => {
    const showLogo = Boolean(displayLogoUrl && instituteProfile?.showLogoOnPapers);
    const resolvedHeaderTime = pageBreakAfterMCQ
      ? partType === 'subjective'
        ? (subjectiveTime || timeAllowed)
        : partType === 'objective'
          ? (objectiveTime || '20 Mins')
          : timeAllowed
      : timeAllowed;
    const partLabel = pageBreakAfterMCQ
      ? partType === 'objective'
        ? 'Objective'
        : partType === 'subjective'
          ? 'Subjective'
          : 'Subjective'
      : 'Subjective';

    if (headerStyle === 'sba') {
      return (
        <div className="border border-black p-1.5 mb-2 relative z-10" style={{ borderColor: '#000000', fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
          <div className="flex items-start justify-between border-b border-black pb-1.5 mb-1.5">
            {showLogo ? (
              <div className="w-16 h-16 flex-shrink-0 border border-black p-0.5 bg-white">
                <img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-full h-full object-contain grayscale" />
              </div>
            ) : (
              <div className="w-16 h-16 flex-shrink-0 invisible" />
            )}
            <div className="flex-grow text-center px-2 flex flex-col justify-center items-center" style={{ lineHeight: '1.3' }}>
              <h1 style={{ fontSize: '15px' }} className="font-bold uppercase text-black m-0">School Base Assessment (SBA)</h1>
              <h2 style={{ fontSize: '14px' }} className="font-bold text-black mt-0.5 m-0">GRADE-{classLevel.replace(/\D/g,'') || '8'}</h2>
              <h2 style={{ fontSize: '14px' }} className="font-bold text-black uppercase mt-0.5 m-0">SUBJECT: {subject}</h2>
              <p style={{ fontSize: '11px' }} className="font-bold mt-0.5 mb-0 text-black">
                [{sections.map((s, i) => `Part ${String.fromCharCode(65+i)}: ${s.attemptCount * s.marksPerQuestion} Marks`).join(' ')} Total: {totalMarks} Marks{pageBreakAfterMCQ ? ` • Time: ${resolvedHeaderTime}` : ''}]
              </p>
            </div>
            <div className="w-16 h-16 flex-shrink-0 flex flex-col justify-between">
               <div className="w-14 h-14 border border-black p-0.5 ml-auto"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkAQMAAABKLAcXAAAABlBMVEX///8AAABVwtN+AAAACXBIWXMAAA7EAAAOxAGVKw4bAAABPElEQVQ4jZXUMY6EIBQG4Ecs7OACRq9BYeKVsNtK6KabuRLJFF7DiRfAjsLw73Nnd7NTLCNUfomE5/sfEr0sCwhP3Zw6YMnKUK3ugbc0JPIacRFwDz81w1YodXcimjOi3iaa3oork72C/63zpPjbZW8e8/WnE//q2ca2Tn+aekYWF+wm6XGdZV5qoY1zQOgiV5bTuD9zEGvkE85LwW2cw5G0zIuPEndH2lRzyMuu7shhAI7KCsQzsSvMVxoCZcWjg90KLysvSzQCmzeLJqpDXlMVQ8+PqYs8SzmZxgqEVqtd874C0QcNLtVYtMxrXGpZuS4qRJ66nHhJso8oaSjS11yrVKfm2ev/xXeFE2tpIm5UgY5bvBvghpjey3NuoZqxvNUx/lzh975zOv5Z4O7eVsi8+H1Wqw3pUKKX9QnB/E40GAtouwAAAABJRU5ErkJggg==" alt="QR Code" className="w-full h-full object-contain" /></div>
            </div>
          </div>
          
          <div style={{ fontSize: '12px', lineHeight: '1.4' }} className="flex flex-col gap-1.5 font-bold px-1 text-black">
            <div className="flex items-end gap-2">
              <span className="whitespace-nowrap shrink-0">School Name:</span>
              <div className="flex-grow border-b border-black text-left pb-0.5 min-h-[18px]">{instituteProfile?.instituteName || ""}</div>
            </div>
            <div className="flex items-end gap-3">
              <span className="whitespace-nowrap shrink-0">Student Name :</span>
              <div className="flex-grow border-b border-black min-h-[16px]"></div>
              <span className="whitespace-nowrap shrink-0">Roll Number :</span>
              <div className="w-28 border-b border-black min-h-[16px]"></div>
              <span className="whitespace-nowrap shrink-0">Section :</span>
              <div className="w-24 border-b border-black min-h-[16px]"></div>
            </div>
          </div>
        </div>
      );
    }

    if (headerStyle === 'layout3') {
      return (
        <div className="mb-2 relative z-10" style={{ fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
          <div className="flex items-center justify-center mb-1.5 text-black border-b-[3px] border-black pb-1.5 gap-4">
             {showLogo && (
                <div className="w-20 h-12 flex-shrink-0"><img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-full h-full object-contain grayscale" /></div>
             )}
             <h1 style={{ fontSize: '22px', lineHeight: '1.2' }} className="font-black uppercase tracking-tighter m-0">{renderInstituteHeadingText(instituteProfile?.instituteName, "STEP ACADEMY")}</h1>
          </div>
          
          <table className="w-full border-collapse border border-black text-black" style={{ fontSize: '11px', lineHeight: '1.35' }}>
            <tbody>
              <tr>
                <td className="border border-black font-bold p-1 bg-black/5 w-16">Name</td>
                <td colSpan={2} className="border border-black p-1 w-1/3"></td>
                <td className="border border-black font-bold p-1 bg-black/5 w-16">Batch</td>
                <td className="border border-black p-1"></td>
                <td className="border border-black font-bold p-1 bg-black/5 w-16">Date</td>
                <td colSpan={2} className="border border-black p-1 w-24"></td>
              </tr>
              <tr>
                <td className="border border-black font-bold p-1 bg-black/5">Class</td>
                <td className="border border-black p-1 font-bold text-center">{classLevel}</td>
                <td className="border border-black font-bold p-1 bg-black/5 text-center w-16">Roll #</td>
                <td className="border border-black p-1"></td>
                <td className="border border-black font-bold p-1 bg-black/5">Subject</td>
                <td className="border border-black p-1 font-bold text-center uppercase">{subject}</td>
                <td className="border border-black font-bold p-1 bg-black/5">T. Marks</td>
                <td className="border border-black p-1 font-bold text-center">{totalMarks}</td>
              </tr>
              <tr>
                <td className="border border-black font-bold p-1 bg-black/5">Syllabus</td>
                <td colSpan={5} className="border border-black p-1">{chaptersDisplay || ''}</td>
                <td className="border border-black font-bold p-1 bg-black/5">Time</td>
                <td className="border border-black p-1 font-bold text-center">{resolvedHeaderTime}</td>
              </tr>
            </tbody>
          </table>
        </div>
      );
    }

    if (headerStyle === 'layout4') {
      return (
        <div className="border-[1.5px] border-black mb-2 relative z-10" style={{ fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
          <div className="text-center text-black border-b-[1.5px] border-black p-1.5">
            <h1 style={{ fontSize: '18px', lineHeight: '1.25' }} className="font-black uppercase m-0">{renderInstituteHeadingText(instituteProfile?.instituteName, "APLUS ACADEMY")}</h1>
            <p style={{ fontSize: '10px', lineHeight: '1.3' }} className="font-bold m-0 mt-0.5">{instituteProfile?.address || ""}</p>
          </div>
          
          <div className="flex">
            <div className="w-[35%] flex flex-col border-r-[1.5px] border-black">
              <div className="flex border-b-[1.5px] border-black h-1/3">
                <div className="w-1/2 p-1 font-bold text-[11px] border-r-[1.5px] border-black flex items-center text-black">Student Name:</div>
                <div className="w-1/2 p-1"></div>
              </div>
              <div className="flex border-b-[1.5px] border-black h-1/3">
                <div className="w-1/2 p-1 font-bold text-[11px] border-r-[1.5px] border-black flex items-center text-black">Paper Type:</div>
                <div className="w-1/2 p-1 text-[10px] font-bold flex items-center text-black">{partLabel}</div>
              </div>
              <div className="flex h-1/3">
                <div className="w-1/2 p-1 font-bold text-[11px] border-r-[1.5px] border-black flex items-center text-black">Time:</div>
                <div className="w-1/2 p-1 text-[10px] font-bold flex items-center text-black">{resolvedHeaderTime}</div>
              </div>
            </div>
            
            <div className="w-[30%] flex items-center justify-center border-r-[1.5px] border-black p-1">
               {showLogo ? (
                  <img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-16 h-16 object-contain grayscale" />
               ) : (
                  <div className="text-[10px] font-bold text-black/30">LOGO</div>
               )}
            </div>
            
            <div className="w-[35%] flex flex-col">
              <div className="flex border-b-[1.5px] border-black h-1/3">
                <div className="w-[45%] p-1 font-bold text-[11px] border-r-[1.5px] border-black flex items-center text-black">Class:</div>
                <div className="w-[55%] p-1 text-[11px] font-bold flex items-center text-black pl-2">{classLevel}</div>
              </div>
              <div className="flex border-b-[1.5px] border-black h-1/3">
                <div className="w-[45%] p-1 font-bold text-[11px] border-r-[1.5px] border-black flex items-center text-black">Subject:</div>
                <div className="w-[55%] p-1 text-[11px] font-bold flex items-center text-black pl-2">{subject}</div>
              </div>
              <div className="flex h-1/3">
                <div className="w-[45%] p-1 font-bold text-[10px] leading-tight border-r-[1.5px] border-black flex items-center text-black">Maximum Marks:</div>
                <div className="w-[55%] p-1 text-[11px] font-bold flex items-center text-black pl-2">{totalMarks}</div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (headerStyle === 'layout5') {
      return (
        <div className="border border-black mb-2 relative z-10" style={{ fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
           <div className="flex border-b border-black">
              <div className="w-[20%] p-1.5 flex items-center justify-center border-r border-black">
                 {showLogo ? (
                    <img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-16 h-12 object-contain grayscale" />
                 ) : (
                    <div className="text-[10px] font-bold text-black/30">LOGO</div>
                 )}
              </div>
              <div className="w-[80%] text-center p-1.5 flex flex-col justify-center items-center text-black">
                 <h1 style={{ fontSize: '18px', lineHeight: '1.25' }} className="font-bold m-0">{instituteProfile?.instituteName || "ACADEMY NAME"}</h1>
                 <p style={{ fontSize: '10px', lineHeight: '1.3' }} className="font-bold m-0 mt-0.5">{instituteProfile?.address || ""}</p>
                 {instituteProfile?.showContactOnPapers && <p style={{ fontSize: '10px', lineHeight: '1.3' }} className="font-bold m-0">{instituteProfile?.contactNumber}</p>}
              </div>
           </div>
           
           <table className="w-full border-collapse text-black" style={{ fontSize: '11px', lineHeight: '1.35' }}>
              <tbody>
                 <tr className="border-b border-black">
                    <td className="p-1 border-r border-black w-1/4">Name:</td>
                    <td className="p-1 border-r border-black w-1/4">Roll:</td>
                    <td className="p-1 border-r border-black w-1/4">Section:</td>
                    <td className="p-1 w-1/4">Time: <span className="font-bold ml-1">{resolvedHeaderTime}</span></td>
                 </tr>
                 <tr>
                    <td className="p-1 border-r border-black w-1/4">Date:</td>
                    <td className="p-1 border-r border-black w-1/4">Paper: <span className="font-bold ml-1">{subject}</span></td>
                    <td className="p-1 border-r border-black w-1/4">Syllabus:</td>
                    <td className="p-1 w-1/4">Obt Marks:</td>
                 </tr>
              </tbody>
           </table>
        </div>
      );
    }

    if (headerStyle === 'layout6') {
      return (
        <div className="border-[2px] border-black p-2 mb-2 relative z-10" style={{ fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
           <div className="flex items-center justify-center mb-1.5 text-black pb-1 gap-4">
              {showLogo && (
                 <div className="w-16 h-16 flex-shrink-0 border border-black p-1"><img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-full h-full object-contain grayscale" /></div>
              )}
              <div className="flex flex-col items-center">
                 <h1 style={{ fontSize: '20px', lineHeight: '1.2' }} className="font-black uppercase m-0 tracking-wider">{renderInstituteHeadingText(instituteProfile?.instituteName, "INSTITUTE NAME")}</h1>
                 <p style={{ fontSize: '11px', lineHeight: '1.3' }} className="font-bold m-0 mt-1">{instituteProfile?.address || ""}</p>
              </div>
           </div>
           <div style={{ fontSize: '11px', lineHeight: '1.35' }} className="flex justify-between border-t-[2px] border-black pt-1.5 font-bold text-black uppercase">
              <span>Class: {classLevel}</span>
              <span>Subject: {subject}</span>
              <span>Time: {resolvedHeaderTime}</span>
              <span>Marks: {totalMarks}</span>
           </div>
        </div>
      );
    }

    if (headerStyle === 'layout7') {
      return (
        <div className="mb-2 relative z-10" style={{ fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
           <div className="flex justify-between items-end border-b-2 border-black pb-1.5 text-black">
              <div className="flex flex-col">
                 <h1 style={{ fontSize: '22px', lineHeight: '1.2' }} className="font-black uppercase m-0">{renderInstituteHeadingText(instituteProfile?.instituteName, "ACADEMY NAME")}</h1>
                 <p style={{ fontSize: '12px', lineHeight: '1.3' }} className="font-bold m-0 mt-1 tracking-wide">{instituteProfile?.address || "Address of the institute"}</p>
              </div>
              {showLogo && (
                 <div className="w-14 h-14 flex-shrink-0"><img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-full h-full object-contain grayscale" /></div>
              )}
           </div>
           <div style={{ fontSize: '12px', lineHeight: '1.4' }} className="grid grid-cols-[auto_1fr_auto_1fr] gap-x-4 gap-y-2 pt-2 font-bold text-black items-end">
              <div>Name:</div><div className="border-b border-black min-h-[18px]"></div>
              <div>Class:</div><div className="border-b border-black flex items-center pb-0.5 min-h-[18px]">{classLevel}</div>
              <div>Subject:</div><div className="border-b border-black flex items-center uppercase pb-0.5 min-h-[18px]">{subject}</div>
              <div>{pageBreakAfterMCQ ? 'Time:' : 'Date:'}</div><div className="border-b border-black flex items-center pb-0.5 min-h-[18px]">{pageBreakAfterMCQ ? resolvedHeaderTime : ''}</div>
           </div>
        </div>
      );
    }

    if (headerStyle === 'layout8') {
      return (
        <div className="mb-3 relative z-10 border border-black rounded-xl overflow-hidden" style={{ fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
           <div className="bg-black text-white p-2 flex justify-between items-center">
              <div className="flex flex-col">
                 <h1 style={{ fontSize: '18px', lineHeight: '1.2' }} className="font-black uppercase m-0">{renderInstituteHeadingText(instituteProfile?.instituteName, "INSTITUTE")}</h1>
                 <p style={{ fontSize: '9px', lineHeight: '1.3' }} className="font-normal m-0 mt-0.5">{instituteProfile?.address || "Campus Address"}</p>
              </div>
              <div className="text-right flex flex-col">
                 <span style={{ fontSize: '14px', lineHeight: '1.25' }} className="font-bold uppercase">{subject}</span>
                 <span style={{ fontSize: '10px', lineHeight: '1.3' }}>Max Marks: {totalMarks} • Time: {resolvedHeaderTime}</span>
              </div>
           </div>
           <div style={{ fontSize: '11px', lineHeight: '1.35' }} className="p-2 bg-white text-black flex justify-between items-end font-bold">
              <span className="flex-1 flex items-end gap-2">Name: <span className="border-b border-black flex-1 mr-4 min-h-[16px]"></span></span>
              <span>Class: {classLevel}</span>
           </div>
        </div>
      );
    }

    return (
      <div className="border-b-2 pb-1 mb-1 z-10 relative print:mt-0" style={{ borderColor: '#000000', fontFamily: englishFontStack, lineHeight: '1.35' }} dir="ltr">
        <div className="flex items-center justify-between mb-1">
          {showLogo ? (
            <div className={`${styles.logoSize} flex-shrink-0`}><img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-full h-full object-contain grayscale" /></div>
          ) : (
            <div className={`${styles.logoSize} flex-shrink-0 invisible`} />
          )}
          <div className="flex-grow text-center px-1">
            <h1 style={{ fontSize: styles.headerTitle, lineHeight: '1.25' }} className="font-bold uppercase tracking-tight mb-0.5 text-black">{renderInstituteHeadingText(instituteProfile?.instituteName, "INSTITUTE NAME")}</h1>
            <p style={{ fontSize: styles.headerInfo, lineHeight: '1.3' }} className="flex items-center justify-center gap-2 opacity-80 text-black">
              <span>{instituteProfile?.address}</span>
              {instituteProfile?.showContactOnPapers && <><span className="opacity-30">|</span><span className="font-semibold">{instituteProfile?.contactNumber}</span></>}
            </p>
          </div>
          <div className={`${styles.logoSize} flex-shrink-0 invisible`} aria-hidden="true" />
        </div>
        
        <div style={{ fontSize: styles.headerInfo, borderTop: '1px solid #000000', lineHeight: '1.35' }} className="flex justify-between items-center font-bold py-1 px-1 uppercase tracking-tighter text-black">
          <span>Class: <span className="font-normal">{classLevel}</span></span>
          <span>Subject: <span className="font-normal">{subject}</span></span>
          <span>Time: <span className="font-normal">{resolvedHeaderTime}</span></span>
          <div className="flex gap-2 items-center">
            <span>Total Marks: <span className="font-normal">{totalMarks}</span></span>
            {paperCode && <span>Paper Code: <span className="font-bold border-2 px-1 py-0 rounded ml-0.5" style={{ borderColor: '#000000' }}>{paperCode}</span></span>}
          </div>
        </div>
        
        <div style={{ fontSize: styles.headerInfo, borderTop: '1px solid #000000', lineHeight: '1.35' }} className="flex justify-between items-center font-bold pt-1 px-1 text-black">
          <span>Student: __________________________</span>
          <div className="flex gap-4">
            <span>Roll No: ________</span>
            {chaptersDisplay && <span>CH: <span className="font-normal">{chaptersDisplay}</span></span>}
          </div>
        </div>
      </div>
    );
  };

  const renderBubbleSheetBox = (blockId: string) => {
    if (!hasMCQWithQuestions || totalMCQCount <= 0 || bubbleSheetPosition === 'none') return null;

    const colCount =
      totalMCQCount <= 6
        ? Math.max(totalMCQCount, 6)
        : totalMCQCount === 12
        ? 6
        : 7;

    const isBelowBubblePage1 = shouldKeepMcqsOnPage1 && blockId.endsWith('mcq-bubble-sheet-below');
    const compactBubble = isCompactMcqMode && !blockId.endsWith('mcq-bubble-sheet-end');

    return (
      <div
        data-block-id={blockId}
        data-mcq-page1-item={isBelowBubblePage1 ? 'true' : undefined}
        dir="ltr"
        style={{ fontFamily: englishFontStack, lineHeight: '1.2' }}
        className={`border-[1.5px] border-black rounded-sm px-1.5 ${compactBubble ? 'py-0.5 my-0.5' : 'py-1 my-1'} bg-white text-black break-inside-avoid`}
      >
        <div className={`flex items-center justify-between border-b border-black ${compactBubble ? 'pb-0.5 mb-0.5' : 'pb-0.5 mb-1'} gap-2`}>
          <div className="flex items-center gap-2">
            <span className="font-black uppercase tracking-wider text-[10px] text-black">
              BUBBLE SHEET (MCQs: 1–{totalMCQCount})
            </span>
            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-black">
              <span>Correct:</span>
              <svg width="11" height="11" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
                <circle cx="6" cy="6" r="5" fill="#000000" stroke="#000000" strokeWidth="1" />
              </svg>
            </span>
          </div>
          {medium === 'Urdu' || medium === 'Both' ? (
            <span
              dir="rtl"
              style={{ fontFamily: urduFontStack, lineHeight: '1.35' }}
              className="text-[11px] font-bold text-black text-right"
            >
              درست جواب کے دائرے کو نیلے یا کالے پین سے مکمل پر کریں۔
            </span>
          ) : (
            <span className="text-[9px] font-bold text-black">
              Fill the correct circle completely with blue or black ink.
            </span>
          )}
        </div>

        <div
          className={`grid gap-x-1 ${compactBubble ? 'gap-y-0.5' : 'gap-y-1'}`}
          style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          dir="ltr"
        >
          {Array.from({ length: totalMCQCount }).map((_, idx) => {
            const qNum = idx + 1;
            return (
              <div
                key={qNum}
                className={`inline-flex items-center justify-start gap-1 border border-black/30 rounded-[2px] px-1 ${compactBubble ? 'py-0' : 'py-0.5'} bg-white`}
              >
                <span className="font-bold text-[9.5px] text-black shrink-0 text-left leading-none">
                  {qNum}.
                </span>
                <div className="inline-flex items-center gap-[2px] shrink-0">
                  {['A', 'B', 'C', 'D'].map(letter => (
                    <svg
                      key={letter}
                      width="12.5"
                      height="12.5"
                      viewBox="0 0 16 16"
                      xmlns="http://www.w3.org/2000/svg"
                      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
                    >
                      <circle cx="8" cy="8" r="6.8" fill="#ffffff" stroke="#000000" strokeWidth="1.25" />
                      <text
                        x="8"
                        y="8.4"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="8.5"
                        fontWeight="bold"
                        fontFamily="Times New Roman, serif"
                        fill="#000000"
                      >
                        {letter}
                      </text>
                    </svg>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderBubbleSheet = (blockId: string) => {
    const box = renderBubbleSheetBox(blockId);
    if (!box) return null;
    const bBreak = pageBreakMap[blockId];

    return (
      <React.Fragment key={blockId}>
        {bBreak && (
          <PageBoundaryBanner
            endedPage={bBreak.endedPage}
            nextPage={bBreak.nextPage}
            isManual={bBreak.isManual}
          />
        )}
        <div
          style={bBreak ? { pageBreakBefore: 'always', breakBefore: 'page' } : undefined}
          className={bBreak ? 'page-break-before print:pt-2 w-full' : 'w-full'}
        >
          {bBreak && renderPageWatermark(`break-${blockId}`)}
          {bBreak && pageBreakAfterMCQ && (
            <div className="repeated-page-header mb-1.5">
              {renderPaperHeader(blockId.endsWith('end') && firstSubjectiveSectionId ? 'subjective' : 'objective')}
            </div>
          )}
          {box}
        </div>
      </React.Fragment>
    );
  };

  const renderAnswerKeyBox = (idPrefix: string = '') => {
    if (!showAnswerKey || orderedMCQQuestions.length === 0) return null;

    const akBlockId = `${idPrefix}mcq-answer-key-block`;
    const colCount =
      totalMCQCount <= 6
        ? Math.max(totalMCQCount, 6)
        : totalMCQCount === 12
        ? 6
        : 7;

    return (
      <div
        data-block-id={akBlockId}
        dir="ltr"
        style={{ fontFamily: englishFontStack, lineHeight: '1.25' }}
        className="mt-1.5 border-[1.5px] border-black rounded-sm px-1.5 py-1 bg-white text-black break-inside-avoid z-10 relative"
      >
        <div className="flex items-center justify-between border-b border-black pb-0.5 mb-1 gap-2">
          <span className="font-black uppercase tracking-wider text-[10px] text-black">
            ANSWER KEY — BUBBLE SHEET (MCQs: 1–{totalMCQCount})
          </span>
          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-black">
            <span>Correct Option:</span>
            <svg width="11" height="11" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
              <circle cx="6" cy="6" r="5" fill="#000000" stroke="#000000" strokeWidth="1" />
            </svg>
          </span>
        </div>

        <div
          className="grid gap-x-1 gap-y-1"
          style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          dir="ltr"
        >
          {orderedMCQQuestions.map((mcq, idx) => {
            const qNum = idx + 1;
            const correctLetter = getCorrectBubbleLetter(mcq);
            return (
              <div
                key={`${idPrefix}key-${mcq.id}-${qNum}`}
                className="inline-flex items-center justify-start gap-1 border border-black/30 rounded-[2px] px-1 py-0.5 bg-white"
              >
                <span className="font-bold text-[9.5px] text-black shrink-0 text-left leading-none">
                  {qNum}.
                </span>
                <div className="inline-flex items-center gap-[2px] shrink-0">
                  {(['A', 'B', 'C', 'D'] as const).map(letter => {
                    const isFilled = correctLetter === letter;
                    return (
                      <svg
                        key={letter}
                        width="12.5"
                        height="12.5"
                        viewBox="0 0 16 16"
                        xmlns="http://www.w3.org/2000/svg"
                        style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
                      >
                        <circle
                          cx="8"
                          cy="8"
                          r="6.8"
                          fill={isFilled ? '#000000' : '#ffffff'}
                          stroke="#000000"
                          strokeWidth="1.25"
                        />
                        <text
                          x="8"
                          y="8.4"
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="8.5"
                          fontWeight="bold"
                          fontFamily="Times New Roman, serif"
                          fill={isFilled ? '#ffffff' : '#000000'}
                        >
                          {letter}
                        </text>
                      </svg>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderAnswerKeyBubbleSheet = (idPrefix: string = '') => {
    const box = renderAnswerKeyBox(idPrefix);
    if (!box) return null;

    const akBlockId = `${idPrefix}mcq-answer-key-block`;
    const akBreak = pageBreakMap[akBlockId];

    return (
      <React.Fragment key={akBlockId}>
        {akBreak && (
          <PageBoundaryBanner
            endedPage={akBreak.endedPage}
            nextPage={akBreak.nextPage}
            isManual={akBreak.isManual}
          />
        )}
        <div
          style={akBreak ? { pageBreakBefore: 'always', breakBefore: 'page' } : undefined}
          className={akBreak ? 'page-break-before print:pt-2 w-full' : 'w-full'}
        >
          {akBreak && renderPageWatermark(`break-${akBlockId}`)}
          {akBreak && pageBreakAfterMCQ && (
            <div className="repeated-page-header mb-1.5">
              {renderPaperHeader('objective')}
            </div>
          )}
          {box}
        </div>
      </React.Fragment>
    );
  };

  const renderAnswerKeyPageHeader = () => {
    const showLogo = Boolean(displayLogoUrl && instituteProfile?.showLogoOnPapers);
    return (
      <div
        className="border-b-2 border-black pb-1.5 mb-2.5 relative z-10 text-black"
        style={{ fontFamily: englishFontStack, lineHeight: '1.3' }}
        dir="ltr"
      >
        <div className="flex items-center justify-between gap-2">
          {showLogo ? (
            <div className="w-11 h-11 flex-shrink-0">
              <img src={displayLogoUrl} alt="Logo" style={{ filter: 'grayscale(100%)' }} className="w-full h-full object-contain grayscale" />
            </div>
          ) : (
            <div className="w-11 h-11 flex-shrink-0 invisible" />
          )}
          <div className="flex-grow text-center">
            <h1 style={{ fontSize: '16px' }} className="font-bold uppercase tracking-tight m-0 text-black">
              {renderInstituteHeadingText(instituteProfile?.instituteName, 'INSTITUTE NAME')}
            </h1>
            <div style={{ fontSize: '12px' }} className="font-black uppercase tracking-widest mt-0.5 text-black">
              MCQs ANSWER KEY
            </div>
          </div>
          <div className="w-11 h-11 flex-shrink-0 invisible" aria-hidden="true" />
        </div>
        <div
          style={{ fontSize: '11px', borderTop: '1px solid #000000' }}
          className="flex justify-between items-center font-bold pt-1 mt-1 px-1 uppercase text-black"
        >
          <span>Class: <span className="font-normal">{classLevel}</span></span>
          <span>Subject: <span className="font-normal">{subject}</span></span>
          <span>Total MCQs: <span className="font-normal">{totalMCQCount}</span></span>
          {paperCode && (
            <span>
              Paper Code: <span className="font-bold border border-black px-1 rounded ml-0.5">{paperCode}</span>
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderPageFooter = (
    page: { pageNum: number; isAnswerKeyPage?: boolean },
    paperPageCount: number
  ) => (
    <div
      className="mt-auto pt-1.5 border-t border-black/30 flex items-center justify-between gap-2 relative z-10 text-black shrink-0"
      style={{ fontFamily: englishFontStack, lineHeight: '1.2' }}
      dir="ltr"
    >
      <div className="flex items-center gap-2 min-w-0">
        {!isPaidUser ? (
          <span className="text-[8px] text-gray-500 uppercase font-bold tracking-wide truncate">
            Aplus ExamGen • v1.0.3 • By: Nauman Ali
          </span>
        ) : page.isAnswerKeyPage ? (
          <span className="text-[9px] font-bold uppercase tracking-wider text-black">
            MCQ Answer Key
          </span>
        ) : null}
      </div>
      <div className="ml-auto text-right font-bold text-[10px] text-black tracking-wide whitespace-nowrap">
        {page.isAnswerKeyPage
          ? `Answer Key • Page ${page.pageNum}`
          : `Page ${page.pageNum} of ${paperPageCount}`}
      </div>
    </div>
  );

  const renderPaperCopy = (copyIndex: number, isMeasurePass: boolean = false) => {
    const idPrefix = copyIndex === 0 ? '' : `copy${copyIndex + 1}-`;
    const isSecondCopy = copyIndex === 1;
    const copy2Break = !isMeasurePass && isSecondCopy ? pageBreakMap['copy2-root-start'] : undefined;
    let runningMCQCounter = 0;

    return (
      <div
        data-copy-wrapper={copyIndex}
        style={copy2Break ? { pageBreakBefore: 'always', breakBefore: 'page' } : undefined}
        className={`relative w-full ${copy2Break ? 'page-break-before print:pt-2' : ''}`}
      >
        {/* FIRST PAGE OF THIS COPY WATERMARK */}
        {!isMeasurePass && renderPageWatermark(`copy${copyIndex}-page1`)}

        {/* HEADER BLOCK */}
        <div
          data-block-id={isSecondCopy ? 'copy2-root-start' : 'copy1-root-start'}
          data-main-paper-header={copyIndex === 0 ? 'true' : undefined}
        >
          {renderPaperHeader(hasMCQWithQuestions ? 'objective' : 'subjective')}
        </div>

        {/* QUESTIONS ENGINE */}
        <div className="z-10 relative mt-0.5" dir={baseDir}>
          {!hasQuestions ? (
            <div className="flex items-center justify-center h-24 text-gray-400 border border-dashed border-gray-300 rounded m-1"><p className="font-bold text-sm">No questions selected.</p></div>
          ) : (
            sections.map((section, idx) => {
              const isEnglishPaper = (subject || '').toLowerCase().includes('english');
              const sectionQuestions = questions.filter(q => 
                q.targetSectionId === section.id || 
                (!q.targetSectionId && matchesQuestionType(q.type, section.type, isEnglishPaper, is10thEnglishRoot, is11thEnglishRoot))
              );
              if (sectionQuestions.length === 0) return null;
              
              let localQuestionCounter = 0;
              const actualHeading = section.heading === 'None'
                  ? ''
                  : (section.heading ? section.heading : `Section ${String.fromCharCode(65 + idx)}`);
                  
              const prevActualHeading = idx > 0 
                  ? (sections[idx - 1].heading === 'None' ? '' : (sections[idx - 1].heading ? sections[idx - 1].heading : `Section ${String.fromCharCode(65 + idx - 1)}`)) 
                  : null;
                  
              const showHeading = Boolean(actualHeading) && actualHeading !== prevActualHeading;
              
              const normalizedSecType = (section.type || '').trim().toLowerCase();
              const is10thEnglishPaper = is10thEnglishClass(classLevel, subject);
              const is11thEnglishPaper = is11thEnglishClass(classLevel, subject);
              const isIdioms = section.type === 'Idioms';
              const isSentences = section.type === 'Sentences';
              const isVoice = section.type === 'Voice';
              const is10thNarrationGrid = is10thEnglishPaper && (normalizedSecType === 'narration' || normalizedSecType === 'narrations');
              const isPairOfWordsGrid = (is10thEnglishPaper || is11thEnglishPaper) && (normalizedSecType === 'pair of words' || normalizedSecType === 'pairs');
              const isGridSection = isIdioms || isSentences || isVoice || is10thNarrationGrid || isPairOfWordsGrid;
              const centerGridItems = isIdioms || isSentences || isVoice;
              
              // 🔹 Detect if primary section content is Urdu (for single-medium English/Urdu papers)
              const containsUrdu = sectionQuestions.some(q => isUrduText(q.text || q.textUrdu || ''));
              const gridDir = (medium === 'Urdu' || (medium === 'English' && containsUrdu)) ? 'rtl' : 'ltr';

              const gridCols = isIdioms
                ? 'grid-cols-4'
                : is10thNarrationGrid
                ? 'grid-cols-2'
                : (isSentences || isVoice || isPairOfWordsGrid)
                ? 'grid-cols-3'
                : '';

              const skipNumbering =
                (section as any).hideMainNumbering ||
                Boolean(section.hideMainHeading || section.firstPartPrefix) ||
                Boolean(section.title && section.title.match(/^[Q|سوال]/));

              const isObjectiveSection =
                isMcqSectionType(section.type) ||
                sectionQuestions.some(q => getNonEmptyOptions(q.options).length > 0 || getNonEmptyOptions(q.optionsUrdu).length > 0);

              // Unified heading font size matching data questions and sub-part instructions
              const customTitleSize = isObjectiveSection ? mcqQuestionFontSize : styles.questionText;
              const isBreakSection = Boolean(pageBreakAfterMCQ && section.id === firstSubjectiveSectionId);
              const secIdKey = `${idPrefix}sec-${idx}`;
              const secHeaderBlockId = `${idPrefix}sec-header-${idx}`;
              const secHeaderBreak = isMeasurePass
                ? undefined
                : (pageBreakMap[secHeaderBlockId] || (isBreakSection ? { endedPage: 1, nextPage: 2, isManual: true } : undefined));

              // Build flat list of question items for this section so mid-section page breaks close the border box cleanly and repeat the header on the new page
              const questionItems: {
                qBlockId: string;
                qBreak?: { endedPage: number; nextPage: number; isManual?: boolean };
                node: React.ReactNode;
              }[] = [];

              if (isObjectiveSection) {
                if (section.subParts && section.subParts.length > 0) {
                  let secMcqIndex = 0;
                  section.subParts.forEach((part, pIdx) => {
                    const start = section.subParts!.slice(0, pIdx).reduce((acc, p) => acc + (p.questionCount || 0), 0);
                    const partQuestions = sectionQuestions.slice(start, start + (part.questionCount || 0));
                    if (partQuestions.length === 0) return;
                    const isPartUrdu = isUrduText(part.label);

                    partQuestions.forEach((q, pqIdx) => {
                      runningMCQCounter++;
                      const isFirstInSec = secMcqIndex === 0;
                      secMcqIndex++;
                      const qBlockId = `${idPrefix}mcq-${idx}-${pIdx}-${q.id}-${runningMCQCounter}`;
                      const qBreak = isFirstInSec ? undefined : pageBreakMap[qBlockId];
                      const isLastInPart = pqIdx === partQuestions.length - 1;
                      const activeOptions = getActiveOptionsForQuestion(q);
                      const hasEngOpts = getNonEmptyOptions(q.options).length > 0;
                      const hasUrduOpts = getNonEmptyOptions(q.optionsUrdu).length > 0;
                      const isDualRow = medium === 'Both' && hasEngOpts && hasUrduOpts;
                      const qOptDir: 'rtl' | 'ltr' =
                        medium === 'Urdu' || (!hasEngOpts && hasUrduOpts) ? 'rtl' : 'ltr';
                      const hasLongOption = activeOptions.some((opt, oIdx) => {
                        const engLen = cleanText(q.options?.[oIdx] || opt).length;
                        const urdLen = cleanText(q.optionsUrdu?.[oIdx] || opt).length;
                        const activeLen = medium === 'Urdu' ? (urdLen || engLen) : (engLen || urdLen);
                        return activeLen > (isCompactMcqMode ? 28 : 24);
                      });
                      const singleMediumLayoutClass = hasLongOption
                        ? (isCompactMcqMode ? 'flex flex-wrap items-baseline gap-x-6 gap-y-0' : 'flex flex-wrap items-baseline gap-x-12 gap-y-1')
                        : (isCompactMcqMode ? 'grid grid-cols-4 gap-x-4 gap-y-0 w-full' : 'grid grid-cols-4 gap-x-6 gap-y-1 w-full');

                      questionItems.push({
                        qBlockId,
                        qBreak,
                        node: (
                          <div
                            key={qBlockId}
                            data-block-id={qBlockId}
                            data-first-q-of={isFirstInSec ? secIdKey : undefined}
                            data-mcq-page1-item={shouldKeepMcqsOnPage1 ? 'true' : undefined}
                            data-mcq-page1-resizable={shouldKeepMcqsOnPage1 ? 'true' : undefined}
                            style={{
                              fontSize: mcqQuestionFontSize,
                              paddingBottom: isLastInPart ? '0px' : effectiveMcqPaddingBottom,
                              marginBottom: isLastInPart ? '0px' : effectiveMcqMarginBottom
                            }}
                            className="break-inside-avoid"
                          >
                            {pqIdx === 0 && Boolean(part.label) && (
                              <div
                                lang={isPartUrdu ? getRtlLang(part.label, subject) : undefined}
                                style={{
                                  fontSize: mcqQuestionFontSize,
                                  fontFamily: isPartUrdu ? getRtlFontStack(part.label, subject) : englishFontStack,
                                  lineHeight: mcqLineHeightOverride ? (isPartUrdu ? getRtlLineHeight(part.label, mcqLineHeightOverride.urdu) : mcqLineHeightOverride.eng) : (isPartUrdu ? getRtlLineHeight(part.label) : dynamicLineHeight),
                                  fontWeight: 700
                                }}
                                className={`font-bold ${isBoardEnglishPaper ? '' : 'italic opacity-90 '} ${isCompactMcqMode ? 'mb-0 mt-0' : 'mb-1 mt-0.5'} border-l-4 border-black pl-2 text-black ${
                                  isPartUrdu ? `${getRtlFontClass(part.label, subject)} text-right border-l-0 border-r-4 pr-2` : ''
                                }`}
                                dir={isPartUrdu ? 'rtl' : 'ltr'}
                              >
                                {renderFormattedText(part.label)}
                              </div>
                            )}
                            <div className="font-semibold w-full text-black">{renderQuestionText(q, runningMCQCounter, undefined, undefined, false, false, mcqLineHeightOverride)}</div>
                            <div
                              className={`${isDualRow ? `grid ${effectiveMcqOptionGrid}` : singleMediumLayoutClass} ${
                                qOptDir === 'rtl' ? 'pr-4' : 'pl-4'
                              } ${isCompactMcqMode ? 'mt-0' : 'mt-0.5'}`}
                              dir={qOptDir}
                            >
                              {activeOptions.map((_, oIdx) => (
                                <div key={oIdx} style={{ fontSize: mcqOptionFontSize }} className="inline-flex items-baseline gap-1.5">
                                  <span
                                    className="font-bold text-black shrink-0 inline-block"
                                    dir="ltr"
                                    style={{ fontFamily: englishFontStack, unicodeBidi: 'isolate' }}
                                  >
                                    ({String.fromCharCode(65 + oIdx)})
                                  </span>
                                  <div className="inline-block">{renderOptionContent(q, oIdx, mcqLineHeightOverride)}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      });
                    });
                  });
                } else {
                  sectionQuestions.forEach((q, mqIdx) => {
                    runningMCQCounter++;
                    const isFirstInSec = mqIdx === 0;
                    const qBlockId = `${idPrefix}mcq-${idx}-${q.id}-${runningMCQCounter}`;
                    const qBreak = isFirstInSec ? undefined : pageBreakMap[qBlockId];
                    const isLastMCQ = mqIdx === sectionQuestions.length - 1;
                    const activeOptions = getActiveOptionsForQuestion(q);
                    const hasEngOpts = getNonEmptyOptions(q.options).length > 0;
                    const hasUrduOpts = getNonEmptyOptions(q.optionsUrdu).length > 0;
                    const isDualRow = medium === 'Both' && hasEngOpts && hasUrduOpts;
                    const qOptDir: 'rtl' | 'ltr' =
                      medium === 'Urdu' || (!hasEngOpts && hasUrduOpts) ? 'rtl' : 'ltr';
                    const hasLongOption = activeOptions.some((opt, oIdx) => {
                      const engLen = cleanText(q.options?.[oIdx] || opt).length;
                      const urdLen = cleanText(q.optionsUrdu?.[oIdx] || opt).length;
                      const activeLen = medium === 'Urdu' ? (urdLen || engLen) : (engLen || urdLen);
                      return activeLen > (isCompactMcqMode ? 28 : 24);
                    });
                    const singleMediumLayoutClass = hasLongOption
                      ? (isCompactMcqMode ? 'flex flex-wrap items-baseline gap-x-6 gap-y-0' : 'flex flex-wrap items-baseline gap-x-12 gap-y-1')
                      : (isCompactMcqMode ? 'grid grid-cols-4 gap-x-4 gap-y-0 w-full' : 'grid grid-cols-4 gap-x-6 gap-y-1 w-full');

                    questionItems.push({
                      qBlockId,
                      qBreak,
                      node: (
                        <div
                          key={qBlockId}
                          data-block-id={qBlockId}
                          data-first-q-of={isFirstInSec ? secIdKey : undefined}
                          data-mcq-page1-item={shouldKeepMcqsOnPage1 ? 'true' : undefined}
                          data-mcq-page1-resizable={shouldKeepMcqsOnPage1 ? 'true' : undefined}
                          style={{
                            fontSize: mcqQuestionFontSize,
                            paddingBottom: isLastMCQ ? '0px' : effectiveMcqPaddingBottom,
                            marginBottom: isLastMCQ ? '0px' : effectiveMcqMarginBottom
                          }}
                          className="break-inside-avoid"
                        >
                          <div className="font-semibold w-full text-black">{renderQuestionText(q, runningMCQCounter, undefined, undefined, false, false, mcqLineHeightOverride)}</div>
                          <div
                            className={`${isDualRow ? `grid ${effectiveMcqOptionGrid}` : singleMediumLayoutClass} ${
                              qOptDir === 'rtl' ? 'pr-4' : 'pl-4'
                            } ${isCompactMcqMode ? 'mt-0' : 'mt-0.5'}`}
                            dir={qOptDir}
                          >
                            {activeOptions.map((_, oIdx) => (
                              <div key={oIdx} style={{ fontSize: mcqOptionFontSize }} className="inline-flex items-baseline gap-1.5">
                                <span
                                  className="font-bold text-black shrink-0 inline-block"
                                  dir="ltr"
                                  style={{ fontFamily: englishFontStack, unicodeBidi: 'isolate' }}
                                >
                                  ({String.fromCharCode(65 + oIdx)})
                                </span>
                                <div className="inline-block">{renderOptionContent(q, oIdx, mcqLineHeightOverride)}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    });
                  });
                }
              } else if (isGroupedSubPartSection(section)) {
                const groupedParts = getGroupedSubPartQuestions(section, sectionQuestions);
                const qBlockId = `${idPrefix}q-${idx}-0`;
                questionItems.push({
                  qBlockId,
                  qBreak: undefined,
                  node: (
                    <div
                      key={qBlockId}
                      data-block-id={qBlockId}
                      data-first-q-of={secIdKey}
                      className="break-inside-avoid space-y-0"
                    >
                      {section.subParts!.map((part, pIdx) => {
                        const partQs = groupedParts[pIdx] || [];
                        if (partQs.length === 0) return null;
                        const isLastSubPart = pIdx === section.subParts!.length - 1;
                        const partTypeUpper = (part.type || section.type || '').trim().toUpperCase();
                        const isInlineTopicPart = isEnglishPaper && (
                          ['ESSAY', 'PARAGRAPH'].includes(partTypeUpper) ||
                          (is11thEnglishPaper && partTypeUpper === 'STORY')
                        );
                        const showHeadingLabel = Boolean(part.label?.trim());

                        return (
                          <React.Fragment key={part.id || pIdx}>
                            {part.isAlternative && pIdx > 0 && (
                              <div
                                className="w-full text-center my-1 font-black italic uppercase tracking-[0.4em] text-black"
                                style={{ fontSize: `calc(${styles.questionText} * 0.95)`, lineHeight: '1.15' }}
                              >
                                (OR)
                              </div>
                            )}
                            <div
                              style={{
                                fontSize: styles.questionText,
                                marginBottom: isLastSubPart ? '0px' : subPartMarginBottom
                              }}
                              className={`flex gap-1.5 items-start ${part.isAlternative ? 'mt-0.5' : ''}`}
                            >
                              <div className="flex-grow min-w-0">
                                {showHeadingLabel && (
                                  <div
                                    className={`font-bold text-black mb-1 ${isUrduText(part.label) ? `${getRtlFontClass(part.label, subject)} text-right` : ''}`}
                                    dir={isUrduText(part.label) ? 'rtl' : 'ltr'}
                                    lang={isUrduText(part.label) ? getRtlLang(part.label, subject) : undefined}
                                    style={{
                                      fontSize: styles.questionText,
                                      fontFamily: isUrduText(part.label) ? getRtlFontStack(part.label, subject) : englishFontStack,
                                      lineHeight: isUrduText(part.label) ? getRtlLineHeight(part.label) : dynamicLineHeight,
                                      fontWeight: 700
                                    }}
                                  >
                                    {renderFormattedText(part.label)}
                                  </div>
                                )}
                                {isInlineTopicPart ? (
                                  renderInlineTopicsRow(partQs, 'pl-3')
                                ) : (
                                  <div className="space-y-0.5 pl-3">
                                    {partQs.map((pq, pqIdx) => (
                                      <div key={pq.id || pqIdx}>
                                        {renderQuestionText(
                                          pq,
                                          partQs.length > 1 ? `(${String.fromCharCode(97 + pqIdx)})` : '',
                                          undefined,
                                          undefined,
                                          partQs.length === 1,
                                          false,
                                          undefined,
                                          isBoardEnglishPaper && isBoldPromptHeadingType(part.type || section.type)
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                              {!section.hideSubPartMarks && (
                                <span className="text-[0.8em] font-bold whitespace-nowrap ml-2 text-black shrink-0" style={{ lineHeight: dynamicLineHeight }}>
                                  ({part.marks})
                                </span>
                              )}
                            </div>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  )
                });
              } else if (
                isEnglishPaper &&
                (!section.subParts || section.subParts.length === 0) &&
                (
                  ['ESSAY', 'PARAGRAPH'].includes((section.type || '').trim().toUpperCase()) ||
                  (is11thEnglishPaper && (section.type || '').trim().toUpperCase() === 'STORY')
                )
              ) {
                const qBlockId = `${idPrefix}q-${idx}-0`;
                questionItems.push({
                  qBlockId,
                  qBreak: undefined,
                  node: (
                    <div
                      key={qBlockId}
                      data-block-id={qBlockId}
                      data-first-q-of={secIdKey}
                      className="break-inside-avoid w-full"
                    >
                      {renderInlineTopicsRow(sectionQuestions, 'pl-3')}
                    </div>
                  )
                });
              } else {
                const partsPerQuestion = (section.subParts && section.subParts.length > 0) ? section.subParts.length : 1;
                const totalUnits = Math.ceil(sectionQuestions.length / partsPerQuestion);
                Array.from({ length: totalUnits }).forEach((_, qIdx) => {
                  localQuestionCounter++;
                  const isFirstInSec = qIdx === 0;
                  const startIndex = qIdx * partsPerQuestion;
                  const isLastUnit = qIdx === totalUnits - 1;

                  const counterLabel = section.firstPartPrefix
                    ? (isFirstInSec ? section.firstPartPrefix : '')
                    : isIdioms
                    ? `${toRoman(localQuestionCounter)}.`
                    : (isSentences || isVoice)
                    ? `(${toRoman(localQuestionCounter)})`
                    : localQuestionCounter;

                  const qBlockId = `${idPrefix}q-${idx}-${qIdx}`;
                  const qBreak = isFirstInSec ? undefined : pageBreakMap[qBlockId];

                  questionItems.push({
                    qBlockId,
                    qBreak,
                    node: (
                      <div
                        key={qBlockId}
                        data-block-id={qBlockId}
                        data-first-q-of={isFirstInSec ? secIdKey : undefined}
                        data-last-q-of={isLastUnit ? secIdKey : undefined}
                        className="break-inside-avoid"
                        style={{
                          paddingBottom: (isGridSection || isLastUnit) ? '0px' : questionPaddingBottom,
                          marginBottom: (isGridSection || isLastUnit) ? '0px' : questionMarginBottom
                        }}
                      >
                        {section.subParts && section.subParts.length > 0 ? (
                          <div className="space-y-0">
                            {!skipNumbering && section.type.toUpperCase() !== 'LONG' && (
                              <div className="font-bold text-black" style={{ fontSize: styles.questionText, lineHeight: dynamicLineHeight }}>
                                {localQuestionCounter}.
                              </div>
                            )}

                            {section.type === 'Passage' && (
                              <div className="font-bold underline ml-4 mb-1 mt-1 text-black" style={{ fontSize: styles.questionText, fontFamily: englishFontStack, fontWeight: 700 }}>
                                Questions:
                              </div>
                            )}

                            <div className={`${(skipNumbering || baseDir === 'rtl' || gridDir === 'rtl') ? 'pr-0' : 'pl-3'} space-y-0`}>
                              {section.subParts.map((part, pIdx) => {
                                const qPart = sectionQuestions[startIndex + pIdx];
                                if (!qPart) return null;

                                const isParaphrase = part.type === 'Paraphrase';
                                const qWithMeta = { ...qPart, isParaphrase } as any;

                                const isLong = section.type.toUpperCase() === 'LONG';
                                const subLabel = (section as any).hideSubPartNumbering ? '' : part.label;
                                const isLastSubPart = pIdx === section.subParts!.length - 1;

                                const hasBlockInstruction = Boolean(
                                  section.fixedHeading && part.label?.trim() && (part.isAlternative || (pIdx === 0 && section.firstPartPrefix))
                                );
                                let counter: any = subLabel;
                                if (section.firstPartPrefix) {
                                  counter = pIdx === 0 && !hasBlockInstruction ? section.firstPartPrefix : '';
                                } else if (isLong) {
                                  const titleStr = section.titleUrdu || section.title || '';
                                  const titleMatch = titleStr.match(/(?:Q\.?\s*|سوال نمبر\s*|سوال\s*)(\d+)/i);
                                  const qNum = titleMatch ? parseInt(titleMatch[1], 10) + localQuestionCounter - 1 : idx + localQuestionCounter;
                                  const prefixEng = `Q${qNum}. `;
                                  const prefixUrdu = `سوال ${qNum}: `;

                                  if (pIdx === 0) {
                                    counter = {
                                      eng: <span className="flex gap-1 font-bold"><span>{prefixEng}</span><span>{subLabel}</span></span>,
                                      urdu: <span className="flex gap-1 font-bold"><span>{prefixUrdu}</span><span>{subLabel}</span></span>
                                    };
                                  } else {
                                    counter = {
                                      eng: <span className="flex gap-1 font-bold"><span className="invisible">{prefixEng}</span><span>{subLabel}</span></span>,
                                      urdu: <span className="flex gap-1 font-bold"><span className="invisible">{prefixUrdu}</span><span>{subLabel}</span></span>
                                    };
                                  }
                                }
                                const shouldHideSubCounter = Boolean(
                                  hasBlockInstruction ||
                                  part.isAlternative ||
                                  (section as any).hideSubPartNumbering ||
                                  (counter === '' || counter === null || counter === undefined)
                                );

                                return (
                                  <React.Fragment key={pIdx}>
                                    {part.isAlternative && pIdx > 0 && (
                                      is11thEnglishPaper && normalizedSecType === 'letter' ? (
                                        <div
                                          className="w-full text-center my-1 font-bold uppercase tracking-wider text-black"
                                          style={{ fontSize: styles.questionText, lineHeight: '1.2' }}
                                        >
                                          OR
                                        </div>
                                      ) : (
                                        <div
                                          className="w-full text-center my-1 font-black italic uppercase tracking-[0.4em] text-black"
                                          style={{ fontSize: `calc(${styles.questionText} * 0.95)`, lineHeight: '1.15' }}
                                        >
                                          (OR)
                                        </div>
                                      )
                                    )}
                                    <div
                                      style={{
                                        fontSize: styles.questionText,
                                        marginBottom: isLastSubPart ? '0px' : subPartMarginBottom
                                      }}
                                      className={`flex gap-1.5 items-start ${part.isAlternative ? 'mt-0.5' : ''}`}
                                    >
                                      <div className="flex-grow min-w-0">
                                        {hasBlockInstruction && (
                                          <div
                                            className={`font-bold text-black mb-1 ${isUrduText(part.label) ? `${getRtlFontClass(part.label, subject)} text-right` : ''}`}
                                            dir={isUrduText(part.label) ? 'rtl' : 'ltr'}
                                            lang={isUrduText(part.label) ? getRtlLang(part.label, subject) : undefined}
                                            style={{
                                              fontSize: styles.questionText,
                                              fontFamily: isUrduText(part.label) ? getRtlFontStack(part.label, subject) : englishFontStack,
                                              lineHeight: isUrduText(part.label) ? getRtlLineHeight(part.label) : dynamicLineHeight,
                                              fontWeight: 700
                                            }}
                                          >
                                            {pIdx === 0 && section.firstPartPrefix ? `${section.firstPartPrefix} ` : ''}
                                            {renderFormattedText(part.label)}
                                          </div>
                                        )}
                                        {renderQuestionText(
                                          qWithMeta,
                                          (part.isAlternative || hasBlockInstruction) ? '' : counter,
                                          undefined,
                                          undefined,
                                          shouldHideSubCounter,
                                          centerGridItems,
                                          undefined,
                                          isBoardEnglishPaper && !isParaphrase && isBoldPromptHeadingType(part.type || section.type)
                                        )}
                                      </div>
                                      {!section.hideSubPartMarks && (
                                        <span className="text-[0.8em] font-bold whitespace-nowrap ml-2 text-black shrink-0" style={{ lineHeight: dynamicLineHeight }}>
                                          ({part.marks})
                                        </span>
                                      )}
                                    </div>
                                  </React.Fragment>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: styles.questionText }} className="w-full flex justify-between items-start">
                            <div className="flex-grow min-w-0">
                              {renderQuestionText(
                                sectionQuestions[startIndex],
                                counterLabel,
                                undefined,
                                undefined,
                                Boolean(section.firstPartPrefix && !isFirstInSec),
                                centerGridItems,
                                undefined,
                                isBoardEnglishPaper && isBoldPromptHeadingType(section.type)
                                  ? ((section.type || '').trim().toLowerCase().includes('critical') ? 'first-line' : true)
                                  : false
                              )}
                            </div>
                            {!section.hideSubPartMarks && (subject || '').toLowerCase().includes('english') && !isGridSection && (
                              <span className="text-[0.8em] font-bold ml-2 text-black shrink-0" style={{ lineHeight: dynamicLineHeight }}>
                                ({section.marksPerQuestion})
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  });
                });
              }

              const chunks: typeof questionItems[] = [];
              if (isMeasurePass) {
                if (questionItems.length > 0) chunks.push(questionItems);
              } else {
                questionItems.forEach((item, itemIdx) => {
                  if (itemIdx === 0 || !item.qBreak) {
                    if (chunks.length === 0) chunks.push([]);
                    chunks[chunks.length - 1].push(item);
                  } else {
                    chunks.push([item]);
                  }
                });
              }

              const questionsWrapperClass =
                isObjectiveSection
                  ? 'grid grid-cols-1 text-black'
                  : isGridSection
                  ? `grid ${gridCols} ${is10thNarrationGrid ? 'gap-x-5 gap-y-1' : isPairOfWordsGrid ? 'gap-x-4 gap-y-1' : 'gap-x-4 gap-y-0.5'}`
                  : 'text-black';
              const questionsWrapperStyle = isObjectiveSection ? { gap: effectiveMcqGapValue } : undefined;
              const questionsWrapperDir = isObjectiveSection ? baseDir : gridDir;

              return (
                <React.Fragment key={`${idPrefix}${section.id || idx}`}>
                  {!isMeasurePass && secHeaderBreak && (
                    <PageBoundaryBanner
                      endedPage={secHeaderBreak.endedPage}
                      nextPage={secHeaderBreak.nextPage}
                      isManual={secHeaderBreak.isManual}
                    />
                  )}
                  <div
                    style={{
                      marginBottom: idx < sections.length - 1 ? sectionMarginBottom : '0px',
                      ...(!isMeasurePass && secHeaderBreak ? { pageBreakBefore: 'always', breakBefore: 'page' } : {})
                    }}
                    className={!isMeasurePass && secHeaderBreak ? 'page-break-before print:pt-2' : ''}
                  >
                    {!isMeasurePass && secHeaderBreak && renderPageWatermark(`break-${secHeaderBlockId}`)}
                    {!isMeasurePass && secHeaderBreak && pageBreakAfterMCQ && (
                      <div className="repeated-page-header mb-1.5">
                        {renderPaperHeader(isObjectiveSection ? 'objective' : 'subjective')}
                      </div>
                    )}
                    <div
                      data-block-id={secHeaderBlockId}
                      data-section-header-for={secIdKey}
                      data-manual-break={isBreakSection ? 'true' : 'false'}
                    >
                      {showHeading && (
                        <div
                          className={`text-center mt-0.5 mb-0.5 font-bold tracking-widest py-0.5 text-black ${
                            isUrduText(actualHeading) ? getRtlFontClass(actualHeading, subject) : ''
                          }`}
                          lang={isUrduText(actualHeading) ? getRtlLang(actualHeading, subject) : undefined}
                          style={{
                            fontSize: customTitleSize,
                            lineHeight: '1.3',
                            fontWeight: 700,
                            fontFamily: isUrduText(actualHeading) ? getRtlFontStack(actualHeading, subject) : englishFontStack
                          }}
                          dir={isUrduText(actualHeading) ? 'rtl' : 'ltr'}
                        >
                          ( {renderFormattedText(actualHeading)}{' '}
                          {medium === 'Both' && translateHeadingToUrdu(actualHeading) ? `/ ${translateHeadingToUrdu(actualHeading)}` : ''} )
                        </div>
                      )}
                    </div>

                    {bubbleSheetPosition === 'above_mcq' && section.id === firstMCQSectionId && (isMeasurePass ? renderBubbleSheetBox(`${idPrefix}mcq-bubble-sheet-above`) : renderBubbleSheet(`${idPrefix}mcq-bubble-sheet-above`))}

                    {/* First page chunk of this section */}
                    <div className={showQuestionBorder ? 'border-[1.5px] border-black px-2 py-1 rounded-sm' : 'px-0.5 py-0.5'}>
                      {!section.hideMainHeading && Boolean(section.title?.trim() || section.titleUrdu?.trim()) && (
                        <div
                          style={{ fontSize: customTitleSize, lineHeight: '1.4', fontWeight: 700, fontFamily: englishFontStack }}
                          className={`font-bold mb-1 ${showQuestionBorder ? 'border-b-[1.5px] border-black pb-1' : 'pb-0.5'} pt-0.5 text-black`}
                        >
                          {medium === 'Both' && section.titleUrdu ? (
                            <div className="flex flex-col w-full">
                              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                <div className="text-left font-bold" dir="ltr" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }}>
                                  <h3 className={`font-bold ${section.fixedHeading ? '' : 'uppercase '}whitespace-pre-wrap m-0`} style={{ fontSize: customTitleSize, fontFamily: englishFontStack, fontWeight: 700 }}>{renderFormattedText(section.title?.trim())}</h3>
                                </div>
                                <div className="text-center font-bold whitespace-nowrap px-2" dir="ltr" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }}>
                                  {getMarksCalc(section, false)}
                                </div>
                                <div className={`text-right font-bold ${getRtlFontClass(section.titleUrdu, subject)} whitespace-pre-wrap`} lang={getRtlLang(section.titleUrdu, subject)} style={{ fontSize: customTitleSize, fontFamily: getRtlFontStack(section.titleUrdu, subject), lineHeight: isArabicText(section.titleUrdu, subject) ? '1.8' : '1.5', fontWeight: 700 }} dir="rtl">
                                  {renderFormattedText(section.titleUrdu?.trim())}
                                </div>
                              </div>
                            </div>
                          ) : medium === 'Urdu' ? (
                            <div className={`flex justify-between items-center font-bold ${getRtlFontClass(section.titleUrdu || section.title, subject)}`} lang={getRtlLang(section.titleUrdu || section.title, subject)} style={{ fontSize: customTitleSize, fontFamily: getRtlFontStack(section.titleUrdu || section.title, subject), lineHeight: isArabicText(section.titleUrdu || section.title, subject) ? '1.8' : '1.5', fontWeight: 700 }} dir="rtl">
                              <h3 className={`font-bold ${section.fixedHeading ? '' : 'uppercase '}whitespace-pre-wrap m-0`} style={{ fontSize: customTitleSize, fontFamily: getRtlFontStack(section.titleUrdu || section.title, subject), fontWeight: 700 }}>{renderFormattedText((section.titleUrdu || section.title)?.trim())}</h3>
                              <div className="font-bold whitespace-nowrap" dir="ltr" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }}>
                                {getMarksCalc(section, true)}
                              </div>
                            </div>
                          ) : (
                            <div className="flex justify-between items-center font-bold" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }} dir="ltr">
                              <h3 className={`font-bold ${section.fixedHeading ? '' : 'uppercase '}whitespace-pre-wrap m-0`} style={{ fontSize: customTitleSize, fontFamily: englishFontStack, fontWeight: 700 }}>{renderFormattedText(section.title?.trim())}</h3>
                              <div className="font-bold whitespace-nowrap" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, fontWeight: 700 }}>
                                {getMarksCalc(section, false)}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <div className={questionsWrapperClass} style={questionsWrapperStyle} dir={questionsWrapperDir}>
                        {(chunks[0] || []).map(it => it.node)}
                      </div>

                      {chunks.length <= 1 && Boolean(section.alternativeFooterText) && (
                        <div data-section-footer-for={secIdKey}>
                          {renderAlternativeFooter(section)}
                        </div>
                      )}
                    </div>

                    {/* Subsequent page chunks when a section spans across pages */}
                    {!isMeasurePass && chunks.slice(1).map((chunk, chunkIdx) => {
                      const firstItem = chunk[0];
                      const qBreak = firstItem?.qBreak;
                      if (!firstItem || !qBreak) return null;
                      const isFinalChunk = chunkIdx === chunks.length - 2;
                      return (
                        <React.Fragment key={`${secIdKey}-chunk-${chunkIdx + 1}`}>
                          <PageBoundaryBanner
                            endedPage={qBreak.endedPage}
                            nextPage={qBreak.nextPage}
                            isManual={qBreak.isManual}
                          />
                          <div
                            style={{ pageBreakBefore: 'always', breakBefore: 'page' }}
                            className="page-break-before print:pt-2 mt-1 w-full"
                          >
                            {renderPageWatermark(`break-${firstItem.qBlockId}`)}
                            {pageBreakAfterMCQ && (
                              <div className="repeated-page-header mb-1.5">
                                {renderPaperHeader(isObjectiveSection ? 'objective' : 'subjective')}
                              </div>
                            )}
                            <div className={showQuestionBorder ? 'border-[1.5px] border-black px-2 py-1 rounded-sm' : 'px-0.5 py-0.5'}>
                              <div className={questionsWrapperClass} style={questionsWrapperStyle} dir={questionsWrapperDir}>
                                {chunk.map(it => it.node)}
                              </div>
                              {isFinalChunk && renderAlternativeFooter(section)}
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}

                    {bubbleSheetPosition === 'below_mcq' && section.id === lastMCQSectionId && (isMeasurePass ? renderBubbleSheetBox(`${idPrefix}mcq-bubble-sheet-below`) : renderBubbleSheet(`${idPrefix}mcq-bubble-sheet-below`))}
                  </div>
                </React.Fragment>
              );
            })
          )}
          {hasQuestions && bubbleSheetPosition === 'paper_end' && (isMeasurePass ? renderBubbleSheetBox(`${idPrefix}mcq-bubble-sheet-end`) : renderBubbleSheet(`${idPrefix}mcq-bubble-sheet-end`))}
        </div>

        {/* MCQ-ONLY BUBBLE SHEET ANSWER KEY (Rendered on dedicated final page, excluded from measure pass) */}
        {!isMeasurePass && renderAnswerKeyBubbleSheet(idPrefix)}
      </div>
    );
  };

  // Build discrete A4 pages (Page 1, Page 2, ..., plus separate Answer Key page) for print-preview & 2-up modes
  const buildDiscreteLogicalPages = (): Array<{
    pageNum: number;
    partType: 'objective' | 'subjective';
    isAnswerKeyPage?: boolean;
    items: React.ReactNode[];
  }> => {
    const initialPartType: 'objective' | 'subjective' = hasMCQWithQuestions ? 'objective' : 'subjective';
    const pages: Array<{
      pageNum: number;
      partType: 'objective' | 'subjective';
      isAnswerKeyPage?: boolean;
      items: React.ReactNode[];
    }> = [
      { pageNum: 1, partType: initialPartType, items: [] }
    ];

    const ensurePageForBreak = (
      breakInfo?: { endedPage: number; nextPage: number; isManual?: boolean },
      nextPartType?: 'objective' | 'subjective'
    ) => {
      if (breakInfo && pages.length < breakInfo.nextPage && pages[pages.length - 1].items.length > 0) {
        const fallbackPart = pages[pages.length - 1]?.partType || initialPartType;
        pages.push({ pageNum: pages.length + 1, partType: nextPartType || fallbackPart, items: [] });
      }
    };

    const pushToCurrent = (node: React.ReactNode) => {
      if (node !== null && node !== undefined && node !== false) {
        pages[pages.length - 1].items.push(node);
      }
    };

    if (!hasQuestions) {
      pushToCurrent(
        <div key="no-q" className="flex items-center justify-center h-24 text-gray-400 border border-dashed border-gray-300 rounded m-1">
          <p className="font-bold text-sm">No questions selected.</p>
        </div>
      );
    } else {
      let runningMCQCounter = 0;

      sections.forEach((section, idx) => {
        const isEnglishPaper = (subject || '').toLowerCase().includes('english');
        const sectionQuestions = questions.filter(q =>
          q.targetSectionId === section.id ||
          (!q.targetSectionId && matchesQuestionType(q.type, section.type, isEnglishPaper, is10thEnglishRoot, is11thEnglishRoot))
        );
        if (sectionQuestions.length === 0) return;

        let localQuestionCounter = 0;
        const actualHeading = section.heading === 'None'
          ? ''
          : (section.heading ? section.heading : `Section ${String.fromCharCode(65 + idx)}`);
        const prevActualHeading = idx > 0
          ? (sections[idx - 1].heading === 'None' ? '' : (sections[idx - 1].heading ? sections[idx - 1].heading : `Section ${String.fromCharCode(65 + idx - 1)}`))
          : null;
        const showHeading = Boolean(actualHeading) && actualHeading !== prevActualHeading;

        const normalizedSecType = (section.type || '').trim().toLowerCase();
        const is10thEnglishPaper = is10thEnglishClass(classLevel, subject);
        const is11thEnglishPaper = is11thEnglishClass(classLevel, subject);
        const isIdioms = section.type === 'Idioms';
        const isSentences = section.type === 'Sentences';
        const isVoice = section.type === 'Voice';
        const is10thNarrationGrid = is10thEnglishPaper && (normalizedSecType === 'narration' || normalizedSecType === 'narrations');
        const isPairOfWordsGrid = (is10thEnglishPaper || is11thEnglishPaper) && (normalizedSecType === 'pair of words' || normalizedSecType === 'pairs');
        const isGridSection = isIdioms || isSentences || isVoice || is10thNarrationGrid || isPairOfWordsGrid;
        const centerGridItems = isIdioms || isSentences || isVoice;

        const containsUrdu = sectionQuestions.some(q => isUrduText(q.text || q.textUrdu || ''));
        const gridDir = (medium === 'Urdu' || (medium === 'English' && containsUrdu)) ? 'rtl' : 'ltr';
        const gridCols = isIdioms
          ? 'grid-cols-4'
          : is10thNarrationGrid
          ? 'grid-cols-2'
          : (isSentences || isVoice || isPairOfWordsGrid)
          ? 'grid-cols-3'
          : '';
        const skipNumbering =
          (section as any).hideMainNumbering ||
          Boolean(section.hideMainHeading || section.firstPartPrefix) ||
          Boolean(section.title && section.title.match(/^[Q|سوال]/));
        const isObjectiveSection =
          isMcqSectionType(section.type) ||
          sectionQuestions.some(q => getNonEmptyOptions(q.options).length > 0 || getNonEmptyOptions(q.optionsUrdu).length > 0);
        const customTitleSize = isObjectiveSection ? mcqQuestionFontSize : styles.questionText;

        const isBreakSection = Boolean(pageBreakAfterMCQ && section.id === firstSubjectiveSectionId);
        const secIdKey = `sec-${idx}`;
        const secHeaderBlockId = `sec-header-${idx}`;
        const secHeaderBreak = pageBreakMap[secHeaderBlockId] || (isBreakSection ? { endedPage: 1, nextPage: 2, isManual: true } : undefined);

        const questionItems: {
          qBlockId: string;
          qBreak?: { endedPage: number; nextPage: number; isManual?: boolean };
          node: React.ReactNode;
        }[] = [];

        if (isObjectiveSection) {
          if (section.subParts && section.subParts.length > 0) {
            let secMcqIndex = 0;
            section.subParts.forEach((part, pIdx) => {
              const start = section.subParts!.slice(0, pIdx).reduce((acc, p) => acc + (p.questionCount || 0), 0);
              const partQuestions = sectionQuestions.slice(start, start + (part.questionCount || 0));
              if (partQuestions.length === 0) return;
              const isPartUrdu = isUrduText(part.label);

              partQuestions.forEach((q, pqIdx) => {
                runningMCQCounter++;
                const isFirstInSec = secMcqIndex === 0;
                secMcqIndex++;
                const qBlockId = `mcq-${idx}-${pIdx}-${q.id}-${runningMCQCounter}`;
                const qBreak = isFirstInSec ? undefined : pageBreakMap[qBlockId];
                const isLastInPart = pqIdx === partQuestions.length - 1;
                const activeOptions = getActiveOptionsForQuestion(q);
                const hasEngOpts = getNonEmptyOptions(q.options).length > 0;
                const hasUrduOpts = getNonEmptyOptions(q.optionsUrdu).length > 0;
                const isDualRow = medium === 'Both' && hasEngOpts && hasUrduOpts;
                const qOptDir: 'rtl' | 'ltr' =
                  medium === 'Urdu' || (!hasEngOpts && hasUrduOpts) ? 'rtl' : 'ltr';
                const hasLongOption = activeOptions.some((opt, oIdx) => {
                  const engLen = cleanText(q.options?.[oIdx] || opt).length;
                  const urdLen = cleanText(q.optionsUrdu?.[oIdx] || opt).length;
                  const activeLen = medium === 'Urdu' ? (urdLen || engLen) : (engLen || urdLen);
                  return activeLen > (isCompactMcqMode ? 28 : 24);
                });
                const singleMediumLayoutClass = hasLongOption
                  ? (isCompactMcqMode ? 'flex flex-wrap items-baseline gap-x-6 gap-y-0' : 'flex flex-wrap items-baseline gap-x-12 gap-y-1')
                  : (isCompactMcqMode ? 'grid grid-cols-4 gap-x-4 gap-y-0 w-full' : 'grid grid-cols-4 gap-x-6 gap-y-1 w-full');

                questionItems.push({
                  qBlockId,
                  qBreak,
                  node: (
                    <div
                      key={qBlockId}
                      style={{
                        fontSize: mcqQuestionFontSize,
                        paddingBottom: isLastInPart ? '0px' : effectiveMcqPaddingBottom,
                        marginBottom: isLastInPart ? '0px' : effectiveMcqMarginBottom
                      }}
                      className="break-inside-avoid"
                    >
                      {pqIdx === 0 && Boolean(part.label) && (
                        <div
                          lang={isPartUrdu ? getRtlLang(part.label, subject) : undefined}
                          style={{
                            fontSize: mcqQuestionFontSize,
                            fontFamily: isPartUrdu ? getRtlFontStack(part.label, subject) : englishFontStack,
                            lineHeight: mcqLineHeightOverride ? (isPartUrdu ? getRtlLineHeight(part.label, mcqLineHeightOverride.urdu) : mcqLineHeightOverride.eng) : (isPartUrdu ? getRtlLineHeight(part.label) : dynamicLineHeight),
                            fontWeight: 700
                          }}
                          className={`font-bold ${isBoardEnglishPaper ? '' : 'italic opacity-90 '} ${isCompactMcqMode ? 'mb-0 mt-0' : 'mb-1 mt-0.5'} border-l-4 border-black pl-2 text-black ${
                            isPartUrdu ? `${getRtlFontClass(part.label, subject)} text-right border-l-0 border-r-4 pr-2` : ''
                          }`}
                          dir={isPartUrdu ? 'rtl' : 'ltr'}
                        >
                          {renderFormattedText(part.label)}
                        </div>
                      )}
                      <div className="font-semibold w-full text-black">{renderQuestionText(q, runningMCQCounter, undefined, undefined, false, false, mcqLineHeightOverride)}</div>
                      <div
                        className={`${isDualRow ? `grid ${effectiveMcqOptionGrid}` : singleMediumLayoutClass} ${
                          qOptDir === 'rtl' ? 'pr-4' : 'pl-4'
                        } ${isCompactMcqMode ? 'mt-0' : 'mt-0.5'}`}
                        dir={qOptDir}
                      >
                        {activeOptions.map((_, oIdx) => (
                          <div key={oIdx} style={{ fontSize: mcqOptionFontSize }} className="inline-flex items-baseline gap-1.5">
                            <span className="font-bold text-black shrink-0 inline-block" dir="ltr" style={{ fontFamily: englishFontStack, unicodeBidi: 'isolate' }}>
                              ({String.fromCharCode(65 + oIdx)})
                            </span>
                            <div className="inline-block">{renderOptionContent(q, oIdx, mcqLineHeightOverride)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                });
              });
            });
          } else {
            sectionQuestions.forEach((q, qIdx) => {
              runningMCQCounter++;
              const isFirstInSec = qIdx === 0;
              const qBlockId = `mcq-${idx}-${q.id}-${runningMCQCounter}`;
              const qBreak = isFirstInSec ? undefined : pageBreakMap[qBlockId];
              const isLastMCQ = qIdx === sectionQuestions.length - 1;
              const activeOptions = getActiveOptionsForQuestion(q);
              const hasEngOpts = getNonEmptyOptions(q.options).length > 0;
              const hasUrduOpts = getNonEmptyOptions(q.optionsUrdu).length > 0;
              const isDualRow = medium === 'Both' && hasEngOpts && hasUrduOpts;
              const qOptDir: 'rtl' | 'ltr' =
                medium === 'Urdu' || (!hasEngOpts && hasUrduOpts) ? 'rtl' : 'ltr';
              const hasLongOption = activeOptions.some((opt, oIdx) => {
                const engLen = cleanText(q.options?.[oIdx] || opt).length;
                const urdLen = cleanText(q.optionsUrdu?.[oIdx] || opt).length;
                const activeLen = medium === 'Urdu' ? (urdLen || engLen) : (engLen || urdLen);
                return activeLen > (isCompactMcqMode ? 28 : 24);
              });
              const singleMediumLayoutClass = hasLongOption
                ? (isCompactMcqMode ? 'flex flex-wrap items-baseline gap-x-6 gap-y-0' : 'flex flex-wrap items-baseline gap-x-12 gap-y-1')
                : (isCompactMcqMode ? 'grid grid-cols-4 gap-x-4 gap-y-0 w-full' : 'grid grid-cols-4 gap-x-6 gap-y-1 w-full');

              questionItems.push({
                qBlockId,
                qBreak,
                node: (
                  <div
                    key={qBlockId}
                    style={{
                      fontSize: mcqQuestionFontSize,
                      paddingBottom: isLastMCQ ? '0px' : effectiveMcqPaddingBottom,
                      marginBottom: isLastMCQ ? '0px' : effectiveMcqMarginBottom
                    }}
                    className="break-inside-avoid"
                  >
                    <div className="font-semibold w-full text-black">{renderQuestionText(q, runningMCQCounter, undefined, undefined, false, false, mcqLineHeightOverride)}</div>
                    <div
                      className={`${isDualRow ? `grid ${effectiveMcqOptionGrid}` : singleMediumLayoutClass} ${
                        qOptDir === 'rtl' ? 'pr-4' : 'pl-4'
                      } ${isCompactMcqMode ? 'mt-0' : 'mt-0.5'}`}
                      dir={qOptDir}
                    >
                      {activeOptions.map((_, oIdx) => (
                        <div key={oIdx} style={{ fontSize: mcqOptionFontSize }} className="inline-flex items-baseline gap-1.5">
                          <span className="font-bold text-black shrink-0 inline-block" dir="ltr" style={{ fontFamily: englishFontStack, unicodeBidi: 'isolate' }}>
                            ({String.fromCharCode(65 + oIdx)})
                          </span>
                          <div className="inline-block">{renderOptionContent(q, oIdx, mcqLineHeightOverride)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              });
            });
          }
        } else if (isGroupedSubPartSection(section)) {
          const groupedParts = getGroupedSubPartQuestions(section, sectionQuestions);
          const qBlockId = `q-${idx}-0`;
          questionItems.push({
            qBlockId,
            qBreak: undefined,
            node: (
              <div
                key={qBlockId}
                className="flex flex-col break-inside-avoid space-y-0"
              >
                {section.subParts!.map((part, pIdx) => {
                  const partQs = groupedParts[pIdx] || [];
                  if (partQs.length === 0) return null;
                  const isLastSubPart = pIdx === section.subParts!.length - 1;
                  const partTypeUpper = (part.type || section.type || '').trim().toUpperCase();
                  const isInlineTopicPart = isEnglishPaper && (
                    ['ESSAY', 'PARAGRAPH'].includes(partTypeUpper) ||
                    (is11thEnglishPaper && partTypeUpper === 'STORY')
                  );
                  const showHeadingLabel = Boolean(part.label?.trim());

                  return (
                    <React.Fragment key={part.id || pIdx}>
                      {part.isAlternative && pIdx > 0 && (
                        <div className="flex items-center justify-center my-0.5 opacity-90" dir="ltr">
                          <span className="text-[0.8em] font-bold tracking-widest uppercase px-2 py-0 text-black">
                            (OR) {medium === 'Both' ? '/ یا' : ''}
                          </span>
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: styles.questionText,
                          marginBottom: isLastSubPart ? '0px' : subPartMarginBottom
                        }}
                        className={`flex gap-1.5 items-start ${part.isAlternative ? 'mt-0.5' : ''}`}
                      >
                        <div className="flex-grow min-w-0">
                          {showHeadingLabel && (
                            <div
                              className={`font-bold text-black mb-1 ${isUrduText(part.label) ? `${getRtlFontClass(part.label, subject)} text-right` : ''}`}
                              dir={isUrduText(part.label) ? 'rtl' : 'ltr'}
                              lang={isUrduText(part.label) ? getRtlLang(part.label, subject) : undefined}
                              style={{
                                fontSize: styles.questionText,
                                fontFamily: isUrduText(part.label) ? getRtlFontStack(part.label, subject) : englishFontStack,
                                lineHeight: isUrduText(part.label) ? getRtlLineHeight(part.label) : dynamicLineHeight,
                                fontWeight: 700
                              }}
                            >
                              {renderFormattedText(part.label)}
                            </div>
                          )}
                          {isInlineTopicPart ? (
                            renderInlineTopicsRow(partQs, 'pl-3')
                          ) : (
                            <div className="space-y-0.5 pl-3">
                              {partQs.map((pq, pqIdx) => (
                                <div key={pq.id || pqIdx}>
                                  {renderQuestionText(
                                    pq,
                                    partQs.length > 1 ? `(${String.fromCharCode(97 + pqIdx)})` : '',
                                    undefined,
                                    undefined,
                                    partQs.length === 1,
                                    false,
                                    undefined,
                                    isBoardEnglishPaper && isBoldPromptHeadingType(part.type || section.type)
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {!section.hideSubPartMarks && (
                          <span className="text-[0.8em] font-bold whitespace-nowrap ml-2 text-black shrink-0" style={{ lineHeight: dynamicLineHeight }}>
                            ({part.marks})
                          </span>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            )
          });
        } else if (
          isEnglishPaper &&
          (!section.subParts || section.subParts.length === 0) &&
          (
            ['ESSAY', 'PARAGRAPH'].includes((section.type || '').trim().toUpperCase()) ||
            (is11thEnglishPaper && (section.type || '').trim().toUpperCase() === 'STORY')
          )
        ) {
          const qBlockId = `q-${idx}-0`;
          questionItems.push({
            qBlockId,
            qBreak: undefined,
            node: (
              <div
                key={qBlockId}
                className="flex flex-col break-inside-avoid w-full"
              >
                {renderInlineTopicsRow(sectionQuestions, 'pl-3')}
              </div>
            )
          });
        } else {
          const isSubPartMode = section.subParts && section.subParts.length > 0;
          const partsPerUnit = isSubPartMode ? section.subParts!.length : 1;
          const totalUnits = Math.ceil(sectionQuestions.length / partsPerUnit);
          const isShortOrLong = ['SHORT', 'LONG'].includes(section.type.toUpperCase());

          Array.from({ length: totalUnits }).forEach((_, unitIdx) => {
            localQuestionCounter++;
            const startIndex = unitIdx * partsPerUnit;
            const unitQuestions = sectionQuestions.slice(startIndex, startIndex + partsPerUnit);
            const isLastUnit = unitIdx === totalUnits - 1;
            const isFirstInSec = unitIdx === 0;
            const qBlockId = `q-${idx}-${unitIdx}`;
            const qBreak = isFirstInSec ? undefined : pageBreakMap[qBlockId];

            const counterLabel = section.firstPartPrefix
              ? (isFirstInSec ? section.firstPartPrefix : '')
              : isIdioms
              ? `${toRoman(localQuestionCounter)}.`
              : (isSentences || isVoice)
              ? `(${toRoman(localQuestionCounter)})`
              : localQuestionCounter;

            questionItems.push({
              qBlockId,
              qBreak,
              node: (
                <div
                  key={qBlockId}
                  style={{
                    paddingBottom: (isGridSection || isLastUnit) ? '0px' : questionPaddingBottom,
                    marginBottom: (isGridSection || isLastUnit) ? '0px' : questionMarginBottom
                  }}
                  className={`flex flex-col break-inside-avoid ${centerGridItems ? 'items-center text-center' : ''}`}
                >
                  {isSubPartMode ? (
                    <div className="space-y-0">
                      {!skipNumbering && section.type.toUpperCase() !== 'LONG' && (
                        <div className="font-bold text-black" style={{ fontSize: styles.questionText, lineHeight: dynamicLineHeight }}>
                          {localQuestionCounter}.
                        </div>
                      )}

                      {section.type === 'Passage' && (
                        <div className="font-bold underline ml-4 mb-1 mt-1 text-black" style={{ fontSize: styles.questionText, fontFamily: englishFontStack, fontWeight: 700 }}>
                          Questions:
                        </div>
                      )}

                      <div className={`${(skipNumbering || baseDir === 'rtl' || gridDir === 'rtl') ? 'pr-0' : 'pl-3'} space-y-0`}>
                        {section.subParts!.map((part, pIdx) => {
                          const q = unitQuestions[pIdx];
                          if (!q) return null;
                          const isLastSubPart = pIdx === section.subParts!.length - 1;
                          const isParaphrase = part.type === 'Paraphrase';
                          const isLong = section.type.toUpperCase() === 'LONG';
                          const subLabel = (section as any).hideSubPartNumbering ? '' : part.label;
                          const hasBlockInstruction = Boolean(
                            section.fixedHeading && part.label?.trim() && (part.isAlternative || (pIdx === 0 && section.firstPartPrefix))
                          );
                          let counter: any = subLabel;
                          if (section.firstPartPrefix) {
                            counter = pIdx === 0 && !hasBlockInstruction ? section.firstPartPrefix : '';
                          } else if (isLong) {
                            const titleStr = section.titleUrdu || section.title || '';
                            const titleMatch = titleStr.match(/(?:Q\.?\s*|سوال نمبر\s*|سوال\s*)(\d+)/i);
                            const qNum = titleMatch ? parseInt(titleMatch[1], 10) + localQuestionCounter - 1 : idx + localQuestionCounter;
                            const prefixEng = `Q${qNum}. `;
                            const prefixUrdu = `سوال ${qNum}: `;

                            if (pIdx === 0) {
                              counter = {
                                eng: <span className="flex gap-1 font-bold"><span>{prefixEng}</span><span>{subLabel}</span></span>,
                                urdu: <span className="flex gap-1 font-bold"><span>{prefixUrdu}</span><span>{subLabel}</span></span>
                              };
                            } else {
                              counter = {
                                eng: <span className="flex gap-1 font-bold"><span className="invisible">{prefixEng}</span><span>{subLabel}</span></span>,
                                urdu: <span className="flex gap-1 font-bold"><span className="invisible">{prefixUrdu}</span><span>{subLabel}</span></span>
                              };
                            }
                          }
                          const shouldHideSubCounter = Boolean(
                            hasBlockInstruction ||
                            part.isAlternative ||
                            (section as any).hideSubPartNumbering ||
                            (counter === '' || counter === null || counter === undefined)
                          );
                          const qWithMeta = { ...q, type: part.type || q.type, isParaphrase } as any;
                          return (
                            <React.Fragment key={part.id || pIdx}>
                              {part.isAlternative && pIdx > 0 && (
                                is11thEnglishPaper && normalizedSecType === 'letter' ? (
                                  <div
                                    className="w-full text-center my-1 font-bold uppercase tracking-wider text-black"
                                    style={{ fontSize: styles.questionText, lineHeight: '1.2' }}
                                  >
                                    OR
                                  </div>
                                ) : (
                                  <div
                                    className="w-full text-center my-1 font-black italic uppercase tracking-[0.4em] text-black"
                                    style={{ fontSize: `calc(${styles.questionText} * 0.95)`, lineHeight: '1.15' }}
                                  >
                                    (OR)
                                  </div>
                                )
                              )}
                              <div
                                style={{
                                  fontSize: styles.questionText,
                                  marginBottom: isLastSubPart ? '0px' : subPartMarginBottom
                                }}
                                className={`flex gap-1.5 items-start ${part.isAlternative ? 'mt-0.5' : ''}`}
                              >
                                <div className="flex-grow min-w-0">
                                  {hasBlockInstruction && (
                                    <div
                                      className={`font-bold text-black mb-1 ${isUrduText(part.label) ? `${getRtlFontClass(part.label, subject)} text-right` : ''}`}
                                      dir={isUrduText(part.label) ? 'rtl' : 'ltr'}
                                      lang={isUrduText(part.label) ? getRtlLang(part.label, subject) : undefined}
                                      style={{
                                        fontSize: styles.questionText,
                                        fontFamily: isUrduText(part.label) ? getRtlFontStack(part.label, subject) : englishFontStack,
                                        lineHeight: isUrduText(part.label) ? getRtlLineHeight(part.label) : dynamicLineHeight,
                                        fontWeight: 700
                                      }}
                                    >
                                      {pIdx === 0 && section.firstPartPrefix ? `${section.firstPartPrefix} ` : ''}
                                      {renderFormattedText(part.label)}
                                    </div>
                                  )}
                                  {renderQuestionText(
                                    qWithMeta,
                                    (part.isAlternative || hasBlockInstruction) ? '' : counter,
                                    undefined,
                                    undefined,
                                    shouldHideSubCounter,
                                    centerGridItems,
                                    undefined,
                                    isBoardEnglishPaper && !isParaphrase && isBoldPromptHeadingType(part.type || section.type)
                                  )}
                                </div>
                                {!section.hideSubPartMarks && (
                                  <span className="text-[0.8em] font-bold whitespace-nowrap ml-2 text-black shrink-0" style={{ lineHeight: dynamicLineHeight }}>
                                    ({part.marks})
                                  </span>
                                )}
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: styles.questionText }} className="w-full flex justify-between items-start">
                      <div className="flex-grow min-w-0">
                        {renderQuestionText(
                          sectionQuestions[startIndex],
                          counterLabel,
                          undefined,
                          undefined,
                          Boolean((section.firstPartPrefix && !isFirstInSec) || counterLabel === ''),
                          centerGridItems,
                          undefined,
                          isBoardEnglishPaper && isBoldPromptHeadingType(section.type)
                            ? ((section.type || '').trim().toLowerCase().includes('critical') ? 'first-line' : true)
                            : false
                        )}
                      </div>
                      {!section.hideSubPartMarks && (subject || '').toLowerCase().includes('english') && !isGridSection && (
                        <span className="text-[0.8em] font-bold ml-2 text-black shrink-0" style={{ lineHeight: dynamicLineHeight }}>
                          ({section.marksPerQuestion})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            });
          });
        }

        const chunks: typeof questionItems[] = [];
        questionItems.forEach((item, itemIdx) => {
          if (itemIdx === 0 || !item.qBreak) {
            if (chunks.length === 0) chunks.push([]);
            chunks[chunks.length - 1].push(item);
          } else {
            chunks.push([item]);
          }
        });

        const questionsWrapperClass =
          isObjectiveSection
            ? 'grid grid-cols-1 text-black'
            : isGridSection
            ? `grid ${gridCols} ${is10thNarrationGrid ? 'gap-x-5 gap-y-1' : isPairOfWordsGrid ? 'gap-x-4 gap-y-1' : 'gap-x-4 gap-y-0.5'}`
            : 'text-black';
        const questionsWrapperStyle = isObjectiveSection ? { gap: effectiveMcqGapValue } : undefined;
        const questionsWrapperDir = isObjectiveSection ? baseDir : gridDir;

        const secPartType: 'objective' | 'subjective' = isObjectiveSection ? 'objective' : 'subjective';
        ensurePageForBreak(secHeaderBreak, secPartType);

        if (bubbleSheetPosition === 'above_mcq' && section.id === firstMCQSectionId) {
          ensurePageForBreak(pageBreakMap['mcq-bubble-sheet-above'], 'objective');
          const aboveBubble = renderBubbleSheetBox('mcq-bubble-sheet-above');
          if (aboveBubble) pushToCurrent(<div key="two-up-bubble-above">{aboveBubble}</div>);
        }

        pushToCurrent(
          <div
            key={`${secIdKey}-first`}
            style={{ marginBottom: idx < sections.length - 1 && chunks.length === 1 ? sectionMarginBottom : '0px' }}
          >
            {showHeading && (
              <div
                className={`text-center mt-0.5 mb-0.5 font-bold tracking-widest py-0.5 text-black ${
                  isUrduText(actualHeading) ? getRtlFontClass(actualHeading, subject) : ''
                }`}
                lang={isUrduText(actualHeading) ? getRtlLang(actualHeading, subject) : undefined}
                style={{
                  fontSize: customTitleSize,
                  lineHeight: '1.3',
                  fontWeight: 700,
                  fontFamily: isUrduText(actualHeading) ? getRtlFontStack(actualHeading, subject) : englishFontStack
                }}
                dir={isUrduText(actualHeading) ? 'rtl' : 'ltr'}
              >
                ( {renderFormattedText(actualHeading)}{' '}
                {medium === 'Both' && translateHeadingToUrdu(actualHeading) ? `/ ${translateHeadingToUrdu(actualHeading)}` : ''} )
              </div>
            )}
            <div className={showQuestionBorder ? 'border-[1.5px] border-black px-2 py-1 rounded-sm' : 'px-0.5 py-0.5'}>
              {!section.hideMainHeading && Boolean(section.title?.trim() || section.titleUrdu?.trim()) && (
                <div
                  style={{ fontSize: customTitleSize, lineHeight: '1.4', fontWeight: 700, fontFamily: englishFontStack }}
                  className={`font-bold mb-1 ${showQuestionBorder ? 'border-b-[1.5px] border-black pb-1' : 'pb-0.5'} pt-0.5 text-black`}
                >
                  {medium === 'Both' && section.titleUrdu ? (
                    <div className="flex flex-col w-full">
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <div className="text-left font-bold" dir="ltr" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }}>
                          <h3 className={`font-bold ${section.fixedHeading ? '' : 'uppercase '}whitespace-pre-wrap m-0`} style={{ fontSize: customTitleSize, fontFamily: englishFontStack, fontWeight: 700 }}>{renderFormattedText(section.title?.trim())}</h3>
                        </div>
                        <div className="text-center font-bold whitespace-nowrap px-2" dir="ltr" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }}>
                          {getMarksCalc(section, false)}
                        </div>
                        <div className={`text-right font-bold ${getRtlFontClass(section.titleUrdu, subject)} whitespace-pre-wrap`} lang={getRtlLang(section.titleUrdu, subject)} style={{ fontSize: customTitleSize, fontFamily: getRtlFontStack(section.titleUrdu, subject), lineHeight: isArabicText(section.titleUrdu, subject) ? '1.8' : '1.5', fontWeight: 700 }} dir="rtl">
                          {renderFormattedText(section.titleUrdu?.trim())}
                        </div>
                      </div>
                    </div>
                  ) : medium === 'Urdu' ? (
                    <div className={`flex justify-between items-center font-bold ${getRtlFontClass(section.titleUrdu || section.title, subject)}`} lang={getRtlLang(section.titleUrdu || section.title, subject)} style={{ fontSize: customTitleSize, fontFamily: getRtlFontStack(section.titleUrdu || section.title, subject), lineHeight: isArabicText(section.titleUrdu || section.title, subject) ? '1.8' : '1.5', fontWeight: 700 }} dir="rtl">
                      <h3 className={`font-bold ${section.fixedHeading ? '' : 'uppercase '}whitespace-pre-wrap m-0`} style={{ fontSize: customTitleSize, fontFamily: getRtlFontStack(section.titleUrdu || section.title, subject), fontWeight: 700 }}>{renderFormattedText((section.titleUrdu || section.title)?.trim())}</h3>
                      <div className="font-bold whitespace-nowrap" dir="ltr" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }}>
                        {getMarksCalc(section, true)}
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center font-bold" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, lineHeight: '1.35', fontWeight: 700 }} dir="ltr">
                      <h3 className={`font-bold ${section.fixedHeading ? '' : 'uppercase '}whitespace-pre-wrap m-0`} style={{ fontSize: customTitleSize, fontFamily: englishFontStack, fontWeight: 700 }}>{renderFormattedText(section.title?.trim())}</h3>
                      <div className="font-bold whitespace-nowrap" style={{ fontSize: customTitleSize, fontFamily: englishFontStack, fontWeight: 700 }}>
                        {getMarksCalc(section, false)}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className={questionsWrapperClass} style={questionsWrapperStyle} dir={questionsWrapperDir}>
                {(chunks[0] || []).map(it => it.node)}
              </div>
              {chunks.length <= 1 && renderAlternativeFooter(section)}
            </div>
          </div>
        );

        chunks.slice(1).forEach((chunk, chunkIdx) => {
          const firstItem = chunk[0];
          if (!firstItem) return;
          const isFinalChunk = chunkIdx === chunks.length - 2;
          ensurePageForBreak(firstItem.qBreak || { endedPage: pages.length, nextPage: pages.length + 1 }, secPartType);
          pushToCurrent(
            <div
              key={`${secIdKey}-chunk-${chunkIdx + 1}`}
              style={{ marginBottom: idx < sections.length - 1 && isFinalChunk ? sectionMarginBottom : '0px' }}
              className={showQuestionBorder ? 'border-[1.5px] border-black px-2 py-1 rounded-sm' : 'px-0.5 py-0.5'}
            >
              <div className={questionsWrapperClass} style={questionsWrapperStyle} dir={questionsWrapperDir}>
                {chunk.map(it => it.node)}
              </div>
              {isFinalChunk && renderAlternativeFooter(section)}
            </div>
          );
        });

        if (bubbleSheetPosition === 'below_mcq' && section.id === lastMCQSectionId) {
          ensurePageForBreak(pageBreakMap['mcq-bubble-sheet-below'], 'objective');
          const belowBubble = renderBubbleSheetBox('mcq-bubble-sheet-below');
          if (belowBubble) pushToCurrent(<div key="two-up-bubble-below">{belowBubble}</div>);
        }
      });

      if (bubbleSheetPosition === 'paper_end') {
        ensurePageForBreak(pageBreakMap['mcq-bubble-sheet-end'], firstSubjectiveSectionId ? 'subjective' : 'objective');
        const endBubble = renderBubbleSheetBox('mcq-bubble-sheet-end');
        if (endBubble) pushToCurrent(<div key="two-up-bubble-end">{endBubble}</div>);
      }
    }

    // Always place MCQ Answer Key on its own separate final page when visible
    const answerKeyBox = renderAnswerKeyBox('');
    if (answerKeyBox) {
      pages.push({
        pageNum: pages.length + 1,
        partType: 'objective',
        isAnswerKeyPage: true,
        items: [<div key="dedicated-answer-key">{answerKeyBox}</div>]
      });
    }

    return pages;
  };

  const renderStaticPageWatermark = () => {
    if (!displayWatermarkUrl || effectiveWatermarkPercent <= 0) return null;
    return (
      <div
        className="pointer-events-none select-none z-0 flex items-center justify-center"
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: '240px',
          height: '240px',
          opacity: effectiveWatermarkPercent / 100
        }}
        aria-hidden="true"
      >
        <img
          src={displayWatermarkUrl}
          alt=""
          className="w-full h-full object-contain grayscale"
          style={{ filter: 'grayscale(100%)' }}
        />
      </div>
    );
  };

  const logicalPages = buildDiscreteLogicalPages();
  const paperPageCount = Math.max(1, logicalPages.filter(p => !p.isAnswerKeyPage).length);

  // In 2 Pages / Sheet mode, duplicate the exact same page side-by-side (left & right) on each landscape sheet
  const twoUpSheets: Array<[
    (typeof logicalPages)[number],
    (typeof logicalPages)[number]
  ]> = isTwoPerSheet ? logicalPages.map(page => [page, page]) : [];

  return (
    <div className="print-container">
      <style>{`
        .pdf-exporting .print\\:hidden,
        .pdf-exporting .page-boundary-marker,
        .pdf-exporting .paper-measure-source,
        .pdf-exporting .two-up-measure-source {
          display: none !important;
        }
        ${isTwoPerSheet ? `
        @media print {
          @page {
            size: A4 landscape;
            margin: 4mm;
          }
          body .a4-preview-scaler {
            max-width: 297mm !important;
            width: 289mm !important;
          }
          .paper-measure-source,
          .two-up-measure-source {
            display: none !important;
          }
          .two-up-sheet {
            width: 289mm !important;
            height: 201mm !important;
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 0 !important;
            page-break-after: always !important;
            break-after: page !important;
            overflow: hidden !important;
            border: none !important;
            box-shadow: none !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .two-up-sheet:last-of-type {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .two-up-slot {
            width: 144.5mm !important;
            height: 201mm !important;
            overflow: hidden !important;
            position: relative !important;
          }
          .two-up-page-scaler {
            width: 794px !important;
            height: 1105px !important;
            min-height: 1105px !important;
            display: flex !important;
            flex-direction: column !important;
            transform: scale(0.687) !important;
            transform-origin: top left !important;
            position: relative !important;
          }
        }
        ` : `
        @media print {
          @page {
            size: A4 portrait;
            margin: 5mm;
          }
          .paper-measure-source,
          .two-up-measure-source {
            display: none !important;
          }
          .a4-paper-sheet {
            width: 100% !important;
            min-height: 285mm !important;
            height: 285mm !important;
            padding: 3mm 4mm 2mm 4mm !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            display: flex !important;
            flex-direction: column !important;
            page-break-after: always !important;
            break-after: page !important;
            box-sizing: border-box !important;
          }
          .a4-paper-sheet:last-of-type {
            page-break-after: auto !important;
            break-after: auto !important;
          }
        }
        `}
      `}</style>

      {/* Hidden scale-invariant A4 measurement pass for exact print-preview pagination */}
      <div
        className="paper-measure-source two-up-measure-source print:hidden"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '794px',
          height: 0,
          overflow: 'hidden',
          visibility: 'hidden',
          pointerEvents: 'none',
          zIndex: -1
        }}
      >
        <div
          ref={measureRef}
          className="tex2jax_ignore relative overflow-visible"
          style={{
            width: '794px',
            padding: '14px 16px 12px 16px',
            backgroundColor: '#ffffff',
            color: '#000000',
            fontFamily: fontFamily,
            lineHeight: dynamicLineHeight,
            boxSizing: 'border-box'
          }}
          dir="ltr"
        >
          {renderPaperCopy(0, true)}
        </div>
      </div>

      <div
        id="printable-section"
        ref={containerRef}
        data-pages-per-sheet={isTwoPerSheet ? '2' : '1'}
        className="p-0 tex2jax_ignore relative overflow-visible"
        style={{
          backgroundColor: 'transparent',
          color: '#000000',
          fontFamily: fontFamily,
          lineHeight: dynamicLineHeight,
          boxSizing: 'border-box',
          width: '100%',
          margin: '0 auto'
        }}
        dir="ltr"
      >
        {isTwoPerSheet ? (
          <div className="space-y-6 print:space-y-0">
            {twoUpSheets.map(([leftPage, rightPage], sheetIdx) => (
              <React.Fragment key={`sheet-${sheetIdx}`}>
                <div
                  className="two-up-sheet bg-white grid grid-cols-2 relative overflow-hidden border border-gray-300 shadow-[0_8px_28px_rgba(15,23,42,0.14)] print:border-none print:shadow-none"
                  style={{ width: '1123px', height: '794px', boxSizing: 'border-box' }}
                >
                  {/* LEFT PAGE SLOT */}
                  <div
                    className="two-up-slot relative overflow-hidden border-r border-dashed border-gray-300 print:border-gray-300/60"
                    style={{ width: '561.5px', height: '794px', boxSizing: 'border-box' }}
                  >
                    <div
                      data-logical-page-canvas="true"
                      data-logical-page-num={leftPage.pageNum}
                      className="two-up-page-scaler bg-white relative flex flex-col"
                      style={{
                        width: '794px',
                        minHeight: '1123px',
                        height: '1123px',
                        padding: '14px 16px 12px 16px',
                        boxSizing: 'border-box',
                        transform: 'scale(0.7065)',
                        transformOrigin: 'top left',
                        fontFamily: fontFamily,
                        lineHeight: dynamicLineHeight,
                        color: '#000000'
                      }}
                      dir="ltr"
                    >
                      {renderStaticPageWatermark()}
                      <div className="relative z-10 flex-1 flex flex-col min-h-0">
                        {leftPage.isAnswerKeyPage
                          ? renderAnswerKeyPageHeader()
                          : (leftPage.pageNum === 1 || pageBreakAfterMCQ) && renderPaperHeader(leftPage.partType)}
                        <div className="mt-0.5 flex-1" dir={leftPage.isAnswerKeyPage ? 'ltr' : baseDir}>
                          {leftPage.items}
                        </div>
                        {renderPageFooter(leftPage, paperPageCount)}
                      </div>
                    </div>
                  </div>

                  {/* RIGHT PAGE SLOT (Exact duplicate of Left Page) */}
                  <div
                    className="two-up-slot relative overflow-hidden"
                    style={{ width: '561.5px', height: '794px', boxSizing: 'border-box' }}
                  >
                    <div
                      data-logical-page-duplicate="true"
                      data-logical-page-num={rightPage.pageNum}
                      className="two-up-page-scaler bg-white relative flex flex-col"
                      style={{
                        width: '794px',
                        minHeight: '1123px',
                        height: '1123px',
                        padding: '14px 16px 12px 16px',
                        boxSizing: 'border-box',
                        transform: 'scale(0.7065)',
                        transformOrigin: 'top left',
                        fontFamily: fontFamily,
                        lineHeight: dynamicLineHeight,
                        color: '#000000'
                      }}
                      dir="ltr"
                    >
                      {renderStaticPageWatermark()}
                      <div className="relative z-10 flex-1 flex flex-col min-h-0">
                        {rightPage.isAnswerKeyPage
                          ? renderAnswerKeyPageHeader()
                          : (rightPage.pageNum === 1 || pageBreakAfterMCQ) && renderPaperHeader(rightPage.partType)}
                        <div className="mt-0.5 flex-1" dir={rightPage.isAnswerKeyPage ? 'ltr' : baseDir}>
                          {rightPage.items}
                        </div>
                        {renderPageFooter(rightPage, paperPageCount)}
                      </div>
                    </div>
                  </div>
                </div>
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div className="space-y-6 print:space-y-0">
            {logicalPages.map((page) => (
              <div
                key={`a4-page-${page.pageNum}-${page.isAnswerKeyPage ? 'key' : 'paper'}`}
                data-logical-page-canvas="true"
                data-logical-page-num={page.pageNum}
                className="a4-paper-sheet bg-white relative flex flex-col border border-gray-300 shadow-[0_8px_28px_rgba(15,23,42,0.14)] print:border-none print:shadow-none print:m-0"
                style={{
                  width: '794px',
                  minHeight: '1123px',
                  padding: '14px 16px 12px 16px',
                  boxSizing: 'border-box',
                  fontFamily: fontFamily,
                  lineHeight: dynamicLineHeight,
                  color: '#000000'
                }}
                dir="ltr"
              >
                {renderStaticPageWatermark()}
                <div className="relative z-10 flex-1 flex flex-col min-h-0">
                  {page.isAnswerKeyPage
                    ? renderAnswerKeyPageHeader()
                    : (page.pageNum === 1 || pageBreakAfterMCQ) && renderPaperHeader(page.partType)}
                  <div className="mt-0.5 flex-1" dir={page.isAnswerKeyPage ? 'ltr' : baseDir}>
                    {page.items}
                  </div>
                  {renderPageFooter(page, paperPageCount)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};