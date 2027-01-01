// Sidebar control wiring, shared by the demo pages. Reads the input values
// into a settings object, emits onLive (debounced) for cheap visual updates
// and onApply for knobs that require rebuilding the wasm meshes.
//
// A page describes its own sidebar with a schema: which inputs exist and how
// to parse them, which fields force a rebuild, which are live, and which
// toggle buttons to bind. Everything below is schema-driven, so a new page
// only adds a schema.

/**
 * @typedef {object} ControlSchema
 * @property {{id: string, field: string, parse: (raw: string) => unknown}[]} inputs
 *   `<input>` id → settings field, with the coercion from its string value.
 * @property {string[]} toggles Toggle-button keys; each binds `#btn-<key>`.
 * @property {Set<string>} rebuild Fields whose change needs `onApply`.
 * @property {Set<string>} live Fields that stream through `onLive`.
 */

/** Sidebar of `hex-crawler.html` (the Phaser crawler). */
export const CRAWLER_SCHEMA = {
  inputs: [
    { id: "ctl-radius",     field: "radius",    parse: parseInt   },
    { id: "ctl-seed",       field: "seed",      parse: parseSeed  },
    { id: "ctl-tempo",      field: "tempo",     parse: parseFloat },
    { id: "ctl-climb",      field: "climbK",    parse: parseFloat },
    { id: "ctl-band-speed", field: "bandSpeed", parse: parseFloat },
  ],
  toggles: ["trail", "bands", "base"],
  // Only the grid is baked into GPU buffers; pace and climb bite from the next
  // stage boundary, band speed from the next frame.
  rebuild: new Set(["radius", "seed"]),
  live: new Set(["tempo", "climbK", "bandSpeed"]),
};

/** Sidebar of `hex-units.html` (the Babylon.js units demo). */
export const UNITS_SCHEMA = {
  inputs: [
    { id: "ctl-radius",     field: "radius",    parse: parseInt   },
    { id: "ctl-seed",       field: "seed",      parse: parseSeed  },
    { id: "ctl-unit-count", field: "unitCount", parse: parseInt   },
    { id: "ctl-speed",      field: "speed",     parse: parseFloat },
    { id: "ctl-climb",      field: "maxClimb",  parse: parseFloat },
  ],
  toggles: ["trails", "wire", "glow"],
  // Terrain shape is baked into the wasm meshes; the unit knobs are all live —
  // count spawns/despawns, speed and climb apply from the next leg onward.
  rebuild: new Set(["radius", "seed"]),
  live: new Set(["unitCount", "speed", "maxClimb"]),
};

/** Sidebar of `hex-stream.html` (the three.js chunk treadmill). */
export const STREAM_SCHEMA = {
  inputs: [
    { id: "ctl-chunk-radius", field: "chunkRadius", parse: parseInt   },
    { id: "ctl-seed",         field: "seed",        parse: parseSeed  },
    { id: "ctl-speed",        field: "speed",       parse: parseFloat },
    { id: "ctl-direction",    field: "direction",   parse: parseInt   },
  ],
  toggles: ["tint", "seams"],
  // One world per chunk radius + seed; motion is read every frame.
  rebuild: new Set(["chunkRadius", "seed"]),
  live: new Set(["speed", "direction"]),
};

/** Sidebar of `hex-globe.html` (the three.js football globe). */
export const GLOBE_SCHEMA = {
  inputs: [
    { id: "ctl-chunk-radius", field: "chunkRadius", parse: parseInt   },
    { id: "ctl-seed",         field: "seed",        parse: parseSeed  },
    { id: "ctl-round",        field: "round",       parse: parseFloat },
    { id: "ctl-relief",       field: "relief",      parse: parseFloat },
  ],
  toggles: ["tint", "rims", "cuts", "spin"],
  // The 20 chunks come from wasm once per radius + seed; lifting onto the globe is JS, so shape is live.
  rebuild: new Set(["chunkRadius", "seed"]),
  live: new Set(["round", "relief"]),
};

/** Sidebar of `hex-bevel.html` (the three.js beveled gaps). */
export const BEVEL_SCHEMA = {
  inputs: [
    { id: "ctl-bevel",      field: "bevel",     parse: String      },
    { id: "ctl-angle",      field: "angle",     parse: parseNumber },
    { id: "ctl-bevel-0",    field: "bevel0",    parse: String      },
    { id: "ctl-angle-0",    field: "angle0",    parse: parseNumber },
    { id: "ctl-bevel-1",    field: "bevel1",    parse: String      },
    { id: "ctl-angle-1",    field: "angle1",    parse: parseNumber },
    { id: "ctl-bevel-2",    field: "bevel2",    parse: String      },
    { id: "ctl-angle-2",    field: "angle2",    parse: parseNumber },
    { id: "ctl-size",       field: "size",      parse: parseNumber },
    { id: "ctl-size-noise", field: "sizeNoise", parse: parseNumber },
    { id: "ctl-height",     field: "height",    parse: parseNumber },
    { id: "ctl-seed",       field: "seed",      parse: parseSeed   },
  ],
  toggles: ["perChunk", "tint", "fill", "lines", "diagonals", "cracks"],
  // Three 7-cell chunks are cheap enough to rebuild on every edit; only a new seed waits for apply.
  rebuild: new Set(["seed"]),
  live: new Set([
    "bevel", "angle", "bevel0", "angle0", "bevel1", "angle1", "bevel2", "angle2", "size", "sizeNoise", "height",
  ]),
};

// An input's `min`/`max` don't stop typing; past `max` a speed of 100000 froze the treadmill.
// Live fields only: rebuild fields start from Makefile values (`make RADIUS=12`) that may exceed `max`.
const clampToInput = (v, el) => (typeof v === "number" && Number.isFinite(v)
  ? Math.min(Number(el?.max || Infinity), Math.max(Number(el?.min || -Infinity), v))
  : v);

/** A number, or 0 for an empty or half-typed box: these fields feed geometry, where NaN would break the whole chunk. */
function parseNumber(raw) {
  return Number.parseFloat(raw) || 0;
}

function parseSeed(raw) {
  const trimmed = String(raw ?? "").trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? (n >>> 0) : null;
}

/**
 * Snapshot the current settings from the DOM. Used at boot and on every change.
 *
 * @param {HTMLElement} rootEl The `.controls` element.
 * @param {ControlSchema} schema The page's control surface.
 */
export function readSettingsFromDOM(rootEl, schema) {
  const out = {};
  for (const spec of schema.inputs) {
    const el = rootEl.querySelector(`#${spec.id}`);
    const v = spec.parse(el?.value ?? "");
    out[spec.field] = schema.live.has(spec.field) ? clampToInput(v, el) : v;
  }
  // Display flags reflect the current button .on state.
  for (const k of schema.toggles) {
    const btn = rootEl.querySelector(`#btn-${k}`);
    out[k] = !!btn?.classList.contains("on");
  }
  return out;
}

const debounce = (fn, ms) => {
  let timer = null;
  return (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, ms);
  };
};

/**
 * Wire up all sidebar inputs and buttons.
 *
 * @param {HTMLElement} rootEl - the .controls element.
 * @param {object} cb
 * @param {object} cb.initialSettings - the snapshot used to mount the scene.
 * @param {(settings: object) => void} cb.onApply  - rebuild knobs.
 * @param {(settings: object) => void} cb.onLive   - live (visual) knobs.
 * @param {(key: string, on: boolean) => void} cb.onToggle - display flags.
 * @param {ControlSchema} cb.schema - the page's control surface.
 */
export function bindControls(
  rootEl,
  { initialSettings, onApply, onLive, onToggle, schema },
) {
  const read = () => readSettingsFromDOM(rootEl, schema);
  const liveDispatch = debounce(() => onLive(read()), 80);

  for (const spec of schema.inputs) {
    const el = rootEl.querySelector(`#${spec.id}`);
    if (!el) continue;

    if (schema.live.has(spec.field)) {
      // `input` covers typing, arrow-stepping and <select> picks.
      el.addEventListener("input", liveDispatch);
      // Once the edit is committed, show the clamped number the scene is using
      // (doing it on `input` would fight the user mid-typing).
      el.addEventListener("change", () => {
        const v = spec.parse(el.value), c = clampToInput(v, el);
        if (!Object.is(c, v)) el.value = String(c);
      });
    }
    if (schema.rebuild.has(spec.field)) {
      // Pressing Enter inside a rebuild input triggers Apply, mirroring the
      // common form-submit muscle memory.
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onApply(read());
        }
      });
    }
  }

  rootEl.querySelector("#btn-apply")?.addEventListener("click", () => {
    onApply(read());
  });

  // Re-roll: blank the seed input so the next Apply picks fresh randomness,
  // then immediately apply.
  rootEl.querySelector("#btn-regen")?.addEventListener("click", () => {
    const seedEl = rootEl.querySelector("#ctl-seed");
    if (seedEl) seedEl.value = "";
    onApply(read());
  });

  for (const k of schema.toggles) {
    const btn = rootEl.querySelector(`#btn-${k}`);
    if (!btn) continue;
    btn.addEventListener("click", () => {
      const next = !btn.classList.contains("on");
      btn.classList.toggle("on", next);
      onToggle(k, next);
    });
  }

  // initialSettings is the boot snapshot — captured before this binder runs;
  // accepted for symmetry and possible future use (e.g. reset-to-defaults).
  void initialSettings;
}
