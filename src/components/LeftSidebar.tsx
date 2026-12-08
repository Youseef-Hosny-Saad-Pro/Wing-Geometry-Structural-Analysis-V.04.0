import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Pencil,
  Plane,
  Search,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { AIRCRAFT_DATABASE } from '../data/aircraftDatabase';
import { MATERIALS_LIST } from '../data/materialsDatabase';
import {
  AircraftWingSpec,
  DataProvenance,
  StructuralComponentMetadata,
  UnitSystem,
  WingGeometryModel,
} from '../types/engineering';
import { getUnitConverters } from '../utils/units';

interface LeftSidebarProps {
  aircraft: AircraftWingSpec;
  onSelectAircraft: (id: string) => void;
  model: WingGeometryModel;
  selectedComponentIds: string[];
  isolatedComponentId: string | null;
  onSelectComponent: (id: string | null, additive: boolean) => void;
  onClearSelection: () => void;
  onToggleComponentVisible: (id: string) => void;
  onIsolateComponent: (id: string) => void;
  onShowAllComponents: () => void;
  onRenameComponent: (id: string, nextName: string) => void;
  onOpenReferenceTab: () => void;
  unitSystem: UnitSystem;
}

const ProvenanceTag: React.FC<{ p: DataProvenance }> = ({ p }) => {
  const label = p === 'published' ? 'Published' : p === 'estimated' ? 'Est. Geom' : 'Assumed';
  const cls =
    p === 'published'
      ? 'text-emerald-400'
      : p === 'estimated'
      ? 'text-sky-400'
      : 'text-amber-400';
  return <span className={`text-[10px] font-mono-tabular ${cls}`}>{label}</span>;
};

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  aircraft,
  onSelectAircraft,
  model,
  selectedComponentIds,
  isolatedComponentId,
  onSelectComponent,
  onClearSelection,
  onToggleComponentVisible,
  onIsolateComponent,
  onShowAllComponents,
  onRenameComponent,
  onOpenReferenceTab,
  unitSystem,
}) => {
  const [subTab, setSubTab] = useState<'tree' | 'reference'>('tree');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'aircraft-wing': true,
    'wing-box': true,
    'front-spar': true,
    'rear-spar': false,
    'mid-spar': false,
    ribs: false,
    stringers: false,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const u = getUnitConverters(unitSystem);
  const selectedSet = useMemo(() => new Set(selectedComponentIds), [selectedComponentIds]);
  const query = searchQuery.trim().toLowerCase();

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    model.orderedComponentIds.forEach((id) => {
      if ((model.childrenMap[id]?.length ?? 0) > 0) next[id] = true;
    });
    setExpandedIds(next);
  };

  const collapseToTop = () => {
    setExpandedIds({
      'aircraft-wing': true,
      'wing-box': true,
    });
  };

  const matchesSearch = (id: string): boolean => {
    if (!query) return true;
    const comp = model.components[id];
    if (!comp) return false;
    if (comp.name.toLowerCase().includes(query) || comp.id.toLowerCase().includes(query)) {
      return true;
    }
    const children = model.childrenMap[id] ?? [];
    return children.some((cid) => matchesSearch(cid));
  };

  const renderTreeNode = (id: string, depth: number): React.ReactNode => {
    const comp: StructuralComponentMetadata | undefined = model.components[id];
    if (!comp || !matchesSearch(id)) return null;

    const children = model.childrenMap[id] ?? [];
    const hasChildren = children.length > 0;
    const isExpanded = query ? true : Boolean(expandedIds[id]);
    const isSelected = selectedSet.has(id);
    const isIsolated = isolatedComponentId === id;
    const isEditing = editingId === id;

    return (
      <div key={id}>
        <div
          className={`group flex items-center gap-1 py-1 pr-1.5 rounded text-[11px] transition-colors ${
            isSelected
              ? 'bg-sky-950/70 text-sky-100 border border-sky-500/60'
              : 'text-slate-300 hover:bg-slate-800/55 border border-transparent'
          }`}
          style={{ paddingLeft: `${depth * 12 + 4}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(id)}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${comp.name}`}
              className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3 h-3" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="w-4 shrink-0" aria-hidden="true" />
          )}

          {/* Multi-select checkbox */}
          <input
            type="checkbox"
            aria-label={`Select ${comp.name}`}
            checked={isSelected}
            onChange={() => onSelectComponent(id, true)}
            className="w-3 h-3 rounded accent-sky-500 cursor-pointer shrink-0 opacity-75 checked:opacity-100"
          />

          {/* Color dot */}
          <span
            className="w-2 h-2 rounded-full shrink-0 border border-slate-600/60"
            style={{ backgroundColor: comp.colorHex }}
            aria-hidden="true"
          />

          {isEditing ? (
            <input
              type="text"
              aria-label={`Rename ${comp.name}`}
              value={editingDraft}
              autoFocus
              onChange={(e) => setEditingDraft(e.target.value)}
              onBlur={() => {
                if (editingDraft.trim()) onRenameComponent(id, editingDraft.trim());
                setEditingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (editingDraft.trim()) onRenameComponent(id, editingDraft.trim());
                  setEditingId(null);
                } else if (e.key === 'Escape') {
                  setEditingId(null);
                }
              }}
              className="flex-1 min-w-0 bg-[#0B0F17] border border-sky-500 rounded px-1.5 py-0.5 text-slate-100 text-[11px]"
            />
          ) : (
            <button
              type="button"
              onClick={(e) => onSelectComponent(id, e.shiftKey || e.ctrlKey || e.metaKey)}
              className="flex-1 min-w-0 text-left truncate cursor-pointer py-0.5"
              title={`${comp.name} (${comp.id})`}
            >
              {comp.name}
            </button>
          )}

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              aria-label={`Rename ${comp.name}`}
              title="Rename component"
              onClick={() => {
                setEditingId(id);
                setEditingDraft(comp.name);
              }}
              className="p-0.5 rounded text-slate-500 hover:text-slate-200 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label={`Isolate ${comp.name}`}
              title={isIsolated ? 'Exit isolate mode' : 'Isolate component'}
              onClick={() => onIsolateComponent(id)}
              className={`p-0.5 rounded cursor-pointer ${
                isIsolated
                  ? 'text-amber-400 bg-amber-950/50'
                  : 'text-slate-500 hover:text-sky-300 opacity-0 group-hover:opacity-100 focus:opacity-100'
              }`}
            >
              <Crosshair className="w-3 h-3" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label={`${comp.visible ? 'Hide' : 'Show'} ${comp.name}`}
              title={comp.visible ? 'Hide component' : 'Show component'}
              onClick={() => onToggleComponentVisible(id)}
              className={`p-0.5 rounded cursor-pointer ${
                comp.visible ? 'text-sky-400 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-800'
              }`}
            >
              {comp.visible ? (
                <Eye className="w-3 h-3" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3 h-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div>{children.map((cid) => renderTreeNode(cid, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="CAD Component Tree and Reference Data Sidebar"
      className="w-[300px] xl:w-[320px] shrink-0 bg-[#0F1521] border-r border-slate-800 flex flex-col h-full overflow-hidden"
    >
      {/* Segmented Control Tabs */}
      <div className="p-2 border-b border-slate-800 grid grid-cols-2 gap-1 bg-[#0B0F17]">
        <button
          type="button"
          onClick={() => setSubTab('tree')}
          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'tree'
              ? 'bg-sky-600 text-white'
              : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
          }`}
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          <span>CAD Tree ({model.orderedComponentIds.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('reference')}
          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'reference'
              ? 'bg-sky-600 text-white'
              : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
          }`}
        >
          <Plane className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Reference Data</span>
        </button>
      </div>

      {subTab === 'tree' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Tree Controls Header */}
          <div className="p-2.5 border-b border-slate-800 space-y-2 bg-[#0F1521]">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter CAD components"
                placeholder="Search spars, ribs, skins, stringers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#151C28] border border-slate-700 rounded pl-8 pr-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex items-center justify-between gap-1 text-[10px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={expandAll}
                  className="px-1.5 py-0.5 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={collapseToTop}
                  className="px-1.5 py-0.5 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
                >
                  Collapse
                </button>
                <button
                  type="button"
                  onClick={onShowAllComponents}
                  className="px-1.5 py-0.5 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
                >
                  Show All
                </button>
              </div>
              {selectedComponentIds.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="text-sky-400 hover:underline cursor-pointer"
                >
                  Clear ({selectedComponentIds.length})
                </button>
              )}
            </div>
          </div>

          {/* Tree Nodes */}
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {model.rootIds.map((rootId) => renderTreeNode(rootId, 0))}
          </div>
        </div>
      )}

      {subTab === 'reference' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-semibold text-slate-200">Reference Aircraft Fleet</h2>
              <button
                type="button"
                onClick={onOpenReferenceTab}
                className="text-[11px] text-sky-400 hover:underline cursor-pointer"
              >
                Full Table →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {AIRCRAFT_DATABASE.map((ac) => {
                const selected = ac.id === aircraft.id;
                return (
                  <button
                    key={ac.id}
                    type="button"
                    onClick={() => onSelectAircraft(ac.id)}
                    className={`w-full text-left px-2 py-1.5 rounded border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sky-950/60 border-sky-500/70 text-slate-100'
                        : 'bg-[#151C28] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-medium text-[11px] truncate">
                      {ac.designation.replace(' Dreamliner', '').replace(' XWB', '')}
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-400 mt-0.5 truncate">
                      {u.convertLength(ac.wingspanM.value).toFixed(1)} {u.lengthLabel} ·{' '}
                      {ac.quarterChordSweepDeg.value.toFixed(0)}°
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-200">{aircraft.designation} Provenance</h3>
              <span className="text-[10px] text-slate-400">EIS {aircraft.entryIntoService}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{aircraft.structuralConfig}</p>

            <div className="bg-[#151C28] border border-slate-800 rounded p-2.5 space-y-1.5 text-[11px]">
              <RefRow
                label="Wingspan"
                val={`${u.convertLength(aircraft.wingspanM.value).toFixed(2)} ${u.lengthLabel}`}
                p={aircraft.wingspanM.provenance}
              />
              <RefRow
                label="Wing Area"
                val={`${u.convertArea(aircraft.wingAreaM2.value).toFixed(1)} ${u.areaLabel}`}
                p={aircraft.wingAreaM2.provenance}
              />
              <RefRow
                label="Root / Tip Chord"
                val={`${u.convertLength(aircraft.rootChordM.value).toFixed(2)} / ${u.convertLength(aircraft.tipChordM.value).toFixed(2)} ${u.lengthLabel}`}
                p={aircraft.rootChordM.provenance}
              />
              <RefRow
                label="MAC"
                val={`${u.convertLength(aircraft.meanAerodynamicChordM.value).toFixed(2)} ${u.lengthLabel}`}
                p={aircraft.meanAerodynamicChordM.provenance}
              />
              <RefRow
                label="Sweep / Dihedral"
                val={`${aircraft.quarterChordSweepDeg.value.toFixed(1)}° / ${aircraft.dihedralDeg.value.toFixed(1)}°`}
                p={aircraft.quarterChordSweepDeg.provenance}
              />
              <RefRow
                label="Taper Ratio"
                val={aircraft.taperRatio.value.toFixed(2)}
                p={aircraft.taperRatio.provenance}
              />
              <RefRow
                label="t/c Root → Tip"
                val={`${(aircraft.thicknessToChordRoot.value * 100).toFixed(1)}% → ${(aircraft.thicknessToChordTip.value * 100).toFixed(1)}%`}
                p={aircraft.thicknessToChordRoot.provenance}
              />
              <RefRow
                label="Wingtip"
                val={aircraft.wingtipType.replace(/-/g, ' ')}
                p="published"
              />
            </div>
          </div>

          <div className="border-t border-slate-800 pt-3 space-y-2">
            <h3 className="font-semibold text-slate-200">CAD Material Reference Catalog</h3>
            <div className="space-y-1.5">
              {MATERIALS_LIST.map((m) => (
                <div
                  key={m.id}
                  className="bg-[#151C28] border border-slate-800 rounded p-2 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-slate-600"
                        style={{ backgroundColor: m.colorHex }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-slate-100 text-[11px]">{m.name}</span>
                    </div>
                    <span className="text-[10px] font-mono-tabular text-slate-400">
                      {m.densityKgM3} kg/m³
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug">{m.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};

const RefRow: React.FC<{ label: string; val: string; p: DataProvenance }> = ({
  label,
  val,
  p,
}) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-slate-400">{label}</span>
    <span className="font-mono-tabular text-slate-100 text-right">
      {val} <ProvenanceTag p={p} />
    </span>
  </div>
);
