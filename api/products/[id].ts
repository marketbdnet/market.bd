import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAdminRequest } from '../admin-auth.js';
import { safeParseJsonBody } from '../_lib/http.js';
import {
  applySafeCors,
  extractCaller,
  fetchFirestoreProducts,
  isProductOwner,
  loadAdCommentsStore,
  markProductDeletedInCache,
  sanitizeProductForPublic,
  saveAdCommentsStore,
  upsertProductInCache,
} from '../products.js';
import { sanitizeProductSellerForPublic } from '../../src/utils/sellerSanitizer.js';

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  applySafeCors(req, res, 'GET, POST, PUT, DELETE, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const reqPath = String(req.url || '').split('?')[0];
    const querySub = String(Array.isArray(req.query?.__sub) ? req.query.__sub[0] : (req.query?.__sub || '')).trim().toLowerCase();
    const isViewPath = querySub === 'view' || /\/view$/i.test(reqPath);
    const isCommentsPath = querySub === 'comments' || /\/comments$/i.test(reqPath);

    const rawQueryId = Array.isArray(req.query?.id) ? req.query.id[0] : req.query?.id;
    const urlFallbackId = reqPath
      .replace(/^\/+api\/products\/?/, '')
      .replace(/\/(view|comments)\/?$/i, '')
      .replace(/\/+$/, '');
    const id = decodeURIComponent(String(rawQueryId || urlFallbackId || '')).trim();
    if (!id) {
      return res.status(400).json({ success: false, message: 'Product ID is required' });
    }

    const isAdmin = verifyAdminRequest(req);
    const caller = extractCaller(req);
    const productList = await fetchFirestoreProducts();
    const found = productList.find(p => p.id === id || p.slug === id);

    if (req.method === 'POST' && isViewPath) {
      if (!found) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      const nextViews = Math.max(0, Number(found.views || 0)) + 1;
      upsertProductInCache({ ...found, views: nextViews });
      return res.status(200).json({ success: true, id: found.id, views: nextViews });
    }

    if (req.method === 'GET' && isCommentsPath) {
      if (!found) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      const existingComments = loadAdCommentsStore();
      const matching = existingComments.filter((c: any) => c && c.productId === found.id);
      const seen = new Set<string>();
      const commenters: string[] = [];
      for (const c of matching) {
        const name = String(c.authorName || 'Verified Customer').trim().slice(0, 100);
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          commenters.push(name);
        }
      }
      return res.status(200).json({
        success: true,
        productId: found.id,
        commentsCount: Math.max(Number(found.commentsCount || 0), matching.length),
        commenters,
      });
    }

    if (req.method === 'POST' && isCommentsPath) {
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Please sign in to submit a comment.' });
      }
      const body = safeParseJsonBody(req);
      const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        return res.status(400).json({ success: false, message: 'Comment text is required.' });
      }
      if (rawText.length > 1000) {
        return res.status(400).json({ success: false, message: 'Comment cannot exceed 1000 characters.' });
      }
      if (!found) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const authorId = caller.userId || (isAdmin ? 'admin-master' : caller.phone || caller.email);
      const authorNameRaw = typeof body?.authorName === 'string' ? body.authorName.trim() : '';
      const newComment = {
        id: commentId,
        productId: found.id,
        productTitle: String(found.titleBn || found.title || found.id).slice(0, 200),
        authorId: String(authorId).slice(0, 128),
        authorName: (authorNameRaw || (isAdmin ? 'Admin' : 'Verified Customer')).slice(0, 100),
        authorPhone: String(caller.phone || body?.authorPhone || '').trim().slice(0, 30),
        authorEmail: String(caller.email || body?.authorEmail || '').trim().slice(0, 150),
        text: rawText,
        createdAt: new Date().toISOString(),
      };
      const existingComments = loadAdCommentsStore();
      const nextComments = [newComment, ...existingComments];
      saveAdCommentsStore(nextComments);
      const nextCount = nextComments.filter((c) => c && c.productId === found.id).length;
      upsertProductInCache({ ...found, commentsCount: nextCount });
      return res.status(201).json({
        success: true,
        productId: found.id,
        commentsCount: nextCount,
      });
    }

    if (req.method === 'GET') {
      if (!found) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      const rawStatus = String(found.status || '').toLowerCase();
      if (!isAdmin && !isProductOwner(found, caller) && (rawStatus === 'pending' || rawStatus === 'rejected' || rawStatus === 'under_review' || rawStatus === 'in_review')) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      return res.status(200).json({ success: true, data: sanitizeProductForPublic(found, caller, isAdmin) });
    }

    if (req.method === 'PUT') {
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to update an ad.' });
      }
      if (found && !isAdmin && !isProductOwner(found, caller)) {
        return res.status(403).json({ success: false, message: 'Forbidden: you do not own this ad.' });
      }
      const updateData = { ...safeParseJsonBody(req) };
      if (!isAdmin && found) {
        const wasApproved = found.status === 'active' || found.status === 'approved' || found.isApproved === true;
        if (!wasApproved && (updateData.status === 'active' || updateData.status === 'approved' || updateData.isApproved === true)) {
          updateData.status = found.status || 'pending';
          updateData.isApproved = found.isApproved ?? false;
          updateData.isActive = found.isActive ?? false;
        }
        if (updateData.status === 'rejected') {
          updateData.status = found.status;
        }
      }
      const merged = sanitizeProductSellerForPublic(found ? { ...found, ...updateData, id } : { id, ...updateData });
      upsertProductInCache(merged);
      return res.status(200).json({ success: true, message: 'Product updated cleanly', data: merged });
    }

    if (req.method === 'DELETE') {
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to delete an ad.' });
      }
      if (!isAdmin && found && !isProductOwner(found, caller)) {
        return res.status(403).json({ success: false, message: 'Forbidden: you do not own this ad.' });
      }
      markProductDeletedInCache(id);
      return res.status(200).json({ success: true, message: 'Product deleted and recorded', id });
    }

    return res.status(405).json({ success: false, message: `Method ${req.method} Not Allowed` });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Server error' });
  }
}
