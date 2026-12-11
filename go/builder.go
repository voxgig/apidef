/* Copyright (c) 2024-2025 Voxgig, MIT License */

package apidef

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"

	jostraca "github.com/jostraca/jostraca/go"
)

// Builder adds its model files to the component tree of the generate step.
type Builder func(j *jostraca.J)

type modelFile struct {
	name string
	src  string
}

// MakeEntityBuilder creates a builder that generates entity definition files.
func MakeEntityBuilder(ctx *ApiDefContext) (Builder, error) {
	entityBuilder := resolveEntity(ctx)
	infoBuilder := resolveInfo(ctx)
	return func(j *jostraca.J) {
		entityBuilder(j)
		infoBuilder(j)
	}, nil
}

func resolveEntity(ctx *ApiDefContext) Builder {
	kit := getKit(ctx)
	entityMap, _ := kit["entity"].(map[string]any)
	prefix := ctx.Opts.OutPrefix

	barrel := []string{"# Entity Models\n"}
	entityFiles := []modelFile{}

	for _, entityName := range sortedKeys(entityMap) {
		entity, _ := entityMap[entityName].(map[string]any)
		if entity == nil {
			continue
		}
		// jostraca's each() stamps the key on each entity in the TypeScript builder.
		entity["key$"] = entityName

		entityFile := prefix + entityName + ".aontu"
		entityFiles = append(entityFiles, modelFile{name: entityFile, src: entitySource(entityName, entity)})
		barrel = append(barrel, `@"./`+filepath.Base(entityFile)+`"`)
	}

	indexFile := prefix + "entity-index.aontu"

	// A project's model file includes the entity index, so the index brings in the areas.
	areaFile := prefix + "area.aontu"
	areas, _ := kit["area"].(map[string]any)
	areaSrc := areaSource(areas)
	if areaSrc != "" {
		barrel = append(barrel, `@"../area/`+areaFile+`"`)
	}
	indexSrc := strings.Join(barrel, "\n")

	return func(j *jostraca.J) {
		j.Folder("entity", func(j *jostraca.J) {
			for _, entityFile := range entityFiles {
				j.File(entityFile.name, func(j *jostraca.J) { j.Content(entityFile.src) })
			}
			j.File(indexFile, func(j *jostraca.J) { j.Content(indexSrc) })
		})
		if areaSrc != "" {
			j.Folder("area", func(j *jostraca.J) {
				j.File(areaFile, func(j *jostraca.J) { j.Content(areaSrc) })
			})
		}
	}
}

// areaSource is the text of the area model file; empty when the model has no
// area.
func areaSource(areas map[string]any) string {
	names := sortedKeys(areas)
	if 0 == len(names) {
		return ""
	}
	var b strings.Builder
	b.WriteString("# Areas\n\n")
	b.WriteString(fmt.Sprintf("main: %s: area: {\n", KIT))
	for _, name := range names {
		area, _ := areas[name].(map[string]any)
		segment, _ := area["segment"].(string)
		b.WriteString("  " + quoteKey(name) + ": { segment: " + jsonStringify(segment) + " }\n")
	}
	b.WriteString("}\n")
	return b.String()
}

// entitySource is the text of one entity's model file. Empty fields come
// last: the TS port's clean transform drops them and adds them back.
func entitySource(entityName string, entity map[string]any) string {
	cleanEntity := stripEntityDefaults(entity)
	cleanEntity = stripEmptyRelations(cleanEntity)
	model, relations := entityAncestorSource(cleanEntity.(map[string]any))
	fields, _ := model["fields"].(map[string]any)
	emptyFields := 0 == len(fields)
	if emptyFields {
		delete(model, "fields")
	}
	entityJSONIC := innerJSONIC(model)
	if emptyFields {
		entityJSONIC += strings.TrimPrefix(innerJSONIC(map[string]any{"fields": map[string]any{}}), "\n")
	}

	return fmt.Sprintf("# Entity: %s\n\n", entityName) +
		fmt.Sprintf("main: %s: entity: %s: {\n\n", KIT, entityName) +
		fmt.Sprintf("  alias: field: %s\n", buildFieldAliases(entity)) +
		entityJSONIC +
		relations +
		"\n\n}\n"
}

// innerJSONIC is a map's JSONIC without its outer braces.
func innerJSONIC(val map[string]any) string {
	src := strings.TrimSpace(FormatJSONIC(val))
	if len(src) > 2 && src[0] == '{' && src[len(src)-1] == '}' {
		src = src[1 : len(src)-1]
	}
	return src
}

// GcEntityFiles removes generated entity files whose entity the def does not
// derive, and returns their names. Mirrors gcEntityFiles in
// ts/src/builder/entity/entity.ts.
func GcEntityFiles(log Logger, modelFolder string, outprefix string, entityNames []string) []string {
	keep := make([]string, 0, len(entityNames)+1)
	for _, name := range entityNames {
		keep = append(keep, outprefix+name+".aontu")
	}
	return gcModelFiles(log, modelFolder, "entity", outprefix, append(keep, outprefix+"entity-index.aontu"))
}

// GcAreaFiles removes an area file the run did not write, as its areas are
// gone, and returns the names removed. Mirrors gcAreaFiles in
// ts/src/builder/entity/entity.ts.
func GcAreaFiles(log Logger, modelFolder string, outprefix string, areas map[string]any) []string {
	keep := []string{}
	if 0 < len(areas) {
		keep = append(keep, outprefix+"area.aontu")
	}
	return gcModelFiles(log, modelFolder, "area", outprefix, keep)
}

// The links are written as model paths, which the JSONIC of the rest cannot hold.
func entityAncestorSource(entity map[string]any) (map[string]any, string) {
	model := make(map[string]any, len(entity))
	for k, v := range entity {
		model[k] = v
	}
	rel, ok := entity["relations"].(map[string]any)
	if !ok {
		return model, ""
	}
	other := make(map[string]any, len(rel))
	for k, v := range rel {
		if k != "ancestors" && k != "area" {
			other[k] = v
		}
	}
	delete(model, "relations")
	if len(other) > 0 {
		model["relations"] = other
	}

	lines := []string{}
	data, _ := json.Marshal(rel["ancestors"])
	var ancestors [][]ModelRelationLink
	if err := json.Unmarshal(data, &ancestors); err == nil && 0 < len(ancestors) {
		lines = append(lines, "    ancestors: [")
		for _, chain := range ancestors {
			links := make([]string, 0, len(chain))
			for _, link := range chain {
				links = append(links, linkSource(link))
			}
			lines = append(lines, "      ["+strings.Join(links, " ")+"]")
		}
		lines = append(lines, "    ]")
	}
	if area, ok := rel["area"].(string); ok {
		lines = append(lines, "    area: path("+jsonStringify("$.main.kit.area."+area)+")")
	}
	if 0 == len(lines) {
		return model, ""
	}
	return model, "\n  relations: {\n" + strings.Join(lines, "\n") + "\n  }"
}

func linkSource(link ModelRelationLink) string {
	via := ""
	if link.Via != "" {
		via = "via: " + jsonStringify(link.Via) + ", "
	}
	return "{ kind: " + jsonStringify(link.Kind) + ", " + via +
		"entity: path(" + jsonStringify("$.main.kit.entity."+link.Entity) + ") }"
}

func stripEntityDefaults(entity any) any {
	// Only the entity's own active flag: a nested `active` is data, such as a
	// request property of that name.
	clean := copyTree(entity)
	ent, ok := clean.(map[string]any)
	if !ok {
		return clean
	}
	delete(ent, "active")
	op, _ := ent["op"].(map[string]any)
	for _, value := range op {
		operation, _ := value.(map[string]any)
		points, _ := operation["points"].([]any)
		for _, value := range points {
			point, _ := value.(map[string]any)
			if point["a"] == true {
				delete(point, "a")
			}
			args, _ := point["g"].(map[string]any)
			for _, value := range args {
				list, _ := value.([]any)
				for _, value := range list {
					if arg, ok := value.(map[string]any); ok && arg["a"] == true {
						delete(arg, "a")
					}
				}
			}
		}
	}
	fields, _ := ent["fields"].(map[string]any)
	for _, value := range fields {
		if field, ok := value.(map[string]any); ok && field["a"] == true {
			delete(field, "a")
		}
	}
	return clean
}

// copyTree copies maps and lists all the way down.
func copyTree(val any) any {
	switch v := val.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for k, child := range v {
			out[k] = copyTree(child)
		}
		return out
	case []any:
		out := make([]any, len(v))
		for i, child := range v {
			out[i] = copyTree(child)
		}
		return out
	}
	return val
}

// stripEmptyRelations removes the relations key when it holds no chain and no
// area, as the TS port's clean transform does.
func stripEmptyRelations(val any) any {
	m, ok := val.(map[string]any)
	if !ok {
		return val
	}
	rel, ok := m["relations"].(map[string]any)
	if !ok {
		return val
	}

	chains, _ := rel["ancestors"].([]any)
	_, hasArea := rel["area"].(string)

	if 0 == len(chains) && !hasArea {
		out := make(map[string]any, len(m))
		for _, k := range sortedKeys(m) {
			v := m[k]
			if k == "relations" {
				continue
			}
			out[k] = v
		}
		return out
	}
	return val
}

func buildFieldAliases(entity map[string]any) string {
	aliases := map[string]any{}
	b, _ := json.MarshalIndent(aliases, "", "  ")
	return string(b)
}

func resolveInfo(ctx *ApiDefContext) Builder {
	kit := getKit(ctx)
	info, _ := kit["info"].(map[string]any)

	infoFile := ctx.Opts.OutPrefix + "api-info.aontu"
	modelInfo := map[string]any{
		"main": map[string]any{
			KIT: map[string]any{
				"info": info,
			},
		},
	}

	modelDefSrc := FormatJSONIC(modelInfo)

	modelDefSrc = strings.TrimSpace(modelDefSrc)
	if len(modelDefSrc) >= 2 {
		modelDefSrc = modelDefSrc[1 : len(modelDefSrc)-1]
	}
	modelDefSrc = strings.ReplaceAll(modelDefSrc, "\n  ", "\n")

	src := "# API Information\n\n" + modelDefSrc

	return func(j *jostraca.J) {
		j.Folder("api", func(j *jostraca.J) {
			j.File(infoFile, func(j *jostraca.J) { j.Content(src) })
		})
	}
}

// MakeFlowBuilder creates a builder that generates flow definition files.
func MakeFlowBuilder(ctx *ApiDefContext) (Builder, error) {
	kit := getKit(ctx)
	flows, _ := kit["flow"].(map[string]any)

	flownames := []string{}
	for _, flowName := range sortedKeys(flows) {
		if flow, _ := flows[flowName].(map[string]any); flow != nil {
			flow["key$"] = flowName
			flownames = append(flownames, flowName)
		}
	}
	filebase := flowFileBases(flownames)

	for _, name := range flownames {
		if name != filebase[name] && ctx.Warn != nil {
			ctx.Warn.Warn(map[string]any{
				"step": "flow",
				"note": "flow name " + name + " collides with another when case is" +
					" ignored: file written as " + filebase[name] + ".aontu",
			})
		}
	}

	prefix := ctx.Opts.OutPrefix

	return func(j *jostraca.J) {
		j.Folder("flow", func(j *jostraca.J) {
			barrel := []string{"# Flows\n"}

			for _, flowName := range flownames {
				flow := flows[flowName].(map[string]any)

				flowfile := prefix + filebase[flowName] + ".aontu"
				entNameMap := map[string]any{"name": flowName}
				flowModelSrc := FormatJsonSrc(ToJSONOrdered(flow))
				flowSrc := fmt.Sprintf("# %s\n\nmain: %s: flow: %s:\n%s",
					Nom(entNameMap, "Name"), KIT, flowName, flowModelSrc)

				barrel = append(barrel, `@"./`+filepath.Base(flowfile)+`"`)
				j.File(filepath.Base(flowfile), func(j *jostraca.J) { j.Content(flowSrc) })
			}

			barrelFile := prefix + "flow-index.aontu"
			barrelSrc := strings.Join(barrel, "\n")
			j.File(barrelFile, func(j *jostraca.J) { j.Content(barrelSrc) })
		})
	}, nil
}

// flowFiles lists the files the flow builder writes, its index last. Mirrors
// flowFiles in ts/src/builder/flow.ts.
func flowFiles(flowNames []string, prefix string) []string {
	bases := flowFileBases(flowNames)
	files := make([]string, 0, len(flowNames)+1)
	for _, name := range flowNames {
		files = append(files, prefix+bases[name]+".aontu")
	}
	return append(files, prefix+"flow-index.aontu")
}

// GcFlowFiles removes generated flow files whose flow the def does not derive,
// and returns their names. Mirrors gcFlowFiles in ts/src/builder/flow.ts.
func GcFlowFiles(log Logger, modelFolder string, outprefix string, flowNames []string) []string {
	return gcModelFiles(log, modelFolder, "flow", outprefix, flowFiles(flowNames, outprefix))
}

// flowFileBases gives each flow a file base name that stays unique when case
// is ignored. Every member of a colliding group is suffixed in sorted order,
// so none keeps the bare name. Mirrors flowFileBases in ts/src/builder/flow.ts.
func flowFileBases(names []string) map[string]string {
	bylower := map[string][]string{}
	for _, name := range names {
		lower := strings.ToLower(name)
		bylower[lower] = append(bylower[lower], name)
	}

	base := map[string]string{}
	for _, group := range bylower {
		sortUTF16(group)
		if len(group) == 1 {
			base[group[0]] = group[0]
			continue
		}
		for i, name := range group {
			base[name] = fmt.Sprintf("%s__%d", name, i+1)
		}
	}

	return base
}
