import { WingGeometryParams } from '../types/engineering';

export interface AirfoilSample {
  xc: number;
  yUpper: number;
  yLower: number;
  camber: number;
  thicknessHalf: number;
}

export interface WingStationFrame {
  eta: number;
  chordM: number;
  thicknessM: number;
  thicknessToChord: number;
  xSpan: number;
  yVertical: number;
  zLeadingEdge: number;
  twistRad: number;
  twistDeg: number;
}

/**
 * Supercritical commercial transport airfoil surface coordinates at normalized chord x/c in [0, 1].
 * Returns yUpper, yLower, camber, and half-thickness as fractions of local chord.
 */
export function evaluateSupercriticalAirfoil(
  xc: number,
  thicknessToChord: number
): AirfoilSample {
  const x = Math.max(0, Math.min(1, xc));
  const tc = Math.max(0.01, thicknessToChord);

  const yt =
    5 *
    tc *
    (0.2969 * Math.sqrt(x) -
      0.126 * x -
      0.3516 * x * x +
      0.2843 * x * x * x -
      0.1015 * x * x * x * x);

  const camber =
    0.018 * (4 * x * (1 - x)) - 0.012 * Math.sin(Math.PI * Math.pow(x, 1.8));

  return {
    xc: x,
    yUpper: camber + yt,
    yLower: camber - yt,
    camber,
    thicknessHalf: yt,
  };
}

/**
 * Computes world-space wing station frame (x = spanwise, y = vertical, z = chordwise aft)
 * at spanwise location yM in [0, semiSpanM].
 */
export function getWingStationFrame(
  yM: number,
  semiSpanM: number,
  geom: WingGeometryParams
): WingStationFrame {
  const safeSemi = Math.max(1e-6, semiSpanM);
  const eta = Math.max(0, Math.min(1, yM / safeSemi));
  const chordM = geom.rootChordM + (geom.tipChordM - geom.rootChordM) * eta;
  const tc =
    geom.thicknessToChordRoot + (geom.thicknessToChordTip - geom.thicknessToChordRoot) * eta;
  const thicknessM = chordM * tc;

  const sweepRad = (geom.sweepDeg * Math.PI) / 180;
  const dihedralRad = (geom.dihedralDeg * Math.PI) / 180;

  const rootQuarterZ = 0.25 * geom.rootChordM;
  const localQuarterZ = rootQuarterZ + Math.tan(sweepRad) * yM;
  const zLeadingEdge = localQuarterZ - 0.25 * chordM;

  // Dihedral begins outside the fuselage carry-through junction
  const effectiveSpanForDihedral = Math.max(0, yM - geom.fuselageHalfWidthM * 0.65);
  const yVertical = Math.tan(dihedralRad) * effectiveSpanForDihedral;

  const twistDeg = geom.twistTipDeg * eta;
  const twistRad = (twistDeg * Math.PI) / 180;

  return {
    eta,
    chordM,
    thicknessM,
    thicknessToChord: tc,
    xSpan: yM,
    yVertical,
    zLeadingEdge,
    twistRad,
    twistDeg,
  };
}

/**
 * Generates ordered closed airfoil section points for a given thickness-to-chord ratio.
 */
export function sampleAirfoilSection(
  thicknessToChord: number,
  localChordM: number,
  chordPoints = 32
): Array<{ xc: number; zM: number; yUpperM: number; yLowerM: number }> {
  const pts: Array<{ xc: number; zM: number; yUpperM: number; yLowerM: number }> = [];
  const n = Math.max(8, chordPoints);
  for (let i = 0; i <= n; i++) {
    // Cosine clustering near leading edge for smooth aerodynamic curvature
    const beta = (i / n) * Math.PI;
    const xc = 0.5 * (1 - Math.cos(beta));
    const af = evaluateSupercriticalAirfoil(xc, thicknessToChord);
    pts.push({
      xc,
      zM: xc * localChordM,
      yUpperM: af.yUpper * localChordM,
      yLowerM: af.yLower * localChordM,
    });
  }
  return pts;
}

export function computeMeanAerodynamicChord(rootChordM: number, tipChordM: number): number {
  const cr = Math.max(0.01, rootChordM);
  const lambda = Math.max(0.01, tipChordM / cr);
  return (2 / 3) * cr * ((1 + lambda + lambda * lambda) / (1 + lambda));
}
