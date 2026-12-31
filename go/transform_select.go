/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"encoding/json"
	"maps"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strings"
)

// SelectTransform selects response fields from OpenAPI definitions.
func SelectTransform(ctx *ApiDefContext) (*TransformResult, error) {
	kit := getKit(ctx)
	guide := ctx.Guide
	entityMap := kit["entity"].(map[string]any)

	msg := "select "
	guideEntity, _ := guide["entity"].(map[string]any)

	for _, entname := range sortedKeys(entityMap) {
		ment := entityMap[entname]
		mentMap, _ := ment.(map[string]any)
		if mentMap == nil {
			continue
		}
		applySession(guide, entname, mentMap)
		opMap, _ := mentMap["op"].(map[string]any)
		for _, opkey := range sortedKeys(opMap) {
			mop := opMap[opkey]
			mopMap, _ := mop.(map[string]any)
			if mopMap == nil {
				continue
			}
			points, _ := mopMap["points"].([]any)

			for _, pt := range points {
				mtarget, _ := pt.(map[string]any)
				if mtarget == nil {
					continue
				}
				method, _ := mtarget["m"].(string)
				path, _ := mtarget["o"].(string)
				media, _ := guideBodyMedia(guide, entname, opkey, method, path)
				resolveSelect(guideEntity, entname, mtarget, arrayCarrier(ctx.Def, mtarget, media))
			}

			if len(points) > 0 {
				sortPoints(mopMap)
				separateSelectors(ctx, mentMap, mopMap)
				warnSharedSelectors(ctx, mentMap, mopMap)
			}
		}
		resolveCompletions(ctx, mentMap)
		msg += entname + " "
	}
	applyParts(ctx)

	return &TransformResult{OK: true, Msg: msg}, nil
}

func resolveSelect(guideEntity map[string]any, entname string, mtarget map[string]any, carrier *arrayCarrierInfo) {
	selectMap, _ := mtarget["q"].(map[string]any)
	if selectMap == nil {
		selectMap = map[string]any{"exist": []any{}}
		mtarget["q"] = selectMap
	}

	margs, _ := mtarget["g"].(map[string]any)
	argKinds := []string{"params", "query", "header", "cookie"}

	exist, _ := selectMap["exist"].([]any)
	existSet := map[string]bool{}
	for _, e := range exist {
		if s, ok := e.(string); ok {
			existSet[s] = true
		}
	}

	graphql := isGraphqlPoint(mtarget)
	for _, kind := range argKinds {
		kindArgs, _ := margs[kind].([]any)
		for _, arg := range kindArgs {
			argMap, _ := arg.(map[string]any)
			if argMap == nil {
				continue
			}
			if required, _ := argMap["r"].(bool); argMap["a"] == false || (!required && (graphql || "params" != kind)) {
				continue
			}
			name, _ := argMap["n"].(string)
			if !existSet[name] {
				exist = append(exist, name)
				existSet[name] = true
			}
		}
	}

	// The field an array body is sent from, when the body is required.
	if carrier != nil && carrier.required && !existSet[carrier.name] {
		exist = append(exist, carrier.name)
		existSet[carrier.name] = true
	}

	// Sort exist
	sort.Slice(exist, func(i, j int) bool {
		si, _ := exist[i].(string)
		sj, _ := exist[j].(string)
		return lessUTF16(si, sj)
	})
	selectMap["exist"] = exist

	// Check for actions. REST guides key entries by path, GraphQL guides by root field.
	gent, _ := guideEntity[entname].(map[string]any)
	if gent != nil {
		orig, _ := mtarget["o"].(string)
		gpaths, _ := gent["path"].(map[string]any)
		entry := gpaths[orig]
		if entry == nil {
			gfields, _ := gent["field"].(map[string]any)
			entry = gfields[orig]
		}
		if gpath, ok := entry.(map[string]any); ok {
			actions := activeActions(gpath["action"])
			for _, actname := range sortedKeys(actions) {
				selectMap["$action"] = actname
				actdesc, _ := actions[actname].(map[string]any)
				binary, _ := actdesc["binary"].(map[string]any)
				rb, _ := mtarget["rb"].(map[string]any)
				rs, _ := mtarget["rs"].(map[string]any)
				if bn := pointBinary(safeStr(mtarget["m"]), rb, rs, binary); bn != nil {
					mtarget["bn"] = bn
				}
				break
			}
			if link := pointLinks(gpath, mtarget); link != nil {
				bn, _ := mtarget["bn"].(map[string]any)
				if bn == nil {
					bn = map[string]any{}
				}
				bn["link"] = link
				mtarget["bn"] = bn
			}
		}
	}
}

func sortPoints(mop map[string]any) {
	points, _ := mop["points"].([]any)
	sort.SliceStable(points, func(i, j int) bool {
		ai, _ := points[i].(map[string]any)
		aj, _ := points[j].(map[string]any)
		si, _ := ai["q"].(map[string]any)
		sj, _ := aj["q"].(map[string]any)
		ei, _ := si["exist"].([]any)
		ej, _ := sj["exist"].([]any)

		order := len(ej) - len(ei)
		if order != 0 {
			return order < 0
		}

		// A plain point sorts before an action point, keeping the order total.
		aai, hasi := si["$action"].(string)
		aaj, hasj := sj["$action"].(string)
		if hasi != hasj {
			return hasj
		}
		if aai != aaj {
			return lessUTF16(aai, aaj)
		}

		return lessUTF16(existStr(ei), existStr(ej))
	})
}

// sharedSelectors mirrors ts/src/transform/select.ts: the first point whose
// selector matches is chosen, so of the points that share a selector only the
// first is ever reached.
func sharedSelectors(mop map[string]any) [][]map[string]any {
	points, _ := mop["points"].([]any)
	keys := []string{}
	groups := map[string][]map[string]any{}
	for _, pt := range points {
		mpoint, _ := pt.(map[string]any)
		if mpoint == nil {
			continue
		}
		q, _ := mpoint["q"].(map[string]any)
		var action any
		if a, ok := q["$action"].(string); ok {
			action = a
		}
		b, _ := json.Marshal([]any{action, q["exist"]})
		key := string(b)
		if _, ok := groups[key]; !ok {
			keys = append(keys, key)
		}
		groups[key] = append(groups[key], mpoint)
	}
	shared := [][]map[string]any{}
	for _, key := range keys {
		if 1 < len(groups[key]) {
			shared = append(shared, groups[key])
		}
	}
	return shared
}

// separateSelectors mirrors ts/src/transform/select.ts: the point a call
// reaches keeps the shared selector, and each other takes an action that sets
// it apart from that one.
func separateSelectors(ctx *ApiDefContext, ment map[string]any, mop map[string]any) {
	entname, _ := ment["name"].(string)
	opname, _ := mop["name"].(string)
	taken := map[string]bool{}
	points, _ := mop["points"].([]any)
	for _, pt := range points {
		mpoint, _ := pt.(map[string]any)
		q, _ := mpoint["q"].(map[string]any)
		if action, ok := q["$action"].(string); ok {
			taken[action] = true
		}
	}

	given := map[string]bool{}

	for _, group := range sharedSelectors(mop) {
		kept := keptPoint(ctx.Def, entname, opname, group)
		// The first of equal selectors is the one a call reaches.
		mop["points"] = keptFirst(mop["points"], group[kept])
		q, _ := group[kept]["q"].(map[string]any)
		shared, exist := q["$action"], q["exist"]
		key := func(parts ...any) string {
			b, _ := json.Marshal(append([]any{shared}, parts...))
			return string(b)
		}
		for i, mpoint := range group {
			if i == kept {
				continue
			}
			names := ownActions(entname, group[kept], mpoint)
			at := slices.IndexFunc(names, func(name string) bool { return !taken[name] })
			if at < 0 {
				// Like the action the group shares, a name also serves its other arguments.
				at = slices.IndexFunc(names, func(name string) bool {
					return given[key(name)] && !given[key(name, exist)]
				})
			}
			if at < 0 {
				continue
			}
			action := names[at]
			taken[action], given[key(action)], given[key(action, exist)] = true, true, true
			mpoint["q"].(map[string]any)["$action"] = action
			if ctx.Log != nil {
				ctx.Log.Info(map[string]any{
					"point": "shared-selector-action", "entity": entname, "op": opname, "action": action,
					"note": pointLabel(mpoint) + " on entity=" + entname + " op=" + opname +
						" takes the action " + action + ": " + pointLabel(group[kept]) +
						" has the same selector and keeps it.",
				})
			}
		}
	}
	sortPoints(mop)
}

// keptPoint mirrors ts/src/transform/select.ts: a field that names the
// entity, else the first that is not deprecated, where a route that answers
// JSON goes before one that answers a file.
func keptPoint(def map[string]any, entname string, opname string, group []map[string]any) int {
	for i, mpoint := range group {
		field := Snakify(safeStr(mpoint["o"]))
		if isGraphqlPoint(mpoint) && (("list" == opname && field != entname && Depluralize(field) == entname) ||
			("list" != opname && field == entname)) {
			return i
		}
	}
	first := -1
	for i, mpoint := range group {
		orig := safeStr(mpoint["o"])
		paths, _ := def["paths"].(map[string]any)
		item, _ := paths[orig].(map[string]any)
		decl, _ := item[strings.ToLower(safeStr(mpoint["m"]))].(map[string]any)
		if isGraphqlPoint(mpoint) {
			query, _ := def["query"].(map[string]any)
			mutation, _ := def["mutation"].(map[string]any)
			var ok bool
			if decl, ok = query[orig].(map[string]any); !ok {
				decl, _ = mutation[orig].(map[string]any)
			}
		}
		if decl["deprecated"] == true {
			continue
		}
		if first < 0 {
			first = i
		}
		if "raw" != answerKind(group[first]) || "json" == answerKind(mpoint) {
			return i
		}
	}
	return max(first, 0)
}

func keptFirst(points any, kept map[string]any) []any {
	out := []any{kept}
	for _, pt := range points.([]any) {
		if mpoint, _ := pt.(map[string]any); reflect.ValueOf(mpoint).Pointer() != reflect.ValueOf(kept).Pointer() {
			out = append(out, pt)
		}
	}
	return out
}

func answerKind(mpoint map[string]any) string {
	rs, _ := mpoint["rs"].(map[string]any)
	return safeStr(rs["kind"])
}

// ownActions mirrors ts/src/transform/select.ts: the actions that would set a
// point apart, the shortest first. Its field less the entity's name, else its
// path's own literals, or the method where the path is the same, before the
// action it has.
func ownActions(entname string, kept map[string]any, mpoint map[string]any) []string {
	orig, keptOrig := safeStr(mpoint["o"]), safeStr(kept["o"])
	if isGraphqlPoint(mpoint) {
		field := Snakify(orig)
		return []string{lessEntity(field, entname), field}
	}
	spelled := func(path string) string { return strings.ReplaceAll(selectorPath(path), ":", "/") }
	own := []string{}
	if spelled(orig) != spelled(keptOrig) {
		shared := map[string]bool{}
		for _, lit := range pathLiterals(keptOrig) {
			shared[lit] = true
		}
		apart := []string{}
		for _, lit := range pathLiterals(orig) {
			if !shared[lit] {
				apart = append(apart, lit)
			}
		}
		own = append(own, literalsAction(apart), literalsAction(pathLiterals(orig)))
	} else if safeStr(mpoint["m"]) != safeStr(kept["m"]) {
		own = append(own, strings.ToLower(safeStr(mpoint["m"])))
	} else {
		own = append(own, formatAction(mpoint, kept))
	}
	q, _ := mpoint["q"].(map[string]any)
	action, has := q["$action"].(string)
	out := []string{}
	for _, name := range own {
		if "" == name {
			continue
		}
		if has {
			name += "_" + action
		}
		out = append(out, name)
	}
	return out
}

var mediaTypeRE = regexp.MustCompile(`^[^/]*/`)
var mediaTailRE = regexp.MustCompile(`[;+].*$`)

// formatAction mirrors ts/src/transform/select.ts: the format a route's path
// names beside the other's, else that of the file it answers.
func formatAction(mpoint map[string]any, kept map[string]any) string {
	shared := pathFormats(safeStr(kept["o"]))
	apart := []string{}
	for _, format := range pathFormats(safeStr(mpoint["o"])) {
		if !slices.Contains(shared, format) {
			apart = append(apart, format)
		}
	}
	own := literalsAction(apart)
	if own != "" || "raw" != answerKind(mpoint) || "raw" == answerKind(kept) {
		return own
	}
	rs, _ := mpoint["rs"].(map[string]any)
	return literalsAction([]string{mediaTailRE.ReplaceAllString(mediaTypeRE.ReplaceAllString(safeStr(rs["media"]), ""), "")})
}

// lessEntity mirrors ts/src/transform/select.ts.
func lessEntity(field string, entity string) string {
	words := strings.Split(field, "_")
	size := len(strings.Split(entity, "_"))
	names := func(run []string) bool { return Depluralize(strings.Join(run, "_")) == entity }
	if size < len(words) {
		if names(words[:size]) {
			words = words[size:]
		} else if names(words[len(words)-size:]) {
			words = words[:len(words)-size]
		}
	}
	return strings.Join(words, "_")
}

func isGraphqlPoint(mpoint map[string]any) bool {
	return "graphql" == mpoint["k"]
}

func pointLabel(mpoint map[string]any) string {
	return safeStr(mpoint["m"]) + " " + safeStr(mpoint["o"])
}

// warnSharedSelectors mirrors ts/src/transform/select.ts.
func warnSharedSelectors(ctx *ApiDefContext, ment map[string]any, mop map[string]any) {
	if ctx.Warn == nil {
		return
	}
	entname, _ := ment["name"].(string)
	opname, _ := mop["name"].(string)
	for _, group := range sharedSelectors(mop) {
		names := make([]string, len(group))
		for i, mpoint := range group {
			names[i] = pointLabel(mpoint)
		}
		q, _ := group[0]["q"].(map[string]any)
		exist, _ := q["exist"].([]any)
		parts := []string{}
		for _, e := range exist {
			if s, ok := e.(string); ok {
				parts = append(parts, s)
			}
		}
		existText := strings.Join(parts, ",")
		if "" == existText {
			existText = "none"
		}
		actionText := ""
		if action, ok := q["$action"].(string); ok {
			actionText = "; $action: " + action
		}
		ctx.Warn.Warn(map[string]any{
			"note": "Points " + strings.Join(names[:len(names)-1], ", ") + " and " + names[len(names)-1] +
				" on entity=" + entname + " op=" + opname + " have the same selector" +
				" (exist: " + existText + actionText + "), so only " + names[0] + " is ever chosen." +
				" An action or another entity in guide.aontu tells them apart.",
			"entity": entname,
			"op":     opname,
			"points": names,
		})
	}
}

// resolveCompletions mirrors ts/src/transform/select.ts: the operation a
// link's guide entry says completes an upload, and its arguments, under the
// model's names.
func resolveCompletions(ctx *ApiDefContext, ment map[string]any) {
	entname, _ := ment["name"].(string)
	entities := mapAt(getKit(ctx), "entity")
	ops, _ := ment["op"].(map[string]any)
	for _, opname := range sortedKeys(ops) {
		mop, _ := ops[opname].(map[string]any)
		points, _ := mop["points"].([]any)
		for _, pt := range points {
			mpoint, _ := pt.(map[string]any)
			bn, _ := mpoint["bn"].(map[string]any)
			links, _ := bn["link"].([]any)
			for _, one := range links {
				link, _ := one.(map[string]any)
				complete, _ := link["complete"].(map[string]any)
				if complete == nil {
					continue
				}
				op, action := safeStr(complete["op"]), safeStr(complete["action"])
				warn := func(text string) {
					if ctx.Warn == nil {
						return
					}
					actionText := ""
					if action != "" {
						actionText = " $action=" + action
					}
					ctx.Warn.Warn(map[string]any{
						"note": "Link " + safeStr(link["url"]) + " of " + pointLabel(mpoint) +
							" on entity=" + entname + " op=" + opname + " is completed by op=" + op + actionText +
							", which " + text,
						"entity": entname,
						"op":     opname,
						"link":   safeStr(link["url"]),
					})
				}
				modelOp, modelAction, completing := modelPoints(ctx.Guide, entities, entname, complete, true)
				if len(completing) == 0 {
					warn("the entity does not have, so nothing tells the API that the file has arrived." +
						" Name another in guide.aontu.")
					continue
				}
				fields, unknown := modelFields(completing, mapAt(complete, "fields"))
				complete = maps.Clone(complete)
				complete["op"] = modelOp
				if modelAction != "" {
					complete["action"] = modelAction
				}
				if complete["fields"] != nil {
					complete["fields"] = fields
				}
				link["complete"] = complete
				for _, name := range unknown {
					warn("has no argument or body field for `" + name + "`. Name another in guide.aontu.")
				}
			}
		}
	}
}

func existStr(exist []any) string {
	var parts []string
	for _, e := range exist {
		if s, ok := e.(string); ok {
			parts = append(parts, s)
		}
	}
	return joinStr(parts, "\t")
}

func joinStr(parts []string, sep string) string {
	result := ""
	for i, p := range parts {
		if i > 0 {
			result += sep
		}
		result += p
	}
	return result
}
