/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// Uploads in parts, from the definition to the model. The Go suite builds the
// same definitions against the same expectation, ts/test/file-parts.json.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Aontu } from 'aontu'

import { ApiDef } from '../dist/apidef'


const EXPECTED = JSON.parse(Fs.readFileSync(
  Path.join(__dirname, '..', 'test', 'file-parts.json'), 'utf8'))

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')


const staged: string[] = []


async function build(defname: string, guide: string, write = false): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-file-parts-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.writeFileSync(Path.join(dir, 'def', 'parts-def.json'), JSON.stringify(EXPECTED.defs[defname]))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n\n' + guide)
  const run = await ApiDef.makeBuild({ folder })
  const bres = await run({ name: 'file-parts', def: 'parts-def.json' }, {
    spec: {
      base: folder,
      buildargs: {
        apidef: {
          ctrl: { step: { parse: true, guide: true, transformers: true, builders: write, generate: write } }
        }
      }
    }
  }, {})
  return { ...bres, folder }
}


function sessions(entities: any): Record<string, any> {
  return Object.fromEntries(Object.entries<any>(entities)
    .filter(([, one]) => null != one.session).map(([name, one]) => [name, one.session]))
}


function completions(entities: any): any[] {
  return Object.values<any>(entities).flatMap((one) => Object.values<any>(one.op ?? {}))
    .flatMap((mop) => mop.points).flatMap((point) => point.bn?.link ?? [])
    .map((link) => link.complete).filter((complete) => null != complete)
}


describe('file-parts', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  for (const one of EXPECTED.cases) {
    test(one.name, async () => {
      const bres = await build(one.def, one.guide)
      assert.strictEqual(bres.ok, true, String(bres.err?.message))
      const kit = bres.apimodel.main.kit
      assert.deepStrictEqual(sessions(kit.entity), one.sessions)
      assert.deepStrictEqual(bres.ctx.warn.history.map((entry: any) => entry.note)
        .filter((note: string) => /^(Session|Link) /.test(note)), one.notes)
      if (null != one.link) {
        assert.deepStrictEqual(completions(kit.entity), [one.link])
      }
      if (null != one.lines) {
        const guide = Fs.readFileSync(Path.join(bres.folder, 'guide', 'base-guide.aontu'), 'utf8')
        assert.deepStrictEqual(guide.split('\n').filter((line) => /^    (session: |# Not .*session)/.test(line)), one.lines)
      }
      if (null != one.files) {
        const flows = Object.values<any>(kit.flow).filter((flow) => 'file' === flow.kind)
        assert.deepStrictEqual(flows.flatMap((flow) => flow.step)
          .map((step) => [step.o, step.m ?? null, step.f ?? null]), one.files)
      }
    })
  }


  for (const one of EXPECTED.refused) {
    test(one.name, async () => {
      const bres = await build(one.def, one.guide)
      assert.strictEqual(bres.ok, false)
      assert.deepStrictEqual(bres.err.errs().map((err: any) => err.message), one.errors)
    })
  }


  test('the written model reads back the same sessions', async () => {
    for (const one of EXPECTED.cases) {
      const bres = await build(one.def, one.guide, true)
      const texts = Object.keys(bres.apimodel.main.kit.entity)
        .map((ename) => Fs.readFileSync(Path.join(bres.folder, 'entity', ename + '.aontu'), 'utf8'))
      const read = new Aontu().generate([SCHEMA, ...texts].join('\n')).main.kit.entity
      assert.deepStrictEqual(sessions(read), one.sessions, one.name)
    }
  })


  test('the schemas refuse a session of another shape', () => {
    const guide = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'guide.aontu'), 'utf8')
    const unify = (schema: string, at: string, session: any) => new Aontu().generate(
      schema + '\n' + at + ': entity: upload: session: ' + JSON.stringify({ dialect: 'parts', ...session }))

    for (const [schema, at] of [[guide, 'guide'], [SCHEMA, 'main: kit']]) {
      assert.doesNotThrow(() => unify(schema, at, {
        part: { op: 'update', first: 0 }, complete: { op: 'create', list: 'parts', item: { tag: 'tag' } },
        size: { part: 'part_size', count: 5 },
      }))
      assert.doesNotThrow(() => unify(schema, at, {
        part: { op: 'update' }, complete: { op: 'create', list: 'parts', item: 'tag' }, size: { part: 1024 } }))
      assert.throws(() => unify(schema, at, { part: { op: true } }), /session\.part\.op/)
      assert.throws(() => unify(schema, at, { part: { op: 'update', first: '0' } }), /session\.part\.first/)
      assert.throws(() => unify(schema, at, { complete: { op: 'create', item: { tag: 1 } } }), /session\.complete\.item/)
      assert.throws(() => unify(schema, at, { held: { op: 'list', fields: { id: 1 } } }), /session\.held\.fields/)
      assert.throws(() => unify(schema, at, { size: { count: 'all' } }), /session\.size\.count/)
    }
  })

})
