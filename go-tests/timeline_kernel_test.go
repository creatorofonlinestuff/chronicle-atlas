package engine_test

import (
	"encoding/json"
	"math"
	"os"
	"slices"
	"sort"
	"testing"
)

type kernelFixture struct {
	Events               []float64 `json:"events"`
	Range                []float64 `json:"range"`
	ExpectedEventIndices []uint32  `json:"expected_event_indices"`
	Intervals            struct {
		Starts   []float64 `json:"starts"`
		Ends     []float64 `json:"ends"`
		Year     float64   `json:"year"`
		Expected []uint32  `json:"expected"`
	} `json:"intervals"`
	Lanes struct {
		Positions []float64 `json:"positions"`
		MinGap    float64   `json:"min_gap"`
		LaneCount int       `json:"lane_count"`
		Expected  []uint32  `json:"expected"`
	} `json:"lanes"`
	Pi struct {
		Diameter      float64 `json:"diameter"`
		Circumference float64 `json:"circumference"`
		ExpectedRatio float64 `json:"expected_ratio"`
	} `json:"pi"`
	PointInPolygon struct {
		Point           []float64   `json:"point"`
		Outside         []float64   `json:"outside"`
		Ring            [][]float64 `json:"ring"`
		ExpectedInside  bool        `json:"expected_inside"`
		ExpectedOutside bool        `json:"expected_outside"`
	} `json:"point_in_polygon"`
	ElapsedYears struct {
		Pairs    [][]float64 `json:"pairs"`
		Expected []float64   `json:"expected"`
		Invalid  []float64   `json:"invalid"`
	} `json:"elapsed_years"`
	Haversine struct {
		ToleranceKm float64 `json:"tolerance_km"`
		Pairs       []struct {
			From []float64 `json:"from"`
			To   []float64 `json:"to"`
		} `json:"pairs"`
		ExpectedKm []float64 `json:"expected_km"`
	} `json:"haversine"`
	CausalPath struct {
		Nodes []string `json:"nodes"`
		Edges []struct {
			From   string  `json:"from"`
			To     string  `json:"to"`
			Weight float64 `json:"weight"`
		} `json:"edges"`
		From             string   `json:"from"`
		To               string   `json:"to"`
		ExpectedDistance float64  `json:"expected_distance"`
		ExpectedPath     []string `json:"expected_path"`
		Unreachable      struct {
			From string `json:"from"`
			To   string `json:"to"`
		} `json:"unreachable"`
		CycleStart    string   `json:"cycle_start"`
		ExpectedCycle []string `json:"expected_cycle"`
		AcyclicStart  string   `json:"acyclic_start"`
	} `json:"causal_path"`
	Lod struct {
		Year       float64   `json:"year"`
		Bbox       []float64 `json:"bbox"`
		Years      []float64 `json:"years"`
		Lons       []float64 `json:"lons"`
		Lats       []float64 `json:"lats"`
		Importance []uint8   `json:"importance"`
		Queries    []struct {
			Zoom     float64  `json:"zoom"`
			Expected []uint32 `json:"expected"`
		} `json:"queries"`
	} `json:"lod"`
	Counterfactual struct {
		Nodes []string `json:"nodes"`
		Edges []struct {
			From   string  `json:"from"`
			To     string  `json:"to"`
			Weight float64 `json:"weight"`
		} `json:"edges"`
		Origin                  string   `json:"origin"`
		Severed                 struct {
			From string `json:"from"`
			To   string `json:"to"`
		} `json:"severed"`
		ExpectedReachableBefore []string `json:"expected_reachable_before"`
		ExpectedReachableAfter  []string `json:"expected_reachable_after"`
		ExpectedCriticality     int      `json:"expected_criticality"`
		NonCritical             struct {
			From string `json:"from"`
			To   string `json:"to"`
		} `json:"non_critical"`
	} `json:"counterfactual"`
	Shockwave struct {
		Nodes []struct {
			ID   string  `json:"id"`
			Year float64 `json:"year"`
		} `json:"nodes"`
		Edges []struct {
			From string `json:"from"`
			To   string `json:"to"`
			Type string `json:"type"`
		} `json:"edges"`
		Transmission map[string]float64 `json:"transmission"`
		Seeds        []string           `json:"seeds"`
		Impulse      float64            `json:"impulse"`
		Attenuation  float64            `json:"attenuation"`
		Tolerance    float64            `json:"tolerance"`
		Expected     []struct {
			ID        string   `json:"id"`
			Year      float64  `json:"year"`
			Amplitude float64  `json:"amplitude"`
			Path      []string `json:"path"`
		} `json:"expected"`
	} `json:"shockwave"`
}

func eventsInRange(events []float64, start, end float64) []uint32 {
	lo, hi := start, end
	if lo > hi {
		lo, hi = hi, lo
	}
	out := []uint32{}
	for index, year := range events {
		if year >= lo && year <= hi {
			out = append(out, uint32(index))
		}
	}
	return out
}

func intervalsInRange(starts, ends []float64, year float64) []uint32 {
	out := []uint32{}
	for index := 0; index < len(starts) && index < len(ends); index++ {
		a, b := starts[index], ends[index]
		if a > b {
			a, b = b, a
		}
		if year >= a && year <= b {
			out = append(out, uint32(index))
		}
	}
	return out
}

func clusterLanes(positions []float64, minGap float64, laneCount int) []uint32 {
	lanes := max(1, laneCount)
	ends := make([]float64, lanes)
	for index := range ends {
		ends[index] = math.Inf(-1)
	}
	out := make([]uint32, 0, len(positions))
	for _, position := range positions {
		lane := -1
		for candidate, end := range ends {
			if position-end >= minGap {
				lane = candidate
				break
			}
		}
		if lane < 0 {
			lane = 0
			for candidate := 1; candidate < lanes; candidate++ {
				if ends[candidate] < ends[lane] {
					lane = candidate
				}
			}
		}
		ends[lane] = position
		out = append(out, uint32(lane))
	}
	return out
}

func pointInRing(point []float64, ring [][]float64) bool {
	inside := false
	j := len(ring) - 1
	for i := 0; i < len(ring); i++ {
		xi, yi := ring[i][0], ring[i][1]
		xj, yj := ring[j][0], ring[j][1]
		cond := (yi > point[1]) != (yj > point[1])
		if cond && point[0] < (xj-xi)*(point[1]-yi)/(yj-yi)+xi {
			inside = !inside
		}
		j = i
	}
	return inside
}

func elapsedYears(a, b float64) (float64, bool) {
	if math.IsNaN(a) || math.IsNaN(b) || math.IsInf(a, 0) || math.IsInf(b, 0) || a == 0 || b == 0 {
		return 0, false
	}
	lo, hi := a, b
	if lo > hi {
		lo, hi = hi, lo
	}
	span := hi - lo
	if lo < 0 && hi > 0 {
		span -= 1
	}
	return span, true
}

func haversineKm(from, to []float64) float64 {
	const radius = 6371.0
	rad := func(degrees float64) float64 { return degrees * math.Pi / 180 }
	lat1, lat2 := rad(from[1]), rad(to[1])
	dLat := rad(to[1] - from[1])
	dLon := rad(to[0] - from[0])
	h := math.Pow(math.Sin(dLat/2), 2) + math.Cos(lat1)*math.Cos(lat2)*math.Pow(math.Sin(dLon/2), 2)
	return 2 * radius * math.Asin(math.Min(1, math.Sqrt(h)))
}

type kernelEdge struct {
	from, to int
	weight   float64
}

func weightedShortestPath(nodeCount int, edges []kernelEdge, from, to int) (float64, []int, bool) {
	if from < 0 || to < 0 || from >= nodeCount || to >= nodeCount {
		return 0, nil, false
	}
	usable := make([]kernelEdge, 0, len(edges))
	for _, edge := range edges {
		if edge.from < 0 || edge.to < 0 || edge.from >= nodeCount || edge.to >= nodeCount {
			continue
		}
		if math.IsNaN(edge.weight) || math.IsInf(edge.weight, 0) || edge.weight < 0 {
			return 0, nil, false
		}
		usable = append(usable, edge)
	}
	distance := make([]float64, nodeCount)
	previous := make([]int, nodeCount)
	visited := make([]bool, nodeCount)
	for i := range distance {
		distance[i] = math.Inf(1)
		previous[i] = -1
	}
	distance[from] = 0
	for {
		current := -1
		for id := 0; id < nodeCount; id++ {
			if visited[id] || math.IsInf(distance[id], 1) {
				continue
			}
			if current < 0 || distance[id] < distance[current] || (distance[id] == distance[current] && id < current) {
				current = id
			}
		}
		if current < 0 || current == to {
			break
		}
		visited[current] = true
		for _, edge := range usable {
			if edge.from != current {
				continue
			}
			candidate := distance[current] + edge.weight
			if candidate < distance[edge.to] {
				distance[edge.to] = candidate
				previous[edge.to] = current
			}
		}
	}
	if math.IsInf(distance[to], 1) {
		return 0, nil, false
	}
	path := []int{to}
	for cursor := to; cursor != from; {
		cursor = previous[cursor]
		if cursor < 0 {
			return 0, nil, false
		}
		path = append(path, cursor)
	}
	slices.Reverse(path)
	return distance[to], path, true
}

func causalCycle(nodeCount int, edges []kernelEdge, start int) []int {
	if start < 0 || start >= nodeCount {
		return nil
	}
	usable := make([]kernelEdge, 0, len(edges))
	for _, edge := range edges {
		if edge.from >= 0 && edge.to >= 0 && edge.from < nodeCount && edge.to < nodeCount {
			usable = append(usable, edge)
		}
	}
	onStack := make([]bool, nodeCount)
	done := make([]bool, nodeCount)
	stack := []int{}
	var visit func(int) []int
	visit = func(id int) []int {
		stack = append(stack, id)
		onStack[id] = true
		for _, edge := range usable {
			if edge.from != id {
				continue
			}
			next := edge.to
			if onStack[next] {
				at := 0
				for position, node := range stack {
					if node == next {
						at = position
						break
					}
				}
				cycle := append(append([]int{}, stack[at:]...), next)
				stack = stack[:len(stack)-1]
				onStack[id] = false
				return cycle
			}
			if done[next] {
				continue
			}
			if found := visit(next); found != nil {
				stack = stack[:len(stack)-1]
				onStack[id] = false
				return found
			}
		}
		stack = stack[:len(stack)-1]
		onStack[id] = false
		done[id] = true
		return nil
	}
	return visit(start)
}

func lodImportance(zoom float64) uint8 {
	if math.IsNaN(zoom) || math.IsInf(zoom, 0) {
		return 0
	}
	switch {
	case zoom < 3:
		return 3
	case zoom < 5:
		return 2
	case zoom < 7:
		return 1
	default:
		return 0
	}
}

func lodVisible(years, lons, lats []float64, importance []uint8, year float64, bbox []float64, zoom float64) []uint32 {
	count := len(years)
	for _, length := range []int{len(lons), len(lats), len(importance)} {
		if length < count {
			count = length
		}
	}
	required := lodImportance(zoom)
	loLon, hiLon := bbox[0], bbox[2]
	if loLon > hiLon {
		loLon, hiLon = hiLon, loLon
	}
	loLat, hiLat := bbox[1], bbox[3]
	if loLat > hiLat {
		loLat, hiLat = hiLat, loLat
	}
	out := []uint32{}
	for index := 0; index < count; index++ {
		if importance[index] < required {
			continue
		}
		if years[index] != year {
			continue
		}
		if lons[index] < loLon || lons[index] > hiLon || lats[index] < loLat || lats[index] > hiLat {
			continue
		}
		out = append(out, uint32(index))
	}
	return out
}

func reachableIds(nodeCount int, edges []kernelEdge, origin int) []uint32 {
	if origin < 0 || origin >= nodeCount {
		return []uint32{}
	}
	adjacency := make([][]int, nodeCount)
	for _, edge := range edges {
		if edge.from < 0 || edge.to < 0 || edge.from >= nodeCount || edge.to >= nodeCount {
			continue
		}
		adjacency[edge.from] = append(adjacency[edge.from], edge.to)
		adjacency[edge.to] = append(adjacency[edge.to], edge.from)
	}
	seen := make([]bool, nodeCount)
	seen[origin] = true
	queue := []int{origin}
	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]
		for _, next := range adjacency[current] {
			if !seen[next] {
				seen[next] = true
				queue = append(queue, next)
			}
		}
	}
	out := []uint32{}
	for index := 0; index < nodeCount; index++ {
		if seen[index] {
			out = append(out, uint32(index))
		}
	}
	return out
}

func edgeCriticality(nodeCount int, edges []kernelEdge, from, to int) int {
	if from == to || from < 0 || to < 0 || from >= nodeCount || to >= nodeCount {
		return 0
	}
	kept := make([]kernelEdge, 0, len(edges))
	removed := false
	for _, edge := range edges {
		match := (edge.from == from && edge.to == to) || (edge.from == to && edge.to == from)
		if match && !removed {
			removed = true
			continue
		}
		kept = append(kept, edge)
	}
	if !removed {
		return 0
	}
	left := reachableIds(nodeCount, kept, from)
	right := reachableIds(nodeCount, kept, to)
	for _, node := range right {
		if int(node) == from {
			return 0
		}
	}
	return len(left) * len(right)
}

type shockEdge struct {
	from, to int
	weight   float64
}

type shockArrival struct {
	id        int
	year      float64
	amplitude float64
	path      []int
}

func propagateShockwave(years []float64, edges []shockEdge, seeds []int, impulse, attenuation float64) []shockArrival {
	count := len(years)
	lambda := 0.0
	if !math.IsNaN(attenuation) && !math.IsInf(attenuation, 0) && attenuation > 0 {
		lambda = attenuation
	}
	if math.IsNaN(impulse) || math.IsInf(impulse, 0) {
		impulse = 1
	}
	best := make([]*shockArrival, count)
	for _, seed := range seeds {
		if seed < 0 || seed >= count {
			continue
		}
		if best[seed] == nil || impulse > best[seed].amplitude {
			best[seed] = &shockArrival{id: seed, year: years[seed], amplitude: impulse, path: []int{seed}}
		}
	}
	usable := []shockEdge{}
	for _, edge := range edges {
		if edge.from >= 0 && edge.to >= 0 && edge.from < count && edge.to < count {
			usable = append(usable, edge)
		}
	}
	for round := 0; round < count; round++ {
		changed := false
		for _, edge := range usable {
			source := best[edge.from]
			if source == nil {
				continue
			}
			fromYear, toYear := years[edge.from], years[edge.to]
			if toYear < fromYear {
				continue
			}
			span, ok := elapsedYears(fromYear, toYear)
			if !ok || span < 1 {
				span = 1
			}
			weight := edge.weight
			if math.IsNaN(weight) || math.IsInf(weight, 0) {
				weight = 1
			}
			amplitude := source.amplitude * weight * math.Exp(-lambda*span)
			if math.IsNaN(amplitude) || math.IsInf(amplitude, 0) || amplitude <= 1e-9 {
				continue
			}
			if best[edge.to] != nil && best[edge.to].amplitude >= amplitude-1e-12 {
				continue
			}
			path := append(append([]int{}, source.path...), edge.to)
			best[edge.to] = &shockArrival{id: edge.to, year: toYear, amplitude: amplitude, path: path}
			changed = true
		}
		if !changed {
			break
		}
	}
	arrivals := []shockArrival{}
	for _, arrival := range best {
		if arrival != nil {
			arrivals = append(arrivals, *arrival)
		}
	}
	sort.Slice(arrivals, func(i, j int) bool {
		if arrivals[i].year != arrivals[j].year {
			return arrivals[i].year < arrivals[j].year
		}
		return arrivals[i].id < arrivals[j].id
	})
	return arrivals
}

func TestSharedCrossLanguageFixture(t *testing.T) {
	raw, err := os.ReadFile("../tests/fixtures/timeline_kernel.json")
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var fixture kernelFixture
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatalf("parse fixture: %v", err)
	}
	if got := eventsInRange(fixture.Events, fixture.Range[0], fixture.Range[1]); !slices.Equal(got, fixture.ExpectedEventIndices) {
		t.Fatalf("events: got %v want %v", got, fixture.ExpectedEventIndices)
	}
	if got := intervalsInRange(fixture.Intervals.Starts, fixture.Intervals.Ends, fixture.Intervals.Year); !slices.Equal(got, fixture.Intervals.Expected) {
		t.Fatalf("intervals: got %v want %v", got, fixture.Intervals.Expected)
	}
	if got := clusterLanes(fixture.Lanes.Positions, fixture.Lanes.MinGap, fixture.Lanes.LaneCount); !slices.Equal(got, fixture.Lanes.Expected) {
		t.Fatalf("lanes: got %v want %v", got, fixture.Lanes.Expected)
	}
	if ratio := fixture.Pi.Circumference / fixture.Pi.Diameter; math.Abs(ratio-fixture.Pi.ExpectedRatio) > 1e-12 {
		t.Fatalf("pi ratio: got %v want %v", ratio, fixture.Pi.ExpectedRatio)
	}
	if got := pointInRing(fixture.PointInPolygon.Point, fixture.PointInPolygon.Ring); got != fixture.PointInPolygon.ExpectedInside {
		t.Fatalf("point inside: got %v want %v", got, fixture.PointInPolygon.ExpectedInside)
	}
	if got := pointInRing(fixture.PointInPolygon.Outside, fixture.PointInPolygon.Ring); got != fixture.PointInPolygon.ExpectedOutside {
		t.Fatalf("point outside: got %v want %v", got, fixture.PointInPolygon.ExpectedOutside)
	}
}

func TestSharedKernelExtensions(t *testing.T) {
	raw, err := os.ReadFile("../tests/fixtures/timeline_kernel.json")
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var fixture kernelFixture
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatalf("parse fixture: %v", err)
	}
	for index, pair := range fixture.ElapsedYears.Pairs {
		got, ok := elapsedYears(pair[0], pair[1])
		if !ok || got != fixture.ElapsedYears.Expected[index] {
			t.Fatalf("elapsed years %v: got %v (%v) want %v", pair, got, ok, fixture.ElapsedYears.Expected[index])
		}
	}
	for _, invalid := range fixture.ElapsedYears.Invalid {
		if _, ok := elapsedYears(invalid, 100); ok {
			t.Fatalf("elapsed years accepted invalid year %v", invalid)
		}
		if _, ok := elapsedYears(-100, invalid); ok {
			t.Fatalf("elapsed years accepted invalid year %v", invalid)
		}
	}
	for index, pair := range fixture.Haversine.Pairs {
		want := fixture.Haversine.ExpectedKm[index]
		if got := haversineKm(pair.From, pair.To); math.Abs(got-want) >= fixture.Haversine.ToleranceKm {
			t.Fatalf("haversine %v->%v: got %v want %v", pair.From, pair.To, got, want)
		}
		if got := haversineKm(pair.To, pair.From); math.Abs(got-want) >= fixture.Haversine.ToleranceKm {
			t.Fatalf("haversine %v->%v: got %v want %v", pair.To, pair.From, got, want)
		}
	}
	causal := fixture.CausalPath
	index := func(name string) int {
		for position, node := range causal.Nodes {
			if node == name {
				return position
			}
		}
		t.Fatalf("unknown fixture node %q", name)
		return -1
	}
	edges := make([]kernelEdge, 0, len(causal.Edges))
	for _, edge := range causal.Edges {
		edges = append(edges, kernelEdge{from: index(edge.From), to: index(edge.To), weight: edge.Weight})
	}
	distance, path, ok := weightedShortestPath(len(causal.Nodes), edges, index(causal.From), index(causal.To))
	if !ok {
		t.Fatal("expected a causal path")
	}
	if math.Abs(distance-causal.ExpectedDistance) > 1e-12 {
		t.Fatalf("path distance: got %v want %v", distance, causal.ExpectedDistance)
	}
	pathNames := make([]string, 0, len(path))
	for _, node := range path {
		pathNames = append(pathNames, causal.Nodes[node])
	}
	if !slices.Equal(pathNames, causal.ExpectedPath) {
		t.Fatalf("path: got %v want %v", pathNames, causal.ExpectedPath)
	}
	if _, _, ok := weightedShortestPath(len(causal.Nodes), edges, index(causal.Unreachable.From), index(causal.Unreachable.To)); ok {
		t.Fatal("expected the unreachable pair to have no path")
	}
	cycle := causalCycle(len(causal.Nodes), edges, index(causal.CycleStart))
	cycleNames := make([]string, 0, len(cycle))
	for _, node := range cycle {
		cycleNames = append(cycleNames, causal.Nodes[node])
	}
	if !slices.Equal(cycleNames, causal.ExpectedCycle) {
		t.Fatalf("cycle: got %v want %v", cycleNames, causal.ExpectedCycle)
	}
	if cycle := causalCycle(len(causal.Nodes), edges, index(causal.AcyclicStart)); cycle != nil {
		t.Fatalf("expected no cycle from %q, got %v", causal.AcyclicStart, cycle)
	}
	for _, query := range fixture.Lod.Queries {
		got := lodVisible(fixture.Lod.Years, fixture.Lod.Lons, fixture.Lod.Lats, fixture.Lod.Importance, fixture.Lod.Year, fixture.Lod.Bbox, query.Zoom)
		if !slices.Equal(got, query.Expected) {
			t.Fatalf("lod zoom %v: got %v want %v", query.Zoom, got, query.Expected)
		}
	}
	cf := fixture.Counterfactual
	cfEdges := make([]kernelEdge, 0, len(cf.Edges))
	for _, edge := range cf.Edges {
		cfEdges = append(cfEdges, kernelEdge{from: index(edge.From), to: index(edge.To), weight: edge.Weight})
	}
	nodeIndices := func(names []string) []uint32 {
		out := make([]uint32, 0, len(names))
		for _, name := range names {
			out = append(out, uint32(index(name)))
		}
		return out
	}
	origin := index(cf.Origin)
	if got := reachableIds(len(cf.Nodes), cfEdges, origin); !slices.Equal(got, nodeIndices(cf.ExpectedReachableBefore)) {
		t.Fatalf("reachable before: got %v want %v", got, cf.ExpectedReachableBefore)
	}
	severed := kernelEdge{from: index(cf.Severed.From), to: index(cf.Severed.To)}
	kept := make([]kernelEdge, 0, len(cfEdges))
	for _, edge := range cfEdges {
		if (edge.from == severed.from && edge.to == severed.to) || (edge.from == severed.to && edge.to == severed.from) {
			continue
		}
		kept = append(kept, edge)
	}
	if got := reachableIds(len(cf.Nodes), kept, origin); !slices.Equal(got, nodeIndices(cf.ExpectedReachableAfter)) {
		t.Fatalf("reachable after: got %v want %v", got, cf.ExpectedReachableAfter)
	}
	if got := edgeCriticality(len(cf.Nodes), cfEdges, severed.from, severed.to); got != cf.ExpectedCriticality {
		t.Fatalf("criticality: got %v want %v", got, cf.ExpectedCriticality)
	}
	if got := edgeCriticality(len(cf.Nodes), cfEdges, index(cf.NonCritical.From), index(cf.NonCritical.To)); got != 0 {
		t.Fatalf("non-critical edge: got %v want 0", got)
	}
	shock := fixture.Shockwave
	shockYears := make([]float64, 0, len(shock.Nodes))
	for _, node := range shock.Nodes {
		shockYears = append(shockYears, node.Year)
	}
	shockEdges := make([]shockEdge, 0, len(shock.Edges))
	for _, edge := range shock.Edges {
		shockEdges = append(shockEdges, shockEdge{
			from:   index(edge.From),
			to:     index(edge.To),
			weight: shock.Transmission[edge.Type],
		})
	}
	shockSeeds := make([]int, 0, len(shock.Seeds))
	for _, seed := range shock.Seeds {
		shockSeeds = append(shockSeeds, index(seed))
	}
	arrivals := propagateShockwave(shockYears, shockEdges, shockSeeds, shock.Impulse, shock.Attenuation)
	byID := map[int]shockArrival{}
	for _, arrival := range arrivals {
		byID[arrival.id] = arrival
	}
	for _, expected := range shock.Expected {
		id := index(expected.ID)
		actual, ok := byID[id]
		if !ok {
			t.Fatalf("missing shock arrival %q", expected.ID)
		}
		if math.Abs(actual.amplitude-expected.Amplitude) > shock.Tolerance {
			t.Fatalf("shock amplitude %q: got %v want %v", expected.ID, actual.amplitude, expected.Amplitude)
		}
		if actual.year != expected.Year {
			t.Fatalf("shock year %q: got %v want %v", expected.ID, actual.year, expected.Year)
		}
		expectedPath := make([]int, 0, len(expected.Path))
		for _, name := range expected.Path {
			expectedPath = append(expectedPath, index(name))
		}
		if !slices.Equal(actual.path, expectedPath) {
			t.Fatalf("shock path %q: got %v want %v", expected.ID, actual.path, expectedPath)
		}
	}
}
