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

// Mirrors ts/test/file-parts.test.ts, against its expectation,
// ts/test/file-parts.json.

type filePartsExpectation struct {
	Defs  map[string]any `json:"defs"`
	Cases []struct {
		Name     string         `json:"name"`
		Def      string         `json:"def"`
		Guide    string         `json:"guide"`
		Sessions map[string]any `json:"sessions"`
		Notes    []string       `json:"notes"`
		Files    []any          `json:"files"`
		Link     any            `json:"link"`
		Lines    []string       `json:"lines"`
	} `json:"cases"`
	Refused []struct {
		Name   string   `json:"name"`
		Def    string   `json:"def"`
		Guide  string   `json:"guide"`
		Errors []string `json:"errors"`
	} `json:"refused"`
}

func filePartsExpected(t *testing.T) filePartsExpectation {
	t.Helper()
	src, err := os.ReadFile(filepath.Join("..", "ts", "test", "file-parts.json"))
	if err != nil {
		t.Fatal(err)
	}
	var out filePartsExpectation
	if err := json.Unmarshal(src, &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Cases) == 0 || len(out.Refused) == 0 {
		t.Fatal("no cases loaded")
	}
	return out
}

func generateFileParts(t *testing.T, def any, guide string, write bool) (*ApiDefResult, string, error) {
	t.Helper()
	dir := t.TempDir()
	folder := filepath.Join(dir, "model")
	if err := os.MkdirAll(filepath.Join(dir, "def"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "def", "parts-def.json"), []byte(asJSON(def)), 0644); err != nil {
		t.Fatal(err)
	}
	if err := writeGuideEntry(folder, "",
		"@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n\n"+guide); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "file-parts", "def": "parts-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": folder}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": write, "generate": write,
		}},
	})
	return res, folder, err
}

func filePartsNotes(res *ApiDefResult) []string {
	notes := []string{}
	for _, entry := range res.Ctx.Warn.History() {
		note := safeStr(entry["note"])
		if strings.HasPrefix(note, "Session ") || strings.HasPrefix(note, "Link ") {
			notes = append(notes, note)
		}
	}
	return notes
}

func fileLinkCompletions(entities map[string]any) []any {
	out := []any{}
	for _, ename := range sortedKeys(entities) {
		ops := mapAt(entities, ename, "op")
		for _, opname := range sortedKeys(ops) {
			points, _ := mapAt(ops, opname)["points"].([]any)
			for _, pt := range points {
				links, _ := mapAt(pt, "bn")["link"].([]any)
				for _, link := range links {
					if complete := mapAt(link, "complete"); complete != nil {
						out = append(out, complete)
					}
				}
			}
		}
	}
	return out
}

func fileFlowSteps(flows map[string]any) []any {
	out := []any{}
	for _, name := range sortedKeys(flows) {
		flow := mapAt(flows, name)
		if flow["kind"] != "file" {
			continue
		}
		steps, _ := flow["step"].([]any)
		for _, step := range steps {
			out = append(out, []any{mapAt(step)["o"], mapAt(step)["m"], mapAt(step)["f"]})
		}
	}
	return out
}

func fileSessionLines(t *testing.T, folder string) []string {
	t.Helper()
	guide, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	lines := []string{}
	for _, line := range strings.Split(string(guide), "\n") {
		if strings.HasPrefix(line, "    session: ") || (strings.HasPrefix(line, "    # Not ") && strings.Contains(line, "session")) {
			lines = append(lines, line)
		}
	}
	return lines
}

func TestFileParts(t *testing.T) {
	expected := filePartsExpected(t)
	for _, one := range expected.Cases {
		t.Run(one.Name, func(t *testing.T) {
			res, folder, err := generateFileParts(t, expected.Defs[one.Def], one.Guide, false)
			entities := fileLinkEntities(t, res, err)
			if got := partsSessions(entities); !jsonEqual(got, one.Sessions) {
				t.Errorf("sessions\ngot  %s\nwant %s", asJSON(got), asJSON(one.Sessions))
			}
			if got := filePartsNotes(res); !jsonEqual(got, one.Notes) {
				t.Errorf("notes\ngot  %q\nwant %q", got, one.Notes)
			}
			if got := fileLinkCompletions(entities); one.Link != nil && !jsonEqual(got, []any{one.Link}) {
				t.Errorf("completions\ngot  %s\nwant %s", asJSON(got), asJSON(one.Link))
			}
			if got := fileSessionLines(t, folder); one.Lines != nil && !jsonEqual(got, one.Lines) {
				t.Errorf("base guide\ngot  %s\nwant %s", strings.Join(got, "\n"), strings.Join(one.Lines, "\n"))
			}
			flows := mapAt(res.ApiModel, "main", KIT, "flow")
			if got := fileFlowSteps(flows); one.Files != nil && !jsonEqual(got, one.Files) {
				t.Errorf("file steps\ngot  %s\nwant %s", asJSON(got), asJSON(one.Files))
			}
		})
	}
}

func TestFilePartsRefused(t *testing.T) {
	expected := filePartsExpected(t)
	for _, one := range expected.Refused {
		t.Run(one.Name, func(t *testing.T) {
			res, _, err := generateFileParts(t, expected.Defs[one.Def], one.Guide, false)
			if err == nil || res == nil || res.OK {
				t.Fatalf("expected a guide failure: err=%v", err)
			}
			if got := hmacGuideMessages(t, err); !jsonEqual(got, one.Errors) {
				t.Errorf("errors\ngot  %q\nwant %q", got, one.Errors)
			}
		})
	}
}

func TestFilePartsWrittenModelReadsBack(t *testing.T) {
	expected := filePartsExpected(t)
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	for _, one := range expected.Cases {
		res, folder, err := generateFileParts(t, expected.Defs[one.Def], one.Guide, true)
		texts := []string{string(schema)}
		for _, ename := range sortedKeys(fileLinkEntities(t, res, err)) {
			text, err := os.ReadFile(filepath.Join(folder, "entity", ename+".aontu"))
			if err != nil {
				t.Fatal(err)
			}
			texts = append(texts, string(text))
		}
		read, err := aontu.New().Generate(strings.Join(texts, "\n"))
		if err != nil {
			t.Fatal(err)
		}
		if got := partsSessions(mapAt(read, "main", KIT, "entity")); !jsonEqual(got, one.Sessions) {
			t.Errorf("%s\ngot  %s\nwant %s", one.Name, asJSON(got), asJSON(one.Sessions))
		}
	}
}

func TestFilePartsSchemasRefuseOtherShapes(t *testing.T) {
	for file, at := range map[string]string{"guide.aontu": "guide", "apidef.aontu": "main: " + KIT} {
		schema, err := model.Read(file)
		if err != nil {
			t.Fatal(err)
		}
		unify := func(session string) error {
			_, err := aontu.New().Generate(string(schema) + "\n" + at + `: entity: upload: session: { "dialect": "parts", ` +
				session + " }")
			return err
		}
		for _, session := range []string{
			`"part": { "op": "update", "first": 0 }, "complete": { "op": "create", "list": "parts", "item": { "tag": "tag" } },` +
				` "size": { "part": "part_size", "count": 5 }`,
			`"part": { "op": "update" }, "complete": { "op": "create", "list": "parts", "item": "tag" }, "size": { "part": 1024 }`,
		} {
			if err := unify(session); err != nil {
				t.Errorf("%s refused %s: %v", file, session, err)
			}
		}
		for session, path := range map[string]string{
			`"part": { "op": true }`:                               "session.part.op",
			`"part": { "op": "update", "first": "0" }`:             "session.part.first",
			`"complete": { "op": "create", "item": { "tag": 1 } }`: "session.complete.item",
			`"held": { "op": "list", "fields": { "id": 1 } }`:      "session.held.fields",
			`"size": { "count": "all" }`:                           "session.size.count",
		} {
			if err := unify(session); err == nil || !strings.Contains(err.Error(), path) {
				t.Errorf("%s unified %s: %v", file, session, err)
			}
		}
	}
}
