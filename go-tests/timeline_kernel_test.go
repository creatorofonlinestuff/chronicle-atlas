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
	MultiShockwave struct {
		Sources []struct {
			Seeds       []string `json:"seeds"`
			Impulse     float64  `json:"impulse"`
			Attenuation float64  `json:"attenuation"`
			DelayYears  float64  `json:"delayYears"`
		} `json:"sources"`
		Attenuation float64 `json:"attenuation"`
		Tolerance   float64 `json:"tolerance"`
		Expected    []struct {
			ID            string    `json:"id"`
			Contributions []float64 `json:"contributions"`
			Amplitude     float64   `json:"amplitude"`
			Primary       int       `json:"primary"`
			Secondary     []int     `json:"secondary"`
			Path          []string  `json:"path"`
		} `json:"expected"`
	} `json:"multi_shockwave"`
	TradeFlow struct {
		Nodes []string `json:"nodes"`
		Edges []struct {
			From string `json:"from"`
			To   string `json:"to"`
			Type string `json:"type"`
		} `json:"edges"`
		Capacity                   map[string]float64 `json:"capacity"`
		From                       string             `json:"from"`
		To                         string             `json:"to"`
		Tolerance                  float64            `json:"tolerance"`
		ExpectedMaxFlow            float64            `json:"expected_max_flow"`
		ExpectedMinCutCapacity     float64            `json:"expected_min_cut_capacity"`
		ExpectedMinCutKeys         []string           `json:"expected_min_cut_keys"`
		ExpectedBottleneckCapacity float64            `json:"expected_bottleneck_capacity"`
		ExpectedImpacts            map[string]float64 `json:"expected_impacts"`
	} `json:"trade_flow"`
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

func combineAmplitudes(values []float64) float64 {
	remaining := 1.0
	for _, value := range values {
		clamped := 0.0
		if !math.IsNaN(value) && !math.IsInf(value, 0) {
			clamped = math.Min(1, math.Max(0, value))
		}
		remaining *= 1 - clamped
	}
	return 1 - remaining
}

type shockSource struct {
	seeds       []int
	impulse     float64
	attenuation float64
	delayYears  float64
}

type multiShockArrival struct {
	id            int
	year          float64
	amplitude     float64
	contributions []float64
	path          []int
	primary       int
	secondary     []int
}

func propagateMultiShockwave(years []float64, edges []shockEdge, sources []shockSource, attenuation float64) []multiShockArrival {
	contributions := make([][]float64, len(years))
	for node := range contributions {
		contributions[node] = make([]float64, len(sources))
	}
	paths := make([][][]int, len(sources))
	for source := range paths {
		paths[source] = make([][]int, len(years))
	}
	for sourceIndex, source := range sources {
		lambda := attenuation
		if source.attenuation != 0 {
			lambda = source.attenuation
		}
		delay := math.Max(0, source.delayYears)
		factor := math.Exp(-lambda * delay)
		for _, arrival := range propagateShockwave(years, edges, source.seeds, source.impulse, lambda) {
			scaled := arrival.amplitude * factor
			if math.IsNaN(scaled) || math.IsInf(scaled, 0) || scaled <= 1e-9 {
				continue
			}
			contributions[arrival.id][sourceIndex] = scaled
			paths[sourceIndex][arrival.id] = arrival.path
		}
	}
	out := []multiShockArrival{}
	for node, values := range contributions {
		any := false
		for _, value := range values {
			if value > 1e-9 {
				any = true
			}
		}
		if !any {
			continue
		}
		primary := 0
		for index, value := range values {
			if value <= 1e-9 {
				continue
			}
			if values[primary] <= 1e-9 || value > values[primary]+1e-12 {
				primary = index
			}
		}
		secondary := []int{}
		for index, value := range values {
			if index != primary && value > 1e-9 {
				secondary = append(secondary, index)
			}
		}
		sort.Slice(secondary, func(i, j int) bool {
			if values[secondary[i]] != values[secondary[j]] {
				return values[secondary[i]] > values[secondary[j]]
			}
			return secondary[i] < secondary[j]
		})
		path := paths[primary][node]
		if path == nil {
			path = []int{node}
		}
		out = append(out, multiShockArrival{
			id:            node,
			year:          years[node],
			amplitude:     combineAmplitudes(values),
			contributions: append([]float64{}, values...),
			path:          path,
			primary:       primary,
			secondary:     secondary,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].year != out[j].year {
			return out[i].year < out[j].year
		}
		return out[i].id < out[j].id
	})
	return out
}

type flowEdge struct {
	to, rev  int
	capacity float64
}

type capacityEdge struct {
	from, to int
	capacity float64
}

func dinicMaxFlow(nodeCount int, edges []capacityEdge, source, sink int) (float64, []int) {
	graph := make([][]flowEdge, nodeCount)
	for _, edge := range edges {
		graph[edge.from] = append(graph[edge.from], flowEdge{to: edge.to, rev: len(graph[edge.to]), capacity: edge.capacity})
		graph[edge.to] = append(graph[edge.to], flowEdge{to: edge.from, rev: len(graph[edge.from]) - 1, capacity: 0})
	}
	flow := 0.0
	for {
		level := make([]int, nodeCount)
		for i := range level {
			level[i] = -1
		}
		level[source] = 0
		queue := []int{source}
		for head := 0; head < len(queue); head++ {
			node := queue[head]
			for _, edge := range graph[node] {
				if edge.capacity > 1e-12 && level[edge.to] < 0 {
					level[edge.to] = level[node] + 1
					queue = append(queue, edge.to)
				}
			}
		}
		if level[sink] < 0 {
			break
		}
		cursor := make([]int, nodeCount)
		var dfs func(node int, pushed float64) float64
		dfs = func(node int, pushed float64) float64 {
			if node == sink {
				return pushed
			}
			for cursor[node] < len(graph[node]) {
				index := cursor[node]
				to := graph[node][index].to
				capacity := graph[node][index].capacity
				rev := graph[node][index].rev
				if capacity > 1e-12 && level[to] == level[node]+1 {
					sent := dfs(to, math.Min(pushed, capacity))
					if sent > 1e-12 {
						graph[node][index].capacity -= sent
						graph[to][rev].capacity += sent
						return sent
					}
				}
				cursor[node]++
			}
			return 0
		}
		for {
			sent := dfs(source, math.Inf(1))
			if sent <= 1e-12 {
				break
			}
			flow += sent
		}
	}
	seen := make([]bool, nodeCount)
	seen[source] = true
	queue := []int{source}
	for head := 0; head < len(queue); head++ {
		node := queue[head]
		for _, edge := range graph[node] {
			if edge.capacity > 1e-12 && !seen[edge.to] {
				seen[edge.to] = true
				queue = append(queue, edge.to)
			}
		}
	}
	minCut := []int{}
	for index, edge := range edges {
		if seen[edge.from] && !seen[edge.to] && edge.capacity > 0 {
			minCut = append(minCut, index)
		}
	}
	return flow, minCut
}

func widestPathCapacity(nodeCount int, edges []capacityEdge, source, sink int) float64 {
	if source == sink {
		return math.Inf(1)
	}
	type neighbor struct {
		to       int
		capacity float64
	}
	adjacency := make([][]neighbor, nodeCount)
	for _, edge := range edges {
		adjacency[edge.from] = append(adjacency[edge.from], neighbor{to: edge.to, capacity: edge.capacity})
		adjacency[edge.to] = append(adjacency[edge.to], neighbor{to: edge.from, capacity: edge.capacity})
	}
	best := make([]float64, nodeCount)
	settled := make([]bool, nodeCount)
	best[source] = math.Inf(1)
	for round := 0; round < nodeCount; round++ {
		current := -1
		for node := 0; node < nodeCount; node++ {
			if settled[node] || best[node] <= 0 {
				continue
			}
			if current < 0 || best[node] > best[current]+1e-12 {
				current = node
			}
		}
		if current < 0 || current == sink {
			break
		}
		settled[current] = true
		for _, next := range adjacency[current] {
			candidate := math.Min(best[current], next.capacity)
			if candidate > best[next.to]+1e-12 {
				best[next.to] = candidate
			}
		}
	}
	return best[sink]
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
	shockIndex := func(name string) int {
		for position, node := range shock.Nodes {
			if node.ID == name {
				return position
			}
		}
		t.Fatalf("unknown shock node %q", name)
		return -1
	}
	multi := fixture.MultiShockwave
	multiSources := make([]shockSource, 0, len(multi.Sources))
	for _, source := range multi.Sources {
		seeds := make([]int, 0, len(source.Seeds))
		for _, seed := range source.Seeds {
			seeds = append(seeds, shockIndex(seed))
		}
		multiSources = append(multiSources, shockSource{
			seeds:       seeds,
			impulse:     source.Impulse,
			attenuation: source.Attenuation,
			delayYears:  source.DelayYears,
		})
	}
	multiByID := map[int]multiShockArrival{}
	for _, arrival := range propagateMultiShockwave(shockYears, shockEdges, multiSources, multi.Attenuation) {
		multiByID[arrival.id] = arrival
	}
	for _, expected := range multi.Expected {
		actual, ok := multiByID[shockIndex(expected.ID)]
		if !ok {
			t.Fatalf("missing multi shock arrival %q", expected.ID)
		}
		if math.Abs(actual.amplitude-expected.Amplitude) > multi.Tolerance {
			t.Fatalf("multi amplitude %q: got %v want %v", expected.ID, actual.amplitude, expected.Amplitude)
		}
		for position, want := range expected.Contributions {
			if math.Abs(actual.contributions[position]-want) > multi.Tolerance {
				t.Fatalf("multi contribution %d for %q: got %v want %v", position, expected.ID, actual.contributions[position], want)
			}
		}
		if actual.primary != expected.Primary {
			t.Fatalf("multi primary %q: got %d want %d", expected.ID, actual.primary, expected.Primary)
		}
		if !slices.Equal(actual.secondary, expected.Secondary) {
			t.Fatalf("multi secondary %q: got %v want %v", expected.ID, actual.secondary, expected.Secondary)
		}
		expectedPath := make([]int, 0, len(expected.Path))
		for _, name := range expected.Path {
			expectedPath = append(expectedPath, shockIndex(name))
		}
		if !slices.Equal(actual.path, expectedPath) {
			t.Fatalf("multi path %q: got %v want %v", expected.ID, actual.path, expectedPath)
		}
	}
	if math.Abs(combineAmplitudes([]float64{0.5, 0.5})-0.75) > 1e-12 {
		t.Fatal("saturating superposition should give 0.75 for two half-strength shocks")
	}

	trade := fixture.TradeFlow
	tradeIndex := func(name string) int {
		for position, node := range trade.Nodes {
			if node == name {
				return position
			}
		}
		t.Fatalf("unknown trade node %q", name)
		return -1
	}
	undirected := make([]capacityEdge, 0, len(trade.Edges))
	for _, edge := range trade.Edges {
		undirected = append(undirected, capacityEdge{
			from:     tradeIndex(edge.From),
			to:       tradeIndex(edge.To),
			capacity: trade.Capacity[edge.Type],
		})
	}
	directed := func(subset []capacityEdge) []capacityEdge {
		out := make([]capacityEdge, 0, len(subset)*2)
		for _, edge := range subset {
			out = append(out, edge)
			out = append(out, capacityEdge{from: edge.to, to: edge.from, capacity: edge.capacity})
		}
		return out
	}
	source, sink := tradeIndex(trade.From), tradeIndex(trade.To)
	tradeFlow, rawCut := dinicMaxFlow(len(trade.Nodes), directed(undirected), source, sink)
	if math.Abs(tradeFlow-trade.ExpectedMaxFlow) > trade.Tolerance {
		t.Fatalf("trade max flow: got %v want %v", tradeFlow, trade.ExpectedMaxFlow)
	}
	cut := map[int]bool{}
	for _, position := range rawCut {
		cut[position/2] = true
	}
	cutCapacity := 0.0
	for position := range cut {
		cutCapacity += undirected[position].capacity
	}
	if math.Abs(cutCapacity-trade.ExpectedMinCutCapacity) > trade.Tolerance {
		t.Fatalf("trade min-cut capacity: got %v want %v", cutCapacity, trade.ExpectedMinCutCapacity)
	}
	key := func(position int) string {
		edge := trade.Edges[position]
		return edge.Type + ":" + trade.Nodes[undirected[position].from] + "->" + trade.Nodes[undirected[position].to]
	}
	cutKeys := []string{}
	for position := range cut {
		cutKeys = append(cutKeys, key(position))
	}
	sort.Strings(cutKeys)
	expectedCutKeys := append([]string{}, trade.ExpectedMinCutKeys...)
	sort.Strings(expectedCutKeys)
	if !slices.Equal(cutKeys, expectedCutKeys) {
		t.Fatalf("trade min-cut edges: got %v want %v", cutKeys, expectedCutKeys)
	}
	if widest := widestPathCapacity(len(trade.Nodes), directed(undirected), source, sink); math.Abs(widest-trade.ExpectedBottleneckCapacity) > trade.Tolerance {
		t.Fatalf("trade bottleneck: got %v want %v", widest, trade.ExpectedBottleneckCapacity)
	}
	for expectedKey, impact := range trade.ExpectedImpacts {
		position := -1
		for candidate := range undirected {
			if key(candidate) == expectedKey {
				position = candidate
				break
			}
		}
		if position < 0 {
			t.Fatalf("unknown expected choke point %q", expectedKey)
		}
		remaining := append(append([]capacityEdge{}, undirected[:position]...), undirected[position+1:]...)
		reduced, _ := dinicMaxFlow(len(trade.Nodes), directed(remaining), source, sink)
		if math.Abs((tradeFlow-reduced)-impact) > trade.Tolerance {
			t.Fatalf("trade impact %q: got %v want %v", expectedKey, tradeFlow-reduced, impact)
		}
	}
}
