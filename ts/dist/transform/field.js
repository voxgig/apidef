"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fieldTransform = void 0;
exports.answersOnlyAccepted = answersOnlyAccepted;
exports.bodyKeys = bodyKeys;
exports.bodyRequires = bodyRequires;
exports.composedFields = composedFields;
exports.findExampleObject = findExampleObject;
exports.inferFieldsFromExamples = inferFieldsFromExamples;
exports.inferTypeFromValue = inferTypeFromValue;
exports.routeFieldNames = routeFieldNames;
exports.recordBranches = recordBranches;
exports.singleIdentity = singleIdentity;
exports.throughNull = throughNull;
exports.transformPlace = transformPlace;
const jostraca_1 = require("jostraca");
const utility_1 = require("../utility");
const decycle_1 = require("../decycle");
const body_1 = require("./body");
const graphql_1 = require("./graphql");
const types_1 = require("../types");
const fieldTransform = async function (ctx) {
    const { apimodel, def, guide, model } = ctx;
    const kit = apimodel.main[types_1.KIT];
    let msg = 'field ';
    const opFieldPrecedence = ['load', 'create', 'update', 'patch', 'list'];
    (0, jostraca_1.each)(kit.entity, (ment, entname) => {
        const fields = ment.fields;
        const wires = Object.create(null);
        const said = [];
        const copies = [];
        for (let opname of opFieldPrecedence) {
            const mop = ment.op[opname];
            if (mop) {
                const mpoints = mop.points;
                for (let mpoint of mpoints) {
                    const media = (0, body_1.guideMedia)(guide, entname, opname, mpoint).body;
                    const found = pointFields(ment, mop, mpoint, def, media);
                    if (null != found.copy) {
                        copies.push(found.copy);
                    }
                    const answered = new Set();
                    for (const fielddef of found.defs) {
                        const opfield = modelField(fielddef);
                        (wires[opfield.n] = wires[opfield.n] ?? new Set()).add(String(fielddef.key$));
                        addField(fields, opfield);
                        said.push(declaration(mop, opfield, fielddef));
                        if (true !== fielddef.sent$) {
                            answered.add(opfield.n);
                        }
                    }
                    if (0 < answered.size) {
                        ;
                        mpoint.answer$ = answered;
                    }
                }
            }
        }
        // A remove's response is no record, so its carrier is all it adds.
        for (const mpoint of ment.op.remove?.points ?? []) {
            const carrier = carrierOf(mpoint, def, (0, body_1.guideMedia)(guide, entname, 'remove', mpoint).body);
            if (null != carrier) {
                const fielddef = carrierDef(carrier);
                const opfield = modelField(fielddef);
                addField(fields, opfield);
                said.push(declaration(ment.op.remove, opfield, fielddef));
            }
        }
        settleRequired(fields, said, copies);
        for (const opname of Object.keys(ment.op)) {
            for (const mpoint of ment.op[opname]?.points ?? []) {
                const br = bodyRequires(def, mpoint, (0, body_1.guideMedia)(guide, entname, opname, mpoint).body);
                if (null != br) {
                    mpoint.br = br;
                }
            }
        }
        for (const opname of ['update', 'patch']) {
            for (const mpoint of ment.op[opname]?.points ?? []) {
                ;
                mpoint.text$ = freeTexts(def, mpoint, (0, body_1.guideMedia)(guide, entname, opname, mpoint).body);
            }
        }
        const gent = guide?.entity?.[ment.name];
        const composite = compositeId(ment, gent, def);
        const idField = fields.id;
        if (null != composite.parts && null != idField && !scalarStringField(idField)) {
            const idf = idField;
            const apiname = String(model?.name || 'api');
            const keep = apiname + '_id';
            if (!Object.prototype.hasOwnProperty.call(fields, keep)) {
                // A DEEP COPY, because the move is followed by deletions on the
                // original. A spread shares the `op` object, so clearing the stale
                // per-op `type` off `id` cleared it off the preserved field too —
                // the preservation preserved nothing for exactly the key it was
                // added to keep.
                fields[keep] = JSON.parse(JSON.stringify({ ...idf, n: keep }));
                const alias = (ment.alias = ment.alias || {});
                alias.field = alias.field || {};
                alias.field[keep] = 'id';
            }
            idf.t = '`$STRING`';
            // The facts that described the moved type go with it: `fo: int64`
            // beside a string, or a per-op `type` override still saying integer,
            // is a model contradicting itself — and the op override is what a
            // generator reads for that op.
            delete idf.fo;
            for (const opname of Object.keys(idf.op || {})) {
                delete idf.op[opname].type;
            }
        }
        if (null != composite.parts && null == idField) {
            // The FIELD as well as the descriptor, for the reason the branch below
            // documents: a model that declares the descriptor without the field
            // makes the generated type disagree with the generated test.
            fields.id = syntheticIdField();
        }
        const singleKey = composite.single;
        delete composite.single;
        const single = null == composite.parts ? singleIdentity(ment, gent?.id, def, wires) : {};
        const keyed = null != single.field;
        // `_id` keeps the underscore a field name drops, unless a property shares it.
        const keywire = single.field;
        const keyname = keyed ? (0, utility_1.fieldName)(keywire) : undefined;
        if (null != keyname && keyname !== keywire && null != fields[keyname] &&
            [...(wires[keyname] ?? [])].every((w) => w === keywire)) {
            fields[keywire] = { ...fields[keyname], n: keywire };
            delete fields[keyname];
        }
        if (null == idField && null != singleKey && null == composite.parts && !keyed) {
            // The guide disabled composite; the terminal parameter is the key, and
            // the entity needs the field to carry it for the same reason the
            // composite branch above does.
            fields.id = syntheticIdField();
        }
        if (idField || null != composite.parts || null != singleKey || keyed) {
            ment.id = { name: 'id', field: 'id', ...composite, ...single };
        }
        else if (addressedById(ment)) {
            fields.id = syntheticIdField();
            ment.id = { name: 'id', field: 'id', ...composite, ...single };
        }
        ment.fields = Object.fromEntries(Object.keys(fields).sort().map(n => {
            const field = fields[n];
            field.h = (0, utility_1.humanTitle)(field.n);
            return [n, field];
        }));
        msg += ment.name + ' ';
    });
    return { ok: true, msg };
};
exports.fieldTransform = fieldTransform;
function syntheticIdField() {
    return {
        n: 'id',
        h: (0, utility_1.humanTitle)('id'),
        t: '`$STRING`',
        r: false,
        syn: true,
    };
}
const ID_SEP = '/';
// Subfields that conventionally carry the identifying value of a nested
// object, in preference order. github's repo `owner` is a user object whose
// identifier is `login`; other specs use `name`, `slug` or `key`. `id` is
// last: it is the most common name and the least likely to be the value a
// PATH parameter takes (a path that wanted an id would say so).
const NESTED_ID_KEYS = ['login', 'slug', 'name', 'key', 'id'];
// The ops that address ONE record, most authoritative first. Only a
// tie-break: identityParams compares candidates from all of them.
const ID_OPS = ['load', 'update', 'patch', 'remove'];
function trailingVars(point) {
    const segs = (point?.s || []).filter((s) => null != s);
    const run = [];
    for (let i = segs.length - 1; 0 <= i; i--) {
        if (null == segs[i].var) {
            break;
        }
        run.unshift(String(segs[i].var));
    }
    return run;
}
function identityParams(ment) {
    const cands = [];
    for (let o = 0; o < ID_OPS.length; o++) {
        const mop = ment.op?.[ID_OPS[o]];
        if (null == mop) {
            continue;
        }
        // Action points are verbs dispatched by `$action`, not addresses.
        for (const pt of (mop.points || [])) {
            if (null != pt?.q?.['$action']) {
                continue;
            }
            const run = trailingVars(pt);
            if (0 === run.length) {
                continue;
            }
            cands.push({
                run,
                // Segments BEFORE the run: how much parent scope the route needs.
                scope: ((pt.s || []).length - run.length),
                own: 'id' === run[run.length - 1] ||
                    ment.name + '_id' === run[run.length - 1],
                order: o,
            });
        }
    }
    const best = cands.reduce((b, c) => {
        if (null == b) {
            return c;
        }
        if (c.scope !== b.scope) {
            return c.scope < b.scope ? c : b;
        }
        if (c.own !== b.own) {
            return c.own ? c : b;
        }
        if (c.run.length !== b.run.length) {
            return b.run.length < c.run.length ? c : b;
        }
        return c.order < b.order ? c : b;
    }, null);
    return null == best ? [] : best.run;
}
function responseCandidates(ment, def) {
    return answeredProps(ment, def, ['load', 'list', 'update', 'create'], () => true, true);
}
// The records the routes addressing one record by `id` answer with, through
// their envelopes, else every record the entity answers with.
function itemRecords(ment, def) {
    const keyed = (pt) => 'id' === trailingVars(pt).slice(-1)[0];
    for (const opnames of [['load'], ['update', 'patch']]) {
        const records = answeredProps(ment, def, opnames, keyed, false);
        if (0 < records.length) {
            return records;
        }
    }
    return responseCandidates(ment, def);
}
// What the ops' points answer with; `whole` keeps an envelope beside its item.
function answeredProps(ment, def, opnames, keep, whole) {
    const out = [];
    const seen = new Set();
    // Every property map this schema describes, expanding allOf.
    const propsOf = (schema) => {
        const node = resolveRef(schema, def);
        if (null == node || seen.has(node)) {
            return [];
        }
        seen.add(node);
        if (Array.isArray(node.allOf)) {
            return node.allOf.flatMap((member) => propsOf(member));
        }
        if (null != node.properties) {
            return [node.properties];
        }
        // A bare array response: the record is the item.
        const items = resolveRef(node.items, def);
        if (null != items) {
            return propsOf(items);
        }
        // An optional record, or one of several.
        return (recordBranches(node) ?? [nullableBranch(node)])
            .flatMap((branch) => propsOf(branch));
    };
    const add = (schema, opname) => {
        for (const props of propsOf(schema)) {
            // One level in, but ONLY through the envelope property.
            const envelope = (0, utility_1.envelopeProp)(props, opname);
            const inner = null == envelope ? null : resolveRef(props[envelope], def);
            if (whole || null == inner) {
                out.push(props);
            }
            if (null != inner) {
                out.push(...propsOf(inner));
            }
        }
    };
    for (const opname of opnames) {
        const mop = ment.op?.[opname];
        for (const mpoint of (mop?.points || [])) {
            // An action point's response is not the entity.
            if (null != mpoint?.q?.['$action'] || !keep(mpoint)) {
                continue;
            }
            const path = (def?.paths || {})[mpoint?.o];
            const method = String(mpoint?.m || '').toLowerCase();
            const responses = path?.[method]?.responses || {};
            for (const code of Object.keys(responses)) {
                if (!/^2/.test(code)) {
                    continue;
                }
                const resdef = responses[code] || {};
                const content = resdef.content || {};
                const ctypes = Object.keys(content);
                // Prefer JSON; fall back to whatever single type is offered.
                const json = ctypes.find((c) => c.includes('json'));
                if (null != json) {
                    add(content[json]?.schema, opname);
                }
                else {
                    for (const ctype of ctypes) {
                        add(content[ctype]?.schema, opname);
                    }
                }
                add(resdef.schema, opname);
            }
        }
    }
    return out;
}
function namesEntity(schema, ment, def) {
    const xref = schema?.['x-ref'];
    if ('string' !== typeof xref) {
        return false;
    }
    const cmp = (0, utility_1.canonizeCmpName)(xref.slice(xref.lastIndexOf('/') + 1));
    return cmp === ment.name || (0, utility_1.stripNamespace)(cmp, namespaceOf(def)) === ment.name;
}
const NAMESPACES = new WeakMap();
function namespaceOf(def) {
    if (null == def || 'object' !== typeof def) {
        return null;
    }
    if (!NAMESPACES.has(def)) {
        NAMESPACES.set(def, (0, utility_1.cmpNamespace)(def));
    }
    return NAMESPACES.get(def) ?? null;
}
// A `$ref` followed one hop, or the schema itself. apidef resolves most refs
// before this stage; this covers the ones that survive on a nested property.
function resolveRef(schema, def) {
    if (null == schema) {
        return null;
    }
    const ref = schema.$ref;
    if ('string' !== typeof ref || !ref.startsWith('#/')) {
        return schema;
    }
    let node = def;
    for (const seg of ref.slice(2).split('/')) {
        node = node?.[seg];
        if (null == node) {
            return null;
        }
    }
    return node;
}
// The conventional identifying subfield of a property map, or null.
function conventionalIdKey(props) {
    for (const key of NESTED_ID_KEYS) {
        const p = props[key];
        if (null == p) {
            continue;
        }
        const t = String(p.type || '');
        if ('object' !== t && 'array' !== t) {
            return key;
        }
    }
    return null;
}
// Every name a part might be carried under: the model's name for it, plus the
// original wire names of any path parameter that was renamed to it.
function partAliases(ment, part) {
    const names = new Set([part]);
    (0, jostraca_1.each)(ment.op, (mop) => {
        (0, jostraca_1.each)(mop?.points, (mpoint) => {
            const rename = mpoint?.r?.param || {};
            for (const orig of Object.keys(rename)) {
                if (String(rename[orig]) === part) {
                    names.add(orig);
                }
            }
            for (const arg of (mpoint?.g?.params || [])) {
                if (null != arg && arg.n === part && null != arg.or) {
                    names.add(String(arg.or));
                }
            }
        });
    });
    return [...names];
}
function resolvePart(ment, part, aliases, props, def) {
    if (null == props) {
        return null;
    }
    const prop = (name) => resolveRef(props[name], def);
    const scalar = scalarSchema;
    for (const name of aliases) {
        if (scalar(prop(name))) {
            return name;
        }
    }
    if (part === ment.name && scalar(prop('name'))) {
        return 'name';
    }
    for (const name of aliases) {
        for (const suffix of ['_name', '_login', '_slug']) {
            if (scalar(prop(name + suffix))) {
                return name + suffix;
            }
        }
    }
    for (const name of aliases) {
        const nested = prop(name);
        if (null != nested?.properties) {
            const sub = conventionalIdKey(nested.properties);
            if (null != sub) {
                return name + '.' + sub;
            }
        }
    }
    return null;
}
function identityFrom(ment, parts, def) {
    const candidates = responseCandidates(ment, def);
    const out = {};
    for (const part of parts) {
        const aliases = partAliases(ment, part);
        let found = null;
        for (const props of candidates) {
            found = resolvePart(ment, part, aliases, props, def);
            if (null != found) {
                break;
            }
        }
        if (null != found) {
            out[part] = found;
        }
    }
    return out;
}
// Is this model field declared as a string? A composite id is the parts
// joined, so the field that holds it has to be one.
function scalarStringField(f) {
    return String(f?.t || '').toUpperCase().includes('STRING');
}
function singleKeyOf(ment, parts) {
    if (0 === parts.length) {
        return undefined;
    }
    return parts.find((p) => 'id' === p)
        ?? parts.find((p) => p === ment.name + '_id')
        ?? parts.find((p) => p.endsWith('_id'))
        ?? parts[parts.length - 1];
}
function compositeId(ment, gent, def) {
    const gid = gent?.id;
    const sep = null != gid?.sep && '' !== String(gid.sep) ? String(gid.sep) : ID_SEP;
    // `composite: false` turns the inference off. A boolean rather than an
    // empty `parts`, because aontu resolves an empty list to nothing and the
    // key would arrive absent — indistinguishable from never having been set.
    if (null != gid && false === gid.composite) {
        return { single: singleKeyOf(ment, identityParams(ment)) };
    }
    // `from` STATED IN guide.aontu WINS PER PART, so a spec can correct one
    // mapping without restating the others — which matters because the
    // heuristic gets most of them right and the odd one wrong.
    const withFrom = (parts, usesep) => {
        const derived = identityFrom(ment, parts, def);
        const stated = null != gid?.from && 'object' === typeof gid.from ? gid.from : {};
        const from = {};
        for (const part of parts) {
            const say = stated[part];
            const use = null != say && '' !== String(say) ? String(say) : derived[part];
            if (null != use) {
                from[part] = use;
            }
        }
        return 0 === Object.keys(from).length ?
            { parts, sep: usesep } : { parts, sep: usesep, from };
    };
    if (null != gid && null != gid.parts) {
        const given = gid.parts
            .filter((p) => null != p && '' !== String(p))
            .map((p) => String(p));
        return 1 < given.length ? withFrom(given, sep) : {};
    }
    const parts = identityParams(ment);
    return 1 < parts.length ? withFrom(parts, sep) : {};
}
// Where a single-part identity lives in the record. A field name becomes the
// descriptor's `field`; a dotted path cannot, so it stays a `from`. A field
// counts only at the top of the records `itemRecords` reads.
function singleIdentity(ment, gid, def, wires) {
    const say = null != gid?.from && 'object' === typeof gid.from ? gid.from.id : undefined;
    if (null != say && '' !== String(say)) {
        const where = String(say);
        return where.includes('.') ? { from: { id: where } } : { field: where };
    }
    const parts = identityParams(ment);
    const wire = itemWireNames(ment);
    if (1 !== parts.length || 'id' !== parts[0] || 1 !== wire.length || '' === wire[0]) {
        return {};
    }
    const records = itemRecords(ment, def ?? {});
    const carries = (key) => identityScalar(ment.fields?.[(0, utility_1.fieldName)(key)]) &&
        records.some((props) => scalarSchema(resolveRef(props[key], def)));
    if ('id' !== wire[0] && carries(wire[0])) {
        return { field: (0, utility_1.fieldName)(wire[0]) };
    }
    // A record holding no `id` is keyed by the one identifier it declares, when
    // the path's own parameter is an identifier too.
    const declared = carries('id') || !IDENTIFIER_PARAM.test(wire[0]) ? [] :
        identityKeys(ment.name).filter((key) => carries(key) &&
            [...(wires?.[(0, utility_1.fieldName)(key)] ?? [key])].every((w) => w === key));
    return 1 === declared.length ? { field: declared[0] } : {};
}
const IDENTIFIER_PARAM = /(^|[_-])[iI][dD]$|[a-z0-9](Id|ID)$/;
// The wire names a record conventionally keeps its own identifier under.
function identityKeys(entname) {
    const camel = entname.replace(/_([a-z0-9])/g, (_m, c) => c.toUpperCase());
    return [...new Set(['_id', entname + '_id', camel + 'Id'])];
}
// The wire names of the `id` parameter on the routes that address one record
// by it, with '' for a route that takes other parameters too.
function itemWireNames(ment) {
    const names = new Set();
    for (const opname of ID_OPS) {
        for (const pt of (ment.op?.[opname]?.points || [])) {
            if (null != pt?.q?.['$action']) {
                continue;
            }
            const run = trailingVars(pt);
            if ('id' !== run[run.length - 1]) {
                continue;
            }
            const vars = (pt.s || []).filter((s) => null != s?.var);
            if (1 !== vars.length) {
                names.add('');
                continue;
            }
            const param = (pt.g?.params || []).find((p) => 'id' === p?.n);
            const renamed = Object.keys(pt.r?.param || {}).find((k) => 'id' === pt.r.param[k]);
            names.add(String(param?.or ?? renamed ?? 'id'));
        }
    }
    return [...names];
}
function scalarSchema(p) {
    return null != p && 'object' !== String(p.type) && 'array' !== String(p.type) &&
        null == p.properties && null == p.items;
}
function identityScalar(f) {
    const t = String(f?.t || '').toUpperCase();
    return /STRING|INTEGER|NUMBER/.test(t) && !/OBJECT|ARRAY|MAP|LIST/.test(t);
}
// True when any of the entity's own operation points declares an `id`
// parameter — i.e. the API addresses this entity by id, whether or not its
// response schema declares an id field.
function addressedById(ment) {
    let found = false;
    (0, jostraca_1.each)(ment.op, (mop) => {
        (0, jostraca_1.each)(mop?.points, (mpoint) => {
            (0, jostraca_1.each)(mpoint?.g?.params, (param) => {
                if (param && 'id' === param.n) {
                    found = true;
                }
            });
        });
    });
    return found;
}
function resolveOpFields(ment, mop, mpoint, def, media) {
    return pointFields(ment, mop, mpoint, def, media).defs.map(modelField);
}
// The names of a route's fields, read with no action and no carrier of its own.
function routeFieldNames(ment, opname, mpoint, def, media) {
    const route = { k: mpoint.k, m: mpoint.m, o: mpoint.o, q: {}, t: { res: mpoint.t?.res } };
    return resolveOpFields(ment, { name: opname }, route, def, media).map((mfield) => mfield.n);
}
function modelField(fielddef) {
    const name = (0, utility_1.fieldName)(fielddef.key$);
    const mfield = {
        n: name,
        h: (0, utility_1.humanTitle)(name),
        t: (0, utility_1.inferFieldType)(name, (0, utility_1.validator)((0, body_1.nullableType)(fielddef))),
        r: true === fielddef.required,
        op: {},
    };
    const fdesc = fielddef.description;
    if ('string' === typeof fdesc && '' !== fdesc.trim()) {
        const short = (0, utility_1.firstSentence)(fdesc);
        if ('' !== short) {
            mfield.sh = short;
        }
    }
    for (const [flag, attr] of [['readOnly', 'ro'], ['writeOnly', 'wo'], ['deprecated', 'de']]) {
        if (true === fielddef[flag]) {
            mfield[attr] = true;
        }
    }
    // `format` is an open vocabulary — OpenAPI defines a handful and lets a
    // spec coin its own — so it is carried as the string it is rather than
    // interpreted here. `password` is the one a generator acts on today.
    const ffmt = fielddef.format;
    if ('string' === typeof ffmt && '' !== ffmt.trim()) {
        mfield.fo = ffmt.trim();
    }
    else if ((0, utility_1.isFileType)(fielddef.type)) {
        mfield.fo = 'binary';
    }
    // Record an untagged union under this field. The field is already typed
    // openly ($ANY/$ARRAY/$OBJECT) because there is nothing to narrow it to;
    // this says WHY, so the generated docs can explain the open type instead
    // of leaving it looking like a modelling failure.
    const union = (0, utility_1.scanUntaggedUnion)(fielddef);
    if (null != union) {
        mfield.union = union;
    }
    if (true === fielddef.syn$) {
        mfield.syn = true;
    }
    return mfield;
}
function addField(fields, field) {
    if (!Object.prototype.hasOwnProperty.call(fields, field.n)) {
        fields[field.n] = field;
    }
    else {
        mergeField(fields[field.n], field);
    }
}
function declaration(mop, field, def) {
    return {
        op: mop.name, n: field.n, req: field.r, t: field.t,
        sent: true === def.sent$, answer: true === def.ans$,
    };
}
// Required only where every copy of the record requires it, and by an
// operation only where all its declarations do, typed as one saying so. What a
// request sends keeps its own type; an answer's declaration of a field the
// request declares says nothing of the operation.
function settleRequired(fields, said, copies) {
    if (0 < copies.length) {
        for (const field of Object.values(fields)) {
            field.r = copies.every((copy) => copy.has(field.n));
        }
    }
    const opreq = Object.create(null);
    const key = (decl) => decl.op + ' ' + decl.n;
    for (const decl of said) {
        if (!decl.answer) {
            opreq[key(decl)] = (opreq[key(decl)] ?? true) && decl.req;
        }
    }
    for (const decl of said) {
        const field = fields[decl.n];
        const req = opreq[key(decl)];
        if (!decl.answer && ((req !== field.r && req === decl.req) ||
            (decl.sent && !(0, body_1.sameType)(decl.t, field.t)))) {
            field.op[decl.op] = { req, type: decl.t };
        }
    }
}
// The names of `bf` a point's own body requires, each only where every
// property read as that name is required: false for none.
function bodyRequires(def, mpoint, media) {
    if (!Array.isArray(mpoint.bf)) {
        return undefined;
    }
    const carrier = (0, body_1.arrayCarrier)(def, mpoint, media);
    const said = (graphqlSent(mpoint, def) ?? composedFields((0, body_1.requestFieldSchema)(def, mpoint, media)))
        .filter((fd) => true !== fd.readOnly)
        .map((fd) => ({ name: (0, utility_1.fieldName)(fd.key$), required: true === fd.required }))
        .concat(null == carrier ? [] : [{ name: (0, utility_1.fieldName)(carrier.name), required: carrier.required }]);
    const names = mpoint.bf.filter((name) => {
        const decls = said.filter((decl) => name === decl.name);
        return 0 < decls.length && decls.every((decl) => decl.required);
    });
    return 0 < names.length ? names : false;
}
// The fields of a point's body that take any text, with no enum, format or pattern, each with
// how long the text may be. Undefined where the definition doesn't say what the body holds.
function freeTexts(def, mpoint, media) {
    const sent = graphqlSent(mpoint, def) ?? composedFields((0, body_1.requestFieldSchema)(def, mpoint, media));
    if (0 === sent.length && !Array.isArray(mpoint.bf) && 'graphql' !== mpoint.k &&
        true !== mpoint.nb && 'raw' !== mpoint.rb?.kind) {
        return undefined;
    }
    const texts = Object.create(null);
    for (const fd of sent) {
        const types = [modelField(fd).t].flat(2);
        if (types.some((type) => '`$STRING`' === type || '`$ANY`' === type) &&
            true !== fd.readOnly && [fd.enum, fd.const, fd.format, fd.pattern].every((rule) => null == rule)) {
            texts[(0, utility_1.fieldName)(fd.key$)] = fd.maxLength ?? Infinity;
        }
    }
    return texts;
}
// GraphQL entity fields come straight from the object type: every
// non-deprecated scalar field, minus any that require arguments (selecting
// `download(format: Format!)` without binding its argument makes every
// operation using the fragment fail GraphQL validation), plus one id-stub
// reference per to-one relation.
function findGraphqlFieldDefs(ment, mpoint, def) {
    const typeName = mpoint.gq?.entityType$ ??
        ment.orig$ ?? '';
    const gtype = def.types?.[typeName];
    if (null == gtype) {
        return [];
    }
    const out = [];
    for (const fname of Object.keys(gtype.fields)) {
        const f = gtype.fields[fname];
        if (f.deprecated) {
            continue;
        }
        // A field taking required arguments cannot appear in a fixed fragment.
        if (f.args.some((a) => a.reqd)) {
            continue;
        }
        const ftype = def.types?.[f.type];
        const kind = ftype?.kind;
        if ('SCALAR' === kind || 'ENUM' === kind) {
            out.push({
                key$: fname,
                type: (0, graphql_1.valueType)(f, def),
                required: f.reqd,
                description: f.desc,
            });
        }
        else if (('OBJECT' === kind || 'INTERFACE' === kind) && !f.list) {
            const idField = ftype.fields?.id;
            if (null != idField) {
                out.push({
                    key$: fname,
                    type: 'object',
                    required: false,
                    description: f.desc,
                });
            }
        }
    }
    return out;
}
// The fields of the input object that is a mutation's whole request, as a call sends them.
function graphqlSent(mpoint, def) {
    return (0, graphql_1.requestFields)(mpoint, def)?.map((field) => ({
        key$: field.name,
        type: (0, graphql_1.valueType)(field, def),
        enum: def.types?.[field.type]?.values,
        required: (0, graphql_1.mustHave)(field),
        description: field.desc,
        deprecated: field.deprecated,
        sent$: true,
    }));
}
// What an operation answers with, then what it sends. What the call sends is required, and
// typed, where the request says so. A response's `required` describes the answer, so a
// property the request also declares is marked to leave the op's requiredness alone.
function answeredAndSent(record, sent) {
    const declared = new Set(sent.map((fd) => fd.key$));
    return [...record.map((fd) => declared.has(fd.key$) ? { ...(0, decycle_1.copyNode)(fd), ans$: true } : fd), ...sent];
}
// A point's field declarations, and what its copy of the record requires.
function pointFields(ment, mop, mpoint, def, media) {
    // A verb, rather than an address: see the call site in the transform.
    const isAction = null != mpoint?.q?.['$action'];
    if ('graphql' === mpoint.k) {
        const record = findGraphqlFieldDefs(ment, mpoint, def);
        const sent = isAction || 'list' === mop.name ? [] : graphqlSent(mpoint, def) ?? [];
        return { defs: answeredAndSent(record, sent), copy: copyOf(record) };
    }
    const fielddefs = [];
    const record = [];
    const pathdef = def.paths[mpoint.o];
    const method = mpoint.m.toLowerCase();
    const opdef = pathdef?.[method];
    // The response property the schema was read through, so an example is too.
    let envelope = null;
    let fromAccepted = false;
    if (opdef) {
        const responses = opdef.responses;
        const requestBody = opdef.requestBody;
        let fieldSets;
        if (responses) {
            fieldSets = (0, utility_1.responseSchema)(responses['200'] ?? responses['201'] ?? (0, utility_1.rangeResponse)(responses));
            if (null == fieldSets && answersOnlyAccepted(responses)) {
                fieldSets = (0, utility_1.responseSchema)(responses['202']);
                fromAccepted = null != fieldSets;
            }
            if (null == fieldSets && 'put' === method && 'list' !== mop.name) {
                fieldSets = (0, utility_1.responseSchema)(responses['201']);
            }
            const place = transformPlace(fieldSets, mpoint.t?.res);
            fieldSets = place.record;
            envelope = place.envelope;
        }
        if (isAction && !namesEntity(fieldSets, ment, def)) {
            return { defs: fielddefs };
        }
        // A QUERY (RFC 10008) body, and a list's, is a filter, not the entity
        // shape, so their fields come from the response alone; an action's body
        // is the verb's arguments, never the record.
        const reqschema = (0, body_1.requestFieldSchema)(def, mpoint, media);
        if ((requestBody || null != reqschema) && 'query' !== method && 'list' !== mop.name && !isAction) {
            record.push(...composedFields(fieldSets));
            fielddefs.push(...answeredAndSent(record, composedFields(reqschema).map((fd) => ({ ...(0, decycle_1.copyNode)(fd), sent$: true }))));
        }
        else {
            if (fieldSets && (Array.isArray(fieldSets.allOf) || fieldSets.properties ||
                null != recordBranches(fieldSets))) {
                fieldSets = [fieldSets];
            }
            (0, jostraca_1.each)(fieldSets, (fieldSet) => {
                record.push(...composedFields(fieldSet));
            });
            fielddefs.push(...record);
        }
    }
    // Fallback: infer fields from example response data when no schema properties found
    if (0 === fielddefs.length && opdef) {
        const exampleFields = inferFieldsFromExamples(opdef, envelope);
        for (const ef of exampleFields) {
            fielddefs.push(ef);
        }
    }
    // An array body is sent from one field of the request data, and has no
    // properties of its own to contribute.
    const carrier = carrierOf(mpoint, def, media);
    if (null != carrier) {
        fielddefs.push(carrierDef(carrier));
    }
    return { defs: fielddefs, copy: fromAccepted ? undefined : copyOf(record) };
}
function copyOf(record) {
    return 0 === record.length ? undefined : new Set(record
        .filter((fd) => true === fd.required)
        .map((fd) => (0, utility_1.fieldName)(fd.key$)));
}
// The record where the response transform reads, in an item envelope under its
// key; an array there holds records as its items.
function transformPlace(schema, res) {
    const keys = bodyKeys(res);
    let record = throughNull(schema);
    for (const key of keys) {
        record = throughNull((0, utility_1.mergedProperties)(record)?.[key]);
    }
    if (true === (0, utility_1.propIsList)(record)) {
        record = throughNull((0, utility_1.listItems)(record)) ?? record;
    }
    const itemkey = (0, utility_1.itemEnvelopeOf)(res);
    if (null != itemkey) {
        record = throughNull((0, utility_1.mergedProperties)(record)?.[itemkey]) ?? record;
    }
    return { record, envelope: 0 < keys.length ? keys.join('.') : null };
}
// The one branch of a oneOf or anyOf whose other branches pass only null, as
// FastAPI writes an optional record.
function nullableBranch(schema) {
    for (const one of [schema?.oneOf, schema?.anyOf]) {
        const branches = liveBranches(one);
        if (1 === branches.length) {
            return branches[0];
        }
    }
    return undefined;
}
// The branches of a oneOf or anyOf of several objects, beside any null.
function recordBranches(schema) {
    for (const one of [schema?.oneOf, schema?.anyOf]) {
        const branches = liveBranches(one);
        if (1 < branches.length && branches.every((branch) => (0, utility_1.isObjectSchema)(branch))) {
            return branches;
        }
    }
    return undefined;
}
function liveBranches(one) {
    return Array.isArray(one) ? one.filter((branch) => !(0, body_1.nullOnly)(branch)) : [];
}
// A schema that holds nothing but such a union reads as its branch.
function throughNull(schema) {
    const seen = new Set();
    let node = schema;
    while (null != node && 'object' === typeof node && !seen.has(node) &&
        null == node.properties && null == node.allOf && null == node.items) {
        seen.add(node);
        const branch = nullableBranch(node);
        if (null == branch) {
            break;
        }
        node = branch;
    }
    return node;
}
// The keys a `body.<path>` reference reads; none for any other transform.
function bodyKeys(res) {
    const m = 'string' === typeof res ? res.match(/^`body((?:\.[^`.]+)*)`$/) : null;
    return null == m ? [] : m[1].split('.').slice(1);
}
// An action's request fields are its own, so it declares no carrier.
function carrierOf(mpoint, def, media) {
    if ('graphql' === mpoint.k || null != mpoint.q?.['$action']) {
        return undefined;
    }
    return (0, body_1.arrayCarrier)(def, mpoint, media);
}
// Optional and synthetic, as the record never holds it.
function carrierDef(carrier) {
    return {
        key$: carrier.name, type: carrier.type, description: carrier.description, syn$: true, sent$: true,
    };
}
// A schema, its allOf members and the branch of a union beside null describe
// one object: a name any of them requires is required, and so is one every
// branch of a union requires. A property declared more than once is one field
// taking each fact from the first declaration that states it. A union of
// several objects adds the fields of each.
function composedFields(schema, within = []) {
    if (within.includes(schema)) {
        return [];
    }
    const parts = [];
    const unions = [];
    const seen = new Set();
    const visit = (node) => {
        if (null == node || 'object' !== typeof node || seen.has(node)) {
            return;
        }
        seen.add(node);
        parts.push(node);
        if (Array.isArray(node.allOf)) {
            node.allOf.forEach(visit);
        }
        visit(nullableBranch(node));
        const records = recordBranches(node);
        if (null != records) {
            unions.push(records);
        }
    };
    visit(schema);
    const required = requiredNames(schema);
    const decls = Object.create(null);
    const declare = (name, decl) => (decls[name] = decls[name] ?? []).push(decl);
    for (const part of parts) {
        (0, jostraca_1.each)(part.properties, (property) => {
            declare(property.key$, fieldSchema(property));
        });
    }
    for (const records of unions) {
        for (const decl of unitedFields(records, [...within, schema])) {
            declare(decl.key$, decl);
            if (true === decl.required) {
                required.add(decl.key$);
            }
        }
    }
    return Object.keys(decls).map((name) => {
        const property = 1 === decls[name].length ? decls[name][0] : mergeDeclarations(decls[name]);
        // A copy: parsed schemas are shared by every operation referencing them.
        // An object property's own `required` lists ITS fields: only the parent's says it is required.
        return true !== property.required && required.has(name) ? { ...(0, decycle_1.copyNode)(property), required: true } : property;
    });
}
// A branch need not declare what it requires, for the schema around it may.
function requiredNames(schema, seen = new Set()) {
    if (null == schema || 'object' !== typeof schema || seen.has(schema)) {
        return new Set();
    }
    const within = new Set(seen).add(schema);
    const names = (part) => requiredNames(part, within);
    const everyBranch = [schema.oneOf, schema.anyOf].map(liveBranches).filter((branches) => 0 < branches.length)
        .flatMap((branches) => {
        const [first, ...rest] = branches.map(names);
        return [...first].filter((name) => rest.every((other) => other.has(name)));
    });
    return new Set([
        ...(Array.isArray(schema.required) ? schema.required : []),
        ...(Array.isArray(schema.allOf) ? schema.allOf : []).flatMap((part) => [...names(part)]),
        ...everyBranch,
    ]);
}
// A field of any of several records, required only where each requires it,
// and typed as one of the types they declare.
function unitedFields(records, within) {
    const fieldsets = records.map((record) => composedFields(record, within));
    const names = [...new Set(fieldsets.flatMap((fields) => fields.map((fd) => fd.key$)))];
    return names.map((name) => {
        const decls = fieldsets.map((fields) => fields.find((fd) => name === fd.key$));
        const declared = decls.filter((decl) => null != decl);
        const { required: _required, nullable: _nullable, ...united } = mergeDeclarations(declared);
        const types = declared.map(body_1.nullableType);
        if (types.some((type) => null == type)) {
            delete united.type;
        }
        else {
            const all = [...new Set(types.flat())];
            united.type = 1 === all.length ? all[0] : all;
        }
        if (1 !== [united.type].flat().filter((type) => 'null' !== type).length) {
            delete united.format;
        }
        return decls.every((decl) => true === decl?.required) ? { ...united, required: true } : united;
    });
}
function fieldSchema(property) {
    const collapsed = (0, utility_1.collapseScalarAllOf)(property);
    if (collapsed === property) {
        return property;
    }
    const nullable = [property, ...property.allOf].every((part) => null == part.type || true === part.nullable ||
        (Array.isArray(part.type) ? part.type : [part.type]).includes('null'));
    const types = (Array.isArray(collapsed.type) ? collapsed.type : [collapsed.type])
        .filter((type) => nullable || 'null' !== type);
    return { ...collapsed, nullable, type: 1 === types.length ? types[0] : types };
}
function mergeDeclarations(decls) {
    const merged = {};
    for (const decl of decls) {
        for (const key of (0, decycle_1.nodeKeys)(decl)) {
            const value = decl[key];
            if (!statesFact(key, merged[key]) && statesFact(key, value)) {
                merged[key] = value;
            }
        }
    }
    return merged;
}
const ANNOTATION_FLAGS = ['readOnly', 'writeOnly', 'deprecated'];
// A blank string states nothing, and nor does a false annotation flag, so a
// later declaration may.
function statesFact(key, value) {
    if (null == value) {
        return false;
    }
    if ('string' === typeof value) {
        return '' !== value.trim();
    }
    return !(false === value && ANNOTATION_FLAGS.includes(key));
}
function answersOnlyAccepted(responses) {
    return null == responses['200'] && null == responses['201'] && null != responses['202'];
}
function inferFieldsFromExamples(opdef, envelope) {
    const example = findExampleObject(opdef, envelope);
    if (null == example || 'object' !== typeof example || Array.isArray(example)) {
        return [];
    }
    const fielddefs = [];
    for (const [key, value] of Object.entries(example).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
        const fielddef = {
            key$: key,
            type: inferTypeFromValue(value),
        };
        fielddefs.push(fielddef);
    }
    return fielddefs;
}
function findExampleObject(opdef, envelope) {
    const responses = opdef.responses;
    if (null == responses)
        return null;
    const resdef = responses['200'] ?? responses['201'] ?? responses['202'] ??
        (0, utility_1.rangeResponse)(responses);
    if (null == resdef)
        return null;
    // OpenAPI 3.x: content.application/json.example
    const media = (0, utility_1.jsonContent)(resdef.content);
    let example = media?.example;
    if (null != example && 'object' === typeof example)
        return unwrapExample(example, envelope);
    // OpenAPI 3.x: content.application/json.examples (named examples — take first)
    const examples = media?.examples;
    if (null != examples && 'object' === typeof examples) {
        for (const val of Object.values(examples)) {
            const ex = val?.value;
            if (null != ex && 'object' === typeof ex)
                return unwrapExample(ex, envelope);
        }
    }
    // OpenAPI 3.x: content.application/json.schema.example
    example = media?.schema?.example;
    if (null != example && 'object' === typeof example)
        return unwrapExample(example, envelope);
    // Swagger 2.0: response.example / response.examples.application/json
    example = resdef.example;
    if (null != example && 'object' === typeof example)
        return unwrapExample(example, envelope);
    example = (0, jostraca_1.getx)(resdef, 'examples "application/json"');
    if (null != example && 'object' === typeof example)
        return unwrapExample(example, envelope);
    example = (0, jostraca_1.getx)(resdef, 'schema example');
    if (null != example && 'object' === typeof example)
        return unwrapExample(example, envelope);
    return null;
}
// Through the envelope, then to a list's first item. An envelope the example
// lacks, or holds a scalar at, disagrees with it, so it is kept whole.
function unwrapExample(example, envelope) {
    let inner = example;
    for (const key of null == envelope || '' === envelope ? [] : envelope.split('.')) {
        inner = null != inner && 'object' === typeof inner && !Array.isArray(inner) &&
            Object.prototype.hasOwnProperty.call(inner, key) ? inner[key] : undefined;
    }
    if (null != inner && 'object' === typeof inner) {
        example = inner;
    }
    if (Array.isArray(example)) {
        return example.length > 0 ? example[0] : null;
    }
    return example;
}
function inferTypeFromValue(value) {
    if (null == value)
        return 'string';
    if ('boolean' === typeof value)
        return 'boolean';
    if ('number' === typeof value) {
        return Number.isInteger(value) ? 'integer' : 'number';
    }
    if ('string' === typeof value)
        return 'string';
    if (Array.isArray(value))
        return 'array';
    if ('object' === typeof value)
        return 'object';
    return 'string';
}
function mergeField(existingField, newField) {
    if (null == existingField.sh && null != newField.sh) {
        existingField.sh = newField.sh;
    }
    // A property declaring the field makes it the record's own.
    if (true !== newField.syn) {
        delete existingField.syn;
    }
    for (const flag of ['ro', 'wo', 'de']) {
        if (null == existingField[flag] && null != newField[flag]) {
            existingField[flag] = newField[flag];
        }
    }
    // A format describes its own type, so another type's format would mislabel the field.
    if (null == existingField.fo && null != newField.fo &&
        (0, body_1.sameType)(ownType(existingField.t), ownType(newField.t))) {
        existingField.fo = newField.fo;
    }
    return existingField;
}
// The type beside a nullable union's `$NULL`, else the type itself.
function ownType(type) {
    return (0, utility_1.nonNullType)(type) ?? type;
}
//# sourceMappingURL=field.js.map