// Level 4 spatial-network models, mirrored from src/sim/modelsSpatial.ts.
// This file is a Vercel Function via Level4Engine and also exports pure
// functions used by go-tests/spatial_models_test.go.
package engine

import (
	"encoding/json"
	"math"
	"net/http"
	"sort"
)

// ---------- shared types ----------

type Point struct {
	Lon float64 `json:"lon"`
	Lat float64 `json:"lat"`
}

type WeightedLink struct {
	From     string  `json:"from"`
	To       string  `json:"to"`
	Capacity float64 `json:"capacity"`
}

type CutTreeEdge struct {
	From string  `json:"from"`
	To   string  `json:"to"`
	Cut  float64 `json:"cut"`
}

type SimpleEdge struct {
	A int `json:"a"`
	B int `json:"b"`
}

// ---------- 15 · Sinkhorn-Knopp ----------

type SinkhornResult struct {
	Transport  [][]float64 `json:"transport"`
	Cost       float64     `json:"cost"`
	Imbalance  float64     `json:"imbalance"`
	Iterations int         `json:"iterations"`
	U          []float64   `json:"u"`
	V          []float64   `json:"v"`
}

func SinkhornKnopp(supply, demand []float64, cost [][]float64, epsilon float64, iterations int) SinkhornResult {
	n, m := len(supply), len(demand)
	if n == 0 || m == 0 {
		return SinkhornResult{}
	}
	if epsilon <= 0 {
		epsilon = 0.5
	}
	if iterations <= 0 {
		iterations = 200
	}
	totalSupply, totalDemand := 0.0, 0.0
	for _, x := range supply {
		totalSupply += math.Max(0, x)
	}
	for _, x := range demand {
		totalDemand += math.Max(0, x)
	}
	if totalSupply <= 0 {
		totalSupply = 1
	}
	if totalDemand <= 0 {
		totalDemand = 1
	}
	a := make([]float64, n)
	b := make([]float64, m)
	for i := range supply {
		a[i] = math.Max(0, supply[i]) / totalSupply
	}
	for j := range demand {
		b[j] = math.Max(0, demand[j]) / totalDemand
	}
	kernel := make([][]float64, n)
	for i := 0; i < n; i++ {
		kernel[i] = make([]float64, m)
		for j := 0; j < m; j++ {
			c := 0.0
			if i < len(cost) && j < len(cost[i]) {
				c = math.Max(0, cost[i][j])
			}
			kernel[i][j] = math.Exp(-c / epsilon)
		}
	}
	u := make([]float64, n)
	v := make([]float64, m)
	for i := range u {
		u[i] = 1
	}
	for j := range v {
		v[j] = 1
	}
	imbalance := math.Inf(1)
	used := 0
	for iteration := 0; iteration < iterations; iteration++ {
		used = iteration + 1
		for i := 0; i < n; i++ {
			sum := 0.0
			for j := 0; j < m; j++ {
				sum += kernel[i][j] * v[j]
			}
			u[i] = a[i] / math.Max(1e-300, sum)
		}
		for j := 0; j < m; j++ {
			sum := 0.0
			for i := 0; i < n; i++ {
				sum += kernel[i][j] * u[i]
			}
			v[j] = b[j] / math.Max(1e-300, sum)
		}
		imbalance = 0
		for i := 0; i < n; i++ {
			row := 0.0
			for j := 0; j < m; j++ {
				row += kernel[i][j] * u[i] * v[j]
			}
			imbalance = math.Max(imbalance, math.Abs(row-a[i]))
		}
		for j := 0; j < m; j++ {
			col := 0.0
			for i := 0; i < n; i++ {
				col += kernel[i][j] * u[i] * v[j]
			}
			imbalance = math.Max(imbalance, math.Abs(col-b[j]))
		}
		if imbalance < 1e-12 {
			break
		}
	}
	transport := make([][]float64, n)
	totalCost := 0.0
	for i := 0; i < n; i++ {
		transport[i] = make([]float64, m)
		for j := 0; j < m; j++ {
			transport[i][j] = kernel[i][j] * u[i] * v[j]
			c := 0.0
			if i < len(cost) && j < len(cost[i]) {
				c = math.Max(0, cost[i][j])
			}
			totalCost += transport[i][j] * c
		}
	}
	return SinkhornResult{Transport: transport, Cost: totalCost, Imbalance: imbalance, Iterations: used, U: u, V: v}
}

// ---------- 16 · Gomory-Hu ----------

func EdmondsKarpGo(nodes []string, links []WeightedLink, source, sink string) (float64, []string) {
	n := len(nodes)
	index := map[string]int{}
	for i, id := range nodes {
		index[id] = i
	}
	s, okS := index[source]
	t, okT := index[sink]
	if !okS || !okT || s == t {
		return 0, nil
	}
	cap := make([][]float64, n)
	for i := range cap {
		cap[i] = make([]float64, n)
	}
	for _, link := range links {
		i, okI := index[link.From]
		j, okJ := index[link.To]
		if !okI || !okJ || i == j {
			continue
		}
		c := math.Max(0, link.Capacity)
		cap[i][j] += c
		cap[j][i] += c
	}
	value := 0.0
	for {
		parent := make([]int, n)
		for i := range parent {
			parent[i] = -1
		}
		parent[s] = s
		queue := []int{s}
		for qi := 0; qi < len(queue) && parent[t] == -1; qi++ {
			u := queue[qi]
			for v := 0; v < n; v++ {
				if parent[v] == -1 && cap[u][v] > 1e-12 {
					parent[v] = u
					queue = append(queue, v)
				}
			}
		}
		if parent[t] == -1 {
			break
		}
		bottleneck := math.Inf(1)
		for v := t; v != s; v = parent[v] {
			bottleneck = math.Min(bottleneck, cap[parent[v]][v])
		}
		for v := t; v != s; v = parent[v] {
			cap[parent[v]][v] -= bottleneck
			cap[v][parent[v]] += bottleneck
		}
		value += bottleneck
	}
	seen := make([]bool, n)
	seen[s] = true
	queue := []int{s}
	for qi := 0; qi < len(queue); qi++ {
		u := queue[qi]
		for v := 0; v < n; v++ {
			if !seen[v] && cap[u][v] > 1e-12 {
				seen[v] = true
				queue = append(queue, v)
			}
		}
	}
	reachable := []string{}
	for i, id := range nodes {
		if seen[i] {
			reachable = append(reachable, id)
		}
	}
	return value, reachable
}

func GomoryHu(nodes []string, links []WeightedLink) ([]CutTreeEdge, map[string]map[string]float64) {
	n := len(nodes)
	parent := make([]int, n)
	cut := make([]float64, n)
	for s := 1; s < n; s++ {
		t := parent[s]
		value, reachable := EdmondsKarpGo(nodes, links, nodes[s], nodes[t])
		cut[s] = value
		side := map[string]bool{}
		for _, id := range reachable {
			side[id] = true
		}
		for i := s + 1; i < n; i++ {
			if parent[i] == t && side[nodes[i]] {
				parent[i] = s
			}
		}
		if side[nodes[parent[t]]] {
			parent[s] = parent[t]
			parent[t] = s
			cut[s] = cut[t]
			cut[t] = value
		}
	}
	tree := make([]CutTreeEdge, 0, n-1)
	adj := map[string][]CutTreeEdge{}
	for i := 1; i < n; i++ {
		e := CutTreeEdge{From: nodes[i], To: nodes[parent[i]], Cut: cut[i]}
		tree = append(tree, e)
		adj[e.From] = append(adj[e.From], CutTreeEdge{From: e.From, To: e.To, Cut: e.Cut})
		adj[e.To] = append(adj[e.To], CutTreeEdge{From: e.To, To: e.From, Cut: e.Cut})
	}
	minCuts := map[string]map[string]float64{}
	for _, source := range nodes {
		best := map[string]float64{source: math.Inf(1)}
		queue := []string{source}
		for qi := 0; qi < len(queue); qi++ {
			u := queue[qi]
			for _, next := range adj[u] {
				candidate := math.Min(best[u], next.Cut)
				if candidate > best[next.To] {
					best[next.To] = candidate
					queue = append(queue, next.To)
				}
			}
		}
		row := map[string]float64{}
		for _, node := range nodes {
			if node == source {
				row[node] = 0
			} else {
				row[node] = best[node]
			}
		}
		minCuts[source] = row
	}
	return tree, minCuts
}

// ---------- 17 · Fiedler ----------

func JacobiEigenvaluesSymmetric(input [][]float64, maxIterations int) []float64 {
	n := len(input)
	if n == 0 {
		return nil
	}
	a := make([][]float64, n)
	for i := range input {
		a[i] = append([]float64{}, input[i]...)
	}
	if maxIterations <= 0 {
		maxIterations = 120
	}
	for iteration := 0; iteration < maxIterations; iteration++ {
		off := 0.0
		for i := 0; i < n; i++ {
			for j := i + 1; j < n; j++ {
				off += a[i][j] * a[i][j]
			}
		}
		if off < 1e-20 {
			break
		}
		for p := 0; p < n-1; p++ {
			for q := p + 1; q < n; q++ {
				if math.Abs(a[p][q]) < 1e-15 {
					continue
				}
				theta := (a[q][q] - a[p][p]) / (2 * a[p][q])
				sign := 1.0
				if theta < 0 {
					sign = -1
				}
				t := sign / (math.Abs(theta) + math.Sqrt(theta*theta+1))
				c := 1 / math.Sqrt(t*t+1)
				s := t * c
				for i := 0; i < n; i++ {
					aip, aiq := a[i][p], a[i][q]
					a[i][p] = c*aip - s*aiq
					a[i][q] = s*aip + c*aiq
				}
				for j := 0; j < n; j++ {
					apj, aqj := a[p][j], a[q][j]
					a[p][j] = c*apj - s*aqj
					a[q][j] = s*apj + c*aqj
				}
			}
		}
	}
	values := make([]float64, n)
	for i := 0; i < n; i++ {
		values[i] = a[i][i]
	}
	return values
}

func FiedlerValue(weights [][]float64) (float64, []float64) {
	n := len(weights)
	if n == 0 {
		return 0, nil
	}
	degree := make([]float64, n)
	for i := 0; i < n; i++ {
		for j := 0; j < n; j++ {
			degree[i] += math.Max(0, weights[i][j])
		}
	}
	laplacian := make([][]float64, n)
	for i := 0; i < n; i++ {
		laplacian[i] = make([]float64, n)
		for j := 0; j < n; j++ {
			if i == j {
				laplacian[i][j] = 1
			} else if degree[i] > 0 && degree[j] > 0 {
				laplacian[i][j] = -math.Max(0, weights[i][j]) / math.Sqrt(degree[i]*degree[j])
			}
		}
	}
	eigenvalues := JacobiEigenvaluesSymmetric(laplacian, 120)
	sort.Float64s(eigenvalues)
	lambda2 := 0.0
	if len(eigenvalues) > 1 {
		lambda2 = math.Max(0, eigenvalues[1])
	}
	return lambda2, eigenvalues
}

// ---------- 18 · Katz ----------

func KatzCentrality(weights [][]float64, alphaRatio float64, iterations int) ([]float64, []float64, float64) {
	n := len(weights)
	if n == 0 {
		return nil, nil, 0
	}
	vector := make([]float64, n)
	for i := range vector {
		vector[i] = 1 / math.Sqrt(float64(n))
	}
	lambda := 0.0
	for iteration := 0; iteration < iterations; iteration++ {
		next := make([]float64, n)
		for i := 0; i < n; i++ {
			for j := 0; j < n; j++ {
				next[i] += math.Max(0, weights[i][j]) * vector[j]
			}
		}
		norm := 0.0
		for _, x := range next {
			norm += x * x
		}
		norm = math.Sqrt(norm)
		if norm < 1e-12 {
			break
		}
		lambda = norm
		for i := range next {
			vector[i] = next[i] / norm
		}
	}
	katz := make([]float64, n)
	for i := range katz {
		katz[i] = 1
	}
	if lambda > 0 {
		alpha := alphaRatio / lambda
		for iteration := 0; iteration < iterations; iteration++ {
			next := make([]float64, n)
			for i := 0; i < n; i++ {
				next[i] = 1
				for j := 0; j < n; j++ {
					next[i] += alpha * math.Max(0, weights[j][i]) * katz[j]
				}
			}
			katz = next
		}
	}
	katzSum, eigenSum := 0.0, 0.0
	for i := 0; i < n; i++ {
		katzSum += katz[i]
		eigenSum += math.Abs(vector[i])
	}
	if katzSum == 0 {
		katzSum = 1
	}
	if eigenSum == 0 {
		eigenSum = 1
	}
	for i := 0; i < n; i++ {
		katz[i] /= katzSum
		vector[i] = math.Abs(vector[i]) / eigenSum
	}
	return katz, vector, lambda
}

// ---------- 19 · RK4 arms race ----------

func Rk4StepGo(system func([]float64) []float64, state []float64, dt float64) []float64 {
	k1 := system(state)
	s2 := make([]float64, len(state))
	for i := range state {
		s2[i] = state[i] + dt/2*k1[i]
	}
	k2 := system(s2)
	s3 := make([]float64, len(state))
	for i := range state {
		s3[i] = state[i] + dt/2*k2[i]
	}
	k3 := system(s3)
	s4 := make([]float64, len(state))
	for i := range state {
		s4[i] = state[i] + dt*k3[i]
	}
	k4 := system(s4)
	out := make([]float64, len(state))
	for i := range state {
		out[i] = state[i] + dt/6*(k1[i]+2*k2[i]+2*k3[i]+k4[i])
	}
	return out
}

type ArmsRaceParams struct {
	A float64 `json:"a"`
	B float64 `json:"b"`
	M float64 `json:"m"`
	N float64 `json:"n"`
	R float64 `json:"r"`
	S float64 `json:"s"`
}

type ArmsRaceResult struct {
	Trajectory [][2]float64 `json:"trajectory"`
	Final      [2]float64   `json:"final"`
	Stable     bool         `json:"stable"`
}

func ArmsRaceRK4(p ArmsRaceParams, initial [2]float64, dt float64, steps int) ArmsRaceResult {
	if dt <= 0 {
		dt = 0.05
	}
	if steps <= 0 {
		steps = 100
	}
	system := func(state []float64) []float64 {
		return []float64{
			p.A*state[1] - p.M*state[0] + p.R,
			p.B*state[0] - p.N*state[1] + p.S,
		}
	}
	state := []float64{initial[0], initial[1]}
	trajectory := [][2]float64{{state[0], state[1]}}
	for i := 0; i < steps; i++ {
		state = Rk4StepGo(system, state, dt)
		trajectory = append(trajectory, [2]float64{state[0], state[1]})
	}
	return ArmsRaceResult{Trajectory: trajectory, Final: [2]float64{state[0], state[1]}, Stable: p.M*p.N > p.A*p.B}
}

// ---------- 20 · Moran's I ----------

func HaversineKmGo(a, b Point) float64 {
	const radius = 6371.0
	toRad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat := toRad(b.Lat - a.Lat)
	dLon := toRad(b.Lon - a.Lon)
	h := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(toRad(a.Lat))*math.Cos(toRad(b.Lat))*math.Sin(dLon/2)*math.Sin(dLon/2)
	return 2 * radius * math.Asin(math.Min(1, math.Sqrt(h)))
}

func MoransI(values []float64, points []Point, bandwidthKm float64) (float64, float64, float64) {
	n := len(values)
	if n < 3 || len(points) < n {
		return 0, -1, 0
	}
	expected := -1 / float64(n-1)
	mean := 0.0
	for _, v := range values {
		mean += v
	}
	mean /= float64(n)
	z := make([]float64, n)
	denominator := 0.0
	for i, v := range values {
		z[i] = v - mean
		denominator += z[i] * z[i]
	}
	if denominator < 1e-12 {
		return 0, expected, 0
	}
	weightSum, numerator := 0.0, 0.0
	for i := 0; i < n; i++ {
		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			w := math.Exp(-HaversineKmGo(points[i], points[j]) / math.Max(1, bandwidthKm))
			weightSum += w
			numerator += w * z[i] * z[j]
		}
	}
	if weightSum < 1e-12 {
		return 0, expected, weightSum
	}
	return (float64(n) / weightSum) * (numerator / denominator), expected, weightSum
}

// ---------- 21 · Huff ----------

func HuffProbabilities(origins, hubs []Point, attractions []float64, alpha, beta float64) [][]float64 {
	out := make([][]float64, len(origins))
	for i, o := range origins {
		utilities := make([]float64, len(hubs))
		total := 0.0
		for j, h := range hubs {
			distance := math.Max(1, HaversineKmGo(o, h))
			attraction := 1e-9
			if j < len(attractions) {
				attraction = math.Max(1e-9, attractions[j])
			}
			utilities[j] = math.Pow(attraction, alpha) * math.Pow(distance, -beta)
			total += utilities[j]
		}
		if total <= 0 {
			total = 1
		}
		out[i] = make([]float64, len(hubs))
		for j := range hubs {
			out[i][j] = utilities[j] / total
		}
	}
	return out
}

// ---------- 22 · Cournot-Bertrand ----------

type CournotParams struct {
	Intercept float64    `json:"intercept"`
	Slope     float64    `json:"slope"`
	Costs     [2]float64 `json:"costs"`
	Tolls     [2]float64 `json:"tolls"`
	Distances [2]float64 `json:"distances"`
}

type CournotResult struct {
	Quantities    [2]float64 `json:"quantities"`
	Price         float64    `json:"price"`
	Profits       [2]float64 `json:"profits"`
	TariffRevenue float64    `json:"tariffRevenue"`
	BertrandPrice float64    `json:"bertrandPrice"`
}

func CournotBertrand(p CournotParams) CournotResult {
	a := p.Intercept
	b := math.Max(1e-9, p.Slope)
	effective := [2]float64{
		p.Costs[0] + p.Tolls[0]*p.Distances[0],
		p.Costs[1] + p.Tolls[1]*p.Distances[1],
	}
	q := [2]float64{}
	for iteration := 0; iteration < 300; iteration++ {
		next1 := math.Max(0, (a-effective[0]-b*q[1])/(2*b))
		next2 := math.Max(0, (a-effective[1]-b*q[0])/(2*b))
		delta := math.Abs(next1-q[0]) + math.Abs(next2-q[1])
		q[0], q[1] = next1, next2
		if delta < 1e-12 {
			break
		}
	}
	price := math.Max(0, a-b*(q[0]+q[1]))
	return CournotResult{
		Quantities:    q,
		Price:         price,
		Profits:       [2]float64{(price - effective[0]) * q[0], (price - effective[1]) * q[1]},
		TariffRevenue: p.Tolls[0]*p.Distances[0]*q[0] + p.Tolls[1]*p.Distances[1]*q[1],
		BertrandPrice: (a + effective[0] + effective[1]) / 3,
	}
}

// ---------- 23 · Percolation ----------

type PercolationPoint struct {
	Occupancy float64 `json:"occupancy"`
	Giant     float64 `json:"giant"`
}

type PercolationResult struct {
	Pc     float64            `json:"pc"`
	Curve  []PercolationPoint `json:"curve"`
	Trials int                `json:"trials"`
}

type unionFind struct {
	parent  []int
	size    []int
	largest int
}

func newUnionFind(n int) *unionFind {
	u := &unionFind{parent: make([]int, n), size: make([]int, n), largest: 1}
	for i := 0; i < n; i++ {
		u.parent[i] = i
		u.size[i] = 1
	}
	return u
}

func (u *unionFind) find(x int) int {
	for u.parent[x] != x {
		u.parent[x] = u.parent[u.parent[x]]
		x = u.parent[x]
	}
	return x
}

func (u *unionFind) union(a, b int) {
	ra, rb := u.find(a), u.find(b)
	if ra == rb {
		return
	}
	if u.size[ra] < u.size[rb] {
		ra, rb = rb, ra
	}
	u.parent[rb] = ra
	u.size[ra] += u.size[rb]
	if u.size[ra] > u.largest {
		u.largest = u.size[ra]
	}
}

func nextGoRand(state *uint32) float64 {
	x := *state
	x ^= x << 13
	x ^= x >> 17
	x ^= x << 5
	*state = x
	return float64(x) / 4294967296
}

func PercolationThreshold(nodeCount int, edges []SimpleEdge, trials int, seed uint32, threshold float64) PercolationResult {
	if nodeCount <= 0 {
		return PercolationResult{}
	}
	if trials <= 0 {
		trials = 40
	}
	if seed == 0 {
		seed = 11
	}
	if threshold <= 0 {
		threshold = 0.5
	}
	steps := 20
	curve := make([]float64, steps)
	pcSum := 0.0
	m := len(edges)
	state := seed
	for trial := 0; trial < trials; trial++ {
		order := make([]int, m)
		for i := range order {
			order[i] = i
		}
		for i := m - 1; i > 0; i-- {
			j := int(nextGoRand(&state) * float64(i+1))
			if j > i {
				j = i
			}
			order[i], order[j] = order[j], order[i]
		}
		uf := newUnionFind(nodeCount)
		added := 0
		pc := 1.0
		for k := 1; k <= steps; k++ {
			target := k * m / steps
			for added < target {
				e := edges[order[added]]
				if e.A >= 0 && e.A < nodeCount && e.B >= 0 && e.B < nodeCount {
					uf.union(e.A, e.B)
				}
				added++
			}
			giant := float64(uf.largest) / float64(nodeCount)
			curve[k-1] += giant
			if pc == 1.0 && giant >= threshold {
				pc = float64(k) / float64(steps)
			}
		}
		pcSum += pc
	}
	points := make([]PercolationPoint, steps)
	for i := range curve {
		points[i] = PercolationPoint{Occupancy: float64(i+1) / float64(steps), Giant: curve[i] / float64(trials)}
	}
	return PercolationResult{Pc: pcSum / float64(trials), Curve: points, Trials: trials}
}

// ---------- 24 · Isochrone / A* ----------

type TimeLink struct {
	To    string  `json:"to"`
	Hours float64 `json:"hours"`
}

func SeasonalGraph(hubs []TradeHub, corridors []TradeCorridor, monsoon string) map[string][]TimeLink {
	speed := map[string]float64{"road": 55, "rail": 45, "river": 18, "sea": 24, "canal": 12}
	monsoonFactor := 1.0
	switch monsoon {
	case "failure":
		monsoonFactor = 1 / 0.55
	case "flood":
		monsoonFactor = 1 / 1.35
	}
	hubByID := map[string]TradeHub{}
	for _, h := range hubs {
		hubByID[h.ID] = h
	}
	graph := map[string][]TimeLink{}
	for _, c := range corridors {
		a, okA := hubByID[c.From]
		b, okB := hubByID[c.To]
		if !okA || !okB {
			continue
		}
		seasonal := 1.0
		if c.Mode == "river" || c.Mode == "canal" {
			seasonal = monsoonFactor
		}
		mountain := 1.0
		if a.Lat > 32 || b.Lat > 32 {
			mountain = 1.25
		}
		if c.Mode != "road" {
			mountain = 1
		}
		s := speed[c.Mode]
		if s <= 0 {
			s = 40
		}
		hours := (c.LengthKm / s) * seasonal * mountain
		graph[c.From] = append(graph[c.From], TimeLink{To: c.To, Hours: hours})
		graph[c.To] = append(graph[c.To], TimeLink{To: c.From, Hours: hours})
	}
	return graph
}

func DijkstraTimesGo(graph map[string][]TimeLink, source string) map[string]float64 {
	dist := map[string]float64{source: 0}
	settled := map[string]bool{}
	queue := []string{source}
	for len(queue) > 0 {
		bestIdx := 0
		best := math.Inf(1)
		for i, node := range queue {
			if d, ok := dist[node]; ok && d < best {
				best = d
				bestIdx = i
			}
		}
		current := queue[bestIdx]
		queue = append(queue[:bestIdx], queue[bestIdx+1:]...)
		if settled[current] {
			continue
		}
		settled[current] = true
		for _, link := range graph[current] {
			if settled[link.To] {
				continue
			}
			next := best + link.Hours
			if old, ok := dist[link.To]; !ok || next < old-1e-12 {
				dist[link.To] = next
				queue = append(queue, link.To)
			}
		}
	}
	return dist
}

func AStarGo(graph map[string][]TimeLink, source, target string, heuristic func(string) float64) ([]string, float64, bool) {
	if source == target {
		return []string{source}, 0, true
	}
	if _, ok := graph[source]; !ok {
		return nil, 0, false
	}
	gScore := map[string]float64{source: 0}
	cameFrom := map[string]string{}
	open := map[string]bool{source: true}
	closed := map[string]bool{}
	for len(open) > 0 {
		current := ""
		best := math.Inf(1)
		for node := range open {
			score := gScore[node] + heuristic(node)
			if score < best {
				best = score
				current = node
			}
		}
		if current == "" {
			break
		}
		if current == target {
			path := []string{target}
			node := target
			for node != source {
				node = cameFrom[node]
				path = append([]string{node}, path...)
			}
			return path, gScore[target], true
		}
		delete(open, current)
		closed[current] = true
		for _, link := range graph[current] {
			if closed[link.To] {
				continue
			}
			tentative := gScore[current] + link.Hours
			if old, ok := gScore[link.To]; !ok || tentative < old-1e-12 {
				gScore[link.To] = tentative
				cameFrom[link.To] = current
				open[link.To] = true
			}
		}
	}
	return nil, 0, false
}

// ---------- Vercel handler ----------

type Level4Payload struct {
	Hubs      []TradeHub      `json:"hubs"`
	Corridors []TradeCorridor `json:"corridors"`
	Tariff    float64         `json:"tariff"`
	Monsoon   string          `json:"monsoon"`
}

type Level4Response struct {
	Engine          string            `json:"engine"`
	Sinkhorn        SinkhornResult    `json:"sinkhorn"`
	GomoryHu        []CutTreeEdge     `json:"gomoryHu"`
	Fiedler         float64           `json:"fiedler"`
	KatzTop         string            `json:"katzTop"`
	ArmsRace        ArmsRaceResult    `json:"armsRace"`
	MoranI          float64           `json:"moransI"`
	HuffRetention   float64           `json:"huffRetention"`
	Cournot         CournotResult     `json:"cournot"`
	Percolation     PercolationResult `json:"percolation"`
	IsochroneMedian float64           `json:"isochroneMedian"`
	AStarOptimal    bool              `json:"astarOptimal"`
}

// Level4Engine is the Vercel entrypoint for /api/go/level4-engine.
func Level4Engine(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte(`{"error":"POST only"}`))
		return
	}
	var payload Level4Payload
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := decoder.Decode(&payload); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"invalid JSON payload"}`))
		return
	}
	if len(payload.Hubs) < 2 {
		w.WriteHeader(http.StatusUnprocessableEntity)
		_, _ = w.Write([]byte(`{"error":"at least two hubs are required"}`))
		return
	}
	response := ComputeLevel4(payload)
	_ = json.NewEncoder(w).Encode(response)
}

func ComputeLevel4(payload Level4Payload) Level4Response {
	hubs := payload.Hubs
	tariff := math.Max(0, payload.Tariff)
	wealth := make([]float64, len(hubs))
	mean := 0.0
	for i, h := range hubs {
		wealth[i] = h.Wealth
		mean += h.Wealth
	}
	mean /= float64(len(hubs))
	supply := make([]float64, len(hubs))
	demand := make([]float64, len(hubs))
	points := make([]Point, len(hubs))
	for i, h := range hubs {
		supply[i] = math.Max(0.1, h.Wealth-mean+10)
		demand[i] = math.Max(0.1, mean-h.Wealth+10)
		points[i] = Point{Lon: h.Lon, Lat: h.Lat}
	}
	cost := make([][]float64, len(hubs))
	for i := range hubs {
		cost[i] = make([]float64, len(hubs))
		for j := range hubs {
			cost[i][j] = math.Max(30, HaversineKmGo(points[i], points[j])) / 100 * (1 + tariff)
		}
	}
	sinkhorn := SinkhornKnopp(supply, demand, cost, 0.5, 250)
	links := make([]WeightedLink, 0, len(payload.Corridors))
	for _, c := range payload.Corridors {
		links = append(links, WeightedLink{From: c.From, To: c.To, Capacity: math.Max(0.5, c.Capacity)})
	}
	tree, _ := GomoryHu(hubsIDs(hubs), links)
	weights := make([][]float64, len(hubs))
	for i := range weights {
		weights[i] = make([]float64, len(hubs))
	}
	for _, c := range payload.Corridors {
		i, j := hubIndex(hubs, c.From), hubIndex(hubs, c.To)
		if i < 0 || j < 0 || i == j {
			continue
		}
		w := c.Capacity / (1 + HaversineKmGo(points[i], points[j])/600)
		weights[i][j] += w
		weights[j][i] += w
	}
	fiedler, _ := FiedlerValue(weights)
	katz, _, _ := KatzCentrality(weights, 0.5, 120)
	katzTop := ""
	katzBest := -1.0
	for i, value := range katz {
		if value > katzBest {
			katzBest = value
			katzTop = hubs[i].ID
		}
	}
	arms := ArmsRaceRK4(ArmsRaceParams{A: 0.2, B: 0.18, M: 0.35, N: 0.4, R: 0.1, S: 0.12}, [2]float64{12, 8}, 0.05, 240)
	moran, _, _ := MoransI(wealth, points, 650)
	masses := make([]float64, len(hubs))
	for i, h := range hubs {
		masses[i] = math.Max(1, h.BasePop*h.Wealth)
	}
	huff := HuffProbabilities(points, points, masses, 1, 1.5)
	retention := 0.0
	for i := range huff {
		if i < len(huff[i]) {
			retention += huff[i][i]
		}
	}
	retention /= float64(len(huff))
	cournot := CournotBertrand(CournotParams{
		Intercept: 120,
		Slope:     1.2,
		Costs:     [2]float64{18, 20},
		Tolls:     [2]float64{0.03 + tariff, 0.03 + tariff},
		Distances: [2]float64{MathMax(40, HaversineKmGo(points[0], points[1])) / 100, MathMax(40, HaversineKmGo(points[0], points[1])) / 90},
	})
	edges := make([]SimpleEdge, 0, len(payload.Corridors))
	for _, c := range payload.Corridors {
		i, j := hubIndex(hubs, c.From), hubIndex(hubs, c.To)
		if i >= 0 && j >= 0 && i != j {
			edges = append(edges, SimpleEdge{A: i, B: j})
		}
	}
	percolation := PercolationThreshold(len(hubs), edges, 40, 12345, 0.5)
	monsoon := payload.Monsoon
	if monsoon == "" {
		monsoon = "normal"
	}
	graph := SeasonalGraph(hubs, payload.Corridors, monsoon)
	times := DijkstraTimesGo(graph, hubs[0].ID)
	sortedTimes := make([]float64, 0, len(times))
	for _, v := range times {
		sortedTimes = append(sortedTimes, v)
	}
	sort.Float64s(sortedTimes)
	median := 0.0
	if len(sortedTimes) > 0 {
		median = sortedTimes[len(sortedTimes)/2]
	}
	farthest := hubs[0]
	for _, h := range hubs {
		if times[h.ID] > times[farthest.ID] {
			farthest = h
		}
	}
	targetHub := farthest
	heuristic := func(id string) float64 {
		for _, h := range hubs {
			if h.ID == id {
				return HaversineKmGo(
					Point{Lon: h.Lon, Lat: h.Lat},
					Point{Lon: targetHub.Lon, Lat: targetHub.Lat},
				) / 80
			}
		}
		return 0
	}
	_, aStarCost, found := AStarGo(graph, hubs[0].ID, farthest.ID, heuristic)
	optimal := found && math.Abs(aStarCost-times[farthest.ID]) < 1e-6
	return Level4Response{
		Engine:          "go",
		Sinkhorn:        sinkhorn,
		GomoryHu:        tree,
		Fiedler:         fiedler,
		KatzTop:         katzTop,
		ArmsRace:        arms,
		MoranI:          moran,
		HuffRetention:   retention,
		Cournot:         cournot,
		Percolation:     percolation,
		IsochroneMedian: median,
		AStarOptimal:    optimal,
	}
}

func hubsIDs(hubs []TradeHub) []string {
	ids := make([]string, len(hubs))
	for i, h := range hubs {
		ids[i] = h.ID
	}
	return ids
}

func hubIndex(hubs []TradeHub, id string) int {
	for i, h := range hubs {
		if h.ID == id {
			return i
		}
	}
	return -1
}

func MathMax(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
