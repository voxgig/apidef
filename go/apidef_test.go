/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"
)

func TestDepluralize(t *testing.T) {
	tests := map[string]string{
		"Dogs":     "Dog",
		"Cats":     "Cat",
		"Cities":   "City",
		"Boxes":    "Box",
		"Buses":    "Bus",
		"Children": "Child",
		"Series":   "Series",
		"Wolves":   "Wolf",
		"Knives":   "Knife",
		"Potatoes": "Potato",
	}
	for input, expected := range tests {
		result := Depluralize(input)
		if result != expected {
			t.Errorf("Depluralize(%q) = %q, want %q", input, result, expected)
		}
	}
}

func TestCustomPlurals(t *testing.T) {
	defer ClearCustomPlurals()

	// Exact override beats the built-in irregular (axes -> axis by default).
	SetCustomPlurals(map[string]any{"axes": "axe"})
	if got := Depluralize("axes"); got != "axe" {
		t.Errorf("custom exact: Depluralize(axes) = %q, want axe", got)
	}
	if got := Depluralize("AXES"); got != "AXE" {
		t.Errorf("custom exact case: Depluralize(AXES) = %q, want AXE", got)
	}
	if got := Canonize("axes"); got != "axe" {
		t.Errorf("custom Canonize(axes) = %q, want axe", got)
	}

	// Longest-suffix override, same shape as the irregular scan.
	SetCustomPlurals(map[string]any{"widgets": "widget"})
	if got := Depluralize("user_widgets"); got != "user_widget" {
		t.Errorf("custom suffix: Depluralize(user_widgets) = %q, want user_widget", got)
	}

	SetCustomPlurals(map[string]any{"houses": nil, "mice": "", "boxen": "box"})
	if got := Depluralize("houses"); got != "house" {
		t.Errorf("nil custom value should fall through: Depluralize(houses) = %q, want house", got)
	}
	if got := Depluralize("boxen"); got != "box" {
		t.Errorf("Depluralize(boxen) = %q, want box", got)
	}

	// Clear restores default behaviour.
	ClearCustomPlurals()
	if got := Depluralize("axes"); got != "axis" {
		t.Errorf("after clear: Depluralize(axes) = %q, want axis", got)
	}
}

func TestOperationTransformPropagation(t *testing.T) {
	pathsDesc := []map[string]any{
		{"orig": "/pets", "segments": []map[string]any{{"lit": "pets"}},
			"rename": map[string]any{}, "def": map[string]any{},
			"op": map[string]any{"list": map[string]any{"method": "GET", "transform": map[string]any{"res": "`body.pet`"}}}},
		{"orig": "/things", "segments": []map[string]any{{"lit": "things"}},
			"rename": map[string]any{}, "def": map[string]any{},
			"op": map[string]any{"create": map[string]any{"method": "POST"}}},
	}
	opm, _ := collectOps(nil, "pet", map[string]any{}, pathsDesc, map[string]string{})

	cases := map[string][2]string{
		"list":   {"`body.pet`", "`reqdata`"}, // guide-computed res carried through
		"create": {"`body`", "`reqdata`"},     // no transform -> generic defaults
	}
	for name, want := range cases {
		op, _ := opm[name].(map[string]any)
		if op == nil {
			t.Fatalf("missing op %q", name)
		}
		pt := op["points"].([]any)[0].(map[string]any)
		for key := range pt {
			if !strings.Contains("|a|k|m|o|s|g|q|r|t|co|li|gq|", "|"+key+"|") {
				t.Errorf("unsupported operation point attribute: %s", key)
			}
		}
		tr := pt["t"].(map[string]any)
		if tr["res"] != want[0] || tr["req"] != want[1] {
			t.Errorf("%s transform = {res:%v req:%v}, want {res:%q req:%q}",
				name, tr["res"], tr["req"], want[0], want[1])
		}
	}
}

// A verb borrows the update slot; the entity's PATCH must still be its
// update, with the verb's point riding along for `$action` selection. An
// unknown op name is dropped with a warning; head/options are skipped
// silently. Mirrors the TS `transform-operation op resolution` cases.
func TestOperationTransformVerbs(t *testing.T) {
	pathsDesc := []map[string]any{
		{"orig": "/pulls/{id}", "segments": []map[string]any{{"lit": "pulls"}, {"var": "id"}},
			"rename": map[string]any{}, "def": map[string]any{},
			"op": map[string]any{
				"patch": map[string]any{"method": "PATCH"},
				"merge": map[string]any{"method": "PUT"},
				"head":  map[string]any{"method": "HEAD"},
			}},
		{"orig": "/pulls/{id}/merge", "segments": []map[string]any{{"lit": "pulls"}, {"var": "id"}, {"lit": "merge"}},
			"rename": map[string]any{}, "def": map[string]any{},
			"action": map[string]any{"merge": map[string]any{}},
			"op":     map[string]any{"update": map[string]any{"method": "PUT"}}},
	}
	ctx := &ApiDefContext{
		Guide: map[string]any{"entity": map[string]any{"pull": map[string]any{"name": "pull", "path": map[string]any{}}}},
		ApiModel: map[string]any{"main": map[string]any{"kit": map[string]any{
			"entity": map[string]any{"pull": map[string]any{"paths$": pathsDesc}},
		}}},
		Warn: MakeWarner("test", nil),
	}
	if _, err := OperationTransform(ctx); err != nil {
		t.Fatalf("operation transform failed: %v", err)
	}
	kit := getKit(ctx)
	pull := kit["entity"].(map[string]any)["pull"].(map[string]any)
	opm := pull["op"].(map[string]any)

	if _, ok := opm["patch"]; ok {
		t.Errorf("patch should have been promoted to update")
	}
	if _, ok := opm["merge"]; ok {
		t.Errorf("unknown op merge must be dropped")
	}
	update, _ := opm["update"].(map[string]any)
	if update == nil {
		t.Fatalf("no update op")
	}
	pts, _ := update["points"].([]any)
	if len(pts) != 2 {
		t.Fatalf("update points = %d, want 2 (PATCH then PUT merge)", len(pts))
	}
	first := pts[0].(map[string]any)
	second := pts[1].(map[string]any)
	if first["m"] != "PATCH" || first["o"] != "/pulls/{id}" {
		t.Errorf("first update point = %v %v, want PATCH /pulls/{id}", first["m"], first["o"])
	}
	if second["m"] != "PUT" || second["o"] != "/pulls/{id}/merge" {
		t.Errorf("second update point = %v %v, want PUT /pulls/{id}/merge", second["m"], second["o"])
	}

	hist := ctx.Warn.History()
	if len(hist) != 1 {
		t.Fatalf("warnings = %d, want exactly 1 (the unknown op; head is silent)", len(hist))
	}
	if hist[0]["op"] != "merge" {
		t.Errorf("warning op = %v, want merge", hist[0]["op"])
	}
}

// Mirrors the TS `guide-rename-guards` case.
func TestGuideRenameGuards(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/rename-guard-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "rename-guard-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{
			Folder:    stageGuideEntry(t, t.TempDir(), "rename-guard-"),
			OutPrefix: "rename-guard-",
			Strategy:  "heuristic01",
		},
		Def:  parsed,
		Note: map[string]any{},
		Warn: MakeWarner("test", nil),
		Work: map[string]any{},
	}
	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)
	paths := map[string]any{}
	for _, name := range sortedKeys(entities) {
		ent, _ := entities[name].(map[string]any)
		epaths, _ := ent["path"].(map[string]any)
		for p, pd := range epaths {
			paths[p] = pd
		}
	}
	renames := func(path string) map[string]any {
		out := map[string]any{}
		pd, _ := paths[path].(map[string]any)
		rename, _ := pd["rename"].(map[string]any)
		param, _ := rename["param"].(map[string]any)
		for k, v := range param {
			if vm, ok := v.(map[string]any); ok {
				v = vm["target"]
			}
			out[k] = v
		}
		return out
	}

	got := renames("/things/{thing_id}/revisions/{recipe_revision}" +
		"/packages/{package_ref}/revisions/{package_revision}/files/{file_name}")
	want := map[string]any{"file_name": "id", "package_ref": "package_id", "recipe_revision": "revision_id"}
	if !jsonEqual(got, want) {
		t.Errorf("revisions renames = %v, want %v", got, want)
	}
	got = renames("/things/{thing_id}/2fa/{code}/checks/{check_id}")
	if want := (map[string]any{"check_id": "id"}); !jsonEqual(got, want) {
		t.Errorf("2fa renames = %v, want %v", got, want)
	}
}

// A verb on an item selector is an ACTION on the parent entity, even when
// its response has a schema of its own; the `<parent>_number` key is renamed
// to `id` on the verb path as on the item path, and a nested collection is
// still its own entity. Mirrors the TS `guide-verb-on-parent` case.
func TestGuideVerbOnParent(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/verb-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "verb-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}

	ctx := &ApiDefContext{
		Opts: ApiDefOptions{
			Folder:    stageGuideEntry(t, t.TempDir(), "verb-"),
			OutPrefix: "verb-",
			Strategy:  "heuristic01",
		},
		Def:  parsed,
		Note: map[string]any{},
		Warn: MakeWarner("test", nil),
		Work: map[string]any{},
	}

	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)

	names := sortedKeys(entities)
	if strings.Join(names, ",") != "note,thing" {
		t.Fatalf("entities = %v, want note,thing", names)
	}

	thing := entities["thing"].(map[string]any)
	tpaths := thing["path"].(map[string]any)
	merge, _ := tpaths["/things/{thing_number}/merge"].(map[string]any)
	if merge == nil {
		t.Fatalf("merge path did not join thing: %v", sortedKeys(tpaths))
	}
	actions, _ := merge["action"].(map[string]any)
	if _, ok := actions["merge"]; !ok || len(actions) != 1 {
		t.Errorf("merge path actions = %v, want {merge}", sortedKeys(actions))
	}
	mops, _ := merge["op"].(map[string]any)
	if got := strings.Join(sortedKeys(mops), ","); got != "load,update" {
		t.Errorf("merge path ops = %s, want load,update", got)
	}
	for _, p := range []string{"/things/{thing_number}", "/things/{thing_number}/merge"} {
		pd, _ := tpaths[p].(map[string]any)
		rename, _ := pd["rename"].(map[string]any)
		param, _ := rename["param"].(map[string]any)
		target := param["thing_number"]
		if tm, ok := target.(map[string]any); ok {
			target = tm["target"]
		}
		if target != "id" {
			t.Errorf("%s: thing_number rename = %v, want id", p, target)
		}
	}

	note := entities["note"].(map[string]any)
	npaths := note["path"].(map[string]any)
	notes, _ := npaths["/things/{thing_number}/notes"].(map[string]any)
	if notes == nil {
		t.Fatalf("nested collection lost: %v", sortedKeys(npaths))
	}
	if nactions, _ := notes["action"].(map[string]any); len(nactions) != 0 {
		t.Errorf("nested collection wrongly became an action: %v", sortedKeys(nactions))
	}
}

// Edges of the verb-on-parent rule; mirrors the TS `guide-verb-on-parent-edges`
// case: key spelled differently on the verb path, a one-off PUT answer on the
// item path, create-only nested collections that join the item as commands,
// and a verb that suffixes its parent's name.
func TestGuideVerbOnParentEdges(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/verb-edge-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "verb-edge-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: stageGuideEntry(t, t.TempDir(), "verb-edge-"), OutPrefix: "verb-edge-", Strategy: "heuristic01"},
		Def:  parsed, Note: map[string]any{}, Warn: MakeWarner("test", nil), Work: map[string]any{},
	}
	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)
	pathsOf := func(ent string) map[string]any {
		e, _ := entities[ent].(map[string]any)
		if e == nil {
			return map[string]any{}
		}
		p, _ := e["path"].(map[string]any)
		return p
	}
	actionsOf := func(pd any) []string {
		pm, _ := pd.(map[string]any)
		a, _ := pm["action"].(map[string]any)
		return sortedKeys(a)
	}

	merge := pathsOf("widget")["/widgets/{widget_number}/merge"]
	if merge == nil {
		t.Fatalf("merge did not join widget: %v", sortedKeys(entities))
	}
	if got := strings.Join(actionsOf(merge), ","); got != "merge" {
		t.Errorf("merge actions = %s, want merge", got)
	}
	if pathsOf("ack")["/widgets/{widget_number}/merge"] != nil {
		t.Errorf("merge wrongly joined ack")
	}
	if pathsOf("widget")["/widgets"] == nil || pathsOf("ack")["/widgets"] != nil {
		t.Errorf("the list did not join widget beside its load")
	}

	for _, lit := range []string{"labels", "access_keys"} {
		pd := pathsOf("widget")["/widgets/{id}/"+lit]
		if pd == nil {
			t.Fatalf("%s did not join widget: %v", lit, sortedKeys(entities))
		}
		if got := strings.Join(actionsOf(pd), ","); got != lit {
			t.Errorf("%s actions = %s, want %s", lit, got, lit)
		}
	}
	if entities["label"] != nil || entities["access_key"] != nil {
		t.Errorf("a write-only nested collection kept an entity: %v", sortedKeys(entities))
	}

	archive := pathsOf("email_archive")["/email-archives/{email_archive_id}/archive"]
	if archive == nil {
		t.Fatalf("archive did not join email_archive: %v", sortedKeys(entities))
	}
	if got := strings.Join(actionsOf(archive), ","); got != "archive" {
		t.Errorf("archive actions = %s, want archive", got)
	}
	archiveMap, _ := archive.(map[string]any)
	rename, _ := archiveMap["rename"].(map[string]any)
	params, _ := rename["param"].(map[string]any)
	target := params["email_archive_id"]
	if tm, ok := target.(map[string]any); ok {
		target = tm["target"]
	}
	if target != "id" {
		t.Errorf("archive renames email_archive_id to %v, want id", target)
	}
}

// One page wrapper serves both collections through a shared response. Counted
// per use it is frequent, so each list takes its name from its path. Mirrors
// the TS `guide-shared-wrapper` case.
func TestGuideSharedWrapper(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/shared-wrapper-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "shared-wrapper-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: stageGuideEntry(t, t.TempDir(), "shared-wrapper-"), OutPrefix: "shared-wrapper-", Strategy: "heuristic01"},
		Def:  parsed, Note: map[string]any{}, Warn: MakeWarner("test", nil), Work: map[string]any{},
	}
	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)

	got := map[string]string{}
	for _, name := range sortedKeys(entities) {
		ops := map[string]any{}
		ent, _ := entities[name].(map[string]any)
		paths, _ := ent["path"].(map[string]any)
		for _, pd := range paths {
			pm, _ := pd.(map[string]any)
			pops, _ := pm["op"].(map[string]any)
			for op := range pops {
				ops[op] = true
			}
		}
		got[name] = strings.Join(sortedKeys(ops), "/")
	}
	// One record answered by several collections is one entity.
	want := map[string]string{"taxon": "list/load"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entity ops = %v, want %v", got, want)
	}
}

// Mirrors the TS `guide-envelope` case.
func TestGuideEnvelope(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/envelope-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "envelope-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: stageGuideEntry(t, t.TempDir(), "envelope-"), OutPrefix: "envelope-", Strategy: "heuristic01"},
		Def:  parsed, Note: map[string]any{}, Warn: MakeWarner("test", nil), Work: map[string]any{},
	}
	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)

	got := map[string]string{}
	for _, name := range sortedKeys(entities) {
		ops := map[string]any{}
		ent, _ := entities[name].(map[string]any)
		paths, _ := ent["path"].(map[string]any)
		for _, pd := range paths {
			pm, _ := pd.(map[string]any)
			pops, _ := pm["op"].(map[string]any)
			for op := range pops {
				ops[op] = true
			}
		}
		got[name] = strings.Join(sortedKeys(ops), "/")
	}
	want := map[string]string{
		// One record, but a page and an item on unrelated routes stay apart.
		"artwork": "load",
		"census":  "list",
		// A sub-path read and written whole is a resource of its own.
		"crew_member": "create/load",
		"deposit":     "create",
		"fossil":      "load",
		"gallery":     "list",
		"greenhouse":  "create/load",
		"kennel":      "create",
		"ledger":      "load",
		"observation": "list",
		"package":     "load",
		"sample":      "load",
		"site":        "load",
		// A page and a single item beneath its route are one resource.
		"tally": "create/list",
		// The record several collections answer, each collection an action.
		"taxon": "create/list/load/patch",
		"token": "load",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entity ops = %v, want %v", got, want)
	}

	// A record with one nested object reads the record, not the object.
	fossil, _ := entities["fossil"].(map[string]any)
	fpaths, _ := fossil["path"].(map[string]any)
	fpath, _ := fpaths["/{year}/fossil/{id}"].(map[string]any)
	fops, _ := fpath["op"].(map[string]any)
	fload, _ := fops["load"].(map[string]any)
	if tr, ok := fload["transform"]; ok && tr != nil {
		t.Errorf("fossil load transform = %v, want none", tr)
	}

	// A response that is the entity's own component reads the record, though
	// one of its properties is named after the entity.
	greenhouse, _ := entities["greenhouse"].(map[string]any)
	gpaths, _ := greenhouse["path"].(map[string]any)
	gpath, _ := gpaths["/{year}/greenhouse/{id}"].(map[string]any)
	gops, _ := gpath["op"].(map[string]any)
	gload, _ := gops["load"].(map[string]any)
	if tr, ok := gload["transform"].(map[string]any); ok && tr["res"] != nil {
		t.Errorf("greenhouse load transform res = %v, want none", tr["res"])
	}

	// The guide writes no request transform: the operation step decides it.
	kennel, _ := entities["kennel"].(map[string]any)
	kpaths, _ := kennel["path"].(map[string]any)
	kpath, _ := kpaths["/{year}/kennel"].(map[string]any)
	kops, _ := kpath["op"].(map[string]any)
	kcreate, _ := kops["create"].(map[string]any)
	if tr, ok := kcreate["transform"].(map[string]any); ok && tr["req"] != nil {
		t.Errorf("kennel create guide transform req = %v, want none", tr["req"])
	}
}

// Mirrors the TS `guide-envelope` case's request transforms and kennel fields:
// a body that sends the record under one key gives the record's fields, not the
// wrapper, and the create's answer, its 201, gives the record's own.
func TestEnvelopeWrappedRequestFields(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "envelope-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "envelope-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "envelope", "def": "envelope-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}
	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	reqOf := func(ent string) any {
		e, _ := entities[ent].(map[string]any)
		opm, _ := e["op"].(map[string]any)
		o, _ := opm["create"].(map[string]any)
		pts, _ := o["points"].([]any)
		if len(pts) == 0 {
			return nil
		}
		pt, _ := pts[0].(map[string]any)
		tr, _ := pt["t"].(map[string]any)
		return tr["req"]
	}

	// A body wraps the record under the entity's name only when that is all
	// it holds.
	if got := reqOf("greenhouse"); got != "`reqdata`" {
		t.Errorf("greenhouse create req = %v, want reqdata", got)
	}
	if got := reqOf("kennel"); !reflect.DeepEqual(got, map[string]any{"kennel": "`reqdata`"}) {
		t.Errorf("kennel create req = %v, want {kennel: reqdata}", got)
	}

	kennel, _ := entities["kennel"].(map[string]any)
	fields, _ := kennel["fields"].(map[string]any)
	if got, want := sortedKeys(fields), []string{"breed", "id", "name"}; !reflect.DeepEqual(got, want) {
		t.Errorf("kennel fields = %v, want %v", got, want)
	}
}

// Mirrors the TS `guide-allof-envelope` case.
func TestGuideAllofEnvelope(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "allof-envelope-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "allof-envelope-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "allof-envelope", "def": "allof-envelope-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	resOf := func(ent, op string) any {
		e, _ := entities[ent].(map[string]any)
		opm, _ := e["op"].(map[string]any)
		o, _ := opm[op].(map[string]any)
		pts, _ := o["points"].([]any)
		if len(pts) == 0 {
			return nil
		}
		pt, _ := pts[0].(map[string]any)
		tr, _ := pt["t"].(map[string]any)
		return tr["res"]
	}
	fieldsOf := func(ent string) []string {
		e, _ := entities[ent].(map[string]any)
		fields, _ := e["fields"].(map[string]any)
		return sortedKeys(fields)
	}

	for _, c := range []struct{ ent, op, want string }{
		{"address", "list", "`body.data`"},
		{"address", "load", "`body`"},
		{"address", "remove", "`body`"},
		{"owner", "load", "`body`"},
		{"note", "list", "`body.data`"},
		{"plan", "list", "`body.value`"},
		{"plan", "load", "`body`"},
		{"plan", "update", "`body`"},
	} {
		if got := resOf(c.ent, c.op); got != c.want {
			t.Errorf("%s %s res = %v, want %s", c.ent, c.op, got, c.want)
		}
	}
	if got, want := fieldsOf("address"),
		[]string{"address_country", "address_line1", "address_zip", "id", "name"}; !reflect.DeepEqual(got, want) {
		t.Errorf("address fields = %v, want %v", got, want)
	}
	if got, want := fieldsOf("owner"), []string{"id", "name", "settings"}; !reflect.DeepEqual(got, want) {
		t.Errorf("owner fields = %v, want %v", got, want)
	}
	if got, want := fieldsOf("plan"), []string{"id", "location", "name", "properties", "type"}; !reflect.DeepEqual(got, want) {
		t.Errorf("plan fields = %v, want %v", got, want)
	}
}

// Mirrors the TS `guide-list-records` case.
func TestGuideListRecords(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "list-records-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "list-records-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "list-records", "def": "list-records-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	resOf := func(ent, op, path string) any {
		e, _ := entities[ent].(map[string]any)
		opm, _ := e["op"].(map[string]any)
		o, _ := opm[op].(map[string]any)
		pts, _ := o["points"].([]any)
		for _, p := range pts {
			pt, _ := p.(map[string]any)
			if pt["o"] == path {
				tr, _ := pt["t"].(map[string]any)
				return tr["res"]
			}
		}
		return nil
	}

	for _, c := range []struct{ ent, op, path, want string }{
		{"quote", "list", "/quote/random", "`body.episodes`"},
		{"competition", "list", "/competitions/{id}/matches", "`body.matches`"},
		{"competition", "list", "/competitions/{id}/teams", "`body.teams`"},
		{"scorer", "list", "/competitions/{id}/scorers", "`body.scorers`"},
		{"note", "list", "/notes", "`body.note`"},
		{"quote", "load", "/quote/{id}", "`body.quote`"},
		{"competition", "load", "/competitions/{id}", "`body`"},
		{"user", "list", "/users", "`body.users`"},
		{"user_role", "load", "/users/{id}/user-role", "`body.user_role`"},
		{"user_role", "list", "/user-roles", "`body.data`"},
	} {
		if got := resOf(c.ent, c.op, c.path); got != c.want {
			t.Errorf("%s %s %s res = %v, want %s", c.ent, c.op, c.path, got, c.want)
		}
	}

	// Its fields are the records it reads, not the lists beside them.
	user, _ := entities["user"].(map[string]any)
	fields, _ := user["fields"].(map[string]any)
	if got, want := sortedKeys(fields), []string{"email", "id", "name"}; !reflect.DeepEqual(got, want) {
		t.Errorf("user fields = %v, want %v", got, want)
	}
}

// Mirrors the TS `guide-well-known` case.
func TestGuideWellKnown(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "well-known-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "well-known-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "well-known", "def": "well-known-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	pathsOf := func(ent, op string) []string {
		out := []string{}
		e, _ := entities[ent].(map[string]any)
		opm, _ := e["op"].(map[string]any)
		o, _ := opm[op].(map[string]any)
		pts, _ := o["points"].([]any)
		for _, p := range pts {
			pt, _ := p.(map[string]any)
			out = append(out, safeStr(pt["o"]))
		}
		sort.Strings(out)
		return out
	}

	disco := "well_known_discovery_endpoints_for_agents_and_model_context"
	search := "artifact_search_endpoints_from_groups_and_versions_and_branches_and"
	admin := "registry_administration_endpoints_for_role_mappings_and_config"
	if got := sortedKeys(entities); !reflect.DeepEqual(got,
		[]string{"aaa_gnt", "aaa_kit", "abc", "agent", "agent_card", "artifact", search, search + "2",
			search + "3", "bcd", "cask", "cde", "crate", "db", "dbase", "dbset", "ds", "dsx", "dt",
			"dtn", "du", "dun", "ef", "efn", "efn2", "ent", "gh", "ghn", "gnt", "hive", "ij", "ijn",
			"kiln", "kit", "ledger", "mcp_tool", "nest", "note", "note2", "oven", "parcel", "pot",
			"qq", "qrs", "qrs_admin_qrs", "qrt", admin, admin + "2", "repo", "rr", "sched",
			"schema", "uv", "uvn", "vault", "well_known_agent", "well_known_cask",
			"well_known_crate", "well_known_db", "well_known_dbase", disco, disco + "2",
			disco + "3", "well_known_ds", "well_known_e", "well_known_hive", "well_known_ledger",
			"well_known_nest", "well_known_nest2", "well_known_qq", "well_known_qq2",
			"well_known_repo", "well_known_rr", "well_known_rr2", "widget", "xy", "xyn", "zzz"}) {
		t.Errorf("entities = %v", got)
	}
	for _, w := range res.Ctx.Warn.History() {
		if note := safeStr(w["note"]); strings.Contains(note, "same selector") {
			t.Errorf("warning: %s", note)
		}
	}
	for _, c := range []struct {
		ent, op string
		want    []string
	}{
		{"agent", "load", []string{"/well-known/agent.json"}},
		{"well_known_agent", "list", []string{"/well-known/agents"}},
		{"well_known_agent", "load", []string{"/well-known/agents/{groupId}/{artifactId}"}},
		{"mcp_tool", "list", []string{"/well-known/mcp-tools"}},
		{"mcp_tool", "load", []string{"/well-known/mcp-tools/{groupId}/{artifactId}"}},
		{"schema", "load", []string{"/well-known/schemas/{schemaType}/{version}"}},
		{"artifact", "load", []string{"/ids/contentIds/{contentId}", "/ids/globalIds/{globalId}"}},
		{"db", "load", []string{"/other/db"}},
		{"well_known_db", "load", []string{"/well-known/db", "/well-known/db/{id}"}},
		{"ledger", "create", []string{"/aaa/ledger/{id}/history"}},
		{"well_known_ledger", "load", []string{"/well-known/ledger/{id}"}},
		{"dbase", "create", []string{"/zzz/dbase/{id}/history"}},
		{"well_known_dbase", "load", []string{"/well-known/dbase", "/well-known/dbase/{id}"}},
		{"agent_card", "load", []string{"/well-known/agent-card.json"}},
		{"zzz", "load", []string{"/zzz/{id}/dbset"}},
		{"dbset", "load", []string{"/well-known/dbset/{id}"}},
		{"ds", "load", []string{"/aaa/ds/{id}"}},
		{"well_known_ds", "load", []string{"/well-known/ds/{id}"}},
		{"dtn", "load", []string{"/zzz/dtn"}},
		{"dt", "load", []string{"/well-known/dt/{id}"}},
		{"dun", "load", []string{"/aaa/dun"}},
		{"du", "load", []string{"/well-known/du/{id}"}},
		{"widget", "load", []string{"/zzz/vault/{id}"}},
		{"widget", "create", []string{"/zzz/vault/{id}/merge"}},
		{"vault", "load", []string{"/well-known/vault/{id}"}},
		{"repo", "load", []string{"/zzz/repo/{id}"}},
		{"well_known_repo", "load", []string{"/well-known/repo/{id}"}},
		{"cask", "load", []string{"/aaa/cask/{id}"}},
		{"well_known_cask", "load", []string{"/well-known/cask/{id}"}},
		{"parcel", "load", []string{"/crates/{id}"}},
		{"crate", "load", []string{"/zzz/crate/{id}"}},
		{"well_known_crate", "load", []string{"/well-known/crate/{id}"}},
		{"xy", "load", []string{"/zzz/xy"}},
		{"xyn", "load", []string{"/well-known/xyn/{id}"}},
		{"uv", "load", []string{"/aaa/uv"}},
		{"uvn", "load", []string{"/well-known/uvn/{id}"}},
		{"qq", "load", []string{"/aaa/qq"}},
		{"well_known_qq", "load", []string{"/well-known/qq/{id}"}},
		{"well_known_qq2", "load", []string{"/well-known/v2/qq/{id}"}},
		{"rr", "load", []string{"/aaa/rr"}},
		{"well_known_rr", "load", []string{"/zzz/well_known_rr/{id}"}},
		{"well_known_rr2", "load", []string{"/well-known/rr/{id}"}},
		{"ent", "load", []string{"/aaa/ent/{id}"}},
		{"well_known_e", "load", []string{"/well-known/e/{id}"}},
		{"gnt", "load", []string{"/well-known/g/{id}"}},
		{"aaa_gnt", "load", []string{"/zzz/gnt/{id}"}},
		{"efn", "load", []string{"/aaa/efn/{id}"}},
		{"ef", "load", []string{"/well-known/ef/{id}"}},
		{"efn2", "load", []string{"/zzz/efn2/{id}"}},
		{"ghn", "load", []string{"/aaa/ghn/{id}"}},
		{"gh", "load", []string{"/well-known/gh/{id}"}},
		{"ij", "load", []string{"/well-known/ij/{id}"}},
		{"ijn", "load", []string{"/zzz/ijn/{id}"}},
		{"abc", "load", []string{"/zzz/abc"}},
		{"bcd", "load", []string{"/lt/bcd/{id}"}},
		{disco, "load", []string{"/aaa/" + disco}},
		{disco + "2", "load", []string{"/lt/abc/{id}"}},
		{disco + "3", "load", []string{"/lt/v2/abc/{id}"}},
		{search, "load", []string{"/lu/abc/{id}"}},
		{search + "2", "load", []string{"/lu/v2/abc/{id}"}},
		{search + "2", "create", []string{"/lu/v2/abc/{id}/merge"}},
		{search + "3", "load", []string{"/lu/v3/abc/{id}"}},
		{admin, "load", []string{"/zzz/" + admin}},
		{admin + "2", "load", []string{"/lv/abc/{id}"}},
		{"cde", "load", []string{"/lv/cde/{id}"}},
		{"nest", "load", []string{"/aaa/nest"}},
		{"well_known_nest", "load", []string{"/well-known/nest/v2/nest/{id}"}},
		{"well_known_nest2", "load", []string{"/well-known/nest/{id}"}},
		{"hive", "load", []string{"/well-known/hive/v2/hive/{id}"}},
		{"well_known_hive", "load", []string{"/well-known/hive/{id}"}},
		{"note", "create", []string{"/note/send", "/notes"}},
		{"note", "load", []string{"/notes/{id}"}},
		{"note", "remove", []string{"/notes/{id}"}},
		{"note2", "load", []string{"/v2/notes/{id}"}},
		{"sched", "load", []string{"/notes/sched"}},
		{"sched", "remove", []string{"/notes/sched/{id}"}},
		{"oven", "load", []string{"/kilns/{id}"}},
		{"pot", "list", []string{"/zzz/pots"}},
		{"pot", "load", []string{"/zzz/pots/{id}"}},
		{"kiln", "load", []string{"/well-known/kiln/{id}"}},
		{"qrs", "load", []string{"/well-known/qrs/{id}"}},
		{"qrs_admin_qrs", "load", []string{"/zzz/qrs/{id}"}},
		{"qrt", "load", []string{"/zzz/qrt/{id}"}},
		{"kit", "load", []string{"/well-known/kit/{id}"}},
		{"kit", "create", []string{"/well-known/kit/{id}/merge"}},
		{"aaa_kit", "load", []string{"/aaa/kit/{id}"}},
	} {
		if got := pathsOf(c.ent, c.op); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s %s paths = %v, want %v", c.ent, c.op, got, c.want)
		}
	}
}

// Mirrors the TS `guide-trailing-key` case.
// Mirrors the TS `guide-wrapper-name` case.
func TestGuideWrapperName(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "wrapper-name-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "wrapper-name-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "wrapper-name", "def": "wrapper-name-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	entities, _ := res.Guide["entity"].(map[string]any)
	loadRes := func(ent, path string) any {
		e, _ := entities[ent].(map[string]any)
		paths, _ := e["path"].(map[string]any)
		pd, _ := paths[path].(map[string]any)
		ops, _ := pd["op"].(map[string]any)
		load, _ := ops["load"].(map[string]any)
		tr, _ := load["transform"].(map[string]any)
		return tr["res"]
	}
	if got := loadRes("hive", "/hives/{id}"); got != "`body.hive`" {
		t.Errorf("hive load transform res = %v, want body.hive", got)
	}
	if got := loadRes("garden", "/gardens/{id}"); got != nil {
		t.Errorf("garden load transform res = %v, want none", got)
	}
}

// Mirrors the TS `guide-composed-scalar` case.
func TestGuideComposedScalar(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "composed-scalar-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "composed-scalar-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "composed-scalar", "def": "composed-scalar-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	pointT := func(ent, opname, key string) any {
		e, _ := entities[ent].(map[string]any)
		ops, _ := e["op"].(map[string]any)
		op, _ := ops[opname].(map[string]any)
		points, _ := op["points"].([]any)
		if len(points) == 0 {
			return nil
		}
		point, _ := points[0].(map[string]any)
		tr, _ := point["t"].(map[string]any)
		return tr[key]
	}
	for _, c := range []struct {
		ent, op, key string
		want         any
	}{
		{"thing", "load", "res", "`body`"},
		{"badge", "load", "res", "`body`"},
		{"label", "load", "res", "`body`"},
		{"label", "create", "res", "`body`"},
		{"label", "create", "req", "`reqdata`"},
		{"sample", "list", "res", "`body.data`"},
	} {
		if got := pointT(c.ent, c.op, c.key); got != c.want {
			t.Errorf("%s %s %s = %v, want %v", c.ent, c.op, c.key, got, c.want)
		}
	}

	// The fields are the record's, not those of a value it holds.
	for ent, want := range map[string]string{
		"thing": "id,status",
		"badge": "id,status",
		"label": "color,id,label",
	} {
		e, _ := entities[ent].(map[string]any)
		fields, _ := e["fields"].(map[string]any)
		if got := strings.Join(sortedKeys(fields), ","); got != want {
			t.Errorf("%s fields = %s, want %s", ent, got, want)
		}
	}
}

// Mirrors the TS `guide-page-param` case.
func TestGuidePageParam(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "page-param-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "page-param-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "page-param", "def": "page-param-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	points := func(ent string) []string {
		e, _ := entities[ent].(map[string]any)
		ops, _ := e["op"].(map[string]any)
		var out []string
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			pts, _ := op["points"].([]any)
			for _, p := range pts {
				pt, _ := p.(map[string]any)
				tr, _ := pt["t"].(map[string]any)
				var params []string
				if g, ok := pt["g"].(map[string]any); ok {
					for _, a := range argsParamList(g["params"]) {
						params = append(params, fmt.Sprint(a["or"])+">"+fmt.Sprint(a["n"]))
					}
				}
				sort.Strings(params)
				out = append(out, strings.Join([]string{opname, fmt.Sprint(pt["m"]), fmt.Sprint(pt["o"]),
					fmt.Sprint(tr["res"]), strings.Join(params, ",")}, " "))
			}
		}
		return out
	}

	for ent, want := range map[string][]string{
		"press_release": {"list GET /press-releases/{currency} `body.data` currency>currency"},
		"article":       {"list GET /news/{tagId} `body` tagId>tag_id"},
		"agent":         {"list GET /agents/{id} `body` id>id"},
		"data":          {"list GET /boxes/{boxId}/data/{sensorId} `body` boxId>box_id,sensorId>sensor_id"},
		"repo": {"create POST /repos/{owner} `body` owner>owner",
			"list GET /repos/{owner} `body.items` owner>owner"},
		"team": {"load GET /teams/{teamId} `body` teamId>id"},
		"crew": {"list GET /crews `body` ", "load GET /crews/{crewId} `body` crewId>id"},
		// The menu answers no record of its own, so it is a view of the restaurant.
		"restaurant": {"load GET /restaurants/{id} `body` id>id",
			"load GET /restaurants/{id}/menu `body` id>id"},
		"user_profile": {"load GET /users/{userId}/profile `body` userId>user_id",
			"update PUT /users/{userId}/profile `body` userId>user_id"},
		"id_info": {"load GET /id/{id}/info `body` id>id"},
	} {
		if got := points(ent); !reflect.DeepEqual(got, want) {
			t.Errorf("%s points = %q, want %q", ent, got, want)
		}
	}

	for _, ent := range []string{"press_release", "data", "repo", "user_profile"} {
		if e, _ := entities[ent].(map[string]any); e["id"] != nil {
			t.Errorf("%s id = %v, want none", ent, e["id"])
		}
	}
	box, _ := entities["box"].(map[string]any)
	if got := box["id"]; !reflect.DeepEqual(got, map[string]any{"name": "id", "field": "_id"}) {
		t.Errorf("box id = %v, want field _id", got)
	}
	boxFields, _ := box["fields"].(map[string]any)
	if got := strings.Join(sortedKeys(boxFields), ","); got != "_id,name" {
		t.Errorf("box fields = %s, want _id,name", got)
	}
	team, _ := entities["team"].(map[string]any)
	if got := team["id"]; !reflect.DeepEqual(got, map[string]any{"name": "id", "field": "id"}) {
		t.Errorf("team id = %v, want field id", got)
	}
	pr, _ := entities["press_release"].(map[string]any)
	prFields, _ := pr["fields"].(map[string]any)
	if got := strings.Join(sortedKeys(prFields), ","); got != "date,title,url" {
		t.Errorf("press_release fields = %s, want date,title,url", got)
	}
}

// Mirrors the TS `guide-filter-param` case.
func TestGuideFilterParam(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "filter-param-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "filter-param-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "filter-param", "def": "filter-param-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	points := func(ent string) []string {
		e, _ := entities[ent].(map[string]any)
		ops, _ := e["op"].(map[string]any)
		var out []string
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			pts, _ := op["points"].([]any)
			for _, p := range pts {
				pt, _ := p.(map[string]any)
				var params []string
				if g, ok := pt["g"].(map[string]any); ok {
					for _, a := range argsParamList(g["params"]) {
						params = append(params, fmt.Sprint(a["or"])+">"+fmt.Sprint(a["n"]))
					}
				}
				sort.Strings(params)
				out = append(out, strings.Join([]string{opname, fmt.Sprint(pt["m"]), fmt.Sprint(pt["o"]),
					strings.Join(params, ",")}, " "))
			}
		}
		return out
	}

	for ent, want := range map[string][]string{
		"catalogue": {"load GET /catalogue/{currency} currency>currency"},
		"region":    {"load GET /regions/{country} country>country"},
		"quote":     {"load GET /random/quote/{category} category>category"},
		"joke":      {"load GET /random/joke/{category} category>category"},
		"label":     {"load GET /labels/{lang} lang>id"},
		"team":      {"load GET /teams/{teamId} teamId>id"},
	} {
		if got := points(ent); !reflect.DeepEqual(got, want) {
			t.Errorf("%s points = %q, want %q", ent, got, want)
		}
	}

	for ent, want := range map[string]string{
		"catalogue": "name,unit",
		"region":    "name,population",
		"quote":     "author,text",
		"joke":      "category,id,joke",
	} {
		e, _ := entities[ent].(map[string]any)
		fields, _ := e["fields"].(map[string]any)
		if got := strings.Join(sortedKeys(fields), ","); got != want {
			t.Errorf("%s fields = %s, want %s", ent, got, want)
		}
	}
	for _, ent := range []string{"catalogue", "region", "quote"} {
		e, _ := entities[ent].(map[string]any)
		if id, has := e["id"]; has {
			t.Errorf("%s id = %v, want none", ent, id)
		}
	}
	for _, ent := range []string{"joke", "team"} {
		e, _ := entities[ent].(map[string]any)
		if id, _ := e["id"].(map[string]any); id["field"] != "id" {
			t.Errorf("%s id = %v, want field id", ent, id)
		}
	}

	route := map[string]string{}
	for _, name := range sortedKeys(entities) {
		e, _ := entities[name].(map[string]any)
		idField := "-"
		if id, ok := e["id"].(map[string]any); ok {
			idField = fmt.Sprint(id["field"])
		}
		ops, _ := e["op"].(map[string]any)
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			pts, _ := op["points"].([]any)
			for _, p := range pts {
				pt, _ := p.(map[string]any)
				var params []string
				if g, ok := pt["g"].(map[string]any); ok {
					for _, a := range argsParamList(g["params"]) {
						params = append(params, fmt.Sprint(a["or"])+">"+fmt.Sprint(a["n"]))
					}
				}
				sort.Strings(params)
				route[fmt.Sprint(pt["m"])+" "+fmt.Sprint(pt["o"])] =
					opname + " " + strings.Join(params, ",") + " id=" + idField
			}
		}
	}
	for _, row := range [][2]string{
		{"GET /riddle/{category}", "load category>category id=id"},
		{"GET /cat/{tag}", "load tag>tag id=id"},
		{"GET /emoji/{group-name}", "load group-name>group_name id=-"},
		{"GET /api/find/{name}", "load name>name id=id"},
		{"GET /movies/search/{query}", "load query>query id=-"},
		{"GET /pokemon/{name}", "load name>id id=name"},
		{"GET /categories/{category}", "load category>id id=id"},
		{"GET /settings/{type}", "load type>id id=type"},
		{"PUT /settings/{type}", "update type>id id=type"},
		{"GET /members/lookup/{member_id}", "load member_id>id id=id"},
	} {
		if got := route[row[0]]; got != row[1] {
			t.Errorf("%s = %q, want %q", row[0], got, row[1])
		}
	}
}

// Mirrors the TS `generate-leaves-the-model` case.
func TestGenerateLeavesTheModel(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "filter-param-")
	model := map[string]any{"name": "filter-param", "def": "filter-param-def.json"}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "filter-param-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": model,
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}
	if want := map[string]any{"name": "filter-param", "def": "filter-param-def.json"}; !reflect.DeepEqual(model, want) {
		t.Errorf("model = %v, want %v", model, want)
	}
}

// Mirrors the TS `guide-page-meta` case.
func TestGuidePageMeta(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "page-meta-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "page-meta-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "page-meta", "def": "page-meta-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	read := func(ent, opname string) []any {
		e, _ := entities[ent].(map[string]any)
		ops, _ := e["op"].(map[string]any)
		op, _ := ops[opname].(map[string]any)
		pts, _ := op["points"].([]any)
		out := []any{}
		for _, p := range pts {
			pt, _ := p.(map[string]any)
			tr, _ := pt["t"].(map[string]any)
			out = append(out, map[string]any{"res": tr["res"], "page": tr["page"]})
		}
		return out
	}
	page := func(res string, page map[string]any) []any {
		var want any
		if page != nil {
			want = page
		}
		return []any{map[string]any{"res": res, "page": want}}
	}

	for _, c := range []struct {
		ent, op string
		want    []any
	}{
		{"email", "list", page("`body.data`", map[string]any{
			"cursor": "`body.next_cursor`", "more": "`body.has_more`"})},
		{"form", "list", page("`body.items`", map[string]any{
			"total": "`body.total`", "more": "`body.hasMore`", "size": "`body.limit`"})},
		{"result", "list", page("`body.results`", map[string]any{
			"total": "`body.count`", "next": "`body.next`"})},
		{"entry", "list", page("`body.entries`", map[string]any{"total": "`body.total`"})},
		{"order", "list", page("`body.data`", map[string]any{
			"total": "`body.meta.total`", "cursor": "`body.meta.next_cursor`", "next": "`body.links.next`"})},
		{"course", "list", page("`body.data`", map[string]any{
			"total": "`body.meta.totalItems`", "next": "`body._links.next`",
			"pages": "`body.meta.totalPages`", "size": "`body.meta.itemsPerPage`"})},
		{"node", "list", page("`body.nodes`", map[string]any{
			"cursor": "`body.pageInfo.endCursor`", "more": "`body.pageInfo.hasNextPage`"})},
		{"stat", "load", page("`body`", nil)},
	} {
		if got := read(c.ent, c.op); !jsonEqual(got, c.want) {
			t.Errorf("%s %s = %v, want %v", c.ent, c.op, got, c.want)
		}
	}
}

// Mirrors the TS `guide-page-side` case.
func TestGuidePageSide(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "page-side-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "page-side-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "page-side", "def": "page-side-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	entities, _ := res.Guide["entity"].(map[string]any)
	opRes := func(ent, path, opname string) any {
		e, _ := entities[ent].(map[string]any)
		paths, _ := e["path"].(map[string]any)
		pd, _ := paths[path].(map[string]any)
		ops, _ := pd["op"].(map[string]any)
		op, _ := ops[opname].(map[string]any)
		tr, _ := op["transform"].(map[string]any)
		return tr["res"]
	}
	for _, c := range []struct {
		ent, path, op string
		want          any
	}{
		{"metric", "/metrics", "list", "`body.data`"},
		{"notification", "/notifications", "list", "`body.data`"},
		{"preference", "/preferences", "list", "`body.workflows`"},
		{"rollup", "/rollups", "list", "`body.statuses`"},
		{"branch", "/branches", "list", "`body.branches`"},
		{"job", "/jobs", "create", "`body.data`"},
		{"job", "/jobs/{id}", "load", "`body.data`"},
		{"export", "/exports", "create", "`body.data`"},
		{"timeline", "/timeline", "list", "`body.results`"},
		{"document", "/documents/{id}", "load", "`body.data`"},
		{"character", "/characters", "list", "`body.data`"},
		{"character", "/characters/{id}", "load", "`body.data`"},
	} {
		if got := opRes(c.ent, c.path, c.op); got != c.want {
			t.Errorf("%s %s transform res = %v, want %v", c.ent, c.op, got, c.want)
		}
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	ments, _ := kit["entity"].(map[string]any)
	for ent, want := range map[string]string{
		"export":    "format,id,state,url",
		"document":  "id,title",
		"character": "_id,name",
	} {
		e, _ := ments[ent].(map[string]any)
		fields, _ := e["fields"].(map[string]any)
		if got := strings.Join(sortedKeys(fields), ","); got != want {
			t.Errorf("%s fields = %s, want %s", ent, got, want)
		}
	}
	character, _ := ments["character"].(map[string]any)
	if got, _ := character["id"].(map[string]any); got["field"] != "_id" {
		t.Errorf("character id = %v, want field _id", got)
	}
}

// Mirrors the TS `guide-composed-part` case.
func TestGuideComposedPart(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "composed-part-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "composed-part-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "composed-part", "def": "composed-part-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	entities, _ := res.Guide["entity"].(map[string]any)
	opRes := func(ent, path, opname string) any {
		e, _ := entities[ent].(map[string]any)
		paths, _ := e["path"].(map[string]any)
		pd, _ := paths[path].(map[string]any)
		ops, _ := pd["op"].(map[string]any)
		op, _ := ops[opname].(map[string]any)
		tr, _ := op["transform"].(map[string]any)
		return tr["res"]
	}
	for _, c := range []struct {
		ent, path, op string
		want          any
	}{
		{"project", "/projects", "create", "`body.project`"},
		{"project", "/projects/{project_id}", "load", "`body.project`"},
		{"project", "/projects/{project_id}", "patch", "`body.project`"},
		{"project", "/projects/{project_id}", "remove", "`body.project`"},
		{"widget", "/widgets/{widget_id}", "load", nil},
	} {
		if got := opRes(c.ent, c.path, c.op); got != c.want {
			t.Errorf("%s %s transform res = %v, want %v", c.ent, c.op, got, c.want)
		}
	}
}

func TestGuideTrailingKey(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "trailing-key-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "trailing-key-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "trailing-key", "def": "trailing-key-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	renames := func(ent, path string) map[string]any {
		e, _ := gents[ent].(map[string]any)
		paths, _ := e["path"].(map[string]any)
		pd, _ := paths[path].(map[string]any)
		rename, _ := pd["rename"].(map[string]any)
		param, _ := rename["param"].(map[string]any)
		return param
	}
	if got, want := renames("runner_group", "/orgs/{org}/runner-groups/{runner_group_id}"),
		(map[string]any{"org": "org_id", "runner_group_id": "id"}); !reflect.DeepEqual(got, want) {
		t.Errorf("runner_group renames = %v, want %v", got, want)
	}
	if got, want := renames("user", "/user_groups/{id}/users/{uid}"),
		(map[string]any{"id": "user_group_id", "uid": "id"}); !reflect.DeepEqual(got, want) {
		t.Errorf("user renames = %v, want %v", got, want)
	}

	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	params := func(ent, op string) []string {
		e, _ := entities[ent].(map[string]any)
		opm, _ := e["op"].(map[string]any)
		o, _ := opm[op].(map[string]any)
		pts, _ := o["points"].([]any)
		if len(pts) == 0 {
			return nil
		}
		g, _ := pts[0].(map[string]any)["g"].(map[string]any)
		list, _ := g["params"].([]any)
		out := []string{}
		for _, a := range list {
			am, _ := a.(map[string]any)
			out = append(out, safeStr(am["or"])+">"+safeStr(am["n"]))
		}
		sort.Strings(out)
		return out
	}
	for _, op := range []string{"load", "update"} {
		if got, want := params("runner_group", op), []string{"org>org_id", "runner_group_id>id"}; !reflect.DeepEqual(got, want) {
			t.Errorf("runner_group %s params = %v, want %v", op, got, want)
		}
	}
	for _, op := range []string{"create", "remove"} {
		if got, want := params("user", op), []string{"id>user_group_id", "uid>id"}; !reflect.DeepEqual(got, want) {
			t.Errorf("user %s params = %v, want %v", op, got, want)
		}
	}
}

// Mirrors the TS `guide-blank-segment` case.
func TestGuideBlankSegment(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/blank-segment-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "blank-segment-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: stageGuideEntry(t, t.TempDir(), "blank-segment-"), OutPrefix: "blank-segment-", Strategy: "heuristic01"},
		Def:  parsed, Note: map[string]any{}, Warn: MakeWarner("test", nil), Work: map[string]any{},
	}
	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)

	pathdesc := func(path string) map[string]any {
		for _, name := range sortedKeys(entities) {
			ent, _ := entities[name].(map[string]any)
			paths, _ := ent["path"].(map[string]any)
			if pd, ok := paths[path].(map[string]any); ok {
				return pd
			}
		}
		t.Fatalf("no entity holds %s", path)
		return nil
	}
	idOf := func(path string) []string {
		rename, _ := pathdesc(path)["rename"].(map[string]any)
		param, _ := rename["param"].(map[string]any)
		out := []string{}
		for _, orig := range sortedKeys(param) {
			if param[orig] == "id" {
				out = append(out, orig)
			}
		}
		return out
	}

	for path, want := range map[string][]string{
		"/orders/-/{order_id}/lines/{line_id}": {"line_id"},
		"/orders/-/{order}/notes/{note_id}":    {"note_id"},
		"/orders/-/{order_id}/refund":          {},
	} {
		if got := idOf(path); !reflect.DeepEqual(got, want) {
			t.Errorf("%s renamed to id: %v, want %v", path, got, want)
		}
	}
	action, _ := pathdesc("/orders/-/{order_id}/refund")["action"].(map[string]any)
	if len(action) != 0 {
		t.Errorf("refund actions = %v, want none", sortedKeys(action))
	}
}

// Mirrors the TS `guide-auth-exchange` case, and writes the base guide that
// case writes to ts/test/auth-exchange/guide/base-guide.aontu.
func TestGuideAuthExchange(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	ad := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"})
	res, err := ad.Generate(map[string]any{
		"model": map[string]any{"name": "auth-exchange", "def": "auth-exchange-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/auth-exchange"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	if got := strings.Join(sortedKeys(gents), ","); got != "session,token,widget" {
		t.Fatalf("guide entities = %s", got)
	}
	for name, want := range map[string]bool{"session": true, "token": false, "widget": true} {
		if got := guideActive(gents[name]); got != want {
			t.Errorf("guide entity %s active = %v, want %v", name, got, want)
		}
	}

	want, err := os.ReadFile("../ts/test/auth-exchange/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	ops := map[string]string{}
	for _, name := range sortedKeys(entities) {
		ent, _ := entities[name].(map[string]any)
		op, _ := ent["op"].(map[string]any)
		ops[name] = strings.Join(sortedKeys(op), "/")
	}
	wantOps := map[string]string{"session": "create/load", "widget": "create/list/load/remove"}
	if !reflect.DeepEqual(ops, wantOps) {
		t.Errorf("model entity ops = %v, want %v", ops, wantOps)
	}
}

// Mirrors the TS `guide-sharing` case.
func TestGuideSharing(t *testing.T) {
	src, err := os.ReadFile("../ts/test/def/sharing-def.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse("OpenAPI", string(src), map[string]string{"file": "sharing-def.json"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: stageGuideEntry(t, t.TempDir(), "sharing-"), OutPrefix: "sharing-", Strategy: "heuristic01"},
		Def:  parsed, Note: map[string]any{}, Warn: MakeWarner("test", nil), Work: map[string]any{},
	}
	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}
	guide, _ := guideResult["guide"].(map[string]any)
	entities, _ := guide["entity"].(map[string]any)

	got := map[string]string{}
	for _, name := range sortedKeys(entities) {
		routes := []string{}
		ent, _ := entities[name].(map[string]any)
		paths, _ := ent["path"].(map[string]any)
		for path, pd := range paths {
			pm, _ := pd.(map[string]any)
			ops, _ := pm["op"].(map[string]any)
			for _, op := range ops {
				om, _ := op.(map[string]any)
				routes = append(routes, safeStr(om["method"])+" "+path)
			}
		}
		sort.Strings(routes)
		got[name] = strings.Join(routes, ", ")
	}
	want := map[string]string{
		"ack":                "PUT /orgs/{org}/actions/secrets/{name}, PUT /orgs/{org}/dependabot/secrets/{name}",
		"counter":            "GET /stats/daily",
		"enforce_admin":      "GET /settings/enforce_admins",
		"job":                "GET /jobs, GET /jobs/{id}, POST /jobs/{id}/rerun",
		"metric":             "GET /metrics",
		"memo":               "GET /notes, GET /notes/{id}, GET /users/{uid}/starred_notes",
		"package":            "GET /packages/{pid}/digest, GET /packages/{pid}/download_urls",
		"recipe":             "GET /recipes/{rid}/digest, GET /recipes/{rid}/download_urls",
		"removal":            "DELETE /accounts/{aid}/bank_accounts/{id}, DELETE /accounts/{aid}/external_accounts/{id}",
		"required_signature": "GET /settings/required_signatures",
		"stat":               "GET /stats",
		"variable":           "POST /orgs/{org}/actions/variables",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entity routes = %v, want %v", got, want)
	}

	job, _ := entities["job"].(map[string]any)
	jobPaths, _ := job["path"].(map[string]any)
	rerun, _ := jobPaths["/jobs/{id}/rerun"].(map[string]any)
	if actions, _ := rerun["action"].(map[string]any); actions["rerun"] == nil {
		t.Errorf("rerun is not an action on job: %v", rerun)
	}
}

// Mirrors the TS `guide-path-item-keys` case, and requires the base guide that
// case writes to ts/test/path-item-keys/guide/base-guide.aontu.
func TestGuidePathItemKeys(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "path-item-keys", "def": "path-item-keys-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/path-item-keys"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	if got := strings.Join(sortedKeys(gents), ","); got != "crate,release" {
		t.Errorf("guide entities = %s, want crate,release", got)
	}

	want, err := os.ReadFile("../ts/test/path-item-keys/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	ops := map[string]string{}
	for _, name := range sortedKeys(entities) {
		ent, _ := entities[name].(map[string]any)
		op, _ := ent["op"].(map[string]any)
		ops[name] = strings.Join(sortedKeys(op), "/")
	}
	wantOps := map[string]string{"crate": "load/remove", "release": "load"}
	if !reflect.DeepEqual(ops, wantOps) {
		t.Errorf("model entity ops = %v, want %v", ops, wantOps)
	}

	// The path item's servers reach its points.
	wantJSON(t, "servers", pointServersByRoute(entities),
		`{"crate.load GET /crates/{crate_id}":[{"url":"https://crates.example.com/api"}],`+
			`"crate.remove DELETE /crates/{crate_id}":[{"url":"https://crates.example.com/api"}],`+
			`"release.load GET /crates/{crate_id}/versions/{version_id}":null}`)
}

// Mirrors the TS `guide-collection-merge` case, and requires the base guide
// that case writes to ts/test/collection-merge/guide/base-guide.aontu.
func TestGuideCollectionMerge(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "collection-merge", "def": "collection-merge-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/collection-merge"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	if got := strings.Join(sortedKeys(gents), ","); got != "key" {
		t.Errorf("guide entities = %s, want key", got)
	}
	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	if got := strings.Join(sortedKeys(entities), ","); got != "key" {
		t.Errorf("model entities = %s, want key", got)
	}

	want, err := os.ReadFile("../ts/test/collection-merge/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-version-actions` case, and requires the base guide
// that case writes to ts/test/version-actions/guide/base-guide.aontu.
func TestGuideVersionActions(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "version-actions", "def": "version-actions-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/version-actions"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	if got := strings.Join(sortedKeys(gents), ","); got != "thing" {
		t.Errorf("guide entities = %s, want thing", got)
	}

	want, err := os.ReadFile("../ts/test/version-actions/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-subresource-fold` case, and requires the base guide
// that case writes to ts/test/subresource-fold/guide/base-guide.aontu.
func TestGuideSubresourceFold(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "subresource-fold", "def": "subresource-fold-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/subresource-fold"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	want := "call_route,call_route_allowed_caller,call_route_option"
	if got := strings.Join(sortedKeys(gents), ","); got != want {
		t.Errorf("guide entities = %s, want %s", got, want)
	}

	wantGuide, err := os.ReadFile("../ts/test/subresource-fold/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(wantGuide) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-same-path-join` case: a tag-named method that joins
// its path's read leaves the read's actions alone.
func TestGuideSamePathJoin(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "same-path-join", "def": "same-path-join-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/same-path-join"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	want := "org,secret,widget"
	if got := strings.Join(sortedKeys(gents), ","); got != want {
		t.Errorf("guide entities = %s, want %s", got, want)
	}

	wantGuide, err := os.ReadFile("../ts/test/same-path-join/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(wantGuide) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-item-record` case.
func TestGuideItemRecord(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "item-record", "def": "item-record-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/item-record"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	if got, want := strings.Join(sortedKeys(gents), ","), "domain,export,instance,repo,repository_invitation,runner,simulation_run,starred,team,team_invitation,thing,widget,worker"; got != want {
		t.Errorf("guide entities = %s, want %s", got, want)
	}

	want, err := os.ReadFile("../ts/test/item-record/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-action-create` case: a create made only of actions on
// the record joins the entity's own update, and with none to join it stays,
// with a warning.
func TestGuideActionCreate(t *testing.T) {
	folder := t.TempDir()
	entry, err := os.ReadFile("../ts/test/action-create/guide/guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	if err := writeGuideEntry(folder, "", string(entry)); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "action-create", "def": "action-create-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/action-create"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	want, err := os.ReadFile("../ts/test/action-create/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	points := func(ename string, opname string) []string {
		ent, _ := entities[ename].(map[string]any)
		ops, _ := ent["op"].(map[string]any)
		mop, _ := ops[opname].(map[string]any)
		list, _ := mop["points"].([]any)
		out := []string{}
		for _, pt := range list {
			mpoint, _ := pt.(map[string]any)
			q, _ := mpoint["q"].(map[string]any)
			action, _ := q["$action"].(string)
			out = append(out, fmt.Sprintf("%v %v %s", mpoint["m"], mpoint["o"], action))
		}
		return out
	}

	if got := points("domain", "create"); len(got) != 0 {
		t.Errorf("the revoke action still stands as a create: %v", got)
	}
	if got, want := strings.Join(points("domain", "update"), "\n"),
		"PATCH /domains/{domain_id} \nPOST /domains/{domain_id}/revoke revoke"; got != want {
		t.Errorf("domain update\ngot\n%s\nwant\n%s", got, want)
	}
	// The moved point keeps what its guide op, still create's, says of it.
	ent, _ := entities["domain"].(map[string]any)
	ops, _ := ent["op"].(map[string]any)
	update, _ := ops["update"].(map[string]any)
	upts, _ := update["points"].([]any)
	lives := []string{}
	for _, pt := range upts {
		mpoint, _ := pt.(map[string]any)
		lives = append(lives, fmt.Sprintf("%v", mpoint["li"]))
	}
	if got := strings.Join(lives, ","); got != "<nil>,false" {
		t.Errorf("domain update live hints = %s, want <nil>,false", got)
	}
	if got, want := strings.Join(points("token", "create"), "\n"),
		"POST /tokens/{token_id}/revoke revoke"; got != want {
		t.Errorf("token create\ngot\n%s\nwant\n%s", got, want)
	}

	notes := []string{}
	for _, w := range res.Ctx.Warn.History() {
		note, _ := w["note"].(string)
		notes = append(notes, note)
	}
	if got, want := strings.Join(notes, "\n"),
		"Create on entity=token has no route of its own, only the action revoke, so a create must name it with $action. Set the route's op in the guide if it is not a create."; got != want {
		t.Errorf("warnings\ngot\n%s\nwant\n%s", got, want)
	}
}

// Mirrors the TS `guide-request-paths` case: the same points and warnings, and
// the base guide that case writes to ts/test/request-paths/guide/.
func TestGuideRequestPaths(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "request-paths", "def": "request-paths-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/request-paths"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	want, err := os.ReadFile("../ts/test/request-paths/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}

	type pointView struct {
		M string `json:"m"`
		O string `json:"o"`
		S []struct {
			Lit string  `json:"lit"`
			Var *string `json:"var"`
		} `json:"s"`
		G map[string][]struct {
			N  string `json:"n"`
			Or string `json:"or"`
		} `json:"g"`
		Q struct {
			Exist  []string `json:"exist"`
			Action string   `json:"$action"`
		} `json:"q"`
	}
	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)
	points := []string{}
	for _, ename := range sortedKeys(entities) {
		ent, _ := entities[ename].(map[string]any)
		ops, _ := ent["op"].(map[string]any)
		for _, opname := range sortedKeys(ops) {
			mop, _ := ops[opname].(map[string]any)
			list, _ := mop["points"].([]any)
			for _, pt := range list {
				var view pointView
				if err := json.Unmarshal([]byte(asJSON(pt)), &view); err != nil {
					t.Fatal(err)
				}
				segs := []string{}
				for _, s := range view.S {
					if s.Var != nil {
						segs = append(segs, "<"+*s.Var+">")
					} else {
						segs = append(segs, s.Lit)
					}
				}
				args := func(kind string) string {
					out := []string{}
					for _, arg := range view.G[kind] {
						out = append(out, arg.N+":"+arg.Or)
					}
					return strings.Join(out, ",")
				}
				points = append(points, ename+"."+opname+" "+view.M+" "+view.O+
					" s="+strings.Join(segs, "/")+" params="+args("params")+" query="+args("query")+
					" exist="+strings.Join(view.Q.Exist, ",")+" action="+view.Q.Action)
			}
		}
	}
	if got, want := strings.Join(points, "\n"), strings.Join(requestPathsPoints, "\n"); got != want {
		t.Errorf("points\ngot\n%s\nwant\n%s", got, want)
	}

	notes := []string{}
	for _, w := range res.Ctx.Warn.History() {
		note, _ := w["note"].(string)
		notes = append(notes, note)
	}
	if got, want := strings.Join(notes, "\n"), strings.Join(requestPathsWarnings, "\n"); got != want {
		t.Errorf("warnings\ngot\n%s\nwant\n%s", got, want)
	}
}

var requestPathsPoints = []string{
	"board.load GET /boards/{boardId} s=boards/<id> params=id:boardId query= exist=id action=",
	"board.update PUT /boards/{boardId}/{fileName}.json s=boards/<board_id>/{file_name}.json params=board_id:boardId,file_name:fileName query= exist=board_id,file_name action=",
	"message.create POST /messages/{messageId}/cancel s=messages/<id>/cancel params=id:messageId query= exist=id action=cancel",
	"message.list GET /messages s=messages params= query= exist= action=",
	"message.load GET /messages/{messageId} s=messages/<id> params=id:messageId query= exist=id action=",
	"message.load GET /messages/count s=messages/count params= query= exist= action=count",
	"permission.list GET /contacts/groups/{groupId}/permissions s=contacts/groups/<group_id>/permissions params=group_id:groupId query= exist=group_id action=",
	"permission.load GET /contacts/groups/{groupId}/permissions/{username} s=contacts/groups/<group_id>/permissions/<id> params=group_id:groupId,id:username query=verbose:verbose exist=group_id,id action=",
	"permission.remove DELETE /contacts/groups/{groupId}/permissions/{username} s=contacts/groups/<group_id>/permissions/<id> params=group_id:groupId,id:username query= exist=group_id,id action=",
	"permission.update PUT /contacts/groups/{groupId}/permissions/{username} s=contacts/groups/<group_id>/permissions/<id> params=group_id:groupId,id:username query= exist=group_id,id action=",
	"schedule.create POST /schedules/{scheduleId}:cancel s=schedules/{id}:cancel params=id:scheduleId query= exist=id action=cancel",
	"schedule.list GET /schedules s=schedules params= query= exist= action=",
	"schedule.load GET /schedules/{scheduleId} s=schedules/<id> params=id:scheduleId query= exist=id action=",
	"schedule.load GET /schedules:count s=schedules:count params= query= exist= action=count",
	"schedule.remove DELETE /schedules s=schedules params= query= exist= action=",
	"state.load GET /states/{stateAbbreviation}.json s=states/{id}.json params=id:stateAbbreviation query= exist=id action=",
	"thread.list GET /{board}/thread/{threadId}.json s=<board>/thread/{thread_id}.json params=board:board,thread_id:threadId query= exist=board,thread_id action=",
	"world.load GET /image/world/{worldTileName}{tileX}-{tileY}-0.png s=image/world/{world_tile_name}{tile_x}-{tile_y}-0.png params=tile_x:tileX,tile_y:tileY,world_tile_name:worldTileName query= exist=tile_x,tile_y,world_tile_name action=",
}

var requestPathsWarnings = []string{
	"Create on entity=message has no route of its own, only the action cancel, so a create must name it with $action. Set the route's op in the guide if it is not a create.",
	"Create on entity=schedule has no route of its own, only the action cancel, so a create must name it with $action. Set the route's op in the guide if it is not a create.",
	"Parameter username on entity=permission op=load path=/contacts/groups/{groupId}/permissions/{username} has no `in`; it names the path placeholder {username}, so it is taken as a path parameter. A parameter needs an `in`.",
	"Parameter verbose on entity=permission op=load path=/contacts/groups/{groupId}/permissions/{username} has no `in`, so it is taken as a query parameter. A parameter needs an `in`.",
	"Parameter username on entity=permission op=remove path=/contacts/groups/{groupId}/permissions/{username} has no `in`; it names the path placeholder {username}, so it is taken as a path parameter. A parameter needs an `in`.",
	"Parameter username on entity=permission op=update path=/contacts/groups/{groupId}/permissions/{username} has no `in`; it names the path placeholder {username}, so it is taken as a path parameter. A parameter needs an `in`.",
}

// Mirrors the TS `guide-collection-owner` case, and requires the base guide
// that case writes to ts/test/collection-owner/guide/base-guide.aontu.
func TestGuideCollectionOwner(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "collection-owner", "def": "collection-owner-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/collection-owner"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	gents, _ := res.Guide["entity"].(map[string]any)
	if got, want := strings.Join(sortedKeys(gents), ","), "catalog_bundle,gadget,job,member,org,plan,purchase,report,shop,star,token,user"; got != want {
		t.Errorf("guide entities = %s, want %s", got, want)
	}

	want, err := os.ReadFile("../ts/test/collection-owner/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-param-names` case.
func TestGuideParamNames(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "param-names", "def": "param-names-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/param-names"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	want, err := os.ReadFile("../ts/test/param-names/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(got))
	}
}

// Mirrors the TS `guide-collection-merge-overlay` case.
func TestGuideCollectionMergeOverlay(t *testing.T) {
	for _, owner := range []string{"api_key", "keyring"} {
		folder := t.TempDir()
		entry := "@\"@voxgig/apidef/model/guide.aontu\"\n" +
			"@\"./base-guide.aontu\"\n" +
			"guide: entity: " + owner + ": path: \"/keys\": op: {\n" +
			"  create: method: \"POST\"\n" +
			"  list: method: \"GET\"\n" +
			"}\n" +
			"guide: entity: key: path: \"/keys\": active: false\n"
		if err := writeGuideEntry(folder, "", entry); err != nil {
			t.Fatal(err)
		}
		res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
			"model": map[string]any{"name": "collection-merge", "def": "collection-merge-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/collection-merge"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
		if err != nil || res == nil || !res.OK {
			t.Fatalf("%s: generate failed: err=%v res=%+v", owner, err, res)
		}

		main, _ := res.ApiModel["main"].(map[string]any)
		kit, _ := main[KIT].(map[string]any)
		entities, _ := kit["entity"].(map[string]any)
		routes := map[string][]string{}
		for _, name := range sortedKeys(entities) {
			ent, _ := entities[name].(map[string]any)
			ops, _ := ent["op"].(map[string]any)
			list := []string{}
			for _, opname := range sortedKeys(ops) {
				op, _ := ops[opname].(map[string]any)
				pts, _ := op["points"].([]any)
				for _, p := range pts {
					pt, _ := p.(map[string]any)
					list = append(list, opname+" "+safeStr(pt["m"])+" "+safeStr(pt["o"]))
				}
			}
			sort.Strings(list)
			routes[name] = list
		}
		want := map[string][]string{
			owner: {"create POST /keys", "list GET /keys"},
			"key": {"remove DELETE /keys/{key_id}"},
		}
		if !reflect.DeepEqual(routes, want) {
			t.Errorf("%s: model routes = %v, want %v", owner, routes, want)
		}
	}
}

// RFC 10008 QUERY verb: a safe, idempotent read carrying its filter in the
// request body. Mirrors the TS `query-verb-book` case in ts/test/apidef.test.ts.
// QUERY maps onto load/list; its collection response supplies the entity
// fields, and its filter body (BookQuery) must not leak into them.
func TestQueryVerb(t *testing.T) {
	def := `{
		"openapi":"3.0.0",
		"info":{"title":"Book Query API","version":"1.0.0"},
		"paths":{
			"/api/book":{
				"query":{
					"summary":"Search books",
					"requestBody":{"required":true,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/BookQuery"}}}},
					"responses":{"200":{"description":"OK","content":{"application/json":{"schema":{"type":"array","items":{"$ref":"#/components/schemas/Book"}}}}}}
				}
			},
			"/api/book/{book_id}":{
				"get":{
					"summary":"Get book",
					"parameters":[{"name":"book_id","in":"path","required":true,"schema":{"type":"string"}}],
					"responses":{"200":{"description":"OK","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Book"}}}}}
				}
			}
		},
		"components":{"schemas":{
			"Book":{"type":"object","required":["id","title"],"properties":{"id":{"type":"string"},"title":{"type":"string"},"author":{"type":"string"}}},
			"BookQuery":{"type":"object","properties":{"q":{"type":"string"},"page":{"type":"integer"}}}
		}}
	}`

	parsed, err := Parse("OpenAPI", def, map[string]string{"file": "query-book"})
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}

	ctx := &ApiDefContext{
		Opts: ApiDefOptions{
			Folder:    stageGuideEntry(t, t.TempDir(), "query-book-"),
			OutPrefix: "query-book-",
			Strategy:  "heuristic01",
		},
		Def:  parsed,
		Note: map[string]any{},
		Warn: MakeWarner("test", nil),
		Work: map[string]any{},
	}

	guideResult, err := BuildGuide(ctx)
	if err != nil {
		t.Fatalf("guide build failed: %v", err)
	}

	guide, _ := guideResult["guide"].(map[string]any)
	if guide == nil {
		t.Fatal("no guide in result")
	}

	// The QUERY method is counted like any other method.
	metrics, _ := guide["metrics"].(map[string]any)
	count, _ := metrics["count"].(map[string]any)
	if toInt(count["method"]) != 2 {
		t.Errorf("method count = %v, want 2", count["method"])
	}

	entity, _ := guide["entity"].(map[string]any)
	book, _ := entity["book"].(map[string]any)
	if book == nil {
		t.Fatalf("book entity not discovered; entities: %v", sortedKeys(entity))
	}

	// The collection QUERY is classified as a `list` op carrying the QUERY method.
	paths, _ := book["path"].(map[string]any)
	collection, _ := paths["/api/book"].(map[string]any)
	ops, _ := collection["op"].(map[string]any)
	list, _ := ops["list"].(map[string]any)
	if list == nil {
		t.Fatalf("no list op on /api/book; ops: %v", sortedKeys(ops))
	}
	if list["method"] != "QUERY" {
		t.Errorf("list op method = %v, want QUERY", list["method"])
	}
}

func TestCanonize(t *testing.T) {
	tests := map[string]string{
		"Users":      "user",
		"user-items": "user_item",
		"MyAPI":      "my_api",
	}
	for input, expected := range tests {
		result := Canonize(input)
		if result != expected {
			t.Errorf("Canonize(%q) = %q, want %q", input, result, expected)
		}
	}
}

func TestSanitizeSlug(t *testing.T) {
	tests := map[string]string{
		"my-api":  "my-api",
		"My API":  "MyAPI",
		"my_api":  "my-api",
		"":        "unknown",
		"123-api": "n123-api",
	}
	for input, expected := range tests {
		result := SanitizeSlug(input)
		if result != expected {
			t.Errorf("SanitizeSlug(%q) = %q, want %q", input, result, expected)
		}
	}
}

func TestSlugToPascalCase(t *testing.T) {
	tests := map[string]string{
		"my-api":  "MyApi",
		"foo-bar": "FooBar",
	}
	for input, expected := range tests {
		result := SlugToPascalCase(input)
		if result != expected {
			t.Errorf("SlugToPascalCase(%q) = %q, want %q", input, result, expected)
		}
	}
}

func TestInferFieldType(t *testing.T) {
	tests := []struct {
		name     string
		specType string
		expected string
	}{
		{"is_active", "`$ANY`", "`$BOOLEAN`"},
		{"user_id", "`$ANY`", "`$STRING`"},
		{"total_count", "`$ANY`", "`$INTEGER`"},
		{"price", "`$ANY`", "`$NUMBER`"},
		{"name", "`$ANY`", "`$STRING`"},
		{"is_blocked", "`$STRING`", "`$BOOLEAN`"},
		{"foo", "`$STRING`", "`$STRING`"},
	}
	for _, tt := range tests {
		result := InferFieldType(tt.name, tt.specType)
		if result != tt.expected {
			t.Errorf("InferFieldType(%q, %q) = %q, want %q", tt.name, tt.specType, result, tt.expected)
		}
	}
}

func TestNormalizeFieldName(t *testing.T) {
	tests := map[string]string{
		"foo[]":  "foo",
		"a[b].c": "a_b_c",
		"x__y":   "x_y",
		"_foo_":  "foo",
	}
	for input, expected := range tests {
		result := NormalizeFieldName(input)
		if result != expected {
			t.Errorf("NormalizeFieldName(%q) = %q, want %q", input, result, expected)
		}
	}
}

func TestInferTypeFromValue(t *testing.T) {
	if InferTypeFromValue("hello") != "string" {
		t.Error("string detection failed")
	}
	if InferTypeFromValue(true) != "boolean" {
		t.Error("boolean detection failed")
	}
	if InferTypeFromValue(float64(42)) != "integer" {
		t.Error("integer detection failed")
	}
	if InferTypeFromValue(3.14) != "number" {
		t.Error("number detection failed")
	}
	if InferTypeFromValue([]any{1, 2}) != "array" {
		t.Error("array detection failed")
	}
	if InferTypeFromValue(map[string]any{"a": 1}) != "object" {
		t.Error("object detection failed")
	}
	if InferTypeFromValue(nil) != "string" {
		t.Error("nil detection failed")
	}
}

func TestPathMatch(t *testing.T) {
	result := PathMatch("/api/foo0", "/t/t/")
	if result == nil {
		t.Fatal("expected match")
	}
	if result.Index != 0 {
		t.Errorf("expected index 0, got %d", result.Index)
	}

	result = PathMatch("/api/foo0n", "/t/")
	if result != nil {
		t.Error("expected no match")
	}
}

// resolvePathList is THE path construction site (ADR-003): the split, the
// rename application and the segment typing happen there and nowhere else.
// Mirrors ts/test/transform/entity.test.ts.
func TestResolvePathListSegments(t *testing.T) {
	paths := resolvePathList(map[string]any{
		"path": map[string]any{
			"/foo":       map[string]any{},
			"/bar/{bar}": map[string]any{},
			"/zed/{f0}/dez/{f1}": map[string]any{
				"rename": map[string]any{
					"param": map[string]any{"f0": "t0", "f1": "t1"},
				},
			},
		},
	}, map[string]any{"paths": map[string]any{}})

	// Paths are visited in SORTED key order, so the result is bar, foo, zed —
	// not declaration order.
	want := [][]map[string]any{
		{{"lit": "bar"}, {"var": "bar"}},
		{{"lit": "foo"}},
		// Renames apply to the NAME, not by rewriting a braced string.
		{{"lit": "zed"}, {"var": "t0"}, {"lit": "dez"}, {"var": "t1"}},
	}
	assertSegments(t, paths, want)

	// No braced strings survive: a consumer never parses a segment.
	for _, p := range paths {
		for _, seg := range p["segments"].([]map[string]any) {
			if lit, ok := seg["lit"].(string); ok && strings.HasPrefix(lit, "{") {
				t.Errorf("a literal segment must not be a braced string: %v", seg)
			}
		}
	}
}

func TestResolvePathListRenamesDoNotChain(t *testing.T) {
	paths := resolvePathList(map[string]any{
		"path": map[string]any{
			"/groups/{id}/badges/{badge_id}": map[string]any{
				"rename": map[string]any{
					"param": map[string]any{"badge_id": "id", "id": "project_id"},
				},
			},
		},
	}, map[string]any{"paths": map[string]any{}})

	assertSegments(t, paths, [][]map[string]any{{
		{"lit": "groups"}, {"var": "project_id"},
		{"lit": "badges"}, {"var": "id"},
	}})
}

func TestResolvePathListRepeatedPlaceholder(t *testing.T) {
	paths := resolvePathList(map[string]any{
		"path": map[string]any{
			"/a/{id}/b/{id}": map[string]any{
				"rename": map[string]any{"param": map[string]any{"id": "thing_id"}},
			},
		},
	}, map[string]any{"paths": map[string]any{}})

	assertSegments(t, paths, [][]map[string]any{{
		{"lit": "a"}, {"var": "thing_id"},
		{"lit": "b"}, {"var": "thing_id"},
	}})
}

func assertSegments(t *testing.T, paths []map[string]any, want [][]map[string]any) {
	t.Helper()
	got := make([][]map[string]any, 0, len(paths))
	for _, p := range paths {
		segs, _ := p["segments"].([]map[string]any)
		got = append(got, segs)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("segments = %v, want %v", got, want)
	}
}

// End-to-end guard for ADR-003: the emitted model carries typed `segments`
// and no braced-string `parts` for a consumer to parse back out. Also catches
// a formatter that cannot serialise the segment vector — before the reflect
// fallback in formatJSONICValue, []map[string]any fell through to fmt %v and
// wrote Go's `map[lit:api]` into a file that is meant to be aontu source.
func TestPointSegmentsEmitted(t *testing.T) {
	tmp, err := os.MkdirTemp("", "apidef-segments-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(tmp)
	stageGuideEntry(t, tmp, "solar-1.0.0-openapi-3.0.0-")

	ad := NewApiDef(ApiDefOptions{
		Folder:    tmp,
		OutPrefix: "solar-1.0.0-openapi-3.0.0-",
		Strategy:  "heuristic01",
	})
	res, err := ad.Generate(map[string]any{
		"model": map[string]any{"name": "solar", "def": "solar-1.0.0-openapi-3.0.0-def.yaml"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": true, "generate": true,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	nsegments, nparts := 0, 0
	err = filepath.Walk(tmp, func(p string, fi os.FileInfo, e error) error {
		if e != nil || fi.IsDir() || !strings.HasSuffix(p, ".aontu") {
			return e
		}
		b, rerr := os.ReadFile(p)
		if rerr != nil {
			return rerr
		}
		src := string(b)
		nsegments += len(regexp.MustCompile(`(?m)^\s*s:\s*\[`).FindAllString(src, -1))
		nparts += strings.Count(src, "parts:")
		if strings.Contains(src, "map[") {
			t.Errorf("%s: Go map syntax leaked into aontu source", filepath.Base(p))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	if nsegments == 0 {
		t.Error("no segments emitted")
	}
	if nparts != 0 {
		t.Errorf("parts still emitted (%d occurrences); see ADR-003", nparts)
	}
}

func TestGetModelPath(t *testing.T) {
	model := map[string]any{
		"a": map[string]any{
			"b": map[string]any{
				"c": 42,
			},
		},
	}

	v, err := GetModelPath(model, "a.b.c", true)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if v != 42 {
		t.Errorf("expected 42, got %v", v)
	}

	_, err = GetModelPath(model, "a.x.c", true)
	if err == nil {
		t.Error("expected error for missing path")
	}

	v, err = GetModelPath(model, "a.x.c", false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if v != nil {
		t.Errorf("expected nil, got %v", v)
	}
}

func TestParse(t *testing.T) {
	result, err := Parse("OpenAPI",
		`{"openapi":"3.0.0","info":{"title":"T0","version":"1.0.0"},"paths":{}}`,
		map[string]string{"file": "test"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result == nil {
		t.Fatal("expected result")
	}
	if result["openapi"] != "3.0.0" {
		t.Errorf("expected openapi 3.0.0, got %v", result["openapi"])
	}

	// Test unknown kind
	_, err = Parse("NotAKind", "", map[string]string{"file": "test"})
	if err == nil {
		t.Error("expected error for unknown kind")
	}

	// Test empty source
	_, err = Parse("OpenAPI", "", map[string]string{"file": "test"})
	if err == nil {
		t.Error("expected error for empty source")
	}
}

// Mirrors the TS `parse` case `reads an explicit YAML key as its scalar`.
func TestParseExplicitKey(t *testing.T) {
	result, err := Parse("OpenAPI", "openapi: 3.0.0\n"+
		"info: {title: T, version: '1'}\n"+
		"paths:\n"+
		"  ? \"/a/{id}/digest\"\n"+
		"  : get: {responses: {'204': {description: none}}}\n"+
		"  \"/b\": {get: {responses: {'204': {description: none}}}}\n",
		map[string]string{"file": "test"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	paths, _ := result["paths"].(map[string]any)
	if got := strings.Join(sortedKeys(paths), " "); got != "/a/{id}/digest /b" {
		t.Errorf("path keys = %q, want %q", got, "/a/{id}/digest /b")
	}
}

func TestCleanTransform(t *testing.T) {
	ctx := &ApiDefContext{
		ApiModel: map[string]any{
			"a":  map[string]any{"x": 1},
			"b$": map[string]any{"x": 2},
			"c":  map[string]any{},
			"d":  []any{},
		},
	}

	_, err := CleanTransform(ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if _, ok := ctx.ApiModel["b$"]; ok {
		t.Error("expected b$ to be removed")
	}
	if _, ok := ctx.ApiModel["c"]; ok {
		t.Error("expected empty c to be removed")
	}
	if _, ok := ctx.ApiModel["d"]; ok {
		t.Error("expected empty d to be removed")
	}
	if _, ok := ctx.ApiModel["a"]; !ok {
		t.Error("expected a to be kept")
	}
}

// A null leaf is kept, as the TS clean keeps null and drops only undefined
// (mirrors ts/src/transform/clean.ts): a parameter's `ex: null` reaches the
// model from both ports.
func TestCleanTransformKeepsNullLeaves(t *testing.T) {
	ctx := &ApiDefContext{
		ApiModel: map[string]any{
			"a": map[string]any{"x": nil, "y": map[string]any{}},
			"b": []any{nil, 1},
			"c": nil,
		},
	}
	if _, err := CleanTransform(ctx); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	want := map[string]any{
		"a": map[string]any{"x": nil},
		"b": []any{nil, 1},
		"c": nil,
	}
	if !reflect.DeepEqual(ctx.ApiModel, want) {
		t.Fatalf("null leaves: got %#v, want %#v", ctx.ApiModel, want)
	}
}

// An example present as null survives the args and clean steps as `ex: null`,
// as it does in the TS port.
func TestArgsTransformNullExampleSurvivesClean(t *testing.T) {
	path := "/kingdom"
	ctx := &ApiDefContext{
		Def: map[string]any{"paths": map[string]any{
			path: map[string]any{"get": map[string]any{"parameters": []any{
				map[string]any{
					"name": "q", "in": "query", "example": nil,
					"schema": map[string]any{"type": "string", "default": "d"},
				},
			}}},
		}},
		ApiModel: map[string]any{"main": map[string]any{"kit": map[string]any{
			"entity": map[string]any{"kingdom": map[string]any{
				"name": "kingdom",
				"op": map[string]any{"list": map[string]any{
					"points": []any{map[string]any{
						"o": path, "m": "GET",
						"r": map[string]any{}, "g": map[string]any{},
					}},
				}},
			}},
		}}},
		Warn: MakeWarner("test", nil),
	}
	if _, err := ArgsTransform(ctx); err != nil {
		t.Fatalf("args transform failed: %v", err)
	}
	if _, err := CleanTransform(ctx); err != nil {
		t.Fatalf("clean transform failed: %v", err)
	}
	kit := getKit(ctx)
	kingdom := kit["entity"].(map[string]any)["kingdom"].(map[string]any)
	point := kingdom["op"].(map[string]any)["list"].(map[string]any)["points"].([]any)[0].(map[string]any)
	query, _ := point["g"].(map[string]any)["query"].([]any)
	if len(query) != 1 {
		t.Fatalf("query args = %v, want one", query)
	}
	arg := query[0].(map[string]any)
	ex, has := arg["ex"]
	if !has || ex != nil {
		t.Fatalf("arg = %#v, want ex present as null", arg)
	}
	if !strings.Contains(FormatJSONIC(map[string]any{"q": arg}), "ex: null") {
		t.Fatalf("rendered arg %s, want ex: null", FormatJSONIC(map[string]any{"q": arg}))
	}
}

func TestCleanTransformPreservesEmptyFieldMaps(t *testing.T) {
	entities := map[string]any{
		"empty": map[string]any{"name": "empty", "fields": map[string]any{}, "other": map[string]any{}},
		"populated": map[string]any{"name": "populated", "fields": map[string]any{
			"id": map[string]any{"n": "id", "h": "Id"},
		}},
	}
	ctx := &ApiDefContext{ApiModel: map[string]any{"main": map[string]any{
		KIT: map[string]any{"entity": entities},
	}}}
	if _, err := CleanTransform(ctx); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{
		"empty":     map[string]any{"name": "empty", "fields": map[string]any{}},
		"populated": entities["populated"],
	}
	if got := getKit(ctx)["entity"]; !reflect.DeepEqual(got, want) {
		t.Fatalf("entity fields changed: got %#v, want %#v", got, want)
	}
}

func TestFieldShortFromDescription(t *testing.T) {
	def := map[string]any{
		"paths": map[string]any{
			"/planets": map[string]any{
				"get": map[string]any{
					"responses": map[string]any{
						"200": map[string]any{
							"content": map[string]any{
								"application/json": map[string]any{
									"schema": map[string]any{
										"type": "array",
										"items": map[string]any{
											"type": "object",
											"properties": map[string]any{
												"id":   map[string]any{"type": "string"},
												"name": map[string]any{"type": "string", "description": "  Common name.  "},
												"kind": map[string]any{"type": "string", "description": "   "},
												"mass": map[string]any{"type": "number", "description": 42},
											},
										},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	mtarget := map[string]any{
		"o": "/planets",
		"m": "GET",
		"k": "json",
	}

	byName := map[string]map[string]any{}
	for _, f := range resolveOpFields(mtarget, def, "list", "planet", "") {
		byName[f["n"].(string)] = f
	}

	if got := byName["name"]["sh"]; got != "Common name." {
		t.Errorf("name.short = %v, want %q (trimmed)", got, "Common name.")
	}
	for _, fname := range []string{"id", "kind", "mass"} {
		f, ok := byName[fname]
		if !ok {
			t.Fatalf("missing field %q", fname)
		}
		if _, has := f["sh"]; has {
			t.Errorf("%s.short = %v, want absent (no usable description in the spec)",
				fname, f["sh"])
		}
	}
}

func TestFieldShortFromRequestBodyDescription(t *testing.T) {
	def := map[string]any{
		"paths": map[string]any{
			"/planets": map[string]any{
				"post": map[string]any{
					"requestBody": map[string]any{
						"content": map[string]any{
							"application/json": map[string]any{
								"schema": map[string]any{
									"type": "object",
									"properties": map[string]any{
										"id":   map[string]any{"type": "string"},
										"name": map[string]any{"type": "string", "description": "  Common name.  "},
										"kind": map[string]any{"type": "string", "description": "   "},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	mtarget := map[string]any{
		"o": "/planets",
		"m": "POST",
		"k": "json",
	}

	byName := map[string]map[string]any{}
	for _, f := range resolveOpFields(mtarget, def, "create", "planet", "") {
		byName[f["n"].(string)] = f
	}

	if got := byName["name"]["sh"]; got != "Common name." {
		t.Errorf("name.short = %v, want %q (trimmed)", got, "Common name.")
	}
	for _, fname := range []string{"id", "kind"} {
		f, ok := byName[fname]
		if !ok {
			t.Fatalf("missing field %q", fname)
		}
		if _, has := f["sh"]; has {
			t.Errorf("%s.short = %v, want absent (no usable description in the spec)",
				fname, f["sh"])
		}
	}
}

func TestFieldShortSurvivesMerge(t *testing.T) {
	def := map[string]any{
		"paths": map[string]any{
			"/planets/{id}": map[string]any{
				"get": map[string]any{
					"responses": map[string]any{
						"200": map[string]any{
							"content": map[string]any{
								"application/json": map[string]any{
									"schema": map[string]any{
										"type": "object",
										"properties": map[string]any{
											"id":   map[string]any{"type": "string"},
											"name": map[string]any{"type": "string"},
										},
									},
								},
							},
						},
					},
				},
			},
			"/planets": map[string]any{
				"post": map[string]any{
					"requestBody": map[string]any{
						"content": map[string]any{
							"application/json": map[string]any{
								"schema": map[string]any{
									"type": "object",
									"properties": map[string]any{
										"id":   map[string]any{"type": "string", "description": "Stable identifier."},
										"name": map[string]any{"type": "string", "description": "Common name."},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	apimodel := map[string]any{
		"main": map[string]any{
			"kit": map[string]any{
				"entity": map[string]any{
					"planet": map[string]any{
						"name":   "planet",
						"fields": map[string]any{},
						"op": map[string]any{
							"load": map[string]any{
								"name": "load",
								"points": []any{map[string]any{
									"o": "/planets/{id}", "m": "GET", "k": "json",
								}},
							},
							"create": map[string]any{
								"name": "create",
								"points": []any{map[string]any{
									"o": "/planets", "m": "POST", "k": "json",
								}},
							},
						},
					},
				},
			},
		},
	}

	if _, err := FieldTransform(&ApiDefContext{ApiModel: apimodel, Def: def}); err != nil {
		t.Fatalf("FieldTransform: %v", err)
	}

	ent := apimodel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)["planet"].(map[string]any)
	byName := map[string]map[string]any{}
	for _, f := range ent["fields"].(map[string]any) {
		fm := f.(map[string]any)
		byName[fm["n"].(string)] = fm
	}

	if got := byName["name"]["sh"]; got != "Common name." {
		t.Errorf("name.short = %v, want %q — a later op's description must survive the merge", got, "Common name.")
	}
}

func TestFieldShortIsOneCappedLine(t *testing.T) {
	bullets := "The status of the user\n" +
		"- `joined`, the user has joined the space\n" +
		"- `invited`, the user has been sent an invitation"

	def := map[string]any{
		"paths": map[string]any{
			"/planets/{id}": map[string]any{
				"get": map[string]any{
					"responses": map[string]any{
						"200": map[string]any{
							"content": map[string]any{
								"application/json": map[string]any{
									"schema": map[string]any{
										"type": "object",
										"properties": map[string]any{
											"status": map[string]any{"type": "string", "description": bullets},
											"note": map[string]any{"type": "string",
												"description": "First sentence here. Second one should not appear."},
											"long": map[string]any{"type": "string",
												"description": strings.Repeat("x", 400)},
										},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	mtarget := map[string]any{"o": "/planets/{id}", "m": "GET", "k": "json"}

	byName := map[string]map[string]any{}
	for _, f := range resolveOpFields(mtarget, def, "load", "planet", "") {
		byName[f["n"].(string)] = f
	}

	for _, name := range []string{"status", "note", "long"} {
		short, _ := byName[name]["sh"].(string)
		if strings.Contains(short, "\n") {
			t.Errorf("%s.short contains a newline; it lands in a markdown table cell", name)
		}
	}

	wantStatus := "The status of the user - `joined`, the user has joined the space " +
		"- `invited`, the user has been sent an invitation"
	if got := byName["status"]["sh"]; got != wantStatus {
		t.Errorf("status.short = %q, want %q", got, wantStatus)
	}

	if got := byName["note"]["sh"]; got != "First sentence here." {
		t.Errorf("note.short = %q, want %q", got, "First sentence here.")
	}

	long, _ := byName["long"]["sh"].(string)
	if n := len([]rune(long)); n != 240 {
		t.Errorf("long.short length = %d runes, want 240", n)
	}
	if !strings.HasSuffix(long, "…") {
		t.Errorf("long.short = %q, want an ellipsis suffix", long)
	}
}

// A `$ref` that resolves to nothing keeps its `$ref` key and has neither
// `name` nor `in`. Left alone it becomes a nameless `query` arg that every
// target has to render, and Ruby cannot: `Struct.new(:"")` raises when the
// generated SDK loads. Mirrors ts/test/transform/args.test.ts.
func TestArgsTransformNamelessParam(t *testing.T) {
	path := "/{year}/kingdom/{kingdom_id}"
	ctx := &ApiDefContext{
		Def: map[string]any{"paths": map[string]any{
			path: map[string]any{"get": map[string]any{"parameters": []any{
				map[string]any{
					"name": "year", "in": "path", "required": true,
					"schema": map[string]any{"type": "integer"},
				},
				map[string]any{"$ref": "#/components/parameters/KingdomId"},
			}}},
		}},
		ApiModel: map[string]any{"main": map[string]any{"kit": map[string]any{
			"entity": map[string]any{"kingdom": map[string]any{
				"name": "kingdom",
				"op": map[string]any{"load": map[string]any{
					"points": []any{map[string]any{
						"o": path, "m": "GET",
						"r": map[string]any{}, "g": map[string]any{},
					}},
				}},
			}},
		}}},
		Warn: MakeWarner("test", nil),
	}

	if _, err := ArgsTransform(ctx); err != nil {
		t.Fatalf("args transform failed: %v", err)
	}

	kit := getKit(ctx)
	kingdom := kit["entity"].(map[string]any)["kingdom"].(map[string]any)
	opm := kingdom["op"].(map[string]any)
	load := opm["load"].(map[string]any)
	point := load["points"].([]any)[0].(map[string]any)
	args := point["g"].(map[string]any)

	for _, kind := range []string{"params", "query", "header", "cookie"} {
		list, _ := args[kind].([]any)
		for _, a := range list {
			am, _ := a.(map[string]any)
			if safeStr(am["n"]) == "" {
				t.Errorf("nameless arg survived in %s: %v", kind, am)
			}
		}
	}

	// The dropped parameter's placeholder still takes a value, as a required
	// string under its own name.
	params, _ := args["params"].([]any)
	if len(params) != 2 {
		t.Fatalf("params = %d, want 2 (kingdom_id, year)", len(params))
	}
	kid := params[0].(map[string]any)
	if safeStr(kid["n"]) != "kingdom_id" || safeStr(kid["or"]) != "kingdom_id" || kid["r"] != true {
		t.Errorf("param = %v, want a required kingdom_id", kid)
	}
	if safeStr(params[1].(map[string]any)["n"]) != "year" {
		t.Errorf("param = %v, want year", params[1])
	}

	hist := ctx.Warn.History()
	if len(hist) != 2 {
		t.Fatalf("warnings = %d, want 2", len(hist))
	}
	if hist[0]["entity"] != "kingdom" || hist[0]["op"] != "load" {
		t.Errorf("warning = %v, want entity=kingdom op=load", hist[0])
	}
	if !strings.Contains(safeStr(hist[0]["note"]), "KingdomId") {
		t.Errorf("warning note does not name the missing ref: %v", hist[0]["note"])
	}
	if !strings.Contains(safeStr(hist[1]["note"]), "{kingdom_id}") {
		t.Errorf("warning note does not name the placeholder: %v", hist[1]["note"])
	}
}

func TestFieldSpecFactsFromResponse(t *testing.T) {
	def := map[string]any{
		"paths": map[string]any{
			"/planets/{id}": map[string]any{
				"get": map[string]any{
					"responses": map[string]any{
						"200": map[string]any{
							"content": map[string]any{
								"application/json": map[string]any{
									"schema": map[string]any{
										"type": "object",
										"properties": map[string]any{
											"id":      map[string]any{"type": "string", "readOnly": true},
											"secret":  map[string]any{"type": "string", "writeOnly": true},
											"legacy":  map[string]any{"type": "string", "deprecated": true},
											"created": map[string]any{"type": "string", "format": "  date-time  "},
											"plain":   map[string]any{"type": "string"},
											"stated": map[string]any{
												"type": "string", "readOnly": false,
												"writeOnly": false, "deprecated": false,
											},
											"blankfmt": map[string]any{"type": "string", "format": "   "},
										},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	mtarget := map[string]any{"o": "/planets/{id}", "m": "GET", "k": "json"}

	byName := map[string]map[string]any{}
	for _, f := range resolveOpFields(mtarget, def, "load", "planet", "") {
		byName[f["n"].(string)] = f
	}

	for name, field := range byName {
		for _, key := range []string{"name", "type", "req", "active", "short", "readOnly", "writeOnly", "deprecated", "format"} {
			if _, exists := field[key]; exists {
				t.Errorf("%s has legacy attribute %s", name, key)
			}
		}
		if field["n"] != name || field["a"] != true || field["t"] == nil || field["r"] == nil {
			t.Errorf("%s: missing compact attributes: %v", name, field)
		}
	}

	if got := byName["id"]["ro"]; got != true {
		t.Errorf("id.readOnly = %v, want true", got)
	}
	if got := byName["secret"]["wo"]; got != true {
		t.Errorf("secret.writeOnly = %v, want true", got)
	}
	if got := byName["legacy"]["de"]; got != true {
		t.Errorf("legacy.deprecated = %v, want true", got)
	}
	if got := byName["created"]["fo"]; got != "date-time" {
		t.Errorf("created.format = %v, want %q (trimmed)", got, "date-time")
	}

	for _, fname := range []string{"plain", "stated"} {
		for _, key := range []string{"ro", "wo", "de", "fo"} {
			if _, has := byName[fname][key]; has {
				t.Errorf("%s.%s was emitted for a field the spec did not flag", fname, key)
			}
		}
	}
	if _, has := byName["blankfmt"]["fo"]; has {
		t.Errorf("blankfmt.format was emitted for a blank format")
	}
}

func TestFieldSpecFactsFromRequestBody(t *testing.T) {
	def := map[string]any{
		"paths": map[string]any{
			"/planets": map[string]any{
				"post": map[string]any{
					"requestBody": map[string]any{
						"content": map[string]any{
							"application/json": map[string]any{
								"schema": map[string]any{
									"type": "object",
									"properties": map[string]any{
										"id":    map[string]any{"type": "string", "readOnly": true},
										"token": map[string]any{"type": "string", "writeOnly": true, "format": "password"},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	mtarget := map[string]any{"o": "/planets", "m": "POST", "k": "json"}

	byName := map[string]map[string]any{}
	for _, f := range resolveOpFields(mtarget, def, "create", "planet", "") {
		byName[f["n"].(string)] = f
	}

	if got := byName["id"]["ro"]; got != true {
		t.Errorf("id.readOnly = %v, want true (the request-body route dropped it)", got)
	}
	if got := byName["token"]["wo"]; got != true {
		t.Errorf("token.writeOnly = %v, want true", got)
	}
	if got := byName["token"]["fo"]; got != "password" {
		t.Errorf("token.format = %v, want %q", got, "password")
	}
}

// Mirrors ts/test/field-spec-facts.test.ts: the request decides what a create
// requires of a field it declares.
func TestFieldRequiredFromRequest(t *testing.T) {
	json := func(schema map[string]any) map[string]any {
		return map[string]any{"content": map[string]any{"application/json": map[string]any{"schema": schema}}}
	}
	nullableInt := func() map[string]any { return map[string]any{"type": []any{"integer", "null"}} }
	str := func() map[string]any { return map[string]any{"type": "string"} }

	paths := map[string]any{
		"/sandboxes/{id}": map[string]any{
			"get": map[string]any{"responses": map[string]any{
				"200": json(map[string]any{
					"type":       "object",
					"required":   []any{"id", "name"},
					"properties": map[string]any{"id": str(), "name": str(), "ttl": nullableInt()},
				}),
			}},
		},
		"/sandboxes": map[string]any{
			"post": map[string]any{
				"requestBody": json(map[string]any{
					"type":     "object",
					"required": []any{"name", "size"},
					"properties": map[string]any{
						"name": str(), "size": str(),
						"ttl": map[string]any{"type": []any{"integer", "null"}, "default": 3600},
					},
				}),
				"responses": map[string]any{
					"201": json(map[string]any{"allOf": []any{
						map[string]any{"type": "object", "properties": map[string]any{"name": str()}},
						map[string]any{
							"type":       "object",
							"required":   []any{"status", "ttl"},
							"properties": map[string]any{"status": str(), "ttl": nullableInt()},
						},
					}}),
				},
			},
		},
	}

	ment := synFields(t, "sandbox", map[string]any{
		"load":   synOp("load", map[string]any{"o": "/sandboxes/{id}", "m": "GET", "k": "json"}),
		"create": synOp("create", map[string]any{"o": "/sandboxes", "m": "POST", "k": "json"}),
	}, paths, nil)
	fields := ment["fields"].(map[string]any)
	field := func(name string) map[string]any {
		f, ok := fields[name].(map[string]any)
		if !ok {
			t.Fatalf("no field %s: %v", name, fields)
		}
		return f
	}
	createOf := func(name string) any {
		op, _ := field(name)["op"].(map[string]any)
		return op["create"]
	}

	if r := field("ttl")["r"]; r != false {
		t.Errorf("ttl.r = %v, want false", r)
	}
	if got := createOf("ttl"); got != nil {
		t.Errorf("ttl.op.create = %v, want none: the answer made the create require what the request leaves optional", got)
	}
	// The answer is a copy of the record that leaves name optional and lacks
	// size, so the record requires neither; the create still requires both.
	createReq := func(name string) any {
		op, _ := createOf(name).(map[string]any)
		return op["req"]
	}
	if r := field("name")["r"]; r != false {
		t.Errorf("name.r = %v, want false", r)
	}
	if got := createReq("name"); got != true {
		t.Errorf("name.op.create.req = %v, want true: the answer made the create leave out what the request requires", got)
	}
	if r := field("size")["r"]; r != false {
		t.Errorf("size.r = %v, want false", r)
	}
	if got := createReq("size"); got != true {
		t.Errorf("size.op.create.req = %v, want true", got)
	}
}

func TestEntityFieldActivationDefaults(t *testing.T) {
	field := map[string]any{"n": "a", "t": "`$STRING`", "r": true, "a": true}
	inactive := map[string]any{"n": "hidden", "t": "`$STRING`", "r": false, "a": false}
	entity := map[string]any{
		"fields": map[string]any{"a": field, "hidden": inactive, "active": map[string]any{"n": "active", "a": true}},
		"alias":  map[string]any{"field": map[string]any{"a": "original"}},
	}
	clean := stripEntityDefaults(entity).(map[string]any)
	fields := clean["fields"].(map[string]any)
	if _, exists := fields["a"].(map[string]any)["a"]; exists {
		t.Fatal("default activation was emitted")
	}
	if fields["hidden"].(map[string]any)["a"] != false || field["a"] != true {
		t.Fatal("explicit activation or source field changed")
	}
	if fields["active"].(map[string]any)["n"] != "active" {
		t.Fatal("field named active was removed")
	}

	if !reflect.DeepEqual(clean["alias"], entity["alias"]) {
		t.Fatal("field alias named a was changed")
	}
}

// Mirrors the TS `guide-fastapi` case: no servers, a version prefix, a
// trailing slash on each collection, fastapi-pagination pages, a list
// wrapper holding a meta object and one holding the filters it was read with.
func TestGuideFastapi(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "fastapi", "def": "fastapi-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/fastapi"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	entities, _ := kit["entity"].(map[string]any)

	got := map[string]string{}
	for _, name := range sortedKeys(entities) {
		ent, _ := entities[name].(map[string]any)
		ops, _ := ent["op"].(map[string]any)
		got[name] = strings.Join(sortedKeys(ops), "/")
	}
	want := map[string]string{
		"insight": "create/list/load/remove",
		"prompt":  "list/load",
		"tag":     "list/load",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entity ops = %v, want %v", got, want)
	}

	firstPoint := func(ename string, opname string) map[string]any {
		ent, _ := entities[ename].(map[string]any)
		ops, _ := ent["op"].(map[string]any)
		op, _ := ops[opname].(map[string]any)
		points, _ := op["points"].([]any)
		if len(points) == 0 {
			t.Fatalf("%s.%s has no points", ename, opname)
		}
		point, _ := points[0].(map[string]any)
		return point
	}
	if o := firstPoint("insight", "list")["o"]; o != "/api/v1/insights/" {
		t.Errorf("insight list path = %v, want /api/v1/insights/", o)
	}
	tr, _ := firstPoint("insight", "list")["t"].(map[string]any)
	if tr["res"] != "`body.items`" {
		t.Errorf("insight list res = %v, want `body.items`", tr["res"])
	}
	if o := firstPoint("prompt", "list")["o"]; o != "/api/v1/prompts/" {
		t.Errorf("prompt list path = %v, want /api/v1/prompts/", o)
	}
	ptr, _ := firstPoint("prompt", "list")["t"].(map[string]any)
	if ptr["res"] != "`body.results`" {
		t.Errorf("prompt list res = %v, want `body.results`", ptr["res"])
	}
	ttr, _ := firstPoint("tag", "list")["t"].(map[string]any)
	if ttr["res"] != "`body.data`" {
		t.Errorf("tag list res = %v, want `body.data`", ttr["res"])
	}

	info, _ := kit["info"].(map[string]any)
	url, _ := firstServerURL(info)
	if url != "{base}" {
		t.Errorf("server url = %q, want {base}", url)
	}
	warned := false
	for _, w := range res.Ctx.Warn.History() {
		if note, _ := w["note"].(string); strings.Contains(note, "no server URL") {
			warned = true
		}
	}
	if !warned {
		t.Errorf("the missing server is not a warning: %v", res.Ctx.Warn.History())
	}

	wantGuide, err := os.ReadFile("../ts/test/fastapi/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	gotGuide, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(gotGuide) != string(wantGuide) {
		t.Errorf("base-guide.aontu differs from the TS fixture:\n%s", string(gotGuide))
	}
}

// Mirrors the TS `server-option` case.
func TestServerOption(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{
		Folder: folder, Strategy: "heuristic01", Server: "https://notebook.example.com/api",
	}).Generate(map[string]any{
		"model": map[string]any{"name": "fastapi", "def": "fastapi-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/fastapi"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	info, _ := kit["info"].(map[string]any)
	url, _ := firstServerURL(info)
	if url != "https://notebook.example.com/api" {
		t.Errorf("server url = %q, want the option", url)
	}
	for _, w := range res.Ctx.Warn.History() {
		if note, _ := w["note"].(string); strings.Contains(note, "no server URL") {
			t.Errorf("a given server is a warning: %v", note)
		}
	}
}

// Mirrors the TS `postman-server-variable` case.
func TestPostmanServerVariable(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "def"), 0755); err != nil {
		t.Fatal(err)
	}
	src, err := os.ReadFile("../ts/test/def/postman-server-def.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "def", "postman-server-def.json"), src, 0644); err != nil {
		t.Fatal(err)
	}
	folder := stageGuideEntry(t, filepath.Join(dir, "model"), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "postman-server", "def": "postman-server-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": folder}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	main, _ := res.ApiModel["main"].(map[string]any)
	kit, _ := main[KIT].(map[string]any)
	info, _ := kit["info"].(map[string]any)
	want := []any{map[string]any{
		"url":       "http://{base_url}",
		"variables": map[string]any{"base_url": map[string]any{"default": ""}},
	}}
	if !jsonEqual(info["servers"], want) {
		got, _ := json.Marshal(info["servers"])
		t.Errorf("servers = %s", got)
	}
	notes := []string{}
	for _, w := range res.Ctx.Warn.History() {
		if note, _ := w["note"].(string); strings.Contains(note, "double braces") {
			notes = append(notes, note)
		}
	}
	wantNotes := []string{"server URL `http://{{base_url}}` writes its variables in Postman's double" +
		" braces: taken as `http://{base_url}`"}
	if !reflect.DeepEqual(notes, wantNotes) {
		t.Errorf("warnings = %q, want %q", notes, wantNotes)
	}
}

type definitionSource struct{ name, src, head string }

// Mirrors definitionSources in ts/test/apidef.test.ts: an empty head builds.
func checkDefinitionSources(t *testing.T, cases []definitionSource) {
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			def := c.name + "-def.json"
			dir := t.TempDir()
			t.Chdir(dir)
			if err := os.MkdirAll(filepath.Join(dir, "def"), 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, "def", def), []byte(c.src), 0644); err != nil {
				t.Fatal(err)
			}
			folder := stageGuideEntry(t, filepath.Join(dir, "model"), "")
			res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
				"model": map[string]any{"name": "shop", "def": def},
				"build": map[string]any{"spec": map[string]any{"base": folder}},
				"ctrl": map[string]any{"step": map[string]any{
					"parse": true, "guide": true, "transformers": true,
					"builders": false, "generate": false,
				}},
			})
			if c.head == "" {
				if err != nil || res == nil || !res.OK {
					t.Fatalf("generate failed: err=%v", err)
				}
				return
			}
			if err == nil || res == nil || res.OK {
				t.Fatalf("want a failed build: err=%v res=%+v", err, res)
			}
			if 0 != len(res.Steps) {
				t.Errorf("steps: %v", res.Steps)
			}
			msg := err.Error()
			if !strings.HasPrefix(msg, c.head) {
				t.Errorf("err = %q, want a prefix %q", msg, c.head)
			}
			if !strings.HasSuffix(msg, def+")") {
				t.Errorf("err = %q, want it to name %s", msg, def)
			}
		})
	}
}

const definitionShop = `{"openapi":"3.0.3","info":{"title":"Shop","version":"1.0.0"},` +
	`"servers":[{"url":"https://example.com"}]`

// Mirrors the TS `definition-without-paths` case.
func TestDefinitionWithoutPaths(t *testing.T) {
	none := "@voxgig/apidef: definition has no paths: "
	checkDefinitionSources(t, []definitionSource{
		{"missing", definitionShop + `}`, none + `"paths" is missing (`},
		{"null", definitionShop + `,"paths":null}`, none + `"paths" is null, not an object (`},
		{"array", definitionShop + `,"paths":[]}`, none + `"paths" is an array, not an object (`},
		{"text", definitionShop + `,"paths":"none"}`, none + `"paths" is a string, not an object (`},
		{"empty", definitionShop + `,"paths":{}}`, ""},
	})
}

// Mirrors the TS `definition-cut-off` case.
func TestDefinitionCutOff(t *testing.T) {
	cut := "@voxgig/apidef: definition ends with a bracket still open: " +
		"the file looks cut off ("
	open := "@voxgig/apidef: definition ends inside a string: " +
		"the file looks cut off ("
	path := `"paths":{"/shops/{id}":{"get":{"responses":` +
		`{"200":{"description":"a [shop] {"}}}}}`
	get := definitionShop + `,"paths":{"/shops/{id}":{"get":{`
	checkDefinitionSources(t, []definitionSource{
		{"after-paths", definitionShop + `,"paths":`, cut},
		{"paths-brace", definitionShop + `,"paths":{`, cut},
		{"mid-path", get + `"responses":`, cut},
		{"in-string", get + `"summary":"a sho`, open},
		{"after-backslash", get + `"summary":"a\`, open},
		// The parser refuses a key cut off inside its string before the check.
		{"in-key", definitionShop + `,"paths":{"/shops/{i`, "@voxgig/apidef: "},
		{"brackets-in-strings", definitionShop + "," + path + "}", ""},
		{"escaped-quotes", strings.Replace(definitionShop, `"Shop"`, `"say \"hi\" {"`, 1) +
			"," + path + ",}", ""},
		{"comments", definitionShop + ", /* a { [ comment */ // and another {\n" + path + "}", ""},
		{"trailing-commas", strings.Replace(definitionShop, `"}]`, `"},]`, 1) + "," + path + ",}", ""},
		{"flow-yaml", "{openapi: 3.0.3, info: {title: It's a shop, version: 1.0.0}, " +
			"servers: [{url: 'https://example.com'}], paths: {'/shops/{id}': " +
			"{get: {responses: {'200': {description: 'a [shop] {'}}}}}}", ""},
		{"empty-paths", definitionShop + ", paths: {}}", ""},
	})
}

// Mirrors the TS `guide-item-envelope` case, and writes the base guide that
// case writes to ts/test/item-envelope/guide/base-guide.aontu.
func TestGuideItemEnvelope(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "item-envelope", "def": "item-envelope-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/item-envelope"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}

	wantGuide, err := os.ReadFile("../ts/test/item-envelope/guide/base-guide.aontu")
	if err != nil {
		t.Fatal(err)
	}
	gotGuide, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if string(gotGuide) != string(wantGuide) {
		t.Errorf("base guide differs from the TypeScript one:\n%s", string(gotGuide))
	}

	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	resOf := func(ent, op string) any {
		e, _ := entities[ent].(map[string]any)
		opm, _ := e["op"].(map[string]any)
		o, _ := opm[op].(map[string]any)
		pts, _ := o["points"].([]any)
		if len(pts) == 0 {
			return nil
		}
		pt, _ := pts[0].(map[string]any)
		tr, _ := pt["t"].(map[string]any)
		return tr["res"]
	}

	want := []any{"`$EACH`", "body", map[string]any{"`$MERGE`": "`.customer`"}}
	if got := resOf("customer", "list"); !reflect.DeepEqual(got, want) {
		t.Errorf("customer list res = %#v, want %#v", got, want)
	}
	if got := resOf("customer", "load"); got != "`body.customer`" {
		t.Errorf("customer load res = %v, want `body.customer`", got)
	}
	if got := resOf("invoice", "list"); got != "`body`" {
		t.Errorf("invoice list res = %v, want `body`", got)
	}
	customer, _ := entities["customer"].(map[string]any)
	fields, _ := customer["fields"].(map[string]any)
	if got, want := sortedKeys(fields), []string{"email", "first_name", "id", "last_name"}; !reflect.DeepEqual(got, want) {
		t.Errorf("customer fields = %v, want %v", got, want)
	}
}

// Mirrors the TS `guide-item-envelope-overlay` case.
func TestGuideItemEnvelopeOverlay(t *testing.T) {
	folder := t.TempDir()
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n" +
		"@\"./base-guide.aontu\"\n" +
		"guide: entity: customer: path: \"/customers.json\": op: list: transform: res: \"`body.data`\"\n"
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "item-envelope", "def": "item-envelope-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/item-envelope"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}

	baseguide, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(baseguide),
		"op: list: transform: res: *[\"`$EACH`\",\"body\",{\"`$MERGE`\":\"`.customer`\"}]|top") {
		t.Errorf("base guide lacks the list default:\n%s", string(baseguide))
	}

	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	customer, _ := entities["customer"].(map[string]any)
	ops, _ := customer["op"].(map[string]any)
	list, _ := ops["list"].(map[string]any)
	pts, _ := list["points"].([]any)
	pt, _ := pts[0].(map[string]any)
	tr, _ := pt["t"].(map[string]any)
	if tr["res"] != "`body.data`" {
		t.Errorf("customer list res = %#v, want `body.data`", tr["res"])
	}
}
