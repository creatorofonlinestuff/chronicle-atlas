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

// ---------------------------------------------------------------------------
// Cross-language kernel helpers (mirrored by TypeScript, Python and Go)
// ---------------------------------------------------------------------------

/// Elapsed years between two historical years. Historical numbering has no
/// year 0 (1 BCE = -1, 1 CE = +1), so a cross-era span loses one year.
/// Returns None when either year is 0 or non-finite.
pub fn elapsed_years(a: f64, b: f64) -> Option<f64> {
    if !a.is_finite() || !b.is_finite() || a == 0.0 || b == 0.0 {
        return None;
    }
    let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
    Some(hi - lo - if lo < 0.0 && hi > 0.0 { 1.0 } else { 0.0 })
}

/// Great-circle distance in km on a sphere of radius 6371 km. Points are
/// (longitude, latitude) in degrees.
pub fn haversine_km(from: (f64, f64), to: (f64, f64)) -> f64 {
    let radius = 6371.0;
    let rad = |degrees: f64| degrees.to_radians();
    let d_lat = rad(to.1 - from.1);
    let d_lon = rad(to.0 - from.0);
    let lat1 = rad(from.1);
    let lat2 = rad(to.1);
    let h = (d_lat / 2.0).sin().powi(2) + lat1.cos() * lat2.cos() * (d_lon / 2.0).sin().powi(2);
    2.0 * radius * h.sqrt().min(1.0).asin()
}

/// Weighted directed edge for the shared causal-path fixture.
#[derive(Debug, Clone, Copy)]
pub struct KernelEdge {
    pub from: u32,
    pub to: u32,
    pub weight: f64,
}

/// Dijkstra over non-negative weighted directed edges. Ties break toward the
/// lowest node index so every language returns the same path.
pub fn weighted_shortest_path(
    node_count: usize,
    edges: &[KernelEdge],
    from: u32,
    to: u32,
) -> Option<(f64, Vec<u32>)> {
    if from as usize >= node_count || to as usize >= node_count {
        return None;
    }
    let usable: Vec<&KernelEdge> = edges
        .iter()
        .filter(|edge| (edge.from as usize) < node_count && (edge.to as usize) < node_count)
        .collect();
    if usable.iter().any(|edge| !edge.weight.is_finite() || edge.weight < 0.0) {
        return None;
    }
    let mut distance = vec![f64::INFINITY; node_count];
    let mut previous: Vec<Option<u32>> = vec![None; node_count];
    let mut visited = vec![false; node_count];
    distance[from as usize] = 0.0;
    loop {
        let mut current: Option<usize> = None;
        for id in 0..node_count {
            if visited[id] || !distance[id].is_finite() {
                continue;
            }
            current = match current {
                None => Some(id),
                Some(best) if distance[id] < distance[best] => Some(id),
                Some(best) if distance[id] == distance[best] && id < best => Some(id),
                other => other,
            };
        }
        let Some(current) = current else { break };
        if current == to as usize {
            break;
        }
        visited[current] = true;
        for edge in &usable {
            if edge.from as usize != current {
                continue;
            }
            let target = edge.to as usize;
            let candidate = distance[current] + edge.weight;
            if candidate < distance[target] {
                distance[target] = candidate;
                previous[target] = Some(current as u32);
            }
        }
    }
    if !distance[to as usize].is_finite() {
        return None;
    }
    let mut path = vec![to];
    let mut cursor = to;
    while cursor != from {
        cursor = previous[cursor as usize]?;
        path.push(cursor);
    }
    path.reverse();
    Some((distance[to as usize], path))
}

/// First directed cycle reachable from `start`, as a closed path, or None.
pub fn causal_cycle(node_count: usize, edges: &[KernelEdge], start: u32) -> Option<Vec<u32>> {
    if start as usize >= node_count {
        return None;
    }
    let usable: Vec<KernelEdge> = edges
        .iter()
        .copied()
        .filter(|edge| (edge.from as usize) < node_count && (edge.to as usize) < node_count)
        .collect();
    fn visit(
        id: u32,
        edges: &[KernelEdge],
        on_stack: &mut [bool],
        done: &mut [bool],
        stack: &mut Vec<u32>,
    ) -> Option<Vec<u32>> {
        stack.push(id);
        on_stack[id as usize] = true;
        for edge in edges.iter().filter(|edge| edge.from == id) {
            let next = edge.to;
            if on_stack[next as usize] {
                let at = stack.iter().position(|node| *node == next).unwrap_or(0);
                let mut cycle = stack[at..].to_vec();
                cycle.push(next);
                stack.pop();
                on_stack[id as usize] = false;
                return Some(cycle);
            }
            if done[next as usize] {
                continue;
            }
            if let Some(found) = visit(next, edges, on_stack, done, stack) {
                stack.pop();
                on_stack[id as usize] = false;
                return Some(found);
            }
        }
        stack.pop();
        on_stack[id as usize] = false;
        done[id as usize] = true;
        None
    }
    let mut on_stack = vec![false; node_count];
    let mut done = vec![false; node_count];
    let mut stack = Vec::new();
    visit(start, &usable, &mut on_stack, &mut done, &mut stack)
}

/// Nodes reachable from `origin` on the undirected projection, ascending.
pub fn reachable_ids(node_count: usize, edges: &[KernelEdge], origin: u32) -> Vec<u32> {
    if origin as usize >= node_count {
        return Vec::new();
    }
    let mut adjacency = vec![Vec::<u32>::new(); node_count];
    for edge in edges {
        if edge.from as usize >= node_count || edge.to as usize >= node_count {
            continue;
        }
        adjacency[edge.from as usize].push(edge.to);
        adjacency[edge.to as usize].push(edge.from);
    }
    for list in &mut adjacency {
        list.sort_unstable();
        list.dedup();
    }
    let mut seen = vec![false; node_count];
    seen[origin as usize] = true;
    let mut queue = vec![origin];
    let mut cursor = 0;
    while cursor < queue.len() {
        let current = queue[cursor] as usize;
        cursor += 1;
        for next in &adjacency[current] {
            if !seen[*next as usize] {
                seen[*next as usize] = true;
                queue.push(*next);
            }
        }
    }
    (0..node_count as u32).filter(|index| seen[*index as usize]).collect()
}

/// Component-size product when severing one edge disconnects its endpoints.
pub fn edge_criticality(node_count: usize, edges: &[KernelEdge], from: u32, to: u32) -> u32 {    if from == to || from as usize >= node_count || to as usize >= node_count {
        return 0;
    }
    let mut removed = false;
    let kept: Vec<KernelEdge> = edges
        .iter()
        .copied()
        .filter(|edge| {
            if !removed && ((edge.from == from && edge.to == to) || (edge.from == to && edge.to == from)) {
                removed = true;
                false
            } else {
                true
            }
        })
        .collect();
    if !removed {
        return 0;
    }
    let left = reachable_ids(node_count, &kept, from);
    let right = reachable_ids(node_count, &kept, to);
    if right.contains(&from) {
        return 0;
    }
    (left.len() * right.len()) as u32
}

/// Directed weighted edge for the shockwave propagation parity fixture.
#[derive(Debug, Clone, Copy)]
pub struct ShockEdge {
    pub from: u32,
    pub to: u32,
    pub weight: f64,
}

/// One node reached by a shockwave, with its dominant path.
#[derive(Debug, Clone)]
pub struct ShockArrival {
    pub id: u32,
    pub year: f64,
    pub amplitude: f64,
    pub path: Vec<u32>,
}

/// Damped temporal shockwave: forward-in-time relaxation where each hop
/// multiplies by the transmission weight and exp(-lambda * elapsed years).
pub fn propagate_shockwave(
    node_years: &[f64],
    edges: &[ShockEdge],
    seeds: &[u32],
    impulse: f64,
    attenuation: f64,
) -> Vec<ShockArrival> {
    let count = node_years.len();
    let lambda = if attenuation.is_finite() { attenuation.max(0.0) } else { 0.0 };
    let impulse = if impulse.is_finite() { impulse } else { 1.0 };
    let mut best: Vec<Option<ShockArrival>> = vec![None; count];
    for seed in seeds {
        if *seed as usize >= count {
            continue;
        }
        let better = best[*seed as usize].as_ref().map_or(true, |existing| impulse > existing.amplitude);
        if better {
            best[*seed as usize] = Some(ShockArrival {
                id: *seed,
                year: node_years[*seed as usize],
                amplitude: impulse,
                path: vec![*seed],
            });
        }
    }
    let usable: Vec<ShockEdge> = edges
        .iter()
        .copied()
        .filter(|edge| (edge.from as usize) < count && (edge.to as usize) < count)
        .collect();
    for _ in 0..count {
        let mut changed = false;
        for edge in &usable {
            let Some(source) = best[edge.from as usize].clone() else { continue };
            let from_year = node_years[edge.from as usize];
            let to_year = node_years[edge.to as usize];
            if to_year < from_year {
                continue;
            }
            let span = elapsed_years(from_year, to_year).unwrap_or(1.0).max(1.0);
            let weight = if edge.weight.is_finite() { edge.weight } else { 1.0 };
            let amplitude = source.amplitude * weight * (-lambda * span).exp();
            if !amplitude.is_finite() || amplitude <= 1e-9 {
                continue;
            }
            if best[edge.to as usize]
                .as_ref()
                .is_some_and(|existing| existing.amplitude >= amplitude - 1e-12)
            {
                continue;
            }
            let mut path = source.path;
            path.push(edge.to);
            best[edge.to as usize] = Some(ShockArrival { id: edge.to, year: to_year, amplitude, path });
            changed = true;
        }
        if !changed {
            break;
        }
    }
    let mut arrivals: Vec<ShockArrival> = best.into_iter().flatten().collect();
    arrivals.sort_by(|a, b| {
        a.year
            .partial_cmp(&b.year)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.id.cmp(&b.id))
    });
    arrivals
}

/// Saturating superposition of independent shock amplitudes:
/// A_net = 1 - prod(1 - clamp(A_k, 0, 1)).
pub fn combine_amplitudes(values: &[f64]) -> f64 {
    let mut remaining = 1.0f64;
    for value in values {
        let clamped = if value.is_finite() { value.clamp(0.0, 1.0) } else { 0.0 };
        remaining *= 1.0 - clamped;
    }
    1.0 - remaining
}

/// One independent origin of a multi-source shockwave.
pub struct ShockSource<'a> {
    pub seeds: &'a [u32],
    pub impulse: f64,
    pub attenuation: Option<f64>,
    pub delay_years: f64,
}

/// A node reached by a multi-source shockwave.
#[derive(Debug, Clone)]
pub struct MultiShockArrival {
    pub id: u32,
    pub year: f64,
    pub amplitude: f64,
    pub contributions: Vec<f64>,
    pub path: Vec<u32>,
    pub primary: usize,
    pub secondary: Vec<usize>,
}

/// Independent per-source propagation followed by saturating superposition.
pub fn propagate_multi_shockwave(
    node_years: &[f64],
    edges: &[ShockEdge],
    sources: &[ShockSource],
    attenuation: f64,
) -> Vec<MultiShockArrival> {
    let count = node_years.len();
    let mut contributions: Vec<Vec<f64>> = vec![vec![0.0; sources.len()]; count];
    let mut paths: Vec<Vec<Option<Vec<u32>>>> = vec![vec![None; count]; sources.len()];
    for (source_index, source) in sources.iter().enumerate() {
        let raw = source.attenuation.unwrap_or(attenuation);
        let lambda = if raw.is_finite() { raw.max(0.0) } else { 0.0 };
        let delay = if source.delay_years.is_finite() { source.delay_years.max(0.0) } else { 0.0 };
        let factor = (-lambda * delay).exp();
        for arrival in propagate_shockwave(node_years, edges, source.seeds, source.impulse, lambda) {
            let scaled = arrival.amplitude * factor;
            if !scaled.is_finite() || scaled <= 1e-9 {
                continue;
            }
            contributions[arrival.id as usize][source_index] = scaled;
            paths[source_index][arrival.id as usize] = Some(arrival.path);
        }
    }
    let mut out = Vec::new();
    for node in 0..count {
        let values = &contributions[node];
        if values.iter().all(|value| *value <= 1e-9) {
            continue;
        }
        let amplitude = combine_amplitudes(values);
        let mut primary = 0usize;
        for (index, value) in values.iter().enumerate() {
            if *value <= 1e-9 {
                continue;
            }
            if values[primary] <= 1e-9 || *value > values[primary] + 1e-12 {
                primary = index;
            }
        }
        let mut secondary: Vec<usize> = values
            .iter()
            .enumerate()
            .filter(|(index, value)| *index != primary && **value > 1e-9)
            .map(|(index, _)| index)
            .collect();
        secondary.sort_by(|a, b| {
            values[*b]
                .partial_cmp(&values[*a])
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.cmp(b))
        });
        let path = paths[primary][node].clone().unwrap_or_else(|| vec![node as u32]);
        out.push(MultiShockArrival {
            id: node as u32,
            year: node_years[node],
            amplitude,
            contributions: values.clone(),
            path,
            primary,
            secondary,
        });
    }
    out.sort_by(|a, b| {
        a.year
            .partial_cmp(&b.year)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.id.cmp(&b.id))
    });
    out
}

#[derive(Debug, Clone)]
struct ResidualEdge {
    to: usize,
    rev: usize,
    capacity: f64,
}

/// Max-flow / min-cut summary over a directed capacitated graph.
#[derive(Debug, Clone)]
pub struct FlowSummary {
    pub value: f64,
    /// Input edge indices crossing the recovered minimum cut.
    pub min_cut: Vec<usize>,
}

fn residual_reachable(residual: &[Vec<ResidualEdge>], source: usize) -> Vec<bool> {
    let mut seen = vec![false; residual.len()];
    seen[source] = true;
    let mut queue = std::collections::VecDeque::from([source]);
    while let Some(node) = queue.pop_front() {
        for edge in &residual[node] {
            if edge.capacity > 1e-12 && !seen[edge.to] {
                seen[edge.to] = true;
                queue.push_back(edge.to);
            }
        }
    }
    seen
}

fn dinic_dfs(
    residual: &mut [Vec<ResidualEdge>],
    level: &[i32],
    cursor: &mut [usize],
    node: usize,
    sink: usize,
    pushed: f64,
) -> f64 {
    if node == sink {
        return pushed;
    }
    while cursor[node] < residual[node].len() {
        let index = cursor[node];
        let (to, rev, capacity) = {
            let edge = &residual[node][index];
            (edge.to, edge.rev, edge.capacity)
        };
        if capacity > 1e-12 && level[to] == level[node] + 1 {
            let sent = dinic_dfs(residual, level, cursor, to, sink, pushed.min(capacity));
            if sent > 1e-12 {
                residual[node][index].capacity -= sent;
                residual[to][rev].capacity += sent;
                return sent;
            }
        }
        cursor[node] += 1;
    }
    0.0
}

/// Dinic's blocking-flow algorithm over `(from, to, capacity)` input edges.
pub fn max_flow(node_count: usize, edges: &[(u32, u32, f64)], source: u32, sink: u32) -> FlowSummary {
    let mut residual: Vec<Vec<ResidualEdge>> = vec![Vec::new(); node_count];
    for (from, to, capacity) in edges {
        if *from as usize >= node_count || *to as usize >= node_count {
            continue;
        }
        if !capacity.is_finite() || *capacity <= 0.0 {
            continue;
        }
        let (from, to) = (*from as usize, *to as usize);
        let forward = ResidualEdge { to, rev: residual[to].len(), capacity: *capacity };
        let backward = ResidualEdge { to: from, rev: residual[from].len(), capacity: 0.0 };
        residual[from].push(forward);
        residual[to].push(backward);
    }
    let source = source as usize;
    let sink = sink as usize;
    let mut value = 0.0;
    if source != sink && source < node_count && sink < node_count {
        loop {
            let mut level = vec![-1i32; node_count];
            level[source] = 0;
            let mut queue = std::collections::VecDeque::from([source]);
            while let Some(node) = queue.pop_front() {
                for edge in &residual[node] {
                    if edge.capacity > 1e-12 && level[edge.to] < 0 {
                        level[edge.to] = level[node] + 1;
                        queue.push_back(edge.to);
                    }
                }
            }
            if level[sink] < 0 {
                break;
            }
            let mut cursor = vec![0usize; node_count];
            loop {
                let sent = dinic_dfs(&mut residual, &level, &mut cursor, source, sink, f64::INFINITY);
                if sent <= 1e-12 {
                    break;
                }
                value += sent;
            }
        }
    }
    let reachable = residual_reachable(&residual, source);
    let min_cut = edges
        .iter()
        .enumerate()
        .filter(|(_, (from, to, capacity))| {
            reachable[*from as usize] && !reachable[*to as usize] && capacity.is_finite() && *capacity > 0.0
        })
        .map(|(index, _)| index)
        .collect();
    FlowSummary { value, min_cut }
}

/// Capacity of the widest (maximum-bottleneck) path between two nodes.
pub fn widest_path(node_count: usize, edges: &[(u32, u32, f64)], from: u32, to: u32) -> f64 {
    if from == to {
        return f64::INFINITY;
    }
    if from as usize >= node_count || to as usize >= node_count {
        return 0.0;
    }
    let mut adjacency: Vec<Vec<(usize, f64)>> = vec![Vec::new(); node_count];
    for (a, b, capacity) in edges {
        if *a as usize >= node_count || *b as usize >= node_count || !capacity.is_finite() || *capacity <= 0.0 {
            continue;
        }
        adjacency[*a as usize].push((*b as usize, *capacity));
        adjacency[*b as usize].push((*a as usize, *capacity));
    }
    let mut best = vec![0.0f64; node_count];
    let mut settled = vec![false; node_count];
    best[from as usize] = f64::INFINITY;
    for _ in 0..node_count {
        let mut current: Option<usize> = None;
        for node in 0..node_count {
            if settled[node] || best[node] <= 0.0 {
                continue;
            }
            if current.is_none() || best[node] > best[current.unwrap()] + 1e-12 {
                current = Some(node);
            }
        }
        let Some(node) = current else { break };
        if node == to as usize {
            break;
        }
        settled[node] = true;
        for (next, capacity) in &adjacency[node] {
            let candidate = best[node].min(*capacity);
            if candidate > best[*next] + 1e-12 {
                best[*next] = candidate;
            }
        }
    }
    best[to as usize]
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

// ---------------------------------------------------------------------------
// Zero-copy spatiotemporal index
// ---------------------------------------------------------------------------

const GRID_COLS: usize = 12;
const GRID_ROWS: usize = 6;
const GRID_CELLS: usize = GRID_COLS * GRID_ROWS;

fn grid_cell(lon: f64, lat: f64) -> usize {
    let col = (((lon + 180.0) / 360.0) * GRID_COLS as f64)
        .floor()
        .clamp(0.0, (GRID_COLS - 1) as f64) as usize;
    let row = (((lat + 90.0) / 180.0) * GRID_ROWS as f64)
        .floor()
        .clamp(0.0, (GRID_ROWS - 1) as f64) as usize;
    row * GRID_COLS + col
}

fn grid_cell_range(bbox: (f64, f64, f64, f64)) -> (usize, usize, usize, usize) {
    let (min_lon, min_lat, max_lon, max_lat) = if bbox.0 <= bbox.2 && bbox.1 <= bbox.3 {
        bbox
    } else {
        (bbox.2, bbox.3, bbox.0, bbox.1)
    };
    let lon = |value: f64| {
        (((value + 180.0) / 360.0) * GRID_COLS as f64)
            .floor()
            .clamp(0.0, (GRID_COLS - 1) as f64) as usize
    };
    let lat = |value: f64| {
        (((value + 90.0) / 180.0) * GRID_ROWS as f64)
            .floor()
            .clamp(0.0, (GRID_ROWS - 1) as f64) as usize
    };
    (lon(min_lon), lat(min_lat), lon(max_lon), lat(max_lat))
}

/// Normalise a bbox into (min_lon, min_lat, max_lon, max_lat), falling back to
/// the whole world for non-finite input.
fn normalised_bbox(bbox: (f64, f64, f64, f64)) -> (f64, f64, f64, f64) {
    let (min_lon, min_lat, max_lon, max_lat) = bbox;
    if [min_lon, min_lat, max_lon, max_lat].iter().all(|value| value.is_finite()) {
        (
            min_lon.min(max_lon),
            min_lat.min(max_lat),
            min_lon.max(max_lon),
            min_lat.max(max_lat),
        )
    } else {
        (-180.0, -90.0, 180.0, 90.0)
    }
}

/// Zoom-adaptive level of detail: the minimum importance rendered at a zoom.
/// Mirrored by `lodImportance` in TypeScript and by the Python/Go fixtures.
pub fn lod_importance(zoom: f64) -> u8 {
    if !zoom.is_finite() {
        return 0;
    }
    if zoom < 3.0 {
        3
    } else if zoom < 5.0 {
        2
    } else if zoom < 7.0 {
        1
    } else {
        0
    }
}

/// Shared LOD filter for the cross-language fixture: events at exactly `year`
/// inside the bbox whose importance passes the zoom threshold.
#[allow(clippy::too_many_arguments)]
pub fn lod_visible(
    years: &[f64],
    lons: &[f64],
    lats: &[f64],
    importance: &[u8],
    year: f64,
    bbox: (f64, f64, f64, f64),
    zoom: f64,
) -> Vec<u32> {
    let count = years.len().min(lons.len()).min(lats.len()).min(importance.len());
    let required = lod_importance(zoom);
    let (min_lon, min_lat, max_lon, max_lat) = normalised_bbox(bbox);
    (0..count)
        .filter(|index| {
            importance[*index] >= required
                && years[*index] == year
                && lons[*index] >= min_lon
                && lons[*index] <= max_lon
                && lats[*index] >= min_lat
                && lats[*index] <= max_lat
        })
        .map(|index| index as u32)
        .collect()
}

#[allow(clippy::too_many_arguments)]
fn collect_interval_node(
    tree: &[f64],
    order: &[u32],
    starts: &[f64],
    ends: &[f64],
    lons: &[f64],
    lats: &[f64],
    importance: &[u8],
    bitset: &[u64],
    required_importance: u8,
    cluster_counts: &mut [u32],
    node: usize,
    left: usize,
    right: usize,
    limit: usize,
    lo: f64,
    bbox: (f64, f64, f64, f64),
    out: &mut [u32],
    count: &mut usize,
) {
    if left >= limit || tree[node] < lo {
        return;
    }
    if right - left == 1 {
        let index = order[left] as usize;
        if ends[index].max(starts[index]) < lo {
            return;
        }
        if bitset[index / 64] & (1u64 << (index % 64)) == 0 {
            return;
        }
        // The grid is only a coarse prefilter; test the exact bbox.
        if lons[index] < bbox.0 || lons[index] > bbox.2 || lats[index] < bbox.1 || lats[index] > bbox.3 {
            return;
        }
        if importance[index] < required_importance {
            // Decluttered at this zoom: keep a per-cell count for the label
            // cluster instead of emitting an overlapping symbol.
            cluster_counts[grid_cell(lons[index], lats[index])] += 1;
            return;
        }
        if *count < out.len() {
            out[*count] = index as u32;
            *count += 1;
        }
        return;
    }
    let mid = (left + right) / 2;
    collect_interval_node(tree, order, starts, ends, lons, lats, importance, bitset, required_importance, cluster_counts, node * 2, left, mid, limit, lo, bbox, out, count);
    collect_interval_node(tree, order, starts, ends, lons, lats, importance, bitset, required_importance, cluster_counts, node * 2 + 1, mid, right, limit, lo, bbox, out, count);
}

/// Preallocated interval segment tree + packed spatial grid. `query` performs
/// no heap allocation: every output buffer is sized by `prepare`.
#[derive(Default)]
pub struct TimelineIndex {
    starts: Vec<f64>,
    ends: Vec<f64>,
    lons: Vec<f64>,
    lats: Vec<f64>,
    importance: Vec<u8>,
    order: Vec<u32>,
    tree: Vec<f64>,
    tree_size: usize,
    /// CSR spatial grid: cell c owns grid_items[grid_offsets[c]..grid_offsets[c + 1]].
    grid_offsets: Vec<u32>,
    grid_items: Vec<u32>,
    bitset: Vec<u64>,
    out_indices: Vec<u32>,
    out_lanes: Vec<u32>,
    cluster_counts: Vec<u32>,
    lane_ends: Vec<f64>,
    last_count: usize,
    last_clustered: usize,
}

impl TimelineIndex {
    pub fn prepare(&mut self, count: usize) {
        if self.starts.len() != count {
            self.starts.resize(count, 0.0);
            self.ends.resize(count, 0.0);
            self.lons.resize(count, 0.0);
            self.lats.resize(count, 0.0);
            self.importance.resize(count, 0);
            self.out_indices.resize(count, 0);
            self.out_lanes.resize(count, 0);
            self.bitset.resize(count.div_ceil(64).max(1), 0);
        }
        self.grid_offsets.resize(GRID_CELLS + 1, 0);
        self.cluster_counts.resize(GRID_CELLS, 0);
        if self.lane_ends.capacity() < 8 {
            self.lane_ends.reserve(8 - self.lane_ends.capacity());
        }
        self.last_count = 0;
        self.last_clustered = 0;
    }

    pub fn starts_mut(&mut self) -> &mut [f64] {
        &mut self.starts
    }
    pub fn ends_mut(&mut self) -> &mut [f64] {
        &mut self.ends
    }
    pub fn lons_mut(&mut self) -> &mut [f64] {
        &mut self.lons
    }
    pub fn lats_mut(&mut self) -> &mut [f64] {
        &mut self.lats
    }
    pub fn importance_mut(&mut self) -> &mut [u8] {
        &mut self.importance
    }
    pub fn out_indices(&self) -> &[u32] {
        &self.out_indices[..self.last_count]
    }
    pub fn out_lanes(&self) -> &[u32] {
        &self.out_lanes[..self.last_count]
    }
    pub fn cluster_counts(&self) -> &[u32] {
        &self.cluster_counts
    }
    pub fn last_count(&self) -> usize {
        self.last_count
    }
    pub fn last_clustered(&self) -> usize {
        self.last_clustered
    }

    pub fn build(&mut self) {
        let count = self
            .starts
            .len()
            .min(self.ends.len())
            .min(self.lons.len())
            .min(self.lats.len());
        self.order = (0..count as u32).collect();
        self.order.sort_unstable_by(|a, b| {
            self.starts[*a as usize]
                .partial_cmp(&self.starts[*b as usize])
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.cmp(b))
        });
        self.tree_size = count.next_power_of_two().max(1);
        self.tree = vec![f64::NEG_INFINITY; self.tree_size * 2];
        for (position, index) in self.order.iter().enumerate() {
            let i = *index as usize;
            self.tree[self.tree_size + position] = self.ends[i].max(self.starts[i]);
        }
        for node in (1..self.tree_size).rev() {
            self.tree[node] = self.tree[node * 2].max(self.tree[node * 2 + 1]);
        }
        self.grid_offsets.resize(GRID_CELLS + 1, 0);
        for offset in self.grid_offsets.iter_mut() {
            *offset = 0;
        }
        for index in 0..count {
            self.grid_offsets[grid_cell(self.lons[index], self.lats[index]) + 1] += 1;
        }
        for cell in 0..GRID_CELLS {
            self.grid_offsets[cell + 1] += self.grid_offsets[cell];
        }
        self.grid_items = vec![0u32; count];
        let mut cursor: Vec<u32> = self.grid_offsets[..GRID_CELLS].to_vec();
        for index in 0..count {
            let cell = grid_cell(self.lons[index], self.lats[index]);
            self.grid_items[cursor[cell] as usize] = index as u32;
            cursor[cell] += 1;
        }
        self.last_count = 0;
        self.last_clustered = 0;
    }

    #[allow(clippy::too_many_arguments)]
    pub fn query(
        &mut self,
        start: f64,
        end: f64,
        min_lon: f64,
        min_lat: f64,
        max_lon: f64,
        max_lat: f64,
        lane_count: usize,
    ) -> usize {
        self.query_lod(start, end, min_lon, min_lat, max_lon, max_lat, lane_count, f64::INFINITY)
    }

    #[allow(clippy::too_many_arguments)]
    fn query_lod(
        &mut self,
        start: f64,
        end: f64,
        min_lon: f64,
        min_lat: f64,
        max_lon: f64,
        max_lat: f64,
        lane_count: usize,
        zoom: f64,
    ) -> usize {
        self.last_count = 0;
        self.last_clustered = 0;
        self.cluster_counts.fill(0);
        if self.order.is_empty() {
            return 0;
        }
        let (lo, hi) = if start <= end { (start, end) } else { (end, start) };
        if !lo.is_finite() || !hi.is_finite() {
            return 0;
        }
        let bbox = normalised_bbox((min_lon, min_lat, max_lon, max_lat));
        if bbox.2 < -180.0 || bbox.0 > 180.0 || bbox.3 < -90.0 || bbox.1 > 90.0 {
            return 0;
        }
        self.bitset.fill(0);
        let (col0, row0, col1, row1) = grid_cell_range(bbox);
        let bitset = &mut self.bitset;
        let grid_offsets = &self.grid_offsets;
        let grid_items = &self.grid_items;
        for row in row0..=row1 {
            for col in col0..=col1 {
                let cell = row * GRID_COLS + col;
                let from = grid_offsets[cell] as usize;
                let to = grid_offsets[cell + 1] as usize;
                for index in &grid_items[from..to] {
                    bitset[*index as usize / 64] |= 1u64 << (*index as usize % 64);
                }
            }
        }
        let mut low = 0usize;
        let mut high = self.order.len();
        while low < high {
            let mid = (low + high) / 2;
            if self.starts[self.order[mid] as usize] <= hi {
                low = mid + 1;
            } else {
                high = mid;
            }
        }
        let limit = low;
        let mut count = 0usize;
        collect_interval_node(
            &self.tree,
            &self.order,
            &self.starts,
            &self.ends,
            &self.lons,
            &self.lats,
            &self.importance,
            &self.bitset,
            lod_importance(zoom),
            &mut self.cluster_counts,
            1,
            0,
            self.tree_size,
            limit,
            lo,
            bbox,
            &mut self.out_indices,
            &mut count,
        );
        let lanes = lane_count.max(1);
        self.lane_ends.clear();
        self.lane_ends.resize(lanes, f64::NEG_INFINITY);
        let starts = &self.starts;
        let indices = &self.out_indices[..count];
        let out_lanes = &mut self.out_lanes[..count];
        let lane_ends = &mut self.lane_ends;
        for (position, index) in indices.iter().enumerate() {
            let year = starts[*index as usize];
            let lane = lane_ends
                .iter()
                .position(|last| year - *last >= 1.0)
                .unwrap_or_else(|| {
                    lane_ends
                        .iter()
                        .enumerate()
                        .min_by(|a, b| a.1.partial_cmp(b.1).unwrap_or(std::cmp::Ordering::Equal))
                        .map(|(index, _)| index)
                        .unwrap_or(0)
                });
            lane_ends[lane] = year;
            out_lanes[position] = lane as u32;
        }
        self.last_count = count;
        self.last_clustered = self.cluster_counts.iter().map(|value| *value as usize).sum();
        count
    }

    /// Fused scrub pass: temporal segment-tree filter + packed spatial grid
    /// culling + zoom-adaptive LOD + lane packing in one allocation-free call.
    /// This is the single Wasm entry point used by the frame-pacing path.
    #[allow(clippy::too_many_arguments)]
    pub fn scrub_frame(
        &mut self,
        year: f64,
        min_lon: f64,
        min_lat: f64,
        max_lon: f64,
        max_lat: f64,
        zoom: f64,
    ) -> usize {
        self.query_lod(year, year, min_lon, min_lat, max_lon, max_lat, 3, zoom)
    }
}

#[cfg(feature = "wasm")]
mod wasm_api {
    use super::{TimelineIndex, GRID_COLS, GRID_ROWS};
    use js_sys::{Float64Array, Uint32Array, Uint8Array};
    use std::cell::RefCell;
    use wasm_bindgen::prelude::*;

    thread_local! {
        static INDEX: RefCell<TimelineIndex> = RefCell::new(TimelineIndex::default());
    }

    /// Resize the internal input/output buffers once, before handing out views.
    #[wasm_bindgen]
    pub fn prepare_events(count: usize) {
        INDEX.with(|cell| cell.borrow_mut().prepare(count));
    }

    /// Packed dataset handoff. Equivalent to `prepare_events`: the caller fills
    /// the zero-copy views over linear memory (the Wasm form of a ptr+len
    /// slice) and then calls `build_index`.
    #[wasm_bindgen]
    pub fn load_events_packed(count: usize) {
        INDEX.with(|cell| cell.borrow_mut().prepare(count));
    }

    /// Zero-copy view into WebAssembly linear memory. The caller must fill it
    /// before the next Wasm call that can reallocate the buffer.
    #[wasm_bindgen]
    pub fn starts_view() -> Float64Array {
        INDEX.with(|cell| {
            let mut index = cell.borrow_mut();
            unsafe { Float64Array::view(index.starts_mut()) }
        })
    }

    #[wasm_bindgen]
    pub fn ends_view() -> Float64Array {
        INDEX.with(|cell| {
            let mut index = cell.borrow_mut();
            unsafe { Float64Array::view(index.ends_mut()) }
        })
    }

    #[wasm_bindgen]
    pub fn lons_view() -> Float64Array {
        INDEX.with(|cell| {
            let mut index = cell.borrow_mut();
            unsafe { Float64Array::view(index.lons_mut()) }
        })
    }

    #[wasm_bindgen]
    pub fn lats_view() -> Float64Array {
        INDEX.with(|cell| {
            let mut index = cell.borrow_mut();
            unsafe { Float64Array::view(index.lats_mut()) }
        })
    }

    /// Importance level (0-3) per event, used by the zoom-adaptive LOD.
    #[wasm_bindgen]
    pub fn importance_view() -> Uint8Array {
        INDEX.with(|cell| {
            let mut index = cell.borrow_mut();
            unsafe { Uint8Array::view(index.importance_mut()) }
        })
    }

    /// Build the interval segment tree and spatial grid after the views are filled.
    #[wasm_bindgen]
    pub fn build_index() {
        INDEX.with(|cell| cell.borrow_mut().build());
    }

    #[wasm_bindgen]
    pub fn query_index(
        start: f64,
        end: f64,
        min_lon: f64,
        min_lat: f64,
        max_lon: f64,
        max_lat: f64,
        lane_count: usize,
    ) -> u32 {
        INDEX.with(|cell| {
            cell.borrow_mut()
                .query(start, end, min_lon, min_lat, max_lon, max_lat, lane_count) as u32
        })
    }

    /// Single fused pass for frame-pacing stress: filter by year, cull by
    /// viewport, declutter by zoom, pack lanes.
    #[wasm_bindgen]
    pub fn scrub_frame(
        year: f64,
        min_lon: f64,
        min_lat: f64,
        max_lon: f64,
        max_lat: f64,
        zoom: f64,
    ) -> u32 {
        INDEX.with(|cell| {
            cell.borrow_mut()
                .scrub_frame(year, min_lon, min_lat, max_lon, max_lat, zoom) as u32
        })
    }

    #[wasm_bindgen]
    pub fn indices_view() -> Uint32Array {
        INDEX.with(|cell| {
            let index = cell.borrow();
            unsafe { Uint32Array::view(index.out_indices()) }
        })
    }

    #[wasm_bindgen]
    pub fn lanes_view() -> Uint32Array {
        INDEX.with(|cell| {
            let index = cell.borrow();
            unsafe { Uint32Array::view(index.out_lanes()) }
        })
    }

    /// Pointer + length of the visible index slice in linear memory. A caller
    /// that only needs to read results can avoid constructing a typed array.
    #[wasm_bindgen]
    pub fn indices_ptr() -> u32 {
        INDEX.with(|cell| cell.borrow().out_indices().as_ptr() as u32)
    }

    #[wasm_bindgen]
    pub fn indices_len() -> u32 {
        INDEX.with(|cell| cell.borrow().last_count() as u32)
    }

    #[wasm_bindgen]
    pub fn lanes_ptr() -> u32 {
        INDEX.with(|cell| cell.borrow().out_lanes().as_ptr() as u32)
    }

    #[wasm_bindgen]
    pub fn lanes_len() -> u32 {
        INDEX.with(|cell| cell.borrow().last_count() as u32)
    }

    /// Per-grid-cell count of events decluttered by the current LOD pass.
    #[wasm_bindgen]
    pub fn cluster_counts_view() -> Uint32Array {
        INDEX.with(|cell| {
            let index = cell.borrow();
            unsafe { Uint32Array::view(index.cluster_counts()) }
        })
    }

    #[wasm_bindgen]
    pub fn clustered_count() -> u32 {
        INDEX.with(|cell| cell.borrow().last_clustered() as u32)
    }

    #[wasm_bindgen]
    pub fn grid_shape() -> Vec<u32> {
        vec![GRID_COLS as u32, GRID_ROWS as u32]
    }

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
    fn shared_cross_language_fixture() {
        fn in_ring(point: (f64, f64), ring: &[(f64, f64)]) -> bool {
            let mut inside = false;
            let mut j = ring.len() - 1;
            for i in 0..ring.len() {
                let (xi, yi) = ring[i];
                let (xj, yj) = ring[j];
                if (yi > point.1) != (yj > point.1)
                    && point.0 < (xj - xi) * (point.1 - yi) / (yj - yi) + xi
                {
                    inside = !inside;
                }
                j = i;
            }
            inside
        }
        let raw = include_str!("../../tests/fixtures/timeline_kernel.json");
        let value: serde_json::Value = serde_json::from_str(raw).expect("valid fixture json");
        let numbers = |key: &str| -> Vec<f64> {
            value[key].as_array().expect(key).iter().map(|v| v.as_f64().expect(key)).collect()
        };
        let expected = |key: &str| -> Vec<u32> {
            value[key].as_array().expect(key).iter().map(|v| v.as_u64().expect(key) as u32).collect()
        };
        let range = numbers("range");
        assert_eq!(events_in_range(&numbers("events"), range[0], range[1]), expected("expected_event_indices"));
        let intervals = &value["intervals"];
        let starts: Vec<f64> = intervals["starts"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
        let ends: Vec<f64> = intervals["ends"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
        let year = intervals["year"].as_f64().unwrap();
        let expected_intervals: Vec<u32> = intervals["expected"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap() as u32).collect();
        assert_eq!(intervals_in_range(&starts, &ends, year), expected_intervals);
        let lanes = &value["lanes"];
        let positions: Vec<f64> = lanes["positions"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
        let lane_expected: Vec<u32> = lanes["expected"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap() as u32).collect();
        assert_eq!(
            cluster_lanes(&positions, lanes["min_gap"].as_f64().unwrap(), lanes["lane_count"].as_u64().unwrap() as usize),
            lane_expected
        );
        let pi = &value["pi"];
        let ratio = pi["circumference"].as_f64().unwrap() / pi["diameter"].as_f64().unwrap();
        assert!((ratio - pi["expected_ratio"].as_f64().unwrap()).abs() < 1e-12);
        let polygon = &value["point_in_polygon"];
        let ring: Vec<(f64, f64)> = polygon["ring"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| (p[0].as_f64().unwrap(), p[1].as_f64().unwrap()))
            .collect();
        let point = (polygon["point"][0].as_f64().unwrap(), polygon["point"][1].as_f64().unwrap());
        let outside = (polygon["outside"][0].as_f64().unwrap(), polygon["outside"][1].as_f64().unwrap());
        assert_eq!(in_ring(point, &ring), polygon["expected_inside"].as_bool().unwrap());
        assert_eq!(in_ring(outside, &ring), polygon["expected_outside"].as_bool().unwrap());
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

    fn lcg(seed: &mut u64) -> f64 {
        *seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        ((*seed >> 11) as f64) / ((1u64 << 53) as f64)
    }

    fn naive_query(
        starts: &[f64],
        ends: &[f64],
        lons: &[f64],
        lats: &[f64],
        lo: f64,
        hi: f64,
        bbox: (f64, f64, f64, f64),
    ) -> Vec<u32> {
        let mut out = Vec::new();
        for index in 0..starts.len() {
            let (a, b) = if starts[index] <= ends[index] {
                (starts[index], ends[index])
            } else {
                (ends[index], starts[index])
            };
            if b < lo || a > hi {
                continue;
            }
            if lons[index] < bbox.0 || lons[index] > bbox.2 || lats[index] < bbox.1 || lats[index] > bbox.3 {
                continue;
            }
            out.push(index as u32);
        }
        out
    }

    #[test]
    fn timeline_index_matches_naive_queries() {
        let mut seed = 7u64;
        let count = 500usize;
        let mut index = TimelineIndex::default();
        index.prepare(count);
        for i in 0..count {
            let anchor = lcg(&mut seed) * 5000.0 - 2800.0;
            index.starts[i] = anchor;
            index.ends[i] = anchor + lcg(&mut seed) * 300.0;
            index.lons[i] = lcg(&mut seed) * 340.0 - 170.0;
            index.lats[i] = lcg(&mut seed) * 160.0 - 80.0;
        }
        index.build();
        for _ in 0..100 {
            let lo = lcg(&mut seed) * 5000.0 - 2800.0;
            let hi = lo + lcg(&mut seed) * 500.0;
            let min_lon = lcg(&mut seed) * 340.0 - 170.0;
            let min_lat = lcg(&mut seed) * 160.0 - 80.0;
            let bbox = (min_lon, min_lat, min_lon + lcg(&mut seed) * 120.0 + 1.0, min_lat + lcg(&mut seed) * 80.0 + 1.0);
            let count = index.query(lo, hi, bbox.0, bbox.1, bbox.2, bbox.3, 3);
            let mut expected = naive_query(&index.starts, &index.ends, &index.lons, &index.lats, lo, hi, bbox);
            let mut actual = index.out_indices().to_vec();
            expected.sort_unstable();
            actual.sort_unstable();
            assert_eq!(actual, expected);
            assert_eq!(count, actual.len());
            assert!(index.out_lanes().iter().all(|lane| *lane < 3));
        }
    }

    #[test]
    fn timeline_index_query_does_not_reallocate() {
        let mut index = TimelineIndex::default();
        index.prepare(2000);
        for i in 0..2000 {
            index.starts[i] = i as f64 - 1000.0;
            index.ends[i] = i as f64 - 900.0;
            index.lons[i] = (i as f64 % 360.0) - 180.0;
            index.lats[i] = (i as f64 % 180.0) - 90.0;
        }
        index.build();
        let capacities = (
            index.out_indices.capacity(),
            index.out_lanes.capacity(),
            index.bitset.capacity(),
            index.lane_ends.capacity(),
            index.grid_offsets.capacity(),
            index.grid_items.capacity(),
            index.cluster_counts.capacity(),
            index.tree.capacity(),
        );
        for step in 0..200 {
            index.query(
                step as f64 * 10.0 - 1000.0,
                step as f64 * 10.0 - 700.0,
                -120.0,
                -60.0,
                120.0,
                60.0,
                4,
            );
        }
        let after = (
            index.out_indices.capacity(),
            index.out_lanes.capacity(),
            index.bitset.capacity(),
            index.lane_ends.capacity(),
            index.grid_offsets.capacity(),
            index.grid_items.capacity(),
            index.cluster_counts.capacity(),
            index.tree.capacity(),
        );
        assert_eq!(capacities, after, "query must not grow any internal buffer");
    }

    #[test]
    fn timeline_index_2000_event_query_budget() {
        use std::time::Instant;
        let mut seed = 99u64;
        let mut index = TimelineIndex::default();
        index.prepare(2000);
        for i in 0..2000 {
            let anchor = lcg(&mut seed) * 4500.0 - 2500.0;
            index.starts[i] = anchor;
            index.ends[i] = anchor + lcg(&mut seed) * 500.0;
            index.lons[i] = lcg(&mut seed) * 340.0 - 170.0;
            index.lats[i] = lcg(&mut seed) * 160.0 - 80.0;
        }
        index.build();
        let queries = 1000;
        let clock = Instant::now();
        let mut total = 0usize;
        for step in 0..queries {
            let year = -2600.0 + (step as f64 / queries as f64) * 4591.0;
            total += index.query(year - 100.0, year + 100.0, 60.0, 5.0, 100.0, 35.0, 3);
        }
        let per_query_ms = clock.elapsed().as_secs_f64() * 1000.0 / queries as f64;
        println!("2000-event query: {per_query_ms:.4} ms/query, {total} total hits");
        let budget = if cfg!(debug_assertions) { 5.0 } else { 0.4 };
        assert!(per_query_ms < budget, "{per_query_ms:.4} ms exceeds {budget} ms");
    }

    #[test]
    fn ess_matches_the_shared_fixtures() {
        assert!((effective_sample_size(&[1.0, 1.0, 1.0, 1.0]) - 4.0).abs() < 1e-12);
        assert!((effective_sample_size(&[2.0, 2.0]) - 2.0).abs() < 1e-12);
        assert!((effective_sample_size(&[1.0, 0.0, 0.0, 0.0]) - 1.0).abs() < 1e-12);
        assert_eq!(effective_sample_size(&[0.0, 0.0]), 0.0);
        assert!(effective_sample_size(&[f64::NAN]).is_nan());
    }

    #[test]
    fn shared_kernel_extensions_match() {
        let raw = include_str!("../../tests/fixtures/timeline_kernel.json");
        let value: serde_json::Value = serde_json::from_str(raw).expect("valid fixture json");

        let elapsed = &value["elapsed_years"];
        for (pair, want) in elapsed["pairs"]
            .as_array()
            .unwrap()
            .iter()
            .zip(elapsed["expected"].as_array().unwrap())
        {
            let a = pair[0].as_f64().unwrap();
            let b = pair[1].as_f64().unwrap();
            assert_eq!(elapsed_years(a, b), Some(want.as_f64().unwrap()), "{a}..{b}");
        }
        for invalid in elapsed["invalid"].as_array().unwrap() {
            let year = invalid.as_f64().unwrap();
            assert_eq!(elapsed_years(year, 100.0), None);
            assert_eq!(elapsed_years(-100.0, year), None);
        }

        let haversine = &value["haversine"];
        let tolerance = haversine["tolerance_km"].as_f64().unwrap();
        for (pair, want) in haversine["pairs"]
            .as_array()
            .unwrap()
            .iter()
            .zip(haversine["expected_km"].as_array().unwrap())
        {
            let from = (pair["from"][0].as_f64().unwrap(), pair["from"][1].as_f64().unwrap());
            let to = (pair["to"][0].as_f64().unwrap(), pair["to"][1].as_f64().unwrap());
            let want = want.as_f64().unwrap();
            assert!((haversine_km(from, to) - want).abs() < tolerance, "{from:?} -> {to:?}");
            assert!((haversine_km(to, from) - want).abs() < tolerance);
        }

        let causal = &value["causal_path"];
        let nodes: Vec<&str> = causal["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|node| node.as_str().unwrap())
            .collect();
        let index = |name: &str| nodes.iter().position(|node| *node == name).expect(name) as u32;
        let edges: Vec<KernelEdge> = causal["edges"]
            .as_array()
            .unwrap()
            .iter()
            .map(|edge| KernelEdge {
                from: index(edge["from"].as_str().unwrap()),
                to: index(edge["to"].as_str().unwrap()),
                weight: edge["weight"].as_f64().unwrap(),
            })
            .collect();
        let (distance, path) =
            weighted_shortest_path(nodes.len(), &edges, index(causal["from"].as_str().unwrap()), index(causal["to"].as_str().unwrap()))
                .expect("path");
        assert!((distance - causal["expected_distance"].as_f64().unwrap()).abs() < 1e-12);
        let path_names: Vec<&str> = path.iter().map(|node| nodes[*node as usize]).collect();
        let expected_path: Vec<&str> = causal["expected_path"]
            .as_array()
            .unwrap()
            .iter()
            .map(|node| node.as_str().unwrap())
            .collect();
        assert_eq!(path_names, expected_path);
        let unreachable = &causal["unreachable"];
        assert!(weighted_shortest_path(
            nodes.len(),
            &edges,
            index(unreachable["from"].as_str().unwrap()),
            index(unreachable["to"].as_str().unwrap()),
        )
        .is_none());
        let cycle: Vec<&str> = causal_cycle(nodes.len(), &edges, index(causal["cycle_start"].as_str().unwrap()))
            .expect("cycle")
            .iter()
            .map(|node| nodes[*node as usize])
            .collect();
        let expected_cycle: Vec<&str> = causal["expected_cycle"]
            .as_array()
            .unwrap()
            .iter()
            .map(|node| node.as_str().unwrap())
            .collect();
        assert_eq!(cycle, expected_cycle);
        assert!(causal_cycle(nodes.len(), &edges, index(causal["acyclic_start"].as_str().unwrap())).is_none());

        let lod = &value["lod"];
        let numbers = |key: &str| -> Vec<f64> { lod[key].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect() };
        let years = numbers("years");
        let lons = numbers("lons");
        let lats = numbers("lats");
        let importance: Vec<u8> = lod["importance"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap() as u8).collect();
        let bbox_values = numbers("bbox");
        let bbox = (bbox_values[0], bbox_values[1], bbox_values[2], bbox_values[3]);
        let year = lod["year"].as_f64().unwrap();
        for query in lod["queries"].as_array().unwrap() {
            let zoom = query["zoom"].as_f64().unwrap();
            let expected: Vec<u32> = query["expected"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap() as u32).collect();
            assert_eq!(lod_visible(&years, &lons, &lats, &importance, year, bbox, zoom), expected, "zoom {zoom}");
        }

        let cf = &value["counterfactual"];
        let cf_nodes: Vec<&str> = cf["nodes"].as_array().unwrap().iter().map(|n| n.as_str().unwrap()).collect();
        let cf_index = |name: &str| cf_nodes.iter().position(|node| *node == name).expect(name) as u32;
        let cf_edges: Vec<KernelEdge> = cf["edges"]
            .as_array()
            .unwrap()
            .iter()
            .map(|edge| KernelEdge {
                from: cf_index(edge["from"].as_str().unwrap()),
                to: cf_index(edge["to"].as_str().unwrap()),
                weight: edge["weight"].as_f64().unwrap(),
            })
            .collect();
        let expected_nodes = |key: &str| -> Vec<u32> {
            cf[key].as_array().unwrap().iter().map(|node| cf_index(node.as_str().unwrap())).collect()
        };
        assert_eq!(
            reachable_ids(cf_nodes.len(), &cf_edges, cf_index(cf["origin"].as_str().unwrap())),
            expected_nodes("expected_reachable_before")
        );
        let severed = &cf["severed"];
        let (severed_from, severed_to) = (
            cf_index(severed["from"].as_str().unwrap()),
            cf_index(severed["to"].as_str().unwrap()),
        );
        let kept: Vec<KernelEdge> = cf_edges
            .iter()
            .copied()
            .filter(|edge| !((edge.from == severed_from && edge.to == severed_to) || (edge.from == severed_to && edge.to == severed_from)))
            .collect();
        assert_eq!(
            reachable_ids(cf_nodes.len(), &kept, cf_index(cf["origin"].as_str().unwrap())),
            expected_nodes("expected_reachable_after")
        );
        assert_eq!(
            edge_criticality(cf_nodes.len(), &cf_edges, severed_from, severed_to),
            cf["expected_criticality"].as_u64().unwrap() as u32
        );
        let non = &cf["non_critical"];
        assert_eq!(
            edge_criticality(cf_nodes.len(), &cf_edges, cf_index(non["from"].as_str().unwrap()), cf_index(non["to"].as_str().unwrap())),
            0
        );

        let shock = &value["shockwave"];
        let shock_nodes = shock["nodes"].as_array().unwrap();
        let shock_years: Vec<f64> = shock_nodes.iter().map(|node| node["year"].as_f64().unwrap()).collect();
        let shock_index = |name: &str| {
            shock_nodes.iter().position(|node| node["id"].as_str() == Some(name)).expect(name) as u32
        };
        let transmission = &shock["transmission"];
        let shock_edges: Vec<ShockEdge> = shock["edges"]
            .as_array()
            .unwrap()
            .iter()
            .map(|edge| ShockEdge {
                from: shock_index(edge["from"].as_str().unwrap()),
                to: shock_index(edge["to"].as_str().unwrap()),
                weight: transmission[edge["type"].as_str().unwrap()].as_f64().unwrap(),
            })
            .collect();
        let shock_seeds: Vec<u32> = shock["seeds"]
            .as_array()
            .unwrap()
            .iter()
            .map(|seed| shock_index(seed.as_str().unwrap()))
            .collect();
        let arrivals = propagate_shockwave(
            &shock_years,
            &shock_edges,
            &shock_seeds,
            shock["impulse"].as_f64().unwrap(),
            shock["attenuation"].as_f64().unwrap(),
        );
        let tolerance = shock["tolerance"].as_f64().unwrap();
        for expected in shock["expected"].as_array().unwrap() {
            let id = shock_index(expected["id"].as_str().unwrap());
            let actual = arrivals.iter().find(|arrival| arrival.id == id).expect("shock arrival");
            assert!(
                (actual.amplitude - expected["amplitude"].as_f64().unwrap()).abs() <= tolerance,
                "shock amplitude for {}",
                expected["id"]
            );
            assert_eq!(actual.year, expected["year"].as_f64().unwrap());
            let expected_path: Vec<u32> = expected["path"]
                .as_array()
                .unwrap()
                .iter()
                .map(|node| shock_index(node.as_str().unwrap()))
                .collect();
            assert_eq!(actual.path, expected_path, "dominant path for {}", expected["id"]);
        }

        let multi = &value["multi_shockwave"];
        let multi_seed_lists: Vec<Vec<u32>> = multi["sources"]
            .as_array()
            .unwrap()
            .iter()
            .map(|source| {
                source["seeds"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|seed| shock_index(seed.as_str().unwrap()))
                    .collect()
            })
            .collect();
        let multi_sources: Vec<ShockSource> = multi_seed_lists
            .iter()
            .enumerate()
            .map(|(index, seeds)| {
                let source = &multi["sources"][index];
                ShockSource {
                    seeds,
                    impulse: source["impulse"].as_f64().unwrap(),
                    attenuation: source["attenuation"].as_f64(),
                    delay_years: source["delayYears"].as_f64().unwrap_or(0.0),
                }
            })
            .collect();
        let multi_arrivals = propagate_multi_shockwave(
            &shock_years,
            &shock_edges,
            &multi_sources,
            multi["attenuation"].as_f64().unwrap(),
        );
        let multi_tolerance = multi["tolerance"].as_f64().unwrap();
        for expected in multi["expected"].as_array().unwrap() {
            let id = shock_index(expected["id"].as_str().unwrap());
            let actual = multi_arrivals.iter().find(|arrival| arrival.id == id).expect("multi arrival");
            assert!(
                (actual.amplitude - expected["amplitude"].as_f64().unwrap()).abs() <= multi_tolerance,
                "multi amplitude for {}",
                expected["id"]
            );
            for (index, want) in expected["contributions"].as_array().unwrap().iter().enumerate() {
                assert!(
                    (actual.contributions[index] - want.as_f64().unwrap()).abs() <= multi_tolerance,
                    "contribution {index} for {}",
                    expected["id"]
                );
            }
            assert_eq!(actual.primary, expected["primary"].as_u64().unwrap() as usize);
            let secondary: Vec<usize> = expected["secondary"]
                .as_array()
                .unwrap()
                .iter()
                .map(|value| value.as_u64().unwrap() as usize)
                .collect();
            assert_eq!(actual.secondary, secondary);
            let expected_path: Vec<u32> = expected["path"]
                .as_array()
                .unwrap()
                .iter()
                .map(|node| shock_index(node.as_str().unwrap()))
                .collect();
            assert_eq!(actual.path, expected_path, "multi path for {}", expected["id"]);
        }
        assert!((combine_amplitudes(&[0.5, 0.5]) - 0.75).abs() <= 1e-12);
        assert_eq!(combine_amplitudes(&[1.0, 0.5]), 1.0);

        let trade = &value["trade_flow"];
        let trade_nodes: Vec<&str> = trade["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|node| node.as_str().unwrap())
            .collect();
        let trade_index = |name: &str| trade_nodes.iter().position(|node| *node == name).expect(name) as u32;
        let trade_edges: Vec<(u32, u32, f64)> = trade["edges"]
            .as_array()
            .unwrap()
            .iter()
            .map(|edge| {
                (
                    trade_index(edge["from"].as_str().unwrap()),
                    trade_index(edge["to"].as_str().unwrap()),
                    trade["capacity"][edge["type"].as_str().unwrap()].as_f64().unwrap(),
                )
            })
            .collect();
        let trade_from = trade_index(trade["from"].as_str().unwrap());
        let trade_to = trade_index(trade["to"].as_str().unwrap());
        let trade_tolerance = trade["tolerance"].as_f64().unwrap();
        let baseline = max_flow(trade_nodes.len(), &trade_edges, trade_from, trade_to);
        assert!((baseline.value - trade["expected_max_flow"].as_f64().unwrap()).abs() <= trade_tolerance);
        let cut_capacity: f64 = baseline.min_cut.iter().map(|index| trade_edges[*index].2).sum();
        assert!(
            (cut_capacity - trade["expected_min_cut_capacity"].as_f64().unwrap()).abs() <= trade_tolerance
        );
        let key_for = |index: usize| {
            format!(
                "{}:{}->{}",
                trade["edges"][index]["type"].as_str().unwrap(),
                trade_nodes[trade_edges[index].0 as usize],
                trade_nodes[trade_edges[index].1 as usize]
            )
        };
        let mut cut_keys: Vec<String> = baseline.min_cut.iter().map(|index| key_for(*index)).collect();
        cut_keys.sort();
        let mut expected_keys: Vec<String> = trade["expected_min_cut_keys"]
            .as_array()
            .unwrap()
            .iter()
            .map(|key| key.as_str().unwrap().to_string())
            .collect();
        expected_keys.sort();
        assert_eq!(cut_keys, expected_keys);
        assert!(
            (widest_path(trade_nodes.len(), &trade_edges, trade_from, trade_to)
                - trade["expected_bottleneck_capacity"].as_f64().unwrap())
            .abs()
                <= trade_tolerance
        );
        for (key, impact) in trade["expected_impacts"].as_object().unwrap() {
            let position = (0..trade_edges.len()).find(|index| key_for(*index) == *key).expect(key);
            let mut without = trade_edges.clone();
            without.remove(position);
            let reduced = max_flow(trade_nodes.len(), &without, trade_from, trade_to).value;
            assert!(
                ((baseline.value - reduced) - impact.as_f64().unwrap()).abs() <= trade_tolerance,
                "impact for {key}"
            );
        }
    }

    #[test]
    fn scrub_frame_10000_event_budget() {
        use std::time::Instant;
        let mut seed = 1234u64;
        let mut index = TimelineIndex::default();
        index.prepare(10_000);
        for i in 0..10_000 {
            let anchor = lcg(&mut seed) * 4500.0 - 2500.0;
            index.starts[i] = anchor;
            index.ends[i] = anchor + lcg(&mut seed) * 500.0;
            index.lons[i] = lcg(&mut seed) * 340.0 - 170.0;
            index.lats[i] = lcg(&mut seed) * 160.0 - 80.0;
            index.importance[i] = (i % 4) as u8;
        }
        index.build();
        let queries = 2000;
        let clock = Instant::now();
        let mut total = 0usize;
        for step in 0..queries {
            let year = -2600.0 + (step as f64 / queries as f64) * 4591.0;
            total += index.scrub_frame(year, 60.0, 5.0, 100.0, 35.0, 2.5);
        }
        let per_query_ms = clock.elapsed().as_secs_f64() * 1000.0 / queries as f64;
        println!("10000-event scrub_frame: {per_query_ms:.4} ms/query, {total} total hits");
        let budget = if cfg!(debug_assertions) { 5.0 } else { 0.025 };
        assert!(per_query_ms < budget, "{per_query_ms:.4} ms exceeds {budget} ms");
    }

    #[test]
    fn scrub_frame_lod_declutters_by_zoom() {
        let mut index = TimelineIndex::default();
        index.prepare(100);
        for i in 0..100 {
            index.starts[i] = 1000.0;
            index.ends[i] = 1000.0;
            index.lons[i] = -10.0 + (i as f64 % 10.0);
            index.lats[i] = -5.0 + (i as f64 / 10.0);
            index.importance[i] = (i % 4) as u8;
        }
        index.build();
        let low = index.scrub_frame(1000.0, -20.0, -20.0, 20.0, 20.0, 2.0);
        assert_eq!(low, 25, "only importance-3 events survive at zoom 2");
        assert!(index.out_indices().iter().all(|i| index.importance[*i as usize] == 3));
        assert_eq!(index.last_clustered(), 75);
        let high = index.scrub_frame(1000.0, -20.0, -20.0, 20.0, 20.0, 8.0);
        assert_eq!(high, 100, "every event survives at zoom 8");
        assert_eq!(index.last_clustered(), 0);
        assert_eq!(lod_importance(2.0), 3);
        assert_eq!(lod_importance(4.0), 2);
        assert_eq!(lod_importance(6.0), 1);
        assert_eq!(lod_importance(8.0), 0);
        assert_eq!(lod_importance(f64::NAN), 0);
    }
}
