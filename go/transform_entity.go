/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"maps"
	"math"
	"regexp"
	"slices"
	"sort"
	"strings"
)

// EntityTransform creates entity definitions from the guide.
func EntityTransform(ctx *ApiDefContext) (*TransformResult, error) {
	kit := getKit(ctx)
	guide := ctx.Guide
	entityMap := kit["entity"].(map[string]any)

	guideEntity, _ := guide["entity"].(map[string]any)
	msg := ""

	for _, entname := range sortedKeys(guideEntity) {
		gent := guideEntity[entname]
		gentMap, ok := gent.(map[string]any)
		if !ok {
			continue
		}

		// `active: false` in guide.aontu drops the entity.
		if !guideActive(gentMap) {
			continue
		}

		pathsDesc := resolvePathList(gentMap, ctx.Def)

		// The relation step fills the links, once every entity is settled.
		modelent := map[string]any{
			"name":      entname,
			"op":        map[string]any{},
			"fields":    map[string]any{},
			"relations": map[string]any{"ancestors": []any{}},
			"alias":     map[string]any{"field": map[string]any{}},
			"active":    true,
			"paths$":    pathsDesc,
		}

		entityMap[entname] = modelent
		msg += entname + " "
	}

	return &TransformResult{OK: true, Msg: msg}, nil
}

var (
	instancePathRE   = regexp.MustCompile(`^((?:/[^/{}]+)+)/\{[^}]+\}(/.*)?$`)
	collectionPathRE = regexp.MustCompile(`^(?:/[^/{}]+)+$`)
	paramSegmentRE   = regexp.MustCompile(`^\{[^}]+\}$`)
)

// rootOwner mirrors CollectionOwner in ts/src/transform/entity.ts.
type rootOwner struct {
	ename string
	depth int
	route string
	item  bool
}

// mergeCollectionPaths moves "/X" paths onto the entity that owns "/X/{id}",
// or a composite key such as "/X/{owner}/{repo}", and removes the entities
// the moves emptied, returning their names. Mirrors mergeCollectionPaths in
// ts/src/transform/entity.ts. Guide stage only: on the unified guide it would
// override guide.aontu.
func mergeCollectionPaths(guide map[string]any, recordRef func(pathStr string, methods []string, collection bool) string, distinct func(sharePath string, shareMethods []string, itemPath string, itemMethods []string) bool) []string {
	emptied := []string{}
	entities, _ := guide["entity"].(map[string]any)
	if entities == nil {
		return emptied
	}

	// First pass: every route beneath a collection's literals, nearest first.
	owners := map[string][]rootOwner{}
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		if entity == nil {
			continue
		}
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			m := instancePathRE.FindStringSubmatch(guidePath(pathStr))
			if m == nil {
				continue
			}
			depth := 0
			item := true
			for _, seg := range strings.Split(m[2], "/") {
				if seg == "" {
					continue
				}
				depth++
				if !paramSegmentRE.MatchString(seg) {
					item = false
				}
			}
			owners[m[1]] = append(owners[m[1]], rootOwner{ename: ename, depth: depth, route: pathStr, item: item})
		}
	}
	for _, candidates := range owners {
		sort.SliceStable(candidates, func(i, j int) bool {
			a, b := candidates[i], candidates[j]
			if a.depth != b.depth {
				return a.depth < b.depth
			}
			if a.ename != b.ename {
				return a.ename < b.ename
			}
			return a.route < b.route
		})
	}

	methodsOf := func(pathDesc any) []string {
		pd, _ := pathDesc.(map[string]any)
		ops, _ := pd["op"].(map[string]any)
		methods := make([]string, 0, len(ops))
		for _, k := range sortedKeys(ops) {
			op, _ := ops[k].(map[string]any)
			method, _ := op["method"].(string)
			methods = append(methods, strings.ToUpper(method))
		}
		return methods
	}
	answers := func(pathStr string, methods []string, collection bool) string {
		if recordRef == nil {
			return ""
		}
		return recordRef(pathStr, methods, collection)
	}

	// Mirrors ownerOf in ts/src/transform/entity.ts: the nearest item route,
	// one that answers with the collection's own record first, or with no
	// item route, a deeper route that answers with the same record.
	ownerOf := func(pathStr string, methods []string, candidates []rootOwner) (rootOwner, bool) {
		mine := answers(pathStr, methods, true)
		same := func(c rootOwner) bool {
			if mine == "" {
				return false
			}
			ownerEntity, _ := entities[c.ename].(map[string]any)
			ownerPaths, _ := ownerEntity["path"].(map[string]any)
			return mine == answers(c.route, methodsOf(ownerPaths[c.route]), false)
		}
		var first *rootOwner
		for i := range candidates {
			if !candidates[i].item {
				continue
			}
			if same(candidates[i]) {
				return candidates[i], true
			}
			if first == nil {
				first = &candidates[i]
			}
		}
		if first != nil {
			return *first, true
		}
		for _, c := range candidates {
			if same(c) {
				return c, true
			}
		}
		return rootOwner{}, false
	}

	// Mirrors ts/src/transform/entity.ts: one owner for every entity's share
	// of a collection path.
	shares := map[string][]string{}
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			if _, ok := collectionRoot(pathStr); ok {
				shares[pathStr] = append(shares[pathStr], ename)
			}
		}
	}
	owned := map[string]rootOwner{}
	sharedPaths := make([]string, 0, len(shares))
	for pathStr := range shares {
		sharedPaths = append(sharedPaths, pathStr)
	}
	sort.Strings(sharedPaths)
	for _, pathStr := range sharedPaths {
		root, _ := collectionRoot(pathStr)
		candidates, ok := owners[root]
		if !ok {
			continue
		}
		var methods []string
		for _, ename := range shares[pathStr] {
			entity, _ := entities[ename].(map[string]any)
			paths, _ := entity["path"].(map[string]any)
			methods = append(methods, methodsOf(paths[pathStr])...)
		}
		if owner, ok := ownerOf(pathStr, methods, candidates); ok {
			owned[pathStr] = owner
		}
	}

	// Mirrors ts/src/transform/entity.ts: a share answering with a record of
	// its own, unlike the record its owner's item answers with, stays apart.
	apart := func(ename string, pathStr string, owner rootOwner) bool {
		if distinct == nil {
			return false
		}
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		ownerEntity, _ := entities[owner.ename].(map[string]any)
		ownerPaths, _ := ownerEntity["path"].(map[string]any)
		return distinct(pathStr, methodsOf(paths[pathStr]), owner.route, methodsOf(ownerPaths[owner.route]))
	}

	namedByRecord := func(ename string, pathStr string) bool {
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		ref := answers(pathStr, methodsOf(paths[pathStr]), true)
		return ref != "" && ename == cmpRefName(ref)
	}
	reads := func(ename string) bool {
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			for _, method := range methodsOf(paths[pathStr]) {
				if READ_METHODS[method] {
					return true
				}
			}
		}
		return false
	}
	active := func(ename string) bool {
		entity, _ := entities[ename].(map[string]any)
		flag, isBool := entity["active"].(bool)
		return !isBool || flag
	}

	// Mirrors ts/src/transform/entity.ts: an owner that reads nothing and holds
	// nothing but routes beneath the collection, named by extending the name a
	// share's own record gives it, takes that name.
	absorbed := map[string]string{}
	targets := map[string]bool{}
	absorbOrder := []string{}
	ownedPaths := make([]string, 0, len(owned))
	for pathStr := range owned {
		ownedPaths = append(ownedPaths, pathStr)
	}
	sort.Strings(ownedPaths)
	for _, pathStr := range ownedPaths {
		owner := owned[pathStr]
		if _, done := absorbed[owner.ename]; done || targets[owner.ename] {
			continue
		}
		root, _ := collectionRoot(pathStr)
		enames := append([]string{}, shares[pathStr]...)
		sort.Strings(enames)
		for _, share := range enames {
			ownerEntity, _ := entities[owner.ename].(map[string]any)
			if (strings.HasPrefix(owner.ename, share+"_") || strings.HasSuffix(share, "_"+owner.ename)) &&
				namedByRecord(share, pathStr) &&
				!apart(share, pathStr, owner) && onlyBeneath(ownerEntity, root) &&
				!reads(owner.ename) && active(owner.ename) && active(share) {
				if _, done := absorbed[share]; !done {
					absorbed[owner.ename] = share
					targets[share] = true
					absorbOrder = append(absorbOrder, owner.ename)
				}
				break
			}
		}
	}
	for _, from := range absorbOrder {
		source, _ := entities[from].(map[string]any)
		target, _ := entities[absorbed[from]].(map[string]any)
		paths, _ := source["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			movePath(paths, target, pathStr)
		}
		delete(entities, from)
		emptied = append(emptied, from)
	}
	for pathStr, owner := range owned {
		if to, ok := absorbed[owner.ename]; ok {
			owner.ename = to
			owned[pathStr] = owner
		}
	}

	// Second pass: move each "/X" whose root is owned elsewhere.
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		if entity == nil {
			continue
		}
		paths, _ := entity["path"].(map[string]any)
		if paths == nil {
			continue
		}

		var toMove []string
		moveTo := map[string]rootOwner{}
		for _, pathStr := range sortedKeys(paths) {
			if owner, ok := owned[pathStr]; ok && owner.ename != ename && !apart(ename, pathStr, owner) {
				toMove = append(toMove, pathStr)
				moveTo[pathStr] = owner
			}
		}

		for _, pathStr := range toMove {
			owner := moveTo[pathStr]
			target, _ := entities[owner.ename].(map[string]any)
			if target == nil {
				continue
			}
			movePath(paths, target, pathStr)
		}

		if 0 < len(toMove) && 0 == len(paths) {
			emptied = append(emptied, ename)
		}
	}

	for _, pathStr := range ownedPaths {
		if owner := owned[pathStr]; owner.item {
			entity, _ := entities[owner.ename].(map[string]any)
			withdrawOwnCollectionAction(entity, owner.ename, pathStr)
		}
	}

	// With no path left it names nothing guide.aontu could switch back on.
	for _, ename := range emptied {
		delete(entities, ename)
	}

	return emptied
}

// mergeFoldedEntities mirrors ts/src/transform/entity.ts: the paths of each
// active entity whose name folds to another's move to the spelling with the
// most words, unless the two hold one operation on one path.
func mergeFoldedEntities(guide map[string]any) []string {
	merged := []string{}
	entities, _ := guide["entity"].(map[string]any)
	groups := map[string][]string{}
	for _, ename := range sortedKeys(entities) {
		entity, ok := entities[ename].(map[string]any)
		if !ok || entity["active"] == false {
			continue
		}
		fold := FoldName(ename)
		groups[fold] = append(groups[fold], ename)
	}

	words := func(ename string) int {
		n := 0
		for _, w := range strings.Split(ename, "_") {
			if w != "" {
				n++
			}
		}
		return n
	}
	folds := make([]string, 0, len(groups))
	for fold := range groups {
		folds = append(folds, fold)
	}
	sort.Strings(folds)
	for _, fold := range folds {
		group := append([]string{}, groups[fold]...)
		sort.SliceStable(group, func(i, j int) bool {
			if wi, wj := words(group[i]), words(group[j]); wi != wj {
				return wi > wj
			}
			return group[i] < group[j]
		})
		to := group[0]
		for _, from := range group[1:] {
			source, _ := entities[from].(map[string]any)
			target, _ := entities[to].(map[string]any)
			if opsMeet(source, target) {
				continue
			}
			srcPaths, _ := source["path"].(map[string]any)
			for _, pathStr := range sortedKeys(srcPaths) {
				movePath(srcPaths, target, pathStr)
			}
			delete(entities, from)
			merged = append(merged, from)
		}
	}
	return merged
}

var writeOps = []string{"create", "update", "patch", "remove"}

// mergeCommandEntities mirrors ts/src/transform/entity.ts: an entity whose
// one route writes to a literal straight beneath another entity's route joins
// that entity, the literal as written its action.
func mergeCommandEntities(guide map[string]any, stays func(string) bool) []string {
	entities, _ := guide["entity"].(map[string]any)
	pathsOf := func(ename string) map[string]any {
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		return paths
	}
	live := func(ename string) bool {
		entity, ok := entities[ename].(map[string]any)
		return ok && entity["active"] != false
	}
	opsAt := func(ename string, pathStr string) map[string]any {
		pathDesc, _ := pathsOf(ename)[pathStr].(map[string]any)
		ops, _ := pathDesc["op"].(map[string]any)
		return ops
	}

	commandPath := func(ename string) string {
		paths := pathsOf(ename)
		if !live(ename) || len(paths) != 1 {
			return ""
		}
		pathStr := sortedKeys(paths)[0]
		ops := opsAt(ename, pathStr)
		for opname := range ops {
			if !slices.Contains(writeOps, opname) {
				return ""
			}
		}
		if len(ops) == 0 {
			return ""
		}
		return pathStr
	}

	routeOf := func(ename string, key string) string {
		for _, pathStr := range sortedKeys(pathsOf(ename)) {
			if guidePath(pathStr) == key {
				return pathStr
			}
		}
		return ""
	}

	holding := func(key string) []string {
		out := []string{}
		for _, ename := range sortedKeys(entities) {
			if live(ename) && routeOf(ename, key) != "" {
				out = append(out, ename)
			}
		}
		return out
	}

	reads := func(ename string, key string) bool {
		for opname := range opsAt(ename, routeOf(ename, key)) {
			if !slices.Contains(writeOps, opname) {
				return true
			}
		}
		return false
	}

	depth := func(ename string) int {
		return len(strings.Split(guidePath(commandPath(ename)), "/"))
	}
	order := []string{}
	for _, ename := range sortedKeys(entities) {
		if pathStr := commandPath(ename); pathStr != "" && (stays == nil || !stays(pathStr)) {
			order = append(order, ename)
		}
	}
	sort.SliceStable(order, func(i, j int) bool { return depth(order[i]) < depth(order[j]) })

	merged := []string{}
	for _, ename := range order {
		pathStr := commandPath(ename)
		if pathStr == "" {
			continue
		}
		key := guidePath(pathStr)
		at := strings.LastIndex(key, "/")
		last := key[at+1:]
		action := verbSpellingRE.ReplaceAllString(Snakify(last), "")
		if at <= 0 || strings.ContainsAny(last, "{}") || action == "" {
			continue
		}

		parent := key[:at]
		owners := []string{}
		for _, other := range holding(parent) {
			if other != ename {
				owners = append(owners, other)
			}
		}
		owner := ""
		for _, other := range owners {
			if reads(other, parent) {
				owner = other
				break
			}
		}
		if owner == "" && 0 < len(owners) {
			owner = owners[0]
		}
		if owner == "" || slices.ContainsFunc(holding(key), func(other string) bool {
			return other != ename && other != owner && commandPath(other) == ""
		}) {
			continue
		}

		route, _ := pathsOf(owner)[routeOf(owner, parent)].(map[string]any)
		routeRename, _ := route["rename"].(map[string]any)
		names, _ := routeRename["param"].(map[string]any)
		shared := map[string]bool{}
		for _, part := range guideParts(parent) {
			if param := ParamOf(part); param != "" {
				shared[param] = true
			}
		}
		target, _ := entities[owner].(map[string]any)
		movePath(pathsOf(ename), target, pathStr)
		moved, _ := pathsOf(owner)[pathStr].(map[string]any)
		rename, _ := moved["rename"].(map[string]any)
		given, _ := rename["param"].(map[string]any)
		param := map[string]any{}
		for _, p := range sortedKeys(given) {
			if !shared[p] {
				param[p] = given[p]
			}
		}
		for _, p := range sortedKeys(names) {
			if entry, ok := names[p].(map[string]any); ok {
				copied := map[string]any{}
				for k, v := range entry {
					copied[k] = v
				}
				param[p] = copied
			} else {
				param[p] = names[p]
			}
		}
		nextRename := map[string]any{}
		for k, v := range rename {
			nextRename[k] = v
		}
		nextRename["param"] = param
		moved["rename"] = nextRename
		if len(activeActions(moved["action"])) == 0 {
			next := map[string]any{}
			if prior, ok := moved["action"].(map[string]any); ok {
				for name, entry := range prior {
					next[name] = entry
				}
			}
			next[action] = map[string]any{
				"why_action": []string{"ent", owner, "command", ename},
			}
			moved["action"] = next
		}
		delete(entities, ename)
		merged = append(merged, ename)
	}
	return merged
}

func opsMeet(entity map[string]any, target map[string]any) bool {
	paths, _ := entity["path"].(map[string]any)
	tgtPaths, _ := target["path"].(map[string]any)
	for _, pathStr := range sortedKeys(paths) {
		srcPath, _ := paths[pathStr].(map[string]any)
		tgtPath, _ := tgtPaths[pathStr].(map[string]any)
		srcOps, _ := srcPath["op"].(map[string]any)
		tgtOps, _ := tgtPath["op"].(map[string]any)
		for opname := range srcOps {
			if tgtOps[opname] != nil {
				return true
			}
		}
	}
	return false
}

// joinPathMethods mirrors ts/src/transform/entity.ts: the methods of a path
// and of the item path beneath it land on one entity, the one the path's GET
// lands on, else the item path's GET, else the one most of them land on.
func joinPathMethods(guide map[string]any, rank func(method string) int) []string {
	type held struct{ ename, pathStr, method string }
	entities, _ := guide["entity"].(map[string]any)
	units := map[string][]held{}
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		if entity == nil || entity["active"] == false {
			continue
		}
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			unit := pathUnit(pathStr, true)
			gpath, _ := paths[pathStr].(map[string]any)
			ops, _ := gpath["op"].(map[string]any)
			for _, opname := range sortedKeys(ops) {
				op, _ := ops[opname].(map[string]any)
				units[unit] = append(units[unit], held{ename, pathStr, strings.ToUpper(safeStr(op["method"]))})
			}
		}
	}

	unitKeys := make([]string, 0, len(units))
	for unit := range units {
		unitKeys = append(unitKeys, unit)
	}
	sort.Strings(unitKeys)

	emptied := []string{}
	for _, unit := range unitKeys {
		hold := []held{}
		enames := []string{}
		for _, h := range units[unit] {
			if entities[h.ename] == nil {
				continue
			}
			hold = append(hold, h)
			if !slices.Contains(enames, h.ename) {
				enames = append(enames, h.ename)
			}
		}
		if len(enames) < 2 {
			continue
		}
		gets := []held{}
		for _, h := range hold {
			if h.method == "GET" {
				gets = append(gets, h)
			}
		}
		sort.SliceStable(gets, func(i, j int) bool { return gets[i].pathStr < gets[j].pathStr })
		read := -1
		for i, h := range gets {
			if unit == pathUnit(h.pathStr, false) {
				read = i
				break
			}
		}
		if read < 0 && 0 < len(gets) {
			read = 0
		}
		target := ""
		if 0 <= read {
			target = gets[read].ename
		} else {
			count := func(ename string) int {
				n := 0
				for _, h := range hold {
					if h.ename == ename {
						n++
					}
				}
				return n
			}
			first := func(ename string) int {
				least := math.MaxInt
				for _, h := range hold {
					if h.ename == ename && rank(h.method) < least {
						least = rank(h.method)
					}
				}
				return least
			}
			ordered := append([]string(nil), enames...)
			sort.SliceStable(ordered, func(i, j int) bool {
				a, b := ordered[i], ordered[j]
				if count(a) != count(b) {
					return count(a) > count(b)
				}
				if first(a) != first(b) {
					return first(a) < first(b)
				}
				return a < b
			})
			target = ordered[0]
		}
		why := "path-methods=" + target + "/majority"
		if 0 <= read {
			why = "path-methods=" + target + "/GET"
		}

		targetEntity, _ := entities[target].(map[string]any)
		for _, ename := range enames {
			if ename == target {
				continue
			}
			entity, _ := entities[ename].(map[string]any)
			joined := []string{}
			for _, h := range hold {
				if h.ename == ename && !slices.Contains(joined, h.pathStr) {
					joined = append(joined, h.pathStr)
				}
			}
			for _, pathStr := range joined {
				joinPath(entity, targetEntity, pathStr)
				withdrawNamedAction(targetEntity, target, pathStr)
				tgtPaths, _ := targetEntity["path"].(map[string]any)
				gpath, _ := tgtPaths[pathStr].(map[string]any)
				prior, _ := gpath["why_path"].([]string)
				gpath["why_path"] = append(append([]string{}, prior...), why)
			}
			if paths, _ := entity["path"].(map[string]any); 0 == len(paths) {
				delete(entities, ename)
				emptied = append(emptied, ename)
			}
		}
	}
	return emptied
}

// separateNamespaces mirrors ts/src/transform/entity.ts: same-named
// collections that share no record are separate entities, each named for the
// literal right before its collection, or before its key where names meet and
// its record is named and not the entity's own.
func separateNamespaces(guide map[string]any, recordRef func(pathStr string, methods []string, collection bool) string, isVersion func(part string) bool, recordName func(ref string) string) ([]string, []string) {
	type route struct {
		pathStr string
		item    bool
	}
	added := []string{}
	emptied := []string{}
	entities, _ := guide["entity"].(map[string]any)
	methodsOf := func(pathDesc map[string]any) []string {
		ops, _ := pathDesc["op"].(map[string]any)
		out := []string{}
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			out = append(out, strings.ToUpper(safeStr(op["method"])))
		}
		return out
	}
	plural := func(part string) bool { return Depluralize(Snakify(part)) != Snakify(part) }

	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		if entity == nil || entity["active"] == false {
			continue
		}
		paths, _ := entity["path"].(map[string]any)
		order := sortedKeys(paths)

		under := map[string]string{}
		routes := map[string][]route{}
		many := map[string]bool{}
		literal := map[string]string{}
		keyed := map[string]string{}
		spaceOf := func(parts []string, at int) string {
			if at < 0 || isParam(parts[at]) || (isVersion != nil && isVersion(parts[at])) {
				return ""
			}
			if ns := LiteralName(parts[at]); ns != ename {
				return ns
			}
			return ""
		}
		for _, pathStr := range order {
			parts := guideParts(pathStr)
			at := len(parts) - 1
			for 0 <= at && (isParam(parts[at]) || LiteralName(parts[at]) != ename) {
				at--
			}
			if at < 0 {
				continue
			}
			keyParts := make([]string, 0, at+1)
			for _, part := range parts[:at+1] {
				switch {
				case isParam(part):
					keyParts = append(keyParts, "{}")
				case isVersion != nil && isVersion(part):
					keyParts = append(keyParts, "v")
				default:
					keyParts = append(keyParts, part)
				}
			}
			key := "/" + strings.Join(keyParts, "/")
			under[pathStr] = key
			many[key] = plural(parts[at])
			rest := parts[at+1:]
			if 0 == len(rest) || (1 == len(rest) && isParam(rest[0])) {
				routes[key] = append(routes[key], route{pathStr, 1 == len(rest)})
			}
			before := at - 1
			for 0 <= before && isParam(parts[before]) {
				before--
			}
			literal[key] = spaceOf(parts, at-1)
			keyed[key] = spaceOf(parts, before)
		}

		keys := []string{}
		for key, members := range routes {
			item := false
			for _, r := range members {
				item = item || r.item
			}
			if many[key] || item {
				keys = append(keys, key)
			}
		}
		sort.Strings(keys)
		if len(keys) < 2 {
			continue
		}

		recordOf := func(key string) string {
			ordered := append([]route(nil), routes[key]...)
			sort.SliceStable(ordered, func(i, j int) bool {
				if ordered[i].item != ordered[j].item {
					return ordered[i].item
				}
				return ordered[i].pathStr < ordered[j].pathStr
			})
			for _, r := range ordered {
				gpath, _ := paths[r.pathStr].(map[string]any)
				if ref := recordRef(r.pathStr, methodsOf(gpath), !r.item); ref != "" {
					return ref
				}
			}
			return ""
		}
		groups := map[string][]string{}
		for _, key := range keys {
			id := recordOf(key)
			if id == "" {
				id = "\t" + key
			}
			groups[id] = append(groups[id], key)
		}
		if len(groups) < 2 {
			continue
		}

		nameOf := func(members []string, space map[string]string) string {
			spaces := map[string]bool{}
			for _, key := range members {
				spaces[space[key]] = true
			}
			if 1 == len(spaces) {
				for ns := range spaces {
					if ns != "" {
						return PrefixLeadingDigit(ns + "_" + ename)
					}
				}
			}
			return ename
		}
		plain := map[string]string{}
		for id, members := range groups {
			plain[id] = nameOf(members, literal)
		}
		named := map[string]string{}
		for id, members := range groups {
			meets := false
			for other := range groups {
				meets = meets || (other != id && plain[other] == plain[id])
			}
			name := plain[id]
			if meets && !strings.HasPrefix(id, "\t") && (recordName == nil || recordName(id) != ename) {
				name = nameOf(members, keyed)
			}
			for _, key := range members {
				named[key] = name
			}
		}
		distinct := map[string]bool{}
		for _, key := range keys {
			distinct[named[key]] = true
		}
		if len(distinct) < 2 {
			continue
		}

		for _, key := range keys {
			name := named[key]
			if name == ename {
				continue
			}
			target, _ := entities[name].(map[string]any)
			if target != nil && target["active"] == false {
				continue
			}
			if entities[name] == nil {
				target = map[string]any{"name": name, "orig": entity["orig"], "path": map[string]any{}}
				entities[name] = target
				added = append(added, name)
			}
			for _, pathStr := range order {
				if under[pathStr] != key {
					continue
				}
				movePath(paths, target, pathStr)
				withdrawNamedAction(target, name, pathStr)
				tgtPaths, _ := target["path"].(map[string]any)
				gpath, _ := tgtPaths[pathStr].(map[string]any)
				prior, _ := gpath["why_path"].([]string)
				gpath["why_path"] = append(append([]string{}, prior...), "namespace-collection="+name)
			}
		}
		if 0 == len(paths) {
			delete(entities, ename)
			emptied = append(emptied, ename)
		}
	}
	return added, emptied
}

// pathLiterals mirrors ts/src/transform/entity.ts: a path's parts that are no
// parameter.
func pathLiterals(pathStr string) []string {
	out := []string{}
	for _, part := range selectorParts(pathStr) {
		if !isParam(part) {
			out = append(out, part)
		}
	}
	return out
}

// literalsAction mirrors ts/src/transform/entity.ts: the action some literals
// of a path name.
func literalsAction(lits []string) string {
	words := []string{}
	for _, lit := range lits {
		word := verbSpellingRE.ReplaceAllString(Snakify(strings.ReplaceAll(
			fusedPlaceholderRE.ReplaceAllString(lit, ""), ".", "_")), "")
		if word != "" {
			words = append(words, word)
		}
	}
	return strings.Join(words, "_")
}

// ownWords mirrors OWN_WORDS in ts/src/transform/entity.ts: the words after a
// noun's dot that say what an operation does itself.
var ownWords = map[string][]string{
	"create": {"create", "add"},
	"list":   {"list", "search", "find", "query", "get"},
	"load":   {"get", "info", "find", "query", "search", "list"},
	"patch":  {"update", "edit", "set", "put"},
	"remove": {"delete", "remove"},
	"update": {"update", "edit", "set", "put"},
}

var methodWordRE = regexp.MustCompile(`^[a-z][A-Za-z0-9_]*$`)

// dottedName mirrors ts/src/transform/entity.ts: the noun and the words after
// it in a path's last literal, or no words for one that names no method.
func dottedName(pathStr string) (string, []string) {
	lits := pathLiterals(pathStr)
	if 0 == len(lits) {
		return "", nil
	}
	parts := strings.Split(lits[len(lits)-1], ".")
	if len(parts) < 2 || parts[0] == "" || !methodWordRE.MatchString(parts[len(parts)-1]) {
		return "", nil
	}
	words := []string{}
	for _, word := range parts[1:] {
		words = append(words, Snakify(word))
	}
	return parts[0], words
}

// ownWord mirrors ts/src/transform/entity.ts: the index of a dotted name's one
// word in the operation's own, or their number.
func ownWord(pathStr string, opname string) int {
	own := ownWords[opname]
	if _, words := dottedName(pathStr); 1 == len(words) {
		for i, word := range own {
			if word == words[0] {
				return i
			}
		}
	}
	return len(own)
}

// nameDottedMethods mirrors ts/src/transform/entity.ts: dotted names on one
// noun are methods where one is a verb, and each but an operation's own is an
// action.
func nameDottedMethods(entity map[string]any, ename string) []string {
	paths, _ := entity["path"].(map[string]any)
	nouns := map[string][]string{}
	order := []string{}
	for _, pathStr := range sortedKeys(paths) {
		if noun, words := dottedName(pathStr); 0 < len(words) {
			if nil == nouns[noun] {
				order = append(order, noun)
			}
			nouns[noun] = append(nouns[noun], pathStr)
		}
	}
	sort.Strings(order)
	own := func(pathStr string) bool {
		gpath, _ := paths[pathStr].(map[string]any)
		ops, _ := gpath["op"].(map[string]any)
		for opname := range ops {
			if ownWord(pathStr, opname) < len(ownWords[opname]) {
				return true
			}
		}
		return false
	}
	named := []string{}
	for _, noun := range order {
		methods := false
		for _, pathStr := range nouns[noun] {
			_, words := dottedName(pathStr)
			last := words[len(words)-1]
			methods = methods || own(pathStr) || verbWords[last] || procedureVerbs[last]
		}
		if !methods {
			continue
		}
		for _, pathStr := range nouns[noun] {
			gpath, _ := paths[pathStr].(map[string]any)
			if gpath == nil || own(pathStr) || 0 < len(activeActions(gpath["action"])) {
				continue
			}
			lits := pathLiterals(pathStr)
			next := map[string]any{}
			if prior, ok := gpath["action"].(map[string]any); ok {
				for name, entry := range prior {
					next[name] = entry
				}
			}
			next[literalsAction(lits[len(lits)-1:])] = map[string]any{
				"why_action": []any{"ent", ename, "dotted-method", noun}}
			gpath["action"] = next
			named = append(named, pathStr)
		}
	}
	return named
}

// separateSharedPoints mirrors ts/src/transform/entity.ts: points of one
// operation that share a selector reach only the first, so each path beyond
// the plainest takes the literals that set it apart as its action, and a
// deprecated route sharing an action's selector with a current one takes
// those literals joined to each action instead.
func separateSharedPoints(guide map[string]any, def map[string]any) []string {
	separated := []string{}
	hasAction := func(gpath map[string]any) bool {
		return 0 < len(activeActions(gpath["action"]))
	}
	defPaths, _ := def["paths"].(map[string]any)

	entities, _ := guide["entity"].(map[string]any)
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		if entity == nil || entity["active"] == false {
			continue
		}
		paths, _ := entity["path"].(map[string]any)
		deprecated := func(pathStr string, opname string) bool {
			gpath, _ := paths[pathStr].(map[string]any)
			ops, _ := gpath["op"].(map[string]any)
			op, _ := ops[opname].(map[string]any)
			item, _ := defPaths[pathStr].(map[string]any)
			mdef, _ := item[strings.ToLower(safeStr(op["method"]))].(map[string]any)
			return mdef["deprecated"] == true
		}
		separated = append(separated, nameDottedMethods(entity, ename)...)
		names := func(k string) int {
			lits := pathLiterals(k)
			last := ""
			if 0 < len(lits) {
				last = lits[len(lits)-1]
			}
			if Depluralize(Snakify(last)) == ename {
				return 0
			}
			return 1
		}
		plainest := func(a, b, opname string) int {
			if d := names(a) - names(b); d != 0 {
				return d
			}
			if d := ownWord(a, opname) - ownWord(b, opname); d != 0 {
				return d
			}
			if d := len(pathLiterals(a)) - len(pathLiterals(b)); d != 0 {
				return d
			}
			if d := len(a) - len(b); d != 0 {
				return d
			}
			return strings.Compare(a, b)
		}

		points := []sharedPoint{}
		for _, pathStr := range sortedKeys(paths) {
			gpath, _ := paths[pathStr].(map[string]any)
			if gpath == nil {
				continue
			}
			rename, _ := gpath["rename"].(map[string]any)
			renames, _ := rename["param"].(map[string]any)
			params := []string{}
			for _, part := range guideParts(pathStr) {
				if isParam(part) {
					param := ParamOf(part)
					target := param
					switch r := renames[param].(type) {
					case map[string]any:
						if r["target"] != nil {
							target = safeStr(r["target"])
						}
					case string:
						target = r
					}
					params = append(params, Canonize(target))
				}
			}
			ops, _ := gpath["op"].(map[string]any)
			for _, opname := range sortedKeys(ops) {
				op, _ := ops[opname].(map[string]any)
				method := strings.ToLower(safeStr(op["method"]))
				exist := append(append([]string{}, params...), requiredArgs(def, pathStr, method)...)
				sort.Strings(exist)
				points = append(points, sharedPoint{pathStr, opname, opname + "\t" + strings.Join(exist, ",")})
			}
		}

		separated = append(separated,
			separateDeprecatedTwins(entity, ename, points, deprecated, plainest)...)

		groups := map[string][]string{}
		reserved := map[string]map[string]bool{}
		for _, point := range points {
			gpath, _ := paths[point.pathStr].(map[string]any)
			actions := activeActions(gpath["action"])
			if 0 < len(actions) {
				if reserved[point.key] == nil {
					reserved[point.key] = map[string]bool{}
				}
				for action := range actions {
					reserved[point.key][action] = true
				}
			} else {
				groups[point.key] = append(groups[point.key], point.pathStr)
			}
		}

		groupKeys := make([]string, 0, len(groups))
		for key := range groups {
			groupKeys = append(groupKeys, key)
		}
		sort.Strings(groupKeys)
		for _, key := range groupKeys {
			members := []string{}
			for _, pathStr := range groups[key] {
				if gpath, _ := paths[pathStr].(map[string]any); gpath != nil && !hasAction(gpath) {
					members = append(members, pathStr)
				}
			}
			opname := key[:strings.Index(key, "\t")]
			keys := []string{}
			routes := map[string][]string{}
			old := map[string]int{}
			for _, pathStr := range members {
				sel := selectorPath(pathStr)
				if nil == routes[sel] {
					keys = append(keys, sel)
					old[sel] = 1
				}
				routes[sel] = append(routes[sel], pathStr)
				if !deprecated(pathStr, opname) {
					old[sel] = 0
				}
			}
			if len(keys) < 2 {
				continue
			}
			sort.SliceStable(keys, func(i, j int) bool {
				a, b := keys[i], keys[j]
				if d := old[a] - old[b]; d != 0 {
					return d < 0
				}
				return plainest(a, b, opname) < 0
			})
			plain := keys[0]
			plainLits := map[string]bool{}
			for _, lit := range pathLiterals(plain) {
				plainLits[lit] = true
			}
			taken := map[string]bool{}
			for action := range reserved[key] {
				taken[action] = true
			}
			for _, other := range keys[1:] {
				apart := []string{}
				for _, lit := range pathLiterals(other) {
					if !plainLits[lit] {
						apart = append(apart, lit)
					}
				}
				action := literalsAction(apart)
				if action == "" || taken[action] {
					action = literalsAction(pathLiterals(other))
				}
				if action == "" || taken[action] {
					continue
				}
				taken[action] = true
				for _, pathStr := range routes[other] {
					gpath, _ := paths[pathStr].(map[string]any)
					next := map[string]any{}
					if prior, ok := gpath["action"].(map[string]any); ok {
						for name, entry := range prior {
							next[name] = entry
						}
					}
					next[action] = map[string]any{"why_action": []any{"ent", ename, "shared-selector", plain}}
					gpath["action"] = next
					separated = append(separated, pathStr)
				}
			}
		}
	}
	return separated
}

// sharedPoint is one operation of one path, keyed by its selector.
type sharedPoint struct{ pathStr, opname, key string }

// separateDeprecatedTwins mirrors ts/src/transform/entity.ts: a deprecated
// route whose points share their operation, arguments and action with a
// current route's takes the literals that set it apart from the plainest
// current route, joined to each of its actions, and its own actions are
// switched off.
func separateDeprecatedTwins(entity map[string]any, ename string, points []sharedPoint,
	deprecated func(pathStr string, opname string) bool, plainest func(a, b, opname string) int) []string {
	separated := []string{}
	paths, _ := entity["path"].(map[string]any)
	selected := func(pathStr string) []string {
		gpath, _ := paths[pathStr].(map[string]any)
		return sortedKeys(activeActions(gpath["action"]))
	}
	clashes := map[string][]sharedPoint{}
	for _, point := range points {
		if actions := selected(point.pathStr); 0 < len(actions) {
			clash := point.key + "\t" + actions[0]
			clashes[clash] = append(clashes[clash], point)
		}
	}
	clashKeys := make([]string, 0, len(clashes))
	for clash := range clashes {
		clashKeys = append(clashKeys, clash)
	}
	sort.Strings(clashKeys)
	for _, clash := range clashKeys {
		members := clashes[clash]
		plains := []string{}
		twins := []string{}
		for _, m := range members {
			if !deprecated(m.pathStr, m.opname) {
				if sel := selectorPath(m.pathStr); !slices.Contains(plains, sel) {
					plains = append(plains, sel)
				}
			} else if !slices.Contains(separated, m.pathStr) && !slices.Contains(twins, m.pathStr) {
				twins = append(twins, m.pathStr)
			}
		}
		if 0 == len(plains) || 0 == len(twins) {
			continue
		}
		sort.SliceStable(plains, func(i, j int) bool { return plainest(plains[i], plains[j], "") < 0 })
		plain := plains[0]
		plainLits := map[string]bool{}
		for _, lit := range pathLiterals(plain) {
			plainLits[lit] = true
		}
		taken := map[string]bool{}
		for _, point := range points {
			if point.key == members[0].key {
				for _, action := range selected(point.pathStr) {
					taken[action] = true
				}
			}
		}
		for _, pathStr := range twins {
			apart := []string{}
			for _, lit := range pathLiterals(pathStr) {
				if !plainLits[lit] {
					apart = append(apart, lit)
				}
			}
			namespace := literalsAction(apart)
			actions := selected(pathStr)
			joined := make([]string, len(actions))
			clear := "" != namespace
			for i, action := range actions {
				joined[i] = namespace + "_" + action
				clear = clear && !taken[joined[i]]
			}
			if !clear {
				continue
			}
			gpath, _ := paths[pathStr].(map[string]any)
			next := map[string]any{}
			if prior, ok := gpath["action"].(map[string]any); ok {
				for name, entry := range prior {
					next[name] = entry
				}
			}
			for i, action := range actions {
				switched := map[string]any{}
				if prior, ok := next[action].(map[string]any); ok {
					for k, v := range prior {
						switched[k] = v
					}
				}
				switched["active"] = false
				switched["why_inactive"] = "deprecated-twin"
				next[action] = switched
				next[joined[i]] = map[string]any{"why_action": []any{"ent", ename, "deprecated-twin", plain}}
				taken[joined[i]] = true
			}
			gpath["action"] = next
			separated = append(separated, pathStr)
		}
	}
	return separated
}

// requiredArgs mirrors ts/src/transform/entity.ts: the names of the query,
// header and cookie arguments an operation requires.
func requiredArgs(def map[string]any, pathStr string, method string) []string {
	paths, _ := def["paths"].(map[string]any)
	item, _ := paths[pathStr].(map[string]any)
	op, _ := item[method].(map[string]any)
	params := routeParams(item, op)
	out := []string{}
	for _, p := range params {
		param, _ := p.(map[string]any)
		name, ok := param["name"].(string)
		in := safeStr(param["in"])
		if param == nil || param["required"] != true || !ok || in == "path" || in == "body" || in == "formData" {
			continue
		}
		out = append(out, Canonize(name))
	}
	return out
}

// movePath mirrors ts/src/transform/entity.ts: one path moves onto the
// target entity, keeping what the target already has.
func movePath(paths map[string]any, target map[string]any, pathStr string) {
	tgtPaths, _ := target["path"].(map[string]any)
	if tgtPaths == nil {
		tgtPaths = map[string]any{}
		target["path"] = tgtPaths
	}

	srcPath := paths[pathStr]
	tgtPath, _ := tgtPaths[pathStr].(map[string]any)
	if tgtPath == nil {
		tgtPaths[pathStr] = srcPath
	} else if srcMap, ok := srcPath.(map[string]any); ok {
		mergeSubMap(srcMap, tgtPath, "op")
		mergeSubMap(srcMap, tgtPath, "action")
		if srcRename, ok := srcMap["rename"].(map[string]any); ok {
			if srcParam, ok := srcRename["param"].(map[string]any); ok {
				tgtRename, _ := tgtPath["rename"].(map[string]any)
				if tgtRename == nil {
					tgtRename = map[string]any{}
					tgtPath["rename"] = tgtRename
				}
				tgtParam, _ := tgtRename["param"].(map[string]any)
				if tgtParam == nil {
					tgtParam = map[string]any{}
					tgtRename["param"] = tgtParam
				}
				for _, p := range sortedKeys(srcParam) {
					if _, exists := tgtParam[p]; !exists {
						tgtParam[p] = srcParam[p]
					}
				}
			}
		}
	}
	delete(paths, pathStr)
}

var pathUnitParamRE = regexp.MustCompile(`\{[^}]*\}`)
var pathUnitItemRE = regexp.MustCompile(`^(.*[^}/])/\{\}$`)

// pathUnit mirrors ts/src/transform/entity.ts: a path, or the collection path
// its item route ends beneath, with each parameter written `{}`.
func pathUnit(pathStr string, item bool) string {
	key := pathUnitParamRE.ReplaceAllString(pathStr, "{}")
	if item {
		if m := pathUnitItemRE.FindStringSubmatch(key); m != nil {
			return m[1]
		}
	}
	return key
}

// joinPath mirrors ts/src/transform/entity.ts: one path's methods join the
// target; a route the target already holds keeps its actions, and those it
// lacks arrive switched off.
func joinPath(entity map[string]any, target map[string]any, pathStr string) {
	paths, _ := entity["path"].(map[string]any)
	tgtPaths, _ := target["path"].(map[string]any)
	held, _ := tgtPaths[pathStr].(map[string]any)
	if held == nil {
		movePath(paths, target, pathStr)
		return
	}
	src, _ := paths[pathStr].(map[string]any)
	heldOps, _ := held["op"].(map[string]any)
	if heldOps == nil {
		heldOps = map[string]any{}
		held["op"] = heldOps
	}
	srcOps, _ := src["op"].(map[string]any)
	for _, opname := range sortedKeys(srcOps) {
		op, _ := srcOps[opname].(map[string]any)
		key := opname
		if heldOps[opname] != nil {
			key = strings.ToLower(safeStr(op["method"]))
		}
		if heldOps[key] == nil {
			if key != opname && op != nil {
				op = maps.Clone(op)
				op["op"] = guideOpName(opname, op)
				heldOps[key] = op
				continue
			}
			heldOps[key] = srcOps[opname]
		}
	}
	if srcRename, ok := src["rename"].(map[string]any); ok {
		if srcParam, ok := srcRename["param"].(map[string]any); ok && 0 < len(srcParam) {
			rename, _ := held["rename"].(map[string]any)
			if rename == nil {
				rename = map[string]any{}
				held["rename"] = rename
			}
			param, _ := rename["param"].(map[string]any)
			if param == nil {
				param = map[string]any{}
				rename["param"] = param
			}
			for _, p := range sortedKeys(srcParam) {
				if param[p] == nil {
					param[p] = srcParam[p]
				}
			}
		}
	}
	if srcActions, ok := src["action"].(map[string]any); ok && 0 < len(srcActions) {
		actions, _ := held["action"].(map[string]any)
		if actions == nil {
			actions = map[string]any{}
			held["action"] = actions
		}
		for _, action := range sortedKeys(srcActions) {
			if actions[action] != nil {
				continue
			}
			desc, _ := srcActions[action].(map[string]any)
			if desc != nil && desc["active"] == false {
				actions[action] = desc
				continue
			}
			switched := map[string]any{}
			for k, v := range desc {
				switched[k] = v
			}
			switched["active"] = false
			switched["why_inactive"] = "same-path"
			actions[action] = switched
		}
	}
	delete(paths, pathStr)
}

// withdrawNamedAction mirrors ts/src/transform/entity.ts: a route that lands
// on an entity and carries an action named for it is that entity's own
// collection, so the action is switched off.
func withdrawNamedAction(entity map[string]any, ename string, pathStr string) {
	paths, _ := entity["path"].(map[string]any)
	pathDesc, _ := paths[pathStr].(map[string]any)
	actions, _ := pathDesc["action"].(map[string]any)
	prior, _ := actions[ename].(map[string]any)
	if actions[ename] == nil || (prior != nil && prior["active"] == false) {
		return
	}
	switched := map[string]any{}
	for key, value := range prior {
		switched[key] = value
	}
	switched["active"] = false
	switched["why_inactive"] = "own-collection"
	actions[ename] = switched
	why, _ := pathDesc["why_path"].([]string)
	pathDesc["why_path"] = append(append([]string{}, why...), "own-collection="+ename)
}

// onlyBeneath mirrors ts/src/transform/entity.ts: every path of the entity is
// the collection or lies beneath it.
func onlyBeneath(entity map[string]any, root string) bool {
	paths, _ := entity["path"].(map[string]any)
	for pathStr := range paths {
		if gp := guidePath(pathStr); root != gp && !strings.HasPrefix(gp, root+"/") {
			return false
		}
	}
	return true
}

// withdrawOwnCollectionAction mirrors ts/src/transform/entity.ts: a
// collection literal that is also a verb word, as `/api/upload` over
// `/api/upload/{upload_id}`, was read as an action named for the entity it
// keys; it is that entity's collection, so the action is switched off.
func withdrawOwnCollectionAction(entity map[string]any, ename string, pathStr string) {
	paths, _ := entity["path"].(map[string]any)
	pathDesc, _ := paths[pathStr].(map[string]any)
	actions, _ := pathDesc["action"].(map[string]any)
	segs := strings.Split(guidePath(pathStr), "/")
	if _, ok := actions[ename]; !ok || Canonize(segs[len(segs)-1]) != ename {
		return
	}
	switched := map[string]any{}
	if prior, ok := actions[ename].(map[string]any); ok {
		for key, value := range prior {
			switched[key] = value
		}
	}
	switched["active"] = false
	switched["why_inactive"] = "own-collection"
	actions[ename] = switched
	why, _ := pathDesc["why_path"].([]string)
	pathDesc["why_path"] = append(append([]string{}, why...), "own-collection="+ename)
}

// collectionRoot mirrors ts/src/transform/entity.ts: a path of literals
// only, less any trailing slash, is a collection path.
func collectionRoot(pathStr string) (string, bool) {
	key := guidePath(pathStr)
	if !collectionPathRE.MatchString(key) {
		return "", false
	}
	return key, true
}

// mergeSubMap copies missing keys of src[key] into tgt[key], creating the
// target sub-map when absent.
func mergeSubMap(src map[string]any, tgt map[string]any, key string) {
	srcSub, ok := src[key].(map[string]any)
	if !ok {
		return
	}
	tgtSub, _ := tgt[key].(map[string]any)
	if tgtSub == nil {
		tgtSub = map[string]any{}
		tgt[key] = tgtSub
	}
	for _, name := range sortedKeys(srcSub) {
		if _, exists := tgtSub[name]; !exists {
			tgtSub[name] = srcSub[name]
		}
	}
}

func resolvePathList(guideEntity map[string]any, def map[string]any) []map[string]any {
	var pathsDesc []map[string]any

	paths, _ := guideEntity["path"].(map[string]any)
	defPaths, _ := def["paths"].(map[string]any)

	for _, orig := range sortedKeys(paths) {
		gpath := paths[orig]
		gpathMap, _ := gpath.(map[string]any)
		if gpathMap == nil {
			continue
		}

		// Path-level opt-out (see the entity-level note above).
		if !guideActive(gpathMap) {
			continue
		}

		rename := map[string]any{}
		paramRename := map[string]any{}
		if r, ok := gpathMap["rename"].(map[string]any); ok {
			rename = r
			if pr, ok := r["param"].(map[string]any); ok {
				paramRename = pr
			}
		}

		var segments []map[string]any
		for _, part := range splitPath(orig) {
			if len(part) < 2 || part[0] != '{' || part[len(part)-1] != '}' {
				segments = append(segments, map[string]any{"lit": nameLitParams(part, paramRename)})
				continue
			}
			raw := part[1 : len(part)-1]
			if raw == "" || strings.ContainsAny(raw, "{}") {
				segments = append(segments, map[string]any{"lit": nameLitParams(part, paramRename)})
				continue
			}
			name := raw
			if newName, ok := paramRename[raw]; ok {
				if newStr, ok := newName.(string); ok && newStr != "" {
					name = newStr
				} else if rp, ok := newName.(map[string]any); ok {
					if t, ok := rp["target"].(string); ok && t != "" {
						name = t
					}
				}
			}
			segments = append(segments, map[string]any{"var": name})
		}
		if segments == nil {
			segments = []map[string]any{}
		}

		op := map[string]any{}
		if o, ok := gpathMap["op"].(map[string]any); ok {
			op = o
		}

		pathDef := map[string]any{}
		if defPaths != nil {
			if pd, ok := defPaths[orig].(map[string]any); ok {
				pathDef = pd
			}
		}

		pathdesc := map[string]any{
			"orig":     orig,
			"segments": segments,
			"rename":   rename,
			"method":   "",
			"op":       op,
			"action":   activeActions(gpathMap["action"]),
			"def":      pathDef,
		}

		pathsDesc = append(pathsDesc, pathdesc)
	}

	return pathsDesc
}

var litParamRE = regexp.MustCompile(`\{([^{}]+)\}`)

// The runtimes fill a literal's placeholders by their parameters' model names.
func nameLitParams(lit string, renames map[string]any) string {
	return litParamRE.ReplaceAllStringFunc(lit, func(placeholder string) string {
		name := ParamName(placeholder[1:len(placeholder)-1], renames)
		if name == "" {
			return placeholder
		}
		return "{" + name + "}"
	})
}

func splitPath(path string) []string {
	var parts []string
	for _, p := range splitAndFilter(path, "/") {
		parts = append(parts, p)
	}
	return parts
}

func splitAndFilter(s, sep string) []string {
	var result []string
	for _, p := range splitStr(s, sep) {
		if p != "" {
			result = append(result, p)
		}
	}
	return result
}

func splitStr(s, sep string) []string {
	return filterEmpty(split(s, sep))
}

func split(s, sep string) []string {
	parts := make([]string, 0)
	idx := 0
	for {
		i := indexOf(s[idx:], sep)
		if i < 0 {
			parts = append(parts, s[idx:])
			break
		}
		parts = append(parts, s[idx:idx+i])
		idx += i + len(sep)
	}
	return parts
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}

func filterEmpty(ss []string) []string {
	var out []string
	for _, s := range ss {
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}
