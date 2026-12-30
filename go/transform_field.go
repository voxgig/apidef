/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

// FieldTransform extracts and infers entity fields from operations.
func FieldTransform(ctx *ApiDefContext) (*TransformResult, error) {
	kit := getKit(ctx)
	def := ctx.Def
	entityMap := kit["entity"].(map[string]any)

	msg := "field "
	opFieldPrecedence := []string{"load", "create", "update", "patch", "list"}
	namespace := CmpNamespace(def)

	for _, entname := range sortedKeys(entityMap) {
		ment := entityMap[entname]
		mentMap, _ := ment.(map[string]any)
		if mentMap == nil {
			continue
		}

		fields, _ := mentMap["fields"].(map[string]any)
		if fields == nil {
			fields = map[string]any{}
		}
		opMap, _ := mentMap["op"].(map[string]any)
		wires := map[string]map[string]bool{}
		said := []fieldDeclaration{}
		copies := []map[string]bool{}

		for _, opname := range opFieldPrecedence {
			mop, ok := opMap[opname].(map[string]any)
			if !ok || mop == nil {
				continue
			}
			points, _ := mop["points"].([]any)
			for _, pt := range points {
				mtarget, _ := pt.(map[string]any)
				if mtarget == nil {
					continue
				}
				media, _ := guideBodyMedia(ctx.Guide, entname, opname, safeStr(mtarget["m"]), safeStr(mtarget["o"]))
				fielddefs, held := pointFields(mtarget, def, namespace, opname, entname, media)
				if held != nil {
					copies = append(copies, held)
				}
				answered := map[string]bool{}
				for _, fielddef := range fielddefs {
					opfield := modelField(fielddef)
					n, _ := opfield["n"].(string)
					if wires[n] == nil {
						wires[n] = map[string]bool{}
					}
					wires[n][fmt.Sprint(fielddef["key$"])] = true
					addField(fields, opfield)
					said = append(said, declaration(opname, opfield, fielddef))
					if fielddef["sent$"] != true {
						answered[n] = true
					}
				}
				if len(answered) > 0 {
					mtarget["answer$"] = answered
				}
			}
		}

		// Mirrors ts/src/transform/field.ts: a remove's response is no record,
		// so its carrier is all it adds.
		if remove, ok := opMap["remove"].(map[string]any); ok {
			points, _ := remove["points"].([]any)
			for _, pt := range points {
				mtarget, _ := pt.(map[string]any)
				if mtarget == nil {
					continue
				}
				media, _ := guideBodyMedia(ctx.Guide, entname, "remove", safeStr(mtarget["m"]), safeStr(mtarget["o"]))
				if c := carrierOf(mtarget, def, media); c != nil {
					fielddef := carrierDef(c)
					opfield := modelField(fielddef)
					addField(fields, opfield)
					said = append(said, declaration("remove", opfield, fielddef))
				}
			}
		}

		settleRequired(fields, said, copies)

		for _, opname := range sortedKeys(opMap) {
			mop, _ := opMap[opname].(map[string]any)
			points, _ := mop["points"].([]any)
			for _, pt := range points {
				mtarget, _ := pt.(map[string]any)
				if mtarget == nil {
					continue
				}
				media, _ := guideBodyMedia(ctx.Guide, entname, opname, safeStr(mtarget["m"]), safeStr(mtarget["o"]))
				if br := bodyRequires(def, mtarget, media); br != nil {
					mtarget["br"] = br
				}
			}
		}

		for _, opname := range []string{"update", "patch"} {
			mop, _ := opMap[opname].(map[string]any)
			points, _ := mop["points"].([]any)
			for _, pt := range points {
				mtarget, _ := pt.(map[string]any)
				if mtarget == nil {
					continue
				}
				media, _ := guideBodyMedia(ctx.Guide, entname, opname, safeStr(mtarget["m"]), safeStr(mtarget["o"]))
				if texts := freeTexts(def, mtarget, media); texts != nil {
					mtarget["text$"] = texts
				}
			}
		}

		mentMap["fields"] = fields

		{
			var gent map[string]any
			if guide, ok := ctx.Guide["entity"].(map[string]any); ok && guide != nil {
				gent, _ = guide[entname].(map[string]any)
			}

			parts, sep := compositeId(mentMap, gent)
			singleKey := compositeIdSingle(mentMap, gent)

			idField, _ := fields["id"].(map[string]any)

			single := map[string]any{}
			if 1 >= len(parts) {
				var gid map[string]any
				if gent != nil {
					gid, _ = gent["id"].(map[string]any)
				}
				single = singleIdentity(mentMap, gid, ctx.Def, wires)
			}
			_, keyed := single["field"]

			// Mirrors ts/src/transform/field.ts: a key read from `_id` keeps
			// its underscore as the field's name, unless another property
			// shares the field.
			if keywire, ok := single["field"].(string); ok {
				keyname := fieldName(keywire)
				if moved, has := fields[keyname].(map[string]any); has && keyname != keywire {
					sole := true
					for w := range wires[keyname] {
						if w != keywire {
							sole = false
						}
					}
					if sole {
						copied := map[string]any{}
						for k, v := range moved {
							copied[k] = v
						}
						copied["n"] = keywire
						fields[keywire] = copied
						delete(fields, keyname)
					}
				}
			}

			syntheticId := func() {
				fields["id"] = map[string]any{
					"n":   "id",
					"h":   HumanTitle("id"),
					"t":   "`$STRING`",
					"r":   false,
					"syn": true,
				}
			}

			descriptor := func() {
				id := map[string]any{"name": "id", "field": "id"}
				if 1 < len(parts) {
					partsAny := make([]any, len(parts))
					for i, p := range parts {
						partsAny[i] = p
					}
					id["parts"] = partsAny
					id["sep"] = sep
					if from := compositeIdFrom(mentMap, gent, parts, ctx.Def); 0 < len(from) {
						id["from"] = from
					}
				}
				for _, k := range sortedKeys(single) {
					id[k] = single[k]
				}
				mentMap["id"] = id
			}

			// A COMPOSITE ENTITY NEED NOT EXPOSE AN `id`, and the field
			// goes in as well as the descriptor: github's repo response
			// carries `owner` and `name`, never `id`, and a descriptor
			// without a field makes the generated type disagree with the
			// generated test.
			if 1 < len(parts) && idField == nil {
				syntheticId()
			}

			// The guide disabled composite; the terminal parameter is the
			// key, and the entity needs the field to carry it for the same
			// reason the composite branch does.
			if idField == nil && "" != singleKey && 1 >= len(parts) && !keyed {
				syntheticId()
			}

			if idField != nil || 1 < len(parts) || "" != singleKey || keyed {
				descriptor()
			} else if addressedById(mentMap) {
				// ADDRESSABLE BY ID WITHOUT DECLARING ONE AS A FIELD — the
				// field as well as the descriptor, because an entity
				// addressed by id has one at runtime and a descriptor
				// without a field makes the generated type disagree with the
				// generated test.
				syntheticId()
				descriptor()
			} else {
				delete(mentMap, "id")
			}

			if 1 < len(parts) {

				if idField == nil {
					// Already pushed above where the descriptor was decided.
				} else if !strings.Contains(
					strings.ToUpper(fmt.Sprint(idField["t"])), "STRING") {
					apiname := "api"
					if model, ok := ctx.Model["name"].(string); ok && "" != model {
						apiname = model
					}
					keep := apiname + "_id"

					if !hasField(fields, keep) {
						// A DEEP COPY: the deletions below run on the
						// original, and a shallow one shares the `op` map, so
						// the preserved field would lose the very metadata it
						// exists to keep.
						moved := deepCopyMap(idField)
						moved["n"] = keep
						fields[keep] = moved

						alias, _ := mentMap["alias"].(map[string]any)
						if alias == nil {
							alias = map[string]any{}
							mentMap["alias"] = alias
						}
						aliasField, _ := alias["field"].(map[string]any)
						if aliasField == nil {
							aliasField = map[string]any{}
							alias["field"] = aliasField
						}
						aliasField[keep] = "id"

					}

					idField["t"] = "`$STRING`"
					delete(idField, "fo")
					if opOverrides, ok := idField["op"].(map[string]any); ok {
						for _, on := range sortedKeys(opOverrides) {
							if ov, ok := opOverrides[on].(map[string]any); ok {
								delete(ov, "type")
							}
						}
					}
				}
			}
		}

		for _, value := range fields {
			field := value.(map[string]any)
			field["h"] = HumanTitle(field["n"].(string))
		}

		msg += entname + " "
	}

	return &TransformResult{OK: true, Msg: msg}, nil
}

// hasField reports whether a field of that name is already present.
func hasField(fields map[string]any, name string) bool {
	_, exists := fields[name]
	return exists
}

// deepCopyMap copies a field map and its nested maps, so a later deletion on
// the original cannot reach the copy.
func deepCopyMap(in map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range in {
		if nested, ok := v.(map[string]any); ok {
			out[k] = deepCopyMap(nested)
		} else {
			out[k] = v
		}
	}
	return out
}

const IdSep = "/"

// IdOps are the ops that address ONE record, most authoritative first. Only a
// tie-break: identityParams compares candidates from all of them.
var IdOps = []string{"load", "update", "patch", "remove"}

func singleKeyOf(mentMap map[string]any, parts []string) string {
	if 0 == len(parts) {
		return ""
	}

	name, _ := mentMap["name"].(string)

	for _, p := range parts {
		if "id" == p {
			return p
		}
	}
	for _, p := range parts {
		if name+"_id" == p {
			return p
		}
	}
	for _, p := range parts {
		if strings.HasSuffix(p, "_id") {
			return p
		}
	}

	return parts[len(parts)-1]
}

func addressedById(mentMap map[string]any) bool {
	opMap, _ := mentMap["op"].(map[string]any)

	for _, opname := range sortedKeys(opMap) {
		mop, _ := opMap[opname].(map[string]any)
		if mop == nil {
			continue
		}
		points, _ := mop["points"].([]any)
		for _, pt := range points {
			ptMap, _ := pt.(map[string]any)
			if ptMap == nil {
				continue
			}
			args, _ := ptMap["g"].(map[string]any)
			if args == nil {
				continue
			}
			for _, p := range argsParamList(args["params"]) {
				if n, _ := p["n"].(string); "id" == n {
					return true
				}
			}
		}
	}

	return false
}

// argsParamList reads a point's `args.params` in either shape the pipeline
// produces: a name-keyed map, or a list.
func argsParamList(raw any) []map[string]any {
	var out []map[string]any

	switch v := raw.(type) {
	case map[string]any:
		for _, k := range sortedKeys(v) {
			if p, ok := v[k].(map[string]any); ok {
				out = append(out, p)
			}
		}
	case []any:
		for _, e := range v {
			if p, ok := e.(map[string]any); ok {
				out = append(out, p)
			}
		}
	}

	return out
}

// compositeIdSingle is compositeId's other answer: the ONE key a
// `composite: false` correction leaves in place. TS returns it as
// `{ single }` from the same function; Go keeps the signatures separate
// because a Go caller cannot destructure.
func compositeIdSingle(mentMap map[string]any, gent map[string]any) string {
	var gid map[string]any
	if gent != nil {
		gid, _ = gent["id"].(map[string]any)
	}
	if gid == nil {
		return ""
	}
	if c, ok := gid["composite"].(bool); ok && !c {
		return singleKeyOf(mentMap, identityParams(mentMap))
	}

	return ""
}

func compositeId(mentMap map[string]any, gent map[string]any) ([]string, string) {
	var gid map[string]any
	if gent != nil {
		gid, _ = gent["id"].(map[string]any)
	}

	sep := IdSep
	if gid != nil {
		if s, ok := gid["sep"].(string); ok && "" != s {
			sep = s
		}
	}

	if gid != nil {
		// `composite: false` turns the inference off. A boolean rather than an
		// empty `parts`, because aontu resolves an empty list to nothing.
		if c, ok := gid["composite"].(bool); ok && !c {
			return nil, sep
		}
		if raw, has := gid["parts"]; has && raw != nil {
			given := []string{}
			if list, ok := raw.([]any); ok {
				for _, p := range list {
					if ps, ok := p.(string); ok && "" != ps {
						given = append(given, ps)
					}
				}
			}
			if 1 < len(given) {
				return given, sep
			}
			return nil, sep
		}
	}

	return identityParams(mentMap), sep
}

func compositeIdFrom(
	mentMap map[string]any, gent map[string]any,
	parts []string, def map[string]any,
) map[string]any {
	derived := identityFrom(mentMap, parts, def)

	var stated map[string]any
	if gent != nil {
		if gid, ok := gent["id"].(map[string]any); ok && gid != nil {
			stated, _ = gid["from"].(map[string]any)
		}
	}

	out := map[string]any{}
	for _, part := range parts {
		if say, ok := stated[part].(string); ok && "" != say {
			out[part] = say
			continue
		}
		if use, ok := derived[part]; ok {
			out[part] = use
		}
	}

	return out
}

// singleIdentity mirrors ts/src/transform/field.ts: where a single-part
// identity lives in the record. A field name becomes the descriptor's `field`;
// a dotted path cannot, so it stays a `from`. A field counts only at the top
// of the records itemRecords reads.
func singleIdentity(
	mentMap map[string]any, gid map[string]any, def map[string]any,
	wires map[string]map[string]bool,
) map[string]any {
	if from, ok := gid["from"].(map[string]any); ok && from != nil {
		if say, ok := from["id"]; ok && say != nil && "" != fmt.Sprint(say) {
			where := fmt.Sprint(say)
			if strings.Contains(where, ".") {
				return map[string]any{"from": map[string]any{"id": where}}
			}
			return map[string]any{"field": where}
		}
	}

	parts := identityParams(mentMap)
	wire := itemWireNames(mentMap)
	if 1 != len(parts) || "id" != parts[0] || 1 != len(wire) || "" == wire[0] {
		return map[string]any{}
	}

	records := itemRecords(mentMap, def)
	fields, _ := mentMap["fields"].(map[string]any)
	carries := func(key string) bool {
		field, _ := fields[fieldName(key)].(map[string]any)
		if !identityScalar(field) {
			return false
		}
		for _, props := range records {
			if scalarSchema(resolveRef(props[key], def)) {
				return true
			}
		}
		return false
	}

	if "id" != wire[0] && carries(wire[0]) {
		return map[string]any{"field": fieldName(wire[0])}
	}

	// A record keyed by no field the path names, and holding no `id`, is keyed
	// by the one identifier it declares, when the path's parameter is one too.
	var declared []string
	if !carries("id") && identifierParam.MatchString(wire[0]) {
		name, _ := mentMap["name"].(string)
		for _, key := range identityKeys(name) {
			if !carries(key) {
				continue
			}
			sole := true
			for w := range wires[fieldName(key)] {
				if w != key {
					sole = false
				}
			}
			if sole {
				declared = append(declared, key)
			}
		}
	}
	if 1 == len(declared) {
		return map[string]any{"field": declared[0]}
	}

	return map[string]any{}
}

var identifierParam = regexp.MustCompile(`(^|[_-])[iI][dD]$|[a-z0-9](Id|ID)$`)

var identitySnakePart = regexp.MustCompile(`_([a-z0-9])`)

// identityKeys mirrors ts/src/transform/field.ts: the wire names a record
// conventionally keeps its own identifier under.
func identityKeys(entname string) []string {
	camel := identitySnakePart.ReplaceAllStringFunc(entname, func(m string) string {
		return strings.ToUpper(m[1:])
	})
	var keys []string
	seen := map[string]bool{}
	for _, key := range []string{"_id", entname + "_id", camel + "Id"} {
		if !seen[key] {
			seen[key] = true
			keys = append(keys, key)
		}
	}
	return keys
}

// itemWireNames lists the wire names of the `id` parameter on the routes that
// address one record by it, with "" for a route that takes other parameters
// too.
func itemWireNames(mentMap map[string]any) []string {
	opMap, _ := mentMap["op"].(map[string]any)
	var names []string
	seen := map[string]bool{}
	add := func(n string) {
		if !seen[n] {
			seen[n] = true
			names = append(names, n)
		}
	}

	for _, opname := range IdOps {
		mop, _ := opMap[opname].(map[string]any)
		if mop == nil {
			continue
		}
		points, _ := mop["points"].([]any)
		for _, pt := range points {
			ptMap, _ := pt.(map[string]any)
			if ptMap == nil {
				continue
			}
			if sel, ok := ptMap["q"].(map[string]any); ok && sel != nil {
				if _, has := sel["$action"]; has {
					continue
				}
			}
			run := trailingVars(ptMap)
			if 0 == len(run) || "id" != run[len(run)-1] {
				continue
			}
			vars := 0
			for _, seg := range pointSegmentMaps(ptMap) {
				if v, has := seg["var"]; has && v != nil {
					vars++
				}
			}
			if 1 != vars {
				add("")
				continue
			}
			wire, found := "", false
			if args, ok := ptMap["g"].(map[string]any); ok {
				for _, p := range argsParamList(args["params"]) {
					if n, _ := p["n"].(string); "id" == n {
						if o, ok := p["or"]; ok && o != nil {
							wire, found = fmt.Sprint(o), true
						}
						break
					}
				}
			}
			if !found {
				if rename, ok := ptMap["r"].(map[string]any); ok {
					param, _ := rename["param"].(map[string]any)
					for _, orig := range sortedKeys(param) {
						if to, _ := param[orig].(string); "id" == to {
							wire, found = orig, true
							break
						}
					}
				}
			}
			if !found {
				wire = "id"
			}
			add(wire)
		}
	}

	return names
}

func scalarSchema(p map[string]any) bool {
	if p == nil {
		return false
	}
	t := fmt.Sprint(p["type"])
	if "object" == t || "array" == t {
		return false
	}
	return p["properties"] == nil && p["items"] == nil
}

func identityScalar(f map[string]any) bool {
	t := strings.ToUpper(fmt.Sprint(f["t"]))
	return (strings.Contains(t, "STRING") || strings.Contains(t, "INTEGER") ||
		strings.Contains(t, "NUMBER")) &&
		!strings.Contains(t, "OBJECT") && !strings.Contains(t, "ARRAY") &&
		!strings.Contains(t, "MAP") && !strings.Contains(t, "LIST")
}

// pointSegmentMaps reads a point's path segments, accepting both shapes the
// pipeline produces: []map[string]any from OperationTransform, and []any from
// the guide-derived descriptors.
func pointSegmentMaps(point map[string]any) []map[string]any {
	if typed, ok := point["s"].([]map[string]any); ok {
		return typed
	}

	loose, _ := point["s"].([]any)
	out := make([]map[string]any, 0, len(loose))
	for _, seg := range loose {
		if segMap, _ := seg.(map[string]any); segMap != nil {
			out = append(out, segMap)
		}
	}
	return out
}

func scalarFieldType(f map[string]any) bool {
	t := strings.ToUpper(fmt.Sprint(f["type"]))
	return !strings.Contains(t, "OBJECT") && !strings.Contains(t, "ARRAY") &&
		!strings.Contains(t, "MAP") && !strings.Contains(t, "LIST")
}

func identityParams(mentMap map[string]any) []string {
	opMap, _ := mentMap["op"].(map[string]any)
	if opMap == nil {
		return nil
	}

	type cand struct {
		run   []string
		scope int
		own   bool
		order int
	}

	entname, _ := mentMap["name"].(string)

	var cands []cand

	for order, opname := range IdOps {
		mop, ok := opMap[opname].(map[string]any)
		if !ok || mop == nil {
			continue
		}

		allPoints, _ := mop["points"].([]any)

		for _, pt := range allPoints {
			ptMap, _ := pt.(map[string]any)
			if ptMap == nil {
				continue
			}
			// Action points are verbs dispatched by `$action`, not addresses.
			if sel, ok := ptMap["q"].(map[string]any); ok && sel != nil {
				if _, has := sel["$action"]; has {
					continue
				}
			}

			run := trailingVars(ptMap)
			if 0 == len(run) {
				continue
			}

			segs := pointSegmentMaps(ptMap)
			last := run[len(run)-1]

			cands = append(cands, cand{
				run: run,
				// Segments BEFORE the run: how much parent scope the route
				// needs.
				scope: len(segs) - len(run),
				own:   "id" == last || entname+"_id" == last,
				order: order,
			})
		}
	}

	var best *cand
	for i := range cands {
		c := cands[i]
		if best == nil {
			best = &cands[i]
			continue
		}
		if c.scope != best.scope {
			if c.scope < best.scope {
				best = &cands[i]
			}
			continue
		}
		if c.own != best.own {
			if c.own {
				best = &cands[i]
			}
			continue
		}
		if len(c.run) != len(best.run) {
			if len(best.run) < len(c.run) {
				best = &cands[i]
			}
			continue
		}
		if c.order < best.order {
			best = &cands[i]
		}
	}

	if best == nil {
		return nil
	}

	return best.run
}

func trailingVars(ptMap map[string]any) []string {
	segs := pointSegmentMaps(ptMap)
	var run []string

	for i := len(segs) - 1; 0 <= i; i-- {
		v, has := segs[i]["var"]
		if !has || v == nil {
			break
		}
		run = append([]string{fmt.Sprint(v)}, run...)
	}

	return run
}

// addField adds an operation's field, or merges the facts it states into the
// field of that name. Mirrors addField and mergeField in
// ts/src/transform/field.ts.
func addField(fields map[string]any, opfield map[string]any) {
	name, _ := opfield["n"].(string)
	if existing, exists := fields[name].(map[string]any); !exists {
		fields[name] = opfield
	} else {
		// Field identity is first-writer-wins, but a
		// DESCRIPTION is not part of identity: the op that
		// first names a field is often not the one that
		// documents it. First non-empty wins.
		if _, has := existing["sh"]; !has {
			if short, ok := opfield["sh"]; ok {
				existing["sh"] = short
			}
		}
		// A property declaring the field makes it the record's own.
		if syn, _ := opfield["syn"].(bool); !syn {
			delete(existing, "syn")
		}
		for _, flag := range []string{
			"ro", "wo", "de",
		} {
			if _, has := existing[flag]; !has {
				if v, ok := opfield[flag]; ok {
					existing[flag] = v
				}
			}
		}
		// A format describes its own type, so another type's format would mislabel the field.
		if _, has := existing["fo"]; !has {
			if v, ok := opfield["fo"]; ok && sameType(ownType(existing["t"]), ownType(opfield["t"])) {
				existing["fo"] = v
			}
		}
	}
}

type fieldDeclaration struct {
	op     string
	n      string
	req    bool
	t      any
	sent   bool
	answer bool
}

func declaration(opname string, opfield map[string]any, fielddef map[string]any) fieldDeclaration {
	n, _ := opfield["n"].(string)
	req, _ := opfield["r"].(bool)
	sent, _ := fielddef["sent$"].(bool)
	answer, _ := fielddef["ans$"].(bool)
	return fieldDeclaration{op: opname, n: n, req: req, t: opfield["t"], sent: sent, answer: answer}
}

// bodyRequires mirrors ts/src/transform/field.ts: the names of `bf` a point's
// own body requires, each only where every property read as that name is
// required; false for none, nil for a point without such names.
func bodyRequires(def map[string]any, mtarget map[string]any, media string) any {
	bf, ok := mtarget["bf"].([]any)
	if !ok {
		return nil
	}
	required := map[string]bool{}
	say := func(name string, req bool) {
		have, seen := required[name]
		required[name] = req && (have || !seen)
	}
	for _, fd := range composedFields(requestFieldSchema(def, mtarget, media)) {
		if fd["readOnly"] != true {
			say(fieldName(fmt.Sprint(fd["key$"])), fd["required"] == true)
		}
	}
	if c := arrayCarrier(def, mtarget, media); c != nil {
		say(fieldName(c.name), c.required)
	}
	out := []any{}
	for _, name := range bf {
		if required[fmt.Sprint(name)] {
			out = append(out, name)
		}
	}
	if 0 == len(out) {
		return false
	}
	return out
}

// freeTexts mirrors ts/src/transform/field.ts: the fields of a point's body
// that take any text, with no enum, format or pattern, each with how long the
// text may be; nil where the definition doesn't say what the body holds.
func freeTexts(def map[string]any, mtarget map[string]any, media string) map[string]int {
	sent := composedFields(requestFieldSchema(def, mtarget, media))
	_, listed := mtarget["bf"].([]any)
	rb, _ := mtarget["rb"].(map[string]any)
	if len(sent) == 0 && !listed && mtarget["nb"] != true && rb["kind"] != "raw" {
		return nil
	}
	texts := map[string]int{}
	for _, fd := range sent {
		if takesText(modelField(fd)["t"]) && fd["readOnly"] != true &&
			fd["enum"] == nil && fd["const"] == nil && fd["format"] == nil && fd["pattern"] == nil {
			longest, bound := boundOf(fd["maxLength"])
			if !bound {
				longest = math.MaxInt
			}
			texts[fieldName(fmt.Sprint(fd["key$"]))] = longest
		}
	}
	return texts
}

// takesText tells whether a field of this type takes a text.
func takesText(ftype any) bool {
	members := []any{ftype}
	if union, _ := ftype.([]any); len(union) > 1 {
		members, _ = union[1].([]any)
	}
	for _, member := range members {
		if member == validCanon["string"] || member == validCanon["any"] {
			return true
		}
	}
	return false
}

// settleRequired mirrors ts/src/transform/field.ts: required only where every
// copy of the record requires it, and by an operation only where all its
// declarations do, with what an operation declares otherwise kept for it and
// typed as a declaration saying so. What a request sends keeps its own type.
func settleRequired(fields map[string]any, said []fieldDeclaration, copies []map[string]bool) {
	if len(copies) > 0 {
		for _, name := range sortedKeys(fields) {
			field, _ := fields[name].(map[string]any)
			if field == nil {
				continue
			}
			n, _ := field["n"].(string)
			required := true
			for _, held := range copies {
				if !held[n] {
					required = false
					break
				}
			}
			field["r"] = required
		}
	}
	opreq := map[string]bool{}
	key := func(decl fieldDeclaration) string { return decl.op + " " + decl.n }
	for _, decl := range said {
		if !decl.answer {
			held, seen := opreq[key(decl)]
			opreq[key(decl)] = (!seen || held) && decl.req
		}
	}
	for _, decl := range said {
		field, _ := fields[decl.n].(map[string]any)
		if field == nil || decl.answer {
			continue
		}
		req, _ := field["r"].(bool)
		opr := opreq[key(decl)]
		if (opr != req && opr == decl.req) || (decl.sent && !sameType(decl.t, field["t"])) {
			opOverrides, _ := field["op"].(map[string]any)
			if opOverrides == nil {
				opOverrides = map[string]any{}
				field["op"] = opOverrides
			}
			opOverrides[decl.op] = map[string]any{
				"req":  opr,
				"type": decl.t,
			}
		}
	}
}

// ownType is the type beside a nullable union's `$NULL`, else the type itself.
func ownType(t any) any {
	if own, ok := nonNullType(t); ok {
		return own
	}
	return t
}

func resolveOpFields(mtarget map[string]any, def map[string]any, opname string, entname string, media string) []map[string]any {
	var mfields []map[string]any
	fielddefs, _ := pointFields(mtarget, def, CmpNamespace(def), opname, entname, media)
	for _, fielddef := range fielddefs {
		mfields = append(mfields, modelField(fielddef))
	}
	return mfields
}

// routeFieldNames mirrors ts/src/transform/field.ts: the names of the fields a
// route gives its entity, read as for a route without an action, where its
// response transform reads, and without the carrier its own request transform
// names.
func routeFieldNames(mtarget map[string]any, def map[string]any, opname string, entname string, media string) []string {
	tr, _ := mtarget["t"].(map[string]any)
	route := map[string]any{"k": mtarget["k"], "m": mtarget["m"], "o": mtarget["o"], "q": map[string]any{},
		"t": map[string]any{"res": tr["res"]}}
	names := []string{}
	for _, mfield := range resolveOpFields(route, def, opname, entname, media) {
		name, _ := mfield["n"].(string)
		names = append(names, name)
	}
	return names
}

func modelField(fielddef map[string]any) map[string]any {
	name := fieldName(fielddef["key$"].(string))
	ftype := nullableType(fielddef)
	mfield := map[string]any{
		"n":  name,
		"h":  HumanTitle(name),
		"t":  InferFieldType(name, Validator(ftype)),
		"r":  fielddef["required"] == true,
		"a":  true,
		"op": map[string]any{},
	}
	if fdesc, ok := fielddef["description"].(string); ok {
		if trimmed := FirstSentence(fdesc); trimmed != "" {
			mfield["sh"] = trimmed
		}
	}

	for flag, attr := range map[string]string{"readOnly": "ro", "writeOnly": "wo", "deprecated": "de"} {
		if b, ok := fielddef[flag].(bool); ok && b {
			mfield[attr] = true
		}
	}

	// `format` is an open vocabulary — OpenAPI defines a handful and lets
	// a spec coin its own — so it is carried as the string it is rather
	// than interpreted here.
	if ffmt, ok := fielddef["format"].(string); ok {
		if trimmed := jsTrim(ffmt); trimmed != "" {
			mfield["fo"] = trimmed
		}
	}
	if mfield["fo"] == nil && isFileType(fielddef["type"]) {
		mfield["fo"] = "binary"
	}

	// Record an untagged union under this field. The field is already
	// typed openly because there is nothing to narrow it to; this says
	// WHY, so the generated docs can explain the open type instead of
	// leaving it looking like a modelling failure.
	if union := ScanUntaggedUnion(fielddef); union != nil {
		mfield["union"] = map[string]any{
			"count":    union.Count,
			"branches": union.Branches,
			"depth":    union.Depth,
		}
	}

	if syn, _ := fielddef["syn$"].(bool); syn {
		mfield["syn"] = true
	}
	return mfield
}

// namesEntity mirrors namesEntity in ts/src/transform/field.ts.
func namesEntity(schema any, entname string, namespace string) bool {
	m, _ := schema.(map[string]any)
	if m == nil {
		return false
	}

	xref, _ := m["x-ref"].(string)
	if xref == "" {
		return false
	}

	cmp := xref
	if i := strings.LastIndex(xref, "/"); i >= 0 {
		cmp = xref[i+1:]
	}

	name := CanonizeCmpName(cmp)
	return name == entname || StripNamespace(name, namespace) == entname
}

// pointFields mirrors ts/src/transform/field.ts: a point's field declarations,
// and what its copy of the record requires.
func pointFields(mtarget map[string]any, def map[string]any, namespace string, opname string, entname string, media string) ([]map[string]any, map[string]bool) {
	var fielddefs []map[string]any
	var record []map[string]any

	// A verb, rather than an address: see the call site in FieldTransform.
	isAction := false
	if sel, ok := mtarget["q"].(map[string]any); ok && sel != nil {
		_, isAction = sel["$action"]
	}
	defPaths, _ := def["paths"].(map[string]any)
	orig, _ := mtarget["o"].(string)
	method, _ := mtarget["m"].(string)

	pathdef, _ := defPaths[orig].(map[string]any)
	if pathdef == nil {
		return fielddefs, nil
	}

	methodLower := toLower(method)
	opdef, _ := pathdef[methodLower].(map[string]any)
	if opdef == nil {
		return fielddefs, nil
	}

	responses, _ := opdef["responses"].(map[string]any)
	requestBody, _ := opdef["requestBody"].(map[string]any)

	var fieldSets any

	// The response property the schema was read through, so an example is too.
	envelope := ""

	fromAccepted := false

	if responses != nil {
		fieldSets = fieldResponseSchema(responses)
		// Mirrors ts/src/transform/field.ts: answered only by an Accepted
		// response, the record is read there, but the answer is no copy.
		if fieldSets == nil && answersOnlyAccepted(responses) {
			fieldSets = responseSchemaOf(responses["202"])
			fromAccepted = fieldSets != nil
		}
		if fieldSets == nil && methodLower == "put" && opname != "list" {
			fieldSets = responseSchemaOf(responses["201"])
		}
		tr, _ := mtarget["t"].(map[string]any)
		fieldSets, envelope = transformPlace(fieldSets, tr["res"])
	}

	if isAction && !namesEntity(fieldSets, entname, namespace) {
		return fielddefs, nil
	}

	// A QUERY (RFC 10008) request body, and a list's, is a filter, not the
	// entity shape, so their fields come from the response alone. An
	// action's body is likewise the verb's arguments and never the record.
	reqSchema := requestFieldSchema(def, mtarget, media)
	if (requestBody != nil || reqSchema != nil) && methodLower != "query" && opname != "list" && !isAction {
		// Mirrors ts/src/transform/field.ts: what the call sends is required,
		// and typed, where the request says so, so the response's declaration
		// of a property the request also declares is marked.
		sent := composedFields(reqSchema)
		declared := map[string]bool{}
		for _, fd := range sent {
			fd["sent$"] = true
			declared[fmt.Sprint(fd["key$"])] = true
		}
		record = composedFields(fieldSets)
		for _, fd := range record {
			if declared[fmt.Sprint(fd["key$"])] {
				fd["ans$"] = true
			}
			fielddefs = append(fielddefs, fd)
		}
		fielddefs = append(fielddefs, sent...)
	} else if fieldSets != nil {
		extractFieldsTopLevel(fieldSets, &record)
		fielddefs = append(fielddefs, record...)
	}

	// Fallback: infer from examples
	if len(fielddefs) == 0 {
		exampleFields := inferFieldsFromExamples(opdef, envelope)
		fielddefs = append(fielddefs, exampleFields...)
	}

	// Mirrors ts/src/transform/field.ts: an array body is sent from one field
	// of the request data, and has no properties of its own to contribute.
	if c := carrierOf(mtarget, def, media); c != nil {
		fielddefs = append(fielddefs, carrierDef(c))
	}

	if fromAccepted {
		return fielddefs, nil
	}
	return fielddefs, copyOf(record)
}

// copyOf mirrors ts/src/transform/field.ts: the names a record requires, or
// nil for a record that declares no field.
func copyOf(record []map[string]any) map[string]bool {
	if len(record) == 0 {
		return nil
	}
	required := map[string]bool{}
	for _, fd := range record {
		if fd["required"] == true {
			required[fieldName(fmt.Sprint(fd["key$"]))] = true
		}
	}
	return required
}

// fieldResponseSchema mirrors ts/src/transform/field.ts: the 200 answer, else
// the 201, else a range.
func fieldResponseSchema(responses map[string]any) any {
	for _, code := range []string{"200", "201"} {
		if resdef, ok := responses[code]; ok && resdef != nil {
			return responseSchemaOf(resdef)
		}
	}
	return responseSchemaOf(RangeResponse(responses))
}

// answersOnlyAccepted mirrors ts/src/transform/field.ts.
func answersOnlyAccepted(responses map[string]any) bool {
	return responses["200"] == nil && responses["201"] == nil && responses["202"] != nil
}

func responseSchemaOf(resdef any) any {
	rd, _ := resdef.(map[string]any)
	if schema := ResponseSchema(rd); schema != nil {
		return schema
	}
	return nil
}

// transformPlace mirrors ts/src/transform/field.ts: the record where the
// response transform reads, in an item envelope under its key; an array there
// holds records as its items.
func transformPlace(schema any, res any) (any, string) {
	keys := bodyKeys(res)
	record := throughNull(schema)
	for _, key := range keys {
		record = throughNull(mergedProperties(record)[key])
	}
	if islist, known := propIsList(record); islist && known {
		if items := record.(map[string]any)["items"]; items != nil {
			record = throughNull(items)
		}
	}
	if itemkey := itemEnvelopeOf(res); itemkey != "" {
		if inner := throughNull(mergedProperties(record)[itemkey]); inner != nil {
			record = inner
		}
	}
	return record, strings.Join(keys, ".")
}

// nullableBranch mirrors ts/src/transform/field.ts: the one branch of a oneOf
// or anyOf whose other branches pass only null.
func nullableBranch(schema any) any {
	m, _ := schema.(map[string]any)
	for _, key := range []string{"oneOf", "anyOf"} {
		if branches := liveBranches(m[key]); len(branches) == 1 {
			return branches[0]
		}
	}
	return nil
}

// recordBranches mirrors ts/src/transform/field.ts: the branches of a oneOf or
// anyOf of several objects, beside any null.
func recordBranches(schema any) []any {
	m, _ := schema.(map[string]any)
	for _, key := range []string{"oneOf", "anyOf"} {
		branches := liveBranches(m[key])
		if len(branches) < 2 {
			continue
		}
		objects := true
		for _, branch := range branches {
			objects = objects && isObjectSchema(branch)
		}
		if objects {
			return branches
		}
	}
	return nil
}

func liveBranches(one any) []any {
	list, _ := one.([]any)
	var out []any
	for _, branch := range list {
		if !nullOnly(branch) {
			out = append(out, branch)
		}
	}
	return out
}

// throughNull mirrors ts/src/transform/field.ts: a schema that holds nothing
// but such a union reads as its branch.
func throughNull(schema any) any {
	seen := map[string]bool{}
	node := schema
	for {
		m, ok := node.(map[string]any)
		if !ok || m == nil {
			return node
		}
		id := fmt.Sprintf("%p", m)
		if seen[id] || m["properties"] != nil || m["allOf"] != nil || m["items"] != nil {
			return node
		}
		seen[id] = true
		branch := nullableBranch(m)
		if branch == nil {
			return node
		}
		node = branch
	}
}

var bodyPathRE = regexp.MustCompile("^`body((?:\\.[^`.]+)*)`$")

// bodyKeys mirrors ts/src/transform/field.ts: the keys a `body.<path>`
// reference reads; none for any other transform.
func bodyKeys(res any) []string {
	text, _ := res.(string)
	m := bodyPathRE.FindStringSubmatch(text)
	if m == nil || m[1] == "" {
		return nil
	}
	return strings.Split(m[1], ".")[1:]
}

// carrierOf mirrors ts/src/transform/field.ts: an action's request fields are
// its own, so it declares no carrier.
func carrierOf(mtarget map[string]any, def map[string]any, media string) *arrayCarrierInfo {
	if sel, ok := mtarget["q"].(map[string]any); ok {
		if _, isAction := sel["$action"]; isAction {
			return nil
		}
	}
	if mtarget["k"] == "graphql" {
		return nil
	}
	return arrayCarrier(def, mtarget, media)
}

// carrierDef mirrors ts/src/transform/field.ts: optional and synthetic, as the
// record never holds it.
func carrierDef(c *arrayCarrierInfo) map[string]any {
	fd := map[string]any{"key$": c.name, "type": c.typ, "syn$": true, "sent$": true}
	if c.description != "" {
		fd["description"] = c.description
	}
	return fd
}

func extractFieldsTopLevel(fieldSets any, fielddefs *[]map[string]any) {
	switch fs := fieldSets.(type) {
	case map[string]any:
		_, composed := fs["allOf"].([]any)
		if _, ok := fs["properties"].(map[string]any); ok || composed || recordBranches(fs) != nil {
			extractFields(fs, fielddefs)
			return
		}
		for _, k := range sortedKeys(fs) {
			val := fs[k]
			if vm, ok := val.(map[string]any); ok {
				vm["key$"] = k
			}
			extractFields(val, fielddefs)
		}
	case []any:
		for _, item := range fs {
			extractFields(item, fielddefs)
		}
	}
}

// composedFields mirrors ts/src/transform/field.ts: the fields of a schema, its
// allOf members and the branch of a union beside null, which describe one
// object, and those of each object of a union. A property declared more than
// once is one field taking each fact from the first declaration that states it.
func composedFields(schema any) []map[string]any {
	return composedWithin(schema, nil)
}

func composedWithin(schema any, within []map[string]any) []map[string]any {
	self, _ := schema.(map[string]any)
	if holdsMap(within, self) {
		return nil
	}
	var parts []map[string]any
	var unions [][]any
	seen := map[string]bool{}
	var visit func(node any)
	visit = func(node any) {
		m, ok := node.(map[string]any)
		if !ok || m == nil {
			return
		}
		id := fmt.Sprintf("%p", m)
		if seen[id] {
			return
		}
		seen[id] = true
		parts = append(parts, m)
		if allOf, ok := m["allOf"].([]any); ok {
			for _, member := range allOf {
				visit(member)
			}
		}
		visit(nullableBranch(m))
		if records := recordBranches(m); records != nil {
			unions = append(unions, records)
		}
	}
	visit(schema)

	required := requiredNames(schema, nil)
	var names []string
	defs := map[string]map[string]any{}
	for _, part := range parts {
		props, _ := part["properties"].(map[string]any)
		for _, name := range sortedKeys(props) {
			fd, has := defs[name]
			if !has {
				fd = map[string]any{"key$": name}
				defs[name] = fd
				names = append(names, name)
			}
			pm, ok := props[name].(map[string]any)
			if !ok {
				continue
			}
			// Every key, as TypeScript keeps the whole schema: the union scan
			// reads oneOf and anyOf from the field def. Unasserted: a 3.1
			// nullable field's type is an ARRAY.
			for k, v := range fieldSchema(pm) {
				if !statesFact(k, fd[k]) && statesFact(k, v) {
					fd[k] = v
				}
			}
		}
	}
	for _, records := range unions {
		for _, decl := range unitedFields(records, append(within, self)) {
			name := fmt.Sprint(decl["key$"])
			fd, has := defs[name]
			if !has {
				fd = map[string]any{"key$": name}
				defs[name] = fd
				names = append(names, name)
			}
			for k, v := range decl {
				if !statesFact(k, fd[k]) && statesFact(k, v) {
					fd[k] = v
				}
			}
			if decl["required"] == true {
				required[name] = true
			}
		}
	}

	out := make([]map[string]any, 0, len(names))
	for _, name := range names {
		if required[name] {
			defs[name]["required"] = true
		}
		out = append(out, defs[name])
	}
	return out
}

// requiredNames mirrors ts/src/transform/field.ts: the names any part of a
// schema requires, and those every branch of a union does. A branch need not
// declare what it requires, for the schema around it may.
func requiredNames(schema any, seen map[string]bool) map[string]bool {
	out := map[string]bool{}
	m, _ := schema.(map[string]any)
	id := fmt.Sprintf("%p", m)
	if m == nil || seen[id] {
		return out
	}
	within := map[string]bool{id: true}
	for k := range seen {
		within[k] = true
	}

	own, _ := m["required"].([]any)
	for _, name := range own {
		if s, ok := name.(string); ok {
			out[s] = true
		}
	}
	parts, _ := m["allOf"].([]any)
	for _, part := range parts {
		for name := range requiredNames(part, within) {
			out[name] = true
		}
	}
	for _, key := range []string{"oneOf", "anyOf"} {
		count := map[string]int{}
		branches := liveBranches(m[key])
		for _, branch := range branches {
			for name := range requiredNames(branch, within) {
				count[name]++
			}
		}
		for name, n := range count {
			if n == len(branches) {
				out[name] = true
			}
		}
	}
	return out
}

// unitedFields mirrors ts/src/transform/field.ts: a field of any of several
// records, required only where each requires it, and typed as one of the types
// they declare.
func unitedFields(records []any, within []map[string]any) []map[string]any {
	fieldsets := make([][]map[string]any, len(records))
	var names []string
	listed := map[string]bool{}
	for i, record := range records {
		fieldsets[i] = composedWithin(record, within)
		for _, fd := range fieldsets[i] {
			if name := fmt.Sprint(fd["key$"]); !listed[name] {
				listed[name] = true
				names = append(names, name)
			}
		}
	}

	out := make([]map[string]any, 0, len(names))
	for _, name := range names {
		united := map[string]any{}
		every, known := true, true
		var types []any
		for _, fields := range fieldsets {
			var decl map[string]any
			for _, fd := range fields {
				if fmt.Sprint(fd["key$"]) == name {
					decl = fd
					break
				}
			}
			if decl == nil {
				every = false
				continue
			}
			every = every && decl["required"] == true
			for k, v := range decl {
				if !statesFact(k, united[k]) && statesFact(k, v) {
					united[k] = v
				}
			}
			if typ := nullableType(decl); typ == nil {
				known = false
			} else {
				for _, t := range typeList(typ) {
					types = appendType(types, t)
				}
			}
		}
		delete(united, "required")
		delete(united, "nullable")
		if !known {
			delete(united, "type")
		} else if len(types) == 1 {
			united["type"] = types[0]
		} else {
			united["type"] = types
		}
		own := 0
		for _, t := range typeList(united["type"]) {
			if t != "null" {
				own++
			}
		}
		if own != 1 {
			delete(united, "format")
		}
		if every {
			united["required"] = true
		}
		out = append(out, united)
	}
	return out
}

// appendType adds a type once, as a JavaScript Set does.
func appendType(types []any, t any) []any {
	switch t.(type) {
	case string, float64, bool, nil:
		for _, have := range types {
			if have == t {
				return types
			}
		}
	}
	return append(types, t)
}

func fieldSchema(property map[string]any) map[string]any {
	members, composed := property["allOf"].([]any)
	if !composed {
		return property
	}
	collapsed := collapseScalarAllOf(property)
	if collapsed["allOf"] != nil {
		return property
	}
	nullable := true
	parts := []any{property}
	parts = append(parts, members...)
	for _, part := range parts {
		m, _ := part.(map[string]any)
		if m["type"] != nil && m["nullable"] != true && !schemaHasType(m, "null") {
			nullable = false
		}
	}
	var types []any
	for _, typ := range typeList(collapsed["type"]) {
		if nullable || typ != "null" {
			types = append(types, typ)
		}
	}
	collapsed["nullable"] = nullable
	if len(types) == 1 {
		collapsed["type"] = types[0]
	} else {
		collapsed["type"] = types
	}
	return collapsed
}

var annotationFlags = map[string]bool{"readOnly": true, "writeOnly": true, "deprecated": true}

// statesFact mirrors TypeScript: a blank string states nothing, and nor does a
// false annotation flag, so a later declaration may.
func statesFact(k string, v any) bool {
	if s, ok := v.(string); ok {
		return strings.TrimSpace(s) != ""
	}
	if b, ok := v.(bool); ok && !b && annotationFlags[k] {
		return false
	}
	return v != nil
}

func extractFields(fieldSet any, fielddefs *[]map[string]any) {
	*fielddefs = append(*fielddefs, composedFields(fieldSet)...)
}

func inferFieldsFromExamples(opdef map[string]any, envelope string) []map[string]any {
	example := findExampleObject(opdef, envelope)
	if example == nil {
		return nil
	}
	exMap, ok := example.(map[string]any)
	if !ok {
		return nil
	}

	var fielddefs []map[string]any
	for _, key := range sortedKeys(exMap) {
		value := exMap[key]
		fielddefs = append(fielddefs, map[string]any{
			"key$": key,
			"type": InferTypeFromValue(value),
		})
	}
	return fielddefs
}

func findExampleObject(opdef map[string]any, envelope string) any {
	responses, _ := opdef["responses"].(map[string]any)
	if responses == nil {
		return nil
	}

	var resdef map[string]any
	for _, code := range []string{"200", "201", "202"} {
		if rd := responses[code]; rd != nil {
			resdef, _ = rd.(map[string]any)
			break
		}
	}
	if resdef == nil {
		resdef = RangeResponse(responses)
	}
	if resdef == nil {
		return nil
	}

	// OpenAPI 3.x, then Swagger 2.0. Only an object or a list is an example
	// here; anything else is passed over for the next place to look.
	content, _ := resdef["content"].(map[string]any)
	appjson := JSONContent(content)
	if isExampleObject(appjson["example"]) {
		return unwrapExample(appjson["example"], envelope)
	}
	if examples, ok := appjson["examples"].(map[string]any); ok {
		for _, name := range exampleOrder(examples) {
			named, _ := examples[name].(map[string]any)
			if isExampleObject(named["value"]) {
				return unwrapExample(named["value"], envelope)
			}
		}
	}
	if schema, ok := appjson["schema"].(map[string]any); ok && isExampleObject(schema["example"]) {
		return unwrapExample(schema["example"], envelope)
	}

	if isExampleObject(resdef["example"]) {
		return unwrapExample(resdef["example"], envelope)
	}
	if examples, ok := resdef["examples"].(map[string]any); ok && isExampleObject(examples["application/json"]) {
		return unwrapExample(examples["application/json"], envelope)
	}
	if schema, ok := resdef["schema"].(map[string]any); ok && isExampleObject(schema["example"]) {
		return unwrapExample(schema["example"], envelope)
	}

	return nil
}

func isExampleObject(v any) bool {
	switch v.(type) {
	case map[string]any, []any:
		return true
	}
	return false
}

// exampleOrder returns the iteration order for an examples map: the order
// annotateExamplesOrder recorded when it was parsed, else alphabetical, with
// the annotation's own key left out.
func exampleOrder(examples map[string]any) []string {
	if raw, ok := examples[examplesOrderKey]; ok {
		switch o := raw.(type) {
		case []string:
			return o
		case []any:
			out := make([]string, 0, len(o))
			for _, v := range o {
				if s, ok := v.(string); ok {
					out = append(out, s)
				}
			}
			return out
		}
	}
	keys := sortedKeys(examples)
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		if k == examplesOrderKey {
			continue
		}
		out = append(out, k)
	}
	return out
}

// unwrapExample mirrors ts/src/transform/field.ts: through the envelope, then
// to a list's first item. An envelope the example lacks, or holds a scalar at,
// disagrees with it, so it is kept whole.
func unwrapExample(example any, envelope string) any {
	if envelope != "" {
		inner := example
		for _, key := range strings.Split(envelope, ".") {
			exMap, _ := inner.(map[string]any)
			inner = exMap[key]
		}
		switch found := inner.(type) {
		case map[string]any:
			if found != nil {
				example = found
			}
		case []any:
			if found != nil {
				example = found
			}
		}
	}
	if arr, ok := example.([]any); ok {
		if len(arr) > 0 {
			return arr[0]
		}
		return nil
	}
	return example
}

var NestedIdKeys = []string{"login", "slug", "name", "key", "id"}

func identityFrom(
	mentMap map[string]any, parts []string, def map[string]any,
) map[string]any {
	// THE RESPONSE SCHEMA IS THE AUTHORITY, not `fields`, which is merged
	// across load, create, update and list — so a part that exists only in a
	// REQUEST BODY appears there too, and recording it would claim a returned
	// record carries it.
	candidates := responseCandidates(mentMap, def)
	out := map[string]any{}

	for _, part := range parts {
		// THE WIRE NAME AS WELL AS THE MODEL NAME: identityParams reads the
		// RENAMED parameter off the path segments while a response keeps its
		// own casing.
		aliases := partAliases(mentMap, part)

		for _, props := range candidates {
			if found := resolvePart(mentMap, part, aliases, props, def); "" != found {
				out[part] = found
				break
			}
		}
	}

	return out
}

// partAliases lists every name a part might be carried under: the model's name
// for it, plus the original wire names of any path parameter renamed to it.
func partAliases(mentMap map[string]any, part string) []string {
	names := []string{part}
	seen := map[string]bool{part: true}

	add := func(n string) {
		if "" != n && !seen[n] {
			seen[n] = true
			names = append(names, n)
		}
	}

	opMap, _ := mentMap["op"].(map[string]any)
	for _, opname := range sortedKeys(opMap) {
		mop, _ := opMap[opname].(map[string]any)
		if mop == nil {
			continue
		}
		points, _ := mop["points"].([]any)
		for _, pt := range points {
			ptMap, _ := pt.(map[string]any)
			if ptMap == nil {
				continue
			}

			if rename, ok := ptMap["r"].(map[string]any); ok {
				if param, ok := rename["param"].(map[string]any); ok {
					for _, orig := range sortedKeys(param) {
						if to, _ := param[orig].(string); to == part {
							add(orig)
						}
					}
				}
			}

			if args, ok := ptMap["g"].(map[string]any); ok {
				for _, p := range argsParamList(args["params"]) {
					if n, _ := p["n"].(string); n == part {
						if o, _ := p["or"].(string); "" != o {
							add(o)
						}
					}
				}
			}
		}
	}

	return names
}

func resolvePart(
	mentMap map[string]any, part string, aliases []string,
	props map[string]any, def map[string]any,
) string {
	if props == nil {
		return ""
	}

	prop := func(name string) map[string]any {
		return resolveRef(props[name], def)
	}

	scalar := scalarSchema

	for _, name := range aliases {
		if scalar(prop(name)) {
			return name
		}
	}

	if entname, _ := mentMap["name"].(string); part == entname && scalar(prop("name")) {
		return "name"
	}

	for _, name := range aliases {
		for _, suffix := range []string{"_name", "_login", "_slug"} {
			if scalar(prop(name + suffix)) {
				return name + suffix
			}
		}
	}

	for _, name := range aliases {
		nested := prop(name)
		if nested == nil {
			continue
		}
		if nestedProps, ok := nested["properties"].(map[string]any); ok && nestedProps != nil {
			if sub := conventionalIdKey(nestedProps); "" != sub {
				return name + "." + sub
			}
		}
	}

	return ""
}

// conventionalIdKey returns the conventional identifying subfield of a
// property map, or "".
func conventionalIdKey(props map[string]any) string {
	for _, key := range NestedIdKeys {
		p, _ := props[key].(map[string]any)
		if p == nil {
			continue
		}
		t := fmt.Sprint(p["type"])
		if "object" != t && "array" != t {
			return key
		}
	}

	return ""
}

// resolveRef follows a `$ref` one hop, or returns the schema itself. apidef
// resolves most refs before this stage; this covers the ones that survive on
// a nested property.
func resolveRef(schema any, def map[string]any) map[string]any {
	node, _ := schema.(map[string]any)
	if node == nil {
		return nil
	}

	ref, _ := node["$ref"].(string)
	if !strings.HasPrefix(ref, "#/") {
		return node
	}

	var cur any = def
	for _, seg := range strings.Split(ref[2:], "/") {
		curMap, _ := cur.(map[string]any)
		if curMap == nil {
			return nil
		}
		cur = curMap[seg]
		if cur == nil {
			return nil
		}
	}

	out, _ := cur.(map[string]any)
	return out
}

func responseCandidates(mentMap map[string]any, def map[string]any) []map[string]any {
	return answeredProps(mentMap, def, []string{"load", "list", "update", "create"},
		func(map[string]any) bool { return true }, true)
}

// itemRecords mirrors ts/src/transform/field.ts: the records the routes
// addressing one record by `id` answer with, the loads' wherever a load
// declares one, else every record the entity answers with.
func itemRecords(mentMap map[string]any, def map[string]any) []map[string]any {
	keyed := func(pt map[string]any) bool {
		run := trailingVars(pt)
		return 0 < len(run) && "id" == run[len(run)-1]
	}
	for _, opnames := range [][]string{{"load"}, {"update", "patch"}} {
		if records := answeredProps(mentMap, def, opnames, keyed, false); 0 < len(records) {
			return records
		}
	}
	return responseCandidates(mentMap, def)
}

// answeredProps mirrors ts/src/transform/field.ts: the property maps the ops'
// points answer with and each envelope's item; `whole` keeps the envelope's
// own map beside its item.
func answeredProps(
	mentMap map[string]any, def map[string]any, opnames []string,
	keep func(map[string]any) bool, whole bool,
) []map[string]any {
	var out []map[string]any
	seen := map[string]bool{}

	var propsOf func(schema any) []map[string]any
	propsOf = func(schema any) []map[string]any {
		node := resolveRef(schema, def)
		if node == nil {
			return nil
		}

		// Cycle guard. Go cannot key a set on a map, so the pointer is
		// spelled with fmt — enough to stop a self-referential schema.
		key := fmt.Sprintf("%p", node)
		if seen[key] {
			return nil
		}
		seen[key] = true

		if allOf, ok := node["allOf"].([]any); ok {
			var acc []map[string]any
			for _, member := range allOf {
				acc = append(acc, propsOf(member)...)
			}
			return acc
		}

		if props, ok := node["properties"].(map[string]any); ok && props != nil {
			return []map[string]any{props}
		}

		// A bare array response: the record is the item.
		if items := resolveRef(node["items"], def); items != nil {
			return propsOf(items)
		}

		// An optional record, or one of several.
		branches := recordBranches(node)
		if branches == nil {
			branches = []any{nullableBranch(node)}
		}
		var acc []map[string]any
		for _, branch := range branches {
			acc = append(acc, propsOf(branch)...)
		}
		return acc
	}

	add := func(schema any, opname string) {
		for _, props := range propsOf(schema) {
			var inner map[string]any
			if envelope := envelopeProp(props, opname); "" != envelope {
				inner = resolveRef(props[envelope], def)
			}
			if whole || inner == nil {
				out = append(out, props)
			}
			if inner != nil {
				out = append(out, propsOf(inner)...)
			}
		}
	}

	opMap, _ := mentMap["op"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)

	for _, opname := range opnames {
		mop, _ := opMap[opname].(map[string]any)
		if mop == nil {
			continue
		}
		points, _ := mop["points"].([]any)

		for _, pt := range points {
			ptMap, _ := pt.(map[string]any)
			if ptMap == nil {
				continue
			}
			if sel, ok := ptMap["q"].(map[string]any); ok && sel != nil {
				if _, has := sel["$action"]; has {
					continue
				}
			}
			if !keep(ptMap) {
				continue
			}

			orig, _ := ptMap["o"].(string)
			path, _ := paths[orig].(map[string]any)
			if path == nil {
				continue
			}
			method, _ := path[strings.ToLower(fmt.Sprint(ptMap["m"]))].(map[string]any)
			if method == nil {
				continue
			}
			responses, _ := method["responses"].(map[string]any)

			for _, code := range sortedKeys(responses) {
				if !strings.HasPrefix(code, "2") {
					continue
				}
				resdef, _ := responses[code].(map[string]any)
				if resdef == nil {
					continue
				}

				if content, ok := resdef["content"].(map[string]any); ok && content != nil {
					ctypes := sortedKeys(content)
					json := ""
					for _, c := range ctypes {
						if strings.Contains(c, "json") {
							json = c
							break
						}
					}
					if "" != json {
						if ct, ok := content[json].(map[string]any); ok {
							add(ct["schema"], opname)
						}
					} else {
						for _, c := range ctypes {
							if ct, ok := content[c].(map[string]any); ok {
								add(ct["schema"], opname)
							}
						}
					}
				}

				add(resdef["schema"], opname)
			}
		}
	}

	return out
}
