# AeroWing Studio

**Phase 1 — Parametric 3D Aircraft Wing Box CAD Modeler & Internal Structural Geometry Engine (Boeing 737-800)**

[![Owner & Developer](https://img.shields.io/badge/Owner%20%26%20Developer-Eng.%20Yosef%20Hosny%20Saad-0ea5e9?style=flat-square)](#author--ownership)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL%203D-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](LICENSE)

**AeroWing Studio (Phase 1)** is an interactive browser-based 3D aircraft wing box CAD modeling environment built with **Three.js**, **React**, **TypeScript**, and **Tailwind CSS**. Centered on the **Boeing 737-800** (alongside nine additional commercial aircraft presets), it builds a parametric internal structural assembly—comprising swept/tapered main spars, separate upper/lower spar caps, local intersection gussets, ribs with lightening holes, separate aerodynamic skins, longitudinal stringers, and a blended winglet—with full component selection, CAD hierarchy management, geometric validation, and `.GLB` / `.CSV` / `.JSON` / `.PNG` exports.

---

## Visual Showcase

### 1. 3D Boeing 737-800 Wing Box Modeler & Geometric Cross-Section Slice
Interactive Three.js assembly displaying the swept and dihedral wing planform, fuselage carry-through stub, blended winglet, synchronized spanwise section cutting plane ($\eta = 50\%$), live geometric cross-section SVG, and parametric geometry controls.

![3D Boeing 737-800 Wing Box Modeler](docs/screenshots/01-3d-cad-modeler.png)

### 2. Exploded Wing Box Assembly
Parametric exploded-view visualization separating the upper/lower skins, leading/trailing edges, front/rear spar webs, upper/lower spar caps, longitudinal stringers, wing ribs, and winglet—with individual group explode multipliers and animation playback.

![Exploded Wing Box Assembly](docs/screenshots/02-exploded-wing-box.png)

### 3. Internal Structural Inspection & Component Inspector
Internal visualization mode isolating the spars, ribs, and stringers while allowing raycast 3D picking or CAD tree selection of individual parts (e.g., `Rib 005`), live renaming, material/color/opacity overrides, component isolation, and future-phase mesh region tagging.

![Internal Structural Inspection and Component Inspector](docs/screenshots/03-internal-rib-inspector.png)

### 4. Reference Aircraft Geometry & Provenance Registry
Dedicated Reference Data registry distinguishing **Published** manufacturer aerodynamic parameters (wingspan, wing area, sweep, dihedral, MAC) from **Est. Engineering** internal wing-box approximations—ensuring transparent, editable modeling assumptions.

![Reference Aircraft Geometry and Provenance Registry](docs/screenshots/04-reference-data-provenance.png)

---

## Phase 1 Capabilities

- **Parametric Wing Geometry Engine (`src/geometry/`)**:
  - Live parametric control over wingspan, root chord, tip chord, quarter-chord sweep, dihedral, twist, airfoil root/tip thickness ratio ($t/c$), winglet height/cant/sweep/toe, and fuselage root stub dimensions.
  - Dependency-aware dirty-group rebuilding (`skins`, `spars`, `ribs`, `stringers`, `winglet`, `fuselage`) so only modified structural assemblies regenerate in Three.js.
  - Automated **Mean Aerodynamic Chord (MAC)** and trapezoidal planform metrics calculation.
- **Complete Internal Wing-Box Structural Components**:
  - **Main Spars & Caps**: Front, rear, and optional intermediate (3rd) spar with selectable cross-section profiles (**I-Beam**, **C-Channel**, **Hat Section**, **Box Beam**, **Built-Up Spar**), variable spanwise height, independent upper/lower spar cap widths/thicknesses/taper, and optional intersection gussets.
  - **Wing Ribs**: Automatic distribution by rib count, uniform spacing, or user-defined $\eta$ stations; each rib conforms to the local supercritical airfoil profile between front and rear spars and includes configurable lightening-hole cutouts.
  - **Separate Wing Skins**: Independent `Upper Skin`, `Lower Skin`, `Leading Edge`, and `Trailing Edge` structural objects with adjustable skin thickness and smooth lofted surface continuity.
  - **Longitudinal Stringers**: Configurable upper/lower stringer counts, spacing mode, height, thickness, spanwise extent, and **Z-Stringer**, **Hat Stringer**, **Blade Stringer**, and **L-Stringer** profiles.
- **Interactive 3D CAD Viewport (`Three.js`)**:
  - **9 Visualization Modes**: `Complete`, `External`, `Internal`, `Transparent`, `Wireframe`, `Solid Shaded`, `Solid + Edges`, `Exploded`, and `Cross-Section`.
  - **Camera & Navigation**: `Iso`, `Top`, `Bottom`, `Front`, `Rear`, `Side`, `Fit`, `Reset`, Perspective/Orthographic toggle, Fullscreen mode, and Span Dimensions overlay.
  - **CAD Assembly Tree**: Search filter, Expand/Collapse/Show All, multi-select checkboxes, inline renaming, single-component isolation, and per-part visibility/opacity/color overrides.
- **Cross-Section Geometric Inspection & Validation**:
  - Dedicated 2D geometric cross-section view at any spanwise station $\eta \in [0, 1]$, inspecting local chord, airfoil thickness, wing-box width, front/rear spar heights, skin/web/cap thicknesses, and nearest rib station.
  - Real-time **Geometry Validation** catching invalid spar chord ordering, overlapping mid-spars, skin/cap clearance violations, out-of-range rib stations, and excessive stringer pitch.
- **Workflow & CAD Exports**:
  - Multi-step **Undo / Redo** history (`Ctrl+Z` / `Ctrl+Y`), JSON preset `Save` / `Load` / `Reset`, `SI (m, mm)` $\leftrightarrow$ `IMP (ft, in)` unit switching, and export to **`.GLB`** (full assembly or selected component via `GLTFExporter`), **`.CSV`** component schedule, **`.JSON`** configuration/part metadata, and **`.PNG`** viewport snapshot.

---

## Scope & Engineering Assumptions

> **Phase 1 Scope Notice:** This release implements **exclusively Phase 1 parametric geometry and 3D structural CAD modeling**. Stress analysis ($\sigma$, $\tau$, von Mises), shear flow ($VQ/It$, Bredt–Batho), torsional stiffness, buckling, finite element analysis (FEA), aerodynamic lift/load distributions, and composite laminate calculations are intentionally **not** included in Phase 1. Structural components attach `futurePhase2Ready` mesh/region metadata hooks so downstream analysis phases can connect directly without redesigning the geometry engine.

- External planform values (such as Boeing 737-800 wingspan $35.79\text{ m}$, reference area $124.6\text{ m}^2$, $25^\circ$ quarter-chord sweep, and $6^\circ$ dihedral) are sourced from public airport planning / type certificate references (`Published`).
- Proprietary manufacturer internal wing-box dimensions (spar chord ratios, rib spacing, stringer counts, skin/cap thicknesses, and airfoil $t/c$ envelope) are realistic engineering approximations (`Est. Engineering`) and remain fully editable in the CAD Modeler.

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20`
- **npm** `>= 10`

### Installation & Development

```bash
# Clone the repository
git clone https://github.com/<your-username>/aerowing-studio.git
cd aerowing-studio

# Install dependencies
npm install

# Start the local development server (http://localhost:3000)
npm run dev
```

### Unit Tests, Type-Checking & Production Build

```bash
# Run the Phase 1 parametric geometry & validation test suite
npx tsx --test src/geometry/phase1Geometry.test.ts

# Type-check with TypeScript
npm run lint

# Build production bundle
npm run build
```

---

## Project Structure

```text
├── docs/screenshots/                # Phase 1 README showcase screenshots
├── src/
│   ├── components/
│   │   ├── TopNavBar.tsx            # Workspace tabs, aircraft selector, Undo/Redo, SI/IMP & Save/Load
│   │   ├── LeftSidebar.tsx          # Hierarchical CAD Assembly Tree & Reference Data quick view
│   │   ├── WingViewport3D.tsx       # Three.js CAD viewport, 9 render modes, camera presets & Explode HUD
│   │   ├── RightSidebar.tsx         # Selected Component Inspector & 5 parametric geometry accordions
│   │   ├── BottomWorkspacePanel.tsx # 2D geometric Cross-Section SVG, Validation & Component Schedule
│   │   ├── ReferenceDataView.tsx    # Full aircraft geometry & data provenance registry
│   │   └── ExportModal.tsx          # .GLB, .CSV, .JSON & .PNG CAD export modal
│   ├── geometry/
│   │   ├── airfoilGenerator.ts      # Supercritical airfoil generator, sweep/dihedral frames & MAC
│   │   ├── wingGeometryEngine.ts    # Parametric wing-box assembly builder & dirty-group tracking
│   │   ├── crossSectionGenerator.ts # Spanwise 2D geometric slice generator
│   │   ├── geometryValidation.ts    # Structural CAD clearance & continuity validator
│   │   └── phase1Geometry.test.ts   # Automated node:test unit suite (6 suites)
│   ├── engineering/
│   │   └── defaultState.ts          # Boeing 737-800 Phase 1 baseline configuration & presets
│   ├── three/
│   │   └── WingSceneManager.ts      # Three.js scene graph, raycasting, explode offsets & GLB exporter
│   ├── data/
│   │   ├── aircraftDatabase.ts      # Boeing 737-800 + 9 commercial aircraft presets with provenance
│   │   └── materialsDatabase.ts     # Aerospace physical materials catalog (density & CAD colors)
│   ├── types/engineering.ts         # Phase 1 TypeScript CAD & parametric geometry interfaces
│   └── utils/
│       ├── exportUtils.ts           # GLB, CSV, JSON & PNG export helpers
│       └── units.ts                 # SI (m, mm) / Imperial (ft, in) unit conversions
├── LICENSE
└── package.json
```

---

## Author & Ownership

**Owner & Developer:** **Eng. Yosef Hosny Saad**

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
