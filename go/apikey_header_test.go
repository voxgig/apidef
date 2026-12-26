/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"path/filepath"
	"strings"
	"testing"
)

// Mirrors ts/test/apikey-header.test.ts.

const apikeyHeaderGuideScheme = "guide: security: apikey: " +
	"{ type: 'apiKey', in: 'header', name: 'X-API-Key', primary: true }\n"

// Resolved before any test moves to its project folder.
var apikeyHeaderBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "apikey-header"))

func apikeyHeaderIgnored(route string) string {
	return "header parameter `X-API-Key` of " + route + " ignored: scheme `apikey` sends the credential in it"
}

// Each point's header arguments, selection and credential, keyed `METHOD path`,
// and the warnings about header parameters.
func apikeyHeaderBuild(t *testing.T, def string, guide string) (map[string]any, []any) {
	t.Helper()
	folder := t.TempDir()
	inProject(t, folder)
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" + guide
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "apikey-header", "def": def},
		"build": map[string]any{"spec": map[string]any{"base": apikeyHeaderBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	points := map[string]any{}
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
				headers := []any{}
				headerArgs, _ := args["header"].([]any)
				for _, av := range headerArgs {
					arg, _ := av.(map[string]any)
					headers = append(headers, arg["or"])
				}
				q, _ := point["q"].(map[string]any)
				exist := q["exist"]
				if exist == nil {
					exist = []any{}
				}
				points[safeStr(point["m"])+" "+safeStr(point["o"])] = map[string]any{
					"header": headers, "exist": exist, "action": q["$action"], "cr": point["cr"],
				}
			}
		}
	}

	notes := []any{}
	for _, w := range res.Ctx.Warn.History() {
		if note, _ := w["note"].(string); strings.HasPrefix(note, "header parameter") {
			notes = append(notes, note)
		}
	}
	return points, notes
}

func TestApikeyHeaderDefinitionDeclaresScheme(t *testing.T) {
	points, notes := apikeyHeaderBuild(t, "apikey-header-def.json", "")
	wantJSON(t, "points", points, `{`+
		`"GET /summaries/{id}":{"action":null,"cr":"required","exist":["id","x-api-key"],"header":["x-api-key"]},`+
		`"POST /summaries":{"action":null,"cr":"required","exist":[],"header":[]},`+
		`"POST /summaries/batch":{"action":"batch","cr":"required","exist":[],"header":[]}}`)
	wantJSON(t, "notes", notes, asJSON([]any{
		apikeyHeaderIgnored("POST /summaries"), apikeyHeaderIgnored("POST /summaries/batch")}))
}

func TestApikeyHeaderGuideDeclaresScheme(t *testing.T) {
	points, notes := apikeyHeaderBuild(t, "apikey-header-guide-def.json", apikeyHeaderGuideScheme)
	wantJSON(t, "points", points, `{`+
		`"POST /summaries":{"action":null,"cr":"unspecified","exist":[],"header":[]},`+
		`"POST /summaries/batch":{"action":"batch","cr":"unspecified","exist":[],"header":[]}}`)
	wantJSON(t, "notes", notes, asJSON([]any{
		apikeyHeaderIgnored("POST /summaries"), apikeyHeaderIgnored("POST /summaries/batch")}))
}

func TestApikeyHeaderGuideRequiresOtherScheme(t *testing.T) {
	points, notes := apikeyHeaderBuild(t, "apikey-header-guide-def.json", apikeyHeaderGuideScheme+
		"guide: security: bearer: { type: 'http', scheme: 'bearer' }\nguide: require: [{ bearer: [] }]\n")
	wantJSON(t, "points", points, `{`+
		`"POST /summaries":{"action":null,"cr":"required","exist":["X-API-Key"],"header":["X-API-Key"]},`+
		`"POST /summaries/batch":{"action":"batch","cr":"required","exist":["X-API-Key"],"header":["X-API-Key"]}}`)
	wantJSON(t, "notes", notes, `[]`)
}

func TestApikeyHeaderWithoutScheme(t *testing.T) {
	points, notes := apikeyHeaderBuild(t, "apikey-header-guide-def.json", "")
	wantJSON(t, "points", points, `{`+
		`"POST /summaries":{"action":null,"cr":"none","exist":["X-API-Key"],"header":["X-API-Key"]},`+
		`"POST /summaries/batch":{"action":"batch","cr":"none","exist":["X-API-Key"],"header":["X-API-Key"]}}`)
	wantJSON(t, "notes", notes, `[]`)
}
