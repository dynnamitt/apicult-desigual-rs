import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { weldedMesh } from "./three-weld.js";
import { showError, needsResize, runFrames } from "./canvas.js";
import { chunkHash, chunkKey, groupSeams, visibleSeamGroups, CHUNK_DIRS, MAX_CHUNK_RADIUS } from "./hex-stream.js";
import {
  GLOBE_FACES, GLOBE_EDGES, GLOBE_LOADED, TRIS_PER_CELL, FACE_TRIS,
  isHoleChunk, globeMap, liftTris, edgeLine, gapPieces, auditSeams,
} from "./hex-globe.js";
import { randomU32, seedSequence } from "./seed.js";

const BG_COLOR = 0x0a0e1a;
const FILL_COLOR = 0x66cc99, RIM_COLOR = 0xffb347, CUT_COLOR = 0xff4d4d;
const TINT_SAT_MIN = 0.45, TINT_SAT_SPAN = 0.45, TINT_LIGHT_MIN = 0.4, TINT_LIGHT_SPAN = 0.25;
const AMBIENT_INTENSITY = 0.55, SUN_INTENSITY = 1.1;
const ROUGHNESS = 0.85, METALNESS = 0.05;
const CAMERA_FOV = 40, CAMERA_DIST = 3.4;
const TOGGLE_KEYS = ["tint", "rims", "cuts"];
const FLOATS_PER_TRI = 9;
// Gaps wear a darker shade of their chunk's colour, so the cells read.
const GAP_SHADE = 0.45;

/** Split a chunk's own tris into cell faces and gap pieces. */
const splitOwn = (tris) => {
  const n = tris.length / FLOATS_PER_TRI;
  if (n % TRIS_PER_CELL) return { faces: tris, gaps: new Float32Array(0) };
  const faces = [], gaps = [];
  for (let t = 0; t < n; t++) {
    (t % TRIS_PER_CELL < FACE_TRIS ? faces : gaps).push(...tris.subarray(t * FLOATS_PER_TRI, (t + 1) * FLOATS_PER_TRI));
  }
  return { faces: Float32Array.from(faces), gaps: Float32Array.from(gaps) };
};

const tintColor = ([q, r]) => {
  const h = chunkHash(q, r);
  const byte = (shift) => ((h >>> shift) & 0xff) / 0xff;
  return new THREE.Color().setHSL(
    (h & 0xffff) / 0x10000,
    TINT_SAT_MIN + TINT_SAT_SPAN * byte(16),
    TINT_LIGHT_MIN + TINT_LIGHT_SPAN * byte(24),
  );
};

const material = (color) => new THREE.MeshStandardMaterial({
  color, flatShading: true, side: THREE.DoubleSide, roughness: ROUGHNESS, metalness: METALNESS,
});

/** Replace a mesh's positions in place; the welded index stays valid since the corner order never changes. */
const setPositions = (mesh, tris) => {
  const { positions } = mesh.userData.weldOf(tris);
  mesh.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingSphere();
};

/**
 * Mount the football globe: the 20 face chunks of a Goldberg (1,1) net, each
 * built alone by `chunk_own_tris` and lifted onto an icosahedron (or the
 * sphere), with the 12 penta chunks left as holes (issue #53).
 *
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} statsEl
 * @param {object} opts
 * @param {object} opts.initialSettings `GLOBE_SCHEMA` snapshot.
 * @param {object} opts.wasm `chunk_own_tris`, `chunk_entangled_seam_tris`,
 *   `chunk_entangled_seam_keys`, `chunk_center`.
 */
export function mount(canvas, statsEl, { initialSettings, wasm }) {
  try {
    const state = { ...initialSettings };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, canvas.clientWidth / canvas.clientHeight, 0.01, 100);
    camera.position.set(CAMERA_DIST * 0.6, CAMERA_DIST * 0.45, CAMERA_DIST * 0.65);
    scene.add(new THREE.AmbientLight(0xffffff, AMBIENT_INTENSITY));
    const sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
    camera.add(sun);
    sun.position.set(2, 3, 1);
    scene.add(camera);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.minDistance = 1.3;
    controls.maxDistance = 10;

    const group = new THREE.Group();
    scene.add(group);
    let chunks = []; // { fi, coord, own: Mesh, gaps: Mesh, rims: {mesh, tris}[], tris }
    let cutLines = [];
    let map = null;

    const shape = () => ({ round: state.round, relief: state.relief });
    const chunkColor = (coord) => (state.tint ? tintColor(coord) : new THREE.Color(FILL_COLOR));
    const gapColor = (coord) => chunkColor(coord).multiplyScalar(GAP_SHADE);

    const meshFor = (flatTris, fi, color) => {
      // Weld once on the flat buffer: bit-exact corners weld, and lifting keeps their order.
      const geo = weldedMesh(flatTris);
      const mesh = new THREE.Mesh(geo, material(color));
      const index = geo.index.array;
      mesh.userData = {
        flat: flatTris, fi,
        weldOf: (lifted) => {
          const positions = new Float32Array(geo.attributes.position.count * 3);
          for (let t = 0; t < index.length; t++) positions.set(lifted.subarray(t * 3, t * 3 + 3), index[t] * 3);
          return { positions };
        },
      };
      setPositions(mesh, liftTris(flatTris, fi, map, shape()));
      group.add(mesh);
      return mesh;
    };

    const drawCuts = () => {
      cutLines.forEach((l) => { group.remove(l); l.geometry.dispose(); l.material.dispose(); });
      cutLines = GLOBE_EDGES.filter((e) => e.cut).map((e) => {
        const pts = edgeLine(e.ico, state.round, 1.004 + 0.03 * state.relief).map((p) => new THREE.Vector3(...p));
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: CUT_COLOR }));
        line.visible = state.cuts;
        group.add(line);
        return line;
      });
    };

    const refresh = () => {
      chunks.forEach((c) => {
        c.own.material.color.copy(chunkColor(c.coord));
        c.gaps.material.color.copy(gapColor(c.coord));
        c.rims.forEach(({ mesh }) => {
          mesh.visible = state.rims;
          mesh.material.color.copy(new THREE.Color(RIM_COLOR));
        });
      });
      cutLines.forEach((l) => { l.visible = state.cuts; });
    };

    /** Gap ownership on every chunk side: needs each face chunk's own cells and those of its 6 lattice neighbours. */
    const auditWorld = (radius, hSeed, rSeed, ownBuffers) => {
      const cellsCache = new Map();
      const cellsOf = (q, r) => {
        const k = chunkKey(q, r);
        if (!cellsCache.has(k)) {
          const s = wasm.chunk_own_cell_states(radius, hSeed, rSeed, q, r), out = [];
          for (let i = 0; i < s.length; i += 4) out.push([s[i], s[i + 1]]);
          cellsCache.set(k, out);
        }
        return cellsCache.get(k);
      };
      const cu = Array.from(wasm.chunk_center(0, 1, 0)), cv = Array.from(wasm.chunk_center(0, 0, 1));
      return auditSeams(GLOBE_FACES.map(({ chunk }, fi) => {
        const around = new Map();
        for (const [dq, dr] of CHUNK_DIRS) {
          const m = [chunk[0] + dq, chunk[1] + dr];
          for (const c of cellsOf(...m)) around.set(chunkKey(...c), m);
        }
        return { pieces: gapPieces(ownBuffers[fi]), cells: cellsOf(...chunk), around };
      }), map, cu, cv);
    };

    const buildWorld = () => {
      const [hSeed, rSeed] = state.seed === null ? [randomU32(), randomU32()] : seedSequence(state.seed, 2);
      const radius = Math.max(0, Math.min(MAX_CHUNK_RADIUS, state.chunkRadius | 0));
      const u = Array.from(wasm.chunk_center(radius, 1, 0)), v = Array.from(wasm.chunk_center(radius, 0, 1));
      map = globeMap(u, v);
      const ownBuffers = [];
      chunks = GLOBE_FACES.map((f, fi) => {
        const [q, r] = f.chunk;
        const ownTris = wasm.chunk_own_tris(radius, hSeed, rSeed, q, r), parts = splitOwn(ownTris);
        ownBuffers.push(ownTris);
        const own = meshFor(parts.faces, fi, chunkColor(f.chunk)), gaps = meshFor(parts.gaps, fi, gapColor(f.chunk));
        // Seams owned by a hole chunk line the hole; seams owned by a face chunk are its own tris.
        const { keys, groups } = groupSeams(
          wasm.chunk_entangled_seam_keys(radius, q, r),
          wasm.chunk_entangled_seam_tris(radius, hSeed, rSeed, q, r),
        );
        const shown = new Set(visibleSeamGroups(keys, f.chunk, GLOBE_LOADED));
        const rims = groups.flatMap((tris, i) => {
          if (!shown.has(i) || !isHoleChunk(keys[4 * i], keys[4 * i + 1])) return [];
          const flat = Float32Array.from(tris);
          return [{ mesh: meshFor(flat, fi, RIM_COLOR), tris: flat }];
        });
        return { fi, coord: f.chunk, own, gaps, rims, tris: ownTris.length / FLOATS_PER_TRI };
      });
      drawCuts();
      refresh();
      const own = chunks.reduce((n, c) => n + c.tris, 0);
      const rim = chunks.reduce((n, c) => n + c.rims.reduce((m, s) => m + s.tris.length / 9, 0), 0);
      const cells = 3 * radius * radius + 3 * radius + 1;
      const audit = auditWorld(radius, hSeed, rSeed, ownBuffers);
      const line = (label, x) => {
        const part = (name, y) => (y.missing || y.doubled
          ? `${name} ${y.ok}/${y.ok + y.missing + y.doubled} once, ${y.missing} missing, ${y.doubled} doubled`
          : `${name} ${y.ok} once`);
        return `${label} ${x.sides}: ${part("quads", x.quads)}, ${part("junctions", x.junctions)}`;
      };
      statsEl.textContent =
        `20 hex chunks × ${cells} cells · 12 penta holes · ${own} own tris · ${rim} hole-rim tris — ` +
        `chunk sides: ${line("joined", audit.joined)} · rifts (red): ${line("shifted", audit.shifted)} · ` +
        `${line("turned 60° (#53)", audit.turned)}`;
    };

    const relift = () => {
      chunks.forEach((c) => {
        [c.own, c.gaps].forEach((m) => setPositions(m, liftTris(m.userData.flat, c.fi, map, shape())));
        c.rims.forEach(({ mesh }) => setPositions(mesh, liftTris(mesh.userData.flat, c.fi, map, shape())));
      });
      drawCuts();
    };

    const dropWorld = () => {
      chunks.forEach((c) => [c.own, c.gaps, ...c.rims.map((s) => s.mesh)].forEach((m) => {
        group.remove(m); m.geometry.dispose(); m.material.dispose();
      }));
      chunks = [];
    };

    buildWorld();

    runFrames(canvas, "globe frame failed", () => {
      if (needsResize(canvas, renderer.getPixelRatio())) {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      if (state.spin) group.rotation.y += 0.002;
      controls.update();
      renderer.render(scene, camera);
    });

    return {
      regenerate(settings) {
        Object.assign(state, settings);
        dropWorld();
        buildWorld();
      },
      updateLive(settings) {
        const reshape = settings.round !== state.round || settings.relief !== state.relief;
        Object.assign(state, settings);
        if (reshape) relift();
      },
      setToggle(key, on) {
        if (key === "spin") { state.spin = on; return; }
        if (!TOGGLE_KEYS.includes(key)) return;
        state[key] = on;
        refresh();
      },
    };
  } catch (e) {
    console.error(e);
    showError(canvas, `globe init failed: ${e.message}`);
    return { regenerate() {}, updateLive() {}, setToggle() {} };
  }
}
