/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	aontu "github.com/aontu-lang/aontu/go"

	"github.com/voxgig/apidef/go/model"
)

// Mirrors ts/test/point-servers.test.ts, against its expectation,
// ts/test/point-servers.json.

// Resolved before any test moves to its project folder.
var pointServersBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "point-servers"))

type pointServersCase struct {
	Def      string         `json:"def"`
	Points   map[string]any `json:"points"`
	Servers  []any          `json:"servers"`
	Warnings []any          `json:"warnings"`
}

func pointServersExpected(t *testing.T) map[string]pointServersCase {
	t.Helper()
	src, err := os.ReadFile(filepath.Join("..", "ts", "test", "point-servers.json"))
	if err != nil {
		t.Fatal(err)
	}
	var out map[string]pointServersCase
	if err := json.Unmarshal(src, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

// A build that warns writes apidef-warnings.txt to the working directory, so
// each run works from its own project.
func generatePointServers(t *testing.T, folder string, def string, write bool) *ApiDefResult {
	t.Helper()
	inProject(t, folder)
	stageGuideEntry(t, folder, "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "point-servers", "def": def},
		"build": map[string]any{"spec": map[string]any{"base": pointServersBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": write, "generate": write,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	return res
}

// Each point, keyed by entity, operation and route, to its servers or nil.
func pointServersByRoute(entities map[string]any) map[string]any {
	out := map[string]any{}
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		ops, _ := entity["op"].(map[string]any)
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			points, _ := op["points"].([]any)
			for _, pv := range points {
				point, _ := pv.(map[string]any)
				m, _ := point["m"].(string)
				o, _ := point["o"].(string)
				out[ename+"."+opname+" "+m+" "+o] = point["sv"]
			}
		}
	}
	return out
}

func pointServersKit(res *ApiDefResult) map[string]any {
	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	return kit
}

func TestPointServersRecorded(t *testing.T) {
	expected := pointServersExpected(t)
	for _, kind := range []string{"openapi", "swagger"} {
		t.Run(kind, func(t *testing.T) {
			want := expected[kind]
			res := generatePointServers(t, t.TempDir(), want.Def, false)
			kit := pointServersKit(res)
			entities, _ := kit["entity"].(map[string]any)
			if got := pointServersByRoute(entities); !jsonEqual(got, want.Points) {
				t.Errorf("points\ngot  %s\nwant %s", asJSON(got), asJSON(want.Points))
			}
			info, _ := kit["info"].(map[string]any)
			if !jsonEqual(info["servers"], want.Servers) {
				t.Errorf("servers\ngot  %s\nwant %s", asJSON(info["servers"]), asJSON(want.Servers))
			}
			notes := []any{}
			for _, entry := range res.Ctx.Warn.History() {
				notes = append(notes, entry["note"])
			}
			if !jsonEqual(notes, want.Warnings) {
				t.Errorf("warnings\ngot  %s\nwant %s", asJSON(notes), asJSON(want.Warnings))
			}
		})
	}
}

func TestPointServersWrittenModelReadsBack(t *testing.T) {
	want := pointServersExpected(t)["openapi"]
	folder := t.TempDir()
	res := generatePointServers(t, folder, want.Def, true)
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	read := map[string]any{}
	for _, ename := range sortedKeys(pointServersKit(res)["entity"].(map[string]any)) {
		text, err := os.ReadFile(filepath.Join(folder, "entity", ename+".aontu"))
		if err != nil {
			t.Fatal(err)
		}
		out, err := aontu.New().Generate(string(schema) + "\n" + string(text))
		if err != nil {
			t.Fatal(err)
		}
		read[ename] = out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any)["entity"].(map[string]any)[ename]
	}
	if got := pointServersByRoute(read); !jsonEqual(got, want.Points) {
		t.Errorf("points\ngot  %s\nwant %s", asJSON(got), asJSON(want.Points))
	}
}

func TestPointServersSchemaRefusesOtherShapes(t *testing.T) {
	want := pointServersExpected(t)["openapi"]
	res := generatePointServers(t, t.TempDir(), want.Def, false)
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	file := asJSON(pointServersKit(res)["entity"].(map[string]any)["file"])
	unify := func(sv string) (any, error) {
		var entity map[string]any
		if err := json.Unmarshal([]byte(file), &entity); err != nil {
			t.Fatal(err)
		}
		var value any
		if err := json.Unmarshal([]byte(sv), &value); err != nil {
			t.Fatal(err)
		}
		entity["op"].(map[string]any)["load"].(map[string]any)["points"].([]any)[0].(map[string]any)["sv"] = value
		return aontu.New().Generate(string(schema) + "\nmain: kit: entity: file: " + asJSON(entity))
	}

	out, err := unify(asJSON(want.Points["file.load GET /files/{file_id}"]))
	if err != nil {
		t.Fatal(err)
	}
	entity := out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any)["entity"].(map[string]any)
	got := pointServersByRoute(entity)["file.load GET /files/{file_id}"]
	if !jsonEqual(got, want.Points["file.load GET /files/{file_id}"]) {
		t.Errorf("sv\ngot  %s\nwant %s", asJSON(got), asJSON(want.Points["file.load GET /files/{file_id}"]))
	}
	for sv, path := range map[string]string{
		`[{"url":1}]`:                          "points.0.sv.0.url",
		`{"url":"https://upload.example.com"}`: "points.0.sv",
	} {
		if _, err := unify(sv); err == nil || !strings.Contains(err.Error(), path) {
			t.Errorf("%s unified: %v", sv, err)
		}
	}
}
