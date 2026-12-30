/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// cyclicDefinition mirrors `definition` in ts/test/cyclic.test.ts.
func cyclicDefinition(schemas map[string]any, body string) map[string]any {
	ref := func(name string) any { return map[string]any{"$ref": "#/components/schemas/" + name} }
	jsonOf := func(schema any) map[string]any {
		return map[string]any{"content": map[string]any{"application/json": map[string]any{"schema": schema}}}
	}
	answer := func(schema any) map[string]any {
		res := jsonOf(schema)
		res["description"] = "ok"
		return map[string]any{"200": res}
	}
	one := []any{map[string]any{"name": "id", "in": "path", "required": true, "schema": map[string]any{"type": "string"}}}
	paths := map[string]any{}
	for _, name := range []string{"Thing", "Part"} {
		if schemas[name] == nil {
			continue
		}
		sent := body
		if sent == "" {
			sent = name
		}
		path := "/" + strings.ToLower(name) + "s"
		paths[path] = map[string]any{
			"get":  map[string]any{"responses": answer(map[string]any{"type": "array", "items": ref(name)})},
			"post": map[string]any{"requestBody": jsonOf(ref(sent)), "responses": answer(ref(name))},
		}
		paths[path+"/{id}"] = map[string]any{
			"get": map[string]any{"parameters": one, "responses": answer(ref(name))},
			"put": map[string]any{"parameters": one, "requestBody": jsonOf(ref(sent)), "responses": answer(ref(name))},
		}
	}
	return map[string]any{
		"openapi": "3.0.0", "info": map[string]any{"title": "cyclic", "version": "1.0.0"},
		"servers": []any{map[string]any{"url": "https://example.com"}},
		"paths":   paths, "components": map[string]any{"schemas": schemas},
	}
}

func cyclicModel(t *testing.T, def map[string]any) map[string]any {
	t.Helper()
	base := t.TempDir()
	folder := filepath.Join(base, "model")
	src, _ := json.Marshal(def)
	for _, dir := range []string{folder, filepath.Join(base, "def")} {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(base, "def", "cyclic.json"), src, 0644); err != nil {
		t.Fatal(err)
	}
	if err := writeGuideEntry(folder, "", ""); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder}).Generate(map[string]any{
		"model": map[string]any{"name": "cyclic", "def": "cyclic.json"},
		"build": map[string]any{"spec": map[string]any{"base": folder}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true, "builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	out := map[string]any{}
	for name, ent := range modelEntities(res) {
		mfields, _ := ent.(map[string]any)["fields"].(map[string]any)
		fields, unions, sent := map[string]any{}, map[string]any{}, any([]any{})
		for fname, one := range mfields {
			field := one.(map[string]any)
			fields[fname] = field["t"]
			if union, ok := field["union"].(map[string]any); ok {
				unions[fname] = []any{union["count"], union["branches"], union["depth"]}
			}
		}
		ops, _ := ent.(map[string]any)["op"].(map[string]any)
		if update, ok := ops["update"].(map[string]any); ok {
			if bf := update["points"].([]any)[0].(map[string]any)["bf"]; bf != nil {
				sent = bf
			}
		}
		out[name] = map[string]any{"fields": fields, "union": unions, "sent": sent}
	}
	return out
}

// Mirrors ts/test/cyclic.test.ts: schemas that refer to each other in a
// circle, or are composed of themselves.
func TestTsvCyclicSchema(t *testing.T) {
	rows := loadTsv(t, "cyclic-schema")
	if len(rows) == 0 {
		t.Fatal("no cyclic-schema rows loaded")
	}
	for _, row := range rows {
		t.Run(row["name"], func(t *testing.T) {
			var schemas map[string]any
			var got, want any
			unmarshalCol(t, row, "schemas", &schemas)
			unmarshalCol(t, row, "expected", &want)
			src, _ := json.Marshal(cyclicModel(t, cyclicDefinition(schemas, row["body"])))
			json.Unmarshal(src, &got)
			if !reflect.DeepEqual(got, want) {
				t.Errorf("got  %s\nwant %s", asJSON(got), asJSON(want))
			}
		})
	}
}
