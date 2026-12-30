"use strict";
/* Copyright (c) 2024-2026 Voxgig Ltd, MIT License */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = __importStar(require("node:fs"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const graphql01_1 = require("../dist/guide/graphql01");
const graphql_1 = require("../dist/transform/graphql");
const OUTPREFIX = 'graphql-linearish-';
const FOLDER = Path.join(__dirname, '..', 'test', 'graphql');
const ENDPOINT = 'https://api.example.test/graphql';
async function buildGraphql(step) {
    const build = await apidef_1.ApiDef.makeBuild({
        folder: FOLDER,
        outprefix: OUTPREFIX,
        debug: 'debug',
        kind: 'GraphQL',
        endpoint: ENDPOINT,
        auth: { scheme: 'apikey', prefix: '' },
    });
    return await build({ name: 'graphql', def: OUTPREFIX + 'def.graphql' }, {
        spec: {
            base: FOLDER,
            buildargs: {
                apidef: {
                    ctrl: {
                        step: {
                            parse: true,
                            guide: true,
                            transformers: true,
                            builders: true,
                            generate: true,
                            ...(step ?? {}),
                        },
                    },
                },
            },
        },
    }, {});
}
(0, node_test_1.describe)('graphql', () => {
    // Classification: shape drives the op, the entity/op split comes out of
    // the root-field names, and the command mutation folds onto update as an
    // action rather than being dropped or forced into CRUD.
    (0, node_test_1.test)('guide-graphql', async () => {
        const bres = await buildGraphql({
            transformers: false, builders: false, generate: false,
        });
        node_assert_1.default.equal(bres.ok, true);
        const gent = bres.guide.entity;
        node_assert_1.default.deepStrictEqual(Object.keys(gent).sort(), ['comment', 'issue', 'team']);
        const issue = gent.issue.field;
        node_assert_1.default.deepStrictEqual(Object.keys(issue).sort(), [
            'attachmentIssue', 'issue', 'issueArchive', 'issueCreate', 'issueDelete', 'issueSearch',
            'issueUpdate', 'issues',
        ]);
        node_assert_1.default.equal(issue.issue.op.load.optype, 'query');
        node_assert_1.default.equal(issue.issues.op.list.optype, 'query');
        node_assert_1.default.equal(issue.issueCreate.op.create.optype, 'mutation');
        node_assert_1.default.equal(issue.issueUpdate.op.update.optype, 'mutation');
        node_assert_1.default.equal(issue.issueDelete.op.remove.optype, 'mutation');
        node_assert_1.default.deepStrictEqual(Object.keys(issue.issueArchive.action), ['archive']);
        node_assert_1.default.equal(issue.issueArchive.op.update.optype, 'mutation');
        node_assert_1.default.deepStrictEqual(Object.keys(gent.team.field).sort(), ['team', 'teams']);
        node_assert_1.default.deepStrictEqual(Object.keys(gent.comment.field).sort(), ['commentCreate', 'commentDelete']);
        node_assert_1.default.equal(bres.guide.metrics.count.entity, 3);
        node_assert_1.default.equal(bres.guide.metrics.count.path, 0);
        node_assert_1.default.ok(0 < bres.guide.metrics.count.field);
    });
    (0, node_test_1.test)('fields-graphql', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const issue = bres.apimodel.main.kit.entity.issue;
        const names = Object.keys(issue.fields);
        node_assert_1.default.deepStrictEqual(names, [
            'archivedAt', 'createdAt', 'id', 'identifier', 'priority',
            'team', 'teamId', 'title',
        ]);
        node_assert_1.default.ok(!names.includes('legacy_code'));
        node_assert_1.default.ok(!names.includes('icon'));
        node_assert_1.default.deepStrictEqual(issue.id, { field: 'id', name: 'id' });
    });
    // Wire data: the document is complete and single-line, and the response
    // unwrap path rides the existing transform.res mechanism.
    (0, node_test_1.test)('points-graphql', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const ops = bres.apimodel.main.kit.entity.issue.op;
        const load = ops.load.points[0];
        node_assert_1.default.equal(load.k, 'graphql');
        node_assert_1.default.equal(load.m, 'POST');
        node_assert_1.default.deepStrictEqual(load.s, undefined);
        node_assert_1.default.equal(load.gq.optype, 'query');
        node_assert_1.default.equal(load.gq.field, 'issue');
        node_assert_1.default.equal(load.gq.doc, 'query IssueLoad($id: String!) { issue(id: $id) { ...IssueFields } }' +
            ' fragment IssueFields on Issue' +
            ' { archivedAt createdAt id identifier priority team { id } title }');
        node_assert_1.default.equal(load.t.res, '`body.data.issue`');
        node_assert_1.default.deepStrictEqual(load.gq.vars, [
            { name: 'id', from: 'id', gqltype: 'String!' },
        ]);
        node_assert_1.default.ok(!load.gq.doc.includes('\n'));
        const list = ops.list.points[0];
        node_assert_1.default.equal(list.t.res, '`body.data.issues.nodes`');
        node_assert_1.default.deepStrictEqual(list.gq.page, {
            style: 'relay',
            nodes: 'nodes',
            cursor: 'pageInfo.endCursor',
            more: 'pageInfo.hasNextPage',
        });
        node_assert_1.default.ok(list.gq.doc.includes('pageInfo { endCursor hasNextPage }'));
        // `exist` names values that must be present for a point to be selected.
        // Relay's optional first/after must NOT appear, or list() would demand
        // every pagination argument before it could be chosen.
        node_assert_1.default.deepStrictEqual(list.q?.exist, undefined);
        // A query's sole input object is a filter, read from its own name.
        node_assert_1.default.deepStrictEqual(list.gq.vars, [
            { name: 'filter', from: 'filter', gqltype: 'IssueFilter' },
            { name: 'first', from: 'first', gqltype: 'Int' },
            { name: 'after', from: 'after', gqltype: 'String' },
        ]);
        const create = ops.create.points[0];
        node_assert_1.default.equal(create.gq.optype, 'mutation');
        node_assert_1.default.equal(create.t.res, '`body.data.issueCreate.issue`');
        node_assert_1.default.deepStrictEqual(create.gq.vars, [
            { name: 'input', from: '', gqltype: 'IssueCreateInput!' },
        ]);
        // The command mutation is a second point on update, selected at runtime
        // by $action (the mechanism REST action paths already use).
        const updatePoints = ops.update.points;
        node_assert_1.default.equal(updatePoints.length, 2);
        const archive = updatePoints.find((p) => 'archive' === p.q?.$action);
        node_assert_1.default.ok(null != archive, 'archive action point');
        node_assert_1.default.equal(archive.gq.field, 'issueArchive');
        node_assert_1.default.equal(archive.t.res, '`body.data.issueArchive.issue`');
    });
    (0, node_test_1.test)('a field that shares a selector takes an action, and its document that name', async () => {
        const bres = await buildGraphql({ generate: false });
        const points = (op) => bres.apimodel.main.kit.entity.issue.op[op].points
            .map((point) => [point.o, point.q?.$action, point.gq.doc.match(/^\w+ (\w+)/)[1]]);
        node_assert_1.default.deepStrictEqual(points('list'), [['issues', undefined, 'IssueList'], ['issueSearch', 'search', 'IssueListSearch']]);
        node_assert_1.default.deepStrictEqual(points('load'), [['issue', undefined, 'IssueLoad'], ['attachmentIssue', 'attachment', 'IssueLoadAttachment']]);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note)
            .filter((note) => /same selector/.test(note)), []);
    });
    // A GraphQL schema declares no auth and no server URL; both come from
    // build options, and the no-auth signal must NOT be emitted just because
    // the schema is silent (that would suppress all generated auth code).
    (0, node_test_1.test)('info-graphql', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const info = bres.apimodel.main.kit.info;
        node_assert_1.default.equal(info.servers[0].url, ENDPOINT);
        node_assert_1.default.notEqual(info.auth, false);
        node_assert_1.default.deepStrictEqual(info.requirement, [['apikey']]);
        node_assert_1.default.equal(info.scheme.apikey.prefix, '');
        node_assert_1.default.equal(info.scheme.apikey.name, 'Authorization');
    });
    // A schema cannot say which field needs a credential, so every point and
    // every root field, `version` included, counts as unspecified.
    (0, node_test_1.test)('credential-graphql', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const kit = bres.apimodel.main.kit;
        const crs = Object.values(kit.entity).flatMap((entity) => Object.values(entity.op).flatMap((op) => op.points.map((point) => point.cr)));
        node_assert_1.default.ok(0 < crs.length);
        node_assert_1.default.deepStrictEqual([...new Set(crs)], ['unspecified']);
        node_assert_1.default.deepStrictEqual(kit.info.credential, { required: 0, optional: 0, none: 0, unspecified: 13 });
    });
    // THE SCHEMA GATE: unify the emitted model through the canonical apidef
    // schema. Any point shape the schema rejects fails here.
    (0, node_test_1.test)('unify-graphql', async () => {
        const bres = await buildGraphql();
        node_assert_1.default.equal(bres.ok, true);
        const modelpath = Path.join(FOLDER, 'graphql.aontu');
        const src = Fs.readFileSync(modelpath, 'utf8');
        const errs = [];
        const out = new aontu_1.Aontu().generate(src, { path: modelpath, errs });
        node_assert_1.default.deepStrictEqual(errs.map((e) => String(e).split('\n')[0]), [], 'emitted GraphQL model must unify against model/apidef.aontu');
        const point = out.main.kit.entity.issue.op.load.points[0];
        node_assert_1.default.equal(point.k, 'graphql');
        node_assert_1.default.equal(point.m, 'POST');
        node_assert_1.default.deepStrictEqual(point.s, []);
        node_assert_1.default.ok(point.gq.doc.startsWith('query IssueLoad'));
    });
});
// Linear's shapes: each variable is read from the request field the caller
// sets, named as the args step names the point's parameters.
(0, node_test_1.describe)('graphql-vars', () => {
    const types = {
        IssueUpdateInput: { name: 'IssueUpdateInput', kind: 'INPUT_OBJECT', fields: {} },
        TeamFilter: { name: 'TeamFilter', kind: 'INPUT_OBJECT', fields: {} },
        IssueFilter: { name: 'IssueFilter', kind: 'INPUT_OBJECT', fields: {} },
        IssueSort: { name: 'IssueSort', kind: 'INPUT_OBJECT', fields: {} },
    };
    const arg = (name, type, gqltype) => ({ name, type, gqltype });
    const vars = (args, optype, renames) => (0, graphql_1.buildVars)({ args }, { types }, optype, renames);
    (0, node_test_1.test)('issueUpdate: the mutation input object is the request', () => {
        node_assert_1.default.deepStrictEqual(vars([
            arg('id', 'String', 'String!'),
            arg('input', 'IssueUpdateInput', 'IssueUpdateInput!'),
        ], 'mutation'), [
            { name: 'id', from: 'id', gqltype: 'String!' },
            { name: 'input', from: '', gqltype: 'IssueUpdateInput!' },
        ]);
    });
    (0, node_test_1.test)('issueAddLabel: a renamed argument is read by its parameter name', () => {
        node_assert_1.default.deepStrictEqual(vars([
            arg('id', 'String', 'String!'),
            arg('labelId', 'String', 'String!'),
        ], 'mutation'), [
            { name: 'id', from: 'id', gqltype: 'String!' },
            { name: 'labelId', from: 'label_id', gqltype: 'String!' },
        ]);
    });
    (0, node_test_1.test)('a guide rename names the parameter a variable is read from', () => {
        node_assert_1.default.deepStrictEqual(vars([
            arg('labelId', 'String', 'String!'),
        ], 'mutation', { labelId: 'tag' }), [
            { name: 'labelId', from: 'tag', gqltype: 'String!' },
        ]);
    });
    (0, node_test_1.test)('teams: a query filter is read from its own name', () => {
        node_assert_1.default.deepStrictEqual(vars([
            arg('filter', 'TeamFilter', 'TeamFilter'),
            arg('first', 'Int', 'Int'),
            arg('includeArchived', 'Boolean', 'Boolean'),
        ], 'query'), [
            { name: 'filter', from: 'filter', gqltype: 'TeamFilter' },
            { name: 'first', from: 'first', gqltype: 'Int' },
            { name: 'includeArchived', from: 'include_archived', gqltype: 'Boolean' },
        ]);
    });
    (0, node_test_1.test)('several input objects are each read from their own name', () => {
        node_assert_1.default.deepStrictEqual(vars([
            arg('filter', 'IssueFilter', 'IssueFilter'),
            arg('sort', 'IssueSort', '[IssueSort!]'),
        ], 'mutation'), [
            { name: 'filter', from: 'filter', gqltype: 'IssueFilter' },
            { name: 'sort', from: 'sort', gqltype: '[IssueSort!]' },
        ]);
    });
});
(0, node_test_1.describe)('graphql-retshape', () => {
    // An edges-only Relay connection: the entity is the edge's NODE type.
    // Taking the edge wrapper would spread a fragment declared on IssueEdge
    // inside `edges { node { ... } }` — a validation error — and unwrap the
    // response to edge wrappers instead of entities.
    (0, node_test_1.test)('edges-only-follows-node', () => {
        const types = {
            IssueConnection: {
                name: 'IssueConnection', kind: 'OBJECT', fields: {
                    edges: { name: 'edges', type: 'IssueEdge', list: true, args: [], deprecated: false },
                    pageInfo: { name: 'pageInfo', type: 'PageInfo', list: false, args: [], deprecated: false },
                },
            },
            IssueEdge: {
                name: 'IssueEdge', kind: 'OBJECT', fields: {
                    node: { name: 'node', type: 'Issue', list: false, args: [], deprecated: false },
                },
            },
            Issue: {
                name: 'Issue', kind: 'OBJECT', fields: {
                    id: { name: 'id', type: 'ID', list: false, args: [], deprecated: false },
                },
            },
            PageInfo: { name: 'PageInfo', kind: 'OBJECT', fields: {} },
        };
        node_assert_1.default.deepStrictEqual((0, graphql01_1.deriveRetShape)({ name: 'issues', type: 'IssueConnection', list: false, args: [], deprecated: false }, types), { kind: 'connection', entity: 'Issue', nodes: 'edges' });
    });
    // The `errors: [UserError!]!` convention must not win on sort order and
    // become the payload's "entity" — that would unwrap errors, not the record.
    (0, node_test_1.test)('payload-prefers-entity-over-errors', () => {
        const types = {
            IssuePayload: {
                name: 'IssuePayload', kind: 'OBJECT', fields: {
                    errors: { name: 'errors', type: 'UserError', list: true, args: [], deprecated: false },
                    issue: { name: 'issue', type: 'Issue', list: false, args: [], deprecated: false },
                },
            },
            UserError: { name: 'UserError', kind: 'OBJECT', fields: {} },
            Issue: {
                name: 'Issue', kind: 'OBJECT', fields: {
                    id: { name: 'id', type: 'ID', list: false, args: [], deprecated: false },
                },
            },
        };
        node_assert_1.default.deepStrictEqual((0, graphql01_1.deriveRetShape)({ name: 'issueCreate', type: 'IssuePayload', list: false, args: [], deprecated: false }, types), { kind: 'payload', entity: 'Issue', unwrap: 'issue' });
    });
});
(0, node_test_1.describe)('graphql-entity-name', () => {
    (0, node_test_1.test)('leading-digit-guarded', () => {
        node_assert_1.default.equal((0, graphql01_1.entityName)('_3DSSessions'), 'n3_ds_session');
        node_assert_1.default.equal((0, graphql01_1.entityName)('_3dsSession'), 'n3ds_session');
        node_assert_1.default.equal((0, graphql01_1.entityName)('3DSSession'), 'n3_ds_session');
        node_assert_1.default.equal((0, graphql01_1.entityName)('_2FAToken'), 'n2_fa_token');
    });
    (0, node_test_1.test)('ordinary-names-unchanged', () => {
        node_assert_1.default.equal((0, graphql01_1.entityName)('Issue'), 'issue');
        node_assert_1.default.equal((0, graphql01_1.entityName)('WorkflowStates'), 'workflow_state');
        node_assert_1.default.equal((0, graphql01_1.entityName)('__Type'), 'type');
        node_assert_1.default.equal((0, graphql01_1.entityName)('_v2Users'), 'v2_user');
    });
    (0, node_test_1.test)('guard-induced-collision-is-split', () => {
        const entities = {};
        const a = (0, graphql01_1.resolveEntityName)('N3DSSession', entities);
        node_assert_1.default.equal(a, 'n3_ds_session');
        entities[a] = { name: a, orig: 'N3DSSession' };
        const b = (0, graphql01_1.resolveEntityName)('_3DSSessions', entities);
        node_assert_1.default.equal(b, 'n3_ds_session2');
    });
    (0, node_test_1.test)('guard-induced-collision-is-split-either-order', () => {
        const entities = {};
        const a = (0, graphql01_1.resolveEntityName)('_3DSSessions', entities);
        node_assert_1.default.equal(a, 'n3_ds_session');
        entities[a] = { name: a, orig: '_3DSSessions' };
        const b = (0, graphql01_1.resolveEntityName)('N3DSSession', entities);
        node_assert_1.default.equal(b, 'n3_ds_session2');
    });
    // The scope is exactly the collisions the guard creates. A collision that
    // predates it is canonicalization doing its job — singular and plural
    // spellings of one thing — and must still merge, guarded or not.
    (0, node_test_1.test)('canonical-merges-are-untouched', () => {
        const entities = {};
        entities.issue = { name: 'issue', orig: 'Issue' };
        node_assert_1.default.equal((0, graphql01_1.resolveEntityName)('Issues', entities), 'issue');
        entities.n3_ds_session = { name: 'n3_ds_session', orig: '_3DSSessions' };
        node_assert_1.default.equal((0, graphql01_1.resolveEntityName)('_3DSSession', entities), 'n3_ds_session');
    });
    // The same type reached from several root fields (query + mutation) is one
    // entity, so its ops merge instead of minting a phantom second entry.
    (0, node_test_1.test)('same-type-reuses-its-own-entry', () => {
        const entities = {
            n3_ds_session: { name: 'n3_ds_session', orig: '_3DSSessions' },
            n3_ds_session2: { name: 'n3_ds_session2', orig: 'N3DSSession' },
        };
        node_assert_1.default.equal((0, graphql01_1.resolveEntityName)('N3DSSession', entities), 'n3_ds_session2');
        node_assert_1.default.equal((0, graphql01_1.resolveEntityName)('_3DSSessions', entities), 'n3_ds_session');
    });
});
// A payload that names no entity (Linear's DeletePayload: entityId, success)
// is admitted by classification via the field name — so the renderer must
// select the payload's OWN fields. Spreading an entity fragment, or the
// default { id }, produces a document the server rejects outright, which
// would break every recovered remove op at runtime rather than at build.
(0, node_test_1.describe)('graphql-entityless-payload', () => {
    (0, node_test_1.test)('remove-selects-payload-fields', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const remove = bres.apimodel.main.kit.entity.comment.op.remove;
        node_assert_1.default.ok(null != remove, 'comment gains remove from commentDelete');
        const point = remove.points[0];
        node_assert_1.default.equal(point.gq.doc, 'mutation CommentRemove($id: String!)' +
            ' { commentDelete(id: $id) { entityId success } }');
        node_assert_1.default.ok(!point.gq.doc.includes('fragment'));
        node_assert_1.default.ok(!point.gq.doc.includes('{ id }'));
        node_assert_1.default.equal(point.t.res, '`body.data.commentDelete`');
    });
});
//# sourceMappingURL=graphql.test.js.map