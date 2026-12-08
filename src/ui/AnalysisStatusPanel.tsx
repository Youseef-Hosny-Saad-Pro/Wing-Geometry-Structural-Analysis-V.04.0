import { AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw, XCircle } from 'lucide-react';
import React from 'react';
import {
  AnalysisStatus,
  AnalysisValidationIssue,
  SectionPlaneMode,
} from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import { SectionMetricScale } from '../utils/sectionUnits';

interface AnalysisStatusPanelProps {
  status: AnalysisStatus;
  validationIssues: AnalysisValidationIssue[];
  planeMode: SectionPlaneMode;
  onChangePlaneMode: (mode: SectionPlaneMode) => void;
  includeAerodynamicSkins: boolean;
  onToggleIncludeAeroSkins: (val: boolean) => void;
  autoRecalculate: boolean;
  onToggleAutoRecalculate: (val: boolean) => void;
  onRecalculateNow: () => void;
  unitSystem: UnitSystem;
  metricScale: SectionMetricScale;
  onChangeMetricScale: (scale: SectionMetricScale) => void;
  cachedStationCount: number;
  onSelectComponents: (ids: string[]) => void;
}

const STATUS_META: Record<
  AnalysisStatus,
  { label: string; badgeCls: string; icon: React.ReactNode }
> = {
  'not-calculated': {
    label: 'Not Calculated',
    badgeCls: 'border-slate-700 bg-slate-900 text-slate-300',
    icon: <Clock className="w-3.5 h-3.5 text-slate-400" />,
  },
  calculating: {
    label: 'Calculating...',
    badgeCls: 'border-sky-600/60 bg-sky-950/50 text-sky-300',
    icon: <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" />,
  },
  updated: {
    label: 'Analysis Updated',
    badgeCls: 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
  },
  outdated: {
    label: 'Outdated (Geometry Changed)',
    badgeCls: 'border-amber-600/70 bg-amber-950/40 text-amber-300',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
  },
  'calculation-failed': {
    label: 'Calculation Failed',
    badgeCls: 'border-rose-600/80 bg-rose-950/50 text-rose-300',
    icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />,
  },
};

export const AnalysisStatusPanel: React.FC<AnalysisStatusPanelProps> = ({
  status,
  validationIssues,
  planeMode,
  onChangePlaneMode,
  includeAerodynamicSkins,
  onToggleIncludeAeroSkins,
  autoRecalculate,
  onToggleAutoRecalculate,
  onRecalculateNow,
  unitSystem,
  metricScale,
  onChangeMetricScale,
  cachedStationCount,
  onSelectComponents,
}) => {
  const meta = STATUS_META[status];
  const errors = validationIssues.filter((i) => i.severity === 'error');
  const warnings = validationIssues.filter((i) => i.severity === 'warning');

  return (
    <div className="bg-[#0F1521] border-b border-slate-800 px-4 py-2 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Status Badge & Station Cache Info */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            data-testid="analysis-status-badge"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium ${meta.badgeCls}`}
          >
            {meta.icon}
            <span>{meta.label}</span>
          </div>

          <span className="text-[11px] text-slate-400 font-mono-tabular">
            Cached Stations: {cachedStationCount}
          </span>

          {errors.length > 0 && (
            <span className="text-[11px] font-mono-tabular text-rose-400">
              {errors.length} Error{errors.length > 1 ? 's' : ''}
            </span>
          )}
          {warnings.length > 0 && (
            <span className="text-[11px] font-mono-tabular text-amber-400">
              {warnings.length} Warning{warnings.length > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Right: Plane Mode, Skin Option, Unit Scale, Auto/Manual Update */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Plane Mode */}
          <div className="flex items-center gap-1 bg-[#151C28] border border-slate-700 rounded p-0.5">
            <button
              type="button"
              onClick={() => onChangePlaneMode('streamwise')}
              className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                planeMode === 'streamwise'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Streamwise Cut
            </button>
            <button
              type="button"
              onClick={() => onChangePlaneMode('normal-to-sweep')}
              className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                planeMode === 'normal-to-sweep'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Normal to Sweep
            </button>
          </div>

          {/* Metric Display Scale (when SI) */}
          {unitSystem === 'SI' && (
            <div className="flex items-center gap-1 bg-[#151C28] border border-slate-700 rounded p-0.5">
              <button
                type="button"
                onClick={() => onChangeMetricScale('engineering')}
                className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular cursor-pointer ${
                  metricScale === 'engineering'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                cm² / cm⁴
              </button>
              <button
                type="button"
                onClick={() => onChangeMetricScale('base-si')}
                className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular cursor-pointer ${
                  metricScale === 'base-si'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                m² / m⁴
              </button>
            </div>
          )}

          {/* Include Aero LE/TE Skins */}
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAerodynamicSkins}
              onChange={(e) => onToggleIncludeAeroSkins(e.target.checked)}
              className="accent-sky-500"
            />
            <span>Include LE/TE Skins</span>
          </label>

          {/* Auto-Recalculate */}
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRecalculate}
              onChange={(e) => onToggleAutoRecalculate(e.target.checked)}
              className="accent-sky-500"
            />
            <span>Auto-Update</span>
          </label>

          {/* Recalculate CTA */}
          <button
            type="button"
            onClick={onRecalculateNow}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-600/60 bg-sky-950/50 hover:bg-sky-900/60 text-sky-200 text-[11px] font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${status === 'calculating' ? 'animate-spin' : ''}`} />
            <span>Recalculate</span>
          </button>
        </div>
      </div>

      {/* Inline Validation Error / Warning Strip */}
      {(errors.length > 0 || warnings.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {errors.map((err) => (
            <div
              key={err.id}
              className="flex items-center gap-2 px-2.5 py-1 rounded border border-rose-700/70 bg-rose-950/40 text-rose-200 text-[11px]"
            >
              <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>[{err.code}] {err.message}</span>
              {err.componentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectComponents(err.componentIds)}
                  className="underline text-rose-300 hover:text-white cursor-pointer"
                >
                  Select
                </button>
              )}
            </div>
          ))}
          {warnings.map((warn) => (
            <div
              key={warn.id}
              className="flex items-center gap-2 px-2.5 py-1 rounded border border-amber-700/60 bg-amber-950/30 text-amber-200 text-[11px]"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>[{warn.code}] {warn.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
