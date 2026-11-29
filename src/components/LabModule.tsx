import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, Download, FileSpreadsheet, Plus, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import { exportOfficialLabTestPdf, exportTableToPdf, exportToExcel } from '../utils/export.ts';
import { StatusText } from './StatusText.tsx';

const LAB_CATEGORIES = [
  'Physical',
  'Mechanical',
  'Thickness',
  'Tensile & Elongation',
  'Seal Strength',
  'Leak Test',
  'Migration',
  'Food Contact',
  'Other',
];

const LAB_PRESETS: Array<{
  label: string;
  category: string;
  method: string;
  unit: string;
  min?: string;
  max?: string;
}> = [
  { label: 'COF (Tr./Tr.)', category: 'Physical', method: 'ASTM D-1894', unit: 'ratio', min: '0.10', max: '0.35' },
  { label: 'COF (Tr./Metal)', category: 'Physical', method: 'ASTM D-1894', unit: 'ratio', min: '0.10', max: '0.30' },
  { label: 'COF (F:F)', category: 'Physical', method: 'ASTM D-1894', unit: 'ratio', min: '0.15', max: '0.30' },
  { label: 'COF (F:M)', category: 'Physical', method: 'ASTM D-1894', unit: 'ratio', min: '0.10', max: '0.30' },
  { label: 'Cross Seal Strength', category: 'Seal Strength', method: 'ASTM F88', unit: 'N/15mm', min: '35', max: '75' },
  { label: 'Side Seal Strength', category: 'Seal Strength', method: 'ASTM F88', unit: 'N/15mm', min: '35', max: '75' },
  { label: 'Gland / Spout Seal Strength', category: 'Seal Strength', method: 'ASTM F88', unit: 'N/15mm', min: '30', max: '70' },
  { label: 'Film Thickness', category: 'Thickness', method: 'ASTM D6988', unit: 'µm', min: '57', max: '63' },
  { label: 'Tensile Strength MD', category: 'Tensile & Elongation', method: 'ASTM D-882', unit: 'MPa', min: '18', max: '45' },
  { label: 'Tensile Strength TD', category: 'Tensile & Elongation', method: 'ASTM D-882', unit: 'MPa', min: '16', max: '42' },
  { label: 'Elongation MD', category: 'Tensile & Elongation', method: 'ASTM D-882', unit: '%', min: '350', max: '700' },
  { label: 'Elongation TD', category: 'Tensile & Elongation', method: 'ASTM D-882', unit: '%', min: '400', max: '750' },
  { label: 'Heat Seal Strength (H.S.St)', category: 'Seal Strength', method: 'ASTM F88', unit: 'N', min: '30', max: '70' },
  { label: 'S.I.T. (Seal Initiation Temp)', category: 'Physical', method: 'Internal', unit: '°C', min: '95', max: '125' },
  { label: 'OTR Oxygen Barrier Measurement', category: 'Food Contact', method: 'ASTM D3985', unit: 'cc/m2/day', min: '0', max: '2.0' },
  { label: 'WVTR Water Vapor Transmission', category: 'Food Contact', method: 'ASTM F1249', unit: 'g/m2/day', min: '0', max: '2.5' },
  { label: 'Overall Food-Contact Migration', category: 'Migration', method: 'EU 10/2011', unit: 'mg/dm2', min: '0', max: '10.0' },
];

export function LabModule({ permissions }: { permissions: PermissionMatrix }) {
  const [tests, setTests] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    test_name: '',
    test_category: 'Physical',
    product_id: '',
    product_code: '',
    product_name: '',
    batch_no: '',
    sample_ref: '',
    test_date: new Date().toISOString().slice(0, 10),
    test_method: '',
    results_summary: '',
    measured_value: '',
    unit: '',
    limit_min: '',
    limit_max: '',
    result: 'PASS',
    next_due_date: '',
    report_file_path: '',
    report_file_name: '',
  });

  async function loadTests() {
    try {
      const [data, prodData] = await Promise.all([
        apiFetch<any[]>('/api/lab-tests'),
        apiFetch<any[]>('/api/products').catch(() => []),
      ]);
      setTests(data);
      setProducts(prodData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load lab tests');
    }
  }

  useEffect(() => {
    loadTests();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/lab-tests', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          product_id: form.product_id ? Number(form.product_id) : null,
        }),
      });
      setShowCreate(false);
      await loadTests();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save lab test');
    }
  }

  async function handleReview(id: number) {
    try {
      await apiFetch(`/api/lab-tests/${id}/review`, { method: 'POST' });
      await loadTests();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not mark reviewed');
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const overdueTests = tests.filter((t) => t.next_due_date && t.next_due_date < today);
  const filtered = tests.filter((t) => (!categoryFilter ? true : t.test_category === categoryFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Laboratory &amp; Testing Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Physical, mechanical, seal strength, leak, migration, and food-contact compliance testing schedule &amp; reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportToExcel(
                'GoodSeal_Lab_Tests_Report',
                'Laboratory Tests',
                filtered.map((t) => ({
                  TestNo: t.test_no,
                  Date: t.test_date,
                  Category: t.test_category,
                  TestName: t.test_name,
                  Method: t.test_method || 'Internal',
                  ProductCode: t.product_code || '-',
                  BatchNo: t.batch_no || '-',
                  MeasuredValue: t.measured_value ?? '',
                  Unit: t.unit || '',
                  LimitMin: t.limit_min ?? '',
                  LimitMax: t.limit_max ?? '',
                  Result: t.result,
                  ReviewedBy: t.reviewed_by || 'Pending',
                }))
              )
            }
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const passCount = filtered.filter((t) => t.result === 'PASS').length;
              const failCount = filtered.filter((t) => t.result === 'FAIL').length;
              exportTableToPdf({
                filename: 'GoodSeal_Laboratory_Tests_Report',
                title: 'Laboratory & Material Testing Report',
                formCode: 'QC-LAB',
                subtitle: `Category: ${categoryFilter || 'All Categories'}  ·  Records: ${filtered.length}`,
                kpis: [
                  { label: 'Total Lab Tests', value: filtered.length },
                  { label: 'Passed', value: passCount, accentRgb: [4, 120, 87] },
                  { label: 'Failed', value: failCount, accentRgb: failCount > 0 ? [185, 28, 28] : [4, 120, 87] },
                  { label: 'Overdue Retests', value: overdueTests.length, accentRgb: overdueTests.length > 0 ? [185, 28, 28] : [4, 120, 87] },
                ],
                headers: ['Test No', 'Date', 'Test Name & Method', 'Product / Batch', 'Measured Value', 'Spec Limits', 'Result', 'Reviewed By'],
                rows: filtered.map((t) => [
                  t.test_no,
                  t.test_date,
                  `${t.test_name}\n(${t.test_method || t.test_category})`,
                  `${t.product_code || '-'}\nBatch: ${t.batch_no || '-'}`,
                  t.measured_value !== null ? `${t.measured_value} ${t.unit || ''}` : t.results_summary || '-',
                  t.limit_min !== null || t.limit_max !== null ? `${t.limit_min ?? '-'} to ${t.limit_max ?? '-'}` : '-',
                  t.result,
                  t.reviewed_by || 'Pending',
                ]),
                landscape: true,
              });
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-red-700" />
            <span>Summary PDF</span>
          </button>
          {permissions.lab.create && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Record Lab Test</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {overdueTests.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>{overdueTests.length}</strong> scheduled periodic laboratory test(s) are overdue for retesting.
          </span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setCategoryFilter('')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md ${!categoryFilter ? 'bg-[#0F1E36] text-white' : 'bg-slate-100 text-slate-700'}`}
        >
          All Categories
        </button>
        {LAB_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategoryFilter(c)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${categoryFilter === c ? 'bg-[#0F1E36] text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Test No</th>
                <th className="px-4 py-3 font-medium">Test Name &amp; Method</th>
                <th className="px-4 py-3 font-medium">Product / Batch</th>
                <th className="px-4 py-3 font-medium">Measured &amp; Limits</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 font-medium">Next Due</th>
                <th className="px-4 py-3 font-medium">Reviewed By</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((t) => {
                const overdue = t.next_due_date && t.next_due_date < today;
                return (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0F1E36] whitespace-nowrap">
                      {t.test_no}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{t.test_name}</div>
                      <div className="text-[11px] text-slate-500">{t.test_category} · {t.test_method || 'Internal'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      <div>{t.product_code || '-'}</div>
                      <div className="text-[11px] text-slate-500">Batch: {t.batch_no || '-'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono-tabular font-semibold text-slate-800">
                        {t.measured_value !== null ? `${t.measured_value} ${t.unit || ''}` : t.results_summary}
                      </div>
                      {(t.limit_min !== null || t.limit_max !== null) && (
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          Limits: {t.limit_min ?? '-'} to {t.limit_max ?? '-'} {t.unit || ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText value={t.result} />
                    </td>
                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                      <span className={overdue ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                        {t.next_due_date || '-'}
                      </span>
                      {overdue && <div className="text-[10px] text-red-700 font-semibold">Overdue</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.reviewed_by || 'Pending'}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => exportOfficialLabTestPdf(t)}
                        className="text-red-700 hover:underline inline-flex items-center gap-1"
                        title="Download Official Lab Report PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      {t.report_file_path && (
                        <button
                          type="button"
                          onClick={() => downloadProtectedFile(t.report_file_path, t.report_file_name)}
                          className="text-sky-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Attachment</span>
                        </button>
                      )}
                      {!t.reviewed_by && permissions.lab.review && (
                        <button
                          type="button"
                          onClick={() => handleReview(t.id)}
                          className="text-emerald-700 font-semibold hover:underline inline-flex items-center gap-0.5"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Review</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">Record Laboratory Test</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#165C63] mb-1">Standard Test Preset (Auto-links to SPC Analytics)</label>
                <select
                  value=""
                  onChange={(e) => {
                    const preset = LAB_PRESETS.find((p) => p.label === e.target.value);
                    if (!preset) return;
                    setForm({
                      ...form,
                      test_name: preset.label,
                      test_category: preset.category,
                      test_method: preset.method,
                      unit: preset.unit,
                      limit_min: preset.min ?? '',
                      limit_max: preset.max ?? '',
                    });
                  }}
                  className="w-full px-3 py-2 border border-[#165C63]/40 rounded-lg bg-teal-50/40"
                >
                  <option value="">-- Select Preset (COF Tr./Tr., Seal Strength, Tensile, OTR, Migration...) --</option>
                  {LAB_PRESETS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label} ({p.method} · {p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Test Name *</label>
                  <input required value={form.test_name} onChange={(e) => setForm({ ...form, test_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Category *</label>
                  <select value={form.test_category} onChange={(e) => setForm({ ...form, test_category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    {LAB_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Linked Product</label>
                  <select
                    value={form.product_id}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const prod = products.find((p) => String(p.id) === pid);
                      setForm({
                        ...form,
                        product_id: pid,
                        product_code: prod ? prod.product_code : form.product_code,
                        product_name: prod ? prod.product_name : form.product_name,
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select Product (or enter code below)...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.product_code} — {p.product_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product Code</label>
                  <input value={form.product_code} onChange={(e) => setForm({ ...form, product_code: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Batch Number</label>
                  <input value={form.batch_no} onChange={(e) => setForm({ ...form, batch_no: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Test Date *</label>
                  <input type="date" required value={form.test_date} onChange={(e) => setForm({ ...form, test_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Test Method (ASTM / ISO / EU)</label>
                  <input value={form.test_method} onChange={(e) => setForm({ ...form, test_method: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Measured Value</label>
                  <input type="number" step="0.001" value={form.measured_value} onChange={(e) => setForm({ ...form, measured_value: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit</label>
                  <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Min Limit</label>
                  <input type="number" step="0.001" value={form.limit_min} onChange={(e) => setForm({ ...form, limit_min: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Max Limit</label>
                  <input type="number" step="0.001" value={form.limit_max} onChange={(e) => setForm({ ...form, limit_max: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Next Retest Due Date</label>
                  <input type="date" value={form.next_due_date} onChange={(e) => setForm({ ...form, next_due_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Manual Result (if non-numeric)</label>
                  <select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="PASS">PASS</option>
                    <option value="FAIL">FAIL</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Results Summary *</label>
                <textarea required rows={2} value={form.results_summary} onChange={(e) => setForm({ ...form, results_summary: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{form.report_file_name || 'Upload Lab Report Attachment'}</span>
                  <input
                    type="file"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const up = await uploadFile(f);
                        setForm({ ...form, report_file_path: up.file_path, report_file_name: up.file_name });
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Lab Test</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
