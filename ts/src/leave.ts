/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import { credential, routeSecurity } from './credential'
import { isPathItem, METHOD_CONSIDER_ORDER } from './guide/heuristic01'
import { guidedDef, operationFacts } from './resolved'
import { sortedEntries } from './utility'


type LeaveSwitch = 'deprecated' | 'internal' | 'credential'

type LeaveCounts = Partial<Record<LeaveSwitch, number>>

type LeftOut = Record<string, LeaveSwitch[]>


const LEAVE_SWITCHES: LeaveSwitch[] = ['deprecated', 'internal', 'credential']


function isObject(v: any): boolean {
  return null != v && 'object' === typeof v && !Array.isArray(v)
}


// aontu drops an empty list, so naming no scheme leaves the switch off.
function leaveSwitches(guide: any): LeaveSwitch[] {
  const leave = guide?.leave
  return LEAVE_SWITCHES.filter((sw) => 'credential' === sw ?
    Array.isArray(leave?.credential?.except) && 0 < leave.credential.except.length :
    true === leave?.[sw])
}


function callable(security: any[], held: string[]): boolean {
  return security.some((req) => isObject(req) &&
    Object.keys(req).every((name) => held.includes(name)))
}


function leaves(sw: LeaveSwitch, mdef: any, security: any, declared: boolean,
  held: string[]): boolean {
  if ('deprecated' === sw) return true === mdef.deprecated
  if ('internal' === sw) return true === mdef['x-internal']
  return 'required' === credential(security, declared) && !callable(security, held)
}


// Keyed 'METHOD path', as the base guide's routes are.
function leftOut(def: any, guide: any, declared: boolean): LeftOut {
  const on = leaveSwitches(guide)
  const out: LeftOut = {}
  if (0 === on.length) return out

  const held: string[] = guide.leave.credential?.except ?? []
  const given = guidedDef(def, guide)

  for (const [path, pdef] of sortedEntries(def?.paths ?? {})) {
    if (!isPathItem(path, pdef)) continue
    for (const [m, mdef] of sortedEntries(pdef as any)) {
      const method = m.toUpperCase()
      if (null == METHOD_CONSIDER_ORDER[method] || !isObject(mdef)) continue
      const security = routeSecurity(guide, method, path,
        operationFacts(given, { m: method, o: path })?.security)
      const by = on.filter((sw) => leaves(sw, mdef, security, declared, held))
      if (0 < by.length) out[method + ' ' + path] = by
    }
  }

  return out
}


// The switches that left these operations out, when every one of them is
// left out; none when one stays.
function leftOutAll(by: (LeaveSwitch[] | undefined)[]): LeaveSwitch[] | undefined {
  return 0 < by.length && by.every((sw) => null != sw) ?
    LEAVE_SWITCHES.filter((sw) => by.some((ops) => ops?.includes(sw))) : undefined
}


function leaveCounts(def: any, guide: any, declared: boolean): LeaveCounts | undefined {
  const on = leaveSwitches(guide)
  if (0 === on.length) return undefined
  const routes = Object.values(leftOut(def, guide, declared))
  const counts: LeaveCounts = {}
  for (const sw of on) {
    counts[sw] = routes.filter((by) => by.includes(sw)).length
  }
  return counts
}


function leaveNote(counts: LeaveCounts): string {
  return LEAVE_SWITCHES.filter((sw) => null != counts[sw])
    .map((sw) => sw + '=' + counts[sw]).join(' ')
}


export type {
  LeaveSwitch,
  LeaveCounts,
  LeftOut,
}

export {
  LEAVE_SWITCHES,
  leaveSwitches,
  leftOut,
  leftOutAll,
  leaveCounts,
  leaveNote,
}
