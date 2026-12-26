/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Pino } from '@voxgig/util'

import { ApiDef } from '../dist/apidef'
import { resolvedSpec } from '../dist/resolved'
import { guideDeclarationErrors } from '../dist/transform/top'


const DEF = 'fastapi-def.json'

const SCHEME = "guide: security: bearer: { type: 'http', scheme: 'bearer' }\n"
const REQUIRE = 'guide: require: [{ bearer: [] }]\n'
const OPEN = 'guide: entity: tag: path: "/api/v1/tags/": op: list: contract: security: []\n'


const staged: string[] = []


// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide: string): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-guide-require-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)

  const cwd = process.cwd()
  process.chdir(dir)
  try {
    const run = await ApiDef.makeBuild({ folder })
    return await run({ name: 'guide-require', def: DEF }, {
      log: Pino({ level: 'info' }, { write: () => undefined }),
      spec: {
        base: folder,
        buildargs: {
          apidef: {
            ctrl: {
              step: {
                parse: true, guide: true, transformers: true, builders: false, generate: false,
              }
            }
          }
        }
      }
    }, {})
  }
  finally {
    process.chdir(cwd)
  }
}


function kitOf(bres: any): any {
  assert.strictEqual(bres.ok, true, String(bres.err?.message))
  return bres.apimodel.main.kit
}


// Each point's `cr`, by its route.
function required(kit: any): Record<string, string> {
  return Object.fromEntries(Object.values(kit.entity).flatMap((entity: any) =>
    Object.values(entity.op ?? {}).flatMap((op: any) =>
      op.points.map((point: any) => [point.m + ' ' + point.o, point.cr]))))
}


function routes(cr: string, open: string): Record<string, string> {
  return {
    'DELETE /api/v1/insights/{insight_id}': cr,
    'GET /api/v1/insights/': cr,
    'GET /api/v1/insights/{insight_id}': cr,
    'GET /api/v1/prompts/': cr,
    'GET /api/v1/prompts/{prompt_id}': cr,
    'GET /api/v1/tags/': open,
    'GET /api/v1/tags/{tag_id}': cr,
    'POST /api/v1/insights/': cr,
  }
}


describe('guide-require', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  test('one line requires the scheme of every operation but the one opened', async () => {
    const bres = await build(SCHEME + REQUIRE + OPEN)
    const kit = kitOf(bres)
    assert.deepStrictEqual(kit.info.scheme, {
      bearer: {
        type: 'http', http: 'bearer', in: 'header', name: 'Authorization', prefix: 'Bearer',
      },
    })
    assert.deepStrictEqual(kit.info.requirement, [['bearer']])
    assert.deepStrictEqual(kit.info.credential,
      { required: 7, optional: 0, none: 1, unspecified: 0 })
    assert.deepStrictEqual(required(kit), routes('required', 'none'))

    const spec: any = resolvedSpec(bres)
    for (const [route, security] of [
      ['/api/v1/insights/', [{ bearer: [] }]],
      ['/api/v1/tags/', []],
    ]) {
      const facts = spec.operation('GET', route)
      assert.deepStrictEqual([facts.security, facts.securitySource, facts.factSources],
        [security, 'guide', { security: 'guide' }])
    }
    assert.strictEqual(spec.def.security, undefined)
  })


  test('without the line only the opened operation is known', async () => {
    const kit = kitOf(await build(SCHEME + OPEN))
    assert.deepStrictEqual(kit.info.credential,
      { required: 0, optional: 0, none: 1, unspecified: 7 })
    assert.deepStrictEqual(required(kit), routes('unspecified', 'none'))
  })


  test('a scheme nothing declares fails the guide', async () => {
    const bres = await build(SCHEME + 'guide: require: [{ berer: [] }]\n')
    assert.strictEqual(bres.ok, false)
    assert.deepStrictEqual(bres.err.errs().map((err: any) => err.message), [
      '@voxgig/apidef: guide: require: scheme `berer` is not a security scheme' +
      ' the definition or the guide declares',
    ])
  })


  test('a requirement is a list', async () => {
    const bres = await build(SCHEME + 'guide: require: { bearer: [] }\n')
    assert.strictEqual(bres.ok, false)
  })


  test('a GraphQL schema has the scheme its build option declares', () => {
    const unknown = [
      '@voxgig/apidef: guide: require: scheme `apikey` is not a security scheme' +
      ' the definition or the guide declares',
    ]
    const errors = (def: any, auth?: any) =>
      guideDeclarationErrors({ require: [{ apikey: [] }] }, def, auth)
    assert.deepStrictEqual(errors({ graphql: true }, {}), [])
    assert.deepStrictEqual(errors({ graphql: true }, { scheme: 'token' }), unknown)
    assert.deepStrictEqual(errors({ graphql: true }, { active: false }), unknown)
    assert.deepStrictEqual(errors({ graphql: true }), unknown)
    assert.deepStrictEqual(errors({ paths: {} }, {}), unknown)
  })
})
