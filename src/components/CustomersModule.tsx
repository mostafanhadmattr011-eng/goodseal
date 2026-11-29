import React, { useEffect, useState } from 'react';
import { Download, FileText, Plus, Search, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, fetchProtectedBlobUrl, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import { StatusText } from './StatusText.tsx';

export function CustomersModule({ permissions }: { permissions: PermissionMatrix }) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [selected, setSelected] = useState<any | null>(null);
  const [search, setSearch] = useState('');
  const [showObsolete, setShowObsolete] = useState(false);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [showNewReq, setShowNewReq] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // TDS preview modal state
  const [tdsPreviewProduct, setTdsPreviewProduct] = useState<any | null>(null);
  const [tdsPreviewUrl, setTdsPreviewUrl] = useState<string | null>(null);
  const [tdsPreviewType, setTdsPreviewType] = useState<string>('');
  const [tdsLoading, setTdsLoading] = useState(false);
  const [tdsError, setTdsError] = useState<string | null>(null);

  // Customer form
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [foodStd, setFoodStd] = useState('EU 10/2011 · ES 7040/2020');
  const [packReq, setPackReq] = useState('');
  const [labelReq, setLabelReq] = useState('');
  const [qualReq, setQualReq] = useState('');
  const [testReq, setTestReq] = useState('');
  const [specialInst, setSpecialInst] = useState('');

  // Requirement form
  const [reqCode, setReqCode] = useState('');
  const [reqTitle, setReqTitle] = useState('');
  const [reqTol, setReqTol] = useState('');
  const [reqSummary, setReqSummary] = useState('');
  const [reqFile, setReqFile] = useState<{ file_path: string; file_name: string } | null>(null);

  async function loadCustomers() {
    try {
      const data = await apiFetch<any[]>('/api/customers');
      setCustomers(data);
      if (selected) {
        const refreshed = data.find((c) => c.id === selected.id);
        setSelected(refreshed || data[0] || null);
      } else if (data.length > 0) {
        setSelected(data[0]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customers');
    }
  }

  useEffect(() => {
    loadCustomers();
  }, []);

  useEffect(() => {
    return () => {
      if (tdsPreviewUrl) URL.revokeObjectURL(tdsPreviewUrl);
    };
  }, [tdsPreviewUrl]);

  async function openTdsPreview(product: any) {
    if (tdsPreviewUrl) {
      URL.revokeObjectURL(tdsPreviewUrl);
      setTdsPreviewUrl(null);
    }
    setTdsPreviewProduct(product);
    setTdsPreviewType('');
    setTdsError(null);

    if (!product.tds_file_path) {
      setTdsLoading(false);
      return;
    }

    setTdsLoading(true);
    try {
      const { url, contentType } = await fetchProtectedBlobUrl(product.tds_file_path);
      setTdsPreviewUrl(url);
      setTdsPreviewType(contentType);
    } catch (err: unknown) {
      setTdsError(err instanceof Error ? err.message : 'Unable to load uploaded TDS document');
    } finally {
      setTdsLoading(false);
    }
  }

  function closeTdsPreview() {
    if (tdsPreviewUrl) {
      URL.revokeObjectURL(tdsPreviewUrl);
    }
    setTdsPreviewUrl(null);
    setTdsPreviewType('');
    setTdsError(null);
    setTdsPreviewProduct(null);
  }

  async function createCustomer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          customer_code: code,
          customer_name: name,
          contact_person: contact,
          email,
          phone,
          food_contact_std: foodStd,
          packaging_req: packReq,
          labeling_req: labelReq,
          quality_req: qualReq,
          testing_req: testReq,
          special_instructions: specialInst,
        }),
      });
      setShowNewCustomer(false);
      setCode('');
      setName('');
      await loadCustomers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create customer');
    }
  }

  async function createRequirement(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    try {
      await apiFetch(`/api/customers/${selected.id}/requirements`, {
        method: 'POST',
        body: JSON.stringify({
          req_code: reqCode,
          title: reqTitle,
          dimensional_tolerances: reqTol,
          spec_summary: reqSummary,
          file_path: reqFile?.file_path || null,
          file_name: reqFile?.file_name || null,
          status: 'Current Approved',
        }),
      });
      setShowNewReq(false);
      setReqCode('');
      setReqTitle('');
      setReqTol('');
      setReqSummary('');
      setReqFile(null);
      await loadCustomers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add requirement');
    }
  }

  const filtered = customers.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const matchCustomer =
      c.customer_name.toLowerCase().includes(q) || c.customer_code.toLowerCase().includes(q);
    const matchProd = (c.approved_products || []).some(
      (p: any) => p.product_code.toLowerCase().includes(q) || p.product_name.toLowerCase().includes(q)
    );
    return matchCustomer || matchProd;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Customer Requirements Database</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Customer quality specifications, dimensional tolerances, packaging/labeling rules, and food-contact approvals.
          </p>
        </div>
        {permissions.customers.create && (
          <button
            type="button"
            onClick={() => setShowNewCustomer(true)}
            className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer Profile</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Customer List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or product..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelected(c)}
                className={`w-full text-left p-3 rounded-lg transition-colors ${
                  selected?.id === c.id ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <div className="text-[11px] font-mono-tabular text-[#165C63] font-semibold">{c.customer_code}</div>
                <div className="text-sm font-semibold text-slate-900">{c.customer_name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {(c.approved_products || []).length} products · {(c.requirements || []).filter((r: any) => r.status === 'Current Approved').length} active specs
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Customer Detail */}
        <div className="lg:col-span-8 space-y-6">
          {!selected ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
              Select a customer profile to inspect specifications and requirements.
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-xs font-mono-tabular text-[#165C63] font-semibold">{selected.customer_code}</div>
                    <h3 className="text-lg font-bold text-slate-900">{selected.customer_name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {selected.contact_person} · {selected.email} · {selected.phone}
                    </div>
                  </div>
                  {permissions.customers.create && (
                    <button
                      type="button"
                      onClick={() => setShowNewReq(true)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#165C63] text-white rounded-lg hover:bg-[#114a50] inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Upload Specification</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-700">Food-Contact Requirements</div>
                    <p className="text-slate-600 mt-0.5">{selected.food_contact_std || '-'}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Quality Requirements</div>
                    <p className="text-slate-600 mt-0.5">{selected.quality_req || '-'}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Packaging Requirements</div>
                    <p className="text-slate-600 mt-0.5">{selected.packaging_req || '-'}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Labeling Requirements</div>
                    <p className="text-slate-600 mt-0.5">{selected.labeling_req || '-'}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Testing Requirements</div>
                    <p className="text-slate-600 mt-0.5">{selected.testing_req || '-'}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Special Instructions</div>
                    <p className="text-slate-600 mt-0.5">{selected.special_instructions || '-'}</p>
                  </div>
                </div>
              </div>

              {/* Linked Approved Products */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">Linked Customer Products</h4>
                {(selected.approved_products || []).length === 0 ? (
                  <div className="text-xs text-slate-500">No products linked yet.</div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {selected.approved_products.map((p: any) => (
                      <div key={p.id} className="py-2 flex items-center justify-between">
                        <div>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={() => openTdsPreview(p)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openTdsPreview(p);
                              }
                            }}
                            title="Click to view uploaded TDS"
                            className="font-mono-tabular font-semibold text-[#165C63] hover:underline cursor-pointer mr-2"
                          >
                            {p.product_code}
                          </span>
                          <span className="text-slate-800">{p.product_name}</span>
                        </div>
                        <StatusText value={p.approval_status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Customer Specifications — Current vs Obsolete */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-900">Customer Specification Revisions</h4>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showObsolete}
                      onChange={(e) => setShowObsolete(e.target.checked)}
                    />
                    <span>Show Obsolete Revisions</span>
                  </label>
                </div>

                <div className="divide-y divide-slate-100 text-xs">
                  {(selected.requirements || [])
                    .filter((r: any) => showObsolete || r.status !== 'Obsolete')
                    .map((r: any) => (
                      <div
                        key={r.id}
                        className={`py-3 flex items-start justify-between gap-4 ${
                          r.status === 'Obsolete' ? 'opacity-60 bg-slate-50 px-2 rounded' : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tabular font-semibold text-[#0F1E36]">{r.req_code}</span>
                            <span className="font-mono-tabular text-slate-500">Rev {r.revision_no}</span>
                            <StatusText value={r.status} />
                          </div>
                          <div className="font-semibold text-slate-900 mt-1">{r.title}</div>
                          {r.dimensional_tolerances && (
                            <div className="text-slate-600 font-mono-tabular mt-0.5">
                              Tolerances: {r.dimensional_tolerances}
                            </div>
                          )}
                          <div className="text-slate-600 mt-0.5">{r.spec_summary}</div>
                        </div>
                        {r.file_path && (
                          <button
                            type="button"
                            onClick={() => downloadProtectedFile(r.file_path, r.file_name)}
                            className="text-sky-700 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>File</span>
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Customer Modal */}
      {showNewCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">New Customer Profile</h3>
              <button type="button" onClick={() => setShowNewCustomer(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={createCustomer} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Code *</label>
                  <input required value={code} onChange={(e) => setCode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
                  <input value={contact} onChange={(e) => setContact(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Food-Contact Standard</label>
                  <input value={foodStd} onChange={(e) => setFoodStd(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Packaging Requirements</label>
                <textarea rows={2} value={packReq} onChange={(e) => setPackReq(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Labeling Requirements</label>
                <textarea rows={2} value={labelReq} onChange={(e) => setLabelReq(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Quality Requirements</label>
                  <input value={qualReq} onChange={(e) => setQualReq(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Testing Requirements</label>
                  <input value={testReq} onChange={(e) => setTestReq(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Special Instructions</label>
                <textarea rows={2} value={specialInst} onChange={(e) => setSpecialInst(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setShowNewCustomer(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Customer Requirement Modal */}
      {showNewReq && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">Upload Specification for {selected.customer_name}</h3>
              <button type="button" onClick={() => setShowNewReq(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={createRequirement} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Specification Code *</label>
                <input required value={reqCode} onChange={(e) => setReqCode(e.target.value)} placeholder="e.g. CR-EGY-05" className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Title *</label>
                <input required value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Dimensional Tolerances</label>
                <input value={reqTol} onChange={(e) => setReqTol(e.target.value)} placeholder="e.g. ±5mm length/width, ±7% thickness" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Summary</label>
                <textarea rows={3} value={reqSummary} onChange={(e) => setReqSummary(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{reqFile ? reqFile.file_name : 'Attach Specification Document'}</span>
                  <input
                    type="file"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const up = await uploadFile(f);
                        setReqFile({ file_path: up.file_path, file_name: up.file_name });
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setShowNewReq(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Publish Approved Revision</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* TDS Document Preview Modal */}
      {tdsPreviewProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#165C63] font-semibold">
                  <span>{tdsPreviewProduct.product_code}</span>
                  <span>·</span>
                  <span>Rev {tdsPreviewProduct.revision_no ?? 1}</span>
                  <StatusText value={tdsPreviewProduct.approval_status} />
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">{tdsPreviewProduct.product_name}</h3>
                {tdsPreviewProduct.material_structure && (
                  <p className="text-xs text-slate-500 mt-0.5">{tdsPreviewProduct.material_structure}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {tdsPreviewProduct.tds_file_path && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadProtectedFile(
                        tdsPreviewProduct.tds_file_path,
                        tdsPreviewProduct.tds_file_name || `${tdsPreviewProduct.product_code}_TDS`
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium bg-[#165C63] text-white rounded-lg hover:bg-[#114a50] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download TDS</span>
                  </button>
                )}
                <button type="button" onClick={closeTdsPreview} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {tdsPreviewProduct.tds_file_path ? (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <div className="inline-flex items-center gap-2 font-medium text-slate-800 truncate">
                      <FileText className="w-4 h-4 text-[#165C63] shrink-0" />
                      <span className="truncate">
                        {tdsPreviewProduct.tds_file_name || tdsPreviewProduct.tds_file_path}
                      </span>
                    </div>
                    {tdsPreviewProduct.approved_by && (
                      <span className="text-[11px] text-slate-500 shrink-0">
                        Approved by {tdsPreviewProduct.approved_by}
                      </span>
                    )}
                  </div>

                  {tdsLoading ? (
                    <div className="py-16 text-center text-xs text-slate-500">Loading uploaded TDS document...</div>
                  ) : tdsError ? (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{tdsError}</div>
                  ) : tdsPreviewUrl &&
                    (tdsPreviewType.includes('pdf') ||
                      (tdsPreviewProduct.tds_file_name || tdsPreviewProduct.tds_file_path)
                        .toLowerCase()
                        .endsWith('.pdf')) ? (
                    <iframe
                      src={tdsPreviewUrl}
                      title={`TDS ${tdsPreviewProduct.product_code}`}
                      className="w-full h-[60vh] rounded-lg border border-slate-200 bg-slate-50"
                    />
                  ) : tdsPreviewUrl &&
                    (tdsPreviewType.startsWith('image/') ||
                      /\.(png|jpe?g|webp)$/i.test(
                        tdsPreviewProduct.tds_file_name || tdsPreviewProduct.tds_file_path
                      )) ? (
                    <div className="flex justify-center bg-slate-50 border border-slate-200 rounded-lg p-4">
                      <img
                        src={tdsPreviewUrl}
                        alt={`TDS ${tdsPreviewProduct.product_code}`}
                        className="max-h-[60vh] object-contain rounded"
                      />
                    </div>
                  ) : (
                    <div className="p-8 bg-slate-50 border border-slate-200 rounded-lg text-center space-y-3">
                      <FileText className="w-8 h-8 text-[#165C63] mx-auto" />
                      <div className="text-xs text-slate-700 font-medium">
                        Preview is not supported inline for this file format ({tdsPreviewProduct.tds_file_name || 'Document'}).
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadProtectedFile(
                            tdsPreviewProduct.tds_file_path,
                            tdsPreviewProduct.tds_file_name || `${tdsPreviewProduct.product_code}_TDS`
                          )
                        }
                        className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Uploaded TDS File</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    No TDS document file has been uploaded for <span className="font-mono-tabular font-semibold">{tdsPreviewProduct.product_code}</span> yet. You can upload one in the Products &amp; TDS module.
                  </div>

                  {tdsPreviewProduct.specs && Object.keys(tdsPreviewProduct.specs).length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-700 mb-2">
                        Recorded Specifications &amp; Acceptance Limits
                      </h4>
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 text-slate-500 text-left">
                            <tr>
                              <th className="px-3 py-2">Parameter</th>
                              <th className="px-3 py-2 text-right">Target</th>
                              <th className="px-3 py-2 text-right">Min (LSL)</th>
                              <th className="px-3 py-2 text-right">Max (USL)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {Object.entries(tdsPreviewProduct.specs).map(([k, v]: [string, any]) => (
                              <tr key={k}>
                                <td className="px-3 py-2 font-medium text-slate-800">{k}</td>
                                <td className="px-3 py-2 text-right font-mono-tabular">{v?.target ?? '-'}</td>
                                <td className="px-3 py-2 text-right font-mono-tabular">{v?.min ?? '-'}</td>
                                <td className="px-3 py-2 text-right font-mono-tabular">{v?.max ?? '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
