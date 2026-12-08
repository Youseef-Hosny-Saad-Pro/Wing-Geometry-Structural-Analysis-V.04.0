import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  Download,
  RefreshCw,
  Scale,
  Sliders,
  XCircle,
} from 'lucide-react';
import React, { useState } from 'react';
import { WingViewport3D, WingViewportHandle } from '../../components/WingViewport3D';
import { WingSceneState } from '../../three/WingSceneManager';
import { SectionAnalysisResult, SectionPlaneMode } from '../../types/analysis';
import { IndividualExplodeOffsets, RenderingMode, UnitSystem } from '../../types/engineering';
import {
  EngineeringLoadCase,
  Phase3AnalysisStatus,
  Phase3ColorMap,
  Phase3SectionResult,
  Phase3SpanwiseResult,
  Phase3Twist3DOverlayState,
  Phase3ViewerSettings,
  Phase3VisualizationMode,
} from '../../types/phase3';
import {
  exportPhase3SvgToPng,
  ShearFlowRenderer,
} from '../../visualization/ShearFlowRenderer';
import { SpanwiseTorsionPlots } from '../../visualization/SpanwiseTorsionPlots';
import { LoadCasePanel } from './LoadCasePanel';
import { Phase3ResultsDashboard } from './Phase3ResultsDashboard';

interface Phase3WorkspaceProps {
  aircraftId: string;
  sectionResult: SectionAnalysisResult;
  phase3Result: Phase3SectionResult;
  comparePhase3Result: Phase3SectionResult | null;
  spanwiseResult: Phase3SpanwiseResult;
  compareSpanwiseResult: Phase3SpanwiseResult | null;
  status: Phase3AnalysisStatus;
  selectedStationEta: number;
  onChangeStationEta: (eta: number) => void;
  planeMode: SectionPlaneMode;
  onChangePlaneMode: (mode: SectionPlaneMode) => void;
  includeAerodynamicSkins: boolean;
  onToggleIncludeAeroSkins: (val: boolean) => void;
  autoRecalculate: boolean;
  onToggleAutoRecalculate: (val: boolean) => void;
  onRecalculateNow: () => void;
  cachedStationCount: number;
  spanwiseStationCount: number;
  onChangeSpanwiseStationCount: (n: number) => void;
  loadCases: EngineeringLoadCase[];
  activeLoadCase: EngineeringLoadCase;
  compareLoadCaseId: string | null;
  loadIssues: string[];
  onSelectLoadCase: (id: string) => void;
  onSelectCompareLoadCase: (id: string | null) => void;
  onUpdateLoadCase: (updated: EngineeringLoadCase) => void;
  onCreateLoadCase: () => void;
  onDuplicateLoadCase: (id: string) => void;
  onDeleteLoadCase: (id: string) => void;
  viewerSettings: Phase3ViewerSettings;
  onChangeViewerSettings: (next: Phase3ViewerSettings) => void;
  twistOverlayState: Phase3Twist3DOverlayState;
  onUpdateTwistOverlay: (patch: Partial<Phase3Twist3DOverlayState>) => void;
  sceneStateFor3D: WingSceneState;
  viewportRef3D: React.RefObject<WingViewportHandle | null>;
  onChangeRenderingMode: (mode: RenderingMode) => void;
  onChangeExploded: (val: number) => void;
  onChangeExplodeOffsets: (next: IndividualExplodeOffsets) => void;
  onResetAssembly: () => void;
  onToggleDimensions: () => void;
  onToggleCameraMode: () => void;
  onSelectComponent: (id: string | null, additive: boolean) => void;
  unitSystem: UnitSystem;
  shearSvgRef: React.RefObject<SVGSVGElement | null>;
  onOpenExport: () => void;
}

const PRESET_STATIONS = [
  { label: 'Root 5%', eta: 0.05 },
  { label: '25%', eta: 0.25 },
  { label: '50%', eta: 0.5 },
  { label: '75%', eta: 0.75 },
  { label: 'Tip 95%', eta: 0.95 },
];

export const Phase3Workspace: React.FC<Phase3WorkspaceProps> = ({
  aircraftId,
  sectionResult,
  phase3Result,
  comparePhase3Result,
  spanwiseResult,
  compareSpanwiseResult,
  status,
  selectedStationEta,
  onChangeStationEta,
  planeMode,
  onChangePlaneMode,
  includeAerodynamicSkins,
  onToggleIncludeAeroSkins,
  autoRecalculate,
  onToggleAutoRecalculate,
  onRecalculateNow,
  cachedStationCount,
  spanwiseStationCount,
  onChangeSpanwiseStationCount,
  loadCases,
  activeLoadCase,
  compareLoadCaseId,
  loadIssues,
  onSelectLoadCase,
  onSelectCompareLoadCase,
  onUpdateLoadCase,
  onCreateLoadCase,
  onDuplicateLoadCase,
  onDeleteLoadCase,
  viewerSettings,
  onChangeViewerSettings,
  twistOverlayState,
  onUpdateTwistOverlay,
  sceneStateFor3D,
  viewportRef3D,
  onChangeRenderingMode,
  onChangeExploded,
  onChangeExplodeOffsets,
  onResetAssembly,
  onToggleDimensions,
  onToggleCameraMode,
  onSelectComponent,
  unitSystem,
  shearSvgRef,
  onOpenExport,
}) => {
  const [subView, setSubView] = useState<'shear-2d' | 'torsion-3d' | 'spanwise' | 'compare'>(
    'shear-2d'
  );
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null);

  const isImp = unitSystem === 'IMPERIAL';
  const fmtFlow = (n: number) =>
    isImp ? `${(n * 0.00571015).toFixed(2)} lbf/in` : `${(n / 1000).toFixed(2)} kN/m`;
  const fmtStress = (mpa: number) =>
    isImp ? `${(mpa * 0.145038).toFixed(2)} ksi` : `${mpa.toFixed(2)} MPa`;

  const statusMeta: Record<
    Phase3AnalysisStatus,
    { label: string; cls: string; icon: React.ReactNode }
  > = {
    updated: {
      label: 'Updated',
      cls: 'text-emerald-300 border-emerald-700/60 bg-emerald-950/35',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
    },
    calculating: {
      label: 'Calculating...',
      cls: 'text-sky-300 border-sky-700/60 bg-sky-950/35',
      icon: <RefreshCw className="w-3.5 h-3.5 text-sky-400 animate-spin" />,
    },
    outdated: {
      label: 'Outdated (Manual Sync)',
      cls: 'text-amber-300 border-amber-700/60 bg-amber-950/35',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
    },
    'calculation-failed': {
      label: 'Calculation Failed',
      cls: 'text-rose-300 border-rose-700/60 bg-rose-950/40',
      icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />,
    },
    'invalid-structural-topology': {
      label: 'Invalid Structural Topology',
      cls: 'text-rose-300 border-rose-700/60 bg-rose-950/40',
      icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />,
    },
    'not-calculated': {
      label: 'Not Calculated',
      cls: 'text-slate-300 border-slate-700 bg-slate-900',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-slate-400" />,
    },
  };
  const sm = statusMeta[status];

  const handleQuickPng = async () => {
    if (!shearSvgRef.current) return;
    await exportPhase3SvgToPng(
      shearSvgRef.current,
      `${aircraftId}_phase3_shear_eta${Math.round(selectedStationEta * 100)}.png`
    );
  };

  const displayModes: Array<{ id: Phase3VisualizationMode; label: string }> = [
    { id: 'combined', label: 'Combined Shear Flow' },
    { id: 'open-path', label: 'Open-Path q_b' },
    { id: 'circulatory', label: 'Circulatory q_0' },
    { id: 'multi-cell', label: 'Multi-Cell Torsion Split' },
    { id: 'torsional', label: 'Pure Torsion q_T' },
    { id: 'shear-stress', label: 'Shear Stress τ = q/t' },
    { id: 'twist-comparison', label: '2D Twist Deformation' },
    { id: 'compare-cases', label: 'Delta (Case A − B)' },
  ];

  const compareLoadCase =
    loadCases.find((c) => c.id === compareLoadCaseId) ??
    loadCases.find((c) => c.id !== activeLoadCase.id) ??
    null;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#0B0F17]">
      {/* Top Status & Controls Ribbon */}
      <div className="px-4 py-2 bg-[#0F1521] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium ${sm.cls}`}>
            {sm.icon}
            <span>Phase 3: {sm.label}</span>
          </div>

          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Plane:</span>
            <select
              value={planeMode}
              onChange={(e) => onChangePlaneMode(e.target.value as SectionPlaneMode)}
              className="px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
            >
              <option value="streamwise">Streamwise (Y = const)</option>
              <option value="normal-to-sweep">Normal to Sweep</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAerodynamicSkins}
              onChange={(e) => onToggleIncludeAeroSkins(e.target.checked)}
            />
            <span>Include LE/TE Skins</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRecalculate}
              onChange={(e) => onToggleAutoRecalculate(e.target.checked)}
            />
            <span>Auto-Update</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono-tabular text-slate-400">
            Cached: {cachedStationCount}
          </span>
          <button
            type="button"
            onClick={onRecalculateNow}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Recalculate</span>
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Phase 3</span>
          </button>
        </div>
      </div>

      {/* Sub-View Switch & Spanwise Station Bar */}
      <div className="px-4 py-2 bg-[#0B0F17] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('shear-2d')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-medium cursor-pointer ${
              subView === 'shear-2d'
                ? 'bg-sky-600 text-white'
                : 'bg-[#151C28] text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>2D Shear Flow &amp; Stress</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubView('torsion-3d');
              onUpdateTwistOverlay({ enabled: true });
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-medium cursor-pointer ${
              subView === 'torsion-3d'
                ? 'bg-sky-600 text-white'
                : 'bg-[#151C28] text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Torsion Twist</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('spanwise')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-medium cursor-pointer ${
              subView === 'spanwise'
                ? 'bg-sky-600 text-white'
                : 'bg-[#151C28] text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Spanwise Torsion Plots (7)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('compare')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-medium cursor-pointer ${
              subView === 'compare'
                ? 'bg-sky-600 text-white'
                : 'bg-[#151C28] text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Compare Load Cases</span>
          </button>
        </div>

        {/* Synchronized Spanwise Station Control */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400">Station η:</span>
          <input
            type="range"
            aria-label="Select Phase 3 spanwise station"
            min={0.01}
            max={0.99}
            step={0.01}
            value={selectedStationEta}
            onChange={(e) => onChangeStationEta(parseFloat(e.target.value))}
            className="w-32 h-1"
          />
          <span className="font-mono-tabular text-sky-300 font-semibold w-11">
            {(selectedStationEta * 100).toFixed(0)}%
          </span>
          <div className="flex items-center gap-1">
            {PRESET_STATIONS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onChangeStationEta(p.eta)}
                className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                  Math.abs(selectedStationEta - p.eta) < 0.015
                    ? 'bg-sky-600/80 border-sky-500 text-white'
                    : 'bg-[#151C28] border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 3-Column Engineering Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Load Cases + Display Settings */}
        <aside className="w-[300px] shrink-0 border-r border-slate-800 bg-[#0F1521] overflow-y-auto p-3 space-y-4">
          <LoadCasePanel
            loadCases={loadCases}
            activeLoadCase={activeLoadCase}
            compareLoadCaseId={compareLoadCaseId}
            phase3Result={phase3Result}
            comparePhase3Result={comparePhase3Result}
            loadIssues={loadIssues}
            onSelectLoadCase={onSelectLoadCase}
            onSelectCompareLoadCase={onSelectCompareLoadCase}
            onUpdateLoadCase={onUpdateLoadCase}
            onCreateLoadCase={onCreateLoadCase}
            onDuplicateLoadCase={onDuplicateLoadCase}
            onDeleteLoadCase={onDeleteLoadCase}
          />

          {/* 2D Viewer Visualization Controls */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5 text-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Visualization Controls
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Display Layer Mode</span>
              <select
                value={viewerSettings.mode}
                onChange={(e) =>
                  onChangeViewerSettings({
                    ...viewerSettings,
                    mode: e.target.value as Phase3VisualizationMode,
                  })
                }
                className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
              >
                {displayModes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">Color Map</span>
                <select
                  value={viewerSettings.colorMap}
                  onChange={(e) =>
                    onChangeViewerSettings({
                      ...viewerSettings,
                      colorMap: e.target.value as Phase3ColorMap,
                    })
                  }
                  className="px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
                >
                  <option value="viridis">Viridis</option>
                  <option value="coolwarm">CoolWarm (±)</option>
                  <option value="plasma">Plasma</option>
                  <option value="jet-eng">Eng Spectrum</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">Arrow Density</span>
                <select
                  value={viewerSettings.arrowDensity}
                  onChange={(e) =>
                    onChangeViewerSettings({
                      ...viewerSettings,
                      arrowDensity: parseInt(e.target.value, 10) || 2,
                    })
                  }
                  className="px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
                >
                  <option value={1}>Sparse (1/wall)</option>
                  <option value={2}>Medium (2/wall)</option>
                  <option value={3}>Dense (3/wall)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-300">
              {(
                [
                  ['showShearCenter', 'Shear Center (SC)'],
                  ['showCentroid', 'Centroid (CG)'],
                  ['showFlowArrows', 'Flow Arrows'],
                  ['showCellLoops', 'Cell q₀ Loops'],
                  ['showStressPeakMarker', 'Peak Marker'],
                  ['showValueLabels', 'Wall Values'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={viewerSettings[k]}
                    onChange={(e) =>
                      onChangeViewerSettings({ ...viewerSettings, [k]: e.target.checked })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <label className="flex flex-col gap-1 pt-1">
              <span className="text-[11px] text-slate-400 flex justify-between">
                <span>2D Twist Visual Scale</span>
                <span className="font-mono-tabular text-sky-300">
                  {viewerSettings.twistAmplification}x
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={80}
                step={1}
                value={viewerSettings.twistAmplification}
                onChange={(e) =>
                  onChangeViewerSettings({
                    ...viewerSettings,
                    twistAmplification: parseInt(e.target.value, 10) || 1,
                  })
                }
                className="w-full h-1"
              />
            </label>

            <button
              type="button"
              onClick={() => void handleQuickPng()}
              className="w-full py-1.5 px-2.5 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-slate-200 font-medium cursor-pointer"
            >
              Download Shear Flow Diagram (.png)
            </button>
          </div>
        </aside>

        {/* Center Main Content Area */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4 space-y-4">
          {/* Topology / Solver Error Banner if failed */}
          {!phase3Result.valid && (
            <div className="p-3 rounded-lg border border-rose-700/70 bg-rose-950/35 text-rose-200 text-xs space-y-1">
              <div className="font-semibold text-rose-300">
                Phase 3 Analysis Failed ({phase3Result.status})
              </div>
              {phase3Result.validationIssues.map((iss) => (
                <div key={iss.id}>• {iss.message}</div>
              ))}
            </div>
          )}

          {subView === 'shear-2d' && (
            <>
              <ShearFlowRenderer
                section={sectionResult}
                phase3={phase3Result}
                comparePhase3={comparePhase3Result}
                settings={viewerSettings}
                unitSystem={unitSystem}
                selectedWallId={selectedWallId}
                onSelectWall={setSelectedWallId}
                svgRef={shearSvgRef}
              />

              {/* Multi-Cell Torsion Breakdown Table */}
              {phase3Result.torsion.cells.length > 0 && (
                <div className="bg-[#0F1521] border border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">
                      Multi-Cell Bredt-Batho Torsion Breakdown
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      {phase3Result.torsion.cells.length} enclosed cells · J_eq ={' '}
                      {(phase3Result.torsion.torsionalConstantJM4 * 1e4).toFixed(3)}×10⁻⁴ m⁴
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#080C14] text-slate-400 text-[11px] border-b border-slate-800">
                          <th className="py-1.5 px-3">Cell</th>
                          <th className="py-1.5 px-3 text-right">Enclosed Area A_m (m²)</th>
                          <th className="py-1.5 px-3 text-right">Perimeter (m)</th>
                          <th className="py-1.5 px-3 text-right">Circulatory q₀</th>
                          <th className="py-1.5 px-3 text-right">Torque T_m (kN·m)</th>
                          <th className="py-1.5 px-3 text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono-tabular text-[11px]">
                        {phase3Result.torsion.cells.map((c) => (
                          <tr key={c.cellId} className="hover:bg-slate-800/35">
                            <td className="py-1.5 px-3 font-sans text-slate-200">{c.name}</td>
                            <td className="py-1.5 px-3 text-right text-slate-300">
                              {c.enclosedAreaM2.toFixed(4)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-400">
                              {c.perimeterM.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-sky-300">
                              {fmtFlow(c.q0TotalNm)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-200">
                              {(c.torqueCarriedNm / 1000).toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-emerald-300">
                              {c.torqueSharePct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Wall-by-Wall Shear Flow & Stress Table */}
              <div className="bg-[#0F1521] border border-slate-800 rounded-lg overflow-hidden">
                <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-100">
                    Wall-by-Wall Shear Flow &amp; Shear Stress Breakdown
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Click any row to highlight in 2D diagram
                  </span>
                </div>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#080C14] z-10">
                      <tr className="text-slate-400 text-[11px] border-b border-slate-800">
                        <th className="py-1.5 px-3">Component / Wall</th>
                        <th className="py-1.5 px-2 text-right">t (mm)</th>
                        <th className="py-1.5 px-2 text-right">G (GPa)</th>
                        <th className="py-1.5 px-2 text-right">q_open</th>
                        <th className="py-1.5 px-2 text-right">q_flex</th>
                        <th className="py-1.5 px-2 text-right">q_torsion</th>
                        <th className="py-1.5 px-2 text-right">q_combined</th>
                        <th className="py-1.5 px-3 text-right">Max |τ|</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono-tabular text-[11px]">
                      {phase3Result.walls.map((w) => {
                        const sel = selectedWallId === w.wallId;
                        return (
                          <tr
                            key={w.wallId}
                            onClick={() => setSelectedWallId(sel ? null : w.wallId)}
                            className={`cursor-pointer ${
                              sel ? 'bg-sky-900/40' : 'hover:bg-slate-800/35'
                            }`}
                          >
                            <td className="py-1.5 px-3 font-sans text-slate-200">
                              <div className="font-medium">{w.componentName}</div>
                              <div className="text-[10px] text-slate-500">{w.wallId}</div>
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-300">
                              {(w.thicknessM * 1000).toFixed(2)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-400">
                              {w.shearModulusGPa.toFixed(1)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-300">
                              {fmtFlow(w.qOpenAvgNm)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-300">
                              {fmtFlow(w.qFlexuralAvgNm)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-cyan-300">
                              {fmtFlow(w.qTorsionAvgNm)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-sky-300 font-semibold">
                              {fmtFlow(w.qCombinedAvgNm)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-amber-300 font-semibold">
                              {fmtStress(w.tauMaxAbsMPa)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {subView === 'torsion-3d' && (
            <div className="space-y-4">
              <div className="h-[460px] flex flex-col border border-slate-800 rounded-lg overflow-hidden">
                <WingViewport3D
                  ref={viewportRef3D}
                  sceneState={{
                    ...sceneStateFor3D,
                    phase3TwistState: { ...twistOverlayState, enabled: true },
                  }}
                  onChangeRenderingMode={onChangeRenderingMode}
                  onChangeExploded={onChangeExploded}
                  onChangeExplodeOffsets={onChangeExplodeOffsets}
                  onResetAssembly={onResetAssembly}
                  onToggleDimensions={onToggleDimensions}
                  onToggleCameraMode={onToggleCameraMode}
                  onSelectSpanEta={onChangeStationEta}
                  onSelectComponent={onSelectComponent}
                  onUpdatePhase3Twist={onUpdateTwistOverlay}
                  unitSystem={unitSystem}
                />
              </div>

              {/* Synchronized 2D Undeformed vs Twisted Cross-Section */}
              <ShearFlowRenderer
                section={sectionResult}
                phase3={phase3Result}
                settings={{ ...viewerSettings, mode: 'twist-comparison' }}
                unitSystem={unitSystem}
                selectedWallId={selectedWallId}
                onSelectWall={setSelectedWallId}
                svgRef={shearSvgRef}
              />
            </div>
          )}

          {subView === 'spanwise' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between bg-[#0F1521] border border-slate-800 rounded px-3 py-2 text-xs">
                <span className="font-semibold text-slate-200">
                  Spanwise Torsion &amp; Shear Integration Sweep
                </span>
                <label className="flex items-center gap-2 text-slate-400">
                  <span>Stations:</span>
                  <select
                    value={spanwiseStationCount}
                    onChange={(e) => onChangeSpanwiseStationCount(parseInt(e.target.value, 10))}
                    className="px-2 py-0.5 rounded bg-[#080C14] border border-slate-700 text-slate-200"
                  >
                    <option value={9}>9 stations</option>
                    <option value={17}>17 stations</option>
                    <option value={33}>33 stations</option>
                  </select>
                </label>
              </div>
              <SpanwiseTorsionPlots
                spanwise={spanwiseResult}
                compareSpanwise={compareSpanwiseResult}
                selectedEta={selectedStationEta}
                unitSystem={unitSystem}
                onSelectEta={onChangeStationEta}
              />
            </div>
          )}

          {subView === 'compare' && (
            <div className="space-y-4">
              {!comparePhase3Result || !compareLoadCase ? (
                <div className="p-4 rounded-lg border border-slate-800 bg-[#0F1521] text-slate-300 text-xs">
                  Select a second load case under <strong>Compare Against Case B</strong> in the left panel to view side-by-side differences.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded border border-slate-800 bg-[#0F1521]">
                      <div className="text-[11px] text-slate-400">Case A (Active)</div>
                      <div className="font-semibold text-sky-300 truncate">{activeLoadCase.name}</div>
                      <div className="font-mono-tabular text-slate-200 mt-1">
                        Peak q: {fmtFlow(phase3Result.stressSummary.maxAbsShearFlowNm)} · Peak |τ|:{' '}
                        {fmtStress(phase3Result.stressSummary.maxAbsStressMPa)} · θ:{' '}
                        {phase3Result.accumulatedTwistAtStationDeg.toFixed(3)}°
                      </div>
                    </div>
                    <div className="p-3 rounded border border-slate-800 bg-[#0F1521]">
                      <div className="text-[11px] text-slate-400">Case B (Comparison)</div>
                      <div className="font-semibold text-amber-300 truncate">{compareLoadCase.name}</div>
                      <div className="font-mono-tabular text-slate-200 mt-1">
                        Peak q: {fmtFlow(comparePhase3Result.stressSummary.maxAbsShearFlowNm)} · Peak |τ|:{' '}
                        {fmtStress(comparePhase3Result.stressSummary.maxAbsStressMPa)} · θ:{' '}
                        {comparePhase3Result.accumulatedTwistAtStationDeg.toFixed(3)}°
                      </div>
                    </div>
                    <div className="p-3 rounded border border-slate-800 bg-[#0F1521]">
                      <div className="text-[11px] text-slate-400">Signed Delta (A − B)</div>
                      <div className="font-semibold text-emerald-300">Structural Comparison</div>
                      <div className="font-mono-tabular text-slate-200 mt-1">
                        Δq:{' '}
                        {fmtFlow(
                          phase3Result.stressSummary.maxAbsShearFlowNm -
                            comparePhase3Result.stressSummary.maxAbsShearFlowNm
                        )}{' '}
                        · Δθ:{' '}
                        {(
                          phase3Result.accumulatedTwistAtStationDeg -
                          comparePhase3Result.accumulatedTwistAtStationDeg
                        ).toFixed(3)}
                        °
                      </div>
                    </div>
                  </div>

                  <ShearFlowRenderer
                    section={sectionResult}
                    phase3={phase3Result}
                    comparePhase3={comparePhase3Result}
                    settings={{ ...viewerSettings, mode: 'compare-cases', colorMap: 'coolwarm' }}
                    unitSystem={unitSystem}
                    selectedWallId={selectedWallId}
                    onSelectWall={setSelectedWallId}
                    svgRef={shearSvgRef}
                  />
                </>
              )}
            </div>
          )}
        </main>

        {/* Right Engineering Results Dashboard (Sections A–G) */}
        <aside className="w-[315px] shrink-0 border-l border-slate-800 bg-[#0F1521] overflow-y-auto p-3">
          <Phase3ResultsDashboard
            result={phase3Result}
            tipTwistDeg={spanwiseResult.tipTwistDeg}
            unitSystem={unitSystem}
          />
        </aside>
      </div>
    </div>
  );
};
