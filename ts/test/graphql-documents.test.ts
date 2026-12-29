/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import * as GraphQL from 'graphql'
import { Pino } from '@voxgig/util'

import { ApiDef } from '../dist/apidef'


const DEFS = Path.join(__dirname, '..', 'test', 'def')
const SHAPES = 'shapes-1.0.0-graphql-def.graphql'

const staged: string[] = []
const modelled = new Map<string, any>()


async function pointsOf(def: string): Promise<{ schema: GraphQL.GraphQLSchema, points: Record<string, any> }> {
  if (!modelled.has(def)) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-graphql-documents-'))
    staged.push(dir)
    const folder = Path.join(dir, 'model')
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
    Fs.mkdirSync(Path.join(dir, 'def'))
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
      '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n')
    Fs.copyFileSync(Path.join(DEFS, def), Path.join(dir, 'def', def))

    const build = await ApiDef.makeBuild({ folder, endpoint: 'https://api.example.test/graphql' })
    const step = { parse: true, guide: true, transformers: true, builders: false, generate: false }
    const bres = await build({ name: 'documents', def }, {
      log: Pino({ level: 'info' }, { write: () => undefined }),
      spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } },
    }, {})
    assert.strictEqual(bres.ok, true, String(bres.err?.message))

    modelled.set(def, {
      schema: GraphQL.buildSchema(Fs.readFileSync(Path.join(DEFS, def), 'utf8')),
      points: Object.fromEntries(Object.values(bres.apimodel.main.kit.entity).flatMap((entity: any) =>
        Object.values(entity.op ?? {}).flatMap((op: any) =>
          op.points.map((point: any) => [point.gq.field, point])))),
    })
  }
  return modelled.get(def)
}


describe('graphql-documents', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  for (const def of [SHAPES, 'graphql-linearish-def.graphql', 'solar-1.0.0-graphql-def.graphql']) {
    test(def + ': its own schema accepts every document', async () => {
      const { schema, points } = await pointsOf(def)
      assert.ok(0 < Object.keys(points).length)
      for (const [field, point] of Object.entries(points)) {
        const refused = GraphQL.validate(schema, GraphQL.parse(point.gq.doc)).map((err) => err.message)
        assert.deepStrictEqual(refused, [], field + ': ' + point.gq.doc)
      }
    })
  }

  test('a default of the schema is the variable\'s own, as the schema writes it', async () => {
    const { schema, points } = await pointsOf(SHAPES)
    assert.match(points.login.gq.doc,
      /^query \w+\(\$email: String!, \$label: String! = "sign {2}in", \$provider: Provider! = GENERAL\) /)
    assert.match(points.orders.gq.doc, /\(\$first: Int = 20, \$range: Range = \{[^}]*to: 9 ?\}, \$states: \[Provider!\]! = \[GENERAL, WEB\], \$text: String\) /)

    const accepts = (field: string, given: Record<string, any>) => {
      const op: any = GraphQL.parse(points[field].gq.doc).definitions[0]
      const read: any = GraphQL.getVariableValues(schema, op.variableDefinitions, given)
      return (read.errors ?? []).map((err: any) => err.message)
    }
    assert.deepStrictEqual(accepts('login', { email: 'a@example.test' }), [])
    assert.deepStrictEqual(accepts('orders', {}), [])
    assert.deepStrictEqual(points.login.g.params.filter((arg: any) => arg.r).map((arg: any) => arg.n), ['email'])
    assert.deepStrictEqual(points.login.gq.vars[2],
      { name: 'provider', from: 'provider', gqltype: 'Provider!' })
  })

  test('a list of input objects is read from its own argument', async () => {
    const { points } = await pointsOf(SHAPES)
    const from = (field: string) =>
      Object.fromEntries(points[field].gq.vars.map((v: any) => [v.name, v.from]))
    assert.deepStrictEqual(from('cartLinesAdd'), { cartId: 'cart_id', lines: 'lines' })
    assert.deepStrictEqual(from('cartAddressUpdate'), { address: '', cartId: 'cart_id' })
    assert.deepStrictEqual(from('cartCreate'), { input: '' })
  })

  test('a type with nothing to spread is asked for its name, a union for each id, a scalar for nothing', async () => {
    const { points } = await pointsOf(SHAPES)
    assert.match(points.locale.gq.doc, /\{ locale \{ __typename \} \}$/)
    assert.match(points.hits.gq.doc,
      /\{ nodes \{ __typename \.\.\. on Article \{ id \} \.\.\. on Page \{ id \} \} pageInfo /)
    assert.match(points.tags.gq.doc, /\{ nodes pageInfo \{ endCursor hasNextPage \} \} \}$/)
  })
})
