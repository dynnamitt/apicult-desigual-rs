/* tslint:disable */
/* eslint-disable */

/**
 * Opaque handle wrapping `HGridLayout`. Build once, query repeatedly.
 */
export class WasmLayout {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Per-hex face-edge bridge quads, flat
     * `n_hexes * 78` floats: 6 slots × 13 floats per slot
     * (`[flag, v0x, v0y, v0z, ..., v3x, v3y, v3z]`). `flag` is `1.0`
     * when a bridge exists on that face edge, `0.0` on border edges
     * (the 12 vertex floats are zeros in that case). Stride and hex
     * ordering match [`face_tris`] — the i-th 78-float slice owns the
     * 6 bridges of the i-th hex. Quad-corner order matches
     * the `gap_quads` layout: `v0` / `v3` lie on the source hex
     * perimeter, `n0` / `n1` on the neighbor — JS picks one of the 6
     * slots per selected hex and emits two band-shaded tris bridging
     * the gap.
     */
    face_bridge_quads(): Float32Array;
    /**
     * Per-hex face fans, flat `n_hexes * 54` floats (6 center-fan tris ×
     * 3 verts × 3 floats). The grouping is stable: the i-th 54-float slice
     * owns the 6 tris of the i-th hex in `shapes::hexagon` traversal order.
     * Lets the JS side address whole hex cells (e.g. random-subset overlays
     * like the y-axis band shader) without reconstructing the grouping
     * from the flat `tris` stream.
     */
    face_tris(): Float32Array;
    /**
     * Build a bounded grid of `radius` rings with project defaults
     * (`HGridSettings::default()`) and the two noise seeds.
     */
    constructor(radius: number, height_seed: number, radius_seed: number);
    /**
     * Unified mesh stream: hex face fans, gap quad tris and junction tris.
     * Flat `n_tris * 9` floats.
     */
    tris(): Float32Array;
    /**
     * Gap-quad perimeter segments. Flat `n_edges * 6`
     * floats (`x1,y1,z1,x2,y2,z2`); 4 segments per quad walking
     * `q[0]→q[1]→q[2]→q[3]→q[0]`. Quad-local edges `0`/`2` are bridge
     * (cross-gap), `1`/`3` are rim (along one hex's side); see module docs.
     * No tessellation diagonal — feed straight into a `THREE.LineSegments`
     * geometry.
     */
    wire_edges(): Float32Array;
}

/**
 * The settings every chunk of a world shares (`HGridSettings`): project
 * defaults plus the two noise seeds, then whatever the setters change.
 */
export class WasmSettings {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Project defaults with the two noise seeds.
     */
    constructor(height_seed: number, radius_seed: number);
    /**
     * Bevel every gap at `angle_deg` (`0.0..90.0`), measured from the higher
     * cell of each gap, or from the lower one.
     */
    set_bevel(angle_deg: number, from_higher: boolean): void;
    /**
     * Heights range over `0..=max_height` world units, varying over about
     * `scale` world units.
     */
    set_heights(max_height: number, scale: number): void;
    /**
     * Cell radii range over `min..=max` of the full-size cell (`0.0..=1.0`).
     */
    set_radius_ratios(min: number, max: number): void;
}

/**
 * World `[x, z]` of chunk `(q, r)`'s centre cell. Needs no seeds.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 */
export function chunk_center(chunk_radius: number, q: number, r: number): Float32Array;

/**
 * `HGridLayout::entangled_seam_counts` of chunk `(q, r)`: flat
 * `[quad_tris, junction_tris, …]`, 2 ints per entangled cell.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 */
export function chunk_entangled_seam_counts(settings: WasmSettings, chunk_radius: number, q: number, r: number): Uint32Array;

/**
 * `entangled_seam_keys` of chunk `(q, r)`, flat `[owner_q, owner_r, also_q,
 * also_r, …]`, 4 ints per seam tri. A key with no `also` repeats its owner
 * there, which makes rule 1 (`EntangledSeam::drawn`) reduce to "owner not
 * loaded" with no special case. Of the settings only the bevel matters: it
 * cuts each gap piece into more tris.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 */
export function chunk_entangled_seam_keys(settings: WasmSettings, chunk_radius: number, q: number, r: number): Int32Array;

/**
 * `HGridLayout::entangled_seam_tris` of chunk `(q, r)`: flat `n_tris * 9`
 * world-space floats, parallel to [`chunk_entangled_seam_keys`]. Draw a tri
 * only while `EntangledSeam::drawn` holds for its key.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 */
export function chunk_entangled_seam_tris(settings: WasmSettings, chunk_radius: number, q: number, r: number): Float32Array;

/**
 * `HGridLayout::own_cell_states` of chunk `(q, r)`: flat
 * `[q, r, height, radius, …]`, 4 floats per own cell in `shapes::hexagon` order.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 */
export function chunk_own_cell_states(settings: WasmSettings, chunk_radius: number, q: number, r: number): Float32Array;

/**
 * `HGridLayout::own_tris` of chunk `(q, r)`: flat `n_tris * 9` world-space
 * floats, 14 tris per own cell, 26 with a bevel. Always drawn.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 */
export function chunk_own_tris(settings: WasmSettings, chunk_radius: number, q: number, r: number): Float32Array;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasmlayout_free: (a: number, b: number) => void;
    readonly __wbg_wasmsettings_free: (a: number, b: number) => void;
    readonly chunk_center: (a: number, b: number, c: number) => [number, number, number, number];
    readonly chunk_entangled_seam_counts: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly chunk_entangled_seam_keys: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly chunk_entangled_seam_tris: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly chunk_own_cell_states: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly chunk_own_tris: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly wasmlayout_face_bridge_quads: (a: number) => [number, number];
    readonly wasmlayout_face_tris: (a: number) => [number, number];
    readonly wasmlayout_new: (a: number, b: number, c: number) => number;
    readonly wasmlayout_tris: (a: number) => [number, number];
    readonly wasmlayout_wire_edges: (a: number) => [number, number];
    readonly wasmsettings_new: (a: number, b: number) => number;
    readonly wasmsettings_set_bevel: (a: number, b: number, c: number) => void;
    readonly wasmsettings_set_heights: (a: number, b: number, c: number) => void;
    readonly wasmsettings_set_radius_ratios: (a: number, b: number, c: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
