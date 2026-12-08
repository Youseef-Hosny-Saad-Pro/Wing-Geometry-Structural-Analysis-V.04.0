import {
  SectionPlaneMode,
  SpanwiseAnalysisResult,
  SpanwiseStationSample,
} from '../types/analysis';
import {
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryParams,
} from '../types/engineering';
import { analyzeWingSectionAtEta, computeAnalysisConfigHash } from './SectionAnalysisEngine';

export const PRESET_SPAN_STATIONS: Array<{ label: string; eta: number }> = [
  { label: 'Root', eta: 0.05 },
  { label: 'Inboard', eta: 0.25 },
  { label: 'Mid-Span', eta: 0.5 },
  { label: 'Outboard', eta: 0.75 },
  { label: 'Tip', eta: 0.96 },
];

export interface SpanwiseSweepInput {
  aircraftId: string;
  geometry: WingGeometryParams;
  spar: SparDesignParams;
  rib: RibDesignParams;
  skinStringer: SkinStringerParams;
  ribs: RibStationDescriptor[];
  componentsMeta: Record<string, StructuralComponentMetadata>;
  stationCount: number;
  userDefinedEtas: number[];
  planeMode: SectionPlaneMode;
  includeAerodynamicSkins: boolean;
}

/**
 * Computes independent geometric cross-section properties across spanwise stations
 * (Root, Inboard, Mid-Span, Outboard, Tip + N uniform + user-defined stations).
 */
export function computeSpanwiseAnalysis(input: SpanwiseSweepInput): SpanwiseAnalysisResult {
  const n = Math.max(5, Math.min(45, Math.round(input.stationCount)));
  const etaStart = 0.03;
  const etaEnd = 0.98;

  const etaSet = new Map<string, { eta: number; label: string }>();
  for (let i = 0; i < n; i++) {
    const eta = etaStart + ((etaEnd - etaStart) * i) / (n - 1);
    const key = eta.toFixed(4);
    etaSet.set(key, { eta, label: `η=${(eta * 100).toFixed(0)}%` });
  }

  for (const preset of PRESET_SPAN_STATIONS) {
    const key = preset.eta.toFixed(4);
    etaSet.set(key, { eta: preset.eta, label: preset.label });
  }

  for (const customEta of input.userDefinedEtas) {
    if (!Number.isFinite(customEta)) continue;
    const clamped = Math.max(0.01, Math.min(0.99, customEta));
    const key = clamped.toFixed(4);
    if (!etaSet.has(key)) {
      etaSet.set(key, { eta: clamped, label: `User ${(clamped * 100).toFixed(0)}%` });
    }
  }

  const orderedEtas = Array.from(etaSet.values()).sort((a, b) => a.eta - b.eta);

  const sampleAt = (eta: number, label: string): SpanwiseStationSample => {
    const res = analyzeWingSectionAtEta(
      eta,
      input.aircraftId,
      input.geometry,
      input.spar,
      input.rib,
      input.skinStringer,
      input.ribs,
      input.componentsMeta,
      {
        planeMode: input.planeMode,
        includeAerodynamicSkins: input.includeAerodynamicSkins,
      }
    );

    const err = res.validationIssues.find((i) => i.severity === 'error');
    return {
      eta,
      yM: res.geometrySummary.yM,
      label,
      localChordM: res.geometrySummary.localChordM,
      areaM2: res.geometrySummary.totalAreaM2,
      centroidXM: res.centroid.xM,
      centroidYM: res.centroid.yM,
      ixxM4: res.secondMoments.ixxM4,
      iyyM4: res.secondMoments.iyyM4,
      ixyM4: res.secondMoments.ixyM4,
      i1M4: res.principal.i1M4,
      i2M4: res.principal.i2M4,
      principalAngleDeg: res.principal.principalAngleDeg,
      sxxPosM3: res.sectionModulus.sxxPosM3,
      sxxNegM3: res.sectionModulus.sxxNegM3,
      syyPosM3: res.sectionModulus.syyPosM3,
      syyNegM3: res.sectionModulus.syyNegM3,
      enclosedCellCount: res.geometrySummary.enclosedCellCount,
      componentCount: res.geometrySummary.componentCount,
      valid: res.valid,
      errorMessage: err?.message,
    };
  };

  const stations = orderedEtas.map((item) => sampleAt(item.eta, item.label));
  const keyStations = PRESET_SPAN_STATIONS.map((p) => sampleAt(p.eta, p.label));

  const visibilityKey = Object.values(input.componentsMeta)
    .map((c) => `${c.id}:${c.visible ? 1 : 0}`)
    .join('|');

  const configHash = computeAnalysisConfigHash({
    aircraftId: input.aircraftId,
    geometry: input.geometry,
    spar: input.spar,
    rib: input.rib,
    skinStringer: input.skinStringer,
    planeMode: input.planeMode,
    includeAerodynamicSkins: input.includeAerodynamicSkins,
    visibilityKey,
  });

  return {
    configHash,
    planeMode: input.planeMode,
    stationCount: stations.length,
    stations,
    keyStations,
    generatedAt: new Date().toISOString(),
  };
}
