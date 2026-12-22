/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"fmt"
	"maps"
	"slices"
	"sort"
)

// ArgsTransform extracts and resolves operation arguments from the API spec.
func ArgsTransform(ctx *ApiDefContext) (*TransformResult, error) {
	kit := getKit(ctx)
	def := ctx.Def
	entityMap := kit["entity"].(map[string]any)

	msg := "args "
	defPaths, _ := def["paths"].(map[string]any)
	swagger := def["swagger"] != nil
	info, _ := kit["info"].(map[string]any)
	notes := map[string]bool{}
	note := func(text string) { notes[text] = true }

	for _, entname := range sortedKeys(entityMap) {
		ment := entityMap[entname]
		mentMap, _ := ment.(map[string]any)
		if mentMap == nil {
			continue
		}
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

				entityName, _ := mentMap["name"].(string)
				opName, _ := mopMap["name"].(string)
				credential := pointCredential(info["scheme"], ctx.Guide, def, entityName, opName, mtarget)
				argdefs := routeArgdefs(defPaths, mtarget, credential, note)

				resolveArgs(ctx, entname, opkey, mtarget, argdefs, swagger)
			}
		}
		msg += entname + " "
	}

	if ctx.Warn != nil {
		sorted := slices.Collect(maps.Keys(notes))
		sortUTF16(sorted)
		for _, text := range sorted {
			ctx.Warn.Warn(map[string]any{"note": text})
		}
	}

	return &TransformResult{OK: true, Msg: msg}, nil
}

var argKindMap = map[string]string{
	"query":  "query",
	"header": "header",
	"path":   "param",
	"cookie": "cookie",
}

// routeArgdefs mirrors ts/src/transform/args.ts: a route's path-level and
// method-level parameters, past each header that carries the point's credential.
func routeArgdefs(defPaths map[string]any, mtarget map[string]any,
	credential map[string]string, note func(string)) []map[string]any {
	orig, _ := mtarget["o"].(string)
	method, _ := mtarget["m"].(string)
	pathdef, _ := defPaths[orig].(map[string]any)
	opdef, _ := pathdef[toLower(method)].(map[string]any)
	var argdefs []map[string]any
	for _, p := range routeParams(pathdef, opdef) {
		pm, ok := p.(map[string]any)
		if !ok {
			continue
		}
		name, named := pm["name"].(string)
		if scheme, has := credential[asciiLower(name)]; has && named && pm["in"] == "header" {
			if note != nil {
				note("header parameter `" + name + "` of " + method + " " + orig +
					" ignored: scheme `" + scheme + "` sends the credential in it")
			}
			continue
		}
		argdefs = append(argdefs, pm)
	}
	return argdefs
}

// pointCredential mirrors ts/src/transform/args.ts: the headers an apiKey
// scheme sends a REST point's key in.
func pointCredential(schemes any, guide map[string]any, def map[string]any,
	entname string, opname string, mtarget map[string]any) map[string]string {
	ge, _ := guide["entity"].(map[string]any)
	gent, _ := ge[entname].(map[string]any)
	gp, _ := gent["path"].(map[string]any)
	orig, _ := mtarget["o"].(string)
	gpath, _ := gp[orig].(map[string]any)
	method, _ := mtarget["m"].(string)
	return credentialHeaders(schemes, pointSecurity(def, ownGuideOp(gpath, opname, method), mtarget))
}

// routeArgNames mirrors ts/src/transform/args.ts: the names a caller gives a
// REST route's arguments, as this step names them.
func routeArgNames(def map[string]any, mtarget map[string]any, credential map[string]string) []string {
	defPaths, _ := def["paths"].(map[string]any)
	route := map[string]any{"o": mtarget["o"], "m": mtarget["m"], "r": mtarget["r"], "k": mtarget["k"], "g": map[string]any{}}
	resolveArgs(nil, "", "", route, routeArgdefs(defPaths, mtarget, credential, nil), def["swagger"] != nil)
	names := []string{}
	args, _ := route["g"].(map[string]any)
	for _, kind := range sortedKeys(args) {
		list, _ := args[kind].([]any)
		for _, a := range list {
			am, _ := a.(map[string]any)
			names = append(names, safeStr(am["n"]))
		}
	}
	return names
}

func resolveArgs(
	ctx *ApiDefContext, entname string, opname string,
	mtarget map[string]any, argdefs []map[string]any, swagger bool,
) {
	rename, _ := mtarget["r"].(map[string]any)
	args, _ := mtarget["g"].(map[string]any)
	if args == nil {
		args = map[string]any{}
		mtarget["g"] = args
	}

	var placeholders []string
	for _, m := range pathParamRE.FindAllStringSubmatch(safeStr(mtarget["o"]), -1) {
		placeholders = append(placeholders, m[1])
	}
	paramRename, _ := rename["param"].(map[string]any)

	for _, argdef := range argdefs {
		argName, _ := argdef["name"].(string)
		argIn, _ := argdef["in"].(string)

		// A Swagger body or formData parameter is the request body, which the body step reads.
		if argIn == "body" || argIn == "formData" {
			continue
		}

		// THE SPEC NAME AS WRITTEN is what the rename map is keyed by; the
		// snakified form is the user-friendly runtime identifier. Both are
		// needed, and this port kept only the second.
		specName := NormalizeFieldName(argName)
		orig := Depluralize(Snakify(specName))

		if orig == "" {
			if ctx != nil && ctx.Warn != nil {
				detail := "."
				if ref, ok := argdef["$ref"].(string); ok && ref != "" {
					detail = fmt.Sprintf(": `$ref` %q resolves to nothing.", ref)
				}
				ctx.Warn.Warn(map[string]any{
					"note": fmt.Sprintf(
						"Parameter with no name on entity=%s op=%s path=%s is dropped%s"+
							" A parameter needs a `name`, or a reference that resolves to one.",
						entname, opname, safeStr(mtarget["o"]), detail),
					"entity": entname,
					"path":   mtarget["o"],
					"op":     opname,
				})
			}
			continue
		}

		kind := argKindMap[argIn]
		if kind == "" {
			kind = "query"
		}
		placed := false
		if argIn == "" {
			for _, p := range placeholders {
				if p == argName {
					placed = true
					break
				}
			}
			note := fmt.Sprintf("Parameter %s on entity=%s op=%s path=%s has no `in`",
				argName, entname, opname, safeStr(mtarget["o"]))
			if placed {
				kind = "param"
				note += fmt.Sprintf("; it names the path placeholder {%s}, so it is taken as"+
					" a path parameter.", argName)
			} else {
				kind = "query"
				note += ", so it is taken as a query parameter."
			}
			if ctx != nil && ctx.Warn != nil {
				ctx.Warn.Warn(map[string]any{
					"note":   note + " A parameter needs an `in`.",
					"entity": entname,
					"path":   mtarget["o"],
					"op":     opname,
					"param":  argName,
				})
			}
		}

		// Mirrors ts/src/transform/args.ts: a path argument is named by the
		// lookup that names its segment, and is required when it fills a placeholder.
		path := kind == "param"
		fills := false
		for _, p := range placeholders {
			if path && (p == argName || CanonizeParam(p) == orig) {
				fills = true
				break
			}
		}
		name := orig
		if path {
			name = ParamName(argName, paramRename)
		} else if rename != nil {
			if kindRename, ok := rename[kind].(map[string]any); ok {
				if rn, ok := kindRename[specName].(string); ok && "" != rn {
					name = rn
				} else if rn, ok := kindRename[orig].(string); ok && "" != rn {
					name = rn
				}
			}
		}

		schema := paramSchema(argdef)
		var fieldType any = InferFieldType(name, Validator(schema["type"]))

		// Handle nullable parameters
		if toBool(argdef["nullable"]) {
			fieldType = []any{"`$ONE`", "`$NULL`", fieldType}
		}

		// The name the definition gives, which the SDK sends on the wire. The
		// model name beside it is only what a caller writes.
		marg := map[string]any{
			"n":  name,
			"or": argName,
			"t":  fieldType,
			"k":  kind,
			"r":  fills || toBool(argdef["required"]),
			"a":  true,
		}

		if example, has := resolveArgExample(argdef, schema); has {
			marg["ex"] = example
		}

		if !path {
			if style, explode, sent := argSerialization(argdef, kind, swagger); sent {
				marg["style"] = style
				marg["explode"] = explode
			}
		}

		argsKey := kind
		if kind == "param" {
			argsKey = "params"
		}

		kindargs, _ := args[argsKey].([]any)
		kindargs = append(kindargs, marg)

		// Sort by name
		sort.Slice(kindargs, func(i, j int) bool {
			ai, _ := kindargs[i].(map[string]any)
			aj, _ := kindargs[j].(map[string]any)
			ni, _ := ai["n"].(string)
			nj, _ := aj["n"].(string)
			return lessUTF16(ni, nj)
		})

		args[argsKey] = kindargs
	}

	// Mirrors ts/src/transform/args.ts: a placeholder the definition declares
	// no parameter for takes a required string argument, with a warning.
	if safeStr(mtarget["k"]) != "graphql" {
		params, _ := args["params"].([]any)
		declared := map[string]bool{}
		for _, a := range params {
			am, _ := a.(map[string]any)
			declared[CanonizeParam(safeStr(am["or"]))] = true
		}
		added := false
		named := func(name string) bool {
			for _, a := range params {
				if am, _ := a.(map[string]any); safeStr(am["n"]) == name {
					return true
				}
			}
			return false
		}
		for _, wire := range placeholders {
			orig := CanonizeParam(wire)
			name := ParamName(wire, paramRename)
			// A declared parameter the placeholder is renamed to already fills it.
			if orig == "" || declared[orig] || named(name) {
				continue
			}
			declared[orig] = true
			params = append(params, map[string]any{
				"n": name, "or": wire, "t": InferFieldType(name, Validator("string")),
				"k": "param", "r": true, "a": true,
			})
			added = true
			if ctx != nil && ctx.Warn != nil {
				ctx.Warn.Warn(map[string]any{
					"note": fmt.Sprintf(
						"Path placeholder {%s} on entity=%s op=%s path=%s has no declared parameter,"+
							" so it is taken as a required string.",
						wire, entname, opname, safeStr(mtarget["o"])),
					"entity": entname,
					"path":   mtarget["o"],
					"op":     opname,
				})
			}
		}
		if added {
			sort.Slice(params, func(i, j int) bool {
				ai, _ := params[i].(map[string]any)
				aj, _ := params[j].(map[string]any)
				ni, _ := ai["n"].(string)
				nj, _ := aj["n"].(string)
				return lessUTF16(ni, nj)
			})
			args["params"] = params
		}
	}
}

// toBool mirrors JavaScript's truthy semantics for non-bool values:
// non-empty arrays/maps/strings → true; zero/empty → false; bool → as-is.
func toBool(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case []any:
		return len(x) > 0
	case []string:
		return len(x) > 0
	case map[string]any:
		return len(x) > 0
	case int:
		return x != 0
	case int64:
		return x != 0
	case float64:
		return x != 0
	}
	return false
}

func toLower(s string) string {
	result := make([]byte, len(s))
	for i := range s {
		if s[i] >= 'A' && s[i] <= 'Z' {
			result[i] = s[i] + 32
		} else {
			result[i] = s[i]
		}
	}
	return string(result)
}

// The OpenAPI style for each Swagger collection format, where `tsv` has none.
var swaggerStyle = map[string]string{
	"ssv": "spaceDelimited", "pipes": "pipeDelimited", "tsv": "tabDelimited",
}

// argSerialization mirrors ts/src/transform/args.ts: the style and explode a
// query, header or cookie argument sends a list or a map with, and false for a
// parameter with `content`, which its media type serializes.
func argSerialization(argdef map[string]any, kind string, swagger bool) (string, bool, bool) {
	location := "form"
	if kind == "header" {
		location = "simple"
	}
	if swagger && argdef["type"] == "array" {
		format, ok := argdef["collectionFormat"].(string)
		if !ok {
			format = "csv"
		}
		if format == "multi" {
			return "form", true, true
		}
		if style, has := swaggerStyle[format]; has {
			return style, false, true
		}
		return location, false, true
	}
	if argdef["schema"] == nil && argdef["content"] != nil {
		return "", false, false
	}
	style, _ := argdef["style"].(string)
	if style == "" {
		style = location
	}
	explode, ok := argdef["explode"].(bool)
	if !ok {
		explode = style == "form"
	}
	return style, explode, true
}

// paramSchema mirrors ts/src/transform/args.ts: type facts sit on a Swagger 2
// parameter itself, and under `schema` in OpenAPI 3.
func paramSchema(argdef map[string]any) map[string]any {
	if s, has := argdef["schema"]; has && s != nil {
		schema, _ := s.(map[string]any)
		return schema
	}
	if !isFileType(argdef["type"]) {
		return argdef
	}
	binary := make(map[string]any, len(argdef)+1)
	for k, v := range argdef {
		binary[k] = v
	}
	binary["type"] = "string"
	binary["format"] = "binary"
	return binary
}

// An example present as null is still the example, as the TS port's
// undefined check reads it.
func resolveArgExample(argdef map[string]any, schema map[string]any) (any, bool) {
	if v, has := argdef["example"]; has {
		return v, true
	}

	if examples, ok := argdef["examples"].(map[string]any); ok {
		for _, k := range exampleOrder(examples) {
			if e, ok := examples[k].(map[string]any); ok {
				if v, has := e["value"]; has {
					return v, true
				}
			}
		}
	}

	if v, has := schema["example"]; has {
		return v, true
	}
	if v, has := schema["default"]; has {
		return v, true
	}

	return nil, false
}
