import { Copy, Plus, Scale, Trash2 } from 'lucide-react';
import React from 'react';
import {
  EngineeringLoadCase,
  Phase3SectionResult,
  ShearModulusMode,
  TorqueOriginMode,
  TorqueSpanDistribution,
} from '../../types/phase3';
import { ILLUSTRATIVE_LOAD_DISCLAIMER } from '../../analysis/phase3/LoadCaseManager';

interface LoadCasePanelProps {
  loadCases: EngineeringLoadCase[];
  activeLoadCase: EngineeringLoadCase;
  compareLoadCaseId: string | null;
  phase3Result: Phase3SectionResult;
  comparePhase3Result: Phase3SectionResult | null;
  loadIssues: string[];
  onSelectLoadCase: (id: string) => void;
  onSelectCompareLoadCase: (id: string | null) => void;
  onUpdateLoadCase: (updated: EngineeringLoadCase) => void;
  onCreateLoadCase: () => void;
  onDuplicateLoadCase: (id: string) => void;
  onDeleteLoadCase: (id: string) => void;
}

export const LoadCasePanel: React.FC<LoadCasePanelProps> = ({
  loadCases,
  activeLoadCase,
  compareLoadCaseId,
  phase3Result,
  comparePhase3Result,
  loadIssues,
  onSelectLoadCase,
  onSelectCompareLoadCase,
  onUpdateLoadCase,
  onCreateLoadCase,
  onDuplicateLoadCase,
  onDeleteLoadCase,
}) => {
  const updateField = <K extends keyof EngineeringLoadCase>(
    key: K,
    val: EngineeringLoadCase[K]
  ) => {
    onUpdateLoadCase({ ...activeLoadCase, [key]: val });
  };

  const numInput = (
    label: string,
    unit: string,
    value: number,
    onChange: (n: number) => void,
    step = 1
  ) => (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-slate-400 flex items-center justify-between">
        <span>{label}</span>
        <span className="font-mono-tabular text-slate-500">{unit}</span>
      </span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-100 text-xs font-mono-tabular focus:outline-none focus:border-sky-500"
      />
    </label>
  );

  return (
    <div className="space-y-3 text-xs">
      {/* Illustrative Test Load Disclaimer */}
      <div className="p-2.5 rounded border border-amber-700/60 bg-amber-950/25 text-amber-200 text-[11px] leading-relaxed">
        <div className="font-semibold text-amber-300">Illustrative Test Load Input</div>
        <p className="text-amber-200/85 mt-0.5">{ILLUSTRATIVE_LOAD_DISCLAIMER}</p>
      </div>

      {/* Load Case Selector + CRUD */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Load Case
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onCreateLoadCase}
              title="New blank user load case"
              aria-label="New blank user load case"
              className="p-1 rounded border border-slate-700 bg-[#151C28] text-slate-300 hover:border-sky-500 hover:text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDuplicateLoadCase(activeLoadCase.id)}
              title="Duplicate active load case"
              aria-label="Duplicate active load case"
              className="p-1 rounded border border-slate-700 bg-[#151C28] text-slate-300 hover:border-sky-500 hover:text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={loadCases.length <= 1}
              onClick={() => onDeleteLoadCase(activeLoadCase.id)}
              title="Delete active load case"
              aria-label="Delete active load case"
              className="p-1 rounded border border-slate-700 bg-[#151C28] text-slate-300 hover:border-rose-500 hover:text-rose-300 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <select
          aria-label="Select active load case"
          value={activeLoadCase.id}
          onChange={(e) => onSelectLoadCase(e.target.value)}
          className="w-full px-2.5 py-1.5 rounded bg-[#080C14] border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-sky-500"
        >
          {loadCases.map((lc) => (
            <option key={lc.id} value={lc.id}>
              {lc.source === 'illustrative-preset' ? '[Preset] ' : '[User] '}
              {lc.name}
            </option>
          ))}
        </select>

        <input
          type="text"
          aria-label="Load case name"
          value={activeLoadCase.name}
          onChange={(e) => updateField('name', e.target.value)}
          className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-800 text-slate-200 text-[11px] focus:outline-none focus:border-sky-500"
          placeholder="Load case title..."
        />
      </div>

      {/* Validation issues on loads */}
      {loadIssues.length > 0 && (
        <div className="p-2 rounded border border-rose-700/70 bg-rose-950/35 text-rose-200 text-[11px] space-y-0.5">
          {loadIssues.map((msg, idx) => (
            <div key={idx}>{msg}</div>
          ))}
        </div>
      )}

      {/* Primary Section Forces & Moments */}
      <div className="space-y-2 pt-1 border-t border-slate-800">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Section Forces &amp; Moments
        </div>
        <div className="grid grid-cols-2 gap-2">
          {numInput('Vertical Shear Vy', 'kN', activeLoadCase.verticalShearKN, (v) =>
            updateField('verticalShearKN', v)
          )}
          {numInput('Chordwise Shear Vz', 'kN', activeLoadCase.horizontalShearKN, (v) =>
            updateField('horizontalShearKN', v)
          )}
          {numInput('Applied Torque T', 'kN·m', activeLoadCase.appliedTorqueKNm, (v) =>
            updateField('appliedTorqueKNm', v)
          )}
          {numInput('Bending Mx', 'kN·m', activeLoadCase.bendingMomentMxKNm, (v) =>
            updateField('bendingMomentMxKNm', v)
          )}
          {numInput('Bending My', 'kN·m', activeLoadCase.bendingMomentMyKNm, (v) =>
            updateField('bendingMomentMyKNm', v)
          )}
          {numInput(
            'Spanwise Eff. Length',
            'm',
            activeLoadCase.effectiveLengthM ?? 14,
            (v) => updateField('effectiveLengthM', v),
            0.5
          )}
        </div>
      </div>

      {/* Coordinate & Torque Application Options */}
      <div className="space-y-2 pt-2 border-t border-slate-800">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Load Reference &amp; Material G
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">Load Coordinate Frame</span>
          <select
            value={activeLoadCase.referenceSystem}
            onChange={(e) =>
              updateField(
                'referenceSystem',
                e.target.value as EngineeringLoadCase['referenceSystem']
              )
            }
            className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
          >
            <option value="local-section">Local Cross-Section (x aft, y up)</option>
            <option value="global-wing">Global Wing Frame (projects dihedral &amp; twist)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">Torque Application Point</span>
          <select
            value={activeLoadCase.torqueOriginMode}
            onChange={(e) => updateField('torqueOriginMode', e.target.value as TorqueOriginMode)}
            className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
          >
            <option value="shear-center">Shear Center (SC) — pure T_sc</option>
            <option value="centroid">Section Centroid (CG)</option>
            <option value="le-datum">Leading-Edge Chord Datum (0, 0)</option>
            <option value="custom">Custom Coordinates (x, y)</option>
          </select>
        </label>

        {activeLoadCase.torqueOriginMode === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            {numInput(
              'Origin x',
              'm',
              activeLoadCase.torqueOriginXM ?? 0.5,
              (v) => updateField('torqueOriginXM', v),
              0.05
            )}
            {numInput(
              'Origin y',
              'm',
              activeLoadCase.torqueOriginYM ?? 0,
              (v) => updateField('torqueOriginYM', v),
              0.02
            )}
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">Spanwise Torque Law (for θ(y))</span>
          <select
            value={activeLoadCase.torqueDistribution}
            onChange={(e) =>
              updateField('torqueDistribution', e.target.value as TorqueSpanDistribution)
            }
            className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
          >
            <option value="uniform">Constant Section Torque T(η) = T₀</option>
            <option value="linear-tip-to-root">Spanwise Tapered T(η) = T₀·(1 − 0.7·η)</option>
          </select>
        </label>

        <div className="space-y-1">
          <span className="text-[11px] text-slate-400">Shear Modulus G Assignment</span>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => updateField('materialMode', 'from-components' as ShearModulusMode)}
              className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                activeLoadCase.materialMode === 'from-components'
                  ? 'bg-sky-600/80 border-sky-500 text-white'
                  : 'bg-[#080C14] border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              Phase 1 Materials
            </button>
            <button
              type="button"
              onClick={() => updateField('materialMode', 'uniform-override' as ShearModulusMode)}
              className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                activeLoadCase.materialMode === 'uniform-override'
                  ? 'bg-sky-600/80 border-sky-500 text-white'
                  : 'bg-[#080C14] border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              Uniform G
            </button>
          </div>
          {activeLoadCase.materialMode === 'uniform-override' &&
            numInput(
              'Uniform G',
              'GPa',
              activeLoadCase.uniformShearModulusGPa ?? 27,
              (v) => updateField('uniformShearModulusGPa', v),
              0.5
            )}
        </div>
      </div>

      {/* Side-by-Side Load Case Comparison Selector */}
      <div className="space-y-1.5 pt-2 border-t border-slate-800">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Scale className="w-3.5 h-3.5 text-sky-400" />
          <span>Compare Against Case B</span>
        </div>
        <select
          aria-label="Select comparison load case"
          value={compareLoadCaseId ?? ''}
          onChange={(e) => onSelectCompareLoadCase(e.target.value || null)}
          className="w-full px-2 py-1 rounded bg-[#080C14] border border-slate-700 text-slate-200 text-xs"
        >
          <option value="">None (Single Case View)</option>
          {loadCases
            .filter((lc) => lc.id !== activeLoadCase.id)
            .map((lc) => (
              <option key={lc.id} value={lc.id}>
                {lc.name}
              </option>
            ))}
        </select>

        {comparePhase3Result && comparePhase3Result.valid && phase3Result.valid && (
          <div className="p-2 rounded bg-[#080C14] border border-slate-800 font-mono-tabular text-[11px] space-y-0.5">
            <div className="flex justify-between">
              <span className="text-slate-400">Δ Max |q|:</span>
              <span className="text-sky-300">
                {(
                  (phase3Result.stressSummary.maxAbsShearFlowNm -
                    comparePhase3Result.stressSummary.maxAbsShearFlowNm) /
                  1000
                ).toFixed(2)}{' '}
                kN/m
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Δ Max |τ|:</span>
              <span className="text-amber-300">
                {(
                  phase3Result.stressSummary.maxAbsStressMPa -
                  comparePhase3Result.stressSummary.maxAbsStressMPa
                ).toFixed(2)}{' '}
                MPa
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Δ Twist θ(η):</span>
              <span className="text-emerald-300">
                {(
                  phase3Result.accumulatedTwistAtStationDeg -
                  comparePhase3Result.accumulatedTwistAtStationDeg
                ).toFixed(3)}
                °
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

