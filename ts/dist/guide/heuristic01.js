"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.VERSION_TAG_RE = exports.METHOD_CONSIDER_ORDER = exports.READ_VERBS = exports.LITERAL_LAST_SHAPES = void 0;
exports.methodOf = methodOf;
exports.singletonPartOf = singletonPartOf;
exports.readOfItem = readOfItem;
exports.keyOwner = keyOwner;
exports.answeredRefs = answeredRefs;
exports.collectionOwner = collectionOwner;
exports.listedRefs = listedRefs;
exports.pathAnswersPage = pathAnswersPage;
exports.pathAnswersRecordMap = pathAnswersRecordMap;
exports.randomRoute = randomRoute;
exports.selectorRoute = selectorRoute;
exports.namedRecord = namedRecord;
exports.verbAfterNoun = verbAfterNoun;
exports.warnListBody = warnListBody;
exports.arrayBodyField = arrayBodyField;
exports.commandBodyName = commandBodyName;
exports.commandTwin = commandTwin;
exports.itemAbove = itemAbove;
exports.pathQualified = pathQualified;
exports.readsRecord = readsRecord;
exports.recordOf = recordOf;
exports.responsePayload = responsePayload;
exports.cmpSchemaOf = cmpSchemaOf;
exports.tagHolds = tagHolds;
exports.wrapsLiteral = wrapsLiteral;
exports.isListResponse = isListResponse;
exports.distinctRecord = distinctRecord;
exports.distinctShare = distinctShare;
exports.heuristic01 = heuristic01;
exports.isPathItem = isPathItem;
exports.keyParamOf = keyParamOf;
exports.matchEntityPath = matchEntityPath;
exports.pathNoun = pathNoun;
exports.namingRef = namingRef;
exports.namingSchemas = namingSchemas;
exports.pathRecordRef = pathRecordRef;
exports.pathResource = pathResource;
exports.sharedRoutes = sharedRoutes;
exports.entityParamNames = entityParamNames;
exports.isNameParam = isNameParam;
exports.isVerb = isVerb;
exports.verbParts = verbParts;
exports.verbOfItem = verbOfItem;
exports.shortLiteral = shortLiteral;
exports.normalizeParams = normalizeParams;
exports.cleanCmp = cleanCmp;
exports.commandSource = commandSource;
exports.relationshipOf = relationshipOf;
exports.singletonOf = singletonOf;
exports.subWriteOfItem = subWriteOfItem;
exports.commandKey = commandKey;
exports.commandOfItem = commandOfItem;
exports.childCommand = childCommand;
exports.answersNothing = answersNothing;
exports.answersRecord = answersRecord;
exports.variantOfCollection = variantOfCollection;
exports.keyNounOf = keyNounOf;
exports.asyncResultOf = asyncResultOf;
exports.nounless = nounless;
exports.genericCmp = genericCmp;
exports.actionWord = actionWord;
exports.keyRunBefore = keyRunBefore;
exports.isVerbWord = isVerbWord;
exports.keyedBy = keyedBy;
exports.postReadVerb = postReadVerb;
exports.componentReadOwner = componentReadOwner;
const ordu_1 = require("ordu");
const jostraca_1 = require("jostraca");
const struct_1 = require("@voxgig/struct");
const utility_1 = require("../utility");
const decycle_1 = require("../decycle");
const example_1 = require("../parse/example");
const body_1 = require("../transform/body");
const field_1 = require("../transform/field");
const utility_2 = require("../utility");
const jostraca_2 = require("jostraca");
const entity_1 = require("../transform/entity");
const file_1 = require("../transform/file");
const link_1 = require("../transform/link");
const refcount_1 = require("../refcount");
const KONSOLE_LOG = console['log'];
// Log non - fatal wierdness.
const dlog = (0, utility_2.getdlog)('apidef', __filename);
// A schema whose per-use occurrences, over the method count or over the path
// count, fall below these rates names an entity rather than a shared shape.
const IS_ENTCMP_METHOD_RATE = 0.21;
const IS_ENTCMP_PATH_RATE = 0.41;
const METHOD_IDOP = {
    GET: 'load',
    // QUERY (RFC 10008) is a safe, idempotent read carrying its filter in the
    // request body — a "GET with a body". Treat it as a load; ResolveOperation
    // promotes it to `list` when the response is a collection.
    QUERY: 'load',
    POST: 'create',
    PUT: 'update',
    DELETE: 'remove',
    PATCH: 'patch',
    HEAD: 'head',
    OPTIONS: 'OPTIONS',
    TRACE: 'TRACE',
};
// Tried in order: the first shape a path matches decides how its entity is named.
const ENTITY_PATH_SHAPES = ['t/p/t/', 't/p/', 'p/t/', 't/', 't/p/p'];
// A trailing literal that is one of these is a verb on the noun before it.
const VERB_WORDS = new Set([
    'send', 'resend', 'get', 'fetch', 'list', 'create', 'add', 'update', 'edit', 'delete',
    'remove', 'search', 'find', 'query', 'lookup', 'check', 'validate', 'verify', 'submit',
    'cancel', 'approve', 'reject', 'publish', 'unpublish', 'archive', 'unarchive', 'restore',
    'run', 'execute', 'start', 'stop', 'pause', 'resume', 'retry', 'refresh', 'reset', 'sync',
    'import', 'export', 'upload', 'download', 'login', 'logout', 'register', 'subscribe',
    'unsubscribe', 'activate', 'deactivate', 'enable', 'disable', 'lock', 'unlock', 'move',
    'copy', 'rename', 'merge', 'split', 'assign', 'unassign', 'attach', 'detach', 'invite',
    'accept', 'decline', 'notify', 'ping', 'count', 'exists', 'preview', 'render', 'generate',
    'calculate', 'compute', 'convert', 'process', 'trigger', 'dispatch', 'apply', 'revoke',
    'grant', 'save', 'lock', 'test', 'inject', 'analyze', 'autocomplete', 'bypass', 'contains',
    'finish', 'reorder', 'shuffle', 'show', 'award', 'authorize', 'reload', 'pick',
    'resolve', 'unresolve', 'finalize', 'rotate', 'clear', 'warm', 'snooze', 'compact', 'enroll',
]);
// A bare number is a release or an index, never a noun; nor is 1.1 or a date.
const NUMBER_PART_RE = /^\d+$/;
const BARE_VERSION_RE = /^\d[\d.-]*$/;
// A literal that names an identifier keys a resource rather than naming one.
const ID_LITERAL_RE = /(^|_)ids?$/;
// A component named for one of these, alone or as the bare member of a family
// of results, names no entity.
const GENERIC_CMP_WORDS = ['default', 'empty', 'ok', 'response', 'result', 'success', 'void'];
// A name made only of these words, as ResponseListResource, names nothing.
const GENERIC_NAME_WORDS = [...GENERIC_CMP_WORDS, 'list', 'resource'];
// A generic word and a number, as a generator names what it was not told
// to name: Example17, Model3, InlineObject2.
const GENERATED_CMP_RE = /^(example|model|schema|body|inline|inline_object|object)_?\d+$/;
// The body a generator names for the operation it is sent to,
// Body_create_item_items_post, names nothing either.
const OPERATION_BODY_RE = /^body_.+_(get|put|post|patch|delete)$/;
// A version tag groups routes by release, not by resource.
const VERSION_TAG_RE = /^v\d+([a-z]+\d*)?$/;
exports.VERSION_TAG_RE = VERSION_TAG_RE;
// Literals that name no resource of their own.
const GENERIC_WORDS = ['history', 'list', 'result'];
// A key that identifies a resource rather than naming an item.
const ID_KEY_RE = /_(id|key|uuid)$/;
// The words that open an operationId's tail after its object.
const OPID_TAIL_WORDS = ['via', 'by', 'with'];
// A literal opening with one of these reads, whatever the method.
const READ_VERBS = ['list', 'search', 'get', 'find', 'query'];
exports.READ_VERBS = READ_VERBS;
// The shapes whose naming literal ends the path.
const LITERAL_LAST_SHAPES = ['t/p/t/', 't/', 'p/t/'];
exports.LITERAL_LAST_SHAPES = LITERAL_LAST_SHAPES;
// Stripped from a command's body component to name the command.
const COMMAND_SUFFIXES = [
    '_request', '_input', '_payload', '_body', '_params', '_parameters', '_command', '_dto',
    '_schema',
];
const SCALAR_TYPES = new Set(['string', 'number', 'integer', 'boolean']);
// The matched part that gives each shape its name.
const PATH_NAME_INDEX = {
    't/p/t/': 2, 't/p/': 0, 'p/t/': 1, 't/': 0, 't/p/p': 0,
};
const METHOD_CONSIDER_ORDER = {
    'GET': 100,
    'QUERY': 150,
    'POST': 200,
    'PUT': 300,
    'PATCH': 400,
    'DELETE': 500,
    'HEAD': 600,
    'OPTIONS': 700,
    'TRACE': 800,
};
exports.METHOD_CONSIDER_ORDER = METHOD_CONSIDER_ORDER;
async function heuristic01(ctx) {
    const analysis = new ordu_1.Ordu({ select: { sort: true } }).add([
        Prepare,
        {
            select: 'def.paths', apply: [
                MeasurePath,
                { select: selectPathItemMembers, apply: MeasureMethod },
                PreparePath
            ]
        },
        { select: selectCmpXrefs, apply: MeasureRef },
        { select: selectAllMethods, apply: MeasureEnvelope },
        MeasureEnvelopeItems,
        MeasureAnswered,
        MeasureListed,
        { select: selectAllMethods, apply: MeasureSharing },
        MeasureShared,
        { select: selectAllMethods, apply: [ResolveEntityComponent, MeasureTagItems] },
        { select: selectAllMethods, apply: MeasureClaims },
        {
            select: selectAllMethods, apply: [
                ResolveEntityName,
                RenameParams,
                FindActions,
                ResolveOperation,
                ResolveTransform,
                // ShowNode,
            ]
        },
        { select: 'work.entmap', apply: [VersionActions, BuildEntity] }
    ]);
    const result = analysis.execSync(ctx, {});
    if (result.err) {
        throw result.err;
    }
    const guide = result.data.guide;
    guide.metrics.count.entity -= (0, entity_1.mergeCollectionPaths)(guide, ctx.log, (pathStr, methods, collection) => pathRecordRef(ctx.def, pathStr, methods, collection), (sharePath, shareMethods, itemPath, itemMethods) => distinctShare(ctx.def, sharePath, shareMethods, itemPath, itemMethods)).length;
    guide.metrics.count.entity -= (0, entity_1.mergeFoldedEntities)(guide, ctx.log).length;
    guide.metrics.count.entity -= (0, entity_1.mergeCommandEntities)(guide, ctx.log, (pathStr) => childCommand(result.data, pathStr)).length;
    guide.metrics.count.entity -= (0, entity_1.joinPathMethods)(guide, ctx.log, (method) => METHOD_CONSIDER_ORDER[method] ?? Number.MAX_SAFE_INTEGER).length;
    const separated = (0, entity_1.separateNamespaces)(guide, ctx.log, (pathStr, methods, collection) => pathRecordRef(ctx.def, pathStr, methods, collection), (part) => isVersionPart(part) || BARE_VERSION_RE.test(part), (ref) => cleanCmp(result.data, (0, utility_2.cmpRefName)(ref)));
    guide.metrics.count.entity += separated.added.length - separated.emptied.length;
    // After the merge, which can move a path onto another entity.
    for (const entity of Object.values(guide.entity)) {
        nameEntityParams(entity);
    }
    (0, entity_1.separateSharedPoints)(guide, ctx.def, (word) => VERB_WORDS.has(word) || PROCEDURE_VERBS.includes(word), ctx.log);
    (0, file_1.markFileSlots)(guide, ctx.def, (entity) => cmpSchemaOf(ctx.def, entity.orig));
    (0, file_1.markSessions)(guide, ctx.def);
    (0, link_1.markLinks)(guide, ctx.def);
    ctx.nearmiss = nearMisses(result.data, guide);
    const metrics = guide.metrics;
    const entities = Object.values(guide.entity);
    const entityCount = entities.length;
    let totalPaths = 0;
    let totalOps = 0;
    for (const ent of entities) {
        const pathKeys = (0, utility_2.sortedKeys)(ent.path || {});
        totalPaths += pathKeys.length;
        for (const p of pathKeys) {
            totalOps += (0, utility_2.sortedKeys)(ent.path[p].op || {}).length;
        }
    }
    ctx.log.info({
        point: 'heuristic01',
        note: `entities=${entityCount} paths=${metrics.count.path}` +
            ` methods=${metrics.count.method} tags=${metrics.count.tag}` +
            ` cmps=${metrics.count.cmp}` +
            ` entity-paths=${totalPaths} entity-ops=${totalOps}`,
    });
    return guide;
}
function ShowNode(spec) {
    KONSOLE_LOG('NODE', spec.node.key, spec.node.val);
}
function Prepare(spec) {
    // Keyed by names from the definition, so no key may find an Object.prototype member.
    const named = () => Object.create(null);
    const guide = {
        control: {},
        entity: named(),
        metrics: {
            count: {
                path: 0,
                field: 0,
                method: 0,
                tag: 0,
                cmp: 0,
                entity: 0,
                origcmprefs: named(),
            },
            found: {
                tag: named(),
                cmp: named(),
            }
        },
    };
    Object.assign(spec.data, {
        def: spec.ctx.def,
        guide,
        work: {
            cmpNamespace: (0, utility_1.cmpNamespace)(spec.ctx.def),
            wordBreaks: (0, utility_1.wordBreaks)(spec.ctx.def),
            pathmap: named(),
            entmap: named(),
            envelope: named(),
            listEnvelope: named(),
            listed: named(),
            envelopePaths: named(),
            sharing: { routes: [], records: named(), yields: named() },
            recordResources: named(),
            tagItems: named(),
            claims: named(),
            claimowner: named(),
            claimrecord: named(),
            pathowner: named(),
            recordowner: named(),
            entity: {
                count: {
                    seen: 0,
                    unresolved: 0,
                }
            },
        }
    });
}
// Expects to run over paths
function MeasurePath(spec) {
    const guide = spec.data.guide;
    const metrics = guide.metrics;
    const pathdef = spec.node.val;
    if (!isPathItem(spec.node.key, pathdef)) {
        return;
    }
    metrics.count.path++;
    metrics.count.method += ((pathdef.get ? 1 : 0) +
        (pathdef.post ? 1 : 0) +
        (pathdef.put ? 1 : 0) +
        (pathdef.patch ? 1 : 0) +
        (pathdef.delete ? 1 : 0) +
        (pathdef.head ? 1 : 0) +
        (pathdef.options ? 1 : 0) +
        (pathdef.query ? 1 : 0));
}
// Expects to run over paths.<method>
function MeasureMethod(spec) {
    const guide = spec.data.guide;
    const metrics = guide.metrics;
    const methoddef = spec.node.val;
    const pathtags = methoddef.tags;
    if (Array.isArray(pathtags)) {
        for (let tag of pathtags) {
            if ('string' === typeof tag && 0 < tag.length) {
                if (!metrics.found.tag[tag]) {
                    metrics.count.tag++;
                    metrics.found.tag[tag] = {
                        name: tag,
                        canon: (0, utility_1.literalName)(tag),
                    };
                }
            }
        }
    }
}
function PreparePath(spec) {
    const work = spec.data.work;
    const pathstr = spec.node.key;
    const pathdef = spec.node.val;
    if (!isPathItem(pathstr, pathdef)) {
        return;
    }
    const pathdesc = {
        path: pathstr,
        def: pathdef,
        parts: (0, utility_2.guideParts)(pathstr),
        op: {}
    };
    work.pathmap[pathstr] = pathdesc;
}
// A vendor extension beside the paths is no path, as apidef reads no `x-` key.
function isPathItem(key, pathdef) {
    return !String(key).startsWith('x-') &&
        null != pathdef && 'object' === typeof pathdef && !Array.isArray(pathdef);
}
function selectPathItemMembers(pathdef, spec) {
    return isPathItem(spec.node.key, pathdef) ?
        (0, utility_2.sortedKeys)(pathdef).map((key) => pathdef[key]) : [];
}
function selectCmpXrefs(_source, spec) {
    const counts = (0, refcount_1.countRefs)(spec.ctx.def);
    return Object.keys(counts)
        .sort(refcount_1.byCodePoint)
        .filter(val => val.match(/\/(components\/schemas|definitions)\//))
        .map(val => ({ val, count: counts[val] }));
}
function MeasureRef(spec) {
    const guide = spec.data.guide;
    const metrics = guide.metrics;
    const xref = spec.node.val;
    let m = xref.val.match(utility_2.CMP_REF_RE);
    if (m) {
        const name = (0, utility_2.canonizeCmpName)(m[2]);
        if (null == metrics.count.origcmprefs[name]) {
            metrics.count.cmp++;
            metrics.count.origcmprefs[name] = 0;
        }
        metrics.count.origcmprefs[name] =
            (0, refcount_1.satAdd)(metrics.count.origcmprefs[name], xref.count);
        if (null == metrics.found.cmp[name]) {
            metrics.found.cmp[name] = { orig: m[2] };
        }
    }
}
// Being an envelope belongs to the component, not to one operation: it names
// through the record it carries only when every operation answering with it
// unwraps it, so the operations on one resource are never split between the
// record's name and the envelope's. An operation unwraps only the response
// ResolveTransform reads. The entry is the item's reference, or '' for none.
function MeasureEnvelope(spec) {
    const work = spec.data.work;
    const mdesc = spec.node.val;
    const opname = methodOpname(mdesc, matchEntityPath(work.pathmap[mdesc.path].parts), []);
    const unwrapref = null != singletonOf(spec.data, mdesc.path) ? null :
        getResponseSchema(successResponse(mdesc.responses))?.['x-ref'];
    for (const schema of successSchemas(mdesc.responses)) {
        const xref = schema['x-ref'];
        if (null != xref) {
            const itemref = null == opname || xref !== unwrapref ? null :
                (0, utility_1.envelopeItemRef)(schema, opname);
            work.envelope[xref] = '' === work.envelope[xref] || null == itemref ? '' : itemref;
            // Only a list unwraps a page, so every unwrapping operation agrees here.
            work.listEnvelope[xref] = 'list' === opname;
            (work.envelopePaths[xref] = work.envelopePaths[xref] ?? []).push(mdesc.path);
        }
    }
}
// An item carried by more than one envelope is named by none of them: the
// envelopes' own names are then what tell the resources apart. A page and one
// single-item envelope are the exception when a route of the item lies at or
// beneath a route of the page: those are one resource's list and its item.
function MeasureEnvelopeItems(spec) {
    const work = spec.data.work;
    const envelope = work.envelope;
    const carriers = Object.create(null);
    for (const xref of Object.keys(envelope)) {
        if ('' !== envelope[xref]) {
            (carriers[envelope[xref]] = carriers[envelope[xref]] ?? []).push(xref);
        }
    }
    for (const xrefs of Object.values(carriers)) {
        if (1 < xrefs.length && !isPageAndItsItem(work, xrefs)) {
            xrefs.forEach((xref) => envelope[xref] = '');
        }
    }
}
// The records some operation answers with in a 200 or 201, read through the
// envelopes MeasureEnvelopeItems settles.
function MeasureAnswered(spec) {
    spec.data.work.answered = answeredRefs(spec.data.def, spec.data.work.envelope);
}
// The components some operation answers with as the records of a page.
function MeasureListed(spec) {
    spec.data.work.listed = listedRefs(spec.data.def);
}
function isPageAndItsItem(work, xrefs) {
    const pages = xrefs.filter((xref) => work.listEnvelope[xref]);
    const items = xrefs.filter((xref) => !work.listEnvelope[xref]);
    if (1 !== pages.length || 1 !== items.length) {
        return false;
    }
    const shape = (path) => path.replace(/\{[^}]+\}/g, '{}').replace(/\/+$/, '') || '/';
    const under = work.envelopePaths[pages[0]].map(shape);
    return work.envelopePaths[items[0]].map(shape).some((path) => under.some((page) => path === page || path.startsWith(page + '/')));
}
// Records every route whose operation answers with a response component, and
// whether that component declares an `id`, before any method is named.
function MeasureSharing(spec) {
    const work = spec.data.work;
    const mdesc = spec.node.val;
    const parts = work.pathmap[mdesc.path].parts;
    const op = methodOpname(mdesc, matchEntityPath(parts), []) ?? '';
    const sharing = work.sharing;
    const resource = pathResource(parts, mdesc.method);
    const xrefs = findPotentialSchemaRefs(mdesc.path, mdesc.method, mdesc.responses, work.envelope, work.answered, []);
    for (const xref of xrefs) {
        const m = xref.match(utility_2.CMP_REF_RE);
        if (null != m) {
            const cmp = (0, utility_2.canonizeCmpName)(m[2]);
            const record = declaresId(refSchema(spec.data.def, xref));
            sharing.routes.push({ cmp, method: mdesc.method, path: mdesc.path, op });
            sharing.records[cmp] = true === sharing.records[cmp] || record;
            if (record && null != resource) {
                work.recordResources[resource] = true;
            }
        }
    }
}
function MeasureShared(spec) {
    const sharing = spec.data.work.sharing;
    const records = Object.keys(sharing.records).filter((cmp) => sharing.records[cmp]);
    for (const key of sharedRoutes(sharing.routes, records)) {
        sharing.yields[key] = true;
    }
}
// One list for every pass, so a method keeps the component resolved for it.
function selectAllMethods(_source, spec) {
    const ctx = spec.ctx;
    const work = spec.data.work;
    if (null != work.methods) {
        return work.methods;
    }
    let caught = { methods: [] };
    for (const [path, pdef] of (0, utility_2.sortedEntries)(ctx.def.paths)) {
        if (!isPathItem(path, pdef)) {
            continue;
        }
        for (const [m, mdef] of (0, utility_2.sortedEntries)(pdef)) {
            const method = m.toUpperCase();
            // A path item also holds parameters, servers, summary and the like.
            if (null == METHOD_CONSIDER_ORDER[method] ||
                null == mdef || 'object' !== typeof mdef || Array.isArray(mdef)) {
                continue;
            }
            caught.methods.push({
                path,
                method,
                summary: mdef.summary,
                operationId: mdef.operationId,
                tags: mdef.tags,
                parameters: mdef.parameters,
                responses: mdef.responses,
                requestBody: mdef.requestBody,
                // Carried so authExchangeOp can see a per-operation `security: []`.
                // Everything downstream ignores it.
                security: mdef.security,
                deprecated: true === mdef.deprecated,
            });
        }
    }
    // Parents resolve before their children whatever the keys are called, so
    // the paths compare with their parameters normalised first.
    caught.methods.sort((a, b) => {
        const an = normalizeParams(a.path);
        const bn = normalizeParams(b.path);
        if (an < bn || (an === bn && a.path < b.path)) {
            return -1;
        }
        else if (an > bn || (an === bn && a.path > b.path)) {
            return 1;
        }
        else if (METHOD_CONSIDER_ORDER[a.method] < METHOD_CONSIDER_ORDER[b.method]) {
            return -1;
        }
        else if (METHOD_CONSIDER_ORDER[a.method] > METHOD_CONSIDER_ORDER[b.method]) {
            return 1;
        }
        else {
            return 0;
        }
    });
    work.methods = caught.methods;
    return work.methods;
}
// The collections each tag gathers item routes from, before any is named, with
// the parameters of each collection's item routes.
function MeasureTagItems(spec) {
    const work = spec.data.work;
    const mdesc = spec.node.val;
    const parts = work.pathmap[mdesc.path].parts;
    const collection = tagItemCollection(spec.data, mdesc, parts);
    if (null != collection) {
        const cmp = mdesc.MethodEntity.cmp;
        const items = work.tagItems[cmp] = work.tagItems[cmp] ?? {};
        items[collection] = items[collection] ?? {};
        items[collection][parts.filter(isParam)
            .map((part) => (0, utility_2.canonizeParam)((0, utility_1.paramOf)(part))).sort().join(',')] = true;
    }
}
// The name each route takes by its path and component, and its stored form,
// found before any route is named so an item route sees one sorting after it.
// The rules run on copies. A verb takes its parent's claim; an item route its
// collection names makes none, so a verb on one claims the route's segment.
function MeasureClaims(spec) {
    const data = spec.data;
    const work = data.work;
    const mdesc = spec.node.val;
    const parts = work.pathmap[mdesc.path].parts;
    if (null != collectionNaming(data, mdesc, parts, work.claimrecord)) {
        return;
    }
    const ment = { ...(mdesc.MethodEntity ?? makeMethodEntityDesc({})) };
    const name = pathEntityName(data, { ...mdesc, MethodEntity: ment }, parts, matchEntityPath(parts), work.claimowner, []);
    if (null != name) {
        const claim = (0, utility_2.resplitFromCmp)(name, ment.cmp, [], work.wordBreaks);
        const stored = (0, utility_2.ensureMinEntityName)(claim, {});
        for (const key of [claim, stored]) {
            const claims = work.claims[key] = work.claims[key] ?? {};
            claims[mdesc.path] = true;
        }
        const owners = work.claimowner[mdesc.path] = work.claimowner[mdesc.path] ?? {};
        owners[mdesc.method] = claim;
        markRecordOwner(work.claimrecord, mdesc.path, parts, ment, stored);
    }
}
function ResolveEntityComponent(spec) {
    const guide = spec.data.guide;
    const metrics = guide.metrics;
    const work = spec.data.work;
    const methodDef = spec.node.val;
    const methodName = methodDef.method;
    const pathStr = methodDef.path;
    const parts = work.pathmap[pathStr].parts;
    let why_cmp = [];
    let responses = methodDef.responses;
    let origxrefs = findPotentialSchemaRefs(pathStr, methodName, responses, work.envelope, work.answered, why_cmp).map(val => ({
        val
    }));
    let cmpxrefs = origxrefs
        .filter(xref => xref.val.includes('schema') || xref.val.includes('definitions'))
        .map(xref => {
        const m = xref.val.match(utility_2.CMP_REF_RE);
        if (m) {
            const cmp = (0, utility_2.canonizeCmpName)(m[2]);
            xref.cmp = cmp;
            xref.origcmp = m[2];
            xref.origcmpref = cmp;
        }
        return xref;
    })
        .filter(xref => null != xref.cmp)
        .filter(xref => !xref.val.includes('Meta'));
    let cleanxrefs = cmpxrefs
        .map(xref => {
        // Guarded wrapper-suffix stripping folds e.g. BeneficiaryPageResponse
        // into beneficiary — but only when the remainder is itself a schema
        // measured by MeasureRef (keys are canonizeCmpName, pre-clean).
        xref.cmp = cleanCmp(spec.data, xref.cmp);
        return xref;
    })
        .flatMap((xref) => unwrapCmp(metrics, xref, why_cmp))
        .filter((xref) => !genericCmp(xref.cmp, metrics.count.origcmprefs, cmpSchemaOf(spec.data.def, xref.origcmp)));
    let goodxrefs = cleanxrefs
        .filter(xref => {
        if (cleanxrefs.length <= 1
            || pathStr.toLowerCase().includes('/' + xref.cmp + '/')
            // || entityOccursInPath(pathStr.toLowerCase(), xref.cmp)
            || entityOccursInPath(parts, xref.cmp)) {
            return true;
        }
        // Exclude high frequency suspicious cmps as probably meta data
        const cmprefs = metrics.count.origcmprefs[xref.origcmpref] ?? 0;
        const mcount = metrics.count.method;
        const pcount = metrics.count.path;
        const method_rate = (0 < mcount ? (cmprefs / mcount) : -1);
        const path_rate = (0 < pcount ? (cmprefs / pcount) : -1);
        const infrequent = method_rate < IS_ENTCMP_METHOD_RATE
            || path_rate < IS_ENTCMP_PATH_RATE;
        if (!infrequent) {
            (0, utility_2.debugpath)(pathStr, methodName, 'CMP-INFREQ', xref.val, 'method:', method_rate, IS_ENTCMP_METHOD_RATE, 'path:', path_rate, IS_ENTCMP_PATH_RATE);
        }
        return infrequent;
    });
    // .sort((a, b) => a.path.length - b.path.length)
    const fcmp = goodxrefs[0];
    let out = undefined;
    if (null != fcmp) {
        out = makeMethodEntityDesc({
            ref: fcmp.val,
            cmp: fcmp.cmp,
            origcmp: fcmp.origcmp,
            origcmpref: fcmp.origcmpref,
            entname: fcmp.cmp,
        });
    }
    // A blank tag was not measured, and names nothing.
    const tags = Array.isArray(methodDef.tags) ? methodDef.tags : [];
    const goodtags = tags.filter((tag) => {
        const tagdesc = metrics.found.tag[tag];
        return null != tagdesc && (!!metrics.found.cmp[tagdesc.canon] // tag matches a cmp
            || null == fcmp // there's no cmp, so use tag
        );
    });
    (0, utility_2.debugpath)(pathStr, methodName, 'TAGS', tags, goodtags, fcmp, methodDef, metrics.found);
    const ftag = goodtags[0];
    if (null != ftag) {
        const tagdesc = metrics.found.tag[ftag];
        const tagcmp = metrics.found.cmp[tagdesc.canon];
        if (tagcmp || null == fcmp) {
            if (null == out) {
                out = makeMethodEntityDesc({
                    ref: 'tag',
                    cmp: tagdesc.canon,
                    origcmp: ftag,
                    why_cmp,
                    entname: tagdesc.canon,
                });
                why_cmp.push('tag=' + out.cmp);
            }
            else if ((pathStr.includes('/' + ftag + '/') || pathStr.includes('/' + tagdesc.canon + '/'))
                && out.cmp !== tagdesc.canon) {
                const rescmp = out.cmp;
                const rescmpoccur = metrics.count.origcmprefs[out.origcmpref ?? ''] ?? 0;
                out = makeMethodEntityDesc({
                    ref: 'tag',
                    cmp: tagdesc.canon,
                    origcmp: ftag,
                    why_cmp,
                    entname: tagdesc.canon,
                });
                out.rescmp = rescmp;
                out.rescmpoccur = rescmpoccur;
                why_cmp.push('tag/path=' + out.cmp);
            }
        }
    }
    if (null != out) {
        why_cmp.push('cmp/resolve=' + out.cmp);
        out.why_cmp = why_cmp;
        out.cmpoccur = metrics.count.origcmprefs[out.origcmpref ?? ''] ?? 0;
        out.path_rate = 0 == metrics.count.path ? -1 : (out.cmpoccur / metrics.count.path);
        out.method_rate = 0 == metrics.count.method ? -1 : (out.cmpoccur / metrics.count.method);
        methodDef.MethodEntity = out;
    }
    (0, utility_2.debugpath)(pathStr, methodName, 'CMP-NAME', out, origxrefs, cleanxrefs, goodxrefs, goodtags);
}
function ResolveEntityName(spec) {
    const ctx = spec.ctx;
    const data = spec.data;
    const mdesc = spec.node.val;
    const methodName = mdesc.method;
    const pathStr = mdesc.path;
    const work = spec.data.work;
    const pathDesc = work.pathmap[pathStr];
    const parts = pathDesc.parts;
    work.entity.count.seen++;
    let ment;
    ment = mdesc.MethodEntity;
    const why_path = [];
    if (null == ment) {
        why_path.push('no-desc');
        mdesc.MethodEntity = makeMethodEntityDesc({});
        ment = mdesc.MethodEntity;
    }
    why_path.push(...(ment.why_cmp ?? []));
    const pm = matchEntityPath(parts);
    // A join counts only where it changes the entity the shape gives, so a path
    // the shape already names keeps the shape's reasons and actions.
    const verb_on_parent = ment.verb_on_parent;
    const why_shape = [];
    const shaped = pathEntityName(data, mdesc, parts, pm, work.pathowner, why_shape);
    const item = itemOfCollection(data, mdesc, parts);
    const owner = null == item ? samePathOwner(mdesc, work) : null;
    const parent = null == item && null == owner ? collectionOwner(mdesc, parts, work) : null;
    const cmp = ment.cmp;
    let entname = shaped;
    if (null != owner && (null == shaped ||
        (0, utility_2.resplitFromCmp)(owner.entname, cmp, [], work.wordBreaks) !==
            (0, utility_2.resplitFromCmp)(shaped, cmp, [], work.wordBreaks))) {
        ment.verb_on_parent = verb_on_parent;
        ment.same_path = owner.entname;
        why_path.push('same-path-tag=' + owner.entname + '/' + owner.method);
        entname = owner.entname;
    }
    else if (null != parent && parent !== cmp) {
        why_path.push('collection-tag=' + parent);
        entname = parent;
    }
    else {
        why_path.push(...why_shape);
    }
    if (null == entname) {
        work.entity.count.unresolved++;
        entname = 'entity' + work.entity.count.unresolved;
    }
    entname = (0, utility_2.resplitFromCmp)(entname, cmp, why_path, work.wordBreaks);
    if (null != item) {
        why_path.push(item.why + '=' + item.name);
        entname = item.name;
    }
    // Keep the pre-truncation name so a truncated-name collision can tell a
    // re-encounter of the SAME origin (merge) from a genuinely different one
    // (numeric suffix) — see ensureMinEntityName.
    const rawEntname = entname;
    // A numbered stored form, or an entity's own name a verb reads, is kept,
    // since a cut would drop its number.
    if (true !== item?.stored && null == work.entmap[entname]) {
        entname = (0, utility_2.ensureMinEntityName)(entname, work.entmap);
    }
    const entdesc = work.entmap[entname] = work.entmap[entname] ?? {
        name: entname,
        id: 'N' + ('' + Math.random()).substring(2, 10),
        op: {},
        why_path,
        ...ment,
        longname: rawEntname,
    };
    entdesc.path = (entdesc.path || {});
    entdesc.path[pathStr] = entdesc.path[pathStr] || {
        rename: { param: {} },
        why_rename: { why_param: {} },
        pm,
    };
    entdesc.path[pathStr].op = entdesc.path[pathStr].op || {};
    entdesc.path[pathStr].why_path = why_path;
    ment.entname = entname;
    ment.pm = pm;
    // Which entity took each path+method, in resolution order. verbOnParent
    // reads the item path's GET owner from here: a t/p/ item path can be
    // split across entities by method (a PUT answering with a one-off
    // acknowledgement is named after it), and the parent of a verb is the
    // entity a read of the item returns.
    work.pathowner[pathStr] = work.pathowner[pathStr] ?? {};
    work.pathowner[pathStr][methodName] = entname;
    markRecordOwner(work.recordowner, pathStr, parts, ment, entname);
    // Same guard, same reason: the formatting is the cost, not the call.
    if ((0, utility_2.debugpathOn)()) {
        (0, utility_2.debugpath)(pathStr, methodName, 'RESOLVE-ENTITY-NAME', (0, utility_2.formatJSONIC)({ entdesc, ment }, { hsepd: 0, $: true, color: true }));
    }
}
// A method named only from its tag, as a DELETE answering 204 is, joins the
// entity a read of the same path resolved to when that read carries the same
// tag: the tag then groups the path's routes and names no other resource.
function samePathOwner(mdesc, work) {
    const ment = mdesc.MethodEntity;
    const owner = work.pathowner[mdesc.path];
    if (null == owner) {
        return null;
    }
    if ('tag' !== ment?.ref) {
        return null == ment?.cmp ? componentReadOwner(mdesc.path, owner, work.methods.map((m) => ({ path: m.path, method: m.method, cmp: m.MethodEntity }))) : null;
    }
    const tags = mdesc.tags ?? [];
    for (const method of ['GET', 'QUERY', 'PUT', 'PATCH']) {
        const entname = owner[method];
        const read = work.methods.find((m) => m.path === mdesc.path && m.method === method);
        if (null != entname && (read?.tags ?? []).some((tag) => tags.includes(tag))) {
            return { entname, method };
        }
    }
    return null;
}
// A method that answers no component of its own joins the entity a read of
// its path takes from the component that read answers.
function componentReadOwner(pathStr, owner, routes) {
    for (const method of ['GET', 'QUERY']) {
        const entname = owner[method];
        const read = routes.find((r) => r.path === pathStr && r.method === method)?.cmp;
        if (null != entname && null != read && 'tag' !== read.ref && entname === read.cmp) {
            return { entname, method };
        }
    }
    return null;
}
// A component's name cleaned of its affixes and the definition's namespace;
// a measured component counts as known with or without the namespace.
function cleanCmp(data, name) {
    const refs = data.guide.metrics.count.origcmprefs;
    const ns = data.work.cmpNamespace ?? null;
    return (0, utility_2.cleanComponentName)(name, (n) => null != refs[n] || (null != ns && null != refs[ns + '_' + n]), ns);
}
// A method named only from its tag, on a verb route beneath an item, joins the
// entity that owns the item's collection, so its verb becomes that entity's
// action. The verb is a singular word or a pair of them, behind an optional
// `actions`, and the entity is named for the collection; a plural word is a
// sub-collection.
function collectionOwner(mdesc, parts, work) {
    const first = parts.findIndex(isParam);
    if ('tag' !== mdesc.MethodEntity?.ref || first < 1 || first === parts.length - 1 ||
        parts.slice(first + 1).some(isParam)) {
        return null;
    }
    const words = parts.slice(first + 1);
    const verb = 2 === words.length && 'action' === (0, utility_2.canonize)(words[0]) ? words.slice(1) : words;
    if (2 < verb.length || !verb.every(isSingular)) {
        return null;
    }
    const collection = '/' + parts.slice(0, first).join('/');
    const path = Object.keys(work.pathowner).sort(refcount_1.byCodePoint)
        .find((p) => collection === (0, utility_2.guidePath)(p));
    const owners = null == path ? {} : work.pathowner[path];
    const owner = owners.GET ?? owners.QUERY ?? owners.POST ?? null;
    return owner === (0, utility_2.canonize)(parts[first - 1]) ? owner : null;
}
// The name a method's path shape and component give it, or null where neither
// does; a read that views an item joins it, and a POST that reads or commands
// is named for what it reads or sends.
function pathEntityName(data, mdesc, parts, pm, pathowner, why) {
    const ment = mdesc.MethodEntity;
    const joined = methodOf(mdesc.path) ?? procedureOf(mdesc.path) ??
        idsOfItem(data, parts, pathowner) ?? singletonPartOf(data, parts, pathowner) ??
        readOfItem(data, mdesc, parts, pathowner);
    if (null != joined) {
        ment.verb_on_parent = parts[parts.length - 1] ?? joined.action;
        ment.view_on_parent = 'method-name' !== joined.why && utility_2.READ_METHODS.includes(mdesc.method);
        ment.view_action = joined.action;
        why.push(joined.why + '=' + joined.parent);
        return joined.parent;
    }
    const link = relationshipOf(data, parts, pathowner);
    if (null != link) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_on_parent = utility_2.READ_METHODS.includes(mdesc.method);
        ment.view_action = link.action;
        why.push('relationship=' + link.parent);
        return link.parent;
    }
    const single = singletonOf(data, mdesc.path);
    if (null != single) {
        const name = shownName(data, cleanCmp(data, (0, utility_2.canonizeCmpName)((0, utility_2.cmpRefName)(single))), mdesc.path);
        mdesc.MethodEntity.singleton = true;
        why.push('singleton=' + name);
        return name;
    }
    const verb = verbOfItem(data, mdesc, parts, pathowner);
    if (null != verb) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_on_parent = utility_2.READ_METHODS.includes(mdesc.method);
        ment.view_action = verb.action;
        why.push('verb-of-item=' + verb.parent);
        return verb.parent;
    }
    const view = viewOfItem(data, mdesc, parts, pathowner);
    if (null != view) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_on_parent = true;
        ment.view_action = view.action;
        why.push('view-of-item=' + view.parent);
        return view.parent;
    }
    const write = subWriteOfItem(data, mdesc, parts, pathowner);
    if (null != write) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_action = write.action;
        why.push('sub-write=' + write.parent);
        return write.parent;
    }
    const variant = variantOfCollection(data, mdesc, parts, pathowner);
    if (null != variant) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_action = variant.action;
        why.push('variant=' + variant.parent);
        return variant.parent;
    }
    const keyed = keyNounOf(data, mdesc, parts);
    if (null != keyed) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_on_parent = utility_2.READ_METHODS.includes(mdesc.method);
        ment.view_action = keyed.action;
        why.push('key-noun=' + keyed.parent);
        return keyed.parent;
    }
    const queued = asyncResultOf(data, mdesc, parts);
    if (null != queued) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_action = queued.action;
        why.push('async-result=' + queued.parent);
        return queued.parent;
    }
    const command = commandOfItem(data, mdesc, parts, pathowner);
    if (null != command) {
        const ment = mdesc.MethodEntity;
        ment.verb_on_parent = parts[parts.length - 1];
        ment.view_action = command.action;
        why.push('command-of-item=' + command.parent);
        return command.parent;
    }
    // A short literal names nothing: the component the route answers, else
    // the route's key, else what a route with no literal is named by, else the
    // padded literal.
    if (null != pm && shortLiteral(pm, parts)) {
        why.push('short-literal');
        const answered = answeredCmp(data, mdesc);
        if (null != answered) {
            why.push('answers=' + answered);
            return answered;
        }
        const key = keyParamOf(data.def, mdesc.path, data.work);
        const noun = null == key || /version/i.test(key) ? '' : (0, utility_1.paramNoun)(key);
        if (3 <= noun.length) {
            why.push('infer-key=' + key);
            return noun;
        }
        return inferEntityName(data, mdesc, parts.filter(isParam), why) ??
            shapeEntityName(data, mdesc, parts, pm, pathowner, why);
    }
    // A read whose literal is a lone verb or a generic word is named for what
    // it answers; a write stays a command.
    if (null != pm && utility_2.READ_METHODS.includes(mdesc.method) && nounless(pm, parts)) {
        const answered = answeredCmp(data, mdesc);
        if (null != answered) {
            why.push('nounless;answers=' + answered);
            return answered;
        }
    }
    const shaped = shapeEntityName(data, mdesc, parts, pm, pathowner, why);
    if (null == pm || null == shaped) {
        return shaped;
    }
    const read = postRead(mdesc, pm, parts, why);
    if (null != read) {
        return '' === read ? shaped : read;
    }
    return commandName(data, mdesc, pm, parts, why) ?? commandTwin(data, mdesc, pm, parts, why) ?? shaped;
}
// A verb on a parent takes the name pathowner holds for the parent.
function shapeEntityName(data, mdesc, parts, pm, pathowner, why) {
    if ('t/p/t/' === pm?.expr) {
        return entityPathMatch_tpte(data, pm, mdesc, pathowner, why);
    }
    else if ('t/p/' === pm?.expr) {
        return entityPathMatch_tpe(data, pm, mdesc, why);
    }
    else if ('p/t/' === pm?.expr) {
        return entityPathMatch_pte(data, pm, mdesc, pathowner, why);
    }
    else if ('t/' === pm?.expr) {
        return entityPathMatch_te(data, pm, mdesc, why);
    }
    else if ('t/p/p' === pm?.expr) {
        return entityPathMatch_tpp(data, pm, mdesc, why);
    }
    return inferEntityName(data, mdesc, parts, why);
}
// The entity a path's own record names, where the record carries the name the
// path's last segment gives.
function markRecordOwner(recordowner, pathStr, parts, ment, entname) {
    const last = parts.filter((part) => !isParam(part)).pop();
    if (null == recordowner[pathStr] && isSchemaRef(ment.ref) &&
        entname === ment.cmp && null != last && entname === (0, utility_1.literalName)(last)) {
        recordowner[pathStr] = entname;
    }
}
function RenameParams(spec) {
    const ctx = spec.ctx;
    const data = spec.data;
    const mdesc = spec.node.val;
    const ment = mdesc.MethodEntity;
    const pathStr = mdesc.path;
    const work = spec.data.work;
    const entname = mdesc.MethodEntity.entname;
    const entdesc = work.entmap[entname];
    const pathdesc = spec.data.work.pathmap[pathStr];
    const methodName = mdesc.method;
    const pathDesc = entdesc.path[pathStr];
    pathDesc.rename = (pathDesc.rename ?? { param: {} });
    pathDesc.why_rename = (pathDesc.why_rename ?? { why_param: {} });
    pathDesc.action = (pathDesc.action ?? {});
    pathDesc.why_action = (pathDesc.why_action ?? {});
    const paramRenameCapture = {
        rename: pathDesc.rename.param = (pathDesc.rename.param ?? {}),
        why: pathDesc.why_rename.why_param = (pathDesc.why_rename.why_param ?? {}),
    };
    const parts = verbParts(pathdesc.parts);
    const applySnakeCaseRename = () => {
        for (const part of parts) {
            if (!isParam(part))
                continue;
            const placeholder = (0, utility_1.paramOf)(part);
            const snake = (0, utility_2.depluralize)((0, jostraca_2.snakify)((0, utility_2.normalizeFieldName)(placeholder)));
            if (snake !== placeholder && paramRenameCapture.rename[placeholder] === undefined) {
                paramRenameCapture.why[placeholder] = (paramRenameCapture.why[placeholder] ?? []);
                updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, placeholder, snake, 'snake-case');
            }
        }
    };
    // id needs to be t/p/
    const multParamEndMatch = (0, utility_2.pathMatch)(mdesc.path, 'p/p/');
    if (multParamEndMatch) {
        applySnakeCaseRename();
        ment.rename = paramRenameCapture.rename;
        ment.why_rename = paramRenameCapture.why;
        return;
    }
    const origParams = [];
    // A trailing parameter filters a path whose read answers a page of records
    // or a map of them, and picks the record a random, classifier or lookup
    // route answers.
    const filtered = pathAnswersPage(pathdesc.def, pathStr, ment.pm, work.listed) ||
        pathAnswersRecordMap(pathdesc.def) || randomRoute(parts) ||
        selectorRoute(parts, pathdesc.def, entdesc.name);
    for (let partI = 0; partI < parts.length; partI++) {
        let partStr = parts[partI];
        if (isParam(partStr)) {
            origParams.push((0, utility_1.paramOf)(partStr).replace(/\*/g, ''));
            const why = [];
            const oldParam = (0, utility_1.paramOf)(partStr);
            paramRenameCapture.why[oldParam] = (paramRenameCapture.why[oldParam] ?? []);
            const lastPart = partI === parts.length - 1;
            const secondLastPart = partI === parts.length - 2;
            const notLastPart = partI < parts.length - 1;
            const hasParent = 0 < partI && !isParam(parts[partI - 1]);
            const parentName = hasParent ? (0, utility_1.literalName)(parts[partI - 1]) : null;
            const not_exact_id = 'id' !== oldParam;
            const probably_an_id = oldParam.endsWith('id')
                || oldParam.endsWith('Id')
                || (0, utility_2.canonize)(oldParam) === parentName
                // GitHub-style `<parent>_number` keys (pull_number, issue_number):
                // the parent's own key under another name. Only when the param sits
                // under its own entity, so a nested collection keeps its parent key.
                || (oldParam.endsWith('_number') && parentName === entdesc.name);
            (0, utility_2.debugpath)(pathStr, mdesc.method, 'RENAME-PARAM-PART', parts, partI, partStr, {
                lastPart,
                secondLastPart,
                notLastPart,
                hasParent,
                parentName,
                not_exact_id,
                probably_an_id,
            });
            // Id-like not at end, and after a possible entname.
            // .../parentent/{id}/...
            if (probably_an_id
                && hasParent
                && notLastPart) {
                why.push('maybe-parent');
                // An entity named for the parent and the segment after the parameter
                // is a resource of the parent, so the parameter is the parent's key.
                if (secondLastPart
                    && 'id' !== parentName
                    && parentName !== entdesc.name
                    && entdesc.name.startsWith(parentName + '_')
                    && entdesc.name.endsWith((0, utility_2.canonize)(parts[partI + 1]))) {
                    if (!isNameParam(oldParam)) {
                        updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, parentName + '_id', 'parent-resource:' + parentName);
                        why.push('parent-resource');
                    }
                }
                // actually an action
                else if (secondLastPart
                    && parentName !== entdesc.name
                    && entdesc.name.startsWith(parentName + '_')) {
                    updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, 'id', 'action-parent:' + entdesc.name);
                    why.push('action');
                    updateAction(methodName, oldParam, parts[partI + 1], entdesc, pathDesc, 'action-not-parent');
                }
                else if (hasParent && parentName === entdesc.name) {
                    updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, 'id', 'id-parent-ent');
                    why.push('id-parent-ent');
                }
                else if (!isNameParam(oldParam)) {
                    updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, parentName + '_id', 'parent:' + parentName);
                    why.push('parent');
                }
            }
            // /api/foo/{foo}/bar/...
            // param matches parent entname, but is not _id format
            // At end, but not called id.
            // .../ent/{not-id}
            else if (lastPart
                && not_exact_id
                && !filtered
                && (!hasParent
                    || (parentName === entdesc.name
                        || entdesc.name.endsWith('_' + parentName)
                        || verbAfterNoun(parts, partI, entdesc.name)))) {
                updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, 'id', 'end-id;' + methodName + ';parent=' + hasParent + '/' + parentName);
                why.push('end-id');
            }
            // Mot at end, has preceding non-param part.
            // .../parentent/{paramname}/...
            else if (notLastPart
                && 1 < partI
                && hasParent) {
                why.push('has-parent');
                // Actually primary ent with an action$ suffix
                if (secondLastPart) {
                    why.push('second-last');
                    if ('id' !== oldParam
                        // && fixEntName(partStr) === entdesc.name
                        && (0, utility_1.literalName)(partStr) === entdesc.name) {
                        updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, 'id', 'end-action');
                        why.push('end-action');
                        updateAction(methodName, oldParam, parts[partI + 1], entdesc, pathDesc, 'end-action');
                    }
                    else {
                        why.push('not-end-action');
                    }
                }
                // Not primary ent.
                else {
                    why.push('default');
                    let newParamName = parentName + '_id';
                    if (newParamName != oldParam && !isNameParam(oldParam)) {
                        updateParamRename(ctx, data, pathStr, methodName, paramRenameCapture, oldParam, newParamName, 'not-primary');
                        why.push('not-primary');
                    }
                }
            }
            why.push('done');
            if (paramRenameCapture.rename[oldParam] === oldParam) {
                why.push('delete-dup');
                delete paramRenameCapture.rename[oldParam];
                delete paramRenameCapture.why[oldParam];
            }
            (0, utility_2.debugpath)(pathStr, methodName, 'RENAME-PARAM', {
                pathStr,
                methodName,
                partStr,
                why,
                oldParam,
                lastPart,
                secondLastPart,
                notLastPart,
                hasParent,
                parentName,
                not_exact_id,
                probably_an_id,
                paramRenameCapture,
                entdesc
            });
        }
    }
    applySnakeCaseRename();
    ment.rename = paramRenameCapture.rename;
    ment.why_rename = paramRenameCapture.why;
    ment.rename_orig = origParams;
}
function FindActions(spec) {
    const mdesc = spec.node.val;
    const pathStr = mdesc.path;
    const work = spec.data.work;
    const ment = mdesc.MethodEntity;
    const entname = ment.entname;
    const entdesc = work.entmap[entname];
    const pathdesc = entdesc.path[pathStr];
    const methodName = mdesc.method;
    pathdesc.action = (pathdesc.action ?? {});
    pathdesc.why_action = (pathdesc.why_action ?? {});
    // The read the method joined has already found the path's actions; the
    // method's own tag names no resource on this path.
    if (null != ment.same_path) {
        return;
    }
    const parts = verbParts(spec.data.work.pathmap[pathStr].parts)
        .filter((part, i, all) => all.length - 1 === i || !NUMBER_PART_RE.test(part));
    const fourthLastPart = parts[parts.length - 4];
    const fourthLastPartCanon = (0, utility_1.literalName)(fourthLastPart);
    const thirdLastPart = parts[parts.length - 3];
    const thirdLastPartCanon = (0, utility_1.literalName)(thirdLastPart);
    const secondLastPart = parts[parts.length - 2];
    const secondLastPartCanon = (0, utility_1.literalName)(secondLastPart);
    const lastPart = parts[parts.length - 1];
    const lastPartCanon = actionWord(lastPart);
    const cmp = ment.cmp;
    if (null != ment.verb_on_parent) {
        if (isVerb(lastPart) || null != ment.view_action) {
            const name = ment.view_action ?? lastPartCanon;
            pathdesc.action[name] = pathdesc.action[name] ?? {
                why_action: ['ent', entdesc.name, 'verb-on-parent', lastPart, methodName],
            };
        }
    }
    // A route its record names ends in its collection's literal, not an action.
    else if (true === ment.record_named) {
        // The collection_action below still applies.
    }
    // /api/foo/bar where foo is the entity and bar is the action, no id param
    else if (secondLastPartCanon === cmp
        || secondLastPartCanon === ment.origcmp
        || secondLastPartCanon === entname) {
        if (isVerb(lastPart)) {
            updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, 'no-param');
        }
    }
    //  /api/foo/{param}/action
    else if (thirdLastPartCanon === cmp
        || thirdLastPartCanon === ment.origcmp
        || thirdLastPartCanon === entname) {
        if (isParam(secondLastPart) && isVerb(lastPart)) {
            updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, 'ent-param-2nd-last');
        }
    }
    //  /api/foo/{param}/action/subaction
    else if (fourthLastPartCanon === cmp
        || fourthLastPartCanon === ment.origcmp
        || fourthLastPartCanon === entname) {
        if (isParam(thirdLastPart) && isVerb(secondLastPart) && isVerb(lastPart)) {
            const oldActionName = secondLastPart + '/' + lastPart;
            // `actions` only gathers the verbs: /{id}/actions/cancel is cancel.
            const actionName = 'action' === secondLastPartCanon ? lastPartCanon :
                secondLastPartCanon + '_' + lastPartCanon;
            updateAction(methodName, oldActionName, actionName, entdesc, pathdesc, 'ent-param-3rd-last');
        }
        //  /api/foo/{parent}/{param}/action
        else if (isParam(thirdLastPart) && isParam(secondLastPart) && isVerb(lastPart)) {
            updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, 'ent-keys-2nd-last');
        }
    }
    //  /api/foo/{a}/{b}/{c}/action
    else if (isVerb(lastPart) && keyRunBefore(parts, (part) => {
        const canon = (0, utility_1.literalName)(part);
        return canon === cmp || canon === ment.origcmp || canon === entname;
    })) {
        updateAction(methodName, lastPart, lastPartCanon, entdesc, pathdesc, 'ent-keys-before-last');
    }
    if (null != ment.collection_action) {
        pathdesc.action[ment.collection_action] = pathdesc.action[ment.collection_action] ?? {
            why_action: ['ent', entdesc.name, 'collection', ment.collection_action, methodName],
        };
    }
    (0, utility_2.debugpath)(pathStr, methodName, 'FIND-ACTIONS', cmp, parts, pathdesc.action, pathdesc.why_action);
    // return pathdesc.action
}
function ResolveOperation(spec) {
    const mdesc = spec.node.val;
    const ment = mdesc.MethodEntity;
    const pathStr = mdesc.path;
    const work = spec.data.work;
    const parts = work.pathmap[pathStr].parts;
    const entname = mdesc.MethodEntity.entname;
    const entdesc = work.entmap[entname];
    const methodName = mdesc.method;
    const why_op = ment.why_op = [];
    let opname = METHOD_IDOP[methodName];
    let standard_opname = opname;
    if (null == opname) {
        why_op.push('no-op:' + methodName);
        return;
    }
    if ('load' === standard_opname) {
        const islist = true !== ment.view_on_parent && true !== ment.singleton &&
            isListResponse(mdesc, ment.pm, pathStr, why_op, work.listed, utility_1.responseSchema);
        const nested = islist || true === ment.view_on_parent || true === ment.singleton ? null :
            nestedList(spec.data, mdesc, entdesc);
        if (null != nested) {
            why_op.push('nested-list:' + nested.key);
        }
        opname = islist || null != nested ? 'list' : opname;
        if (true === ment.view_on_parent) {
            why_op.push('view');
        }
    }
    else if ('create' === standard_opname &&
        (true === ment.post_read || null != postReadVerb(mdesc, ment.pm, parts))) {
        opname = 'list';
        why_op.push('post-read');
    }
    else {
        why_op.push('not-load');
    }
    ment.opname = opname;
    ment.why_opname = why_op;
    // Tally access-token exchanges per entity. An entity whose ops are ALL
    // exchange is deactivated in BuildEntity: it is credential plumbing, not a
    // resource. Counted here rather than in BuildEntity because this is where
    // an op is known to be real — the `no-op` early return above has already
    // discarded the methods that never become operations.
    entdesc.total_ops = (entdesc.total_ops ?? 0) + 1;
    if (null != (0, utility_1.authExchangeOp)(mdesc, (0, utility_1.specSecuredByDefault)(spec.data.def))) {
        entdesc.authexchange_ops = (entdesc.authexchange_ops ?? 0) + 1;
    }
    const pathdesc = entdesc.path[pathStr];
    pathdesc.ops = (pathdesc.ops ?? 0) + 1;
    pathdesc.deprecated_ops = (pathdesc.deprecated_ops ?? 0) + (true === mdesc.deprecated ? 1 : 0);
    const op = pathdesc.op;
    const opdef = {
        method: methodName,
        why_op: why_op.join(';')
    };
    if (null == op[opname]) {
        op[opname] = opdef;
        ment.opkey = opname;
    }
    // Conflicting methods for same operation
    // METHOD_CONSIDER_ORDER wins
    // Add operation using method name
    else {
        ment.opkey = methodName.toLowerCase();
        op[ment.opkey] = { ...opdef, op: opname };
    }
    (0, utility_2.debugpath)(pathStr, methodName, 'ResolveOperation', standard_opname, opname, why_op, op);
}
// The guide step holds these until the project guide can settle them.
function readWarning(ctx, method, path, subject, advice) {
    if (Array.isArray(ctx?.settle)) {
        ctx.settle.push({ method, path, subject, advice });
    }
    else {
        ctx?.warn?.({ note: subject + ': ' + advice });
    }
}
// A list that drops lists of records beside the one it reads, or reads one
// beside other data, is named, so guide.aontu can declare what it lists.
function warnListBody(ctx, method, path, read) {
    const { res, key, props, listed } = read;
    if (null == props || null == res)
        return;
    const reads = 'list ' + method + ' ' + path + ' reads ' + res;
    const lists = (0, utility_1.recordLists)(props);
    const dropped = null == key ? [] : lists.filter((k) => k !== key);
    if (0 < dropped.length) {
        readWarning(ctx, method, path, reads + ' and drops ' +
            dropped.map((k) => '`' + k + '`').join(', '), 'declare the one it reads in guide.aontu');
    }
    else if (null != key && key !== listed && lists.includes(key) &&
        key !== (0, utility_1.singleEnvelope)(props, 'list')) {
        readWarning(ctx, method, path, reads + ', beside data of the object it is in', 'declare what it lists in guide.aontu');
    }
}
// What one record's read leaves out, such as the password of a new server.
function warnRecordBody(ctx, opname, method, path, read) {
    const { res, key, props } = read;
    if (null == key || null == props)
        return;
    const lists = (0, utility_1.recordLists)(props);
    const dropped = (0, struct_1.keysof)(props).filter((k) => k !== key && !(0, utility_1.isStatusWord)(k) &&
        (lists.includes(k) || !(0, utility_1.describesAnswer)(props, k)));
    if (0 < dropped.length) {
        readWarning(ctx, method, path, opname + ' ' + method + ' ' + path + ' reads ' + res +
            ' and drops ' + dropped.map((k) => '`' + k + '`').join(', '), 'declare the one it reads in guide.aontu');
    }
}
function bodyKey(res) {
    return 'string' === typeof res ? res.match(/^`body\.([^.`]+)`$/)?.[1] : undefined;
}
const LIST_NAME_RE = /^(results?|items|records|data|entries|values?|objects|list|content)$/i;
// The list the route's last word names, as `/event/{key}/rankings` does, else
// a page's one of a common name, else the one another word names.
function routeRecordList(props, path, rescmp) {
    const lists = (0, utility_1.recordLists)(props ?? {}).filter((k) => !(0, utility_1.isStatusWord)(k) &&
        (null == rescmp || (0, utility_1.listItems)(props[k])?.['x-ref'] !== rescmp));
    if (lists.length < 2) {
        return null;
    }
    const [last, ...earlier] = routeWords(path);
    const common = (0, utility_1.holdsOwnData)(props) && !(0, utility_1.holdsPagePosition)(props) ? null :
        onlyOne(lists.filter((k) => LIST_NAME_RE.test(k)));
    return namedList(lists, last) ?? common ??
        earlier.map((word) => namedList(lists, word)).find((k) => null != k) ?? null;
}
// What a route's literals after its last parameter name, the last first.
function routeWords(path) {
    const parts = path.split(/[/:]/).filter((part) => '' !== part);
    return parts.slice(1 + parts.map((part) => isParam(part)).lastIndexOf(true)).map(utility_2.canonize)
        .filter((word) => '' !== word && !READ_VERBS.includes(word)).reverse();
}
function namedList(lists, word) {
    return null == word ? null : onlyOne(lists.filter((k) => (0, utility_2.canonize)(k) === word)) ??
        onlyOne(lists.filter((k) => (0, utility_2.canonize)(k).endsWith('_' + word) || word.endsWith('_' + (0, utility_2.canonize)(k))));
}
function onlyOne(found) {
    return 1 === found.length ? found[0] : null;
}
// Named for the entity, else for the last words of its name, else the one list
// of the entity's component; a list of the response's own component is nested.
function entityRecordList(data, props, name, rescmp) {
    const lists = (0, utility_1.recordLists)(props ?? {}).filter((k) => null == rescmp || (0, utility_1.listItems)(props[k])?.['x-ref'] !== rescmp);
    const exact = lists.find((k) => (0, utility_2.canonize)(k) === name);
    if (null != exact) {
        return exact;
    }
    const tail = lists.filter((k) => name.endsWith('_' + (0, utility_2.canonize)(k)))
        .sort((a, b) => (0, utility_2.canonize)(b).length - (0, utility_2.canonize)(a).length);
    if (0 < tail.length) {
        return tail[0];
    }
    const own = lists.filter((k) => {
        const ref = (0, utility_1.listItems)(props[k])?.['x-ref'];
        return 'string' === typeof ref && cleanCmp(data, (0, utility_2.cmpRefName)(ref)) === name;
    });
    return 1 === own.length ? own[0] : null;
}
function openEnvelope(mdesc) {
    const body = (0, utility_2.mergedProperties)((0, utility_1.responseSchema)(successResponse(mdesc.responses)));
    const key = (0, utility_1.singleEnvelope)((0, utility_1.lessRequestProps)(body), 'load');
    const props = null == key || /[.`$]/.test(key) ? undefined : (0, utility_2.mergedProperties)(body?.[key]);
    return null == key || null == props ? null : { key, props, body };
}
// Names that wrap an answer without naming what it is.
const ENVELOPE_RE = /^(data|results?|body|payload|contents?|elements?|_?embedded)$|response$/i;
// The list inside an envelope, such as `data.payees`: the one the route or the
// entity is named for, else that of a page. Under a part of such a name, as the
// `offers` of a hotel are, a list beside data of its record is a field of it.
function nestedList(data, mdesc, entdesc) {
    const outer = openEnvelope(mdesc);
    const lists = (0, utility_1.recordLists)(outer?.props ?? {}).filter((k) => !(0, utility_1.isStatusWord)(k));
    if (null == outer || 0 === lists.length) {
        return null;
    }
    const word = routeWords(mdesc.path)[0];
    const named = isParam((0, utility_2.guideParts)(mdesc.path).pop() ?? '') ? null :
        namedList(lists, word) ?? entityRecordList(data, outer.props, entdesc.name);
    const beside = (0, struct_1.keysof)(outer.props).filter((k) => k !== (named ?? lists[0]) && !(0, utility_1.describesAnswer)(outer.props, k));
    const field = null != named && ![word, entdesc.name].includes((0, utility_2.canonize)(named)) &&
        beside.some((k) => (0, utility_1.isEntityWrapperProp)(outer.props[k]));
    const page = 0 === beside.length && 1 === lists.length &&
        (ENVELOPE_RE.test(outer.key) || (0, utility_2.canonize)(outer.key) === (0, utility_2.canonize)(lists[0]));
    return field || (null == named && !page) ? null : nestedRead(outer, named ?? lists[0], named);
}
// The record named for the entity inside an envelope, such as `data.payee`: all
// the envelope holds, but for values beside it where the envelope names nothing.
function nestedRecord(data, mdesc, entdesc) {
    const outer = openEnvelope(mdesc);
    const names = [entdesc.origname, entdesc.name];
    if (null == outer || names.includes((0, jostraca_2.snakify)(outer.key))) {
        return null;
    }
    const keys = (0, struct_1.keysof)(outer.props);
    const single = keys.find((k) => {
        const ref = outer.props[k]?.['x-ref'];
        return names.includes(k) || names.includes((0, jostraca_2.snakify)(k)) ||
            ('string' === typeof ref && cleanCmp(data, (0, utility_2.cmpRefName)(ref)) === entdesc.name);
    });
    const key = single ?? keys.find((k) => names.includes((0, utility_2.canonize)(k)));
    const prop = null == key ? null : outer.props[key];
    if (null == key || !(0, utility_1.isEntityWrapperProp)(prop) || (0, utility_1.mayBeScalar)(prop) || true === (0, utility_1.propIsList)(prop)) {
        return null;
    }
    // Under a plural name an object of undeclared names is a map of records, and
    // XML's container, `Tokens: { Token }`, is one more envelope.
    const held = (0, struct_1.keysof)((0, utility_2.mergedProperties)(prop) ?? {});
    if (0 === held.length ? null == single : 1 === held.length && (0, utility_2.canonize)(held[0]) === (0, utility_2.canonize)(key)) {
        return null;
    }
    const beside = keys.filter((k) => k !== key && !(0, utility_1.describesAnswer)(outer.props, k));
    const acts = 0 < (0, struct_1.keysof)(entdesc.path?.[mdesc.path]?.action).length;
    const loose = null != single && !acts && ENVELOPE_RE.test(outer.key) && !beside.some((k) => (0, utility_1.isEntityWrapperProp)(outer.props[k]) || ['id', entdesc.name + '_id'].includes((0, jostraca_2.snakify)(k)));
    return 0 === beside.length || loose ? nestedRead(outer, key, null) : null;
}
function nestedRead(outer, key, listed) {
    return { res: '`body.' + outer.key + '.' + key + '`', key, props: outer.props, listed, outer };
}
function responseRead(data, mdesc, entdesc, opname) {
    const ment = mdesc.MethodEntity;
    const pathStr = mdesc.path;
    const methodName = mdesc.method;
    const nested = 'list' === opname ? nestedList(data, mdesc, entdesc) : null;
    if (null != nested) {
        return nested;
    }
    let res = undefined;
    const resschema = (0, utility_1.responseSchema)(successResponse(mdesc.responses));
    const resprops = resschema?.properties;
    (0, utility_2.debugpath)(pathStr, methodName, 'TRANSFORM-RES', (0, struct_1.keysof)(resprops));
    // A response that is the component the entity is named from is the record
    // itself, though one of its properties shares the entity's name, such as
    // SaladCloud's container group and the container it runs. The entity's cmp
    // is the name after cleaning, so a UserResponse naming user stays a wrapper.
    const rescmp = resschema?.['x-ref'];
    const named = null == rescmp || null == entdesc.cmp ||
        (0, utility_2.cmpRefName)(rescmp) !== entdesc.cmp;
    // A composed response carries the record as one of its parts, such as Neon's
    // project, and may declare properties of its own beside them.
    const partprops = (0, utility_2.mergedProperties)(resschema);
    const listed = 'list' === opname ? entityRecordList(data, partprops, entdesc.name, rescmp) : null;
    // A list reads records, so an object named for the entity does not win over
    // a list of them beside it, such as the matches beside the competition a
    // page of them repeats, unless the route ends in the object's name, as
    // `/users/{id}/user-role` does. The list is found in the parts the name is.
    const example = 'list' === opname ? (0, field_1.findExampleObject)(mdesc, null) : null;
    const records = 'list' === opname && null != partprops ?
        (0, utility_1.envelopeProp)(partprops, opname, example) : null;
    const last = String(pathStr).split('/').filter((part) => '' !== part).pop() ?? '';
    // The record of another entity, such as the job a write starts, holds this
    // one only in a member it requires.
    const required = named && utility_2.CMP_REF_RE.test(rescmp ?? '') &&
        otherRecord(data.work, cleanCmp(data, (0, utility_2.cmpRefName)(rescmp)), entdesc.name) ?
        (0, utility_2.mergedRequired)(resschema) : null;
    // A record that refers to its own kind, as a folder to its folders, wraps none.
    const ownKind = (prop) => null != rescmp && [prop['x-ref'], (0, utility_1.listItems)(prop)?.['x-ref']].includes(rescmp);
    const holdsRecord = (prop, key) => (0, utility_1.isEntityWrapperProp)(prop) && !(0, utility_1.mayBeScalar)(prop) &&
        ('list' === opname || !(0, utility_1.statesArray)(prop)) &&
        !ownKind(prop) && (null == required || required.has(key)) &&
        (!records || true === (0, utility_1.propIsList)(prop) ||
            ('' !== last && !isParam(last) && (0, jostraca_2.snakify)(last) === (0, jostraca_2.snakify)(key)));
    // In the API's own casing, only beside what describes the request.
    const cased = (0, struct_1.keysof)(partprops).filter((key) => (0, jostraca_2.snakify)(key) === entdesc.name &&
        ('list' === opname || true !== (0, utility_1.propIsList)(partprops?.[key])) && (0, utility_1.standsAlone)(partprops, key));
    const wrapper = [entdesc.origname, entdesc.name, ...cased]
        .find((key) => holdsRecord(partprops?.[key], key));
    // One record with an id of its own wraps none, as a place is no wrapper of its `location`.
    const ownId = 'list' !== opname && null == required && (0, struct_1.keysof)(partprops).some((key) => ['id', entdesc.name + '_id'].includes((0, jostraca_2.snakify)(key)) && !(0, utility_1.isEntityWrapperProp)(partprops?.[key]));
    // Nor does a view, as the balance of an account only names the account.
    const isView = 'load' === opname && 0 < (0, struct_1.keysof)(entdesc.path?.[pathStr]?.action).length &&
        (0, struct_1.keysof)(partprops).some((key) => key !== wrapper && !(0, utility_1.describesAnswer)(partprops, key));
    // A property may have an empty name, which is no place to read.
    if (listed) {
        res = '`body.' + listed + '`';
    }
    else if (named && !ownId && !isView && null != wrapper) {
        res = '`body.' + wrapper + '`';
    }
    else if (resprops) {
        // The wrapper is often named for the CARDINALITY rather than the entity,
        // `{item: {...}}` from a load or `{items: [...]}` from a list. The entity's
        // own record is never a page, whatever lists it holds. One record is read
        // with all it inherits, as each Azure resource its `id`.
        const own = null != rescmp && [entdesc.cmp, entdesc.name].includes((0, utility_2.cmpRefName)(rescmp));
        const declared = 'list' === opname ? resprops : (0, utility_1.lessRequestProps)(partprops);
        const envelope = own ? (0, utility_1.singleEnvelope)(declared, opname) : (0, utility_1.envelopeProp)(declared, opname, example);
        if (envelope) {
            res = '`body.' + envelope + '`';
        }
    }
    if (null == res) {
        const envelope = (0, utility_1.composedEnvelopeProp)(resschema, opname);
        if (envelope) {
            res = '`body.' + envelope + '`';
        }
    }
    // One of several lists, chosen by its name alone, gives way to the route's.
    if ('list' === opname && !listed && (0, utility_1.recordLists)(partprops ?? {}).includes(bodyKey(res) ?? '')) {
        const routed = routeRecordList(partprops, pathStr, rescmp);
        res = null == routed ? res : '`body.' + routed + '`';
    }
    // An item that is the entity's own component is the record, as above.
    const itemref = (0, utility_1.listItems)(resschema)?.['x-ref'];
    if (null == res && 'list' === opname &&
        (null == itemref || null == entdesc.cmp || (0, utility_2.cmpRefName)(itemref) !== entdesc.cmp)) {
        const key = (0, utility_1.itemEnvelopeKey)(resschema, [entdesc.origname, entdesc.name]);
        if (null != key) {
            res = (0, utility_1.itemEnvelopeTransform)(key);
        }
    }
    // A singleton is read whole.
    if (true === ment.singleton) {
        res = undefined;
    }
    const inner = 'list' === opname ? null : nestedRecord(data, mdesc, entdesc);
    return null != inner && res === '`body.' + inner.outer?.key + '`' ? inner :
        { res, key: bodyKey(res), props: partprops, listed: null == res ? null : listed };
}
// Whether a component is the record a route named for another entity reads,
// as `GET /operations/{id}` reads Operation, known before any route is named.
function otherRecord(work, cmp, entname) {
    return cmp !== entname && Object.values(work.claimrecord).includes(cmp);
}
// Keyed as ResolveOperation keys a load.
function rekeyRead(mdesc, op, opname, why) {
    const ment = mdesc.MethodEntity;
    const { op: _named, ...opdef } = op[ment.opkey];
    delete op[ment.opkey];
    ment.why_op.push(why);
    opdef.why_op = ment.why_op.join(';');
    ment.opname = opname;
    ment.opkey = null == op[opname] ? opname : mdesc.method.toLowerCase();
    op[ment.opkey] = opname === ment.opkey ? opdef : { ...opdef, op: opname };
    return opname;
}
function ResolveTransform(spec) {
    const mdesc = spec.node.val;
    const ment = mdesc.MethodEntity;
    const pathStr = mdesc.path;
    const work = spec.data.work;
    const entname = mdesc.MethodEntity.entname;
    const entdesc = work.entmap[entname];
    const pathdesc = entdesc.path[pathStr];
    const methodName = mdesc.method;
    const op = pathdesc.op;
    let opname = ment.opname;
    let read = responseRead(spec.data, mdesc, entdesc, opname);
    // A list that would find no records, but one object or the whole body, such
    // as a page of names, is a load; a load that finds a list of them is a list.
    const place = read.props?.[read.key ?? ''];
    const last = pathStr.split('/').pop() ?? '';
    const lists = (0, utility_1.recordLists)(read.props ?? {});
    if ('list' === opname && (null == read.res ? 0 < (0, struct_1.keysof)(read.props ?? {}).length :
        true !== (0, utility_1.propIsList)(place) && (0, utility_1.isEntityWrapperProp)(place))) {
        opname = rekeyRead(mdesc, op, 'load', 'one-record');
        read = responseRead(spec.data, mdesc, entdesc, opname);
    }
    else if ('load' === opname && null == read.res && !ment.singleton && !isParam(last) &&
        [entdesc.origname, entdesc.name].some((name) => lists.includes(name) && (0, utility_1.statesArray)(read.props[name]))) {
        opname = rekeyRead(mdesc, op, 'list', 'records');
        read = responseRead(spec.data, mdesc, entdesc, opname);
    }
    // The request transform is the operation step's, read from the body the guide names.
    const transform = {
        res: read.res,
    };
    if ('list' === opname) {
        warnListBody(spec.ctx, methodName, pathStr, read);
        // Where a page keeps its metadata, and the parameters that ask for one.
        const held = null != read.key && true === (0, utility_1.propIsList)(read.props?.[read.key]) ?
            (0, utility_1.pageTransform)(read.props, read.key, read.outer) : undefined;
        const page = { ...held, ...(0, utility_1.pageParams)(askedNames(spec.data.def, mdesc), held) };
        if (0 < (0, struct_1.keysof)(page).length) {
            transform.page = page;
        }
    }
    else {
        warnRecordBody(spec.ctx, opname, methodName, pathStr, read);
    }
    const opkey = ment.opkey ?? opname;
    if (!(0, struct_1.isempty)(transform) && null != op[opkey]) {
        op[opkey].transform = transform;
    }
}
// An API that keeps older versions of a route beside the current one gives
// every version the same selector, so only the first would ever be reached.
// The highest version with an operation the spec does not deprecate is the
// route; each other version becomes an action named for it (v1, v2), or
// suffixes the action its path already has, so it stays reachable.
function VersionActions(spec) {
    const entdesc = spec.node.val;
    const groups = {};
    for (const pathStr of (0, utility_2.sortedKeys)(entdesc.path)) {
        const vm = pathStr.match(/\/v(\d+)(?=\/|$)/);
        if (null == vm) {
            continue;
        }
        const key = pathStr.replace(/\/v\d+(?=\/|$)/, '/v');
        groups[key] = groups[key] ?? [];
        groups[key].push({ path: pathStr, version: Number(vm[1]) });
    }
    for (const members of Object.values(groups)) {
        if (members.length < 2) {
            continue;
        }
        const live = members.filter((m) => {
            const pathdesc = entdesc.path[m.path];
            return (pathdesc.deprecated_ops ?? 0) < (pathdesc.ops ?? 0);
        });
        const route = (0 < live.length ? live : members)
            .reduce((a, b) => b.version > a.version ? b : a);
        for (const m of members) {
            if (m === route) {
                continue;
            }
            const pathdesc = entdesc.path[m.path];
            const vname = 'v' + m.version;
            const why = ['ent', entdesc.name, 'version', vname, 'behind', route.path];
            const actions = pathdesc.action ?? {};
            pathdesc.action = {};
            for (const actname of (0, utility_2.sortedKeys)(actions)) {
                pathdesc.action[actname + '_' + vname] = {
                    why_action: [...actions[actname].why_action, ...why],
                };
            }
            if (0 === (0, utility_2.sortedKeys)(actions).length) {
                pathdesc.action[vname] = { why_action: why };
            }
        }
    }
}
function BuildEntity(spec) {
    const entdesc = spec.node.val;
    const guide = spec.data.guide;
    guide.metrics.count.entity++;
    const entityMap = guide.entity;
    const path = {};
    const rename_param = (pathdesc) => {
        const out = {};
        (0, jostraca_1.each)(pathdesc.rename.param, (item) => {
            out[item.key$] = {
                target: item.val$,
                why_rename: pathdesc.why_rename.why_param[item.key$]
            };
        });
        return out;
    };
    (0, jostraca_1.each)(entdesc.path, (pathdesc, pathstr) => {
        const guidepath = {
            why_path: pathdesc.why_path,
            action: pathdesc.action,
            rename: {
                param: rename_param(pathdesc)
            },
            op: pathdesc.op
        };
        path[pathstr] = guidepath;
    });
    const guideEntity = {
        name: entdesc.name,
        orig: entdesc.origcmp,
        path,
    };
    if (0 < entdesc.authexchange_ops && entdesc.authexchange_ops === entdesc.total_ops) {
        guideEntity.active = false;
        guideEntity.why_inactive = 'auth-exchange';
    }
    entityMap[entdesc.name] = guideEntity;
}
function genericCmp(name, refs, schema) {
    if (GENERIC_CMP_WORDS.includes(name) || ID_LITERAL_RE.test(name) || emptyObjectSchema(schema) ||
        ('object' === name && 0 === Object.keys((0, utility_2.mergedProperties)(schema) ?? {}).length) ||
        GENERATED_CMP_RE.test(name) || OPERATION_BODY_RE.test(name) ||
        (name.includes('_') && name.split('_').every((word) => GENERIC_NAME_WORDS.includes(word)))) {
        return true;
    }
    const at = name.lastIndexOf('_');
    const word = name.slice(at + 1);
    if (at < 1 || !GENERIC_CMP_WORDS.includes(word)) {
        return false;
    }
    const prefix = name.slice(0, at + 1);
    return Object.keys(refs).some((ref) => ref !== name && ref.startsWith(prefix) &&
        ref.endsWith('_' + word) && prefix.length + word.length < ref.length);
}
// A closed object with no properties carries no data, so it describes no
// record, as GitHub's `empty-object` answering a PUT. An open one may hold
// fields the definition leaves undeclared, so it still names.
function emptyObjectSchema(schema) {
    return 'object' === schema?.type &&
        0 === Object.keys((0, utility_2.mergedProperties)(schema) ?? {}).length &&
        false === schema.additionalProperties &&
        null == schema.oneOf && null == schema.anyOf;
}
// The schema a component's original name declares.
function cmpSchemaOf(def, origcmp) {
    return null == origcmp ? undefined :
        (def?.components?.schemas?.[origcmp] ?? def?.definitions?.[origcmp]);
}
// An action keeps a verb word's own spelling (`contains`); any other literal
// gives its canonical name.
function actionWord(part) {
    const lit = (0, jostraca_2.snakify)(String(part ?? '').replace(/\.?\{[^}]*\}/g, ''));
    return VERB_WORDS.has(lit) ? lit : (0, utility_1.literalName)(part);
}
// A run of keys between the entity's literal and a trailing verb, as
// `/shops/{owner}/{shop}/{order}/cancel` acts on shop.
function keyRunBefore(parts, isEnt) {
    let at = parts.length - 2;
    while (0 <= at && isParam(parts[at])) {
        at--;
    }
    return 3 <= parts.length - 2 - at && 0 <= at && isEnt(parts[at]);
}
// A verb word as a path literal spells it: singular, or in the third person
// (`contains`).
function isVerbWord(part) {
    const lit = (0, jostraca_2.snakify)(part);
    return VERB_WORDS.has(lit) || (VERB_WORDS.has((0, utility_1.literalName)(part)) && (0, utility_2.depluralize)(lit) === lit);
}
// The parameter after a literal keys it when it is named for the literal, as
// `{stop_id}` keys `stop`, which is then a noun whatever verb it spells.
function keyedBy(next, name) {
    return null != next && isParam(next) && (0, utility_1.paramNoun)((0, utility_1.paramOf)(next)) === name;
}
function isVersionPart(part) {
    return VERSION_TAG_RE.test(part.toLowerCase());
}
// The noun the shape's literal gives: the literal before a custom method's
// colon, or the noun before the literal when it is a verb, as `/message/send`
// names message.
function pathNoun(pm, parts, why) {
    const at = pm.index + PATH_NAME_INDEX[pm.expr];
    const custom = parts[at].match(CUSTOM_METHOD_RE);
    if (null != custom && !isParam(custom[1])) {
        why.push('noun-before-method=' + custom[1]);
        return (0, utility_1.literalName)(custom[1]);
    }
    const name = (0, utility_1.literalName)(parts[at]);
    const lit = (0, jostraca_2.snakify)(parts[at]);
    if (null != custom || (isVerbWord(parts[at]) && !keyedBy(parts[at + 1], name))) {
        for (let i = at - 1; 0 <= i; i--) {
            if (!isParam(parts[i]) && !NUMBER_PART_RE.test(parts[i])) {
                // The path's first version segment ends its base path, so no noun
                // precedes the verb; a later one, as Conan's `v1` under GitLab's
                // `/api/v4`, versions a sub-API and is skipped.
                if (isVersionPart(parts[i])) {
                    if (parts.slice(0, i).some(isVersionPart)) {
                        continue;
                    }
                    break;
                }
                why.push('noun-before-verb=' + parts[i]);
                return (0, utility_1.literalName)(parts[i]);
            }
        }
    }
    return name;
}
function entityPathMatch_tpte(data, pm, mdesc, pathowner, why) {
    const ment = mdesc.MethodEntity;
    const pathNameIndex = PATH_NAME_INDEX['t/p/t/'];
    const parts = data.work.pathmap[mdesc.path].parts;
    why.push('path=t/p/t/');
    const origPathName = pm[pathNameIndex];
    let entname = pathNoun(pm, parts, why);
    const verbish = entname !== (0, utility_1.literalName)(origPathName);
    let ecm = undefined;
    // A verb's response is its result: the resource before the verb names.
    if (verbish) {
        entname = itemAbove(data, parts, lastKey(parts), pathowner) ?? entname;
        ment.verb_on_parent = (0, struct_1.getelem)(pm, -1);
        why.push('verb-noun=' + entname);
    }
    else if (null != ment.cmp) {
        const parent = verbOnParent(data, pm, mdesc, pathowner);
        if (null != parent) {
            entname = parent;
            ment.verb_on_parent = (0, struct_1.getelem)(pm, -1);
            why.push('verb-on-parent=' + parent);
        }
        else {
            ecm = entityCmpMatch(data, entname, mdesc, why);
            entname = ecm.name;
            why.push('has-cmp=' + ecm.orig);
        }
    }
    else if (probableEntityMethod(data, mdesc, pm, why)) {
        ecm = entityCmpMatch(data, entname, mdesc, why);
        if (ecm.cmpish) {
            entname = ecm.name;
            why.push('prob-ent=' + ecm.orig);
        }
        else if (endsWithCmp(data, pm)) {
            entname = (0, utility_1.literalName)((0, struct_1.getelem)(pm, -1));
            why.push('prob-ent-last=' + ecm.orig);
        }
        else if (0 < (0, utility_2.findPathsWithPrefix)(data, pm.path, { strict: true })) {
            entname = (0, utility_1.literalName)((0, struct_1.getelem)(pm, -1));
            why.push('prob-ent-prefix=' + ecm.orig);
        }
        else {
            entname = (0, utility_1.literalName)((0, struct_1.getelem)(pm, -3)) + '_' + entname;
            why.push('prob-ent-part');
        }
    }
    // Probably an entity action suffix
    else {
        why.push('prob-ent-act');
        entname = (0, utility_1.literalName)((0, struct_1.getelem)(pm, -3));
    }
    return entname;
}
function endsWithCmp(data, pm) {
    const last = (0, utility_1.literalName)((0, struct_1.getelem)(pm, -1));
    return isOrigCmp(data, last);
}
function verbOnParent(data, pm, mdesc, pathowner) {
    const method = mdesc.method;
    if (utility_2.READ_METHODS.includes(method)) {
        return null;
    }
    const ment = mdesc.MethodEntity;
    if (1 < (ment.rescmpoccur ?? ment.cmpoccur ?? 0)) {
        return null;
    }
    if (!isSingular((0, struct_1.getelem)(pm, -1))) {
        return null;
    }
    const verb = (0, utility_2.canonize)((0, struct_1.getelem)(pm, -1));
    const cmp = String(ment.rescmp ?? ment.cmp ?? '');
    if ('' === verb || cmp === verb || cmp.endsWith('_' + verb)) {
        return null;
    }
    const itemPath = leafItemRoute(data, pm);
    return null == itemPath ? null : itemOwner(pm, itemPath, pathowner);
}
// The item route a verb path hangs off, or null when a path extends the
// verb. Paths compare with parameters normalised: the item path may spell
// its key `{id}` where the verb path spells it `{thing_number}`.
function leafItemRoute(data, pm) {
    const normalize = (p) => p.replace(/\{[^}]+\}/g, '{}');
    const itemNorm = normalize(pm.path.replace(/\/[^/]+$/, ''));
    const prefix = normalize(pm.path) + '/';
    let itemPath = null;
    for (const p of Object.keys(data.def?.paths ?? {})) {
        const pn = normalize(p);
        if (pn === itemNorm) {
            itemPath = p;
        }
        // On a segment boundary, so `/merge` is not extended by `/merge-async`.
        else if (pn.startsWith(prefix)) {
            return null;
        }
    }
    return itemPath;
}
// Methods resolve in path order, so the item path's owners are already
// known. The parent is the entity a READ of the item returns: a PUT on the
// item answering with a one-off acknowledgement is named after that and must
// not claim the verb. Fall back to any owner, then the literal.
function itemOwner(pm, itemPath, pathowner) {
    const owners = pathowner[itemPath] ?? {};
    const parent = owners.GET ?? owners.QUERY ??
        Object.values(owners).sort()[0];
    return parent ?? (0, utility_1.literalName)((0, struct_1.getelem)(pm, -3));
}
// A read whose literals after the item key are singular and whose response
// declares no record of its own, or is an array of scalars, is a view of
// the item: the nearest resource above takes it as a load action.
function viewOfItem(data, mdesc, parts, pathowner) {
    if (!utility_2.READ_METHODS.includes(mdesc.method)) {
        return null;
    }
    let key = -1;
    for (let i = 0; i < parts.length; i++) {
        if (isParam(parts[i])) {
            key = i;
        }
    }
    if (key < 0 || parts.length - 1 === key || /version/i.test(parts[key])) {
        return null;
    }
    const tail = parts.slice(key + 1);
    const singular = tail.every((part) => {
        const lit = (0, jostraca_2.snakify)(part);
        return '' !== lit && (0, utility_2.depluralize)(lit) === lit;
    });
    const schema = getResponseSchema(successResponse(mdesc.responses));
    const payload = responsePayload(schema);
    if ((!payload.scalars &&
        (!singular || payload.record || namedRecord(schema, parts[parts.length - 1]))) ||
        0 < (0, utility_2.findPathsWithPrefix)(data, mdesc.path, { strict: true })) {
        return null;
    }
    const parent = itemAbove(data, parts, key, pathowner);
    return null == parent ? null : { parent, action: tail.map(utility_1.literalName).join('_') };
}
// A response holding a record under the name its route ends in answers that
// record, as `/users/{id}/user-role` answers its `user_role`.
function namedRecord(schema, last) {
    const props = (0, utility_2.mergedProperties)(schema);
    if (null == props || null == last || isParam(last)) {
        return false;
    }
    const key = Object.keys(props).find((k) => (0, utility_2.canonize)(k) === (0, utility_2.canonize)(last));
    return null != key && responsePayload(props[key]).record;
}
// A key after a verb word that follows the entity's own noun keys the entity,
// as `/members/lookup/{member_id}` keys member.
function verbAfterNoun(parts, at, entname) {
    const verb = parts[at - 1];
    if (at < 2 || null == verb || isParam(verb) || !VERB_WORDS.has((0, utility_1.literalName)(verb)) ||
        (0, utility_2.depluralize)((0, jostraca_2.snakify)(verb)) !== (0, jostraca_2.snakify)(verb)) {
        return false;
    }
    for (let i = at - 2; 0 <= i; i--) {
        if (!isParam(parts[i])) {
            return (0, utility_1.literalName)(parts[i]) === entname;
        }
    }
    return false;
}
// A `/relationships/<name>` route links the resource before it: that
// resource's entity, with the relationship as the action, or null.
function relationshipOf(data, parts, pathowner) {
    const at = parts.length - 2;
    if (at < 1 || 'relationship' !== (0, utility_1.literalName)(parts[at]) || isParam(parts[at + 1]) ||
        !isParam(parts[at - 1])) {
        return null;
    }
    const parent = itemAbove(data, parts, at - 1, pathowner);
    return null == parent ? null : { parent, action: verbActionName([parts[at + 1]]) };
}
// A read of a singular literal followed by an identifier key named for
// another noun, answering no record or page of its own, views that noun's item: the
// noun, with the path's literals as the action, or null. A name key names an
// item of the literal itself.
function keyNounOf(data, mdesc, parts) {
    const key = parts.length - 1;
    const keyName = isParam(parts[key]) ? (0, utility_1.paramOf)(parts[key]) : null;
    const lit = key < 1 || isParam(parts[key - 1]) ? '' : (0, jostraca_2.snakify)(parts[key - 1]);
    if (!utility_2.READ_METHODS.includes(mdesc.method) || null == keyName || '' === lit ||
        (0, utility_2.depluralize)(lit) !== lit || /version/i.test(keyName) ||
        !ID_KEY_RE.test((0, utility_2.canonizeParam)(keyName)) ||
        null != pathNamed(data, '/' + parts.slice(0, key).join('/'))) {
        return null;
    }
    const noun = (0, utility_1.paramNoun)(keyName);
    const schema = getResponseSchema(successResponse(mdesc.responses));
    if (noun.length < 3 || (0, utility_1.literalName)(parts[key - 1]).split('_').includes(noun) ||
        responsePayload(schema).record ||
        ((0, utility_1.answersPage)(schema) && true !== data.work.listed?.[schema['x-ref']])) {
        return null;
    }
    let from = key - 1;
    while (0 < from && !isParam(parts[from - 1])) {
        from--;
    }
    const literals = parts.slice(from, key).filter((part) => !/^v\d+$/i.test(part));
    return { parent: noun, action: literals.map(utility_1.literalName).join('_') };
}
// A POST answered by an empty Accepted response creates what the route that
// reads its results answers with: `/report/render` beside
// `/report/renderResults/{resultId}`. That record's name, with the noun the
// verb acts on as the action, or null.
function asyncResultOf(data, mdesc, parts) {
    const responses = mdesc.responses;
    const last = parts[parts.length - 1];
    if ('POST' !== mdesc.method || null == responses?.['202'] || null != responses?.['200'] ||
        null != responses?.['201'] || null != getResponseSchema(responses['202']) ||
        null == last || isParam(last)) {
        return null;
    }
    const verb = (0, utility_1.literalName)(last);
    const prefix = '/' + parts.slice(0, -1).join('/');
    for (const p of (0, utility_2.sortedKeys)(data.def?.paths ?? {})) {
        const rest = (0, utility_2.guideParts)(p).slice(parts.length - 1);
        if (!((0, utility_2.guidePath)(p) + '/').startsWith(prefix + '/') || (0, utility_2.guideParts)(p).length !== parts.length + 1 ||
            !isParam(rest[1]) || !(0, utility_1.literalName)(rest[0]).startsWith(verb + '_')) {
            continue;
        }
        const read = getResponseSchema(successResponse(data.def.paths[p]?.get?.responses));
        const xref = read?.['x-ref'];
        if ('string' === typeof xref && utility_2.CMP_REF_RE.test(xref)) {
            const before = parts[parts.length - 2];
            const noun = null == before ? verb : isParam(before) ?
                (0, utility_1.literalName)(parts[parts.length - 3] ?? '') : (0, utility_1.literalName)(before);
            return { parent: cleanCmp(data, (0, utility_2.cmpRefName)(xref)), action: '' === noun ? verb : noun };
        }
    }
    return null;
}
// A sub-path under an item key that a read answers with a component and a
// write sends or answers with the same one is a resource of its own: the
// component's reference, or null.
// A remote procedure written into the query string, as `?method=a.photos.getInfo`,
// names the object before its verb, and the verb is the action.
function methodOf(pathStr) {
    const m = pathStr.match(/[?&]method=([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)/);
    const names = null == m ? [] : m[1].split('.');
    const parent = 2 <= names.length ? (0, utility_1.literalName)(names[names.length - 2]) : '';
    const action = 2 <= names.length ? (0, jostraca_2.snakify)(names[names.length - 1]) : '';
    return '' === parent || '' === action ? null : { parent, action, why: 'method-name' };
}
// A list of identifiers beneath an item key, and each identifier in it, is
// an action of that item: `/lists/{id}/ids` and `/lists/{id}/ids/{itemId}`.
function idsOfItem(data, parts, pathowner) {
    const at = isParam(parts[parts.length - 1] ?? '') ? parts.length - 2 : parts.length - 1;
    if (at < 2 || isParam(parts[at]) || !isParam(parts[at - 1]) ||
        'ids' !== (0, jostraca_2.snakify)(parts[at]).replace(/^.*_/, '')) {
        return null;
    }
    const route = pathNamed(data, '/' + parts.slice(0, at).join('/'));
    const owners = null == route ? {} : (pathowner[route] ?? {});
    const parent = owners.GET ?? owners.QUERY ?? Object.values(owners).sort()[0];
    return null == parent ? null : { parent, action: (0, jostraca_2.snakify)(parts[at]), why: 'ids-of-item' };
}
// Verbs a remote procedure opens with beside the verb words.
const PROCEDURE_VERBS = ['put', 'set', 'post'];
// A verb that one of these follows has no object, as in users.lookupByEmail.
const PREPOSITIONS = ['as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'to', 'via', 'with'];
// A remote procedure in an `Action=` value or after a segment's last dot: the
// object after its verb names the entity, and the verb is the action.
function procedureOf(pathStr) {
    const segs = pathStr.replace(/[?#].*$/, '').split('/');
    const action = pathStr.match(/[#?&]Action=([A-Za-z][A-Za-z0-9_]*)/)?.[1];
    const named = action ?? segs[segs.length - 1].match(/^[^{}]*\.([A-Za-z][A-Za-z0-9_]*)$/)?.[1];
    const words = null == named ? [] : (0, utility_2.canonize)(named).split('_');
    // An Action value may open with a word before its verb, as Batch does; a
    // dotted name only with the verb, so a class name is not read as one.
    const verb = words.slice(0, null == action ? 1 : 2).findIndex((word) => VERB_WORDS.has(word) || PROCEDURE_VERBS.includes(word));
    const lacksObject = verb < 0 || (null == action && PREPOSITIONS.includes(words[verb + 1]));
    const parent = lacksObject ? '' : words.slice(verb + 1).join('_');
    return parent.replace(/_/g, '').length < 3 ? null :
        { parent, action: words.slice(0, verb + 1).join('_'), why: 'procedure' };
}
// A sub-path of a keyless singleton, read, written and deleted with no schema
// and no key beneath it, is an action of that singleton, plural or not.
function singletonPartOf(data, parts, pathowner) {
    if (parts.length < 2 || parts.some((part) => isParam(part))) {
        return null;
    }
    const pathStr = pathNamed(data, '/' + parts.join('/'));
    const parentPath = pathNamed(data, '/' + parts.slice(0, -1).join('/'));
    const pathdef = null == pathStr ? null : data.def.paths[pathStr];
    const parentdef = null == parentPath ? null : data.def.paths[parentPath];
    if (null == pathdef || null == parentdef?.get || null == pathdef.get || null == pathdef.delete ||
        !['put', 'patch', 'post'].some((m) => null != pathdef[m]) ||
        ['get', 'put', 'patch', 'post', 'delete'].some((m) => null != getResponseSchema(successResponse(pathdef[m]?.responses))) ||
        'array' === getResponseSchema(successResponse(parentdef.get.responses))?.type ||
        0 < (0, utility_2.findPathsWithPrefix)(data, pathStr, { strict: true })) {
        return null;
    }
    const parent = pathowner[parentPath]?.GET;
    const action = (0, jostraca_2.snakify)(parts[parts.length - 1]).replace(/[^a-zA-Z0-9_]/g, '');
    return null == parent || '' === action ? null : { parent, action, why: 'singleton-part' };
}
const ITEM_READ_WORDS = ['detail', 'info'];
const BINARY_MEDIA_RE = /^(application\/(octet-stream|pdf|zip|gzip)|image\/|audio\/|video\/)/i;
// A read beneath an item key that reads the item itself: its `details` or
// `info`, spelled as written, or a download whose response is binary, named
// as a view is.
function readOfItem(data, mdesc, parts, pathowner) {
    if ('GET' !== mdesc.method || 0 === parts.length || isParam(parts[parts.length - 1]) &&
        !binaryResponse(data.def?.paths?.[mdesc.path]?.get?.responses)) {
        return null;
    }
    const lastLit = parts.map((part) => !isParam(part)).lastIndexOf(true);
    const key = parts.slice(0, lastLit).map((part) => isParam(part)).lastIndexOf(true);
    if (key < 0 || lastLit < 0) {
        return null;
    }
    // A key of its literal's collection reads the item; a modifier, as a size,
    // after a literal that is no download itself, makes a download.
    const tail = parts[parts.length - 1];
    const prefix = pathNamed(data, '/' + parts.slice(0, -1).join('/'));
    const prefixRead = null == prefix ? null : data.def?.paths?.[prefix]?.get;
    if (isParam(tail) && (keyedBy(tail, (0, utility_1.literalName)(parts[lastLit])) || (null != prefix &&
        !(null != prefixRead && binaryResponse(prefixRead.responses))))) {
        return null;
    }
    const literals = parts.slice(key + 1).filter((part) => !isParam(part));
    const detail = parts.length - 1 === lastLit && key === lastLit - 1 &&
        ITEM_READ_WORDS.includes((0, utility_1.literalName)(parts[lastLit]));
    if (!detail && !binaryResponse(data.def?.paths?.[mdesc.path]?.get?.responses)) {
        return null;
    }
    const parent = itemAbove(data, parts, key, pathowner);
    const action = detail ? (0, jostraca_2.snakify)(parts[lastLit]).replace(/[^a-zA-Z0-9_]/g, '') :
        literals.map(utility_1.literalName).filter((word) => '' !== word).join('_');
    return null == parent || ID_LITERAL_RE.test(parent) || '' === action ? null :
        { parent, action, why: detail ? 'detail-of-item' : 'download-of-item' };
}
// Every success response declares content, and all of it binary.
function binaryResponse(responses) {
    const ok = [responses?.['200'], responses?.['201'], responses?.['206'], (0, utility_1.rangeResponse)(responses)]
        .filter((response) => null != response?.content);
    return 0 < ok.length && ok.every((response) => {
        const media = Object.keys(response.content);
        return 0 < media.length && media.every((mt) => BINARY_MEDIA_RE.test(mt) ||
            ('*/*' === mt && 'binary' === response.content[mt]?.schema?.format));
    });
}
function singletonOf(data, pathStr) {
    const work = data.work;
    work.singletons = work.singletons ?? Object.create(null);
    if (pathStr in work.singletons) {
        return work.singletons[pathStr];
    }
    let found = null;
    const parts = (0, utility_2.guideParts)(pathStr);
    const pathdef = data.def?.paths?.[pathStr];
    const key = lastKey(parts);
    if (0 <= key && key < parts.length - 1 && !/version/i.test(parts[key]) && null != pathdef &&
        0 === (0, utility_2.findPathsWithPrefix)(data, pathStr, { strict: true })) {
        const read = getResponseSchema(successResponse((pathdef.get ?? pathdef.query)?.responses));
        const ref = 'array' === read?.type ? null : read?.['x-ref'];
        if ('string' === typeof ref && utility_2.CMP_REF_RE.test(ref) && ['put', 'patch', 'post'].some((m) => null != pathdef[m] && (ref === getResponseSchema(successResponse(pathdef[m].responses))?.['x-ref'] ||
            ref === (0, body_1.selectedRequestSchema)(data.def, m.toUpperCase(), pathStr)?.['x-ref']))) {
            found = ref;
        }
    }
    work.singletons[pathStr] = found;
    return found;
}
// A write to a singular literal right after an item key, on a path nothing
// reads or extends, whose body declares no id, updates the item: the item's
// entity and the literal as the action, or null.
function subWriteOfItem(data, mdesc, parts, pathowner) {
    const pathdef = data.def?.paths?.[mdesc.path];
    const last = parts[parts.length - 1];
    const lit = null == last || isParam(last) ? '' : (0, jostraca_2.snakify)(last);
    const key = parts.length - 2;
    if (!['PUT', 'PATCH'].includes(mdesc.method) || '' === lit || (0, utility_2.depluralize)(lit) !== lit ||
        key < 0 || !isParam(parts[key]) || /version/i.test(parts[key]) ||
        null != pathdef?.get || null != pathdef?.query ||
        0 < (0, utility_2.findPathsWithPrefix)(data, mdesc.path, { strict: true })) {
        return null;
    }
    const body = (0, body_1.selectedRequestSchema)(data.def, mdesc.method, mdesc.path) ?? mdesc.requestBody?.schema;
    if (null == body || responsePayload(body).record) {
        return null;
    }
    const parent = itemAbove(data, parts, key, pathowner);
    return null == parent ? null : { parent, action: (0, utility_1.literalName)(last) };
}
// Beneath a record's key, a POST, the only method of its path, to a literal
// that is no verb word, with only singular literals since the key: the
// key's index, or -1.
function commandKey(data, mdesc, parts) {
    const pathdef = data.def?.paths?.[mdesc.path];
    const last = parts[parts.length - 1];
    const key = lastKey(parts);
    if ('POST' !== mdesc.method || null == last || isParam(last) || NUMBER_PART_RE.test(last) ||
        key < 0 || /version/i.test(parts[key]) ||
        VERB_WORDS.has((0, utility_2.canonize)(last).split('_')[0]) || isVerbWord(last) ||
        Object.keys(METHOD_IDOP).some((method) => 'POST' !== method &&
            null != pathdef?.[method.toLowerCase()]) ||
        parts.slice(key + 1, -1).some((part) => (0, utility_2.depluralize)((0, jostraca_2.snakify)(part)) !== (0, jostraca_2.snakify)(part))) {
        return -1;
    }
    return key;
}
// A command beneath a record's key, with nothing beneath it, that answers
// nothing or that record acts on it: the record named as a view's parent
// is, with the literals after the key as the action, or null.
function commandOfItem(data, mdesc, parts, pathowner) {
    const key = commandKey(data, mdesc, parts);
    if (key < 0 || 0 < (0, utility_2.findPathsWithPrefix)(data, mdesc.path, { strict: true })) {
        return null;
    }
    const parent = itemAbove(data, parts, key, pathowner);
    if (null == parent || '' === parent || !(answersNothing(mdesc.responses) ||
        answersRecord(data, mdesc.responses, parts, key, parent))) {
        return null;
    }
    const last = parts.length - 1;
    return {
        parent,
        action: verbActionName(parts.slice(key + 1).filter((part, i) => key + 1 + i === last || !VERSION_TAG_RE.test(part.toLowerCase()))),
    };
}
// A command answering a record that declares `id`, or the key its literal or
// item route names, other than the record's own key, is a child entity.
function childCommand(data, pathStr) {
    const responses = data.def?.paths?.[pathStr]?.post?.responses;
    const parts = (0, utility_2.guideParts)(pathStr);
    const key = commandKey(data, { method: 'POST', path: pathStr }, parts);
    if (key < 0 || answersNothing(responses) || answersRecord(data, responses, parts, key, itemAbove(data, parts, key, data.work.pathowner))) {
        return false;
    }
    const item = pathNamed(data, pathStr + '/{}');
    const keys = [(0, utility_1.literalName)(parts[parts.length - 1]) + '_id',
        ...(null == item ? [] : [(0, utility_1.paramOf)((0, utility_2.guideParts)(item).slice(-1)[0] ?? '')])]
        .map(utility_2.canonizeParam);
    const schema = getResponseSchema(successResponse(responses));
    const node = keys.map((keyName) => recordNode(schema, keyName))
        .find((found) => null != found);
    const parentKey = (0, utility_2.canonizeParam)((0, utility_1.paramOf)(parts[key]));
    return Object.keys((0, utility_2.mergedProperties)(node) ?? {}).map(utility_2.canonizeParam)
        .some((field) => field !== parentKey && ('id' === field || keys.includes(field)));
}
// A success response with no body, a JSON body with no schema, or an object
// that declares no properties, open or closed.
function answersNothing(responses) {
    const response = successResponse(responses);
    const schema = getResponseSchema(response);
    if (null == schema) {
        return null != (0, utility_1.jsonContent)(response?.content) || 0 === Object.keys(response?.content ?? {}).length;
    }
    const map = null != schema.additionalProperties && 'object' === typeof schema.additionalProperties;
    return 'object' === schema.type && 0 === Object.keys((0, utility_2.mergedProperties)(schema) ?? {}).length &&
        !map && null == schema.oneOf && null == schema.anyOf;
}
// The record a key addresses, answered as its item route reads it, or with
// no such route as a component named for it.
function answersRecord(data, responses, parts, key, parent) {
    const answered = schemaRefName(recordNode(getResponseSchema(successResponse(responses)), (0, utility_1.paramOf)(parts[key])));
    if (null == answered) {
        return false;
    }
    const itemPath = pathNamed(data, '/' + parts.slice(0, key + 1).join('/'));
    const own = null == itemPath ? null : itemRecordRef(data, itemPath);
    return null != own ? own === answered : null != parent && '' !== parent &&
        cleanCmp(data, (0, utility_2.canonizeCmpName)(answered)).replace(/_v\d+$/, '') === parent;
}
// The entity of the item route a view hangs off, the entity a read of it
// returns, else the noun before the key.
function itemAbove(data, parts, key, pathowner) {
    return keyOwner(data, parts, key, pathowner) ??
        (0 < key && !isParam(parts[key - 1]) ? (0, utility_1.literalName)(parts[key - 1]) : null);
}
// The entity holding the item route that ends at a key.
function keyOwner(data, parts, key, pathowner) {
    const itemPath = key < 0 ? null : pathNamed(data, '/' + parts.slice(0, key + 1).join('/'));
    const owners = null == itemPath ? {} : (pathowner[itemPath] ?? {});
    return owners.GET ?? owners.QUERY ?? Object.values(owners).sort()[0] ?? null;
}
// The index of the last parameter of a path, or -1.
function lastKey(parts) {
    let key = -1;
    parts.forEach((part, i) => {
        if (isParam(part)) {
            key = i;
        }
    });
    return key;
}
// A literal opening with a verb word is a verb on the nearest resource up
// the path: a collection of its own between the key and the verb, else the
// key's resource. The action is named for the literals after that resource.
// A bare verb right after the key is left to the shape rules.
function verbOfItem(data, mdesc, parts, pathowner) {
    const last = parts[parts.length - 1];
    if (null == last || isParam(last)) {
        return null;
    }
    const words = (0, utility_2.canonize)(last).split('_');
    const key = lastKey(parts);
    const bare = 1 === words.length;
    if (!VERB_WORDS.has(words[0]) || (key < 0 && bare) || (0 <= key && /version/i.test(parts[key])) ||
        (bare && (key === parts.length - 2 || (0, utility_2.depluralize)((0, jostraca_2.snakify)(last)) !== (0, jostraca_2.snakify)(last))) ||
        0 < (0, utility_2.findPathsWithPrefix)(data, mdesc.path, { strict: true })) {
        return null;
    }
    const keyParent = itemAbove(data, parts, key, pathowner);
    for (let i = parts.length - 2; key < i; i--) {
        const lit = (0, jostraca_2.snakify)(parts[i]);
        if ((0, utility_2.depluralize)(lit) === lit) {
            continue;
        }
        const route = pathNamed(data, '/' + parts.slice(0, i + 1).join('/'));
        const owners = null == route ? {} : (pathowner[route] ?? {});
        const owner = owners.GET ?? owners.QUERY ?? Object.values(owners).sort()[0];
        if (null != owner && owner !== keyParent) {
            return { parent: owner, action: verbActionName(parts.slice(i + 1)) };
        }
    }
    return null == keyParent ? null : { parent: keyParent, action: verbActionName(parts.slice(key + 1)) };
}
// The verb keeps its own spelling, plural and all; the literals before it
// are path nouns, and an `actions` element only gathers the verb after it.
function verbActionName(literals) {
    const at = literals.length - 2;
    const kept = 0 <= at && 'action' === (0, utility_1.literalName)(literals[at]) ?
        [...literals.slice(0, at), literals[at + 1]] : literals;
    const last = kept.length - 1;
    return kept
        .map((lit, i) => i < last ? (0, utility_1.literalName)(lit) :
        (0, jostraca_2.snakify)(lit.replace(/\.?\{[^}]*\}/g, '')).replace(/[^a-zA-Z0-9_]/g, ''))
        .join('_');
}
// A literal too short for a word names nothing, nor does a verb whose noun is.
function shortLiteral(pm, parts) {
    const short = (lit) => (0, utility_2.canonize)(lit).replace(/_/g, '').length < 3;
    return short(pm[PATH_NAME_INDEX[pm.expr]]) || short(pathNoun(pm, parts, []));
}
// The naming literal is a generic word, or a verb word with no literal
// before it in the path.
function nounless(pm, parts) {
    const at = pm.index + PATH_NAME_INDEX[pm.expr];
    const name = (0, utility_1.literalName)(parts[at]);
    return GENERIC_WORDS.includes(name) ||
        (isVerbWord(parts[at]) && parts.slice(0, at).every((part) => isParam(part)));
}
// The component a route answers with, cleaned, when no tag stands for it.
function answeredCmp(data, mdesc) {
    const ment = mdesc.MethodEntity;
    const cmp = 'tag' === ment?.ref ? null : ment?.cmp;
    return 'string' === typeof cmp && 3 <= cmp.replace(/_/g, '').length ?
        shownName(data, cmp, mdesc.path) : null;
}
// The object an operationId names after its leading verb, less a tail that
// opens with via, by or with: getting an access token via a provider names
// access_token.
function opidObject(opid) {
    const words = 'string' === typeof opid ? (0, utility_2.canonize)(opid).split('_').filter((w) => '' !== w) : [];
    if (words.length < 2 || !VERB_WORDS.has(words[0])) {
        return null;
    }
    const tail = words.findIndex((word, i) => 1 < i && OPID_TAIL_WORDS.includes(word));
    const name = (0, utility_2.canonize)(words.slice(1, tail < 0 ? words.length : tail).join('_'));
    return name.replace(/_/g, '').length < 3 ? null : name;
}
// The path of the definition that is the given path with its parameters
// normalised, or null.
function pathNamed(data, pathStr) {
    const work = data.work;
    if (null == work.normPaths) {
        work.normPaths = Object.create(null);
        for (const p of Object.keys(data.def?.paths ?? {})) {
            work.normPaths[normalizeParams(p)] = work.normPaths[normalizeParams(p)] ?? p;
        }
    }
    return work.normPaths[normalizeParams(pathStr)] ?? null;
}
// What a response carries past its envelopes: whether it reaches an array of
// scalars, and whether the record it reaches declares an id, with that record.
function responsePayload(schema) {
    let node = schema;
    let array = false;
    for (let depth = 0; null != node && 'object' === typeof node && depth < 8; depth++) {
        if ('array' === node.type) {
            array = true;
            node = node.items;
            continue;
        }
        const props = (0, utility_2.mergedProperties)(node);
        if (null == props) {
            break;
        }
        if (null != props.id) {
            return { scalars: false, record: true, node };
        }
        const env = (0, utility_1.strictEnvelopeProp)(props, 'list') ?? (0, utility_1.strictEnvelopeProp)(props, 'load');
        if (null == env) {
            break;
        }
        node = props[env];
    }
    const scalar = null != node && 'object' === typeof node &&
        SCALAR_TYPES.has(node.type) && null == (0, utility_2.mergedProperties)(node);
    return { scalars: array && scalar, record: false, node };
}
// The record component the item route of a path answers with, the path's own
// when it ends with a parameter, else the item route beneath it: null for none.
function recordOf(data, pathStr) {
    const work = data.work;
    work.itemRecords = work.itemRecords ?? Object.create(null);
    if (pathStr in work.itemRecords) {
        return work.itemRecords[pathStr];
    }
    const itemPath = itemPathOf(data, pathStr);
    let found = null;
    const orig = null == itemPath ? null : itemRecordRef(data, itemPath);
    if (null != orig) {
        const cmp = cleanCmp(data, (0, utility_2.canonizeCmpName)(orig)).replace(/_v\d+$/, '');
        found = { cmp, orig, shared: 1 < (itemRecordRoutes(data)[orig]?.size ?? 0) };
    }
    work.itemRecords[pathStr] = found;
    return found;
}
function itemPathOf(data, pathStr) {
    const parts = (0, utility_2.guideParts)(pathStr);
    return isParam(parts[parts.length - 1]) ? pathStr : pathNamed(data, pathStr + '/{}');
}
// The component an item route's read answers with when it declares an id.
function itemRecordRef(data, itemPath) {
    const read = data.def?.paths?.[itemPath]?.get;
    const schema = getResponseSchema(successResponse(read?.responses));
    const payload = responsePayload(schema);
    return schemaRefName(payload.record ? payload.node :
        recordNode(schema, (0, utility_1.paramOf)((0, utility_2.guideParts)(itemPath).slice(-1)[0] ?? '')));
}
// The component name a schema node was inlined from, or null.
function schemaRefName(node) {
    const xref = node?.['x-ref'];
    const m = 'string' === typeof xref ? xref.match(utility_2.CMP_REF_RE) : null;
    return null == m ? null : m[2];
}
// The record an item's read answers with: an object declaring an `id` or the
// field its route's key names, read through a one-record envelope.
function recordNode(schema, keyName) {
    const key = null == keyName ? null : (0, utility_2.canonizeParam)(keyName);
    let node = schema;
    for (let depth = 0; null != node && 'object' === typeof node && depth < 8; depth++) {
        const props = (0, utility_2.mergedProperties)(node);
        if (null == props) {
            return null;
        }
        if (null != props.id || (null != key && Object.keys(props).some((p) => (0, utility_2.canonizeParam)(p) === key))) {
            return node;
        }
        const env = (0, utility_1.envelopeProp)(props, 'load');
        if (null == env) {
            return null;
        }
        node = props[env];
    }
    return null;
}
// A read on a literal right after a collection that answers the collection's
// own record is a variant of its list: the collection's entity and the
// literal as the action, or null.
function variantOfCollection(data, mdesc, parts, pathowner) {
    const last = parts[parts.length - 1];
    if (!utility_2.READ_METHODS.includes(mdesc.method) || parts.length < 2 || null == last ||
        isParam(last) || isParam(parts[parts.length - 2])) {
        return null;
    }
    const collection = pathNamed(data, '/' + parts.slice(0, -1).join('/'));
    const record = null == collection ? null : recordOf(data, collection);
    if (null == record) {
        return null;
    }
    let node = getResponseSchema(successResponse(mdesc.responses));
    const props = 'array' === node?.type ? null : (0, utility_2.mergedProperties)(node);
    const env = null == props ? null : (0, utility_1.envelopeProp)(props, 'list');
    node = null == env || null == props ? node : props[env];
    const xref = 'array' === node?.type ? node.items?.['x-ref'] : null;
    if ('string' !== typeof xref || xref.match(utility_2.CMP_REF_RE)?.[2] !== record.orig) {
        return null;
    }
    const owners = pathowner[collection] ?? {};
    const parent = owners.GET ?? owners.QUERY ?? record.cmp;
    return { parent, action: (0, utility_1.literalName)(last) };
}
// The collections whose item routes answer each record, by the item path
// with its parameters normalised: a record shared by several names them all,
// and each collection's literal becomes its action.
function itemRecordRoutes(data) {
    const work = data.work;
    if (null == work.itemRecordRoutes) {
        work.itemRecordRoutes = Object.create(null);
        for (const p of Object.keys(data.def?.paths ?? {})) {
            const parts = (0, utility_2.guideParts)(p);
            const orig = 0 < parts.length && isParam(parts[parts.length - 1]) ? itemRecordRef(data, p) : null;
            if (null != orig) {
                (work.itemRecordRoutes[orig] = work.itemRecordRoutes[orig] ?? new Set()).add(normalizeParams(p));
            }
        }
    }
    return work.itemRecordRoutes;
}
// A record named for a literal of the path and the naming literal, as
// `call_route_allowed_caller` under `/call_routes/{id}/allowed_callers`, is
// qualified rather than wrapped.
function pathQualified(parts, cmp, lit) {
    if (!cmp.endsWith('_' + lit)) {
        return false;
    }
    const prefix = cmp.slice(0, -(lit.length + 1));
    return parts.some((part) => !isParam(part) && (0, utility_1.literalName)(part) === prefix);
}
// A component name ending in one of its route's literals keeps only the words
// shown by that path and by every path answering it with the same parameters.
function shownName(data, name, pathStr) {
    const work = data.work;
    const words = name.split('_').map((word) => (0, utility_2.depluralize)(word));
    const partsOf = (path) => work.pathmap[path]?.parts ?? [];
    const own = endingWords(words, partsOf(pathStr), work.wordBreaks);
    if (null == own) {
        return name;
    }
    const params = paramNames(partsOf(pathStr));
    const all = [own, ...(cmpPaths(work)[name] ?? [])
            .filter((path) => paramNames(partsOf(path)) === params)
            .map((path) => endingWords(words, partsOf(path), work.wordBreaks))
            .filter((set) => null != set)];
    return name.split('_').filter((_word, i) => all.every((set) => set.has(words[i]))).join('_');
}
// The words a path shows, singular, when a name ends in one of its literals.
function endingWords(words, parts, breaks) {
    const shown = new Set();
    let ends = false;
    for (const part of parts) {
        const lit = isParam(part) ? (0, utility_2.canonizeParam)((0, utility_1.paramOf)(part)) : (0, utility_1.literalName)(part);
        const split = (lit.includes('_') ? lit : breaks?.[lit] ?? lit).split('_')
            .map((word) => (0, utility_2.depluralize)(word));
        split.forEach((word) => shown.add(word));
        ends = ends || (!isParam(part) && split.length <= words.length &&
            split.every((word, i) => word === words[words.length - split.length + i]));
    }
    return ends ? shown : null;
}
// The paths whose routes answer each component, a tag aside.
function cmpPaths(work) {
    if (null == work.cmpPaths) {
        const found = Object.create(null);
        for (const mdesc of work.methods ?? []) {
            const ment = mdesc.MethodEntity;
            if ('string' === typeof ment?.cmp && 'tag' !== ment.ref) {
                const paths = found[ment.cmp] = found[ment.cmp] ?? [];
                if (!paths.includes(mdesc.path)) {
                    paths.push(mdesc.path);
                }
            }
        }
        work.cmpPaths = found;
    }
    return work.cmpPaths;
}
// Whether a component's name holds the literal's words in a row, compared
// singular: such a name wraps the literal and the literal keeps naming.
function wrapsLiteral(cmp, lit) {
    const cw = cmp.split('_').map((w) => (0, utility_2.depluralize)(w));
    const lw = lit.split('_').map((w) => (0, utility_2.depluralize)(w));
    for (let i = 0; i + lw.length <= cw.length; i++) {
        if (lw.every((w, j) => w === cw[i + j])) {
            return true;
        }
    }
    return false;
}
// A POST addressed to a singular literal that names no component, with no
// item route above it to be a verb on or beneath it to be a collection, is a
// command: its body component names it.
function commandName(data, mdesc, pm, parts, why) {
    const ment = mdesc.MethodEntity;
    if ('POST' !== mdesc.method || null != ment.verb_on_parent ||
        !LITERAL_LAST_SHAPES.includes(pm.expr)) {
        return null;
    }
    const last = (0, struct_1.getelem)(pm, -1);
    const lit = (0, jostraca_2.snakify)(last);
    if ('' === lit || (0, utility_2.depluralize)(lit) !== lit || pathNoun(pm, parts, []) !== (0, utility_1.literalName)(last) ||
        isOrigCmp(data, (0, utility_1.literalName)(last)) || null != keyParamOf(data.def, mdesc.path, data.work) ||
        ('t/p/t/' === pm.expr && null != leafItemRoute(data, pm)) || readsRecord(data, mdesc.path)) {
        return null;
    }
    const source = commandSource(data, mdesc);
    if (null != source) {
        why.push(('body' === source.from ? 'command=' : 'command-opid=') + source.name);
    }
    return source?.name ?? null;
}
// The names a route's own evidence gives, source by source: its path's noun
// unless too short to name, the record it answers with, the tag it was named
// from, and its command body when no record answers.
function routeEvidence(data, mdesc) {
    const evidence = [];
    const parts = data.work.pathmap[mdesc.path]?.parts ?? [];
    const pm = matchEntityPath(parts);
    if (null != pm && !shortLiteral(pm, parts)) {
        evidence.push(['path', pathNoun(pm, parts, [])]);
    }
    const ment = mdesc.MethodEntity;
    const tagged = 'tag' === ment?.ref;
    const response = (tagged ? ment.rescmp : ment?.cmp) || null;
    if (null != response) {
        evidence.push(['response', response]);
    }
    if (tagged) {
        evidence.push(['tag', ment.cmp]);
    }
    const body = null == response ? commandBodyName(data, mdesc) : null;
    if (null != body) {
        evidence.push(['body', body]);
    }
    return evidence.map(([source, name]) => [source, (0, utility_2.depluralize)((0, utility_2.canonize)(name))]);
}
// Every route whose evidence names something other than the entity the guide
// gave it, the closest contests first.
function nearMisses(data, guide) {
    const chosen = Object.create(null);
    for (const [entname, entity] of (0, utility_2.sortedEntries)(guide.entity)) {
        for (const [pathStr, gpath] of (0, utility_2.sortedEntries)(entity.path ?? {})) {
            for (const op of Object.values(gpath.op ?? {})) {
                chosen[op.method + ' ' + pathStr] =
                    { entity: entname, actions: (0, utility_2.sortedKeys)((0, utility_2.activeActions)(gpath.action)) };
            }
        }
    }
    const entries = [];
    for (const mdesc of data.work.methods) {
        const route = mdesc.method + ' ' + mdesc.path;
        const entity = chosen[route]?.entity;
        const miss = null == entity ? null :
            (0, utility_2.nearMiss)(entity, routeEvidence(data, mdesc), chosen[route].actions);
        if (null != miss) {
            entries.push({ route, entity, ...miss });
        }
    }
    return entries.sort((a, b) => a.margin - b.margin ||
        (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
}
// What names a command: its body component, else, when no response component
// names it either, the object of its operationId.
function commandSource(data, mdesc) {
    const body = commandBodyName(data, mdesc);
    if (null != body) {
        return { name: body, from: 'body' };
    }
    const responded = getResponseSchema(successResponse(mdesc.responses));
    const object = null == namingRef(responded, data.work.envelope) ? opidObject(mdesc.operationId) : null;
    return null == object ? null : { name: object, from: 'opid' };
}
// A path whose read answers with a record is a resource, not a command.
function readsRecord(data, pathStr) {
    const mdef = data.def?.paths?.[pathStr]?.get;
    return null != mdef && responsePayload(getResponseSchema(successResponse(mdef.responses))).record;
}
// The name a command's body component gives under any media type, the first
// member of a oneOf, its affixes stripped. A body that is no object, such as
// an upload, names nothing.
function commandBodyName(data, mdesc) {
    const body = (0, body_1.selectedRequestSchema)(data.def, mdesc.method, mdesc.path) ?? mdesc.requestBody?.schema;
    const member = Array.isArray(body?.oneOf) ? body.oneOf[0] :
        Array.isArray(body?.anyOf) ? body.anyOf[0] : body;
    const xref = member?.['x-ref'];
    if ('string' !== typeof xref || !utility_2.CMP_REF_RE.test(xref) || null == (0, utility_2.mergedProperties)(member)) {
        return null;
    }
    let name = cleanCmp(data, (0, utility_2.canonizeCmpName)((0, utility_2.cmpRefName)(xref)));
    if (GENERATED_CMP_RE.test(name) || OPERATION_BODY_RE.test(name)) {
        return null;
    }
    for (;;) {
        const suffix = COMMAND_SUFFIXES.find((sfx) => name.endsWith(sfx) && sfx.length < name.length);
        if (null == suffix) {
            break;
        }
        name = name.slice(0, -suffix.length);
    }
    return name.replace(/_/g, '').length < 3 ? null : name;
}
// A read on a command's path is the command's load.
function commandTwin(data, mdesc, pm, parts, why) {
    const post = data.def?.paths?.[mdesc.path]?.post;
    if (!utility_2.READ_METHODS.includes(mdesc.method) || null == post || 'object' !== typeof post) {
        return null;
    }
    const twin = { method: 'POST', path: mdesc.path, responses: post.responses, MethodEntity: {} };
    const name = commandName(data, twin, pm, parts, []);
    if (null != name) {
        why.push('command-twin=' + name);
    }
    return name;
}
// The read verb a POST's last literal opens with, where it answers a collection.
function postReadVerb(mdesc, pm, parts) {
    if ('POST' !== mdesc.method) {
        return null;
    }
    const verbs = verbParts(parts);
    const last = verbs[verbs.length - 1];
    const lit = (0, jostraca_2.snakify)(last);
    const verb = READ_VERBS.find((v) => lit === v || lit.startsWith(v + '_'));
    return null == verb || isParam(last) || !isListResponse(mdesc, pm, mdesc.path, []) ? null : verb;
}
// A POST whose literal opens with a read verb and answers with a collection
// lists the noun the literal names, the body its filter; '' keeps the shape's
// name where the literal is the verb alone.
function postRead(mdesc, pm, parts, why) {
    const verb = postReadVerb(mdesc, pm, parts);
    if (null == verb) {
        return null;
    }
    const lit = (0, jostraca_2.snakify)(verbParts(parts)[verbParts(parts).length - 1]);
    mdesc.MethodEntity.post_read = true;
    why.push('post-read=' + verb);
    const noun = lit.slice(verb.length + 1);
    return '' === noun ? '' : (0, utility_1.literalName)(noun);
}
// The collection of an item route whose method its tag alone names, when the
// route answers nothing.
function tagItemCollection(data, mdesc, parts) {
    const ment = mdesc.MethodEntity;
    if (null == ment || 'tag' !== ment.ref || null != ment.rescmp) {
        return null;
    }
    const lits = parts.slice(0, parts.findIndex(isParam));
    if (0 === lits.length || !parts.slice(lits.length).every(isParam)) {
        return null;
    }
    const answers = Object.entries(data.def?.paths?.[mdesc.path] ?? {})
        .some(([method, mdef]) => null != METHOD_CONSIDER_ORDER[method.toUpperCase()] &&
        null != getResponseSchema(successResponse(mdef?.responses)));
    return answers ? null : '/' + lits.join('/');
}
// The collection that names a tag-named item route, given the record owners
// known so far: by its record, where the tag names another resource with one
// (GitHub's invitations), or by its segment, where the routes the tag gathers
// from several collections would share a selector (Apicurio's well-known
// routes). Null where the route keeps the name its own path gives.
function collectionNaming(data, mdesc, parts, recordowner) {
    const collection = tagItemCollection(data, mdesc, parts);
    if (null == collection) {
        return null;
    }
    const work = data.work;
    const cmp = mdesc.MethodEntity.cmp;
    if (true === work.recordResources[cmp]) {
        const record = recordowner[collection] ?? recordowner[collection + '/'];
        return null == record ? null : { collection, record };
    }
    return tagCollides(data.def, work.tagItems[cmp] ?? {}) ? { collection } : null;
}
// The entity of an item route its collection names: the collection's record,
// or its segment. A route outside the collection that has the segment puts the
// tag before it, and one that has that name too a number from 2 after the
// stored form, which a cut would otherwise drop. The routes a tag names leave
// it its own name as a segment, which is numbered rather than doubled.
function itemOfCollection(data, mdesc, parts) {
    const naming = collectionNaming(data, mdesc, parts, data.work.recordowner);
    if (null == naming) {
        return null;
    }
    if (null != naming.record) {
        return { name: naming.record, why: 'collection-record' };
    }
    const work = data.work;
    const collection = naming.collection;
    const cmp = mdesc.MethodEntity.cmp;
    const segment = (0, utility_1.literalName)(collection.substring(collection.lastIndexOf('/') + 1));
    const own = segment === cmp;
    const tagged = own ? segment : cmp + '_' + segment;
    const tagOwn = own ? (path) => tagNamesRoute(data, path, cmp) : undefined;
    for (const name of own ? [segment] : [segment, tagged]) {
        if (!segmentHeld(work, name, collection, name === segment ? tagOwn : undefined)) {
            return { name, why: 'collection-segment' };
        }
    }
    const stored = (0, utility_2.ensureMinEntityName)(tagged, {});
    let i = 2;
    while (keyHeld(work, [stored + i], collection)) {
        i++;
    }
    return { name: stored + i, why: 'collection-segment', stored: true };
}
// A route outside the collection has the name: one named already under its
// stored form or the key it would take now, or one that claims the name, its
// stored form or that key.
function segmentHeld(work, name, collection, exempt) {
    return keyHeld(work, [name, (0, utility_2.ensureMinEntityName)(name, {}),
        (0, utility_2.ensureMinEntityName)(name, work.entmap)], collection, exempt);
}
// Every method of the route is named by the tag alone, and none is an item
// route the tag gathers, whose collection may name it apart.
function tagNamesRoute(data, path, cmp) {
    const parts = data.work.pathmap[path]?.parts ?? [];
    const methods = (data.work.methods ?? []).filter((mdesc) => path === mdesc.path);
    return 0 < methods.length && methods.every((mdesc) => 'tag' === mdesc.MethodEntity?.ref && cmp === mdesc.MethodEntity.cmp &&
        null == tagItemCollection(data, mdesc, parts));
}
// A route outside the collection is named under one of the keys or claims one.
// An item route its collection names makes no claim, so it counts only once
// named.
function keyHeld(work, keys, collection, exempt) {
    return keys.some((key) => [work.entmap[key]?.path, work.claims[key]]
        .some((paths) => Object.keys(paths ?? {}).some((path) => outsideCollection(path, collection) && true !== exempt?.(path))));
}
// A route under the collection is its own when it has no parameter or its
// first parameter follows the collection: one under a collection nested in it
// is outside.
function outsideCollection(path, collection) {
    if (!((0, utility_2.guidePath)(path) + '/').startsWith(collection + '/')) {
        return true;
    }
    const parts = (0, utility_2.guideParts)(path);
    const first = parts.findIndex(isParam);
    return -1 < first && collection !== '/' + parts.slice(0, first).join('/');
}
// Two of a tag's collections whose item routes take the same parameters, or
// that are both read, would share a selector on the tag's entity.
function tagCollides(def, items) {
    const seen = Object.create(null);
    let reads = 0;
    for (const [collection, params] of Object.entries(items)) {
        for (const key of Object.keys(params)) {
            if (seen[key]) {
                return true;
            }
            seen[key] = true;
        }
        if (pathReads(def.paths?.[collection]) || pathReads(def.paths?.[collection + '/'])) {
            reads++;
        }
    }
    return 1 < reads;
}
function pathReads(pathdef) {
    return Object.entries(pathdef ?? {}).some(([method, mdef]) => 'GET' === method.toUpperCase() && null != mdef);
}
function isSchemaRef(ref) {
    return null != ref && '' !== ref && 'tag' !== ref;
}
function isOrigCmp(data, name) {
    return null != data.guide.metrics.count.origcmprefs[name];
}
function entityOccursInPath(parts, entname) {
    return parts.some(p => p[0] !== '{' && (0, utility_1.literalName)(p.toLowerCase()) === entname);
}
function entityPathMatch_tpe(data, pm, mdesc, why) {
    const ment = mdesc.MethodEntity;
    why.push('path=t/p/');
    let entname = pathNoun(pm, data.work.pathmap[mdesc.path].parts, why);
    if (entname !== (0, utility_1.literalName)(pm[PATH_NAME_INDEX[pm.expr]])) {
        why.push('verb-noun=' + entname);
    }
    else if (null != ment.cmp || probableEntityMethod(data, mdesc, pm, why)) {
        let ecm = entityCmpMatch(data, entname, mdesc, why);
        entname = ecm.name;
    }
    else {
        why.push('ent-act');
    }
    return entname;
}
function entityPathMatch_pte(data, pm, mdesc, pathowner, why) {
    const ment = mdesc.MethodEntity;
    why.push('path=p/t/');
    const parts = data.work.pathmap[mdesc.path].parts;
    let entname = pathNoun(pm, parts, why);
    if (entname !== (0, utility_1.literalName)(pm[PATH_NAME_INDEX[pm.expr]])) {
        // A verb after a run of keys acts on the item they address.
        const owner = keyOwner(data, parts, lastKey(parts), pathowner);
        if (null != owner) {
            entname = owner;
            ment.verb_on_parent = (0, struct_1.getelem)(pm, -1);
        }
        why.push('verb-noun=' + entname);
    }
    else if (null != ment.cmp || probableEntityMethod(data, mdesc, pm, why)) {
        let ecm = entityCmpMatch(data, entname, mdesc, why);
        entname = ecm.name;
    }
    else {
        why.push('ent-act');
    }
    return entname;
}
function entityPathMatch_te(data, pm, mdesc, why) {
    const ment = mdesc.MethodEntity;
    why.push('path=t/');
    let entname = pathNoun(pm, data.work.pathmap[mdesc.path].parts, why);
    if (entname !== (0, utility_1.literalName)(pm[PATH_NAME_INDEX[pm.expr]])) {
        why.push('verb-noun=' + entname);
    }
    else if (null != ment.cmp || probableEntityMethod(data, mdesc, pm, why)) {
        let ecm = entityCmpMatch(data, entname, mdesc, why);
        entname = ecm.name;
    }
    else {
        why.push('ent-act');
    }
    return entname;
}
function entityPathMatch_tpp(data, pm, mdesc, why) {
    const ment = mdesc.MethodEntity;
    why.push('path=t/p/p');
    let entname = pathNoun(pm, data.work.pathmap[mdesc.path].parts, why);
    if (entname !== (0, utility_1.literalName)(pm[PATH_NAME_INDEX[pm.expr]])) {
        why.push('verb-noun=' + entname);
    }
    else if (null != ment.cmp || probableEntityMethod(data, mdesc, pm, why)) {
        let ecm = entityCmpMatch(data, entname, mdesc, why);
        entname = ecm.name;
    }
    else {
        why.push('ent-act');
    }
    return entname;
}
// The JSON body a method sends, a Swagger 2 body parameter included.
function getRequestBodySchema(def, mdesc) {
    return (0, body_1.requestSchema)(def, mdesc.method, mdesc.path) ?? mdesc.requestBody?.schema;
}
// The query parameters and body fields an operation declares, by wire name.
function askedNames(def, mdesc) {
    const query = (0, utility_1.routeParams)(def?.paths?.[mdesc.path], mdesc)
        .filter((param) => 'query' === param?.in && 'string' === typeof param.name)
        .map((param) => [param.name, param.schema ?? param]);
    return { ...(0, utility_2.mergedProperties)(getRequestBodySchema(def, mdesc)), ...Object.fromEntries(query) };
}
// The response an operation's result is read from, down to an Accepted
// response when nothing else answers, whose body may be the job it queued.
function successResponse(responses) {
    return responses?.[200] ?? responses?.[201] ?? responses?.[202] ?? (0, utility_1.rangeResponse)(responses);
}
// The response schemas an operation answers with when it succeeds, in the
// order they are tried. An Accepted response names nothing, since its body
// may describe the work rather than the resource.
function successSchemas(responses) {
    return [responses?.['200'], responses?.['201'], (0, utility_1.rangeResponse)(responses)]
        .map((response) => getResponseSchema(response))
        .filter((schema) => null != schema);
}
// A read answered only by an Accepted response is named from it when another
// operation answers with the same record in a 200 or 201, which shows the
// record is a resource rather than the work queued.
function namingSchemas(method, responses, answered, envelope) {
    const schemas = successSchemas(responses);
    if (0 === schemas.length && utility_2.READ_METHODS.includes(method)) {
        const accepted = getResponseSchema(responses?.[202]);
        if (true === answered[namingRef(accepted, envelope) ?? '']) {
            schemas.push(accepted);
        }
    }
    return schemas;
}
function answeredRefs(def, envelope) {
    const answered = Object.create(null);
    for (const pathdef of Object.values(def?.paths ?? {})) {
        for (const [method, mdef] of Object.entries(pathdef ?? {})) {
            if (null == METHOD_CONSIDER_ORDER[method.toUpperCase()] ||
                null == mdef || 'object' !== typeof mdef) {
                continue;
            }
            for (const schema of successSchemas(mdef.responses)) {
                const ref = namingRef(schema, envelope);
                if (null != ref) {
                    answered[ref] = true;
                }
            }
        }
    }
    return answered;
}
function listedRefs(def) {
    const listed = Object.create(null);
    for (const pathdef of Object.values(def?.paths ?? {})) {
        for (const [method, mdef] of Object.entries(pathdef ?? {})) {
            if (null == METHOD_CONSIDER_ORDER[method.toUpperCase()] ||
                null == mdef || 'object' !== typeof mdef) {
                continue;
            }
            for (const schema of successSchemas(mdef.responses)) {
                const ref = (0, utility_1.listItems)((0, utility_1.pageRecords)(schema))?.['x-ref'];
                if ('string' === typeof ref) {
                    listed[ref] = true;
                }
            }
        }
    }
    return listed;
}
// The component a response schema names through: the record an envelope
// carries, else the schema's own component, else its array items'.
function namingRef(schema, envelope) {
    const xref = schema?.['x-ref'];
    if (null != xref) {
        const itemref = envelope[xref];
        return null == itemref || '' === itemref ? xref : itemref;
    }
    return 'array' === schema?.type ? schema.items?.['x-ref'] : undefined;
}
// A shape that only an example shows names nothing.
function getResponseSchema(response) {
    const schema = (0, utility_1.responseSchema)(response);
    return (0, example_1.isShown)(schema) ? schema[example_1.DECLARED_KEY] ?? undefined : schema;
}
// The record a path answers with, read from its methods in the order they are
// considered, so a read decides before a write.
function pathRecordRef(def, pathStr, methods, collection, accepted = true) {
    const rank = (method) => METHOD_CONSIDER_ORDER[method] ?? Number.MAX_SAFE_INTEGER;
    const ordered = [...methods].sort((a, b) => rank(a) - rank(b) || (0, refcount_1.byCodePoint)(a, b));
    for (const method of ordered) {
        const ref = routeRecordRef(def, pathStr, method, collection, accepted);
        if (null != ref) {
            return ref;
        }
    }
    return null;
}
// The component of the record a route answers with: the schema's own, its
// items', or the one its envelope carries, such as the job summary in Mux's
// `{ data }`. Only a collection reads a page, so beneath the collection a
// team that holds nothing but its members is a team. Null when the answer
// names no component, or is Accepted and `accepted` excludes it.
function routeRecordRef(def, pathStr, method, collection, accepted = true) {
    const responses = def?.paths?.[pathStr]?.[method.toLowerCase()]?.responses;
    const schema = getResponseSchema(accepted ? successResponse(responses) :
        responses?.[200] ?? responses?.[201] ?? (0, utility_1.rangeResponse)(responses));
    if (null == schema || 'object' !== typeof schema) {
        return null;
    }
    if ('array' === schema.type) {
        return schema.items?.['x-ref'] ?? null;
    }
    const xref = schema['x-ref'];
    const props = (0, utility_2.mergedProperties)(schema) ?? {};
    for (const opname of collection ? ['list', 'load'] : ['load']) {
        const key = (0, utility_1.envelopeProp)(props, opname);
        const record = null == key ? null :
            'list' === opname ? props[key]?.items : props[key];
        if (null != record?.['x-ref']) {
            return record['x-ref'];
        }
    }
    return xref ?? null;
}
function inferEntityName(data, mdesc, parts, why) {
    // A route with no literal is named for the component it answers, else
    // for its first parameter's noun, a version aside.
    const answered = answeredCmp(data, mdesc);
    if (null != answered) {
        why.push('infer-answers=' + answered);
        return answered;
    }
    const keys = parts.filter((part) => isParam(part) && !/version/i.test(part));
    const noun = 0 < keys.length ? (0, utility_1.paramNoun)((0, utility_1.paramOf)(keys[0])) : '';
    if (3 <= noun.length) {
        why.push('infer-param');
        return noun;
    }
    if (mdesc.operationId) {
        const opid = (0, utility_2.stripOperationVerb)((0, utility_2.canonize)(mdesc.operationId));
        if (opid.length >= 3) {
            why.push('infer-opid');
            return opid;
        }
    }
    // Try response schema title
    const response = mdesc.responses?.[200] ?? mdesc.responses?.[201] ??
        (0, utility_1.rangeResponse)(mdesc.responses);
    const resSchema = getResponseSchema(response);
    if (resSchema?.title) {
        const title = (0, utility_2.canonize)(resSchema.title);
        if (title.length >= 3) {
            why.push('infer-res-title');
            return title;
        }
    }
    // Try last non-param path segment
    for (let i = parts.length - 1; i >= 0; i--) {
        if (!isParam(parts[i])) {
            const seg = (0, utility_1.literalName)(parts[i]);
            if (seg.length >= 3) {
                why.push('infer-path-seg');
                return seg;
            }
        }
    }
    // A tag names only a route with no usable literal.
    const tag = mdesc.MethodEntity?.cmp;
    if ('tag' === mdesc.MethodEntity?.ref && 'string' === typeof tag && 3 <= tag.length) {
        why.push('infer-tag');
        return tag;
    }
    return null;
}
function probableEntityMethod(data, mdesc, pm, why) {
    const reqSchema = getRequestBodySchema(data.def, mdesc);
    const response = mdesc.responses?.['201'] || mdesc.responses?.['200'] ||
        (0, utility_1.rangeResponse)(mdesc.responses);
    const resSchema = getResponseSchema(response);
    const noResponse = null == resSchema && null != mdesc.responses?.['204'];
    let prob_why = '';
    let probent = false;
    if (noResponse) {
        // No response at all means not an action, thus probably an entity.
        prob_why = 'nores';
        probent = true;
    }
    else if (null != reqSchema) {
        if ('POST' === mdesc.method
            && !pm.expr.endsWith('/p/')
            // A real entity would probably occur in at least one other t/p path
            // otherwise this is probably an action
            && (1 < (0, utility_2.sortedKeys)(data.def.paths).filter(path => path.includes('/' + pm[pm.length - 1] + '/')).length)) {
            prob_why = 'post';
            probent = true;
        }
        else if (('PUT' === mdesc.method || 'PATCH' === mdesc.method)
            && pm.expr.endsWith('/p/')) {
            prob_why = 'putish';
            probent = true;
        }
        // QUERY (RFC 10008) carries a filter body but is a safe read, so — like
        // GET — it implies an entity, not an action.
        else if ('QUERY' === mdesc.method) {
            prob_why = 'query';
            probent = true;
        }
    }
    else if ('GET' === mdesc.method) {
        prob_why = 'get';
        probent = true;
    }
    const rescodes = (0, utility_2.sortedKeys)(mdesc.responses ?? {});
    (0, utility_2.debugpath)(mdesc.path, mdesc.method, 'PROBABLE-ENTITY-RESPONSE', { mdesc, responses: rescodes, probent, prob_why });
    why.push('entres=' + probent + '/' + rescodes + ('' === prob_why ? '' : '/' + prob_why));
    return probent;
}
function entityCmpMatch(data, entname, mdesc, why) {
    const ment = mdesc.MethodEntity;
    let out = {
        name: entname,
        orig: ment.origcmp ?? entname,
        cmpish: false,
        pathish: true,
    };
    const cmpInfrequent = (ment.method_rate < IS_ENTCMP_METHOD_RATE
        || ment.path_rate < IS_ENTCMP_PATH_RATE);
    const cmpShared = true === data.work.sharing.yields[ment.origcmpref + ' ' + mdesc.method + ' ' + mdesc.path];
    // CallRouteOptionV2 answering /call_routes/{id}/options/{id}: the record
    // names the path's resource, qualified by its parent and versioned.
    const unversioned = (ment.cmp ?? '').replace(/_v\d+$/, '');
    const qualifies = unversioned !== ment.cmp && unversioned.endsWith('_' + entname);
    const record = recordOf(data, mdesc.path);
    let recordNamed = false;
    const parts = data.work.pathmap[mdesc.path].parts;
    const recordWraps = null != record && record.cmp !== entname &&
        wrapsLiteral(record.cmp, entname) && !pathQualified(parts, record.cmp, entname);
    const cmpWraps = null != ment.cmp && 'tag' !== ment.ref && ment.cmp !== entname &&
        wrapsLiteral(ment.cmp, entname) && !pathQualified(parts, ment.cmp, entname);
    // The key parameter names the component, whatever the literal beside it:
    // `/s/{shelf}` answering with a Shelf.
    if (null != ment.cmp
        && entname != ment.cmp
        && 'tag' !== ment.ref
        && keyParamNames(data, mdesc, ment.cmp)) {
        why.push('cmp-names-key');
        out.name = ment.cmp;
        out.orig = ment.origcmp;
        out.cmpish = true;
        out.pathish = false;
    }
    // The record an item route answers names it and its collection, however rare.
    else if (null != record
        && record.cmp !== entname
        && !recordWraps) {
        why.push('cmp-record=' + record.orig);
        recordNamed = true;
        out.name = record.cmp;
        out.orig = record.orig;
        out.cmpish = true;
        out.pathish = false;
        ment.record_named = true;
        if (record.shared) {
            ment.collection_action = entname;
            why.push('collection-action=' + entname);
        }
    }
    else if (null != ment.cmp
        && entname != ment.cmp
        && !ment.cmp.startsWith(entname)) {
        if (cmpInfrequent && cmpShared) {
            why.push('cmp-shared');
        }
        // A tag that is not the path's own noun groups routes; the noun names them.
        if ('tag' === ment.ref && !ID_LITERAL_RE.test(entname) &&
            !tagHolds(data, data.work.pathmap[mdesc.path].parts, mdesc.path, ment.cmp)) {
            why.push('path-over-tag');
        }
        else if (qualifies) {
            why.push('cmp-qualifies-path');
            out.name = unversioned;
            out.orig = ment.origcmp;
            out.cmpish = true;
            out.pathish = false;
        }
        // A component that wraps the literal's words is the literal's own shape.
        else if (recordWraps || cmpWraps) {
            why.push('path-over-wrapper=' + (recordWraps ? record.orig : ment.origcmp));
        }
        else if (cmpInfrequent && !cmpShared) {
            why.push('cmp-primary');
            out.name = ment.cmp;
            out.orig = ment.origcmp;
            out.cmpish = true;
            out.pathish = false;
            why.push('cmp-infreq');
        }
        else if (cmpOccursInPath(data, ment.cmp)) {
            why.push('cmp-path');
            out.name = ment.cmp;
            out.orig = ment.origcmp;
            out.cmpish = true;
            out.pathish = false;
            why.push('cmp-inpath');
        }
        else {
            why.push('path-over-cmp');
        }
    }
    else if ('DELETE' === mdesc.method
        && null == ment.cmp
        && !recordWraps) {
        let cmps = findcmps(data, mdesc.path, ['responses'], { uniq: true })
            .flatMap((found) => unwrapCmp(data.guide.metrics, found, why))
            .filter((found) => !genericCmp(found.cmp, data.guide.metrics.count.origcmprefs, cmpSchemaOf(data.def, found.origcmp)));
        if (1 === cmps.length) {
            out.name = cmps[0].cmp;
            out.orig = cmps[0].origcmp;
            out.cmpish = true;
            out.pathish = false;
            why.push('cmp-found-delete');
        }
        else {
            why.push('path-primary-delete');
        }
    }
    else {
        why.push('path-primary');
    }
    if (out.cmpish) {
        // A record names its collection as it names its item.
        const shown = shownName(data, out.name, recordNamed ?
            itemPathOf(data, mdesc.path) ?? mdesc.path : mdesc.path);
        if (shown !== out.name) {
            why.push('shown=' + shown);
            out.name = shown;
        }
    }
    (0, utility_2.debugpath)(mdesc.path, mdesc.method, 'ENTITY-CMP-NAME', mdesc.path, mdesc.method, entname + '->', out, why, ment, IS_ENTCMP_METHOD_RATE, IS_ENTCMP_PATH_RATE);
    return out;
}
// A tag keeps naming a route whose noun it is not when it names a literal
// before the naming literal and the route is a leaf, or ends with a key
// whose literal is singular: a selector or a view of the tag's resource.
function tagHolds(data, parts, pathStr, tag) {
    const pm = matchEntityPath(parts);
    if (null == pm || VERSION_TAG_RE.test(tag)) {
        return false;
    }
    const at = pm.index + PATH_NAME_INDEX[pm.expr];
    const tagAt = parts.slice(0, at).findIndex((part) => !isParam(part) && (0, utility_1.literalName)(part) === tag);
    if (tagAt < 0) {
        return false;
    }
    const lit = (0, jostraca_2.snakify)(parts[at]);
    const singular = '' !== lit && (0, utility_2.depluralize)(lit) === lit;
    if (isParam(parts[parts.length - 1])) {
        return singular;
    }
    if (0 < (0, utility_2.findPathsWithPrefix)(data, pathStr, { strict: true })) {
        return false;
    }
    // Beneath a key a leaf views the keyed resource, unless it is a singular
    // sub-read answering an id of its own rather than projecting the literal;
    // without one it is a selector, or what the tag's verb acts over. A key
    // after another literal keys that literal's resource, not the tag's.
    const keyAt = parts.slice(0, at).map((part) => isParam(part)).lastIndexOf(true);
    if (0 <= keyAt) {
        if (parts.slice(tagAt + 1, keyAt).some((part) => !isParam(part))) {
            return false;
        }
        const schema = getResponseSchema(successResponse(data.def?.paths?.[pathStr]?.get?.responses));
        const name = (0, utility_1.literalName)(parts[at]);
        const projects = Object.keys((0, utility_2.mergedProperties)(schema) ?? {}).some((prop) => (0, utility_2.canonize)(prop) === name || (0, utility_2.canonize)(prop).startsWith(name + '_'));
        return !(singular && 'array' !== schema?.type && !projects && responsePayload(schema).record);
    }
    return singular || VERB_WORDS.has((0, utility_1.literalName)(parts[tagAt]));
}
// The key parameter names the component, as a bucket's key does beside the
// literal b, and a collection through the item route beneath it.
function keyParamNames(data, mdesc, cmp) {
    const key = keyParamOf(data.def, mdesc.path, data.work);
    return null != key && (0, utility_2.canonizeParam)(key) === cmp;
}
// The name of the parameter that keys a route's records: its own trailing
// parameter, or the one the item route directly beneath a collection takes.
function keyParamOf(def, pathStr, work) {
    const parts = (0, utility_2.guideParts)(pathStr);
    const pm = matchEntityPath(parts);
    if (null == pm) {
        return null;
    }
    const last = parts[parts.length - 1];
    if ((pm.expr.endsWith('p/') || 't/p/p' === pm.expr) && isParam(last)) {
        return (0, utility_1.paramOf)(last);
    }
    if (isParam(last)) {
        return null;
    }
    work.childKeys = work.childKeys ?? childKeyIndex(def);
    return work.childKeys[normalizeParams(pathStr)] ?? null;
}
function normalizeParams(pathStr) {
    return (0, utility_2.guidePath)(pathStr).replace(/\{[^}]+\}/g, '{}');
}
// The parameter each path takes directly beneath it, keyed by the path with
// its parameters normalised.
function childKeyIndex(def) {
    const index = Object.create(null);
    for (const p of Object.keys(def?.paths ?? {}).sort()) {
        const parts = (0, utility_2.guideParts)(p);
        const last = parts[parts.length - 1];
        if (1 < parts.length && isParam(last)) {
            const parent = normalizeParams('/' + parts.slice(0, -1).join('/'));
            index[parent] = index[parent] ?? (0, utility_1.paramOf)(last);
        }
    }
    return index;
}
// A wrapper names the component it wraps, or nothing: the candidate is
// replaced or dropped. The replacement keeps the candidate's other fields.
function unwrapCmp(metrics, xref, why) {
    const inner = (0, utility_2.wrapperOf)(xref.cmp, Object.keys(metrics.found.cmp).sort());
    if (null == inner) {
        return [xref];
    }
    why.push('wrapper=' + xref.cmp + ('' === inner ? '' : '>' + inner));
    if ('' === inner) {
        return [];
    }
    const orig = metrics.found.cmp[inner]?.orig ?? inner;
    const out = { ...xref, cmp: inner, origcmp: orig };
    if (null != xref.val) {
        out.val = xref.val.replace(/[^/]+$/, orig);
    }
    if (null != xref.origcmpref) {
        out.origcmpref = inner;
    }
    return [out];
}
function cmpOccursInPath(data, cmpname) {
    if (null == data.work.potentialCmpsFromPaths) {
        data.work.potentialCmpsFromPaths = Object.create(null);
        (0, jostraca_1.each)(data.def.paths, (_pathdef, pathstr) => {
            const parts = data.work.pathmap[pathstr]?.parts ?? [];
            parts
                .filter(p => !p.startsWith('{'))
                .map(p => data.work.potentialCmpsFromPaths[(0, utility_1.literalName)(p)] = true);
        });
    }
    return null != data.work.potentialCmpsFromPaths[cmpname];
}
function matchEntityPath(parts) {
    for (const shape of ENTITY_PATH_SHAPES) {
        const pm = (0, utility_2.pathMatch)(parts, shape);
        if (null != pm) {
            return pm;
        }
    }
    return null;
}
// The resource a method's path names by itself, as its shape names it. A
// write to a singular trailing literal is a verb on another resource, and
// names none.
function pathResource(parts, method) {
    const pm = matchEntityPath(parts);
    if (null == pm) {
        return null;
    }
    const last = parts[parts.length - 1];
    if (!utility_2.READ_METHODS.includes(method) && !isParam(last) && isSingular(last)) {
        return null;
    }
    return (0, utility_1.literalName)(pm[PATH_NAME_INDEX[pm.expr]]);
}
// The routes that keep their own path's name for the component they answer
// with, each keyed `cmp METHOD path`: those of a component that several
// resources share, where a record (one that declares an `id`) is never shared.
function sharedRoutes(routes, records) {
    const bycmp = Object.create(null);
    for (const route of routes) {
        const parts = (0, utility_2.guideParts)(route.path);
        const resource = pathResource(parts, route.method);
        if (null != resource && !records.includes(route.cmp)) {
            (bycmp[route.cmp] = bycmp[route.cmp] ?? []).push({ ...route, parts, resource });
        }
    }
    const taking = [];
    for (const cmp of Object.keys(bycmp).sort()) {
        const names = new Set(bycmp[cmp].map((entry) => entry.resource));
        const counted = bycmp[cmp].filter((entry) => !isSharingView(entry, names));
        const group = aliasGroups(counted);
        if (new Set(counted.map((entry) => group[entry.resource])).size < 2) {
            continue;
        }
        const members = Object.create(null);
        for (const name of new Set(counted.map((entry) => entry.resource))) {
            members[group[name]] = (members[group[name]] ?? 0) + 1;
        }
        taking.push(...counted.filter((entry) => 1 === members[group[entry.resource]]));
    }
    const cmps = Object.create(null);
    const routesOf = Object.create(null);
    for (const entry of taking) {
        (cmps[entry.resource] = cmps[entry.resource] ?? new Set()).add(entry.cmp);
        const key = entry.resource + ' ' + entry.op + ' ' + paramNames(entry.parts);
        (routesOf[key] = routesOf[key] ?? new Set()).add(entry.path);
    }
    const blocked = new Set(Object.keys(cmps).filter((name) => 1 < cmps[name].size));
    for (const key of Object.keys(routesOf)) {
        if (1 < routesOf[key].size) {
            blocked.add(key.split(' ')[0]);
        }
    }
    return taking
        .filter((entry) => !blocked.has(entry.resource))
        .map((entry) => entry.cmp + ' ' + entry.method + ' ' + entry.path)
        .sort();
}
// A route beneath a segment that names another of the component's resources
// is a view of that resource, such as `/builds/latest` of `/builds`.
function isSharingView(entry, names) {
    for (let i = 1; i < entry.parts.length; i++) {
        const name = pathResource(entry.parts.slice(0, i), 'GET');
        if (null != name && name !== entry.resource && names.has(name)) {
            return true;
        }
    }
    return false;
}
// Item routes under the same parent keyed by the same parameters address the
// same records, so the resources they name are one: each maps to its group.
function aliasGroups(entries) {
    const group = Object.create(null);
    const find = (name) => group[name] === name ? name : find(group[name]);
    for (const entry of entries) {
        group[entry.resource] = entry.resource;
    }
    const first = Object.create(null);
    for (const entry of entries) {
        if (!isParam(entry.parts[entry.parts.length - 1])) {
            continue;
        }
        const pm = matchEntityPath(entry.parts);
        const parent = entry.parts.slice(0, pm.index + PATH_NAME_INDEX[pm.expr])
            .map((p) => isParam(p) ? '{}' : p).join('/');
        const key = parent + ' ' + paramNames(entry.parts);
        const other = first[key] = first[key] ?? entry.resource;
        const [a, b] = [find(other), find(entry.resource)].sort();
        group[b] = a;
    }
    for (const name of Object.keys(group)) {
        group[name] = find(name);
    }
    return group;
}
function paramNames(parts) {
    return parts.filter(isParam).sort().join(',');
}
// The schema a local `$ref` pointer names in the definition.
function refSchema(def, xref) {
    if (!xref.startsWith('#/')) {
        return undefined;
    }
    let node = def;
    for (const seg of xref.slice(2).split('/')) {
        const key = seg.replace(/~1/g, '/').replace(/~0/g, '~');
        node = null != node && 'object' === typeof node && Object.prototype.hasOwnProperty.call(node, key)
            ? node[key] : undefined;
    }
    return node;
}
// Whether a share's record is apart from an item's: both declare an `id`, and
// the share has no more than half of its properties in common with the item,
// since a collection's list is routinely a summary of its item's record.
function distinctRecord(share, item) {
    if (!declaresId(share) || !declaresId(item)) {
        return false;
    }
    const own = Object.keys((0, utility_2.mergedProperties)(share) ?? {});
    const theirs = (0, utility_2.mergedProperties)(item) ?? {};
    const common = own.filter((name) => Object.prototype.hasOwnProperty.call(theirs, name));
    return common.length * 2 <= own.length;
}
// Whether a collection share answers with a record apart from the one its item
// route answers with, both read from a 200 or 201: an Accepted body may
// describe the queued work rather than a resource. A share that reads stays,
// since a list's records, however summarised, are the collection's items.
function distinctShare(def, sharePath, shareMethods, itemPath, itemMethods) {
    if (shareMethods.some((method) => utility_2.READ_METHODS.includes(method))) {
        return false;
    }
    const share = pathRecordRef(def, sharePath, shareMethods, true, false);
    const item = pathRecordRef(def, itemPath, itemMethods, false, false);
    return null != share && null != item && share !== item &&
        distinctRecord(refSchema(def, share), refSchema(def, item));
}
function declaresId(schema) {
    return null != (0, utility_2.mergedProperties)(schema)?.id;
}
// The operation ResolveOperation will assign, needed before the entity is
// named: whether a response unwraps as an envelope depends on it.
function methodOpname(mdesc, pm, why, listed) {
    const opname = METHOD_IDOP[mdesc.method];
    return 'load' === opname && isListResponse(mdesc, pm, mdesc.path, why, listed) ? 'list' : opname;
}
function pathAnswersPage(pathdef, pathStr, pm, listed) {
    return ['GET', 'QUERY'].some((method) => {
        const opdef = pathdef?.[method.toLowerCase()];
        return null != opdef && 'list' === methodOpname({ method, path: pathStr, responses: opdef.responses }, pm, [], listed);
    });
}
function pathAnswersRecordMap(pathdef) {
    return ['get', 'query'].some((method) => null != pathdef?.[method] &&
        (0, utility_1.answersRecordMap)(getResponseSchema(successResponse(pathdef[method].responses))));
}
// A literal `random` segment before the trailing parameter.
function randomRoute(parts) {
    const last = parts.length - 1;
    return 0 < last && isParam(parts[last]) && parts.slice(0, last)
        .some((part) => !isParam(part) && 'random' === part.toLowerCase());
}
// Values that many records share, so a parameter holding one keys none.
const CLASSIFIERS = ['category', 'tag', 'type', 'group', 'genre', 'kind'];
const LOOKUP_VERBS = ['find', 'search', 'lookup'];
// On a path that only reads, a trailing parameter named for a classifier
// (`/joke/{category}`), unless the collection is of those values, or one
// after a lookup verb (`/find/{name}`) that is not an id.
function selectorRoute(parts, pathdef, entname) {
    const last = parts.length - 1;
    if (last < 1 || !isParam(parts[last]) || isParam(parts[last - 1]) ||
        ['put', 'patch', 'delete', 'post'].some((method) => null != pathdef?.[method])) {
        return false;
    }
    const param = (0, jostraca_2.snakify)((0, utility_2.normalizeFieldName)(parts[last].substring(1, parts[last].length - 1)));
    const before = parts[last - 1];
    const classifier = (0, utility_2.depluralize)(param.replace(/_name$/, ''));
    if (CLASSIFIERS.includes(classifier)) {
        return classifier !== (0, utility_2.canonize)(before) && classifier !== entname &&
            !entname.endsWith('_' + classifier);
    }
    return LOOKUP_VERBS.includes((0, jostraca_2.snakify)(before).split('_')[0]) && !/id$/i.test(param);
}
// A trailing parameter addresses one record, unless the route answers a page
// of records that the parameter filters; a component that some route lists
// is a record, whatever it holds. Resources are named with every trailing
// parameter read as a key, so the naming passes give no `listed`.
function isListResponse(mdesc, pm, pathStr, why, listed, read = getResponseSchema) {
    let islist = false;
    let schema;
    const endParamAnchored = !!(pm && pm.expr.endsWith('p/'));
    const endParamBare = !!(pm && !endParamAnchored && pm.expr.endsWith('p'));
    if (endParamAnchored) {
        schema = null == listed ? null : read(successResponse(mdesc.responses));
        islist = (0, utility_1.answersPage)(schema) && true !== listed?.[schema['x-ref']];
        why.push(islist ? 'end-param-page' : 'end-param');
    }
    else {
        schema = read(successResponse(mdesc.responses));
        if (null == schema) {
            why.push('no-schema');
        }
        else {
            if ((0, utility_1.statesArray)(schema)) {
                why.push('array');
                islist = true;
            }
            if (!islist && !endParamBare) {
                const properties = resolveSchemaProperties(schema);
                for (const key of (0, utility_1.listingProps)(properties, pathStr)) {
                    why.push('array-prop:' + key);
                    islist = true;
                }
            }
            if (!islist) {
                why.push(endParamBare ? 'end-param' : 'not-list');
            }
        }
    }
    (0, utility_2.debugpath)(pathStr, mdesc.method, 'IS-LIST', islist, why, schema);
    return islist;
}
// The properties of a schema: its own, then those of each allOf member in turn.
// Only what several declare is copied, since a schema with its references
// resolved can be too large to copy.
function resolveSchemaProperties(schema) {
    const properties = Object.create(null);
    for (const part of [...(schema.allOf ?? [])].reverse().concat(schema)) {
        for (const [name, prop] of Object.entries(part?.properties ?? {})) {
            const held = properties[name];
            properties[name] = (0, struct_1.ismap)(held) && (0, struct_1.ismap)(prop) ? { ...(0, decycle_1.copyNode)(held), ...(0, decycle_1.copyNode)(prop) } : prop;
        }
    }
    return properties;
}
function updateAction(methodName, oldParam, actionName, entityDesc, pathdesc, why) {
    if (
    // Entity not already encoding action.
    !entityDesc.name.endsWith((0, utility_1.literalName)(actionName))
        && null == pathdesc.action[actionName]) {
        pathdesc.action[actionName] = {
            // kind: '`$BOOLEAN`',
            why_action: ['ent', `${entityDesc.name}`, `${why}`, `${oldParam}`, `${methodName}`]
        };
    }
}
function updateParamRename(ctx, data, path, method, paramRenameCapture, oldParamName, newParamName, why) {
    // A name that cannot be an identifier is not an improvement on the one the
    // specification gave. See docs/design/derived-names.md
    if (!/^[A-Za-z_]/.test(newParamName)) {
        ctx.log.debug({
            point: 'param-rename-skip',
            path,
            param: oldParamName,
            rejected: newParamName,
            note: 'derived parameter name is not an identifier, keeping the' +
                " specification's name"
        });
        return;
    }
    // The clash is with what the path's OTHER parameters end up called: their
    // rename if they have one, their canonical name if not.
    const otherParams = (path.match(/\{([^}]+)\}/g) || [])
        .map((seg) => (0, utility_1.paramOf)(seg))
        .filter((name) => name !== oldParamName);
    const takenBy = Object.keys(paramRenameCapture.rename)
        .find((other) => other !== oldParamName &&
        paramRenameCapture.rename[other] === newParamName) ??
        otherParams
            .find((other) => null == paramRenameCapture.rename[other] &&
            (0, utility_2.canonize)(other) === newParamName);
    if (null != takenBy) {
        ctx.log.debug({
            point: 'param-rename-collision',
            path,
            param: oldParamName,
            rejected: newParamName,
            takenBy,
            note: 'another parameter of this path already renames to ' +
                newParamName + ", keeping the specification's name"
        });
        return;
    }
    const existingNewName = paramRenameCapture.rename[oldParamName];
    const existingWhy = paramRenameCapture.why[oldParamName];
    (0, utility_2.debugpath)(path, method, 'UPDATE-PARAM-RENAME', path, oldParamName, newParamName, existingNewName);
    if (null == existingNewName) {
        paramRenameCapture.rename[oldParamName] = newParamName;
        if (!existingWhy.includes(why)) {
            existingWhy.push(why);
        }
    }
    else if (newParamName == existingNewName) {
    }
    else {
        ctx.warn({
            paramRenameCapture, oldParamName, newParamName, why,
            note: 'Param rename mismatch: existing: ' +
                oldParamName + ' -> ' + existingNewName + ' (why: ' + existingNewName + ') ' +
                ' proposed: ' + newParamName + ' (why: ' + why + ') ' +
                'for path: ' + path + '. method: ' + method
        });
    }
}
function isParam(partStr) {
    if (null == partStr) {
        return false;
    }
    const part = partStr.replace(/^\./, '').replace(/\}\.[A-Za-z0-9]+$/, '}');
    return '{' === part[0] && '}' === part[part.length - 1];
}
// A literal that names one thing rather than a collection.
function isSingular(part) {
    const lit = (0, jostraca_2.snakify)(part);
    return '' !== lit && (0, utility_2.depluralize)(lit) === lit;
}
// A segment holding a placeholder names no verb, unless the placeholder only
// trails a literal, as a format does in `retract{format}`.
function isVerb(partStr) {
    const part = String(partStr ?? '');
    const lit = part.replace(/(\.?\{[^}]*\})+$/, '');
    return !part.includes('{') || ('' !== lit && !lit.includes('{'));
}
const CUSTOM_METHOD_RE = /^(.+):([A-Za-z][\w-]*)$/;
// A custom method (`/schedules:count`, `/users/{id}:activate`) reads as a
// trailing verb segment after what it acts on.
function verbParts(parts) {
    const m = (parts[parts.length - 1] ?? '').match(CUSTOM_METHOD_RE);
    return null == m ? parts : [...parts.slice(0, -1), m[1], m[2]];
}
// A parameter whose own name says it holds a name, such as `project_name`,
// which a derived `<parent>_id` would misdescribe.
function isNameParam(param) {
    return /(^|_)name$/.test((0, jostraca_2.snakify)((0, utility_2.normalizeFieldName)(param)));
}
function nameEntityParams(entity) {
    const given = {};
    for (const [pathStr, guidePath] of Object.entries(entity.path ?? {})) {
        given[pathStr] = {};
        for (const [param, rename] of Object.entries(guidePath.rename?.param ?? {})) {
            given[pathStr][param] = rename.target;
        }
    }
    const named = entityParamNames(given);
    for (const [pathStr, guidePath] of Object.entries(entity.path ?? {})) {
        guidePath.rename = guidePath.rename ?? { param: {} };
        const renames = guidePath.rename.param = guidePath.rename.param ?? {};
        for (const param of Object.keys(renames)) {
            if (null == named[pathStr][param]) {
                delete renames[param];
            }
        }
        for (const [param, target] of Object.entries(named[pathStr])) {
            if (target !== renames[param]?.target) {
                renames[param] = { target, why_rename: ['entity-param'] };
            }
        }
    }
}
// An entity's paths with the renames of their parameters, given back with one
// name for each parameter at the same place in several paths: its own name,
// snake-cased as the paths would, unless some path makes it the entity's `id`.
function entityParamNames(paths) {
    const out = {};
    const places = {};
    for (const pathStr of Object.keys(paths).sort(refcount_1.byCodePoint)) {
        out[pathStr] = { ...paths[pathStr] };
        const parts = verbParts((0, utility_2.guideParts)(pathStr));
        parts.forEach((part, partI) => {
            if (isParam(part)) {
                const place = parts.slice(0, partI + 1).join('/');
                (places[place] = places[place] ?? []).push({ pathStr, param: (0, utility_1.paramOf)(part) });
            }
        });
    }
    for (const place of Object.keys(places).sort(refcount_1.byCodePoint)) {
        const uses = places[place];
        const names = uses.map((use) => out[use.pathStr][use.param] ?? use.param);
        const param = uses[0].param;
        const snake = (0, utility_2.depluralize)((0, jostraca_2.snakify)((0, utility_2.normalizeFieldName)(param)));
        const name = names.includes('id') ? null :
            names.includes(snake) ? snake :
                names.includes(param) ? param : null;
        if (null == name || names.every((n) => n === name)) {
            continue;
        }
        for (const use of uses) {
            const renames = out[use.pathStr];
            if (paramNameTaken(use.pathStr, renames, use.param, name)) {
                continue;
            }
            if (name === use.param) {
                delete renames[use.param];
            }
            else {
                renames[use.param] = name;
            }
        }
    }
    return out;
}
// As updateParamRename judges a clash: by what the path's other parameters
// end up called.
function paramNameTaken(pathStr, renames, param, name) {
    return Object.keys(renames).some((other) => other !== param && renames[other] === name) ||
        (pathStr.match(/\{([^}]+)\}/g) || [])
            .map((seg) => (0, utility_1.paramOf)(seg))
            .some((other) => other !== param && null == renames[other] &&
            (0, utility_2.canonize)(other) === name);
}
function findcmps(data, pathStr, underprops, opts) {
    const cmplist = [];
    const cmpset = new Set();
    (0, jostraca_1.each)(data.def.paths[pathStr])
        .map((md) => {
        underprops.map((up) => {
            let found = (0, utility_2.find)(md[up], 'x-ref');
            found.map((xref) => {
                let m = xref.val.match(utility_2.CMP_REF_RE);
                if (m) {
                    cmplist.push(m[2]);
                    cmpset.add(m[2]);
                }
            });
        });
    });
    return (opts?.uniq ? Array.from(cmpset) : cmplist).map(n => ({ cmp: (0, utility_2.canonizeCmpName)(n), origcmp: n }));
}
function makeMethodEntityDesc(desc) {
    let ment = {
        cmp: desc.cmp ?? null,
        origcmp: desc.origcmp ?? null,
        origcmpref: desc.origcmpref ?? null,
        ref: desc.ref ?? '',
        why_cmp: desc.why_cmp ?? [],
        cmpoccur: desc.cmpoccur ?? 0,
        path_rate: desc.path_rate ?? 0,
        method_rate: desc.method_rate ?? 0,
        entname: desc.entname ?? '',
        why_op: desc.why_op ?? [],
        rename: desc.rename ?? { param: {} },
        why_rename: desc.why_rename ?? { why_param: {} },
        rename_orig: desc.rename_orig ?? [],
        opname: desc.opname ?? '',
        why_opname: desc.why_opname ?? [],
    };
    return ment;
}
function findPotentialSchemaRefs(pathStr, methodName, responses, envelope, answered, why) {
    const xrefs = [];
    for (const schema of namingSchemas(methodName, responses, answered, envelope)) {
        // An envelope component names its wrapping, not the entity: the
        // component it carries takes its place.
        const ref = namingRef(schema, envelope);
        if (null != ref) {
            if (null != schema['x-ref'] && ref !== schema['x-ref']) {
                why.push('envelope=' + (0, utility_2.cmpRefName)(schema['x-ref']));
            }
            xrefs.push(ref);
        }
    }
    (0, utility_2.debugpath)(pathStr, methodName, 'POTENTIAL-SCHEMA-REFS', xrefs);
    return xrefs;
}
// An array request body is sent from a field named for the records it lists:
// its items' component, or the one their allOf parts name, cleaned as an
// entity's is, else the entity itself. A pointer into a component names a
// part of it, not a record. A name another route of the operation has is taken.
function arrayBodyField(schema, entname, taken = []) {
    const refs = [...new Set(itemRefs(schema?.items, new Set()))];
    const cmp = String(1 === refs.length ? refs[0] : '').match(utility_2.CMP_REF_RE)?.[2];
    const cleaned = null == cmp ? '' :
        (0, utility_2.prefixLeadingDigit)((0, utility_2.cleanComponentName)((0, utility_2.canonizeCmpName)(cmp)));
    const record = '' === cleaned ? entname : cleaned;
    let name = (0, utility_2.pluralize)(record);
    for (let n = 1; taken.includes(name); n++) {
        name = record + '_list' + (1 < n ? n : '');
    }
    return name;
}
function itemRefs(items, seen) {
    if (null == items || 'object' !== typeof items || seen.has(items)) {
        return [];
    }
    seen.add(items);
    if ('string' === typeof items['x-ref']) {
        return [items['x-ref']];
    }
    return (Array.isArray(items.allOf) ? items.allOf : []).flatMap((part) => itemRefs(part, seen));
}
function hasMethod(def, pathStr, methodName) {
    const pathDef = def?.paths?.[pathStr];
    const found = (null != pathDef
        && (null != pathDef[methodName.toLowerCase()]
            || null != pathDef[methodName.toUpperCase()]));
    return found;
}
//# sourceMappingURL=heuristic01.js.map