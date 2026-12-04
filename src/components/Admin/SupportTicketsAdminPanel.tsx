import React, { useState, useEffect, useCallback } from 'react';
import { useMarket } from '../../context/MarketContext';
import { getAdminAuthToken } from '../../utils/adminAuth';
import {
  LifeBuoy,
  MessageSquare,
  Search,
  Send,
  User,
  RefreshCw,
  CheckCircle2,
  Bot,
  ShieldAlert,
  Clock,
  Headphones,
} from 'lucide-react';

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
  userPhone?: string;
  userEmail?: string;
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

export const SupportTicketsAdminPanel: React.FC = () => {
  const { language, currentUser } = useMarket();

  const [tickets, setTickets] = useState<HelpSupportTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string>('');
  const [replyInput, setReplyInput] = useState('');
  const [draftApprovalInput, setDraftApprovalInput] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>('');

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    try {
      const token = getAdminAuthToken();
      const res = await fetch('/api/support-tickets', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && Array.isArray(data.tickets)) {
        setTickets(data.tickets);
        setSelectedTicketId(prev => prev || data.tickets[0]?.id || '');
      }
    } catch {
      // Ignore transient load error
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const activeTicket = tickets.find(t => t.id === selectedTicketId) || tickets[0] || null;

  useEffect(() => {
    if (activeTicket) {
      setDraftApprovalInput(activeTicket.aiDraftReply || '');
    }
  }, [activeTicket?.id, activeTicket?.aiDraftReply]);

  const performTicketAction = async (payload: Record<string, any>, successMsg: string) => {
    setActionBusy(true);
    setFeedback('');
    try {
      const token = getAdminAuthToken();
      const res = await fetch('/api/support-tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.ticket) {
        setTickets(prev => prev.map(t => (t.id === data.ticket.id ? data.ticket : t)));
        setSelectedTicketId(data.ticket.id);
        setFeedback(successMsg);
        return true;
      }
      setFeedback(data?.error || (language === 'bn' ? 'অ্যাকশন সম্পন্ন হয়নি।' : 'Failed to update ticket.'));
      return false;
    } catch {
      setFeedback(language === 'bn' ? 'নেটওয়ার্ক ত্রুটি।' : 'Network error.');
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleApproveAiDraft = async () => {
    if (!activeTicket || !draftApprovalInput.trim()) return;
    await performTicketAction(
      {
        action: 'approve_ai_reply',
        ticketId: activeTicket.id,
        replyText: draftApprovalInput.trim(),
        adminName: currentUser?.name || 'Admin Approved Support',
      },
      language === 'bn'
        ? 'AI উত্তর অনুমোদিত হয়ে Customer Help Center-এ প্রদর্শিত হয়েছে (ইনবক্সে পাঠানো হয়নি)।'
        : 'AI draft approved & published strictly inside Customer Help Center.'
    );
  };

  const handleEscalateHuman = async () => {
    if (!activeTicket) return;
    await performTicketAction(
      {
        action: 'escalate_human',
        ticketId: activeTicket.id,
        assignedAgent: currentUser?.name || 'Human Support Desk',
      },
      language === 'bn'
        ? 'টিকেট Human Support Desk-এ হস্তান্তর করা হয়েছে।'
        : 'Ticket escalated to Human Support Desk.'
    );
  };

  const handleSendHumanReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyInput.trim()) return;
    const ok = await performTicketAction(
      {
        action: 'human_reply',
        ticketId: activeTicket.id,
        replyText: replyInput.trim(),
        agentName: currentUser?.name || 'MarketBD Human Support Desk',
      },
      language === 'bn'
        ? 'Human Support Desk উত্তর হেল্প সেন্টারে পাঠানো হয়েছে।'
        : 'Human Support Desk reply sent to Help Center.'
    );
    if (ok) setReplyInput('');
  };

  const handleResolveTicket = async () => {
    if (!activeTicket) return;
    await performTicketAction(
      {
        action: 'resolve',
        ticketId: activeTicket.id,
        replyText: replyInput.trim() || undefined,
        agentName: currentUser?.name || 'MarketBD Human Support Desk',
      },
      language === 'bn' ? 'টিকেট Resolved হিসেবে চিহ্নিত হয়েছে।' : 'Ticket marked as resolved.'
    );
    setReplyInput('');
  };

  const filteredTickets = tickets.filter(t => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      t.id.toLowerCase().includes(q) ||
      t.userName.toLowerCase().includes(q) ||
      t.question.toLowerCase().includes(q) ||
      (t.userPhone || '').toLowerCase().includes(q);
    if (filterStatus === 'all') return matchesSearch;
    return matchesSearch && t.status === filterStatus;
  });

  const pendingApprovalCount = tickets.filter(t => t.status === 'pending_admin_approval').length;
  const escalatedCount = tickets.filter(t => t.status === 'escalated_human').length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Banner */}
      <div className="p-6 bg-gradient-to-r from-cyan-950 via-slate-900 to-sky-950 text-white rounded-3xl shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 border border-cyan-800/40">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="bg-cyan-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded uppercase tracking-wider">
              Help Center AI & Human Desk
            </span>
            <h2 className="text-xl font-black">
              {language === 'bn'
                ? 'কাস্টমার হেল্প সেন্টার AI অনুমোদন ও Human Support Desk'
                : 'Help Center AI Approval & Human Support Desk'}
            </h2>
          </div>
          <p className="text-xs text-cyan-200 max-w-2xl">
            {language === 'bn'
              ? 'সাধারণ প্রশ্নে AI তাৎক্ষণিক উত্তর দেয়, জটিল প্রশ্নে AI Draft এখান থেকে Admin Approval পায় এবং জরুরি বিষয়ে Human Support Desk সরাসরি সমাধান দেয় (ইনবক্স থেকে সম্পূর্ণ আলাদা)।'
              : 'Simple FAQ auto-replies via AI; complex cases require Admin Approval of the AI draft here; critical issues go straight to Human Support Desk (never mixed with Inbox).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-amber-500/20 px-3 py-2 rounded-xl border border-amber-400/40 text-xs font-bold text-amber-200">
            <Clock className="w-4 h-4" />
            <span>Pending Approval: {pendingApprovalCount}</span>
          </div>
          <div className="flex items-center gap-1.5 bg-rose-500/20 px-3 py-2 rounded-xl border border-rose-400/40 text-xs font-bold text-rose-200">
            <LifeBuoy className="w-4 h-4" />
            <span>Human Desk: {escalatedCount}</span>
          </div>
          <button
            type="button"
            onClick={loadTickets}
            disabled={isLoading}
            className="px-3 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {tickets.length === 0 ? (
        <div className="p-12 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center space-y-1.5">
          <MessageSquare className="w-9 h-9 mx-auto text-cyan-500 opacity-50" />
          <p className="text-sm font-black text-slate-700 dark:text-slate-200">
            {language === 'bn' ? 'বর্তমানে হেল্প সেন্টারে কোনো টিকেট নেই' : 'No Help Center tickets yet'}
          </p>
          <p className="text-xs text-slate-500">
            {language === 'bn'
              ? 'গ্রাহক Customer Help & Support Center-এ প্রশ্ন করলে বা Human Desk চাইলে তা এখানে প্রদর্শিত হবে।'
              : 'Customer Help Center AI queries, drafts needing Admin Approval, and Human Desk escalations will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Ticket List */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-black text-xs text-slate-900 dark:text-white flex items-center gap-2">
                <Headphones className="w-4 h-4 text-cyan-500" />
                <span>{language === 'bn' ? 'হেল্প টিকেট তালিকা' : 'Support Queue'} ({filteredTickets.length})</span>
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder={language === 'bn' ? 'টিকেট বা প্রশ্ন খুঁজুন...' : 'Search tickets...'}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <option value="all">All Status</option>
                <option value="pending_admin_approval">Complex: Pending Approval</option>
                <option value="escalated_human">Critical: Human Desk</option>
                <option value="auto_replied">Simple: AI Auto-Replied</option>
                <option value="admin_approved">Admin Approved</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>

            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredTickets.map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTicketId(t.id)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer space-y-2 ${
                    activeTicket?.id === t.id
                      ? 'bg-cyan-600 text-white border-cyan-600 shadow-md'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                    <span className="font-mono">#{t.id.slice(-8)}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full ${
                        t.tier === 'critical'
                          ? 'bg-rose-500 text-white'
                          : t.tier === 'complex'
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-500 text-white'
                      }`}
                    >
                      {t.tier} · {t.status}
                    </span>
                  </div>
                  <div className="font-extrabold text-xs line-clamp-2">{t.question}</div>
                  <div className="flex items-center justify-between text-[11px] opacity-80 pt-1 border-t border-black/10 dark:border-white/10">
                    <span>{t.userName}</span>
                    <span>{t.userPhone || t.userEmail || 'Help Center'}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Right Active Ticket Detail, AI Approval & Human Reply */}
          {activeTicket && (
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl p-6 space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400">
                      <span>#{activeTicket.id.slice(-8)}</span>
                      <span>•</span>
                      <span className="uppercase">{activeTicket.tier}</span>
                      <span>•</span>
                      <span>{activeTicket.status}</span>
                    </div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white mt-1">
                      {activeTicket.question}
                    </h3>
                    <div className="text-xs text-slate-500 flex items-center gap-2 mt-1">
                      <User className="w-3.5 h-3.5 text-sky-500" />
                      <span>
                        {activeTicket.userName}
                        {activeTicket.userPhone ? ` • ${activeTicket.userPhone}` : ''}
                        {activeTicket.userEmail ? ` • ${activeTicket.userEmail}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeTicket.status !== 'escalated_human' && activeTicket.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleEscalateHuman}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'Human Desk-এ পাঠান' : 'Escalate Human'}</span>
                      </button>
                    )}
                    {activeTicket.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleResolveTicket}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'Resolved' : 'Mark Resolved'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Admin Approval Box for Complex AI Drafts */}
                {activeTicket.status === 'pending_admin_approval' && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-400/70 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-black text-amber-800 dark:text-amber-300">
                      <Bot className="w-4 h-4" />
                      <span>
                        {language === 'bn'
                          ? 'জটিল প্রশ্ন: AI প্রস্তুতকৃত খসড়া (Admin Approval প্রয়োজন)'
                          : 'Complex Tier: AI Draft Pending Admin Approval'}
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={draftApprovalInput}
                      onChange={e => setDraftApprovalInput(e.target.value)}
                      placeholder={language === 'bn' ? 'AI খসড়া সম্পাদনা বা অনুমোদন করুন...' : 'Review or edit AI draft reply...'}
                      className="w-full p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-medium text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={actionBusy || !draftApprovalInput.trim()}
                      onClick={handleApproveAiDraft}
                      className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {language === 'bn'
                          ? 'অনুমোদন করে Help Center-এ পাঠান'
                          : 'Approve & Publish to Help Center'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Thread History */}
                <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 bg-slate-50 dark:bg-slate-950/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                  {activeTicket.messages.map(msg => {
                    const isStaffSide = msg.senderRole !== 'customer';
                    return (
                      <div
                        key={msg.id}
                        className={`p-3.5 rounded-2xl max-w-[85%] text-xs space-y-1 ${
                          isStaffSide
                            ? 'ml-auto bg-cyan-600 text-white rounded-br-none shadow-md'
                            : 'mr-auto bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-none shadow-xs'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-black opacity-80 gap-3">
                          <span>{msg.senderName}</span>
                          <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="font-bold leading-relaxed whitespace-pre-line">{msg.text}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Direct Human Support Desk Reply */}
              <form onSubmit={handleSendHumanReply} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyInput}
                    onChange={e => setReplyInput(e.target.value)}
                    disabled={actionBusy}
                    placeholder={
                      language === 'bn'
                        ? 'Human Support Desk থেকে সরাসরি উত্তর লিখুন (শুধু হেল্প সেন্টারে যাবে)...'
                        : 'Send Human Support Desk reply to Help Center...'
                    }
                    className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy || !replyInput.trim()}
                    className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white font-black rounded-xl text-xs flex items-center gap-2 cursor-pointer shadow-md"
                  >
                    <Send className="w-4 h-4" />
                    <span>{language === 'bn' ? 'পাঠান' : 'Reply'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
