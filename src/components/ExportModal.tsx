import { Box, FileJson, FileSpreadsheet, FileText, Image as ImageIcon, Info, X } from 'lucide-react';
import React, { useState } from 'react';
import { SectionAnalysisResult, SpanwiseAnalysisResult } from '../types/analysis';
import {
  EngineeringLoadCase,
  Phase3SectionResult,
  Phase3SpanwiseResult,
} from '../types/phase3';
import {
  downloadArrayBufferGLB,
  exportCompleteSectionAnalysisJSON,
  exportComponentContributionsCSV,
  exportComponentDimensionsCSV,
  exportConfigurationJSON,
  exportDataUrlPNG,
  exportEngineeringSectionReport,
  exportPhase3CompleteJSON,
  exportPhase3EngineeringReport,
  exportPhase3LoadCasesJSON,
  exportPhase3MultiCellCSV,
  exportPhase3ShearFlowCSV,
  exportPhase3SpanwiseCSV,
  exportPhase3TorsionCSV,
  exportSectionPropertiesCSV,
  exportSelectedComponentJSON,
  exportSpanwiseAnalysisCSV,
  Phase1ExportPayload,
} from '../utils/exportUtils';
import { SectionMetricScale } from '../utils/sectionUnits';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  payload: Phase1ExportPayload;
  sectionResult?: SectionAnalysisResult;
  spanwiseResult?: SpanwiseAnalysisResult;
  phase3Result?: Phase3SectionResult;
  phase3Spanwise?: Phase3SpanwiseResult;
  activeLoadCase?: EngineeringLoadCase;
  loadCases?: EngineeringLoadCase[];
  metricScale?: SectionMetricScale;
  onCaptureViewportPng: () => string | null;
  onExportSectionPng?: () => Promise<void>;
  onExportPhase3Png?: () => Promise<void>;
  onExportGLB: (selectedComponentId?: string | null) => Promise<ArrayBuffer>;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  payload,
  sectionResult,
  spanwiseResult,
  phase3Result,
  phase3Spanwise,
  activeLoadCase,
  loadCases,
  metricScale = 'engineering',
  onCaptureViewportPng,
  onExportSectionPng,
  onExportPhase3Png,
  onExportGLB,
}) => {
  const [exportingGlb, setExportingGlb] = useState(false);
  if (!open) return null;

  const primarySelectedId =
    payload.selectedComponentIds.length === 1 ? payload.selectedComponentIds[0] : null;
  const primarySelectedComp = primarySelectedId
    ? payload.model.components[primarySelectedId]
    : null;

  const handleExportFullGlb = async () => {
    setExportingGlb(true);
    try {
      const buf = await onExportGLB(null);
      downloadArrayBufferGLB(buf, `${payload.aircraft.id}_wing_assembly.glb`);
    } finally {
      setExportingGlb(false);
    }
  };

  const handleExportSelectedGlb = async () => {
    if (!primarySelectedId) return;
    setExportingGlb(true);
    try {
      const buf = await onExportGLB(primarySelectedId);
      downloadArrayBufferGLB(buf, `${payload.aircraft.id}_${primarySelectedId}.glb`);
    } finally {
      setExportingGlb(false);
    }
  };

  const handleExport3DPng = () => {
    const url = onCaptureViewportPng();
    if (url) {
      exportDataUrlPNG(url, `${payload.aircraft.id}_3d_wing_cad.png`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#0F1521] border border-slate-700 rounded-lg shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-[#0F1521] z-10">
          <h2 id="export-modal-title" className="font-display text-sm font-bold text-slate-100">
            Export Wing CAD Geometry &amp; Section Analysis
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          <div className="bg-sky-950/35 border border-sky-700/45 rounded p-3 flex items-start gap-2.5 text-sky-200">
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Export Phase 1 3D wing-box geometry (.glb, .csv, .json, .png), Phase 2 cross-section geometric properties, or Phase 3 shear flow, shear center &amp; torsion datasets and engineering reports.
            </p>
          </div>

          {/* Phase 1 CAD Exports */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Phase 1 — 3D CAD Geometry Exports
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={exportingGlb}
                onClick={handleExportFullGlb}
                className="flex items-center gap-2.5 p-3 rounded border border-sky-600/60 bg-sky-950/40 hover:bg-sky-900/50 text-left cursor-pointer"
              >
                <Box className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-slate-100">
                    {exportingGlb ? 'Exporting GLB...' : 'Full Wing 3D (.glb)'}
                  </div>
                  <div className="text-[11px] text-slate-400">Binary glTF assembly mesh</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => exportComponentDimensionsCSV(payload)}
                className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-left cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-slate-100">Component Dimensions (CSV)</div>
                  <div className="text-[11px] text-slate-400">
                    {payload.model.orderedComponentIds.length} CAD components &amp; tags
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => exportConfigurationJSON(payload)}
                className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-left cursor-pointer"
              >
                <FileJson className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-slate-100">Wing Parameters (JSON)</div>
                  <div className="text-[11px] text-slate-400">Planform, spars, ribs, stringers</div>
                </div>
              </button>

              <button
                type="button"
                onClick={handleExport3DPng}
                className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-left cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-slate-100">3D Viewport Snapshot (PNG)</div>
                  <div className="text-[11px] text-slate-400">Current Three.js camera view</div>
                </div>
              </button>
            </div>
          </div>

          {/* Phase 2 Cross-Section & Spanwise Analysis Exports */}
          {sectionResult && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-bold tracking-wide text-sky-400">
                PHASE 2 — CROSS-SECTION &amp; SPANWISE ANALYSIS EXPORTS (η ={' '}
                {Math.round(sectionResult.geometrySummary.eta * 100)}%)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    exportSectionPropertiesCSV(
                      sectionResult,
                      payload.aircraft.id,
                      payload.unitSystem,
                      metricScale
                    )
                  }
                  className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-100">Section Properties (CSV)</div>
                    <div className="text-[11px] text-slate-400">Area, Centroid, Ixx/Iyy/Ixy, I1/I2, Moduli</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => exportCompleteSectionAnalysisJSON(sectionResult, payload)}
                  className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-left cursor-pointer"
                >
                  <FileJson className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-100">Complete Section Analysis (JSON)</div>
                    <div className="text-[11px] text-slate-400">Properties + Topology + Components</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportComponentContributionsCSV(sectionResult, payload.aircraft.id)
                  }
                  className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-100">Component Contributions (CSV)</div>
                    <div className="text-[11px] text-slate-400">
                      {sectionResult.componentContributions.length} active components
                    </div>
                  </div>
                </button>

                {spanwiseResult && (
                  <button
                    type="button"
                    onClick={() =>
                      exportSpanwiseAnalysisCSV(spanwiseResult, payload.aircraft.id)
                    }
                    className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-left cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-indigo-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Spanwise Analysis (CSV)</div>
                      <div className="text-[11px] text-slate-400">
                        {spanwiseResult.stationCount} wing span stations
                      </div>
                    </div>
                  </button>
                )}

                {onExportSectionPng && (
                  <button
                    type="button"
                    onClick={() => void onExportSectionPng()}
                    className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-left cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-sky-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Cross-Section 2D Image (PNG)</div>
                      <div className="text-[11px] text-slate-400">High-res 2D section diagram</div>
                    </div>
                  </button>
                )}

                {spanwiseResult && (
                  <button
                    type="button"
                    onClick={() =>
                      exportEngineeringSectionReport(
                        sectionResult,
                        spanwiseResult,
                        payload,
                        metricScale
                      )
                    }
                    className="flex items-center gap-2.5 p-3 rounded border border-emerald-600/60 bg-emerald-950/35 hover:bg-emerald-900/45 text-left cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Engineering Section Report</div>
                      <div className="text-[11px] text-slate-400">Printable HTML report (A–F + Span)</div>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Phase 3 Shear Flow & Torsion Exports */}
          {phase3Result && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-bold tracking-wide text-cyan-400">
                PHASE 3 — SHEAR FLOW, SHEAR CENTER &amp; TORSION EXPORTS (η ={' '}
                {Math.round(phase3Result.eta * 100)}%)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => exportPhase3ShearFlowCSV(phase3Result, payload.aircraft.id)}
                  className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-100">Shear Flow Results (CSV)</div>
                    <div className="text-[11px] text-slate-400">
                      {phase3Result.walls.length} walls (q_open, q_flex, q_T, τ)
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportPhase3TorsionCSV(
                      phase3Result,
                      phase3Spanwise?.tipTwistDeg ?? phase3Result.accumulatedTwistAtStationDeg,
                      payload.aircraft.id
                    )
                  }
                  className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-100">Torsion &amp; Twist Summary (CSV)</div>
                    <div className="text-[11px] text-slate-400">J, GJ, dθ/dy, θ, SC, equilibrium</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => exportPhase3MultiCellCSV(phase3Result, payload.aircraft.id)}
                  className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-100">Multi-Cell Torsion Split (CSV)</div>
                    <div className="text-[11px] text-slate-400">
                      {phase3Result.torsion.cells.length} closed cells (A_m, q₀, T_m)
                    </div>
                  </div>
                </button>

                {phase3Spanwise && (
                  <button
                    type="button"
                    onClick={() => exportPhase3SpanwiseCSV(phase3Spanwise, payload.aircraft.id)}
                    className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-indigo-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Spanwise Torsion Sweep (CSV)</div>
                      <div className="text-[11px] text-slate-400">
                        {phase3Spanwise.stations.length} stations (J, SC, dθ/dy, θ)
                      </div>
                    </div>
                  </button>
                )}

                {phase3Spanwise && activeLoadCase && (
                  <button
                    type="button"
                    onClick={() =>
                      exportPhase3CompleteJSON(
                        phase3Result,
                        phase3Spanwise,
                        activeLoadCase,
                        payload
                      )
                    }
                    className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                  >
                    <FileJson className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Complete Phase 3 Analysis (JSON)</div>
                      <div className="text-[11px] text-slate-400">Section + spanwise + load case</div>
                    </div>
                  </button>
                )}

                {loadCases && (
                  <button
                    type="button"
                    onClick={() => exportPhase3LoadCasesJSON(loadCases, payload.aircraft.id)}
                    className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                  >
                    <FileJson className="w-4 h-4 text-amber-300 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Load Cases Dataset (JSON)</div>
                      <div className="text-[11px] text-slate-400">
                        {loadCases.length} user &amp; preset load cases
                      </div>
                    </div>
                  </button>
                )}

                {onExportPhase3Png && (
                  <button
                    type="button"
                    onClick={() => void onExportPhase3Png()}
                    className="flex items-center gap-2.5 p-3 rounded border border-slate-700 bg-[#151C28] hover:border-cyan-500 text-left cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Shear Flow Diagram (PNG)</div>
                      <div className="text-[11px] text-slate-400">High-res 2D shear &amp; stress map</div>
                    </div>
                  </button>
                )}

                {phase3Spanwise && activeLoadCase && (
                  <button
                    type="button"
                    onClick={() =>
                      exportPhase3EngineeringReport(
                        phase3Result,
                        phase3Spanwise,
                        activeLoadCase,
                        payload
                      )
                    }
                    className="flex items-center gap-2.5 p-3 rounded border border-cyan-600/60 bg-cyan-950/35 hover:bg-cyan-900/45 text-left cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-100">Phase 3 Engineering Report</div>
                      <div className="text-[11px] text-slate-400">Printable HTML (Shear + Torsion)</div>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {primarySelectedComp && (
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="text-[11px] text-slate-300 font-medium">
                Selected Component: <span className="text-sky-300">{primarySelectedComp.name}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exportingGlb}
                  onClick={handleExportSelectedGlb}
                  className="py-2 px-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-slate-200 font-medium cursor-pointer"
                >
                  Export Selected (.glb)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportSelectedComponentJSON(primarySelectedComp, payload.aircraft.id)
                  }
                  className="py-2 px-3 rounded border border-slate-700 bg-[#151C28] hover:border-sky-500 text-slate-200 font-medium cursor-pointer"
                >
                  Export Selected (.json)
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-800/80 text-[11px] text-slate-400 flex items-center justify-between">
            <span>Owner &amp; Developer</span>
            <span className="text-slate-200 font-medium">Eng. Yosef Hosny Saad</span>
          </div>
        </div>
      </div>
    </div>
  );
};
