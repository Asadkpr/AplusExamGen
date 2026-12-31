import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  FlaskConical,
  Palette,
  Cpu,
  Layers,
  AlertTriangle,
  type LucideIcon,
} from 'lucide-react';
import {
  SubjectCategory,
  SUBJECT_CATEGORY_META,
  groupSubjectsByCategory,
  subscribeSubjectCategoryOverrides,
} from '../services/subjectDisplayUtils';
import { hasArabicScript, getRtlFontClass, getRtlLang } from '../services/scriptUtils';

const CATEGORY_ICONS: Record<SubjectCategory, LucideIcon> = {
  compulsory: BookMarked,
  science: FlaskConical,
  arts: Palette,
  tech: Cpu,
};

interface CategorizedSubjectPickerProps {
  subjects: string[];
  classLevel: string;
  selectedSubject?: string;
  onSelectSubject: (rawSubject: string) => void;
  emptyMessage?: string;
  renderTopRight?: (rawSubject: string) => React.ReactNode;
  renderBadge?: (rawSubject: string) => React.ReactNode;
  renderFooter?: (rawSubject: string) => React.ReactNode;
  cardClassName?: (rawSubject: string) => string;
}

export const CategorizedSubjectPicker: React.FC<CategorizedSubjectPickerProps> = ({
  subjects,
  classLevel,
  selectedSubject,
  onSelectSubject,
  emptyMessage,
  renderTopRight,
  renderBadge,
  renderFooter,
  cardClassName,
}) => {
  const [activeCategory, setActiveCategory] = useState<'all' | SubjectCategory>('all');
  const [overrideVersion, setOverrideVersion] = useState(0);

  useEffect(() => {
    return subscribeSubjectCategoryOverrides(() => {
      setOverrideVersion(v => v + 1);
    });
  }, []);

  const groups = useMemo(
    () => groupSubjectsByCategory(subjects, classLevel),
    [subjects, classLevel, overrideVersion]
  );

  // If current active category is no longer present (e.g. switched class), show all
  const effectiveCategory: 'all' | SubjectCategory =
    activeCategory === 'all' || groups.some(g => g.category === activeCategory)
      ? activeCategory
      : 'all';

  const visibleGroups = useMemo(
    () =>
      effectiveCategory === 'all'
        ? groups
        : groups.filter(g => g.category === effectiveCategory),
    [groups, effectiveCategory]
  );

  if (subjects.length === 0) {
    return (
      <div className="py-20 text-center opacity-60">
        <AlertTriangle size={48} className="mx-auto mb-4 text-[#B0894F]" />
        <p className="font-bold uppercase tracking-widest text-xs text-[#475569]">
          {emptyMessage || `No subjects found for ${classLevel}`}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6">
      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setActiveCategory('all')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold uppercase tracking-wider transition-all ${
            effectiveCategory === 'all'
              ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
              : 'bg-white text-[#334155] border-slate-200 hover:border-[#C29B61] hover:bg-[#FBF9F5]'
          }`}
        >
          <Layers size={14} />
          <span>All</span>
          <span className={`ml-0.5 text-[10px] font-black ${effectiveCategory === 'all' ? 'text-white/80' : 'text-slate-400'}`}>
            ({subjects.length})
          </span>
        </button>

        {groups.map(group => {
          const Icon = CATEGORY_ICONS[group.category];
          const isActive = effectiveCategory === group.category;
          return (
            <button
              key={group.category}
              type="button"
              onClick={() => setActiveCategory(group.category)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold uppercase tracking-wider transition-all ${
                isActive
                  ? group.meta.tabActive
                  : `bg-white ${group.meta.badgeText} ${group.meta.badgeBorder} hover:bg-[#FBF9F5]`
              }`}
            >
              <Icon size={14} />
              <span>{group.meta.label}</span>
              <span className={`ml-0.5 text-[10px] font-black ${isActive ? 'text-white/85' : 'opacity-70'}`}>
                ({group.subjects.length})
              </span>
            </button>
          );
        })}
      </div>

      {/* Categorized Sections */}
      <div className="space-y-6">
        {visibleGroups.map(group => {
          const Icon = CATEGORY_ICONS[group.category];
          const meta = group.meta;
          return (
            <section key={group.category} className="space-y-3">
              {/* Group Header */}
              <div className="flex items-center gap-3">
                <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border ${meta.headerBg} ${meta.headerBorder} ${meta.headerText}`}>
                  <Icon size={15} />
                  <span className="text-xs font-black uppercase tracking-widest">
                    {meta.label}
                  </span>
                  <span className="text-[11px] font-urdu opacity-85">
                    ({meta.labelUrdu})
                  </span>
                  <span className="text-[10px] font-black opacity-75">
                    • {group.subjects.length}
                  </span>
                </div>
                <div className={`flex-1 h-px border-t ${meta.headerBorder}`} />
              </div>

              {/* Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
                {group.subjects.map(subj => {
                  const isSelected = selectedSubject === subj;
                  const isRtl = hasArabicScript(subj);
                  const extraClass = cardClassName ? cardClassName(subj) : '';
                  const categoryMeta = SUBJECT_CATEGORY_META[group.category];

                  return (
                    <div
                      key={subj}
                      title={subj}
                      onClick={() => onSelectSubject(subj)}
                      className={`group relative cursor-pointer rounded-2xl border-2 px-3 py-3.5 flex flex-col items-center justify-center gap-1.5 text-center transition-all duration-200 w-full min-h-[112px] sm:min-h-[124px] overflow-hidden bg-white shadow-sm ${
                        isSelected
                          ? 'border-[#C29B61] bg-[#FBF6EE] shadow-md scale-[1.02]'
                          : `${categoryMeta.cardBorder} ${categoryMeta.cardHoverBorder} hover:bg-[#FBF9F5] hover:-translate-y-0.5`
                      } ${extraClass}`}
                    >
                      <div
                        className={`absolute inset-0 bg-gradient-to-br ${categoryMeta.cardGradFrom} ${categoryMeta.cardGradTo} transition-opacity duration-300 ${
                          isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      />

                      {renderTopRight && renderTopRight(subj)}
                      {renderBadge && renderBadge(subj)}

                      <div
                        className={`relative z-10 transition-colors duration-200 ${
                          isSelected
                            ? 'text-[#B0894F]'
                            : `${categoryMeta.cardIcon} ${categoryMeta.cardHoverIcon}`
                        }`}
                      >
                        <Icon size={22} className="transition-transform duration-200 group-hover:scale-110" />
                      </div>

                      <span
                        dir={isRtl ? 'rtl' : 'ltr'}
                        lang={isRtl ? getRtlLang(subj, subj) : undefined}
                        className={`relative z-10 font-bold leading-snug text-[#0F172A] group-hover:text-[#94703C] transition-colors break-words w-full ${
                          isRtl
                            ? `${getRtlFontClass(subj, subj)} text-sm sm:text-base`
                            : 'text-xs sm:text-[13px]'
                        }`}
                      >
                        {subj}
                      </span>

                      <span className={`relative z-10 text-[9px] font-black uppercase tracking-widest ${categoryMeta.badgeText} opacity-80`}>
                        {categoryMeta.shortLabel}
                      </span>

                      {renderFooter && (
                        <div className="relative z-10 mt-0.5">{renderFooter(subj)}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
