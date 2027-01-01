/**
 * Writes `hex-globe-fixture.json` for `hex-globe.test.mjs`: the inputs
 * `auditSeams` needs for the 20 face chunks at chunk radius 1, taken from the
 * real wasm module, so the audit is tested without a wasm build. Test-only,
 * never shipped. Regenerate after a change to chunk geometry or ownership:
 *
 *   wasm-pack build --target web --out-dir web/pkg --features wasm
 *   node web/hex-globe-fixture-gen.mjs > web/hex-globe-fixture.json
 */
import { readFileSync } from "node:fs";
import { GLOBE_FACES, gapPieces } from "./hex-globe.js";
import { CHUNK_DIRS } from "./hex-stream.js";

const wasm = await import("./pkg/apicult_desigual.js");
wasm.initSync({ module: readFileSync(new URL("./pkg/apicult_desigual_bg.wasm", import.meta.url)) });

const R = 1, SETTINGS = new wasm.WasmSettings(11, 22);
const round = (x) => Math.round(x * 1e4) / 1e4;
const cellsOf = (q, r) => {
  const s = wasm.chunk_own_cell_states(SETTINGS, R, q, r), out = [];
  for (let i = 0; i < s.length; i += 4) out.push([s[i], s[i + 1]]);
  return out;
};
const center = (radius, q, r) => Array.from(wasm.chunk_center(radius, q, r)).map(round);

const chunks = GLOBE_FACES.map(({ chunk }) => {
  const pieces = gapPieces(wasm.chunk_own_tris(SETTINGS, R, ...chunk));
  const around = CHUNK_DIRS.map(([dq, dr]) => [chunk[0] + dq, chunk[1] + dr])
    .flatMap((m) => cellsOf(...m).map((c) => [...c, ...m]));
  return {
    quads: pieces.quads.map((p) => p.map(round)),
    junctions: pieces.junctions.map((p) => p.map(round)),
    cells: cellsOf(...chunk),
    around,
  };
});
process.stdout.write(JSON.stringify({
  chunkRadius: R,
  u: center(R, 1, 0), v: center(R, 0, 1), cu: center(0, 1, 0), cv: center(0, 0, 1),
  chunks,
}) + "\n");
