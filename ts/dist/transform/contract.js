"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.contractTransform = void 0;
exports.ownGuideOp = ownGuideOp;
const credential_1 = require("../credential");
const resolved_1 = require("../resolved");
const top_1 = require("./top");
const contractTransform = async (ctx) => {
    const def = ctx.def || {};
    const auth = ctx.apimodel.main.kit.info?.auth;
    const declared = (0, top_1.declaresScheme)(def, ctx.guide);
    const given = (0, resolved_1.guidedDef)(def, ctx.guide);
    // A path item's servers reach each of its points: each note once, sorted so
    // the warnings do not depend on the order the points are visited in.
    const notes = new Set();
    for (const entity of Object.values(ctx.apimodel.main.kit.entity || {})) {
        for (const op of Object.values(entity.op || {})) {
            for (const point of op?.points || []) {
                const path = def.paths?.[point.o];
                const method = path?.[point.m.toLowerCase()];
                const graphql = def.query?.[point.o] || def.mutation?.[point.o];
                if (!method && !graphql)
                    continue;
                const gpath = ctx.guide?.entity?.[entity.name]?.[graphql ? 'field' : 'path']?.[point.o];
                const guideOp = ownGuideOp(gpath, op.name, point.m);
                const hint = guideOp?.live;
                if (hint !== undefined) {
                    point.li = hint;
                }
                // Identity only; facts come from the capability. See
                // docs/design/resolved-spec-capability.md
                point.co = { version: 2, id: point.m + ' ' + point.o,
                    source: graphql ? 'graphql' : def.swagger ? 'swagger2' : 'openapi3' };
                const security = (0, credential_1.pointSecurity)(given, guideOp, point);
                point.cr = graphql ? (0, credential_1.graphqlCredential)(auth, security) : (0, credential_1.credential)(security, declared);
                const servers = (0, top_1.pointServers)(def, point.o, point.m, (note) => notes.add(note));
                if (null != servers) {
                    point.sv = servers;
                }
            }
        }
    }
    for (const note of [...notes].sort()) {
        ctx.warn?.({ note });
    }
    return { ok: true, msg: 'contract' };
};
exports.contractTransform = contractTransform;
// update also holds a promoted PATCH and a create made only of actions, whose
// guide ops keep their own names: the one with the point's method is its own.
function ownGuideOp(gpath, opname, method) {
    const named = gpath?.op?.[opname];
    if ('update' !== opname || sameMethod(named, method))
        return named;
    return ['patch', 'create'].map((name) => gpath?.op?.[name])
        .find((gop) => sameMethod(gop, method)) ?? named;
}
function sameMethod(gop, method) {
    return null != gop && String(gop.method ?? '').toUpperCase() === String(method).toUpperCase();
}
//# sourceMappingURL=contract.js.map