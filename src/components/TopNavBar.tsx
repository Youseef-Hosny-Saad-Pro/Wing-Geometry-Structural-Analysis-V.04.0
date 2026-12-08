import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
  Upload,
  XCircle,
} from 'lucide-react';
import React, { useRef } from 'react';
import { AIRCRAFT_DATABASE } from '../data/aircraftDatabase';
import { UnitSystem, ValidationIssue } from '../types/engineering';

export type WorkspaceTab = 'modeler' | 'cross-section' | 'shear-torsion' | 'reference';

interface TopNavBarProps {
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  selectedAircraftId: string;
  onSelectAircraft: (id: string) => void;
  validationIssues: ValidationIssue[];
  unitSystem: UnitSystem;
  onToggleUnitSystem: (sys: UnitSystem) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetDefaults: () => void;
  onSaveConfigLocal: () => void;
  onLoadConfigFile: (file: File) => void;
  onOpenExport: () => void;
  onClickValidationBadge: () => void;
  statusBanner: string | null;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activeTab,
  onChangeTab,
  selectedAircraftId,
  onSelectAircraft,
  validationIssues,
  unitSystem,
  onToggleUnitSystem,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onResetDefaults,
  onSaveConfigLocal,
  onLoadConfigFile,
  onOpenExport,
  onClickValidationBadge,
  statusBanner,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'modeler', label: '3D CAD Modeler' },
    { id: 'cross-section', label: 'Cross-Section' },
    { id: 'shear-torsion', label: 'Shear & Torsion' },
    { id: 'reference', label: 'Reference Data' },
  ];

  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;

  return (
    <div className="shrink-0 bg-[#0F1521] border-b border-slate-800">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-12 px-5 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onChangeTab('modeler')}
          className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer hover:text-sky-300 transition-colors"
        >
          AeroWing Studio
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Workspace navigation" className="flex items-center gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`text-xs font-medium py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-sky-400 border-sky-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CAD</span>
          </button>
        </div>
      </header>

      {/* CAD Engineering Action Ribbon */}
      <div className="px-5 py-1.5 bg-[#0B0F17] border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-slate-400">
            <span className="whitespace-nowrap">Reference Aircraft:</span>
            <select
              aria-label="Select reference aircraft"
              value={selectedAircraftId}
              onChange={(e) => onSelectAircraft(e.target.value)}
              className="bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100 text-xs focus:outline-none focus:border-sky-500"
            >
              {AIRCRAFT_DATABASE.map((ac) => (
                <option key={ac.id} value={ac.id}>
                  {ac.designation}
                </option>
              ))}
            </select>
          </label>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo geometry edit"
              title="Undo (Ctrl+Z)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-xs whitespace-nowrap ${
                canUndo
                  ? 'border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-200 cursor-pointer'
                  : 'border-slate-800 bg-[#0F1521] text-slate-600 cursor-not-allowed'
              }`}
            >
              <Undo2 className="w-3 h-3" aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo geometry edit"
              title="Redo (Ctrl+Y)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-xs whitespace-nowrap ${
                canRedo
                  ? 'border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-200 cursor-pointer'
                  : 'border-slate-800 bg-[#0F1521] text-slate-600 cursor-not-allowed'
              }`}
            >
              <Redo2 className="w-3 h-3" aria-hidden="true" />
              <span>Redo</span>
            </button>
          </div>

          {/* Geometry Validation Summary Button */}
          <button
            type="button"
            onClick={onClickValidationBadge}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-800 bg-[#151C28] hover:border-slate-600 font-mono-tabular cursor-pointer whitespace-nowrap"
          >
            {errorCount > 0 ? (
              <>
                <XCircle className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                <span className="text-rose-400">
                  {errorCount} Geometry Error{errorCount > 1 ? 's' : ''}
                </span>
              </>
            ) : warningCount > 0 ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span className="text-amber-400">
                  {warningCount} Warning{warningCount > 1 ? 's' : ''}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-400">Geometry Valid</span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {statusBanner && (
            <span className="text-sky-400 text-xs mr-2 whitespace-nowrap">{statusBanner}</span>
          )}

          <div className="flex items-center bg-[#151C28] border border-slate-700 rounded p-0.5">
            <button
              type="button"
              onClick={() => onToggleUnitSystem('SI')}
              className={`px-2 py-0.5 rounded text-xs font-mono-tabular whitespace-nowrap cursor-pointer ${
                unitSystem === 'SI'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              SI (m, mm)
            </button>
            <button
              type="button"
              onClick={() => onToggleUnitSystem('IMPERIAL')}
              className={`px-2 py-0.5 rounded text-xs font-mono-tabular whitespace-nowrap cursor-pointer ${
                unitSystem === 'IMPERIAL'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              IMP (ft, in)
            </button>
          </div>

          <button
            type="button"
            onClick={onSaveConfigLocal}
            title="Save CAD geometry configuration to JSON"
            aria-label="Save configuration"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 text-xs whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3 h-3" aria-hidden="true" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Load CAD geometry configuration from JSON"
            aria-label="Load configuration"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 text-xs whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>Load</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onLoadConfigFile(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={onResetDefaults}
            title="Reset CAD parameters to aircraft defaults"
            aria-label="Reset to defaults"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 text-xs whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
