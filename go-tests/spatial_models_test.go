package engine_test

import (
	"math"
	"reflect"
	"testing"

	engine "chronicle-atlas/api/go"
)

func TestSinkhornMatchesMarginals(t *testing.T) {
	supply := []float64{0.2, 0.3, 0.5}
	demand := []float64{0.5, 0.25, 0.25}
	cost := [][]float64{
		{0, 1, 2},
		{1, 0, 1},
		{2, 1, 0},
	}
	res := engine.SinkhornKnopp(supply, demand, cost, 0.6, 1000)
	for i := range supply {
		row := 0.0
		for j := range demand {
			row += res.Transport[i][j]
		}
		if math.Abs(row-supply[i]) > 1e-5 {
			t.Fatalf("row %d marginal %v, want %v", i, row, supply[i])
		}
	}
	for j := range demand {
		col := 0.0
		for i := range supply {
			col += res.Transport[i][j]
		}
		if math.Abs(col-demand[j]) > 1e-5 {
			t.Fatalf("column %d marginal %v, want %v", j, col, demand[j])
		}
	}
	if res.Cost <= 0 || res.Imbalance > 1e-6 {
		t.Fatalf("unexpected sinkhorn summary: %+v", res)
	}
}

func TestGomoryHuReproducesPairwiseMinCuts(t *testing.T) {
	nodes := []string{"A", "B", "C", "D"}
	links := []engine.WeightedLink{
		{From: "A", To: "B", Capacity: 2},
		{From: "B", To: "C", Capacity: 3},
		{From: "C", To: "A", Capacity: 4},
		{From: "C", To: "D", Capacity: 5},
		{From: "D", To: "A", Capacity: 1},
	}
	tree, minCuts := engine.GomoryHu(nodes, links)
	if len(tree) != len(nodes)-1 {
		t.Fatalf("expected %d tree edges, got %d", len(nodes)-1, len(tree))
	}
	for _, a := range nodes {
		for _, b := range nodes {
			if a == b {
				continue
			}
			direct, _ := engine.EdmondsKarpGo(nodes, links, a, b)
			if math.Abs(minCuts[a][b]-direct) > 1e-9 {
				t.Fatalf("mincut(%s,%s) tree %v vs direct %v", a, b, minCuts[a][b], direct)
			}
		}
	}
}

func TestFiedlerCompleteAndDisconnected(t *testing.T) {
	complete := [][]float64{
		{0, 1, 1, 1},
		{1, 0, 1, 1},
		{1, 1, 0, 1},
		{1, 1, 1, 0},
	}
	if got, _ := engine.FiedlerValue(complete); math.Abs(got-4.0/3.0) > 1e-6 {
		t.Fatalf("K4 fiedler = %v, want %v", got, 4.0/3.0)
	}
	split := [][]float64{
		{0, 1, 0, 0},
		{1, 0, 0, 0},
		{0, 0, 0, 1},
		{0, 0, 1, 0},
	}
	if got, _ := engine.FiedlerValue(split); got > 1e-6 {
		t.Fatalf("disconnected fiedler = %v, want 0", got)
	}
}

func TestKatzCompleteAndStar(t *testing.T) {
	complete := [][]float64{
		{0, 1, 1, 1},
		{1, 0, 1, 1},
		{1, 1, 0, 1},
		{1, 1, 1, 0},
	}
	katz, _, lambda := engine.KatzCentrality(complete, 0.5, 120)
	for _, x := range katz {
		if math.Abs(x-0.25) > 1e-6 {
			t.Fatalf("complete graph katz = %v, want 0.25", x)
		}
	}
	if lambda <= 0 {
		t.Fatal("expected a positive spectral radius")
	}
	star := [][]float64{
		{0, 1, 1, 1},
		{1, 0, 0, 0},
		{1, 0, 0, 0},
		{1, 0, 0, 0},
	}
	starKatz, _, _ := engine.KatzCentrality(star, 0.5, 120)
	if starKatz[0] <= starKatz[1] {
		t.Fatalf("star centre %v should exceed leaf %v", starKatz[0], starKatz[1])
	}
}

func TestRk4MatchesAnalyticDecay(t *testing.T) {
	state := []float64{1, 1}
	system := func(s []float64) []float64 { return []float64{-s[0], -2 * s[1]} }
	for i := 0; i < 100; i++ {
		state = engine.Rk4StepGo(system, state, 0.01)
	}
	if math.Abs(state[0]-math.Exp(-1)) > 1e-5 || math.Abs(state[1]-math.Exp(-2)) > 1e-5 {
		t.Fatalf("rk4 final %v, want [%v %v]", state, math.Exp(-1), math.Exp(-2))
	}
}

func TestArmsRaceStabilityFlag(t *testing.T) {
	stable := engine.ArmsRaceRK4(engine.ArmsRaceParams{A: 0.1, B: 0.1, M: 0.5, N: 0.5}, [2]float64{1, 1}, 0.05, 20)
	if !stable.Stable {
		t.Fatal("expected a stable arms race")
	}
	unstable := engine.ArmsRaceRK4(engine.ArmsRaceParams{A: 1, B: 1, M: 0.2, N: 0.2}, [2]float64{1, 1}, 0.05, 20)
	if unstable.Stable {
		t.Fatal("expected runaway escalation")
	}
}

func TestMoransIClusteredAndCheckerboard(t *testing.T) {
	points := []engine.Point{
		{Lon: 77, Lat: 28}, {Lon: 78, Lat: 28}, {Lon: 79, Lat: 28},
		{Lon: 80, Lat: 28}, {Lon: 81, Lat: 28}, {Lon: 82, Lat: 28},
	}
	clustered, _, _ := engine.MoransI([]float64{1, 1, 1, 2, 2, 2}, points, 150)
	if clustered <= 0 {
		t.Fatalf("clustered Moran I = %v, want positive", clustered)
	}
	checker, _, _ := engine.MoransI([]float64{1, 2, 1, 2, 1, 2}, points, 150)
	if checker >= 0 {
		t.Fatalf("checkerboard Moran I = %v, want negative", checker)
	}
}

func TestHuffRowsSumToOne(t *testing.T) {
	origins := []engine.Point{{Lon: 77, Lat: 28}, {Lon: 72, Lat: 19}}
	hubs := []engine.Point{{Lon: 77, Lat: 28}, {Lon: 88, Lat: 22}, {Lon: 72, Lat: 19}}
	matrix := engine.HuffProbabilities(origins, hubs, []float64{10, 5, 8}, 1, 1.5)
	for _, row := range matrix {
		sum := 0.0
		for _, x := range row {
			sum += x
		}
		if math.Abs(sum-1) > 1e-12 {
			t.Fatalf("huff row sums to %v", sum)
		}
	}
	if matrix[0][0] <= matrix[0][1] {
		t.Fatal("near hub should capture more than a far one")
	}
}

func TestCournotSymmetricAndTolled(t *testing.T) {
	free := engine.CournotBertrand(engine.CournotParams{
		Intercept: 100, Slope: 1, Costs: [2]float64{20, 20}, Distances: [2]float64{100, 100},
	})
	if math.Abs(free.Quantities[0]-free.Quantities[1]) > 1e-9 {
		t.Fatalf("expected symmetric quantities, got %v", free.Quantities)
	}
	taxed := engine.CournotBertrand(engine.CournotParams{
		Intercept: 100, Slope: 1, Costs: [2]float64{20, 20}, Tolls: [2]float64{0.1, 0.1}, Distances: [2]float64{100, 100},
	})
	if taxed.Price <= free.Price {
		t.Fatalf("toll should raise price: %v vs %v", taxed.Price, free.Price)
	}
	if taxed.TariffRevenue <= 0 {
		t.Fatal("expected positive tariff revenue")
	}
}

func TestPercolationBounds(t *testing.T) {
	nodes := 6
	empty := engine.PercolationThreshold(nodes, nil, 10, 1, 0.5)
	if empty.Pc != 1 {
		t.Fatalf("empty graph pc = %v, want 1", empty.Pc)
	}
	chain := []engine.SimpleEdge{{A: 0, B: 1}, {A: 1, B: 2}, {A: 2, B: 3}, {A: 3, B: 4}, {A: 4, B: 5}}
	complete := []engine.SimpleEdge{}
	for i := 0; i < nodes; i++ {
		for j := i + 1; j < nodes; j++ {
			complete = append(complete, engine.SimpleEdge{A: i, B: j})
		}
	}
	sparse := engine.PercolationThreshold(nodes, chain, 30, 5, 0.5)
	dense := engine.PercolationThreshold(nodes, complete, 30, 5, 0.5)
	if dense.Pc > sparse.Pc {
		t.Fatalf("dense network should be at least as resilient: dense %v, sparse %v", dense.Pc, sparse.Pc)
	}
	if !reflect.DeepEqual(sparse, engine.PercolationThreshold(nodes, chain, 30, 5, 0.5)) {
		t.Fatal("percolation must be deterministic")
	}
}

func TestAStarMatchesDijkstra(t *testing.T) {
	graph := map[string][]engine.TimeLink{
		"a": {{To: "b", Hours: 1}, {To: "c", Hours: 4}},
		"b": {{To: "a", Hours: 1}, {To: "c", Hours: 1}},
		"c": {{To: "a", Hours: 4}, {To: "b", Hours: 1}},
	}
	dist := engine.DijkstraTimesGo(graph, "a")
	_, zeroCost, found := engine.AStarGo(graph, "a", "c", func(string) float64 { return 0 })
	if !found || math.Abs(zeroCost-dist["c"]) > 1e-9 {
		t.Fatalf("A* cost %v, Dijkstra %v", zeroCost, dist["c"])
	}
	heuristic := func(node string) float64 {
		if node == "c" {
			return 0
		}
		if node == "b" {
			return 1
		}
		return 2
	}
	_, hCost, _ := engine.AStarGo(graph, "a", "c", heuristic)
	if math.Abs(hCost-dist["c"]) > 1e-9 {
		t.Fatalf("A* with heuristic %v, Dijkstra %v", hCost, dist["c"])
	}
}

func TestSeasonalGraphSlowsRiversInFailure(t *testing.T) {
	hubs := []engine.TradeHub{
		{ID: "a", Lon: 80, Lat: 25, BasePop: 100, Wealth: 50},
		{ID: "b", Lon: 85, Lat: 25, BasePop: 100, Wealth: 50},
	}
	corridors := []engine.TradeCorridor{{ID: "river", From: "a", To: "b", Mode: "river", LengthKm: 400, Capacity: 50}}
	normal := engine.SeasonalGraph(hubs, corridors, "normal")
	failure := engine.SeasonalGraph(hubs, corridors, "failure")
	if failure["a"][0].Hours <= normal["a"][0].Hours {
		t.Fatalf("monsoon failure should slow the river: %v vs %v", failure["a"][0].Hours, normal["a"][0].Hours)
	}
}
