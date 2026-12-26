/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	aontu "github.com/aontu-lang/aontu/go"
	"github.com/voxgig/apidef/go/model"
)

// Mirrors ts/test/relation.test.ts.

const relationPrefix = "desk-"
const relationDef = relationPrefix + "def.json"
const relationAreaFile = "area/" + relationPrefix + "area.aontu"
const relationIndexFile = "entity/" + relationPrefix + "entity-index.aontu"

const relationAreas = "# Areas\n\nmain: kit: area: {\n  issuing: { segment: \"issuing\" }\n}\n"

type relationCase struct {
	Name      string
	Guide     []string
	Relations map[string]any
	Area      map[string]any
	Warnings  []string
}

func relationCases(t *testing.T) ([]byte, []relationCase) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "ts", "test", "relation-cases.json"))
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Def   json.RawMessage
		Cases []relationCase
	}
	if err := json.Unmarshal(data, &file); err != nil {
		t.Fatal(err)
	}
	if 0 == len(file.Cases) {
		t.Fatal("no relation cases loaded")
	}
	return file.Def, file.Cases
}

func stageRelation(t *testing.T, def []byte, guide []string) string {
	t.Helper()
	dir := t.TempDir()
	folder := filepath.Join(dir, "model")
	if err := os.MkdirAll(filepath.Join(dir, "def"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "def", relationDef), def, 0644); err != nil {
		t.Fatal(err)
	}
	writeRelationGuide(t, folder, guide)
	return folder
}

func writeRelationGuide(t *testing.T, folder string, guide []string) {
	t.Helper()
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n" +
		"@\"./" + relationPrefix + "base-guide.aontu\"\n\nguide: {}\n" +
		strings.Join(guide, "\n") + "\n"
	if err := writeGuideEntry(folder, relationPrefix, entry); err != nil {
		t.Fatal(err)
	}
}

func runRelation(t *testing.T, folder string, write bool) *ApiDefResult {
	t.Helper()
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: relationPrefix}).Generate(map[string]any{
		"model": map[string]any{"name": "desk", "def": relationDef},
		"build": map[string]any{"spec": map[string]any{"base": folder}},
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

func relationLastLine(t *testing.T, folder string) string {
	t.Helper()
	lines := strings.Split(readGenerated(t, folder, relationIndexFile), "\n")
	return lines[len(lines)-1]
}

// relationUnified reads the entity index as a project's model file includes it.
func relationUnified(t *testing.T, folder string) map[string]any {
	t.Helper()
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	out, err := aontu.NewWithBase(filepath.Join(folder, "entity")).
		Generate(string(schema) + "\n" + readGenerated(t, folder, relationIndexFile))
	if err != nil {
		t.Fatal(err)
	}
	return out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any)
}

func relationsOf(kit map[string]any, name string) any {
	entities, _ := kit["entity"].(map[string]any)
	entity, _ := entities[name].(map[string]any)
	return entity["relations"]
}

func TestRelationCases(t *testing.T) {
	def, cases := relationCases(t)
	for _, row := range cases {
		t.Run(row.Name, func(t *testing.T) {
			res := runRelation(t, stageRelation(t, def, row.Guide), false)

			kit := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
			entities, _ := kit["entity"].(map[string]any)
			relations := map[string]any{}
			for name := range entities {
				if found := relationsOf(kit, name); found != nil {
					relations[name] = found
				}
			}
			if !jsonEqual(relations, row.Relations) {
				t.Errorf("relations\ngot  %s\nwant %s", asJSON(relations), asJSON(row.Relations))
			}

			area, _ := kit["area"].(map[string]any)
			if area == nil {
				area = map[string]any{}
			}
			if !jsonEqual(area, row.Area) {
				t.Errorf("area\ngot  %s\nwant %s", asJSON(area), asJSON(row.Area))
			}

			notes := []string{}
			for _, entry := range res.Ctx.Warn.History() {
				note, _ := entry["note"].(string)
				notes = append(notes, note)
			}
			if !reflect.DeepEqual(notes, append([]string{}, row.Warnings...)) {
				t.Errorf("warnings\ngot  %q\nwant %q", notes, row.Warnings)
			}
		})
	}
}

func TestRelationAreaFileWrittenAndCollected(t *testing.T) {
	def, _ := relationCases(t)
	folder := stageRelation(t, def, nil)
	runRelation(t, folder, true)

	if got := readGenerated(t, folder, relationAreaFile); got != relationAreas {
		t.Errorf("area file: %q", got)
	}
	if got, want := relationLastLine(t, folder), `@"../area/`+relationPrefix+`area.aontu"`; got != want {
		t.Errorf("index last line: %q, want %q", got, want)
	}
	card := readGenerated(t, folder, "entity/"+relationPrefix+"card.aontu")
	block := "\n  relations: {\n    ancestors: [\n" +
		"      [{ kind: \"field\", via: \"cardholder_id\", entity: path(\"$.main.kit.entity.cardholder\") }]\n" +
		"    ]\n    area: path(\"$.main.kit.area.issuing\")\n  }\n"
	if !strings.Contains(card, block) {
		t.Errorf("card relations: %s", card)
	}

	kit := relationUnified(t, folder)
	wantJSON(t, "area", kit["area"], `{"issuing":{"name":"issuing","segment":"issuing"}}`)
	wantJSON(t, "card", relationsOf(kit, "card"), `{"ancestors":[[{"kind":"field","via":"cardholder_id",`+
		`"entity":"$.main.kit.entity.cardholder"}]],"area":"$.main.kit.area.issuing"}`)
	wantJSON(t, "ticket", relationsOf(kit, "ticket"), `{"ancestors":[`+
		`[{"kind":"query","via":"agent_id","entity":"$.main.kit.entity.agent"}],`+
		`[{"kind":"body","via":"queue_id","entity":"$.main.kit.entity.queue"}],`+
		`[{"kind":"field","via":"tagGroupId","entity":"$.main.kit.entity.tag_group"}]]}`)
	wantJSON(t, "note", relationsOf(kit, "note"),
		`{"ancestors":[[{"kind":"param","entity":"$.main.kit.entity.agent"}]]}`)
	wantJSON(t, "cardholder", relationsOf(kit, "cardholder"),
		`{"ancestors":[],"area":"$.main.kit.area.issuing"}`)
	wantJSON(t, "agent", relationsOf(kit, "agent"), `{"ancestors":[]}`)

	notes := filepath.Join(folder, "area", relationPrefix+"notes.aontu")
	if err := os.WriteFile(notes, []byte("# Notes on the areas\n"), 0644); err != nil {
		t.Fatal(err)
	}
	writeRelationGuide(t, folder, []string{"guide: area: issuing: active: false"})
	runRelation(t, folder, true)

	if _, err := os.Stat(filepath.Join(folder, filepath.FromSlash(relationAreaFile))); !os.IsNotExist(err) {
		t.Errorf("area file kept: %v", err)
	}
	if _, err := os.Stat(notes); err != nil {
		t.Errorf("notes removed: %v", err)
	}
	if got, want := relationLastLine(t, folder), `@"./`+relationPrefix+`ticket.aontu"`; got != want {
		t.Errorf("index last line: %q, want %q", got, want)
	}
	dropped := relationUnified(t, folder)
	if area, _ := dropped["area"].(map[string]any); 0 != len(area) {
		t.Errorf("area: %v", area)
	}
	wantJSON(t, "card", relationsOf(dropped, "card"), `{"ancestors":[[{"kind":"field","via":"cardholder_id",`+
		`"entity":"$.main.kit.entity.cardholder"}]]}`)
}

func TestRelationAreaSource(t *testing.T) {
	if got := areaSource(nil); got != "" {
		t.Errorf("no areas: %q", got)
	}
	if got := areaSource(map[string]any{}); got != "" {
		t.Errorf("empty areas: %q", got)
	}
	got := areaSource(map[string]any{
		"issuing":       map[string]any{"name": "issuing", "segment": "issuing"},
		"code_scanning": map[string]any{"name": "code_scanning", "segment": "code-scanning"},
		"3_ds":          map[string]any{"name": "3_ds", "segment": "3DS"},
	})
	want := "# Areas\n\nmain: kit: area: {\n" +
		"  \"3_ds\": { segment: \"3DS\" }\n" +
		"  code_scanning: { segment: \"code-scanning\" }\n" +
		"  issuing: { segment: \"issuing\" }\n}\n"
	if got != want {
		t.Errorf("areaSource\ngot:\n%s\nwant:\n%s", got, want)
	}
}

func TestRelationAreaGc(t *testing.T) {
	stage := func(files map[string]string) string {
		dir := t.TempDir()
		if err := os.Mkdir(filepath.Join(dir, "area"), 0755); err != nil {
			t.Fatal(err)
		}
		for name, content := range files {
			if err := os.WriteFile(filepath.Join(dir, "area", name), []byte(content), 0644); err != nil {
				t.Fatal(err)
			}
		}
		return dir
	}
	listing := func(dir string) []string {
		entries, err := os.ReadDir(filepath.Join(dir, "area"))
		if err != nil {
			t.Fatal(err)
		}
		names := []string{}
		for _, entry := range entries {
			names = append(names, entry.Name())
		}
		return names
	}
	issuing := map[string]any{"issuing": map[string]any{"name": "issuing", "segment": "issuing"}}

	kept := stage(map[string]string{"solar-area.aontu": relationAreas})
	if got := GcAreaFiles(nil, kept, "solar-", issuing); 0 != len(got) {
		t.Errorf("removed a current area file: %v", got)
	}
	if got := listing(kept); !reflect.DeepEqual(got, []string{"solar-area.aontu"}) {
		t.Errorf("kept listing: %v", got)
	}

	stale := stage(map[string]string{
		"solar-area.aontu":  relationAreas,
		"solar-notes.aontu": "# Notes on the areas\n",
		"lunar-area.aontu":  relationAreas,
	})
	if got := GcAreaFiles(nil, stale, "solar-", map[string]any{}); !reflect.DeepEqual(got, []string{"solar-area.aontu"}) {
		t.Errorf("stale removed: %v", got)
	}
	if got := listing(stale); !reflect.DeepEqual(got, []string{"lunar-area.aontu", "solar-notes.aontu"}) {
		t.Errorf("stale listing: %v", got)
	}

	bare := stage(map[string]string{"area.aontu": relationAreas})
	if got := GcAreaFiles(nil, bare, "", nil); !reflect.DeepEqual(got, []string{"area.aontu"}) {
		t.Errorf("bare removed: %v", got)
	}
	if got := GcAreaFiles(nil, filepath.Join(bare, "none"), "", nil); 0 != len(got) {
		t.Errorf("missing folder: %v", got)
	}
}

// The TS suite proves the same refusals in ts/test/ancestor-relations.test.ts.
func TestRelationSchemaRefusals(t *testing.T) {
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	unify := func(src string) (map[string]any, error) {
		out, err := aontu.New().Generate(string(schema) + "\n" + src)
		if err != nil {
			return nil, err
		}
		return out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any), nil
	}
	moon := func(link string) string {
		return "main:kit:flow:other:{}\nmain:kit:area:sky:{segment:\"sky\"}\n" +
			"main:kit:entity:{planet:{} moon:relations:" + link + "}"
	}

	refused := [][2]string{
		{`ancestors:[[{kind:"param",entity:path($.main.kit.entity.moon)}]]`, "constraint"},
		{`ancestors:[[{kind:"param",entity:path($.main.kit.entity.missing)}]]`, "refer_unresolved"},
		{`ancestors:[[{kind:"param",entity:path($.main.kit.entity.planet.fields)}]]`, "constraint"},
		{`ancestors:[[{kind:"param",entity:path($.main.kit.flow.other)}]]`, "constraint"},
		{`ancestors:[[{kind:"param",entity:"planet"}]]`, "refer_address"},
		{`ancestors:[[{kind:"parent",entity:path($.main.kit.entity.planet)}]]`, ""},
		{`ancestors:[[{entity:path($.main.kit.entity.planet)}]]`, ""},
		{`ancestors:[[path($.main.kit.entity.planet)]]`, ""},
		{`area:path($.main.kit.area.missing)`, "refer_unresolved"},
		{`area:path($.main.kit.area.sky.segment)`, "constraint"},
		{`area:path($.main.kit.entity.planet)`, "constraint"},
		{`area:"sky"`, "refer_address"},
	}
	for _, row := range refused {
		if _, err := unify(moon(row[0])); err == nil || !strings.Contains(err.Error(), row[1]) {
			t.Errorf("%s: want a %q refusal, got %v", row[0], row[1], err)
		}
	}

	// A project's own keys on the entity declare it again.
	link := func(to string) string {
		return moon(`ancestors:[[{kind:"param",entity:path($.main.kit.`+to+`)}]]`) + "\n"
	}
	for _, more := range []string{
		"main:kit:entity:moon:{}",
		"main:kit:entity:moon:active:false",
		"main:kit:entity:moon:active:false\nmain:kit:entity:moon:short:\"A moon\"",
		link("entity.planet"),
	} {
		kit, err := unify(link("entity.planet") + more)
		if err != nil {
			t.Errorf("%s: %v", more, err)
			continue
		}
		wantJSON(t, more, relationsOf(kit, "moon"),
			`{"ancestors":[[{"kind":"param","entity":"$.main.kit.entity.planet"}]]}`)

		for _, wrong := range []string{"entity.missing", "entity.planet.fields", "area.sky"} {
			if _, err := unify(link(wrong) + strings.ReplaceAll(more, "entity.planet", wrong)); err == nil {
				t.Errorf("%s: not refused beside %s", wrong, more)
			}
		}
	}

	kit, err := unify(moon(`{ancestors:[[{kind:"param",entity:path($.main.kit.entity.planet)}` +
		` {kind:"query",via:"planetId",entity:path($.main.kit.entity.planet)}]]` +
		` area:path($.main.kit.area.sky)}`))
	if err != nil {
		t.Fatal(err)
	}
	wantJSON(t, "moon", relationsOf(kit, "moon"), `{"ancestors":[[`+
		`{"kind":"param","entity":"$.main.kit.entity.planet"},`+
		`{"kind":"query","via":"planetId","entity":"$.main.kit.entity.planet"}]],`+
		`"area":"$.main.kit.area.sky"}`)
	wantJSON(t, "planet", relationsOf(kit, "planet"), `{"ancestors":[]}`)
	wantJSON(t, "area", kit["area"], `{"sky":{"name":"sky","segment":"sky"}}`)
}
