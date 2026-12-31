/* Copyright (c) 2024-2025 Voxgig Ltd, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'
import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import {
  humanTitle,
  routeParams,
  depluralize,
  pluralize,
  setCustomPlurals,
  clearCustomPlurals,
  canonize,
  canonizeCmpName,
  stripSchemaNamespace,
  sanitizeSlug,
  slugToPascalCase,
  transliterate,
  normalizeFieldName,
  renameTarget,
  cleanComponentName,
  inferFieldType,
  nonNullType,
  ensureMinEntityName,
  resplitFromCmp,
  foldName,
  prefixLeadingDigit,
  validator,
  nom,
  formatJsonSrc,
  formatJSONIC,
  stripOperationVerb,
  guideParts,
  selectorParts,
  sameName,
  nearMiss,
  nearMissText,
  getModelPath,
  isEntityWrapperProp,
  mayBeScalar,
  opsNamed,
  envelopeProp,
  envelopeItemRef,
  composedEnvelopeProp,
  answersPage,
  answersRecordMap,
  holdsPage,
  pageTransform,
  pageParams,
  mergedProperties,
  mergedRequired,
  closedBodyTransform,
  requestWrapperOf,
  wrapperOf,
  authExchangeOp,
  specSecuredByDefault,
  find,
  loadFile,
  sortedKeys,
  ownModelFile,
  pathsProblem,
  cutOffProblem,
} from '../dist/utility'

import {
  bodyRequires,
  fieldTransform,
  inferTypeFromValue,
  inferFieldsFromExamples,
  transformPlace,
} from '../dist/transform/field'

import { guidedDef, makeResolved, operationIndex } from '../dist/resolved'
import { credentialHeaders } from '../dist/credential'
import { contractTransform } from '../dist/transform/contract'
import { separateSelectors, sortPoints } from '../dist/transform/select'
import { stringifyInfoScalars } from '../dist/transform/top'

import { selectTransform } from '../dist/transform/select'
import { bodyFields, bodyTransform, declaresNoBody, requestBody, responseBody } from '../dist/transform/body'
import type {
  ModelPoint, ModelBody, ModelBodyField, BodyKind, ModelRelationLink, RelationKind,
} from '../dist/apidef'
import type { PathSegment } from '../dist/desc'
import { Aontu } from 'aontu'
import { argsTransform, resolveArgExample } from '../dist/transform/args'
import { binarySlot, pointBinary, sessionDialect } from '../dist/transform/file'
import { answerLinks, markLinks, pointLinks } from '../dist/transform/link'
import { entityTransform, resolvePathList } from '../dist/transform/entity'
import { operationTransform } from '../dist/transform/operation'
import { markParts, partsErrors } from '../dist/transform/parts'
import {
  areaCandidates, areaPath, entityArea, entityChains, idTarget, leadingRun, pathChains, readAreas,
  versionLiteral,
} from '../dist/transform/relation'
import {
  resolveSecurity, primaryScheme, findAuthPrefix, topTransform, resolveSummary, resolveWebsite,
  tokenTarget, guideDeclarationErrors, templateTokens, declaresScheme,
} from '../dist/transform/top'
import { leftOut } from '../dist/leave'

import { snakify, camelify, kebabify } from 'jostraca'

import { classifyGraphQLField } from '../dist/guide/graphql01'

import {
  answeredRefs,
  arrayBodyField,
  distinctRecord,
  distinctShare,
  pathResource,
  sharedRoutes,
  entityParamNames,
  isNameParam,
  namingRef,
  namingSchemas,
  verbParts,
  heuristic01,
} from '../dist/guide/heuristic01'

import {
  migrateGuideIncludes,
  prefixGuideInclude,
  findConflict,
  baseGuideHeader,
} from '../dist/guide/guide'

import {
  parse,
  normalizePathKeys,
  colonPathKeys,
} from '../dist/parse'

import { aliasedSize as yamlAliasedSize } from '@tabnas/openapi'

import {
  countRefs,
  REFCOUNT_CAP,
} from '../dist/refcount'

import {
  cleanTransform,
} from '../dist/transform/clean'

import {
  flowstepTransform,
  fileContent,
} from '../dist/transform/flowstep'

import {
  flowTransform,
} from '../dist/transform/flow'


import {
  fixName,
  GuideShape,
} from '../dist/transform'


type TsvRow = Record<string, string>

const SHARED_TSV_DIR = Path.join(__dirname, '..', '..', 'test')
const TS_ONLY_TSV_DIR = Path.join(__dirname, '..', 'test')

function loadTsv(name: string, dir: string = SHARED_TSV_DIR): TsvRow[] {
  const filepath = Path.join(dir, name + '.tsv')
  const text = Fs.readFileSync(filepath, 'utf8')
  const lines = text.split(/\r?\n/).filter(line => line.trim() !== '')
  const headers = lines[0].split('\t')
  const rows: TsvRow[] = []
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t')
    const row: TsvRow = {}
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = cols[j] ?? ''
    }
    rows.push(row)
  }
  return rows
}


describe('tsv-name-parts', () => {
  const rows = loadTsv('name-parts')
  for (const row of rows) {
    test(`snakify("${row.input}") => "${row.snakify}"`, () => {
      assert.deepStrictEqual(snakify(row.input), row.snakify)
    })
    test(`camelify("${row.input}") => "${row.camelify}"`, () => {
      assert.deepStrictEqual(camelify(row.input), row.camelify)
    })
    test(`kebabify("${row.input}") => "${row.kebabify}"`, () => {
      assert.deepStrictEqual(kebabify(row.input), row.kebabify)
    })
  }
})


describe('tsv-validator-union', () => {
  for (const row of loadTsv('validator-declared-union')) {
    test('declared union: ' + row.input, () => {
      assert.deepStrictEqual(validator(JSON.parse(row.input)), JSON.parse(row.expected))
    })
  }

  const CASES: [any, any][] = [
    [['string', 'null'], ['`$ONE`', ['`$STRING`', '`$NULL`']]],
    [['integer', 'null', 'boolean'], ['`$ONE`', ['`$INTEGER`', '`$NULL`', '`$BOOLEAN`']]],
    [[], ['`$ONE`', []]],
    ['string', '`$STRING`'],
    [undefined, '`$ANY`'],
  ]
  for (const [input, expected] of CASES) {
    test(`validator(${JSON.stringify(input)})`, () => {
      assert.deepStrictEqual(validator(input as any), expected)
    })
  }
})


describe('tsv-depluralize', () => {
  const rows = loadTsv('depluralize')
  for (const row of rows) {
    test(`depluralize("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(depluralize(row.input), row.expected)
    })
  }
})


describe('tsv-pluralize', () => {
  const rows = loadTsv('pluralize')
  for (const row of rows) {
    test(`pluralize("${row.input}") => "${row.expected}"`, () => {
      if ('' !== row.plurals) {
        setCustomPlurals(JSON.parse(row.plurals))
      }
      try {
        assert.deepStrictEqual(pluralize(row.input), row.expected)
        assert.deepStrictEqual(depluralize(row.expected), row.input)
      }
      finally {
        clearCustomPlurals()
      }
    })
  }
})


describe('tsv-canonize', () => {
  const rows = loadTsv('canonize')
  for (const row of rows) {
    test(`canonize("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(canonize(row.input), row.expected)
    })
  }
})


describe('tsv-prefix-leading-digit', () => {
  const rows = loadTsv('prefix-leading-digit')
  for (const row of rows) {
    test(`prefixLeadingDigit("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(prefixLeadingDigit(row.input), row.expected)
    })
  }
})


describe('tsv-fold-name', () => {
  const rows = loadTsv('fold-name')
  for (const row of rows) {
    test(`foldName("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(foldName(row.input), row.expected)
    })
  }
})


describe('tsv-sanitize-slug', () => {
  const rows = loadTsv('sanitize-slug')
  for (const row of rows) {
    test(`sanitizeSlug("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(sanitizeSlug(row.input), row.expected)
    })
  }
})


describe('tsv-slug-to-pascal', () => {
  const rows = loadTsv('slug-to-pascal')
  for (const row of rows) {
    test(`slugToPascalCase("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(slugToPascalCase(row.input), row.expected)
    })
  }
})


describe('tsv-transliterate', () => {
  const rows = loadTsv('transliterate')
  for (const row of rows) {
    test(`transliterate("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(transliterate(row.input), row.expected)
    })
  }
})


describe('tsv-normalize-field-name', () => {
  const rows = loadTsv('normalize-field-name')
  for (const row of rows) {
    test(`normalizeFieldName("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(normalizeFieldName(row.input), row.expected)
    })
  }
})


describe('tsv-clean-component-name', () => {
  const rows = loadTsv('clean-component-name')
  for (const row of rows) {
    test(`cleanComponentName("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(cleanComponentName(row.input), row.expected)
    })
  }
})


describe('tsv-strip-schema-namespace', () => {
  const rows = loadTsv('strip-schema-namespace')
  for (const row of rows) {
    test(`stripSchemaNamespace("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(stripSchemaNamespace(row.input), row.expected)
    })
  }
})


describe('tsv-canonize-cmp-name', () => {
  const rows = loadTsv('canonize-cmp-name')
  for (const row of rows) {
    test(`canonizeCmpName("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(canonizeCmpName(row.input), row.expected)
    })
  }
})


// Guarded wrapper-suffix stripping needs the isKnownCmp checker, so it
// cannot be a pure-function TSV fixture (the TSV rows above cover the
// checker-less behavior: guarded suffixes do NOT strip).
describe('clean-component-name-guarded', () => {
  const known = new Set(['beneficiary', 'merchant_token', 'transaction',
    'payout', 'user_invite', 'role', 'subscriber', 'dns_record', 'asset', 'alert'])
  const isKnown = (n: string) => known.has(n)
  const CASES: [string, string][] = [
    // wrapper convention: remainder is a known schema -> fold
    ['beneficiary_page_response', 'beneficiary'],
    ['merchant_token_page', 'merchant_token'],
    ['transaction_page', 'transaction'],
    ['payouts_create_response', 'payout'],
    ['user_invites_update_response', 'user_invite'],
    ['roles_create_response', 'role'],
    // real noun: remainder unknown -> keep (falls back to plain _response strip)
    ['landing_page', 'landing_page'],
    ['static_page', 'static_page'],
    ['generic_page_response', 'generic_page'],
    // DTO and collection wrappers, and a list wrapper, of a known schema
    ['subscriber_response_dto', 'subscriber'],
    ['subscriber_dto', 'subscriber'],
    ['dns_record_response_collection', 'dns_record'],
    ['dns_record_collection', 'dns_record'],
    ['dns_record_response_single', 'dns_record'],
    ['dns_record_single', 'dns_record'],
    ['list_asset_response', 'asset'],
    ['list_assets', 'asset'],
    ['agent_response_dto', 'agent_response_dto'],
    ['list_price', 'list_price'],
    // a result wrapper names its namespace when its object names nothing known
    ['alerts_add_tags_result', 'alert'],
    ['alerts_list_tags_result', 'alert'],
    ['widgets_add_parts_result', 'widgets_add_parts_result'],
  ]
  for (const [input, expected] of CASES) {
    test(`cleanComponentName("${input}", known) => "${expected}"`, () => {
      assert.deepStrictEqual(cleanComponentName(input, isKnown), expected)
    })
  }
})


// ensureMinEntityName same-origin dedup is stateful (depends on the
// `existing` map), so it cannot be a pure-function TSV fixture.
describe('ensure-min-entity-name-longname', () => {
  const LONG = 'x'.repeat(80) + '_tail' // truncates to the leading segment
  test('same origin re-encountered reuses the truncated name', () => {
    const existing: Record<string, any> = {}
    const first = ensureMinEntityName(LONG, existing)
    existing[first] = { name: first, longname: LONG }
    assert.deepStrictEqual(ensureMinEntityName(LONG, existing), first)
  })
  test('different origin with same truncation gets a numeric suffix', () => {
    const OTHER = 'x'.repeat(80) + '_othertail'
    const existing: Record<string, any> = {}
    const first = ensureMinEntityName(LONG, existing)
    existing[first] = { name: first, longname: LONG }
    const second = ensureMinEntityName(OTHER, existing)
    assert.deepStrictEqual(second, first + '2')
    existing[second] = { name: second, longname: OTHER }
    // and each origin keeps resolving to its own entity
    assert.deepStrictEqual(ensureMinEntityName(LONG, existing), first)
    assert.deepStrictEqual(ensureMinEntityName(OTHER, existing), second)
  })
  test('entries without longname keep the always-suffix rule', () => {
    const existing: Record<string, any> = {}
    const first = ensureMinEntityName(LONG, existing)
    existing[first] = { name: first }
    assert.deepStrictEqual(ensureMinEntityName(LONG, existing), first + '2')
  })
})


describe('tsv-infer-field-type', () => {
  const rows = loadTsv('infer-field-type')
  // A union is written as JSON, any other type as its token.
  const typeCell = (cell: string) => cell.startsWith('[') ? JSON.parse(cell) : cell
  for (const row of rows) {
    test(`inferFieldType("${row.name}", ${row.specType}) => ${row.expected}`, () => {
      assert.deepStrictEqual(inferFieldType(row.name, typeCell(row.specType)), typeCell(row.expected))
    })
  }
})


describe('tsv-non-null-type', () => {
  const rows = loadTsv('non-null-type')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`nonNullType(${row.type}) => ${row.expected}`, () => {
      assert.deepStrictEqual(nonNullType(JSON.parse(row.type)) ?? null, JSON.parse(row.expected))
    })
  }
})


describe('tsv-validator', () => {
  const rows = loadTsv('validator')
  for (const row of rows) {
    test(`validator("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(validator(row.input), row.expected)
    })
  }
})


describe('tsv-infer-type-from-value', () => {
  const rows = loadTsv('infer-type-from-value')
  for (const row of rows) {
    test(`inferTypeFromValue(${row.input}) => "${row.expected}"`, () => {
      let input: any
      if (row.input === 'null') {
        input = null
      } else if (row.input === 'true') {
        input = true
      } else if (row.input === 'false') {
        input = false
      } else {
        input = JSON.parse(row.input)
      }
      assert.deepStrictEqual(inferTypeFromValue(input), row.expected)
    })
  }
})


describe('tsv-listed-records', () => {
  for (const row of loadTsv('listed-records')) {
    test(`envelopeProp(${row.resprops}, list, ${row.example})`, () => {
      const example = JSON.parse(row.example) ?? undefined
      assert.deepStrictEqual(
        envelopeProp(JSON.parse(row.resprops), 'list', example) ?? '', row.expected)
    })
  }
})


// A list over an object reads records and says which it dropped; one holding
// none reads the whole body and says so.
describe('tsv-list-body', () => {
  const rows = loadTsv('list-body')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.def, { file: row.name })
      const warnings: string[] = []
      const quiet = () => undefined
      const guide = await heuristic01({
        def,
        log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
        warn: (warning: any) => warnings.push(warning.note),
      } as any)
      const res: any = {}
      for (const [ename, ent] of Object.entries<any>(guide.entity)) {
        for (const pathdesc of Object.values<any>(ent.path)) {
          for (const [opname, op] of Object.entries<any>(pathdesc.op)) {
            res[ename + '.' + opname] = op.transform?.res ?? null
          }
        }
      }
      assert.deepStrictEqual(res, JSON.parse(row.res))
      assert.deepStrictEqual(warnings, JSON.parse(row.warnings))
    })
  }
})


describe('tsv-guide-parts', () => {
  for (const row of loadTsv('guide-parts')) {
    test(`guideParts(${row.input})`, () => {
      assert.deepStrictEqual(guideParts(row.input), JSON.parse(row.expected))
    })
  }
})


describe('tsv-selector-parts', () => {
  for (const row of loadTsv('selector-parts')) {
    test(`selectorParts(${row.input})`, () => {
      assert.deepStrictEqual(selectorParts(row.input), JSON.parse(row.expected))
    })
  }
})


describe('tsv-same-name', () => {
  for (const row of loadTsv('same-name')) {
    test(`sameName(${row.a}, ${row.b})`, () => {
      assert.strictEqual(sameName(row.a, row.b), 'true' === row.expected)
    })
  }
})


describe('tsv-near-miss', () => {
  for (const row of loadTsv('near-miss')) {
    test(`nearMiss(${row.entity}, ${row.evidence})`, () => {
      assert.deepStrictEqual(
        nearMiss(row.entity, JSON.parse(row.evidence), JSON.parse(row.actions)),
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-near-miss-text', () => {
  for (const row of loadTsv('near-miss-text')) {
    test(`nearMissText(${row.entries.slice(0, 40)})`, () => {
      assert.strictEqual(nearMissText(JSON.parse(row.entries)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-operation-verb', () => {
  for (const row of loadTsv('operation-verb')) {
    test(`stripOperationVerb(canonize(${row.input}))`, () => {
      assert.deepStrictEqual(stripOperationVerb(canonize(row.input)), row.expected)
    })
  }
})


describe('tsv-ensure-min-entity-name', () => {
  const rows = loadTsv('ensure-min-entity-name')
  for (const row of rows) {
    test(`ensureMinEntityName("${row.input}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(ensureMinEntityName(row.input, {}), row.expected)
    })
  }
})


// The known names are sorted by code point, as both guides sort them before
// asking, so the fixture cannot depend on discovery order.
describe('tsv-wrapper-of', () => {
  const rows = loadTsv('wrapper-of')
  for (const row of rows) {
    test(`wrapperOf("${row.name}", "${row.known}") => "${row.expected}"`, () => {
      const known = row.known.split(',').sort()
      const want = 'null' === row.expected ? null : row.expected
      assert.deepStrictEqual(wrapperOf(row.name, known), want)
    })
  }
})


// A path segment carries no word boundaries; the component name does. This
// borrows the boundaries back, and ONLY the boundaries -- an exact
// concatenation match is required, so no row here can produce a name whose
// letters differ from the input's.
describe('tsv-resplit-from-cmp', () => {
  const rows = loadTsv('resplit-from-cmp')
  for (const row of rows) {
    test(`resplitFromCmp("${row.entname}", "${row.cmp}") => "${row.expected}"`, () => {
      assert.deepStrictEqual(
        resplitFromCmp(row.entname, row.cmp, []), row.expected)
    })
  }
})


// Each entity the guide heuristic names from a whole spec, with its paths.
describe('tsv-entity-names', () => {
  const rows = loadTsv('entity-names')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.def, { file: row.name })
      const quiet = () => undefined
      const guide = await heuristic01({
        def,
        log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
        warn: quiet,
      } as any)
      const names = Object.fromEntries(Object.entries(guide.entity).map(
        ([name, ent]: [string, any]) => [name, Object.keys(ent.path).sort()]))
      assert.deepStrictEqual(names, JSON.parse(row.expected))
    })
  }
})


// Each route the guide heuristic places, with its operations, actions and
// parameter renames.
describe('tsv-guide-routes', () => {
  const rows = loadTsv('guide-routes')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.def, { file: row.name })
      const quiet = () => undefined
      const guide = await heuristic01({
        def,
        log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
        warn: quiet,
      } as any)
      const routes: any = {}
      for (const [name, ent] of Object.entries(guide.entity) as [string, any][]) {
        routes[name] = {}
        for (const [path, pd] of Object.entries(ent.path) as [string, any][]) {
          routes[name][path] = {
            op: Object.keys(pd.op ?? {}).sort(),
            action: Object.keys(pd.action ?? {}).sort(),
            rename: Object.fromEntries(Object.entries(pd.rename?.param ?? {})
              .map(([k, v]: [string, any]) => [k, v?.target ?? v])),
          }
        }
      }
      assert.deepStrictEqual(routes, JSON.parse(row.expected))
    })
  }
})


// The paths the guide counts: a vendor extension beside them is no path.
describe('tsv-path-metrics', () => {
  const rows = loadTsv('path-metrics')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.def, { file: row.name })
      const quiet = () => undefined
      const guide = await heuristic01({
        def,
        log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
        warn: quiet,
      } as any)
      const count = guide.metrics.count
      assert.deepStrictEqual(
        { count: { path: count.path, method: count.method, tag: count.tag },
          entity: Object.keys(guide.entity).sort() },
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-nom', () => {
  const rows = loadTsv('nom')
  for (const row of rows) {
    test(`nom(${row.object}, "${row.format}") => "${row.expected}"`, () => {
      const obj = JSON.parse(row.object)
      assert.deepStrictEqual(nom(obj, row.format), row.expected)
    })
  }
})


describe('tsv-format-json-src', () => {
  const rows = loadTsv('format-json-src')
  for (const row of rows) {
    test(`formatJsonSrc(${JSON.stringify(row.input)})`, () => {
      assert.deepStrictEqual(formatJsonSrc(row.input), row.expected)
    })
  }
})


// Each model file must read back as the value written: a string cannot end
// early, and a key ending in _COMMENT is data.
describe('tsv-format-jsonic', () => {
  for (const row of loadTsv('format-jsonic')) {
    test(`formatJSONIC(${row.input})`, () => {
      const written = formatJSONIC(JSON.parse(row.input), { comments: false })
      assert.deepStrictEqual(written, JSON.parse(row.expected))
      assert.deepStrictEqual(new Aontu().generate(written), JSON.parse(row.readback))
    })
  }

  test('a comment stays on its line', () => {
    const written = formatJSONIC({ a: 1, a_COMMENT: 'note\ninjected: true' })
    assert.deepStrictEqual(written, '{\n  a: 1  # note injected: true\n}\n')
    assert.deepStrictEqual(new Aontu().generate(written), { a: 1 })
  })
})


describe('tsv-yaml-aliased-size', () => {
  for (const row of loadTsv('yaml-aliased-size')) {
    test(`yamlAliasedSize(${row.source})`, () => {
      assert.deepStrictEqual(yamlAliasedSize(JSON.parse(row.source)), Number(row.size))
    })
  }

  test('a definition whose aliases expand past the limit is refused before parsing', async () => {
    let src = 'openapi: 3.0.3\ninfo: {title: t, version: "1"}\npaths: {}\n' +
      'l0: &l0 ["lol","lol","lol","lol","lol","lol","lol","lol","lol"]\n'
    for (let i = 1; i <= 7; i++) src += `l${i}: &l${i} [${Array(9).fill('*l' + (i - 1)).join(',')}]\n`
    await assert.rejects(parse('OpenAPI', src, { file: 'bomb.yaml' }),
      /YAML aliases would expand the source to about \d+ bytes, past the limit of 1000000/)
  })
})


describe('tsv-parse-errors', () => {
  const rows = loadTsv('parse-errors')
  for (const row of rows) {
    test(`parse("${row.kind}", ...) rejects /${row.errorPattern}/`, async () => {
      const source = row.source
      const pm = { file: 'test-file' }
      const pattern = new RegExp(row.errorPattern)
      await assert.rejects(parse(row.kind, source as any, pm), pattern)
    })
  }

  test('parse rejects undefined source with /string/', async () => {
    const pm = { file: 'test-file' }
    await assert.rejects(parse('OpenAPI', undefined as any, pm), /string/)
  })

  test('parse rejects multi-line YAML comments with /empty/', async () => {
    const pm = { file: 'test-file' }
    await assert.rejects(parse('OpenAPI', '# comment 1\n# comment 2', pm), /empty/)
  })

  test('parse rejects YAML syntax error with /syntax/', async () => {
    const pm = { file: 'test-file' }
    await assert.rejects(parse('OpenAPI', 'openapi: 3.0.0\na::1', pm), /syntax/)
  })
})


describe('tsv-paths-problem', () => {
  const rows = loadTsv('paths-problem')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(pathsProblem(JSON.parse(row.def)) ?? '', row.expected)
    })
  }
})


describe('tsv-cut-off', () => {
  const rows = loadTsv('cut-off')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(cutOffProblem(JSON.parse(row.source)) ?? '', row.expected)
    })
  }
})


describe('tsv-fixName', () => {
  test('fixName sets lowercase, camelCase, and UPPERCASE', () => {
    const base: any = {}
    fixName(base, 'planet')
    assert.deepStrictEqual(base.name, 'planet')
    assert.deepStrictEqual(base.Name, 'Planet')
    assert.deepStrictEqual(base.NAME, 'PLANET')
  })

  test('fixName with custom prop', () => {
    const base: any = {}
    fixName(base, 'moon', 'entity')
    assert.deepStrictEqual(base.entity, 'moon')
    assert.deepStrictEqual(base.Entity, 'Moon')
    assert.deepStrictEqual(base.ENTITY, 'MOON')
  })

  test('fixName with null base does not throw', () => {
    fixName(null, 'test')
    fixName(undefined, 'test')
  })
})


describe('tsv-GuideShape', () => {
  test('GuideShape validates default structure', () => {
    const result = GuideShape({
      entity: { foo: {} },
      control: {},
      transform: {},
      manual: {},
    })
    // `as any` because of a shape 11 typing change, not a runtime one. Produced<V,R>
    // now prefers the SHAPE's type over the input's for overlapping keys, so
    // `entity` is statically `{}` even though the open shape passes `foo`
    // through at runtime. This assertion is exactly the check that it does.
    assert.deepStrictEqual((result.entity as any).foo, {})
  })
})


describe('tsv-cleanTransform-extended', () => {
  test('removes nested empty objects', async () => {
    const ctx: any = {
      apimodel: {
        a: { b: { c: {} } },
        d: { e: 1 },
      }
    }
    await cleanTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel.d, { e: 1 })
    assert.strictEqual(ctx.apimodel.a, undefined)
  })

  test('removes undefined values', async () => {
    const ctx: any = {
      apimodel: {
        a: { x: undefined, y: 1 },
      }
    }
    await cleanTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel, { a: { y: 1 } })
  })

  test('removes $ suffixed keys', async () => {
    const ctx: any = {
      apimodel: {
        good: { x: 1 },
        bad$: { x: 2 },
        paths$: [{ a: 1 }],
      }
    }
    await cleanTransform(ctx)
    assert.strictEqual(ctx.apimodel.bad$, undefined)
    assert.strictEqual(ctx.apimodel.paths$, undefined)
    assert.deepStrictEqual(ctx.apimodel.good, { x: 1 })
  })

  test('preserves non-empty arrays', async () => {
    const ctx: any = {
      apimodel: {
        items: [1, 2, 3],
        nested: { arr: [{ x: 1 }] },
      }
    }
    await cleanTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel.items, [1, 2, 3])
    assert.deepStrictEqual(ctx.apimodel.nested.arr, [{ x: 1 }])
  })
})


describe('tsv-getModelPath-extended', () => {
  test('deep nested access', () => {
    const model = { a: { b: { c: { d: { e: 42 } } } } }
    const [v] = [getModelPath(model, 'a.b.c.d.e')]
    assert.deepStrictEqual(v, 42)
  })

  test('array value access', () => {
    const model = { items: [10, 20, 30] }
    const v = getModelPath(model, 'items')
    assert.deepStrictEqual(v, [10, 20, 30])
  })

  test('boolean and falsy values', () => {
    const model = { a: { zero: 0, empty: '', flag: false } }
    assert.deepStrictEqual(getModelPath(model, 'a.zero'), 0)
    assert.deepStrictEqual(getModelPath(model, 'a.empty'), '')
    assert.deepStrictEqual(getModelPath(model, 'a.flag'), false)
  })

  test('required false returns undefined for missing', () => {
    const model = { a: 1 }
    assert.deepStrictEqual(getModelPath(model, 'b.c', { required: false }), undefined)
  })

  describe('find walks a graph, not a tree', () => {

    test('a self-referential object terminates', () => {
      const a: any = { name: 'a' }
      a.self = a
      const hits = find(a, 'name')
      assert.deepStrictEqual(hits.map((h: any) => h.val), ['a'])
    })

    test('a cycle through a list terminates, and every match is found once', () => {
      const parent: any = { name: 'parent' }
      const child: any = { name: 'child', parent }
      parent.kids = [child]
      const hits = find(parent, 'name')
      assert.deepStrictEqual(hits.map((h: any) => h.val).sort(), ['child', 'parent'])
    })

    test('two references to one object are not two results', () => {
      const shared: any = { name: 'shared' }
      const root: any = { a: shared, b: shared, c: { d: shared } }
      assert.strictEqual(find(root, 'name').length, 1)
    })
  })


  test('active filtering', () => {
    const model = {
      items: {
        a: { name: 'a', active: true },
        b: { name: 'b', active: false },
        c: { name: 'c', active: true },
      }
    }
    const v = getModelPath(model, 'items')
    assert.strictEqual(v.b, undefined)
    assert.deepStrictEqual(v.a.name, 'a')
    assert.deepStrictEqual(v.c.name, 'c')
  })
})


describe('tsv-envelope-prop', () => {
  const rows = loadTsv('envelope-prop')
  for (const row of rows) {
    test(`envelopeProp(${row.resprops}, "${row.opname}") => "${row.expected}"`, () => {
      const resprops = JSON.parse(row.resprops)
      const expected = '' === row.expected ? null : row.expected
      assert.deepStrictEqual(envelopeProp(resprops, row.opname), expected)
    })
  }
})


describe('tsv-entity-wrapper-prop', () => {
  const rows = loadTsv('entity-wrapper-prop')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const schema = JSON.parse(row.schema)
      assert.strictEqual(isEntityWrapperProp(schema), 'true' === row.expected)

      // A parsed schema is shared between references, so it is left as it was.
      assert.strictEqual(JSON.stringify(schema), row.schema)
    })
  }
})


describe('tsv-may-be-scalar', () => {
  const rows = loadTsv('may-be-scalar')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(mayBeScalar(JSON.parse(row.schema)), 'true' === row.expected)
    })
  }
})


describe('tsv-ops-named', () => {
  const rows = loadTsv('ops-named')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const named = opsNamed(JSON.parse(row.path), ...JSON.parse(row.opnames))
      assert.deepStrictEqual(named.map((gop: any) => gop.method), JSON.parse(row.expected))
    })
  }
})


describe('tsv-envelope-item-ref', () => {
  const rows = loadTsv('envelope-item-ref')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`envelopeItemRef(${row.schema}, "${row.opname}") => "${row.expected}"`, () => {
      const expected = '' === row.expected ? null : row.expected
      assert.strictEqual(envelopeItemRef(JSON.parse(row.schema), row.opname), expected)
    })
  }
})


describe('tsv-composed-envelope-prop', () => {
  const rows = loadTsv('composed-envelope-prop')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`composedEnvelopeProp(${row.schema}, "${row.opname}") => "${row.expected}"`, () => {
      const expected = '' === row.expected ? null : row.expected
      assert.strictEqual(composedEnvelopeProp(JSON.parse(row.schema), row.opname), expected)
    })
  }
})


describe('tsv-answers-page', () => {
  const rows = loadTsv('answers-page')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(answersPage(JSON.parse(row.schema)), 'true' === row.expected)
    })
  }
})


describe('tsv-answers-record-map', () => {
  const rows = loadTsv('answers-record-map')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(answersRecordMap(JSON.parse(row.schema)), 'true' === row.expected)
    })
  }
})


describe('tsv-holds-page', () => {
  const rows = loadTsv('holds-page')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(holdsPage(JSON.parse(row.props)), 'true' === row.expected)
    })
  }
})


describe('tsv-page-transform', () => {
  const rows = loadTsv('page-transform')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.deepStrictEqual(pageTransform(JSON.parse(row.props), row.records) ?? null,
        JSON.parse(row.page))
    })
  }
})


describe('tsv-page-params', () => {
  const rows = loadTsv('page-params')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.deepStrictEqual(pageParams(JSON.parse(row.declared), JSON.parse(row.page) ?? undefined),
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-merged-properties', () => {
  const rows = loadTsv('merged-properties')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`mergedProperties(${row.schema}) => ${row.expected}`, () => {
      const got = mergedProperties(JSON.parse(row.schema))
      const expected = '' === row.expected ? undefined : JSON.parse(row.expected)
      assert.deepStrictEqual(undefined === got ? undefined : JSON.parse(JSON.stringify(got)), expected)
    })
  }
})


describe('tsv-merged-required', () => {
  const rows = loadTsv('merged-required')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`mergedRequired(${row.schema}) => ${row.expected}`, () => {
      assert.deepStrictEqual([...mergedRequired(JSON.parse(row.schema))].sort(), JSON.parse(row.expected))
    })
  }
})


describe('tsv-infer-fields-from-examples', () => {
  const rows = loadTsv('infer-fields-from-examples')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`inferFieldsFromExamples(${row.opdef}, "${row.envelope}") => ${row.expected}`, () => {
      const fields = inferFieldsFromExamples(JSON.parse(row.opdef), '' === row.envelope ? null : row.envelope)
      assert.deepStrictEqual(fields.map((f: any) => f.key$ + ':' + f.type), JSON.parse(row.expected))
    })
  }
})


// Where a response transform reads the record it answers with.
describe('tsv-transform-place', () => {
  const rows = loadTsv('transform-place')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const place = transformPlace(JSON.parse(row.schema), JSON.parse(row.res))
      assert.deepStrictEqual(JSON.parse(JSON.stringify(place.record ?? null)), JSON.parse(row.record))
      assert.strictEqual(place.envelope ?? '', row.envelope)
    })
  }
})


describe('tsv-arg-example', () => {
  const rows = loadTsv('arg-example')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`resolveArgExample(${row.argdef}, ${row.schema})`, () => {
      const ex = resolveArgExample(JSON.parse(row.argdef), JSON.parse(row.schema))
      assert.deepStrictEqual(undefined === ex ? {} : { ex }, JSON.parse(row.expected))
    })
  }
})


// Whether a create's request requires each field: only the parent's `required`
// says so, never an object property's own list of its fields.
describe('tsv-field-required', () => {
  const rows = loadTsv('field-required')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const schema = JSON.parse(row.schema)
      const before = JSON.stringify(schema)
      const ment: any = {
        name: 'thing',
        fields: {},
        op: { create: { name: 'create', points: [{ m: 'POST', o: '/things' }] } },
      }
      const content = { 'application/json': { schema } }
      const def = { paths: { '/things': { post: {
        requestBody: { content }, responses: { '201': { content } },
      } } } }

      await fieldTransform({ apimodel: { main: { kit: { entity: { thing: ment } } } }, def } as any)

      const got = Object.fromEntries(Object.values<any>(ment.fields).map((f: any) => [f.n, f.r]))
      assert.deepStrictEqual(got, JSON.parse(row.expected))
      // A parsed schema is shared between references, so it is left as it was
      // (the walk names each property with `key$`, as parsing does).
      assert.equal(JSON.stringify(schema, (k, v) => 'key$' === k ? undefined : v), before)
    })
  }
})


// The field the transform builds from one property, beside a plain property
// so that the record is not read as an envelope around it.
describe('tsv-allof-field', () => {
  const rows = loadTsv('allof-field')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const schema = JSON.parse(row.schema)
      const members = JSON.stringify(schema.allOf)
      const ment: any = {
        name: 'thing',
        fields: {},
        op: { load: { name: 'load', points: [{ m: 'GET', o: '/things' }] } },
      }
      const def = { paths: { '/things': { get: { responses: { '200': { content: {
        'application/json': { schema: { type: 'object', properties: {
          [row.field]: schema, label: { type: 'string' },
        } } },
      } } } } } } }

      await fieldTransform({ apimodel: { main: { kit: { entity: { thing: ment } } } }, def } as any)

      const field: any = Object.values(ment.fields).find((f: any) => row.field === f.n)
      const got = Object.fromEntries(['t', 'fo', 'sh', 'de', 'ro', 'wo']
        .filter((key: string) => undefined !== field?.[key])
        .map((key: string) => [key, field[key]]))
      assert.deepStrictEqual(got, JSON.parse(row.expected))

      // A parsed schema is shared between references, so it is left as it was.
      assert.strictEqual(JSON.stringify(schema.allOf), members)
    })
  }
})


// The fields the transform builds for one operation whose response, and
// request when it has one, compose their properties with allOf or a union
// beside null.
describe('tsv-allof-record', () => {
  const rows = loadTsv('allof-record')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const method = 'load' === row.op ? 'get' : 'post'
      const body = (src: string) => ({ content: { 'application/json': { schema: JSON.parse(src) } } })
      const opdef: any = { responses: { 200: body(row.response) } }
      if ('' !== row.request) {
        opdef.requestBody = body(row.request)
      }
      const ment: any = {
        name: 'job',
        fields: {},
        op: { [row.op]: { name: row.op, points: [{ o: '/jobs', m: method.toUpperCase(), k: 'json' }] } },
      }

      await fieldTransform({
        apimodel: { main: { kit: { entity: { job: ment } } } },
        def: { paths: { '/jobs': { [method]: opdef } } },
      } as any)

      const got: any = {}
      for (const name of Object.keys(ment.fields)) {
        const field = ment.fields[name]
        got[name] = Object.fromEntries(['t', 'r', 'sh', 'fo', 'ro', 'wo', 'de', 'union', 'op']
          .filter((key: string) => undefined !== field[key] &&
            !('op' === key && 0 === Object.keys(field.op).length))
          .map((key: string) => [key, field[key]]))
      }
      assert.deepStrictEqual(got, JSON.parse(row.expected))
    })
  }
})


// One field declared by a load's response and then by a create's request,
// the order the field transform reads them in. A route's fourth word is the
// body path its response transform reads.
describe('tsv-single-identity', () => {
  const rows = loadTsv('single-identity')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const ment: any = { name: 'thing', fields: {}, op: {} }
      const paths: any = {}
      const records = JSON.parse(row.routerecords)
      for (const route of row.routes.split(';')) {
        const [opname, method, path, res] = route.split(' ')
        const elems = path.split('/').filter((e: string) => '' !== e)
        const last = elems.length - 1
        const wire = (e: string) => e.slice(1, -1)
        const keyed = elems[last].startsWith('{') && 'id' !== wire(elems[last])
        const point: any = {
          o: path, m: method, k: 'http',
          s: elems.map((e: string, i: number) => !e.startsWith('{') ? { lit: e } :
            { var: i === last ? 'id' : wire(e) }),
          g: { params: elems.filter((e: string) => e.startsWith('{')).map((e: string) =>
            ({ n: e === elems[last] ? 'id' : wire(e), or: wire(e), k: 'param' })) },
          r: { param: keyed ? { [wire(elems[last])]: 'id' } : {} },
          ...(null == res ? {} : { t: { res: '`' + res + '`' } }),
        }
        ment.op[opname] = { name: opname, points: [...(ment.op[opname]?.points || []), point] }
        const properties = records[method + ' ' + path] ?? JSON.parse(row.record)
        paths[path] = { ...(paths[path] || {}), [method.toLowerCase()]: { responses: { 200: {
          content: { 'application/json': { schema: { type: 'object', properties } } },
        } } } }
      }
      const guide = { entity: { thing: { id: JSON.parse(row.guide) } } }

      await fieldTransform({ apimodel: { main: { kit: { entity: { thing: ment } } } },
        def: { paths }, guide } as any)

      assert.deepStrictEqual(ment.id, JSON.parse(row.expected))
      assert.strictEqual(null != ment.fields.id, 'true' === row.idfield)
      assert.deepStrictEqual(Object.keys(ment.fields), JSON.parse(row.fields))
      for (const name of Object.keys(ment.fields)) {
        assert.strictEqual(ment.fields[name].n, name)
      }
    })
  }
})


describe('tsv-field-merge', () => {
  const rows = loadTsv('field-merge')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const record = (src: string) => ({ content: { 'application/json': { schema: {
        type: 'object', properties: { value: JSON.parse(src), label: { type: 'string' } },
      } } } })
      const ment: any = {
        name: 'thing',
        fields: {},
        op: {
          load: { name: 'load', points: [{ o: '/things', m: 'GET', k: 'json' }] },
          create: { name: 'create', points: [{ o: '/things', m: 'POST', k: 'json' }] },
        },
      }
      const def = { paths: { '/things': {
        get: { responses: { 200: record(row.load) } },
        post: { requestBody: record(row.create) },
      } } }

      await fieldTransform({ apimodel: { main: { kit: { entity: { thing: ment } } } }, def } as any)

      const field = ment.fields.value
      const got = Object.fromEntries(['t', 'fo', 'ro', 'wo', 'de', 'op']
        .filter((key: string) => undefined !== field?.[key])
        .filter((key: string) => 'op' !== key || 0 < Object.keys(field.op).length)
        .map((key: string) => [key, field[key]]))
      assert.deepStrictEqual(got, JSON.parse(row.expected))
    })
  }
})


describe('tsv-path-resource', () => {
  const rows = loadTsv('path-resource')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`pathResource("${row.path}", "${row.method}") => "${row.expected}"`, () => {
      const parts = row.path.split('/').filter((p) => '' !== p)
      const expected = '' === row.expected ? null : row.expected
      assert.strictEqual(pathResource(parts, row.method), expected)
    })
  }
})


describe('tsv-naming-schemas', () => {
  const rows = loadTsv('naming-schemas')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`namingSchemas(${row.name})`, () => {
      const paths = JSON.parse(row.paths)
      const envelope = JSON.parse(row.envelope)
      const [method, path] = row.route.split(' ')
      const answered = answeredRefs({ paths }, envelope)
      const refs = namingSchemas(method, paths[path][method.toLowerCase()].responses,
        answered, envelope).map((schema: any) => namingRef(schema, envelope))
      assert.deepStrictEqual(refs, JSON.parse(row.expected))
    })
  }
})


describe('tsv-distinct-share', () => {
  const rows = loadTsv('distinct-share')
  const route = (cell: string) => {
    const [methods, path] = cell.split(' ')
    return { methods: methods.split(','), path }
  }
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`distinctShare(${row.name}) => ${row.expected}`, () => {
      const share = route(row.share)
      const item = route(row.item)
      assert.strictEqual(distinctShare(JSON.parse(row.def),
        share.path, share.methods, item.path, item.methods), 'true' === row.expected)
    })
  }
})


describe('tsv-distinct-record', () => {
  const rows = loadTsv('distinct-record')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`distinctRecord(${row.name}) => ${row.expected}`, () => {
      assert.strictEqual(
        distinctRecord(JSON.parse(row.share), JSON.parse(row.item)), 'true' === row.expected)
    })
  }
})


describe('tsv-shared-routes', () => {
  const rows = loadTsv('shared-routes')
  const list = (cell: string, sep: string) => '' === cell ? [] : cell.split(sep)
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`sharedRoutes(${row.name}) => "${row.expected}"`, () => {
      const routes = list(row.routes, ';').map((route) => {
        const [cmp, method, path, op] = route.split(' ')
        return { cmp, method, path, op }
      })
      assert.deepStrictEqual(sharedRoutes(routes, list(row.records, ',')), list(row.expected, ';'))
    })
  }
})


describe('tsv-entity-param-names', () => {
  const rows = loadTsv('entity-param-names')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`entityParamNames(${row.name})`, () => {
      assert.deepStrictEqual(entityParamNames(JSON.parse(row.paths)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-rename-target', () => {
  const rows = loadTsv('rename-target')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.deepStrictEqual(renameTarget(row.wire, JSON.parse(row.renames)) ?? null,
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-name-param', () => {
  const rows = loadTsv('name-param')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`isNameParam("${row.param}") => ${row.expected}`, () => {
      assert.strictEqual(isNameParam(row.param), 'true' === row.expected)
    })
  }
})


describe('tsv-verb-parts', () => {
  const rows = loadTsv('verb-parts')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`verbParts(${row.name})`, () => {
      assert.deepStrictEqual(verbParts(row.path.split('/').filter((p) => '' !== p)),
        JSON.parse(row.parts))
    })
  }
})


describe('tsv-path-segments', () => {
  const rows = loadTsv('path-segments')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`resolvePathList(${row.name})`, () => {
      const paths = resolvePathList({
        path: { [row.path]: { rename: { param: JSON.parse(row.rename) } } },
      } as any, { paths: {} } as any)
      assert.deepStrictEqual(paths[0].segments, JSON.parse(row.segments))
    })
  }
})


describe('tsv-resolve-args', () => {
  const rows = loadTsv('resolve-args')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const point: any = {
        o: row.path, m: 'GET', r: { param: JSON.parse(row.rename), ...JSON.parse(row.renames) },
        g: {}, q: { exist: [] }, t: {},
      }
      const warnings: any[] = []
      await argsTransform({
        apimodel: { main: { kit: { entity: { widget: {
          name: 'widget', op: { load: { name: 'load', points: [point] } },
        } } } } },
        def: { paths: { [row.path]: { get: { parameters: JSON.parse(row.parameters) } } } },
        warn: (warning: any) => warnings.push(warning),
      } as any)
      const args = (kind: string) => (point.g[kind] ?? [])
        .map((arg: any) => ({ n: arg.n, or: arg.or, k: arg.k, r: arg.r }))
      for (const kind of ['params', 'query', 'header', 'cookie']) {
        assert.deepStrictEqual(args(kind), JSON.parse(row[kind]), kind)
      }
      assert.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings))
    })
  }
})


// A Swagger 2 row's `openapi3` column is the parameter it converts to, which
// must give the same argument. An `arg` of null is no argument at all.
describe('tsv-param-schema', () => {
  const rows = loadTsv('param-schema')
  test('has rows', () => assert.ok(0 < rows.length))

  async function argsOf(path: string, parameter: any) {
    const point: any = {
      o: path, m: 'GET', r: { param: {} }, g: {}, q: { exist: [] }, t: {},
    }
    const warnings: any[] = []
    await argsTransform({
      apimodel: { main: { kit: { entity: { widget: {
        name: 'widget', op: { load: { name: 'load', points: [point] } },
      } } } } },
      def: { paths: { [path]: { get: { parameters: [parameter] } } } },
      warn: (warning: any) => warnings.push(warning),
    } as any)
    assert.deepStrictEqual(warnings.map((warning) => warning.note), [])
    return Object.values(point.g).flat().map((arg: any) => ({
      n: arg.n, or: arg.or, t: arg.t, k: arg.k, r: arg.r,
      ...(undefined === arg.ex ? {} : { ex: arg.ex }),
    }))
  }

  for (const row of rows) {
    test(row.name, async () => {
      const arg = JSON.parse(row.arg)
      const want = null == arg ? [] : [arg]
      assert.deepStrictEqual(await argsOf(row.path, JSON.parse(row.parameter)), want)
      if ('-' !== row.openapi3) {
        assert.deepStrictEqual(await argsOf(row.path, JSON.parse(row.openapi3)), want)
      }
    })
  }
})


// The style and explode an argument is sent with: as declared, as its location
// does, or as a Swagger 2 array's collection format says. Null for neither.
describe('tsv-arg-style', () => {
  const rows = loadTsv('arg-style')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const parameter = JSON.parse(row.parameter)
      const path = 'path' === parameter.in ? '/widgets/{id}' : '/widgets'
      const point: any = { o: path, m: 'GET', r: { param: {} }, g: {}, q: { exist: [] }, t: {} }
      await argsTransform({
        apimodel: { main: { kit: { entity: { widget: {
          name: 'widget', op: { load: { name: 'load', points: [point] } },
        } } } } },
        def: {
          ...(JSON.parse(row.swagger) ? { swagger: '2.0' } : { openapi: '3.0.0' }),
          paths: { [path]: { get: { parameters: [parameter] } } },
        },
        warn: () => undefined,
      } as any)
      const args: any[] = Object.values(point.g).flat()
      assert.strictEqual(args.length, 1)
      assert.deepStrictEqual([args[0].style ?? null, args[0].explode ?? null],
        [JSON.parse(row.style), JSON.parse(row.explode)])
    })
  }
})


describe('tsv-info-summary', () => {
  for (const row of loadTsv('info-summary')) {
    test(`resolveSummary(${row.def.slice(0, 60)})`, () => {
      assert.strictEqual(resolveSummary(JSON.parse(row.def)) ?? null, JSON.parse(row.expected))
    })
  }
})


describe('tsv-info-website', () => {
  for (const row of loadTsv('info-website')) {
    test(`resolveWebsite(${row.def.slice(0, 40)}, ${row.servers})`, () => {
      assert.strictEqual(
        resolveWebsite(JSON.parse(row.def), JSON.parse(row.servers)) ?? null, JSON.parse(row.expected))
    })
  }
})

function relationSegments(path: string): PathSegment[] {
  return path.split('/').filter((part) => '' !== part).map((part) =>
    part.startsWith('{') && part.endsWith('}') ? { var: part.slice(1, -1) } : { lit: part })
}

// A link is written `kind entity`, with its `via` after it when it has one.
function relationLink(text: string): ModelRelationLink {
  const [kind, entity, via] = text.split(' ')
  return { kind: kind as RelationKind, ...(null == via ? {} : { via }), entity }
}

function relationText(chains: ModelRelationLink[][]): string[][] {
  return chains.map((chain) => chain.map((link) =>
    [link.kind, link.entity, ...(null == link.via ? [] : [link.via])].join(' ')))
}

describe('tsv-relation-path', () => {
  for (const row of loadTsv('relation-path')) {
    const entities = new Set<string>(JSON.parse(row.entities))
    const run: string[] = JSON.parse(row.run)
    const paths: PathSegment[][] = JSON.parse(row.paths).map(relationSegments)

    test('pathChains: ' + row.name, () => {
      assert.deepStrictEqual(relationText(pathChains(row.entity, entities, paths)),
        JSON.parse(row.chains))
    })

    test('areaCandidates: ' + row.name, () => {
      assert.deepStrictEqual(
        paths.map((segments) => areaCandidates(segments, row.entity, entities, run)),
        JSON.parse(row.candidates))
    })

    test('entityArea: ' + row.name, () => {
      assert.strictEqual(
        entityArea(paths.map((segments) => areaPath(segments, row.entity, entities, run))) ?? null,
        JSON.parse(row.area))
    })
  }
})

describe('tsv-relation-area', () => {
  for (const row of loadTsv('relation-area')) {
    test('readAreas: ' + row.name, () => {
      const paths = new Map<string, PathSegment[][]>(Object.entries(JSON.parse(row.paths))
        .map(([entity, list]) => [entity, (list as string[]).map(relationSegments)]))
      const got = readAreas(paths)
      assert.deepStrictEqual(leadingRun(paths), JSON.parse(row.run))
      assert.deepStrictEqual(got.run, JSON.parse(row.run))
      assert.deepStrictEqual({ ...got.area }, JSON.parse(row.areas))
      assert.deepStrictEqual({ ...got.segment }, JSON.parse(row.segments))
    })
  }
})

describe('tsv-relation-version', () => {
  for (const row of loadTsv('relation-version')) {
    test(`versionLiteral(${row.segment})`, () => {
      assert.strictEqual(versionLiteral(row.segment), JSON.parse(row.expected))
    })
  }
})

describe('tsv-relation-id-target', () => {
  for (const row of loadTsv('relation-id-target')) {
    test(`idTarget(${row.name}, ${row.entities})`, () => {
      assert.strictEqual(idTarget(row.name, new Set<string>(JSON.parse(row.entities))) ?? null,
        JSON.parse(row.expected))
    })
  }
})

describe('tsv-relation-reason', () => {
  for (const row of loadTsv('relation-reason')) {
    test('entityChains: ' + row.name, () => {
      const chains = new Map<string, ModelRelationLink[][]>(Object.entries(JSON.parse(row.chains))
        .map(([entity, list]) =>
          [entity, (list as string[][]).map((chain) => chain.map(relationLink))]))
      const found = (col: string) => (JSON.parse(col) as string[][])
        .map(([entity, via]) => ({ entity, via }))
      assert.deepStrictEqual(relationText(entityChains(row.entity, chains, {
        query: found(row.query), body: found(row.body), field: found(row.field),
      })), JSON.parse(row.expected))
    })
  }
})

describe('tsv-array-body-field', () => {
  const rows = loadTsv('array-body-field')
  for (const row of rows) {
    test(`arrayBodyField(${row.schema}, ${row.entity}, ${row.taken})`, () => {
      assert.deepStrictEqual(
        arrayBodyField(JSON.parse(row.schema), row.entity, JSON.parse(row.taken)), row.expected)
    })
  }
})


describe('tsv-closed-body-transform', () => {
  const rows = loadTsv('closed-body-transform')
  for (const row of rows) {
    test(`closedBodyTransform(${row.schema})`, () => {
      const got = closedBodyTransform(JSON.parse(row.schema))
      assert.deepStrictEqual(
        null == got ? null : { ...got }, JSON.parse(row.expected))
    })
  }
})


describe('tsv-request-wrapper-of', () => {
  const rows = loadTsv('request-wrapper-of')
  for (const row of rows) {
    test(`requestWrapperOf(${row.req})`, () => {
      assert.strictEqual(requestWrapperOf(JSON.parse(row.req)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-request-envelope', () => {
  const rows = loadTsv('request-envelope')

  // The name lookup as ResolveTransform performs it.
  function wrapperName(schema: any, origname: string, name: string): string {
    const props = schema?.properties
    return null != props?.[origname] ? origname :
      null != props?.[name] ? name : ''
  }

  for (const row of rows) {
    test(`request envelope ${row.reqschema} (${row.origname}/${row.name})`, () => {
      assert.strictEqual(
        wrapperName(JSON.parse(row.reqschema), row.origname, row.name),
        row.expected)
    })
  }
})


describe('tsv-graphql-classify', () => {
  const rows = loadTsv('graphql-classify', TS_ONLY_TSV_DIR)

  for (const row of rows) {
    test(`graphql classify ${row.name}`, () => {
      const sig = JSON.parse(row.in)
      const expected = JSON.parse(row.out)

      const got: any = classifyGraphQLField(sig, 'none')

      // `why` is a diagnostic trace, not part of the contract.
      delete got.why

      assert.deepStrictEqual(got, expected)
    })
  }
})


describe('tsv-auth-exchange', () => {
  const rows = loadTsv('auth-exchange')
  for (const row of rows) {
    test(`authExchangeOp(${row.note}) => ${row.expected || 'null'}`, () => {
      const op = JSON.parse(row.op)
      const secured = 'true' === row.secured
      const expected = '' === row.expected ? null : JSON.parse(row.expected)
      assert.deepStrictEqual(authExchangeOp(op, secured), expected)
    })
  }
})


describe('tsv-select', () => {
  const rows = loadTsv('select')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const ent = JSON.parse(row.entity)
      const warnings: any[] = []
      await selectTransform({
        apimodel: { main: { kit: { entity: { [ent.name]: ent } } } },
        def: {},
        guide: { entity: { [ent.name]: JSON.parse(row.guide) } },
        warn: (warning: any) => warnings.push(warning),
      } as any)
      const points = Object.fromEntries(Object.entries(ent.op).map(([name, op]: [string, any]) =>
        [name, op.points.map((point: any) => ({ o: point.o, q: point.q }))]))
      assert.deepStrictEqual(points, JSON.parse(row.points))
      assert.deepStrictEqual(warnings, JSON.parse(row.warnings))
    })
  }
})


// Each row and, for one whose definition has a top-level security list, the
// row again with that list as what its guide requires, which reads the same.
function guidedRows(rows: any[]): any[] {
  return rows.flatMap((row) =>
    0 < (JSON.parse(row.spec).security?.length ?? 0) && null == JSON.parse(row.guide ?? '{}').require ?
      [row, { ...row, name: row.name + ', its list in the guide', moves: true }] : [row])
}


function movedList(row: any, def: any): { def: any, guide: any } {
  const guide = JSON.parse(row.guide ?? '{}')
  const { security, ...bare } = def
  return row.moves ? { def: bare, guide: { ...guide, require: security } } : { def, guide }
}


describe('tsv-security', () => {
  const rows = loadTsv('security')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of guidedRows(rows)) {
    test(row.name, async () => {
      const { def, guide } =
        movedList(row, await parse('OpenAPI', row.spec, { file: row.name }))
      const security = resolveSecurity(def, guide)
      assert.deepStrictEqual(security?.scheme ?? null, JSON.parse(row.scheme))
      assert.deepStrictEqual(security?.requirement ?? null, JSON.parse(row.requirement))
      assert.deepStrictEqual(primaryScheme(guidedDef(def, guide)) ?? null, JSON.parse(row.primary))
    })
  }
})


describe('tsv-servers', () => {
  const rows = loadTsv('servers')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const warnings: any[] = []
      const apimodel: any = { main: { kit: {} } }
      await topTransform({
        apimodel,
        def: { info: {}, ...JSON.parse(row.def) },
        warn: (warning: any) => warnings.push(warning),
      })
      assert.deepStrictEqual(apimodel.main.kit.info.servers, JSON.parse(row.servers))
      assert.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings))
    })
  }
})


describe('tsv-token-target', () => {
  const rows = loadTsv('token-target')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.deepStrictEqual(
        tokenTarget(JSON.parse(row.token), JSON.parse(row.server)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-client-credentials', () => {
  const rows = loadTsv('client-credentials')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of guidedRows(rows)) {
    test(row.name, async () => {
      const warnings: any[] = []
      const apimodel: any = { main: { kit: {} } }
      await topTransform({
        apimodel,
        ...movedList(row, await parse('OpenAPI', row.spec, { file: row.name })),
        warn: (warning: any) => warnings.push(warning),
      })
      const exchanges = Object.fromEntries(Object.entries<any>(apimodel.main.kit.info.scheme ?? {})
        .filter(([, scheme]) => null != scheme.exchange)
        .map(([name, scheme]) => [name, scheme.exchange]))
      assert.deepStrictEqual(exchanges, JSON.parse(row.exchanges))
      assert.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings))
    })
  }
})


describe('tsv-ignored-headers', () => {
  const rows = loadTsv('ignored-headers')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.spec, { file: row.name })
      const names = (list: any) => (list ?? []).map((p: any) => p.in + ':' + p.name)
      const params: any = {}
      for (const [path, item] of Object.entries<any>(def.paths)) {
        params[path] = names(item.parameters)
        for (const method of ['get', 'put', 'post', 'delete', 'patch']) {
          if (null != item[method]) params[method.toUpperCase() + ' ' + path] = names(item[method].parameters)
        }
      }
      assert.deepStrictEqual(params, JSON.parse(row.parameters))
      assert.deepStrictEqual(def['x-apidef-ignored-headers'] ?? null, JSON.parse(row.ignored))

      const warnings: any[] = []
      await topTransform({
        apimodel: { main: { kit: {} } }, def, warn: (warning: any) => warnings.push(warning),
      })
      assert.deepStrictEqual(
        warnings.map((warning) => warning.note).filter((n: string) => n.startsWith('header parameter')),
        JSON.parse(row.warnings))
    })
  }
})


describe('tsv-duplicate-params', () => {
  const rows = loadTsv('duplicate-params')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.spec, { file: row.name })
      const names = (list: any) => (list ?? []).map((p: any) => p.in + ':' + p.name)
      const params: any = {}
      const route: any = {}
      for (const [path, item] of Object.entries<any>(def.paths)) {
        params[path] = names(item.parameters)
        for (const method of ['get', 'put', 'post', 'delete', 'patch']) {
          if (null == item[method]) continue
          params[method.toUpperCase() + ' ' + path] = names(item[method].parameters)
          route[method.toUpperCase() + ' ' + path] = routeParams(item, item[method])
            .map((p: any) => p.in + ':' + p.name + ':' + (p.description ?? ''))
        }
      }
      assert.deepStrictEqual(params, JSON.parse(row.parameters))
      assert.deepStrictEqual(def['x-apidef-duplicate-params'] ?? null, JSON.parse(row.duplicates))
      assert.deepStrictEqual(route, JSON.parse(row.route))

      const warnings: any[] = []
      await topTransform({
        apimodel: { main: { kit: {} } }, def, warn: (warning: any) => warnings.push(warning),
      })
      assert.deepStrictEqual(
        warnings.map((warning) => warning.note).filter((n: string) => n.includes('is declared more than once')),
        JSON.parse(row.warnings))
    })
  }
})


describe('tsv-info-scalars', () => {
  const rows = loadTsv('info-scalars')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`stringifyInfoScalars(${row.input})`, () => {
      assert.deepStrictEqual(stringifyInfoScalars(JSON.parse(row.input)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-auth-prefix', () => {
  const rows = loadTsv('auth-prefix')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.strictEqual(findAuthPrefix(JSON.parse(row.text)),
        '' === row.expected ? null : row.expected)
    })
  }
})


describe('spec-secured-by-default', () => {
  test('non-empty top-level security', () => {
    assert.strictEqual(specSecuredByDefault({ security: [{ bearerAuth: [] }] }), true)
  })
  test('empty top-level security', () => {
    assert.strictEqual(specSecuredByDefault({ security: [] }), false)
  })
  test('no top-level security', () => {
    assert.strictEqual(specSecuredByDefault({}), false)
  })
  test('null def', () => {
    assert.strictEqual(specSecuredByDefault(null), false)
  })
})


describe('tsv-resolved', () => {
  for (const row of loadTsv('resolved')) {
    test(row.name, () => {
      const def = JSON.parse(row.def)
      const guide = JSON.parse(row.guide)
      const resolved = makeResolved('openapi3', def, () => guide)
      const read = () => resolved.operation(row.method, row.path, JSON.parse(row.selector) || undefined)
      if (row.error) assert.throws(read, new RegExp(row.error))
      else assert.deepStrictEqual(JSON.parse(JSON.stringify(read() ?? null)), JSON.parse(row.expected))
      assert.equal(JSON.stringify(def), row.def)
    })
  }
})


describe('tsv-ref-count', () => {
  const rows = loadTsv('ref-count')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.spec, { file: row.name })
      assert.deepStrictEqual(countRefs(def), JSON.parse(row.expected))
    })
  }
})


describe('countRefs terminates on a graph', () => {

  test('a plain self-cycle holds no references', () => {
    const plain: any = { name: 'p' }
    plain.self = plain
    assert.deepStrictEqual(countRefs({ paths: { '/p': plain } }), {})
  })

  test('a plain cycle is expanded once, so its reference counts once', () => {
    const plain: any = { ref: { 'x-ref': '#/components/schemas/A' } }
    plain.self = plain
    const def = { paths: { '/p': plain }, components: { schemas: { A: {} } } }
    assert.deepStrictEqual(countRefs(def), { '#/components/schemas/A': 1 })
  })

  test('a reference that holds itself counts once', () => {
    const a: any = { 'x-ref': '#/components/schemas/A' }
    a.self = a
    const def = { components: { schemas: { A: a } } }
    assert.deepStrictEqual(countRefs(def), { '#/components/schemas/A': 1 })
  })

  test('a count saturates at the cap', () => {
    const levels = 40
    const schemas: any = { [`L${levels}`]: { type: 'object' } }
    for (let i = levels - 1; 0 <= i; i--) {
      const ref = `#/components/schemas/L${i + 1}`
      schemas[`L${i}`] = { properties: { a: { $ref: ref }, b: { $ref: ref } } }
    }
    const counts = countRefs({ components: { schemas } })
    assert.strictEqual(counts[`#/components/schemas/L${levels}`], REFCOUNT_CAP)
  })
})


describe('tsv-human-title', () => {
  for (const row of loadTsv('human-title')) {
    test(row.input || 'empty', () => {
      assert.strictEqual(humanTitle(row.input), row.expected)
    })
  }
})


describe('tsv-guide-migrate', () => {
  for (const row of loadTsv('guide-migrate')) {
    test(row.name, () => {
      const src = JSON.parse(row.src)
      const includes = migrateGuideIncludes(src, row.prefix)
      assert.strictEqual(includes, JSON.parse(row.includes))
      assert.strictEqual(prefixGuideInclude(src, row.prefix), JSON.parse(row.prefixed))
      assert.strictEqual(prefixGuideInclude(includes, row.prefix), JSON.parse(row.both))
    })
  }
})


describe('tsv-guide-conflict', () => {
  for (const row of loadTsv('guide-conflict')) {
    test(row.name, () => {
      assert.deepStrictEqual(findConflict(JSON.parse(row.src)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-base-guide-header', () => {
  for (const row of loadTsv('base-guide-header')) {
    test(row.prefix || 'no prefix', () => {
      assert.deepStrictEqual(baseGuideHeader(row.prefix), JSON.parse(row.expected))
    })
  }
})


describe('tsv-own-model-file', () => {
  for (const row of loadTsv('own-model-file')) {
    test(row.name, () => {
      assert.strictEqual(ownModelFile(row.kind, JSON.parse(row.src)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-guide-quote', () => {
  for (const row of loadTsv('guide-quote')) {
    test(row.name, () => {
      assert.strictEqual(JSON.stringify(JSON.parse(row.input)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-parse-resolve', () => {
  const rows = loadTsv('parse-resolve')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', JSON.parse(row.spec), { file: row.name })
      let node: any = def
      for (const part of JSON.parse(row.select)) {
        node = '#keys' === part ? Object.keys(node).sort() :
          null == node || 'object' !== typeof node ? undefined : node[part]
      }
      assert.deepStrictEqual(JSON.parse(JSON.stringify(node ?? null)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-normalize-path-keys', () => {
  for (const row of loadTsv('normalize-path-keys')) {
    test(row.name, () => {
      assert.deepStrictEqual(normalizePathKeys(JSON.parse(row.keys)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-colon-path-keys', () => {
  for (const row of loadTsv('colon-path-keys')) {
    test(row.name, () => {
      const paths = JSON.parse(row.paths)
      const next = colonPathKeys(paths)
      const renamed: Record<string, string> = {}
      Object.keys(paths).forEach((path, i) => { renamed[path] = next[i] })
      assert.deepStrictEqual(renamed, JSON.parse(row.expected))
    })
  }
})


describe('tsv-sort-order', () => {
  for (const row of loadTsv('sort-order')) {
    test(row.name, () => {
      const obj: Record<string, number> = {}
      for (const key of JSON.parse(row.keys)) obj[key] = 1
      assert.deepStrictEqual(sortedKeys(obj), JSON.parse(row.expected))
    })
  }
})


// The spec file is read as UTF-8 text; Go decodes it to the same string.
describe('tsv-utf8-decode', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-utf8-'))
  after(() => Fs.rmSync(dir, { recursive: true, force: true }))
  const log: any = { error: () => undefined }
  for (const row of loadTsv('utf8-decode')) {
    test(row.name, () => {
      const file = Path.join(dir, 'def.yaml')
      Fs.writeFileSync(file, Buffer.from(row.hex, 'hex'))
      assert.strictEqual(loadFile(file, 'def', Fs as any, log), JSON.parse(row.expected))
    })
  }
})


describe('tsv-request-body', () => {
  const rows = loadTsv('request-body')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const media = '' === row.media ? undefined : row.media
      assert.deepStrictEqual(requestBody(JSON.parse(row.def), 'POST', '/x', media) ?? null,
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-body-fields', () => {
  const rows = loadTsv('body-fields')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const media = '' === row.media ? undefined : row.media
      assert.deepStrictEqual(bodyFields(JSON.parse(row.def), JSON.parse(row.point), media) ?? null,
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-body-requires', () => {
  const rows = loadTsv('body-requires')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const media = '' === row.media ? undefined : row.media
      const def = JSON.parse(row.def)
      const point: ModelPoint = JSON.parse(row.point)
      point.bf = bodyFields(def, point, media)
      assert.deepStrictEqual(bodyRequires(def, point, media) ?? null, JSON.parse(row.expected))
    })
  }
})


describe('tsv-no-body', () => {
  const rows = loadTsv('no-body')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const media = '' === row.media ? undefined : row.media
      assert.strictEqual(declaresNoBody(JSON.parse(row.def), row.method, row.path, media),
        JSON.parse(row.expected))
    })
  }
})


// The package root types a point's bodies, and the schema keeps them.
describe('tsv-point-body', () => {
  const schema = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')
  const rows = loadTsv('point-body')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const point: ModelPoint = JSON.parse(row.point)
      const unified: ModelPoint = new Aontu().generate(schema + '\nmain:kit:entity:upload:op:create:' +
        JSON.stringify({ name: 'create', points: [point] })).main.kit.entity.upload.op.create.points[0]
      const request: ModelBody | undefined = unified.rb
      const response: ModelBody | undefined = unified.rs
      const declared: string[] | false | undefined = unified.bf
      const required: string[] | false | undefined = unified.br
      const bodiless: boolean | undefined = unified.nb
      assert.deepStrictEqual(JSON.parse(JSON.stringify(
        { rb: request, bf: declared, br: required, nb: bodiless, rs: response })), JSON.parse(row.expected))
      const kinds: BodyKind[] = [request, response].filter((body) => null != body).map((body) => body!.kind)
      const fields: ModelBodyField[] = [...(request?.fields ?? []), ...(response?.fields ?? [])]
      assert.deepStrictEqual([kinds, fields], [
        [point.rb, point.rs].filter((body) => null != body).map((body) => body!.kind),
        [...(point.rb?.fields ?? []), ...(point.rs?.fields ?? [])]])
    })
  }
})


describe('tsv-file-point', () => {
  const rows = loadTsv('file-point')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const def = JSON.parse(row.def)
      const methods = Object.keys(def.paths[row.path]).map((method) => method.toUpperCase())
      const guide = binarySlot(def, row.path, methods, JSON.parse(row.record), row.action) ?? null
      const binary = null == guide ? null : { ...guide, ...JSON.parse(row.author) }
      const bn: Record<string, any> = {}
      for (const method of methods.filter((method) => 'HEAD' !== method)) {
        bn[method] = pointBinary(method, requestBody(def, method, row.path),
          responseBody(def, method, row.path), binary) ?? null
      }
      assert.deepStrictEqual({ guide, bn }, JSON.parse(row.expected))
    })
  }
})


describe('tsv-link', () => {
  const rows = loadTsv('link')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const guide = answerLinks(JSON.parse(row.def), row.method, row.path, row.res || undefined,
        row.action || undefined) ?? null
      const link: Record<string, any> = { ...guide }
      for (const [url, facts] of Object.entries<any>(JSON.parse(row.author))) {
        link[url] = { ...link[url], ...facts }
      }
      const bn = pointLinks({ op: { load: { method: row.method, link } } },
        { m: row.method, o: row.path } as ModelPoint) ?? null
      assert.deepStrictEqual({ guide, bn }, JSON.parse(row.expected))
    })
  }
})


// What guide.aontu adds: a map joins the heuristic's, any other value replaces it.
function authored(base: any, own: any): any {
  const isMap = (one: any) => null != one && 'object' === typeof one && !Array.isArray(one)
  return !isMap(base) || !isMap(own) ? own :
    { ...base, ...Object.fromEntries(Object.entries(own).map(([key, value]) => [key, authored(base[key], value)])) }
}


// Each entity's session, in the guide as the heuristic writes it and in the
// model, with what is said about it.
describe('tsv-parts', () => {
  const rows = loadTsv('parts')
  test('has rows', () => assert.ok(0 < rows.length))
  const sessions = (entities: any) => Object.fromEntries(Object.entries<any>(entities)
    .filter(([, one]) => null != one.session).map(([name, one]) => [name, one.session]))

  for (const row of rows) {
    test(row.name, async () => {
      const def = JSON.parse(row.def)
      const entity = JSON.parse(row.guide)
      for (const name of Object.keys(entity)) entity[name].name = name
      markLinks({ entity }, def)
      markParts({ entity }, def)
      const found: any = { guide: sessions(entity) }

      const guide = { entity: authored(entity, JSON.parse(row.author)) }
      const errors = partsErrors(guide)
      if (0 < errors.length) {
        found.errors = errors
      }
      else {
        const notes: string[] = []
        const log = { debug: () => {}, info: () => {}, warn: () => {} }
        const ctx: any = {
          def, guide, log, warn: (warning: any) => notes.push(warning.note),
          apimodel: { main: { kit: { info: {}, entity: {}, flow: {} } } },
        }
        for (const step of [entityTransform, operationTransform, argsTransform, bodyTransform, selectTransform]) {
          await step(ctx)
        }
        found.model = sessions(ctx.apimodel.main.kit.entity)
        found.notes = notes.filter((note) => note.startsWith('Session '))
      }
      assert.deepStrictEqual(JSON.parse(JSON.stringify(found)), JSON.parse(row.expected))
    })
  }
})


describe('tsv-session', () => {
  const rows = loadTsv('session')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.deepStrictEqual(
        sessionDialect(row.method, JSON.parse(row.media), JSON.parse(row.headers)) ?? null,
        JSON.parse(row.expected))
    })
  }
})


function permutations<T>(items: T[]): T[][] {
  if (items.length < 2) return [items]
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]))
}


describe('tsv-sort-points', () => {
  const rows = loadTsv('sort-points')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const expected = JSON.parse(row.expected)
      for (const order of permutations(JSON.parse(row.points))) {
        const mop: any = { points: order.map((q: any) => ({ q })) }
        sortPoints(mop)
        assert.deepStrictEqual(mop.points.map((point: any) => point.q), expected)
      }
    })
  }
})


// Expected holds each point's path, or field, and its action; a path named twice has its method.
describe('tsv-shared-selectors', () => {
  const rows = loadTsv('shared-selectors')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const points = JSON.parse(row.points)
      const mop: any = { name: row.op, points }
      const once = (o: string) => 1 === points.filter((point: any) => o === point.o).length
      sortPoints(mop)
      separateSelectors({ def: JSON.parse(row.def) }, { name: row.entity } as any, mop)
      assert.deepStrictEqual(mop.points.map(({ m, o, q }: any) =>
        [once(o) ? o : o + ' ' + m, q.$action ?? null]), JSON.parse(row.expected))
    })
  }
})


describe('tsv-response-body', () => {
  const rows = loadTsv('response-body')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const media = '' === row.media ? undefined : row.media
      assert.deepStrictEqual(responseBody(JSON.parse(row.def), 'GET', '/x', media) ?? null,
        JSON.parse(row.expected))
    })
  }
})


// The body pass reads a point's media from its own op's guide entry.
describe('tsv-body-guide', () => {
  const rows = loadTsv('body-guide')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const ent = JSON.parse(row.entity)
      await bodyTransform({
        apimodel: { main: { kit: { entity: { [ent.name]: ent } } } },
        def: JSON.parse(row.def),
        guide: { entity: { [ent.name]: JSON.parse(row.guide) } },
      } as any)
      const points = Object.fromEntries(Object.entries(ent.op).map(([name, op]: [string, any]) =>
        [name, op.points.map((point: ModelPoint) => ({
          ...(null == point.rb ? {} : { rb: point.rb.media }),
          ...(null == point.rs ? {} : { rs: point.rs.media }),
        }))]))
      assert.deepStrictEqual(points, JSON.parse(row.points))
    })
  }
})


// A point from its route: the placeholders are its params, in the order the
// model sorts them, unless the row lists them.
function flowPoint(spec: any) {
  const { path, params, rename, action, rb, rs, bn, a } =
    'string' === typeof spec ? { path: spec } as any : spec
  const s = path.split('/').filter((part: string) => '' !== part).map((part: string) =>
    part.startsWith('{') ? { var: part.slice(1, -1) } : { lit: part })
  const names = params ?? s.filter((seg: any) => null != seg.var).map((seg: any) => seg.var).sort()
  return {
    s,
    g: { params: names.map((n: string) => ({ n, k: 'param', r: true, t: '`$STRING`' })) },
    ...(null == rename ? {} : { r: { param: rename } }),
    ...(null == action ? {} : { q: { exist: [], $action: action } }),
    ...(null == rb ? {} : { rb: 'string' === typeof rb ? { kind: rb } : rb }),
    ...(null == rs ? {} : { rs: 'string' === typeof rs ? { kind: rs } : rs }),
    ...(null == bn ? {} : { bn }),
    ...(null == a ? {} : { a }),
  }
}


describe('tsv-flow-step', () => {
  const rows = loadTsv('flow-step')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`flowstepTransform(${row.ops.slice(0, 60)})`, async () => {
      const op = Object.fromEntries(Object.entries(JSON.parse(row.ops)).map(
        ([name, points]: [string, any]) => [name, { name, points: points.map(flowPoint) }]))
      // A field is a string unless the row gives its type.
      const fields = Object.fromEntries(JSON.parse(row.fields).map((field: any) =>
        'string' === typeof field ? [field, { n: field, t: '`$STRING`' }] : [field.n, field]))
      const flow = { name: 'BasicThingFlow', entity: 'thing', kind: 'basic', step: [] as any[] }
      await flowstepTransform({
        apimodel: { main: { kit: {
          entity: { thing: { name: 'thing', fields, op } },
          flow: { BasicThingFlow: flow },
        } } },
        guide: {},
        log: { debug: () => undefined },
      } as any)
      assert.deepStrictEqual(flow.step.map((step: any) => ({
        ...(false === step.a ? { a: false } : {}),
        o: step.o,
        ...(0 < Object.keys(step.m).length ? { m: step.m } : {}),
        ...(0 < Object.keys(step.d).length ? { d: step.d } : {}),
        ...(null == step.i.textfield ? {} : { tf: step.i.textfield }),
        ...('load' === step.o && !step.v.some((v: any) => 'TextFieldMark' === v.apply) ?
          { mark: false } : {}),
      })), JSON.parse(row.expected))
    })
  }
})


// An entity's file flow, from its routes: null when it gets none.
describe('tsv-flow-file-step', () => {
  const rows = loadTsv('flow-file-step')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const op = Object.fromEntries(Object.entries(JSON.parse(row.ops)).map(
        ([name, points]: [string, any]) => [name, { name, points: points.map(flowPoint) }]))
      const kit: any = {
        entity: { thing: { name: 'thing', fields: {}, op, ...JSON.parse(row.entity) } },
        flow: {},
      }
      const ctx: any = {
        apimodel: { main: { kit } },
        guide: { entity: { thing: {} } },
        log: { debug: () => undefined },
      }
      await flowTransform(ctx)
      await flowstepTransform(ctx)
      assert.deepStrictEqual(Object.keys(kit.flow).sort(),
        ['BasicThingFlow', ...('null' === row.expected ? [] : ['FileThingFlow'])])
      const flow = kit.flow.FileThingFlow
      assert.deepStrictEqual(null == flow ? null : flow.step.map((step: any) => ({
        ...(false === step.a ? { a: false } : {}),
        o: step.o,
        ...(0 < Object.keys(step.m).length ? { m: step.m } : {}),
        ...(null == step.f ? {} : { f: step.f }),
      })), JSON.parse(row.expected))
      if (null != flow) {
        assert.deepStrictEqual([flow.entity, flow.kind], ['thing', 'file'])
      }
    })
  }
})


describe('tsv-flow-file-content', () => {
  const rows = loadTsv('flow-file-content')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(`${row.content} ${row.size} ${row.seed}`, () => {
      const out = fileContent(row.content as any, Number(row.size), Number(row.seed))
      assert.strictEqual('text' === row.content ? JSON.stringify(out) : Buffer.from(out as Uint8Array).toString('hex'),
        row.expected)
    })
  }

  test('carries what breaks a naive encoder', () => {
    const bytes = Buffer.from(fileContent('bytes', 512, 1) as Uint8Array)
    for (const hex of ['0000', 'ffff', '0d0d', '0a0a', '2222', '2d2d']) {
      assert.ok(bytes.toString('hex').match(new RegExp('^(..)*' + hex)), hex)
    }
    const text = fileContent('text', 192, 1) as string
    for (const part of ['\n\n', '""', '--']) {
      assert.ok(text.includes(part), JSON.stringify(part))
    }
  })
})


describe('tsv-flow-textfield', () => {
  const rows = loadTsv('flow-textfield')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const op = Object.fromEntries(Object.entries({
        create: '/things', update: '/things/{id}', load: '/things/{id}',
      }).map(([name, path]) => [name, { name, points: [flowPoint(path)] }]))
      const fields = Object.fromEntries(JSON.parse(row.fields).map((f: any) => [f.n, f]))
      const flow = { name: 'BasicThingFlow', entity: 'thing', kind: 'basic', step: [] as any[] }
      const id = '' === row.id ? undefined : JSON.parse(row.id)
      await flowstepTransform({
        apimodel: { main: { kit: {
          entity: { thing: { name: 'thing', fields, op, id } },
          flow: { BasicThingFlow: flow },
        } } },
        guide: {},
        log: { debug: () => undefined },
      } as any)
      const update = flow.step.find((step: any) => 'update' === step.o)
      assert.strictEqual(update?.i.textfield ?? null, JSON.parse(row.expected))
    })
  }
})


// The field an update marks, from what its body and the answers declare.
describe('tsv-flow-mark', () => {
  const rows = loadTsv('flow-mark')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const said = (cell: string) => '' === cell ? undefined : JSON.parse(cell)
      const holds = (schema: any) => null == schema ? {} : { content: { 'application/json': { schema } } }
      const own = [{ m: 'GET', o: '/things/{id}', answer: said(row.load) },
        { m: 'PUT', o: '/things/{id}', body: said(row.body), answer: said(row.update) }]
      const other: any[] = said(row.other) ?? []
      const routes: any[] = [...other.filter(({ o }) => o.includes('{id}')), ...own,
        ...other.filter(({ o }) => !o.includes('{id}'))]
      const points = (method: string) => routes.filter(({ m }) => m === method)
        .map(({ m, o }) => ({ ...flowPoint(o), k: 'http', m, o }))
      const ment: any = { name: 'thing', fields: {}, op: {
        load: { name: 'load', points: points('GET') },
        update: { name: 'update', points: points('PUT') },
      } }
      const flow = { name: 'BasicThingFlow', entity: 'thing', kind: 'basic', step: [] as any[] }
      const def: any = { paths: {} }
      for (const { m, o, body, answer } of routes) {
        def.paths[o] = { ...def.paths[o], [m.toLowerCase()]: {
          ...(null == body ? {} : { requestBody: holds(body) }), responses: { 200: holds(answer) },
        } }
      }
      const ctx: any = {
        apimodel: { main: { kit: { entity: { thing: ment }, flow: { BasicThingFlow: flow } } } },
        def, guide: {}, log: { debug: () => undefined },
      }
      await fieldTransform(ctx)
      await flowstepTransform(ctx)
      assert.strictEqual(flow.step.find((step: any) => 'update' === step.o).i.textfield ?? null,
        JSON.parse(row.expected))
    })
  }
})


describe('tsv-guide-security', () => {
  const rows = loadTsv('guide-security')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of guidedRows(rows)) {
    test(row.name, async () => {
      const spec = JSON.parse(row.spec)
      const given = movedList(row, true === spec.graphql ? spec :
        await parse('OpenAPI', row.spec, { file: row.name }))
      const opts = '' === row.option ? {} : { auth: JSON.parse(row.option) }
      const apimodel: any = { main: { kit: {} } }
      await topTransform({ apimodel, ...given, opts, warn: () => undefined })
      assert.deepStrictEqual(apimodel.main.kit.info.scheme ?? null, JSON.parse(row.scheme))
      assert.deepStrictEqual(apimodel.main.kit.info.requirement ?? null, JSON.parse(row.requirement))
      assert.deepStrictEqual(apimodel.main.kit.info.auth ?? null,
        '' === row.auth ? null : JSON.parse(row.auth))
    })
  }
})


// One point per route, on entity `item`, under an op named for the method,
// so a row's guide corrects a point as `item: path: <route>: op: <method>`.
describe('tsv-credential', () => {
  const rows = loadTsv('credential')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of guidedRows(rows)) {
    test(row.name, async () => {
      const spec = JSON.parse(row.spec)
      const { def, guide } = movedList(row, true === spec.graphql ? spec :
        await parse('OpenAPI', row.spec, { file: row.name }))
      const opts = '' === row.option ? {} : { auth: JSON.parse(row.option) }
      const apimodel: any = { main: { kit: {} } }
      await topTransform({ apimodel, def, guide, opts, warn: () => undefined })

      const routes = Object.keys(operationIndex(def))
      const op: any = {}
      for (const route of routes) {
        const [m, o] = [route.slice(0, route.indexOf(' ')), route.slice(route.indexOf(' ') + 1)]
        const name = m.toLowerCase()
        op[name] = op[name] ?? { name, points: [] }
        op[name].points.push({ m, o })
      }
      apimodel.main.kit.entity = { item: { name: 'item', op } }
      await contractTransform({ apimodel, def, guide } as any)

      const points = Object.fromEntries(Object.values(op).flatMap((o: any) => o.points)
        .map((point: any) => [point.m + ' ' + point.o, point.cr]))
      const info = apimodel.main.kit.info
      assert.deepStrictEqual(points, JSON.parse(row.points))
      assert.deepStrictEqual(info.credential, JSON.parse(row.counts))
      assert.deepStrictEqual(info.auth ?? null, '' === row.auth ? null : JSON.parse(row.auth))
      if (false === info.auth) {
        assert.deepStrictEqual(Object.values(points).filter((cr) => 'none' !== cr), [])
        assert.strictEqual(info.credential.none, routes.length)
      }
    })
  }
})


describe('tsv-credential-headers', () => {
  const rows = loadTsv('credential-headers')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      const headers = credentialHeaders(JSON.parse(row.schemes), JSON.parse(row.security))
      assert.deepStrictEqual(Object.fromEntries(headers), JSON.parse(row.expected))
    })
  }
})


// One point per route, as in tsv-credential; a route without servers has no sv key.
describe('tsv-point-servers', () => {
  const rows = loadTsv('point-servers')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const spec = JSON.parse(row.spec)
      const def = true === spec.graphql ? spec :
        await parse('OpenAPI', row.spec, { file: row.name })
      const apimodel: any = { main: { kit: {} } }
      await topTransform({ apimodel, def, guide: {}, warn: () => undefined })

      const op: any = {}
      for (const route of Object.keys(operationIndex(def))) {
        const [m, o] = [route.slice(0, route.indexOf(' ')), route.slice(route.indexOf(' ') + 1)]
        const name = m.toLowerCase()
        op[name] = op[name] ?? { name, points: [] }
        op[name].points.push({ m, o })
      }
      apimodel.main.kit.entity = { item: { name: 'item', op } }
      const warnings: string[] = []
      await contractTransform({
        apimodel, def, guide: {}, warn: (warning: any) => warnings.push(warning.note),
      } as any)

      const points = Object.values(op).flatMap((o: any) => o.points)
      for (const point of points) {
        assert.ok(!('sv' in point) || (Array.isArray(point.sv) && 0 < point.sv.length),
          point.m + ' ' + point.o + ' holds an empty sv')
      }
      assert.deepStrictEqual(Object.fromEntries(points.map((point: any) =>
        [point.m + ' ' + point.o, point.sv ?? null])), JSON.parse(row.points))
      assert.deepStrictEqual(warnings, JSON.parse(row.warnings))
    })
  }
})


describe('tsv-guide-servers', () => {
  const rows = loadTsv('guide-servers')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const warnings: any[] = []
      const apimodel: any = { main: { kit: {} } }
      await topTransform({
        apimodel,
        def: { info: {}, ...JSON.parse(row.def) },
        guide: JSON.parse(row.guide),
        warn: (warning: any) => warnings.push(warning),
      })
      assert.deepStrictEqual(apimodel.main.kit.info.servers, JSON.parse(row.servers))
      assert.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings))
    })
  }
})


describe('tsv-guide-declaration-errors', () => {
  const rows = loadTsv('guide-declaration-errors')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, async () => {
      const def = await parse('OpenAPI', row.spec, { file: row.name })
      assert.deepStrictEqual(guideDeclarationErrors(JSON.parse(row.guide), def),
        JSON.parse(row.errors))
    })
  }
})


describe('tsv-leave-out', () => {
  const rows = loadTsv('leave-out')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of guidedRows(rows)) {
    test(row.name, async () => {
      const spec = JSON.parse(row.spec)
      const { def, guide } = movedList(row, true === spec.graphql ? spec :
        await parse('OpenAPI', row.spec, { file: row.name }))
      assert.deepStrictEqual(leftOut(def, guide, declaresScheme(def, guide)),
        JSON.parse(row.routes))

      const apimodel: any = { main: { kit: {} } }
      await topTransform({ apimodel, def, guide, opts: {}, warn: () => undefined })
      assert.deepStrictEqual(apimodel.main.kit.info.leave ?? null, JSON.parse(row.counts))
    })
  }
})


describe('tsv-template-tokens', () => {
  const rows = loadTsv('template-tokens')
  test('has rows', () => assert.ok(0 < rows.length))
  for (const row of rows) {
    test(row.name, () => {
      assert.deepStrictEqual(templateTokens(JSON.parse(row.template)), JSON.parse(row.tokens))
    })
  }
})
