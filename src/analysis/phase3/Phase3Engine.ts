import {
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryParams,
} from '../../types/engineering';
import {
  SectionAnalysisResult,
  SectionPlaneMode,
} from '../../types/analysis';
import {
  EngineeringLoadCase,
  Phase3SectionResult,
  Phase3SpanwiseResult,
  Phase3SpanwiseSample,
} from '../../types/phase3';
import {
  analyzeWingSectionAtEta,
  computeAnalysisConfigHash,
} from '../SectionAnalysisEngine';
import { PRESET_SPAN_STATIONS } from '../SpanwiseAnalysis';
import { buildSolverGraphFromSection } from './SectionGraphBuilder';
import { solvePhase3Section } from './ShearTorsionSolver';

export function computePhase3ConfigHash(
  phase2ConfigHash: string,
  loadCase: EngineeringLoadCase
): string {
  return JSON.stringify({
    p2: phase2ConfigHash,
    lc: {
      id: loadCase.id,
      ref: loadCase.referenceSystem,
      vy: loadCase.verticalShearKN,
      vz: loadCase.horizontalShearKN,
      mx: loadCase.bendingMomentMxKNm,
      my: loadCase.bendingMomentMyKNm,
      t: loadCase.appliedTorqueKNm,
      orig: loadCase.torqueOriginMode,
      ox: loadCase.torqueOriginXM ?? 0,
      oy: loadCase.torqueOriginYM ?? 0,
      mm: loadCase.materialMode,
      ug: loadCase.uniformShearModulusGPa,
      len: loadCase.effectiveLengthM ?? null,
      dist: loadCase.torqueDistribution,
    },
  });
}

function spanLoadScale(eta: number, distribution: EngineeringLoadCase['torqueDistribution']): number {
  if (distribution === 'linear-tip-to-root') {
    return Math.max(0.05, 1.0 - 0.85 * eta);
  }
  return 1.0;
}

/**
 * Solves Phase 3 directly from a completed Phase 2 SectionAnalysisResult.
 * If spanwiseData is provided, injects the exact spanwise-integrated twist angle theta(eta).
 */
export function analyzePhase3FromSection(
  section: SectionAnalysisResult,
  loadCase: EngineeringLoadCase,
  semiSpanM: number,
  spanwise?: Phase3SpanwiseResult
): Phase3SectionResult {
  const p3Hash = computePhase3ConfigHash(section.configHash, loadCase);
  const graph = buildSolverGraphFromSection(section, loadCase);
  const effectiveLen = loadCase.effectiveLengthM ?? semiSpanM;
  const scale = spanLoadScale(section.geometrySummary.eta, loadCase.torqueDistribution);

  const res = solvePhase3Section({
    graph,
    loadCase,
    coordSys: section.coordinateSystem,
    eta: section.geometrySummary.eta,
    yM: section.geometrySummary.yM,
    localChordM: section.geometrySummary.localChordM,
    effectivePlaneChordM: section.geometrySummary.effectivePlaneChordM,
    principal: section.principal,
    configHash: p3Hash,
    effectiveLengthM: effectiveLen,
    loadScaleFactor: scale,
  });

  if (res.valid && spanwise && spanwise.stations.length >= 2) {
    // Interpolate spanwise accumulated twist theta(eta) from integrated cantilever curve
    const st = spanwise.stations;
    let interpRad = res.accumulatedTwistAtStationRad;
    const targetEta = section.geometrySummary.eta;
    for (let i = 0; i < st.length - 1; i++) {
      if (targetEta >= st[i].eta - 1e-9 && targetEta <= st[i + 1].eta + 1e-9) {
        const span = Math.max(1e-9, st[i + 1].eta - st[i].eta);
        const f = (targetEta - st[i].eta) / span;
        if (st[i].valid && st[i + 1].valid) {
          interpRad = st[i].accumulatedTwistRad * (1 - f) + st[i + 1].accumulatedTwistRad * f;
        }
        break;
      }
    }
    res.accumulatedTwistAtStationRad = interpRad;
    res.accumulatedTwistAtStationDeg = (interpRad * 180) / Math.PI;
  }

  return res;
}

/**
 * Computes spanwise Phase 3 shear flow, shear center, torsional constant J, twist rate theta'(y),
 * and integrates total angle of twist theta(y) = integral_0^y theta'(xi) dxi from root (eta=0) to tip (eta=1).
 */
export function computePhase3Spanwise(params: {
  aircraftId: string;
  geometry: WingGeometryParams;
  spar: SparDesignParams;
  rib: RibDesignParams;
  skinStringer: SkinStringerParams;
  ribs: RibStationDescriptor[];
  componentsMeta: Record<string, StructuralComponentMetadata>;
  loadCase: EngineeringLoadCase;
  stationCount: number;
  userDefinedEtas?: number[];
  planeMode?: SectionPlaneMode;
  includeAerodynamicSkins?: boolean;
}): Phase3SpanwiseResult {
  const {
    aircraftId,
    geometry,
    spar,
    rib,
    skinStringer,
    ribs,
    componentsMeta,
    loadCase,
    stationCount,
    userDefinedEtas = [],
    planeMode = 'streamwise',
    includeAerodynamicSkins = true,
  } = params;

  const semiSpanM = Math.max(0.5, geometry.wingspanM / 2);
  const effSpanM = loadCase.effectiveLengthM ?? semiSpanM;

  const visibilityKey = Object.values(componentsMeta)
    .map((c) => `${c.id}:${c.visible ? 1 : 0}`)
    .join('|');
  const p2Hash = computeAnalysisConfigHash({
    aircraftId,
    geometry,
    spar,
    rib,
    skinStringer,
    planeMode,
    includeAerodynamicSkins,
    visibilityKey,
  });
  const p3Hash = computePhase3ConfigHash(p2Hash, loadCase);

  const etaSet = new Set<number>();
  const n = Math.max(5, Math.min(41, Math.round(stationCount)));
  // Include root eta=0.02 through tip eta=0.98 cleanly
  for (let i = 0; i < n; i++) {
    const e = 0.02 + (0.96 * i) / (n - 1);
    etaSet.add(Number(e.toFixed(4)));
  }
  for (const p of PRESET_SPAN_STATIONS) etaSet.add(p.eta);
  for (const ue of userDefinedEtas) {
    if (Number.isFinite(ue) && ue >= 0.01 && ue <= 0.99) {
      etaSet.add(Number(ue.toFixed(4)));
    }
  }

  const sortedEtas = Array.from(etaSet).sort((a, b) => a - b);
  const rawSamples: Phase3SpanwiseSample[] = [];

  for (const eta of sortedEtas) {
    const p2Sec = analyzeWingSectionAtEta(
      eta,
      aircraftId,
      geometry,
      spar,
      rib,
      skinStringer,
      ribs,
      componentsMeta,
      { planeMode, includeAerodynamicSkins }
    );
    const graph = buildSolverGraphFromSection(p2Sec, loadCase);
    const scale = spanLoadScale(eta, loadCase.torqueDistribution);

    const p3Sec = solvePhase3Section({
      graph,
      loadCase,
      coordSys: p2Sec.coordinateSystem,
      eta,
      yM: eta * effSpanM,
      localChordM: p2Sec.geometrySummary.localChordM,
      effectivePlaneChordM: p2Sec.geometrySummary.effectivePlaneChordM,
      principal: p2Sec.principal,
      configHash: p3Hash,
      effectiveLengthM: effSpanM,
      loadScaleFactor: scale,
    });

    const presetMatch = PRESET_SPAN_STATIONS.find((p) => Math.abs(p.eta - eta) < 0.004);
    const label = presetMatch ? presetMatch.label : `η=${Math.round(eta * 100)}%`;

    rawSamples.push({
      eta,
      yM: eta * effSpanM,
      label,
      valid: p3Sec.valid,
      errorMessage: p3Sec.valid
        ? undefined
        : p3Sec.validationIssues.find((i) => i.severity === 'error')?.message,
      maxAbsShearFlowNm: p3Sec.stressSummary.maxAbsShearFlowNm,
      minSignedShearFlowNm: p3Sec.stressSummary.minSignedShearFlowNm,
      maxShearStressMPa: p3Sec.stressSummary.maxAbsStressMPa,
      shearCenterXM: p3Sec.shearCenter.xScM,
      shearCenterYM: p3Sec.shearCenter.yScM,
      scOffsetFromCentroidXM: p3Sec.shearCenter.offsetFromCentroidXM,
      torsionalConstantJM4: p3Sec.torsion.torsionalConstantJM4,
      effectiveGJNm2: p3Sec.torsion.effectiveGJNm2,
      twistRateRadPerM: p3Sec.torsion.twistRateRadPerM,
      twistRateDegPerM: p3Sec.torsion.twistRateDegPerM,
      accumulatedTwistRad: 0,
      accumulatedTwistDeg: 0,
      localTorqueNm: p3Sec.resolvedLoads.torqueAboutShearCenterNm,
      localVyN: p3Sec.resolvedLoads.vyN,
      localVzN: p3Sec.resolvedLoads.vzN,
    });
  }

  // Cantilever Root-Fixed Spanwise Twist Integration: theta(y) = integral_0^y theta'(xi) dxi
  let accumRad = 0;
  for (let i = 0; i < rawSamples.length; i++) {
    const cur = rawSamples[i];
    if (i === 0) {
      // Root gap [0, y_0] integrated using root twist rate
      accumRad = cur.valid ? cur.twistRateRadPerM * cur.yM : 0;
    } else {
      const prev = rawSamples[i - 1];
      const dy = cur.yM - prev.yM;
      if (cur.valid && prev.valid) {
        accumRad += 0.5 * (prev.twistRateRadPerM + cur.twistRateRadPerM) * dy;
      }
    }
    cur.accumulatedTwistRad = accumRad;
    cur.accumulatedTwistDeg = (accumRad * 180) / Math.PI;
  }

  // Extrapolate final small tip segment [eta_last, 1.0] for total wing tip twist
  const last = rawSamples[rawSamples.length - 1];
  const tipTwistRad =
    last && last.valid
      ? last.accumulatedTwistRad + last.twistRateRadPerM * (effSpanM - last.yM)
      : 0;
  const tipTwistDeg = (tipTwistRad * 180) / Math.PI;

  const keyStations = PRESET_SPAN_STATIONS.map((p) => {
    return (
      rawSamples.find((s) => Math.abs(s.eta - p.eta) < 0.005) ??
      rawSamples[0]
    );
  });

  return {
    configHash: p3Hash,
    loadCaseId: loadCase.id,
    loadCaseName: loadCase.name,
    planeMode,
    stationCount: rawSamples.length,
    wingSemiSpanM: effSpanM,
    tipTwistDeg,
    tipTwistRad,
    stations: rawSamples,
    keyStations,
    generatedAt: new Date().toISOString(),
  };
}
