/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Aontu } from 'aontu'
import { Pino } from '@voxgig/util'

import { ApiDef } from '../dist/apidef'


const DEF = 'leave-out-def.json'

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')

const DEPRECATED = 'guide: leave: deprecated: true\n'
const INTERNAL = 'guide: leave: internal: true\n'
const CREDENTIAL = "guide: leave: credential: except: [ 'token' ]\n"
const ALL = DEPRECATED + INTERNAL + CREDENTIAL

const EVERY: Record<string, Record<string, string[]>> = {
  audit: { list: ['GET /audits'] },
  gadget: { list: ['GET /gadgets'], load: ['GET /gadgets/{id}'] },
  note: { load: ['GET /notes/{id}'] },
  owner: { load: ['GET /owners/{id}'] },
  secret: { list: ['GET /secrets'], load: ['GET /secrets/{id}'] },
  widget: {
    create: ['POST /widgets'],
    list: ['GET /owners/{owner_id}/widgets', 'GET /widgets'],
    load: ['GET /widgets/{id}'],
    remove: ['DELETE /widgets/{id}'],
    update: ['PUT /widgets/{id}'],
  },
}

const WIDGET_LIST = { list: ['GET /widgets'] }


const staged: string[] = []


function stage(guide: string): string {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-leave-out-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)
  return folder
}


// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide: string): Promise<any> {
  const folder = stage(guide)
  const logs: any[] = []
  const log = Pino({ level: 'info' }, { write: (line: string) => logs.push(JSON.parse(line)) })
  const cwd = process.cwd()
  process.chdir(Path.dirname(folder))
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: 'leave-out', def: DEF }, {
      log,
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
    const base = Fs.readFileSync(Path.join(folder, 'guide', 'base-guide.aontu'), 'utf8')
    return { ...bres, base, logs: logs.filter((line) => 'leave' === line.point) }
  }
  finally {
    process.chdir(cwd)
  }
}


// Each entity's operations, by the routes their points send.
function routes(bres: any): Record<string, Record<string, string[]>> {
  assert.strictEqual(bres.ok, true, String(bres.err?.message))
  return Object.fromEntries(Object.entries(bres.apimodel.main.kit.entity)
    .map(([name, entity]: [string, any]) => [name, Object.fromEntries(
      Object.entries(entity.op ?? {}).map(([opname, op]: [string, any]) =>
        [opname, op.points.map((point: any) => point.m + ' ' + point.o)]))]))
}


function messages(bres: any): string[] {
  return bres.err.errs().map((err: any) => err.message)
}


describe('leave-out', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  test('no switch leaves the build as it was', async () => {
    const bres = await build('')
    assert.deepStrictEqual(routes(bres), EVERY)
    assert.strictEqual(bres.apimodel.main.kit.info.leave, undefined)
    assert.ok(!/active|Left out/.test(bres.base), bres.base)
    assert.deepStrictEqual(bres.logs, [])
  })


  test('deprecated', async () => {
    const bres = await build(DEPRECATED)
    const { audit, gadget, ...rest } = EVERY
    const { update, ...widget } = EVERY.widget
    assert.deepStrictEqual(routes(bres), { ...rest, widget: { ...widget, ...WIDGET_LIST } })
    assert.deepStrictEqual(bres.apimodel.main.kit.info.leave, { deprecated: 5 })
  })


  test('internal', async () => {
    const bres = await build(INTERNAL)
    const { audit, ...rest } = EVERY
    const { remove, ...widget } = EVERY.widget
    assert.deepStrictEqual(routes(bres), { ...rest, widget })
    assert.deepStrictEqual(bres.apimodel.main.kit.info.leave, { internal: 2 })
  })


  test('credential', async () => {
    const bres = await build(CREDENTIAL)
    const { secret, ...rest } = EVERY
    assert.deepStrictEqual(routes(bres), rest)
    assert.deepStrictEqual(bres.apimodel.main.kit.info.leave, { credential: 2 })
  })


  test('all three', async () => {
    const bres = await build(ALL)
    assert.deepStrictEqual(routes(bres), {
      note: EVERY.note,
      owner: EVERY.owner,
      widget: { create: EVERY.widget.create, load: EVERY.widget.load, ...WIDGET_LIST },
    })
    assert.deepStrictEqual(bres.apimodel.main.kit.info.leave,
      { deprecated: 5, internal: 2, credential: 2 })
    assert.deepStrictEqual(bres.logs.map((line: any) => [line.note, line.counts]),
      [['deprecated=5 internal=2 credential=2', { deprecated: 5, internal: 2, credential: 2 }]])
  })


  test('the base guide marks the operation, the path and the entity', async () => {
    const { base } = await build(ALL)
    for (const lines of [
      [
        '  entity: audit: {',
        '    # Left out by guide: leave (deprecated, internal). Set `active: true` here,' +
        ' and on each path and operation wanted, in guide.aontu to generate it.',
        '    active: *false',
        '    path: "/audits": {',
        '      # Left out by guide: leave (deprecated, internal). Set `active: true` here,' +
        ' and on each operation wanted, in guide.aontu to generate it.',
        '      active: *false',
        '      # Left out by guide: leave (deprecated, internal). Set `active: true` on it' +
        ' in guide.aontu to generate it.',
        '      op: list: active: *false',
        '      op: list: method: *GET',
      ],
      [
        '  entity: widget: {',
        '    path: "/owners/{owner_id}/widgets": {',
        '      # Left out by guide: leave (deprecated). Set `active: true` here,' +
        ' and on each operation wanted, in guide.aontu to generate it.',
        '      active: *false',
      ],
      [
        '    path: "/widgets/{id}": {',
        '      op: load: method: *GET',
        '      # Left out by guide: leave (internal). Set `active: true` on it' +
        ' in guide.aontu to generate it.',
        '      op: remove: active: *false',
        '      op: remove: method: *DELETE',
        '      # Left out by guide: leave (deprecated). Set `active: true` on it' +
        ' in guide.aontu to generate it.',
        '      op: update: active: *false',
        '      op: update: method: *PUT',
        '    }',
      ],
    ]) {
      assert.ok(base.includes(lines.join('\n')), lines[0] + '\n' + base)
    }
  })


  test('an operation is switched back on', async () => {
    const bres = await build(ALL +
      'guide: entity: widget: path: "/widgets/{id}": op: update: active: true\n')
    assert.deepStrictEqual(routes(bres).widget,
      { create: EVERY.widget.create, load: EVERY.widget.load, update: EVERY.widget.update,
        ...WIDGET_LIST })
    assert.deepStrictEqual(bres.apimodel.main.kit.info.leave,
      { deprecated: 5, internal: 2, credential: 2 })
  })


  test('an entity is switched back on with the path and operation wanted', async () => {
    const op = await build(ALL +
      'guide: entity: gadget: path: "/gadgets/{id}": op: load: active: true\n')
    assert.strictEqual(routes(op).gadget, undefined)

    const bres = await build(ALL +
      'guide: entity: gadget: active: true\n' +
      'guide: entity: gadget: path: "/gadgets/{id}": active: true\n' +
      'guide: entity: gadget: path: "/gadgets/{id}": op: load: active: true\n')
    assert.deepStrictEqual(routes(bres).gadget, { load: EVERY.gadget.load })
  })


  test('a held scheme the definition does not declare fails the guide', async () => {
    const bres = await build("guide: leave: credential: except: [ 'tokn', 'token' ]\n")
    assert.strictEqual(bres.ok, false)
    assert.deepStrictEqual(messages(bres), [
      '@voxgig/apidef: guide: leave: credential: scheme `tokn` is not a security scheme' +
      ' the definition or the guide declares',
    ])
  })


  test('a switch is a boolean', async () => {
    const bres = await build("guide: leave: deprecated: 'yes'\n")
    assert.strictEqual(bres.ok, false)
  })


  test('the model schema declares the counts', async () => {
    const info = (await build(ALL)).apimodel.main.kit.info
    const unified = new Aontu().generate(SCHEMA + '\nmain: kit: info: ' + JSON.stringify(info))
    assert.deepStrictEqual(unified.main.kit.info.leave, info.leave)
    assert.throws(() => new Aontu().generate(
      SCHEMA + '\nmain: kit: info: leave: deprecated: "5"'), /leave/)
  })
})
