"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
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
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const GraphQL = __importStar(require("graphql"));
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const DEFS = Path.join(__dirname, '..', 'test', 'def');
const SHAPES = 'shapes-1.0.0-graphql-def.graphql';
const staged = [];
const modelled = new Map();
async function pointsOf(def) {
    if (!modelled.has(def)) {
        const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-graphql-documents-'));
        staged.push(dir);
        const folder = Path.join(dir, 'model');
        Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
        Fs.mkdirSync(Path.join(dir, 'def'));
        Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n');
        Fs.copyFileSync(Path.join(DEFS, def), Path.join(dir, 'def', def));
        const build = await apidef_1.ApiDef.makeBuild({ folder, endpoint: 'https://api.example.test/graphql' });
        const step = { parse: true, guide: true, transformers: true, builders: false, generate: false };
        const bres = await build({ name: 'documents', def }, {
            log: (0, util_1.Pino)({ level: 'info' }, { write: () => undefined }),
            spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } },
        }, {});
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        modelled.set(def, {
            schema: GraphQL.buildSchema(Fs.readFileSync(Path.join(DEFS, def), 'utf8')),
            points: Object.fromEntries(Object.values(bres.apimodel.main.kit.entity).flatMap((entity) => Object.values(entity.op ?? {}).flatMap((op) => op.points.map((point) => [point.gq.field, point])))),
        });
    }
    return modelled.get(def);
}
(0, node_test_1.describe)('graphql-documents', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    for (const def of [SHAPES, 'graphql-linearish-def.graphql', 'solar-1.0.0-graphql-def.graphql']) {
        (0, node_test_1.test)(def + ': its own schema accepts every document', async () => {
            const { schema, points } = await pointsOf(def);
            node_assert_1.default.ok(0 < Object.keys(points).length);
            for (const [field, point] of Object.entries(points)) {
                const refused = GraphQL.validate(schema, GraphQL.parse(point.gq.doc)).map((err) => err.message);
                node_assert_1.default.deepStrictEqual(refused, [], field + ': ' + point.gq.doc);
            }
        });
    }
    (0, node_test_1.test)('a default of the schema is the variable\'s own, as the schema writes it', async () => {
        const { schema, points } = await pointsOf(SHAPES);
        node_assert_1.default.match(points.login.gq.doc, /^query \w+\(\$email: String!, \$label: String! = "sign {2}in", \$provider: Provider! = GENERAL\) /);
        node_assert_1.default.match(points.orders.gq.doc, /\(\$first: Int = 20, \$range: Range = \{[^}]*to: 9 ?\}, \$states: \[Provider!\]! = \[GENERAL, WEB\], \$text: String\) /);
        const accepts = (field, given) => {
            const op = GraphQL.parse(points[field].gq.doc).definitions[0];
            const read = GraphQL.getVariableValues(schema, op.variableDefinitions, given);
            return (read.errors ?? []).map((err) => err.message);
        };
        node_assert_1.default.deepStrictEqual(accepts('login', { email: 'a@example.test' }), []);
        node_assert_1.default.deepStrictEqual(accepts('orders', {}), []);
        node_assert_1.default.deepStrictEqual(points.login.g.params.filter((arg) => arg.r).map((arg) => arg.n), ['email']);
        node_assert_1.default.deepStrictEqual(points.login.gq.vars[2], { name: 'provider', from: 'provider', gqltype: 'Provider!' });
    });
    (0, node_test_1.test)('a list of input objects is read from its own argument', async () => {
        const { points } = await pointsOf(SHAPES);
        const from = (field) => Object.fromEntries(points[field].gq.vars.map((v) => [v.name, v.from]));
        node_assert_1.default.deepStrictEqual(from('cartLinesAdd'), { cartId: 'cart_id', lines: 'lines' });
        node_assert_1.default.deepStrictEqual(from('cartAddressUpdate'), { address: '', cartId: 'cart_id' });
        node_assert_1.default.deepStrictEqual(from('cartCreate'), { input: '' });
    });
    (0, node_test_1.test)('a type with nothing to spread is asked for its name, a union for each id, a scalar for nothing', async () => {
        const { points } = await pointsOf(SHAPES);
        node_assert_1.default.match(points.locale.gq.doc, /\{ locale \{ __typename \} \}$/);
        node_assert_1.default.match(points.hits.gq.doc, /\{ nodes \{ __typename \.\.\. on Article \{ id \} \.\.\. on Page \{ id \} \} pageInfo /);
        node_assert_1.default.match(points.tags.gq.doc, /\{ nodes pageInfo \{ endCursor hasNextPage \} \} \}$/);
    });
});
//# sourceMappingURL=graphql-documents.test.js.map