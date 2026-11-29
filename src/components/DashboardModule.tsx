import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  FileBadge2,
  FileWarning,
  FlaskConical,
  Package,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../api.ts';
import type { ModuleId } from '../types.ts';
import { StatusText } from './StatusText.tsx';

interface DashboardData {
  kpis: {
    totalProducts: number;
    approvedTds: number;
    openInternalNcrs: number;
    openSupplierNcrs: number;
    openCustomerNcrs: number;
    openExternalNcrs: number;
    pendingCapa: number;
    pendingSampleFeedback: number;
    coasGenerated: number;
    inspectionsToday: number;
    productsOnHold: number;
    upcomingCalibrations: number;
  };
  charts: {
    ncrTrends: Array<{ month: string; internal_count: number; supplier_count?: number; customer_count?: number; external_count: number }>;
    rejectionByMachine: Array<{ recorder_type: string; total: number; failed: number; passed: number }>;
    supplierPerformance: Array<{
      supplier_name: string;
      material_type: string;
      qualification_status: string;
      audit_score: number;
      failed_lots: number;
      total_lots: number;
    }>;
    complaintByCustomer: Array<{ customer_name: string; count: number }>;
  };
  recentActivities: Array<{
    id: number;
    user_name: string;
    user_role: string;
    action: string;
    entity_type: string;
    entity_ref: string;
    created_at: string;
  }>;
  pendingTasks: Array<{
    id: number;
    ref: string;
    title: string;
    task_type: string;
    due_date: string;
  }>;
  hasDemoData: boolean;
}

const RECORDER_LABELS: Record<string, string> = {
  blown_film: 'Blown Film',
  single_lane: 'Single-Lane',
  four_lane: '4-Lane',
  map_bag: 'MAP Bag',
  pouch_bag: 'Pouch Bag',
  dispatch: 'Dispatch',
  raw_material: 'Raw Material',
  auxiliary: 'Auxiliaries',
  slitter: 'Slitter',
};

export function DashboardModule({ onNavigate }: { onNavigate: (mod: ModuleId) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-lg text-sm text-red-700">
        {error || 'Unable to render dashboard metrics.'}
      </div>
    );
  }

  const k = data.kpis;
  const kpiCards = [
    { label: 'Registered Products', value: k.totalProducts, mod: 'products' as ModuleId, tone: 'text-slate-900' },
    { label: 'Approved TDS Docs', value: k.approvedTds, mod: 'products' as ModuleId, tone: 'text-emerald-700' },
    { label: 'Open Internal NCRs', value: k.openInternalNcrs, mod: 'ncrs' as ModuleId, tone: k.openInternalNcrs > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: 'Open Supplier NCRs', value: k.openSupplierNcrs ?? 0, mod: 'ncrs' as ModuleId, tone: (k.openSupplierNcrs ?? 0) > 0 ? 'text-orange-700' : 'text-slate-900' },
    { label: 'Customer Complaint NCRs', value: k.openCustomerNcrs ?? k.openExternalNcrs, mod: 'ncrs' as ModuleId, tone: (k.openCustomerNcrs ?? k.openExternalNcrs) > 0 ? 'text-red-700' : 'text-slate-900' },
    { label: 'Pending Corrective Actions', value: k.pendingCapa, mod: 'ncrs' as ModuleId, tone: k.pendingCapa > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: 'Pending Sample Feedback', value: k.pendingSampleFeedback, mod: 'samples' as ModuleId, tone: 'text-sky-700' },
    { label: 'COAs Generated', value: k.coasGenerated, mod: 'coas' as ModuleId, tone: 'text-slate-900' },
    { label: 'Inspections Today', value: k.inspectionsToday, mod: 'inspections' as ModuleId, tone: 'text-emerald-700' },
    { label: 'Batches On Hold', value: k.productsOnHold, mod: 'qms' as ModuleId, tone: k.productsOnHold > 0 ? 'text-red-700' : 'text-slate-900' },
  ];

  const maxNcrVal = Math.max(
    1,
    ...data.charts.ncrTrends.map((t) =>
      Math.max(t.internal_count, t.supplier_count ?? 0, t.customer_count ?? t.external_count)
    )
  );

  return (
    <div className="space-y-6">
      {/* Header & Quick-Access Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Quality Control Operations Overview</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live metrics calculated directly from database inspection, NCR, COA, laboratory, and calibration records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('inspections')}
            className="px-3 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>New Inspection</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ncrs')}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileWarning className="w-3.5 h-3.5 text-amber-600" />
            <span>Log NCR</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('coas')}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileBadge2 className="w-3.5 h-3.5 text-[#165C63]" />
            <span>Generate COA</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lab')}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FlaskConical className="w-3.5 h-3.5 text-sky-600" />
            <span>Lab Test</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5 text-slate-600" />
            <span>TDS Library</span>
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            className="p-2 text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            title="Refresh Dashboard"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {data.hasDemoData && (
        <div className="px-4 py-2.5 bg-sky-50 border border-sky-200 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-sky-900">
          <span>
            Reference demonstration records (derived from GoodSeal attached templates) are currently active. System
            Administrators can clear demonstration records in Admin &amp; Settings once live production data is imported.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="font-semibold text-[#165C63] hover:underline whitespace-nowrap text-left"
          >
            Manage Data Settings
          </button>
        </div>
      )}

      {/* 10 KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.mod)}
            className="text-left bg-white border border-slate-200 rounded-lg p-4 hover:border-slate-300 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500 truncate">{card.label}</div>
            <div className={`mt-2 text-2xl font-bold font-mono-tabular ${card.tone}`}>{card.value}</div>
          </button>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: NCR Trends & Customer Complaints */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">NCR Trends (Internal / Supplier / Customer)</h3>
              <p className="text-xs text-slate-500">Monthly non-conformance count from saved NCR records</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-[#165C63] hover:underline inline-flex items-center gap-1"
            >
              <span>Full Analytics</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {data.charts.ncrTrends.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">No NCR records logged yet.</div>
          ) : (
            <div className="space-y-3">
              {data.charts.ncrTrends.map((t) => {
                const supCount = t.supplier_count ?? 0;
                const cusCount = t.customer_count ?? t.external_count;
                return (
                  <div key={t.month} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono-tabular font-medium text-slate-700">{t.month}</span>
                      <span className="font-mono-tabular text-slate-500">
                        Internal: {t.internal_count} · Supplier: {supCount} · Customer: {cusCount}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="h-2 bg-slate-100 rounded overflow-hidden">
                        <div
                          className="h-full bg-[#0F1E36]"
                          style={{ width: `${Math.round((t.internal_count / maxNcrVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-2 bg-slate-100 rounded overflow-hidden">
                        <div
                          className="h-full bg-amber-600"
                          style={{ width: `${Math.round((supCount / maxNcrVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-2 bg-slate-100 rounded overflow-hidden">
                        <div
                          className="h-full bg-red-600"
                          style={{ width: `${Math.round((cusCount / maxNcrVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-medium text-slate-700 mb-2">Customer Complaints Breakdown</div>
                {data.charts.complaintByCustomer.length === 0 ? (
                  <div className="text-xs text-slate-500">No customer complaints recorded.</div>
                ) : (
                  <div className="space-y-1">
                    {data.charts.complaintByCustomer.map((c) => (
                      <div key={c.customer_name} className="flex justify-between text-xs text-slate-600">
                        <span>{c.customer_name}</span>
                        <span className="font-mono-tabular font-semibold text-red-700">{c.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Chart 2: Inspection Performance & Rejection Rates */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Inspection Performance &amp; Rejection Rates</h3>
              <p className="text-xs text-slate-500">Pass/Fail summary grouped by inspection recorder</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inspections')}
              className="text-xs font-medium text-[#165C63] hover:underline inline-flex items-center gap-1"
            >
              <span>Open Recorders</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {data.charts.rejectionByMachine.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">No submitted inspections yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2 font-medium">Recorder</th>
                    <th className="py-2 font-medium text-right">Total</th>
                    <th className="py-2 font-medium text-right">Pass</th>
                    <th className="py-2 font-medium text-right">Fail</th>
                    <th className="py-2 font-medium text-right">Pass Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.charts.rejectionByMachine.map((row) => {
                    const rate = row.total > 0 ? Math.round((row.passed / row.total) * 1000) / 10 : 0;
                    return (
                      <tr key={row.recorder_type} className="hover:bg-slate-50">
                        <td className="py-2 font-medium text-slate-800">
                          {RECORDER_LABELS[row.recorder_type] || row.recorder_type}
                        </td>
                        <td className="py-2 text-right font-mono-tabular">{row.total}</td>
                        <td className="py-2 text-right font-mono-tabular text-emerald-700">{row.passed}</td>
                        <td className="py-2 text-right font-mono-tabular text-red-700">{row.failed}</td>
                        <td className="py-2 text-right font-mono-tabular font-semibold">{rate}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Supplier Quality + Pending Tasks + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Supplier Performance */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Supplier Quality Performance</h3>
            <button
              type="button"
              onClick={() => onNavigate('qms')}
              className="text-xs font-medium text-[#165C63] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.charts.supplierPerformance.map((s) => (
              <div key={s.supplier_name} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{s.supplier_name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{s.material_type}</div>
                  <div className="mt-1">
                    <StatusText value={s.qualification_status} />
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold font-mono-tabular text-slate-900">{s.audit_score}%</div>
                  <div className="text-[11px] text-slate-500 font-mono-tabular">
                    {s.failed_lots}/{s.total_lots} fail lots
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Pending Tasks */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Pending QC Tasks &amp; Actions</h3>
          {data.pendingTasks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">All pending actions are cleared.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.pendingTasks.map((task, idx) => (
                <div key={`${task.ref}-${idx}`} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-[#0F1E36]">{task.ref}</span>
                    <span className="text-[11px] text-amber-700 font-medium">{task.task_type}</span>
                  </div>
                  <div className="text-xs text-slate-700 mt-0.5 truncate">{task.title}</div>
                  {task.due_date && (
                    <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                      Due: {task.due_date.slice(0, 10)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activities */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Recent Audit Trail Activity</h3>
          {data.recentActivities.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">No logged activities yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentActivities.slice(0, 8).map((act) => (
                <div key={act.id} className="py-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-800 truncate">
                      <span className="font-semibold">{act.user_name}</span> · {act.action.replace(/_/g, ' ')}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {act.entity_type} {act.entity_ref ? `(${act.entity_ref})` : ''}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                    {act.created_at.slice(11, 16)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
