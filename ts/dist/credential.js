"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.credential = credential;
exports.credentialCounts = credentialCounts;
exports.credentialHeaders = credentialHeaders;
exports.correctsSecurity = correctsSecurity;
exports.graphqlCredential = graphqlCredential;
exports.pointSecurity = pointSecurity;
exports.routeSecurity = routeSecurity;
const resolved_1 = require("./resolved");
const top_1 = require("./transform/top");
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
// A GraphQL schema cannot say, so only a list of the guide's settles it, or a
// build option that makes the API public.
function graphqlCredential(auth, security) {
    return null != security ? credential(security, true) :
        false === auth ? 'none' : 'unspecified';
}
function correctsSecurity(op) {
    return op?.contract?.security !== undefined;
}
// The security list a point is called under: its guide op's, else the
// definition's, as `guidedDef` gives it.
function pointSecurity(def, guideOp, point) {
    return correctsSecurity(guideOp) ? guideOp.contract.security : (0, resolved_1.operationFacts)(def, point)?.security;
}
// The header each apiKey scheme sends its key in, in lower case, and that
// scheme: of the schemes a list names, else of every scheme the model describes.
function credentialHeaders(schemes, security) {
    const described = isObject(schemes) ? schemes : {};
    const names = Array.isArray(security) ?
        security.filter(isObject).flatMap((req) => Object.keys(req)) : Object.keys(described);
    const headers = new Map();
    for (const name of [...new Set(names)].sort()) {
        const scheme = Object.prototype.hasOwnProperty.call(described, name) ? described[name] : null;
        if (isObject(scheme) && 'apikey' === lowerText(scheme.type) &&
            'header' === lowerText(scheme.in) && 'string' === typeof scheme.name) {
            const header = (0, top_1.asciiLower)(scheme.name);
            if (!headers.has(header)) {
                headers.set(header, name);
            }
        }
    }
    return headers;
}
function lowerText(value) {
    return 'string' === typeof value ? (0, top_1.asciiLower)(value) : undefined;
}
function routeSecurity(guide, method, path, security, graphql = false) {
    const corrections = (0, resolved_1.guideOps)(guide, method, path, graphql, correctsSecurity);
    return 1 === corrections.length ? corrections[0].contract.security : security;
}
function credentialCounts(def, guide, declared, auth) {
    const counts = { required: 0, optional: 0, none: 0, unspecified: 0 };
    for (const [id, facts] of Object.entries((0, resolved_1.operationIndex)((0, resolved_1.guidedDef)(def, guide)))) {
        const space = id.indexOf(' ');
        const graphql = 'graphql' === facts.protocol;
        const security = routeSecurity(guide, id.slice(0, space), id.slice(space + 1), facts.security, graphql);
        counts[graphql ? graphqlCredential(auth, security) : credential(security, declared)]++;
    }
    return counts;
}
//# sourceMappingURL=credential.js.map