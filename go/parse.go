/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	tabnas "github.com/tabnas/parser/go"
	yaml "github.com/tabnas/yaml/go"
	util "github.com/voxgig/util/go"
)

var yamlCommentRE = regexp.MustCompile(`(?m)^\s*#.*$`)

// Parse parses an API definition source into a structured map.
func Parse(kind string, source string, meta map[string]string) (map[string]any, error) {
	if kind == "OpenAPI" {
		source = wellFormedUTF8(source)
		if err := validateSource(kind, source, meta); err != nil {
			return nil, err
		}
		if err := validateAliases(kind, source, meta); err != nil {
			return nil, err
		}

		def, err := parseOpenAPI(source, meta)
		if err != nil {
			return nil, err
		}
		return def, nil
	}
	return nil, fmt.Errorf("@voxgig/apidef: parse: unknown kind: %s (%s)",
		kind, RelativizePath(meta["file"]))
}

// schemeOrderKey annotates a parsed definition with the declared order of
// its security schemes, which its plain maps lose.
const schemeOrderKey = "x-apidef-scheme-order"

// scopeOrderKey annotates it, per scheme, with the declared order of the
// scopes of its client-credentials flow.
const scopeOrderKey = "x-apidef-scope-order"

func parseOpenAPI(source string, meta map[string]string) (map[string]any, error) {
	var parsed map[string]any

	// Use tabnas/yaml to parse (handles both JSON and YAML)
	result, err := yaml.Parse(source)
	schemeOrder := declaredSchemeOrder(result)
	scopeOrder := declaredScopeOrder(result)
	annotateExamplesOrder(result, "")
	// tabnas/yaml returns insertion-ordered *tabnas.OrderedMap nodes;
	// apidef works on plain maps, so flatten them back.
	result = tabnas.Plainify(result)
	if err != nil {
		// Wrap parse errors with context
		if strings.Contains(err.Error(), "jsonic") {
			return nil, fmt.Errorf("@voxgig/apidef: parse: syntax: %s (%s)",
				err.Error(), RelativizePath(meta["file"]))
		}
		return nil, fmt.Errorf("@voxgig/apidef: parse: syntax: %s (%s)",
			err.Error(), RelativizePath(meta["file"]))
	}

	// Validate parsed result is a non-null object
	m, ok := result.(map[string]any)
	if !ok || m == nil {
		return nil, fmt.Errorf(
			"@voxgig/apidef: parse: JSON/YAML source must be an object (%s)",
			RelativizePath(meta["file"]))
	}
	parsed = m

	// Validate it's an OpenAPI or Swagger spec
	_, hasOpenAPI := parsed["openapi"]
	_, hasSwagger := parsed["swagger"]
	if !hasOpenAPI && !hasSwagger {
		return nil, fmt.Errorf(
			"@voxgig/apidef: parse: Unsupported spec: missing 'openapi' or 'swagger' version field (%s)",
			RelativizePath(meta["file"]))
	}

	// Ensure components exists
	if _, ok := parsed["components"]; !ok {
		parsed["components"] = map[string]any{}
	}

	delete(parsed, schemeOrderKey)
	if 0 < len(schemeOrder) {
		parsed[schemeOrderKey] = schemeOrder
	}
	delete(parsed, scopeOrderKey)
	if 0 < len(scopeOrder) {
		parsed[scopeOrderKey] = scopeOrder
	}

	if paths, ok := parsed["paths"].(map[string]any); ok {
		keys := sortedKeys(paths)
		parsed["paths"] = renameKeys(paths, keys, normalizePathKeys(keys))
	}

	// Walk the tree: annotate x-ref and resolve $ref in one pass.
	// Uses object-identity tracking to avoid exponential re-walking.
	addXRefsAndResolve(parsed, parsed, nil)

	if paths, ok := parsed["paths"].(map[string]any); ok {
		keys, next := colonPathKeys(paths)
		parsed["paths"] = renameKeys(paths, keys, next)
	}

	dropIgnoredHeaders(parsed)
	dropDuplicateParams(parsed)

	// Skip Decircular for now — addXRefsAndResolve uses identity tracking
	// which prevents true circular references from being created.
	return parsed, nil
}

// duplicateParamsKey records the parameters dropDuplicateParams removed, for
// the top transform to warn about.
const duplicateParamsKey = "x-apidef-duplicate-params"

// dropDuplicateParams mirrors ts/src/parse.ts: a parameter list must not repeat
// a location and name, so a definition that does keeps the first.
func dropDuplicateParams(parsed map[string]any) {
	delete(parsed, duplicateParamsKey)
	paths, ok := parsed["paths"].(map[string]any)
	if !ok {
		return
	}

	var dropped []any
	kept := func(list []any, path string, method string) []any {
		seen := map[string]bool{}
		out := make([]any, 0, len(list))
		for _, entry := range list {
			key, ok := paramKey(entry)
			if !ok || !seen[key] {
				if ok {
					seen[key] = true
				}
				out = append(out, entry)
				continue
			}
			param := entry.(map[string]any)
			rec := map[string]any{"path": path, "in": param["in"], "name": param["name"]}
			if method != "" {
				rec["method"] = strings.ToUpper(method)
			}
			dropped = append(dropped, rec)
		}
		return out
	}

	for _, path := range sortedKeys(paths) {
		item, _ := paths[path].(map[string]any)
		if item == nil {
			continue
		}
		if list, ok := item["parameters"].([]any); ok {
			item["parameters"] = kept(list, path, "")
		}
		for _, method := range pathItemMethods {
			op, _ := item[method].(map[string]any)
			if list, ok := op["parameters"].([]any); ok {
				op["parameters"] = kept(list, path, method)
			}
		}
	}

	if 0 < len(dropped) {
		parsed[duplicateParamsKey] = dropped
	}
}

// ignoredHeadersKey records the header parameters dropIgnoredHeaders removed,
// for the top transform to warn about.
const ignoredHeadersKey = "x-apidef-ignored-headers"

var ignoredHeaders = map[string]bool{"accept": true, "content-type": true, "authorization": true}

// dropIgnoredHeaders mirrors ts/src/parse.ts: in an OpenAPI 3 definition, a
// header parameter named Accept, Content-Type or Authorization is ignored.
func dropIgnoredHeaders(parsed map[string]any) {
	delete(parsed, ignoredHeadersKey)
	version := ""
	if v, ok := parsed["openapi"]; ok && v != nil {
		version = fmt.Sprint(v)
	}
	paths, ok := parsed["paths"].(map[string]any)
	if !strings.HasPrefix(version, "3") || !ok {
		return
	}

	var dropped []any
	kept := func(list []any, path string, method string) []any {
		out := make([]any, 0, len(list))
		for _, entry := range list {
			param, _ := entry.(map[string]any)
			name, isName := param["name"].(string)
			if param != nil && param["in"] == "header" && isName && ignoredHeaders[strings.ToLower(name)] {
				rec := map[string]any{"path": path, "name": name}
				if method != "" {
					rec["method"] = strings.ToUpper(method)
				}
				dropped = append(dropped, rec)
				continue
			}
			out = append(out, entry)
		}
		return out
	}

	for _, path := range sortedKeys(paths) {
		item, _ := paths[path].(map[string]any)
		if item == nil {
			continue
		}
		if list, ok := item["parameters"].([]any); ok {
			item["parameters"] = kept(list, path, "")
		}
		for _, method := range pathItemMethods {
			op, _ := item[method].(map[string]any)
			if list, ok := op["parameters"].([]any); ok {
				op["parameters"] = kept(list, path, method)
			}
		}
	}

	if 0 < len(dropped) {
		parsed[ignoredHeadersKey] = dropped
	}
}

// declaredSchemeOrder reads the scheme names from the ordered parse, in the
// order the TypeScript's Object.keys gives them.
func declaredSchemeOrder(root any) []string {
	if schemes := orderedSchemes(root); schemes != nil {
		return jsKeyOrder(schemes.Keys)
	}
	return nil
}

// declaredScopeOrder reads the scope names of each scheme's client-credentials
// flow from the ordered parse, as declaredSchemeOrder reads the schemes.
func declaredScopeOrder(root any) map[string][]string {
	doc, _ := root.(*tabnas.OrderedMap)
	schemes := orderedSchemes(root)
	if schemes == nil {
		return nil
	}
	out := map[string][]string{}
	for _, name := range schemes.Keys {
		scheme := followOrdered(doc, schemes.Vals[name], map[string]bool{})
		flow := scheme
		if flows := followOrdered(doc, scheme.get("flows"), map[string]bool{}); flows != nil {
			flow = followOrdered(doc, flows.get("clientCredentials"), map[string]bool{})
		} else if "application" != scheme.get("flow") {
			continue
		}
		if scopes := followOrdered(doc, flow.get("scopes"), map[string]bool{}); scopes != nil {
			out[name] = jsKeyOrder(scopes.keys())
		}
	}
	return out
}

// orderedChain is a node of the ordered parse and the targets its local $ref
// leads to; a key is read from the first that has it, as the resolver lets an
// alias's own keywords win.
type orderedChain []*tabnas.OrderedMap

func (chain orderedChain) get(key string) any {
	for _, node := range chain {
		if val, ok := node.Vals[key]; ok {
			return val
		}
	}
	return nil
}

// keys lists the keys of the object the chain resolves to, in the order the
// TypeScript's spread gives them: the target's, then each alias's own.
func (chain orderedChain) keys() []string {
	seen := map[string]bool{"$ref": true}
	out := []string{}
	for i := len(chain) - 1; 0 <= i; i-- {
		for _, key := range chain[i].Keys {
			if !seen[key] {
				seen[key] = true
				out = append(out, key)
			}
		}
	}
	return out
}

// followOrdered mirrors resolvePointerIn and followAlias on the ordered parse.
func followOrdered(root *tabnas.OrderedMap, node any, active map[string]bool) orderedChain {
	m, _ := node.(*tabnas.OrderedMap)
	if m == nil {
		return nil
	}
	ref, _ := m.Vals["$ref"].(string)
	if !strings.HasPrefix(ref, "#/") || active[ref] {
		return orderedChain{m}
	}
	active[ref] = true
	defer delete(active, ref)
	var target any = root
	for _, raw := range strings.Split(ref[2:], "/") {
		part := strings.ReplaceAll(strings.ReplaceAll(raw, "~1", "/"), "~0", "~")
		target = followOrdered(root, target, active).get(part)
	}
	return append(orderedChain{m}, followOrdered(root, target, active)...)
}

func orderedSchemes(root any) *tabnas.OrderedMap {
	doc, _ := root.(*tabnas.OrderedMap)
	if doc == nil {
		return nil
	}
	var schemes any
	if components, ok := doc.Vals["components"].(*tabnas.OrderedMap); ok {
		schemes = components.Vals["securitySchemes"]
	}
	if schemes == nil {
		schemes = doc.Vals["securityDefinitions"]
	}
	ordered, _ := schemes.(*tabnas.OrderedMap)
	return ordered
}

// jsKeyOrder puts array index keys first, ascending, as JavaScript orders
// an object's own keys; the rest keep their order.
func jsKeyOrder(keys []string) []string {
	index, rest := []string{}, []string{}
	for _, key := range keys {
		if isArrayIndex(key) {
			index = append(index, key)
		} else {
			rest = append(rest, key)
		}
	}
	sort.SliceStable(index, func(i, j int) bool {
		return len(index[i]) < len(index[j]) ||
			(len(index[i]) == len(index[j]) && index[i] < index[j])
	})
	return append(index, rest...)
}

func isArrayIndex(key string) bool {
	n, err := strconv.ParseUint(key, 10, 32)
	return err == nil && n < math.MaxUint32 && key == strconv.FormatUint(n, 10)
}

// examplesOrderKey annotates a map of named examples with the order its
// names are declared in, which JavaScript's Object.values keeps and a plain
// map loses.
const examplesOrderKey = "x-examples-order"

// annotateExamplesOrder marks each map under an `examples` key with its names
// in JavaScript's key order. Example payloads are not entered: a map in one
// is data.
func annotateExamplesOrder(node any, key string) {
	if "examples" == key {
		if named, ok := node.(*tabnas.OrderedMap); ok {
			named.Vals[examplesOrderKey] = jsKeyOrder(named.Keys)
		}
		return
	}
	if "example" == key {
		return
	}
	switch n := node.(type) {
	case *tabnas.OrderedMap:
		for _, k := range n.Keys {
			annotateExamplesOrder(n.Vals[k], k)
		}
	case []any:
		for _, item := range n {
			annotateExamplesOrder(item, "")
		}
	}
}

func addXRefsAndResolve(obj any, root map[string]any, visited map[uintptr]bool) {
	if visited == nil {
		visited = make(map[uintptr]bool)
	}

	switch v := obj.(type) {
	case map[string]any:
		ptr := reflect.ValueOf(v).Pointer()
		if visited[ptr] {
			return
		}
		visited[ptr] = true
		for _, key := range sortedKeys(v) {
			resolveRefSite(v[key], root, visited)
		}

	case []any:
		for _, item := range v {
			resolveRefSite(item, root, visited)
		}
	}
}

// The site is resolved in place, so its own keywords win and every holder of
// it sees the answer; its children are shared with the target, not copied.
func resolveRefSite(val any, root map[string]any, visited map[uintptr]bool) {
	m, _ := val.(map[string]any)
	ref, isRef := m["$ref"].(string)
	if !isRef {
		addXRefsAndResolve(val, root, visited)
		return
	}
	if resolved := resolvePointer(root, ref); resolved != nil {
		delete(m, "$ref")
		for _, k := range sortedKeys(resolved) {
			if _, has := m[k]; !has {
				m[k] = resolved[k]
			}
		}
	}
	m["x-ref"] = ref
	addXRefsAndResolve(m, root, visited)
}

// resolvePointer returns the object a pointer names, following every alias met
// on the way, so the answer does not depend on which aliases the walk has
// already resolved. A pointer that names no object, or needs itself, is nil.
func resolvePointer(root map[string]any, ref string) map[string]any {
	return resolvePointerIn(root, ref, map[string]bool{})
}

func resolvePointerIn(root map[string]any, ref string, active map[string]bool) map[string]any {
	if !strings.HasPrefix(ref, "#/") || active[ref] {
		return nil
	}
	active[ref] = true
	defer delete(active, ref)

	var node any = root
	for _, raw := range strings.Split(ref[2:], "/") {
		part := strings.ReplaceAll(strings.ReplaceAll(raw, "~1", "/"), "~0", "~")
		kid, ok := refKid(followAlias(root, node, active), part)
		if !ok {
			return nil
		}
		node = kid
	}
	m, _ := followAlias(root, node, active).(map[string]any)
	return m
}

// An alias's own keywords win over its target's. Without them the target
// itself is the answer, so references keep sharing one object.
func followAlias(root map[string]any, node any, active map[string]bool) any {
	m, _ := node.(map[string]any)
	ref, isRef := m["$ref"].(string)
	if !isRef {
		return node
	}
	target := resolvePointerIn(root, ref, active)
	if target == nil {
		return nil
	}
	if len(m) == 1 {
		return target
	}
	merged := make(map[string]any, len(target)+len(m))
	for k, v := range target {
		merged[k] = v
	}
	for k, v := range m {
		if k != "$ref" {
			merged[k] = v
		}
	}
	return merged
}

// A path key that still carries its quotes loses them. A rename that would
// collide with another key is not made.
func normalizePathKeys(keys []string) []string {
	next := make([]string, len(keys))
	for i, key := range keys {
		next[i] = unquotePathKey(key)
	}
	return keepDistinct(keys, next)
}

func unquotePathKey(key string) string {
	if len(key) < 2 || key[0] != key[len(key)-1] {
		return key
	}
	switch key[0] {
	case '\'':
		return strings.ReplaceAll(key[1:len(key)-1], "''", "'")
	case '"':
		var decoded string
		if err := json.Unmarshal([]byte(key), &decoded); err == nil {
			return decoded
		}
		return key[1 : len(key)-1]
	}
	return key
}

func keepDistinct(keys []string, next []string) []string {
	count := map[string]int{}
	for i, key := range keys {
		count[key]++
		if next[i] != key {
			count[next[i]]++
		}
	}
	out := make([]string, len(keys))
	for i, key := range keys {
		if next[i] != key && 1 < count[next[i]] {
			out[i] = key
		} else {
			out[i] = next[i]
		}
	}
	return out
}

func renameKeys(m map[string]any, keys []string, next []string) map[string]any {
	out := make(map[string]any, len(m))
	for i, key := range keys {
		out[next[i]] = m[key]
	}
	return out
}

var pathItemMethods = []string{"get", "put", "post", "delete", "options", "head", "patch", "trace"}

// colonPathKeys rewrites `/a/:b/c` to `/a/{b}/c`, for a `:b` the path item or
// one of its operations declares `in: path`. See docs/design/derived-names.md
func colonPathKeys(paths map[string]any) ([]string, []string) {
	keys := sortedKeys(paths)
	next := make([]string, len(keys))
	for i, path := range keys {
		next[i] = path
		if !strings.Contains(path, "/:") {
			continue
		}
		declared := map[string]bool{}
		collect := func(params any) {
			list, _ := params.([]any)
			for _, p := range list {
				pm, _ := p.(map[string]any)
				if name, ok := pm["name"].(string); ok && pm["in"] == "path" {
					declared[name] = true
				}
			}
		}
		if item, ok := paths[path].(map[string]any); ok {
			collect(item["parameters"])
			for _, method := range pathItemMethods {
				if op, ok := item[method].(map[string]any); ok {
					collect(op["parameters"])
				}
			}
		}
		segs := strings.Split(path, "/")
		for j, seg := range segs {
			if strings.HasPrefix(seg, ":") && declared[seg[1:]] {
				segs[j] = "{" + seg[1:] + "}"
			}
		}
		next[i] = strings.Join(segs, "/")
	}
	return keys, keepDistinct(keys, next)
}

// wellFormedUTF8 decodes as Node decodes a spec file: each maximal ill-formed
// subsequence becomes one U+FFFD.
func wellFormedUTF8(s string) string {
	if utf8.ValidString(s) {
		return s
	}
	var b strings.Builder
	for i := 0; i < len(s); {
		r, size := utf8.DecodeRuneInString(s[i:])
		if r != utf8.RuneError || 1 < size {
			b.WriteString(s[i : i+size])
			i += size
			continue
		}
		b.WriteRune(utf8.RuneError)
		i += illFormedLen(s[i:])
	}
	return b.String()
}

func illFormedLen(s string) int {
	need, lo, hi := 0, byte(0x80), byte(0xBF)
	switch lead := s[0]; {
	case 0xC2 <= lead && lead <= 0xDF:
		need = 1
	case 0xE0 <= lead && lead <= 0xEF:
		need = 2
		if lead == 0xE0 {
			lo = 0xA0
		} else if lead == 0xED {
			hi = 0x9F
		}
	case 0xF0 <= lead && lead <= 0xF4:
		need = 3
		if lead == 0xF0 {
			lo = 0x90
		} else if lead == 0xF4 {
			hi = 0x8F
		}
	}
	n := 1
	for n <= need && n < len(s) && lo <= s[n] && s[n] <= hi {
		n++
		lo, hi = 0x80, 0xBF
	}
	return n
}

func validateAliases(kind string, source string, meta map[string]string) error {
	size := yamlAliasedSize(source)
	limit := yamlAliasLimit(source)
	if limit < size {
		return fmt.Errorf("@voxgig/apidef: parse: %s: YAML aliases would expand the source to"+
			" about %.0f bytes, past the limit of %.0f (%s)",
			kind, size, limit, RelativizePath(meta["file"]))
	}
	return nil
}

func validateSource(kind string, source string, meta map[string]string) error {
	if source == "" {
		return fmt.Errorf("@voxgig/apidef: parse: %s: source must be a string (%s)",
			kind, RelativizePath(meta["file"]))
	}
	withoutComments := yamlCommentRE.ReplaceAllString(source, "")
	if strings.TrimSpace(withoutComments) == "" {
		return fmt.Errorf("@voxgig/apidef: parse: %s: source is empty (%s)",
			kind, RelativizePath(meta["file"]))
	}
	return nil
}

// FormatJsonSrc unquotes bare keys and breaks the line after `},`, only
// outside strings, so no string value is rewritten.
func FormatJsonSrc(jsonsrc string) string {
	var b strings.Builder
	n := len(jsonsrc)
	for i := 0; i < n; {
		switch ch := jsonsrc[i]; {
		case ch == '"':
			end := i + 1
			for end < n && jsonsrc[end] != '"' {
				if jsonsrc[end] == '\\' {
					end += 2
				} else {
					end++
				}
			}
			end = min(end, n)
			body := jsonsrc[i+1 : end]
			if strings.HasPrefix(jsonsrc[min(end+1, n):], ": ") && isBareKey(body) {
				b.WriteString(body + ": ")
				i = end + 3
			} else {
				b.WriteString(jsonsrc[i:min(end+1, n)])
				i = end + 1
			}
		case ch == '}' && i+1 < n && jsonsrc[i+1] == ',':
			b.WriteString("}\n")
			i += 2
		default:
			b.WriteByte(ch)
			i++
		}
	}
	return b.String()
}

// ToJSON serialises a value to a JSON string, handling circular references.
func ToJSON(val any) string {
	safe := util.Decircular(val)
	b, err := json.MarshalIndent(safe, "", "  ")
	if err != nil {
		return "{}"
	}
	return string(b)
}

// ToJSONOrdered serialises like ToJSON but at every map level emits
// non-`$`-suffixed keys alphabetically first, then `$`-suffixed keys
// alphabetically. Mirrors the output ordering produced by JSON.stringify
// over a TS map cleaned by transform/clean (alphabetical, with `key$`
// appended afterwards by jostraca's `each`).
func ToJSONOrdered(val any) string {
	var buf strings.Builder
	safe := util.Decircular(val)
	writeOrdered(&buf, safe, 0)
	return buf.String()
}

func writeOrdered(buf *strings.Builder, val any, indent int) {
	switch v := val.(type) {
	case map[string]any:
		writeOrderedMap(buf, v, indent)
	case []any:
		writeOrderedArr(buf, v, indent)
	default:
		b, err := json.Marshal(val)
		if err != nil {
			buf.WriteString("null")
			return
		}
		buf.Write(b)
	}
}

func writeOrderedMap(buf *strings.Builder, m map[string]any, indent int) {
	if len(m) == 0 {
		buf.WriteString("{}")
		return
	}
	var plain, dollar []string
	for k := range m {
		if strings.HasSuffix(k, "$") {
			dollar = append(dollar, k)
		} else {
			plain = append(plain, k)
		}
	}
	sortUTF16(plain)
	sortUTF16(dollar)
	keys := append(plain, dollar...)

	buf.WriteString("{\n")
	pad := strings.Repeat("  ", indent+1)
	for i, k := range keys {
		kb, _ := json.Marshal(k)
		buf.WriteString(pad)
		buf.Write(kb)
		buf.WriteString(": ")
		writeOrdered(buf, m[k], indent+1)
		if i < len(keys)-1 {
			buf.WriteString(",")
		}
		buf.WriteString("\n")
	}
	buf.WriteString(strings.Repeat("  ", indent))
	buf.WriteString("}")
}

func writeOrderedArr(buf *strings.Builder, a []any, indent int) {
	if len(a) == 0 {
		buf.WriteString("[]")
		return
	}
	buf.WriteString("[\n")
	pad := strings.Repeat("  ", indent+1)
	for i, v := range a {
		buf.WriteString(pad)
		writeOrdered(buf, v, indent+1)
		if i < len(a)-1 {
			buf.WriteString(",")
		}
		buf.WriteString("\n")
	}
	buf.WriteString(strings.Repeat("  ", indent))
	buf.WriteString("]")
}
