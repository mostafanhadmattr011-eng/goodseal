import React, { useEffect, useState } from 'react';
import { Download, FileCheck2, GitCommitHorizontal, Paperclip, Plus, Printer, Search, Upload, X } from 'lucide-react';
import { apiFetch, downloadProtectedFile, uploadFile } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import {
  exportOfficialBatchDossierPdf,
  exportOfficialCoaPdf,
  exportOfficialInspectionPdf,
  exportOfficialLabTestPdf,
  exportOfficialNcrPdf,
  exportTableToPdf,
} from '../utils/export.ts';
import { StatusText } from './StatusText.tsx';

type QmsTab = 'traceability' | 'holds' | 'calibrations' | 'suppliers' | 'handovers' | 'training' | 'audits';

export function QmsOperationsModule({ permissions }: { permissions: PermissionMatrix }) {
  const [tab, setTab] = useState<QmsTab>('traceability');
  const [overview, setOverview] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Traceability state
  const [batchQuery, setBatchQuery] = useState('3203');
  const [recentBatches, setRecentBatches] = useState<any[]>([]);
  const [traceResult, setTraceResult] = useState<any | null>(null);
  const [showBatchPrintModal, setShowBatchPrintModal] = useState(false);

  // Forms
  const [showHoldForm, setShowHoldForm] = useState(false);
  const [holdForm, setHoldForm] = useState({ product_code: '', product_name: '', batch_no: '', quantity: 0, unit: 'PCS', reason: '' });

  const [showCalForm, setShowCalForm] = useState(false);
  const [calForm, setCalForm] = useState({
    equipment_id: '', equipment_name: '', serial_no: '', location: 'QC Lab',
    last_cal_date: '', next_cal_date: '', certificate_no: '', cert_file_path: '', cert_file_name: '',
  });

  const [showHandoverForm, setShowHandoverForm] = useState(false);
  const [handoverForm, setHandoverForm] = useState({
    handover_date: new Date().toISOString().slice(0, 10),
    shift: 'Shift A',
    outgoing_officer: '',
    incoming_officer: '',
    machine_status_summary: '',
    open_issues: '',
    pending_tests: '',
  });

  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [supplierForm, setSupplierForm] = useState({
    supplier_code: '', supplier_name: '', material_type: '', contact_info: '', qualification_status: 'Approved', audit_score: 90,
  });

  const [showTrainingForm, setShowTrainingForm] = useState(false);
  const [trainingForm, setTrainingForm] = useState({
    employee_name: '', employee_role: 'QC Inspector', topic: '', standard_ref: '', training_date: new Date().toISOString().slice(0, 10), trainer: '', assessment_score: 95,
  });

  async function loadOverview() {
    try {
      const res = await apiFetch<any>('/api/qms/overview');
      setOverview(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load QMS operations');
    }
  }

  async function runTrace(batch: string) {
    if (!batch.trim()) return;
    setError(null);
    try {
      const res = await apiFetch<any>(`/api/traceability/${encodeURIComponent(batch.trim())}`);
      setTraceResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Traceability lookup failed');
    }
  }

  useEffect(() => {
    loadOverview();
    apiFetch<any[]>('/api/traceability-batches')
      .then((rows) => {
        setRecentBatches(rows);
        const initial = rows?.[0]?.batch_no || '3203';
        setBatchQuery(initial);
        runTrace(initial);
      })
      .catch(() => {
        runTrace('3203');
      });
  }, []);

  async function releaseHold(id: number, status: 'Released' | 'Scrapped' | 'Reworked') {
    try {
      await apiFetch(`/api/qms/holds/${id}/release`, {
        method: 'POST',
        body: JSON.stringify({ status, disposition_notes: `Disposition set to ${status}` }),
      });
      await loadOverview();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Hold update failed');
    }
  }

  function getInspectionConfig(recorderType: string) {
    return traceResult?.inspectionConfigs?.[recorderType];
  }

  function getCcpForProduct(productCode?: string) {
    if (!productCode || !Array.isArray(traceResult?.ccpSpecs)) return undefined;
    const clean = productCode.trim().toUpperCase();
    return traceResult.ccpSpecs.find(
      (c: any) =>
        c.product_code.toUpperCase() === clean ||
        c.product_code.toUpperCase() === clean.replace(/-S$/i, '')
    );
  }

  async function downloadAllBatchAttachments() {
    const files: any[] = traceResult?.attachments || [];
    for (const f of files) {
      try {
        await downloadProtectedFile(f.file_path, f.file_name);
      } catch {
        // continue downloading remaining attachments
      }
    }
  }

  const renderInspectionStepCard = (r: any) => {
    const cfg = getInspectionConfig(r.recorder_type);
    const ccp = getCcpForProduct(r.product_code);
    return (
      <div key={r.id} className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-tabular font-semibold text-[#0F1E36]">
            {r.record_no} ({cfg?.form_code || r.recorder_type})
          </span>
          <StatusText value={r.overall_result} />
        </div>
        <div className="text-[11px] text-slate-600">
          {r.inspection_date} · {r.shift} · {r.supplier_name || r.machine_name || '-'}
        </div>
        <div className="text-[11px] font-mono-tabular text-slate-500">
          Product: {r.product_code || '-'} · Batch {r.batch_no || '-'} · WO {r.work_order || '-'}
        </div>
        <div className="pt-1 flex items-center gap-3">
          <button
            type="button"
            onClick={() => exportOfficialInspectionPdf(r, cfg, ccp)}
            className="text-[11px] font-semibold text-[#165C63] hover:underline inline-flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>Download Inspection PDF</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="no-print">
        <h2 className="text-xl font-bold text-slate-900">QMS Operations &amp; Production Batch Traceability</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          End-to-end batch genealogy (F-19/05), quarantined holds, equipment calibrations, supplier qualification, shift handovers, training, and audits.
        </p>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 no-print">{error}</div>}

      {/* Sub-module Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-wrap gap-1.5 no-print">
        {([
          ['traceability', 'Batch Traceability'],
          ['holds', 'Hold & Release'],
          ['calibrations', 'Calibration Management'],
          ['suppliers', 'Supplier Quality'],
          ['handovers', 'Shift Handover'],
          ['training', 'Training Records'],
          ['audits', 'Audit Preparation'],
        ] as Array<[QmsTab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === id ? 'bg-[#0F1E36] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. BATCH TRACEABILITY */}
      {tab === 'traceability' && (
        <div className="space-y-4 no-print">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runTrace(batchQuery);
            }}
            className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  list="trace-batches-list"
                  value={batchQuery}
                  onChange={(e) => setBatchQuery(e.target.value)}
                  placeholder="Enter Batch No. or Work Order (e.g. 3203, 1681, WO-970)..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular"
                />
                <datalist id="trace-batches-list">
                  {recentBatches.map((b) => (
                    <option key={b.batch_no} value={b.batch_no}>
                      {b.batch_no} {b.work_order ? `(${b.work_order})` : ''} {b.product_code || ''}
                    </option>
                  ))}
                </datalist>
              </div>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg">
                Trace Batch Chain
              </button>
              {traceResult && (
                <>
                  <button
                    type="button"
                    onClick={() => exportOfficialBatchDossierPdf(traceResult)}
                    className="px-3.5 py-2 text-xs font-medium bg-[#165C63] text-white rounded-lg hover:bg-[#11484d] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Complete Batch Dossier (PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBatchPrintModal(true)}
                    className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Complete Batch Dossier</span>
                  </button>
                  {(traceResult.attachments || []).length > 0 && (
                    <button
                      type="button"
                      onClick={downloadAllBatchAttachments}
                      className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-sky-800 rounded-lg hover:bg-sky-50 inline-flex items-center gap-1.5"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Download All Attachments ({traceResult.attachments.length})</span>
                    </button>
                  )}
                </>
              )}
            </div>

            {recentBatches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500">Recent Batches:</span>
                {recentBatches.slice(0, 8).map((b) => (
                  <button
                    key={b.batch_no}
                    type="button"
                    onClick={() => {
                      setBatchQuery(b.batch_no);
                      runTrace(b.batch_no);
                    }}
                    className={`px-2 py-0.5 rounded border font-mono-tabular ${
                      batchQuery === b.batch_no
                        ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {b.batch_no}
                  </button>
                ))}
              </div>
            )}
          </form>

          {traceResult && (
            <div className="space-y-4">
              {/* Batch Summary Strip */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500">Batch / Query</div>
                  <div className="font-mono-tabular font-bold text-[#0F1E36]">{traceResult.batch}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Work Orders</div>
                  <div className="font-mono-tabular font-semibold">{(traceResult.workOrders || []).join(', ') || '-'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Product Codes</div>
                  <div className="font-mono-tabular font-semibold">{(traceResult.productCodes || []).join(', ') || '-'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Raw &amp; Film</div>
                  <div className="font-mono-tabular font-semibold">
                    {(traceResult.rawMaterialsAndSlitter || []).length} / {(traceResult.filmProduction || []).length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Bag &amp; Dispatch</div>
                  <div className="font-mono-tabular font-semibold">
                    {(traceResult.bagProduction || []).length} / {(traceResult.dispatchInspections || []).length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Lab / NCR / Hold</div>
                  <div className="font-mono-tabular font-semibold">
                    {(traceResult.labTests || []).length} / {(traceResult.ncrs || []).length} / {(traceResult.holds || []).length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Issued COAs</div>
                  <div className="font-mono-tabular font-bold text-[#165C63]">{(traceResult.coas || []).length}</div>
                </div>
              </div>

              {/* All Process Steps Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {/* Step 1: Raw Materials & Auxiliaries */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <GitCommitHorizontal className="w-4 h-4 text-[#165C63]" />
                    <span>1. Incoming Raw Materials &amp; Auxiliaries</span>
                  </div>
                  {(traceResult.rawMaterialsAndSlitter || []).length === 0 ? (
                    <div className="text-slate-500">No linked raw material/auxiliary records.</div>
                  ) : (
                    traceResult.rawMaterialsAndSlitter.map(renderInspectionStepCard)
                  )}
                </div>

                {/* Step 2: Blown Film & Slitting */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="font-semibold text-slate-900">2. Blown Film &amp; Slitting Process</div>
                  {(traceResult.filmProduction || []).length === 0 ? (
                    <div className="text-slate-500">No blown film or slitter inspections linked.</div>
                  ) : (
                    traceResult.filmProduction.map(renderInspectionStepCard)
                  )}
                </div>

                {/* Step 3: Bag & Pouch Making */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="font-semibold text-slate-900">3. Bag &amp; Pouch Making Process</div>
                  {(traceResult.bagProduction || []).length === 0 ? (
                    <div className="text-slate-500">No bag making inspections linked.</div>
                  ) : (
                    traceResult.bagProduction.map(renderInspectionStepCard)
                  )}
                </div>

                {/* Step 4: Laboratory Tests */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="font-semibold text-slate-900">4. Laboratory Testing</div>
                  {(traceResult.labTests || []).length === 0 ? (
                    <div className="text-slate-500">No laboratory test records linked.</div>
                  ) : (
                    traceResult.labTests.map((l: any) => (
                      <div key={l.id} className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-semibold text-[#0F1E36]">{l.test_no}</span>
                          <StatusText value={l.result} />
                        </div>
                        <div className="font-medium text-slate-800">{l.test_name}</div>
                        <div className="text-[11px] text-slate-600 font-mono-tabular">
                          {l.measured_value !== null ? `${l.measured_value} ${l.unit || ''}` : l.results_summary} · {l.test_date}
                        </div>
                        <div className="pt-1 flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => exportOfficialLabTestPdf(l)}
                            className="text-[11px] font-semibold text-[#165C63] hover:underline inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download Lab PDF</span>
                          </button>
                          {l.report_file_path && (
                            <button
                              type="button"
                              onClick={() => downloadProtectedFile(l.report_file_path, l.report_file_name)}
                              className="text-[11px] text-sky-700 hover:underline inline-flex items-center gap-1"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>Attachment</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Step 5: NCRs & Holds */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="font-semibold text-slate-900">5. Non-Conformances &amp; QC Holds</div>
                  {(traceResult.ncrs || []).length === 0 && (traceResult.holds || []).length === 0 ? (
                    <div className="text-slate-500">No NCRs or Holds recorded for this batch.</div>
                  ) : (
                    <>
                      {(traceResult.ncrs || []).map((n: any) => (
                        <div key={`ncr-${n.id}`} className="p-2.5 bg-red-50/40 rounded border border-red-200 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular font-semibold text-red-900">{n.ncr_no} ({n.ncr_type})</span>
                            <StatusText value={n.status} />
                          </div>
                          <div className="text-slate-700">{n.defect_classification}</div>
                          <button
                            type="button"
                            onClick={() => exportOfficialNcrPdf(n)}
                            className="text-[11px] font-semibold text-red-800 hover:underline inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download NCR PDF (F-17/01)</span>
                          </button>
                        </div>
                      ))}
                      {(traceResult.holds || []).map((h: any) => (
                        <div key={`hold-${h.id}`} className="p-2.5 bg-amber-50/40 rounded border border-amber-200 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular font-semibold text-amber-900">{h.hold_no}</span>
                            <StatusText value={h.status} />
                          </div>
                          <div className="text-slate-700">{h.reason}</div>
                          <div className="text-[11px] font-mono-tabular text-slate-500">{h.quantity} {h.unit}</div>
                        </div>
                      ))}
                    </>
                  )}
                </div>

                {/* Step 6: Dispatch & COAs & TDS */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="font-semibold text-slate-900">6. Dispatch, COAs &amp; TDS Documents</div>
                  {(traceResult.dispatchInspections || []).map(renderInspectionStepCard)}
                  {(traceResult.coas || []).map((c: any) => (
                    <div key={`coa-${c.id}`} className="p-2.5 bg-teal-50/40 rounded border border-[#165C63]/30 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular font-semibold text-[#0F1E36]">{c.coa_no} R{c.revision_no}</span>
                        <StatusText value={c.status} />
                      </div>
                      <div className="text-[11px] text-slate-600">{c.customer_name} · {c.product_code}</div>
                      <button
                        type="button"
                        onClick={() => exportOfficialCoaPdf(c)}
                        className="text-[11px] font-semibold text-[#165C63] hover:underline inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download Official COA PDF</span>
                      </button>
                    </div>
                  ))}
                  {(traceResult.attachments || []).map((att: any, idx: number) => (
                    <div key={`att-${idx}`} className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
                      <div className="font-semibold text-slate-800">{att.category}</div>
                      <div className="text-[11px] text-slate-600 truncate">{att.ref}</div>
                      <button
                        type="button"
                        onClick={() => downloadProtectedFile(att.file_path, att.file_name)}
                        className="text-[11px] font-semibold text-sky-700 hover:underline inline-flex items-center gap-1"
                      >
                        <FileCheck2 className="w-3 h-3" />
                        <span>Download {att.file_name}</span>
                      </button>
                    </div>
                  ))}
                  {(traceResult.dispatchInspections || []).length === 0 &&
                    (traceResult.coas || []).length === 0 &&
                    (traceResult.attachments || []).length === 0 && (
                      <div className="text-slate-500">No dispatch, COA, or TDS attachments linked yet.</div>
                    )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. HOLD & RELEASE */}
      {tab === 'holds' && overview && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Quarantined Batches (Hold &amp; Release)</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportTableToPdf({
                    filename: 'GoodSeal_QC_Hold_Release_Report',
                    title: 'Quarantined Batches & Hold Disposition Report',
                    formCode: 'QMS-HLD',
                    headers: ['Hold No', 'Product', 'Batch No', 'Qty', 'Reason', 'Status', 'Disposition Notes'],
                    rows: overview.holds.map((h: any) => [
                      h.hold_no,
                      `${h.product_code} — ${h.product_name}`,
                      h.batch_no,
                      `${h.quantity} ${h.unit}`,
                      h.reason,
                      h.status,
                      h.disposition_notes || '-',
                    ]),
                    landscape: true,
                  })
                }
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-red-700" />
                <span>PDF Report</span>
              </button>
              {permissions.qms.manage && (
                <button type="button" onClick={() => setShowHoldForm(true)} className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /><span>Place Batch On Hold</span>
                </button>
              )}
            </div>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2">Hold No</th>
                <th className="py-2">Product / Batch</th>
                <th className="py-2">Qty</th>
                <th className="py-2">Reason</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Disposition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.holds.map((h: any) => (
                <tr key={h.id}>
                  <td className="py-2.5 font-mono-tabular font-semibold">{h.hold_no}</td>
                  <td className="py-2.5"><div>{h.product_code} — {h.product_name}</div><div className="font-mono-tabular text-[11px] text-slate-500">Batch: {h.batch_no}</div></td>
                  <td className="py-2.5 font-mono-tabular">{h.quantity} {h.unit}</td>
                  <td className="py-2.5 max-w-xs text-slate-600">{h.reason}</td>
                  <td className="py-2.5"><StatusText value={h.status} /></td>
                  <td className="py-2.5 text-right space-x-2">
                    {h.status === 'On Hold' && permissions.qms.releaseHold && (
                      <>
                        <button type="button" onClick={() => releaseHold(h.id, 'Released')} className="text-emerald-700 font-semibold hover:underline">Release</button>
                        <button type="button" onClick={() => releaseHold(h.id, 'Reworked')} className="text-amber-700 hover:underline">Rework</button>
                        <button type="button" onClick={() => releaseHold(h.id, 'Scrapped')} className="text-red-700 hover:underline">Scrap</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. CALIBRATIONS */}
      {tab === 'calibrations' && overview && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Equipment Calibration Schedule</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportTableToPdf({
                    filename: 'GoodSeal_Calibration_Schedule_Report',
                    title: 'Equipment Calibration Schedule & Compliance',
                    formCode: 'QMS-CAL',
                    headers: ['Equipment ID', 'Instrument Name', 'Location / SN', 'Last Cal', 'Next Due', 'Certificate No', 'Status'],
                    rows: overview.calibrations.map((c: any) => [
                      c.equipment_id,
                      c.equipment_name,
                      `${c.location} · SN ${c.serial_no || '-'}`,
                      c.last_cal_date,
                      c.next_cal_date,
                      c.certificate_no || '-',
                      c.status,
                    ]),
                    landscape: true,
                  })
                }
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-red-700" />
                <span>PDF Report</span>
              </button>
              {permissions.qms.manage && (
                <button type="button" onClick={() => setShowCalForm(true)} className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /><span>Add Instrument</span>
                </button>
              )}
            </div>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2">Equipment ID</th>
                <th className="py-2">Instrument Name &amp; Location</th>
                <th className="py-2">Last Cal</th>
                <th className="py-2">Next Due</th>
                <th className="py-2">Certificate</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.calibrations.map((c: any) => (
                <tr key={c.id}>
                  <td className="py-2.5 font-mono-tabular font-semibold">{c.equipment_id}</td>
                  <td className="py-2.5"><div>{c.equipment_name}</div><div className="text-[11px] text-slate-500">{c.location} · SN {c.serial_no}</div></td>
                  <td className="py-2.5 font-mono-tabular">{c.last_cal_date}</td>
                  <td className="py-2.5 font-mono-tabular font-semibold">{c.next_cal_date}</td>
                  <td className="py-2.5 font-mono-tabular">
                    {c.cert_file_path ? (
                      <button type="button" onClick={() => downloadProtectedFile(c.cert_file_path, c.cert_file_name)} className="text-sky-700 hover:underline">
                        {c.certificate_no || 'Download'}
                      </button>
                    ) : (
                      c.certificate_no || '-'
                    )}
                  </td>
                  <td className="py-2.5"><StatusText value={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. SUPPLIERS */}
      {tab === 'suppliers' && overview && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Supplier Quality Management &amp; Auto-Scoring</h3>
              <p className="text-[11px] text-slate-500">
                Composite Quality Score = 70% Incoming Pass Rate (F-12/01 &amp; F-12/17) + 30% Audit Score − 6 pts per Supplier NCR.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportTableToPdf({
                    filename: 'GoodSeal_Approved_Suppliers_Report',
                    title: 'Approved Supplier Qualification & Quality Scorecard',
                    formCode: 'QMS-SUP',
                    headers: ['Code', 'Supplier Name', 'Supplied Material', 'Incoming Lots', 'Pass Rate', 'Supplier NCRs', 'Audit %', 'Quality Score', 'Status'],
                    rows: overview.suppliers.map((s: any) => [
                      s.supplier_code,
                      s.supplier_name,
                      s.material_type,
                      `${s.incoming_passed ?? 0}/${s.incoming_total ?? 0}`,
                      s.incoming_pass_rate !== null && s.incoming_pass_rate !== undefined ? `${s.incoming_pass_rate}%` : 'No Lots',
                      s.supplier_ncrs ?? 0,
                      `${s.audit_score}%`,
                      `${s.quality_score ?? s.audit_score}%`,
                      s.qualification_status,
                    ]),
                    landscape: true,
                  })
                }
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-red-700" />
                <span>PDF Report</span>
              </button>
              {permissions.qms.manage && (
                <button type="button" onClick={() => setShowSupplierForm(true)} className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /><span>Register Supplier</span>
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2">Code</th>
                  <th className="py-2">Supplier Name</th>
                  <th className="py-2">Supplied Material</th>
                  <th className="py-2 text-right">Incoming Lots</th>
                  <th className="py-2 text-right">Pass Rate</th>
                  <th className="py-2 text-right">Supplier NCRs</th>
                  <th className="py-2 text-right">Audit Score</th>
                  <th className="py-2 text-right">Quality Score</th>
                  <th className="py-2 pl-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.suppliers.map((s: any) => (
                  <tr key={s.id}>
                    <td className="py-2.5 font-mono-tabular font-semibold">{s.supplier_code}</td>
                    <td className="py-2.5 font-semibold text-slate-900">{s.supplier_name}</td>
                    <td className="py-2.5 text-slate-600">{s.material_type}</td>
                    <td className="py-2.5 text-right font-mono-tabular">
                      {s.incoming_passed ?? 0}/{s.incoming_total ?? 0}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular">
                      {s.incoming_pass_rate !== null && s.incoming_pass_rate !== undefined ? `${s.incoming_pass_rate}%` : '-'}
                    </td>
                    <td className={`py-2.5 text-right font-mono-tabular font-semibold ${(s.supplier_ncrs || 0) > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                      {s.supplier_ncrs ?? 0}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular">{s.audit_score}%</td>
                    <td className="py-2.5 text-right font-mono-tabular font-bold">
                      <span className={(s.quality_score ?? 100) >= 85 ? 'text-emerald-700' : (s.quality_score ?? 100) >= 70 ? 'text-amber-700' : 'text-red-700'}>
                        {s.quality_score ?? s.audit_score}%
                      </span>
                    </td>
                    <td className="py-2.5 pl-4"><StatusText value={s.qualification_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. SHIFT HANDOVER */}
      {tab === 'handovers' && overview && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">QC Shift Handover Logbook</h3>
            <button type="button" onClick={() => setShowHandoverForm(true)} className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /><span>Log Shift Handover</span>
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {overview.handovers.map((h: any) => (
              <div key={h.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular font-semibold text-[#0F1E36]">{h.handover_date} · {h.shift}</span>
                  <span className="text-slate-500">{h.outgoing_officer} → {h.incoming_officer}</span>
                </div>
                <div className="text-slate-800">{h.machine_status_summary}</div>
                {h.open_issues && <div className="text-amber-800">Open Issues: {h.open_issues}</div>}
                {h.pending_tests && <div className="text-slate-600">Pending Tests: {h.pending_tests}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. TRAINING RECORDS */}
      {tab === 'training' && overview && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">QC Employee Training &amp; Competency Matrix</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportTableToPdf({
                    filename: 'GoodSeal_QC_Training_Matrix_Report',
                    title: 'QC Employee Training & Competency Matrix',
                    formCode: 'QMS-TRN',
                    headers: ['Employee', 'Role', 'Training Topic', 'Standard', 'Date', 'Trainer', 'Score %', 'Status'],
                    rows: overview.training.map((t: any) => [
                      t.employee_name,
                      t.employee_role,
                      t.topic,
                      t.standard_ref || '-',
                      t.training_date,
                      t.trainer,
                      t.assessment_score ?? '-',
                      t.status,
                    ]),
                    landscape: true,
                  })
                }
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-red-700" />
                <span>PDF Report</span>
              </button>
              {permissions.qms.manage && (
                <button type="button" onClick={() => setShowTrainingForm(true)} className="px-3 py-1.5 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /><span>Add Training Record</span>
                </button>
              )}
            </div>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2">Employee</th>
                <th className="py-2">Training Topic</th>
                <th className="py-2">Date</th>
                <th className="py-2">Trainer</th>
                <th className="py-2 text-right">Score</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.training.map((t: any) => (
                <tr key={t.id}>
                  <td className="py-2.5"><div className="font-semibold">{t.employee_name}</div><div className="text-[11px] text-slate-500">{t.employee_role}</div></td>
                  <td className="py-2.5"><div>{t.topic}</div><div className="text-[11px] text-slate-500">{t.standard_ref}</div></td>
                  <td className="py-2.5 font-mono-tabular">{t.training_date}</td>
                  <td className="py-2.5">{t.trainer}</td>
                  <td className="py-2.5 text-right font-mono-tabular">{t.assessment_score ?? '-'}%</td>
                  <td className="py-2.5"><StatusText value={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 7. AUDIT PREPARATION */}
      {tab === 'audits' && overview && (
        <div className="space-y-4">
          {overview.audits.map((a: any) => (
            <div key={a.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{a.audit_name}</h3>
                  <div className="text-xs text-slate-500 font-mono-tabular">
                    {a.standard} · Scheduled {a.scheduled_date} · Auditor: {a.auditor}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold font-mono-tabular text-[#165C63]">{a.readiness_pct}% Ready</div>
                  <StatusText value={a.status} />
                </div>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(a.clauses || []).map((c: any) => (
                  <div key={c.id} className="py-2 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-slate-900">{c.clause}</div>
                      <div className="text-[11px] text-slate-500">Owner: {c.owner} · Evidence: {c.evidence}</div>
                    </div>
                    <StatusText value={c.status} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Hold Modal */}
      {showHoldForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold">Place Batch on QC Hold</h3>
              <button type="button" onClick={() => setShowHoldForm(false)}><X className="w-5 h-5" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/qms/holds', { method: 'POST', body: JSON.stringify(holdForm) });
                setShowHoldForm(false);
                await loadOverview();
              }}
              className="space-y-3 text-xs"
            >
              <input required placeholder="Product Code" value={holdForm.product_code} onChange={(e) => setHoldForm({ ...holdForm, product_code: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              <input required placeholder="Product Name" value={holdForm.product_name} onChange={(e) => setHoldForm({ ...holdForm, product_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Batch No" value={holdForm.batch_no} onChange={(e) => setHoldForm({ ...holdForm, batch_no: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
                <input type="number" required placeholder="Qty" value={holdForm.quantity} onChange={(e) => setHoldForm({ ...holdForm, quantity: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              </div>
              <textarea required rows={3} placeholder="Hold Reason" value={holdForm.reason} onChange={(e) => setHoldForm({ ...holdForm, reason: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowHoldForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-red-700 text-white rounded-lg">Quarantine Batch</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Calibration Modal */}
      {showCalForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold">Add Calibration Instrument</h3>
              <button type="button" onClick={() => setShowCalForm(false)}><X className="w-5 h-5" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/qms/calibrations', { method: 'POST', body: JSON.stringify(calForm) });
                setShowCalForm(false);
                await loadOverview();
              }}
              className="space-y-3 text-xs"
            >
              <input required placeholder="Equipment ID (e.g. CAL-MIC-04)" value={calForm.equipment_id} onChange={(e) => setCalForm({ ...calForm, equipment_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              <input required placeholder="Equipment Name" value={calForm.equipment_name} onChange={(e) => setCalForm({ ...calForm, equipment_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">Last Calibration *</label>
                  <input type="date" required value={calForm.last_cal_date} onChange={(e) => setCalForm({ ...calForm, last_cal_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Next Due Date *</label>
                  <input type="date" required value={calForm.next_cal_date} onChange={(e) => setCalForm({ ...calForm, next_cal_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <input placeholder="Certificate Number" value={calForm.certificate_no} onChange={(e) => setCalForm({ ...calForm, certificate_no: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{calForm.cert_file_name || 'Upload Calibration Certificate'}</span>
                <input type="file" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const up = await uploadFile(f);
                    setCalForm({ ...calForm, cert_file_path: up.file_path, cert_file_name: up.file_name });
                  }
                }} />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCalForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Instrument</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Modal */}
      {showSupplierForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold">Register Approved Supplier</h3>
              <button type="button" onClick={() => setShowSupplierForm(false)}><X className="w-5 h-5" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/qms/suppliers', { method: 'POST', body: JSON.stringify(supplierForm) });
                setShowSupplierForm(false);
                await loadOverview();
              }}
              className="space-y-3 text-xs"
            >
              <input required placeholder="Supplier Code" value={supplierForm.supplier_code} onChange={(e) => setSupplierForm({ ...supplierForm, supplier_code: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              <input required placeholder="Supplier Name" value={supplierForm.supplier_name} onChange={(e) => setSupplierForm({ ...supplierForm, supplier_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input required placeholder="Material Type" value={supplierForm.material_type} onChange={(e) => setSupplierForm({ ...supplierForm, material_type: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="number" placeholder="Audit Score %" value={supplierForm.audit_score} onChange={(e) => setSupplierForm({ ...supplierForm, audit_score: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowSupplierForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Supplier</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Handover Modal */}
      {showHandoverForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold">Log Shift Handover</h3>
              <button type="button" onClick={() => setShowHandoverForm(false)}><X className="w-5 h-5" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/qms/handovers', { method: 'POST', body: JSON.stringify(handoverForm) });
                setShowHandoverForm(false);
                await loadOverview();
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <input type="date" required value={handoverForm.handover_date} onChange={(e) => setHandoverForm({ ...handoverForm, handover_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <select value={handoverForm.shift} onChange={(e) => setHandoverForm({ ...handoverForm, shift: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="Shift A">Shift A</option><option value="Shift B">Shift B</option><option value="Shift C">Shift C</option>
                </select>
              </div>
              <input required placeholder="Outgoing QC Officer" value={handoverForm.outgoing_officer} onChange={(e) => setHandoverForm({ ...handoverForm, outgoing_officer: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input required placeholder="Incoming QC Officer" value={handoverForm.incoming_officer} onChange={(e) => setHandoverForm({ ...handoverForm, incoming_officer: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <textarea required rows={2} placeholder="Machine & Line Status Summary" value={handoverForm.machine_status_summary} onChange={(e) => setHandoverForm({ ...handoverForm, machine_status_summary: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="Open Issues / Holds" value={handoverForm.open_issues} onChange={(e) => setHandoverForm({ ...handoverForm, open_issues: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowHandoverForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Submit Handover</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Training Modal */}
      {showTrainingForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold">Add QC Training Record</h3>
              <button type="button" onClick={() => setShowTrainingForm(false)}><X className="w-5 h-5" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/qms/training', { method: 'POST', body: JSON.stringify(trainingForm) });
                setShowTrainingForm(false);
                await loadOverview();
              }}
              className="space-y-3 text-xs"
            >
              <input required placeholder="Employee Name" value={trainingForm.employee_name} onChange={(e) => setTrainingForm({ ...trainingForm, employee_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input required placeholder="Training Topic" value={trainingForm.topic} onChange={(e) => setTrainingForm({ ...trainingForm, topic: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input required placeholder="Trainer Name" value={trainingForm.trainer} onChange={(e) => setTrainingForm({ ...trainingForm, trainer: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" required value={trainingForm.training_date} onChange={(e) => setTrainingForm({ ...trainingForm, training_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input type="number" placeholder="Score %" value={trainingForm.assessment_score} onChange={(e) => setTrainingForm({ ...trainingForm, assessment_score: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowTrainingForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">Save Record</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Complete Batch Traceability Dossier Modal */}
      {showBatchPrintModal && traceResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[92vh] overflow-y-auto p-8 print-sheet space-y-5 text-xs">
            <div className="flex items-center justify-between border-b-2 border-[#0F1E36] pb-3">
              <img
                src="/assets/aistudio/image_8b8954ba.png"
                alt="GoodSeal"
                referrerPolicy="no-referrer"
                className="h-9 w-auto object-contain"
              />
              <div className="text-right">
                <div className="text-base font-bold text-[#0F1E36]">COMPLETE BATCH TRACEABILITY DOSSIER</div>
                <div className="text-xs font-mono-tabular text-slate-600">
                  Batch / WO: {traceResult.batch} · Form F-19/05
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded border border-slate-300">
              <div><strong>Work Orders:</strong> {(traceResult.workOrders || []).join(', ') || '-'}</div>
              <div><strong>Products:</strong> {(traceResult.productCodes || []).join(', ') || '-'}</div>
              <div><strong>Total Records:</strong> {(traceResult.allInspections || []).length} Insp · {(traceResult.labTests || []).length} Lab · {(traceResult.coas || []).length} COA</div>
            </div>

            {[
              { title: '1. Incoming Raw Materials, Auxiliaries & Slitter', rows: traceResult.rawMaterialsAndSlitter || [] },
              { title: '2. Blown Film & Slitting Production', rows: traceResult.filmProduction || [] },
              { title: '3. Bag & Pouch Making In-Process Inspections', rows: traceResult.bagProduction || [] },
              { title: '6. Dispatch & Vehicle Loading Inspections', rows: traceResult.dispatchInspections || [] },
            ].map((sec) => (
              <div key={sec.title} className="space-y-1.5">
                <div className="font-bold text-[#0F1E36] border-b border-slate-300 pb-1">{sec.title}</div>
                {sec.rows.length === 0 ? (
                  <div className="text-slate-500">No records logged.</div>
                ) : (
                  sec.rows.map((r: any) => {
                    const cfg = getInspectionConfig(r.recorder_type);
                    const paramMap = new Map<string, any>((cfg?.parameters || []).map((p: any) => [p.key, p]));
                    return (
                      <div key={r.id} className="border border-slate-300 rounded p-2.5 space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span className="font-mono-tabular">
                            {r.record_no} ({cfg?.form_code || r.recorder_type}) — {r.machine_name || r.supplier_name}
                          </span>
                          <span>{r.inspection_date} · {r.shift} · {r.overall_result}</span>
                        </div>
                        <div className="text-[11px] text-slate-700">
                          {Object.entries(r.measurements || {})
                            .filter(([k, v]) => k !== 'subgroups' && v !== '' && v !== null)
                            .map(([k, v]) => {
                              const def = paramMap.get(k);
                              return `${def?.label || k}: ${v}${def?.unit ? ` ${def.unit}` : ''}`;
                            })
                            .join('  |  ')}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ))}

            <div className="space-y-1.5">
              <div className="font-bold text-[#0F1E36] border-b border-slate-300 pb-1">4. Laboratory Testing</div>
              {(traceResult.labTests || []).length === 0 ? (
                <div className="text-slate-500">No laboratory test records linked.</div>
              ) : (
                <table className="w-full border border-slate-300 text-[11px]">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="p-1.5 border border-slate-300 text-left">Test No</th>
                      <th className="p-1.5 border border-slate-300 text-left">Test &amp; Method</th>
                      <th className="p-1.5 border border-slate-300 text-left">Measured</th>
                      <th className="p-1.5 border border-slate-300 text-left">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traceResult.labTests.map((l: any) => (
                      <tr key={l.id}>
                        <td className="p-1.5 border border-slate-300 font-mono-tabular">{l.test_no}</td>
                        <td className="p-1.5 border border-slate-300">{l.test_name} ({l.test_method || l.test_category})</td>
                        <td className="p-1.5 border border-slate-300 font-mono-tabular">
                          {l.measured_value !== null ? `${l.measured_value} ${l.unit || ''}` : l.results_summary}
                        </td>
                        <td className="p-1.5 border border-slate-300 font-semibold">{l.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="font-bold text-[#0F1E36] border-b border-slate-300 pb-1">5. Non-Conformance Reports &amp; Holds</div>
              {(traceResult.ncrs || []).length === 0 && (traceResult.holds || []).length === 0 ? (
                <div className="text-slate-500">Zero NCRs or QC Holds raised for this batch.</div>
              ) : (
                <div className="space-y-1">
                  {(traceResult.ncrs || []).map((n: any) => (
                    <div key={n.id} className="p-2 border border-slate-300 rounded">
                      <strong>{n.ncr_no} ({n.ncr_type} — {n.status}):</strong> {n.defect_classification} — {n.problem_description}.{' '}
                      <em>CAPA:</em> {n.corrective_action || 'Pending'}
                    </div>
                  ))}
                  {(traceResult.holds || []).map((h: any) => (
                    <div key={h.id} className="p-2 border border-slate-300 rounded">
                      <strong>{h.hold_no} ({h.status}):</strong> {h.reason} ({h.quantity} {h.unit})
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-bold text-[#0F1E36] border-b border-slate-300 pb-1">7. Certificates of Analysis (COAs)</div>
              {(traceResult.coas || []).length === 0 ? (
                <div className="text-slate-500">No COAs issued for this batch.</div>
              ) : (
                traceResult.coas.map((c: any) => (
                  <div key={c.id} className="border border-slate-300 rounded p-2.5 space-y-1.5">
                    <div className="font-semibold">
                      {c.coa_no} Rev {c.revision_no} · {c.customer_name} · {c.product_code} · Status: {c.status}
                    </div>
                    <table className="w-full border border-slate-300 text-[11px]">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="p-1 border border-slate-300 text-left">Property</th>
                          <th className="p-1 border border-slate-300 text-left">Method</th>
                          <th className="p-1 border border-slate-300 text-left">Actual</th>
                          <th className="p-1 border border-slate-300 text-left">Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(c.test_results || []).map((tr: any, idx: number) => (
                          <tr key={idx}>
                            <td className="p-1 border border-slate-300">{tr.property}</td>
                            <td className="p-1 border border-slate-300">{tr.method}</td>
                            <td className="p-1 border border-slate-300 font-mono-tabular">{tr.actual || '-'} {tr.unit}</td>
                            <td className="p-1 border border-slate-300 font-semibold">{tr.result || 'PASS'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 no-print">
              <button
                type="button"
                onClick={() => exportOfficialBatchDossierPdf(traceResult)}
                className="px-4 py-2 text-xs bg-[#165C63] text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Complete PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs bg-[#0F1E36] text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print All Steps</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBatchPrintModal(false)}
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
