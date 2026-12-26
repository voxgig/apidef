import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import Path from 'node:path'
import { Aontu } from 'aontu'
import { entityAncestorSource } from '../dist/builder/entity/entity'
import { pathChains } from '../dist/transform/relation'

const root = Path.resolve(__dirname, '../..')
const schema = readFileSync(Path.join(root, 'model/apidef.aontu'), 'utf8')

const resolve = (src: string) => new Aontu().generate(schema + '\n' + src)

test('inferred ancestors retain only existing other entities', () => {
  const row = JSON.parse(readFileSync(Path.join(root, 'ts/test/ancestor-targets.json'), 'utf8'))
  const entities = new Set<string>(row.entities)
  for (const item of row.cases) {
    const paths = item.paths.map((path: string) => path.split('/').filter((part) => '' !== part)
      .map((part) => part.startsWith('{') ? { var: part.slice(1, -1) } : { lit: part }))
    assert.deepEqual(pathChains(item.entity, entities, paths), item.expected)
  }
})

test('ancestor source writes typed links and the area, and does not mutate the model', () => {
  const cases = JSON.parse(readFileSync(Path.join(root, 'ts/test/ancestor-relations.json'), 'utf8'))
  for (const row of cases) {
    const before = JSON.stringify(row.entity)
    assert.deepEqual(entityAncestorSource(row.entity), { model: row.model, relations: row.relations })
    assert.equal(JSON.stringify(row.entity), before)
  }

  const full = resolve('main:kit:area:sky:{segment:"sky"}\n' +
    'main:kit:entity:{galaxy:{} planet:{} star:{} moon:{' + cases[0].relations + '}}')
  assert.deepEqual(full.main.kit.entity.moon.relations, {
    ancestors: [
      [{ kind: 'param', entity: '$.main.kit.entity.planet' }],
      [{ kind: 'param', entity: '$.main.kit.entity.galaxy' },
        { kind: 'segment', entity: '$.main.kit.entity.planet' }],
      [{ kind: 'field', via: 'starId', entity: '$.main.kit.entity.star' }],
    ],
    area: '$.main.kit.area.sky',
  })
  assert.deepEqual(full.main.kit.entity.planet.relations, { ancestors: [] })
  assert.deepEqual(full.main.kit.area, { sky: { name: 'sky', segment: 'sky' } })

  // An area alone: the schema supplies the empty chain list.
  const alone = resolve('main:kit:area:sky:{segment:"sky"}\n' +
    'main:kit:entity:{planet:{' + cases[1].relations + '}}')
  assert.deepEqual(alone.main.kit.entity.planet.relations,
    { ancestors: [], area: '$.main.kit.area.sky' })
})

test('ancestors must link to existing other entities', () => {
  const moon = (link: string) => 'main:kit:flow:other:{}\n' +
    'main:kit:entity:{planet:{} moon:relations:ancestors:[[' + link + ']]}'
  const refused: [string, RegExp][] = [
    ['{kind:"param",entity:path($.main.kit.entity.moon)}', /aontu\/constraint/],
    ['{kind:"param",entity:path($.main.kit.entity.missing)}', /aontu\/refer_unresolved/],
    ['{kind:"param",entity:path($.main.kit.entity.planet.fields)}', /aontu\/constraint/],
    ['{kind:"param",entity:path($.main.kit.flow.other)}', /aontu\/constraint/],
    ['{kind:"param",entity:"planet"}', /aontu\/refer_address/],
    ['{kind:"param",entity:"$.main.kit.entity.planet"}', /aontu\/refer_address/],
    ['{kind:"parent",entity:path($.main.kit.entity.planet)}', /aontu\/empty/],
    ['{entity:path($.main.kit.entity.planet)}', /aontu\/disjunct_no_gen/],
    ['path($.main.kit.entity.planet)', /aontu\/scalar_kind/],
  ]
  for (const [link, code] of refused) {
    assert.throws(() => resolve(moon(link)), code, link)
  }

  const valid = resolve(moon('{kind:"param",entity:path($.main.kit.entity.planet)}' +
    ' {kind:"query",via:"planetId",entity:path($.main.kit.entity.planet)}'))
  assert.deepEqual(valid.main.kit.entity.moon.relations.ancestors, [[
    { kind: 'param', entity: '$.main.kit.entity.planet' },
    { kind: 'query', via: 'planetId', entity: '$.main.kit.entity.planet' },
  ]])
})

test('an entity with an ancestor takes what a project adds to it', () => {
  const moon = (to: string) => 'main:kit:area:sky:{segment:"sky"}\n' +
    'main:kit:entity:{planet:{} moon:relations:ancestors:[[{kind:"param",entity:path($.main.kit.' +
    to + ')}]]}\n'
  const added: [string, object][] = [
    ['main:kit:entity:moon:{}', { active: true }],
    ['main:kit:entity:moon:active:false', { active: false }],
    ['main:kit:entity:moon:active:false\nmain:kit:entity:moon:short:"A moon"',
      { active: false, short: 'A moon' }],
    [moon('entity.planet'), { active: true }],
  ]
  for (const [more, want] of added) {
    const { ancestors } = resolve(moon('entity.planet') + more).main.kit.entity.moon.relations
    assert.deepEqual(ancestors, [[{ kind: 'param', entity: '$.main.kit.entity.planet' }]], more)
    assert.partialDeepStrictEqual(resolve(moon('entity.planet') + more).main.kit.entity.moon, want)

    for (const wrong of ['entity.missing', 'entity.planet.fields', 'area.sky']) {
      assert.throws(() => resolve(moon(wrong) + more.replace('entity.planet', wrong)),
        /aontu\/(refer_unresolved|constraint)/, wrong + ' ' + more)
    }
  }
})

test('an area link must name an area', () => {
  const moon = (area: string) => 'main:kit:area:sky:{segment:"sky"}\n' +
    'main:kit:entity:{planet:{} moon:relations:area:' + area + '}'
  const refused: [string, RegExp][] = [
    ['path($.main.kit.area.missing)', /aontu\/refer_unresolved/],
    ['path($.main.kit.area.sky.segment)', /aontu\/constraint/],
    ['path($.main.kit.entity.planet)', /aontu\/constraint/],
    ['"sky"', /aontu\/refer_address/],
  ]
  for (const [area, code] of refused) {
    assert.throws(() => resolve(moon(area)), code, area)
  }
  assert.throws(() => resolve('main:kit:area:sky:{}'), /aontu\//)

  const valid = resolve(moon('path($.main.kit.area.sky)'))
  assert.equal(valid.main.kit.entity.moon.relations.area, '$.main.kit.area.sky')
  assert.deepEqual(valid.main.kit.entity.planet.relations, { ancestors: [] })
})
