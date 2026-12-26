/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"path/filepath"
	"reflect"
	"testing"
)

// Mirrors ts/test/guide-require.test.ts.

const requireScheme = "guide: security: bearer: { type: 'http', scheme: 'bearer' }\n"
const requireLine = "guide: require: [{ bearer: [] }]\n"
const requireOpen = "guide: entity: tag: path: \"/api/v1/tags/\": op: list: contract: security: []\n"

// Resolved before any test moves to its project folder.
var requireBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "guide-require"))

func generateRequire(t *testing.T, guide string) (*ApiDefResult, error) {
	t.Helper()
	folder := t.TempDir()
	inProject(t, folder)
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" + guide
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	return NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "guide-require", "def": "fastapi-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": requireBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true, "builders": false, "generate": false,
		}},
	})
}

func requireKit(t *testing.T, guide string) (*ApiDefResult, map[string]any) {
	t.Helper()
	res, err := generateRequire(t, guide)
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	return res, kit
}

// Each point's `cr`, by its route.
func requiredByRoute(kit map[string]any) map[string]any {
	out := map[string]any{}
	entities, _ := kit["entity"].(map[string]any)
	for _, entity := range entities {
		ops, _ := entity.(map[string]any)["op"].(map[string]any)
		for _, op := range ops {
			points, _ := op.(map[string]any)["points"].([]any)
			for _, point := range points {
				p, _ := point.(map[string]any)
				out[p["m"].(string)+" "+p["o"].(string)] = p["cr"]
			}
		}
	}
	return out
}

func requireRoutes(cr, open string) map[string]any {
	return map[string]any{
		"DELETE /api/v1/insights/{insight_id}": cr,
		"GET /api/v1/insights/":                cr,
		"GET /api/v1/insights/{insight_id}":    cr,
		"GET /api/v1/prompts/":                 cr,
		"GET /api/v1/prompts/{prompt_id}":      cr,
		"GET /api/v1/tags/":                    open,
		"GET /api/v1/tags/{tag_id}":            cr,
		"POST /api/v1/insights/":               cr,
	}
}

func TestGuideRequireEveryOperationButTheOneOpened(t *testing.T) {
	res, kit := requireKit(t, requireScheme+requireLine+requireOpen)
	info, _ := kit["info"].(map[string]any)
	wantJSON(t, "scheme", info["scheme"],
		`{"bearer":{"type":"http","http":"bearer","in":"header","name":"Authorization","prefix":"Bearer"}}`)
	wantJSON(t, "requirement", info["requirement"], `[["bearer"]]`)
	wantJSON(t, "credential", info["credential"], `{"required":7,"optional":0,"none":1,"unspecified":0}`)
	if got, want := requiredByRoute(kit), requireRoutes("required", "none"); !reflect.DeepEqual(got, want) {
		t.Errorf("points\ngot  %s\nwant %s", asJSON(got), asJSON(want))
	}

	spec := ResolvedSpecFrom(res)
	for route, security := range map[string]string{
		"/api/v1/insights/": `[{"bearer":[]}]`,
		"/api/v1/tags/":     `[]`,
	} {
		facts, err := spec.Operation("GET", route)
		if err != nil {
			t.Fatal(err)
		}
		wantJSON(t, route, facts["security"], security)
		wantJSON(t, route, []any{facts["securitySource"], facts["factSources"]}, `["guide",{"security":"guide"}]`)
	}
	if security, ok := spec.Def["security"]; ok {
		t.Errorf("the published definition gained security %v", security)
	}
}

func TestGuideRequireWithoutTheLineOnlyTheOpenedOperationIsKnown(t *testing.T) {
	_, kit := requireKit(t, requireScheme+requireOpen)
	info, _ := kit["info"].(map[string]any)
	wantJSON(t, "credential", info["credential"], `{"required":0,"optional":0,"none":1,"unspecified":7}`)
	if got, want := requiredByRoute(kit), requireRoutes("unspecified", "none"); !reflect.DeepEqual(got, want) {
		t.Errorf("points\ngot  %s\nwant %s", asJSON(got), asJSON(want))
	}
}

func TestGuideRequireUndeclaredSchemeFailsTheGuide(t *testing.T) {
	_, err := generateRequire(t, requireScheme+"guide: require: [{ berer: [] }]\n")
	want := []string{"@voxgig/apidef: guide: require: scheme `berer` is not a security scheme" +
		" the definition or the guide declares"}
	if got := hmacGuideMessages(t, err); !reflect.DeepEqual(got, want) {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestGuideRequireIsAList(t *testing.T) {
	res, err := generateRequire(t, requireScheme+"guide: require: { bearer: [] }\n")
	if err == nil || res == nil || res.OK {
		t.Fatalf("expected a guide failure: err=%v", err)
	}
}

func TestGuideRequireGraphqlOptionScheme(t *testing.T) {
	inactive, token := false, "token"
	guide := map[string]any{"require": []any{map[string]any{"apikey": []any{}}}}
	graphql := map[string]any{"graphql": true}
	const unknown = "[\"@voxgig/apidef: guide: require: scheme `apikey` is not a security scheme" +
		" the definition or the guide declares\"]"
	for _, given := range []struct {
		def  map[string]any
		auth *ApiDefAuthOption
		want string
	}{
		{graphql, &ApiDefAuthOption{}, `[]`},
		{graphql, &ApiDefAuthOption{Scheme: &token}, unknown},
		{graphql, &ApiDefAuthOption{Active: &inactive}, unknown},
		{graphql, nil, unknown},
		{map[string]any{"paths": map[string]any{}}, &ApiDefAuthOption{}, unknown},
	} {
		wantJSON(t, "errors", guideDeclarationErrors(guide, given.def, given.auth), given.want)
	}
}
