import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useMarket } from '../../context/MarketContext';
import {
  X,
  Send,
  Headphones,
  HelpCircle,
  ChevronRight,
  Phone,
  Mail,
  Bot,
  ShieldAlert,
  Clock,
  CheckCircle2,
  UserCheck,
  Loader2,
  PlusCircle,
} from 'lucide-react';
import { storage } from '../../utils/storage';

type SupportTier = 'simple' | 'complex' | 'critical';
type SupportTicketStatus =
  | 'auto_replied'
  | 'pending_admin_approval'
  | 'admin_approved'
  | 'escalated_human'
  | 'resolved';

interface HelpSupportMessage {
  id: string;
  senderRole: 'customer' | 'ai' | 'admin' | 'human_desk' | 'system';
  senderName: string;
  text: string;
  timestamp: string;
}

interface HelpSupportTicket {
  id: string;
  userId?: string;
  userName: string;
  question: string;
  tier: SupportTier;
  status: SupportTicketStatus;
  aiDraftReply?: string;
  finalReply?: string;
  assignedAgent?: string;
  messages: HelpSupportMessage[];
  createdAt: string;
  updatedAt: string;
}

const HELP_GUEST_ID_KEY = 'marketbd_help_center_guest_id';
const HELP_ACTIVE_TICKET_KEY = 'marketbd_help_center_active_ticket_id';

const HELP_TOPICS = [
  {
    id: '1',
    bn: 'বিজ্ঞাপন পোস্ট করার নিয়ম',
    en: 'How to post an ad',
    promptBn: 'MarketBD.Net-এ কীভাবে ফ্রি বিজ্ঞাপন পোস্ট করবো?',
    promptEn: 'How do I post a free ad on MarketBD.Net?',
  },
  {
    id: '2',
    bn: 'বিকাশ/নগদ পেমেন্ট ও বুস্টিং',
    en: 'bKash/Nagad payment verification',
    promptBn: 'আমার বিকাশ পেমেন্ট ভেরিফিকেশন পেন্ডিং আছে, পেমেন্ট কীভাবে যাচাই হবে?',
    promptEn: 'My bKash payment verification is pending, how will it be verified?',
  },
  {
    id: '3',
    bn: 'OTP লগইন ও নিরাপদ কেনাবেচা',
    en: 'OTP login & safety rules',
    promptBn: 'OTP লগইন কীভাবে কাজ করে এবং নিরাপদ কেনাবেচার নিয়ম কী?',
    promptEn: 'How does OTP login work and what are the safe trading rules?',
  },
  {
    id: '4',
    bn: 'প্রতারণা বা জরুরি নিরাপত্তা অভিযোগ',
    en: 'Report fraud or account safety issue',
    promptBn: 'জরুরি নিরাপত্তা ও প্রতারণা সংক্রান্ত অভিযোগ জানাতে চাই।',
    promptEn: 'I need urgent help reporting fraud or compromised account safety.',
  },
];

function getOrCreateHelpGuestId(): string {
  try {
    const existing = storage.getItem(HELP_GUEST_ID_KEY);
    if (existing && existing.trim()) return existing.trim();
    const next = `help_guest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    storage.setItem(HELP_GUEST_ID_KEY, next);
    return next;
  } catch {
    return `help_guest_${Date.now()}`;
  }
}

export const CustomerCareChat: React.FC = () => {
  const {
    language,
    isCustomerCareOpen,
    setIsCustomerCareOpen,
    systemNotice,
    currentUser,
  } = useMarket();

  const effectiveUserId = currentUser?.id && currentUser.id !== 'user-me'
    ? currentUser.id
    : getOrCreateHelpGuestId();
  const effectiveUserName = currentUser?.name || (language === 'bn' ? 'গ্রাহক' : 'Customer');

  const [activeTicket, setActiveTicket] = useState<HelpSupportTicket | null>(null);
  const [localMessages, setLocalMessages] = useState<HelpSupportMessage[]>([
    {
      id: 'help-welcome',
      senderRole: 'ai',
      senderName: 'MarketBD Help AI',
      text:
        language === 'bn'
          ? 'আসসালামু আলাইকুম! MarketBD.Net Customer Help & Support Center-এ স্বাগতম।\n• সাধারণ প্রশ্নে AI তাৎক্ষণিক উত্তর দেবে\n• জটিল বিষয়ে Admin Approval শেষে উত্তর পাবেন\n• জরুরি সমস্যায় Human Support Desk যুক্ত হবে\n(এই সহায়তা চ্যাটটি শুধুমাত্র হেল্প সেন্টারেই সীমাবদ্ধ থাকবে।)'
          : 'Welcome to MarketBD.Net Customer Help & Support Center.\n• Simple queries: Instant AI Auto-Reply\n• Complex cases: Admin-approved response\n• Critical issues: Escalated to Human Support Desk\n(Strictly isolated inside this Help Center.)',
      timestamp: new Date().toISOString(),
    },
  ]);

  const [input, setInput] = useState('');
  const [showTopics, setShowTopics] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [statusNote, setStatusNote] = useState<string>('');
  const bodyRef = useRef<HTMLDivElement>(null);

  const fetchActiveTicket = useCallback(async () => {
    try {
      const savedId = storage.getItem(HELP_ACTIVE_TICKET_KEY);
      if (savedId) {
        const res = await fetch(
          `/api/support-tickets?id=${encodeURIComponent(savedId)}&userId=${encodeURIComponent(effectiveUserId)}`,
          { headers: { 'x-user-id': effectiveUserId } }
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.ok && data?.ticket) {
            setActiveTicket(data.ticket);
            return;
          }
        }
      }
      const listRes = await fetch(
        `/api/support-tickets?userId=${encodeURIComponent(effectiveUserId)}`,
        { headers: { 'x-user-id': effectiveUserId } }
      );
      if (listRes.ok) {
        const listData = await listRes.json();
        const latest = Array.isArray(listData?.tickets) ? listData.tickets[0] : null;
        if (latest) {
          setActiveTicket(latest);
          storage.setItem(HELP_ACTIVE_TICKET_KEY, latest.id);
        }
      }
    } catch {
      // Non-fatal polling skip
    }
  }, [effectiveUserId]);

  useEffect(() => {
    if (!isCustomerCareOpen) return;
    fetchActiveTicket();
    const timer = window.setInterval(fetchActiveTicket, 6000);
    return () => window.clearInterval(timer);
  }, [isCustomerCareOpen, fetchActiveTicket]);

  const displayedMessages = activeTicket?.messages?.length
    ? activeTicket.messages
    : localMessages;

  useEffect(() => {
    if (isCustomerCareOpen && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [displayedMessages.length, isCustomerCareOpen]);

  const handleAsk = async (questionText?: string) => {
    const query = (questionText ?? input).trim();
    if (!query || isSending) return;

    if (!questionText) setInput('');
    setStatusNote('');
    setIsSending(true);

    const optimisticUserMsg: HelpSupportMessage = {
      id: `local_u_${Date.now()}`,
      senderRole: 'customer',
      senderName: effectiveUserName,
      text: query,
      timestamp: new Date().toISOString(),
    };
    if (!activeTicket) {
      setLocalMessages(prev => [...prev, optimisticUserMsg]);
    }

    try {
      // If customer is already in an active Human Desk / Pending Approval thread, add follow-up directly
      if (
        activeTicket &&
        (activeTicket.status === 'pending_admin_approval' || activeTicket.status === 'escalated_human')
      ) {
        const res = await fetch('/api/support-tickets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-user-id': effectiveUserId,
          },
          body: JSON.stringify({
            action: 'customer_followup',
            ticketId: activeTicket.id,
            userId: effectiveUserId,
            message: query,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok && data?.ticket) {
          setActiveTicket(data.ticket);
          storage.setItem(HELP_ACTIVE_TICKET_KEY, data.ticket.id);
        } else {
          setStatusNote(data?.error || (language === 'bn' ? 'বার্তা পাঠানো যায়নি।' : 'Failed to send message.'));
        }
        return;
      }

      const res = await fetch('/api/support-ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': effectiveUserId,
        },
        body: JSON.stringify({
          question: query,
          userId: effectiveUserId,
          userName: effectiveUserName,
          userPhone: currentUser?.phone || undefined,
          userEmail: currentUser?.email || undefined,
          ticketId: activeTicket?.id || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data?.ok && data?.ticket) {
        setActiveTicket(data.ticket);
        storage.setItem(HELP_ACTIVE_TICKET_KEY, data.ticket.id);
        if (data.requiresAdminApproval) {
          setStatusNote(
            language === 'bn'
              ? 'জটিল প্রশ্ন: AI খসড়া তৈরি করে Admin Approval-এর জন্য পাঠানো হয়েছে।'
              : 'Complex inquiry: AI draft queued for Admin Approval.'
          );
        } else if (data.escalatedToHumanDesk) {
          setStatusNote(
            language === 'bn'
              ? 'জরুরি বিষয়: Human Support Desk-এ হস্তান্তর করা হয়েছে।'
              : 'Critical issue: Escalated to Human Support Desk.'
          );
        }
      } else {
        const errMsg =
          data?.error ||
          (language === 'bn'
            ? 'AI সাপোর্ট সাময়িকভাবে অনুপলব্ধ। নিচের "Human Support Desk" বাটন ব্যবহার করুন।'
            : 'AI support is temporarily unavailable. Use the Human Support Desk button below.');
        setStatusNote(errMsg);
        if (!activeTicket) {
          setLocalMessages(prev => [
            ...prev,
            {
              id: `local_err_${Date.now()}`,
              senderRole: 'system',
              senderName: 'Help Center System',
              text: errMsg,
              timestamp: new Date().toISOString(),
            },
          ]);
        }
      }
    } catch {
      setStatusNote(
        language === 'bn'
          ? 'নেটওয়ার্ক ত্রুটি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Network error. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleEscalateToHumanDesk = async () => {
    if (isSending) return;
    const summaryText =
      input.trim() ||
      (language === 'bn'
        ? 'আমি সরাসরি Human Support Desk প্রতিনিধির সাথে কথা বলতে চাই।'
        : 'I would like assistance from the Human Support Desk.');

    setInput('');
    setIsSending(true);
    setStatusNote('');

    try {
      const res = await fetch('/api/support-tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': effectiveUserId,
        },
        body: JSON.stringify({
          action: 'create_human_ticket',
          userId: effectiveUserId,
          userName: effectiveUserName,
          userPhone: currentUser?.phone || undefined,
          userEmail: currentUser?.email || undefined,
          question: summaryText,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.ticket) {
        setActiveTicket(data.ticket);
        storage.setItem(HELP_ACTIVE_TICKET_KEY, data.ticket.id);
        setStatusNote(
          language === 'bn'
            ? 'টিকেট Human Support Desk-এ যুক্ত হয়েছে। উত্তর এই হেল্প সেন্টারেই পাবেন।'
            : 'Ticket routed to Human Support Desk. Replies appear right here in Help Center.'
        );
      } else {
        setStatusNote(data?.error || (language === 'bn' ? 'টিকেট তৈরি করা যায়নি।' : 'Could not open support ticket.'));
      }
    } catch {
      setStatusNote(language === 'bn' ? 'নেটওয়ার্ক ত্রুটি।' : 'Network error.');
    } finally {
      setIsSending(false);
    }
  };

  const handleStartNewConversation = () => {
    try {
      storage.removeItem(HELP_ACTIVE_TICKET_KEY);
    } catch {
      // ignore
    }
    setActiveTicket(null);
    setStatusNote('');
  };

  if (!isCustomerCareOpen) return null;

  const statusBadge = (() => {
    if (!activeTicket) return null;
    if (activeTicket.status === 'pending_admin_approval') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
          <Clock className="w-3 h-3" />
          {language === 'bn' ? 'Admin Approval অপেক্ষমান' : 'Pending Admin Approval'}
        </span>
      );
    }
    if (activeTicket.status === 'escalated_human') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
          <ShieldAlert className="w-3 h-3" />
          {language === 'bn' ? 'Human Support Desk' : 'Human Support Desk'}
        </span>
      );
    }
    if (activeTicket.status === 'admin_approved' || activeTicket.status === 'resolved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          {language === 'bn' ? 'সমাধান / অনুমোদিত' : 'Approved / Resolved'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-100 text-sky-800 border border-sky-300">
        <Bot className="w-3 h-3" />
        {language === 'bn' ? 'AI তাৎক্ষণিক উত্তর' : 'AI Auto-Reply'}
      </span>
    );
  })();

  return (
    <div className="fixed bottom-16 sm:bottom-14 right-2 left-2 sm:left-auto sm:right-4 z-50 w-auto sm:w-full max-w-sm sm:max-w-md h-[510px] max-h-[84vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="bg-[#FF0000] dark:bg-[#B91C1C] text-white p-3.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-black text-sm leading-tight">
              {language === 'bn' ? 'MarketBD সহায়তা কেন্দ্র (AI Help)' : 'MarketBD Help Center (AI)'}
            </h4>
            <p className="text-[11px] text-amber-100">
              {language === 'bn'
                ? 'AI অটো-রিপ্লাই • Admin Approval • Human Desk'
                : 'AI Auto-Reply • Admin Approval • Human Desk'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {activeTicket && (
            <button
              type="button"
              onClick={handleStartNewConversation}
              title={language === 'bn' ? 'নতুন প্রশ্ন করুন' : 'Start New Question'}
              className="p-1.5 rounded-full hover:bg-white/15 transition cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsCustomerCareOpen(false)}
            aria-label="Close Help Center"
            className="p-1.5 rounded-full hover:bg-white/15 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Active Ticket Status Strip */}
      {(activeTicket || statusNote) && (
        <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 truncate">
            {statusBadge}
            {activeTicket?.id && (
              <span className="font-mono text-[10px] text-slate-500 truncate">#{activeTicket.id.slice(-8)}</span>
            )}
          </div>
          <span className="text-[10px] font-bold text-slate-500 shrink-0">
            {language === 'bn' ? 'ইনবক্স থেকে পৃথক' : 'Isolated Help Desk'}
          </span>
        </div>
      )}

      {/* Quick Topics */}
      <div className="bg-slate-50 dark:bg-slate-950 p-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center justify-between px-1 mb-1 text-[10px] text-slate-500 font-bold">
          <span className="flex items-center gap-1">
            <HelpCircle className="w-3 h-3 text-emerald-600" />
            <span>{language === 'bn' ? 'দ্রুত সহায়তা বিষয়সমূহ' : 'Quick Help Topics'}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowTopics(!showTopics)}
            className="text-emerald-600 hover:underline cursor-pointer"
          >
            {showTopics ? (language === 'bn' ? 'লুকান' : 'Hide') : (language === 'bn' ? 'দেখুন' : 'Show')}
          </button>
        </div>

        {showTopics && (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
            {HELP_TOPICS.map(t => (
              <button
                key={t.id}
                type="button"
                disabled={isSending}
                onClick={() => handleAsk(language === 'bn' ? t.promptBn : t.promptEn)}
                className="px-2.5 py-1 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-slate-800 dark:text-slate-200 font-semibold border border-slate-200 dark:border-slate-700 rounded-full text-[11px] shrink-0 cursor-pointer flex items-center gap-1 disabled:opacity-50"
              >
                <span>{language === 'bn' ? t.bn : t.en}</span>
                <ChevronRight className="w-3 h-3 text-emerald-600" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Feed */}
      <div ref={bodyRef} className="flex-1 min-h-0 p-3.5 overflow-y-auto space-y-2.5 bg-slate-50/50 dark:bg-slate-900/50">
        {displayedMessages.map(item => {
          const isUser = item.senderRole === 'customer';
          const isSystem = item.senderRole === 'system';
          const timeStr = (() => {
            try {
              return new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            } catch {
              return '';
            }
          })();

          return (
            <div
              key={item.id}
              className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[86%] p-3 rounded-2xl text-xs leading-relaxed whitespace-pre-line ${
                  isUser
                    ? 'bg-emerald-600 text-white rounded-br-none font-semibold'
                    : isSystem
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100 border border-amber-300 dark:border-amber-700 rounded-bl-none font-medium'
                    : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-none'
                }`}
              >
                {!isUser && (
                  <div className="flex items-center gap-1 text-[10px] font-black text-emerald-600 dark:text-emerald-400 mb-1">
                    {item.senderRole === 'ai' ? <Bot className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                    <span>{item.senderName}</span>
                  </div>
                )}
                <p>{item.text}</p>
                {timeStr && (
                  <span className={`block text-[9px] mt-1 text-right ${isUser ? 'text-emerald-100' : 'text-slate-400'}`}>
                    {timeStr}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="flex justify-start">
            <div className="px-3 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex items-center gap-2 text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              <span>{language === 'bn' ? 'AI সহকারী উত্তর প্রস্তুত করছে...' : 'Support AI is analyzing...'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2">
        {statusNote && (
          <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 px-1 leading-snug">
            {statusNote}
          </p>
        )}

        <form
          onSubmit={e => {
            e.preventDefault();
            handleAsk();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            disabled={isSending}
            placeholder={language === 'bn' ? 'সহায়তা কেন্দ্রে আপনার প্রশ্ন লিখুন...' : 'Ask Customer Help Center...'}
            className="flex-1 px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl cursor-pointer flex items-center gap-1 font-bold text-xs"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'পাঠান' : 'Send'}</span>
          </button>
        </form>

        <button
          type="button"
          disabled={isSending}
          onClick={handleEscalateToHumanDesk}
          className="w-full py-2 px-3 bg-gradient-to-r from-[#FF0000] to-rose-600 hover:from-red-700 hover:to-rose-700 disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Headphones className="w-3.5 h-3.5" />
          <span>{language === 'bn' ? 'Human Support Desk-এ সহায়তা নিন' : 'Escalate to Human Support Desk'}</span>
        </button>

        <div className="flex items-center justify-between text-[10px] text-slate-500 px-1">
          <a href={`tel:${systemNotice?.contactPhone || '01533830784'}`} className="flex items-center gap-1 hover:text-emerald-600">
            <Phone className="w-3 h-3" />
            <span>{systemNotice?.contactPhone || '01533830784'}</span>
          </a>
          <a href={`mailto:${systemNotice?.contactEmail || 'official.marketbd@gmail.com'}`} className="flex items-center gap-1 hover:text-emerald-600">
            <Mail className="w-3 h-3" />
            <span>{systemNotice?.contactEmail || 'official.marketbd@gmail.com'}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
