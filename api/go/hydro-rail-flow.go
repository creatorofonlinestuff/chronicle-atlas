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

type HydroResponse struct {
	MaxFlow     float64            `json:"maxFlow"`
	TotalSupply float64            `json:"totalSupply"`
	TotalDemand float64            `json:"totalDemand"`
	Unmet       map[string]float64 `json:"unmet"`
	EdgeFlow    map[string]float64 `json:"edgeFlow"`
	Conserved   bool               `json:"conserved"`
	Saturated   []string           `json:"saturated"`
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

func (d *hydroDinic) maxFlow(source, sink string) (float64, map[string]float64, []string, map[string]float64) {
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
	return flow, edgeFlow, saturated, imbalance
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
	flow, edgeFlow, saturated, imbalance := d.maxFlow(hydroSuperSource, hydroSuperSink)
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
	return HydroResponse{
		MaxFlow:     math.Round(flow*10000) / 10000,
		TotalSupply: math.Round(totalSupply*10000) / 10000,
		TotalDemand: math.Round(totalDemand*10000) / 10000,
		Unmet:       unmet,
		EdgeFlow:    edgeFlow,
		Conserved:   conserved,
		Saturated:   saturated,
		Engine:      "go",
	}
}
