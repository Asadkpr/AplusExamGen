export const ARABIC_FONT_STACK = "'DigitalKhattIndoPak', 'Noto Naskh Arabic', serif";
export const URDU_FONT_STACK = "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif";
export const ENGLISH_FONT_STACK = "'Times New Roman', serif";

const ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

// Characters that belong strictly to Urdu/Persian script and are not used in standard/Quranic Arabic
const URDU_ONLY_CHARS_REGEX = /[\u0679\u067E\u0686\u0688\u0691\u0698\u06A9\u06AF\u06BA\u06BE\u06C1\u06CC\u06D2\u06D3\u06D4\u06F0-\u06F9]/;

// Harakaat / tashkeel / Quranic stop signs / Arabic-specific letter forms (ي ك ة ى أ إ ؤ ئ ه ٱ ٠-٩)
const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0671\u06D6-\u06ED\u08D5-\u08FF]/;
const ARABIC_SPECIFIC_LETTERS_REGEX = /[\u0623\u0624\u0625\u0626\u0629\u0643\u0647\u0649\u064A\u0660-\u0669\uFD3E\uFD3F]/;

export const hasArabicScript = (text?: string): boolean => {
  if (!text) return false;
  return ARABIC_SCRIPT_REGEX.test(text);
};

export const isArabicSubjectName = (subject?: string): boolean => {
  const s = (subject || '').toLowerCase();
  return (
    s.includes('arab') ||
    s.includes('عربی') ||
    s.includes('saraf') ||
    s.includes('nahw') ||
    s.includes('صرف') ||
    s.includes('نحو')
  );
};

export const isQuranicOrArabicSubjectName = (subject?: string): boolean => {
  const s = (subject || '').toLowerCase();
  return (
    isArabicSubjectName(subject) ||
    s.includes('quran') ||
    s.includes("qur'an") ||
    s.includes('قرآن') ||
    s.includes('tajweed') ||
    s.includes('تجوید') ||
    s.includes('hifz') ||
    s.includes('حفظ') ||
    s.includes('nazra') ||
    s.includes('ناظرہ')
  );
};

/**
 * Returns true when text should render in the Arabic IndoPak font (DigitalKhattIndoPak)
 * instead of Urdu Nastaliq (Jameel Noori Nastaleeq).
 */
export const isArabicText = (text?: string, subject?: string): boolean => {
  if (!text || !ARABIC_SCRIPT_REGEX.test(text)) return false;

  // Text containing Urdu-specific letters (پ ٹ چ ڈ ڑ گ ک ہ ی ے ں ھ ۔ ۰-۹) stays in Nastaliq
  if (URDU_ONLY_CHARS_REGEX.test(text)) return false;

  // Pure Arabic subject (Arabic, Sarf, Nahw) with no Urdu-only letters -> Arabic font
  if (isArabicSubjectName(subject)) return true;

  // Any text with Arabic harakaat/tashkeel or Arabic-only letters (ي ك ة ى ه أ إ ؤ ئ ٱ ٠-٩) -> Arabic font
  if (ARABIC_DIACRITICS_REGEX.test(text) || ARABIC_SPECIFIC_LETTERS_REGEX.test(text)) {
    return true;
  }

  // Quranic subjects without Urdu-only characters default to Arabic font
  if (isQuranicOrArabicSubjectName(subject)) return true;

  return false;
};

export const getRtlFontStack = (text?: string, subject?: string): string =>
  isArabicText(text, subject) ? ARABIC_FONT_STACK : URDU_FONT_STACK;

export const getRtlFontClass = (text?: string, subject?: string): string =>
  isArabicText(text, subject) ? 'font-arabic' : 'font-urdu';

export const getRtlLang = (text?: string, subject?: string): 'ar' | undefined =>
  isArabicText(text, subject) ? 'ar' : undefined;

export interface ScriptRun {
  text: string;
  isArabic: boolean;
}

/**
 * Splits a mixed Urdu + Arabic string into runs so inline Arabic verses/phrases
 * (e.g. inside Islamiat or Tarjuma-tul-Quran questions) render in DigitalKhattIndoPak
 * while surrounding Urdu instructions remain in Jameel Noori Nastaleeq.
 */
export const splitInlineArabicRuns = (text: string, subject?: string): ScriptRun[] => {
  if (!text || !ARABIC_SCRIPT_REGEX.test(text)) {
    return [{ text, isArabic: false }];
  }

  // If the entire segment is Arabic, return a single Arabic run
  if (isArabicText(text, subject)) {
    return [{ text, isArabic: true }];
  }

  // Tokenize by whitespace while keeping whitespace tokens intact
  const tokens = text.split(/(\s+)/);
  const runs: ScriptRun[] = [];
  const isArabicWord = (tok: string): boolean => {
    if (!ARABIC_SCRIPT_REGEX.test(tok)) return false;
    if (URDU_ONLY_CHARS_REGEX.test(tok)) return false;
    return (
      ARABIC_DIACRITICS_REGEX.test(tok) ||
      ARABIC_SPECIFIC_LETTERS_REGEX.test(tok) ||
      /[\u0670]/.test(tok)
    );
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;

    if (/^\s+$/.test(tok)) {
      const prevAr = runs.length > 0 && runs[runs.length - 1].isArabic;
      const nextTok = tokens[i + 1] || '';
      const nextAr = isArabicWord(nextTok);
      // Keep whitespace between consecutive Arabic words inside the same Arabic run
      const isAr = prevAr && nextAr;
      if (runs.length > 0 && runs[runs.length - 1].isArabic === isAr) {
        runs[runs.length - 1].text += tok;
      } else {
        runs.push({ text: tok, isArabic: isAr });
      }
      continue;
    }

    // Handle Arabic words that have quotes/ornate parens directly attached
    const ar = isArabicWord(tok);
    if (runs.length > 0 && runs[runs.length - 1].isArabic === ar) {
      runs[runs.length - 1].text += tok;
    } else {
      runs.push({ text: tok, isArabic: ar });
    }
  }

  // Only treat as having Arabic runs if at least one Arabic token was found
  if (!runs.some(r => r.isArabic)) {
    return [{ text, isArabic: false }];
  }

  return runs;
};
