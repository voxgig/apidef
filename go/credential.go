/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import "strings"

func namesScheme(req any) bool {
	names, ok := req.(map[string]any)
	return ok && 0 < len(names)
}

func credential(security any, declared bool) string {
	if !declared {
		return "none"
	}
	reqs, ok := security.([]any)
	if !ok {
		return "unspecified"
	}
	if 0 == len(reqs) {
		return "none"
	}
	for _, req := range reqs {
		if !namesScheme(req) {
			return "optional"
		}
	}
	return "required"
}

// A GraphQL schema cannot say, so only a list of the guide's settles it, or a
// build option that makes the API public.
func graphqlCredential(auth any, security any) string {
	if security != nil {
		return credential(security, true)
	}
	if auth == false {
		return "none"
	}
	return "unspecified"
}

func correctsSecurity(op map[string]any) bool {
	contract, _ := op["contract"].(map[string]any)
	_, ok := contract["security"]
	return ok
}

// pointSecurity mirrors ts/src/credential.ts: the security list a point is
// called under.
func pointSecurity(def map[string]any, guideOp map[string]any, point map[string]any) any {
	if correctsSecurity(guideOp) {
		contract, _ := guideOp["contract"].(map[string]any)
		return contract["security"]
	}
	return OperationFacts(def, point)["security"]
}

// credentialHeaders mirrors ts/src/credential.ts: the header each apiKey
// scheme sends its key in, in lower case, and that scheme.
func credentialHeaders(schemes any, security any) map[string]string {
	described, _ := schemes.(map[string]any)
	seen := map[string]bool{}
	names := []string{}
	add := func(name string) {
		if !seen[name] {
			seen[name] = true
			names = append(names, name)
		}
	}
	if reqs, ok := security.([]any); ok {
		for _, req := range reqs {
			if set, ok := req.(map[string]any); ok {
				for name := range set {
					add(name)
				}
			}
		}
	} else {
		for name := range described {
			add(name)
		}
	}
	sortUTF16(names)
	headers := map[string]string{}
	for _, name := range names {
		scheme, _ := described[name].(map[string]any)
		kind, _ := scheme["type"].(string)
		in, _ := scheme["in"].(string)
		header, named := scheme["name"].(string)
		if scheme == nil || !named || "apikey" != asciiLower(kind) || "header" != asciiLower(in) {
			continue
		}
		if _, has := headers[asciiLower(header)]; !has {
			headers[asciiLower(header)] = name
		}
	}
	return headers
}

func routeSecurity(guide map[string]any, method, path string, security any, graphql bool) any {
	corrections := guideOps(guide, method, path, graphql, correctsSecurity, nil)
	if 1 == len(corrections) {
		contract, _ := corrections[0]["contract"].(map[string]any)
		return contract["security"]
	}
	return security
}

func credentialCounts(def, guide map[string]any, declared bool, auth any) map[string]any {
	counts := map[string]int{"required": 0, "optional": 0, "none": 0, "unspecified": 0}
	for id, facts := range OperationIndex(guidedDef(def, guide)) {
		method, path, _ := strings.Cut(id, " ")
		graphql := facts["protocol"] == "graphql"
		security := routeSecurity(guide, method, path, facts["security"], graphql)
		if graphql {
			counts[graphqlCredential(auth, security)]++
		} else {
			counts[credential(security, declared)]++
		}
	}
	return map[string]any{"required": counts["required"], "optional": counts["optional"],
		"none": counts["none"], "unspecified": counts["unspecified"]}
}
