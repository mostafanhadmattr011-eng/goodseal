import React, { useEffect, useState } from 'react';
import { History, Plus, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import { StatusText } from './StatusText.tsx';

const SAMPLE_STAGES = [
  'Being Prepared',
  'Ready for Dispatch',
  'Dispatched',
  'Awaiting Feedback',
  'Approved',
  'Rejected',
];

export function SamplesModule({ permissions }: { permissions: PermissionMatrix }) {
  const [samples, setSamples] = useState<any[]>([]);
  const [stageFilter, setStageFilter] = useState<string>('All');
  const [showCreate, setShowCreate] = useState(false);
  const [editSample, setEditSample] = useState<any | null>(null);
  const [historyModal, setHistoryModal] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    customer_name: '',
    product_code: '',
    product_name: '',
    description: '',
    specifications: '',
    quantity: '50 PCS',
    prep_date: new Date().toISOString().slice(0, 10),
    prep_employee: '',
    attachments: [] as Array<{ file_path: string; file_name: string }>,
  });

  async function loadSamples() {
    try {
      const res = await apiFetch<any[]>('/api/samples');
      setSamples(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load samples');
    }
  }

  useEffect(() => {
    loadSamples();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/samples', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowCreate(false);
      await loadSamples();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create sample');
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editSample) return;
    setError(null);
    try {
      await apiFetch(`/api/samples/${editSample.id}`, {
        method: 'PUT',
        body: JSON.stringify(editSample),
      });
      setEditSample(null);
      await loadSamples();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update sample');
    }
  }

  const stageCounts = SAMPLE_STAGES.map((st) => ({
    stage: st,
    count: samples.filter((s) => s.status === st).length,
  }));

  const filtered = samples.filter((s) => (stageFilter === 'All' ? true : s.status === stageFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Customer Sample Tracking</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track sample preparation, courier dispatch, customer trial feedback, and approval history.
          </p>
        </div>
        {permissions.samples.create && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Register New Sample</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {/* Sample Tracking Pipeline Dashboard */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {stageCounts.map((sc) => (
          <button
            key={sc.stage}
            type="button"
            onClick={() => setStageFilter(stageFilter === sc.stage ? 'All' : sc.stage)}
            className={`text-left p-3 rounded-lg border transition-colors ${
              stageFilter === sc.stage ? 'bg-[#0F1E36] text-white border-[#0F1E36]' : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className={`text-[11px] font-medium ${stageFilter === sc.stage ? 'text-slate-300' : 'text-slate-500'}`}>
              {sc.stage}
            </div>
            <div className="text-xl font-bold font-mono-tabular mt-1">{sc.count}</div>
          </button>
        ))}
      </div>

      {/* Samples Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Sample Ref</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Product &amp; Specs</th>
                <th className="px-4 py-3 font-medium">Qty / Prep Date</th>
                <th className="px-4 py-3 font-medium">Courier / Tracking</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0F1E36] whitespace-nowrap">
                    {s.sample_no}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{s.customer_name}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {s.product_code ? `${s.product_code} · ` : ''}{s.product_name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate max-w-xs">{s.specifications || s.description}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                    <div>{s.quantity}</div>
                    <div className="text-[11px] text-slate-500">{s.prep_date}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-tabular">
                    <div>{s.courier || '-'}</div>
                    <div className="text-[11px] text-slate-500">{s.tracking_no || ''}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusText value={s.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => setHistoryModal(s)}
                      className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                      title="Sample History"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    {permissions.samples.edit && (
                      <button
                        type="button"
                        onClick={() => setEditSample({ ...s })}
                        className="text-[#165C63] font-semibold hover:underline"
                      >
                        Update
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Sample Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">Register Customer Sample</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product Code</label>
                  <input value={form.product_code} onChange={(e) => setForm({ ...form, product_code: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
                  <input required value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Sample Quantity *</label>
                  <input required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Preparation Date *</label>
                  <input type="date" required value={form.prep_date} onChange={(e) => setForm({ ...form, prep_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sample Specifications</label>
                <input value={form.specifications} onChange={(e) => setForm({ ...form, specifications: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Attach Photo / TDS</span>
                  <input
                    type="file"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const up = await uploadFile(f);
                        setForm({ ...form, attachments: [...form.attachments, { file_path: up.file_path, file_name: up.file_name }] });
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Sample</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Sample Modal */}
      {editSample && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">Update Sample {editSample.sample_no}</h3>
              <button type="button" onClick={() => setEditSample(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Stage / Status</label>
                  <select
                    value={editSample.status}
                    onChange={(e) => setEditSample({ ...editSample, status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {SAMPLE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Dispatch Date</label>
                  <input type="date" value={editSample.dispatch_date || ''} onChange={(e) => setEditSample({ ...editSample, dispatch_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Courier Company</label>
                  <input value={editSample.courier || ''} onChange={(e) => setEditSample({ ...editSample, courier: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tracking Number</label>
                  <input value={editSample.tracking_no || ''} onChange={(e) => setEditSample({ ...editSample, tracking_no: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Customer Comments &amp; Trial Feedback</label>
                <textarea rows={2} value={editSample.customer_comments || ''} onChange={(e) => setEditSample({ ...editSample, customer_comments: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Follow-up Actions</label>
                <input value={editSample.follow_up_actions || ''} onChange={(e) => setEditSample({ ...editSample, follow_up_actions: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              {(editSample.attachments || []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {editSample.attachments.map((att: any, idx: number) => (
                    <button key={idx} type="button" onClick={() => downloadProtectedFile(att.file_path, att.file_name)} className="text-sky-700 hover:underline">
                      {att.file_name}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setEditSample(null)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Timeline Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">History — {historyModal.sample_no}</h3>
              <button type="button" onClick={() => setHistoryModal(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
              {(historyModal.history || []).map((h: any, i: number) => (
                <div key={i} className="py-2.5 flex justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{h.status}</div>
                    <div className="text-slate-600">{h.note}</div>
                    <div className="text-[11px] text-slate-400">By {h.by}</div>
                  </div>
                  <div className="font-mono-tabular text-slate-400 shrink-0">{h.date}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
