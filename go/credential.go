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

// A GraphQL schema cannot say, so only a build option that makes the API
// public settles it.
func graphqlCredential(auth any) string {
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

func routeSecurity(guide map[string]any, method, path string, security any) any {
	corrections := guideOps(guide, method, path, false, correctsSecurity, nil)
	if 1 == len(corrections) {
		contract, _ := corrections[0]["contract"].(map[string]any)
		return contract["security"]
	}
	return security
}

func credentialCounts(def, guide map[string]any, declared bool, auth any) map[string]any {
	counts := map[string]int{"required": 0, "optional": 0, "none": 0, "unspecified": 0}
	for id, facts := range OperationIndex(def) {
		method, path, _ := strings.Cut(id, " ")
		if facts["protocol"] == "graphql" {
			counts[graphqlCredential(auth)]++
		} else {
			counts[credential(routeSecurity(guide, method, path, facts["security"]), declared)]++
		}
	}
	return map[string]any{"required": counts["required"], "optional": counts["optional"],
		"none": counts["none"], "unspecified": counts["unspecified"]}
}
