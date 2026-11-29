export type UserRole =
  | 'QC Inspector'
  | 'QC Engineer'
  | 'QC Supervisor'
  | 'QC Manager'
  | 'System Administrator';

export interface PermissionMatrix {
  dashboard: { view: boolean };
  products: { view: boolean; create: boolean; edit: boolean; approve: boolean };
  customers: { view: boolean; create: boolean; edit: boolean; approve: boolean };
  inspections: { view: boolean; create: boolean; edit: boolean; approve: boolean; configure: boolean };
  ncrs: { view: boolean; create: boolean; edit: boolean; verify: boolean; close: boolean };
  samples: { view: boolean; create: boolean; edit: boolean; approve: boolean };
  coas: { view: boolean; create: boolean; edit: boolean; approve: boolean };
  lab: { view: boolean; create: boolean; edit: boolean; review: boolean };
  documents: { view: boolean; upload: boolean; approve: boolean; obsolete: boolean };
  courses: { view: boolean; create: boolean; edit: boolean; delete: boolean };
  qms: { view: boolean; manage: boolean; releaseHold: boolean };
  analytics: { view: boolean; export: boolean };
  admin: { users: boolean; permissions: boolean; backup: boolean; purgeDemo: boolean };
}

export interface SingleLaneCcpSpec {
  id: number;
  size_label: string;
  product_code: string;
  gland_temp: string;
  gland_time: string;
  cross_temp: string;
  cross_time: string;
  side_a_temp: string;
  a_time: string;
  side_b_temp: string;
  b_time: string;
  side_strength_n: number | null;
  cross_strength_n: number | null;
  gland_strength_n: number | null;
  notes?: string;
}

export interface AuthUser {
  id: number;
  employee_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  department: string;
  active: number;
  signature_path?: string | null;
}

export interface InspectionParameterDef {
  key: string;
  label: string;
  unit: string;
  type: 'number' | 'select' | 'text';
  options?: string[];
  target?: number | null;
  min?: number | null;
  max?: number | null;
  tolerance_pct?: number | null;
  test_method?: string;
  required?: boolean;
  spc_enabled?: boolean;
}

export interface InspectionConfig {
  id: number;
  recorder_type: string;
  recorder_title: string;
  form_code: string;
  machine_category: string;
  frequency_minutes: number;
  sample_size: number;
  parameters: InspectionParameterDef[];
}

export interface NotificationAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: string;
  title: string;
  detail: string;
  module: ModuleId;
}

export type ModuleId =
  | 'dashboard'
  | 'products'
  | 'customers'
  | 'inspections'
  | 'ncrs'
  | 'samples'
  | 'coas'
  | 'lab'
  | 'documents'
  | 'courses'
  | 'analytics'
  | 'qms'
  | 'admin';
