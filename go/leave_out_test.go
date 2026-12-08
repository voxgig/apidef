/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"

	aontu "github.com/aontu-lang/aontu/go"

	"github.com/voxgig/apidef/go/model"
)

// Mirrors ts/test/leave-out.test.ts.

const leaveDeprecated = "guide: leave: deprecated: true\n"
const leaveInternal = "guide: leave: internal: true\n"
const leaveCredential = "guide: leave: credential: except: [ 'token' ]\n"
const leaveAll = leaveDeprecated + leaveInternal + leaveCredential

const leaveAllCounts = `{"deprecated":5,"internal":2,"credential":2}`

// Resolved before any test moves to its project folder.
var leaveOutBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "leave-out"))

func leaveEvery() map[string]map[string][]string {
	return map[string]map[string][]string{
		"audit":  {"list": {"GET /audits"}},
		"gadget": {"list": {"GET /gadgets"}, "load": {"GET /gadgets/{id}"}},
		"note":   {"load": {"GET /notes/{id}"}},
		"owner":  {"load": {"GET /owners/{id}"}},
		"secret": {"list": {"GET /secrets"}, "load": {"GET /secrets/{id}"}},
		"widget": {
			"create": {"POST /widgets"},
			"list":   {"GET /owners/{owner_id}/widgets", "GET /widgets"},
			"load":   {"GET /widgets/{id}"},
			"remove": {"DELETE /widgets/{id}"},
			"update": {"PUT /widgets/{id}"},
		},
	}
}

type leaveOutRun struct {
	res  *ApiDefResult
	err  error
	base string
}

func generateLeaveOut(t *testing.T, guide string) leaveOutRun {
	t.Helper()
	folder := t.TempDir()
	inProject(t, folder)
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" + guide
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "leave-out", "def": "leave-out-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": leaveOutBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true, "builders": false, "generate": false,
		}},
	})
	base, _ := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	return leaveOutRun{res, err, string(base)}
}

func (run leaveOutRun) info(t *testing.T) map[string]any {
	t.Helper()
	if run.err != nil || run.res == nil || !run.res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", run.err, run.res)
	}
	kit, _ := run.res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	info, _ := kit["info"].(map[string]any)
	return info
}

// Each entity's operations, by the routes their points send.
func (run leaveOutRun) routes(t *testing.T) map[string]map[string][]string {
	t.Helper()
	run.info(t)
	kit, _ := run.res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	out := map[string]map[string][]string{}
	for name, entity := range entities {
		ops, _ := entity.(map[string]any)["op"].(map[string]any)
		out[name] = map[string][]string{}
		for opname, op := range ops {
			points, _ := op.(map[string]any)["points"].([]any)
			sent := []string{}
			for _, point := range points {
				p, _ := point.(map[string]any)
				sent = append(sent, p["m"].(string)+" "+p["o"].(string))
			}
			out[name][opname] = sent
		}
	}
	return out
}

func wantRoutes(t *testing.T, got, want map[string]map[string][]string) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("routes\ngot  %s\nwant %s", asJSON(got), asJSON(want))
	}
}

func TestLeaveOutNoSwitch(t *testing.T) {
	run := generateLeaveOut(t, "")
	wantRoutes(t, run.routes(t), leaveEvery())
	if leave, ok := run.info(t)["leave"]; ok {
		t.Errorf("leave: %v", leave)
	}
	if regexp.MustCompile(`active|Left out`).MatchString(run.base) {
		t.Errorf("base guide marks an operation:\n%s", run.base)
	}
}

func TestLeaveOutDeprecated(t *testing.T) {
	run := generateLeaveOut(t, leaveDeprecated)
	want := leaveEvery()
	delete(want, "audit")
	delete(want, "gadget")
	delete(want["widget"], "update")
	want["widget"]["list"] = []string{"GET /widgets"}
	wantRoutes(t, run.routes(t), want)
	wantJSON(t, "leave", run.info(t)["leave"], `{"deprecated":5}`)
}

func TestLeaveOutInternal(t *testing.T) {
	run := generateLeaveOut(t, leaveInternal)
	want := leaveEvery()
	delete(want, "audit")
	delete(want["widget"], "remove")
	wantRoutes(t, run.routes(t), want)
	wantJSON(t, "leave", run.info(t)["leave"], `{"internal":2}`)
}

func TestLeaveOutCredential(t *testing.T) {
	run := generateLeaveOut(t, leaveCredential)
	want := leaveEvery()
	delete(want, "secret")
	wantRoutes(t, run.routes(t), want)
	wantJSON(t, "leave", run.info(t)["leave"], `{"credential":2}`)
}

func leaveAllRoutes() map[string]map[string][]string {
	every := leaveEvery()
	return map[string]map[string][]string{
		"note":  every["note"],
		"owner": every["owner"],
		"widget": {
			"create": every["widget"]["create"],
			"list":   {"GET /widgets"},
			"load":   every["widget"]["load"],
		},
	}
}

func TestLeaveOutAll(t *testing.T) {
	run := generateLeaveOut(t, leaveAll)
	wantRoutes(t, run.routes(t), leaveAllRoutes())
	wantJSON(t, "leave", run.info(t)["leave"], leaveAllCounts)
}

func TestLeaveOutBaseGuideMarks(t *testing.T) {
	run := generateLeaveOut(t, leaveAll)
	for _, lines := range [][]string{
		{
			"  entity: audit: {",
			"    # Left out by guide: leave (deprecated, internal). Set `active: true` here," +
				" and on each path and operation wanted, in guide.aontu to generate it.",
			"    active: *false",
			"    path: \"/audits\": {",
			"      # Left out by guide: leave (deprecated, internal). Set `active: true` here," +
				" and on each operation wanted, in guide.aontu to generate it.",
			"      active: *false",
			"      # Left out by guide: leave (deprecated, internal). Set `active: true` on it" +
				" in guide.aontu to generate it.",
			"      op: list: active: *false",
			"      op: list: method: *GET",
		},
		{
			"  entity: widget: {",
			"    path: \"/owners/{owner_id}/widgets\": {",
			"      # Left out by guide: leave (deprecated). Set `active: true` here," +
				" and on each operation wanted, in guide.aontu to generate it.",
			"      active: *false",
		},
		{
			"    path: \"/widgets/{id}\": {",
			"      op: load: method: *GET",
			"      # Left out by guide: leave (internal). Set `active: true` on it" +
				" in guide.aontu to generate it.",
			"      op: remove: active: *false",
			"      op: remove: method: *DELETE",
			"      # Left out by guide: leave (deprecated). Set `active: true` on it" +
				" in guide.aontu to generate it.",
			"      op: update: active: *false",
			"      op: update: method: *PUT",
			"    }",
		},
	} {
		if !strings.Contains(run.base, strings.Join(lines, "\n")) {
			t.Errorf("missing %q in\n%s", lines[0], run.base)
		}
	}
}

func TestLeaveOutOperationSwitchedBackOn(t *testing.T) {
	run := generateLeaveOut(t, leaveAll+
		"guide: entity: widget: path: \"/widgets/{id}\": op: update: active: true\n")
	want := leaveAllRoutes()
	want["widget"]["update"] = leaveEvery()["widget"]["update"]
	wantRoutes(t, run.routes(t), want)
	wantJSON(t, "leave", run.info(t)["leave"], leaveAllCounts)
}

func TestLeaveOutEntitySwitchedBackOn(t *testing.T) {
	op := generateLeaveOut(t, leaveAll+
		"guide: entity: gadget: path: \"/gadgets/{id}\": op: load: active: true\n")
	if gadget, ok := op.routes(t)["gadget"]; ok {
		t.Errorf("gadget: %v", gadget)
	}

	run := generateLeaveOut(t, leaveAll+
		"guide: entity: gadget: active: true\n"+
		"guide: entity: gadget: path: \"/gadgets/{id}\": active: true\n"+
		"guide: entity: gadget: path: \"/gadgets/{id}\": op: load: active: true\n")
	if got := run.routes(t)["gadget"]; !reflect.DeepEqual(got,
		map[string][]string{"load": leaveEvery()["gadget"]["load"]}) {
		t.Errorf("gadget: %v", got)
	}
}

func TestLeaveOutHeldSchemeUndeclaredFails(t *testing.T) {
	run := generateLeaveOut(t, "guide: leave: credential: except: [ 'tokn', 'token' ]\n")
	want := []string{"@voxgig/apidef: guide: leave: credential: scheme `tokn` is not a security scheme" +
		" the definition or the guide declares"}
	if got := hmacGuideMessages(t, run.err); !reflect.DeepEqual(got, want) {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestLeaveOutSwitchIsBoolean(t *testing.T) {
	run := generateLeaveOut(t, "guide: leave: deprecated: 'yes'\n")
	if run.err == nil || run.res == nil || run.res.OK {
		t.Fatalf("expected a guide failure: err=%v", run.err)
	}
}

func TestLeaveOutModelSchemaDeclaresCounts(t *testing.T) {
	info := generateLeaveOut(t, leaveAll).info(t)
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	src, _ := json.Marshal(info)
	out, err := aontu.New().Generate(string(schema) + "\nmain: kit: info: " + string(src))
	if err != nil {
		t.Fatal(err)
	}
	unified := out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any)["info"].(map[string]any)
	wantJSON(t, "leave", unified["leave"], leaveAllCounts)

	if _, err := aontu.New().Generate(string(schema) +
		"\nmain: kit: info: leave: deprecated: \"5\""); err == nil {
		t.Error("a count that is not a number unified")
	}
}

func TestLeaveOutLogsCounts(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/leave-out-def.json")
	if err != nil {
		t.Fatal(err)
	}
	def, err := Parse("OpenAPI", string(src), map[string]string{"file": "leave-out-def.json"})
	if err != nil {
		t.Fatal(err)
	}
	folder := t.TempDir()
	if err := writeGuideEntry(folder, "",
		"@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n"+leaveAll); err != nil {
		t.Fatal(err)
	}
	log := &levelLog{}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: folder, Strategy: "heuristic01"},
		Def:  def,
		Log:  log,
		Note: map[string]any{},
		Warn: MakeWarner("test", nil),
		Work: map[string]any{},
	}
	if _, err := BuildGuide(ctx); err != nil {
		t.Fatal(err)
	}
	leave := []string{}
	for _, call := range log.calls {
		if strings.HasPrefix(call, "info ") && strings.Contains(call, "point:leave") {
			leave = append(leave, call)
		}
	}
	if 1 != len(leave) || !strings.Contains(leave[0], "note:deprecated=5 internal=2 credential=2") {
		t.Errorf("leave log: %q", leave)
	}
}
