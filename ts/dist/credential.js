"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.credential = credential;
exports.credentialCounts = credentialCounts;
exports.correctsSecurity = correctsSecurity;
exports.graphqlCredential = graphqlCredential;
exports.routeSecurity = routeSecurity;
const resolved_1 = require("./resolved");
function isObject(v) {
    return null != v && 'object' === typeof v && !Array.isArray(v);
}
function namesScheme(req) {
    return isObject(req) && 0 < Object.keys(req).length;
}
function credential(security, declared) {
    if (!declared)
        return 'none';
    if (!Array.isArray(security))
        return 'unspecified';
    if (0 === security.length)
        return 'none';
    return security.every(namesScheme) ? 'required' : 'optional';
}
// A GraphQL schema cannot say, so only a build option that makes the API
// public settles it.
function graphqlCredential(auth) {
    return false === auth ? 'none' : 'unspecified';
}
function correctsSecurity(op) {
    return op?.contract?.security !== undefined;
}
function routeSecurity(guide, method, path, security) {
    const corrections = (0, resolved_1.guideOps)(guide, method, path, false, correctsSecurity);
    return 1 === corrections.length ? corrections[0].contract.security : security;
}
function credentialCounts(def, guide, declared, auth) {
    const counts = { required: 0, optional: 0, none: 0, unspecified: 0 };
    for (const [id, facts] of Object.entries((0, resolved_1.operationIndex)(def))) {
        const space = id.indexOf(' ');
        counts['graphql' === facts.protocol ? graphqlCredential(auth) :
            credential(routeSecurity(guide, id.slice(0, space), id.slice(space + 1), facts.security), declared)]++;
    }
    return counts;
}
//# sourceMappingURL=credential.js.map