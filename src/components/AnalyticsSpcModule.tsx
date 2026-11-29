import { useEffect, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet } from 'lucide-react';
import { apiFetch } from '../api.ts';
import type { PermissionMatrix } from '../types.ts';
import {
  exportOfficialAnalyticsSummaryPdf,
  exportOfficialSpcReportPdf,
  exportToExcel,
} from '../utils/export.ts';

function SpcControlSvgChart({
  title,
  points,
  valueKey,
  centerLine,
  ucl,
  lcl,
  unit,
  oocKey,
  lsl,
  usl,
  target,
  isXBar,
}: {
  title: string;
  points: any[];
  valueKey: 'xBar' | 'range';
  centerLine: number;
  ucl: number;
  lcl: number;
  unit: string;
  oocKey: 'outOfControlX' | 'outOfControlR';
  lsl?: number | null;
  usl?: number | null;
  target?: number | null;
  isXBar?: boolean;
}) {
  if (points.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
        No subgroup readings available for {title}. Log hourly readings in Inspection Recorders to populate this chart.
      </div>
    );
  }

  const W = 680;
  const H = 232;
  const PAD_L = 60;
  const PAD_R = 64;
  const PAD_T = 22;
  const PAD_B = 34;

  const vals = points.map((p) => Number(p[valueKey]));
  const specExtras = isXBar
    ? [lsl, usl, target].filter((v): v is number => v !== null && v !== undefined && !Number.isNaN(Number(v)))
    : [];
  const allVals = [...vals, centerLine, ucl, lcl, ...specExtras].filter((v) => !Number.isNaN(v));
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = rawMax - rawMin || 1;
  const yMin = rawMin - span * 0.15;
  const yMax = rawMax + span * 0.15;

  const mapX = (i: number) =>
    points.length === 1
      ? PAD_L + (W - PAD_L - PAD_R) / 2
      : PAD_L + (i / (points.length - 1)) * (W - PAD_L - PAD_R);
  const mapY = (v: number) => H - PAD_B - ((v - yMin) / (yMax - yMin)) * (H - PAD_T - PAD_B);

  const polyline = points.map((p, i) => `${mapX(i)},${mapY(Number(p[valueKey]))}`).join(' ');

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-tabular text-slate-600">
          <span className="text-red-700">UCL: {ucl} {unit}</span>
          <span className="text-[#165C63]">CL: {centerLine} {unit}</span>
          <span className="text-red-700">LCL: {lcl} {unit}</span>
          {isXBar && usl !== null && usl !== undefined && <span className="text-violet-700">USL: {usl}</span>}
          {isXBar && target !== null && target !== undefined && <span className="text-emerald-700">Target: {target}</span>}
          {isXBar && lsl !== null && lsl !== undefined && <span className="text-violet-700">LSL: {lsl}</span>}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 overflow-visible">
        {/* Spec Limits & Target on X-Bar */}
        {isXBar && usl !== null && usl !== undefined && (
          <>
            <line x1={PAD_L} y1={mapY(usl)} x2={W - PAD_R} y2={mapY(usl)} stroke="#7C3AED" strokeDasharray="6 3" strokeWidth="1.2" />
            <text x={W - PAD_R + 5} y={mapY(usl) + 3} fontSize="9.5" fill="#7C3AED" className="font-mono-tabular">
              USL {usl}
            </text>
          </>
        )}
        {isXBar && target !== null && target !== undefined && (
          <>
            <line x1={PAD_L} y1={mapY(target)} x2={W - PAD_R} y2={mapY(target)} stroke="#059669" strokeDasharray="2 3" strokeWidth="1.2" />
            <text x={W - PAD_R + 5} y={mapY(target) + 3} fontSize="9.5" fill="#059669" className="font-mono-tabular">
              TGT {target}
            </text>
          </>
        )}
        {isXBar && lsl !== null && lsl !== undefined && (
          <>
            <line x1={PAD_L} y1={mapY(lsl)} x2={W - PAD_R} y2={mapY(lsl)} stroke="#7C3AED" strokeDasharray="6 3" strokeWidth="1.2" />
            <text x={W - PAD_R + 5} y={mapY(lsl) + 3} fontSize="9.5" fill="#7C3AED" className="font-mono-tabular">
              LSL {lsl}
            </text>
          </>
        )}

        {/* Horizontal control lines */}
        <line x1={PAD_L} y1={mapY(ucl)} x2={W - PAD_R} y2={mapY(ucl)} stroke="#DC2626" strokeDasharray="4 3" strokeWidth="1.2" />
        <text x={4} y={mapY(ucl) + 3} fontSize="10" fill="#DC2626" className="font-mono-tabular">
          UCL {ucl}
        </text>

        <line x1={PAD_L} y1={mapY(centerLine)} x2={W - PAD_R} y2={mapY(centerLine)} stroke="#165C63" strokeWidth="1.4" />
        <text x={4} y={mapY(centerLine) + 3} fontSize="10" fill="#165C63" className="font-mono-tabular">
          CL {centerLine}
        </text>

        <line x1={PAD_L} y1={mapY(lcl)} x2={W - PAD_R} y2={mapY(lcl)} stroke="#DC2626" strokeDasharray="4 3" strokeWidth="1.2" />
        <text x={4} y={mapY(lcl) + 3} fontSize="10" fill="#DC2626" className="font-mono-tabular">
          LCL {lcl}
        </text>

        {/* Data line */}
        <polyline fill="none" stroke="#0F1E36" strokeWidth="2" points={polyline} />

        {/* Points */}
        {points.map((p, i) => {
          const cx = mapX(i);
          const cy = mapY(Number(p[valueKey]));
          const ooc = Boolean(p[oocKey]);
          const runFlag = isXBar && Boolean(p.runRuleFlag);
          const fill = ooc ? '#DC2626' : runFlag ? '#D97706' : '#0F1E36';
          return (
            <g key={p.index}>
              <circle cx={cx} cy={cy} r={ooc || runFlag ? 5 : 3.5} fill={fill} stroke="#FFFFFF" strokeWidth="1.5" />
              <text x={cx} y={H - 12} textAnchor="middle" fontSize="9" fill="#64748B" className="font-mono-tabular">
                #{p.index}
              </text>
              <title>{`${p.label}${p.machine ? ' · ' + p.machine : ''} (${p.shift}): ${p[valueKey]} ${unit}${p.alertReason ? ' — ' + p.alertReason : ''}`}</title>
            </g>
          );
        })}
      </svg>

      {isXBar && (
        <div className="flex flex-wrap items-center gap-4 mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#0F1E36] inline-block" /> In Control</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" /> Nelson Drift Rule (7pt side / 6pt trend / 2-of-3 2σ)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Beyond UCL/LCL or Spec</span>
        </div>
      )}
    </div>
  );
}

export function AnalyticsSpcModule({ permissions }: { permissions: PermissionMatrix }) {
  const [subTab, setSubTab] = useState<'spc' | 'reports'>('spc');
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  // SPC Controls
  const [recorderType, setRecorderType] = useState('single_and_four_lane');
  const [spcSource, setSpcSource] = useState<'combined' | 'inspections' | 'lab'>('combined');
  const [spcProductId, setSpcProductId] = useState('');
  const [spcParam, setSpcParam] = useState('total_thickness_um');
  const [spcData, setSpcData] = useState<any | null>(null);
  const [availableParams, setAvailableParams] = useState<any[]>([]);
  const [allTestStats, setAllTestStats] = useState<any[]>([]);
  const [statsGroupFilter, setStatsGroupFilter] = useState<'All' | 'Film' | 'Bag' | 'Laboratory'>('All');

  // Summary Reports Filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [filterProduct, setFilterProduct] = useState('');
  const [summaryData, setSummaryData] = useState<any | null>(null);
  const [paretoDim, setParetoDim] = useState<'byClassification' | 'byMachine' | 'byShift' | 'bySupplier'>('byClassification');

  useEffect(() => {
    Promise.all([apiFetch<any[]>('/api/products'), apiFetch<any[]>('/api/customers')])
      .then(([p, c]) => {
        setProducts(p);
        setCustomers(c);
      })
      .catch(() => {});
  }, []);

  async function loadSpc() {
    setError(null);
    try {
      const params = new URLSearchParams({
        recorder_type: recorderType,
        param: spcParam,
        source: spcSource,
      });
      if (spcProductId) params.set('product_id', spcProductId);
      const statParams = new URLSearchParams();
      if (spcProductId) statParams.set('product_id', spcProductId);

      const [res, statsRes] = await Promise.all([
        apiFetch<any>(`/api/analytics/spc?${params.toString()}`),
        apiFetch<any[]>(`/api/analytics/all-test-stats?${statParams.toString()}`).catch(() => []),
      ]);
      setSpcData(res.spc);
      setAvailableParams(res.availableParameters || []);
      setAllTestStats(statsRes);
      if (res.spc?.parameterKey && res.spc.parameterKey !== spcParam) {
        setSpcParam(res.spc.parameterKey);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to compute SPC metrics');
    }
  }

  async function loadSummary() {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (filterCustomer) params.set('customer_id', filterCustomer);
      if (filterProduct) params.set('product_id', filterProduct);
      const res = await apiFetch<any>(`/api/analytics/summary?${params.toString()}`);
      setSummaryData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    }
  }

  useEffect(() => {
    loadSpc();
  }, [recorderType, spcSource, spcProductId, spcParam]);

  useEffect(() => {
    loadSummary();
  }, [fromDate, toDate, filterCustomer, filterProduct]);

  function exportSummaryExcel() {
    if (!summaryData) return;
    exportToExcel(
      'GoodSeal_QC_Analytics_Report',
      'Inspection Performance',
      (summaryData.inspectionStats || []).map((r: any) => ({
        Recorder: r.recorder_type,
        Machine: r.machine_name,
        TotalInspections: r.total,
        Passed: r.passed,
        Failed: r.failed,
        RejectionRatePct: r.total > 0 ? Math.round((r.failed / r.total) * 1000) / 10 : 0,
      }))
    );
  }

  function exportSpcPdf() {
    const recorderLabels: Record<string, string> = {
      single_and_four_lane: 'Single-Lane & 4-Lane Bag Making (Combined F-12/03)',
      all_bag_making: 'All Bag Making Lines',
      all_film: 'All Film Lines',
      all: 'All Film, Bag & Lab Recorders',
      single_lane: 'Single-Lane Bag Making (F-12/03)',
      four_lane: '4-Lane Bag Making (F-12/03)',
      map_bag: 'MAP Bag Making (F-12/03)',
      pouch_bag: 'Pouch Bag Making (F-12/32)',
      blown_film: 'Blown Film Line (F-12/26)',
      raw_material: 'Incoming Film / Raw Material (F-12/01)',
      slitter: 'Slitter Machine (F-12/29)',
      lab_only: 'Laboratory Test Recorders Only',
    };
    const sourceLabels: Record<string, string> = {
      combined: 'Combined (Inspections + Lab Tests)',
      inspections: 'Inspection Recorders Only',
      lab: 'Laboratory Test Recorders Only',
    };
    const prod = products.find((p) => String(p.id) === spcProductId);
    exportOfficialSpcReportPdf({
      spcData,
      allTestStats,
      recorderLabel: recorderLabels[recorderType] || recorderType,
      sourceLabel: sourceLabels[spcSource] || spcSource,
      productLabel: prod ? `${prod.product_code} — ${prod.product_name}` : 'All Products on Line',
      statsGroupFilter,
    });
  }

  function exportSummaryPdf() {
    if (!summaryData) return;
    const cust = customers.find((c) => String(c.id) === filterCustomer);
    const prod = products.find((p) => String(p.id) === filterProduct);
    exportOfficialAnalyticsSummaryPdf({
      summaryData,
      filters: {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        customerLabel: cust?.customer_name || undefined,
        productLabel: prod ? `${prod.product_code} — ${prod.product_name}` : undefined,
      },
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">SPC Process Control &amp; QC Analytics</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time X-Bar &amp; R control charts, Cp/Cpk capability indices, shift trends, and quality performance reporting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'spc' && permissions.analytics.export && (
            <button
              type="button"
              onClick={exportSpcPdf}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-red-700" />
              <span>Download Statistical PDF</span>
            </button>
          )}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setSubTab('spc')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                subTab === 'spc' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              SPC &amp; Cpk Control Charts
            </button>
            <button
              type="button"
              onClick={() => setSubTab('reports')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                subTab === 'reports' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              QC Reports &amp; Trends
            </button>
          </div>
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {subTab === 'spc' ? (
        <div className="space-y-6">
          {/* SPC Filter Controls */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Machine Line / Recorder</label>
              <select
                value={recorderType}
                onChange={(e) => setRecorderType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="single_and_four_lane">Single-Lane &amp; 4-Lane Bag Making (Combined F-12/03)</option>
                <option value="all_bag_making">All Bag Making Lines (Single / 4-Lane / MAP / Pouch)</option>
                <option value="all_film">All Film Lines (Blown Film / Incoming Film / Slitter)</option>
                <option value="all">All Film, Bag &amp; Lab Recorders (Combined)</option>
                <option value="single_lane">Single-Lane Bag Making (F-12/03)</option>
                <option value="four_lane">4-Lane Bag Making (F-12/03)</option>
                <option value="map_bag">MAP Bag Making (F-12/03)</option>
                <option value="pouch_bag">Pouch Bag Making (F-12/32)</option>
                <option value="blown_film">Blown Film Line (F-12/26)</option>
                <option value="raw_material">Incoming Film / Raw Material (F-12/01)</option>
                <option value="slitter">Slitter Machine (F-12/29)</option>
                <option value="lab_only">Laboratory Test Recorders Only</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Data Source Linkage</label>
              <select
                value={spcSource}
                onChange={(e) => setSpcSource(e.target.value as 'combined' | 'inspections' | 'lab')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="combined">Combined (Inspections + Lab Tests)</option>
                <option value="inspections">Inspection Recorders Only</option>
                <option value="lab">Laboratory Test Recorders Only</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Product Specification Filter</label>
              <select
                value={spcProductId}
                onChange={(e) => setSpcProductId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Products on Line</option>
                {products
                  .filter((p) => {
                    if (String(p.id) === String(spcProductId)) return true;
                    if (recorderType === 'single_and_four_lane') {
                      return ['Single-Lane & 4-Lane Bag Making', 'Single-Lane Bag Making', '4-Lane Bag Making'].includes(p.machine_type);
                    }
                    if (recorderType === 'single_lane') {
                      return p.machine_type === 'Single-Lane Bag Making' || p.machine_type === 'Single-Lane & 4-Lane Bag Making';
                    }
                    if (recorderType === 'four_lane') {
                      return p.machine_type === '4-Lane Bag Making' || p.machine_type === 'Single-Lane & 4-Lane Bag Making';
                    }
                    if (recorderType === 'map_bag') return p.machine_type === 'MAP Bag Making';
                    if (recorderType === 'pouch_bag') return p.machine_type === 'Pouch Bag Making';
                    if (recorderType === 'all_bag_making') return p.category === 'Bag' || p.category === 'Pouch';
                    if (['blown_film', 'raw_material', 'slitter', 'all_film'].includes(recorderType)) {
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
            <div>
              <label className="block font-medium text-slate-700 mb-1">Controlled Test / Parameter</label>
              <select
                value={spcParam}
                onChange={(e) => setSpcParam(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {availableParams.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label} ({p.unit || 'val'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {spcData && (
            <>
              {/* Out of control & Nelson Run Rule alert banner */}
              {(spcData.outOfControlCount > 0 || (spcData.runRuleAlerts || []).length > 0) && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 space-y-1">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>
                      <strong>SPC Alert:</strong> {spcData.outOfControlCount} subgroup(s) violated UCL/LCL, specification limits, or Nelson trend rules on {spcData.parameterLabel}.
                    </span>
                  </div>
                  {(spcData.runRuleAlerts || []).length > 0 && (
                    <div className="pl-6 text-[11px] text-amber-900 font-medium">
                      Run Rules Triggered: {(spcData.runRuleAlerts as string[]).join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Capability KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">Grand Mean (X-double-bar)</div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                    {spcData.grandMean} <span className="text-xs font-normal text-slate-500">{spcData.unit}</span>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">Avg Range (R-bar)</div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                    {spcData.avgRange} <span className="text-xs font-normal text-slate-500">{spcData.unit}</span>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">Est. Sigma (R-bar / d2)</div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">{spcData.sigmaEst}</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">Process Potential (Cp)</div>
                  <div className="text-lg font-bold font-mono-tabular text-[#165C63] mt-1">
                    {spcData.cp !== null ? spcData.cp : 'N/A'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">Process Capability (Cpk)</div>
                  <div
                    className={`text-lg font-bold font-mono-tabular mt-1 ${
                      spcData.cpk === null
                        ? 'text-slate-500'
                        : spcData.cpk >= 1.33
                          ? 'text-emerald-700'
                          : spcData.cpk >= 1.0
                            ? 'text-amber-700'
                            : 'text-red-700'
                    }`}
                  >
                    {spcData.cpk !== null ? spcData.cpk : 'N/A'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">Subgroups / Readings</div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                    {spcData.subgroupCount} / {spcData.totalObservations}
                  </div>
                </div>
              </div>

              {/* X-Bar & R Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <SpcControlSvgChart
                  title={`X-Bar Chart — ${spcData.parameterLabel}`}
                  points={spcData.points}
                  valueKey="xBar"
                  centerLine={spcData.grandMean}
                  ucl={spcData.uclX}
                  lcl={spcData.lclX}
                  lsl={spcData.lsl}
                  usl={spcData.usl}
                  target={spcData.target}
                  isXBar
                  unit={spcData.unit}
                  oocKey="outOfControlX"
                />
                <SpcControlSvgChart
                  title={`Range (R) Chart — ${spcData.parameterLabel}`}
                  points={spcData.points}
                  valueKey="range"
                  centerLine={spcData.avgRange}
                  ucl={spcData.uclR}
                  lcl={spcData.lclR}
                  unit={spcData.unit}
                  oocKey="outOfControlR"
                />
              </div>

              {/* Shift-Based Quality Trends */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">Shift-Based Process Stability Summary</h4>
                {spcData.shiftSummary.length === 0 ? (
                  <div className="text-xs text-slate-500">No shift readings recorded for this filter.</div>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-slate-500">
                        <th className="py-2">Shift</th>
                        <th className="py-2 text-right">Subgroups</th>
                        <th className="py-2 text-right">Shift Mean</th>
                        <th className="py-2 text-right">Avg Range</th>
                        <th className="py-2 text-right">Out-of-Control Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {spcData.shiftSummary.map((s: any) => (
                        <tr key={s.shift}>
                          <td className="py-2 font-semibold text-slate-900">{s.shift}</td>
                          <td className="py-2 text-right font-mono-tabular">{s.count}</td>
                          <td className="py-2 text-right font-mono-tabular">{s.mean} {spcData.unit}</td>
                          <td className="py-2 text-right font-mono-tabular">{s.avgRange} {spcData.unit}</td>
                          <td className={`py-2 text-right font-mono-tabular font-semibold ${s.oocCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                            {s.oocCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {/* Full Film, Bag & Laboratory Tests Statistical Capability Matrix */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  All Film, Bag &amp; Laboratory Tests — Statistical Capability Matrix
                </h4>
                <p className="text-xs text-slate-500">
                  Aggregated statistical summary across every numeric Film test, Bag test, and Laboratory test recorder. Click any row to load its X-Bar &amp; R control charts above.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit text-xs">
                {(['All', 'Film', 'Bag', 'Laboratory'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setStatsGroupFilter(g)}
                    className={`px-3 py-1.5 font-medium rounded-md ${
                      statsGroupFilter === g ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Group</th>
                    <th className="px-3 py-2.5 font-medium">Test / Parameter</th>
                    <th className="px-3 py-2.5 font-medium">Method</th>
                    <th className="px-3 py-2.5 font-medium text-right">n</th>
                    <th className="px-3 py-2.5 font-medium text-right">Mean</th>
                    <th className="px-3 py-2.5 font-medium text-right">Std Dev</th>
                    <th className="px-3 py-2.5 font-medium text-right">Min – Max</th>
                    <th className="px-3 py-2.5 font-medium text-right">Spec Limits</th>
                    <th className="px-3 py-2.5 font-medium text-right">Cpk</th>
                    <th className="px-3 py-2.5 font-medium text-right">Pass Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allTestStats
                    .filter((row) => statsGroupFilter === 'All' || row.group === statsGroupFilter)
                    .map((row) => {
                      const isSelected = spcParam === row.paramKey && recorderType === row.recorderType;
                      return (
                        <tr
                          key={`${row.group}-${row.paramKey}`}
                          onClick={() => {
                            setRecorderType(row.recorderType);
                            setSpcSource(row.group === 'Laboratory' ? 'lab' : 'combined');
                            setSpcParam(row.paramKey);
                          }}
                          className={`cursor-pointer hover:bg-teal-50/50 transition-colors ${
                            isSelected ? 'bg-teal-50/80' : ''
                          }`}
                        >
                          <td className="px-3 py-2 font-semibold text-[#165C63]">{row.group}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {row.label} {row.unit ? <span className="text-slate-400">({row.unit})</span> : null}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{row.testMethod}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular">{row.count}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-semibold">{row.mean}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular">{row.stdDev}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-600">
                            {row.min} – {row.max}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-600">
                            {row.lsl !== null || row.usl !== null
                              ? `${row.lsl ?? '-'} to ${row.usl ?? '-'}`
                              : '-'}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono-tabular font-bold ${
                              row.cpk === null
                                ? 'text-slate-400'
                                : row.cpk >= 1.33
                                  ? 'text-emerald-700'
                                  : row.cpk >= 1.0
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                            }`}
                          >
                            {row.cpk !== null ? row.cpk : 'N/A'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-semibold">
                            <span className={row.passRatePct >= 95 ? 'text-emerald-700' : 'text-red-700'}>
                              {row.passRatePct}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Analytics Filters & Exports */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-slate-600 mb-1">From Date</label>
                <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">To Date</label>
                <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Customer</label>
                <select value={filterCustomer} onChange={(e) => setFilterCustomer(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="">All Customers</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.customer_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Product</label>
                <select value={filterProduct} onChange={(e) => setFilterProduct(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="">All Products</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.product_code}</option>)}
                </select>
              </div>
            </div>

            {permissions.analytics.export && (
              <div className="flex items-center gap-2">
                <button type="button" onClick={exportSummaryExcel} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Export Excel</span>
                </button>
                <button type="button" onClick={exportSummaryPdf} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5 text-red-700" />
                  <span>Export PDF</span>
                </button>
              </div>
            )}
          </div>

          {summaryData && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Machine Rejection Rates */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">Machine Inspection &amp; Rejection Rates</h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-2">Machine</th>
                      <th className="py-2 text-right">Total</th>
                      <th className="py-2 text-right">Pass</th>
                      <th className="py-2 text-right">Fail</th>
                      <th className="py-2 text-right">Rejection %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(summaryData.inspectionStats || []).map((r: any, idx: number) => (
                      <tr key={idx}>
                        <td className="py-2 font-medium text-slate-900">{r.machine_name}</td>
                        <td className="py-2 text-right font-mono-tabular">{r.total}</td>
                        <td className="py-2 text-right font-mono-tabular text-emerald-700">{r.passed}</td>
                        <td className="py-2 text-right font-mono-tabular text-red-700">{r.failed}</td>
                        <td className="py-2 text-right font-mono-tabular font-semibold">
                          {r.total > 0 ? Math.round((r.failed / r.total) * 1000) / 10 : 0}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Monthly NCR Summary */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">Monthly NCR &amp; Closure Report</h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-2">Month</th>
                      <th className="py-2 text-right">Internal</th>
                      <th className="py-2 text-right">Supplier</th>
                      <th className="py-2 text-right">Customer Complaints</th>
                      <th className="py-2 text-right">Closed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(summaryData.ncrMonthly || []).map((m: any) => (
                      <tr key={m.month}>
                        <td className="py-2 font-mono-tabular font-medium">{m.month}</td>
                        <td className="py-2 text-right font-mono-tabular">{m.internal_ncrs}</td>
                        <td className="py-2 text-right font-mono-tabular text-amber-700">{m.supplier_ncrs ?? 0}</td>
                        <td className="py-2 text-right font-mono-tabular text-red-700">{m.customer_ncrs ?? m.external_ncrs}</td>
                        <td className="py-2 text-right font-mono-tabular text-emerald-700">{m.closed_ncrs}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Product Rejection Rates */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">Product Rejection Analysis</h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-2">Product Code</th>
                      <th className="py-2 text-right">Inspected</th>
                      <th className="py-2 text-right">Failed</th>
                      <th className="py-2 text-right">Fail Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(summaryData.productRejection || []).map((p: any) => (
                      <tr key={p.product_code}>
                        <td className="py-2 font-mono-tabular font-semibold">{p.product_code}</td>
                        <td className="py-2 text-right font-mono-tabular">{p.total}</td>
                        <td className="py-2 text-right font-mono-tabular text-red-700">{p.failed}</td>
                        <td className="py-2 text-right font-mono-tabular">
                          {p.total > 0 ? Math.round((p.failed / p.total) * 1000) / 10 : 0}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* COA Issuance, Sample Approval & Lab Compliance */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">COA Issuance Status</h4>
                  <div className="flex flex-wrap gap-4 text-xs">
                    {(summaryData.coaIssuance || []).map((c: any) => (
                      <div key={c.status}>
                        <span className="text-slate-500">{c.status}:</span>{' '}
                        <span className="font-mono-tabular font-semibold text-slate-900">{c.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100">
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">Sample Approval Pipeline</h4>
                  <div className="flex flex-wrap gap-4 text-xs">
                    {(summaryData.sampleRates || []).map((s: any) => (
                      <div key={s.status}>
                        <span className="text-slate-500">{s.status}:</span>{' '}
                        <span className="font-mono-tabular font-semibold text-slate-900">{s.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100">
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">Laboratory Compliance by Category</h4>
                  <div className="space-y-1 text-xs">
                    {(summaryData.labCompliance || []).map((l: any) => (
                      <div key={l.test_category} className="flex justify-between">
                        <span className="text-slate-700">{l.test_category}</span>
                        <span className="font-mono-tabular font-semibold text-emerald-700">
                          {l.passed}/{l.total} PASS
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Defect Pareto Breakdown Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 lg:col-span-2 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Defect Pareto Analysis (80/20 Root Focus)</h4>
                    <p className="text-[11px] text-slate-500">
                      Ranks highest-impact defect classifications, machines, shifts, and suppliers with cumulative share %.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                    {([
                      ['byClassification', 'Defect Classification'],
                      ['byMachine', 'By Machine'],
                      ['byShift', 'By Shift'],
                      ['bySupplier', 'By Supplier'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setParetoDim(key)}
                        className={`px-2.5 py-1 rounded font-medium ${
                          paretoDim === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const rows: any[] = summaryData.defectPareto?.[paretoDim] || [];
                  if (rows.length === 0) {
                    return <div className="text-xs text-slate-500 py-4">No defect events or failures recorded for this dimension.</div>;
                  }
                  const topRows = rows.slice(0, 8);
                  const maxCnt = Math.max(...topRows.map((r) => Number(r.count || 0)), 1);
                  const W = 680;
                  const H = 175;
                  const PL = 36;
                  const PR = 42;
                  const PT = 16;
                  const PB = 34;
                  const chartW = W - PL - PR;
                  const chartH = H - PT - PB;
                  const slotW = chartW / topRows.length;
                  const barW = Math.min(44, slotW * 0.58);
                  const cumLine = topRows
                    .map((r, i) => {
                      const cx = PL + slotW * i + slotW / 2;
                      const cy = PT + chartH - (Number(r.cumulativePct || 0) / 100) * chartH;
                      return `${cx},${cy}`;
                    })
                    .join(' ');
                  const y80 = PT + chartH - 0.8 * chartH;

                  return (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48 border border-slate-100 rounded bg-slate-50/40">
                        <line x1={PL} y1={y80} x2={W - PR} y2={y80} stroke="#D97706" strokeDasharray="4 3" strokeWidth="1" />
                        <text x={W - PR + 4} y={y80 + 3} fontSize="9" fill="#D97706" className="font-mono-tabular">80%</text>
                        {topRows.map((r, i) => {
                          const bh = (Number(r.count) / maxCnt) * chartH;
                          const bx = PL + slotW * i + (slotW - barW) / 2;
                          const by = PT + chartH - bh;
                          return (
                            <g key={r.label}>
                              <rect x={bx} y={by} width={barW} height={bh} rx={2} fill="#0F1E36" />
                              <text x={bx + barW / 2} y={Math.max(PT - 2, by - 4)} textAnchor="middle" fontSize="9" fill="#0F1E36" className="font-mono-tabular font-semibold">
                                {r.count}
                              </text>
                              <text x={bx + barW / 2} y={H - 12} textAnchor="middle" fontSize="8.5" fill="#475569">
                                {String(r.label).length > 12 ? `${String(r.label).slice(0, 11)}…` : r.label}
                              </text>
                            </g>
                          );
                        })}
                        <polyline fill="none" stroke="#DC2626" strokeWidth="1.8" points={cumLine} />
                        {topRows.map((r, i) => {
                          const cx = PL + slotW * i + slotW / 2;
                          const cy = PT + chartH - (Number(r.cumulativePct || 0) / 100) * chartH;
                          return (
                            <circle key={`pt-${r.label}`} cx={cx} cy={cy} r={3} fill="#DC2626" stroke="#fff" strokeWidth="1">
                              <title>{`${r.label}: ${r.count} (${r.pct}% · Cumulative ${r.cumulativePct}%)`}</title>
                            </circle>
                          );
                        })}
                      </svg>

                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-left text-slate-500">
                            <th className="py-1.5">Category / Item</th>
                            <th className="py-1.5 text-right">Count</th>
                            <th className="py-1.5 text-right">Share %</th>
                            <th className="py-1.5 text-right">Cumulative %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rows.map((r) => (
                            <tr key={r.label}>
                              <td className="py-1.5 font-medium text-slate-900">{r.label}</td>
                              <td className="py-1.5 text-right font-mono-tabular">{r.count}</td>
                              <td className="py-1.5 text-right font-mono-tabular">{r.pct}%</td>
                              <td className="py-1.5 text-right font-mono-tabular font-semibold text-[#165C63]">{r.cumulativePct}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>

              {/* Supplier Performance Scorecards */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 lg:col-span-2">
                <div className="mb-3">
                  <h4 className="text-sm font-semibold text-slate-900">Supplier Quality Performance Scorecards</h4>
                  <p className="text-[11px] text-slate-500">
                    Auto-scored from F-12/01 &amp; F-12/17 incoming inspection pass rates, Supplier NCR frequency, and audit scores.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-slate-500">
                        <th className="py-2">Supplier</th>
                        <th className="py-2">Material Type</th>
                        <th className="py-2 text-right">Incoming Lots (Pass/Total)</th>
                        <th className="py-2 text-right">Incoming Pass Rate</th>
                        <th className="py-2 text-right">Supplier NCRs</th>
                        <th className="py-2 text-right">Audit Score</th>
                        <th className="py-2 text-right">Auto Quality Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(summaryData.supplierScorecards || []).map((s: any) => (
                        <tr key={s.id}>
                          <td className="py-2 font-semibold text-slate-900">{s.supplier_name}</td>
                          <td className="py-2 text-slate-600">{s.material_type}</td>
                          <td className="py-2 text-right font-mono-tabular">
                            {s.incoming_passed ?? 0} / {s.incoming_total ?? 0}
                          </td>
                          <td className="py-2 text-right font-mono-tabular">
                            {s.incoming_pass_rate !== null && s.incoming_pass_rate !== undefined ? `${s.incoming_pass_rate}%` : 'No Lots'}
                          </td>
                          <td className={`py-2 text-right font-mono-tabular font-semibold ${(s.supplier_ncrs || 0) > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                            {s.supplier_ncrs ?? 0}
                          </td>
                          <td className="py-2 text-right font-mono-tabular">{s.audit_score}%</td>
                          <td className="py-2 text-right font-mono-tabular font-bold">
                            <span className={s.quality_score >= 85 ? 'text-emerald-700' : s.quality_score >= 70 ? 'text-amber-700' : 'text-red-700'}>
                              {s.quality_score}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
