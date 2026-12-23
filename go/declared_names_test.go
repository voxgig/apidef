/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"path/filepath"
	"testing"
)

// Mirrors ts/test/declared-names.test.ts.

// Resolved before any test moves to its project folder.
var declaredNamesBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "declared-names"))

const declaredNamesGuideRename = "guide: entity: item: path: \"/boxes/{box_id}/items\": rename: {\n" +
	"  query: { include_sources: include_source, owner_ids: owner_id }\n" +
	"  header: { \"X-Request-Ids\": request_id }\n" +
	"  cookie: { session_tokens: session_token }\n" +
	"}\n"

// Each point's argument names by location, and its selection, keyed
// `METHOD path`, and the type of the query argument pageSize.
func declaredNamesBuild(t *testing.T, guide string) (map[string]any, any) {
	t.Helper()
	folder := t.TempDir()
	inProject(t, folder)
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" + guide
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "declared-names", "def": "declared-names-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": declaredNamesBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	points := map[string]any{}
	var pageSize any
	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	for _, ename := range sortedKeys(entities) {
		ent, _ := entities[ename].(map[string]any)
		ops, _ := ent["op"].(map[string]any)
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			list, _ := op["points"].([]any)
			for _, pv := range list {
				point, _ := pv.(map[string]any)
				args, _ := point["g"].(map[string]any)
				names := map[string]any{}
				for _, kind := range []string{"params", "query", "header", "cookie"} {
					kindArgs, has := args[kind].([]any)
					if !has {
						continue
					}
					kindNames := []any{}
					for _, av := range kindArgs {
						arg, _ := av.(map[string]any)
						kindNames = append(kindNames, arg["n"])
						if "query" == kind && "pageSize" == arg["n"] {
							pageSize = arg["t"]
						}
					}
					names[kind] = kindNames
				}
				q, _ := point["q"].(map[string]any)
				exist := q["exist"]
				if exist == nil {
					exist = []any{}
				}
				names["exist"] = exist
				points[safeStr(point["m"])+" "+safeStr(point["o"])] = names
			}
		}
	}
	return points, pageSize
}

func TestDeclaredNamesKept(t *testing.T) {
	points, pageSize := declaredNamesBuild(t, "")
	wantJSON(t, "points", points, `{`+
		`"GET /boxes/{box_id}/items":{"cookie":["session_tokens"],"exist":["box_id"],`+
		`"header":["X-Request-Ids"],"params":["box_id"],"query":["include_sources","owner_ids","pageSize"]},`+
		`"GET /boxes/{box_id}/items/{item_id}":{"exist":["box_id","fields","id"],`+
		`"params":["box_id","id"],"query":["fields"]},`+
		`"PUT /boxes/{box_id}/items":{"exist":["box_id","path"],"params":["box_id"],"query":["parents","path"]}}`)
	wantJSON(t, "pageSize type", pageSize, "\"`$INTEGER`\"")
}

func TestDeclaredNamesGuideRename(t *testing.T) {
	points, _ := declaredNamesBuild(t, declaredNamesGuideRename)
	wantJSON(t, "list", points["GET /boxes/{box_id}/items"], `{`+
		`"cookie":["session_token"],"exist":["box_id"],"header":["request_id"],`+
		`"params":["box_id"],"query":["include_source","owner_id","pageSize"]}`)
}
