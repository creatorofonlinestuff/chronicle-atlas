// Self-contained Vercel Function for hydrology + rail freight: a Dinic
// max-flow solver over monsoon basins, canals, and rail links.
package engine

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"sort"
)

type HydroEdge struct {
	ID       string  `json:"id"`
	From     string  `json:"from"`
	To       string  `json:"to"`
	Capacity float64 `json:"capacity"`
	Kind     string  `json:"kind"`
}

type HydroSource struct {
	ID     string  `json:"id"`
	Supply float64 `json:"supply"`
}

type HydroSink struct {
	ID     string  `json:"id"`
	Demand float64 `json:"demand"`
}

type HydroNetwork struct {
	Sources []HydroSource `json:"sources"`
	Sinks   []HydroSink   `json:"sinks"`
	Edges   []HydroEdge   `json:"edges"`
}

type HydroRequest struct {
	Network HydroNetwork `json:"network"`
}

type MuskingumResult struct {
	Basin         string    `json:"basin"`
	C0            float64   `json:"c0"`
	C1            float64   `json:"c1"`
	C2            float64   `json:"c2"`
	PeakIn        float64   `json:"peakIn"`
	PeakOut       float64   `json:"peakOut"`
	Outflow       []float64 `json:"outflow"`
	StrahlerOrder int       `json:"strahlerOrder"`
}

type HydroResponse struct {
	MaxFlow     float64            `json:"maxFlow"`
	TotalSupply float64            `json:"totalSupply"`
	TotalDemand float64            `json:"totalDemand"`
	Unmet       map[string]float64 `json:"unmet"`
	EdgeFlow    map[string]float64 `json:"edgeFlow"`
	Conserved   bool               `json:"conserved"`
	Saturated   []string           `json:"saturated"`
	MinCutValue float64            `json:"minCutValue"`
	MinCutEdges []string           `json:"minCutEdges"`
	Muskingum   MuskingumResult    `json:"muskingum"`
	Engine      string             `json:"engine"`
}

type hydroArc struct {
	to       int
	rev      int
	cap      float64
	original float64
	edgeID   string
}

type hydroDinic struct {
	graph [][]hydroArc
	index map[string]int
	names []string
}

func newHydroDinic() *hydroDinic {
	return &hydroDinic{index: make(map[string]int)}
}

func (d *hydroDinic) node(id string) int {
	if idx, ok := d.index[id]; ok {
		return idx
	}
	idx := len(d.names)
	d.index[id] = idx
	d.names = append(d.names, id)
	d.graph = append(d.graph, nil)
	return idx
}

func (d *hydroDinic) addEdge(from, to string, capacity float64, edgeID string) {
	u := d.node(from)
	v := d.node(to)
	d.graph[u] = append(d.graph[u], hydroArc{to: v, rev: len(d.graph[v]), cap: capacity, original: capacity, edgeID: edgeID})
	d.graph[v] = append(d.graph[v], hydroArc{to: u, rev: len(d.graph[u]) - 1, cap: 0, original: 0, edgeID: edgeID})
}

func (d *hydroDinic) maxFlow(source, sink string) (float64, map[string]float64, []string, map[string]float64, []string, float64) {
	s := d.node(source)
	t := d.node(sink)
	flow := 0.0
	level := make([]int, len(d.graph))
	iter := make([]int, len(d.graph))
	bfs := func() bool {
		for i := range level {
			level[i] = -1
		}
		level[s] = 0
		queue := []int{s}
		for qi := 0; qi < len(queue); qi++ {
			u := queue[qi]
			for _, a := range d.graph[u] {
				if a.cap > 1e-12 && level[a.to] < 0 {
					level[a.to] = level[u] + 1
					queue = append(queue, a.to)
				}
			}
		}
		return level[t] >= 0
	}
	var dfs func(u int, pushed float64) float64
	dfs = func(u int, pushed float64) float64 {
		if u == t {
			return pushed
		}
		for ; iter[u] < len(d.graph[u]); iter[u]++ {
			a := &d.graph[u][iter[u]]
			if a.cap <= 1e-12 || level[a.to] != level[u]+1 {
				continue
			}
			delta := dfs(a.to, math.Min(pushed, a.cap))
			if delta > 0 {
				a.cap -= delta
				d.graph[a.to][a.rev].cap += delta
				return delta
			}
		}
		return 0
	}
	for bfs() {
		for i := range iter {
			iter[i] = 0
		}
		for {
			pushed := dfs(s, math.Inf(1))
			if pushed <= 0 {
				break
			}
			flow += pushed
		}
	}

	edgeFlow := map[string]float64{}
	saturatedSet := map[string]bool{}
	imbalance := map[string]float64{}
	for u, arcs := range d.graph {
		for _, a := range arcs {
			if a.original <= 0 {
				continue
			}
			used := a.original - a.cap
			imbalance[d.names[u]] -= used
			imbalance[d.names[a.to]] += used
			if a.edgeID != "" {
				edgeFlow[a.edgeID] += used
				if used >= a.original-1e-9 {
					saturatedSet[a.edgeID] = true
				}
			}
		}
	}
	saturated := make([]string, 0, len(saturatedSet))
	for id := range saturatedSet {
		saturated = append(saturated, id)
	}
	sort.Strings(saturated)

	reachable := make([]bool, len(d.graph))
	reachable[s] = true
	queue := []int{s}
	for qi := 0; qi < len(queue); qi++ {
		u := queue[qi]
		for _, a := range d.graph[u] {
			if a.cap > 1e-12 && !reachable[a.to] {
				reachable[a.to] = true
				queue = append(queue, a.to)
			}
		}
	}
	cutSet := map[string]bool{}
	cutValue := 0.0
	for u, arcs := range d.graph {
		if !reachable[u] {
			continue
		}
		for _, a := range arcs {
			if a.original > 0 && !reachable[a.to] {
				cutValue += a.original
				if a.edgeID != "" {
					cutSet[a.edgeID] = true
				}
			}
		}
	}
	cutEdges := make([]string, 0, len(cutSet))
	for id := range cutSet {
		cutEdges = append(cutEdges, id)
	}
	sort.Strings(cutEdges)
	return flow, edgeFlow, saturated, imbalance, cutEdges, cutValue
}

type MuskingumCoefficients struct {
	C0 float64
	C1 float64
	C2 float64
}

// MuskingumRoute routes an inflow hydrograph through a reach.
func MuskingumRoute(inflow []float64, K, X, dt float64) ([]float64, MuskingumCoefficients) {
	denom := K - K*X + 0.5*dt
	coef := MuskingumCoefficients{
		C0: (-K*X + 0.5*dt) / denom,
		C1: (K*X + 0.5*dt) / denom,
		C2: (K - K*X - 0.5*dt) / denom,
	}
	outflow := make([]float64, len(inflow))
	if len(inflow) == 0 {
		return outflow, coef
	}
	previous := inflow[0]
	outflow[0] = previous
	for t := 1; t < len(inflow); t++ {
		q := coef.C0*inflow[t] + coef.C1*inflow[t-1] + coef.C2*previous
		outflow[t] = q
		previous = q
	}
	return outflow, coef
}

// StrahlerOrder computes the Horton-Strahler order of the BFS tree of a graph.
func StrahlerOrder(edges [][2]string, root string) int {
	if len(edges) == 0 {
		return 0
	}
	adj := map[string][]string{}
	for _, e := range edges {
		adj[e[0]] = append(adj[e[0]], e[1])
		adj[e[1]] = append(adj[e[1]], e[0])
	}
	start := root
	if start == "" {
		start = edges[0][0]
	}
	parent := map[string]string{start: ""}
	children := map[string][]string{}
	queue := []string{start}
	for qi := 0; qi < len(queue); qi++ {
		node := queue[qi]
		for _, next := range adj[node] {
			if _, seen := parent[next]; seen {
				continue
			}
			parent[next] = node
			children[node] = append(children[node], next)
			queue = append(queue, next)
		}
	}
	var visit func(string) int
	visit = func(node string) int {
		kidOrders := []int{}
		for _, kid := range children[node] {
			kidOrders = append(kidOrders, visit(kid))
		}
		if len(kidOrders) == 0 {
			return 1
		}
		max := 0
		count := 0
		for _, o := range kidOrders {
			if o > max {
				max = o
				count = 1
			} else if o == max {
				count++
			}
		}
		if count >= 2 {
			return max + 1
		}
		return max
	}
	return visit(start)
}

const hydroSuperSource = "__source__"
const hydroSuperSink = "__sink__"

// HydroRailFlow is the Vercel entrypoint for /api/go/hydro-rail-flow.
func HydroRailFlow(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte(`{"error":"POST only"}`))
		return
	}
	var req HydroRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := decoder.Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"invalid JSON payload"}`))
		return
	}
	if err := ValidateHydroNetwork(req.Network); err != nil {
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
		return
	}
	_ = json.NewEncoder(w).Encode(SolveHydro(req.Network))
}

func hydroFinite(f float64) bool {
	return !math.IsNaN(f) && !math.IsInf(f, 0)
}

func ValidateHydroNetwork(n HydroNetwork) error {
	if len(n.Sources) == 0 || len(n.Sinks) == 0 {
		return errors.New("network needs at least one source and one sink")
	}
	if len(n.Sources) > 500 || len(n.Sinks) > 500 || len(n.Edges) > 5000 {
		return errors.New("network exceeds engine bounds")
	}
	for _, s := range n.Sources {
		if s.ID == "" || !hydroFinite(s.Supply) || s.Supply < 0 || s.Supply > 1e9 {
			return errors.New("invalid source")
		}
	}
	for _, s := range n.Sinks {
		if s.ID == "" || !hydroFinite(s.Demand) || s.Demand < 0 || s.Demand > 1e9 {
			return errors.New("invalid sink")
		}
	}
	for _, e := range n.Edges {
		if e.From == "" || e.To == "" || e.From == e.To {
			return errors.New("invalid edge endpoints")
		}
		if !hydroFinite(e.Capacity) || e.Capacity <= 0 || e.Capacity > 1e9 {
			return errors.New("invalid edge capacity")
		}
	}
	return nil
}

func SolveHydro(n HydroNetwork) HydroResponse {
	d := newHydroDinic()
	for _, src := range n.Sources {
		d.addEdge(hydroSuperSource, src.ID, src.Supply, "")
	}
	for _, sink := range n.Sinks {
		d.addEdge(sink.ID, hydroSuperSink, sink.Demand, "")
	}
	for _, e := range n.Edges {
		d.addEdge(e.From, e.To, e.Capacity, e.ID)
		d.addEdge(e.To, e.From, e.Capacity, e.ID)
	}
	flow, edgeFlow, saturated, imbalance, cutEdges, cutValue := d.maxFlow(hydroSuperSource, hydroSuperSink)
	totalSupply := 0.0
	for _, s := range n.Sources {
		totalSupply += s.Supply
	}
	totalDemand := 0.0
	for _, s := range n.Sinks {
		totalDemand += s.Demand
	}
	conserved := true
	for node, value := range imbalance {
		if node == hydroSuperSource || node == hydroSuperSink {
			continue
		}
		if math.Abs(value) > 1e-6 {
			conserved = false
		}
	}
	share := 1.0
	if totalDemand > 0 {
		share = math.Min(1, flow/totalDemand)
	}
	unmet := make(map[string]float64, len(n.Sinks))
	for _, sink := range n.Sinks {
		unmet[sink.ID] = math.Max(0, sink.Demand*(1-share))
	}

	muskingum := MuskingumResult{}
	if len(n.Sources) > 0 {
		source := n.Sources[0]
		inflow := make([]float64, 24)
		for t := 0; t < len(inflow); t++ {
			inflow[t] = source.Supply * (1 + 0.75*math.Sin(math.Pi*float64(t)/24))
		}
		outflow, coef := MuskingumRoute(inflow, 6, 0.2, 1)
		peakIn, peakOut := 0.0, 0.0
		for i := range inflow {
			if inflow[i] > peakIn {
				peakIn = inflow[i]
			}
			if outflow[i] > peakOut {
				peakOut = outflow[i]
			}
		}
		treeEdges := make([][2]string, 0, len(n.Edges))
		for _, e := range n.Edges {
			treeEdges = append(treeEdges, [2]string{e.From, e.To})
		}
		muskingum = MuskingumResult{
			Basin:         source.ID,
			C0:            coef.C0,
			C1:            coef.C1,
			C2:            coef.C2,
			PeakIn:        math.Round(peakIn*10000) / 10000,
			PeakOut:       math.Round(peakOut*10000) / 10000,
			Outflow:       outflow,
			StrahlerOrder: StrahlerOrder(treeEdges, source.ID),
		}
	}

	return HydroResponse{
		MaxFlow:     math.Round(flow*10000) / 10000,
		TotalSupply: math.Round(totalSupply*10000) / 10000,
		TotalDemand: math.Round(totalDemand*10000) / 10000,
		Unmet:       unmet,
		EdgeFlow:    edgeFlow,
		Conserved:   conserved,
		Saturated:   saturated,
		MinCutValue: math.Round(cutValue*10000) / 10000,
		MinCutEdges: cutEdges,
		Muskingum:   muskingum,
		Engine:      "go",
	}
}
