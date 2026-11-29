import React, { useEffect, useState } from 'react';
import { CheckCircle, Download, FilePlus, GitBranch, Lock, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api.ts';
import type { PermissionMatrix, SingleLaneCcpSpec } from '../types.ts';
import { exportOfficialCoaPdf } from '../utils/export.ts';
import { ProtectedImage } from './ProtectedImage.tsx';
import { StatusText } from './StatusText.tsx';

export function CoaModule({ permissions }: { permissions: PermissionMatrix }) {
  const [coas, setCoas] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [inspections, setInspections] = useState<any[]>([]);
  const [ccpList, setCcpList] = useState<SingleLaneCcpSpec[]>([]);
  const [selectedCcpCode, setSelectedCcpCode] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [showBuilder, setShowBuilder] = useState(false);
  const [editingCoa, setEditingCoa] = useState<any | null>(null);
  const [printCoa, setPrintCoa] = useState<any | null>(null);
  const [reviseTarget, setReviseTarget] = useState<any | null>(null);
  const [reviseReason, setReviseReason] = useState('');

  // Builder state
  const [template, setTemplate] = useState('bag_2layer_sep');
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [inspectionId, setInspectionId] = useState('');
  const [workOrder, setWorkOrder] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [mfgDate, setMfgDate] = useState(new Date().toISOString().slice(0, 10));
  const [dispatchDate, setDispatchDate] = useState('');
  const [foldingMethod, setFoldingMethod] = useState('Separated');
  const [testRows, setTestRows] = useState<Array<Record<string, any>>>([]);

  async function loadAll() {
    try {
      const [coaRes, custRes, prodRes, inspRes, ccpRes] = await Promise.all([
        apiFetch<any[]>('/api/coas'),
        apiFetch<any[]>('/api/customers'),
        apiFetch<any[]>('/api/products'),
        apiFetch<any[]>('/api/inspections'),
        apiFetch<SingleLaneCcpSpec[]>('/api/ccp/single-lane').catch(() => [] as SingleLaneCcpSpec[]),
      ]);
      setCoas(coaRes);
      setCustomers(custRes);
      setProducts(prodRes);
      setInspections(inspRes);
      setCcpList(ccpRes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load COA data');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function findCcpByCode(code?: string | null): SingleLaneCcpSpec | undefined {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return undefined;
    const stripped = clean.replace(/-(S|C)$/i, '');
    return (
      ccpList.find((c) => c.product_code.toUpperCase() === clean) ||
      ccpList.find((c) => c.product_code.toUpperCase() === stripped)
    );
  }

  function applyCcpLimitsToRows(rows: Array<Record<string, any>>, ccp?: SingleLaneCcpSpec, forceOverwrite = false) {
    if (!ccp) return rows;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return rows.map((row) => {
      const prop = String(row.property || '').toLowerCase();
      let target: number | null = null;
      if (prop.includes('cross seal') && ccp.cross_strength_n !== null) target = Number(ccp.cross_strength_n);
      else if (prop.includes('side seal') && ccp.side_strength_n !== null) target = Number(ccp.side_strength_n);
      else if ((prop.includes('spout seal') || prop.includes('gland')) && ccp.gland_strength_n !== null) target = Number(ccp.gland_strength_n);
      if (target !== null) {
        const shouldApplyMin = forceOverwrite || row.min === null || row.min === undefined || row.min === '';
        const shouldApplyMax = forceOverwrite || row.max === null || row.max === undefined || row.max === '';
        return {
          ...row,
          min: shouldApplyMin ? r1(target * 0.9) : row.min,
          max: shouldApplyMax ? r1(target * 1.1) : row.max,
          tolerance: row.tolerance || '± 10 %',
        };
      }
      return row;
    });
  }

  function buildRowsFromProduct(prod: any, tpl: string, ccpOverride?: SingleLaneCcpSpec) {
    const d = prod?.dimensions || {};
    const s = prod?.specs || {};
    if (tpl === 'film_f12_27' || prod?.category === 'Film') {
      return [
        { property: 'Width', method: 'Internal', unit: 'cm', tolerance: '± 3 mm', min: s.width_cm?.min ?? null, max: s.width_cm?.max ?? null, actual: '' },
        { property: 'Thickness', method: 'Internal', unit: 'µ', tolerance: '± 5 %', min: s.thickness_um?.min ?? null, max: s.thickness_um?.max ?? null, actual: '' },
        { property: 'Tensile Strength MD', method: 'ASTM D-882', unit: 'MPa', tolerance: '± 10 %', min: s.tensile_md_mpa?.min ?? 18, max: s.tensile_md_mpa?.max ?? null, actual: '' },
        { property: 'Tensile Strength TD', method: 'ASTM D-882', unit: 'MPa', tolerance: '± 10 %', min: s.tensile_td_mpa?.min ?? 16, max: s.tensile_td_mpa?.max ?? null, actual: '' },
        { property: 'Sealing Strength @ 120°C', method: 'Internal', unit: 'N', tolerance: '≥ 30', min: s.hs_st_n?.min ?? 30, max: null, actual: '' },
        { property: 'C.O.F (F:F)', method: 'ASTM D-1894', unit: 'ratio', tolerance: '≤ 0.30', min: s.cof_ff?.min ?? 0.15, max: s.cof_ff?.max ?? 0.30, actual: '' },
        { property: 'C.O.F (Tr./Tr.)', method: 'ASTM D-1894', unit: 'ratio', tolerance: '≤ 0.35', min: s.cof_tr_tr?.min ?? 0.10, max: s.cof_tr_tr?.max ?? 0.35, actual: '' },
        { property: 'C.O.F (Tr./Metal)', method: 'ASTM D-1894', unit: 'ratio', tolerance: '≤ 0.30', min: s.cof_tr_metal?.min ?? 0.10, max: s.cof_tr_metal?.max ?? 0.30, actual: '' },
        { property: 'Grammage (Average)', method: 'Internal', unit: 'g/m²', tolerance: '± 10 %', min: s.grammage_gsm?.min ?? null, max: s.grammage_gsm?.max ?? null, actual: '' },
      ];
    }
    const baseBagRows: Array<Record<string, any>> = [];
    if (s.outer_thickness_um?.target) {
      baseBagRows.push({
        property: 'Outer Layer Thickness',
        method: 'Internal',
        unit: 'micron',
        tolerance: '± 7 %',
        min: s.outer_thickness_um.min ?? null,
        max: s.outer_thickness_um.max ?? null,
        actual: s.outer_thickness_um.target ?? '',
      });
    }
    if (s.medium_thickness_um?.target) {
      baseBagRows.push({
        property: 'Medium Layer Thickness',
        method: 'Internal',
        unit: 'micron',
        tolerance: '± 7 %',
        min: s.medium_thickness_um.min ?? null,
        max: s.medium_thickness_um.max ?? null,
        actual: s.medium_thickness_um.target ?? '',
      });
    }
    if (s.inner_thickness_um?.target) {
      baseBagRows.push({
        property: 'Inner Layer Thickness',
        method: 'Internal',
        unit: 'micron',
        tolerance: '± 7 %',
        min: s.inner_thickness_um.min ?? null,
        max: s.inner_thickness_um.max ?? null,
        actual: s.inner_thickness_um.target ?? '',
      });
    }
    baseBagRows.push(
      { property: 'Total Bag Thickness', method: 'Internal', unit: 'micron', tolerance: '± 7 %', min: s.total_thickness_um?.min ?? null, max: s.total_thickness_um?.max ?? null, actual: d.total_thickness_um ?? '' },
      { property: 'Internal Length (L)', method: 'Internal', unit: 'cm', tolerance: `± ${d.tolerance_mm ?? 5} mm`, min: s.internal_length_cm?.min ?? null, max: s.internal_length_cm?.max ?? null, actual: '' },
      { property: 'Internal Width (W)', method: 'Internal', unit: 'cm', tolerance: `± ${d.tolerance_mm ?? 5} mm`, min: s.internal_width_cm?.min ?? null, max: s.internal_width_cm?.max ?? null, actual: '' },
      { property: 'Spout to top seal (ST)', method: 'Internal', unit: 'cm', tolerance: `± ${d.tolerance_mm ?? 5} mm`, min: s.spout_top_st_cm?.min ?? null, max: s.spout_top_st_cm?.max ?? null, actual: '' },
      { property: 'Spout to side seal (CA)', method: 'Internal', unit: 'cm', tolerance: `± ${d.tolerance_mm ?? 5} mm`, min: s.spout_side_ca_cm?.min ?? null, max: s.spout_side_ca_cm?.max ?? null, actual: '' },
      { property: 'Cross Seal Strength', method: 'ASTM F88', unit: 'N/15mm', tolerance: '± 10 %', min: s.cross_seal_n?.min ?? null, max: s.cross_seal_n?.max ?? null, actual: '' },
      { property: 'Side Seal Strength', method: 'ASTM F88', unit: 'N/15mm', tolerance: '± 10 %', min: s.side_seal_n?.min ?? null, max: s.side_seal_n?.max ?? null, actual: '' },
      { property: 'Spout Seal Strength', method: 'ASTM F88', unit: 'N/15mm', tolerance: '± 10 %', min: s.fitment_seal_n?.min ?? null, max: s.fitment_seal_n?.max ?? null, actual: '' },
      { property: 'Drop Test', method: 'Manual', unit: '1m free drop', tolerance: 'Manual Test', min: null, max: null, actual: 'PASS' },
      { property: 'Hygiene Test', method: 'Visual', unit: 'Visual', tolerance: 'Zero defects', min: null, max: null, actual: 'PASS' },
    );
    const resolvedCcp = ccpOverride || findCcpByCode(prod?.product_code);
    return applyCcpLimitsToRows(baseBagRows, resolvedCcp, false);
  }

  function handleProductSelect(idStr: string) {
    setProductId(idStr);
    const prod = products.find((p) => String(p.id) === idStr);
    if (prod) {
      if (prod.customer_id && !customerId) setCustomerId(String(prod.customer_id));
      let tpl = template;
      if (prod.category === 'Film') {
        tpl = 'film_f12_27';
      } else {
        const isConn = prod.dimensions?.separated_connected === 'Connected' || /-C$/i.test(prod.product_code || '');
        const layers = Number(prod.dimensions?.layers || 2);
        if (isConn) {
          tpl = 'bag_2layer_conn_last';
          setFoldingMethod('Connected - Spout Last Out Of Box');
        } else {
          tpl = layers === 1 ? 'bag_1layer_sep' : 'bag_2layer_sep';
          setFoldingMethod('Separated');
        }
      }
      setTemplate(tpl);
      const matchedCcp = findCcpByCode(prod.product_code);
      setSelectedCcpCode(matchedCcp?.product_code || '');
      setTestRows(buildRowsFromProduct(prod, tpl, matchedCcp));
    }
  }

  function handleInspectionLink(inspIdStr: string) {
    setInspectionId(inspIdStr);
    const insp = inspections.find((i) => String(i.id) === inspIdStr);
    if (!insp) return;
    if (insp.batch_no) setBatchNo(insp.batch_no);
    if (insp.work_order) setWorkOrder(insp.work_order);
    if (insp.inspection_date) setMfgDate(insp.inspection_date);
    const m = insp.measurements || {};
    setTestRows((prev) =>
      prev.map((row) => {
        const prop = row.property.toLowerCase();
        if (prop.includes('total bag thickness') && m.total_thickness_um !== undefined) return { ...row, actual: m.total_thickness_um };
        if (prop === 'thickness' && m.thickness_um !== undefined) return { ...row, actual: m.thickness_um };
        if (prop === 'width' && m.width_cm !== undefined) return { ...row, actual: m.width_cm };
        if (prop.includes('internal length') && m.internal_length_cm !== undefined) return { ...row, actual: m.internal_length_cm };
        if (prop.includes('internal width') && m.internal_width_cm !== undefined) return { ...row, actual: m.internal_width_cm };
        if (prop.includes('spout to top') && m.spout_top_st_cm !== undefined) return { ...row, actual: m.spout_top_st_cm };
        if (prop.includes('spout to side') && m.spout_side_ca_cm !== undefined) return { ...row, actual: m.spout_side_ca_cm };
        if (prop.includes('cross seal') && m.cross_seal_n !== undefined) return { ...row, actual: m.cross_seal_n };
        if (prop.includes('side seal') && m.side_seal_n !== undefined) return { ...row, actual: m.side_seal_n };
        if (prop.includes('spout seal') && m.fitment_seal_n !== undefined) return { ...row, actual: m.fitment_seal_n };
        if (prop.includes('drop test') && m.drop_test !== undefined) return { ...row, actual: m.drop_test };
        if (prop.includes('tensile strength md') && m.tensile_md_mpa !== undefined) return { ...row, actual: m.tensile_md_mpa };
        if (prop.includes('tensile strength td') && m.tensile_td_mpa !== undefined) return { ...row, actual: m.tensile_td_mpa };
        if (prop.includes('sealing strength') && m.hs_st_n !== undefined) return { ...row, actual: m.hs_st_n };
        if (prop.includes('c.o.f') && m.cof_ff !== undefined) return { ...row, actual: m.cof_ff };
        if (prop.includes('grammage') && m.grammage_gsm !== undefined) return { ...row, actual: m.grammage_gsm };
        return row;
      })
    );
  }

  function openNewCoa() {
    setEditingCoa(null);
    setTemplate('bag_2layer_sep');
    setCustomerId(customers[0]?.id ? String(customers[0].id) : '');
    const firstProd = products[0];
    setProductId(firstProd?.id ? String(firstProd.id) : '');
    const firstCcp = findCcpByCode(firstProd?.product_code);
    setSelectedCcpCode(firstCcp?.product_code || '');
    setInspectionId('');
    setWorkOrder('');
    setBatchNo('');
    setMfgDate(new Date().toISOString().slice(0, 10));
    setDispatchDate('');
    setFoldingMethod('Separated');
    setTestRows(firstProd ? buildRowsFromProduct(firstProd, 'bag_2layer_sep', firstCcp) : []);
    setShowBuilder(true);
  }

  function openEditCoa(coa: any) {
    setEditingCoa(coa);
    setTemplate(coa.coa_template);
    setCustomerId(coa.customer_id ? String(coa.customer_id) : '');
    setProductId(coa.product_id ? String(coa.product_id) : '');
    setSelectedCcpCode(coa.ccp_spec?.product_code || coa.product_code || '');
    setInspectionId(coa.inspection_id ? String(coa.inspection_id) : '');
    setWorkOrder(coa.work_order || '');
    setBatchNo(coa.batch_no || '');
    setMfgDate(coa.mfg_date || '');
    setDispatchDate(coa.dispatch_date || '');
    setFoldingMethod(coa.folding_method || 'Separated');
    setTestRows(coa.test_results || []);
    setShowBuilder(true);
  }

  function checkRowResult(row: Record<string, any>): 'PASS' | 'FAIL' {
    if (row.actual === '' || row.actual === null || row.actual === undefined) return 'PASS';
    const str = String(row.actual).trim().toUpperCase();
    if (['FAIL', 'REJECT', 'REJ'].includes(str)) return 'FAIL';
    if (!Number.isNaN(Number(row.actual)) && !['PASS', 'NA', 'N/A'].includes(str)) {
      const n = Number(row.actual);
      if (row.min !== null && row.min !== undefined && row.min !== '' && n < Number(row.min)) return 'FAIL';
      if (row.max !== null && row.max !== undefined && row.max !== '' && n > Number(row.max)) return 'FAIL';
    }
    return 'PASS';
  }

  function updateTestRow(idx: number, patch: Record<string, any>) {
    setTestRows((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function addTestRow() {
    setTestRows((prev) => [
      ...prev,
      { property: '', method: 'Internal', unit: '', tolerance: '', min: null, max: null, actual: '' },
    ]);
  }

  function removeTestRow(idx: number) {
    setTestRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function saveCoa(submitForApproval: boolean) {
    setError(null);
    if (testRows.some((r) => !String(r.property || '').trim())) {
      setError('Please enter a property/test name for all test slots or remove empty rows.');
      return;
    }
    const cust = customers.find((c) => String(c.id) === customerId);
    const prod = products.find((p) => String(p.id) === productId);
    const activeCcp = findCcpByCode(selectedCcpCode) || findCcpByCode(prod?.product_code);
    const payload = {
      coa_template: template,
      customer_id: cust?.id || null,
      customer_name: cust?.customer_name || editingCoa?.customer_name || 'Customer',
      product_id: prod?.id || null,
      product_code: prod?.product_code || activeCcp?.product_code || editingCoa?.product_code || '',
      product_name: prod?.product_name || (activeCcp ? `${activeCcp.size_label}L Single-Lane Bag` : '') || editingCoa?.product_name || '',
      work_order: workOrder,
      batch_no: batchNo,
      mfg_date: mfgDate,
      dispatch_date: dispatchDate,
      inspection_id: inspectionId ? Number(inspectionId) : null,
      folding_method: foldingMethod,
      test_results: testRows,
      submit_for_approval: submitForApproval,
    };

    try {
      if (editingCoa) {
        await apiFetch(`/api/coas/${editingCoa.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/api/coas', { method: 'POST', body: JSON.stringify(payload) });
      }
      setShowBuilder(false);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save COA');
    }
  }

  async function approveCoa(id: number, decision: 'Approved' | 'Rejected') {
    try {
      await apiFetch(`/api/coas/${id}/approve`, { method: 'POST', body: JSON.stringify({ decision }) });
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Approval error');
    }
  }

  async function submitRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!reviseTarget) return;
    try {
      await apiFetch(`/api/coas/${reviseTarget.id}/revise`, {
        method: 'POST',
        body: JSON.stringify({ revision_reason: reviseReason }),
      });
      setReviseTarget(null);
      setReviseReason('');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create revision');
    }
  }

  async function exportCoaPdf(coa: any) {
    try {
      await exportOfficialCoaPdf(coa);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate COA PDF');
    }
  }

  const filtered = coas.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.coa_no.toLowerCase().includes(q) ||
      c.customer_name.toLowerCase().includes(q) ||
      c.product_code.toLowerCase().includes(q) ||
      c.batch_no.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Certificate of Analysis (COA) Generator</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Interactive COA builder (F-12/04 &amp; F-12/27) linked to inspection logbooks, with immutable locking on approval and controlled revisions.
          </p>
        </div>
        {permissions.coas.create && (
          <button
            type="button"
            onClick={openNewCoa}
            className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Generate New COA</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 no-print">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-3 no-print">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search COA number, customer, product, batch..."
            className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-72"
          />
        </div>
        <div className="text-xs text-slate-500 font-mono-tabular">{filtered.length} COA records</div>
      </div>

      {/* COA Registry Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">COA Reference</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Batch / Mfg Date</th>
                <th className="px-4 py-3 font-medium">Acceptance</th>
                <th className="px-4 py-3 font-medium">Workflow Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((coa) => (
                <tr key={coa.id} className={`hover:bg-slate-50 ${coa.status === 'Superseded' ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                    <div className="font-semibold text-[#0F1E36] inline-flex items-center gap-1">
                      <span>{coa.coa_no}</span>
                      <span className="text-slate-500">R{coa.revision_no}</span>
                      {coa.locked ? (
                        <span title="Locked Official Record" className="inline-flex">
                          <Lock className="w-3 h-3 text-emerald-700" />
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{coa.customer_name}</td>
                  <td className="px-4 py-3">
                    <div className="font-mono-tabular font-semibold text-slate-900">{coa.product_code}</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{coa.product_name}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-tabular">
                    <div>Batch: {coa.batch_no}</div>
                    <div className="text-[11px] text-slate-500">{coa.mfg_date}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusText value={coa.overall_result} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusText value={coa.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => setPrintCoa(coa)}
                      className="text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                      title="View / Print COA"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportCoaPdf(coa)}
                      className="text-red-700 hover:underline inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    {!coa.locked && coa.status !== 'Superseded' && permissions.coas.edit && (
                      <button type="button" onClick={() => openEditCoa(coa)} className="text-sky-700 hover:underline">
                        Edit
                      </button>
                    )}
                    {coa.status === 'Pending Approval' && permissions.coas.approve && (
                      <button
                        type="button"
                        onClick={() => approveCoa(coa.id, 'Approved')}
                        className="text-emerald-700 font-semibold hover:underline inline-flex items-center gap-0.5"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Approve &amp; Lock</span>
                      </button>
                    )}
                    {coa.locked && coa.status === 'Approved' && permissions.coas.create && (
                      <button
                        type="button"
                        onClick={() => setReviseTarget(coa)}
                        className="text-amber-700 hover:underline inline-flex items-center gap-1"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                        <span>Revise</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* COA Builder Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-6xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingCoa ? `Edit Draft ${editingCoa.coa_no}` : 'Interactive Certificate of Analysis Generator'}
              </h3>
              <button type="button" onClick={() => setShowBuilder(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">1. Select Customer *</label>
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="">Select Customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.customer_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">2. Select Product *</label>
                <select value={productId} onChange={(e) => handleProductSelect(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="">Select Product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.product_code} — {p.product_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">COA Template Layout</label>
                <select value={template} onChange={(e) => setTemplate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="bag_1layer_sep">F-12/04 Bag (1-Layer Separated)</option>
                  <option value="bag_2layer_sep">F-12/04 Bag (2-Layer Separated)</option>
                  <option value="bag_2layer_conn_first">F-12/04 Bag (Connected Spout First)</option>
                  <option value="bag_2layer_conn_last">F-12/04 Bag (Connected Spout Last)</option>
                  <option value="film_f12_27">F-12/27 Packaging Film COA</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">3. Production Batch Number *</label>
                <input required value={batchNo} onChange={(e) => setBatchNo(e.target.value)} placeholder="e.g. 3203" className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">4. Manufacturing Date *</label>
                <input type="date" required value={mfgDate} onChange={(e) => setMfgDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">5. Dispatch Date (Optional)</label>
                <input type="date" value={dispatchDate} onChange={(e) => setDispatchDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Work / Order No.</label>
                <input value={workOrder} onChange={(e) => setWorkOrder(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Folding Method</label>
                <select value={foldingMethod} onChange={(e) => setFoldingMethod(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="Separated">Separated</option>
                  <option value="Connected - Spout First Out Of Box">Connected - Spout First Out</option>
                  <option value="Connected - Spout Last Out Of Box">Connected - Spout Last Out</option>
                  <option value="Roll">Roll (Film)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#165C63] mb-1">Pull from Inspection Record</label>
                <select value={inspectionId} onChange={(e) => handleInspectionLink(e.target.value)} className="w-full px-2.5 py-2 border border-[#165C63] rounded-lg bg-teal-50/40">
                  <option value="">-- Link Inspection Log --</option>
                  {inspections.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.record_no} ({i.product_code} · Batch {i.batch_no})
                    </option>
                  ))}
                </select>
              </div>
              {template !== 'film_f12_27' && (
                <div className="sm:col-span-3 bg-teal-50/60 border border-[#165C63]/30 rounded-lg p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#0F1E36]">Single-Lane CCP Reference Code:</span>
                      <select
                        value={selectedCcpCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setSelectedCcpCode(code);
                          const ccp = findCcpByCode(code);
                          if (ccp && testRows.length === 0) {
                            setTestRows(buildRowsFromProduct(null, template, ccp));
                          }
                        }}
                        className="px-2.5 py-1 border border-[#165C63]/50 rounded bg-white font-mono-tabular"
                      >
                        <option value="">-- Match from 138 CCP Codes --</option>
                        {ccpList.map((c) => (
                          <option key={c.id} value={c.product_code}>
                            {c.product_code} ({c.size_label}L)
                          </option>
                        ))}
                      </select>
                    </div>
                    {findCcpByCode(selectedCcpCode) && (
                      <button
                        type="button"
                        onClick={() => {
                          const ccp = findCcpByCode(selectedCcpCode);
                          if (ccp) setTestRows((prev) => applyCcpLimitsToRows(prev, ccp, true));
                        }}
                        className="px-2.5 py-1 bg-[#165C63] text-white rounded hover:bg-[#11484d] font-medium"
                      >
                        Apply CCP ±10% Seal Limits
                      </button>
                    )}
                  </div>
                  {(() => {
                    const ccp = findCcpByCode(selectedCcpCode);
                    if (!ccp) return null;
                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-tabular text-slate-700">
                        <div>Gland: <strong>{ccp.gland_temp} / {ccp.gland_time}</strong> (Str: {ccp.gland_strength_n ?? '-'} N)</div>
                        <div>Cross: <strong>{ccp.cross_temp} / {ccp.cross_time}</strong> (Str: {ccp.cross_strength_n ?? '-'} N)</div>
                        <div>Side A: <strong>{ccp.side_a_temp} / {ccp.a_time}</strong></div>
                        <div>Side B: <strong>{ccp.side_b_temp} / {ccp.b_time}</strong> (Side Str: {ccp.side_strength_n ?? '-'} N)</div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Test Results Table — Fully Editable Slots */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                    <tr>
                      <th className="px-2.5 py-2">Property / Test *</th>
                      <th className="px-2.5 py-2">Method</th>
                      <th className="px-2.5 py-2">Unit</th>
                      <th className="px-2.5 py-2">Tolerance</th>
                      <th className="px-2.5 py-2">Min (LSL)</th>
                      <th className="px-2.5 py-2">Max (USL)</th>
                      <th className="px-2.5 py-2">Actual Result</th>
                      <th className="px-2.5 py-2">Auto Status</th>
                      <th className="px-2.5 py-2 text-center">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {testRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                          No test slots added. Click &ldquo;Add Test Slot&rdquo; below to add a test parameter.
                        </td>
                      </tr>
                    ) : (
                      testRows.map((row, idx) => {
                        const st = checkRowResult(row);
                        return (
                          <tr key={idx} className="hover:bg-slate-50/70">
                            <td className="px-2 py-1.5 min-w-[160px]">
                              <input
                                type="text"
                                value={row.property ?? ''}
                                onChange={(e) => updateTestRow(idx, { property: e.target.value })}
                                placeholder="e.g. Tensile Strength MD"
                                className="w-full px-2 py-1 border border-slate-300 rounded font-medium text-slate-800"
                              />
                            </td>
                            <td className="px-2 py-1.5 min-w-[100px]">
                              <input
                                type="text"
                                value={row.method ?? ''}
                                onChange={(e) => updateTestRow(idx, { method: e.target.value })}
                                placeholder="Internal"
                                className="w-full px-2 py-1 border border-slate-300 rounded text-slate-700"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-24">
                              <input
                                type="text"
                                value={row.unit ?? ''}
                                onChange={(e) => updateTestRow(idx, { unit: e.target.value })}
                                placeholder="cm / µm"
                                className="w-full px-2 py-1 border border-slate-300 rounded text-slate-700"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-28">
                              <input
                                type="text"
                                value={row.tolerance ?? ''}
                                onChange={(e) => updateTestRow(idx, { tolerance: e.target.value })}
                                placeholder="± 5 %"
                                className="w-full px-2 py-1 border border-slate-300 rounded font-mono-tabular text-slate-700"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-24">
                              <input
                                type="number"
                                step="any"
                                value={row.min ?? ''}
                                onChange={(e) =>
                                  updateTestRow(idx, { min: e.target.value === '' ? null : Number(e.target.value) })
                                }
                                placeholder="-"
                                className="w-full px-2 py-1 border border-slate-300 rounded font-mono-tabular text-slate-700"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-24">
                              <input
                                type="number"
                                step="any"
                                value={row.max ?? ''}
                                onChange={(e) =>
                                  updateTestRow(idx, { max: e.target.value === '' ? null : Number(e.target.value) })
                                }
                                placeholder="-"
                                className="w-full px-2 py-1 border border-slate-300 rounded font-mono-tabular text-slate-700"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-28">
                              <input
                                type="text"
                                value={row.actual ?? ''}
                                onChange={(e) => updateTestRow(idx, { actual: e.target.value })}
                                placeholder="Value / PASS"
                                className="w-full px-2 py-1 border border-slate-300 rounded font-mono-tabular font-semibold text-slate-900"
                              />
                            </td>
                            <td className="px-2.5 py-1.5 whitespace-nowrap">
                              <StatusText value={st} />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => removeTestRow(idx)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                                title="Remove Test Slot"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={addTestRow}
                className="px-3 py-1.5 text-xs font-medium text-[#165C63] border border-[#165C63]/30 bg-teal-50/50 rounded-lg hover:bg-teal-50 inline-flex items-center gap-1.5"
              >
                <FilePlus className="w-3.5 h-3.5" />
                <span>Add Test Slot</span>
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowBuilder(false)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
                  Cancel
                </button>
                <button type="button" onClick={() => saveCoa(false)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg bg-slate-50">
                  Save Draft
                </button>
                <button type="button" onClick={() => saveCoa(true)} className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg">
                  Submit for Approval
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Revision Modal */}
      {reviseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <h3 className="text-base font-bold text-slate-900 mb-2">
              Create Controlled Revision for {reviseTarget.coa_no}
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              Original issued revision R{reviseTarget.revision_no} remains locked in the audit archive. Enter the reason for issuing R{reviseTarget.revision_no + 1}.
            </p>
            <form onSubmit={submitRevision} className="space-y-3 text-xs">
              <textarea
                required
                rows={3}
                value={reviseReason}
                onChange={(e) => setReviseReason(e.target.value)}
                placeholder="Reason for controlled correction..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviseTarget(null)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Create Revision</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Printable GoodSeal COA Sheet */}
      {printCoa && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] overflow-y-auto p-8 print-sheet">
            <div className="flex items-center justify-between border-b-2 border-[#165C63] pb-4 mb-4">
              <div>
                <img
                  src="/assets/aistudio/image_8b8954ba.png"
                  alt="GoodSeal Packaging"
                  referrerPolicy="no-referrer"
                  className="h-10 w-auto object-contain"
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  Good Seal Packaging · 10th Of Ramadan, Egypt · www.goodsealpackaging.com
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold text-red-700">Certificate of Analysis (C.O.A)</div>
                <div className="text-xs font-mono-tabular text-slate-700 font-semibold">
                  {printCoa.coa_no} · Rev {printCoa.revision_no}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs mb-4 bg-slate-50 p-3 rounded border border-slate-200">
              <div><span className="text-slate-500">Customer Name:</span> <strong className="text-slate-900">{printCoa.customer_name}</strong></div>
              <div><span className="text-slate-500">Date of Production:</span> <strong className="font-mono-tabular">{printCoa.mfg_date}</strong></div>
              <div><span className="text-slate-500">Product Type:</span> <strong>{printCoa.product_name}</strong></div>
              <div><span className="text-slate-500">Product Code:</span> <strong className="font-mono-tabular">{printCoa.product_code}</strong></div>
              <div><span className="text-slate-500">Order No:</span> <strong className="font-mono-tabular">{printCoa.work_order || '-'}</strong></div>
              <div><span className="text-slate-500">Batch No:</span> <strong className="font-mono-tabular">{printCoa.batch_no}</strong></div>
              <div><span className="text-slate-500">Folding Method:</span> <strong>{printCoa.folding_method}</strong></div>
              <div><span className="text-slate-500">Dispatch Date:</span> <strong className="font-mono-tabular">{printCoa.dispatch_date || '-'}</strong></div>
              <div><span className="text-slate-500">Workflow Status:</span> <strong>{printCoa.status}</strong></div>
              <div><span className="text-slate-500">Overall Status:</span> <StatusText value={printCoa.overall_result} /></div>
            </div>

            <table className="w-full text-xs border border-slate-400 mb-4">
              <thead className="bg-slate-100 text-left">
                <tr>
                  <th className="p-2 border border-slate-400">S.No</th>
                  <th className="p-2 border border-slate-400">Properties</th>
                  <th className="p-2 border border-slate-400">Method</th>
                  <th className="p-2 border border-slate-400">Unit</th>
                  <th className="p-2 border border-slate-400">Tolerance</th>
                  <th className="p-2 border border-slate-400">Spec Range</th>
                  <th className="p-2 border border-slate-400">Actual Value</th>
                  <th className="p-2 border border-slate-400">Result</th>
                </tr>
              </thead>
              <tbody>
                {(printCoa.test_results || []).map((row: any, idx: number) => (
                  <tr key={idx}>
                    <td className="p-2 border border-slate-400 font-mono-tabular">{idx + 1}</td>
                    <td className="p-2 border border-slate-400 font-medium">{row.property}</td>
                    <td className="p-2 border border-slate-400 text-slate-600">{row.method || 'Internal'}</td>
                    <td className="p-2 border border-slate-400">{row.unit || '-'}</td>
                    <td className="p-2 border border-slate-400 font-mono-tabular">{row.tolerance || '-'}</td>
                    <td className="p-2 border border-slate-400 font-mono-tabular">
                      {row.min ?? '-'} to {row.max ?? '-'}
                    </td>
                    <td className="p-2 border border-slate-400 font-mono-tabular font-semibold">{row.actual || '-'}</td>
                    <td className="p-2 border border-slate-400">
                      <StatusText value={row.result || 'PASS'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {printCoa.ccp_spec && (
              <div className="bg-teal-50/50 border border-[#165C63]/30 rounded p-2.5 mb-4 text-[11px] text-slate-700">
                <div className="font-bold text-[#0F1E36] mb-1">
                  Single-Lane Bag Making CCP Sealing Parameters ({printCoa.ccp_spec.product_code} · {printCoa.ccp_spec.size_label}L)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
                  <div>Gland: {printCoa.ccp_spec.gland_temp} / {printCoa.ccp_spec.gland_time}</div>
                  <div>Cross: {printCoa.ccp_spec.cross_temp} / {printCoa.ccp_spec.cross_time}</div>
                  <div>Side A: {printCoa.ccp_spec.side_a_temp} / {printCoa.ccp_spec.a_time}</div>
                  <div>Side B: {printCoa.ccp_spec.side_b_temp} / {printCoa.ccp_spec.b_time}</div>
                </div>
                <div className="mt-1 font-mono-tabular text-slate-600">
                  Target Seal Strengths (±10%): Side {printCoa.ccp_spec.side_strength_n ?? '-'} N/15mm · Cross {printCoa.ccp_spec.cross_strength_n ?? '-'} N/15mm · Gland {printCoa.ccp_spec.gland_strength_n ?? '-'} N/15mm
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-600 space-y-1 mb-6 border-t border-slate-200 pt-3">
              <div><strong>Storage &amp; Handling:</strong> Store between 5–32 °C and 40–70% RH in original packaging, protected from light and odors.</div>
              <div><strong>Food Contact:</strong> Our products comply with EU 10/2011, EU 2025/40, ES 6050/2007, and ES 7040/2020 for direct food contact.</div>
            </div>

            <div className="grid grid-cols-2 gap-6 text-xs pt-2 border-t border-slate-300">
              <div>
                <div className="text-slate-500">Q.C Officer / Prepared By</div>
                {printCoa.prepared_signature_path && (
                  <div className="mt-1.5">
                    <ProtectedImage filePath={printCoa.prepared_signature_path} alt="Prepared By Signature" className="h-10 w-auto object-contain" />
                  </div>
                )}
                <div className="font-semibold text-slate-900 mt-1">{printCoa.prepared_by}</div>
              </div>
              <div>
                <div className="text-slate-500">Q.C Manager / Approved By</div>
                {printCoa.approved_signature_path && (
                  <div className="mt-1.5">
                    <ProtectedImage filePath={printCoa.approved_signature_path} alt="Approved By Signature" className="h-10 w-auto object-contain" />
                  </div>
                )}
                <div className="font-semibold text-slate-900 mt-1">
                  {printCoa.approved_by || 'Pending Approval'}{' '}
                  {printCoa.approved_at ? `(${printCoa.approved_at.slice(0, 10)})` : ''}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6 no-print">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                <span>Print COA</span>
              </button>
              <button type="button" onClick={() => exportCoaPdf(printCoa)} className="px-4 py-2 text-xs bg-[#165C63] text-white rounded-lg inline-flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
              <button type="button" onClick={() => setPrintCoa(null)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
