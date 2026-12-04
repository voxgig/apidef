/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"

	jostraca "github.com/jostraca/jostraca/go"
)

// Mirrors the entity-gc and flow-gc suites in ts/test/apidef.test.ts and
// ts/test/flow-file-case.test.ts.

func gcModel(t *testing.T, files map[string]string) string {
	t.Helper()
	return gcModelIn(t, "entity", files)
}

func gcModelIn(t *testing.T, kind string, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, kind), 0755); err != nil {
		t.Fatal(err)
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(dir, kind, name), []byte(content), 0644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func gcGenerated(name string) string {
	return "# Entity: " + name + "\n\nmain: kit: entity: " + name + ": {}\n"
}

func gcFlow(name string, ns string) string {
	return "# " + name + "\n\nmain: " + ns + ": flow: " + name + ":\n{\n  name: \"" + name + "\"\n}\n"
}

func gcListing(t *testing.T, dir string) []string {
	t.Helper()
	return gcListingIn(t, dir, "entity")
}

func gcListingIn(t *testing.T, dir string, kind string) []string {
	t.Helper()
	entries, err := os.ReadDir(filepath.Join(dir, kind))
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	sort.Strings(names)
	return names
}

func TestGcEntityFilesRemovesUnderivedEntities(t *testing.T) {
	dir := gcModel(t, map[string]string{
		"country.aontu":      gcGenerated("country"),
		"list_country.aontu": gcGenerated("list_country"),
		"entity-index.aontu": "# Entity Models\n",
	})
	if got := GcEntityFiles(nil, dir, "", []string{"country"}); !reflect.DeepEqual(got, []string{"list_country.aontu"}) {
		t.Errorf("removed: %v", got)
	}
	if got := gcListing(t, dir); !reflect.DeepEqual(got, []string{"country.aontu", "entity-index.aontu"}) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcEntityFilesLeavesFilesItDidNotWrite(t *testing.T) {
	dir := gcModel(t, map[string]string{
		"country.aontu": gcGenerated("country"),
		"custom.aontu":  "# my hand-written model fragment\nfoo: 1\n",
		"notes.txt":     "not aontu at all",
	})
	if got := GcEntityFiles(nil, dir, "", []string{"country"}); len(got) != 0 {
		t.Errorf("removed: %v", got)
	}
	if got := gcListing(t, dir); !reflect.DeepEqual(got, []string{"country.aontu", "custom.aontu", "notes.txt"}) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcEntityFilesRespectsOutprefix(t *testing.T) {
	dir := gcModel(t, map[string]string{
		"solar-planet.aontu":       gcGenerated("planet"),
		"solar-moon.aontu":         gcGenerated("moon"),
		"solar-entity-index.aontu": "# Entity Models\n",
		"lunar-crater.aontu":       gcGenerated("crater"),
	})
	if got := GcEntityFiles(nil, dir, "solar-", []string{"planet"}); !reflect.DeepEqual(got, []string{"solar-moon.aontu"}) {
		t.Errorf("removed: %v", got)
	}
	want := []string{"lunar-crater.aontu", "solar-entity-index.aontu", "solar-planet.aontu"}
	if got := gcListing(t, dir); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcEntityFilesCollectsLegacyAon(t *testing.T) {
	dir := gcModel(t, map[string]string{
		"solar-planet.aontu":       gcGenerated("planet"),
		"solar-planet.aon":         gcGenerated("planet"),
		"solar-old.aon":            gcGenerated("old"),
		"solar-notes.aon":          "# my notes\n",
		"solar-entity-index.aontu": "# Entity Models\n",
	})
	removed := GcEntityFiles(nil, dir, "solar-", []string{"planet"})
	if got := sortedCopy(removed); !reflect.DeepEqual(got, []string{"solar-old.aon", "solar-planet.aon"}) {
		t.Errorf("removed: %v", got)
	}
	want := []string{"solar-entity-index.aontu", "solar-notes.aon", "solar-planet.aontu"}
	if got := gcListing(t, dir); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcEntityFilesKeepsCurrentSetAndToleratesNoFolder(t *testing.T) {
	dir := gcModel(t, map[string]string{
		"a.aontu":            gcGenerated("a"),
		"b.aontu":            gcGenerated("b"),
		"entity-index.aontu": "# Entity Models\n",
	})
	if got := GcEntityFiles(nil, dir, "", []string{"a", "b"}); len(got) != 0 {
		t.Errorf("removed: %v", got)
	}
	if got := gcListing(t, dir); !reflect.DeepEqual(got, []string{"a.aontu", "b.aontu", "entity-index.aontu"}) {
		t.Errorf("listing: %v", got)
	}
	if got := GcEntityFiles(nil, t.TempDir(), "", []string{"a"}); len(got) != 0 {
		t.Errorf("removed without an entity folder: %v", got)
	}
}

func TestGcEntityFilesNeverRemovesASecondNameForAKeptFile(t *testing.T) {
	dir := gcModel(t, map[string]string{
		"country.aontu":      gcGenerated("country"),
		"entity-index.aontu": "# Entity Models\n",
	})
	if err := os.Link(filepath.Join(dir, "entity", "country.aontu"),
		filepath.Join(dir, "entity", "Country.aontu")); err != nil {
		t.Skip("no second spelling of one file here:", err)
	}
	if got := GcEntityFiles(nil, dir, "", []string{"country"}); len(got) != 0 {
		t.Errorf("removed: %v", got)
	}
	want := []string{"Country.aontu", "country.aontu", "entity-index.aontu"}
	if got := gcListing(t, dir); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcFlowFilesRemovesUnderivedFlows(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{
		"BasicIframeFlow.aontu":               gcFlow("BasicIframeFlow", "kit"),
		"BasicIFrameCreateInstanceFlow.aontu": gcFlow("BasicIFrameCreateInstanceFlow", "kit"),
		"FileIframeFlow.aontu":                gcFlow("FileIframeFlow", "kit"),
		"BasicLegacyFlow.aontu":               gcFlow("BasicLegacyFlow", "sdk"),
		"flow-index.aontu":                    "# Flows\n",
	})
	removed := GcFlowFiles(nil, dir, "", []string{"BasicIframeFlow"})
	want := []string{"BasicIFrameCreateInstanceFlow.aontu", "BasicLegacyFlow.aontu", "FileIframeFlow.aontu"}
	if got := sortedCopy(removed); !reflect.DeepEqual(got, want) {
		t.Errorf("removed: %v", got)
	}
	if got := gcListingIn(t, dir, "flow"); !reflect.DeepEqual(got, []string{"BasicIframeFlow.aontu", "flow-index.aontu"}) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcFlowFilesLeavesFilesItDidNotWrite(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{
		"BasicCountryFlow.aontu": gcFlow("BasicCountryFlow", "kit"),
		"CustomFlow.aontu":       "# My custom flow\n\nmain: kit: flow: CustomFlow:\n{\n}\n",
		"InlineFlow.aontu":       "# InlineFlow\n\nmain: kit: flow: InlineFlow: {\n}\n",
		"notes.txt":              "not aontu at all",
	})
	if got := GcFlowFiles(nil, dir, "", []string{"BasicCountryFlow"}); len(got) != 0 {
		t.Errorf("removed: %v", got)
	}
	want := []string{"BasicCountryFlow.aontu", "CustomFlow.aontu", "InlineFlow.aontu", "notes.txt"}
	if got := gcListingIn(t, dir, "flow"); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcFlowFilesRespectsOutprefix(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{
		"solar-BasicPlanetFlow.aontu": gcFlow("BasicPlanetFlow", "kit"),
		"solar-BasicMoonFlow.aontu":   gcFlow("BasicMoonFlow", "kit"),
		"solar-flow-index.aontu":      "# Flows\n",
		"lunar-BasicCraterFlow.aontu": gcFlow("BasicCraterFlow", "kit"),
	})
	if got := GcFlowFiles(nil, dir, "solar-", []string{"BasicPlanetFlow"}); !reflect.DeepEqual(got, []string{"solar-BasicMoonFlow.aontu"}) {
		t.Errorf("removed: %v", got)
	}
	want := []string{"lunar-BasicCraterFlow.aontu", "solar-BasicPlanetFlow.aontu", "solar-flow-index.aontu"}
	if got := gcListingIn(t, dir, "flow"); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcFlowFilesCollectsLegacyAon(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{
		"solar-BasicPlanetFlow.aontu": gcFlow("BasicPlanetFlow", "kit"),
		"solar-BasicPlanetFlow.aon":   gcFlow("BasicPlanetFlow", "kit"),
		"solar-BasicOldFlow.aon":      gcFlow("BasicOldFlow", "sdk"),
		"solar-notes.aon":             "# my notes\n",
		"solar-flow-index.aontu":      "# Flows\n",
	})
	removed := GcFlowFiles(nil, dir, "solar-", []string{"BasicPlanetFlow"})
	if got := sortedCopy(removed); !reflect.DeepEqual(got, []string{"solar-BasicOldFlow.aon", "solar-BasicPlanetFlow.aon"}) {
		t.Errorf("removed: %v", got)
	}
	want := []string{"solar-BasicPlanetFlow.aontu", "solar-flow-index.aontu", "solar-notes.aon"}
	if got := gcListingIn(t, dir, "flow"); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestGcFlowFilesKeepsTheIndexAndACaseCollidingGroupAndToleratesNoFolder(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{
		"x-BasicStaticIPFlow__1.aontu": gcFlow("BasicStaticIPFlow", "kit"),
		"x-BasicStaticIpFlow__2.aontu": gcFlow("BasicStaticIpFlow", "kit"),
		"x-BasicStaticIpFlow.aontu":    gcFlow("BasicStaticIpFlow", "kit"),
		"x-flow-index.aontu":           "# Flows\n",
	})
	removed := GcFlowFiles(nil, dir, "x-", []string{"BasicStaticIpFlow", "BasicStaticIPFlow"})
	if !reflect.DeepEqual(removed, []string{"x-BasicStaticIpFlow.aontu"}) {
		t.Errorf("removed: %v", removed)
	}
	want := []string{"x-BasicStaticIPFlow__1.aontu", "x-BasicStaticIpFlow__2.aontu", "x-flow-index.aontu"}
	if got := gcListingIn(t, dir, "flow"); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
	if got := GcFlowFiles(nil, t.TempDir(), "", []string{"BasicAFlow"}); len(got) != 0 {
		t.Errorf("removed without a flow folder: %v", got)
	}
}

// A case-insensitive volume holds both spellings as one file, the one this
// run wrote; elsewhere the earlier spelling is a file of its own.
func TestGcFlowFilesCaseOnlyRenameKeepsTheWrittenFile(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{})
	flowDir := filepath.Join(dir, "flow")
	for _, name := range []string{"BasicIFrameInstanceFlow", "BasicIframeInstanceFlow"} {
		if err := os.WriteFile(filepath.Join(flowDir, name+".aontu"), []byte(gcFlow(name, "kit")), 0644); err != nil {
			t.Fatal(err)
		}
	}
	folded := len(gcListingIn(t, dir, "flow")) == 1

	removed := GcFlowFiles(nil, dir, "", []string{"BasicIframeInstanceFlow"})

	want := []string{"BasicIFrameInstanceFlow.aontu"}
	if folded {
		want = []string{}
	}
	if !reflect.DeepEqual(removed, want) {
		t.Errorf("removed: %v, want %v", removed, want)
	}
	if got := gcListingIn(t, dir, "flow"); len(got) != 1 {
		t.Errorf("listing: %v", got)
	}
	src, err := os.ReadFile(filepath.Join(flowDir, "BasicIframeInstanceFlow.aontu"))
	if err != nil || string(src) != gcFlow("BasicIframeInstanceFlow", "kit") {
		t.Errorf("written flow: %q, %v", src, err)
	}
}

// A hard link gives one file the spellings a case-insensitive volume would.
func TestGcFlowFilesNeverRemovesASecondNameForAKeptFile(t *testing.T) {
	dir := gcModelIn(t, "flow", map[string]string{
		"BasicIframeInstanceFlow.aontu": gcFlow("BasicIframeInstanceFlow", "kit"),
	})
	if err := os.Link(filepath.Join(dir, "flow", "BasicIframeInstanceFlow.aontu"),
		filepath.Join(dir, "flow", "BasicIFrameInstanceFlow.aontu")); err != nil {
		t.Skip("no second spelling of one file here:", err)
	}
	if got := GcFlowFiles(nil, dir, "", []string{"BasicIframeInstanceFlow"}); len(got) != 0 {
		t.Errorf("removed: %v", got)
	}
	want := []string{"BasicIFrameInstanceFlow.aontu", "BasicIframeInstanceFlow.aontu"}
	if got := gcListingIn(t, dir, "flow"); !reflect.DeepEqual(got, want) {
		t.Errorf("listing: %v", got)
	}
}

func TestFlowFileBasesLeavesDistinctNamesAlone(t *testing.T) {
	got := flowFileBases([]string{"BasicAccountFlow", "BasicCheckFlow"})
	want := map[string]string{"BasicAccountFlow": "BasicAccountFlow", "BasicCheckFlow": "BasicCheckFlow"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("bases: %v", got)
	}
}

func TestFlowFileBasesSuffixesEveryCaseCollision(t *testing.T) {
	got := flowFileBases([]string{"BasicStaticIpFlow", "BasicStaticIPFlow"})
	if got["BasicStaticIPFlow"] != "BasicStaticIPFlow__1" || got["BasicStaticIpFlow"] != "BasicStaticIpFlow__2" {
		t.Errorf("bases: %v", got)
	}
	if !reflect.DeepEqual(got, flowFileBases([]string{"BasicStaticIPFlow", "BasicStaticIpFlow"})) {
		t.Error("bases depend on arrival order")
	}
}

func TestFlowFileBasesHandlesGroupsOfThree(t *testing.T) {
	got := flowFileBases([]string{"BasicABFlow", "BasicAbFlow", "BasicaBFlow"})
	lower := map[string]bool{}
	for _, base := range got {
		lower[strings.ToLower(base)] = true
		if !strings.Contains(base, "__") {
			t.Errorf("%s kept its bare name", base)
		}
	}
	if len(lower) != 3 {
		t.Errorf("bases collide: %v", got)
	}
}

func TestFlowBuilderWritesCaseCollisionsToTheirOwnFiles(t *testing.T) {
	folder := t.TempDir()
	ctx := &ApiDefContext{
		Opts: ApiDefOptions{Folder: folder, OutPrefix: "x-"},
		ApiModel: map[string]any{"main": map[string]any{KIT: map[string]any{"flow": map[string]any{
			"BasicStaticIpFlow": map[string]any{"name": "BasicStaticIpFlow"},
			"BasicStaticIPFlow": map[string]any{"name": "BasicStaticIPFlow"},
		}}}},
		Warn: MakeWarner("warning", nil),
	}
	builder, err := MakeFlowBuilder(ctx)
	if err != nil {
		t.Fatal(err)
	}

	write, merge := true, false
	_, err = jostraca.New(jostraca.WithNow(func() int64 { return 1 })).Generate(jostraca.Options{
		Folder:   folder,
		Model:    map[string]any{},
		Existing: jostraca.Existing{Txt: jostraca.ExistingTxt{Write: &write, Merge: &merge}},
	}, func(j *jostraca.J) {
		j.Project(jostraca.ProjectProps{Folder: "."}, func(j *jostraca.J) { builder(j) })
	})
	if err != nil {
		t.Fatal(err)
	}

	flowdir := filepath.Join(folder, "flow")
	entries, err := os.ReadDir(flowdir)
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	want := []string{"x-BasicStaticIPFlow__1.aontu", "x-BasicStaticIpFlow__2.aontu", "x-flow-index.aontu"}
	if got := sortedCopy(names); !reflect.DeepEqual(got, want) {
		t.Errorf("flow files: %v", got)
	}

	index, _ := os.ReadFile(filepath.Join(flowdir, "x-flow-index.aontu"))
	wantIndex := "# Flows\n\n" + `@"./x-BasicStaticIPFlow__1.aontu"` + "\n" + `@"./x-BasicStaticIpFlow__2.aontu"`
	if string(index) != wantIndex {
		t.Errorf("flow index: %q", index)
	}
	second, _ := os.ReadFile(filepath.Join(flowdir, "x-BasicStaticIpFlow__2.aontu"))
	if !strings.Contains(string(second), "main: kit: flow: BasicStaticIpFlow:") {
		t.Errorf("second flow file: %s", second)
	}

	notes := []string{}
	for _, w := range ctx.Warn.History() {
		notes = append(notes, w["note"].(string))
	}
	wantNotes := []string{
		"flow name BasicStaticIPFlow collides with another when case is ignored:" +
			" file written as BasicStaticIPFlow__1.aontu",
		"flow name BasicStaticIpFlow collides with another when case is ignored:" +
			" file written as BasicStaticIpFlow__2.aontu",
	}
	if !reflect.DeepEqual(notes, wantNotes) {
		t.Errorf("warnings: %v", notes)
	}
}
