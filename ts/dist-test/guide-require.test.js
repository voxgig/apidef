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
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const resolved_1 = require("../dist/resolved");
const top_1 = require("../dist/transform/top");
const DEF = 'fastapi-def.json';
const SCHEME = "guide: security: bearer: { type: 'http', scheme: 'bearer' }\n";
const REQUIRE = 'guide: require: [{ bearer: [] }]\n';
const OPEN = 'guide: entity: tag: path: "/api/v1/tags/": op: list: contract: security: []\n';
const staged = [];
// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-guide-require-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide);
    const cwd = process.cwd();
    process.chdir(dir);
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        return await run({ name: 'guide-require', def: DEF }, {
            log: (0, util_1.Pino)({ level: 'info' }, { write: () => undefined }),
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: {
                            step: {
                                parse: true, guide: true, transformers: true, builders: false, generate: false,
                            }
                        }
                    }
                }
            }
        }, {});
    }
    finally {
        process.chdir(cwd);
    }
}
function kitOf(bres) {
    node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
    return bres.apimodel.main.kit;
}
// Each point's `cr`, by its route.
function required(kit) {
    return Object.fromEntries(Object.values(kit.entity).flatMap((entity) => Object.values(entity.op ?? {}).flatMap((op) => op.points.map((point) => [point.m + ' ' + point.o, point.cr]))));
}
function routes(cr, open) {
    return {
        'DELETE /api/v1/insights/{insight_id}': cr,
        'GET /api/v1/insights/': cr,
        'GET /api/v1/insights/{insight_id}': cr,
        'GET /api/v1/prompts/': cr,
        'GET /api/v1/prompts/{prompt_id}': cr,
        'GET /api/v1/tags/': open,
        'GET /api/v1/tags/{tag_id}': cr,
        'POST /api/v1/insights/': cr,
    };
}
(0, node_test_1.describe)('guide-require', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('one line requires the scheme of every operation but the one opened', async () => {
        const bres = await build(SCHEME + REQUIRE + OPEN);
        const kit = kitOf(bres);
        node_assert_1.default.deepStrictEqual(kit.info.scheme, {
            bearer: {
                type: 'http', http: 'bearer', in: 'header', name: 'Authorization', prefix: 'Bearer',
            },
        });
        node_assert_1.default.deepStrictEqual(kit.info.requirement, [['bearer']]);
        node_assert_1.default.deepStrictEqual(kit.info.credential, { required: 7, optional: 0, none: 1, unspecified: 0 });
        node_assert_1.default.deepStrictEqual(required(kit), routes('required', 'none'));
        const spec = (0, resolved_1.resolvedSpec)(bres);
        for (const [route, security] of [
            ['/api/v1/insights/', [{ bearer: [] }]],
            ['/api/v1/tags/', []],
        ]) {
            const facts = spec.operation('GET', route);
            node_assert_1.default.deepStrictEqual([facts.security, facts.securitySource, facts.factSources], [security, 'guide', { security: 'guide' }]);
        }
        node_assert_1.default.strictEqual(spec.def.security, undefined);
    });
    (0, node_test_1.test)('without the line only the opened operation is known', async () => {
        const kit = kitOf(await build(SCHEME + OPEN));
        node_assert_1.default.deepStrictEqual(kit.info.credential, { required: 0, optional: 0, none: 1, unspecified: 7 });
        node_assert_1.default.deepStrictEqual(required(kit), routes('unspecified', 'none'));
    });
    (0, node_test_1.test)('a scheme nothing declares fails the guide', async () => {
        const bres = await build(SCHEME + 'guide: require: [{ berer: [] }]\n');
        node_assert_1.default.strictEqual(bres.ok, false);
        node_assert_1.default.deepStrictEqual(bres.err.errs().map((err) => err.message), [
            '@voxgig/apidef: guide: require: scheme `berer` is not a security scheme' +
                ' the definition or the guide declares',
        ]);
    });
    (0, node_test_1.test)('a requirement is a list', async () => {
        const bres = await build(SCHEME + 'guide: require: { bearer: [] }\n');
        node_assert_1.default.strictEqual(bres.ok, false);
    });
    (0, node_test_1.test)('a GraphQL schema has the scheme its build option declares', () => {
        const unknown = [
            '@voxgig/apidef: guide: require: scheme `apikey` is not a security scheme' +
                ' the definition or the guide declares',
        ];
        const errors = (def, auth) => (0, top_1.guideDeclarationErrors)({ require: [{ apikey: [] }] }, def, auth);
        node_assert_1.default.deepStrictEqual(errors({ graphql: true }, {}), []);
        node_assert_1.default.deepStrictEqual(errors({ graphql: true }, { scheme: 'token' }), unknown);
        node_assert_1.default.deepStrictEqual(errors({ graphql: true }, { active: false }), unknown);
        node_assert_1.default.deepStrictEqual(errors({ graphql: true }), unknown);
        node_assert_1.default.deepStrictEqual(errors({ paths: {} }, {}), unknown);
    });
});
//# sourceMappingURL=guide-require.test.js.map