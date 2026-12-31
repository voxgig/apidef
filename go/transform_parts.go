/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"maps"
	"regexp"
	"slices"
	"strings"
)

const partsDialect = "parts"

var partsSessionOps = []string{"part", "complete", "abort", "held"}

var partsComputed = []string{"number", "range", "offset", "size", "md5", "sha1", "sha256", "sha512"}
var partsComputedRE = regexp.MustCompile(`\{(?:number|range|offset|size|(?:md5|sha1|sha256|sha512)(?::hex)?)\}`)

var partsOpeningWords = []string{"create", "start", "init", "initiate", "begin", "open"}

// Literals that a part's own variable follows.
var partLiterals = []string{"parts", "part", "chunks", "chunk", "blocks", "block", "segments", "segment"}

// Headers that HTTP itself, or the credential, gives a value.
var partsOwnHeaders = []string{"accept", "contenttype", "authorization"}

var pathVarRE = regexp.MustCompile(`\{([^}]+)\}`)
var varMethodRE = regexp.MustCompile(`^(\{[^}]+\})(:.+)$`)

// partsRoute is one operation of the guide on one of its paths.
type partsRoute struct {
	entity string
	path   string
	method string
	op     string
	action string
	gpath  map[string]any
	gop    map[string]any
	req    any
}

type partsArg struct {
	name     string
	as       string
	at       string
	required bool
	bytes    bool
	schema   any
	param    map[string]any
}

// partsAround is what a session's operations can take a value from: the path
// of its record, what opening and loading it answer, and what the caller gave
// to open it.
type partsAround struct {
	item    []string
	records []heldProps
	opens   map[string]bool
}

func mapAt(node any, keys ...string) map[string]any {
	held, _ := node.(map[string]any)
	for _, key := range keys {
		held, _ = held[key].(map[string]any)
	}
	return held
}

func numberOf(value any) (float64, bool) {
	switch n := value.(type) {
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case float64:
		return n, true
	}
	return 0, false
}

func partsSession(gent map[string]any) map[string]any {
	session := mapAt(gent, "session")
	if session["dialect"] != partsDialect || !guideActive(session) || !guideActive(gent) {
		return nil
	}
	return session
}

func sessionOp(session map[string]any, key string) map[string]any {
	if sop := mapAt(session, key); sop != nil && guideActive(sop) {
		return sop
	}
	return nil
}

// sessionValues mirrors ts/src/transform/parts.ts: the values one operation is
// given, each under the words that name it.
func sessionValues(sop map[string]any) [][2]string {
	out := [][2]string{}
	add := func(at string, value any) {
		if text := safeStr(value); text != "" {
			out = append(out, [2]string{at, text})
		}
	}
	for _, one := range [][2]string{{"", "fields"}, {"item ", "item"}} {
		held, isMap := sop[one[1]].(map[string]any)
		if !isMap {
			add(strings.TrimSpace(one[0]), sop[one[1]])
			continue
		}
		for _, name := range sortedKeys(held) {
			add(one[0]+"`"+name+"`", held[name])
		}
	}
	return out
}

// partsErrors mirrors ts/src/transform/parts.ts: what is wrong with each
// session in parts that is on, as the guide leaves it.
func partsErrors(guide map[string]any) []string {
	errs := []string{}
	entities := mapAt(guide, "entity")
	for _, ename := range sortedKeys(entities) {
		session := partsSession(mapAt(entities, ename))
		if session == nil {
			continue
		}
		where := "session of " + ename + ": "
		if sessionOp(session, "part") == nil {
			errs = append(errs, where+"no part, so nothing says which operation takes a part of the file")
		}
		for _, key := range partsSessionOps {
			sop := sessionOp(session, key)
			if sop == nil {
				continue
			}
			if safeStr(sop["op"]) == "" {
				errs = append(errs, where+key+" has no op, so nothing says which operation it is")
			}
			for _, one := range sessionValues(sop) {
				if strings.ContainsAny(partsComputedRE.ReplaceAllString(one[1], ""), "{}") {
					errs = append(errs, where+key+" gives "+one[0]+" the value `"+one[1]+"`, and what stands in"+
						" braces is one of "+strings.Join(partsComputed, ", "))
				}
			}
			if itemOf(sop["item"]) != nil && safeStr(sop["list"]) == "" {
				errs = append(errs, where+key+" has an item and no list, so nothing says which field lists the parts")
			}
			if first, isNumber := numberOf(sop["first"]); isNumber {
				if _, whole := boundOf(sop["first"]); !whole {
					errs = append(errs, where+key+" has first "+jsNumberString(first)+
						", which is neither 0 nor a positive whole number")
				}
			}
		}
	}
	return errs
}

// itemOf mirrors ts/src/transform/parts.ts: one whose keys are all refused is
// no item.
func itemOf(item any) any {
	held, isMap := item.(map[string]any)
	if !isMap {
		if text := safeStr(item); text != "" {
			return text
		}
		return nil
	}
	kept := map[string]any{}
	for name, value := range held {
		if safeStr(value) != "" {
			kept[name] = value
		}
	}
	if len(kept) == 0 {
		return nil
	}
	return kept
}

// segmentsOf mirrors ts/src/transform/parts.ts: a path as its segments, a
// custom method after a variable on its own.
func segmentsOf(path string) []string {
	out := []string{}
	for _, part := range guideParts(path) {
		if m := varMethodRE.FindStringSubmatch(part); m != nil {
			out = append(out, m[1], m[2])
		} else {
			out = append(out, part)
		}
	}
	return out
}

func sameSegment(a, b string) bool {
	return a == b || (isParam(a) && isParam(b))
}

func beneathPath(path, item []string) bool {
	if len(path) < len(item) {
		return false
	}
	for i, segment := range item {
		if !sameSegment(segment, path[i]) {
			return false
		}
	}
	return true
}

func samePath(a, b []string) bool {
	return len(a) == len(b) && beneathPath(a, b)
}

func varsOf(segments []string) []int {
	out := []int{}
	for i, segment := range segments {
		if isParam(segment) {
			out = append(out, i)
		}
	}
	return out
}

// itemPaths mirrors ts/src/transform/parts.ts: where an entity's records are,
// a plain path that ends in the record's key, or the path of an action, cut
// after it.
func itemPaths(gent map[string]any) [][]string {
	out := [][]string{}
	paths := mapAt(gent, "path")
	for _, path := range sortedKeys(paths) {
		if !guideActive(paths[path]) {
			continue
		}
		gpath := mapAt(paths, path)
		segments := segmentsOf(path)
		vars := varsOf(segments)
		if len(vars) == 0 {
			continue
		}
		at := slices.IndexFunc(vars, func(i int) bool {
			return ParamName(ParamOf(segments[i]), mapAt(gpath, "rename", "param")) == "id"
		})
		if at < 0 {
			at = len(vars) - 1
		}
		key := vars[at]
		plain := len(activeActions(gpath["action"])) == 0
		if (plain && key != len(segments)-1) ||
			(vars[0] < key && containsString(partLiterals, flatName(segments[key-1]))) {
			continue
		}
		item := segments[:key+1]
		if !slices.ContainsFunc(out, func(other []string) bool { return samePath(other, item) }) {
			out = append(out, item)
		}
	}
	return out
}

func deepestPath(items [][]string, path []string) []string {
	var found []string
	for _, item := range items {
		if beneathPath(path, item) && len(found) < len(item) {
			found = item
		}
	}
	return found
}

func routesOf(gent map[string]any, entity string) []partsRoute {
	out := []partsRoute{}
	paths := mapAt(gent, "path")
	for _, path := range sortedKeys(paths) {
		if !guideActive(paths[path]) {
			continue
		}
		gpath := mapAt(paths, path)
		action := ""
		if names := sortedKeys(activeActions(gpath["action"])); 0 < len(names) {
			action = names[0]
		}
		gops := mapAt(gpath, "op")
		for _, key := range sortedKeys(gops) {
			if gop := mapAt(gops, key); guideActive(gops[key]) {
				out = append(out, partsRoute{
					entity: entity, path: path, method: strings.ToUpper(safeStr(gop["method"])),
					op: guideOpName(key, gop), action: action, gpath: gpath, gop: gop,
				})
			}
		}
	}
	return out
}

func pathArgs(route partsRoute, params []map[string]any) []partsArg {
	out := []partsArg{}
	for _, m := range pathVarRE.FindAllStringSubmatch(route.path, -1) {
		var param map[string]any
		if i := slices.IndexFunc(params, func(one map[string]any) bool {
			return one["in"] == "path" && one["name"] == m[1]
		}); 0 <= i {
			param = params[i]
		}
		out = append(out, partsArg{
			name: m[1], as: ParamName(m[1], mapAt(route.gpath, "rename", "param")), at: "path", required: true,
			schema: paramSchema(param), param: param,
		})
	}
	return out
}

func (route partsRoute) media() string {
	return safeStr(mapAt(route.gop, "body")["media"])
}

// bodyArgs mirrors ts/src/transform/parts.ts: the body fields a caller names.
// The request transform decides which object has them, and which field an array
// body is sent from.
func bodyArgs(def map[string]any, route partsRoute) []partsArg {
	method, path, media := route.method, route.path, route.media()
	body := requestBody(def, method, path, media)
	if body["kind"] == "raw" {
		return nil
	}
	json := body == nil || body["kind"] == "json"
	list := arrayRequestSchema(def, method, path, media)
	req := route.req
	if req == nil {
		req = mapAt(route.gop, "transform")["req"]
	}
	if req == nil && list != nil {
		req = "`reqdata." + arrayBodyField(list, route.entity, nil) + "`"
	}
	if req == nil {
		req = bodyRequestTransform(requestSchema(def, method, path, media), route.entity)
	}
	mpoint := map[string]any{"m": method, "o": path, "t": map[string]any{"req": req}}
	args := []partsArg{}
	for _, field := range composedFields(requestFieldSchema(def, mpoint, media)) {
		if field["readOnly"] == true {
			continue
		}
		name := safeStr(field["key$"])
		as, held := name, any(field)
		if json {
			as = fieldName(name)
		}
		if islist, _ := propIsList(field); islist {
			held = field["items"]
		}
		args = append(args, partsArg{
			name: name, as: as, at: "body", required: field["required"] == true,
			bytes: !json && binarySchema(held), schema: field,
		})
	}
	if carrier := arrayCarrier(def, mpoint, media); carrier != nil {
		args = append(args, partsArg{
			name: carrier.name, as: carrier.name, at: "body", required: carrier.required, schema: list,
		})
	}
	return args
}

func routeArgs(def map[string]any, route partsRoute) []partsArg {
	pathdef := mapAt(def, "paths", route.path)
	params := []map[string]any{}
	for _, one := range routeParams(pathdef, mapAt(pathdef, strings.ToLower(route.method))) {
		param, _ := one.(map[string]any)
		if _, named := param["name"].(string); named {
			params = append(params, param)
		}
	}
	args := pathArgs(route, params)
	for _, param := range params {
		at := safeStr(param["in"])
		if !slices.Contains([]string{"query", "header", "cookie"}, at) {
			continue
		}
		name := safeStr(param["name"])
		as, renamed := RenameTarget(name, mapAt(route.gpath, "rename", at))
		if !renamed {
			as = name
		}
		args = append(args, partsArg{
			name: name, as: as, at: at, required: param["required"] == true, schema: paramSchema(param), param: param,
		})
	}
	return append(args, bodyArgs(def, route)...)
}

func hasBinaryField(body map[string]any) bool {
	fields, _ := body["fields"].([]any)
	return slices.ContainsFunc(fields, func(field any) bool { return mapAt(field)["binary"] == true })
}

// takesBytes mirrors ts/src/transform/parts.ts: a request that is bytes, or
// says which of a file's bytes it holds.
func takesBytes(def map[string]any, route partsRoute) bool {
	body := requestBody(def, route.method, route.path, route.media())
	return body["binary"] == true || hasBinaryField(body) ||
		slices.ContainsFunc(routeArgs(def, route), func(arg partsArg) bool {
			return arg.at == "header" && flatName(arg.name) == "contentrange"
		})
}

func propNamed(props map[string]any, name string) (string, bool) {
	for _, key := range sortedKeys(props) {
		if flatName(name) == flatName(key) && !strings.Contains(key, ".") {
			return key, true
		}
	}
	return "", false
}

// answeredRecord mirrors ts/src/transform/parts.ts: the object of an answer
// that is the session's record, the whole of it where that has the session's
// key, else the one it holds that does.
func answeredRecord(def map[string]any, route *partsRoute, keys []string) []heldProps {
	if route == nil {
		return nil
	}
	held := heldObjects(linkOpdef(def, route.method, route.path), mapAt(route.gop, "transform")["res"])
	having := func(among []heldProps, names []string) []heldProps {
		for _, one := range among {
			if slices.ContainsFunc(names, func(name string) bool {
				_, has := propNamed(one.props, name)
				return has
			}) {
				return []heldProps{one}
			}
		}
		return nil
	}
	whole := held[:min(1, len(held))]
	if record := having(whole, append(slices.Clone(keys), "id")); record != nil {
		return record
	}
	if record := having(held, keys); record != nil {
		return record
	}
	if record := having(held, []string{"id"}); record != nil {
		return record
	}
	return whole
}

func routeRequired(def map[string]any, route partsRoute) []partsArg {
	return slices.DeleteFunc(routeArgs(def, route), func(arg partsArg) bool { return !arg.required })
}

func firstRoute(routes []partsRoute, wanted func(partsRoute) bool) *partsRoute {
	if i := slices.IndexFunc(routes, wanted); 0 <= i {
		return &routes[i]
	}
	return nil
}

// partsAroundOf mirrors around in ts/src/transform/parts.ts: what surrounds the
// session whose operations are on these routes, the ones that say best where it
// is first.
func partsAroundOf(def map[string]any, gent map[string]any, ename string, taken []partsRoute) partsAround {
	items := itemPaths(gent)
	var item []string
	for _, route := range taken {
		if item = deepestPath(items, segmentsOf(route.path)); item != nil {
			break
		}
	}
	any := func(partsRoute) bool { return true }
	above := func(route partsRoute) bool {
		return 1 < len(item) && samePath(segmentsOf(route.path), item[:len(item)-1])
	}
	atItem := func(route partsRoute) bool { return samePath(segmentsOf(route.path), item) }
	var creates, plain, loads []partsRoute
	for _, route := range routesOf(gent, ename) {
		if route.op == "load" && route.action == "" {
			loads = append(loads, route)
		}
		if route.op != "create" || takesBytes(def, route) || slices.ContainsFunc(taken, func(one partsRoute) bool {
			return one.action != "" && route.path == one.path && route.method == one.method
		}) {
			continue
		}
		creates = append(creates, route)
		if route.action == "" && !slices.ContainsFunc(items, func(one []string) bool {
			return samePath(one, segmentsOf(route.path))
		}) {
			plain = append(plain, route)
		}
	}
	opening := firstRoute(plain, above)
	if opening == nil {
		opening = firstRoute(plain, any)
	}
	if opening == nil {
		opening = firstRoute(creates, func(route partsRoute) bool {
			words := wordsOf(route.action)
			return 0 < len(words) && containsString(partsOpeningWords, words[0])
		})
	}
	if opening == nil {
		opening = firstRoute(creates, above)
	}
	load := firstRoute(loads, atItem)
	if load == nil {
		load = firstRoute(loads, any)
	}

	keys := []string{}
	if 0 < len(item) {
		keys = append(keys, ParamOf(item[len(item)-1]))
	} else {
		for _, route := range taken {
			for _, arg := range routeRequired(def, route) {
				keys = append(keys, arg.name)
			}
		}
	}
	opens := map[string]bool{}
	if opening != nil {
		for _, arg := range routeRequired(def, *opening) {
			opens[flatName(arg.name)] = true
		}
	}
	return partsAround{
		item:    item,
		records: append(answeredRecord(def, opening, keys), answeredRecord(def, load, keys)...),
		opens:   opens,
	}
}

// placeOf mirrors ts/src/transform/parts.ts: whether a path argument is the
// session's key, or one of the others that lead to it.
func placeOf(arg partsArg, route partsRoute, places partsAround) string {
	if arg.at != "path" {
		return ""
	}
	path := segmentsOf(route.path)
	vars := varsOf(places.item)
	at := slices.IndexFunc(vars, func(i int) bool {
		if beneathPath(path, places.item) {
			return arg.name == ParamOf(path[i])
		}
		return flatName(arg.name) == flatName(ParamOf(places.item[i]))
	})
	switch {
	case at < 0:
		return ""
	case at == len(vars)-1:
		return "key"
	}
	return "shared"
}

// ownKeyPath mirrors ts/src/transform/parts.ts: the path of the session's key
// for an operation of its own entity. The entity knows a key that its record
// has under the argument's name in the model.
func ownKeyPath(arg partsArg, places partsAround) string {
	for _, record := range places.records {
		if record.at == "" && record.props[arg.as] != nil {
			return ""
		}
		for _, name := range []string{arg.name, arg.as} {
			if key, has := propNamed(record.props, name); has {
				return record.at + key
			}
		}
	}
	return ""
}

// needlessArg mirrors needless in ts/src/transform/parts.ts: an argument that
// no value of the session's is for.
func needlessArg(arg partsArg, route partsRoute, places partsAround, own bool) bool {
	place := placeOf(arg, route, places)
	return arg.bytes || place == "shared" || (place == "key" && own && ownKeyPath(arg, places) == "") ||
		(place != "key" && places.opens[flatName(arg.name)]) ||
		(arg.at == "header" && containsString(partsOwnHeaders, flatName(arg.name)))
}

func pointArgs(mpoint map[string]any) []map[string]any {
	out := []map[string]any{}
	for _, kind := range []string{"params", "query", "header", "cookie"} {
		args, _ := mapAt(mpoint, "g")[kind].([]any)
		for _, arg := range args {
			out = append(out, mapAt(arg))
		}
	}
	return out
}

func pointBodyFields(mpoint map[string]any) []string {
	out := []string{}
	names, _ := mpoint["bf"].([]any)
	for _, name := range names {
		out = append(out, safeStr(name))
	}
	fields, _ := mapAt(mpoint, "rb")["fields"].([]any)
	for _, field := range fields {
		out = append(out, safeStr(mapAt(field)["name"]))
	}
	return out
}

// modelBodyField mirrors modelField in ts/src/transform/parts.ts: the model's
// name for a body field, by the definition's spelling or by its own.
func modelBodyField(points []map[string]any, name string) (string, bool) {
	fields := []string{}
	for _, mpoint := range points {
		fields = append(fields, pointBodyFields(mpoint)...)
	}
	for _, spelled := range []string{name, fieldName(name)} {
		if slices.Contains(fields, spelled) {
			return spelled, true
		}
	}
	return "", false
}

// modelName mirrors ts/src/transform/parts.ts: the same for an argument, or
// else a body field, and whether the definition spells it so.
func modelName(points []map[string]any, name string) (string, bool, bool) {
	args := []map[string]any{}
	for _, mpoint := range points {
		args = append(args, pointArgs(mpoint)...)
	}
	spelled := func(marg map[string]any) string {
		if text, ok := marg["or"].(string); ok {
			return text
		}
		return safeStr(marg["n"])
	}
	for i, wanted := range []func(map[string]any) bool{
		func(marg map[string]any) bool { return name == spelled(marg) },
		func(marg map[string]any) bool {
			return marg["k"] == "header" && strings.ToLower(name) == strings.ToLower(spelled(marg))
		},
		func(marg map[string]any) bool { return name == marg["n"] },
	} {
		if at := slices.IndexFunc(args, wanted); 0 <= at {
			return safeStr(args[at]["n"]), i == 0, true
		}
	}
	found, has := modelBodyField(points, name)
	return found, has && name != found, has
}

// modelFields mirrors ts/src/transform/parts.ts: each value under the model's
// name for its argument, and the names that match none. The heuristic spells a
// name as the definition does, so of two for one argument the other is the
// author's.
func modelFields(points []map[string]any, fields map[string]any) (map[string]any, []string) {
	given, unknown := map[string]any{}, []string{}
	for _, wired := range []bool{true, false} {
		for _, key := range sortedKeys(fields) {
			name, wire, has := modelName(points, key)
			if wire != wired {
				continue
			}
			_, isText := fields[key].(string)
			if !has {
				name = key
				if isText {
					unknown = append(unknown, key)
				}
			}
			delete(given, name)
			if isText {
				given[name] = fields[key]
			}
		}
	}
	return given, unknown
}

func pointsAt(entities map[string]any, ename string, op string, action string) []map[string]any {
	points, _ := mapAt(entities, ename, "op", op)["points"].([]any)
	out := []map[string]any{}
	for _, pt := range points {
		if mpoint := mapAt(pt); safeStr(mapAt(mpoint, "q")["$action"]) == action {
			out = append(out, mpoint)
		}
	}
	return out
}

// modelPoints mirrors ts/src/transform/parts.ts: the points of a guide
// operation, and the operation that has them in the model. An update takes in a
// patch that is alone, and a create of actions only.
func modelPoints(guide map[string]any, entities map[string]any, ename string, op string,
	action string) (string, []map[string]any) {
	own := pointsAt(entities, ename, op, action)
	if 0 < len(own) || (op != "create" && op != "patch") {
		return op, own
	}
	moved := slices.DeleteFunc(pointsAt(entities, ename, "update", action), func(mpoint map[string]any) bool {
		gpath := mapAt(guide, "entity", ename, "path", safeStr(mpoint["o"]))
		return !slices.ContainsFunc(opsNamed(gpath, op), func(gop map[string]any) bool {
			return sameMethod(gop, safeStr(mpoint["m"]))
		})
	})
	if 0 < len(moved) {
		return "update", moved
	}
	return op, own
}

func pointRoute(guide map[string]any, ename string, mpoint map[string]any) partsRoute {
	path, method := safeStr(mpoint["o"]), strings.ToUpper(safeStr(mpoint["m"]))
	gpath := mapAt(guide, "entity", ename, "path", path)
	var gop map[string]any
	gops := mapAt(gpath, "op")
	for _, key := range sortedKeys(gops) {
		if one := mapAt(gops, key); guideActive(one) && sameMethod(one, method) {
			gop = one
			break
		}
	}
	return partsRoute{
		entity: ename, path: path, method: method, action: safeStr(mapAt(mpoint, "q")["$action"]),
		gpath: gpath, gop: gop, req: mapAt(mpoint, "t")["req"],
	}
}

type resolvedOp struct {
	key    string
	gsop   map[string]any
	entity string
	op     string
	action string
	points []map[string]any
}

// applyParts mirrors ts/src/transform/parts.ts: the session of each entity that
// takes a file in parts. It names operations of other entities, so every
// entity's points are final by now.
func applyParts(ctx *ApiDefContext) {
	entities := mapAt(getKit(ctx), "entity")
	for _, ename := range sortedKeys(entities) {
		gsession := partsSession(mapAt(ctx.Guide, "entity", ename))
		if gsession == nil {
			continue
		}
		ops := []resolvedOp{}
		session := map[string]any{"dialect": partsDialect}
		for _, key := range partsSessionOps {
			gsop := sessionOp(gsession, key)
			if gsop == nil {
				continue
			}
			one := resolvedOp{key: key, gsop: gsop, entity: safeStr(gsop["entity"]), action: safeStr(gsop["action"])}
			if one.entity == "" {
				one.entity = ename
			}
			one.op, one.points = modelPoints(ctx.Guide, entities, one.entity, safeStr(gsop["op"]), one.action)
			ops = append(ops, one)
		}
		for _, one := range ops {
			session[one.key] = modelSessionOp(ctx, ename, one)
		}
		size := map[string]any{}
		for _, key := range []string{"part", "total", "min", "max", "multiple", "count"} {
			value := mapAt(gsession, "size")[key]
			if _, isNumber := numberOf(value); isNumber || safeStr(value) != "" {
				size[key] = value
			}
		}
		if 0 < len(size) {
			session["size"] = size
		}
		slot := mapAt(gsession, "slot")
		slotEntity, eok := slot["entity"].(string)
		slotAction, aok := slot["action"].(string)
		if eok && aok {
			session["slot"] = map[string]any{"entity": slotEntity, "action": slotAction}
		}
		mapAt(entities, ename)["session"] = session
		warnUnmet(ctx, ename, ops, session)
	}
}

func warnParts(ctx *ApiDefContext, ename string, one resolvedOp, text string) {
	if ctx.Warn != nil {
		ctx.Warn.Warn(map[string]any{
			"note": "Session in parts on entity=" + ename + ": " + one.key + " " + text, "entity": ename, "op": one.op,
		})
	}
}

func modelSessionOp(ctx *ApiDefContext, ename string, one resolvedOp) map[string]any {
	fields, unknown := modelFields(one.points, mapAt(one.gsop, "fields"))
	listed := ""
	if one.key == "complete" {
		listed = safeStr(one.gsop["list"])
	}
	listName, hasList := modelBodyField(one.points, listed)

	routes := []string{}
	for _, mpoint := range one.points {
		routes = append(routes, pointLabel(mpoint))
	}
	named := strings.Join(routes, " or ")
	if len(one.points) == 0 {
		actionText := ""
		if one.action != "" {
			actionText = " $action=" + one.action
		}
		warnParts(ctx, ename, one, "is op="+one.op+actionText+" on entity="+one.entity+
			", which the model does not have. Name another in guide.aontu.")
	} else {
		for _, name := range unknown {
			warnParts(ctx, ename, one, "gives `"+name+"` a value, which "+named+" has no argument or body field for.")
		}
		if listed != "" && !hasList {
			warnParts(ctx, ename, one, "lists the parts in `"+listed+"`, which "+named+" has no body field for.")
		}
	}

	out := map[string]any{"op": one.op}
	if one.entity != ename {
		out["entity"] = one.entity
	}
	if one.action != "" {
		out["action"] = one.action
	}
	if first, isNumber := numberOf(one.gsop["first"]); one.key == "part" && isNumber && first != 1 {
		out["first"] = one.gsop["first"]
	}
	if 0 < len(fields) {
		out["fields"] = fields
	}
	if listed != "" {
		out["list"] = listed
		if hasList {
			out["list"] = listName
		}
		if item := itemOf(one.gsop["item"]); item != nil {
			out["item"] = item
		}
	}
	return out
}

// warnUnmet mirrors ts/src/transform/parts.ts: a required argument that neither
// the session nor the caller gives a value. Of several points, a call reaches
// the one it has the arguments of.
func warnUnmet(ctx *ApiDefContext, ename string, ops []resolvedOp, session map[string]any) {
	routes := map[string][]partsRoute{}
	for _, one := range ops {
		for _, mpoint := range one.points {
			routes[one.key] = append(routes[one.key], pointRoute(ctx.Guide, one.entity, mpoint))
		}
	}
	taken := []partsRoute{}
	for _, key := range []string{"complete", "part", "abort", "held"} {
		taken = append(taken, routes[key]...)
	}
	places := partsAroundOf(ctx.Def, mapAt(ctx.Guide, "entity", ename), ename, taken)
	for _, one := range ops {
		given := mapAt(session, one.key)
		lacking, at := []string{}, -1
		for i, mpoint := range one.points {
			known := pointBodyFields(mpoint)
			for _, marg := range pointArgs(mpoint) {
				known = append(known, safeStr(marg["n"]))
			}
			names := []string{}
			for _, arg := range routeArgs(ctx.Def, routes[one.key][i]) {
				if arg.required && slices.Contains(known, arg.as) && mapAt(given, "fields")[arg.as] == nil &&
					arg.as != given["list"] && !needlessArg(arg, routes[one.key][i], places, ename == one.entity) {
					names = append(names, tick(arg.as))
				}
			}
			if at < 0 || len(names) < len(lacking) {
				lacking, at = names, i
			}
		}
		if 0 < len(lacking) {
			warnParts(ctx, ename, one, "gives no value to "+strings.Join(lacking, ", ")+", which "+
				pointLabel(one.points[at])+" requires. Give it one in guide.aontu.")
		}
	}
}

// withoutParts mirrors ts/src/transform/parts.ts: the entity without the points
// that take a part of a file, since they send a slice of it, at the word of a
// session.
func withoutParts(entities map[string]any, ment map[string]any) map[string]any {
	out := ment
	for _, ename := range sortedKeys(entities) {
		session := mapAt(entities, ename, "session")
		part := mapAt(session, "part")
		of := safeStr(part["entity"])
		if of == "" {
			of = ename
		}
		if session["dialect"] != partsDialect || part == nil || of != ment["name"] {
			continue
		}
		opname, action := safeStr(part["op"]), safeStr(part["action"])
		ops := maps.Clone(mapAt(out, "op"))
		out = maps.Clone(out)
		out["op"] = ops
		op := mapAt(ops, opname)
		points, _ := op["points"].([]any)
		named := func(pt any) bool { return safeStr(mapAt(pt, "q")["$action"]) == action }
		moving := func(pt any) bool {
			links, _ := mapAt(pt, "bn")["link"].([]any)
			return named(pt) && (mapAt(pt, "rb")["binary"] == true || hasBinaryField(mapAt(pt, "rb")) ||
				slices.ContainsFunc(links, func(link any) bool { return mapAt(link)["dir"] == "write" }))
		}
		taking := named
		if slices.ContainsFunc(points, moving) {
			taking = moving
		}
		kept := slices.DeleteFunc(slices.Clone(points), taking)
		if len(kept) == 0 {
			delete(ops, opname)
			continue
		}
		op = maps.Clone(op)
		op["points"] = kept
		ops[opname] = op
	}
	return out
}
