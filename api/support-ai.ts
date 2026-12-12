import type { VercelRequest, VercelResponse } from '@vercel/node';
import { safeParseJsonBody } from './_lib/http.js';
import supportTicketsHandler from './_lib/supportTicketsHandler.js';
import {
  HelpSupportMessage,
  HelpSupportTicket,
  SupportTier,
  SupportTicketStatus,
  getSupportTicketById,
  saveSupportTicket,
} from './_lib/supportStore.js';

/**
 * MarketBD.Net Customer Help & Support Center AI Endpoint.
 * Strictly isolated inside Customer Help & Support Center — never creates Inbox/Chat messages.
 *
 * 3-Tier Routing:
 *  - simple   -> AI auto-replies immediately inside Help & Support Center
 *  - complex  -> Queued with AI draft for Admin Approval before customer visibility
 *  - critical -> Escalated immediately to Human Support Desk inside Help & Support Center
 */

const CRITICAL_PATTERNS =
  /scam|fraud|hacked|hack|cyber\s*crime|police|legal|threat|blackmail|extortion|steal|stolen|fake\s*seller|account\s*compromis|double\s*charg|unauthorized\s*payment|প্রতারণা|জালিয়াতি|হ্যাক|পুলিশ|আইনি|ব্ল্যাকমেইল|টাকা\s*মেরে|চুরি|জরুরি\s*নিরাপত্তা/i;

const COMPLEX_PATTERNS =
  /refund|dispute|bkash\s*trx|nagad\s*trx|rocket\s*trx|payment\s*pending|payment\s*verify|suspended|blocked|ban|appeal|verification\s*reject|account\s*delete|invoice|বিকাশ\s*পেমেন্ট|নগদ|রিফান্ড|অ্যাকাউন্ট\s*ব্লক|সাসপেন্ড|ভেরিফিকেশন\s*সমস্যা|বিজ্ঞাপন\s*রিজেক্ট|অভিযোগ/i;

export function classifySupportRuleFallback(question: string): SupportTier {
  const q = String(question || '').trim();
  if (CRITICAL_PATTERNS.test(q)) return 'critical';
  if (COMPLEX_PATTERNS.test(q)) return 'complex';
  return 'simple';
}

async function handleGeneralAiAssistant(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'POST only' });
  }
  try {
    const body = safeParseJsonBody(req);
    const query = String(body?.prompt || body?.userQuery || '').trim();
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(200).json({
        success: true,
        reply: `[এআই বার্তা (API Key ছাড়াই কাজ করছে)]: মার্কেট বিডি তে আপনাকে স্বাগতম! \nআপনি "${query}" লিখে সার্চ করেছেন। আমাদের প্ল্যাটফর্মে ঢাকা, চট্টগ্রাম, সিলেট সহ বাংলাদেশের ৬৪টি জেলায় দ্রুত গাড়ি, মোবাইল, ফ্ল্যাট, ল্যাপটপ এবং রকমারি বই ক্রয় ও বিক্রয় করতে পারবেন।`,
      });
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const systemInstruction =
      'You are "Market BD Smart AI Assistant" (মার্কেট বিডি এআই সহকারী), an intelligent marketplace deal advisor & listing writer for Bangladesh\'s premier verified online marketplace MarketBD.Net. Respond in friendly, natural Bengali (বাংলা) or English as requested. Provide concise price estimates in Bangladeshi Taka (৳), smart deal tips, or generate high-converting ad descriptions for sellers. Keep formatting bulleted and easy to read.';

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: query || 'MarketBD help',
      config: { systemInstruction },
    });

    return res.status(200).json({
      success: true,
      reply: response.text || '',
    });
  } catch (error: any) {
    console.error('ai-assistant Gemini API error:', error);
    return res.status(200).json({
      success: false,
      reply:
        'ক্ষমা করবেন, এআই সার্ভারে কিছুটা সমস্যা দেখা দিয়েছে। তবে আপনি সাধারণ সার্চ অ্যান্ড ফিল্টার অপশন দিয়ে আপনার প্রয়োজনীয় প্রোডাক্টটি খুঁজে পেতে পারেন।',
    });
  }
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  const reqPath = String(req?.url || '').split('?')[0].toLowerCase();
  const routeHint = String(req?.query?.__route || '').toLowerCase();
  if (routeHint === 'tickets' || reqPath.endsWith('/support-tickets')) {
    return supportTicketsHandler(req, res);
  }
  if (routeHint === 'ai-assistant' || reqPath.endsWith('/ai-assistant')) {
    return handleGeneralAiAssistant(req, res);
  }

  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'POST only' });
  }

  try {
    const body = safeParseJsonBody(req);
    const question = String(body.question || '').trim();
    if (!question) {
      return res.status(400).json({ ok: false, error: 'অনুগ্রহ করে আপনার প্রশ্নটি লিখুন।' });
    }

    const userId = String(body.userId || req?.headers?.['x-user-id'] || '').trim() || `guest_${Date.now()}`;
    const userName = String(body.userName || 'গ্রাহক').trim();
    const userPhone = body.userPhone ? String(body.userPhone).trim() : undefined;
    const userEmail = body.userEmail ? String(body.userEmail).trim() : undefined;
    const existingTicketId = String(body.ticketId || '').trim();
    const existingTicket = existingTicketId ? await getSupportTicketById(existingTicketId) : null;

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    let tier: SupportTier = classifySupportRuleFallback(question);
    let aiReplyText = '';

    // Always force critical safety escalation immediately if emergency/fraud pattern matches
    const forcedCritical = CRITICAL_PATTERNS.test(question);

    if (apiKey) {
      try {
        const { GoogleGenAI, Type } = await import('@google/genai');
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = [
          'You are the MarketBD.Net Customer Help & Support Center AI Assistant.',
          'Respond strictly for MarketBD.Net marketplace Customer Help & Support Center.',
          'Analyze the customer query and classify its complexity tier strictly:',
          '- "simple": general FAQ (how to post ad, how to register, OTP login help, ad approval timeline, pricing, categories, safety tips, helpline +880 1723-230230 or official.marketbd@gmail.com).',
          '- "complex": payment verification delay, bKash/Nagad transaction inquiry, rejected ad review, refund request, account verification or suspension appeal requiring Admin review/approval.',
          '- "critical": fraud/scam victim, stolen funds, hacked/compromised account, harassment, legal/cybercrime threat, emergency account lock.',
          'Write a helpful, polite reply in the SAME language as the customer (mostly Bengali or English, concise and clear).',
          'For "complex", draft the proposed solution for Admin Approval. For "critical", write a short reassuring notice that the case is being escalated to the Human Support Desk.',
        ].join(' ');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Customer Question: ${question}`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tier: {
                  type: Type.STRING,
                  description: 'Must be strictly one of: simple, complex, critical',
                },
                reply: {
                  type: Type.STRING,
                  description: 'Helpful concise response in customer language (Bengali or English).',
                },
              },
              required: ['tier', 'reply'],
            },
          },
        });

        const rawJson = (response.text || '').trim();
        if (rawJson) {
          const parsed = JSON.parse(rawJson);
          const modelTier = String(parsed?.tier || '').toLowerCase();
          if (!forcedCritical && (modelTier === 'simple' || modelTier === 'complex' || modelTier === 'critical')) {
            tier = modelTier as SupportTier;
          }
          if (typeof parsed?.reply === 'string' && parsed.reply.trim()) {
            aiReplyText = parsed.reply.trim();
          }
        }
      } catch (aiErr: any) {
        console.error('support-ai Gemini call error:', aiErr?.message || aiErr);
        // Critical & complex escalate/queue cleanly to Human/Admin support desk even if Gemini fails;
        // simple queries report upstream AI availability honestly instead of faking an AI response.
        if (tier === 'simple') {
          return res.status(424).json({
            ok: false,
            error: 'AI সাপোর্ট সহকারী সাময়িকভাবে অনুপলব্ধ। অনুগ্রহ করে আবার চেষ্টা করুন অথবা আমাদের হেল্পলাইন +880 1723-230230 এ যোগাযোগ করুন।',
            details: aiErr?.message,
          });
        }
      }
    } else if (tier === 'simple') {
      return res.status(422).json({
        ok: false,
        code: 'AI_NOT_CONFIGURED',
        error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। সাধারণ প্রশ্নে AI অটো-রিপ্লাই চালু করতে সার্ভার এনভায়রনমেন্টে GEMINI_API_KEY যোগ করুন।',
      });
    }

    const nowIso = new Date().toISOString();
    const customerMsg: HelpSupportMessage = {
      id: `smsg_${Date.now()}_c`,
      senderRole: 'customer',
      senderName: userName,
      text: question,
      timestamp: nowIso,
    };

    let status: SupportTicketStatus = 'auto_replied';
    let replyMessage: HelpSupportMessage;

    if (tier === 'critical') {
      status = 'escalated_human';
      const escalationText =
        aiReplyText ||
        'আপনার বিষয়টি জরুরি ও সংবেদনশীল হওয়ায় তাৎক্ষণিকভাবে MarketBD Human Support Desk-এ হস্তান্তর করা হয়েছে। আমাদের সাপোর্ট টিম এই হেল্প সেন্টার থেকেই দ্রুত সমাধান দেবে।';
      replyMessage = {
        id: `smsg_${Date.now()}_h`,
        senderRole: 'system',
        senderName: 'Human Support Desk (Escalated)',
        text: escalationText,
        timestamp: new Date().toISOString(),
      };
    } else if (tier === 'complex') {
      status = 'pending_admin_approval';
      const draftNotice =
        'আপনার প্রশ্নটি জটিল পর্যায়ের হওয়ায় AI একটি খসড়া উত্তর প্রস্তুত করেছে এবং অ্যাডমিন অনুমোদনের জন্য পাঠানো হয়েছে। অ্যাডমিন অনুমোদন দিলে উত্তরটি এখানে প্রদর্শিত হবে।';
      replyMessage = {
        id: `smsg_${Date.now()}_sys`,
        senderRole: 'system',
        senderName: 'Help Center Queue',
        text: draftNotice,
        timestamp: new Date().toISOString(),
      };
    } else {
      status = 'auto_replied';
      replyMessage = {
        id: `smsg_${Date.now()}_ai`,
        senderRole: 'ai',
        senderName: 'MarketBD Support AI',
        text: aiReplyText,
        timestamp: new Date().toISOString(),
      };
    }

    const nextMessages: HelpSupportMessage[] = [
      ...(existingTicket?.messages || []),
      customerMsg,
      replyMessage,
    ];

    const ticket: HelpSupportTicket = {
      id: existingTicket?.id || `ticket_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      userName,
      userPhone,
      userEmail,
      question,
      tier,
      status,
      ...(tier === 'complex' ? { aiDraftReply: aiReplyText } : {}),
      ...(tier === 'simple' ? { finalReply: aiReplyText } : {}),
      ...(tier === 'critical' ? { assignedAgent: 'Human Support Desk' } : {}),
      messages: nextMessages,
      createdAt: existingTicket?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const saved = await saveSupportTicket(ticket);

    return res.status(200).json({
      ok: true,
      isolatedToHelpCenter: true,
      tier,
      status,
      reply: tier === 'simple' ? aiReplyText : replyMessage.text,
      requiresAdminApproval: tier === 'complex',
      escalatedToHumanDesk: tier === 'critical',
      ticket: saved,
    });
  } catch (err: any) {
    console.error('support-ai handler error:', err);
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Help Center AI সিস্টেমে সমস্যা হয়েছে।',
    });
  }
}
