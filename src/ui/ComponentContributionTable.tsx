import { ArrowUpDown, Focus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ComponentSectionMetrics, SectionComponentType } from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import { getSectionUnitFormatter, SectionMetricScale } from '../utils/sectionUnits';

interface ComponentContributionTableProps {
  contributions: ComponentSectionMetrics[];
  selectedComponentIds: string[];
  isolatedComponentId: string | null;
  unitSystem: UnitSystem;
  metricScale: SectionMetricScale;
  onSelectComponent: (id: string, additive: boolean) => void;
  onToggleIsolateComponent: (id: string) => void;
  onChangeComponentColor: (id: string, hex: string) => void;
}

type SortKey =
  | 'name'
  | 'componentType'
  | 'areaM2'
  | 'centroidXM'
  | 'centroidYM'
  | 'contributionIxxM4'
  | 'contributionIyyM4'
  | 'contributionIxyM4'
  | 'ixxSharePct';

type TypeGroupFilter = 'all' | 'skins' | 'spars' | 'stringers' | 'reinforcements';

function matchesGroupFilter(t: SectionComponentType, filter: TypeGroupFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'skins') {
    return (
      t === 'upper-skin' ||
      t === 'lower-skin' ||
      t === 'leading-edge-skin' ||
      t === 'trailing-edge-skin'
    );
  }
  if (filter === 'spars') return t === 'spar-web' || t === 'spar-cap';
  if (filter === 'stringers') return t === 'stringer';
  if (filter === 'reinforcements') return t === 'reinforcement';
  return true;
}

export const ComponentContributionTable: React.FC<ComponentContributionTableProps> = ({
  contributions,
  selectedComponentIds,
  isolatedComponentId,
  unitSystem,
  metricScale,
  onSelectComponent,
  onToggleIsolateComponent,
  onChangeComponentColor,
}) => {
  const fmt = getSectionUnitFormatter(unitSystem, metricScale);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<TypeGroupFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('contributionIxxM4');
  const [sortAsc, setSortAsc] = useState(false);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((a) => !a);
    } else {
      setSortKey(key);
      setSortAsc(key === 'name' || key === 'componentType');
    }
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = contributions.filter((c) => {
      if (!matchesGroupFilter(c.componentType, groupFilter)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.componentType.toLowerCase().includes(q) ||
        c.materialRef.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [contributions, search, groupFilter, sortKey, sortAsc]);

  const SortHeader: React.FC<{ k: SortKey; label: string; alignRight?: boolean }> = ({
    k,
    label,
    alignRight,
  }) => (
    <th
      onClick={() => toggleSort(k)}
      className={`py-1.5 px-2 cursor-pointer hover:text-slate-100 select-none whitespace-nowrap ${
        alignRight ? 'text-right' : 'text-left'
      }`}
    >
      <span className="inline-flex items-center gap-1">
        <span>{label}</span>
        <ArrowUpDown className={`w-3 h-3 ${sortKey === k ? 'text-sky-400' : 'text-slate-600'}`} />
      </span>
    </th>
  );

  return (
    <section
      aria-label="F. Component Contributions Breakdown"
      className="bg-[#0F1521] border border-slate-800 rounded-lg flex flex-col overflow-hidden"
    >
      {/* Header & Filter Controls */}
      <div className="px-3 py-2 bg-[#0B0F17] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display font-semibold text-sky-300">
            F. Component Contributions ({rows.length})
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                ['all', 'All'],
                ['skins', 'Skins'],
                ['spars', 'Spars & Caps'],
                ['stringers', 'Stringers'],
                ['reinforcements', 'Reinforcements'],
              ] as Array<[TypeGroupFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setGroupFilter(id)}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  groupFilter === id
                    ? 'bg-sky-600 text-white'
                    : 'bg-[#151C28] text-slate-400 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter component or material..."
          className="w-56 bg-[#151C28] border border-slate-700 rounded px-2.5 py-1 text-[11px] text-slate-100"
        />
      </div>

      {/* Sortable Breakdown Table */}
      <div className="max-h-[250px] overflow-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead className="sticky top-0 bg-[#151C28] border-b border-slate-800 text-slate-400 z-10">
            <tr>
              <th className="py-1.5 px-2 w-7">Col</th>
              <SortHeader k="name" label="Component" />
              <SortHeader k="componentType" label="Type" />
              <SortHeader k="areaM2" label={`Area (${fmt.areaUnit})`} alignRight />
              <SortHeader k="centroidXM" label={`Xc (${fmt.coordUnit})`} alignRight />
              <SortHeader k="centroidYM" label={`Yc (${fmt.coordUnit})`} alignRight />
              <SortHeader k="contributionIxxM4" label={`Ixx (${fmt.inertiaUnit})`} alignRight />
              <SortHeader k="contributionIyyM4" label={`Iyy (${fmt.inertiaUnit})`} alignRight />
              <SortHeader k="ixxSharePct" label="Ixx %" alignRight />
              <th className="py-1.5 px-2 text-right">Iso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {rows.map((r) => {
              const selected = selectedComponentIds.includes(r.id);
              const isolated = isolatedComponentId === r.id;
              return (
                <tr
                  key={r.id}
                  onClick={(e) => onSelectComponent(r.id, e.ctrlKey || e.metaKey || e.shiftKey)}
                  className={`cursor-pointer transition-colors ${
                    selected ? 'bg-sky-950/50' : 'hover:bg-[#151C28]/70'
                  }`}
                >
                  <td className="py-1.5 px-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="color"
                      aria-label={`Color for ${r.name}`}
                      value={r.colorHex}
                      onChange={(e) => onChangeComponentColor(r.id, e.target.value)}
                      className="w-4 h-4 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                  </td>
                  <td className="py-1.5 px-2 font-medium text-slate-200 whitespace-nowrap">
                    {r.name}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-slate-400 whitespace-nowrap">
                    {r.componentType}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-slate-200 text-right whitespace-nowrap">
                    {fmt.formatAreaM2(r.areaM2)}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-slate-300 text-right whitespace-nowrap">
                    {fmt.formatCoordM(r.centroidXM, 1)}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-slate-300 text-right whitespace-nowrap">
                    {fmt.formatCoordM(r.centroidYM, 1)}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-emerald-300 text-right whitespace-nowrap">
                    {fmt.formatInertiaM4(r.contributionIxxM4)}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-slate-300 text-right whitespace-nowrap">
                    {fmt.formatInertiaM4(r.contributionIyyM4)}
                  </td>
                  <td className="py-1.5 px-2 font-mono-tabular text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5 min-w-[68px]">
                      <div className="w-8 h-1.5 bg-slate-800 rounded overflow-hidden">
                        <div
                          className="h-full bg-sky-400"
                          style={{ width: `${Math.max(0, Math.min(100, r.ixxSharePct))}%` }}
                        />
                      </div>
                      <span className="text-sky-300">{r.ixxSharePct.toFixed(1)}%</span>
                    </div>
                  </td>
                  <td className="py-1.5 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onToggleIsolateComponent(r.id)}
                      title={isolated ? 'Exit isolation' : `Isolate ${r.name}`}
                      aria-label={`Isolate ${r.name}`}
                      className={`p-1 rounded border cursor-pointer ${
                        isolated
                          ? 'border-amber-500 bg-amber-950/50 text-amber-300'
                          : 'border-slate-700 bg-[#151C28] text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      <Focus className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
