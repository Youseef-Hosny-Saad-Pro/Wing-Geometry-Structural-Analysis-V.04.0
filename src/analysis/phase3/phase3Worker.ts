import {
  SectionAnalysisResult,
  SectionPlaneMode,
} from '../../types/analysis';
import {
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryParams,
} from '../../types/engineering';
import {
  EngineeringLoadCase,
  Phase3SectionResult,
  Phase3SpanwiseResult,
} from '../../types/phase3';
import { analyzeWingSectionAtEta } from '../SectionAnalysisEngine';
import { analyzePhase3FromSection, computePhase3Spanwise } from './Phase3Engine';

export interface Phase3WorkerRequest {
  requestId: number;
  eta: number;
  aircraftId: string;
  geometry: WingGeometryParams;
  spar: SparDesignParams;
  rib: RibDesignParams;
  skinStringer: SkinStringerParams;
  ribs: RibStationDescriptor[];
  componentsMeta: Record<string, StructuralComponentMetadata>;
  planeMode: SectionPlaneMode;
  includeAerodynamicSkins: boolean;
  loadCase: EngineeringLoadCase;
  computeSpanwise: boolean;
  spanwiseStationCount: number;
  spanwiseUserEtas: number[];
  existingSpanwise?: Phase3SpanwiseResult;
}

export interface Phase3WorkerResponse {
  requestId: number;
  phase3Result: Phase3SectionResult;
  spanwiseResult?: Phase3SpanwiseResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<Phase3WorkerRequest>) => {
  const req = event.data;
  try {
    let spanwiseResult = req.existingSpanwise;
    if (req.computeSpanwise) {
      spanwiseResult = computePhase3Spanwise({
        aircraftId: req.aircraftId,
        geometry: req.geometry,
        spar: req.spar,
        rib: req.rib,
        skinStringer: req.skinStringer,
        ribs: req.ribs,
        componentsMeta: req.componentsMeta,
        loadCase: req.loadCase,
        stationCount: req.spanwiseStationCount,
        userDefinedEtas: req.spanwiseUserEtas,
        planeMode: req.planeMode,
        includeAerodynamicSkins: req.includeAerodynamicSkins,
      });
    }

    const p2Sec: SectionAnalysisResult = analyzeWingSectionAtEta(
      req.eta,
      req.aircraftId,
      req.geometry,
      req.spar,
      req.rib,
      req.skinStringer,
      req.ribs,
      req.componentsMeta,
      {
        planeMode: req.planeMode,
        includeAerodynamicSkins: req.includeAerodynamicSkins,
      }
    );

    const semiSpanM = Math.max(0.5, req.geometry.wingspanM / 2);
    const phase3Result = analyzePhase3FromSection(
      p2Sec,
      req.loadCase,
      semiSpanM,
      spanwiseResult
    );

    const response: Phase3WorkerResponse = {
      requestId: req.requestId,
      phase3Result,
      spanwiseResult: req.computeSpanwise ? spanwiseResult : undefined,
    };
    self.postMessage(response);
  } catch (err) {
    const fallbackSection = analyzeWingSectionAtEta(
      req.eta,
      req.aircraftId,
      req.geometry,
      req.spar,
      req.rib,
      req.skinStringer,
      req.ribs,
      req.componentsMeta
    );
    const failed = analyzePhase3FromSection(
      fallbackSection,
      req.loadCase,
      Math.max(0.5, req.geometry.wingspanM / 2)
    );
    failed.status = 'calculation-failed';
    failed.valid = false;
    const response: Phase3WorkerResponse = {
      requestId: req.requestId,
      phase3Result: failed,
      error: err instanceof Error ? err.message : 'Phase 3 Web Worker failure',
    };
    self.postMessage(response);
  }
};
