/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// What public definitions, taken as published, say about the credential each
// operation needs. ts/test/authshape/README.md names their sources.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Aontu } from 'aontu'
import { Pino } from '@voxgig/util'

import { ApiDef } from '../dist/apidef'


const FIXTURES = Path.join(__dirname, '..', 'test', 'authshape')

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')

const SILENT = Pino({ level: 'silent' })

const counts = (required: number, optional: number, none: number, unspecified: number) =>
  ({ required, optional, none, unspecified })

type Shape = {
  def: string
  routes: Record<string, string>
  counts: Record<string, number>
  auth?: boolean
}

const SHAPES: Shape[] = [
  {
    def: 'no-scheme.random-fox.json',
    routes: { 'GET /floof': 'none' },
    counts: counts(0, 0, 1, 0),
    auth: false,
  },
  {
    def: 'optional-key.agifyio.json',
    routes: { 'GET /': 'unspecified' },
    counts: counts(0, 0, 0, 1),
  },
  {
    def: 'mixed.ip-intelligence.json',
    routes: { 'GET /api/{ip}': 'optional', 'GET /api/usage': 'required' },
    counts: counts(1, 1, 0, 0),
  },
  {
    def: 'all-required.hq-live-sports.json',
    routes: { 'GET /api/v1/{sport}/{feature}': 'required' },
    counts: counts(1, 0, 0, 0),
  },
]


const staged: string[] = []


function stage(def: string, guide: string): string {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-authshape-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(FIXTURES, def), Path.join(dir, 'def', def))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)
  return folder
}


// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(def: string, guide = ''): Promise<any> {
  const folder = stage(def, guide)
  const cwd = process.cwd()
  process.chdir(Path.dirname(folder))
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: def.replace(/\.json$/, ''), def }, {
      log: SILENT,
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
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    return bres
  }
  finally {
    process.chdir(cwd)
  }
}


function points(apimodel: any): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const entity of Object.values(apimodel.main.kit.entity) as any[]) {
    for (const op of Object.values(entity.op ?? {}) as any[]) {
      for (const point of op.points) {
        (out[point.co.id] ??= []).push(point.cr)
      }
    }
  }
  return out
}


// The model in memory names its links and area, and the file builder writes
// the paths the schema reads.
function schemaKit(apimodel: any): string {
  const entity = Object.fromEntries(Object.entries(apimodel.main.kit.entity)
    .map(([name, ent]: [string, any]) => [name, { ...ent, relations: undefined }]))
  return JSON.stringify({ info: apimodel.main.kit.info, entity })
}


function eachRoute(routes: Record<string, string>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(routes).map(([route, cr]) => [route, [cr]]))
}


describe('authshape', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  for (const shape of SHAPES) {
    test(shape.def, async () => {
      const { apimodel } = await build(shape.def)
      const info = apimodel.main.kit.info
      assert.deepStrictEqual(points(apimodel), eachRoute(shape.routes))
      assert.deepStrictEqual(info.credential, shape.counts)
      assert.strictEqual(info.auth, shape.auth)

      const read = new Aontu().generate(SCHEMA + '\nmain: kit: ' + schemaKit(apimodel))
      assert.deepStrictEqual(read.main.kit.info.credential, shape.counts)
      assert.deepStrictEqual(points(read), eachRoute(shape.routes))
    })
  }


  test('a guide scheme over a definition that declares none says nothing per operation',
    async () => {
      const { apimodel } = await build('no-scheme.random-fox.json',
        "guide: security: token: { type: 'http' }\n")
      const info = apimodel.main.kit.info
      assert.deepStrictEqual(points(apimodel), { 'GET /floof': ['unspecified'] })
      assert.deepStrictEqual(info.credential, counts(0, 0, 0, 1))
      assert.strictEqual(info.auth, undefined)
      assert.deepStrictEqual(info.scheme, {
        token: { type: 'http', in: 'header', name: 'Authorization', prefix: 'Bearer' },
      })
      assert.deepStrictEqual(info.requirement, [['token']])
    })


  test('the model schema refuses any other value', async () => {
    const { apimodel } = await build('mixed.ip-intelligence.json')
    const src = schemaKit(apimodel)
    for (const [wrong, path] of [
      [src.replace(/"cr":"[a-z]+"/g, '"cr":"maybe"'), /\.cr\b/],
      [src.replace('"none":0', '"none":"0"'), /info\.credential\.none/],
    ] as [string, RegExp][]) {
      assert.notStrictEqual(wrong, src)
      assert.throws(() => new Aontu().generate(SCHEMA + '\nmain: kit: ' + wrong), path)
    }
  })


  test('a guide scheme the guide also lists for the operation is required there', async () => {
    const { apimodel } = await build('no-scheme.random-fox.json',
      "guide: security: token: { type: 'http' }\n" +
      'guide: entity: floof: path: "/floof": op: load: contract: security: [ { token: [] } ]\n')
    assert.deepStrictEqual(points(apimodel), { 'GET /floof': ['required'] })
    assert.deepStrictEqual(apimodel.main.kit.info.credential, counts(1, 0, 0, 0))
  })

})
