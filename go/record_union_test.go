/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"path/filepath"
	"testing"
)

// Mirrors ts/test/record-union.test.ts.

// Resolved before the test moves to its project folder.
var recordUnionBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "record-union"))

var recordUnionFields = map[string]string{
	"model": `{` +
		`"context_window":{"r":false,"t":"` + "`$INTEGER`" + `"},` +
		`"created_at":{"fo":"date-time","r":false,"t":"` + "`$STRING`" + `"},` +
		`"display_name":{"r":true,"sh":"The name a person reads.","t":"` + "`$STRING`" + `"},` +
		`"id":{"r":true,"t":"` + "`$STRING`" + `"},` +
		`"object":{"r":true,"t":"` + "`$STRING`" + `"},` +
		`"size":{"r":false,"t":["` + "`$ONE`" + `",["` + "`$INTEGER`" + `","` + "`$STRING`" + `"]]}}`,
	"voice": `{` +
		`"id":{"r":true,"t":"` + "`$STRING`" + `"},` +
		`"language":{"r":false,"t":"` + "`$STRING`" + `"},` +
		`"name":{"r":true,"t":"` + "`$STRING`" + `"},` +
		`"source_id":{"r":false,"t":"` + "`$STRING`" + `"}}`,
}

func TestRecordUnionGivesFieldsOfEach(t *testing.T) {
	folder := t.TempDir()
	inProject(t, folder)
	if err := writeGuideEntry(folder, "", ""); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "record-union", "def": "record-union-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": recordUnionBase}},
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
	for _, ename := range []string{"model", "voice"} {
		ent, _ := entities[ename].(map[string]any)
		fields, _ := ent["fields"].(map[string]any)
		got := map[string]any{}
		for _, fv := range fields {
			field, _ := fv.(map[string]any)
			summary := map[string]any{}
			for _, key := range []string{"t", "r", "sh", "fo", "op"} {
				if v, has := field[key]; has && v != nil {
					summary[key] = v
				}
			}
			got[safeStr(field["n"])] = summary
		}
		wantJSON(t, ename, got, recordUnionFields[ename])
	}
}
