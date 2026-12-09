/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"encoding/json"
	"reflect"
	"testing"
)

// Mirrors the `transform-top security` cases in ts/test/transform/top.test.ts.

func topWith(t *testing.T, def map[string]any, opts ApiDefOptions) map[string]any {
	t.Helper()
	ctx := &ApiDefContext{
		Def:  def,
		Opts: opts,
		ApiModel: map[string]any{"main": map[string]any{
			KIT: map[string]any{"info": map[string]any{}},
		}},
	}
	if _, err := TopTransform(ctx); err != nil {
		t.Fatal(err)
	}
	info, _ := getKit(ctx)["info"].(map[string]any)
	return info
}

func topInfo(t *testing.T, defsrc string) (map[string]any, map[string]any) {
	t.Helper()
	var def map[string]any
	if err := json.Unmarshal([]byte(defsrc), &def); err != nil {
		t.Fatal(err)
	}
	return topWith(t, def, ApiDefOptions{}), def
}

func schemeOf(info map[string]any, name string) map[string]any {
	schemes, _ := info["scheme"].(map[string]any)
	scheme, _ := schemes[name].(map[string]any)
	return scheme
}

const cfSchemes = `"components":{"securitySchemes":{
	"api_email":{"type":"apiKey","in":"header","name":"X-Auth-Email"},
	"api_key":{"type":"apiKey","in":"header","name":"X-Auth-Key"},
	"api_token":{"type":"http","scheme":"bearer"}}}`

func TestTopSecuritySchemeSetKeepsItsPlace(t *testing.T) {
	info, def := topInfo(t, `{"info":{},
		"security":[{"api_email":[],"api_key":[]},{"api_token":[]}],
		"paths":{"/zones":{"get":{}}},`+cfSchemes+`}`)
	requirement := [][]string{{"api_email", "api_key"}, {"api_token"}}
	if !reflect.DeepEqual(info["requirement"], requirement) {
		t.Errorf("requirement = %v, want %v", info["requirement"], requirement)
	}
	names := []any{schemeOf(info, "api_email")["name"], schemeOf(info, "api_key")["name"]}
	if want := []any{"X-Auth-Email", "X-Auth-Key"}; !reflect.DeepEqual(names, want) {
		t.Errorf("names = %v, want %v", names, want)
	}
	token := schemeOf(info, "api_token")
	got := []any{token["http"], token["in"], token["name"], token["prefix"]}
	if want := []any{"bearer", "header", "Authorization", "Bearer"}; !reflect.DeepEqual(got, want) {
		t.Errorf("api_token = %v, want %v", got, want)
	}
	if primary, _ := primaryScheme(def); primary != "api_token" {
		t.Errorf("primary = %v, want api_token", primary)
	}
}

func TestTopSecurityOperationsOutrankDefinition(t *testing.T) {
	ops := `{"security":[{"api_token":[]},{"api_email":[],"api_key":[]}]}`
	info, def := topInfo(t, `{"info":{},
		"security":[{"api_email":[]}],
		"paths":{"/zones":{"get":`+ops+`,"post":`+ops+`}},`+cfSchemes+`}`)
	requirement := [][]string{{"api_token"}, {"api_email", "api_key"}}
	if !reflect.DeepEqual(info["requirement"], requirement) {
		t.Errorf("requirement = %v, want %v", info["requirement"], requirement)
	}
	schemes, _ := info["scheme"].(map[string]any)
	if got := sortedKeys(schemes); !reflect.DeepEqual(got, []string{"api_email", "api_key", "api_token"}) {
		t.Errorf("schemes = %v", got)
	}
	if primary, _ := primaryScheme(def); primary != "api_token" {
		t.Errorf("primary = %v, want api_token", primary)
	}
}

func TestTopSecurityUnappliedSchemeIsCredential(t *testing.T) {
	info, _ := topInfo(t, `{"info":{},"paths":{"/api/gettext":{"get":{}}},
		"components":{"securitySchemes":{
			"ApiKeyAuth":{"type":"apiKey","in":"query","name":"apikey"},
			"SubscriberAuth":{"type":"http","scheme":"basic"}}}}`)
	if _, ok := info["auth"]; ok {
		t.Errorf("auth = %v, want unset", info["auth"])
	}
	want := map[string]any{"ApiKeyAuth": map[string]any{
		"type": "apiKey", "in": "query", "name": "apikey", "prefix": "",
	}}
	if !reflect.DeepEqual(info["scheme"], want) {
		t.Errorf("scheme = %v, want %v", info["scheme"], want)
	}
	if want := [][]string{{"ApiKeyAuth"}}; !reflect.DeepEqual(info["requirement"], want) {
		t.Errorf("requirement = %v, want %v", info["requirement"], want)
	}
}

func TestTopSecurityNoAuthIsPublic(t *testing.T) {
	info, _ := topInfo(t, `{"info":{},"paths":{"/x":{"get":{}}}}`)
	if info["auth"] != false {
		t.Errorf("auth = %v, want false", info["auth"])
	}
	for _, key := range []string{"scheme", "requirement"} {
		if _, ok := info[key]; ok {
			t.Errorf("%s = %v, want unset", key, info[key])
		}
	}
}

func TestTopSecurityExchangeOnItsScheme(t *testing.T) {
	info, def := topInfo(t, `{"info":{"title":"T"},
		"security":[{"bearerAuth":[]}],
		"paths":{"/auth/token":{"post":{"security":[],"responses":{"200":{"content":{
			"application/json":{"schema":{"type":"object",
				"properties":{"access_token":{"type":"string"}}}}}}}}}},
		"components":{"securitySchemes":{"bearerAuth":{"type":"http","scheme":"bearer"}}}}`)
	want := map[string]any{"bearerAuth": map[string]any{
		"type": "http", "http": "bearer", "in": "header", "name": "Authorization", "prefix": "Bearer",
		"exchange": map[string]any{"path": "auth/token", "method": "POST", "response": "access_token"},
	}}
	if !reflect.DeepEqual(info["scheme"], want) {
		t.Errorf("scheme = %v, want %v", info["scheme"], want)
	}
	if got := sortedKeys(def["info"].(map[string]any)); !reflect.DeepEqual(got, []string{"title"}) {
		t.Errorf("the definition's info keys = %v, want [title]", got)
	}
}

func clientCredentialsDef(t *testing.T, tokenURL string, scopes string, named string) map[string]any {
	t.Helper()
	def, err := Parse("OpenAPI", `{"openapi":"3.0.3","info":{"title":"T","version":"1"},
		"servers":[{"url":"https://api.example.com/v1"}],
		"security":[{"oauth":[`+named+`]}],
		"paths":{"/items":{"get":{"responses":{"200":{"description":"ok"}}}},
			"/auth/token":{"post":{"security":[],"responses":{"200":{"content":{
			"application/json":{"schema":{"type":"object",
				"properties":{"access_token":{"type":"string"}}}}}}}}}},
		"components":{"securitySchemes":{"oauth":{"type":"oauth2","flows":{
			"authorizationCode":{"authorizationUrl":"https://api.example.com/authorize",
				"tokenUrl":"https://api.example.com/code-token","scopes":{"admin":"Administer"}},
			"clientCredentials":{"tokenUrl":"`+tokenURL+`"`+scopes+`}}}}}}`,
		map[string]string{"file": "oauth.json"})
	if err != nil {
		t.Fatal(err)
	}
	return def
}

func TestTopSecurityDeclaredFlowOutranksTokenEndpoint(t *testing.T) {
	def := clientCredentialsDef(t, "https://api.example.com/v1/oauth/token",
		`,"scopes":{"write":"Write items","read":"Read items"}`, `"write","read"`)
	want := map[string]any{"oauth": map[string]any{
		"type": "oauth2", "in": "header", "name": "Authorization", "prefix": "Bearer",
		"exchange": map[string]any{
			"grant": "client_credentials", "method": "POST", "response": "access_token",
			"scope": "read write", "path": "oauth/token",
		},
	}}
	if info := topWith(t, def, ApiDefOptions{}); !reflect.DeepEqual(info["scheme"], want) {
		t.Errorf("scheme = %v, want %v", info["scheme"], want)
	}
}

func TestTopSecurityGuideInactiveOperationNamesScopes(t *testing.T) {
	def := clientCredentialsDef(t, "https://api.example.com/v1/oauth/token",
		`,"scopes":{"read":"Read","admin":"Administer"}`, `"read"`)
	paths := def["paths"].(map[string]any)
	ok := map[string]any{"200": map[string]any{"description": "ok"}}
	paths["/admin"] = map[string]any{"get": map[string]any{
		"security":  []any{map[string]any{"oauth": []any{"admin"}}},
		"responses": ok,
	}}
	ctx := &ApiDefContext{
		Def: def,
		ApiModel: map[string]any{"main": map[string]any{
			KIT: map[string]any{"info": map[string]any{}},
		}},
		Guide: map[string]any{"entity": map[string]any{"admin": map[string]any{
			"name": "admin", "orig": "admin", "active": false,
			"path": map[string]any{"/admin": map[string]any{
				"op": map[string]any{"load": map[string]any{"method": "GET"}},
			}},
		}}},
	}
	if _, err := TopTransform(ctx); err != nil {
		t.Fatal(err)
	}
	info, _ := getKit(ctx)["info"].(map[string]any)
	exchange, _ := schemeOf(info, "oauth")["exchange"].(map[string]any)
	if exchange["scope"] != "admin read" {
		t.Errorf("scope = %v, want admin read", exchange["scope"])
	}
}

func TestTopSecurityTokenURLOutsideServerKeptWhole(t *testing.T) {
	def := clientCredentialsDef(t, "https://auth.example.com/oauth/token", "", "")
	oauth := schemeOf(topWith(t, def, ApiDefOptions{}), "oauth")
	want := map[string]any{
		"grant": "client_credentials", "method": "POST", "response": "access_token",
		"url": "https://auth.example.com/oauth/token",
	}
	if !reflect.DeepEqual(oauth["exchange"], want) {
		t.Errorf("exchange = %v, want %v", oauth["exchange"], want)
	}
}

func TestTopSecurityParseKeepsDeclaredOrder(t *testing.T) {
	def, err := Parse("OpenAPI", `{"openapi":"3.0.0","info":{"title":"t","version":"1"},
		"paths":{"/x":{"get":{"responses":{"200":{"description":"ok"}}}}},
		"components":{"securitySchemes":{
			"zeta":{"type":"http","scheme":"bearer"},
			"alpha":{"type":"apiKey","in":"query","name":"k"}}}}`,
		map[string]string{"file": "order.json"})
	if err != nil {
		t.Fatal(err)
	}
	info := topWith(t, def, ApiDefOptions{})
	if want := [][]string{{"zeta"}}; !reflect.DeepEqual(info["requirement"], want) {
		t.Errorf("requirement = %v, want %v, the first declared", info["requirement"], want)
	}
}

func graphqlInfo(t *testing.T, auth *ApiDefAuthOption) map[string]any {
	t.Helper()
	var def map[string]any
	if err := json.Unmarshal([]byte(`{"graphql":true,"info":{"title":"G"},
		"servers":[{"url":"https://g.example/graphql"}]}`), &def); err != nil {
		t.Fatal(err)
	}
	return topWith(t, def, ApiDefOptions{Auth: auth})
}

func TestTopSecurityGraphqlUnsetWithoutOption(t *testing.T) {
	info := graphqlInfo(t, nil)
	if _, ok := info["auth"]; ok {
		t.Errorf("auth = %v, want unset", info["auth"])
	}
	if _, ok := info["scheme"]; ok {
		t.Errorf("scheme = %v, want unset", info["scheme"])
	}
}

func TestTopSecurityGraphqlAuthOption(t *testing.T) {
	inactive := false
	off := graphqlInfo(t, &ApiDefAuthOption{Active: &inactive})
	if off["auth"] != false {
		t.Errorf("auth = %v, want false", off["auth"])
	}
	if _, ok := off["scheme"]; ok {
		t.Errorf("scheme = %v, want unset", off["scheme"])
	}

	name := "X-Key"
	on := graphqlInfo(t, &ApiDefAuthOption{Name: &name})
	if _, ok := on["auth"]; ok {
		t.Errorf("auth = %v, want unset", on["auth"])
	}
	want := map[string]any{"apikey": map[string]any{
		"type": "apiKey", "in": "header", "name": "X-Key", "prefix": "",
	}}
	if !reflect.DeepEqual(on["scheme"], want) {
		t.Errorf("scheme = %v, want %v", on["scheme"], want)
	}
	if want := [][]string{{"apikey"}}; !reflect.DeepEqual(on["requirement"], want) {
		t.Errorf("requirement = %v, want %v", on["requirement"], want)
	}
}
