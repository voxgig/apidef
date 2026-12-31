"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.answerLinks = answerLinks;
exports.flat = flat;
exports.heldObjects = heldObjects;
exports.isText = isText;
exports.linkErrors = linkErrors;
exports.markLinks = markLinks;
exports.objectProps = objectProps;
exports.pointLinks = pointLinks;
exports.wordsOf = wordsOf;
const utility_1 = require("../utility");
const field_1 = require("./field");
const URL_WORDS = ['url', 'uri', 'link'];
const WRITE_WORDS = ['upload', 'put'];
const READ_WORDS = ['download'];
const TRANSFER_WORDS = [...WRITE_WORDS, ...READ_WORDS, 'signed', 'presigned', 'presign'];
// Words of a name that say how the link is asked for, not which file it moves.
const SLOT_NOISE = ['add', 'create', 'generate', 'get', 'list', 'request', 'session'];
const EXPIRY_RE = /^((upload|download|link|url)?(expiresat|expires|expiresin|expiry|expirydate|expiretime|expiration|expirationdate|expirationtime|expirationdatetime)|ttl|validuntil)$/;
const LASTING_RE = /^(.*expiresin|ttl)$/;
const PRESIGN_RE = /^(upload|form|http)?(headers|fields|method)$/;
const DIGEST_RE = /sha(256|512)/;
const LINK_TITLE_RE = /presign|(signed|upload|download|temporary)(url|uri|link)s?$/;
const HTTP_METHODS = ['GET', 'PUT', 'POST', 'PATCH'];
const ORIGIN_RE = /^https?:\/\/[^/?#@\s]+$/i;
const LINK_FACTS = [
    'expires', 'method', 'headers', 'fields', 'digest', 'session', 'origins', 'send', 'complete', 'media',
];
function wordsOf(name) {
    return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .split(/[^A-Za-z0-9]+/).filter((word) => '' !== word).map((word) => word.toLowerCase());
}
function flat(name) {
    return wordsOf(name).join('');
}
function isText(schema) {
    const node = (0, field_1.throughNull)(schema);
    if (null == node || 'object' !== typeof node) {
        return false;
    }
    const type = Array.isArray(node.type) ? node.type.find((one) => 'null' !== one) : node.type;
    return 'string' === type || (null == type &&
        !['properties', 'items', 'allOf', 'oneOf', 'anyOf'].some((key) => null != node[key]));
}
function namesHttpMethod(schema) {
    const node = (0, field_1.throughNull)(schema);
    const values = Array.isArray(node?.enum) ? node.enum : null == node?.const ? [] : [node.const];
    return 0 < values.length &&
        values.every((value) => HTTP_METHODS.includes(String(value).toUpperCase()));
}
// The properties of one object. A union has them where a single branch declares
// any: Microsoft Graph writes a nullable record as one beside an empty object.
function objectProps(schema) {
    const node = (0, field_1.throughNull)(schema);
    if (true === (0, utility_1.propIsList)(node)) {
        return undefined;
    }
    const props = (0, utility_1.mergedProperties)(node);
    if (null != props) {
        return props;
    }
    const declared = ((0, field_1.recordBranches)(node) ?? [])
        .map((branch) => (0, utility_1.mergedProperties)((0, field_1.throughNull)(branch))).filter((one) => null != one);
    return 1 === declared.length ? declared[0] : undefined;
}
// The record an operation answers, and where it is the whole body, each object
// it holds: an envelope the response transform leaves in place.
function heldObjects(def, method, pathStr, res) {
    const responses = def?.paths?.[pathStr]?.[method.toLowerCase()]?.responses ?? {};
    const keys = (0, field_1.bodyKeys)(res);
    let record = (0, utility_1.responseSchema)((0, field_1.answersOnlyAccepted)(responses) ? responses['202'] :
        responses['200'] ?? responses['201'] ?? (0, utility_1.rangeResponse)(responses));
    for (const key of keys) {
        record = objectProps(record)?.[key];
    }
    const props = objectProps(record);
    if (null == props) {
        return [];
    }
    const out = [{ at: '', props }];
    for (const name of 0 === keys.length ? (0, utility_1.sortedKeys)(props) : []) {
        const inner = name.includes('.') ? undefined : objectProps(props[name]);
        if (null != inner) {
            out.push({ at: name + '.', props: inner });
        }
    }
    return out;
}
function wordsDir(words) {
    const write = words.some((word) => WRITE_WORDS.includes(word));
    const read = words.some((word) => READ_WORDS.includes(word));
    return write === read ? undefined : write ? 'write' : 'read';
}
// A property named for one direction is about the link that moves that way.
function speaksOf(name, dir) {
    const said = wordsDir(wordsOf(name).slice(0, 1));
    return null == said || said === dir;
}
function expiryOf(names, dir) {
    const rank = (name) => null != wordsDir(wordsOf(name).slice(0, 1)) ? 0 :
        LASTING_RE.test(flat(name)) ? 2 : 1;
    const found = names.filter((name) => EXPIRY_RE.test(flat(name)) && speaksOf(name, dir));
    return [0, 1, 2].flatMap((want) => found.filter((name) => want === rank(name)))[0];
}
// What the answer says of the request the link takes. A bare `method` is as
// often a payment's, so its schema or the names beside it must say HTTP.
function presignFacts(props, names, dir) {
    const found = {};
    for (const name of names) {
        const kind = flat(name).match(PRESIGN_RE)?.[2];
        if (null != kind && null == found[kind] && speaksOf(name, dir)) {
            found[kind] = name;
        }
    }
    if (null != found.method && null == found.headers && null == found.fields &&
        'method' === flat(found.method) && !namesHttpMethod(props[found.method])) {
        delete found.method;
    }
    return found;
}
function slotName(words) {
    return words.filter((word) => !URL_WORDS.includes(word) && !TRANSFER_WORDS.includes(word) &&
        !SLOT_NOISE.includes(word)).join('_');
}
// Undefined when no answer of the operation holds a URL that moves a file;
// switched off when only a name says so, or nothing says which way.
function answerLinks(def, method, pathStr, res, action) {
    const out = {};
    const literal = pathStr.split('/').filter((part) => '' !== part && !part.startsWith('{')).pop() ?? '';
    const opid = def?.paths?.[pathStr]?.[method.toLowerCase()]?.operationId;
    const titles = [literal, 'string' === typeof opid ? opid : ''];
    const titled = titles.some((title) => LINK_TITLE_RE.test(flat(title)));
    const titlewords = titles.flatMap(wordsOf).filter((word) => 'PUT' !== method || 'put' !== word);
    for (const { at, props } of heldObjects(def, method, pathStr, res)) {
        const names = (0, utility_1.sortedKeys)(props).filter((name) => !name.includes('.'));
        const urls = names.filter((name) => URL_WORDS.includes(wordsOf(name).pop() ?? '') && isText(props[name]));
        const worded = urls.filter((name) => wordsOf(name).some((word) => TRANSFER_WORDS.includes(word)));
        for (const name of 0 < worded.length ? worded : titled ? urls : []) {
            const words = wordsOf(name);
            const said = wordsDir(words) ?? wordsDir(titlewords);
            const presign = presignFacts(props, names, said ?? 'write');
            const dir = said ?? (null != presign.fields ? 'write' : undefined);
            const expires = expiryOf(names, dir);
            const signed = titled || null != expires || 0 < Object.keys(presign).length;
            const link = {
                ...(!signed ? { active: false, why_inactive: 'link-weak' } :
                    null == dir ? { active: false, why_inactive: 'link-direction' } : {}),
                slot: slotName(null == action ? words : wordsOf(action)),
            };
            if (null != dir) {
                link.dir = dir;
            }
            if (null != expires) {
                link.expires = at + expires;
            }
            for (const kind of ['method', 'headers', 'fields']) {
                // A PUT sends no form, so what it calls fields is something else.
                if (null != presign[kind] && !('fields' === kind && words.includes('put'))) {
                    link[kind] = at + presign[kind];
                }
            }
            const digest = 'read' === dir ? names.find((one) => DIGEST_RE.test(flat(one))) : undefined;
            if (null != digest) {
                link.digest = at + digest;
            }
            if ('uploadUrl' === name &&
                (names.includes('nextExpectedRanges') || names.includes('expirationDateTime'))) {
                link.session = 'graph';
            }
            out[at + name] = link;
        }
    }
    return 0 < Object.keys(out).length ? out : undefined;
}
// Guide stage: each operation whose answer hands out a link gets its entry. A
// list hands out one with each record, and a remove leaves no file behind.
function markLinks(guide, def) {
    for (const ename of (0, utility_1.sortedKeys)(guide.entity ?? {})) {
        const entity = guide.entity[ename];
        for (const pathStr of (0, utility_1.sortedKeys)(entity?.path ?? {})) {
            const gpath = entity.path[pathStr];
            const action = Object.keys((0, utility_1.activeActions)(gpath?.action)).sort()[0];
            for (const key of (0, utility_1.sortedKeys)(gpath?.op ?? {})) {
                const gop = gpath.op[key];
                const method = String(gop?.method ?? '').toUpperCase();
                if ('DELETE' === method || 'list' === (0, utility_1.guideOpName)(key, gop)) {
                    continue;
                }
                const links = answerLinks(def, method, pathStr, gop.transform?.res, action);
                if (null != links) {
                    gop.link = links;
                }
            }
        }
    }
}
function linkFacts(url, link) {
    if (!(0, utility_1.guideActive)(link) || ('read' !== link.dir && 'write' !== link.dir)) {
        return undefined;
    }
    const out = { url, slot: 'string' === typeof link.slot ? link.slot : '', dir: link.dir };
    for (const key of LINK_FACTS) {
        const value = link[key];
        if ('string' === typeof value ? '' !== value :
            null != value && 'object' === typeof value && 0 < Object.keys(value).length) {
            out[key] = value;
        }
    }
    return out;
}
// The links of the guide operation a point was made from.
function pointLinks(gpath, mpoint) {
    const out = [];
    for (const key of (0, utility_1.sortedKeys)(gpath?.op ?? {})) {
        const gop = gpath.op[key];
        if (!(0, utility_1.guideActive)(gop) || String(mpoint.m).toUpperCase() !== String(gop?.method).toUpperCase()) {
            continue;
        }
        for (const url of (0, utility_1.sortedKeys)(gop.link ?? {})) {
            const link = linkFacts(url, gop.link[url]);
            if (null != link && !out.some((other) => url === other.url)) {
                out.push(link);
            }
        }
    }
    return 0 < out.length ? out : undefined;
}
// What is wrong with each link that is on, as the guide leaves it.
function linkErrors(guide) {
    const errs = [];
    for (const ename of (0, utility_1.sortedKeys)(guide?.entity ?? {})) {
        const paths = guide.entity[ename]?.path ?? {};
        for (const pathStr of (0, utility_1.sortedKeys)(paths)) {
            const gops = paths[pathStr]?.op ?? {};
            for (const key of (0, utility_1.sortedKeys)(gops)) {
                const links = gops[key]?.link ?? {};
                for (const url of (0, utility_1.sortedKeys)(links).filter((name) => (0, utility_1.guideActive)(links[name]))) {
                    const where = `link \`${url}\` of ${ename} ${key} ${pathStr}: `;
                    if ('read' !== links[url]?.dir && 'write' !== links[url]?.dir) {
                        errs.push(where + 'no dir, so nothing says whether it reads a file or writes one');
                    }
                    if (null != links[url]?.complete && null == links[url].complete.op) {
                        errs.push(where + 'complete has no op, so nothing says what tells the API that the file has arrived');
                    }
                    const origins = Array.isArray(links[url]?.origins) ? links[url].origins : [];
                    for (const origin of origins.filter((one) => !ORIGIN_RE.test(one))) {
                        errs.push(where + `origin \`${origin}\` is not a scheme and a host, as in ` +
                            '`https://files.example.com`');
                    }
                }
            }
        }
    }
    return errs;
}
//# sourceMappingURL=link.js.map