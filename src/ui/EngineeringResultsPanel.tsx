import { Compass, Info, Layers, ShieldAlert } from 'lucide-react';
import React from 'react';
import { SectionAnalysisResult } from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import { getSectionUnitFormatter, SectionMetricScale } from '../utils/sectionUnits';

interface EngineeringResultsPanelProps {
  result: SectionAnalysisResult;
  unitSystem: UnitSystem;
  metricScale: SectionMetricScale;
}

const MetricRow: React.FC<{ label: string; value: string; accent?: string }> = ({
  label,
  value,
  accent = 'text-slate-100',
}) => (
  <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-800/60 last:border-b-0 text-[11px]">
    <span className="text-slate-400">{label}</span>
    <span className={`font-mono-tabular font-semibold text-right ${accent}`}>{value}</span>
  </div>
);

export const EngineeringResultsPanel: React.FC<EngineeringResultsPanelProps> = ({
  result,
  unitSystem,
  metricScale,
}) => {
  const fmt = getSectionUnitFormatter(unitSystem, metricScale);
  const valid = result.valid;
  const na = '—';

  const chordPctXc =
    valid && result.geometrySummary.effectivePlaneChordM > 0
      ? `${((result.centroid.xM / result.geometrySummary.effectivePlaneChordM) * 100).toFixed(1)}% c`
      : na;

  return (
    <aside
      aria-label="Engineering Section Properties Results"
      className="w-80 shrink-0 bg-[#0F1521] border-l border-slate-800 flex flex-col min-h-0 overflow-y-auto p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-200 whitespace-nowrap">
          Section Properties (A–E)
        </h2>
        <span className="text-[10px] font-mono-tabular text-sky-400 whitespace-nowrap">
          {unitSystem === 'SI'
            ? metricScale === 'engineering'
              ? 'mm · cm² · cm⁴'
              : 'm · m² · m⁴'
            : 'in · in² · in⁴'}
        </span>
      </div>

      {!valid && (
        <div className="rounded border border-rose-700/70 bg-rose-950/35 p-2.5 flex items-start gap-2 text-[11px] text-rose-200">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>
            Invalid section geometry detected. Section properties are withheld until errors are resolved.
          </span>
        </div>
      )}

      {/* A. Section Geometry */}
      <div className="bg-[#151C28] border border-slate-800 rounded-md p-2.5">
        <div className="text-[11px] font-semibold text-sky-300 mb-1.5">
          A. Section Geometry
        </div>
        <MetricRow
          label="Spanwise Station (η / y)"
          value={`${(result.geometrySummary.eta * 100).toFixed(1)}% · ${fmt.formatLengthM(result.geometrySummary.yM)}`}
        />
        <MetricRow
          label="Streamwise Chord (c)"
          value={fmt.formatLengthM(result.geometrySummary.localChordM, 3)}
        />
        <MetricRow
          label="Effective Plane Chord"
          value={fmt.formatLengthM(result.geometrySummary.effectivePlaneChordM, 3)}
        />
        <MetricRow
          label="Total Structural Area (A)"
          value={valid ? fmt.formatAreaM2(result.geometrySummary.totalAreaM2) : na}
          accent="text-sky-300"
        />
        <MetricRow
          label="Active Components"
          value={String(result.geometrySummary.componentCount)}
        />
        <MetricRow
          label="Enclosed Cells"
          value={String(result.geometrySummary.enclosedCellCount)}
        />
        <MetricRow
          label="Nearest Rib"
          value={
            result.extracted.nearestRibId
              ? `${result.extracted.nearestRibId}${result.extracted.intersectsRib ? ' (Intersect)' : ''}`
              : 'None'
          }
        />
      </div>

      {/* B. Centroid */}
      <div className="bg-[#151C28] border border-slate-800 rounded-md p-2.5">
        <div className="text-[11px] font-semibold text-sky-300 mb-1.5">
          B. Overall Centroid
        </div>
        <MetricRow
          label="Centroid Xc (aft of LE)"
          value={valid ? fmt.formatCoordM(result.centroid.xM, 1) : na}
        />
        <MetricRow label="Chordwise Fraction (Xc / c)" value={chordPctXc} />
        <MetricRow
          label="Centroid Yc (above chord)"
          value={valid ? fmt.formatCoordM(result.centroid.yM, 2) : na}
        />
      </div>

      {/* C. Second Moments of Area */}
      <div className="bg-[#151C28] border border-slate-800 rounded-md p-2.5">
        <div className="text-[11px] font-semibold text-sky-300 mb-1.5">
          C. Second Moments of Area (Centroidal)
        </div>
        <MetricRow
          label="Ixx (bending about Xc)"
          value={valid ? fmt.formatInertiaM4(result.secondMoments.ixxM4) : na}
          accent="text-emerald-300"
        />
        <MetricRow
          label="Iyy (bending about Yc)"
          value={valid ? fmt.formatInertiaM4(result.secondMoments.iyyM4) : na}
        />
        <MetricRow
          label="Ixy (product of inertia)"
          value={valid ? fmt.formatInertiaM4(result.secondMoments.ixyM4) : na}
        />
      </div>

      {/* D. Principal Properties */}
      <div className="bg-[#151C28] border border-slate-800 rounded-md p-2.5">
        <div className="text-[11px] font-semibold text-amber-300 mb-1.5">
          D. Principal Properties
        </div>
        <MetricRow
          label="Major Principal Moment (I₁)"
          value={valid ? fmt.formatInertiaM4(result.principal.i1M4) : na}
          accent="text-amber-300"
        />
        <MetricRow
          label="Minor Principal Moment (I₂)"
          value={valid ? fmt.formatInertiaM4(result.principal.i2M4) : na}
        />
        <MetricRow
          label="Principal Axis Angle (θp)"
          value={valid ? `${result.principal.principalAngleDeg.toFixed(2)}°` : na}
        />
        <MetricRow
          label="Minor Axis Angle (θp + 90°)"
          value={valid ? `${result.principal.minorAxisAngleDeg.toFixed(2)}°` : na}
        />
      </div>

      {/* E. Section Modulus */}
      <div className="bg-[#151C28] border border-slate-800 rounded-md p-2.5">
        <div className="text-[11px] font-semibold text-sky-300 mb-1.5">
          E. Elastic Section Modulus
        </div>
        <MetricRow
          label="Sxx⁺ (Upper Fiber, Ixx / y⁺)"
          value={valid ? fmt.formatModulusM3(result.sectionModulus.sxxPosM3) : na}
        />
        <MetricRow
          label="Sxx⁻ (Lower Fiber, Ixx / |y⁻|)"
          value={valid ? fmt.formatModulusM3(result.sectionModulus.sxxNegM3) : na}
        />
        <MetricRow
          label="Syy⁺ (Aft Fiber, Iyy / x⁺)"
          value={valid ? fmt.formatModulusM3(result.sectionModulus.syyPosM3) : na}
        />
        <MetricRow
          label="Syy⁻ (Forward Fiber, Iyy / |x⁻|)"
          value={valid ? fmt.formatModulusM3(result.sectionModulus.syyNegM3) : na}
        />
        <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 grid grid-cols-2 gap-1 text-[10px] font-mono-tabular text-slate-400">
          <span>y⁺: {valid ? fmt.formatCoordM(result.sectionModulus.yMaxM, 1) : na}</span>
          <span>y⁻: {valid ? fmt.formatCoordM(result.sectionModulus.yMinM, 1) : na}</span>
        </div>
      </div>

      {/* Phase 3 Shear-Center Geometric & Topology Framework */}
      <div className="bg-[#151C28] border border-slate-800 rounded-md p-2.5 space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-300">
          <Layers className="w-3.5 h-3.5" />
          <span>Phase 3 Topology Readiness</span>
        </div>
        <MetricRow
          label="Wall Nodes / Segments"
          value={`${result.topology.nodes.length} nodes · ${result.topology.walls.length} walls`}
        />
        <MetricRow
          label="Closed Cells / Open Walls"
          value={`${result.topology.closedCells.length} closed · ${result.topology.openWallIds.length} open`}
        />
        <MetricRow
          label="Total Enclosed Area"
          value={fmt.formatAreaM2(result.topology.totalEnclosedAreaM2)}
        />
        {result.topology.closedCells.map((cell) => (
          <div
            key={cell.id}
            className="text-[10px] font-mono-tabular text-slate-400 flex items-center justify-between"
          >
            <span>{cell.name}</span>
            <span>{fmt.formatAreaM2(cell.enclosedAreaM2)}</span>
          </div>
        ))}
        <div className="mt-1 p-1.5 rounded bg-indigo-950/35 border border-indigo-800/50 text-[10px] text-indigo-200 flex items-start gap-1.5">
          <Info className="w-3 h-3 text-indigo-400 shrink-0 mt-0.5" />
          <span>
            Geometric topology prepared only. Shear flow &amp; shear-center solver reserved for Phase 3.
          </span>
        </div>
      </div>

      {/* Coordinate Convention Summary */}
      <div className="bg-[#0B0F17] border border-slate-800 rounded p-2.5 text-[10px] text-slate-400 space-y-1">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <Compass className="w-3 h-3 text-sky-400" />
          <span>Coordinate Reference</span>
        </div>
        <p>{result.coordinateSystem.originDescription}</p>
        <p>{result.coordinateSystem.xAxisDescription}</p>
        <p>{result.coordinateSystem.yAxisDescription}</p>
        <p className="font-mono-tabular text-slate-500">
          Sweep Λ={result.coordinateSystem.sweepAngleDeg.toFixed(1)}° · Twist θ={result.coordinateSystem.twistDeg.toFixed(2)}° · cos(Λ) factor={result.coordinateSystem.cosSweepFactor.toFixed(3)}
        </p>
      </div>
    </aside>
  );
};
