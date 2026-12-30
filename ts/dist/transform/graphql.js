"use strict";
/* Copyright (c) 2024-2026 Voxgig, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.graphqlTransform = void 0;
exports.documentName = documentName;
exports.selectionFields = selectionFields;
exports.renderDoc = renderDoc;
exports.buildVars = buildVars;
const jostraca_1 = require("jostraca");
const types_1 = require("../types");
const graphql01_1 = require("../guide/graphql01");
const utility_1 = require("../utility");
const REL_STUB = '{ id }';
function words(...parts) {
    return parts.filter((part) => '' !== part).join(' ');
}
function pascal(s) {
    return s.replace(/(^|[_-])([a-z])/g, (_m, _p, c) => c.toUpperCase());
}
function documentName(entname, opname, action) {
    return [entname, opname, action ?? ''].map(pascal).join('');
}
// The fields a fixed document can select of an entity's type: a field with a
// required argument is not among them. Sorted for byte-stable output.
function selectionFields(typeName, def) {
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
        if (f.args.some((a) => a.reqd)) {
            continue;
        }
        const ftype = def.types?.[f.type];
        const kind = ftype?.kind;
        if ('SCALAR' === kind || 'ENUM' === kind) {
            out.push(fname);
        }
        else if (('OBJECT' === kind || 'INTERFACE' === kind) && !f.list) {
            if (null != ftype.fields?.id) {
                out.push(fname + ' ' + REL_STUB);
            }
        }
    }
    return out.sort();
}
// Scalar fields of a payload type, for payloads that carry no entity.
function payloadScalarFields(typeName, def) {
    const gtype = def.types?.[typeName];
    if (null == gtype) {
        return [];
    }
    const out = [];
    for (const fname of Object.keys(gtype.fields)) {
        const f = gtype.fields[fname];
        const kind = def.types?.[f.type]?.kind;
        if (!f.deprecated && !f.args.some((a) => a.reqd) &&
            ('SCALAR' === kind || 'ENUM' === kind)) {
            out.push(fname);
        }
    }
    return out.sort();
}
// What an operation selects of a type with no field of its own to spread: a
// scalar has nothing to select, and a member of a union gives its id.
function bareSelection(typeName, def) {
    const gtype = def.types?.[typeName];
    if ('SCALAR' === gtype?.kind || 'ENUM' === gtype?.kind) {
        return '';
    }
    const ids = ('UNION' === gtype?.kind ? gtype.possible ?? [] : [])
        .map((name) => ({ name, id: def.types?.[name]?.fields?.id }))
        .filter((member) => null != member.id && !member.id.args.some((a) => a.reqd));
    // Members whose ids differ in type may not both be selected under one name.
    return '{ ' + ['__typename', ...ids
            .filter((member) => member.id.gqltype === ids[0].id.gqltype)
            .map((member) => '... on ' + member.name + ' ' + REL_STUB)].join(' ') + ' }';
}
function buildVars(fielddef, def, optype, renames) {
    const args = fielddef?.args ?? [];
    // Only the one input object of a mutation, issueCreate(input: IssueCreateInput!),
    // is the whole request. A query's filter, each of several input objects and a
    // list of them, cartLinesAdd(lines: [CartLineInput!]!), have an argument each.
    const inputs = args.filter((a) => {
        const atype = def.types?.[a.type];
        return null != atype && 'INPUT_OBJECT' === atype.kind;
    });
    const soleInput = 'mutation' === optype && 1 === inputs.length &&
        !inputs[0].gqltype.startsWith('[') ? inputs[0].name : undefined;
    return args.map((arg) => {
        // A scalar argument is read from the parameter the args step names for it.
        const v = {
            name: arg.name,
            from: arg.name === soleInput ? '' :
                inputs.includes(arg) ? arg.name : (0, utility_1.paramName)(arg.name, renames),
            gqltype: arg.gqltype,
        };
        // The `$` keeps it out of the model, where the document carries it.
        if (undefined !== arg.literal) {
            v.deflt$ = arg.literal;
        }
        return v;
    });
}
function argList(vars) {
    return 0 === vars.length ? '' :
        '(' + vars.map((v) => v.name + ': $' + v.name).join(', ') + ')';
}
// A default of the schema is carried through: without it a call that leaves out
// a non-null argument the schema lets it omit (`first: Int! = 100`) is refused.
function varDecl(vars) {
    return 0 === vars.length ? '' :
        '(' + vars.map((v) => '$' + v.name + ': ' + v.gqltype +
            (undefined === v.deflt$ ? '' : ' = ' + v.deflt$)).join(', ') + ')';
}
function renderDoc(opname, optype, field, vars, selection, fragName, fragType, fragFields) {
    return words(optype, opname + varDecl(vars), '{', field + argList(vars), selection, '}', 0 < fragFields.length ?
        words('fragment', fragName, 'on', fragType, '{', ...fragFields, '}') : '');
}
const graphqlTransform = async function (ctx) {
    const { apimodel, def, guide } = ctx;
    if (true !== def?.graphql) {
        return { ok: true, msg: 'graphql (skipped: not a graphql def)' };
    }
    const kit = apimodel.main[types_1.KIT];
    let msg = 'graphql ';
    (0, jostraca_1.each)(kit.entity, (ment, entname) => {
        const gent = guide.entity[entname];
        (0, jostraca_1.each)(ment.op, (mop, opname) => {
            (0, jostraca_1.each)(mop.points, (mpoint) => {
                const rootfield = mpoint.o;
                const gfield = gent?.field?.[rootfield];
                const optype = gfield?.op?.[opname]?.optype ?? 'query';
                const fielddef = 'mutation' === optype ?
                    def.mutation?.[rootfield] : def.query?.[rootfield];
                if (null == fielddef) {
                    return;
                }
                const ret = (0, graphql01_1.deriveRetShape)(fielddef, def.types ?? {});
                const entityType = ret.entity ?? '';
                const fragFields = selectionFields(entityType, def);
                const fragName = pascal(entname) + 'Fields';
                const fragSpread = 0 < fragFields.length ? '{ ...' + fragName + ' }' :
                    bareSelection('' === entityType ? fielddef.type : entityType, def);
                const vars = buildVars(fielddef, def, optype, mpoint.r?.param);
                let selection = fragSpread;
                let respath = 'body.data.' + rootfield;
                if ('connection' === ret.kind) {
                    const nodes = ret.nodes ?? 'nodes';
                    selection = 'nodes' === nodes ?
                        words('{ nodes', fragSpread, 'pageInfo { endCursor hasNextPage } }') :
                        words('{ edges { node', fragSpread, '} pageInfo { endCursor hasNextPage } }');
                    respath = 'body.data.' + rootfield + '.' + nodes;
                }
                else if ('list' === ret.kind) {
                    selection = fragSpread;
                }
                else if ('payload' === ret.kind && null == ret.entity) {
                    const own = payloadScalarFields(fielddef.type, def);
                    selection = '{ ' + (0 < own.length ? own.join(' ') : '__typename') + ' }';
                    respath = 'body.data.' + rootfield;
                }
                else if ('payload' === ret.kind && null != ret.unwrap) {
                    // Mutation payload wrapper: select the entity inside it (plus the
                    // conventional success flag when present) and unwrap on the way
                    // back, so create/update return the entity exactly as REST does.
                    const payloadType = def.types?.[fielddef.type];
                    const hasSuccess = null != payloadType?.fields?.success;
                    selection = words('{', ret.unwrap, fragSpread, hasSuccess ? 'success' : '', '}');
                    respath = 'body.data.' + rootfield + '.' + ret.unwrap;
                }
                const docname = documentName(entname, opname, Object.keys((0, utility_1.activeActions)(gfield?.action))[0]);
                mpoint.k = 'graphql';
                mpoint.m = 'POST';
                mpoint.s = [];
                mpoint.gq = {
                    optype: optype,
                    field: rootfield,
                    doc: renderDoc(docname, optype, rootfield, vars, selection, fragName, entityType, fragFields),
                    vars,
                };
                mpoint.gq.entityType$ = entityType;
                if ('connection' === ret.kind) {
                    mpoint.gq.page = {
                        style: 'relay',
                        nodes: ret.nodes ?? 'nodes',
                        cursor: 'pageInfo.endCursor',
                        more: 'pageInfo.hasNextPage',
                    };
                }
                mpoint.t.res = '`' + respath + '`';
            });
        });
        msg += ment.name + ' ';
    });
    return { ok: true, msg };
};
exports.graphqlTransform = graphqlTransform;
//# sourceMappingURL=graphql.js.map