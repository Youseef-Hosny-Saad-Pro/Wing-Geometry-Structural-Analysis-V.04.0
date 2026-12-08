import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import React from 'react';
import { AIRCRAFT_DATABASE } from '../data/aircraftDatabase';
import {
  AircraftWingSpec,
  DataProvenance,
  UnitSystem,
  WingGeometryModel,
  WingGeometryParams,
} from '../types/engineering';
import { getUnitConverters } from '../utils/units';

interface ReferenceDataViewProps {
  aircraft: AircraftWingSpec;
  geometry: WingGeometryParams;
  model: WingGeometryModel;
  unitSystem: UnitSystem;
  onSelectAircraft: (id: string) => void;
  onReturnToModeler: () => void;
}

const ProvenanceBadge: React.FC<{ provenance: DataProvenance }> = ({ provenance }) => {
  if (provenance === 'published') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-emerald-400">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        Published
      </span>
    );
  }
  if (provenance === 'estimated') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-sky-400">
        <Info className="w-3 h-3" aria-hidden="true" />
        Est. Engineering
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-amber-400">
      <AlertCircle className="w-3 h-3" aria-hidden="true" />
      Assumed
    </span>
  );
};

export const ReferenceDataView: React.FC<ReferenceDataViewProps> = ({
  aircraft,
  geometry,
  model,
  unitSystem,
  onSelectAircraft,
  onReturnToModeler,
}) => {
  const u = getUnitConverters(unitSystem);

  const rows: Array<{
    parameter: string;
    referenceValue: string;
    activeModelValue: string;
    provenance: DataProvenance;
    sourceNote: string;
  }> = [
    {
      parameter: 'Aircraft Designation',
      referenceValue: `${aircraft.designation} (${aircraft.family})`,
      activeModelValue: `${aircraft.designation} — EIS ${aircraft.entryIntoService}`,
      provenance: 'published',
      sourceNote: `${aircraft.manufacturer} Airport Planning & Type Certificate Public Data`,
    },
    {
      parameter: 'Wingspan (b)',
      referenceValue: `${u.convertLength(aircraft.wingspanM.value).toFixed(2)} ${u.lengthLabel}`,
      activeModelValue: `${u.convertLength(geometry.wingspanM).toFixed(2)} ${u.lengthLabel}`,
      provenance: aircraft.wingspanM.provenance,
      sourceNote: aircraft.wingspanM.note ?? 'Published external geometric span',
    },
    {
      parameter: 'Wing Reference Area (S)',
      referenceValue: `${u.convertArea(aircraft.wingAreaM2.value).toFixed(1)} ${u.areaLabel}`,
      activeModelValue: `${u.convertArea(geometry.wingAreaM2).toFixed(1)} ${u.areaLabel}`,
      provenance: aircraft.wingAreaM2.provenance,
      sourceNote: aircraft.wingAreaM2.note ?? 'Published gross trapezoidal reference wing area',
    },
    {
      parameter: 'Root Chord (c_root)',
      referenceValue: `${u.convertLength(aircraft.rootChordM.value).toFixed(2)} ${u.lengthLabel}`,
      activeModelValue: `${u.convertLength(geometry.rootChordM).toFixed(2)} ${u.lengthLabel}`,
      provenance: aircraft.rootChordM.provenance,
      sourceNote: aircraft.rootChordM.note ?? 'Derived from published area, span & yehudi geometry',
    },
    {
      parameter: 'Tip Chord (c_tip)',
      referenceValue: `${u.convertLength(aircraft.tipChordM.value).toFixed(2)} ${u.lengthLabel}`,
      activeModelValue: `${u.convertLength(geometry.tipChordM).toFixed(2)} ${u.lengthLabel}`,
      provenance: aircraft.tipChordM.provenance,
      sourceNote: aircraft.tipChordM.note ?? 'Estimated geometric chord before wingtip device',
    },
    {
      parameter: 'Mean Aerodynamic Chord (MAC)',
      referenceValue: `${u.convertLength(aircraft.meanAerodynamicChordM.value).toFixed(2)} ${u.lengthLabel}`,
      activeModelValue: `${u.convertLength(model.meanAerodynamicChordM).toFixed(2)} ${u.lengthLabel}`,
      provenance: aircraft.meanAerodynamicChordM.provenance,
      sourceNote: aircraft.meanAerodynamicChordM.note ?? 'Published MAC reference / live trapezoidal MAC',
    },
    {
      parameter: 'Wing Sweep Angle (25% c)',
      referenceValue: `${aircraft.quarterChordSweepDeg.value.toFixed(1)} deg`,
      activeModelValue: `${geometry.sweepDeg.toFixed(1)} deg`,
      provenance: aircraft.quarterChordSweepDeg.provenance,
      sourceNote: aircraft.quarterChordSweepDeg.note ?? 'Published quarter-chord sweep angle',
    },
    {
      parameter: 'Wing Dihedral Angle (Γ)',
      referenceValue: `${aircraft.dihedralDeg.value.toFixed(1)} deg`,
      activeModelValue: `${geometry.dihedralDeg.toFixed(1)} deg`,
      provenance: aircraft.dihedralDeg.provenance,
      sourceNote: aircraft.dihedralDeg.note ?? 'Published outboard wing dihedral angle',
    },
    {
      parameter: 'Wing Taper Ratio (λ = c_tip / c_root)',
      referenceValue: `${aircraft.taperRatio.value.toFixed(3)}`,
      activeModelValue: `${model.taperRatio.toFixed(3)}`,
      provenance: aircraft.taperRatio.provenance,
      sourceNote: aircraft.taperRatio.note ?? 'Derived trapezoidal planform taper ratio',
    },
    {
      parameter: 'Thickness Distribution (t/c Root → Tip)',
      referenceValue: `${(aircraft.thicknessToChordRoot.value * 100).toFixed(1)}% → ${(aircraft.thicknessToChordTip.value * 100).toFixed(1)}%`,
      activeModelValue: `${(geometry.thicknessToChordRoot * 100).toFixed(1)}% → ${(geometry.thicknessToChordTip * 100).toFixed(1)}%`,
      provenance: aircraft.thicknessToChordRoot.provenance,
      sourceNote: 'Estimated supercritical commercial transport airfoil thickness envelope',
    },
    {
      parameter: 'Wing Root Position (x, y, z)',
      referenceValue: `(0.00, 0.00, 0.00) ${u.lengthLabel} (fuselage half-width ${u.convertLength(aircraft.fuselageHalfWidthM.value).toFixed(2)} ${u.lengthLabel})`,
      activeModelValue: `(${u.convertLength(model.rootPositionM.x).toFixed(2)}, ${u.convertLength(model.rootPositionM.y).toFixed(2)}, ${u.convertLength(model.rootPositionM.z).toFixed(2)}) ${u.lengthLabel}`,
      provenance: aircraft.fuselageHalfWidthM.provenance,
      sourceNote: 'Root centerline carry-through origin; dihedral begins outside fuselage side-of-body',
    },
    {
      parameter: 'Wing Tip Position (x, y, z)',
      referenceValue: `x = ${u.convertLength(aircraft.wingspanM.value / 2).toFixed(2)} ${u.lengthLabel} semi-span`,
      activeModelValue: `(${u.convertLength(model.tipPositionM.x).toFixed(2)}, ${u.convertLength(model.tipPositionM.y).toFixed(2)}, ${u.convertLength(model.tipPositionM.z).toFixed(2)}) ${u.lengthLabel}`,
      provenance: 'estimated',
      sourceNote: 'Computed from semi-span, 25% chord sweep, and outboard dihedral angle',
    },
    {
      parameter: 'Winglet Geometry',
      referenceValue: `${aircraft.wingtipType.replace(/-/g, ' ')}`,
      activeModelValue: `H = ${u.convertLength(geometry.wingletHeightM).toFixed(2)} ${u.lengthLabel}, Cant = ${geometry.wingletCantDeg.toFixed(0)} deg, Sweep = ${geometry.wingletSweepDeg.toFixed(0)} deg`,
      provenance: 'estimated',
      sourceNote: 'External wingtip type published; geometric height, cant & sweep are editable CAD approximations',
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#0B0F17]">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="font-display text-lg font-bold text-slate-100">
              Reference Aircraft Geometry &amp; Provenance Registry
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-3xl">
              Distinguishes verified external aerodynamic aircraft geometry from estimated internal wing-box structural approximations. Proprietary manufacturer internal dimensions are never fabricated; all estimated values remain editable in the 3D CAD Modeler.
            </p>
          </div>
          <button
            type="button"
            onClick={onReturnToModeler}
            className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            Return to 3D CAD Modeler
          </button>
        </div>

        {/* Fleet Selector Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {AIRCRAFT_DATABASE.map((ac) => {
            const active = ac.id === aircraft.id;
            return (
              <button
                key={ac.id}
                type="button"
                onClick={() => onSelectAircraft(ac.id)}
                className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-950/60 border-sky-500 text-slate-100'
                    : 'bg-[#0F1521] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-semibold truncate">{ac.designation}</div>
                <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                  Span {u.convertLength(ac.wingspanM.value).toFixed(1)} {u.lengthLabel}
                </div>
              </button>
            );
          })}
        </div>

        {/* Reference Parameters Table */}
        <div className="bg-[#0F1521] border border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#151C28] border-b border-slate-800 text-slate-400 font-medium">
                <th className="py-2.5 px-4">Parameter</th>
                <th className="py-2.5 px-4">Published / Reference Baseline</th>
                <th className="py-2.5 px-4">Active Parametric CAD Value</th>
                <th className="py-2.5 px-4">Confidence Status</th>
                <th className="py-2.5 px-4">Source &amp; Engineering Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.map((r) => (
                <tr key={r.parameter} className="hover:bg-[#151C28]/50">
                  <td className="py-2.5 px-4 font-medium text-slate-200">{r.parameter}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-300">{r.referenceValue}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-sky-300">{r.activeModelValue}</td>
                  <td className="py-2.5 px-4">
                    <ProvenanceBadge provenance={r.provenance} />
                  </td>
                  <td className="py-2.5 px-4 text-slate-400">{r.sourceNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Estimated Internal Wing Box Construction Notice */}
        <div className="bg-[#0F1521] border border-slate-800 rounded-lg p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-100">
              Internal Wing Box Structural Configuration (Engineering Approximation)
            </h2>
            <ProvenanceBadge provenance="estimated" />
          </div>
          <p className="text-slate-300 leading-relaxed">{aircraft.structuralConfig}</p>
          <p className="text-slate-400">
            <strong className="text-slate-300">Material Baseline:</strong> {aircraft.materialSummary}.{' '}
            All spar chord fractions, web thicknesses, spar cap dimensions, rib spacing, skin gauges, and longitudinal stringer profiles are parametric engineering estimates designed for Phase 1 CAD modeling and Phase 2 structural solver readiness.
          </p>
        </div>
      </div>
    </div>
  );
};
