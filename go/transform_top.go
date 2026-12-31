/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"encoding/json"
	"golang.org/x/net/idna"
	"maps"
	neturl "net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var apiWordRe = regexp.MustCompile(`(?i)\bapi\b`)

// TopTransform sets API info and servers from the definition.
func TopTransform(ctx *ApiDefContext) (*TransformResult, error) {
	kit := getKit(ctx)
	def := ctx.Def

	info, _ := stringifyInfoScalars(def["info"]).(map[string]any)
	if info == nil {
		info = map[string]any{}
	}
	kit["info"] = info
	servers, _ := stringifyInfoScalars(def["servers"]).([]any)
	if servers == nil {
		servers = []any{}
	}
	info["servers"] = servers
	info["description"] = ensureDescription(info)

	// Swagger 2.0
	if host, ok := def["host"].(string); ok {
		scheme := "https"
		if schemes, ok := def["schemes"].([]any); ok && len(schemes) > 0 {
			if s, ok := schemes[0].(string); ok {
				scheme = s
			}
		}
		basePath, _ := def["basePath"].(string)
		host = strings.TrimRight(host, "/")
		basePath = strings.Trim(basePath, "/")
		url := scheme + "://" + host
		if basePath != "" {
			url += "/" + basePath
		}
		infoMap := kit["info"].(map[string]any)
		serversList, _ := infoMap["servers"].([]any)
		infoMap["servers"] = append(serversList, map[string]any{"url": url})
	}

	normalizeServers(ctx, kit)
	infoMap, _ := kit["info"].(map[string]any)
	defServers, _ := infoMap["servers"].([]any)
	infoMap["servers"] = withGuideServers(defServers, ctx.Guide)
	ensureServer(ctx, kit)

	infoMap, _ = kit["info"].(map[string]any)
	infoServers, _ := infoMap["servers"].([]any)

	var security *securityInfo
	unsecured := false
	given := guidedDef(def, ctx.Guide)
	if true == def["graphql"] {
		// A GraphQL schema declares no HTTP auth, so only the auth option sets it.
		if auth := ctx.Opts.Auth; auth != nil {
			if auth.Active != nil && !*auth.Active {
				unsecured = true
			} else {
				name := graphqlScheme(auth)
				security = &securityInfo{
					scheme: map[string]any{name: map[string]any{
						"type":   optionOr(auth.Type, "apiKey"),
						"in":     optionOr(auth.In, "header"),
						"name":   optionOr(auth.Name, "Authorization"),
						"prefix": optionOr(auth.Prefix, ""),
					}},
					requirement: [][]string{{name}},
				}
			}
		}
		if guideRequires(ctx.Guide) {
			option := map[string]any{}
			if security != nil {
				option = security.scheme
			}
			security = resolveSecurity(def, ctx.Guide, option)
		}
	} else if !specDeclaresAuth(given) {
		unsecured = true
	} else {
		security = resolveSecurity(def, ctx.Guide, nil)
	}

	// A scheme the guide declares secures even an API the definition leaves open.
	if security = withGuideSecurity(security, ctx.Guide, def); security != nil {
		var server any
		if 0 < len(infoServers) {
			server = infoServers[0]
		}
		withExchanges(ctx, given, security, server)
		infoMap["scheme"] = security.scheme
		infoMap["requirement"] = security.requirement
	} else if unsecured {
		infoMap["auth"] = false
	}

	declared := declaresScheme(def, ctx.Guide)
	infoMap["credential"] = credentialCounts(def, ctx.Guide, declared, infoMap["auth"])

	if leave := leaveCounts(def, ctx.Guide, declared); leave != nil {
		infoMap["leave"] = leave
	}

	warnIgnoredHeaders(ctx, def)
	warnDuplicateParams(ctx, def)

	if summary, ok := resolveSummary(def); ok {
		infoMap["summary"] = summary
	}
	if website, ok := resolveWebsite(def, infoServers); ok {
		infoMap["website"] = website
	}

	return &TransformResult{OK: true, Msg: "top"}, nil
}

func optionOr(v *string, dflt string) string {
	if v == nil {
		return dflt
	}
	return *v
}

var operationMethods = []string{"get", "put", "post", "delete", "options", "head", "patch", "trace"}

// securityInfo mirrors the TypeScript Security: each scheme a set names, by
// name, and the sets in order.
type securityInfo struct {
	scheme      map[string]any
	requirement [][]string
}

// resolveSecurity mirrors ts/src/transform/top.ts.
func resolveSecurity(def, guide, option map[string]any) *securityInfo {
	given := guidedDef(def, guide)
	own := map[string]any{}
	if guideRequires(guide) {
		own, _ = guide["security"].(map[string]any)
	}
	defined := option
	if option == nil {
		defined = securitySchemes(def)
	}
	lists := operationSecurity(given)
	if 0 == len(lists) {
		if global, ok := given["security"].([]any); ok {
			lists = [][]any{global}
		}
	}

	primary, ok := primaryAmong(given, defined, own)
	requirement := schemeSets(lists, declaredIn(joined(defined, own)))
	if ok {
		requirement = primaryFirst(requirement, primary)
	}
	if 0 == len(requirement) {
		if !ok {
			return nil
		}
		requirement = [][]string{{primary}}
	}

	scheme := map[string]any{}
	for _, set := range requirement {
		for _, name := range set {
			if _, ok := scheme[name]; ok {
				continue
			}
			if entry, ok := own[name].(map[string]any); ok {
				scheme[name] = guideScheme(def, entry)
			} else if option != nil {
				scheme[name] = option[name]
			} else {
				scheme[name] = describeScheme(def, defined[name].(map[string]any))
			}
		}
	}
	return &securityInfo{scheme: scheme, requirement: requirement}
}

func joined(schemes, guided map[string]any) map[string]any {
	out := map[string]any{}
	maps.Copy(out, schemes)
	maps.Copy(out, guided)
	return out
}

// primaryFirst mirrors ts/src/transform/top.ts.
func primaryFirst(sets [][]string, primary string) [][]string {
	at := -1
	for i, set := range sets {
		if 1 == len(set) && primary == set[0] {
			at = i
			break
		}
	}
	if -1 == at {
		for i, set := range sets {
			if slices.Contains(set, primary) {
				at = i
				break
			}
		}
	}
	if 0 >= at {
		return sets
	}
	out := [][]string{sets[at]}
	out = append(out, sets[:at]...)
	return append(out, sets[at+1:]...)
}

func primaryScheme(def map[string]any) (string, bool) {
	return primaryAmong(def, securitySchemes(def), nil)
}

// primaryAmong mirrors primaryScheme of ts/src/transform/top.ts.
func primaryAmong(def, schemes, guided map[string]any) (string, bool) {
	declared := declaredIn(joined(schemes, guided))

	firsts := map[string]bool{}
	for _, reqs := range operationSecurity(def) {
		if name, ok := firstSingleScheme(reqs, declared); ok {
			firsts[name] = true
		}
	}

	name, found := "", false
	if 1 == len(firsts) {
		for first := range firsts {
			name, found = first, true
		}
	}
	if !found {
		name, found = firstSingleScheme(def["security"], declared)
	}
	if !found {
		name, found = firstDeclared(def, schemes)
	}
	if !found || !declared(name) {
		return "", false
	}
	return name, true
}

func securitySchemes(def map[string]any) map[string]any {
	components, _ := def["components"].(map[string]any)
	schemes := components["securitySchemes"]
	if schemes == nil {
		schemes = def["securityDefinitions"]
	}
	out, _ := schemes.(map[string]any)
	return out
}

func declaredIn(schemes map[string]any) func(string) bool {
	return func(name string) bool {
		_, ok := schemes[name].(map[string]any)
		return ok
	}
}

func operationSecurity(def map[string]any) [][]any {
	out := [][]any{}
	paths, _ := def["paths"].(map[string]any)
	for _, path := range sortedKeys(paths) {
		item, _ := paths[path].(map[string]any)
		for _, method := range operationMethods {
			op, _ := item[method].(map[string]any)
			if op == nil {
				continue
			}
			reqs, ok := op["security"].([]any)
			if !ok {
				reqs, ok = def["security"].([]any)
			}
			if ok {
				out = append(out, reqs)
			}
		}
	}
	return out
}

func schemeSet(req any) []string {
	m, _ := req.(map[string]any)
	return sortedKeys(m)
}

func firstSingleScheme(reqs any, declared func(string) bool) (string, bool) {
	list, _ := reqs.([]any)
	for _, req := range list {
		if names := schemeSet(req); 1 == len(names) && declared(names[0]) {
			return names[0], true
		}
	}
	return "", false
}

func setKey(names []string) string {
	b, _ := json.Marshal(names)
	return string(b)
}

// schemeSets mirrors ts/src/transform/top.ts.
func schemeSets(lists [][]any, declared func(string) bool) [][]string {
	seen := map[string]bool{}
	out := [][]string{}
	for _, reqs := range lists {
		for _, req := range reqs {
			names := schemeSet(req)
			if 0 == len(names) || !allDeclared(names, declared) || seen[setKey(names)] {
				continue
			}
			seen[setKey(names)] = true
			out = append(out, names)
		}
	}
	return out
}

func allDeclared(names []string, declared func(string) bool) bool {
	for _, name := range names {
		if !declared(name) {
			return false
		}
	}
	return true
}

// firstDeclared is the TypeScript's Object.keys(schemes)[0], in the order
// Parse recorded; a definition built some other way has none to keep.
func firstDeclared(def map[string]any, schemes map[string]any) (string, bool) {
	order, _ := def[schemeOrderKey].([]string)
	if raw, ok := def[schemeOrderKey].([]any); ok {
		for _, name := range raw {
			if s, ok := name.(string); ok {
				order = append(order, s)
			}
		}
	}
	for _, name := range order {
		if _, ok := schemes[name]; ok {
			return name, true
		}
	}
	if keys := jsKeyOrder(sortedKeys(schemes)); 0 < len(keys) {
		return keys[0], true
	}
	return "", false
}

func describeScheme(def map[string]any, scheme map[string]any) map[string]any {
	orDefault := func(v any, dflt string) any {
		if v == nil {
			return dflt
		}
		return v
	}
	lower := func(v any) string {
		s, _ := v.(string)
		return strings.ToLower(s)
	}

	out := map[string]any{
		"type":   orDefault(scheme["type"], ""),
		"in":     orDefault(scheme["in"], "header"),
		"name":   orDefault(scheme["name"], "Authorization"),
		"prefix": "",
	}

	switch lower(scheme["type"]) {
	case "http":
		word, _ := scheme["scheme"].(string)
		word = asciiLower(word)
		if "" != word {
			out["http"] = word
		}
		if "basic" == word {
			out["prefix"] = "Basic"
		} else {
			out["prefix"] = "Bearer"
		}
	case "basic":
		out["prefix"] = "Basic"
	case "oauth2", "openidconnect":
		out["in"] = "header"
		out["name"] = "Authorization"
		out["prefix"] = "Bearer"
	case "apikey":
		if "header" == lower(out["in"]) && "authorization" == lower(out["name"]) {
			prefix := findAuthPrefix(scheme["description"])
			if "" == prefix {
				info, _ := def["info"].(map[string]any)
				prefix = findAuthPrefix(info["description"])
			}
			out["prefix"] = prefix
		}
	}

	return out
}

func definedScheme(def map[string]any, name string) map[string]any {
	scheme, _ := securitySchemes(def)[name].(map[string]any)
	return scheme
}

// withGuideSecurity mirrors ts/src/transform/top.ts.
func withGuideSecurity(security *securityInfo, guide map[string]any, def map[string]any) *securityInfo {
	declared, _ := guide["security"].(map[string]any)
	names := []string{}
	for _, name := range sortedKeys(declared) {
		if _, ok := declared[name].(map[string]any); ok {
			names = append(names, name)
		}
	}
	primary := []string{}
	for _, name := range names {
		if true == declared[name].(map[string]any)["primary"] {
			primary = append(primary, name)
			break
		}
	}

	out := &securityInfo{scheme: map[string]any{}, requirement: [][]string{}}
	seen := map[string]bool{}
	add := func(set []string, describe func(string) map[string]any) {
		if seen[setKey(set)] {
			return
		}
		seen[setKey(set)] = true
		out.requirement = append(out.requirement, set)
		for _, name := range set {
			if _, ok := out.scheme[name]; !ok {
				out.scheme[name] = describe(name)
			}
		}
	}
	fromGuide := func(name string) map[string]any {
		return guideScheme(def, declared[name].(map[string]any))
	}
	accepted := [][]string{}
	if security != nil {
		accepted = security.requirement
	}
	held := map[string]bool{}
	if guideRequires(guide) {
		for _, set := range accepted {
			for _, name := range set {
				held[name] = true
			}
		}
	}

	for _, name := range primary {
		if held[name] {
			accepted = primaryFirst(accepted, name)
		} else {
			add([]string{name}, fromGuide)
		}
	}
	for _, set := range accepted {
		add(set, func(name string) map[string]any {
			return security.scheme[name].(map[string]any)
		})
	}
	for _, name := range names {
		if !held[name] {
			add([]string{name}, fromGuide)
		}
	}

	for _, set := range serverSets(guide, def) {
		held, describable := true, true
		for _, name := range set {
			if _, ok := out.scheme[name]; !ok {
				held = false
				describable = describable && definedScheme(def, name) != nil
			}
		}
		if !held && describable {
			add(set, func(name string) map[string]any {
				return describeScheme(def, definedScheme(def, name))
			})
		}
	}

	if 0 == len(out.requirement) {
		return nil
	}
	return out
}

func guideScheme(def map[string]any, entry map[string]any) map[string]any {
	if "hmac" != entry["type"] {
		return describeScheme(def, entry)
	}
	out := map[string]any{"type": "hmac"}
	if hmac, ok := entry["hmac"].(map[string]any); ok {
		out["hmac"] = deepCopyMap(hmac)
	}
	return out
}

func serverSets(guide map[string]any, def map[string]any) [][]string {
	servers, _ := guide["server"].(map[string]any)
	declared := guideDeclares(guide, def)
	seen := []string{}
	out := [][]string{}
	for _, name := range sortedKeys(servers) {
		entry, _ := servers[name].(map[string]any)
		if scheme, ok := entry["scheme"].(string); ok && !slices.Contains(seen, scheme) {
			seen = append(seen, scheme)
			out = append(out, setNames(scheme, declared))
		}
	}
	return out
}

func guideDeclares(guide map[string]any, def map[string]any) func(string) bool {
	security, _ := guide["security"].(map[string]any)
	return func(name string) bool {
		_, guided := security[name]
		return definedScheme(def, name) != nil || guided
	}
}

const setJoin = "+"

// setNames mirrors ts/src/transform/top.ts.
func setNames(scheme string, declared func(string) bool) []string {
	if declared(scheme) {
		return []string{scheme}
	}
	names := []string{}
	for _, name := range strings.Split(scheme, setJoin) {
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	sortUTF16(names)
	return names
}

// withExchanges mirrors ts/src/transform/top.ts.
func withExchanges(ctx *ApiDefContext, def map[string]any, security *securityInfo, server any) {
	done := map[string]bool{}
	for _, set := range security.requirement {
		for _, name := range set {
			if done[name] {
				continue
			}
			done[name] = true
			if exchange := declaredExchange(ctx, def, name, server); exchange != nil {
				security.scheme[name].(map[string]any)["exchange"] = exchange
			}
		}
	}

	primary, ok := primaryScheme(def)
	if !ok {
		return
	}
	described, held := security.scheme[primary].(map[string]any)
	if held && described["exchange"] != nil {
		return
	}
	found := findAuthExchange(def)
	if found == nil {
		return
	}
	if held {
		described["exchange"] = found
	} else if ctx.Warn != nil {
		method, _ := found["method"].(string)
		path, _ := found["path"].(string)
		ctx.Warn.Warn(map[string]any{
			"note": "the token exchange `" + method + " /" + path + "` goes to scheme `" +
				primary + "`, which no operation accepts: no exchange is taken from it",
		})
	}
}

// withGuideServers mirrors ts/src/transform/top.ts.
func withGuideServers(servers []any, guide map[string]any) []any {
	declared, _ := guide["server"].(map[string]any)
	out := append([]any{}, servers...)

	for _, name := range sortedKeys(declared) {
		entry, _ := declared[name].(map[string]any)
		given, ok := entry["url"].(string)
		if !ok {
			continue
		}
		braced, names := singleBraces(given)
		url := withScheme(braced)
		settings := map[string]any{"name": name}
		for _, key := range []string{"description", "scheme"} {
			if value, ok := entry[key].(string); ok {
				settings[key] = value
			}
		}

		named := false
		for i, item := range out {
			server, _ := item.(map[string]any)
			if serverURL, ok := server["url"].(string); ok && serverURLKey(serverURL) == serverURLKey(url) {
				merged := maps.Clone(server)
				maps.Copy(merged, settings)
				out[i] = merged
				named = true
			}
		}
		if !named {
			added := map[string]any{"url": url}
			maps.Copy(added, settings)
			if 0 < len(names) {
				declareVariables(added, names)
			}
			out = append(out, added)
		}
	}

	return out
}

func serverURLKey(url string) string {
	return strings.TrimRight(url, "/")
}

var hmacTokens = []string{
	"method", "path", "query", "host", "contenttype", "nonce", "timestamp", "bodyhash", "id",
	"signature",
}

var templateTokenRE = regexp.MustCompile(`\{([^{}]*)\}`)

// templateTokens mirrors ts/src/transform/top.ts.
func templateTokens(template string) []string {
	out := []string{}
	for _, match := range templateTokenRE.FindAllStringSubmatch(template, -1) {
		out = append(out, match[1])
	}
	return out
}

func guideError(parts ...string) string {
	return "@voxgig/apidef: guide: " + strings.Join(parts, ": ")
}

func tick(name string) string {
	return "`" + name + "`"
}

// guideDeclarationErrors mirrors ts/src/transform/top.ts.
func guideDeclarationErrors(guide map[string]any, def map[string]any, auth *ApiDefAuthOption) []string {
	errs := []string{}
	security, _ := guide["security"].(map[string]any)
	servers, _ := guide["server"].(map[string]any)
	declared := guideDeclares(guide, def)

	names := sortedKeys(security)
	for _, name := range names {
		where := "security scheme " + tick(name)
		if definedScheme(def, name) != nil {
			errs = append(errs, guideError(where, "the definition declares this scheme already"))
		}
		entry, _ := security[name].(map[string]any)
		if "hmac" == entry["type"] {
			hmac, _ := entry["hmac"].(map[string]any)
			errs = append(errs, templateErrors(where, "value", hmac["value"])...)
			errs = append(errs, templateErrors(where, "sign", hmac["sign"])...)
		}
	}

	primaries := []string{}
	for _, name := range names {
		if entry, _ := security[name].(map[string]any); true == entry["primary"] {
			primaries = append(primaries, tick(name))
		}
	}
	if 1 < len(primaries) {
		errs = append(errs, guideError("more than one security scheme is primary: "+
			strings.Join(primaries, ", ")))
	}

	urls := map[string]string{}
	for _, name := range sortedKeys(servers) {
		entry, _ := servers[name].(map[string]any)
		where := "server " + tick(name)
		if given, ok := entry["url"].(string); !ok {
			errs = append(errs, guideError(where,
				"no url, so it neither names a server of the definition nor adds one"))
		} else if first, seen := urls[serverURLKey(withScheme(given))]; seen {
			errs = append(errs, guideError(where,
				"url "+tick(given)+" is also the url of server "+tick(first)))
		} else {
			urls[serverURLKey(withScheme(given))] = name
		}

		if scheme, ok := entry["scheme"].(string); ok {
			errs = append(errs, serverSchemeErrors(where, scheme, declared)...)
		}
	}

	leave, _ := guide["leave"].(map[string]any)
	cred, _ := leave["credential"].(map[string]any)
	held, _ := cred["except"].([]any)
	seen := map[string]bool{}
	for _, value := range held {
		scheme, ok := value.(string)
		if !ok || seen[scheme] {
			continue
		}
		seen[scheme] = true
		if !declared(scheme) {
			errs = append(errs, guideError("leave", "credential", "scheme "+tick(scheme)+
				" is not a security scheme the definition or the guide declares"))
		}
	}

	option := ""
	if true == def["graphql"] && auth != nil {
		option = graphqlScheme(auth)
	}
	require, _ := guide["require"].([]any)
	seen = map[string]bool{}
	for _, req := range require {
		for _, scheme := range schemeSet(req) {
			if seen[scheme] {
				continue
			}
			seen[scheme] = true
			if !declared(scheme) && scheme != option {
				errs = append(errs, guideError("require", "scheme "+tick(scheme)+
					" is not a security scheme the definition or the guide declares"))
			}
		}
	}

	for _, err := range append(linkErrors(guide), partsErrors(guide)...) {
		errs = append(errs, guideError(err))
	}

	return errs
}

// graphqlScheme mirrors ts/src/transform/top.ts, with an empty name for none.
func graphqlScheme(auth *ApiDefAuthOption) string {
	if auth.Active != nil && !*auth.Active {
		return ""
	}
	return optionOr(auth.Scheme, "apikey")
}

// serverSchemeErrors mirrors ts/src/transform/top.ts.
func serverSchemeErrors(where string, scheme string, declared func(string) bool) []string {
	if declared(scheme) {
		return []string{}
	}
	if !strings.Contains(scheme, setJoin) {
		return []string{guideError(where, "scheme "+tick(scheme)+
			" is not a security scheme the definition or the guide declares")}
	}
	given := strings.Split(scheme, setJoin)
	errs := []string{}
	seen := map[string]bool{}
	for _, name := range given {
		if seen[name] {
			continue
		}
		seen[name] = true
		count := 0
		for _, part := range given {
			if part == name {
				count++
			}
		}
		switch {
		case "" == name:
			errs = append(errs, guideError(where, "scheme "+tick(scheme)+" joins an empty name"))
		case 1 < count:
			errs = append(errs, guideError(where, "scheme "+tick(scheme)+" names "+tick(name)+
				" more than once"))
		case !declared(name):
			errs = append(errs, guideError(where, "scheme "+tick(scheme)+" names "+tick(name)+
				", which is not a security scheme the definition or the guide declares"))
		}
	}
	return errs
}

func templateErrors(where string, field string, template any) []string {
	text, ok := template.(string)
	if !ok {
		return []string{guideError(where, "hmac."+field+" is not a template string")}
	}
	errs := []string{}
	seen := map[string]bool{}
	for _, token := range templateTokens(text) {
		if seen[token] {
			continue
		}
		seen[token] = true
		if !slices.Contains(hmacTokens, token) {
			errs = append(errs, guideError(where, "hmac."+field+" names the unknown token {"+token+
				"}; the tokens are "+strings.Join(hmacTokens[:len(hmacTokens)-1], ", ")+" and "+
				hmacTokens[len(hmacTokens)-1]))
		} else if "sign" == field && "signature" == token {
			errs = append(errs, guideError(where, "hmac.sign names {signature}, which only hmac.value may name"))
		}
	}
	return errs
}

// The TypeScript's \s, and the ASCII-only case folding of its i flag: Go's
// own \s and (?i) both differ outside ASCII.
const jsSpaceClass = `\t\n\v\f\r \x{a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}`

func foldASCII(word string) string {
	var b strings.Builder
	for _, c := range word {
		if 'a' <= c && c <= 'z' {
			b.WriteString("[" + strings.ToUpper(string(c)) + string(c) + "]")
		} else {
			b.WriteString(regexp.QuoteMeta(string(c)))
		}
	}
	return b.String()
}

var authSchemeWordRE = `\b(` + foldASCII("bearer") + `|` + foldASCII("oauth") + `2?|` +
	foldASCII("token") + `|` + foldASCII("basic") + `)\b`

var authPrefixExplicitRE = regexp.MustCompile(
	`Authorization:[ \t]*([A-Za-z][A-Za-z0-9._-]{0,14})[ \t]+` +
		`(?:<[^>\n]+>|\{[^}\n]+\}|\$[A-Za-z_][A-Za-z0-9_]*|[Yy][Oo][Uu][Rr][A-Za-z0-9_-]*|[A-Za-z0-9._~+/=-]{8,})`)

var authPrefixExampleRE = regexp.MustCompile(
	`(?:` + foldASCII("example") + `|` + foldASCII("e.g.") + `)[:` + jsSpaceClass + `][^\n]{0,20}?` +
		authSchemeWordRE + `[ \t]+(?:<[^>\n]+>|\{[^}\n]+\}|[A-Za-z0-9._~+/=-]{6,})`)

var authPrefixNamedRE = regexp.MustCompile(
	authSchemeWordRE + `[ \t]+(?:` + foldASCII("scheme") + `|` + foldASCII("authentication") +
		`|` + foldASCII("auth") + `\b|` + foldASCII("credential") + `[Ss]?)`)

// findAuthPrefix mirrors ts/src/transform/top.ts, answering "" for none.
func findAuthPrefix(v any) string {
	text, _ := v.(string)
	if "" == text {
		return ""
	}
	text = utf16Units(text)

	if m := authPrefixExplicitRE.FindStringSubmatch(text); m != nil {
		return m[1]
	}
	if m := authPrefixExampleRE.FindStringSubmatch(text); m != nil {
		return canonAuthScheme(m[1])
	}
	if m := authPrefixNamedRE.FindStringSubmatch(text); m != nil {
		return canonAuthScheme(m[1])
	}
	return ""
}

// utf16Units widens each supplementary character into a pair of units no
// pattern matches, so a bounded repeat counts code units as the TypeScript does.
func utf16Units(text string) string {
	var b strings.Builder
	for _, r := range text {
		if 0xFFFF < r {
			b.WriteString("")
		} else {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func canonAuthScheme(word string) string {
	w := strings.ToLower(word)
	switch {
	case strings.HasPrefix(w, "oauth"):
		return "OAuth"
	case "bearer" == w:
		return "Bearer"
	case "token" == w:
		return "Token"
	case "basic" == w:
		return "Basic"
	}
	return word
}

// specDeclaresAuth mirrors ts/src/transform/top.ts.
func specDeclaresAuth(def map[string]any) bool {
	nonEmpty := func(v any) bool {
		switch x := v.(type) {
		case map[string]any:
			return 0 < len(x)
		case []any:
			return 0 < len(x)
		}
		return false
	}

	components, _ := def["components"].(map[string]any)
	if nonEmpty(components["securitySchemes"]) || nonEmpty(def["securityDefinitions"]) {
		return true
	}

	// `[{}]` asks for nothing.
	names := func(security any) bool {
		list, _ := security.([]any)
		return slices.ContainsFunc(list, nonEmpty)
	}

	if names(def["security"]) {
		return true
	}

	paths, _ := def["paths"].(map[string]any)
	for _, item := range paths {
		ops, _ := item.(map[string]any)
		for _, op := range ops {
			opMap, _ := op.(map[string]any)
			if names(opMap["security"]) {
				return true
			}
		}
	}

	return false
}

// declaresScheme mirrors ts/src/transform/top.ts.
func declaresScheme(def map[string]any, guide map[string]any) bool {
	if specDeclaresAuth(guidedDef(def, guide)) {
		return true
	}
	declared, _ := guide["security"].(map[string]any)
	for _, entry := range declared {
		if _, ok := entry.(map[string]any); ok {
			return true
		}
	}
	return false
}

// findAuthExchange mirrors ts/src/transform/top.ts.
func findAuthExchange(def map[string]any) map[string]any {
	if !specSecuredByDefault(def) {
		return nil
	}

	paths, _ := def["paths"].(map[string]any)
	for _, path := range sortedKeys(paths) {
		item, _ := paths[path].(map[string]any)
		for _, method := range sortedKeys(item) {
			mdef, _ := item[method].(map[string]any)
			if mdef == nil {
				continue
			}
			op := maps.Clone(mdef)
			op["method"] = strings.ToUpper(method)
			found := authExchangeOp(op, true)
			if found == nil {
				continue
			}
			out := map[string]any{
				"path":     strings.TrimLeft(path, "/"),
				"method":   strings.ToUpper(method),
				"response": found["response"],
			}
			if found["request"] != nil {
				out["request"] = found["request"]
			}
			return out
		}
	}

	return nil
}

// declaredExchange mirrors ts/src/transform/top.ts.
func declaredExchange(ctx *ApiDefContext, def map[string]any, schemeName string, server any) map[string]any {
	flow := clientCredentialsFlow(securitySchemes(def)[schemeName])
	if flow == nil {
		return nil
	}

	tokenURL, _ := flow["tokenUrl"].(string)
	tokenURL = jsTrim(tokenURL)
	target := tokenTarget(tokenURL, server)
	if target == nil {
		if ctx.Warn != nil {
			reason := "with no token URL"
			if "" != tokenURL {
				reason = "whose token URL `" + tokenURL + "` resolves to neither a path under the server URL `" +
					serverURL(server) + "` nor an absolute http(s) URL, with every variable filled"
			}
			ctx.Warn.Warn(map[string]any{
				"note": "oauth2 scheme `" + schemeName + "` declares a client-credentials flow " + reason +
					": no exchange is taken from it",
			})
		}
		return nil
	}

	out := map[string]any{
		"grant":    "client_credentials",
		"method":   "POST",
		"response": "access_token",
	}
	scopes := []string{}
	for _, name := range requiredScopes(def, schemeName) {
		if declaresScope(flow, name) {
			scopes = append(scopes, name)
		} else if ctx.Warn != nil {
			ctx.Warn.Warn(map[string]any{
				"note": "oauth2 scheme `" + schemeName + "` is required with scope `" + name +
					"`, which its client-credentials flow does not declare: the exchange does not request it",
			})
		}
	}
	if scope := strings.Join(scopes, " "); "" != scope {
		out["scope"] = scope
	}
	maps.Copy(out, target)
	return out
}

// clientCredentialsFlow mirrors ts/src/transform/top.ts.
func clientCredentialsFlow(scheme any) map[string]any {
	declared, _ := scheme.(map[string]any)
	if kind, ok := declared["type"].(string); !ok || "oauth2" != strings.ToLower(kind) {
		return nil
	}
	if flows, ok := declared["flows"].(map[string]any); ok {
		flow, _ := flows["clientCredentials"].(map[string]any)
		return flow
	}
	if "application" == declared["flow"] {
		return declared
	}
	return nil
}

// declaresScope mirrors ts/src/transform/top.ts.
func declaresScope(flow map[string]any, name string) bool {
	declared, _ := flow["scopes"].(map[string]any)
	_, ok := declared[name]
	return ok && "$ref" != name && "x-ref" != name
}

// requiredScopes mirrors ts/src/transform/top.ts.
func requiredScopes(def map[string]any, schemeName string) []string {
	lists := operationSecurity(def)
	if 0 == len(lists) {
		global, _ := def["security"].([]any)
		lists = [][]any{global}
	}
	seen := map[string]bool{}
	scopes := []string{}
	for _, reqs := range lists {
		for _, req := range reqs {
			declared, _ := req.(map[string]any)
			named, _ := declared[schemeName].([]any)
			for _, scope := range named {
				if name, ok := scope.(string); ok && "" != name && !seen[name] {
					seen[name] = true
					scopes = append(scopes, name)
				}
			}
		}
	}
	sortUTF16(scopes)
	return scopes
}

func serverURL(server any) string {
	declared, _ := server.(map[string]any)
	url, _ := declared["url"].(string)
	return url
}

var (
	urlAuthorityRE   = regexp.MustCompile(`^([A-Za-z][A-Za-z0-9+.-]*:|\{[^{}]+\}:)?//[^/?#]*`)
	originRE         = regexp.MustCompile(`^([A-Za-z][A-Za-z0-9+.-]*:|\{[^{}]+\}:)?//([^/?#]*)$`)
	digitsRE         = regexp.MustCompile(`^[0-9]+$`)
	uriSchemeRE      = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9+.-]*:`)
	httpAuthorityRE  = regexp.MustCompile(`^[Hh][Tt][Tt][Pp][Ss]?://[^/?#]`)
	serverVariableRE = regexp.MustCompile(`\{([^{}]+)\}`)
	defaultPorts     = map[string]string{"http:": "80", "https:": "443"}
)

// tokenTarget mirrors ts/src/transform/top.ts.
func tokenTarget(tokenURL string, server any) map[string]any {
	declared, _ := server.(map[string]any)
	ref := withDefaults(jsTrim(tokenURL), declared["variables"])
	if "" == ref {
		return nil
	}
	base := withDefaults(jsTrim(serverURL(server)), declared["variables"])
	target := resolveReference(base, ref)
	if path, ok := pathUnder(target, base); ok {
		if strings.ContainsAny(path, "{}") {
			return nil
		}
		return map[string]any{"path": path}
	}
	if !httpAuthorityRE.MatchString(target) || strings.ContainsAny(target, "{}") {
		return nil
	}
	colon := strings.Index(target, ":")
	return map[string]any{"url": asciiLower(target[:colon]) + target[colon:]}
}

func withDefaults(url string, variables any) string {
	declared, _ := variables.(map[string]any)
	return serverVariableRE.ReplaceAllStringFunc(url, func(whole string) string {
		variable, _ := declared[whole[1:len(whole)-1]].(map[string]any)
		if value, ok := variable["default"].(string); ok && "" != value {
			return value
		}
		return whole
	})
}

// pointServers mirrors ts/src/transform/top.ts.
func pointServers(def map[string]any, path string, method string, warn func(note string)) []any {
	paths, _ := def["paths"].(map[string]any)
	item, isItem := paths[path].(map[string]any)
	if def["swagger"] != nil || !isItem {
		return nil
	}
	op, _ := item[strings.ToLower(method)].(map[string]any)
	levels := []struct {
		servers any
		where   string
	}{
		{op["servers"], tick(strings.ToUpper(method) + " " + path)},
		{item["servers"], "path " + tick(path)},
	}
	for _, level := range levels {
		declared, _ := level.servers.([]any)
		read := []any{}
		for _, server := range declared {
			if out := pointServer(server, level.where, warn); out != nil {
				read = append(read, out)
			}
		}
		if 0 < len(read) {
			return read
		}
	}
	return nil
}

// pointServer mirrors ts/src/transform/top.ts.
func pointServer(entry any, where string, warn func(note string)) map[string]any {
	server, _ := entry.(map[string]any)
	given, _ := server["url"].(string)
	given = jsTrim(given)
	if "" == given {
		return nil
	}
	url, names := singleBraces(given)
	out := map[string]any{"url": url}
	if description, ok := stringifyInfoScalars(server["description"]).(string); ok {
		out["description"] = description
	}
	if variables, ok := server["variables"].(map[string]any); ok {
		out["variables"] = stringifyInfoScalars(variables)
	}
	if 0 < len(names) {
		declareVariables(out, names)
	}
	template := withScheme(url)
	url = withScheme(withDefaults(url, out["variables"]))
	out["url"] = url
	if template != url {
		out["template"] = template
	}
	left := []string{}
	for _, match := range serverVariableRE.FindAllStringSubmatch(url, -1) {
		if !slices.Contains(left, tick(match[1])) {
			left = append(left, tick(match[1]))
		}
	}
	if 0 < len(left) && warn != nil {
		warn("server URL " + tick(given) + " of " + where + " has no default for " +
			strings.Join(left, ", ") + ": taken as " + tick(url))
	}
	return out
}

type urlParts struct {
	origin, path, suffix string
}

// splitURL mirrors ts/src/transform/top.ts.
func splitURL(url string) urlParts {
	origin := urlAuthorityRE.FindString(url)
	if "" == origin {
		if lead := leadingVariableRE.FindStringSubmatch(url); lead != nil {
			origin = "{" + lead[1] + "}"
		}
	}
	rest := url[len(origin):]
	if at := strings.IndexAny(rest, "?#"); 0 <= at {
		return urlParts{origin, rest[:at], rest[at:]}
	}
	return urlParts{origin, rest, ""}
}

// resolveReference mirrors ts/src/transform/top.ts.
func resolveReference(base string, ref string) string {
	r := splitURL(ref)
	if "" == r.origin && uriSchemeRE.MatchString(ref) {
		return ref
	}
	b := splitURL(base)
	origin, path := r.origin, r.path
	if strings.HasPrefix(origin, "//") {
		scheme := uriSchemeRE.FindString(b.origin)
		if "" == scheme {
			scheme = "https:"
		}
		origin = scheme + origin
	} else if "" == origin {
		origin = b.origin
		if "" == r.path {
			path = b.path
		} else if !strings.HasPrefix(r.path, "/") {
			if "" != b.origin && "" == b.path {
				path = "/" + r.path
			} else {
				path = b.path[:strings.LastIndex(b.path, "/")+1] + r.path
			}
		}
	}
	return origin + removeDotSegments(path) + r.suffix
}

// removeDotSegments mirrors ts/src/transform/top.ts.
func removeDotSegments(path string) string {
	input, output := path, ""
	dropLast := func() string {
		return output[:max(0, strings.LastIndex(output, "/"))]
	}
	for "" != input {
		switch {
		case strings.HasPrefix(input, "../"):
			input = input[3:]
		case strings.HasPrefix(input, "./") || strings.HasPrefix(input, "/./"):
			input = input[2:]
		case "/." == input:
			input = "/"
		case strings.HasPrefix(input, "/../"):
			input = input[3:]
			output = dropLast()
		case "/.." == input:
			input = "/"
			output = dropLast()
		case "." == input || ".." == input:
			input = ""
		default:
			end := len(input)
			if next := strings.Index(input[1:], "/"); 0 <= next {
				end = next + 1
			}
			output += input[:end]
			input = input[end:]
		}
	}
	return output
}

// pathUnder mirrors ts/src/transform/top.ts.
func pathUnder(target string, base string) (string, bool) {
	b := splitURL(base)
	t := splitURL(target)
	if "" != b.suffix || originKey(b.origin) != originKey(t.origin) {
		return "", false
	}
	prefix := strings.TrimRight(b.path, "/") + "/"
	if !strings.HasPrefix(t.path, prefix) {
		return "", false
	}
	path := strings.TrimLeft(t.path[len(prefix):], "/")
	if "" == path {
		return "", false
	}
	return path + t.suffix, true
}

// originKey mirrors ts/src/transform/top.ts.
func originKey(origin string) string {
	parts := originRE.FindStringSubmatch(origin)
	if parts == nil {
		return asciiLower(origin)
	}
	scheme, authority := asciiLower(parts[1]), parts[2]
	at := strings.LastIndex(authority, "@")
	hostport := authority[at+1:]
	bracket := -1
	if strings.HasPrefix(hostport, "[") {
		bracket = strings.Index(hostport, "]")
	}
	host, port := hostport, ""
	if colon := strings.Index(hostport[bracket+1:], ":"); 0 <= colon {
		host, port = hostport[:bracket+1+colon], hostport[bracket+2+colon:]
	}
	if digitsRE.MatchString(port) {
		if port = strings.TrimLeft(port, "0"); "" == port {
			port = "0"
		}
	}
	if "" != port && defaultPorts[scheme] != port {
		port = ":" + port
	} else {
		port = ""
	}
	return scheme + "//" + authority[:at+1] + asciiLower(host) + port
}

func asciiLower(text string) string {
	out := []byte(text)
	for i, c := range out {
		if 'A' <= c && c <= 'Z' {
			out[i] = c + 'a' - 'A'
		}
	}
	return string(out)
}

// ensureServer mirrors ts/src/transform/top.ts: a definition that names no
// server takes the Server option, else names the URL as the server variable
// `base` for the SDK's caller to supply.
func ensureServer(ctx *ApiDefContext, kit map[string]any) {
	infoMap, _ := kit["info"].(map[string]any)
	if infoMap == nil {
		infoMap = map[string]any{}
		kit["info"] = infoMap
	}
	if first, _ := firstServerURL(infoMap); strings.TrimSpace(first) != "" {
		return
	}
	given := strings.TrimSpace(ctx.Opts.Server)
	if given != "" {
		infoMap["servers"] = []any{map[string]any{"url": withScheme(given)}}
		return
	}
	infoMap["servers"] = []any{map[string]any{
		"url": "{base}",
		"variables": map[string]any{"base": map[string]any{
			"description": "The base URL of the API, which its definition does not name.",
		}},
	}}
	if ctx.Warn != nil {
		ctx.Warn.Warn(map[string]any{
			"note": "no server URL in the definition (servers[0].url): the SDK takes it as" +
				" the server variable `base`; set the `server` build option to fix one",
		})
	}
}

// warnIgnoredHeaders mirrors ts/src/transform/top.ts.
func warnIgnoredHeaders(ctx *ApiDefContext, def map[string]any) {
	ignored, _ := def[ignoredHeadersKey].([]any)
	if ctx.Warn == nil {
		return
	}
	for _, entry := range ignored {
		rec, _ := entry.(map[string]any)
		name, _ := rec["name"].(string)
		path, _ := rec["path"].(string)
		where := path
		if method, ok := rec["method"].(string); ok {
			where = method + " " + path
		}
		ctx.Warn.Warn(map[string]any{
			"note": "header parameter `" + name + "` of " + where +
				" ignored: OpenAPI ignores Accept, Content-Type and Authorization header parameters",
		})
	}
}

// warnDuplicateParams mirrors ts/src/transform/top.ts.
func warnDuplicateParams(ctx *ApiDefContext, def map[string]any) {
	repeats, _ := def[duplicateParamsKey].([]any)
	if ctx.Warn == nil {
		return
	}
	for _, entry := range repeats {
		rec, _ := entry.(map[string]any)
		where := safeStr(rec["path"])
		if method, ok := rec["method"].(string); ok {
			where = method + " " + where
		}
		ctx.Warn.Warn(map[string]any{
			"note": safeStr(rec["in"]) + " parameter `" + safeStr(rec["name"]) + "` of " + where +
				" is declared more than once: the first declaration is used (OpenAPI forbids" +
				" a repeated parameter; fix the definition)",
		})
	}
}

// normalizeServers mirrors the server loop in ts/src/transform/top.ts. It
// writes copies, since the list still holds the definition's own servers.
func normalizeServers(ctx *ApiDefContext, kit map[string]any) {
	infoMap, _ := kit["info"].(map[string]any)
	servers, _ := infoMap["servers"].([]any)
	if servers == nil {
		return
	}
	out := make([]any, len(servers))
	for i, entry := range servers {
		out[i] = entry
		server, _ := entry.(map[string]any)
		given, ok := server["url"].(string)
		if !ok {
			continue
		}
		url, names := singleBraces(given)
		url = withScheme(url)
		server = maps.Clone(server)
		server["url"] = url
		out[i] = server
		if len(names) == 0 {
			continue
		}
		declareVariables(server, names)
		if ctx.Warn != nil {
			ctx.Warn.Warn(map[string]any{
				"note": "server URL `" + given + "` writes its variables in Postman's double" +
					" braces: taken as `" + url + "`",
			})
		}
	}
	infoMap["servers"] = out
}

var braceRunRE = regexp.MustCompile(`\{+[A-Za-z0-9_]+\}+`)
var postmanVariableRE = regexp.MustCompile(`^\{\{([A-Za-z0-9_]+)\}\}$`)

// singleBraces mirrors ts/src/transform/top.ts.
func singleBraces(url string) (string, []string) {
	names := []string{}
	out := braceRunRE.ReplaceAllStringFunc(url, func(run string) string {
		m := postmanVariableRE.FindStringSubmatch(run)
		if m == nil {
			return run
		}
		if !slices.Contains(names, m[1]) {
			names = append(names, m[1])
		}
		return "{" + m[1] + "}"
	})
	return out, names
}

// declareVariables mirrors ts/src/transform/top.ts.
func declareVariables(server map[string]any, names []string) {
	var declared map[string]any
	switch vars := server["variables"].(type) {
	case nil:
		declared = map[string]any{}
	case map[string]any:
		declared = maps.Clone(vars)
	default:
		return
	}
	url, _ := server["url"].(string)
	origin := originVariable(url)
	for _, name := range names {
		if _, ok := declared[name]; !ok {
			entry := map[string]any{"default": ""}
			if name == origin {
				entry["description"] = originDescription
			}
			declared[name] = entry
		}
	}
	server["variables"] = declared
}

var schemeRE = regexp.MustCompile(`(?i)^[a-z][a-z0-9+.-]*://`)
var leadingVariableRE = regexp.MustCompile(`^\{([^{}]+)\}($|[/?#]|://)`)

const originDescription = "The origin of the API, with its scheme, such as https://api.example.com."

// withScheme mirrors ts/src/transform/top.ts: https when the URL names no
// scheme and is neither a relative path nor opened by a server variable.
func withScheme(url string) string {
	u := strings.TrimSpace(url)
	if u == "" || schemeRE.MatchString(u) {
		return url
	}
	if strings.HasPrefix(u, "//") {
		return "https:" + u
	}
	if strings.HasPrefix(u, "/") || leadingVariableRE.MatchString(u) {
		return url
	}
	return "https://" + u
}

// originVariable mirrors ts/src/transform/top.ts.
func originVariable(url string) string {
	m := leadingVariableRE.FindStringSubmatch(strings.TrimSpace(url))
	if m == nil || m[2] == "://" {
		return ""
	}
	return m[1]
}

func firstServerURL(infoMap map[string]any) (string, bool) {
	servers, _ := infoMap["servers"].([]any)
	if len(servers) == 0 {
		return "", false
	}
	first, _ := servers[0].(map[string]any)
	url, ok := first["url"].(string)
	return url, ok
}

func getKit(ctx *ApiDefContext) map[string]any {
	main := ctx.ApiModel["main"].(map[string]any)
	return main[KIT].(map[string]any)
}

func hasLetters(text string) bool {
	for _, r := range text {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') {
			return true
		}
	}
	return false
}

func ensureDescription(info map[string]any) string {
	current := ""
	if d, ok := info["description"].(string); ok {
		current = strings.TrimSpace(d)
	}
	if current != "" && hasLetters(current) {
		return info["description"].(string)
	}
	title := ""
	if t, ok := info["title"].(string); ok {
		title = strings.TrimSpace(t)
	}
	if title == "" || !hasLetters(title) {
		return "Client SDK for this API."
	}
	if apiWordRe.MatchString(title) {
		return "The " + title + "."
	}
	return "The " + title + " API."
}

var (
	summaryHeadingRe = regexp.MustCompile(`^[` + jsWhitespace + `]*#{1,6}[` + jsWhitespace + `]`)
	summaryRuleRe    = regexp.MustCompile(`^[` + jsWhitespace + `]*(-{2,}|={2,})[` + jsWhitespace + `]*$`)
	httpURLRe        = regexp.MustCompile(`(?i)^https?://`)
	serviceHostRe    = regexp.MustCompile(`(?i)^(api|api-[a-z0-9]+|apis|developer|developers|docs?|www)\.`)
)

func jsTrim(s string) string {
	return strings.Trim(s, jsWhitespace)
}

// resolveSummary mirrors ts/src/transform/top.ts.
func resolveSummary(def map[string]any) (string, bool) {
	info, _ := def["info"].(map[string]any)
	if summary, ok := info["summary"].(string); ok {
		if explicit := jsTrim(summary); explicit != "" && hasLetters(explicit) {
			return FirstSentence(explicit), true
		}
	}
	desc, _ := info["description"].(string)
	desc = htmlText(desc)
	if jsTrim(desc) == "" || !hasLetters(desc) {
		return "", false
	}
	lines := strings.Split(desc, "\n")
	i := 0
	for i < len(lines) && (jsTrim(lines[i]) == "" ||
		summaryHeadingRe.MatchString(lines[i]) || summaryRuleRe.MatchString(lines[i])) {
		i++
	}
	var para []string
	for i < len(lines) && jsTrim(lines[i]) != "" && !summaryHeadingRe.MatchString(lines[i]) {
		para = append(para, jsTrim(lines[i]))
		i++
	}
	paragraph := jsTrim(strings.Join(para, " "))
	if paragraph == "" {
		return "", false
	}
	return FirstSentence(paragraph), true
}

const (
	htmlBlockTags = "address|article|aside|blockquote|br|dd|div|dl|dt|figcaption|figure|footer|" +
		"header|hr|li|main|nav|ol|p|pre|section|table|tbody|td|tfoot|th|thead|tr|ul"
	htmlInlineTags = "a|abbr|b|big|cite|code|em|font|i|img|kbd|mark|q|s|samp|small|span|" +
		"strong|sub|sup|tt|u|var"
)

var (
	htmlCommentRe = regexp.MustCompile(`<!--[\s\S]*?(-->|$)`)
	htmlHeadingRe = regexp.MustCompile(`(?i)<h([1-6])([ \t\n\r\f][^<>]*)?>([\s\S]*?)</h[1-6][ \t\n\r\f]*>`)
	htmlBlockRe   = regexp.MustCompile(`(?i)</?(` + htmlBlockTags + `|h[1-6])([ \t\n\r\f][^<>]*)?/?>`)
	htmlInlineRe  = regexp.MustCompile(`(?i)</?(` + htmlInlineTags + `)([ \t\n\r\f][^<>]*)?/?>`)
	htmlEntityRe  = regexp.MustCompile(`(?i)&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);`)
	htmlEntities  = map[string]string{
		"amp": "&", "lt": "<", "gt": ">", "quot": "\"", "apos": "'", "nbsp": "\u00a0",
	}
)

// htmlText mirrors ts/src/transform/top.ts: HTML as the text the summary
// reads, a heading on a line of its own as a markdown heading, a block
// element as a paragraph break, other markup gone.
func htmlText(text string) string {
	text = htmlCommentRe.ReplaceAllString(text, "")
	text = htmlHeadingRe.ReplaceAllStringFunc(text, func(m string) string {
		parts := htmlHeadingRe.FindStringSubmatch(m)
		level := int(parts[1][0] - '0')
		inner := htmlInlineRe.ReplaceAllString(htmlBlockRe.ReplaceAllString(parts[3], " "), "")
		inner = jsTrim(jsWhitespaceRun.ReplaceAllString(inner, " "))
		return "\n\n" + strings.Repeat("#", level) + " " + inner + "\n\n"
	})
	text = htmlBlockRe.ReplaceAllString(text, "\n\n")
	text = htmlInlineRe.ReplaceAllString(text, "")
	return htmlEntityRe.ReplaceAllStringFunc(text, func(entity string) string {
		key := strings.ToLower(entity[1 : len(entity)-1])
		if key[0] != '#' {
			return htmlEntities[key]
		}
		var code int64
		var err error
		if key[1] == 'x' {
			code, err = strconv.ParseInt(key[2:], 16, 64)
		} else {
			code, err = strconv.ParseInt(key[1:], 10, 64)
		}
		if err != nil || code <= 0 || 0x10ffff < code || (0xd800 <= code && code <= 0xdfff) {
			return entity
		}
		return string(rune(code))
	})
}

// resolveWebsite mirrors ts/src/transform/top.ts.
func resolveWebsite(def map[string]any, servers []any) (string, bool) {
	info, _ := def["info"].(map[string]any)
	external, _ := def["externalDocs"].(map[string]any)
	if link, ok := external["url"].(string); ok && isHTTPURL(link) {
		return jsTrim(link), true
	}
	logo, _ := info["x-logo"].(map[string]any)
	if link, ok := logo["href"].(string); ok && isHTTPURL(link) {
		return jsTrim(link), true
	}
	if 0 < len(servers) {
		server, _ := servers[0].(map[string]any)
		if home, ok := homepageFromServer(server["url"]); ok {
			return home, true
		}
	}
	contact, _ := info["contact"].(map[string]any)
	if link, ok := contact["url"].(string); ok && isHTTPURL(link) {
		return jsTrim(link), true
	}
	if link, ok := info["termsOfService"].(string); ok && isHTTPURL(link) {
		return jsTrim(link), true
	}
	return "", false
}

func isHTTPURL(link string) bool {
	return httpURLRe.MatchString(jsTrim(link))
}

// The schemes the WHATWG parser calls special, for which a backslash is a
// slash.
var specialSchemeRe = regexp.MustCompile(`(?i)^(https?|wss?|ftp|file):`)

// The host mapping the WHATWG parser applies: UTS 46, non-transitional.
var idnaHost = idna.New(idna.MapForLookup(), idna.Transitional(false))

// whatwgInput is the preprocessing the WHATWG parser performs before it reads
// a URL: leading and trailing C0 controls and spaces go, and a tab or a
// newline goes wherever it sits.
func whatwgInput(raw string) string {
	raw = strings.TrimFunc(raw, func(r rune) bool { return r <= ' ' })
	return strings.Map(func(r rune) rune {
		if r == '\t' || r == '\n' || r == '\r' {
			return -1
		}
		return r
	}, raw)
}

// homepageFromServer mirrors ts/src/transform/top.ts, where the WHATWG URL
// parser preprocesses its input, lowercases the scheme and the host, and
// writes a non-ASCII host as punycode.
func homepageFromServer(v any) (string, bool) {
	raw, ok := v.(string)
	if !ok || jsTrim(raw) == "" {
		return "", false
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	raw = whatwgInput(raw)
	if specialSchemeRe.MatchString(raw) {
		raw = strings.ReplaceAll(raw, `\`, "/")
	}
	parsed, err := neturl.Parse(raw)
	if err != nil {
		return "", false
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "" || !strings.Contains(host, ".") || strings.ContainsAny(host, "{}") {
		return "", false
	}
	if ascii, err := idnaHost.ToASCII(host); err == nil {
		host = ascii
	}
	return strings.ToLower(parsed.Scheme) + "://" + serviceHostRe.ReplaceAllString(host, ""), true
}
