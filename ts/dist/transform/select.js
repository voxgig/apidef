"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.selectTransform = void 0;
exports.sortPoints = sortPoints;
exports.separateSelectors = separateSelectors;
const jostraca_1 = require("jostraca");
const types_1 = require("../types");
const utility_1 = require("../utility");
const body_1 = require("./body");
const entity_1 = require("./entity");
const graphql_1 = require("./graphql");
const file_1 = require("./file");
const link_1 = require("./link");
const parts_1 = require("./parts");
const selectTransform = async function (ctx) {
    const { apimodel, def, guide } = ctx;
    const kit = apimodel.main[types_1.KIT];
    let msg = 'select ';
    (0, jostraca_1.each)(kit.entity, (ment, entname) => {
        (0, file_1.applySession)(guide, ment);
        (0, jostraca_1.each)(ment.op, (mop, opname) => {
            (0, jostraca_1.each)(mop.points, (mpoint) => {
                // GraphQL defs have no `paths`; the lookup is only passed through to
                // an unused parameter, so skip it rather than dereference undefined.
                const pdef = def.paths?.[mpoint.o];
                const carrier = (0, body_1.arrayCarrier)(def, mpoint, (0, body_1.guideMedia)(guide, entname, opname, mpoint).body);
                resolveSelect(guide, ment, mop, mpoint, pdef, carrier);
            });
            if (null != mop.points && 0 < mop.points.length) {
                sortPoints(mop);
                separateSelectors(ctx, ment, mop);
                warnSharedSelectors(ctx, ment, mop);
            }
        });
        resolveCompletions(ctx, ment);
        msg += ment.name + ' ';
    });
    (0, parts_1.applyParts)(ctx);
    return { ok: true, msg };
};
exports.selectTransform = selectTransform;
function resolveSelect(guide, ment, _mop, mpoint, _pdef, carrier) {
    const select = mpoint.q;
    const margs = mpoint.g;
    const argkinds = ['params', 'query', 'header', 'cookie'];
    // `exist` names values that must be PRESENT for this point to be chosen,
    // so an optional argument would make the point unreachable to a caller
    // who omits it. A path parameter fills the route and always counts; a
    // GraphQL root field's arguments are params too, and count only when
    // required.
    const graphql = isGraphql(mpoint);
    argkinds.map((kind) => {
        (0, jostraca_1.each)(margs[kind], (marg) => {
            if (false === marg.a || (!marg.r && (graphql || 'params' !== kind))) {
                return;
            }
            if (!select.exist.includes(marg.n)) {
                select.exist.push(marg.n);
            }
        });
    });
    // The field an array body is sent from, when the body is required.
    if (carrier?.required && !select.exist.includes(carrier.name)) {
        select.exist.push(carrier.name);
    }
    select.exist.sort();
    const gent = guide.entity[ment.name];
    // REST guides key entries by path, GraphQL guides by root field.
    const gpath = gent.path?.[mpoint.o] ?? gent.field?.[mpoint.o];
    if (null == gpath) {
        return;
    }
    const actions = (0, utility_1.activeActions)(gpath.action);
    const actname = Object.keys(actions).sort()[0];
    if (null != actname) {
        select.$action = actname;
        const bn = (0, file_1.pointBinary)(mpoint.m, mpoint.rb, mpoint.rs, actions[actname].binary);
        if (null != bn) {
            mpoint.bn = bn;
        }
    }
    const link = (0, link_1.pointLinks)(gpath, mpoint);
    if (null != link) {
        mpoint.bn = { ...mpoint.bn, link };
    }
}
function sortPoints(mop) {
    // Cache joined exist strings to avoid recomputing on every comparison.
    const existCache = new Map();
    for (const pt of mop.points) {
        existCache.set(pt, pt.q.exist.join('\t'));
    }
    mop.points.sort((a, b) => {
        // longest exist len first
        let order = b.q.exist.length - a.q.exist.length;
        if (0 === order) {
            // A plain point sorts before an action point, keeping the order total.
            const a_action = a.q.$action;
            const b_action = b.q.$action;
            order = null == a_action ? (null == b_action ? 0 : -1) :
                null == b_action ? 1 :
                    a_action < b_action ? -1 : a_action > b_action ? 1 : 0;
            if (0 === order) {
                const a_exist_str = existCache.get(a);
                const b_exist_str = existCache.get(b);
                order = a_exist_str < b_exist_str ? -1 :
                    a_exist_str > b_exist_str ? 1 : 0;
            }
        }
        return order;
    });
}
// The first point whose selector matches is chosen, so of the points that
// share a selector only the first is ever reached.
function sharedSelectors(mop) {
    const groups = new Map();
    for (const mpoint of mop.points) {
        const key = JSON.stringify([mpoint.q.$action ?? null, mpoint.q.exist]);
        groups.set(key, [...(groups.get(key) ?? []), mpoint]);
    }
    return [...groups.values()].filter((group) => 1 < group.length);
}
// The point a call reaches keeps the shared selector, and each other takes an
// action that sets it apart from that one.
function separateSelectors(ctx, ment, mop) {
    const taken = new Set(mop.points.map((mpoint) => mpoint.q.$action));
    const given = new Set();
    const label = (mpoint) => mpoint.m + ' ' + mpoint.o;
    for (const group of sharedSelectors(mop)) {
        const kept = keptPoint(ctx.def, ment, mop, group);
        // The first of equal selectors is the one a call reaches.
        mop.points = [kept, ...mop.points.filter((mpoint) => mpoint !== kept)];
        const { $action, exist } = kept.q;
        const key = (...parts) => JSON.stringify([$action, ...parts]);
        for (const mpoint of group.filter((other) => other !== kept)) {
            const names = ownActions(ment, kept, mpoint);
            // Like the action the group shares, a name also serves its other arguments.
            const action = names.find((name) => !taken.has(name)) ??
                names.find((name) => given.has(key(name)) && !given.has(key(name, exist)));
            if (null == action)
                continue;
            taken.add(action);
            given.add(key(action)).add(key(action, exist));
            mpoint.q.$action = action;
            if (null != mpoint.gq) {
                mpoint.gq.doc = mpoint.gq.doc.replace(/^(\w+) \w+/, '$1 ' + (0, graphql_1.documentName)(ment.name, mop.name, action));
            }
            ctx.log?.info?.({
                point: 'shared-selector-action', entity: ment.name, op: mop.name, action,
                note: `${label(mpoint)} on entity=${ment.name} op=${mop.name} takes the action ${action}:` +
                    ` ${label(kept)} has the same selector and keeps it.`,
            });
        }
    }
    sortPoints(mop);
}
// A field that names the entity, else the first that is not deprecated, where
// a route that answers JSON goes before one that answers a file.
function keptPoint(def, ment, mop, group) {
    const names = (mpoint) => {
        const field = (0, jostraca_1.snakify)(mpoint.o);
        return isGraphql(mpoint) && ('list' === mop.name ?
            field !== ment.name && (0, utility_1.depluralize)(field) === ment.name : field === ment.name);
    };
    const deprecated = (mpoint) => true === (isGraphql(mpoint) ?
        def?.query?.[mpoint.o] ?? def?.mutation?.[mpoint.o] :
        def?.paths?.[mpoint.o]?.[String(mpoint.m).toLowerCase()])?.deprecated;
    const current = group.filter((mpoint) => !deprecated(mpoint));
    const first = current[0] ?? group[0];
    return group.find(names) ?? ('raw' !== first.rs?.kind ? first :
        current.find((mpoint) => 'json' === mpoint.rs?.kind) ?? first);
}
// The actions that would set a point apart, the shortest first: its field less
// the entity's name, else its path's own literals, or the method where the path
// is the same, before the action it has.
function ownActions(ment, kept, mpoint) {
    const field = (0, jostraca_1.snakify)(mpoint.o);
    const literals = (0, entity_1.pathLiterals)(mpoint.o);
    const shared = new Set((0, entity_1.pathLiterals)(kept.o));
    const spelled = (path) => (0, utility_1.selectorPath)(path).replace(/:/g, '/');
    if (isGraphql(mpoint)) {
        return [lessEntity(field, ment.name), field];
    }
    const own = spelled(mpoint.o) !== spelled(kept.o) ?
        [(0, entity_1.literalsAction)(literals.filter((lit) => !shared.has(lit))), (0, entity_1.literalsAction)(literals)] :
        mpoint.m !== kept.m ? [String(mpoint.m).toLowerCase()] : [formatAction(mpoint, kept)];
    return own.filter((name) => '' !== name)
        .map((name) => null == mpoint.q.$action ? name : name + '_' + mpoint.q.$action);
}
// The format a route's path names beside the other's, else that of the file it
// answers.
function formatAction(mpoint, kept) {
    const shared = (0, utility_1.pathFormats)(kept.o);
    const own = (0, entity_1.literalsAction)((0, utility_1.pathFormats)(mpoint.o).filter((format) => !shared.includes(format)));
    return '' !== own || 'raw' !== mpoint.rs?.kind || 'raw' === kept.rs?.kind ? own :
        (0, entity_1.literalsAction)([String(mpoint.rs.media ?? '').replace(/^[^/]*\//, '').replace(/[;+].*$/, '')]);
}
function lessEntity(field, entity) {
    const words = field.split('_');
    const size = entity.split('_').length;
    const names = (run) => run.length < words.length && (0, utility_1.depluralize)(run.join('_')) === entity;
    return (names(words.slice(0, size)) ? words.slice(size) :
        names(words.slice(-size)) ? words.slice(0, -size) : words).join('_');
}
function isGraphql(mpoint) {
    return 'graphql' === mpoint.k;
}
function warnSharedSelectors(ctx, ment, mop) {
    for (const group of sharedSelectors(mop)) {
        const points = group.map((mpoint) => mpoint.m + ' ' + mpoint.o);
        const { exist, $action } = group[0].q;
        ctx.warn?.({
            note: `Points ${points.slice(0, -1).join(', ')} and ${points[points.length - 1]}` +
                ` on entity=${ment.name} op=${mop.name} have the same selector` +
                ` (exist: ${exist.join(',') || 'none'}` +
                (null == $action ? '' : `; $action: ${$action}`) +
                `), so only ${points[0]} is ever chosen.` +
                ' An action or another entity in guide.aontu tells them apart.',
            entity: ment.name,
            op: mop.name,
            points,
        });
    }
}
// The operation a link's guide entry says completes an upload, and its
// arguments, under the model's names.
function resolveCompletions(ctx, ment) {
    const entities = ctx.apimodel.main[types_1.KIT].entity;
    (0, jostraca_1.each)(ment.op, (mop) => {
        (0, jostraca_1.each)(mop.points, (mpoint) => {
            for (const link of mpoint.bn?.link ?? []) {
                const { url, complete } = link;
                if (null == complete)
                    continue;
                const { op, action, points } = (0, parts_1.modelPoints)(ctx.guide, entities, ment.name, complete, true);
                const warn = (text) => ctx.warn?.({
                    note: `Link ${url} of ${mpoint.m} ${mpoint.o} on entity=${ment.name} op=${mop.name}` +
                        ` is completed by op=${complete.op}` +
                        (null == complete.action ? '' : ` $action=${complete.action}`) + ', which ' + text,
                    entity: ment.name,
                    op: mop.name,
                    link: url,
                });
                if (0 === points.length) {
                    warn('the entity does not have, so nothing tells the API that the file has arrived.' +
                        ' Name another in guide.aontu.');
                    continue;
                }
                const { fields, unknown } = (0, parts_1.modelFields)(points, complete.fields);
                link.complete = {
                    ...complete, op, ...(null == action ? {} : { action }), ...(null == complete.fields ? {} : { fields }),
                };
                for (const name of unknown) {
                    warn(`has no argument or body field for \`${name}\`. Name another in guide.aontu.`);
                }
            }
        });
    });
}
//# sourceMappingURL=select.js.map