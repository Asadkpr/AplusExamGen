export type PaperHeaderStyle = 'default' | 'sba' | 'layout3' | 'layout4' | 'layout5' | 'layout6' | 'layout7' | 'layout8';

export interface InstituteProfile {
  instituteName: string;
  instituteType: string;
  address: string;
  city: string;
  contactNumber: string;
  logoUrl?: string; // Base64 string for local storage mock
  showLogoOnPapers: boolean;
  showContactOnPapers: boolean;
  saveAsDefault: boolean;
  defaultHeaderStyle?: PaperHeaderStyle;
  showWatermarkOnPapers?: boolean;
  watermarkOpacity?: number; // 0 to 100 percentage
}

export type SubscriptionPlanStatus = 'trial' | 'paid' | 'revoked';

export interface UserSubscription {
  status: SubscriptionPlanStatus;
  planName?: string;
  startedAt: number;
  expiresAt: number | null; // null = no expiry date (unlimited duration)
  dailyPaperLimit: number;  // 0 = unlimited; default 5 for 3-day demo
  monthlyPaperLimit: number; // 0 = unlimited
  chargedPrice?: string;    // Admin-only record of price charged (e.g. "1250", "2500")
  durationMonths?: number;  // Optional duration in months granted by Admin
  updatedAt?: number;
  updatedBy?: string;
  adminNote?: string;
}

export interface PaperUsageStats {
  dailyDate: string;      // YYYY-MM-DD
  dailyCount: number;
  monthlyKey: string;     // YYYY-MM
  monthlyCount: number;
  totalGenerated?: number;
  lastGeneratedAt?: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  mobile: string;
  whatsapp?: string;
  passwordHash: string; // In a real app, never store plain passwords. Simulating hash storage.
  createdAt: number;
  lastActiveAt?: number; // Timestamp of latest login, session activity, or paper generation
  instituteProfile?: InstituteProfile;
  isBlocked?: boolean; // New: Account status
  subscription?: UserSubscription;
  paperUsage?: PaperUsageStats;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: 'general' | 'urgent' | 'update' | 'maintenance';
  createdAt: number;
  author: string;
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
}

export interface Subtopic {
  id: string;
  name: string;
}

// QuestionType is now a string to support custom "Other" types defined by admins
export type QuestionType = string;

export interface Question {
  id: string;
  type: QuestionType;
  text: string;     // English Text
  textUrdu?: string; // Urdu Text
  // Optional properties for questions that have sub-parts (Part A, Part B)
  textPartA?: string;
  textPartB?: string;
  textPartC?: string;
  textPartAUrdu?: string;
  textPartBUrdu?: string;
  textPartCUrdu?: string;
  chapterId: string;
  subtopic?: string; // ID or Name of the subtopic
  marks: number;
  options?: string[]; // For MCQs (English)
  optionsUrdu?: string[]; // For MCQs (Urdu)
  correctAnswer?: string; // For Answer Key (e.g., 'A', 'Newton', etc.)
  targetSectionId?: string; // Links a selected question to a specific section in a pattern
}

export interface Chapter {
  id: string;
  name: string;
  subtopics: Subtopic[];
  availableQuestionTypes: QuestionType[];
}

export interface PaperPatternSectionPart {
  id: string;
  label: string; // e.g. "(a)", "(b)"
  marks: number;
  marksPerQuestion?: number; // New: Marks for each question in this part
  type?: QuestionType; // e.g., 'LONG', 'NUMERICAL', 'SHORT'
  specificChapters?: string[]; // Mandatory chapter numbers for this part
  questionCount?: number; // Specific count for this part (important for English MCQs)
  attemptCount?: number;  // Specific attempt limit for this part
  isAlternative?: boolean; // New: If true, this part is separated by an "OR" from the previous one
}

export interface PaperPatternSection {
  id: string;
  type: QuestionType;
  heading?: string; // New: SECTION - I, SECTION - II etc.
  title: string;
  titleUrdu?: string; // Support for dual-language headings
  titleFontSize?: number; // Adjustable font size for headings
  hideSectionMarks?: boolean; // New: Toggle to hide (2x5=10) calculation
  hideSubPartMarks?: boolean; // New: Toggle to hide individual marks next to questions
  questionCount: number;
  attemptCount: number;
  marksPerQuestion: number;
  subParts?: PaperPatternSectionPart[];
  specificChapters?: string[]; // Mandatory chapter numbers e.g. ["1", "2"]
  fixedHeading?: boolean; // Permanent heading (preserve exact wording/casing; hide heading inputs in CustomPatternModal)
  hideMainHeading?: boolean; // Hide top section title bar in Paper Preview (e.g., 9th English Q.6)
  firstPartPrefix?: string; // Inline bold prefix before the first sub-part (e.g., "Q6.")
  alternativeFooterText?: string; // Optional "(Alternative)" line rendered below questions in the section box (e.g., 9th English Q.8)
  alternativeFooterHeader?: string; // Optional header above alternative footer line (e.g., "Alternate Question for Foreign / English Medium Candidates")
  alternativeFooterPrefix?: string; // Optional custom prefix instead of "(Alternative)" (e.g., "Q.8")
  alternativeFooterTopic?: string; // Optional centered topic line below alternative footer text (e.g., “Village Life”)
}

export interface PaperPattern {
  id: string;
  name: string;
  description: string;
  totalMarks: number;
  sections: PaperPatternSection[];
  subject?: string; // Optional: Link pattern to specific subject
  classLevel?: string; // Optional: Link pattern to specific class
  timeAllowed?: string; // New: e.g. "2:00 Hours"
}

export type BubbleSheetPosition = 'none' | 'above_mcq' | 'below_mcq' | 'paper_end';

export interface SavedPaper {
  id: string;
  title: string; // e.g., "9th Class Physics"
  createdAt: number;
  classLevel: string;
  subject: string;
  totalMarks: number;
  sections: PaperPatternSection[];
  questions: Question[]; // Snapshot of selected questions
  instituteProfile?: InstituteProfile; // Snapshot of institute details at time of generation
  userId: string; // ID of the teacher who created it
  createdBy?: string; // Name of the teacher
  // Metadata for state restoration
  selectedChapterIds?: string[];
  selectedSubtopicIds?: string[];
  formattedChapters?: string; // Human readable chapter list e.g. "1, 2, 5"
  medium?: 'English' | 'Urdu' | 'Both';
  fontSize?: number;
  lineSpacing?: number; // Spacing between questions (0-10 scale)
  timeAllowed?: string; // New: stored from pattern
  objectiveTime?: string; // Separate time allowed for Objective (MCQs) when pageBreakAfterMCQ is ON
  subjectiveTime?: string; // Separate time allowed for Subjective part when pageBreakAfterMCQ is ON
  paperCode?: string; // Automatic 4-digit code
  pageBreakAfterMCQ?: boolean; // Separate MCQs onto page 1, subjective on page 2
  headerStyle?: 'default' | 'sba' | 'layout3' | 'layout4' | 'layout5' | 'layout6' | 'layout7' | 'layout8';
  bubbleSheetPosition?: BubbleSheetPosition;
  watermarkOpacity?: number;
  papersPerSheet?: 1 | 2;
  showQuestionBorder?: boolean;
}

export type PdfCategory =
  | 'smart_syllabus'
  | 'pairing_scheme'
  | 'model_paper'
  | 'mock_test'
  | 'past_papers'
  | 'pectaa_test_series'
  | 'esheet_creation'
  | 'kids_pdf_books';

export interface PdfResource {
  id: string;
  title: string;
  category: PdfCategory;
  classLevel: string;
  subject?: string;
  year?: string;
  description?: string;
  sourceType: 'upload' | 'link';
  externalUrl?: string;
  fileName?: string;
  fileSize?: number;
  chunkCount?: number;
  uploadedBy: string;
  createdAt: number;
  updatedAt?: number;
}

export type ViewState = 
  | 'LOGIN' 
  | 'SIGNUP' 
  | 'INSTITUTE_SETUP' 
  | 'DASHBOARD'
  | 'GENERATE_PAPER'
  | 'SAVED_PAPERS'
  | 'PAPER_PATTERNS'
  | 'PROFILE_SETTINGS'
  | 'HELP_SUPPORT'
  | 'UPLOAD_PAPER'
  | 'MANAGE_CONTENT'
  | 'ABOUT_US'
  | 'TEACHERS_DIRECTORY'
  | 'SUBSCRIPTION_MANAGEMENT'
  | 'NEWS_ANNOUNCEMENTS'
  | 'PDF_LIBRARY';
