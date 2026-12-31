
import Path from 'node:path'

import { snakify, camelify, kebabify, each } from 'jostraca'

import { decircular } from '@voxgig/util'

import {
  slice, merge, inject, clone, isnode, walk, transform, select, keysof,
  Injection,
  M_VAL,
  M_KEYPRE,
  M_KEYPOST,

} from '@voxgig/struct'


import type {
  FsUtil,
  Log,
  Warner,
} from './types'

import type { ModelPage } from './model'

import { nodeKeys } from './decycle'


const KONSOLE_LOG = console['log']

// Sorted iteration helpers — ensures deterministic key order matching Go.
const sortedKeys = (obj: any): string[] => Object.keys(obj ?? {}).sort()
const sortedEntries = (obj: any): [string, any][] =>
  Object.entries(obj ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)

const RE_BARE_KEY = /^[A-Za-z_][_A-Za-z0-9]*$/
const isBareKey = (k: string) => RE_BARE_KEY.test(k)
const quoteKey = (k: string) => (isBareKey(k) ? k : JSON.stringify(k))


function makeWarner(spec: { point: string, log: Log }): Warner {
  const { point, log } = spec
  const history: ({ point: string, when: number } & Record<string, any>)[] = []
  const warn = function warn(def: Record<string, any>) {
    const warning = { point, when: Date.now(), ...def }
    log.warn(warning)
    history.push(warning)
  }
  warn.history = history
  warn.point = point
  return warn
}


function writeFileSyncWarn(warn: Warner, fs: any, path: string, text: string) {
  try {
    fs.writeFileSync(path, text)
  }
  catch (err: any) {
    warn({
      err,
      note: 'Unable to save file: ' + relativizePath(path)
    })
  }
}


// Before `.aon` was retired apidef wrote each of its files under that
// extension, so the `.aon` twin of a file it writes as `.aontu` is its own.
function removeLegacyAon(fs: any, log: any, file: string): boolean {
  const legacy = file.replace(/\.aontu$/, '.aon')
  if (legacy === file || !fs.existsSync(legacy)) {
    return false
  }

  try {
    fs.unlinkSync(legacy)
    log?.info?.({
      point: 'legacy-aon', file: legacy,
      note: 'removed ' + relativizePath(legacy) + ', now written as .aontu',
    })
    return true
  }
  catch (err: any) {
    log?.warn?.({
      point: 'legacy-aon-failed', file: legacy, err,
      note: 'could not remove ' + relativizePath(legacy) + ': ' + err?.message,
    })
    return false
  }
}


// The head of each kind of model file apidef writes, whatever its namespace.
// Whitespace is listed, as JavaScript's \s matches more than Go's.
const MODEL_FILE_HEAD = new Map<string, RegExp>([
  ['entity', /^# Entity: /],
  ['area', /^# Areas\r?\n\r?\nmain: [^ \t\r\n:]+: area: \{\r?\n/],
  ['flow', /^# [^ \t\r\n:]+\r?\n\r?\nmain: [^ \t\r\n:]+: flow: [^ \t\r\n:]+:\r?\n/],
])


function ownModelFile(kind: string, src: string): boolean {
  return MODEL_FILE_HEAD.get(kind)?.test(src) ?? false
}


// Removes apidef's model files of a kind that this run did not write. A
// case-insensitive volume holds a case-only rename as one file, so a name that
// is the same file as a kept one stays, whatever its case.
function gcModelFiles(
  fs: any,
  log: any,
  modelFolder: string,
  kind: string,
  prefix: string,
  keep: string[],
): string[] {
  const removed: string[] = []
  const folder = Path.join(modelFolder, kind)

  let entries: string[] = []
  try {
    entries = fs.readdirSync(folder)
  }
  catch (_err: any) {
    return removed
  }

  const kept = new Set(keep)
  const keptIds = new Set(keep.map((name) => fileId(fs, Path.join(folder, name))))

  for (const entry of entries) {
    // `.aon` is what a project generated before the rename still holds.
    if (!entry.endsWith('.aontu') && !entry.endsWith('.aon')) { continue }
    if (!entry.startsWith(prefix) || kept.has(entry)) { continue }

    const file = Path.join(folder, entry)
    const id = fileId(fs, file)
    if (undefined !== id && keptIds.has(id)) { continue }

    try {
      if (!ownModelFile(kind, String(fs.readFileSync(file)))) { continue }
      fs.unlinkSync(file)
      removed.push(entry)
      log?.info?.({
        point: kind + '-gc', file: entry,
        note: `removed orphaned ${kind} model file ${entry} (no longer derived from the def)`,
      })
    }
    catch (err: any) {
      log?.warn?.({
        point: kind + '-gc-failed', file: entry, err,
        note: `could not gc ${entry}: ${err?.message}`,
      })
    }
  }

  return removed
}


function fileId(fs: any, file: string): string | undefined {
  try {
    const stat = fs.statSync(file, { bigint: true })
    return stat.dev + ':' + stat.ino
  }
  catch (_err: any) {
    return undefined
  }
}



function getdlog(
  tagin?: string,
  filepath?: string)
  : ((...args: any[]) => void) &
  { tag: string, file: string, log: (fp?: string) => any[] } {
  const tag = tagin || '-'
  const file = Path.basename(filepath || '-')
  const g = global as any
  g.__dlog__ = (g.__dlog__ || [])
  const dlog = (...args: any[]) =>
    g.__dlog__.push([tag, file, Date.now(), ...args])
  dlog.tag = tag
  dlog.file = file
  dlog.log = (filepath?: string, f?: string | null) =>
  (f = null == filepath ? null : Path.basename(filepath),
    g.__dlog__.filter((n: any[]) => n[0] === tag && (null == f || n[2] === f)))
  return dlog
}

// Log non-fatal wierdness.
const dlog = getdlog('apidef', __filename)


function loadFile(path: string, what: string, fs: FsUtil, log: Log) {
  try {
    const source = fs.readFileSync(path, 'utf8')
    return source
  }
  catch (err: any) {
    log.error({ load: 'fail', what, path, err })
    throw err
  }
}


// Unquotes bare keys and breaks the line after `},`, only outside strings, so
// no string value is rewritten.
function formatJsonSrc(jsonsrc: string) {
  let out = ''
  let i = 0
  while (i < jsonsrc.length) {
    const ch = jsonsrc[i]
    if ('"' === ch) {
      let end = i + 1
      while (end < jsonsrc.length && '"' !== jsonsrc[end]) {
        end += '\\' === jsonsrc[end] ? 2 : 1
      }
      const body = jsonsrc.substring(i + 1, end)
      if (': ' === jsonsrc.substring(end + 1, end + 3) && isBareKey(body)) {
        out += body + ': '
        i = end + 3
      }
      else {
        out += jsonsrc.substring(i, end + 1)
        i = end + 1
      }
    }
    else if ('}' === ch && ',' === jsonsrc[i + 1]) {
      out += '}\n'
      i += 2
    }
    else {
      out += ch
      i++
    }
  }
  return out
}


const IRREGULARS: Record<string, string> = Object.assign(Object.create(null), {
  'aircraft': 'aircraft',
  'analytics': 'analytics',
  'analyses': 'analysis',
  'appendices': 'appendix',
  'apses': 'apse',
  'avalanches': 'avalanche',
  'axes': 'axis',
  'bases': 'base',
  'blouses': 'blouse',
  'brownies': 'brownie',
  'bruises': 'bruise',
  'cabooses': 'caboose',
  'caches': 'cache',
  'calories': 'calorie',
  'canoes': 'canoe',
  'cases': 'case',
  'causes': 'cause',
  'chaises': 'chaise',
  'chases': 'chase',
  'cheeses': 'cheese',
  'chemises': 'chemise',
  'children': 'child',
  'clauses': 'clause',
  'cliches': 'cliche',
  'climaxes': 'climax',
  'closes': 'close',
  'collapses': 'collapse',
  'cookies': 'cookie',
  'corpses': 'corpse',
  'courses': 'course',
  'creches': 'creche',
  'crevasses': 'crevasse',
  'crises': 'crisis',
  'criteria': 'criterion',
  // 'data': 'datum',
  'cruises': 'cruise',
  'curses': 'curse',
  'decreases': 'decrease',
  'deer': 'deer',
  'demises': 'demise',
  'diagnoses': 'diagnosis',
  'diseases': 'disease',
  'doses': 'dose',
  'douches': 'douche',
  'eclipses': 'eclipse',
  'ellipses': 'ellipse',
  'enterprises': 'enterprise',
  'erases': 'erase',
  'excuses': 'excuse',
  'exercises': 'exercise',
  'expertises': 'expertise',
  'faxes': 'fax',
  'feet': 'foot',
  'finesses': 'finesse',
  'fish': 'fish',
  'franchises': 'franchise',
  'freebies': 'freebie',
  'furnaces': 'furnace',
  'fuses': 'fuse',
  'geese': 'goose',
  'glimpses': 'glimpse',
  'goalies': 'goalie',
  'greases': 'grease',
  'guises': 'guise',
  'headaches': 'headache',
  'hearses': 'hearse',
  'hoodies': 'hoodie',
  'horses': 'horse',
  'hoses': 'hose',
  'houses': 'house',
  'hypotenuses': 'hypotenuse',
  'impasses': 'impasse',
  'increases': 'increase',
  'indices': 'index',
  'lapses': 'lapse',
  'leases': 'lease',
  'lenses': 'lens',
  'licenses': 'license',
  'malaises': 'malaise',
  'matrices': 'matrix',
  'men': 'man',
  'merchandises': 'merchandise',
  'mice': 'mouse',
  'misuses': 'misuse',
  'mongooses': 'mongoose',
  'moose': 'moose',
  'mousses': 'mousse',
  'moustaches': 'moustache',
  'movies': 'movie',
  'mustaches': 'mustache',
  'newbies': 'newbie',
  'niches': 'niche',
  'noises': 'noise',
  'nooses': 'noose',
  'noses': 'nose',
  'notices': 'notice',
  'nurses': 'nurse',
  'oases': 'oasis',
  'oboes': 'oboe',
  'oxen': 'ox',
  'papooses': 'papoose',
  'paradises': 'paradise',
  'pastiches': 'pastiche',
  'pauses': 'pause',
  'phases': 'phase',
  'phrases': 'phrase',
  'pickaxes': 'pickaxe',
  'porpoises': 'porpoise',
  'poses': 'pose',
  'posses': 'posse',
  'practices': 'practice',
  'premises': 'premise',
  'promises': 'promise',
  'psyches': 'psyche',
  'pulses': 'pulse',
  'purchases': 'purchase',
  'purposes': 'purpose',
  'purses': 'purse',
  'quizzes': 'quiz',
  'raises': 'raise',
  'recluses': 'recluse',
  'releases': 'release',
  'reprises': 'reprise',
  'reuses': 'reuse',
  'rookies': 'rookie',
  'roses': 'rose',
  'people': 'person',
  'phenomena': 'phenomenon',
  'selfies': 'selfie',
  'series': 'series',
  'sheep': 'sheep',
  'shoes': 'shoe',
  'smoothies': 'smoothie',
  'sources': 'source',
  'species': 'species',
  'spouses': 'spouse',
  'sunrises': 'sunrise',
  'surprises': 'surprise',
  'synapses': 'synapse',
  'syntaxes': 'syntax',
  'taxes': 'tax',
  'taxis': 'taxi',
  'teeth': 'tooth',
  'theses': 'thesis',
  'tortoises': 'tortoise',
  'treatises': 'treatise',
  'turquoises': 'turquoise',
  'valises': 'valise',
  'verses': 'verse',
  'vertices': 'vertex',
  'women': 'woman',
  'yes': 'yes',
  'zombies': 'zombie',
})


// The stems whose -ves plural comes from -fe (knives) or -f (wolves). The
// -fe stems match the whole word, since olives is not the plural of olife.
const FE_PLURAL_STEMS = ['kni', 'li', 'wi']
const F_PLURAL_STEMS = [
  'cal', 'dwar', 'el', 'hal', 'hoo', 'lea', 'loa', 'scar', 'shea', 'thie',
  'whar', 'wol',
]


// Sorted longest-first so the most specific IRREGULARS suffix wins.
// Without this, 'women' would be shadowed by 'men' (3 < 5) under
// insertion-order iteration. Both happen to round-trip correctly
// today, but the sort makes any future entry safe by construction.
const IRREGULAR_KEYS = Object.keys(IRREGULARS).sort((a, b) => b.length - a.length)

// Singular nouns that end in s, kept whole, as every -sis noun is (analysis).
const S_SINGULARS = ['alias', 'atlas', 'axis', 'bias', 'canvas', 'lens', 'news']

// -se plurals that also end the plural of an -s noun (uses, statuses), so
// they match only as the last word of a name.
const WORD_PLURALS: Record<string, string> = Object.assign(Object.create(null), {
  'abuses': 'abuse',
  'creases': 'crease',
  'muses': 'muse',
  'ruses': 'ruse',
  'uses': 'use',
  'vases': 'vase',
})

// Nouns in -o whose plural takes -es; the rest take -s (photos).
const OES_NOUNS = ['echo', 'embargo', 'hero', 'potato', 'tomato', 'torpedo', 'veto']


function matchCase(source: string, target: string): string {
  if (source === source.toLowerCase()) return target.toLowerCase()
  if (source === source.toUpperCase()) return target.toUpperCase()
  if (source[0] === source[0].toUpperCase()) {
    return target[0].toUpperCase() + target.slice(1).toLowerCase()
  }
  return target
}


let CUSTOM_PLURALS: Record<string, string> = Object.create(null)
let CUSTOM_PLURAL_KEYS: string[] = []


function setCustomPlurals(plurals: Record<string, string> | undefined | null) {
  CUSTOM_PLURALS = Object.create(null)
  if (plurals) {
    for (const k of Object.keys(plurals)) {
      // Skip null/undefined values so a partially-typed model entry
      // doesn't poison the map.
      const v = plurals[k]
      if (null == v) continue
      CUSTOM_PLURALS[k.toLowerCase()] = v
    }
  }
  CUSTOM_PLURAL_KEYS = Object.keys(CUSTOM_PLURALS).sort((a, b) => b.length - a.length)

  // canonize() memoizes depluralize() output, and depluralize() consults
  // CUSTOM_PLURALS — so the cache is only valid for the plural config that
  // produced it. ApiDef.makeBuild reuses one apidef instance across models,
  // so without this a second model would read the first model's
  // custom-plural-affected canonize results. Invalidate on every change.
  CANONIZE_CACHE.clear()
}


function clearCustomPlurals() {
  setCustomPlurals(undefined)
}

const INITIALISM_RE = /(^|[^a-z])[b-df-hj-np-tv-z]{2}s$/

function depluralize(word: string): string {
  if (!word || word.length === 0) {
    return word
  }

  // Case-insensitive throughout: IRREGULARS lookups and every
  // suffix-rule endsWith() check operate on the lowercased form,
  // but slice/concat use the original word so the caller's casing
  // is preserved (HOUSES → HOUSE, Houses → House, houses → house).
  const lower = word.toLowerCase()

  // Per-model custom plurals win over the built-in IRREGULARS and
  // rule chain. Same lookup shape: exact match first, then
  // longest-suffix match against CUSTOM_PLURAL_KEYS.
  const customExact = CUSTOM_PLURALS[lower]
  if (customExact) {
    return matchCase(word, customExact)
  }
  for (const ending of CUSTOM_PLURAL_KEYS) {
    if (lower.endsWith(ending)) {
      const cut = word.length - ending.length
      return word.slice(0, cut) + matchCase(word.slice(cut), CUSTOM_PLURALS[ending])
    }
  }

  const exact = IRREGULARS[lower]
  if (exact) {
    return matchCase(word, exact)
  }

  const last = lower.slice(lower.search(/[a-z]*$/))
  const whole = WORD_PLURALS[last]
  if (whole) {
    const cut = word.length - last.length
    return word.slice(0, cut) + matchCase(word.slice(cut), whole)
  }

  for (const ending of IRREGULAR_KEYS) {
    if (lower.endsWith(ending)) {
      const cut = word.length - ending.length
      return word.slice(0, cut) + matchCase(word.slice(cut), IRREGULARS[ending])
    }
  }

  if (lower.endsWith('sis') || S_SINGULARS.some((ending) => lower.endsWith(ending))) {
    return word
  }

  // Rules for regular plurals (applied in order). The -ies and -ves
  // rules add a letter, so they need to match the case of the dropped
  // suffix; all other rules just slice and inherit the caller's case.

  if (lower.endsWith('ies') && word.length > 3) {
    const dropped = word.slice(-3)
    const y = dropped === dropped.toUpperCase() ? 'Y' : 'y'
    const result = word.slice(0, -3) + y
    if (result.length > 2) {
      return result
    }
  }

  // -ves -> -f or -fe only for the words that take it (wolves -> wolf,
  // knives -> knife); every other -ves plural drops the -s alone
  // (objectives -> objective).
  if (lower.endsWith('ves')) {
    const stem = word.slice(0, -3)
    const lstem = stem.toLowerCase()
    const dropped = word.slice(-3)
    const isUpper = dropped === dropped.toUpperCase()
    if (FE_PLURAL_STEMS.includes(lstem)) {
      return stem + (isUpper ? 'FE' : 'fe')
    }
    if (F_PLURAL_STEMS.some((fstem) => lstem.endsWith(fstem))) {
      return stem + (isUpper ? 'F' : 'f')
    }
    return word.slice(0, -1)
  }

  // -oes -> -o (potatoes -> potato)
  if (lower.endsWith('oes')) {
    return word.slice(0, -2)
  }

  // Handle words ending in -nses (like responses, expenses, licenses)
  // These should only lose the final -s, not -es
  if (lower.endsWith('nses')) {
    return word.slice(0, -1)
  }

  if (lower.endsWith('zzes')) {
    return word.slice(0, -2)
  }
  if (lower.endsWith('zes')) {
    return word.slice(0, -1)
  }

  // -ses, -xes, -shes, -ches -> remove -es (boxes -> box)
  if (lower.endsWith('ses') || lower.endsWith('xes') ||
    lower.endsWith('shes') || lower.endsWith('ches')) {
    return word.slice(0, -2)
  }

  // A trailing s after a digit is part of a numeronym (k8s), not a plural,
  // and a vowelless last word ending in s is an initialism (sms).
  if (lower.endsWith('s') &&
    !lower.endsWith('ss') &&
    !lower.endsWith('us') &&
    !/[0-9]s$/.test(lower) &&
    !INITIALISM_RE.test(lower) &&
    word.length > 3
  ) {
    return word.slice(0, -1)
  }

  // If none of the rules apply, return as is
  return word
}


// The plural of a snake name's last word that depluralize reads back as the
// name, so the two cannot disagree.
function pluralize(word: string): string {
  if (null == word || '' === word) {
    return word
  }

  const cut = word.lastIndexOf('_') + 1
  const last = word.slice(cut)
  const lower = last.toLowerCase()

  const plurals = [
    ...pluralsOf(CUSTOM_PLURALS, lower),
    ...pluralsOf(IRREGULARS, lower),
    ...(/[^aeiou]y$/.test(lower) ? [lower.slice(0, -1) + 'ies'] : []),
    ...(/fe?$/.test(lower) ? [lower.replace(/fe?$/, 'ves')] : []),
    ...(/(s|x|z|ch|sh)$/.test(lower) || OES_NOUNS.includes(lower) ? [lower + 'es'] : []),
    lower + 's',
  ].map((plural) => word.slice(0, cut) + matchCase(last, plural))

  return plurals.find((plural) => depluralize(plural) === word) ??
    plurals[plurals.length - 1]
}


function pluralsOf(plurals: Record<string, string>, singular: string): string[] {
  return Object.keys(plurals)
    .filter((plural) => plurals[plural].toLowerCase() === singular)
    .sort()
}


function find(obj: any, qkey: string): any[] {
  const vals: any[] = []
  const seen = new WeakSet<object>()
  const collect = (o: any): void => {
    if (!o || 'object' !== typeof o) return
    if (seen.has(o)) return
    seen.add(o)
    if (Array.isArray(o)) {
      for (let i = 0; i < o.length; i++) collect(o[i])
    } else {
      for (const k of Object.keys(o)) {
        const v = o[k]
        if (qkey === k) vals.push({ key: k, val: v, path: [] })
        if (v && 'object' === typeof v) collect(v)
      }
    }
  }
  collect(obj)
  return vals
}


function capture(data: any, shape: any): Record<string, any> {
  let meta = { capture: {} }
  let errs: any[] = []

  transform(data, shape, {
    extra: {
      $CAPTURE,
      $APPEND,
      $ANY,
      $SELECT,
      $LOWER: $RECASE,
      $UPPER: $RECASE,
    },
    errs,
    meta
  })

  if (0 < errs.length) {
    KONSOLE_LOG('ERRS', errs)
    dlog(errs)
  }
  return meta.capture
}


function $CAPTURE(inj: Injection) {
  // Set prop foo with value at x: { x: { '`$CAPTURE`': 'foo' } }
  if (M_KEYPRE === inj.mode) {
    const { val, prior } = inj
    if (null != prior) {
      const { dparent, key } = prior
      const dval = dparent?.[key]
      if (undefined !== dval) {
        inj.meta.capture[val] = dval
      }
    }
  }

  // Use key x as prop name: { x: '`$CAPTURE`': }
  else if (M_VAL === inj.mode) {
    const { key, dparent } = inj
    const dval = dparent?.[key]
    if (undefined !== dval) {
      inj.meta.capture[key] = dval
    }
  }
}


function $APPEND(inj: Injection, val: any, ref: any, store: any) {
  // Set prop foo with value at x: { x: { '`$CAPTURE`': 'foo' } }
  if (M_KEYPRE === inj.mode) {
    const { val, prior } = inj
    if (null != prior) {
      const { dparent, key } = prior
      const dval = dparent?.[key]
      if (undefined !== dval) {
        inj.meta.capture[val] = (inj.meta.capture[val] || [])
        inj.meta.capture[val].push(dval)
      }
    }
  }


  else if (M_VAL === inj.mode) {
    inj.keyI = inj.keys.length

    if (null == inj.prior) {
      return
    }

    const [_, prop, xform] = inj.parent
    const { key, dparent } = inj.prior
    const dval = dparent?.[key]

    const vstore = { ...store }
    vstore.$TOP = { [key]: dval }

    const ptval = inject({ [key]: xform }, vstore, {
      meta: { ...inj.meta },
      errs: inj.errs,
    })

    const tval = ptval[key]

    if (undefined !== tval) {
      inj.meta.capture[prop] = (inj.meta.capture[prop] || [])
      inj.meta.capture[prop].push(tval)
    }
  }
}



function $ANY(inj: Injection, _val: any, _ref: any, store: any) {
  if (M_KEYPRE === inj.mode) {
    const { prior } = inj
    const child = inj.parent[inj.key]
    if (null != prior) {
      const { dparent, key } = prior
      const dval = dparent?.[key]
      if (isnode(dval)) {
        for (let n of Object.entries(dval)) {
          let vstore = { ...store }
          vstore.$TOP = { [n[0]]: n[1] }
          inject(clone({ [n[0]]: child }), vstore, {
            meta: inj.meta,
            errs: inj.errs,
          })
        }
      }
    }
  }
}


function $SELECT(inj: Injection, _val: any, _ref: any, store: any) {
  if (M_VAL === inj.mode) {
    inj.keyI = inj.keys.length

    let [_, selector, descendor] = inj.parent

    const dparents =
      Object.entries(inj.dparent || {})
        .filter(n => isnode(n[1]))
        .reduce((a, n) => (a[n[0]] = n[1], a), ({} as any))

    if (selector instanceof RegExp) {
      selector = {
        '$KEY': { '`$LIKE`': selector.toString() }
      }
    }

    const children = select(dparents, selector)

    if (0 < children.length) {
      for (let child of children) {
        let vstore = { ...store }
        vstore.$TOP = { [child.$KEY]: child }

        inject(clone({ [child.$KEY]: descendor }), vstore, {
          meta: merge([
            inj.meta,

            { select: { key: { [slice(inj.path, 1, -1).join('+')]: child.$KEY } } }
          ]),
          errs: inj.errs,
        })
      }
    }
  }
}


function $RECASE(inj: Injection, val: any, ref: any, store: any) {
  if (
    M_KEYPRE === inj.mode
    && null != inj.prior
    && null != inj.prior.prior
  ) {
    const dval = inj.parent[inj.key]

    const dkey = inj.prior.key
    const gkey = inj.prior.prior.key

    const vstore = { ...store }
    vstore.$TOP = { [gkey]: { [dkey]: inj.dparent?.[dkey] } }

    const vspec = { [gkey]: { [dkey]: dval } }

    const ptval = inject(vspec, vstore, {
      meta: { ...inj.meta },
      errs: inj.errs,
    })

    let tval = ptval[gkey][dkey]

    if ('string' === typeof tval) {
      tval = '$UPPER' === ref ? tval.toUpperCase() : tval.toLowerCase()
    }

    inj.setval(tval, 2)
  }
}



type PathMatch = (string[] & { index: number, expr: string, path: string })

function pathMatch(path: string | string[], expr: string):
  null | PathMatch {

  if (null == path) {
    return null
  }

  const parts = Array.isArray(path) ? path.filter(p => '' !== p) : guideParts(path)
  const res: any = []
  res.index = -1
  res.expr = expr
  res.path = 'string' === typeof path ? path : '/' + path.join('/')

  const plen = parts.length
  const xlen = expr.length

  let xI = 0, pI = 0, mI = -1
  for (; pI <= parts.length; pI++) {
    let p = parts[pI]
    let x = expr[xI]
    let isp = isParam(p)

    if ('/' === x) {
      if (0 === xI) {
        if (0 === pI) {
          mI = 0
          pI--
          xI++
        }
        else {
          break
        }
      }
      else if (xI === xlen - 1) {
        if (pI === plen) {
          xI++
          break
        }
        else {
          if (-1 < mI) {
            // backtrack
            pI = mI
            mI = -1
          }
          xI = 0
        }
      }
      else if (xI < xlen - 1) {
        pI--
        xI++
      }
      else {
        xI = 0
        break
      }
    }
    else if ('t' === x && !isp) {
      xI++
      mI = mI < 0 ? pI : mI
    }
    else if ('p' === x && isp) {
      xI++
      mI = mI < 0 ? pI : mI
    }
    else {
      if (-1 < mI) {
        // backtrack
        pI = mI
        mI = -1
      }
      xI = 0
    }

    if (xI === xlen) {
      break
    }
  }

  if (xI === xlen) {
    res.index = mI
    res.push(...parts.slice(mI, pI + 1))
    return res
  }

  return null
}


// A placeholder with any dot or extension it carries: `.{ext}`, `{api}.json`.
function isParam(partStr: string) {
  if (null == partStr) {
    return false
  }
  const part = partStr.replace(/^\./, '').replace(/\}\.[A-Za-z0-9]+$/, '}')
  return '{' === part[0] && '}' === part[part.length - 1]
}


// A trailing word that names a module rather than a resource.
const MODULE_WORDS = ['api', 'controller', 'service', 'resource', 'endpoint']

// The entity name a path literal gives: canonized, less a trailing module
// word when another word remains, as `GadgetsApi` names gadget.
function literalName(part: string): string {
  const name = canonize(part)
  const at = name.lastIndexOf('_')
  return 0 < at && MODULE_WORDS.includes(name.slice(at + 1)) ?
    depluralize(name.slice(0, at)) : name
}


// The name a placeholder part carries, as `{id}.json` carries id: '' for none.
function paramOf(part: string): string {
  const m = part.match(/\{([^}]+)\}/)
  return null == m ? '' : m[1]
}


const PARAM_NOUN_SUFFIX_RE = /_(name|id|key|code|slug|number|uuid)$/

function paramNoun(name: string): string {
  return canonizeParam(name).replace(PARAM_NOUN_SUFFIX_RE, '')
}


function formatJSONIC(
  val?: any,
  opts?: {
    hsepd?: number,
    $?: boolean,
    color?: boolean
    maxlines?: number,
    exclude?: string[],
    comments?: boolean,
  }): string {

  if (undefined === val) return ''

  const hsepd = opts?.hsepd ?? 1
  const showd = !!opts?.$
  const useColor = opts?.color ?? false
  const maxlines = opts?.maxlines ?? Number.MAX_VALUE
  const exclude = opts?.exclude ?? []
  const comments = opts?.comments ?? true

  // ANSI color codes
  const colors = {
    reset: '\x1b[0m',
    key: '\x1b[94m',      // bright blue
    string: '\x1b[92m',   // bright green
    number: '\x1b[93m',   // bright yellow
    boolean: '\x1b[96m',  // bright cyan
    null: '\x1b[90m',     // bright gray
    bracket: '\x1b[37m',  // white
    comment: '\x1b[90m',  // bright gray
  }

  const c = (color: keyof typeof colors, text: string) =>
    useColor ? `${colors[color]}${text}${colors.reset}` : text

  const renderPrimitive = (v: any): string => {
    if (v === null) return c('null', 'null')
    const t = typeof v
    switch (t) {
      case 'string': return c('string',
        !v.includes('\n') ? JSON.stringify(v) : backtickString(v))
      case 'number': return c('number', Number.isFinite(v) ? String(v) : 'null')
      case 'boolean': return c('boolean', v ? 'true' : 'false')
      case 'bigint': return c('string', JSON.stringify(v.toString()))
      case 'symbol':
      case 'function':
      case 'undefined':
        return c('null', 'null')
      default: return JSON.stringify(v)
    }
  }

  const commentText = (c: any): string | null => {
    if (c == null) return null
    if (Array.isArray(c) && c.every(x => typeof x === 'string')) return c.join('; ')
    if (typeof c === 'string') return c
    try { return JSON.stringify(c) } catch { return String(c) }
  }

  // A comment runs to the end of its line, so a line break in it would start
  // source.
  const renderComment = (c: any): string | null => {
    const text = comments ? commentText(c) : null
    return null == text ? null : text.replace(RE_LINE_BREAKS, ' ')
  }

  return renderJSONIC(val, hsepd, showd, useColor, maxlines, exclude, c,
    renderPrimitive, renderComment, comments, false)
}


const RE_LINE_BREAKS = /[\r\n\u2028\u2029]+/g


// Its JSON escapes, read in order so an escaped backslash never starts
// another, with a newline and a quote written as themselves.
function backtickString(s: string): string {
  const json = JSON.stringify(s)
  let out = '`'
  for (let i = 1; i < json.length - 1; i++) {
    const ch = json[i]
    if ('\\' === ch) {
      const esc = json[++i]
      out += 'n' === esc ? '\n' : '"' === esc ? '"' : '\\' + esc
    }
    else {
      out += '`' === ch ? '\\`' : ch
    }
  }
  return out + '`'
}


function renderJSONIC(
  val: any,
  hsepd: number,
  showd: boolean,
  useColor: boolean,
  maxlines: number,
  exclude: string[],
  c: (color: any, text: string) => string,
  renderPrimitive: (v: any) => string,
  renderComment: (c: any) => string | null,
  comments: boolean,
  decircularized: boolean,
): string {

  const space = '  '

  type ValueFrame = {
    kind: 'value'
    value: any
    indentLevel: number
    linePrefix: string
    inlineComment?: string | null
  }

  type CloseFrame = {
    kind: 'close'
    token: '}' | ']'
    indentLevel: number
    // The container this frame closes. `seen` tracks the ANCESTOR PATH, so
    // the node is removed again on the way out — otherwise a merely repeated
    // (shared) node is indistinguishable from a cycle.
    node?: any
  }

  const seen = new WeakSet()

  let stack = new Array<ValueFrame | CloseFrame | undefined>(32)
  let top = -1

  // Seed root frame, capturing a possible top-level _COMMENT
  let rootInline: string | null = null
  if (val && typeof val === 'object') {
    rootInline = renderComment((val as any)['_COMMENT'])
  }
  stack[++top] = {
    kind: 'value', value: val, indentLevel: 0, linePrefix: '', inlineComment: rootInline
  }

  const lines: string[] = []

  while (top >= 0 && (lines.length < maxlines)) {
    const frame = stack[top]!

    stack[top] = undefined
    top -= 1

    if (frame.kind === 'close') {
      if (undefined !== frame.node) {
        seen.delete(frame.node)
      }
      const indent = space.repeat(frame.indentLevel)
      const hsep = 0 < frame.indentLevel && frame.indentLevel <= hsepd
      lines.push(`${indent}${c('bracket', frame.token)}${hsep ? '\n' : ''}`)
      continue
    }

    let v = frame.value
    while (v && typeof v === 'object' && typeof (v as any).toJSON === 'function') {
      v = (v as any).toJSON()
    }

    const { indentLevel, linePrefix } = frame
    const commentSuffix = frame.inlineComment ? `  ${c('comment', `# ${frame.inlineComment}`)}` : ''

    if (v === null || typeof v !== 'object') {
      lines.push(`${linePrefix}${renderPrimitive(v)}${commentSuffix}`)
      continue
    }

    // Repeated reference — fall back to decircular, but only once.
    if (seen.has(v)) {
      if (!decircularized) {
        // decircular recurses per level, so a deep value can overflow the
        // stack inside it. This whole path usually runs while formatting an
        // error, so degrade to the marker instead of throwing over it.
        let flat: any
        try {
          flat = decircular(val)
        }
        catch (err: any) {
          flat = undefined
        }
        if (undefined !== flat) {
          return renderJSONIC(flat, hsepd, showd, useColor, maxlines, exclude, c,
            renderPrimitive, renderComment, comments, true)
        }
      }
      // decircular did not resolve it, so render a marker rather than
      // recursing again. Better a placeholder than a crash while
      // formatting an error the user actually needs to read.
      lines.push(`${linePrefix}${c('string', '"[Circular]"')}${commentSuffix}`)
      continue
    }
    seen.add(v)

    if (Array.isArray(v)) {
      const arr = v as any[]
      if (arr.length === 0) {
        lines.push(`${linePrefix}${c('bracket', '[')}${commentSuffix}`)
        stack[++top] = { kind: 'close', token: ']', indentLevel, node: v }
        continue
      }

      // opening line
      lines.push(`${linePrefix}${c('bracket', '[')}${commentSuffix}`)
      stack[++top] = { kind: 'close', token: ']', indentLevel, node: v }

      // children (reverse push)
      const childPrefix = space.repeat(indentLevel + 1)
      for (let i = arr.length - 1; i >= 0; i--) {
        const idxComment = renderComment((v as any)[`${i}_COMMENT`])
        stack[++top] = {
          kind: 'value',
          value: arr[i],
          indentLevel: indentLevel + 1,
          linePrefix: `${childPrefix}`,
          inlineComment: idxComment
        }
      }
      continue
    }

    // Plain object
    const obj = v as Record<string, any>
    const keys = Object.keys(obj)
    if (v instanceof Error) {
      keys.unshift('name', 'message', 'stack')
    }

    const printableKeys = keys.filter(k => !(comments && k.endsWith('_COMMENT')) &&
      (showd || !k.endsWith('$')))

    if (printableKeys.length === 0) {
      lines.push(`${linePrefix}${c('bracket', '{')}${commentSuffix}`)
      stack[++top] = { kind: 'close', token: '}', indentLevel, node: v }
      continue
    }

    // opening line
    lines.push(`${linePrefix}${c('bracket', '{')}${commentSuffix}`)
    stack[++top] = { kind: 'close', token: '}', indentLevel, node: v }

    const nextIndentStr = space.repeat(indentLevel + 1)
    for (let i = printableKeys.length - 1; i >= 0; i--) {
      const k = printableKeys[i]
      if (exclude.includes(k)) {
        continue
      }

      const keyText = quoteKey(k)
      const valForKey = obj[k]
      const cmt = renderComment(obj[`${k}_COMMENT`])

      stack[++top] = {
        kind: 'value',
        value: valForKey,
        indentLevel: indentLevel + 1,
        linePrefix: `${nextIndentStr}${c('key', keyText)}: `,
        inlineComment: cmt
      }
    }
  }

  return lines.join('\n') + '\n'
}


const VALID_CANON: Record<string, string> = Object.assign(Object.create(null), {
  'string': '`$STRING`',
  'file': '`$STRING`',
  'number': '`$NUMBER`',
  'integer': '`$INTEGER`',
  'boolean': '`$BOOLEAN`',
  'null': '`$NULL`',
  'array': '`$ARRAY`',
  'object': '`$OBJECT`',
  'any': '`$ANY`',
})

const CANON_ONE = '`$ONE`'

const CANON_NULL = '`$NULL`'


function declaredType(type: string): string {
  return type.toLowerCase().trim()
}


// Swagger 2's file, a binary string in OpenAPI 3.
function isFileType(type: unknown): boolean {
  return 'string' === typeof type && 'file' === declaredType(type)
}


function validator(torig: undefined | string | string[]): any {
  if ('string' === typeof torig) {
    return VALID_CANON[declaredType(torig)] ?? '`$ANY`'
  }
  else if (Array.isArray(torig)) {
    return [CANON_ONE, torig.map((t: string) => validator(t))]
  }
  else {
    return '`$ANY`'
  }
}


// The type a field holds when it is not null: the type itself, or the one
// member of a union beside `$NULL`. Any other union has none.
function nonNullType(type: any): string | undefined {
  if ('string' === typeof type) {
    return type
  }
  if (!Array.isArray(type) || CANON_ONE !== type[0] || !Array.isArray(type[1])) {
    return undefined
  }
  const members = type[1].filter((member: any) => CANON_NULL !== member)
  return 1 === members.length && 'string' === typeof members[0] ? members[0] : undefined
}

const FILE_EXT_RE =
  /\.(php|json|txt|png|jpg|jpeg|gif|svg|xml|html|csv|yml|yaml|md)$/i

// Trailing placeholders, dotted or fused: `pets.{format}`, `notes{ext}`.
const PLACEHOLDER_EXT_RE = /(\.?\{[^}]*\})+$/

function transliterate(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

const CANONIZE_CACHE = new Map<string, string>()

// A trailing plural after an acronym is part of the word, and snakify would
// split it letter by letter. See docs/design/derived-names.md
const ACRONYM_PLURAL_RE = /([A-Z]{2,})s(?![a-zA-Z])/g

function canonize(s: string) {
  if (null == s || '' === s) return ''
  const cached = CANONIZE_CACHE.get(s)
  if (undefined !== cached) return cached
  const deacronymed = transliterate(s)
    .replace(FILE_EXT_RE, '')
    .replace(PLACEHOLDER_EXT_RE, '')
    .replace(ACRONYM_PLURAL_RE, (_m, run) => run[0] + run.slice(1).toLowerCase() + 's')
  const out = depluralize(snakify(deacronymed))
    .replace(/[^a-zA-Z_0-9]/g, '')
  CANONIZE_CACHE.set(s, out)
  return out
}


const CANONIZE_FIELD_CACHE = new Map<string, string>()

function resplitFromCmp(
  entname: string,
  cmp: string,
  why: string[],
  breaks?: Record<string, string>,
): string {
  if (null == entname || '' === entname || entname.includes('_')) {
    return entname
  }

  if (null != cmp && '' !== cmp && cmp.includes('_')) {
    const seg = cmp.split('_')
    let acc = ''
    for (let i = 0; i < seg.length && acc.length < entname.length; i++) {
      acc += seg[i]
      if (acc === entname) {
        const split = seg.slice(0, i + 1).join('_')
        why.push('resplit-from-cmp=' + split)
        return split
      }
    }
  }

  const split = breaks?.[entname]
  if (null != split) {
    why.push('word-break=' + split)
    return split
  }

  return entname
}


// Multi-word runs from tags, operationIds and component names, keyed by their
// letters; where runs disagree, the first in sorted order.
function wordBreaks(def: any): Record<string, string> {
  const names: string[] = []
  for (const tag of Array.isArray(def?.tags) ? def.tags : []) {
    names.push(canonize(String(tag?.name ?? '')))
  }
  for (const pathdef of Object.values(def?.paths ?? {}) as any[]) {
    for (const opdef of Object.values(pathdef ?? {}) as any[]) {
      if (null == opdef || 'object' !== typeof opdef || Array.isArray(opdef)) {
        continue
      }
      for (const tag of Array.isArray(opdef.tags) ? opdef.tags : []) {
        names.push(canonize(String(tag)))
      }
      if ('string' === typeof opdef.operationId) {
        names.push(canonize(opdef.operationId))
      }
    }
  }
  for (const name of Object.keys(def?.components?.schemas ?? def?.definitions ?? {})) {
    names.push(canonizeCmpName(name))
  }
  const found: Record<string, string[]> = Object.create(null)
  for (const name of names) {
    const words = name.split('_').filter((word) => '' !== word)
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 2; j <= words.length; j++) {
        const run = [...words.slice(i, j - 1), depluralize(words[j - 1])]
        const key = run.join('')
        ;(found[key] = found[key] ?? []).push(run.join('_'))
      }
    }
  }
  const breaks: Record<string, string> = Object.create(null)
  for (const key of sortedKeys(found)) {
    breaks[key] = [...found[key]].sort()[0]
  }
  return breaks
}


function canonizeField(s: string) {
  if (null == s || '' === s) return ''
  const cached = CANONIZE_FIELD_CACHE.get(s)
  if (undefined !== cached) return cached
  const out = transliterate(s).replace(/[^a-zA-Z_0-9]/g, '')
  CANONIZE_FIELD_CACHE.set(s, out)
  return out
}


// Field names are WIRE identifiers: the entity-name canonizer would rename
// modelType to model_type and items to item, keys the server never sends.
function fieldName(prop: string): string {
  return canonizeField(normalizeFieldName(prop))
}


function stripSchemaNamespace(name: string): string {
  if (null == name || !name.includes('.')) return name
  const segs = name.split('.')
  for (let i = segs.length - 1; i >= 0; i--) {
    const seg = segs[i]
    if (seg.length >= 3 && !/^v?\d+$/i.test(seg)) {
      return seg
    }
  }
  return name
}


// Canonical form of an OpenAPI component schema name, for use as an
// entity-name candidate and as the frequency-metric key. Must be applied
// uniformly wherever schema refs are counted or resolved (MeasureRef,
// ResolveEntityComponent, findcmps) so the metric keys stay consistent.
function canonizeCmpName(orig: string): string {
  return canonize(stripToolAffixes(stripSchemaNamespace(orig)))
}


const TOOL_SUFFIX_RE = /^(.*[a-z0-9])(Output|Input)$/

// A generator's module path and its Output or Input are no part of a name.
function stripToolAffixes(name: string): string {
  if (null == name) return name
  const at = name.lastIndexOf('__')
  const bare = 0 < at && at + 2 < name.length ? name.slice(at + 2) : name
  return bare.match(TOOL_SUFFIX_RE)?.[1] ?? bare
}


// One name's words as a run of the other's, so a qualified name agrees with
// its bare noun, and an abbreviation agrees with the word it opens.
function sameName(a: string, b: string): boolean {
  const same = (x: string, y: string) => x === y ||
    (2 < Math.min(x.length, y.length) && (x.startsWith(y) || y.startsWith(x)))
  const within = (inner: string[], outer: string[]) => {
    for (let i = 0; i + inner.length <= outer.length; i++) {
      if (inner.every((word, j) => same(word, outer[i + j]))) {
        return true
      }
    }
    return false
  }
  const as = a.split('_')
  const bs = b.split('_')
  return within(as, bs) || within(bs, as)
}


type NearMiss = {
  margin: number
  support: string[]
  alternatives: { name: string, sources: string[] }[]
}

// The names a route's evidence gives against the entity chosen for it, less
// those its actions already carry. The margin is the sources behind the
// entity less those behind only the strongest alternative, so below zero the
// rules overrode the evidence. A tag only backs the entity: as a rival it is
// the module a route sits in, which the path outranks by rule.
function nearMiss(entity: string, evidence: [string, string][], actions: string[] = []):
  NearMiss | null {
  const named = evidence.filter(([, name]) => '' !== name)
  const sources = (name: string) =>
    named.filter(([, other]) => sameName(other, name)).map(([source]) => source)
  const names = [...new Set(named
    .filter(([source]) => 'tag' !== source)
    .map(([, name]) => name))]
    .filter((name) => !sameName(name, entity) &&
      !actions.some((action) => sameName(name, action)))
  if (0 === names.length) {
    return null
  }
  const support = sources(entity)
  const alternatives = names
    .map((name) => ({ name, sources: sources(name).filter((src) => !support.includes(src)) }))
    .filter((alternative) => 0 < alternative.sources.length)
    .sort((a, b) => b.sources.length - a.sources.length ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (0 === alternatives.length) {
    return null
  }
  return { margin: support.length - alternatives[0].sources.length, support, alternatives }
}


const NEAR_MISS_HEADER = [
  '# Routes whose own evidence names something other than the entity the guide',
  '# gave them, closest first. Columns: margin, route, entity (its sources),',
  '# alternatives (their sources). The margin is the sources behind the entity',
  '# less those behind only the strongest alternative.',
]

// The near-miss report, one tab-separated line per route.
function nearMissText(entries: ({ route: string, entity: string } & NearMiss)[]): string {
  const named = (name: string, sources: string[]) =>
    0 === sources.length ? name : name + ' (' + sources.join(', ') + ')'
  return [
    ...NEAR_MISS_HEADER,
    ...entries.map((entry) => [
      String(entry.margin),
      entry.route,
      named(entry.entity, entry.support),
      entry.alternatives.map((alt) => named(alt.name, alt.sources)).join('; '),
    ].join('\t')),
    '',
  ].join('\n')
}


const READ_METHODS = ['GET', 'QUERY', 'HEAD', 'OPTIONS']


// A whole component: a pointer into one (Garden/properties/totals) is not.
const CMP_REF_RE = /\/(components\/schemas|definitions)\/([^/]+)$/

// The canonical name of the component a reference points to.
function cmpRefName(xref: string): string {
  const m = xref.match(CMP_REF_RE)
  return null == m ? xref : canonizeCmpName(m[2])
}


// Entity names with one key meet as one class in PHP and one file on a
// case-insensitive file system: `use_case` and `usecase` are `usecase`.
function foldName(name: string): string {
  return String(camelify(name)).toLowerCase()
}


const FIRST_LETTER_RE = /[a-zA-Z]/


// Formats a route segment may name beside its resource, or alone.
const FORMAT_EXTENSIONS = new Set([
  'json', 'xml', 'csv', 'tsv', 'yaml', 'yml', 'txt', 'html', 'htm', 'rss',
  'atom', 'jsonl', 'ndjson', 'geojson',
])

// A route segment as the guide reads it: {id}.json and ${id} are {id},
// repos.json and data.{format} are repos and data, and a format alone (json)
// names nothing.
function guideSegment(seg0: string): string | null {
  const seg = seg0.replace(/\$\{/g, '{')
  const dot = dotOutsidePlaceholder(seg)
  if (0 === dot) return null
  if (0 < dot) return seg.slice(0, dot)
  return FORMAT_EXTENSIONS.has(seg.toLowerCase()) ? null : seg
}

// A segment as a selector: a format dropped, a dotted name kept whole.
function selectorSegment(seg0: string): string | null {
  const seg = seg0.replace(/\$\{/g, '{')
  const held = seg.match(/^(\{[^}]+\})\.(?:[A-Za-z0-9]+|\{[^}]+\})$/)
  if (null != held) return held[1]
  const named = seg.match(/^([^{}.]+)\.([A-Za-z0-9]+|\{[^}]+\})$/)
  if (null != named && ('{' === named[2][0] || FORMAT_EXTENSIONS.has(named[2].toLowerCase()))) {
    return named[1]
  }
  return FORMAT_EXTENSIONS.has(seg.toLowerCase()) ? null : seg
}

// The formats a route names, which its selector leaves out.
function pathFormats(path: string): string[] {
  return path.replace(/[?#].*$/, '').replace(/\$\{/g, '{').split('/').flatMap((seg: string) => {
    const format = '' === seg ? '' : seg.slice((selectorSegment(seg) ?? '').length).replace(/^\./, '')
    return '' === format || isParam(format) ? [] : [format.toLowerCase()]
  })
}

// What precedes this dot names a segment; what follows does not.
function dotOutsidePlaceholder(seg: string): number {
  let depth = 0
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i]
    depth += '{' === c ? 1 : '}' === c ? -1 : 0
    if ('.' === c && 0 === depth) return i
  }
  return -1
}

// The guide's parts of a route, query and fragment cut; a route that is all
// fragment, or of formats alone, keeps them.
function guideParts(path: string, segment = guideSegment): string[] {
  const split = (route: string) => route.replace(/\?.*$/, '').split('/').filter((p: string) => '' !== p)
  const cut = split(path.replace(/#.*$/, ''))
  const parts = 0 === cut.length ? split(path) : cut
  const kept = parts.map(segment).filter((p): p is string => null != p)
  return 0 === kept.length ? parts : kept
}

function guidePath(path: string): string {
  return '/' + guideParts(path).join('/')
}

function selectorParts(path: string): string[] {
  return guideParts(path, selectorSegment)
}

function selectorPath(path: string): string {
  return '/' + selectorParts(path).join('/')
}


// aontu cannot unify a spread with a key Object.prototype owns, so no entity
// is given one of these names. Listed, not read, so both ports agree.
const PROTOTYPE_NAMES = new Set([
  'constructor', '__defineGetter__', '__defineSetter__', 'hasOwnProperty',
  '__lookupGetter__', '__lookupSetter__', 'isPrototypeOf',
  'propertyIsEnumerable', 'toString', 'valueOf', '__proto__', 'toLocaleString',
])

function guardPrototypeName(s: string): string {
  return PROTOTYPE_NAMES.has(s) ? s + '_item' : s
}


function prefixLeadingDigit(s: string): string {
  if (null == s || '' === s) return s
  const first = s.charCodeAt(0)
  if (first < 48 || first > 57) return s
  const letter = s.match(FIRST_LETTER_RE)
  const upper = null != letter && letter[0] >= 'A' && letter[0] <= 'Z'
  return (upper ? 'N' : 'n') + s
}


// Sanitize a raw slug into a clean kebab-case string suitable for
// conversion to a valid JS identifier (via camelify/snakify/etc).
function sanitizeSlug(s: string): string {
  if (null == s || '' === s) return 'unknown'
  // Transliterate accented characters to ASCII
  let out = transliterate(s)
  // Replace underscores and dots with hyphens (treat as word separators)
  out = out.replace(/[_.]/g, '-')
  // Strip all non-alphanumeric, non-hyphen chars
  out = out.replace(/[^a-zA-Z0-9-]/g, '')
  // Collapse multiple/leading/trailing hyphens
  out = out.replace(/-+/g, '-').replace(/^-|-$/g, '')

  // Merge standalone number segments with preceding word
  // e.g. ec-2-shop -> ec2-shop, advice-slip-api-2 -> advice-slip-api2
  const raw = out.split('-').filter(p => p.length > 0)
  const parts: string[] = []
  for (const p of raw) {
    if (/^\d+$/.test(p) && parts.length > 0) {
      parts[parts.length - 1] += p
    } else {
      parts.push(p)
    }
  }
  out = parts.join('-')

  if (!out) return 'unknown'

  return prefixLeadingDigit(out)
}


// Convert a raw slug to a valid PascalCase identifier.
// Applies sanitizeSlug first, then converts to PascalCase.
function slugToPascalCase(s: string): string {
  const slug = sanitizeSlug(s)
  if (slug === 'unknown') return 'Unknown'
  return slug
    .split('-')
    .map(p => p.charAt(0).toUpperCase() + p.slice(1))
    .join('')
}


const BOOLEAN_NAME_RE = /^(is_|has_|can_|should_|allow_|enabled$|disabled$|active$|visible$|deleted$|verified$|public$|private$|locked$|archived$|blocked$)/
const INTEGER_NAME_RE = /(_count$|_number$|^total_|^count_|^num_|^limit$|^page$|^offset$|^per_page$|^page_size$|^size$|^skip$)/
const NUMBER_NAME_RE = /^(latitude$|longitude$|lat$|lng$|lon$|price$|amount$|rate$|score$|weight$|height$|width$|depth$|radius$|distance$|duration$|percentage$|percent$)/
const STRING_NAME_RE = /^(url$|href$|link$|uri$|email$|name$|title$|description$|slug$|path$|label$|username$|password$|token$|key$)/
const ID_NAME_RE = /(_id$|^id$)/

function inferFieldType(name: string, specType: any): any {
  // A nullable type is inferred by its other member, and keeps its null.
  const own = nonNullType(specType)
  if (null != own && own !== specType) {
    const inferred = inferFieldType(name, own)
    return inferred === own ? specType :
      [specType[0], specType[1].map((member: any) => own === member ? inferred : member)]
  }

  // Only override $ANY, or $STRING for boolean-patterned names
  if ('`$ANY`' === specType) {
    if (BOOLEAN_NAME_RE.test(name)) return '`$BOOLEAN`'
    if (ID_NAME_RE.test(name)) return '`$STRING`'
    if (INTEGER_NAME_RE.test(name)) return '`$INTEGER`'
    if (NUMBER_NAME_RE.test(name)) return '`$NUMBER`'
    if (STRING_NAME_RE.test(name)) return '`$STRING`'
  }
  else if ('`$STRING`' === specType) {
    if (BOOLEAN_NAME_RE.test(name)) return '`$BOOLEAN`'
  }
  return specType
}


function humanTitle(name: string): string {
  return snakify(name).split('_').filter(Boolean)
    .map(word => word[0].toUpperCase() + word.slice(1)).join(' ')
}


function normalizeFieldName(s: string): string {
  if (null == s || '' === s) return ''
  return s
    .replace(/\[\]/g, '')
    .replace(/[\[\].]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}


function canonizeParam(name: string): string {
  return depluralize(snakify(normalizeFieldName(name)))
}


// A guide may key a rename by the definition's spelling, its normalized form
// or its canonical form.
function renameTarget(wire: string, renames?: Record<string, any> | null): string | undefined {
  for (const key of [wire, normalizeFieldName(wire), canonizeParam(wire)]) {
    const target = null != renames && Object.prototype.hasOwnProperty.call(renames, key) ?
      renames[key] : undefined
    if ('string' === typeof target && '' !== target) {
      return target
    }
  }
  return undefined
}


function paramName(wire: string, renames?: Record<string, any> | null): string {
  return renameTarget(wire, renames) ?? canonizeParam(wire)
}


const MIN_ENTITY_NAME_LEN = 3
const MAX_ENTITY_NAME_LEN = 67

function ensureMinEntityName(
  name: string,
  existing: Record<string, any>,
): string {
  let padded = name.replace(/[^a-zA-Z_0-9]/g, '').replace(/^_+/, '')

  // Truncate sentence-length names by taking leading segments
  if (padded.length > MAX_ENTITY_NAME_LEN) {
    const parts = padded.split('_')
    let truncated = ''
    for (const part of parts) {
      const next = truncated === '' ? part : truncated + '_' + part
      if (next.length > MAX_ENTITY_NAME_LEN) break
      truncated = next
    }
    padded = truncated || parts[0].substring(0, MAX_ENTITY_NAME_LEN)
  }

  // Only a single character is padded, judged before the digit guard.
  const single = padded.length < 2
  padded = guardPrototypeName(prefixLeadingDigit(padded))
  if (single && padded.length < MIN_ENTITY_NAME_LEN) {
    const padding = 'nt'.substring(0, MIN_ENTITY_NAME_LEN - padded.length)
    padded = padded + padding
  }

  if (padded !== name && null != existing[padded]) {
    if (existing[padded].longname === name) {
      return padded
    }
    let i = 2
    while (null != existing[padded + i]) {
      if (existing[padded + i].longname === name) {
        return padded + i
      }
      i++
    }
    padded = padded + i
  }

  return padded
}


const WRAPPER_WORDS = [
  'response', 'result', 'ok', 'envelope', 'wrapper', 'payload', 'page', 'paginated',
  'list', 'collection', 'data', 'body', 'output', 'reply',
]

// The component a wrapper-shaped name wraps, by wrapper words beside it or a
// shared wrapper-word prefix naming no component: null for no wrapper, '' for
// a wrapper of nothing nameable.
function wrapperOf(name: string, known: string[]): string | null {
  const words = name.split('_').filter((w) => '' !== w)

  // A name of the form noun-for-parent-response, or noun-for-parent once the
  // response suffix is cleaned away, wraps the noun; `per` reads as `for`.
  const forAt = words.findIndex((word) => 'for' === word || 'per' === word)
  if (0 < forAt && forAt < words.length - 1) {
    const held = depluralize(words.slice(0, forAt).join('_'))
    if (known.includes(held)) {
      return held
    }
  }

  let inner: string | null = null
  let at = -1
  for (const k of known) {
    const kw = k.split('_').filter((w) => '' !== w)
    if (k === name || 0 === kw.length || (null != inner && kw.length <= inner.split('_').length)) {
      continue
    }
    for (let i = 0; i + kw.length <= words.length; i++) {
      if (kw.every((w, j) => w === words[i + j])) {
        inner = k
        at = i
        break
      }
    }
  }

  if (null != inner) {
    const kw = inner.split('_').length
    const rest = [...words.slice(0, at), ...words.slice(at + kw)]
    if (0 < rest.length && rest.every((w) => WRAPPER_WORDS.includes(w))) {
      return inner
    }
  }

  const unversioned = known.map((k) => k.replace(/_v\d+$/, ''))
  for (let n = words.length - 1; 2 <= n; n--) {
    const prefix = words.slice(0, n).join('_')
    if (unversioned.includes(prefix)) {
      break
    }
    const members = known.filter((k) => k !== name && k.startsWith(prefix + '_')).length
    if (2 <= members && words.slice(0, n).some((w) => WRAPPER_WORDS.includes(w))) {
      return inner ?? ''
    }
  }

  return null
}


// Unconditional suffixes: framework noise, always stripped.
const CMP_SUFFIXES = ['_rest_controller', '_controller', '_response', '_request']

// Longest first: the first suffix a name ends with is the only one tried.
const CMP_GUARDED_SUFFIXES = [
  '_create_response', '_update_response', '_page_response',
  '_response_collection', '_response_single', '_response_dto',
  '_collection', '_single', '_dto', '_page',
]

const CMP_RESULT_VERBS = [
  'list', 'create', 'show', 'update', 'delete', 'remove',
  'get', 'edit', 'resolve', 'rotate', 'search', 'add',
]

const CMP_PREFIXES = ['get_', 'post_', 'put_', 'delete_', 'patch_']

// The leading word run more than half the components, and at least two,
// share; none where a path literal, a whole component name or a wrapper word
// holds it.
function cmpNamespace(def: any): string | null {
  const schemas = def?.components?.schemas ?? def?.definitions
  const names = sortedKeys(schemas).map((name) =>
    canonizeCmpName(name).split('_').filter((word) => '' !== word))
  const run: string[] = []
  let shared = 0
  for (;;) {
    const at = run.length
    const tally: Record<string, number> = Object.create(null)
    for (const words of names) {
      if (at + 1 < words.length && run.every((word, i) => words[i] === word)) {
        tally[words[at]] = (tally[words[at]] ?? 0) + 1
      }
    }
    const next = sortedKeys(tally).find((word) =>
      0 === at ? names.length < 2 * tally[word] : shared === tally[word])
    if (null == next) {
      break
    }
    run.push(next)
    shared = tally[next]
  }
  if (shared < 2 || run.some((word) => WRAPPER_WORDS.includes(word)) ||
    names.some((words) => words.join('_') === run.join('_'))) {
    return null
  }
  const held = run.map((word) => depluralize(word))
  const literals = Object.keys(def?.paths ?? {}).flatMap((p) => guideParts(p))
    .filter((part) => !isParam(part))
    .map((part) => literalName(part).split('_').map((word) => depluralize(word)))
  const holds = (words: string[]) => words.some((_, i) =>
    i + held.length <= words.length && held.every((word, j) => words[i + j] === word))
  return literals.some(holds) ? null : run.join('_')
}


// A name less its namespace, when a name remains.
function stripNamespace(name: string, namespace?: string | null): string {
  if (null == namespace || !name.startsWith(namespace + '_')) {
    return name
  }
  const rest = name.slice(namespace.length + 1)
  return rest.replace(/_/g, '').length < 3 ? name : rest
}


const OPERATION_VERBS = [
  ...CMP_RESULT_VERBS, 'post', 'put', 'patch', 'fetch', 'find', 'retrieve', 'read', 'add',
]

// An operationId leads with its action, so get_service_status names
// service_status. The verb stays when what follows is too short to name one.
function stripOperationVerb(opid: string): string {
  const cut = opid.indexOf('_')
  if (cut < 0) return opid
  const rest = opid.substring(cut + 1)
  return OPERATION_VERBS.includes(opid.substring(0, cut)) && 3 <= rest.length ? rest : opid
}

// A guide node (entity, path or op) is active unless guide.aontu explicitly
// says otherwise. `active` has always been declared in the guide model and
// documented as the escape hatch for a misclassified entity; this is the
// single place that decides what it means, so entity/flow/operation transforms
// cannot drift on it.
function guideActive(node: any): boolean {
  return false !== node?.active
}


// The operations of a guide path's op map. An entry that is none of them, a verb such
// as `merge` or a typo, is dropped WITH A WARNING: guide.aontu is the only correction
// surface (ADR-002), so a correction that vanishes silently defeats it.
const GUIDE_OPS = ['load', 'list', 'create', 'update', 'remove', 'patch']


// The operation a guide path's op entry is: its key, else the one it names.
function guideOpName(key: string, gop: any): string {
  return GUIDE_OPS.includes(key) || 'string' !== typeof gop?.op ? key : gop.op
}


// The op entries of a guide path that are one of the operations, in their order.
function opsNamed(gpath: any, ...opnames: string[]): any[] {
  const gops = gpath?.op ?? {}
  const keys = Object.keys(gops).sort((a: string, b: string) => a < b ? -1 : a > b ? 1 : 0)
  return opnames.flatMap((opname) => [
    ...keys.filter((key) => key === opname),
    ...keys.filter((key) => key !== opname && guideOpName(key, gops[key]) === opname),
  ]).map((key) => gops[key])
}


// The entries of a guide path's action map that are switched on.
function activeActions(actions: any): Record<string, any> {
  return Object.fromEntries(Object.entries(actions ?? {})
    .filter(([, action]: [string, any]) => guideActive(action)))
}


const AUTH_TOKEN_FIELDS = [
  'access_token', 'accessToken', 'access-token',
  'id_token', 'idToken',
  'token', 'jwt',
]

// What the exchange SENDS. Optional: an operation answering with an access
// token is an exchange whether or not apidef recognises the credential it
// takes, and sdkgen carries its own default for the field name.
const AUTH_CREDENTIAL_FIELDS = [
  'refresh_token', 'refreshToken', 'refresh-token',
  'client_secret', 'clientSecret',
  'assertion', 'grant_type', 'grantType',
  'api_key', 'apiKey', 'apikey',
  'password', 'code',
]

function authExchangeOp(
  op: any,
  specSecured: boolean
): { request: string | null, response: string } | null {
  if (true !== specSecured) {
    return null
  }

  if (!Array.isArray(op?.security) || 0 !== op.security.length) {
    return null
  }

  if ('POST' !== String(op?.method ?? '').toUpperCase()) {
    return null
  }

  const response = firstFieldMatch(
    schemaProps(successResponseSchema(op?.responses)), AUTH_TOKEN_FIELDS)

  if (null == response) {
    return null
  }

  const request = firstFieldMatch(
    schemaProps(requestBodySchema(op?.requestBody)), AUTH_CREDENTIAL_FIELDS)

  return { request, response }
}


// What is wrong with a definition's `paths`, or null when it is an object.
function pathsProblem(def: any): string | null {
  const paths = def?.paths
  if (undefined === paths) {
    return '"paths" is missing'
  }
  if (null !== paths && 'object' === typeof paths && !Array.isArray(paths)) {
    return null
  }
  const what = null === paths ? 'null' : Array.isArray(paths) ? 'an array' :
    'a ' + typeof paths
  return '"paths" is ' + what + ', not an object'
}


const SOURCE_SPACE = ' \t\r\n'

const SOURCE_NUMBER =
  /^[-+]?(?:0(?:[xX][0-9a-fA-F_]+|[oO][0-7_]+|[bB][01_]+)|\.?[0-9](?:[0-9_]*[0-9])?(?:\.(?:[0-9](?:[0-9_]*[0-9])?)?)?(?:[eE][-+]?[0-9](?:[0-9_]*[0-9])?)?)$/


// Why a source that opens with a bracket looks cut off, or null. What strict
// JSON accepts is complete; otherwise the scan reads as the lenient parser
// does: inside an unquoted value a quote, an opening bracket and `//` are
// text, and `#` needs a space; such a value runs on past its line unless it
// is a number; and a line that starts with `/` starts one.
function cutOffProblem(src: string): string | null {
  const text = 0xFEFF === src.charCodeAt(0) ? src.slice(1) : src
  let i = skipSourceSpace(text, 0)
  if ('{' !== text[i] && '[' !== text[i]) {
    return null
  }
  try {
    JSON.parse(text)
    return null
  }
  catch (_err: any) {
    // Not strict JSON, so scanned.
  }

  let depth = 0
  let mode: 'start' | 'plain' | 'after' = 'start'
  let spaced = true
  let linestart = false
  let from = 0
  let to = 0
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (SOURCE_SPACE.includes(c)) {
      spaced = true
      if ('\n' === c || '\r' === c) {
        linestart = true
        if ('plain' === mode && SOURCE_NUMBER.test(text.slice(from, to))) {
          mode = 'after'
        }
      }
      i++
    }
    else if ('#' === c && ('plain' !== mode || spaced)) {
      i = sourceLineEnd(text, i)
    }
    else if ('/' === c && 'plain' !== mode && !linestart && ('/' === next || '*' === next)) {
      i = '/' === next ? sourceLineEnd(text, i) : sourceCommentEnd(text, i)
      spaced = true
    }
    else {
      spaced = false
      linestart = false
      if (('"' === c || '\'' === c) && 'plain' !== mode) {
        i = sourceQuoteEnd(text, i)
        if (i < 0) {
          return 'ends inside a string'
        }
        mode = 'after'
      }
      else if (('{' === c || '[' === c) && 'plain' !== mode) {
        depth++
      }
      else if ('}' === c || ']' === c) {
        depth = Math.max(0, depth - 1)
        mode = 'after'
      }
      else if (',' === c ||
        (':' === c && ('plain' !== mode || null == next || SOURCE_SPACE.includes(next)))) {
        mode = 'start'
      }
      else {
        if ('plain' !== mode) {
          from = i
        }
        mode = 'plain'
        to = i + 1
      }
      i++
    }
  }
  return 0 < depth ? 'ends with a bracket still open' : null
}


function skipSourceSpace(text: string, i: number): number {
  while (i < text.length) {
    const c = text[i]
    if (SOURCE_SPACE.includes(c)) {
      i++
    }
    else if ('#' === c || ('/' === c && '/' === text[i + 1])) {
      i = sourceLineEnd(text, i)
    }
    else if ('/' === c && '*' === text[i + 1]) {
      i = sourceCommentEnd(text, i)
    }
    else {
      break
    }
  }
  return i
}


function sourceLineEnd(text: string, i: number): number {
  while (i < text.length && '\n' !== text[i] && '\r' !== text[i]) {
    i++
  }
  return i
}


function sourceCommentEnd(text: string, i: number): number {
  const end = text.indexOf('*/', i + 2)
  return end < 0 ? text.length : end + 2
}


// The closing quote's index, or -1. A single-quoted string doubles its quote
// and takes a backslash as text, as YAML does.
function sourceQuoteEnd(text: string, i: number): number {
  const quote = text[i]
  let j = i + 1
  while (j < text.length) {
    if ('"' === quote && '\\' === text[j]) {
      j += 2
    }
    else if (quote === text[j]) {
      if ('\'' === quote && '\'' === text[j + 1]) {
        j += 2
      }
      else {
        return j
      }
    }
    else {
      j++
    }
  }
  return -1
}


// Does the spec require a credential by default? Only a non-empty top-level
// `security` makes a per-operation `security: []` meaningful.
function specSecuredByDefault(def: any): boolean {
  return Array.isArray(def?.security) && 0 < def.security.length
}


// The 2xx body schema, OpenAPI 3 (`content`) or Swagger 2 (`schema`).
function successResponseSchema(responses: any): any {
  const res = responses?.['200'] ?? responses?.[200] ??
    responses?.['201'] ?? responses?.[201] ?? rangeResponse(responses)
  if (null == res) {
    return null
  }
  return responseSchema(res) ?? null
}


const JSON_MEDIA_RE = /^[^/;]+\/([^;]*\+)?json\s*(;.*)?$/i

// The content a response is read from: JSON first, then any other JSON type,
// then the any-type range unless it declares binary content.
function jsonContent(content: any): any {
  const type = jsonMediaType(content)
  return null == type ? undefined : content[type]
}


function jsonMediaType(content: any): string | undefined {
  if (null == content || 'object' !== typeof content) {
    return undefined
  }
  const type = null != content['application/json'] ? 'application/json' :
    sortedKeys(content).find((media) => JSON_MEDIA_RE.test(media)) ?? '*/*'
  const schema = content['*/*']?.schema
  const binary = '*/*' === type && 'string' === schema?.type && 'binary' === schema?.format
  return null == content[type] || binary ? undefined : type
}


// The place, within a response, of its first example that is an object or a list.
function examplePlace(response: any): string[] | undefined {
  const media = ['content', jsonMediaType(response?.content) ?? '']
  const named = Object.keys(valueAt(response, [...media, 'examples']) ?? {})
  return [
    [...media, 'example'],
    ...named.map((name) => [...media, 'examples', name, 'value']),
    [...media, 'schema', 'example'],
    ['example'],
    ['examples', 'application/json'],
    ['schema', 'example'],
  ].find((place) => null != exampleNode(valueAt(response, place)))
}


// An object or a list, or the text of one as JSON.
function exampleNode(value: any): any {
  if ('string' !== typeof value) {
    return null != value && 'object' === typeof value ? value : undefined
  }
  if (!/^\s*[[{]/.test(value)) {
    return undefined
  }
  try {
    return JSON.parse(value)
  }
  catch {
    return undefined
  }
}


function valueAt(node: any, place: string[]): any {
  return place.reduce((held, name) => null == held || 'object' !== typeof held ||
    !Object.prototype.hasOwnProperty.call(held, name) ? undefined : held[name], node)
}


// A response's schema, OpenAPI 3 (`content`) or Swagger 2 (`schema`).
function responseSchema(response: any): any {
  return jsonContent(response?.content)?.schema ?? response?.schema
}


// A range code answers for the success codes a definition does not name.
function rangeResponse(responses: any): any {
  if (null == responses || null != responses['200'] || null != responses['201'] ||
    null != responses['202']) {
    return undefined
  }
  return responses['2XX'] ?? responses['2xx']
}


function requestBodySchema(requestBody: any): any {
  if (null == requestBody) {
    return null
  }
  return requestBody.content?.['application/json']?.schema ?? null
}


// Sorted, not definition order, which the Go parser does not keep.
function schemaProps(schema: any): string[] {
  const props = schema?.properties
  if (null == props || 'object' !== typeof props) {
    return []
  }
  return sortedKeys(props)
}


function firstFieldMatch(props: string[], names: string[]): string | null {
  const lower = new Map<string, string>()
  for (const p of props) {
    const k = p.toLowerCase()
    if (!lower.has(k)) {
      lower.set(k, p)
    }
  }
  for (const name of names) {
    const hit = lower.get(name.toLowerCase())
    if (null != hit) {
      return hit
    }
  }
  return null
}


function cleanComponentName(
  name: string,
  isKnownCmp?: (canonizedRemainder: string) => boolean,
  namespace?: string | null,
): string {
  let cleaned = stripNamespace(name, namespace)
  let stripped = false

  // Version-tolerant known-schema probe. APIs that version their schemas name
  // the base type SeverityV1 / IncidentV2, so a guard asking only for
  // 'severity' misses by exactly the version suffix and every wrapper survives.
  const knownWithVersion = (remainder: string, version: string | null) => {
    if (null == isKnownCmp) return false
    if (isKnownCmp(remainder)) return true
    return null != version && isKnownCmp(remainder + '_v' + version)
  }

  // Split a trailing _v<N> off before any suffix matching, and remember it for
  // the guard probe above. If nothing ends up stripping, the version is put
  // BACK: a versioned schema that is a real entity (IncidentV2) must keep its
  // name, or every such API silently renames.
  let version: string | null = null
  const preVersion = cleaned
  {
    const vm = cleaned.match(/^(.*)_v(\d+)$/)
    if (vm) {
      version = vm[2]
      cleaned = vm[1]
    }
  }

  // <namespace>_<verb>[_<object>]_result -> the object, else the namespace.
  if (null != isKnownCmp && cleaned.endsWith('_result')) {
    const base = cleaned.slice(0, -'_result'.length)
    const parts = base.split('_')
    const vI = parts.findIndex(p => CMP_RESULT_VERBS.includes(p))
    if (vI >= 0) {
      const after = parts.slice(vI + 1).join('_')
      const before = parts.slice(0, vI).join('_')
      // The namespace is the collection (CallRoutes), the record its item
      // (CallRouteAllowedCaller), so the namespace is tried singular too.
      const cands = after
        ? [canonize(depluralize(after)), canonize(depluralize(before + '_' + after)),
          canonize(depluralize(before) + '_' + depluralize(after)), canonize(depluralize(before))]
        : [canonize(depluralize(before))]
      for (const cand of cands) {
        if (cand.length >= 3 && knownWithVersion(cand, version)) {
          return cand
        }
      }
    }
  }

  if (null != isKnownCmp) {
    for (const suffix of CMP_GUARDED_SUFFIXES) {
      if (cleaned.endsWith(suffix)) {
        const parts = cleaned.split('_')
        const suffixParts = suffix.split('_').filter(s => s !== '').length
        const remainder = canonize(parts.slice(0, parts.length - suffixParts).join('_'))
        if (remainder.length >= 3 && knownWithVersion(remainder, version)) {
          cleaned = remainder
          stripped = true
        }
        break
      }
    }
  }

  if (!stripped) {
    for (const suffix of CMP_SUFFIXES) {
      if (cleaned.endsWith(suffix)) {
        const parts = cleaned.split('_')
        const suffixParts = suffix.split('_').filter(s => s !== '').length
        cleaned = canonize(parts.slice(0, parts.length - suffixParts).join('_'))
        break
      }
    }
  }

  // A list wrapper names its records: list_asset is asset, when asset is known.
  if (null != isKnownCmp && cleaned.startsWith('list_')) {
    const remainder = canonize(cleaned.substring('list_'.length))
    if (remainder.length >= 3 && knownWithVersion(remainder, version)) {
      cleaned = remainder
      stripped = true
    }
  }

  // Nothing stripped it: restore the version suffix removed above.
  if (!stripped && cleaned === preVersion.replace(/_v\d+$/, '') && null != version) {
    cleaned = preVersion
  }

  for (const prefix of CMP_PREFIXES) {
    if (cleaned.startsWith(prefix)) {
      const remainder = cleaned.substring(prefix.length)
      if (remainder.length >= 3) {
        cleaned = remainder
      }
      break
    }
  }

  return cleaned
}


function warnOnError(where: string, warn: Warner, fn: Function, result?: any) {
  try {
    return fn()
  }
  catch (err: any) {
    warn({
      note: 'Error in ' + where + ': ' + err.message,
      err
    })
    return result
  }
}



function debugpathOn(): boolean {
  const apipath = process.env.APIDEF_DEBUG_PATH
  return null != apipath && '' !== apipath
}


function debugpath(pathStr: string, methodName: string | null | undefined, ...args: any[]): void {
  const apipath = process.env.APIDEF_DEBUG_PATH

  if (null == apipath || '' === apipath) return

  if ('ALL' !== apipath) {
    const [targetPath, targetMethod] = apipath.split(':')

    // Check if path matches
    if (pathStr !== targetPath) return

    if (targetMethod && methodName) {
      if (methodName.toLowerCase() !== targetMethod.toLowerCase()) return
    }
  }

  KONSOLE_LOG(methodName || '', ...args)
}


// The paths of a definition, in order, so that those with one beginning stand
// together: with the names of their parameters, and without.
const orderedPaths = new WeakMap<object, Record<string, string[]>>()


// The number of paths that start with a prefix; strict leaves out its own.
function findPathsWithPrefix(
  ctx: any,
  pathStr: string,
  opts?: { strict?: boolean, param?: boolean }
): number {
  const defpaths = ctx.def.paths ?? {}
  const kind = opts?.param ? 'named' : 'plain'
  const written = (path: string) => opts?.param ? path : path.replace(/\{[^}]+\}/g, '{}')

  const held = orderedPaths.get(defpaths) ?? {}
  orderedPaths.set(defpaths, held)
  const paths = held[kind] = held[kind] ?? Object.keys(defpaths).map(written).sort()

  const prefix = written(pathStr)
  let low = 0
  let high = paths.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (paths[mid] < prefix) {
      low = mid + 1
    }
    else {
      high = mid
    }
  }

  let count = 0
  for (let at = low; at < paths.length && paths[at].startsWith(prefix); at++) {
    count += opts?.strict && paths[at] === prefix ? 0 : 1
  }
  return count
}


function allcapify(s?: string) {
  return 'string' === typeof s ? snakify(s).toUpperCase() : ''
}


// Get value from object as string, and format as indicated.
// Example: nom({foo:'bar'},'Foo') -> 'Bar'
function nom(v: any, format: string): string {
  let formatstr = 'string' == typeof format ? format : null
  if (null == formatstr) {
    return '__MISSING__'
  }
  const canon = canonize(formatstr)
  let out = v?.[canon] ?? '__MISSING_' + formatstr + '__'
  out =
    /[A-Z][a-z]/.test(formatstr) ? camelify(out) :
      /[A-Z][A-Z]/.test(formatstr) ? allcapify(out) :
        /-/.test(formatstr) ? kebabify(out) : out

  return out
}


function relativizePath(path: string): string {
  const cwd = process.cwd()
  if (path.startsWith(cwd)) {
    return '.' + path.slice(cwd.length)
  }
  return path
}


// NOTE: removes inactive items by default
function getModelPath(
  model: any,
  path: string,
  flags?: { required?: boolean, only_active?: boolean }
): any {
  const required = flags?.required ?? true
  const only_active = flags?.only_active ?? true

  if (path === '') {
    if (required) {
      throw new Error('getModelPath: empty path provided')
    }
    return undefined
  }

  const parts = path.split('.')
  const fullPath = path  // Store the full path for error messages
  let current = model
  let validPath: string[] = []

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]

    if (current == null) {
      if (required) {
        const validPathStr = validPath.length > 0 ? validPath.join('.') : '(root)'
        throw new Error(
          `getModelPath: path not found at '${fullPath}'.\n` +
          `Valid path up to: '${validPathStr}'.\n` +
          `Cannot access property '${part}' of ${current === null ? 'null' : 'undefined'}.`
        )
      }
      return undefined
    }

    // Check if current is an object before using 'in' operator
    if (typeof current !== 'object' || current === null) {
      if (required) {
        const validPathStr = validPath.length > 0 ? validPath.join('.') : '(root)'
        throw new Error(
          `getModelPath: path not found at '${fullPath}'.\n` +
          `Valid path up to: '${validPathStr}'.\n` +
          `Cannot access property '${part}' of ${typeof current}.`
        )
      }
      return undefined
    }

    // Check if the key exists
    if (!(part in current)) {
      if (required) {
        const validPathStr = validPath.length > 0 ? validPath.join('.') : '(root)'
        const availableKeys = Array.isArray(current)
          ? `array indices 0-${current.length - 1}`
          : `[${Object.keys(current).join(', ')}]`

        throw new Error(
          `getModelPath: path not found at '${fullPath}'.\n` +
          `Valid path up to: '${validPathStr}'.\n` +
          `Property '${part}' does not exist.\n` +
          `Available keys: ${availableKeys}`
        )
      }
      return undefined
    }

    validPath.push(part)
    current = current[part]
  }

  if (current && only_active) {
    if (false === current.active) {
      current = undefined
    }
    if ('object' === typeof current) {
      const out: any = Array.isArray(current) ? [] : {}
      Object.entries(current).map((n: any) => {
        if (null != n[1] && false !== n[1].active) {
          if (Array.isArray(out)) {
            out.push(n[1])
          }
          else {
            out[n[0]] = n[1]
          }
        }
      })
      current = out
    }
  }

  return current
}

export type {
  PathMatch,
  NearMiss,
}


// What an allOf member holds when it only describes. The siblings of a $ref
// are ignored in OpenAPI 3.0, so a property describes one in an allOf.
const ANNOTATION_KEYS = new Set(['description', 'title', 'example', 'nullable', 'deprecated'])

const SCALAR_TYPES = new Set(['string', 'integer', 'number', 'boolean'])


// An allOf of one scalar and annotations is that scalar, under the
// annotations and then the property's own keys. Any other allOf is kept.
function collapseScalarAllOf(property: any): any {
  const members = property?.allOf
  if (!Array.isArray(members)) {
    return property
  }

  const valued = members.filter((member: any) => !isAnnotation(member))
  if (1 !== valued.length || !isScalarSchema(valued[0])) {
    return property
  }

  const { allOf: _members, ...own } = property
  return Object.assign({}, valued[0], ...members.filter(isAnnotation), own)
}


function isAnnotation(member: any): boolean {
  return null != member && 'object' === typeof member && !Array.isArray(member) &&
    Object.keys(member).every((key: string) => ANNOTATION_KEYS.has(key))
}


function isScalarSchema(schema: any): boolean {
  if (null == schema || 'object' !== typeof schema || Array.isArray(schema) ||
    null != schema.allOf || null != schema.oneOf || null != schema.anyOf) {
    return false
  }
  const types = (Array.isArray(schema.type) ? schema.type : [schema.type])
    .filter((type: any) => 'null' !== type)
  return 1 === types.length && SCALAR_TYPES.has(types[0])
}


// A property that may hold a scalar refers to the record it may hold instead.
function mayBeScalar(propSchema: any): boolean {
  const prop = collapseScalarAllOf(propSchema)
  return [prop?.type].flat().some((type: any) => SCALAR_TYPES.has(type)) ||
    [prop?.oneOf, prop?.anyOf].flat().some((branch: any) => isScalarSchema(collapseScalarAllOf(branch)))
}


// A response property only "wraps" the entity when it is a structured value
// that could contain it: an object, an array, a $ref, or a composition that
// could hold one. A scalar that shares the entity's name is a field, however
// it is composed, so the response is not unwrapped down to it.
function isEntityWrapperProp(propSchema: any): boolean {
  const prop = collapseScalarAllOf(propSchema)
  if (null == prop || 'object' !== typeof prop) {
    return false
  }
  if (null != prop.$ref) {
    return true
  }
  if (null != prop.properties ||
    null != prop.items ||
    null != prop.allOf ||
    holdsStructuredBranch(prop.oneOf) ||
    holdsStructuredBranch(prop.anyOf)) {
    return true
  }
  const t = prop.type
  return 'object' === t || 'array' === t
}


// A null branch only makes a union of scalars nullable.
function holdsStructuredBranch(branches: any): boolean {
  return null != branches && !(Array.isArray(branches) && 0 < branches.length &&
    branches.every((branch: any) => isScalarSchema(branch) || 'null' === branch?.type))
}


// The key each item of a list response wraps the record under, where the item
// holds nothing else, as each item of a Maxio list holds one record under the
// name of its type.
function itemEnvelopeKey(schema: any, names: string[]): string | null {
  if (true !== propIsList(schema)) {
    return null
  }
  const item = mergedProperties(listItems(schema))
  const keys = keysof(item)
  const key = keys[0]
  if (1 !== keys.length || !names.includes(key) || !/^[^.`$]+$/.test(key)) {
    return null
  }
  const prop = collapseScalarAllOf(item?.[key])
  return isEntityWrapperProp(prop) && true !== propIsList(prop) ? key : null
}


// The response transform that answers each item's record under its key.
function itemEnvelopeTransform(key: string): any[] {
  return ['`$EACH`', 'body', { '`$MERGE`': '`.' + key + '`' }]
}


// The key of an itemEnvelopeTransform, else null.
function itemEnvelopeOf(res: any): string | null {
  const merge = Array.isArray(res) && 3 === res.length &&
    '`$EACH`' === res[0] && 'body' === res[1] ? res[2]?.['`$MERGE`'] : null
  const m = 'string' === typeof merge ? merge.match(/^`\.([^.`$]+)`$/) : null
  return null == m ? null : m[1]
}


// A list over an object reads its records, never the object: its one envelope,
// else its one list of records beside other data, else the first of several.
function envelopeProp(resprops: any, opname: string, example?: any): string | null {
  const key = singleEnvelope(resprops, opname)
  return null == key && 'list' === opname ? listedRecords(resprops, example) : key
}


function recordLists(resprops: any): string[] {
  return keysof(resprops).filter((k: string) => isRecordList(resprops[k]) && !isIncluded(resprops, k))
}


// Beside the data: what OData adds, and what `data` refers to, in JSON:API a list, in the Twitter API an object.
function isIncluded(resprops: any, name: string): boolean {
  return ODATA_NAME_RE.test(name) || (null != resprops.data &&
    ('included' === name ? true === propIsList(resprops[name]) :
      'includes' === name && isObjectSchema(resprops[name])))
}


const ERRORS_RE = /^errors?$/i

// The errors or warnings of a request, beside what answers it: the account in
// Square's `{ bank_account, errors }` is no page of errors.
function isTroubleList(resprops: any, name: string): boolean {
  return /^(errors?|warnings?)$/i.test(name) && true === propIsList(resprops[name]) &&
    keysof(resprops).some((k: string) => k !== name && !isPageMetaProp(k) && isEntityWrapperProp(resprops[k]) &&
      !/^(errors?|warnings?)$/i.test(k))
}


// Lists of one item schema are categories of one record: the one the example
// fills is read, as the example is counted. Otherwise the first by name is,
// past one holding errors or messages.
function listedRecords(resprops: any, example?: any): string | null {
  const lists = recordLists(resprops).filter((k: string) => !isTroubleList(resprops, k))
  if (lists.length < 2) {
    return lists[0] ?? openList(resprops)
  }

  const refs = new Set(lists.map((k: string) => listItems(resprops[k])?.['x-ref']))
  if (1 === refs.size && null != [...refs][0]) {
    const filled = lists.filter((k: string) =>
      Array.isArray(example?.[k]) && 0 < example[k].length)
    if (1 === filled.length) {
      return filled[0]
    }
  }

  const status = (k: string) => isEnvelopeStatusProp(k) || isEnvelopeStatusProp(k.replace(/s$/i, ''))
  return lists.find((k: string) => !isPageMetaProp(k) && !status(k)) ?? lists[0]
}


// The one array of a page that does not say what it holds, as OpenAQ's `results`.
function openList(resprops: any): string | null {
  const key = keysof(resprops).find((k: string) => true === propIsList(resprops[k]))
  const said = (k: string) => 'items' !== k && !ANNOTATION_KEYS.has(k)
  return null != key && !isStatusWord(key) && holdsPage(resprops) &&
    !keysof(listItems(resprops[key]) ?? {}).some(said) ? key : null
}


function singleEnvelope(resprops: any, opname: string): string | null {
  const keys = keysof(resprops)
  if (0 === keys.length) {
    return null
  }

  let structured = keys.filter((k: string) => isEntityWrapperProp(resprops[k]) &&
    ('list' !== opname || !(isTroubleList(resprops, k) || isIncluded(resprops, k))))

  // A page's own metadata object, such as Vapi's `metadata` or Neon's
  // `pagination`, sits beside its records and is not a second candidate. A
  // list under such a name is records, such as Maxio's custom field metadata.
  if ('list' === opname) {
    const records = structured.filter((k: string) =>
      !isPageMetaProp(k) || true === propIsList(resprops[k]))
    if (1 === records.length && isRecordList(resprops[records[0]])) {
      structured = records
    }

    // A page that holds no data of its own reads its one list of records
    // past a list of scalars, such as Mux's timeframe, and past an object,
    // such as the filter Novu's notifications were read with. A page that
    // says where it is in the paging reads it past scalars of its own too,
    // such as whether Edgepedia's timeline was sampled.
    else if (!holdsOwnData(resprops) || holdsPagePosition(resprops)) {
      const lists = records.filter((k: string) => isRecordList(resprops[k]))
      if (1 === lists.length) {
        structured = lists
      }
    }
  }

  // A single item may carry the same metadata object a page does, such as
  // the `meta` beside each of Open Mindfulness's records.
  else {
    const items = structured.filter((k: string) => !isItemMetaProp(resprops, k))
    if (1 === items.length) {
      structured = items
    }
  }

  if (1 !== structured.length) {
    return null
  }

  const key = structured[0]
  const prop = resprops[key]

  const islist = propIsList(prop)
  if (null == islist || islist !== ('list' === opname) || (!islist && ERRORS_RE.test(key))) {
    return null
  }

  // A list of values beside data of the object's own is one of its fields,
  // such as the features a settings record enables.
  if (islist && !isRecordList(prop) && holdsOwnData(resprops) && !holdsPagePosition(resprops)) {
    return null
  }

  // Beside an `id` or other data, one object is the record's own, such as
  // Lob's link and its metadata. A single item sits beside status, paging or
  // its metadata.
  if (!islist && keys.some((k: string) => k !== key && !isItemMetaProp(resprops, k) &&
    !isEnvelopeStatusProp(k) && !isEnvelopePagingProp(k))) {
    return null
  }

  return key
}


// What a single-item envelope may hold beside its item, compared as the
// paging names are.
const ENVELOPE_STATUS_PROPS = new Set([
  'success', 'status', 'ok', 'message', 'code', 'error', 'errorcode',
  'errormessage', 'requestid', 'timestamp', 'took', 'version', 'apiversion',
  'warning',
])


// The names OData keeps for what describes an answer, such as `@odata.count`.
const ODATA_NAME_RE = /@[a-z]+\.|^odata\./i


function isEnvelopeStatusProp(name: string): boolean {
  return ODATA_NAME_RE.test(name) ||
    ENVELOPE_STATUS_PROPS.has(name.toLowerCase().replace(/[_-]/g, ''))
}


// Whether only status, paging and metadata stand beside a member, whatever
// shape they have.
function standsAlone(resprops: any, name: string): boolean {
  return keysof(resprops).every((k: string) => k === name || isStatusWord(k) || isEnvelopePageProp(k) ||
    ITEM_META_PROPS.has(k.toLowerCase().replace(/[_-]/g, '')))
}


function isStatusWord(name: string): boolean {
  return isEnvelopeStatusProp(name) || isEnvelopeStatusProp(name.replace(/s$/i, ''))
}


const WRAPPER_RE = /^(data|results?|response|body|payload)$/i

// What describes the request beside such a member, and what repeats it beside `data`.
const REQUEST_PROPS = new Set([
  'currenttime', 'errordescription', 'httpcode', 'iserror', 'msg', 'responsecode',
  'responseexception', 'responsemessage', 'responsemsg', 'responsestatus',
  'resultcode', 'resultmessage', 'returncode', 'returnmessage', 'servertime',
  'statuscode', 'statusmessage', 'statusreason', 'statustext', 'timeexec', 'timeserver',
])
const REPEATED_PROPS = new Set(['action', 'operation', 'resource', 'result', 'service'])


// What answers one record, less what describes the request, such as its lists
// of errors. They stay where no member could be the record.
function lessRequestProps(resprops: any): any {
  const wrapper = keysof(resprops).find((k: string) => WRAPPER_RE.test(k) && isObjectSchema(resprops[k]))
  const describes = (k: string) => {
    const name = k.toLowerCase().replace(/[_-]/g, '')
    return isIncluded(resprops, k) || (true === propIsList(resprops[k]) ? isStatusWord(k) :
      null != wrapper && !isObjectSchema(resprops[k]) &&
      (REQUEST_PROPS.has(name) || (/^data$/i.test(wrapper) && REPEATED_PROPS.has(name))))
  }
  const kept = keysof(resprops).filter((k: string) => !describes(k))
  return kept.some((k: string) => isEntityWrapperProp(resprops[k]) && !ERRORS_RE.test(k) &&
    !isItemMetaProp(resprops, k)) ? Object.fromEntries(kept.map((k: string) => [k, resprops[k]])) : resprops
}


// What a page may hold beside its records, compared without case, `_` or
// `-`. Any other property is data, which makes the component a record.
const ENVELOPE_PAGING_PROPS = new Set([
  'count', 'total', 'totalcount', 'totalhits', 'totalitems', 'totalpages',
  'totalresults', 'page', 'pages', 'pagecount', 'pagenumber', 'pagesize',
  'size', 'perpage', 'limit', 'offset', 'cursor', 'next', 'nextcursor', 'nextpage',
  'nextpagetoken', 'nexttoken', 'nexturl', 'previous', 'prev',
  'previouscursor', 'prevcursor', 'previouspage', 'prevpage', 'previousurl',
  'prevurl', 'hasmore', 'hasnext', 'hasprevious', 'object', 'url',
  'currentpage', 'marker', 'nextmarker', 'prevmarker', 'pagetoken', 'istruncated',
  'maxitems', 'maxresults', 'position', 'totalelements', 'totalentries', 'totalrecords',
])


function isEnvelopePagingProp(name: string): boolean {
  return ENVELOPE_PAGING_PROPS.has(name.toLowerCase().replace(/[_-]/g, ''))
}


// A list whose items are objects. GitHub's feed holds a list of URL strings
// beside its links, and a page of strings is not a page of records.
function isRecordList(prop: any): boolean {
  return isObjectSchema(true === propIsList(prop) ? listItems(prop) : null)
}


// An object, or a composition with a branch that is one. A nullable string
// written as a oneOf is not.
function isObjectSchema(schema: any, within: any[] = []): boolean {
  if (null == schema || 'object' !== typeof schema || within.includes(schema)) {
    return false
  }
  if (null != schema.$ref || null != schema.properties || 'object' === schema.type) {
    return true
  }
  return ['allOf', 'oneOf', 'anyOf'].some((k: string) =>
    Array.isArray(schema[k]) && schema[k].some((part: any) => isObjectSchema(part, [...within, schema])))
}


// The object a page may carry about itself beside its records, compared as
// the paging names are.
const PAGE_META_PROPS = new Set([
  'meta', 'metadata', 'pagination', 'paging', 'pageinfo', 'links',
])


function isPageMetaProp(name: string): boolean {
  return PAGE_META_PROPS.has(name.toLowerCase().replace(/[_-]/g, ''))
}


// The metadata a single item may carry, such as the `info` beside a Disney
// character. Paging beside an object makes it a page, such as GitHub's
// attestations by digest beside their page info.
const ITEM_META_PROPS = new Set(['meta', 'metadata', 'links', 'info', 'jsonapi'])


// A list under a metadata name is records, as it is on a page.
function isItemMetaProp(resprops: any, name: string): boolean {
  return ITEM_META_PROPS.has(name.toLowerCase().replace(/[_-]/g, '')) &&
    true !== propIsList(resprops[name])
}


// The paging names that say where a page is, rather than how many records
// there are, so a record that counts what it lists does not pass for a page.
const PAGE_POSITION_PROPS = new Set([
  'page', 'pages', 'pagenumber', 'currentpage', 'totalpages', 'offset',
  'cursor', 'next', 'nextcursor', 'nextpage', 'nextpagetoken', 'nexttoken',
  'nexturl', 'previous', 'prev', 'previouscursor', 'prevcursor',
  'previouspage', 'prevpage', 'previousurl', 'prevurl', 'hasmore', 'hasnext',
  'hasprevious', 'nextmarker', 'prevmarker', 'pagetoken', 'startat', 'startindex',
  'nextlink', 'prevlink', 'previouslink',
])


function isPagePositionProp(name: string): boolean {
  return PAGE_POSITION_PROPS.has(name.toLowerCase().replace(/[_-]/g, ''))
}


function holdsPagePosition(resprops: any): boolean {
  return keysof(resprops).some((k: string) => isPagePositionProp(k) &&
    !isObjectSchema(resprops[k]) && true !== propIsList(resprops[k]))
}


// Paging, the page's own metadata, or a count that describes the page, such
// as the number of Lob's QR codes on the page that were scanned at least once.
function isEnvelopePageProp(name: string): boolean {
  return isEnvelopePagingProp(name) || isPageMetaProp(name) ||
    (/count$/i.test(name) && !/(ac|dis)count$/i.test(name))
}


// A property that is neither an object nor a list is scalar, however it is
// composed, such as a nullable state written as a oneOf. Unless it is status
// or paging it is the response's own data, such as the state of GitHub's
// combined status beside the statuses it counts.
function holdsOwnData(resprops: any): boolean {
  return keysof(resprops).some((k: string) => !isObjectSchema(resprops[k]) &&
    true !== propIsList(resprops[k]) && !isEnvelopeStatusProp(k) && !isEnvelopePageProp(k))
}


const ID_FIELD_RE = /^(id|ID|Id)$|_(id|ID)$|[a-z0-9](Id|ID)$/

// The array properties that list a response's records; none where the response
// is a record that holds lists, as a signed-in user is: on a route its singular
// literal names, it declares an identifier beside values of its own. An array
// written as a composition, or beside null, lists as the one list, of records,
// beside no such value.
function listingProps(resprops: any, pathStr: string): string[] {
  const lists = keysof(resprops).filter((k: string) => statesArray(resprops[k]) &&
    !isTroubleList(resprops, k) && !isIncluded(resprops, k))
  const lone = 1 === lists.length && isRecordList(resprops[lists[0]]) && !holdsOwnData(resprops)
  const arrays = lone ? lists : lists.filter((k: string) => 'array' === resprops[k].type)
  if (0 === arrays.length) {
    return arrays
  }
  const own = keysof(resprops).filter((k: string) => !isObjectSchema(resprops[k]) &&
    true !== propIsList(resprops[k]) && !isEnvelopeStatusProp(k) && !isEnvelopePageProp(k))
  const literals = guideParts(pathStr).filter((part: string) => !isParam(part))
  const last = snakify(literals[literals.length - 1] ?? '')
  const singular = '' !== last && depluralize(last) === last
  return singular && 3 <= own.length && own.some((k: string) => ID_FIELD_RE.test(k)) ? [] : arrays
}


// The component a response envelope carries: the resolved reference of the
// record strictEnvelopeProp unwraps to.
function envelopeItemRef(schema: any, opname: string): string | null {
  const props = schema?.properties
  const key = strictEnvelopeProp(props, opname)
  if (null == key) {
    return null
  }

  const prop = props[key]
  const item = propIsList(prop) ? prop.items : prop
  if (!isRecordSchema(item)) {
    return null
  }

  const xref = item['x-ref']
  return 'string' === typeof xref && '' !== xref ? xref : null
}


// Narrower than envelopeProp, since a record with one structured property
// passes that test too: an envelope has no `id`, a page holds nothing beside
// its records but paging and counts, and a single-item envelope holds nothing
// beside the item.
function strictEnvelopeProp(props: any, opname: string): string | null {
  const key = envelopeProp(props, opname)
  if (null == key || null != props.id) {
    return null
  }

  const islist = propIsList(props[key])
  const rest = keysof(props).filter((k: string) => k !== key)
  if (islist ? !rest.every(isEnvelopePageProp) : 0 < rest.length) {
    return null
  }

  return key
}


// The envelope of a schema composed with allOf, such as Lob's list,
// allOf[list, {data: [...]}]. Only the strict rules apply: most composed
// schemas are records, and a record's one object is its data. A page, such as
// Neon's branches or Spotify's tracks, reads its records as a plain one does.
function composedEnvelopeProp(schema: any, opname: string): string | null {
  if (null == schema || 'object' !== typeof schema || !Array.isArray(schema.allOf)) {
    return null
  }
  const props = mergedProperties(schema)
  if ('list' !== opname) {
    return strictEnvelopeProp(lessRequestProps(props), opname)
  }
  const page = null != props && (!holdsOwnData(props) || (null == props.id && holdsPagePosition(props)))
  return (page ? envelopeProp : strictEnvelopeProp)(props, opname)
}


// The list of records a page response holds: the response itself when it is
// a list of records, else the one list of them a list unwraps, beside nothing
// but status, paging and the page's own metadata. An `id` beside the list
// makes the response a record that holds one, and answers no page.
function pageRecords(schema: any, beside: (name: string) => boolean = isEnvelopePageProp): any {
  if (null == schema || 'object' !== typeof schema) {
    return null
  }
  if (true === propIsList(schema)) {
    return isRecordList(schema) ? schema : null
  }

  const own = schema.properties
  const key = (null != own ? envelopeProp(own, 'list') : null) ??
    composedEnvelopeProp(schema, 'list')
  const props = mergedProperties(schema)
  if (null == key || null == props || null != props.id || !isRecordList(props[key])) {
    return null
  }

  return keysof(props).every((k: string) =>
    k === key || beside(k) || isEnvelopeStatusProp(k)) ? props[key] : null
}


// Properties holding one list beside nothing but status, paging and the page's
// own metadata are a page, whatever its items are, such as a page of names.
function holdsPage(props: any): boolean {
  const keys = keysof(props ?? {})
  const lists = keys.filter((k: string) => true === propIsList(props[k]))
  return 1 === lists.length && keys.every((k: string) =>
    k === lists[0] || isPageProp(k) || isEnvelopeStatusProp(k))
}


// What a page states beside its records, by more names than an entity is named past.
function isPageProp(name: string): boolean {
  return isEnvelopePageProp(name) || isPagePositionProp(name) || isPageRoleName(name)
}


// The names that hold each part of a page's metadata, preferred first.
const PAGE_ROLES: [Exclude<keyof ModelPage, 'param' | 'start'>, string[]][] = [
  ['total', ['total', 'totalcount', 'totalresults', 'totalitems', 'totalhits', 'totalelements', 'totalentries',
    'totalrecords', 'totalrecordcount', 'totalrowcount', 'totalrows', 'totalsize', 'itemstotal', 'count']],
  ['cursor', ['nextcursor', 'cursor', 'nextpagetoken', 'nexttoken', 'endcursor', 'nextmarker',
    'nextcontinuationtoken', 'continuationtoken', 'continue', 'skiptoken', 'pagetoken', 'marker']],
  ['more', ['hasmore', 'hasnext', 'hasnextpage', 'hasmoreresults', 'istruncated']],
  ['next', ['next', 'nexturl', 'nextlink', 'nextpageurl', 'nextpageuri', 'nextpagelink', 'nextpageapi',
    'nexthref', 'nexturi', '@odata.nextlink', 'odata.nextlink']],
  ['pages', ['totalpages', 'pagecount', 'lastpage', 'numpages', 'pages', 'pagestotal', 'pagetotal']],
  ['size', ['pagesize', 'perpage', 'itemsperpage', 'limit', 'resultsperpage', 'pagelen']],
]

const PAGE_HOLDER_RE = /^(meta|links|page|range)$|(metadata|pagination|paging|page(info|meta|details))$/

// Preferred first; a plain size asks for a page only as a number.
const PAGE_NUMBER_PARAMS = ['page', 'pagenumber', 'pageno', 'pagenum', 'currentpage', 'page[number]']
const PAGE_SIZE_PARAMS = ['limit', 'perpage', 'pagesize', 'page[size]', 'page[limit]', 'maxresults', 'maxitems',
  'itemsperpage', 'resultsperpage', 'pagelimit', '$top']
const PLAIN_SIZE_PARAMS = ['size', 'count', 'take', 'top', 'rows', 'max']
const PAGE_CURSOR_PARAMS = ['cursor', 'pagetoken', 'nextpagetoken', 'nexttoken', 'nextcursor', 'paginationtoken',
  'continuationtoken', 'continue', 'marker', 'startcursor', 'startingafter', 'after', '$skiptoken', 'skiptoken',
  'starttoken', 'startingtoken', 'exclusivestartkey', 'startkey', 'bookmark', 'scrollid', 'token']


function isPageRoleName(name: string): boolean {
  const norm = name.toLowerCase().replace(/[_-]/g, '')
  return PAGE_ROLES.some(([, names]) => names.includes(norm))
}


// Whether a value beside one record says how the request went, how long it
// took, or what page it is, rather than what was asked for.
function describesAnswer(resprops: any, name: string): boolean {
  const norm = name.toLowerCase().replace(/[_-]/g, '')
  return isStatusWord(name) || isPageProp(name) || isItemMetaProp(resprops, name) || PAGE_HOLDER_RE.test(norm) ||
    REQUEST_PROPS.has(norm) || ['stat', 'duration'].includes(norm) || null == lessRequestProps(resprops)[name]
}


// HAL and JSON:API can write a link as an object that holds its URL.
function holdsLink(schema: any): boolean {
  const props = mergedProperties(schema) ?? {}
  return ['href', 'url'].some((k: string) =>
    null != props[k] && !isObjectSchema(props[k]) && false === propIsList(props[k])) ||
    ['oneOf', 'anyOf'].some((k: string) =>
      Array.isArray(schema?.[k]) && schema[k].some(holdsLink))
}


// Where a page keeps its total, the cursor or link to the next page, whether
// there is one, how many pages there are and how many records each holds:
// beside the records, else in the page's metadata, else around the envelope
// the records stand in.
function pageTransform(props: any, records: string, outer?: { key: string, body: any }):
  Record<string, string> | undefined {
  if (null == props || 'object' !== typeof props) {
    return undefined
  }
  type Level = { at: string, props: any, records?: string, counts: boolean }
  const around = (at: string, level: any, held: string): Level[] => {
    // A `count` beside data of its own counts that data, as GitHub's traffic does.
    const ownData = holdsOwnData(Object.fromEntries(Object.entries(level).filter(([k]) => !isPageRoleName(k))))
    const metas = keysof(level).filter((k: string) => k !== held &&
      PAGE_HOLDER_RE.test(k.toLowerCase().replace(/[_-]/g, '')) && null != mergedProperties(level[k]))
    return [{ at, props: level, records: held, counts: !ownData },
    ...metas.map((k: string) => ({ at: at + k + '.', props: mergedProperties(level[k]), counts: true }))]
  }
  const levels = null == outer ? around('', props, records) :
    [...around(outer.key + '.', props, records), ...around('', outer.body, outer.key)]
  const find = (name: string, role: string): string | undefined => {
    for (const { at, props: level, records: held, counts } of levels) {
      if ('count' === name && !counts) {
        continue
      }
      const key = keysof(level).find((k: string) => k !== held &&
        name === k.toLowerCase().replace(/[_-]/g, '') && false === propIsList(level[k]) &&
        (!isObjectSchema(level[k]) || ('next' === role && holdsLink(level[k]))))
      if (null != key) {
        return '`body.' + at + key + '`'
      }
    }
    return undefined
  }
  const page: Record<string, string> = {}
  for (const [role, names] of PAGE_ROLES) {
    const path = names.map((name) => find(name, role)).find((found) => null != found)
    if (null != path) {
      page[role] = path
    }
  }
  return 0 < keysof(page).length ? page : undefined
}


// The declared parameters that ask for a page, where they have another name
// than `page`, `limit` and `cursor`: its number, its size, and what takes back
// the cursor an answer gave. A number that is zero by default, or at the least, starts there.
function pageParams(declared: Record<string, any>, page?: Record<string, any>):
  { param?: Record<string, string>, start?: number } {
  const norm = (name: string) => name.toLowerCase().replace(/[_-]/g, '')
  const names = keysof(declared)
  const find = (name: string) => '' === name ? undefined : names.find((k: string) => name === norm(k))
  const kinds = (k: string): string[] => [declared[k]?.type].flat().filter((type) => null != type && 'null' !== type)
  const whole = (k: string) => 0 < kinds(k).length && kinds(k).every((type) => ['integer', 'number'].includes(type))
  const single = (k: string) => !kinds(k).some((type) => ['array', 'object', 'boolean'].includes(type))

  const number = PAGE_NUMBER_PARAMS.map(find).find((k) => null != k && single(k))
  const first = null == number ? undefined : declared[number].default ?? declared[number].minimum
  const place = page?.cursor ?? page?.next
  const given = 'string' === typeof place ? norm(place.replace(/`/g, '').split('.').pop() ?? '') : ''
  const known = PAGE_CURSOR_PARAMS.filter((name: string) => null != find(name))
  const cursor = '' === given ? undefined : find(given) ??
    (null == page?.cursor ? undefined : find(given.replace(/^next/, ''))) ??
    (1 === known.length ? find(known[0]) : undefined)
  const paged = null != number || 0 < known.length || null != find('offset') || null != find('skip')
  const size = PAGE_SIZE_PARAMS.map(find).find((k) => null != k && single(k)) ??
    (paged ? PLAIN_SIZE_PARAMS.map(find).find((k) => null != k && whole(k)) : undefined)

  const param = Object.fromEntries(Object.entries({ page: number, limit: size, cursor })
    .filter(([part, k]) => null != k && part !== k)) as Record<string, string>
  return {
    ...(0 < keysof(param).length ? { param } : {}),
    ...('0' === String(first) ? { start: 0 } : {}),
  }
}


// Records written as a union with null are what one record holds.
function answersPage(schema: any): boolean {
  const records = pageRecords(schema, isPageProp)
  return null != records && ![records.oneOf, records.anyOf].some((members: any) =>
    Array.isArray(members) && members.some((member: any) => 'null' === member?.type))
}


// An object whose entries are records under keys of the API's choosing, with
// no properties of its own, such as FXMacroData's catalogue by indicator slug.
function answersRecordMap(schema: any): boolean {
  if (null == schema || 'object' !== typeof schema || Array.isArray(schema) ||
    (null != schema.type && 'object' !== schema.type) ||
    0 < keysof(mergedProperties(schema)).length) {
    return false
  }
  const entry = schema.additionalProperties
  return true !== propIsList(entry) && isObjectSchema(entry)
}


// The properties of a schema and its allOf members; the first declaration of
// a name wins. Read-only, since parsed nodes are shared between references.
function mergedProperties(schema: any): Record<string, any> | undefined {
  let out: Record<string, any> | undefined
  const seen = new Set<any>()

  const visit = (node: any) => {
    if (null == node || 'object' !== typeof node || seen.has(node)) {
      return
    }
    seen.add(node)

    const props = node.properties
    if (null != props && 'object' === typeof props && !Array.isArray(props)) {
      for (const key of Object.keys(props)) {
        out = out ?? Object.create(null)
        if (!(key in out!)) {
          out![key] = props[key]
        }
      }
    }

    if (Array.isArray(node.allOf)) {
      node.allOf.forEach(visit)
    }
  }

  visit(schema)
  return out
}


// The names a schema or one of its allOf members requires.
function mergedRequired(schema: any): Set<string> {
  const out = new Set<string>()
  const seen = new Set<any>()

  const visit = (node: any) => {
    if (null == node || 'object' !== typeof node || seen.has(node)) {
      return
    }
    seen.add(node)

    if (Array.isArray(node.required)) {
      node.required.filter((name: any) => 'string' === typeof name)
        .forEach((name: string) => out.add(name))
    }

    if (Array.isArray(node.allOf)) {
      node.allOf.forEach(visit)
    }
  }

  visit(schema)
  return out
}


function isRecordSchema(schema: any): boolean {
  return null != schema && 'object' === typeof schema && (
    null != schema.properties || null != schema.allOf || 'object' === schema.type)
}


function unionList(schema: any): any {
  return schema?.oneOf ?? schema?.anyOf
}


function untaggedUnionBranches(schema: any): number {
  if (null == schema || 'object' !== typeof schema) {
    return 0
  }
  if (null != schema.discriminator) {
    return 0
  }
  const branches = unionList(schema)
  if (!Array.isArray(branches) || branches.length < 2) {
    return 0
  }
  const real = branches.filter((b: any) => null != b && 'null' !== b.type)
  return real.length < 2 ? 0 : real.length
}


type ScannedNode = { schema: any, union: any, branches: number, scan: number, held?: ScannedNode[] }

// Kept, because the fields of a large definition reach the same schemas.
// `scan` numbers the last scan that met one.
const SCANNED = new WeakMap<object, ScannedNode>()
let scans = 0


function scannedNode(schema: any): ScannedNode {
  let node = SCANNED.get(schema)
  if (undefined === node) {
    node = { schema, union: unionList(schema), branches: untaggedUnionBranches(schema), scan: 0 }
    SCANNED.set(schema, node)
  }
  return node
}


function heldNodes(node: ScannedNode): ScannedNode[] {
  return node.held ??= nodeKeys(node.schema).map((key) => node.schema[key])
    .filter((child: any) => null != child && 'object' === typeof child).map(scannedNode)
}


function scanUntaggedUnion(schema: any): null | { count: number, branches: number, depth: number } {
  if (null == schema || 'object' !== typeof schema) {
    return null
  }

  const found = { count: 0, branches: 0, depth: 0 }
  const scan = ++scans
  const field = scannedNode(schema)

  // Level by level, so a shared schema counts at its least depth in any key order.
  let level: ScannedNode[] = [field]
  for (let depth = 0; 0 < level.length && depth <= MAX_UNION_SCAN_DEPTH; depth++) {
    const next: ScannedNode[] = []
    for (const node of level) {
      if (scan === node.scan) {
        continue
      }
      node.scan = scan

      // A cycle can reach the field's own union again, held by another object.
      if (0 < node.branches && (0 === depth || field.union !== node.union)) {
        found.count++
        found.branches = Math.max(found.branches, node.branches)
        found.depth = depth
      }
      for (const child of heldNodes(node)) {
        next.push(child)
      }
    }
    level = next
  }

  return 0 === found.count ? null : found
}

const MAX_UNION_SCAN_DEPTH = 64


const SHAPE_KEYS = [
  '$ref', 'properties', 'additionalProperties', 'items', 'allOf', 'oneOf', 'anyOf', 'enum', 'const',
]

// The members of a composition that state a shape: not the description AWS sets
// beside each list it answers, nor the null that makes one optional.
function shapedMembers(schema: any): any[] | undefined {
  const members = schema?.allOf ?? schema?.oneOf ?? schema?.anyOf
  if (!Array.isArray(members)) {
    return undefined
  }
  const shaped = members.filter((member: any) => null != member?.type ? 'null' !== member.type :
    SHAPE_KEYS.some((key: string) => null != member?.[key]))
  return 0 < shaped.length ? shaped : members
}


// Some definitions write `items` on an object, so only the type says array.
function statesArray(schema: any, within: any[] = []): boolean {
  if (null == schema || 'object' !== typeof schema || within.includes(schema)) {
    return false
  }
  const members = shapedMembers(schema) ?? []
  return 'array' === [schema.type].flat().filter((type) => 'null' !== type).join() ||
    (0 < members.length && members.every((member: any) => statesArray(member, [...within, schema])))
}


function propIsList(schema: any, within: any[] = []): boolean | null {
  if (null == schema || 'object' !== typeof schema || within.includes(schema)) {
    return null
  }

  const members = shapedMembers(schema)
  if (null != members) {
    const kinds = members.map((member: any) => propIsList(member, [...within, schema]))
    return kinds.every((kind) => kind === kinds[0]) ? kinds[0] ?? null : null
  }

  return null != schema.items || statesArray(schema)
}


function isAnyObject(schema: any): boolean {
  return keysof(schema).every((k: string) => ANNOTATION_KEYS.has(k) || ('type' === k && 'object' === schema.type))
}


// The items of the list a schema stands for: of several lists, the items of one
// component they share, else a choice between those of each that states any.
function listItems(schema: any, within: any[] = []): any {
  if (null == schema || 'object' !== typeof schema || within.includes(schema)) {
    return undefined
  }
  if (null != schema.items) {
    return schema.items
  }
  const lists = (shapedMembers(schema) ?? [])
    .map((member: any) => listItems(member, [...within, schema])).filter((items: any) => null != items)
  const told = lists.filter((items: any) => !isAnyObject(items))
  const found = 0 < told.length ? told : lists
  const ref = found[0]?.['x-ref']
  return 2 > found.length || (null != ref && found.every((items: any) => ref === items['x-ref'])) ?
    found[0] : { oneOf: found }
}


function closedBodyTransform(schema: any): Record<string, string> | null {
  if (null == schema || 'object' !== typeof schema) {
    return null
  }
  if (false !== schema.additionalProperties) {
    return null
  }

  const names = keysof(schema.properties)
  if (0 === names.length) {
    return null
  }

  const out: Record<string, string> = Object.create(null)
  for (const name of names) {
    out[name] = '`reqdata.' + canonize(normalizeFieldName(name)) + '`'
  }
  return out
}


// The key a request transform sends the whole record under, else null.
function requestWrapperOf(req: any): string | null {
  if (null == req || 'object' !== typeof req || Array.isArray(req)) {
    return null
  }
  const keys = Object.keys(req)
  return 1 === keys.length && '`reqdata`' === req[keys[0]] ? keys[0] : null
}

// A body wraps the record under the entity's name only when that is all it
// holds, and it is structured; otherwise the name is one field of the record,
// such as the container in SaladCloud's container group create. A CLOSED body
// names every property the server accepts, so the body is those properties,
// not the whole payload, which also carries the op's path parameters.
function bodyRequestTransform(schema: any, names: string[]): any {
  if (null == schema) return undefined
  const props = schema.properties
  const wrapped = names.find((name: string) => null != name && '' !== name &&
    isEntityWrapperProp(props?.[name]) && keysof(props).every((k: string) => k === name))
  return null != wrapped ? { [wrapped]: '`reqdata`' } : (closedBodyTransform(schema) ?? undefined)
}


function firstSentence(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  const m = collapsed.match(/^(.+?[.!?])(\s|$)/)
  let out = m ? m[1] : collapsed
  const MAX = 240
  if (out.length > MAX) {
    const cut = out.slice(0, MAX - 1)
    const space = cut.lastIndexOf(' ')
    out = (0 < space ? cut.slice(0, space) : cut).trimEnd() + '\u2026'
  }
  return out
}


// The identity OpenAPI gives a parameter: its location and name.
function paramKey(param: any): string | undefined {
  if (null == param || 'object' !== typeof param || 'string' !== typeof param.in || 'string' !== typeof param.name) return undefined
  return param.in + '\u0000' + ('header' === param.in ? param.name.toLowerCase() : param.name)
}


// A route's parameters: the path item's, each replaced by the operation's own
// declaration of the same location and name, then the operation's others.
function routeParams(pathItem: any, op: any): any[] {
  const own: any[] = Array.isArray(op?.parameters) ? op.parameters : []
  const byKey = new Map<string, any>()
  for (const param of own) {
    const key = paramKey(param)
    if (null != key && !byKey.has(key)) byKey.set(key, param)
  }
  const used = new Set<any>()
  const shared = (Array.isArray(pathItem?.parameters) ? pathItem.parameters : []).map((param: any) => {
    const key = paramKey(param)
    const mine = null == key ? undefined : byKey.get(key)
    if (null == mine) return param
    used.add(mine)
    return mine
  })
  return [...shared, ...own.filter((param) => !used.has(param))]
}


export {
  paramKey,
  pathsProblem,
  cutOffProblem,
  routeParams,
  bodyRequestTransform,
  nom,
  getdlog,
  loadFile,
  formatJsonSrc,
  depluralize,
  pluralize,
  setCustomPlurals,
  clearCustomPlurals,
  find,
  capture,
  pathMatch,
  makeWarner,
  formatJSONIC,
  validator,
  isFileType,
  nonNullType,
  VALID_CANON,
  CANON_ONE,
  canonize,
  isParam,
  canonizeField,
  fieldName,
  canonizeCmpName,
  nearMiss,
  nearMissText,
  sameName,
  CMP_REF_RE,
  cmpRefName,
  READ_METHODS,
  stripSchemaNamespace,
  sanitizeSlug,
  slugToPascalCase,
  transliterate,
  cleanComponentName,
  wrapperOf,
  literalName,
  paramOf,
  paramNoun,
  guideActive,
  GUIDE_OPS,
  guideOpName,
  opsNamed,
  activeActions,
  authExchangeOp,
  specSecuredByDefault,
  ensureMinEntityName,
  inferFieldType,
  normalizeFieldName,
  canonizeParam,
  paramName,
  renameTarget,
  humanTitle,
  foldName,
  prefixLeadingDigit,
  guardPrototypeName,
  guideParts,
  guidePath,
  selectorParts,
  pathFormats,
  selectorPath,
  stripOperationVerb,
  debugpath,
  debugpathOn,
  findPathsWithPrefix,
  writeFileSyncWarn,
  removeLegacyAon,
  ownModelFile,
  gcModelFiles,
  warnOnError,
  relativizePath,
  getModelPath,
  sortedKeys,
  quoteKey,
  jsonContent,
  jsonMediaType,
  examplePlace,
  exampleNode,
  valueAt,
  responseSchema,
  rangeResponse,
  cmpNamespace,
  stripNamespace,
  wordBreaks,
  PARAM_NOUN_SUFFIX_RE,
  sortedEntries,
  collapseScalarAllOf,
  isEntityWrapperProp,
  isObjectSchema,
  mayBeScalar,
  itemEnvelopeKey,
  itemEnvelopeTransform,
  itemEnvelopeOf,
  envelopeProp,
  standsAlone,
  isStatusWord,
  describesAnswer,
  lessRequestProps,
  strictEnvelopeProp,
  recordLists,
  singleEnvelope,
  envelopeItemRef,
  composedEnvelopeProp,
  pageRecords,
  holdsPage,
  holdsPagePosition,
  holdsOwnData,
  pageTransform,
  pageParams,
  PAGE_ROLES,
  answersPage,
  listingProps,
  answersRecordMap,
  propIsList,
  statesArray,
  listItems,
  mergedProperties,
  mergedRequired,
  closedBodyTransform,
  requestWrapperOf,
  untaggedUnionBranches,
  scanUntaggedUnion,
  firstSentence,
  resplitFromCmp,
}
