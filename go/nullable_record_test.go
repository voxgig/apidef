/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"path/filepath"
	"testing"
)

// Mirrors ts/test/nullable-record.test.ts.

// Resolved before the test moves to its project folder.
var nullableRecordBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "nullable-record"))

const nullableRecordFields = `{` +
	`"id":{"r":true,"t":"` + "`$STRING`" + `"},` +
	`"summary":{"r":true,"t":"` + "`$STRING`" + `"},` +
	`"text":{"op":{"create":{"req":true,"type":"` + "`$STRING`" + `"}},"r":false,"t":"` + "`$STRING`" + `"},` +
	`"words_saved":{"r":true,"t":"` + "`$INTEGER`" + `"}}`

func TestNullableRecordGivesPlainFields(t *testing.T) {
	folder := t.TempDir()
	inProject(t, folder)
	if err := writeGuideEntry(folder, "", ""); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "nullable-record", "def": "nullable-record-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": nullableRecordBase}},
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
	for _, ename := range []string{"digest", "summary", "abstract"} {
		ent, _ := entities[ename].(map[string]any)
		fields, _ := ent["fields"].(map[string]any)
		got := map[string]any{}
		for _, fv := range fields {
			field, _ := fv.(map[string]any)
			summary := map[string]any{"t": field["t"], "r": field["r"]}
			if op, has := field["op"]; has && op != nil {
				summary["op"] = op
			}
			got[safeStr(field["n"])] = summary
		}
		wantJSON(t, ename, got, nullableRecordFields)
	}
}
