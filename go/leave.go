/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"fmt"
	"slices"
	"strings"
)

var LEAVE_SWITCHES = []string{"deprecated", "internal", "credential"}

// aontu drops an empty list, so naming no scheme leaves the switch off.
func leaveSwitches(guide map[string]any) []string {
	leave, _ := guide["leave"].(map[string]any)
	on := []string{}
	for _, sw := range LEAVE_SWITCHES {
		if "credential" == sw {
			cred, _ := leave["credential"].(map[string]any)
			if except, ok := cred["except"].([]any); ok && 0 < len(except) {
				on = append(on, sw)
			}
		} else if true == leave[sw] {
			on = append(on, sw)
		}
	}
	return on
}

func callable(security any, held []any) bool {
	reqs, _ := security.([]any)
	for _, req := range reqs {
		names, ok := req.(map[string]any)
		if !ok {
			continue
		}
		all := true
		for name := range names {
			if !slices.Contains(held, any(name)) {
				all = false
				break
			}
		}
		if all {
			return true
		}
	}
	return false
}

func leaves(sw string, mdef map[string]any, security any, declared bool, held []any) bool {
	switch sw {
	case "deprecated":
		return true == mdef["deprecated"]
	case "internal":
		return true == mdef["x-internal"]
	}
	return "required" == credential(security, declared) && !callable(security, held)
}

// Keyed 'METHOD path', as the base guide's routes are.
func leftOut(def, guide map[string]any, declared bool) map[string][]string {
	on := leaveSwitches(guide)
	out := map[string][]string{}
	if 0 == len(on) {
		return out
	}

	leave, _ := guide["leave"].(map[string]any)
	cred, _ := leave["credential"].(map[string]any)
	held, _ := cred["except"].([]any)
	given := guidedDef(def, guide)

	paths, _ := def["paths"].(map[string]any)
	for _, path := range sortedKeys(paths) {
		if !isPathItem(path, paths[path]) {
			continue
		}
		item := paths[path].(map[string]any)
		for _, m := range sortedKeys(item) {
			method := strings.ToUpper(m)
			mdef, ok := item[m].(map[string]any)
			if _, known := METHOD_CONSIDER_ORDER[method]; !known || !ok {
				continue
			}
			security := routeSecurity(guide, method, path,
				OperationFacts(given, map[string]any{"m": method, "o": path})["security"], false)
			by := []string{}
			for _, sw := range on {
				if leaves(sw, mdef, security, declared, held) {
					by = append(by, sw)
				}
			}
			if 0 < len(by) {
				out[method+" "+path] = by
			}
		}
	}

	return out
}

// The switches that left these operations out, when every one of them is
// left out; none when one stays.
func leftOutAll(by [][]string) []string {
	if 0 == len(by) || slices.ContainsFunc(by, func(sw []string) bool { return sw == nil }) {
		return nil
	}
	out := []string{}
	for _, sw := range LEAVE_SWITCHES {
		if slices.ContainsFunc(by, func(ops []string) bool { return slices.Contains(ops, sw) }) {
			out = append(out, sw)
		}
	}
	return out
}

func leaveCounts(def, guide map[string]any, declared bool) map[string]any {
	on := leaveSwitches(guide)
	if 0 == len(on) {
		return nil
	}
	routes := leftOut(def, guide, declared)
	counts := map[string]any{}
	for _, sw := range on {
		n := 0
		for _, by := range routes {
			if slices.Contains(by, sw) {
				n++
			}
		}
		counts[sw] = n
	}
	return counts
}

func leaveNote(counts map[string]any) string {
	parts := []string{}
	for _, sw := range LEAVE_SWITCHES {
		if n, ok := counts[sw]; ok {
			parts = append(parts, fmt.Sprintf("%s=%v", sw, n))
		}
	}
	return strings.Join(parts, " ")
}
