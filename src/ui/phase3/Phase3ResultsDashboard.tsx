import { CheckCircle2, XCircle } from 'lucide-react';
import React from 'react';
import { UnitSystem } from '../../types/engineering';
import { Phase3SectionResult } from '../../types/phase3';

interface Phase3ResultsDashboardProps {
  result: Phase3SectionResult;
  tipTwistDeg: number;
  unitSystem: UnitSystem;
}

export const Phase3ResultsDashboard: React.FC<Phase3ResultsDashboardProps> = ({
  result,
  tipTwistDeg,
  unitSystem,
}) => {
  const isImp = unitSystem === 'IMPERIAL';

  const fmtForce = (n: number) =>
    isImp ? `${(n * 0.000224809).toFixed(2)} kips` : `${(n / 1000).toFixed(2)} kN`;

  const fmtTorque = (nm: number) =>
    isImp ? `${(nm * 0.000737562).toFixed(2)} kip·ft` : `${(nm / 1000).toFixed(2)} kN·m`;

  const fmtCoord = (m: number) =>
    isImp ? `${(m * 39.3701).toFixed(2)} in` : `${m.toFixed(4)} m`;

  const fmtFlow = (npm: number) =>
    isImp ? `${(npm * 0.00571015).toFixed(2)} lbf/in` : `${(npm / 1000).toFixed(2)} kN/m`;

  const fmtStress = (mpa: number) =>
    isImp ? `${(mpa * 0.145038).toFixed(2)} ksi` : `${mpa.toFixed(2)} MPa`;

  const fmtJ = (m4: number) =>
    isImp
      ? `${(m4 * 2402509.61).toFixed(2)} in⁴`
      : `${(m4 * 1e4).toFixed(3)} ×10⁻⁴ m⁴`;

  const fmtGJ = (nm2: number) =>
    isImp
      ? `${(nm2 * 348.5999).toExponential(3)} lbf·in²`
      : `${(nm2 / 1e6).toFixed(2)} MN·m²`;

  const row = (label: string, val: string, accent = 'text-slate-100') => (
    <div className="flex items-center justify-between gap-2 py-0.5 text-[11px]">
      <span className="text-slate-400 truncate">{label}</span>
      <span className={`font-mono-tabular font-medium shrink-0 ${accent}`}>{val}</span>
    </div>
  );

  const totalEnclosedAreaM2 = result.torsion.cells.reduce(
    (sum, c) => sum + c.enclosedAreaM2,
    0
  );

  return (
    <div className="space-y-3 text-xs">
      {/* Section A: Load & Coordinate Summary */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
          A. Load &amp; Transform Summary
        </div>
        {row('Resolved Vy (Vertical)', fmtForce(result.resolvedLoads.vyN))}
        {row('Resolved Vz (Chordwise)', fmtForce(result.resolvedLoads.vzN))}
        {row('Applied T (about origin)', fmtTorque(result.resolvedLoads.appliedTorqueNm))}
        {row(
          'Bending (Mx, My)',
          `${fmtTorque(result.resolvedLoads.mxNm)}, ${fmtTorque(result.resolvedLoads.myNm)}`
        )}
        {row(
          'Equiv. Torque T_sc (about SC)',
          fmtTorque(result.resolvedLoads.torqueAboutShearCenterNm),
          'text-sky-300'
        )}
      </section>

      {/* Section B: Shear Center Results */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
          B. Shear Center Location
        </div>
        {row('X_sc (aft from LE)', fmtCoord(result.shearCenter.xScM), 'text-cyan-300')}
        {row('Y_sc (above chord)', fmtCoord(result.shearCenter.yScM), 'text-cyan-300')}
        {row('Chordwise % (x_sc / c)', `${result.shearCenter.chordwisePct.toFixed(2)} %`)}
        {row(
          'Offset from CG (ex, ey)',
          `${fmtCoord(result.shearCenter.offsetFromCentroidXM)}, ${fmtCoord(result.shearCenter.offsetFromCentroidYM)}`
        )}
        {row('|CG → SC| Distance', fmtCoord(result.shearCenter.distanceFromCentroidM))}
      </section>

      {/* Section C: Shear Flow Results */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
          C. Shear Flow Results
        </div>
        {row('Max Shear Flow q_max', fmtFlow(result.stressSummary.maxSignedShearFlowNm))}
        {row('Min Shear Flow q_min', fmtFlow(result.stressSummary.minSignedShearFlowNm))}
        {row('Peak |q_total|', fmtFlow(result.stressSummary.maxAbsShearFlowNm), 'text-sky-300')}
        {row(
          'Critical Wall',
          result.stressSummary.maxShearFlowLocation.componentName || '—',
          'text-slate-300'
        )}
      </section>

      {/* Section D: Torsion & Twist Results */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
          D. Torsion &amp; Twist Behavior
        </div>
        {row('Equivalent Torsion Constant J', fmtJ(result.torsion.torsionalConstantJM4), 'text-emerald-300')}
        {row('Effective Rigidity (GJ)_eff', fmtGJ(result.torsion.effectiveGJNm2))}
        {row(
          'Twist Rate dθ/dy',
          `${result.torsion.twistRateDegPerM.toFixed(4)} deg/m`,
          'text-amber-300'
        )}
        {row(
          'Section Angle θ(η)',
          `${result.accumulatedTwistAtStationDeg.toFixed(4)} deg`,
          'text-sky-300'
        )}
        {row('Cantilever Tip Twist θ_tip', `${tipTwistDeg.toFixed(4)} deg`, 'text-cyan-300')}
        {row('Total Closed Cell Area', `${totalEnclosedAreaM2.toFixed(4)} m²`)}
      </section>

      {/* Section E: Shear Stress Results */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
          E. Shear Stress (τ = q / t)
        </div>
        {row('Peak Shear Stress |τ_max|', fmtStress(result.stressSummary.maxAbsStressMPa), 'text-rose-300')}
        {row('Avg |τ| Across Walls', fmtStress(result.stressSummary.avgAbsStressMPa))}
        {row(
          'Critical Component',
          result.stressSummary.maxStressLocation.componentName || '—',
          'text-slate-300'
        )}
      </section>

      {/* Section F: Topology & Equilibrium Verification */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            F. Topology &amp; Equilibrium
          </span>
          {result.equilibrium.passed ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400">
              <XCircle className="w-3.5 h-3.5" />
              Mismatch
            </span>
          )}
        </div>
        {row('Topology Class', result.topologyClass)}
        {row(
          'Graph (Nodes / Walls / Cells)',
          `${result.nodes.length} / ${result.walls.length} / ${result.torsion.cells.length}`
        )}
        {row('Lumped Booms (Caps/Str)', String(result.booms.length))}
        {row('∫ q_x ds − Vz residual', `${result.equilibrium.errorFxN.toFixed(2)} N`)}
        {row('∫ q_y ds − Vy residual', `${result.equilibrium.errorFyN.toFixed(2)} N`)}
        {row('∫ r×q ds − T_sc residual', `${result.equilibrium.errorMomentNm.toFixed(2)} N·m`)}
      </section>

      {/* Section G: Engineering Assumptions */}
      <section className="p-2.5 rounded border border-slate-800 bg-[#080C14] space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
          G. Engineering Assumptions
        </div>
        <ul className="space-y-1 text-[10.5px] text-slate-400 leading-snug list-disc pl-3.5">
          {result.assumptions.map((a, idx) => (
            <li key={idx}>{a}</li>
          ))}
        </ul>
      </section>
    </div>
  );
};
