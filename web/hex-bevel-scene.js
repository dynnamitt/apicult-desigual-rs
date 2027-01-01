import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { showError, resizeToCanvas, runFrames } from "./canvas.js";
import { BEVEL_CHUNKS, CHUNK_COLORS, chunkPieces, facingUp, findCracks, triRoles, wireLines } from "./hex-bevel.js";
import { chunkKey, duplicateTris } from "./hex-stream.js";
import { worldSeeds } from "./seed.js";

const BG_COLOR = 0x0a0e1a;
// With the tint off, every chunk wears the first.
const TINTS = CHUNK_COLORS.map((c) => new THREE.Color(c));
const CENTRE_COLOR = new THREE.Color(0xf0dc5a);
// How much of its chunk's colour a tri keeps, by role, before the light shades it.
const ROLE_SHADE = { top: 1, slope: 0.72, corner: 0.5 };
// Cell lines are dark on the fill, and light on the bare background when it is off.
const LINES = {
  diagonals: { linewidth: 1, onFill: 0x26324a, bare: 0x3a4a6a },
  outline: { linewidth: 1.5, onFill: 0x0a1526, bare: 0x19b5dc },
  bevel: { linewidth: 2, onFill: 0xd8dc1a, bare: 0xd8dc1a },
};
const CRACK_COLOR = 0xff2f4f, CRACK_LINEWIDTH = 2.5;
const SKY_COLOR = 0xcfe0ff, GROUND_COLOR = 0x2a2433, SKY_INTENSITY = 0.9;
const SUN_COLOR = 0xfff1d6, SUN_INTENSITY = 4, SUN_DIR = new THREE.Vector3(-1, 0.5, 0.35).normalize();
const SHADOW_MAP_SIZE = 2048;
const CHUNK_RADIUS = 1;
// World units per unit of height noise: a few cells, so three small chunks have some steps.
const HEIGHT_SCALE = 18;
const CAMERA_FOV = 35, CAMERA_DIR = new THREE.Vector3(0.1, 1, 1).normalize();

/**
 * Mount the bevel page: three neighbour chunks of 7 cells from one set of
 * seeds, drawn as one lit surface.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} statsEl
 * @param {object} opts
 * @param {object} opts.initialSettings `BEVEL_SCHEMA` snapshot.
 * @param {object} opts.wasm `WasmSettings`, `chunk_own_tris`, `chunk_entangled_seam_tris`,
 *   `chunk_entangled_seam_counts`, `chunk_entangled_seam_keys`.
 */
export function mount(canvas, statsEl, { initialSettings, wasm }) {
  try {
    const state = { ...initialSettings };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;

    scene.add(new THREE.HemisphereLight(SKY_COLOR, GROUND_COLOR, SKY_INTENSITY));
    const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(SHADOW_MAP_SIZE);
    sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);

    // Materials outlive the chunks: a live edit rebuilds geometry, never a shader.
    const fillMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const lineMaterials = Object.fromEntries(
      Object.entries(LINES).map(([name, { linewidth }]) => [name, new LineMaterial({ linewidth })]));

    const crackMaterial = new THREE.MeshBasicMaterial({ color: CRACK_COLOR, side: THREE.DoubleSide });
    const crackLineMaterial = new LineMaterial({ color: CRACK_COLOR, linewidth: CRACK_LINEWIDTH });

    let seeds = worldSeeds(state.seed);
    const world = new THREE.Group();
    scene.add(world);

    /** The pieces each chunk of BEVEL_CHUNKS draws, in that order. */
    const readChunks = () => {
      const loaded = new Set(BEVEL_CHUNKS.map((c) => chunkKey(...c)));
      return BEVEL_CHUNKS.map((coord, i) => {
        // Only the bevel may differ per chunk; the rest makes the cells line up.
        const [bevel, angle] = state.perChunk
          ? [state[`bevel${i}`], state[`angle${i}`]] : [state.bevel, state.angle];
        const s = new wasm.WasmSettings(...seeds), beveled = bevel !== "none";
        s.set_radius_ratios(Math.max(0, state.size - state.sizeNoise), Math.min(1, state.size + state.sizeNoise));
        s.set_heights(state.height, HEIGHT_SCALE);
        if (beveled) s.set_bevel(angle, bevel === "higher");
        const pieces = chunkPieces({
          own: wasm.chunk_own_tris(s, CHUNK_RADIUS, ...coord),
          seam: wasm.chunk_entangled_seam_tris(s, CHUNK_RADIUS, ...coord),
          seamCounts: wasm.chunk_entangled_seam_counts(s, CHUNK_RADIUS, ...coord),
          seamKeys: wasm.chunk_entangled_seam_keys(s, CHUNK_RADIUS, ...coord),
        }, coord, loaded, beveled);
        s.free();
        return pieces;
      });
    };

    const triColor = (role, chunkColor) => (role === "centre"
      ? CENTRE_COLOR : chunkColor.clone().multiplyScalar(ROLE_SHADE[role]));

    /** One color per corner; tris share no vertices, so each keeps its own. */
    const colorAttribute = (roles, i) => new THREE.Float32BufferAttribute(roles.flatMap((role) => {
      const c = triColor(role, TINTS[state.tint ? i : 0]).toArray();
      return [...c, ...c, ...c];
    }), 3);

    const addChunk = (pieces, i) => {
      const roles = triRoles(pieces), geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(facingUp(pieces), 3));
      geometry.setAttribute("color", colorAttribute(roles, i));
      // Flat, since no vertex is shared. `flatShading` instead would leave the shadow lookup without a normal.
      geometry.computeVertexNormals();
      const fill = new THREE.Mesh(geometry, fillMaterial);
      fill.castShadow = fill.receiveShadow = true;
      fill.userData = { roles, i };
      world.add(fill);
      for (const [name, positions] of Object.entries(wireLines(pieces))) {
        if (!positions.length) continue;
        world.add(new LineSegments2(new LineSegmentsGeometry().setPositions(positions), lineMaterials[name]));
      }
    };

    /** Plug each crack with a red sliver, and outline it so that thin ones show too. */
    const addCracks = (cracks) => {
      if (!cracks.length) return;
      const tris = cracks.flatMap(({ ends: [a, b], middles: [m, n] }) => [a, m, n, m, b, n].flat());
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(tris, 3));
      const lines = cracks.flatMap(({ ends: [a, b], middles: [m, n] }) => [a, m, m, b, a, n, n, b].flat());
      world.add(
        new THREE.Mesh(geometry, crackMaterial),
        new LineSegments2(new LineSegmentsGeometry().setPositions(lines), crackLineMaterial),
      );
    };

    const fills = () => world.children.filter((o) => o.userData.roles);

    /** Aim the sun at the surface, with a shadow frustum that just holds it. */
    const aimSun = () => {
      const { center, radius } = new THREE.Box3().setFromObject(world).getBoundingSphere(new THREE.Sphere());
      sun.target.position.copy(center);
      sun.position.copy(center).addScaledVector(SUN_DIR, 2 * radius);
      Object.assign(sun.shadow.camera, {
        left: -radius, right: radius, top: radius, bottom: -radius, near: radius, far: 3 * radius,
      });
      sun.shadow.camera.updateProjectionMatrix();
    };

    const refresh = () => {
      lineMaterials.outline.visible = lineMaterials.bevel.visible = state.lines;
      lineMaterials.diagonals.visible = state.diagonals;
      fillMaterial.visible = state.fill;
      crackMaterial.visible = crackLineMaterial.visible = state.cracks;
      for (const [name, { onFill, bare }] of Object.entries(LINES)) {
        lineMaterials[name].color.set(state.fill ? onFill : bare);
      }
    };

    const rebuild = () => {
      world.children.forEach((o) => o.geometry.dispose());
      world.clear();
      const chunks = readChunks(), cracks = findCracks(chunks.flat());
      chunks.forEach(addChunk);
      addCracks(cracks);
      aimSun();
      const tris = fills().map((f) => f.geometry.attributes.position.array);
      const count = tris.reduce((n, t) => n + t.length / 9, 0);
      statsEl.textContent = `${chunks.length} chunks × 7 cells, one seed · ${count} tris · ${duplicateTris(tris)} drawn twice · ${cracks.length
        ? `${cracks.length} cracks, tallest ${Math.max(...cracks.map((c) => c.height)).toFixed(2)}` : "no cracks"}`;
    };

    /** Point the camera at the surface along `dir`, just far enough to fit it. */
    const fit = (dir) => {
      const box = new THREE.Box3().setFromObject(world);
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

    refresh();
    rebuild();
    fit(CAMERA_DIR);

    runFrames(canvas, "bevel frame failed", () => {
      resizeToCanvas(canvas, renderer, camera);
      controls.update();
      renderer.render(scene, camera);
    });

    return {
      regenerate(settings) {
        Object.assign(state, settings);
        seeds = worldSeeds(state.seed);
        rebuild();
      },
      updateLive(settings) {
        // The seed box may hold an edit that isn't applied yet; the seeds in use don't change here.
        Object.assign(state, settings);
        rebuild();
      },
      setToggle(key, on) {
        state[key] = on;
        refresh();
        if (key === "perChunk") rebuild();
        if (key === "tint") {
          fills().forEach(({ geometry, userData: { roles, i } }) => geometry.setAttribute("color", colorAttribute(roles, i)));
        }
      },
    };
  } catch (e) {
    console.error(e);
    showError(canvas, `bevel init failed: ${e.message}`);
    return { regenerate() {}, updateLive() {}, setToggle() {} };
  }
}
