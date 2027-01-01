//! Hex grid geometry: layout, noise-driven terrain, and pure math helpers.
//!
//! Zero ECS dependencies — uses `glam` for vector math, `hexx` for hex
//! coordinates, and `noise` for terrain generation.

pub mod chunk;
pub mod layout;
pub mod math;
pub mod serialize;

pub use chunk::{ENTANGLED_SEAM_DRAWN_TABLE, EntangledSeam, delta, entangled_seam_keys};
pub use layout::{
    Bevel, BevelFrom, ChunkError, Delta, HGridLayout, HGridSettings, HexCell, NoiseParams,
    NoiseType, Override, Relief, TriSequence,
};
pub use math::{
    edge_cuboid_transform, gap_filler, gap_vertex_data, half_gap_width, idw_interpolate_height,
    map_noise_to_range, quad_corner_indices,
};
pub use serialize::{JsonV1, SerializeGeo, SvgPlain, SvgRich};

#[cfg(feature = "wasm")]
mod wasm;
