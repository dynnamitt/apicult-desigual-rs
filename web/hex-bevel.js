/**
 * Geometry bookkeeping for the bevel page: cuts a chunk's streams into cell
 * faces, gap quads and junctions by the tri order that
 * `HGridLayout::owned_tris_into` documents, and sorts their lines and tris by
 * role. No engine imports, so it runs under plain node.
 */
import { visibleSeamGroups } from "./hex-stream.js";

const FLOATS_PER_TRI = 9;
const FACE_TRIS = 6, QUADS_PER_CELL = 3, JUNCTIONS_PER_CELL = 2;

/** Three chunks that touch each other, so they share a corner as well as their sides. */
export const BEVEL_CHUNKS = [[0, 0], [1, 0], [0, 1]];
/** The colour of each chunk of {@link BEVEL_CHUNKS}, on the surface and in the sidebar. */
export const CHUNK_COLORS = [0x5cc49a, 0xe0935a, 0x7f93e0];

/**
 * One cell's face fan, one gap quad or one junction.
 * @typedef {{kind: "face"|"quad"|"junction", tris: Float32Array}} Piece
 */

/**
 * The pieces chunk `self` draws: everything it owns, and the seam pieces that
 * no other loaded chunk draws.
 *
 * @param {object} chunk
 * @param {Float32Array} chunk.own `chunk_own_tris`: per own cell, 6 face tris, 3 gap quads, 2 junctions.
 * @param {Float32Array} chunk.seam `chunk_entangled_seam_tris`: per ring cell, its quads then its junctions.
 * @param {ArrayLike<number>} chunk.seamCounts `chunk_entangled_seam_counts`: `[quad_tris, junction_tris, …]`.
 * @param {Int32Array|number[]} chunk.seamKeys `chunk_entangled_seam_keys`, parallel to `seam`.
 * @param {[number, number]} self the chunk's `(q, r)`
 * @param {Set<string>} loaded `chunkKey`s of the chunks in the scene
 * @param {boolean} beveled 4 tris per quad and junction instead of 2 and 1.
 * @returns {Piece[]}
 */
export function chunkPieces({ own, seam, seamCounts, seamKeys }, self, loaded, beveled) {
  const [perQuad, perJunction] = beveled ? [4, 4] : [2, 1];
  const pieces = [];
  // Cuts `count` tris from `t` on into pieces of `per`; returns the tri after them.
  const cut = (kind, buf, t, count, per, shown = () => true) => {
    for (const end = t + count; t < end; t += per) {
      if (shown(t)) pieces.push({ kind, tris: buf.subarray(t * FLOATS_PER_TRI, (t + per) * FLOATS_PER_TRI) });
    }
    return t;
  };

  for (let t = 0; t < own.length / FLOATS_PER_TRI;) {
    t = cut("face", own, t, FACE_TRIS, FACE_TRIS);
    t = cut("quad", own, t, QUADS_PER_CELL * perQuad, perQuad);
    t = cut("junction", own, t, JUNCTIONS_PER_CELL * perJunction, perJunction);
  }
  // Every tri of a seam piece has the same key, so its first one speaks for it.
  const visible = new Set(visibleSeamGroups(seamKeys, self, loaded)), shown = (t) => visible.has(t);
  for (let i = 0, t = 0; i < seamCounts.length; i += 2) {
    t = cut("quad", seam, t, seamCounts[i], perQuad, shown);
    t = cut("junction", seam, t, seamCounts[i + 1], perJunction, shown);
  }
  return pieces;
}

/**
 * The role of each tri, in piece order: `top` of a cell, `slope` of a gap
 * quad, `corner` of a junction, or `centre`, the tri a bevel adds inside one.
 *
 * @param {Piece[]} pieces
 * @returns {("top"|"slope"|"corner"|"centre")[]}
 */
export const triRoles = (pieces) => pieces.flatMap(({ kind, tris }) => {
  if (kind === "junction" && tris.length > FLOATS_PER_TRI) return ["corner", "corner", "corner", "centre"];
  const role = { face: "top", quad: "slope", junction: "corner" }[kind];
  return Array(tris.length / FLOATS_PER_TRI).fill(role);
});

/**
 * The lines that run across gaps from cell to cell, which a quad shares with
 * the junctions at its ends: `[end, end, middle]` per line. Without a bevel
 * the line is straight, so its middle is halfway.
 */
const bridges = ({ kind, tris }) => {
  const at = (t, i) => [...tris.subarray(t * FLOATS_PER_TRI + 3 * i, t * FLOATS_PER_TRI + 3 * i + 3)];
  const straight = (a, b) => [a, b, a.map((v, k) => (v + b[k]) / 2)];
  const count = tris.length / FLOATS_PER_TRI;
  if (kind === "face") return [];
  if (kind === "quad") {
    return count === 2
      ? [straight(at(0, 0), at(0, 1)), straight(at(0, 2), at(1, 2))]
      : [[at(0, 0), at(2, 1), at(0, 1)], [at(2, 2), at(1, 2), at(0, 2)]];
  }
  const [a, b, c] = count === 1 ? [at(0, 0), at(0, 1), at(0, 2)] : [at(0, 0), at(1, 1), at(2, 2)];
  return count === 1
    ? [straight(a, b), straight(b, c), straight(c, a)]
    : [[a, b, at(3, 0)], [b, c, at(3, 1)], [c, a, at(3, 2)]];
};

/**
 * Holes between pieces whose bevels differ: both draw the same line across a
 * gap, but bend it to a different height in the middle.
 *
 * @param {Piece[]} pieces every piece in the scene, from all chunks
 * @returns {{ends: number[][], middles: number[][], height: number}[]}
 *   Each hole is the sliver `ends[0], middles[0], ends[1], middles[1]`.
 */
export function findCracks(pieces) {
  const seen = new Map(), cracks = [];
  for (const [a, b, middle] of pieces.flatMap(bridges)) {
    const key = [a.join(), b.join()].sort().join("|");
    if (!seen.has(key)) { seen.set(key, middle); continue; }
    const other = seen.get(key), height = Math.abs(middle[1] - other[1]);
    if (height > 0) cracks.push({ ends: [a, b], middles: [other, middle], height });
  }
  return cracks;
}

/**
 * The pieces' tris as one position list, each turned around: the library's
 * tris wind clockwise seen from above, so their normals would point down.
 *
 * @param {Piece[]} pieces
 * @returns {number[]} 9 floats per tri, in piece order
 */
export const facingUp = (pieces) => pieces.flatMap(({ tris }) => {
  const out = [];
  for (let i = 0; i < tris.length; i += FLOATS_PER_TRI) {
    for (const v of [0, 6, 3]) out.push(...tris.subarray(i + v, i + v + 3));
  }
  return out;
});

/**
 * The lines of the pieces' wireframe.
 *
 * @param {Piece[]} pieces
 * @returns {{outline: number[], bevel: number[], diagonals: number[]}}
 *   Segments of 6 floats. `outline`: cell rims and the bridges across gaps.
 *   `bevel`: each quad's middle edge and each junction's centre tri.
 *   `diagonals`: face spokes and quad diagonals.
 */
export function wireLines(pieces) {
  const outline = [], bevel = [], diagonals = [];
  const path = (out, ...pts) => {
    for (let i = 1; i < pts.length; i++) out.push(...pts[i - 1], ...pts[i]);
  };
  for (const { kind, tris } of pieces) {
    const at = (t, i) => tris.subarray(t * FLOATS_PER_TRI + 3 * i, t * FLOATS_PER_TRI + 3 * i + 3);
    const count = tris.length / FLOATS_PER_TRI;
    if (kind === "face") {
      for (let t = 0; t < count; t++) path(diagonals, at(t, 0), at(t, 1));
    } else if (kind === "quad" && count === 2) { // [a,b,c] [a,c,d]
      const [a, b, c, d] = [at(0, 0), at(0, 1), at(0, 2), at(1, 2)];
      path(outline, a, b, c, d, a);
      path(diagonals, a, c);
    } else if (kind === "quad") { // [a,m,n] [a,n,d] [m,b,c] [m,c,n]
      const [a, m, n, d, b, c] = [at(0, 0), at(0, 1), at(0, 2), at(1, 2), at(2, 1), at(2, 2)];
      path(outline, a, m, b, c, n, d, a);
      path(bevel, m, n);
      path(diagonals, a, n);
      path(diagonals, m, c);
    } else if (count === 4) { // A junction's outer edges are bridges its quads already drew; only its centre tri is new.
      path(bevel, at(3, 0), at(3, 1), at(3, 2), at(3, 0));
    }
  }
  return { outline, bevel, diagonals };
}
