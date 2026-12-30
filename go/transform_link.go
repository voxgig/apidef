/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

var linkURLWords = []string{"url", "uri", "link"}
var linkWriteWords = []string{"upload", "put"}
var linkReadWords = []string{"download"}
var linkTransferWords = []string{"upload", "put", "download", "signed", "presigned", "presign"}

// Words of a name that say how the link is asked for, not which file it moves.
var linkSlotNoise = []string{"add", "create", "generate", "get", "list", "request", "session"}

var linkExpiryRE = regexp.MustCompile(`^((upload|download|link|url)?(expiresat|expires|expiresin|expiry|expirydate|expiretime|expiration|expirationdate|expirationtime|expirationdatetime)|ttl|validuntil)$`)
var linkLastingRE = regexp.MustCompile(`^(.*expiresin|ttl)$`)
var linkPresignRE = regexp.MustCompile(`^(upload|form|http)?(headers|fields|method)$`)
var linkDigestRE = regexp.MustCompile(`sha(256|512)`)
var linkTitleRE = regexp.MustCompile(`presign|(signed|upload|download|temporary)(url|uri|link)s?$`)

var linkHTTPMethods = []string{"GET", "PUT", "POST", "PATCH"}

var linkOriginRE = regexp.MustCompile(`(?i)^https?://[^/?#@\s]+$`)

var linkFactNames = []string{
	"expires", "method", "headers", "fields", "digest", "session", "origins", "send", "complete", "media",
}

var linkCamelRE = regexp.MustCompile(`([a-z0-9])([A-Z])`)
var linkAcronymRE = regexp.MustCompile(`([A-Z]+)([A-Z][a-z])`)
var linkSplitRE = regexp.MustCompile(`[^A-Za-z0-9]+`)

type heldProps struct {
	at    string
	props map[string]any
}

func wordsOf(name string) []string {
	spaced := linkAcronymRE.ReplaceAllString(linkCamelRE.ReplaceAllString(name, "${1} ${2}"), "${1} ${2}")
	out := []string{}
	for _, word := range linkSplitRE.Split(spaced, -1) {
		if word != "" {
			out = append(out, strings.ToLower(word))
		}
	}
	return out
}

func flatName(name string) string {
	return strings.Join(wordsOf(name), "")
}

func isTextSchema(schema any) bool {
	node, _ := throughNull(schema).(map[string]any)
	if node == nil {
		return false
	}
	kind := node["type"]
	if kinds, ok := kind.([]any); ok {
		kind = nil
		for _, one := range kinds {
			if one != "null" {
				kind = one
				break
			}
		}
	}
	if kind != nil {
		return kind == "string"
	}
	for _, key := range []string{"properties", "items", "allOf", "oneOf", "anyOf"} {
		if node[key] != nil {
			return false
		}
	}
	return true
}

func namesHTTPMethod(schema any) bool {
	node, _ := throughNull(schema).(map[string]any)
	values, ok := node["enum"].([]any)
	if !ok && node["const"] != nil {
		values = []any{node["const"]}
	}
	for _, value := range values {
		if !containsString(linkHTTPMethods, strings.ToUpper(safeStr(value))) {
			return false
		}
	}
	return 0 < len(values)
}

// The properties of one object. A union has them where a single branch declares
// any: Microsoft Graph writes a nullable record as one beside an empty object.
func objectProps(schema any) map[string]any {
	node := throughNull(schema)
	if islist, known := propIsList(node); islist && known {
		return nil
	}
	if props := mergedProperties(node); props != nil {
		return props
	}
	var declared map[string]any
	for _, branch := range recordBranches(node) {
		props := mergedProperties(throughNull(branch))
		if props != nil && declared != nil {
			return nil
		}
		if props != nil {
			declared = props
		}
	}
	return declared
}

func linkOpdef(def map[string]any, method string, pathStr string) map[string]any {
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[pathStr].(map[string]any)
	opdef, _ := pathdef[strings.ToLower(method)].(map[string]any)
	return opdef
}

// The record an operation answers, and where it is the whole body, each object
// it holds: an envelope the response transform leaves in place.
func heldObjects(opdef map[string]any, res any) []heldProps {
	responses, _ := opdef["responses"].(map[string]any)
	keys := bodyKeys(res)
	record := fieldResponseSchema(responses)
	if answersOnlyAccepted(responses) {
		record = responseSchemaOf(responses["202"])
	}
	for _, key := range keys {
		record = objectProps(record)[key]
	}
	props := objectProps(record)
	if props == nil {
		return nil
	}
	out := []heldProps{{at: "", props: props}}
	if len(keys) == 0 {
		for _, name := range sortedKeys(props) {
			if inner := objectProps(props[name]); inner != nil && !strings.Contains(name, ".") {
				out = append(out, heldProps{at: name + ".", props: inner})
			}
		}
	}
	return out
}

func holdsWord(words []string, wanted []string) bool {
	return slices.ContainsFunc(words, func(word string) bool { return containsString(wanted, word) })
}

func wordsDir(words []string) string {
	write, read := holdsWord(words, linkWriteWords), holdsWord(words, linkReadWords)
	if write == read {
		return ""
	}
	if write {
		return "write"
	}
	return "read"
}

func leadingDir(name string) string {
	words := wordsOf(name)
	if len(words) == 0 {
		return ""
	}
	return wordsDir(words[:1])
}

// A property named for one direction is about the link that moves that way.
func speaksOf(name string, dir string) bool {
	said := leadingDir(name)
	return said == "" || said == dir
}

func expiryOf(names []string, dir string) string {
	best, rank := "", 3
	for _, name := range names {
		if !linkExpiryRE.MatchString(flatName(name)) || !speaksOf(name, dir) {
			continue
		}
		mine := 1
		if leadingDir(name) != "" {
			mine = 0
		} else if linkLastingRE.MatchString(flatName(name)) {
			mine = 2
		}
		if mine < rank {
			best, rank = name, mine
		}
	}
	return best
}

// What the answer says of the request the link takes. A bare `method` is as
// often a payment's, so its schema or the names beside it must say HTTP.
func presignFacts(props map[string]any, names []string, dir string) map[string]string {
	found := map[string]string{}
	for _, name := range names {
		if m := linkPresignRE.FindStringSubmatch(flatName(name)); m != nil && found[m[2]] == "" &&
			speaksOf(name, dir) {
			found[m[2]] = name
		}
	}
	method := found["method"]
	if method != "" && found["headers"] == "" && found["fields"] == "" &&
		flatName(method) == "method" && !namesHTTPMethod(props[method]) {
		delete(found, "method")
	}
	return found
}

func linkSlot(words []string) string {
	kept := []string{}
	for _, word := range words {
		if !containsString(linkURLWords, word) && !containsString(linkTransferWords, word) &&
			!containsString(linkSlotNoise, word) {
			kept = append(kept, word)
		}
	}
	return strings.Join(kept, "_")
}

// answerLinks mirrors ts/src/transform/link.ts: nil when no answer of the
// operation holds a URL that moves a file; switched off when only a name says
// so, or nothing says which way.
func answerLinks(def map[string]any, method string, pathStr string, res any, action string) map[string]any {
	opdef := linkOpdef(def, method, pathStr)
	literal := ""
	for _, part := range strings.Split(pathStr, "/") {
		if part != "" && !strings.HasPrefix(part, "{") {
			literal = part
		}
	}
	titled := false
	titleWords := []string{}
	for _, title := range []string{literal, safeStr(opdef["operationId"])} {
		titled = titled || linkTitleRE.MatchString(flatName(title))
		for _, word := range wordsOf(title) {
			if method != "PUT" || word != "put" {
				titleWords = append(titleWords, word)
			}
		}
	}

	out := map[string]any{}
	for _, held := range heldObjects(opdef, res) {
		names, urls, worded := []string{}, []string{}, []string{}
		for _, name := range sortedKeys(held.props) {
			if strings.Contains(name, ".") {
				continue
			}
			names = append(names, name)
			words := wordsOf(name)
			if len(words) == 0 || !containsString(linkURLWords, words[len(words)-1]) ||
				!isTextSchema(held.props[name]) {
				continue
			}
			urls = append(urls, name)
			if holdsWord(words, linkTransferWords) {
				worded = append(worded, name)
			}
		}
		if len(worded) == 0 && titled {
			worded = urls
		}
		for _, name := range worded {
			out[held.at+name] = linkOf(held, names, name, action, titled, titleWords)
		}
	}

	if len(out) == 0 {
		return nil
	}
	return out
}

func linkOf(held heldProps, names []string, name string, action string, titled bool, titleWords []string) map[string]any {
	words := wordsOf(name)
	dir := wordsDir(words)
	if dir == "" {
		dir = wordsDir(titleWords)
	}
	asked := dir
	if asked == "" {
		asked = "write"
	}
	presign := presignFacts(held.props, names, asked)
	if dir == "" && presign["fields"] != "" {
		dir = "write"
	}
	expires := expiryOf(names, dir)

	link := map[string]any{}
	if !titled && expires == "" && len(presign) == 0 {
		link["active"], link["why_inactive"] = false, "link-weak"
	} else if dir == "" {
		link["active"], link["why_inactive"] = false, "link-direction"
	}
	if action != "" {
		link["slot"] = linkSlot(wordsOf(action))
	} else {
		link["slot"] = linkSlot(words)
	}
	if dir != "" {
		link["dir"] = dir
	}
	if expires != "" {
		link["expires"] = held.at + expires
	}
	for _, kind := range []string{"method", "headers", "fields"} {
		// A PUT sends no form, so what it calls fields is something else.
		if presign[kind] != "" && !(kind == "fields" && containsString(words, "put")) {
			link[kind] = held.at + presign[kind]
		}
	}
	if dir == "read" {
		for _, one := range names {
			if linkDigestRE.MatchString(flatName(one)) {
				link["digest"] = held.at + one
				break
			}
		}
	}
	if name == "uploadUrl" &&
		(containsString(names, "nextExpectedRanges") || containsString(names, "expirationDateTime")) {
		link["session"] = "graph"
	}
	return link
}

// markLinks mirrors ts/src/transform/link.ts: guide stage, each operation
// whose answer hands out a link gets its entry. A list hands out one with each
// record, and a remove leaves no file behind.
func markLinks(guide map[string]any, def map[string]any) {
	entities, _ := guide["entity"].(map[string]any)
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			gpath, _ := paths[pathStr].(map[string]any)
			action := ""
			if names := sortedKeys(activeActions(gpath["action"])); 0 < len(names) {
				action = names[0]
			}
			gops, _ := gpath["op"].(map[string]any)
			for _, key := range sortedKeys(gops) {
				gop, _ := gops[key].(map[string]any)
				method := strings.ToUpper(safeStr(gop["method"]))
				if method == "DELETE" || guideOpName(key, gop) == "list" {
					continue
				}
				transform, _ := gop["transform"].(map[string]any)
				if links := answerLinks(def, method, pathStr, transform["res"], action); links != nil {
					gop["link"] = links
				}
			}
		}
	}
}

func linkFacts(url string, value any) map[string]any {
	link, _ := value.(map[string]any)
	dir := safeStr(link["dir"])
	if !guideActive(link) || (dir != "read" && dir != "write") {
		return nil
	}
	out := map[string]any{"url": url, "slot": safeStr(link["slot"]), "dir": dir}
	for _, key := range linkFactNames {
		text, isText := link[key].(string)
		fields, _ := link[key].(map[string]any)
		list, _ := link[key].([]any)
		if isText && text != "" || 0 < len(fields) || 0 < len(list) {
			out[key] = link[key]
		}
	}
	return out
}

// pointLinks mirrors ts/src/transform/link.ts: the links of the guide
// operation a point was made from.
func pointLinks(gpath map[string]any, mpoint map[string]any) []any {
	var out []any
	seen := map[string]bool{}
	gops, _ := gpath["op"].(map[string]any)
	for _, key := range sortedKeys(gops) {
		gop, _ := gops[key].(map[string]any)
		if !guideActive(gop) ||
			strings.ToUpper(safeStr(mpoint["m"])) != strings.ToUpper(safeStr(gop["method"])) {
			continue
		}
		links, _ := gop["link"].(map[string]any)
		for _, url := range sortedKeys(links) {
			if link := linkFacts(url, links[url]); link != nil && !seen[url] {
				seen[url] = true
				out = append(out, link)
			}
		}
	}
	return out
}

// linkErrors mirrors ts/src/transform/link.ts: what is wrong with each link
// that is on, as the guide leaves it.
func linkErrors(guide map[string]any) []string {
	errs := []string{}
	entities, _ := guide["entity"].(map[string]any)
	for _, ename := range sortedKeys(entities) {
		entity, _ := entities[ename].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			gpath, _ := paths[pathStr].(map[string]any)
			gops, _ := gpath["op"].(map[string]any)
			for _, key := range sortedKeys(gops) {
				gop, _ := gops[key].(map[string]any)
				links, _ := gop["link"].(map[string]any)
				for _, url := range sortedKeys(links) {
					if !guideActive(links[url]) {
						continue
					}
					link, _ := links[url].(map[string]any)
					where := fmt.Sprintf("link `%s` of %s %s %s: ", url, ename, key, pathStr)
					if link["dir"] != "read" && link["dir"] != "write" {
						errs = append(errs, where+"no dir, so nothing says whether it reads a file or writes one")
					}
					if complete, ok := link["complete"].(map[string]any); ok && complete["op"] == nil {
						errs = append(errs, where+"complete has no op, so nothing says what tells the API that the file has arrived")
					}
					origins, _ := link["origins"].([]any)
					for _, origin := range origins {
						if one := safeStr(origin); !linkOriginRE.MatchString(one) {
							errs = append(errs, where+"origin `"+one+"` is not a scheme and a host, as in "+
								"`https://files.example.com`")
						}
					}
				}
			}
		}
	}
	return errs
}
