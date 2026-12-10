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
const apidef_1 = require("../dist/apidef");
// The Go port pins the same behaviour in go/generate_test.go.
const NOW = 1790000000000;
const PREFIX = 'solar-1.0.0-openapi-3.0.0-';
const DEF = PREFIX + 'def.yaml';
// In the order the builders emit them, which is the order of the meta log.
const FILES = [
    'entity/' + PREFIX + 'moon.aontu',
    'entity/' + PREFIX + 'planet.aontu',
    'entity/' + PREFIX + 'entity-index.aontu',
    'api/' + PREFIX + 'api-info.aontu',
    'flow/' + PREFIX + 'BasicMoonFlow.aontu',
    'flow/' + PREFIX + 'BasicPlanetFlow.aontu',
    'flow/' + PREFIX + 'flow-index.aontu',
];
const OAUTH_DEF = 'oauth.yaml';
const OAUTH_SCHEMES = [
    '  securitySchemes:',
    '    oauth:',
    '      type: oauth2',
    '      flows:',
    '        clientCredentials:',
    '          tokenUrl: /oauth/token',
    '          scopes:',
    '            planets:write: Change planets',
    '            planets:read: Read planets',
    'security:',
    '  - oauth:',
    '      - planets:read',
    '',
].join('\n');
const staged = [];
// Laid out as a consumer project, with the package installed beside the
// model, so the package include resolves from any working directory.
function stage(guide = 'guide: {}') {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-generate-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF));
    const installed = Path.join(dir, 'node_modules', '@voxgig', 'apidef', 'model');
    Fs.mkdirSync(installed, { recursive: true });
    Fs.copyFileSync(Path.join(__dirname, '..', 'model', 'guide.aontu'), Path.join(installed, 'guide.aontu'));
    Fs.writeFileSync(Path.join(folder, 'guide', PREFIX + 'guide.aontu'), [
        '@"@voxgig/apidef/model/guide.aontu"',
        '@"./' + PREFIX + 'base-guide.aontu"',
        '',
        guide,
        '',
    ].join('\n'));
    return folder;
}
async function generate(folder, def = DEF) {
    const apidef = (0, apidef_1.ApiDef)({ folder, outprefix: PREFIX, pino: (0, pino_1.default)({ level: 'silent' }) });
    return apidef.generate({
        model: { name: 'solar', def },
        build: { spec: { base: folder } },
        now: () => NOW,
    });
}
// apidef-warnings.txt is written to the working directory, so each run that
// reads it works from the project's own.
async function inProject(folder, run) {
    const cwd = process.cwd();
    process.chdir(Path.dirname(folder));
    try {
        return await run();
    }
    finally {
        process.chdir(cwd);
    }
}
function warnings(folder) {
    const file = Path.join(Path.dirname(folder), 'apidef-warnings.txt');
    return Fs.existsSync(file) ? Fs.readFileSync(file, 'utf8') : undefined;
}
function rel(folder, files) {
    return files.map((file) => Path.relative(folder, file).split(Path.sep).join('/')).sort();
}
function read(folder, file) {
    return Fs.readFileSync(Path.join(folder, file), 'utf8');
}
function meta(folder) {
    return JSON.parse(read(folder, '.jostraca/jostraca.meta.log'));
}
(0, node_test_1.describe)('generate', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('first-run-writes-model-and-bookkeeping', async () => {
        const folder = stage();
        const res = await inProject(folder, () => generate(folder));
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        node_assert_1.default.strictEqual(res.reload, true);
        node_assert_1.default.deepStrictEqual(rel(folder, res.jres.files.written), [...FILES].sort());
        node_assert_1.default.deepStrictEqual(res.jres.files.unchanged, []);
        const log = meta(folder);
        node_assert_1.default.strictEqual(log.last, NOW);
        node_assert_1.default.deepStrictEqual(Object.keys(log.files), FILES);
        for (const file of FILES) {
            const entry = log.files[file];
            node_assert_1.default.deepStrictEqual([entry.action, entry.exists, entry.actions, entry.when], ['write', false, ['write'], NOW], file);
            node_assert_1.default.strictEqual(read(folder, '.jostraca/generated/' + file), read(folder, file), file);
        }
        node_assert_1.default.strictEqual(read(folder, '.jostraca/.gitignore'), '\njostraca.meta.log\ngenerated\n');
        node_assert_1.default.ok(read(folder, FILES[2]).includes('@"./' + PREFIX + 'moon.aontu"'));
        node_assert_1.default.strictEqual(read(folder, FILES[6]), [
            '# Flows\n',
            '@"./' + PREFIX + 'BasicMoonFlow.aontu"',
            '@"./' + PREFIX + 'BasicPlanetFlow.aontu"',
        ].join('\n'));
        node_assert_1.default.strictEqual(res.apimodel.main.kit.entity.moon.key$, 'moon');
        node_assert_1.default.strictEqual(warnings(folder), undefined);
    });
    (0, node_test_1.test)('rerun-over-own-output-changes-nothing', async () => {
        const folder = stage();
        await generate(folder);
        const before = FILES.map((file) => read(folder, file));
        const res = await generate(folder);
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        node_assert_1.default.strictEqual(res.reload, false);
        node_assert_1.default.deepStrictEqual(res.jres.files.written, []);
        node_assert_1.default.deepStrictEqual(rel(folder, res.jres.files.unchanged), [...FILES].sort());
        node_assert_1.default.deepStrictEqual(FILES.map((file) => read(folder, file)), before);
        const log = meta(folder);
        node_assert_1.default.deepStrictEqual(Object.keys(log.files), FILES);
        for (const file of FILES) {
            node_assert_1.default.strictEqual(log.files[file].exists, true, file);
        }
    });
    (0, node_test_1.test)('rerun-overwrites-hand-edit-and-collects-orphan', async () => {
        const folder = stage();
        await generate(folder);
        const moon = FILES[0];
        const generated = read(folder, moon);
        Fs.appendFileSync(Path.join(folder, moon), '\n# hand edit\n');
        const orphan = 'entity/' + PREFIX + 'comet.aontu';
        Fs.writeFileSync(Path.join(folder, orphan), '# Entity: comet\n');
        const res = await generate(folder);
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        node_assert_1.default.strictEqual(res.reload, true);
        node_assert_1.default.deepStrictEqual(rel(folder, res.jres.files.written), [moon]);
        node_assert_1.default.strictEqual(read(folder, moon), generated);
        node_assert_1.default.strictEqual(Fs.existsSync(Path.join(folder, orphan)), false);
    });
    (0, node_test_1.test)('rerun-collects-orphan-flow', async () => {
        const folder = stage();
        await generate(folder);
        const orphan = 'flow/' + PREFIX + 'BasicCometFlow.aontu';
        Fs.writeFileSync(Path.join(folder, orphan), '# BasicCometFlow\n\nmain: kit: flow: BasicCometFlow:\n{\n  entity: "comet"\n}\n');
        const notes = 'flow/' + PREFIX + 'comet-notes.aontu';
        Fs.writeFileSync(Path.join(folder, notes), '# Notes on the comet flow\n');
        const res = await generate(folder);
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        node_assert_1.default.deepStrictEqual(res.jres.files.written, []);
        node_assert_1.default.strictEqual(Fs.existsSync(Path.join(folder, orphan)), false);
        node_assert_1.default.strictEqual(Fs.existsSync(Path.join(folder, notes)), true);
    });
    // On a case-insensitive volume the earlier spelling and this run's are one
    // file, which holds this run's flow; elsewhere the earlier one is an orphan.
    (0, node_test_1.test)('case-only-flow-rename-keeps-the-written-file', async () => {
        const folder = stage();
        Fs.mkdirSync(Path.join(folder, 'flow'));
        Fs.writeFileSync(Path.join(folder, 'flow', PREFIX + 'BasicMOONFlow.aontu'), '# BasicMOONFlow\n\nmain: kit: flow: BasicMOONFlow:\n{\n  entity: "moon"\n}\n');
        const res = await generate(folder);
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        const flows = FILES.filter((file) => file.startsWith('flow/'));
        node_assert_1.default.deepStrictEqual(Fs.readdirSync(Path.join(folder, 'flow')).map((file) => file.toLowerCase()).sort(), flows.map((file) => file.slice('flow/'.length).toLowerCase()).sort());
        node_assert_1.default.ok(read(folder, flows[0]).includes('main: kit: flow: BasicMoonFlow:'));
    });
    // A project generated before `.aon` was retired keeps apidef's `.aon`
    // files; only the twins of files written now are apidef's to remove.
    (0, node_test_1.test)('upgrade-removes-legacy-aon-twins', async () => {
        const folder = stage();
        const legacy = [
            'api/' + PREFIX + 'api-info.aon',
            'entity/' + PREFIX + 'entity-index.aon',
            'flow/' + PREFIX + 'BasicMoonFlow.aon',
            'flow/' + PREFIX + 'BasicPlanetFlow.aon',
            'flow/' + PREFIX + 'flow-index.aon',
            'guide/' + PREFIX + 'base-guide.aon',
        ];
        const kept = [
            'api/notes.aon',
            'flow/' + PREFIX + 'BasicCometFlow.aon',
            'guide/' + PREFIX + 'guide.aon',
        ];
        for (const file of [...legacy, ...kept]) {
            Fs.mkdirSync(Path.dirname(Path.join(folder, file)), { recursive: true });
            Fs.writeFileSync(Path.join(folder, file), '# old\n');
        }
        const res = await generate(folder);
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        node_assert_1.default.deepStrictEqual(legacy.filter((file) => Fs.existsSync(Path.join(folder, file))), []);
        node_assert_1.default.deepStrictEqual(kept.filter((file) => Fs.existsSync(Path.join(folder, file))), kept);
    });
    (0, node_test_1.test)('warnings-file-is-written-on-success', async () => {
        const folder = stage('guide: entity: planet: path: "/api/planet": op: frob: method: "POST"');
        const res = await inProject(folder, () => generate(folder));
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        const text = warnings(folder);
        node_assert_1.default.ok(text?.includes('on entity=planet path=/api/planet is dropped'), String(text));
        node_assert_1.default.ok(!text?.includes('!! BUILD FAILED !!'), String(text));
    });
    (0, node_test_1.test)('write-failure-fails-build-and-writes-warnings', async () => {
        const folder = stage();
        Fs.writeFileSync(Path.join(folder, 'entity'), 'a file where the entity folder goes\n');
        const res = await inProject(folder, () => generate(folder));
        node_assert_1.default.strictEqual(res.ok, false);
        node_assert_1.default.ok(res.err);
        node_assert_1.default.deepStrictEqual(res.steps, ['parse', 'guide', 'transformers', 'builders']);
        node_assert_1.default.ok(warnings(folder)?.includes('!! BUILD FAILED !!'), String(warnings(folder)));
    });
    (0, node_test_1.test)('pre-generate-failure-writes-warnings', async () => {
        const folder = stage();
        const res = await inProject(folder, () => generate(folder, 'missing-def.yaml'));
        node_assert_1.default.strictEqual(res.ok, false);
        node_assert_1.default.ok(res.err);
        node_assert_1.default.deepStrictEqual(res.steps, []);
        node_assert_1.default.ok(warnings(folder)?.includes('!! BUILD FAILED !!'), String(warnings(folder)));
    });
    (0, node_test_1.test)('parse-failure-writes-warnings', async () => {
        const folder = stage();
        Fs.writeFileSync(Path.join(Path.dirname(folder), 'def', 'bad.yaml'), 'a: [\n  b: }\n');
        const res = await inProject(folder, () => generate(folder, 'bad.yaml'));
        node_assert_1.default.strictEqual(res.ok, false);
        node_assert_1.default.deepStrictEqual(res.steps, []);
        node_assert_1.default.ok(warnings(folder)?.includes('!! BUILD FAILED !!'), String(warnings(folder)));
    });
    // A definition with no paths, or one cut off where its paths still parse as
    // empty, fails before it writes or collects a file.
    (0, node_test_1.test)('rerun-without-paths-keeps-the-model', async () => {
        const folder = stage();
        await inProject(folder, () => generate(folder));
        const before = [...FILES, '.jostraca/jostraca.meta.log'].map((file) => read(folder, file));
        const head = '{"openapi":"3.0.3","info":{"title":"Solar","version":"1.0.0"},"paths":';
        for (const [src, message] of [
            [head + 'null}', '@voxgig/apidef: definition has no paths: "paths" is null, not an object ('],
            [head + '{', '@voxgig/apidef: definition ends with a bracket still open: the file looks cut off ('],
        ]) {
            Fs.writeFileSync(Path.join(Path.dirname(folder), 'def', 'cut.json'), src);
            const res = await inProject(folder, () => generate(folder, 'cut.json'));
            node_assert_1.default.strictEqual(res.ok, false);
            node_assert_1.default.deepStrictEqual(res.steps, []);
            node_assert_1.default.ok(String(res.err?.message).startsWith(message), String(res.err?.message));
            node_assert_1.default.deepStrictEqual([...FILES, '.jostraca/jostraca.meta.log'].map((file) => read(folder, file)), before);
        }
    });
    (0, node_test_1.test)('client-credentials-flow-reaches-api-info', async () => {
        const folder = stage();
        const defdir = Path.join(Path.dirname(folder), 'def');
        Fs.writeFileSync(Path.join(defdir, OAUTH_DEF), Fs.readFileSync(Path.join(defdir, DEF), 'utf8') + OAUTH_SCHEMES);
        const res = await inProject(folder, () => generate(folder, OAUTH_DEF));
        node_assert_1.default.strictEqual(res.ok, true, String(res.err?.message));
        const info = read(folder, 'api/' + PREFIX + 'api-info.aontu');
        node_assert_1.default.ok(info.includes([
            '      scheme: {',
            '        oauth: {',
            '          exchange: {',
            '            grant: "client_credentials"',
            '            method: "POST"',
            '            path: "oauth/token"',
            '            response: "access_token"',
            '            scope: "planets:read"',
            '          }',
        ].join('\n')), info);
    });
    (0, node_test_1.test)('guide-failure-writes-warnings', async () => {
        const folder = stage('@"./nope.aontu"');
        const res = await inProject(folder, () => generate(folder));
        node_assert_1.default.strictEqual(res.ok, false);
        node_assert_1.default.deepStrictEqual(res.steps, ['parse']);
        node_assert_1.default.ok(warnings(folder)?.includes('!! BUILD FAILED !!'), String(warnings(folder)));
    });
});
//# sourceMappingURL=generate.test.js.map