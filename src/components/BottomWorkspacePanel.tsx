import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Ruler,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { SectionAnalysisResult } from '../types/analysis';
import {
  CrossSectionGeometryData,
  UnitSystem,
  ValidationIssue,
  WingGeometryModel,
} from '../types/engineering';
import { getSectionUnitFormatter, SectionMetricScale } from '../utils/sectionUnits';
import { getUnitConverters } from '../utils/units';

interface CrossSectionViewerProps {
  section: CrossSectionGeometryData;
  sectionResult?: SectionAnalysisResult;
  unitSystem: UnitSystem;
  metricScale?: SectionMetricScale;
  onChangeStationEta: (eta: number) => void;
  onOpenSectionAnalyzer?: () => void;
  fullScreen?: boolean;
}

export const CrossSectionInspectionView: React.FC<CrossSectionViewerProps> = ({
  section,
  sectionResult,
  unitSystem,
  metricScale = 'engineering',
  onChangeStationEta,
  onOpenSectionAnalyzer,
  fullScreen = false,
}) => {
  const u = getUnitConverters(unitSystem);
  const sFmt = getSectionUnitFormatter(unitSystem, metricScale);

  // Build normalized SVG coordinates from airfoilProfile
  const svgWidth = 640;
  const svgHeight = 200;
  const padX = 36;
  const usableW = svgWidth - padX * 2;
  const scale = usableW / Math.max(0.2, section.localChordM);
  const centerY = svgHeight / 2;

  const toX = (zM: number) => padX + zM * scale;
  const toY = (yM: number) => centerY - yM * scale;

  const upperPath = section.airfoilProfile
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.zM).toFixed(1)} ${toY(p.yUpperM).toFixed(1)}`)
    .join(' ');
  const lowerPathReversed = [...section.airfoilProfile]
    .reverse()
    .map((p) => `L ${toX(p.zM).toFixed(1)} ${toY(p.yLowerM).toFixed(1)}`)
    .join(' ');
  const closedAirfoilPath = `${upperPath} ${lowerPathReversed} Z`;

  // Nearest upper/lower airfoil height at any x/c
  const interpolateAirfoilAt = (xc: number) => {
    let best = section.airfoilProfile[0];
    let minDiff = Infinity;
    for (const pt of section.airfoilProfile) {
      const d = Math.abs(pt.xc - xc);
      if (d < minDiff) {
        minDiff = d;
        best = pt;
      }
    }
    return best;
  };

  const frontPt = interpolateAirfoilAt(section.frontSparChordFrac);
  const rearPt = interpolateAirfoilAt(section.rearSparChordFrac);
  const midPt =
    section.intermediateSparChordFrac !== null
      ? interpolateAirfoilAt(section.intermediateSparChordFrac)
      : null;

  return (
    <div className={fullScreen ? 'flex-1 overflow-y-auto p-6 bg-[#0B0F17]' : 'p-2.5 space-y-2'}>
      <div className={fullScreen ? 'max-w-6xl mx-auto space-y-5' : 'space-y-2'}>
        {/* Header & Station Slider */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xs font-semibold text-slate-100">
              Wing Cross-Section Geometric Inspection — Station η = {(section.eta * 100).toFixed(0)}%
            </h2>
            {fullScreen && (
              <p className="text-[11px] text-slate-400">
                Purely geometric CAD slice showing airfoil contour, upper/lower skins, spar webs &amp; caps, longitudinal stringers, and rib intersections.
              </p>
            )}
          </div>
          <label className="flex items-center gap-2 text-[11px] bg-[#151C28] border border-slate-800 rounded px-2.5 py-1">
            <span className="text-slate-400">Span Station η</span>
            <input
              type="range"
              aria-label="Cross-section span station slider"
              min={0}
              max={1}
              step={0.01}
              value={section.eta}
              onChange={(e) => onChangeStationEta(parseFloat(e.target.value))}
              className="w-32 h-1"
            />
            <span className="font-mono-tabular text-sky-300 w-10 text-right">
              {(section.eta * 100).toFixed(0)}%
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* 2D SVG CAD Section */}
          <div className="lg:col-span-6 bg-[#080C14] border border-slate-800 rounded-lg p-2">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className={`w-full h-auto ${fullScreen ? 'max-h-[260px]' : 'max-h-[168px]'}`}
              role="img"
              aria-label={`Wing cross section at ${(section.eta * 100).toFixed(0)} percent span`}
            >
              {/* Chord Reference Line */}
              <line
                x1={padX - 12}
                y1={centerY}
                x2={svgWidth - padX + 12}
                y2={centerY}
                stroke="#1e293b"
                strokeDasharray="4 4"
                strokeWidth="1"
              />

              {/* Wing Box Interior Shading */}
              <polygon
                points={`${toX(frontPt.zM)},${toY(frontPt.yUpperM)} ${toX(rearPt.zM)},${toY(rearPt.yUpperM)} ${toX(rearPt.zM)},${toY(rearPt.yLowerM)} ${toX(frontPt.zM)},${toY(frontPt.yLowerM)}`}
                fill={section.intersectsRib ? 'rgba(56, 189, 248, 0.14)' : 'rgba(148, 163, 184, 0.08)'}
              />

              {/* Closed Airfoil Outer Contour */}
              <path
                d={closedAirfoilPath}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2.2"
              />

              {/* Front Spar Web + Caps */}
              <line
                x1={toX(frontPt.zM)}
                y1={toY(frontPt.yUpperM)}
                x2={toX(frontPt.zM)}
                y2={toY(frontPt.yLowerM)}
                stroke="#f59e0b"
                strokeWidth="3.5"
              />
              <rect
                x={toX(frontPt.zM) - 6}
                y={toY(frontPt.yUpperM) - 2}
                width={12}
                height={4}
                fill="#fbbf24"
              />
              <rect
                x={toX(frontPt.zM) - 6}
                y={toY(frontPt.yLowerM) - 2}
                width={12}
                height={4}
                fill="#fbbf24"
              />

              {/* Rear Spar Web + Caps */}
              <line
                x1={toX(rearPt.zM)}
                y1={toY(rearPt.yUpperM)}
                x2={toX(rearPt.zM)}
                y2={toY(rearPt.yLowerM)}
                stroke="#f59e0b"
                strokeWidth="3.5"
              />
              <rect
                x={toX(rearPt.zM) - 6}
                y={toY(rearPt.yUpperM) - 2}
                width={12}
                height={4}
                fill="#fbbf24"
              />
              <rect
                x={toX(rearPt.zM) - 6}
                y={toY(rearPt.yLowerM) - 2}
                width={12}
                height={4}
                fill="#fbbf24"
              />

              {/* Optional Intermediate Spar */}
              {midPt && (
                <line
                  x1={toX(midPt.zM)}
                  y1={toY(midPt.yUpperM)}
                  x2={toX(midPt.zM)}
                  y2={toY(midPt.yLowerM)}
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeDasharray="3 2"
                />
              )}

              {/* Upper Stringers */}
              {section.upperStringerPositionsXc.map((xc, idx) => {
                const pt = interpolateAirfoilAt(xc);
                return (
                  <rect
                    key={`u-${idx}`}
                    x={toX(pt.zM) - 2}
                    y={toY(pt.yUpperM) + 1}
                    width={4}
                    height={6}
                    fill="#38bdf8"
                  />
                );
              })}

              {/* Lower Stringers */}
              {section.lowerStringerPositionsXc.map((xc, idx) => {
                const pt = interpolateAirfoilAt(xc);
                return (
                  <rect
                    key={`l-${idx}`}
                    x={toX(pt.zM) - 2}
                    y={toY(pt.yLowerM) - 7}
                    width={4}
                    height={6}
                    fill="#38bdf8"
                  />
                );
              })}

              {/* Labels: LE/TE along bottom, Spars along top */}
              <text x={padX} y={svgHeight - 8} fill="#94a3b8" fontSize="11" fontFamily="monospace">
                LE (0% c)
              </text>
              <text
                x={toX(frontPt.zM)}
                y={18}
                fill="#fbbf24"
                fontSize="11"
                textAnchor="middle"
                fontFamily="monospace"
              >
                Front Spar ({(section.frontSparChordFrac * 100).toFixed(0)}%)
              </text>
              <text
                x={toX(rearPt.zM)}
                y={18}
                fill="#fbbf24"
                fontSize="11"
                textAnchor="middle"
                fontFamily="monospace"
              >
                Rear Spar ({(section.rearSparChordFrac * 100).toFixed(0)}%)
              </text>
              <text
                x={svgWidth - padX}
                y={svgHeight - 8}
                fill="#94a3b8"
                fontSize="11"
                textAnchor="end"
                fontFamily="monospace"
              >
                TE (100% c)
              </text>
            </svg>
          </div>

          {/* Purely Geometric Measurements Grid */}
          <div className="lg:col-span-6 grid grid-cols-2 gap-1.5 text-[11px] font-mono-tabular">
            <DimCard
              label="Spanwise Station (y)"
              value={`${u.convertLength(section.yM).toFixed(2)} ${u.lengthLabel}`}
            />
            <DimCard
              label="Local Chord (c)"
              value={`${u.convertLength(section.localChordM).toFixed(2)} ${u.lengthLabel}`}
            />
            <DimCard
              label="Airfoil Thickness"
              value={`${u.convertLength(section.localThicknessM).toFixed(3)} ${u.lengthLabel} (${section.thicknessToChordPct.toFixed(1)}%)`}
            />
            <DimCard
              label="Wing Box Width"
              value={`${u.convertLength(section.wingBoxWidthM).toFixed(2)} ${u.lengthLabel}`}
            />
            <DimCard
              label="Front / Rear Spar H"
              value={`${u.convertLength(section.frontSparHeightM).toFixed(2)} / ${u.convertLength(section.rearSparHeightM).toFixed(2)} ${u.lengthLabel}`}
            />
            <DimCard
              label="Skin Thick (Up/Lo)"
              value={`${u.convertSmallLengthMm(section.upperSkinThicknessMm).toFixed(1)} / ${u.convertSmallLengthMm(section.lowerSkinThicknessMm).toFixed(1)} ${u.smallLengthLabel}`}
            />
            <DimCard
              label="Spar Web / Cap Thick"
              value={`${u.convertSmallLengthMm(section.sparWebThicknessMm).toFixed(1)} / ${u.convertSmallLengthMm(section.upperCapThicknessMm).toFixed(1)} ${u.smallLengthLabel}`}
            />
            <DimCard
              label="Nearest Rib Station"
              value={
                section.nearestRib
                  ? `${section.nearestRib.id} (${(section.nearestRib.eta * 100).toFixed(0)}%${section.intersectsRib ? ' · Cut' : ''})`
                  : 'None'
              }
            />
          </div>
        </div>

        {sectionResult && (
          <div className="bg-[#151C28] border border-slate-800 rounded px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-sans font-semibold text-sky-300">Phase 2 Section Properties:</span>
              <span>
                A ={' '}
                <strong className="text-slate-100">
                  {sectionResult.valid ? sFmt.formatAreaM2(sectionResult.geometrySummary.totalAreaM2) : 'ERR'}
                </strong>
              </span>
              <span>
                CG ={' '}
                <strong className="text-slate-100">
                  {sectionResult.valid
                    ? `(${sFmt.formatCoordM(sectionResult.centroid.xM, 0)}, ${sFmt.formatCoordM(sectionResult.centroid.yM, 1)})`
                    : '—'}
                </strong>
              </span>
              <span>
                Ixx ={' '}
                <strong className="text-emerald-300">
                  {sectionResult.valid ? sFmt.formatInertiaM4(sectionResult.secondMoments.ixxM4) : '—'}
                </strong>
              </span>
              <span>
                I₁/I₂ ={' '}
                <strong className="text-amber-300">
                  {sectionResult.valid
                    ? `${sFmt.formatInertiaM4(sectionResult.principal.i1M4)} / ${sFmt.formatInertiaM4(sectionResult.principal.i2M4)}`
                    : '—'}
                </strong>
              </span>
              <span>
                θp ={' '}
                <strong className="text-slate-200">
                  {sectionResult.valid ? `${sectionResult.principal.principalAngleDeg.toFixed(1)}°` : '—'}
                </strong>
              </span>
            </div>
            {onOpenSectionAnalyzer && (
              <button
                type="button"
                onClick={onOpenSectionAnalyzer}
                className="font-sans px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-medium cursor-pointer"
              >
                Open Full Section Analyzer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface BottomWorkspacePanelProps {
  section: CrossSectionGeometryData;
  sectionResult?: SectionAnalysisResult;
  validationIssues: ValidationIssue[];
  model: WingGeometryModel;
  unitSystem: UnitSystem;
  metricScale?: SectionMetricScale;
  activeSubTab: 'cross-section' | 'validation' | 'schedule';
  onChangeSubTab: (tab: 'cross-section' | 'validation' | 'schedule') => void;
  onChangeStationEta: (eta: number) => void;
  onHighlightComponents: (ids: string[]) => void;
  onOpenSectionAnalyzer?: () => void;
}

export const BottomWorkspacePanel: React.FC<BottomWorkspacePanelProps> = ({
  section,
  sectionResult,
  validationIssues,
  model,
  unitSystem,
  metricScale = 'engineering',
  activeSubTab,
  onChangeSubTab,
  onChangeStationEta,
  onHighlightComponents,
  onOpenSectionAnalyzer,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [scheduleFilter, setScheduleFilter] = useState('');
  const u = getUnitConverters(unitSystem);

  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;

  const filteredIds = useMemo(() => {
    const q = scheduleFilter.trim().toLowerCase();
    return model.orderedComponentIds.filter((id) => {
      if (!q) return true;
      const c = model.components[id];
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.componentType.toLowerCase().includes(q)
      );
    });
  }, [model, scheduleFilter]);

  return (
    <section
      aria-label="Cross-Section Inspection, Geometry Validation, and Component Schedule"
      className="shrink-0 bg-[#0F1521] border-t border-slate-800 flex flex-col"
    >
      {/* Header Bar */}
      <div className="px-4 py-1.5 bg-[#0B0F17] border-b border-slate-800 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCollapsed(false);
              onChangeSubTab('cross-section');
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              !collapsed && activeSubTab === 'cross-section'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cross-Section Geometry</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCollapsed(false);
              onChangeSubTab('validation');
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              !collapsed && activeSubTab === 'validation'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Geometry Validation ({errorCount} err · {warningCount} warn)
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCollapsed(false);
              onChangeSubTab('schedule');
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              !collapsed && activeSubTab === 'schedule'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Component Schedule ({model.orderedComponentIds.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? 'Expand bottom CAD panel' : 'Collapse bottom CAD panel'}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Expand</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="h-[262px] overflow-y-auto">
          {activeSubTab === 'cross-section' && (
            <CrossSectionInspectionView
              section={section}
              sectionResult={sectionResult}
              unitSystem={unitSystem}
              metricScale={metricScale}
              onChangeStationEta={onChangeStationEta}
              onOpenSectionAnalyzer={onOpenSectionAnalyzer}
            />
          )}

          {activeSubTab === 'validation' && (
            <div className="p-3 space-y-2 text-xs">
              {validationIssues.map((issue) => {
                const icon =
                  issue.severity === 'error' ? (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                  ) : issue.severity === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  );
                const borderCls =
                  issue.severity === 'error'
                    ? 'border-rose-700/60 bg-rose-950/25'
                    : issue.severity === 'warning'
                    ? 'border-amber-700/50 bg-amber-950/20'
                    : 'border-slate-800 bg-[#151C28]';

                return (
                  <div
                    key={issue.id}
                    className={`rounded border p-2.5 flex items-start justify-between gap-3 ${borderCls}`}
                  >
                    <div className="flex items-start gap-2.5">
                      {icon}
                      <div>
                        <div className="font-semibold text-slate-100">
                          [{issue.category}] {issue.title}
                        </div>
                        <p className="text-[11px] text-slate-300 mt-0.5">{issue.message}</p>
                      </div>
                    </div>
                    {issue.affectedComponentIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onHighlightComponents(issue.affectedComponentIds)}
                        className="px-2 py-1 rounded border border-slate-700 bg-[#0B0F17] hover:border-sky-500 text-[11px] text-sky-300 whitespace-nowrap cursor-pointer"
                      >
                        Select Affected
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeSubTab === 'schedule' && (
            <div className="p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="search"
                  placeholder="Filter schedule by name, id, or type..."
                  value={scheduleFilter}
                  onChange={(e) => setScheduleFilter(e.target.value)}
                  className="w-72 bg-[#151C28] border border-slate-700 rounded px-2.5 py-1 text-slate-100 text-[11px]"
                />
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  Showing {filteredIds.length} of {model.orderedComponentIds.length} CAD entities
                </span>
              </div>
              <div className="border border-slate-800 rounded overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#151C28] border-b border-slate-800 text-slate-400">
                      <th className="py-1.5 px-2.5">Name</th>
                      <th className="py-1.5 px-2.5">Type</th>
                      <th className="py-1.5 px-2.5">Span Range</th>
                      <th className="py-1.5 px-2.5">Thickness</th>
                      <th className="py-1.5 px-2.5">Material Ref</th>
                      <th className="py-1.5 px-2.5">Phase 2 Tag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredIds.map((id) => {
                      const c = model.components[id];
                      return (
                        <tr
                          key={id}
                          onClick={() => onHighlightComponents([id])}
                          className="hover:bg-[#151C28]/70 cursor-pointer"
                        >
                          <td className="py-1.5 px-2.5 font-medium text-slate-200">{c.name}</td>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-slate-400">
                            {c.componentType}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-slate-300">
                            {(c.spanwiseLocation.startEta * 100).toFixed(0)}% →{' '}
                            {(c.spanwiseLocation.endEta * 100).toFixed(0)}%
                          </td>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-slate-300">
                            {c.thicknessMm !== null
                              ? `${u.convertSmallLengthMm(c.thicknessMm).toFixed(1)} ${u.smallLengthLabel}`
                              : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-slate-400">
                            {c.materialRef}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-sky-400">
                            {c.futurePhase2Ready.meshRegionTag}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const DimCard: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="bg-[#151C28] border border-slate-800 rounded px-2 py-1">
    <div className="text-[10px] text-slate-400 font-sans truncate">{label}</div>
    <div className="text-[11px] font-semibold text-slate-100 truncate">{value}</div>
  </div>
);
