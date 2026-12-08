import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSectionAnalysisManager } from './analysis/useSectionAnalysisManager';
import {
  createBlankUserLoadCase,
  createDefaultLoadCases,
  duplicateLoadCase,
  validateLoadCaseInputs,
} from './analysis/phase3/LoadCaseManager';
import {
  analyzePhase3FromSection,
  computePhase3Spanwise,
} from './analysis/phase3/Phase3Engine';
import { usePhase3AnalysisManager } from './analysis/phase3/usePhase3AnalysisManager';
import { BottomWorkspacePanel } from './components/BottomWorkspacePanel';
import { ExportModal } from './components/ExportModal';
import { LeftSidebar } from './components/LeftSidebar';
import { ReferenceDataView } from './components/ReferenceDataView';
import { RightSidebar } from './components/RightSidebar';
import { TopNavBar, WorkspaceTab } from './components/TopNavBar';
import { WingViewport3D, WingViewportHandle } from './components/WingViewport3D';
import { DEFAULT_AIRCRAFT_ID, getAircraftById } from './data/aircraftDatabase';
import { Phase3Workspace } from './ui/phase3/Phase3Workspace';
import { SectionAnalysisWorkspace } from './ui/SectionAnalysisWorkspace';
import { CrossSectionViewerSettings, SectionPlaneMode } from './types/analysis';
import {
  EngineeringLoadCase,
  Phase3Twist3DOverlayState,
  Phase3ViewerSettings,
} from './types/phase3';
import { SectionMetricScale } from './utils/sectionUnits';
import { exportCrossSectionSvgToPng } from './visualization/CrossSectionRenderer';
import { exportPhase3SvgToPng } from './visualization/ShearFlowRenderer';
import {
  buildDefaultExplodeOffsets,
  buildDefaultGeometry,
  buildDefaultRibParams,
  buildDefaultSkinStringerParams,
  buildDefaultSparParams,
} from './engineering/defaultState';
import { generateCrossSectionGeometry } from './geometry/crossSectionGenerator';
import { validateWingGeometry } from './geometry/geometryValidation';
import { buildWingGeometryModel } from './geometry/wingGeometryEngine';
import {
  ComponentOverride,
  IndividualExplodeOffsets,
  ParametricWingConfig,
  RenderingMode,
  RibDesignParams,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  UnitSystem,
  WingGeometryParams,
} from './types/engineering';
import {
  downloadArrayBufferGLB,
  exportConfigurationJSON,
  exportSelectedComponentJSON,
} from './utils/exportUtils';

function createInitialConfig(aircraftId: string): ParametricWingConfig {
  const ac = getAircraftById(aircraftId);
  return {
    aircraftId: ac.id,
    geometry: buildDefaultGeometry(ac),
    spar: buildDefaultSparParams(ac),
    rib: buildDefaultRibParams(ac),
    skinStringer: buildDefaultSkinStringerParams(ac),
    overrides: {},
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('modeler');
  const [bottomSubTab, setBottomSubTab] = useState<
    'cross-section' | 'validation' | 'schedule'
  >('cross-section');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('SI');

  // Parametric CAD Config with Undo / Redo history
  const [config, setConfig] = useState<ParametricWingConfig>(() =>
    createInitialConfig(DEFAULT_AIRCRAFT_ID)
  );
  const [undoStack, setUndoStack] = useState<ParametricWingConfig[]>([]);
  const [redoStack, setRedoStack] = useState<ParametricWingConfig[]>([]);

  // Viewport & CAD interaction state
  const [renderingMode, setRenderingMode] = useState<RenderingMode>('complete');
  const [explodedAmount, setExplodedAmount] = useState(0);
  const [explodeOffsets, setExplodeOffsets] = useState<IndividualExplodeOffsets>(() =>
    buildDefaultExplodeOffsets()
  );
  const [showDimensions, setShowDimensions] = useState(true);
  const [selectedStationEta, setSelectedStationEta] = useState(0.5);
  const [selectedComponentIds, setSelectedComponentIds] = useState<string[]>([]);
  const [isolatedComponentId, setIsolatedComponentId] = useState<string | null>(null);
  const preIsolateOverridesRef = useRef<Record<string, ComponentOverride> | null>(null);
  const [cameraMode, setCameraMode] = useState<'perspective' | 'orthographic'>('perspective');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Phase 2 Cross-Section & Spanwise Analysis State
  const [sectionPlaneMode, setSectionPlaneMode] = useState<SectionPlaneMode>('streamwise');
  const [metricScale, setMetricScale] = useState<SectionMetricScale>('engineering');
  const [spanwiseStationCount, setSpanwiseStationCount] = useState(17);
  const [spanwiseUserEtas, setSpanwiseUserEtas] = useState<number[]>([]);
  const [viewerSettings, setViewerSettings] = useState<CrossSectionViewerSettings>({
    showAirfoilContour: true,
    showSkins: true,
    showSparsAndCaps: true,
    showStringers: true,
    showReinforcements: true,
    showCentroids: true,
    showGeometricAxes: true,
    showCentroidalAxes: true,
    showPrincipalAxes: true,
    showTopologyCells: true,
    showAnnotations: true,
    includeAerodynamicSkins: true,
    customColors: {},
  });

  const viewportRef = useRef<WingViewportHandle>(null);
  const phase3ViewportRef = useRef<WingViewportHandle>(null);
  const sectionSvgRef = useRef<SVGSVGElement | null>(null);
  const shearSvgRef = useRef<SVGSVGElement | null>(null);

  // Phase 3 Load Cases, Viewer Settings, & 3D Twist Deformation State
  const [loadCases, setLoadCases] = useState<EngineeringLoadCase[]>(() =>
    createDefaultLoadCases()
  );
  const [activeLoadCaseId, setActiveLoadCaseId] = useState<string>('lc-combined-test');
  const [compareLoadCaseId, setCompareLoadCaseId] = useState<string | null>(null);
  const [phase3ViewerSettings, setPhase3ViewerSettings] = useState<Phase3ViewerSettings>({
    mode: 'combined',
    colorMap: 'viridis',
    arrowDensity: 2,
    arrowScale: 1,
    showFlowArrows: true,
    showShearCenter: true,
    showCentroid: true,
    showCellLoops: true,
    showStressPeakMarker: true,
    showValueLabels: false,
    showComponentOutlines: true,
    twistAmplification: 15,
    customColors: {},
  });
  const [twistOverlayState, setTwistOverlayState] = useState<
    Omit<Phase3Twist3DOverlayState, 'stationTwistDeg'>
  >({
    enabled: true,
    amplificationScale: 15,
    animationPhase: 1,
    showUndeformedReference: true,
  });

  const showTempBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => setStatusBanner(null), 2800);
  }, []);

  const commitConfig = useCallback(
    (updater: (prev: ParametricWingConfig) => ParametricWingConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
        setUndoStack((u) => [...u.slice(-39), prev]);
        setRedoStack([]);
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setConfig((current) => {
        setRedoStack((r) => [...r, current]);
        return previous;
      });
      showTempBanner('Undid last geometry change');
      return u.slice(0, -1);
    });
  }, [showTempBanner]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setConfig((current) => {
        setUndoStack((u) => [...u, current]);
        return next;
      });
      showTempBanner('Redid geometry change');
      return r.slice(0, -1);
    });
  }, [showTempBanner]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const aircraft = useMemo(() => getAircraftById(config.aircraftId), [config.aircraftId]);

  const model = useMemo(
    () =>
      buildWingGeometryModel(
        aircraft,
        config.geometry,
        config.spar,
        config.rib,
        config.skinStringer,
        config.overrides
      ),
    [aircraft, config]
  );

  const crossSection = useMemo(
    () =>
      generateCrossSectionGeometry(
        selectedStationEta,
        config.geometry,
        config.spar,
        config.skinStringer,
        model.ribs
      ),
    [selectedStationEta, config.geometry, config.spar, config.skinStringer, model.ribs]
  );

  const validationIssues = useMemo(
    () =>
      validateWingGeometry(
        config.geometry,
        config.spar,
        config.rib,
        config.skinStringer,
        model.ribs
      ),
    [config.geometry, config.spar, config.rib, config.skinStringer, model.ribs]
  );

  // Phase 2 live cross-section & spanwise analysis manager (Web Worker + station cache)
  const analysisManager = useSectionAnalysisManager({
    config,
    model,
    eta: selectedStationEta,
    planeMode: sectionPlaneMode,
    includeAerodynamicSkins: viewerSettings.includeAerodynamicSkins,
    customColors: viewerSettings.customColors,
    spanwiseStationCount,
    spanwiseUserEtas,
  });

  const activeLoadCase = useMemo(
    () => loadCases.find((lc) => lc.id === activeLoadCaseId) ?? loadCases[0],
    [loadCases, activeLoadCaseId]
  );

  const loadIssues = useMemo(
    () => validateLoadCaseInputs(activeLoadCase),
    [activeLoadCase]
  );

  // Phase 3 live shear flow & torsion manager (directly consumes Phase 1 & Phase 2 outputs)
  const phase3Manager = usePhase3AnalysisManager({
    config,
    model,
    phase2Section: analysisManager.sectionResult,
    eta: selectedStationEta,
    planeMode: sectionPlaneMode,
    includeAerodynamicSkins: viewerSettings.includeAerodynamicSkins,
    loadCase: activeLoadCase,
    spanwiseStationCount,
    spanwiseUserEtas,
  });

  const compareLoadCase = useMemo(
    () => (compareLoadCaseId ? loadCases.find((lc) => lc.id === compareLoadCaseId) ?? null : null),
    [loadCases, compareLoadCaseId]
  );

  const compareSpanwiseResult = useMemo(() => {
    if (!compareLoadCase || activeTab !== 'shear-torsion') return null;
    return computePhase3Spanwise({
      aircraftId: config.aircraftId,
      geometry: config.geometry,
      spar: config.spar,
      rib: config.rib,
      skinStringer: config.skinStringer,
      ribs: model.ribs,
      componentsMeta: model.components,
      loadCase: compareLoadCase,
      stationCount: spanwiseStationCount,
      userDefinedEtas: spanwiseUserEtas,
      planeMode: sectionPlaneMode,
      includeAerodynamicSkins: viewerSettings.includeAerodynamicSkins,
    });
  }, [
    compareLoadCase,
    activeTab,
    config,
    model.ribs,
    model.components,
    spanwiseStationCount,
    spanwiseUserEtas,
    sectionPlaneMode,
    viewerSettings.includeAerodynamicSkins,
  ]);

  const comparePhase3Section = useMemo(() => {
    if (!compareLoadCase || !compareSpanwiseResult) return null;
    const semiSpanM = Math.max(0.5, config.geometry.wingspanM / 2);
    return analyzePhase3FromSection(
      analysisManager.sectionResult,
      compareLoadCase,
      semiSpanM,
      compareSpanwiseResult
    );
  }, [compareLoadCase, compareSpanwiseResult, config.geometry.wingspanM, analysisManager.sectionResult]);

  const fullTwistOverlayState: Phase3Twist3DOverlayState = useMemo(() => {
    const stations = phase3Manager.spanwiseResult.stations.map((s) => ({
      eta: s.eta,
      twistDeg: s.accumulatedTwistDeg,
      xScM: s.shearCenterXM,
    }));
    const last = stations[stations.length - 1];
    if (last && last.eta < 0.999) {
      stations.push({
        eta: 1.0,
        twistDeg: phase3Manager.spanwiseResult.tipTwistDeg,
        xScM: last.xScM,
      });
    }
    return {
      ...twistOverlayState,
      tipTwistDeg: phase3Manager.spanwiseResult.tipTwistDeg,
      stationTwistDeg: stations,
    };
  }, [twistOverlayState, phase3Manager.spanwiseResult]);

  const handleUpdateLoadCase = (updated: EngineeringLoadCase) => {
    setLoadCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleCreateLoadCase = () => {
    const next = createBlankUserLoadCase(loadCases.length + 1);
    setLoadCases((prev) => [...prev, next]);
    setActiveLoadCaseId(next.id);
    showTempBanner(`Created ${next.name}`);
  };

  const handleDuplicateLoadCase = (id: string) => {
    const src = loadCases.find((c) => c.id === id);
    if (!src) return;
    const copy = duplicateLoadCase(src, loadCases.length);
    setLoadCases((prev) => [...prev, copy]);
    setActiveLoadCaseId(copy.id);
    showTempBanner(`Duplicated ${src.name}`);
  };

  const handleDeleteLoadCase = (id: string) => {
    if (loadCases.length <= 1) return;
    const nextList = loadCases.filter((c) => c.id !== id);
    setLoadCases(nextList);
    if (activeLoadCaseId === id) setActiveLoadCaseId(nextList[0].id);
    if (compareLoadCaseId === id) setCompareLoadCaseId(null);
  };

  const handleSelectAircraft = (id: string) => {
    const next = createInitialConfig(id);
    commitConfig(() => next);
    setSelectedComponentIds([]);
    setIsolatedComponentId(null);
    preIsolateOverridesRef.current = null;
    showTempBanner(`Loaded ${getAircraftById(id).designation}`);
  };

  const handleResetDefaults = () => {
    commitConfig(() => createInitialConfig(config.aircraftId));
    setRenderingMode('complete');
    setExplodedAmount(0);
    setExplodeOffsets(buildDefaultExplodeOffsets());
    setSelectedComponentIds([]);
    setIsolatedComponentId(null);
    preIsolateOverridesRef.current = null;
    showTempBanner('Reset CAD parameters to aircraft defaults');
  };

  const handleChangeGeometry = (geometry: WingGeometryParams) =>
    commitConfig((prev) => ({ ...prev, geometry }));

  const handleChangeSpar = (spar: SparDesignParams) =>
    commitConfig((prev) => ({ ...prev, spar }));

  const handleChangeRib = (rib: RibDesignParams) =>
    commitConfig((prev) => ({ ...prev, rib }));

  const handleChangeSkinStringer = (skinStringer: SkinStringerParams) =>
    commitConfig((prev) => ({ ...prev, skinStringer }));

  const handleUpdateOverride = (id: string, patch: ComponentOverride) => {
    commitConfig((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [id]: { ...(prev.overrides[id] ?? {}), ...patch },
      },
    }));
  };

  const handleToggleComponentVisible = (id: string) => {
    const cur = model.components[id]?.visible ?? true;
    handleUpdateOverride(id, { visible: !cur });
  };

  const handleRenameComponent = (id: string, nextName: string) => {
    handleUpdateOverride(id, { customName: nextName });
  };

  const handleSelectComponent = useCallback((id: string | null, additive: boolean) => {
    if (id === null) {
      if (!additive) setSelectedComponentIds([]);
      return;
    }
    setSelectedComponentIds((prev) => {
      if (!additive) {
        return prev.length === 1 && prev[0] === id ? [] : [id];
      }
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }, []);

  const handleIsolateComponent = (targetId: string) => {
    if (isolatedComponentId === targetId) {
      // Exit isolate mode and restore prior visibility
      const saved = preIsolateOverridesRef.current ?? {};
      preIsolateOverridesRef.current = null;
      setIsolatedComponentId(null);
      commitConfig((prev) => ({ ...prev, overrides: saved }));
      showTempBanner('Restored full component visibility');
      return;
    }

    if (!preIsolateOverridesRef.current) {
      preIsolateOverridesRef.current = config.overrides;
    }

    const keepIds = new Set<string>([targetId]);
    // Keep ancestors so parent hierarchy remains visible
    let cur = model.components[targetId]?.parentId ?? null;
    while (cur) {
      keepIds.add(cur);
      cur = model.components[cur]?.parentId ?? null;
    }
    // Keep descendants if target is an assembly/sub-assembly
    const queue = [targetId];
    while (queue.length > 0) {
      const node = queue.shift()!;
      const children = model.childrenMap[node] ?? [];
      children.forEach((cid) => {
        keepIds.add(cid);
        queue.push(cid);
      });
    }

    const nextOverrides: Record<string, ComponentOverride> = { ...config.overrides };
    model.orderedComponentIds.forEach((id) => {
      nextOverrides[id] = {
        ...(nextOverrides[id] ?? {}),
        visible: keepIds.has(id),
      };
    });

    setIsolatedComponentId(targetId);
    setSelectedComponentIds([targetId]);
    commitConfig((prev) => ({ ...prev, overrides: nextOverrides }));
    showTempBanner(`Isolated ${model.components[targetId]?.name ?? targetId}`);
  };

  const handleShowAllComponents = () => {
    preIsolateOverridesRef.current = null;
    setIsolatedComponentId(null);
    commitConfig((prev) => {
      const cleaned: Record<string, ComponentOverride> = {};
      Object.entries(prev.overrides).forEach(([id, ov]) => {
        cleaned[id] = { ...ov, visible: true };
      });
      return { ...prev, overrides: cleaned };
    });
    showTempBanner('All CAD components visible');
  };

  const handleChangeRenderingMode = (mode: RenderingMode) => {
    setRenderingMode(mode);
    if (mode === 'exploded' && explodedAmount < 0.05) {
      setExplodedAmount(0.75);
    } else if (mode !== 'exploded' && explodedAmount > 0) {
      setExplodedAmount(0);
    }
  };

  const handleChangeExploded = useCallback((val: number) => {
    setExplodedAmount(val);
    if (val > 0.02) {
      setRenderingMode((prev) => (prev === 'complete' ? 'exploded' : prev));
    }
  }, []);

  const handleResetAssembly = () => {
    setExplodedAmount(0);
    setExplodeOffsets(buildDefaultExplodeOffsets());
    setRenderingMode('complete');
  };

  const handleSaveConfig = () => {
    exportConfigurationJSON({
      aircraft,
      geometry: config.geometry,
      spar: config.spar,
      rib: config.rib,
      skinStringer: config.skinStringer,
      overrides: config.overrides,
      model,
      unitSystem,
      selectedComponentIds,
    });
    showTempBanner('CAD geometry JSON exported');
  };

  const handleLoadConfigFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        commitConfig((prev) => ({
          aircraftId: parsed.aircraftId ?? prev.aircraftId,
          geometry: parsed.geometry ?? prev.geometry,
          spar: parsed.spar ?? parsed.sparDesign ?? prev.spar,
          rib: parsed.rib ?? parsed.ribDesign ?? prev.rib,
          skinStringer: parsed.skinStringer ?? parsed.skinAndStringers ?? prev.skinStringer,
          overrides: parsed.overrides ?? {},
        }));
        showTempBanner(`Loaded ${file.name}`);
      } catch {
        showTempBanner('Invalid CAD configuration JSON');
      }
    };
    reader.readAsText(file);
  };

  const handleExportSelectedGLB = async (compId: string) => {
    if (!viewportRef.current) return;
    try {
      const buf = await viewportRef.current.exportGLB(compId);
      downloadArrayBufferGLB(buf, `${aircraft.id}_${compId}.glb`);
      showTempBanner(`Exported ${compId}.glb`);
    } catch {
      showTempBanner('GLB export failed');
    }
  };

  const handleExportSelectedJSON = (comp: StructuralComponentMetadata) => {
    exportSelectedComponentJSON(comp, aircraft.id);
    showTempBanner(`Exported ${comp.id}_metadata.json`);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0F17] text-slate-100 overflow-hidden">
      <TopNavBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        selectedAircraftId={config.aircraftId}
        onSelectAircraft={handleSelectAircraft}
        validationIssues={validationIssues}
        unitSystem={unitSystem}
        onToggleUnitSystem={setUnitSystem}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onResetDefaults={handleResetDefaults}
        onSaveConfigLocal={handleSaveConfig}
        onLoadConfigFile={handleLoadConfigFile}
        onOpenExport={() => setExportModalOpen(true)}
        onClickValidationBadge={() => {
          setActiveTab('modeler');
          setBottomSubTab('validation');
        }}
        statusBanner={statusBanner}
      />

      {activeTab === 'modeler' && (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <LeftSidebar
            aircraft={aircraft}
            onSelectAircraft={handleSelectAircraft}
            model={model}
            selectedComponentIds={selectedComponentIds}
            isolatedComponentId={isolatedComponentId}
            onSelectComponent={handleSelectComponent}
            onClearSelection={() => setSelectedComponentIds([])}
            onToggleComponentVisible={handleToggleComponentVisible}
            onIsolateComponent={handleIsolateComponent}
            onShowAllComponents={handleShowAllComponents}
            onRenameComponent={handleRenameComponent}
            onOpenReferenceTab={() => setActiveTab('reference')}
            unitSystem={unitSystem}
          />

          <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <WingViewport3D
              ref={viewportRef}
              sceneState={{
                aircraft,
                geometry: config.geometry,
                spar: config.spar,
                rib: config.rib,
                skinStringer: config.skinStringer,
                model,
                renderingMode,
                explodedAmount,
                explodeOffsets,
                showDimensions,
                selectedStationEta,
                sectionPlaneMode,
                selectedComponentIds,
                cameraMode,
              }}
              onChangeRenderingMode={handleChangeRenderingMode}
              onChangeExploded={handleChangeExploded}
              onChangeExplodeOffsets={setExplodeOffsets}
              onResetAssembly={handleResetAssembly}
              onToggleDimensions={() => setShowDimensions((v) => !v)}
              onToggleCameraMode={() =>
                setCameraMode((m) => (m === 'perspective' ? 'orthographic' : 'perspective'))
              }
              onSelectSpanEta={setSelectedStationEta}
              onSelectComponent={handleSelectComponent}
              unitSystem={unitSystem}
            />

            <BottomWorkspacePanel
              section={crossSection}
              sectionResult={analysisManager.sectionResult}
              validationIssues={validationIssues}
              model={model}
              unitSystem={unitSystem}
              metricScale={metricScale}
              activeSubTab={bottomSubTab}
              onChangeSubTab={setBottomSubTab}
              onChangeStationEta={setSelectedStationEta}
              onHighlightComponents={(ids) => setSelectedComponentIds(ids)}
              onOpenSectionAnalyzer={() => setActiveTab('cross-section')}
            />
          </main>

          <RightSidebar
            geometry={config.geometry}
            onChangeGeometry={handleChangeGeometry}
            spar={config.spar}
            onChangeSpar={handleChangeSpar}
            rib={config.rib}
            onChangeRib={handleChangeRib}
            skinStringer={config.skinStringer}
            onChangeSkinStringer={handleChangeSkinStringer}
            model={model}
            selectedComponentIds={selectedComponentIds}
            isolatedComponentId={isolatedComponentId}
            onUpdateOverride={handleUpdateOverride}
            onIsolateComponent={handleIsolateComponent}
            onExportSelectedGLB={handleExportSelectedGLB}
            onExportSelectedJSON={handleExportSelectedJSON}
            unitSystem={unitSystem}
          />
        </div>
      )}

      {activeTab === 'cross-section' && (
        <SectionAnalysisWorkspace
          aircraftId={aircraft.id}
          aircraftDesignation={aircraft.designation}
          sectionResult={analysisManager.sectionResult}
          spanwiseResult={analysisManager.spanwiseResult}
          status={analysisManager.status}
          selectedStationEta={selectedStationEta}
          onChangeStationEta={setSelectedStationEta}
          planeMode={sectionPlaneMode}
          onChangePlaneMode={setSectionPlaneMode}
          viewerSettings={viewerSettings}
          onChangeViewerSettings={setViewerSettings}
          selectedComponentIds={selectedComponentIds}
          isolatedComponentId={isolatedComponentId}
          onSelectComponent={handleSelectComponent}
          onHighlightComponents={(ids) => setSelectedComponentIds(ids)}
          onToggleIsolateComponent={(id) =>
            setIsolatedComponentId((cur) => (cur === id ? null : id))
          }
          autoRecalculate={analysisManager.autoRecalculate}
          onToggleAutoRecalculate={analysisManager.setAutoRecalculate}
          onRecalculateNow={analysisManager.recalculateNow}
          cachedStationCount={analysisManager.cachedStationCount}
          spanwiseStationCount={spanwiseStationCount}
          onChangeSpanwiseStationCount={setSpanwiseStationCount}
          spanwiseUserEtas={spanwiseUserEtas}
          onAddUserStationEta={(uEta) =>
            setSpanwiseUserEtas((prev) =>
              prev.some((x) => Math.abs(x - uEta) < 0.004) ? prev : [...prev, uEta]
            )
          }
          onRemoveUserStationEta={(uEta) =>
            setSpanwiseUserEtas((prev) => prev.filter((x) => Math.abs(x - uEta) >= 0.001))
          }
          unitSystem={unitSystem}
          metricScale={metricScale}
          onChangeMetricScale={setMetricScale}
          svgRef={sectionSvgRef}
          onOpenModeler={() => setActiveTab('modeler')}
          onOpenExport={() => setExportModalOpen(true)}
        />
      )}

      {activeTab === 'shear-torsion' && (
        <Phase3Workspace
          aircraftId={aircraft.id}
          sectionResult={analysisManager.sectionResult}
          phase3Result={phase3Manager.sectionResult}
          comparePhase3Result={comparePhase3Section}
          spanwiseResult={phase3Manager.spanwiseResult}
          compareSpanwiseResult={compareSpanwiseResult}
          status={phase3Manager.status}
          selectedStationEta={selectedStationEta}
          onChangeStationEta={setSelectedStationEta}
          planeMode={sectionPlaneMode}
          onChangePlaneMode={setSectionPlaneMode}
          includeAerodynamicSkins={viewerSettings.includeAerodynamicSkins}
          onToggleIncludeAeroSkins={(val) =>
            setViewerSettings((prev) => ({ ...prev, includeAerodynamicSkins: val }))
          }
          autoRecalculate={phase3Manager.autoRecalculate}
          onToggleAutoRecalculate={phase3Manager.setAutoRecalculate}
          onRecalculateNow={phase3Manager.recalculateNow}
          cachedStationCount={phase3Manager.cachedStationCount}
          spanwiseStationCount={spanwiseStationCount}
          onChangeSpanwiseStationCount={setSpanwiseStationCount}
          loadCases={loadCases}
          activeLoadCase={activeLoadCase}
          compareLoadCaseId={compareLoadCaseId}
          loadIssues={loadIssues}
          onSelectLoadCase={setActiveLoadCaseId}
          onSelectCompareLoadCase={setCompareLoadCaseId}
          onUpdateLoadCase={handleUpdateLoadCase}
          onCreateLoadCase={handleCreateLoadCase}
          onDuplicateLoadCase={handleDuplicateLoadCase}
          onDeleteLoadCase={handleDeleteLoadCase}
          viewerSettings={phase3ViewerSettings}
          onChangeViewerSettings={setPhase3ViewerSettings}
          twistOverlayState={fullTwistOverlayState}
          onUpdateTwistOverlay={(patch) =>
            setTwistOverlayState((prev) => ({ ...prev, ...patch }))
          }
          sceneStateFor3D={{
            aircraft,
            geometry: config.geometry,
            spar: config.spar,
            rib: config.rib,
            skinStringer: config.skinStringer,
            model,
            renderingMode,
            explodedAmount,
            explodeOffsets,
            showDimensions,
            selectedStationEta,
            sectionPlaneMode,
            selectedComponentIds,
            cameraMode,
          }}
          viewportRef3D={phase3ViewportRef}
          onChangeRenderingMode={handleChangeRenderingMode}
          onChangeExploded={handleChangeExploded}
          onChangeExplodeOffsets={setExplodeOffsets}
          onResetAssembly={handleResetAssembly}
          onToggleDimensions={() => setShowDimensions((v) => !v)}
          onToggleCameraMode={() =>
            setCameraMode((m) => (m === 'perspective' ? 'orthographic' : 'perspective'))
          }
          onSelectComponent={handleSelectComponent}
          unitSystem={unitSystem}
          shearSvgRef={shearSvgRef}
          onOpenExport={() => setExportModalOpen(true)}
        />
      )}

      {activeTab === 'reference' && (
        <ReferenceDataView
          aircraft={aircraft}
          geometry={config.geometry}
          model={model}
          unitSystem={unitSystem}
          onSelectAircraft={handleSelectAircraft}
          onReturnToModeler={() => setActiveTab('modeler')}
        />
      )}

      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        payload={{
          aircraft,
          geometry: config.geometry,
          spar: config.spar,
          rib: config.rib,
          skinStringer: config.skinStringer,
          overrides: config.overrides,
          model,
          unitSystem,
          selectedComponentIds,
        }}
        sectionResult={analysisManager.sectionResult}
        spanwiseResult={analysisManager.spanwiseResult}
        phase3Result={phase3Manager.sectionResult}
        phase3Spanwise={phase3Manager.spanwiseResult}
        activeLoadCase={activeLoadCase}
        loadCases={loadCases}
        metricScale={metricScale}
        onCaptureViewportPng={() =>
          viewportRef.current?.captureSnapshot() ??
          phase3ViewportRef.current?.captureSnapshot() ??
          null
        }
        onExportSectionPng={async () => {
          if (!sectionSvgRef.current) {
            showTempBanner('Open Cross-Section tab first to capture 2D PNG');
            return;
          }
          await exportCrossSectionSvgToPng(
            sectionSvgRef.current,
            `${aircraft.id}_section_eta_${Math.round(selectedStationEta * 100)}.png`
          );
          showTempBanner('Exported 2D cross-section PNG');
        }}
        onExportPhase3Png={async () => {
          if (!shearSvgRef.current) {
            showTempBanner('Open Shear & Torsion tab first to capture Shear Flow PNG');
            return;
          }
          await exportPhase3SvgToPng(
            shearSvgRef.current,
            `${aircraft.id}_phase3_shear_eta${Math.round(selectedStationEta * 100)}.png`
          );
          showTempBanner('Exported Phase 3 shear flow diagram PNG');
        }}
        onExportGLB={async (selId) => {
          const vp = viewportRef.current ?? phase3ViewportRef.current;
          if (!vp) throw new Error('Viewport unavailable');
          return vp.exportGLB(selId);
        }}
      />
    </div>
  );
}
