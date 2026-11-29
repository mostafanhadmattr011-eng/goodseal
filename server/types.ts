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
