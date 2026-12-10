/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	aontu "github.com/aontu-lang/aontu/go"

	"github.com/voxgig/apidef/go/model"
)

// Mirrors ts/test/hmac-guide.test.ts.

const hmacGuidePayConex = "guide: security: hmac: { type: 'hmac', primary: true }\n" +
	"guide: server: prod: { url: 'https://api.payconex.net/', scheme: 'hmac' }\n" +
	"guide: server: cert: { url: 'https://api-cert.payconex.net', scheme: 'basicAuth' }\n"

const hmacGuideBlock = `{"header":"authorization",` +
	`"value":"Hmac id=\"{id}\", nonce=\"{nonce}\", timestamp=\"{timestamp}\", response=\"{signature}\"",` +
	`"sign":"{method} {path}\n{nonce}\n{timestamp}\n\n{bodyhash}",` +
	`"digest":"sha256","key":"utf8","output":"hex",` +
	`"body":{"digest":"sha256","output":"hex"},"nonce":{"bytes":32,"output":"hex"},` +
	`"time":"unix","path":"path"}`

const hmacGuideBasic = `{"type":"http","http":"basic","in":"header","name":"Authorization","prefix":"Basic"}`

const hmacGuideTokens = "method, path, query, host, contenttype, nonce, timestamp, bodyhash, id and signature"

// Resolved before any test moves to its project folder.
var hmacGuideBase, _ = filepath.Abs(filepath.Join("..", "ts", "test", "hmac-guide"))

func generateHmacGuide(t *testing.T, guide string) (*ApiDefResult, error) {
	t.Helper()
	return generateHmacGuideIn(t, t.TempDir(), guide, false)
}

// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
func generateHmacGuideIn(t *testing.T, folder string, guide string, write bool) (*ApiDefResult, error) {
	t.Helper()
	inProject(t, folder)
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" + guide
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	return NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "hmac-guide", "def": "hmac-guide-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": hmacGuideBase}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": write, "generate": write,
		}},
	})
}

func hmacGuideInfo(t *testing.T, guide string) map[string]any {
	t.Helper()
	res, err := generateHmacGuide(t, guide)
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	info, _ := kit["info"].(map[string]any)
	return info
}

func hmacGuideMessages(t *testing.T, err error) []string {
	t.Helper()
	var gerr *GuideErrors
	if !errors.As(err, &gerr) {
		t.Fatalf("not a guide error: %v", err)
	}
	out := []string{}
	for _, e := range gerr.Errs {
		out = append(out, e.Error())
	}
	return out
}

func wantJSON(t *testing.T, label string, got any, want string) {
	t.Helper()
	var w any
	if err := json.Unmarshal([]byte(want), &w); err != nil {
		t.Fatal(err)
	}
	if !jsonEqual(got, w) {
		t.Errorf("%s\ngot  %s\nwant %s", label, asJSON(got), want)
	}
}

func TestHmacGuideDeclaresWhatTheDefinitionOmits(t *testing.T) {
	info := hmacGuideInfo(t, hmacGuidePayConex)
	wantJSON(t, "scheme", info["scheme"],
		`{"hmac":{"type":"hmac","hmac":`+hmacGuideBlock+`},"basicAuth":`+hmacGuideBasic+`}`)
	wantJSON(t, "requirement", info["requirement"], `[["hmac"],["basicAuth"]]`)
	wantJSON(t, "servers", info["servers"],
		`[{"url":"https://api.payconex.net/","name":"prod","scheme":"hmac"},`+
			`{"url":"https://api-cert.payconex.net","name":"cert","scheme":"basicAuth"}]`)
	if _, ok := info["auth"]; ok {
		t.Errorf("auth: %v", info["auth"])
	}
}

func TestHmacGuideModelSchemaDeclaresIt(t *testing.T) {
	info := hmacGuideInfo(t, hmacGuidePayConex)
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
	for _, key := range []string{"scheme", "requirement", "servers"} {
		if !jsonEqual(unified[key], info[key]) {
			t.Errorf("%s\ngot  %s\nwant %s", key, asJSON(unified[key]), asJSON(info[key]))
		}
	}

	wrong := strings.Replace(asJSON(info["scheme"]), `"digest":"sha256","header"`, `"digest":"md5","header"`, 1)
	if !strings.Contains(wrong, `"md5"`) {
		t.Fatalf("digest not replaced: %s", wrong)
	}
	if _, err := aontu.New().Generate(string(schema) + "\nmain: kit: info: scheme: " + wrong); err == nil ||
		!strings.Contains(err.Error(), "hmac.digest") {
		t.Errorf("a wrong digest unified: %v", err)
	}
}

func TestHmacGuideWrittenModelReadsBack(t *testing.T) {
	folder := t.TempDir()
	res, err := generateHmacGuideIn(t, folder, hmacGuidePayConex, true)
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v res=%+v", err, res)
	}
	text, err := os.ReadFile(filepath.Join(folder, "api", "api-info.aontu"))
	if err != nil {
		t.Fatal(err)
	}
	schema, err := model.Read("apidef.aontu")
	if err != nil {
		t.Fatal(err)
	}
	out, err := aontu.New().Generate(string(schema) + "\n" + string(text))
	if err != nil {
		t.Fatal(err)
	}
	read := out.(map[string]any)["main"].(map[string]any)[KIT].(map[string]any)["info"].(map[string]any)
	kit, _ := res.ApiModel["main"].(map[string]any)[KIT].(map[string]any)
	info, _ := kit["info"].(map[string]any)
	for _, key := range []string{"scheme", "requirement", "servers"} {
		if !jsonEqual(read[key], info[key]) {
			t.Errorf("%s\ngot  %s\nwant %s", key, asJSON(read[key]), asJSON(info[key]))
		}
	}
	sign := read["scheme"].(map[string]any)["hmac"].(map[string]any)["hmac"].(map[string]any)["sign"]
	if "{method} {path}\n{nonce}\n{timestamp}\n\n{bodyhash}" != sign {
		t.Errorf("sign: %q", sign)
	}
}

func TestHmacGuideBlockKeepsDefaults(t *testing.T) {
	info := hmacGuideInfo(t, hmacGuidePayConex+
		"guide: security: hmac: hmac: { digest: 'sha512', path: 'path+query', nonce: bytes: 16 }\n")
	hmac, _ := info["scheme"].(map[string]any)["hmac"].(map[string]any)
	want := strings.NewReplacer(`"digest":"sha256","key"`, `"digest":"sha512","key"`,
		`"bytes":32`, `"bytes":16`, `"path":"path"}`, `"path":"path+query"}`).Replace(hmacGuideBlock)
	wantJSON(t, "hmac", hmac["hmac"], want)
}

func TestHmacGuideWithoutSection(t *testing.T) {
	info := hmacGuideInfo(t, "")
	wantJSON(t, "scheme", info["scheme"], `{"basicAuth":`+hmacGuideBasic+`}`)
	wantJSON(t, "requirement", info["requirement"], `[["basicAuth"]]`)
	wantJSON(t, "servers", info["servers"], `[{"url":"https://api.payconex.net/"}]`)
}

func TestHmacGuideUnknownTokenFails(t *testing.T) {
	res, err := generateHmacGuide(t, hmacGuidePayConex+
		"guide: security: hmac: hmac: sign: '{method} {url}\\n{nonce}'\n")
	if err == nil || res == nil || res.OK {
		t.Fatalf("expected a guide failure: err=%v", err)
	}
	if !reflect.DeepEqual(res.Steps, []string{"parse"}) {
		t.Errorf("steps: %v", res.Steps)
	}
	want := []string{"@voxgig/apidef: guide: security scheme `hmac`: hmac.sign names the unknown token {url};" +
		" the tokens are " + hmacGuideTokens}
	if got := hmacGuideMessages(t, err); !reflect.DeepEqual(got, want) {
		t.Errorf("errors\ngot  %q\nwant %q", got, want)
	}
	if !strings.HasPrefix(err.Error(), "SUMMARY (1 errors): ") {
		t.Errorf("error: %v", err)
	}
}

func TestHmacGuideUndeclaredServerSchemeFails(t *testing.T) {
	_, err := generateHmacGuide(t, hmacGuidePayConex+
		"guide: server: sandbox: { url: 'https://sandbox.payconex.net', scheme: 'basic' }\n")
	want := []string{"@voxgig/apidef: guide: server `sandbox`: scheme `basic` is not a security scheme" +
		" the definition or the guide declares"}
	if got := hmacGuideMessages(t, err); !reflect.DeepEqual(got, want) {
		t.Errorf("errors\ngot  %q\nwant %q", got, want)
	}
}

func TestHmacGuideServerNamesSchemeSet(t *testing.T) {
	info := hmacGuideInfo(t, hmacGuidePayConex+
		"guide: server: sandbox: { url: 'https://sandbox.payconex.net', scheme: 'hmac+basicAuth' }\n")
	servers, _ := info["servers"].([]any)
	if len(servers) != 3 || servers[2].(map[string]any)["scheme"] != "hmac+basicAuth" {
		t.Errorf("servers: %s", asJSON(info["servers"]))
	}
	wantJSON(t, "requirement", info["requirement"], `[["hmac"],["basicAuth"]]`)
}

func TestHmacGuideSchemaViolationFails(t *testing.T) {
	for _, c := range []struct{ line, path string }{
		{"guide: security: hmac: hmac: digest: 'md5'\n", "$.guide.security.hmac.hmac.digest"},
		{"guide: security: other: type: 'hamc'\n", "$.guide.security.other.type"},
	} {
		_, err := generateHmacGuide(t, hmacGuidePayConex+c.line)
		var aerr *aontu.AontuError
		if !errors.As(err, &aerr) || !strings.Contains(err.Error(), c.path) {
			t.Errorf("%s: %v", c.path, err)
		}
	}
}

// A GraphQL schema declares no scheme: the auth option stands in for the
// definition's, and a guide scheme still secures an API the option calls public.
func TestHmacGuideGraphQLMergesWithAuthOption(t *testing.T) {
	var block map[string]any
	if err := json.Unmarshal([]byte(hmacGuideBlock), &block); err != nil {
		t.Fatal(err)
	}
	info := func(auth *ApiDefAuthOption, guide map[string]any) map[string]any {
		ctx := &ApiDefContext{
			Def: map[string]any{
				"graphql": true, "info": map[string]any{},
				"servers": []any{map[string]any{"url": "https://api.example.com/graphql"}},
			},
			Opts:     ApiDefOptions{Auth: auth},
			Guide:    guide,
			Warn:     MakeWarner("warning", nil),
			ApiModel: map[string]any{"main": map[string]any{KIT: map[string]any{}}},
		}
		if _, err := TopTransform(ctx); err != nil {
			t.Fatal(err)
		}
		out, _ := getKit(ctx)["info"].(map[string]any)
		return out
	}
	guide := map[string]any{"security": map[string]any{
		"hmac": map[string]any{"type": "hmac", "primary": true, "hmac": block},
	}}
	key := `{"type":"apiKey","in":"header","name":"Authorization","prefix":""}`
	off := false

	merged := info(&ApiDefAuthOption{}, guide)
	wantJSON(t, "merged", merged["scheme"],
		`{"hmac":{"type":"hmac","hmac":`+hmacGuideBlock+`},"apikey":`+key+`}`)
	wantJSON(t, "merged", merged["requirement"], `[["hmac"],["apikey"]]`)

	open := info(&ApiDefAuthOption{Active: &off}, guide)
	wantJSON(t, "open", open["scheme"], `{"hmac":{"type":"hmac","hmac":`+hmacGuideBlock+`}}`)
	wantJSON(t, "open", open["requirement"], `[["hmac"]]`)
	if _, ok := open["auth"]; ok {
		t.Errorf("auth: %v", open["auth"])
	}

	if auth := info(&ApiDefAuthOption{Active: &off}, map[string]any{})["auth"]; false != auth {
		t.Errorf("auth: %v", auth)
	}
}
