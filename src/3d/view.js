/** Stage E0 – free orthographic camera for the 3D test rig.
 *
 * World (same as the 2D rig): x forward (the dog faces +x), y down,
 * z away from the viewer; the near legs have negative z.
 *   yaw    turns the dog about the vertical axis; 0° = today's side view,
 *          +90° = the dog faces the viewer.
 *   pitch  tilts the camera down (0° = eye level, 90° = straight from above).
 * Screen: x right, y down, plus a depth value (larger = farther away).
 */
export const PIVOT = Object.freeze([480, 483, 0]);

export function view({ yaw = 0, pitch = 0, pivot = PIVOT } = {}) {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
  const M = [
    [cy, 0, sy],
    [sy * sp, cp, -cy * sp],
    [-sy * cp, sp, cy * cp],
  ];
  const [ox, oy, oz] = pivot;
  const project = (x, yy, z = 0) => {
    const X = x - ox, Y = yy - oy, Z = z - oz;
    return {
      x: ox + M[0][0] * X + M[0][1] * Y + M[0][2] * Z,
      y: oy + M[1][0] * X + M[1][1] * Y + M[1][2] * Z,
      d: M[2][0] * X + M[2][1] * Y + M[2][2] * Z,
    };
  };
  return { M, project, yaw, pitch };
}
