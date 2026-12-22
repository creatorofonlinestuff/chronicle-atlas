//! Chronicle · Atlas timeline engine.
//!
//! Pure, dependency-free Rust used three ways:
//! * native tests (`cargo test`)
//! * WebAssembly via `wasm-pack build --features wasm`
//! * documentation of the same algorithms the TypeScript fallback mirrors.

const FNV_OFFSET: u32 = 0x811c_9dc5;
const FNV_PRIME: u32 = 0x0100_0193;

/// FNV-1a over UTF-8 bytes.
pub fn fnv1a(input: &str, seed: u32) -> u32 {
    let mut h = seed;
    for byte in input.as_bytes() {
        h ^= *byte as u32;
        h = h.wrapping_mul(FNV_PRIME);
    }
    h
}

/// Rolling state hash for a timeline snapshot: 16 hex characters.
pub fn timeline_hash(input: &str) -> String {
    let a = fnv1a(input, FNV_OFFSET);
    let b = fnv1a(input, a ^ 0x9e37_79b9);
    format!("{:08x}{:08x}", a, b)
}

/// Jaccard distance between two decision paths, in [0, 1].
pub fn branch_divergence(a: &[String], b: &[String]) -> f64 {
    let shared = a.iter().filter(|x| b.contains(x)).count();
    let union = a.len() + b.len() - shared;
    if union == 0 {
        0.0
    } else {
        1.0 - shared as f64 / union as f64
    }
}

/// Hamming distance between the hex digits of two timeline hashes.
pub fn hash_distance(a: &str, b: &str) -> u32 {
    let mut bits = 0;
    for (ca, cb) in a.chars().zip(b.chars()) {
        if let (Some(x), Some(y)) = (ca.to_digit(16), cb.to_digit(16)) {
            bits += (x ^ y).count_ones();
        }
    }
    bits + (a.len().abs_diff(b.len()) as u32) * 4
}

/// A weighted influence site on the map.
#[derive(Debug, Clone, Copy)]
pub struct Site {
    pub x: f64,
    pub y: f64,
    pub weight: f64,
}

fn cell_area_km2(lon0: f64, lat0: f64, lon1: f64, lat1: f64) -> f64 {
    let mid_lat = ((lat0 + lat1) / 2.0).to_radians();
    let width = (lon1 - lon0).abs() * 111.32 * mid_lat.cos();
    let height = (lat1 - lat0).abs() * 110.57;
    width * height
}

/// Shannon entropy in bits: H(X) = -Σ p log₂ p. Mirrors
/// `shannonEntropy` in src/sim/particleFilter.ts; returns NaN for invalid masses.
pub fn shannon_entropy(values: &[f64]) -> f64 {
    if values.iter().any(|value| !value.is_finite() || *value < 0.0) {
        return f64::NAN;
    }
    let total: f64 = values.iter().sum();
    if total <= 0.0 {
        return 0.0;
    }
    let mut entropy = 0.0;
    for value in values {
        let p = value / total;
        if p > 0.0 {
            entropy -= p * p.log2();
        }
    }
    if entropy == 0.0 {
        0.0
    } else {
        entropy
    }
}

/// Effective sample size: ESS = (Σw)² / Σw². Mirrors `effectiveSampleSize`.
pub fn effective_sample_size(weights: &[f64]) -> f64 {
    if weights.iter().any(|weight| !weight.is_finite() || *weight < 0.0) {
        return f64::NAN;
    }
    let total: f64 = weights.iter().sum();
    if total <= 0.0 {
        return 0.0;
    }
    let sum_squares: f64 = weights.iter().map(|weight| (weight / total).powi(2)).sum();
    if sum_squares <= 0.0 {
        0.0
    } else {
        1.0 / sum_squares
    }
}

/// Indices of point events whose year lies in the inclusive range.
/// The range is normalised, so `(1991, -2600)` is the same interval.
pub fn events_in_range(events: &[f64], start: f64, end: f64) -> Vec<u32> {
    let (lo, hi) = if start <= end { (start, end) } else { (end, start) };
    events
        .iter()
        .enumerate()
        .filter(|(_, year)| year.is_finite() && **year >= lo && **year <= hi)
        .map(|(index, _)| index as u32)
        .collect()
}

/// Indices of intervals (case-study spans) that contain a year.
pub fn intervals_in_range(starts: &[f64], ends: &[f64], year: f64) -> Vec<u32> {
    let mut out = Vec::new();
    for index in 0..starts.len().min(ends.len()) {
        let (a, b) = if starts[index] <= ends[index] {
            (starts[index], ends[index])
        } else {
            (ends[index], starts[index])
        };
        if year.is_finite() && year >= a && year <= b {
            out.push(index as u32);
        }
    }
    out
}

/// Greedy lane assignment for timeline ticks. Positions must already be in
/// placement order; the result is one lane index per input position.
pub fn cluster_lanes(positions: &[f64], min_gap: f64, lane_count: usize) -> Vec<u32> {
    let lanes = lane_count.max(1);
    let gap = if min_gap.is_finite() && min_gap > 0.0 { min_gap } else { 0.0 };
    let mut ends = vec![f64::NEG_INFINITY; lanes];
    let mut out = Vec::with_capacity(positions.len());
    for &position in positions {
        if !position.is_finite() {
            out.push(0);
            continue;
        }
        let free = (0..lanes).find(|lane| position - ends[*lane] >= gap);
        let lane = free.unwrap_or_else(|| {
            (0..lanes)
                .min_by(|a, b| ends[*a].partial_cmp(&ends[*b]).unwrap_or(std::cmp::Ordering::Equal))
                .unwrap_or(0)
        });
        ends[lane] = position;
        out.push(lane as u32);
    }
    out
}

/// Weighted Voronoi on a grid; returns the approximate area (km²) per site.
/// Mirrors the TypeScript fallback in `src/sim/voronoi.ts`.
pub fn voronoi_areas(sites: &[Site], bbox: (f64, f64, f64, f64), resolution: usize) -> Vec<f64> {
    if sites.is_empty() {
        return Vec::new();
    }
    let (min_x, min_y, max_x, max_y) = bbox;
    let cols = resolution.max(4);
    let cell_w = (max_x - min_x) / cols as f64;
    let span_y = max_y - min_y;
    let rows = (((resolution as f64) * span_y / (max_x - min_x).max(1e-9)).round() as usize).max(6);
    let cell_h = span_y / rows as f64;
    let mut areas = vec![0.0; sites.len()];
    for row in 0..rows {
        for col in 0..cols {
            let lon = min_x + (col as f64 + 0.5) * cell_w;
            let lat = min_y + (row as f64 + 0.5) * cell_h;
            let cos_lat = lat.to_radians().cos();
            let mut best = 0usize;
            let mut best_d = f64::INFINITY;
            for (i, site) in sites.iter().enumerate() {
                let dx = (lon - site.x) * cos_lat;
                let dy = lat - site.y;
                let d = (dx * dx + dy * dy).sqrt() / site.weight.max(0.1);
                if d < best_d - 1e-12 {
                    best_d = d;
                    best = i;
                }
            }
            areas[best] += cell_area_km2(
                min_x + col as f64 * cell_w,
                min_y + row as f64 * cell_h,
                min_x + (col + 1) as f64 * cell_w,
                min_y + (row + 1) as f64 * cell_h,
            );
        }
    }
    areas
}

#[cfg(feature = "wasm")]
mod wasm_api {
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen]
    pub fn timeline_hash_wasm(input: &str) -> String {
        crate::timeline_hash(input)
    }

    #[wasm_bindgen]
    pub fn branch_divergence_wasm(a: &str, b: &str) -> f64 {
        let av: Vec<String> = a.split('|').filter(|s| !s.is_empty()).map(str::to_string).collect();
        let bv: Vec<String> = b.split('|').filter(|s| !s.is_empty()).map(str::to_string).collect();
        crate::branch_divergence(&av, &bv)
    }

    #[wasm_bindgen]
    pub fn hash_distance_wasm(a: &str, b: &str) -> u32 {
        crate::hash_distance(a, b)
    }

    #[wasm_bindgen]
    pub fn events_in_range_wasm(events: &[f64], start: f64, end: f64) -> Vec<u32> {
        crate::events_in_range(events, start, end)
    }

    #[wasm_bindgen]
    pub fn intervals_in_range_wasm(starts: &[f64], ends: &[f64], year: f64) -> Vec<u32> {
        crate::intervals_in_range(starts, ends, year)
    }

    #[wasm_bindgen]
    pub fn cluster_lanes_wasm(positions: &[f64], min_gap: f64, lane_count: usize) -> Vec<u32> {
        crate::cluster_lanes(positions, min_gap, lane_count)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hash_is_deterministic() {
        let a = timeline_hash("grand-trunk@1600#gt-d1560:x;gt-d1600:y");
        let b = timeline_hash("grand-trunk@1600#gt-d1560:x;gt-d1600:y");
        assert_eq!(a, b);
        assert_eq!(a.len(), 16);
    }

    #[test]
    fn hash_changes_with_state() {
        assert_ne!(timeline_hash("state-a"), timeline_hash("state-b"));
    }

    #[test]
    fn hash_distance_zero_for_identical() {
        let h = timeline_hash("same");
        assert_eq!(hash_distance(&h, &h), 0);
    }

    #[test]
    fn divergence_is_zero_for_identical_paths() {
        let p = vec!["d1:a".to_string(), "d2:b".to_string()];
        assert_eq!(branch_divergence(&p, &p), 0.0);
    }

    #[test]
    fn divergence_is_one_for_disjoint_paths() {
        let a = vec!["d1:a".to_string()];
        let b = vec!["d2:b".to_string()];
        assert!((branch_divergence(&a, &b) - 1.0).abs() < 1e-9);
    }

    #[test]
    fn divergence_is_symmetric() {
        let a = vec!["d1:a".to_string(), "d2:b".to_string()];
        let b = vec!["d2:b".to_string(), "d3:c".to_string()];
        let ab = branch_divergence(&a, &b);
        let ba = branch_divergence(&b, &a);
        assert!((ab - ba).abs() < 1e-12);
    }

    #[test]
    fn voronoi_total_area_covers_bbox() {
        let sites = [
            Site { x: 70.0, y: 20.0, weight: 1.0 },
            Site { x: 90.0, y: 30.0, weight: 1.0 },
            Site { x: 80.0, y: 10.0, weight: 1.0 },
        ];
        let bbox = (68.0, 8.0, 92.0, 34.0);
        let areas = voronoi_areas(&sites, bbox, 60);
        let total: f64 = areas.iter().sum();
        let expected = cell_area_km2(bbox.0, bbox.1, bbox.2, bbox.3);
        assert!((total - expected).abs() / expected < 0.02, "total {total} vs {expected}");
    }

    #[test]
    fn voronoi_heavier_site_gets_more_area() {
        let sites = [
            Site { x: 78.0, y: 22.0, weight: 2.4 },
            Site { x: 79.0, y: 22.0, weight: 0.6 },
        ];
        let areas = voronoi_areas(&sites, (70.0, 15.0, 88.0, 30.0), 80);
        assert!(areas[0] > areas[1]);
    }

    #[test]
    fn voronoi_is_deterministic() {
        let sites = [
            Site { x: 77.0, y: 28.0, weight: 1.3 },
            Site { x: 88.0, y: 22.0, weight: 0.9 },
        ];
        let a = voronoi_areas(&sites, (68.0, 8.0, 97.0, 36.0), 50);
        let b = voronoi_areas(&sites, (68.0, 8.0, 97.0, 36.0), 50);
        assert_eq!(a, b);
    }

    #[test]
    fn entropy_matches_the_shared_fixtures() {
        assert!((shannon_entropy(&[0.5, 0.25, 0.25]) - 1.5).abs() < 1e-12);
        assert!((shannon_entropy(&[1.0, 1.0, 1.0, 1.0]) - 2.0).abs() < 1e-12);
        assert_eq!(shannon_entropy(&[1.0, 0.0, 0.0, 0.0]), 0.0);
        assert_eq!(shannon_entropy(&[]), 0.0);
        assert!(shannon_entropy(&[1.0, -1.0]).is_nan());
    }

    #[test]
    fn interval_queries_are_inclusive_and_normalised() {
        let events = vec![-2600.0, -480.0, 77.0, 1757.0, 1991.0];
        assert_eq!(events_in_range(&events, -500.0, 100.0), vec![1, 2]);
        assert_eq!(events_in_range(&events, 100.0, -500.0), vec![1, 2]);
        assert_eq!(events_in_range(&events, 1757.0, 1757.0), vec![3]);
        assert_eq!(events_in_range(&events, 0.0, f64::NAN), Vec::<u32>::new());
        let starts = vec![1791.0, -2600.0, 1347.0];
        let ends = vec![1804.0, -1900.0, 1353.0];
        assert_eq!(intervals_in_range(&starts, &ends, 1800.0), vec![0]);
        assert_eq!(intervals_in_range(&starts, &ends, -2000.0), vec![1]);
        assert_eq!(intervals_in_range(&starts, &ends, 0.0), Vec::<u32>::new());
    }

    #[test]
    fn lane_assignment_is_greedy_and_bounded() {
        assert_eq!(cluster_lanes(&[0.0, 1.0, 2.0, 3.0, 4.0, 5.0], 2.4, 3), vec![0, 1, 2, 0, 1, 2]);
        assert_eq!(cluster_lanes(&[0.0, 0.1, 0.2, 0.3], 2.4, 3), vec![0, 1, 2, 0]);
        assert_eq!(cluster_lanes(&[], 2.4, 3), Vec::<u32>::new());
        assert_eq!(cluster_lanes(&[f64::NAN, 4.0], 2.4, 2), vec![0, 0]);
        assert_eq!(cluster_lanes(&[1.0, 2.0], 0.0, 0), vec![0, 0]);
    }

    #[test]
    fn ess_matches_the_shared_fixtures() {
        assert!((effective_sample_size(&[1.0, 1.0, 1.0, 1.0]) - 4.0).abs() < 1e-12);
        assert!((effective_sample_size(&[2.0, 2.0]) - 2.0).abs() < 1e-12);
        assert!((effective_sample_size(&[1.0, 0.0, 0.0, 0.0]) - 1.0).abs() < 1e-12);
        assert_eq!(effective_sample_size(&[0.0, 0.0]), 0.0);
        assert!(effective_sample_size(&[f64::NAN]).is_nan());
    }
}
