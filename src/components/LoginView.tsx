import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api.ts';
import type { AuthUser, PermissionMatrix } from '../types.ts';

interface LoginViewProps {
  onAuthenticated: (user: AuthUser, permissions: PermissionMatrix) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [needsAdminClaim, setNeedsAdminClaim] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [mode, setMode] = useState<'login' | 'claim'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [claimName, setClaimName] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimEmpId, setClaimEmpId] = useState('GS-ADMIN-001');
  const [claimPassword, setClaimPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    apiFetch<{ needsAdminClaim: boolean }>('/api/auth/status')
      .then((res) => {
        setNeedsAdminClaim(res.needsAdminClaim);
        if (res.needsAdminClaim) setMode('claim');
      })
      .catch(() => {
        // default to login
      })
      .finally(() => setLoadingStatus(false));
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser; permissions: PermissionMatrix }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.permissions);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser; permissions: PermissionMatrix }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          full_name: claimName,
          email: claimEmail,
          employee_id: claimEmpId,
          password: claimPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.permissions);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Administrator setup failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-sm">
        {/* Left Brand Panel */}
        <div className="md:col-span-5 bg-[#0F1E36] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="bg-white rounded-lg p-3 inline-block mb-6">
              {!logoError ? (
                <img
                  src="/assets/aistudio/image_8b8954ba.png"
                  alt="GoodSeal Packaging Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="h-10 w-auto object-contain"
                />
              ) : (
                <span className="text-xl font-bold text-[#165C63] tracking-tight">GOODSEAL</span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
              QC Department Management Portal
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Centralized quality control system for flexible plastic packaging operations — Technical Data Sheets,
              machine inspection logbooks, NCRs, COAs, laboratory testing, SPC/Cpk, and full batch traceability.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-700/80 text-xs text-slate-300 space-y-1.5">
            <div className="font-medium text-white">Standards & Compliance</div>
            <div>ISO 9001:2015 · ISO 14001:2015 · ISO 22000:2018 · ISO 45001:2018 · BRCGS</div>
            <div>GoodSeal Packaging · 10th of Ramadan, Egypt</div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-7 p-8 flex flex-col justify-center">
          {loadingStatus ? (
            <div className="text-sm text-slate-500">Checking portal initialization status...</div>
          ) : (
            <>
              {needsAdminClaim && (
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6 w-fit">
                  <button
                    type="button"
                    onClick={() => { setMode('claim'); setError(null); }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'claim' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    First-Run Admin Setup
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setError(null); }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Employee Sign In
                  </button>
                </div>
              )}

              {mode === 'claim' && needsAdminClaim ? (
                <form onSubmit={handleClaimAdmin} className="space-y-4">
                  <div className="flex items-center gap-2 text-slate-900">
                    <UserPlus className="w-5 h-5 text-[#165C63]" />
                    <h2 className="text-lg font-semibold">Initialize System Administrator</h2>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Create the primary System Administrator account to unlock user provisioning, role permission
                    configuration, and full QC portal management.
                  </p>

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={claimName}
                        onChange={(e) => setClaimName(e.target.value)}
                        placeholder="Eng. Mohamed Abd El Moaty"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#165C63]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Employee ID</label>
                      <input
                        type="text"
                        required
                        value={claimEmpId}
                        onChange={(e) => setClaimEmpId(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#165C63]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
                    <input
                      type="email"
                      required
                      value={claimEmail}
                      onChange={(e) => setClaimEmail(e.target.value)}
                      placeholder="qc.admin@goodsealpackaging.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#165C63]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Administrator Password (min 8 characters)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={claimPassword}
                      onChange={(e) => setClaimPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#165C63]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0F1E36] hover:bg-[#162b4d] text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{submitting ? 'Creating Administrator...' : 'Create Administrator & Enter Portal'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="flex items-center gap-2 text-slate-900">
                    <Lock className="w-5 h-5 text-[#165C63]" />
                    <h2 className="text-lg font-semibold">Authorized QC Sign In</h2>
                  </div>
                  <p className="text-xs text-slate-600">
                    Sign in with your GoodSeal QC employee email or Employee ID.
                  </p>

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email or Employee ID</label>
                    <input
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@goodsealpackaging.com or GS-101"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#165C63]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#165C63]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0F1E36] hover:bg-[#162b4d] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
