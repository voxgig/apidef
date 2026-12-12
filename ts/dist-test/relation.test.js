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
const pino_1 = __importDefault(require("pino"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const entity_1 = require("../dist/builder/entity/entity");
// The Go port runs the same cases in go/relation_test.go.
const PREFIX = 'desk-';
const DEF = PREFIX + 'def.json';
const CASES = JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'test', 'relation-cases.json'), 'utf8'));
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const AREA_FILE = 'area/' + PREFIX + 'area.aontu';
const INDEX_FILE = 'entity/' + PREFIX + 'entity-index.aontu';
const staged = [];
// Laid out as a consumer project, with the package installed beside the model.
function stage(guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-relation-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.writeFileSync(Path.join(dir, 'def', DEF), JSON.stringify(CASES.def));
    const installed = Path.join(dir, 'node_modules', '@voxgig', 'apidef', 'model');
    Fs.mkdirSync(installed, { recursive: true });
    Fs.copyFileSync(Path.join(__dirname, '..', 'model', 'guide.aontu'), Path.join(installed, 'guide.aontu'));
    writeGuide(folder, guide);
    return folder;
}
function writeGuide(folder, guide) {
    Fs.writeFileSync(Path.join(folder, 'guide', PREFIX + 'guide.aontu'), [
        '@"@voxgig/apidef/model/guide.aontu"',
        '@"./' + PREFIX + 'base-guide.aontu"',
        '',
        'guide: {}',
        ...guide,
        '',
    ].join('\n'));
}
async function run(folder, write) {
    const apidef = (0, apidef_1.ApiDef)({ folder, outprefix: PREFIX, pino: (0, pino_1.default)({ level: 'silent' }) });
    return apidef.generate({
        model: { name: 'desk', def: DEF },
        build: { spec: { base: folder } },
        ctrl: { step: { parse: true, guide: true, transformers: true, builders: write, generate: write } },
    });
}
function read(folder, file) {
    return Fs.readFileSync(Path.join(folder, file), 'utf8');
}
// The entity index as a project's model file includes it.
function unified(folder) {
    const index = Path.join(folder, INDEX_FILE);
    return new aontu_1.Aontu().generate(SCHEMA + '\n' + Fs.readFileSync(index, 'utf8'), { path: index });
}
(0, node_test_1.describe)('relation', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    for (const row of CASES.cases) {
        (0, node_test_1.test)(row.name, async () => {
            const res = await run(stage(row.guide), false);
            node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
            const kit = res.apimodel.main.kit;
            const relations = Object.fromEntries(Object.entries(kit.entity)
                .filter(([_name, entity]) => null != entity.relations)
                .map(([name, entity]) => [name, entity.relations]));
            node_assert_1.default.deepStrictEqual(relations, row.relations);
            node_assert_1.default.deepStrictEqual(kit.area ?? {}, row.area);
            node_assert_1.default.deepStrictEqual(res.ctx.warn.history.map((entry) => entry.note), row.warnings);
        });
    }
    (0, node_test_1.test)('area-file-written-and-collected', async () => {
        const folder = stage([]);
        const first = await run(folder, true);
        node_assert_1.default.strictEqual(first.ok, true, String(first.err?.message));
        node_assert_1.default.strictEqual(read(folder, AREA_FILE), '# Areas\n\nmain: kit: area: {\n  issuing: { segment: "issuing" }\n}\n');
        node_assert_1.default.strictEqual(read(folder, INDEX_FILE).split('\n').pop(), '@"../area/' + PREFIX + 'area.aontu"');
        node_assert_1.default.ok(read(folder, 'entity/' + PREFIX + 'card.aontu').includes([
            '',
            '  relations: {',
            '    ancestors: [',
            '      [{ kind: "field", via: "cardholder_id", entity: path("$.main.kit.entity.cardholder") }]',
            '    ]',
            '    area: path("$.main.kit.area.issuing")',
            '  }',
            '',
        ].join('\n')));
        const model = unified(folder);
        node_assert_1.default.deepStrictEqual(model.main.kit.area, { issuing: { name: 'issuing', segment: 'issuing' } });
        node_assert_1.default.deepStrictEqual(model.main.kit.entity.card.relations, {
            ancestors: [[{ kind: 'field', via: 'cardholder_id', entity: '$.main.kit.entity.cardholder' }]],
            area: '$.main.kit.area.issuing',
        });
        node_assert_1.default.deepStrictEqual(model.main.kit.entity.ticket.relations.ancestors, [
            [{ kind: 'query', via: 'agent_id', entity: '$.main.kit.entity.agent' }],
            [{ kind: 'body', via: 'queue_id', entity: '$.main.kit.entity.queue' }],
            [{ kind: 'field', via: 'tagGroupId', entity: '$.main.kit.entity.tag_group' }],
        ]);
        node_assert_1.default.deepStrictEqual(model.main.kit.entity.note.relations, { ancestors: [[{ kind: 'param', entity: '$.main.kit.entity.agent' }]] });
        node_assert_1.default.deepStrictEqual(model.main.kit.entity.cardholder.relations, { ancestors: [], area: '$.main.kit.area.issuing' });
        node_assert_1.default.deepStrictEqual(model.main.kit.entity.agent.relations, { ancestors: [] });
        const notes = 'area/' + PREFIX + 'notes.aontu';
        Fs.writeFileSync(Path.join(folder, notes), '# Notes on the areas\n');
        writeGuide(folder, ['guide: area: issuing: active: false']);
        const second = await run(folder, true);
        node_assert_1.default.strictEqual(second.ok, true, String(second.err?.message));
        node_assert_1.default.strictEqual(Fs.existsSync(Path.join(folder, AREA_FILE)), false);
        node_assert_1.default.strictEqual(Fs.existsSync(Path.join(folder, notes)), true);
        node_assert_1.default.strictEqual(read(folder, INDEX_FILE).split('\n').pop(), '@"./' + PREFIX + 'ticket.aontu"');
        const dropped = unified(folder);
        node_assert_1.default.deepStrictEqual(dropped.main.kit.area ?? {}, {});
        node_assert_1.default.deepStrictEqual(dropped.main.kit.entity.card.relations, {
            ancestors: [[{ kind: 'field', via: 'cardholder_id', entity: '$.main.kit.entity.cardholder' }]],
        });
    });
    (0, node_test_1.test)('area-source', () => {
        node_assert_1.default.strictEqual((0, entity_1.areaSource)(undefined), undefined);
        node_assert_1.default.strictEqual((0, entity_1.areaSource)({}), undefined);
        node_assert_1.default.strictEqual((0, entity_1.areaSource)({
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
        ].join('\n'));
    });
    (0, node_test_1.test)('area-gc', () => {
        const AREAS = '# Areas\n\nmain: kit: area: {\n  issuing: { segment: "issuing" }\n}\n';
        const model = (files) => {
            const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-relation-gc-'));
            staged.push(dir);
            Fs.mkdirSync(Path.join(dir, 'area'));
            for (const [name, content] of Object.entries(files)) {
                Fs.writeFileSync(Path.join(dir, 'area', name), content);
            }
            return dir;
        };
        const listing = (dir) => Fs.readdirSync(Path.join(dir, 'area')).sort();
        const issuing = { issuing: { name: 'issuing', segment: 'issuing' } };
        const kept = model({ 'solar-area.aontu': AREAS });
        node_assert_1.default.deepStrictEqual((0, apidef_1.gcAreaFiles)(Fs, null, kept, 'solar-', issuing), []);
        node_assert_1.default.deepStrictEqual(listing(kept), ['solar-area.aontu']);
        const stale = model({
            'solar-area.aontu': AREAS,
            'solar-notes.aontu': '# Notes on the areas\n',
            'lunar-area.aontu': AREAS,
        });
        node_assert_1.default.deepStrictEqual((0, apidef_1.gcAreaFiles)(Fs, null, stale, 'solar-', {}), ['solar-area.aontu']);
        node_assert_1.default.deepStrictEqual(listing(stale), ['lunar-area.aontu', 'solar-notes.aontu']);
        const bare = model({ 'area.aontu': AREAS });
        node_assert_1.default.deepStrictEqual((0, apidef_1.gcAreaFiles)(Fs, null, bare, undefined, undefined), ['area.aontu']);
        node_assert_1.default.deepStrictEqual((0, apidef_1.gcAreaFiles)(Fs, null, Path.join(bare, 'none'), undefined, undefined), []);
    });
});
//# sourceMappingURL=relation.test.js.map