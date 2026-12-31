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

// What can stand in braces. A completion is of the whole file, which has no
// number, range, or offset, while an entry of its list is of one part.
var partsComputed = []string{"number", "range", "offset", "size", "md5", "sha1", "sha256", "sha512"}
var partsComputedFor = map[string][]string{"part": partsComputed, "complete": partsComputed[3:]}
var partsComputedRE = regexp.MustCompile(`\{(?:number|range|offset|size|(?:md5|sha1|sha256|sha512)(?::hex)?)\}`)

var partsWrites = []string{"POST", "PUT", "PATCH"}

// How the bytes get to an operation: as its body, in a form, or by a link it answers.
const (
	partNoBytes = iota - 1
	partRaw
	partForm
	partLink
)

const (
	partStrong = iota
	partMedium
	partWeak
)

// The rank of operations whose paths are not those of the same upload.
const partsApart = 2

var partsOpeningWords = []string{"create", "start", "init", "initiate", "begin", "open"}
var partsDoneWords = []string{"complete", "commit", "finish", "finalize", "finalise"}
var partsAbortWords = []string{"cancel", "abort"}
var partsUploadWords = []string{
	"upload", "uploads", "multipart", "file", "part", "parts", "chunk", "chunks", "session",
}

// Literals that a part's own variable follows, and those a list of parts is at.
var partLiterals = []string{"parts", "part", "chunks", "chunk", "blocks", "block", "segments", "segment"}
var heldLiterals = []string{"parts", "part", "chunks", "blocks", "segments"}

var partLists = []string{
	"parts", "partids", "etags", "blocks", "blockids", "blocklist", "chunks", "chunkids", "segments",
	"segmentids",
}
var partSizes = []string{"partsize", "chunksize", "blocksize", "segmentsize"}

var partNumberRE = regexp.MustCompile(`^(part|chunk)(number|num|no|nr|index|idx|seq|sequence)$`)
var partLikeRE = regexp.MustCompile(
	`^((part|chunk)(id)?|index|(block|segment)(number|num|no|nr|index|idx|seq|sequence|id)?)$`)
var entryNumberRE = regexp.MustCompile(`^(part|chunk|block|segment)(number|num|no|nr|index|idx|seq|sequence)$`)
var entryCountRE = regexp.MustCompile(`^(part|chunk|block|segment|number|num|no|nr|index|idx|seq|sequence)$`)
var entityTagRE = regexp.MustCompile(`(^| )(e ?|(part|chunk|block|segment)e)tag$`)

var digestHeaders = []string{"digest", "contentdigest", "reprdigest"}
var digestExampleRE = regexp.MustCompile(`^([\w-]+)=(:?)([A-Za-z0-9+/]+=*)(:?)$`)

// The hash of each algorithm that a digest header names, and its length in Base64.
var partsDigests = map[string]struct {
	hash string
	size int
}{
	"md5": {"md5", 24}, "sha": {"sha1", 28}, "sha-1": {"sha1", 28}, "sha-256": {"sha256", 44},
	"sha-512": {"sha512", 88},
}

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

type partTaker struct {
	route    partsRoute
	numbers  []partsArg
	strength int
	way      int
}

type partsCompletion struct {
	route partsRoute
	list  *partsArg
	done  int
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

type sessionValue struct {
	name  string
	value string
	known []string
}

// sessionValues mirrors ts/src/transform/parts.ts: the values one operation is
// given, each under the words that name it, and what can stand in braces there.
func sessionValues(key string, sop map[string]any) []sessionValue {
	out := []sessionValue{}
	for _, one := range []struct {
		at    string
		held  any
		known []string
	}{{"", sop["fields"], partsComputedFor[key]}, {"item ", sop["item"], partsComputed}} {
		add := func(at string, value any) {
			if text := safeStr(value); text != "" {
				out = append(out, sessionValue{at, text, one.known})
			}
		}
		held, isMap := one.held.(map[string]any)
		if !isMap {
			add(strings.TrimSpace(one.at), one.held)
			continue
		}
		for _, name := range sortedKeys(held) {
			add(one.at+"`"+name+"`", held[name])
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
			for _, one := range sessionValues(key, sop) {
				rest := partsComputedRE.ReplaceAllStringFunc(one.value, func(found string) string {
					if name, _, _ := strings.Cut(strings.Trim(found, "{}"), ":"); slices.Contains(one.known, name) {
						return ""
					}
					return found
				})
				if strings.ContainsAny(rest, "{}") {
					at := ""
					if len(one.known) != len(partsComputed) {
						at = " in a field of " + key
					}
					what := "what stands in braces" + at + " is one of " + strings.Join(one.known, ", ")
					if len(one.known) == 0 {
						what = "no field of " + key + " takes a value in braces"
					}
					errs = append(errs, where+key+" gives "+one.name+" the value `"+one.value+"`, and "+what)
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

// renamesOf mirrors ts/src/transform/parts.ts: the heuristic can keep a rename
// with its reason, guide.aontu as the name alone.
func renamesOf(gpath map[string]any, kind string) map[string]any {
	out := map[string]any{}
	for name, value := range mapAt(gpath, "rename", kind) {
		if held, isMap := value.(map[string]any); isMap && held["target"] != nil {
			value = held["target"]
		}
		out[name] = value
	}
	return out
}

// itemPaths mirrors ts/src/transform/parts.ts: where an entity's records are,
// a plain path that ends in the record's key, or the path of an action, cut
// after it. A part's number is no such key.
func itemPaths(gent map[string]any, plainOnly bool) [][]string {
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
		renames := renamesOf(gpath, "param")
		at := slices.IndexFunc(vars, func(i int) bool { return ParamName(ParamOf(segments[i]), renames) == "id" })
		if at < 0 {
			at = len(vars) - 1
		}
		key := vars[at]
		plain := len(activeActions(gpath["action"])) == 0
		if (plain && key != len(segments)-1) || (!plain && plainOnly) || (vars[0] < key &&
			(containsString(partLiterals, flatName(segments[key-1])) || partNumberRE.MatchString(flatName(segments[key])))) {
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

// shapeOf mirrors ts/src/transform/parts.ts: a path with its variables unnamed,
// the same for each entity that has it.
func shapeOf(path []string) string {
	out := slices.Clone(path)
	for _, i := range varsOf(out) {
		out[i] = "{}"
	}
	return strings.Join(out, "/")
}

// itemOwners mirrors ts/src/transform/parts.ts: the entities that each item path
// belongs to. One that an entity has by an action alone is another's, where that
// has an operation on it.
func itemOwners(entities map[string]any) map[string][]string {
	owners := map[string][]string{}
	for _, plainOnly := range []bool{false, true} {
		found := map[string][]string{}
		for _, ename := range sortedKeys(entities) {
			for _, item := range itemPaths(mapAt(entities, ename), plainOnly) {
				found[shapeOf(item)] = append(found[shapeOf(item)], ename)
			}
		}
		maps.Copy(owners, found)
	}
	return owners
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

// namedArgs mirrors ts/src/transform/parts.ts: the arguments of a route's path,
// then its others.
func namedArgs(def map[string]any, route partsRoute) []partsArg {
	pathdef := mapAt(def, "paths", route.path)
	params := []map[string]any{}
	for _, one := range routeParams(pathdef, mapAt(pathdef, strings.ToLower(route.method))) {
		param, _ := one.(map[string]any)
		if _, named := param["name"].(string); named {
			params = append(params, param)
		}
	}
	args := []partsArg{}
	for _, m := range pathVarRE.FindAllStringSubmatch(route.path, -1) {
		var param map[string]any
		if i := slices.IndexFunc(params, func(one map[string]any) bool {
			return one["in"] == "path" && one["name"] == m[1]
		}); 0 <= i {
			param = params[i]
		}
		args = append(args, partsArg{
			name: m[1], as: ParamName(m[1], renamesOf(route.gpath, "param")), at: "path", required: true,
			schema: paramSchema(param), param: param,
		})
	}
	for _, param := range params {
		at := safeStr(param["in"])
		if !slices.Contains([]string{"query", "header", "cookie"}, at) {
			continue
		}
		name := safeStr(param["name"])
		as, renamed := RenameTarget(name, renamesOf(route.gpath, at))
		if !renamed {
			as = name
		}
		args = append(args, partsArg{
			name: name, as: as, at: at, required: param["required"] == true, schema: paramSchema(param), param: param,
		})
	}
	return args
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
	return append(namedArgs(def, route), bodyArgs(def, route)...)
}

func headerNamed(args []partsArg, name string) bool {
	return slices.ContainsFunc(args, func(arg partsArg) bool { return arg.at == "header" && name == flatName(arg.name) })
}

func hasBinaryField(body map[string]any) bool {
	fields, _ := body["fields"].([]any)
	return slices.ContainsFunc(fields, func(field any) bool { return mapAt(field)["binary"] == true })
}

func handsOut(route partsRoute) bool {
	links := mapAt(route.gop, "link")
	return slices.ContainsFunc(sortedKeys(links), func(url string) bool {
		link := mapAt(links, url)
		return link["dir"] == "write" && guideActive(link)
	})
}

// wayOf mirrors ts/src/transform/parts.ts: how an operation takes bytes, if it
// does. A request that says which of a file's bytes it holds need not declare a
// body. A read takes them by a link alone.
func wayOf(def map[string]any, route partsRoute) int {
	if slices.Contains(partsWrites, route.method) {
		body := requestBody(def, route.method, route.path, route.media())
		form := hasBinaryField(body)
		if body["binary"] == true || (!form && headerNamed(namedArgs(def, route), "contentrange")) {
			return partRaw
		}
		if form {
			return partForm
		}
	}
	if handsOut(route) {
		return partLink
	}
	return partNoBytes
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
	items := itemPaths(gent, false)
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
		if route.op != "create" || slices.Contains([]int{partRaw, partForm}, wayOf(def, route)) ||
			slices.ContainsFunc(taken, func(one partsRoute) bool {
				return one.action != "" && route.path == one.path && route.method == one.method
			}) {
			continue
		}
		creates = append(creates, route)
		// What needs a key does not open the session.
		if route.action == "" && !slices.ContainsFunc(items, func(one []string) bool {
			return beneathPath(segmentsOf(route.path), one)
		}) {
			plain = append(plain, route)
		}
	}
	opening := firstRoute(plain, above)
	if opening == nil {
		opening = firstRoute(creates, func(route partsRoute) bool {
			words := wordsOf(route.action)
			return 0 < len(words) && containsString(partsOpeningWords, words[0])
		})
	}
	if opening == nil {
		opening = firstRoute(creates, above)
	}
	if opening == nil {
		opening = firstRoute(plain, any)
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

// recordPath mirrors ts/src/transform/parts.ts: the path of the first of these
// properties in what opening the session answers, then in what loading it does.
func recordPath(records []heldProps, names ...string) string {
	for _, record := range records {
		for _, name := range names {
			if key, has := propNamed(record.props, name); has {
				return record.at + key
			}
		}
	}
	return ""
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
		if _, known := record.props[arg.as]; known && record.at == "" {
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

// outsideArg mirrors outside in ts/src/transform/parts.ts: an argument that is
// not the session's to give a value. A request's length is a part's size only
// where the part is what it sends.
func outsideArg(def map[string]any, arg partsArg, route partsRoute, places partsAround, own bool, sends bool) bool {
	if arg.at == "header" {
		opdef := mapAt(def, "paths", route.path, strings.ToLower(route.method))
		security := opdef["security"]
		if security == nil {
			security = def["security"]
		}
		schemes := mapAt(def, "components")["securitySchemes"]
		if schemes == nil {
			schemes = def["securityDefinitions"]
		}
		_, credential := credentialHeaders(schemes, security)[asciiLower(arg.name)]
		return containsString(partsOwnHeaders, flatName(arg.name)) ||
			(!sends && flatName(arg.name) == "contentlength") || credential
	}
	place := placeOf(arg, route, places)
	return arg.bytes || place == "shared" || (place == "key" && own && ownKeyPath(arg, places) == "")
}

// ownSize mirrors ts/src/transform/parts.ts: a size that a part has to be given
// is its own, and not the file's that the record or the caller has. One that it
// can go without may mean the file's.
func ownSize(key string, arg partsArg) bool {
	return key == "part" && arg.required && flatName(arg.name) == "size"
}

// callersArg mirrors callers in ts/src/transform/parts.ts: one that opening the
// session requires as well, so its caller has it.
func callersArg(arg partsArg, route partsRoute, places partsAround) bool {
	return placeOf(arg, route, places) != "key" && places.opens[flatName(arg.name)]
}

func isNumericSchema(schema any) bool {
	kinds, isList := mapAt(throughNull(schema))["type"].([]any)
	if !isList {
		kinds = []any{mapAt(throughNull(schema))["type"]}
	}
	return slices.Contains(kinds, any("integer")) || slices.Contains(kinds, any("number"))
}

// countsParts mirrors ts/src/transform/parts.ts: a product's part number is
// text, so the type decides with the name.
func countsParts(name string, schema any) bool {
	flat := flatName(name)
	return isNumericSchema(schema) && (flat == "part" || flat == "chunk" || partNumberRE.MatchString(flat))
}

func isTagName(name string) bool {
	return entityTagRE.MatchString(strings.Join(wordsOf(name), " "))
}

// partOp mirrors ts/src/transform/parts.ts: the operation that takes a part, by
// what numbers the part or by its path. The weaker names say so only beside an
// operation that completes the upload.
func partOp(def map[string]any, route partsRoute) *partTaker {
	way := wayOf(def, route)
	if way < 0 {
		return nil
	}
	segments := segmentsOf(route.path)
	last := len(segments) - 1
	under := func(i int, literals ...string) bool {
		return 0 < i && slices.Contains(literals, flatName(segments[i])) && slices.ContainsFunc(segments[:i], isParam)
	}
	args := routeArgs(def, route)
	strong, weak := []partsArg{}, []partsArg{}
	for _, arg := range args {
		follows := false
		for i, segment := range segments {
			follows = follows || (arg.at == "path" && isParam(segment) && arg.name == ParamOf(segment) &&
				under(i-1, partLiterals...) && (last == i || handsOut(route)))
		}
		if follows || partNumberRE.MatchString(flatName(arg.name)) || countsParts(arg.name, arg.schema) {
			strong = append(strong, arg)
		}
		if partLikeRE.MatchString(flatName(arg.name)) {
			weak = append(weak, arg)
		}
	}
	found := &partTaker{route: route, numbers: strong, way: way}
	if len(strong) == 0 {
		found.numbers = slices.DeleteFunc(slices.Clone(weak), func(arg partsArg) bool { return arg.bytes })
	}
	switch {
	case 0 < len(strong) || headerNamed(args, "contentrange"):
		found.strength = partStrong
	case under(last, "parts", "chunks"):
		found.strength = partMedium
	case 0 < len(weak) || (0 <= last && slices.Contains([]string{"blocks", "segments"}, flatName(segments[last]))):
		found.strength = partWeak
	default:
		return nil
	}
	return found
}

// actionVerb mirrors ts/src/transform/parts.ts: where an action is named by one
// of these verbs, at its start or its end, and by an upload in its other words,
// which verb it is.
func actionVerb(action string, verbs []string) int {
	words := wordsOf(action)
	if len(words) == 0 {
		return -1
	}
	for _, i := range []int{0, len(words) - 1} {
		others := slices.Delete(slices.Clone(words), i, i+1)
		if slices.Contains(verbs, words[i]) && !slices.ContainsFunc(others, func(word string) bool {
			return !slices.Contains(partsUploadWords, word)
		}) {
			return slices.Index(verbs, words[i])
		}
	}
	return -1
}

func entryFields(list partsArg) []map[string]any {
	fields := composedFields(listItems(list.schema))
	slices.SortStableFunc(fields, func(a, b map[string]any) int {
		return strings.Compare(safeStr(a["key$"]), safeStr(b["key$"]))
	})
	return fields
}

// holdsReceipts mirrors ts/src/transform/parts.ts: a list whose entries show
// what only the parts of an upload have.
func holdsReceipts(list partsArg) bool {
	return flatName(list.name) == "etags" || slices.ContainsFunc(entryFields(list), func(field map[string]any) bool {
		name := safeStr(field["key$"])
		return isTagName(name) || countsParts(name, field)
	})
}

// completionOp mirrors ts/src/transform/parts.ts: the action that completes an
// upload, by the parts that its body lists or by its name. An operation that is
// no action has the end of its path for a name.
func completionOp(def map[string]any, route partsRoute, ending string) *partsCompletion {
	if route.action != "" {
		ending = route.action
	}
	found := &partsCompletion{route: route, done: actionVerb(ending, partsDoneWords)}
	if route.action == "" && found.done < 0 {
		return nil
	}
	for _, arg := range bodyArgs(def, route) {
		name := flatName(arg.name)
		if islist, _ := propIsList(arg.schema); islist && (slices.Contains(partLists, name) ||
			(name == "manifest" && holdsReceipts(arg))) {
			found.list = &arg
			break
		}
	}
	if found.done < 0 && found.list == nil {
		return nil
	}
	if found.done < 0 {
		found.done = len(partsDoneWords)
	}
	return found
}

// bestPair mirrors ts/src/transform/parts.ts: the operations that say best that
// they belong to one upload, where near says how their paths fit together.
func bestPair(completions []*partsCompletion, parts []*partTaker,
	near func(*partsCompletion, *partTaker) int) (*partsCompletion, *partTaker) {
	var completion *partsCompletion
	var part *partTaker
	var best []int
	for _, one := range completions {
		unlisted := 0
		if one.list == nil {
			unlisted = 1
		}
		for _, other := range parts {
			if other.strength == partWeak && one.list == nil {
				continue
			}
			rank := []int{near(one, other), unlisted, one.done, other.strength, other.way}
			if rank[0] != partsApart && (best == nil || slices.Compare(rank, best) < 0) {
				completion, part, best = one, other, rank
			}
		}
	}
	return completion, part
}

func examplesOf(node map[string]any) []any {
	out := []any{node["example"]}
	add := func(one any) {
		if value := mapAt(one)["value"]; value != nil {
			one = value
		}
		out = append(out, one)
	}
	examples := mapAt(node, "examples")
	for _, key := range sortedKeys(examples) {
		add(examples[key])
	}
	listed, _ := node["examples"].([]any)
	for _, one := range listed {
		add(one)
	}
	return append(out, node["default"])
}

// digestOf mirrors ts/src/transform/parts.ts: a digest header, with the hash in
// place of the one its example shows.
func digestOf(arg partsArg) string {
	if arg.at != "header" || !slices.Contains(digestHeaders, flatName(arg.name)) {
		return ""
	}
	for _, example := range append(examplesOf(arg.param), examplesOf(mapAt(arg.schema))...) {
		text, _ := example.(string)
		m := digestExampleRE.FindStringSubmatch(text)
		if m == nil || m[2] != m[4] {
			continue
		}
		if digest, known := partsDigests[strings.ToLower(m[1])]; known && len(m[3]) == digest.size {
			return m[1] + "=" + m[2] + "{" + digest.hash + "}" + m[4]
		}
	}
	return ""
}

// fillArgs mirrors fill in ts/src/transform/parts.ts: the value of each argument
// of one operation, by the definition's name for it, and the required ones that
// nothing gives a value.
func fillArgs(def map[string]any, key string, route partsRoute, places partsAround, own bool,
	part *partTaker, list *partsArg) (map[string]any, []string) {
	fields, lacking := map[string]any{}, []string{}
	sends := key == "part" && (part == nil || part.way != partLink)
	for _, arg := range routeArgs(def, route) {
		name, place := flatName(arg.name), placeOf(arg, route, places)
		if outsideArg(def, arg, route, places, own, sends) ||
			(key == "complete" && arg.at == "body" && list != nil && list.name == arg.name) {
			continue
		}
		value := ""
		if key == "part" && place == "" {
			value = map[string]string{"contentrange": "{range}", "contentmd5": "{md5}", "contentlength": "{size}"}[name]
			if ownSize(key, arg) {
				value = "{size}"
			}
			if part != nil && slices.ContainsFunc(part.numbers, func(one partsArg) bool {
				return one.at == arg.at && one.name == arg.name
			}) {
				value = "{number}"
			}
		}
		if value == "" && (key == "part" || key == "complete") {
			value = digestOf(arg)
		}
		if value == "" && arg.required {
			switch {
			case place != "key":
				value = recordPath(places.records, arg.name)
			case own:
				value = ownKeyPath(arg, places)
			default:
				if value = recordPath(places.records, arg.name, "id"); value == "" {
					value = "id"
				}
			}
		}
		if value != "" {
			fields[arg.name] = value
		} else if arg.required && !callersArg(arg, route, places) {
			lacking = append(lacking, arg.name)
		}
	}
	return fields, lacking
}

func answersTag(def map[string]any, route partsRoute) bool {
	responses := mapAt(def, "paths", route.path, strings.ToLower(route.method), "responses")
	return slices.ContainsFunc(sortedKeys(responses), func(status string) bool {
		return strings.HasPrefix(status, "2") &&
			slices.ContainsFunc(sortedKeys(mapAt(responses, status, "headers")), func(name string) bool {
				return flatName(name) == "etag"
			})
	})
}

// entryItem mirrors ts/src/transform/parts.ts: what an entry of the
// completion's list holds, and the names in it that nothing gives a value. It
// holds nothing named where it is the part's record.
func entryItem(def map[string]any, list partsArg, part *partTaker) (any, []string) {
	var records []heldProps
	if part != nil {
		records = heldObjects(linkOpdef(def, part.route.method, part.route.path),
			mapAt(part.route.gop, "transform")["res"])
	}
	fields := entryFields(list)
	if len(fields) == 0 {
		item := ""
		if flatName(list.name) != "etags" {
			item = recordPath(records, Depluralize(Snakify(list.name)), "id")
		} else if item = recordPath(records, "etag"); item == "" {
			item = "header:etag"
		}
		if item == "" {
			return nil, []string{list.name}
		}
		return item, nil
	}

	names := []string{}
	for _, field := range fields {
		names = append(names, safeStr(field["key$"]))
	}
	if 0 < len(records) && slices.Equal(sortedKeys(records[0].props), names) {
		return nil, nil
	}
	item, lacking := map[string]any{}, []string{}
	for i, field := range fields {
		if field["readOnly"] == true {
			continue
		}
		name := flatName(names[i])
		numbers := entryNumberRE.MatchString(name) || (entryCountRE.MatchString(name) && isNumericSchema(field)) ||
			(part != nil && slices.ContainsFunc(part.numbers, func(arg partsArg) bool {
				return name == flatName(arg.name)
			}))
		value := "{number}"
		if !numbers {
			value = recordPath(records, names[i])
		}
		if value == "" && isTagName(names[i]) {
			value = tagPath(records)
			if value == "" && part != nil && (part.way == partLink || answersTag(def, part.route)) {
				value = "header:etag"
			}
		} else if value == "" {
			value = map[string]string{"size": "{size}", "offset": "{offset}"}[name]
		}
		if value != "" {
			item[names[i]] = value
		} else if field["required"] == true || isTagName(names[i]) {
			lacking = append(lacking, names[i])
		}
	}
	if len(item) == 0 && len(lacking) == 0 {
		return nil, []string{list.name}
	}
	if len(item) == 0 {
		return nil, lacking
	}
	return item, lacking
}

func tagPath(records []heldProps) string {
	for _, record := range records {
		for _, key := range sortedKeys(record.props) {
			if isTagName(key) && !strings.Contains(key, ".") {
				return record.at + key
			}
		}
	}
	return ""
}

// partsOf mirrors ts/src/transform/parts.ts: the session of an entity whose
// upload these operations take part in. One of the two alone, or a value that is
// missing, leaves it off with the reason.
func partsOf(def map[string]any, gent map[string]any, ename string, routes []partsRoute,
	completion *partsCompletion, part *partTaker) map[string]any {
	taken := []partsRoute{}
	var list *partsArg
	if completion != nil {
		taken, list = append(taken, completion.route), completion.list
	}
	if part != nil {
		taken = append(taken, part.route)
	}
	places := partsAroundOf(def, gent, ename, taken)
	item := places.item
	unfilled, unsourced := []string{}, []string{}

	session := map[string]any{"dialect": partsDialect}
	operation := func(key string, route *partsRoute) map[string]any {
		if route == nil {
			return nil
		}
		fields, lacking := fillArgs(def, key, *route, places, ename == route.entity, part, list)
		sop := map[string]any{"op": route.op}
		if key == "part" || key == "complete" {
			unfilled = append(unfilled, lacking...)
		} else if 0 < len(lacking) {
			sop["active"], sop["why_inactive"] = false, "parts-fill: "+strings.Join(lacking, ", ")
		}
		if ename != route.entity {
			sop["entity"] = route.entity
		}
		if route.action != "" {
			sop["action"] = route.action
		}
		if 0 < len(fields) {
			sop["fields"] = fields
		}
		session[key] = sop
		return sop
	}

	first, size := 1, map[string]any{}
	if part != nil {
		var count map[string]any
		for _, arg := range part.numbers {
			if isNumericSchema(arg.schema) {
				count = mapAt(throughNull(arg.schema))
				break
			}
		}
		if minimum, bounded := boundOf(count["minimum"]); bounded && minimum == 0 && count["exclusiveMinimum"] != true {
			first = 0
		}
		if maximum, bounded := boundOf(count["maximum"]); bounded && first <= maximum && count["exclusiveMaximum"] != true {
			size["count"] = maximum - first + 1
		}
		if sop := operation("part", &part.route); first == 0 {
			sop["first"] = first
		}
	}
	if completion != nil {
		sop := operation("complete", &completion.route)
		if list != nil {
			held, lacking := entryItem(def, *list, part)
			sop["list"] = list.name
			if held != nil {
				sop["item"] = held
			}
			unsourced = append(unsourced, lacking...)
		}
	}

	own := slices.DeleteFunc(slices.Clone(routes), func(route partsRoute) bool {
		return ename != route.entity || !beneathPath(segmentsOf(route.path), item)
	})
	abort := firstRoute(own, func(route partsRoute) bool {
		return route.op == "remove" && route.action == "" && 0 < len(item) && samePath(segmentsOf(route.path), item)
	})
	if abort == nil {
		abort = firstRoute(own, func(route partsRoute) bool {
			return slices.Contains(partsWrites, route.method) && 0 <= actionVerb(route.action, partsAbortWords)
		})
	}
	operation("abort", abort)
	operation("held", firstRoute(routes, func(route partsRoute) bool {
		path := segmentsOf(route.path)
		return route.op == "list" && 0 < len(item) && len(item)+1 == len(path) && beneathPath(path, item) &&
			slices.Contains(heldLiterals, flatName(path[len(item)]))
	}))

	if at := sizePath(places.records); at != "" {
		size["part"] = at
	}
	if 0 < len(size) {
		session["size"] = size
	}

	reasons := []string{}
	if part == nil || completion == nil {
		reasons = append(reasons, "parts-weak")
	}
	for _, one := range []struct {
		reason string
		names  []string
	}{{"parts-fill", unfilled}, {"parts-item", unsourced}} {
		if 0 < len(one.names) {
			reasons = append(reasons, one.reason+": "+strings.Join(distinctNames(one.names), ", "))
		}
	}
	if 0 < len(reasons) {
		session["active"], session["why_inactive"] = false, strings.Join(reasons, "; ")
	}
	return session
}

func distinctNames(names []string) []string {
	out := []string{}
	for _, name := range names {
		if !slices.Contains(out, name) {
			out = append(out, name)
		}
	}
	return out
}

func sizePath(records []heldProps) string {
	for _, record := range records {
		for _, name := range sortedKeys(record.props) {
			if slices.Contains(partSizes, flatName(name)) && isNumericSchema(record.props[name]) {
				return record.at + name
			}
		}
	}
	return ""
}

// markParts mirrors ts/src/transform/parts.ts: an entity whose upload arrives
// in parts, by an operation that takes a part and one that completes it, is a
// session. Either without the other leaves the session switched off, where it
// says enough by itself.
func markParts(guide map[string]any, def map[string]any) {
	if def["paths"] == nil {
		return
	}
	entities := mapAt(guide, "entity")
	names := sortedKeys(entities)
	owners := itemOwners(entities)
	hasSession := func(ename string) bool { return mapAt(entities, ename)["session"] != nil }
	free := func(item []string) string {
		owning := owners[shapeOf(item)]
		if len(owning) == 0 || slices.ContainsFunc(owning, hasSession) {
			return ""
		}
		return owning[0]
	}
	// The item paths that an operation's path extends, the longest first, and the
	// longest of one entity's.
	above := func(route partsRoute) [][]string {
		out, path := [][]string{}, segmentsOf(route.path)
		for n := len(path); 0 < n; n-- {
			if 0 < len(owners[shapeOf(path[:n])]) {
				out = append(out, path[:n])
			}
		}
		return out
	}
	itemFor := func(ename string, route partsRoute) []string {
		for _, item := range above(route) {
			if slices.Contains(owners[shapeOf(item)], ename) {
				return item
			}
		}
		return nil
	}

	routes := []partsRoute{}
	for _, ename := range names {
		routes = append(routes, routesOf(mapAt(entities, ename), ename)...)
	}
	slices.SortStableFunc(routes, func(a, b partsRoute) int { return strings.Compare(a.path, b.path) })
	parts, completions := []*partTaker{}, []*partsCompletion{}
	for _, route := range routes {
		if !slices.Contains(partsWrites, route.method) {
			continue
		}
		if part := partOp(def, route); part != nil {
			parts = append(parts, part)
		}
		ending := ""
		if items := above(route); 0 < len(items) {
			if end := segmentsOf(route.path)[len(items[0]):]; 0 < len(end) && !slices.ContainsFunc(end, isParam) {
				ending = verbActionName(end)
			}
		}
		if completion := completionOp(def, route, ending); completion != nil {
			completions = append(completions, completion)
		}
	}
	// Of two that hand out the same link, the write goes first.
	for _, route := range routes {
		if slices.Contains(partsWrites, route.method) {
			continue
		}
		if part := partOp(def, route); part != nil {
			parts = append(parts, part)
		}
	}

	// Each operation of a pair, with the length of the item path that the pair is at.
	pairedParts, paired := map[*partTaker]int{}, map[*partsCompletion]bool{}
	mark := func(ename string, completion *partsCompletion, part *partTaker) {
		gent := mapAt(entities, ename)
		gent["session"] = partsOf(def, gent, ename, routes, completion, part)
	}
	pair := func(ename string, own []*partsCompletion, near func(*partsCompletion, *partTaker) int) {
		if completion, part := bestPair(own, parts, near); part != nil {
			pairedParts[part], paired[completion] = len(itemFor(ename, part.route)), true
			mark(ename, completion, part)
		}
	}

	for _, ename := range names {
		if hasSession(ename) {
			continue
		}
		own := slices.DeleteFunc(slices.Clone(completions), func(one *partsCompletion) bool {
			return one.route.action == "" || ename != one.route.entity
		})
		pair(ename, own, func(completion *partsCompletion, part *partTaker) int {
			item := itemFor(ename, part.route)
			if ename != part.route.entity && len(item) == 0 {
				return partsApart
			}
			if samePath(item, itemFor(ename, completion.route)) {
				return 0
			}
			return 1
		})
	}

	// What completes the upload can answer the file that it became, and is then an
	// operation of the file's entity. The upload is what both paths are beneath.
	type other struct {
		completion *partsCompletion
		item       []string
		ename      string
	}
	others := []other{}
	for _, completion := range completions {
		if paired[completion] {
			continue
		}
		for _, item := range above(completion.route) {
			if slices.ContainsFunc(parts, func(part *partTaker) bool {
				return beneathPath(segmentsOf(part.route.path), item)
			}) {
				if ename := free(item); ename != "" {
					others = append(others, other{completion, item, ename})
				}
				break
			}
		}
	}
	slices.SortStableFunc(others, func(a, b other) int { return len(b.item) - len(a.item) })
	tried := map[string]bool{}
	for _, one := range others {
		if tried[one.ename] {
			continue
		}
		tried[one.ename] = true
		own, items := []*partsCompletion{}, map[*partsCompletion][]string{}
		for _, another := range others {
			if one.ename == another.ename {
				own, items[another.completion] = append(own, another.completion), another.item
			}
		}
		pair(one.ename, own, func(completion *partsCompletion, part *partTaker) int {
			item := items[completion]
			if beneathPath(segmentsOf(part.route.path), item) && pairedParts[part] < len(item) {
				return 0
			}
			return partsApart
		})
	}

	for way := partRaw; way <= partLink; way++ {
		for _, part := range parts {
			if _, taken := pairedParts[part]; taken || part.way != way || part.strength != partStrong {
				continue
			}
			owner, depth := part.route.entity, len(itemFor(part.route.entity, part.route))
			for _, ename := range names {
				if under := len(itemFor(ename, part.route)); depth < under {
					owner, depth = ename, under
				}
			}
			if !hasSession(owner) {
				mark(owner, nil, part)
			}
		}
	}

	for done := 0; done <= len(partsDoneWords); done++ {
		for _, one := range completions {
			if paired[one] || one.done != done || one.list == nil ||
				(done == len(partsDoneWords) && !holdsReceipts(*one.list)) {
				continue
			}
			owner := one.route.entity
			if one.route.action == "" {
				owner = free(above(one.route)[0])
			}
			if owner != "" && !hasSession(owner) {
				mark(owner, one, nil)
			}
		}
	}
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

func pointNames(mpoint map[string]any) []string {
	out := pointBodyFields(mpoint)
	for _, marg := range pointArgs(mpoint) {
		out = append(out, safeStr(marg["n"]))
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

// modelNames mirrors ts/src/transform/parts.ts: the model's names for what the
// definition calls so, which can be a path's argument and a body field at once,
// or else for the one that a header or the model has under this name. Also
// whether it is the definition's spelling.
func modelNames(points []map[string]any, name string) ([]string, bool) {
	spelled := func(marg map[string]any) string {
		if text, ok := marg["or"].(string); ok {
			return text
		}
		return safeStr(marg["n"])
	}
	args := []map[string]any{}
	for _, mpoint := range points {
		exact := []string{}
		for _, marg := range pointArgs(mpoint) {
			if name == spelled(marg) && !slices.Contains(exact, safeStr(marg["n"])) {
				exact = append(exact, safeStr(marg["n"]))
			}
		}
		if 0 < len(exact) {
			if field, has := modelBodyField([]map[string]any{mpoint}, name); has && !slices.Contains(exact, field) {
				exact = append(exact, field)
			}
			return exact, true
		}
		args = append(args, pointArgs(mpoint)...)
	}
	for _, wanted := range []func(map[string]any) bool{
		func(marg map[string]any) bool {
			return marg["k"] == "header" && asciiLower(name) == asciiLower(spelled(marg))
		},
		func(marg map[string]any) bool { return name == marg["n"] },
	} {
		if at := slices.IndexFunc(args, wanted); 0 <= at {
			return []string{safeStr(args[at]["n"])}, false
		}
	}
	if found, has := modelBodyField(points, name); has {
		return []string{found}, name != found
	}
	return nil, false
}

// modelFields mirrors ts/src/transform/parts.ts: each value under the model's
// name for its argument, and the names that match none. The heuristic spells a
// name as the definition does, so of two for one argument the other is the
// author's.
func modelFields(points []map[string]any, fields map[string]any) (map[string]any, []string) {
	given, unknown := map[string]any{}, []string{}
	for _, wired := range []bool{true, false} {
		for _, key := range sortedKeys(fields) {
			names, wire := modelNames(points, key)
			if wire != wired {
				continue
			}
			_, isText := fields[key].(string)
			if len(names) == 0 {
				names = []string{key}
				if isText {
					unknown = append(unknown, key)
				}
			}
			for _, name := range names {
				delete(given, name)
				if isText {
					given[name] = fields[key]
				}
			}
		}
	}
	return given, unknown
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

// modelPoints mirrors ts/src/transform/parts.ts: the points of a guide
// operation, first the one that suits best what it is given, and the model's
// name for it. That can be another: a patch without a plain update and a create
// of actions only join the update, and of routes that a call cannot tell apart
// all but one take an action.
func modelPoints(guide map[string]any, entities map[string]any, ename string,
	gsop map[string]any, own bool) (string, string, []map[string]any) {
	op, action := safeStr(gsop["op"]), safeStr(gsop["action"])
	given := sortedKeys(mapAt(gsop, "fields"))
	if list := safeStr(gsop["list"]); list != "" {
		given = append(given, list)
	}
	// An operation of another entity is given every key that it requires.
	apart := func(mpoint map[string]any) int {
		names, count := []string{}, 0
		for _, name := range given {
			found, _ := modelNames([]map[string]any{mpoint}, name)
			if len(found) == 0 {
				count++
			}
			names = append(names, found...)
		}
		exist, _ := mapAt(mpoint, "q")["exist"].([]any)
		for _, name := range exist {
			if !own && !slices.Contains(names, safeStr(name)) {
				count++
			}
		}
		return count
	}

	type named struct {
		op, action string
		mpoint     map[string]any
		rank       []int
	}
	all := []named{}
	mops := mapAt(entities, ename, "op")
	for _, mop := range sortedKeys(mops) {
		points, _ := mapAt(mops, mop)["points"].([]any)
		for _, pt := range points {
			one := named{op: mop, action: safeStr(mapAt(pt, "q")["$action"]), mpoint: mapAt(pt)}
			one.rank = []int{apart(one.mpoint), 1}
			if one.op == op && one.action == action {
				one.rank[1] = 0
			}
			all = append(all, one)
		}
	}
	routes := routesOf(mapAt(guide, "entity", ename), ename)
	found := slices.DeleteFunc(slices.Clone(all), func(one named) bool {
		return !slices.ContainsFunc(routes, func(route partsRoute) bool {
			return op == route.op && action == route.action && one.mpoint["o"] == route.path &&
				strings.ToUpper(safeStr(one.mpoint["m"])) == route.method
		})
	})
	if len(found) == 0 {
		found = slices.DeleteFunc(all, func(one named) bool { return one.rank[1] != 0 })
	}
	slices.SortStableFunc(found, func(a, b named) int { return slices.Compare(a.rank, b.rank) })
	if 0 < len(found) {
		op, action = found[0].op, found[0].action
	}
	points := []map[string]any{}
	for _, one := range found {
		if op == one.op && action == one.action {
			points = append(points, one.mpoint)
		}
	}
	return op, action, points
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
			one := resolvedOp{key: key, gsop: gsop, entity: safeStr(gsop["entity"])}
			if one.entity == "" {
				one.entity = ename
			}
			one.op, one.action, one.points = modelPoints(ctx.Guide, entities, one.entity, gsop, ename == one.entity)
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
			known, names := pointNames(mpoint), []string{}
			for _, arg := range routeArgs(ctx.Def, routes[one.key][i]) {
				route := routes[one.key][i]
				if arg.required && slices.Contains(known, arg.as) && mapAt(given, "fields")[arg.as] == nil &&
					arg.as != given["list"] && (ownSize(one.key, arg) || !callersArg(arg, route, places)) &&
					!outsideArg(ctx.Def, arg, route, places, ename == one.entity,
						one.key == "part" && wayOf(ctx.Def, route) != partLink) {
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
		taken := named
		if slices.ContainsFunc(points, moving) {
			taken = moving
		}
		// The whole file can go by the same operation, which then lacks what a part is given.
		lacking := func(pt any) int {
			names, count := pointNames(mapAt(pt)), 0
			for name := range mapAt(part, "fields") {
				if !slices.Contains(names, name) {
					count++
				}
			}
			return count
		}
		least := -1
		for _, pt := range points {
			if count := lacking(pt); taken(pt) && (least < 0 || count < least) {
				least = count
			}
		}
		kept := slices.DeleteFunc(slices.Clone(points), func(pt any) bool { return taken(pt) && lacking(pt) == least })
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
