import {
  SectionAnalysisResult,
  SectionPlaneMode,
  SpanwiseAnalysisResult,
} from '../types/analysis';
import {
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryParams,
} from '../types/engineering';
import { analyzeWingSectionAtEta } from './SectionAnalysisEngine';
import { computeSpanwiseAnalysis } from './SpanwiseAnalysis';

export interface AnalysisWorkerRequest {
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
  customColors: Record<string, string>;
  computeSpanwise: boolean;
  spanwiseStationCount: number;
  spanwiseUserEtas: number[];
}

export interface AnalysisWorkerResponse {
  requestId: number;
  sectionResult: SectionAnalysisResult;
  spanwiseResult?: SpanwiseAnalysisResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<AnalysisWorkerRequest>) => {
  const req = event.data;
  try {
    const sectionResult = analyzeWingSectionAtEta(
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
        customColors: req.customColors,
      }
    );

    const spanwiseResult = req.computeSpanwise
      ? computeSpanwiseAnalysis({
          aircraftId: req.aircraftId,
          geometry: req.geometry,
          spar: req.spar,
          rib: req.rib,
          skinStringer: req.skinStringer,
          ribs: req.ribs,
          componentsMeta: req.componentsMeta,
          stationCount: req.spanwiseStationCount,
          userDefinedEtas: req.spanwiseUserEtas,
          planeMode: req.planeMode,
          includeAerodynamicSkins: req.includeAerodynamicSkins,
        })
      : undefined;

    const res: AnalysisWorkerResponse = {
      requestId: req.requestId,
      sectionResult,
      spanwiseResult,
    };
    self.postMessage(res);
  } catch (err) {
    const res: AnalysisWorkerResponse = {
      requestId: req.requestId,
      sectionResult: analyzeWingSectionAtEta(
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
      ),
      error: err instanceof Error ? err.message : 'Section analysis worker error',
    };
    self.postMessage(res);
  }
};
