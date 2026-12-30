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

// Mirrors ts/test/file-link.test.ts, against its expectation,
// ts/test/file-link.json.

type fileLinkExpectation struct {
	Def   string   `json:"def"`
	Guide []string `json:"guide"`
	Cases []struct {
		Name   string         `json:"name"`
		Guide  string         `json:"guide"`
		Points map[string]any `json:"points"`
	} `json:"cases"`
	Refused []struct {
		Name  string `json:"name"`
		Guide string `json:"guide"`
		Error string `json:"error"`
	} `json:"refused"`
	Warned []struct {
		Name  string   `json:"name"`
		Guide string   `json:"guide"`
		Notes []string `json:"notes"`
	} `json:"warned"`
}

func fileLinkExpected(t *testing.T) fileLinkExpectation {
	t.Helper()
	src, err := os.ReadFile(filepath.Join("..", "ts", "test", "file-link.json"))
	if err != nil {
		t.Fatal(err)
	}
	var out fileLinkExpectation
	if err := json.Unmarshal(src, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func generateFileLink(t *testing.T, defname string, guide string, write bool) (*ApiDefResult, string, error) {
	t.Helper()
	dir := t.TempDir()
	folder := filepath.Join(dir, "model")
	def, err := os.ReadFile(filepath.Join("..", "ts", "test", "def", defname))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "def"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "def", defname), def, 0644); err != nil {
		t.Fatal(err)
	}
	if err := writeGuideEntry(folder, "",
		"@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n\n"+guide); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "file-link", "def": defname},
		"build": map[string]any{"spec": map[string]any{"base": folder}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": write, "generate": write,
		}},
	})
	return res, folder, err
}

func fileLinkEntities(t *testing.T, res *ApiDefResult, err error) map[string]any {
	t.Helper()
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	entities, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)["entity"].(map[string]any)
	return entities
}

// Each point, keyed by entity, operation and route, to its file facts or nil.
func fileLinkFacts(entities map[string]any) map[string]any {
	out := map[string]any{}
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		ops, _ := entity["op"].(map[string]any)
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			points, _ := op["points"].([]any)
			for _, pv := range points {
				point, _ := pv.(map[string]any)
				out[ename+"."+opname+" "+safeStr(point["m"])+" "+safeStr(point["o"])] = point["bn"]
			}
		}
	}
	return out
}

func TestFileLink(t *testing.T) {
	expected := fileLinkExpected(t)
	for _, one := range expected.Cases {
		t.Run(one.Name, func(t *testing.T) {
			res, _, err := generateFileLink(t, expected.Def, one.Guide, false)
			if got := fileLinkFacts(fileLinkEntities(t, res, err)); !jsonEqual(got, one.Points) {
				t.Errorf("points\ngot  %s\nwant %s", asJSON(got), asJSON(one.Points))
			}
		})
	}
}

func TestFileLinkRefused(t *testing.T) {
	expected := fileLinkExpected(t)
	for _, one := range expected.Refused {
		t.Run(one.Name, func(t *testing.T) {
			res, _, err := generateFileLink(t, expected.Def, one.Guide, false)
			if err == nil || res == nil || res.OK {
				t.Fatalf("expected a guide failure: err=%v", err)
			}
			if got := hmacGuideMessages(t, err); !jsonEqual(got, []string{one.Error}) {
				t.Errorf("errors\ngot  %q\nwant %q", got, one.Error)
			}
		})
	}
}

func TestFileLinkWarned(t *testing.T) {
	expected := fileLinkExpected(t)
	if len(expected.Warned) == 0 {
		t.Fatal("no warned cases loaded")
	}
	for _, one := range expected.Warned {
		t.Run(one.Name, func(t *testing.T) {
			res, _, err := generateFileLink(t, expected.Def, one.Guide, false)
			fileLinkEntities(t, res, err)
			notes := []string{}
			for _, entry := range res.Ctx.Warn.History() {
				if note := safeStr(entry["note"]); strings.HasPrefix(note, "Link ") {
					notes = append(notes, note)
				}
			}
			if !jsonEqual(notes, one.Notes) {
				t.Errorf("notes\ngot  %q\nwant %q", notes, one.Notes)
			}
		})
	}
}

func TestFileLinkGuideSaysWhatTheDefinitionShows(t *testing.T) {
	expected := fileLinkExpected(t)
	res, folder, err := generateFileLink(t, expected.Def, "", false)
	fileLinkEntities(t, res, err)
	base, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(string(base), "\n")
	for _, line := range expected.Guide {
		if !containsString(lines, line) {
			t.Errorf("no line %q", line)
		}
	}
}

func TestFileLinkWrittenModelReadsBack(t *testing.T) {
	expected := fileLinkExpected(t)
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	for _, one := range expected.Cases {
		res, folder, err := generateFileLink(t, expected.Def, one.Guide, true)
		read := map[string]any{}
		for _, ename := range sortedKeys(fileLinkEntities(t, res, err)) {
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
		if got := fileLinkFacts(read); !jsonEqual(got, one.Points) {
			t.Errorf("%s\ngot  %s\nwant %s", one.Name, asJSON(got), asJSON(one.Points))
		}
	}
}

func TestFileLinkSchemaRefusesOtherShapes(t *testing.T) {
	expected := fileLinkExpected(t)
	res, _, err := generateFileLink(t, expected.Def, "", false)
	report := asJSON(fileLinkEntities(t, res, err)["report"])
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	unify := func(link string) error {
		var entity map[string]any
		var value any
		if err := json.Unmarshal([]byte(report), &entity); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal([]byte(link), &value); err != nil {
			t.Fatal(err)
		}
		point := entity["op"].(map[string]any)["load"].(map[string]any)["points"].([]any)[0].(map[string]any)
		point["bn"].(map[string]any)["link"] = value
		_, err := aontu.New().Generate(string(schema) + "\nmain: kit: entity: report: " + asJSON(entity))
		return err
	}

	if err := unify(`[{"url":"download_url","slot":"","dir":"read"}]`); err != nil {
		t.Errorf("a link refused: %v", err)
	}
	for link, path := range map[string]string{
		`[{"url":"download_url","slot":"","dir":"both"}]`:              "points.0.bn.link.0.dir",
		`{"url":"download_url","slot":"","dir":"read"}`:                "points.0.bn.link",
		`[{"url":"url","slot":"","dir":"write","send":{"file":true}}]`: "points.0.bn.link.0.send.file",
	} {
		if err := unify(link); err == nil || !strings.Contains(err.Error(), path) {
			t.Errorf("%s unified: %v", link, err)
		}
	}
}
