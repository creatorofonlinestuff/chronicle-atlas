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

func TestMaxFlowEqualsMinCut(t *testing.T) {
	res := engine.SolveHydro(diamondNetwork())
	if math.Abs(res.MinCutValue-res.MaxFlow) > 1e-6 {
		t.Fatalf("max-flow/min-cut theorem violated: flow %v, cut %v", res.MaxFlow, res.MinCutValue)
	}
	if len(res.MinCutEdges) == 0 {
		t.Fatal("expected at least one min-cut edge")
	}
}

func TestMuskingumWeightsSumToOne(t *testing.T) {
	inflow := []float64{1, 2, 3, 2, 1}
	_, coef := engine.MuskingumRoute(inflow, 6, 0.2, 1)
	if math.Abs(coef.C0+coef.C1+coef.C2-1) > 1e-12 {
		t.Fatalf("routing weights must sum to 1, got %v", coef.C0+coef.C1+coef.C2)
	}
}

func TestMuskingumAttenuatesPeakAndConverges(t *testing.T) {
	inflow := make([]float64, 24)
	for i := range inflow {
		inflow[i] = 10 + 8*math.Sin(math.Pi*float64(i)/23)
	}
	outflow, _ := engine.MuskingumRoute(inflow, 6, 0.2, 1)
	if len(outflow) != len(inflow) {
		t.Fatal("outflow hydrograph must match inflow length")
	}
	peakIn, peakOut := 0.0, 0.0
	for i := range inflow {
		if inflow[i] > peakIn {
			peakIn = inflow[i]
		}
		if outflow[i] > peakOut {
			peakOut = outflow[i]
		}
	}
	if peakOut > peakIn+1e-9 {
		t.Fatalf("Muskingum must attenuate the peak: in %v, out %v", peakIn, peakOut)
	}
	constant := make([]float64, 40)
	for i := range constant {
		constant[i] = 5
	}
	steady, _ := engine.MuskingumRoute(constant, 6, 0.2, 1)
	if math.Abs(steady[len(steady)-1]-5) > 0.01 {
		t.Fatalf("constant inflow should converge to 5, got %v", steady[len(steady)-1])
	}
}

func TestStrahlerOrders(t *testing.T) {
	if got := engine.StrahlerOrder([][2]string{{"a", "b"}, {"b", "c"}}, "a"); got != 1 {
		t.Fatalf("chain should be order 1, got %d", got)
	}
	if got := engine.StrahlerOrder([][2]string{{"hub", "x"}, {"hub", "y"}, {"hub", "z"}}, "hub"); got != 2 {
		t.Fatalf("star should be order 2, got %d", got)
	}
	binary := [][2]string{
		{"root", "a"}, {"root", "b"},
		{"a", "a1"}, {"a", "a2"},
		{"b", "b1"}, {"b", "b2"},
	}
	if got := engine.StrahlerOrder(binary, "root"); got != 3 {
		t.Fatalf("binary tree should be order 3, got %d", got)
	}
}

func TestSolveHydroIncludesMuskingumRouting(t *testing.T) {
	res := engine.SolveHydro(diamondNetwork())
	if math.Abs(res.Muskingum.C0+res.Muskingum.C1+res.Muskingum.C2-1) > 1e-12 {
		t.Fatal("response routing weights must sum to 1")
	}
	if res.Muskingum.PeakOut > res.Muskingum.PeakIn+1e-9 {
		t.Fatal("routed peak must not exceed inflow peak")
	}
	if res.Muskingum.StrahlerOrder < 1 {
		t.Fatal("expected a positive Strahler order")
	}
}
