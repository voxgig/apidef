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
// Schemas that refer to each other in a circle, or are composed of themselves.
// Each row of test/cyclic-schema.tsv is a whole definition's model, which
// go/cyclic_test.go builds too.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const parse_1 = require("../dist/parse");
const [HEAD, ...ROWS] = Fs.readFileSync(Path.join(__dirname, '..', '..', 'test', 'cyclic-schema.tsv'), 'utf8')
    .split(/\r?\n/).filter((line) => '' !== line).map((line) => line.split('\t'));
const staged = [];
function definition(schemas, body, turned) {
    const ref = (name) => ({ $ref: '#/components/schemas/' + name });
    const json = (schema) => ({ content: { 'application/json': { schema } } });
    const answer = (schema) => ({ responses: { 200: { description: 'ok', ...json(schema) } } });
    const one = { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] };
    const paths = Object.keys(schemas).filter((name) => ['Thing', 'Part'].includes(name)).flatMap((name) => {
        const requestBody = json(ref('' === body ? name : body));
        const path = '/' + name.toLowerCase() + 's';
        return [
            [path, { get: answer({ type: 'array', items: ref(name) }), post: { requestBody, ...answer(ref(name)) } }],
            [path + '/{id}', { get: { ...one, ...answer(ref(name)) }, put: { ...one, requestBody, ...answer(ref(name)) } }],
        ];
    });
    return {
        openapi: '3.0.0', info: { title: 'cyclic', version: '1.0.0' }, servers: [{ url: 'https://example.com' }],
        paths: Object.fromEntries(turned ? paths.reverse() : paths), components: { schemas },
    };
}
async function modelOf(def) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-cyclic-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.writeFileSync(Path.join(dir, 'def', 'cyclic.json'), JSON.stringify(def));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n');
    const build = await apidef_1.ApiDef.makeBuild({ folder });
    const step = { parse: true, guide: true, transformers: true, builders: false, generate: false };
    const bres = await build({ name: 'cyclic', def: 'cyclic.json' }, { log: (0, util_1.Pino)({ level: 'silent' }), spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } } }, {});
    node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
    return Object.fromEntries(Object.entries(bres.apimodel.main.kit.entity).map(([name, ent]) => {
        const fields = Object.values(ent.fields);
        return [name, {
                fields: Object.fromEntries(fields.map((field) => [field.n, field.t])),
                union: Object.fromEntries(fields.filter((field) => null != field.union)
                    .map(({ n, union }) => [n, [union.count, union.branches, union.depth]])),
                sent: ent.op.update?.points[0].bf ?? [],
            }];
    }));
}
(0, node_test_1.describe)('cyclic-schema', () => {
    (0, node_test_1.after)(() => staged.forEach((dir) => Fs.rmSync(dir, { recursive: true, force: true })));
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < ROWS.length));
    for (const cells of ROWS) {
        const row = Object.fromEntries(HEAD.map((name, i) => [name, cells[i]]));
        for (const turned of [false, true]) {
            (0, node_test_1.test)(row.name + (turned ? ', the paths turned' : ''), async () => {
                const got = await modelOf(definition(JSON.parse(row.schemas), row.body, turned));
                node_assert_1.default.deepStrictEqual(got, JSON.parse(row.expected));
            });
        }
    }
    (0, node_test_1.test)('a definition as JSON names the place a reference goes back to', async () => {
        const schemas = { Thing: { type: 'object', properties: { id: { type: 'string' }, parent: { $ref: '#/components/schemas/Thing' } } } };
        const def = await (0, parse_1.parse)('OpenAPI', JSON.stringify(definition(schemas, '', false)), { file: 'cyclic.json' });
        const thing = def.components.schemas.Thing;
        node_assert_1.default.strictEqual(thing.properties.parent.properties, thing.properties);
        node_assert_1.default.deepStrictEqual(Object.keys(thing.properties.parent), ['type', 'x-ref']);
        node_assert_1.default.match(JSON.parse(JSON.stringify(thing)).properties.parent.properties, /^\[Circular \*paths\..*\.properties\]$/);
    });
});
//# sourceMappingURL=cyclic.test.js.map