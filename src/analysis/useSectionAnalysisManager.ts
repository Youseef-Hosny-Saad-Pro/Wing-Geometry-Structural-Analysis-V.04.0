import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnalysisStatus,
  SectionAnalysisResult,
  SectionPlaneMode,
  SpanwiseAnalysisResult,
} from '../types/analysis';
import {
  ParametricWingConfig,
  WingGeometryModel,
} from '../types/engineering';
import type { AnalysisWorkerRequest, AnalysisWorkerResponse } from './analysisWorker';
import {
  analyzeWingSectionAtEta,
  computeAnalysisConfigHash,
} from './SectionAnalysisEngine';
import { computeSpanwiseAnalysis } from './SpanwiseAnalysis';

export interface SectionAnalysisManagerState {
  status: AnalysisStatus;
  sectionResult: SectionAnalysisResult;
  spanwiseResult: SpanwiseAnalysisResult;
  autoRecalculate: boolean;
  setAutoRecalculate: (val: boolean) => void;
  recalculateNow: () => void;
  cachedStationCount: number;
}

/**
 * Dependency-aware Phase 2 analysis manager.
 * - Caches computed station results keyed by (configHash, eta).
 * - Uses a dedicated Web Worker to avoid blocking the 3D WebGL UI thread.
 * - Tracks explicit AnalysisStatus: not-calculated | calculating | updated | outdated | calculation-failed.
 */
export function useSectionAnalysisManager(params: {
  config: ParametricWingConfig;
  model: WingGeometryModel;
  eta: number;
  planeMode: SectionPlaneMode;
  includeAerodynamicSkins: boolean;
  customColors: Record<string, string>;
  spanwiseStationCount: number;
  spanwiseUserEtas: number[];
}): SectionAnalysisManagerState {
  const {
    config,
    model,
    eta,
    planeMode,
    includeAerodynamicSkins,
    customColors,
    spanwiseStationCount,
    spanwiseUserEtas,
  } = params;

  const [autoRecalculate, setAutoRecalculate] = useState(true);

  const visibilityKey = useMemo(
    () =>
      model.orderedComponentIds
        .map((id) => `${id}:${model.components[id]?.visible ? 1 : 0}`)
        .join('|'),
    [model]
  );

  const configHash = useMemo(
    () =>
      computeAnalysisConfigHash({
        aircraftId: config.aircraftId,
        geometry: config.geometry,
        spar: config.spar,
        rib: config.rib,
        skinStringer: config.skinStringer,
        planeMode,
        includeAerodynamicSkins,
        visibilityKey,
      }),
    [config, planeMode, includeAerodynamicSkins, visibilityKey]
  );

  const spanwiseKey = useMemo(
    () => `${configHash}|N=${spanwiseStationCount}|U=${spanwiseUserEtas.join(',')}`,
    [configHash, spanwiseStationCount, spanwiseUserEtas]
  );

  // Initial synchronous baseline so first render has immediate verified data
  const [sectionResult, setSectionResult] = useState<SectionAnalysisResult>(() =>
    analyzeWingSectionAtEta(
      eta,
      config.aircraftId,
      config.geometry,
      config.spar,
      config.rib,
      config.skinStringer,
      model.ribs,
      model.components,
      { planeMode, includeAerodynamicSkins, customColors }
    )
  );

  const [spanwiseResult, setSpanwiseResult] = useState<SpanwiseAnalysisResult>(() =>
    computeSpanwiseAnalysis({
      aircraftId: config.aircraftId,
      geometry: config.geometry,
      spar: config.spar,
      rib: config.rib,
      skinStringer: config.skinStringer,
      ribs: model.ribs,
      componentsMeta: model.components,
      stationCount: spanwiseStationCount,
      userDefinedEtas: spanwiseUserEtas,
      planeMode,
      includeAerodynamicSkins,
    })
  );

  const [status, setStatus] = useState<AnalysisStatus>(() =>
    sectionResult.valid ? 'updated' : 'calculation-failed'
  );

  const cacheRef = useRef<Map<string, SectionAnalysisResult>>(new Map());
  const lastSpanwiseKeyRef = useRef<string>(spanwiseKey);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const activeMetaRef = useRef<{
    cacheKey: string;
    spanKey: string;
    includedSpanwise: boolean;
  } | null>(null);

  // Initialize Web Worker once
  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<AnalysisWorkerResponse>) => {
        const res = event.data;
        if (res.requestId !== requestIdRef.current) return;

        const meta = activeMetaRef.current;
        if (meta) {
          cacheRef.current.set(meta.cacheKey, res.sectionResult);
          if (res.spanwiseResult) {
            lastSpanwiseKeyRef.current = meta.spanKey;
          }
        }

        setSectionResult(res.sectionResult);
        if (res.spanwiseResult) {
          setSpanwiseResult(res.spanwiseResult);
        }

        if (res.error || !res.sectionResult.valid) {
          setStatus('calculation-failed');
        } else {
          setStatus('updated');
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
      const stationKey = `${configHash}|eta=${eta.toFixed(4)}|colors=${JSON.stringify(customColors)}`;
      const needsSpanwise = forceSpanwise || lastSpanwiseKeyRef.current !== spanwiseKey;

      // Clear station cache when geometry configHash changes
      if (lastSpanwiseKeyRef.current.split('|N=')[0] !== configHash) {
        cacheRef.current.clear();
      }

      const cachedSection = cacheRef.current.get(stationKey);
      if (cachedSection && !needsSpanwise && !forceSpanwise) {
        setSectionResult(cachedSection);
        setStatus(cachedSection.valid ? 'updated' : 'calculation-failed');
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
        const payload: AnalysisWorkerRequest = {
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
          customColors,
          computeSpanwise: needsSpanwise,
          spanwiseStationCount,
          spanwiseUserEtas,
        };
        worker.postMessage(payload);
      } else {
        // Fallback synchronous execution when Worker is unavailable
        const nextSection = analyzeWingSectionAtEta(
          eta,
          config.aircraftId,
          config.geometry,
          config.spar,
          config.rib,
          config.skinStringer,
          model.ribs,
          model.components,
          { planeMode, includeAerodynamicSkins, customColors }
        );
        cacheRef.current.set(stationKey, nextSection);
        setSectionResult(nextSection);

        if (needsSpanwise) {
          const nextSpan = computeSpanwiseAnalysis({
            aircraftId: config.aircraftId,
            geometry: config.geometry,
            spar: config.spar,
            rib: config.rib,
            skinStringer: config.skinStringer,
            ribs: model.ribs,
            componentsMeta: model.components,
            stationCount: spanwiseStationCount,
            userDefinedEtas: spanwiseUserEtas,
            planeMode,
            includeAerodynamicSkins,
          });
          lastSpanwiseKeyRef.current = spanwiseKey;
          setSpanwiseResult(nextSpan);
        }
        setStatus(nextSection.valid ? 'updated' : 'calculation-failed');
      }
    },
    [
      configHash,
      spanwiseKey,
      eta,
      config,
      model.ribs,
      model.components,
      planeMode,
      includeAerodynamicSkins,
      customColors,
      spanwiseStationCount,
      spanwiseUserEtas,
    ]
  );

  // Dependency-aware invalidation + auto-recalculation
  useEffect(() => {
    const isOutdated = sectionResult.configHash !== configHash;
    if (!autoRecalculate && isOutdated) {
      setStatus('outdated');
      return;
    }
    const timer = window.setTimeout(() => {
      runCalculation(false);
    }, 35);
    return () => window.clearTimeout(timer);
  }, [
    configHash,
    spanwiseKey,
    eta,
    customColors,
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
