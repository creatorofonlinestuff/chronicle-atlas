package engine_test

import (
	"encoding/json"
	"math"
	"os"
	"slices"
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
