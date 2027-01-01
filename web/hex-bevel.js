/**
 * Line sets for the bevel page, sorted by role from the tri order that
 * `HGridLayout::owned_tris_into` documents. No engine imports, so it runs
 * under plain node.
 */

const FLOATS_PER_TRI = 9;
const FACE_TRIS = 6, QUADS_PER_CELL = 3, JUNCTIONS_PER_CELL = 2;

/** What the page draws side by side for each `bevel` choice. */
export const VARIANTS = {
  both: ["higher", "lower"],
  higher: ["higher"],
  lower: ["lower"],
  off: ["off"],
};

/**
 * Split a chunk's tris into the lines of its wireframe.
 *
 * @param {object} chunk
 * @param {Float32Array} chunk.own `own_tris()`: per own cell, 6 face tris, 3 gap quads, 2 junctions.
 * @param {Float32Array} chunk.seam `entangled_seam_tris()`: per ring cell, its quads then its junctions.
 * @param {ArrayLike<number>} chunk.seamCounts `entangled_seam_counts()`: `[quad_tris, junction_tris, …]`.
 * @param {boolean} beveled 4 tris per quad and junction instead of 2 and 1.
 * @returns {{outline: Float32Array, bevel: Float32Array, diagonals: Float32Array}}
 *   Segments of 6 floats. `outline`: cell rims and the bridges across gaps.
 *   `bevel`: each quad's middle edge and each junction's centre tri.
 *   `diagonals`: face spokes and quad diagonals.
 */
export function wireLines({ own, seam, seamCounts }, beveled) {
  const [perQuad, perJunction] = beveled ? [4, 4] : [2, 1];
  const outline = [], bevel = [], diagonals = [];
  const corner = (buf, t, i) => buf.subarray(t * FLOATS_PER_TRI + 3 * i, t * FLOATS_PER_TRI + 3 * i + 3);
  const path = (out, ...pts) => {
    for (let i = 1; i < pts.length; i++) out.push(...pts[i - 1], ...pts[i]);
  };

  const quad = (buf, t) => {
    const at = (k, i) => corner(buf, t + k, i);
    if (!beveled) { // [a,b,c] [a,c,d]
      const [a, b, c, d] = [at(0, 0), at(0, 1), at(0, 2), at(1, 2)];
      path(outline, a, b, c, d, a);
      path(diagonals, a, c);
      return;
    }
    // [a,m,n] [a,n,d] [m,b,c] [m,c,n]
    const [a, m, n, d, b, c] = [at(0, 0), at(0, 1), at(0, 2), at(1, 2), at(2, 1), at(2, 2)];
    path(outline, a, m, b, c, n, d, a);
    path(bevel, m, n);
    path(diagonals, a, n);
    path(diagonals, m, c);
  };
  // A junction's outer edges are bridges its quads already drew; only its centre tri is new.
  const junction = (buf, t) => {
    if (!beveled) return;
    const [ab, bc, ca] = [0, 1, 2].map((i) => corner(buf, t + 3, i));
    path(bevel, ab, bc, ca, ab);
  };
  const gaps = (buf, t, quadTris, junctionTris) => {
    for (let k = 0; k < quadTris; k += perQuad) quad(buf, t + k);
    for (let k = 0; k < junctionTris; k += perJunction) junction(buf, t + quadTris + k);
    return t + quadTris + junctionTris;
  };

  for (let t = 0; t < own.length / FLOATS_PER_TRI;) {
    for (let k = 0; k < FACE_TRIS; k++) path(diagonals, corner(own, t + k, 0), corner(own, t + k, 1));
    t = gaps(own, t + FACE_TRIS, QUADS_PER_CELL * perQuad, JUNCTIONS_PER_CELL * perJunction);
  }
  for (let i = 0, t = 0; i < seamCounts.length; i += 2) t = gaps(seam, t, seamCounts[i], seamCounts[i + 1]);

  return {
    outline: Float32Array.from(outline),
    bevel: Float32Array.from(bevel),
    diagonals: Float32Array.from(diagonals),
  };
}
