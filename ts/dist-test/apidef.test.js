"use strict";
/* Copyright (c) 2024 Voxgig Ltd, MIT License */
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
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const aontu = new aontu_1.Aontu({ fs: Fs });
(0, node_test_1.describe)('apidef', () => {
    (0, node_test_1.test)('exist', async () => {
        node_assert_1.default.ok(apidef_1.ApiDef);
    });
    (0, node_test_1.test)('migrate-legacy-guide', () => {
        const Os = require('node:os');
        const Path = require('node:path');
        const { migrateLegacyGuide } = require('../dist/guide/guide');
        const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-guide-'));
        Fs.mkdirSync(Path.join(dir, 'guide'), { recursive: true });
        const legacy = Path.join(dir, 'guide', 'x-guide.aon');
        Fs.writeFileSync(legacy, [
            '@"@voxgig/apidef/model/guide.aon"',
            '',
            '@"x-base-guide.aon"',
            '',
            '@"./x-base-guide.aon"',
            '',
            // A user's OWN include that merely ENDS in base-guide.aon. Nothing
            // renamed this file, so rewriting it would point the guide at a path
            // that does not exist — while deleting the original.
            '@"shared-base-guide.aon"',
            '',
            'guide: { entity: { thing: { note: "see guide.aon notes" } } }',
            '',
        ].join('\n'));
        migrateLegacyGuide(Fs, dir, 'x-');
        node_assert_1.default.ok(!Fs.existsSync(legacy), 'legacy file should be gone');
        const out = Fs.readFileSync(Path.join(dir, 'guide', 'x-guide.aontu'), 'utf8');
        node_assert_1.default.ok(out.includes('@"@voxgig/apidef/model/guide.aontu"'), 'package include not migrated: ' + out);
        node_assert_1.default.ok(out.includes('@"x-base-guide.aontu"'), 'base-guide include not migrated: ' + out);
        node_assert_1.default.ok(out.includes('@"./x-base-guide.aontu"'), './ base-guide include not migrated: ' + out);
        node_assert_1.default.ok(!out.includes('x-base-guide.aon"'), 'a base-guide include still names the legacy file: ' + out);
        node_assert_1.default.ok(out.includes('@"shared-base-guide.aon"'), 'a user-owned base-guide include was rewritten: ' + out);
        node_assert_1.default.ok(out.includes('note: "see guide.aon notes"'), 'user content was rewritten: ' + out);
    });
    (0, node_test_1.test)('fs-injected-flag', async () => {
        const outprefix = 'solar-1.0.0-openapi-3.0.0-';
        const folder = __dirname + '/../test/solar';
        const spec = {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: { parse: true, guide: true, transformers: false } }
                    }
                }
            }
        };
        // ctx.work.guideAontuFs records what was actually put on the aontu opts,
        // so reverting to an unconditional `opts.fs = ctx.fs` fails this.
        const defaultBuild = await apidef_1.ApiDef.makeBuild({ folder, outprefix });
        const defaultRes = await defaultBuild({ name: 'solar', def: outprefix + 'def.yaml' }, spec, {});
        node_assert_1.default.strictEqual(defaultRes.ctx.fsInjected, false);
        node_assert_1.default.strictEqual(defaultRes.ctx.work.guideAontuFs, false, 'default node:fs must NOT be forwarded to aontu — it makes multisource ' +
            'parse Windows paths with Path.posix and every @-include fails');
        const customFs = { ...Fs };
        const injectedBuild = await apidef_1.ApiDef.makeBuild({ folder, outprefix, fs: customFs });
        const injectedRes = await injectedBuild({ name: 'solar', def: outprefix + 'def.yaml' }, spec, {});
        node_assert_1.default.strictEqual(injectedRes.ctx.fsInjected, true);
        node_assert_1.default.strictEqual(injectedRes.ctx.work.guideAontuFs, true, 'an explicitly supplied fs (e.g. memfs) must still be forwarded');
    });
    (0, node_test_1.test)('guide-solar', async () => {
        const outprefix = 'solar-1.0.0-openapi-3.0.0-';
        const folder = __dirname + '/../test/solar';
        const build = await apidef_1.ApiDef.makeBuild({
            folder,
            debug: 'debug',
            outprefix,
        });
        const bres = await build({
            name: 'solar',
            def: outprefix + 'def.yaml'
        }, {
            spec: {
                base: __dirname + '/../test/solar',
                buildargs: {
                    apidef: {
                        ctrl: {
                            step: {
                                parse: true,
                                guide: true,
                                transformers: false,
                                builders: false,
                                generate: false,
                            }
                        }
                    }
                }
            }
        }, {});
        node_assert_1.default.deepStrictEqual(bres.guide.entity, SOLAR_GUIDE.entity);
        node_assert_1.default.deepStrictEqual(bres.guide.metrics.count.entity, SOLAR_GUIDE.metrics.count.entity);
        node_assert_1.default.deepStrictEqual(bres.guide.metrics.count.path, SOLAR_GUIDE.metrics.count.path);
        node_assert_1.default.deepStrictEqual(bres.guide.metrics.count.method, SOLAR_GUIDE.metrics.count.method);
    });
    (0, node_test_1.test)('guide-compound-key-load', async () => {
        const folder = __dirname + '/../test/compound';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'compound', def: 'compound-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: false,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        const ops = Object.keys(bres.guide.entity.repo.path['/repos/{owner}/{repo}'].op);
        node_assert_1.default.ok(ops.includes('load'), 'GET /repos/{owner}/{repo} did not classify as load');
        node_assert_1.default.ok(!ops.includes('list'), 'GET /repos/{owner}/{repo} wrongly classified as list');
    });
    (0, node_test_1.test)('guide-verb-on-parent', async () => {
        const folder = __dirname + '/../test/verb';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'verb', def: 'verb-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const gents = Object.keys(bres.guide.entity).sort();
        node_assert_1.default.deepStrictEqual(gents, ['note', 'thing'], 'expected thing + note only, got ' + gents.join(','));
        const merge = bres.guide.entity.thing.path['/things/{thing_number}/merge'];
        node_assert_1.default.ok(null != merge, 'merge path did not join thing');
        node_assert_1.default.deepStrictEqual(Object.keys(merge.action ?? {}), ['merge']);
        node_assert_1.default.deepStrictEqual(Object.keys(merge.op).sort(), ['load', 'update']);
        node_assert_1.default.strictEqual(merge.rename.param.thing_number?.target ?? merge.rename.param.thing_number, 'id');
        const item = bres.guide.entity.thing.path['/things/{thing_number}'];
        node_assert_1.default.strictEqual(item.rename.param.thing_number?.target ?? item.rename.param.thing_number, 'id');
        // The nested collection is still its own entity, with its parent key kept.
        const notes = bres.guide.entity.note.path['/things/{thing_number}/notes'];
        node_assert_1.default.ok(null != notes, 'nested collection lost');
        node_assert_1.default.ok(null == notes.action || 0 === Object.keys(notes.action).length, 'nested collection wrongly became an action');
        // Model: PATCH promoted to update; the merge PUT rides along as an action point.
        const thing = bres.apimodel.main.kit.entity.thing;
        node_assert_1.default.strictEqual(thing.op.patch, undefined, 'patch should have been promoted');
        const update = thing.op.update.points.map((pt) => [pt.m, pt.o, pt.q.$action]);
        node_assert_1.default.deepStrictEqual(update, [
            ['PATCH', '/things/{thing_number}', undefined],
            ['PUT', '/things/{thing_number}/merge', 'merge'],
        ]);
        const load = thing.op.load.points.map((pt) => [pt.m, pt.o, pt.q.$action]);
        node_assert_1.default.deepStrictEqual(load.sort(), [
            ['GET', '/things/{thing_number}', undefined],
            ['GET', '/things/{thing_number}/merge', 'merge'],
        ]);
        // Both item and verb points address the thing by the renamed key.
        for (const pt of [...thing.op.update.points, ...thing.op.load.points]) {
            const names = (pt.g.params ?? []).map((a) => a.n);
            node_assert_1.default.ok(names.includes('id') && !names.includes('thing_number'), pt.o + ' params ' + names.join(','));
        }
    });
    // The Go port pins the same renames in TestGuideRenameGuards.
    (0, node_test_1.test)('guide-rename-guards', async () => {
        const folder = __dirname + '/../test/rename-guard';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'rename-guard', def: 'rename-guard-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: false,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const paths = {};
        for (const ent of Object.values(bres.guide.entity))
            Object.assign(paths, ent.path);
        const renames = (path) => Object.fromEntries(Object.entries(paths[path].rename?.param ?? {})
            .map(([k, v]) => [k, v?.target ?? v]));
        // Each `revisions` parent would rename its key to `revision_id`; the later one keeps its name.
        node_assert_1.default.deepStrictEqual(renames('/things/{thing_id}/revisions/{recipe_revision}' +
            '/packages/{package_ref}/revisions/{package_revision}/files/{file_name}'), { file_name: 'id', package_ref: 'package_id', recipe_revision: 'revision_id' });
        // `2fa_id` is not an identifier, so `code` keeps its name.
        node_assert_1.default.deepStrictEqual(renames('/things/{thing_id}/2fa/{code}/checks/{check_id}'), { check_id: 'id' });
    });
    (0, node_test_1.test)('guide-verb-on-parent-edges', async () => {
        const folder = __dirname + '/../test/verb-edge';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'verb-edge', def: 'verb-edge-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const gents = bres.guide.entity;
        // The verb joins the entity the item's GET returns, not the one that
        // sorts first (`ack` < `widget`), and the key spelling does not matter.
        const merge = gents.widget?.path['/widgets/{widget_number}/merge'];
        node_assert_1.default.ok(null != merge, 'merge did not join widget: ' + Object.keys(gents).join(','));
        node_assert_1.default.deepStrictEqual(Object.keys(merge.action ?? {}), ['merge']);
        node_assert_1.default.strictEqual(merge.rename.param.widget_number?.target ?? merge.rename.param.widget_number, 'id');
        node_assert_1.default.ok(null == gents.ack?.path['/widgets/{widget_number}/merge'], 'merge wrongly joined ack');
        // The list joins it too, beside the load that answers with its record.
        node_assert_1.default.ok(null != gents.widget?.path['/widgets'], 'the list did not join widget');
        node_assert_1.default.ok(null == gents.ack?.path['/widgets'], 'the list wrongly joined ack');
        // A create-only nested collection that nothing reads is a command on the
        // widget: it joins it as a create, the literal as written its action.
        node_assert_1.default.ok(null == gents.label, 'labels kept an entity of its own');
        const labels = gents.widget.path['/widgets/{id}/labels'];
        node_assert_1.default.deepStrictEqual(Object.keys(labels.op), ['create']);
        node_assert_1.default.deepStrictEqual(Object.keys(labels.action ?? {}), ['labels']);
        // So is one whose response component wraps the literal's words.
        node_assert_1.default.ok(null == gents.access_key, 'access_keys kept an entity of its own');
        const aks = gents.widget.path['/widgets/{id}/access_keys'];
        node_assert_1.default.deepStrictEqual(Object.keys(aks.op), ['create']);
        node_assert_1.default.deepStrictEqual(Object.keys(aks.action ?? {}), ['access_keys']);
        // A verb that suffixes its parent's name is still recorded as an action.
        const archive = gents.email_archive?.path['/email-archives/{email_archive_id}/archive'];
        node_assert_1.default.ok(null != archive, 'archive did not join email_archive: ' + Object.keys(gents).join(','));
        node_assert_1.default.deepStrictEqual(Object.keys(archive.action ?? {}), ['archive']);
        node_assert_1.default.strictEqual(archive.rename.param.email_archive_id?.target
            ?? archive.rename.param.email_archive_id, 'id');
        const ea = bres.apimodel.main.kit.entity.email_archive;
        const archivePt = ea.op.update.points.find((pt) => pt.o.endsWith('/archive'));
        node_assert_1.default.strictEqual(archivePt?.q?.$action, 'archive');
    });
    // One page wrapper serves both collections through a shared response. Counted
    // per use it is frequent, so each list takes its name from its path.
    (0, node_test_1.test)('guide-shared-wrapper', async () => {
        const folder = __dirname + '/../test/shared-wrapper';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'shared-wrapper', def: 'shared-wrapper-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const ops = Object.fromEntries(Object.keys(entities).sort()
            .map((name) => [name, Object.keys(entities[name].op ?? {}).sort()]));
        // One record answered by several collections is one entity; the literal
        // of each collection is the action that picks its path.
        node_assert_1.default.deepStrictEqual(ops, {
            taxon: ['list', 'load'],
        });
        const actions = Object.fromEntries(Object.keys(bres.guide.entity.taxon.path).sort()
            .map((path) => [path, Object.keys(bres.guide.entity.taxon.path[path].action ?? {}).sort()]));
        node_assert_1.default.deepStrictEqual(actions, {
            '/domain': ['domain'],
            '/domain/{domain_id}/kingdom/{id}': ['kingdom'],
            '/domain/{id}': ['domain'],
            '/domain/{id}/kingdom': ['kingdom'],
        });
        const points = (op) => entities.taxon.op[op].points
            .map((p) => (p.q?.$action ?? '-') + ' ' + p.co.id).sort();
        node_assert_1.default.deepStrictEqual(points('load'), ['domain GET /domain/{id}', 'kingdom GET /domain/{domain_id}/kingdom/{id}']);
        node_assert_1.default.deepStrictEqual(points('list'), ['domain GET /domain', 'kingdom GET /domain/{id}/kingdom']);
    });
    // An envelope never names its entity; the item it carries is judged instead,
    // so each list of the rare shared page keeps its path's name. No envelope:
    // a record with one nested object, a list beside other data (census), a
    // wrapper an operation does not unwrap (crew members, returned whole by a
    // create; the vault's 201), an item another wrapper carries too (metrics).
    (0, node_test_1.test)('guide-envelope', async () => {
        const folder = __dirname + '/../test/envelope';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'envelope', def: 'envelope-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const ops = Object.fromEntries(Object.keys(entities).sort()
            .map((name) => [name, Object.keys(entities[name].op ?? {}).sort()]));
        node_assert_1.default.deepStrictEqual(ops, {
            // One record, but a page and an item on unrelated routes stay apart.
            artwork: ['load'],
            census: ['list'],
            // A sub-path read and written whole is a resource of its own.
            crew_member: ['create', 'load'],
            deposit: ['create'],
            fossil: ['load'],
            gallery: ['list'],
            greenhouse: ['create', 'load'],
            kennel: ['create'],
            // Its 200 has no JSON schema, and still decides over the 201 list.
            ledger: ['load'],
            observation: ['list'],
            package: ['load'],
            sample: ['load'],
            site: ['load'],
            // A page and a single item beneath its route are one resource.
            tally: ['create', 'list'],
            // The record several collections answer, each collection an action.
            taxon: ['create', 'list', 'load', 'update'],
            token: ['load'],
        });
        const listpt = entities.observation.op.list.points[0];
        node_assert_1.default.strictEqual(listpt.o, '/{year}/observation');
        node_assert_1.default.ok(null != entities.observation.fields.observedAt, 'observation fields not unwrapped: ' + Object.keys(entities.observation.fields));
        // A record with one nested object reads the record, not the object.
        node_assert_1.default.strictEqual(entities.fossil.op.load.points[0].t.res, '`body`');
        // A response that is the entity's own component reads the record, though
        // one of its properties is named after the entity.
        node_assert_1.default.strictEqual(entities.greenhouse.op.load.points[0].t.res, '`body`');
        // A body wraps the record under the entity's name only when that is all
        // it holds.
        node_assert_1.default.strictEqual(entities.greenhouse.op.create.points[0].t.req, '`reqdata`');
        node_assert_1.default.deepStrictEqual(entities.kennel.op.create.points[0].t.req, { kennel: '`reqdata`' });
        // Such a body gives the fields of the record it wraps, not the wrapper,
        // and the create's answer, its 201, gives the record's own.
        node_assert_1.default.deepStrictEqual(Object.keys(entities.kennel.fields).sort(), ['breed', 'id', 'name']);
    });
    // Lob's shape: a page composed with allOf, whose records are a oneOf of
    // objects, so the fields are those of each, read through the same `data`. A
    // composed record keeps its one object (owner), also where that object is
    // declared beside the parts, as Azure's resources do (plan), and a page may
    // hold a count beside its records (notes).
    (0, node_test_1.test)('guide-allof-envelope', async () => {
        const folder = __dirname + '/../test/allof-envelope';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'allof-envelope', def: 'allof-envelope-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const res = (ent, op) => entities[ent].op[op].points[0].t.res;
        node_assert_1.default.strictEqual(res('address', 'list'), '`body.data`');
        node_assert_1.default.strictEqual(res('address', 'load'), '`body`');
        node_assert_1.default.strictEqual(res('address', 'remove'), '`body`');
        node_assert_1.default.strictEqual(res('owner', 'load'), '`body`');
        node_assert_1.default.strictEqual(res('note', 'list'), '`body.data`');
        node_assert_1.default.strictEqual(res('plan', 'list'), '`body.value`');
        node_assert_1.default.strictEqual(res('plan', 'load'), '`body`');
        node_assert_1.default.strictEqual(res('plan', 'update'), '`body`');
        node_assert_1.default.deepStrictEqual(Object.keys(entities.address.fields), [
            'address_country', 'address_line1', 'address_zip', 'id', 'name',
        ]);
        node_assert_1.default.deepStrictEqual(Object.keys(entities.owner.fields), ['id', 'name', 'settings']);
        node_assert_1.default.deepStrictEqual(Object.keys(entities.plan.fields), ['id', 'location', 'name', 'properties', 'type']);
    });
    // Maxio wraps every record under the name of its type, in lists too, so
    // each item of a list holds one record. The list reads each item's record
    // through a struct transform, and the wrapper's key is no field. An item
    // holding more than the record, as an invoice beside its links, is whole.
    (0, node_test_1.test)('guide-item-envelope', async () => {
        const folder = __dirname + '/../test/item-envelope';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'item-envelope', def: 'item-envelope-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const res = (ent, op) => entities[ent].op[op].points[0].t.res;
        node_assert_1.default.deepStrictEqual(res('customer', 'list'), ['`$EACH`', 'body', { '`$MERGE`': '`.customer`' }]);
        node_assert_1.default.strictEqual(res('customer', 'load'), '`body.customer`');
        node_assert_1.default.ok(Fs.readFileSync(folder + '/guide/base-guide.aontu', 'utf8').includes('op: list: transform: res: *["`$EACH`","body",{"`$MERGE`":"`.customer`"}]|top'));
        node_assert_1.default.strictEqual(res('invoice', 'list'), '`body`');
        node_assert_1.default.deepStrictEqual(Object.keys(entities.customer.fields), ['email', 'first_name', 'id', 'last_name']);
    });
    // The list's transform is a default of the base guide, which the entry
    // guide overrides as it does a path.
    (0, node_test_1.test)('guide-item-envelope-overlay', async () => {
        const Os = require('node:os');
        const Path = require('node:path');
        const def = 'item-envelope-def.json';
        const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-item-'));
        const folder = Path.join(dir, 'model');
        Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
        Fs.mkdirSync(Path.join(dir, 'def'));
        Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def));
        Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), [
            '@"@voxgig/apidef/model/guide.aontu"',
            '@"./base-guide.aontu"',
            'guide: entity: customer: path: "/customers.json": op: list: transform: res: "`body.data`"',
            '',
        ].join('\n'));
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'item-envelope', def }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        const basepath = Path.join(folder, 'guide', 'base-guide.aontu');
        const baseguide = Fs.existsSync(basepath) ? Fs.readFileSync(basepath, 'utf8') : '';
        Fs.rmSync(dir, { recursive: true, force: true });
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        node_assert_1.default.ok(baseguide.includes('op: list: transform: res: *["`$EACH`","body",{"`$MERGE`":"`.customer`"}]|top'), 'base guide lacks the list default:\n' + baseguide);
        node_assert_1.default.strictEqual(bres.apimodel.main.kit.entity.customer.op.list.points[0].t.res, '`body.data`');
    });
    // A wrapper whose suffix was cleaned away to name the entity is still the
    // wrapper, so the record is read by the entity's name. The entity's own
    // component is the record, though one of its properties shares the name.
    (0, node_test_1.test)('guide-wrapper-name', async () => {
        const folder = __dirname + '/../test/wrapper-name';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'wrapper-name', def: 'wrapper-name-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        node_assert_1.default.strictEqual(entities.hive.op.load.points[0].t.res, '`body.hive`');
        node_assert_1.default.strictEqual(entities.garden.op.load.points[0].t.res, '`body`');
    });
    // A composed scalar is a scalar: an id described in an allOf (thing) or
    // written as a union (badge) is not an envelope around the record, a
    // described name is not a wrapper (label), and a described value beside a
    // page's records does not stop the page from unwrapping them (sample).
    (0, node_test_1.test)('guide-composed-scalar', async () => {
        const folder = __dirname + '/../test/composed-scalar';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'composed-scalar', def: 'composed-scalar-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const point = (ent, op) => entities[ent]?.op[op]?.points[0];
        node_assert_1.default.strictEqual(point('thing', 'load')?.t.res, '`body`');
        node_assert_1.default.strictEqual(point('badge', 'load')?.t.res, '`body`');
        node_assert_1.default.strictEqual(point('label', 'load')?.t.res, '`body`');
        node_assert_1.default.strictEqual(point('label', 'create')?.t.res, '`body`');
        node_assert_1.default.strictEqual(point('label', 'create')?.t.req, '`reqdata`');
        node_assert_1.default.strictEqual(point('sample', 'list')?.t.res, '`body.data`');
        // The fields are the record's, not those of a value it holds.
        node_assert_1.default.deepStrictEqual(Object.keys(entities.thing.fields).sort(), ['id', 'status']);
        node_assert_1.default.deepStrictEqual(Object.keys(entities.badge.fields).sort(), ['id', 'status']);
        node_assert_1.default.deepStrictEqual(Object.keys(entities.label.fields).sort(), ['color', 'id', 'label']);
    });
    // A page with no data of its own reads its one list of records past a list
    // of scalars (metric) or an object (notification, preference), composed or
    // not (branch), and so does one with a state of its own beside its one list
    // (rollup). A create that
    // only an Accepted response answers reads its envelope as the load does.
    (0, node_test_1.test)('guide-page-side', async () => {
        const folder = __dirname + '/../test/page-side';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'page-side', def: 'page-side-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const res = (ent, op) => entities[ent]?.op[op]?.points[0].t.res;
        node_assert_1.default.strictEqual(res('metric', 'list'), '`body.data`');
        node_assert_1.default.strictEqual(res('notification', 'list'), '`body.data`');
        node_assert_1.default.strictEqual(res('preference', 'list'), '`body.workflows`');
        node_assert_1.default.strictEqual(res('rollup', 'list'), '`body.statuses`');
        node_assert_1.default.strictEqual(res('branch', 'list'), '`body.branches`');
        node_assert_1.default.strictEqual(res('job', 'create'), '`body.data`');
        node_assert_1.default.strictEqual(res('job', 'load'), '`body.data`');
        node_assert_1.default.strictEqual(res('timeline', 'list'), '`body.results`');
        node_assert_1.default.strictEqual(res('document', 'load'), '`body.data`');
        node_assert_1.default.deepStrictEqual(Object.keys(entities.document.fields).sort(), ['id', 'title']);
        // An `info` object beside one record is its metadata, as `meta` is.
        node_assert_1.default.strictEqual(res('character', 'list'), '`body.data`');
        node_assert_1.default.strictEqual(res('character', 'load'), '`body.data`');
        node_assert_1.default.deepStrictEqual(Object.keys(entities.character.fields).sort(), ['_id', 'name']);
        node_assert_1.default.deepStrictEqual(entities.character.id, { name: 'id', field: '_id' });
        // With no read beside it, the fields come from the Accepted answer too.
        node_assert_1.default.strictEqual(res('export', 'create'), '`body.data`');
        node_assert_1.default.deepStrictEqual(Object.keys(entities.export.fields).sort(), ['format', 'id', 'state', 'url']);
    });
    // A response composed with allOf carries the record under the entity's name
    // beside its other parts (project), while an entity's own composed component
    // is the record, though one of its parts shares the entity's name (widget).
    (0, node_test_1.test)('guide-composed-part', async () => {
        const folder = __dirname + '/../test/composed-part';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'composed-part', def: 'composed-part-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const res = (ent, op) => entities[ent]?.op[op]?.points[0].t.res;
        node_assert_1.default.strictEqual(res('project', 'create'), '`body.project`');
        node_assert_1.default.strictEqual(res('project', 'load'), '`body.project`');
        node_assert_1.default.strictEqual(res('project', 'update'), '`body.project`');
        node_assert_1.default.strictEqual(res('project', 'remove'), '`body.project`');
        node_assert_1.default.strictEqual(res('widget', 'load'), '`body`');
    });
    // A list reads its records, past an object named for the entity beside
    // them: a quote beside its episodes, or the competition a page of its
    // matches repeats. A list under the entity's name, and a load, still
    // unwrap to it.
    (0, node_test_1.test)('guide-list-records', async () => {
        const folder = __dirname + '/../test/list-records';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'list-records', def: 'list-records-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const res = (ent, op, path) => entities[ent]?.op[op]?.points.find((pt) => pt.o === path)?.t.res;
        node_assert_1.default.strictEqual(res('quote', 'list', '/quote/random'), '`body.episodes`');
        node_assert_1.default.strictEqual(res('competition', 'list', '/competitions/{id}/matches'), '`body.matches`');
        node_assert_1.default.strictEqual(res('competition', 'list', '/competitions/{id}/teams'), '`body.teams`');
        node_assert_1.default.strictEqual(res('scorer', 'list', '/competitions/{id}/scorers'), '`body.scorers`');
        node_assert_1.default.strictEqual(res('note', 'list', '/notes'), '`body.note`');
        node_assert_1.default.strictEqual(res('quote', 'load', '/quote/{id}'), '`body.quote`');
        node_assert_1.default.strictEqual(res('competition', 'load', '/competitions/{id}'), '`body`');
        // A route that ends in the object's name answers that object, beside any
        // lists of other records.
        node_assert_1.default.strictEqual(res('user_role', 'list', '/users/{id}/user-role'), '`body.user_role`');
        node_assert_1.default.strictEqual(res('user_role', 'list', '/user-roles'), '`body.data`');
        // Its fields are the records it reads, not the lists beside them.
        node_assert_1.default.strictEqual(res('user', 'list', '/users'), '`body.users`');
        node_assert_1.default.deepStrictEqual(Object.keys(entities.user.fields).sort(), ['email', 'id', 'name']);
    });
    // Apicurio tags every /well-known route WellKnown and its agent, MCP tool and
    // schema reads answer nothing, so each takes its collection's segment, after
    // the tag where a route outside it, before or after it, has that name or its
    // stored form, then a number while one has that too. An item route its
    // collection names counts only once named; a verb on one claims its segment.
    (0, node_test_1.test)('guide-well-known', async () => {
        const folder = __dirname + '/../test/well-known';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'well-known', def: 'well-known-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const paths = (ent, op) => (entities[ent]?.op[op]?.points ?? []).map((pt) => pt.o).sort();
        const disco = 'well_known_discovery_endpoints_for_agents_and_model_context';
        const search = 'artifact_search_endpoints_from_groups_and_versions_and_branches_and';
        const admin = 'registry_administration_endpoints_for_role_mappings_and_config';
        node_assert_1.default.deepStrictEqual(Object.keys(entities).sort(), ['aaa_gnt', 'aaa_kit', 'abc', 'agent', 'agent_card', 'artifact', search, search + '2',
            search + '3', 'bcd', 'cask', 'cde', 'crate', 'db', 'dbase', 'dbset', 'ds', 'dsx', 'dt',
            'dtn', 'du', 'dun', 'ef', 'efn', 'efn2', 'ent', 'gh', 'ghn', 'gnt', 'hive', 'ij', 'ijn',
            'kiln', 'kit', 'ledger', 'mcp_tool', 'nest', 'note', 'note2', 'oven', 'parcel', 'pot',
            'qq', 'qrs', 'qrs_admin_qrs', 'qrt', admin, admin + '2', 'repo', 'rr', 'sched',
            'schema', 'uv', 'uvn', 'vault', 'well_known_agent', 'well_known_cask',
            'well_known_crate', 'well_known_db', 'well_known_dbase', disco, disco + '2',
            disco + '3', 'well_known_ds', 'well_known_e', 'well_known_hive', 'well_known_ledger',
            'well_known_nest', 'well_known_nest2', 'well_known_qq', 'well_known_qq2',
            'well_known_repo', 'well_known_rr', 'well_known_rr2', 'widget', 'xy', 'xyn', 'zzz']);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note)
            .filter((note) => /same selector/.test(note)), []);
        node_assert_1.default.deepStrictEqual(paths('agent', 'load'), ['/well-known/agent.json']);
        node_assert_1.default.deepStrictEqual(paths('well_known_agent', 'list'), ['/well-known/agents']);
        node_assert_1.default.deepStrictEqual(paths('well_known_agent', 'load'), ['/well-known/agents/{groupId}/{artifactId}']);
        node_assert_1.default.deepStrictEqual(paths('mcp_tool', 'list'), ['/well-known/mcp-tools']);
        node_assert_1.default.deepStrictEqual(paths('mcp_tool', 'load'), ['/well-known/mcp-tools/{groupId}/{artifactId}']);
        node_assert_1.default.deepStrictEqual(paths('schema', 'load'), ['/well-known/schemas/{schemaType}/{version}']);
        node_assert_1.default.deepStrictEqual(paths('artifact', 'load'), ['/ids/contentIds/{contentId}', '/ids/globalIds/{globalId}']);
        node_assert_1.default.deepStrictEqual(paths('db', 'load'), ['/other/db']);
        node_assert_1.default.deepStrictEqual(paths('well_known_db', 'load'), ['/well-known/db', '/well-known/db/{id}']);
        node_assert_1.default.deepStrictEqual(paths('ledger', 'create'), ['/aaa/ledger/{id}/history']);
        node_assert_1.default.deepStrictEqual(paths('well_known_ledger', 'load'), ['/well-known/ledger/{id}']);
        node_assert_1.default.deepStrictEqual(paths('dbase', 'create'), ['/zzz/dbase/{id}/history']);
        node_assert_1.default.deepStrictEqual(paths('well_known_dbase', 'load'), ['/well-known/dbase', '/well-known/dbase/{id}']);
        node_assert_1.default.deepStrictEqual(paths('agent_card', 'load'), ['/well-known/agent-card.json']);
        node_assert_1.default.deepStrictEqual(paths('zzz', 'load'), ['/zzz/{id}/dbset']);
        node_assert_1.default.deepStrictEqual(paths('dbset', 'load'), ['/well-known/dbset/{id}']);
        node_assert_1.default.deepStrictEqual(paths('ds', 'load'), ['/aaa/ds/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_ds', 'load'), ['/well-known/ds/{id}']);
        node_assert_1.default.deepStrictEqual(paths('dtn', 'load'), ['/zzz/dtn']);
        node_assert_1.default.deepStrictEqual(paths('dt', 'load'), ['/well-known/dt/{id}']);
        node_assert_1.default.deepStrictEqual(paths('dun', 'load'), ['/aaa/dun']);
        node_assert_1.default.deepStrictEqual(paths('du', 'load'), ['/well-known/du/{id}']);
        node_assert_1.default.deepStrictEqual(paths('widget', 'load'), ['/zzz/vault/{id}']);
        node_assert_1.default.deepStrictEqual(paths('widget', 'create'), ['/zzz/vault/{id}/merge']);
        node_assert_1.default.deepStrictEqual(paths('vault', 'load'), ['/well-known/vault/{id}']);
        node_assert_1.default.deepStrictEqual(paths('repo', 'load'), ['/zzz/repo/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_repo', 'load'), ['/well-known/repo/{id}']);
        node_assert_1.default.deepStrictEqual(paths('cask', 'load'), ['/aaa/cask/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_cask', 'load'), ['/well-known/cask/{id}']);
        node_assert_1.default.deepStrictEqual(paths('parcel', 'load'), ['/crates/{id}']);
        node_assert_1.default.deepStrictEqual(paths('crate', 'load'), ['/zzz/crate/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_crate', 'load'), ['/well-known/crate/{id}']);
        node_assert_1.default.deepStrictEqual(paths('xy', 'load'), ['/zzz/xy']);
        node_assert_1.default.deepStrictEqual(paths('xyn', 'load'), ['/well-known/xyn/{id}']);
        node_assert_1.default.deepStrictEqual(paths('uv', 'load'), ['/aaa/uv']);
        node_assert_1.default.deepStrictEqual(paths('uvn', 'load'), ['/well-known/uvn/{id}']);
        node_assert_1.default.deepStrictEqual(paths('qq', 'load'), ['/aaa/qq']);
        node_assert_1.default.deepStrictEqual(paths('well_known_qq', 'load'), ['/well-known/qq/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_qq2', 'load'), ['/well-known/v2/qq/{id}']);
        node_assert_1.default.deepStrictEqual(paths('rr', 'load'), ['/aaa/rr']);
        node_assert_1.default.deepStrictEqual(paths('well_known_rr', 'load'), ['/zzz/well_known_rr/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_rr2', 'load'), ['/well-known/rr/{id}']);
        // Names compare in their stored form: Aaa's item route takes ent first,
        // which e is stored as, so WellKnown's takes its name, and in the other
        // order WellKnown's g takes gnt first. Only one letter is padded, so ef
        // and efn stay apart.
        node_assert_1.default.deepStrictEqual(paths('ent', 'load'), ['/aaa/ent/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_e', 'load'), ['/well-known/e/{id}']);
        node_assert_1.default.deepStrictEqual(paths('gnt', 'load'), ['/well-known/g/{id}']);
        node_assert_1.default.deepStrictEqual(paths('aaa_gnt', 'load'), ['/zzz/gnt/{id}']);
        node_assert_1.default.deepStrictEqual(paths('efn', 'load'), ['/aaa/efn/{id}']);
        node_assert_1.default.deepStrictEqual(paths('ef', 'load'), ['/well-known/ef/{id}']);
        node_assert_1.default.deepStrictEqual(paths('efn2', 'load'), ['/zzz/efn2/{id}']);
        node_assert_1.default.deepStrictEqual(paths('ghn', 'load'), ['/aaa/ghn/{id}']);
        node_assert_1.default.deepStrictEqual(paths('gh', 'load'), ['/well-known/gh/{id}']);
        node_assert_1.default.deepStrictEqual(paths('ij', 'load'), ['/well-known/ij/{id}']);
        node_assert_1.default.deepStrictEqual(paths('ijn', 'load'), ['/zzz/ijn/{id}']);
        // Past the stored length the number follows the stored form, where a cut
        // cannot drop it, and a verb on the item route joins it; a cut name stays
        // with a route claiming it that sorts after the item route.
        node_assert_1.default.deepStrictEqual(paths('abc', 'load'), ['/zzz/abc']);
        node_assert_1.default.deepStrictEqual(paths('bcd', 'load'), ['/lt/bcd/{id}']);
        node_assert_1.default.deepStrictEqual(paths(disco, 'load'), ['/aaa/' + disco]);
        node_assert_1.default.deepStrictEqual(paths(disco + '2', 'load'), ['/lt/abc/{id}']);
        node_assert_1.default.deepStrictEqual(paths(disco + '3', 'load'), ['/lt/v2/abc/{id}']);
        node_assert_1.default.deepStrictEqual(paths(search, 'load'), ['/lu/abc/{id}']);
        node_assert_1.default.deepStrictEqual(paths(search + '2', 'load'), ['/lu/v2/abc/{id}']);
        node_assert_1.default.deepStrictEqual(paths(search + '2', 'create'), ['/lu/v2/abc/{id}/merge']);
        node_assert_1.default.deepStrictEqual(paths(search + '3', 'load'), ['/lu/v3/abc/{id}']);
        node_assert_1.default.deepStrictEqual(paths(admin, 'load'), ['/zzz/' + admin]);
        node_assert_1.default.deepStrictEqual(paths(admin + '2', 'load'), ['/lv/abc/{id}']);
        node_assert_1.default.deepStrictEqual(paths('cde', 'load'), ['/lv/cde/{id}']);
        // A route under a collection nested in another is outside the outer one,
        // so the nested one, which sorts first, keeps the name it takes.
        node_assert_1.default.deepStrictEqual(paths('nest', 'load'), ['/aaa/nest']);
        node_assert_1.default.deepStrictEqual(paths('well_known_nest', 'load'), ['/well-known/nest/v2/nest/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_nest2', 'load'), ['/well-known/nest/{id}']);
        node_assert_1.default.deepStrictEqual(paths('hive', 'load'), ['/well-known/hive/v2/hive/{id}']);
        node_assert_1.default.deepStrictEqual(paths('well_known_hive', 'load'), ['/well-known/hive/{id}']);
        // A segment that is the tag's own name is not held by the routes the tag
        // names, so Note's collection keeps note beside its send, and a second
        // collection with that segment takes a number rather than note_note.
        node_assert_1.default.deepStrictEqual(paths('note', 'create'), ['/note/send', '/notes']);
        node_assert_1.default.deepStrictEqual(paths('note', 'load'), ['/notes/{id}']);
        node_assert_1.default.deepStrictEqual(paths('note', 'remove'), ['/notes/{id}']);
        node_assert_1.default.deepStrictEqual(paths('note2', 'load'), ['/v2/notes/{id}']);
        node_assert_1.default.deepStrictEqual(paths('sched', 'load'), ['/notes/sched']);
        node_assert_1.default.deepStrictEqual(paths('sched', 'remove'), ['/notes/sched/{id}']);
        // Bare where no route outside has the name: Kiln's item route takes its
        // collection's record, QrsAdmin's counts only once named, and Aaa's kit
        // takes its tag, since the verb on WellKnown's kit claims kit.
        node_assert_1.default.deepStrictEqual(paths('oven', 'load'), ['/kilns/{id}']);
        node_assert_1.default.deepStrictEqual(paths('pot', 'list'), ['/zzz/pots']);
        node_assert_1.default.deepStrictEqual(paths('pot', 'load'), ['/zzz/pots/{id}']);
        node_assert_1.default.deepStrictEqual(paths('kiln', 'load'), ['/well-known/kiln/{id}']);
        node_assert_1.default.deepStrictEqual(paths('qrs', 'load'), ['/well-known/qrs/{id}']);
        node_assert_1.default.deepStrictEqual(paths('qrs_admin_qrs', 'load'), ['/zzz/qrs/{id}']);
        node_assert_1.default.deepStrictEqual(paths('qrt', 'load'), ['/zzz/qrt/{id}']);
        node_assert_1.default.deepStrictEqual(paths('kit', 'load'), ['/well-known/kit/{id}']);
        node_assert_1.default.deepStrictEqual(paths('kit', 'create'), ['/well-known/kit/{id}/merge']);
        node_assert_1.default.deepStrictEqual(paths('aaa_kit', 'load'), ['/aaa/kit/{id}']);
    });
    // A trailing parameter under its entity's segment is the entity's key,
    // whatever the response component is called: a rare component named for
    // another view of it, or a tag on a write that answers with no component.
    (0, node_test_1.test)('guide-trailing-key', async () => {
        const folder = __dirname + '/../test/trailing-key';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'trailing-key', def: 'trailing-key-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const gents = bres.guide.entity;
        node_assert_1.default.deepStrictEqual(gents.runner_group.path['/orgs/{org}/runner-groups/{runner_group_id}'].rename.param, { org: 'org_id', runner_group_id: 'id' });
        node_assert_1.default.deepStrictEqual(gents.user.path['/user_groups/{id}/users/{uid}'].rename.param, { id: 'user_group_id', uid: 'id' });
        const entities = bres.apimodel.main.kit.entity;
        const params = (pt) => (pt.g.params ?? []).map((a) => a.or + '>' + a.n).sort();
        for (const op of ['load', 'update']) {
            node_assert_1.default.deepStrictEqual(params(entities.runner_group.op[op].points[0]), ['org>org_id', 'runner_group_id>id'], 'runner_group ' + op);
        }
        for (const op of ['create', 'remove']) {
            node_assert_1.default.deepStrictEqual(params(entities.user.op[op].points[0]), ['id>user_group_id', 'uid>id'], 'user ' + op);
        }
    });
    // A trailing parameter whose route answers a page of records filters a
    // list, and keeps its own name on every route of its path, unless another
    // route lists the component it answers with. A parameter before the segment
    // its entity is named for keys the parent. A record that declares `_id` and
    // no `id` is keyed by `_id`.
    (0, node_test_1.test)('guide-page-param', async () => {
        const folder = __dirname + '/../test/page-param';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'page-param', def: 'page-param-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const points = (ent) => Object.keys(entities[ent].op).sort().flatMap((op) => entities[ent].op[op].points.map((pt) => [op, pt.m, pt.o, pt.t.res,
            (pt.g?.params ?? []).map((a) => a.or + '>' + a.n).sort().join(',')].join(' ')));
        node_assert_1.default.deepStrictEqual(points('press_release'), ['list GET /press-releases/{currency} `body.data` currency>currency']);
        node_assert_1.default.deepStrictEqual(points('article'), ['list GET /news/{tagId} `body` tagId>tag_id']);
        node_assert_1.default.deepStrictEqual(points('agent'), ['list GET /agents/{id} `body` id>id']);
        node_assert_1.default.deepStrictEqual(points('data'), ['list GET /boxes/{boxId}/data/{sensorId} `body` boxId>box_id,sensorId>sensor_id']);
        node_assert_1.default.deepStrictEqual(points('repo'), [
            'create POST /repos/{owner} `body` owner>owner',
            'list GET /repos/{owner} `body.items` owner>owner',
        ]);
        node_assert_1.default.deepStrictEqual(points('team'), ['load GET /teams/{teamId} `body` teamId>id']);
        node_assert_1.default.deepStrictEqual(points('crew'), ['list GET /crews `body` ', 'load GET /crews/{crewId} `body` crewId>id']);
        // The menu answers no record of its own, so it is a view of the restaurant.
        node_assert_1.default.deepStrictEqual(points('restaurant'), [
            'load GET /restaurants/{id} `body` id>id',
            'load GET /restaurants/{id}/menu `body` id>id',
        ]);
        node_assert_1.default.deepStrictEqual(points('user_profile'), [
            'load GET /users/{userId}/profile `body` userId>user_id',
            'update PUT /users/{userId}/profile `body` userId>user_id',
        ]);
        node_assert_1.default.deepStrictEqual(points('id_info'), ['load GET /id/{id}/info `body` id>id']);
        for (const ent of ['press_release', 'data', 'repo', 'user_profile']) {
            node_assert_1.default.strictEqual(entities[ent].id, undefined, ent);
        }
        node_assert_1.default.deepStrictEqual(entities.box.id, { name: 'id', field: '_id' });
        node_assert_1.default.deepStrictEqual(Object.keys(entities.box.fields), ['_id', 'name']);
        node_assert_1.default.deepStrictEqual(entities.team.id, { name: 'id', field: 'id' });
        node_assert_1.default.deepStrictEqual(Object.keys(entities.press_release.fields), ['date', 'title', 'url']);
    });
    // A trailing parameter filters a map of records, and picks the record a
    // random route answers: it keys nothing, so no `id` is added for it.
    (0, node_test_1.test)('guide-filter-param', async () => {
        const folder = __dirname + '/../test/filter-param';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'filter-param', def: 'filter-param-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const points = (ent) => Object.keys(entities[ent].op).sort().flatMap((op) => entities[ent].op[op].points.map((pt) => [op, pt.m, pt.o,
            (pt.g?.params ?? []).map((a) => a.or + '>' + a.n).sort().join(',')].join(' ')));
        node_assert_1.default.deepStrictEqual(points('catalogue'), ['load GET /catalogue/{currency} currency>currency']);
        node_assert_1.default.deepStrictEqual(points('region'), ['load GET /regions/{country} country>country']);
        node_assert_1.default.deepStrictEqual(points('quote'), ['load GET /random/quote/{category} category>category']);
        node_assert_1.default.deepStrictEqual(points('joke'), ['load GET /random/joke/{category} category>category']);
        node_assert_1.default.deepStrictEqual(points('label'), ['load GET /labels/{lang} lang>id']);
        node_assert_1.default.deepStrictEqual(points('team'), ['load GET /teams/{teamId} teamId>id']);
        for (const ent of ['catalogue', 'region', 'quote']) {
            node_assert_1.default.strictEqual(entities[ent].id, undefined, ent);
        }
        node_assert_1.default.deepStrictEqual(Object.keys(entities.catalogue.fields), ['name', 'unit']);
        node_assert_1.default.deepStrictEqual(Object.keys(entities.region.fields), ['name', 'population']);
        node_assert_1.default.deepStrictEqual(Object.keys(entities.quote.fields), ['author', 'text']);
        node_assert_1.default.deepStrictEqual(entities.joke.id, { name: 'id', field: 'id' });
        node_assert_1.default.deepStrictEqual(Object.keys(entities.joke.fields), ['category', 'id', 'joke']);
        node_assert_1.default.deepStrictEqual(entities.team.id, { name: 'id', field: 'id' });
        // A classifier or a lookup verb picks the record without keying it, on a
        // path that only reads; the record keeps an identity it declares.
        const route = {};
        for (const ent of Object.values(entities)) {
            for (const [op, opdef] of Object.entries(ent.op)) {
                for (const pt of opdef.points) {
                    route[pt.m + ' ' + pt.o] = [op, (pt.g?.params ?? [])
                            .map((a) => a.or + '>' + a.n).sort().join(','), 'id=' + (ent.id?.field ?? '-')].join(' ');
                }
            }
        }
        for (const [point, want] of [
            ['GET /riddle/{category}', 'load category>category id=id'],
            ['GET /cat/{tag}', 'load tag>tag id=id'],
            ['GET /emoji/{group-name}', 'load group-name>group_name id=-'],
            ['GET /api/find/{name}', 'load name>name id=id'],
            ['GET /movies/search/{query}', 'load query>query id=-'],
            ['GET /pokemon/{name}', 'load name>id id=name'],
            ['GET /categories/{category}', 'load category>id id=id'],
            ['GET /settings/{type}', 'load type>id id=type'],
            ['PUT /settings/{type}', 'update type>id id=type'],
            ['GET /members/lookup/{member_id}', 'load member_id>id id=id'],
        ]) {
            node_assert_1.default.strictEqual(route[point], want, point);
        }
    });
    // The build reloads its model after a run that writes a file, so a
    // generation leaves the model it is given as it found it.
    (0, node_test_1.test)('generate-leaves-the-model', async () => {
        const folder = __dirname + '/../test/filter-param';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const model = { name: 'filter-param', def: 'filter-param-def.json' };
        const bres = await build(model, {
            spec: {
                base: folder,
                buildargs: { apidef: { ctrl: { step: {
                                parse: true, guide: true, transformers: true, builders: false, generate: false,
                            } } } },
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        node_assert_1.default.deepStrictEqual(model, { name: 'filter-param', def: 'filter-param-def.json' });
    });
    // A list keeps its page's total, cursor, has-more flag and next link beside
    // the records it reads, through the guide; an aggregate object has no page.
    (0, node_test_1.test)('guide-page-meta', async () => {
        const folder = __dirname + '/../test/page-meta';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'page-meta', def: 'page-meta-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const read = (ent, op) => entities[ent].op[op].points
            .map((pt) => ({ res: pt.t.res, page: pt.t.page ?? null }));
        node_assert_1.default.deepStrictEqual(read('email', 'list'), [{ res: '`body.data`',
                page: { cursor: '`body.next_cursor`', more: '`body.has_more`' } }]);
        node_assert_1.default.deepStrictEqual(read('form', 'list'), [{ res: '`body.items`',
                page: { total: '`body.total`', more: '`body.hasMore`', size: '`body.limit`' } }]);
        node_assert_1.default.deepStrictEqual(read('result', 'list'), [{ res: '`body.results`',
                page: { total: '`body.count`', next: '`body.next`' } }]);
        node_assert_1.default.deepStrictEqual(read('entry', 'list'), [{ res: '`body.entries`',
                page: { total: '`body.total`' } }]);
        node_assert_1.default.deepStrictEqual(read('order', 'list'), [{ res: '`body.data`', page: {
                    total: '`body.meta.total`', cursor: '`body.meta.next_cursor`', next: '`body.links.next`'
                } }]);
        node_assert_1.default.deepStrictEqual(read('course', 'list'), [{ res: '`body.data`', page: {
                    total: '`body.meta.totalItems`', next: '`body._links.next`',
                    pages: '`body.meta.totalPages`', size: '`body.meta.itemsPerPage`'
                } }]);
        node_assert_1.default.deepStrictEqual(read('node', 'list'), [{ res: '`body.nodes`', page: {
                    cursor: '`body.pageInfo.endCursor`', more: '`body.pageInfo.hasNextPage`'
                } }]);
        node_assert_1.default.deepStrictEqual(read('stat', 'load'), [{ res: '`body`', page: null }]);
    });
    // A literal that canonizes to nothing (`-`) names no entity and no
    // component: the key after it is not taken for the entity's own.
    (0, node_test_1.test)('guide-blank-segment', async () => {
        const folder = __dirname + '/../test/blank-segment';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'blank-segment', def: 'blank-segment-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const pathdesc = (path) => Object.values(bres.guide.entity)
            .map((ent) => ent.path[path]).find((pd) => null != pd);
        const idOf = (path) => Object.entries(pathdesc(path).rename?.param ?? {})
            .filter(([, target]) => 'id' === target).map(([orig]) => orig);
        node_assert_1.default.deepStrictEqual(idOf('/orders/-/{order_id}/lines/{line_id}'), ['line_id']);
        node_assert_1.default.deepStrictEqual(idOf('/orders/-/{order}/notes/{note_id}'), ['note_id']);
        node_assert_1.default.deepStrictEqual(idOf('/orders/-/{order_id}/refund'), []);
        node_assert_1.default.deepStrictEqual(Object.keys(pathdesc('/orders/-/{order_id}/refund').action ?? {}), []);
    });
    // An entity whose every operation is an access-token exchange is emitted
    // deactivated, never dropped; one exchange among other operations
    // (session) leaves its entity active. go/apidef_test.go reads the base
    // guide this writes.
    (0, node_test_1.test)('guide-auth-exchange', async () => {
        const folder = __dirname + '/../test/auth-exchange';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'auth-exchange', def: 'auth-exchange-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const gents = bres.guide.entity;
        node_assert_1.default.deepStrictEqual(Object.keys(gents).sort(), ['session', 'token', 'widget']);
        node_assert_1.default.strictEqual(gents.token.active, false);
        node_assert_1.default.notStrictEqual(gents.session.active, false);
        node_assert_1.default.notStrictEqual(gents.widget.active, false);
        const baseGuide = Fs.readFileSync(folder + '/guide/base-guide.aontu', 'utf8');
        node_assert_1.default.ok(baseGuide.includes([
            '  entity: token: {',
            '    # Deactivated by the heuristic (auth-exchange). Set `active: true`' +
                ' here in guide.aontu to generate it as an entity.',
            '    active: *false',
            '    path: "/auth/token": {',
        ].join('\n')), baseGuide);
        node_assert_1.default.strictEqual(baseGuide.split('active: *false').length, 2, baseGuide);
        const entities = bres.apimodel.main.kit.entity;
        const ops = Object.fromEntries(Object.keys(entities).sort()
            .map((name) => [name, Object.keys(entities[name].op ?? {}).sort()]));
        node_assert_1.default.deepStrictEqual(ops, {
            session: ['create', 'load'],
            widget: ['create', 'list', 'load', 'remove'],
        });
    });
    // A rare schema that several resources share yields to each path's name
    // (flag, counter, ack's variables). Not shared: a record with an id (memo),
    // a view beneath a co-sharing resource (stats/daily), item aliases (removal),
    // a name that different schemas would take (the manifests), and routes to
    // one name that no parameter tells apart (ack's secrets).
    (0, node_test_1.test)('guide-sharing', async () => {
        const folder = __dirname + '/../test/sharing';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'sharing', def: 'sharing-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path)
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        node_assert_1.default.deepStrictEqual(routes, {
            ack: [
                'PUT /orgs/{org}/actions/secrets/{name}',
                'PUT /orgs/{org}/dependabot/secrets/{name}',
            ],
            counter: ['GET /stats/daily'],
            enforce_admin: ['GET /settings/enforce_admins'],
            job: ['GET /jobs', 'GET /jobs/{id}', 'POST /jobs/{id}/rerun'],
            metric: ['GET /metrics'],
            memo: ['GET /notes', 'GET /notes/{id}', 'GET /users/{uid}/starred_notes'],
            // A literal opening with a verb word is a verb on the resource up the
            // path, whatever component it answers with.
            package: ['GET /packages/{pid}/digest', 'GET /packages/{pid}/download_urls'],
            recipe: ['GET /recipes/{rid}/digest', 'GET /recipes/{rid}/download_urls'],
            removal: [
                'DELETE /accounts/{aid}/bank_accounts/{id}',
                'DELETE /accounts/{aid}/external_accounts/{id}',
            ],
            required_signature: ['GET /settings/required_signatures'],
            stat: ['GET /stats'],
            variable: ['POST /orgs/{org}/actions/variables'],
        });
        const rerun = bres.apimodel.main.kit.entity.job.op.create.points[0];
        node_assert_1.default.strictEqual(rerun.q?.$action, 'rerun');
        node_assert_1.default.deepStrictEqual(Object.keys(bres.guide.entity.package.path['/packages/{pid}/download_urls'].action), ['download_urls']);
    });
    // Asking whether a response schema declares an `id` reads the def and
    // leaves it as parsed: a node that references share stays one node, which
    // is what the field transform's union count sees.
    (0, node_test_1.test)('guide-sharing-reads-def', async () => {
        const folder = __dirname + '/../test/shared-node';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'shared-node', def: 'shared-node-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: false,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const reviews = (schema) => schema.properties.reviews.properties;
        const rule = bres.ctx.def.components.schemas.Rule;
        const put = bres.ctx.def.paths['/rules/{rule_id}'].put
            .responses['200'].content['application/json'].schema;
        for (const schema of [rule, put]) {
            node_assert_1.default.strictEqual(reviews(schema).dismiss.items.properties.owner, reviews(schema).bypass.items.properties.owner);
        }
    });
    // A path item's parameters, servers, summary, description and extension
    // keys are not methods, so they name no entity: /mirrors/{mirror_id} holds
    // no operation at all. go/apidef_test.go reads the base guide this writes.
    (0, node_test_1.test)('guide-path-item-keys', async () => {
        const folder = __dirname + '/../test/path-item-keys';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'path-item-keys', def: 'path-item-keys-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path)
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        node_assert_1.default.deepStrictEqual(routes, {
            crate: ['DELETE /crates/{crate_id}', 'GET /crates/{crate_id}'],
            release: ['GET /crates/{crate_id}/versions/{version_id}'],
        });
        const entities = bres.apimodel.main.kit.entity;
        node_assert_1.default.deepStrictEqual(Object.keys(entities).sort(), ['crate', 'release']);
        node_assert_1.default.deepStrictEqual(entities.release.relations.ancestors, [[{ kind: 'param', entity: 'crate' }]]);
        // The path item's servers reach its points.
        for (const opname of ['load', 'remove']) {
            node_assert_1.default.deepStrictEqual(entities.crate.op[opname].points[0].sv, [{ url: 'https://crates.example.com/api' }]);
        }
        node_assert_1.default.strictEqual(entities.release.op.load.points[0].sv, undefined);
    });
    // The base guide already carries a collection path on the entity that owns
    // its items: /keys is named for its component, /keys/{key_id} for its tag.
    // The component's entity, left with no path, is dropped from the guide and
    // the model. go/apidef_test.go reads the base guide this writes.
    (0, node_test_1.test)('guide-collection-merge', async () => {
        const folder = __dirname + '/../test/collection-merge';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'collection-merge', def: 'collection-merge-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path ?? {})
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        node_assert_1.default.deepStrictEqual(routes, {
            key: ['DELETE /keys/{key_id}', 'GET /keys', 'POST /keys'],
        });
        node_assert_1.default.deepStrictEqual(Object.keys(bres.apimodel.main.kit.entity), ['key']);
    });
    // guide.aontu gives /keys back to the entity its record named, emptied by
    // the merge, or to a new one. go/apidef_test.go mirrors this case.
    // An API that keeps older versions of a route beside the current one. The
    // highest version with an operation that is not deprecated is the route;
    // each other version is an action named for it, so it stays reachable.
    (0, node_test_1.test)('guide-version-actions', async () => {
        const folder = __dirname + '/../test/version-actions';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'version-actions', def: 'version-actions-def.json' }, { spec: { base: folder, buildargs: { apidef: { ctrl: { step: {
                                parse: true, guide: true, transformers: true, builders: false, generate: false,
                            } } } } } }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const thing = bres.guide.entity.thing;
        const actions = Object.fromEntries(Object.keys(thing.path).sort()
            .map((path) => [path, Object.keys(thing.path[path].action ?? {}).sort()]));
        node_assert_1.default.deepStrictEqual(actions, {
            '/v1/things': ['v1'],
            '/v1/things/{id}': ['v1'],
            '/v2/things': [],
            '/v2/things/{id}': ['v2'],
            '/v2/things/{id}/actions/archive': ['archive_v2'],
            '/v3/things/{id}': [],
            '/v3/things/{id}/actions/archive': ['archive'],
        });
        const points = (op) => bres.apimodel.main.kit.entity.thing.op[op].points
            .map((p) => (p.q?.$action ?? '-') + ' ' + p.co.id).sort();
        node_assert_1.default.deepStrictEqual(points('load'), ['- GET /v3/things/{id}', 'v1 GET /v1/things/{id}', 'v2 GET /v2/things/{id}']);
        node_assert_1.default.deepStrictEqual(points('list'), ['- GET /v2/things', 'v1 GET /v1/things']);
        node_assert_1.default.deepStrictEqual(points('remove'), ['- DELETE /v3/things/{id}', 'v2 DELETE /v2/things/{id}']);
    });
    // A sub-resource's envelopes (CallRoutesShowAllowedCallerResultV2) fold to
    // its record (CallRouteAllowedCallerV2), and the DELETE that answers with
    // nothing joins the entity that reads its path, rather than its tag.
    (0, node_test_1.test)('guide-subresource-fold', async () => {
        const folder = __dirname + '/../test/subresource-fold';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'subresource-fold', def: 'subresource-fold-def.json' }, { spec: { base: folder, buildargs: { apidef: { ctrl: { step: {
                                parse: true, guide: true, transformers: true, builders: false, generate: false,
                            } } } } } }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path ?? {})
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        node_assert_1.default.deepStrictEqual(routes, {
            call_route: ['GET /v2/call_routes', 'GET /v2/call_routes/{id}'],
            call_route_allowed_caller: [
                'DELETE /v2/call_routes/{call_route_id}/allowed_callers/{id}',
                'GET /v2/call_routes/{call_route_id}/allowed_callers',
                'GET /v2/call_routes/{call_route_id}/allowed_callers/{id}',
                'POST /v2/call_routes/{call_route_id}/allowed_callers',
                'PUT /v2/call_routes/{call_route_id}/allowed_callers/{id}',
            ],
            call_route_option: [
                'DELETE /v2/call_routes/{call_route_id}/options/{id}',
                'GET /v2/call_routes/{call_route_id}/options/{id}',
            ],
        });
    });
    (0, node_test_1.test)('guide-same-path-join', async () => {
        const Os = require('node:os');
        const Path = require('node:path');
        const def = 'same-path-join-def.json';
        const step = {
            parse: true, guide: true, transformers: true, builders: false, generate: false,
        };
        const folder = __dirname + '/../test/same-path-join';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'same-path-join', def }, { spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } } }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const access = '/orgs/{org}/vault/repository-access';
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path ?? {})
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        node_assert_1.default.deepStrictEqual(routes, {
            secret: [
                'DELETE /orgs/{org}/vault/secrets/{secret_name}',
                'GET /orgs/{org}/vault/secrets',
                'GET /orgs/{org}/vault/secrets/{secret_name}',
            ],
            org: ['GET ' + access, 'PATCH ' + access],
            widget: ['DELETE /widgets/{widget_id}', 'GET /widgets/{widget_id}'],
        });
        node_assert_1.default.deepStrictEqual(Object.keys(bres.guide.entity.org.path[access].action ?? {}), ['vault_repository_access']);
        const org = bres.apimodel.main.kit.entity.org;
        node_assert_1.default.deepStrictEqual(Object.keys(org.fields).sort(), ['id']);
        for (const op of Object.values(org.op)) {
            for (const pt of op.points) {
                node_assert_1.default.equal(pt.q?.$action, 'vault_repository_access', pt.m + ' ' + pt.o);
            }
        }
        // A join is noted only where it changed the entity: the widget's own tag
        // already names the DELETE's entity.
        const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-join-'));
        const whyFolder = Path.join(dir, 'model');
        Fs.mkdirSync(Path.join(whyFolder, 'guide'), { recursive: true });
        Fs.mkdirSync(Path.join(dir, 'def'));
        Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def));
        Fs.copyFileSync(Path.join(folder, 'guide', 'guide.aontu'), Path.join(whyFolder, 'guide', 'guide.aontu'));
        const whyBuild = await apidef_1.ApiDef.makeBuild({ folder: whyFolder, why: { show: true } });
        const whyRes = await whyBuild({ name: 'same-path-join', def }, { spec: { base: whyFolder, buildargs: { apidef: { ctrl: { step } } } } }, {});
        const whyGuide = Fs.readFileSync(Path.join(whyFolder, 'guide', 'base-guide.aontu'), 'utf8');
        Fs.rmSync(dir, { recursive: true, force: true });
        node_assert_1.default.ok(whyRes.ok, 'why build failed: ' + whyRes.err?.message);
        const pathLine = (path) => whyGuide.split('\n').find((line) => line.includes('path: "' + path + '"')) ?? '';
        node_assert_1.default.match(pathLine(access), /same-path-tag=org\/GET/);
        // The vault tag is foreign to the secrets item, so the path noun names the
        // DELETE before any join could.
        node_assert_1.default.match(pathLine('/orgs/{org}/vault/secrets/{secret_name}'), /path-over-tag/);
        node_assert_1.default.doesNotMatch(pathLine('/orgs/{org}/vault/secrets/{secret_name}'), /same-path-tag/);
        node_assert_1.default.doesNotMatch(pathLine('/widgets/{widget_id}'), /same-path-tag/);
    });
    (0, node_test_1.test)('guide-collection-merge-overlay', async () => {
        const Os = require('node:os');
        const Path = require('node:path');
        const def = 'collection-merge-def.json';
        for (const owner of ['api_key', 'keyring']) {
            const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-merge-'));
            const folder = Path.join(dir, 'model');
            Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
            Fs.mkdirSync(Path.join(dir, 'def'));
            Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def));
            Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), [
                '@"@voxgig/apidef/model/guide.aontu"',
                '@"./base-guide.aontu"',
                'guide: entity: ' + owner + ': path: "/keys": op: {',
                '  create: method: "POST"',
                '  list: method: "GET"',
                '}',
                'guide: entity: key: path: "/keys": active: false',
                '',
            ].join('\n'));
            const build = await apidef_1.ApiDef.makeBuild({ folder });
            const bres = await build({ name: 'collection-merge', def }, {
                spec: {
                    base: folder,
                    buildargs: {
                        apidef: {
                            ctrl: { step: {
                                    parse: true, guide: true, transformers: true,
                                    builders: false, generate: false,
                                } }
                        }
                    }
                }
            }, {});
            Fs.rmSync(dir, { recursive: true, force: true });
            node_assert_1.default.ok(bres.ok, owner + ': build failed: ' + bres.err?.message);
            const entities = bres.apimodel.main.kit.entity;
            const routes = Object.fromEntries(Object.keys(entities).sort()
                .map((name) => [name, Object.entries(entities[name].op)
                    .flatMap(([opname, op]) => op.points.map((pt) => opname + ' ' + pt.m + ' ' + pt.o))
                    .sort()]));
            node_assert_1.default.deepStrictEqual(routes, {
                [owner]: ['create POST /keys', 'list GET /keys'],
                key: ['remove DELETE /keys/{key_id}'],
            }, owner);
        }
    });
    // Which entity an item route's methods and a collection's create take
    // from the records they answer with; a list joins its item however its
    // summary differs. go/apidef_test.go reads the base guide this writes.
    (0, node_test_1.test)('guide-item-record', async () => {
        const folder = __dirname + '/../test/item-record';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'item-record', def: 'item-record-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path ?? {})
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        const I = '/clusters/{cluster_name}/instances';
        node_assert_1.default.deepStrictEqual(routes, {
            starred: [
                'DELETE /user/starred/{owner}/{repo}',
                'GET /user/starred',
                'PUT /user/starred/{owner}/{repo}',
            ],
            // A record that wraps the literal's words, CiRunnerDetail around runner,
            // leaves the literal naming, so the registration joins it.
            runner: ['GET /runners', 'GET /runners/{runner_id}', 'POST /runners'],
            worker: ['GET /workers', 'GET /workers/{worker_id}', 'POST /workers'],
            instance: [
                'GET ' + I,
                'GET ' + I + '/{instance_id}',
                'PATCH ' + I + '/{instance_id}',
                'POST ' + I + '/{instance_id}/restart',
            ],
            domain: [
                'GET /mail/v1/domains',
                'GET /mail/v1/domains/{id}',
                'POST /mail/v1/domains',
            ],
            repo: ['GET /repos/{repo_id}', 'POST /repos/{repo_id}/forks'],
            export: ['GET /exports/{export_id}'],
            repository_invitation: [
                'DELETE /user/repository_invitations/{invitation_id}',
                'GET /user/repository_invitations',
                'PATCH /user/repository_invitations/{invitation_id}',
            ],
            simulation_run: [
                'GET /simulation_runs',
                'GET /simulation_runs/{run_id}',
                'POST /simulation_runs',
            ],
            team: ['GET /teams/{team_id}'],
            team_invitation: [
                'DELETE /user/team_invitations/{invitation_id}',
                'GET /user/team_invitations',
                'PATCH /user/team_invitations/{invitation_id}',
            ],
            thing: ['GET /things/{thing_id}', 'PATCH /things/{thing_id}'],
            widget: ['GET /widgets', 'GET /widgets/{widget_id}', 'POST /widgets'],
        });
        const renames = bres.guide.entity.repository_invitation
            .path['/user/repository_invitations/{invitation_id}'].rename.param;
        node_assert_1.default.deepStrictEqual({ ...renames }, { invitation_id: 'id' });
        const teamRenames = bres.guide.entity.team_invitation
            .path['/user/team_invitations/{invitation_id}'].rename.param;
        node_assert_1.default.deepStrictEqual({ ...teamRenames }, { invitation_id: 'id' });
    });
    // A create made only of actions on the record joins the entity's own
    // update. With no update to join it stays, and the build says so.
    (0, node_test_1.test)('guide-action-create', async () => {
        const folder = __dirname + '/../test/action-create';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'action-create', def: 'action-create-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entity = bres.apimodel.main.kit.entity;
        const points = (op) => (op?.points ?? []).map((pt) => [pt.m, pt.o, pt.q.$action]);
        node_assert_1.default.strictEqual(entity.domain.op.create, undefined, 'the revoke action still stands as a create');
        node_assert_1.default.deepStrictEqual(points(entity.domain.op.update), [
            ['PATCH', '/domains/{domain_id}', undefined],
            ['POST', '/domains/{domain_id}/revoke', 'revoke'],
        ]);
        // The moved point keeps what its guide op, still create's, says of it.
        node_assert_1.default.deepStrictEqual(entity.domain.op.update.points.map((pt) => pt.li), [undefined, false]);
        node_assert_1.default.deepStrictEqual(points(entity.token.op.create), [
            ['POST', '/tokens/{token_id}/revoke', 'revoke'],
        ]);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note), [
            "Create on entity=token has no route of its own, only the action revoke, so a create must name it with $action. Set the route's op in the guide if it is not a create.",
        ]);
    });
    // The request each point sends: placeholders beside other text in their
    // element, a parameter declared without `in`, and custom methods beside
    // their trailing-verb spelling. go/apidef_test.go reads the base guide this
    // writes and expects the same points.
    (0, node_test_1.test)('guide-request-paths', async () => {
        const folder = __dirname + '/../test/request-paths';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'request-paths', def: 'request-paths-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const args = (list) => (list ?? []).map((arg) => arg.n + ':' + arg.or).join(',');
        const entities = bres.apimodel.main.kit.entity;
        const points = Object.keys(entities).sort().flatMap((ename) => Object.keys(entities[ename].op).sort().flatMap((opname) => (entities[ename].op[opname]?.points ?? []).map((pt) => ename + '.' + opname + ' ' + pt.m + ' ' + pt.o +
            ' s=' + (pt.s ?? []).map((s) => null == s.var ? s.lit : '<' + s.var + '>').join('/') +
            ' params=' + args(pt.g?.params) + ' query=' + args(pt.g?.query) +
            ' exist=' + (pt.q?.exist ?? []).join(',') + ' action=' + (pt.q?.$action ?? ''))));
        node_assert_1.default.deepStrictEqual(points, REQUEST_PATHS_POINTS);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note), REQUEST_PATHS_WARNINGS);
    });
    // Each shape docs/reference/guide.md gives for collection paths: item,
    // composite key, a read before a tag's delete, a verb or composed page on
    // the same record, other records beneath the item, a split list and
    // create, and an item route that only writes, which takes the name the
    // list's record gives. go/apidef_test.go reads the base guide this writes.
    (0, node_test_1.test)('guide-collection-owner', async () => {
        const folder = __dirname + '/../test/collection-owner';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'collection-owner', def: 'collection-owner-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const routes = Object.fromEntries(Object.keys(bres.guide.entity).sort()
            .map((name) => [name, Object.entries(bres.guide.entity[name].path ?? {})
                .flatMap(([path, pd]) => Object.values(pd.op).map((op) => op.method + ' ' + path))
                .sort()]));
        node_assert_1.default.deepStrictEqual(routes, {
            star: ['DELETE /stars/{owner}/{repo}', 'GET /stars', 'PUT /stars/{owner}/{repo}'],
            catalog_bundle: ['GET /catalog/bundles', 'PUT /catalog/bundles/{bundle_id}'],
            gadget: [
                'DELETE /shop/gadgets/{gadget_id}', 'GET /shop/gadgets', 'GET /shop/gadgets/{gadget_id}',
                'POST /shop/gadgets',
            ],
            job: ['GET /jobs', 'POST /jobs/{job_id}/cancel'],
            org: ['GET /org'],
            plan: ['GET /plans'],
            purchase: ['GET /plans/{plan_id}/accounts'],
            report: ['GET /org/reports', 'POST /org/reports/{report_id}/rerun'],
            shop: ['GET /shop'],
            member: ['DELETE /teams/{team_id}', 'GET /teams', 'GET /teams/{team_id}'],
            token: ['GET /user/tokens', 'PUT /user/tokens/{slug}/refresh'],
            user: ['GET /user'],
        });
    });
    // One name for a parameter across an entity's operations: a parent key
    // keeps the specification's name, a name is never called `<parent>_id`, and
    // a read answering a page of an owner's records lists them by the owner.
    // go/apidef_test.go reads the base guide this writes.
    (0, node_test_1.test)('guide-param-names', async () => {
        const folder = __dirname + '/../test/param-names';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'param-names', def: 'param-names-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const selectors = Object.keys(entities).sort().flatMap((name) => Object.entries(entities[name].op).flatMap(([opname, op]) => op.points.map((pt) => name + '.' + opname + ' ' + pt.m + ' ' + pt.o +
            ' [' + pt.q.exist.join(',') + ']')))
            .sort();
        const C = '/orgs/{organization_name}/projects/{project_name}/containers';
        node_assert_1.default.deepStrictEqual(selectors, [
            'container.create POST ' + C + ' [organization_name,project_name]',
            'container.create POST ' + C + '/{container_name}/start' +
                ' [container_name,organization_name,project_name]',
            'container.list GET ' + C + ' [organization_name,project_name]',
            'container.load GET ' + C + '/{container_name} [id,organization_name,project_name]',
            'container.remove DELETE ' + C + '/{container_name} [id,organization_name,project_name]',
            'container.update PATCH ' + C + '/{container_name} [id,organization_name,project_name]',
            'instance.list GET ' + C + '/{container_name}/instances' +
                ' [container_name,organization_name,project_name]',
            'instance.load GET ' + C + '/{container_name}/instances/{instance_id}' +
                ' [container_name,id,organization_name,project_name]',
            'instance.update PATCH ' + C + '/{container_name}/instances/{instance_id}' +
                ' [container_name,id,organization_name,project_name]',
            'member.list GET /v1/teams/{team_slug}/members [team_slug]',
            'member.load GET /v1/teams/{team_slug}/members/{username} [id,team_slug]',
            'member.remove DELETE /v1/teams/{team_slug}/members/{username} [id,team_slug]',
            'repo.list GET /v1/repos/{owner} [owner]',
            'repo.load GET /v1/repos/{owner}/{name} [name,owner]',
        ]);
    });
    (0, node_test_1.test)('field-required-solar', async () => {
        const outprefix = 'solar-1.0.0-openapi-3.0.0-';
        const folder = __dirname + '/../test/solar';
        const build = await apidef_1.ApiDef.makeBuild({
            folder,
            debug: 'debug',
            outprefix,
        });
        const bres = await build({
            name: 'solar',
            def: outprefix + 'def.yaml'
        }, {
            spec: {
                base: __dirname + '/../test/solar',
                buildargs: {
                    apidef: {
                        ctrl: {
                            step: {
                                parse: true,
                                guide: true,
                                transformers: true,
                                builders: true,
                                generate: true,
                            }
                        }
                    }
                }
            }
        }, {});
        // console.log('BRES-KEYS', JSON.stringify(Object.keys(bres)))
        const planet = bres.apimodel.main.kit.entity.planet;
        const moon = bres.apimodel.main.kit.entity.moon;
        // Planet schema has required: [id, name, kind, diameter]
        const planetFields = {};
        for (const f of Object.values(planet.fields)) {
            planetFields[f.n] = f;
        }
        node_assert_1.default.strictEqual(planetFields.id.r, true);
        node_assert_1.default.strictEqual(planetFields.name.r, true);
        node_assert_1.default.strictEqual(planetFields.kind.r, true);
        node_assert_1.default.strictEqual(planetFields.diameter.r, true);
        // A property's `description` becomes the field's `short`. Every generated
        // per-entity table has a Description column, and every cell was blank
        // because nothing read this. Only Planet.diameter carries one in the
        // fixture, which is the point: the fields WITHOUT a description must not
        // acquire an invented one.
        node_assert_1.default.strictEqual(planetFields.diameter.sh, 'Mean equatorial diameter in kilometres.');
        node_assert_1.default.strictEqual(planetFields.id.sh, undefined);
        node_assert_1.default.strictEqual(planetFields.name.sh, undefined);
        node_assert_1.default.strictEqual(planetFields.kind.sh, undefined);
        // Moon schema has required: [id, name, planet_id, kind, diameter]
        const moonFields = {};
        for (const f of Object.values(moon.fields)) {
            moonFields[f.n] = f;
        }
        node_assert_1.default.strictEqual(moonFields.id.r, true);
        node_assert_1.default.strictEqual(moonFields.name.r, true);
        node_assert_1.default.strictEqual(moonFields.planet_id.r, true);
        node_assert_1.default.strictEqual(moonFields.kind.r, true);
        node_assert_1.default.strictEqual(moonFields.diameter.r, true);
    });
    (0, node_test_1.test)('query-verb-book', async () => {
        // RFC 10008 QUERY verb: a safe, idempotent read carrying its filter in the
        // request body. apidef maps it onto load/list. This fixture exercises a
        // `query:` operation on a collection path returning an array of Book, with
        // a separate BookQuery filter schema in the request body.
        const outprefix = 'query-book-';
        const folder = __dirname + '/../test/query';
        const build = await apidef_1.ApiDef.makeBuild({
            folder,
            debug: 'debug',
            outprefix,
        });
        const bres = await build({
            name: 'book',
            def: outprefix + 'def.yaml'
        }, {
            spec: {
                base: __dirname + '/../test/query',
                buildargs: {
                    apidef: {
                        ctrl: {
                            step: {
                                parse: true,
                                guide: true,
                                transformers: true,
                                builders: true,
                                generate: true,
                            }
                        }
                    }
                }
            }
        }, {});
        // The QUERY method is counted like any other method.
        node_assert_1.default.strictEqual(bres.guide.metrics.count.method, 2);
        // The collection QUERY is classified as a `list` op (array response),
        // carrying the QUERY method through to the guide.
        const bookGuide = bres.guide.entity.book;
        node_assert_1.default.ok(bookGuide, 'book entity discovered');
        node_assert_1.default.strictEqual(bookGuide.path['/api/book'].op.list.method, 'QUERY');
        // The QUERY method flows through to the model op point.
        const book = bres.apimodel.main.kit.entity.book;
        node_assert_1.default.strictEqual(book.op.list.points[0].m, 'QUERY');
        // The Book response schema supplies the entity fields...
        const fieldNames = Object.keys(book.fields).sort();
        node_assert_1.default.deepStrictEqual(fieldNames, ['author', 'id', 'title']);
        // ...and the QUERY filter body (BookQuery: q, page) must NOT leak into them.
        node_assert_1.default.ok(!fieldNames.includes('q'), 'filter field q must not leak');
        node_assert_1.default.ok(!fieldNames.includes('page'), 'filter field page must not leak');
    });
    (0, node_test_1.test)('full-solar', { skip: 'SOLAR_MODEL has drifted: field `req` and op `input`' }, async () => {
        const outprefix = 'solar-1.0.0-openapi-3.0.0-';
        const folder = __dirname + '/../test/solar';
        const build = await apidef_1.ApiDef.makeBuild({
            folder,
            debug: 'debug',
            outprefix,
            why: {
                show: false
            }
        });
        const modelSrcQ = `
# apidef test: ${outprefix}

name: solar

@"@voxgig/apidef/model/apidef.aontu"

def: '${outprefix}def.yaml'
`;
        const modelSrc = `
# apidef test: ${outprefix}

@"@voxgig/apidef/model/apidef.aontu"

name: solar

def: '${outprefix}def.yaml'

`;
        const modelinit = aontu.generate(modelSrc);
        const buildspec = {
            spec: {
                base: __dirname + '/../test/solar'
            }
        };
        const bres = await build(modelinit, buildspec, {});
        node_assert_1.default.strictEqual(bres.ok, true);
        const model = aontu.generate(`@"test/solar/solar.aontu"`, {
            base: __dirname + '/..'
        });
        node_assert_1.default.deepStrictEqual(model.main.kit, SOLAR_MODEL.main.kit);
    });
    // A FastAPI document: no servers, a version prefix, trailing slashes,
    // fastapi-pagination pages, a list wrapper holding a meta object, and one
    // holding the filters it was read with. Each list joins the record entity
    // its item route names, and reads its one list of records. The base URL
    // becomes a server variable.
    (0, node_test_1.test)('guide-fastapi', async () => {
        const folder = __dirname + '/../test/fastapi';
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'fastapi', def: 'fastapi-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        const entities = bres.apimodel.main.kit.entity;
        const ops = Object.fromEntries(Object.keys(entities).sort()
            .map((name) => [name, Object.keys(entities[name].op ?? {}).sort()]));
        node_assert_1.default.deepStrictEqual(ops, {
            insight: ['create', 'list', 'load', 'remove'],
            prompt: ['list', 'load'],
            tag: ['list', 'load'],
        });
        node_assert_1.default.strictEqual(entities.insight.op.list.points[0].o, '/api/v1/insights/');
        node_assert_1.default.strictEqual(entities.insight.op.list.points[0].t.res, '`body.items`');
        node_assert_1.default.strictEqual(entities.prompt.op.list.points[0].o, '/api/v1/prompts/');
        node_assert_1.default.strictEqual(entities.prompt.op.list.points[0].t.res, '`body.results`');
        node_assert_1.default.strictEqual(entities.tag.op.list.points[0].o, '/api/v1/tags/');
        node_assert_1.default.strictEqual(entities.tag.op.list.points[0].t.res, '`body.data`');
        const info = bres.apimodel.main.kit.info;
        node_assert_1.default.strictEqual(info.servers[0].url, '{base}');
        node_assert_1.default.ok(null != info.servers[0].variables?.base, 'the base variable is declared');
        node_assert_1.default.ok(bres.ctx.warn.history.some((w) => /no server URL/.test(w.note)), 'the missing server is a warning: ' + JSON.stringify(bres.ctx.warn.history));
    });
    (0, node_test_1.test)('server-option', async () => {
        const folder = __dirname + '/../test/fastapi';
        const build = await apidef_1.ApiDef.makeBuild({ folder, server: 'https://notebook.example.com/api' });
        const bres = await build({ name: 'fastapi', def: 'fastapi-def.json' }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        node_assert_1.default.strictEqual(bres.apimodel.main.kit.info.servers[0].url, 'https://notebook.example.com/api');
        node_assert_1.default.ok(!bres.ctx.warn.history.some((w) => /no server URL/.test(w.note)), 'a given server is not a warning');
    });
    // go/apidef_test.go mirrors this case.
    (0, node_test_1.test)('postman-server-variable', async () => {
        const Os = require('node:os');
        const Path = require('node:path');
        const def = 'postman-server-def.json';
        const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-postman-'));
        const folder = Path.join(dir, 'model');
        Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
        Fs.mkdirSync(Path.join(dir, 'def'));
        Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def));
        Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n');
        const build = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await build({ name: 'postman-server', def }, {
            spec: {
                base: folder,
                buildargs: {
                    apidef: {
                        ctrl: { step: {
                                parse: true, guide: true, transformers: true,
                                builders: false, generate: false,
                            } }
                    }
                }
            }
        }, {});
        Fs.rmSync(dir, { recursive: true, force: true });
        node_assert_1.default.ok(bres.ok, 'build failed: ' + bres.err?.message);
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.servers, [
            { url: 'http://{base_url}', variables: { base_url: { default: '' } } },
        ]);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note)
            .filter((note) => /double braces/.test(note)), ['server URL `http://{{base_url}}` writes its variables in Postman\'s double' +
                ' braces: taken as `http://{base_url}`']);
    });
    // Each source builds, or fails before any step with a message that starts
    // with its head and names the file. go/apidef_test.go mirrors the cases.
    async function definitionSources(cases) {
        const Os = require('node:os');
        const Path = require('node:path');
        for (const [name, src, head] of cases) {
            const def = name + '-def.json';
            const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-paths-'));
            const folder = Path.join(dir, 'model');
            Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
            Fs.mkdirSync(Path.join(dir, 'def'));
            Fs.writeFileSync(Path.join(dir, 'def', def), src);
            Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n');
            const build = await apidef_1.ApiDef.makeBuild({ folder });
            const bres = await build({ name: 'shop', def }, {
                spec: {
                    base: folder,
                    buildargs: {
                        apidef: {
                            ctrl: { step: {
                                    parse: true, guide: true, transformers: true,
                                    builders: false, generate: false,
                                } }
                        }
                    }
                }
            }, {});
            Fs.rmSync(dir, { recursive: true, force: true });
            if (null == head) {
                node_assert_1.default.ok(bres.ok, name + ': ' + bres.err?.message);
                continue;
            }
            node_assert_1.default.strictEqual(bres.ok, false, name);
            node_assert_1.default.deepStrictEqual(bres.steps, [], name);
            const message = String(bres.err?.message);
            node_assert_1.default.ok(message.startsWith(head), message);
            node_assert_1.default.ok(message.endsWith(def + ')'), message);
        }
    }
    const SHOP = '{"openapi":"3.0.3","info":{"title":"Shop","version":"1.0.0"},' +
        '"servers":[{"url":"https://example.com"}]';
    (0, node_test_1.test)('definition-without-paths', async () => {
        const none = '@voxgig/apidef: definition has no paths: ';
        await definitionSources([
            ['missing', SHOP + '}', none + '"paths" is missing ('],
            ['null', SHOP + ',"paths":null}', none + '"paths" is null, not an object ('],
            ['array', SHOP + ',"paths":[]}', none + '"paths" is an array, not an object ('],
            ['text', SHOP + ',"paths":"none"}', none + '"paths" is a string, not an object ('],
            ['empty', SHOP + ',"paths":{}}', null],
        ]);
    });
    // A source cut off anywhere fails, and a complete one builds however
    // leniently it is written.
    (0, node_test_1.test)('definition-cut-off', async () => {
        const cut = '@voxgig/apidef: definition ends with a bracket still open: ' +
            'the file looks cut off (';
        const open = '@voxgig/apidef: definition ends inside a string: ' +
            'the file looks cut off (';
        const path = '"paths":{"/shops/{id}":{"get":{"responses":' +
            '{"200":{"description":"a [shop] {"}}}}}';
        const get = SHOP + ',"paths":{"/shops/{id}":{"get":{';
        await definitionSources([
            ['after-paths', SHOP + ',"paths":', cut],
            ['paths-brace', SHOP + ',"paths":{', cut],
            ['mid-path', get + '"responses":', cut],
            ['in-string', get + '"summary":"a sho', open],
            ['after-backslash', get + '"summary":"a\\', open],
            // The parser refuses a key cut off inside its string before the check.
            ['in-key', SHOP + ',"paths":{"/shops/{i', '@voxgig/apidef: '],
            ['brackets-in-strings', SHOP + ',' + path + '}', null],
            ['escaped-quotes', SHOP.replace('"Shop"', '"say \\"hi\\" {"') + ',' + path + ',}', null],
            ['comments', SHOP + ', /* a { [ comment */ // and another {\n' + path + '}', null],
            ['trailing-commas', SHOP.replace('"}]', '"},]') + ',' + path + ',}', null],
            ['flow-yaml', '{openapi: 3.0.3, info: {title: It\'s a shop, version: 1.0.0}, ' +
                    'servers: [{url: \'https://example.com\'}], paths: {\'/shops/{id}\': ' +
                    '{get: {responses: {\'200\': {description: \'a [shop] {\'}}}}}}', null],
            ['empty-paths', SHOP + ', paths: {}}', null],
        ]);
    });
    (0, node_test_1.describe)('guide entity allowlist', () => {
        const PathMod = require('node:path');
        (0, node_test_1.test)('`active` has no default, so a project can supply one', () => {
            const src = Fs.readFileSync(PathMod.join(__dirname, '..', '..', 'model', 'guide.aontu'), 'utf8');
            const line = src.split('\n').find((l) => /^\s*active\??\s*:/.test(l));
            node_assert_1.default.ok(null != line, 'the guide model must declare `active`');
            node_assert_1.default.match(String(line), /active\?\s*:\s*boolean\s*$/, 'active must stay OPTIONAL with no default: a default here is the ' +
                'same rank as the project\'s and they clash - ' + line);
        });
        (0, node_test_1.test)('the base guide writes no `active`, leaving the slot free', () => {
            // Generated on every run, so a builder that started stamping
            // `active: true` would take the allowlist away silently.
            const built = PathMod.join(__dirname, '..', '..', '..', '..', 'voxgig-sdk', 'univec-sdk', '.sdk', 'model', 'guide', 'base-guide.aontu');
            if (!Fs.existsSync(built)) {
                return; // no sibling checkout here; the unit facts above still hold
            }
            const src = Fs.readFileSync(built, 'utf8');
            node_assert_1.default.strictEqual(/\bactive\s*:/.test(src), false, 'the base guide must not write `active` - it would occupy the slot ' +
                'a project narrows with');
        });
    });
    (0, node_test_1.describe)('entity-gc', () => {
        const Os = require('node:os');
        const PathMod = require('node:path');
        function tmpModel(files) {
            const dir = Fs.mkdtempSync(PathMod.join(Os.tmpdir(), 'apidef-gc-'));
            Fs.mkdirSync(PathMod.join(dir, 'entity'));
            for (const [name, content] of Object.entries(files)) {
                Fs.writeFileSync(PathMod.join(dir, 'entity', name), content);
            }
            return dir;
        }
        const GEN = (name) => `# Entity: ${name}\n\nmain: kit: entity: ${name}: {}\n`;
        const listing = (dir) => Fs.readdirSync(PathMod.join(dir, 'entity')).sort();
        (0, node_test_1.test)('removes generated files for entities no longer derived', () => {
            const dir = tmpModel({
                'country.aontu': GEN('country'),
                'list_country.aontu': GEN('list_country'), // orphan
                'entity-index.aontu': '# Entity Models\n',
            });
            const removed = (0, apidef_1.gcEntityFiles)(Fs, null, dir, undefined, ['country']);
            node_assert_1.default.deepStrictEqual(removed, ['list_country.aontu']);
            node_assert_1.default.deepStrictEqual(listing(dir), ['country.aontu', 'entity-index.aontu']);
        });
        (0, node_test_1.test)('never touches a file apidef did not write', () => {
            const dir = tmpModel({
                'country.aontu': GEN('country'),
                'custom.aontu': '# my hand-written model fragment\nfoo: 1\n', // no generated header
                'notes.txt': 'not aontu at all',
            });
            const removed = (0, apidef_1.gcEntityFiles)(Fs, null, dir, undefined, ['country']);
            node_assert_1.default.deepStrictEqual(removed, []);
            node_assert_1.default.deepStrictEqual(listing(dir), ['country.aontu', 'custom.aontu', 'notes.txt']);
        });
        (0, node_test_1.test)('respects outprefix — another def sharing the folder is not collected', () => {
            const dir = tmpModel({
                'solar-planet.aontu': GEN('planet'),
                'solar-moon.aontu': GEN('moon'), // orphan of the solar def
                'solar-entity-index.aontu': '# Entity Models\n',
                'lunar-crater.aontu': GEN('crater'), // belongs to a DIFFERENT def
            });
            const removed = (0, apidef_1.gcEntityFiles)(Fs, null, dir, 'solar-', ['planet']);
            node_assert_1.default.deepStrictEqual(removed, ['solar-moon.aontu']);
            node_assert_1.default.deepStrictEqual(listing(dir), ['lunar-crater.aontu', 'solar-entity-index.aontu', 'solar-planet.aontu']);
        });
        (0, node_test_1.test)('collects legacy .aon files, including one named for a kept entity', () => {
            const dir = tmpModel({
                'solar-planet.aontu': GEN('planet'),
                'solar-planet.aon': GEN('planet'),
                'solar-old.aon': GEN('old'),
                'solar-notes.aon': '# my notes\n',
                'solar-entity-index.aontu': '# Entity Models\n',
            });
            const removed = (0, apidef_1.gcEntityFiles)(Fs, null, dir, 'solar-', ['planet']);
            node_assert_1.default.deepStrictEqual(removed.sort(), ['solar-old.aon', 'solar-planet.aon']);
            node_assert_1.default.deepStrictEqual(listing(dir), ['solar-entity-index.aontu', 'solar-notes.aon', 'solar-planet.aontu']);
        });
        (0, node_test_1.test)('keeps the index and the whole current set; missing folder is a no-op', () => {
            const dir = tmpModel({
                'a.aontu': GEN('a'), 'b.aontu': GEN('b'),
                'entity-index.aontu': '# Entity Models\n',
            });
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcEntityFiles)(Fs, null, dir, undefined, ['a', 'b']), []);
            node_assert_1.default.deepStrictEqual(listing(dir), ['a.aontu', 'b.aontu', 'entity-index.aontu']);
            // No entity folder at all: return empty, do not throw.
            const empty = Fs.mkdtempSync(PathMod.join(Os.tmpdir(), 'apidef-gc-'));
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcEntityFiles)(Fs, null, empty, undefined, ['a']), []);
        });
        (0, node_test_1.test)('never removes a second name for a file it keeps', (t) => {
            const dir = tmpModel({
                'country.aontu': GEN('country'),
                'entity-index.aontu': '# Entity Models\n',
            });
            try {
                Fs.linkSync(PathMod.join(dir, 'entity', 'country.aontu'), PathMod.join(dir, 'entity', 'Country.aontu'));
            }
            catch (err) {
                t.skip('no second spelling of one file here: ' + err.message);
                return;
            }
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcEntityFiles)(Fs, null, dir, undefined, ['country']), []);
            node_assert_1.default.deepStrictEqual(listing(dir), ['Country.aontu', 'country.aontu', 'entity-index.aontu']);
        });
    });
    (0, node_test_1.describe)('flow-gc', () => {
        const Os = require('node:os');
        const PathMod = require('node:path');
        const made = [];
        (0, node_test_1.after)(() => made.forEach((dir) => Fs.rmSync(dir, { recursive: true, force: true })));
        function tmpModel(files) {
            const dir = Fs.mkdtempSync(PathMod.join(Os.tmpdir(), 'apidef-gc-'));
            made.push(dir);
            Fs.mkdirSync(PathMod.join(dir, 'flow'));
            for (const [name, content] of Object.entries(files)) {
                Fs.writeFileSync(PathMod.join(dir, 'flow', name), content);
            }
            return dir;
        }
        const FLOW = (name, ns = 'kit') => `# ${name}\n\nmain: ${ns}: flow: ${name}:\n{\n  name: "${name}"\n}\n`;
        const listing = (dir) => Fs.readdirSync(PathMod.join(dir, 'flow')).sort();
        (0, node_test_1.test)('removes the files of flows no longer derived', () => {
            const dir = tmpModel({
                'BasicIframeFlow.aontu': FLOW('BasicIframeFlow'),
                'BasicIFrameCreateInstanceFlow.aontu': FLOW('BasicIFrameCreateInstanceFlow'),
                'FileIframeFlow.aontu': FLOW('FileIframeFlow'),
                'BasicLegacyFlow.aontu': FLOW('BasicLegacyFlow', 'sdk'),
                'flow-index.aontu': '# Flows\n',
            });
            const removed = (0, apidef_1.gcFlowFiles)(Fs, null, dir, undefined, ['BasicIframeFlow']);
            node_assert_1.default.deepStrictEqual(removed.sort(), [
                'BasicIFrameCreateInstanceFlow.aontu', 'BasicLegacyFlow.aontu', 'FileIframeFlow.aontu',
            ]);
            node_assert_1.default.deepStrictEqual(listing(dir), ['BasicIframeFlow.aontu', 'flow-index.aontu']);
        });
        (0, node_test_1.test)('never touches a file apidef did not write', () => {
            const dir = tmpModel({
                'BasicCountryFlow.aontu': FLOW('BasicCountryFlow'),
                'CustomFlow.aontu': '# My custom flow\n\nmain: kit: flow: CustomFlow:\n{\n}\n',
                'InlineFlow.aontu': '# InlineFlow\n\nmain: kit: flow: InlineFlow: {\n}\n',
                'notes.txt': 'not aontu at all',
            });
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcFlowFiles)(Fs, null, dir, undefined, ['BasicCountryFlow']), []);
            node_assert_1.default.deepStrictEqual(listing(dir), ['BasicCountryFlow.aontu', 'CustomFlow.aontu', 'InlineFlow.aontu', 'notes.txt']);
        });
        (0, node_test_1.test)('respects outprefix — another def sharing the folder is not collected', () => {
            const dir = tmpModel({
                'solar-BasicPlanetFlow.aontu': FLOW('BasicPlanetFlow'),
                'solar-BasicMoonFlow.aontu': FLOW('BasicMoonFlow'),
                'solar-flow-index.aontu': '# Flows\n',
                'lunar-BasicCraterFlow.aontu': FLOW('BasicCraterFlow'),
            });
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcFlowFiles)(Fs, null, dir, 'solar-', ['BasicPlanetFlow']), ['solar-BasicMoonFlow.aontu']);
            node_assert_1.default.deepStrictEqual(listing(dir), ['lunar-BasicCraterFlow.aontu', 'solar-BasicPlanetFlow.aontu', 'solar-flow-index.aontu']);
        });
        (0, node_test_1.test)('collects legacy .aon files, including one named for a kept flow', () => {
            const dir = tmpModel({
                'solar-BasicPlanetFlow.aontu': FLOW('BasicPlanetFlow'),
                'solar-BasicPlanetFlow.aon': FLOW('BasicPlanetFlow'),
                'solar-BasicOldFlow.aon': FLOW('BasicOldFlow', 'sdk'),
                'solar-notes.aon': '# my notes\n',
                'solar-flow-index.aontu': '# Flows\n',
            });
            const removed = (0, apidef_1.gcFlowFiles)(Fs, null, dir, 'solar-', ['BasicPlanetFlow']);
            node_assert_1.default.deepStrictEqual(removed.sort(), ['solar-BasicOldFlow.aon', 'solar-BasicPlanetFlow.aon']);
            node_assert_1.default.deepStrictEqual(listing(dir), ['solar-BasicPlanetFlow.aontu', 'solar-flow-index.aontu', 'solar-notes.aon']);
        });
        (0, node_test_1.test)('keeps the index and the files of a case-colliding group; missing folder is a no-op', () => {
            const dir = tmpModel({
                'x-BasicStaticIPFlow__1.aontu': FLOW('BasicStaticIPFlow'),
                'x-BasicStaticIpFlow__2.aontu': FLOW('BasicStaticIpFlow'),
                'x-BasicStaticIpFlow.aontu': FLOW('BasicStaticIpFlow'),
                'x-flow-index.aontu': '# Flows\n',
            });
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcFlowFiles)(Fs, null, dir, 'x-', ['BasicStaticIpFlow', 'BasicStaticIPFlow']), ['x-BasicStaticIpFlow.aontu']);
            node_assert_1.default.deepStrictEqual(listing(dir), [
                'x-BasicStaticIPFlow__1.aontu', 'x-BasicStaticIpFlow__2.aontu', 'x-flow-index.aontu',
            ]);
            const empty = Fs.mkdtempSync(PathMod.join(Os.tmpdir(), 'apidef-gc-'));
            made.push(empty);
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcFlowFiles)(Fs, null, empty, undefined, ['BasicAFlow']), []);
        });
        // A case-insensitive volume holds both spellings as one file, the one this
        // run wrote; elsewhere the earlier spelling is a file of its own.
        (0, node_test_1.test)('a case-only rename keeps the file this run wrote', () => {
            const dir = tmpModel({});
            const flowdir = PathMod.join(dir, 'flow');
            Fs.writeFileSync(PathMod.join(flowdir, 'BasicIFrameInstanceFlow.aontu'), FLOW('BasicIFrameInstanceFlow'));
            Fs.writeFileSync(PathMod.join(flowdir, 'BasicIframeInstanceFlow.aontu'), FLOW('BasicIframeInstanceFlow'));
            const folded = 1 === Fs.readdirSync(flowdir).length;
            const removed = (0, apidef_1.gcFlowFiles)(Fs, null, dir, undefined, ['BasicIframeInstanceFlow']);
            node_assert_1.default.deepStrictEqual(removed, folded ? [] : ['BasicIFrameInstanceFlow.aontu']);
            node_assert_1.default.strictEqual(Fs.readdirSync(flowdir).length, 1);
            node_assert_1.default.strictEqual(Fs.readFileSync(PathMod.join(flowdir, 'BasicIframeInstanceFlow.aontu'), 'utf8'), FLOW('BasicIframeInstanceFlow'));
        });
        // A hard link gives one file the spellings a case-insensitive volume would.
        (0, node_test_1.test)('never removes a second name for a file it keeps', (t) => {
            const dir = tmpModel({ 'BasicIframeInstanceFlow.aontu': FLOW('BasicIframeInstanceFlow') });
            try {
                Fs.linkSync(PathMod.join(dir, 'flow', 'BasicIframeInstanceFlow.aontu'), PathMod.join(dir, 'flow', 'BasicIFrameInstanceFlow.aontu'));
            }
            catch (err) {
                t.skip('no second spelling of one file here: ' + err.message);
                return;
            }
            node_assert_1.default.deepStrictEqual((0, apidef_1.gcFlowFiles)(Fs, null, dir, undefined, ['BasicIframeInstanceFlow']), []);
            node_assert_1.default.deepStrictEqual(listing(dir), ['BasicIFrameInstanceFlow.aontu', 'BasicIframeInstanceFlow.aontu']);
        });
    });
});
const SOLAR_GUIDE = {
    entity: {
        moon: {
            path: {
                '/api/planet/{planet_id}/moon': {
                    op: {
                        create: { method: 'POST' },
                        list: { method: 'GET' }
                    }
                },
                '/api/planet/{planet_id}/moon/{moon_id}': {
                    rename: { param: { moon_id: 'id' } },
                    op: {
                        load: { method: 'GET' },
                        remove: { method: 'DELETE' },
                        update: { method: 'PUT' }
                    }
                }
            },
            name: 'moon'
        },
        planet: {
            path: {
                '/api/planet': {
                    op: {
                        create: { method: 'POST' },
                        list: { method: 'GET' }
                    }
                },
                '/api/planet/{planet_id}': {
                    rename: { param: { planet_id: 'id' } },
                    op: {
                        load: { method: 'GET' },
                        remove: { method: 'DELETE' },
                        update: { method: 'PUT' }
                    }
                },
                '/api/planet/{planet_id}/forbid': {
                    action: { forbid: {} },
                    rename: { param: { planet_id: 'id' } },
                    op: { create: { method: 'POST' } }
                },
                '/api/planet/{planet_id}/terraform': {
                    action: { terraform: {} },
                    rename: { param: { planet_id: 'id' } },
                    op: { create: { method: 'POST' } }
                }
            },
            name: 'planet'
        }
    },
    metrics: { count: { entity: 2, path: 6, method: 12 } }
};
const SOLAR_MODEL = {
    main: {
        kit: {
            entity: {
                moon: {
                    alias: { field: {} },
                    fields: {
                        diameter: {
                            n: 'diameter', h: 'Diameter',
                            r: false,
                            t: '`$NUMBER`',
                            a: true
                        },
                        id: { n: 'id', h: 'Id', r: false, t: '`$STRING`', a: true },
                        kind: {
                            n: 'kind', h: 'Kind',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        },
                        name: {
                            n: 'name', h: 'Name',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        },
                        planet_id: {
                            n: 'planet_id', h: 'Planet Id',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        }
                    },
                    id: { field: 'id', name: 'id' },
                    name: 'moon',
                    op: {
                        create: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'planet_id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'POST',
                                    o: '/api/planet/{planet_id}/moon',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'planet_id' }, { lit: 'moon' }],
                                    q: { exist: ['planet_id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'create'
                        },
                        list: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'planet_id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'GET',
                                    o: '/api/planet/{planet_id}/moon',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'planet_id' }, { lit: 'moon' }],
                                    q: { exist: ['planet_id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'list'
                        },
                        load: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'moon_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            },
                                            {
                                                k: 'param',
                                                n: 'planet_id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'GET',
                                    o: '/api/planet/{planet_id}/moon/{moon_id}',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'planet_id' }, { lit: 'moon' }, { var: 'id' }],
                                    r: { param: { moon_id: 'id' } },
                                    q: { exist: ['id', 'planet_id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'load'
                        },
                        remove: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'moon_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            },
                                            {
                                                k: 'param',
                                                n: 'planet_id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'DELETE',
                                    o: '/api/planet/{planet_id}/moon/{moon_id}',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'planet_id' }, { lit: 'moon' }, { var: 'id' }],
                                    q: { exist: ['id', 'planet_id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'remove'
                        },
                        update: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'moon_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            },
                                            {
                                                k: 'param',
                                                n: 'planet_id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'PUT',
                                    o: '/api/planet/{planet_id}/moon/{moon_id}',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'planet_id' }, { lit: 'moon' }, { var: 'id' }],
                                    q: { exist: ['id', 'planet_id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'update'
                        }
                    },
                    relations: { ancestors: [[{ kind: 'param', entity: '$.main.kit.entity.planet' }]] },
                    active: true
                },
                planet: {
                    alias: { field: {} },
                    fields: {
                        diameter: {
                            n: 'diameter', h: 'Diameter',
                            r: false,
                            t: '`$NUMBER`',
                            a: true
                        },
                        forbid: {
                            n: 'forbid', h: 'Forbid',
                            r: false,
                            t: '`$BOOLEAN`',
                            a: true
                        },
                        id: { n: 'id', h: 'Id', r: false, t: '`$STRING`', a: true },
                        kind: {
                            n: 'kind', h: 'Kind',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        },
                        name: {
                            n: 'name', h: 'Name',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        },
                        ok: {
                            n: 'ok', h: 'Ok',
                            r: false,
                            t: '`$BOOLEAN`',
                            a: true
                        },
                        start: {
                            n: 'start', h: 'Start',
                            r: false,
                            t: '`$BOOLEAN`',
                            a: true
                        },
                        state: {
                            n: 'state', h: 'State',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        },
                        stop: {
                            n: 'stop', h: 'Stop',
                            r: false,
                            t: '`$BOOLEAN`',
                            a: true
                        },
                        why: {
                            n: 'why', h: 'Why',
                            r: false,
                            t: '`$STRING`',
                            a: true
                        }
                    },
                    id: { field: 'id', name: 'id' },
                    name: 'planet',
                    op: {
                        create: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'POST',
                                    o: '/api/planet/{planet_id}/forbid',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'id' }, { lit: 'forbid' }],
                                    r: { param: { planet_id: 'id' } },
                                    q: { '$action': 'forbid', exist: ['id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                },
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'POST',
                                    o: '/api/planet/{planet_id}/terraform',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'id' }, { lit: 'terraform' }],
                                    r: { param: { planet_id: 'id' } },
                                    q: { '$action': 'terraform', exist: ['id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                },
                                {
                                    m: 'POST',
                                    o: '/api/planet',
                                    s: [{ lit: 'api' }, { lit: 'planet' }],
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    g: { params: [] },
                                    rl: [],
                                    q: {}
                                }
                            ],
                            name: 'create'
                        },
                        list: {
                            points: [
                                {
                                    m: 'GET',
                                    o: '/api/planet',
                                    s: [{ lit: 'api' }, { lit: 'planet' }],
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    g: { params: [] },
                                    rl: [],
                                    q: {}
                                }
                            ],
                            name: 'list'
                        },
                        load: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'GET',
                                    o: '/api/planet/{planet_id}',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'id' }],
                                    r: { param: { planet_id: 'id' } },
                                    q: { exist: ['id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'load'
                        },
                        remove: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'DELETE',
                                    o: '/api/planet/{planet_id}',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'id' }],
                                    q: { exist: ['id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'remove'
                        },
                        update: {
                            points: [
                                {
                                    g: {
                                        params: [
                                            {
                                                k: 'param',
                                                n: 'id',
                                                or: 'planet_id',
                                                r: true,
                                                t: '`$STRING`',
                                                a: true
                                            }
                                        ]
                                    },
                                    m: 'PUT',
                                    o: '/api/planet/{planet_id}',
                                    s: [{ lit: 'api' }, { lit: 'planet' }, { var: 'id' }],
                                    q: { exist: ['id'] },
                                    t: { req: '`reqdata`', res: '`body`' },
                                    a: true,
                                    rl: []
                                }
                            ],
                            name: 'update'
                        }
                    },
                    active: true
                }
            },
            flow: {
                BasicMoonFlow: {
                    entity: 'moon',
                    kind: 'basic',
                    name: 'BasicMoonFlow',
                    step: [
                        {
                            d: { id: 'moon_n01', planet_id: 'planet01' },
                            i: { id: 'moon_n01' },
                            o: 'create',
                            a: true,
                            m: {}
                        },
                        {
                            m: { planet_id: 'planet01' },
                            o: 'list',
                            v: [{ apply: 'ItemExists', spec: { id: 'moon_n01' } }],
                            a: true,
                            d: {}
                        },
                        {
                            d: { id: 'moon_n01', planet_id: 'planet01' },
                            i: { id: 'moon_n01' },
                            o: 'update',
                            s: [
                                {
                                    apply: 'TextFieldMark',
                                    def: { mark: 'Mark01-moon_n01' }
                                }
                            ],
                            a: true,
                            m: {}
                        },
                        {
                            i: { id: 'moon_n01' },
                            m: { id: 'moon_n01', planet_id: 'planet01' },
                            o: 'load',
                            v: [
                                {
                                    apply: 'TextFieldMark',
                                    def: { mark: 'Mark01-moon_n01' }
                                }
                            ],
                            a: true,
                            d: {}
                        },
                        {
                            i: { id: 'moon_n01' },
                            m: { id: 'moon_n01', planet_id: 'planet01' },
                            o: 'remove',
                            a: true,
                            d: {}
                        },
                        {
                            m: { planet_id: 'planet01' },
                            o: 'list',
                            v: [{ apply: 'ItemNotExists', def: { id: 'moon_n01' } }],
                            a: true,
                            d: {}
                        }
                    ],
                    'key$': 'BasicMoonFlow',
                    active: true,
                    param: {}
                },
                BasicPlanetFlow: {
                    entity: 'planet',
                    kind: 'basic',
                    name: 'BasicPlanetFlow',
                    step: [
                        {
                            d: { id: 'planet_n01' },
                            i: { id: 'planet_n01' },
                            o: 'create',
                            a: true,
                            m: {}
                        },
                        {
                            o: 'list',
                            v: [{ apply: 'ItemExists', spec: { id: 'planet_n01' } }],
                            a: true,
                            m: {},
                            d: {}
                        },
                        {
                            d: { id: 'planet_n01' },
                            i: { id: 'planet_n01' },
                            o: 'update',
                            s: [
                                {
                                    apply: 'TextFieldMark',
                                    def: { mark: 'Mark01-planet_n01' }
                                }
                            ],
                            a: true,
                            m: {}
                        },
                        {
                            i: { id: 'planet_n01' },
                            m: { id: 'planet_n01' },
                            o: 'load',
                            v: [
                                {
                                    apply: 'TextFieldMark',
                                    def: { mark: 'Mark01-planet_n01' }
                                }
                            ],
                            a: true,
                            d: {}
                        },
                        {
                            i: { id: 'planet_n01' },
                            m: { id: 'planet_n01' },
                            o: 'remove',
                            a: true,
                            d: {}
                        },
                        {
                            o: 'list',
                            v: [{ apply: 'ItemNotExists', def: { id: 'planet_n01' } }],
                            a: true,
                            m: {},
                            d: {}
                        }
                    ],
                    'key$': 'BasicPlanetFlow',
                    active: true,
                    param: {}
                }
            },
            info: { title: 'Solar System API', version: '1.0.0' }
        }
    }
};
const REQUEST_PATHS_POINTS = [
    'board.load GET /boards/{boardId} s=boards/<id> params=id:boardId query= exist=id action=',
    'board.update PUT /boards/{boardId}/{fileName}.json s=boards/<board_id>/{file_name}.json params=board_id:boardId,file_name:fileName query= exist=board_id,file_name action=',
    'message.create POST /messages/{messageId}/cancel s=messages/<id>/cancel params=id:messageId query= exist=id action=cancel',
    'message.list GET /messages s=messages params= query= exist= action=',
    'message.load GET /messages/{messageId} s=messages/<id> params=id:messageId query= exist=id action=',
    'message.load GET /messages/count s=messages/count params= query= exist= action=count',
    'permission.list GET /contacts/groups/{groupId}/permissions s=contacts/groups/<group_id>/permissions params=group_id:groupId query= exist=group_id action=',
    'permission.load GET /contacts/groups/{groupId}/permissions/{username} s=contacts/groups/<group_id>/permissions/<id> params=group_id:groupId,id:username query=verbose:verbose exist=group_id,id action=',
    'permission.remove DELETE /contacts/groups/{groupId}/permissions/{username} s=contacts/groups/<group_id>/permissions/<id> params=group_id:groupId,id:username query= exist=group_id,id action=',
    'permission.update PUT /contacts/groups/{groupId}/permissions/{username} s=contacts/groups/<group_id>/permissions/<id> params=group_id:groupId,id:username query= exist=group_id,id action=',
    'schedule.create POST /schedules/{scheduleId}:cancel s=schedules/{id}:cancel params=id:scheduleId query= exist=id action=cancel',
    'schedule.list GET /schedules s=schedules params= query= exist= action=',
    'schedule.load GET /schedules/{scheduleId} s=schedules/<id> params=id:scheduleId query= exist=id action=',
    'schedule.load GET /schedules:count s=schedules:count params= query= exist= action=count',
    'schedule.remove DELETE /schedules s=schedules params= query= exist= action=',
    'state.load GET /states/{stateAbbreviation}.json s=states/{id}.json params=id:stateAbbreviation query= exist=id action=',
    'thread.list GET /{board}/thread/{threadId}.json s=<board>/thread/{thread_id}.json params=board:board,thread_id:threadId query= exist=board,thread_id action=',
    'world.load GET /image/world/{worldTileName}{tileX}-{tileY}-0.png s=image/world/{world_tile_name}{tile_x}-{tile_y}-0.png params=tile_x:tileX,tile_y:tileY,world_tile_name:worldTileName query= exist=tile_x,tile_y,world_tile_name action=',
];
const REQUEST_PATHS_WARNINGS = [
    "Create on entity=message has no route of its own, only the action cancel, so a create must name it with $action. Set the route's op in the guide if it is not a create.",
    "Create on entity=schedule has no route of its own, only the action cancel, so a create must name it with $action. Set the route's op in the guide if it is not a create.",
    'Parameter username on entity=permission op=load path=/contacts/groups/{groupId}/permissions/{username} has no `in`; it names the path placeholder {username}, so it is taken as a path parameter. A parameter needs an `in`.',
    'Parameter verbose on entity=permission op=load path=/contacts/groups/{groupId}/permissions/{username} has no `in`, so it is taken as a query parameter. A parameter needs an `in`.',
    'Parameter username on entity=permission op=remove path=/contacts/groups/{groupId}/permissions/{username} has no `in`; it names the path placeholder {username}, so it is taken as a path parameter. A parameter needs an `in`.',
    'Parameter username on entity=permission op=update path=/contacts/groups/{groupId}/permissions/{username} has no `in`; it names the path placeholder {username}, so it is taken as a path parameter. A parameter needs an `in`.',
];
//# sourceMappingURL=apidef.test.js.map