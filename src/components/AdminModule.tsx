import React, { useEffect, useState } from 'react';
import { Database, Download, Plus, Shield, Trash2, UserCheck, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '../api.ts';
import type { PermissionMatrix, UserRole } from '../types.ts';
import { StatusText } from './StatusText.tsx';

const ROLES: UserRole[] = [
  'QC Inspector',
  'QC Engineer',
  'QC Supervisor',
  'QC Manager',
  'System Administrator',
];

export function AdminModule({ permissions }: { permissions: PermissionMatrix }) {
  const [tab, setTab] = useState<'users' | 'permissions' | 'audit' | 'backup'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [rolePerms, setRolePerms] = useState<Array<{ role: UserRole; permissions: PermissionMatrix }>>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateUser, setShowCreateUser] = useState(false);
  const [userForm, setUserForm] = useState({
    employee_id: '',
    full_name: '',
    email: '',
    password: '',
    role: 'QC Inspector' as UserRole,
    department: 'Quality Control',
  });

  async function loadAdminData() {
    setError(null);
    try {
      const [uRes, pRes, aRes] = await Promise.all([
        permissions.admin.users ? apiFetch<any[]>('/api/users') : Promise.resolve([]),
        apiFetch<any[]>('/api/permissions'),
        permissions.admin.users ? apiFetch<any[]>('/api/audit-logs') : Promise.resolve([]),
      ]);
      setUsers(uRes);
      setRolePerms(pRes);
      setAuditLogs(aRes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(userForm) });
      setShowCreateUser(false);
      setUserForm({ employee_id: '', full_name: '', email: '', password: '', role: 'QC Inspector', department: 'Quality Control' });
      await loadAdminData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create user');
    }
  }

  async function toggleUserActive(u: any) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: u.active ? 0 : 1 }),
      });
      await loadAdminData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update user status');
    }
  }

  async function saveRolePermission(role: UserRole, matrix: PermissionMatrix) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/permissions/${encodeURIComponent(role)}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: matrix }),
      });
      setNotice(`Saved updated permissions for ${role}.`);
      await loadAdminData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save permissions');
    }
  }

  async function handlePurgeDemo() {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/admin/purge-demo', { method: 'POST' });
      setNotice('All demonstration reference records have been removed. The database now contains only live records.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Purge failed');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Users, Role Permissions &amp; System Administration</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage QC team accounts, configure granular role permissions, inspect audit trails, and export database backups.
        </p>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}
      {notice && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{notice}</div>}

      <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setTab('users')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'users' ? 'bg-[#0F1E36] text-white' : 'text-slate-600'}`}>
          User Accounts
        </button>
        <button type="button" onClick={() => setTab('permissions')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'permissions' ? 'bg-[#0F1E36] text-white' : 'text-slate-600'}`}>
          Role Permissions Matrix
        </button>
        <button type="button" onClick={() => setTab('audit')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'audit' ? 'bg-[#0F1E36] text-white' : 'text-slate-600'}`}>
          Audit Trail Log
        </button>
        <button type="button" onClick={() => setTab('backup')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'backup' ? 'bg-[#0F1E36] text-white' : 'text-slate-600'}`}>
          Database Backup &amp; Data
        </button>
      </div>

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">QC Portal User Accounts</h3>
            {permissions.admin.users && (
              <button type="button" onClick={() => setShowCreateUser(true)} className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" />
                <span>Add User Account</span>
              </button>
            )}
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2">Employee ID</th>
                <th className="py-2">Full Name</th>
                <th className="py-2">Email</th>
                <th className="py-2">Role</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 font-mono-tabular font-semibold">{u.employee_id}</td>
                  <td className="py-2.5 font-medium text-slate-900">{u.full_name}</td>
                  <td className="py-2.5 text-slate-600">{u.email}</td>
                  <td className="py-2.5 font-medium text-[#165C63]">{u.role}</td>
                  <td className="py-2.5">
                    <StatusText value={u.active ? 'Approved' : 'Rejected'} />
                  </td>
                  <td className="py-2.5 text-right">
                    <button type="button" onClick={() => toggleUserActive(u)} className="text-sky-700 hover:underline">
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'permissions' && (
        <div className="space-y-4">
          {rolePerms.map((rp) => (
            <div key={rp.role} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#165C63]" />
                  <h4 className="text-sm font-bold text-slate-900">{rp.role}</h4>
                </div>
                {permissions.admin.permissions && (
                  <button
                    type="button"
                    onClick={() => saveRolePermission(rp.role, rp.permissions)}
                    className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg"
                  >
                    Save {rp.role} Permissions
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {Object.entries(rp.permissions).map(([modKey, actions]) => (
                  <div key={modKey} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="font-semibold text-slate-800 capitalize mb-1.5">{modKey}</div>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(actions as Record<string, boolean>).map(([act, val]) => (
                        <label key={act} className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!permissions.admin.permissions}
                            checked={val}
                            onChange={(e) => {
                              const updated = rolePerms.map((item) => {
                                if (item.role !== rp.role) return item;
                                return {
                                  ...item,
                                  permissions: {
                                    ...item.permissions,
                                    [modKey]: {
                                      ...(item.permissions as any)[modKey],
                                      [act]: e.target.checked,
                                    },
                                  },
                                };
                              });
                              setRolePerms(updated);
                            }}
                          />
                          <span>{act}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto max-h-[550px]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium">User / Role</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Entity</th>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono-tabular text-slate-500 whitespace-nowrap">{log.created_at}</td>
                    <td className="px-4 py-2">
                      <span className="font-semibold text-slate-900">{log.user_name}</span>{' '}
                      <span className="text-slate-500">({log.user_role})</span>
                    </td>
                    <td className="px-4 py-2 font-mono-tabular font-semibold text-[#0F1E36]">{log.action}</td>
                    <td className="px-4 py-2 text-slate-700">{log.entity_type}</td>
                    <td className="px-4 py-2 font-mono-tabular text-slate-600">{log.entity_ref || log.entity_id || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
              <Database className="w-4 h-4 text-[#165C63]" />
              <span>Full Database Backup Export</span>
            </div>
            <p className="text-xs text-slate-600">
              Download a full snapshot of the GoodSeal QC database in JSON or raw SQLite (.db) format for off-site archival.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => downloadProtectedFile('/api/admin/backup?format=json', `goodseal_qc_backup_${new Date().toISOString().slice(0, 10)}.json`)}
                className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON Backup</span>
              </button>
              <button
                type="button"
                onClick={() => downloadProtectedFile('/api/admin/backup?format=sqlite', `goodseal_qc_backup_${new Date().toISOString().slice(0, 10)}.db`)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download SQLite .db</span>
              </button>
            </div>
          </div>

          {permissions.admin.purgeDemo && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <Trash2 className="w-4 h-4 text-red-700" />
                <span>Clear Demonstration Reference Data</span>
              </div>
              <p className="text-xs text-slate-600">
                Removes all seeded demonstration reference records (marked as Demo) while preserving your user accounts, permissions, and live factory entries.
              </p>
              <button
                type="button"
                onClick={handlePurgeDemo}
                className="px-4 py-2 text-xs bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Purge Demonstration Records
              </button>
            </div>
          )}
        </div>
      )}

      {showCreateUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#165C63]" />
                <span>Create QC Employee Account</span>
              </h3>
              <button type="button" onClick={() => setShowCreateUser(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <input required placeholder="Employee ID (e.g. GS-QC-102)" value={userForm.employee_id} onChange={(e) => setUserForm({ ...userForm, employee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              <input required placeholder="Full Name" value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input required type="email" placeholder="Work Email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <input required type="password" minLength={8} placeholder="Password (min 8 chars)" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateUser(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Create User</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
