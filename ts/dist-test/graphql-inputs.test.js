"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const graphql_model_1 = require("./graphql-model");
const DEF = 'inputs-1.0.0-graphql-def.graphql';
let made;
function ticket() {
    return made = made ?? (0, graphql_model_1.graphqlModel)(DEF);
}
function pointOf(kit, field) {
    return Object.values(kit.entity.ticket.op).flatMap((op) => op.points)
        .find((point) => field === point.o);
}
function argsOf(point) {
    return (point.g?.params ?? []).map((arg) => [arg.n, arg.t, arg.r]);
}
(0, node_test_1.describe)('graphql-inputs', () => {
    (0, node_test_1.test)('a point names what the input object that is its request holds, and requires', async () => {
        const kit = await ticket();
        const said = (field) => {
            const { bf, br } = pointOf(kit, field);
            return { bf, br };
        };
        node_assert_1.default.deepStrictEqual(said('ticketCreate'), {
            bf: ['dueAt', 'labels', 'notes', 'parent', 'priority', 'size', 'source', 'teamId', 'title'],
            br: ['teamId', 'title'],
        });
        node_assert_1.default.deepStrictEqual(said('ticketMerge'), { bf: ['into', 'keepNotes'], br: ['into'] });
        node_assert_1.default.deepStrictEqual(said('ticketDelete'), { bf: ['reason', 'ticketId'], br: ['ticketId'] });
        node_assert_1.default.deepStrictEqual(said('ticketUpdate'), { bf: ['labels', 'title'], br: false }, 'the variable `id` takes the field of that name');
    });
    (0, node_test_1.test)('a point whose arguments are its whole request names no fields', async () => {
        const kit = await ticket();
        for (const field of ['ticket', 'tickets', 'ticketNotesAdd']) {
            const point = pointOf(kit, field);
            node_assert_1.default.ok(!('bf' in point) && !('br' in point), field);
        }
    });
    (0, node_test_1.test)('the entity has the fields that a create or an update sends', async () => {
        const { fields } = (await ticket()).entity.ticket;
        node_assert_1.default.deepStrictEqual(Object.keys(fields), ['createdAt', 'dueAt', 'id', 'labels', 'notes', 'parent',
            'priority', 'scores', 'size', 'source', 'teamId', 'title']);
        node_assert_1.default.strictEqual(fields.teamId.t, '`$STRING`');
        node_assert_1.default.strictEqual(fields.teamId.r, false, 'no answer holds it');
        node_assert_1.default.deepStrictEqual(fields.teamId.op, { create: { req: true, type: '`$STRING`' } });
        node_assert_1.default.deepStrictEqual(fields.title.op, { update: { req: false, type: '`$STRING`' } });
        node_assert_1.default.deepStrictEqual(fields.size.op, { create: { req: false, type: '`$INTEGER`' } }, 'the schema fills one that has a default');
        node_assert_1.default.strictEqual(fields.source.de, true);
        node_assert_1.default.strictEqual(fields.parent.sh, 'The ticket it belongs to.');
    });
    (0, node_test_1.test)('what an action or a remove sends is no field of the entity', async () => {
        const { fields } = (await ticket()).entity.ticket;
        for (const name of ['into', 'keepNotes', 'ids', 'noteList', 'reason', 'ticketId']) {
            node_assert_1.default.ok(!(name in fields), name);
        }
    });
    (0, node_test_1.test)('a value has the type the schema gives it', async () => {
        const { fields } = (await ticket()).entity.ticket;
        const types = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.t]));
        node_assert_1.default.deepStrictEqual(types, {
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
        });
    });
    (0, node_test_1.test)('an input object beside others is an argument, under the name its variable reads', async () => {
        const kit = await ticket();
        const list = pointOf(kit, 'tickets');
        node_assert_1.default.deepStrictEqual(argsOf(list), [
            ['after', '`$STRING`', false],
            ['filter', '`$OBJECT`', false],
            ['first', '`$INTEGER`', false],
            ['sort', '`$ARRAY`', false],
            ['sort_order', '`$STRING`', false],
            ['state', '`$ARRAY`', false],
        ]);
        node_assert_1.default.strictEqual(list.q, undefined, 'an optional argument selects no point');
        const notes = pointOf(kit, 'ticketNotesAdd');
        node_assert_1.default.deepStrictEqual(argsOf(notes), [['noteList', '`$ARRAY`', true], ['ticket_id', '`$STRING`', true]]);
        node_assert_1.default.deepStrictEqual(notes.q, { $action: 'notes_add', exist: ['noteList', 'ticket_id'] });
        for (const point of Object.values(kit.entity.ticket.op).flatMap((op) => op.points)) {
            node_assert_1.default.deepStrictEqual(point.gq.vars.map((v) => v.from).filter((from) => '' !== from).sort(), argsOf(point).map(([name]) => name), point.o);
        }
    });
    (0, node_test_1.test)('a guide renames such an argument, and its variable reads the new name', async () => {
        const kit = await (0, graphql_model_1.graphqlModel)(DEF, 'guide: entity: ticket: field: tickets: rename: param: { filter: "where" }\n');
        const list = pointOf(kit, 'tickets');
        node_assert_1.default.deepStrictEqual(argsOf(list).map(([name]) => name), ['after', 'first', 'sort', 'sort_order', 'state', 'where']);
        node_assert_1.default.deepStrictEqual(list.gq.vars[0], { name: 'filter', from: 'where', gqltype: 'TicketFilter' });
    });
    (0, node_test_1.test)('a flow gives no optional argument, and none that only an action takes', async () => {
        const { step } = (await ticket()).flow.BasicTicketFlow;
        node_assert_1.default.deepStrictEqual(step.map((s) => [s.o, s.m ?? {}, s.d ?? {}]), [
            ['create', {}, {}],
            ['list', {}, {}],
            ['update', {}, {}],
            ['load', { id: 'ticket01' }, {}],
            ['remove', {}, {}],
            ['list', {}, {}],
        ]);
    });
});
//# sourceMappingURL=graphql-inputs.test.js.map