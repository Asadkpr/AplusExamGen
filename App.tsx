
import React, { useState, useEffect } from 'react';
import { ViewState, User, PaperPattern, SavedPaper } from './types';
import { subscribeToAuth, logoutUser, refreshUserProfile, resetUserCache, safeSaveSessionUser } from './services/authService';
import { resetPaperCache } from './services/paperService';
import { resetPatternCache } from './services/patternService';
import { resetAnnouncementCache } from './services/announcementService';
import { resetChapterCache } from './services/chapterService';
import { resetSubjectCache } from './services/subjectService';
import { resetQuestionCache } from './services/questionService';
import { resetQuestionTypeCache } from './services/questionTypeService';
import { resetPdfLibraryCache } from './services/pdfLibraryService';
import { syncService } from './services/syncService';
import { useBackHandler, pushBackGuard } from './services/backNavigationService';
import { Login } from './components/Login';
import { SignUp } from './components/SignUp';
import { Dashboard } from './components/Dashboard';
import { InstituteSetup } from './components/InstituteSetup';
import { GeneratePaper } from './components/GeneratePaper';
import { UploadPaper } from './components/UploadPaper';
import { SavedPapers } from './components/SavedPapers';
import { PaperPatterns } from './components/PaperPatterns';
import { HelpSupport } from './components/HelpSupport';
import { AboutUs } from './components/AboutUs';
import { ManageContent } from './components/ManageContent';
import { TeachersDirectory } from './components/TeachersDirectory';
import { SubscriptionManagement } from './components/SubscriptionManagement';
import { SubscriptionLockModal } from './components/SubscriptionLockModal';
import { NewsAnnouncements } from './components/NewsAnnouncements';
import { PdfLibrary } from './components/PdfLibrary';
import { WhatsAppButton } from './components/WhatsAppButton';
import { ThemeProvider } from './context/ThemeContext';
import { LOCAL_STORAGE_SESSION_KEY } from './constants';
import { evaluateUserAccess, syncTrialRolloutAnchor, UserAccessEvaluation } from './services/subscriptionService';

const hasCompletedProfile = (u: User | null | undefined): boolean => {
  if (!u) return false;
  if (u.email === 'admin@aplusexamgen.com' || u.email === 'admin' || u.id === 'local-admin') return true;
  const p = u.instituteProfile;
  if (!p) return false;
  return Boolean(
    p.instituteName?.trim() &&
    p.instituteType?.trim() &&
    p.address?.trim() &&
    p.city?.trim() &&
    p.contactNumber?.trim()
  );
};

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
      if (stored) return JSON.parse(stored);
    } catch (_) {}
    return null;
  });
  const [currentView, setCurrentView] = useState<ViewState>(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_SESSION_KEY);
      if (stored) {
        const u = JSON.parse(stored);
        if (u) {
          if (hasCompletedProfile(u)) {
            return 'DASHBOARD';
          }
          return 'INSTITUTE_SETUP';
        }
      }
    } catch (_) {}
    return 'LOGIN';
  });
  const [isInitializing, setIsInitializing] = useState(false);
  
  const [selectedPatternForGeneration, setSelectedPatternForGeneration] = useState<PaperPattern | undefined>(undefined);
  const [selectedPaperToOpen, setSelectedPaperToOpen] = useState<SavedPaper | undefined>(undefined);
  const [lockModalEval, setLockModalEval] = useState<UserAccessEvaluation | null>(null);
  const [isRefreshingAccess, setIsRefreshingAccess] = useState(false);
  const [hasSeenDemoAlert, setHasSeenDemoAlert] = useState<boolean>(() => {
    return sessionStorage.getItem('aplus_demo_seen') === 'true';
  });

  const handleDismissDemoAlert = () => {
    setHasSeenDemoAlert(true);
    sessionStorage.setItem('aplus_demo_seen', 'true');
  };

  const deepFetchAttempted = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      if (localStorage.getItem('aplus_admin_access_revocation_done_v2') !== 'true') {
        localStorage.removeItem(LOCAL_STORAGE_SESSION_KEY);
        localStorage.setItem('aplus_admin_access_revocation_done_v2', 'true');
        logoutUser().catch(() => {});
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    // Firebase Auth Listener
    const unsubscribe = subscribeToAuth(async (user) => {
      if (user) {
        // --- DEEP CHECK LOGIC (run once per user session to avoid quota drain) ---
        if (!user.instituteProfile && !deepFetchAttempted.current.has(user.id)) {
           deepFetchAttempted.current.add(user.id);
           try {
             const refreshedUser = await refreshUserProfile(user.id);
             if (refreshedUser && refreshedUser.instituteProfile) {
                user = refreshedUser; // Upgrade the user object
                safeSaveSessionUser(user);
             }
           } catch(e) { 
             console.error("Deep fetch failed", e); 
           }
        }
        
        setCurrentUser(user);

        // Smart Redirect: If user has completed profile, go to Dashboard. Otherwise mandatory Setup.
        if (currentView === 'LOGIN' || currentView === 'SIGNUP' || currentView === 'INSTITUTE_SETUP') {
          if (hasCompletedProfile(user)) {
            setCurrentView('DASHBOARD');
          } else {
            setCurrentView('INSTITUTE_SETUP');
          }
        }
      } else {
        // User is logged out
        setCurrentUser(null);
        if (currentView !== 'LOGIN' && currentView !== 'SIGNUP') {
          setCurrentView('LOGIN');
        }
      }
      setIsInitializing(false);
    });

    return () => {
      unsubscribe();
    }
  }, []);

  // Synchronize browser favicon with admin/institute profile logo or /logo.png
  useEffect(() => {
    const faviconUrl = currentUser?.instituteProfile?.logoUrl || '/logo.png';
    const link: HTMLLinkElement | null = document.querySelector("link[rel~='icon']");
    if (link) {
      link.href = faviconUrl;
    }
  }, [currentUser?.instituteProfile?.logoUrl]);

  // Keep non-admin user's subscription & usage synced whenever returning to Dashboard
  useEffect(() => {
    if (currentView !== 'DASHBOARD' || !currentUser || isAdminUser(currentUser)) return;
    let active = true;
    refreshUserProfile(currentUser.id)
      .then((fresh) => {
        if (!active || !fresh) return;
        const merged: User = { ...currentUser, ...fresh, id: currentUser.id };
        setCurrentUser(merged);
        safeSaveSessionUser(merged);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [currentView, currentUser?.id]);

  const invalidateAppCaches = (userId?: string, isAdmin?: boolean) => {
    resetUserCache();
    resetPaperCache();
    resetPatternCache();
    resetAnnouncementCache();
    resetChapterCache();
    resetSubjectCache();
    resetQuestionCache();
    resetQuestionTypeCache();
    resetPdfLibraryCache();
    syncService.clearCache();
    if (userId) {
      syncService.refreshServerCounts(userId, isAdmin);
    }
  };

  const handleLogout = async () => {
    localStorage.removeItem(LOCAL_STORAGE_SESSION_KEY);
    sessionStorage.removeItem('aplus_demo_seen');
    setHasSeenDemoAlert(false);
    setCurrentUser(null);
    setCurrentView('LOGIN');
    invalidateAppCaches();
    await logoutUser();
  };

  const handleAuthSuccess = async (user: User) => {
    sessionStorage.removeItem('aplus_demo_seen');
    setHasSeenDemoAlert(false);
    const isAdmin = user.email === 'admin' || user.email === 'admin@aplusexamgen.com' || user.id === 'local-admin';
    invalidateAppCaches(user.id, isAdmin);
    if (!user.instituteProfile) {
       try {
         const fresh = await refreshUserProfile(user.id);
         if (fresh && fresh.instituteProfile) {
            user = fresh;
            safeSaveSessionUser(user);
         }
       } catch(e) { /* ignore */ }
    }

    setCurrentUser(user);
    if (hasCompletedProfile(user)) {
      setCurrentView('DASHBOARD');
    } else {
      setCurrentView('INSTITUTE_SETUP');
    }
  };

  const handleProfileSetupSuccess = (updatedUser: User) => {
    setCurrentUser(updatedUser);
    safeSaveSessionUser(updatedUser);
    setCurrentView('DASHBOARD');
  };

  const isAdminUser = (u: User | null | undefined): boolean => {
    if (!u) return false;
    return u.email === 'admin' || u.email === 'admin@aplusexamgen.com' || u.id === 'local-admin';
  };

  const handleUserUpdated = (updated: User) => {
    setCurrentUser(updated);
    safeSaveSessionUser(updated);
  };

  const refreshLiveUserAccess = async (): Promise<{ user: User; evaluation: UserAccessEvaluation } | null> => {
    if (!currentUser) return null;
    if (isAdminUser(currentUser)) {
      return { user: currentUser, evaluation: evaluateUserAccess(currentUser) };
    }
    try {
      await syncTrialRolloutAnchor();
      const fresh = await refreshUserProfile(currentUser.id);
      const merged: User = fresh ? { ...currentUser, ...fresh, id: currentUser.id } : currentUser;
      if (fresh) {
        handleUserUpdated(merged);
      }
      return { user: merged, evaluation: evaluateUserAccess(merged) };
    } catch (_) {
      return { user: currentUser, evaluation: evaluateUserAccess(currentUser) };
    }
  };

  const handleRefreshModalAccess = async () => {
    setIsRefreshingAccess(true);
    try {
      const res = await refreshLiveUserAccess();
      if (res && res.evaluation.canGeneratePaper) {
        setLockModalEval(null);
      } else if (res) {
        setLockModalEval(res.evaluation);
      }
    } finally {
      setIsRefreshingAccess(false);
    }
  };

  const handleDashboardNavigate = async (view: ViewState) => {
    const adminOnlyViews: ViewState[] = [
      'UPLOAD_PAPER',
      'MANAGE_CONTENT',
      'PAPER_PATTERNS',
      'TEACHERS_DIRECTORY',
      'SUBSCRIPTION_MANAGEMENT',
      'PDF_LIBRARY',
    ];
    if (adminOnlyViews.includes(view) && !isAdminUser(currentUser)) {
      setCurrentView('DASHBOARD');
      return;
    }
    if (view === 'GENERATE_PAPER' && currentUser && !isAdminUser(currentUser)) {
      const res = await refreshLiveUserAccess();
      if (res && !res.evaluation.canGeneratePaper) {
        setLockModalEval(res.evaluation);
        return;
      }
    }
    if (view === 'PROFILE_SETTINGS') {
      setCurrentView('INSTITUTE_SETUP');
    } else {
      setSelectedPatternForGeneration(undefined);
      setSelectedPaperToOpen(undefined);
      setCurrentView(view);
    }
  };

  const handleUsePattern = async (pattern: PaperPattern) => {
    if (currentUser && !isAdminUser(currentUser)) {
      const res = await refreshLiveUserAccess();
      if (res && !res.evaluation.canGeneratePaper) {
        setLockModalEval(res.evaluation);
        return;
      }
    }
    setSelectedPatternForGeneration(pattern);
    setSelectedPaperToOpen(undefined);
    setCurrentView('GENERATE_PAPER');
  };

  const handleOpenPaper = async (paper: SavedPaper) => {
    if (currentUser && !isAdminUser(currentUser)) {
      const res = await refreshLiveUserAccess();
      if (
        res &&
        (res.evaluation.state === 'trial_expired' ||
          res.evaluation.state === 'paid_expired' ||
          res.evaluation.state === 'revoked')
      ) {
        setLockModalEval(res.evaluation);
        return;
      }
    }
    setSelectedPaperToOpen(paper);
    setSelectedPatternForGeneration(undefined);
    setCurrentView('GENERATE_PAPER');
  };

  // Ensure browser/mobile back button always goes 1 step back instead of closing the app
  useEffect(() => {
    pushBackGuard();
  }, [currentView]);

  useBackHandler(() => {
    if (currentView === 'SIGNUP') {
      setCurrentView('LOGIN');
      return true;
    }
    if (currentUser && currentView !== 'DASHBOARD') {
      if (currentView === 'INSTITUTE_SETUP' && !hasCompletedProfile(currentUser)) {
        return true;
      }
      if (currentView === 'GENERATE_PAPER' && selectedPaperToOpen) {
        setCurrentView('SAVED_PAPERS');
      } else {
        setCurrentView('DASHBOARD');
      }
      return true;
    }
    return true;
  });

  if (isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900 text-gold-500">
        <div className="text-xl font-bold animate-pulse">Connecting to Server...</div>
      </div>
    );
  }

  return (
    <ThemeProvider>
      <div>
        {currentView === 'LOGIN' && (
          <Login 
            onNavigateSignUp={() => setCurrentView('SIGNUP')} 
            onSuccess={handleAuthSuccess}
          />
        )}
        {currentView === 'SIGNUP' && (
          <SignUp 
            onNavigateLogin={() => setCurrentView('LOGIN')}
            onSuccess={handleAuthSuccess}
          />
        )}
        {currentView === 'INSTITUTE_SETUP' && currentUser && (
          <InstituteSetup 
            user={currentUser}
            onSuccess={handleProfileSetupSuccess}
            onBack={hasCompletedProfile(currentUser) ? () => setCurrentView('DASHBOARD') : undefined}
          />
        )}
        {currentView === 'DASHBOARD' && currentUser && (
          <Dashboard 
            user={currentUser} 
            onLogout={handleLogout}
            onNavigate={handleDashboardNavigate}
            showDemoAlert={!hasSeenDemoAlert}
            onCloseDemoAlert={handleDismissDemoAlert}
            onRefreshUser={async () => { await refreshLiveUserAccess(); }}
          />
        )}
        {currentView === 'GENERATE_PAPER' && currentUser && (
          <GeneratePaper 
            user={currentUser}
            onBack={() => setCurrentView(selectedPaperToOpen ? 'SAVED_PAPERS' : 'DASHBOARD')}
            initialPattern={selectedPatternForGeneration}
            initialPaper={selectedPaperToOpen}
            onUserUpdated={handleUserUpdated}
          />
        )}
        {currentView === 'UPLOAD_PAPER' && currentUser && isAdminUser(currentUser) && (
          <UploadPaper 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'MANAGE_CONTENT' && currentUser && isAdminUser(currentUser) && (
          <ManageContent 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'SAVED_PAPERS' && currentUser && (
          <SavedPapers 
            onBack={() => setCurrentView('DASHBOARD')}
            user={currentUser}
            onOpenPaper={handleOpenPaper}
          />
        )}
        {currentView === 'PAPER_PATTERNS' && currentUser && isAdminUser(currentUser) && (
          <PaperPatterns 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
            onUsePattern={handleUsePattern}
          />
        )}
        {currentView === 'TEACHERS_DIRECTORY' && currentUser && isAdminUser(currentUser) && (
          <TeachersDirectory 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'SUBSCRIPTION_MANAGEMENT' && currentUser && isAdminUser(currentUser) && (
          <SubscriptionManagement 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'NEWS_ANNOUNCEMENTS' && currentUser && (
          <NewsAnnouncements 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'PDF_LIBRARY' && currentUser && isAdminUser(currentUser) && (
          <PdfLibrary 
            user={currentUser}
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'HELP_SUPPORT' && currentUser && (
          <HelpSupport 
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}
        {currentView === 'ABOUT_US' && currentUser && (
          <AboutUs 
            onBack={() => setCurrentView('DASHBOARD')}
          />
        )}

        {/* Global Page Footer for Inner Views */}
        {!['LOGIN', 'SIGNUP', 'DASHBOARD', 'ABOUT_US', 'HELP_SUPPORT'].includes(currentView) && (
          <footer className="print-hidden bg-gray-900 border-t border-gray-800/80 py-3 px-4 text-center text-xs text-theme-text-sub">
            <p className="text-[11px] font-semibold tracking-wide">
              Powered by <span className="text-gold-500 font-bold">primeTech.AI</span>
            </p>
          </footer>
        )}

        {/* Hidden SEO & Crawler Attribution (Not visible on UI, indexed by search engines) */}
        {/* Developed by Muhammad Asad Akmal - CEO & Lead Developer at primeTech.AI (Prime Tech) */}
        <div className="sr-only print-hidden" aria-hidden="true" itemScope itemType="https://schema.org/Organization">
          <span itemProp="name">primeTech.AI</span>
          <span itemProp="alternateName">Prime Tech</span>
          <div itemProp="founder" itemScope itemType="https://schema.org/Person">
            <span itemProp="name">Muhammad Asad Akmal</span>
            <span itemProp="jobTitle">CEO &amp; Developer</span>
          </div>
          <p>Developed by Muhammad Asad Akmal, CEO and Developer of primeTech.AI.</p>
        </div>

        {/* Global Subscription Lock Modal */}
        {currentUser && lockModalEval && (
          <SubscriptionLockModal
            isOpen={true}
            user={currentUser}
            evaluation={lockModalEval}
            onClose={() => setLockModalEval(null)}
            onRefreshAccess={handleRefreshModalAccess}
            isRefreshing={isRefreshingAccess}
          />
        )}

        {/* Global Floating WhatsApp Support Button (for non-admin users) */}
        {!isAdminUser(currentUser) && <WhatsAppButton />}
      </div>
    </ThemeProvider>
  );
};

export default App;
