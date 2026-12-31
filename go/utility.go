/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"encoding/json"
	"fmt"
	"golang.org/x/text/cases"
	"golang.org/x/text/language"
	"golang.org/x/text/unicode/norm"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	vs "github.com/voxgig/struct/go"
)

var (
	booleanNameRE = regexp.MustCompile(`^(is_|has_|can_|should_|allow_|enabled$|disabled$|active$|visible$|deleted$|verified$|public$|private$|locked$|archived$|blocked$)`)
	integerNameRE = regexp.MustCompile(`(_count$|_number$|^total_|^count_|^num_|^limit$|^page$|^offset$|^per_page$|^page_size$|^size$|^skip$)`)
	numberNameRE  = regexp.MustCompile(`^(latitude$|longitude$|lat$|lng$|lon$|price$|amount$|rate$|score$|weight$|height$|width$|depth$|radius$|distance$|duration$|percentage$|percent$)`)
	stringNameRE  = regexp.MustCompile(`^(url$|href$|link$|uri$|email$|name$|title$|description$|slug$|path$|label$|username$|password$|token$|key$)`)
	idNameRE      = regexp.MustCompile(`(_id$|^id$)`)
	fileExtRE     = regexp.MustCompile(`(?i)\.(php|json|txt|png|jpg|jpeg|gif|svg|xml|html|csv|yml|yaml|md)$`)
	// Trailing placeholders, dotted or fused, as in `pets.{format}` and
	// `notes{fileExtension}`.
	placeholderExtRE = regexp.MustCompile(`(\.?\{[^}]*\})+$`)
	nonAlphaNumRE    = regexp.MustCompile(`[^a-zA-Z_0-9]`)
	// RE2 has no lookahead, so the "not followed by a letter" half of the
	// TypeScript pattern is checked in deacronymPlural.
	acronymPluralRE = regexp.MustCompile(`([A-Z]{2,})s`)
)

func matchCase(source, target string) string {
	if target == "" {
		return target
	}
	if source == strings.ToLower(source) {
		return strings.ToLower(target)
	}
	if source == strings.ToUpper(source) {
		return strings.ToUpper(target)
	}
	if source[:1] == strings.ToUpper(source[:1]) {
		return strings.ToUpper(target[:1]) + strings.ToLower(target[1:])
	}
	return target
}

var irregularPlurals = map[string]string{
	"aircraft": "aircraft", "deer": "deer", "fish": "fish", "moose": "moose",
	"oxen": "ox", "sheep": "sheep",
	"analytics": "analytics", "analyses": "analysis", "appendices": "appendix",
	"avalanches": "avalanche", "axes": "axis", "bases": "base",
	"caches": "cache", "canoes": "canoe",
	"cases":    "case",
	"children": "child", "cliches": "cliche", "courses": "course", "creches": "creche",
	"crises": "crisis", "criteria": "criterion", "diagnoses": "diagnosis",
	"doses": "dose", "douches": "douche", "enterprises": "enterprise",
	"exercises": "exercise", "feet": "foot", "franchises": "franchise",
	"furnaces": "furnace",
	"geese":    "goose", "headaches": "headache", "horses": "horse", "hoses": "hose",
	"houses": "house", "indices": "index", "licenses": "license",
	"matrices": "matrix", "men": "man", "mice": "mouse", "moustaches": "moustache",
	"movies": "movie", "mustaches": "mustache", "niches": "niche", "noses": "nose",
	"notices": "notice", "nurses": "nurse", "oases": "oasis", "oboes": "oboe",
	"pastiches": "pastiche",
	"pauses":    "pause", "phases": "phase", "phrases": "phrase", "practices": "practice",
	"premises": "premise", "promises": "promise", "psyches": "psyche",
	"purchases": "purchase", "purses": "purse", "quizzes": "quiz",
	"releases": "release", "roses": "rose", "people": "person", "phenomena": "phenomenon",
	"series": "series", "shoes": "shoe", "sources": "source", "species": "species",
	"teeth":  "tooth",
	"theses": "thesis", "verses": "verse", "vertices": "vertex", "women": "woman",
	"yes":      "yes",
	"brownies": "brownie", "calories": "calorie", "climaxes": "climax", "cookies": "cookie",
	"faxes": "fax", "freebies": "freebie", "goalies": "goalie", "hoodies": "hoodie",
	"lenses": "lens", "newbies": "newbie", "pickaxes": "pickaxe", "rookies": "rookie",
	"selfies": "selfie", "smoothies": "smoothie", "syntaxes": "syntax", "taxes": "tax",
	"taxis": "taxi", "zombies": "zombie",
	"blouses": "blouse", "bruises": "bruise", "causes": "cause", "chases": "chase",
	"cheeses": "cheese", "clauses": "clause", "closes": "close", "collapses": "collapse",
	"corpses": "corpse", "cruises": "cruise", "curses": "curse", "decreases": "decrease",
	"diseases": "disease", "eclipses": "eclipse", "ellipses": "ellipse", "erases": "erase",
	"excuses": "excuse", "fuses": "fuse", "glimpses": "glimpse", "hearses": "hearse",
	"impasses": "impasse", "increases": "increase", "lapses": "lapse", "leases": "lease",
	"misuses": "misuse", "mongooses": "mongoose", "noises": "noise", "nooses": "noose",
	"paradises": "paradise", "porpoises": "porpoise", "poses": "pose", "posses": "posse",
	"pulses": "pulse", "purposes": "purpose", "raises": "raise", "reuses": "reuse",
	"spouses": "spouse", "surprises": "surprise", "synapses": "synapse",
	"tortoises": "tortoise", "treatises": "treatise",
	"apses": "apse", "cabooses": "caboose", "chaises": "chaise", "chemises": "chemise",
	"crevasses": "crevasse", "demises": "demise", "expertises": "expertise",
	"finesses": "finesse", "greases": "grease", "guises": "guise",
	"hypotenuses": "hypotenuse", "malaises": "malaise", "merchandises": "merchandise",
	"mousses": "mousse", "papooses": "papoose", "recluses": "recluse",
	"reprises": "reprise", "sunrises": "sunrise", "turquoises": "turquoise",
	"valises": "valise",
}

var irregularKeys = sortedByLenDesc(irregularPlurals)

// sSingulars mirrors ts/src/utility.ts: singular nouns that end in s, kept
// whole, as every -sis noun is.
var sSingulars = []string{"alias", "atlas", "axis", "bias", "canvas", "lens", "news"}

// wordPlurals mirrors ts/src/utility.ts: -se plurals that also end the plural
// of an -s noun (uses, statuses), so they match only as the last word of a name.
var wordPlurals = map[string]string{
	"abuses": "abuse", "creases": "crease", "muses": "muse", "ruses": "ruse",
	"uses": "use", "vases": "vase",
}

// The stems whose -ves plural comes from -fe (knives) or -f (wolves). The
// -fe stems match the whole word, since olives is not the plural of olife.
var fePluralStems = []string{"kni", "li", "wi"}
var fPluralStems = []string{
	"cal", "dwar", "el", "hal", "hoo", "lea", "loa", "scar", "shea", "thie",
	"whar", "wol",
}

func sortedByLenDesc(m map[string]string) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		if len(keys[i]) != len(keys[j]) {
			return len(keys[i]) > len(keys[j])
		}
		return keys[i] < keys[j]
	})
	return keys
}

var (
	customPlurals    = map[string]string{}
	customPluralKeys []string
)

func SetCustomPlurals(plurals any) {
	customPlurals = map[string]string{}
	if pm, ok := plurals.(map[string]any); ok {
		for k, v := range pm {
			s, ok := v.(string)
			if !ok || s == "" {
				continue
			}
			customPlurals[strings.ToLower(k)] = s
		}
	}
	customPluralKeys = sortedByLenDesc(customPlurals)
}

// ClearCustomPlurals drops the per-model overrides so a subsequent
// Generate in the same process starts clean.
func ClearCustomPlurals() {
	SetCustomPlurals(nil)
}

func Depluralize(word string) string {
	if word == "" {
		return word
	}

	lower := strings.ToLower(word)

	// Per-model custom plurals win over the built-in table and rules.
	if v, ok := customPlurals[lower]; ok {
		return matchCase(word, v)
	}
	for _, ending := range customPluralKeys {
		if strings.HasSuffix(lower, ending) {
			cut := len(word) - len(ending)
			return word[:cut] + matchCase(word[cut:], customPlurals[ending])
		}
	}

	if v, ok := irregularPlurals[lower]; ok {
		return matchCase(word, v)
	}
	at := len(lower)
	for at > 0 && 'a' <= lower[at-1] && lower[at-1] <= 'z' {
		at--
	}
	if v, ok := wordPlurals[lower[at:]]; ok {
		cut := len(word) - (len(lower) - at)
		return word[:cut] + matchCase(word[cut:], v)
	}
	for _, ending := range irregularKeys {
		if strings.HasSuffix(lower, ending) {
			cut := len(word) - len(ending)
			return word[:cut] + matchCase(word[cut:], irregularPlurals[ending])
		}
	}

	if strings.HasSuffix(lower, "sis") {
		return word
	}
	for _, ending := range sSingulars {
		if strings.HasSuffix(lower, ending) {
			return word
		}
	}

	// Rules for regular plurals (applied in order).

	if strings.HasSuffix(lower, "ies") && len(word) > 3 {
		dropped := word[len(word)-3:]
		y := "y"
		if dropped == strings.ToUpper(dropped) {
			y = "Y"
		}
		result := word[:len(word)-3] + y
		if len(result) > 2 {
			return result
		}
	}

	// -ves -> -f or -fe only for the words that take it (wolves -> wolf,
	// knives -> knife); every other -ves plural drops the -s alone
	// (objectives -> objective).
	if strings.HasSuffix(lower, "ves") {
		stem := word[:len(word)-3]
		lstem := strings.ToLower(stem)
		dropped := word[len(word)-3:]
		isUpper := dropped == strings.ToUpper(dropped)
		if slices.Contains(fePluralStems, lstem) {
			if isUpper {
				return stem + "FE"
			}
			return stem + "fe"
		}
		for _, fstem := range fPluralStems {
			if strings.HasSuffix(lstem, fstem) {
				if isUpper {
					return stem + "F"
				}
				return stem + "f"
			}
		}
		return word[:len(word)-1]
	}

	// -oes -> -o (potatoes -> potato)
	if strings.HasSuffix(lower, "oes") {
		return word[:len(word)-2]
	}

	// -nses -> drop only the final -s (responses -> response)
	if strings.HasSuffix(lower, "nses") {
		return word[:len(word)-1]
	}

	// -zzes -> drop -es (buzzes -> buzz); -zes -> drop -s (prizes -> prize).
	// The -zes singular keeps its trailing -e far more often than not, so
	// only the doubled-z stem strips the full -es.
	if strings.HasSuffix(lower, "zzes") {
		return word[:len(word)-2]
	}
	if strings.HasSuffix(lower, "zes") {
		return word[:len(word)-1]
	}

	// -ses, -xes, -shes, -ches -> remove -es (boxes -> box)
	if strings.HasSuffix(lower, "ses") || strings.HasSuffix(lower, "xes") ||
		strings.HasSuffix(lower, "shes") || strings.HasSuffix(lower, "ches") {
		return word[:len(word)-2]
	}

	// A trailing s after a digit is part of a numeronym (k8s), not a plural,
	// and a vowelless last word ending in s is an initialism (sms).
	if strings.HasSuffix(lower, "s") && !strings.HasSuffix(lower, "ss") &&
		!strings.HasSuffix(lower, "us") && !numeronymRE.MatchString(lower) &&
		!initialismRE.MatchString(lower) && len(word) > 3 {
		return word[:len(word)-1]
	}

	return word
}

var initialismRE = regexp.MustCompile(`(^|[^a-z])[b-df-hj-np-tv-z]{2}s$`)

var (
	consonantYRE = regexp.MustCompile(`[^aeiou]y$`)
	fSuffixRE    = regexp.MustCompile(`fe?$`)
	sibilantRE   = regexp.MustCompile(`(s|x|z|ch|sh)$`)
)

// oesNouns mirrors ts/src/utility.ts: nouns in -o whose plural takes -es.
var oesNouns = []string{"echo", "embargo", "hero", "potato", "tomato", "torpedo", "veto"}

// Pluralize mirrors ts/src/utility.ts: the plural of a snake name's last word
// that Depluralize reads back as the name.
func Pluralize(word string) string {
	if word == "" {
		return word
	}

	cut := strings.LastIndex(word, "_") + 1
	last := word[cut:]
	lower := strings.ToLower(last)

	plurals := append(pluralsOf(customPlurals, lower), pluralsOf(irregularPlurals, lower)...)
	if consonantYRE.MatchString(lower) {
		plurals = append(plurals, lower[:len(lower)-1]+"ies")
	}
	if fSuffixRE.MatchString(lower) {
		plurals = append(plurals, fSuffixRE.ReplaceAllString(lower, "ves"))
	}
	if sibilantRE.MatchString(lower) || slices.Contains(oesNouns, lower) {
		plurals = append(plurals, lower+"es")
	}
	plurals = append(plurals, lower+"s")

	for i, plural := range plurals {
		plurals[i] = word[:cut] + matchCase(last, plural)
		if Depluralize(plurals[i]) == word {
			return plurals[i]
		}
	}
	return plurals[len(plurals)-1]
}

func pluralsOf(plurals map[string]string, singular string) []string {
	out := []string{}
	for plural, single := range plurals {
		if strings.ToLower(single) == singular {
			out = append(out, plural)
		}
	}
	sort.Strings(out)
	return out
}

// Transliterate removes diacritics from a string.
func Transliterate(s string) string {
	result := norm.NFD.String(s)
	var b strings.Builder
	for _, r := range result {
		if !unicode.Is(unicode.Mn, r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func partify(s string) []string {
	if s == "" {
		return nil
	}

	var collapsed strings.Builder
	collapsed.Grow(len(s))
	for i := 0; i < len(s); {
		if !isUpperASCII(s[i]) {
			collapsed.WriteByte(s[i])
			i++
			continue
		}
		run := i
		for run < len(s) && isUpperASCII(s[run]) {
			run++
		}
		n := run - i
		// A lowercase letter directly after the run claims the run's last letter.
		eff := n
		if run < len(s) && s[run] >= 'a' && s[run] <= 'z' {
			eff = n - 1
		}
		if eff >= 2 {
			collapsed.WriteByte(s[i])
			for j := i + 1; j < i+eff; j++ {
				collapsed.WriteByte(s[j] + ('a' - 'A'))
			}
			collapsed.WriteString(s[i+eff : run])
		} else {
			collapsed.WriteString(s[i:run])
		}
		i = run
	}
	src := collapsed.String()

	// Step 2: split on -/_/space (delimiter consumed) and at capital letters
	// (the capital is captured, so it becomes its own single-char segment).
	var raw []string
	cur := []byte{}
	flush := func() {
		if len(cur) > 0 {
			raw = append(raw, string(cur))
			cur = cur[:0]
		}
	}
	for i := 0; i < len(src); i++ {
		c := src[i]
		switch {
		case c == '-' || c == '_' || c == ' ':
			flush()
		case isUpperASCII(c):
			flush()
			raw = append(raw, string(c))
		default:
			cur = append(cur, c)
		}
	}
	flush()

	// Step 3: re-attach a captured single UPPERCASE letter to the lowercase
	// tail that follows it. The uppercase guard matters: without it a lone
	// lowercase segment between separators ("a" in "yes-as-a-service", or any
	// digit in "1_2_3") would also be glued to the next part.
	out := make([]string, 0, len(raw))
	for _, p := range raw {
		if p == "" {
			continue
		}
		if len(out) > 0 {
			prev := out[len(out)-1]
			if len(prev) == 1 && isUpperASCII(prev[0]) && !isUpperASCII(p[0]) {
				out[len(out)-1] = prev + p
				continue
			}
		}
		out = append(out, p)
	}
	return out
}

func isUpperASCII(c byte) bool { return c >= 'A' && c <= 'Z' }

func HumanTitle(name string) string {
	words := strings.Split(Snakify(name), "_")
	out := make([]string, 0, len(words))
	for _, word := range words {
		if word != "" {
			runes := []rune(word)
			out = append(out, strings.ToUpper(string(runes[0]))+string(runes[1:]))
		}
	}
	return strings.Join(out, " ")
}

// Snakify converts a string to snake_case using jostraca-compatible partify.
func Snakify(s string) string {
	parts := partify(s)
	for i, p := range parts {
		parts[i] = strings.ToLower(p)
	}
	return strings.Join(parts, "_")
}

// jsUpper reproduces JavaScript's String.prototype.toUpperCase: locale-
// independent FULL Unicode case mapping, so "ß" → "SS" and "ﬁ" → "FI".
// Go's strings.ToUpper is simple (1:1) mapping and leaves those unchanged.
// Only used where output must match TS character-for-character.
var jsUpperCaser = cases.Upper(language.Und)

func jsUpper(s string) string { return jsUpperCaser.String(s) }

var jsLowerCaser = cases.Lower(language.Und)

// jsLowerFirst is jostraca's lcf: JavaScript's toLowerCase on the first code
// point alone.
func jsLowerFirst(s string) string {
	r, size := utf8.DecodeRuneInString(s)
	if size == 0 {
		return s
	}
	return jsLowerCaser.String(string(r)) + s[size:]
}

func Camelify(s string) string {
	parts := partify(s)
	var result strings.Builder
	for _, part := range parts {
		if part == "" {
			continue
		}
		r, size := utf8.DecodeRuneInString(part)
		if r > 0xFFFF {
			result.WriteString(part)
			continue
		}
		result.WriteString(jsUpper(string(r)))
		result.WriteString(part[size:])
	}
	return result.String()
}

// Kebabify converts a string to kebab-case, stripping leading/trailing separators.
func Kebabify(s string) string {
	out := Snakify(s)
	out = strings.ReplaceAll(out, "_", "-")
	// Collapse multiple hyphens and strip leading/trailing
	out = multiHyphenRE.ReplaceAllString(out, "-")
	out = strings.Trim(out, "-")
	return out
}

// Canonize normalizes a name to canonical snake_case singular form.
// deacronymPlural lowercases a trailing plural into the acronym before it,
// so Snakify does not split the word letter by letter. See
// docs/design/derived-names.md
func deacronymPlural(s string) string {
	locs := acronymPluralRE.FindAllStringSubmatchIndex(s, -1)
	if nil == locs {
		return s
	}
	var b strings.Builder
	last := 0
	for _, m := range locs {
		if m[1] < len(s) {
			c := s[m[1]]
			if ('a' <= c && c <= 'z') || ('A' <= c && c <= 'Z') {
				continue
			}
		}
		run := s[m[2]:m[3]]
		b.WriteString(s[last:m[0]])
		b.WriteString(run[:1] + strings.ToLower(run[1:]) + "s")
		last = m[1]
	}
	b.WriteString(s[last:])
	return b.String()
}

func Canonize(s string) string {
	if s == "" {
		return ""
	}
	out := Transliterate(s)
	out = fileExtRE.ReplaceAllString(out, "")
	out = placeholderExtRE.ReplaceAllString(out, "")
	out = deacronymPlural(out)
	out = Snakify(out)
	out = Depluralize(out)
	out = nonAlphaNumRE.ReplaceAllString(out, "")
	return out
}

func CanonizeField(s string) string {
	if s == "" {
		return ""
	}
	out := Transliterate(s)
	out = nonAlphaNumRE.ReplaceAllString(out, "")
	return out
}

// fieldName mirrors ts/src/utility.ts: field names are WIRE identifiers, so
// the entity-name canonizer, which renames modelType to model_type, is wrong.
func fieldName(prop string) string {
	return CanonizeField(NormalizeFieldName(prop))
}

func StripSchemaNamespace(name string) string {
	if name == "" || !strings.Contains(name, ".") {
		return name
	}
	segs := strings.Split(name, ".")
	for i := len(segs) - 1; i >= 0; i-- {
		seg := segs[i]
		if len(seg) >= 3 && !versionSegRE.MatchString(seg) {
			return seg
		}
	}
	return name
}

var versionSegRE = regexp.MustCompile(`^[vV]?\d+$`)

func CanonizeCmpName(orig string) string {
	return Canonize(stripToolAffixes(StripSchemaNamespace(orig)))
}

// SameName mirrors sameName in ts/src/utility.ts.
func SameName(a, b string) bool {
	same := func(x, y string) bool {
		return x == y || (2 < min(len(utf16.Encode([]rune(x))), len(utf16.Encode([]rune(y)))) &&
			(strings.HasPrefix(x, y) || strings.HasPrefix(y, x)))
	}
	within := func(inner, outer []string) bool {
		for i := 0; i+len(inner) <= len(outer); i++ {
			match := true
			for j, word := range inner {
				if !same(word, outer[i+j]) {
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
	as := strings.Split(a, "_")
	bs := strings.Split(b, "_")
	return within(as, bs) || within(bs, as)
}

// NearMissAlternative is a name a route's evidence gives in place of its entity.
type NearMissAlternative struct {
	Name    string   `json:"name"`
	Sources []string `json:"sources"`
}

// NearMissResult mirrors the NearMiss type in ts/src/utility.ts.
type NearMissResult struct {
	Margin       int                   `json:"margin"`
	Support      []string              `json:"support"`
	Alternatives []NearMissAlternative `json:"alternatives"`
}

// NearMissEntry is one route of the near-miss report.
type NearMissEntry struct {
	Route  string `json:"route"`
	Entity string `json:"entity"`
	NearMissResult
}

// NearMiss mirrors nearMiss in ts/src/utility.ts.
func NearMiss(entity string, evidence [][2]string, actions []string) *NearMissResult {
	named := [][2]string{}
	for _, ev := range evidence {
		if ev[1] != "" {
			named = append(named, ev)
		}
	}
	sources := func(name string) []string {
		out := []string{}
		for _, ev := range named {
			if SameName(ev[1], name) {
				out = append(out, ev[0])
			}
		}
		return out
	}
	names := []string{}
	seen := map[string]bool{}
	for _, ev := range named {
		if ev[0] == "tag" || seen[ev[1]] {
			continue
		}
		seen[ev[1]] = true
		if SameName(ev[1], entity) {
			continue
		}
		taken := false
		for _, action := range actions {
			if SameName(ev[1], action) {
				taken = true
				break
			}
		}
		if !taken {
			names = append(names, ev[1])
		}
	}
	if len(names) == 0 {
		return nil
	}
	support := sources(entity)
	alternatives := []NearMissAlternative{}
	for _, name := range names {
		own := []string{}
		for _, src := range sources(name) {
			if !slices.Contains(support, src) {
				own = append(own, src)
			}
		}
		if 0 < len(own) {
			alternatives = append(alternatives, NearMissAlternative{Name: name, Sources: own})
		}
	}
	if len(alternatives) == 0 {
		return nil
	}
	sort.SliceStable(alternatives, func(i, j int) bool {
		if len(alternatives[i].Sources) != len(alternatives[j].Sources) {
			return len(alternatives[i].Sources) > len(alternatives[j].Sources)
		}
		return lessUTF16(alternatives[i].Name, alternatives[j].Name)
	})
	return &NearMissResult{
		Margin:       len(support) - len(alternatives[0].Sources),
		Support:      support,
		Alternatives: alternatives,
	}
}

var nearMissHeader = []string{
	"# Routes whose own evidence names something other than the entity the guide",
	"# gave them, closest first. Columns: margin, route, entity (its sources),",
	"# alternatives (their sources). The margin is the sources behind the entity",
	"# less those behind only the strongest alternative.",
}

// NearMissText mirrors nearMissText in ts/src/utility.ts.
func NearMissText(entries []NearMissEntry) string {
	named := func(name string, sources []string) string {
		if len(sources) == 0 {
			return name
		}
		return name + " (" + strings.Join(sources, ", ") + ")"
	}
	lines := append([]string{}, nearMissHeader...)
	for _, entry := range entries {
		alts := []string{}
		for _, alt := range entry.Alternatives {
			alts = append(alts, named(alt.Name, alt.Sources))
		}
		lines = append(lines, strings.Join([]string{
			strconv.Itoa(entry.Margin),
			entry.Route,
			named(entry.Entity, entry.Support),
			strings.Join(alts, "; "),
		}, "\t"))
	}
	return strings.Join(append(lines, ""), "\n")
}

var toolSuffixRE = regexp.MustCompile(`^(.*[a-z0-9])(Output|Input)$`)

// stripToolAffixes mirrors ts/src/utility.ts: a generator's module path before
// the last double underscore, and its Output or Input, are no part of a name.
func stripToolAffixes(name string) string {
	bare := name
	if at := strings.LastIndex(name, "__"); 0 < at && at+2 < len(name) {
		bare = name[at+2:]
	}
	if m := toolSuffixRE.FindStringSubmatch(bare); m != nil {
		return m[1]
	}
	return bare
}

// resplitFromCmp mirrors ts/src/utility.ts: a name with no word boundaries
// borrows the component's, only where the component's leading segments
// rejoin to exactly that name, so the letters can never change.
func resplitFromCmp(entname string, cmp string, why *[]string) string {
	return resplitFromCmpIn(entname, cmp, why, nil)
}

// resplitFromCmpIn mirrors resplitFromCmp in ts/src/utility.ts with the
// definition's word breaks, read when the component gives none.
func resplitFromCmpIn(entname string, cmp string, why *[]string, breaks map[string]string) string {
	if entname == "" || strings.Contains(entname, "_") {
		return entname
	}
	if cmp != "" && strings.Contains(cmp, "_") {
		seg := strings.Split(cmp, "_")
		acc := ""
		for i := 0; i < len(seg) && len(acc) < len(entname); i++ {
			acc += seg[i]
			if acc == entname {
				split := strings.Join(seg[:i+1], "_")
				*why = append(*why, "resplit-from-cmp="+split)
				return split
			}
		}
	}
	if split, ok := breaks[entname]; ok {
		*why = append(*why, "word-break="+split)
		return split
	}
	return entname
}

// WordBreaks mirrors wordBreaks in ts/src/utility.ts.
func WordBreaks(def map[string]any) map[string]string {
	names := []string{}
	if tags, ok := def["tags"].([]any); ok {
		for _, tag := range tags {
			tm, _ := tag.(map[string]any)
			name, _ := tm["name"].(string)
			names = append(names, Canonize(name))
		}
	}
	paths, _ := def["paths"].(map[string]any)
	for _, p := range sortedKeys(paths) {
		pathdef, _ := paths[p].(map[string]any)
		for _, m := range sortedKeys(pathdef) {
			opdef, ok := pathdef[m].(map[string]any)
			if !ok {
				continue
			}
			if tags, ok := opdef["tags"].([]any); ok {
				for _, tag := range tags {
					names = append(names, Canonize(fmt.Sprint(tag)))
				}
			}
			if opid, ok := opdef["operationId"].(string); ok {
				names = append(names, Canonize(opid))
			}
		}
	}
	for _, name := range sortedKeys(schemasOf(def)) {
		names = append(names, CanonizeCmpName(name))
	}
	found := map[string][]string{}
	for _, name := range names {
		words := []string{}
		for _, word := range strings.Split(name, "_") {
			if word != "" {
				words = append(words, word)
			}
		}
		for i := 0; i < len(words); i++ {
			for j := i + 2; j <= len(words); j++ {
				run := append(append([]string{}, words[i:j-1]...), Depluralize(words[j-1]))
				key := strings.Join(run, "")
				found[key] = append(found[key], strings.Join(run, "_"))
			}
		}
	}
	breaks := map[string]string{}
	for key, splits := range found {
		sorted := append([]string{}, splits...)
		sort.Strings(sorted)
		breaks[key] = sorted[0]
	}
	return breaks
}

// schemasOf is a definition's component schemas, OpenAPI 3 or Swagger 2.
func schemasOf(def map[string]any) map[string]any {
	if components, ok := def["components"].(map[string]any); ok {
		if schemas, ok := components["schemas"].(map[string]any); ok {
			return schemas
		}
	}
	definitions, _ := def["definitions"].(map[string]any)
	return definitions
}

// CmpNamespace mirrors cmpNamespace in ts/src/utility.ts, "" for none.
func CmpNamespace(def map[string]any) string {
	names := [][]string{}
	for _, name := range sortedKeys(schemasOf(def)) {
		words := []string{}
		for _, word := range strings.Split(CanonizeCmpName(name), "_") {
			if word != "" {
				words = append(words, word)
			}
		}
		names = append(names, words)
	}
	run := []string{}
	shared := 0
	for {
		at := len(run)
		tally := map[string]int{}
		for _, words := range names {
			if at+1 < len(words) {
				holds := true
				for i, word := range run {
					if words[i] != word {
						holds = false
						break
					}
				}
				if holds {
					tally[words[at]]++
				}
			}
		}
		next := ""
		keys := make([]string, 0, len(tally))
		for word := range tally {
			keys = append(keys, word)
		}
		sort.Strings(keys)
		for _, word := range keys {
			if (at == 0 && len(names) < 2*tally[word]) || (at != 0 && shared == tally[word]) {
				next = word
				break
			}
		}
		if next == "" {
			break
		}
		run = append(run, next)
		shared = tally[next]
	}
	joined := strings.Join(run, "_")
	if shared < 2 {
		return ""
	}
	for _, word := range run {
		if wrapperWords[word] {
			return ""
		}
	}
	for _, words := range names {
		if strings.Join(words, "_") == joined {
			return ""
		}
	}
	held := make([]string, len(run))
	for i, word := range run {
		held[i] = Depluralize(word)
	}
	paths, _ := def["paths"].(map[string]any)
	for _, p := range sortedKeys(paths) {
		for _, part := range guideParts(p) {
			if isParam(part) {
				continue
			}
			words := strings.Split(LiteralName(part), "_")
			for i := range words {
				words[i] = Depluralize(words[i])
			}
			for i := 0; i+len(held) <= len(words); i++ {
				match := true
				for j, word := range held {
					if words[i+j] != word {
						match = false
						break
					}
				}
				if match {
					return ""
				}
			}
		}
	}
	return joined
}

// StripNamespace mirrors stripNamespace in ts/src/utility.ts.
func StripNamespace(name string, namespace string) string {
	if namespace == "" || !strings.HasPrefix(name, namespace+"_") {
		return name
	}
	rest := name[len(namespace)+1:]
	if len(strings.ReplaceAll(rest, "_", "")) < 3 {
		return name
	}
	return rest
}

// FoldName mirrors foldName in ts/src/utility.ts.
func FoldName(name string) string {
	return jsLowerCaser.String(Camelify(name))
}

// formatExtensions are the formats a route segment may name beside its
// resource, or alone.
var formatExtensions = map[string]bool{
	"json": true, "xml": true, "csv": true, "tsv": true, "yaml": true, "yml": true,
	"txt": true, "html": true, "htm": true, "rss": true, "atom": true, "jsonl": true,
	"ndjson": true, "geojson": true,
}

var heldSegmentRE = regexp.MustCompile(`^(\{[^}]+\})\.(?:[A-Za-z0-9]+|\{[^}]+\})$`)
var namedSegmentRE = regexp.MustCompile(`^([^{}.]+)\.([A-Za-z0-9]+|\{[^}]+\})$`)

// guideSegment mirrors ts/src/utility.ts: a route segment as the guide
// classifies and names it, ${id} read as {id}, what precedes its first dot,
// and false for a format alone or a segment opening with a dot, which name
// nothing.
func guideSegment(seg string) (string, bool) {
	seg = strings.ReplaceAll(seg, "${", "{")
	dot := dotOutsidePlaceholder(seg)
	if dot == 0 {
		return "", false
	}
	if 0 < dot {
		return seg[:dot], true
	}
	if formatExtensions[strings.ToLower(seg)] {
		return "", false
	}
	return seg, true
}

// dotOutsidePlaceholder mirrors ts/src/utility.ts.
func dotOutsidePlaceholder(seg string) int {
	depth := 0
	for i := 0; i < len(seg); i++ {
		switch seg[i] {
		case '{':
			depth++
		case '}':
			depth--
		case '.':
			if depth == 0 {
				return i
			}
		}
	}
	return -1
}

// selectorSegment mirrors ts/src/utility.ts: a format or a dotted placeholder
// dropped, but a dotted name kept whole, so it tells routes apart.
func selectorSegment(seg string) (string, bool) {
	seg = strings.ReplaceAll(seg, "${", "{")
	if m := heldSegmentRE.FindStringSubmatch(seg); m != nil {
		return m[1], true
	}
	if m := namedSegmentRE.FindStringSubmatch(seg); m != nil &&
		(strings.HasPrefix(m[2], "{") || formatExtensions[strings.ToLower(m[2])]) {
		return m[1], true
	}
	if formatExtensions[strings.ToLower(seg)] {
		return "", false
	}
	return seg, true
}

var routeTailRE = regexp.MustCompile(`[?#].*$`)

// pathFormats mirrors ts/src/utility.ts: the formats a route names, which its
// selector leaves out.
func pathFormats(path string) []string {
	formats := []string{}
	for _, seg := range strings.Split(strings.ReplaceAll(routeTailRE.ReplaceAllString(path, ""), "${", "{"), "/") {
		kept, _ := selectorSegment(seg)
		if format := strings.TrimPrefix(seg[len(kept):], "."); format != "" && !isParam(format) {
			formats = append(formats, strings.ToLower(format))
		}
	}
	return formats
}

// guideParts mirrors ts/src/utility.ts: the query string and a fragment are
// cut away, and a route that is all fragment, or of formats alone, keeps them.
func guideParts(path string) []string {
	return segmentParts(path, guideSegment)
}

// selectorParts mirrors ts/src/utility.ts.
func selectorParts(path string) []string {
	return segmentParts(path, selectorSegment)
}

func selectorPath(path string) string {
	return "/" + strings.Join(selectorParts(path), "/")
}

func segmentParts(path string, segment func(string) (string, bool)) []string {
	parts := splitAndFilter(queryStringRE.ReplaceAllString(fragmentRE.ReplaceAllString(path, ""), ""), "/")
	if len(parts) == 0 {
		parts = splitAndFilter(queryStringRE.ReplaceAllString(path, ""), "/")
	}
	kept := []string{}
	for _, part := range parts {
		if seg, ok := segment(part); ok {
			kept = append(kept, seg)
		}
	}
	if len(kept) == 0 {
		return parts
	}
	return kept
}

func guidePath(path string) string {
	return "/" + strings.Join(guideParts(path), "/")
}

// prototypeNames are the names Object.prototype owns in TypeScript: aontu cannot
// unify a spread with one as a key, so no entity is given one.
var prototypeNames = map[string]bool{
	"constructor": true, "__defineGetter__": true, "__defineSetter__": true,
	"hasOwnProperty": true, "__lookupGetter__": true, "__lookupSetter__": true,
	"isPrototypeOf": true, "propertyIsEnumerable": true, "toString": true,
	"valueOf": true, "__proto__": true, "toLocaleString": true,
}

func GuardPrototypeName(s string) string {
	if prototypeNames[s] {
		return s + "_item"
	}
	return s
}

var firstLetterRE = regexp.MustCompile(`[a-zA-Z]`)

func PrefixLeadingDigit(s string) string {
	if s == "" || s[0] < '0' || s[0] > '9' {
		return s
	}
	letter := firstLetterRE.FindString(s)
	if letter != "" && letter[0] >= 'A' && letter[0] <= 'Z' {
		return "N" + s
	}
	return "n" + s
}

// SanitizeSlug sanitizes a raw slug into a clean kebab-case string.
func SanitizeSlug(s string) string {
	if s == "" {
		return "unknown"
	}
	out := Transliterate(s)
	out = strings.ReplaceAll(out, "_", "-")
	out = strings.ReplaceAll(out, ".", "-")
	nonAlpha := regexp.MustCompile(`[^a-zA-Z0-9-]`)
	out = nonAlpha.ReplaceAllString(out, "")
	multiHyphen := regexp.MustCompile(`-+`)
	out = multiHyphen.ReplaceAllString(out, "-")
	out = strings.Trim(out, "-")

	raw := strings.Split(out, "-")
	var parts []string
	digitRE := regexp.MustCompile(`^\d+$`)
	for _, p := range raw {
		if p == "" {
			continue
		}
		if digitRE.MatchString(p) && len(parts) > 0 {
			parts[len(parts)-1] += p
		} else {
			parts = append(parts, p)
		}
	}
	out = strings.Join(parts, "-")

	if out == "" {
		return "unknown"
	}
	return PrefixLeadingDigit(out)
}

// SlugToPascalCase converts a raw slug to PascalCase.
func SlugToPascalCase(s string) string {
	slug := SanitizeSlug(s)
	if slug == "unknown" {
		return "Unknown"
	}
	parts := strings.Split(slug, "-")
	var result strings.Builder
	for _, p := range parts {
		if p != "" {
			result.WriteString(strings.ToUpper(p[:1]) + p[1:])
		}
	}
	return result.String()
}

// validCanon is the runtime canonical map, private so public-API use cannot
// alter Validator behavior (parity with TS, where the exported const binding
// is not replaceable — a Go exported var or shared map reference would be).
var validCanon = map[string]string{
	"string": "`$STRING`", "file": "`$STRING`", "number": "`$NUMBER`", "integer": "`$INTEGER`",
	"boolean": "`$BOOLEAN`", "null": "`$NULL`", "array": "`$ARRAY`",
	"object": "`$OBJECT`", "any": "`$ANY`",
}

func ValidCanon() map[string]string {
	out := make(map[string]string, len(validCanon))
	for k, v := range validCanon {
		out[k] = v
	}
	return out
}

const CanonOne = "`$ONE`"

// declaredType lowers and trims a type name as JavaScript does, so a name
// compares alike in both ports.
func declaredType(s string) string {
	return jsTrim(jsLowerCaser.String(s))
}

// isFileType reports Swagger 2's file, a binary string in OpenAPI 3.
func isFileType(t any) bool {
	s, ok := t.(string)
	return ok && declaredType(s) == "file"
}

func Validator(torig any) any {
	switch v := torig.(type) {
	case string:
		if canon, ok := validCanon[declaredType(v)]; ok {
			return canon
		}
		return "`$ANY`"
	case []any:
		members := make([]any, 0, len(v))
		for _, t := range v {
			members = append(members, Validator(t))
		}
		return []any{CanonOne, members}
	case []string:
		members := make([]any, 0, len(v))
		for _, t := range v {
			members = append(members, Validator(t))
		}
		return []any{CanonOne, members}
	default:
		return "`$ANY`"
	}
}

func ValidatorString(torig any) string {
	if s, ok := Validator(torig).(string); ok {
		return s
	}
	return CanonOne
}

// nonNullType is the type a field holds when it is not null: the type itself,
// or the one member of a union beside `$NULL`. Any other union has none.
func nonNullType(t any) (string, bool) {
	if s, ok := t.(string); ok {
		return s, true
	}
	union, _ := t.([]any)
	if len(union) < 2 || union[0] != CanonOne {
		return "", false
	}
	members, ok := union[1].([]any)
	if !ok {
		return "", false
	}
	var own any
	count := 0
	for _, member := range members {
		if member != validCanon["null"] {
			own = member
			count++
		}
	}
	s, ok := own.(string)
	return s, ok && 1 == count
}

func InferFieldType(name string, specType any) any {
	// A nullable type is inferred by its other member, and keeps its null.
	if own, ok := nonNullType(specType); ok {
		if union, isUnion := specType.([]any); isUnion {
			inferred := InferFieldType(name, own)
			if inferred == own {
				return specType
			}
			members := []any{}
			for _, member := range union[1].([]any) {
				if member == own {
					member = inferred
				}
				members = append(members, member)
			}
			return []any{union[0], members}
		}
	}

	if specType == "`$ANY`" {
		if booleanNameRE.MatchString(name) {
			return "`$BOOLEAN`"
		}
		if idNameRE.MatchString(name) {
			return "`$STRING`"
		}
		if integerNameRE.MatchString(name) {
			return "`$INTEGER`"
		}
		if numberNameRE.MatchString(name) {
			return "`$NUMBER`"
		}
		if stringNameRE.MatchString(name) {
			return "`$STRING`"
		}
	} else if specType == "`$STRING`" {
		if booleanNameRE.MatchString(name) {
			return "`$BOOLEAN`"
		}
	}
	return specType
}

// InferFieldTypeString is InferFieldType for a caller holding one token.
func InferFieldTypeString(name string, specType string) string {
	if s, ok := InferFieldType(name, specType).(string); ok {
		return s
	}
	return specType
}

// NormalizeFieldName normalizes a field name.
func NormalizeFieldName(s string) string {
	if s == "" {
		return ""
	}
	out := strings.ReplaceAll(s, "[]", "")
	out = bracketRE.ReplaceAllString(out, "_")
	out = underscoreRE.ReplaceAllString(out, "_")
	out = strings.Trim(out, "_")
	return out
}

// Package-level: NormalizeFieldName runs once per field of every entity, so
// compiling these per call showed up in the profile.
var (
	bracketRE     = regexp.MustCompile(`[\[\].]+`)
	underscoreRE  = regexp.MustCompile(`_+`)
	multiHyphenRE = regexp.MustCompile(`-+`)
)

func CanonizeParam(name string) string {
	return Depluralize(Snakify(NormalizeFieldName(name)))
}

// A guide may key a rename by the definition's spelling, its normalized form
// or its canonical form.
func RenameTarget(wire string, renames map[string]any) (string, bool) {
	for _, key := range []string{wire, NormalizeFieldName(wire), CanonizeParam(wire)} {
		if target, ok := renames[key].(string); ok && target != "" {
			return target, true
		}
	}
	return "", false
}

func ParamName(wire string, renames map[string]any) string {
	if target, ok := RenameTarget(wire, renames); ok {
		return target
	}
	return CanonizeParam(wire)
}

// reCmpVersion splits a trailing _v<N> off a canonized component name.
var reCmpVersion = regexp.MustCompile(`^(.*)_v(\d+)$`)

func guideActive(node any) bool {
	m, ok := node.(map[string]any)
	if !ok {
		return true
	}
	if v, has := m["active"]; has {
		if b, isBool := v.(bool); isBool {
			return b
		}
	}
	return true
}

var guideOpNames = []string{"load", "list", "create", "update", "remove", "patch"}

// guideOpName mirrors ts/src/utility.ts: the operation a guide path's op entry
// is, its key, else the one it names.
func guideOpName(key string, gop any) string {
	m, _ := gop.(map[string]any)
	if name, ok := m["op"].(string); ok && !slices.Contains(guideOpNames, key) {
		return name
	}
	return key
}

// opsNamed mirrors ts/src/utility.ts: the op entries of a guide path that are
// one of the operations, in their order.
func opsNamed(gpath map[string]any, opnames ...string) []map[string]any {
	gops, _ := gpath["op"].(map[string]any)
	out := []map[string]any{}
	for _, opname := range opnames {
		if gop, ok := gops[opname].(map[string]any); ok {
			out = append(out, gop)
		}
		for _, key := range sortedKeys(gops) {
			gop, ok := gops[key].(map[string]any)
			if ok && key != opname && guideOpName(key, gop) == opname {
				out = append(out, gop)
			}
		}
	}
	return out
}

// activeActions mirrors ts/src/utility.ts: the entries of a guide path's
// action map that are switched on.
func activeActions(actions any) map[string]any {
	all, _ := actions.(map[string]any)
	out := map[string]any{}
	for name, action := range all {
		if guideActive(action) {
			out[name] = action
		}
	}
	return out
}

var authTokenFields = []string{
	"access_token", "accessToken", "access-token",
	"id_token", "idToken",
	"token", "jwt",
}

var authCredentialFields = []string{
	"refresh_token", "refreshToken", "refresh-token",
	"client_secret", "clientSecret",
	"assertion", "grant_type", "grantType",
	"api_key", "apiKey", "apikey",
	"password", "code",
}

// authExchangeOp mirrors authExchangeOp in ts/src/utility.ts: nil, or the
// response token field and the request credential field (nil when unknown).
func authExchangeOp(op map[string]any, specSecured bool) map[string]any {
	if !specSecured {
		return nil
	}

	if security, ok := op["security"].([]any); !ok || 0 != len(security) {
		return nil
	}

	if method, _ := op["method"].(string); "POST" != strings.ToUpper(method) {
		return nil
	}

	response := firstFieldMatch(schemaProps(successResponseSchema(op["responses"])), authTokenFields)
	if "" == response {
		return nil
	}

	var request any
	if found := firstFieldMatch(schemaProps(requestBodySchema(op["requestBody"])), authCredentialFields); "" != found {
		request = found
	}

	return map[string]any{"request": request, "response": response}
}

func specSecuredByDefault(def map[string]any) bool {
	security, ok := def["security"].([]any)
	return ok && 0 < len(security)
}

func successResponseSchema(responses any) any {
	rm, _ := responses.(map[string]any)
	res := rm["200"]
	if nil == res {
		res = rm["201"]
	}
	resm, _ := res.(map[string]any)
	if resm == nil {
		resm = RangeResponse(rm)
	}
	if schema := ResponseSchema(resm); schema != nil {
		return schema
	}
	return nil
}

var jsonMediaRE = regexp.MustCompile(`(?i)^[^/;]+/([^;]*\+)?json\s*(;.*)?$`)

// JSONContent mirrors jsonContent in ts/src/utility.ts.
func JSONContent(content map[string]any) map[string]any {
	media, _ := content[jsonMediaType(content)].(map[string]any)
	return media
}

// jsonMediaType mirrors ts/src/utility.ts; "" is for none.
func jsonMediaType(content map[string]any) string {
	if _, ok := content["application/json"].(map[string]any); ok {
		return "application/json"
	}
	for _, media := range sortedKeys(content) {
		if jsonMediaRE.MatchString(media) {
			return media
		}
	}
	anyType, _ := content["*/*"].(map[string]any)
	schema, _ := anyType["schema"].(map[string]any)
	if anyType == nil || (schema["type"] == "string" && schema["format"] == "binary") {
		return ""
	}
	return "*/*"
}

// examplePlace mirrors ts/src/utility.ts: the place, within a response, of its
// first example that is an object or a list.
func examplePlace(response map[string]any) []string {
	content, _ := response["content"].(map[string]any)
	media := []string{"content", jsonMediaType(content)}
	at := func(place ...string) []string { return append(slices.Clone(media), place...) }

	places := [][]string{at("example")}
	if named, ok := valueAt(response, at("examples")).(map[string]any); ok {
		for _, name := range exampleOrder(named) {
			places = append(places, at("examples", name, "value"))
		}
	}
	places = append(places, at("schema", "example"),
		[]string{"example"}, []string{"examples", "application/json"}, []string{"schema", "example"})
	for _, place := range places {
		if exampleNode(valueAt(response, place)) != nil {
			return place
		}
	}
	return nil
}

// exampleNode is an object or a list, or the text of one as JSON.
func exampleNode(value any) any {
	if text, ok := value.(string); ok {
		text = strings.TrimLeft(text, " \t\r\n")
		if !strings.HasPrefix(text, "{") && !strings.HasPrefix(text, "[") {
			return nil
		}
		value = nil
		if err := json.Unmarshal([]byte(text), &value); err != nil {
			return nil
		}
	}
	if !isExampleObject(value) {
		return nil
	}
	return value
}

func valueAt(node any, place []string) any {
	for _, name := range place {
		held, _ := node.(map[string]any)
		node = held[name]
	}
	return node
}

// ResponseSchema mirrors responseSchema in ts/src/utility.ts.
func ResponseSchema(response map[string]any) map[string]any {
	if response == nil {
		return nil
	}
	content, _ := response["content"].(map[string]any)
	if media := JSONContent(content); media != nil {
		if schema, ok := media["schema"].(map[string]any); ok {
			return schema
		}
	}
	schema, _ := response["schema"].(map[string]any)
	return schema
}

// RangeResponse mirrors rangeResponse in ts/src/utility.ts.
func RangeResponse(responses map[string]any) map[string]any {
	if responses == nil || responses["200"] != nil || responses["201"] != nil || responses["202"] != nil {
		return nil
	}
	if found, ok := responses["2XX"].(map[string]any); ok {
		return found
	}
	found, _ := responses["2xx"].(map[string]any)
	return found
}

func requestBodySchema(requestBody any) any {
	rb, _ := requestBody.(map[string]any)
	content, _ := rb["content"].(map[string]any)
	media, _ := content["application/json"].(map[string]any)
	return media["schema"]
}

func schemaProps(schema any) []string {
	sm, _ := schema.(map[string]any)
	props, _ := sm["properties"].(map[string]any)
	return sortedKeys(props)
}

func firstFieldMatch(props []string, names []string) string {
	lower := map[string]string{}
	for _, p := range props {
		k := strings.ToLower(p)
		if _, seen := lower[k]; !seen {
			lower[k] = p
		}
	}
	for _, name := range names {
		if hit, ok := lower[strings.ToLower(name)]; ok {
			return hit
		}
	}
	return ""
}

var wrapperWords = map[string]bool{
	"response": true, "result": true, "ok": true, "envelope": true, "wrapper": true,
	"payload": true, "page": true, "paginated": true, "list": true, "collection": true,
	"data": true, "body": true, "output": true, "reply": true,
}

// WrapperOf mirrors wrapperOf in ts/src/utility.ts: the component a
// wrapper-shaped name wraps, "" for a wrapper of nothing nameable, and false
// for a name that is no wrapper.
func WrapperOf(name string, known []string) (string, bool) {
	words := splitAndFilter(name, "_")

	// A name of the form noun-for-parent-response wraps the noun; "per"
	// reads as "for".
	forAt := -1
	for i, w := range words {
		if w == "for" || w == "per" {
			forAt = i
			break
		}
	}
	if 0 < forAt && forAt < len(words)-1 {
		held := Depluralize(strings.Join(words[:forAt], "_"))
		for _, k := range known {
			if k == held {
				return held, true
			}
		}
	}

	inner := ""
	hasInner := false
	at := -1
	for _, k := range known {
		kw := splitAndFilter(k, "_")
		if k == name || len(kw) == 0 || (hasInner && len(kw) <= len(strings.Split(inner, "_"))) {
			continue
		}
		for i := 0; i+len(kw) <= len(words); i++ {
			match := true
			for j, w := range kw {
				if w != words[i+j] {
					match = false
					break
				}
			}
			if match {
				inner = k
				hasInner = true
				at = i
				break
			}
		}
	}

	if hasInner {
		kw := len(strings.Split(inner, "_"))
		rest := append(append([]string{}, words[:at]...), words[at+kw:]...)
		allWrapper := 0 < len(rest)
		for _, w := range rest {
			if !wrapperWords[w] {
				allWrapper = false
				break
			}
		}
		if allWrapper {
			return inner, true
		}
	}

	unversioned := map[string]bool{}
	for _, k := range known {
		unversioned[reVersionSuffix.ReplaceAllString(k, "")] = true
	}
	for n := len(words) - 1; 2 <= n; n-- {
		prefix := strings.Join(words[:n], "_")
		if unversioned[prefix] {
			break
		}
		members := 0
		for _, k := range known {
			if k != name && strings.HasPrefix(k, prefix+"_") {
				members++
			}
		}
		wrapperWord := false
		for _, w := range words[:n] {
			if wrapperWords[w] {
				wrapperWord = true
				break
			}
		}
		if 2 <= members && wrapperWord {
			return inner, true
		}
	}

	return "", false
}

var cmpResultVerbs = []string{
	"list", "create", "show", "update", "delete", "remove",
	"get", "edit", "resolve", "rotate", "search", "add",
}

var operationVerbs = append(append([]string{}, cmpResultVerbs...),
	"post", "put", "patch", "fetch", "find", "retrieve", "read", "add")

// StripOperationVerb mirrors ts/src/utility.ts: an operationId leads with its
// action, so get_service_status names service_status.
func StripOperationVerb(opid string) string {
	cut := strings.Index(opid, "_")
	if cut < 0 {
		return opid
	}
	rest := opid[cut+1:]
	if slices.Contains(operationVerbs, opid[:cut]) && 3 <= len(rest) {
		return rest
	}
	return opid
}

func CleanComponentName(name string, isKnownCmp func(string) bool) string {
	return cleanComponentNameIn(name, isKnownCmp, "")
}

// cleanComponentNameIn mirrors cleanComponentName in ts/src/utility.ts with
// the definition's namespace.
func cleanComponentNameIn(name string, isKnownCmp func(string) bool, namespace string) string {
	cleaned := StripNamespace(name, namespace)
	stripped := false
	// Order matters: longer suffixes first — '_page_response' and
	// '_create_response' also end with '_response'.
	guarded := []string{
		"_create_response", "_update_response", "_page_response",
		"_response_collection", "_response_single", "_response_dto",
		"_collection", "_single", "_dto", "_page",
	}
	suffixes := []string{"_rest_controller", "_controller", "_response", "_request"}
	prefixes := []string{"get_", "post_", "put_", "delete_", "patch_"}
	resultVerbs := cmpResultVerbs

	// Version-tolerant known-schema probe: APIs that version their schemas
	// name the base type SeverityV1 / IncidentV2, so a guard asking only for
	// 'severity' misses by exactly the version suffix.
	version := ""
	preVersion := cleaned
	if m := reCmpVersion.FindStringSubmatch(cleaned); m != nil {
		version = m[2]
		cleaned = m[1]
	}
	knownWithVersion := func(remainder string) bool {
		if isKnownCmp == nil {
			return false
		}
		if isKnownCmp(remainder) {
			return true
		}
		return version != "" && isKnownCmp(remainder+"_v"+version)
	}

	// <namespace>_<verb>[_<object>]_result -> the object, else the namespace.
	if isKnownCmp != nil && strings.HasSuffix(cleaned, "_result") {
		base := strings.TrimSuffix(cleaned, "_result")
		parts := strings.Split(base, "_")
		vI := -1
		for i, p := range parts {
			for _, v := range resultVerbs {
				if p == v {
					vI = i
					break
				}
			}
			if vI >= 0 {
				break
			}
		}
		if vI >= 0 {
			after := strings.Join(parts[vI+1:], "_")
			before := strings.Join(parts[:vI], "_")
			var cands []string
			if after != "" {
				// The namespace is the collection (CallRoutes), the record its
				// item (CallRouteAllowedCaller), so the namespace is tried singular too.
				cands = []string{Canonize(Depluralize(after)), Canonize(Depluralize(before + "_" + after)),
					Canonize(Depluralize(before) + "_" + Depluralize(after)), Canonize(Depluralize(before))}
			} else if before != "" {
				cands = []string{Canonize(Depluralize(before))}
			}
			for _, cand := range cands {
				if len(cand) >= 3 && knownWithVersion(cand) {
					return cand
				}
			}
		}
	}

	if isKnownCmp != nil {
		for _, suffix := range guarded {
			if strings.HasSuffix(cleaned, suffix) {
				parts := strings.Split(cleaned, "_")
				suffixParts := len(strings.Split(strings.TrimPrefix(suffix, "_"), "_"))
				if len(parts) > suffixParts {
					remainder := Canonize(strings.Join(parts[:len(parts)-suffixParts], "_"))
					if len(remainder) >= 3 && knownWithVersion(remainder) {
						cleaned = remainder
						stripped = true
					}
				}
				break
			}
		}
	}

	if !stripped {
		for _, suffix := range suffixes {
			if strings.HasSuffix(cleaned, suffix) {
				parts := strings.Split(cleaned, "_")
				suffixParts := len(strings.Split(strings.TrimPrefix(suffix, "_"), "_"))
				if len(parts) > suffixParts {
					cleaned = Canonize(strings.Join(parts[:len(parts)-suffixParts], "_"))
				}
				break
			}
		}
	}

	// A list wrapper names its records: list_asset is asset, when asset is known.
	if isKnownCmp != nil && strings.HasPrefix(cleaned, "list_") {
		remainder := Canonize(strings.TrimPrefix(cleaned, "list_"))
		if len(remainder) >= 3 && knownWithVersion(remainder) {
			cleaned = remainder
			stripped = true
		}
	}

	// Nothing stripped it: restore the version suffix removed above, or a
	// versioned schema that is a real entity (IncidentV2) silently renames.
	if !stripped && cleaned == reCmpVersion.ReplaceAllString(preVersion, "$1") && version != "" {
		cleaned = preVersion
	}

	for _, prefix := range prefixes {
		if strings.HasPrefix(cleaned, prefix) {
			remainder := cleaned[len(prefix):]
			if len(remainder) >= 3 {
				cleaned = remainder
			}
			break
		}
	}
	return cleaned
}

const (
	minEntityNameLen = 3
	maxEntityNameLen = 67
)

func EnsureMinEntityName(name string, existing map[string]any) string {
	padded := nonAlphaNumRE.ReplaceAllString(name, "")
	padded = strings.TrimLeft(padded, "_")

	if len(padded) > maxEntityNameLen {
		parts := strings.Split(padded, "_")
		truncated := ""
		for _, part := range parts {
			next := truncated
			if next == "" {
				next = part
			} else {
				next = next + "_" + part
			}
			if len(next) > maxEntityNameLen {
				break
			}
			truncated = next
		}
		if truncated == "" {
			padded = parts[0][:maxEntityNameLen]
		} else {
			padded = truncated
		}
	}

	// Only a single character is padded, judged before the digit guard.
	single := len(padded) < 2
	padded = GuardPrototypeName(PrefixLeadingDigit(padded))
	if single && len(padded) < minEntityNameLen {
		padding := "nt"
		if minEntityNameLen-len(padded) < len(padding) {
			padding = padding[:minEntityNameLen-len(padded)]
		}
		padded = padded + padding
	}

	if padded != name && existing != nil {
		if cur, ok := existing[padded]; ok {
			if sameLongname(cur, name) {
				return padded
			}
			i := 2
			for {
				key := fmt.Sprintf("%s%d", padded, i)
				prev, ok := existing[key]
				if !ok {
					padded = key
					break
				}
				if sameLongname(prev, name) {
					return key
				}
				i++
			}
		}
	}

	return padded
}

// sameLongname reports whether an entmap entry's recorded pre-truncation
// name (`longname`) equals the given original name.
func sameLongname(entry any, name string) bool {
	m, ok := entry.(map[string]any)
	if !ok {
		return false
	}
	ln, ok := m["longname"].(string)
	return ok && ln == name
}

// Find collects every value held under qkey, visiting each shared or cyclic
// node once.
func Find(obj any, qkey string) []map[string]any {
	var vals []map[string]any
	seen := map[refNodeID]bool{}
	var collect func(o any)
	collect = func(o any) {
		id, ok := refIdentity(o)
		if ok {
			if seen[id] {
				return
			}
			seen[id] = true
		}
		switch n := o.(type) {
		case []any:
			for _, v := range n {
				collect(v)
			}
		case map[string]any:
			for _, k := range sortedKeys(n) {
				v := n[k]
				if qkey == k {
					vals = append(vals, map[string]any{"key": k, "val": v, "path": []string{}})
				}
				collect(v)
			}
		}
	}
	collect(obj)
	return vals
}

// PathMatch performs regex-style matching on URL paths.
// t - text part, p - param part, / - separator
// / at start - must match from start; / at end - must match to end
func PathMatch(path any, expr string) *PathMatchResult {
	if path == nil {
		return nil
	}

	var parts []string
	switch v := path.(type) {
	case []string:
		for _, p := range v {
			if p != "" {
				parts = append(parts, p)
			}
		}
	case string:
		parts = guideParts(v)
	default:
		return nil
	}

	res := &PathMatchResult{
		Index: -1,
		Expr:  expr,
	}
	switch v := path.(type) {
	case string:
		res.Path = v
	case []string:
		res.Path = "/" + strings.Join(v, "/")
	}

	plen := len(parts)
	xlen := len(expr)
	xI, pI, mI := 0, 0, -1

	for pI <= plen {
		var p string
		if pI < plen {
			p = parts[pI]
		}
		var x byte
		if xI < xlen {
			x = expr[xI]
		}
		isp := isParam(p)

		if x == '/' {
			if xI == 0 {
				if pI == 0 {
					mI = 0
					pI--
					xI++
				} else {
					break
				}
			} else if xI == xlen-1 {
				if pI == plen {
					xI++
					break
				} else {
					if mI > -1 {
						pI = mI
						mI = -1
					}
					xI = 0
				}
			} else if xI < xlen-1 {
				pI--
				xI++
			} else {
				xI = 0
				break
			}
		} else if x == 't' && !isp {
			xI++
			if mI < 0 {
				mI = pI
			}
		} else if x == 'p' && isp {
			xI++
			if mI < 0 {
				mI = pI
			}
		} else {
			if mI > -1 {
				pI = mI
				mI = -1
			}
			xI = 0
		}

		if xI == xlen {
			break
		}
		pI++
	}

	if xI == xlen {
		res.Index = mI
		if mI >= 0 && mI <= plen {
			end := pI + 1
			if end > plen {
				end = plen
			}
			res.Matches = parts[mI:end]
		}
		return res
	}

	return nil
}

var paramExtRE = regexp.MustCompile(`\}\.[A-Za-z0-9]+$`)

var numeronymRE = regexp.MustCompile(`[0-9]s$`)

// A placeholder, with or without the dot an extension placeholder keeps and
// the extension a placeholder carries, as `.{ext}` and `{api}.json`.
func isParam(partStr string) bool {
	part := paramExtRE.ReplaceAllString(strings.TrimPrefix(partStr, "."), "}")
	return len(part) > 0 && part[0] == '{' && part[len(part)-1] == '}'
}

// A trailing word that names a module rather than a resource.
var moduleWords = map[string]bool{
	"api": true, "controller": true, "service": true, "resource": true, "endpoint": true,
}

// LiteralName mirrors literalName in ts/src/utility.ts: the entity name a
// path literal gives, less a trailing module word when another word remains.
func LiteralName(part string) string {
	name := Canonize(part)
	at := strings.LastIndex(name, "_")
	if 0 < at && moduleWords[name[at+1:]] {
		return Depluralize(name[:at])
	}
	return name
}

var paramOfRE = regexp.MustCompile(`\{([^}]+)\}`)

// ParamOf mirrors paramOf in ts/src/utility.ts: the name a placeholder part
// carries, as `{id}.json` carries id, "" for none.
func ParamOf(part string) string {
	m := paramOfRE.FindStringSubmatch(part)
	if m == nil {
		return ""
	}
	return m[1]
}

var queryStringRE = regexp.MustCompile(`\?.*$`)

var fragmentRE = regexp.MustCompile(`#.*$`)

var paramNounSuffixRE = regexp.MustCompile(`_(name|id|key|code|slug|number|uuid)$`)

// ParamNoun mirrors paramNoun in ts/src/utility.ts: the noun a parameter is
// named for, as `sheetName` is sheet.
func ParamNoun(name string) string {
	return paramNounSuffixRE.ReplaceAllString(CanonizeParam(name), "")
}

// PathsProblem mirrors pathsProblem in ts/src/utility.ts: what is wrong with
// a definition's `paths`, or "" when it is an object.
func PathsProblem(def map[string]any) string {
	paths, has := def["paths"]
	if !has {
		return `"paths" is missing`
	}
	what := "a number"
	switch paths.(type) {
	case map[string]any:
		return ""
	case nil:
		what = "null"
	case []any:
		what = "an array"
	case string:
		what = "a string"
	case bool:
		what = "a boolean"
	}
	return `"paths" is ` + what + ", not an object"
}

var sourceNumber = regexp.MustCompile(`^[-+]?(?:0(?:[xX][0-9a-fA-F_]+|[oO][0-7_]+|[bB][01_]+)|\.?[0-9](?:[0-9_]*[0-9])?(?:\.(?:[0-9](?:[0-9_]*[0-9])?)?)?(?:[eE][-+]?[0-9](?:[0-9_]*[0-9])?)?)$`)

// CutOffProblem mirrors cutOffProblem in ts/src/utility.ts: why a source that
// opens with a bracket looks cut off, or "".
func CutOffProblem(src string) string {
	text := strings.TrimPrefix(src, "\uFEFF")
	i := skipSourceSpace(text, 0)
	if i >= len(text) || (text[i] != '{' && text[i] != '[') {
		return ""
	}
	if json.Valid([]byte(text)) {
		return ""
	}

	depth := 0
	mode := "start"
	spaced := true
	linestart := false
	from, to := 0, 0
	for i < len(text) {
		c := text[i]
		hasNext := i+1 < len(text)
		var next byte
		if hasNext {
			next = text[i+1]
		}
		switch {
		case isSourceSpace(c):
			spaced = true
			if c == '\n' || c == '\r' {
				linestart = true
				if mode == "plain" && sourceNumber.MatchString(text[from:to]) {
					mode = "after"
				}
			}
			i++
		case c == '#' && (mode != "plain" || spaced):
			i = sourceLineEnd(text, i)
		case c == '/' && mode != "plain" && !linestart && hasNext && (next == '/' || next == '*'):
			if next == '/' {
				i = sourceLineEnd(text, i)
			} else {
				i = sourceCommentEnd(text, i)
			}
			spaced = true
		default:
			spaced = false
			linestart = false
			switch {
			case (c == '"' || c == '\'') && mode != "plain":
				i = sourceQuoteEnd(text, i)
				if i < 0 {
					return "ends inside a string"
				}
				mode = "after"
			case (c == '{' || c == '[') && mode != "plain":
				depth++
			case c == '}' || c == ']':
				if depth > 0 {
					depth--
				}
				mode = "after"
			case c == ',' || (c == ':' && (mode != "plain" || !hasNext || isSourceSpace(next))):
				mode = "start"
			default:
				if mode != "plain" {
					from = i
				}
				mode = "plain"
				to = i + 1
			}
			i++
		}
	}
	if depth > 0 {
		return "ends with a bracket still open"
	}
	return ""
}

func isSourceSpace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\r' || c == '\n'
}

func skipSourceSpace(text string, i int) int {
	for i < len(text) {
		c := text[i]
		slash := c == '/' && i+1 < len(text)
		switch {
		case isSourceSpace(c):
			i++
		case c == '#' || (slash && text[i+1] == '/'):
			i = sourceLineEnd(text, i)
		case slash && text[i+1] == '*':
			i = sourceCommentEnd(text, i)
		default:
			return i
		}
	}
	return i
}

func sourceLineEnd(text string, i int) int {
	for i < len(text) && text[i] != '\n' && text[i] != '\r' {
		i++
	}
	return i
}

func sourceCommentEnd(text string, i int) int {
	end := strings.Index(text[i+2:], "*/")
	if end < 0 {
		return len(text)
	}
	return i + 2 + end + 2
}

// sourceQuoteEnd mirrors ts/src/utility.ts: the closing quote's index, or -1.
func sourceQuoteEnd(text string, i int) int {
	quote := text[i]
	j := i + 1
	for j < len(text) {
		switch {
		case quote == '"' && text[j] == '\\':
			j += 2
		case text[j] == quote:
			if quote == '\'' && j+1 < len(text) && text[j+1] == '\'' {
				j += 2
			} else {
				return j
			}
		default:
			j++
		}
	}
	return -1
}

// RelativizePath makes a path relative to the current working directory.
func RelativizePath(path string) string {
	cwd, err := os.Getwd()
	if err != nil {
		return path
	}
	if strings.HasPrefix(path, cwd) {
		return "." + path[len(cwd):]
	}
	return path
}

// GetModelPath retrieves a value from a nested model by dot-separated path.
func GetModelPath(model any, path string, required bool) (any, error) {
	if path == "" {
		if required {
			return nil, fmt.Errorf("getModelPath: empty path provided")
		}
		return nil, nil
	}

	parts := strings.Split(path, ".")
	current := model
	var validPath []string

	for _, part := range parts {
		if current == nil {
			if required {
				validPathStr := "(root)"
				if len(validPath) > 0 {
					validPathStr = strings.Join(validPath, ".")
				}
				return nil, fmt.Errorf(
					"getModelPath: path not found at '%s'.\n"+
						"Valid path up to: '%s'.\n"+
						"Cannot access property '%s' of %v.",
					path, validPathStr, part, current,
				)
			}
			return nil, nil
		}

		switch m := current.(type) {
		case map[string]any:
			v, ok := m[part]
			if !ok {
				if required {
					validPathStr := "(root)"
					if len(validPath) > 0 {
						validPathStr = strings.Join(validPath, ".")
					}
					keys := sortedKeys(m)
					return nil, fmt.Errorf(
						"getModelPath: path not found at '%s'.\n"+
							"Valid path up to: '%s'.\n"+
							"Property '%s' does not exist.\n"+
							"Available keys: [%s]",
						path, validPathStr, part, strings.Join(keys, ", "),
					)
				}
				return nil, nil
			}
			current = v
		default:
			if required {
				validPathStr := "(root)"
				if len(validPath) > 0 {
					validPathStr = strings.Join(validPath, ".")
				}
				return nil, fmt.Errorf(
					"getModelPath: path not found at '%s'.\n"+
						"Valid path up to: '%s'.\n"+
						"Cannot access property '%s' of %T.",
					path, validPathStr, part, current,
				)
			}
			return nil, nil
		}
		validPath = append(validPath, part)
	}

	return current, nil
}

// FormatJSONIC formats a value as JSONIC text.
// FormatJSONIC formats a value in JSONIC format (like JSON but with
// unquoted bare keys, no commas, and keys ending in $ excluded).
// Matches the TS formatJSONIC output exactly.
func FormatJSONIC(val any) string {
	if val == nil {
		return ""
	}
	var lines []string
	seen := map[uintptr]bool{}
	formatJSONICValue(val, 0, "", &lines, seen)
	return strings.Join(lines, "\n") + "\n"
}

var reBareKey = regexp.MustCompile(`^[A-Za-z_][_A-Za-z0-9]*$`)

func isBareKey(k string) bool {
	return reBareKey.MatchString(k)
}

func quoteKey(k string) string {
	if isBareKey(k) {
		return k
	}
	return jsonStringify(k)
}

func formatJSONICValue(val any, indent int, prefix string, lines *[]string, seen map[uintptr]bool) {
	space := "  "
	indentStr := strings.Repeat(space, indent)

	if val == nil {
		*lines = append(*lines, prefix+"null")
		return
	}

	switch v := val.(type) {
	case [][]string:
		if len(v) == 0 {
			*lines = append(*lines, prefix+"[")
			*lines = append(*lines, indentStr+"]")
			return
		}
		*lines = append(*lines, prefix+"[")
		for _, inner := range v {
			formatJSONICValue(inner, indent+1, strings.Repeat(space, indent+1), lines, seen)
		}
		*lines = append(*lines, indentStr+"]")
	case string:
		*lines = append(*lines, prefix+jsonString(v))
	case float64:
		if math.IsInf(v, 0) || math.IsNaN(v) {
			*lines = append(*lines, prefix+"null")
		} else if v == math.Trunc(v) {
			*lines = append(*lines, prefix+strconv.FormatInt(int64(v), 10))
		} else {
			*lines = append(*lines, prefix+strconv.FormatFloat(v, 'f', -1, 64))
		}
	case int:
		*lines = append(*lines, prefix+strconv.Itoa(v))
	case int64:
		*lines = append(*lines, prefix+strconv.FormatInt(v, 10))
	case bool:
		if v {
			*lines = append(*lines, prefix+"true")
		} else {
			*lines = append(*lines, prefix+"false")
		}
	case []string:
		if len(v) == 0 {
			*lines = append(*lines, prefix+"[")
			hsep := indent > 0 && indent <= 1
			closeSuffix := ""
			if hsep {
				closeSuffix = "\n"
			}
			*lines = append(*lines, indentStr+"]"+closeSuffix)
			return
		}
		*lines = append(*lines, prefix+"[")
		childPrefix := strings.Repeat(space, indent+1)
		for _, item := range v {
			*lines = append(*lines, childPrefix+jsonString(item))
		}
		hsep := indent > 0 && indent <= 1
		closeSuffix := ""
		if hsep {
			closeSuffix = "\n"
		}
		*lines = append(*lines, indentStr+"]"+closeSuffix)
	case []any:
		if len(v) == 0 {
			*lines = append(*lines, prefix+"[")
			hsep := indent > 0 && indent <= 1
			closeSuffix := ""
			if hsep {
				closeSuffix = "\n"
			}
			*lines = append(*lines, indentStr+"]"+closeSuffix)
			return
		}
		*lines = append(*lines, prefix+"[")
		childPrefix := strings.Repeat(space, indent+1)
		for _, item := range v {
			formatJSONICValue(item, indent+1, childPrefix, lines, seen)
		}
		hsep := indent > 0 && indent <= 1
		closeSuffix := ""
		if hsep {
			closeSuffix = "\n"
		}
		*lines = append(*lines, indentStr+"]"+closeSuffix)
	case map[string]any:
		keys := make([]string, 0, len(v))
		for k := range v {
			if strings.HasSuffix(k, "$") {
				continue
			}
			keys = append(keys, k)
		}
		sortUTF16(keys)

		if len(keys) == 0 {
			sep := ""
			if indent > 0 && indent <= 1 {
				sep = "\n"
			}
			*lines = append(*lines, prefix+"{")
			*lines = append(*lines, indentStr+"}"+sep)
			return
		}
		*lines = append(*lines, prefix+"{")
		nextIndent := strings.Repeat(space, indent+1)
		for _, k := range keys {
			keyText := quoteKey(k)
			childPrefix := nextIndent + keyText + ": "
			formatJSONICValue(v[k], indent+1, childPrefix, lines, seen)
		}
		sep := ""
		if indent > 0 && indent <= 1 {
			sep = "\n"
		}
		*lines = append(*lines, indentStr+"}"+sep)
	default:
		rv := reflect.ValueOf(val)
		switch rv.Kind() {
		case reflect.Slice, reflect.Array:
			// []byte is data, not a list of numbers.
			if rv.Kind() == reflect.Slice && rv.Type().Elem().Kind() == reflect.Uint8 {
				break
			}
			items := make([]any, rv.Len())
			for i := 0; i < rv.Len(); i++ {
				items[i] = rv.Index(i).Interface()
			}
			formatJSONICValue(items, indent, prefix, lines, seen)
			return
		case reflect.Map:
			m := make(map[string]any, rv.Len())
			iter := rv.MapRange()
			for iter.Next() {
				m[fmt.Sprint(iter.Key().Interface())] = iter.Value().Interface()
			}
			formatJSONICValue(m, indent, prefix, lines, seen)
			return
		}
		*lines = append(*lines, prefix+fmt.Sprintf("%v", val))
	}
}

func jsonString(s string) string {
	if strings.Contains(s, "\n") {
		return backtickString(s)
	}
	return jsonStringify(s)
}

// backtickString is the multiline form: the JSON escapes, with a newline and
// a quote written as themselves and a backtick escaped.
func backtickString(s string) string {
	var b strings.Builder
	b.WriteByte('`')
	for _, r := range s {
		switch r {
		case '\n', '"':
			b.WriteRune(r)
		case '`':
			b.WriteString("\\`")
		default:
			writeJSONRune(&b, r)
		}
	}
	b.WriteByte('`')
	return b.String()
}

// LoadFile reads a file and returns its contents.
func LoadFile(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("failed to load file %s: %w", path, err)
	}
	return string(data), nil
}

// MakeWarner creates a new Warner instance.
func MakeWarner(point string, log Logger) Warner {
	return &warnerImpl{
		point:   point,
		log:     log,
		history: make([]map[string]any, 0),
	}
}

type warnerImpl struct {
	point   string
	log     Logger
	history []map[string]any
}

func (w *warnerImpl) Warn(details map[string]any) {
	details["point"] = w.point
	if w.log != nil {
		w.log.Warn(details)
	}
	w.history = append(w.history, details)
}

func (w *warnerImpl) History() []map[string]any {
	return w.history
}

func (w *warnerImpl) Point() string {
	return w.point
}

// InferTypeFromValue infers a type string from a Go value.
func InferTypeFromValue(value any) string {
	if value == nil {
		return "string"
	}
	switch v := value.(type) {
	case bool:
		return "boolean"
	case float64:
		if v == float64(int64(v)) {
			return "integer"
		}
		return "number"
	case int, int64:
		return "integer"
	case string:
		return "string"
	case []any:
		return "array"
	case map[string]any:
		return "object"
	default:
		return "string"
	}
}

// Nom gets a value from an object and formats it according to the format string.
func Nom(v map[string]any, format string) string {
	if format == "" || v == nil {
		return "__MISSING__"
	}
	canon := Canonize(format)
	outStr := "__MISSING_" + format + "__"
	if val, ok := v[canon]; ok {
		if s, ok := val.(string); ok {
			outStr = s
		}
	}

	if len(format) >= 2 && format[0] >= 'A' && format[0] <= 'Z' && format[1] >= 'a' && format[1] <= 'z' {
		return Camelify(outStr)
	}
	if len(format) >= 2 && format[0] >= 'A' && format[0] <= 'Z' && format[1] >= 'A' && format[1] <= 'Z' {
		return strings.ToUpper(Snakify(outStr))
	}
	if strings.Contains(format, "-") {
		return Kebabify(outStr)
	}
	return outStr
}

// WriteFileWarn writes a file and warns on error.
func WriteFileWarn(warn Warner, path string, text string) {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0755); err != nil {
		warn.Warn(map[string]any{
			"note": "Unable to create directory: " + RelativizePath(dir),
			"err":  err.Error(),
		})
		return
	}
	if err := os.WriteFile(path, []byte(text), 0644); err != nil {
		warn.Warn(map[string]any{
			"note": "Unable to save file: " + RelativizePath(path),
			"err":  err.Error(),
		})
	}
}

// Before `.aon` was retired apidef wrote each of its files under that
// extension, so the `.aon` twin of a file it writes as `.aontu` is its own.
func removeLegacyAon(log Logger, file string) bool {
	if !strings.HasSuffix(file, ".aontu") {
		return false
	}
	legacy := strings.TrimSuffix(file, ".aontu") + ".aon"
	if _, err := os.Stat(legacy); err != nil {
		return false
	}

	if err := os.Remove(legacy); err != nil {
		if log != nil {
			log.Warn(map[string]any{
				"point": "legacy-aon-failed", "file": legacy, "err": err.Error(),
				"note": "could not remove " + RelativizePath(legacy) + ": " + err.Error(),
			})
		}
		return false
	}

	if log != nil {
		log.Info(map[string]any{
			"point": "legacy-aon", "file": legacy,
			"note": "removed " + RelativizePath(legacy) + ", now written as .aontu",
		})
	}
	return true
}

// modelFileHead is the head of each kind of model file apidef writes, whatever
// its namespace. Whitespace is listed, as JavaScript's \s matches more than Go's.
var modelFileHead = map[string]*regexp.Regexp{
	"entity": regexp.MustCompile(`^# Entity: `),
	"area":   regexp.MustCompile(`^# Areas\r?\n\r?\nmain: [^ \t\r\n:]+: area: \{\r?\n`),
	"flow":   regexp.MustCompile(`^# [^ \t\r\n:]+\r?\n\r?\nmain: [^ \t\r\n:]+: flow: [^ \t\r\n:]+:\r?\n`),
}

func ownModelFile(kind string, src string) bool {
	head := modelFileHead[kind]
	return head != nil && head.MatchString(src)
}

// gcModelFiles removes apidef's model files of a kind that this run did not
// write, keeping a name that is the same file as a kept one. Mirrors
// gcModelFiles in ts/src/utility.ts.
func gcModelFiles(log Logger, modelFolder string, kind string, prefix string, keep []string) []string {
	removed := []string{}
	folder := filepath.Join(modelFolder, kind)

	entries, err := os.ReadDir(folder)
	if err != nil {
		return removed
	}

	kept := map[string]bool{}
	keptFiles := []os.FileInfo{}
	for _, name := range keep {
		kept[name] = true
		if info, err := os.Stat(filepath.Join(folder, name)); err == nil {
			keptFiles = append(keptFiles, info)
		}
	}

	for _, entry := range entries {
		name := entry.Name()
		// `.aon` is what a project generated before the rename still holds.
		if !strings.HasSuffix(name, ".aontu") && !strings.HasSuffix(name, ".aon") {
			continue
		}
		if !strings.HasPrefix(name, prefix) || kept[name] {
			continue
		}

		file := filepath.Join(folder, name)
		if info, err := os.Stat(file); err == nil && sameFileAsAny(info, keptFiles) {
			continue
		}

		src, err := os.ReadFile(file)
		if err == nil && !ownModelFile(kind, string(src)) {
			continue
		}
		if err == nil {
			err = os.Remove(file)
		}
		if err != nil {
			if log != nil {
				log.Warn(map[string]any{
					"point": kind + "-gc-failed", "file": name, "err": err.Error(),
					"note": "could not gc " + name + ": " + err.Error(),
				})
			}
			continue
		}

		removed = append(removed, name)
		if log != nil {
			log.Info(map[string]any{
				"point": kind + "-gc", "file": name,
				"note": "removed orphaned " + kind + " model file " + name +
					" (no longer derived from the def)",
			})
		}
	}

	return removed
}

func sameFileAsAny(info os.FileInfo, files []os.FileInfo) bool {
	for _, other := range files {
		if os.SameFile(info, other) {
			return true
		}
	}
	return false
}

// FindPathsWithPrefix counts paths that start with a given prefix.
func FindPathsWithPrefix(ctx *ApiDefContext, pathStr string, strict bool, param bool) int {
	defPaths, _ := ctx.Def["paths"].(map[string]any)
	return countPathsWithPrefix(orderedPaths(defPaths, param), writtenPath(pathStr, param), strict)
}

// writtenPath gives a path with the names of its parameters, or without.
func writtenPath(path string, param bool) string {
	if param {
		return path
	}
	return pathParamRE.ReplaceAllString(path, "{}")
}

func orderedPaths(defPaths map[string]any, param bool) []string {
	paths := make([]string, 0, len(defPaths))
	for path := range defPaths {
		paths = append(paths, writtenPath(path, param))
	}
	sort.Strings(paths)
	return paths
}

// countPathsWithPrefix counts, in ordered paths, those that start with a
// prefix; strict leaves out its own.
func countPathsWithPrefix(paths []string, prefix string, strict bool) int {
	count := 0
	for at := sort.SearchStrings(paths, prefix); at < len(paths) && strings.HasPrefix(paths[at], prefix); at++ {
		if !strict || paths[at] != prefix {
			count++
		}
	}
	return count
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sortUTF16(keys)
	return keys
}

// sortUTF16 sorts as JavaScript's default sort does, by UTF-16 code unit.
func sortUTF16(keys []string) {
	sort.Slice(keys, func(i, j int) bool { return lessUTF16(keys[i], keys[j]) })
}

// lessUTF16 is JavaScript's `a < b`: byte order, except that a supplementary
// character sorts before U+E000..U+FFFF, as its surrogate code units do.
func lessUTF16(a, b string) bool {
	n := min(len(a), len(b))
	i := 0
	for i < n && a[i] == b[i] {
		i++
	}
	if i == n {
		return len(a) < len(b)
	}
	for 0 < i && (!utf8.RuneStart(a[i]) || !utf8.RuneStart(b[i])) {
		i--
	}
	ra, _ := utf8.DecodeRuneInString(a[i:])
	rb, _ := utf8.DecodeRuneInString(b[i:])
	if ra == rb {
		return a < b
	}
	return utf16Rank(ra) < utf16Rank(rb)
}

func utf16Rank(r rune) rune {
	switch {
	case 0x10000 <= r:
		return r - 0x10000 + 0xD800
	case 0xE000 <= r:
		return r + 0x100000
	}
	return r
}

func sortedKeysBool(m map[string]bool) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sortUTF16(keys)
	return keys
}

// Code point order, as the TypeScript sorts reference counts.
func sortedKeysInt64(m map[string]int64) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func sortedKeysOpmWork(m map[string][]map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sortUTF16(keys)
	return keys
}

// DebugPath logs debug info when APIDEF_DEBUG_PATH is set.
func DebugPath(pathStr string, methodName string, args ...any) {
	apipath := os.Getenv("APIDEF_DEBUG_PATH")
	if apipath == "" {
		return
	}

	if apipath != "ALL" {
		parts := strings.SplitN(apipath, ":", 2)
		targetPath := parts[0]
		if pathStr != targetPath {
			return
		}
		if len(parts) > 1 && methodName != "" {
			if !strings.EqualFold(methodName, parts[1]) {
				return
			}
		}
	}

	fmt.Println(methodName, args)
}

// WarnOnError calls fn and returns its result, warning on error.
func WarnOnError(where string, warn Warner, fn func() any, fallback any) any {
	defer func() {
		if r := recover(); r != nil {
			warn.Warn(map[string]any{
				"note": fmt.Sprintf("Error in %s: %v", where, r),
			})
		}
	}()
	return fn()
}

// Items returns sorted key-value pairs from a map (matches @voxgig/struct items).
func Items(val any) [][2]any {
	result := vs.Items(val)
	// Convert to [][2]any
	out := make([][2]any, len(result))
	for i, item := range result {
		out[i] = [2]any{item[0], item[1]}
	}
	return out
}

// IsEmpty checks if a value is empty (matches @voxgig/struct isempty).
func IsEmpty(val any) bool {
	return vs.IsEmpty(val)
}

// Size returns the size of a value (matches @voxgig/struct size).
func Size(val any) int {
	return vs.Size(val)
}

// KeysOf returns sorted keys of a map (matches @voxgig/struct keysof).
func KeysOf(val any) []string {
	return vs.KeysOf(val)
}

// GetElem gets an element from a list by index, supporting negative indices.
func GetElem(val any, idx int, alts ...any) any {
	return vs.GetElem(val, idx, alts...)
}

// Merge deep-merges values (matches @voxgig/struct merge).
func Merge(val any, maxdepths ...int) any {
	return vs.Merge(val, maxdepths...)
}

var itemKeyRE = regexp.MustCompile("^[^.`$]+$")
var itemMergeRE = regexp.MustCompile("^`\\.([^.`$]+)`$")

// itemEnvelopeKey mirrors ts/src/utility.ts: the key each item of a list
// response wraps the record under, where the item holds nothing else.
func itemEnvelopeKey(schema map[string]any, names []string) string {
	if islist, _ := propIsList(schema); !islist {
		return ""
	}
	props := mergedProperties(listItems(schema))
	if len(props) != 1 {
		return ""
	}
	key := ""
	for k := range props {
		key = k
	}
	if !slices.Contains(names, key) || !itemKeyRE.MatchString(key) {
		return ""
	}
	prop, _ := props[key].(map[string]any)
	if prop == nil {
		return ""
	}
	prop = collapseScalarAllOf(prop)
	if islist, _ := propIsList(prop); isEntityWrapperProp(prop) && !islist {
		return key
	}
	return ""
}

// itemEnvelopeTransform mirrors ts/src/utility.ts.
func itemEnvelopeTransform(key string) []any {
	return []any{"`$EACH`", "body", map[string]any{"`$MERGE`": "`." + key + "`"}}
}

// itemEnvelopeOf mirrors ts/src/utility.ts.
func itemEnvelopeOf(res any) string {
	list, ok := res.([]any)
	if !ok || len(list) != 3 || list[0] != "`$EACH`" || list[1] != "body" {
		return ""
	}
	child, _ := list[2].(map[string]any)
	merge, _ := child["`$MERGE`"].(string)
	if m := itemMergeRE.FindStringSubmatch(merge); m != nil {
		return m[1]
	}
	return ""
}

// envelopeProp mirrors ts/src/utility.ts: a list over an object reads its
// records, never the object.
func envelopeProp(resprops map[string]any, opname string) string {
	return envelopePropWith(resprops, opname, nil)
}

func envelopePropWith(resprops map[string]any, opname string, example any) string {
	key := singleEnvelope(resprops, opname)
	if key == "" && opname == "list" {
		return listedRecords(resprops, example)
	}
	return key
}

// recordLists are the lists of records an object holds, in name order.
func recordLists(resprops map[string]any) []string {
	var out []string
	for _, k := range sortedKeys(resprops) {
		if isRecordList(resprops[k]) && !isIncluded(resprops, k) {
			out = append(out, k)
		}
	}
	return out
}

// isIncluded mirrors ts/src/utility.ts: what `data` refers to goes beside it, in
// JSON:API a list, in the Twitter API an object. So does what OData adds.
func isIncluded(resprops map[string]any, name string) bool {
	if odataNameRE.MatchString(name) {
		return true
	}
	if resprops["data"] == nil {
		return false
	}
	if name == "included" {
		islist, _ := propIsList(resprops[name])
		return islist
	}
	return name == "includes" && isObjectSchema(resprops[name])
}

var errorsNameRE = regexp.MustCompile(`(?i)^errors?$`)
var troubleNameRE = regexp.MustCompile(`(?i)^(errors?|warnings?)$`)

// isTroubleList mirrors ts/src/utility.ts: the errors or warnings of a request,
// beside what answers it.
func isTroubleList(resprops map[string]any, name string) bool {
	if islist, _ := propIsList(resprops[name]); !islist || !troubleNameRE.MatchString(name) {
		return false
	}
	for k, prop := range resprops {
		if k != name && !isPageMetaProp(k) && !troubleNameRE.MatchString(k) && isEntityWrapperProp(prop) {
			return true
		}
	}
	return false
}

// listedRecords mirrors ts/src/utility.ts: lists of one item schema read the
// one the example fills, else the first by name past errors or messages.
func listedRecords(resprops map[string]any, example any) string {
	lists := slices.DeleteFunc(recordLists(resprops), func(k string) bool { return isTroubleList(resprops, k) })
	if len(lists) == 0 {
		return openList(resprops)
	}
	if len(lists) == 1 {
		return lists[0]
	}

	ref, same := "", true
	for i, k := range lists {
		r := safeStr(listItems(resprops[k])["x-ref"])
		if i == 0 {
			ref = r
		} else if r != ref {
			same = false
		}
	}
	if same && ref != "" {
		ex, _ := example.(map[string]any)
		var filled []string
		for _, k := range lists {
			if arr, ok := ex[k].([]any); ok && 0 < len(arr) {
				filled = append(filled, k)
			}
		}
		if len(filled) == 1 {
			return filled[0]
		}
	}

	for _, k := range lists {
		single := k
		if strings.HasSuffix(strings.ToLower(k), "s") {
			single = k[:len(k)-1]
		}
		if !isPageMetaProp(k) && !isEnvelopeStatusProp(k) && !isEnvelopeStatusProp(single) {
			return k
		}
	}
	return lists[0]
}

// openList mirrors ts/src/utility.ts: the one array of a page that does not say
// what it holds, as OpenAQ's `results`.
func openList(resprops map[string]any) string {
	for _, key := range sortedKeys(resprops) {
		if islist, _ := propIsList(resprops[key]); !islist {
			continue
		}
		if isStatusWord(key) || !holdsPage(resprops) {
			return ""
		}
		for k := range listItems(resprops[key]) {
			if k != "items" && !annotationKeys[k] {
				return ""
			}
		}
		return key
	}
	return ""
}

func singleEnvelope(resprops map[string]any, opname string) string {
	if len(resprops) == 0 {
		return ""
	}

	structured := make([]string, 0, len(resprops))
	for _, k := range sortedKeys(resprops) {
		if !isEntityWrapperProp(resprops[k]) ||
			(opname == "list" && (isTroubleList(resprops, k) || isIncluded(resprops, k))) {
			continue
		}
		structured = append(structured, k)
	}

	// Mirrors ts/src/utility.ts: a page's own metadata object is not a second
	// candidate beside its records, though a list under such a name is records.
	if opname == "list" {
		records := make([]string, 0, len(structured))
		for _, k := range structured {
			if islist, _ := propIsList(resprops[k]); !isPageMetaProp(k) || islist {
				records = append(records, k)
			}
		}
		if len(records) == 1 && isRecordList(resprops[records[0]]) {
			structured = records
		} else if !holdsOwnData(resprops) || holdsPagePosition(resprops) {
			// Mirrors ts/src/utility.ts: a page with no data of its own, or one
			// that says where it is in the paging, reads its one list of records
			// past a scalar list, an object or a scalar of its own.
			lists := make([]string, 0, len(records))
			for _, k := range records {
				if isRecordList(resprops[k]) {
					lists = append(lists, k)
				}
			}
			if len(lists) == 1 {
				structured = lists
			}
		}
	} else {
		// Mirrors ts/src/utility.ts: a single item may carry the metadata
		// object a page does.
		items := make([]string, 0, len(structured))
		for _, k := range structured {
			if !isItemMetaProp(resprops, k) {
				items = append(items, k)
			}
		}
		if len(items) == 1 {
			structured = items
		}
	}
	if len(structured) != 1 {
		return ""
	}

	key := structured[0]
	prop := resprops[key]

	islist, known := propIsList(prop)
	if !known || islist != (opname == "list") || (!islist && errorsNameRE.MatchString(key)) {
		return ""
	}

	// Mirrors ts/src/utility.ts: a list of values beside data of the object's
	// own is one of its fields.
	if islist && !isRecordList(prop) && holdsOwnData(resprops) && !holdsPagePosition(resprops) {
		return ""
	}

	// Mirrors ts/src/utility.ts: beside an `id` or other data, one object is
	// the record's own. A single item sits beside status, paging or its
	// metadata.
	if !islist {
		for _, k := range sortedKeys(resprops) {
			if k != key && !isItemMetaProp(resprops, k) &&
				!isEnvelopeStatusProp(k) && !isEnvelopePagingProp(k) {
				return ""
			}
		}
	}

	return key
}

// ENVELOPE_STATUS_PROPS mirrors ts/src/utility.ts.
var ENVELOPE_STATUS_PROPS = map[string]bool{
	"success": true, "status": true, "ok": true, "message": true, "code": true,
	"error": true, "errorcode": true, "errormessage": true, "requestid": true,
	"timestamp": true, "took": true, "version": true, "apiversion": true,
	"warning": true,
}

// odataNameRE mirrors ts/src/utility.ts: the names OData keeps for what
// describes an answer, such as `@odata.count`.
var odataNameRE = regexp.MustCompile(`(?i)@[a-z]+\.|^odata\.`)

func isEnvelopeStatusProp(name string) bool {
	return odataNameRE.MatchString(name) || ENVELOPE_STATUS_PROPS[pageNorm(name)]
}

// ENVELOPE_PAGING_PROPS mirrors ts/src/utility.ts.
var ENVELOPE_PAGING_PROPS = map[string]bool{
	"count": true, "total": true, "totalcount": true, "totalhits": true, "totalitems": true,
	"totalpages": true, "totalresults": true, "page": true, "pages": true, "pagecount": true,
	"pagenumber": true, "pagesize": true, "size": true, "perpage": true, "limit": true, "offset": true,
	"cursor": true, "next": true, "nextcursor": true, "nextpage": true, "nextpagetoken": true,
	"nexttoken": true, "nexturl": true, "previous": true, "prev": true, "previouscursor": true,
	"prevcursor": true, "previouspage": true, "prevpage": true, "previousurl": true,
	"prevurl": true, "hasmore": true, "hasnext": true, "hasprevious": true, "object": true,
	"url": true, "currentpage": true, "marker": true, "nextmarker": true, "prevmarker": true,
	"pagetoken": true, "istruncated": true, "maxitems": true, "maxresults": true, "position": true,
	"totalelements": true, "totalentries": true, "totalrecords": true,
}

// isRecordList mirrors ts/src/utility.ts: a list whose items are objects.
func isRecordList(prop any) bool {
	islist, _ := propIsList(prop)
	return islist && isObjectSchema(listItems(prop))
}

// holdsMap reports whether a schema is one of those it is read within. A schema
// composed of itself says nothing where it is met again.
func holdsMap(within []map[string]any, sch map[string]any) bool {
	for _, one := range within {
		if reflect.ValueOf(one).Pointer() == reflect.ValueOf(sch).Pointer() {
			return true
		}
	}
	return false
}

// isObjectSchema mirrors ts/src/utility.ts: an object, or a composition with
// a branch that is one.
func isObjectSchema(schema any) bool {
	return isObjectWithin(schema, nil)
}

func isObjectWithin(schema any, within []map[string]any) bool {
	sch, _ := schema.(map[string]any)
	if sch == nil || holdsMap(within, sch) {
		return false
	}
	if sch["$ref"] != nil || sch["properties"] != nil || sch["type"] == "object" {
		return true
	}
	for _, k := range []string{"allOf", "oneOf", "anyOf"} {
		parts, _ := sch[k].([]any)
		for _, part := range parts {
			if isObjectWithin(part, append(within, sch)) {
				return true
			}
		}
	}
	return false
}

// PAGE_META_PROPS mirrors ts/src/utility.ts.
var PAGE_META_PROPS = map[string]bool{
	"meta": true, "metadata": true, "pagination": true, "paging": true, "pageinfo": true,
	"links": true,
}

func isPageMetaProp(name string) bool {
	return PAGE_META_PROPS[pageNorm(name)]
}

// ITEM_META_PROPS mirrors ts/src/utility.ts: the metadata a single item may
// carry.
var ITEM_META_PROPS = map[string]bool{"meta": true, "metadata": true, "links": true, "info": true, "jsonapi": true}

// isItemMetaProp mirrors ts/src/utility.ts: a list under a metadata name is
// records, as it is on a page.
func isItemMetaProp(resprops map[string]any, name string) bool {
	islist, _ := propIsList(resprops[name])
	return ITEM_META_PROPS[pageNorm(name)] && !islist
}

// standsAlone mirrors ts/src/utility.ts: whether only status, paging and
// metadata stand beside a member, whatever shape they have.
func standsAlone(resprops map[string]any, name string) bool {
	for k := range resprops {
		if k != name && !isStatusWord(k) && !isEnvelopePageProp(k) &&
			!ITEM_META_PROPS[pageNorm(k)] {
			return false
		}
	}
	return true
}

var pluralTailRE = regexp.MustCompile(`(?i)s$`)

func isStatusWord(name string) bool {
	return isEnvelopeStatusProp(name) || isEnvelopeStatusProp(pluralTailRE.ReplaceAllString(name, ""))
}

var wrapperNameRE = regexp.MustCompile(`(?i)^(data|results?|response|body|payload)$`)

// REQUEST_PROPS and REPEATED_PROPS mirror ts/src/utility.ts: what describes the
// request beside a record under a wrapper's name, and what repeats it beside
// `data`.
var REQUEST_PROPS = map[string]bool{
	"currenttime": true, "errordescription": true, "httpcode": true, "iserror": true, "msg": true,
	"responsecode": true, "responseexception": true, "responsemsg": true,
	"responsemessage": true, "responsestatus": true, "resultcode": true, "resultmessage": true,
	"returncode": true, "returnmessage": true, "servertime": true, "statuscode": true,
	"statusmessage": true, "statusreason": true, "statustext": true, "timeexec": true,
	"timeserver": true,
}
var REPEATED_PROPS = map[string]bool{
	"action": true, "operation": true, "resource": true, "result": true, "service": true,
}

// lessRequestProps mirrors ts/src/utility.ts: what answers one record, less
// what describes the request, where a member could be the record.
func lessRequestProps(resprops map[string]any) map[string]any {
	wrapper := ""
	for _, k := range sortedKeys(resprops) {
		if wrapperNameRE.MatchString(k) && isObjectSchema(resprops[k]) {
			wrapper = k
			break
		}
	}
	describes := func(k string) bool {
		if isIncluded(resprops, k) {
			return true
		}
		if islist, _ := propIsList(resprops[k]); islist {
			return isStatusWord(k)
		}
		if wrapper == "" || isObjectSchema(resprops[k]) {
			return false
		}
		name := pageNorm(k)
		return REQUEST_PROPS[name] || (strings.EqualFold(wrapper, "data") && REPEATED_PROPS[name])
	}

	kept, record := map[string]any{}, false
	for k, prop := range resprops {
		if describes(k) {
			continue
		}
		kept[k] = prop
		record = record || (isEntityWrapperProp(prop) && !errorsNameRE.MatchString(k) && !isItemMetaProp(resprops, k))
	}
	if !record {
		return resprops
	}
	return kept
}

// PAGE_POSITION_PROPS mirrors ts/src/utility.ts: the paging names that say
// where a page is, rather than how many records there are.
var PAGE_POSITION_PROPS = map[string]bool{
	"page": true, "pages": true, "pagenumber": true, "currentpage": true, "totalpages": true,
	"offset": true, "cursor": true, "next": true, "nextcursor": true, "nextpage": true,
	"nextpagetoken": true, "nexttoken": true, "nexturl": true, "previous": true, "prev": true,
	"previouscursor": true, "prevcursor": true, "previouspage": true, "prevpage": true,
	"previousurl": true, "prevurl": true, "hasmore": true, "hasnext": true, "hasprevious": true,
	"nextmarker": true, "prevmarker": true, "pagetoken": true, "startat": true, "startindex": true,
	"nextlink": true, "prevlink": true, "previouslink": true,
}

func isPagePositionProp(name string) bool {
	return PAGE_POSITION_PROPS[pageNorm(name)]
}

func holdsPagePosition(resprops map[string]any) bool {
	for k, v := range resprops {
		islist, _ := propIsList(v)
		if isPagePositionProp(k) && !isObjectSchema(v) && !islist {
			return true
		}
	}
	return false
}

var envelopePagingSepRE = regexp.MustCompile(`[_-]`)

func pageNorm(name string) string {
	return envelopePagingSepRE.ReplaceAllString(strings.ToLower(name), "")
}

func isEnvelopePagingProp(name string) bool {
	return ENVELOPE_PAGING_PROPS[pageNorm(name)]
}

// isEnvelopePageProp mirrors ts/src/utility.ts: paging, the page's own
// metadata, or a count that describes the page.
func isEnvelopePageProp(name string) bool {
	return isEnvelopePagingProp(name) || isPageMetaProp(name) ||
		(countNameRE.MatchString(name) && !accountNameRE.MatchString(name))
}

var countNameRE = regexp.MustCompile(`(?i)count$`)
var accountNameRE = regexp.MustCompile(`(?i)(ac|dis)count$`)

var idFieldRE = regexp.MustCompile(`^(id|ID|Id)$|_(id|ID)$|[a-z0-9](Id|ID)$`)

// listingProps mirrors ts/src/utility.ts: the array properties that list a
// response's records, none where the response is a record that holds lists.
func listingProps(resprops map[string]any, pathStr string) []string {
	lists := []string{}
	plain := []string{}
	for _, k := range sortedKeys(resprops) {
		sch, _ := resprops[k].(map[string]any)
		if !statesArray(sch) || isTroubleList(resprops, k) || isIncluded(resprops, k) {
			continue
		}
		lists = append(lists, k)
		if safeStr(sch["type"]) == "array" {
			plain = append(plain, k)
		}
	}
	arrays := plain
	if len(lists) == 1 && isRecordList(resprops[lists[0]]) && !holdsOwnData(resprops) {
		arrays = lists
	}
	if len(arrays) == 0 {
		return arrays
	}
	own := 0
	id := false
	for _, k := range sortedKeys(resprops) {
		islist, _ := propIsList(resprops[k])
		if !isObjectSchema(resprops[k]) && !islist && !isEnvelopeStatusProp(k) && !isEnvelopePageProp(k) {
			own++
			id = id || idFieldRE.MatchString(k)
		}
	}
	last := ""
	for _, part := range guideParts(pathStr) {
		if !isParam(part) {
			last = part
		}
	}
	lit := Snakify(last)
	if lit != "" && Depluralize(lit) == lit && 3 <= own && id {
		return []string{}
	}
	return arrays
}

// holdsOwnData mirrors ts/src/utility.ts: a property that is neither an
// object nor a list, and neither status nor paging, is the response's own data.
func holdsOwnData(resprops map[string]any) bool {
	for k, v := range resprops {
		islist, _ := propIsList(v)
		if !isObjectSchema(v) && !islist && !isEnvelopeStatusProp(k) && !isEnvelopePageProp(k) {
			return true
		}
	}
	return false
}

// envelopeItemRef mirrors ts/src/utility.ts: the resolved reference of the
// record strictEnvelopeProp unwraps to.
func envelopeItemRef(schema any, opname string) string {
	sch, _ := schema.(map[string]any)
	props, _ := sch["properties"].(map[string]any)
	key := strictEnvelopeProp(props, opname)
	if key == "" {
		return ""
	}

	prop, _ := props[key].(map[string]any)
	islist, _ := propIsList(prop)

	item := prop
	if islist {
		item, _ = prop["items"].(map[string]any)
	}
	if !isRecordSchema(item) {
		return ""
	}

	xref, _ := item["x-ref"].(string)
	return xref
}

// strictEnvelopeProp mirrors ts/src/utility.ts: an envelope has no `id`, a
// page holds nothing beside its records but paging, and a single-item
// envelope holds nothing beside the item.
func strictEnvelopeProp(props map[string]any, opname string) string {
	key := envelopeProp(props, opname)
	if key == "" || props["id"] != nil {
		return ""
	}

	islist, _ := propIsList(props[key])
	for _, k := range sortedKeys(props) {
		if k != key && (!islist || !isEnvelopePageProp(k)) {
			return ""
		}
	}

	return key
}

// composedEnvelopeProp mirrors ts/src/utility.ts: the envelope of a schema
// composed with allOf, held to the strict rules unless it is a page with no
// data of its own.
func composedEnvelopeProp(schema any, opname string) string {
	sch, _ := schema.(map[string]any)
	if _, ok := sch["allOf"].([]any); !ok {
		return ""
	}
	props := mergedProperties(sch)
	if opname != "list" {
		return strictEnvelopeProp(lessRequestProps(props), opname)
	}
	if props != nil && (!holdsOwnData(props) || (props["id"] == nil && holdsPagePosition(props))) {
		return envelopeProp(props, opname)
	}
	return strictEnvelopeProp(props, opname)
}

// pageRecords mirrors ts/src/utility.ts: the list of records a page response
// holds, the response itself or the one list a list unwraps beside nothing but
// status, paging and page metadata; nil when it answers no page. beside is
// isEnvelopePageProp where the TypeScript leaves it out.
func pageRecords(schema any, beside func(string) bool) map[string]any {
	sch, _ := schema.(map[string]any)
	if sch == nil {
		return nil
	}
	if islist, known := propIsList(sch); known && islist {
		if isRecordList(sch) {
			return sch
		}
		return nil
	}

	key := ""
	if own, ok := sch["properties"].(map[string]any); ok && own != nil {
		key = envelopeProp(own, "list")
	}
	if key == "" {
		key = composedEnvelopeProp(sch, "list")
	}
	props := mergedProperties(sch)
	if key == "" || props == nil || props["id"] != nil || !isRecordList(props[key]) {
		return nil
	}

	for _, k := range sortedKeys(props) {
		if k != key && !beside(k) && !isEnvelopeStatusProp(k) {
			return nil
		}
	}
	records, _ := props[key].(map[string]any)
	return records
}

// answersPage mirrors ts/src/utility.ts: records written as a union with null
// are what one record holds.
func answersPage(schema any) bool {
	records := pageRecords(schema, isPageProp)
	for _, key := range []string{"oneOf", "anyOf"} {
		members, _ := records[key].([]any)
		for _, member := range members {
			if m, _ := member.(map[string]any); m["type"] == "null" {
				return false
			}
		}
	}
	return records != nil
}

// holdsPage mirrors ts/src/utility.ts: one list beside nothing but status,
// paging and the page's own metadata is a page, whatever its items are.
func holdsPage(props map[string]any) bool {
	var lists []string
	for _, k := range sortedKeys(props) {
		if islist, known := propIsList(props[k]); known && islist {
			lists = append(lists, k)
		}
	}
	if 1 != len(lists) {
		return false
	}
	for k := range props {
		if k != lists[0] && !isPageProp(k) && !isEnvelopeStatusProp(k) {
			return false
		}
	}
	return true
}

// isPageProp mirrors ts/src/utility.ts: what a page states beside its records.
func isPageProp(name string) bool {
	return isEnvelopePageProp(name) || isPagePositionProp(name) || isPageRoleName(name)
}

// pageRoles mirrors ts/src/utility.ts PAGE_ROLES: the names that hold each
// part of a page's metadata, preferred first.
var pageRoles = []struct {
	role  string
	names []string
}{
	{"total", []string{"total", "totalcount", "totalresults", "totalitems", "totalhits", "totalelements",
		"totalentries", "totalrecords", "totalrecordcount", "totalrowcount", "totalrows", "totalsize",
		"itemstotal", "count"}},
	{"cursor", []string{"nextcursor", "cursor", "nextpagetoken", "nexttoken", "endcursor", "nextmarker",
		"nextcontinuationtoken", "continuationtoken", "continue", "skiptoken", "pagetoken", "marker"}},
	{"more", []string{"hasmore", "hasnext", "hasnextpage", "hasmoreresults", "istruncated"}},
	{"next", []string{"next", "nexturl", "nextlink", "nextpageurl", "nextpageuri", "nextpagelink", "nextpageapi",
		"nexthref", "nexturi", "@odata.nextlink", "odata.nextlink"}},
	{"pages", []string{"totalpages", "pagecount", "lastpage", "numpages", "pages", "pagestotal", "pagetotal"}},
	{"size", []string{"pagesize", "perpage", "itemsperpage", "limit", "resultsperpage", "pagelen"}},
}

// pageHolderRE mirrors ts/src/utility.ts: the objects beside its records that
// can hold a page's metadata.
var pageHolderRE = regexp.MustCompile(`^(meta|links|page|range)$|(metadata|pagination|paging|page(info|meta|details))$`)

// describesAnswer mirrors ts/src/utility.ts: whether a value beside one record
// says how the request went, how long it took, or what page it is.
func describesAnswer(resprops map[string]any, name string) bool {
	norm := pageNorm(name)
	return isStatusWord(name) || isPageProp(name) || isItemMetaProp(resprops, name) || pageHolderRE.MatchString(norm) ||
		REQUEST_PROPS[norm] || norm == "stat" || norm == "duration" || lessRequestProps(resprops)[name] == nil
}

// pageNumberParams, pageSizeParams, plainSizeParams and pageCursorParams mirror
// ts/src/utility.ts: the parameters that take a page back, preferred first.
var pageNumberParams = []string{"page", "pagenumber", "pageno", "pagenum", "currentpage", "page[number]"}
var pageSizeParams = []string{"limit", "perpage", "pagesize", "page[size]", "page[limit]", "maxresults", "maxitems",
	"itemsperpage", "resultsperpage", "pagelimit", "$top"}
var plainSizeParams = []string{"size", "count", "take", "top", "rows", "max"}
var pageCursorParams = []string{"cursor", "pagetoken", "nextpagetoken", "nexttoken", "nextcursor", "paginationtoken",
	"continuationtoken", "continue", "marker", "startcursor", "startingafter", "after", "$skiptoken", "skiptoken",
	"starttoken", "startingtoken", "exclusivestartkey", "startkey", "bookmark", "scrollid", "token"}

func isPageRoleName(name string) bool {
	norm := pageNorm(name)
	for _, r := range pageRoles {
		for _, n := range r.names {
			if n == norm {
				return true
			}
		}
	}
	return false
}

// holdsLink mirrors ts/src/utility.ts: HAL and JSON:API can write a link as an
// object that holds its URL.
func holdsLink(schema any) bool {
	props := mergedProperties(schema)
	for _, k := range []string{"href", "url"} {
		if v := props[k]; v != nil && !isObjectSchema(v) {
			if islist, known := propIsList(v); known && !islist {
				return true
			}
		}
	}
	sch, _ := schema.(map[string]any)
	for _, k := range []string{"oneOf", "anyOf"} {
		branches, _ := sch[k].([]any)
		for _, branch := range branches {
			if holdsLink(branch) {
				return true
			}
		}
	}
	return false
}

// pageTransform mirrors ts/src/utility.ts: where a page keeps its total, the
// cursor or link to the page after it, whether there is one, how many pages
// there are and how many records each holds, as body paths; nil when it keeps
// none of them. The records of a page may stand in an outer envelope.
func pageTransform(props map[string]any, records string, outer *answerEnvelope) map[string]any {
	if props == nil {
		return nil
	}
	type level struct {
		at      string
		props   map[string]any
		records string
		counts  bool
	}
	around := func(at string, props map[string]any, records string) []level {
		rest := map[string]any{}
		for k, v := range props {
			if !isPageRoleName(k) {
				rest[k] = v
			}
		}
		levels := []level{{at, props, records, !holdsOwnData(rest)}}
		for _, k := range sortedKeys(props) {
			if k == records || !pageHolderRE.MatchString(pageNorm(k)) {
				continue
			}
			if meta := mergedProperties(props[k]); meta != nil {
				levels = append(levels, level{at + k + ".", meta, "", true})
			}
		}
		return levels
	}
	levels := around("", props, records)
	if outer != nil {
		levels = append(around(outer.key+".", props, records), around("", outer.body, outer.key)...)
	}
	find := func(name string, role string) string {
		for _, lv := range levels {
			if name == "count" && !lv.counts {
				continue
			}
			for _, k := range sortedKeys(lv.props) {
				islist, known := propIsList(lv.props[k])
				if k != lv.records && name == pageNorm(k) && known && !islist &&
					(!isObjectSchema(lv.props[k]) || (role == "next" && holdsLink(lv.props[k]))) {
					return "`body." + lv.at + k + "`"
				}
			}
		}
		return ""
	}
	page := map[string]any{}
	for _, r := range pageRoles {
		for _, name := range r.names {
			if path := find(name, r.role); path != "" {
				page[r.role] = path
				break
			}
		}
	}
	if len(page) == 0 {
		return nil
	}
	return page
}

// pageParams mirrors ts/src/utility.ts: the declared parameters that ask for a
// page, where they have another name than `page`, `limit` and `cursor`, and the
// number of the first page, where it is zero.
func pageParams(declared map[string]any, page map[string]any) map[string]any {
	names := sortedKeys(declared)
	find := func(name string) string {
		for _, k := range names {
			if name != "" && name == pageNorm(k) {
				return k
			}
		}
		return ""
	}
	kinds := func(k string) []any {
		prop, _ := declared[k].(map[string]any)
		types, islist := prop["type"].([]any)
		if !islist {
			types = []any{prop["type"]}
		}
		var out []any
		for _, t := range types {
			if t != nil && t != "null" {
				out = append(out, t)
			}
		}
		return out
	}
	first := func(among []string, fits func(kind any) bool, typed bool) string {
		for _, name := range among {
			k := find(name)
			if k == "" {
				continue
			}
			held := kinds(k)
			if (typed && len(held) == 0) || slices.ContainsFunc(held, func(kind any) bool { return !fits(kind) }) {
				continue
			}
			return k
		}
		return ""
	}
	single := func(kind any) bool { return kind != "array" && kind != "object" && kind != "boolean" }
	whole := func(kind any) bool { return kind == "integer" || kind == "number" }

	number := first(pageNumberParams, single, false)
	given, cursor := "", ""
	place, token := page["cursor"].(string)
	if !token {
		place, _ = page["next"].(string)
	}
	if place != "" {
		place = strings.ReplaceAll(place, "`", "")
		given = pageNorm(place[strings.LastIndex(place, ".")+1:])
	}
	var known []string
	for _, name := range pageCursorParams {
		if find(name) != "" {
			known = append(known, name)
		}
	}
	if given != "" {
		cursor = find(given)
		if cursor == "" && token {
			cursor = find(strings.TrimPrefix(given, "next"))
		}
		if cursor == "" && len(known) == 1 {
			cursor = find(known[0])
		}
	}
	size := first(pageSizeParams, single, false)
	if size == "" && (number != "" || 0 < len(known) || find("offset") != "" || find("skip") != "") {
		size = first(plainSizeParams, whole, true)
	}

	param := map[string]any{}
	for part, k := range map[string]string{"page": number, "limit": size, "cursor": cursor} {
		if k != "" && part != k {
			param[part] = k
		}
	}
	out := map[string]any{}
	if 0 < len(param) {
		out["param"] = param
	}
	prop, _ := declared[number].(map[string]any)
	start := prop["default"]
	if start == nil {
		start = prop["minimum"]
	}
	if start != nil && fmt.Sprint(start) == "0" {
		out["start"] = 0
	}
	return out
}

// answersRecordMap mirrors ts/src/utility.ts: an object whose entries are
// records under keys of the API's choosing, with no properties of its own.
func answersRecordMap(schema any) bool {
	sch, _ := schema.(map[string]any)
	if sch == nil {
		return false
	}
	if t, has := sch["type"]; has && t != nil && t != "object" {
		return false
	}
	if 0 < len(mergedProperties(sch)) {
		return false
	}
	entry := sch["additionalProperties"]
	if islist, known := propIsList(entry); known && islist {
		return false
	}
	return isObjectSchema(entry)
}

// mergedProperties mirrors ts/src/utility.ts: the properties of a schema and
// its allOf members, the first declaration of a name winning, without writing
// to the shared parsed nodes.
func mergedProperties(schema any) map[string]any {
	var out map[string]any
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

		if props, ok := m["properties"].(map[string]any); ok {
			for _, key := range sortedKeys(props) {
				if out == nil {
					out = map[string]any{}
				}
				if _, has := out[key]; !has {
					out[key] = props[key]
				}
			}
		}

		if allOf, ok := m["allOf"].([]any); ok {
			for _, member := range allOf {
				visit(member)
			}
		}
	}

	visit(schema)
	return out
}

// mergedRequired mirrors ts/src/utility.ts: the names a schema or one of its
// allOf members requires.
func mergedRequired(schema any) map[string]bool {
	out := map[string]bool{}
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

		if names, ok := m["required"].([]any); ok {
			for _, name := range names {
				if s, ok := name.(string); ok {
					out[s] = true
				}
			}
		}

		if allOf, ok := m["allOf"].([]any); ok {
			for _, member := range allOf {
				visit(member)
			}
		}
	}

	visit(schema)
	return out
}

func isRecordSchema(schema map[string]any) bool {
	return schema != nil && (schema["properties"] != nil || schema["allOf"] != nil ||
		safeStr(schema["type"]) == "object")
}

func propIsList(schema any) (bool, bool) {
	return isListWithin(schema, nil)
}

var shapeKeys = []string{
	"$ref", "properties", "additionalProperties", "items", "allOf", "oneOf", "anyOf", "enum", "const",
}

// shapedMembers mirrors ts/src/utility.ts: the members of a composition that
// state a shape, not a description beside a list nor the null of an optional one.
func shapedMembers(sch map[string]any) ([]any, bool) {
	members, ok := sch["allOf"].([]any)
	if !ok {
		members, ok = sch["oneOf"].([]any)
	}
	if !ok {
		members, ok = sch["anyOf"].([]any)
	}
	if !ok {
		return nil, false
	}
	shaped := []any{}
	for _, member := range members {
		m, _ := member.(map[string]any)
		if m["type"] != nil && m["type"] != "null" || m["type"] == nil &&
			slices.ContainsFunc(shapeKeys, func(key string) bool { return m[key] != nil }) {
			shaped = append(shaped, member)
		}
	}
	if len(shaped) == 0 {
		return members, true
	}
	return shaped, true
}

func isListWithin(schema any, within []map[string]any) (bool, bool) {
	sch, ok := schema.(map[string]any)
	if !ok || sch == nil || holdsMap(within, sch) {
		return false, false
	}

	if members, ok := shapedMembers(sch); ok {
		first, known := false, false
		for i, member := range members {
			islist, sure := isListWithin(member, append(within, sch))
			if i == 0 {
				first, known = islist, sure
			}
			if !known || !sure || islist != first {
				return false, false
			}
		}
		return first, known
	}

	return sch["items"] != nil || onlyType(sch["type"]) == "array", true
}

// statesArray mirrors ts/src/utility.ts: some definitions write `items` on an
// object, so only the type says array.
func statesArray(schema any) bool {
	return statesArrayWithin(schema, nil)
}

func statesArrayWithin(schema any, within []map[string]any) bool {
	sch, _ := schema.(map[string]any)
	if sch == nil || holdsMap(within, sch) {
		return false
	}
	if onlyType(sch["type"]) == "array" {
		return true
	}
	members, _ := shapedMembers(sch)
	for _, member := range members {
		if !statesArrayWithin(member, append(within, sch)) {
			return false
		}
	}
	return len(members) > 0
}

// onlyType is the one type a schema's `type` names beside any null, else "".
func onlyType(t any) string {
	list, ok := t.([]any)
	if !ok {
		return safeStr(t)
	}
	only := ""
	for _, one := range list {
		if one == "null" {
			continue
		}
		if only != "" {
			return ""
		}
		only = safeStr(one)
	}
	return only
}

func isAnyObject(schema map[string]any) bool {
	for k := range schema {
		if !annotationKeys[k] && (k != "type" || safeStr(schema[k]) != "object") {
			return false
		}
	}
	return true
}

// listItems mirrors ts/src/utility.ts: the items of the list a schema stands
// for, or a choice between those of several lists of different components. A
// list of any object says nothing beside another.
func listItems(schema any) map[string]any {
	return listItemsWithin(schema, nil)
}

func listItemsWithin(schema any, within []map[string]any) map[string]any {
	sch, ok := schema.(map[string]any)
	if !ok || sch == nil || holdsMap(within, sch) {
		return nil
	}
	if sch["items"] != nil {
		items, _ := sch["items"].(map[string]any)
		return items
	}
	members, _ := shapedMembers(sch)
	lists, found := []any{}, []any{}
	for _, member := range members {
		if items := listItemsWithin(member, append(within, sch)); items != nil {
			lists = append(lists, items)
			if !isAnyObject(items) {
				found = append(found, items)
			}
		}
	}
	if len(lists) == 0 {
		return nil
	}
	if len(found) == 0 {
		found = lists
	}
	first, _ := found[0].(map[string]any)
	ref := first["x-ref"]
	for _, items := range found[1:] {
		if ref == nil || items.(map[string]any)["x-ref"] != ref {
			return map[string]any{"oneOf": found}
		}
	}
	return first
}

// What an allOf member holds when it only describes. The siblings of a $ref
// are ignored in OpenAPI 3.0, so a property describes one in an allOf.
var annotationKeys = map[string]bool{
	"description": true, "title": true, "example": true, "nullable": true, "deprecated": true,
}

var scalarTypes = map[string]bool{"string": true, "integer": true, "number": true, "boolean": true}

// An allOf of one scalar and annotations is that scalar, under the
// annotations and then the property's own keys. Any other allOf is kept.
func collapseScalarAllOf(property map[string]any) map[string]any {
	members, ok := property["allOf"].([]any)
	if !ok {
		return property
	}

	var valued []any
	var notes []map[string]any
	for _, member := range members {
		if note, ok := annotation(member); ok {
			notes = append(notes, note)
		} else {
			valued = append(valued, member)
		}
	}
	if len(valued) != 1 {
		return property
	}
	scalar, ok := valued[0].(map[string]any)
	if !ok || !isScalarSchema(scalar) {
		return property
	}

	out := map[string]any{}
	for k, v := range scalar {
		out[k] = v
	}
	for _, note := range notes {
		for k, v := range note {
			out[k] = v
		}
	}
	for k, v := range property {
		if k != "allOf" {
			out[k] = v
		}
	}
	return out
}

func annotation(member any) (map[string]any, bool) {
	m, ok := member.(map[string]any)
	if !ok || m == nil {
		return nil, false
	}
	for k := range m {
		if !annotationKeys[k] {
			return nil, false
		}
	}
	return m, true
}

func isScalarSchema(schema map[string]any) bool {
	for _, k := range []string{"allOf", "oneOf", "anyOf"} {
		if schema[k] != nil {
			return false
		}
	}
	var types []any
	switch t := schema["type"].(type) {
	case []any:
		types = t
	default:
		types = []any{t}
	}
	var named []string
	for _, t := range types {
		if s, ok := t.(string); ok && s != "null" {
			named = append(named, s)
		} else if !ok {
			named = append(named, "")
		}
	}
	return len(named) == 1 && scalarTypes[named[0]]
}

// mayBeScalar mirrors ts/src/utility.ts: a property that may hold a scalar
// refers to the record it may hold instead.
func mayBeScalar(propSchema any) bool {
	prop, _ := propSchema.(map[string]any)
	prop = collapseScalarAllOf(prop)
	types, ok := prop["type"].([]any)
	if !ok {
		types = []any{prop["type"]}
	}
	for _, t := range types {
		if scalarTypes[safeStr(t)] {
			return true
		}
	}
	for _, key := range []string{"oneOf", "anyOf"} {
		branches, _ := prop[key].([]any)
		for _, branch := range branches {
			if b, ok := branch.(map[string]any); ok && isScalarSchema(collapseScalarAllOf(b)) {
				return true
			}
		}
	}
	return false
}

// isEntityWrapperProp reports whether a response property "wraps" the entity:
// a structured value that could contain it, such as an object, an array, a
// $ref, or a composition that could hold one. A scalar that shares the
// entity's name is a field, however it is composed. Mirrors ts/src/utility.ts.
func isEntityWrapperProp(propSchema any) bool {
	prop, ok := propSchema.(map[string]any)
	if !ok || prop == nil {
		return false
	}
	prop = collapseScalarAllOf(prop)
	if prop["$ref"] != nil {
		return true
	}
	if prop["properties"] != nil ||
		prop["items"] != nil ||
		prop["allOf"] != nil ||
		holdsStructuredBranch(prop["oneOf"]) ||
		holdsStructuredBranch(prop["anyOf"]) {
		return true
	}
	t := safeStr(prop["type"])
	return t == "object" || t == "array"
}

// A null branch only makes a union of scalars nullable.
func holdsStructuredBranch(branches any) bool {
	if branches == nil {
		return false
	}
	list, ok := branches.([]any)
	if !ok || len(list) == 0 {
		return true
	}
	for _, branch := range list {
		b, ok := branch.(map[string]any)
		if !ok || (!isScalarSchema(b) && safeStr(b["type"]) != "null") {
			return true
		}
	}
	return false
}

// bodyRequestTransform mirrors ts/src/utility.ts: a body wraps the record
// under the entity's name only when that is all it holds, else a closed body
// is its own properties.
func bodyRequestTransform(schema any, names ...string) any {
	sch, _ := schema.(map[string]any)
	if sch == nil {
		return nil
	}
	props, _ := sch["properties"].(map[string]any)
	for _, name := range names {
		if name != "" && isEntityWrapperProp(props[name]) && len(props) == 1 {
			return map[string]any{name: "`reqdata`"}
		}
	}
	if body := closedBodyTransform(schema); body != nil {
		return body
	}
	return nil
}

func closedBodyTransform(schema any) map[string]any {
	sch, ok := schema.(map[string]any)
	if !ok || sch == nil {
		return nil
	}

	ap, ok := sch["additionalProperties"].(bool)
	if !ok || ap {
		return nil
	}

	props, _ := sch["properties"].(map[string]any)
	if len(props) == 0 {
		return nil
	}

	out := map[string]any{}
	for name := range props {
		out[name] = "`reqdata." + Canonize(NormalizeFieldName(name)) + "`"
	}
	return out
}

// requestWrapperOf mirrors ts/src/utility.ts: the key a request transform
// sends the whole record under, else "".
func requestWrapperOf(req any) string {
	m, ok := req.(map[string]any)
	if !ok || len(m) != 1 {
		return ""
	}
	for key, val := range m {
		if s, ok := val.(string); ok && s == "`reqdata`" {
			return key
		}
	}
	return ""
}

func unionList(schema any) []any {
	sch, _ := schema.(map[string]any)
	list := sch["oneOf"]
	if list == nil {
		list = sch["anyOf"]
	}
	branches, _ := list.([]any)
	return branches
}

func sameList(a []any, b []any) bool {
	return len(a) > 0 && len(a) == len(b) && &a[0] == &b[0]
}

func UntaggedUnionBranches(schema any) int {
	sch, ok := schema.(map[string]any)
	if !ok || sch == nil {
		return 0
	}
	if sch["discriminator"] != nil {
		return 0
	}
	branches := unionList(sch)
	if len(branches) < 2 {
		return 0
	}
	real := 0
	for _, b := range branches {
		bm, _ := b.(map[string]any)
		if b != nil && safeStr(bm["type"]) != "null" {
			real++
		}
	}
	if real < 2 {
		return 0
	}
	return real
}

// UnionScan is the widest untagged union reachable from a field schema.
type UnionScan struct {
	Count    int `json:"count"`
	Branches int `json:"branches"`
	Depth    int `json:"depth"`
}

const maxUnionScanDepth = 64

func ScanUntaggedUnion(schema any) *UnionScan {
	found := &UnionScan{}
	seen := map[uintptr]bool{}
	own := unionList(schema)

	// Level by level, so a shared schema counts at its least depth in any key order.
	level := []any{schema}
	for depth := 0; len(level) > 0 && depth <= maxUnionScanDepth; depth++ {
		next := []any{}
		for _, node := range level {
			if list, ok := node.([]any); ok {
				next = append(next, list...)
				continue
			}
			sch, _ := node.(map[string]any)
			at := reflect.ValueOf(sch).Pointer()
			if sch == nil || seen[at] {
				continue
			}
			seen[at] = true

			// A cycle can reach the field's own union again, held by another map.
			branches := UntaggedUnionBranches(sch)
			if branches > 0 && (depth == 0 || !sameList(own, unionList(sch))) {
				found.Count++
				found.Branches = max(found.Branches, branches)
				found.Depth = depth
			}
			for _, child := range sch {
				next = append(next, child)
			}
		}
		level = next
	}

	if found.Count == 0 {
		return nil
	}
	return found
}

const jsWhitespace = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005" +
	"\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"

var jsWhitespaceRun = regexp.MustCompile("[" + jsWhitespace + "]+")

var firstSentenceRe = regexp.MustCompile(`^(.+?[.!?])([` + jsWhitespace + `]|$)`)

func FirstSentence(text string) string {
	collapsed := strings.Trim(jsWhitespaceRun.ReplaceAllString(text, " "), jsWhitespace)

	out := collapsed
	if m := firstSentenceRe.FindStringSubmatch(collapsed); m != nil {
		out = m[1]
	}

	const max = 240
	units := utf16.Encode([]rune(out))
	if len(units) > max {
		cut := string(utf16.Decode(units[:max-1]))
		if space := strings.LastIndex(cut, " "); 0 < space {
			cut = cut[:space]
		}
		out = strings.TrimRight(cut, jsWhitespace) + "\u2026"
	}

	return out
}

// stringifyInfoScalars copies a definition's info or servers with every
// number and boolean written as JavaScript's String writes it, as the TS
// port's model holds them.
func stringifyInfoScalars(node any) any {
	switch v := node.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for k, val := range v {
			out[k] = stringifyInfoScalars(val)
		}
		return out
	case []any:
		out := make([]any, len(v))
		for i, val := range v {
			out[i] = stringifyInfoScalars(val)
		}
		return out
	case bool:
		return strconv.FormatBool(v)
	case float64:
		return jsNumberString(v)
	case int:
		return jsNumberString(float64(v))
	case int64:
		return jsNumberString(float64(v))
	}
	return node
}

// jsNumberString is JavaScript's String(number): the shortest digits that
// read back as the number, written out in full from 1e-6 up to 1e21.
func jsNumberString(f float64) string {
	switch {
	case math.IsNaN(f):
		return "NaN"
	case math.IsInf(f, 1):
		return "Infinity"
	case math.IsInf(f, -1):
		return "-Infinity"
	case 0 == f:
		return "0"
	}
	sign := ""
	if f < 0 {
		sign, f = "-", -f
	}
	mantissa, exponent, _ := strings.Cut(strconv.FormatFloat(f, 'e', -1, 64), "e")
	digits := strings.Replace(mantissa, ".", "", 1)
	k := len(digits)
	n, _ := strconv.Atoi(exponent)
	n++
	switch {
	case k <= n && n <= 21:
		return sign + digits + strings.Repeat("0", n-k)
	case 0 < n && n <= 21:
		return sign + digits[:n] + "." + digits[n:]
	case -6 < n && n <= 0:
		return sign + "0." + strings.Repeat("0", -n) + digits
	}
	e := strconv.Itoa(n - 1)
	if 0 <= n-1 {
		e = "+" + e
	}
	if 1 == k {
		return sign + digits + "e" + e
	}
	return sign + digits[:1] + "." + digits[1:] + "e" + e
}

// paramKey mirrors ts/src/utility.ts: the identity OpenAPI gives a parameter,
// its location and name (a header's without case).
func paramKey(entry any) (string, bool) {
	param, _ := entry.(map[string]any)
	in, inOk := param["in"].(string)
	name, nameOk := param["name"].(string)
	if param == nil || !inOk || !nameOk {
		return "", false
	}
	if in == "header" {
		name = strings.ToLower(name)
	}
	return in + "\x00" + name, true
}

// routeParams mirrors ts/src/utility.ts: a route's parameters, the path item's
// each replaced by the operation's own declaration of the same location and
// name, then the operation's others.
func routeParams(pathItem map[string]any, op map[string]any) []any {
	own, _ := op["parameters"].([]any)
	byKey := map[string]int{}
	for i, param := range own {
		if key, ok := paramKey(param); ok {
			if _, has := byKey[key]; !has {
				byKey[key] = i
			}
		}
	}
	used := map[int]bool{}
	out := []any{}
	shared, _ := pathItem["parameters"].([]any)
	for _, param := range shared {
		if key, ok := paramKey(param); ok {
			if i, has := byKey[key]; has {
				used[i] = true
				out = append(out, own[i])
				continue
			}
		}
		out = append(out, param)
	}
	for i, param := range own {
		if !used[i] {
			out = append(out, param)
		}
	}
	return out
}
