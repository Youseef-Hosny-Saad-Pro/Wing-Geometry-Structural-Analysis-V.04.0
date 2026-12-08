# MASTER PROMPT: Advanced Aircraft Wing Structural Analysis & 3D Design Application Using Three.js

## 1. Project Overview

Develop a complete, professional-grade web application using **Three.js, JavaScript, HTML5, CSS3, and modern engineering calculation libraries** for the structural design, analysis, and visualization of commercial aircraft wings.

The application must combine:

1. Interactive 3D aircraft wing modeling.
2. Internal wing structural construction visualization.
3. Structural load calculations.
4. Wing spar and rib engineering design.
5. Shear Force Diagram (SFD).
6. Bending Moment Diagram (BMD).
7. Wing deflection and stress analysis.
8. Structural material selection and comparison.
9. Interactive engineering parameter editing.
10. A library of 10 famous commercial aircraft wings for comparative engineering studies.

The primary reference aircraft must be the:

**Boeing 737-800.**

The application must be designed as an educational and engineering analysis platform, with a professional interface inspired by commercial aerospace engineering software.

---

# 2. Main Application Architecture

Organize the application into the following main workspaces:

### Workspace A: Aircraft Wing Selection

Provide a database containing 10 famous commercial aircraft.

Each aircraft must have its own reference wing geometry and engineering data.

Include:

1. Boeing 737-800
2. Boeing 747-400
3. Boeing 777-300ER
4. Boeing 787-9
5. Airbus A320neo
6. Airbus A330-300
7. Airbus A350-900
8. Airbus A380-800
9. Embraer E190-E2
10. Airbus A220-300

For each aircraft, provide:

- Aircraft manufacturer.
- Aircraft designation.
- Wingspan.
- Wing reference area.
- Wing aspect ratio.
- Mean aerodynamic chord.
- Root chord.
- Tip chord.
- Wing sweep angle.
- Wing dihedral angle.
- Wing taper ratio.
- Wing thickness-to-chord ratio.
- Number of main spars.
- Wing structural configuration.
- Available material information.
- Reference operating weight.
- Maximum takeoff weight.

IMPORTANT:

Use technically verified reference data wherever possible.

Clearly distinguish between published aircraft specifications, estimated geometric parameters, and assumed structural design parameters.

Do not invent proprietary structural information and present it as authentic manufacturer data.

For unavailable internal structural dimensions, generate a clearly labeled engineering approximation that can be modified by the user.

---

# 3. Three.js Interactive 3D Wing Viewer

Create a sophisticated Three.js viewport showing the selected aircraft wing.

The Boeing 737-800 wing must be the default model.

### External Wing Geometry

Display:

- Wing aerodynamic surface.
- Leading edge.
- Trailing edge.
- Wing root.
- Wing tip.
- Wing sweep.
- Wing dihedral.
- Winglets.
- Control surfaces.
- Flaps.
- Slats.
- Ailerons.

The geometry should reflect the selected aircraft's approximate real-world proportions.

### Internal Structural Construction

Allow the user to switch between different visualization modes:

1. External aerodynamic surface.
2. Internal structural configuration.
3. External surface with transparent fuselage-side attachment.
4. Complete wing construction.
5. Structural wireframe.
6. Individual component inspection.

Show the internal construction components:

- Front spar.
- Rear spar.
- Main spars.
- Intermediate spars, if applicable.
- Wing ribs.
- Stringers.
- Upper skin.
- Lower skin.
- Spar caps.
- Spar webs.
- Wing box.
- Wing-to-body attachment.
- Fuel tank boundaries.
- Wing reinforcement structures.

Allow the user to:

- Hide or show individual components.
- Change component transparency.
- Isolate a selected component.
- Highlight a selected spar or rib.
- Explode the wing structure.
- Rotate, zoom, and pan.
- Switch between orthographic and perspective cameras.
- Display dimensions and engineering annotations.

Provide a component tree similar to professional CAD software.

---

# 4. Wing Structural Design Module

Develop an engineering module for designing and analyzing the wing's primary structural elements.

### A. Spar Design

Allow the user to define:

- Number of spars.
- Spar positions along the chord.
- Spar web height.
- Spar web thickness.
- Upper spar cap dimensions.
- Lower spar cap dimensions.
- Spar cross-sectional geometry.
- Material selection.

Support common structural cross-sections:

- I-beam.
- C-channel.
- Hat section.
- Box beam.
- Built-up spar.

Display the selected spar's cross-section in a dedicated engineering viewport.

Calculate:

- Cross-sectional area.
- Centroid.
- Second moment of area.
- Section modulus.
- Polar moment of inertia where applicable.
- Mass per unit length.
- Bending stress.
- Shear stress.
- Maximum allowable stress.
- Safety factor.

### B. Wing Rib Design

Provide adjustable parameters:

- Rib spacing.
- Rib thickness.
- Rib height.
- Rib profile.
- Rib material.
- Number of ribs.
- Rib locations.

Calculate approximate rib loads and support reactions based on the selected structural model.

### C. Wing Skin and Stringers

Allow adjustment of:

- Upper skin thickness.
- Lower skin thickness.
- Stringer count.
- Stringer spacing.
- Stringer cross-section.
- Skin material.
- Stringer material.

Calculate approximate skin stresses and structural mass.

---

# 5. Aerodynamic and Structural Loading Module

Implement a configurable aerodynamic loading model.

The user must be able to specify:

- Aircraft weight.
- Maximum takeoff weight.
- Load factor.
- Ultimate load factor.
- Air density.
- Flight velocity.
- Angle of attack.
- Lift coefficient.
- Wing area.
- Gravity acceleration.
- Fuel distribution.
- Engine weight and position.
- Distributed structural weight.

Calculate the total aerodynamic lift.

Use the selected aircraft's reference wing geometry.

### Load Cases

Provide predefined load cases:

1. 1g level flight.
2. Positive maneuver loading.
3. Negative maneuver loading.
4. Gust loading.
5. Symmetrical wing loading.
6. Asymmetrical wing loading.
7. Custom user-defined loading.

The user must be able to modify the load factor and immediately see its effect on the wing.

### Spanwise Lift Distribution

Support multiple aerodynamic load distribution models:

- Elliptical distribution.
- Uniform distribution.
- Trapezoidal distribution.
- User-defined distribution.
- Simplified aerodynamic distribution based on local chord.

Clearly explain the assumptions and limitations of each model.

Display the spanwise aerodynamic loading as a colored 3D distribution.

---

# 6. Shear Force Diagram (SFD)

Implement a complete spanwise shear force calculation.

Treat the wing as a cantilever beam fixed at the wing root for the simplified structural model.

Calculate shear force along the semi-span using the applied distributed aerodynamic loads and concentrated loads.

Include:

- Distributed aerodynamic lift.
- Wing structural weight.
- Fuel weight.
- Engine weight.
- Additional concentrated loads.
- Root reaction force.

Generate an interactive Shear Force Diagram.

Requirements:

- Horizontal axis: Distance from wing root.
- Vertical axis: Shear force.
- Engineering units: N or kN.
- Clearly marked root and wing tip.
- Positive and negative shear regions.
- Maximum positive shear.
- Maximum negative shear.
- Root shear force.

The diagram must update automatically when the user changes any load parameter.

Provide numerical values at selectable spanwise stations.

---

# 7. Bending Moment Diagram (BMD)

Implement bending moment calculations along the wing span.

Use the integrated shear force distribution and appropriate boundary conditions.

Calculate:

- Bending moment at the wing root.
- Bending moment at intermediate stations.
- Bending moment at the wing tip.
- Maximum positive bending moment.
- Maximum negative bending moment.

Generate a professional Bending Moment Diagram.

Requirements:

- Horizontal axis: Distance from wing root.
- Vertical axis: Bending moment.
- Units: N·m or kN·m.
- Clearly distinguish positive and negative bending moments.
- Display maximum bending moment.
- Show the selected spanwise station and its corresponding value.

The BMD and SFD must remain mathematically consistent.

Implement numerical integration with sufficient resolution along the wing span.

---

# 8. Wing Stress and Structural Safety Analysis

Calculate the primary structural stresses resulting from the applied loading.

### Bending Stress

Use the appropriate beam bending relationship:

σ = M × y / I

Where:

- M = Bending moment.
- y = Distance from the neutral axis.
- I = Second moment of area.

### Shear Stress

Implement appropriate shear stress calculations using:

τ = VQ / (It)

Where:

- V = Shear force.
- Q = First moment of area.
- I = Second moment of area.
- t = Local section thickness.

For thin-walled closed wing-box structures, provide an optional advanced shear-flow analysis module.

### Structural Safety

Calculate:

- Maximum tensile stress.
- Maximum compressive stress.
- Maximum shear stress.
- Yield margin.
- Ultimate strength margin.
- Factor of safety.
- Critical structural location.

Display structural results using color-coded stress maps on the 3D wing.

Allow the user to select a particular spanwise section and inspect its stress distribution.

---

# 9. Wing Deflection and Structural Deformation

Implement a simplified beam-based wing deflection model.

Calculate:

- Vertical wing deflection.
- Wing-tip displacement.
- Wing bending deformation.
- Slope distribution.
- Maximum deflection location.

Use the relationship:

EI × d²w/dy² = M(y)

Apply suitable cantilever boundary conditions at the wing root.

Display the deformed wing shape in Three.js.

Provide a deformation scale slider to exaggerate deformation visually without changing the underlying calculated results.

Allow comparison between:

- Original wing geometry.
- Deformed wing geometry.

---

# 10. Engineering Materials Database

Include a selectable materials database:

### Aluminum Alloys

- 2024-T3.
- 2024-T351.
- 7075-T6.
- 7050-T7451.

### Titanium Alloys

- Ti-6Al-4V.

### Composite Materials

- Carbon Fiber Reinforced Polymer (CFRP).
- Glass Fiber Reinforced Polymer (GFRP).

For each material, include:

- Density.
- Young's modulus.
- Shear modulus.
- Poisson's ratio.
- Yield strength, where applicable.
- Ultimate tensile strength.
- Allowable stress assumptions.

Allow the user to assign different materials to:

- Spars.
- Ribs.
- Upper skin.
- Lower skin.
- Stringers.

Calculate structural weight and compare material alternatives.

Clearly distinguish isotropic metal assumptions from orthotropic composite behavior. Do not treat CFRP as an isotropic material in advanced composite analysis.

---

# 11. Engineering Charts and Results Dashboard

Create a dedicated analysis dashboard containing:

1. Shear Force Diagram.
2. Bending Moment Diagram.
3. Wing Deflection Diagram.
4. Bending Stress Distribution.
5. Shear Stress Distribution.
6. Spanwise Lift Distribution.
7. Structural Weight Breakdown.
8. Material Comparison Chart.
9. Factor of Safety Distribution.

Use professional interactive charting, preferably Plotly.js or Chart.js.

Charts must update in real time when the engineering parameters change.

Allow users to hover over charts and inspect exact numerical values.

Add synchronized spanwise selection between the charts and the 3D wing model.

When a user selects a point on the BMD or SFD, highlight the corresponding position on the 3D wing.

---

# 12. Interactive Engineering Control Panel

Create a comprehensive engineering parameter panel.

Organize parameters into collapsible groups:

- Aircraft Selection.
- Wing Geometry.
- Flight Conditions.
- Load Cases.
- Aerodynamic Loading.
- Structural Components.
- Materials.
- Spar Design.
- Rib Design.
- Skin and Stringer Design.
- Analysis Settings.

Every parameter must be editable.

Use sliders, numerical input fields, dropdown menus, and toggles.

Provide:

- Default values.
- Minimum and maximum limits.
- Engineering units.
- Input validation.
- Reset to default.
- Save configuration.
- Load configuration.

Whenever a parameter changes, automatically recalculate the affected engineering results and update the charts and 3D visualization.

---

# 13. Comparative Aircraft Analysis

Create a comparison workspace where users can select two or more aircraft from the 10-aircraft database.

Compare:

- Wing span.
- Wing area.
- Aspect ratio.
- Taper ratio.
- Sweep angle.
- Wing loading.
- Structural weight estimates.
- Maximum root bending moment.
- Maximum root shear force.
- Wing-tip deflection.
- Maximum calculated stress.

Display comparative engineering charts and synchronized 3D wing models.

Clearly identify which values are published specifications and which are estimated results from the application's simplified structural models.

---

# 14. Software Architecture and Engineering Calculation Engine

Separate the application into independent modules.

Suggested project structure:

```text
AircraftWingAnalysis/
│
├── index.html
├── package.json
├── vite.config.js
│
├── src/
│   ├── main.js
│   │
│   ├── core/
│   │   ├── Application.js
│   │   ├── EventManager.js
│   │   ├── StateManager.js
│   │   └── UnitsManager.js
│   │
│   ├── aircraft/
│   │   ├── AircraftDatabase.js
│   │   ├── WingGeometry.js
│   │   └── ReferenceAircraft.js
│   │
│   ├── three/
│   │   ├── SceneManager.js
│   │   ├── WingBuilder.js
│   │   ├── StructuralBuilder.js
│   │   ├── LoadVisualization.js
│   │   ├── StressVisualization.js
│   │   └── CameraController.js
│   │
│   ├── engineering/
│   │   ├── AerodynamicLoads.js
│   │   ├── LoadCases.js
│   │   ├── ShearForce.js
│   │   ├── BendingMoment.js
│   │   ├── SectionProperties.js
│   │   ├── StressAnalysis.js
│   │   ├── DeflectionAnalysis.js
│   │   ├── MaterialDatabase.js
│   │   └── StructuralWeight.js
│   │
│   ├── charts/
│   │   ├── SFDChart.js
│   │   ├── BMDChart.js
│   │   ├── DeflectionChart.js
│   │   └── StressCharts.js
│   │
│   ├── ui/
│   │   ├── Sidebar.js
│   │   ├── ControlPanel.js
│   │   ├── Dashboard.js
│   │   └── ResultsPanel.js
│   │
│   └── utils/
│       ├── MathUtils.js
│       ├── Validation.js
│       └── ExportUtils.js
│
└── data/
    ├── aircraft.json
    ├── materials.json
    └── loadCases.json
```

Keep the engineering calculations independent of Three.js rendering.

The calculation engine must be testable independently.

Use SI units internally throughout the application.

Implement consistent unit conversions for all displayed values.

---

# 15. Professional User Interface

Create a modern aerospace engineering interface.

Design inspiration:

- Siemens NX.
- CATIA.
- ANSYS Mechanical.
- Dassault Systèmes.
- Professional aircraft engineering workstations.

Suggested interface layout:

**Top Navigation Bar:**
- Application name.
- Selected aircraft.
- Active load case.
- Analysis status.
- Export options.

**Left Sidebar:**
- Aircraft library.
- Geometry settings.
- Structural components tree.
- Materials database.

**Center Viewport:**
- Large interactive Three.js wing model.

**Right Sidebar:**
- Engineering parameters.
- Load conditions.
- Structural results.

**Bottom Analysis Panel:**
- Shear Force Diagram.
- Bending Moment Diagram.
- Deflection and stress charts.

Support full-screen mode and adjustable panel sizes.

Make the interface responsive for desktop and tablet displays.

---

# 16. Export and Reporting

Provide professional engineering report generation.

Allow export of:

- Engineering calculation reports in PDF.
- Aircraft configuration in JSON.
- Numerical results in CSV.
- Wing geometry parameters.
- SFD and BMD charts as PNG.
- Structural design summaries.

The PDF report must include:

- Selected aircraft.
- Wing geometry.
- Material properties.
- Applied load cases.
- Calculation assumptions.
- Shear force results.
- Bending moment results.
- Stress results.
- Deflection results.
- Safety factor results.
- Engineering charts.
- 3D wing screenshots.

Include a clear warning that the application is an educational and preliminary design tool, not a certified aircraft structural substantiation system.

---

# 17. Engineering Verification and Testing

This is a critical requirement.

Do not create an application that only displays attractive 3D graphics and approximate charts.

The underlying calculations must be physically and mathematically consistent.

Implement automated tests for:

1. Cantilever beam under a uniform distributed load.
2. Cantilever beam under a concentrated tip load.
3. Elliptical distributed wing loading.
4. Combined aerodynamic lift and structural weight.
5. Engine concentrated weight.
6. Root bending moment calculation.
7. Shear force integration.
8. Bending moment integration.
9. Bending stress calculation.
10. Wing-tip deflection calculation.

Verify that:

- The derivative of bending moment is consistent with shear force, subject to the chosen sign convention.
- The derivative of shear force is consistent with distributed loading, subject to the chosen sign convention.
- The free-end boundary conditions are satisfied when no tip load or applied tip moment exists.
- Root reactions balance the total applied forces and moments.
- Units remain consistent throughout all calculations.
- Mesh and numerical integration refinement do not produce unexplained changes in results.

Provide numerical benchmark tests with known analytical solutions.

---

# 18. Development Instructions

Develop the application in clearly defined stages.

### Phase 1
Build the application architecture, user interface, and aircraft selection database.

### Phase 2
Create the Boeing 737-800 reference wing geometry using Three.js.

### Phase 3
Build the internal structural wing model, including spars, ribs, skins, and stringers.

### Phase 4
Implement aerodynamic and structural loading calculations.

### Phase 5
Implement Shear Force Diagram and Bending Moment Diagram calculations.

### Phase 6
Implement stress, safety factor, and wing deflection analysis.

### Phase 7
Integrate engineering charts with the 3D visualization.

### Phase 8
Add the remaining nine reference aircraft.

### Phase 9
Implement comparative analysis, reporting, and export features.

### Phase 10
Perform engineering verification, debugging, and performance optimization.

At the end of each phase:

- Provide the complete working source code.
- Explain the implemented functionality.
- Run the available tests.
- Identify any remaining limitations.
- Ensure the application runs before proceeding to the next phase.

Do not use placeholder functions for critical engineering calculations.

Do not omit source files or provide incomplete code snippets.

The final deliverable must be a complete, executable web application with all required project files and installation instructions.

**Primary Objective:**

Create an interactive aircraft wing engineering laboratory where users can select a famous commercial aircraft, inspect its 3D wing construction, modify its structural configuration, apply aerodynamic and inertial loads, calculate shear forces and bending moments, evaluate structural stresses and deflections, and visualize all results directly on the three-dimensional wing model.

The Boeing 737-800 must serve as the primary demonstration and reference aircraft throughout development.