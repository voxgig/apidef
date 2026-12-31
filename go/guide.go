/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode/utf16"

	aontu "github.com/aontu-lang/aontu/go"

	"github.com/voxgig/apidef/go/model"
)

// Schema components that occur less than this rate (over total method count) qualify
// as unique entities, not shared schemas.
const IS_ENTCMP_METHOD_RATE = 0.21
const IS_ENTCMP_PATH_RATE = 0.41

var METHOD_IDOP = map[string]string{
	"GET": "load",
	// QUERY (RFC 10008) is a safe, idempotent read carrying its filter in the
	// request body — a "GET with a body". Treat it as a load; ResolveOperation
	// promotes it to `list` when the response is a collection.
	"QUERY":   "load",
	"POST":    "create",
	"PUT":     "update",
	"DELETE":  "remove",
	"PATCH":   "patch",
	"HEAD":    "head",
	"OPTIONS": "OPTIONS",
	"TRACE":   "TRACE",
}

// Tried in order: the first shape a path matches decides how its entity is named.
var ENTITY_PATH_SHAPES = []string{"t/p/t/", "t/p/", "p/t/", "t/", "t/p/p"}

// The matched part that gives each shape its name.
var PATH_NAME_INDEX = map[string]int{
	"t/p/t/": 2, "t/p/": 0, "p/t/": 1, "t/": 0, "t/p/p": 0,
}

// A trailing literal that is one of these is a verb on the noun before it.
var verbWords = map[string]bool{
	"send": true, "resend": true, "get": true, "fetch": true, "list": true, "create": true,
	"add": true, "update": true, "edit": true, "delete": true, "remove": true, "search": true,
	"find": true, "query": true, "lookup": true, "check": true, "validate": true, "verify": true,
	"submit": true, "cancel": true, "approve": true, "reject": true, "publish": true,
	"unpublish": true, "archive": true, "unarchive": true, "restore": true, "run": true,
	"execute": true, "start": true, "stop": true, "pause": true, "resume": true, "retry": true,
	"refresh": true, "reset": true, "sync": true, "import": true, "export": true, "upload": true,
	"download": true, "login": true, "logout": true, "register": true, "subscribe": true,
	"unsubscribe": true, "activate": true, "deactivate": true, "enable": true, "disable": true,
	"lock": true, "unlock": true, "move": true, "copy": true, "rename": true, "merge": true,
	"split": true, "assign": true, "unassign": true, "attach": true, "detach": true,
	"invite": true, "accept": true, "decline": true, "notify": true, "ping": true, "count": true,
	"exists": true, "preview": true, "render": true, "generate": true, "calculate": true,
	"compute": true, "convert": true, "process": true, "trigger": true, "dispatch": true,
	"apply": true, "revoke": true, "grant": true, "save": true, "test": true, "inject": true,
	"analyze": true, "autocomplete": true, "bypass": true, "contains": true, "finish": true,
	"reorder": true, "shuffle": true, "show": true, "award": true, "authorize": true,
	"reload": true, "pick": true, "resolve": true, "unresolve": true, "finalize": true,
	"rotate": true, "clear": true, "warm": true, "snooze": true, "compact": true, "enroll": true,
}

var versionParamRE = regexp.MustCompile(`(?i)version`)

// A literal that names an identifier keys a resource rather than naming one.
var idLiteralRE = regexp.MustCompile(`(^|_)ids?$`)

// genericCmpWords mirrors ts/src/guide/heuristic01.ts: a component named for
// one of these, alone or as the bare member of a family, names no entity.
var genericCmpWords = map[string]bool{
	"default": true, "empty": true, "ok": true, "response": true,
	"result": true, "success": true, "void": true,
}

// A name made only of these words names nothing.
var genericNameWords = map[string]bool{
	"default": true, "empty": true, "ok": true, "response": true,
	"result": true, "success": true, "void": true, "list": true, "resource": true,
}

// A generic word and a number, as a generator names what it was not told to.
var generatedCmpRE = regexp.MustCompile(`^(example|model|schema|body|inline|inline_object|object)_?\d+$`)

// The body a generator names for the operation it is sent to.
var operationBodyRE = regexp.MustCompile(`^body_.+_(get|put|post|patch|delete)$`)

// A bare number is a release or an index, never a noun.
var numberPartRE = regexp.MustCompile(`^\d+$`)

// bareVersionRE mirrors ts/src/guide/heuristic01.ts BARE_VERSION_RE.
var bareVersionRE = regexp.MustCompile(`^\d[\d.-]*$`)

// Verbs a remote procedure opens with beside the verb words.
var procedureVerbs = map[string]bool{"put": true, "set": true, "post": true}

// A verb that one of these follows has no object, as in users.lookupByEmail.
var prepositions = map[string]bool{"as": true, "at": true, "by": true, "for": true, "from": true, "in": true,
	"into": true, "of": true, "on": true, "to": true, "via": true, "with": true}

// A version tag groups routes by release, not by resource.
var versionTagRE = regexp.MustCompile(`^v\d+([a-z]+\d*)?$`)

// cmpSchemaOf mirrors ts/src/guide/heuristic01.ts.
func cmpSchemaOf(data map[string]any, origcmp string) any {
	def, _ := data["def"].(map[string]any)
	if comps, ok := def["components"].(map[string]any); ok {
		if schemas, ok := comps["schemas"].(map[string]any); ok {
			if schema, ok := schemas[origcmp]; ok && schema != nil {
				return schema
			}
		}
	}
	if defs, ok := def["definitions"].(map[string]any); ok {
		return defs[origcmp]
	}
	return nil
}

// emptyObjectSchema mirrors ts/src/guide/heuristic01.ts.
func emptyObjectSchema(schema any) bool {
	s, ok := schema.(map[string]any)
	if !ok || s["type"] != "object" || len(mergedProperties(s)) != 0 {
		return false
	}
	if open, isBool := s["additionalProperties"].(bool); !isBool || open {
		return false
	}
	return s["oneOf"] == nil && s["anyOf"] == nil
}

// genericCmp mirrors ts/src/guide/heuristic01.ts.
func genericCmp(name string, refs map[string]int, schema any) bool {
	if genericCmpWords[name] || idLiteralRE.MatchString(name) || emptyObjectSchema(schema) ||
		(name == "object" && len(mergedProperties(schema)) == 0) ||
		generatedCmpRE.MatchString(name) || operationBodyRE.MatchString(name) || allGenericWords(name) {
		return true
	}
	at := strings.LastIndex(name, "_")
	if at < 1 || !genericCmpWords[name[at+1:]] {
		return false
	}
	word := name[at+1:]
	prefix := name[:at+1]
	for ref := range refs {
		if ref != name && strings.HasPrefix(ref, prefix) && strings.HasSuffix(ref, "_"+word) &&
			len(prefix)+len(word) < len(ref) {
			return true
		}
	}
	return false
}

// allGenericWords mirrors ts/src/guide/heuristic01.ts.
func allGenericWords(name string) bool {
	if !strings.Contains(name, "_") {
		return false
	}
	for _, word := range strings.Split(name, "_") {
		if !genericNameWords[word] {
			return false
		}
	}
	return true
}

// dataCmpRefs is the definition's component reference counts.
func dataCmpRefs(data map[string]any) map[string]int {
	guide, _ := data["guide"].(map[string]any)
	metrics, _ := guide["metrics"].(map[string]any)
	count, _ := metrics["count"].(map[string]any)
	refs, _ := count["origcmprefs"].(map[string]int)
	return refs
}

// Literals that name no resource of their own.
var genericWords = map[string]bool{"history": true, "list": true, "result": true}

// The words that open an operationId's tail after its object.
var opidTailWords = map[string]bool{"via": true, "by": true, "with": true}

// A key that identifies a resource rather than naming an item.
var idKeyRE = regexp.MustCompile(`_(id|key|uuid)$`)

// A literal opening with one of these reads, whatever the method.
var readVerbs = []string{"list", "search", "get", "find", "query"}

// The shapes whose naming literal ends the path.
var literalLastShapes = map[string]bool{"t/p/t/": true, "t/": true, "p/t/": true}

// Stripped from a command's body component to name the command.
var commandSuffixes = []string{
	"_request", "_input", "_payload", "_body", "_params", "_parameters", "_command", "_dto",
	"_schema",
}

var payloadScalarTypes = map[string]bool{"string": true, "number": true, "integer": true, "boolean": true}

var lastSegRE = regexp.MustCompile(`[^/]+$`)

var READ_METHODS = map[string]bool{"GET": true, "QUERY": true, "HEAD": true, "OPTIONS": true}

var METHOD_CONSIDER_ORDER = map[string]int{
	"GET":     100,
	"QUERY":   150,
	"POST":    200,
	"PUT":     300,
	"PATCH":   400,
	"DELETE":  500,
	"HEAD":    600,
	"OPTIONS": 700,
	"TRACE":   800,
}

// xrefRE matches a reference to a whole component: a pointer into one
// (Garden/properties/totals) is not.
var xrefRE = regexp.MustCompile(`/(components/schemas|definitions)/([^/]+)$`)

var cmpXrefRE = regexp.MustCompile(`/(components/schemas|definitions)/`)

var identifierStartRE = regexp.MustCompile(`^[A-Za-z_]`)

var pathParamRE = regexp.MustCompile(`\{([^}]+)\}`)

// BuildGuide constructs the guide that maps an OpenAPI spec to SDK entities.
// Warnings about what an operation reads wait for the project guide; any the
// guide step leaves, on failure, stand as warnings.
func BuildGuide(ctx *ApiDefContext) (map[string]any, error) {
	ctx.Settle = []ReadWarning{}
	defer func() {
		settleReadWarnings(ctx, nil, nil)
		ctx.Settle = nil
	}()
	return unifyGuide(ctx)
}

func unifyGuide(ctx *ApiDefContext) (map[string]any, error) {
	folder := ctx.Opts.Folder
	if folder == "" {
		folder = "."
	}
	folder, _ = filepath.Abs(folder)

	// Build the base guide using heuristic analysis
	baseguide, err := heuristic01(ctx)
	if err != nil {
		return nil, &GuideErrors{Errs: []error{err}}
	}

	guideDir := filepath.Join(folder, "guide")
	os.MkdirAll(guideDir, 0755)
	prefix := ctx.Opts.OutPrefix
	baseGuideFile := filepath.Join(guideDir, prefix+"base-guide.aontu")
	writeBaseGuide := func(leave map[string][]string, reads bool) error {
		guideSrc := buildGuideSource(ctx, baseguide, leave, reads)
		if err := os.WriteFile(baseGuideFile, []byte(guideSrc), 0644); err != nil {
			return &GuideErrors{Errs: []error{fmt.Errorf("failed to write base guide %s: %w",
				RelativizePath(baseGuideFile), err)}}
		}
		removeLegacyAon(ctx.Log, baseGuideFile)
		return nil
	}
	if err := writeBaseGuide(nil, true); err != nil {
		return nil, err
	}

	guidePath := filepath.Join(guideDir, prefix+"guide.aontu")

	if _, err := migrateLegacyGuide(folder, prefix); err != nil {
		return nil, err
	}
	if _, err := migrateLegacyGuideInclude(guidePath, prefix); err != nil {
		return nil, err
	}
	if _, err := migrateGuideIncludePrefix(guidePath, prefix); err != nil {
		return nil, err
	}

	src, err := os.ReadFile(guidePath)
	if err != nil {
		return nil, &GuideErrors{Errs: []error{fmt.Errorf("failed to read guide: %w", err)}}
	}

	// Only the entry file: the base guide was just rewritten from the spec.
	if conflict := findConflict(string(src)); conflict != nil {
		return nil, &GuideErrors{Errs: []error{
			errors.New(guideConflictMessage(RelativizePath(guidePath), conflict))}}
	}

	evaluate := func() (map[string]any, map[string]any, error) {
		out, err := evaluateGuide(guideDir, guidePath, string(src))
		if err != nil {
			return nil, nil, &GuideErrors{Errs: []error{err}}
		}
		guideModel, _ := out.(map[string]any)
		guide, ok := guideModel["guide"].(map[string]any)
		if !ok {
			return nil, nil, &GuideErrors{Errs: []error{
				errors.New(missingGuideMessage(RelativizePath(guidePath), prefix))}}
		}
		return guideModel, guide, nil
	}

	guideModel, guide, err := evaluate()
	if err != nil {
		return nil, err
	}

	if msgs := guideDeclarationErrors(guide, ctx.Def, ctx.Opts.Auth); 0 < len(msgs) {
		errs := make([]error, len(msgs))
		for i, msg := range msgs {
			errs[i] = errors.New(msg)
		}
		return nil, &GuideErrors{Errs: errs}
	}

	// The switches are read from the project's guide, so the base guide
	// marks what they leave out only after a first evaluation.
	declared := declaresScheme(ctx.Def, guide)
	var leave map[string][]string
	if counts := leaveCounts(ctx.Def, guide, declared); counts != nil {
		if ctx.Log != nil {
			ctx.Log.Info(map[string]any{"point": "leave", "counts": counts, "note": leaveNote(counts)})
		}
		if leave = leftOut(ctx.Def, guide, declared); 0 < len(leave) {
			if err := writeBaseGuide(leave, true); err != nil {
				return nil, err
			}
			if guideModel, guide, err = evaluate(); err != nil {
				return nil, err
			}
		}
	}

	if 0 < len(ctx.Settle) {
		project, err := projectGuide(writeBaseGuide, leave, guideDir, guidePath, string(src))
		if err != nil {
			return nil, err
		}
		settleReadWarnings(ctx, guide, project)
	}

	return guideModel, nil
}

// projectGuide mirrors ts/src/guide/guide.ts: the guide as the project
// declares it, unified over the base guide written without its inferred reads.
func projectGuide(writeBaseGuide func(map[string][]string, bool) error, leave map[string][]string,
	guideDir string, guidePath string, src string) (guide map[string]any, err error) {
	if err := writeBaseGuide(leave, false); err != nil {
		return nil, err
	}
	defer func() {
		if restore := writeBaseGuide(leave, true); restore != nil {
			guide, err = nil, restore
		}
	}()
	out, evalErr := evaluateGuide(guideDir, guidePath, src)
	if evalErr != nil {
		return nil, nil
	}
	model, _ := out.(map[string]any)
	guide, _ = model["guide"].(map[string]any)
	return guide, nil
}

// settleReadWarnings mirrors ts/src/guide/guide.ts: a warning about an
// operation's read is settled where the project guide declares that
// operation's transform, logged as resolved and not counted.
func settleReadWarnings(ctx *ApiDefContext, guide map[string]any, project map[string]any) {
	held := ctx.Settle
	ctx.Settle = []ReadWarning{}
	for _, warning := range held {
		if declaresRead(guide, project, warning.Method, warning.Path) {
			if ctx.Log != nil {
				ctx.Log.Info(map[string]any{
					"point": "warning-resolved",
					"note":  warning.Subject + ": resolved in guide.aontu",
				})
			}
		} else if ctx.Warn != nil {
			ctx.Warn.Warn(map[string]any{"note": warning.Subject + ": " + warning.Advice})
		}
	}
}

// declaresRead mirrors ts/src/guide/guide.ts: the guide names the operation
// by its method under the path; the project declares its transform under
// that operation's name.
func declaresRead(guide map[string]any, project map[string]any, method string, path string) bool {
	if guide == nil || project == nil {
		return false
	}
	pathOps := func(entity any) map[string]any {
		ent, _ := entity.(map[string]any)
		paths, _ := ent["path"].(map[string]any)
		pdef, _ := paths[path].(map[string]any)
		ops, _ := pdef["op"].(map[string]any)
		return ops
	}
	guideEntities, _ := guide["entity"].(map[string]any)
	projectEntities, _ := project["entity"].(map[string]any)
	for _, ename := range sortedKeys(guideEntities) {
		ops := pathOps(guideEntities[ename])
		for _, opname := range sortedKeys(ops) {
			op, _ := ops[opname].(map[string]any)
			if m, _ := op["method"].(string); m != method {
				continue
			}
			for _, pname := range sortedKeys(projectEntities) {
				own, _ := pathOps(projectEntities[pname])[opname].(map[string]any)
				transform, _ := own["transform"].(map[string]any)
				if _, ok := transform["res"]; ok {
					return true
				}
			}
		}
	}
	return false
}

// GuideErrors is a failed guide stage, in the summary form the TS port's
// handleErrors throws.
type GuideErrors struct {
	Errs []error
}

func (e *GuideErrors) Error() string {
	msgs := make([]string, len(e.Errs))
	for i, err := range e.Errs {
		msgs[i] = err.Error()
	}
	return fmt.Sprintf("SUMMARY (%d errors): %s", len(e.Errs), strings.Join(msgs, " | "))
}

func (e *GuideErrors) Unwrap() []error { return e.Errs }

// A `.aon` entry file is unresolvable: aontu reads only `.aontu` as source.
// So this renames AND rewrites both includes — a repair, not a convenience.
func migrateLegacyGuide(folder string, prefix string) (bool, error) {
	guidePath := filepath.Join(folder, "guide", prefix+"guide.aontu")
	legacyGuide := filepath.Join(folder, "guide", prefix+"guide.aon")

	if pathExists(guidePath) || !pathExists(legacyGuide) {
		return false, nil
	}

	src, err := os.ReadFile(legacyGuide)
	if err != nil {
		return false, err
	}
	if err := os.WriteFile(guidePath,
		[]byte(migrateGuideIncludes(string(src), prefix)), 0644); err != nil {
		return false, err
	}
	os.Remove(legacyGuide)

	return true, nil
}

// A `.aontu` entry file may still include a `.aon` sibling, so the rename
// above never fires for it while its include still names an absent file.
func migrateLegacyGuideInclude(guidePath string, prefix string) (bool, error) {
	return rewriteGuide(guidePath, func(src string) string {
		return migrateGuideIncludes(src, prefix)
	})
}

func migrateGuideIncludePrefix(guidePath string, prefix string) (bool, error) {
	return rewriteGuide(guidePath, func(src string) string {
		return prefixGuideInclude(src, prefix)
	})
}

func rewriteGuide(guidePath string, rewrite func(string) string) (bool, error) {
	if !pathExists(guidePath) {
		return false, nil
	}

	src, err := os.ReadFile(guidePath)
	if err != nil {
		return false, err
	}

	migrated := rewrite(string(src))
	if migrated == string(src) {
		return false, nil
	}

	return true, os.WriteFile(guidePath, []byte(migrated), 0644)
}

func pathExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func migrateGuideIncludes(src string, prefix string) string {
	migrated := strings.ReplaceAll(src,
		`@"@voxgig/apidef/model/guide.aon"`, `@"@voxgig/apidef/model/guide.aontu"`)

	// The sibling include is written bare or with `./`; both name this file.
	for _, dir := range []string{"", "./"} {
		migrated = strings.ReplaceAll(migrated,
			`@"`+dir+prefix+`base-guide.aon"`, `@"`+dir+prefix+`base-guide.aontu"`)
	}

	return migrated
}

// aontu refuses a bare sibling include, so it gains the `./` it needs.
func prefixGuideInclude(src string, prefix string) string {
	return strings.ReplaceAll(src,
		`@"`+prefix+`base-guide.aontu"`, `@"./`+prefix+`base-guide.aontu"`)
}

func missingGuideMessage(path string, prefix string) string {
	return "@voxgig/apidef: guide: " + path + " defines no guide map; it needs the include " +
		"@\"./" + prefix + "base-guide.aontu\"."
}

func guideConflictMessage(path string, conflict *guideConflict) string {
	return fmt.Sprintf("@voxgig/apidef: guide: unresolved merge conflict at %s:%d\n"+
		"  %s\n"+
		"Resolve the marked block in %s.", path, conflict.Line, conflict.Text, path)
}

// Written into every base guide, so a reader of the file learns where an
// edit belongs before making one there.
func baseGuideHeader(prefix string) []string {
	return []string{
		"# Generated from the API definition and overwritten on every build: do not",
		"# edit this file. Put customizations in the guide entry file, which includes",
		"# this one and overrides its defaults:",
		"#   " + prefix + "guide.aontu",
	}
}

type guideConflict struct {
	Line int    `json:"line"`
	Text string `json:"text"`
}

func findConflict(src string) *guideConflict {
	for i, line := range strings.Split(src, "\n") {
		if isConflictMarker(line) {
			return &guideConflict{Line: i + 1, Text: firstUTF16Units(line, 80)}
		}
	}
	return nil
}

// The TS port matches /^(<{7}|>{7})(?!<|>)/ and /^={7}(?!=)\s*$/; RE2 has no
// lookahead.
func isConflictMarker(line string) bool {
	for _, mark := range []string{"<", ">"} {
		if strings.HasPrefix(line, strings.Repeat(mark, 7)) {
			rest := line[7:]
			return !strings.HasPrefix(rest, "<") && !strings.HasPrefix(rest, ">")
		}
	}
	if strings.HasPrefix(line, "=======") {
		return "" == strings.Trim(line[7:], jsWhitespace)
	}
	return false
}

func firstUTF16Units(s string, n int) string {
	units := utf16.Encode([]rune(s))
	if len(units) <= n {
		return s
	}
	return string(utf16.Decode(units[:n]))
}

// aontu Go has no package include resolver, so the schema the TS port finds
// in its own npm package is served from the copy embedded in go/model. aontu
// allows whitespace after `@` and a double, single or backtick quote.
var modelIncludeRE = regexp.MustCompile(`@(\s*)(?:"@voxgig/apidef/model/([^"/]+)"|` +
	`'@voxgig/apidef/model/([^'/]+)'|` + "`@voxgig/apidef/model/([^`/]+)`)")

const modelIncludePrefix = "@voxgig/apidef/model/"

func evaluateGuide(guideDir string, guidePath string, src string) (any, error) {
	src, embedded, err := embedModelIncludes(src)
	if err != nil {
		return nil, err
	}
	defer embedded.cleanup()

	a := aontu.NewWithBase(guideDir)
	a.File = guidePath
	out, err := a.Generate(src)
	if err != nil {
		return nil, embedded.restore(err)
	}

	return out, nil
}

// embeddedModel records where the schema copies live and what each rewritten
// include replaced, so an error can be told in the entry file's own words.
type embeddedModel struct {
	dir      string
	includes map[string]string
}

func (e *embeddedModel) cleanup() {
	if e.dir != "" {
		os.RemoveAll(e.dir)
	}
}

func (e *embeddedModel) restore(err error) error {
	var aerr *aontu.AontuError
	if !errors.As(err, &aerr) {
		return err
	}

	pairs := []string{}
	for rewritten, original := range e.includes {
		pairs = append(pairs, rewritten, original)
	}
	if e.dir != "" {
		for _, form := range dirForms(e.dir) {
			pairs = append(pairs, form, modelIncludePrefix)
		}
	}
	replacer := strings.NewReplacer(pairs...)

	restored := *aerr
	restored.Msg = replacer.Replace(aerr.Msg)
	if aerr.Details != nil {
		restored.Details = map[string]string{}
		for k, v := range aerr.Details {
			restored.Details[k] = replacer.Replace(v)
		}
	}

	if "multisource_not_found" == restored.Code &&
		strings.Contains(restored.Msg, modelIncludePrefix) {
		return fmt.Errorf("@voxgig/apidef: guide: the Go port serves %s files only "+
			"to the guide entry file, which must include them directly: %w",
			modelIncludePrefix, &restored)
	}

	return &restored
}

// dirForms are the ways an error may spell a directory: with forward slashes,
// with the OS separator, escaped inside a JSON string, and with its symlinks
// and short names resolved, as Windows and macOS temporary paths have them.
func dirForms(dir string) []string {
	dirs := []string{dir}
	if real, err := filepath.EvalSymlinks(dir); err == nil && real != dir {
		dirs = append(dirs, real)
	}
	forms := []string{}
	for _, d := range dirs {
		native := d + string(filepath.Separator)
		forms = append(forms, filepath.ToSlash(d)+"/", native, strings.ReplaceAll(native, `\`, `\\`))
	}
	return forms
}

func embedModelIncludes(src string) (string, *embeddedModel, error) {
	embedded := &embeddedModel{includes: map[string]string{}}
	if !modelIncludeRE.MatchString(src) {
		return src, embedded, nil
	}

	dir, err := os.MkdirTemp("", "apidef-model-")
	if err == nil {
		dir, err = filepath.Abs(dir)
	}
	if err != nil {
		return "", embedded, err
	}
	embedded.dir = dir

	written := map[string]string{}
	var werr error
	out := modelIncludeRE.ReplaceAllStringFunc(src, func(include string) string {
		m := modelIncludeRE.FindStringSubmatch(include)
		name := m[2] + m[3] + m[4]
		path, ok := written[name]
		if !ok {
			data, rerr := model.Read(name)
			if rerr != nil {
				return include
			}
			path = filepath.Join(dir, name)
			if err := os.WriteFile(path, data, 0644); err != nil && werr == nil {
				werr = err
			}
			written[name] = path
		}
		rewritten := "@" + m[1] + jsonStringify(filepath.ToSlash(path))
		embedded.includes[rewritten] = include
		return rewritten
	})

	if werr != nil {
		embedded.cleanup()
		return "", &embeddedModel{}, werr
	}

	return out, embedded, nil
}

// guideJSON quotes as the TS writer's JSON.stringify does, so both ports
// write the same base-guide bytes.
func guideJSON(v any) string {
	if s, ok := v.(string); ok {
		return jsonStringify(s)
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.Encode(v)
	return strings.TrimSuffix(buf.String(), "\n")
}

// jsonStringify is JSON.stringify for a string, which leaves U+2028 and
// U+2029 raw where encoding/json escapes them.
func jsonStringify(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range s {
		writeJSONRune(&b, r)
	}
	b.WriteByte('"')
	return b.String()
}

// writeJSONRune writes r as JSON.stringify writes it inside a string.
func writeJSONRune(b *strings.Builder, r rune) {
	switch r {
	case '"':
		b.WriteString(`\"`)
	case '\\':
		b.WriteString(`\\`)
	case '\b':
		b.WriteString(`\b`)
	case '\f':
		b.WriteString(`\f`)
	case '\n':
		b.WriteString(`\n`)
	case '\r':
		b.WriteString(`\r`)
	case '\t':
		b.WriteString(`\t`)
	default:
		if r < 0x20 {
			fmt.Fprintf(b, `\u%04x`, r)
		} else {
			b.WriteRune(r)
		}
	}
}

func buildGuideSource(ctx *ApiDefContext, baseguide map[string]any, leave map[string][]string, reads bool) string {
	var blocks []string
	blocks = append(blocks, baseGuideHeader(ctx.Opts.OutPrefix)...)
	blocks = append(blocks, "", "guide: {")

	entity, _ := baseguide["entity"].(map[string]any)
	metrics, _ := baseguide["metrics"].(map[string]any)
	count, _ := metrics["count"].(map[string]any)

	entityCount := toInt(count["entity"])
	pathCount := toInt(count["path"])
	methodCount := toInt(count["method"])

	blocks = append(blocks, fmt.Sprintf("  metrics: count: entity: %d", entityCount))
	blocks = append(blocks, fmt.Sprintf("  metrics: count: path: %d", pathCount))
	blocks = append(blocks, fmt.Sprintf("  metrics: count: method: %d", methodCount))

	// Sort entity names for deterministic output
	entnames := sortedKeys(entity)
	for _, entname := range entnames {
		ent, _ := entity[entname].(map[string]any)
		if ent == nil {
			continue
		}
		blocks = append(blocks, fmt.Sprintf("\n  entity: %s: {", entname))

		paths, _ := ent["path"].(map[string]any)
		pathnames := sortedKeys(paths)

		entityops := [][]string{}
		for _, pathstr := range pathnames {
			entityops = append(entityops, pathLeftOut(paths[pathstr], pathstr, leave)...)
		}

		if active, ok := ent["active"].(bool); ok && !active {
			why := ""
			if reason, ok := ent["why_inactive"].(string); ok {
				why = " (" + reason + ")"
			}
			blocks = append(blocks,
				"    # Deactivated by the heuristic"+why+". Set"+
					" `active: true` here in guide.aontu to generate it as an entity.",
				"    active: *false")
		} else if entityleft := leftOutAll(entityops); entityleft != nil {
			blocks = append(blocks,
				"    # Left out by guide: leave ("+strings.Join(entityleft, ", ")+"). Set"+
					" `active: true` here, and on each path and operation wanted, in guide.aontu to"+
					" generate it.",
				"    active: *false")
		}

		session, _ := ent["session"].(map[string]any)
		blocks = append(blocks, sessionLines(session)...)

		for _, pathstr := range pathnames {
			path, _ := paths[pathstr].(map[string]any)
			if path == nil {
				continue
			}
			blocks = append(blocks, "    path: "+guideJSON(pathstr)+": {")

			if pathleft := leftOutAll(pathLeftOut(path, pathstr, leave)); pathleft != nil {
				blocks = append(blocks,
					"      # Left out by guide: leave ("+strings.Join(pathleft, ", ")+"). Set"+
						" `active: true` here, and on each operation wanted, in guide.aontu to generate it.",
					"      active: *false")
			}

			// Actions
			if action, ok := path["action"].(map[string]any); ok && len(action) > 0 {
				actionNames := sortedKeys(action)
				for _, actname := range actionNames {
					actdesc, _ := action[actname].(map[string]any)
					if actdesc["active"] == false {
						blocks = append(blocks,
							"      # Switched off by the heuristic ("+safeStr(actdesc["why_inactive"])+"). Set"+
								" `active: true` on it in guide.aontu to send it as an action.",
							"      action: "+guideJSON(actname)+": active: *false")
					} else {
						blocks = append(blocks, "      action: "+guideJSON(actname)+": {}")
					}
					binary, _ := actdesc["binary"].(map[string]any)
					blocks = append(blocks, binaryLines("      action: "+guideJSON(actname)+": binary: ", binary)...)
				}
			}

			// Renames
			if rename, ok := path["rename"].(map[string]any); ok {
				if param, ok := rename["param"].(map[string]any); ok {
					paramNames := sortedKeys(param)
					for _, psrc := range paramNames {
						rp := param[psrc]
						target := ""
						switch v := rp.(type) {
						case string:
							target = v
						case map[string]any:
							target, _ = v["target"].(string)
						}
						blocks = append(blocks, "      rename: param: "+guideJSON(psrc)+": *"+guideJSON(target))
					}
				}
			}

			// Operations
			if op, ok := path["op"].(map[string]any); ok {
				opnames := sortedKeys(op)
				for _, opname := range opnames {
					opdef, _ := op[opname].(map[string]any)
					if opdef == nil {
						continue
					}
					method, _ := opdef["method"].(string)
					if opleft := leave[method+" "+pathstr]; opleft != nil {
						blocks = append(blocks,
							"      # Left out by guide: leave ("+strings.Join(opleft, ", ")+"). Set"+
								" `active: true` on it in guide.aontu to generate it.",
							fmt.Sprintf("      op: %s: active: *false", opname))
					}
					blocks = append(blocks, fmt.Sprintf("      op: %s: method: *%s", opname, method))
					if named, ok := opdef["op"].(string); ok {
						blocks = append(blocks, fmt.Sprintf("      op: %s: op: *%s", opname, named))
					}

					if transform, ok := opdef["transform"].(map[string]any); ok {
						// Mirrors ts/src/guide/guide.ts: a list default is written bare.
						if res := transform["res"]; reads && res != nil {
							format := "      op: %s: transform: res: *(%s)|top"
							if _, isStr := res.(string); !isStr {
								format = "      op: %s: transform: res: *%s|top"
							}
							blocks = append(blocks, fmt.Sprintf(format, opname, guideJSON(res)))
						}
						// Mirrors ts/src/guide/guide.ts: a role at a time.
						page, _ := transform["page"].(map[string]any)
						for _, r := range pageRoles {
							if read, ok := page[r.role].(string); ok {
								blocks = append(blocks, fmt.Sprintf("      op: %s: transform: page: %s: *(%s)|top",
									opname, r.role, guideJSON(read)))
							}
						}
						param, _ := page["param"].(map[string]any)
						for _, part := range sortedKeys(param) {
							blocks = append(blocks, fmt.Sprintf("      op: %s: transform: page: param: %s: *(%s)|top",
								opname, part, guideJSON(param[part])))
						}
						if page["start"] != nil {
							blocks = append(blocks, fmt.Sprintf("      op: %s: transform: page: start: *%v|top",
								opname, page["start"]))
						}
					}

					links, _ := opdef["link"].(map[string]any)
					for _, url := range sortedKeys(links) {
						link, _ := links[url].(map[string]any)
						blocks = append(blocks,
							linkLines("      op: "+opname+": link: "+guideJSON(url)+": ", link)...)
					}
				}
			}

			blocks = append(blocks, "    }")
		}
		blocks = append(blocks, "  }")
	}

	blocks = append(blocks, "", "}")
	return strings.Join(blocks, "\n")
}

// What the switches leave out of each operation of a path, nil where one stays.
func pathLeftOut(path any, pathstr string, leave map[string][]string) [][]string {
	p, _ := path.(map[string]any)
	op, _ := p["op"].(map[string]any)
	out := [][]string{}
	for _, opname := range sortedKeys(op) {
		opdef, _ := op[opname].(map[string]any)
		method, _ := opdef["method"].(string)
		out = append(out, leave[method+" "+pathstr])
	}
	return out
}

// binaryLines mirrors ts/src/guide/guide.ts.
func binaryLines(prefix string, binary map[string]any) []string {
	if binary == nil {
		return nil
	}
	lines := []string{}
	if binary["active"] == false {
		lines = append(lines,
			"      # Not a file slot by the heuristic ("+safeStr(binary["why_inactive"])+"). Set"+
				" `binary: active: true` here in guide.aontu to make it one.",
			prefix+"active: *false")
	}
	if field, ok := binary["field"].(string); ok {
		lines = append(lines, prefix+"field: *"+guideJSON(field)+"|top")
	}
	if binary["head"] == true {
		lines = append(lines, prefix+"head: *true")
	}
	if max, ok := binary["max"].(int); ok {
		lines = append(lines, prefix+"max: *"+strconv.Itoa(max)+"|top")
	}
	if len(lines) == 0 {
		return []string{prefix + "{}"}
	}
	return lines
}

// linkLines mirrors ts/src/guide/guide.ts.
func linkLines(prefix string, link map[string]any) []string {
	lines := []string{}
	if link["active"] == false {
		set := " `active: true`"
		if link["dir"] == nil {
			set = " `active: true` and `dir` (read or write)"
		}
		lines = append(lines,
			"      # Not a link to a file by the heuristic ("+safeStr(link["why_inactive"])+"). Set"+set+
				" on it in guide.aontu to make it one.",
			prefix+"active: *false")
	}
	for _, key := range []string{"slot", "dir", "expires", "method", "headers", "fields", "digest", "session"} {
		if text, ok := link[key].(string); ok {
			lines = append(lines, prefix+key+": *"+guideJSON(text)+"|top")
		}
	}
	return lines
}

// sessionLines mirrors ts/src/guide/guide.ts.
func sessionLines(session map[string]any) []string {
	if session == nil {
		return nil
	}
	lines := []string{}
	if session["active"] == false {
		lines = append(lines,
			"    # Not a transfer session by the heuristic ("+safeStr(session["why_inactive"])+"). Set"+
				" `session: active: true` here in guide.aontu to make it one.",
			"    session: active: *false")
	}
	for _, key := range []string{"dialect", "path", "append", "offset"} {
		if value, ok := session[key].(string); ok {
			lines = append(lines, "    session: "+key+": *"+guideJSON(value))
		}
	}
	return lines
}

// heuristic01 is the primary heuristic for extracting entities from OpenAPI paths.
func heuristic01(ctx *ApiDefContext) (map[string]any, error) {
	def := ctx.Def
	paths, _ := def["paths"].(map[string]any)

	guide := map[string]any{
		"control": map[string]any{},
		"entity":  map[string]any{},
		"metrics": map[string]any{
			"count": map[string]any{
				"path":        0,
				"method":      0,
				"tag":         0,
				"cmp":         0,
				"entity":      0,
				"origcmprefs": map[string]int{},
			},
			"found": map[string]any{
				"tag": map[string]any{},
				"cmp": map[string]any{},
			},
		},
	}

	data := map[string]any{
		"def":   def,
		"guide": guide,
		"work": map[string]any{
			"cmpNamespace":    CmpNamespace(def),
			"wordBreaks":      WordBreaks(def),
			"pathmap":         map[string]any{},
			"entmap":          map[string]any{},
			"envelope":        map[string]string{},
			"listEnvelope":    map[string]bool{},
			"envelopePaths":   map[string][]string{},
			"recordResources": map[string]bool{},
			"tagItems":        map[string]map[string]map[string]bool{},
			"claims":          map[string]map[string]bool{},
			"claimowner":      map[string]any{},
			"claimrecord":     map[string]string{},
			"pathowner":       map[string]any{},
			"recordowner":     map[string]string{},
			"sharing": &sharingWork{
				records: map[string]bool{},
				yields:  map[string]bool{},
			},
			"entity": map[string]any{
				"count": map[string]any{
					"seen":       0,
					"unresolved": 0,
				},
			},
		},
	}

	metricsMap := guide["metrics"].(map[string]any)
	countMap := metricsMap["count"].(map[string]any)
	foundMap := metricsMap["found"].(map[string]any)
	tagMap := foundMap["tag"].(map[string]any)

	work := data["work"].(map[string]any)
	pathmap := work["pathmap"].(map[string]any)

	// Phase 1: MeasurePath + MeasureMethod + PreparePath
	for _, pathstr := range sortedKeys(paths) {
		pathdef := paths[pathstr]
		pathdefMap, _ := pathdef.(map[string]any)
		if !isPathItem(pathstr, pathdef) {
			continue
		}

		// MeasurePath
		countMap["path"] = toInt(countMap["path"]) + 1

		methodCount := 0
		httpMethods := []string{"get", "post", "put", "patch", "delete", "head", "options", "query"}
		for _, m := range httpMethods {
			if _, ok := pathdefMap[m]; ok {
				methodCount++
			}
		}
		countMap["method"] = toInt(countMap["method"]) + methodCount

		// MeasureMethod - collect tags from each method
		for _, m := range httpMethods {
			mdef, ok := pathdefMap[m].(map[string]any)
			if !ok {
				continue
			}
			pathtags, _ := mdef["tags"].([]any)
			if pathtags != nil {
				for _, tag := range pathtags {
					tagStr, ok := tag.(string)
					if ok && tagStr != "" {
						if _, exists := tagMap[tagStr]; !exists {
							countMap["tag"] = toInt(countMap["tag"]) + 1
							tagMap[tagStr] = map[string]any{
								"name":  tagStr,
								"canon": LiteralName(tagStr),
							}
						}
					}
				}
			}
		}

		// PreparePath
		parts := guideParts(pathstr)
		pathmap[pathstr] = map[string]any{
			"path":  pathstr,
			"def":   pathdefMap,
			"parts": parts,
			"op":    map[string]any{},
		}
	}

	// Phase 2: MeasureRef - count component schema references
	refCounts := CountRefs(def)
	origcmprefs, _ := countMap["origcmprefs"].(map[string]int)
	cmpMap := foundMap["cmp"].(map[string]any)
	for _, xrefVal := range sortedKeysInt64(refCounts) {
		if !cmpXrefRE.MatchString(xrefVal) {
			continue
		}
		m := xrefRE.FindStringSubmatch(xrefVal)
		if m != nil {
			name := CanonizeCmpName(m[2])
			if _, exists := origcmprefs[name]; !exists {
				countMap["cmp"] = toInt(countMap["cmp"]) + 1
				origcmprefs[name] = 0
			}
			origcmprefs[name] = int(refSatAdd(int64(origcmprefs[name]), refCounts[xrefVal]))

			if _, exists := cmpMap[name]; !exists {
				cmpMap[name] = map[string]any{"orig": m[2]}
			}
		}
	}

	// Phase 3: selectAllMethods + process each method
	allMethods := selectAllMethods(ctx, data)
	work["methods"] = allMethods

	for _, mdesc := range allMethods {
		measureEnvelope(data, mdesc)
	}
	measureEnvelopeItems(data)
	work["answered"] = answeredRefs(def, work["envelope"].(map[string]string))
	work["listed"] = listedRefs(def)

	for _, mdesc := range allMethods {
		measureSharing(data, mdesc)
	}
	measureShared(data)

	for _, mdesc := range allMethods {
		resolveEntityComponent(data, mdesc)
		measureTagItems(data, mdesc)
	}

	for _, mdesc := range allMethods {
		measureClaims(data, mdesc)
	}

	for _, mdesc := range allMethods {
		resolveEntityName(ctx, data, mdesc)
		renameParams(ctx, data, mdesc)
		findActions(data, mdesc)
		resolveOperation(data, mdesc)
		resolveTransform(ctx, data, mdesc)
	}

	// Phase 4: BuildEntity
	entmap := work["entmap"].(map[string]any)
	for _, k := range sortedKeys(entmap) {
		versionActions(entmap[k])
		buildEntity(data, entmap[k])
	}

	countMap["entity"] = toInt(countMap["entity"]) - len(mergeCollectionPaths(guide,
		func(pathStr string, methods []string, collection bool) string {
			return pathRecordRef(def, pathStr, methods, collection, true)
		},
		func(sharePath string, shareMethods []string, itemPath string, itemMethods []string) bool {
			return distinctShare(def, sharePath, shareMethods, itemPath, itemMethods)
		}))

	countMap["entity"] = toInt(countMap["entity"]) - len(mergeFoldedEntities(guide))
	countMap["entity"] = toInt(countMap["entity"]) - len(mergeCommandEntities(guide,
		func(pathStr string) bool { return childCommand(data, pathStr) }))
	countMap["entity"] = toInt(countMap["entity"]) - len(joinPathMethods(guide, func(method string) int {
		if r, ok := METHOD_CONSIDER_ORDER[method]; ok {
			return r
		}
		return math.MaxInt
	}))

	added, emptied := separateNamespaces(guide,
		func(pathStr string, methods []string, collection bool) string {
			return pathRecordRef(def, pathStr, methods, collection, true)
		},
		func(part string) bool { return isVersionPart(part) || bareVersionRE.MatchString(part) },
		func(ref string) string { return cleanCmp(data, cmpRefName(ref)) })
	countMap["entity"] = toInt(countMap["entity"]) + len(added) - len(emptied)

	// After the merge, which can move a path onto another entity.
	entities, _ := guide["entity"].(map[string]any)
	for _, ename := range sortedKeys(entities) {
		if entity, ok := entities[ename].(map[string]any); ok {
			nameEntityParams(entity)
		}
	}

	separateSharedPoints(guide, def)

	markFileSlots(guide, def, func(entity map[string]any) any {
		return cmpSchemaOf(data, safeStr(entity["orig"]))
	})
	markSessions(guide, def)
	markLinks(guide, def)

	ctx.NearMiss = nearMisses(data, guide)

	return guide, nil
}

// routeEvidence mirrors routeEvidence in ts/src/guide/heuristic01.ts.
func routeEvidence(data map[string]any, mdesc map[string]any) [][2]string {
	evidence := [][2]string{}
	parts := pathParts(data, safeStr(mdesc["path"]))
	if pm := matchEntityPath(parts); pm != nil && !shortLiteral(pm, parts) {
		evidence = append(evidence, [2]string{"path", pathNoun(pm, parts, &[]string{})})
	}
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	tagged := safeStr(ment["ref"]) == "tag"
	var response any
	if tagged {
		response = ment["rescmp"]
	} else if ment != nil {
		response = ment["cmp"]
	}
	responseName, _ := response.(string)
	responded := responseName != ""
	if responded {
		evidence = append(evidence, [2]string{"response", responseName})
	}
	if tagged {
		evidence = append(evidence, [2]string{"tag", safeStr(ment["cmp"])})
	}
	if !responded {
		if body := commandBodyName(data, mdesc); body != "" {
			evidence = append(evidence, [2]string{"body", body})
		}
	}
	for i := range evidence {
		evidence[i][1] = Depluralize(Canonize(evidence[i][1]))
	}
	return evidence
}

// nearMisses mirrors nearMisses in ts/src/guide/heuristic01.ts.
func nearMisses(data map[string]any, guide map[string]any) []NearMissEntry {
	type choice struct {
		entity  string
		actions []string
	}
	chosen := map[string]choice{}
	entities, _ := guide["entity"].(map[string]any)
	for _, entname := range sortedKeys(entities) {
		entity, _ := entities[entname].(map[string]any)
		paths, _ := entity["path"].(map[string]any)
		for _, pathStr := range sortedKeys(paths) {
			gpath, _ := paths[pathStr].(map[string]any)
			ops, _ := gpath["op"].(map[string]any)
			actions := activeActions(gpath["action"])
			for _, opname := range sortedKeys(ops) {
				op, _ := ops[opname].(map[string]any)
				chosen[safeStr(op["method"])+" "+pathStr] = choice{entname, sortedKeys(actions)}
			}
		}
	}
	work, _ := data["work"].(map[string]any)
	methods, _ := work["methods"].([]map[string]any)
	entries := []NearMissEntry{}
	for _, mdesc := range methods {
		route := safeStr(mdesc["method"]) + " " + safeStr(mdesc["path"])
		pick, ok := chosen[route]
		if !ok {
			continue
		}
		if miss := NearMiss(pick.entity, routeEvidence(data, mdesc), pick.actions); miss != nil {
			entries = append(entries, NearMissEntry{Route: route, Entity: pick.entity, NearMissResult: *miss})
		}
	}
	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].Margin != entries[j].Margin {
			return entries[i].Margin < entries[j].Margin
		}
		return lessUTF16(entries[i].Route, entries[j].Route)
	})
	return entries
}

// measureSharing mirrors MeasureSharing in ts/src/guide/heuristic01.ts.
func measureSharing(data map[string]any, mdesc map[string]any) {
	work := data["work"].(map[string]any)
	sharing := work["sharing"].(*sharingWork)
	pathStr, _ := mdesc["path"].(string)
	methodName, _ := mdesc["method"].(string)
	op := methodOpname(mdesc, matchEntityPath(pathParts(data, pathStr)), &[]string{})

	envelope := work["envelope"].(map[string]string)
	responses, _ := mdesc["responses"].(map[string]any)
	def, _ := data["def"].(map[string]any)
	answered := work["answered"].(map[string]bool)
	recordResources := work["recordResources"].(map[string]bool)
	resource := pathResource(pathParts(data, pathStr), methodName)
	for _, xref := range findPotentialSchemaRefs(pathStr, methodName, responses, envelope, answered, &[]string{}) {
		m := xrefRE.FindStringSubmatch(xref)
		if m == nil {
			continue
		}
		cmp := CanonizeCmpName(m[2])
		record := declaresID(refSchema(def, xref))
		sharing.routes = append(sharing.routes, SharingRoute{Cmp: cmp, Method: methodName, Path: pathStr, Op: op})
		sharing.records[cmp] = sharing.records[cmp] || record
		if record && resource != "" {
			recordResources[resource] = true
		}
	}
}

// measureShared mirrors MeasureShared in ts/src/guide/heuristic01.ts.
func measureShared(data map[string]any) {
	sharing := data["work"].(map[string]any)["sharing"].(*sharingWork)
	records := []string{}
	for _, cmp := range sortedKeysBool(sharing.records) {
		if sharing.records[cmp] {
			records = append(records, cmp)
		}
	}
	for _, key := range sharedRoutes(sharing.routes, records) {
		sharing.yields[key] = true
	}
}

type sharingWork struct {
	routes  []SharingRoute
	records map[string]bool
	yields  map[string]bool
}

func pathParts(data map[string]any, pathStr string) []string {
	work, _ := data["work"].(map[string]any)
	pathmap, _ := work["pathmap"].(map[string]any)
	entry, _ := pathmap[pathStr].(map[string]any)
	parts, _ := entry["parts"].([]string)
	return parts
}

// isPathItem mirrors ts/src/guide/heuristic01.ts: a vendor extension beside
// the paths is no path, as apidef reads no `x-` key.
func isPathItem(key string, pathdef any) bool {
	m, ok := pathdef.(map[string]any)
	return ok && m != nil && !strings.HasPrefix(key, "x-")
}

// selectAllMethods collects all path+method combinations, sorted by path then method order.
func selectAllMethods(ctx *ApiDefContext, data map[string]any) []map[string]any {
	def := ctx.Def
	paths, _ := def["paths"].(map[string]any)

	var methods []map[string]any

	for _, pathstr := range sortedKeys(paths) {
		pathdef := paths[pathstr]
		pdef, _ := pathdef.(map[string]any)
		if !isPathItem(pathstr, pathdef) {
			continue
		}
		for _, mkey := range sortedKeys(pdef) {
			mval := pdef[mkey]
			method := strings.ToUpper(mkey)
			if _, ok := METHOD_CONSIDER_ORDER[method]; !ok {
				continue
			}
			mdef, _ := mval.(map[string]any)
			if mdef == nil {
				continue
			}

			var tags []any
			if t, ok := mdef["tags"].([]any); ok {
				tags = t
			}

			mdesc := map[string]any{
				"path":        pathstr,
				"method":      method,
				"summary":     mdef["summary"],
				"operationId": mdef["operationId"],
				"tags":        tags,
				"parameters":  mdef["parameters"],
				"responses":   mdef["responses"],
				"requestBody": mdef["requestBody"],
				"security":    mdef["security"],
				"deprecated":  mdef["deprecated"] == true,
			}
			methods = append(methods, mdesc)
		}
	}

	// Parents resolve before their children whatever the keys are called, so
	// the paths compare with their parameters normalised first.
	sort.Slice(methods, func(i, j int) bool {
		pi, _ := methods[i]["path"].(string)
		pj, _ := methods[j]["path"].(string)
		ni, nj := normalizeParams(pi), normalizeParams(pj)
		if ni != nj {
			return lessUTF16(ni, nj)
		}
		if pi != pj {
			return lessUTF16(pi, pj)
		}
		mi, _ := methods[i]["method"].(string)
		mj, _ := methods[j]["method"].(string)
		return METHOD_CONSIDER_ORDER[mi] < METHOD_CONSIDER_ORDER[mj]
	})

	return methods
}

// measureEnvelope mirrors MeasureEnvelope in ts/src/guide/heuristic01.ts.
func measureEnvelope(data map[string]any, mdesc map[string]any) {
	work := data["work"].(map[string]any)
	envelope := work["envelope"].(map[string]string)
	listEnvelope := work["listEnvelope"].(map[string]bool)
	envelopePaths := work["envelopePaths"].(map[string][]string)
	pathStr, _ := mdesc["path"].(string)
	pathmap, _ := work["pathmap"].(map[string]any)
	pathEntry, _ := pathmap[pathStr].(map[string]any)
	parts, _ := pathEntry["parts"].([]string)
	opname := methodOpname(mdesc, matchEntityPath(parts), &[]string{})

	responses, _ := mdesc["responses"].(map[string]any)
	unwrapref, _ := getResponseSchema(successResponse(responses))["x-ref"].(string)
	if singletonOf(data, pathStr) != "" {
		unwrapref = ""
	}
	for _, schema := range successSchemas(responses) {
		xref, ok := schema["x-ref"].(string)
		if !ok {
			continue
		}
		itemref := ""
		if opname != "" && xref == unwrapref {
			itemref = envelopeItemRef(schema, opname)
		}
		if prior, seen := envelope[xref]; seen && prior == "" {
			itemref = ""
		}
		envelope[xref] = itemref
		// Only a list unwraps a page, so every unwrapping operation agrees here.
		listEnvelope[xref] = opname == "list"
		envelopePaths[xref] = append(envelopePaths[xref], pathStr)
	}
}

// measureEnvelopeItems mirrors MeasureEnvelopeItems in ts/src/guide/heuristic01.ts.
func measureEnvelopeItems(data map[string]any) {
	work := data["work"].(map[string]any)
	envelope := work["envelope"].(map[string]string)
	carriers := map[string][]string{}
	for xref, itemref := range envelope {
		if itemref != "" {
			carriers[itemref] = append(carriers[itemref], xref)
		}
	}
	for _, xrefs := range carriers {
		if len(xrefs) > 1 && !isPageAndItsItem(work, xrefs) {
			for _, xref := range xrefs {
				envelope[xref] = ""
			}
		}
	}
}

// pathShape mirrors the shape closure in ts/src/guide/heuristic01.ts: params
// blanked, a trailing slash dropped, the root kept.
func pathShape(path string) string {
	shape := strings.TrimRight(pathParamRE.ReplaceAllString(path, "{}"), "/")
	if shape == "" {
		return "/"
	}
	return shape
}

// isPageAndItsItem mirrors isPageAndItsItem in ts/src/guide/heuristic01.ts.
func isPageAndItsItem(work map[string]any, xrefs []string) bool {
	listEnvelope := work["listEnvelope"].(map[string]bool)
	envelopePaths := work["envelopePaths"].(map[string][]string)
	pages, items := []string{}, []string{}
	for _, xref := range xrefs {
		if listEnvelope[xref] {
			pages = append(pages, xref)
		} else {
			items = append(items, xref)
		}
	}
	if len(pages) != 1 || len(items) != 1 {
		return false
	}
	for _, path := range envelopePaths[items[0]] {
		path = pathShape(path)
		for _, page := range envelopePaths[pages[0]] {
			page = pathShape(page)
			if path == page || strings.HasPrefix(path, page+"/") {
				return true
			}
		}
	}
	return false
}

// resolveEntityComponent finds potential schema refs and determines entity component.
func resolveEntityComponent(data map[string]any, mdesc map[string]any) {
	guide := data["guide"].(map[string]any)
	metricsMap := guide["metrics"].(map[string]any)
	countMap := metricsMap["count"].(map[string]any)
	foundMap := metricsMap["found"].(map[string]any)
	origcmprefs, _ := countMap["origcmprefs"].(map[string]int)

	work := data["work"].(map[string]any)

	methodName, _ := mdesc["method"].(string)
	pathStr, _ := mdesc["path"].(string)

	pathmapEntry, _ := work["pathmap"].(map[string]any)
	pathEntry, _ := pathmapEntry[pathStr].(map[string]any)
	parts, _ := pathEntry["parts"].([]string)

	var whyCmp []string

	responses, _ := mdesc["responses"].(map[string]any)

	envelope, _ := work["envelope"].(map[string]string)
	answered, _ := work["answered"].(map[string]bool)
	origxrefs := findPotentialSchemaRefs(pathStr, methodName, responses, envelope, answered, &whyCmp)
	var origxrefMaps []map[string]any
	for _, val := range origxrefs {
		origxrefMaps = append(origxrefMaps, map[string]any{"val": val})
	}

	// Filter to component/schema refs, canonize names
	var cmpxrefs []map[string]any
	for _, xref := range origxrefMaps {
		val, _ := xref["val"].(string)
		if !strings.Contains(val, "schema") && !strings.Contains(val, "definitions") {
			continue
		}
		m := xrefRE.FindStringSubmatch(val)
		if m != nil {
			cmp := CanonizeCmpName(m[2])
			xref["cmp"] = cmp
			xref["origcmp"] = m[2]
			xref["origcmpref"] = cmp

			// Filter non-ent schemas
			if strings.Contains(val, "Meta") {
				continue
			}
			cmpxrefs = append(cmpxrefs, xref)
		}
	}

	for _, xref := range cmpxrefs {
		cmp, _ := xref["cmp"].(string)
		xref["cmp"] = cleanCmp(data, cmp)
	}

	cmpFoundMap, _ := foundMap["cmp"].(map[string]any)
	var cleanxrefs []map[string]any
	for _, xref := range cmpxrefs {
		for _, found := range unwrapCmp(cmpFoundMap, xref, &whyCmp) {
			if !genericCmp(safeStr(found["cmp"]), origcmprefs, cmpSchemaOf(data, safeStr(found["origcmp"]))) {
				cleanxrefs = append(cleanxrefs, found)
			}
		}
	}

	// Filter by path occurrence and frequency
	var goodxrefs []map[string]any
	for _, xref := range cleanxrefs {
		cmp, _ := xref["cmp"].(string)
		origcmpref, _ := xref["origcmpref"].(string)

		if len(cleanxrefs) <= 1 ||
			strings.Contains(strings.ToLower(pathStr), "/"+cmp+"/") ||
			entityOccursInPath(parts, cmp) {
			goodxrefs = append(goodxrefs, xref)
			continue
		}

		cmprefs := 0
		if v, ok := origcmprefs[origcmpref]; ok {
			cmprefs = v
		}
		mcount := toInt(countMap["method"])
		pcount := toInt(countMap["path"])
		methodRate := float64(-1)
		if mcount > 0 {
			methodRate = float64(cmprefs) / float64(mcount)
		}
		pathRate := float64(-1)
		if pcount > 0 {
			pathRate = float64(cmprefs) / float64(pcount)
		}

		infrequent := methodRate < IS_ENTCMP_METHOD_RATE || pathRate < IS_ENTCMP_PATH_RATE

		if !infrequent {
			DebugPath(pathStr, methodName, "CMP-INFREQ",
				xref["val"], "method:", methodRate, IS_ENTCMP_METHOD_RATE,
				"path:", pathRate, IS_ENTCMP_PATH_RATE)
		}

		if infrequent {
			goodxrefs = append(goodxrefs, xref)
		}
	}

	var out map[string]any

	if len(goodxrefs) > 0 {
		fcmp := goodxrefs[0]
		out = makeMethodEntityDesc(map[string]any{
			"ref":        fcmp["val"],
			"cmp":        fcmp["cmp"],
			"origcmp":    fcmp["origcmp"],
			"origcmpref": fcmp["origcmpref"],
			"entname":    fcmp["cmp"],
		})
	}

	// Check tags against components
	var tags []any
	if t, ok := mdesc["tags"].([]any); ok {
		tags = t
	}

	tagFoundMap := foundMap["tag"].(map[string]any)

	var goodtags []any
	for _, tag := range tags {
		tagStr, ok := tag.(string)
		if !ok {
			continue
		}
		tagdesc, _ := tagFoundMap[tagStr].(map[string]any)
		if tagdesc == nil {
			continue
		}
		ctag, _ := tagdesc["canon"].(string)
		_, cmpExists := cmpFoundMap[ctag]
		if cmpExists || out == nil {
			goodtags = append(goodtags, tag)
		}
	}

	DebugPath(pathStr, methodName, "TAGS", tags, goodtags, out, mdesc)

	if len(goodtags) > 0 {
		ftag, _ := goodtags[0].(string)
		tagdesc, _ := tagFoundMap[ftag].(map[string]any)
		if tagdesc != nil {
			tagcanon, _ := tagdesc["canon"].(string)
			_, tagcmpExists := cmpFoundMap[tagcanon]

			if tagcmpExists || out == nil {
				if out == nil {
					out = makeMethodEntityDesc(map[string]any{
						"ref":     "tag",
						"cmp":     tagcanon,
						"origcmp": ftag,
						"why_cmp": whyCmp,
						"entname": tagcanon,
					})
					whyCmp = append(whyCmp, "tag="+safeStr(out["cmp"]))
				} else if (strings.Contains(pathStr, "/"+ftag+"/") ||
					strings.Contains(pathStr, "/"+tagcanon+"/")) &&
					safeStr(out["cmp"]) != tagcanon {
					rescmp := safeStr(out["cmp"])
					rescmpoccur := origcmprefs[safeStr(out["origcmpref"])]
					out = makeMethodEntityDesc(map[string]any{
						"ref":     "tag",
						"cmp":     tagcanon,
						"origcmp": ftag,
						"why_cmp": whyCmp,
						"entname": tagcanon,
					})
					out["rescmp"] = rescmp
					out["rescmpoccur"] = rescmpoccur
					whyCmp = append(whyCmp, "tag/path="+safeStr(out["cmp"]))
				}
			}
		}
	}

	if out != nil {
		whyCmp = append(whyCmp, "cmp/resolve="+safeStr(out["cmp"]))
		out["why_cmp"] = whyCmp

		origcmpref := safeStr(out["origcmpref"])
		cmpoccur := 0
		if v, ok := origcmprefs[origcmpref]; ok {
			cmpoccur = v
		}
		out["cmpoccur"] = cmpoccur

		pcount := toInt(countMap["path"])
		mcount := toInt(countMap["method"])
		if pcount == 0 {
			out["path_rate"] = float64(-1)
		} else {
			out["path_rate"] = float64(cmpoccur) / float64(pcount)
		}
		if mcount == 0 {
			out["method_rate"] = float64(-1)
		} else {
			out["method_rate"] = float64(cmpoccur) / float64(mcount)
		}

		mdesc["MethodEntity"] = out
	}

	DebugPath(pathStr, methodName, "CMP-NAME", out, origxrefMaps, cleanxrefs, goodxrefs, goodtags)
}

// resolveEntityName uses path matchers to determine entity names.
func resolveEntityName(ctx *ApiDefContext, data map[string]any, mdesc map[string]any) {
	work := data["work"].(map[string]any)

	methodName, _ := mdesc["method"].(string)
	pathStr, _ := mdesc["path"].(string)

	pathmapEntry := work["pathmap"].(map[string]any)
	pathDesc, _ := pathmapEntry[pathStr].(map[string]any)
	parts, _ := pathDesc["parts"].([]string)

	entityWork := work["entity"].(map[string]any)
	entityCount := entityWork["count"].(map[string]any)
	entityCount["seen"] = toInt(entityCount["seen"]) + 1

	var ment map[string]any
	if me, ok := mdesc["MethodEntity"].(map[string]any); ok {
		ment = me
	}

	whyPath := []string{}

	if ment == nil {
		whyPath = append(whyPath, "no-desc")
		ment = makeMethodEntityDesc(map[string]any{})
		mdesc["MethodEntity"] = ment
	}

	if wc, ok := ment["why_cmp"].([]string); ok {
		whyPath = append(whyPath, wc...)
	}

	pm := matchEntityPath(parts)
	pathowner := work["pathowner"].(map[string]any)

	// A join counts only where it changes the entity the shape gives, so a
	// path the shape already names keeps the shape's reasons and actions.
	verbOnParent, hadVerbOnParent := ment["verb_on_parent"]
	whyShape := []string{}
	shaped, shapedNamed := pathEntityName(data, mdesc, parts, pm, pathowner, &whyShape)
	collectionEntity, why, stored := itemOfCollection(data, mdesc, parts)
	cmp := safeStr(ment["cmp"])

	entname, named := shaped, shapedNamed
	ownerName, ownerMethod, joined := "", "", false
	if collectionEntity == "" {
		ownerName, ownerMethod, joined = samePathOwner(work, mdesc)
	}
	parentName := ""
	if collectionEntity == "" && !joined {
		parentName = collectionOwner(work, mdesc, parts)
	}
	if joined && (!shapedNamed ||
		resplitFromCmpIn(ownerName, cmp, &[]string{}, wordBreaksOf(work)) !=
			resplitFromCmpIn(shaped, cmp, &[]string{}, wordBreaksOf(work))) {
		if hadVerbOnParent {
			ment["verb_on_parent"] = verbOnParent
		} else {
			delete(ment, "verb_on_parent")
		}
		ment["same_path"] = ownerName
		whyPath = append(whyPath, "same-path-tag="+ownerName+"/"+ownerMethod)
		entname, named = ownerName, true
	} else if parentName != "" && parentName != cmp {
		whyPath = append(whyPath, "collection-tag="+parentName)
		entname, named = parentName, true
	} else {
		whyPath = append(whyPath, whyShape...)
	}

	if !named {
		entityCount["unresolved"] = toInt(entityCount["unresolved"]) + 1
		entname = fmt.Sprintf("entity%d", toInt(entityCount["unresolved"]))
	}

	entname = resplitFromCmpIn(entname, cmp, &whyPath, wordBreaksOf(work))

	entmap := work["entmap"].(map[string]any)
	if collectionEntity != "" {
		whyPath = append(whyPath, why+"="+collectionEntity)
		entname = collectionEntity
	}

	rawEntname := entname
	if _, named := entmap[entname]; !stored && !named {
		entname = EnsureMinEntityName(entname, entmap)
	}

	// Get or create entity descriptor
	entdesc, _ := entmap[entname].(map[string]any)
	if entdesc == nil {
		entdesc = map[string]any{
			"name":     entname,
			"op":       map[string]any{},
			"why_path": whyPath,
			"longname": rawEntname,
		}
		// Copy ment fields into entdesc
		if cmp, ok := ment["cmp"]; ok {
			entdesc["cmp"] = cmp
		}
		if origcmp, ok := ment["origcmp"]; ok {
			entdesc["origcmp"] = origcmp
		}
		if origcmpref, ok := ment["origcmpref"]; ok {
			entdesc["origcmpref"] = origcmpref
		}
		entmap[entname] = entdesc
	}

	// Ensure path sub-map
	if entdesc["path"] == nil {
		entdesc["path"] = map[string]any{}
	}
	entPaths := entdesc["path"].(map[string]any)

	if entPaths[pathStr] == nil {
		entPaths[pathStr] = map[string]any{
			"rename":     map[string]any{"param": map[string]any{}},
			"why_rename": map[string]any{"why_param": map[string]any{}},
			"pm":         pm,
		}
	}
	pathEntry := entPaths[pathStr].(map[string]any)
	if pathEntry["op"] == nil {
		pathEntry["op"] = map[string]any{}
	}
	pathEntry["why_path"] = whyPath

	ment["entname"] = entname
	ment["pm"] = pm

	owners, _ := pathowner[pathStr].(map[string]any)
	if owners == nil {
		owners = map[string]any{}
		pathowner[pathStr] = owners
	}
	owners[methodName] = entname

	markRecordOwner(work["recordowner"].(map[string]string), pathStr, parts, ment, entname)

	DebugPath(pathStr, methodName, "RESOLVE-ENTITY-NAME", entname)
}

// collectionOwner mirrors ts/src/guide/heuristic01.ts: a method named only
// from its tag, on a verb route of singular words beneath an item, joins the
// entity that owns the item's collection when it is named for it.
func collectionOwner(work map[string]any, mdesc map[string]any, parts []string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	first := slices.IndexFunc(parts, isParam)
	if ment == nil || safeStr(ment["ref"]) != "tag" || first < 1 || first == len(parts)-1 ||
		slices.ContainsFunc(parts[first+1:], isParam) {
		return ""
	}
	verb := parts[first+1:]
	if len(verb) == 2 && Canonize(verb[0]) == "action" {
		verb = verb[1:]
	}
	if len(verb) > 2 || !allSingular(verb) {
		return ""
	}
	collection := "/" + strings.Join(parts[:first], "/")
	pathowner, _ := work["pathowner"].(map[string]any)
	owner := ""
	for _, path := range sortedKeys(pathowner) {
		if guidePath(path) != collection {
			continue
		}
		owners, _ := pathowner[path].(map[string]any)
		for _, method := range []string{"GET", "QUERY", "POST"} {
			if name := safeStr(owners[method]); name != "" {
				owner = name
				break
			}
		}
		break
	}
	if owner != Canonize(parts[first-1]) {
		return ""
	}
	return owner
}

func allSingular(parts []string) bool {
	for _, part := range parts {
		if !isSingular(part) {
			return false
		}
	}
	return true
}

// isSingular mirrors ts/src/guide/heuristic01.ts: a literal that names one
// thing rather than a collection.
func isSingular(part string) bool {
	lit := Snakify(part)
	return lit != "" && Depluralize(lit) == lit
}

// samePathOwner mirrors samePathOwner in ts/src/guide/heuristic01.ts: a
// method named only from its tag, as a DELETE answering 204 is, joins the
// entity a read of the same path resolved to when that read carries the same
// tag. It returns the entity and the read's method; joined is false where
// the TS returns null.
func samePathOwner(work map[string]any, mdesc map[string]any) (entity string, method string, joined bool) {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	pathStr, _ := mdesc["path"].(string)
	pathowner, _ := work["pathowner"].(map[string]any)
	owners, _ := pathowner[pathStr].(map[string]any)
	if owners == nil || ment == nil {
		return "", "", false
	}
	methods, _ := work["methods"].([]map[string]any)
	if safeStr(ment["ref"]) != "tag" {
		if safeStr(ment["cmp"]) != "" {
			return "", "", false
		}
		return componentReadOwner(pathStr, owners, methods)
	}
	tags := anyStrings(mdesc["tags"])
	for _, method := range []string{"GET", "QUERY", "PUT", "PATCH"} {
		entname := safeStr(owners[method])
		if entname == "" {
			continue
		}
		for _, read := range methods {
			if safeStr(read["path"]) != pathStr || safeStr(read["method"]) != method {
				continue
			}
			for _, tag := range anyStrings(read["tags"]) {
				for _, own := range tags {
					if own == tag {
						return entname, method, true
					}
				}
			}
		}
	}
	return "", "", false
}

func anyStrings(v any) []string {
	items, _ := v.([]any)
	out := []string{}
	for _, item := range items {
		if s, ok := item.(string); ok {
			out = append(out, s)
		}
	}
	return out
}

var reVersionSegment = regexp.MustCompile(`/v(\d+)(/|$)`)

var reVersionSuffix = regexp.MustCompile(`_v\d+$`)

// versionActions mirrors VersionActions in ts/src/guide/heuristic01.ts: of a
// route an API keeps in several versions, the highest version with an
// operation the spec does not deprecate is the route, and each other version
// becomes an action named for it, or suffixes the action its path has.
func versionActions(entval any) {
	entdesc, _ := entval.(map[string]any)
	entPaths, _ := entdesc["path"].(map[string]any)
	if entPaths == nil {
		return
	}

	type member struct {
		path    string
		version int
	}
	groups := map[string][]member{}
	var keys []string
	for _, pathStr := range sortedKeys(entPaths) {
		loc := reVersionSegment.FindStringSubmatchIndex(pathStr)
		if loc == nil {
			continue
		}
		key := pathStr[:loc[0]] + "/v" + pathStr[loc[4]:loc[5]] + pathStr[loc[1]:]
		version, _ := strconv.Atoi(pathStr[loc[2]:loc[3]])
		if _, seen := groups[key]; !seen {
			keys = append(keys, key)
		}
		groups[key] = append(groups[key], member{pathStr, version})
	}

	for _, key := range keys {
		members := groups[key]
		if len(members) < 2 {
			continue
		}
		var live []member
		for _, m := range members {
			pathdesc, _ := entPaths[m.path].(map[string]any)
			if toInt(pathdesc["deprecated_ops"]) < toInt(pathdesc["ops"]) {
				live = append(live, m)
			}
		}
		pool := members
		if 0 < len(live) {
			pool = live
		}
		route := pool[0]
		for _, m := range pool[1:] {
			if m.version > route.version {
				route = m
			}
		}

		for _, m := range members {
			if m == route {
				continue
			}
			pathdesc, _ := entPaths[m.path].(map[string]any)
			vname := "v" + strconv.Itoa(m.version)
			why := []string{"ent", safeStr(entdesc["name"]), "version", vname, "behind", route.path}
			actions, _ := pathdesc["action"].(map[string]any)
			next := map[string]any{}
			names := sortedKeys(actions)
			for _, actname := range names {
				act, _ := actions[actname].(map[string]any)
				prior, _ := act["why_action"].([]string)
				next[actname+"_"+vname] = map[string]any{
					"why_action": append(append([]string{}, prior...), why...),
				}
			}
			if 0 == len(names) {
				next[vname] = map[string]any{"why_action": why}
			}
			pathdesc["action"] = next
		}
	}
}

// pathEntityName mirrors ts/src/guide/heuristic01.ts; named is false where the
// TS returns null.
// The name a method's path shape and component give it, or false where
// neither does; a POST that reads or commands is named for what it reads or
// sends.
func pathEntityName(data map[string]any, mdesc map[string]any, parts []string,
	pm *PathMatchResult, pathowner map[string]any, why *[]string) (string, bool) {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = map[string]any{}
	}
	method := safeStr(mdesc["method"])
	joins := func(reason string, parent string, action string, view bool) (string, bool) {
		ment["verb_on_parent"] = action
		if 0 < len(parts) {
			ment["verb_on_parent"] = parts[len(parts)-1]
		}
		ment["view_on_parent"] = view
		ment["view_action"] = action
		*why = append(*why, reason+"="+parent)
		return parent, true
	}
	if parent, action, ok := methodOf(safeStr(mdesc["path"])); ok {
		return joins("method-name", parent, action, false)
	}
	if parent, action, ok := procedureOf(safeStr(mdesc["path"])); ok {
		return joins("procedure", parent, action, READ_METHODS[method])
	}
	if parent, action, ok := idsOfItem(data, parts, pathowner); ok {
		return joins("ids-of-item", parent, action, READ_METHODS[method])
	}
	if parent, action, ok := singletonPartOf(data, parts, pathowner); ok {
		return joins("singleton-part", parent, action, READ_METHODS[method])
	}
	if parent, action, reason, ok := readOfItem(data, mdesc, parts, pathowner); ok {
		return joins(reason, parent, action, READ_METHODS[method])
	}
	if parent, action, ok := relationshipOf(data, parts, pathowner); ok {
		return joins("relationship", parent, action, READ_METHODS[method])
	}
	if single := singletonOf(data, safeStr(mdesc["path"])); single != "" {
		name := shownName(data, cleanCmp(data, CanonizeCmpName(cmpRefName(single))),
			safeStr(mdesc["path"]))
		ment["singleton"] = true
		*why = append(*why, "singleton="+name)
		return name, true
	}
	if parent, action, ok := verbOfItem(data, mdesc, parts, pathowner); ok {
		return joins("verb-of-item", parent, action, READ_METHODS[method])
	}
	if parent, action, ok := viewOfItem(data, mdesc, parts, pathowner); ok {
		return joins("view-of-item", parent, action, true)
	}
	if parent, action, ok := subWriteOfItem(data, mdesc, parts, pathowner); ok {
		return joins("sub-write", parent, action, false)
	}
	if parent, action, ok := variantOfCollection(data, mdesc, parts, pathowner); ok {
		return joins("variant", parent, action, false)
	}
	if parent, action, ok := keyNounOf(data, mdesc, parts); ok {
		return joins("key-noun", parent, action, READ_METHODS[method])
	}
	if parent, action, ok := asyncResultOf(data, mdesc, parts); ok {
		return joins("async-result", parent, action, false)
	}
	if parent, action, ok := commandOfItem(data, mdesc, parts, pathowner); ok {
		return joins("command-of-item", parent, action, false)
	}
	// A short literal names nothing: the component the route answers, else
	// the route's key, else what a route with no literal is named by, else the
	// padded literal.
	if pm != nil && shortLiteral(pm, parts) {
		*why = append(*why, "short-literal")
		if answered := answeredCmp(data, mdesc); answered != "" {
			*why = append(*why, "answers="+answered)
			return answered, true
		}
		def, _ := data["def"].(map[string]any)
		work, _ := data["work"].(map[string]any)
		key := keyParamOf(def, safeStr(mdesc["path"]), work)
		noun := ""
		if key != "" && !versionParamRE.MatchString(key) {
			noun = ParamNoun(key)
		}
		if 3 <= len(noun) {
			*why = append(*why, "infer-key="+key)
			return noun, true
		}
		params := []string{}
		for _, part := range parts {
			if isParam(part) {
				params = append(params, part)
			}
		}
		if name := inferEntityName(data, mdesc, params, why); name != "" {
			return name, true
		}
		return shapeEntityName(data, mdesc, parts, pm, pathowner, why)
	}
	// A read whose literal is a lone verb or a generic word is named for what
	// it answers; a write stays a command.
	if pm != nil && READ_METHODS[method] && nounless(pm, parts) {
		if answered := answeredCmp(data, mdesc); answered != "" {
			*why = append(*why, "nounless;answers="+answered)
			return answered, true
		}
	}
	shaped, ok := shapeEntityName(data, mdesc, parts, pm, pathowner, why)
	if pm == nil || !ok {
		return shaped, ok
	}
	if read, isRead := postRead(mdesc, pm, parts, why); isRead {
		if read == "" {
			return shaped, ok
		}
		return read, true
	}
	if command := commandName(data, mdesc, pm, parts, why); command != "" {
		return command, true
	}
	if twin := commandTwin(data, mdesc, pm, parts, why); twin != "" {
		return twin, true
	}
	return shaped, ok
}

func shapeEntityName(data map[string]any, mdesc map[string]any, parts []string,
	pm *PathMatchResult, pathowner map[string]any, why *[]string) (string, bool) {
	expr := ""
	if pm != nil {
		expr = pm.Expr
	}

	switch expr {
	case "t/p/t/":
		return entityPathMatch_tpte(data, pm, mdesc, pathowner, why), true
	case "t/p/":
		return entityPathMatch_tpe(data, pm, mdesc, why), true
	case "p/t/":
		return entityPathMatch_pte(data, pm, mdesc, pathowner, why), true
	case "t/":
		return entityPathMatch_te(data, pm, mdesc, why), true
	case "t/p/p":
		return entityPathMatch_tpp(data, pm, mdesc, why), true
	}
	name := inferEntityName(data, mdesc, parts, why)
	return name, name != ""
}

// cleanCmp mirrors cleanCmp in ts/src/guide/heuristic01.ts: a measured
// component counts as known with or without the definition's namespace.
func cleanCmp(data map[string]any, name string) string {
	work, _ := data["work"].(map[string]any)
	ns, _ := work["cmpNamespace"].(string)
	return cleanComponentNameIn(name, func(n string) bool {
		return isOrigCmp(data, n) || (ns != "" && isOrigCmp(data, ns+"_"+n))
	}, ns)
}

// wordBreaksOf is the definition's word breaks the guide measured.
func wordBreaksOf(work map[string]any) map[string]string {
	breaks, _ := work["wordBreaks"].(map[string]string)
	return breaks
}

// markRecordOwner mirrors ts/src/guide/heuristic01.ts.
func markRecordOwner(recordowner map[string]string, pathStr string, parts []string,
	ment map[string]any, entname string) {
	last := ""
	for _, part := range parts {
		if !isParam(part) {
			last = part
		}
	}
	if _, seen := recordowner[pathStr]; !seen && isSchemaRef(safeStr(ment["ref"])) &&
		entname == safeStr(ment["cmp"]) && last != "" && entname == LiteralName(last) {
		recordowner[pathStr] = entname
	}
}

// renameParams renames path parameters to follow ID conventions.
func renameParams(ctx *ApiDefContext, data map[string]any, mdesc map[string]any) {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		return
	}

	pathStr, _ := mdesc["path"].(string)
	work := data["work"].(map[string]any)

	entname := safeStr(ment["entname"])
	entmap := work["entmap"].(map[string]any)
	entdesc, _ := entmap[entname].(map[string]any)
	if entdesc == nil {
		return
	}

	pathmapEntry := work["pathmap"].(map[string]any)
	pathdescEntry, _ := pathmapEntry[pathStr].(map[string]any)
	if pathdescEntry == nil {
		return
	}

	methodName, _ := mdesc["method"].(string)

	entPaths, _ := entdesc["path"].(map[string]any)
	pathDescEntry, _ := entPaths[pathStr].(map[string]any)
	if pathDescEntry == nil {
		return
	}

	// Ensure rename structure
	if pathDescEntry["rename"] == nil {
		pathDescEntry["rename"] = map[string]any{"param": map[string]any{}}
	}
	renameMap, _ := pathDescEntry["rename"].(map[string]any)
	if renameMap["param"] == nil {
		renameMap["param"] = map[string]any{}
	}

	if pathDescEntry["why_rename"] == nil {
		pathDescEntry["why_rename"] = map[string]any{"why_param": map[string]any{}}
	}
	whyRenameMap, _ := pathDescEntry["why_rename"].(map[string]any)
	if whyRenameMap["why_param"] == nil {
		whyRenameMap["why_param"] = map[string]any{}
	}

	if pathDescEntry["action"] == nil {
		pathDescEntry["action"] = map[string]any{}
	}
	if pathDescEntry["why_action"] == nil {
		pathDescEntry["why_action"] = map[string]any{}
	}

	paramRename := renameMap["param"].(map[string]any)
	whyParam := whyRenameMap["why_param"].(map[string]any)

	parts, _ := pathdescEntry["parts"].([]string)
	parts = verbParts(parts)

	applySnakeCaseRename := func() {
		for _, part := range parts {
			if !isParam(part) {
				continue
			}
			placeholder := ParamOf(part)
			snake := Depluralize(Snakify(NormalizeFieldName(placeholder)))
			if snake == placeholder {
				continue
			}
			if _, has := paramRename[placeholder]; has {
				continue
			}
			if whyParam[placeholder] == nil {
				whyParam[placeholder] = []string{}
			}
			updateParamRename(ctx, data, pathStr, methodName,
				paramRename, whyParam, placeholder, snake, "snake-case")
		}
	}

	if multParamEndMatch := PathMatch(pathStr, "p/p/"); multParamEndMatch != nil {
		applySnakeCaseRename()
		ment["rename"] = paramRename
		ment["why_rename"] = whyParam
		return
	}

	var origParams []string

	entdescName := safeStr(entdesc["name"])

	// A trailing parameter filters a path whose read answers a page of
	// records or a map of them, and picks the record a random, classifier or
	// lookup route answers.
	pathdefMap, _ := pathdescEntry["def"].(map[string]any)
	listedRecords, _ := work["listed"].(map[string]bool)
	filtered := pathAnswersPage(pathdefMap, pathStr, getPM(ment), listedRecords) ||
		pathAnswersRecordMap(pathdefMap) || randomRoute(parts) ||
		selectorRoute(parts, pathdefMap, entdescName)

	for partI := 0; partI < len(parts); partI++ {
		partStr := parts[partI]

		if !isParam(partStr) {
			continue
		}

		origParams = append(origParams, strings.ReplaceAll(ParamOf(partStr), "*", ""))

		oldParam := ParamOf(partStr)

		if whyParam[oldParam] == nil {
			whyParam[oldParam] = []string{}
		}

		lastPart := partI == len(parts)-1
		secondLastPart := partI == len(parts)-2
		notLastPart := partI < len(parts)-1
		hasParent := partI > 0 && !isParam(parts[partI-1])
		parentName := ""
		if hasParent {
			parentName = LiteralName(parts[partI-1])
		}
		notExactId := oldParam != "id"
		probablyAnId := strings.HasSuffix(oldParam, "id") ||
			strings.HasSuffix(oldParam, "Id") ||
			Canonize(oldParam) == parentName ||
			(strings.HasSuffix(oldParam, "_number") && parentName == entdescName)

		DebugPath(pathStr, methodName, "RENAME-PARAM-PART", parts, partI, partStr)

		// Id-like not at end, and after a possible entname.
		if probablyAnId && hasParent && notLastPart {

			if secondLastPart && "id" != parentName && parentName != entdescName &&
				strings.HasPrefix(entdescName, parentName+"_") &&
				strings.HasSuffix(entdescName, Canonize(parts[partI+1])) {
				// An entity named for the parent and the segment after the
				// parameter is a resource of the parent, keyed by the parent.
				if !isNameParam(oldParam) {
					updateParamRename(ctx, data, pathStr, methodName,
						paramRename, whyParam, oldParam,
						parentName+"_id", "parent-resource:"+parentName)
				}
			} else if secondLastPart && parentName != entdescName &&
				strings.HasPrefix(entdescName, parentName+"_") {
				// Actually an action
				updateParamRename(ctx, data, pathStr, methodName,
					paramRename, whyParam, oldParam,
					"id", "action-parent:"+entdescName)

				if partI+1 < len(parts) {
					updateAction(methodName, oldParam,
						parts[partI+1], entdesc, pathDescEntry, "action-not-parent")
				}
			} else if hasParent && parentName == entdescName {
				updateParamRename(ctx, data, pathStr, methodName,
					paramRename, whyParam, oldParam,
					"id", "id-parent-ent")
			} else if !isNameParam(oldParam) {
				updateParamRename(ctx, data, pathStr, methodName,
					paramRename, whyParam, oldParam,
					parentName+"_id", "parent:"+parentName)
			}
		} else if lastPart && notExactId && !filtered &&
			(!hasParent ||
				parentName == entdescName ||
				strings.HasSuffix(entdescName, "_"+parentName) ||
				verbAfterNoun(parts, partI, entdescName)) {
			// At end, but not called id
			updateParamRename(ctx, data, pathStr, methodName,
				paramRename, whyParam, oldParam,
				"id", fmt.Sprintf("end-id;%s;parent=%v/%s", methodName, hasParent, parentName))
		} else if notLastPart && partI > 1 && hasParent {
			// Not at end, has preceding non-param part

			if secondLastPart {
				if oldParam != "id" && LiteralName(partStr) == entdescName {
					updateParamRename(ctx, data, pathStr, methodName,
						paramRename, whyParam, oldParam,
						"id", "end-action")

					if partI+1 < len(parts) {
						updateAction(methodName, oldParam,
							parts[partI+1], entdesc, pathDescEntry, "end-action")
					}
				}
			} else {
				// Not primary ent
				newParamName := parentName + "_id"
				if newParamName != oldParam && !isNameParam(oldParam) {
					updateParamRename(ctx, data, pathStr, methodName,
						paramRename, whyParam, oldParam,
						newParamName, "not-primary")
				}
			}
		}

		// Remove duplicate renames (rename to same name)
		if renamed, ok := paramRename[oldParam].(string); ok && renamed == oldParam {
			delete(paramRename, oldParam)
			delete(whyParam, oldParam)
		}

		DebugPath(pathStr, methodName, "RENAME-PARAM", pathStr, methodName, partStr,
			oldParam, lastPart, secondLastPart, notLastPart, hasParent, parentName,
			notExactId, probablyAnId)
	}

	applySnakeCaseRename()

	ment["rename"] = paramRename
	ment["why_rename"] = whyParam
	ment["rename_orig"] = origParams
}

// findActions detects action endpoints.
func findActions(data map[string]any, mdesc map[string]any) {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		return
	}

	pathStr, _ := mdesc["path"].(string)
	work := data["work"].(map[string]any)

	entname := safeStr(ment["entname"])
	entmap := work["entmap"].(map[string]any)
	entdesc, _ := entmap[entname].(map[string]any)
	if entdesc == nil {
		return
	}

	entPaths, _ := entdesc["path"].(map[string]any)
	pathdesc, _ := entPaths[pathStr].(map[string]any)
	if pathdesc == nil {
		return
	}

	methodName, _ := mdesc["method"].(string)

	if pathdesc["action"] == nil {
		pathdesc["action"] = map[string]any{}
	}
	if pathdesc["why_action"] == nil {
		pathdesc["why_action"] = map[string]any{}
	}

	// The read the method joined has already found the path's actions; the
	// method's own tag names no resource on this path.
	if safeStr(ment["same_path"]) != "" {
		return
	}

	pathmapEntry := work["pathmap"].(map[string]any)
	pathEntry, _ := pathmapEntry[pathStr].(map[string]any)
	parts, _ := pathEntry["parts"].([]string)
	parts = withoutInnerNumbers(verbParts(parts))

	plen := len(parts)

	fourthLastPart := ""
	fourthLastPartCanon := ""
	thirdLastPart := ""
	thirdLastPartCanon := ""
	secondLastPart := ""
	secondLastPartCanon := ""
	lastPart := ""
	lastPartCanon := ""

	if plen >= 4 {
		fourthLastPart = parts[plen-4]
		fourthLastPartCanon = LiteralName(fourthLastPart)
	}
	if plen >= 3 {
		thirdLastPart = parts[plen-3]
		thirdLastPartCanon = LiteralName(thirdLastPart)
	}
	if plen >= 2 {
		secondLastPart = parts[plen-2]
		secondLastPartCanon = LiteralName(secondLastPart)
	}
	if plen >= 1 {
		lastPart = parts[plen-1]
		lastPartCanon = actionWord(lastPart)
	}

	cmp := safeStr(ment["cmp"])
	origcmp := safeStr(ment["origcmp"])

	matchesAt := func(canon string) bool {
		if canon == "" {
			return false
		}
		return (cmp != "" && canon == cmp) ||
			(origcmp != "" && canon == origcmp) ||
			canon == entname
	}

	if safeStr(ment["verb_on_parent"]) != "" {
		action, _ := pathdesc["action"].(map[string]any)
		if action == nil {
			action = map[string]any{}
			pathdesc["action"] = action
		}
		name := safeStr(ment["view_action"])
		if name == "" {
			name = lastPartCanon
		}
		if action[name] == nil && (isVerb(lastPart) || safeStr(ment["view_action"]) != "") {
			action[name] = map[string]any{
				"why_action": []string{"ent", safeStr(entdesc["name"]), "verb-on-parent", lastPart, methodName},
			}
		}
	} else if safeBool(ment["record_named"]) {
		// A route its record names ends in its collection's literal, not an
		// action; the collection action below still applies.
	} else if matchesAt(secondLastPartCanon) {
		// /api/foo/bar where foo is the entity and bar is the action, no id param
		if isVerb(lastPart) {
			updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, "no-param")
		}
	} else if matchesAt(thirdLastPartCanon) {
		// /api/foo/{param}/action
		if isParam(secondLastPart) && isVerb(lastPart) {
			updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc,
				"ent-param-2nd-last")
		}
	} else if matchesAt(fourthLastPartCanon) {
		// /api/foo/{param}/action/subaction
		if isParam(thirdLastPart) && isVerb(secondLastPart) && isVerb(lastPart) {
			oldActionName := secondLastPart + "/" + lastPart
			// `actions` only gathers the verbs: /{id}/actions/cancel is cancel.
			actionName := secondLastPartCanon + "_" + lastPartCanon
			if secondLastPartCanon == "action" {
				actionName = lastPartCanon
			}
			updateAction(methodName, oldActionName, actionName, entdesc, pathdesc,
				"ent-param-3rd-last")
		} else if isParam(thirdLastPart) && isParam(secondLastPart) && isVerb(lastPart) {
			// /api/foo/{parent}/{param}/action
			updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, "ent-keys-2nd-last")
		}
	} else if isVerb(lastPart) && keyRunBefore(parts, func(part string) bool { return matchesAt(LiteralName(part)) }) {
		// /api/foo/{a}/{b}/{c}/action
		updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, "ent-keys-before-last")
	}

	if collection := safeStr(ment["collection_action"]); collection != "" {
		action, _ := pathdesc["action"].(map[string]any)
		if action[collection] == nil {
			action[collection] = map[string]any{
				"why_action": []string{"ent", safeStr(entdesc["name"]), "collection", collection, methodName},
			}
		}
	}

	DebugPath(pathStr, methodName, "FIND-ACTIONS", cmp, parts, pathdesc["action"], pathdesc["why_action"])
}

// resolveOperation determines operation type from HTTP method.
func resolveOperation(data map[string]any, mdesc map[string]any) {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		return
	}

	pathStr, _ := mdesc["path"].(string)
	work := data["work"].(map[string]any)

	pathmapEntry := work["pathmap"].(map[string]any)
	pathmapPath, _ := pathmapEntry[pathStr].(map[string]any)
	parts, _ := pathmapPath["parts"].([]string)

	entname := safeStr(ment["entname"])
	entmap := work["entmap"].(map[string]any)
	entdesc, _ := entmap[entname].(map[string]any)
	if entdesc == nil {
		return
	}

	methodName, _ := mdesc["method"].(string)

	whyOp := []string{}
	ment["why_op"] = whyOp

	opname, ok := METHOD_IDOP[methodName]
	if !ok {
		whyOp = append(whyOp, "no-op:"+methodName)
		ment["why_op"] = whyOp
		return
	}
	standardOpname := opname

	if standardOpname == "load" {
		view := safeBool(ment["view_on_parent"])
		listedRecords, _ := work["listed"].(map[string]bool)
		if !view && !safeBool(ment["singleton"]) {
			if answersList(ResponseSchema, mdesc, getPM(ment), pathStr, &whyOp, listedRecords) {
				opname = "list"
			} else if nested := nestedList(data, mdesc, entdesc); nested != nil {
				opname = "list"
				whyOp = append(whyOp, "nested-list:"+nested.key)
			}
		}
		if view {
			whyOp = append(whyOp, "view")
		}
	} else if standardOpname == "create" && (safeBool(ment["post_read"]) || postReadVerb(mdesc, getPM(ment), parts) != "") {
		opname = "list"
		whyOp = append(whyOp, "post-read")
	} else {
		whyOp = append(whyOp, "not-load")
	}

	ment["opname"] = opname
	ment["why_opname"] = whyOp
	ment["why_op"] = whyOp

	entdesc["total_ops"] = toInt(entdesc["total_ops"]) + 1
	def, _ := data["def"].(map[string]any)
	if nil != authExchangeOp(mdesc, specSecuredByDefault(def)) {
		entdesc["authexchange_ops"] = toInt(entdesc["authexchange_ops"]) + 1
	}

	entPaths, _ := entdesc["path"].(map[string]any)
	pathEntry, _ := entPaths[pathStr].(map[string]any)
	if pathEntry == nil {
		return
	}
	pathEntry["ops"] = toInt(pathEntry["ops"]) + 1
	deprecated := 0
	if mdesc["deprecated"] == true {
		deprecated = 1
	}
	pathEntry["deprecated_ops"] = toInt(pathEntry["deprecated_ops"]) + deprecated

	op, _ := pathEntry["op"].(map[string]any)
	if op == nil {
		op = map[string]any{}
		pathEntry["op"] = op
	}

	opdef := map[string]any{
		"method": methodName,
		"why_op": strings.Join(whyOp, ";"),
	}

	if _, exists := op[opname]; !exists {
		op[opname] = opdef
		ment["opkey"] = opname
	} else {
		// Conflicting methods for same operation - METHOD_CONSIDER_ORDER wins
		ment["opkey"] = strings.ToLower(methodName)
		opdef["op"] = opname
		op[strings.ToLower(methodName)] = opdef
	}

	DebugPath(pathStr, methodName, "ResolveOperation", standardOpname, opname, whyOp, op)
}

var bodyKeyRE = regexp.MustCompile("^`body\\.([^.`]+)`$")

// bodyKey is the key a `body.<key>` read names, or "".
func bodyKey(res any) string {
	s, _ := res.(string)
	if m := bodyKeyRE.FindStringSubmatch(s); m != nil {
		return m[1]
	}
	return ""
}

// readWarning mirrors ts/src/guide/heuristic01.ts: the guide step holds these
// until the project guide can settle them.
func readWarning(ctx *ApiDefContext, method string, path string, subject string, advice string) {
	if ctx == nil {
		return
	}
	if ctx.Settle != nil {
		ctx.Settle = append(ctx.Settle, ReadWarning{Method: method, Path: path, Subject: subject, Advice: advice})
		return
	}
	if ctx.Warn != nil {
		ctx.Warn.Warn(map[string]any{"note": subject + ": " + advice})
	}
}

func backtickedKeys(keys []string) string {
	out := make([]string, len(keys))
	for i, k := range keys {
		out[i] = "`" + k + "`"
	}
	return strings.Join(out, ", ")
}

// warnListBody mirrors ts/src/guide/heuristic01.ts: a list that drops lists of
// records beside the one it reads, or reads one beside other data, is named.
func warnListBody(ctx *ApiDefContext, method string, path string, read answerRead) {
	if read.key == "" || read.props == nil {
		return
	}
	reads := "list " + method + " " + path + " reads " + safeStr(read.res)
	lists := recordLists(read.props)
	dropped := slices.DeleteFunc(slices.Clone(lists), func(k string) bool { return k == read.key })
	if 0 < len(dropped) {
		readWarning(ctx, method, path, reads+" and drops "+backtickedKeys(dropped),
			"declare the one it reads in guide.aontu")
	} else if read.key != read.listed && slices.Contains(lists, read.key) &&
		read.key != singleEnvelope(read.props, "list") {
		readWarning(ctx, method, path, reads+", beside data of the object it is in",
			"declare what it lists in guide.aontu")
	}
}

// warnRecordBody mirrors ts/src/guide/heuristic01.ts: what one record's read
// leaves out, such as the password of a new server.
func warnRecordBody(ctx *ApiDefContext, opname string, method string, path string, read answerRead) {
	if read.key == "" || read.props == nil {
		return
	}
	lists := recordLists(read.props)
	var dropped []string
	for _, k := range sortedKeys(read.props) {
		if k != read.key && !isStatusWord(k) && (slices.Contains(lists, k) || !describesAnswer(read.props, k)) {
			dropped = append(dropped, k)
		}
	}
	if 0 < len(dropped) {
		readWarning(ctx, method, path, opname+" "+method+" "+path+" reads "+safeStr(read.res)+" and drops "+
			backtickedKeys(dropped), "declare the one it reads in guide.aontu")
	}
}

func itemXref(prop any) string {
	return safeStr(listItems(prop)["x-ref"])
}

func jsLength(s string) int {
	return len(utf16.Encode([]rune(s)))
}

var listNameRE = regexp.MustCompile(`(?i)^(results?|items|records|data|entries|values?|objects|list|content)$`)
var pathSepRE = regexp.MustCompile(`[/:]`)

// routeRecordList mirrors ts/src/guide/heuristic01.ts: of several lists, the one
// the route's last word names, else a page's one of a common name, else the one
// another word names, back to the last parameter.
func routeRecordList(props map[string]any, path string, rescmp string) string {
	var lists []string
	for _, k := range recordLists(props) {
		if !isStatusWord(k) && (rescmp == "" || itemXref(props[k]) != rescmp) {
			lists = append(lists, k)
		}
	}
	if len(lists) < 2 {
		return ""
	}
	words := routeWords(path)
	if 0 < len(words) {
		if k := namedList(lists, words[0]); k != "" {
			return k
		}
	}
	if !holdsOwnData(props) || holdsPagePosition(props) {
		if k := onlyOne(lists, listNameRE.MatchString); k != "" {
			return k
		}
	}
	for i := 1; i < len(words); i++ {
		if k := namedList(lists, words[i]); k != "" {
			return k
		}
	}
	return ""
}

// routeWords is what a route's literals after its last parameter name, the last
// first.
func routeWords(path string) []string {
	var words []string
	for _, part := range pathSepRE.Split(path, -1) {
		if part == "" {
			continue
		}
		if isParam(part) {
			words = nil
		} else if word := Canonize(part); word != "" && !slices.Contains(readVerbs, word) {
			words = append(words, word)
		}
	}
	slices.Reverse(words)
	return words
}

func namedList(lists []string, word string) string {
	if k := onlyOne(lists, func(k string) bool { return Canonize(k) == word }); k != "" {
		return k
	}
	return onlyOne(lists, func(k string) bool {
		name := Canonize(k)
		return strings.HasSuffix(name, "_"+word) || strings.HasSuffix(word, "_"+name)
	})
}

func onlyOne(lists []string, fits func(k string) bool) string {
	found := ""
	for _, k := range lists {
		if fits(k) {
			if found != "" {
				return ""
			}
			found = k
		}
	}
	return found
}

// entityRecordList mirrors ts/src/guide/heuristic01.ts: named for the entity,
// else for the last words of its name, else the one list of the entity's
// component; a list of the response's own component is nested.
func entityRecordList(data map[string]any, props map[string]any, name string, rescmp string) string {
	var lists []string
	for _, k := range recordLists(props) {
		if rescmp == "" || itemXref(props[k]) != rescmp {
			lists = append(lists, k)
		}
	}
	for _, k := range lists {
		if Canonize(k) == name {
			return k
		}
	}
	var tail []string
	for _, k := range lists {
		if strings.HasSuffix(name, "_"+Canonize(k)) {
			tail = append(tail, k)
		}
	}
	sort.SliceStable(tail, func(i, j int) bool {
		return jsLength(Canonize(tail[i])) > jsLength(Canonize(tail[j]))
	})
	if 0 < len(tail) {
		return tail[0]
	}
	var own []string
	for _, k := range lists {
		if ref := itemXref(props[k]); ref != "" && cleanCmp(data, cmpRefName(ref)) == name {
			own = append(own, k)
		}
	}
	if 1 == len(own) {
		return own[0]
	}
	return ""
}

// answerEnvelope is the one envelope of an answer: its key, what it holds, and
// the body it is in.
type answerEnvelope struct {
	key   string
	props map[string]any
	body  map[string]any
}

// answerRead is where an operation reads its records: key is the property of
// props it reads.
type answerRead struct {
	res    any
	key    string
	props  map[string]any
	listed string
	outer  *answerEnvelope
}

func openEnvelope(mdesc map[string]any) *answerEnvelope {
	responses, _ := mdesc["responses"].(map[string]any)
	body := mergedProperties(ResponseSchema(successResponse(responses)))
	key := singleEnvelope(lessRequestProps(body), "load")
	if key == "" || strings.ContainsAny(key, ".`$") {
		return nil
	}
	props := mergedProperties(body[key])
	if props == nil {
		return nil
	}
	return &answerEnvelope{key: key, props: props, body: body}
}

// Names that wrap an answer without naming what it is.
var envelopeNameRE = regexp.MustCompile(`(?i)^(data|results?|body|payload|contents?|elements?|_?embedded)$|response$`)

// nestedList mirrors ts/src/guide/heuristic01.ts: the list inside an envelope,
// such as `data.payees`: the one the route or the entity is named for, else that
// of a page. Under a part of such a name, as the `offers` of a hotel are, a list
// beside an object is a field of its record.
func nestedList(data map[string]any, mdesc map[string]any, entdesc map[string]any) *answerRead {
	outer := openEnvelope(mdesc)
	if outer == nil {
		return nil
	}
	lists := slices.DeleteFunc(recordLists(outer.props), isStatusWord)
	if len(lists) == 0 {
		return nil
	}
	path, _ := mdesc["path"].(string)
	parts := guideParts(path)
	names := []string{safeStr(entdesc["name"])}
	named := ""
	if words := routeWords(path); 0 < len(words) {
		names = append(names, words[0])
	}
	if len(parts) == 0 || !isParam(parts[len(parts)-1]) {
		if 1 < len(names) {
			named = namedList(lists, names[1])
		}
		if named == "" {
			named = entityRecordList(data, outer.props, names[0], "")
		}
	}
	key := named
	if key == "" {
		key = lists[0]
	}
	beside, plain := false, true
	for _, k := range sortedKeys(outer.props) {
		if k != key && !describesAnswer(outer.props, k) {
			beside = true
			plain = plain && !isEntityWrapperProp(outer.props[k])
		}
	}
	paged := plain && outer.props["id"] == nil && holdsPagePosition(outer.props)
	page := len(lists) == 1 && (!beside || paged) &&
		(envelopeNameRE.MatchString(outer.key) || Canonize(outer.key) == Canonize(lists[0]))
	if (named == "" && !page) || (named != "" && !plain && !slices.Contains(names, Canonize(named))) {
		return nil
	}
	return nestedRead(outer, key, named)
}

// nestedRecord mirrors ts/src/guide/heuristic01.ts: the record named for the
// entity inside an envelope, such as `data.payee`: all the envelope holds, but
// for values beside it where the envelope names nothing.
func nestedRecord(data map[string]any, mdesc map[string]any, entdesc map[string]any) *answerRead {
	outer := openEnvelope(mdesc)
	entname := safeStr(entdesc["name"])
	isNamed := func(name string) bool {
		return name != "" && (name == entname || name == safeStr(entdesc["origname"]))
	}
	if outer == nil || isNamed(Snakify(outer.key)) {
		return nil
	}
	single, plural := "", ""
	for _, k := range sortedKeys(outer.props) {
		prop, _ := outer.props[k].(map[string]any)
		ref := safeStr(prop["x-ref"])
		if single == "" && (isNamed(k) || isNamed(Snakify(k)) || (ref != "" && cleanCmp(data, cmpRefName(ref)) == entname)) {
			single = k
		}
		if plural == "" && isNamed(Canonize(k)) {
			plural = k
		}
	}
	key := single
	if key == "" {
		key = plural
	}
	prop := outer.props[key]
	if islist, _ := propIsList(prop); key == "" || !isEntityWrapperProp(prop) || mayBeScalar(prop) || islist {
		return nil
	}
	// Under a plural name an object of undeclared names is a map of records, and
	// XML's container, `Tokens: { Token }`, is one more envelope.
	held := sortedKeys(mergedProperties(prop))
	if (len(held) == 0 && single == "") || (len(held) == 1 && Canonize(held[0]) == Canonize(key)) {
		return nil
	}
	path, _ := mdesc["path"].(string)
	entPaths, _ := entdesc["path"].(map[string]any)
	pathdesc, _ := entPaths[path].(map[string]any)
	actions, _ := pathdesc["action"].(map[string]any)
	loose := single != "" && len(actions) == 0 && envelopeNameRE.MatchString(outer.key)
	for _, k := range sortedKeys(outer.props) {
		if k != key && !describesAnswer(outer.props, k) &&
			(!loose || isEntityWrapperProp(outer.props[k]) || slices.Contains([]string{"id", entname + "_id"}, Snakify(k))) {
			return nil
		}
	}
	return nestedRead(outer, key, "")
}

func nestedRead(outer *answerEnvelope, key string, listed string) *answerRead {
	return &answerRead{res: "`body." + outer.key + "." + key + "`", key: key, props: outer.props, listed: listed, outer: outer}
}

// responseRead mirrors ts/src/guide/heuristic01.ts: what an operation reads
// from its response, its response's properties, and the entity's list it reads.
func responseRead(data map[string]any, mdesc map[string]any, entdesc map[string]any, opname string) answerRead {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	pathStr, _ := mdesc["path"].(string)
	methodName, _ := mdesc["method"].(string)

	if opname == "list" {
		if nested := nestedList(data, mdesc, entdesc); nested != nil {
			return *nested
		}
	}

	var res any

	responses, _ := mdesc["responses"].(map[string]any)
	resschema := ResponseSchema(successResponse(responses))
	resprops, _ := resschema["properties"].(map[string]any)
	DebugPath(pathStr, methodName, "TRANSFORM-RES", resprops)

	origname := safeStr(entdesc["origname"])
	ename := safeStr(entdesc["name"])

	// Mirrors ts/src/guide/heuristic01.ts: a response that is the component the
	// entity is named from, after cleaning, is the record itself, though one of
	// its properties shares the entity's name.
	resref, _ := resschema["x-ref"].(string)
	entcmp := safeStr(entdesc["cmp"])
	named := true
	if m := xrefRE.FindStringSubmatch(resref); m != nil && entcmp != "" {
		named = CanonizeCmpName(m[2]) != entcmp
	}

	// Mirrors ts/src/guide/heuristic01.ts: a composed response carries the
	// record as one of its parts, beside any properties of its own.
	partprops := mergedProperties(resschema)

	listed := ""
	if opname == "list" {
		listed = entityRecordList(data, partprops, ename, resref)
	}

	// Mirrors ts/src/guide/heuristic01.ts: a list reads records, so an object
	// named for the entity does not win over a list of them beside it, found
	// in the same parts the name is.
	var example any
	if opname == "list" {
		example = findExampleObject(mdesc, "")
	}
	records := ""
	if opname == "list" && partprops != nil {
		records = envelopePropWith(partprops, opname, example)
	}
	// Unless the route ends in the object's name.
	lastPart := ""
	for _, part := range strings.Split(pathStr, "/") {
		if part != "" {
			lastPart = part
		}
	}
	// Mirrors ts/src/guide/heuristic01.ts: the record of another entity holds
	// this one only in a member it requires.
	var required map[string]bool
	if m := xrefRE.FindStringSubmatch(resref); named && m != nil {
		work, _ := data["work"].(map[string]any)
		if otherRecord(work, cleanCmp(data, CanonizeCmpName(m[2])), ename) {
			required = mergedRequired(resschema)
		}
	}
	// A record that refers to its own kind, as a folder to its folders, wraps none.
	ownKind := func(prop any) bool {
		mprop, _ := prop.(map[string]any)
		return resref != "" && (safeStr(mprop["x-ref"]) == resref || itemXref(prop) == resref)
	}
	holdsRecord := func(prop any, key string) bool {
		if !isEntityWrapperProp(prop) || mayBeScalar(prop) || ownKind(prop) || (required != nil && !required[key]) {
			return false
		}
		islist, known := propIsList(prop)
		if "list" != opname && statesArray(prop) {
			return false
		}
		return records == "" || (known && islist) ||
			(lastPart != "" && !isParam(lastPart) && Snakify(lastPart) == Snakify(key))
	}

	// In the API's own casing, only beside what describes the request.
	wrappers := []string{origname, ename}
	for _, key := range sortedKeys(partprops) {
		islist, _ := propIsList(partprops[key])
		if Snakify(key) == ename && ("list" == opname || !islist) && standsAlone(partprops, key) {
			wrappers = append(wrappers, key)
		}
	}
	at := slices.IndexFunc(wrappers, func(key string) bool { return key != "" && holdsRecord(partprops[key], key) })
	// One record with an id of its own wraps none, as a place is no wrapper of its `location`.
	ownID := false
	for key, prop := range partprops {
		snake := Snakify(key)
		ownID = ownID || ("list" != opname && required == nil && ("id" == snake || ename+"_id" == snake) && !isEntityWrapperProp(prop))
	}

	// Nor does a view, as the balance of an account only names the account.
	entPaths, _ := entdesc["path"].(map[string]any)
	pathdesc, _ := entPaths[pathStr].(map[string]any)
	actions, _ := pathdesc["action"].(map[string]any)
	isView := false
	if "load" == opname && 0 < len(actions) && 0 <= at {
		for key := range partprops {
			isView = isView || (key != wrappers[at] && !describesAnswer(partprops, key))
		}
	}

	if listed != "" {
		res = "`body." + listed + "`"
	} else if named && !ownID && !isView && 0 <= at {
		res = "`body." + wrappers[at] + "`"
	} else if resprops != nil {
		// One record is read with what it inherits, as each Azure resource its id.
		declared := resprops
		if opname != "list" {
			declared = lessRequestProps(partprops)
		}
		envelope := envelopePropWith(declared, opname, example)
		if m := xrefRE.FindStringSubmatch(resref); m != nil &&
			(entcmp != "" && CanonizeCmpName(m[2]) == entcmp || CanonizeCmpName(m[2]) == ename) {
			envelope = singleEnvelope(declared, opname)
		}
		if envelope != "" {
			res = "`body." + envelope + "`"
		}
	}

	if res == nil {
		if envelope := composedEnvelopeProp(resschema, opname); envelope != "" {
			res = "`body." + envelope + "`"
		}
	}

	// Mirrors ts/src/guide/heuristic01.ts: one of several lists, chosen by its
	// name alone, gives way to the route's.
	if opname == "list" && listed == "" && slices.Contains(recordLists(partprops), bodyKey(res)) {
		if routed := routeRecordList(partprops, pathStr, resref); routed != "" {
			res = "`body." + routed + "`"
		}
	}

	// Mirrors ts/src/guide/heuristic01.ts: an item that is the entity's own
	// component is the record, as above.
	itemref := itemXref(resschema)
	itemNamed := true
	if m := xrefRE.FindStringSubmatch(itemref); m != nil && entcmp != "" {
		itemNamed = CanonizeCmpName(m[2]) != entcmp
	}
	if res == nil && opname == "list" && itemNamed {
		if key := itemEnvelopeKey(resschema, []string{origname, ename}); key != "" {
			res = itemEnvelopeTransform(key)
		}
	}

	// A singleton is read whole.
	if safeBool(ment["singleton"]) {
		res = nil
	}

	if opname != "list" {
		if inner := nestedRecord(data, mdesc, entdesc); inner != nil && res == "`body."+inner.outer.key+"`" {
			return *inner
		}
	}
	if res == nil {
		listed = ""
	}
	return answerRead{res: res, key: bodyKey(res), props: partprops, listed: listed}
}

// otherRecord mirrors ts/src/guide/heuristic01.ts: whether a component is the
// record a route named for another entity reads, known before any route is named.
func otherRecord(work map[string]any, cmp string, entname string) bool {
	if cmp == entname {
		return false
	}
	claimrecord, _ := work["claimrecord"].(map[string]string)
	for _, name := range claimrecord {
		if name == cmp {
			return true
		}
	}
	return false
}

// rekeyRead mirrors ts/src/guide/heuristic01.ts: keyed as resolveOperation keys
// a load.
func rekeyRead(mdesc map[string]any, op map[string]any, opname string, why string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	opkey := safeStr(ment["opkey"])
	opdef, _ := op[opkey].(map[string]any)
	delete(op, opkey)
	whyOp, _ := ment["why_op"].([]string)
	whyOp = append(whyOp, why)
	ment["why_op"] = whyOp
	ment["why_opname"] = whyOp
	if opdef != nil {
		opdef["why_op"] = strings.Join(whyOp, ";")
	}
	ment["opname"] = opname
	key := opname
	if existing, ok := op[opname]; ok && existing != nil {
		key = strings.ToLower(safeStr(mdesc["method"]))
	}
	ment["opkey"] = key
	if opdef != nil {
		delete(opdef, "op")
		if key != opname {
			opdef["op"] = opname
		}
	}
	op[key] = opdef
	return opname
}

func resolveTransform(ctx *ApiDefContext, data map[string]any, mdesc map[string]any) {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		return
	}

	pathStr, _ := mdesc["path"].(string)
	work := data["work"].(map[string]any)

	entname := safeStr(ment["entname"])
	entmap := work["entmap"].(map[string]any)
	entdesc, _ := entmap[entname].(map[string]any)
	if entdesc == nil {
		return
	}

	entPaths, _ := entdesc["path"].(map[string]any)
	pathdesc, _ := entPaths[pathStr].(map[string]any)
	if pathdesc == nil {
		return
	}

	methodName, _ := mdesc["method"].(string)
	opname := safeStr(ment["opname"])
	op, _ := pathdesc["op"].(map[string]any)

	read := responseRead(data, mdesc, entdesc, opname)

	// Mirrors ts/src/guide/heuristic01.ts: a read whose list would find no
	// records, but one object or the whole body, answers one record, and a read
	// of one record that finds none, but a list named for the entity, is a list.
	place := read.props[read.key]
	placeIsList, _ := propIsList(place)
	oneRecord := !placeIsList && isEntityWrapperProp(place)
	if read.res == nil {
		oneRecord = 0 < len(read.props)
	}
	last := pathStr[strings.LastIndex(pathStr, "/")+1:]
	lists := slices.DeleteFunc(recordLists(read.props), func(k string) bool { return !statesArray(read.props[k]) })
	if opname == "list" && oneRecord && op != nil {
		opname = rekeyRead(mdesc, op, "load", "one-record")
		read = responseRead(data, mdesc, entdesc, opname)
	} else if opname == "load" && read.res == nil && op != nil && !safeBool(ment["singleton"]) && !isParam(last) &&
		(slices.Contains(lists, safeStr(entdesc["origname"])) || slices.Contains(lists, safeStr(entdesc["name"]))) {
		opname = rekeyRead(mdesc, op, "list", "records")
		read = responseRead(data, mdesc, entdesc, opname)
	}

	// The request transform is the operation step's, read from the body the
	// guide names.
	transform := map[string]any{
		"res": read.res,
	}

	if opname == "list" {
		warnListBody(ctx, methodName, pathStr, read)

		// Mirrors ts/src/guide/heuristic01.ts: the page a list reads its
		// records from keeps its metadata beside them, and its operation
		// declares the parameters that ask for another one.
		page := map[string]any{}
		if islist, _ := propIsList(read.props[read.key]); islist && read.key != "" {
			maps.Copy(page, pageTransform(read.props, read.key, read.outer))
		}
		def, _ := data["def"].(map[string]any)
		maps.Copy(page, pageParams(askedNames(def, mdesc), page))
		if 0 < len(page) {
			transform["page"] = page
		}
	} else {
		warnRecordBody(ctx, opname, methodName, pathStr, read)
	}

	opkey := opname
	if key, ok := ment["opkey"].(string); ok {
		opkey = key
	}
	if (transform["res"] != nil || transform["page"] != nil) && op != nil && op[opkey] != nil {
		opEntry, _ := op[opkey].(map[string]any)
		if opEntry != nil {
			opEntry["transform"] = transform
		}
	}
}

// buildEntity constructs final guide entity entries.
func buildEntity(data map[string]any, entval any) {
	entdesc, _ := entval.(map[string]any)
	if entdesc == nil {
		return
	}

	guide := data["guide"].(map[string]any)
	metricsMap := guide["metrics"].(map[string]any)
	countMap := metricsMap["count"].(map[string]any)
	countMap["entity"] = toInt(countMap["entity"]) + 1

	entityMap := guide["entity"].(map[string]any)

	path := map[string]any{}

	entPaths, _ := entdesc["path"].(map[string]any)
	for _, pathstr := range sortedKeys(entPaths) {
		pd := entPaths[pathstr]
		pathdesc, _ := pd.(map[string]any)
		if pathdesc == nil {
			continue
		}

		// Keep rename.param values as flat strings (matching TS output).
		// TS stores rename.param.planet_id = "id", not {target, why_rename}.
		renameParam := map[string]any{}
		if renameMap, ok := pathdesc["rename"].(map[string]any); ok {
			if paramMap, ok := renameMap["param"].(map[string]any); ok {
				for _, key := range sortedKeys(paramMap) {
					val := paramMap[key]
					if valStr, ok := val.(string); ok {
						renameParam[key] = valStr
					}
				}
			}
		}

		guidepath := map[string]any{
			"why_path": pathdesc["why_path"],
			"action":   pathdesc["action"],
			"rename": map[string]any{
				"param": renameParam,
			},
			"op": pathdesc["op"],
		}
		path[pathstr] = guidepath
	}

	entname := safeStr(entdesc["name"])
	origcmp := safeStr(entdesc["origcmp"])

	guideEntity := map[string]any{
		"name": entname,
		"orig": origcmp,
		"path": path,
	}

	exchangeOps := toInt(entdesc["authexchange_ops"])
	if 0 < exchangeOps && exchangeOps == toInt(entdesc["total_ops"]) {
		guideEntity["active"] = false
		guideEntity["why_inactive"] = "auth-exchange"
	}

	entityMap[entname] = guideEntity
}

func isVersionPart(part string) bool {
	return versionTagRE.MatchString(strings.ToLower(part))
}

// entityPathMatch_tpte handles the t/p/t/ path pattern.
// The noun the shape's literal gives: the literal before a custom method's
// colon, or the noun before the literal when it is a verb, as `/message/send`
// names message.
func pathNoun(pm *PathMatchResult, parts []string, why *[]string) string {
	at := pm.Index + PATH_NAME_INDEX[pm.Expr]
	custom := customMethodRE.FindStringSubmatch(parts[at])
	if custom != nil && !isParam(custom[1]) {
		*why = append(*why, "noun-before-method="+custom[1])
		return LiteralName(custom[1])
	}
	name := LiteralName(parts[at])
	next := ""
	if at+1 < len(parts) {
		next = parts[at+1]
	}
	if custom != nil || (isVerbWord(parts[at]) && !keyedBy(next, name)) {
		for i := at - 1; 0 <= i; i-- {
			if !isParam(parts[i]) && !numberPartRE.MatchString(parts[i]) {
				// The path's first version segment ends its base path, so no noun
				// precedes the verb; a later one, as Conan's `v1` under GitLab's
				// `/api/v4`, versions a sub-API and is skipped.
				if isVersionPart(parts[i]) {
					nested := false
					for _, earlier := range parts[:i] {
						if isVersionPart(earlier) {
							nested = true
							break
						}
					}
					if nested {
						continue
					}
					break
				}
				*why = append(*why, "noun-before-verb="+parts[i])
				return LiteralName(parts[i])
			}
		}
	}
	return name
}

// componentReadOwner mirrors ts/src/guide/heuristic01.ts: a method that
// answers no component of its own joins the entity a read of its path takes
// from the component that read answers.
func componentReadOwner(pathStr string, owners map[string]any, methods []map[string]any) (string, string, bool) {
	for _, method := range []string{"GET", "QUERY"} {
		entname := safeStr(owners[method])
		if entname == "" {
			continue
		}
		for _, read := range methods {
			if safeStr(read["path"]) != pathStr || safeStr(read["method"]) != method {
				continue
			}
			rment, _ := read["MethodEntity"].(map[string]any)
			if rment != nil && safeStr(rment["ref"]) != "tag" && entname == safeStr(rment["cmp"]) {
				return entname, method, true
			}
		}
	}
	return "", "", false
}

// A tag keeps naming a route whose noun it is not when it names a literal
// before the naming literal and the route is a leaf, or ends with a key
// whose literal is singular: a selector or a view of the tag's resource.
func tagHolds(data map[string]any, parts []string, pathStr string, tag string) bool {
	pm := matchEntityPath(parts)
	if pm == nil || versionTagRE.MatchString(tag) {
		return false
	}
	at := pm.Index + PATH_NAME_INDEX[pm.Expr]
	if at > len(parts) {
		at = len(parts)
	}
	tagAt := -1
	for i, part := range parts[:at] {
		if !isParam(part) && LiteralName(part) == tag {
			tagAt = i
			break
		}
	}
	if tagAt < 0 {
		return false
	}
	lit := Snakify(parts[at])
	singular := lit != "" && Depluralize(lit) == lit
	if isParam(parts[len(parts)-1]) {
		return singular
	}
	if 0 < findPathsWithPrefixFromData(data, pathStr, true) {
		return false
	}
	// Beneath a key a leaf views the keyed resource, unless it is a singular
	// sub-read answering an id of its own rather than projecting the literal;
	// without one it is a selector, or what the tag's verb acts over. A key
	// after another literal keys that literal's resource, not the tag's.
	keyAt := -1
	for i, part := range parts[:at] {
		if isParam(part) {
			keyAt = i
		}
	}
	if 0 <= keyAt {
		for i := tagAt + 1; i < keyAt; i++ {
			if !isParam(parts[i]) {
				return false
			}
		}
		def, _ := data["def"].(map[string]any)
		paths, _ := def["paths"].(map[string]any)
		pathdef, _ := paths[pathStr].(map[string]any)
		read, _ := pathdef["get"].(map[string]any)
		responses, _ := read["responses"].(map[string]any)
		schema := getResponseSchema(successResponse(responses))
		name := LiteralName(parts[at])
		projects := false
		for prop := range mergedProperties(schema) {
			canon := Canonize(prop)
			if canon == name || strings.HasPrefix(canon, name+"_") {
				projects = true
				break
			}
		}
		_, record, _ := responsePayload(schema)
		return !(singular && schema["type"] != "array" && !projects && record)
	}
	return singular || verbWords[LiteralName(parts[tagAt])]
}

func entityPathMatch_tpte(data map[string]any, pm *PathMatchResult, mdesc map[string]any,
	pathowner map[string]any, why *[]string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = makeMethodEntityDesc(map[string]any{})
	}

	pathNameIndex := PATH_NAME_INDEX["t/p/t/"]
	parts := pathParts(data, safeStr(mdesc["path"]))

	*why = append(*why, "path=t/p/t/")
	origPathName := ""
	if pathNameIndex < len(pm.Matches) {
		origPathName = pm.Matches[pathNameIndex]
	}
	entname := pathNoun(pm, parts, why)
	verbish := entname != LiteralName(origPathName)

	// A verb's response is its result: the resource before the verb names.
	if verbish {
		if parent := itemAbove(data, parts, lastKey(parts), pathowner); parent != "" {
			entname = parent
		}
		ment["verb_on_parent"] = getMatchElem(pm, -1)
		*why = append(*why, "verb-noun="+entname)
	} else if safeStr(ment["cmp"]) != "" {
		if parent := verbOnParent(data, pm, mdesc, pathowner); parent != "" {
			entname = parent
			ment["verb_on_parent"] = getMatchElem(pm, -1)
			*why = append(*why, "verb-on-parent="+parent)
		} else {
			ecm := entityCmpMatch(data, entname, mdesc, why)
			entname = safeStr(ecm["name"])
			*why = append(*why, "has-cmp="+safeStr(ecm["orig"]))
		}
	} else if probableEntityMethod(data, mdesc, ment, pm, why) {
		ecm := entityCmpMatch(data, entname, mdesc, why)
		if safeBool(ecm["cmpish"]) {
			entname = safeStr(ecm["name"])
			*why = append(*why, "prob-ent="+safeStr(ecm["orig"]))
		} else if endsWithCmp(data, pm) {
			entname = LiteralName(getMatchElem(pm, -1))
			*why = append(*why, "prob-ent-last="+safeStr(ecm["orig"]))
		} else if findPathsWithPrefixFromData(data, pm.Path, true) > 0 {
			entname = LiteralName(getMatchElem(pm, -1))
			*why = append(*why, "prob-ent-prefix="+safeStr(ecm["orig"]))
		} else {
			entname = LiteralName(getMatchElem(pm, -3)) + "_" + entname
			*why = append(*why, "prob-ent-part")
		}
	} else {
		// Probably an entity action suffix
		*why = append(*why, "prob-ent-act")
		entname = LiteralName(getMatchElem(pm, -3))
	}

	return entname
}

func verbOnParent(data map[string]any, pm *PathMatchResult, mdesc map[string]any,
	pathowner map[string]any) string {
	method := safeStr(mdesc["method"])
	if READ_METHODS[method] {
		return ""
	}

	ment, _ := mdesc["MethodEntity"].(map[string]any)
	occur := "cmpoccur"
	cmpKey := "cmp"
	if _, ok := ment["rescmp"]; ok {
		occur = "rescmpoccur"
		cmpKey = "rescmp"
	}
	if ment != nil && toInt(ment[occur]) > 1 {
		return ""
	}

	if !isSingular(getMatchElem(pm, -1)) {
		return ""
	}

	verb := Canonize(getMatchElem(pm, -1))
	cmp := ""
	if ment != nil {
		cmp = safeStr(ment[cmpKey])
	}
	if verb == "" || cmp == verb || strings.HasSuffix(cmp, "_"+verb) {
		return ""
	}

	itemPath := leafItemRoute(data, pm)
	if itemPath == "" {
		return ""
	}
	return itemOwner(pm, itemPath, pathowner)
}

// The item route a verb path hangs off, or "" when a path extends the verb.
// Paths compare with parameters normalised: the item path may spell its key
// `{id}` where the verb path spells it `{thing_number}`.
func leafItemRoute(data map[string]any, pm *PathMatchResult) string {
	def, _ := data["def"].(map[string]any)
	defPaths, _ := def["paths"].(map[string]any)
	idx := strings.LastIndex(pm.Path, "/")
	if defPaths == nil || idx <= 0 {
		return ""
	}
	itemNorm := pathParamRE.ReplaceAllString(pm.Path[:idx], "{}")
	prefix := pathParamRE.ReplaceAllString(pm.Path, "{}") + "/"
	itemPath := ""
	for _, p := range sortedKeys(defPaths) {
		pn := pathParamRE.ReplaceAllString(p, "{}")
		if pn == itemNorm {
			itemPath = p
		} else if strings.HasPrefix(pn, prefix) {
			// On a segment boundary, so `/merge` is not extended by `/merge-async`.
			return ""
		}
	}
	return itemPath
}

// Methods resolve in path order, so the item path's owners are already
// known. The parent is the entity a READ of the item returns: a PUT on the
// item answering with a one-off acknowledgement is named after that and must
// not claim the verb. Fall back to any owner, then the literal.
func itemOwner(pm *PathMatchResult, itemPath string, pathowner map[string]any) string {
	owners, _ := pathowner[itemPath].(map[string]any)
	if parent := ownerOf(owners); parent != "" {
		return parent
	}
	return LiteralName(getMatchElem(pm, -3))
}

// The entity a read of a path returns, else any owner, else "".
func ownerOf(owners map[string]any) string {
	if parent := safeStr(owners["GET"]); parent != "" {
		return parent
	}
	if parent := safeStr(owners["QUERY"]); parent != "" {
		return parent
	}
	if names := sortedKeys(owners); len(names) > 0 {
		vals := make([]string, 0, len(names))
		for _, n := range names {
			vals = append(vals, safeStr(owners[n]))
		}
		sortUTF16(vals)
		return vals[0]
	}
	return ""
}

// A read whose literals after the item key are singular and whose response
// declares no record of its own, or is an array of scalars, is a view of
// the item: the nearest resource above takes it as a load action.
func viewOfItem(data map[string]any, mdesc map[string]any, parts []string,
	pathowner map[string]any) (string, string, bool) {
	if !READ_METHODS[safeStr(mdesc["method"])] {
		return "", "", false
	}
	key := -1
	for i, part := range parts {
		if isParam(part) {
			key = i
		}
	}
	if key < 0 || len(parts)-1 == key || versionParamRE.MatchString(parts[key]) {
		return "", "", false
	}
	tail := parts[key+1:]
	singular := true
	for _, part := range tail {
		lit := Snakify(part)
		if lit == "" || Depluralize(lit) != lit {
			singular = false
			break
		}
	}
	responses, _ := mdesc["responses"].(map[string]any)
	schema := getResponseSchema(successResponse(responses))
	scalars, record, _ := responsePayload(schema)
	if (!scalars && (!singular || record || namedRecord(schema, parts[len(parts)-1]))) ||
		findPathsWithPrefixFromData(data, safeStr(mdesc["path"]), true) > 0 {
		return "", "", false
	}
	parent := itemAbove(data, parts, key, pathowner)
	if parent == "" {
		return "", "", false
	}
	names := make([]string, 0, len(tail))
	for _, part := range tail {
		names = append(names, LiteralName(part))
	}
	return parent, strings.Join(names, "_"), true
}

// namedRecord mirrors ts/src/guide/heuristic01.ts: a response holding a record
// under the name its route ends in answers that record.
func namedRecord(schema map[string]any, last string) bool {
	props := mergedProperties(schema)
	if props == nil || last == "" || isParam(last) {
		return false
	}
	for _, k := range sortedKeys(props) {
		if Canonize(k) == Canonize(last) {
			prop, _ := props[k].(map[string]any)
			_, record, _ := responsePayload(prop)
			return record
		}
	}
	return false
}

// verbAfterNoun mirrors ts/src/guide/heuristic01.ts: a key after a verb word
// that follows the entity's own noun keys the entity.
func verbAfterNoun(parts []string, at int, entname string) bool {
	if at < 2 || at > len(parts) {
		return false
	}
	verb := parts[at-1]
	if isParam(verb) || !verbWords[LiteralName(verb)] || Depluralize(Snakify(verb)) != Snakify(verb) {
		return false
	}
	for i := at - 2; 0 <= i; i-- {
		if !isParam(parts[i]) {
			return LiteralName(parts[i]) == entname
		}
	}
	return false
}

// The entity of the item route a view hangs off, the entity a read of it
// returns, else the noun before the key.
func itemAbove(data map[string]any, parts []string, key int, pathowner map[string]any) string {
	if parent := keyOwner(data, parts, key, pathowner); parent != "" {
		return parent
	}
	if 0 < key && !isParam(parts[key-1]) {
		return LiteralName(parts[key-1])
	}
	return ""
}

// keyOwner mirrors ts/src/guide/heuristic01.ts: the entity holding the item
// route that ends at a key.
func keyOwner(data map[string]any, parts []string, key int, pathowner map[string]any) string {
	if key < 0 {
		return ""
	}
	itemPath := pathNamed(data, "/"+strings.Join(parts[:key+1], "/"))
	if itemPath == "" {
		return ""
	}
	owners, _ := pathowner[itemPath].(map[string]any)
	return ownerOf(owners)
}

// The index of the last parameter of a path, or -1.
func lastKey(parts []string) int {
	key := -1
	for i, part := range parts {
		if isParam(part) {
			key = i
		}
	}
	return key
}

// A literal opening with a verb word is a verb on the nearest resource up
// the path: a collection of its own between the key and the verb, else the
// key's resource. The action is named for the literals after that resource.
// A bare verb right after the key is left to the shape rules.
func verbOfItem(data map[string]any, mdesc map[string]any, parts []string,
	pathowner map[string]any) (string, string, bool) {
	if len(parts) == 0 || isParam(parts[len(parts)-1]) {
		return "", "", false
	}
	last := parts[len(parts)-1]
	words := strings.Split(Canonize(last), "_")
	key := lastKey(parts)
	bare := len(words) == 1
	lit := Snakify(last)
	if !verbWords[words[0]] || (key < 0 && bare) || (0 <= key && versionParamRE.MatchString(parts[key])) ||
		(bare && (key == len(parts)-2 || Depluralize(lit) != lit)) ||
		findPathsWithPrefixFromData(data, safeStr(mdesc["path"]), true) > 0 {
		return "", "", false
	}
	keyParent := itemAbove(data, parts, key, pathowner)
	for i := len(parts) - 2; key < i; i-- {
		between := Snakify(parts[i])
		if Depluralize(between) == between {
			continue
		}
		route := pathNamed(data, "/"+strings.Join(parts[:i+1], "/"))
		if route == "" {
			continue
		}
		owners, _ := pathowner[route].(map[string]any)
		if owner := ownerOf(owners); owner != "" && owner != keyParent {
			return owner, verbActionName(parts[i+1:]), true
		}
	}
	if keyParent == "" {
		return "", "", false
	}
	return keyParent, verbActionName(parts[key+1:]), true
}

var verbSpellingRE = regexp.MustCompile(`[^a-zA-Z0-9_]`)

// The verb keeps its own spelling, plural and all; the literals before it
// are path nouns, and an `actions` element only gathers the verb after it.
func verbActionName(literals []string) string {
	if at := len(literals) - 2; 0 <= at && LiteralName(literals[at]) == "action" {
		literals = append(append([]string{}, literals[:at]...), literals[at+1])
	}
	names := make([]string, 0, len(literals))
	for i, lit := range literals {
		if i < len(literals)-1 {
			names = append(names, LiteralName(lit))
		} else {
			names = append(names, verbSpellingRE.ReplaceAllString(Snakify(fusedPlaceholderRE.ReplaceAllString(lit, "")), ""))
		}
	}
	return strings.Join(names, "_")
}

// relationshipOf mirrors ts/src/guide/heuristic01.ts: a
// `/relationships/<name>` route links the resource before it.
func relationshipOf(data map[string]any, parts []string, pathowner map[string]any) (string, string, bool) {
	at := len(parts) - 2
	if at < 1 || LiteralName(parts[at]) != "relationship" || isParam(parts[at+1]) || !isParam(parts[at-1]) {
		return "", "", false
	}
	parent := itemAbove(data, parts, at-1, pathowner)
	if parent == "" {
		return "", "", false
	}
	return parent, verbActionName([]string{parts[at+1]}), true
}

// singletonOf mirrors ts/src/guide/heuristic01.ts: the component a sub-path
// under an item key is read and written with, or "".
// A remote procedure written into the query string names the object before
// its verb, and the verb is the action; methodOf mirrors
// ts/src/guide/heuristic01.ts.
var methodNameRE = regexp.MustCompile(`[?&]method=([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)`)

func methodOf(pathStr string) (string, string, bool) {
	m := methodNameRE.FindStringSubmatch(pathStr)
	if m == nil {
		return "", "", false
	}
	names := strings.Split(m[1], ".")
	parent := LiteralName(names[len(names)-2])
	action := Snakify(names[len(names)-1])
	if parent == "" || action == "" {
		return "", "", false
	}
	return parent, action, true
}

var procedureActionRE = regexp.MustCompile(`[#?&]Action=([A-Za-z][A-Za-z0-9_]*)`)
var procedureDotRE = regexp.MustCompile(`^[^{}]*\.([A-Za-z][A-Za-z0-9_]*)$`)
var queryOrFragmentRE = regexp.MustCompile(`[?#].*$`)

// withoutInnerNumbers drops every bare number but the last part, as
// ts/src/guide/heuristic01.ts FindActions does.
func withoutInnerNumbers(parts []string) []string {
	out := []string{}
	for i, part := range parts {
		if i == len(parts)-1 || !numberPartRE.MatchString(part) {
			out = append(out, part)
		}
	}
	return out
}

// procedureOf mirrors ts/src/guide/heuristic01.ts: a remote procedure the
// route names, as an Action= value or after the last dot of a segment; the
// object after its verb names the entity, and the verb is the action.
func procedureOf(pathStr string) (string, string, bool) {
	segs := strings.Split(queryOrFragmentRE.ReplaceAllString(pathStr, ""), "/")
	named := ""
	window := 1
	if m := procedureActionRE.FindStringSubmatch(pathStr); m != nil {
		named, window = m[1], 2
	} else if m := procedureDotRE.FindStringSubmatch(segs[len(segs)-1]); m != nil {
		named = m[1]
	}
	if named == "" {
		return "", "", false
	}
	words := strings.Split(Canonize(named), "_")
	verb := -1
	for i := 0; i < window && i < len(words); i++ {
		if verbWords[words[i]] || procedureVerbs[words[i]] {
			verb = i
			break
		}
	}
	if verb < 0 || (window == 1 && verb+1 < len(words) && prepositions[words[verb+1]]) {
		return "", "", false
	}
	parent := strings.Join(words[verb+1:], "_")
	if len(strings.ReplaceAll(parent, "_", "")) < 3 {
		return "", "", false
	}
	return parent, strings.Join(words[:verb+1], "_"), true
}

// idsOfItem mirrors ts/src/guide/heuristic01.ts: a list of identifiers
// beneath an item key, and each identifier in it, is an action of that item.
func idsOfItem(data map[string]any, parts []string, pathowner map[string]any) (string, string, bool) {
	if len(parts) == 0 {
		return "", "", false
	}
	at := len(parts) - 1
	if isParam(parts[at]) {
		at--
	}
	if at < 2 || isParam(parts[at]) || !isParam(parts[at-1]) {
		return "", "", false
	}
	lit := Snakify(parts[at])
	if lit[strings.LastIndex(lit, "_")+1:] != "ids" {
		return "", "", false
	}
	route := pathNamed(data, "/"+strings.Join(parts[:at], "/"))
	owners, _ := pathowner[route].(map[string]any)
	parent := ownerOf(owners)
	if route == "" || parent == "" {
		return "", "", false
	}
	return parent, lit, true
}

// singletonPartOf mirrors ts/src/guide/heuristic01.ts: a sub-path of a
// keyless singleton, read, written and deleted with no schema and no key
// beneath it, is an action of that singleton.
func singletonPartOf(data map[string]any, parts []string, pathowner map[string]any) (string, string, bool) {
	if len(parts) < 2 {
		return "", "", false
	}
	for _, part := range parts {
		if isParam(part) {
			return "", "", false
		}
	}
	pathStr := pathNamed(data, "/"+strings.Join(parts, "/"))
	parentPath := pathNamed(data, "/"+strings.Join(parts[:len(parts)-1], "/"))
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[pathStr].(map[string]any)
	parentdef, _ := paths[parentPath].(map[string]any)
	if pathStr == "" || parentPath == "" || pathdef == nil || parentdef["get"] == nil ||
		pathdef["get"] == nil || pathdef["delete"] == nil ||
		(pathdef["put"] == nil && pathdef["patch"] == nil && pathdef["post"] == nil) {
		return "", "", false
	}
	for _, m := range []string{"get", "put", "patch", "post", "delete"} {
		op, _ := pathdef[m].(map[string]any)
		responses, _ := op["responses"].(map[string]any)
		if getResponseSchema(successResponse(responses)) != nil {
			return "", "", false
		}
	}
	parentGet, _ := parentdef["get"].(map[string]any)
	parentResponses, _ := parentGet["responses"].(map[string]any)
	if read := getResponseSchema(successResponse(parentResponses)); read != nil && read["type"] == "array" {
		return "", "", false
	}
	if 0 < findPathsWithPrefixFromData(data, pathStr, true) {
		return "", "", false
	}
	owners, _ := pathowner[parentPath].(map[string]any)
	parent := safeStr(owners["GET"])
	action := verbSpellingRE.ReplaceAllString(Snakify(parts[len(parts)-1]), "")
	if parent == "" || action == "" {
		return "", "", false
	}
	return parent, action, true
}

var itemReadWords = map[string]bool{"detail": true, "info": true}
var binaryMediaRE = regexp.MustCompile(`(?i)^(application/(octet-stream|pdf|zip|gzip)|image/|audio/|video/)`)

// readOfItem mirrors ts/src/guide/heuristic01.ts: a read beneath an item key
// of the item's details or info, spelled as written, or a binary download,
// named as a view is.
func readOfItem(data map[string]any, mdesc map[string]any, parts []string,
	pathowner map[string]any) (string, string, string, bool) {
	if safeStr(mdesc["method"]) != "GET" || len(parts) == 0 {
		return "", "", "", false
	}
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[safeStr(mdesc["path"])].(map[string]any)
	read, _ := pathdef["get"].(map[string]any)
	responses, _ := read["responses"].(map[string]any)
	binary := binaryResponse(responses)
	if isParam(parts[len(parts)-1]) && !binary {
		return "", "", "", false
	}
	lastLit := -1
	for i, part := range parts {
		if !isParam(part) {
			lastLit = i
		}
	}
	key := -1
	for i := 0; i < lastLit; i++ {
		if isParam(parts[i]) {
			key = i
		}
	}
	if key < 0 || lastLit < 0 {
		return "", "", "", false
	}
	// A trailing key that keys its literal's collection reads that
	// collection's item; only a modifier after the literal makes a download,
	// and a route at the literal that is itself a download is no collection.
	if tail := parts[len(parts)-1]; isParam(tail) {
		prefix := pathNamed(data, "/"+strings.Join(parts[:len(parts)-1], "/"))
		prefixdef, _ := paths[prefix].(map[string]any)
		prefixRead, _ := prefixdef["get"].(map[string]any)
		prefixResponses, _ := prefixRead["responses"].(map[string]any)
		download := prefixRead != nil && binaryResponse(prefixResponses)
		if keyedBy(tail, LiteralName(parts[lastLit])) || (prefix != "" && !download) {
			return "", "", "", false
		}
	}
	detail := len(parts)-1 == lastLit && key == lastLit-1 && itemReadWords[LiteralName(parts[lastLit])]
	if !detail && !binary {
		return "", "", "", false
	}
	parent := itemAbove(data, parts, key, pathowner)
	action := ""
	if detail {
		action = verbSpellingRE.ReplaceAllString(Snakify(parts[lastLit]), "")
	} else {
		words := []string{}
		for _, part := range parts[key+1:] {
			if !isParam(part) {
				if word := LiteralName(part); word != "" {
					words = append(words, word)
				}
			}
		}
		action = strings.Join(words, "_")
	}
	if parent == "" || idLiteralRE.MatchString(parent) || action == "" {
		return "", "", "", false
	}
	if detail {
		return parent, action, "detail-of-item", true
	}
	return parent, action, "download-of-item", true
}

// binaryResponse mirrors ts/src/guide/heuristic01.ts: every success response
// declares content, and all of it binary.
func binaryResponse(responses map[string]any) bool {
	declared := []map[string]any{}
	for _, r := range []any{responses["200"], responses["201"], responses["206"], RangeResponse(responses)} {
		if response, ok := r.(map[string]any); ok && response != nil && response["content"] != nil {
			declared = append(declared, response)
		}
	}
	if len(declared) == 0 {
		return false
	}
	for _, response := range declared {
		content, _ := response["content"].(map[string]any)
		if len(content) == 0 {
			return false
		}
		for _, media := range sortedKeys(content) {
			mt, _ := content[media].(map[string]any)
			schema, _ := mt["schema"].(map[string]any)
			if !binaryMediaRE.MatchString(media) && !(media == "*/*" && schema["format"] == "binary") {
				return false
			}
		}
	}
	return true
}

func singletonOf(data map[string]any, pathStr string) string {
	work, _ := data["work"].(map[string]any)
	cache, _ := work["singletons"].(map[string]string)
	if cache == nil {
		cache = map[string]string{}
		if work != nil {
			work["singletons"] = cache
		}
	}
	if found, has := cache[pathStr]; has {
		return found
	}
	found := ""
	parts := guideParts(pathStr)
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[pathStr].(map[string]any)
	key := lastKey(parts)
	if 0 <= key && key < len(parts)-1 && !versionParamRE.MatchString(parts[key]) && pathdef != nil &&
		findPathsWithPrefixFromData(data, pathStr, true) == 0 {
		read, _ := pathdef["get"].(map[string]any)
		if read == nil {
			read, _ = pathdef["query"].(map[string]any)
		}
		readResponses, _ := read["responses"].(map[string]any)
		schema := getResponseSchema(successResponse(readResponses))
		ref := ""
		if schema != nil && schema["type"] != "array" {
			ref, _ = schema["x-ref"].(string)
		}
		if ref != "" && xrefRE.MatchString(ref) {
			for _, m := range []string{"put", "patch", "post"} {
				write, _ := pathdef[m].(map[string]any)
				if write == nil {
					continue
				}
				writeResponses, _ := write["responses"].(map[string]any)
				answered, _ := getResponseSchema(successResponse(writeResponses))["x-ref"].(string)
				body, _ := selectedRequestSchema(def, strings.ToUpper(m), pathStr, "").(map[string]any)
				sent, _ := body["x-ref"].(string)
				if ref == answered || ref == sent {
					found = ref
					break
				}
			}
		}
	}
	cache[pathStr] = found
	return found
}

// subWriteOfItem mirrors ts/src/guide/heuristic01.ts: a write to a singular
// literal right after an item key, on a path nothing reads or extends, whose
// body declares no id, updates the item.
func subWriteOfItem(data map[string]any, mdesc map[string]any, parts []string,
	pathowner map[string]any) (string, string, bool) {
	method := safeStr(mdesc["method"])
	pathStr := safeStr(mdesc["path"])
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[pathStr].(map[string]any)
	if len(parts) < 2 || isParam(parts[len(parts)-1]) {
		return "", "", false
	}
	last := parts[len(parts)-1]
	lit := Snakify(last)
	key := len(parts) - 2
	if (method != "PUT" && method != "PATCH") || lit == "" || Depluralize(lit) != lit ||
		!isParam(parts[key]) || versionParamRE.MatchString(parts[key]) ||
		pathdef["get"] != nil || pathdef["query"] != nil ||
		findPathsWithPrefixFromData(data, pathStr, true) > 0 {
		return "", "", false
	}
	body, _ := selectedRequestSchema(def, method, pathStr, "").(map[string]any)
	if body == nil {
		rb, _ := mdesc["requestBody"].(map[string]any)
		body, _ = rb["schema"].(map[string]any)
	}
	if body == nil {
		return "", "", false
	}
	if _, record, _ := responsePayload(body); record {
		return "", "", false
	}
	parent := itemAbove(data, parts, key, pathowner)
	if parent == "" {
		return "", "", false
	}
	return parent, LiteralName(last), true
}

// commandKey mirrors ts/src/guide/heuristic01.ts: beneath a record's key, a
// POST, the only method of its path, to a literal that is no verb word, with
// only singular literals since the key: the key's index, or -1.
func commandKey(data map[string]any, method string, pathStr string, parts []string) int {
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[pathStr].(map[string]any)
	if method != "POST" || len(parts) == 0 {
		return -1
	}
	last := parts[len(parts)-1]
	key := lastKey(parts)
	if isParam(last) || numberPartRE.MatchString(last) || key < 0 ||
		versionParamRE.MatchString(parts[key]) ||
		verbWords[strings.Split(Canonize(last), "_")[0]] || isVerbWord(last) {
		return -1
	}
	for _, other := range slices.Sorted(maps.Keys(METHOD_IDOP)) {
		if other != "POST" && pathdef[strings.ToLower(other)] != nil {
			return -1
		}
	}
	for _, part := range parts[key+1 : len(parts)-1] {
		if lit := Snakify(part); Depluralize(lit) != lit {
			return -1
		}
	}
	return key
}

// commandOfItem mirrors ts/src/guide/heuristic01.ts: a command beneath a
// record's key, with nothing beneath it, that answers nothing or that record
// acts on it, with the literals after the key as the action.
func commandOfItem(data map[string]any, mdesc map[string]any, parts []string,
	pathowner map[string]any) (string, string, bool) {
	pathStr := safeStr(mdesc["path"])
	key := commandKey(data, safeStr(mdesc["method"]), pathStr, parts)
	if key < 0 || findPathsWithPrefixFromData(data, pathStr, true) > 0 {
		return "", "", false
	}
	parent := itemAbove(data, parts, key, pathowner)
	responses, _ := mdesc["responses"].(map[string]any)
	if parent == "" || !(answersNothing(responses) || answersRecord(data, responses, parts, key, parent)) {
		return "", "", false
	}
	literals := []string{}
	for i, part := range parts[key+1:] {
		if key+1+i == len(parts)-1 || !versionTagRE.MatchString(strings.ToLower(part)) {
			literals = append(literals, part)
		}
	}
	return parent, verbActionName(literals), true
}

// childCommand mirrors ts/src/guide/heuristic01.ts: a command beneath a
// record's key that answers another record declaring an id, `id` or the key
// its literal or the item route beneath it names, other than the record's own
// key, is a child entity, which the command fold leaves in place.
func childCommand(data map[string]any, pathStr string) bool {
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[pathStr].(map[string]any)
	post, _ := pathdef["post"].(map[string]any)
	responses, _ := post["responses"].(map[string]any)
	work, _ := data["work"].(map[string]any)
	pathowner, _ := work["pathowner"].(map[string]any)
	parts := guideParts(pathStr)
	key := commandKey(data, "POST", pathStr, parts)
	if key < 0 || answersNothing(responses) ||
		answersRecord(data, responses, parts, key, itemAbove(data, parts, key, pathowner)) {
		return false
	}
	keys := []string{CanonizeParam(LiteralName(parts[len(parts)-1]) + "_id")}
	if item := pathNamed(data, pathStr+"/{}"); item != "" {
		itemParts := guideParts(item)
		last := ""
		if 0 < len(itemParts) {
			last = itemParts[len(itemParts)-1]
		}
		keys = append(keys, CanonizeParam(ParamOf(last)))
	}
	schema := getResponseSchema(successResponse(responses))
	var node map[string]any
	for _, keyName := range keys {
		if found := recordNode(schema, keyName); found != nil {
			node = found
			break
		}
	}
	parentKey := CanonizeParam(ParamOf(parts[key]))
	for _, prop := range sortedKeys(mergedProperties(node)) {
		field := CanonizeParam(prop)
		if field != parentKey && (field == "id" || slices.Contains(keys, field)) {
			return true
		}
	}
	return false
}

// answersNothing mirrors ts/src/guide/heuristic01.ts: a success response
// with no body, a JSON body with no schema, or an object that declares no
// properties, open or closed.
func answersNothing(responses map[string]any) bool {
	response := successResponse(responses)
	content, _ := response["content"].(map[string]any)
	schema := getResponseSchema(response)
	if schema == nil {
		return JSONContent(content) != nil || len(content) == 0
	}
	_, isMap := schema["additionalProperties"].(map[string]any)
	return safeStr(schema["type"]) == "object" && len(mergedProperties(schema)) == 0 &&
		!isMap && schema["oneOf"] == nil && schema["anyOf"] == nil
}

// answersRecord mirrors ts/src/guide/heuristic01.ts: the record a key
// addresses, answered as its item route reads it, or with no such route as a
// component named for it.
func answersRecord(data map[string]any, responses map[string]any, parts []string, key int,
	parent string) bool {
	answered := schemaRefName(recordNode(getResponseSchema(successResponse(responses)), ParamOf(parts[key])))
	if answered == "" {
		return false
	}
	own := ""
	if itemPath := pathNamed(data, "/"+strings.Join(parts[:key+1], "/")); itemPath != "" {
		own = itemRecordRef(data, itemPath)
	}
	if own != "" {
		return own == answered
	}
	return parent != "" &&
		reVersionSuffix.ReplaceAllString(cleanCmp(data, CanonizeCmpName(answered)), "") == parent
}

// variantOfCollection mirrors ts/src/guide/heuristic01.ts: a read on a
// literal right after a collection that answers the collection's own record
// is a variant of its list.
func variantOfCollection(data map[string]any, mdesc map[string]any, parts []string,
	pathowner map[string]any) (string, string, bool) {
	if !READ_METHODS[safeStr(mdesc["method"])] || len(parts) < 2 || isParam(parts[len(parts)-1]) ||
		isParam(parts[len(parts)-2]) {
		return "", "", false
	}
	collection := pathNamed(data, "/"+strings.Join(parts[:len(parts)-1], "/"))
	if collection == "" {
		return "", "", false
	}
	recCmp, recOrig, _ := recordOf(data, collection)
	if recOrig == "" {
		return "", "", false
	}
	responses, _ := mdesc["responses"].(map[string]any)
	node := getResponseSchema(successResponse(responses))
	if node != nil && node["type"] != "array" {
		if props := mergedProperties(node); props != nil {
			if env := envelopeProp(props, "list"); env != "" {
				node, _ = props[env].(map[string]any)
			}
		}
	}
	xref := ""
	if node != nil && node["type"] == "array" {
		items, _ := node["items"].(map[string]any)
		xref, _ = items["x-ref"].(string)
	}
	m := xrefRE.FindStringSubmatch(xref)
	if m == nil || m[2] != recOrig {
		return "", "", false
	}
	parent := recCmp
	if owners, ok := pathowner[collection].(map[string]any); ok {
		if owner := safeStr(owners["GET"]); owner != "" {
			parent = owner
		} else if owner := safeStr(owners["QUERY"]); owner != "" {
			parent = owner
		}
	}
	return parent, LiteralName(parts[len(parts)-1]), true
}

// keyNounOf mirrors ts/src/guide/heuristic01.ts: a read of a singular
// literal followed by an identifier key named for another noun, answering no
// record or page of its own, views that noun's item.
func keyNounOf(data map[string]any, mdesc map[string]any, parts []string) (string, string, bool) {
	key := len(parts) - 1
	if !READ_METHODS[safeStr(mdesc["method"])] || key < 1 || !isParam(parts[key]) || isParam(parts[key-1]) {
		return "", "", false
	}
	keyName := ParamOf(parts[key])
	lit := Snakify(parts[key-1])
	if lit == "" || Depluralize(lit) != lit || versionParamRE.MatchString(keyName) ||
		!idKeyRE.MatchString(CanonizeParam(keyName)) ||
		pathNamed(data, "/"+strings.Join(parts[:key], "/")) != "" {
		return "", "", false
	}
	noun := ParamNoun(keyName)
	if len(noun) < 3 {
		return "", "", false
	}
	for _, word := range strings.Split(LiteralName(parts[key-1]), "_") {
		if word == noun {
			return "", "", false
		}
	}
	responses, _ := mdesc["responses"].(map[string]any)
	schema := getResponseSchema(successResponse(responses))
	if _, record, _ := responsePayload(schema); record {
		return "", "", false
	}
	work, _ := data["work"].(map[string]any)
	listed, _ := work["listed"].(map[string]bool)
	xref, _ := schema["x-ref"].(string)
	if answersPage(schema) && !listed[xref] {
		return "", "", false
	}
	from := key - 1
	for 0 < from && !isParam(parts[from-1]) {
		from--
	}
	names := []string{}
	for _, part := range parts[from:key] {
		if !versionSegmentRE.MatchString(part) {
			names = append(names, LiteralName(part))
		}
	}
	return noun, strings.Join(names, "_"), true
}

var versionSegmentRE = regexp.MustCompile(`(?i)^v\d+$`)

// asyncResultOf mirrors ts/src/guide/heuristic01.ts: a POST answered by an
// empty Accepted response creates what the route reading its results answers.
func asyncResultOf(data map[string]any, mdesc map[string]any, parts []string) (string, string, bool) {
	responses, _ := mdesc["responses"].(map[string]any)
	if safeStr(mdesc["method"]) != "POST" || responses["202"] == nil || responses["200"] != nil ||
		responses["201"] != nil || len(parts) == 0 || isParam(parts[len(parts)-1]) {
		return "", "", false
	}
	accepted, _ := responses["202"].(map[string]any)
	if getResponseSchema(accepted) != nil {
		return "", "", false
	}
	verb := LiteralName(parts[len(parts)-1])
	prefix := "/" + strings.Join(parts[:len(parts)-1], "/")
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	for _, p := range sortedKeys(paths) {
		pparts := guideParts(p)
		if !strings.HasPrefix(guidePath(p)+"/", prefix+"/") || len(pparts) != len(parts)+1 {
			continue
		}
		rest := pparts[len(parts)-1:]
		if !isParam(rest[1]) || !strings.HasPrefix(LiteralName(rest[0]), verb+"_") {
			continue
		}
		pathdef, _ := paths[p].(map[string]any)
		read, _ := pathdef["get"].(map[string]any)
		readResponses, _ := read["responses"].(map[string]any)
		xref, _ := getResponseSchema(successResponse(readResponses))["x-ref"].(string)
		if !xrefRE.MatchString(xref) {
			continue
		}
		noun := verb
		if 2 <= len(parts) {
			before := parts[len(parts)-2]
			if isParam(before) {
				noun = ""
				if 3 <= len(parts) {
					noun = LiteralName(parts[len(parts)-3])
				}
			} else {
				noun = LiteralName(before)
			}
		}
		if noun == "" {
			noun = verb
		}
		return cleanCmp(data, cmpRefName(xref)), noun, true
	}
	return "", "", false
}

// recordNode mirrors ts/src/guide/heuristic01.ts: the record an item's read
// answers with, declaring an `id` or the field its route's key names, read
// through a one-record envelope.
func recordNode(schema map[string]any, keyName string) map[string]any {
	key := ""
	if keyName != "" {
		key = CanonizeParam(keyName)
	}
	node := schema
	for depth := 0; node != nil && depth < 8; depth++ {
		props := mergedProperties(node)
		if props == nil {
			return nil
		}
		if props["id"] != nil {
			return node
		}
		if key != "" {
			for prop := range props {
				if CanonizeParam(prop) == key {
					return node
				}
			}
		}
		env := envelopeProp(props, "load")
		if env == "" {
			return nil
		}
		node, _ = props[env].(map[string]any)
	}
	return nil
}

// A literal too short for a word names nothing.
func shortLiteral(pm *PathMatchResult, parts []string) bool {
	short := func(lit string) bool { return len(strings.ReplaceAll(Canonize(lit), "_", "")) < 3 }
	return short(pm.Matches[PATH_NAME_INDEX[pm.Expr]]) || short(pathNoun(pm, parts, &[]string{}))
}

// The path of the definition that is the given path with its parameters
// normalised, or "".
func pathNamed(data map[string]any, pathStr string) string {
	work, _ := data["work"].(map[string]any)
	normPaths, _ := work["normPaths"].(map[string]string)
	if normPaths == nil {
		normPaths = map[string]string{}
		def, _ := data["def"].(map[string]any)
		paths, _ := def["paths"].(map[string]any)
		for _, p := range sortedKeys(paths) {
			if _, has := normPaths[normalizeParams(p)]; !has {
				normPaths[normalizeParams(p)] = p
			}
		}
		if work != nil {
			work["normPaths"] = normPaths
		}
	}
	return normPaths[normalizeParams(pathStr)]
}

// What a response carries past its envelopes: whether it reaches an array of
// scalars, and whether the record it reaches declares an id, with that record.
func responsePayload(schema map[string]any) (bool, bool, map[string]any) {
	node := schema
	array := false
	for depth := 0; node != nil && depth < 8; depth++ {
		if safeStr(node["type"]) == "array" {
			array = true
			node, _ = node["items"].(map[string]any)
			continue
		}
		props := mergedProperties(node)
		if props == nil {
			break
		}
		if id, ok := props["id"]; ok && id != nil {
			return false, true, node
		}
		env := strictEnvelopeProp(props, "list")
		if env == "" {
			env = strictEnvelopeProp(props, "load")
		}
		if env == "" {
			break
		}
		node, _ = props[env].(map[string]any)
	}
	scalar := node != nil && payloadScalarTypes[safeStr(node["type"])] && mergedProperties(node) == nil
	return array && scalar, false, node
}

// The record component the item route of a path answers with, the path's own
// when it ends with a parameter, else the item route beneath it: "" for none.
func recordOf(data map[string]any, pathStr string) (string, string, bool) {
	work, _ := data["work"].(map[string]any)
	records, _ := work["itemRecords"].(map[string][]string)
	if records == nil {
		records = map[string][]string{}
		if work != nil {
			work["itemRecords"] = records
		}
	}
	if found, has := records[pathStr]; has {
		return found[0], found[1], found[2] != ""
	}
	itemPath := itemPathOf(data, pathStr)
	found := []string{"", "", ""}
	orig := ""
	if itemPath != "" {
		orig = itemRecordRef(data, itemPath)
	}
	if orig != "" {
		cmp := cleanCmp(data, CanonizeCmpName(orig))
		shared := ""
		if 1 < len(itemRecordRoutes(data)[orig]) {
			shared = "shared"
		}
		found = []string{reVersionSuffix.ReplaceAllString(cmp, ""), orig, shared}
	}
	records[pathStr] = found
	return found[0], found[1], found[2] != ""
}

func itemPathOf(data map[string]any, pathStr string) string {
	parts := guideParts(pathStr)
	if 0 < len(parts) && isParam(parts[len(parts)-1]) {
		return pathStr
	}
	return pathNamed(data, pathStr+"/{}")
}

// The component an item route's read answers with when it declares an id.
func itemRecordRef(data map[string]any, itemPath string) string {
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathDef, _ := paths[itemPath].(map[string]any)
	read, _ := pathDef["get"].(map[string]any)
	responses, _ := read["responses"].(map[string]any)
	schema := getResponseSchema(successResponse(responses))
	_, record, node := responsePayload(schema)
	if !record {
		parts := guideParts(itemPath)
		keyName := ""
		if 0 < len(parts) {
			keyName = ParamOf(parts[len(parts)-1])
		}
		node = recordNode(schema, keyName)
	}
	return schemaRefName(node)
}

// The component name a schema node was inlined from, or "".
func schemaRefName(node map[string]any) string {
	xref, _ := node["x-ref"].(string)
	m := xrefRE.FindStringSubmatch(xref)
	if m == nil {
		return ""
	}
	return m[2]
}

// The collections whose item routes answer each record, by the item path
// with its parameters normalised: a record shared by several names none.
func itemRecordRoutes(data map[string]any) map[string]map[string]bool {
	work, _ := data["work"].(map[string]any)
	routes, _ := work["itemRecordRoutes"].(map[string]map[string]bool)
	if routes == nil {
		routes = map[string]map[string]bool{}
		def, _ := data["def"].(map[string]any)
		paths, _ := def["paths"].(map[string]any)
		for _, p := range sortedKeys(paths) {
			parts := guideParts(p)
			if 0 < len(parts) && isParam(parts[len(parts)-1]) {
				if orig := itemRecordRef(data, p); orig != "" {
					if routes[orig] == nil {
						routes[orig] = map[string]bool{}
					}
					routes[orig][normalizeParams(p)] = true
				}
			}
		}
		if work != nil {
			work["itemRecordRoutes"] = routes
		}
	}
	return routes
}

// A record named for a literal of the path and the naming literal, as
// `call_route_allowed_caller` under `/call_routes/{id}/allowed_callers`, is
// qualified rather than wrapped.
func pathQualified(parts []string, cmp string, lit string) bool {
	if !strings.HasSuffix(cmp, "_"+lit) {
		return false
	}
	prefix := cmp[:len(cmp)-len(lit)-1]
	for _, part := range parts {
		if !isParam(part) && LiteralName(part) == prefix {
			return true
		}
	}
	return false
}

// shownName mirrors ts/src/guide/heuristic01.ts: a component name ending in one
// of its route's literals keeps only the words shown by that path and by every
// path answering it with the same parameters.
func shownName(data map[string]any, name string, pathStr string) string {
	work, _ := data["work"].(map[string]any)
	raw := strings.Split(name, "_")
	words := make([]string, len(raw))
	for i, word := range raw {
		words[i] = Depluralize(word)
	}
	own := endingWords(words, pathParts(data, pathStr), wordBreaksOf(work))
	if own == nil {
		return name
	}
	params := paramNames(pathParts(data, pathStr))
	all := []map[string]bool{own}
	for _, path := range cmpPaths(work)[name] {
		if paramNames(pathParts(data, path)) != params {
			continue
		}
		if set := endingWords(words, pathParts(data, path), wordBreaksOf(work)); set != nil {
			all = append(all, set)
		}
	}
	kept := []string{}
	for i, word := range raw {
		every := true
		for _, set := range all {
			every = every && set[words[i]]
		}
		if every {
			kept = append(kept, word)
		}
	}
	return strings.Join(kept, "_")
}

// endingWords mirrors ts/src/guide/heuristic01.ts: the words a path shows,
// singular, when a name ends in one of its literals.
func endingWords(words []string, parts []string, breaks map[string]string) map[string]bool {
	shown := map[string]bool{}
	ends := false
	for _, part := range parts {
		lit := LiteralName(part)
		if isParam(part) {
			lit = CanonizeParam(ParamOf(part))
		}
		if broken, ok := breaks[lit]; ok && !strings.Contains(lit, "_") {
			lit = broken
		}
		split := strings.Split(lit, "_")
		for i, word := range split {
			split[i] = Depluralize(word)
			shown[split[i]] = true
		}
		if !ends && !isParam(part) && len(split) <= len(words) {
			ends = true
			for i, word := range split {
				if word != words[len(words)-len(split)+i] {
					ends = false
					break
				}
			}
		}
	}
	if !ends {
		return nil
	}
	return shown
}

// cmpPaths mirrors ts/src/guide/heuristic01.ts: the paths whose routes answer
// each component, a tag aside.
func cmpPaths(work map[string]any) map[string][]string {
	if found, ok := work["cmpPaths"].(map[string][]string); ok {
		return found
	}
	found := map[string][]string{}
	methods, _ := work["methods"].([]map[string]any)
	for _, mdesc := range methods {
		ment, _ := mdesc["MethodEntity"].(map[string]any)
		cmp, ok := ment["cmp"].(string)
		if !ok || safeStr(ment["ref"]) == "tag" {
			continue
		}
		path := safeStr(mdesc["path"])
		if !slices.Contains(found[cmp], path) {
			found[cmp] = append(found[cmp], path)
		}
	}
	work["cmpPaths"] = found
	return found
}

// Whether a component's name holds the literal's words in a row, compared
// singular: such a name wraps the literal and the literal keeps naming.
func wrapsLiteral(cmp string, lit string) bool {
	cw := strings.Split(cmp, "_")
	lw := strings.Split(lit, "_")
	for i := range cw {
		cw[i] = Depluralize(cw[i])
	}
	for i := range lw {
		lw[i] = Depluralize(lw[i])
	}
	for i := 0; i+len(lw) <= len(cw); i++ {
		match := true
		for j, w := range lw {
			if w != cw[i+j] {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}

// A POST addressed to a singular literal that names no component, with no
// item route above it to be a verb on or beneath it to be a collection, is a
// command: its body component names it.
func commandName(data map[string]any, mdesc map[string]any, pm *PathMatchResult,
	parts []string, why *[]string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if safeStr(mdesc["method"]) != "POST" || safeStr(ment["verb_on_parent"]) != "" ||
		!literalLastShapes[pm.Expr] {
		return ""
	}
	last := getMatchElem(pm, -1)
	lit := Snakify(last)
	def, _ := data["def"].(map[string]any)
	work, _ := data["work"].(map[string]any)
	scratch := []string{}
	if lit == "" || Depluralize(lit) != lit || pathNoun(pm, parts, &scratch) != LiteralName(last) ||
		isOrigCmp(data, LiteralName(last)) || keyParamOf(def, safeStr(mdesc["path"]), work) != "" ||
		(pm.Expr == "t/p/t/" && leafItemRoute(data, pm) != "") || readsRecord(data, safeStr(mdesc["path"])) {
		return ""
	}
	name, from := commandSource(data, mdesc)
	if name != "" {
		if from == "body" {
			*why = append(*why, "command="+name)
		} else {
			*why = append(*why, "command-opid="+name)
		}
	}
	return name
}

// commandSource mirrors ts/src/guide/heuristic01.ts: a command's body
// component, else, when no response component names it either, the object
// of its operationId.
func commandSource(data map[string]any, mdesc map[string]any) (string, string) {
	if body := commandBodyName(data, mdesc); body != "" {
		return body, "body"
	}
	work, _ := data["work"].(map[string]any)
	envelope, _ := work["envelope"].(map[string]string)
	responses, _ := mdesc["responses"].(map[string]any)
	if namingRef(getResponseSchema(successResponse(responses)), envelope) != "" {
		return "", ""
	}
	if object := opidObject(mdesc["operationId"]); object != "" {
		return object, "opid"
	}
	return "", ""
}

// opidObject mirrors ts/src/guide/heuristic01.ts.
func opidObject(opid any) string {
	s, ok := opid.(string)
	if !ok {
		return ""
	}
	words := []string{}
	for _, word := range strings.Split(Canonize(s), "_") {
		if word != "" {
			words = append(words, word)
		}
	}
	if len(words) < 2 || !verbWords[words[0]] {
		return ""
	}
	end := len(words)
	for i := 2; i < len(words); i++ {
		if opidTailWords[words[i]] {
			end = i
			break
		}
	}
	name := Canonize(strings.Join(words[1:end], "_"))
	if len(strings.ReplaceAll(name, "_", "")) < 3 {
		return ""
	}
	return name
}

// answeredCmp mirrors ts/src/guide/heuristic01.ts: the component a route
// answers with, cleaned, when no tag stands for it.
func answeredCmp(data map[string]any, mdesc map[string]any) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if safeStr(ment["ref"]) == "tag" {
		return ""
	}
	cmp := safeStr(ment["cmp"])
	if len(strings.ReplaceAll(cmp, "_", "")) < 3 {
		return ""
	}
	return shownName(data, cmp, safeStr(mdesc["path"]))
}

// nounless mirrors ts/src/guide/heuristic01.ts: the naming literal is a
// generic word, or a verb word with no literal before it in the path.
func nounless(pm *PathMatchResult, parts []string) bool {
	at := pm.Index + PATH_NAME_INDEX[pm.Expr]
	if at >= len(parts) {
		return false
	}
	name := LiteralName(parts[at])
	if genericWords[name] {
		return true
	}
	if !isVerbWord(parts[at]) {
		return false
	}
	for _, part := range parts[:at] {
		if !isParam(part) {
			return false
		}
	}
	return true
}

// A path whose read answers with a record is a resource, not a command.
func readsRecord(data map[string]any, pathStr string) bool {
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathDef, _ := paths[pathStr].(map[string]any)
	mdef, _ := pathDef["get"].(map[string]any)
	if mdef == nil {
		return false
	}
	responses, _ := mdef["responses"].(map[string]any)
	_, record, _ := responsePayload(getResponseSchema(successResponse(responses)))
	return record
}

// The name a command's body component gives under any media type, the first
// member of a oneOf, its affixes stripped. A body that is no object, such as
// an upload, names nothing.
func commandBodyName(data map[string]any, mdesc map[string]any) string {
	def, _ := data["def"].(map[string]any)
	body, _ := selectedRequestSchema(def, safeStr(mdesc["method"]), safeStr(mdesc["path"]), "").(map[string]any)
	if body == nil {
		requestBody, _ := mdesc["requestBody"].(map[string]any)
		body, _ = requestBody["schema"].(map[string]any)
	}
	member := body
	if oneOf, ok := body["oneOf"].([]any); ok {
		member = nil
		if 0 < len(oneOf) {
			member, _ = oneOf[0].(map[string]any)
		}
	} else if anyOf, ok := body["anyOf"].([]any); ok {
		member = nil
		if 0 < len(anyOf) {
			member, _ = anyOf[0].(map[string]any)
		}
	}
	xref, ok := member["x-ref"].(string)
	if !ok || !xrefRE.MatchString(xref) || mergedProperties(member) == nil {
		return ""
	}
	name := cleanCmp(data, CanonizeCmpName(cmpRefName(xref)))
	if generatedCmpRE.MatchString(name) || operationBodyRE.MatchString(name) {
		return ""
	}
	for stripped := true; stripped; {
		stripped = false
		for _, sfx := range commandSuffixes {
			if strings.HasSuffix(name, sfx) && len(sfx) < len(name) {
				name = name[:len(name)-len(sfx)]
				stripped = true
				break
			}
		}
	}
	if len(strings.ReplaceAll(name, "_", "")) < 3 {
		return ""
	}
	return name
}

// A read on a command's path is the command's load.
func commandTwin(data map[string]any, mdesc map[string]any, pm *PathMatchResult,
	parts []string, why *[]string) string {
	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathDef, _ := paths[safeStr(mdesc["path"])].(map[string]any)
	post, _ := pathDef["post"].(map[string]any)
	if !READ_METHODS[safeStr(mdesc["method"])] || post == nil {
		return ""
	}
	twin := map[string]any{
		"method": "POST", "path": mdesc["path"], "responses": post["responses"],
		"MethodEntity": map[string]any{},
	}
	scratch := []string{}
	name := commandName(data, twin, pm, parts, &scratch)
	if name != "" {
		*why = append(*why, "command-twin="+name)
	}
	return name
}

// A POST whose literal opens with a read verb and answers with a collection
// lists the noun the literal names, the body its filter; "" keeps the shape's
// name where the literal is the verb alone.
func postRead(mdesc map[string]any, pm *PathMatchResult, parts []string, why *[]string) (string, bool) {
	verb := postReadVerb(mdesc, pm, parts)
	if verb == "" {
		return "", false
	}
	verbs := verbParts(parts)
	lit := Snakify(verbs[len(verbs)-1])
	if ment, _ := mdesc["MethodEntity"].(map[string]any); ment != nil {
		ment["post_read"] = true
	}
	*why = append(*why, "post-read="+verb)
	if len(lit) <= len(verb)+1 {
		return "", true
	}
	return LiteralName(lit[len(verb)+1:]), true
}

// postReadVerb mirrors ts/src/guide/heuristic01.ts: the read verb a POST's
// last literal opens with, where it answers a collection.
func postReadVerb(mdesc map[string]any, pm *PathMatchResult, parts []string) string {
	if safeStr(mdesc["method"]) != "POST" || len(parts) == 0 {
		return ""
	}
	verbs := verbParts(parts)
	last := verbs[len(verbs)-1]
	lit := Snakify(last)
	verb := ""
	for _, v := range readVerbs {
		if lit == v || strings.HasPrefix(lit, v+"_") {
			verb = v
			break
		}
	}
	scratch := []string{}
	if verb == "" || isParam(last) || !isListResponse(mdesc, pm, safeStr(mdesc["path"]), &scratch) {
		return ""
	}
	return verb
}

// entityPathMatch_tpe handles the t/p/ path pattern.
func entityPathMatch_tpe(data map[string]any, pm *PathMatchResult, mdesc map[string]any, why *[]string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = makeMethodEntityDesc(map[string]any{})
	}

	*why = append(*why, "path=t/p/")
	entname := pathNoun(pm, pathParts(data, safeStr(mdesc["path"])), why)

	if entname != LiteralName(pm.Matches[PATH_NAME_INDEX[pm.Expr]]) {
		*why = append(*why, "verb-noun="+entname)
	} else if safeStr(ment["cmp"]) != "" || probableEntityMethod(data, mdesc, ment, pm, why) {
		ecm := entityCmpMatch(data, entname, mdesc, why)
		entname = safeStr(ecm["name"])
	} else {
		*why = append(*why, "ent-act")
	}

	return entname
}

// entityPathMatch_pte handles the p/t/ path pattern.
func entityPathMatch_pte(data map[string]any, pm *PathMatchResult, mdesc map[string]any,
	pathowner map[string]any, why *[]string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = makeMethodEntityDesc(map[string]any{})
	}

	*why = append(*why, "path=p/t/")
	parts := pathParts(data, safeStr(mdesc["path"]))
	entname := pathNoun(pm, parts, why)

	if entname != LiteralName(pm.Matches[PATH_NAME_INDEX[pm.Expr]]) {
		// A verb after a run of keys acts on the item they address.
		if owner := keyOwner(data, parts, lastKey(parts), pathowner); owner != "" {
			entname = owner
			ment["verb_on_parent"] = getMatchElem(pm, -1)
		}
		*why = append(*why, "verb-noun="+entname)
	} else if safeStr(ment["cmp"]) != "" || probableEntityMethod(data, mdesc, ment, pm, why) {
		ecm := entityCmpMatch(data, entname, mdesc, why)
		entname = safeStr(ecm["name"])
	} else {
		*why = append(*why, "ent-act")
	}

	return entname
}

// entityPathMatch_te handles the t/ path pattern.
func entityPathMatch_te(data map[string]any, pm *PathMatchResult, mdesc map[string]any, why *[]string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = makeMethodEntityDesc(map[string]any{})
	}

	*why = append(*why, "path=t/")
	entname := pathNoun(pm, pathParts(data, safeStr(mdesc["path"])), why)

	if entname != LiteralName(pm.Matches[PATH_NAME_INDEX[pm.Expr]]) {
		*why = append(*why, "verb-noun="+entname)
	} else if safeStr(ment["cmp"]) != "" || probableEntityMethod(data, mdesc, ment, pm, why) {
		ecm := entityCmpMatch(data, entname, mdesc, why)
		entname = safeStr(ecm["name"])
	} else {
		*why = append(*why, "ent-act")
	}

	return entname
}

// entityPathMatch_tpp handles the t/p/p path pattern.
func entityPathMatch_tpp(data map[string]any, pm *PathMatchResult, mdesc map[string]any, why *[]string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = makeMethodEntityDesc(map[string]any{})
	}

	*why = append(*why, "path=t/p/p")
	entname := pathNoun(pm, pathParts(data, safeStr(mdesc["path"])), why)

	if entname != LiteralName(pm.Matches[PATH_NAME_INDEX[pm.Expr]]) {
		*why = append(*why, "verb-noun="+entname)
	} else if safeStr(ment["cmp"]) != "" || probableEntityMethod(data, mdesc, ment, pm, why) {
		ecm := entityCmpMatch(data, entname, mdesc, why)
		entname = safeStr(ecm["name"])
	} else {
		*why = append(*why, "ent-act")
	}

	return entname
}

// entityOccursInPath checks if entity name appears in path parts.
func entityOccursInPath(parts []string, entname string) bool {
	for _, p := range parts {
		if len(p) == 0 || p[0] == '{' {
			continue
		}
		if LiteralName(strings.ToLower(p)) == entname {
			return true
		}
	}
	return false
}

// entityCmpMatch compares path-derived name vs component-derived name.
func entityCmpMatch(data map[string]any, entname string, mdesc map[string]any, why *[]string) map[string]any {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = map[string]any{}
	}

	out := map[string]any{
		"name":    entname,
		"orig":    safeStrDefault(ment["origcmp"], entname),
		"cmpish":  false,
		"pathish": true,
	}

	mentMethodRate := safeFloat(ment["method_rate"])
	mentPathRate := safeFloat(ment["path_rate"])

	cmpInfrequent := mentMethodRate < IS_ENTCMP_METHOD_RATE ||
		mentPathRate < IS_ENTCMP_PATH_RATE

	mentCmp := safeStr(ment["cmp"])
	mentOrigCmp := safeStr(ment["origcmp"])

	pathStr, _ := mdesc["path"].(string)
	methodName, _ := mdesc["method"].(string)
	sharing := data["work"].(map[string]any)["sharing"].(*sharingWork)
	cmpShared := sharing.yields[safeStr(ment["origcmpref"])+" "+methodName+" "+pathStr]

	// CallRouteOptionV2 answering /call_routes/{id}/options/{id}: the record
	// names the path's resource, qualified by its parent and versioned.
	unversioned := reVersionSuffix.ReplaceAllString(mentCmp, "")
	qualifies := unversioned != mentCmp && strings.HasSuffix(unversioned, "_"+entname)

	mentRef := safeStr(ment["ref"])

	recCmp, recOrig, recShared := recordOf(data, pathStr)
	recordNamed := false
	parts := pathParts(data, pathStr)
	recordWraps := recCmp != "" && recCmp != entname && wrapsLiteral(recCmp, entname) &&
		!pathQualified(parts, recCmp, entname)
	cmpWraps := mentCmp != "" && mentRef != "tag" && mentCmp != entname &&
		wrapsLiteral(mentCmp, entname) && !pathQualified(parts, mentCmp, entname)

	// The key parameter names the component, whatever the literal beside it:
	// `/s/{shelf}` answering with a Shelf.
	if mentCmp != "" &&
		entname != mentCmp &&
		mentRef != "tag" &&
		keyParamNames(data, mdesc, mentCmp) {
		*why = append(*why, "cmp-names-key")
		out["name"] = mentCmp
		out["orig"] = mentOrigCmp
		out["cmpish"] = true
		out["pathish"] = false
	} else if recCmp != "" && recCmp != entname && !recordWraps {
		// The record an item route answers names the item and its collection,
		// whatever its frequency, unless the record's name wraps the literal's.
		*why = append(*why, "cmp-record="+recOrig)
		recordNamed = true
		out["name"] = recCmp
		out["orig"] = recOrig
		out["cmpish"] = true
		out["pathish"] = false
		ment["record_named"] = true
		if recShared {
			ment["collection_action"] = entname
			*why = append(*why, "collection-action="+entname)
		}
	} else if mentCmp != "" &&
		entname != mentCmp &&
		!strings.HasPrefix(mentCmp, entname) {

		if cmpInfrequent && cmpShared {
			*why = append(*why, "cmp-shared")
		}

		// A tag that is not the path's own noun groups routes; the noun names them.
		if mentRef == "tag" && !idLiteralRE.MatchString(entname) &&
			!tagHolds(data, pathParts(data, pathStr), pathStr, mentCmp) {
			*why = append(*why, "path-over-tag")
		} else if qualifies {
			*why = append(*why, "cmp-qualifies-path")
			out["name"] = unversioned
			out["orig"] = mentOrigCmp
			out["cmpish"] = true
			out["pathish"] = false
		} else if recordWraps || cmpWraps {
			// A component that wraps the literal's words is the literal's own shape.
			wrapper := mentOrigCmp
			if recordWraps {
				wrapper = recOrig
			}
			*why = append(*why, "path-over-wrapper="+wrapper)
		} else if cmpInfrequent && !cmpShared {
			*why = append(*why, "cmp-primary")
			out["name"] = mentCmp
			out["orig"] = mentOrigCmp
			out["cmpish"] = true
			out["pathish"] = false
			*why = append(*why, "cmp-infreq")
		} else if cmpOccursInPath(data, mentCmp) {
			*why = append(*why, "cmp-path")
			out["name"] = mentCmp
			out["orig"] = mentOrigCmp
			out["cmpish"] = true
			out["pathish"] = false
			*why = append(*why, "cmp-inpath")
		} else {
			*why = append(*why, "path-over-cmp")
		}
	} else if mdesc["method"] == "DELETE" && mentCmp == "" && !recordWraps {
		cmpFound := foundCmps(data)
		var cmps []map[string]any
		for _, found := range findcmps(data, pathStr, []string{"responses"}, true) {
			for _, cmp := range unwrapCmp(cmpFound,
				map[string]any{"cmp": found["cmp"], "origcmp": found["origcmp"]}, why) {
				if !genericCmp(safeStr(cmp["cmp"]), dataCmpRefs(data), cmpSchemaOf(data, safeStr(cmp["origcmp"]))) {
					cmps = append(cmps, cmp)
				}
			}
		}

		if len(cmps) == 1 {
			out["name"] = cmps[0]["cmp"]
			out["orig"] = cmps[0]["origcmp"]
			out["cmpish"] = true
			out["pathish"] = false
			*why = append(*why, "cmp-found-delete")
		} else {
			*why = append(*why, "path-primary-delete")
		}
	} else {
		*why = append(*why, "path-primary")
	}

	if out["cmpish"] == true {
		// A record names its collection as it names its item.
		named := pathStr
		if recordNamed && itemPathOf(data, pathStr) != "" {
			named = itemPathOf(data, pathStr)
		}
		if shown := shownName(data, safeStr(out["name"]), named); shown != out["name"] {
			*why = append(*why, "shown="+shown)
			out["name"] = shown
		}
	}

	DebugPath(pathStr, methodName, "ENTITY-CMP-NAME",
		pathStr, methodName, entname+"->", out, *why, ment)

	return out
}

// The key parameter names the component, as a bucket's key does beside the
// literal b, and a collection through the item route beneath it.
func keyParamNames(data map[string]any, mdesc map[string]any, cmp string) bool {
	def, _ := data["def"].(map[string]any)
	work, _ := data["work"].(map[string]any)
	key := keyParamOf(def, safeStr(mdesc["path"]), work)
	return key != "" && CanonizeParam(key) == cmp
}

// The name of the parameter that keys a route's records: its own trailing
// parameter, or the one the item route directly beneath a collection takes.
func keyParamOf(def map[string]any, pathStr string, work map[string]any) string {
	parts := guideParts(pathStr)
	pm := matchEntityPath(parts)
	if pm == nil {
		return ""
	}
	last := parts[len(parts)-1]
	if (strings.HasSuffix(pm.Expr, "p/") || pm.Expr == "t/p/p") && isParam(last) {
		return ParamOf(last)
	}
	if isParam(last) {
		return ""
	}
	childKeys, _ := work["childKeys"].(map[string]string)
	if childKeys == nil {
		childKeys = childKeyIndex(def)
		work["childKeys"] = childKeys
	}
	return childKeys[normalizeParams(pathStr)]
}

func normalizeParams(pathStr string) string {
	return pathParamRE.ReplaceAllString(guidePath(pathStr), "{}")
}

// The parameter each path takes directly beneath it, keyed by the path with
// its parameters normalised.
func childKeyIndex(def map[string]any) map[string]string {
	index := map[string]string{}
	paths, _ := def["paths"].(map[string]any)
	for _, p := range sortedKeys(paths) {
		parts := guideParts(p)
		last := ""
		if 0 < len(parts) {
			last = parts[len(parts)-1]
		}
		if 1 < len(parts) && isParam(last) {
			parent := normalizeParams("/" + strings.Join(parts[:len(parts)-1], "/"))
			if _, ok := index[parent]; !ok {
				index[parent] = ParamOf(last)
			}
		}
	}
	return index
}

func foundCmps(data map[string]any) map[string]any {
	guide, _ := data["guide"].(map[string]any)
	metrics, _ := guide["metrics"].(map[string]any)
	found, _ := metrics["found"].(map[string]any)
	cmps, _ := found["cmp"].(map[string]any)
	return cmps
}

// A wrapper names the component it wraps, or nothing: the candidate is
// replaced or dropped. The replacement keeps the candidate's other fields.
func unwrapCmp(cmpFound map[string]any, xref map[string]any, why *[]string) []map[string]any {
	cmp := safeStr(xref["cmp"])
	inner, ok := WrapperOf(cmp, sortedKeys(cmpFound))
	if !ok {
		return []map[string]any{xref}
	}
	trace := "wrapper=" + cmp
	if inner != "" {
		trace += ">" + inner
	}
	*why = append(*why, trace)
	if inner == "" {
		return nil
	}
	orig := inner
	if found, _ := cmpFound[inner].(map[string]any); found != nil {
		if o, ok := found["orig"].(string); ok {
			orig = o
		}
	}
	out := map[string]any{}
	for k, v := range xref {
		out[k] = v
	}
	out["cmp"] = inner
	out["origcmp"] = orig
	if val, ok := xref["val"].(string); ok {
		out["val"] = lastSegRE.ReplaceAllString(val, orig)
	}
	if xref["origcmpref"] != nil {
		out["origcmpref"] = inner
	}
	return []map[string]any{out}
}

// probableEntityMethod determines if a method is probably an entity method.
func probableEntityMethod(data map[string]any, mdesc map[string]any, ment map[string]any, pm *PathMatchResult, why *[]string) bool {
	def, _ := data["def"].(map[string]any)
	reqSchema := getRequestBodySchema(def, mdesc)

	responses, _ := mdesc["responses"].(map[string]any)
	var resSchema map[string]any
	if r201, ok := responses["201"].(map[string]any); ok {
		resSchema = getResponseSchema(r201)
	} else if r200, ok := responses["200"].(map[string]any); ok {
		resSchema = getResponseSchema(r200)
	} else {
		resSchema = getResponseSchema(RangeResponse(responses))
	}
	noResponse := resSchema == nil && responses["204"] != nil

	probWhy := ""
	probent := false

	method, _ := mdesc["method"].(string)

	if noResponse {
		probWhy = "nores"
		probent = true
	} else if reqSchema != nil {
		if method == "POST" && !strings.HasSuffix(pm.Expr, "/p/") {
			// A real entity would probably occur in at least one other t/p path
			def := data["def"].(map[string]any)
			defPaths, _ := def["paths"].(map[string]any)
			lastMatch := ""
			if len(pm.Matches) > 0 {
				lastMatch = pm.Matches[len(pm.Matches)-1]
			}
			matchCount := 0
			for _, p := range sortedKeys(defPaths) {
				if strings.Contains(p, "/"+lastMatch+"/") {
					matchCount++
				}
			}
			if matchCount > 1 {
				probWhy = "post"
				probent = true
			}
		} else if (method == "PUT" || method == "PATCH") &&
			strings.HasSuffix(pm.Expr, "/p/") {
			probWhy = "putish"
			probent = true
		} else if method == "QUERY" {
			// QUERY (RFC 10008) carries a filter body but is a safe read, so —
			// like GET — it implies an entity, not an action.
			probWhy = "query"
			probent = true
		}
	} else if method == "GET" {
		probWhy = "get"
		probent = true
	}

	rescodes := sortedKeys(responses)

	rescodesStr := strings.Join(rescodes, ",")

	DebugPath(safeStr(mdesc["path"]), method, "PROBABLE-ENTITY-RESPONSE",
		rescodes, probent, probWhy)

	whyEntry := "entres=" + fmt.Sprintf("%v", probent) + "/" + rescodesStr
	if probWhy != "" {
		whyEntry += "/" + probWhy
	}
	*why = append(*why, whyEntry)

	return probent
}

// cmpOccursInPath checks if a component name appears in any path part.
func cmpOccursInPath(data map[string]any, cmpname string) bool {
	work, _ := data["work"].(map[string]any)
	if work == nil {
		return false
	}

	// Build cache on first call
	potentialCmps, _ := work["potentialCmpsFromPaths"].(map[string]bool)
	if potentialCmps == nil {
		potentialCmps = map[string]bool{}
		def := data["def"].(map[string]any)
		defPaths, _ := def["paths"].(map[string]any)
		pathmap, _ := work["pathmap"].(map[string]any)

		for _, pathstr := range sortedKeys(defPaths) {
			entry, _ := pathmap[pathstr].(map[string]any)
			if entry == nil {
				continue
			}
			parts, _ := entry["parts"].([]string)
			for _, p := range parts {
				if len(p) > 0 && p[0] != '{' {
					potentialCmps[LiteralName(p)] = true
				}
			}
		}
		work["potentialCmpsFromPaths"] = potentialCmps
	}

	return potentialCmps[cmpname]
}

// inferEntityName tries to infer entity name from operationId, response title, or path.
func inferEntityName(data map[string]any, mdesc map[string]any, parts []string,
	why *[]string) string {
	// A route with no literal is named for the component it answers, else
	// for its first parameter's noun, a version aside.
	if answered := answeredCmp(data, mdesc); answered != "" {
		*why = append(*why, "infer-answers="+answered)
		return answered
	}
	for _, part := range parts {
		if isParam(part) && !versionParamRE.MatchString(part) {
			if noun := ParamNoun(ParamOf(part)); 3 <= len(noun) {
				*why = append(*why, "infer-param")
				return noun
			}
			break
		}
	}

	// Try operationId
	if opId, ok := mdesc["operationId"].(string); ok && opId != "" {
		opid := StripOperationVerb(Canonize(opId))
		if len(opid) >= 3 {
			*why = append(*why, "infer-opid")
			return opid
		}
	}

	// Try response schema title
	responses, _ := mdesc["responses"].(map[string]any)
	if responses != nil {
		var response map[string]any
		if r200, ok := responses["200"].(map[string]any); ok {
			response = r200
		} else if r201, ok := responses["201"].(map[string]any); ok {
			response = r201
		} else {
			response = RangeResponse(responses)
		}
		if response != nil {
			resSchema := getResponseSchema(response)
			if resSchema != nil {
				if title, ok := resSchema["title"].(string); ok {
					titleCanon := Canonize(title)
					if len(titleCanon) >= 3 {
						*why = append(*why, "infer-res-title")
						return titleCanon
					}
				}
			}
		}
	}

	// Try last non-param path segment
	for i := len(parts) - 1; i >= 0; i-- {
		if !isParam(parts[i]) {
			seg := LiteralName(parts[i])
			if len(seg) >= 3 {
				*why = append(*why, "infer-path-seg")
				return seg
			}
		}
	}

	// A tag names only a route with no usable literal.
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if tag, ok := ment["cmp"].(string); ok && safeStr(ment["ref"]) == "tag" && 3 <= len(tag) {
		*why = append(*why, "infer-tag")
		return tag
	}

	return ""
}

func matchEntityPath(parts []string) *PathMatchResult {
	for _, shape := range ENTITY_PATH_SHAPES {
		if pm := PathMatch(parts, shape); pm != nil {
			return pm
		}
	}
	return nil
}

// pathResource mirrors ts/src/guide/heuristic01.ts: "" when the path names no
// resource, as for a verb.
func pathResource(parts []string, method string) string {
	pm := matchEntityPath(parts)
	if pm == nil {
		return ""
	}

	last := parts[len(parts)-1]
	if !READ_METHODS[method] && !isParam(last) && isSingular(last) {
		return ""
	}

	return LiteralName(getMatchElem(pm, PATH_NAME_INDEX[pm.Expr]))
}

// SharingRoute is one route whose operation answers with a response component.
type SharingRoute struct {
	Cmp    string
	Method string
	Path   string
	Op     string
}

type sharingEntry struct {
	SharingRoute
	parts    []string
	resource string
}

// sharedRoutes mirrors ts/src/guide/heuristic01.ts.
func sharedRoutes(routes []SharingRoute, records []string) []string {
	bycmp := map[string][]sharingEntry{}
	for _, route := range routes {
		parts := guideParts(route.Path)
		resource := pathResource(parts, route.Method)
		if resource != "" && !slices.Contains(records, route.Cmp) {
			bycmp[route.Cmp] = append(bycmp[route.Cmp], sharingEntry{route, parts, resource})
		}
	}

	cmpKeys := make([]string, 0, len(bycmp))
	for cmp := range bycmp {
		cmpKeys = append(cmpKeys, cmp)
	}
	sort.Strings(cmpKeys)

	taking := []sharingEntry{}
	for _, cmp := range cmpKeys {
		names := map[string]bool{}
		for _, entry := range bycmp[cmp] {
			names[entry.resource] = true
		}
		counted := []sharingEntry{}
		for _, entry := range bycmp[cmp] {
			if !isSharingView(entry, names) {
				counted = append(counted, entry)
			}
		}
		group := aliasGroups(counted)
		groups := map[string]bool{}
		for _, entry := range counted {
			groups[group[entry.resource]] = true
		}
		if len(groups) < 2 {
			continue
		}
		members := map[string]int{}
		seen := map[string]bool{}
		for _, entry := range counted {
			if !seen[entry.resource] {
				seen[entry.resource] = true
				members[group[entry.resource]]++
			}
		}
		for _, entry := range counted {
			if members[group[entry.resource]] == 1 {
				taking = append(taking, entry)
			}
		}
	}

	cmps := map[string]map[string]bool{}
	routesOf := map[string]map[string]bool{}
	for _, entry := range taking {
		if cmps[entry.resource] == nil {
			cmps[entry.resource] = map[string]bool{}
		}
		cmps[entry.resource][entry.Cmp] = true
		key := entry.resource + " " + entry.Op + " " + paramNames(entry.parts)
		if routesOf[key] == nil {
			routesOf[key] = map[string]bool{}
		}
		routesOf[key][entry.Path] = true
	}
	blocked := map[string]bool{}
	for name, cs := range cmps {
		if len(cs) > 1 {
			blocked[name] = true
		}
	}
	for key, paths := range routesOf {
		if len(paths) > 1 {
			blocked[strings.SplitN(key, " ", 2)[0]] = true
		}
	}

	out := []string{}
	for _, entry := range taking {
		if !blocked[entry.resource] {
			out = append(out, entry.Cmp+" "+entry.Method+" "+entry.Path)
		}
	}
	sort.Strings(out)
	return out
}

// isSharingView mirrors ts/src/guide/heuristic01.ts.
func isSharingView(entry sharingEntry, names map[string]bool) bool {
	for i := 1; i < len(entry.parts); i++ {
		name := pathResource(entry.parts[:i], "GET")
		if name != "" && name != entry.resource && names[name] {
			return true
		}
	}
	return false
}

// aliasGroups mirrors ts/src/guide/heuristic01.ts.
func aliasGroups(entries []sharingEntry) map[string]string {
	group := map[string]string{}
	var find func(name string) string
	find = func(name string) string {
		if group[name] == name {
			return name
		}
		return find(group[name])
	}
	for _, entry := range entries {
		group[entry.resource] = entry.resource
	}

	first := map[string]string{}
	for _, entry := range entries {
		if !isParam(entry.parts[len(entry.parts)-1]) {
			continue
		}
		pm := matchEntityPath(entry.parts)
		parent := []string{}
		for _, p := range entry.parts[:pm.Index+PATH_NAME_INDEX[pm.Expr]] {
			if isParam(p) {
				p = "{}"
			}
			parent = append(parent, p)
		}
		key := strings.Join(parent, "/") + " " + paramNames(entry.parts)
		other, ok := first[key]
		if !ok {
			other = entry.resource
			first[key] = other
		}
		a, b := find(other), find(entry.resource)
		if b < a {
			a, b = b, a
		}
		group[b] = a
	}

	for name := range group {
		group[name] = find(name)
	}
	return group
}

func paramNames(parts []string) string {
	params := []string{}
	for _, p := range parts {
		if isParam(p) {
			params = append(params, p)
		}
	}
	sort.Strings(params)
	return strings.Join(params, ",")
}

// refSchema mirrors ts/src/guide/heuristic01.ts.
func refSchema(def map[string]any, xref string) map[string]any {
	if !strings.HasPrefix(xref, "#/") {
		return nil
	}
	var node any = def
	for _, seg := range strings.Split(xref[2:], "/") {
		key := strings.ReplaceAll(strings.ReplaceAll(seg, "~1", "/"), "~0", "~")
		m, ok := node.(map[string]any)
		if !ok {
			return nil
		}
		node = m[key]
	}
	schema, _ := node.(map[string]any)
	return schema
}

// distinctRecord mirrors ts/src/guide/heuristic01.ts: whether a share's
// record is apart from an item's.
func distinctRecord(share map[string]any, item map[string]any) bool {
	if !declaresID(share) || !declaresID(item) {
		return false
	}
	own := mergedProperties(share)
	theirs := mergedProperties(item)
	common := 0
	for name := range own {
		if _, ok := theirs[name]; ok {
			common++
		}
	}
	return common*2 <= len(own)
}

// distinctShare mirrors ts/src/guide/heuristic01.ts: whether a collection
// share answers with a record apart from the one its item route answers with,
// both read from a 200 or 201; a share that reads is never apart.
func distinctShare(def map[string]any, sharePath string, shareMethods []string, itemPath string, itemMethods []string) bool {
	for _, method := range shareMethods {
		if READ_METHODS[method] {
			return false
		}
	}
	share := pathRecordRef(def, sharePath, shareMethods, true, false)
	item := pathRecordRef(def, itemPath, itemMethods, false, false)
	return share != "" && item != "" && share != item &&
		distinctRecord(refSchema(def, share), refSchema(def, item))
}

func declaresID(schema map[string]any) bool {
	return mergedProperties(schema)["id"] != nil
}

// methodOpname is the operation resolveOperation will assign, needed before
// the entity is named: whether a response unwraps as an envelope depends on it.
func methodOpname(mdesc map[string]any, pm *PathMatchResult, why *[]string, listed ...map[string]bool) string {
	methodName, _ := mdesc["method"].(string)
	pathStr, _ := mdesc["path"].(string)
	opname := METHOD_IDOP[methodName]
	if opname == "load" && isListResponse(mdesc, pm, pathStr, why, listed...) {
		return "list"
	}
	return opname
}

// pathAnswersPage mirrors ts/src/guide/heuristic01.ts: a read of the path
// answers a page of records.
func pathAnswersPage(pathdef map[string]any, pathStr string, pm *PathMatchResult, listed map[string]bool) bool {
	for _, method := range []string{"GET", "QUERY"} {
		opdef, _ := pathdef[strings.ToLower(method)].(map[string]any)
		if opdef == nil {
			continue
		}
		mdesc := map[string]any{"method": method, "path": pathStr, "responses": opdef["responses"]}
		if "list" == methodOpname(mdesc, pm, &[]string{}, listed) {
			return true
		}
	}
	return false
}

// pathAnswersRecordMap mirrors ts/src/guide/heuristic01.ts: a read of the
// path answers a map of records.
func pathAnswersRecordMap(pathdef map[string]any) bool {
	for _, method := range []string{"get", "query"} {
		opdef, _ := pathdef[method].(map[string]any)
		if opdef == nil {
			continue
		}
		responses, _ := opdef["responses"].(map[string]any)
		if answersRecordMap(getResponseSchema(successResponse(responses))) {
			return true
		}
	}
	return false
}

// randomRoute mirrors ts/src/guide/heuristic01.ts: a literal `random` segment
// before the trailing parameter.
func randomRoute(parts []string) bool {
	last := len(parts) - 1
	if last < 1 || !isParam(parts[last]) {
		return false
	}
	for _, part := range parts[:last] {
		if !isParam(part) && "random" == strings.ToLower(part) {
			return true
		}
	}
	return false
}

// Values that many records share, so a parameter holding one keys none.
var classifierWords = map[string]bool{
	"category": true, "tag": true, "type": true, "group": true, "genre": true, "kind": true,
}

var lookupVerbs = map[string]bool{"find": true, "search": true, "lookup": true}

// selectorRoute mirrors ts/src/guide/heuristic01.ts: on a path that only
// reads, a trailing parameter named for a classifier, unless the collection is
// of those values, or one after a lookup verb that is not an id.
func selectorRoute(parts []string, pathdef map[string]any, entname string) bool {
	last := len(parts) - 1
	if last < 1 || !isParam(parts[last]) || isParam(parts[last-1]) {
		return false
	}
	for _, method := range []string{"put", "patch", "delete", "post"} {
		if pathdef[method] != nil {
			return false
		}
	}
	param := Snakify(NormalizeFieldName(parts[last][1 : len(parts[last])-1]))
	before := parts[last-1]
	classifier := Depluralize(strings.TrimSuffix(param, "_name"))
	if classifierWords[classifier] {
		return classifier != Canonize(before) && classifier != entname &&
			!strings.HasSuffix(entname, "_"+classifier)
	}
	return lookupVerbs[strings.Split(Snakify(before), "_")[0]] &&
		!strings.HasSuffix(strings.ToLower(param), "id")
}

// isListResponse mirrors ts/src/guide/heuristic01.ts: a trailing parameter
// addresses one record, unless the route answers a page of records that the
// parameter filters; a component some route lists is a record. The naming
// passes give no `listed`.
func isListResponse(mdesc map[string]any, pm *PathMatchResult, pathStr string, why *[]string, listed ...map[string]bool) bool {
	return answersList(getResponseSchema, mdesc, pm, pathStr, why, listed...)
}

func answersList(read func(map[string]any) map[string]any, mdesc map[string]any, pm *PathMatchResult, pathStr string,
	why *[]string, listed ...map[string]bool) bool {
	islist := false

	endParamAnchored := pm != nil && strings.HasSuffix(pm.Expr, "p/")
	endParamBare := pm != nil && !endParamAnchored && strings.HasSuffix(pm.Expr, "p")

	if endParamAnchored {
		if 0 < len(listed) && listed[0] != nil {
			responses, _ := mdesc["responses"].(map[string]any)
			schema := read(successResponse(responses))
			xref, _ := schema["x-ref"].(string)
			if responses != nil && answersPage(schema) && !listed[0][xref] {
				*why = append(*why, "end-param-page")
				return true
			}
		}
		*why = append(*why, "end-param")
		return false
	}

	// Try to get schema from responses
	responses, _ := mdesc["responses"].(map[string]any)
	var schema map[string]any

	if responses != nil {
		schema = read(successResponse(responses))
	}

	if schema == nil {
		*why = append(*why, "no-schema")
	} else {
		if statesArray(schema) {
			*why = append(*why, "array")
			islist = true
		}

		if !islist && !endParamBare {
			properties := resolveSchemaProperties(schema)
			for _, propName := range listingProps(properties, pathStr) {
				*why = append(*why, "array-prop:"+propName)
				islist = true
				break
			}
		}

		if !islist {
			if endParamBare {
				*why = append(*why, "end-param")
			} else {
				*why = append(*why, "not-list")
			}
		}
	}

	methodName, _ := mdesc["method"].(string)
	DebugPath(pathStr, methodName, "IS-LIST", islist, *why, schema)

	return islist
}

func resolveSchemaProperties(schema map[string]any) map[string]any {
	out := map[string]any{}

	mergeProps := func(props map[string]any) {
		for _, k := range sortedKeys(props) {
			v := props[k]
			if existing, ok := out[k].(map[string]any); ok {
				if newMap, ok := v.(map[string]any); ok {
					merged := map[string]any{}
					for ek, ev := range existing {
						merged[ek] = ev
					}
					for nk, nv := range newMap {
						merged[nk] = nv
					}
					out[k] = merged
					continue
				}
			}
			out[k] = v
		}
	}

	if allOf, ok := schema["allOf"].([]any); ok {
		for i := len(allOf) - 1; i >= 0; i-- {
			item, _ := allOf[i].(map[string]any)
			if item == nil {
				continue
			}
			if props, ok := item["properties"].(map[string]any); ok {
				mergeProps(props)
			}
		}
	}

	if props, ok := schema["properties"].(map[string]any); ok {
		mergeProps(props)
	}

	return out
}

// getRequestBodySchema is the JSON body a method sends, a Swagger 2 body
// parameter included.
// askedNames mirrors ts/src/guide/heuristic01.ts: what a caller can ask an
// operation with, by its name on the wire.
func askedNames(def map[string]any, mdesc map[string]any) map[string]any {
	names := maps.Clone(mergedProperties(getRequestBodySchema(def, mdesc)))
	if names == nil {
		names = map[string]any{}
	}
	path, _ := mdesc["path"].(string)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[path].(map[string]any)
	for _, p := range routeParams(pathdef, mdesc) {
		param, _ := p.(map[string]any)
		name, isText := param["name"].(string)
		if param["in"] != "query" || !isText {
			continue
		}
		names[name] = param
		if param["schema"] != nil {
			names[name] = param["schema"]
		}
	}
	return names
}

func getRequestBodySchema(def map[string]any, mdesc map[string]any) map[string]any {
	method, _ := mdesc["method"].(string)
	path, _ := mdesc["path"].(string)
	if schema, ok := requestSchema(def, method, path, "").(map[string]any); ok {
		return schema
	}
	requestBody, _ := mdesc["requestBody"].(map[string]any)
	if schema, ok := requestBody["schema"].(map[string]any); ok {
		return schema
	}
	return nil
}

// successResponse mirrors ts/src/guide/heuristic01.ts, down to an Accepted
// response when nothing else answers.
func successResponse(responses map[string]any) map[string]any {
	if r200, ok := responses["200"].(map[string]any); ok {
		return r200
	}
	if r201, ok := responses["201"].(map[string]any); ok {
		return r201
	}
	if r202, ok := responses["202"].(map[string]any); ok {
		return r202
	}
	return RangeResponse(responses)
}

// successSchemas mirrors ts/src/guide/heuristic01.ts: an Accepted response
// names nothing.
func successSchemas(responses map[string]any) []map[string]any {
	var schemas []map[string]any
	r200, _ := responses["200"].(map[string]any)
	r201, _ := responses["201"].(map[string]any)
	for _, resdef := range []map[string]any{r200, r201, RangeResponse(responses)} {
		if schema := getResponseSchema(resdef); schema != nil {
			schemas = append(schemas, schema)
		}
	}
	return schemas
}

// namingSchemas mirrors ts/src/guide/heuristic01.ts: a read answered only by
// an Accepted response is named from it when another operation answers with
// the same record in a 200 or 201.
func namingSchemas(method string, responses map[string]any, answered map[string]bool, envelope map[string]string) []map[string]any {
	schemas := successSchemas(responses)
	if len(schemas) == 0 && READ_METHODS[method] {
		accepted, _ := responses["202"].(map[string]any)
		if schema := getResponseSchema(accepted); schema != nil && answered[namingRef(schema, envelope)] {
			schemas = append(schemas, schema)
		}
	}
	return schemas
}

// listedRefs mirrors ts/src/guide/heuristic01.ts: the components some
// operation answers with as the records of a page.
func listedRefs(def map[string]any) map[string]bool {
	listed := map[string]bool{}
	paths, _ := def["paths"].(map[string]any)
	for _, pathStr := range sortedKeys(paths) {
		pathdef, _ := paths[pathStr].(map[string]any)
		for _, method := range sortedKeys(pathdef) {
			if _, ok := METHOD_CONSIDER_ORDER[strings.ToUpper(method)]; !ok {
				continue
			}
			mdef, _ := pathdef[method].(map[string]any)
			if mdef == nil {
				continue
			}
			responses, _ := mdef["responses"].(map[string]any)
			for _, schema := range successSchemas(responses) {
				if ref := itemXref(pageRecords(schema, isEnvelopePageProp)); ref != "" {
					listed[ref] = true
				}
			}
		}
	}
	return listed
}

// answeredRefs mirrors ts/src/guide/heuristic01.ts: the records some
// operation answers with in a 200 or 201, read through the envelopes.
func answeredRefs(def map[string]any, envelope map[string]string) map[string]bool {
	answered := map[string]bool{}
	paths, _ := def["paths"].(map[string]any)
	for _, pathStr := range sortedKeys(paths) {
		pathdef, _ := paths[pathStr].(map[string]any)
		for _, method := range sortedKeys(pathdef) {
			if _, ok := METHOD_CONSIDER_ORDER[strings.ToUpper(method)]; !ok {
				continue
			}
			mdef, _ := pathdef[method].(map[string]any)
			if mdef == nil {
				continue
			}
			responses, _ := mdef["responses"].(map[string]any)
			for _, schema := range successSchemas(responses) {
				if ref := namingRef(schema, envelope); ref != "" {
					answered[ref] = true
				}
			}
		}
	}
	return answered
}

// namingRef mirrors ts/src/guide/heuristic01.ts: the component a response
// schema names through.
func namingRef(schema map[string]any, envelope map[string]string) string {
	if xref, ok := schema["x-ref"].(string); ok {
		if itemref := envelope[xref]; itemref != "" {
			return itemref
		}
		return xref
	}
	if schemaType, _ := schema["type"].(string); schemaType == "array" {
		if items, ok := schema["items"].(map[string]any); ok {
			ref, _ := items["x-ref"].(string)
			return ref
		}
	}
	return ""
}

// pathRecordRef mirrors ts/src/guide/heuristic01.ts: the record a path
// answers with, its methods read in the order they are considered.
func pathRecordRef(def map[string]any, pathStr string, methods []string, collection bool, accepted bool) string {
	ordered := append([]string(nil), methods...)
	rank := func(method string) int {
		if r, ok := METHOD_CONSIDER_ORDER[method]; ok {
			return r
		}
		return math.MaxInt
	}
	sort.SliceStable(ordered, func(i, j int) bool {
		if rank(ordered[i]) != rank(ordered[j]) {
			return rank(ordered[i]) < rank(ordered[j])
		}
		return ordered[i] < ordered[j]
	})
	for _, method := range ordered {
		if ref := routeRecordRef(def, pathStr, method, collection, accepted); ref != "" {
			return ref
		}
	}
	return ""
}

// routeRecordRef mirrors ts/src/guide/heuristic01.ts: the component of the
// record a route answers with, a page read only for a collection, or "" when
// the answer names none.
func routeRecordRef(def map[string]any, pathStr string, method string, collection bool, accepted bool) string {
	paths, _ := def["paths"].(map[string]any)
	pdef, _ := paths[pathStr].(map[string]any)
	mdef, _ := pdef[strings.ToLower(method)].(map[string]any)
	responses, _ := mdef["responses"].(map[string]any)
	var answer map[string]any
	if accepted {
		answer = successResponse(responses)
	} else if r200, ok := responses["200"].(map[string]any); ok {
		answer = r200
	} else if r201, ok := responses["201"].(map[string]any); ok {
		answer = r201
	} else {
		answer = RangeResponse(responses)
	}
	schema := getResponseSchema(answer)
	if schema == nil {
		return ""
	}
	if schema["type"] == "array" {
		items, _ := schema["items"].(map[string]any)
		ref, _ := items["x-ref"].(string)
		return ref
	}
	xref, _ := schema["x-ref"].(string)
	props := mergedProperties(schema)
	opnames := []string{"load"}
	if collection {
		opnames = []string{"list", "load"}
	}
	for _, opname := range opnames {
		if props == nil {
			break
		}
		key := envelopeProp(props, opname)
		if key == "" {
			continue
		}
		record, _ := props[key].(map[string]any)
		if opname == "list" {
			record, _ = record["items"].(map[string]any)
		}
		if ref, _ := record["x-ref"].(string); ref != "" {
			return ref
		}
	}
	return xref
}

// getResponseSchema is the schema a response declares; a shape that only an
// example shows names nothing.
func getResponseSchema(response map[string]any) map[string]any {
	schema := ResponseSchema(response)
	if isShown(schema) {
		schema, _ = schema[declaredKey].(map[string]any)
	}
	return schema
}

// updateAction adds an action to an entity path descriptor.
func updateAction(
	methodName string,
	oldParam string,
	actionName string,
	entityDesc map[string]any,
	pathdesc map[string]any,
	why string,
) {
	entName := safeStr(entityDesc["name"])

	// Entity not already encoding action
	if strings.HasSuffix(entName, LiteralName(actionName)) {
		return
	}

	action, _ := pathdesc["action"].(map[string]any)
	if action == nil {
		action = map[string]any{}
		pathdesc["action"] = action
	}

	if action[actionName] != nil {
		return
	}

	action[actionName] = map[string]any{
		"why_action": []string{"ent", entName, why, oldParam, methodName},
	}
}

// updateParamRename updates parameter rename mapping.
func updateParamRename(
	ctx *ApiDefContext,
	data map[string]any,
	path string,
	method string,
	paramRename map[string]any,
	whyParam map[string]any,
	oldParamName string,
	newParamName string,
	why string,
) {
	// A name that cannot be an identifier is not an improvement on the one the
	// specification gave. See docs/design/derived-names.md
	if !identifierStartRE.MatchString(newParamName) {
		return
	}

	// The clash is with what the path's OTHER parameters end up called: their
	// rename if they have one, their canonical name if not.
	for _, other := range sortedKeys(paramRename) {
		if other != oldParamName && paramRename[other] == newParamName {
			return
		}
	}
	for _, m := range pathParamRE.FindAllStringSubmatch(path, -1) {
		other := m[1]
		if other == oldParamName {
			continue
		}
		if paramRename[other] == nil && Canonize(other) == newParamName {
			return
		}
	}

	existingNewName, _ := paramRename[oldParamName].(string)
	existingWhy, _ := whyParam[oldParamName].([]string)

	DebugPath(path, method, "UPDATE-PARAM-RENAME", path, oldParamName, newParamName, existingNewName)

	if existingNewName == "" {
		paramRename[oldParamName] = newParamName
		if existingWhy != nil {
			found := false
			for _, w := range existingWhy {
				if w == why {
					found = true
					break
				}
			}
			if !found {
				whyParam[oldParamName] = append(existingWhy, why)
			}
		} else {
			whyParam[oldParamName] = []string{why}
		}
	} else if newParamName == existingNewName {
		// Same rename - no action needed
	} else {
		if ctx.Warn != nil {
			ctx.Warn.Warn(map[string]any{
				"note": fmt.Sprintf("Param rename mismatch: existing: %s -> %s (why: %s)  proposed: %s (why: %s) for path: %s. method: %s",
					oldParamName, existingNewName, existingNewName,
					newParamName, why, path, method),
			})
		}
	}
}

// isNameParam mirrors ts/src/guide/heuristic01.ts: a parameter whose own
// name says it holds a name, which a derived `<parent>_id` would misdescribe.
func isNameParam(param string) bool {
	return nameParamRE.MatchString(Snakify(NormalizeFieldName(param)))
}

var nameParamRE = regexp.MustCompile(`(^|_)name$`)

// A segment holding a placeholder names no verb, unless the placeholder only
// trails a literal, as a format does in `retract{format}`.
func isVerb(part string) bool {
	lit := trailingPlaceholderRE.ReplaceAllString(part, "")
	return !strings.Contains(part, "{") || (lit != "" && !strings.Contains(lit, "{"))
}

var trailingPlaceholderRE = regexp.MustCompile(`(\.?\{[^}]*\})+$`)

var fusedPlaceholderRE = regexp.MustCompile(`\.?\{[^}]*\}`)

// isVerbWord mirrors ts/src/guide/heuristic01.ts: a verb word as a path
// literal spells it, singular or in the third person.
func isVerbWord(part string) bool {
	lit := Snakify(part)
	return verbWords[lit] || (verbWords[LiteralName(part)] && Depluralize(lit) == lit)
}

// keyedBy mirrors ts/src/guide/heuristic01.ts: the parameter after a literal
// keys it when it is named for the literal.
func keyedBy(next string, name string) bool {
	return next != "" && isParam(next) && ParamNoun(ParamOf(next)) == name
}

// actionWord mirrors ts/src/guide/heuristic01.ts: an action keeps a verb
// word's own spelling; any other literal gives its canonical name.
func actionWord(part string) string {
	lit := Snakify(fusedPlaceholderRE.ReplaceAllString(part, ""))
	if verbWords[lit] {
		return lit
	}
	return LiteralName(part)
}

// keyRunBefore mirrors ts/src/guide/heuristic01.ts: a run of keys between the
// entity's literal and a trailing verb.
func keyRunBefore(parts []string, isEnt func(string) bool) bool {
	at := len(parts) - 2
	for 0 <= at && isParam(parts[at]) {
		at--
	}
	return 3 <= len(parts)-2-at && 0 <= at && isEnt(parts[at])
}

var customMethodRE = regexp.MustCompile(`^(.+):([A-Za-z][\w-]*)$`)

// A custom method (`/schedules:count`, `/users/{id}:activate`) reads as a
// trailing verb segment after what it acts on.
func verbParts(parts []string) []string {
	if len(parts) == 0 {
		return parts
	}
	m := customMethodRE.FindStringSubmatch(parts[len(parts)-1])
	if m == nil {
		return parts
	}
	return append(append([]string{}, parts[:len(parts)-1]...), m[1], m[2])
}

// nameEntityParams mirrors ts/src/guide/heuristic01.ts.
func nameEntityParams(entity map[string]any) {
	paths, _ := entity["path"].(map[string]any)
	given := map[string]map[string]string{}
	for _, pathStr := range sortedKeys(paths) {
		given[pathStr] = map[string]string{}
		pathMap, _ := paths[pathStr].(map[string]any)
		renameMap, _ := pathMap["rename"].(map[string]any)
		param, _ := renameMap["param"].(map[string]any)
		for _, name := range sortedKeys(param) {
			if target, ok := param[name].(string); ok {
				given[pathStr][name] = target
			}
		}
	}

	named := entityParamNames(given)

	for _, pathStr := range sortedKeys(paths) {
		pathMap, _ := paths[pathStr].(map[string]any)
		if pathMap == nil {
			continue
		}
		param := map[string]any{}
		for name, target := range named[pathStr] {
			param[name] = target
		}
		renameMap, _ := pathMap["rename"].(map[string]any)
		if renameMap == nil {
			renameMap = map[string]any{}
			pathMap["rename"] = renameMap
		}
		renameMap["param"] = param
	}
}

type paramUse struct {
	pathStr string
	param   string
}

// entityParamNames mirrors ts/src/guide/heuristic01.ts: one name for each
// parameter at the same place in several of an entity's paths.
func entityParamNames(paths map[string]map[string]string) map[string]map[string]string {
	out := map[string]map[string]string{}
	places := map[string][]paramUse{}

	pathStrs := make([]string, 0, len(paths))
	for pathStr := range paths {
		pathStrs = append(pathStrs, pathStr)
	}
	sort.Strings(pathStrs)

	for _, pathStr := range pathStrs {
		renames := map[string]string{}
		for name, target := range paths[pathStr] {
			renames[name] = target
		}
		out[pathStr] = renames
		parts := verbParts(guideParts(pathStr))
		for partI, part := range parts {
			if isParam(part) {
				place := strings.Join(parts[:partI+1], "/")
				places[place] = append(places[place], paramUse{pathStr: pathStr, param: ParamOf(part)})
			}
		}
	}

	placeKeys := make([]string, 0, len(places))
	for place := range places {
		placeKeys = append(placeKeys, place)
	}
	sort.Strings(placeKeys)

	for _, place := range placeKeys {
		uses := places[place]
		names := make([]string, len(uses))
		for i, use := range uses {
			names[i] = use.param
			if target, ok := out[use.pathStr][use.param]; ok {
				names[i] = target
			}
		}
		param := uses[0].param
		snake := Depluralize(Snakify(NormalizeFieldName(param)))
		name := ""
		if !containsString(names, "id") {
			if containsString(names, snake) {
				name = snake
			} else if containsString(names, param) {
				name = param
			}
		}
		if name == "" || allEqual(names, name) {
			continue
		}

		for _, use := range uses {
			renames := out[use.pathStr]
			if paramNameTaken(use.pathStr, renames, use.param, name) {
				continue
			}
			if name == use.param {
				delete(renames, use.param)
			} else {
				renames[use.param] = name
			}
		}
	}

	return out
}

// paramNameTaken mirrors ts/src/guide/heuristic01.ts, as updateParamRename
// judges a clash.
func paramNameTaken(pathStr string, renames map[string]string, param string, name string) bool {
	for other, target := range renames {
		if other != param && target == name {
			return true
		}
	}
	for _, m := range pathParamRE.FindAllStringSubmatch(pathStr, -1) {
		other := m[1]
		if _, renamed := renames[other]; other != param && !renamed && Canonize(other) == name {
			return true
		}
	}
	return false
}

func containsString(list []string, s string) bool {
	for _, item := range list {
		if item == s {
			return true
		}
	}
	return false
}

func allEqual(list []string, s string) bool {
	for _, item := range list {
		if item != s {
			return false
		}
	}
	return true
}

// findcmps finds component refs under a path.
func findcmps(data map[string]any, pathStr string, underprops []string, uniq bool) []map[string]string {
	var cmplist []string
	cmpset := map[string]bool{}

	def := data["def"].(map[string]any)
	defPaths, _ := def["paths"].(map[string]any)
	pathDef, _ := defPaths[pathStr].(map[string]any)
	if pathDef == nil {
		return nil
	}

	for _, mk := range sortedKeys(pathDef) {
		mdef, ok := pathDef[mk].(map[string]any)
		if !ok {
			continue
		}
		for _, up := range underprops {
			upVal, ok := mdef[up]
			if !ok {
				continue
			}
			found := Find(upVal, "x-ref")
			for _, xref := range found {
				val, _ := xref["val"].(string)
				m := xrefRE.FindStringSubmatch(val)
				if m != nil {
					cmplist = append(cmplist, m[2])
					cmpset[m[2]] = true
				}
			}
		}
	}

	var names []string
	if uniq {
		for _, n := range sortedKeysBool(cmpset) {
			names = append(names, n)
		}
	} else {
		names = cmplist
	}

	var result []map[string]string
	for _, n := range names {
		result = append(result, map[string]string{
			"cmp":     CanonizeCmpName(n),
			"origcmp": n,
		})
	}
	return result
}

// makeMethodEntityDesc creates a MethodEntityDesc-like map with defaults.
func makeMethodEntityDesc(desc map[string]any) map[string]any {
	ment := map[string]any{
		"cmp":         nilOrStr(desc["cmp"]),
		"origcmp":     nilOrStr(desc["origcmp"]),
		"origcmpref":  nilOrStr(desc["origcmpref"]),
		"ref":         safeStr(desc["ref"]),
		"why_cmp":     safeStrSlice(desc["why_cmp"]),
		"cmpoccur":    safeIntVal(desc["cmpoccur"]),
		"path_rate":   safeFloat(desc["path_rate"]),
		"method_rate": safeFloat(desc["method_rate"]),
		"entname":     safeStr(desc["entname"]),
		"why_op":      safeStrSlice(desc["why_op"]),
		"rename":      map[string]any{"param": map[string]any{}},
		"why_rename":  map[string]any{"why_param": map[string]any{}},
		"rename_orig": safeStrSlice(desc["rename_orig"]),
		"opname":      safeStr(desc["opname"]),
		"why_opname":  safeStrSlice(desc["why_opname"]),
	}

	if r, ok := desc["rename"].(map[string]any); ok {
		ment["rename"] = r
	}
	if wr, ok := desc["why_rename"].(map[string]any); ok {
		ment["why_rename"] = wr
	}

	return ment
}

// findPotentialSchemaRefs finds x-ref values in responses.
func findPotentialSchemaRefs(pathStr string, methodName string, responses map[string]any,
	envelope map[string]string, answered map[string]bool, why *[]string) []string {
	var xrefs []string
	for _, schema := range namingSchemas(methodName, responses, answered, envelope) {
		// An envelope component names its wrapping, not the entity: the
		// component it carries takes its place.
		ref := namingRef(schema, envelope)
		if ref == "" {
			continue
		}
		if xref, ok := schema["x-ref"].(string); ok && ref != xref {
			*why = append(*why, "envelope="+cmpRefName(xref))
		}
		xrefs = append(xrefs, ref)
	}

	DebugPath(pathStr, methodName, "POTENTIAL-SCHEMA-REFS", xrefs)
	return xrefs
}

func cmpRefName(xref string) string {
	m := xrefRE.FindStringSubmatch(xref)
	if m == nil {
		return xref
	}
	return CanonizeCmpName(m[2])
}

// arrayBodyField mirrors ts/src/guide/heuristic01.ts: the field an array
// request body is sent from, named for the records it lists, unless another
// route of the operation sends a field under that name.
func arrayBodyField(schema map[string]any, entname string, taken []string) string {
	refs := itemRefs(schema["items"], map[string]bool{})
	slices.Sort(refs)
	refs = slices.Compact(refs)
	xref := ""
	if len(refs) == 1 {
		xref = refs[0]
	}
	record := ""
	if m := xrefRE.FindStringSubmatch(xref); m != nil {
		record = PrefixLeadingDigit(CleanComponentName(CanonizeCmpName(m[2]), nil))
	}
	if record == "" {
		record = entname
	}
	name := Pluralize(record)
	for n := 1; slices.Contains(taken, name); n++ {
		name = record + "_list"
		if 1 < n {
			name += strconv.Itoa(n)
		}
	}
	return name
}

// itemRefs mirrors ts/src/guide/heuristic01.ts: the component the items
// name, or each one their allOf parts name.
func itemRefs(items any, seen map[string]bool) []string {
	m, _ := items.(map[string]any)
	id := fmt.Sprintf("%p", m)
	if m == nil || seen[id] {
		return nil
	}
	seen[id] = true
	if xref, ok := m["x-ref"].(string); ok {
		return []string{xref}
	}
	refs := []string{}
	parts, _ := m["allOf"].([]any)
	for _, part := range parts {
		refs = append(refs, itemRefs(part, seen)...)
	}
	return refs
}

// hasMethod checks if a path has a specific HTTP method.
func hasMethod(def map[string]any, pathStr string, methodName string) bool {
	paths, _ := def["paths"].(map[string]any)
	if paths == nil {
		return false
	}
	pathDef, _ := paths[pathStr].(map[string]any)
	if pathDef == nil {
		return false
	}
	_, hasLower := pathDef[strings.ToLower(methodName)]
	_, hasUpper := pathDef[strings.ToUpper(methodName)]
	return hasLower || hasUpper
}

// endsWithCmp checks if the last match element is an original component.
func endsWithCmp(data map[string]any, pm *PathMatchResult) bool {
	last := LiteralName(getMatchElem(pm, -1))
	return isOrigCmp(data, last)
}

// measureTagItems mirrors MeasureTagItems in ts/src/guide/heuristic01.ts.
func measureTagItems(data map[string]any, mdesc map[string]any) {
	work := data["work"].(map[string]any)
	pathDesc, _ := work["pathmap"].(map[string]any)[safeStr(mdesc["path"])].(map[string]any)
	parts, _ := pathDesc["parts"].([]string)
	collection := tagItemCollection(data, mdesc, parts)
	if collection == "" {
		return
	}
	params := []string{}
	for _, part := range parts {
		if isParam(part) {
			params = append(params, CanonizeParam(ParamOf(part)))
		}
	}
	sort.Strings(params)
	cmp := safeStr(mdesc["MethodEntity"].(map[string]any)["cmp"])
	tagItems := work["tagItems"].(map[string]map[string]map[string]bool)
	if tagItems[cmp] == nil {
		tagItems[cmp] = map[string]map[string]bool{}
	}
	if tagItems[cmp][collection] == nil {
		tagItems[cmp][collection] = map[string]bool{}
	}
	tagItems[cmp][collection][strings.Join(params, ",")] = true
}

// measureClaims mirrors MeasureClaims in ts/src/guide/heuristic01.ts.
func measureClaims(data map[string]any, mdesc map[string]any) {
	work := data["work"].(map[string]any)
	pathStr := safeStr(mdesc["path"])
	parts := pathParts(data, pathStr)
	claimrecord := work["claimrecord"].(map[string]string)
	if collection, _ := collectionNaming(data, mdesc, parts, claimrecord); collection != "" {
		return
	}

	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil {
		ment = makeMethodEntityDesc(map[string]any{})
	}
	view := maps.Clone(mdesc)
	view["MethodEntity"] = maps.Clone(ment)

	claimowner := work["claimowner"].(map[string]any)
	name, named := pathEntityName(data, view, parts, matchEntityPath(parts), claimowner, &[]string{})
	if !named {
		return
	}
	viewMent, _ := view["MethodEntity"].(map[string]any)
	claim := resplitFromCmpIn(name, safeStr(viewMent["cmp"]), &[]string{}, wordBreaksOf(work))
	stored := EnsureMinEntityName(claim, nil)
	claims := work["claims"].(map[string]map[string]bool)
	for _, key := range []string{claim, stored} {
		if claims[key] == nil {
			claims[key] = map[string]bool{}
		}
		claims[key][pathStr] = true
	}
	owners, _ := claimowner[pathStr].(map[string]any)
	if owners == nil {
		owners = map[string]any{}
		claimowner[pathStr] = owners
	}
	owners[safeStr(mdesc["method"])] = claim
	markRecordOwner(claimrecord, pathStr, parts, ment, stored)
}

// tagItemCollection mirrors ts/src/guide/heuristic01.ts: the collection of an
// item route whose method its tag alone names, when the route answers nothing.
func tagItemCollection(data map[string]any, mdesc map[string]any, parts []string) string {
	ment, _ := mdesc["MethodEntity"].(map[string]any)
	if ment == nil || safeStr(ment["ref"]) != "tag" || ment["rescmp"] != nil {
		return ""
	}

	nlits := 0
	for nlits < len(parts) && !isParam(parts[nlits]) {
		nlits++
	}
	if nlits == 0 || nlits == len(parts) {
		return ""
	}
	for _, part := range parts[nlits:] {
		if !isParam(part) {
			return ""
		}
	}

	def, _ := data["def"].(map[string]any)
	paths, _ := def["paths"].(map[string]any)
	pathdef, _ := paths[safeStr(mdesc["path"])].(map[string]any)
	for _, method := range sortedKeys(pathdef) {
		if _, ok := METHOD_CONSIDER_ORDER[strings.ToUpper(method)]; !ok {
			continue
		}
		mdef, _ := pathdef[method].(map[string]any)
		responses, _ := mdef["responses"].(map[string]any)
		if getResponseSchema(successResponse(responses)) != nil {
			return ""
		}
	}
	return "/" + strings.Join(parts[:nlits], "/")
}

// collectionNaming mirrors ts/src/guide/heuristic01.ts; collection is empty
// where the TS returns null, and record where it names no record.
func collectionNaming(data map[string]any, mdesc map[string]any, parts []string,
	recordowner map[string]string) (string, string) {
	collection := tagItemCollection(data, mdesc, parts)
	if collection == "" {
		return "", ""
	}

	work := data["work"].(map[string]any)
	cmp := safeStr(mdesc["MethodEntity"].(map[string]any)["cmp"])
	recordResources, _ := work["recordResources"].(map[string]bool)
	if recordResources[cmp] {
		record, ok := recordowner[collection]
		if !ok {
			record = recordowner[collection+"/"]
		}
		if record == "" {
			return "", ""
		}
		return collection, record
	}

	tagItems, _ := work["tagItems"].(map[string]map[string]map[string]bool)
	def, _ := data["def"].(map[string]any)
	if !tagCollides(def, tagItems[cmp]) {
		return "", ""
	}
	return collection, ""
}

// itemOfCollection mirrors ts/src/guide/heuristic01.ts: the entity of an item
// route its collection names, the reason recorded for it, and whether the name
// is already in its stored form.
func itemOfCollection(data map[string]any, mdesc map[string]any, parts []string) (string, string, bool) {
	work := data["work"].(map[string]any)
	collection, record := collectionNaming(data, mdesc, parts, work["recordowner"].(map[string]string))
	if collection == "" {
		return "", "", false
	}
	if record != "" {
		return record, "collection-record", false
	}

	cmp := safeStr(mdesc["MethodEntity"].(map[string]any)["cmp"])
	segment := LiteralName(collection[strings.LastIndex(collection, "/")+1:])
	tagged := cmp + "_" + segment
	names := []string{segment, tagged}
	var tagOwn func(path string) bool
	if segment == cmp {
		tagged = segment
		names = []string{segment}
		tagOwn = func(path string) bool { return tagNamesRoute(data, path, cmp) }
	}
	for _, name := range names {
		exempt := tagOwn
		if name != segment {
			exempt = nil
		}
		if !segmentHeld(work, name, collection, exempt) {
			return name, "collection-segment", false
		}
	}
	stored := EnsureMinEntityName(tagged, nil)
	i := 2
	for keyHeld(work, []string{fmt.Sprintf("%s%d", stored, i)}, collection, nil) {
		i++
	}
	return fmt.Sprintf("%s%d", stored, i), "collection-segment", true
}

// segmentHeld mirrors ts/src/guide/heuristic01.ts.
func segmentHeld(work map[string]any, name string, collection string, exempt func(path string) bool) bool {
	entmap := work["entmap"].(map[string]any)
	return keyHeld(work, []string{name, EnsureMinEntityName(name, nil),
		EnsureMinEntityName(name, entmap)}, collection, exempt)
}

// tagNamesRoute mirrors ts/src/guide/heuristic01.ts.
func tagNamesRoute(data map[string]any, path string, cmp string) bool {
	work := data["work"].(map[string]any)
	methods, _ := work["methods"].([]map[string]any)
	parts := pathParts(data, path)
	found := false
	for _, mdesc := range methods {
		if safeStr(mdesc["path"]) != path {
			continue
		}
		found = true
		ment, _ := mdesc["MethodEntity"].(map[string]any)
		if ment == nil || safeStr(ment["ref"]) != "tag" || safeStr(ment["cmp"]) != cmp ||
			tagItemCollection(data, mdesc, parts) != "" {
			return false
		}
	}
	return found
}

// keyHeld mirrors ts/src/guide/heuristic01.ts.
func keyHeld(work map[string]any, keys []string, collection string, exempt func(path string) bool) bool {
	entmap := work["entmap"].(map[string]any)
	claims, _ := work["claims"].(map[string]map[string]bool)
	held := func(path string) bool {
		return outsideCollection(path, collection) && (exempt == nil || !exempt(path))
	}
	for _, key := range keys {
		entdesc, _ := entmap[key].(map[string]any)
		entPaths, _ := entdesc["path"].(map[string]any)
		for path := range entPaths {
			if held(path) {
				return true
			}
		}
		for path := range claims[key] {
			if held(path) {
				return true
			}
		}
	}
	return false
}

// outsideCollection mirrors ts/src/guide/heuristic01.ts.
func outsideCollection(path string, collection string) bool {
	if !strings.HasPrefix(guidePath(path)+"/", collection+"/") {
		return true
	}
	lits := []string{}
	for _, part := range guideParts(path) {
		if isParam(part) {
			return "/"+strings.Join(lits, "/") != collection
		}
		if part != "" {
			lits = append(lits, part)
		}
	}
	return false
}

// tagCollides mirrors ts/src/guide/heuristic01.ts.
func tagCollides(def map[string]any, items map[string]map[string]bool) bool {
	paths, _ := def["paths"].(map[string]any)
	seen := map[string]bool{}
	reads := 0
	for collection, params := range items {
		for key := range params {
			if seen[key] {
				return true
			}
			seen[key] = true
		}
		if pathReads(paths[collection]) || pathReads(paths[collection+"/"]) {
			reads++
		}
	}
	return reads > 1
}

func pathReads(pathdef any) bool {
	pd, _ := pathdef.(map[string]any)
	for method, mdef := range pd {
		if strings.ToUpper(method) == "GET" && mdef != nil {
			return true
		}
	}
	return false
}

func isSchemaRef(ref string) bool {
	return ref != "" && ref != "tag"
}

// isOrigCmp checks if a name is an original component reference.
func isOrigCmp(data map[string]any, name string) bool {
	guide, _ := data["guide"].(map[string]any)
	if guide == nil {
		return false
	}
	metricsMap, _ := guide["metrics"].(map[string]any)
	if metricsMap == nil {
		return false
	}
	countMap, _ := metricsMap["count"].(map[string]any)
	if countMap == nil {
		return false
	}
	origcmprefs, _ := countMap["origcmprefs"].(map[string]int)
	if origcmprefs == nil {
		return false
	}
	_, ok := origcmprefs[name]
	return ok
}

// findPathsWithPrefixFromData counts paths with a given prefix using data map,
// which holds them in order, so that those with one beginning stand together.
func findPathsWithPrefixFromData(data map[string]any, pathStr string, strict bool) int {
	paths, held := data["orderedPaths"].([]string)
	if !held {
		def := data["def"].(map[string]any)
		defPaths, _ := def["paths"].(map[string]any)
		paths = orderedPaths(defPaths, false)
		data["orderedPaths"] = paths
	}
	return countPathsWithPrefix(paths, writtenPath(pathStr, false), strict)
}

// getPM extracts PathMatchResult from a ment map.
func getPM(ment map[string]any) *PathMatchResult {
	if ment == nil {
		return nil
	}
	pm, _ := ment["pm"].(*PathMatchResult)
	return pm
}

// getMatchElem gets an element from pm.Matches by index, supporting negative indices.
func getMatchElem(pm *PathMatchResult, idx int) string {
	if pm == nil || len(pm.Matches) == 0 {
		return ""
	}
	if idx < 0 {
		idx = len(pm.Matches) + idx
	}
	if idx < 0 || idx >= len(pm.Matches) {
		return ""
	}
	return pm.Matches[idx]
}

// Helper functions

func toInt(v any) int {
	switch val := v.(type) {
	case int:
		return val
	case float64:
		return int(val)
	case int64:
		return int(val)
	default:
		return 0
	}
}

func safeStr(v any) string {
	if v == nil {
		return ""
	}
	s, ok := v.(string)
	if !ok {
		return ""
	}
	return s
}

func safeStrDefault(v any, def string) string {
	s := safeStr(v)
	if s == "" {
		return def
	}
	return s
}

func safeFloat(v any) float64 {
	if v == nil {
		return 0
	}
	switch val := v.(type) {
	case float64:
		return val
	case int:
		return float64(val)
	default:
		return 0
	}
}

func safeBool(v any) bool {
	if v == nil {
		return false
	}
	b, ok := v.(bool)
	if !ok {
		return false
	}
	return b
}

func safeIntVal(v any) int {
	if v == nil {
		return 0
	}
	return toInt(v)
}

func safeStrSlice(v any) []string {
	if v == nil {
		return []string{}
	}
	if s, ok := v.([]string); ok {
		return s
	}
	return []string{}
}

func nilOrStr(v any) string {
	if v == nil {
		return ""
	}
	s, ok := v.(string)
	if !ok {
		return ""
	}
	return s
}
