/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import { test, describe } from 'node:test'
import assert from 'node:assert'

import { graphqlModel } from './graphql-model'


const DEF = 'inputs-1.0.0-graphql-def.graphql'

let made: Promise<any> | undefined


function ticket(): Promise<any> {
  return made = made ?? graphqlModel(DEF)
}


function pointOf(kit: any, field: string): any {
  return Object.values(kit.entity.ticket.op).flatMap((op: any) => op.points)
    .find((point: any) => field === point.o)
}


function argsOf(point: any): [string, string, boolean][] {
  return (point.g?.params ?? []).map((arg: any) => [arg.n, arg.t, arg.r])
}


describe('graphql-inputs', () => {

  test('a point names what the input object that is its request holds, and requires', async () => {
    const kit = await ticket()
    const said = (field: string) => {
      const { bf, br } = pointOf(kit, field)
      return { bf, br }
    }
    assert.deepStrictEqual(said('ticketCreate'), {
      bf: ['dueAt', 'labels', 'notes', 'parent', 'priority', 'size', 'source', 'teamId', 'title'],
      br: ['teamId', 'title'],
    })
    assert.deepStrictEqual(said('ticketMerge'), { bf: ['into', 'keepNotes'], br: ['into'] })
    assert.deepStrictEqual(said('ticketDelete'), { bf: ['reason', 'ticketId'], br: ['ticketId'] })
    assert.deepStrictEqual(said('ticketUpdate'), { bf: ['labels', 'title'], br: false },
      'the variable `id` takes the field of that name')
  })


  test('a point whose arguments are its whole request names no fields', async () => {
    const kit = await ticket()
    for (const field of ['ticket', 'tickets', 'ticketNotesAdd']) {
      const point = pointOf(kit, field)
      assert.ok(!('bf' in point) && !('br' in point), field)
    }
  })


  test('the entity has the fields that a create or an update sends', async () => {
    const { fields } = (await ticket()).entity.ticket
    assert.deepStrictEqual(Object.keys(fields), ['createdAt', 'dueAt', 'id', 'labels', 'notes', 'parent',
      'priority', 'scores', 'size', 'source', 'teamId', 'title'])

    assert.strictEqual(fields.teamId.t, '`$STRING`')
    assert.strictEqual(fields.teamId.r, false, 'no answer holds it')
    assert.deepStrictEqual(fields.teamId.op, { create: { req: true, type: '`$STRING`' } })
    assert.deepStrictEqual(fields.title.op, { update: { req: false, type: '`$STRING`' } })
    assert.deepStrictEqual(fields.size.op, { create: { req: false, type: '`$INTEGER`' } },
      'the schema fills one that has a default')
    assert.strictEqual(fields.source.de, true)
    assert.strictEqual(fields.parent.sh, 'The ticket it belongs to.')
  })


  test('what an action or a remove sends is no field of the entity', async () => {
    const { fields } = (await ticket()).entity.ticket
    for (const name of ['into', 'keepNotes', 'ids', 'noteList', 'reason', 'ticketId']) {
      assert.ok(!(name in fields), name)
    }
  })


  test('a value has the type the schema gives it', async () => {
    const { fields } = (await ticket()).entity.ticket
    const types = Object.fromEntries(Object.entries(fields).map(([name, field]: [string, any]) => [name, field.t]))
    assert.deepStrictEqual(types, {
      createdAt: '`$ANY`',
      dueAt: '`$ANY`',
      id: '`$STRING`',
      labels: '`$ARRAY`',
      notes: '`$ARRAY`',
      parent: '`$OBJECT`',
      priority: '`$STRING`',
      scores: '`$ARRAY`',
      size: '`$NUMBER`',
      source: '`$STRING`',
      teamId: '`$STRING`',
      title: '`$STRING`',
    })
  })


  test('an input object beside others is an argument, under the name its variable reads', async () => {
    const kit = await ticket()
    const list = pointOf(kit, 'tickets')
    assert.deepStrictEqual(argsOf(list), [
      ['after', '`$STRING`', false],
      ['filter', '`$OBJECT`', false],
      ['first', '`$INTEGER`', false],
      ['sort', '`$ARRAY`', false],
      ['sort_order', '`$STRING`', false],
      ['state', '`$ARRAY`', false],
    ])
    assert.strictEqual(list.q, undefined, 'an optional argument selects no point')

    const notes = pointOf(kit, 'ticketNotesAdd')
    assert.deepStrictEqual(argsOf(notes), [['noteList', '`$ARRAY`', true], ['ticket_id', '`$STRING`', true]])
    assert.deepStrictEqual(notes.q, { $action: 'notes_add', exist: ['noteList', 'ticket_id'] })

    for (const point of Object.values(kit.entity.ticket.op).flatMap((op: any) => op.points) as any[]) {
      assert.deepStrictEqual(
        point.gq.vars.map((v: any) => v.from).filter((from: string) => '' !== from).sort(),
        argsOf(point).map(([name]) => name), point.o)
    }
  })


  test('a guide renames such an argument, and its variable reads the new name', async () => {
    const kit = await graphqlModel(DEF,
      'guide: entity: ticket: field: tickets: rename: param: { filter: "where" }\n')
    const list = pointOf(kit, 'tickets')
    assert.deepStrictEqual(argsOf(list).map(([name]) => name),
      ['after', 'first', 'sort', 'sort_order', 'state', 'where'])
    assert.deepStrictEqual(list.gq.vars[0], { name: 'filter', from: 'where', gqltype: 'TicketFilter' })
  })


  test('a flow gives no optional argument, and none that only an action takes', async () => {
    const { step } = (await ticket()).flow.BasicTicketFlow
    assert.deepStrictEqual(step.map((s: any) => [s.o, s.m ?? {}, s.d ?? {}]), [
      ['create', {}, {}],
      ['list', {}, {}],
      ['update', {}, {}],
      ['load', { id: 'ticket01' }, {}],
      ['remove', {}, {}],
      ['list', {}, {}],
    ])
  })
})
