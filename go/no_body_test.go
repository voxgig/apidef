/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"path/filepath"
	"testing"
)

// Mirrors ts/test/no-body.test.ts.

// Resolved before the test moves to its project folder.
var noBodyBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "no-body"))

const noBodyPoints = `{` +
	`"DELETE /v1/things/{id}":false,` +
	`"GET /v1/things/{id}":false,` +
	`"POST /v1/things":false,` +
	`"POST /v1/things/{id}/rename":false,` +
	`"POST /v1/things/{id}/secrets":true}`

func TestNoBodyPointSaysSo(t *testing.T) {
	folder := t.TempDir()
	inProject(t, folder)
	if err := writeGuideEntry(folder, "", ""); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "no-body", "def": "no-body-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": noBodyBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	ent, _ := entities["thing"].(map[string]any)
	ops, _ := ent["op"].(map[string]any)
	got := map[string]any{}
	for _, ov := range ops {
		op, _ := ov.(map[string]any)
		points, _ := op["points"].([]any)
		for _, pv := range points {
			point, _ := pv.(map[string]any)
			got[safeStr(point["m"])+" "+safeStr(point["o"])] = point["nb"] == true
		}
	}
	wantJSON(t, "thing", got, noBodyPoints)
}
