import React from 'react';
import { User } from '../types';
import {
  UserAccessEvaluation,
  buildUpgradeWhatsAppUrl,
  formatDisplayDate,
  ADMIN_WHATSAPP_DISPLAY,
} from '../services/subscriptionService';
import {
  Lock,
  MessageCircle,
  RefreshCw,
  X,
  CheckCircle2,
  Calendar,
  FileText,
  ShieldAlert,
} from 'lucide-react';

interface SubscriptionLockModalProps {
  isOpen: boolean;
  user: User;
  evaluation: UserAccessEvaluation;
  onClose: () => void;
  onRefreshAccess: () => Promise<void>;
  isRefreshing?: boolean;
}

export const SubscriptionLockModal: React.FC<SubscriptionLockModalProps> = ({
  isOpen,
  user,
  evaluation,
  onClose,
  onRefreshAccess,
  isRefreshing = false,
}) => {
  if (!isOpen) return null;

  const whatsappUrl = buildUpgradeWhatsAppUrl(user, evaluation.planLabel);
  const isLimitReached =
    evaluation.state === 'daily_limit_reached' ||
    evaluation.state === 'monthly_limit_reached';

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 backdrop-blur-[2px] animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div
          className={`px-6 pt-6 pb-5 border-b border-[#EFECE6] ${
            isLimitReached ? 'bg-[#FBF9F5]' : 'bg-[#FFFBF5]'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>

          <div className="flex items-start gap-3.5 pr-7">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${
                isLimitReached
                  ? 'bg-[#C29B61] text-white'
                  : 'bg-red-600 text-white'
              }`}
            >
              {isLimitReached ? <ShieldAlert size={22} /> : <Lock size={21} />}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#B58B4C]">
                {evaluation.planLabel}
              </p>
              <h2 className="text-lg font-extrabold text-[#0F172A] leading-snug mt-0.5">
                {evaluation.blockTitle || 'Please Purchase a Paid Plan First to Generate Papers'}
              </h2>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[#334155] font-medium leading-relaxed mt-3">
            {evaluation.blockMessage ||
              'Please purchase a Paid Plan first, then generate papers. Contact Admin on WhatsApp to activate your paid subscription.'}
          </p>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {!isLimitReached && (
            <div className="bg-red-50/80 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-900 leading-relaxed">
              <strong className="font-bold block text-red-800 mb-0.5">
                Paid Subscription Plan Required
              </strong>
              Your account is active and you can open the application anytime, but you must activate a{' '}
              <strong>Paid Plan</strong> first before you can generate new papers.
            </div>
          )}

          {/* Current Account & Quota Summary */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
                <FileText size={13} className="text-[#C29B61]" />
                <span>Today</span>
              </div>
              <p className="text-sm sm:text-base font-extrabold text-[#0F172A] mt-1 tabular-nums">
                {evaluation.dailyUsed}
                <span className="text-xs font-semibold text-[#64748B]">
                  {' '}
                  / {evaluation.dailyLimit > 0 ? evaluation.dailyLimit : '∞'}
                </span>
              </p>
            </div>

            <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
                <FileText size={13} className="text-[#4B5563]" />
                <span>This Month</span>
              </div>
              <p className="text-sm sm:text-base font-extrabold text-[#0F172A] mt-1 tabular-nums">
                {evaluation.monthlyUsed}
                <span className="text-xs font-semibold text-[#64748B]">
                  {' '}
                  / {evaluation.monthlyLimit > 0 ? evaluation.monthlyLimit : '∞'}
                </span>
              </p>
            </div>

            <div className="bg-[#FBF9F5] border border-[#EFECE6] rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
                <Calendar size={13} className="text-[#C29B61]" />
                <span>Valid Till</span>
              </div>
              <p className="text-xs sm:text-sm font-extrabold text-[#0F172A] mt-1.5 truncate">
                {formatDisplayDate(evaluation.expiresAt)}
              </p>
            </div>
          </div>

          {/* Manual Payment & Activation Steps */}
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              How to Unlock Full Paid Access
            </h3>
            <ul className="space-y-2 text-xs text-[#334155]">
              <li className="flex items-start gap-2">
                <CheckCircle2 size={15} className="text-[#C29B61] shrink-0 mt-0.5" />
                <span>
                  Click <strong>Contact Admin on WhatsApp</strong> below to get JazzCash, EasyPaisa, or Bank Transfer details.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={15} className="text-[#C29B61] shrink-0 mt-0.5" />
                <span>
                  Send your payment receipt screenshot on WhatsApp (<strong>{ADMIN_WHATSAPP_DISPLAY}</strong>) for quick verification.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={15} className="text-[#C29B61] shrink-0 mt-0.5" />
                <span>
                  Once Admin activates your account, click <strong>Already Paid? Refresh Access</strong> below to unlock all features immediately.
                </span>
              </li>
            </ul>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[#25D366] hover:bg-[#1EB958] text-white font-bold text-sm shadow-sm transition-all"
            >
              <MessageCircle size={18} />
              <span>Contact Admin on WhatsApp ({ADMIN_WHATSAPP_DISPLAY})</span>
            </a>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRefreshAccess}
                disabled={isRefreshing}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FBF9F5] hover:bg-[#F3ECE0] border border-[#E2D9C8] text-[#0F172A] font-bold text-xs transition-all cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  size={14}
                  className={isRefreshing ? 'animate-spin text-[#C29B61]' : 'text-[#B58B4C]'}
                />
                <span>{isRefreshing ? 'Checking Access...' : 'Already Paid? Refresh Access'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] font-semibold text-xs transition-all cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
