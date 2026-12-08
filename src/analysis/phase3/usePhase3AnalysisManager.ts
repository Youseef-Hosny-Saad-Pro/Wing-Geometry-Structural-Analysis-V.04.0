import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SectionAnalysisResult,
  SectionPlaneMode,
} from '../../types/analysis';
import {
  ParametricWingConfig,
  WingGeometryModel,
} from '../../types/engineering';
import {
  EngineeringLoadCase,
  Phase3AnalysisStatus,
  Phase3SectionResult,
  Phase3SpanwiseResult,
} from '../../types/phase3';
import {
  analyzePhase3FromSection,
  computePhase3ConfigHash,
  computePhase3Spanwise,
} from './Phase3Engine';
import type { Phase3WorkerRequest, Phase3WorkerResponse } from './phase3Worker';

export interface Phase3AnalysisManagerState {
  status: Phase3AnalysisStatus;
  sectionResult: Phase3SectionResult;
  spanwiseResult: Phase3SpanwiseResult;
  autoRecalculate: boolean;
  setAutoRecalculate: (val: boolean) => void;
  recalculateNow: () => void;
  cachedStationCount: number;
}

/**
 * Dependency-aware Phase 3 manager:
 * - Directly consumes Phase 1 ParametricWingConfig + Phase 2 SectionAnalysisResult.
 * - Invalidates and recalculates cleanly whenever geometry, thickness, visibility, planeMode, or active load case changes.
 * - Runs asynchronously inside a Web Worker with station caching.
 */
export function usePhase3AnalysisManager(params: {
  config: ParametricWingConfig;
  model: WingGeometryModel;
  phase2Section: SectionAnalysisResult;
  eta: number;
  planeMode: SectionPlaneMode;
  includeAerodynamicSkins: boolean;
  loadCase: EngineeringLoadCase;
  spanwiseStationCount: number;
  spanwiseUserEtas: number[];
}): Phase3AnalysisManagerState {
  const {
    config,
    model,
    phase2Section,
    eta,
    planeMode,
    includeAerodynamicSkins,
    loadCase,
    spanwiseStationCount,
    spanwiseUserEtas,
  } = params;

  const [autoRecalculate, setAutoRecalculate] = useState(true);

  const p3ConfigHash = useMemo(
    () => computePhase3ConfigHash(phase2Section.configHash, loadCase),
    [phase2Section.configHash, loadCase]
  );

  const spanwiseKey = useMemo(
    () => `${p3ConfigHash}|N=${spanwiseStationCount}|U=${spanwiseUserEtas.join(',')}`,
    [p3ConfigHash, spanwiseStationCount, spanwiseUserEtas]
  );

  const semiSpanM = Math.max(0.5, config.geometry.wingspanM / 2);

  const [spanwiseResult, setSpanwiseResult] = useState<Phase3SpanwiseResult>(() =>
    computePhase3Spanwise({
      aircraftId: config.aircraftId,
      geometry: config.geometry,
      spar: config.spar,
      rib: config.rib,
      skinStringer: config.skinStringer,
      ribs: model.ribs,
      componentsMeta: model.components,
      loadCase,
      stationCount: spanwiseStationCount,
      userDefinedEtas: spanwiseUserEtas,
      planeMode,
      includeAerodynamicSkins,
    })
  );

  const [sectionResult, setSectionResult] = useState<Phase3SectionResult>(() =>
    analyzePhase3FromSection(phase2Section, loadCase, semiSpanM, spanwiseResult)
  );

  const [status, setStatus] = useState<Phase3AnalysisStatus>(() =>
    sectionResult.status
  );

  const cacheRef = useRef<Map<string, Phase3SectionResult>>(new Map());
  const lastSpanwiseKeyRef = useRef<string>(spanwiseKey);
  const spanwiseRef = useRef<Phase3SpanwiseResult>(spanwiseResult);
  spanwiseRef.current = spanwiseResult;

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const activeMetaRef = useRef<{
    cacheKey: string;
    spanKey: string;
    includedSpanwise: boolean;
  } | null>(null);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(new URL('./phase3Worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<Phase3WorkerResponse>) => {
        const res = event.data;
        if (res.requestId !== requestIdRef.current) return;

        const meta = activeMetaRef.current;
        if (meta) {
          cacheRef.current.set(meta.cacheKey, res.phase3Result);
          if (res.spanwiseResult) {
            lastSpanwiseKeyRef.current = meta.spanKey;
          }
        }

        setSectionResult(res.phase3Result);
        if (res.spanwiseResult) {
          setSpanwiseResult(res.spanwiseResult);
        }

        if (res.error) {
          setStatus('calculation-failed');
        } else {
          setStatus(res.phase3Result.status);
        }
      };

      worker.onerror = () => {
        setStatus('calculation-failed');
      };

      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
    }
  }, []);

  const runCalculation = useCallback(
    (forceSpanwise = false) => {
      const stationKey = `${p3ConfigHash}|eta=${eta.toFixed(4)}`;
      const needsSpanwise = forceSpanwise || lastSpanwiseKeyRef.current !== spanwiseKey;

      if (lastSpanwiseKeyRef.current.split('|N=')[0] !== p3ConfigHash) {
        cacheRef.current.clear();
      }

      const cached = cacheRef.current.get(stationKey);
      if (cached && !needsSpanwise && !forceSpanwise) {
        setSectionResult(cached);
        setStatus(cached.status);
        return;
      }

      setStatus('calculating');
      const reqId = ++requestIdRef.current;
      activeMetaRef.current = {
        cacheKey: stationKey,
        spanKey: spanwiseKey,
        includedSpanwise: needsSpanwise,
      };

      const worker = workerRef.current;
      if (worker) {
        const payload: Phase3WorkerRequest = {
          requestId: reqId,
          eta,
          aircraftId: config.aircraftId,
          geometry: config.geometry,
          spar: config.spar,
          rib: config.rib,
          skinStringer: config.skinStringer,
          ribs: model.ribs,
          componentsMeta: model.components,
          planeMode,
          includeAerodynamicSkins,
          loadCase,
          computeSpanwise: needsSpanwise,
          spanwiseStationCount,
          spanwiseUserEtas,
          existingSpanwise: needsSpanwise ? undefined : spanwiseRef.current,
        };
        worker.postMessage(payload);
      } else {
        let nextSpan = spanwiseRef.current;
        if (needsSpanwise) {
          nextSpan = computePhase3Spanwise({
            aircraftId: config.aircraftId,
            geometry: config.geometry,
            spar: config.spar,
            rib: config.rib,
            skinStringer: config.skinStringer,
            ribs: model.ribs,
            componentsMeta: model.components,
            loadCase,
            stationCount: spanwiseStationCount,
            userDefinedEtas: spanwiseUserEtas,
            planeMode,
            includeAerodynamicSkins,
          });
          lastSpanwiseKeyRef.current = spanwiseKey;
          setSpanwiseResult(nextSpan);
        }
        const nextSec = analyzePhase3FromSection(phase2Section, loadCase, semiSpanM, nextSpan);
        cacheRef.current.set(stationKey, nextSec);
        setSectionResult(nextSec);
        setStatus(nextSec.status);
      }
    },
    [
      p3ConfigHash,
      spanwiseKey,
      eta,
      config,
      model.ribs,
      model.components,
      planeMode,
      includeAerodynamicSkins,
      loadCase,
      spanwiseStationCount,
      spanwiseUserEtas,
      phase2Section,
      semiSpanM,
    ]
  );

  useEffect(() => {
    const isOutdated = sectionResult.configHash !== p3ConfigHash;
    if (!autoRecalculate && isOutdated) {
      setStatus('outdated');
      return;
    }
    const timer = window.setTimeout(() => {
      runCalculation(false);
    }, 45);
    return () => window.clearTimeout(timer);
  }, [
    p3ConfigHash,
    spanwiseKey,
    eta,
    autoRecalculate,
    runCalculation,
    sectionResult.configHash,
  ]);

  return {
    status,
    sectionResult,
    spanwiseResult,
    autoRecalculate,
    setAutoRecalculate,
    recalculateNow: () => runCalculation(true),
    cachedStationCount: cacheRef.current.size,
  };
}
