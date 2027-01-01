/* @ts-self-types="./apicult_desigual.d.ts" */

/**
 * Opaque handle wrapping `HGridLayout`. Build once, query repeatedly.
 */
export class WasmLayout {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLayoutFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmlayout_free(ptr, 0);
    }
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
     * @returns {Float32Array}
     */
    face_bridge_quads() {
        const ret = wasm.wasmlayout_face_bridge_quads(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Per-hex face fans, flat `n_hexes * 54` floats (6 center-fan tris ×
     * 3 verts × 3 floats). The grouping is stable: the i-th 54-float slice
     * owns the 6 tris of the i-th hex in `shapes::hexagon` traversal order.
     * Lets the JS side address whole hex cells (e.g. random-subset overlays
     * like the y-axis band shader) without reconstructing the grouping
     * from the flat `tris` stream.
     * @returns {Float32Array}
     */
    face_tris() {
        const ret = wasm.wasmlayout_face_tris(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Build a bounded grid of `radius` rings with project defaults
     * (`HGridSettings::default()`) and the two noise seeds.
     * @param {number} radius
     * @param {number} height_seed
     * @param {number} radius_seed
     */
    constructor(radius, height_seed, radius_seed) {
        const ret = wasm.wasmlayout_new(radius, height_seed, radius_seed);
        this.__wbg_ptr = ret;
        WasmLayoutFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Unified mesh stream: hex face fans, gap quad tris and junction tris.
     * Flat `n_tris * 9` floats.
     * @returns {Float32Array}
     */
    tris() {
        const ret = wasm.wasmlayout_tris(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Gap-quad perimeter segments. Flat `n_edges * 6`
     * floats (`x1,y1,z1,x2,y2,z2`); 4 segments per quad walking
     * `q[0]→q[1]→q[2]→q[3]→q[0]`. Quad-local edges `0`/`2` are bridge
     * (cross-gap), `1`/`3` are rim (along one hex's side); see module docs.
     * No tessellation diagonal — feed straight into a `THREE.LineSegments`
     * geometry.
     * @returns {Float32Array}
     */
    wire_edges() {
        const ret = wasm.wasmlayout_wire_edges(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
}
if (Symbol.dispose) WasmLayout.prototype[Symbol.dispose] = WasmLayout.prototype.free;

/**
 * The settings every chunk of a world shares (`HGridSettings`): project
 * defaults plus the two noise seeds, then whatever the setters change.
 */
export class WasmSettings {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSettingsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsettings_free(ptr, 0);
    }
    /**
     * Project defaults with the two noise seeds.
     * @param {number} height_seed
     * @param {number} radius_seed
     */
    constructor(height_seed, radius_seed) {
        const ret = wasm.wasmsettings_new(height_seed, radius_seed);
        this.__wbg_ptr = ret;
        WasmSettingsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Bevel every gap at `angle_deg` (`0.0..90.0`), measured from the higher
     * cell of each gap, or from the lower one.
     * @param {number} angle_deg
     * @param {boolean} from_higher
     */
    set_bevel(angle_deg, from_higher) {
        wasm.wasmsettings_set_bevel(this.__wbg_ptr, angle_deg, from_higher);
    }
    /**
     * Heights range over `0..=max_height` world units, varying over about
     * `scale` world units.
     * @param {number} max_height
     * @param {number} scale
     */
    set_heights(max_height, scale) {
        wasm.wasmsettings_set_heights(this.__wbg_ptr, max_height, scale);
    }
    /**
     * Cell radii range over `min..=max` of the full-size cell (`0.0..=1.0`).
     * @param {number} min
     * @param {number} max
     */
    set_radius_ratios(min, max) {
        wasm.wasmsettings_set_radius_ratios(this.__wbg_ptr, min, max);
    }
}
if (Symbol.dispose) WasmSettings.prototype[Symbol.dispose] = WasmSettings.prototype.free;

/**
 * World `[x, z]` of chunk `(q, r)`'s centre cell. Needs no seeds.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 * @param {number} chunk_radius
 * @param {number} q
 * @param {number} r
 * @returns {Float32Array}
 */
export function chunk_center(chunk_radius, q, r) {
    const ret = wasm.chunk_center(chunk_radius, q, r);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * `HGridLayout::entangled_seam_counts` of chunk `(q, r)`: flat
 * `[quad_tris, junction_tris, …]`, 2 ints per entangled cell.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 * @param {WasmSettings} settings
 * @param {number} chunk_radius
 * @param {number} q
 * @param {number} r
 * @returns {Uint32Array}
 */
export function chunk_entangled_seam_counts(settings, chunk_radius, q, r) {
    _assertClass(settings, WasmSettings);
    const ret = wasm.chunk_entangled_seam_counts(settings.__wbg_ptr, chunk_radius, q, r);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * `entangled_seam_keys` of chunk `(q, r)`, flat `[owner_q, owner_r, also_q,
 * also_r, …]`, 4 ints per seam tri. A key with no `also` repeats its owner
 * there, which makes rule 1 (`EntangledSeam::drawn`) reduce to "owner not
 * loaded" with no special case. Of the settings only the bevel matters: it
 * cuts each gap piece into more tris.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 * @param {WasmSettings} settings
 * @param {number} chunk_radius
 * @param {number} q
 * @param {number} r
 * @returns {Int32Array}
 */
export function chunk_entangled_seam_keys(settings, chunk_radius, q, r) {
    _assertClass(settings, WasmSettings);
    const ret = wasm.chunk_entangled_seam_keys(settings.__wbg_ptr, chunk_radius, q, r);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayI32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * `HGridLayout::entangled_seam_tris` of chunk `(q, r)`: flat `n_tris * 9`
 * world-space floats, parallel to [`chunk_entangled_seam_keys`]. Draw a tri
 * only while `EntangledSeam::drawn` holds for its key.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 * @param {WasmSettings} settings
 * @param {number} chunk_radius
 * @param {number} q
 * @param {number} r
 * @returns {Float32Array}
 */
export function chunk_entangled_seam_tris(settings, chunk_radius, q, r) {
    _assertClass(settings, WasmSettings);
    const ret = wasm.chunk_entangled_seam_tris(settings.__wbg_ptr, chunk_radius, q, r);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * `HGridLayout::own_cell_states` of chunk `(q, r)`: flat
 * `[q, r, height, radius, …]`, 4 floats per own cell in `shapes::hexagon` order.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 * @param {WasmSettings} settings
 * @param {number} chunk_radius
 * @param {number} q
 * @param {number} r
 * @returns {Float32Array}
 */
export function chunk_own_cell_states(settings, chunk_radius, q, r) {
    _assertClass(settings, WasmSettings);
    const ret = wasm.chunk_own_cell_states(settings.__wbg_ptr, chunk_radius, q, r);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * `HGridLayout::own_tris` of chunk `(q, r)`: flat `n_tris * 9` world-space
 * floats, 14 tris per own cell, 26 with a bevel. Always drawn.
 *
 * @throws when the chunk can't be built (see `HGridLayout::for_chunk`).
 * @param {WasmSettings} settings
 * @param {number} chunk_radius
 * @param {number} q
 * @param {number} r
 * @returns {Float32Array}
 */
export function chunk_own_tris(settings, chunk_radius, q, r) {
    _assertClass(settings, WasmSettings);
    const ret = wasm.chunk_own_tris(settings.__wbg_ptr, chunk_radius, q, r);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_02b8ce375795f720: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg___wbindgen_throw_5fdf39e2e70b75b3: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./apicult_desigual_bg.js": import0,
    };
}

const WasmLayoutFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmlayout_free(ptr, 1));
const WasmSettingsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsettings_free(ptr, 1));

function _assertClass(instance, klass) {
    if (!(instance instanceof klass)) {
        throw new Error(`expected instance of ${klass.name}`);
    }
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayI32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getInt32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedInt32ArrayMemory0 = null;
function getInt32ArrayMemory0() {
    if (cachedInt32ArrayMemory0 === null || cachedInt32ArrayMemory0.byteLength === 0) {
        cachedInt32ArrayMemory0 = new Int32Array(wasm.memory.buffer);
    }
    return cachedInt32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    if (len <= 12) {
        const mem = getUint8ArrayMemory0();
        const end = ptr + len;
        let str = '';
        let i = ptr;
        for (; i + 4 <= end; i += 4) {
            const a = mem[i], b = mem[i + 1], c = mem[i + 2], d = mem[i + 3];
            if ((a | b | c | d) > 0x7F) break;
            str += String.fromCharCode(a, b, c, d);
        }
        for (; i < end; i++) {
            if (mem[i] > 0x7F) break;
            str += String.fromCharCode(mem[i]);
        }
        if (i === end) return str;
    }
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat32ArrayMemory0 = null;
    cachedInt32ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('apicult_desigual_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
