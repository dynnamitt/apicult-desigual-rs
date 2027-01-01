<p align="center">
  <img src="docs/logo.svg" width="160" alt="apicult-desigual logo: one hex cell with the gap quads and junction triangles it owns">
</p>

# apicult-desigual

[![Rust 2024](https://img.shields.io/badge/Rust-2024-CE422B?style=for-the-badge&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![WebAssembly](https://img.shields.io/badge/wasm--bindgen-654FF0?style=for-the-badge&logo=webassembly&logoColor=white)](https://rustwasm.github.io/wasm-bindgen/)
[![Live WebGL Demo](https://img.shields.io/badge/Live_Demo-WebGL-0A6CB1?style=for-the-badge&logo=webgl&logoColor=white&labelColor=000000)](https://dynnamitt.github.io/apicult-desigual-rs/)

**apicult(desigual)** is a hexagonal layout system where each cell can shrink below its normal-form (100%) size — controlled by `min_radius_ratio` / `max_radius_ratio` in `[0.0, 1.0]` — with bridge geometry filling the gaps to its neighbors. Random seeds drive per-cell size and 3D height.

- _apicult_ — from **apiculture** (beekeeping); the honeycomb.
- _desigual_ — Spanish for "uneven", in the spirit of Norwegian _kupert_: hilly, uneasy terrain.

---

A Rust hex-grid geometry library — noise-driven terrain layout, spatial math, gap analysis, and SVG/JSON serialization. Compiles to a `wasm32-unknown-unknown` target via `wasm-bindgen` for zero-copy mesh streaming into browser renderers.

Zero game-engine dependencies — `glam` for vectors, `hexx` for hex coordinates, `noise` for Fbm terrain generation.

The [live demo](https://dynnamitt.github.io/apicult-desigual-rs/) constructs the layout entirely inside the wasm module on page load and pulls flat `Float32Array` buffers (welded mesh + wireframe edges) straight into a thin three.js viewer — no JSON round-trip, no JS-side geometry. The same page also shows the plain and rich SVG variants for comparison.

The [geometry guide](https://dynnamitt.github.io/apicult-desigual-rs/guide.html) ([`docs/guide.html`](docs/guide.html)) defines its terms (cell, face, gap quad, junction triangle) and explains the math functions, the hexx resolution functions, which triangles each cell owns, entangled cells and streaming chunks, with drawings.

## What it does

- **`HGridLayout`** -- builds a bounded hex grid of `radius` rings (`HGridLayout::new(&settings, radius)`), or one chunk of an unbounded world with its stored edits (`HGridLayout::for_chunk(&settings, coord, chunk_radius, &overrides)`, a `Result`), sampling Fbm noise for per-hex heights and radii. Provides vertex computation, coordinate conversion, IDW height interpolation, and triangulated geometry: `gap_quads`, `gap_tris`, `hex_face_tris`, `gap_quad_tris`, and the unified `all_tris()` stream (gap quads split along the canonical `[v0, v2]` diagonal). A chunk layout's outer ring is *entangled* (`is_entangled`): neighbour cells held only so the gaps along the chunk's edge have both sides.
- **Beveled gaps** -- `HGridSettings::bevel: Option<Bevel { angle_deg, from }>` adds one edge along the middle of every gap quad and a small centre triangle in every junction. `from` picks which cell of a gap slopes at the angle: `BevelFrom::Higher` (a soft lip, then a wall down) or `BevelFrom::Lower` (the lower cell slopes, the higher one drops to meet it). `None`, the default, changes nothing.
- **Gap analysis** -- `gap_filler` counts quad/tri gaps using even-edge ownership rules. `quad_corner_indices` maps edge indices to the four corners forming each quad.
- **Serialization** -- `SerializeGeo` trait with three implementors: `SvgPlain`, `SvgRich`, `JsonV1` (`{hexes, edges, quads, tris}`). The web 3D demo bypasses JSON entirely and pulls geometry through the wasm module instead.
- **Wasm bindings** -- `WasmLayout` exposes flat `Float32Array` buffers for the welded fill mesh (`tris`), gap-quad perimeter segments (`wire_edges`), and per-hex face fans grouped 54 floats at a time (`face_tris`). The `chunk_*` functions hand out one chunk's own tris, entangled seam tris and seam keys for the treadmill.
- **Pure math helpers** -- `edge_cuboid_transform`, `gap_vertex_data`, `map_noise_to_range`, `idw_interpolate_height`.

## Usage

```rust
use apicult_desigual::{HGridLayout, HGridSettings};

let mut settings = HGridSettings::default();
settings.height_noise.seed = 7; // NoiseParams { seed, octaves, scale }, one per noise channel
let layout = HGridLayout::new(&settings, 10); // 10 rings around the origin

let height = layout.cell(&hexx::Hex::ZERO).unwrap().height;
let vertex = layout.vertex(hexx::Hex::ZERO, 0);
let ground = layout.interpolate_height(glam::Vec2::new(5.0, 3.0));

// Unified triangle stream — diagonal choice owned here, not on the client.
let tris = layout.all_tris();
```

## Preview example

The `geo_export` example streams the grid to stdout in any of the supported formats. It's the same binary that drives the [live WebGL demo](https://dynnamitt.github.io/apicult-desigual-rs/):

```sh
cargo run --example geo_export                                   # plain SVG (gray, no labels)
cargo run --example geo_export -- 5 2.0 --format svg-rich        # green fill, outlined strokes, height labels
cargo run --example geo_export -- 5 2.0 --format json-v1         # {hexes, edges, quads, tris}
cargo run --example geo_export -- --seed 7                       # override the height-noise seed
```

`--rich` and `--json` remain as backward-compat aliases for `--format svg-rich` and `--format json-v1`.

The web 3D demo loads geometry directly from a `wasm-bindgen` build of the lib (no JSON fetch at runtime). Build the wasm bindings with:

```sh
rustup target add wasm32-unknown-unknown      # one-time setup
wasm-pack build --target web --features wasm  # writes web/pkg/{apicult_desigual.js, _bg.wasm, .d.ts}
```

The bundle contains several interactive pages over the same geometry, plus the static `guide.html`: `index.html`, a three.js treadmill of seven streaming chunks around a moving camera; `hex-units.html`, a Babylon.js demo where units pathfind across the grid (`web/hex-units.md`); `hex-crawler.html`, a Phaser board where a character with no sprite *is* the fill, creeping hex to hex and lighting the gap quads as it crosses (`web/hex-crawler.md`); `hex-bevel.html`, three.js wireframes of one 7-cell chunk with both kinds of beveled gap side by side.

To build the whole preview page (SVGs + v1 JSON + wasm pkg + HTML) locally, use the root Makefile target:

```sh
make preview                        # writes into target/www-preview/ with a random HSEED
make HSEED=42 preview               # pin the seed for a reproducible bundle
make RADIUS=4 PAD=1.0 preview       # override grid params
make UNITS_RADIUS=6 preview         # grid radius for the units demo only
make CRAWLER_RADIUS=2 preview       # grid radius for the crawler demo only
```

## Dependencies

| Crate       | Purpose                          |
| ----------- | -------------------------------- |
| `glam` 0.30 | Vec2, Vec3, Quat                 |
| `hexx` 0.24 | Hex coordinates, layouts, shapes |
| `noise` 0.9 | Fbm/Perlin terrain generation    |
