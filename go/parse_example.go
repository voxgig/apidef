/* Copyright (c) 2026 Voxgig, MIT License */

package apidef

import (
	"maps"
	"math"
	"regexp"
	"slices"
	"strings"
)

// declaredKey stands on a schema taken from an example: the one the definition
// declares.
const declaredKey = "x-apidef-declared"

var describingKeys = []string{"x-ref", "$ref", "properties", "patternProperties", "additionalProperties", "items",
	"allOf", "oneOf", "anyOf", "not", "enum", "const"}

var answeredMethods = []string{"get", "query", "put", "post", "delete", "patch"}

var successCodeRE = regexp.MustCompile(`(?i)^2(\d\d|xx)$`)
var listWordRE = regexp.MustCompile(`(?i)^(results?|items|records|data|entries|values?|objects|list|contents?)$`)
var digitRE = regexp.MustCompile(`\d`)

// describeByExample mirrors ts/src/parse/example.ts: an answer whose schema
// says nothing of its shape gets the shape its example shows.
func describeByExample(parsed map[string]any) {
	paths, _ := parsed["paths"].(map[string]any)
	for _, path := range sortedKeys(paths) {
		for _, method := range answeredMethods {
			item, _ := paths[path].(map[string]any)
			op, _ := item[method].(map[string]any)
			responses, _ := op["responses"].(map[string]any)
			for _, code := range sortedKeys(responses) {
				if !successCodeRE.MatchString(code) {
					continue
				}
				response, _ := responses[code].(map[string]any)
				if described := describedResponse(response, path, item); described != nil {
					// A response, an operation or a whole path may stand under several paths.
					paths[path] = withValue(paths[path], []string{method, "responses", code}, described)
				}
			}
		}
	}
}

func describedResponse(response map[string]any, path string, item map[string]any) map[string]any {
	if response == nil {
		return nil
	}
	content, _ := response["content"].(map[string]any)
	media := jsonMediaType(content)
	if media == "" && response["content"] != nil {
		return nil
	}
	at := []string{"schema"}
	if media != "" {
		at = []string{"content", media, "schema"}
	}
	schema := valueAt(response, at)
	place := examplePlace(response)
	if !saysNothing(schema) || place == nil {
		return nil
	}

	example := exampleNode(valueAt(response, place))
	shape := shapeOf([]any{example})
	if isMisplacedSchema(example) || !tellsAnswer(shape, path, item) {
		return nil
	}
	shown := map[string]any{}
	if declared, ok := schema.(map[string]any); ok {
		maps.Copy(shown, declared)
	}
	maps.Copy(shown, shape)
	shown[declaredKey] = schema
	described, _ := withValue(withValue(response, place, example), at, shown).(map[string]any)
	return described
}

func isShown(schema any) bool {
	held, _ := schema.(map[string]any)
	_, shown := held[declaredKey]
	return shown
}

func saysNothing(schema any) bool {
	if schema == nil {
		return true
	}
	held, ok := schema.(map[string]any)
	if !ok || (held["type"] != nil && held["type"] != "object") {
		return false
	}
	return !slices.ContainsFunc(describingKeys, func(key string) bool { return !isBare(held[key]) })
}

func isBare(value any) bool {
	switch held := value.(type) {
	case nil:
		return true
	case map[string]any:
		return len(held) == 0
	case []any:
		return len(held) == 0
	}
	return false
}

func isMisplacedSchema(example any) bool {
	held, _ := example.(map[string]any)
	schema, _ := held["schema"].(map[string]any)
	return len(held) == 1 && (schema["properties"] != nil || schema["items"] != nil || schema["$ref"] != nil)
}

// tellsAnswer mirrors ts/src/parse/example.ts: whether an example shows what is
// answered, which is one record, or a list that is all the answer holds or that
// its route is named for. A list beside other data may be a part of a record,
// and so may one from a path that changes a record.
func tellsAnswer(shape map[string]any, path string, item map[string]any) bool {
	props, _ := shape["properties"].(map[string]any)
	kind := func(name string) any {
		prop, _ := props[name].(map[string]any)
		return prop["type"]
	}
	var lists, beside []string
	for _, name := range sortedKeys(props) {
		if describesAnswer(props, name) || isResultFlag(kind(name), name) {
			continue
		}
		if kind(name) == "array" {
			lists = append(lists, name)
		} else {
			beside = append(beside, name)
		}
	}
	if shape["type"] != "array" && len(lists) == 0 {
		return shape["properties"] != nil || shape["additionalProperties"] != nil
	}

	parts := guideParts(path)
	changed := func(methods ...string) bool {
		return slices.ContainsFunc(methods, func(method string) bool { return item[method] != nil })
	}
	if 0 < len(parts) && isParam(parts[len(parts)-1]) && changed("put", "patch", "delete") {
		return false
	}

	plain := !slices.ContainsFunc(beside, func(name string) bool { return kind(name) == nil || kind(name) == "object" })
	if shape["type"] == "array" || (len(lists) == 1 && (len(beside) == 0 || (listWordRE.MatchString(lists[0]) && plain))) {
		return true
	}
	literals := slices.DeleteFunc(slices.Clone(parts), isParam)
	last := ""
	if 0 < len(literals) {
		last = LiteralName(literals[len(literals)-1])
	}
	return !changed("put", "patch") && slices.ContainsFunc(lists, func(name string) bool {
		return strings.HasSuffix("_"+last, "_"+LiteralName(name))
	})
}

func isResultFlag(kind any, name string) bool {
	return strings.ToLower(name) == "result" && (kind == "boolean" || kind == "string" || kind == "integer")
}

// shapeOf mirrors ts/src/parse/example.ts: the schema that all of the values
// fit, where nil fits any, as does what a reference in an example was resolved
// to. Keys that hold a digit, each over an object or a list, are ids rather
// than names.
func shapeOf(values []any) map[string]any {
	var given []any
	kinds := map[string]bool{}
	for _, value := range values {
		held, _ := value.(map[string]any)
		if value != nil && held["x-ref"] == nil {
			given = append(given, value)
			kinds[exampleType(value)] = true
		}
	}
	if kinds["number"] {
		delete(kinds, "integer")
	}
	if len(kinds) != 1 {
		return map[string]any{}
	}
	kind := sortedKeysBool(kinds)[0]

	if kind == "array" {
		var items []any
		for _, value := range given {
			items = append(items, value.([]any)...)
		}
		return map[string]any{"type": kind, "items": shapeOf(items)}
	}
	if kind != "object" {
		return map[string]any{"type": kind}
	}

	held := map[string][]any{}
	var every []any
	ids := true
	for _, value := range given {
		entry := value.(map[string]any)
		for _, name := range sortedKeys(entry) {
			held[name] = append(held[name], entry[name])
			every = append(every, entry[name])
			ids = ids && digitRE.MatchString(name) && (entry[name] == nil || isExampleObject(entry[name]))
		}
	}
	if len(held) == 0 {
		return map[string]any{"type": kind}
	}
	if ids {
		return map[string]any{"type": kind, "additionalProperties": shapeOf(every)}
	}
	properties := map[string]any{}
	for name, values := range held {
		properties[name] = shapeOf(values)
	}
	return map[string]any{"type": kind, "properties": properties}
}

func exampleType(value any) string {
	if number, ok := value.(float64); ok && !math.IsInf(number, 0) && number == math.Trunc(number) {
		return "integer"
	}
	return InferTypeFromValue(value)
}

// withValue is a copy with the value at the place, sharing every other node.
func withValue(node any, place []string, value any) any {
	if len(place) == 0 {
		return value
	}
	copied := map[string]any{}
	if held, ok := node.(map[string]any); ok {
		maps.Copy(copied, held)
	}
	copied[place[0]] = withValue(copied[place[0]], place[1:], value)
	return copied
}
