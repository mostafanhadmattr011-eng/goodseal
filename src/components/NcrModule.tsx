import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, Languages, Paperclip, Plus, Printer, Search, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import { exportOfficialNcrPdf, exportTableToPdf } from '../utils/export.ts';
import { OPERATOR_UI, type OperatorLang } from '../utils/i18nOperator.ts';
import { ProtectedImage } from './ProtectedImage.tsx';
import { StatusText } from './StatusText.tsx';

type NcrType = 'Internal' | 'Supplier' | 'Customer Complaint';

const NCR_STATUSES = ['Open', 'Under Investigation', 'Action in Progress', 'Pending Verification', 'Closed'];
const SUPPLIER_MATERIAL_CATEGORIES = [
  'Resin / Polymer Granules',
  'Film Rolls',
  'Pallets',
  'Cartons & Corrugated Boxes',
  'Adhesive Tape & Labels',
  'Fitments / Spouts / Caps',
  'Inks & Solvents',
  'Other Auxiliary Material',
];

const NCR_TYPE_META: Record<NcrType, { tabLabel: string; buttonLabel: string; description: string }> = {
  Internal: {
    tabLabel: '1. Internal NCRs',
    buttonLabel: 'Create Internal NCR',
    description: 'Internal plant process deviations (blown film, bag making, slitting, hygiene, dispatch).',
  },
  Supplier: {
    tabLabel: '2. Supplier NCRs',
    buttonLabel: 'Create Supplier NCR',
    description: 'Incoming supplier non-conformances (resin, pallets, rolls, cartons, tape, spouts).',
  },
  'Customer Complaint': {
    tabLabel: '3. Customer Complaints NCR',
    buttonLabel: 'Create Customer Complaint NCR',
    description: 'Formal customer complaint NCRs with root-cause analysis and CAPA verification.',
  },
};

export function NcrModule({ permissions }: { permissions: PermissionMatrix }) {
  const [ncrs, setNcrs] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [ncrTab, setNcrTab] = useState<NcrType>('Internal');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [printItem, setPrintItem] = useState<any | null>(null);
  const [opLang, setOpLang] = useState<OperatorLang>('en');

  const [form, setForm] = useState({
    ncr_type: 'Internal' as NcrType,
    ncr_date: new Date().toISOString().slice(0, 10),
    source: 'In-Process QC Inspection',
    department: 'Quality',
    reference_spec: 'ISO9001-22000',
    product_code: '',
    product_name: '',
    customer_name: '',
    supplier_name: '',
    material_category: SUPPLIER_MATERIAL_CATEGORIES[0],
    batch_no: '',
    machine_name: '',
    defect_classification: '',
    quantity_affected: 0,
    unit: 'PCS',
    problem_description: '',
    immediate_correction: '',
    responsible_person: '',
    target_date: '',
    attachments: [] as Array<{ file_path: string; file_name: string }>,
  });

  async function loadNcrs() {
    try {
      const [ncrData, supData, custData] = await Promise.all([
        apiFetch<any[]>('/api/ncrs'),
        apiFetch<any[]>('/api/suppliers').catch(() => []),
        apiFetch<any[]>('/api/customers').catch(() => []),
      ]);
      setNcrs(ncrData);
      setSuppliers(supData);
      setCustomers(custData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load NCRs');
    }
  }

  useEffect(() => {
    loadNcrs();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const activeType = form.ncr_type || ncrTab;
    const computedSource =
      activeType === 'Supplier' && form.material_category
        ? `Supplier (${form.material_category})`
        : form.source;
    try {
      await apiFetch('/api/ncrs', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          ncr_type: activeType,
          source: computedSource,
        }),
      });
      setNcrTab(activeType);
      setShowCreate(false);
      await loadNcrs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create NCR');
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    setError(null);
    try {
      await apiFetch(`/api/ncrs/${editItem.id}`, {
        method: 'PUT',
        body: JSON.stringify(editItem),
      });
      setEditItem(null);
      await loadNcrs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const normalizeType = (t: string): NcrType => {
    if (t === 'Supplier') return 'Supplier';
    if (t === 'Customer Complaint' || t === 'External') return 'Customer Complaint';
    return 'Internal';
  };

  const filtered = ncrs.filter((n) => {
    if (normalizeType(n.ncr_type) !== ncrTab) return false;
    if (statusFilter && n.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        n.ncr_no.toLowerCase().includes(q) ||
        (n.product_code || '').toLowerCase().includes(q) ||
        (n.customer_name || '').toLowerCase().includes(q) ||
        (n.supplier_name || '').toLowerCase().includes(q) ||
        (n.batch_no || '').toLowerCase().includes(q) ||
        n.problem_description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const overdueCount = filtered.filter((n) => n.status !== 'Closed' && n.target_date && n.target_date < today).length;

  function openCreateModal() {
    setForm({
      ncr_type: ncrTab,
      ncr_date: today,
      source:
        ncrTab === 'Customer Complaint'
          ? 'Customer Complaint'
          : ncrTab === 'Supplier'
            ? 'Incoming Material Inspection'
            : 'In-Process QC Inspection',
      department: ncrTab === 'Supplier' ? 'Procurement / Receiving QC' : 'Quality',
      reference_spec: 'ISO9001-22000',
      product_code: '',
      product_name: '',
      customer_name: '',
      supplier_name: '',
      material_category: SUPPLIER_MATERIAL_CATEGORIES[0],
      batch_no: '',
      machine_name: '',
      defect_classification: '',
      quantity_affected: 0,
      unit: ncrTab === 'Supplier' ? 'KG' : 'PCS',
      problem_description: '',
      immediate_correction: '',
      responsible_person: '',
      target_date: '',
      attachments: [],
    });
    setShowCreate(true);
  }

  function exportAllPdf() {
    const openCount = filtered.filter((n) => n.status !== 'Closed').length;
    const closedCount = filtered.filter((n) => n.status === 'Closed').length;
    exportTableToPdf({
      filename: `GoodSeal_${ncrTab.replace(/\s+/g, '_')}_NCR_Report`,
      title: `${ncrTab} Non-Conformance Reports`,
      formCode: 'F-17/01',
      subtitle: `Classification: ${ncrTab}  ·  Filter Status: ${statusFilter || 'All'}  ·  Records: ${filtered.length}`,
      kpis: [
        { label: 'Total NCRs', value: filtered.length },
        { label: 'Open / In Progress', value: openCount, accentRgb: openCount > 0 ? [185, 28, 28] : [4, 120, 87] },
        { label: 'Overdue CAPA', value: overdueCount, accentRgb: overdueCount > 0 ? [185, 28, 28] : [4, 120, 87] },
        { label: 'Closed & Verified', value: closedCount, accentRgb: [4, 120, 87] },
      ],
      headers: [
        'NCR No',
        'Date',
        'Product / Batch',
        ncrTab === 'Supplier' ? 'Supplier & Material' : ncrTab === 'Customer Complaint' ? 'Customer' : 'Department / Line',
        'Defect & Root Cause',
        'Corrective Action',
        'Qty',
        'Target Date',
        'Status',
      ],
      rows: filtered.map((n) => [
        n.ncr_no,
        n.ncr_date,
        `${n.product_code || n.product_name || '-'}\nBatch: ${n.batch_no || '-'}`,
        ncrTab === 'Supplier'
          ? `${n.supplier_name || '-'}\n${n.source || ''}`
          : ncrTab === 'Customer Complaint'
            ? n.customer_name || '-'
            : `${n.department || '-'}${n.machine_name ? ` / ${n.machine_name}` : ''}`,
        `${n.defect_classification}\nRC: ${n.root_cause_analysis || 'Pending'}`,
        n.corrective_action || 'Pending',
        `${n.quantity_affected} ${n.unit}`,
        n.target_date || '-',
        n.status,
      ]),
      landscape: true,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Non-Conformance Report (NCR) Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Classified into Internal Plant NCRs, Supplier NCRs (resin, pallets, rolls, cartons, tape), and Customer Complaint NCRs (Form F-17/01).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpLang((prev) => (prev === 'en' ? 'ar' : 'en'))}
            className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap ${
              opLang === 'ar'
                ? 'bg-teal-50 border-[#165C63] text-[#0F1E36]'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
            title="Switch NCR submission form labels between English and Arabic"
          >
            <Languages className="w-3.5 h-3.5 text-[#165C63]" />
            <span>{opLang === 'ar' ? 'العربية (مفعّلة)' : 'EN / العربية'}</span>
          </button>
          {permissions.ncrs.create && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{NCR_TYPE_META[ncrTab].buttonLabel}</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 no-print">{error}</div>}

      {overdueCount > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2 no-print">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>{overdueCount}</strong> {ncrTab} NCR action(s) have passed their target completion date and require urgent verification.
          </span>
        </div>
      )}

      {/* 3-Type Section Tabs & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['Internal', 'Supplier', 'Customer Complaint'] as NcrType[]).map((t) => {
              const count = ncrs.filter((n) => normalizeType(n.ncr_type) === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNcrTab(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    ncrTab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {NCR_TYPE_META[t].tabLabel} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search NCR no, supplier, customer, batch..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-60"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              {NCR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={exportAllPdf}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-red-700" />
              <span>PDF Report</span>
            </button>
          </div>
        </div>
        <div className="text-[11px] text-slate-500">{NCR_TYPE_META[ncrTab].description}</div>
      </div>

      {/* NCR Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">NCR No</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Product / Batch</th>
                <th className="px-4 py-3 font-medium">
                  {ncrTab === 'Supplier' ? 'Supplier / Material' : ncrTab === 'Customer Complaint' ? 'Customer / Source' : 'Department / Source'}
                </th>
                <th className="px-4 py-3 font-medium">Defect &amp; Description</th>
                <th className="px-4 py-3 font-medium">Target Date</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No {ncrTab} NCRs match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((n) => {
                  const isOverdue = n.status !== 'Closed' && n.target_date && n.target_date < today;
                  const partyPrimary =
                    ncrTab === 'Supplier'
                      ? n.supplier_name || n.department
                      : ncrTab === 'Customer Complaint'
                        ? n.customer_name || n.department
                        : n.department || n.machine_name;
                  return (
                    <tr key={n.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0F1E36] whitespace-nowrap">
                        {n.ncr_no}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">{n.ncr_date}</td>
                      <td className="px-4 py-3">
                        <div className="font-mono-tabular font-semibold text-slate-900">{n.product_code || n.product_name || '-'}</div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">Batch: {n.batch_no || '-'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{partyPrimary}</div>
                        <div className="text-[11px] text-slate-500">{n.source}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-semibold text-slate-900">{n.defect_classification}</div>
                        <div className="text-[11px] text-slate-600 truncate">{n.problem_description}</div>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                        <span className={isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                          {n.target_date || '-'}
                        </span>
                        {isOverdue && <div className="text-[10px] text-red-700 font-semibold">Overdue</div>}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText value={n.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => exportOfficialNcrPdf(n)}
                          className="text-red-700 hover:text-red-900 inline-flex items-center"
                          title="Download Official F-17/01 PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintItem(n)}
                          className="text-slate-600 hover:text-slate-900 inline-flex items-center"
                          title="Print F-17/01 Report"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {permissions.ncrs.edit && (
                          <button
                            type="button"
                            onClick={() => setEditItem({ ...n })}
                            className="text-[#165C63] font-semibold hover:underline"
                          >
                            Manage / CAPA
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

      {/* Create NCR Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4 gap-3">
              <h3 className="text-base font-bold text-slate-900">Create {form.ncr_type} Non-Conformance Report (F-17/01)</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpLang((prev) => (prev === 'en' ? 'ar' : 'en'))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border inline-flex items-center gap-1 ${
                    opLang === 'ar'
                      ? 'bg-teal-50 border-[#165C63] text-[#0F1E36]'
                      : 'bg-slate-50 border-slate-300 text-slate-700'
                  }`}
                >
                  <Languages className="w-3.5 h-3.5 text-[#165C63]" />
                  <span>{opLang === 'ar' ? 'English + العربية' : 'EN / العربية'}</span>
                </button>
                <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              {opLang === 'ar' && (
                <div dir="rtl" className="p-2.5 bg-teal-50/60 border border-[#165C63]/30 rounded-lg text-[11px] text-[#0F1E36]">
                  {OPERATOR_UI.ncr.typeTip[form.ncr_type]}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.classification.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.classification.ar}</span>}
                  </label>
                  <select
                    value={form.ncr_type}
                    onChange={(e) => {
                      const nextType = e.target.value as NcrType;
                      setForm({
                        ...form,
                        ncr_type: nextType,
                        source:
                          nextType === 'Customer Complaint'
                            ? 'Customer Complaint'
                            : nextType === 'Supplier'
                              ? 'Incoming Material Inspection'
                              : 'In-Process QC Inspection',
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="Internal">1. Internal NCR (Plant Process)</option>
                    <option value="Supplier">2. Supplier NCR (Materials)</option>
                    <option value="Customer Complaint">3. Customer Complaint NCR</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.ncrDate.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.ncrDate.ar}</span>}
                  </label>
                  <input type="date" required value={form.ncr_date} onChange={(e) => setForm({ ...form, ncr_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.department.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.department.ar}</span>}
                  </label>
                  <input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>

                {form.ncr_type === 'Supplier' ? (
                  <>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {OPERATOR_UI.ncr.supplierName.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.supplierName.ar}</span>}
                      </label>
                      <input
                        required
                        list="ncr-suppliers-list"
                        value={form.supplier_name}
                        onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
                        placeholder="Select or type supplier..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                      <datalist id="ncr-suppliers-list">
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.supplier_name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {OPERATOR_UI.ncr.materialCategory.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.materialCategory.ar}</span>}
                      </label>
                      <select
                        value={form.material_category}
                        onChange={(e) => setForm({ ...form, material_category: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {SUPPLIER_MATERIAL_CATEGORIES.map((mc) => (
                          <option key={mc} value={mc}>{mc}</option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : form.ncr_type === 'Customer Complaint' ? (
                  <>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {OPERATOR_UI.ncr.customerName.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.customerName.ar}</span>}
                      </label>
                      <input
                        required
                        list="ncr-customers-list"
                        value={form.customer_name}
                        onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                        placeholder="Select or type customer..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                      <datalist id="ncr-customers-list">
                        {customers.map((c) => (
                          <option key={c.id} value={c.customer_name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {OPERATOR_UI.ncr.complaintSource.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.complaintSource.ar}</span>}
                      </label>
                      <input required value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {OPERATOR_UI.ncr.processSource.en}
                      {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.processSource.ar}</span>}
                    </label>
                    <input required value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.productCode.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.productCode.ar}</span>}
                  </label>
                  <input dir="ltr" value={form.product_code} onChange={(e) => setForm({ ...form, product_code: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.productName.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.productName.ar}</span>}
                  </label>
                  <input value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.batchNo.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.batchNo.ar}</span>}
                  </label>
                  <input dir="ltr" value={form.batch_no} onChange={(e) => setForm({ ...form, batch_no: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.machineName.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.machineName.ar}</span>}
                  </label>
                  <input value={form.machine_name} onChange={(e) => setForm({ ...form, machine_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.defectClass.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.defectClass.ar}</span>}
                  </label>
                  <input required value={form.defect_classification} onChange={(e) => setForm({ ...form, defect_classification: e.target.value })} placeholder="e.g. Seal Strength / Damaged Pallets" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.qtyAffected.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.qtyAffected.ar}</span>}
                  </label>
                  <input type="number" dir="ltr" value={form.quantity_affected} onChange={(e) => setForm({ ...form, quantity_affected: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.unit.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.unit.ar}</span>}
                  </label>
                  <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.targetDate.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.targetDate.ar}</span>}
                  </label>
                  <input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.ncr.description.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.description.ar}</span>}
                </label>
                <textarea required rows={3} value={form.problem_description} onChange={(e) => setForm({ ...form, problem_description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.ncr.containment.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.containment.ar}</span>}
                </label>
                <textarea rows={2} value={form.immediate_correction} onChange={(e) => setForm({ ...form, immediate_correction: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{opLang === 'ar' ? OPERATOR_UI.ncr.attachEvidence.ar : OPERATOR_UI.ncr.attachEvidence.en}</span>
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
                {form.attachments.length > 0 && (
                  <div className="mt-1 text-emerald-700">{form.attachments.map((a) => a.file_name).join(', ')}</div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 border border-slate-300 rounded-lg">
                  {opLang === 'ar' ? OPERATOR_UI.ncr.cancel.ar : OPERATOR_UI.ncr.cancel.en}
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">
                  {opLang === 'ar' ? OPERATOR_UI.ncr.submitNcr.ar : OPERATOR_UI.ncr.submitNcr.en}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage / CAPA / Investigation / Verification Modal */}
      {editItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4 gap-3">
              <div>
                <div className="text-xs font-mono-tabular text-[#165C63] font-semibold">
                  {editItem.ncr_no} · {editItem.ncr_type}
                </div>
                <h3 className="text-base font-bold text-slate-900">{editItem.defect_classification}</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setOpLang('en')}
                    className={`px-2 py-0.5 rounded-md ${opLang === 'en' ? 'bg-[#0F1E36] text-white' : 'text-slate-600'}`}
                  >
                    {OPERATOR_UI.langToggleEn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpLang('ar')}
                    className={`px-2 py-0.5 rounded-md ${opLang === 'ar' ? 'bg-[#165C63] text-white' : 'text-slate-600'}`}
                  >
                    {OPERATOR_UI.langToggleAr}
                  </button>
                </div>
                <button type="button" onClick={() => setEditItem(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <form onSubmit={handleUpdate} className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                {editItem.problem_description}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.status.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.status.ar}</span>}
                  </label>
                  <select
                    value={editItem.status}
                    onChange={(e) => setEditItem({ ...editItem, status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {NCR_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.responsible.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.responsible.ar}</span>}
                  </label>
                  <input
                    value={editItem.responsible_person || ''}
                    onChange={(e) => setEditItem({ ...editItem, responsible_person: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                {normalizeType(editItem.ncr_type) === 'Supplier' && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {OPERATOR_UI.ncr.supplierName.en.replace(' *', '')}
                      {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.supplierName.ar.replace(' *', '')}</span>}
                    </label>
                    <input
                      value={editItem.supplier_name || ''}
                      onChange={(e) => setEditItem({ ...editItem, supplier_name: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                {normalizeType(editItem.ncr_type) === 'Customer Complaint' && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {OPERATOR_UI.ncr.customerName.en.replace(' *', '')}
                      {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.customerName.ar.replace(' *', '')}</span>}
                    </label>
                    <input
                      value={editItem.customer_name || ''}
                      onChange={(e) => setEditItem({ ...editItem, customer_name: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.investigator.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.investigator.ar}</span>}
                  </label>
                  <input
                    value={editItem.investigator_name || ''}
                    onChange={(e) => setEditItem({ ...editItem, investigator_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {OPERATOR_UI.ncr.targetDate.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.targetDate.ar}</span>}
                  </label>
                  <input
                    type="date"
                    value={editItem.target_date || ''}
                    onChange={(e) => setEditItem({ ...editItem, target_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.ncr.rootCause.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.rootCause.ar}</span>}
                </label>
                <textarea
                  rows={2}
                  value={editItem.root_cause_analysis || ''}
                  onChange={(e) => setEditItem({ ...editItem, root_cause_analysis: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.ncr.capaCorrective.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.capaCorrective.ar}</span>}
                </label>
                <textarea
                  rows={2}
                  value={editItem.corrective_action || ''}
                  onChange={(e) => setEditItem({ ...editItem, corrective_action: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.ncr.capaPreventive.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.capaPreventive.ar}</span>}
                </label>
                <textarea
                  rows={2}
                  value={editItem.preventive_action || ''}
                  onChange={(e) => setEditItem({ ...editItem, preventive_action: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.ncr.verification.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.ncr.verification.ar}</span>}
                </label>
                <textarea
                  rows={2}
                  value={editItem.verification_results || ''}
                  onChange={(e) => setEditItem({ ...editItem, verification_results: e.target.value })}
                  placeholder="Effectiveness check results after implementation..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {(editItem.attachments || []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {editItem.attachments.map((att: any, idx: number) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => downloadProtectedFile(att.file_path, att.file_name)}
                      className="text-sky-700 hover:underline inline-flex items-center gap-1"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{att.file_name}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setEditItem(null)} className="px-4 py-2 border border-slate-300 rounded-lg">
                  {opLang === 'ar' ? OPERATOR_UI.ncr.cancel.ar : OPERATOR_UI.ncr.cancel.en}
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">
                  {opLang === 'ar' ? OPERATOR_UI.ncr.saveProgress.ar : OPERATOR_UI.ncr.saveProgress.en}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable F-17/01 NC Report */}
      {printItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] overflow-y-auto p-8 print-sheet">
            <div className="flex items-center justify-between border-b-2 border-[#0F1E36] pb-3 mb-4">
              <img
                src="/assets/aistudio/image_8b8954ba.png"
                alt="GoodSeal"
                referrerPolicy="no-referrer"
                className="h-9 w-auto object-contain"
              />
              <div className="text-right">
                <div className="text-base font-bold text-slate-900">NC Report ({printItem.ncr_no})</div>
                <div className="text-xs font-mono-tabular text-slate-500">Issue No. (02) · Form (F-17/01)</div>
              </div>
            </div>

            <div className="border border-slate-400 divide-y divide-slate-400 text-xs">
              <div className="p-3 grid grid-cols-2 gap-2">
                <div><strong>(1) NC Date:</strong> {printItem.ncr_date}</div>
                <div><strong>Department:</strong> {printItem.department}</div>
                <div><strong>Reference Spec:</strong> {printItem.reference_spec}</div>
                <div><strong>Classification:</strong> {printItem.ncr_type} ({printItem.source})</div>
                <div><strong>Product / Material:</strong> {printItem.product_name || printItem.product_code || '-'}</div>
                <div>
                  <strong>{normalizeType(printItem.ncr_type) === 'Supplier' ? 'Supplier:' : 'Customer:'}</strong>{' '}
                  {normalizeType(printItem.ncr_type) === 'Supplier'
                    ? printItem.supplier_name || '-'
                    : printItem.customer_name || '-'}
                </div>
              </div>
              <div className="p-3 space-y-1">
                <div className="font-bold">(2) Description of Non-Conformity ({printItem.defect_classification}):</div>
                <p>{printItem.problem_description}</p>
                {printItem.immediate_correction && (
                  <p className="text-slate-700"><strong>Immediate Correction:</strong> {printItem.immediate_correction}</p>
                )}
              </div>
              <div className="p-3 space-y-1">
                <div className="font-bold">(3) Root Cause Analysis:</div>
                <p>{printItem.root_cause_analysis || 'Pending investigation'}</p>
                <div className="text-slate-600 pt-1">Investigator: {printItem.investigator_name || '-'} · Date: {printItem.investigation_date || '-'}</div>
              </div>
              <div className="p-3 space-y-1">
                <div className="font-bold">(4) Corrective &amp; Preventive Actions:</div>
                <p>{printItem.corrective_action || 'Pending'}</p>
                {printItem.preventive_action && <p><strong>Preventive:</strong> {printItem.preventive_action}</p>}
                <div className="text-slate-600 pt-1">
                  Expected Date: {printItem.target_date || '-'} · Responsibility: {printItem.responsible_person || '-'}
                </div>
              </div>
              <div className="p-3 space-y-1">
                <div className="font-bold">(5) Verification &amp; Closure:</div>
                <p>Status: <strong>{printItem.status}</strong> — {printItem.verification_results || 'Pending verification'}</p>
                <div className="text-slate-600 pt-1">
                  Verified By: {printItem.verified_by || '-'} · Closure Date: {printItem.closure_date || '-'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 text-xs pt-4 mt-4 border-t border-slate-300">
              <div>
                <div className="text-slate-500">Investigator / Responsible Officer</div>
                {printItem.investigator_signature_path && (
                  <div className="mt-1">
                    <ProtectedImage filePath={printItem.investigator_signature_path} alt="Investigator Signature" className="h-9 w-auto object-contain" />
                  </div>
                )}
                <div className="font-semibold text-slate-900 mt-0.5">{printItem.investigator_name || printItem.responsible_person || '-'}</div>
              </div>
              <div>
                <div className="text-slate-500">Verified &amp; Closed By (QC Manager)</div>
                {printItem.verified_signature_path && (
                  <div className="mt-1">
                    <ProtectedImage filePath={printItem.verified_signature_path} alt="QC Manager Signature" className="h-9 w-auto object-contain" />
                  </div>
                )}
                <div className="font-semibold text-slate-900 mt-0.5">{printItem.verified_by || 'Pending Verification'}</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6 no-print">
              <button
                type="button"
                onClick={() => exportOfficialNcrPdf(printItem)}
                className="px-4 py-2 text-xs bg-[#165C63] text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Report</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintItem(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
