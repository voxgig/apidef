"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanTransform = void 0;
const types_1 = require("../types");
const struct_1 = require("@voxgig/struct");
const cleanTransform = async function (ctx) {
    const { apimodel } = ctx;
    let cur = [];
    // Remove empty nodes and undefined values. This avoids spurious content in model.
    // NOTE: including ancestors if thus also empty!
    (0, struct_1.walk)(apimodel, (k, v, _p, ancestors) => {
        if (undefined === k) {
            cur[ancestors.length] = (0, struct_1.ismap)(v) ? {} : (0, struct_1.islist)(v) ? [] : v;
            return v;
        }
        let vi = v;
        if ((0, struct_1.isnode)(v)) {
            if ((0, struct_1.isempty)(v)) {
                vi = undefined;
            }
            else {
                vi = cur[ancestors.length] = (0, struct_1.ismap)(v) ? {} : [];
            }
        }
        // Defined, not assigned, so a key named __proto__ stays data.
        if (undefined !== vi && !k.endsWith('$')) {
            Object.defineProperty(cur[ancestors.length - 1], k, { value: vi, writable: true, enumerable: true, configurable: true });
        }
        return v;
    }, (k, v, _p, ancestors) => {
        const pi = cur[ancestors.length - 1];
        if (undefined !== pi) {
            const vi = pi[k];
            if ((0, struct_1.isnode)(vi) && (0, struct_1.isempty)(vi)) {
                delete pi[k];
            }
        }
        return v;
    });
    ctx.apimodel = cur[0];
    for (const entity of Object.values(ctx.apimodel.main?.[types_1.KIT]?.entity ?? {})) {
        entity.fields ??= {};
    }
    return { ok: true, msg: 'clean' };
};
exports.cleanTransform = cleanTransform;
//# sourceMappingURL=clean.js.map