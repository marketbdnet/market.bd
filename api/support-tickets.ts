import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAdminRequest } from './admin-auth.js';
import { safeParseJsonBody } from './_lib/http.js';
import {
  HelpSupportMessage,
  HelpSupportTicket,
  getSupportTicketById,
  listSupportTickets,
  saveSupportTicket,
} from './_lib/supportStore.js';

/**
 * Isolated Help & Support Center Ticket Management API.
 * Handles listing user/admin tickets, Admin Approval of AI drafts (Complex tier),
 * and Human Support Desk replies (Critical tier).
 * Strictly isolated — NEVER modifies customer Inbox / chatThreads / chats.
 */

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');

  try {
    const isAdmin = verifyAdminRequest(req);
    const callerUserId = String(req?.headers?.['x-user-id'] || req?.query?.userId || '').trim();

    if (req.method === 'GET') {
      const ticketId = String(req?.query?.id || '').trim();
      if (ticketId) {
        const ticket = await getSupportTicketById(ticketId);
        if (!ticket) {
          return res.status(404).json({ ok: false, error: 'সাপোর্ট টিকেট পাওয়া যায়নি।' });
        }
        if (!isAdmin && (!callerUserId || ticket.userId !== callerUserId)) {
          return res.status(403).json({ ok: false, error: 'অনুমতি নেই।' });
        }
        return res.status(200).json({ ok: true, ticket });
      }

      if (isAdmin) {
        const tickets = await listSupportTickets({ limit: 80 });
        return res.status(200).json({ ok: true, tickets });
      }

      if (!callerUserId || callerUserId === 'user-me' || callerUserId === 'guest') {
        return res.status(200).json({ ok: true, tickets: [] });
      }

      const tickets = await listSupportTickets({ userId: callerUserId, limit: 40 });
      return res.status(200).json({ ok: true, tickets });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    const body = safeParseJsonBody(req);
    const action = String(body.action || '');

    if (action === 'create_human_ticket') {
      const question = String(body.question || '').trim();
      if (!question) {
        return res.status(400).json({ ok: false, error: 'সমস্যার বিবরণ লিখুন।' });
      }
      const userId = String(body.userId || callerUserId || `guest_${Date.now()}`).trim();
      const userName = String(body.userName || 'গ্রাহক').trim();
      const nowIso = new Date().toISOString();
      const ticket: HelpSupportTicket = {
        id: `ticket_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        userName,
        userPhone: body.userPhone ? String(body.userPhone).trim() : undefined,
        userEmail: body.userEmail ? String(body.userEmail).trim() : undefined,
        question,
        tier: 'critical',
        status: 'escalated_human',
        assignedAgent: 'Human Support Desk',
        messages: [
          {
            id: `smsg_${Date.now()}_c`,
            senderRole: 'customer',
            senderName: userName,
            text: question,
            timestamp: nowIso,
          },
          {
            id: `smsg_${Date.now()}_sys`,
            senderRole: 'system',
            senderName: 'Human Support Desk',
            text: 'আপনার অনুরোধটি Human Support Desk-এ হস্তান্তর করা হয়েছে। আমাদের প্রতিনিধি এই হেল্প সেন্টারেই উত্তর দেবেন।',
            timestamp: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const saved = await saveSupportTicket(ticket);
      return res.status(200).json({ ok: true, ticket: saved });
    }

    if (action === 'customer_followup') {
      const ticketId = String(body.ticketId || '').trim();
      const message = String(body.message || '').trim();
      if (!ticketId || !message) {
        return res.status(400).json({ ok: false, error: 'টিকেট আইডি ও বার্তা দিন।' });
      }
      const ticket = await getSupportTicketById(ticketId);
      if (!ticket) {
        return res.status(404).json({ ok: false, error: 'টিকেট পাওয়া যায়নি।' });
      }
      if (!isAdmin && (!callerUserId || ticket.userId !== callerUserId)) {
        return res.status(403).json({ ok: false, error: 'অনুমতি নেই।' });
      }
      const msg: HelpSupportMessage = {
        id: `smsg_${Date.now()}_c`,
        senderRole: 'customer',
        senderName: ticket.userName,
        text: message,
        timestamp: new Date().toISOString(),
      };
      const updated = await saveSupportTicket({
        ...ticket,
        messages: [...(ticket.messages || []), msg],
      });
      return res.status(200).json({ ok: true, ticket: updated });
    }

    // ---- Admin-only moderation & Human Support Desk actions ----
    if (!isAdmin) {
      return res.status(401).json({ ok: false, error: 'অ্যাডমিন অনুমোদন প্রয়োজন।' });
    }

    const ticketId = String(body.ticketId || '').trim();
    if (!ticketId) {
      return res.status(400).json({ ok: false, error: 'Ticket ID দিন।' });
    }
    const ticket = await getSupportTicketById(ticketId);
    if (!ticket) {
      return res.status(404).json({ ok: false, error: 'সাপোর্ট টিকেট পাওয়া যায়নি।' });
    }

    if (action === 'approve_ai_reply') {
      const replyText = String(body.replyText || ticket.aiDraftReply || '').trim();
      if (!replyText) {
        return res.status(400).json({ ok: false, error: 'অনুমোদনের জন্য উত্তর লিখুন।' });
      }
      const approvedMsg: HelpSupportMessage = {
        id: `smsg_${Date.now()}_adm`,
        senderRole: 'admin',
        senderName: String(body.adminName || 'Admin Approved Support'),
        text: replyText,
        timestamp: new Date().toISOString(),
      };
      const updated = await saveSupportTicket({
        ...ticket,
        status: 'admin_approved',
        finalReply: replyText,
        assignedAgent: String(body.adminName || ticket.assignedAgent || 'Admin'),
        messages: [...(ticket.messages || []), approvedMsg],
      });
      return res.status(200).json({ ok: true, ticket: updated });
    }

    if (action === 'escalate_human') {
      const sysMsg: HelpSupportMessage = {
        id: `smsg_${Date.now()}_esc`,
        senderRole: 'system',
        senderName: 'Human Support Desk',
        text: String(body.note || 'টিকেটটি Human Support Desk-এ প্রেরণ করা হয়েছে।'),
        timestamp: new Date().toISOString(),
      };
      const updated = await saveSupportTicket({
        ...ticket,
        tier: 'critical',
        status: 'escalated_human',
        assignedAgent: String(body.assignedAgent || 'Human Support Desk'),
        messages: [...(ticket.messages || []), sysMsg],
      });
      return res.status(200).json({ ok: true, ticket: updated });
    }

    if (action === 'human_reply' || action === 'resolve') {
      const replyText = String(body.replyText || '').trim();
      const nextMsgs = [...(ticket.messages || [])];
      if (replyText) {
        nextMsgs.push({
          id: `smsg_${Date.now()}_hd`,
          senderRole: 'human_desk',
          senderName: String(body.agentName || 'MarketBD Human Support Desk'),
          text: replyText,
          timestamp: new Date().toISOString(),
        });
      }
      const updated = await saveSupportTicket({
        ...ticket,
        status: action === 'resolve' ? 'resolved' : 'escalated_human',
        finalReply: replyText || ticket.finalReply,
        assignedAgent: String(body.agentName || ticket.assignedAgent || 'Human Support Desk'),
        messages: nextMsgs,
      });
      return res.status(200).json({ ok: true, ticket: updated });
    }

    return res.status(400).json({ ok: false, error: 'Unknown action' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Support tickets error' });
  }
}
