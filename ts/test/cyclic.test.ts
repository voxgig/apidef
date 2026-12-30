/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// Schemas that refer to each other in a circle, or are composed of themselves.
// Each row of test/cyclic-schema.tsv is a whole definition's model, which
// go/cyclic_test.go builds too.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Pino } from '@voxgig/util'

import { ApiDef } from '../dist/apidef'
import { parse } from '../dist/parse'


const [HEAD, ...ROWS] = Fs.readFileSync(Path.join(__dirname, '..', '..', 'test', 'cyclic-schema.tsv'), 'utf8')
  .split(/\r?\n/).filter((line) => '' !== line).map((line) => line.split('\t'))

const staged: string[] = []


function definition(schemas: any, body: string, turned: boolean): any {
  const ref = (name: string) => ({ $ref: '#/components/schemas/' + name })
  const json = (schema: any) => ({ content: { 'application/json': { schema } } })
  const answer = (schema: any) => ({ responses: { 200: { description: 'ok', ...json(schema) } } })
  const one = { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }
  const paths = Object.keys(schemas).filter((name) => ['Thing', 'Part'].includes(name)).flatMap((name) => {
    const requestBody = json(ref('' === body ? name : body))
    const path = '/' + name.toLowerCase() + 's'
    return [
      [path, { get: answer({ type: 'array', items: ref(name) }), post: { requestBody, ...answer(ref(name)) } }],
      [path + '/{id}', { get: { ...one, ...answer(ref(name)) }, put: { ...one, requestBody, ...answer(ref(name)) } }],
    ]
  })
  return {
    openapi: '3.0.0', info: { title: 'cyclic', version: '1.0.0' }, servers: [{ url: 'https://example.com' }],
    paths: Object.fromEntries(turned ? paths.reverse() : paths), components: { schemas },
  }
}


async function modelOf(def: any): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-cyclic-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.writeFileSync(Path.join(dir, 'def', 'cyclic.json'), JSON.stringify(def))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n')
  const build = await ApiDef.makeBuild({ folder })
  const step = { parse: true, guide: true, transformers: true, builders: false, generate: false }
  const bres = await build({ name: 'cyclic', def: 'cyclic.json' },
    { log: Pino({ level: 'silent' }), spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } } }, {})
  assert.strictEqual(bres.ok, true, String(bres.err?.message))

  return Object.fromEntries(Object.entries(bres.apimodel.main.kit.entity).map(([name, ent]: [string, any]) => {
    const fields: any[] = Object.values(ent.fields)
    return [name, {
      fields: Object.fromEntries(fields.map((field) => [field.n, field.t])),
      union: Object.fromEntries(fields.filter((field) => null != field.union)
        .map(({ n, union }) => [n, [union.count, union.branches, union.depth]])),
      sent: ent.op.update?.points[0].bf ?? [],
    }]
  }))
}


describe('cyclic-schema', () => {
  after(() => staged.forEach((dir) => Fs.rmSync(dir, { recursive: true, force: true })))

  test('has rows', () => assert.ok(0 < ROWS.length))

  for (const cells of ROWS) {
    const row = Object.fromEntries(HEAD.map((name, i) => [name, cells[i]]))
    for (const turned of [false, true]) {
      test(row.name + (turned ? ', the paths turned' : ''), async () => {
        const got = await modelOf(definition(JSON.parse(row.schemas), row.body, turned))
        assert.deepStrictEqual(got, JSON.parse(row.expected))
      })
    }
  }


  test('a definition as JSON names the place a reference goes back to', async () => {
    const schemas = { Thing: { type: 'object', properties: { id: { type: 'string' }, parent: { $ref: '#/components/schemas/Thing' } } } }
    const def = await parse('OpenAPI', JSON.stringify(definition(schemas, '', false)), { file: 'cyclic.json' })
    const thing = def.components.schemas.Thing
    assert.strictEqual(thing.properties.parent.properties, thing.properties)
    assert.deepStrictEqual(Object.keys(thing.properties.parent), ['type', 'x-ref'])
    assert.match(JSON.parse(JSON.stringify(thing)).properties.parent.properties, /^\[Circular \*paths\..*\.properties\]$/)
  })
})
