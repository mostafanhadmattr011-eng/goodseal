import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle, Download, Plus, Search, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import { StatusText } from './StatusText.tsx';

const DOC_CATEGORIES = [
  'Quality procedures',
  'Work instructions',
  'Product specifications',
  'Raw material specifications',
  'TDS documents',
  'Customer requirements',
  'Inspection forms',
  'AQL standards',
  'Risk assessments',
  'Control plans',
  'SPC charts',
  'CPK reports',
  'Calibration certificates',
  'Laboratory reports',
  'Audit documents',
  'Food safety documents',
];

export function DocumentsModule({ permissions }: { permissions: PermissionMatrix }) {
  const [docs, setDocs] = useState<any[]>([]);
  const [statusTab, setStatusTab] = useState<'Current' | 'Obsolete'>('Current');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    doc_no: '',
    title: '',
    category: DOC_CATEGORIES[0],
    revision_no: 1,
    issue_date: new Date().toISOString().slice(0, 10),
    reviewed_by: '',
    notes: '',
    file_path: '',
    file_name: '',
  });

  async function loadDocs() {
    try {
      const data = await apiFetch<any[]>('/api/documents');
      setDocs(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load documents');
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowUpload(false);
      await loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  }

  async function setDocStatus(id: number, status: 'Approved' | 'Obsolete') {
    try {
      await apiFetch(`/api/documents/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  }

  const filtered = docs.filter((d) => {
    if (statusTab === 'Current' && d.status === 'Obsolete') return false;
    if (statusTab === 'Obsolete' && d.status !== 'Obsolete') return false;
    if (categoryFilter && d.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return d.doc_no.toLowerCase().includes(q) || d.title.toLowerCase().includes(q) || d.category.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Controlled QC Document Library</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ISO 9001 / ISO 22000 / BRCGS master document register. Obsolete revisions are segregated from current approved documents.
          </p>
        </div>
        {permissions.documents.upload && (
          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Controlled Document</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setStatusTab('Current')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              statusTab === 'Current' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Current &amp; Draft Controlled Docs
          </button>
          <button
            type="button"
            onClick={() => setStatusTab('Obsolete')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              statusTab === 'Obsolete' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Obsolete Archive
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doc number or title..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-56"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All 16 Categories</option>
            {DOC_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Doc No</th>
                <th className="px-4 py-3 font-medium">Document Title</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Rev</th>
                <th className="px-4 py-3 font-medium">Issue Date</th>
                <th className="px-4 py-3 font-medium">Prepared / Approved</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((d) => (
                <tr key={d.id} className={`hover:bg-slate-50 ${d.status === 'Obsolete' ? 'bg-slate-50/70' : ''}`}>
                  <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0F1E36] whitespace-nowrap">{d.doc_no}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{d.title}</div>
                    {d.notes && <div className="text-[11px] text-slate-500">{d.notes}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{d.category}</td>
                  <td className="px-4 py-3 font-mono-tabular">R{String(d.revision_no).padStart(2, '0')}</td>
                  <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">{d.issue_date}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{d.prepared_by}</div>
                    <div className="text-[11px] text-slate-400">{d.approved_by || 'Pending Approval'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusText value={d.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    {d.file_path && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadProtectedFile(
                            `/api/documents/${d.id}/download`,
                            `${d.doc_no}_R${String(d.revision_no).padStart(2, '0')}_${d.file_name || 'document.pdf'}`
                          )
                        }
                        className="text-sky-700 hover:underline inline-flex items-center gap-1"
                        title={
                          (d.file_name || d.file_path || '').toLowerCase().endsWith('.pdf')
                            ? 'Download PDF stamped with revision & controlled-copy watermark'
                            : 'Download Controlled Document'
                        }
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {(d.file_name || d.file_path || '').toLowerCase().endsWith('.pdf')
                            ? 'Stamped PDF'
                            : 'Download'}
                        </span>
                      </button>
                    )}
                    {d.status === 'Draft' && permissions.documents.approve && (
                      <button
                        type="button"
                        onClick={() => setDocStatus(d.id, 'Approved')}
                        className="text-emerald-700 font-semibold hover:underline inline-flex items-center gap-0.5"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                    )}
                    {d.status === 'Approved' && permissions.documents.obsolete && (
                      <button
                        type="button"
                        onClick={() => setDocStatus(d.id, 'Obsolete')}
                        className="text-slate-600 hover:text-red-700 inline-flex items-center gap-0.5"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Mark Obsolete</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showUpload && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">Upload Controlled Document</h3>
              <button type="button" onClick={() => setShowUpload(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpload} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Document Number *</label>
                  <input required value={form.doc_no} onChange={(e) => setForm({ ...form, doc_no: e.target.value })} placeholder="e.g. WI-QC-014" className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Revision No *</label>
                  <input type="number" min={1} required value={form.revision_no} onChange={(e) => setForm({ ...form, revision_no: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Document Title *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Category *</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Issue Date *</label>
                  <input type="date" required value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{form.file_name || 'Select File (PDF, Word, Excel)'}</span>
                  <input
                    type="file"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const up = await uploadFile(f);
                        setForm({ ...form, file_path: up.file_path, file_name: up.file_name });
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setShowUpload(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Controlled Document</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
