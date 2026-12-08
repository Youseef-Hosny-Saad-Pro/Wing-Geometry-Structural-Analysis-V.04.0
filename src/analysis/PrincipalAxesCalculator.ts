import { PrincipalProperties } from '../types/analysis';

/**
 * Calculates principal moments of area (I1 >= I2) and principal axis orientation
 * from centroidal (Ixx, Iyy, Ixy).
 * Sign convention: Ixy = int(x*y dA).
 * Principal axis 1 orientation relative to centroidal +X axis:
 *   theta_p = 0.5 * atan2(-2 * Ixy, Ixx - Iyy)
 */
export function computePrincipalAxes(
  ixxM4: number,
  iyyM4: number,
  ixyM4: number
): PrincipalProperties {
  const avg = 0.5 * (ixxM4 + iyyM4);
  const diff = 0.5 * (ixxM4 - iyyM4);
  const radius = Math.sqrt(diff * diff + ixyM4 * ixyM4);

  const i1M4 = avg + radius;
  const i2M4 = avg - radius;

  // When section is isotropic (diff == 0 and Ixy == 0), principal angle is 0 deg
  const principalAngleRad =
    radius <= 1e-20 ? 0 : 0.5 * Math.atan2(-2 * ixyM4, ixxM4 - iyyM4);
  const principalAngleDeg = (principalAngleRad * 180) / Math.PI;
  const minorAxisAngleDeg = principalAngleDeg + 90;

  return {
    i1M4,
    i2M4,
    principalAngleRad,
    principalAngleDeg,
    minorAxisAngleDeg,
  };
}
