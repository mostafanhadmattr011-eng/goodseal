import React, { useEffect, useState } from 'react';
import { CheckCircle, Download, Edit3, Eye, FileText, History, Plus, Search, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, fetchProtectedBlobUrl, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import { StatusText } from './StatusText.tsx';

interface ProductRecord {
  id: number;
  product_code: string;
  product_name: string;
  category: string;
  machine_type: string;
  customer_id: number | null;
  customer_name: string | null;
  dimensions: Record<string, any>;
  material_structure: string;
  specs: Record<string, any>;
  tds_file_path: string | null;
  tds_file_name: string | null;
  revision_no: number;
  approval_status: 'Draft' | 'Approved' | 'Obsolete';
  approved_by: string | null;
  approved_at: string | null;
  is_demo: number;
}

const MACHINE_TYPES = [
  'Single-Lane & 4-Lane Bag Making',
  'Single-Lane Bag Making',
  '4-Lane Bag Making',
  'MAP Bag Making',
  'Pouch Bag Making',
  'Blown Film',
  'Slitter',
  'Lamination',
];

export function ProductsModule({ permissions }: { permissions: PermissionMatrix }) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: number; customer_name: string }>>([]);
  const [search, setSearch] = useState('');
  const [machineFilter, setMachineFilter] = useState('');
  const [tab, setTab] = useState<'Approved' | 'Draft' | 'All'>('Approved');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [revisionsModal, setRevisionsModal] = useState<{ product: ProductRecord; rows: any[] } | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<ProductRecord | null>(null);
  const [tdsPreviewProduct, setTdsPreviewProduct] = useState<ProductRecord | null>(null);
  const [tdsPreviewUrl, setTdsPreviewUrl] = useState<string | null>(null);
  const [tdsPreviewType, setTdsPreviewType] = useState<string>('');
  const [tdsLoading, setTdsLoading] = useState(false);
  const [tdsError, setTdsError] = useState<string | null>(null);

  // Form state
  const [productCode, setProductCode] = useState('');
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState<'Bag' | 'Film' | 'Pouch' | 'Laminated'>('Bag');
  const [machineType, setMachineType] = useState(MACHINE_TYPES[0]);
  const [customerId, setCustomerId] = useState<string>('');
  const [materialStructure, setMaterialStructure] = useState('');
  const [changeNotes, setChangeNotes] = useState('');
  const [tdsFile, setTdsFile] = useState<{ file_path: string; file_name: string } | null>(null);

  // Dimensions (Bag vs Film)
  const [lengthCm, setLengthCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [caCm, setCaCm] = useState('');
  const [stCm, setStCm] = useState('');
  const [totalThicknessUm, setTotalThicknessUm] = useState('');
  const [sealingWidthMm, setSealingWidthMm] = useState('');
  const [toleranceMm, setToleranceMm] = useState('5');
  const [crossSealTarget, setCrossSealTarget] = useState('25');
  const [sideSealTarget, setSideSealTarget] = useState('24');

  async function loadData() {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        apiFetch<ProductRecord[]>('/api/products'),
        apiFetch<Array<{ id: number; customer_name: string }>>('/api/customers'),
      ]);
      setProducts(pRes);
      setCustomers(cRes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    return () => {
      if (tdsPreviewUrl) URL.revokeObjectURL(tdsPreviewUrl);
    };
  }, [tdsPreviewUrl]);

  async function openTdsPreview(p: ProductRecord) {
    if (tdsPreviewUrl) {
      URL.revokeObjectURL(tdsPreviewUrl);
      setTdsPreviewUrl(null);
    }
    setTdsPreviewProduct(p);
    setTdsPreviewType('');
    setTdsError(null);
    if (!p.tds_file_path) {
      setTdsLoading(false);
      return;
    }
    setTdsLoading(true);
    try {
      const { url, contentType } = await fetchProtectedBlobUrl(p.tds_file_path);
      setTdsPreviewUrl(url);
      setTdsPreviewType(contentType);
    } catch (err: unknown) {
      setTdsError(err instanceof Error ? err.message : 'Unable to load TDS document');
    } finally {
      setTdsLoading(false);
    }
  }

  function closeTdsPreview() {
    if (tdsPreviewUrl) URL.revokeObjectURL(tdsPreviewUrl);
    setTdsPreviewUrl(null);
    setTdsPreviewType('');
    setTdsError(null);
    setTdsPreviewProduct(null);
  }

  function openNewForm() {
    setEditingId(null);
    setProductCode('');
    setProductName('');
    setCategory('Bag');
    setMachineType(MACHINE_TYPES[0]);
    setCustomerId('');
    setMaterialStructure('');
    setLengthCm('');
    setWidthCm('');
    setCaCm('');
    setStCm('');
    setTotalThicknessUm('');
    setSealingWidthMm('');
    setToleranceMm('5');
    setCrossSealTarget('25');
    setSideSealTarget('24');
    setTdsFile(null);
    setChangeNotes('');
    setShowForm(true);
  }

  function openEditForm(p: ProductRecord) {
    setEditingId(p.id);
    setProductCode(p.product_code);
    setProductName(p.product_name);
    setCategory((p.category as any) || 'Bag');
    setMachineType(p.machine_type);
    setCustomerId(p.customer_id ? String(p.customer_id) : '');
    setMaterialStructure(p.material_structure || '');
    setLengthCm(String(p.dimensions?.length_cm ?? ''));
    setWidthCm(String(p.dimensions?.width_cm ?? ''));
    setCaCm(String(p.dimensions?.ca_cm ?? ''));
    setStCm(String(p.dimensions?.st_cm ?? ''));
    setTotalThicknessUm(String(p.dimensions?.total_thickness_um ?? p.dimensions?.thickness_um ?? ''));
    setSealingWidthMm(String(p.dimensions?.sealing_width_mm ?? ''));
    setToleranceMm(String(p.dimensions?.tolerance_mm ?? '5'));
    setCrossSealTarget(String(p.specs?.cross_seal_n?.target ?? '25'));
    setSideSealTarget(String(p.specs?.side_seal_n?.target ?? '24'));
    setTdsFile(p.tds_file_path ? { file_path: p.tds_file_path, file_name: p.tds_file_name || 'TDS' } : null);
    setChangeNotes('');
    setShowForm(true);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadFile(file);
      setTdsFile({ file_path: uploaded.file_path, file_name: uploaded.file_name });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numWidth = Number(widthCm) || 0;
    const numThick = Number(totalThicknessUm) || 0;
    const numLength = Number(lengthCm) || 0;
    const tolCm = (Number(toleranceMm) || 5) / 10;

    const dimensions =
      category === 'Film'
        ? { width_cm: numWidth, thickness_um: numThick, tolerance_mm: Number(toleranceMm) || 3 }
        : {
            length_cm: numLength,
            width_cm: numWidth,
            ca_cm: Number(caCm) || 0,
            st_cm: Number(stCm) || 0,
            total_thickness_um: numThick,
            sealing_width_mm: Number(sealingWidthMm) || 8,
            tolerance_mm: Number(toleranceMm) || 5,
          };

    const crossTarget = Number(crossSealTarget) || 25;
    const sideTarget = Number(sideSealTarget) || 24;

    const specs: Record<string, any> = {
      total_thickness_um: {
        target: numThick,
        min: Math.round(numThick * 0.93 * 10) / 10,
        max: Math.round(numThick * 1.07 * 10) / 10,
        tol_pct: 7,
      },
      thickness_um: {
        target: numThick,
        min: Math.round(numThick * 0.95 * 10) / 10,
        max: Math.round(numThick * 1.05 * 10) / 10,
        tol_pct: 5,
      },
      internal_width_cm: {
        target: numWidth,
        min: Math.round((numWidth - tolCm) * 100) / 100,
        max: Math.round((numWidth + tolCm) * 100) / 100,
        tol_mm: Number(toleranceMm) || 5,
      },
    };
    if (category !== 'Film') {
      specs.internal_length_cm = {
        target: numLength,
        min: Math.round((numLength - tolCm) * 100) / 100,
        max: Math.round((numLength + tolCm) * 100) / 100,
        tol_mm: Number(toleranceMm) || 5,
      };
      specs.cross_seal_n = {
        target: crossTarget,
        min: Math.round(crossTarget * 0.9 * 10) / 10,
        max: Math.round(crossTarget * 1.1 * 10) / 10,
        tol_pct: 10,
      };
      specs.side_seal_n = {
        target: sideTarget,
        min: Math.round(sideTarget * 0.9 * 10) / 10,
        max: Math.round(sideTarget * 1.1 * 10) / 10,
        tol_pct: 10,
      };
    }

    const payload = {
      product_code: productCode,
      product_name: productName,
      category,
      machine_type: machineType,
      customer_id: customerId ? Number(customerId) : null,
      dimensions,
      material_structure: materialStructure,
      specs,
      tds_file_path: tdsFile?.file_path || null,
      tds_file_name: tdsFile?.file_name || null,
      change_notes: changeNotes,
    };

    try {
      if (editingId) {
        await apiFetch(`/api/products/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/api/products', { method: 'POST', body: JSON.stringify(payload) });
      }
      setShowForm(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  }

  async function handleApprove(id: number) {
    try {
      await apiFetch(`/api/products/${id}/approve`, { method: 'POST' });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  }

  async function openRevisions(p: ProductRecord) {
    try {
      const rows = await apiFetch<any[]>(`/api/products/${p.id}/revisions`);
      setRevisionsModal({ product: p, rows });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not fetch revisions');
    }
  }

  const filtered = products.filter((p) => {
    if (tab !== 'All' && p.approval_status !== tab) return false;
    if (machineFilter) {
      if (machineFilter === 'Single-Lane Bag Making' || machineFilter === '4-Lane Bag Making') {
        if (p.machine_type !== machineFilter && p.machine_type !== 'Single-Lane & 4-Lane Bag Making') return false;
      } else if (p.machine_type !== machineFilter) {
        return false;
      }
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.product_code.toLowerCase().includes(q) ||
        p.product_name.toLowerCase().includes(q) ||
        p.machine_type.toLowerCase().includes(q) ||
        (p.material_structure || '').toLowerCase().includes(q) ||
        (p.customer_name || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Product Technical Documentation &amp; TDS Library</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Controlled product specifications, bag/film dimensions, material structures, and approved Technical Data Sheets (F-33/08).
          </p>
        </div>
        {permissions.products.create && (
          <button
            type="button"
            onClick={openNewForm}
            className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Register Product / TDS</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {/* Filter Bar — Separates Approved from Draft documents */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(['Approved', 'Draft', 'All'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'Approved' ? 'Approved TDS Documents' : t === 'Draft' ? 'Draft Documents' : 'All Products'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name, machine, customer..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-[#165C63]"
            />
          </div>
          <select
            value={machineFilter}
            onChange={(e) => setMachineFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Machine Types</option>
            {MACHINE_TYPES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <span className="text-[11px] font-mono-tabular text-slate-500 px-2">{filtered.length} products</span>
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Code</th>
                <th className="px-4 py-3 font-medium">Product Name</th>
                <th className="px-4 py-3 font-medium">Machine / Category</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Dimensions (L-W-CA-ST-Thk-Seal)</th>
                <th className="px-4 py-3 font-medium">Rev</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Loading technical documentation...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No matching products found in {tab} view.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const d = p.dimensions || {};
                  const dimLabel =
                    p.category === 'Film'
                      ? `W: ${d.width_cm ?? '-'}cm · Thk: ${d.thickness_um ?? '-'}µm`
                      : `${d.length_cm ?? '-'}×${d.width_cm ?? '-'}cm · CA:${d.ca_cm ?? '-'} · ST:${d.st_cm ?? '-'} · ${d.total_thickness_um ?? '-'}µm · Seal:${d.sealing_width_mm ?? '-'}mm`;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-tabular font-semibold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openTdsPreview(p)}
                          className="text-[#165C63] hover:text-[#0F1E36] hover:underline inline-flex items-center gap-1"
                          title={p.tds_file_path ? 'Click to view uploaded TDS PDF' : 'View specifications'}
                        >
                          <span>{p.product_code}</span>
                          {p.tds_file_path && <FileText className="w-3 h-3 text-sky-600" />}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedDetail(p)}
                          className="font-semibold text-slate-900 hover:text-[#165C63] text-left"
                        >
                          {p.product_name}
                        </button>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">{p.material_structure}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        <div>{p.machine_type}</div>
                        <div className="text-[11px] text-slate-400">{p.category}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{p.customer_name || 'General'}</td>
                      <td className="px-4 py-3 font-mono-tabular text-[11px] text-slate-700 whitespace-nowrap">{dimLabel}</td>
                      <td className="px-4 py-3 font-mono-tabular">R{p.revision_no}</td>
                      <td className="px-4 py-3">
                        <StatusText value={p.approval_status} />
                        {p.approved_at && (
                          <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">{p.approved_at}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {p.tds_file_path && (
                          <>
                            <button
                              type="button"
                              onClick={() => openTdsPreview(p)}
                              className="text-[#165C63] hover:underline inline-flex items-center gap-1"
                              title="Preview TDS Document"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadProtectedFile(p.tds_file_path!, p.tds_file_name || `${p.product_code}_TDS.pdf`)}
                              className="text-sky-700 hover:underline inline-flex items-center gap-1"
                              title="Download TDS File"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>TDS</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openRevisions(p)}
                          className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                          title="Revision History"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {permissions.products.edit && (
                          <button
                            type="button"
                            onClick={() => openEditForm(p)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                            title="Edit Product"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {p.approval_status !== 'Approved' && permissions.products.approve && (
                          <button
                            type="button"
                            onClick={() => handleApprove(p.id)}
                            className="text-emerald-700 font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Detail Drawer/Modal */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-mono-tabular text-[#165C63] font-semibold">
                  {selectedDetail.product_code} · Rev {selectedDetail.revision_no}
                </div>
                <h3 className="text-lg font-bold text-slate-900">{selectedDetail.product_name}</h3>
              </div>
              <div className="flex items-center gap-2">
                {selectedDetail.tds_file_path && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedDetail;
                      setSelectedDetail(null);
                      openTdsPreview(target);
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-[#165C63] text-white rounded-lg hover:bg-[#114a50] inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open TDS PDF</span>
                  </button>
                )}
                <button type="button" onClick={() => setSelectedDetail(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500">Machine Type:</span>{' '}
                <span className="font-semibold text-slate-900">{selectedDetail.machine_type}</span>
              </div>
              <div>
                <span className="text-slate-500">Customer:</span>{' '}
                <span className="font-semibold text-slate-900">{selectedDetail.customer_name || 'General'}</span>
              </div>
              {selectedDetail.dimensions?.volume && (
                <div>
                  <span className="text-slate-500">Volume:</span>{' '}
                  <span className="font-semibold text-slate-900">{selectedDetail.dimensions.volume}</span>
                </div>
              )}
              {selectedDetail.dimensions?.irradiation && (
                <div>
                  <span className="text-slate-500">Irradiation:</span>{' '}
                  <span className="font-semibold text-slate-900">{selectedDetail.dimensions.irradiation}</span>
                </div>
              )}
              {selectedDetail.dimensions?.pcs_per_box && (
                <div>
                  <span className="text-slate-500">Packaging:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {selectedDetail.dimensions.pcs_per_box} pcs/box · {selectedDetail.dimensions.box_gross_weight_kg ?? '-'} kg/box
                  </span>
                </div>
              )}
              {selectedDetail.dimensions?.pallet_gross_weight_kg && (
                <div>
                  <span className="text-slate-500">Pallet Gross Wt:</span>{' '}
                  <span className="font-semibold text-slate-900">{selectedDetail.dimensions.pallet_gross_weight_kg} kg</span>
                </div>
              )}
              <div className="col-span-2">
                <span className="text-slate-500">Material Structure:</span>{' '}
                <span className="font-medium text-slate-900">{selectedDetail.material_structure}</span>
              </div>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Controlled Specifications &amp; Acceptance Limits</h4>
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
                    {Object.entries(selectedDetail.specs || {}).map(([k, v]: [string, any]) => (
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
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Product & Create New Revision' : 'Register New Product & TDS'}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product Code *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingId)}
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value)}
                    placeholder="e.g. BG05005"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. 5 LT Aseptic Bag"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Bag">Bag</option>
                    <option value="Film">Film</option>
                    <option value="Pouch">Pouch</option>
                    <option value="Laminated">Laminated</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Machine Type *</label>
                  <select
                    value={machineType}
                    onChange={(e) => setMachineType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {MACHINE_TYPES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer</label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">General / Stock</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.customer_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Material Structure</label>
                  <input
                    type="text"
                    value={materialStructure}
                    onChange={(e) => setMaterialStructure(e.target.value)}
                    placeholder="e.g. PET.MET 90µ / EVOH 70µ / PE 70µ"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Dimensions based on Film vs Bag */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="font-semibold text-slate-800">
                  {category === 'Film'
                    ? 'Film Dimensions (Width & Thickness)'
                    : 'Bag Dimensions (Length - Width - CA - ST - Total Thickness - Sealing Width)'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {category !== 'Film' && (
                    <div>
                      <label className="block text-slate-600 mb-1">Length (cm)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={lengthCm}
                        onChange={(e) => setLengthCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-slate-600 mb-1">Width (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={widthCm}
                      onChange={(e) => setWidthCm(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                    />
                  </div>
                  {category !== 'Film' && (
                    <>
                      <div>
                        <label className="block text-slate-600 mb-1">CA Spout-Side (cm)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={caCm}
                          onChange={(e) => setCaCm(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">ST Spout-Top (cm)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={stCm}
                          onChange={(e) => setStCm(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="block text-slate-600 mb-1">Total Thickness (µm)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={totalThicknessUm}
                      onChange={(e) => setTotalThicknessUm(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                    />
                  </div>
                  {category !== 'Film' && (
                    <div>
                      <label className="block text-slate-600 mb-1">Sealing Width (mm)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={sealingWidthMm}
                        onChange={(e) => setSealingWidthMm(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-slate-600 mb-1">Dim. Tolerance (±mm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={toleranceMm}
                      onChange={(e) => setToleranceMm(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                    />
                  </div>
                  {category !== 'Film' && (
                    <>
                      <div>
                        <label className="block text-slate-600 mb-1">Cross Seal Target (N/15mm)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={crossSealTarget}
                          onChange={(e) => setCrossSealTarget(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Side Seal Target (N/15mm)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={sideSealTarget}
                          onChange={(e) => setSideSealTarget(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Upload TDS Document (PDF, Word, or Excel)</label>
                <div className="flex items-center gap-3">
                  <label className="px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-200 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose TDS File</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  {tdsFile && (
                    <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" />
                      {tdsFile.file_name}
                    </span>
                  )}
                </div>
              </div>

              {editingId && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Revision Change Notes</label>
                  <input
                    type="text"
                    value={changeNotes}
                    onChange={(e) => setChangeNotes(e.target.value)}
                    placeholder="Reason for specification update"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d]"
                >
                  {editingId ? 'Save New Draft Revision' : 'Save Product as Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revisions Modal */}
      {revisionsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Revision History — {revisionsModal.product.product_code}
              </h3>
              <button type="button" onClick={() => setRevisionsModal(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
              {revisionsModal.rows.map((r) => (
                <div key={r.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Revision {r.revision_no} · {r.change_notes || 'Updated'}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      Edited by {r.edited_by} {r.approved_by ? `· Approved by ${r.approved_by}` : '· Pending Approval'}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular text-slate-400 shrink-0">
                    {r.created_at.slice(0, 10)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TDS Document Preview Modal (triggered on Product Code click) */}
      {tdsPreviewProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#165C63] font-semibold">
                  <span>{tdsPreviewProduct.product_code}</span>
                  <span>·</span>
                  <span>Rev {tdsPreviewProduct.revision_no}</span>
                  <span>·</span>
                  <span>{tdsPreviewProduct.machine_type}</span>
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
                        tdsPreviewProduct.tds_file_path!,
                        tdsPreviewProduct.tds_file_name || `${tdsPreviewProduct.product_code}_TDS.pdf`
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
                    <div className="py-16 text-center text-xs text-slate-500">Loading TDS document...</div>
                  ) : tdsError ? (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{tdsError}</div>
                  ) : tdsPreviewUrl &&
                    (tdsPreviewType.includes('pdf') ||
                      (tdsPreviewProduct.tds_file_name || tdsPreviewProduct.tds_file_path).toLowerCase().endsWith('.pdf')) ? (
                    <iframe
                      src={tdsPreviewUrl}
                      title={`TDS ${tdsPreviewProduct.product_code}`}
                      className="w-full h-[64vh] rounded-lg border border-slate-200 bg-slate-50"
                    />
                  ) : tdsPreviewUrl &&
                    (tdsPreviewType.startsWith('image/') ||
                      /\.(png|jpe?g|webp)$/i.test(tdsPreviewProduct.tds_file_name || tdsPreviewProduct.tds_file_path)) ? (
                    <div className="flex justify-center bg-slate-50 border border-slate-200 rounded-lg p-4">
                      <img
                        src={tdsPreviewUrl}
                        alt={`TDS ${tdsPreviewProduct.product_code}`}
                        className="max-h-[64vh] object-contain rounded"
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
                            tdsPreviewProduct.tds_file_path!,
                            tdsPreviewProduct.tds_file_name || `${tdsPreviewProduct.product_code}_TDS`
                          )
                        }
                        className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download TDS File</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  No TDS document file has been uploaded for{' '}
                  <span className="font-mono-tabular font-semibold">{tdsPreviewProduct.product_code}</span> yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
