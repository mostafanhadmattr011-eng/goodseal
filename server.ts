import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  DEFAULT_ROLE_PERMISSIONS,
  hashPassword,
  requirePermission,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { DB_PATH, UPLOAD_DIR, db, findSingleLaneCcpByCode, initDatabase } from './server/db.ts';
import { computeSpcAnalysis } from './server/spc.ts';
import type { AuthUser, InspectionParameterDef, PermissionMatrix, UserRole } from './server/types.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '10mb' }));

// File upload configuration confined to UPLOAD_DIR
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const safeBase = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeBase}`;
    cb(null, unique);
  },
});

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.png', '.jpg', '.jpeg', '.webp', '.txt',
]);

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error(`Unsupported file type: ${ext}`));
      return;
    }
    cb(null, true);
  },
});

function logAudit(
  user: AuthUser | undefined,
  action: string,
  entityType: string,
  entityId: string | number | null,
  entityRef: string | null,
  details?: unknown
): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (user_id, user_name, user_role, action, entity_type, entity_id, entity_ref, details_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user?.id ?? null,
      user?.full_name ?? 'System',
      user?.role ?? 'System',
      action,
      entityType,
      entityId !== null ? String(entityId) : null,
      entityRef,
      details ? JSON.stringify(details) : null
    );
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

function getPermissionsForRole(role: UserRole): PermissionMatrix {
  const row = db.prepare('SELECT permissions_json FROM role_permissions WHERE role = ?').get(role) as
    | { permissions_json: string }
    | undefined;
  if (row) {
    try {
      return JSON.parse(row.permissions_json) as PermissionMatrix;
    } catch {
      return DEFAULT_ROLE_PERMISSIONS[role];
    }
  }
  return DEFAULT_ROLE_PERMISSIONS[role] ?? DEFAULT_ROLE_PERMISSIONS['QC Inspector'];
}

function nextSequenceNumber(prefix: string, table: string, column: string, pad = 4): string {
  const year = new Date().getFullYear();
  const pattern = `${prefix}-${year}-%`;
  const rows = db
    .prepare(`SELECT ${column} as val FROM ${table} WHERE ${column} LIKE ?`)
    .all(pattern) as Array<{ val: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const parts = r.val.split('-');
    const tail = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
    if (!Number.isNaN(tail) && tail > maxNum) maxNum = tail;
  }
  return `${prefix}-${year}-${String(maxNum + 1).padStart(pad, '0')}`;
}

function authMiddleware(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  const user = db
    .prepare('SELECT id, employee_id, full_name, email, role, department, active, signature_path FROM users WHERE id = ?')
    .get(payload.uid) as AuthUser | undefined;
  if (!user || !user.active) {
    res.status(401).json({ error: 'User account inactive or not found' });
    return;
  }
  req.authUser = user;
  req.permissions = getPermissionsForRole(user.role);
  next();
}

function getUserSignatureMap(): Map<string, string> {
  const rows = db
    .prepare("SELECT full_name, signature_path FROM users WHERE signature_path IS NOT NULL AND TRIM(signature_path) != ''")
    .all() as Array<{ full_name: string; signature_path: string }>;
  const map = new Map<string, string>();
  for (const r of rows) {
    if (r.full_name && r.signature_path) {
      map.set(r.full_name.trim().toLowerCase(), r.signature_path);
    }
  }
  return map;
}

function lookupSignature(sigMap: Map<string, string>, name?: string | null): string | null {
  if (!name) return null;
  return sigMap.get(String(name).trim().toLowerCase()) ?? null;
}

// ---------- HEALTH & AUTH ROUTES ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'GoodSeal QC Portal' });
});

app.get('/api/auth/status', (_req, res) => {
  const adminCount = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'System Administrator' AND active = 1")
    .get() as { cnt: number };
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const needsAdminClaim = adminCount.cnt === 0 && !hasEnvPasscode;
  res.json({
    needsAdminClaim,
    hasEnvPasscode,
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const adminCount = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'System Administrator' AND active = 1")
    .get() as { cnt: number };
  if (hasEnvPasscode || adminCount.cnt > 0) {
    res.status(403).json({ error: 'Administrator setup is already locked. Please sign in.' });
    return;
  }

  const { full_name, email, password, employee_id } = req.body as Record<string, string>;
  if (!full_name?.trim() || !email?.trim() || !password || password.length < 8) {
    res.status(400).json({ error: 'Full name, valid email, and password (min 8 chars) are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const empId = employee_id?.trim() || 'GS-ADMIN-001';
  const passwordHash = hashPassword(password);

  try {
    const result = db
      .prepare(`
        INSERT INTO users (employee_id, full_name, email, password_hash, role, department, active)
        VALUES (?, ?, ?, ?, 'System Administrator', 'Quality Control & IT', 1)
      `)
      .run(empId, full_name.trim(), normalizedEmail, passwordHash);

    const user = db
      .prepare('SELECT id, employee_id, full_name, email, role, department, active, signature_path FROM users WHERE id = ?')
      .get(result.lastInsertRowid) as AuthUser;

    const token = signSessionToken(user);
    const permissions = getPermissionsForRole(user.role);
    logAudit(user, 'CLAIM_ADMIN', 'user', user.id, user.employee_id, { email: user.email });
    res.status(201).json({ token, user, permissions });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to create administrator';
    res.status(400).json({ error: message });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email?.trim() || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const envPass = process.env.ADMIN_PASSCODE?.trim();

  // Optional env passcode bootstrap login for System Administrator
  if (envPass && password === envPass && (normalizedEmail === 'admin' || normalizedEmail.includes('admin'))) {
    let admin = db
      .prepare("SELECT id, employee_id, full_name, email, role, department, active, signature_path FROM users WHERE role = 'System Administrator' LIMIT 1")
      .get() as AuthUser | undefined;
    if (!admin) {
      const insert = db
        .prepare(`
          INSERT INTO users (employee_id, full_name, email, password_hash, role, department, active)
          VALUES ('GS-ADMIN-001', 'System Administrator', ?, ?, 'System Administrator', 'Quality Control', 1)
        `)
        .run(normalizedEmail, hashPassword(envPass));
      admin = db
        .prepare('SELECT id, employee_id, full_name, email, role, department, active, signature_path FROM users WHERE id = ?')
        .get(insert.lastInsertRowid) as AuthUser;
    }
    const token = signSessionToken(admin);
    const permissions = getPermissionsForRole(admin.role);
    logAudit(admin, 'LOGIN', 'user', admin.id, admin.employee_id);
    res.json({ token, user: admin, permissions });
    return;
  }

  const row = db
    .prepare('SELECT id, employee_id, full_name, email, password_hash, role, department, active, signature_path FROM users WHERE lower(email) = ? OR lower(employee_id) = ?')
    .get(normalizedEmail, normalizedEmail) as (AuthUser & { password_hash: string }) | undefined;

  if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials or inactive account.' });
    return;
  }

  const user: AuthUser = {
    id: row.id,
    employee_id: row.employee_id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    department: row.department,
    active: row.active,
    signature_path: row.signature_path ?? null,
  };
  const token = signSessionToken(user);
  const permissions = getPermissionsForRole(user.role);
  logAudit(user, 'LOGIN', 'user', user.id, user.employee_id);
  res.json({ token, user, permissions });
});

app.get('/api/auth/me', authMiddleware, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser, permissions: req.permissions });
});

app.put('/api/profile/signature', authMiddleware, (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const { signature_path } = req.body as { signature_path?: string | null };
  const cleanPath = signature_path ? path.basename(String(signature_path)) : null;
  db.prepare("UPDATE users SET signature_path = ?, updated_at = datetime('now') WHERE id = ?").run(
    cleanPath,
    req.authUser.id
  );
  const updated = db
    .prepare('SELECT id, employee_id, full_name, email, role, department, active, signature_path FROM users WHERE id = ?')
    .get(req.authUser.id) as AuthUser;
  logAudit(req.authUser, 'UPDATE_SIGNATURE', 'user', req.authUser.id, req.authUser.employee_id);
  res.json({ ok: true, user: updated });
});

// ---------- FILE UPLOAD & DOWNLOAD ----------
app.post('/api/upload', authMiddleware, upload.single('file'), (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }
  res.json({
    file_path: req.file.filename,
    file_name: req.file.originalname,
    size: req.file.size,
  });
});

app.get('/api/files/:filename', authMiddleware, (req: AuthenticatedRequest, res) => {
  const filename = path.basename(req.params.filename || '');
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  if (req.query.inline === '1') {
    res.sendFile(resolved);
    return;
  }
  res.download(resolved);
});

// ---------- DASHBOARD & NOTIFICATIONS & GLOBAL SEARCH ----------
app.get('/api/dashboard', authMiddleware, (req: AuthenticatedRequest, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const totalProducts = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  const approvedTds = (
    db.prepare("SELECT COUNT(*) as c FROM products WHERE approval_status = 'Approved'").get() as { c: number }
  ).c;
  const openInternalNcrs = (
    db.prepare("SELECT COUNT(*) as c FROM ncrs WHERE ncr_type = 'Internal' AND status != 'Closed'").get() as { c: number }
  ).c;
  const openSupplierNcrs = (
    db.prepare("SELECT COUNT(*) as c FROM ncrs WHERE ncr_type = 'Supplier' AND status != 'Closed'").get() as { c: number }
  ).c;
  const openCustomerNcrs = (
    db.prepare("SELECT COUNT(*) as c FROM ncrs WHERE ncr_type IN ('Customer Complaint', 'External') AND status != 'Closed'").get() as { c: number }
  ).c;
  const openExternalNcrs = openSupplierNcrs + openCustomerNcrs;
  const pendingCapa = (
    db.prepare("SELECT COUNT(*) as c FROM ncrs WHERE status IN ('Open', 'Under Investigation', 'Action in Progress', 'Pending Verification')").get() as { c: number }
  ).c;
  const pendingSampleFeedback = (
    db.prepare("SELECT COUNT(*) as c FROM samples WHERE status IN ('Dispatched', 'Awaiting Feedback')").get() as { c: number }
  ).c;
  const coasGenerated = (
    db.prepare("SELECT COUNT(*) as c FROM coas WHERE status != 'Superseded'").get() as { c: number }
  ).c;
  const inspectionsToday = (
    db.prepare("SELECT COUNT(*) as c FROM inspections WHERE inspection_date = ? AND status != 'Draft'").get(today) as { c: number }
  ).c;
  const productsOnHold = (
    db.prepare("SELECT COUNT(*) as c FROM holds WHERE status = 'On Hold'").get() as { c: number }
  ).c;
  const upcomingCalibrations = (
    db.prepare("SELECT COUNT(*) as c FROM calibrations WHERE next_cal_date <= ? OR status IN ('Due Soon', 'Overdue')").get(in30Days) as { c: number }
  ).c;

  const ncrTrends = db
    .prepare(`
      SELECT substr(ncr_date, 1, 7) as month,
        SUM(CASE WHEN ncr_type = 'Internal' THEN 1 ELSE 0 END) as internal_count,
        SUM(CASE WHEN ncr_type = 'Supplier' THEN 1 ELSE 0 END) as supplier_count,
        SUM(CASE WHEN ncr_type IN ('Customer Complaint', 'External') THEN 1 ELSE 0 END) as customer_count,
        SUM(CASE WHEN ncr_type != 'Internal' THEN 1 ELSE 0 END) as external_count
      FROM ncrs
      GROUP BY substr(ncr_date, 1, 7)
      ORDER BY month ASC
      LIMIT 12
    `)
    .all();

  const rejectionByMachine = db
    .prepare(`
      SELECT recorder_type,
        COUNT(*) as total,
        SUM(CASE WHEN overall_result = 'FAIL' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN overall_result = 'PASS' THEN 1 ELSE 0 END) as passed
      FROM inspections
      WHERE status != 'Draft'
      GROUP BY recorder_type
    `)
    .all();

  const supplierPerformance = db
    .prepare(`
      SELECT supplier_name, material_type, qualification_status, audit_score,
        (SELECT COUNT(*) FROM inspections i WHERE i.supplier_name = s.supplier_name AND i.overall_result = 'FAIL') as failed_lots,
        (SELECT COUNT(*) FROM inspections i WHERE i.supplier_name = s.supplier_name) as total_lots
      FROM suppliers s
      ORDER BY audit_score DESC
    `)
    .all();

  const complaintByCustomer = db
    .prepare(`
      SELECT COALESCE(NULLIF(customer_name, ''), 'Unassigned') as customer_name, COUNT(*) as count
      FROM ncrs
      WHERE ncr_type IN ('Customer Complaint', 'External')
      GROUP BY customer_name
    `)
    .all();

  const recentActivities = db
    .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12')
    .all();

  const pendingTasks = [
    ...db
      .prepare("SELECT id, coa_no as ref, customer_name || ' · ' || product_code as title, 'Pending COA Approval' as task_type, mfg_date as due_date FROM coas WHERE status = 'Pending Approval' LIMIT 5")
      .all(),
    ...db
      .prepare("SELECT id, ncr_no as ref, defect_classification || ' (' || status || ')' as title, 'Open NCR / CAPA' as task_type, target_date as due_date FROM ncrs WHERE status != 'Closed' LIMIT 5")
      .all(),
    ...db
      .prepare("SELECT id, equipment_id as ref, equipment_name || ' (' || status || ')' as title, 'Calibration Due' as task_type, next_cal_date as due_date FROM calibrations WHERE next_cal_date <= ? OR status IN ('Due Soon', 'Overdue') LIMIT 5")
      .all(in30Days),
    ...db
      .prepare("SELECT id, hold_no as ref, product_code || ' Batch ' || batch_no as title, 'Batch On Hold' as task_type, placed_at as due_date FROM holds WHERE status = 'On Hold' LIMIT 5")
      .all(),
  ];

  const demoCount = (db.prepare('SELECT COUNT(*) as c FROM products WHERE is_demo = 1').get() as { c: number }).c;

  res.json({
    kpis: {
      totalProducts,
      approvedTds,
      openInternalNcrs,
      openSupplierNcrs,
      openCustomerNcrs,
      openExternalNcrs,
      pendingCapa,
      pendingSampleFeedback,
      coasGenerated,
      inspectionsToday,
      productsOnHold,
      upcomingCalibrations,
    },
    charts: {
      ncrTrends,
      rejectionByMachine,
      supplierPerformance,
      complaintByCustomer,
    },
    recentActivities,
    pendingTasks,
    hasDemoData: demoCount > 0,
  });
});

app.get('/api/notifications', authMiddleware, (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const alerts: Array<{
    id: string;
    severity: 'critical' | 'warning' | 'info';
    category: string;
    title: string;
    detail: string;
    module: string;
  }> = [];

  const overdueNcrs = db
    .prepare("SELECT ncr_no, defect_classification, target_date FROM ncrs WHERE status != 'Closed' AND target_date IS NOT NULL AND target_date < ?")
    .all(today) as Array<{ ncr_no: string; defect_classification: string; target_date: string }>;
  for (const n of overdueNcrs) {
    alerts.push({
      id: `ncr-${n.ncr_no}`,
      severity: 'critical',
      category: 'Overdue NCR',
      title: `${n.ncr_no} — ${n.defect_classification}`,
      detail: `Target completion date ${n.target_date} has passed`,
      module: 'ncrs',
    });
  }

  const calAlerts = db
    .prepare("SELECT equipment_id, equipment_name, next_cal_date, status FROM calibrations WHERE next_cal_date <= ? OR status IN ('Overdue', 'Due Soon')")
    .all(in14Days) as Array<{ equipment_id: string; equipment_name: string; next_cal_date: string; status: string }>;
  for (const c of calAlerts) {
    alerts.push({
      id: `cal-${c.equipment_id}`,
      severity: c.next_cal_date < today || c.status === 'Overdue' ? 'critical' : 'warning',
      category: 'Calibration',
      title: `${c.equipment_id} — ${c.equipment_name}`,
      detail: `Calibration due ${c.next_cal_date}`,
      module: 'qms',
    });
  }

  const overdueLab = db
    .prepare("SELECT test_no, test_name, next_due_date FROM lab_tests WHERE next_due_date IS NOT NULL AND next_due_date < ?")
    .all(today) as Array<{ test_no: string; test_name: string; next_due_date: string }>;
  for (const l of overdueLab) {
    alerts.push({
      id: `lab-${l.test_no}`,
      severity: 'warning',
      category: 'Overdue Lab Test',
      title: `${l.test_no} — ${l.test_name}`,
      detail: `Retest due ${l.next_due_date}`,
      module: 'lab',
    });
  }

  const activeHolds = db
    .prepare("SELECT hold_no, product_code, batch_no, quantity, unit FROM holds WHERE status = 'On Hold'")
    .all() as Array<{ hold_no: string; product_code: string; batch_no: string; quantity: number; unit: string }>;
  for (const h of activeHolds) {
    alerts.push({
      id: `hold-${h.hold_no}`,
      severity: 'critical',
      category: 'QC Hold',
      title: `${h.hold_no} — ${h.product_code} (Batch ${h.batch_no})`,
      detail: `${h.quantity} ${h.unit} quarantined on hold`,
      module: 'qms',
    });
  }

  const pendingCoas = db
    .prepare("SELECT coa_no, customer_name, batch_no FROM coas WHERE status = 'Pending Approval'")
    .all() as Array<{ coa_no: string; customer_name: string; batch_no: string }>;
  for (const coa of pendingCoas) {
    alerts.push({
      id: `coa-${coa.coa_no}`,
      severity: 'info',
      category: 'COA Approval',
      title: `${coa.coa_no} — ${coa.customer_name}`,
      detail: `Batch ${coa.batch_no} awaiting QC Supervisor/Manager approval`,
      module: 'coas',
    });
  }

  res.json({ alerts, count: alerts.length });
});

app.get('/api/search', authMiddleware, (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const like = `%${q}%`;
  const products = db
    .prepare('SELECT id, product_code as code, product_name as title, machine_type as subtitle FROM products WHERE product_code LIKE ? OR product_name LIKE ? LIMIT 5')
    .all(like, like)
    .map((r: any) => ({ ...r, module: 'products', type: 'Product' }));
  const ncrs = db
    .prepare('SELECT id, ncr_no as code, defect_classification as title, status as subtitle FROM ncrs WHERE ncr_no LIKE ? OR problem_description LIKE ? OR batch_no LIKE ? LIMIT 5')
    .all(like, like, like)
    .map((r: any) => ({ ...r, module: 'ncrs', type: 'NCR' }));
  const inspections = db
    .prepare('SELECT id, record_no as code, product_name as title, batch_no as subtitle FROM inspections WHERE record_no LIKE ? OR batch_no LIKE ? OR product_code LIKE ? LIMIT 5')
    .all(like, like, like)
    .map((r: any) => ({ ...r, module: 'inspections', type: 'Inspection' }));
  const coas = db
    .prepare('SELECT id, coa_no as code, customer_name as title, batch_no as subtitle FROM coas WHERE coa_no LIKE ? OR batch_no LIKE ? OR product_code LIKE ? LIMIT 5')
    .all(like, like, like)
    .map((r: any) => ({ ...r, module: 'coas', type: 'COA' }));
  const docs = db
    .prepare('SELECT id, doc_no as code, title, category as subtitle FROM controlled_documents WHERE doc_no LIKE ? OR title LIKE ? LIMIT 5')
    .all(like, like)
    .map((r: any) => ({ ...r, module: 'documents', type: 'Document' }));
  const courses = db
    .prepare('SELECT id, entry_type as code, title, category as subtitle FROM courses WHERE title LIKE ? OR summary LIKE ? OR tags LIKE ? LIMIT 5')
    .all(like, like, like)
    .map((r: any) => ({ ...r, module: 'courses', type: 'Course' }));

  res.json({ results: [...products, ...ncrs, ...inspections, ...coas, ...docs, ...courses] });
});

// ---------- USER & PERMISSION MANAGEMENT ----------
app.get('/api/users', authMiddleware, requirePermission('admin', 'users'), (_req, res) => {
  const users = db
    .prepare('SELECT id, employee_id, full_name, email, role, department, active, signature_path, created_at, updated_at FROM users ORDER BY id ASC')
    .all();
  res.json(users);
});

app.post('/api/users', authMiddleware, requirePermission('admin', 'users'), (req: AuthenticatedRequest, res) => {
  const { employee_id, full_name, email, password, role, department } = req.body as Record<string, string>;
  if (!employee_id?.trim() || !full_name?.trim() || !email?.trim() || !password || password.length < 8 || !role) {
    res.status(400).json({ error: 'Employee ID, full name, email, role, and password (min 8 chars) are required.' });
    return;
  }
  try {
    const result = db
      .prepare(`
        INSERT INTO users (employee_id, full_name, email, password_hash, role, department, active)
        VALUES (?, ?, ?, ?, ?, ?, 1)
      `)
      .run(
        employee_id.trim(),
        full_name.trim(),
        email.trim().toLowerCase(),
        hashPassword(password),
        role,
        department?.trim() || 'Quality Control'
      );
    logAudit(req.authUser, 'CREATE', 'user', result.lastInsertRowid as number, employee_id.trim(), { role });
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create user' });
  }
});

app.put('/api/users/:id', authMiddleware, requirePermission('admin', 'users'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { full_name, role, department, active, password } = req.body as {
    full_name?: string;
    role?: string;
    department?: string;
    active?: number;
    password?: string;
  };
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const newHash = password && password.length >= 8 ? hashPassword(password) : existing.password_hash;
  db.prepare(`
    UPDATE users
    SET full_name = ?, role = ?, department = ?, active = ?, password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    full_name ?? existing.full_name,
    role ?? existing.role,
    department ?? existing.department,
    active !== undefined ? active : existing.active,
    newHash,
    id
  );
  logAudit(req.authUser, 'UPDATE', 'user', id, existing.employee_id, { role, active });
  res.json({ ok: true });
});

app.get('/api/permissions', authMiddleware, (_req, res) => {
  const rows = db.prepare('SELECT role, permissions_json, updated_by, updated_at FROM role_permissions').all() as Array<{
    role: string;
    permissions_json: string;
    updated_by: string;
    updated_at: string;
  }>;
  res.json(
    rows.map((r) => ({
      role: r.role,
      permissions: JSON.parse(r.permissions_json),
      updated_by: r.updated_by,
      updated_at: r.updated_at,
    }))
  );
});

app.put('/api/permissions/:role', authMiddleware, requirePermission('admin', 'permissions'), (req: AuthenticatedRequest, res) => {
  const role = req.params.role as UserRole;
  const { permissions } = req.body as { permissions: PermissionMatrix };
  if (!permissions) {
    res.status(400).json({ error: 'Permissions payload required' });
    return;
  }
  db.prepare(`
    UPDATE role_permissions SET permissions_json = ?, updated_by = ?, updated_at = datetime('now') WHERE role = ?
  `).run(JSON.stringify(permissions), req.authUser?.full_name ?? 'Admin', role);
  logAudit(req.authUser, 'UPDATE_PERMISSIONS', 'role_permissions', role, role);
  res.json({ ok: true });
});

// ---------- PRODUCTS & TDS MODULE ----------
app.get('/api/products', authMiddleware, requirePermission('products', 'view'), (req, res) => {
  const search = String(req.query.q ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  const machine = String(req.query.machine ?? '').trim();

  let sql = `
    SELECT p.*, c.customer_name, c.customer_code
    FROM products p
    LEFT JOIN customers c ON p.customer_id = c.id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (search) {
    sql += ' AND (p.product_code LIKE ? OR p.product_name LIKE ? OR p.machine_type LIKE ? OR c.customer_name LIKE ?)';
    const l = `%${search}%`;
    params.push(l, l, l, l);
  }
  if (status) {
    sql += ' AND p.approval_status = ?';
    params.push(status);
  }
  if (machine) {
    if (machine === 'Single-Lane Bag Making' || machine === '4-Lane Bag Making') {
      sql += " AND p.machine_type IN (?, 'Single-Lane & 4-Lane Bag Making')";
      params.push(machine);
    } else {
      sql += ' AND p.machine_type = ?';
      params.push(machine);
    }
  }
  sql += ' ORDER BY p.is_demo ASC, p.product_code ASC';
  const rows = db.prepare(sql).all(...params) as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      dimensions: JSON.parse(r.dimensions_json || '{}'),
      specs: JSON.parse(r.specs_json || '{}'),
      ccp_single_lane: findSingleLaneCcpByCode(r.product_code),
    }))
  );
});

// ---------- SINGLE-LANE CCP STANDARD SEALING PARAMETERS ----------
app.get('/api/ccp/single-lane', authMiddleware, (req, res) => {
  const code = String(req.query.product_code ?? '').trim();
  if (code) {
    const match = findSingleLaneCcpByCode(code);
    res.json(match ? [match] : []);
    return;
  }
  const rows = db
    .prepare('SELECT * FROM single_lane_ccp ORDER BY CAST(size_label AS REAL) DESC, product_code ASC')
    .all();
  res.json(rows);
});

app.post('/api/ccp/single-lane', authMiddleware, requirePermission('inspections', 'configure'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.product_code?.trim() || !b.size_label?.toString().trim()) {
    res.status(400).json({ error: 'Size and product code are required.' });
    return;
  }
  try {
    const result = db
      .prepare(`
        INSERT INTO single_lane_ccp (
          size_label, product_code, gland_temp, gland_time, cross_temp, cross_time,
          side_a_temp, a_time, side_b_temp, b_time,
          side_strength_n, cross_strength_n, gland_strength_n, notes, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(b.size_label).trim(),
        b.product_code.trim(),
        b.gland_temp || '',
        b.gland_time || '',
        b.cross_temp || '',
        b.cross_time || '',
        b.side_a_temp || '',
        b.a_time || '',
        b.side_b_temp || '',
        b.b_time || '',
        b.side_strength_n !== '' && b.side_strength_n !== null && b.side_strength_n !== undefined ? Number(b.side_strength_n) : null,
        b.cross_strength_n !== '' && b.cross_strength_n !== null && b.cross_strength_n !== undefined ? Number(b.cross_strength_n) : null,
        b.gland_strength_n !== '' && b.gland_strength_n !== null && b.gland_strength_n !== undefined ? Number(b.gland_strength_n) : null,
        b.notes || '',
        req.authUser?.full_name ?? 'Admin'
      );
    logAudit(req.authUser, 'CREATE_CCP', 'single_lane_ccp', result.lastInsertRowid as number, b.product_code.trim());
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save CCP entry' });
  }
});

app.put('/api/ccp/single-lane/:id', authMiddleware, requirePermission('inspections', 'configure'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM single_lane_ccp WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'CCP entry not found' });
    return;
  }
  const b = req.body as any;
  db.prepare(`
    UPDATE single_lane_ccp
    SET size_label = ?, gland_temp = ?, gland_time = ?, cross_temp = ?, cross_time = ?,
        side_a_temp = ?, a_time = ?, side_b_temp = ?, b_time = ?,
        side_strength_n = ?, cross_strength_n = ?, gland_strength_n = ?,
        notes = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.size_label !== undefined ? String(b.size_label) : existing.size_label,
    b.gland_temp ?? existing.gland_temp,
    b.gland_time ?? existing.gland_time,
    b.cross_temp ?? existing.cross_temp,
    b.cross_time ?? existing.cross_time,
    b.side_a_temp ?? existing.side_a_temp,
    b.a_time ?? existing.a_time,
    b.side_b_temp ?? existing.side_b_temp,
    b.b_time ?? existing.b_time,
    b.side_strength_n !== undefined ? (b.side_strength_n === '' || b.side_strength_n === null ? null : Number(b.side_strength_n)) : existing.side_strength_n,
    b.cross_strength_n !== undefined ? (b.cross_strength_n === '' || b.cross_strength_n === null ? null : Number(b.cross_strength_n)) : existing.cross_strength_n,
    b.gland_strength_n !== undefined ? (b.gland_strength_n === '' || b.gland_strength_n === null ? null : Number(b.gland_strength_n)) : existing.gland_strength_n,
    b.notes ?? existing.notes,
    req.authUser?.full_name ?? 'Admin',
    id
  );
  logAudit(req.authUser, 'UPDATE_CCP', 'single_lane_ccp', id, existing.product_code);
  res.json({ ok: true });
});

app.get('/api/products/:id/revisions', authMiddleware, requirePermission('products', 'view'), (req, res) => {
  const rows = db
    .prepare('SELECT * FROM product_revisions WHERE product_id = ? ORDER BY revision_no DESC')
    .all(Number(req.params.id));
  res.json(rows);
});

app.post('/api/products', authMiddleware, requirePermission('products', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.product_code?.trim() || !b.product_name?.trim() || !b.category || !b.machine_type) {
    res.status(400).json({ error: 'Product code, product name, category, and machine type are required.' });
    return;
  }
  try {
    const result = db
      .prepare(`
        INSERT INTO products (
          product_code, product_name, category, machine_type, customer_id,
          dimensions_json, material_structure, specs_json, tds_file_path, tds_file_name,
          revision_no, approval_status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Draft', ?)
      `)
      .run(
        b.product_code.trim(),
        b.product_name.trim(),
        b.category,
        b.machine_type,
        b.customer_id || null,
        JSON.stringify(b.dimensions || {}),
        b.material_structure || '',
        JSON.stringify(b.specs || {}),
        b.tds_file_path || null,
        b.tds_file_name || null,
        req.authUser?.full_name ?? 'User'
      );
    const id = result.lastInsertRowid as number;
    db.prepare(`
      INSERT INTO product_revisions (product_id, revision_no, snapshot_json, tds_file_path, tds_file_name, change_notes, edited_by)
      VALUES (?, 1, ?, ?, ?, 'Initial Draft Created', ?)
    `).run(id, JSON.stringify(b), b.tds_file_path || null, b.tds_file_name || null, req.authUser?.full_name ?? 'User');
    logAudit(req.authUser, 'CREATE', 'product', id, b.product_code.trim());
    res.status(201).json({ id });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create product' });
  }
});

app.put('/api/products/:id', authMiddleware, requirePermission('products', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  const b = req.body as any;
  const nextRev = existing.approval_status === 'Approved' ? existing.revision_no + 1 : existing.revision_no;
  const nextStatus = existing.approval_status === 'Approved' ? 'Draft' : b.approval_status || existing.approval_status;

  db.prepare(`
    UPDATE products
    SET product_name = ?, category = ?, machine_type = ?, customer_id = ?,
        dimensions_json = ?, material_structure = ?, specs_json = ?,
        tds_file_path = COALESCE(?, tds_file_path), tds_file_name = COALESCE(?, tds_file_name),
        revision_no = ?, approval_status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.product_name ?? existing.product_name,
    b.category ?? existing.category,
    b.machine_type ?? existing.machine_type,
    b.customer_id !== undefined ? b.customer_id : existing.customer_id,
    JSON.stringify(b.dimensions ?? JSON.parse(existing.dimensions_json || '{}')),
    b.material_structure ?? existing.material_structure,
    JSON.stringify(b.specs ?? JSON.parse(existing.specs_json || '{}')),
    b.tds_file_path || null,
    b.tds_file_name || null,
    nextRev,
    nextStatus,
    id
  );

  db.prepare(`
    INSERT INTO product_revisions (product_id, revision_no, snapshot_json, tds_file_path, tds_file_name, change_notes, edited_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    nextRev,
    JSON.stringify(b),
    b.tds_file_path || existing.tds_file_path,
    b.tds_file_name || existing.tds_file_name,
    b.change_notes || 'Specification updated',
    req.authUser?.full_name ?? 'User'
  );
  logAudit(req.authUser, 'UPDATE', 'product', id, existing.product_code, { revision: nextRev });
  res.json({ ok: true, revision_no: nextRev });
});

app.post('/api/products/:id/approve', authMiddleware, requirePermission('products', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    UPDATE products SET approval_status = 'Approved', approved_by = ?, approved_at = ?, updated_at = datetime('now') WHERE id = ?
  `).run(req.authUser?.full_name, today, id);
  db.prepare(`
    UPDATE product_revisions SET approved_by = ? WHERE product_id = ? AND revision_no = ?
  `).run(req.authUser?.full_name, id, existing.revision_no);
  logAudit(req.authUser, 'APPROVE_TDS', 'product', id, existing.product_code, { revision: existing.revision_no });
  res.json({ ok: true });
});

// ---------- CUSTOMERS & REQUIREMENTS MODULE ----------
app.get('/api/suppliers', authMiddleware, (_req, res) => {
  res.json(db.prepare('SELECT id, supplier_code, supplier_name, material_type FROM suppliers ORDER BY supplier_name ASC').all());
});

app.get('/api/customers', authMiddleware, requirePermission('customers', 'view'), (_req, res) => {
  const customers = db.prepare('SELECT * FROM customers ORDER BY customer_name ASC').all() as any[];
  const reqs = db.prepare(`
    SELECT cr.*, p.product_code, p.product_name
    FROM customer_requirements cr
    LEFT JOIN products p ON cr.product_id = p.id
    ORDER BY cr.revision_no DESC, cr.id DESC
  `).all() as any[];
  const products = db
    .prepare(
      `SELECT id, product_code, product_name, category, machine_type, customer_id,
              dimensions_json, material_structure, specs_json,
              tds_file_path, tds_file_name, revision_no, approval_status, approved_by, approved_at
       FROM products`
    )
    .all() as any[];

  res.json(
    customers.map((c) => ({
      ...c,
      requirements: reqs.filter((r) => r.customer_id === c.id),
      approved_products: products
        .filter((p) => p.customer_id === c.id)
        .map((p) => ({
          ...p,
          dimensions: JSON.parse(p.dimensions_json || '{}'),
          specs: JSON.parse(p.specs_json || '{}'),
        })),
    }))
  );
});

app.post('/api/customers', authMiddleware, requirePermission('customers', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.customer_code?.trim() || !b.customer_name?.trim()) {
    res.status(400).json({ error: 'Customer code and customer name are required.' });
    return;
  }
  try {
    const result = db
      .prepare(`
        INSERT INTO customers (
          customer_code, customer_name, contact_person, email, phone, address, country,
          food_contact_std, packaging_req, labeling_req, quality_req, testing_req, special_instructions, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        b.customer_code.trim(),
        b.customer_name.trim(),
        b.contact_person || '',
        b.email || '',
        b.phone || '',
        b.address || '',
        b.country || 'Egypt',
        b.food_contact_std || '',
        b.packaging_req || '',
        b.labeling_req || '',
        b.quality_req || '',
        b.testing_req || '',
        b.special_instructions || '',
        req.authUser?.full_name ?? 'User'
      );
    logAudit(req.authUser, 'CREATE', 'customer', result.lastInsertRowid as number, b.customer_code.trim());
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create customer' });
  }
});

app.post('/api/customers/:id/requirements', authMiddleware, requirePermission('customers', 'create'), (req: AuthenticatedRequest, res) => {
  const customerId = Number(req.params.id);
  const b = req.body as any;
  if (!b.req_code?.trim() || !b.title?.trim()) {
    res.status(400).json({ error: 'Requirement code and title are required.' });
    return;
  }
  // Mark prior revisions of same req_code as Obsolete if this is Current Approved
  const status = b.status || 'Current Approved';
  if (status === 'Current Approved') {
    db.prepare("UPDATE customer_requirements SET status = 'Obsolete' WHERE customer_id = ? AND req_code = ? AND status = 'Current Approved'").run(
      customerId,
      b.req_code.trim()
    );
  }
  const prevRev = db
    .prepare('SELECT MAX(revision_no) as m FROM customer_requirements WHERE customer_id = ? AND req_code = ?')
    .get(customerId, b.req_code.trim()) as { m: number | null };
  const rev = (prevRev?.m ?? 0) + 1;

  const result = db
    .prepare(`
      INSERT INTO customer_requirements (
        customer_id, product_id, req_code, title, dimensional_tolerances, spec_summary,
        revision_no, status, file_path, file_name, approved_by, approved_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      customerId,
      b.product_id || null,
      b.req_code.trim(),
      b.title.trim(),
      b.dimensional_tolerances || '',
      b.spec_summary || '',
      rev,
      status,
      b.file_path || null,
      b.file_name || null,
      status === 'Current Approved' ? req.authUser?.full_name : null,
      status === 'Current Approved' ? new Date().toISOString().slice(0, 10) : null,
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_REQUIREMENT', 'customer_requirement', result.lastInsertRowid as number, b.req_code.trim());
  res.status(201).json({ id: result.lastInsertRowid, revision_no: rev });
});

// ---------- INSPECTION RECORDERS & CONFIGURABLE PARAMETERS ----------
app.get('/api/inspection-configs', authMiddleware, requirePermission('inspections', 'view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM inspection_configs ORDER BY id ASC').all() as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      parameters: JSON.parse(r.parameters_json) as InspectionParameterDef[],
    }))
  );
});

app.put('/api/inspection-configs/:recorderType', authMiddleware, requirePermission('inspections', 'configure'), (req: AuthenticatedRequest, res) => {
  const { recorderType } = req.params;
  const { frequency_minutes, sample_size, parameters } = req.body as {
    frequency_minutes: number;
    sample_size: number;
    parameters: InspectionParameterDef[];
  };
  if (!Array.isArray(parameters)) {
    res.status(400).json({ error: 'Parameters array required' });
    return;
  }
  db.prepare(`
    UPDATE inspection_configs
    SET frequency_minutes = ?, sample_size = ?, parameters_json = ?, updated_by = ?, updated_at = datetime('now')
    WHERE recorder_type = ?
  `).run(
    Number(frequency_minutes) || 60,
    Number(sample_size) || 3,
    JSON.stringify(parameters),
    req.authUser?.full_name ?? 'Admin',
    recorderType
  );
  logAudit(req.authUser, 'CONFIGURE_RECORDER', 'inspection_config', recorderType, recorderType);
  res.json({ ok: true });
});

function buildCcpFallbackLimits(ccp: any): Record<string, { min: number; max: number; target: number }> {
  const limits: Record<string, { min: number; max: number; target: number }> = {};
  if (!ccp) return limits;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  if (ccp.side_strength_n !== null && ccp.side_strength_n !== undefined) {
    const t = Number(ccp.side_strength_n);
    limits.side_seal_n = { min: r1(t * 0.9), max: r1(t * 1.1), target: t };
  }
  if (ccp.cross_strength_n !== null && ccp.cross_strength_n !== undefined) {
    const t = Number(ccp.cross_strength_n);
    limits.cross_seal_n = { min: r1(t * 0.9), max: r1(t * 1.1), target: t };
  }
  if (ccp.gland_strength_n !== null && ccp.gland_strength_n !== undefined) {
    const t = Number(ccp.gland_strength_n);
    limits.fitment_seal_n = { min: r1(t * 0.9), max: r1(t * 1.1), target: t };
  }
  return limits;
}

const CRITICAL_CCP_KEYS = new Set([
  'fitment_seal_n',
  'side_seal_n',
  'cross_seal_n',
  'drop_test',
  'ist_c',
  'cof_ff',
  'cof_fm',
  'cof_ut',
  'cof_tr_tr',
  'cof_tr_metal',
]);

interface CriticalCcpFailure {
  key: string;
  label: string;
  measured: string;
  limitText: string;
}

function detectCriticalCcpFailures(
  recorderType: string,
  measurements: Record<string, any>,
  productId?: number | null,
  productCodeOverride?: string | null
): CriticalCcpFailure[] {
  const configRow = db.prepare('SELECT parameters_json FROM inspection_configs WHERE recorder_type = ?').get(recorderType) as
    | { parameters_json: string }
    | undefined;
  const params: InspectionParameterDef[] = configRow ? JSON.parse(configRow.parameters_json) : [];

  let productSpecs: Record<string, any> = {};
  let resolvedCode = productCodeOverride || '';
  if (productId) {
    const prod = db.prepare('SELECT product_code, specs_json FROM products WHERE id = ?').get(productId) as
      | { product_code: string; specs_json: string }
      | undefined;
    if (prod) {
      resolvedCode = resolvedCode || prod.product_code;
      try {
        productSpecs = JSON.parse(prod.specs_json || '{}');
      } catch {
        productSpecs = {};
      }
    }
  }

  const ccpRow =
    recorderType === 'single_lane' || recorderType === 'four_lane' || recorderType === 'map_bag'
      ? findSingleLaneCcpByCode(resolvedCode)
      : null;
  const ccpLimits = buildCcpFallbackLimits(ccpRow);
  const failures: CriticalCcpFailure[] = [];

  for (const p of params) {
    if (!CRITICAL_CCP_KEYS.has(p.key)) continue;

    // Collect values from main measurements and subgroup readings
    const candidateVals: Array<{ val: unknown; suffix: string }> = [];
    if (measurements[p.key] !== undefined && measurements[p.key] !== null && measurements[p.key] !== '') {
      candidateVals.push({ val: measurements[p.key], suffix: '' });
    }
    if (Array.isArray(measurements.subgroups)) {
      for (const sg of measurements.subgroups) {
        if (sg && sg[p.key] !== undefined && sg[p.key] !== null && sg[p.key] !== '') {
          candidateVals.push({ val: sg[p.key], suffix: sg.time ? ` @ ${sg.time}` : ' (Subgroup)' });
        }
      }
    }

    if (p.type === 'select') {
      for (const item of candidateVals) {
        const upper = String(item.val).toUpperCase();
        if (['REJ', 'REJECT', 'FAIL', 'NOT OK', 'NOT COMPLY', 'NOT', 'FOUND'].includes(upper)) {
          failures.push({
            key: p.key,
            label: p.label,
            measured: `${item.val}${item.suffix}`,
            limitText: 'PASS',
          });
          break;
        }
      }
    } else if (p.type === 'number') {
      const prodSpec = productSpecs[p.key];
      const ccpSpec = ccpLimits[p.key];
      const min = prodSpec?.min ?? (recorderType === 'single_lane' ? ccpSpec?.min : undefined) ?? p.min ?? null;
      const max = prodSpec?.max ?? (recorderType === 'single_lane' ? ccpSpec?.max : undefined) ?? p.max ?? null;
      for (const item of candidateVals) {
        const num = Number(item.val);
        if (Number.isNaN(num)) continue;
        const failMin = min !== null && min !== undefined && num < Number(min);
        const failMax = max !== null && max !== undefined && num > Number(max);
        if (failMin || failMax) {
          const limitText =
            min !== null && max !== null
              ? `${min}–${max} ${p.unit}`.trim()
              : min !== null
                ? `≥ ${min} ${p.unit}`.trim()
                : `≤ ${max} ${p.unit}`.trim();
          failures.push({
            key: p.key,
            label: p.label,
            measured: `${num} ${p.unit}${item.suffix}`.trim(),
            limitText,
          });
          break;
        }
      }
    }
  }

  return failures;
}

function autoCreateHoldAndNcrForCcpFailure(opts: {
  recordNo: string;
  recorderType: string;
  inspectionDate: string;
  machineName: string;
  productId: number | null;
  productCode: string;
  productName: string;
  batchNo: string;
  sampleSize: number;
  inspectorName: string;
  criticalFailures: CriticalCcpFailure[];
  authUser?: AuthUser;
}): { autoHold: { hold_no: string } | null; autoNcr: { ncr_no: string } | null } {
  if (opts.criticalFailures.length === 0) {
    return { autoHold: null, autoNcr: null };
  }
  const existingHold = db
    .prepare("SELECT hold_no FROM holds WHERE source_type = 'Auto-CCP' AND source_ref = ?")
    .get(opts.recordNo) as { hold_no: string } | undefined;
  if (existingHold) {
    return { autoHold: existingHold, autoNcr: null };
  }

  const failureSummary = opts.criticalFailures
    .map((f) => `${f.label}: ${f.measured} (Spec ${f.limitText})`)
    .join('; ');
  const holdReason = `Auto-CCP Quarantine triggered by ${opts.recordNo} (${opts.machineName}): ${failureSummary}`;
  const batchRef = opts.batchNo?.trim() || opts.recordNo;
  const prodLabel = opts.productName || opts.productCode || `${opts.recorderType} Lot`;

  const holdNo = nextSequenceNumber('HLD', 'holds', 'hold_no', 3);
  const holdRes = db
    .prepare(`
      INSERT INTO holds (hold_no, product_id, product_code, product_name, batch_no, quantity, unit, reason, source_type, source_ref, status, placed_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Auto-CCP', ?, 'On Hold', ?)
    `)
    .run(
      holdNo,
      opts.productId || null,
      opts.productCode || '',
      prodLabel,
      batchRef,
      Number(opts.sampleSize) || 1,
      'PCS',
      holdReason,
      opts.recordNo,
      opts.authUser?.full_name ?? opts.inspectorName ?? 'QC Auto-CCP'
    );
  logAudit(opts.authUser, 'AUTO_CCP_HOLD', 'hold', holdRes.lastInsertRowid as number, holdNo, {
    record_no: opts.recordNo,
    failures: opts.criticalFailures,
  });

  const ncrNo = nextSequenceNumber('NCR-INT', 'ncrs', 'ncr_no', 3);
  const problemDesc = `Auto-generated Draft NCR from ${opts.recordNo} (${opts.recorderType} on ${opts.machineName}). Critical CCP / test failure(s): ${failureSummary}. Batch ${batchRef} automatically placed on QC Hold (${holdNo}).`;
  const ncrRes = db
    .prepare(`
      INSERT INTO ncrs (
        ncr_no, ncr_type, ncr_date, source, department, reference_spec,
        product_id, product_code, product_name, batch_no, machine_name,
        defect_classification, quantity_affected, unit, problem_description,
        immediate_correction, investigator_name, status, created_by
      ) VALUES (?, 'Internal', ?, 'Auto-CCP Inspection Trigger', 'Quality Control', 'ISO9001-22000 / CCP', ?, ?, ?, ?, ?, 'CCP / Critical Test Failure', ?, 'PCS', ?, ?, ?, 'Open', ?)
    `)
    .run(
      ncrNo,
      opts.inspectionDate,
      opts.productId || null,
      opts.productCode || '',
      prodLabel,
      batchRef,
      opts.machineName,
      Number(opts.sampleSize) || 1,
      problemDesc,
      `Quarantined batch under ${holdNo}. Stop line and verify sealing jaw temperatures/times & film parameters.`,
      opts.inspectorName || opts.authUser?.full_name || '',
      opts.authUser?.full_name ?? 'QC Auto-CCP'
    );
  logAudit(opts.authUser, 'AUTO_CCP_NCR', 'ncr', ncrRes.lastInsertRowid as number, ncrNo, {
    record_no: opts.recordNo,
    hold_no: holdNo,
  });

  return { autoHold: { hold_no: holdNo }, autoNcr: { ncr_no: ncrNo } };
}

function evaluateInspectionResult(
  recorderType: string,
  measurements: Record<string, any>,
  productId?: number | null,
  productCodeOverride?: string | null
): 'PASS' | 'FAIL' {
  const configRow = db.prepare('SELECT parameters_json FROM inspection_configs WHERE recorder_type = ?').get(recorderType) as
    | { parameters_json: string }
    | undefined;
  const params: InspectionParameterDef[] = configRow ? JSON.parse(configRow.parameters_json) : [];

  let productSpecs: Record<string, any> = {};
  let resolvedCode = productCodeOverride || '';
  if (productId) {
    const prod = db.prepare('SELECT product_code, specs_json FROM products WHERE id = ?').get(productId) as
      | { product_code: string; specs_json: string }
      | undefined;
    if (prod) {
      resolvedCode = resolvedCode || prod.product_code;
      try {
        productSpecs = JSON.parse(prod.specs_json || '{}');
      } catch {
        productSpecs = {};
      }
    }
  }

  const ccpRow =
    recorderType === 'single_lane' || recorderType === 'four_lane' || recorderType === 'map_bag'
      ? findSingleLaneCcpByCode(resolvedCode)
      : null;
  const ccpLimits = buildCcpFallbackLimits(ccpRow);

  for (const p of params) {
    const val = measurements[p.key];
    if (val !== undefined && val !== null && val !== '') {
      if (p.type === 'select') {
        const upper = String(val).toUpperCase();
        if (upper === 'REJ' || upper === 'REJECT' || upper === 'FAIL' || upper === 'NOT OK' || upper === 'NOT COMPLY' || upper === 'NOT' || upper === 'FOUND') {
          return 'FAIL';
        }
      } else if (p.type === 'number') {
        const num = Number(val);
        if (!Number.isNaN(num)) {
          const prodSpec = productSpecs[p.key];
          const ccpSpec = ccpLimits[p.key];
          const min = prodSpec?.min ?? (recorderType === 'single_lane' ? ccpSpec?.min : undefined) ?? p.min ?? null;
          const max = prodSpec?.max ?? (recorderType === 'single_lane' ? ccpSpec?.max : undefined) ?? p.max ?? null;
          if (min !== null && min !== undefined && num < Number(min)) return 'FAIL';
          if (max !== null && max !== undefined && num > Number(max)) return 'FAIL';
        }
      }
    }
  }
  if (detectCriticalCcpFailures(recorderType, measurements, productId, productCodeOverride).length > 0) {
    return 'FAIL';
  }
  return 'PASS';
}

app.get('/api/inspections', authMiddleware, requirePermission('inspections', 'view'), (req, res) => {
  const { recorder_type, shift, date, batch, q } = req.query as Record<string, string>;
  let sql = 'SELECT * FROM inspections WHERE 1=1';
  const params: unknown[] = [];
  if (recorder_type) {
    sql += ' AND recorder_type = ?';
    params.push(recorder_type);
  }
  if (shift) {
    sql += ' AND shift = ?';
    params.push(shift);
  }
  if (date) {
    sql += ' AND inspection_date = ?';
    params.push(date);
  }
  if (batch) {
    sql += ' AND batch_no LIKE ?';
    params.push(`%${batch}%`);
  }
  if (q) {
    const l = `%${q}%`;
    sql += ' AND (record_no LIKE ? OR product_code LIKE ? OR product_name LIKE ? OR batch_no LIKE ? OR inspector_name LIKE ? OR machine_name LIKE ?)';
    params.push(l, l, l, l, l, l);
  }
  sql += ' ORDER BY inspection_date DESC, id DESC LIMIT 200';
  const rows = db.prepare(sql).all(...params) as any[];
  const sigMap = getUserSignatureMap();
  res.json(
    rows.map((r) => ({
      ...r,
      measurements: JSON.parse(r.measurements_json || '{}'),
      inspector_signature_path: lookupSignature(sigMap, r.inspector_name),
      approved_signature_path: lookupSignature(sigMap, r.approved_by),
    }))
  );
});

app.post('/api/inspections', authMiddleware, requirePermission('inspections', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.recorder_type || !b.inspection_date || !b.shift || !b.machine_name) {
    res.status(400).json({ error: 'Recorder type, date, shift, and machine/location are required.' });
    return;
  }

  let productCode = b.product_code || '';
  let productName = b.product_name || '';
  let customerId = b.customer_id || null;
  let customerName = b.customer_name || '';
  if (b.product_id) {
    const prod = db
      .prepare('SELECT p.product_code, p.product_name, p.customer_id, c.customer_name FROM products p LEFT JOIN customers c ON p.customer_id = c.id WHERE p.id = ?')
      .get(Number(b.product_id)) as any;
    if (prod) {
      productCode = prod.product_code;
      productName = prod.product_name;
      if (!customerId) customerId = prod.customer_id;
      if (!customerName) customerName = prod.customer_name || '';
    }
  }

  const recordNo = nextSequenceNumber('INS', 'inspections', 'record_no', 4);
  const measurements = b.measurements || {};
  const prodIdNum = b.product_id ? Number(b.product_id) : null;
  const overallResult = evaluateInspectionResult(b.recorder_type, measurements, prodIdNum, productCode);
  const status = b.status === 'Draft' ? 'Draft' : 'Submitted';
  const inspectorName = b.inspector_name || req.authUser?.full_name || 'Inspector';

  const result = db
    .prepare(`
      INSERT INTO inspections (
        record_no, recorder_type, inspection_date, shift, machine_name, product_id, product_code, product_name,
        customer_id, customer_name, work_order, batch_no, po_no, supplier_name, inspector_name, production_officer,
        sample_size, measurements_json, overall_result, status, remarks, corrective_action, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      recordNo,
      b.recorder_type,
      b.inspection_date,
      b.shift,
      b.machine_name,
      prodIdNum,
      productCode,
      productName,
      customerId,
      customerName,
      b.work_order || '',
      b.batch_no || '',
      b.po_no || '',
      b.supplier_name || '',
      inspectorName,
      b.production_officer || '',
      Number(b.sample_size) || 1,
      JSON.stringify(measurements),
      overallResult,
      status,
      b.remarks || '',
      b.corrective_action || '',
      req.authUser?.full_name ?? 'User'
    );

  let autoTrigger: { autoHold: { hold_no: string } | null; autoNcr: { ncr_no: string } | null } = {
    autoHold: null,
    autoNcr: null,
  };
  let criticalFailures: CriticalCcpFailure[] = [];
  if (status !== 'Draft') {
    criticalFailures = detectCriticalCcpFailures(b.recorder_type, measurements, prodIdNum, productCode);
    if (criticalFailures.length > 0) {
      autoTrigger = autoCreateHoldAndNcrForCcpFailure({
        recordNo,
        recorderType: b.recorder_type,
        inspectionDate: b.inspection_date,
        machineName: b.machine_name,
        productId: prodIdNum,
        productCode,
        productName,
        batchNo: b.batch_no || '',
        sampleSize: Number(b.sample_size) || 1,
        inspectorName,
        criticalFailures,
        authUser: req.authUser,
      });
    }
  }

  logAudit(req.authUser, status === 'Draft' ? 'CREATE_DRAFT' : 'SUBMIT_INSPECTION', 'inspection', result.lastInsertRowid as number, recordNo, {
    recorder_type: b.recorder_type,
    overall_result: overallResult,
    autoHold: autoTrigger.autoHold?.hold_no,
    autoNcr: autoTrigger.autoNcr?.ncr_no,
  });
  res.status(201).json({
    id: result.lastInsertRowid,
    record_no: recordNo,
    overall_result: overallResult,
    autoHold: autoTrigger.autoHold,
    autoNcr: autoTrigger.autoNcr,
    ccpFailures: criticalFailures,
  });
});

app.put('/api/inspections/:id', authMiddleware, requirePermission('inspections', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM inspections WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Inspection record not found' });
    return;
  }
  if (existing.status === 'Approved') {
    res.status(409).json({ error: 'Approved inspection records are locked for audit integrity.' });
    return;
  }
  const b = req.body as any;
  const measurements = b.measurements ?? JSON.parse(existing.measurements_json || '{}');
  const nextProductId = b.product_id ? Number(b.product_id) : existing.product_id;
  const nextProductCode = b.product_code ?? existing.product_code;
  const overallResult = evaluateInspectionResult(
    existing.recorder_type,
    measurements,
    nextProductId,
    nextProductCode
  );
  const nextStatus = b.status || existing.status;

  db.prepare(`
    UPDATE inspections
    SET inspection_date = ?, shift = ?, machine_name = ?, work_order = ?, batch_no = ?,
        sample_size = ?, measurements_json = ?, overall_result = ?, status = ?, remarks = ?, corrective_action = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.inspection_date ?? existing.inspection_date,
    b.shift ?? existing.shift,
    b.machine_name ?? existing.machine_name,
    b.work_order ?? existing.work_order,
    b.batch_no ?? existing.batch_no,
    Number(b.sample_size) || existing.sample_size,
    JSON.stringify(measurements),
    overallResult,
    nextStatus,
    b.remarks ?? existing.remarks,
    b.corrective_action ?? existing.corrective_action,
    id
  );

  let autoTrigger: { autoHold: { hold_no: string } | null; autoNcr: { ncr_no: string } | null } = {
    autoHold: null,
    autoNcr: null,
  };
  let criticalFailures: CriticalCcpFailure[] = [];
  if (nextStatus !== 'Draft') {
    criticalFailures = detectCriticalCcpFailures(existing.recorder_type, measurements, nextProductId, nextProductCode);
    if (criticalFailures.length > 0) {
      autoTrigger = autoCreateHoldAndNcrForCcpFailure({
        recordNo: existing.record_no,
        recorderType: existing.recorder_type,
        inspectionDate: b.inspection_date ?? existing.inspection_date,
        machineName: b.machine_name ?? existing.machine_name,
        productId: nextProductId,
        productCode: nextProductCode,
        productName: b.product_name ?? existing.product_name ?? nextProductCode,
        batchNo: b.batch_no ?? existing.batch_no ?? '',
        sampleSize: Number(b.sample_size) || existing.sample_size || 1,
        inspectorName: existing.inspector_name,
        criticalFailures,
        authUser: req.authUser,
      });
    }
  }

  logAudit(req.authUser, 'UPDATE_INSPECTION', 'inspection', id, existing.record_no, { overall_result: overallResult, status: nextStatus });
  res.json({
    ok: true,
    overall_result: overallResult,
    autoHold: autoTrigger.autoHold,
    autoNcr: autoTrigger.autoNcr,
    ccpFailures: criticalFailures,
  });
});

app.post('/api/inspections/:id/approve', authMiddleware, requirePermission('inspections', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM inspections WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Inspection not found' });
    return;
  }
  const decision = req.body?.decision === 'Rejected' ? 'Rejected' : 'Approved';
  db.prepare(`
    UPDATE inspections SET status = ?, approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?
  `).run(decision, req.authUser?.full_name, id);
  logAudit(req.authUser, decision.toUpperCase(), 'inspection', id, existing.record_no);
  res.json({ ok: true });
});

// ---------- NCR MANAGEMENT ----------
app.get('/api/ncrs', authMiddleware, requirePermission('ncrs', 'view'), (req, res) => {
  const { ncr_type, status, q } = req.query as Record<string, string>;
  let sql = 'SELECT * FROM ncrs WHERE 1=1';
  const params: unknown[] = [];
  if (ncr_type) {
    sql += ' AND ncr_type = ?';
    params.push(ncr_type);
  }
  if (status) {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (q) {
    const l = `%${q}%`;
    sql += ' AND (ncr_no LIKE ? OR product_code LIKE ? OR customer_name LIKE ? OR batch_no LIKE ? OR problem_description LIKE ?)';
    params.push(l, l, l, l, l);
  }
  sql += ' ORDER BY ncr_date DESC, id DESC';
  const rows = db.prepare(sql).all(...params) as any[];
  const sigMap = getUserSignatureMap();
  res.json(
    rows.map((r) => ({
      ...r,
      attachments: JSON.parse(r.attachments_json || '[]'),
      investigator_signature_path: lookupSignature(sigMap, r.investigator_name || r.responsible_person || r.created_by),
      verified_signature_path: lookupSignature(sigMap, r.verified_by),
    }))
  );
});

app.post('/api/ncrs', authMiddleware, requirePermission('ncrs', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.ncr_type || !b.ncr_date || !b.source || !b.department || !b.defect_classification || !b.problem_description?.trim()) {
    res.status(400).json({ error: 'NCR type, date, source, department, defect classification, and problem description are required.' });
    return;
  }
  const rawType = String(b.ncr_type).trim();
  const normalizedType =
    rawType === 'Supplier'
      ? 'Supplier'
      : rawType === 'Customer Complaint' || rawType === 'External'
        ? 'Customer Complaint'
        : 'Internal';
  const prefix = normalizedType === 'Supplier' ? 'NCR-SUP' : normalizedType === 'Customer Complaint' ? 'NCR-CUS' : 'NCR-INT';
  const ncrNo = nextSequenceNumber(prefix, 'ncrs', 'ncr_no', 3);

  const result = db
    .prepare(`
      INSERT INTO ncrs (
        ncr_no, ncr_type, ncr_date, source, department, reference_spec,
        product_id, product_code, product_name, customer_id, customer_name, batch_no, machine_name, supplier_name,
        defect_classification, quantity_affected, unit, problem_description, immediate_correction,
        root_cause_analysis, investigator_name, investigation_date, corrective_action, preventive_action,
        responsible_person, target_date, status, attachments_json, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      ncrNo,
      normalizedType,
      b.ncr_date,
      b.source,
      b.department,
      b.reference_spec || 'ISO9001-22000',
      b.product_id || null,
      b.product_code || '',
      b.product_name || '',
      b.customer_id || null,
      b.customer_name || '',
      b.batch_no || '',
      b.machine_name || '',
      b.supplier_name || '',
      b.defect_classification,
      Number(b.quantity_affected) || 0,
      b.unit || 'PCS',
      b.problem_description.trim(),
      b.immediate_correction || '',
      b.root_cause_analysis || '',
      b.investigator_name || '',
      b.investigation_date || '',
      b.corrective_action || '',
      b.preventive_action || '',
      b.responsible_person || '',
      b.target_date || '',
      'Open',
      JSON.stringify(b.attachments || []),
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_NCR', 'ncr', result.lastInsertRowid as number, ncrNo, { type: normalizedType });
  res.status(201).json({ id: result.lastInsertRowid, ncr_no: ncrNo });
});

app.put('/api/ncrs/:id', authMiddleware, requirePermission('ncrs', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM ncrs WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'NCR not found' });
    return;
  }
  const b = req.body as any;
  const nextStatus = b.status ?? existing.status;

  // Enforce: Cannot close NCR without investigation & verification information
  if (nextStatus === 'Closed') {
    if (!req.permissions?.ncrs.close && !req.permissions?.ncrs.verify) {
      res.status(403).json({ error: 'Only authorized QC Supervisor / Manager can close NCRs.' });
      return;
    }
    const rca = (b.root_cause_analysis ?? existing.root_cause_analysis ?? '').trim();
    const ca = (b.corrective_action ?? existing.corrective_action ?? '').trim();
    const ver = (b.verification_results ?? existing.verification_results ?? '').trim();
    if (!rca || !ca || !ver) {
      res.status(400).json({
        error: 'Cannot close NCR without Root Cause Analysis, Corrective Action, and Verification Results.',
      });
      return;
    }
  }

  const closureDate = nextStatus === 'Closed' ? b.closure_date || new Date().toISOString().slice(0, 10) : existing.closure_date;
  const verifiedBy = nextStatus === 'Closed' ? b.verified_by || req.authUser?.full_name : existing.verified_by;

  db.prepare(`
    UPDATE ncrs
    SET supplier_name = ?, customer_name = ?, immediate_correction = ?, root_cause_analysis = ?, investigator_name = ?, investigation_date = ?,
        corrective_action = ?, preventive_action = ?, responsible_person = ?, target_date = ?,
        verification_results = ?, verified_by = ?, closure_date = ?, status = ?,
        attachments_json = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.supplier_name ?? existing.supplier_name,
    b.customer_name ?? existing.customer_name,
    b.immediate_correction ?? existing.immediate_correction,
    b.root_cause_analysis ?? existing.root_cause_analysis,
    b.investigator_name ?? existing.investigator_name,
    b.investigation_date ?? existing.investigation_date,
    b.corrective_action ?? existing.corrective_action,
    b.preventive_action ?? existing.preventive_action,
    b.responsible_person ?? existing.responsible_person,
    b.target_date ?? existing.target_date,
    b.verification_results ?? existing.verification_results,
    verifiedBy,
    closureDate,
    nextStatus,
    JSON.stringify(b.attachments ?? JSON.parse(existing.attachments_json || '[]')),
    id
  );
  logAudit(req.authUser, 'UPDATE_NCR', 'ncr', id, existing.ncr_no, { status: nextStatus });
  res.json({ ok: true });
});

// ---------- CUSTOMER SAMPLE TRACKING ----------
app.get('/api/samples', authMiddleware, requirePermission('samples', 'view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM samples ORDER BY id DESC').all() as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      attachments: JSON.parse(r.attachments_json || '[]'),
      history: JSON.parse(r.history_json || '[]'),
    }))
  );
});

app.post('/api/samples', authMiddleware, requirePermission('samples', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.customer_name?.trim() || !b.product_name?.trim() || !b.quantity?.trim() || !b.prep_date) {
    res.status(400).json({ error: 'Customer, product, quantity, and preparation date are required.' });
    return;
  }
  const sampleNo = nextSequenceNumber('SMP', 'samples', 'sample_no', 3);
  const history = [
    {
      date: b.prep_date,
      status: b.status || 'Being Prepared',
      note: 'Sample record created',
      by: req.authUser?.full_name ?? 'User',
    },
  ];
  const result = db
    .prepare(`
      INSERT INTO samples (
        sample_no, customer_id, customer_name, product_id, product_code, product_name,
        description, specifications, quantity, prep_date, prep_employee, dispatch_date, courier, tracking_no,
        status, attachments_json, history_json, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      sampleNo,
      b.customer_id || null,
      b.customer_name.trim(),
      b.product_id || null,
      b.product_code || '',
      b.product_name.trim(),
      b.description || '',
      b.specifications || '',
      b.quantity.trim(),
      b.prep_date,
      b.prep_employee || req.authUser?.full_name || '',
      b.dispatch_date || null,
      b.courier || '',
      b.tracking_no || '',
      b.status || 'Being Prepared',
      JSON.stringify(b.attachments || []),
      JSON.stringify(history),
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_SAMPLE', 'sample', result.lastInsertRowid as number, sampleNo);
  res.status(201).json({ id: result.lastInsertRowid, sample_no: sampleNo });
});

app.put('/api/samples/:id', authMiddleware, requirePermission('samples', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM samples WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Sample not found' });
    return;
  }
  const b = req.body as any;
  const history = JSON.parse(existing.history_json || '[]') as any[];
  const nextStatus = b.status ?? existing.status;
  if (nextStatus !== existing.status || b.history_note) {
    history.push({
      date: new Date().toISOString().slice(0, 10),
      status: nextStatus,
      note: b.history_note || `Status updated to ${nextStatus}`,
      by: req.authUser?.full_name ?? 'User',
    });
  }

  db.prepare(`
    UPDATE samples
    SET dispatch_date = ?, courier = ?, tracking_no = ?, status = ?,
        customer_feedback = ?, customer_comments = ?, follow_up_actions = ?, final_approval_date = ?,
        attachments_json = ?, history_json = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.dispatch_date ?? existing.dispatch_date,
    b.courier ?? existing.courier,
    b.tracking_no ?? existing.tracking_no,
    nextStatus,
    b.customer_feedback ?? existing.customer_feedback,
    b.customer_comments ?? existing.customer_comments,
    b.follow_up_actions ?? existing.follow_up_actions,
    nextStatus === 'Approved' ? b.final_approval_date || new Date().toISOString().slice(0, 10) : existing.final_approval_date,
    JSON.stringify(b.attachments ?? JSON.parse(existing.attachments_json || '[]')),
    JSON.stringify(history),
    id
  );
  logAudit(req.authUser, 'UPDATE_SAMPLE', 'sample', id, existing.sample_no, { status: nextStatus });
  res.json({ ok: true });
});

// ---------- CERTIFICATE OF ANALYSIS (COA) GENERATOR ----------
function evaluateCoaTests(rows: Array<Record<string, any>>): { evaluated: Array<Record<string, any>>; overall: 'PASS' | 'FAIL' } {
  let overall: 'PASS' | 'FAIL' = 'PASS';
  const evaluated = rows.map((r) => {
    let result: 'PASS' | 'FAIL' = 'PASS';
    if (r.actual !== '' && r.actual !== null && r.actual !== undefined) {
      const str = String(r.actual).trim().toUpperCase();
      if (str === 'FAIL' || str === 'REJECT' || str === 'REJ') {
        result = 'FAIL';
      } else if (str !== 'PASS' && str !== 'NA' && str !== 'N/A' && !Number.isNaN(Number(r.actual))) {
        const val = Number(r.actual);
        if (r.min !== null && r.min !== undefined && r.min !== '' && val < Number(r.min)) result = 'FAIL';
        if (r.max !== null && r.max !== undefined && r.max !== '' && val > Number(r.max)) result = 'FAIL';
      }
    }
    if (result === 'FAIL') overall = 'FAIL';
    return { ...r, result };
  });
  return { evaluated, overall };
}

app.get('/api/coas', authMiddleware, requirePermission('coas', 'view'), (req, res) => {
  const q = String(req.query.q ?? '').trim();
  let sql = 'SELECT * FROM coas WHERE 1=1';
  const params: unknown[] = [];
  if (q) {
    const l = `%${q}%`;
    sql += ' AND (coa_no LIKE ? OR customer_name LIKE ? OR product_code LIKE ? OR batch_no LIKE ?)';
    params.push(l, l, l, l);
  }
  sql += ' ORDER BY id DESC';
  const rows = db.prepare(sql).all(...params) as any[];
  const sigMap = getUserSignatureMap();
  res.json(
    rows.map((r) => ({
      ...r,
      test_results: JSON.parse(r.test_results_json || '[]'),
      ccp_spec: r.coa_template !== 'film_f12_27' ? findSingleLaneCcpByCode(r.product_code) : null,
      prepared_signature_path: lookupSignature(sigMap, r.prepared_by),
      approved_signature_path: lookupSignature(sigMap, r.approved_by),
    }))
  );
});

app.post('/api/coas', authMiddleware, requirePermission('coas', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.customer_name?.trim() || !b.product_code?.trim() || !b.batch_no?.trim() || !b.mfg_date) {
    res.status(400).json({ error: 'Customer, product, batch number, and manufacturing date are required.' });
    return;
  }
  const coaNo = nextSequenceNumber('COA', 'coas', 'coa_no', 4);
  const { evaluated, overall } = evaluateCoaTests(Array.isArray(b.test_results) ? b.test_results : []);
  const status = b.submit_for_approval ? 'Pending Approval' : 'Draft';

  const result = db
    .prepare(`
      INSERT INTO coas (
        coa_no, revision_no, coa_template, customer_id, customer_name, product_id, product_code, product_name,
        work_order, batch_no, mfg_date, dispatch_date, inspection_id, test_results_json, folding_method,
        overall_result, status, locked, prepared_by, created_by
      ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `)
    .run(
      coaNo,
      b.coa_template || 'bag_2layer_sep',
      b.customer_id || null,
      b.customer_name.trim(),
      b.product_id || null,
      b.product_code.trim(),
      b.product_name || b.product_code.trim(),
      b.work_order || '',
      b.batch_no.trim(),
      b.mfg_date,
      b.dispatch_date || '',
      b.inspection_id || null,
      JSON.stringify(evaluated),
      b.folding_method || 'Separated',
      overall,
      status,
      req.authUser?.full_name ?? 'User',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_COA', 'coa', result.lastInsertRowid as number, `${coaNo}-R1`, { status, overall });
  res.status(201).json({ id: result.lastInsertRowid, coa_no: coaNo, revision_no: 1, overall_result: overall });
});

app.put('/api/coas/:id', authMiddleware, requirePermission('coas', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM coas WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'COA not found' });
    return;
  }
  if (existing.locked || existing.status === 'Approved') {
    res.status(409).json({
      error: 'Issued/Approved COAs are permanently locked. Use "Create Controlled Revision" to issue a corrected version.',
    });
    return;
  }
  const b = req.body as any;
  const { evaluated, overall } = evaluateCoaTests(Array.isArray(b.test_results) ? b.test_results : JSON.parse(existing.test_results_json || '[]'));
  const nextStatus = b.submit_for_approval ? 'Pending Approval' : b.status ?? existing.status;

  db.prepare(`
    UPDATE coas
    SET work_order = ?, batch_no = ?, mfg_date = ?, dispatch_date = ?, inspection_id = ?,
        test_results_json = ?, folding_method = ?, overall_result = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.work_order ?? existing.work_order,
    b.batch_no ?? existing.batch_no,
    b.mfg_date ?? existing.mfg_date,
    b.dispatch_date ?? existing.dispatch_date,
    b.inspection_id !== undefined ? b.inspection_id : existing.inspection_id,
    JSON.stringify(evaluated),
    b.folding_method ?? existing.folding_method,
    overall,
    nextStatus,
    id
  );
  logAudit(req.authUser, 'UPDATE_COA', 'coa', id, `${existing.coa_no}-R${existing.revision_no}`, { status: nextStatus });
  res.json({ ok: true, overall_result: overall });
});

app.post('/api/coas/:id/approve', authMiddleware, requirePermission('coas', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM coas WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'COA not found' });
    return;
  }
  const decision = req.body?.decision === 'Rejected' ? 'Rejected' : 'Approved';
  const locked = decision === 'Approved' ? 1 : 0;
  db.prepare(`
    UPDATE coas
    SET status = ?, locked = ?, approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ?
  `).run(decision, locked, req.authUser?.full_name, id);
  logAudit(req.authUser, decision === 'Approved' ? 'ISSUE_APPROVE_COA' : 'REJECT_COA', 'coa', id, `${existing.coa_no}-R${existing.revision_no}`);
  res.json({ ok: true, locked });
});

app.post('/api/coas/:id/revise', authMiddleware, requirePermission('coas', 'create'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM coas WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'COA not found' });
    return;
  }
  const reason = String(req.body?.revision_reason ?? '').trim();
  if (!reason) {
    res.status(400).json({ error: 'A controlled revision reason is mandatory.' });
    return;
  }
  const maxRevRow = db.prepare('SELECT MAX(revision_no) as m FROM coas WHERE coa_no = ?').get(existing.coa_no) as { m: number };
  const nextRev = (maxRevRow?.m ?? existing.revision_no) + 1;

  const txn = db.transaction(() => {
    db.prepare("UPDATE coas SET status = 'Superseded', updated_at = datetime('now') WHERE id = ?").run(id);
    const ins = db
      .prepare(`
        INSERT INTO coas (
          coa_no, revision_no, parent_coa_id, coa_template, customer_id, customer_name, product_id, product_code, product_name,
          work_order, batch_no, mfg_date, dispatch_date, inspection_id, test_results_json, folding_method,
          overall_result, status, locked, prepared_by, revision_reason, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 0, ?, ?, ?)
      `)
      .run(
        existing.coa_no,
        nextRev,
        id,
        existing.coa_template,
        existing.customer_id,
        existing.customer_name,
        existing.product_id,
        existing.product_code,
        existing.product_name,
        existing.work_order,
        existing.batch_no,
        existing.mfg_date,
        existing.dispatch_date,
        existing.inspection_id,
        existing.test_results_json,
        existing.folding_method,
        existing.overall_result,
        req.authUser?.full_name ?? 'User',
        reason,
        req.authUser?.full_name ?? 'User'
      );
    return ins.lastInsertRowid as number;
  });
  const newId = txn();
  logAudit(req.authUser, 'REVISE_COA', 'coa', newId, `${existing.coa_no}-R${nextRev}`, { reason, previous_id: id });
  res.status(201).json({ id: newId, coa_no: existing.coa_no, revision_no: nextRev });
});

// ---------- LABORATORY TESTING ----------
app.get('/api/lab-tests', authMiddleware, requirePermission('lab', 'view'), (_req, res) => {
  res.json(db.prepare('SELECT * FROM lab_tests ORDER BY test_date DESC, id DESC').all());
});

app.post('/api/lab-tests', authMiddleware, requirePermission('lab', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.test_name?.trim() || !b.test_category || !b.test_date || !b.results_summary?.trim()) {
    res.status(400).json({ error: 'Test name, category, test date, and results summary are required.' });
    return;
  }
  const testNo = nextSequenceNumber('LAB', 'lab_tests', 'test_no', 4);
  let computedResult = b.result || 'PASS';
  if (b.measured_value !== undefined && b.measured_value !== '' && !Number.isNaN(Number(b.measured_value))) {
    const val = Number(b.measured_value);
    if (b.limit_min !== undefined && b.limit_min !== '' && val < Number(b.limit_min)) computedResult = 'FAIL';
    if (b.limit_max !== undefined && b.limit_max !== '' && val > Number(b.limit_max)) computedResult = 'FAIL';
  }
  const resInsert = db
    .prepare(`
      INSERT INTO lab_tests (
        test_no, test_name, test_category, product_id, product_code, product_name, batch_no, sample_ref,
        test_date, test_method, results_summary, measured_value, unit, limit_min, limit_max, result,
        tested_by, next_due_date, report_file_path, report_file_name, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      testNo,
      b.test_name.trim(),
      b.test_category,
      b.product_id || null,
      b.product_code || '',
      b.product_name || '',
      b.batch_no || '',
      b.sample_ref || '',
      b.test_date,
      b.test_method || '',
      b.results_summary.trim(),
      b.measured_value !== '' && b.measured_value !== undefined ? Number(b.measured_value) : null,
      b.unit || '',
      b.limit_min !== '' && b.limit_min !== undefined ? Number(b.limit_min) : null,
      b.limit_max !== '' && b.limit_max !== undefined ? Number(b.limit_max) : null,
      computedResult,
      b.tested_by || req.authUser?.full_name || 'Lab Analyst',
      b.next_due_date || null,
      b.report_file_path || null,
      b.report_file_name || null,
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_LAB_TEST', 'lab_test', resInsert.lastInsertRowid as number, testNo, { result: computedResult });
  res.status(201).json({ id: resInsert.lastInsertRowid, test_no: testNo, result: computedResult });
});

app.post('/api/lab-tests/:id/review', authMiddleware, requirePermission('lab', 'review'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  db.prepare("UPDATE lab_tests SET reviewed_by = ?, updated_at = datetime('now') WHERE id = ?").run(req.authUser?.full_name, id);
  logAudit(req.authUser, 'REVIEW_LAB_TEST', 'lab_test', id, String(id));
  res.json({ ok: true });
});

// ---------- CONTROLLED DOCUMENT LIBRARY ----------
app.get('/api/documents', authMiddleware, requirePermission('documents', 'view'), (req, res) => {
  const { category, status, q } = req.query as Record<string, string>;
  let sql = 'SELECT * FROM controlled_documents WHERE 1=1';
  const params: unknown[] = [];
  if (category) {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (status) {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (q) {
    const l = `%${q}%`;
    sql += ' AND (doc_no LIKE ? OR title LIKE ? OR category LIKE ?)';
    params.push(l, l, l);
  }
  sql += ' ORDER BY status ASC, doc_no ASC, revision_no DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/documents', authMiddleware, requirePermission('documents', 'upload'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.doc_no?.trim() || !b.title?.trim() || !b.category || !b.issue_date) {
    res.status(400).json({ error: 'Document number, title, category, and issue date are required.' });
    return;
  }
  const result = db
    .prepare(`
      INSERT INTO controlled_documents (
        doc_no, title, category, revision_no, issue_date, prepared_by, reviewed_by, status, file_path, file_name, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?, ?, ?)
    `)
    .run(
      b.doc_no.trim(),
      b.title.trim(),
      b.category,
      Number(b.revision_no) || 1,
      b.issue_date,
      b.prepared_by || req.authUser?.full_name || 'User',
      b.reviewed_by || '',
      b.file_path || null,
      b.file_name || null,
      b.notes || '',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'UPLOAD_DOCUMENT', 'controlled_document', result.lastInsertRowid as number, b.doc_no.trim());
  res.status(201).json({ id: result.lastInsertRowid });
});

app.post('/api/documents/:id/status', authMiddleware, requirePermission('documents', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM controlled_documents WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  const status = req.body?.status === 'Obsolete' ? 'Obsolete' : 'Approved';
  if (status === 'Approved') {
    // Automatically mark earlier approved revisions of the same doc_no as Obsolete
    db.prepare("UPDATE controlled_documents SET status = 'Obsolete' WHERE doc_no = ? AND id != ? AND status = 'Approved'").run(
      existing.doc_no,
      id
    );
  }
  db.prepare(`
    UPDATE controlled_documents SET status = ?, approved_by = ?, updated_at = datetime('now') WHERE id = ?
  `).run(status, status === 'Approved' ? req.authUser?.full_name : existing.approved_by, id);
  logAudit(req.authUser, `DOC_${status.toUpperCase()}`, 'controlled_document', id, existing.doc_no);
  res.json({ ok: true });
});

app.get('/api/documents/:id/download', authMiddleware, requirePermission('documents', 'view'), async (req, res) => {
  const id = Number(req.params.id);
  const docRow = db.prepare('SELECT * FROM controlled_documents WHERE id = ?').get(id) as any;
  if (!docRow || !docRow.file_path) {
    res.status(404).json({ error: 'Controlled document file not found' });
    return;
  }
  const filename = path.basename(docRow.file_path);
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Stored document file missing on server' });
    return;
  }

  const ext = path.extname(docRow.file_name || filename).toLowerCase();
  const revLabel = `R${String(docRow.revision_no).padStart(2, '0')}`;
  const outName = `${docRow.doc_no}_${revLabel}_${path.basename(docRow.file_name || filename)}`;

  if (ext !== '.pdf') {
    res.download(resolved, outName);
    return;
  }

  try {
    const rawBytes = fs.readFileSync(resolved);
    const pdfDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const statusStr = String(docRow.status || 'Draft');
    const watermarkText =
      statusStr === 'Approved'
        ? 'CONTROLLED COPY'
        : statusStr === 'Obsolete'
          ? 'OBSOLETE - DO NOT USE'
          : 'DRAFT - UNCONTROLLED';
    const wmColor =
      statusStr === 'Approved'
        ? rgb(0.086, 0.36, 0.388)
        : statusStr === 'Obsolete'
          ? rgb(0.75, 0.12, 0.12)
          : rgb(0.72, 0.45, 0.05);

    const today = new Date().toISOString().slice(0, 10);
    const footerText = `GoodSeal QC Controlled Copy | ${docRow.doc_no} | Rev ${revLabel} | Status: ${statusStr} | Approved by: ${docRow.approved_by || 'Pending'} | Downloaded: ${today}`;
    const pages = pdfDoc.getPages();

    pages.forEach((page, idx) => {
      const { width, height } = page.getSize();
      const wmSize = Math.max(26, Math.min(46, width / 11));
      page.drawText(watermarkText, {
        x: width * 0.18,
        y: height * 0.42,
        size: wmSize,
        font: fontBold,
        color: wmColor,
        opacity: 0.16,
        rotate: degrees(35),
      });
      page.drawText(`${docRow.doc_no} · ${revLabel}`, {
        x: width - 160,
        y: height - 18,
        size: 8,
        font: fontBold,
        color: wmColor,
        opacity: 0.85,
      });
      page.drawText(`${footerText} | Page ${idx + 1}/${pages.length}`, {
        x: 24,
        y: 12,
        size: 7.2,
        font: fontReg,
        color: rgb(0.28, 0.33, 0.41),
        opacity: 0.9,
      });
    });

    const stampedBytes = await pdfDoc.save();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outName.replace(/"/g, '')}"`);
    res.send(Buffer.from(stampedBytes));
  } catch (err) {
    console.error('PDF watermark fallback to raw download:', err);
    res.download(resolved, outName);
  }
});

function computeSupplierScorecards() {
  const suppliers = db.prepare('SELECT * FROM suppliers ORDER BY supplier_name ASC').all() as any[];
  const incoming = db
    .prepare("SELECT supplier_name, overall_result FROM inspections WHERE recorder_type IN ('raw_material', 'auxiliary') AND status != 'Draft'")
    .all() as Array<{ supplier_name: string; overall_result: string }>;
  const supplierNcrs = db
    .prepare("SELECT supplier_name, status FROM ncrs WHERE ncr_type = 'Supplier'")
    .all() as Array<{ supplier_name: string; status: string }>;

  return suppliers.map((s) => {
    const target = String(s.supplier_name || '').trim().toLowerCase();
    const matchedLots = incoming.filter((i) => {
      const sup = String(i.supplier_name || '').trim().toLowerCase();
      return sup && (sup === target || sup.includes(target) || target.includes(sup));
    });
    const matchedNcrs = supplierNcrs.filter((n) => {
      const sup = String(n.supplier_name || '').trim().toLowerCase();
      return sup && (sup === target || sup.includes(target) || target.includes(sup));
    });

    const incomingTotal = matchedLots.length;
    const incomingPassed = matchedLots.filter((i) => i.overall_result === 'PASS').length;
    const incomingFailed = incomingTotal - incomingPassed;
    const incomingPassRate = incomingTotal > 0 ? Math.round((incomingPassed / incomingTotal) * 1000) / 10 : null;
    const ncrCount = matchedNcrs.length;
    const openNcrCount = matchedNcrs.filter((n) => n.status !== 'Closed').length;

    const auditScore = Number(s.audit_score ?? 90);
    const baseIncoming = incomingPassRate !== null ? incomingPassRate : 100;
    const rawQualityScore = 0.7 * baseIncoming + 0.3 * auditScore - ncrCount * 6;
    const qualityScore = Math.max(0, Math.min(100, Math.round(rawQualityScore * 10) / 10));

    return {
      ...s,
      incoming_total: incomingTotal,
      incoming_passed: incomingPassed,
      incoming_failed: incomingFailed,
      incoming_pass_rate: incomingPassRate,
      supplier_ncrs: ncrCount,
      open_supplier_ncrs: openNcrCount,
      quality_score: qualityScore,
    };
  });
}

// ---------- ADDITIONAL QMS MODULES (HOLDS, SUPPLIERS, CALIBRATIONS, HANDOVERS, TRAINING, AUDITS) ----------
app.get('/api/qms/overview', authMiddleware, requirePermission('qms', 'view'), (_req, res) => {
  res.json({
    holds: db.prepare('SELECT * FROM holds ORDER BY id DESC').all(),
    suppliers: computeSupplierScorecards(),
    calibrations: db.prepare('SELECT * FROM calibrations ORDER BY next_cal_date ASC').all(),
    handovers: db.prepare('SELECT * FROM shift_handovers ORDER BY handover_date DESC, id DESC LIMIT 30').all(),
    training: db.prepare('SELECT * FROM training_records ORDER BY training_date DESC').all(),
    audits: db
      .prepare('SELECT * FROM audit_checklists ORDER BY scheduled_date ASC')
      .all()
      .map((a: any) => ({ ...a, clauses: JSON.parse(a.clauses_json || '[]') })),
  });
});

app.post('/api/qms/holds', authMiddleware, requirePermission('qms', 'manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.product_name?.trim() || !b.batch_no?.trim() || !b.reason?.trim()) {
    res.status(400).json({ error: 'Product, batch number, and hold reason are required.' });
    return;
  }
  const holdNo = nextSequenceNumber('HLD', 'holds', 'hold_no', 3);
  const result = db
    .prepare(`
      INSERT INTO holds (hold_no, product_id, product_code, product_name, batch_no, quantity, unit, reason, source_type, source_ref, status, placed_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'On Hold', ?)
    `)
    .run(
      holdNo,
      b.product_id || null,
      b.product_code || '',
      b.product_name.trim(),
      b.batch_no.trim(),
      Number(b.quantity) || 0,
      b.unit || 'PCS',
      b.reason.trim(),
      b.source_type || 'Manual',
      b.source_ref || '',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'PLACE_HOLD', 'hold', result.lastInsertRowid as number, holdNo, { batch: b.batch_no });
  res.status(201).json({ id: result.lastInsertRowid, hold_no: holdNo });
});

app.post('/api/qms/holds/:id/release', authMiddleware, requirePermission('qms', 'releaseHold'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status, disposition_notes } = req.body as { status: string; disposition_notes?: string };
  if (!['Released', 'Scrapped', 'Reworked'].includes(status)) {
    res.status(400).json({ error: 'Invalid hold disposition status' });
    return;
  }
  db.prepare(`
    UPDATE holds SET status = ?, disposition_notes = ?, released_by = ?, released_at = datetime('now') WHERE id = ?
  `).run(status, disposition_notes || '', req.authUser?.full_name, id);
  logAudit(req.authUser, 'HOLD_DISPOSITION', 'hold', id, String(id), { status });
  res.json({ ok: true });
});

app.post('/api/qms/suppliers', authMiddleware, requirePermission('qms', 'manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.supplier_code?.trim() || !b.supplier_name?.trim() || !b.material_type?.trim()) {
    res.status(400).json({ error: 'Supplier code, name, and material type are required.' });
    return;
  }
  const result = db
    .prepare(`
      INSERT INTO suppliers (supplier_code, supplier_name, material_type, contact_info, qualification_status, audit_score, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      b.supplier_code.trim(),
      b.supplier_name.trim(),
      b.material_type.trim(),
      b.contact_info || '',
      b.qualification_status || 'Approved',
      Number(b.audit_score) || 90,
      b.notes || ''
    );
  logAudit(req.authUser, 'CREATE_SUPPLIER', 'supplier', result.lastInsertRowid as number, b.supplier_code.trim());
  res.status(201).json({ id: result.lastInsertRowid });
});

app.post('/api/qms/calibrations', authMiddleware, requirePermission('qms', 'manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.equipment_id?.trim() || !b.equipment_name?.trim() || !b.last_cal_date || !b.next_cal_date) {
    res.status(400).json({ error: 'Equipment ID, name, last calibration date, and next calibration date are required.' });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const status = b.next_cal_date < today ? 'Overdue' : b.next_cal_date <= in30 ? 'Due Soon' : 'Valid';

  const result = db
    .prepare(`
      INSERT INTO calibrations (
        equipment_id, equipment_name, serial_no, location, calibration_freq_days, last_cal_date, next_cal_date,
        certificate_no, cert_file_path, cert_file_name, status, calibrated_by, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      b.equipment_id.trim(),
      b.equipment_name.trim(),
      b.serial_no || '',
      b.location || 'QC Lab',
      Number(b.calibration_freq_days) || 365,
      b.last_cal_date,
      b.next_cal_date,
      b.certificate_no || '',
      b.cert_file_path || null,
      b.cert_file_name || null,
      status,
      b.calibrated_by || '',
      b.notes || ''
    );
  logAudit(req.authUser, 'CREATE_CALIBRATION', 'calibration', result.lastInsertRowid as number, b.equipment_id.trim());
  res.status(201).json({ id: result.lastInsertRowid });
});

app.post('/api/qms/handovers', authMiddleware, requirePermission('qms', 'view'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.handover_date || !b.shift || !b.outgoing_officer?.trim() || !b.incoming_officer?.trim() || !b.machine_status_summary?.trim()) {
    res.status(400).json({ error: 'Date, shift, outgoing/incoming officers, and machine summary are required.' });
    return;
  }
  const result = db
    .prepare(`
      INSERT INTO shift_handovers (handover_date, shift, outgoing_officer, incoming_officer, machine_status_summary, open_issues, pending_tests, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      b.handover_date,
      b.shift,
      b.outgoing_officer.trim(),
      b.incoming_officer.trim(),
      b.machine_status_summary.trim(),
      b.open_issues || '',
      b.pending_tests || '',
      b.notes || '',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_HANDOVER', 'shift_handover', result.lastInsertRowid as number, `${b.handover_date}-${b.shift}`);
  res.status(201).json({ id: result.lastInsertRowid });
});

app.post('/api/qms/training', authMiddleware, requirePermission('qms', 'manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.employee_name?.trim() || !b.topic?.trim() || !b.training_date || !b.trainer?.trim()) {
    res.status(400).json({ error: 'Employee name, topic, date, and trainer are required.' });
    return;
  }
  const result = db
    .prepare(`
      INSERT INTO training_records (employee_name, employee_role, topic, standard_ref, training_date, trainer, assessment_score, expiry_date, status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      b.employee_name.trim(),
      b.employee_role || 'QC Inspector',
      b.topic.trim(),
      b.standard_ref || '',
      b.training_date,
      b.trainer.trim(),
      b.assessment_score ? Number(b.assessment_score) : null,
      b.expiry_date || null,
      b.status || 'Completed',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_TRAINING', 'training', result.lastInsertRowid as number, b.employee_name.trim());
  res.status(201).json({ id: result.lastInsertRowid });
});

app.post('/api/qms/audits', authMiddleware, requirePermission('qms', 'manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.audit_name?.trim() || !b.standard || !b.scheduled_date || !b.auditor?.trim()) {
    res.status(400).json({ error: 'Audit name, standard, scheduled date, and auditor are required.' });
    return;
  }
  const clauses = Array.isArray(b.clauses) ? b.clauses : [];
  const ready = clauses.filter((c: any) => c.status === 'Ready').length;
  const readiness = clauses.length > 0 ? Math.round((ready / clauses.length) * 100) : 0;

  const result = db
    .prepare(`
      INSERT INTO audit_checklists (audit_name, standard, scheduled_date, auditor, clauses_json, readiness_pct, status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      b.audit_name.trim(),
      b.standard,
      b.scheduled_date,
      b.auditor.trim(),
      JSON.stringify(clauses),
      readiness,
      b.status || 'Planned',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_AUDIT', 'audit_checklist', result.lastInsertRowid as number, b.audit_name.trim());
  res.status(201).json({ id: result.lastInsertRowid });
});

// ---------- BATCH TRACEABILITY ----------
app.get('/api/traceability-batches', authMiddleware, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT batch_no, MAX(work_order) as work_order, MAX(product_code) as product_code, MAX(dt) as latest_date
      FROM (
        SELECT batch_no, work_order, product_code, inspection_date as dt FROM inspections WHERE batch_no IS NOT NULL AND TRIM(batch_no) != ''
        UNION ALL
        SELECT batch_no, work_order, product_code, mfg_date as dt FROM coas WHERE batch_no IS NOT NULL AND TRIM(batch_no) != ''
        UNION ALL
        SELECT batch_no, '' as work_order, product_code, test_date as dt FROM lab_tests WHERE batch_no IS NOT NULL AND TRIM(batch_no) != ''
        UNION ALL
        SELECT batch_no, '' as work_order, product_code, ncr_date as dt FROM ncrs WHERE batch_no IS NOT NULL AND TRIM(batch_no) != ''
        UNION ALL
        SELECT batch_no, '' as work_order, product_code, date(placed_at) as dt FROM holds WHERE batch_no IS NOT NULL AND TRIM(batch_no) != ''
      )
      GROUP BY batch_no
      ORDER BY latest_date DESC, batch_no DESC
      LIMIT 150
    `)
    .all();
  res.json(rows);
});

app.get('/api/traceability/:batch', authMiddleware, (req, res) => {
  const batch = String(req.params.batch ?? '').trim();
  const like = `%${batch}%`;
  const sigMap = getUserSignatureMap();
  const parseInsp = (r: any) => ({
    ...r,
    measurements: JSON.parse(r.measurements_json || '{}'),
    inspector_signature_path: lookupSignature(sigMap, r.inspector_name),
    approved_signature_path: lookupSignature(sigMap, r.approved_by),
  });

  const inspections = (
    db
      .prepare('SELECT * FROM inspections WHERE batch_no LIKE ? OR work_order LIKE ? ORDER BY inspection_date ASC, id ASC')
      .all(like, like) as any[]
  ).map(parseInsp);

  const coas = (
    db
      .prepare('SELECT * FROM coas WHERE batch_no LIKE ? OR work_order LIKE ? ORDER BY id ASC')
      .all(like, like) as any[]
  ).map((r: any) => {
    const ccp = findSingleLaneCcpByCode(r.product_code);
    return {
      ...r,
      test_results: JSON.parse(r.test_results_json || '[]'),
      ccp_spec: ccp,
      prepared_signature_path: lookupSignature(sigMap, r.prepared_by),
      approved_signature_path: lookupSignature(sigMap, r.approved_by),
    };
  });

  const ncrs = (db.prepare('SELECT * FROM ncrs WHERE batch_no LIKE ? ORDER BY id ASC').all(like) as any[]).map((n: any) => ({
    ...n,
    attachments: JSON.parse(n.attachments_json || '[]'),
    investigator_signature_path: lookupSignature(sigMap, n.investigator_name || n.responsible_person || n.created_by),
    verified_signature_path: lookupSignature(sigMap, n.verified_by),
  }));
  const holds = db.prepare('SELECT * FROM holds WHERE batch_no LIKE ? ORDER BY id ASC').all(like) as any[];
  const labTests = db.prepare('SELECT * FROM lab_tests WHERE batch_no LIKE ? OR sample_ref LIKE ? ORDER BY test_date ASC, id ASC').all(like, like) as any[];

  // Discover related work orders, product IDs, and product codes across all matched artifacts
  const workOrders = Array.from(
    new Set([...inspections.map((i: any) => i.work_order), ...coas.map((c: any) => c.work_order)].filter(Boolean))
  );
  const productCodes = Array.from(
    new Set(
      [
        ...inspections.map((i: any) => i.product_code),
        ...coas.map((c: any) => c.product_code),
        ...labTests.map((l: any) => l.product_code),
        ...ncrs.map((n: any) => n.product_code),
        ...holds.map((h: any) => h.product_code),
      ].filter(Boolean)
    )
  );

  let samples: any[] = [];
  if (productCodes.length > 0) {
    const placeholders = productCodes.map(() => '?').join(',');
    samples = (
      db
        .prepare(`SELECT * FROM samples WHERE sample_no LIKE ? OR product_code IN (${placeholders}) ORDER BY id ASC`)
        .all(like, ...productCodes) as any[]
    ).map((s: any) => ({ ...s, attachments: JSON.parse(s.attachments_json || '[]') }));
  } else {
    samples = (db.prepare('SELECT * FROM samples WHERE sample_no LIKE ? ORDER BY id ASC').all(like) as any[]).map((s: any) => ({
      ...s,
      attachments: JSON.parse(s.attachments_json || '[]'),
    }));
  }

  // Pull all inspections linked by discovered Work Orders (incoming raw material, slitter, production, dispatch)
  const inspById = new Map<number, any>();
  for (const r of inspections) inspById.set(r.id, r);
  if (workOrders.length > 0) {
    const placeholders = workOrders.map(() => '?').join(',');
    const woInspections = (
      db
        .prepare(`SELECT * FROM inspections WHERE work_order IN (${placeholders}) ORDER BY inspection_date ASC, id ASC`)
        .all(...workOrders) as any[]
    ).map(parseInsp);
    for (const r of woInspections) {
      if (!inspById.has(r.id)) inspById.set(r.id, r);
    }
  }
  const allInspections = Array.from(inspById.values());

  const relatedRawMaterials = allInspections.filter((r: any) =>
    ['raw_material', 'auxiliary', 'slitter'].includes(r.recorder_type)
  );
  const filmProduction = allInspections.filter((r: any) => ['blown_film', 'slitter'].includes(r.recorder_type));
  const bagProduction = allInspections.filter((r: any) =>
    ['single_lane', 'four_lane', 'map_bag', 'pouch_bag'].includes(r.recorder_type)
  );
  const dispatchInspections = allInspections.filter((r: any) => r.recorder_type === 'dispatch');
  const productionInspections = allInspections.filter(
    (r: any) => !['raw_material', 'auxiliary', 'slitter'].includes(r.recorder_type)
  );

  // Linked Products & TDS documents
  let linkedProducts: any[] = [];
  if (productCodes.length > 0) {
    const placeholders = productCodes.map(() => '?').join(',');
    linkedProducts = (
      db.prepare(`SELECT * FROM products WHERE product_code IN (${placeholders}) ORDER BY id ASC`).all(...productCodes) as any[]
    ).map((p: any) => ({
      ...p,
      dimensions: JSON.parse(p.dimensions_json || '{}'),
      specs: JSON.parse(p.specs_json || '{}'),
    }));
  }

  // Linked CCP specs
  const ccpSpecs = productCodes.map((c) => findSingleLaneCcpByCode(c)).filter(Boolean);

  // Inspection config metadata (for human-readable labels & form codes)
  const cfgRows = db.prepare('SELECT recorder_type, recorder_title, form_code, machine_category, parameters_json FROM inspection_configs').all() as any[];
  const inspectionConfigs: Record<string, any> = {};
  for (const c of cfgRows) {
    inspectionConfigs[c.recorder_type] = {
      recorder_type: c.recorder_type,
      recorder_title: c.recorder_title,
      form_code: c.form_code,
      machine_category: c.machine_category,
      parameters: JSON.parse(c.parameters_json || '[]'),
    };
  }

  // Normalized list of downloadable uploaded files & attachments related to this batch
  const attachments: Array<{ category: string; ref: string; file_name: string; file_path: string }> = [];
  for (const p of linkedProducts) {
    if (p.tds_file_path) {
      attachments.push({
        category: 'Product TDS',
        ref: `${p.product_code} — ${p.product_name}`,
        file_name: p.tds_file_name || `${p.product_code}_TDS.pdf`,
        file_path: p.tds_file_path,
      });
    }
  }
  for (const lt of labTests) {
    if (lt.report_file_path) {
      attachments.push({
        category: 'Lab Report Attachment',
        ref: `${lt.test_no} — ${lt.test_name}`,
        file_name: lt.report_file_name || `${lt.test_no}_Report`,
        file_path: lt.report_file_path,
      });
    }
  }
  for (const n of ncrs) {
    for (const att of n.attachments || []) {
      if (att.file_path) {
        attachments.push({
          category: 'NCR Evidence',
          ref: `${n.ncr_no} — ${n.defect_classification}`,
          file_name: att.file_name || `${n.ncr_no}_Evidence`,
          file_path: att.file_path,
        });
      }
    }
  }
  for (const s of samples) {
    for (const att of s.attachments || []) {
      if (att.file_path) {
        attachments.push({
          category: 'Sample Evaluation Report',
          ref: `${s.sample_no} — ${s.product_name}`,
          file_name: att.file_name || `${s.sample_no}_Report`,
          file_path: att.file_path,
        });
      }
    }
  }

  res.json({
    batch,
    workOrders,
    productCodes,
    rawMaterialsAndSlitter: relatedRawMaterials,
    filmProduction,
    bagProduction,
    dispatchInspections,
    inspections: productionInspections,
    allInspections,
    labTests,
    ncrs,
    holds,
    samples,
    coas,
    linkedProducts,
    ccpSpecs,
    inspectionConfigs,
    attachments,
  });
});

// ---------- COURSES & EDUCATION CENTER ----------
app.get('/api/courses', authMiddleware, requirePermission('courses', 'view'), (req, res) => {
  const entryType = String(req.query.type ?? '').trim();
  const category = String(req.query.category ?? '').trim();
  const q = String(req.query.q ?? '').trim();
  let sql = 'SELECT * FROM courses WHERE 1=1';
  const params: unknown[] = [];
  if (entryType) {
    sql += ' AND entry_type = ?';
    params.push(entryType);
  }
  if (category) {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (q) {
    const l = `%${q}%`;
    sql += ' AND (title LIKE ? OR author LIKE ? OR summary LIKE ? OR tags LIKE ?)';
    params.push(l, l, l, l);
  }
  sql += ' ORDER BY updated_at DESC, id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/courses', authMiddleware, requirePermission('courses', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body as any;
  if (!b.title?.trim()) {
    res.status(400).json({ error: 'Title is required.' });
    return;
  }
  const result = db
    .prepare(`
      INSERT INTO courses (
        title, entry_type, category, author, summary, content_body, external_url, file_path, file_name, tags, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      b.title.trim(),
      b.entry_type || 'Article',
      b.category || 'Quality Management',
      b.author || req.authUser?.full_name || '',
      b.summary || '',
      b.content_body || '',
      b.external_url || '',
      b.file_path || null,
      b.file_name || null,
      b.tags || '',
      req.authUser?.full_name ?? 'User'
    );
  logAudit(req.authUser, 'CREATE_COURSE', 'course', result.lastInsertRowid as number, b.title.trim());
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put('/api/courses/:id', authMiddleware, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Course entry not found' });
    return;
  }
  const canEdit = Boolean(req.permissions?.courses?.edit) || existing.created_by === req.authUser?.full_name;
  if (!canEdit) {
    res.status(403).json({ error: 'Permission denied to edit this course entry.' });
    return;
  }
  const b = req.body as any;
  db.prepare(`
    UPDATE courses
    SET title = ?, entry_type = ?, category = ?, author = ?, summary = ?, content_body = ?,
        external_url = ?, file_path = COALESCE(?, file_path), file_name = COALESCE(?, file_name),
        tags = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.title !== undefined ? String(b.title).trim() : existing.title,
    b.entry_type ?? existing.entry_type,
    b.category ?? existing.category,
    b.author ?? existing.author,
    b.summary ?? existing.summary,
    b.content_body ?? existing.content_body,
    b.external_url ?? existing.external_url,
    b.file_path || null,
    b.file_name || null,
    b.tags ?? existing.tags,
    id
  );
  logAudit(req.authUser, 'UPDATE_COURSE', 'course', id, b.title ?? existing.title);
  res.json({ ok: true });
});

app.delete('/api/courses/:id', authMiddleware, requirePermission('courses', 'delete'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Course entry not found' });
    return;
  }
  db.prepare('DELETE FROM courses WHERE id = ?').run(id);
  logAudit(req.authUser, 'DELETE_COURSE', 'course', id, existing.title);
  res.json({ ok: true });
});

// ---------- SPC & ANALYTICS MODULE (ALL FILM/BAG + LAB LINKED) ----------
function mapLabTestToCanonicalKey(testName: string): string {
  const s = testName.trim().toLowerCase();
  if (s.includes('tr./tr') || s.includes('tr/tr') || s.includes('treated/treated')) return 'cof_tr_tr';
  if (s.includes('tr./metal') || s.includes('tr/metal') || s.includes('treated/metal')) return 'cof_tr_metal';
  if (s.includes('f:f') || s.includes('film/film') || s.includes('film:film')) return 'cof_ff';
  if (s.includes('f:m') || s.includes('film/metal') || s.includes('film:metal')) return 'cof_fm';
  if (s.includes('ut/ut')) return 'cof_ut';
  if (s.includes('tensile') && s.includes('md')) return 'tensile_md_mpa';
  if (s.includes('tensile') && s.includes('td')) return 'tensile_td_mpa';
  if (s.includes('elongation') && s.includes('md')) return 'elongation_md_pct';
  if (s.includes('elongation') && s.includes('td')) return 'elongation_td_pct';
  if (s.includes('cross seal')) return 'cross_seal_n';
  if (s.includes('side seal')) return 'side_seal_n';
  if (s.includes('fitment') || s.includes('spout') || s.includes('gland')) return 'fitment_seal_n';
  if (s.includes('heat seal') || s.includes('h.s.st')) return 'hs_st_n';
  if (
    s.includes('s.i.t') ||
    s === 'sit' ||
    s.startsWith('sit ') ||
    s.includes('i.s.t') ||
    s === 'ist' ||
    s.startsWith('ist ')
  )
    return 'ist_c';
  if (s.includes('total') && s.includes('thickness')) return 'total_thickness_um';
  if (s.includes('thickness')) return 'thickness_um';
  if (s.includes('grammage')) return 'grammage_gsm';
  if (s.includes('opacity')) return 'opacity_pct';
  return `lab:${testName.trim()}`;
}

const KEY_ALIASES: Record<string, string[]> = {
  tensile_md_mpa: ['tensile_md_mpa', 'tensile_md'],
  tensile_td_mpa: ['tensile_td_mpa', 'tensile_td'],
  elongation_md_pct: ['elongation_md_pct', 'elongation_md'],
  thickness_um: ['thickness_um', 'total_thickness_um'],
};

function readMeasurementNumeric(obj: Record<string, any>, key: string): number | null {
  const keys = KEY_ALIASES[key] ?? [key];
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      const n = Number(obj[k]);
      if (!Number.isNaN(n)) return n;
    }
  }
  return null;
}

app.get('/api/analytics/spc', authMiddleware, requirePermission('analytics', 'view'), (req, res) => {
  const recorderType = String(req.query.recorder_type || 'single_and_four_lane');
  const source = String(req.query.source || 'combined'); // 'combined' | 'inspections' | 'lab'
  const productId = req.query.product_id ? Number(req.query.product_id) : null;
  const paramKey = String(req.query.param || 'total_thickness_um');

  const RECORDER_GROUPS: Record<string, string[]> = {
    all_film: ['blown_film', 'raw_material', 'slitter'],
    single_and_four_lane: ['single_lane', 'four_lane'],
    all_bag_making: ['single_lane', 'four_lane', 'map_bag', 'pouch_bag'],
  };

  let configRows: any[] = [];
  let targetRecorders: string[] | null = null;
  if (recorderType === 'lab_only') {
    configRows = [];
    targetRecorders = [];
  } else if (recorderType === 'all') {
    configRows = db.prepare('SELECT * FROM inspection_configs ORDER BY id ASC').all() as any[];
  } else {
    targetRecorders =
      RECORDER_GROUPS[recorderType] ??
      (recorderType.includes(',')
        ? recorderType.split(',').map((s) => s.trim()).filter(Boolean)
        : [recorderType]);
    if (targetRecorders.length > 0) {
      const placeholders = targetRecorders.map(() => '?').join(', ');
      configRows = db
        .prepare(`SELECT * FROM inspection_configs WHERE recorder_type IN (${placeholders}) ORDER BY id ASC`)
        .all(...targetRecorders) as any[];
    }
  }

  const paramMap = new Map<string, InspectionParameterDef>();
  for (const row of configRows) {
    const list: InspectionParameterDef[] = JSON.parse(row.parameters_json || '[]');
    for (const p of list) {
      if (p.type === 'number' && !paramMap.has(p.key)) {
        paramMap.set(p.key, p);
      }
    }
  }

  let productSpecs: Record<string, any> = {};
  let productCode: string | null = null;
  if (productId) {
    const prod = db.prepare('SELECT product_code, specs_json FROM products WHERE id = ?').get(productId) as
      | { product_code: string; specs_json: string }
      | undefined;
    if (prod) {
      productSpecs = JSON.parse(prod.specs_json || '{}');
      productCode = prod.product_code;
    }
  }

  // Pull distinct numeric lab tests and include them in availableParameters
  let labSql = 'SELECT * FROM lab_tests WHERE measured_value IS NOT NULL';
  const labQueryParams: unknown[] = [];
  if (productId && productCode) {
    labSql += ' AND (product_id = ? OR product_code = ?)';
    labQueryParams.push(productId, productCode);
  } else if (productId) {
    labSql += ' AND product_id = ?';
    labQueryParams.push(productId);
  }
  labSql += ' ORDER BY test_date ASC, id ASC';
  const labRows = source === 'inspections' && recorderType !== 'lab_only' ? [] : (db.prepare(labSql).all(...labQueryParams) as any[]);

  for (const lt of labRows) {
    const canonical = mapLabTestToCanonicalKey(lt.test_name);
    if (!paramMap.has(canonical)) {
      paramMap.set(canonical, {
        key: canonical,
        label: lt.test_name,
        unit: lt.unit || '',
        type: 'number',
        min: lt.limit_min ?? null,
        max: lt.limit_max ?? null,
        test_method: lt.test_method || undefined,
        spc_enabled: true,
      });
    }
  }

  const configParams = Array.from(paramMap.values());
  const paramDef = configParams.find((p) => p.key === paramKey) ?? configParams[0];
  const targetKey = paramDef?.key ?? paramKey;

  const subgroups: Array<{
    inspectionId: number;
    recordNo: string;
    date: string;
    shift: string;
    machine: string;
    batchNo: string;
    label: string;
    values: number[];
  }> = [];

  if (source !== 'lab' && recorderType !== 'lab_only' && !targetKey.startsWith('lab:')) {
    let sql = "SELECT * FROM inspections WHERE status != 'Draft'";
    const queryParams: unknown[] = [];
    if (targetRecorders && targetRecorders.length > 0) {
      const placeholders = targetRecorders.map(() => '?').join(', ');
      sql += ` AND recorder_type IN (${placeholders})`;
      queryParams.push(...targetRecorders);
    }
    if (productId && productCode) {
      sql += ' AND (product_id = ? OR product_code = ?)';
      queryParams.push(productId, productCode);
    } else if (productId) {
      sql += ' AND product_id = ?';
      queryParams.push(productId);
    }
    sql += ' ORDER BY inspection_date ASC, id ASC';

    const inspections = db.prepare(sql).all(...queryParams) as any[];
    for (const insp of inspections) {
      const m = JSON.parse(insp.measurements_json || '{}') as Record<string, any>;
      if (Array.isArray(m.subgroups) && m.subgroups.length > 0) {
        const vals = m.subgroups
          .map((sg: any) => readMeasurementNumeric(sg, targetKey))
          .filter((v: number | null): v is number => v !== null);
        if (vals.length > 0) {
          subgroups.push({
            inspectionId: insp.id,
            recordNo: insp.record_no,
            date: insp.inspection_date,
            shift: insp.shift,
            machine: insp.machine_name,
            batchNo: insp.batch_no || '-',
            label: `${insp.inspection_date.slice(5)} · ${insp.batch_no || insp.record_no}`,
            values: vals,
          });
          continue;
        }
      }
      const singleVal = readMeasurementNumeric(m, targetKey);
      if (singleVal !== null) {
        subgroups.push({
          inspectionId: insp.id,
          recordNo: insp.record_no,
          date: insp.inspection_date,
          shift: insp.shift,
          machine: insp.machine_name,
          batchNo: insp.batch_no || '-',
          label: `${insp.inspection_date.slice(5)} · ${insp.batch_no || insp.record_no}`,
          values: [singleVal],
        });
      }
    }
  }

  let labLsl: number | null = null;
  let labUsl: number | null = null;
  if (source !== 'inspections' || recorderType === 'lab_only') {
    for (const lt of labRows) {
      const canonical = mapLabTestToCanonicalKey(lt.test_name);
      if (canonical === targetKey && lt.measured_value !== null && lt.measured_value !== undefined) {
        if (labLsl === null && lt.limit_min !== null) labLsl = Number(lt.limit_min);
        if (labUsl === null && lt.limit_max !== null) labUsl = Number(lt.limit_max);
        subgroups.push({
          inspectionId: lt.id,
          recordNo: lt.test_no,
          date: lt.test_date,
          shift: 'QC Lab',
          machine: `Lab · ${lt.test_category}`,
          batchNo: lt.batch_no || '-',
          label: `${lt.test_date.slice(5)} · ${lt.test_no}`,
          values: [Number(lt.measured_value)],
        });
      }
    }
  }

  subgroups.sort((a, b) => a.date.localeCompare(b.date));

  const ccpLimits = productCode ? buildCcpFallbackLimits(findSingleLaneCcpByCode(productCode)) : {};
  const specEntry = productSpecs[targetKey];
  const ccpEntry = ccpLimits[targetKey];
  const spc = computeSpcAnalysis({
    parameterKey: targetKey,
    parameterLabel: paramDef?.label ?? targetKey.replace(/^lab:/, ''),
    unit: paramDef?.unit ?? '',
    lsl: specEntry?.min ?? ccpEntry?.min ?? paramDef?.min ?? labLsl ?? null,
    usl: specEntry?.max ?? ccpEntry?.max ?? paramDef?.max ?? labUsl ?? null,
    target: specEntry?.target ?? ccpEntry?.target ?? paramDef?.target ?? null,
    subgroups,
  });

  res.json({
    spc,
    availableParameters: configParams,
  });
});

app.get('/api/analytics/all-test-stats', authMiddleware, requirePermission('analytics', 'view'), (req, res) => {
  const { from, to, product_id } = req.query as Record<string, string>;
  const configs = db.prepare('SELECT * FROM inspection_configs ORDER BY id ASC').all() as any[];

  const FILM_RECORDERS = new Set(['blown_film', 'raw_material', 'slitter']);
  const BAG_RECORDERS = new Set(['single_lane', 'four_lane', 'map_bag', 'pouch_bag']);

  const buckets = new Map<
    string,
    {
      group: 'Film' | 'Bag' | 'Laboratory';
      recorderType: string;
      paramKey: string;
      label: string;
      unit: string;
      testMethod: string;
      lsl: number | null;
      usl: number | null;
      values: number[];
      passCount: number;
      failCount: number;
    }
  >();

  // Map configs by recorder_type
  const cfgParamLookup = new Map<string, InspectionParameterDef[]>();
  for (const cfg of configs) {
    cfgParamLookup.set(cfg.recorder_type, JSON.parse(cfg.parameters_json || '[]'));
  }

  let inspSql = "SELECT * FROM inspections WHERE status != 'Draft'";
  const inspParams: unknown[] = [];
  if (from) {
    inspSql += ' AND inspection_date >= ?';
    inspParams.push(from);
  }
  if (to) {
    inspSql += ' AND inspection_date <= ?';
    inspParams.push(to);
  }
  if (product_id) {
    inspSql += ' AND product_id = ?';
    inspParams.push(Number(product_id));
  }
  const inspRows = db.prepare(inspSql).all(...inspParams) as any[];

  for (const row of inspRows) {
    const group: 'Film' | 'Bag' | null = FILM_RECORDERS.has(row.recorder_type)
      ? 'Film'
      : BAG_RECORDERS.has(row.recorder_type)
        ? 'Bag'
        : null;
    if (!group) continue;
    const paramDefs = cfgParamLookup.get(row.recorder_type) || [];
    const meas = JSON.parse(row.measurements_json || '{}') as Record<string, any>;

    for (const p of paramDefs) {
      if (p.type !== 'number') continue;
      const obsValues: number[] = [];
      if (Array.isArray(meas.subgroups) && meas.subgroups.length > 0) {
        for (const sg of meas.subgroups) {
          if (sg[p.key] !== undefined && sg[p.key] !== '' && !Number.isNaN(Number(sg[p.key]))) {
            obsValues.push(Number(sg[p.key]));
          }
        }
      }
      if (obsValues.length === 0 && meas[p.key] !== undefined && meas[p.key] !== '' && !Number.isNaN(Number(meas[p.key]))) {
        obsValues.push(Number(meas[p.key]));
      }
      if (obsValues.length === 0) continue;

      const bucketKey = `${group}:${p.key}`;
      let b = buckets.get(bucketKey);
      if (!b) {
        b = {
          group,
          recorderType: group === 'Film' ? 'all_film' : 'all_bag_making',
          paramKey: p.key,
          label: p.label,
          unit: p.unit || '',
          testMethod: p.test_method || 'Internal',
          lsl: p.min ?? null,
          usl: p.max ?? null,
          values: [],
          passCount: 0,
          failCount: 0,
        };
        buckets.set(bucketKey, b);
      }
      for (const v of obsValues) {
        b.values.push(v);
        const fail =
          (b.lsl !== null && v < b.lsl) ||
          (b.usl !== null && v > b.usl);
        if (fail) b.failCount += 1;
        else b.passCount += 1;
      }
    }
  }

  // Laboratory test recorders stats
  let labSql = 'SELECT * FROM lab_tests WHERE measured_value IS NOT NULL';
  const labParams: unknown[] = [];
  if (from) {
    labSql += ' AND test_date >= ?';
    labParams.push(from);
  }
  if (to) {
    labSql += ' AND test_date <= ?';
    labParams.push(to);
  }
  if (product_id) {
    labSql += ' AND product_id = ?';
    labParams.push(Number(product_id));
  }
  const labRows = db.prepare(labSql).all(...labParams) as any[];

  for (const lt of labRows) {
    const canonical = mapLabTestToCanonicalKey(lt.test_name);
    const bucketKey = `Laboratory:${canonical}`;
    let b = buckets.get(bucketKey);
    if (!b) {
      b = {
        group: 'Laboratory',
        recorderType: 'lab_only',
        paramKey: canonical,
        label: lt.test_name,
        unit: lt.unit || '',
        testMethod: lt.test_method || lt.test_category || 'Lab Method',
        lsl: lt.limit_min !== null && lt.limit_min !== undefined ? Number(lt.limit_min) : null,
        usl: lt.limit_max !== null && lt.limit_max !== undefined ? Number(lt.limit_max) : null,
        values: [],
        passCount: 0,
        failCount: 0,
      };
      buckets.set(bucketKey, b);
    }
    const val = Number(lt.measured_value);
    if (!Number.isNaN(val)) {
      b.values.push(val);
      if (String(lt.result).toUpperCase() === 'FAIL') b.failCount += 1;
      else b.passCount += 1;
    }
  }

  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const stats = Array.from(buckets.values()).map((b) => {
    const count = b.values.length;
    const mean = count > 0 ? b.values.reduce((s, x) => s + x, 0) / count : 0;
    const min = count > 0 ? Math.min(...b.values) : 0;
    const max = count > 0 ? Math.max(...b.values) : 0;
    const variance =
      count > 1 ? b.values.reduce((s, x) => s + Math.pow(x - mean, 2), 0) / (count - 1) : 0;
    const stdDev = Math.sqrt(variance);

    let cp: number | null = null;
    let cpk: number | null = null;
    if (stdDev > 0 && b.usl !== null && b.lsl !== null) {
      cp = r3((b.usl - b.lsl) / (6 * stdDev));
      cpk = r3(Math.min((b.usl - mean) / (3 * stdDev), (mean - b.lsl) / (3 * stdDev)));
    } else if (stdDev > 0 && b.usl !== null) {
      cpk = r3((b.usl - mean) / (3 * stdDev));
    } else if (stdDev > 0 && b.lsl !== null) {
      cpk = r3((mean - b.lsl) / (3 * stdDev));
    }

    return {
      group: b.group,
      recorderType: b.recorderType,
      paramKey: b.paramKey,
      label: b.label,
      unit: b.unit,
      testMethod: b.testMethod,
      count,
      mean: r3(mean),
      stdDev: r3(stdDev),
      min: r3(min),
      max: r3(max),
      lsl: b.lsl,
      usl: b.usl,
      cp,
      cpk,
      passCount: b.passCount,
      failCount: b.failCount,
      passRatePct: count > 0 ? Math.round((b.passCount / count) * 1000) / 10 : 0,
    };
  });

  res.json(stats);
});

app.get('/api/analytics/summary', authMiddleware, requirePermission('analytics', 'view'), (req, res) => {
  const { from, to, machine, customer_id, product_id } = req.query as Record<string, string>;
  let inspWhere = "WHERE status != 'Draft'";
  const inspParams: unknown[] = [];
  if (from) {
    inspWhere += ' AND inspection_date >= ?';
    inspParams.push(from);
  }
  if (to) {
    inspWhere += ' AND inspection_date <= ?';
    inspParams.push(to);
  }
  if (machine) {
    inspWhere += ' AND machine_name = ?';
    inspParams.push(machine);
  }
  if (customer_id) {
    inspWhere += ' AND customer_id = ?';
    inspParams.push(Number(customer_id));
  }
  if (product_id) {
    inspWhere += ' AND product_id = ?';
    inspParams.push(Number(product_id));
  }

  const inspectionStats = db
    .prepare(`
      SELECT recorder_type, machine_name,
        COUNT(*) as total,
        SUM(CASE WHEN overall_result = 'PASS' THEN 1 ELSE 0 END) as passed,
        SUM(CASE WHEN overall_result = 'FAIL' THEN 1 ELSE 0 END) as failed
      FROM inspections ${inspWhere}
      GROUP BY recorder_type, machine_name
    `)
    .all(...inspParams);

  const productRejection = db
    .prepare(`
      SELECT product_code, product_name,
        COUNT(*) as total,
        SUM(CASE WHEN overall_result = 'FAIL' THEN 1 ELSE 0 END) as failed
      FROM inspections ${inspWhere} AND product_code IS NOT NULL AND product_code != ''
      GROUP BY product_code, product_name
    `)
    .all(...inspParams);

  const ncrMonthly = db
    .prepare(`
      SELECT substr(ncr_date, 1, 7) as month,
        SUM(CASE WHEN ncr_type = 'Internal' THEN 1 ELSE 0 END) as internal_ncrs,
        SUM(CASE WHEN ncr_type = 'Supplier' THEN 1 ELSE 0 END) as supplier_ncrs,
        SUM(CASE WHEN ncr_type IN ('Customer Complaint', 'External') THEN 1 ELSE 0 END) as customer_ncrs,
        SUM(CASE WHEN ncr_type != 'Internal' THEN 1 ELSE 0 END) as external_ncrs,
        SUM(CASE WHEN status = 'Closed' THEN 1 ELSE 0 END) as closed_ncrs
      FROM ncrs
      GROUP BY substr(ncr_date, 1, 7)
      ORDER BY month ASC
    `)
    .all();

  const sampleRates = db
    .prepare(`
      SELECT status, COUNT(*) as count FROM samples GROUP BY status
    `)
    .all();

  const coaIssuance = db
    .prepare(`
      SELECT status, COUNT(*) as count FROM coas GROUP BY status
    `)
    .all();

  const labCompliance = db
    .prepare(`
      SELECT test_category, COUNT(*) as total, SUM(CASE WHEN result = 'PASS' THEN 1 ELSE 0 END) as passed
      FROM lab_tests GROUP BY test_category
    `)
    .all();

  const buildPareto = (items: Array<{ label: string; count: number; qty?: number }>) => {
    const sorted = [...items].sort((a, b) => b.count - a.count);
    const total = sorted.reduce((s, x) => s + x.count, 0);
    let running = 0;
    return sorted.map((item) => {
      running += item.count;
      return {
        label: item.label || 'Unspecified',
        count: item.count,
        qty: item.qty ?? 0,
        pct: total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0,
        cumulativePct: total > 0 ? Math.round((running / total) * 1000) / 10 : 0,
      };
    });
  };

  let ncrWhere = 'WHERE 1=1';
  const ncrParams: unknown[] = [];
  if (from) {
    ncrWhere += ' AND ncr_date >= ?';
    ncrParams.push(from);
  }
  if (to) {
    ncrWhere += ' AND ncr_date <= ?';
    ncrParams.push(to);
  }
  if (customer_id) {
    ncrWhere += ' AND customer_id = ?';
    ncrParams.push(Number(customer_id));
  }
  if (product_id) {
    ncrWhere += ' AND product_id = ?';
    ncrParams.push(Number(product_id));
  }

  const byClassificationRows = db
    .prepare(`
      SELECT COALESCE(NULLIF(TRIM(defect_classification), ''), 'Unclassified') as label,
             COUNT(*) as count,
             COALESCE(SUM(quantity_affected), 0) as qty
      FROM ncrs ${ncrWhere}
      GROUP BY label
    `)
    .all(...ncrParams) as Array<{ label: string; count: number; qty: number }>;

  const failByMachineRows = db
    .prepare(`
      SELECT COALESCE(NULLIF(TRIM(machine_name), ''), 'Unspecified') as label, COUNT(*) as count
      FROM (
        SELECT machine_name FROM inspections ${inspWhere} AND overall_result = 'FAIL'
        UNION ALL
        SELECT machine_name FROM ncrs ${ncrWhere} AND machine_name IS NOT NULL AND TRIM(machine_name) != ''
      )
      GROUP BY label
    `)
    .all(...inspParams, ...ncrParams) as Array<{ label: string; count: number }>;

  const failByShiftRows = db
    .prepare(`
      SELECT COALESCE(NULLIF(TRIM(shift), ''), 'Unassigned') as label, COUNT(*) as count
      FROM inspections ${inspWhere} AND overall_result = 'FAIL'
      GROUP BY label
    `)
    .all(...inspParams) as Array<{ label: string; count: number }>;

  const failBySupplierRows = db
    .prepare(`
      SELECT COALESCE(NULLIF(TRIM(supplier_name), ''), 'Unassigned') as label, COUNT(*) as count
      FROM (
        SELECT supplier_name FROM inspections ${inspWhere} AND recorder_type IN ('raw_material', 'auxiliary') AND overall_result = 'FAIL' AND supplier_name IS NOT NULL AND TRIM(supplier_name) != ''
        UNION ALL
        SELECT supplier_name FROM ncrs ${ncrWhere} AND ncr_type = 'Supplier' AND supplier_name IS NOT NULL AND TRIM(supplier_name) != ''
      )
      GROUP BY label
    `)
    .all(...inspParams, ...ncrParams) as Array<{ label: string; count: number }>;

  const defectPareto = {
    byClassification: buildPareto(byClassificationRows),
    byMachine: buildPareto(failByMachineRows),
    byShift: buildPareto(failByShiftRows),
    bySupplier: buildPareto(failBySupplierRows),
  };

  const supplierScorecards = computeSupplierScorecards();

  res.json({
    inspectionStats,
    productRejection,
    ncrMonthly,
    sampleRates,
    coaIssuance,
    labCompliance,
    defectPareto,
    supplierScorecards,
  });
});

// ---------- AUDIT LOGS & BACKUP & DEMO PURGE ----------
app.get('/api/audit-logs', authMiddleware, requirePermission('admin', 'users'), (_req, res) => {
  res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all());
});

app.get('/api/admin/backup', authMiddleware, requirePermission('admin', 'backup'), (req: AuthenticatedRequest, res) => {
  const format = String(req.query.format || 'json');
  logAudit(req.authUser, 'EXPORT_BACKUP', 'database', null, format);
  if (format === 'sqlite') {
    res.download(DB_PATH, `goodseal_qc_backup_${new Date().toISOString().slice(0, 10)}.db`);
    return;
  }
  const tables = [
    'customers', 'customer_requirements', 'products', 'product_revisions', 'single_lane_ccp',
    'inspection_configs', 'inspections', 'ncrs', 'samples', 'coas',
    'lab_tests', 'controlled_documents', 'courses', 'holds', 'suppliers', 'calibrations',
    'shift_handovers', 'training_records', 'audit_checklists',
  ];
  const dump: Record<string, unknown> = { exported_at: new Date().toISOString(), exported_by: req.authUser?.full_name };
  for (const t of tables) {
    dump[t] = db.prepare(`SELECT * FROM ${t}`).all();
  }
  res.setHeader('Content-Disposition', `attachment; filename="goodseal_qc_backup_${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(dump);
});

app.post('/api/admin/purge-demo', authMiddleware, requirePermission('admin', 'purgeDemo'), (req: AuthenticatedRequest, res) => {
  const tables = [
    'coas', 'holds', 'inspections', 'ncrs', 'samples', 'lab_tests',
    'controlled_documents', 'courses', 'customer_requirements', 'products', 'customers',
    'suppliers', 'calibrations', 'shift_handovers', 'training_records', 'audit_checklists',
  ];
  const txn = db.transaction(() => {
    for (const t of tables) {
      db.prepare(`DELETE FROM ${t} WHERE is_demo = 1`).run();
    }
  });
  txn();
  logAudit(req.authUser, 'PURGE_DEMO_DATA', 'database', null, 'is_demo=1');
  res.json({ ok: true });
});

// ---------- VITE / STATIC SERVER SETUP ----------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GoodSeal QC Portal server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
