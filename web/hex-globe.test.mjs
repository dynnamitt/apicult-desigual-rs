import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GLOBE_FACES, GLOBE_EDGES, GLOBE_LOADED, ICO_VERTS, isHoleChunk, globeMap, liftTris, edgeLine,
  gapPieces, neighbourSide, auditSeams, TRIS_PER_CELL,
} from "./hex-globe.js";
import { CHUNK_DIRS, chunkKey, chunkCenter } from "./hex-stream.js";

// A skewed lattice, so nothing passes only because u and v are orthogonal or equal.
const U = [21, 4], V = [-7, 19.5];
const near = (a, b, eps = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) < eps);
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

test("20 face chunks, distinct, none of them a hole", () => {
  assert.equal(GLOBE_FACES.length, 20);
  const keys = new Set(GLOBE_FACES.map((f) => chunkKey(...f.chunk)));
  assert.equal(keys.size, 20);
  for (const f of GLOBE_FACES) {
    assert.ok(f.chunk.every(Number.isInteger), `centroid ${f.chunk} is a chunk`);
    assert.ok(!isHoleChunk(...f.chunk));
    assert.ok(f.net.every((c) => isHoleChunk(...c)), "net corners are holes");
  }
});

test("a face chunk's lattice neighbours are 3 holes and 3 face chunks, as on a football", () => {
  for (const f of GLOBE_FACES) {
    const holes = CHUNK_DIRS.filter(([dq, dr]) => isHoleChunk(f.chunk[0] + dq, f.chunk[1] + dr));
    assert.equal(holes.length, 3);
  }
  assert.ok(GLOBE_LOADED.has("0,1") && !GLOBE_LOADED.has("0,0") && !GLOBE_LOADED.has("-2,1"));
});

test("12 vertices, 30 edges each on 2 faces, 19 kept by the net and 11 cut", () => {
  assert.equal(new Set(GLOBE_FACES.flatMap((f) => f.ico)).size, 12);
  assert.equal(GLOBE_EDGES.length, 30);
  for (const e of GLOBE_EDGES) assert.notEqual(e.faces[0], e.faces[1]);
  assert.equal(GLOBE_EDGES.filter((e) => !e.cut).length, 19);
  assert.equal(GLOBE_EDGES.filter((e) => e.cut).length, 11);
  for (let v = 0; v < 12; v++) {
    assert.equal(GLOBE_FACES.filter((f) => f.ico.includes(v)).length, 5, `vertex ${v} has 5 faces`);
  }
});

test("every face keeps one orientation, in the net and on the icosahedron", () => {
  const flatSign = (f) => {
    const [a, b, c] = f.net.map((n) => chunkCenter(n, U, V));
    return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  };
  const icoSign = (f) => {
    const [a, b, c] = f.ico.map((i) => ICO_VERTS[i]);
    const e1 = a.map((x, i) => b[i] - x), e2 = a.map((x, i) => c[i] - x);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    return Math.sign(n[0] * (a[0] + b[0] + c[0]) + n[1] * (a[1] + b[1] + c[1]) + n[2] * (a[2] + b[2] + c[2]));
  };
  assert.equal(new Set(GLOBE_FACES.map(flatSign)).size, 1);
  assert.equal(new Set(GLOBE_FACES.map(icoSign)).size, 1);
});

test("toIco sends a face's net corners to its icosahedron corners", () => {
  const { toIco } = globeMap(U, V);
  GLOBE_FACES.forEach((f, fi) => f.net.forEach((c, k) => {
    assert.ok(near(toIco(fi, ...chunkCenter(c, U, V)), ICO_VERTS[f.ico[k]]));
  }));
});

test("points past a kept or cut edge land where the face across maps them", () => {
  const { toIco } = globeMap(U, V);
  for (const e of GLOBE_EDGES) {
    const [fa, fb] = e.faces, A = GLOBE_FACES[fa], B = GLOBE_FACES[fb];
    const flat = (f, ico) => chunkCenter(f.net[f.ico.indexOf(ico)], U, V);
    const inA = (t) => lerp2(flat(A, e.ico[0]), flat(A, e.ico[1]), t);
    const inB = (t) => lerp2(flat(B, e.ico[0]), flat(B, e.ico[1]), t);
    for (const t of [0.2, 0.5, 0.8]) {
      // On the edge: both charts agree.
      assert.ok(near(toIco(fa, ...inA(t)), toIco(fb, ...inB(t))), `edge ${e.ico} at ${t}`);
      // A step past the edge from A's side lands on B's face, the same point B's own chart gives.
      const ca = chunkCenter(A.chunk, U, V), pa = inA(t), d = 0.05;
      const pastA = [pa[0] + (pa[0] - ca[0]) * d, pa[1] + (pa[1] - ca[1]) * d];
      const viaA = toIco(fa, ...pastA);
      // On a kept edge B's own chart holds the same flat spot.
      if (!e.cut) assert.ok(near(viaA, toIco(fb, ...pastA)), `kept edge ${e.ico}`);
      // Either way the point lies in B's icosahedron face plane.
      const [p, q, r] = B.ico.map((i) => ICO_VERTS[i]);
      const e1 = p.map((x, i) => q[i] - x), e2 = p.map((x, i) => r[i] - x);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      assert.ok(Math.abs(n.reduce((s, x, i) => s + x * (viaA[i] - p[i]), 0)) < 1e-9, `past ${e.ico} stays on the face across`);
    }
  }
});

test("liftTris: round 0 stays on the icosahedron, round 1 on the unit sphere, relief pushes outward", () => {
  const map = globeMap(U, V), fi = 7, c = chunkCenter(GLOBE_FACES[fi].chunk, U, V);
  const tri = [c[0], 0, c[1], c[0] + 3, 0, c[1] + 1, c[0] - 2, 0, c[1] + 4];
  const flatIco = liftTris(tri, fi, map, { round: 0, relief: 1 });
  assert.ok(near(Array.from(flatIco.slice(0, 3)), map.toIco(fi, c[0], c[1]), 1e-6));
  const sphere = liftTris(tri, fi, map, { round: 1, relief: 1 });
  for (let i = 0; i < 9; i += 3) assert.ok(Math.abs(Math.hypot(...sphere.slice(i, i + 3)) - 1) < 1e-6);
  const raised = liftTris([c[0], 5, c[1], ...tri.slice(3)], fi, map, { round: 1, relief: 1 });
  assert.ok(Math.hypot(...raised.slice(0, 3)) > 1);
  assert.ok(near(Array.from(liftTris(tri, fi, map, { round: 1, relief: 0 })), Array.from(sphere)));
});

test("edgeLine runs vertex to vertex, lifted", () => {
  const pts = edgeLine([0, 1], 1, 1.01, 8);
  assert.equal(pts.length, 9);
  assert.ok(near(pts[0], ICO_VERTS[0].map((x) => x * 1.01)));
  assert.ok(pts.every((p) => Math.abs(Math.hypot(...p) - 1.01) < 1e-9));
});

test("of the 11 cuts, 10 turn 60° and 1 (the strip's wrap) is a plain shift", () => {
  assert.equal(GLOBE_EDGES.filter((e) => e.turned).length, 10);
  assert.equal(GLOBE_EDGES.filter((e) => e.cut && !e.turned).length, 1);
  assert.ok(GLOBE_EDGES.every((e) => e.cut || !e.turned));
});

test("neighbourSide: each face chunk sees 3 holes and its 3 faces across, each globe edge from both sides", () => {
  const seen = new Map();
  GLOBE_FACES.forEach((f, fi) => {
    const sides = CHUNK_DIRS.map(([dq, dr]) => neighbourSide(fi, [f.chunk[0] + dq, f.chunk[1] + dr]));
    assert.equal(sides.filter((x) => x.kind === "hole").length, 3);
    for (const x of sides.filter((y) => y.kind !== "hole")) {
      const e = GLOBE_EDGES[x.edge];
      assert.ok(e.faces.includes(fi));
      assert.equal(x.kind, !e.cut ? "joined" : e.turned ? "turned" : "shifted");
      seen.set(x.edge, (seen.get(x.edge) ?? 0) + 1);
    }
  });
  assert.equal(seen.size, 30);
  assert.ok([...seen.values()].every((n) => n === 2));
  assert.throws(() => neighbourSide(0, [40, 41]));
});

test("gapPieces: 3 quad centres and 2 junction centres per cell, from tri_sequence order", () => {
  const cell = [];
  for (let t = 0; t < TRIS_PER_CELL; t++) cell.push(t, 0, t, t + 1, 0, t + 1, t + 2, 0, t + 2);
  const { quads, junctions } = gapPieces([...cell, ...cell]);
  assert.equal(quads.length, 6);
  assert.equal(junctions.length, 4);
  // quad 0 is tris 6 and 7: corners 6, 7, 8 then tri 7's third corner, 9
  assert.deepEqual(quads[0], [7.5, 7.5]);
  assert.deepEqual(junctions[1], [14, 14]); // tri 13: corners 13, 14, 15
});

test("auditSeams on real chunks (radius 1): joined sides and the shifted rift draw every gap once; no turned-rift quad is drawn once", () => {
  const fx = JSON.parse(readFileSync(new URL("./hex-globe-fixture.json", import.meta.url)));
  const chunks = fx.chunks.map((c) => ({
    pieces: { quads: c.quads, junctions: c.junctions },
    cells: c.cells,
    around: new Map(c.around.map(([q, r, mq, mr]) => [`${q},${r}`, [mq, mr]])),
  }));
  const a = auditSeams(chunks, globeMap(fx.u, fx.v), fx.cu, fx.cv);
  const R = fx.chunkRadius, perSide = 2 * R + 1;
  assert.deepEqual(a.joined, { sides: 19, quads: { ok: 19 * perSide, missing: 0, doubled: 0 }, junctions: { ok: 19 * 2 * R, missing: 0, doubled: 0 } });
  assert.deepEqual(a.shifted, { sides: 1, quads: { ok: perSide, missing: 0, doubled: 0 }, junctions: { ok: 2 * R, missing: 0, doubled: 0 } });
  // The 5 rifts round the north pole drop R+1 quads and double R; the 5 round the south pole the other way.
  assert.deepEqual(a.turned, { sides: 10, quads: { ok: 0, missing: 10 * R + 5, doubled: 10 * R + 5 }, junctions: { ok: 10 * 2 * R, missing: 0, doubled: 0 } });
});
