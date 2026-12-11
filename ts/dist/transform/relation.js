"use strict";
/* Copyright (c) 2026 Voxgig, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.relationTransform = void 0;
exports.ownSegmentIndex = ownSegmentIndex;
exports.pathLinks = pathLinks;
exports.combineChains = combineChains;
exports.pathChains = pathChains;
exports.idTarget = idTarget;
exports.entityChains = entityChains;
exports.versionLiteral = versionLiteral;
exports.leadingRun = leadingRun;
exports.areaCandidates = areaCandidates;
exports.areaPath = areaPath;
exports.entityArea = entityArea;
exports.readAreas = readAreas;
const jostraca_1 = require("jostraca");
const types_1 = require("../types");
const utility_1 = require("../utility");
const refcount_1 = require("../refcount");
const REFERENCE_KINDS = ['query', 'body', 'field'];
const VERSION_LITERAL = /^v?\d+([._-]\d+)*[._-]?((alpha|beta|preview|rc)\d*)?$/i;
// A snakified name that an aontu path can hold as one segment.
const AREA_NAME = /^[A-Za-z0-9_]+$/;
const relationTransform = async function (ctx) {
    const { apimodel, guide } = ctx;
    const kit = apimodel.main[types_1.KIT];
    // A GraphQL root field has no path, and its links are not read.
    if (true === ctx.def?.graphql) {
        return { ok: true, msg: 'relation' };
    }
    const names = (0, utility_1.sortedKeys)(kit.entity);
    const entities = new Set(names);
    const paths = new Map(names.map((name) => [name, (guideOf(guide, name).paths$ ?? []).map((path) => path.segments)]));
    const chains = new Map(names.map((name) => [name, pathChains(name, entities, paths.get(name))]));
    for (const name of names) {
        const ment = kit.entity[name];
        const read = entityChains(name, chains, references(ment, entities));
        ment.relations = { ...ment.relations, ancestors: guideLinks(ctx, name, read, entities) };
    }
    const areas = readAreas(paths);
    const spelled = new Map();
    const dropped = guide.area ?? {};
    const linked = new Set();
    for (const name of names) {
        const area = guideArea(ctx, name, own(areas.area, name), spelled);
        if (null != area && (0, utility_1.guideActive)(own(dropped, area))) {
            kit.entity[name].relations.area = area;
            linked.add(area);
        }
    }
    kit.area = Object.fromEntries([...linked].sort(refcount_1.byCodePoint).map((name) => [name, { name, segment: own(areas.segment, name) ?? spelled.get(name) }]));
    return { ok: true, msg: 'relation ' + names.join(' ') };
};
exports.relationTransform = relationTransform;
function guideOf(guide, name) {
    return own(guide?.entity, name) ?? {};
}
// An entity may be named for a property every object inherits.
function own(map, key) {
    return null != map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}
// The guide's corrections to the chains read for an entity: a link it
// switches off is taken out, one the definition does not give is added, and
// one read from a query argument, body field or record field takes the
// declared kind.
function guideLinks(ctx, entity, chains, entities) {
    const relation = guideOf(ctx.guide, entity).relation ?? {};
    const active = chains.map((chain) => chain.filter((link) => (0, utility_1.guideActive)(own(relation, link.entity))));
    const pathed = combineChains(active.filter((chain) => !isReference(chain)));
    const referenced = new Map(active.filter(isReference)
        .map((chain) => [chain[0].entity, chain[0]]));
    for (const other of (0, utility_1.sortedKeys)(relation)) {
        const declared = relation[other];
        const onPath = pathed.some((chain) => chain.some((link) => other === link.entity));
        // An entry that gives nothing for a link that was read declares nothing.
        const kept = null == declared?.kind && null == declared?.via &&
            (onPath || referenced.has(other));
        if (!(0, utility_1.guideActive)(declared) || kept) {
            continue;
        }
        const refused = null == declared?.kind ? 'gives no kind' :
            other === entity ? 'names the entity itself' :
                !entities.has(other) ? 'names no active entity' :
                    onPath ? 'is already read from the paths of ' + entity : null;
        if (null != refused) {
            ctx.warn?.({
                note: 'guide relation `' + other + '` of entity `' + entity + '` ' + refused +
                    ': no link is added',
                entity,
                relation: other,
            });
            continue;
        }
        referenced.set(other, {
            kind: declared.kind,
            ...('string' === typeof declared.via && '' !== declared.via ? { via: declared.via } : {}),
            entity: other,
        });
    }
    return [...pathed, ...[...referenced.keys()].sort(refcount_1.byCodePoint)
            .map((other) => [referenced.get(other)])];
}
function isReference(chain) {
    return 1 === chain.length && REFERENCE_KINDS.includes(chain[0].kind);
}
// The area the guide gives an entity, else the one read from its paths. The
// guide's spellings of each name are kept for an area no path gives.
function guideArea(ctx, entity, inferred, spelled) {
    const given = guideOf(ctx.guide, entity).area;
    if (false === given) {
        return undefined;
    }
    if ('string' !== typeof given) {
        return inferred;
    }
    const name = (0, jostraca_1.snakify)(given);
    if (!AREA_NAME.test(name)) {
        ctx.warn?.({
            note: 'guide area `' + given + '` of entity `' + entity + '` is not a name an area' +
                ' can take: the area read from its paths is kept',
            entity,
            area: given,
        });
        return inferred;
    }
    const first = spelled.get(name);
    if (null == first || (0, refcount_1.byCodePoint)(given, first) < 0) {
        spelled.set(name, given);
    }
    return name;
}
function references(ment, entities) {
    return {
        query: queryReferences(ment, entities),
        body: bodyReferences(ment, entities),
        field: fieldReferences(ment, entities),
    };
}
function activePoints(ment, opname) {
    return (ment.op?.[opname]?.points ?? [])
        .filter((point) => false !== point.a && null == point.q?.$action);
}
// The argument is tested under the definition's spelling: the model name is
// depluralized, and would read a list of ids as one.
function queryReferences(ment, entities) {
    const found = [];
    for (const opname of ['list', 'load']) {
        for (const point of activePoints(ment, opname)) {
            for (const arg of point.g?.query ?? []) {
                const via = arg.or ?? arg.n;
                const entity = true === arg.r && false !== arg.a ? idTarget(via, entities) : undefined;
                if (null != entity) {
                    found.push({ entity, via });
                }
            }
        }
    }
    return found;
}
// Required as the field step settles it for the operation.
function bodyReferences(ment, entities) {
    const found = [];
    for (const opname of ['create', 'update', 'patch']) {
        for (const point of activePoints(ment, opname)) {
            const sent = (Array.isArray(point.bf) ? point.bf : [])
                .concat((point.rb?.fields ?? []).map((field) => (0, utility_1.fieldName)(field.name)));
            for (const via of sent) {
                const field = own(ment.fields, via);
                const entity = true === (field?.op?.[opname]?.req ?? field?.r) ?
                    idTarget(via, entities) : undefined;
                if (null != entity) {
                    found.push({ entity, via });
                }
            }
        }
    }
    return found;
}
function fieldReferences(ment, entities) {
    const found = [];
    for (const via of (0, utility_1.sortedKeys)(ment.fields)) {
        const entity = false !== ment.fields[via]?.a ? idTarget(via, entities) : undefined;
        if (null != entity) {
            found.push({ entity, via });
        }
    }
    return found;
}
// The entity a path literal names the collection of (ADR-001).
function collectionOf(lit) {
    return (0, utility_1.depluralize)((0, jostraca_1.snakify)(lit));
}
// Where a path holds the entity's own collection: the literal before its id,
// else the last literal naming it, else the last literal; -1 for none.
function ownSegmentIndex(segments, entity) {
    const id = segments.findIndex((segment) => 'id' === segment.var);
    for (let i = id - 1; 0 <= i; i--) {
        if (null != segments[i].lit) {
            return i;
        }
    }
    let last = -1;
    for (let i = segments.length - 1; 0 <= i; i--) {
        const lit = segments[i].lit;
        if (null != lit) {
            if (entity === collectionOf(lit)) {
                return i;
            }
            last = -1 === last ? i : last;
        }
    }
    return last;
}
// The links one path gives an entity, root first.
function pathLinks(segments, entity, entities) {
    const links = [];
    const end = ownSegmentIndex(segments, entity);
    for (let i = 0; i < end; i++) {
        const lit = segments[i].lit;
        const other = null == lit ? entity : collectionOf(lit);
        if (other !== entity && entities.has(other)) {
            links.push({ kind: null != segments[i + 1].var ? 'param' : 'segment', entity: other });
        }
    }
    return links;
}
// Shortest first; a chain a later one ends with, or repeats, is dropped.
function combineChains(chains) {
    const sorted = chains.filter((chain) => 0 < chain.length).sort((a, b) => a.length - b.length);
    return sorted.filter((chain, j) => !sorted.slice(j + 1).some((later) => endsWith(later, chain)));
}
function endsWith(chain, end) {
    const from = chain.length - end.length;
    return 0 <= from && end.every((link, i) => link.kind === chain[from + i].kind && link.entity === chain[from + i].entity);
}
function pathChains(entity, entities, paths) {
    return combineChains(paths.map((segments) => pathLinks(segments, entity, entities)));
}
// The entity whose id a parameter or field name holds: the name before a
// closing `_id`, with no role before it and no plural.
function idTarget(name, entities) {
    const snake = (0, jostraca_1.snakify)(name);
    const target = snake.endsWith('_id') ? snake.slice(0, -3) : '';
    return entities.has(target) ? target : undefined;
}
// An entity's chains: those of its paths, then one link for each other entity
// a query argument, body field or record field names, by entity name. An
// entity the paths already relate, either way round, takes no such link.
function entityChains(entity, chains, found) {
    const pathed = chains.get(entity) ?? [];
    const above = new Set(pathed.flat().map((link) => link.entity));
    const below = (other) => (chains.get(other) ?? [])
        .some((chain) => chain.some((link) => entity === link.entity));
    const referenced = new Map();
    for (const kind of REFERENCE_KINDS) {
        for (const ref of found[kind]) {
            if (ref.entity !== entity && !above.has(ref.entity) && !referenced.has(ref.entity) &&
                !below(ref.entity)) {
                referenced.set(ref.entity, { kind, via: ref.via, entity: ref.entity });
            }
        }
    }
    return [...pathed, ...[...referenced.keys()].sort(refcount_1.byCodePoint)
            .map((other) => [referenced.get(other)])];
}
function versionLiteral(lit) {
    return VERSION_LITERAL.test(lit);
}
// The literals most entities' paths open with, one position at a time: a
// literal joins while more than half of the entities hold it there, below
// their own segment and after the run so far.
function leadingRun(paths) {
    const run = [];
    for (;;) {
        const at = run.length;
        const votes = new Map();
        for (const [entity, list] of paths) {
            for (const segments of list) {
                const lit = segments[at]?.lit;
                if (null != lit && at < ownSegmentIndex(segments, entity) &&
                    run.every((part, i) => part === segments[i].lit)) {
                    votes.set(lit, (votes.get(lit) ?? new Set()).add(entity));
                }
            }
        }
        const most = [...votes.keys()]
            .filter((lit) => paths.size < 2 * votes.get(lit).size).sort(refcount_1.byCodePoint);
        if (0 === most.length) {
            return run;
        }
        run.push(most[0]);
    }
}
// The segments of a path that could be its entity's area, outermost first:
// literals after the last one naming an entity and before the entity's own.
function areaCandidates(segments, entity, entities, run) {
    const end = ownSegmentIndex(segments, entity);
    let start = 0;
    for (let i = 0; i < end; i++) {
        const lit = segments[i].lit;
        if (null != lit && entities.has(collectionOf(lit))) {
            start = i + 1;
        }
    }
    return segments.slice(start, Math.max(start, end))
        .map((segment) => segment.lit)
        .filter((lit) => null != lit && !run.includes(lit) &&
        !versionLiteral(lit) && AREA_NAME.test((0, jostraca_1.snakify)(lit)));
}
// A path's candidates, and whether it ends at the entity's own segment.
function areaPath(segments, entity, entities, run) {
    const end = ownSegmentIndex(segments, entity);
    return {
        plain: 0 <= end && segments.slice(end + 1).every((later) => null == later.lit),
        candidates: areaCandidates(segments, entity, entities, run),
    };
}
// The name of the first candidate of the first path that every path holds,
// reading the paths that end at the entity's own segment when there are any.
function entityArea(paths) {
    const plain = paths.filter((path) => path.plain);
    const read = (0 < plain.length ? plain : paths)
        .map((path) => path.candidates.map((lit) => (0, jostraca_1.snakify)(lit)));
    return read[0]?.find((name) => read.every((held) => held.includes(name)));
}
// The areas a definition's paths give: the leading run left out, each
// entity's area, and the first spelling in code point order of every name.
function readAreas(paths) {
    const entities = new Set(paths.keys());
    const run = leadingRun(paths);
    const area = Object.create(null);
    const segment = Object.create(null);
    for (const [entity, list] of paths) {
        const read = list.map((segments) => areaPath(segments, entity, entities, run));
        for (const lit of read.flatMap((path) => path.candidates)) {
            const name = (0, jostraca_1.snakify)(lit);
            if (null == segment[name] || (0, refcount_1.byCodePoint)(lit, segment[name]) < 0) {
                segment[name] = lit;
            }
        }
        const name = entityArea(read);
        if (null != name) {
            area[entity] = name;
        }
    }
    return { run, area, segment };
}
//# sourceMappingURL=relation.js.map