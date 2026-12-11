/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import Pino from 'pino'
import { Aontu } from 'aontu'

import { ApiDef, gcAreaFiles } from '../dist/apidef'
import { areaSource } from '../dist/builder/entity/entity'


// The Go port runs the same cases in go/relation_test.go.

const PREFIX = 'desk-'
const DEF = PREFIX + 'def.json'

const CASES = JSON.parse(
  Fs.readFileSync(Path.join(__dirname, '..', 'test', 'relation-cases.json'), 'utf8'))

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')

const AREA_FILE = 'area/' + PREFIX + 'area.aontu'
const INDEX_FILE = 'entity/' + PREFIX + 'entity-index.aontu'

const staged: string[] = []


// Laid out as a consumer project, with the package installed beside the model.
function stage(guide: string[]): string {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-relation-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.writeFileSync(Path.join(dir, 'def', DEF), JSON.stringify(CASES.def))
  const installed = Path.join(dir, 'node_modules', '@voxgig', 'apidef', 'model')
  Fs.mkdirSync(installed, { recursive: true })
  Fs.copyFileSync(Path.join(__dirname, '..', 'model', 'guide.aontu'),
    Path.join(installed, 'guide.aontu'))
  writeGuide(folder, guide)
  return folder
}


function writeGuide(folder: string, guide: string[]) {
  Fs.writeFileSync(Path.join(folder, 'guide', PREFIX + 'guide.aontu'), [
    '@"@voxgig/apidef/model/guide.aontu"',
    '@"./' + PREFIX + 'base-guide.aontu"',
    '',
    'guide: {}',
    ...guide,
    '',
  ].join('\n'))
}


async function run(folder: string, write: boolean): Promise<any> {
  const apidef = ApiDef({ folder, outprefix: PREFIX, pino: Pino({ level: 'silent' }) })
  return apidef.generate({
    model: { name: 'desk', def: DEF },
    build: { spec: { base: folder } },
    ctrl: { step: { parse: true, guide: true, transformers: true, builders: write, generate: write } },
  })
}


function read(folder: string, file: string): string {
  return Fs.readFileSync(Path.join(folder, file), 'utf8')
}


// The entity index as a project's model file includes it.
function unified(folder: string): any {
  const index = Path.join(folder, INDEX_FILE)
  return new Aontu().generate(SCHEMA + '\n' + Fs.readFileSync(index, 'utf8'), { path: index })
}


describe('relation', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  for (const row of CASES.cases) {
    test(row.name, async () => {
      const res = await run(stage(row.guide), false)
      assert.strictEqual(res.ok, true, String(res.err?.message))

      const kit = res.apimodel.main.kit
      const relations = Object.fromEntries(Object.entries(kit.entity)
        .filter(([_name, entity]: any) => null != entity.relations)
        .map(([name, entity]: any) => [name, entity.relations]))
      assert.deepStrictEqual(relations, row.relations)
      assert.deepStrictEqual(kit.area ?? {}, row.area)
      assert.deepStrictEqual(res.ctx.warn.history.map((entry: any) => entry.note), row.warnings)
    })
  }


  test('area-file-written-and-collected', async () => {
    const folder = stage([])
    const first = await run(folder, true)
    assert.strictEqual(first.ok, true, String(first.err?.message))

    assert.strictEqual(read(folder, AREA_FILE),
      '# Areas\n\nmain: kit: area: {\n  issuing: { segment: "issuing" }\n}\n')
    assert.strictEqual(read(folder, INDEX_FILE).split('\n').pop(),
      '@"../area/' + PREFIX + 'area.aontu"')
    assert.ok(read(folder, 'entity/' + PREFIX + 'card.aontu').includes([
      '',
      '  relations: {',
      '    ancestors: [',
      '      [{ kind: "field", via: "cardholder_id", entity: path("$.main.kit.entity.cardholder") }]',
      '    ]',
      '    area: path("$.main.kit.area.issuing")',
      '  }',
      '',
    ].join('\n')))

    const model = unified(folder)
    assert.deepStrictEqual(model.main.kit.area, { issuing: { name: 'issuing', segment: 'issuing' } })
    assert.deepStrictEqual(model.main.kit.entity.card.relations, {
      ancestors: [[{ kind: 'field', via: 'cardholder_id', entity: '$.main.kit.entity.cardholder' }]],
      area: '$.main.kit.area.issuing',
    })
    assert.deepStrictEqual(model.main.kit.entity.ticket.relations.ancestors, [
      [{ kind: 'query', via: 'agent_id', entity: '$.main.kit.entity.agent' }],
      [{ kind: 'body', via: 'queue_id', entity: '$.main.kit.entity.queue' }],
      [{ kind: 'field', via: 'tagGroupId', entity: '$.main.kit.entity.tag_group' }],
    ])
    assert.deepStrictEqual(model.main.kit.entity.note.relations,
      { ancestors: [[{ kind: 'param', entity: '$.main.kit.entity.agent' }]] })
    assert.deepStrictEqual(model.main.kit.entity.cardholder.relations,
      { ancestors: [], area: '$.main.kit.area.issuing' })
    assert.deepStrictEqual(model.main.kit.entity.agent.relations, { ancestors: [] })

    const notes = 'area/' + PREFIX + 'notes.aontu'
    Fs.writeFileSync(Path.join(folder, notes), '# Notes on the areas\n')
    writeGuide(folder, ['guide: area: issuing: active: false'])
    const second = await run(folder, true)
    assert.strictEqual(second.ok, true, String(second.err?.message))

    assert.strictEqual(Fs.existsSync(Path.join(folder, AREA_FILE)), false)
    assert.strictEqual(Fs.existsSync(Path.join(folder, notes)), true)
    assert.strictEqual(read(folder, INDEX_FILE).split('\n').pop(),
      '@"./' + PREFIX + 'ticket.aontu"')
    const dropped = unified(folder)
    assert.deepStrictEqual(dropped.main.kit.area ?? {}, {})
    assert.deepStrictEqual(dropped.main.kit.entity.card.relations, {
      ancestors: [[{ kind: 'field', via: 'cardholder_id', entity: '$.main.kit.entity.cardholder' }]],
    })
  })


  test('area-source', () => {
    assert.strictEqual(areaSource(undefined), undefined)
    assert.strictEqual(areaSource({}), undefined)
    assert.strictEqual(areaSource({
      issuing: { name: 'issuing', segment: 'issuing' },
      code_scanning: { name: 'code_scanning', segment: 'code-scanning' },
      '3_ds': { name: '3_ds', segment: '3DS' },
    }), [
      '# Areas',
      '',
      'main: kit: area: {',
      '  "3_ds": { segment: "3DS" }',
      '  code_scanning: { segment: "code-scanning" }',
      '  issuing: { segment: "issuing" }',
      '}',
      '',
    ].join('\n'))
  })


  test('area-gc', () => {
    const AREAS = '# Areas\n\nmain: kit: area: {\n  issuing: { segment: "issuing" }\n}\n'
    const model = (files: Record<string, string>): string => {
      const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-relation-gc-'))
      staged.push(dir)
      Fs.mkdirSync(Path.join(dir, 'area'))
      for (const [name, content] of Object.entries(files)) {
        Fs.writeFileSync(Path.join(dir, 'area', name), content)
      }
      return dir
    }
    const listing = (dir: string) => Fs.readdirSync(Path.join(dir, 'area')).sort()
    const issuing = { issuing: { name: 'issuing', segment: 'issuing' } }

    const kept = model({ 'solar-area.aontu': AREAS })
    assert.deepStrictEqual(gcAreaFiles(Fs, null, kept, 'solar-', issuing), [])
    assert.deepStrictEqual(listing(kept), ['solar-area.aontu'])

    const stale = model({
      'solar-area.aontu': AREAS,
      'solar-notes.aontu': '# Notes on the areas\n',
      'lunar-area.aontu': AREAS,
    })
    assert.deepStrictEqual(gcAreaFiles(Fs, null, stale, 'solar-', {}), ['solar-area.aontu'])
    assert.deepStrictEqual(listing(stale), ['lunar-area.aontu', 'solar-notes.aontu'])

    const bare = model({ 'area.aontu': AREAS })
    assert.deepStrictEqual(gcAreaFiles(Fs, null, bare, undefined, undefined), ['area.aontu'])
    assert.deepStrictEqual(gcAreaFiles(Fs, null, Path.join(bare, 'none'), undefined, undefined), [])
  })

})
