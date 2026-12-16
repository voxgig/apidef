/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// The servers an operation, or its path item, declares for itself, recorded on
// each of its points. The Go suite builds the same definitions against the same
// expectation, ts/test/point-servers.json.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Aontu } from 'aontu'

import { ApiDef } from '../dist/apidef'


const EXPECTED = JSON.parse(Fs.readFileSync(
  Path.join(__dirname, '..', 'test', 'point-servers.json'), 'utf8'))

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')


const staged: string[] = []


// A build that warns writes apidef-warnings.txt to the working directory, so
// each run works from its own project.
async function build(def: string, write = false): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-point-servers-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n')
  const cwd = process.cwd()
  process.chdir(dir)
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: 'point-servers', def }, {
      spec: {
        base: folder,
        buildargs: {
          apidef: {
            ctrl: {
              step: {
                parse: true, guide: true, transformers: true,
                builders: write, generate: write,
              }
            }
          }
        }
      }
    }, {})
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    return { ...bres, folder }
  }
  finally {
    process.chdir(cwd)
  }
}


// Each point, keyed by entity, operation and route, to its servers or null.
function servers(entities: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const ename of Object.keys(entities).sort()) {
    for (const opname of Object.keys(entities[ename].op ?? {}).sort()) {
      for (const point of entities[ename].op[opname].points) {
        out[ename + '.' + opname + ' ' + point.m + ' ' + point.o] = point.sv ?? null
      }
    }
  }
  return out
}


function notes(bres: any): string[] {
  return bres.ctx.warn.history.map((entry: any) => entry.note)
}


describe('point-servers', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  for (const kind of ['openapi', 'swagger']) {
    test(kind + ' points carry the servers their definition declares for them', async () => {
      const want = EXPECTED[kind]
      const bres = await build(want.def)
      const kit = bres.apimodel.main.kit
      assert.deepStrictEqual(servers(kit.entity), want.points)
      assert.deepStrictEqual(kit.info.servers, want.servers)
      assert.deepStrictEqual(notes(bres), want.warnings)
    })
  }


  test('the written model reads back the same servers', async () => {
    const bres = await build(EXPECTED.openapi.def, true)
    const read: any = {}
    for (const ename of Object.keys(bres.apimodel.main.kit.entity)) {
      const text = Fs.readFileSync(Path.join(bres.folder, 'entity', ename + '.aontu'), 'utf8')
      read[ename] = new Aontu().generate(SCHEMA + '\n' + text).main.kit.entity[ename]
    }
    assert.deepStrictEqual(servers(read), EXPECTED.openapi.points)
  })


  test('the model schema refuses servers of another shape', async () => {
    const bres = await build(EXPECTED.openapi.def)
    const file = bres.apimodel.main.kit.entity.file
    const unify = (sv: any) => {
      const entity = structuredClone(file)
      entity.op.load.points[0].sv = sv
      return new Aontu().generate(SCHEMA + '\nmain: kit: entity: file: ' + JSON.stringify(entity))
    }

    assert.deepStrictEqual(unify(file.op.load.points[0].sv).main.kit.entity.file.op.load.points[0].sv,
      EXPECTED.openapi.points['file.load GET /files/{file_id}'])
    assert.throws(() => unify([{ url: 1 }]), /points\.0\.sv\.0\.url/)
    assert.throws(() => unify({ url: 'https://upload.example.com' }), /points\.0\.sv/)
  })

})
