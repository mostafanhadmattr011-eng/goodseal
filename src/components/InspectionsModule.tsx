import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Download,
  FileSpreadsheet,
  Info,
  Languages,
  Plus,
  Printer,
  Search,
  Settings,
  Table2,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api.ts';
import type { InspectionConfig, InspectionParameterDef, PermissionMatrix, SingleLaneCcpSpec } from '../types.ts';
import { exportOfficialInspectionPdf, exportTableToPdf, exportToExcel } from '../utils/export.ts';
import { OPERATOR_UI, PARAM_AR, type OperatorLang } from '../utils/i18nOperator.ts';
import { ProtectedImage } from './ProtectedImage.tsx';
import { StatusText } from './StatusText.tsx';

const CRITICAL_CCP_KEYS = new Set([
  'fitment_seal_n',
  'side_seal_n',
  'cross_seal_n',
  'drop_test',
  'ist_c',
  'cof_ff',
  'cof_fm',
  'cof_ut',
  'cof_tr_tr',
  'cof_tr_metal',
]);

export function InspectionsModule({ permissions }: { permissions: PermissionMatrix }) {
  const [configs, setConfigs] = useState<InspectionConfig[]>([]);
  const [activeRecorder, setActiveRecorder] = useState('four_lane');
  const [records, setRecords] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [ccpList, setCcpList] = useState<SingleLaneCcpSpec[]>([]);
  const [selectedCcpCode, setSelectedCcpCode] = useState('');
  const [showCcpModal, setShowCcpModal] = useState(false);
  const [ccpSearch, setCcpSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [opLang, setOpLang] = useState<OperatorLang>('en');
  const [autoAlert, setAutoAlert] = useState<{
    holdNo?: string | null;
    ncrNo?: string | null;
    failures?: string[];
  } | null>(null);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [shiftFilter, setShiftFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Form modal
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState<any | null>(null);
  const [formHeader, setFormHeader] = useState({
    inspection_date: new Date().toISOString().slice(0, 10),
    shift: 'Shift A',
    machine_name: '4-Lane Machine #01',
    product_id: '',
    work_order: '',
    batch_no: '',
    po_no: '',
    supplier_name: '',
    inspector_name: '',
    production_officer: '',
    sample_size: 4,
    remarks: '',
    corrective_action: '',
  });
  const [measurements, setMeasurements] = useState<Record<string, any>>({});
  const [subgroupRows, setSubgroupRows] = useState<Array<Record<string, any>>>([
    { time: '08:00' },
    { time: '09:00' },
  ]);

  // Print view modal
  const [printRecord, setPrintRecord] = useState<any | null>(null);

  // Admin Parameter Config Modal
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configEditFreq, setConfigEditFreq] = useState(60);
  const [configEditSample, setConfigEditSample] = useState(4);
  const [configEditParams, setConfigEditParams] = useState<InspectionParameterDef[]>([]);

  async function loadAll() {
    try {
      const [cfgRes, prodRes, ccpRes] = await Promise.all([
        apiFetch<InspectionConfig[]>('/api/inspection-configs'),
        apiFetch<any[]>('/api/products?status=Approved'),
        apiFetch<SingleLaneCcpSpec[]>('/api/ccp/single-lane').catch(() => [] as SingleLaneCcpSpec[]),
      ]);
      setConfigs(cfgRes);
      setProducts(prodRes);
      setCcpList(ccpRes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load inspection configurations');
    }
  }

  async function loadRecords() {
    try {
      const params = new URLSearchParams();
      if (activeRecorder) params.set('recorder_type', activeRecorder);
      if (shiftFilter) params.set('shift', shiftFilter);
      if (dateFilter) params.set('date', dateFilter);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const res = await apiFetch<any[]>(`/api/inspections?${params.toString()}`);
      setRecords(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load inspections');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    loadRecords();
  }, [activeRecorder, shiftFilter, dateFilter, searchQ]);

  const currentConfig = configs.find((c) => c.recorder_type === activeRecorder);
  const selectedProduct = products.find((p) => String(p.id) === String(formHeader.product_id));

  function findCcpForCode(code?: string | null): SingleLaneCcpSpec | undefined {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return undefined;
    const stripped = clean.replace(/-(S|C)$/i, '');
    return (
      ccpList.find((c) => c.product_code.toUpperCase() === clean) ||
      ccpList.find((c) => c.product_code.toUpperCase() === stripped)
    );
  }

  const activeCcp =
    findCcpForCode(selectedCcpCode) ||
    findCcpForCode(selectedProduct?.product_code) ||
    findCcpForCode(editingRecord?.product_code);

  function getCcpParamLimits(paramKey: string): { min: number; max: number; target: number } | null {
    if (!activeCcp || activeRecorder !== 'single_lane') return null;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    if (paramKey === 'side_seal_n' && activeCcp.side_strength_n !== null) {
      const t = Number(activeCcp.side_strength_n);
      return { min: r1(t * 0.9), max: r1(t * 1.1), target: t };
    }
    if (paramKey === 'cross_seal_n' && activeCcp.cross_strength_n !== null) {
      const t = Number(activeCcp.cross_strength_n);
      return { min: r1(t * 0.9), max: r1(t * 1.1), target: t };
    }
    if (paramKey === 'fitment_seal_n' && activeCcp.gland_strength_n !== null) {
      const t = Number(activeCcp.gland_strength_n);
      return { min: r1(t * 0.9), max: r1(t * 1.1), target: t };
    }
    return null;
  }

  function openNewEntry(ccpPreset?: SingleLaneCcpSpec) {
    setEditingRecord(null);
    const matchingProd = ccpPreset
      ? products.find((p) => p.product_code.toUpperCase() === ccpPreset.product_code.toUpperCase())
      : undefined;
    const defaultProdId = ccpPreset
      ? matchingProd?.id
        ? String(matchingProd.id)
        : ''
      : products[0]?.id
        ? String(products[0].id)
        : '';

    setSelectedCcpCode(ccpPreset?.product_code || '');
    setFormHeader({
      inspection_date: new Date().toISOString().slice(0, 10),
      shift: 'Shift A',
      machine_name: currentConfig?.machine_category ? `${currentConfig.machine_category} #01` : 'Line #01',
      product_id: defaultProdId,
      work_order: '',
      batch_no: '',
      po_no: '',
      supplier_name: '',
      inspector_name: '',
      production_officer: '',
      sample_size: currentConfig?.sample_size ?? 4,
      remarks: '',
      corrective_action: '',
    });
    const initMeas: Record<string, any> = {};
    for (const p of currentConfig?.parameters || []) {
      if (p.type === 'select' && p.options?.length) initMeas[p.key] = p.options[0];
      else initMeas[p.key] = '';
    }
    setMeasurements(initMeas);
    setSubgroupRows([{ time: '08:00' }, { time: '09:00' }]);
    setShowForm(true);
  }

  function openEditEntry(rec: any) {
    setEditingRecord(rec);
    setSelectedCcpCode(rec.product_code || '');
    setFormHeader({
      inspection_date: rec.inspection_date,
      shift: rec.shift,
      machine_name: rec.machine_name,
      product_id: rec.product_id ? String(rec.product_id) : '',
      work_order: rec.work_order || '',
      batch_no: rec.batch_no || '',
      po_no: rec.po_no || '',
      supplier_name: rec.supplier_name || '',
      inspector_name: rec.inspector_name || '',
      production_officer: rec.production_officer || '',
      sample_size: rec.sample_size || 1,
      remarks: rec.remarks || '',
      corrective_action: rec.corrective_action || '',
    });
    const m = { ...(rec.measurements || {}) };
    setSubgroupRows(Array.isArray(m.subgroups) && m.subgroups.length > 0 ? m.subgroups : [{ time: '08:00' }]);
    delete m.subgroups;
    setMeasurements(m);
    setShowForm(true);
  }

  function evaluateParamStatus(param: InspectionParameterDef, val: any): 'PASS' | 'FAIL' | 'NEUTRAL' {
    if (val === undefined || val === null || val === '') return 'NEUTRAL';
    if (param.type === 'select') {
      const up = String(val).toUpperCase();
      if (['REJ', 'REJECT', 'FAIL', 'NOT OK', 'NOT COMPLY', 'NOT', 'FOUND'].includes(up)) return 'FAIL';
      return 'PASS';
    }
    if (param.type === 'number') {
      const n = Number(val);
      if (Number.isNaN(n)) return 'NEUTRAL';
      const prodSpec = selectedProduct?.specs?.[param.key];
      const ccpSpec = getCcpParamLimits(param.key);
      const min = prodSpec?.min ?? ccpSpec?.min ?? param.min ?? null;
      const max = prodSpec?.max ?? ccpSpec?.max ?? param.max ?? null;
      if (min !== null && min !== undefined && n < Number(min)) return 'FAIL';
      if (max !== null && max !== undefined && n > Number(max)) return 'FAIL';
      return 'PASS';
    }
    return 'NEUTRAL';
  }

  async function saveInspection(asDraft: boolean) {
    setError(null);
    const spcParams = (currentConfig?.parameters || []).filter((p) => p.spc_enabled && p.type === 'number');
    // Compute averages from subgroup rows if filled
    const mergedMeasurements: Record<string, any> = { ...measurements };
    const cleanSubgroups = subgroupRows.filter((row) =>
      spcParams.some((sp) => row[sp.key] !== undefined && row[sp.key] !== '')
    );
    if (cleanSubgroups.length > 0) {
      mergedMeasurements.subgroups = cleanSubgroups;
      for (const sp of spcParams) {
        const vals = cleanSubgroups.map((r) => Number(r[sp.key])).filter((v) => !Number.isNaN(v) && v > 0);
        if (vals.length > 0 && (mergedMeasurements[sp.key] === '' || mergedMeasurements[sp.key] === undefined)) {
          mergedMeasurements[sp.key] = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
        }
      }
    }

    const payload: Record<string, any> = {
      recorder_type: activeRecorder,
      ...formHeader,
      product_id: formHeader.product_id ? Number(formHeader.product_id) : null,
      measurements: mergedMeasurements,
      status: asDraft ? 'Draft' : 'Submitted',
    };

    if (!payload.product_id && activeCcp) {
      payload.product_code = activeCcp.product_code;
      payload.product_name = `${activeCcp.size_label}L Single-Lane Bag (${activeCcp.product_code})`;
    }

    try {
      const res = editingRecord
        ? await apiFetch<any>(`/api/inspections/${editingRecord.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<any>('/api/inspections', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      if (res?.autoHold || res?.autoNcr) {
        setAutoAlert({
          holdNo: res.autoHold?.hold_no || null,
          ncrNo: res.autoNcr?.ncr_no || null,
          failures: Array.isArray(res.ccpFailures) ? res.ccpFailures : [],
        });
      }
      setShowForm(false);
      await loadRecords();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save inspection');
    }
  }

  async function handleApprove(id: number, decision: 'Approved' | 'Rejected') {
    try {
      await apiFetch(`/api/inspections/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadRecords();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Approval error');
    }
  }

  function openConfigEditor() {
    if (!currentConfig) return;
    setConfigEditFreq(currentConfig.frequency_minutes);
    setConfigEditSample(currentConfig.sample_size);
    setConfigEditParams(JSON.parse(JSON.stringify(currentConfig.parameters)));
    setShowConfigModal(true);
  }

  async function saveConfigChanges() {
    if (!currentConfig) return;
    try {
      await apiFetch(`/api/inspection-configs/${currentConfig.recorder_type}`, {
        method: 'PUT',
        body: JSON.stringify({
          frequency_minutes: configEditFreq,
          sample_size: configEditSample,
          parameters: configEditParams,
        }),
      });
      setShowConfigModal(false);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update recorder parameters');
    }
  }

  function handleExportExcel() {
    exportToExcel(
      `GoodSeal_Inspections_${activeRecorder}`,
      currentConfig?.form_code || activeRecorder,
      records.map((r) => ({
        RecordNo: r.record_no,
        Form: currentConfig?.form_code || '',
        Date: r.inspection_date,
        Shift: r.shift,
        Machine: r.machine_name,
        ProductCode: r.product_code,
        ProductName: r.product_name,
        WorkOrder: r.work_order,
        BatchNo: r.batch_no,
        Inspector: r.inspector_name,
        Result: r.overall_result,
        Status: r.status,
        ApprovedBy: r.approved_by || '',
      }))
    );
  }

  function handleExportPdf() {
    const passedCount = records.filter((r) => r.overall_result === 'PASS').length;
    const failedCount = records.filter((r) => r.overall_result === 'FAIL').length;
    exportTableToPdf({
      filename: `GoodSeal_Inspections_${activeRecorder}`,
      title: currentConfig?.recorder_title || 'Inspection Records',
      formCode: currentConfig?.form_code || 'F-12',
      subtitle: `Line Category: ${currentConfig?.machine_category || activeRecorder}  ·  Records: ${records.length}`,
      kpis: [
        { label: 'Total Records', value: records.length },
        { label: 'Passed', value: passedCount, accentRgb: [4, 120, 87] },
        { label: 'Failed', value: failedCount, accentRgb: failedCount > 0 ? [185, 28, 28] : [4, 120, 87] },
        {
          label: 'Pass Rate',
          value: `${records.length > 0 ? Math.round((passedCount / records.length) * 1000) / 10 : 100}%`,
          accentRgb: [22, 92, 99],
        },
      ],
      headers: ['Record No', 'Date', 'Shift', 'Machine', 'Product / Batch', 'Work Order', 'Inspector', 'Result', 'Status'],
      rows: records.map((r) => [
        r.record_no,
        r.inspection_date,
        r.shift,
        r.machine_name,
        `${r.product_code || '-'}\nBatch: ${r.batch_no || '-'}`,
        r.work_order || '-',
        r.inspector_name,
        r.overall_result,
        r.status,
      ]),
      landscape: true,
    });
  }

  const spcEnabledParams = (currentConfig?.parameters || []).filter((p) => p.spc_enabled && p.type === 'number');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Digital QC Inspection Recorders</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Electronic quality logbooks connected directly to product limits, batch traceability, COAs, and SPC control charts.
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
            title="Switch shop-floor recorder labels between English and Arabic"
          >
            <Languages className="w-3.5 h-3.5 text-[#165C63]" />
            <span>{opLang === 'ar' ? 'العربية (مفعّلة)' : 'EN / العربية'}</span>
          </button>
          {(activeRecorder === 'single_lane' || ccpList.length > 0) && (
            <button
              type="button"
              onClick={() => setShowCcpModal(true)}
              className="px-3 py-2 text-xs font-medium bg-white border border-[#165C63]/40 text-[#165C63] rounded-lg hover:bg-teal-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Single-Lane CCP Table ({ccpList.length})</span>
            </button>
          )}
          {permissions.inspections.configure && (
            <button
              type="button"
              onClick={openConfigEditor}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Configure Parameters</span>
            </button>
          )}
          {permissions.inspections.create && (
            <button
              type="button"
              onClick={() => openNewEntry()}
              className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Inspection Entry</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 no-print">{error}</div>}

      {autoAlert && (
        <div className="p-3.5 bg-red-50 border border-red-300 rounded-lg text-xs text-red-900 flex items-start justify-between gap-3 no-print">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold">
                Auto-Hold &amp; Draft NCR Triggered on Critical CCP Failure
              </div>
              <div>
                {autoAlert.holdNo ? `Quarantine Hold ${autoAlert.holdNo} created in QMS.` : ''}{' '}
                {autoAlert.ncrNo ? `Draft F-17/01 NCR ${autoAlert.ncrNo} opened with batch & measured values.` : ''}
              </div>
              {autoAlert.failures && autoAlert.failures.length > 0 && (
                <div className="font-mono-tabular text-[11px] text-red-800">
                  Failed Checks: {autoAlert.failures.join(' · ')}
                </div>
              )}
            </div>
          </div>
          <button type="button" onClick={() => setAutoAlert(null)} className="text-red-700 hover:text-red-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 9 Recorder Selector Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 no-print">
        <div className="flex flex-wrap gap-1.5">
          {configs.map((c) => (
            <button
              key={c.recorder_type}
              type="button"
              onClick={() => setActiveRecorder(c.recorder_type)}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeRecorder === c.recorder_type
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span className="font-mono-tabular opacity-80 mr-1.5">{c.form_code}</span>
              <span>{c.machine_category}</span>
            </button>
          ))}
        </div>
        {currentConfig && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="font-semibold text-slate-800">{currentConfig.recorder_title}</div>
            <div className="font-mono-tabular">
              Frequency: Every {currentConfig.frequency_minutes} min · Sample Size: {currentConfig.sample_size} ·{' '}
              {currentConfig.parameters.length} Parameters
            </div>
          </div>
        )}
      </div>

      {/* Filters & Exports */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search record, product, batch, employee..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-60"
            />
          </div>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Shifts</option>
            <option value="Shift A">Shift A</option>
            <option value="Shift B">Shift B</option>
            <option value="Shift C">Shift C</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-red-700" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Historical Inspection Records Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Record No</th>
                <th className="px-4 py-3 font-medium">Date / Shift</th>
                <th className="px-4 py-3 font-medium">Machine / Line</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Batch / WO</th>
                <th className="px-4 py-3 font-medium">Inspector</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No inspection records found for this recorder. Click "New Inspection Entry" to log one.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0F1E36] whitespace-nowrap">
                      {r.record_no}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                      <div>{r.inspection_date}</div>
                      <div className="text-[11px] text-slate-500">{r.shift}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-800">{r.machine_name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono-tabular font-semibold text-slate-900">{r.product_code || '-'}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{r.product_name}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      <div>{r.batch_no || '-'}</div>
                      <div className="text-[11px] text-slate-400">{r.work_order}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.inspector_name}</td>
                    <td className="px-4 py-3">
                      <StatusText value={r.overall_result} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusText value={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => exportOfficialInspectionPdf(r, currentConfig, findCcpForCode(r.product_code))}
                        className="text-red-700 hover:text-red-900 inline-flex items-center"
                        title="Download Official Inspection PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintRecord(r)}
                        className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                        title="View / Print Record"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {r.status !== 'Approved' && permissions.inspections.edit && (
                        <button
                          type="button"
                          onClick={() => openEditEntry(r)}
                          className="text-sky-700 hover:underline font-medium"
                        >
                          Edit
                        </button>
                      )}
                      {r.status === 'Submitted' && permissions.inspections.approve && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApprove(r.id, 'Approved')}
                            className="text-emerald-700 hover:underline inline-flex items-center gap-0.5 font-semibold"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprove(r.id, 'Rejected')}
                            className="text-red-700 hover:underline inline-flex items-center gap-0.5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New / Edit Inspection Entry Modal */}
      {showForm && currentConfig && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 gap-3">
              <div>
                <div className="text-xs font-mono-tabular text-[#165C63] font-semibold">{currentConfig.form_code}</div>
                <h3 className="text-base font-bold text-slate-900">{currentConfig.recorder_title}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpLang((prev) => (prev === 'en' ? 'ar' : 'en'))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border inline-flex items-center gap-1.5 ${
                    opLang === 'ar'
                      ? 'bg-teal-50 border-[#165C63] text-[#0F1E36]'
                      : 'bg-slate-50 border-slate-300 text-slate-700'
                  }`}
                >
                  <Languages className="w-3.5 h-3.5 text-[#165C63]" />
                  <span>{opLang === 'ar' ? 'English + العربية' : 'EN / العربية'}</span>
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.inspectionDate.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.inspectionDate.ar}</span>}
                </label>
                <input
                  type="date"
                  value={formHeader.inspection_date}
                  onChange={(e) => setFormHeader({ ...formHeader, inspection_date: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.shift.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.shift.ar}</span>}
                </label>
                <select
                  value={formHeader.shift}
                  onChange={(e) => setFormHeader({ ...formHeader, shift: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {['Shift A', 'Shift B', 'Shift C'].map((sh) => (
                    <option key={sh} value={sh}>
                      {opLang === 'ar' ? `${sh} — ${OPERATOR_UI.inspection.shiftOptions[sh]}` : sh}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.machine.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.machine.ar}</span>}
                </label>
                <input
                  type="text"
                  value={formHeader.machine_name}
                  onChange={(e) => setFormHeader({ ...formHeader, machine_name: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.product.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.product.ar}</span>}
                </label>
                <select
                  value={formHeader.product_id}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setFormHeader({ ...formHeader, product_id: pid });
                    const p = products.find((item) => String(item.id) === pid);
                    if (p) {
                      const matchCcp = findCcpForCode(p.product_code);
                      if (matchCcp) setSelectedCcpCode(matchCcp.product_code);
                    }
                  }}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Product...</option>
                  {products
                    .filter((p) => {
                      if (String(p.id) === String(formHeader.product_id)) return true;
                      if (activeRecorder === 'single_lane') {
                        return p.machine_type === 'Single-Lane Bag Making' || p.machine_type === 'Single-Lane & 4-Lane Bag Making';
                      }
                      if (activeRecorder === 'four_lane') {
                        return p.machine_type === '4-Lane Bag Making' || p.machine_type === 'Single-Lane & 4-Lane Bag Making';
                      }
                      if (activeRecorder === 'map_bag') return p.machine_type === 'MAP Bag Making';
                      if (activeRecorder === 'pouch_bag') return p.machine_type === 'Pouch Bag Making';
                      if (activeRecorder === 'blown_film' || activeRecorder === 'raw_material' || activeRecorder === 'slitter') {
                        return p.category === 'Film' || ['Blown Film', 'Slitter', 'Lamination'].includes(p.machine_type);
                      }
                      return true;
                    })
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.product_code} — {p.product_name}
                      </option>
                    ))}
                </select>
              </div>
              {activeRecorder === 'single_lane' && (
                <div>
                  <label className="block font-medium text-[#165C63] mb-1">
                    {OPERATOR_UI.inspection.ccpRef.en}
                    {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.ccpRef.ar}</span>}
                  </label>
                  <select
                    value={activeCcp?.product_code || selectedCcpCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setSelectedCcpCode(code);
                      if (code) {
                        const matchedProd = products.find((p) => p.product_code.toUpperCase() === code.toUpperCase());
                        if (matchedProd) {
                          setFormHeader((prev) => ({ ...prev, product_id: String(matchedProd.id) }));
                        }
                      }
                    }}
                    className="w-full px-2.5 py-2 border border-[#165C63]/60 rounded-lg bg-teal-50/40 font-mono-tabular"
                  >
                    <option value="">-- Match CCP Code (138) --</option>
                    {ccpList.map((c) => (
                      <option key={c.id} value={c.product_code}>
                        {c.product_code} ({c.size_label}L)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.batchNo.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.batchNo.ar}</span>}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={formHeader.batch_no}
                  onChange={(e) => setFormHeader({ ...formHeader, batch_no: e.target.value })}
                  placeholder="e.g. 3205"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.workOrder.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.workOrder.ar}</span>}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={formHeader.work_order}
                  onChange={(e) => setFormHeader({ ...formHeader, work_order: e.target.value })}
                  placeholder="e.g. WO-970"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {activeRecorder === 'raw_material' || activeRecorder === 'auxiliary'
                    ? OPERATOR_UI.inspection.supplierName.en
                    : OPERATOR_UI.inspection.productionOfficer.en}
                  {opLang === 'ar' && (
                    <span dir="rtl" className="block text-[11px] text-[#165C63]">
                      {activeRecorder === 'raw_material' || activeRecorder === 'auxiliary'
                        ? OPERATOR_UI.inspection.supplierName.ar
                        : OPERATOR_UI.inspection.productionOfficer.ar}
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={
                    activeRecorder === 'raw_material' || activeRecorder === 'auxiliary'
                      ? formHeader.supplier_name
                      : formHeader.production_officer
                  }
                  onChange={(e) =>
                    activeRecorder === 'raw_material' || activeRecorder === 'auxiliary'
                      ? setFormHeader({ ...formHeader, supplier_name: e.target.value })
                      : setFormHeader({ ...formHeader, production_officer: e.target.value })
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.sampleSize.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.sampleSize.ar}</span>}
                </label>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  value={formHeader.sample_size}
                  onChange={(e) => setFormHeader({ ...formHeader, sample_size: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>

            {activeCcp && (
              <div className="bg-teal-50/70 border border-[#165C63]/30 rounded-lg p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[#0F1E36]">
                    Single-Lane CCP Reference — {activeCcp.product_code} (Size {activeCcp.size_label}L)
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#165C63]">
                    Temperatures &amp; Seal Strengths ±10% Tolerance Applied
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                    <div className="text-slate-500">Gland Temp / Time</div>
                    <div className="font-mono-tabular font-semibold text-slate-900">
                      {activeCcp.gland_temp || '-'} / {activeCcp.gland_time || '-'}
                    </div>
                  </div>
                  <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                    <div className="text-slate-500">Cross Temp / Time</div>
                    <div className="font-mono-tabular font-semibold text-slate-900">
                      {activeCcp.cross_temp || '-'} / {activeCcp.cross_time || '-'}
                    </div>
                  </div>
                  <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                    <div className="text-slate-500">Side A Temp / Time</div>
                    <div className="font-mono-tabular font-semibold text-slate-900">
                      {activeCcp.side_a_temp || '-'} / {activeCcp.a_time || '-'}
                    </div>
                  </div>
                  <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                    <div className="text-slate-500">Side B Temp / Time</div>
                    <div className="font-mono-tabular font-semibold text-slate-900">
                      {activeCcp.side_b_temp || '-'} / {activeCcp.b_time || '-'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-[11px] font-mono-tabular text-slate-700 pt-1">
                  <span>Side Strength Target: <strong>{activeCcp.side_strength_n ?? '-'} N/15mm</strong></span>
                  <span>Cross Strength Target: <strong>{activeCcp.cross_strength_n ?? '-'} N/15mm</strong></span>
                  <span>Gland Strength Target: <strong>{activeCcp.gland_strength_n ?? '-'} N/15mm</strong></span>
                </div>
              </div>
            )}

            {(() => {
              const liveFailures = currentConfig.parameters.filter(
                (p) => CRITICAL_CCP_KEYS.has(p.key) && evaluateParamStatus(p, measurements[p.key]) === 'FAIL'
              );
              if (liveFailures.length === 0) return null;
              return (
                <div className="p-3 bg-red-50 border border-red-300 rounded-lg text-xs text-red-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">
                      {opLang === 'ar' ? (
                        <span dir="rtl">{OPERATOR_UI.inspection.ccpBannerTitle.ar}</span>
                      ) : (
                        OPERATOR_UI.inspection.ccpBannerTitle.en
                      )}
                    </div>
                    <div className="font-mono-tabular text-[11px]">
                      Out-of-Spec CCP Checks: {liveFailures.map((f) => `${f.label} (${measurements[f.key]} ${f.unit || ''})`).join(', ')}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Configurable Parameter Inputs */}
            <div>
              <h4 className="text-xs font-semibold text-slate-800 mb-2">
                {OPERATOR_UI.inspection.paramsHeading.en}
                {opLang === 'ar' && (
                  <span dir="rtl" className="block text-[11px] font-normal text-[#165C63] mt-0.5">
                    {OPERATOR_UI.inspection.paramsHeading.ar}
                  </span>
                )}
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                    <tr>
                      <th className="px-3 py-2">
                        {OPERATOR_UI.inspection.colParameter.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[10px] text-[#165C63]">{OPERATOR_UI.inspection.colParameter.ar}</span>}
                      </th>
                      <th className="px-3 py-2">
                        {OPERATOR_UI.inspection.colSpecs.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[10px] text-[#165C63]">{OPERATOR_UI.inspection.colSpecs.ar}</span>}
                      </th>
                      <th className="px-3 py-2">
                        {OPERATOR_UI.inspection.colMeasured.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[10px] text-[#165C63]">{OPERATOR_UI.inspection.colMeasured.ar}</span>}
                      </th>
                      <th className="px-3 py-2">
                        {OPERATOR_UI.inspection.colCheck.en}
                        {opLang === 'ar' && <span dir="rtl" className="block text-[10px] text-[#165C63]">{OPERATOR_UI.inspection.colCheck.ar}</span>}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentConfig.parameters.map((param) => {
                      const prodSpec = selectedProduct?.specs?.[param.key];
                      const ccpSpec = getCcpParamLimits(param.key);
                      const min = prodSpec?.min ?? ccpSpec?.min ?? param.min;
                      const max = prodSpec?.max ?? ccpSpec?.max ?? param.max;
                      const val = measurements[param.key] ?? '';
                      const evalState = evaluateParamStatus(param, val);
                      const arInfo = PARAM_AR[param.key];
                      const specText =
                        param.type === 'select'
                          ? (param.options || []).join(' / ')
                          : min !== undefined && min !== null && max !== undefined && max !== null
                            ? `${min} – ${max} ${param.unit}${ccpSpec && !prodSpec?.min ? ` (CCP ${ccpSpec.target} ±10%)` : ''}`
                            : min !== undefined && min !== null
                              ? `≥ ${min} ${param.unit}`
                              : max !== undefined && max !== null
                                ? `≤ ${max} ${param.unit}`
                                : param.tolerance_pct
                                  ? `±${param.tolerance_pct}% ${param.unit}`
                                  : param.unit || 'Recorded';

                      return (
                        <tr key={param.key} className={evalState === 'FAIL' && CRITICAL_CCP_KEYS.has(param.key) ? 'bg-red-50/50' : ''}>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            <div className="flex items-center gap-1.5">
                              <span>{param.label}</span>
                              {param.test_method && (
                                <span className="text-[10px] text-slate-400">({param.test_method})</span>
                              )}
                              {arInfo && (
                                <span title={opLang === 'ar' ? arInfo.tipAr : arInfo.tipEn} className="text-slate-400 hover:text-[#165C63] cursor-help">
                                  <Info className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                            {opLang === 'ar' && arInfo && (
                              <div dir="rtl" className="text-[11px] text-[#165C63] mt-0.5">
                                {arInfo.ar} — <span className="text-slate-500 text-[10px]">{arInfo.tipAr}</span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono-tabular text-slate-500">{specText}</td>
                          <td className="px-3 py-2">
                            {param.type === 'select' ? (
                              <select
                                value={val}
                                onChange={(e) => setMeasurements({ ...measurements, [param.key]: e.target.value })}
                                className="px-2.5 py-1 border border-slate-300 rounded bg-white"
                              >
                                {(param.options || []).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={param.type === 'number' ? 'number' : 'text'}
                                dir="ltr"
                                step="0.01"
                                value={val}
                                onChange={(e) => setMeasurements({ ...measurements, [param.key]: e.target.value })}
                                placeholder={param.unit}
                                className="w-36 px-2.5 py-1 border border-slate-300 rounded font-mono-tabular"
                              />
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {evalState === 'PASS' && <StatusText value="PASS" />}
                            {evalState === 'FAIL' && <StatusText value="FAIL" />}
                            {evalState === 'NEUTRAL' && <span className="text-slate-400">-</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Hourly Subgroup Logbook Rows (Feeds SPC & Cpk Engine) */}
            {spcEnabledParams.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-800">{OPERATOR_UI.inspection.subgroupHeading.en}</h4>
                    {opLang === 'ar' && (
                      <div dir="rtl" className="text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.subgroupHeading.ar}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubgroupRows([...subgroupRows, { time: '' }])}
                    className="text-xs font-medium text-[#165C63] hover:underline"
                  >
                    {opLang === 'ar' ? OPERATOR_UI.inspection.addHourlyRow.ar : OPERATOR_UI.inspection.addHourlyRow.en}
                  </button>
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 text-left">
                      <tr>
                        <th className="px-2.5 py-2">
                          {OPERATOR_UI.inspection.timeRoll.en}
                          {opLang === 'ar' && <span dir="rtl" className="block text-[10px] text-[#165C63]">{OPERATOR_UI.inspection.timeRoll.ar}</span>}
                        </th>
                        {spcEnabledParams.slice(0, 8).map((sp) => (
                          <th key={sp.key} className="px-2.5 py-2 whitespace-nowrap">
                            {sp.label} ({sp.unit})
                            {opLang === 'ar' && PARAM_AR[sp.key] && (
                              <span dir="rtl" className="block text-[10px] font-normal text-[#165C63]">{PARAM_AR[sp.key].ar}</span>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {subgroupRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-1.5">
                            <input
                              type="text"
                              dir="ltr"
                              value={row.time || ''}
                              onChange={(e) => {
                                const next = [...subgroupRows];
                                next[idx] = { ...next[idx], time: e.target.value };
                                setSubgroupRows(next);
                              }}
                              placeholder="08:00"
                              className="w-20 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                            />
                          </td>
                          {spcEnabledParams.slice(0, 8).map((sp) => (
                            <td key={sp.key} className="px-2.5 py-1.5">
                              <input
                                type="number"
                                dir="ltr"
                                step="0.01"
                                value={row[sp.key] ?? ''}
                                onChange={(e) => {
                                  const next = [...subgroupRows];
                                  next[idx] = { ...next[idx], [sp.key]: e.target.value };
                                  setSubgroupRows(next);
                                }}
                                className="w-24 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.remarks.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.remarks.ar}</span>}
                </label>
                <textarea
                  rows={2}
                  value={formHeader.remarks}
                  onChange={(e) => setFormHeader({ ...formHeader, remarks: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {OPERATOR_UI.inspection.correctiveAction.en}
                  {opLang === 'ar' && <span dir="rtl" className="block text-[11px] text-[#165C63]">{OPERATOR_UI.inspection.correctiveAction.ar}</span>}
                </label>
                <textarea
                  rows={2}
                  value={formHeader.corrective_action}
                  onChange={(e) => setFormHeader({ ...formHeader, corrective_action: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                {opLang === 'ar' ? OPERATOR_UI.inspection.cancel.ar : OPERATOR_UI.inspection.cancel.en}
              </button>
              <button
                type="button"
                onClick={() => saveInspection(true)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-100"
              >
                {opLang === 'ar' ? OPERATOR_UI.inspection.saveDraft.ar : OPERATOR_UI.inspection.saveDraft.en}
              </button>
              <button
                type="button"
                onClick={() => saveInspection(false)}
                className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d]"
              >
                {opLang === 'ar' ? OPERATOR_UI.inspection.submitRecord.ar : OPERATOR_UI.inspection.submitRecord.en}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Record View */}
      {printRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] overflow-y-auto p-8 print-sheet">
            <div className="flex items-center justify-between border-b-2 border-[#165C63] pb-4 mb-4">
              <img
                src="/assets/aistudio/image_8b8954ba.png"
                alt="GoodSeal"
                referrerPolicy="no-referrer"
                className="h-9 w-auto object-contain"
              />
              <div className="text-right">
                <div className="text-sm font-bold text-[#0F1E36]">{currentConfig?.recorder_title}</div>
                <div className="text-xs font-mono-tabular text-slate-500">
                  {printRecord.record_no} · Form {currentConfig?.form_code}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs mb-4 bg-slate-50 p-3 rounded border border-slate-200">
              <div><span className="text-slate-500">Date:</span> <span className="font-mono-tabular font-semibold">{printRecord.inspection_date}</span></div>
              <div><span className="text-slate-500">Shift:</span> <span className="font-semibold">{printRecord.shift}</span></div>
              <div><span className="text-slate-500">Machine:</span> <span className="font-semibold">{printRecord.machine_name}</span></div>
              <div><span className="text-slate-500">Product:</span> <span className="font-mono-tabular font-semibold">{printRecord.product_code}</span></div>
              <div><span className="text-slate-500">Batch No:</span> <span className="font-mono-tabular font-semibold">{printRecord.batch_no}</span></div>
              <div><span className="text-slate-500">Result:</span> <StatusText value={printRecord.overall_result} /></div>
            </div>

            <table className="w-full text-xs border border-slate-300 mb-4">
              <thead className="bg-slate-100 text-left">
                <tr>
                  <th className="p-2 border border-slate-300">Parameter</th>
                  <th className="p-2 border border-slate-300">Specification</th>
                  <th className="p-2 border border-slate-300">Measured Value</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(printRecord.measurements || {})
                  .filter(([k]) => k !== 'subgroups')
                  .map(([k, v]) => {
                    const def = currentConfig?.parameters?.find((p) => p.key === k);
                    const unit = def?.unit || '';
                    const spec =
                      def?.type === 'select'
                        ? (def.options || []).join(' / ')
                        : def?.min !== undefined && def?.min !== null && def?.max !== undefined && def?.max !== null
                          ? `${def.min} – ${def.max} ${unit}`
                          : def?.min !== undefined && def?.min !== null
                            ? `≥ ${def.min} ${unit}`
                            : def?.max !== undefined && def?.max !== null
                              ? `≤ ${def.max} ${unit}`
                              : def?.tolerance_pct
                                ? `±${def.tolerance_pct}% ${unit}`
                                : '-';
                    return (
                      <tr key={k}>
                        <td className="p-2 border border-slate-300 font-medium">{def?.label || k}</td>
                        <td className="p-2 border border-slate-300 font-mono-tabular text-slate-500">{spec}</td>
                        <td className="p-2 border border-slate-300 font-mono-tabular font-semibold">
                          {String(v)}{unit ? ` ${unit}` : ''}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>

            {Array.isArray(printRecord.measurements?.subgroups) && printRecord.measurements.subgroups.length > 0 && (
              <div className="mb-4">
                <div className="text-xs font-bold text-slate-800 mb-1.5">Hourly / Roll Subgroup Readings</div>
                <table className="w-full text-[11px] border border-slate-300">
                  <thead className="bg-slate-100 text-left">
                    <tr>
                      <th className="p-1.5 border border-slate-300">Time / Roll</th>
                      {spcEnabledParams.slice(0, 8).map((sp) => (
                        <th key={sp.key} className="p-1.5 border border-slate-300">{sp.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {printRecord.measurements.subgroups.map((sg: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-1.5 border border-slate-300 font-mono-tabular">{sg.time || '-'}</td>
                        {spcEnabledParams.slice(0, 8).map((sp) => (
                          <td key={sp.key} className="p-1.5 border border-slate-300 font-mono-tabular">{sg[sp.key] ?? '-'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-2 gap-6 text-xs text-slate-700 pt-4 border-t border-slate-200">
              <div>
                <div className="text-slate-500">QC Inspector</div>
                {printRecord.inspector_signature_path && (
                  <div className="mt-1">
                    <ProtectedImage filePath={printRecord.inspector_signature_path} alt="Inspector Signature" className="h-9 w-auto object-contain" />
                  </div>
                )}
                <div className="font-semibold text-slate-900 mt-0.5">{printRecord.inspector_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Approved By</div>
                {printRecord.approved_signature_path && (
                  <div className="mt-1">
                    <ProtectedImage filePath={printRecord.approved_signature_path} alt="Approver Signature" className="h-9 w-auto object-contain" />
                  </div>
                )}
                <div className="font-semibold text-slate-900 mt-0.5">{printRecord.approved_by || 'Pending'}</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6 no-print">
              <button
                type="button"
                onClick={() => exportOfficialInspectionPdf(printRecord, currentConfig, findCcpForCode(printRecord.product_code))}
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
                <span>Print Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintRecord(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Parameter Configuration Modal */}
      {showConfigModal && currentConfig && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Configure Recorder Parameters — {currentConfig.form_code}
              </h3>
              <button type="button" onClick={() => setShowConfigModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Inspection Frequency (minutes)</label>
                <input
                  type="number"
                  value={configEditFreq}
                  onChange={(e) => setConfigEditFreq(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Default Sample Size</label>
                <input
                  type="number"
                  value={configEditSample}
                  onChange={(e) => setConfigEditSample(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {configEditParams.map((p, idx) => (
                <div key={p.key} className="grid grid-cols-12 gap-2 items-center text-xs p-2 bg-slate-50 rounded border border-slate-200">
                  <input
                    className="col-span-4 px-2 py-1 border border-slate-300 rounded bg-white"
                    value={p.label}
                    onChange={(e) => {
                      const next = [...configEditParams];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setConfigEditParams(next);
                    }}
                  />
                  <input
                    className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white font-mono-tabular"
                    placeholder="Unit"
                    value={p.unit}
                    onChange={(e) => {
                      const next = [...configEditParams];
                      next[idx] = { ...next[idx], unit: e.target.value };
                      setConfigEditParams(next);
                    }}
                  />
                  <input
                    type="number"
                    step="0.1"
                    className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white font-mono-tabular"
                    placeholder="Min"
                    value={p.min ?? ''}
                    onChange={(e) => {
                      const next = [...configEditParams];
                      next[idx] = { ...next[idx], min: e.target.value === '' ? null : Number(e.target.value) };
                      setConfigEditParams(next);
                    }}
                  />
                  <input
                    type="number"
                    step="0.1"
                    className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white font-mono-tabular"
                    placeholder="Max"
                    value={p.max ?? ''}
                    onChange={(e) => {
                      const next = [...configEditParams];
                      next[idx] = { ...next[idx], max: e.target.value === '' ? null : Number(e.target.value) };
                      setConfigEditParams(next);
                    }}
                  />
                  <label className="col-span-2 flex items-center gap-1 text-[11px]">
                    <input
                      type="checkbox"
                      checked={Boolean(p.spc_enabled)}
                      onChange={(e) => {
                        const next = [...configEditParams];
                        next[idx] = { ...next[idx], spc_enabled: e.target.checked };
                        setConfigEditParams(next);
                      }}
                    />
                    <span>SPC</span>
                  </label>
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() =>
                  setConfigEditParams([
                    ...configEditParams,
                    {
                      key: `custom_${Date.now()}`,
                      label: 'New Parameter',
                      unit: 'mm',
                      type: 'number',
                      min: null,
                      max: null,
                      spc_enabled: false,
                    },
                  ])
                }
                className="text-xs font-medium text-[#165C63] hover:underline"
              >
                + Add Custom Parameter
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowConfigModal(false)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
                  Cancel
                </button>
                <button type="button" onClick={saveConfigChanges} className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg">
                  Save Configuration
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Single-Lane CCP Parameters Reference Modal (138 Codes) */}
      {showCcpModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-6xl w-full max-h-[90vh] flex flex-col p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Single-Lane Bag Making CCP Standard Sealing Parameters ({ccpList.length} Codes)
                </h3>
                <p className="text-xs text-slate-500">
                  Reference sealing temperatures, dwell times, and ±10% seal strength targets (N/15mm) per product code.
                </p>
              </div>
              <button type="button" onClick={() => setShowCcpModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ccpSearch}
                  onChange={(e) => setCcpSearch(e.target.value)}
                  placeholder="Filter by product code or size (e.g. MS100000-S, 220)..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-80"
                />
              </div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                Showing {ccpList.filter((c) => !ccpSearch.trim() || c.product_code.toLowerCase().includes(ccpSearch.toLowerCase()) || c.size_label.toLowerCase().includes(ccpSearch.toLowerCase())).length} of {ccpList.length} codes
              </div>
            </div>

            <div className="overflow-auto border border-slate-200 rounded-lg flex-1">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2">Size</th>
                    <th className="px-2.5 py-2">Product Code</th>
                    <th className="px-2.5 py-2">Gland Temp / Time</th>
                    <th className="px-2.5 py-2">Cross Temp / Time</th>
                    <th className="px-2.5 py-2">Side A Temp / Time</th>
                    <th className="px-2.5 py-2">Side B Temp / Time</th>
                    <th className="px-2.5 py-2 text-right">Side (N)</th>
                    <th className="px-2.5 py-2 text-right">Cross (N)</th>
                    <th className="px-2.5 py-2 text-right">Gland (N)</th>
                    {permissions.inspections.create && <th className="px-2.5 py-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ccpList
                    .filter((c) => {
                      if (!ccpSearch.trim()) return true;
                      const q = ccpSearch.toLowerCase();
                      return c.product_code.toLowerCase().includes(q) || c.size_label.toLowerCase().includes(q);
                    })
                    .map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 font-mono-tabular">{c.size_label}L</td>
                        <td className="px-2.5 py-2 font-mono-tabular font-semibold text-[#0F1E36]">{c.product_code}</td>
                        <td className="px-2.5 py-2 font-mono-tabular">{c.gland_temp} / {c.gland_time}</td>
                        <td className="px-2.5 py-2 font-mono-tabular">{c.cross_temp} / {c.cross_time}</td>
                        <td className="px-2.5 py-2 font-mono-tabular">{c.side_a_temp} / {c.a_time}</td>
                        <td className="px-2.5 py-2 font-mono-tabular">{c.side_b_temp} / {c.b_time}</td>
                        <td className="px-2.5 py-2 font-mono-tabular text-right font-semibold">{c.side_strength_n ?? '-'}</td>
                        <td className="px-2.5 py-2 font-mono-tabular text-right font-semibold">{c.cross_strength_n ?? '-'}</td>
                        <td className="px-2.5 py-2 font-mono-tabular text-right font-semibold">{c.gland_strength_n ?? '-'}</td>
                        {permissions.inspections.create && (
                          <td className="px-2.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRecorder('single_lane');
                                setShowCcpModal(false);
                                setTimeout(() => openNewEntry(c), 0);
                              }}
                              className="text-[#165C63] font-semibold hover:underline"
                            >
                              Log Entry
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
