/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	aontu "github.com/aontu-lang/aontu/go"

	"github.com/voxgig/apidef/go/model"
)

// Mirrors ts/test/authshape.test.ts.

// Resolved before any test moves to its project folder.
var authshapeDir, _ = filepath.Abs(filepath.Join("..", "ts", "test", "authshape"))

type authShape struct {
	def    string
	routes map[string]string
	counts string
	auth   any
}

var authShapes = []authShape{
	{"no-scheme.random-fox.json", map[string]string{"GET /floof": "none"},
		`{"required":0,"optional":0,"none":1,"unspecified":0}`, false},
	{"optional-key.agifyio.json", map[string]string{"GET /": "unspecified"},
		`{"required":0,"optional":0,"none":0,"unspecified":1}`, nil},
	{"mixed.ip-intelligence.json",
		map[string]string{"GET /api/{ip}": "optional", "GET /api/usage": "required"},
		`{"required":1,"optional":1,"none":0,"unspecified":0}`, nil},
	{"all-required.hq-live-sports.json", map[string]string{"GET /api/v1/{sport}/{feature}": "required"},
		`{"required":1,"optional":0,"none":0,"unspecified":0}`, nil},
}

// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
func authshapeKit(t *testing.T, def string, guide string) map[string]any {
	t.Helper()
	root := t.TempDir()
	folder := filepath.Join(root, "model")
	src, err := os.ReadFile(filepath.Join(authshapeDir, def))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "def"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "def", def), src, 0o644); err != nil {
		t.Fatal(err)
	}
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" + guide
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	inProject(t, folder)
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": strings.TrimSuffix(def, ".json"), "def": def},
		"build": map[string]any{"spec": map[string]any{"base": folder}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true, "builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	return kit
}

func authshapePoints(kit map[string]any) map[string][]any {
	out := map[string][]any{}
	entities, _ := kit["entity"].(map[string]any)
	for _, name := range sortedKeys(entities) {
		entity, _ := entities[name].(map[string]any)
		ops, _ := entity["op"].(map[string]any)
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			points, _ := op["points"].([]any)
			for _, pv := range points {
				point, _ := pv.(map[string]any)
				id, _ := point["co"].(map[string]any)["id"].(string)
				out[id] = append(out[id], point["cr"])
			}
		}
	}
	return out
}

// authshapeSource is the kit as the schema reads it. The model in memory names
// its links and area, and the file builder writes the paths the schema reads.
func authshapeSource(kit map[string]any) string {
	entities := map[string]any{}
	found, _ := kit["entity"].(map[string]any)
	for name, value := range found {
		entity := map[string]any{}
		fields, _ := value.(map[string]any)
		for key, field := range fields {
			if key != "relations" {
				entity[key] = field
			}
		}
		entities[name] = entity
	}
	return asJSON(map[string]any{"info": kit["info"], "entity": entities})
}

func authshapeRoutes(routes map[string]string) map[string][]any {
	out := map[string][]any{}
	for route, cr := range routes {
		out[route] = []any{cr}
	}
	return out
}

func TestAuthShape(t *testing.T) {
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	for _, shape := range authShapes {
		t.Run(shape.def, func(t *testing.T) {
			kit := authshapeKit(t, shape.def, "")
			info, _ := kit["info"].(map[string]any)
			if got := authshapePoints(kit); !jsonEqual(got, authshapeRoutes(shape.routes)) {
				t.Errorf("points: got %s, want %v", asJSON(got), shape.routes)
			}
			wantJSON(t, "credential", info["credential"], shape.counts)
			if !jsonEqual(info["auth"], shape.auth) {
				t.Errorf("auth: got %v, want %v", info["auth"], shape.auth)
			}

			out, err := aontu.New().Generate(string(schema) + "\nmain: kit: " + authshapeSource(kit))
			if err != nil {
				t.Fatal(err)
			}
			read := out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any)
			wantJSON(t, "read credential", read["info"].(map[string]any)["credential"], shape.counts)
			if got := authshapePoints(read); !jsonEqual(got, authshapeRoutes(shape.routes)) {
				t.Errorf("read points: got %s, want %v", asJSON(got), shape.routes)
			}
		})
	}
}

func TestAuthShapeGuideSchemeOverOpenDefinition(t *testing.T) {
	kit := authshapeKit(t, "no-scheme.random-fox.json", "guide: security: token: { type: 'http' }\n")
	info, _ := kit["info"].(map[string]any)
	if got := authshapePoints(kit); !jsonEqual(got, map[string][]any{"GET /floof": {"unspecified"}}) {
		t.Errorf("points: %s", asJSON(got))
	}
	wantJSON(t, "credential", info["credential"], `{"required":0,"optional":0,"none":0,"unspecified":1}`)
	if _, ok := info["auth"]; ok {
		t.Errorf("auth: %v", info["auth"])
	}
	wantJSON(t, "scheme", info["scheme"],
		`{"token":{"type":"http","in":"header","name":"Authorization","prefix":"Bearer"}}`)
	wantJSON(t, "requirement", info["requirement"], `[["token"]]`)
}

func TestAuthShapeGuideSchemeListedForOperation(t *testing.T) {
	kit := authshapeKit(t, "no-scheme.random-fox.json", "guide: security: token: { type: 'http' }\n"+
		"guide: entity: floof: path: \"/floof\": op: load: contract: security: [ { token: [] } ]\n")
	info, _ := kit["info"].(map[string]any)
	if got := authshapePoints(kit); !jsonEqual(got, map[string][]any{"GET /floof": {"required"}}) {
		t.Errorf("points: %s", asJSON(got))
	}
	wantJSON(t, "credential", info["credential"], `{"required":1,"optional":0,"none":0,"unspecified":0}`)
}

var authshapeCr = regexp.MustCompile(`"cr":"[a-z]+"`)

func TestAuthShapeSchemaRejectsOtherValues(t *testing.T) {
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	kit := authshapeKit(t, "mixed.ip-intelligence.json", "")
	src := authshapeSource(kit)
	for _, wrong := range []string{
		authshapeCr.ReplaceAllString(src, `"cr":"maybe"`),
		strings.Replace(src, `"none":0`, `"none":"0"`, 1),
	} {
		if wrong == src {
			t.Fatalf("nothing replaced in %s", src)
		}
		if _, err := aontu.New().Generate(string(schema) + "\nmain: kit: " + wrong); err == nil {
			t.Errorf("unified: %s", wrong)
		}
	}
}
