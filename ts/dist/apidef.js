"use strict";
/* Copyright (c) 2024-2025 Voxgig, MIT License */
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
exports.resolvedSpec = exports.operationIndex = exports.operationFacts = exports.CANON_ONE = exports.VALID_CANON = exports.nom = exports.getModelPath = exports.slugToPascalCase = exports.sanitizeSlug = exports.depluralize = exports.formatJSONIC = exports.parse = exports.gcFlowFiles = exports.gcAreaFiles = exports.gcEntityFiles = exports.KIT = void 0;
exports.ApiDef = ApiDef;
exports.warningsFileText = warningsFileText;
const Fs = __importStar(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const jostraca_1 = require("jostraca");
const util_1 = require("@voxgig/util");
const types_1 = require("./types");
Object.defineProperty(exports, "KIT", { enumerable: true, get: function () { return types_1.KIT; } });
const guide_1 = require("./guide/guide");
const parse_1 = require("./parse");
Object.defineProperty(exports, "parse", { enumerable: true, get: function () { return parse_1.parse; } });
const transform_1 = require("./transform");
const utility_1 = require("./utility");
Object.defineProperty(exports, "nom", { enumerable: true, get: function () { return utility_1.nom; } });
Object.defineProperty(exports, "formatJSONIC", { enumerable: true, get: function () { return utility_1.formatJSONIC; } });
Object.defineProperty(exports, "depluralize", { enumerable: true, get: function () { return utility_1.depluralize; } });
Object.defineProperty(exports, "sanitizeSlug", { enumerable: true, get: function () { return utility_1.sanitizeSlug; } });
Object.defineProperty(exports, "slugToPascalCase", { enumerable: true, get: function () { return utility_1.slugToPascalCase; } });
Object.defineProperty(exports, "getModelPath", { enumerable: true, get: function () { return utility_1.getModelPath; } });
Object.defineProperty(exports, "VALID_CANON", { enumerable: true, get: function () { return utility_1.VALID_CANON; } });
Object.defineProperty(exports, "CANON_ONE", { enumerable: true, get: function () { return utility_1.CANON_ONE; } });
const top_1 = require("./transform/top");
const entity_1 = require("./transform/entity");
const contract_1 = require("./transform/contract");
const operation_1 = require("./transform/operation");
const graphql_1 = require("./transform/graphql");
const args_1 = require("./transform/args");
const body_1 = require("./transform/body");
const select_1 = require("./transform/select");
const field_1 = require("./transform/field");
const casecollide_1 = require("./transform/casecollide");
const relation_1 = require("./transform/relation");
const flow_1 = require("./transform/flow");
const flowstep_1 = require("./transform/flowstep");
const clean_1 = require("./transform/clean");
const resolved_1 = require("./resolved");
Object.defineProperty(exports, "operationFacts", { enumerable: true, get: function () { return resolved_1.operationFacts; } });
Object.defineProperty(exports, "operationIndex", { enumerable: true, get: function () { return resolved_1.operationIndex; } });
Object.defineProperty(exports, "resolvedSpec", { enumerable: true, get: function () { return resolved_1.resolvedSpec; } });
const entity_2 = require("./builder/entity");
const entity_3 = require("./builder/entity/entity");
Object.defineProperty(exports, "gcAreaFiles", { enumerable: true, get: function () { return entity_3.gcAreaFiles; } });
Object.defineProperty(exports, "gcEntityFiles", { enumerable: true, get: function () { return entity_3.gcEntityFiles; } });
const flow_2 = require("./builder/flow");
Object.defineProperty(exports, "gcFlowFiles", { enumerable: true, get: function () { return flow_2.gcFlowFiles; } });
// Log non-fatal wierdness.
const dlog = (0, utility_1.getdlog)('apidef', __filename);
function flowNames(apimodel) {
    return Object.values(apimodel?.main?.[types_1.KIT]?.flow ?? {}).map((flow) => String(flow.name));
}
// The model files the builders write besides the entity records.
function ownModelFiles(apimodel, outprefix) {
    const prefix = null == outprefix ? '' : outprefix;
    return [
        'api/' + prefix + 'api-info.aontu',
        'entity/' + prefix + 'entity-index.aontu',
        ...(0, flow_2.flowFiles)(flowNames(apimodel), outprefix).map((file) => 'flow/' + file),
    ];
}
function warningsFileText(history) {
    return history
        .map((n) => {
        const { when, ...rest } = n || {};
        return (0, utility_1.formatJSONIC)(rest);
    })
        .join('\n\n');
}
function ApiDef(opts) {
    const fs = opts.fs || Fs;
    const pino = (0, util_1.prettyPino)('apidef', opts);
    const log = pino.child({ cmp: 'apidef' });
    const warn = (0, utility_1.makeWarner)({ point: 'warning', log });
    // Input format: explicit option wins, else sniff from the def file name.
    // A GraphQL build defaults to the graphql01 guide strategy.
    opts.kind = opts.kind || resolveKind(opts.def);
    opts.strategy = opts.strategy ||
        ('GraphQL' === opts.kind ? 'graphql01' : 'heuristic01');
    async function generate(spec) {
        const start = Date.now();
        const steps = [];
        let ctx = undefined;
        let ctrl = undefined;
        let jres = undefined;
        try {
            ctrl = (0, types_1.OpenControlShape)(spec.ctrl || {});
            // A copy, as the build reloads its own model after a run that writes a
            // file, so what this step added to it reached the compiled model only
            // on a run that wrote nothing.
            const model = (0, types_1.OpenModelShape)(modelInput(spec.model));
            const build = (0, types_1.OpenBuildShape)(spec.build || {});
            // Step: parse (API spec).
            if (!ctrl.step.parse) {
                return { ok: true, steps, start, end: Date.now(), ctrl };
            }
            (0, jostraca_1.names)(model, model.name);
            // Install per-model plural overrides for depluralize/canonize.
            // Read from model.main.custom.plurals; downstream transforms
            // and the guide pick this up implicitly via the utility module.
            (0, utility_1.setCustomPlurals)(model?.main?.custom?.plurals);
            const apimodel = {
                main: {
                    [types_1.KIT]: {
                        info: {},
                        entity: {},
                        area: {},
                        flow: {},
                    },
                },
            };
            const buildspec = build.spec;
            let defpath = model.def;
            // TOOD: defpath should be independently defined
            defpath = node_path_1.default.join(buildspec.base, '..', 'def', defpath);
            log.info({
                point: 'generate-start',
                note: (0, utility_1.relativizePath)(defpath),
                defpath,
                start
            });
            ctx = {
                fs,
                fsInjected: null != opts.fs,
                log,
                spec,
                opts,
                util: { fixName: transform_1.fixName },
                defpath: node_path_1.default.dirname(defpath),
                model,
                apimodel,
                guide: {},
                def: undefined,
                note: {},
                warn,
                metrics: {
                    count: {
                        path: 0,
                        method: 0,
                        origcmprefs: {},
                        cmp: 0,
                        tag: 0,
                        entity: 0,
                    },
                    found: {
                        cmp: {},
                        tag: {}
                    }
                },
                work: {}
            };
            const defsrc = (0, utility_1.loadFile)(defpath, 'def', fs, log);
            const def = await (0, parse_1.parse)(opts.kind, defsrc, {
                file: defpath,
                // GraphQL-only inputs; ignored by the OpenAPI parser.
                graphql: {
                    endpoint: opts.endpoint,
                    title: model.name,
                    version: model.main?.[types_1.KIT]?.info?.version,
                },
            });
            if ('OpenAPI' === opts.kind) {
                const cut = (0, utility_1.cutOffProblem)(defsrc);
                if (null != cut) {
                    throw new Error('@voxgig/apidef: definition ' + cut +
                        ': the file looks cut off (' + (0, utility_1.relativizePath)(defpath) + ')');
                }
                const problem = (0, utility_1.pathsProblem)(def);
                if (null != problem) {
                    throw new Error('@voxgig/apidef: definition has no paths: ' + problem +
                        ' (' + (0, utility_1.relativizePath)(defpath) + ')');
                }
            }
            const defkeys = Object.keys(def);
            log.info({
                point: 'root-keys',
                defpath,
                note: defkeys.join(', ')
            });
            // Only write the full JSON debug file when debug mode is enabled,
            // as JSON.stringify + sync write is expensive for large specs.
            if (opts.debug) {
                const fullsrc = JSON.stringify(def, null, 2);
                fs.writeFileSync(defpath + '.full.json', fullsrc);
            }
            ctx.def = def;
            ctx.resolved = (0, resolved_1.publishResolved)(spec.buildctx, spec.config?.kind ?? "openapi3", def, () => ctx?.guide);
            steps.push('parse');
            // Step: guide (derive).
            if (!ctrl.step.guide) {
                return { ok: false, steps, start, end: Date.now(), ctrl, ctx };
            }
            const guideModel = await (0, guide_1.buildGuide)(ctx);
            if (null == guideModel) {
                throw new Error('Unable to build guide.');
            }
            ctx.guide = guideModel.guide;
            if (opts.why?.show && null != ctx.nearmiss) {
                (0, utility_1.writeFileSyncWarn)(warn, fs, './apidef-near-misses.txt', (0, utility_1.nearMissText)(ctx.nearmiss));
            }
            steps.push('guide');
            // Step: transformers (transform spec and guide into core structures).
            // Early stops return the model built so far: `ctrl.step.generate = false`
            // is the documented way to build the model in memory without writing
            // files (see AGENTS.md), which requires `apimodel` in the result. The Go
            // port already returns it from every early return.
            if (!ctrl.step.transformers) {
                return {
                    ok: true, steps, start, end: Date.now(), ctrl,
                    guide: ctx.guide, apimodel: ctx.apimodel, ctx
                };
            }
            await (0, top_1.topTransform)(ctx);
            await (0, entity_1.entityTransform)(ctx);
            await (0, operation_1.operationTransform)(ctx);
            // Must precede args and field: both branch on point.k === 'graphql'
            // and read the graphql block this stamps on.
            await (0, graphql_1.graphqlTransform)(ctx);
            await (0, contract_1.contractTransform)(ctx);
            await (0, args_1.argsTransform)(ctx);
            await (0, body_1.bodyTransform)(ctx);
            await (0, select_1.selectTransform)(ctx);
            await (0, field_1.fieldTransform)(ctx);
            // Before flowTransform, so no flow is built for an entity it drops.
            await (0, casecollide_1.casecollideTransform)(ctx);
            // After casecollideTransform, so no link names an entity it drops.
            await (0, relation_1.relationTransform)(ctx);
            await (0, flow_1.flowTransform)(ctx);
            await (0, flowstep_1.flowstepTransform)(ctx);
            await (0, clean_1.cleanTransform)(ctx);
            steps.push('transformers');
            // Step: builders (build generated sub models).
            if (!ctrl.step.builders) {
                return {
                    ok: true, steps, start, end: Date.now(), ctrl,
                    guide: ctx.guide, apimodel: ctx.apimodel, ctx
                };
            }
            const builders = [
                await (0, entity_2.makeEntityBuilder)(ctx),
                await (0, flow_2.makeFlowBuilder)(ctx),
            ];
            steps.push('builders');
            // Step: generate (generate model files).
            if (!ctrl.step.generate) {
                return {
                    ok: true, steps, start, end: Date.now(), ctrl,
                    guide: ctx.guide, apimodel: ctx.apimodel, ctx
                };
            }
            const jostraca = (0, jostraca_1.Jostraca)({
                now: spec.now,
                fs: () => fs,
                log,
            });
            const jmodel = {};
            const root = () => (0, jostraca_1.Project)({ folder: '.' }, async () => {
                for (let builder of builders) {
                    builder();
                }
            });
            jres = await jostraca.generate({
                // folder: Path.dirname(opts.folder as string),
                folder: opts.folder,
                model: jmodel,
                existing: { txt: { write: true, merge: false } }
            }, root);
            const dlogs = dlog.log();
            if (0 < dlogs.length) {
                for (let dlogentry of dlogs) {
                    log.debug({ point: 'generate-debug', dlogentry, note: String(dlogentry) });
                }
            }
            steps.push('generate');
            try {
                const kitEntity = ctx.apimodel?.main?.[types_1.KIT]?.entity || {};
                (0, entity_3.gcEntityFiles)(fs, log, opts.folder, opts.outprefix, Object.keys(kitEntity));
            }
            catch (err) {
                log.warn({ point: 'entity-gc-failed', err, note: String(err?.message) });
            }
            try {
                (0, entity_3.gcAreaFiles)(fs, log, opts.folder, opts.outprefix, ctx.apimodel?.main?.[types_1.KIT]?.area);
            }
            catch (err) {
                log.warn({ point: 'area-gc-failed', err, note: String(err?.message) });
            }
            try {
                (0, flow_2.gcFlowFiles)(fs, log, opts.folder, opts.outprefix, flowNames(ctx.apimodel));
            }
            catch (err) {
                log.warn({ point: 'flow-gc-failed', err, note: String(err?.message) });
            }
            for (const file of ownModelFiles(ctx.apimodel, opts.outprefix)) {
                (0, utility_1.removeLegacyAon)(fs, log, node_path_1.default.join(opts.folder, file));
            }
            const hasWarnings = 0 < warn.history.length;
            const endnote = hasWarnings ? `PARTIAL BUILD! There were ${warn.history.length} warnings (see above).` :
                'success';
            log[hasWarnings ? 'warn' : 'info']({ point: 'generate-end', note: endnote, break: true });
            if (hasWarnings) {
                (0, utility_1.writeFileSyncWarn)(warn, fs, './apidef-warnings.txt', warningsFileText(warn.history));
            }
            const jfiles = jres?.files;
            const reload = !!jfiles && ((jfiles.written?.length ?? 0) > 0 ||
                (jfiles.merged?.length ?? 0) > 0);
            return {
                ok: true,
                reload,
                err: null,
                start,
                end: Date.now(),
                steps,
                ctrl,
                guide: ctx.guide,
                apimodel: ctx.apimodel,
                ctx,
                jres,
            };
        }
        catch (err) {
            const endnote = '!! BUILD FAILED !! ' + err.message;
            log.error({ point: 'generate-end', err, note: endnote, break: true });
            warn.history.push({
                point: warn.point,
                when: Date.now(),
                err,
                note: endnote
            });
            (0, utility_1.writeFileSyncWarn)(warn, fs, './apidef-warnings.txt', warningsFileText(warn.history));
            return {
                ok: false,
                err,
                start,
                end: Date.now(),
                steps,
                ctrl,
                guide: ctx?.guide,
                apimodel: ctx?.apimodel,
                ctx,
                jres,
            };
        }
        finally {
            // Drop the per-model overrides so a subsequent generate() in
            // the same process starts with a clean utility module.
            (0, utility_1.clearCustomPlurals)();
        }
    }
    return {
        generate,
    };
}
// What a generation reads of the build's model.
function modelInput(given) {
    return {
        name: given?.name,
        def: given?.def,
        main: {
            [types_1.KIT]: { info: given?.main?.[types_1.KIT]?.info },
            custom: { plurals: given?.main?.custom?.plurals },
        },
    };
}
// Sniff the input format from the definition file name. GraphQL schemas use
// .graphql/.graphqls/.gql; an explicit `kind` option always wins. Introspection
// JSON must be named .graphql.json (or declared) since a bare .json could be
// either format.
function resolveKind(def) {
    const name = String(def ?? '').toLowerCase();
    if (name.endsWith('.graphql') || name.endsWith('.graphqls') ||
        name.endsWith('.gql') || name.endsWith('.graphql.json')) {
        return 'GraphQL';
    }
    return 'OpenAPI';
}
ApiDef.makeBuild = async function (opts) {
    let apidef = undefined;
    const config = {
        def: opts.def || 'no-def',
        kind: 'openapi3',
        meta: opts.meta || {},
    };
    const build = async function (model, build, _ctx) {
        if (null == apidef) {
            // Resolve the input format HERE, not at makeBuild time: in the
            // documented pattern the definition filename arrives as `model.def`
            // and `opts.def` is unset, so sniffing at construction would pin every
            // build to OpenAPI and send SDL to the OpenAPI parser.
            const kind = opts.kind || resolveKind(opts.def || model.def);
            config.kind = 'GraphQL' === kind ? 'graphql' : 'openapi3';
            apidef = ApiDef({
                def: opts.def,
                fs: opts.fs,
                debug: opts.debug,
                folder: opts.folder,
                meta: opts.meta,
                outprefix: opts.outprefix,
                strategy: opts.strategy,
                kind,
                endpoint: opts.endpoint,
                auth: opts.auth,
                server: opts.server,
                pino: build.log,
                why: opts.why,
            });
        }
        const ctrl = build.spec.buildargs?.apidef?.ctrl || {};
        // `buildctx` is the model build's own context, shared across its pre and
        // post steps, and is where the resolved definition is published.
        return await apidef.generate({ model, build, config, ctrl, buildctx: _ctx });
    };
    build.step = 'pre';
    return build;
};
//# sourceMappingURL=apidef.js.map