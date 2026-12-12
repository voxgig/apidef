package apidef

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestAncestorSource(t *testing.T) {
	data, err := os.ReadFile("../ts/test/ancestor-relations.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Entity, Model map[string]any
		Relations     string
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	for _, row := range cases {
		before, _ := json.Marshal(row.Entity)
		model, source := entityAncestorSource(row.Entity)
		if !reflect.DeepEqual(model, row.Model) || source != row.Relations {
			t.Fatalf("ancestor source: model=%#v source=%q", model, source)
		}
		after, _ := json.Marshal(row.Entity)
		if string(before) != string(after) {
			t.Fatal("builder mutated model")
		}
	}
}

func TestInferredAncestorTargets(t *testing.T) {
	data, err := os.ReadFile("../ts/test/ancestor-targets.json")
	if err != nil {
		t.Fatal(err)
	}
	var row struct {
		Entities []string
		Cases    []struct {
			Entity   string
			Paths    []string
			Expected [][]ModelRelationLink
		}
	}
	if err := json.Unmarshal(data, &row); err != nil {
		t.Fatal(err)
	}
	for _, item := range row.Cases {
		actual, _ := json.Marshal(pathChains(item.Entity, relationSet(row.Entities), relationPaths(item.Paths)))
		expected, _ := json.Marshal(item.Expected)
		if string(actual) != string(expected) {
			t.Fatalf("%s: %s, want %s", item.Entity, actual, expected)
		}
	}
}
