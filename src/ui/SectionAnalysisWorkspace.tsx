import {
  Activity,
  Box,
  Download,
  Eye,
  Palette,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
} from 'lucide-react';
import React, { useState } from 'react';
import { PRESET_SPAN_STATIONS } from '../analysis/SpanwiseAnalysis';
import {
  AnalysisStatus,
  CrossSectionViewerSettings,
  SectionAnalysisResult,
  SectionPlaneMode,
  SpanwiseAnalysisResult,
} from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import { getSectionUnitFormatter, SectionMetricScale } from '../utils/sectionUnits';
import { CrossSectionRenderer, exportCrossSectionSvgToPng } from '../visualization/CrossSectionRenderer';
import { SpanwisePlots } from '../visualization/SpanwisePlots';
import { AnalysisStatusPanel } from './AnalysisStatusPanel';
import { ComponentContributionTable } from './ComponentContributionTable';
import { EngineeringResultsPanel } from './EngineeringResultsPanel';

interface SectionAnalysisWorkspaceProps {
  aircraftId: string;
  aircraftDesignation: string;
  sectionResult: SectionAnalysisResult;
  spanwiseResult: SpanwiseAnalysisResult;
  status: AnalysisStatus;
  selectedStationEta: number;
  onChangeStationEta: (eta: number) => void;
  planeMode: SectionPlaneMode;
  onChangePlaneMode: (mode: SectionPlaneMode) => void;
  viewerSettings: CrossSectionViewerSettings;
  onChangeViewerSettings: (next: CrossSectionViewerSettings) => void;
  selectedComponentIds: string[];
  isolatedComponentId: string | null;
  onSelectComponent: (id: string | null, additive: boolean) => void;
  onHighlightComponents: (ids: string[]) => void;
  onToggleIsolateComponent: (id: string) => void;
  autoRecalculate: boolean;
  onToggleAutoRecalculate: (val: boolean) => void;
  onRecalculateNow: () => void;
  cachedStationCount: number;
  spanwiseStationCount: number;
  onChangeSpanwiseStationCount: (n: number) => void;
  spanwiseUserEtas: number[];
  onAddUserStationEta: (eta: number) => void;
  onRemoveUserStationEta: (eta: number) => void;
  unitSystem: UnitSystem;
  metricScale: SectionMetricScale;
  onChangeMetricScale: (scale: SectionMetricScale) => void;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onOpenModeler: () => void;
  onOpenExport: () => void;
}

export const SectionAnalysisWorkspace: React.FC<SectionAnalysisWorkspaceProps> = ({
  aircraftId,
  aircraftDesignation,
  sectionResult,
  spanwiseResult,
  status,
  selectedStationEta,
  onChangeStationEta,
  planeMode,
  onChangePlaneMode,
  viewerSettings,
  onChangeViewerSettings,
  selectedComponentIds,
  isolatedComponentId,
  onSelectComponent,
  onHighlightComponents,
  onToggleIsolateComponent,
  autoRecalculate,
  onToggleAutoRecalculate,
  onRecalculateNow,
  cachedStationCount,
  spanwiseStationCount,
  onChangeSpanwiseStationCount,
  spanwiseUserEtas,
  onAddUserStationEta,
  onRemoveUserStationEta,
  unitSystem,
  metricScale,
  onChangeMetricScale,
  svgRef,
  onOpenModeler,
  onOpenExport,
}) => {
  const [subView, setSubView] = useState<'section' | 'spanwise'>('section');
  const [newStationPct, setNewStationPct] = useState('35');
  const fmt = getSectionUnitFormatter(unitSystem, metricScale);

  const toggleSetting = (key: keyof Omit<CrossSectionViewerSettings, 'customColors'>) => {
    onChangeViewerSettings({
      ...viewerSettings,
      [key]: !viewerSettings[key],
    });
  };

  const handleChangeCompColor = (id: string, hex: string) => {
    onChangeViewerSettings({
      ...viewerSettings,
      customColors: {
        ...viewerSettings.customColors,
        [id]: hex,
      },
    });
  };

  const handleResetColors = () => {
    onChangeViewerSettings({
      ...viewerSettings,
      customColors: {},
    });
  };

  const handleQuickPng = async () => {
    if (!svgRef.current) return;
    await exportCrossSectionSvgToPng(
      svgRef.current,
      `${aircraftId}_section_eta_${Math.round(selectedStationEta * 100)}.png`
    );
  };

  const selectedPrimaryComp =
    selectedComponentIds.length === 1
      ? sectionResult.extracted.components.find((c) => c.id === selectedComponentIds[0]) ?? null
      : null;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#0B0F17]">
      {/* Top Analysis Status & Options Bar */}
      <AnalysisStatusPanel
        status={status}
        validationIssues={sectionResult.validationIssues}
        planeMode={planeMode}
        onChangePlaneMode={onChangePlaneMode}
        includeAerodynamicSkins={viewerSettings.includeAerodynamicSkins}
        onToggleIncludeAeroSkins={(val) =>
          onChangeViewerSettings({ ...viewerSettings, includeAerodynamicSkins: val })
        }
        autoRecalculate={autoRecalculate}
        onToggleAutoRecalculate={onToggleAutoRecalculate}
        onRecalculateNow={onRecalculateNow}
        unitSystem={unitSystem}
        metricScale={metricScale}
        onChangeMetricScale={onChangeMetricScale}
        cachedStationCount={cachedStationCount}
        onSelectComponents={onHighlightComponents}
      />

      {/* Spanwise Station Selector & Sub-View Bar */}
      <div className="px-4 py-2 bg-[#0B0F17] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('section')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-medium cursor-pointer ${
              subView === 'section'
                ? 'bg-sky-600 text-white'
                : 'bg-[#151C28] text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>2D Cross-Section &amp; Contributions</span>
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
            <span>Spanwise Analysis (Plotly)</span>
          </button>

          <span className="text-slate-700">|</span>

          {/* Preset Station Buttons */}
          <div className="flex flex-wrap items-center gap-1">
            {PRESET_SPAN_STATIONS.map((p) => {
              const active = Math.abs(selectedStationEta - p.eta) < 0.008;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onChangeStationEta(p.eta)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-mono-tabular cursor-pointer ${
                    active
                      ? 'border-sky-500 bg-sky-950/60 text-sky-200'
                      : 'border-slate-800 bg-[#151C28] text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {p.label} ({Math.round(p.eta * 100)}%)
                </button>
              );
            })}
          </div>
        </div>

        {/* Fine Station Slider & Cross-Workspace Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 bg-[#151C28] border border-slate-800 rounded px-2.5 py-1">
            <span className="text-slate-400 text-[11px]">Station η</span>
            <input
              type="range"
              aria-label="Phase 2 cross-section spanwise station slider"
              min={0.02}
              max={0.98}
              step={0.01}
              value={selectedStationEta}
              onChange={(e) => onChangeStationEta(parseFloat(e.target.value))}
              className="w-32 h-1"
            />
            <span className="font-mono-tabular text-sky-300 w-11 text-right">
              {(selectedStationEta * 100).toFixed(0)}%
            </span>
          </label>

          <button
            type="button"
            onClick={handleQuickPng}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-200 text-[11px] cursor-pointer"
          >
            <Download className="w-3 h-3 text-sky-400" />
            <span>Section PNG</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-600/60 bg-sky-950/40 hover:bg-sky-900/50 text-sky-200 text-[11px] cursor-pointer"
          >
            <span>Reports &amp; CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenModeler}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 text-[11px] cursor-pointer"
          >
            <Box className="w-3 h-3" />
            <span>Edit 3D Wing</span>
          </button>
        </div>
      </div>

      {/* Main 3-Column Engineering Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Layer & Display Controls */}
        <aside
          aria-label="Cross-section layer visibility and styling"
          className="w-60 shrink-0 bg-[#0F1521] border-r border-slate-800 overflow-y-auto p-3 space-y-4 text-xs"
        >
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2">
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>Section Layers</span>
            </div>
            <div className="space-y-1.5 text-[11px]">
              {(
                [
                  ['showAirfoilContour', 'Airfoil OML Contour'],
                  ['showSkins', 'Wing Skins (Upper/Lower/LE/TE)'],
                  ['showSparsAndCaps', 'Spars & Spar Caps'],
                  ['showStringers', 'Longitudinal Stringers'],
                  ['showReinforcements', 'Corner Reinforcements'],
                  ['showTopologyCells', 'Enclosed Cell Regions'],
                  ['showGeometricAxes', 'Geometric Axes (LE Datum)'],
                  ['showCentroids', 'Component Centroids'],
                  ['showCentroidalAxes', 'Overall Centroidal Axes'],
                  ['showPrincipalAxes', 'Principal Axes (I₁ / I₂)'],
                  ['showAnnotations', 'Chord & Box Annotations'],
                ] as Array<[keyof Omit<CrossSectionViewerSettings, 'customColors'>, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-slate-300 hover:text-white cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={viewerSettings[key]}
                    onChange={() => toggleSetting(key)}
                    className="accent-sky-500"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Selected Component Color & Quick Controls */}
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <Palette className="w-3.5 h-3.5 text-amber-400" />
                <span>Component Style</span>
              </div>
              {Object.keys(viewerSettings.customColors).length > 0 && (
                <button
                  type="button"
                  onClick={handleResetColors}
                  className="text-[10px] text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> Reset
                </button>
              )}
            </div>

            {selectedPrimaryComp ? (
              <div className="bg-[#151C28] border border-slate-700 rounded p-2 space-y-2 text-[11px]">
                <div className="font-semibold text-slate-100 truncate">
                  {selectedPrimaryComp.name}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Section Fill Color</span>
                  <input
                    type="color"
                    value={selectedPrimaryComp.colorHex}
                    onChange={(e) => handleChangeCompColor(selectedPrimaryComp.id, e.target.value)}
                    className="w-6 h-5 rounded border border-slate-600 bg-transparent cursor-pointer"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleIsolateComponent(selectedPrimaryComp.id)}
                    className="flex-1 py-1 rounded border border-slate-700 bg-[#0B0F17] hover:border-sky-500 text-slate-200 cursor-pointer"
                  >
                    {isolatedComponentId === selectedPrimaryComp.id ? 'Exit Isolate' : 'Isolate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectComponent(null, false)}
                    className="px-2 py-1 rounded border border-slate-700 bg-[#0B0F17] hover:border-slate-500 text-slate-400 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Click any component in the 2D cross-section or contribution table to highlight, isolate, or customize its color.
              </p>
            )}
          </div>

          {/* Phase 1 Traceability Note */}
          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">{aircraftDesignation}</div>
            <p>
              Section polygons are extracted live from Phase 1 parametric wing geometry (sweep, taper, dihedral, twist, skins, spars, caps, stringers).
            </p>
          </div>
        </aside>

        {/* Center Visualization & Tables */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 gap-3">
          {subView === 'section' ? (
            <>
              <div className="h-[430px] shrink-0">
                <CrossSectionRenderer
                  result={sectionResult}
                  settings={viewerSettings}
                  selectedComponentIds={selectedComponentIds}
                  isolatedComponentId={isolatedComponentId}
                  unitSystem={unitSystem}
                  metricScale={metricScale}
                  onSelectComponent={onSelectComponent}
                  onToggleIsolateComponent={onToggleIsolateComponent}
                  svgRef={svgRef}
                />
              </div>

              <ComponentContributionTable
                contributions={sectionResult.componentContributions}
                selectedComponentIds={selectedComponentIds}
                isolatedComponentId={isolatedComponentId}
                unitSystem={unitSystem}
                metricScale={metricScale}
                onSelectComponent={onSelectComponent}
                onToggleIsolateComponent={onToggleIsolateComponent}
                onChangeComponentColor={handleChangeCompColor}
              />
            </>
          ) : (
            <div className="space-y-3">
              {/* Spanwise Sweep Controls */}
              <div className="bg-[#0F1521] border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2">
                    <span className="text-slate-400">Uniform Stations:</span>
                    <input
                      type="range"
                      min={5}
                      max={35}
                      step={2}
                      value={spanwiseStationCount}
                      onChange={(e) => onChangeSpanwiseStationCount(parseInt(e.target.value, 10))}
                      className="w-28 h-1"
                    />
                    <span className="font-mono-tabular text-sky-300 w-6">
                      {spanwiseStationCount}
                    </span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={2}
                      max={98}
                      value={newStationPct}
                      onChange={(e) => setNewStationPct(e.target.value)}
                      className="w-16 bg-[#151C28] border border-slate-700 rounded px-2 py-0.5 text-slate-100 font-mono-tabular text-[11px]"
                      aria-label="Add custom span station percentage"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pct = parseFloat(newStationPct);
                        if (Number.isFinite(pct) && pct >= 1 && pct <= 99) {
                          onAddUserStationEta(pct / 100);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-slate-200 text-[11px] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add η%
                    </button>
                  </div>

                  {spanwiseUserEtas.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {spanwiseUserEtas.map((uEta) => (
                        <button
                          key={uEta}
                          type="button"
                          onClick={() => onRemoveUserStationEta(uEta)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-950/50 border border-sky-700/60 text-sky-200 text-[10px] font-mono-tabular cursor-pointer"
                          title="Remove custom station"
                        >
                          <span>{(uEta * 100).toFixed(0)}%</span>
                          <Trash2 className="w-2.5 h-2.5 text-rose-400" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <span className="text-[11px] font-mono-tabular text-slate-400">
                  Evaluated {spanwiseResult.stationCount} Span Stations
                </span>
              </div>

              {/* Interactive Plotly Charts */}
              <SpanwisePlots
                spanwise={spanwiseResult}
                selectedEta={selectedStationEta}
                unitSystem={unitSystem}
                metricScale={metricScale}
                onSelectEta={onChangeStationEta}
              />

              {/* Key Reference Stations Summary Table */}
              <div className="bg-[#0F1521] border border-slate-800 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-[#0B0F17] border-b border-slate-800 text-xs font-semibold text-slate-200">
                  Key Spanwise Stations Comparison (Click row to inspect)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#151C28] border-b border-slate-800 text-slate-400">
                        <th className="py-1.5 px-2.5">Station</th>
                        <th className="py-1.5 px-2.5 text-right">η</th>
                        <th className="py-1.5 px-2.5 text-right">Chord</th>
                        <th className="py-1.5 px-2.5 text-right">Area ({fmt.areaUnit})</th>
                        <th className="py-1.5 px-2.5 text-right">Xc ({fmt.coordUnit})</th>
                        <th className="py-1.5 px-2.5 text-right">Ixx ({fmt.inertiaUnit})</th>
                        <th className="py-1.5 px-2.5 text-right">I₁ ({fmt.inertiaUnit})</th>
                        <th className="py-1.5 px-2.5 text-right">θp</th>
                        <th className="py-1.5 px-2.5 text-right">Sxx⁺ ({fmt.modulusUnit})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono-tabular">
                      {spanwiseResult.keyStations.map((st) => {
                        const isCur = Math.abs(st.eta - selectedStationEta) < 0.015;
                        return (
                          <tr
                            key={st.label}
                            onClick={() => onChangeStationEta(st.eta)}
                            className={`cursor-pointer ${
                              isCur ? 'bg-sky-950/45' : 'hover:bg-[#151C28]/70'
                            }`}
                          >
                            <td className="py-1.5 px-2.5 font-sans font-semibold text-slate-200">
                              {st.label}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-sky-300">
                              {(st.eta * 100).toFixed(0)}%
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-300">
                              {fmt.formatLengthM(st.localChordM, 2)}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-100">
                              {st.valid ? fmt.formatAreaM2(st.areaM2) : 'ERR'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-300">
                              {st.valid ? fmt.formatCoordM(st.centroidXM, 1) : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-emerald-300">
                              {st.valid ? fmt.formatInertiaM4(st.ixxM4) : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-amber-300">
                              {st.valid ? fmt.formatInertiaM4(st.i1M4) : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-300">
                              {st.valid ? `${st.principalAngleDeg.toFixed(1)}°` : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-200">
                              {st.valid ? fmt.formatModulusM3(st.sxxPosM3) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Right Engineering Results Panel (Categories A–E + Phase 3 Topology) */}
        <EngineeringResultsPanel
          result={sectionResult}
          unitSystem={unitSystem}
          metricScale={metricScale}
        />
      </div>
    </div>
  );
};
