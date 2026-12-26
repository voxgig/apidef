"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const aontu_1 = require("aontu");
const entity_1 = require("../dist/builder/entity/entity");
const relation_1 = require("../dist/transform/relation");
const root = node_path_1.default.resolve(__dirname, '../..');
const schema = (0, node_fs_1.readFileSync)(node_path_1.default.join(root, 'model/apidef.aontu'), 'utf8');
const resolve = (src) => new aontu_1.Aontu().generate(schema + '\n' + src);
(0, node_test_1.test)('inferred ancestors retain only existing other entities', () => {
    const row = JSON.parse((0, node_fs_1.readFileSync)(node_path_1.default.join(root, 'ts/test/ancestor-targets.json'), 'utf8'));
    const entities = new Set(row.entities);
    for (const item of row.cases) {
        const paths = item.paths.map((path) => path.split('/').filter((part) => '' !== part)
            .map((part) => part.startsWith('{') ? { var: part.slice(1, -1) } : { lit: part }));
        strict_1.default.deepEqual((0, relation_1.pathChains)(item.entity, entities, paths), item.expected);
    }
});
(0, node_test_1.test)('ancestor source writes typed links and the area, and does not mutate the model', () => {
    const cases = JSON.parse((0, node_fs_1.readFileSync)(node_path_1.default.join(root, 'ts/test/ancestor-relations.json'), 'utf8'));
    for (const row of cases) {
        const before = JSON.stringify(row.entity);
        strict_1.default.deepEqual((0, entity_1.entityAncestorSource)(row.entity), { model: row.model, relations: row.relations });
        strict_1.default.equal(JSON.stringify(row.entity), before);
    }
    const full = resolve('main:kit:area:sky:{segment:"sky"}\n' +
        'main:kit:entity:{galaxy:{} planet:{} star:{} moon:{' + cases[0].relations + '}}');
    strict_1.default.deepEqual(full.main.kit.entity.moon.relations, {
        ancestors: [
            [{ kind: 'param', entity: '$.main.kit.entity.planet' }],
            [{ kind: 'param', entity: '$.main.kit.entity.galaxy' },
                { kind: 'segment', entity: '$.main.kit.entity.planet' }],
            [{ kind: 'field', via: 'starId', entity: '$.main.kit.entity.star' }],
        ],
        area: '$.main.kit.area.sky',
    });
    strict_1.default.deepEqual(full.main.kit.entity.planet.relations, { ancestors: [] });
    strict_1.default.deepEqual(full.main.kit.area, { sky: { name: 'sky', segment: 'sky' } });
    // An area alone: the schema supplies the empty chain list.
    const alone = resolve('main:kit:area:sky:{segment:"sky"}\n' +
        'main:kit:entity:{planet:{' + cases[1].relations + '}}');
    strict_1.default.deepEqual(alone.main.kit.entity.planet.relations, { ancestors: [], area: '$.main.kit.area.sky' });
});
(0, node_test_1.test)('ancestors must link to existing other entities', () => {
    const moon = (link) => 'main:kit:flow:other:{}\n' +
        'main:kit:entity:{planet:{} moon:relations:ancestors:[[' + link + ']]}';
    const refused = [
        ['{kind:"param",entity:path($.main.kit.entity.moon)}', /aontu\/constraint/],
        ['{kind:"param",entity:path($.main.kit.entity.missing)}', /aontu\/refer_unresolved/],
        ['{kind:"param",entity:path($.main.kit.entity.planet.fields)}', /aontu\/constraint/],
        ['{kind:"param",entity:path($.main.kit.flow.other)}', /aontu\/constraint/],
        ['{kind:"param",entity:"planet"}', /aontu\/refer_address/],
        ['{kind:"param",entity:"$.main.kit.entity.planet"}', /aontu\/refer_address/],
        ['{kind:"parent",entity:path($.main.kit.entity.planet)}', /aontu\/empty/],
        ['{entity:path($.main.kit.entity.planet)}', /aontu\/disjunct_no_gen/],
        ['path($.main.kit.entity.planet)', /aontu\/scalar_kind/],
    ];
    for (const [link, code] of refused) {
        strict_1.default.throws(() => resolve(moon(link)), code, link);
    }
    const valid = resolve(moon('{kind:"param",entity:path($.main.kit.entity.planet)}' +
        ' {kind:"query",via:"planetId",entity:path($.main.kit.entity.planet)}'));
    strict_1.default.deepEqual(valid.main.kit.entity.moon.relations.ancestors, [[
            { kind: 'param', entity: '$.main.kit.entity.planet' },
            { kind: 'query', via: 'planetId', entity: '$.main.kit.entity.planet' },
        ]]);
});
(0, node_test_1.test)('an entity with an ancestor takes what a project adds to it', () => {
    const moon = (to) => 'main:kit:area:sky:{segment:"sky"}\n' +
        'main:kit:entity:{planet:{} moon:relations:ancestors:[[{kind:"param",entity:path($.main.kit.' +
        to + ')}]]}\n';
    const added = [
        ['main:kit:entity:moon:{}', { active: true }],
        ['main:kit:entity:moon:active:false', { active: false }],
        ['main:kit:entity:moon:active:false\nmain:kit:entity:moon:short:"A moon"',
            { active: false, short: 'A moon' }],
        [moon('entity.planet'), { active: true }],
    ];
    for (const [more, want] of added) {
        const { ancestors } = resolve(moon('entity.planet') + more).main.kit.entity.moon.relations;
        strict_1.default.deepEqual(ancestors, [[{ kind: 'param', entity: '$.main.kit.entity.planet' }]], more);
        strict_1.default.partialDeepStrictEqual(resolve(moon('entity.planet') + more).main.kit.entity.moon, want);
        for (const wrong of ['entity.missing', 'entity.planet.fields', 'area.sky']) {
            strict_1.default.throws(() => resolve(moon(wrong) + more.replace('entity.planet', wrong)), /aontu\/(refer_unresolved|constraint)/, wrong + ' ' + more);
        }
    }
});
(0, node_test_1.test)('an area link must name an area', () => {
    const moon = (area) => 'main:kit:area:sky:{segment:"sky"}\n' +
        'main:kit:entity:{planet:{} moon:relations:area:' + area + '}';
    const refused = [
        ['path($.main.kit.area.missing)', /aontu\/refer_unresolved/],
        ['path($.main.kit.area.sky.segment)', /aontu\/constraint/],
        ['path($.main.kit.entity.planet)', /aontu\/constraint/],
        ['"sky"', /aontu\/refer_address/],
    ];
    for (const [area, code] of refused) {
        strict_1.default.throws(() => resolve(moon(area)), code, area);
    }
    strict_1.default.throws(() => resolve('main:kit:area:sky:{}'), /aontu\//);
    const valid = resolve(moon('path($.main.kit.area.sky)'));
    strict_1.default.equal(valid.main.kit.entity.moon.relations.area, '$.main.kit.area.sky');
    strict_1.default.deepEqual(valid.main.kit.entity.planet.relations, { ancestors: [] });
});
//# sourceMappingURL=ancestor-relations.test.js.map