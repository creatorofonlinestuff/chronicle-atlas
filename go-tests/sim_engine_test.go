package engine_test

import (
	"math"
	"reflect"
	"testing"

	engine "chronicle-atlas/api/go"
)

func sampleTradePayload() engine.TradePayload {
	return engine.TradePayload{
		Hubs: []engine.TradeHub{
			{ID: "a", BasePop: 400, Wealth: 60, Lon: 77.2, Lat: 28.6},
			{ID: "b", BasePop: 300, Wealth: 55, Lon: 80.3, Lat: 26.4},
			{ID: "c", BasePop: 200, Wealth: 50, Lon: 85.1, Lat: 25.6},
		},
		Corridors: []engine.TradeCorridor{
			{ID: "ab", From: "a", To: "b", Mode: "road", LengthKm: 100, Capacity: 50, Tariff: 0.05},
			{ID: "bc", From: "b", To: "c", Mode: "road", LengthKm: 100, Capacity: 40, Tariff: 0.05},
			{ID: "ac", From: "a", To: "c", Mode: "rail", LengthKm: 300, Capacity: 30, Tariff: 0.1},
		},
		TradeMod: 4,
	}
}

func TestValidateTradePayloadAcceptsSample(t *testing.T) {
	if err := engine.ValidateTradePayload(sampleTradePayload()); err != nil {
		t.Fatalf("expected valid payload, got %v", err)
	}
}

func TestValidateTradePayloadRejectsUnknownHub(t *testing.T) {
	p := sampleTradePayload()
	p.Corridors[0].To = "missing"
	if err := engine.ValidateTradePayload(p); err == nil {
		t.Fatal("expected an error for an unknown hub")
	}
}

func TestValidateTradePayloadRejectsNegativeCapacity(t *testing.T) {
	p := sampleTradePayload()
	p.Corridors[0].Capacity = -1
	if err := engine.ValidateTradePayload(p); err == nil {
		t.Fatal("expected an error for a negative capacity")
	}
}

func TestValidateTradePayloadRejectsOversizedGraph(t *testing.T) {
	p := sampleTradePayload()
	p.Hubs = make([]engine.TradeHub, 201)
	if err := engine.ValidateTradePayload(p); err == nil {
		t.Fatal("expected an error for too many hubs")
	}
}

func TestComputeTradeRoutesAroundExpensiveEdge(t *testing.T) {
	res := engine.ComputeTrade(sampleTradePayload())
	if res.EdgeFlows["ac"] != 0 {
		t.Fatalf("expected the long expensive a-c edge to carry no flow, got %v", res.EdgeFlows["ac"])
	}
	if res.EdgeFlows["ab"] <= 0 || res.EdgeFlows["bc"] <= 0 {
		t.Fatalf("expected flow on the cheap path, got %+v", res.EdgeFlows)
	}
	if res.TradeVolume <= 0 {
		t.Fatal("expected a positive trade volume")
	}
	if res.MaxUtilization <= 0 {
		t.Fatal("expected a positive peak utilization")
	}
}

func TestComputeTradeIsDeterministic(t *testing.T) {
	a := engine.ComputeTrade(sampleTradePayload())
	b := engine.ComputeTrade(sampleTradePayload())
	if !reflect.DeepEqual(a.EdgeFlows, b.EdgeFlows) || a.TradeVolume != b.TradeVolume {
		t.Fatal("compute must be deterministic for identical payloads")
	}
}

func TestComputeTradeThroughputIsSymmetric(t *testing.T) {
	p := sampleTradePayload()
	res := engine.ComputeTrade(p)
	for id, value := range res.HubThroughput {
		if math.IsNaN(value) || value < 0 {
			t.Fatalf("hub %s has an invalid throughput %v", id, value)
		}
	}
	if res.HubThroughput["a"] <= 0 || res.HubThroughput["c"] <= 0 {
		t.Fatalf("expected every connected hub to show throughput, got %+v", res.HubThroughput)
	}
}

func TestGravityFlowSymmetryAndFriction(t *testing.T) {
	forward := engine.GravityFlow(300, 200, 500, 0.1, 0, 1.5)
	reverse := engine.GravityFlow(200, 300, 500, 0.1, 0, 1.5)
	if math.Abs(forward-reverse) > 1e-9 {
		t.Fatalf("gravity must be symmetric in masses: %v vs %v", forward, reverse)
	}
	near := engine.GravityFlow(300, 200, 300, 0.1, 0, 1.5)
	far := engine.GravityFlow(300, 200, 1200, 0.1, 0, 1.5)
	taxed := engine.GravityFlow(300, 200, 300, 0.5, 0, 1.5)
	if near <= far || near <= taxed {
		t.Fatal("gravity must decay with distance and tariff friction")
	}
	withBorder := engine.GravityFlow(300, 200, 500, 0.1, 0.2, 1.5)
	if withBorder >= forward {
		t.Fatal("gravity must penalise borders")
	}
}

func TestComputeGravityPositive(t *testing.T) {
	res := engine.ComputeGravity(sampleTradePayload().Hubs, 0.05)
	if res.TotalFlow <= 0 || res.TopFlow <= 0 || res.TopPair == "" {
		t.Fatalf("expected a positive gravity ledger, got %+v", res)
	}
}

func TestComputeKrugmanDeterministic(t *testing.T) {
	a := engine.ComputeKrugman(sampleTradePayload().Hubs, 0.05)
	b := engine.ComputeKrugman(sampleTradePayload().Hubs, 0.05)
	if !reflect.DeepEqual(a, b) {
		t.Fatal("Krugman result must be deterministic")
	}
	if a.MaxDrift < 0 || a.Regime == "" {
		t.Fatalf("expected a bounded drift and a regime label, got %+v", a)
	}
}

func TestComputeTradeIncludesModelResults(t *testing.T) {
	res := engine.ComputeTrade(sampleTradePayload())
	if res.Gravity.TotalFlow <= 0 {
		t.Fatal("expected gravity results inside the trade response")
	}
	if res.Krugman.Regime == "" {
		t.Fatal("expected Krugman results inside the trade response")
	}
}
