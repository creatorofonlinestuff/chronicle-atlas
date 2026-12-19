package engine_test

import (
	"math"
	"testing"

	engine "chronicle-atlas/api/go"
)

func diamondNetwork() engine.HydroNetwork {
	return engine.HydroNetwork{
		Sources: []engine.HydroSource{{ID: "S", Supply: 20}},
		Sinks:   []engine.HydroSink{{ID: "T", Demand: 20}},
		Edges: []engine.HydroEdge{
			{ID: "sa", From: "S", To: "a", Capacity: 10, Kind: "canal"},
			{ID: "sb", From: "S", To: "b", Capacity: 10, Kind: "canal"},
			{ID: "ab", From: "a", To: "b", Capacity: 2, Kind: "rail"},
			{ID: "at", From: "a", To: "T", Capacity: 8, Kind: "river"},
			{ID: "bt", From: "b", To: "T", Capacity: 8, Kind: "river"},
		},
	}
}

func TestSolveHydroDiamondMaxFlow(t *testing.T) {
	res := engine.SolveHydro(diamondNetwork())
	if math.Abs(res.MaxFlow-16) > 1e-6 {
		t.Fatalf("expected max flow 16, got %v", res.MaxFlow)
	}
	if !res.Conserved {
		t.Fatal("expected flow conservation at all transit nodes")
	}
	if len(res.Saturated) == 0 {
		t.Fatal("expected at least one saturated edge")
	}
}

func TestSolveHydroUnmetShare(t *testing.T) {
	res := engine.SolveHydro(diamondNetwork())
	if math.Abs(res.Unmet["T"]-4) > 1e-6 {
		t.Fatalf("expected 4 units unmet, got %v", res.Unmet["T"])
	}
}

func TestSolveHydroZeroDemand(t *testing.T) {
	net := diamondNetwork()
	net.Sinks[0].Demand = 0
	res := engine.SolveHydro(net)
	if res.MaxFlow != 0 {
		t.Fatalf("expected zero flow with zero demand, got %v", res.MaxFlow)
	}
	if !res.Conserved {
		t.Fatal("expected conservation even with zero demand")
	}
}

func TestSolveHydroEdgeSaturation(t *testing.T) {
	net := engine.HydroNetwork{
		Sources: []engine.HydroSource{{ID: "S", Supply: 100}},
		Sinks:   []engine.HydroSink{{ID: "T", Demand: 100}},
		Edges:   []engine.HydroEdge{{ID: "only", From: "S", To: "T", Capacity: 7}},
	}
	res := engine.SolveHydro(net)
	if math.Abs(res.MaxFlow-7) > 1e-6 {
		t.Fatalf("expected the single edge to cap flow at 7, got %v", res.MaxFlow)
	}
	found := false
	for _, id := range res.Saturated {
		if id == "only" {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected edge 'only' to be saturated, got %v", res.Saturated)
	}
}

func TestValidateHydroNetworkRejectsBadCapacity(t *testing.T) {
	net := diamondNetwork()
	net.Edges[0].Capacity = -3
	if err := engine.ValidateHydroNetwork(net); err == nil {
		t.Fatal("expected an error for a negative capacity")
	}
}

func TestValidateHydroNetworkRequiresSourceAndSink(t *testing.T) {
	net := diamondNetwork()
	net.Sources = nil
	if err := engine.ValidateHydroNetwork(net); err == nil {
		t.Fatal("expected an error without a source")
	}
}
