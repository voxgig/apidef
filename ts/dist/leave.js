"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEAVE_SWITCHES = void 0;
exports.leaveSwitches = leaveSwitches;
exports.leftOut = leftOut;
exports.leftOutAll = leftOutAll;
exports.leaveCounts = leaveCounts;
exports.leaveNote = leaveNote;
const credential_1 = require("./credential");
const heuristic01_1 = require("./guide/heuristic01");
const resolved_1 = require("./resolved");
const utility_1 = require("./utility");
const LEAVE_SWITCHES = ['deprecated', 'internal', 'credential'];
exports.LEAVE_SWITCHES = LEAVE_SWITCHES;
function isObject(v) {
    return null != v && 'object' === typeof v && !Array.isArray(v);
}
// aontu drops an empty list, so naming no scheme leaves the switch off.
function leaveSwitches(guide) {
    const leave = guide?.leave;
    return LEAVE_SWITCHES.filter((sw) => 'credential' === sw ?
        Array.isArray(leave?.credential?.except) && 0 < leave.credential.except.length :
        true === leave?.[sw]);
}
function callable(security, held) {
    return security.some((req) => isObject(req) &&
        Object.keys(req).every((name) => held.includes(name)));
}
function leaves(sw, mdef, security, declared, held) {
    if ('deprecated' === sw)
        return true === mdef.deprecated;
    if ('internal' === sw)
        return true === mdef['x-internal'];
    return 'required' === (0, credential_1.credential)(security, declared) && !callable(security, held);
}
// Keyed 'METHOD path', as the base guide's routes are.
function leftOut(def, guide, declared) {
    const on = leaveSwitches(guide);
    const out = {};
    if (0 === on.length)
        return out;
    const held = guide.leave.credential?.except ?? [];
    const given = (0, resolved_1.guidedDef)(def, guide);
    for (const [path, pdef] of (0, utility_1.sortedEntries)(def?.paths ?? {})) {
        if (!(0, heuristic01_1.isPathItem)(path, pdef))
            continue;
        for (const [m, mdef] of (0, utility_1.sortedEntries)(pdef)) {
            const method = m.toUpperCase();
            if (null == heuristic01_1.METHOD_CONSIDER_ORDER[method] || !isObject(mdef))
                continue;
            const security = (0, credential_1.routeSecurity)(guide, method, path, (0, resolved_1.operationFacts)(given, { m: method, o: path })?.security);
            const by = on.filter((sw) => leaves(sw, mdef, security, declared, held));
            if (0 < by.length)
                out[method + ' ' + path] = by;
        }
    }
    return out;
}
// The switches that left these operations out, when every one of them is
// left out; none when one stays.
function leftOutAll(by) {
    return 0 < by.length && by.every((sw) => null != sw) ?
        LEAVE_SWITCHES.filter((sw) => by.some((ops) => ops?.includes(sw))) : undefined;
}
function leaveCounts(def, guide, declared) {
    const on = leaveSwitches(guide);
    if (0 === on.length)
        return undefined;
    const routes = Object.values(leftOut(def, guide, declared));
    const counts = {};
    for (const sw of on) {
        counts[sw] = routes.filter((by) => by.includes(sw)).length;
    }
    return counts;
}
function leaveNote(counts) {
    return LEAVE_SWITCHES.filter((sw) => null != counts[sw])
        .map((sw) => sw + '=' + counts[sw]).join(' ');
}
//# sourceMappingURL=leave.js.map