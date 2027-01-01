import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { weldedMesh } from "./three-weld.js";
import { showError, needsResize, runFrames } from "./canvas.js";
import { VARIANTS, wireLines } from "./hex-bevel.js";
import { randomU32, seedSequence } from "./seed.js";

const BG_COLOR = 0x0a0e1a, FILL_COLOR = 0x141c30;
// Blue for what was there, yellow for what the bevel adds (issue #55).
const LINES = {
  diagonals: { color: 0x3a4a6a, linewidth: 1 },
  outline: { color: 0x19b5dc, linewidth: 2 },
  bevel: { color: 0xd8dc1a, linewidth: 2.5 },
};
const CHUNK_RADIUS = 1;
// World units per unit of height noise: a few cells, so one small chunk has some steps.
const HEIGHT_SCALE = 18;
const CAMERA_FOV = 35, CAMERA_DIR = new THREE.Vector3(0.1, 1, 1).normalize();
const LABELS = { higher: "from higher", lower: "from lower", off: "no bevel" };
const LABEL_PX = 64, LABEL_HEIGHT = 1.8;

const label = (text) => {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d"), font = `${LABEL_PX}px ui-monospace, monospace`;
  ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width);
  c.height = LABEL_PX * 1.4;
  ctx.font = font; // resizing a canvas resets its state
  ctx.fillStyle = "#cde";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, c.height / 2);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set(LABEL_HEIGHT * c.width / c.height, LABEL_HEIGHT, 1);
  return sprite;
};

/**
 * Mount the bevel page: one chunk of 7 cells with every gap around it, drawn
 * as a wireframe, once per bevel variant.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} statsEl
 * @param {object} opts
 * @param {object} opts.initialSettings `BEVEL_SCHEMA` snapshot.
 * @param {object} opts.wasm `WasmSettings`, `WasmLayout`.
 */
export function mount(canvas, statsEl, { initialSettings, wasm }) {
  try {
    const state = { ...initialSettings };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;

    let seeds = null;
    let chunks = []; // one THREE.Group per variant

    const rollSeeds = () => {
      seeds = state.seed === null ? [randomU32(), randomU32()] : seedSequence(state.seed, 2);
    };

    const readChunk = (variant) => {
      const s = new wasm.WasmSettings(...seeds);
      s.set_radius_ratios(Math.max(0, state.size - state.sizeNoise), Math.min(1, state.size + state.sizeNoise));
      s.set_heights(state.height, HEIGHT_SCALE);
      if (variant !== "off") s.set_bevel(state.angle, variant === "higher");
      const layout = wasm.WasmLayout.for_chunk(s, CHUNK_RADIUS, 0, 0);
      const chunk = {
        own: layout.own_tris(), seam: layout.entangled_seam_tris(), seamCounts: layout.entangled_seam_counts(),
        all: layout.tris(),
      };
      layout.free();
      s.free();
      return chunk;
    };

    const buildChunk = (variant) => {
      const chunk = readChunk(variant), group = new THREE.Group();
      // Always there, so near lines hide far ones; `fill` off paints it in the background colour.
      const fill = new THREE.Mesh(weldedMesh(chunk.all), new THREE.MeshBasicMaterial({
        side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
      }));
      fill.name = "fill";
      group.add(fill);
      for (const [name, positions] of Object.entries(wireLines(chunk, variant !== "off"))) {
        if (!positions.length) continue;
        const lines = new LineSegments2(
          new LineSegmentsGeometry().setPositions(positions), new LineMaterial(LINES[name]));
        lines.name = name;
        group.add(lines);
      }
      const box = new THREE.Box3().setFromObject(fill), name = label(LABELS[variant]);
      name.position.set(0, box.min.y, box.max.z + LABEL_HEIGHT);
      group.add(name);
      group.userData = { tris: chunk.all.length / 9, size: box.getSize(new THREE.Vector3()) };
      return group;
    };

    const refresh = () => chunks.forEach((g) => g.children.forEach((o) => {
      if (o.name === "diagonals") o.visible = state.diagonals;
      if (o.name === "fill") {
        o.material.color.set(state.fill ? FILL_COLOR : BG_COLOR);
        o.visible = !state.xray;
      }
    }));

    const dropChunks = () => {
      chunks.forEach((g) => {
        scene.remove(g);
        g.children.forEach((o) => { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); });
      });
      chunks = [];
    };

    const rebuild = () => {
      dropChunks();
      const variants = VARIANTS[state.bevel];
      chunks = variants.map(buildChunk);
      // Side by side on a wide canvas, one behind the other on a tall one.
      const axis = camera.aspect >= 1 ? "x" : "z";
      const step = chunks[0].userData.size[axis] + (axis === "x" ? 1 : 3) * LABEL_HEIGHT;
      chunks.forEach((g, i) => { g.position[axis] = (i - (chunks.length - 1) / 2) * step; scene.add(g); });
      refresh();
      statsEl.textContent = `chunk of 7 cells and every gap around it · ${variants
        .map((v, i) => `${LABELS[v]}: ${chunks[i].userData.tris} tris`).join(" · ")}`;
    };

    /** Point the camera at the chunks from its current direction, just far enough to fit them. */
    const fit = (dir) => {
      const box = new THREE.Box3();
      chunks.forEach((g) => box.expandByObject(g));
      const center = box.getCenter(new THREE.Vector3());
      const view = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), camera.up).invert();
      const tanV = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2)), tanH = tanV * camera.aspect;
      let dist = 0;
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Vector3(
          i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z,
        ).sub(center).applyMatrix4(view);
        dist = Math.max(dist, p.z + Math.abs(p.x) / tanH, p.z + Math.abs(p.y) / tanV);
      }
      controls.target.copy(center);
      camera.position.copy(center).addScaledVector(dir, dist);
    };

    rollSeeds();
    rebuild();
    fit(CAMERA_DIR);

    runFrames(canvas, "bevel frame failed", () => {
      if (needsResize(canvas, renderer.getPixelRatio())) {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      controls.update();
      renderer.render(scene, camera);
    });

    return {
      regenerate(settings) {
        Object.assign(state, settings);
        rollSeeds();
        rebuild();
      },
      updateLive(settings) {
        const regroup = settings.bevel !== state.bevel;
        // The seed box may hold an edit that isn't applied yet; the seeds in use don't change here.
        Object.assign(state, settings);
        rebuild();
        if (regroup) fit(camera.position.clone().sub(controls.target).normalize());
      },
      setToggle(key, on) {
        state[key] = on;
        refresh();
      },
    };
  } catch (e) {
    console.error(e);
    showError(canvas, `bevel init failed: ${e.message}`);
    return { regenerate() {}, updateLive() {}, setToggle() {} };
  }
}
