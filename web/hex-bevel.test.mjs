/** `node --test web/hex-bevel.test.mjs` */
import test from "node:test";
import assert from "node:assert/strict";
import { BEVEL_CHUNKS, chunkPieces, facingUp, triRoles, wireLines } from "./hex-bevel.js";
import { CHUNK_DIRS } from "./hex-stream.js";

// Named points stand in for positions: point `p` is (code of p, 0, 0).
const tris = (...names) => Float32Array.from(names.flatMap((t) => [...t].flatMap((p) => [p.charCodeAt(0), 0, 0])));
const names = (lines) => {
  const out = [];
  for (let i = 0; i < lines.length; i += 6) {
    out.push([lines[i], lines[i + 3]].map((x) => String.fromCharCode(x)).sort().join(""));
  }
  return out.sort();
};
const times = (n, edges) => edges.flatMap((e) => Array(n).fill(e));

const FACE = ["012", "023", "034", "045", "056", "061"];
const SPOKES = ["01", "02", "03", "04", "05", "06"];
// Quad [a,b,c,d] with middle edge [m,n]; junction [x,y,z] with centre [p,q,r].
const QUAD = ["amn", "and", "mbc", "mcn"], JUNCTION = ["xpr", "pyq", "rqz", "pqr"];
const SELF = [0, 0], ALONE = new Set(["0,0"]);

const PLAIN = {
  own: tris(...FACE, "abc", "acd", "abc", "acd", "abc", "acd", "xyz", "xyz"), seam: tris(), seamCounts: [], seamKeys: [],
};
const BEVELED = {
  own: tris(...FACE, ...QUAD, ...QUAD, ...QUAD, ...JUNCTION, ...JUNCTION),
  // Two ring cells: one owns only a junction, the next a quad and a junction.
  seam: tris(...JUNCTION, ...QUAD, ...JUNCTION),
  seamCounts: [0, 4, 4, 4],
  // The junction's owner is chunk (1,0), everything else is (0,1)'s.
  seamKeys: [...times(4, [[1, 0, 1, 0]]), ...times(8, [[0, 1, 0, 1]])].flat(),
};

const kinds = (pieces) => pieces.map((p) => p.kind);
const OWN_KINDS = ["face", "quad", "quad", "quad", "junction", "junction"];

test("BEVEL_CHUNKS all touch each other", () => {
  const near = ([q, r], [s, t]) => CHUNK_DIRS.some(([a, b]) => a === s - q && b === t - r);
  BEVEL_CHUNKS.forEach((a, i) => BEVEL_CHUNKS.slice(i + 1).forEach((b) => assert.ok(near(a, b), `${a} ${b}`)));
});

test("chunkPieces cuts both streams, and drops seam pieces a loaded chunk owns", () => {
  assert.deepEqual(kinds(chunkPieces(PLAIN, SELF, ALONE, false)), OWN_KINDS);
  const alone = chunkPieces(BEVELED, SELF, ALONE, true);
  assert.deepEqual(kinds(alone), [...OWN_KINDS, "junction", "quad", "junction"]);
  assert.deepEqual(alone.at(-2).tris, tris(...QUAD));
  const withOwner = chunkPieces(BEVELED, SELF, new Set(["0,0", "0,1"]), true);
  assert.deepEqual(kinds(withOwner), [...OWN_KINDS, "junction"]);
});

test("triRoles gives one role per tri, and a centre only to beveled junctions", () => {
  const plain = [...times(6, ["top"]), ...times(6, ["slope"]), "corner", "corner"];
  assert.deepEqual(triRoles(chunkPieces(PLAIN, SELF, ALONE, false)), plain);
  const junction = ["corner", "corner", "corner", "centre"];
  const own = { ...BEVELED, seam: tris(), seamCounts: [], seamKeys: [] };
  assert.deepEqual(triRoles(chunkPieces(own, SELF, ALONE, true)),
    [...times(6, ["top"]), ...times(12, ["slope"]), ...junction, ...junction]);
});

test("facingUp turns each tri around and keeps their order", () => {
  const pieces = [{ kind: "quad", tris: tris("abc", "acd") }, { kind: "junction", tris: tris("xyz") }];
  assert.deepEqual(facingUp(pieces), [...tris("acb", "adc", "xzy")]);
});

test("wireLines without a bevel: quad outlines, and no bevel lines", () => {
  const w = wireLines(chunkPieces(PLAIN, SELF, ALONE, false));
  assert.deepEqual(names(w.outline), times(3, ["ab", "ad", "bc", "cd"]));
  assert.deepEqual(names(w.diagonals), [...SPOKES, "ac", "ac", "ac"]);
  assert.equal(w.bevel.length, 0);
});

test("wireLines with a bevel: middle edges and centre tris are the bevel lines", () => {
  const w = wireLines(chunkPieces(BEVELED, SELF, ALONE, true));
  assert.deepEqual(names(w.bevel), times(4, ["mn", "pq", "pr", "qr"]));
  assert.deepEqual(names(w.outline), times(4, ["ad", "am", "bc", "bm", "cn", "dn"]));
  assert.deepEqual(names(w.diagonals), [...SPOKES, ...times(4, ["an", "cm"])]);
});
