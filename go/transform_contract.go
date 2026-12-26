package apidef

import (
	"maps"
	"slices"
	"strings"
)

func ContractTransform(ctx *ApiDefContext) (*TransformResult, error) {
	entities, _ := getKit(ctx)["entity"].(map[string]any)
	paths, _ := ctx.Def["paths"].(map[string]any)
	info, _ := getKit(ctx)["info"].(map[string]any)
	declared := declaresScheme(ctx.Def, ctx.Guide)
	given := guidedDef(ctx.Def, ctx.Guide)
	// A path item's servers reach each of its points: each note once, sorted so
	// the warnings do not depend on the order the points are visited in.
	notes := map[string]bool{}
	note := func(text string) { notes[text] = true }
	for _, ev := range entities {
		entity, _ := ev.(map[string]any)
		ops, _ := entity["op"].(map[string]any)
		for _, ov := range ops {
			op, _ := ov.(map[string]any)
			points, _ := op["points"].([]any)
			for _, pv := range points {
				point, _ := pv.(map[string]any)
				orig, _ := point["o"].(string)
				verb, _ := point["m"].(string)
				path, _ := paths[orig].(map[string]any)
				method, _ := path[strings.ToLower(verb)].(map[string]any)
				query, _ := ctx.Def["query"].(map[string]any)
				mutation, _ := ctx.Def["mutation"].(map[string]any)
				graphql := query[orig]
				if graphql == nil {
					graphql = mutation[orig]
				}
				if method == nil && graphql == nil {
					continue
				}
				guideKind := "path"
				if graphql != nil {
					guideKind = "field"
				}
				ge, _ := ctx.Guide["entity"].(map[string]any)
				gent, _ := ge[entity["name"].(string)].(map[string]any)
				gp, _ := gent[guideKind].(map[string]any)
				gpath, _ := gp[orig].(map[string]any)
				opname, _ := op["name"].(string)
				gop := ownGuideOp(gpath, opname, verb)
				if v, ok := gop["live"]; ok {
					point["li"] = v
				}
				source := "openapi3"
				if ctx.Def["swagger"] != nil {
					source = "swagger2"
				}
				if graphql != nil {
					source = "graphql"
				}
				point["co"] = map[string]any{"version": 2, "id": verb + " " + orig, "source": source}
				security := pointSecurity(given, gop, point)
				if graphql != nil {
					point["cr"] = graphqlCredential(info["auth"], security)
				} else {
					point["cr"] = credential(security, declared)
				}
				if servers := pointServers(ctx.Def, orig, verb, note); servers != nil {
					point["sv"] = servers
				}
			}
		}
	}
	if ctx.Warn != nil {
		sorted := slices.Collect(maps.Keys(notes))
		sortUTF16(sorted)
		for _, text := range sorted {
			ctx.Warn.Warn(map[string]any{"note": text})
		}
	}
	return &TransformResult{OK: true, Msg: "contract"}, nil
}

// ownGuideOp mirrors ts/src/transform/contract.ts: update also holds a
// promoted PATCH and a create made only of actions, whose guide ops keep their
// own names, so the one with the point's method is its own.
func ownGuideOp(gpath map[string]any, opname string, verb string) map[string]any {
	goops, _ := gpath["op"].(map[string]any)
	named, _ := goops[opname].(map[string]any)
	if opname != "update" || sameMethod(named, verb) {
		return named
	}
	for _, name := range []string{"patch", "create"} {
		if alt, _ := goops[name].(map[string]any); sameMethod(alt, verb) {
			return alt
		}
	}
	return named
}

func sameMethod(gop map[string]any, verb string) bool {
	method, _ := gop["method"].(string)
	return gop != nil && strings.EqualFold(method, verb)
}
