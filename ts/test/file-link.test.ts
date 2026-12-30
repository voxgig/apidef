/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// The links to a file an operation's answer hands out, from the definition to
// the model. The Go suite builds the same definition against the same
// expectation, ts/test/file-link.json.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Aontu } from 'aontu'

import { ApiDef } from '../dist/apidef'


const EXPECTED = JSON.parse(Fs.readFileSync(
  Path.join(__dirname, '..', 'test', 'file-link.json'), 'utf8'))

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')


const staged: string[] = []


async function build(guide: string, write = false): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-file-link-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', EXPECTED.def),
    Path.join(dir, 'def', EXPECTED.def))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n\n' + guide)
  const run = await ApiDef.makeBuild({ folder })
  const bres = await run({ name: 'file-link', def: EXPECTED.def }, {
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
  return { ...bres, folder }
}


// Each point, keyed by entity, operation and route, to its file facts or null.
function facts(entities: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const ename of Object.keys(entities).sort()) {
    for (const opname of Object.keys(entities[ename].op ?? {}).sort()) {
      for (const point of entities[ename].op[opname].points) {
        out[ename + '.' + opname + ' ' + point.m + ' ' + point.o] = point.bn ?? null
      }
    }
  }
  return out
}


describe('file-link', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  for (const one of EXPECTED.cases) {
    test(one.name, async () => {
      const bres = await build(one.guide)
      assert.strictEqual(bres.ok, true, String(bres.err?.message))
      assert.deepStrictEqual(facts(bres.apimodel.main.kit.entity), one.points)
    })
  }


  for (const one of EXPECTED.refused) {
    test(one.name, async () => {
      const bres = await build(one.guide)
      assert.strictEqual(bres.ok, false)
      assert.deepStrictEqual(bres.err.errs().map((err: any) => err.message), [one.error])
    })
  }


  for (const one of EXPECTED.warned) {
    test(one.name, async () => {
      const bres = await build(one.guide)
      assert.strictEqual(bres.ok, true, String(bres.err?.message))
      const notes = bres.ctx.warn.history.map((entry: any) => entry.note)
      assert.deepStrictEqual(notes.filter((note: string) => note.startsWith('Link ')), one.notes)
    })
  }


  test('the guide says what the definition shows', async () => {
    const bres = await build('')
    const lines = Fs.readFileSync(Path.join(bres.folder, 'guide', 'base-guide.aontu'), 'utf8').split('\n')
    assert.deepStrictEqual(EXPECTED.guide.filter((line: string) => !lines.includes(line)), [])
  })


  test('the written model reads back the same links', async () => {
    for (const one of EXPECTED.cases) {
      const bres = await build(one.guide, true)
      const read: any = {}
      for (const ename of Object.keys(bres.apimodel.main.kit.entity)) {
        const text = Fs.readFileSync(Path.join(bres.folder, 'entity', ename + '.aontu'), 'utf8')
        read[ename] = new Aontu().generate(SCHEMA + '\n' + text).main.kit.entity[ename]
      }
      assert.deepStrictEqual(facts(read), one.points, one.name)
    }
  })


  test('the model schema refuses a link of another shape', async () => {
    const bres = await build('')
    const report = bres.apimodel.main.kit.entity.report
    const unify = (link: any) => {
      const entity = structuredClone(report)
      entity.op.load.points[0].bn.link = link
      return new Aontu().generate(SCHEMA + '\nmain: kit: entity: report: ' + JSON.stringify(entity))
    }

    assert.doesNotThrow(() => unify(report.op.load.points[0].bn.link))
    assert.throws(() => unify([{ url: 'download_url', slot: '', dir: 'both' }]), /points\.0\.bn\.link\.0\.dir/)
    assert.throws(() => unify({ url: 'download_url', slot: '', dir: 'read' }), /points\.0\.bn\.link/)
    assert.throws(() => unify([{ url: 'url', slot: '', dir: 'write', send: { file: true } }]),
      /points\.0\.bn\.link\.0\.send\.file/)
  })

})
