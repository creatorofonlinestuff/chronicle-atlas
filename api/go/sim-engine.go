// Package engine holds the Go compute engines of Chronicle · Atlas.
// This file is a self-contained Vercel Function: it validates a trade graph
// in under a millisecond for ordinary payloads, runs Dijkstra routing across
// every hub pair, and returns deterministic corridor flows.
package engine

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"sort"
	"time"
)

type TradeHub struct {
	ID      string  `json:"id"`
	BasePop float64 `json:"basePop"`
	Wealth  float64 `json:"wealth"`
}

type TradeCorridor struct {
	ID       string  `json:"id"`
	From     string  `json:"from"`
	To       string  `json:"to"`
	Mode     string  `json:"mode"`
	LengthKm float64 `json:"lengthKm"`
	Capacity float64 `json:"capacity"`
	Tariff   float64 `json:"tariff"`
}

type TradePayload struct {
	Hubs      []TradeHub      `json:"hubs"`
	Corridors []TradeCorridor `json:"corridors"`
	TradeMod  float64         `json:"tradeMod"`
}

type TradeResponse struct {
	TradeVolume    float64            `json:"tradeVolume"`
	MaxUtilization float64            `json:"maxUtilization"`
	EdgeFlows      map[string]float64 `json:"edgeFlows"`
	HubThroughput  map[string]float64 `json:"hubThroughput"`
	Engine         string             `json:"engine"`
	ElapsedMs      float64            `json:"elapsedMs"`
}

type tradeEdge struct {
	ID       string
	From     string
	To       string
	Weight   float64
	Capacity float64
}

// SimEngine is the Vercel entrypoint for /api/go/sim-engine.
func SimEngine(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte(`{"error":"POST only"}`))
		return
	}
	var payload TradePayload
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := decoder.Decode(&payload); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"invalid JSON payload"}`))
		return
	}
	if err := ValidateTradePayload(payload); err != nil {
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
		return
	}
	response := ComputeTrade(payload)
	response.ElapsedMs = math.Round(float64(time.Since(start).Microseconds())/10) / 100
	_ = json.NewEncoder(w).Encode(response)
}

func tradeFinite(f float64) bool {
	return !math.IsNaN(f) && !math.IsInf(f, 0)
}

// ValidateTradePayload performs fast-fail bounds checking before routing.
func ValidateTradePayload(p TradePayload) error {
	if len(p.Hubs) < 2 || len(p.Hubs) > 200 {
		return errors.New("hubs must number between 2 and 200")
	}
	if len(p.Corridors) > 2000 {
		return errors.New("corridors exceed 2000")
	}
	ids := make(map[string]struct{}, len(p.Hubs))
	for _, h := range p.Hubs {
		if h.ID == "" {
			return errors.New("hub id required")
		}
		if _, dup := ids[h.ID]; dup {
			return fmt.Errorf("duplicate hub %q", h.ID)
		}
		ids[h.ID] = struct{}{}
		if !tradeFinite(h.BasePop) || h.BasePop < 0 || h.BasePop > 1e9 {
			return fmt.Errorf("hub %q has an invalid population", h.ID)
		}
		if !tradeFinite(h.Wealth) || h.Wealth < 0 || h.Wealth > 1000 {
			return fmt.Errorf("hub %q has an invalid wealth", h.ID)
		}
	}
	for _, c := range p.Corridors {
		if c.ID == "" {
			return errors.New("corridor id required")
		}
		if _, ok := ids[c.From]; !ok {
			return fmt.Errorf("corridor %q references unknown hub %q", c.ID, c.From)
		}
		if _, ok := ids[c.To]; !ok {
			return fmt.Errorf("corridor %q references unknown hub %q", c.ID, c.To)
		}
		if c.From == c.To {
			return fmt.Errorf("corridor %q is a self-loop", c.ID)
		}
		if !tradeFinite(c.LengthKm) || c.LengthKm <= 0 || c.LengthKm > 1e6 {
			return fmt.Errorf("corridor %q has an invalid length", c.ID)
		}
		if !tradeFinite(c.Capacity) || c.Capacity <= 0 || c.Capacity > 1e9 {
			return fmt.Errorf("corridor %q has an invalid capacity", c.ID)
		}
		if !tradeFinite(c.Tariff) || math.Abs(c.Tariff) > 100 {
			return fmt.Errorf("corridor %q has an invalid tariff", c.ID)
		}
	}
	if !tradeFinite(p.TradeMod) || p.TradeMod < -100 || p.TradeMod > 100 {
		return errors.New("tradeMod out of range")
	}
	return nil
}

// ComputeTrade routes demand for every hub pair and aggregates corridor flow.
func ComputeTrade(p TradePayload) TradeResponse {
	wealth := make(map[string]float64, len(p.Hubs))
	for _, h := range p.Hubs {
		wealth[h.ID] = h.Wealth
	}
	graph := make(map[string][]tradeEdge, len(p.Hubs))
	capacity := make(map[string]float64, len(p.Corridors))
	for _, c := range p.Corridors {
		cap := math.Max(1, c.Capacity)
		capacity[c.ID] = cap
		tariff := math.Max(0, c.Tariff)
		weight := c.LengthKm * (1 + tariff*4) / math.Max(8, cap)
		graph[c.From] = append(graph[c.From], tradeEdge{ID: c.ID, From: c.From, To: c.To, Weight: weight, Capacity: cap})
		graph[c.To] = append(graph[c.To], tradeEdge{ID: c.ID, From: c.To, To: c.From, Weight: weight, Capacity: cap})
	}

	scale := 1 + p.TradeMod*0.01
	if p.TradeMod < 0 {
		scale = math.Max(0.4, 1+p.TradeMod*0.02)
	}

	demands := make([]float64, 0, len(p.Hubs)*(len(p.Hubs)-1)/2)
	edgeFlow := make(map[string]float64, len(p.Corridors))
	throughput := make(map[string]float64, len(p.Hubs))
	for i := 0; i < len(p.Hubs); i++ {
		for j := i + 1; j < len(p.Hubs); j++ {
			a, b := p.Hubs[i], p.Hubs[j]
			raw := math.Sqrt(a.BasePop*b.BasePop) / 90
			affinity := 0.6 + (wealth[a.ID]+wealth[b.ID])/200
			demand := raw * affinity * scale
			edges, ok := shortestPath(graph, a.ID, b.ID)
			if !ok {
				continue
			}
			demands = append(demands, demand)
			for _, id := range edges {
				edgeFlow[id] += demand
			}
			throughput[a.ID] += demand
			throughput[b.ID] += demand
		}
	}

	sort.Sort(sort.Reverse(sort.Float64Slice(demands)))
	tradeVolume := 0.0
	for i := 0; i < len(demands) && i < 18; i++ {
		tradeVolume += demands[i]
	}

	maxUtil := 0.0
	for _, c := range p.Corridors {
		util := edgeFlow[c.ID] / capacity[c.ID]
		if util > maxUtil {
			maxUtil = util
		}
	}

	return TradeResponse{
		TradeVolume:    tradeRound(tradeVolume),
		MaxUtilization: tradeRound(maxUtil),
		EdgeFlows:      edgeFlow,
		HubThroughput:  throughput,
		Engine:         "go",
	}
}

func shortestPath(graph map[string][]tradeEdge, source, target string) ([]string, bool) {
	if source == target {
		return nil, true
	}
	dist := map[string]float64{source: 0}
	prevNode := map[string]string{}
	prevEdge := map[string]string{}
	visited := map[string]bool{}
	queue := []string{source}
	for len(queue) > 0 {
		bestIdx := 0
		best := math.Inf(1)
		for i, n := range queue {
			if d, ok := dist[n]; ok && d < best {
				best = d
				bestIdx = i
			}
		}
		cur := queue[bestIdx]
		queue = append(queue[:bestIdx], queue[bestIdx+1:]...)
		if visited[cur] {
			continue
		}
		visited[cur] = true
		if cur == target {
			break
		}
		for _, e := range graph[cur] {
			if visited[e.To] {
				continue
			}
			nd := dist[cur] + e.Weight
			if old, ok := dist[e.To]; !ok || nd < old-1e-12 {
				dist[e.To] = nd
				prevNode[e.To] = cur
				prevEdge[e.To] = e.ID
				found := false
				for _, q := range queue {
					if q == e.To {
						found = true
						break
					}
				}
				if !found {
					queue = append(queue, e.To)
				}
			}
		}
	}
	if _, ok := dist[target]; !ok {
		return nil, false
	}
	edges := []string{}
	node := target
	for node != source {
		prev, ok := prevNode[node]
		if !ok {
			return nil, false
		}
		edges = append([]string{prevEdge[node]}, edges...)
		node = prev
	}
	return edges, true
}

func tradeRound(v float64) float64 {
	return math.Round(v*10000) / 10000
}
