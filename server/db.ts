import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DEFAULT_ROLE_PERMISSIONS } from './auth.ts';
import { BAG_TDS_CATALOG } from './bagTdsData.ts';
import { SINGLE_LANE_CCP_SEED } from './ccpData.ts';
import type { InspectionParameterDef, UserRole } from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'goodseal_qc.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Quality Control',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL UNIQUE,
      permissions_json TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_code TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      contact_person TEXT,
      email TEXT,
      phone TEXT,
      address TEXT,
      country TEXT DEFAULT 'Egypt',
      food_contact_std TEXT,
      packaging_req TEXT,
      labeling_req TEXT,
      quality_req TEXT,
      testing_req TEXT,
      special_instructions TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_requirements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      product_id INTEGER,
      req_code TEXT NOT NULL,
      title TEXT NOT NULL,
      dimensional_tolerances TEXT,
      spec_summary TEXT,
      revision_no INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Current Approved',
      file_path TEXT,
      file_name TEXT,
      approved_by TEXT,
      approved_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_code TEXT NOT NULL UNIQUE,
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      machine_type TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      dimensions_json TEXT NOT NULL DEFAULT '{}',
      material_structure TEXT,
      specs_json TEXT NOT NULL DEFAULT '{}',
      tds_file_path TEXT,
      tds_file_name TEXT,
      revision_no INTEGER NOT NULL DEFAULT 1,
      approval_status TEXT NOT NULL DEFAULT 'Draft',
      approved_by TEXT,
      approved_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      revision_no INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      tds_file_path TEXT,
      tds_file_name TEXT,
      change_notes TEXT,
      edited_by TEXT,
      approved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inspection_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recorder_type TEXT NOT NULL UNIQUE,
      recorder_title TEXT NOT NULL,
      form_code TEXT NOT NULL,
      machine_category TEXT NOT NULL,
      frequency_minutes INTEGER NOT NULL DEFAULT 60,
      sample_size INTEGER NOT NULL DEFAULT 3,
      parameters_json TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      record_no TEXT NOT NULL UNIQUE,
      recorder_type TEXT NOT NULL,
      inspection_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      machine_name TEXT NOT NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_code TEXT,
      product_name TEXT,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT,
      work_order TEXT,
      batch_no TEXT,
      po_no TEXT,
      supplier_name TEXT,
      inspector_name TEXT NOT NULL,
      production_officer TEXT,
      sample_size INTEGER NOT NULL DEFAULT 1,
      measurements_json TEXT NOT NULL DEFAULT '{}',
      overall_result TEXT NOT NULL DEFAULT 'PENDING',
      status TEXT NOT NULL DEFAULT 'Draft',
      remarks TEXT,
      corrective_action TEXT,
      approved_by TEXT,
      approved_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ncrs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ncr_no TEXT NOT NULL UNIQUE,
      ncr_type TEXT NOT NULL,
      ncr_date TEXT NOT NULL,
      source TEXT NOT NULL,
      department TEXT NOT NULL,
      reference_spec TEXT DEFAULT 'ISO9001-22000',
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_code TEXT,
      product_name TEXT,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT,
      batch_no TEXT,
      machine_name TEXT,
      supplier_name TEXT,
      defect_classification TEXT NOT NULL,
      quantity_affected REAL DEFAULT 0,
      unit TEXT DEFAULT 'PCS',
      problem_description TEXT NOT NULL,
      immediate_correction TEXT,
      root_cause_analysis TEXT,
      investigator_name TEXT,
      investigation_date TEXT,
      corrective_action TEXT,
      preventive_action TEXT,
      responsible_person TEXT,
      target_date TEXT,
      verification_results TEXT,
      verified_by TEXT,
      closure_date TEXT,
      status TEXT NOT NULL DEFAULT 'Open',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sample_no TEXT NOT NULL UNIQUE,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_code TEXT,
      product_name TEXT NOT NULL,
      description TEXT,
      specifications TEXT,
      quantity TEXT NOT NULL,
      prep_date TEXT NOT NULL,
      prep_employee TEXT NOT NULL,
      dispatch_date TEXT,
      courier TEXT,
      tracking_no TEXT,
      status TEXT NOT NULL DEFAULT 'Being Prepared',
      customer_feedback TEXT,
      customer_comments TEXT,
      follow_up_actions TEXT,
      final_approval_date TEXT,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      history_json TEXT NOT NULL DEFAULT '[]',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coa_no TEXT NOT NULL,
      revision_no INTEGER NOT NULL DEFAULT 1,
      parent_coa_id INTEGER,
      coa_template TEXT NOT NULL DEFAULT 'bag_2layer_sep',
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_code TEXT NOT NULL,
      product_name TEXT NOT NULL,
      work_order TEXT,
      batch_no TEXT NOT NULL,
      mfg_date TEXT NOT NULL,
      dispatch_date TEXT,
      inspection_id INTEGER REFERENCES inspections(id) ON DELETE SET NULL,
      test_results_json TEXT NOT NULL DEFAULT '[]',
      folding_method TEXT DEFAULT 'Separated',
      overall_result TEXT NOT NULL DEFAULT 'PASS',
      status TEXT NOT NULL DEFAULT 'Draft',
      locked INTEGER NOT NULL DEFAULT 0,
      prepared_by TEXT NOT NULL,
      approved_by TEXT,
      approved_at TEXT,
      revision_reason TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(coa_no, revision_no)
    );

    CREATE TABLE IF NOT EXISTS lab_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_no TEXT NOT NULL UNIQUE,
      test_name TEXT NOT NULL,
      test_category TEXT NOT NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_code TEXT,
      product_name TEXT,
      batch_no TEXT,
      sample_ref TEXT,
      test_date TEXT NOT NULL,
      test_method TEXT,
      results_summary TEXT NOT NULL,
      measured_value REAL,
      unit TEXT,
      limit_min REAL,
      limit_max REAL,
      result TEXT NOT NULL DEFAULT 'PASS',
      tested_by TEXT NOT NULL,
      reviewed_by TEXT,
      next_due_date TEXT,
      report_file_path TEXT,
      report_file_name TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS controlled_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_no TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      revision_no INTEGER NOT NULL DEFAULT 1,
      issue_date TEXT NOT NULL,
      prepared_by TEXT NOT NULL,
      reviewed_by TEXT,
      approved_by TEXT,
      status TEXT NOT NULL DEFAULT 'Draft',
      file_path TEXT,
      file_name TEXT,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS holds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hold_no TEXT NOT NULL UNIQUE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_code TEXT,
      product_name TEXT NOT NULL,
      batch_no TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'PCS',
      reason TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'Manual',
      source_ref TEXT,
      status TEXT NOT NULL DEFAULT 'On Hold',
      placed_by TEXT NOT NULL,
      placed_at TEXT NOT NULL DEFAULT (datetime('now')),
      disposition_notes TEXT,
      released_by TEXT,
      released_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_code TEXT NOT NULL UNIQUE,
      supplier_name TEXT NOT NULL,
      material_type TEXT NOT NULL,
      contact_info TEXT,
      qualification_status TEXT NOT NULL DEFAULT 'Approved',
      audit_score REAL DEFAULT 90,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS calibrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id TEXT NOT NULL UNIQUE,
      equipment_name TEXT NOT NULL,
      serial_no TEXT,
      location TEXT NOT NULL,
      calibration_freq_days INTEGER NOT NULL DEFAULT 365,
      last_cal_date TEXT NOT NULL,
      next_cal_date TEXT NOT NULL,
      certificate_no TEXT,
      cert_file_path TEXT,
      cert_file_name TEXT,
      status TEXT NOT NULL DEFAULT 'Valid',
      calibrated_by TEXT,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shift_handovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      handover_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      outgoing_officer TEXT NOT NULL,
      incoming_officer TEXT NOT NULL,
      machine_status_summary TEXT NOT NULL,
      open_issues TEXT,
      pending_tests TEXT,
      notes TEXT,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS training_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_name TEXT NOT NULL,
      employee_role TEXT NOT NULL,
      topic TEXT NOT NULL,
      standard_ref TEXT,
      training_date TEXT NOT NULL,
      trainer TEXT NOT NULL,
      assessment_score REAL,
      expiry_date TEXT,
      status TEXT NOT NULL DEFAULT 'Completed',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      audit_name TEXT NOT NULL,
      standard TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      auditor TEXT NOT NULL,
      clauses_json TEXT NOT NULL DEFAULT '[]',
      readiness_pct REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Planned',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      entity_ref TEXT,
      details_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS single_lane_ccp (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      size_label TEXT NOT NULL,
      product_code TEXT NOT NULL UNIQUE,
      gland_temp TEXT,
      gland_time TEXT,
      cross_temp TEXT,
      cross_time TEXT,
      side_a_temp TEXT,
      a_time TEXT,
      side_b_temp TEXT,
      b_time TEXT,
      side_strength_n REAL,
      cross_strength_n REAL,
      gland_strength_n REAL,
      notes TEXT,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      entry_type TEXT NOT NULL DEFAULT 'Article',
      category TEXT NOT NULL DEFAULT 'Quality Management',
      author TEXT,
      summary TEXT,
      content_body TEXT,
      external_url TEXT,
      file_path TEXT,
      file_name TEXT,
      tags TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_inspections_date ON inspections(inspection_date);
    CREATE INDEX IF NOT EXISTS idx_inspections_batch ON inspections(batch_no);
    CREATE INDEX IF NOT EXISTS idx_inspections_recorder ON inspections(recorder_type);
    CREATE INDEX IF NOT EXISTS idx_ncrs_status ON ncrs(status);
    CREATE INDEX IF NOT EXISTS idx_ncrs_batch ON ncrs(batch_no);
    CREATE INDEX IF NOT EXISTS idx_coas_batch ON coas(batch_no);
    CREATE INDEX IF NOT EXISTS idx_holds_batch ON holds(batch_no);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ccp_product_code ON single_lane_ccp(product_code);
    CREATE INDEX IF NOT EXISTS idx_courses_type ON courses(entry_type);
  `);

  seedDefaultRolePermissions();
  seedDefaultInspectionConfigs();
  seedSingleLaneCcp();
  migrateExistingDatabase();
  seedDemoReferenceDataIfEmpty();
  seedBagTdsCatalog();
}

export function findSingleLaneCcpByCode(productCode?: string | null): any | null {
  const code = String(productCode ?? '').trim();
  if (!code) return null;
  let row = db.prepare('SELECT * FROM single_lane_ccp WHERE UPPER(product_code) = UPPER(?)').get(code) as any;
  if (!row && /-(S|C)$/i.test(code)) {
    const stripped = code.replace(/-(S|C)$/i, '');
    row = db.prepare('SELECT * FROM single_lane_ccp WHERE UPPER(product_code) = UPPER(?)').get(stripped) as any;
  }
  if (!row) {
    const base = code.replace(/\s*\(.*?\)\s*$/, '').trim();
    if (base && base !== code) {
      row = db.prepare('SELECT * FROM single_lane_ccp WHERE UPPER(product_code) = UPPER(?)').get(base) as any;
      if (!row && /-(S|C)$/i.test(base)) {
        row = db.prepare('SELECT * FROM single_lane_ccp WHERE UPPER(product_code) = UPPER(?)').get(base.replace(/-(S|C)$/i, '')) as any;
      }
    }
  }
  return row || null;
}

function seedSingleLaneCcp(): void {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO single_lane_ccp (
      size_label, product_code, gland_temp, gland_time, cross_temp, cross_time,
      side_a_temp, a_time, side_b_temp, b_time,
      side_strength_n, cross_strength_n, gland_strength_n, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'System CCP Seed')
  `);
  const txn = db.transaction(() => {
    for (const row of SINGLE_LANE_CCP_SEED) {
      insert.run(
        row.size_label,
        row.product_code,
        row.gland_temp,
        row.gland_time,
        row.cross_temp,
        row.cross_time,
        row.side_a_temp,
        row.a_time,
        row.side_b_temp,
        row.b_time,
        row.side_strength_n,
        row.cross_strength_n,
        row.gland_strength_n
      );
    }
  });
  txn();
}

function migrateExistingDatabase(): void {
  // 1. Backfill newly introduced module permission keys (courses) into existing role_permissions
  const roleRows = db.prepare('SELECT role, permissions_json FROM role_permissions').all() as Array<{
    role: UserRole;
    permissions_json: string;
  }>;
  for (const r of roleRows) {
    try {
      const parsed = JSON.parse(r.permissions_json);
      if (!parsed.courses && DEFAULT_ROLE_PERMISSIONS[r.role]) {
        parsed.courses = DEFAULT_ROLE_PERMISSIONS[r.role].courses;
        db.prepare("UPDATE role_permissions SET permissions_json = ?, updated_at = datetime('now') WHERE role = ?").run(
          JSON.stringify(parsed),
          r.role
        );
      }
    } catch {
      // Ignore malformed JSON rows
    }
  }

  // 2. Migrate legacy 'External' NCRs to 'Customer Complaint'
  db.prepare("UPDATE ncrs SET ncr_type = 'Customer Complaint' WHERE ncr_type = 'External'").run();

  // 3. Ensure COF (Tr./Tr.) and COF (Tr./Metal) exist in blown_film and raw_material recorders
  //    and enable SPC on numeric film/bag parameters
  const cofTreatedTr: InspectionParameterDef = {
    key: 'cof_tr_tr',
    label: 'COF (Tr./Tr.)',
    unit: '',
    type: 'number',
    max: 0.35,
    test_method: 'ASTM D1894',
    required: false,
    spc_enabled: true,
  };
  const cofTreatedMetal: InspectionParameterDef = {
    key: 'cof_tr_metal',
    label: 'COF (Tr./Metal)',
    unit: '',
    type: 'number',
    max: 0.35,
    test_method: 'ASTM D1894',
    required: false,
    spc_enabled: true,
  };

  const configRows = db
    .prepare('SELECT id, recorder_type, parameters_json FROM inspection_configs')
    .all() as Array<{ id: number; recorder_type: string; parameters_json: string }>;

  for (const cfg of configRows) {
    try {
      const params: InspectionParameterDef[] = JSON.parse(cfg.parameters_json || '[]');
      let changed = false;

      if (cfg.recorder_type === 'blown_film' || cfg.recorder_type === 'raw_material') {
        if (!params.some((p) => p.key === 'cof_tr_tr')) {
          const idx = params.findIndex((p) => p.key === 'cof_fm' || p.key === 'cof_ut');
          if (idx >= 0) params.splice(idx + 1, 0, cofTreatedTr);
          else params.push(cofTreatedTr);
          changed = true;
        }
        if (!params.some((p) => p.key === 'cof_tr_metal')) {
          const idx = params.findIndex((p) => p.key === 'cof_tr_tr');
          if (idx >= 0) params.splice(idx + 1, 0, cofTreatedMetal);
          else params.push(cofTreatedMetal);
          changed = true;
        }
      }

      if (['blown_film', 'raw_material', 'slitter', 'single_lane', 'four_lane', 'map_bag', 'pouch_bag'].includes(cfg.recorder_type)) {
        for (const p of params) {
          if (p.type === 'number' && !p.spc_enabled) {
            p.spc_enabled = true;
            changed = true;
          }
          if (p.key === 'ist_c' && (p.label === 'I.S.T.' || /\bIST\b/.test(p.label))) {
            p.label = p.label.replace(/I\.S\.T\./g, 'S.I.T.').replace(/\bIST\b/g, 'S.I.T.');
            changed = true;
          }
          if (p.key === 'seal_strength_n' && /\bIST\b/.test(p.label)) {
            p.label = p.label.replace(/\bIST\b/g, 'S.I.T.');
            changed = true;
          }
        }
      }

      if (changed) {
        db.prepare("UPDATE inspection_configs SET parameters_json = ?, updated_at = datetime('now') WHERE id = ?").run(
          JSON.stringify(params),
          cfg.id
        );
      }
    } catch {
      // ignore invalid JSON
    }
  }

  // 4. Normalize legacy I.S.T. / IST labels in lab_tests to S.I.T.
  db.prepare(
    "UPDATE lab_tests SET test_name = REPLACE(test_name, 'I.S.T.', 'S.I.T.') WHERE test_name LIKE '%I.S.T.%'"
  ).run();

  // 5. Add signature_path column to users if missing
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'signature_path')) {
    db.exec('ALTER TABLE users ADD COLUMN signature_path TEXT');
  }
}

function seedDefaultRolePermissions(): void {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO role_permissions (role, permissions_json, updated_by)
    VALUES (?, ?, 'System')
  `);
  for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS) as Array<[UserRole, unknown]>) {
    insert.run(role, JSON.stringify(perms));
  }
}

function seedDefaultInspectionConfigs(): void {
  const bagLogbookParams: InspectionParameterDef[] = [
    { key: 'layer_alignment', label: 'Layer Alignment', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
    { key: 'side_cross_seal_visual', label: 'Side & Cross Seal Visual', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
    { key: 'cut_position', label: 'Cut Position', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
    { key: 'fitment_sealing', label: 'Fitment Sealing', unit: '', type: 'select', options: ['OK', 'REJ', 'N/A'], required: true },
    { key: 'internal_length_cm', label: 'Internal Length (L)', unit: 'cm', type: 'number', tolerance_pct: 5, required: true, spc_enabled: true },
    { key: 'internal_width_cm', label: 'Internal Width (W)', unit: 'cm', type: 'number', tolerance_pct: 5, required: true, spc_enabled: true },
    { key: 'spout_top_st_cm', label: 'Spout to Top (ST)', unit: 'cm', type: 'number', tolerance_pct: 5, required: false, spc_enabled: true },
    { key: 'spout_side_ca_cm', label: 'Spout to Side (CA)', unit: 'cm', type: 'number', tolerance_pct: 5, required: false, spc_enabled: true },
    { key: 'total_thickness_um', label: 'Total Bag Thickness', unit: 'µm', type: 'number', tolerance_pct: 7, required: true, spc_enabled: true },
    { key: 'label_comply', label: 'Label Data Compliance', unit: '', type: 'select', options: ['Comply', 'Not Comply'], required: true },
    { key: 'machine_set_param', label: 'Machine Set Parameter', unit: '', type: 'select', options: ['Applicable', 'Not Applicable'], required: true },
    { key: 'fitment_seal_n', label: 'CCP Fitment Seal Strength', unit: 'N/15mm', type: 'number', min: 14, tolerance_pct: 10, required: false, spc_enabled: true },
    { key: 'side_seal_n', label: 'CCP Side Seal Strength', unit: 'N/15mm', type: 'number', min: 13, tolerance_pct: 10, required: true, spc_enabled: true },
    { key: 'cross_seal_n', label: 'CCP Cross Seal Strength', unit: 'N/15mm', type: 'number', min: 15, tolerance_pct: 10, required: true, spc_enabled: true },
    { key: 'bag_pressure_bar', label: 'Bag Pressure', unit: 'BAR', type: 'number', min: 0.25, max: 1.5, required: false, spc_enabled: true },
    { key: 'drop_test', label: 'Drop Test @ 1.5m', unit: '', type: 'select', options: ['PASS', 'FAIL', 'N/A'], required: true },
  ];

  const configs: Array<{
    recorder_type: string;
    recorder_title: string;
    form_code: string;
    machine_category: string;
    frequency_minutes: number;
    sample_size: number;
    parameters: InspectionParameterDef[];
  }> = [
    {
      recorder_type: 'blown_film',
      recorder_title: 'Blown Film Machine Finished Product Recorder',
      form_code: 'F-12/26',
      machine_category: 'Blown Film',
      frequency_minutes: 60,
      sample_size: 3,
      parameters: [
        { key: 'width_cm', label: 'Roll Width', unit: 'cm', type: 'number', tolerance_pct: 2, required: true, spc_enabled: true },
        { key: 'thickness_um', label: 'Film Thickness', unit: 'µm', type: 'number', tolerance_pct: 5, required: true, spc_enabled: true },
        { key: 'opacity_pct', label: 'Opacity', unit: '%', type: 'number', tolerance_pct: 10, required: false, spc_enabled: true },
        { key: 'treatment_side', label: 'Treatment (In/Out)', unit: 'dyn/cm', type: 'select', options: ['In (≥38 dyn)', 'Out (≥38 dyn)', 'Both', 'Not Treated'], required: true },
        { key: 'grammage_gsm', label: 'Grammage', unit: 'g/m²', type: 'number', tolerance_pct: 10, required: true, spc_enabled: true },
        { key: 'two_sigma_pct', label: '2-Sigma Variation', unit: '%', type: 'number', max: 8, required: true, spc_enabled: true },
        { key: 'tensile_md_mpa', label: 'Tensile Strength MD', unit: 'MPa', type: 'number', min: 18, required: true, spc_enabled: true },
        { key: 'tensile_td_mpa', label: 'Tensile Strength TD', unit: 'MPa', type: 'number', min: 16, required: true, spc_enabled: true },
        { key: 'elongation_md_pct', label: 'Elongation MD', unit: '%', type: 'number', min: 500, required: true, spc_enabled: true },
        { key: 'elongation_td_pct', label: 'Elongation TD', unit: '%', type: 'number', min: 500, required: true, spc_enabled: true },
        { key: 'cof_ff', label: 'COF (F:F)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: true, spc_enabled: true },
        { key: 'cof_fm', label: 'COF (F:M)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: false, spc_enabled: true },
        { key: 'cof_tr_tr', label: 'COF (Tr./Tr.)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: false, spc_enabled: true },
        { key: 'cof_tr_metal', label: 'COF (Tr./Metal)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: false, spc_enabled: true },
        { key: 'ist_c', label: 'S.I.T.', unit: '°C', type: 'number', min: 95, max: 130, required: true, spc_enabled: true },
        { key: 'hs_st_n', label: 'H.S.St (Heat Seal Strength)', unit: 'N', type: 'number', min: 25, tolerance_pct: 10, required: true, spc_enabled: true },
        { key: 'film_bom', label: 'Film BOM Compliance', unit: '', type: 'select', options: ['APP', 'NOT'], required: true },
      ],
    },
    {
      recorder_type: 'single_lane',
      recorder_title: 'Single-Lane Bag Making Machine Finished Product Recorder',
      form_code: 'F-12/03',
      machine_category: 'Single-Lane Bag Making',
      frequency_minutes: 60,
      sample_size: 4,
      parameters: bagLogbookParams,
    },
    {
      recorder_type: 'four_lane',
      recorder_title: '4-Lane Bag Making Machine Finished Product Recorder',
      form_code: 'F-12/03',
      machine_category: '4-Lane Bag Making',
      frequency_minutes: 60,
      sample_size: 4,
      parameters: bagLogbookParams,
    },
    {
      recorder_type: 'map_bag',
      recorder_title: 'MAP Bag Making Machine Finished Product Recorder',
      form_code: 'F-12/03',
      machine_category: 'MAP Bag Making',
      frequency_minutes: 60,
      sample_size: 4,
      parameters: bagLogbookParams,
    },
    {
      recorder_type: 'pouch_bag',
      recorder_title: 'Pouch Bags Making Machine Finished Product Recorder',
      form_code: 'F-12/32',
      machine_category: 'Pouch Bag Making',
      frequency_minutes: 60,
      sample_size: 4,
      parameters: [
        { key: 'visual_seal', label: 'Pouch Seal & Gusset Visual', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
        { key: 'internal_length_cm', label: 'Pouch Length', unit: 'cm', type: 'number', tolerance_pct: 5, required: true, spc_enabled: true },
        { key: 'internal_width_cm', label: 'Pouch Width', unit: 'cm', type: 'number', tolerance_pct: 5, required: true, spc_enabled: true },
        { key: 'total_thickness_um', label: 'Total Laminate Thickness', unit: 'µm', type: 'number', tolerance_pct: 7, required: true, spc_enabled: true },
        { key: 'cross_seal_n', label: 'Bottom/Top Seal Strength', unit: 'N/15mm', type: 'number', min: 18, required: true, spc_enabled: true },
        { key: 'side_seal_n', label: 'Side Seal Strength', unit: 'N/15mm', type: 'number', min: 18, required: true, spc_enabled: true },
        { key: 'leak_test', label: 'Vacuum / Dye Leak Test', unit: '', type: 'select', options: ['PASS', 'FAIL'], required: true },
        { key: 'drop_test', label: 'Drop Test @ 1.5m', unit: '', type: 'select', options: ['PASS', 'FAIL'], required: true },
      ],
    },
    {
      recorder_type: 'dispatch',
      recorder_title: 'Dispatch & Vehicle Loading Inspection Recorder',
      form_code: 'F-12/09',
      machine_category: 'Dispatch & Logistics',
      frequency_minutes: 120,
      sample_size: 1,
      parameters: [
        { key: 'vehicle_plate', label: 'Vehicle Code / Plate No.', unit: '', type: 'text', required: true },
        { key: 'exterior_clean', label: 'Vehicle Exterior Cleanliness', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
        { key: 'interior_clean', label: 'Vehicle Interior Cleanliness (Oil/Odor Free)', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
        { key: 'pest_check', label: 'Insects / Rodents / Traces Check', unit: '', type: 'select', options: ['Clear', 'Found'], required: true },
        { key: 'vehicle_box_integrity', label: 'Vehicle Cargo Box Integrity', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
        { key: 'carton_integrity', label: 'Carton / Packaging Integrity', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
        { key: 'label_accuracy', label: 'Pallet & Carton Label Accuracy', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
        { key: 'pallet_load_qty', label: 'Load (Pallets / kg)', unit: 'kg', type: 'number', min: 1, required: true },
        { key: 'sterilization_indicator', label: 'Sterilization Indicator Color', unit: '', type: 'select', options: ['Red (Irradiated)', 'Yellow (Un-irradiated)', 'N/A'], required: true },
      ],
    },
    {
      recorder_type: 'raw_material',
      recorder_title: 'Raw Material Receiving Inspection Recorder',
      form_code: 'F-12/01',
      machine_category: 'Incoming QC',
      frequency_minutes: 1440,
      sample_size: 3,
      parameters: [
        { key: 'material_packing', label: 'Visual: Material Packing', unit: '', type: 'select', options: ['OK', 'REJECT'], required: true },
        { key: 'colour_check', label: 'Visual: Colour', unit: '', type: 'select', options: ['OK', 'REJECT'], required: true },
        { key: 'layers_alignment', label: 'Visual: Layers Alignment', unit: '', type: 'select', options: ['OK', 'REJECT'], required: true },
        { key: 'contamination_free', label: 'Clear from Insects/Grease/Contaminations/Dust', unit: '', type: 'select', options: ['OK', 'REJECT'], required: true },
        { key: 'odour_check', label: 'Visual: Odour', unit: '', type: 'select', options: ['OK', 'REJECT'], required: true },
        { key: 'joint_check', label: 'Visual: Roll Joints', unit: '', type: 'select', options: ['OK', 'REJECT'], required: true },
        { key: 'thickness_um', label: 'Film Thickness (±5%)', unit: 'µm', type: 'number', tolerance_pct: 5, test_method: 'INTERNAL', required: true, spc_enabled: true },
        { key: 'width_cm', label: 'Film Width (+2mm)', unit: 'cm', type: 'number', tolerance_pct: 2, test_method: 'INTERNAL', required: true, spc_enabled: true },
        { key: 'treatment_dyn', label: 'Surface Treatment', unit: 'dyn/cm', type: 'number', min: 38, test_method: 'ASTM D5946', required: false, spc_enabled: true },
        { key: 'tensile_md', label: 'Tensile Strength MD (±10%)', unit: 'N/mm²', type: 'number', min: 18, test_method: 'ASTM D882', required: false, spc_enabled: true },
        { key: 'tensile_td', label: 'Tensile Strength TD (±10%)', unit: 'N/mm²', type: 'number', min: 16, test_method: 'ASTM D882', required: false, spc_enabled: true },
        { key: 'elongation_md', label: 'Elongation MD (±10%)', unit: '%', type: 'number', min: 400, test_method: 'ASTM D882', required: false, spc_enabled: true },
        { key: 'cof_ut', label: 'COF (UT/UT)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: false, spc_enabled: true },
        { key: 'cof_tr_tr', label: 'COF (Tr./Tr.)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: false, spc_enabled: true },
        { key: 'cof_tr_metal', label: 'COF (Tr./Metal)', unit: '', type: 'number', max: 0.35, test_method: 'ASTM D1894', required: false, spc_enabled: true },
        { key: 'ist_c', label: 'S.I.T. @ 3.5 bar & 1s', unit: '°C', type: 'number', min: 90, max: 135, test_method: 'ASTM F2029', required: false, spc_enabled: true },
        { key: 'seal_strength_n', label: 'Seal Strength @ S.I.T.', unit: 'N', type: 'number', min: 20, test_method: 'ASTM F88', required: false, spc_enabled: true },
        { key: 'bond_strength_n', label: 'Bond Strength (±10%)', unit: 'N', type: 'number', min: 2.5, test_method: 'ASTM F904-98', required: false, spc_enabled: true },
        { key: 'supplier_coa_match', label: 'Supplier TDS & COA Match', unit: '', type: 'select', options: ['Approved', 'Reject'], required: true },
      ],
    },
    {
      recorder_type: 'auxiliary',
      recorder_title: 'Production Auxiliaries Receiving Inspection Recorder',
      form_code: 'F-12/17',
      machine_category: 'Incoming Auxiliaries',
      frequency_minutes: 1440,
      sample_size: 3,
      parameters: [
        { key: 'carton_width_cm', label: 'Carton Width', unit: 'cm', type: 'number', required: false },
        { key: 'carton_length_cm', label: 'Carton Length', unit: 'cm', type: 'number', required: false },
        { key: 'carton_height_cm', label: 'Carton Height', unit: 'cm', type: 'number', required: false },
        { key: 'carton_thickness_mm', label: 'Carton Wall Thickness', unit: 'mm', type: 'number', min: 3, required: false },
        { key: 'carton_layers', label: 'Carton No. of Layers', unit: 'ply', type: 'number', min: 3, required: false },
        { key: 'tape_width_cm', label: 'Tape Width', unit: 'cm', type: 'number', required: false },
        { key: 'tape_thickness_um', label: 'Tape Thickness', unit: 'µm', type: 'number', required: false },
        { key: 'tape_adhesion', label: 'Tape Adhesion Test', unit: '', type: 'select', options: ['OK', 'NOT OK', 'N/A'], required: true },
        { key: 'pallet_dimensions', label: 'Pallet Dimensions (W*L cm)', unit: 'cm', type: 'text', required: false },
        { key: 'pallet_upper_boards', label: 'Pallet Upper Wood Boards', unit: 'pcs', type: 'number', min: 5, required: false },
        { key: 'pallet_lower_boards', label: 'Pallet Lower Wood Boards', unit: 'pcs', type: 'number', min: 3, required: false },
        { key: 'pallet_treatment', label: 'ISPM-15 Heat Treatment', unit: '', type: 'select', options: ['OK', 'NOT OK', 'N/A'], required: true },
      ],
    },
    {
      recorder_type: 'slitter',
      recorder_title: 'Slitter Machine Inspection Recorder',
      form_code: 'F-12/29',
      machine_category: 'Slitter',
      frequency_minutes: 60,
      sample_size: 2,
      parameters: [
        { key: 'mother_roll_no', label: 'Mother Roll No.', unit: '', type: 'text', required: true },
        { key: 'input_width_mm', label: 'Input Roll Width', unit: 'mm', type: 'number', required: true },
        { key: 'thickness_um', label: 'Film Thickness', unit: 'µm', type: 'number', tolerance_pct: 5, required: true, spc_enabled: true },
        { key: 'treatment_side', label: 'Treatment (In/Out/No)', unit: '', type: 'select', options: ['In', 'Out', 'No'], required: true },
        { key: 'slitted_from_wo', label: 'Slitted From Work Order', unit: '', type: 'text', required: true },
        { key: 'new_code', label: 'New Reel Code', unit: '', type: 'text', required: true },
        { key: 'new_width_mm', label: 'Slitted Reel Width', unit: 'mm', type: 'number', tolerance_pct: 1, required: true, spc_enabled: true },
        { key: 'new_reels_no', label: 'New Reels No. / Count', unit: 'reels', type: 'number', min: 1, required: true },
        { key: 'edge_trim_visual', label: 'Edge Trim & Telescoping Check', unit: '', type: 'select', options: ['OK', 'REJ'], required: true },
      ],
    },
  ];

  const insert = db.prepare(`
    INSERT OR IGNORE INTO inspection_configs (
      recorder_type, recorder_title, form_code, machine_category, frequency_minutes, sample_size, parameters_json, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'System')
  `);
  for (const c of configs) {
    insert.run(
      c.recorder_type,
      c.recorder_title,
      c.form_code,
      c.machine_category,
      c.frequency_minutes,
      c.sample_size,
      JSON.stringify(c.parameters)
    );
  }
}

function seedDemoReferenceDataIfEmpty(): void {
  const existingProducts = db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number };
  if (existingProducts.cnt > 0) return;

  const insertCustomer = db.prepare(`
    INSERT INTO customers (
      customer_code, customer_name, contact_person, email, phone, address, country,
      food_contact_std, packaging_req, labeling_req, quality_req, testing_req, special_instructions, status, is_demo, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 1, 'Demo Reference Seed')
  `);

  const c1 = insertCustomer.run(
    'CUST-EGY-001',
    'EGYFOOD (Demo Ref)',
    'Quality Assurance Dept.',
    'qa@egyfood.example',
    '+20 2 0000 0001',
    '10th of Ramadan Industrial Zone, Egypt',
    'Egypt',
    'EU 10/2011 · ES 6050/2007 · ES 7040/2020',
    'Connected bags in carton, Spout Last Out of Box, inner PE liner full wall coverage',
    'Box label + Pallet label with batch & sterilization indicator',
    'ISO 9001:2015 · ISO 22000:2018 · BRCGS · Zero insect/foreign matter tolerance',
    'Cross/Side/Spout seal strength ±10%, 1m free drop test, Hygiene test',
    'Verify manual carton tape edge sealing and full inner liner coverage prior to packing.',
  ).lastInsertRowid as number;

  const c2 = insertCustomer.run(
    'CUST-LAM-002',
    'LAMAR (Demo Ref)',
    'Incoming QC Lead',
    'incoming@lamar.example',
    '+20 3 0000 0002',
    'Alexandria Desert Road, Egypt',
    'Egypt',
    'EU 10/2011 · ES 7040/2020',
    'Separated bags in carton (600 Bags/Box)',
    'Standard GoodSeal carton barcode & batch sticker',
    'ISO 22000:2018 · Irradiated 1.5 Mrad verification',
    'EVOH/PE layer thickness ±7%, Seal strength ±10%, Drop & Hygiene PASS',
    'Store 5-32°C, 40-70% RH. Condition 48h at 20°C before filling if stored outside range.',
  ).lastInsertRowid as number;

  const c3 = insertCustomer.run(
    'CUST-OVO-003',
    'OVO (Demo Ref)',
    'Packaging QA Manager',
    'qa@ovo.example',
    '+20 2 0000 0003',
    'Sadat City, Egypt',
    'Egypt',
    'EU 10/2011 · Direct Food Contact',
    'Connected bags in carton, Spout First Out of Box',
    'Box label + Batch traceability label',
    'ISO 9001:2015 · BRCGS',
    '20 LT Aseptic Bags: Total thickness 200µ ±7%, Drop & Hygiene PASS',
    'Ensure filler spout leading orientation for automated web unwinding.',
  ).lastInsertRowid as number;

  const c4 = insertCustomer.run(
    'CUST-C3A-004',
    'Cairo 3-A Qoutoof (Demo Ref)',
    'Plant QA Supervisor',
    'qc@qoutoof.example',
    '+20 2 0000 0004',
    'Badr City, Egypt',
    'Egypt',
    'EU 10/2011 · Direct Food Contact',
    'Separated 220 LT Non-Aseptic Drum Bags in heavy-duty carton',
    'Carton label + Pallet heat-treatment stamp',
    'ISO 9001:2015 · ISO 22000:2018',
    'Film layer 90µ, Total 180µ ±7%, Length 156.5cm, Width 92cm',
    'Non-aseptic concentrate drum liner; verify 2-layer separation.',
  ).lastInsertRowid as number;

  const insertProduct = db.prepare(`
    INSERT INTO products (
      product_code, product_name, category, machine_type, customer_id,
      dimensions_json, material_structure, specs_json, revision_no, approval_status,
      approved_by, approved_at, is_demo, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Demo Reference Seed')
  `);

  const p1 = insertProduct.run(
    'BG05005',
    '5 LT Aseptic Bag (EVOH Barrier) [Demo]',
    'Bag',
    '4-Lane Bag Making',
    c1,
    JSON.stringify({
      length_cm: 38,
      width_cm: 31.2,
      st_cm: 6.5,
      ca_cm: 15.6,
      total_thickness_um: 240,
      sealing_width_mm: 8,
      tolerance_mm: 5,
      bag_weight_g: 30,
      fitment_weight_g: 40,
      layers: 4,
    }),
    'Outer Layer EVOH 70µ + Inner Layer PE 50µ (4-Layer Aseptic Co-ex)',
    JSON.stringify({
      outer_thickness_um: { target: 70, tol_pct: 7 },
      inner_thickness_um: { target: 50, tol_pct: 7 },
      total_thickness_um: { target: 240, min: 223.2, max: 256.8, tol_pct: 7 },
      internal_length_cm: { target: 38, min: 37.5, max: 38.5, tol_mm: 5 },
      internal_width_cm: { target: 31.2, min: 30.7, max: 31.7, tol_mm: 5 },
      spout_top_st_cm: { target: 6.5, min: 6.0, max: 7.0, tol_mm: 5 },
      spout_side_ca_cm: { target: 15.6, min: 15.1, max: 16.1, tol_mm: 5 },
      cross_seal_n: { target: 26, min: 23.4, max: 28.6, tol_pct: 10 },
      side_seal_n: { target: 25, min: 22.5, max: 27.5, tol_pct: 10 },
      fitment_seal_n: { target: 26, min: 23.4, max: 28.6, tol_pct: 10 },
      bag_weight_no_fitment_g: { target: 30, min: 27.9, max: 32.1, tol_pct: 7 },
      bag_weight_with_fitment_g: { target: 40, min: 37.2, max: 42.8, tol_pct: 7 },
    }),
    2,
    'Approved',
    'Eng. Sherif El Asheery',
    '2026-06-07',
  ).lastInsertRowid as number;

  const p2 = insertProduct.run(
    'NHB220026-S',
    '220 L Aseptic Drum Bag (PET.MET/EVOH/PE) [Demo]',
    'Bag',
    'Single-Lane Bag Making',
    c4,
    JSON.stringify({
      length_cm: 156.5,
      width_cm: 89.0,
      st_cm: 6.5,
      ca_cm: 44.5,
      total_thickness_um: 230,
      sealing_width_mm: 10,
      tolerance_mm: 7,
      bag_weight_g: 659,
      fitment_weight_g: 659,
      layers: 3,
    }),
    'Outer PET.MET 90µ-915mm / Medium EVOH 70µ-915mm / Inner PE 70µ-915mm · Tap GSC026 + Gland GSG026',
    JSON.stringify({
      total_thickness_um: { target: 230, min: 213.9, max: 246.1, tol_pct: 7 },
      internal_length_cm: { target: 156.5, min: 155.8, max: 157.2, tol_mm: 7 },
      internal_width_cm: { target: 89.0, min: 88.3, max: 89.7, tol_mm: 7 },
      spout_top_st_cm: { target: 6.5, min: 5.8, max: 7.2, tol_mm: 7 },
      spout_side_ca_cm: { target: 44.5, min: 43.8, max: 45.2, tol_mm: 7 },
      cross_seal_n: { target: 24, min: 21.6, max: 26.4, tol_pct: 10 },
      side_seal_n: { target: 22, min: 19.8, max: 24.2, tol_pct: 10 },
      fitment_seal_n: { target: 24, min: 21.6, max: 26.4, tol_pct: 10 },
      bag_weight_with_fitment_g: { target: 659, min: 593.1, max: 724.9, tol_pct: 10 },
    }),
    1,
    'Approved',
    'Eng. Sherif El Asheery',
    '2026-07-26',
  ).lastInsertRowid as number;

  const p3 = insertProduct.run(
    'PP020006',
    '20 LT Aseptic Bag (Connected Spout First) [Demo]',
    'Bag',
    'MAP Bag Making',
    c3,
    JSON.stringify({
      length_cm: 62,
      width_cm: 48,
      st_cm: 7.0,
      ca_cm: 24.0,
      total_thickness_um: 200,
      sealing_width_mm: 8,
      tolerance_mm: 5,
      bag_weight_g: 58,
      fitment_weight_g: 68,
      layers: 4,
    }),
    'Outer Layer PE 50µ + Inner Layer PE 50µ (4-Layer Connected)',
    JSON.stringify({
      total_thickness_um: { target: 200, min: 186, max: 214, tol_pct: 7 },
      internal_length_cm: { target: 62, min: 61.5, max: 62.5, tol_mm: 5 },
      internal_width_cm: { target: 48, min: 47.5, max: 48.5, tol_mm: 5 },
      spout_top_st_cm: { target: 7.0, min: 6.5, max: 7.5, tol_mm: 5 },
      spout_side_ca_cm: { target: 24.0, min: 23.5, max: 24.5, tol_mm: 5 },
      cross_seal_n: { target: 17, min: 15.3, max: 18.7, tol_pct: 10 },
      side_seal_n: { target: 16, min: 14.4, max: 17.6, tol_pct: 10 },
      fitment_seal_n: { target: 17, min: 15.3, max: 18.7, tol_pct: 10 },
    }),
    2,
    'Approved',
    'Eng. Mohamed Abd El Moaty',
    '2026-02-24',
  ).lastInsertRowid as number;

  const p4 = insertProduct.run(
    'MS100000-S',
    '100 L Open Top Barrier Bag (PET.MET 102µ) [Demo]',
    'Bag',
    'Single-Lane Bag Making',
    c2,
    JSON.stringify({
      length_cm: 78,
      width_cm: 89,
      st_cm: 0,
      ca_cm: 0,
      total_thickness_um: 102,
      sealing_width_mm: 10,
      tolerance_mm: 7,
      bag_weight_g: 143,
      fitment_weight_g: 143,
      layers: 1,
    }),
    'PET.MET 102µ-915mm (PE/Met-PET/PE Laminated Barrier)',
    JSON.stringify({
      total_thickness_um: { target: 102, min: 94.9, max: 109.1, tol_pct: 7 },
      internal_length_cm: { target: 78, min: 77.3, max: 78.7, tol_mm: 7 },
      internal_width_cm: { target: 89, min: 88.3, max: 89.7, tol_mm: 7 },
      cross_seal_n: { target: 22, min: 19.8, max: 24.2, tol_pct: 10 },
      side_seal_n: { target: 20, min: 18.0, max: 22.0, tol_pct: 10 },
    }),
    1,
    'Approved',
    'Eng. Sherif El Asheery',
    '2026-07-26',
  ).lastInsertRowid as number;

  const p5 = insertProduct.run(
    'AS13NB',
    'Polyethylene Packaging Film (50µ Food Grade) [Demo]',
    'Film',
    'Blown Film',
    c1,
    JSON.stringify({
      width_cm: 400,
      thickness_um: 50,
      tolerance_mm: 3,
      grammage: 19,
    }),
    'Multi-layer Food Grade LLDPE/LDPE Co-extruded Blown Film',
    JSON.stringify({
      width_cm: { target: 400, min: 399.7, max: 400.3, tol_mm: 3 },
      thickness_um: { target: 50, min: 47.5, max: 52.5, tol_pct: 5 },
      tensile_md_mpa: { target: 22, min: 19.8, max: 24.2, tol_pct: 10 },
      tensile_td_mpa: { target: 20, min: 18.0, max: 22.0, tol_pct: 10 },
      hs_st_n: { target: 32, min: 30, max: 45 },
      cof_ff: { target: 0.25, min: 0.2, max: 0.3 },
      grammage_gsm: { target: 19, min: 17.1, max: 20.9, tol_pct: 10 },
    }),
    1,
    'Approved',
    'Eng. A. Zidan',
    '2026-06-01',
  ).lastInsertRowid as number;

  const p6 = insertProduct.run(
    'BS220010',
    '220 LT Non Aseptic Drum Bag [Demo]',
    'Bag',
    'Single-Lane Bag Making',
    c4,
    JSON.stringify({
      length_cm: 156.5,
      width_cm: 92,
      st_cm: 6.5,
      ca_cm: 46,
      total_thickness_um: 180,
      sealing_width_mm: 10,
      tolerance_mm: 5,
      bag_weight_g: 255,
      fitment_weight_g: 270,
      layers: 2,
    }),
    '2-Layer PE Film (90µ each) + LLDPE/HDPE Spout',
    JSON.stringify({
      total_thickness_um: { target: 180, min: 167.4, max: 192.6, tol_pct: 7 },
      internal_length_cm: { target: 156.5, min: 156.0, max: 157.0, tol_mm: 5 },
      internal_width_cm: { target: 92, min: 91.5, max: 92.5, tol_mm: 5 },
      cross_seal_n: { target: 15, min: 13.5, max: 16.5, tol_pct: 10 },
      side_seal_n: { target: 13, min: 11.7, max: 14.3, tol_pct: 10 },
      fitment_seal_n: { target: 14, min: 12.6, max: 15.4, tol_pct: 10 },
    }),
    2,
    'Draft',
    null,
    null,
  ).lastInsertRowid as number;

  // Customer requirements revisions
  db.prepare(`
    INSERT INTO customer_requirements (
      customer_id, product_id, req_code, title, dimensional_tolerances, spec_summary, revision_no, status, approved_by, approved_at, is_demo, created_by
    ) VALUES
    (?, ?, 'CR-EGY-05', 'EGYFOOD 5LT Aseptic Connected Carton Spec', 'L: 380±5mm, W: 312±5mm, Thickness: 240µ ±7%', 'Connected bags, Spout Last Out of Box, EVOH 70µ + PE 50µ, Irradiated 1.5 Mrad', 2, 'Current Approved', 'Eng. Mohamed Abd El Moaty', '2026-04-12', 1, 'Demo Reference Seed'),
    (?, ?, 'CR-EGY-04', 'EGYFOOD 5LT Aseptic Carton Spec (Old Folding)', 'L: 380±5mm, W: 312±5mm', 'Superseded separated folding specification', 1, 'Obsolete', 'Eng. Mohamed Abd El Moaty', '2025-01-10', 1, 'Demo Reference Seed'),
    (?, ?, 'CR-LAM-01', 'LAMAR 5LT Separated Packing Spec', '600 Bags/Box, Seal strength ±10%', 'Separated folding, box gross weight control, heat-treated pallet', 1, 'Current Approved', 'Eng. Mohamed Abd El Moaty', '2026-04-12', 1, 'Demo Reference Seed')
  `).run(c1, p1, c1, p1, c2, p1);

  // Suppliers
  db.prepare(`
    INSERT INTO suppliers (supplier_code, supplier_name, material_type, contact_info, qualification_status, audit_score, notes, is_demo)
    VALUES
    ('SUP-AEA-01', 'AEA Packaging Cartons [Demo]', 'Corrugated Cartons & Auxiliaries', 'supply@aea-cartons.example', 'Conditional', 78, 'Subject of Internal NCR #5 regarding edge tape gap & weevil containment', 1),
    ('SUP-POL-02', 'Polymer Extrusion Co. [Demo]', 'LLDPE / EVOH Barrier Resins & Films', 'qc@polymer-ex.example', 'Approved', 94, 'ISO 22000 & EU 10/2011 certified film supplier', 1),
    ('SUP-FIT-03', 'GSC Fitments & Closures [Demo]', 'LLDPE/HDPE Spouts, Taps & Glands', 'qa@gsc-fitments.example', 'Approved', 96, 'Supplies GSC026 taps and GSG026 glands', 1)
  `).run();

  // Hourly / Batch Inspections (connecting Single-Lane, 4-Lane, Blown Film, Raw Material, Slitter, Dispatch)
  const insertInsp = db.prepare(`
    INSERT INTO inspections (
      record_no, recorder_type, inspection_date, shift, machine_name, product_id, product_code, product_name,
      customer_id, customer_name, work_order, batch_no, po_no, supplier_name, inspector_name, production_officer,
      sample_size, measurements_json, overall_result, status, remarks, approved_by, approved_at, is_demo, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Demo Reference Seed')
  `);

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);

  const insp1Id = insertInsp.run(
    'INS-2026-0001',
    'raw_material',
    twoDaysAgo,
    'Shift A',
    'Incoming Dock 1',
    p5,
    'AS13NB',
    'Polyethylene Packaging Film (50µ Food Grade) [Demo]',
    c1,
    'EGYFOOD (Demo Ref)',
    'WO-721',
    'RM-PE-2601',
    'PO-4410',
    'Polymer Extrusion Co. [Demo]',
    'Eng. A. Zidan',
    'Warehouse Receiving',
    3,
    JSON.stringify({
      material_packing: 'OK',
      colour_check: 'OK',
      layers_alignment: 'OK',
      contamination_free: 'OK',
      odour_check: 'OK',
      joint_check: 'OK',
      thickness_um: 50.2,
      width_cm: 400.1,
      treatment_dyn: 40,
      tensile_md: 22.1,
      tensile_td: 20.3,
      elongation_md: 883,
      cof_ut: 0.24,
      ist_c: 112,
      seal_strength_n: 33.4,
      bond_strength_n: 3.4,
      supplier_coa_match: 'Approved',
      subgroups: [
        { time: '09:00', thickness_um: 50.1 },
        { time: '09:15', thickness_um: 50.4 },
        { time: '09:30', thickness_um: 50.0 },
      ],
    }),
    'PASS',
    'Approved',
    'Matches supplier TDS & COA within tolerance.',
    'Eng. Mohamed Abd El Moaty',
    twoDaysAgo,
  ).lastInsertRowid as number;

  const insp2Id = insertInsp.run(
    'INS-2026-0002',
    'four_lane',
    yesterday,
    'Shift A',
    '4-Lane Machine #01',
    p1,
    'BG05005',
    '5 LT Aseptic Bag (EVOH Barrier) [Demo]',
    c1,
    'EGYFOOD (Demo Ref)',
    'WO-970',
    '3203',
    null,
    null,
    'Eng. Muhammed Alaa',
    'Eng. Adel Fawzy',
    4,
    JSON.stringify({
      layer_alignment: 'OK',
      side_cross_seal_visual: 'OK',
      cut_position: 'OK',
      fitment_sealing: 'OK',
      internal_length_cm: 38.05,
      internal_width_cm: 31.22,
      spout_top_st_cm: 6.52,
      spout_side_ca_cm: 15.61,
      total_thickness_um: 240.8,
      label_comply: 'Comply',
      machine_set_param: 'Applicable',
      fitment_seal_n: 26.2,
      side_seal_n: 25.1,
      cross_seal_n: 26.4,
      bag_pressure_bar: 0.65,
      drop_test: 'PASS',
      subgroups: [
        { time: '08:00', internal_length_cm: 38.02, internal_width_cm: 31.20, total_thickness_um: 240.2, cross_seal_n: 26.1, side_seal_n: 25.0, fitment_seal_n: 26.0 },
        { time: '09:00', internal_length_cm: 38.08, internal_width_cm: 31.24, total_thickness_um: 241.5, cross_seal_n: 26.5, side_seal_n: 25.3, fitment_seal_n: 26.4 },
        { time: '10:00', internal_length_cm: 37.98, internal_width_cm: 31.18, total_thickness_um: 239.8, cross_seal_n: 26.0, side_seal_n: 24.8, fitment_seal_n: 26.1 },
        { time: '11:00', internal_length_cm: 38.10, internal_width_cm: 31.26, total_thickness_um: 241.7, cross_seal_n: 26.9, side_seal_n: 25.4, fitment_seal_n: 26.3 },
      ],
    }),
    'PASS',
    'Approved',
    'All CCP seal strengths and dimensions nominal.',
    'Eng. Mohamed Abd El Moaty',
    yesterday,
  ).lastInsertRowid as number;

  insertInsp.run(
    'INS-2026-0003',
    'four_lane',
    today,
    'Shift B',
    '4-Lane Machine #01',
    p1,
    'BG05005',
    '5 LT Aseptic Bag (EVOH Barrier) [Demo]',
    c1,
    'EGYFOOD (Demo Ref)',
    'WO-970',
    '3205',
    null,
    null,
    'Eng. Muhammed Alaa',
    'Eng. Adel Fawzy',
    4,
    JSON.stringify({
      layer_alignment: 'OK',
      side_cross_seal_visual: 'OK',
      cut_position: 'OK',
      fitment_sealing: 'OK',
      internal_length_cm: 38.12,
      internal_width_cm: 31.25,
      spout_top_st_cm: 6.48,
      spout_side_ca_cm: 15.58,
      total_thickness_um: 242.1,
      label_comply: 'Comply',
      machine_set_param: 'Applicable',
      fitment_seal_n: 25.8,
      side_seal_n: 24.9,
      cross_seal_n: 25.9,
      bag_pressure_bar: 0.65,
      drop_test: 'PASS',
      subgroups: [
        { time: '14:00', internal_length_cm: 38.14, internal_width_cm: 31.28, total_thickness_um: 242.4, cross_seal_n: 25.7, side_seal_n: 24.7, fitment_seal_n: 25.5 },
        { time: '15:00', internal_length_cm: 38.09, internal_width_cm: 31.22, total_thickness_um: 241.8, cross_seal_n: 26.1, side_seal_n: 25.1, fitment_seal_n: 26.0 },
        { time: '16:00', internal_length_cm: 38.16, internal_width_cm: 31.30, total_thickness_um: 243.0, cross_seal_n: 25.6, side_seal_n: 24.8, fitment_seal_n: 25.8 },
        { time: '17:00', internal_length_cm: 38.08, internal_width_cm: 31.20, total_thickness_um: 241.2, cross_seal_n: 26.2, side_seal_n: 25.0, fitment_seal_n: 25.9 },
      ],
    }),
    'PASS',
    'Submitted',
    'Hourly checks completed for Shift B.',
    null,
    null,
  );

  insertInsp.run(
    'INS-2026-0004',
    'single_lane',
    today,
    'Shift A',
    'Single-Lane Machine #02',
    p2,
    'NHB220026-S',
    '220 L Aseptic Drum Bag (PET.MET/EVOH/PE) [Demo]',
    c4,
    'Cairo 3-A Qoutoof (Demo Ref)',
    'WO-1042',
    '1681',
    null,
    null,
    'Eng. Ahmad Hussein',
    'Eng. Adel Fawzy',
    4,
    JSON.stringify({
      layer_alignment: 'OK',
      side_cross_seal_visual: 'OK',
      cut_position: 'OK',
      fitment_sealing: 'OK',
      internal_length_cm: 156.6,
      internal_width_cm: 89.1,
      spout_top_st_cm: 6.55,
      spout_side_ca_cm: 44.52,
      total_thickness_um: 231.4,
      label_comply: 'Comply',
      machine_set_param: 'Applicable',
      fitment_seal_n: 24.3,
      side_seal_n: 22.4,
      cross_seal_n: 24.5,
      bag_pressure_bar: 0.70,
      drop_test: 'PASS',
      subgroups: [
        { time: '08:00', internal_length_cm: 156.5, internal_width_cm: 89.0, total_thickness_um: 230.5, cross_seal_n: 24.4, side_seal_n: 22.1 },
        { time: '09:00', internal_length_cm: 156.7, internal_width_cm: 89.2, total_thickness_um: 232.0, cross_seal_n: 24.8, side_seal_n: 22.6 },
        { time: '10:00', internal_length_cm: 156.6, internal_width_cm: 89.1, total_thickness_um: 231.2, cross_seal_n: 24.2, side_seal_n: 22.3 },
        { time: '11:00', internal_length_cm: 156.6, internal_width_cm: 89.1, total_thickness_um: 231.9, cross_seal_n: 24.6, side_seal_n: 22.6 },
      ],
    }),
    'PASS',
    'Approved',
    'Approved for drum bag palletization.',
    'Eng. Mohamed Abd El Moaty',
    today,
  );

  insertInsp.run(
    'INS-2026-0005',
    'blown_film',
    today,
    'Shift A',
    'Blown Film Line #01',
    p5,
    'AS13NB',
    'Polyethylene Packaging Film (50µ Food Grade) [Demo]',
    c1,
    'EGYFOOD (Demo Ref)',
    'WO-721',
    'BF-721-A',
    null,
    null,
    'Eng. A. Zidan',
    'Production Shift Lead',
    3,
    JSON.stringify({
      width_cm: 400.1,
      thickness_um: 50.4,
      opacity_pct: 12,
      treatment_side: 'In (≥38 dyn)',
      grammage_gsm: 19.1,
      two_sigma_pct: 4.2,
      tensile_md_mpa: 22.3,
      tensile_td_mpa: 20.1,
      elongation_md_pct: 883,
      elongation_td_pct: 885,
      cof_ff: 0.24,
      cof_fm: 0.26,
      cof_tr_tr: 0.22,
      cof_tr_metal: 0.25,
      ist_c: 112,
      hs_st_n: 33.2,
      film_bom: 'APP',
      subgroups: [
        { time: '08:30', width_cm: 400.0, thickness_um: 50.2, hs_st_n: 33.0 },
        { time: '09:30', width_cm: 400.2, thickness_um: 50.6, hs_st_n: 33.5 },
        { time: '10:30', width_cm: 400.1, thickness_um: 50.4, hs_st_n: 33.1 },
      ],
    }),
    'PASS',
    'Approved',
    'Blown film logbook F-12/26 verified.',
    'Eng. Mohamed Abd El Moaty',
    today,
  );

  insertInsp.run(
    'INS-2026-0006',
    'dispatch',
    today,
    'Shift A',
    'Loading Bay 2',
    p1,
    'BG05005',
    '5 LT Aseptic Bag (EVOH Barrier) [Demo]',
    c1,
    'EGYFOOD (Demo Ref)',
    'WO-970',
    '3203',
    null,
    null,
    'Eng. Muhammed Alaa',
    'Logistics Officer',
    1,
    JSON.stringify({
      vehicle_plate: 'TRK-8412-EG',
      exterior_clean: 'OK',
      interior_clean: 'OK',
      pest_check: 'Clear',
      vehicle_box_integrity: 'OK',
      carton_integrity: 'OK',
      label_accuracy: 'OK',
      pallet_load_qty: 1450,
      sterilization_indicator: 'Red (Irradiated)',
    }),
    'PASS',
    'Approved',
    'Truck clean, free of odors/grease, sterilization dot Red verified.',
    'Eng. Mohamed Abd El Moaty',
    today,
  );

  // NCRs (including reference Internal NCR #5 from F-17/01 + active internal & external NCRs)
  db.prepare(`
    INSERT INTO ncrs (
      ncr_no, ncr_type, ncr_date, source, department, reference_spec,
      product_id, product_code, product_name, customer_id, customer_name, batch_no, machine_name, supplier_name,
      defect_classification, quantity_affected, unit, problem_description, immediate_correction,
      root_cause_analysis, investigator_name, investigation_date, corrective_action, preventive_action,
      responsible_person, target_date, verification_results, verified_by, closure_date, status, is_demo, created_by
    ) VALUES
    (
      'NCR-INT-2026-005', 'Internal', '2026-10-26', 'Incoming Packaging Inspection', 'Quality', 'ISO9001-22000',
      ?, 'BG05005', '5 LT Aseptic Bag (EVOH Barrier) [Demo]', ?, 'EGYFOOD (Demo Ref)', '3203', 'Packing Line', 'AEA Packaging Cartons [Demo]',
      'Foreign Matter / Pest Contamination', 12, 'Cartons',
      'While inspecting cartons received from AEA, discovered a live insect (weevil) attached to the edge of one carton, trapped in the gap between the carton and scotch tape.',
      'Quarantined affected carton lot and inspected 100% of remaining stock in staging.',
      '1. Improper Carton Sealing: carton edges not sealed tightly leaving gaps. 2. Insufficient Inner Liner Coverage leaving friction/debris risk.',
      'Eng. Ahmad Hasheesh', '2026-10-26',
      '1. Instruct operators to manually apply and firmly tighten adhesive tape along carton edges. 2. Cut inner liner to full carton coverage size.',
      'Update carton receiving checklist and supplier pest-control audit.',
      'Eng. Adel Fawzy', '2026-10-27',
      'Finished — manual sealing and full inner liner sizing verified on 3 consecutive batches.',
      'Eng. Mohamed Abd El Moaty', '2026-10-28', 'Closed', 1, 'Demo Reference Seed'
    ),
    (
      'NCR-INT-2026-006', 'Internal', ?, 'In-Process Hourly Check', 'Production', 'ISO9001-22000',
      ?, 'NHB220026-S', '220 L Aseptic Drum Bag (PET.MET/EVOH/PE) [Demo]', ?, 'Cairo 3-A Qoutoof (Demo Ref)', '1682', 'Single-Lane Machine #01', null,
      'Seal Strength Deviation', 180, 'PCS',
      'Cross seal strength dropped to 19.2 N/15mm (below 21.6 N LSL) during temperature controller fluctuation.',
      'Machine paused, batch 1682 placed on QC Hold.',
      'Heater bar thermocouple calibration drift detected on jaw #2.',
      'Eng. Ahmad Hussein', ?,
      'Replace thermocouple and recalibrate sealing jaw temperature controller.',
      'Add pre-shift jaw temperature verification step to F-12/03 startup check.',
      'Maintenance & QC Lead', ?,
      null, null, null, 'Action in Progress', 1, 'Demo Reference Seed'
    ),
    (
      'NCR-CUS-2026-002', 'Customer Complaint', ?, 'Customer Complaint', 'Customer Quality', 'ISO9001-22000',
      ?, 'PP020006', '20 LT Aseptic Bag (Connected Spout First) [Demo]', ?, 'OVO (Demo Ref)', '2916', 'MAP Bag Machine #01', null,
      'Carton Folding Orientation', 240, 'PCS',
      'Customer reported 4 cartons had spout trailing instead of Spout First Out of Box.',
      'Issued immediate sorting instruction and alerted packing team.',
      null, null, null, null, null,
      'Packing Supervisor', ?,
      null, null, null, 'Under Investigation', 1, 'Demo Reference Seed'
    ),
    (
      'NCR-SUP-2026-001', 'Supplier', ?, 'Supplier Incoming Material (Carton / Resin / Pallets)', 'Incoming QC', 'ISO9001-22000',
      ?, 'BG05005', '5 LT Aseptic Bag (EVOH Barrier) [Demo]', null, '', 'SUP-LOT-442', 'Receiving Dock', 'AEA Packaging Cartons [Demo]',
      'Pallet / Carton Edge Moisture & Tape Adhesion', 45, 'Cartons',
      'Incoming corrugated carton bundle showed soft edge crush and weak BOPP packing tape adhesion on outer flap.',
      'Quarantined 45 affected cartons on Hold Rack B pending supplier sorting.',
      'High storage humidity at supplier warehouse prior to dispatch.',
      'Eng. A. Zidan', ?,
      'Supplier to supply replacement batch with moisture barrier wrap and COA.',
      'Add carton edge-crush & moisture spot check to F-12/17.',
      'Supplier QA & Incoming QC', ?,
      null, null, null, 'Open', 1, 'Demo Reference Seed'
    )
  `).run(
    p1, c1,
    today, p2, c4, today, yesterday,
    yesterday, p3, c3, today,
    yesterday, p1, yesterday, today
  );

  // Samples
  db.prepare(`
    INSERT INTO samples (
      sample_no, customer_id, customer_name, product_id, product_code, product_name,
      description, specifications, quantity, prep_date, prep_employee, dispatch_date, courier, tracking_no,
      status, customer_feedback, customer_comments, follow_up_actions, final_approval_date, history_json, is_demo, created_by
    ) VALUES
    (
      'SMP-2026-001', ?, 'EGYFOOD (Demo Ref)', ?, 'BG05005', '5 LT Aseptic Bag (EVOH Barrier) [Demo]',
      'Connected 5 LT Aseptic EVOH bags for filling line trial', 'Total 240µ ±7%, Connected Spout Last Out', '50 PCS', ?, 'Eng. Muhammed Alaa', ?, 'DHL Express', 'DHL-9948210',
      'Awaiting Feedback', null, 'Line trial scheduled for Thursday', 'Follow up with EGYFOOD QA after trial', null,
      ?, 1, 'Demo Reference Seed'
    ),
    (
      'SMP-2026-002', ?, 'LAMAR (Demo Ref)', ?, 'MS100000-S', '100 L Open Top Barrier Bag (PET.MET 102µ) [Demo]',
      'Open-top PET.MET 102µ trial batch', '780 x 890 mm, ±7 mm tolerance', '25 PCS', ?, 'Eng. Ahmad Hasheesh', ?, 'Aramex', 'ARX-552104',
      'Approved', 'Approved', 'Drop test & heat seal performance accepted by LAMAR plant.', 'Proceed with commercial PO', ?,
      ?, 1, 'Demo Reference Seed'
    )
  `).run(
    c1, p1, twoDaysAgo, yesterday,
    JSON.stringify([
      { date: twoDaysAgo, status: 'Being Prepared', note: 'Prepared 50 pcs sample from WO-970', by: 'Eng. Muhammed Alaa' },
      { date: yesterday, status: 'Dispatched', note: 'Dispatched via DHL Express DHL-9948210', by: 'Eng. Muhammed Alaa' },
      { date: today, status: 'Awaiting Feedback', note: 'Delivered to customer site; awaiting line trial report', by: 'Eng. Muhammed Alaa' },
    ]),
    c2, p4, twoDaysAgo, twoDaysAgo, today,
    JSON.stringify([
      { date: twoDaysAgo, status: 'Being Prepared', note: 'Prepared 25 pcs open-top samples', by: 'Eng. Ahmad Hasheesh' },
      { date: today, status: 'Approved', note: 'Customer approved trial samples', by: 'Eng. Ahmad Hasheesh' },
    ])
  );

  // COAs (linked to inspections!)
  db.prepare(`
    INSERT INTO coas (
      coa_no, revision_no, coa_template, customer_id, customer_name, product_id, product_code, product_name,
      work_order, batch_no, mfg_date, dispatch_date, inspection_id, test_results_json, folding_method,
      overall_result, status, locked, prepared_by, approved_by, approved_at, is_demo, created_by
    ) VALUES
    (
      'COA-2026-0001', 1, 'bag_2layer_conn_last', ?, 'EGYFOOD (Demo Ref)', ?, 'BG05005', '5 LT Aseptic Bag (EVOH Barrier) [Demo]',
      'WO-970', '3203', ?, ?, ?, ?, 'Connected - Spout Last Out Of Box',
      'PASS', 'Approved', 1, 'Eng. Muhammed Alaa', 'Eng. Mohamed Abd El Moaty', ?, 1, 'Demo Reference Seed'
    ),
    (
      'COA-2026-0002', 1, 'film_f12_27', ?, 'EGYFOOD (Demo Ref)', ?, 'AS13NB', 'Polyethylene Packaging Film (50µ Food Grade) [Demo]',
      'WO-721', 'RM-PE-2601', ?, ?, ?, ?, 'Roll',
      'PASS', 'Pending Approval', 0, 'Eng. A. Zidan', null, null, 1, 'Demo Reference Seed'
    )
  `).run(
    c1, p1, yesterday, today, insp2Id,
    JSON.stringify([
      { property: 'Outer Layer EVOH', unit: 'micron', tolerance: '± 7 %', min: 65.1, max: 74.9, actual: 70.2, result: 'PASS' },
      { property: 'Inner Layer PE', unit: 'micron', tolerance: '± 7 %', min: 46.5, max: 53.5, actual: 50.1, result: 'PASS' },
      { property: 'Total Bag Thickness', unit: 'micron', tolerance: '± 7 %', min: 223.2, max: 256.8, actual: 240.8, result: 'PASS' },
      { property: 'Internal Length (L)', unit: 'cm', tolerance: '± 5 mm', min: 37.5, max: 38.5, actual: 38.05, result: 'PASS' },
      { property: 'Internal Width (W)', unit: 'cm', tolerance: '± 5 mm', min: 30.7, max: 31.7, actual: 31.22, result: 'PASS' },
      { property: 'Spout to top seal (ST)', unit: 'cm', tolerance: '± 5 mm', min: 6.0, max: 7.0, actual: 6.52, result: 'PASS' },
      { property: 'Spout to side seal (CA)', unit: 'cm', tolerance: '± 5 mm', min: 15.1, max: 16.1, actual: 15.61, result: 'PASS' },
      { property: 'Cross Seal Strength', unit: 'N/15mm', tolerance: '± 10 %', min: 23.4, max: 28.6, actual: 26.4, result: 'PASS' },
      { property: 'Side Seal Strength', unit: 'N/15mm', tolerance: '± 10 %', min: 22.5, max: 27.5, actual: 25.1, result: 'PASS' },
      { property: 'Spout Seal Strength', unit: 'N/15mm', tolerance: '± 10 %', min: 23.4, max: 28.6, actual: 26.2, result: 'PASS' },
      { property: 'Drop Test', unit: '1m free drop', tolerance: 'Manual Test', actual: 'PASS', result: 'PASS' },
      { property: 'Hygiene Test', unit: 'Visual/Swab', tolerance: 'Zero defects', actual: 'PASS', result: 'PASS' },
    ]),
    today,
    c1, p5, twoDaysAgo, today, insp1Id,
    JSON.stringify([
      { property: 'Width', unit: 'cm', tolerance: '± 3 mm', min: 399.7, max: 400.3, actual: 400.1, result: 'PASS' },
      { property: 'Thickness', unit: 'µ', tolerance: '± 5 %', min: 47.5, max: 52.5, actual: 50.2, result: 'PASS' },
      { property: 'Tensile Strength MD', unit: 'MPa', tolerance: '± 10 %', min: 19.8, max: 24.2, actual: 22.1, result: 'PASS' },
      { property: 'Tensile Strength TD', unit: 'MPa', tolerance: '± 10 %', min: 18.0, max: 22.0, actual: 20.3, result: 'PASS' },
      { property: 'Sealing Strength @ 120°C', unit: 'N', tolerance: '≥ 30', min: 30, max: null, actual: 33.4, result: 'PASS' },
      { property: 'C.O.F (F:F)', unit: 'ratio', tolerance: '0.2 - 0.3', min: 0.2, max: 0.3, actual: 0.24, result: 'PASS' },
    ])
  );

  // Lab Tests
  const nextMonth = new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10);
  const pastDue = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO lab_tests (
      test_no, test_name, test_category, product_id, product_code, product_name, batch_no, sample_ref,
      test_date, test_method, results_summary, measured_value, unit, limit_min, limit_max, result,
      tested_by, reviewed_by, next_due_date, is_demo, created_by
    ) VALUES
    ('LAB-2026-0001', 'Overall Food-Contact Migration', 'Food Contact', ?, 'BG05005', '5 LT Aseptic Bag (EVOH Barrier) [Demo]', '3203', 'SMP-2026-001', ?, 'EU 10/2011 & ES 7040/2020', 'Overall migration 1.8 mg/dm² (Limit ≤ 10 mg/dm²)', 1.8, 'mg/dm²', 0, 10, 'PASS', 'Lab Specialist', 'Eng. Mohamed Abd El Moaty', ?, 1, 'Demo Reference Seed'),
    ('LAB-2026-0002', 'OTR Oxygen Barrier Measurement', 'Physical', ?, 'NHB220026-S', '220 L Aseptic Drum Bag (PET.MET/EVOH/PE) [Demo]', '1681', null, ?, 'ASTM D3985 (@25°C & 75% RH)', '0.42 cc/m²/day (Limit ≤ 0.60)', 0.42, 'cc/m²/day', 0, 0.6, 'PASS', 'Lab Specialist', 'Eng. Sherif El Asheery', ?, 1, 'Demo Reference Seed'),
    ('LAB-2026-0003', 'COF (Tr./Tr.)', 'Physical', ?, 'AS13NB', 'Polyethylene Packaging Film (50µ Food Grade) [Demo]', 'BF-721-A', null, ?, 'ASTM D1894', 'Treated/Treated COF 0.22 (Limit ≤ 0.35)', 0.22, 'ratio', 0, 0.35, 'PASS', 'Lab Specialist', 'Eng. Mohamed Abd El Moaty', ?, 1, 'Demo Reference Seed'),
    ('LAB-2026-0004', 'COF (Tr./Metal)', 'Physical', ?, 'AS13NB', 'Polyethylene Packaging Film (50µ Food Grade) [Demo]', 'BF-721-A', null, ?, 'ASTM D1894', 'Treated/Metal COF 0.25 (Limit ≤ 0.35)', 0.25, 'ratio', 0, 0.35, 'PASS', 'Lab Specialist', 'Eng. Mohamed Abd El Moaty', ?, 1, 'Demo Reference Seed')
  `).run(p1, yesterday, nextMonth, p2, twoDaysAgo, pastDue, p5, yesterday, nextMonth, p5, today, nextMonth);

  // Courses & Educational Library Seed
  db.prepare(`
    INSERT INTO courses (
      title, entry_type, category, author, summary, content_body, tags, is_demo, created_by
    ) VALUES
    (
      'CCP Seal Integrity & Single-Lane Bag Making Standard Operating Guide',
      'Course',
      'Bag Making',
      'GoodSeal Quality Engineering',
      'Comprehensive training guide covering Gland, Cross, Side A, and Side B sealing temperatures, dwell times, and ±10% tensile strength tolerances (ASTM F88).',
      '1. Objective: Ensure every aseptic and barrier bag produced on Single-Lane lines meets Critical Control Point (CCP) sealing parameters.\n2. Temperature & Time Control: Verify upper/lower jaw temperatures against the Single-Lane CCP specification sheet prior to production release.\n3. Peel & Seal Strength Testing: Cut 15 mm strips from Side, Cross, and Gland/Spout seals and test on the Universal Tensile Tester. Acceptable range is Target ±10%.\n4. Containment: Any reading outside ±10% triggers immediate machine adjustment and batch quarantine per F-17/01.',
      'CCP, Single-Lane, ASTM F88, Sealing',
      1,
      'Demo Reference Seed'
    ),
    (
      'Coefficient of Friction (COF) Testing for Treated & Untreated Polyolefin Films',
      'Article',
      'Laboratory Testing',
      'GoodSeal Lab Team',
      'Technical reference on ASTM D1894 static/kinetic COF measurement across Film/Film (F:F), Film/Metal (F:M), Treated/Treated (Tr./Tr.), and Treated/Metal (Tr./Metal) surfaces.',
      'Surface corona treatment modifies surface energy (≥ 38 dyn/cm) and alters slip migration behavior.\nMeasuring both untreated and treated sides (Tr./Tr. and Tr./Metal) ensures consistent unwinding on high-speed slitter and form-fill-seal bag making machines.\nCondition specimens at 23±2°C and 50±5% RH before testing per ASTM D1894.',
      'COF, ASTM D1894, Corona Treatment, Film',
      1,
      'Demo Reference Seed'
    )
  `).run();

  // Controlled Documents
  db.prepare(`
    INSERT INTO controlled_documents (
      doc_no, title, category, revision_no, issue_date, prepared_by, reviewed_by, approved_by, status, notes, is_demo, created_by
    ) VALUES
    ('F-12/01', 'Raw Material Quality Check List', 'Inspection forms', 2, '2025-08-15', 'Eng. Ahmad Hasheesh', 'Eng. Mohamed Abd El Moaty', 'Eng. Sherif El Asheery', 'Approved', 'Standard incoming film & resin checklist.', 1, 'Demo Reference Seed'),
    ('F-12/03', 'Final Product Quality Logbook (Bags)', 'Inspection forms', 2, '2025-08-15', 'Eng. Ahmad Hasheesh', 'Eng. Mohamed Abd El Moaty', 'Eng. Sherif El Asheery', 'Approved', 'Hourly bag making inspection logbook including CCP seal checks.', 1, 'Demo Reference Seed'),
    ('F-12/04', 'Certificate of Analysis (Bag Template)', 'TDS documents', 2, '2025-08-15', 'Eng. Muhammed Alaa', 'Eng. Mohamed Abd El Moaty', 'Eng. Sherif El Asheery', 'Approved', 'Official GoodSeal Bag COA template.', 1, 'Demo Reference Seed'),
    ('F-17/01', 'Non-Conformance Report Procedure & Form', 'Quality procedures', 2, '2025-08-15', 'Eng. Ahmad Hasheesh', 'Eng. Mohamed Abd El Moaty', 'Eng. Sherif El Asheery', 'Approved', 'ISO 9001:2015 & ISO 22000:2018 NCR control form.', 1, 'Demo Reference Seed'),
    ('F-12/03-R1', 'Final Product Quality Logbook (Rev 01)', 'Inspection forms', 1, '2024-01-10', 'QC Team', 'QC Manager', 'Quality General Manager', 'Obsolete', 'Superseded by Issue No. 02.', 1, 'Demo Reference Seed')
  `).run();

  // Holds
  db.prepare(`
    INSERT INTO holds (
      hold_no, product_id, product_code, product_name, batch_no, quantity, unit, reason, source_type, source_ref, status, placed_by, is_demo
    ) VALUES
    ('HLD-2026-001', ?, 'NHB220026-S', '220 L Aseptic Drum Bag (PET.MET/EVOH/PE) [Demo]', '1682', 180, 'PCS', 'Cross seal strength below 21.6 N/15mm limit during jaw #2 thermocouple drift.', 'NCR', 'NCR-INT-2026-006', 'On Hold', 'Eng. Ahmad Hussein', 1)
  `).run(p2);

  // Calibrations
  const in10Days = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const in180Days = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
  const overdue5Days = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO calibrations (
      equipment_id, equipment_name, serial_no, location, calibration_freq_days, last_cal_date, next_cal_date, certificate_no, status, calibrated_by, notes, is_demo
    ) VALUES
    ('CAL-TEN-01', 'Universal Tensile & Seal Strength Tester', 'UTM-4420-GS', 'QC Laboratory', 365, '2025-12-05', ?, 'CERT-LAB-2025-88', 'Due Soon', 'NIS Metrology Lab', 'Load cell 500N annual calibration due within 14 days.', 1),
    ('CAL-MIC-02', 'Digital Film Thickness Micrometer (0.1µm)', 'MIT-8821-02', 'QC Laboratory', 180, '2026-06-01', ?, 'CERT-MIC-2026-14', 'Valid', 'NIS Metrology Lab', 'Traceable gauge blocks verified.', 1),
    ('CAL-SCL-03', 'Precision Analytical Bag Weight Balance', 'OHA-3109-GS', 'Bag Making Hall', 180, '2026-05-15', ?, 'CERT-BAL-2026-09', 'Overdue', 'Internal / External', 'Overdue calibration — schedule immediately.', 1)
  `).run(in10Days, in180Days, overdue5Days);

  // Shift Handovers
  db.prepare(`
    INSERT INTO shift_handovers (
      handover_date, shift, outgoing_officer, incoming_officer, machine_status_summary, open_issues, pending_tests, notes, acknowledged, is_demo, created_by
    ) VALUES
    (?, 'Shift A', 'Eng. Muhammed Alaa', 'Eng. Ahmad Hussein', '4-Lane #01 running BG05005 (nominal). Single-Lane #02 running NHB220026-S.', 'Batch 1682 on Hold pending thermocouple calibration.', 'Complete Shift B hourly checks on WO-970.', 'Verify inner carton liner dimensions on Packing Line 2.', 1, 1, 'Demo Reference Seed')
  `).run(today);

  // Training Records
  db.prepare(`
    INSERT INTO training_records (
      employee_name, employee_role, topic, standard_ref, training_date, trainer, assessment_score, expiry_date, status, is_demo, created_by
    ) VALUES
    ('Eng. Muhammed Alaa', 'QC Engineer', 'Aseptic Bag CCP Seal Strength & Drop Testing', 'ISO 22000:2018 / F-12/03', '2026-03-15', 'Eng. Mohamed Abd El Moaty', 96, '2027-03-15', 'Completed', 1, 'Demo Reference Seed'),
    ('Eng. Ahmad Hussein', 'QC Engineer', 'SPC Control Charts & Non-Conformance RCA', 'ISO 9001:2015', '2026-04-20', 'Eng. Sherif El Asheery', 94, '2027-04-20', 'Completed', 1, 'Demo Reference Seed')
  `).run();

  // Audit Preparation Checklist
  db.prepare(`
    INSERT INTO audit_checklists (
      audit_name, standard, scheduled_date, auditor, clauses_json, readiness_pct, status, is_demo, created_by
    ) VALUES
    (
      'Annual BRCGS & ISO 22000 Surveillance Audit [Demo]', 'BRCGS', ?, 'External Certification Body',
      ?, 80, 'In Progress', 1, 'Demo Reference Seed'
    )
  `).run(
    in10Days,
    JSON.stringify([
      { id: 1, clause: 'Clause 3.5 — Supplier Approval & Raw Material QC (F-12/01)', owner: 'Eng. A. Zidan', status: 'Ready', evidence: 'Raw Material Checklists & Supplier List' },
      { id: 2, clause: 'Clause 3.7 — Corrective & Preventive Action (F-17/01)', owner: 'Eng. Ahmad Hasheesh', status: 'Ready', evidence: 'NCR-INT-2026-005 closed with verification' },
      { id: 3, clause: 'Clause 3.9 — Full Batch Traceability (F-19/05)', owner: 'Eng. Muhammed Alaa', status: 'Ready', evidence: 'Linked RM -> Production -> COA -> Dispatch' },
      { id: 4, clause: 'Clause 6.4 — Calibration of Measuring Equipment', owner: 'Lab Lead', status: 'Action Required', evidence: 'CAL-SCL-03 balance calibration overdue' },
      { id: 5, clause: 'Clause 5.6 — Product Inspection & Release Controls', owner: 'Eng. Mohamed Abd El Moaty', status: 'Ready', evidence: 'Digital logbooks F-12/03 & F-12/26 active' },
    ])
  );
}

function seedBagTdsCatalog(): void {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const findExisting = db.prepare('SELECT id, created_by FROM products WHERE UPPER(product_code) = UPPER(?)');
  const insertProduct = db.prepare(`
    INSERT INTO products (
      product_code, product_name, category, machine_type, customer_id,
      dimensions_json, material_structure, specs_json,
      tds_file_path, tds_file_name, revision_no, approval_status,
      approved_by, approved_at, is_demo, created_by
    ) VALUES (?, ?, 'Bag', 'Single-Lane & 4-Lane Bag Making', NULL, ?, ?, ?, ?, ?, 1, 'Approved', 'Eng. Sherif El Asheery', ?, 0, 'Bag TDS Seed')
  `);
  const insertRevision = db.prepare(`
    INSERT INTO product_revisions (
      product_id, revision_no, snapshot_json, tds_file_path, tds_file_name, change_notes, edited_by, approved_by
    ) VALUES (?, 1, ?, ?, ?, 'Official Bag TDS imported (Single-Lane & 4-Lane)', 'Bag TDS Seed', 'Eng. Sherif El Asheery')
  `);
  const updateSeeded = db.prepare(`
    UPDATE products
    SET product_name = ?,
        category = 'Bag',
        machine_type = 'Single-Lane & 4-Lane Bag Making',
        dimensions_json = ?,
        material_structure = ?,
        specs_json = ?,
        tds_file_path = ?,
        tds_file_name = ?,
        approval_status = 'Approved',
        approved_by = COALESCE(approved_by, 'Eng. Sherif El Asheery'),
        approved_at = COALESCE(approved_at, ?),
        is_demo = 0,
        created_by = 'Bag TDS Seed',
        updated_at = datetime('now')
    WHERE id = ?
  `);
  const attachTdsOnly = db.prepare(`
    UPDATE products
    SET machine_type = 'Single-Lane & 4-Lane Bag Making',
        tds_file_path = COALESCE(tds_file_path, ?),
        tds_file_name = COALESCE(tds_file_name, ?),
        is_demo = 0
    WHERE id = ?
  `);

  const txn = db.transaction(() => {
    for (const item of BAG_TDS_CATALOG) {
      const tolMm = item.tolerance_mm || 5;
      const tolCm = tolMm / 10;
      const sealingWidthMm = item.length_cm >= 100 ? 10 : 8;

      const dimensions = {
        length_cm: item.length_cm,
        width_cm: item.width_cm,
        ca_cm: item.ca_cm,
        st_cm: item.st_cm,
        outer_thickness_um: item.outer_thickness_um,
        medium_thickness_um: item.medium_thickness_um,
        inner_thickness_um: item.inner_thickness_um,
        wall_thickness_um: item.wall_thickness_um,
        total_thickness_um: item.total_thickness_um,
        sealing_width_mm: sealingWidthMm,
        tolerance_mm: tolMm,
        bag_weight_g: item.bag_weight_g,
        fitment_weight_g: item.bag_weight_g,
        layers: item.layers,
        volume: item.volume,
        separated_connected: item.separated_connected,
        tap_type: item.tap_type,
        gland_type: item.gland_type,
        irradiation: item.irradiation,
        bag_application: item.bag_application,
        hot_filling: item.hot_filling,
        neck_band: item.neck_band,
        pcs_per_box: item.pcs_per_box,
        box_dimensions: item.box_dimensions,
        box_gross_weight_kg: item.box_gross_weight_kg,
        pallet_dimensions: item.pallet_dimensions,
        pallet_gross_weight_kg: item.pallet_gross_weight_kg,
      };

      const specs: Record<string, any> = {
        total_thickness_um: {
          target: item.total_thickness_um,
          min: r1(item.total_thickness_um * 0.93),
          max: r1(item.total_thickness_um * 1.07),
          tol_pct: 7,
        },
        internal_length_cm: {
          target: item.length_cm,
          min: r2(item.length_cm - tolCm),
          max: r2(item.length_cm + tolCm),
          tol_mm: tolMm,
        },
        internal_width_cm: {
          target: item.width_cm,
          min: r2(item.width_cm - tolCm),
          max: r2(item.width_cm + tolCm),
          tol_mm: tolMm,
        },
      };

      if (item.outer_thickness_um > 0) {
        specs.outer_thickness_um = {
          target: item.outer_thickness_um,
          min: r1(item.outer_thickness_um * 0.93),
          max: r1(item.outer_thickness_um * 1.07),
          tol_pct: 7,
        };
      }
      if (item.medium_thickness_um > 0) {
        specs.medium_thickness_um = {
          target: item.medium_thickness_um,
          min: r1(item.medium_thickness_um * 0.93),
          max: r1(item.medium_thickness_um * 1.07),
          tol_pct: 7,
        };
      }
      if (item.inner_thickness_um > 0) {
        specs.inner_thickness_um = {
          target: item.inner_thickness_um,
          min: r1(item.inner_thickness_um * 0.93),
          max: r1(item.inner_thickness_um * 1.07),
          tol_pct: 7,
        };
      }
      if (item.st_cm > 0) {
        specs.spout_top_st_cm = {
          target: item.st_cm,
          min: r2(item.st_cm - tolCm),
          max: r2(item.st_cm + tolCm),
          tol_mm: tolMm,
        };
      }
      if (item.ca_cm > 0) {
        specs.spout_side_ca_cm = {
          target: item.ca_cm,
          min: r2(item.ca_cm - tolCm),
          max: r2(item.ca_cm + tolCm),
          tol_mm: tolMm,
        };
      }
      if (item.bag_weight_g !== null && item.bag_weight_g > 0) {
        specs.bag_weight_with_fitment_g = {
          target: item.bag_weight_g,
          min: r1(item.bag_weight_g * 0.9),
          max: r1(item.bag_weight_g * 1.1),
          tol_pct: 10,
        };
      }

      const ccp = findSingleLaneCcpByCode(item.product_code);
      if (ccp) {
        if (ccp.cross_strength_n !== null && ccp.cross_strength_n !== undefined) {
          const t = Number(ccp.cross_strength_n);
          specs.cross_seal_n = { target: t, min: r1(t * 0.9), max: r1(t * 1.1), tol_pct: 10 };
        }
        if (ccp.side_strength_n !== null && ccp.side_strength_n !== undefined) {
          const t = Number(ccp.side_strength_n);
          specs.side_seal_n = { target: t, min: r1(t * 0.9), max: r1(t * 1.1), tol_pct: 10 };
        }
        if (ccp.gland_strength_n !== null && ccp.gland_strength_n !== undefined) {
          const t = Number(ccp.gland_strength_n);
          specs.fitment_seal_n = { target: t, min: r1(t * 0.9), max: r1(t * 1.1), tol_pct: 10 };
        }
      }

      const dimJson = JSON.stringify(dimensions);
      const specsJson = JSON.stringify(specs);
      const existing = findExisting.get(item.product_code) as { id: number; created_by: string | null } | undefined;

      if (!existing) {
        const res = insertProduct.run(
          item.product_code,
          item.product_name,
          dimJson,
          item.material_structure,
          specsJson,
          item.tds_file_path,
          item.tds_file_name,
          item.approved_at
        );
        insertRevision.run(
          res.lastInsertRowid as number,
          JSON.stringify({ ...item, dimensions, specs }),
          item.tds_file_path,
          item.tds_file_name
        );
      } else if (existing.created_by === 'Demo Reference Seed' || existing.created_by === 'Bag TDS Seed') {
        updateSeeded.run(
          item.product_name,
          dimJson,
          item.material_structure,
          specsJson,
          item.tds_file_path,
          item.tds_file_name,
          item.approved_at,
          existing.id
        );
      } else {
        attachTdsOnly.run(item.tds_file_path, item.tds_file_name, existing.id);
      }
    }
  });

  txn();
}

