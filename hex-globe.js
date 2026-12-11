/**
 * Pure geometry for the football globe (`hex-globe.html`): 20 flat chunks on
 * the faces of an icosahedron, with 12 holes where penta chunks come later
 * (issue #53). No engine, no wasm: node-tested in `hex-globe.test.mjs`.
 *
 * The chunk lattice carries the icosahedron net as a Goldberg (1,1) layout:
 * net vertices are the chunks with `(q - r) % 3 == 0` (the holes), and every
 * other chunk is the centroid of one net triangle (a face chunk). A face
 * chunk's 6 lattice neighbours are 3 holes and 3 face chunks, as on a football.
 */
import { chunkCenter } from "./hex-stream.js";

/** Chunk-lattice steps spanning the net: an edge of a net triangle. */
export const NET_E1 = [1, 1], NET_E2 = [-1, 2];

const mod3 = (n) => ((n % 3) + 3) % 3;

/**
 * True for a chunk that sits on an icosahedron vertex: a penta chunk, left out for now.
 * @param {number} q
 * @param {number} r
 */
export const isHoleChunk = (q, r) => mod3(q - r) === 0;

/**
 * Stand-in for the treadmill's loaded set, for `visibleSeamGroups`: every face
 * chunk counts as loaded, in any face's chart; holes never do.
 */
export const GLOBE_LOADED = {
  has: (key) => {
    const [q, r] = key.split(",").map(Number);
    return !isHoleChunk(q, r);
  },
};

/** Icosahedron, circumradius 1: north pole 0, upper ring 1..5 (azimuth 72i + 36°), lower ring 6..10 (72i), south pole 11. */
export const ICO_VERTS = (() => {
  const y = 1 / Math.sqrt(5), r = 2 / Math.sqrt(5), a = (k) => (k * 2 * Math.PI) / 5;
  return [
    [0, 1, 0],
    ...[0, 1, 2, 3, 4].map((i) => [r * Math.cos(a(i) + Math.PI / 5), y, r * Math.sin(a(i) + Math.PI / 5)]),
    ...[0, 1, 2, 3, 4].map((i) => [r * Math.cos(a(i)), -y, r * Math.sin(a(i))]),
    [0, -1, 0],
  ];
})();

/** Net vertex `V(i, j) = i·E1 + j·E2` in chunk coordinates. */
const netVertex = (i, j) => [i * NET_E1[0] + j * NET_E2[0], i * NET_E1[1] + j * NET_E2[1]];
/** Which icosahedron vertex net vertex `V(i, j)` lands on; rows j = 2 / 1 / 0 / -1 are pole, upper ring, lower ring, pole. */
const icoIndex = (i, j) => ({ 2: 0, 1: 1 + (((i % 5) + 5) % 5), 0: 6 + (((i % 5) + 5) % 5), [-1]: 11 })[j];

/**
 * The 20 faces of the net strip: 5 top, 10 middle, 5 bottom. Each has its 3
 * corners as chunk coordinates (`net`), the icosahedron vertices they land on
 * (`ico`), and its face chunk (`chunk`, the centroid).
 * @type {{net: [number, number][], ico: number[], chunk: [number, number]}[]}
 */
export const GLOBE_FACES = (() => {
  const up = (i, j) => [[i, j], [i + 1, j], [i, j + 1]];
  const down = (i, j) => [[i + 1, j], [i + 1, j + 1], [i, j + 1]];
  const tris = [];
  for (let i = 0; i < 5; i++) tris.push(up(i, 1), up(i, 0), down(i, 0), down(i, -1));
  return tris.map((ij) => {
    const net = ij.map(([i, j]) => netVertex(i, j));
    const chunk = [0, 1].map((k) => (net[0][k] + net[1][k] + net[2][k]) / 3);
    return { net, ico: ij.map(([i, j]) => icoIndex(i, j)), chunk };
  });
})();

const edgeKey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
const sameCoord = (a, b) => a[0] === b[0] && a[1] === b[1];

/**
 * Every icosahedron edge with its two faces, and whether the net keeps it
 * (both faces share the edge in the chunk lattice) or cuts it (the faces sit
 * apart in the net). A cut is `turned` when its two sides meet with a 60°
 * turn (10 of the 11); the other is the strip's wrap, a plain shift.
 * @type {{ico: [number, number], faces: [number, number], cut: boolean, turned: boolean}[]}
 */
export const GLOBE_EDGES = (() => {
  const byKey = new Map();
  GLOBE_FACES.forEach((f, fi) => {
    for (let k = 0; k < 3; k++) {
      const a = (k + 1) % 3, b = (k + 2) % 3, key = edgeKey(f.ico[a], f.ico[b]);
      if (!byKey.has(key)) byKey.set(key, { ico: [f.ico[a], f.ico[b]], sides: [] });
      byKey.get(key).sides.push({ fi, net: [f.net[a], f.net[b]], ico: [f.ico[a], f.ico[b]] });
    }
  });
  return [...byKey.values()].map(({ ico, sides: [s, t] }) => {
    const [ta, tb] = t.ico[0] === s.ico[0] ? t.net : [t.net[1], t.net[0]];
    const cut = !(sameCoord(s.net[0], ta) && sameCoord(s.net[1], tb));
    // A cut whose two copies differ by a plain lattice shift (the strip's wrap) keeps one frame; the rest turn 60°.
    const shift = cut && sameCoord([s.net[1][0] - s.net[0][0], s.net[1][1] - s.net[0][1]], [tb[0] - ta[0], tb[1] - ta[1]]);
    return { ico, faces: [s.fi, t.fi], cut, turned: cut && !shift };
  });
})();

/** For each face and corner k, the icosahedron vertex across the edge opposite k. */
const ACROSS = GLOBE_FACES.map((f, fi) => [0, 1, 2].map((k) => {
  const a = f.ico[(k + 1) % 3], b = f.ico[(k + 2) % 3];
  const e = GLOBE_EDGES.find((x) => edgeKey(...x.ico) === edgeKey(a, b));
  const other = GLOBE_FACES[e.faces[0] === fi ? e.faces[1] : e.faces[0]];
  return other.ico.find((i) => i !== a && i !== b);
}));

const bary = ([px, pz], [ax, az], [bx, bz], [cx, cz]) => {
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
  const w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
  return [w0, w1, 1 - w0 - w1];
};
const weigh = (w, P) => [0, 1, 2].map((t) => w[0] * P[0][t] + w[1] * P[1][t] + w[2] * P[2][t]);

/**
 * Build the map from a face chunk's world `(x, z)` onto the icosahedron.
 *
 * A face chunk reaches past its own triangle into the 3 triangles across its
 * edges (a hexagon round a triangle's centroid). Each of those is unfolded
 * next to the face in the flat lattice, so a point past an edge is weighed in
 * that unfolded triangle and lands on the true neighbouring face — across a
 * cut edge too, so the geometry closes even where the noise does not.
 *
 * @param {[number, number]} u world centre of chunk `(1, 0)` (`chunk_center`)
 * @param {[number, number]} v world centre of chunk `(0, 1)`
 * @returns {{edge: number, toIco: (fi: number, x: number, z: number) => number[]}}
 *   `edge` is a net edge's world length; `toIco` gives a point on the unit icosahedron.
 */
export function globeMap(u, v) {
  const flat = GLOBE_FACES.map((f) => f.net.map((c) => chunkCenter(c, u, v)));
  const edge = Math.hypot(...chunkCenter(NET_E1, u, v));
  const toIco = (fi, x, z) => {
    const F = flat[fi], f = GLOBE_FACES[fi], P = f.ico.map((i) => ICO_VERTS[i]);
    const w = bary([x, z], ...F);
    const k = w.indexOf(Math.min(...w));
    if (w[k] >= -1e-9) return weigh(w, P);
    const a = (k + 1) % 3, b = (k + 2) % 3;
    const far = [F[a][0] + F[b][0] - F[k][0], F[a][1] + F[b][1] - F[k][1]];
    return weigh(bary([x, z], F[a], F[b], far), [P[a], P[b], ICO_VERTS[ACROSS[fi][k]]]);
  };
  return { edge, toIco };
}

const ICO_EDGE = Math.hypot(...[0, 1, 2].map((t) => ICO_VERTS[0][t] - ICO_VERTS[1][t]));

/**
 * Lift a face chunk's flat tri buffer (`chunk_own_tris` layout, `(x, y, z)`
 * per corner with `y` the height) onto the globe.
 *
 * @param {Float32Array|number[]} tris
 * @param {number} fi face index into {@link GLOBE_FACES}
 * @param {ReturnType<typeof globeMap>} map
 * @param {{round: number, relief: number}} shape `round` blends icosahedron
 *   (0) to sphere (1); `relief` scales height, applied along the radius.
 * @returns {Float32Array}
 */
export function liftTris(tris, fi, map, { round, relief }) {
  const out = new Float32Array(tris.length), s = (ICO_EDGE / map.edge) * relief;
  for (let i = 0; i < tris.length; i += 3) {
    const p = map.toIco(fi, tris[i], tris[i + 2]), len = Math.hypot(...p);
    const scale = (1 - round) + round / len + (tris[i + 1] * s) / len;
    out[i] = p[0] * scale;
    out[i + 1] = p[1] * scale;
    out[i + 2] = p[2] * scale;
  }
  return out;
}

/**
 * Points along icosahedron edge `[a, b]`, rounded like the terrain, for a polyline.
 * @param {[number, number]} ico
 * @param {number} round
 * @param {number} [lift] radial factor so the line sits just above the cells
 * @param {number} [n] segments
 * @returns {number[][]}
 */
export function edgeLine([a, b], round, lift = 1.01, n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = [0, 1, 2].map((t) => ICO_VERTS[a][t] + (ICO_VERTS[b][t] - ICO_VERTS[a][t]) * (i / n));
    const len = Math.hypot(...p), scale = ((1 - round) + round / len) * lift;
    return p.map((x) => x * scale);
  });
}

/** `chunk_own_tris` emits each own cell's `tri_sequence`: 6 face tris, 3 gap quads as 2 tris each, 2 junctions. */
export const TRIS_PER_CELL = 14, FACE_TRIS = 6;
const F = 9; // floats per tri

/**
 * Centres of the gap pieces in a chunk's own tris, flat `(x, z)`: a quad's
 * centre is the mean of its 4 corners, a junction's the mean of its 3. Both
 * sit within a fraction of a cell of the lattice point between their cells,
 * whatever the cells' noisy radii.
 * @param {Float32Array|number[]} tris
 * @returns {{quads: [number, number][], junctions: [number, number][]}}
 */
export function gapPieces(tris) {
  const quads = [], junctions = [], xz = (o) => [tris[o], tris[o + 2]];
  const mean = (ps) => [0, 1].map((a) => ps.reduce((sum, p) => sum + p[a], 0) / ps.length);
  for (let base = 0; base + TRIS_PER_CELL * F <= tris.length; base += TRIS_PER_CELL * F) {
    for (let k = 0; k < 3; k++) {
      const o = base + (FACE_TRIS + 2 * k) * F; // tris [a, b, c] then [a, c, d]
      quads.push(mean([xz(o), xz(o + 3), xz(o + 6), xz(o + F + 6)]));
    }
    for (let k = 0; k < 2; k++) {
      const o = base + (FACE_TRIS + 6 + k) * F;
      junctions.push(mean([xz(o), xz(o + 3), xz(o + 6)]));
    }
  }
  return { quads, junctions };
}

/**
 * What face `fi`'s lattice neighbour chunk `m` is on the globe: a hole, or the
 * face across one of its edges, joined in the net, cut with a 60° turn, or cut
 * by the strip's plain shift.
 * @param {number} fi
 * @param {[number, number]} m a neighbour of the face chunk on the chunk lattice
 * @returns {{kind: "hole"|"joined"|"turned"|"shifted", edge?: number}} `edge` indexes {@link GLOBE_EDGES}
 */
export function neighbourSide(fi, m) {
  if (isHoleChunk(...m)) return { kind: "hole" };
  const f = GLOBE_FACES[fi];
  for (let k = 0; k < 3; k++) {
    const a = f.net[(k + 1) % 3], b = f.net[(k + 2) % 3], c = f.net[k];
    // The face across edge (a, b), unfolded flat: its centroid mirrors this one.
    if ([0, 1].every((i) => (2 * a[i] + 2 * b[i] - c[i]) / 3 === m[i])) {
      const ia = f.ico[(k + 1) % 3], ib = f.ico[(k + 2) % 3];
      const edge = GLOBE_EDGES.findIndex((e) => e.ico.includes(ia) && e.ico.includes(ib));
      const e = GLOBE_EDGES[edge];
      return { kind: !e.cut ? "joined" : e.turned ? "turned" : "shifted", edge };
    }
  }
  throw new Error(`chunk ${m} is not a lattice neighbour of face ${fi}`);
}

const AXIAL = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

/**
 * Audit every chunk side between face chunks: for each pair of facing cells
 * (one gap quad) and each corner where 3 cells meet across the side (one
 * junction), count how many chunks drew it. Sides facing a hole are skipped.
 *
 * Each pair and corner is checked once from each side's chunk, through that
 * chunk's own map onto the icosahedron, and matched in 3D within 0.3 of a cell
 * step, so a piece drawn twice from two charts still counts as one place.
 *
 * @param {{pieces: ReturnType<typeof gapPieces>, cells: [number, number][], around: Map<string, [number, number]>}[]} chunks
 *   per face (index = {@link GLOBE_FACES} order): the {@link gapPieces} of its
 *   `chunk_own_tris`, its own cells, and the owning chunk of every cell in its
 *   6 lattice neighbours.
 * @param {ReturnType<typeof globeMap>} map
 * @param {[number, number]} cu world position of cell `(1, 0)`
 * @param {[number, number]} cv world position of cell `(0, 1)`
 * @returns {Record<"joined"|"turned"|"shifted", {sides: number,
 *   quads: {ok: number, missing: number, doubled: number},
 *   junctions: {ok: number, missing: number, doubled: number}}>}
 */
export function auditSeams(chunks, map, cu, cv) {
  const step = (Math.hypot(...cu) * ICO_EDGE) / map.edge, eps = 0.3 * step;
  const pos = ([q, r]) => [q * cu[0] + r * cv[0], q * cu[1] + r * cv[1]];
  // 3D buckets of side eps: a match is always in the 27 buckets round a point.
  const grid = () => new Map();
  const cellOf = (p) => p.map((x) => Math.floor(x / eps));
  const put = (g, p) => { const k = cellOf(p).join(); (g.get(k) ?? g.set(k, []).get(k)).push(p); };
  const count = (g, p) => {
    const [x, y, z] = cellOf(p);
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const o of g.get(`${x + dx},${y + dy},${z + dz}`) ?? []) if (Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < eps) n++;
    }
    return n;
  };
  const quads = grid(), junctions = grid();
  chunks.forEach(({ pieces }, fi) => {
    pieces.quads.forEach((p) => put(quads, map.toIco(fi, ...p)));
    pieces.junctions.forEach((p) => put(junctions, map.toIco(fi, ...p)));
  });

  const blank = () => ({ ok: 0, missing: 0, doubled: 0 });
  const out = Object.fromEntries(["joined", "turned", "shifted"].map((k) => [k, { sides: new Set(), quads: blank(), junctions: blank() }]));
  const tally = (bucket, n) => { bucket[n === 0 ? "missing" : n === 1 ? "ok" : "doubled"] += 0.5; };
  chunks.forEach(({ cells, around }, fi) => {
    const own = new Set(cells.map((c) => c.join()));
    const sideOf = (cell) => (own.has(cell.join()) ? { kind: "own" } : neighbourSide(fi, around.get(cell.join())));
    for (const c of cells) {
      AXIAL.forEach(([dq, dr], i) => {
        const n = [c[0] + dq, c[1] + dr], side = sideOf(n);
        if (side.kind === "own" || side.kind === "hole") return;
        const o = out[side.kind], a = pos(c), b = pos(n);
        o.sides.add(side.edge);
        tally(o.quads, count(quads, map.toIco(fi, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)));
        // The corner c and n share with c's next neighbour round.
        const w = [c[0] + AXIAL[(i + 1) % 6][0], c[1] + AXIAL[(i + 1) % 6][1]];
        if (sideOf(w).kind === "hole") return;
        const d = pos(w);
        tally(o.junctions, count(junctions, map.toIco(fi, (a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3)));
      });
    }
  });
  for (const o of Object.values(out)) o.sides = o.sides.size;
  return out;
}
