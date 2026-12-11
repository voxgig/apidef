/* Copyright (c) 2026 Voxgig, MIT License */

package apidef

import (
	"maps"
	"regexp"
	"slices"
	"sort"
	"strings"
)

// Mirrors ts/src/transform/relation.ts.

type relationReference struct {
	entity string
	via    string
}

type relationReferences struct {
	query []relationReference
	body  []relationReference
	field []relationReference
}

type areaPath struct {
	plain      bool
	candidates []string
}

type areaReading struct {
	run     []string
	area    map[string]string
	segment map[string]string
}

var referenceKinds = map[string]bool{"query": true, "body": true, "field": true}

var versionLiteralRE = regexp.MustCompile(`(?i)^v?\d+([._-]\d+)*[._-]?((alpha|beta|preview|rc)\d*)?$`)

// A snakified name that an aontu path can hold as one segment.
var areaNameRE = regexp.MustCompile(`^[A-Za-z0-9_]+$`)

// RelationTransform reads each entity's links to other entities, and its area.
func RelationTransform(ctx *ApiDefContext) (*TransformResult, error) {
	kit := getKit(ctx)
	entityMap, _ := kit["entity"].(map[string]any)

	// A GraphQL root field has no path, and its links are not read.
	if graphql, _ := ctx.Def["graphql"].(bool); graphql {
		return &TransformResult{OK: true, Msg: "relation"}, nil
	}

	names := sortedKeys(entityMap)
	entities := map[string]bool{}
	paths := map[string][][]map[string]any{}
	for _, name := range names {
		entities[name] = true
		ment, _ := entityMap[name].(map[string]any)
		descs, _ := ment["paths$"].([]map[string]any)
		list := [][]map[string]any{}
		for _, desc := range descs {
			segments, _ := desc["segments"].([]map[string]any)
			list = append(list, segments)
		}
		paths[name] = list
	}

	chains := map[string][][]ModelRelationLink{}
	for _, name := range names {
		chains[name] = pathChains(name, entities, paths[name])
	}

	for _, name := range names {
		ment, _ := entityMap[name].(map[string]any)
		read := entityChains(name, chains, relationReferencesOf(ment, entities))
		relations, _ := ment["relations"].(map[string]any)
		if relations == nil {
			relations = map[string]any{}
			ment["relations"] = relations
		}
		relations["ancestors"] = modelChains(guideLinks(ctx, name, read, entities))
	}

	areas := readAreas(paths)
	spelled := map[string]string{}
	dropped, _ := ctx.Guide["area"].(map[string]any)
	linked := map[string]bool{}

	for _, name := range names {
		inferred, has := areas.area[name]
		area, ok := guideArea(ctx, name, inferred, has, spelled)
		if ok && guideActive(dropped[area]) {
			ment, _ := entityMap[name].(map[string]any)
			ment["relations"].(map[string]any)["area"] = area
			linked[area] = true
		}
	}

	nodes := map[string]any{}
	for _, name := range sortedKeysBool(linked) {
		segment, read := areas.segment[name]
		if !read {
			segment = spelled[name]
		}
		nodes[name] = map[string]any{"name": name, "segment": segment}
	}
	kit["area"] = nodes

	return &TransformResult{OK: true, Msg: "relation " + strings.Join(names, " ")}, nil
}

func guideEntityOf(guide map[string]any, name string) map[string]any {
	gents, _ := guide["entity"].(map[string]any)
	gent, _ := gents[name].(map[string]any)
	return gent
}

func modelChains(chains [][]ModelRelationLink) []any {
	out := []any{}
	for _, chain := range chains {
		links := []any{}
		for _, link := range chain {
			node := map[string]any{"kind": link.Kind, "entity": link.Entity}
			if link.Via != "" {
				node["via"] = link.Via
			}
			links = append(links, node)
		}
		out = append(out, links)
	}
	return out
}

// guideLinks applies the guide's corrections to the chains read for an
// entity: a link it switches off is taken out, one the definition does not
// give is added, and one read from a query argument, body field or record
// field takes the declared kind.
func guideLinks(ctx *ApiDefContext, entity string, chains [][]ModelRelationLink, entities map[string]bool) [][]ModelRelationLink {
	relation, _ := guideEntityOf(ctx.Guide, entity)["relation"].(map[string]any)
	pathed := [][]ModelRelationLink{}
	referenced := map[string]ModelRelationLink{}
	for _, chain := range chains {
		active := []ModelRelationLink{}
		for _, link := range chain {
			if guideActive(relation[link.Entity]) {
				active = append(active, link)
			}
		}
		if isReferenceChain(active) {
			referenced[active[0].Entity] = active[0]
		} else {
			pathed = append(pathed, active)
		}
	}
	pathed = combineChains(pathed)

	for _, other := range sortedKeys(relation) {
		declared, _ := relation[other].(map[string]any)
		kind, hasKind := declared["kind"].(string)
		via, hasVia := declared["via"].(string)
		onPath := chainsHold(pathed, other)
		_, read := referenced[other]
		// An entry that gives nothing for a link that was read declares nothing.
		kept := !hasKind && !hasVia && (onPath || read)
		if !guideActive(relation[other]) || kept {
			continue
		}

		refused := ""
		switch {
		case !hasKind:
			refused = "gives no kind"
		case other == entity:
			refused = "names the entity itself"
		case !entities[other]:
			refused = "names no active entity"
		case onPath:
			refused = "is already read from the paths of " + entity
		}

		if refused != "" {
			if ctx.Warn != nil {
				ctx.Warn.Warn(map[string]any{
					"note": "guide relation `" + other + "` of entity `" + entity + "` " + refused +
						": no link is added",
					"entity":   entity,
					"relation": other,
				})
			}
			continue
		}

		referenced[other] = ModelRelationLink{Kind: kind, Via: via, Entity: other}
	}

	return appendReferenced(pathed, referenced)
}

func isReferenceChain(chain []ModelRelationLink) bool {
	return 1 == len(chain) && referenceKinds[chain[0].Kind]
}

func chainsHold(chains [][]ModelRelationLink, entity string) bool {
	for _, chain := range chains {
		for _, link := range chain {
			if link.Entity == entity {
				return true
			}
		}
	}
	return false
}

// appendReferenced adds one chain a link, by entity name in code point order.
func appendReferenced(pathed [][]ModelRelationLink, referenced map[string]ModelRelationLink) [][]ModelRelationLink {
	out := append([][]ModelRelationLink{}, pathed...)
	for _, other := range slices.Sorted(maps.Keys(referenced)) {
		out = append(out, []ModelRelationLink{referenced[other]})
	}
	return out
}

// guideArea is the area the guide gives an entity, else the one read from its
// paths. The guide's spellings of each name are kept for an area no path gives.
func guideArea(ctx *ApiDefContext, entity string, inferred string, has bool, spelled map[string]string) (string, bool) {
	given, set := guideEntityOf(ctx.Guide, entity)["area"]
	if !set || given == nil {
		return inferred, has
	}
	if off, isBool := given.(bool); isBool && !off {
		return "", false
	}
	text, isText := given.(string)
	if !isText {
		return inferred, has
	}

	name := Snakify(text)
	if !areaNameRE.MatchString(name) {
		if ctx.Warn != nil {
			ctx.Warn.Warn(map[string]any{
				"note": "guide area `" + text + "` of entity `" + entity + "` is not a name an area" +
					" can take: the area read from its paths is kept",
				"entity": entity,
				"area":   text,
			})
		}
		return inferred, has
	}

	if first, seen := spelled[name]; !seen || text < first {
		spelled[name] = text
	}
	return name, true
}

func relationReferencesOf(ment map[string]any, entities map[string]bool) relationReferences {
	return relationReferences{
		query: queryReferences(ment, entities),
		body:  bodyReferences(ment, entities),
		field: fieldReferences(ment, entities),
	}
}

func activePoints(ment map[string]any, opname string) []map[string]any {
	ops, _ := ment["op"].(map[string]any)
	op, _ := ops[opname].(map[string]any)
	points, _ := op["points"].([]any)
	out := []map[string]any{}
	for _, value := range points {
		point, _ := value.(map[string]any)
		q, _ := point["q"].(map[string]any)
		if point != nil && point["a"] != false && q["$action"] == nil {
			out = append(out, point)
		}
	}
	return out
}

// The argument is tested under the definition's spelling: the model name is
// depluralized, and would read a list of ids as one.
func queryReferences(ment map[string]any, entities map[string]bool) []relationReference {
	found := []relationReference{}
	for _, opname := range []string{"list", "load"} {
		for _, point := range activePoints(ment, opname) {
			args, _ := point["g"].(map[string]any)
			query, _ := args["query"].([]any)
			for _, value := range query {
				arg, _ := value.(map[string]any)
				via, spelled := arg["or"].(string)
				if !spelled {
					via, _ = arg["n"].(string)
				}
				if arg["r"] != true || arg["a"] == false {
					continue
				}
				if entity, ok := idTarget(via, entities); ok {
					found = append(found, relationReference{entity: entity, via: via})
				}
			}
		}
	}
	return found
}

// Required as the field step settles it for the operation.
func bodyReferences(ment map[string]any, entities map[string]bool) []relationReference {
	found := []relationReference{}
	fields, _ := ment["fields"].(map[string]any)
	for _, opname := range []string{"create", "update", "patch"} {
		for _, point := range activePoints(ment, opname) {
			sent := []string{}
			if names, ok := point["bf"].([]any); ok {
				for _, name := range names {
					if text, ok := name.(string); ok {
						sent = append(sent, text)
					}
				}
			}
			rb, _ := point["rb"].(map[string]any)
			parts, _ := rb["fields"].([]any)
			for _, value := range parts {
				part, _ := value.(map[string]any)
				name, _ := part["name"].(string)
				sent = append(sent, fieldName(name))
			}
			for _, via := range sent {
				field, _ := fields[via].(map[string]any)
				required := field["r"]
				ops, _ := field["op"].(map[string]any)
				if own, ok := ops[opname].(map[string]any); ok && own["req"] != nil {
					required = own["req"]
				}
				if required != true {
					continue
				}
				if entity, ok := idTarget(via, entities); ok {
					found = append(found, relationReference{entity: entity, via: via})
				}
			}
		}
	}
	return found
}

func fieldReferences(ment map[string]any, entities map[string]bool) []relationReference {
	found := []relationReference{}
	fields, _ := ment["fields"].(map[string]any)
	for _, via := range sortedKeys(fields) {
		field, _ := fields[via].(map[string]any)
		if field["a"] == false {
			continue
		}
		if entity, ok := idTarget(via, entities); ok {
			found = append(found, relationReference{entity: entity, via: via})
		}
	}
	return found
}

// collectionOf is the entity a path literal names the collection of (ADR-001).
func collectionOf(lit string) string {
	return Depluralize(Snakify(lit))
}

// ownSegmentIndex is where a path holds the entity's own collection: the
// literal before its id, else the last literal naming it, else the last
// literal; -1 for none.
func ownSegmentIndex(segments []map[string]any, entity string) int {
	id := -1
	for i, segment := range segments {
		if segment["var"] == "id" {
			id = i
			break
		}
	}
	for i := id - 1; 0 <= i; i-- {
		if _, isLit := segments[i]["lit"].(string); isLit {
			return i
		}
	}

	last := -1
	for i := len(segments) - 1; 0 <= i; i-- {
		lit, isLit := segments[i]["lit"].(string)
		if !isLit {
			continue
		}
		if entity == collectionOf(lit) {
			return i
		}
		if -1 == last {
			last = i
		}
	}
	return last
}

// pathLinks are the links one path gives an entity, root first.
func pathLinks(segments []map[string]any, entity string, entities map[string]bool) []ModelRelationLink {
	links := []ModelRelationLink{}
	end := ownSegmentIndex(segments, entity)
	for i := 0; i < end; i++ {
		lit, isLit := segments[i]["lit"].(string)
		if !isLit {
			continue
		}
		other := collectionOf(lit)
		if other == entity || !entities[other] {
			continue
		}
		kind := "segment"
		if _, isVar := segments[i+1]["var"].(string); isVar {
			kind = "param"
		}
		links = append(links, ModelRelationLink{Kind: kind, Entity: other})
	}
	return links
}

// combineChains orders chains shortest first; a chain a later one ends with,
// or repeats, is dropped.
func combineChains(chains [][]ModelRelationLink) [][]ModelRelationLink {
	sorted := [][]ModelRelationLink{}
	for _, chain := range chains {
		if 0 < len(chain) {
			sorted = append(sorted, chain)
		}
	}
	sort.SliceStable(sorted, func(i, j int) bool { return len(sorted[i]) < len(sorted[j]) })

	out := [][]ModelRelationLink{}
	for j, chain := range sorted {
		ended := false
		for _, later := range sorted[j+1:] {
			if chainEndsWith(later, chain) {
				ended = true
				break
			}
		}
		if !ended {
			out = append(out, chain)
		}
	}
	return out
}

func chainEndsWith(chain []ModelRelationLink, end []ModelRelationLink) bool {
	from := len(chain) - len(end)
	if from < 0 {
		return false
	}
	for i, link := range end {
		if link.Kind != chain[from+i].Kind || link.Entity != chain[from+i].Entity {
			return false
		}
	}
	return true
}

func pathChains(entity string, entities map[string]bool, paths [][]map[string]any) [][]ModelRelationLink {
	chains := [][]ModelRelationLink{}
	for _, segments := range paths {
		chains = append(chains, pathLinks(segments, entity, entities))
	}
	return combineChains(chains)
}

// idTarget is the entity whose id a parameter or field name holds: the name
// before a closing `_id`, with no role before it and no plural.
func idTarget(name string, entities map[string]bool) (string, bool) {
	snake := Snakify(name)
	if !strings.HasSuffix(snake, "_id") {
		return "", false
	}
	target := strings.TrimSuffix(snake, "_id")
	return target, entities[target]
}

// entityChains are an entity's chains: those of its paths, then one link for
// each other entity a query argument, body field or record field names, by
// entity name. An entity the paths already relate, either way round, takes no
// such link.
func entityChains(entity string, chains map[string][][]ModelRelationLink, found relationReferences) [][]ModelRelationLink {
	pathed := chains[entity]
	referenced := map[string]ModelRelationLink{}
	for _, kind := range []string{"query", "body", "field"} {
		refs := found.query
		if kind == "body" {
			refs = found.body
		} else if kind == "field" {
			refs = found.field
		}
		for _, ref := range refs {
			_, taken := referenced[ref.entity]
			if ref.entity == entity || taken || chainsHold(pathed, ref.entity) ||
				chainsHold(chains[ref.entity], entity) {
				continue
			}
			referenced[ref.entity] = ModelRelationLink{Kind: kind, Via: ref.via, Entity: ref.entity}
		}
	}
	return appendReferenced(pathed, referenced)
}

func versionLiteral(lit string) bool {
	return versionLiteralRE.MatchString(lit)
}

// leadingRun is the literals most entities' paths open with, one position at
// a time: a literal joins while more than half of the entities hold it there,
// below their own segment and after the run so far.
func leadingRun(paths map[string][][]map[string]any) []string {
	run := []string{}
	for {
		at := len(run)
		votes := map[string]map[string]bool{}
		for _, entity := range slices.Sorted(maps.Keys(paths)) {
			for _, segments := range paths[entity] {
				if len(segments) <= at || at >= ownSegmentIndex(segments, entity) {
					continue
				}
				lit, isLit := segments[at]["lit"].(string)
				if !isLit || !opensWith(segments, run) {
					continue
				}
				if votes[lit] == nil {
					votes[lit] = map[string]bool{}
				}
				votes[lit][entity] = true
			}
		}
		joined := false
		for _, lit := range slices.Sorted(maps.Keys(votes)) {
			if len(paths) < 2*len(votes[lit]) {
				run = append(run, lit)
				joined = true
				break
			}
		}
		if !joined {
			return run
		}
	}
}

func opensWith(segments []map[string]any, run []string) bool {
	for i, part := range run {
		if segments[i]["lit"] != part {
			return false
		}
	}
	return true
}

// areaCandidates are the segments of a path that could be its entity's area,
// outermost first: literals after the last one naming an entity and before
// the entity's own.
func areaCandidates(segments []map[string]any, entity string, entities map[string]bool, run []string) []string {
	end := ownSegmentIndex(segments, entity)
	start := 0
	for i := 0; i < end; i++ {
		if lit, isLit := segments[i]["lit"].(string); isLit && entities[collectionOf(lit)] {
			start = i + 1
		}
	}
	candidates := []string{}
	for i := start; i < end; i++ {
		lit, isLit := segments[i]["lit"].(string)
		if !isLit || containsString(run, lit) || versionLiteral(lit) || !areaNameRE.MatchString(Snakify(lit)) {
			continue
		}
		candidates = append(candidates, lit)
	}
	return candidates
}

// areaPathOf is a path's candidates, and whether it ends at the entity's own
// segment.
func areaPathOf(segments []map[string]any, entity string, entities map[string]bool, run []string) areaPath {
	end := ownSegmentIndex(segments, entity)
	plain := 0 <= end
	for i := end + 1; plain && i < len(segments); i++ {
		if _, isLit := segments[i]["lit"].(string); isLit {
			plain = false
		}
	}
	return areaPath{plain: plain, candidates: areaCandidates(segments, entity, entities, run)}
}

// entityArea is the name of the first candidate of the first path that every
// path holds, reading the paths that end at the entity's own segment when
// there are any.
func entityArea(paths []areaPath) (string, bool) {
	read := [][]string{}
	for _, plain := range []bool{true, false} {
		for _, path := range paths {
			if plain && !path.plain {
				continue
			}
			names := []string{}
			for _, lit := range path.candidates {
				names = append(names, Snakify(lit))
			}
			read = append(read, names)
		}
		if 0 < len(read) {
			break
		}
	}
	if 0 == len(read) {
		return "", false
	}
	for _, name := range read[0] {
		held := true
		for _, names := range read {
			if !containsString(names, name) {
				held = false
				break
			}
		}
		if held {
			return name, true
		}
	}
	return "", false
}

// readAreas are the areas a definition's paths give: the leading run left
// out, each entity's area, and the first spelling in code point order of
// every name.
func readAreas(paths map[string][][]map[string]any) areaReading {
	names := slices.Sorted(maps.Keys(paths))
	entities := map[string]bool{}
	for _, entity := range names {
		entities[entity] = true
	}
	reading := areaReading{
		run:     leadingRun(paths),
		area:    map[string]string{},
		segment: map[string]string{},
	}

	for _, entity := range names {
		read := []areaPath{}
		for _, segments := range paths[entity] {
			path := areaPathOf(segments, entity, entities, reading.run)
			read = append(read, path)
			for _, lit := range path.candidates {
				name := Snakify(lit)
				if first, seen := reading.segment[name]; !seen || lit < first {
					reading.segment[name] = lit
				}
			}
		}
		if name, ok := entityArea(read); ok {
			reading.area[entity] = name
		}
	}

	return reading
}
