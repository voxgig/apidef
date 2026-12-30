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
const Path = __importStar(require("node:path"));
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const GQL_PREFIX = 'solar-1.0.0-graphql-';
const GQL_FOLDER = Path.join(__dirname, '..', 'test', 'graphql-solar');
const ENDPOINT = 'https://api.solardemo.test/api/graphql';
const REST_PREFIX = 'solar-1.0.0-openapi-3.0.0-';
const REST_FOLDER = Path.join(__dirname, '..', 'test', 'solar');
function steps(over) {
    return {
        spec: {
            base: '',
            buildargs: {
                apidef: {
                    ctrl: {
                        step: {
                            parse: true, guide: true, transformers: true,
                            builders: true, generate: true, ...(over ?? {}),
                        },
                    },
                },
            },
        },
    };
}
// NOTE: no `kind` option. The format is sniffed from the .graphql extension
// through the documented makeBuild path, which is how a real consumer builds.
async function buildGraphql(over) {
    const build = await apidef_1.ApiDef.makeBuild({
        folder: GQL_FOLDER,
        outprefix: GQL_PREFIX,
        debug: 'debug',
        endpoint: ENDPOINT,
        auth: { scheme: 'apikey', prefix: '' },
    });
    const spec = steps(over);
    spec.spec.base = GQL_FOLDER;
    return await build({ name: 'solar', def: GQL_PREFIX + 'def.graphql' }, spec, {});
}
// Built from a copy: apidef.test.ts builds test/solar in place, at the same time,
// and Windows refuses a second writer.
async function buildRest() {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-graphql-solar-'));
    try {
        const folder = Path.join(dir, 'model');
        const def = REST_PREFIX + 'def.yaml';
        const guide = Path.join('guide', REST_PREFIX + 'guide.aontu');
        Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
        Fs.mkdirSync(Path.join(dir, 'def'));
        Fs.copyFileSync(Path.join(REST_FOLDER, guide), Path.join(folder, guide));
        Fs.copyFileSync(Path.join(REST_FOLDER, '..', 'def', def), Path.join(dir, 'def', def));
        const build = await apidef_1.ApiDef.makeBuild({ folder, outprefix: REST_PREFIX, debug: 'debug' });
        const spec = steps({ generate: false });
        spec.spec.base = folder;
        return await build({ name: 'solar', def }, spec, {});
    }
    finally {
        Fs.rmSync(dir, { recursive: true, force: true });
    }
}
(0, node_test_1.describe)('graphql-solar', () => {
    // The whole domain arrives: both entities, all five ops on each.
    (0, node_test_1.test)('baseline-entities', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const ents = bres.apimodel.main.kit.entity;
        node_assert_1.default.deepStrictEqual(Object.keys(ents).sort(), ['moon', 'planet']);
        for (const name of ['moon', 'planet']) {
            node_assert_1.default.deepStrictEqual(Object.keys(ents[name].op).sort(), ['create', 'list', 'load', 'remove', 'update'], name + ' ops');
        }
        node_assert_1.default.deepStrictEqual(Object.keys(ents.planet.fields), ['diameter', 'id', 'kind', 'name']);
    });
    (0, node_test_1.test)('rest-graphql-correspondence', async () => {
        const [gres, rres] = await Promise.all([
            buildGraphql({ generate: false }), buildRest()
        ]);
        node_assert_1.default.equal(gres.ok, true);
        node_assert_1.default.equal(rres.ok, true);
        const gents = gres.apimodel.main.kit.entity;
        const rents = rres.apimodel.main.kit.entity;
        // Same entities.
        node_assert_1.default.deepStrictEqual(Object.keys(gents).sort(), Object.keys(rents).sort(), 'entity names must match across formats');
        for (const name of Object.keys(rents).sort()) {
            // Same operations per entity.
            node_assert_1.default.deepStrictEqual(Object.keys(gents[name].op).sort(), Object.keys(rents[name].op).sort(), name + ': op names must match across formats');
            // Same actions, reached the same way ($action-discriminated points).
            const actions = (ents) => {
                const out = [];
                for (const op of Object.values(ents[name].op)) {
                    for (const p of op.points ?? []) {
                        if (null != p.q?.$action) {
                            out.push(p.q.$action);
                        }
                    }
                }
                return out.sort();
            };
            node_assert_1.default.deepStrictEqual(actions(gents), actions(rents), name + ': actions must match across formats');
        }
        // The planet actions are the ones that matter: they are the reason a
        // command mutation must not be dropped or forced into CRUD.
        node_assert_1.default.deepStrictEqual(Object.values(gents.planet.op)
            .flatMap((op) => op.points ?? [])
            .map((p) => p.q?.$action)
            .filter((a) => null != a).sort(), ['forbid', 'terraform']);
    });
    // Wire data for the baseline: documents complete, single-line, unwrapping
    // through the existing transform.res mechanism.
    (0, node_test_1.test)('baseline-points', async () => {
        const bres = await buildGraphql({ generate: false });
        node_assert_1.default.equal(bres.ok, true);
        const ops = bres.apimodel.main.kit.entity.planet.op;
        const load = ops.load.points[0];
        node_assert_1.default.equal(load.k, 'graphql');
        node_assert_1.default.equal(load.m, 'POST');
        node_assert_1.default.equal(load.gq.doc, 'query PlanetLoad($id: String!) { planet(id: $id) { ...PlanetFields } }' +
            ' fragment PlanetFields on Planet' +
            ' { diameter id kind name }');
        node_assert_1.default.equal(load.t.res, '`body.data.planet`');
        const list = ops.list.points[0];
        node_assert_1.default.equal(list.t.res, '`body.data.planets.nodes`');
        node_assert_1.default.equal(list.gq.page.style, 'relay');
        // Payload unwrapping: create returns the planet, as REST does.
        node_assert_1.default.equal(ops.create.points[0].t.res, '`body.data.planetCreate.planet`');
        const updocs = ops.update.points
            .map((p) => p.gq.doc.split(/[\s(]/)[1]).sort();
        node_assert_1.default.deepStrictEqual(updocs, ['PlanetUpdate', 'PlanetUpdateForbid', 'PlanetUpdateTerraform']);
        // The action payload unwraps to the entity, not to the state wrapper.
        const terraform = ops.update.points
            .find((p) => 'terraform' === p.q?.$action);
        node_assert_1.default.ok(null != terraform);
        node_assert_1.default.equal(terraform.t.res, '`body.data.planetTerraform.planet`');
    });
    // Schema gate: the emitted baseline model must unify against the canonical
    // apidef schema.
    (0, node_test_1.test)('unify-graphql-solar', async () => {
        const bres = await buildGraphql();
        node_assert_1.default.equal(bres.ok, true);
        const modelpath = Path.join(GQL_FOLDER, 'graphql-solar.aontu');
        const src = Fs.readFileSync(modelpath, 'utf8');
        const errs = [];
        // No fs injection: see the note in graphql.test.ts (multisource parses
        // Windows paths with POSIX semantics whenever an fs is present).
        const out = new aontu_1.Aontu().generate(src, { path: modelpath, errs });
        node_assert_1.default.deepStrictEqual(errs.map((e) => String(e).split('\n')[0]), [], 'emitted solar GraphQL model must unify against model/apidef.aontu');
        node_assert_1.default.equal(out.main.kit.entity.planet.op.load.points[0].k, 'graphql');
    });
});
//# sourceMappingURL=graphql-solar.test.js.map