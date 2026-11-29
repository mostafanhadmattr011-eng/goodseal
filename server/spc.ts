export interface SpcSubgroupPoint {
  index: number;
  label: string;
  inspectionId: number;
  recordNo: string;
  date: string;
  shift: string;
  machine: string;
  batchNo: string;
  values: number[];
  xBar: number;
  range: number;
  outOfControlX: boolean;
  outOfControlR: boolean;
  runRuleFlag?: boolean;
  runRules?: string[];
  alertReason?: string;
}

export interface SpcAnalysisResult {
  parameterKey: string;
  parameterLabel: string;
  unit: string;
  subgroupCount: number;
  subgroupSize: number;
  totalObservations: number;
  grandMean: number;
  avgRange: number;
  sigmaEst: number;
  uclX: number;
  lclX: number;
  uclR: number;
  lclR: number;
  usl: number | null;
  lsl: number | null;
  target: number | null;
  cp: number | null;
  cpk: number | null;
  outOfControlCount: number;
  runRuleCount: number;
  runRuleAlerts: string[];
  points: SpcSubgroupPoint[];
  shiftSummary: Array<{
    shift: string;
    count: number;
    mean: number;
    avgRange: number;
    oocCount: number;
  }>;
}

// Standard ASTM/SQC constants for subgroup sizes n = 2..10
const SQC_CONSTANTS: Record<number, { A2: number; D3: number; D4: number; d2: number }> = {
  1: { A2: 2.660, D3: 0, D4: 3.267, d2: 1.128 }, // Individual / Moving Range fallback
  2: { A2: 1.880, D3: 0, D4: 3.267, d2: 1.128 },
  3: { A2: 1.023, D3: 0, D4: 2.574, d2: 1.693 },
  4: { A2: 0.729, D3: 0, D4: 2.282, d2: 2.059 },
  5: { A2: 0.577, D3: 0, D4: 2.114, d2: 2.326 },
  6: { A2: 0.483, D3: 0, D4: 2.004, d2: 2.534 },
  7: { A2: 0.419, D3: 0.076, D4: 1.924, d2: 2.704 },
  8: { A2: 0.373, D3: 0.136, D4: 1.864, d2: 2.847 },
  9: { A2: 0.337, D3: 0.184, D4: 1.816, d2: 2.970 },
  10: { A2: 0.308, D3: 0.223, D4: 1.777, d2: 3.078 },
};

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function computeSpcAnalysis(params: {
  parameterKey: string;
  parameterLabel: string;
  unit: string;
  lsl: number | null;
  usl: number | null;
  target: number | null;
  subgroups: Array<{
    inspectionId: number;
    recordNo: string;
    date: string;
    shift: string;
    machine: string;
    batchNo: string;
    label: string;
    values: number[];
  }>;
}): SpcAnalysisResult {
  const effectiveTarget =
    params.target !== null && params.target !== undefined
      ? params.target
      : params.lsl !== null && params.usl !== null
        ? round4((params.lsl + params.usl) / 2)
        : null;

  const validSubgroups = params.subgroups.filter((s) => s.values.length > 0);
  if (validSubgroups.length === 0) {
    return {
      parameterKey: params.parameterKey,
      parameterLabel: params.parameterLabel,
      unit: params.unit,
      subgroupCount: 0,
      subgroupSize: 0,
      totalObservations: 0,
      grandMean: 0,
      avgRange: 0,
      sigmaEst: 0,
      uclX: 0,
      lclX: 0,
      uclR: 0,
      lclR: 0,
      usl: params.usl,
      lsl: params.lsl,
      target: effectiveTarget,
      cp: null,
      cpk: null,
      outOfControlCount: 0,
      runRuleCount: 0,
      runRuleAlerts: [],
      points: [],
      shiftSummary: [],
    };
  }

  const avgN = Math.round(
    validSubgroups.reduce((sum, s) => sum + s.values.length, 0) / validSubgroups.length
  );
  const clampedN = Math.max(1, Math.min(10, avgN));
  const constants = SQC_CONSTANTS[clampedN];

  const preliminary = validSubgroups.map((s, idx) => {
    const mean = s.values.reduce((a, b) => a + b, 0) / s.values.length;
    const range =
      s.values.length > 1
        ? Math.max(...s.values) - Math.min(...s.values)
        : idx > 0
          ? Math.abs(mean - (validSubgroups[idx - 1].values[0] ?? mean))
          : 0;
    return { ...s, xBar: mean, range };
  });

  const grandMean = preliminary.reduce((sum, p) => sum + p.xBar, 0) / preliminary.length;
  const avgRange = preliminary.reduce((sum, p) => sum + p.range, 0) / preliminary.length;

  const uclX = grandMean + constants.A2 * avgRange;
  const lclX = grandMean - constants.A2 * avgRange;
  const uclR = constants.D4 * avgRange;
  const lclR = constants.D3 * avgRange;
  const sigmaEst = avgRange > 0 ? avgRange / constants.d2 : 0;
  const sigmaXBar = (uclX - grandMean) / 3;

  let cp: number | null = null;
  let cpk: number | null = null;
  if (sigmaEst > 0 && params.usl !== null && params.lsl !== null) {
    cp = round4((params.usl - params.lsl) / (6 * sigmaEst));
    const cpu = (params.usl - grandMean) / (3 * sigmaEst);
    const cpl = (grandMean - params.lsl) / (3 * sigmaEst);
    cpk = round4(Math.min(cpu, cpl));
  } else if (sigmaEst > 0 && params.usl !== null) {
    cpk = round4((params.usl - grandMean) / (3 * sigmaEst));
  } else if (sigmaEst > 0 && params.lsl !== null) {
    cpk = round4((grandMean - params.lsl) / (3 * sigmaEst));
  }

  // Western Electric / Nelson Run Rules detection across X-bar points
  const pointRunRules: Array<Set<string>> = preliminary.map(() => new Set<string>());
  const runRuleAlertSummary = new Set<string>();

  if (preliminary.length >= 3 && avgRange > 0) {
    // Nelson Rule 2: 7+ consecutive points strictly on one side of grand mean (CL)
    let runStart = 0;
    let runSide: 1 | -1 | 0 = 0;
    for (let i = 0; i < preliminary.length; i++) {
      const diff = preliminary[i].xBar - grandMean;
      const side: 1 | -1 | 0 = diff > 1e-9 ? 1 : diff < -1e-9 ? -1 : 0;
      if (side !== 0 && side === runSide) {
        if (i - runStart + 1 >= 7) {
          const msg = `Nelson Rule 2: 7+ consecutive points ${side > 0 ? 'above' : 'below'} Center Line`;
          runRuleAlertSummary.add(msg);
          for (let j = runStart; j <= i; j++) pointRunRules[j].add(msg);
        }
      } else {
        runStart = i;
        runSide = side;
      }
    }

    // Nelson Rule 3: 6+ consecutive points strictly increasing or strictly decreasing
    let trendStart = 0;
    let trendDir: 1 | -1 | 0 = 0;
    for (let i = 1; i < preliminary.length; i++) {
      const delta = preliminary[i].xBar - preliminary[i - 1].xBar;
      const dir: 1 | -1 | 0 = delta > 1e-9 ? 1 : delta < -1e-9 ? -1 : 0;
      if (dir !== 0 && dir === trendDir) {
        if (i - trendStart + 1 >= 6) {
          const msg = `Nelson Rule 3: 6+ consecutive ${dir > 0 ? 'rising' : 'falling'} drift points`;
          runRuleAlertSummary.add(msg);
          for (let j = trendStart; j <= i; j++) pointRunRules[j].add(msg);
        }
      } else {
        trendStart = i - 1;
        trendDir = dir;
      }
    }

    // Nelson Rule 4 (Western Electric Zone A): 2 of 3 consecutive points beyond ±2 sigma on same side
    if (sigmaXBar > 0) {
      const upper2S = grandMean + 2 * sigmaXBar;
      const lower2S = grandMean - 2 * sigmaXBar;
      for (let i = 2; i < preliminary.length; i++) {
        const winIdx = [i - 2, i - 1, i];
        const highIdx = winIdx.filter((idx) => preliminary[idx].xBar > upper2S);
        if (highIdx.length >= 2) {
          const msg = 'Nelson Rule 4: 2 of 3 points beyond +2σ';
          runRuleAlertSummary.add(msg);
          highIdx.forEach((idx) => pointRunRules[idx].add(msg));
        }
        const lowIdx = winIdx.filter((idx) => preliminary[idx].xBar < lower2S);
        if (lowIdx.length >= 2) {
          const msg = 'Nelson Rule 4: 2 of 3 points beyond -2σ';
          runRuleAlertSummary.add(msg);
          lowIdx.forEach((idx) => pointRunRules[idx].add(msg));
        }
      }
    }
  }

  const points: SpcSubgroupPoint[] = preliminary.map((p, idx) => {
    const outX = avgRange > 0 ? p.xBar > uclX || p.xBar < lclX : false;
    const outR = avgRange > 0 ? p.range > uclR || p.range < lclR : false;
    const runRules = Array.from(pointRunRules[idx]);
    const runRuleFlag = runRules.length > 0;
    const reasons: string[] = [];
    if (outX) reasons.push(p.xBar > uclX ? 'Rule 1: X-bar above UCL' : 'Rule 1: X-bar below LCL');
    if (outR) reasons.push(p.range > uclR ? 'Range above UCL' : 'Range below LCL');
    if (params.usl !== null && p.xBar > params.usl) reasons.push('Mean exceeds USL');
    if (params.lsl !== null && p.xBar < params.lsl) reasons.push('Mean below LSL');
    for (const rr of runRules) reasons.push(rr);
    return {
      index: idx + 1,
      label: p.label,
      inspectionId: p.inspectionId,
      recordNo: p.recordNo,
      date: p.date,
      shift: p.shift,
      machine: p.machine,
      batchNo: p.batchNo,
      values: p.values.map(round4),
      xBar: round4(p.xBar),
      range: round4(p.range),
      outOfControlX: outX,
      outOfControlR: outR,
      runRuleFlag,
      runRules,
      alertReason: reasons.length > 0 ? reasons.join('; ') : undefined,
    };
  });

  const shiftMap = new Map<string, SpcSubgroupPoint[]>();
  for (const pt of points) {
    const key = pt.shift || 'Unassigned';
    const arr = shiftMap.get(key) ?? [];
    arr.push(pt);
    shiftMap.set(key, arr);
  }

  const shiftSummary = Array.from(shiftMap.entries()).map(([shift, arr]) => ({
    shift,
    count: arr.length,
    mean: round4(arr.reduce((s, x) => s + x.xBar, 0) / arr.length),
    avgRange: round4(arr.reduce((s, x) => s + x.range, 0) / arr.length),
    oocCount: arr.filter((x) => x.outOfControlX || x.outOfControlR || x.runRuleFlag || Boolean(x.alertReason)).length,
  }));

  return {
    parameterKey: params.parameterKey,
    parameterLabel: params.parameterLabel,
    unit: params.unit,
    subgroupCount: points.length,
    subgroupSize: clampedN,
    totalObservations: validSubgroups.reduce((sum, s) => sum + s.values.length, 0),
    grandMean: round4(grandMean),
    avgRange: round4(avgRange),
    sigmaEst: round4(sigmaEst),
    uclX: round4(uclX),
    lclX: round4(lclX),
    uclR: round4(uclR),
    lclR: round4(lclR),
    usl: params.usl,
    lsl: params.lsl,
    target: effectiveTarget,
    cp,
    cpk,
    outOfControlCount: points.filter((p) => p.outOfControlX || p.outOfControlR || p.runRuleFlag || Boolean(p.alertReason)).length,
    runRuleCount: points.filter((p) => p.runRuleFlag).length,
    runRuleAlerts: Array.from(runRuleAlertSummary),
    points,
    shiftSummary,
  };
}
