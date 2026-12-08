import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { getWingStationFrame } from '../geometry/airfoilGenerator';
import { WingSceneManager, WingSceneState } from '../three/WingSceneManager';
import {
  CameraPreset,
  ExplodeGroupKey,
  IndividualExplodeOffsets,
  RenderingMode,
  UnitSystem,
} from '../types/engineering';
import { Phase3Twist3DOverlayState } from '../types/phase3';
import { getUnitConverters } from '../utils/units';

export interface WingViewportHandle {
  captureSnapshot: () => string | null;
  exportGLB: (selectedComponentId?: string | null) => Promise<ArrayBuffer>;
  setCameraPreset: (preset: CameraPreset) => void;
}

interface WingViewport3DProps {
  sceneState: WingSceneState;
  onChangeRenderingMode: (mode: RenderingMode) => void;
  onChangeExploded: (val: number) => void;
  onChangeExplodeOffsets: (next: IndividualExplodeOffsets) => void;
  onResetAssembly: () => void;
  onToggleDimensions: () => void;
  onToggleCameraMode: () => void;
  onSelectSpanEta: (eta: number) => void;
  onSelectComponent: (componentId: string | null, additive: boolean) => void;
  onUpdatePhase3Twist?: (patch: Partial<Phase3Twist3DOverlayState>) => void;
  unitSystem: UnitSystem;
}

const EXPLODE_LABELS: Array<{ key: ExplodeGroupKey; label: string }> = [
  { key: 'upper-skin', label: 'Upper Skin' },
  { key: 'lower-skin', label: 'Lower Skin' },
  { key: 'leading-edge', label: 'Leading Edge' },
  { key: 'trailing-edge', label: 'Trailing Edge' },
  { key: 'front-spar', label: 'Front Spar' },
  { key: 'rear-spar', label: 'Rear Spar' },
  { key: 'mid-spar', label: 'Mid Spar' },
  { key: 'spar-caps', label: 'Spar Caps' },
  { key: 'ribs', label: 'Wing Ribs' },
  { key: 'stringers', label: 'Stringers' },
  { key: 'winglet', label: 'Winglet' },
];

export const WingViewport3D = React.forwardRef<WingViewportHandle, WingViewport3DProps>(
  (
    {
      sceneState,
      onChangeRenderingMode,
      onChangeExploded,
      onChangeExplodeOffsets,
      onResetAssembly,
      onToggleDimensions,
      onToggleCameraMode,
      onSelectSpanEta,
      onSelectComponent,
      onUpdatePhase3Twist,
      unitSystem,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement>(null);
    const viewportRootRef = useRef<HTMLDivElement>(null);
    const managerRef = useRef<WingSceneManager | null>(null);
    const callbacksRef = useRef({ onSelectComponent, onSelectSpanEta });
    callbacksRef.current = { onSelectComponent, onSelectSpanEta };

    const [dockCollapsed, setDockCollapsed] = useState(false);
    const [showIndividualExplode, setShowIndividualExplode] = useState(false);
    const [explodeAnimating, setExplodeAnimating] = useState(false);
    const [twistAnimating, setTwistAnimating] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);

    const prevAircraftIdRef = useRef<string>(sceneState.aircraft.id);
    const didInitialStateEffect = useRef(false);
    const didInitialMarkerEffect = useRef(false);
    const didInitialTwistEffect = useRef(false);

    useImperativeHandle(ref, () => ({
      captureSnapshot: () => managerRef.current?.captureSnapshotDataUrl() ?? null,
      exportGLB: async (selectedComponentId?: string | null) => {
        if (!managerRef.current) throw new Error('3D viewport not ready');
        return managerRef.current.exportToGLB(selectedComponentId);
      },
      setCameraPreset: (preset: CameraPreset) => {
        managerRef.current?.setCameraPreset(preset);
      },
    }));

    // Mount WebGL scene once
    useEffect(() => {
      const el = mountRef.current;
      if (!el) return;

      const mgr = new WingSceneManager(el, {
        onSelectComponent: (cId, additive) =>
          callbacksRef.current.onSelectComponent(cId, additive),
        onSelectSpanEta: (eta) => callbacksRef.current.onSelectSpanEta(eta),
      });
      managerRef.current = mgr;
      mgr.updateState(sceneState, true);

      return () => {
        mgr.dispose();
        managerRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update 3D geometry & appearance when CAD state changes
    useEffect(() => {
      if (!didInitialStateEffect.current) {
        didInitialStateEffect.current = true;
        return;
      }
      const mgr = managerRef.current;
      if (!mgr) return;
      const resetCam = prevAircraftIdRef.current !== sceneState.aircraft.id;
      prevAircraftIdRef.current = sceneState.aircraft.id;
      mgr.updateState(sceneState, resetCam);
    }, [
      sceneState.aircraft,
      sceneState.geometry,
      sceneState.spar,
      sceneState.rib,
      sceneState.skinStringer,
      sceneState.model,
      sceneState.renderingMode,
      sceneState.explodedAmount,
      sceneState.explodeOffsets,
      sceneState.showDimensions,
      sceneState.selectedComponentIds,
      sceneState.cameraMode,
    ]);

    // Fast update when only cross-section span marker moves
    useEffect(() => {
      if (!didInitialMarkerEffect.current) {
        didInitialMarkerEffect.current = true;
        return;
      }
      managerRef.current?.updateStationMarkerOnly(sceneState);
    }, [sceneState.selectedStationEta]);

    // Fast update when Phase 3 twist deformation overlay changes
    useEffect(() => {
      if (!didInitialTwistEffect.current) {
        didInitialTwistEffect.current = true;
        return;
      }
      managerRef.current?.updateTwistOverlayOnly(sceneState);
    }, [sceneState.phase3TwistState]);

    // Optional smooth twist oscillation when Play is toggled
    useEffect(() => {
      if (!twistAnimating || !sceneState.phase3TwistState?.enabled || !onUpdatePhase3Twist) return;
      let dir = (sceneState.phase3TwistState.animationPhase ?? 1) >= 0.98 ? -1 : 1;
      let val = sceneState.phase3TwistState.animationPhase ?? 1;
      const timer = window.setInterval(() => {
        val += dir * 0.04;
        if (val >= 1) {
          val = 1;
          dir = -1;
        } else if (val <= 0) {
          val = 0;
          dir = 1;
        }
        onUpdatePhase3Twist({ animationPhase: Number(val.toFixed(2)) });
      }, 60);
      return () => window.clearInterval(timer);
    }, [twistAnimating, sceneState.phase3TwistState?.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

    // Optional smooth explode ping-pong animation when Play is toggled
    useEffect(() => {
      if (!explodeAnimating) return;
      let dir = sceneState.explodedAmount >= 0.98 ? -1 : 1;
      let val = sceneState.explodedAmount;
      const timer = window.setInterval(() => {
        val += dir * 0.03;
        if (val >= 1) {
          val = 1;
          dir = -1;
        } else if (val <= 0) {
          val = 0;
          dir = 1;
        }
        onChangeExploded(Number(val.toFixed(2)));
      }, 60);
      return () => window.clearInterval(timer);
    }, [explodeAnimating, onChangeExploded]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      const onFsChange = () => {
        setIsFullscreen(Boolean(document.fullscreenElement));
      };
      document.addEventListener('fullscreenchange', onFsChange);
      return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, []);

    const toggleFullscreen = () => {
      const root = viewportRootRef.current;
      if (!root) return;
      if (!document.fullscreenElement) {
        root.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    };

    const u = getUnitConverters(unitSystem);
    const activeFrame = getWingStationFrame(
      sceneState.selectedStationEta * sceneState.model.semiSpanM,
      sceneState.model.semiSpanM,
      sceneState.geometry
    );

    const renderingModes: Array<{ id: RenderingMode; label: string }> = [
      { id: 'complete', label: 'Complete' },
      { id: 'external', label: 'External' },
      { id: 'internal', label: 'Internal' },
      { id: 'transparent-external', label: 'Transparent' },
      { id: 'wireframe', label: 'Wireframe' },
      { id: 'solid-shaded', label: 'Solid Shaded' },
      { id: 'solid-edges', label: 'Solid + Edges' },
      { id: 'exploded', label: 'Exploded' },
      { id: 'cross-section', label: 'Cross-Section' },
    ];

    const cameraPresets: Array<{ id: CameraPreset; label: string }> = [
      { id: 'iso', label: 'Iso' },
      { id: 'top', label: 'Top' },
      { id: 'bottom', label: 'Bottom' },
      { id: 'front', label: 'Front' },
      { id: 'rear', label: 'Rear' },
      { id: 'side', label: 'Side' },
      { id: 'fit', label: 'Fit' },
      { id: 'reset', label: 'Reset' },
    ];

    return (
      <div
        ref={viewportRootRef}
        className="relative flex-1 min-h-[340px] bg-[#0C121E] overflow-hidden select-none"
      >
        {/* Dedicated empty WebGL mount div */}
        <div
          ref={mountRef}
          data-testid="three-wing-canvas-mount"
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        />

        {/* Top HUD + Camera Toolbar Row (non-overlapping) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-start justify-between gap-2 pointer-events-none">
          {/* Top-Left Geometric CAD HUD */}
          <div className="pointer-events-none bg-[#0F1521]/92 border border-slate-800 rounded px-2.5 py-1.5 text-[10.5px] max-w-[330px]">
            <div className="font-display font-semibold text-slate-100 truncate">
              {sceneState.aircraft.designation} · Wing Box CAD
            </div>
            <div className="font-mono-tabular text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>
                b={u.convertLength(sceneState.geometry.wingspanM).toFixed(2)} {u.lengthLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>λ={sceneState.model.taperRatio.toFixed(3)}</span>
              <span aria-hidden="true">·</span>
              <span>
                MAC={u.convertLength(sceneState.model.meanAerodynamicChordM).toFixed(2)}{' '}
                {u.lengthLabel}
              </span>
            </div>
            <div className="font-mono-tabular text-sky-300 mt-0.5 truncate">
              η={(sceneState.selectedStationEta * 100).toFixed(0)}% (y=
              {u.convertLength(activeFrame.xSpan).toFixed(2)} {u.lengthLabel}) · c=
              {u.convertLength(activeFrame.chordM).toFixed(2)} {u.lengthLabel} · t/c=
              {(activeFrame.thicknessToChord * 100).toFixed(1)}%
            </div>
          </div>

          {/* Top-Right Camera Presets & Projection */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-0.5 bg-[#0F1521]/92 border border-slate-800 rounded p-1 shrink-0">
            {cameraPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => managerRef.current?.setCameraPreset(p.id)}
                className="px-1.5 py-0.5 rounded text-[10.5px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer whitespace-nowrap"
              >
                {p.label}
              </button>
            ))}
            <span className="w-px h-3.5 bg-slate-700 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              onClick={onToggleCameraMode}
              className="px-1.5 py-0.5 rounded text-[10.5px] font-mono-tabular text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {sceneState.cameraMode === 'perspective' ? 'Persp' : 'Ortho'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen 3D viewport'}
              className="p-1 rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Phase 3 Torsion 3D Twist Controls HUD (shown when 3D Twist Overlay is enabled) */}
        {sceneState.phase3TwistState?.enabled && onUpdatePhase3Twist && (
          <div className="absolute top-20 left-2.5 z-10 pointer-events-auto bg-[#0F1521]/95 border border-sky-700/70 rounded-md px-3 py-2 text-[11px] w-[330px] shadow-xl space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sky-300">
                3D Torsion Twist (Calculated θ(η))
              </span>
              <span className="font-mono-tabular text-slate-300">
                Tip:{' '}
                {(
                  sceneState.phase3TwistState.tipTwistDeg ??
                  sceneState.phase3TwistState.stationTwistDeg[
                    sceneState.phase3TwistState.stationTwistDeg.length - 1
                  ]?.twistDeg ??
                  0
                ).toFixed(3)}
                °
              </span>
            </div>
            <label className="flex items-center gap-2">
              <span className="text-slate-400 whitespace-nowrap">
                Visual Scale ({sceneState.phase3TwistState.amplificationScale}x)
              </span>
              <input
                type="range"
                aria-label="Visual twist amplification scale"
                min={1}
                max={80}
                step={1}
                value={sceneState.phase3TwistState.amplificationScale}
                onChange={(e) =>
                  onUpdatePhase3Twist({ amplificationScale: parseInt(e.target.value, 10) || 1 })
                }
                className="flex-1 h-1"
              />
            </label>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sceneState.phase3TwistState.showUndeformedReference}
                  onChange={(e) =>
                    onUpdatePhase3Twist({ showUndeformedReference: e.target.checked })
                  }
                />
                <span>Undeformed Ref + SC</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTwistAnimating((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-[#151C28] text-slate-200 hover:border-sky-500 cursor-pointer"
                  title={twistAnimating ? 'Pause twist animation' : 'Play twist animation'}
                >
                  {twistAnimating ? (
                    <Pause className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  <span>{twistAnimating ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTwistAnimating(false);
                    onUpdatePhase3Twist({ animationPhase: 1, amplificationScale: 15 });
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-700 bg-[#151C28] text-slate-300 hover:border-sky-500 cursor-pointer"
                  title="Reset twist scale and phase"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="text-[10px] text-amber-300/90">
              Visual amplification only — engineering metrics reflect true 1x θ(η).
            </div>
          </div>
        )}

        {/* Individual Explode Multipliers Popover */}
        {showIndividualExplode && (
          <div className="absolute bottom-28 right-3 z-20 w-64 bg-[#0F1521]/95 border border-slate-700 rounded-lg p-3 shadow-2xl text-[11px] space-y-2">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
              <span className="font-semibold text-slate-200">Individual Explode Distances</span>
              <button
                type="button"
                onClick={() => setShowIndividualExplode(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {EXPLODE_LABELS.map((item) => (
                <label key={item.key} className="flex items-center gap-2">
                  <span className="w-24 text-slate-400 truncate">{item.label}</span>
                  <input
                    type="range"
                    aria-label={`${item.label} explode multiplier`}
                    min={0}
                    max={2}
                    step={0.1}
                    value={sceneState.explodeOffsets[item.key]}
                    onChange={(e) =>
                      onChangeExplodeOffsets({
                        ...sceneState.explodeOffsets,
                        [item.key]: parseFloat(e.target.value),
                      })
                    }
                    className="flex-1 h-1"
                  />
                  <span className="w-8 text-right font-mono-tabular text-slate-200">
                    {sceneState.explodeOffsets[item.key].toFixed(1)}x
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Bottom Collapsible 3D CAD Controls Dock */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(920px,96%)] flex flex-col items-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-0.5 rounded-t border border-b-0 border-slate-700 bg-[#0F1521]/95 text-[10px] font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3 h-3" aria-hidden="true" />
                <span>Show CAD Viewport Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" aria-hidden="true" />
                <span>Hide CAD Viewport Controls</span>
              </>
            )}
          </button>

          {!dockCollapsed && (
            <div className="w-full bg-[#0F1521]/95 border border-slate-700 rounded-lg px-3 py-2.5 space-y-2 shadow-xl">
              {/* Row 1: 9 Rendering Modes */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 bg-[#0B0F17] border border-slate-800 rounded p-0.5">
                  {renderingModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeRenderingMode(m.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        sceneState.renderingMode === m.id
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onToggleDimensions}
                  className={`px-2 py-1 rounded border text-[11px] cursor-pointer whitespace-nowrap ${
                    sceneState.showDimensions
                      ? 'bg-sky-950/60 border-sky-500 text-sky-200'
                      : 'bg-[#151C28] border-slate-700 text-slate-400'
                  }`}
                >
                  Span Dimensions
                </button>
              </div>

              {/* Row 2: Explosion Distance, Play/Reset, Individual Offsets, & Cross-Section Eta */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 whitespace-nowrap">Explode</span>
                  <input
                    type="range"
                    aria-label="Explode wing assembly distance"
                    min={0}
                    max={1}
                    step={0.02}
                    value={sceneState.explodedAmount}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      onChangeExploded(val);
                    }}
                    className="flex-1 h-1"
                  />
                  <span className="font-mono-tabular text-slate-200 w-9 text-right">
                    {Math.round(sceneState.explodedAmount * 100)}%
                  </span>

                  <button
                    type="button"
                    aria-label={explodeAnimating ? 'Pause explosion animation' : 'Play explosion animation'}
                    title={explodeAnimating ? 'Pause animation' : 'Animate explosion'}
                    onClick={() => setExplodeAnimating((v) => !v)}
                    className="p-1 rounded border border-slate-700 bg-[#151C28] text-slate-200 hover:border-sky-500 cursor-pointer"
                  >
                    {explodeAnimating ? (
                      <Pause className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Play className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    aria-label="Reset exploded assembly"
                    title="Reset assembly"
                    onClick={() => {
                      setExplodeAnimating(false);
                      onResetAssembly();
                    }}
                    className="p-1 rounded border border-slate-700 bg-[#151C28] text-slate-200 hover:border-sky-500 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Configure individual explode distances"
                    title="Individual explode offsets"
                    onClick={() => setShowIndividualExplode((v) => !v)}
                    className={`p-1 rounded border cursor-pointer ${
                      showIndividualExplode
                        ? 'border-sky-500 bg-sky-950/60 text-sky-300'
                        : 'border-slate-700 bg-[#151C28] text-slate-300 hover:border-sky-500'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                <label className="flex items-center gap-2">
                  <span className="text-slate-400 whitespace-nowrap">Section Slice η</span>
                  <input
                    type="range"
                    aria-label="Select cross-section spanwise station"
                    min={0}
                    max={1}
                    step={0.01}
                    value={sceneState.selectedStationEta}
                    onChange={(e) => onSelectSpanEta(parseFloat(e.target.value))}
                    className="flex-1 h-1"
                  />
                  <span className="font-mono-tabular text-sky-300 w-10 text-right">
                    {Math.round(sceneState.selectedStationEta * 100)}%
                  </span>
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);
