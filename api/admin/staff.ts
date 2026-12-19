import type { VercelRequest, VercelResponse } from '@vercel/node';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { verifyAdminRequest, verifySuperAdminRequest } from '../admin-auth.js';
import { safeParseJsonBody } from '../_lib/http.js';

const SYNC_STATE_FILE = path.join(process.cwd(), 'server_sync_state.json');
const TMP_STAFF_FILE = path.join(os.tmpdir(), '.marketbd_admin_staff.json');

const DEFAULT_STAFF = [
  {
    id: 'staff-master-super',
    name: 'Official Super Admin',
    email: 'official.marketbd@gmail.com',
    phone: '+8801723230230',
    role: 'Super Admin',
    status: 'Active',
    mfaEnabled: true,
    lastLogin: new Date().toISOString(),
    lastLoginIp: '',
    createdAt: new Date().toISOString(),
    createdBy: 'System Root',
  },
];

function readStaffStore(): any[] {
  try {
    if (fs.existsSync(TMP_STAFF_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TMP_STAFF_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback to sync state
  }
  try {
    if (fs.existsSync(SYNC_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SYNC_STATE_FILE, 'utf-8'));
      if (Array.isArray(parsed?.adminStaffAccounts) && parsed.adminStaffAccounts.length > 0) {
        return parsed.adminStaffAccounts;
      }
    }
  } catch {
    // fallback to default
  }
  return DEFAULT_STAFF;
}

function writeStaffStore(staffList: any[]): boolean {
  try {
    if (fs.existsSync(SYNC_STATE_FILE)) {
      const existing = JSON.parse(fs.readFileSync(SYNC_STATE_FILE, 'utf-8')) || {};
      existing.adminStaffAccounts = staffList;
      existing.updatedAt = new Date().toISOString();
      fs.writeFileSync(SYNC_STATE_FILE, JSON.stringify(existing, null, 2), 'utf-8');
      return true;
    }
  } catch {
    // read-only filesystem on Vercel -> write to tmp below
  }
  try {
    fs.writeFileSync(TMP_STAFF_FILE, JSON.stringify(staffList, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

function resolveTargetId(req: any, body: any): string {
  const fromQuery = typeof req?.query?.id === 'string' ? req.query.id.trim() : '';
  if (fromQuery) return fromQuery;
  if (typeof body?.id === 'string' && body.id.trim()) return body.id.trim();
  const rawUrl = String(req?.url || '').split('?')[0];
  const parts = rawUrl.split('/').filter(Boolean);
  const last = parts[parts.length - 1] || '';
  return last && last !== 'staff' ? last : '';
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (!verifyAdminRequest(req)) {
    return res.status(401).json({ success: false, message: 'Admin authorization required' });
  }
  if (!verifySuperAdminRequest(req)) {
    return res.status(403).json({ success: false, message: 'Super Admin privilege required for staff governance' });
  }

  try {
    const staffList = readStaffStore();
    const body = safeParseJsonBody(req);

    if (req.method === 'GET') {
      return res.status(200).json({
        success: true,
        data: staffList,
      });
    }

    if (req.method === 'POST') {
      if (body.action === 'sync_all' && Array.isArray(body.staffList)) {
        writeStaffStore(body.staffList);
        return res.status(200).json({ success: true, data: body.staffList });
      }

      const { name, email, phone, role, customPermissions } = body;
      if (!name || !email || !role) {
        return res.status(400).json({ success: false, message: 'Name, email, and role are required' });
      }

      const newStaff = {
        id: 'staff-' + Date.now(),
        name: String(name).trim(),
        email: String(email).trim().toLowerCase(),
        phone: String(phone || '').trim(),
        role,
        customPermissions: Array.isArray(customPermissions) ? customPermissions : [],
        status: 'Active',
        mfaEnabled: role === 'Super Admin' || role === 'Security Admin',
        createdAt: new Date().toISOString(),
        createdBy: String(req?.headers?.['x-user-email'] || 'official.marketbd@gmail.com'),
      };

      const nextList = [...staffList, newStaff];
      writeStaffStore(nextList);
      return res.status(200).json({ success: true, message: 'Staff member created successfully', data: newStaff });
    }

    if (req.method === 'PUT') {
      const id = resolveTargetId(req, body);
      if (!id) return res.status(400).json({ success: false, message: 'Staff id is required' });
      const idx = staffList.findIndex((s: any) => s.id === id);
      if (idx === -1) return res.status(404).json({ success: false, message: 'Staff account not found' });

      staffList[idx] = { ...staffList[idx], ...body, id };
      writeStaffStore(staffList);
      return res.status(200).json({ success: true, message: 'Staff account updated', data: staffList[idx] });
    }

    if (req.method === 'DELETE') {
      const id = resolveTargetId(req, body);
      if (!id) return res.status(400).json({ success: false, message: 'Staff id is required' });
      const nextList = staffList.filter((s: any) => s.id !== id);
      writeStaffStore(nextList);
      return res.status(200).json({ success: true, message: 'Staff account removed' });
    }

    return res.status(405).json({ success: false, message: `Method ${req.method} Not Allowed` });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Staff management error' });
  }
}
