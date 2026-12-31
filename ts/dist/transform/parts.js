"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyParts = applyParts;
exports.modelFields = modelFields;
exports.partsErrors = partsErrors;
exports.withoutParts = withoutParts;
const utility_1 = require("../utility");
const heuristic01_1 = require("../guide/heuristic01");
const args_1 = require("./args");
const body_1 = require("./body");
const field_1 = require("./field");
const link_1 = require("./link");
const types_1 = require("../types");
const DIALECT = 'parts';
const SESSION_OPS = ['part', 'complete', 'abort', 'held'];
const COMPUTED = ['number', 'range', 'offset', 'size', 'md5', 'sha1', 'sha256', 'sha512'];
const COMPUTED_RE = /\{(?:number|range|offset|size|(?:md5|sha1|sha256|sha512)(?::hex)?)\}/g;
const OPENING_WORDS = ['create', 'start', 'init', 'initiate', 'begin', 'open'];
// Literals that a part's own variable follows.
const PART_LITERALS = ['parts', 'part', 'chunks', 'chunk', 'blocks', 'block', 'segments', 'segment'];
// Headers that HTTP itself, or the credential, gives a value.
const OWN_HEADERS = ['accept', 'contenttype', 'authorization'];
function textOf(value) {
    return 'string' === typeof value && '' !== value ? value : undefined;
}
function partsSession(gent) {
    const session = gent?.session;
    return DIALECT === session?.dialect && (0, utility_1.guideActive)(session) && (0, utility_1.guideActive)(gent) ? session : undefined;
}
function sessionOp(session, key) {
    const sop = session[key];
    return null != sop && 'object' === typeof sop && (0, utility_1.guideActive)(sop) ? sop : undefined;
}
// The values one operation is given, each under the words that name it.
function sessionValues(sop) {
    const listed = [['', sop.fields], ['item ', sop.item]];
    return listed.flatMap(([at, held]) => null != held && 'object' === typeof held ?
        (0, utility_1.sortedKeys)(held).map((name) => [at + '`' + name + '`', held[name]]) : [[at.trim(), held]])
        .filter((one) => null != textOf(one[1]));
}
// What is wrong with each session in parts that is on, as the guide leaves it.
function partsErrors(guide) {
    const errs = [];
    for (const ename of (0, utility_1.sortedKeys)(guide?.entity ?? {})) {
        const session = partsSession(guide.entity[ename]);
        if (null == session) {
            continue;
        }
        const where = `session of ${ename}: `;
        if (null == sessionOp(session, 'part')) {
            errs.push(where + 'no part, so nothing says which operation takes a part of the file');
        }
        for (const key of SESSION_OPS) {
            const sop = sessionOp(session, key);
            if (null == sop) {
                continue;
            }
            if (null == textOf(sop.op)) {
                errs.push(where + key + ' has no op, so nothing says which operation it is');
            }
            for (const [name, value] of sessionValues(sop)) {
                if (/[{}]/.test(value.replace(COMPUTED_RE, ''))) {
                    errs.push(where + `${key} gives ${name} the value \`${value}\`, and what stands in braces` +
                        ` is one of ${COMPUTED.join(', ')}`);
                }
            }
            if (null != itemOf(sop.item) && null == textOf(sop.list)) {
                errs.push(where + key + ' has an item and no list, so nothing says which field lists the parts');
            }
            if ('number' === typeof sop.first && !(Number.isSafeInteger(sop.first) && 0 <= sop.first)) {
                errs.push(where + `${key} has first ${sop.first}, which is neither 0 nor a positive whole number`);
            }
        }
    }
    return errs;
}
// One whose keys are all refused is no item.
function itemOf(item) {
    if (null == item || 'object' !== typeof item) {
        return textOf(item);
    }
    const kept = (0, utility_1.sortedKeys)(item).filter((name) => null != textOf(item[name]));
    return 0 === kept.length ? undefined : Object.fromEntries(kept.map((name) => [name, item[name]]));
}
// A path as its segments, a custom method after a variable on its own.
function segmentsOf(path) {
    return (0, utility_1.guideParts)(path).flatMap((part) => part.match(/^(\{[^}]+\})(:.+)$/)?.slice(1) ?? [part]);
}
function sameSegment(a, b) {
    return a === b || ((0, utility_1.isParam)(a) && (0, utility_1.isParam)(b));
}
function beneath(path, item) {
    return item.length <= path.length && item.every((segment, i) => sameSegment(segment, path[i]));
}
function samePath(a, b) {
    return a.length === b.length && beneath(a, b);
}
// Where an entity's records are: a plain path that ends in the record's key,
// or the path of an action, cut after it.
function itemPaths(gent) {
    const out = [];
    for (const path of (0, utility_1.sortedKeys)(gent?.path ?? {}).filter((one) => (0, utility_1.guideActive)(gent.path[one]))) {
        const segments = segmentsOf(path);
        const vars = segments.map((segment, i) => (0, utility_1.isParam)(segment) ? i : -1).filter((i) => 0 <= i);
        const key = vars.find((i) => 'id' === (0, utility_1.paramName)((0, utility_1.paramOf)(segments[i]), gent.path[path].rename?.param)) ??
            vars[vars.length - 1];
        const plain = 0 === Object.keys((0, utility_1.activeActions)(gent.path[path].action)).length;
        if (null == key || (plain && key !== segments.length - 1) ||
            (vars[0] < key && PART_LITERALS.includes((0, link_1.flat)(segments[key - 1])))) {
            continue;
        }
        const item = segments.slice(0, key + 1);
        if (!out.some((other) => samePath(other, item))) {
            out.push(item);
        }
    }
    return out;
}
function deepest(items, path) {
    return items.filter((item) => beneath(path, item)).sort((a, b) => b.length - a.length)[0];
}
function routesOf(gent, entity) {
    const paths = gent?.path ?? {};
    return (0, utility_1.sortedKeys)(paths).filter((path) => (0, utility_1.guideActive)(paths[path])).flatMap((path) => {
        const gpath = paths[path];
        const action = Object.keys((0, utility_1.activeActions)(gpath?.action)).sort()[0];
        return (0, utility_1.sortedKeys)(gpath?.op ?? {}).filter((key) => (0, utility_1.guideActive)(gpath.op[key])).map((key) => ({
            entity, path, method: String(gpath.op[key]?.method ?? '').toUpperCase(),
            op: (0, utility_1.guideOpName)(key, gpath.op[key]), ...(null == action ? {} : { action }),
            gpath, gop: gpath.op[key],
        }));
    });
}
function pathArgs(route, params) {
    const names = [...route.path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
    return names.map((name) => {
        const param = params.find((one) => 'path' === one.in && name === one.name);
        return {
            name, as: (0, utility_1.paramName)(name, route.gpath?.rename?.param), at: 'path', required: true, bytes: false,
            schema: (0, args_1.paramSchema)(param), param,
        };
    });
}
// The body fields a caller names. The request transform decides which object
// has them, and which field an array body is sent from.
function bodyArgs(def, route) {
    const { method, path } = route;
    const media = textOf(route.gop?.body?.media);
    const body = (0, body_1.requestBody)(def, method, path, media);
    if ('raw' === body?.kind) {
        return [];
    }
    const json = null == body || 'json' === body.kind;
    const list = (0, body_1.arrayRequestSchema)(def, method, path, media);
    const req = route.req ?? route.gop?.transform?.req ?? (null != list ?
        '`reqdata.' + (0, heuristic01_1.arrayBodyField)(list, route.entity) + '`' :
        (0, utility_1.bodyRequestTransform)((0, body_1.requestSchema)(def, method, path, media), [route.entity]));
    const mpoint = { m: method, o: path, t: { req } };
    const carrier = (0, body_1.arrayCarrier)(def, mpoint, media);
    const args = (0, field_1.composedFields)((0, body_1.requestFieldSchema)(def, mpoint, media))
        .filter((field) => true !== field.readOnly)
        .map((field) => ({
        name: field.key$, as: json ? (0, utility_1.fieldName)(field.key$) : field.key$, at: 'body',
        required: true === field.required,
        bytes: !json && (0, body_1.binarySchema)(true === (0, utility_1.propIsList)(field) ? field.items : field), schema: field,
    }));
    return null == carrier ? args : [...args, {
            name: carrier.name, as: carrier.name, at: 'body', required: carrier.required, bytes: false, schema: list,
        }];
}
function routeArgs(def, route) {
    const pathdef = def?.paths?.[route.path];
    const params = (0, utility_1.routeParams)(pathdef, pathdef?.[route.method.toLowerCase()])
        .filter((param) => 'string' === typeof param?.name);
    const named = params.filter((param) => ['query', 'header', 'cookie'].includes(param.in))
        .map((param) => ({
        name: param.name, as: (0, utility_1.renameTarget)(param.name, route.gpath?.rename?.[param.in]) ?? param.name,
        at: param.in, required: true === param.required, bytes: false, schema: (0, args_1.paramSchema)(param), param,
    }));
    return [...pathArgs(route, params), ...named, ...bodyArgs(def, route)];
}
// A request that is bytes, or says which of a file's bytes it holds.
function takesBytes(def, route) {
    const body = (0, body_1.requestBody)(def, route.method, route.path, textOf(route.gop?.body?.media));
    return true === body?.binary || (body?.fields ?? []).some((field) => true === field.binary) ||
        routeArgs(def, route).some((arg) => 'header' === arg.at && 'contentrange' === (0, link_1.flat)(arg.name));
}
function propNamed(props, name) {
    return (0, utility_1.sortedKeys)(props).find((key) => (0, link_1.flat)(name) === (0, link_1.flat)(key) && !key.includes('.'));
}
// The object of an answer that is the session's record: the whole of it where
// that has the session's key, else the one it holds that does.
function answeredRecord(def, route, keys) {
    const held = null == route ? [] :
        (0, link_1.heldObjects)(def, route.method, route.path, route.gop?.transform?.res);
    const having = (among, names) => among.find((one) => names.some((name) => null != propNamed(one.props, name)));
    const record = having(held.slice(0, 1), [...keys, 'id']) ?? having(held, keys) ??
        having(held, ['id']) ?? held[0];
    return null == record ? [] : [record];
}
function requiredArgs(def, route) {
    return routeArgs(def, route).filter((arg) => arg.required);
}
// What surrounds the session whose operations are on these routes, the ones
// that say best where it is first.
function around(def, gent, ename, taken) {
    const items = itemPaths(gent);
    const item = taken.map((route) => deepest(items, segmentsOf(route.path)))
        .find((found) => null != found) ?? [];
    const above = (route) => 1 < item.length && samePath(segmentsOf(route.path), item.slice(0, -1));
    const routes = routesOf(gent, ename);
    const creates = routes.filter((route) => 'create' === route.op && !takesBytes(def, route) &&
        !taken.some((one) => null != one.action && route.path === one.path && route.method === one.method));
    const plain = creates.filter((route) => null == route.action &&
        !items.some((one) => samePath(one, segmentsOf(route.path))));
    const opening = plain.find(above) ?? plain[0] ??
        creates.find((route) => OPENING_WORDS.includes((0, link_1.wordsOf)(route.action ?? '')[0])) ?? creates.find(above);
    const loads = routes.filter((route) => 'load' === route.op && null == route.action);
    const load = loads.find((route) => samePath(segmentsOf(route.path), item)) ?? loads[0];
    const keys = 0 < item.length ? [(0, utility_1.paramOf)(item[item.length - 1])] :
        taken.flatMap((route) => requiredArgs(def, route).map((arg) => arg.name));
    return {
        item,
        records: [opening, load].flatMap((route) => answeredRecord(def, route, keys)),
        opens: new Set((null == opening ? [] : requiredArgs(def, opening)).map((arg) => (0, link_1.flat)(arg.name))),
    };
}
// The path of the first of these properties in what opening the session answers,
// then in what loading it does.
function recordPath(places, ...names) {
    return places.records.flatMap(({ at, props }) => names.map((name) => propNamed(props, name))
        .filter((key) => null != key).map((key) => at + key))[0];
}
// Whether a path argument is the session's key, or one of the others that lead to it.
function placeOf(arg, route, places) {
    if ('path' !== arg.at) {
        return undefined;
    }
    const path = segmentsOf(route.path);
    const vars = places.item.map((segment, i) => (0, utility_1.isParam)(segment) ? i : -1).filter((i) => 0 <= i);
    const at = vars.find((i) => beneath(path, places.item) ? arg.name === (0, utility_1.paramOf)(path[i]) :
        (0, link_1.flat)(arg.name) === (0, link_1.flat)((0, utility_1.paramOf)(places.item[i])));
    return null == at ? undefined : at === vars[vars.length - 1] ? 'key' : 'shared';
}
// The path of the session's key for an operation of its own entity. The entity
// knows a key that its record has under the argument's name in the model.
function ownKeyPath(arg, places) {
    for (const { at, props } of places.records) {
        if ('' === at && null != props[arg.as]) {
            return undefined;
        }
        const key = propNamed(props, arg.name) ?? propNamed(props, arg.as);
        if (null != key) {
            return at + key;
        }
    }
    return undefined;
}
// An argument that no value of the session's is for.
function needless(arg, route, places, own) {
    const place = placeOf(arg, route, places);
    return arg.bytes || 'shared' === place || ('key' === place && own && null == ownKeyPath(arg, places)) ||
        ('key' !== place && places.opens.has((0, link_1.flat)(arg.name))) ||
        ('header' === arg.at && OWN_HEADERS.includes((0, link_1.flat)(arg.name)));
}
function pointArgs(mpoint) {
    return ['params', 'query', 'header', 'cookie'].flatMap((kind) => mpoint.g?.[kind] ?? []);
}
function pointFields(mpoint) {
    return [...(Array.isArray(mpoint.bf) ? mpoint.bf : []), ...(mpoint.rb?.fields ?? []).map((field) => field.name)];
}
// The model's name for a body field, by the definition's spelling or by its own.
function modelField(points, name) {
    const fields = points.flatMap(pointFields);
    return fields.find((field) => name === field) ?? fields.find((field) => (0, utility_1.fieldName)(name) === field);
}
// The same for an argument, or else a body field, and whether the definition
// spells it so.
function modelName(points, name) {
    const args = points.flatMap(pointArgs);
    const spelled = (marg) => String(marg.or ?? marg.n);
    const exact = args.find((marg) => name === spelled(marg));
    const arg = exact ?? args.find((marg) => 'header' === marg.k && name.toLowerCase() === spelled(marg).toLowerCase()) ??
        args.find((marg) => name === marg.n);
    const found = arg?.n ?? modelField(points, name);
    return null == found ? undefined : { name: found, wire: null == arg ? name !== found : arg === exact };
}
// Each value under the model's name for its argument, and the names that match
// none. The heuristic spells a name as the definition does, so of two for one
// argument the other is the author's.
function modelFields(points, fields) {
    const named = (0, utility_1.sortedKeys)(fields ?? {}).map((key) => ({ key, value: fields[key], found: modelName(points, key) }))
        .sort((a, b) => Number(true === b.found?.wire) - Number(true === a.found?.wire));
    const given = new Map(named.map(({ key, value, found }) => [found?.name ?? key, value]));
    return {
        fields: Object.fromEntries([...given].filter(([, value]) => 'string' === typeof value)),
        unknown: named.filter(({ value, found }) => null == found && 'string' === typeof value).map(({ key }) => key),
    };
}
// The points of a guide operation, and the operation that has them in the
// model: update takes in a patch that is alone, and a create of actions only.
function modelPoints(guide, entities, ename, op, action) {
    const taking = (opname) => (entities[ename]?.op?.[opname]?.points ?? [])
        .filter((mpoint) => action === mpoint.q?.$action);
    const own = taking(op);
    const moved = 0 < own.length || !['create', 'patch'].includes(op) ? [] :
        taking('update').filter((mpoint) => (0, utility_1.opsNamed)(guide?.entity?.[ename]?.path?.[mpoint.o], op).some((gop) => String(gop?.method).toUpperCase() === String(mpoint.m).toUpperCase()));
    return 0 < moved.length ? { op: 'update', points: moved } : { op, points: own };
}
function pointRoute(guide, ename, mpoint) {
    const gpath = guide?.entity?.[ename]?.path?.[mpoint.o];
    const method = String(mpoint.m).toUpperCase();
    const gop = (0, utility_1.sortedKeys)(gpath?.op ?? {}).map((key) => gpath.op[key]).find((one) => (0, utility_1.guideActive)(one) && method === String(one?.method).toUpperCase());
    return {
        entity: ename, path: mpoint.o, method, op: '', gpath, gop, req: mpoint.t?.req,
        ...(null == mpoint.q?.$action ? {} : { action: mpoint.q.$action }),
    };
}
// The session of each entity that takes a file in parts. It names operations of
// other entities, so every entity's points are final by now.
function applyParts(ctx) {
    const { guide } = ctx;
    const entities = ctx.apimodel.main[types_1.KIT].entity;
    for (const ename of (0, utility_1.sortedKeys)(entities)) {
        const gsession = partsSession(guide?.entity?.[ename]);
        if (null == gsession) {
            continue;
        }
        const ops = SESSION_OPS.flatMap((key) => {
            const gsop = sessionOp(gsession, key);
            if (null == gsop) {
                return [];
            }
            const entity = textOf(gsop.entity) ?? ename;
            const action = textOf(gsop.action);
            return [{ key, gsop, entity, action, ...modelPoints(guide, entities, entity, gsop.op, action) }];
        });
        const session = { dialect: DIALECT };
        for (const one of ops) {
            session[one.key] = modelSessionOp(ctx, ename, one);
        }
        const size = Object.fromEntries(['part', 'total', 'min', 'max', 'multiple', 'count']
            .map((key) => [key, gsession.size?.[key]])
            .filter(([, value]) => 'number' === typeof value || null != textOf(value)));
        if (0 < Object.keys(size).length) {
            session.size = size;
        }
        const slot = gsession.slot;
        if ('string' === typeof slot?.entity && 'string' === typeof slot?.action) {
            session.slot = { entity: slot.entity, action: slot.action };
        }
        entities[ename].session = session;
        warnUnmet(ctx, ename, ops, session);
    }
}
function modelSessionOp(ctx, ename, one) {
    const { key, gsop, entity, op, action, points } = one;
    const named = modelFields(points, gsop.fields);
    const { first, list, item } = gsop;
    const listed = 'complete' === key ? textOf(list) : undefined;
    const listName = null == listed ? undefined : modelField(points, listed);
    const held = null == listed ? undefined : itemOf(item);
    const note = (text) => ctx.warn?.({ note: `Session in parts on entity=${ename}: ${key} ${text}`, entity: ename, op });
    const routes = points.map((mpoint) => `${mpoint.m} ${mpoint.o}`).join(' or ');
    if (0 === points.length) {
        note(`is op=${op}` + (null == action ? '' : ` $action=${action}`) + ` on entity=${entity}, which the` +
            ' model does not have. Name another in guide.aontu.');
    }
    else {
        for (const name of named.unknown) {
            note(`gives \`${name}\` a value, which ${routes} has no argument or body field for.`);
        }
        if (null != listed && null == listName) {
            note(`lists the parts in \`${listed}\`, which ${routes} has no body field for.`);
        }
    }
    return {
        ...(entity === ename ? {} : { entity }),
        op,
        ...(null == action ? {} : { action }),
        ...('part' === key && 'number' === typeof first && 1 !== first ? { first } : {}),
        ...(0 === Object.keys(named.fields).length ? {} : { fields: named.fields }),
        ...(null == listed ? {} : { list: listName ?? listed }),
        ...(null == held ? {} : { item: held }),
    };
}
// A required argument that neither the session nor the caller gives a value. Of
// several points, a call reaches the one it has the arguments of.
function warnUnmet(ctx, ename, ops, session) {
    const { def, guide } = ctx;
    const routes = ops.map((one) => one.points.map((mpoint) => pointRoute(guide, one.entity, mpoint)));
    const places = around(def, guide.entity[ename], ename, ['complete', 'part', 'abort', 'held']
        .flatMap((key) => routes[ops.findIndex((one) => key === one.key)] ?? []));
    ops.forEach(({ key, entity, op, points }, i) => {
        const given = [...Object.keys(session[key].fields ?? {}), session[key].list];
        const lacking = points.map((mpoint, j) => {
            const known = [...pointArgs(mpoint).map((marg) => marg.n), ...pointFields(mpoint)];
            return {
                mpoint, names: routeArgs(def, routes[i][j]).filter((arg) => arg.required && known.includes(arg.as) &&
                    !given.includes(arg.as) && !needless(arg, routes[i][j], places, ename === entity)).map((arg) => arg.as),
            };
        }).sort((a, b) => a.names.length - b.names.length)[0];
        if (null != lacking && 0 < lacking.names.length) {
            ctx.warn?.({
                note: `Session in parts on entity=${ename}: ${key} gives no value to ` +
                    lacking.names.map((name) => '`' + name + '`').join(', ') +
                    `, which ${lacking.mpoint.m} ${lacking.mpoint.o} requires. Give it one in guide.aontu.`,
                entity: ename,
                op,
            });
        }
    });
}
// The entity without the points that take a part of a file: they send a slice
// of it, at the word of a session.
function withoutParts(entities, ment) {
    const taking = Object.values(entities).filter((one) => DIALECT === one?.session?.dialect)
        .flatMap((one) => ment.name === (one.session.part?.entity ?? one.name) ? [one.session.part] : []);
    const op = { ...ment.op };
    for (const part of taking) {
        const points = op[part.op]?.points ?? [];
        const named = points.filter((mpoint) => part.action === mpoint.q?.$action);
        const moving = named.filter((mpoint) => true === mpoint.rb?.binary ||
            (mpoint.rb?.fields ?? []).some((field) => true === field.binary) ||
            (mpoint.bn?.link ?? []).some((link) => 'write' === link.dir));
        const kept = points.filter((mpoint) => !(0 < moving.length ? moving : named).includes(mpoint));
        op[part.op] = 0 === kept.length ? undefined : { ...op[part.op], points: kept };
    }
    return 0 === taking.length ? ment : { ...ment, op };
}
//# sourceMappingURL=parts.js.map