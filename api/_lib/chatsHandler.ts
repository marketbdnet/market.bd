import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAdminRequest } from '../admin-auth.js';
import { safeParseJsonBody } from './http.js';

const TMP_CHATS_FILE = path.join(os.tmpdir(), '.marketbd_chats_v1.json');
const TMP_MEDIA_DIR = path.join(os.tmpdir(), 'marketbd_chat_media');
const CHAT_MEDIA_MIME_EXT: Record<string, { ext: string; type: 'image' | 'video' }> = {
  'image/jpeg': { ext: 'jpg', type: 'image' },
  'image/jpg': { ext: 'jpg', type: 'image' },
  'image/png': { ext: 'png', type: 'image' },
  'image/webp': { ext: 'webp', type: 'image' },
  'image/gif': { ext: 'gif', type: 'image' },
  'video/mp4': { ext: 'mp4', type: 'video' },
  'video/webm': { ext: 'webm', type: 'video' },
  'video/quicktime': { ext: 'mov', type: 'video' },
  'video/3gpp': { ext: '3gp', type: 'video' },
};
const CHAT_MEDIA_EXT_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.3gp': 'video/3gpp',
};

let memoryThreads: any[] = [];

function normPhoneDigits(p?: string): string {
  const d = String(p || '').replace(/\D/g, '');
  return d ? d.replace(/^880?/, '').replace(/^0+/, '') : '';
}

function extractCallerIdentity(req: any) {
  const rawId = String(req?.headers?.['x-user-id'] || '').trim();
  const userId =
    rawId && rawId !== 'user-me' && rawId !== 'guest' && rawId !== 'anonymous' ? rawId : '';
  const email = String(req?.headers?.['x-user-email'] || '').trim().toLowerCase();
  const phone = normPhoneDigits(String(req?.headers?.['x-user-phone'] || ''));
  return { userId, email, phone };
}

function isDummyChatThread(thread: any): boolean {
  if (!thread || !thread.id) return true;
  const text = `${thread.seller?.name || ''} ${thread.buyerName || ''}`.toLowerCase();
  return text.includes('dummy') || text.includes('sample test');
}

function isChatParticipant(thread: any, caller: { userId: string; email: string; phone: string }): boolean {
  if (!thread) return false;
  if (caller.userId && (thread.buyerId === caller.userId || thread.seller?.id === caller.userId)) {
    return true;
  }
  if (
    caller.email &&
    ((thread.buyerEmail && String(thread.buyerEmail).toLowerCase() === caller.email) ||
      (thread.seller?.email && String(thread.seller.email).toLowerCase() === caller.email))
  ) {
    return true;
  }
  if (
    caller.phone.length >= 9 &&
    ((thread.buyerPhone && normPhoneDigits(thread.buyerPhone) === caller.phone) ||
      (thread.seller?.phone && normPhoneDigits(thread.seller.phone) === caller.phone))
  ) {
    return true;
  }
  return false;
}

function loadThreads(): any[] {
  if (memoryThreads.length > 0) return memoryThreads;
  try {
    if (fs.existsSync(TMP_CHATS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TMP_CHATS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) {
        memoryThreads = parsed;
        return memoryThreads;
      }
    }
  } catch {
    // ignore corrupt tmp cache
  }
  return memoryThreads;
}

function saveThreads(threads: any[]) {
  memoryThreads = threads;
  try {
    fs.writeFileSync(TMP_CHATS_FILE, JSON.stringify(threads), 'utf-8');
  } catch {
    // ignore read-only fs errors
  }
}

export async function handleChatsRoute(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  const rawSub = String(
    Array.isArray(req?.query?.__sub) ? req.query.__sub.join('/') : req?.query?.__sub || ''
  ).trim();
  const urlPath = String(req?.url || '').split('?')[0];
  const fallbackSub = urlPath.replace(/^\/+api\/chats\/?/i, '').replace(/\/+$/, '');
  const sub = (rawSub || fallbackSub || '').replace(/^\/+/, '');
  const subLower = sub.toLowerCase();

  // SSE endpoint fallback (Vercel Serverless doesn't hold infinite connections, return clean connected event)
  if (req.method === 'GET' && subLower === 'stream') {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    return res.status(200).send(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
  }

  // Serve uploaded chat media binary from tmp
  if (req.method === 'GET' && subLower.startsWith('media/')) {
    const filename = sub.slice('media/'.length).trim();
    if (!/^[a-zA-Z0-9_.-]+$/.test(filename)) {
      return res.status(400).json({ success: false, message: 'Invalid filename' });
    }
    const target = path.resolve(TMP_MEDIA_DIR, filename);
    if (!target.startsWith(path.resolve(TMP_MEDIA_DIR) + path.sep) || !fs.existsSync(target)) {
      return res.status(404).json({ success: false, message: 'Media not found' });
    }
    const ext = path.extname(filename).toLowerCase();
    res.setHeader('Content-Type', CHAT_MEDIA_EXT_MIME[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(200).send(fs.readFileSync(target));
  }

  const isAdmin = verifyAdminRequest(req);
  const caller = extractCallerIdentity(req);
  const threads = loadThreads();

  if (req.method === 'GET' && !sub) {
    if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
      return res.status(401).json({ success: false, message: 'Authentication required to load chats.' });
    }
    const valid = threads.filter((t) => !isDummyChatThread(t));
    const filtered = isAdmin ? valid : valid.filter((t) => isChatParticipant(t, caller));
    return res.status(200).json({ success: true, data: filtered });
  }

  if (req.method === 'POST' && subLower === 'media') {
    if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
      return res.status(401).json({ success: false, message: 'Authentication required to upload chat media.' });
    }
    const body = safeParseJsonBody(req);
    const rawDataUrl = String(body?.dataUrl || '').trim();
    const rawMime = String(body?.mimeType || '').trim().toLowerCase().split(';')[0];
    const match = /^data:([a-zA-Z0-9/+.-]+)(?:;[^,]*)?;base64,(.+)$/.exec(rawDataUrl);
    const effectiveMime = (match ? match[1].toLowerCase() : rawMime).split(';')[0];
    const base64Payload = match ? match[2] : rawDataUrl;
    const meta = CHAT_MEDIA_MIME_EXT[effectiveMime];
    if (!meta || !base64Payload) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported media type. Allowed: JPG, PNG, WEBP, GIF, MP4, WEBM, MOV, 3GP.',
      });
    }
    const buffer = Buffer.from(base64Payload, 'base64');
    if (!buffer.length || buffer.length > 4 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        message: 'Media file exceeds serverless upload size limit (4 MB).',
      });
    }
    fs.mkdirSync(TMP_MEDIA_DIR, { recursive: true });
    const safeFilename = `cm-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${meta.ext}`;
    fs.writeFileSync(path.join(TMP_MEDIA_DIR, safeFilename), buffer);
    return res.status(201).json({
      success: true,
      url: `/api/chats/media/${safeFilename}`,
      mediaType: meta.type,
      size: buffer.length,
    });
  }

  if (req.method === 'POST' && subLower === 'thread') {
    if (!isAdmin && !caller.userId) {
      return res.status(401).json({ success: false, message: 'Authentication required to start a chat.' });
    }
    const body = safeParseJsonBody(req);
    const incoming = body?.thread;
    if (!incoming || !incoming.id || !incoming.productId) {
      return res.status(400).json({ success: false, message: 'Valid thread object required' });
    }
    if (!isAdmin && incoming.buyerId !== caller.userId) {
      return res.status(403).json({ success: false, message: 'Forbidden: thread buyer does not match caller.' });
    }
    const existingIdx = threads.findIndex(
      (t: any) => t.id === incoming.id || (t.productId === incoming.productId && t.buyerId === incoming.buyerId)
    );
    if (existingIdx >= 0) {
      const existing = threads[existingIdx];
      if (isAdmin && typeof incoming.replyDisabled === 'boolean' && existing.replyDisabled !== incoming.replyDisabled) {
        const updated = { ...existing, replyDisabled: incoming.replyDisabled };
        threads[existingIdx] = updated;
        saveThreads(threads);
        return res.status(200).json({ success: true, data: updated });
      }
      return res.status(200).json({ success: true, data: existing });
    }
    const cleanThread = {
      ...incoming,
      replyDisabled: isAdmin ? Boolean(incoming.replyDisabled) : false,
      messages: Array.isArray(incoming.messages) ? incoming.messages : [],
    };
    const next = [cleanThread, ...threads];
    saveThreads(next);
    return res.status(201).json({ success: true, data: cleanThread });
  }

  if (req.method === 'POST' && subLower === 'thread-settings') {
    if (!isAdmin) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only Admin can modify reply lock settings.' });
    }
    const { threadId, replyDisabled } = safeParseJsonBody(req);
    if (!threadId || typeof replyDisabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'threadId and boolean replyDisabled are required.' });
    }
    const idx = threads.findIndex((t: any) => t.id === threadId);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Chat thread not found' });
    }
    const updated = { ...threads[idx], replyDisabled };
    threads[idx] = updated;
    saveThreads(threads);
    return res.status(200).json({ success: true, data: updated });
  }

  if (req.method === 'POST' && subLower === 'message') {
    if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
      return res.status(401).json({ success: false, message: 'Authentication required to send messages.' });
    }
    const { threadId, message, threadSnapshot } = safeParseJsonBody(req);
    if (!threadId || !message || !message.id) {
      return res.status(400).json({ success: false, message: 'threadId and message are required' });
    }
    let idx = threads.findIndex((t: any) => t.id === threadId);
    if (idx === -1 && threadSnapshot) {
      if (!isAdmin && !isChatParticipant(threadSnapshot, caller)) {
        return res.status(403).json({ success: false, message: 'Forbidden: caller is not a chat participant.' });
      }
      threads.unshift({
        ...threadSnapshot,
        replyDisabled: isAdmin ? Boolean(threadSnapshot.replyDisabled) : false,
        messages: [],
      });
      idx = 0;
    }
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Chat thread not found' });
    }
    const target = threads[idx];
    if (!isAdmin && !isChatParticipant(target, caller)) {
      return res.status(403).json({ success: false, message: 'Forbidden: caller is not a chat participant.' });
    }
    if (!isAdmin && target.replyDisabled === true) {
      return res.status(403).json({
        success: false,
        code: 'REPLY_DISABLED',
        message: 'এটি মার্কেটবিডি এডমিনের পক্ষ থেকে একমুখী বার্তা — এই চ্যাটে রিপ্লাই অপশন বন্ধ রয়েছে।',
      });
    }
    const existingMsgs: any[] = Array.isArray(target.messages) ? target.messages : [];
    if (!existingMsgs.some((m: any) => m.id === message.id)) {
      const deliveredMsg = {
        ...message,
        senderId: !isAdmin && caller.userId ? caller.userId : message.senderId,
        status: message.status || 'delivered',
      };
      const updatedThread = {
        ...target,
        lastMessage: deliveredMsg.text,
        lastMessageTime: deliveredMsg.timestamp,
        unreadCount: (target.unreadCount || 0) + 1,
        messages: [...existingMsgs, deliveredMsg],
      };
      threads.splice(idx, 1);
      threads.unshift(updatedThread);
      saveThreads(threads);
      return res.status(200).json({ success: true, data: updatedThread });
    }
    return res.status(200).json({ success: true, data: target });
  }

  if (req.method === 'POST' && subLower === 'read') {
    if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    const { threadId, readerId } = safeParseJsonBody(req);
    if (!threadId) {
      return res.status(200).json({ success: true });
    }
    const idx = threads.findIndex((t: any) => t.id === threadId);
    if (idx >= 0) {
      const t = threads[idx];
      if (!isAdmin && !isChatParticipant(t, caller)) {
        return res.status(403).json({ success: false, message: 'Forbidden: caller is not a chat participant.' });
      }
      const effectiveReaderId = caller.userId || readerId;
      const updatedMsgs = (t.messages || []).map((m: any) =>
        effectiveReaderId && m.senderId !== effectiveReaderId ? { ...m, status: 'seen' } : m
      );
      const updatedThread = { ...t, unreadCount: 0, messages: updatedMsgs };
      threads[idx] = updatedThread;
      saveThreads(threads);
      return res.status(200).json({ success: true, data: updatedThread });
    }
    return res.status(200).json({ success: true });
  }

  if (req.method === 'DELETE' && sub) {
    if (!isAdmin) {
      if (!caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Admin authorization required to delete chat conversations.' });
      }
      return res.status(403).json({ success: false, message: 'Forbidden: Only Admin can delete chat conversations.' });
    }
    const next = threads.filter((t: any) => t.id !== sub);
    saveThreads(next);
    return res.status(200).json({ success: true, threadId: sub });
  }

  return res.status(405).json({ success: false, message: `Unsupported chat route ${req.method} ${sub}` });
}
