import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AuthUser, PermissionMatrix, UserRole } from './types.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || process.env.ADMIN_PASSCODE || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface SessionPayload {
  uid: number;
  email: string;
  role: UserRole;
  exp: number;
}

export function signSessionToken(user: AuthUser): string {
  const payload: SessionPayload = {
    uid: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours shift window
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(body).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.uid !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  permissions?: PermissionMatrix;
}

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, PermissionMatrix> = {
  'QC Inspector': {
    dashboard: { view: true },
    products: { view: true, create: false, edit: false, approve: false },
    customers: { view: true, create: false, edit: false, approve: false },
    inspections: { view: true, create: true, edit: true, approve: false, configure: false },
    ncrs: { view: true, create: true, edit: false, verify: false, close: false },
    samples: { view: true, create: false, edit: false, approve: false },
    coas: { view: true, create: false, edit: false, approve: false },
    lab: { view: true, create: true, edit: false, review: false },
    documents: { view: true, upload: false, approve: false, obsolete: false },
    courses: { view: true, create: true, edit: false, delete: false },
    qms: { view: true, manage: false, releaseHold: false },
    analytics: { view: false, export: false },
    admin: { users: false, permissions: false, backup: false, purgeDemo: false },
  },
  'QC Engineer': {
    dashboard: { view: true },
    products: { view: true, create: true, edit: true, approve: false },
    customers: { view: true, create: true, edit: true, approve: false },
    inspections: { view: true, create: true, edit: true, approve: false, configure: false },
    ncrs: { view: true, create: true, edit: true, verify: false, close: false },
    samples: { view: true, create: true, edit: true, approve: false },
    coas: { view: true, create: true, edit: true, approve: false },
    lab: { view: true, create: true, edit: true, review: false },
    documents: { view: true, upload: true, approve: false, obsolete: false },
    courses: { view: true, create: true, edit: true, delete: false },
    qms: { view: true, manage: true, releaseHold: false },
    analytics: { view: true, export: true },
    admin: { users: false, permissions: false, backup: false, purgeDemo: false },
  },
  'QC Supervisor': {
    dashboard: { view: true },
    products: { view: true, create: true, edit: true, approve: false },
    customers: { view: true, create: true, edit: true, approve: false },
    inspections: { view: true, create: true, edit: true, approve: true, configure: false },
    ncrs: { view: true, create: true, edit: true, verify: true, close: false },
    samples: { view: true, create: true, edit: true, approve: true },
    coas: { view: true, create: true, edit: true, approve: true },
    lab: { view: true, create: true, edit: true, review: true },
    documents: { view: true, upload: true, approve: false, obsolete: false },
    courses: { view: true, create: true, edit: true, delete: true },
    qms: { view: true, manage: true, releaseHold: true },
    analytics: { view: true, export: true },
    admin: { users: false, permissions: false, backup: false, purgeDemo: false },
  },
  'QC Manager': {
    dashboard: { view: true },
    products: { view: true, create: true, edit: true, approve: true },
    customers: { view: true, create: true, edit: true, approve: true },
    inspections: { view: true, create: true, edit: true, approve: true, configure: true },
    ncrs: { view: true, create: true, edit: true, verify: true, close: true },
    samples: { view: true, create: true, edit: true, approve: true },
    coas: { view: true, create: true, edit: true, approve: true },
    lab: { view: true, create: true, edit: true, review: true },
    documents: { view: true, upload: true, approve: true, obsolete: true },
    courses: { view: true, create: true, edit: true, delete: true },
    qms: { view: true, manage: true, releaseHold: true },
    analytics: { view: true, export: true },
    admin: { users: true, permissions: true, backup: true, purgeDemo: false },
  },
  'System Administrator': {
    dashboard: { view: true },
    products: { view: true, create: true, edit: true, approve: true },
    customers: { view: true, create: true, edit: true, approve: true },
    inspections: { view: true, create: true, edit: true, approve: true, configure: true },
    ncrs: { view: true, create: true, edit: true, verify: true, close: true },
    samples: { view: true, create: true, edit: true, approve: true },
    coas: { view: true, create: true, edit: true, approve: true },
    lab: { view: true, create: true, edit: true, review: true },
    documents: { view: true, upload: true, approve: true, obsolete: true },
    courses: { view: true, create: true, edit: true, delete: true },
    qms: { view: true, manage: true, releaseHold: true },
    analytics: { view: true, export: true },
    admin: { users: true, permissions: true, backup: true, purgeDemo: true },
  },
};

export function checkPermission(
  perms: PermissionMatrix | undefined,
  moduleKey: keyof PermissionMatrix,
  action: string
): boolean {
  if (!perms) return false;
  const mod = perms[moduleKey] as Record<string, boolean> | undefined;
  if (!mod) return false;
  return Boolean(mod[action]);
}

export function requirePermission(moduleKey: keyof PermissionMatrix, action: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !req.permissions) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!checkPermission(req.permissions, moduleKey, action)) {
      res.status(403).json({
        error: `Permission denied: ${req.authUser.role} lacks ${moduleKey}.${action}`,
      });
      return;
    }
    next();
  };
}
