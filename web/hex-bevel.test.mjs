/** `node --test web/hex-bevel.test.mjs` */
import test from "node:test";
import assert from "node:assert/strict";
import { wireLines } from "./hex-bevel.js";

// Named points stand in for positions: point `p` is (code of p, 0, 0).
const tris = (...names) => Float32Array.from(names.flatMap((t) => [...t].flatMap((p) => [p.charCodeAt(0), 0, 0])));
const names = (lines) => {
  const out = [];
  for (let i = 0; i < lines.length; i += 6) {
    out.push([lines[i], lines[i + 3]].map((x) => String.fromCharCode(x)).sort().join(""));
  }
  return out.sort();
};

const FACE = ["012", "023", "034", "045", "056", "061"];
const SPOKES = ["01", "02", "03", "04", "05", "06"];

test("wireLines without a bevel: quad outlines, and no bevel lines", () => {
  const own = tris(...FACE, "abc", "acd", "abc", "acd", "abc", "acd", "xyz", "xyz");
  const w = wireLines({ own, seam: tris(), seamCounts: [] }, false);
  assert.deepEqual(names(w.outline), ["ab", "ad", "bc", "cd"].flatMap((e) => [e, e, e]));
  assert.deepEqual(names(w.diagonals), [...SPOKES, "ac", "ac", "ac"]);
  assert.equal(w.bevel.length, 0);
});

test("wireLines with a bevel: middle edges and centre tris are the bevel lines", () => {
  // Quad [a,b,c,d] with middle edge [m,n]; junction [x,y,z] with centre [p,q,r].
  const quad = ["amn", "and", "mbc", "mcn"], junction = ["xpr", "pyq", "rqz", "pqr"];
  const own = tris(...FACE, ...quad, ...quad, ...quad, ...junction, ...junction);
  // Two ring cells: one owns only a junction, the next a quad and a junction.
  const seam = tris(...junction, ...quad, ...junction);
  const w = wireLines({ own, seam, seamCounts: [0, 4, 4, 4] }, true);
  const times = (n, edges) => edges.flatMap((e) => Array(n).fill(e));
  assert.deepEqual(names(w.bevel), times(4, ["mn", "pq", "pr", "qr"]));
  assert.deepEqual(names(w.outline), times(4, ["ad", "am", "bc", "bm", "cn", "dn"]));
  assert.deepEqual(names(w.diagonals), [...SPOKES, ...times(4, ["an", "cm"])]);
});
