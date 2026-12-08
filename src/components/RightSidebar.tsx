import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Download,
  Eye,
  EyeOff,
} from 'lucide-react';
import React, { useState } from 'react';
import { MATERIALS_LIST } from '../data/materialsDatabase';
import {
  ComponentOverride,
  MaterialId,
  RibDesignParams,
  RibGenerationMode,
  RibProfileType,
  SkinStringerParams,
  SparDesignParams,
  SparProfileType,
  StringerProfileType,
  StructuralComponentMetadata,
  UnitSystem,
  WingGeometryModel,
  WingGeometryParams,
} from '../types/engineering';
import { getUnitConverters } from '../utils/units';

interface RightSidebarProps {
  geometry: WingGeometryParams;
  onChangeGeometry: (next: WingGeometryParams) => void;
  spar: SparDesignParams;
  onChangeSpar: (next: SparDesignParams) => void;
  rib: RibDesignParams;
  onChangeRib: (next: RibDesignParams) => void;
  skinStringer: SkinStringerParams;
  onChangeSkinStringer: (next: SkinStringerParams) => void;
  model: WingGeometryModel;
  selectedComponentIds: string[];
  isolatedComponentId: string | null;
  onUpdateOverride: (id: string, patch: ComponentOverride) => void;
  onIsolateComponent: (id: string) => void;
  onExportSelectedGLB: (id: string) => void;
  onExportSelectedJSON: (comp: StructuralComponentMetadata) => void;
  unitSystem: UnitSystem;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  geometry,
  onChangeGeometry,
  spar,
  onChangeSpar,
  rib,
  onChangeRib,
  skinStringer,
  onChangeSkinStringer,
  model,
  selectedComponentIds,
  isolatedComponentId,
  onUpdateOverride,
  onIsolateComponent,
  onExportSelectedGLB,
  onExportSelectedJSON,
  unitSystem,
}) => {
  const u = getUnitConverters(unitSystem);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    aircraft: false,
    wingbox: true,
    ribs: false,
    skins: false,
    stringers: false,
  });

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const primaryId = selectedComponentIds.length > 0 ? selectedComponentIds[0] : null;
  const selectedComp = primaryId ? model.components[primaryId] : null;

  const [userEtasText, setUserEtasText] = useState<string>(() =>
    rib.userDefinedEtas.map((e) => e.toFixed(2)).join(', ')
  );

  return (
    <aside
      aria-label="Selected Component Inspector and Parametric Wing Controls"
      className="w-[320px] xl:w-[345px] shrink-0 bg-[#0F1521] border-l border-slate-800 flex flex-col h-full overflow-y-auto text-xs"
    >
      {/* Selected Component Inspector */}
      <div className="border-b border-slate-800 p-3 bg-[#0B0F17]/60 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-100">
            Selected Component Inspector
          </h2>
          {selectedComponentIds.length > 1 && (
            <span className="text-[10px] font-mono-tabular text-sky-400">
              {selectedComponentIds.length} selected
            </span>
          )}
        </div>

        {!selectedComp ? (
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Click any spar, cap, rib, skin, stringer, or winglet in the 3D viewport or CAD tree to inspect geometric properties, assign materials, or isolate.
          </p>
        ) : (
          <div className="space-y-2.5 bg-[#151C28] border border-slate-800 rounded p-2.5">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="Component display name"
                value={selectedComp.name}
                onChange={(e) =>
                  onUpdateOverride(selectedComp.id, { customName: e.target.value })
                }
                className="flex-1 min-w-0 bg-[#0B0F17] border border-slate-700 rounded px-2 py-1 text-slate-100 font-medium text-[11px] focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                aria-label={selectedComp.visible ? 'Hide selected component' : 'Show selected component'}
                onClick={() =>
                  onUpdateOverride(selectedComp.id, { visible: !selectedComp.visible })
                }
                className="p-1.5 rounded border border-slate-700 bg-[#0B0F17] text-sky-400 hover:border-sky-500 cursor-pointer"
              >
                {selectedComp.visible ? (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label="Isolate selected component"
                onClick={() => onIsolateComponent(selectedComp.id)}
                className={`p-1.5 rounded border cursor-pointer ${
                  isolatedComponentId === selectedComp.id
                    ? 'border-amber-500 bg-amber-950/50 text-amber-300'
                    : 'border-slate-700 bg-[#0B0F17] text-slate-300 hover:border-sky-500'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-tabular">
              <div className="bg-[#0B0F17] rounded px-2 py-1">
                <span className="text-slate-500 block">ID / Type</span>
                <span className="text-slate-200 truncate block">{selectedComp.id}</span>
              </div>
              <div className="bg-[#0B0F17] rounded px-2 py-1">
                <span className="text-slate-500 block">Span η</span>
                <span className="text-slate-200">
                  {(selectedComp.spanwiseLocation.startEta * 100).toFixed(0)}% →{' '}
                  {(selectedComp.spanwiseLocation.endEta * 100).toFixed(0)}%
                </span>
              </div>
              <div className="bg-[#0B0F17] rounded px-2 py-1">
                <span className="text-slate-500 block">Thickness</span>
                <span className="text-slate-200">
                  {selectedComp.thicknessMm !== null
                    ? `${u.convertSmallLengthMm(selectedComp.thicknessMm).toFixed(1)} ${u.smallLengthLabel}`
                    : 'Assembly'}
                </span>
              </div>
              <div className="bg-[#0B0F17] rounded px-2 py-1">
                <span className="text-slate-500 block">Phase 2 Tag</span>
                <span className="text-sky-300 truncate block">
                  {selectedComp.futurePhase2Ready.meshRegionTag}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="block">
                <span className="text-[10px] text-slate-400 block mb-0.5">Material Ref</span>
                <select
                  aria-label="Selected component material"
                  value={selectedComp.materialRef}
                  onChange={(e) =>
                    onUpdateOverride(selectedComp.id, {
                      materialRef: e.target.value as MaterialId,
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-700 rounded px-1.5 py-1 text-slate-100 text-[11px]"
                >
                  {MATERIALS_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-[10px] text-slate-400 block mb-0.5">Display Color</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Selected component color"
                    value={selectedComp.colorHex}
                    onChange={(e) =>
                      onUpdateOverride(selectedComp.id, { customColorHex: e.target.value })
                    }
                    className="w-8 h-6 bg-transparent border border-slate-700 rounded cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[10px] text-slate-300">
                    {selectedComp.colorHex}
                  </span>
                </div>
              </label>
            </div>

            <label className="flex items-center gap-2 text-[11px]">
              <span className="text-slate-400 w-14">Opacity</span>
              <input
                type="range"
                aria-label="Selected component opacity"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedComp.opacity}
                onChange={(e) =>
                  onUpdateOverride(selectedComp.id, { opacity: parseFloat(e.target.value) })
                }
                className="flex-1 h-1"
              />
              <span className="font-mono-tabular text-slate-300 w-9 text-right">
                {Math.round(selectedComp.opacity * 100)}%
              </span>
            </label>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => onExportSelectedGLB(selectedComp.id)}
                className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-slate-700 bg-[#0B0F17] hover:border-sky-500 text-slate-200 text-[11px] cursor-pointer"
              >
                <Download className="w-3 h-3 text-sky-400" aria-hidden="true" />
                <span>Export .GLB</span>
              </button>
              <button
                type="button"
                onClick={() => onExportSelectedJSON(selectedComp)}
                className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-slate-700 bg-[#0B0F17] hover:border-sky-500 text-slate-200 text-[11px] cursor-pointer"
              >
                <Download className="w-3 h-3 text-amber-400" aria-hidden="true" />
                <span>Export .JSON</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 1. Aircraft Geometry */}
      <AccordionSection
        title="Aircraft Geometry"
        isOpen={openGroups.aircraft}
        onToggle={() => toggleGroup('aircraft')}
      >
        <div className="space-y-2.5">
          <ParamSlider
            label="Wingspan (m)"
            value={geometry.wingspanM}
            min={18}
            max={88}
            step={0.1}
            onChange={(v) => onChangeGeometry({ ...geometry, wingspanM: v })}
          />
          <ParamSlider
            label="Wing Reference Area (m²)"
            value={geometry.wingAreaM2}
            min={55}
            max={950}
            step={1}
            onChange={(v) => onChangeGeometry({ ...geometry, wingAreaM2: v })}
          />
          <ParamSlider
            label="Root Chord (m)"
            value={geometry.rootChordM}
            min={2.2}
            max={18}
            step={0.05}
            onChange={(v) => onChangeGeometry({ ...geometry, rootChordM: v })}
          />
          <ParamSlider
            label="Tip Chord (m)"
            value={geometry.tipChordM}
            min={0.5}
            max={6}
            step={0.05}
            onChange={(v) => onChangeGeometry({ ...geometry, tipChordM: v })}
          />
          <div className="flex justify-between text-[11px] bg-[#151C28] border border-slate-800 rounded px-2 py-1 font-mono-tabular">
            <span className="text-slate-400">Taper Ratio (λ)</span>
            <span className="text-sky-300">{model.taperRatio.toFixed(3)}</span>
          </div>
          <ParamSlider
            label="Quarter-Chord Sweep (°)"
            value={geometry.sweepDeg}
            min={0}
            max={45}
            step={0.5}
            onChange={(v) => onChangeGeometry({ ...geometry, sweepDeg: v })}
          />
          <ParamSlider
            label="Dihedral Angle (°)"
            value={geometry.dihedralDeg}
            min={-4}
            max={12}
            step={0.2}
            onChange={(v) => onChangeGeometry({ ...geometry, dihedralDeg: v })}
          />
          <ParamSlider
            label="Root Airfoil t/c (%)"
            value={Number((geometry.thicknessToChordRoot * 100).toFixed(1))}
            min={7}
            max={20}
            step={0.2}
            onChange={(v) => onChangeGeometry({ ...geometry, thicknessToChordRoot: v / 100 })}
          />
          <ParamSlider
            label="Tip Airfoil t/c (%)"
            value={Number((geometry.thicknessToChordTip * 100).toFixed(1))}
            min={5}
            max={16}
            step={0.2}
            onChange={(v) => onChangeGeometry({ ...geometry, thicknessToChordTip: v / 100 })}
          />
          <ParamSlider
            label="Tip Twist Washout (°)"
            value={geometry.twistTipDeg}
            min={-6}
            max={4}
            step={0.2}
            onChange={(v) => onChangeGeometry({ ...geometry, twistTipDeg: v })}
          />
          <ParamSlider
            label="Winglet Height (m)"
            value={geometry.wingletHeightM}
            min={0.4}
            max={4.5}
            step={0.05}
            onChange={(v) => onChangeGeometry({ ...geometry, wingletHeightM: v })}
          />
          <ParamSlider
            label="Winglet Cant (°)"
            value={geometry.wingletCantDeg}
            min={0}
            max={75}
            step={1}
            onChange={(v) => onChangeGeometry({ ...geometry, wingletCantDeg: v })}
          />
        </div>
      </AccordionSection>

      {/* 2. Wing Box Geometry (Spars & Caps) */}
      <AccordionSection
        title="Wing Box Geometry (Spars & Caps)"
        isOpen={openGroups.wingbox}
        onToggle={() => toggleGroup('wingbox')}
      >
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">Main Spar Count</span>
            <div className="flex gap-1">
              {([2, 3] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => onChangeSpar({ ...spar, sparCount: cnt })}
                  className={`px-2.5 py-0.5 rounded border text-[11px] cursor-pointer ${
                    spar.sparCount === cnt
                      ? 'bg-sky-600 border-sky-500 text-white'
                      : 'bg-[#151C28] border-slate-700 text-slate-300'
                  }`}
                >
                  {cnt} Spars
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-[11px] text-slate-400 block mb-1">Spar Cross-Section</span>
            <select
              aria-label="Spar cross section profile"
              value={spar.profile}
              onChange={(e) =>
                onChangeSpar({ ...spar, profile: e.target.value as SparProfileType })
              }
              className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="i-beam">I-Beam Spar</option>
              <option value="c-channel">C-Channel Spar</option>
              <option value="hat-section">Hat Section Spar</option>
              <option value="box-beam">Box Beam Spar</option>
              <option value="built-up">Built-Up Twin-Web Spar</option>
            </select>
          </label>

          <ParamSlider
            label="Front Spar Pos (x/c)"
            value={spar.frontSparChordFrac}
            min={0.05}
            max={0.85}
            step={0.01}
            onChange={(v) => onChangeSpar({ ...spar, frontSparChordFrac: v })}
          />
          <ParamSlider
            label="Rear Spar Pos (x/c)"
            value={spar.rearSparChordFrac}
            min={0.1}
            max={0.95}
            step={0.01}
            onChange={(v) => onChangeSpar({ ...spar, rearSparChordFrac: v })}
          />

          {spar.sparCount === 3 && (
            <div className="space-y-2 pl-2 border-l border-slate-700">
              <ParamSlider
                label="Mid Spar Pos (x/c)"
                value={spar.intermediateSparChordFrac}
                min={0.15}
                max={0.85}
                step={0.01}
                onChange={(v) => onChangeSpar({ ...spar, intermediateSparChordFrac: v })}
              />
              <ParamSlider
                label="Mid Spar Span End (η)"
                value={spar.intermediateSparSpanEndEta}
                min={0.2}
                max={0.98}
                step={0.02}
                onChange={(v) => onChangeSpar({ ...spar, intermediateSparSpanEndEta: v })}
              />
            </div>
          )}

          <ParamSlider
            label="Spar Web Height Scale"
            value={spar.webHeightScale}
            min={0.65}
            max={0.98}
            step={0.01}
            onChange={(v) => onChangeSpar({ ...spar, webHeightScale: v })}
          />
          <ParamSlider
            label="Spar Web Thickness (mm)"
            value={spar.webThicknessMm}
            min={1}
            max={45}
            step={0.5}
            onChange={(v) => onChangeSpar({ ...spar, webThicknessMm: v })}
          />
          <ParamSlider
            label="Upper Cap Width (mm)"
            value={spar.upperCapWidthMm}
            min={30}
            max={280}
            step={5}
            onChange={(v) => onChangeSpar({ ...spar, upperCapWidthMm: v })}
          />
          <ParamSlider
            label="Upper Cap Thickness (mm)"
            value={spar.upperCapThicknessMm}
            min={2}
            max={60}
            step={1}
            onChange={(v) => onChangeSpar({ ...spar, upperCapThicknessMm: v })}
          />
          <ParamSlider
            label="Lower Cap Width (mm)"
            value={spar.lowerCapWidthMm}
            min={30}
            max={280}
            step={5}
            onChange={(v) => onChangeSpar({ ...spar, lowerCapWidthMm: v })}
          />
          <ParamSlider
            label="Lower Cap Thickness (mm)"
            value={spar.lowerCapThicknessMm}
            min={2}
            max={60}
            step={1}
            onChange={(v) => onChangeSpar({ ...spar, lowerCapThicknessMm: v })}
          />
          <ParamSlider
            label="Cap Spanwise Taper Ratio"
            value={spar.capSpanwiseTaperRatio}
            min={0.25}
            max={1.0}
            step={0.05}
            onChange={(v) => onChangeSpar({ ...spar, capSpanwiseTaperRatio: v })}
          />

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-300">Intersection Gussets</span>
            <input
              type="checkbox"
              aria-label="Include spar-rib intersection reinforcement gussets"
              checked={spar.includeReinforcementGussets}
              onChange={(e) =>
                onChangeSpar({ ...spar, includeReinforcementGussets: e.target.checked })
              }
              className="cursor-pointer"
            />
          </div>
        </div>
      </AccordionSection>

      {/* 3. Ribs */}
      <AccordionSection
        title="Ribs"
        isOpen={openGroups.ribs}
        onToggle={() => toggleGroup('ribs')}
      >
        <div className="space-y-2.5">
          <label className="block">
            <span className="text-[11px] text-slate-400 block mb-1">Generation Mode</span>
            <select
              aria-label="Rib generation mode"
              value={rib.generationMode}
              onChange={(e) =>
                onChangeRib({ ...rib, generationMode: e.target.value as RibGenerationMode })
              }
              className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="count">Uniform Rib Count</option>
              <option value="spacing">Fixed Rib Spacing (m)</option>
              <option value="user-defined">User-Defined Stations (η)</option>
            </select>
          </label>

          {rib.generationMode === 'count' && (
            <ParamSlider
              label="Rib Count"
              value={rib.ribCount}
              min={4}
              max={60}
              step={1}
              onChange={(v) => onChangeRib({ ...rib, ribCount: Math.round(v) })}
            />
          )}

          {rib.generationMode === 'spacing' && (
            <ParamSlider
              label="Rib Spacing (m)"
              value={rib.ribSpacingM}
              min={0.25}
              max={2.5}
              step={0.05}
              onChange={(v) => onChangeRib({ ...rib, ribSpacingM: v })}
            />
          )}

          {rib.generationMode === 'user-defined' && (
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400 block">
                Station η List (0.05 .. 0.98)
              </span>
              <input
                type="text"
                aria-label="User defined rib spanwise stations"
                value={userEtasText}
                onChange={(e) => setUserEtasText(e.target.value)}
                onBlur={() => {
                  const parsed = userEtasText
                    .split(',')
                    .map((s) => parseFloat(s.trim()))
                    .filter((n) => Number.isFinite(n));
                  if (parsed.length >= 2) {
                    onChangeRib({ ...rib, userDefinedEtas: parsed });
                  }
                }}
                className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 font-mono-tabular text-slate-100 text-[11px]"
              />
            </label>
          )}

          <label className="block">
            <span className="text-[11px] text-slate-400 block mb-1">Rib Profile</span>
            <select
              aria-label="Rib structural profile"
              value={rib.ribProfile}
              onChange={(e) =>
                onChangeRib({ ...rib, ribProfile: e.target.value as RibProfileType })
              }
              className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="lightened-truss">Lightened Web (Cutouts)</option>
              <option value="solid-web">Solid Plate Web</option>
              <option value="c-flanged">Flanged Sheet Rib</option>
            </select>
          </label>

          <ParamSlider
            label="Rib Thickness (mm)"
            value={rib.ribThicknessMm}
            min={1}
            max={20}
            step={0.5}
            onChange={(v) => onChangeRib({ ...rib, ribThicknessMm: v })}
          />
          <ParamSlider
            label="Rib Depth Scale"
            value={rib.ribHeightScale}
            min={0.7}
            max={0.98}
            step={0.02}
            onChange={(v) => onChangeRib({ ...rib, ribHeightScale: v })}
          />
          {rib.ribProfile === 'lightened-truss' && (
            <>
              <ParamSlider
                label="Cutout Holes per Rib"
                value={rib.cutoutHoleCount}
                min={0}
                max={5}
                step={1}
                onChange={(v) => onChangeRib({ ...rib, cutoutHoleCount: Math.round(v) })}
              />
              <ParamSlider
                label="Cutout Diameter Scale"
                value={rib.cutoutDiameterScale}
                min={0.3}
                max={1.2}
                step={0.05}
                onChange={(v) => onChangeRib({ ...rib, cutoutDiameterScale: v })}
              />
            </>
          )}
        </div>
      </AccordionSection>

      {/* 4. Wing Skin */}
      <AccordionSection
        title="Wing Skin"
        isOpen={openGroups.skins}
        onToggle={() => toggleGroup('skins')}
      >
        <div className="space-y-2.5">
          <ParamSlider
            label="Upper Skin Thickness (mm)"
            value={skinStringer.upperSkinThicknessMm}
            min={1}
            max={35}
            step={0.5}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, upperSkinThicknessMm: v })
            }
          />
          <ParamSlider
            label="Lower Skin Thickness (mm)"
            value={skinStringer.lowerSkinThicknessMm}
            min={1}
            max={35}
            step={0.5}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, lowerSkinThicknessMm: v })
            }
          />
          <ParamSlider
            label="Leading Edge Skin (mm)"
            value={skinStringer.leadingEdgeSkinThicknessMm}
            min={1}
            max={20}
            step={0.5}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, leadingEdgeSkinThicknessMm: v })
            }
          />
          <ParamSlider
            label="Trailing Edge Skin (mm)"
            value={skinStringer.trailingEdgeSkinThicknessMm}
            min={1}
            max={18}
            step={0.5}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, trailingEdgeSkinThicknessMm: v })
            }
          />

          <label className="block">
            <span className="text-[11px] text-slate-400 block mb-1">Upper Skin Material</span>
            <select
              aria-label="Upper skin material"
              value={skinStringer.upperSkinMaterialId}
              onChange={(e) =>
                onChangeSkinStringer({
                  ...skinStringer,
                  upperSkinMaterialId: e.target.value as MaterialId,
                })
              }
              className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              {MATERIALS_LIST.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] text-slate-400 block mb-1">Lower Skin Material</span>
            <select
              aria-label="Lower skin material"
              value={skinStringer.lowerSkinMaterialId}
              onChange={(e) =>
                onChangeSkinStringer({
                  ...skinStringer,
                  lowerSkinMaterialId: e.target.value as MaterialId,
                })
              }
              className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              {MATERIALS_LIST.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </AccordionSection>

      {/* 5. Stringers */}
      <AccordionSection
        title="Stringers"
        isOpen={openGroups.stringers}
        onToggle={() => toggleGroup('stringers')}
      >
        <div className="space-y-2.5">
          <label className="block">
            <span className="text-[11px] text-slate-400 block mb-1">Stringer Cross-Section</span>
            <select
              aria-label="Stringer profile"
              value={skinStringer.stringerProfile}
              onChange={(e) =>
                onChangeSkinStringer({
                  ...skinStringer,
                  stringerProfile: e.target.value as StringerProfileType,
                })
              }
              className="w-full bg-[#151C28] border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="z-section">Z-Stringer</option>
              <option value="hat-section">Hat Stringer</option>
              <option value="blade">Blade Stringer</option>
              <option value="l-section">L-Stringer</option>
            </select>
          </label>

          <ParamSlider
            label="Total Stringer Count"
            value={skinStringer.stringerCount}
            min={2}
            max={40}
            step={2}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, stringerCount: Math.round(v) })
            }
          />
          <ParamSlider
            label="Spacing Distribution"
            value={skinStringer.stringerSpacingFrac}
            min={0.5}
            max={1.0}
            step={0.02}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, stringerSpacingFrac: v })
            }
          />
          <ParamSlider
            label="Stringer Height (mm)"
            value={skinStringer.stringerHeightMm}
            min={15}
            max={120}
            step={2}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, stringerHeightMm: v })
            }
          />
          <ParamSlider
            label="Stringer Thickness (mm)"
            value={skinStringer.stringerThicknessMm}
            min={1}
            max={12}
            step={0.2}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, stringerThicknessMm: v })
            }
          />
          <ParamSlider
            label="Span Start (η)"
            value={skinStringer.stringerStartEta}
            min={0.0}
            max={0.4}
            step={0.02}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, stringerStartEta: v })
            }
          />
          <ParamSlider
            label="Span End (η)"
            value={skinStringer.stringerEndEta}
            min={0.5}
            max={0.99}
            step={0.01}
            onChange={(v) =>
              onChangeSkinStringer({ ...skinStringer, stringerEndEta: v })
            }
          />

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-400">Stringer Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Stringer color"
                value={skinStringer.stringerColorHex}
                onChange={(e) =>
                  onChangeSkinStringer({ ...skinStringer, stringerColorHex: e.target.value })
                }
                className="w-7 h-5 bg-transparent border border-slate-700 rounded cursor-pointer"
              />
              <span className="font-mono-tabular text-[10px] text-slate-300">
                {skinStringer.stringerColorHex}
              </span>
            </div>
          </div>
        </div>
      </AccordionSection>
    </aside>
  );
};

const AccordionSection: React.FC<{
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, isOpen, onToggle, children }) => (
  <div className="border-b border-slate-800">
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={onToggle}
      className="w-full px-3 py-2.5 flex items-center justify-between text-left bg-[#0F1521] hover:bg-[#151C28] transition-colors cursor-pointer"
    >
      <span className="font-semibold text-slate-200">{title}</span>
      {isOpen ? (
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
      ) : (
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
      )}
    </button>
    {isOpen && <div className="px-3 pb-3 pt-1 bg-[#0B0F17]/40">{children}</div>}
  </div>
);

const ParamSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, onChange }) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-400">{label}</span>
      <input
        type="number"
        value={Number(value.toFixed(3))}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          if (!Number.isNaN(parsed)) {
            onChange(Math.max(min, Math.min(max, parsed)));
          }
        }}
        className="w-20 bg-[#151C28] border border-slate-700 rounded px-1.5 py-0.5 text-right font-mono-tabular text-slate-100 text-[11px]"
      />
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1"
    />
  </label>
);
