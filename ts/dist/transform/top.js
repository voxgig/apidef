"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.topTransform = void 0;
exports.asciiLower = asciiLower;
exports.stringifyInfoScalars = stringifyInfoScalars;
exports.resolveSecurity = resolveSecurity;
exports.primaryScheme = primaryScheme;
exports.declaresScheme = declaresScheme;
exports.withGuideSecurity = withGuideSecurity;
exports.withGuideServers = withGuideServers;
exports.guideDeclarationErrors = guideDeclarationErrors;
exports.templateTokens = templateTokens;
exports.resolveSummary = resolveSummary;
exports.ensureDescription = ensureDescription;
exports.resolveWebsite = resolveWebsite;
exports.homepageFromServer = homepageFromServer;
exports.findAuthPrefix = findAuthPrefix;
exports.tokenTarget = tokenTarget;
exports.pointServers = pointServers;
const struct_1 = require("@voxgig/struct");
const types_1 = require("../types");
const utility_1 = require("../utility");
const resolved_1 = require("../resolved");
const credential_1 = require("../credential");
const leave_1 = require("../leave");
const parse_1 = require("../parse");
const link_1 = require("./link");
const parts_1 = require("./parts");
const topTransform = async function (ctx) {
    const { apimodel, def, guide } = ctx;
    const kit = apimodel.main[types_1.KIT];
    kit.info = stringifyInfoScalars(def.info ?? {});
    kit.info.servers = stringifyInfoScalars(def.servers ?? []);
    // Guarantee at least one sentence of API description. Many specs (e.g. the
    // readme.io-hosted Bluefin APIs) ship a placeholder `info.description` of
    // "." — letterless, useless prose. When the description is empty or has no
    // letters, synthesise a sentence from the title so the api-info.aontu (and
    // the docs generated from it) never carry an empty/degenerate description.
    kit.info.description = ensureDescription(kit.info);
    if (def.host) {
        kit.info.servers.push({
            url: (def.schemes?.[0] ?? 'https') + '://' + (0, struct_1.join)([def.host, def.basePath], '/', true)
        });
    }
    // Some specs omit the scheme on `servers[].url` — e.g. the Art
    // Institute of Chicago lists `api.artic.edu/api/v1` (no
    // https://). Go's net/http barfs on that with "unsupported
    // protocol scheme". Default to https when the URL has no scheme
    // and is neither a relative path nor opened by a server variable.
    for (const server of kit.info.servers) {
        if (!server || 'string' !== typeof server.url)
            continue;
        const given = server.url;
        const braced = singleBraces(given);
        server.url = withScheme(braced.url);
        if (0 < braced.names.length) {
            declareVariables(server, braced.names);
            ctx.warn?.({
                note: 'server URL `' + given + '` writes its variables in Postman\'s double' +
                    ' braces: taken as `' + server.url + '`',
            });
        }
    }
    kit.info.servers = withGuideServers(kit.info.servers, guide);
    // No server named: the `server` option, else a `base` variable the caller fills.
    const firstServerUrl = kit.info.servers?.[0]?.url;
    if (null == firstServerUrl || '' === String(firstServerUrl).trim()) {
        if (true === def.graphql) {
            throw new Error('apidef: no endpoint given for GraphQL schema' +
                ' (the endpoint build option is required).');
        }
        const given = ctx.opts?.server;
        if ('string' === typeof given && '' !== given.trim()) {
            kit.info.servers = [{ url: withScheme(given.trim()) }];
        }
        else {
            kit.info.servers = [{
                    url: '{base}',
                    variables: { base: { description: 'The base URL of the API, which its definition does not name.' } },
                }];
            ctx.warn?.({
                note: 'no server URL in the definition (servers[0].url): the SDK takes it as' +
                    ' the server variable `base`; set the `server` build option to fix one',
            });
        }
    }
    let security = null;
    let unsecured = false;
    const given = (0, resolved_1.guidedDef)(def, guide);
    if (true === def.graphql) {
        // A GraphQL schema NEVER declares HTTP auth, so specDeclaresAuth would
        // report every secured GraphQL API (Linear included) as public and
        // suppress all generated auth code. Take the explicit build option
        // instead: only an option that actively says "public" emits the no-auth
        // signal; silence leaves auth unset so the SDK's own config governs.
        const authopt = ctx.opts?.auth;
        if (null != authopt) {
            if (false === authopt.active) {
                unsecured = true;
            }
            else {
                const name = graphqlScheme(authopt);
                security = {
                    scheme: {
                        [name]: {
                            type: authopt.type ?? 'apiKey',
                            in: authopt.in ?? 'header',
                            name: authopt.name ?? 'Authorization',
                            prefix: authopt.prefix ?? '',
                        },
                    },
                    requirement: [[name]],
                };
            }
        }
        if ((0, resolved_1.guideRequires)(guide)) {
            security = resolveSecurity(def, guide, security?.scheme);
        }
    }
    else if (!specDeclaresAuth(given)) {
        unsecured = true;
    }
    else {
        security = resolveSecurity(def, guide);
    }
    // A scheme the guide declares secures even an API the definition leaves open.
    security = withGuideSecurity(security, guide, def);
    if (null != security) {
        withExchanges(ctx, given, security, kit.info.servers[0]);
        kit.info.scheme = security.scheme;
        kit.info.requirement = security.requirement;
    }
    else if (unsecured) {
        kit.info.auth = false;
    }
    const declared = declaresScheme(def, guide);
    kit.info.credential = (0, credential_1.credentialCounts)(def, guide, declared, kit.info.auth);
    const leave = (0, leave_1.leaveCounts)(def, guide, declared);
    if (null != leave) {
        kit.info.leave = leave;
    }
    for (const ignored of def[parse_1.IGNORED_HEADERS_KEY] ?? []) {
        ctx.warn?.({
            note: 'header parameter `' + ignored.name + '` of ' +
                (null == ignored.method ? '' : ignored.method + ' ') + ignored.path +
                ' ignored: OpenAPI ignores Accept, Content-Type and Authorization header parameters',
        });
    }
    for (const repeat of def[parse_1.DUPLICATE_PARAMS_KEY] ?? []) {
        ctx.warn?.({
            note: repeat.in + ' parameter `' + repeat.name + '` of ' +
                (null == repeat.method ? '' : repeat.method + ' ') + repeat.path +
                ' is declared more than once: the first declaration is used (OpenAPI forbids' +
                ' a repeated parameter; fix the definition)',
        });
    }
    const summary = resolveSummary(def);
    if (null != summary) {
        kit.info.summary = summary;
    }
    const website = resolveWebsite(def, kit.info.servers);
    if (null != website) {
        kit.info.website = website;
    }
    return { ok: true, msg: 'top' };
};
exports.topTransform = topTransform;
function hasLetters(text) {
    return /[a-zA-Z]/.test(text);
}
// A non-empty, at-least-one-sentence description for the API. Keeps the spec's
// own `info.description` when it is real prose; otherwise synthesises a sentence
// from the title (falling back to a generic sentence when even that is
// missing). Never returns an empty or letterless string.
function ensureDescription(info) {
    const current = 'string' === typeof info.description ? info.description.trim() : '';
    if ('' !== current && hasLetters(current)) {
        return info.description;
    }
    const title = 'string' === typeof info.title ? info.title.trim() : '';
    if ('' === title || !hasLetters(title)) {
        return 'Client SDK for this API.';
    }
    // Avoid a redundant "… Api API." when the title already names itself an API.
    return 'The ' + title + (/\bapi\b/i.test(title) ? '' : ' API') + '.';
}
// A short one-line description of the API's purpose: the spec's
// `info.summary` (OpenAPI 3.1) when present, else the first prose sentence
// of `info.description` with leading markdown headings/blank lines stripped
// and the length capped. Returns undefined when no usable prose exists
// (e.g. GitLab, whose top-level description is empty).
function resolveSummary(def) {
    const info = def?.info ?? {};
    const explicit = 'string' === typeof info.summary ? info.summary.trim() : '';
    if ('' !== explicit && hasLetters(explicit)) {
        return (0, utility_1.firstSentence)(explicit);
    }
    const desc = 'string' === typeof info.description ? htmlText(info.description) : '';
    if ('' === desc.trim() || !hasLetters(desc)) {
        return undefined;
    }
    const lines = desc.split('\n');
    let i = 0;
    while (i < lines.length &&
        ('' === lines[i].trim() ||
            /^\s*#{1,6}\s/.test(lines[i]) ||
            /^\s*(-{2,}|={2,})\s*$/.test(lines[i]))) {
        i++;
    }
    const para = [];
    while (i < lines.length &&
        '' !== lines[i].trim() &&
        !/^\s*#{1,6}\s/.test(lines[i])) {
        para.push(lines[i].trim());
        i++;
    }
    const paragraph = para.join(' ').trim();
    return '' === paragraph ? undefined : (0, utility_1.firstSentence)(paragraph);
}
const HTML_BLOCK = 'address|article|aside|blockquote|br|dd|div|dl|dt|figcaption|figure|footer|' +
    'header|hr|li|main|nav|ol|p|pre|section|table|tbody|td|tfoot|th|thead|tr|ul';
const HTML_INLINE = 'a|abbr|b|big|cite|code|em|font|i|img|kbd|mark|q|s|samp|small|span|' +
    'strong|sub|sup|tt|u|var';
const HTML_COMMENT_RE = /<!--[\s\S]*?(-->|$)/g;
const HTML_HEADING_RE = /<h([1-6])([ \t\n\r\f][^<>]*)?>([\s\S]*?)<\/h[1-6][ \t\n\r\f]*>/gi;
const HTML_BLOCK_RE = new RegExp('<\\/?(' + HTML_BLOCK + '|h[1-6])([ \\t\\n\\r\\f][^<>]*)?\\/?>', 'gi');
const HTML_INLINE_RE = new RegExp('<\\/?(' + HTML_INLINE + ')([ \\t\\n\\r\\f][^<>]*)?\\/?>', 'gi');
const HTML_ENTITY_RE = /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);/gi;
const HTML_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
};
// HTML as the text the summary reads: a heading on a line of its own as a
// markdown heading, a block element as a paragraph break, other markup gone.
// Only HTML tag names count, so a generic such as List<String> is kept.
function htmlText(text) {
    return text
        .replace(HTML_COMMENT_RE, '')
        .replace(HTML_HEADING_RE, (_m, level, _attrs, inner) => '\n\n' + '#'.repeat(Number(level)) + ' ' +
        inner.replace(HTML_BLOCK_RE, ' ').replace(HTML_INLINE_RE, '').replace(/\s+/g, ' ').trim() +
        '\n\n')
        .replace(HTML_BLOCK_RE, '\n\n')
        .replace(HTML_INLINE_RE, '')
        .replace(HTML_ENTITY_RE, (entity, name) => {
        const key = name.toLowerCase();
        if ('#' !== key[0]) {
            return HTML_ENTITIES[key];
        }
        const code = 'x' === key[1] ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
        return 0 < code && code <= 0x10ffff && (code < 0xd800 || 0xdfff < code) ?
            String.fromCodePoint(code) : entity;
    });
}
// A server variable that opens the URL stands for its origin, or for its
// scheme when `://` follows, so its value carries the scheme.
const LEADING_VARIABLE_RE = /^\{([^{}]+)\}($|[/?#]|:\/\/)/;
const ORIGIN_DESCRIPTION = 'The origin of the API, with its scheme, such as https://api.example.com.';
function withScheme(url) {
    const u = url.trim();
    if ('' === u || /^[a-z][a-z0-9+.-]*:\/\//i.test(u))
        return url;
    if (u.startsWith('//'))
        return 'https:' + u;
    if (u.startsWith('/') || LEADING_VARIABLE_RE.test(u))
        return url;
    return 'https://' + u;
}
function originVariable(url) {
    const lead = LEADING_VARIABLE_RE.exec(url.trim());
    return null == lead || '://' === lead[2] ? undefined : lead[1];
}
// OpenAPI reads only the inner pair of Postman's `{{name}}` as the variable.
// Any other run of braces, or a name the SDKs cannot substitute, is kept.
const BRACE_RUN_RE = /\{+[A-Za-z0-9_]+\}+/g;
const POSTMAN_VARIABLE_RE = /^\{\{([A-Za-z0-9_]+)\}\}$/;
function singleBraces(url) {
    const names = [];
    const out = url.replace(BRACE_RUN_RE, (run) => {
        const name = POSTMAN_VARIABLE_RE.exec(run)?.[1];
        if (null == name)
            return run;
        if (!names.includes(name))
            names.push(name);
        return '{' + name + '}';
    });
    return { url: out, names };
}
// An empty default leaves the value to the SDK's caller.
function declareVariables(server, names) {
    const declared = null == server.variables ? {} : server.variables;
    if (!isObject(declared))
        return;
    const origin = originVariable(server.url);
    const missing = names.filter((name) => !Object.prototype.hasOwnProperty.call(declared, name));
    server.variables = {
        ...declared,
        ...Object.fromEntries(missing.map((name) => [name, origin === name ?
                { default: '', description: ORIGIN_DESCRIPTION } : { default: '' }])),
    };
}
function resolveWebsite(def, servers) {
    const info = def?.info ?? {};
    const ext = def?.externalDocs?.url;
    if (isHttpUrl(ext))
        return ext.trim();
    const logoHref = info['x-logo']?.href;
    if (isHttpUrl(logoHref))
        return logoHref.trim();
    const home = homepageFromServer(servers?.[0]?.url);
    if (null != home)
        return home;
    if (isHttpUrl(info.contact?.url))
        return info.contact.url.trim();
    if (isHttpUrl(info.termsOfService))
        return info.termsOfService.trim();
    return undefined;
}
// Derive a homepage from an API server URL by dropping the path and an
// `api.` / `developer.` / `docs.` / `www.` service subdomain — e.g.
// `https://api.thesmsworks.co.uk/v1` -> `https://thesmsworks.co.uk`.
function homepageFromServer(url) {
    if ('string' !== typeof url || '' === url.trim())
        return undefined;
    try {
        const u = new URL(url.includes('://') ? url : 'https://' + url);
        let host = u.hostname;
        if ('' === host || !host.includes('.'))
            return undefined;
        if (/[{}]/.test(host))
            return undefined;
        host = host.replace(/^(api|api-[a-z0-9]+|apis|developer|developers|docs?|www)\./i, '');
        return u.protocol + '//' + host;
    }
    catch (_e) {
        return undefined;
    }
}
function isHttpUrl(v) {
    return 'string' === typeof v && /^https?:\/\//i.test(v.trim());
}
// Each set of schemes the operations accept, read from each operation's list,
// else the definition's: the primary's set first, the rest as they first
// appear. A definition that applies no scheme falls back to its primary one,
// alone. A list the guide requires may name the guide's schemes too; `option`
// describes those a build option declares for a GraphQL schema.
function resolveSecurity(def, guide, option) {
    const given = (0, resolved_1.guidedDef)(def, guide);
    const own = (0, resolved_1.guideRequires)(guide) && isObject(guide.security) ? guide.security : {};
    const defined = option ?? securitySchemes(def);
    const opsecurity = operationSecurity(given);
    const primary = primaryScheme(given, defined, own);
    let requirement = primaryFirst(schemeSets(0 < opsecurity.length ? opsecurity : [given.security], declaredIn({ ...defined, ...own })), primary);
    if (0 === requirement.length) {
        if (null == primary) {
            return null;
        }
        requirement = [[primary]];
    }
    const scheme = {};
    for (const name of requirement.flat()) {
        if (!hasOwn(scheme, name)) {
            putOwn(scheme, name, hasOwn(own, name) ? guideScheme(def, own[name]) :
                null != option ? option[name] : describeScheme(def, defined[name]));
        }
    }
    return { scheme, requirement };
}
// The set holding the primary leads: the primary alone, else the first set
// that holds it.
function primaryFirst(sets, primary) {
    if (null == primary) {
        return sets;
    }
    let at = sets.findIndex((set) => 1 === set.length && primary === set[0]);
    if (-1 === at) {
        at = sets.findIndex((set) => set.includes(primary));
    }
    return 0 < at ? [sets[at], ...sets.slice(0, at), ...sets.slice(at + 1)] : sets;
}
// The scheme a client would send alone: the one every secured operation lists
// first, else the definition's first, else the first declared scheme. A list
// may name one of `guided` as well.
function primaryScheme(def, schemes = securitySchemes(def), guided = {}) {
    const declared = declaredIn({ ...schemes, ...guided });
    const firsts = new Set(operationSecurity(def).map((reqs) => firstSingleScheme(reqs, declared)));
    firsts.delete(undefined);
    const name = (1 === firsts.size ? [...firsts][0] : undefined) ??
        firstSingleScheme(def.security, declared) ??
        Object.keys(schemes)[0];
    return null != name && declared(name) ? name : undefined;
}
function securitySchemes(def) {
    const defined = def.components?.securitySchemes ?? def.securityDefinitions;
    return isObject(defined) ? defined : {};
}
function declaredIn(schemes) {
    return (name) => hasOwn(schemes, name) && isObject(schemes[name]);
}
function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
}
// Defined, not assigned, so a scheme named __proto__ stays data.
function putOwn(obj, key, value) {
    Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}
function isObject(v) {
    return null != v && 'object' === typeof v && !Array.isArray(v);
}
// Each operation's security list: its own, else the definition's.
function operationSecurity(def) {
    const out = [];
    for (const [, pathItem] of (0, utility_1.sortedEntries)(isObject(def.paths) ? def.paths : {})) {
        if (!isObject(pathItem))
            continue;
        for (const method of resolved_1.METHODS) {
            const op = pathItem[method];
            if (!isObject(op))
                continue;
            const reqs = Array.isArray(op.security) ? op.security : def.security;
            if (Array.isArray(reqs))
                out.push(reqs);
        }
    }
    return out;
}
// Sorted, so a set of schemes compares and prints the same in both ports.
function schemeSet(req) {
    return isObject(req) ? Object.keys(req).sort() : null;
}
function firstSingleScheme(reqs, declared) {
    if (!Array.isArray(reqs))
        return undefined;
    for (const req of reqs) {
        const names = schemeSet(req);
        if (null != names && 1 === names.length && declared(names[0])) {
            return names[0];
        }
    }
    return undefined;
}
// An empty set makes the credential optional, which each operation's `cr`
// records, so it names no schemes to send.
function schemeSets(lists, declared) {
    const seen = new Set();
    const out = [];
    for (const reqs of lists) {
        if (!Array.isArray(reqs))
            continue;
        for (const req of reqs) {
            const names = schemeSet(req);
            if (null == names || 0 === names.length || !names.every(declared))
                continue;
            const key = JSON.stringify(names);
            if (!seen.has(key)) {
                seen.add(key);
                out.push(names);
            }
        }
    }
    return out;
}
function describeScheme(def, scheme) {
    const type = String(scheme.type ?? '').toLowerCase();
    const word = 'http' === type && 'string' === typeof scheme.scheme ?
        asciiLower(scheme.scheme) : '';
    const out = {
        type: scheme.type ?? '',
        ...('' === word ? {} : { http: word }),
        in: scheme.in ?? 'header',
        name: scheme.name ?? 'Authorization',
        prefix: '',
    };
    if ('http' === type) {
        out.prefix = 'basic' === word ? 'Basic' : 'Bearer';
    }
    else if ('basic' === type) {
        out.prefix = 'Basic';
    }
    else if ('oauth2' === type || 'openidconnect' === type) {
        out.in = 'header';
        out.name = 'Authorization';
        out.prefix = 'Bearer';
    }
    else if ('apikey' === type) {
        if ('header' === String(out.in).toLowerCase() &&
            'authorization' === String(out.name).toLowerCase()) {
            // Only adopt a prefix the API's prose actually documents; otherwise
            // the apiKey goes in raw (no assumed 'Bearer').
            out.prefix =
                findAuthPrefix(scheme.description) ??
                    findAuthPrefix(def.info?.description) ??
                    '';
        }
    }
    return out;
}
function definedScheme(def, name) {
    const defined = def?.components?.securitySchemes ?? def?.securityDefinitions;
    const scheme = isObject(defined) && hasOwn(defined, name) ? defined[name] : undefined;
    return isObject(scheme) ? scheme : undefined;
}
// A guide scheme marked primary comes first, then the definition's sets, then
// every other guide scheme in key order. A server's set follows when it holds
// a definition scheme no set holds, so the model describes every scheme a
// server names. Of a guide that says what operations require, a scheme one of
// those sets holds is sent as that set says: one marked primary leads with it.
function withGuideSecurity(security, guide, def) {
    const declared = isObject(guide?.security) ? guide.security : {};
    const names = (0, utility_1.sortedKeys)(declared).filter((name) => isObject(declared[name]));
    const primary = names.filter((name) => true === declared[name].primary).slice(0, 1);
    const out = { scheme: {}, requirement: [] };
    const seen = new Set();
    const add = (set, describe) => {
        const key = JSON.stringify(set);
        if (seen.has(key)) {
            return;
        }
        seen.add(key);
        out.requirement.push(set);
        for (const name of set) {
            if (!hasOwn(out.scheme, name)) {
                putOwn(out.scheme, name, describe(name));
            }
        }
    };
    const fromGuide = (name) => guideScheme(def, declared[name]);
    const accepted = security?.requirement ?? [];
    const held = new Set((0, resolved_1.guideRequires)(guide) ? accepted.flat() : []);
    const alone = (name) => !held.has(name);
    for (const name of primary.filter(alone)) {
        add([name], fromGuide);
    }
    for (const set of primaryFirst(accepted, primary.find((name) => held.has(name)))) {
        add(set, (name) => security.scheme[name]);
    }
    for (const name of names.filter(alone)) {
        add([name], fromGuide);
    }
    const described = (name) => hasOwn(out.scheme, name);
    for (const set of serverSets(guide, def)) {
        if (!set.every(described) &&
            set.every((name) => described(name) || null != definedScheme(def, name))) {
            add(set, (name) => describeScheme(def, definedScheme(def, name)));
        }
    }
    return 0 < out.requirement.length ? out : null;
}
function guideScheme(def, entry) {
    if ('hmac' !== entry.type) {
        return describeScheme(def, entry);
    }
    const out = { type: 'hmac' };
    if (isObject(entry.hmac)) {
        out.hmac = (0, struct_1.clone)(entry.hmac);
    }
    return out;
}
function serverSets(guide, def) {
    const servers = isObject(guide?.server) ? guide.server : {};
    const declared = guideDeclares(guide, def);
    return [...new Set((0, utility_1.sortedKeys)(servers)
            .map((name) => servers[name]?.scheme)
            .filter((scheme) => 'string' === typeof scheme))]
        .map((scheme) => setNames(scheme, declared));
}
function guideDeclares(guide, def) {
    const security = isObject(guide?.security) ? guide.security : {};
    return (name) => null != definedScheme(def, name) || hasOwn(security, name);
}
// A name the definition or the guide declares is one scheme, even holding `+`.
function setNames(scheme, declared) {
    return declared(scheme) ? [scheme] : [...new Set(scheme.split(SET_JOIN))].sort();
}
const SET_JOIN = '+';
// The scheme a declared client-credentials flow names gets that exchange; the
// token operation the heuristic finds goes to the primary scheme.
function withExchanges(ctx, def, security, server) {
    for (const name of new Set(security.requirement.flat())) {
        const exchange = declaredExchange(ctx, def, name, server);
        if (null != exchange) {
            security.scheme[name].exchange = exchange;
        }
    }
    const primary = primaryScheme(def);
    if (null == primary || null != security.scheme[primary]?.exchange) {
        return;
    }
    const found = findAuthExchange(def);
    if (null == found) {
        return;
    }
    if (hasOwn(security.scheme, primary)) {
        security.scheme[primary].exchange = found;
    }
    else {
        ctx.warn?.({
            note: 'the token exchange `' + found.method + ' /' + found.path + '` goes to scheme `' +
                primary + '`, which no operation accepts: no exchange is taken from it',
        });
    }
}
// A guide url is read as a definition server's url is, and matches one
// whatever trailing slash either has.
function withGuideServers(servers, guide) {
    const declared = isObject(guide?.server) ? guide.server : {};
    const out = [...servers];
    for (const name of (0, utility_1.sortedKeys)(declared)) {
        const entry = declared[name];
        if ('string' !== typeof entry?.url) {
            continue;
        }
        const braced = singleBraces(entry.url);
        const url = withScheme(braced.url);
        const settings = { name };
        for (const key of ['description', 'scheme']) {
            if ('string' === typeof entry[key]) {
                settings[key] = entry[key];
            }
        }
        let named = false;
        out.forEach((server, i) => {
            if ('string' === typeof server?.url && serverUrlKey(server.url) === serverUrlKey(url)) {
                out[i] = { ...server, ...settings };
                named = true;
            }
        });
        if (!named) {
            const server = { url, ...settings };
            if (0 < braced.names.length) {
                declareVariables(server, braced.names);
            }
            out.push(server);
        }
    }
    return out;
}
function serverUrlKey(url) {
    return url.replace(/\/+$/, '');
}
const HMAC_TOKENS = [
    'method', 'path', 'query', 'host', 'contenttype', 'nonce', 'timestamp', 'bodyhash', 'id',
    'signature',
];
const TEMPLATE_TOKEN_RE = /\{([^{}]*)\}/g;
// Any brace pair holding no brace is a token: a template has no literal braces.
function templateTokens(template) {
    return [...template.matchAll(TEMPLATE_TOKEN_RE)].map((match) => match[1]);
}
function guideError(...parts) {
    return '@voxgig/apidef: guide: ' + parts.join(': ');
}
function tick(name) {
    return '`' + name + '`';
}
// The guide stage fails on these as it does on a schema error. `auth` is the
// build option that declares a GraphQL schema's scheme.
function guideDeclarationErrors(guide, def, auth) {
    const errs = [];
    const security = isObject(guide?.security) ? guide.security : {};
    const servers = isObject(guide?.server) ? guide.server : {};
    const declared = guideDeclares(guide, def);
    const names = (0, utility_1.sortedKeys)(security);
    for (const name of names) {
        const where = 'security scheme ' + tick(name);
        if (null != definedScheme(def, name)) {
            errs.push(guideError(where, 'the definition declares this scheme already'));
        }
        if ('hmac' === security[name]?.type) {
            errs.push(...templateErrors(where, 'value', security[name].hmac?.value));
            errs.push(...templateErrors(where, 'sign', security[name].hmac?.sign));
        }
    }
    const primaries = names.filter((name) => true === security[name]?.primary);
    if (1 < primaries.length) {
        errs.push(guideError('more than one security scheme is primary: ' +
            primaries.map(tick).join(', ')));
    }
    const urls = new Map();
    for (const name of (0, utility_1.sortedKeys)(servers)) {
        const entry = servers[name];
        const where = 'server ' + tick(name);
        if ('string' !== typeof entry?.url) {
            errs.push(guideError(where, 'no url, so it neither names a server of the definition nor adds one'));
        }
        else {
            const key = serverUrlKey(withScheme(entry.url));
            const first = urls.get(key);
            if (null == first) {
                urls.set(key, name);
            }
            else {
                errs.push(guideError(where, 'url ' + tick(entry.url) + ' is also the url of server ' + tick(first)));
            }
        }
        if ('string' === typeof entry?.scheme) {
            errs.push(...serverSchemeErrors(where, entry.scheme, declared));
        }
    }
    const held = guide?.leave?.credential?.except;
    for (const scheme of new Set(Array.isArray(held) ? held : [])) {
        if ('string' === typeof scheme && !declared(scheme)) {
            errs.push(guideError('leave', 'credential', 'scheme ' + tick(scheme) +
                ' is not a security scheme the definition or the guide declares'));
        }
    }
    const option = true === def?.graphql && null != auth ? graphqlScheme(auth) : undefined;
    const required = (0, resolved_1.guideRequires)(guide) ? guide.require.flatMap((req) => schemeSet(req) ?? []) : [];
    for (const scheme of new Set(required)) {
        if (!declared(scheme) && scheme !== option) {
            errs.push(guideError('require', 'scheme ' + tick(scheme) +
                ' is not a security scheme the definition or the guide declares'));
        }
    }
    errs.push(...[...(0, link_1.linkErrors)(guide), ...(0, parts_1.partsErrors)(guide)].map((err) => guideError(err)));
    return errs;
}
// The name of the scheme a build option declares for a GraphQL schema.
function graphqlScheme(auth) {
    return false === auth.active ? undefined : auth.scheme ?? 'apikey';
}
function serverSchemeErrors(where, scheme, declared) {
    if (declared(scheme)) {
        return [];
    }
    if (!scheme.includes(SET_JOIN)) {
        return [guideError(where, 'scheme ' + tick(scheme) +
                ' is not a security scheme the definition or the guide declares')];
    }
    const given = scheme.split(SET_JOIN);
    const errs = [];
    for (const name of new Set(given)) {
        if ('' === name) {
            errs.push(guideError(where, 'scheme ' + tick(scheme) + ' joins an empty name'));
        }
        else if (given.indexOf(name) !== given.lastIndexOf(name)) {
            errs.push(guideError(where, 'scheme ' + tick(scheme) + ' names ' + tick(name) +
                ' more than once'));
        }
        else if (!declared(name)) {
            errs.push(guideError(where, 'scheme ' + tick(scheme) + ' names ' + tick(name) +
                ', which is not a security scheme the definition or the guide declares'));
        }
    }
    return errs;
}
function templateErrors(where, field, template) {
    if ('string' !== typeof template) {
        return [guideError(where, 'hmac.' + field + ' is not a template string')];
    }
    const errs = [];
    for (const token of new Set(templateTokens(template))) {
        if (!HMAC_TOKENS.includes(token)) {
            errs.push(guideError(where, 'hmac.' + field + ' names the unknown token {' + token +
                '}; the tokens are ' + HMAC_TOKENS.slice(0, -1).join(', ') + ' and ' +
                HMAC_TOKENS[HMAC_TOKENS.length - 1]));
        }
        else if ('sign' === field && 'signature' === token) {
            errs.push(guideError(where, 'hmac.sign names {signature}, which only hmac.value may name'));
        }
    }
    return errs;
}
function findAuthExchange(def) {
    const secured = (0, utility_1.specSecuredByDefault)(def);
    if (!secured) {
        return null;
    }
    for (const [pathStr, pdef] of (0, utility_1.sortedEntries)(def.paths ?? {})) {
        for (const [methodName, mdef] of (0, utility_1.sortedEntries)(pdef)) {
            const found = (0, utility_1.authExchangeOp)({ ...mdef, method: methodName.toUpperCase() }, secured);
            if (null != found) {
                const out = {
                    path: String(pathStr).replace(/^\/+/, ''),
                    method: methodName.toUpperCase(),
                    response: found.response,
                };
                // Only when the heuristic actually recognised the credential field.
                // Absent, sdkgen keeps its own documented default rather than
                // carrying a guess that reads like a fact.
                if (null != found.request) {
                    out.request = found.request;
                }
                return out;
            }
        }
    }
    return null;
}
// A declared client-credentials flow outranks the heuristic exchange.
function declaredExchange(ctx, def, schemeName, server) {
    const flow = clientCredentialsFlow(securitySchemes(def)[schemeName]);
    if (null == flow) {
        return null;
    }
    const tokenUrl = 'string' === typeof flow.tokenUrl ? flow.tokenUrl.trim() : '';
    const target = tokenTarget(tokenUrl, server);
    if (null == target) {
        ctx.warn?.({
            note: 'oauth2 scheme `' + schemeName + '` declares a client-credentials flow ' +
                ('' === tokenUrl ? 'with no token URL' :
                    'whose token URL `' + tokenUrl + '` resolves to neither a path under the server URL `' +
                        serverUrl(server) + '` nor an absolute http(s) URL, with every variable filled') +
                ': no exchange is taken from it',
        });
        return null;
    }
    const scopes = [];
    for (const name of requiredScopes(def, schemeName)) {
        if (declaresScope(flow, name)) {
            scopes.push(name);
        }
        else {
            ctx.warn?.({
                note: 'oauth2 scheme `' + schemeName + '` is required with scope `' + name +
                    '`, which its client-credentials flow does not declare: the exchange does not request it',
            });
        }
    }
    const scope = scopes.join(' ');
    return {
        grant: 'client_credentials',
        method: 'POST',
        response: 'access_token',
        ...('' === scope ? {} : { scope }),
        ...target,
    };
}
// OpenAPI keeps the flow under `flows`; a Swagger definition marks it `application`.
function clientCredentialsFlow(scheme) {
    if (!isObject(scheme) || 'string' !== typeof scheme.type ||
        'oauth2' !== scheme.type.toLowerCase()) {
        return null;
    }
    if (isObject(scheme.flows)) {
        return isObject(scheme.flows.clientCredentials) ? scheme.flows.clientCredentials : null;
    }
    return 'application' === scheme.flow ? scheme : null;
}
// A map given by reference keeps the resolver's `$ref` or `x-ref` key.
function declaresScope(flow, name) {
    return isObject(flow.scopes) && '$ref' !== name && 'x-ref' !== name &&
        Object.prototype.hasOwnProperty.call(flow.scopes, name);
}
// The scopes each security list names for the scheme, read as
// resolveSecurity reads the lists, so an operation the guide switches off
// still counts.
function requiredScopes(def, schemeName) {
    const opsecurity = operationSecurity(def);
    const scopes = new Set();
    for (const reqs of 0 < opsecurity.length ? opsecurity : [def.security]) {
        if (!Array.isArray(reqs))
            continue;
        for (const req of reqs) {
            const named = isObject(req) && Object.prototype.hasOwnProperty.call(req, schemeName) ?
                req[schemeName] : undefined;
            if (!Array.isArray(named))
                continue;
            for (const scope of named) {
                if ('string' === typeof scope && '' !== scope) {
                    scopes.add(scope);
                }
            }
        }
    }
    return [...scopes].sort();
}
function serverUrl(server) {
    return isObject(server) && 'string' === typeof server.url ? server.url : '';
}
const URL_AUTHORITY_RE = /^([A-Za-z][A-Za-z0-9+.-]*:|\{[^{}]+\}:)?\/\/[^/?#]*/;
const ORIGIN_RE = /^([A-Za-z][A-Za-z0-9+.-]*:|\{[^{}]+\}:)?\/\/([^/?#]*)$/;
const DIGITS_RE = /^[0-9]+$/;
const DEFAULT_PORTS = { 'http:': '80', 'https:': '443' };
const URI_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const HTTP_URL_RE = /^[Hh][Tt][Tt][Pp][Ss]?:\/\/[^/?#]/;
const SERVER_VARIABLE_RE = /\{([^{}]+)\}/g;
const BRACE_RE = /[{}]/;
// A path under the server URL, else an absolute http(s) URL, once each server
// variable takes its default; a variable left in either refuses it.
function tokenTarget(tokenUrl, server) {
    const variables = isObject(server) ? server.variables : undefined;
    const ref = withDefaults(tokenUrl.trim(), variables);
    if ('' === ref) {
        return null;
    }
    const base = withDefaults(serverUrl(server).trim(), variables);
    const target = resolveReference(base, ref);
    const path = pathUnder(target, base);
    if (null != path) {
        return BRACE_RE.test(path) ? null : { path };
    }
    if (!HTTP_URL_RE.test(target) || BRACE_RE.test(target)) {
        return null;
    }
    const colon = target.indexOf(':');
    return { url: asciiLower(target.slice(0, colon)) + target.slice(colon) };
}
function withDefaults(url, variables) {
    return url.replace(SERVER_VARIABLE_RE, (whole, name) => {
        const variable = isObject(variables) &&
            Object.prototype.hasOwnProperty.call(variables, name) ? variables[name] : undefined;
        const value = isObject(variable) ? variable.default : undefined;
        return 'string' === typeof value && '' !== value ? value : whole;
    });
}
// An OpenAPI operation's own servers replace its path item's. A level counts
// only when it holds a server with a URL. Swagger 2 has neither level.
function pointServers(def, path, method, warn) {
    const item = def?.paths?.[path];
    if (null != def?.swagger || !isObject(item)) {
        return undefined;
    }
    const op = item[String(method).toLowerCase()];
    const levels = [
        [isObject(op) ? op.servers : undefined, tick(String(method).toUpperCase() + ' ' + path)],
        [item.servers, 'path ' + tick(path)],
    ];
    for (const [servers, where] of levels) {
        const read = (Array.isArray(servers) ? servers : [])
            .map((server) => pointServer(server, where, warn))
            .filter((server) => null != server);
        if (0 < read.length) {
            return read;
        }
    }
    return undefined;
}
// Read as a server of `info.servers` is, then each variable at its default;
// `template` keeps the URL as declared where a default changed it.
function pointServer(server, where, warn) {
    const given = isObject(server) && 'string' === typeof server.url ? server.url.trim() : '';
    if ('' === given) {
        return undefined;
    }
    const braced = singleBraces(given);
    const out = { url: braced.url };
    const description = stringifyInfoScalars(server.description);
    if ('string' === typeof description) {
        out.description = description;
    }
    if (isObject(server.variables)) {
        out.variables = stringifyInfoScalars(server.variables);
    }
    if (0 < braced.names.length) {
        declareVariables(out, braced.names);
    }
    const template = withScheme(out.url);
    out.url = withScheme(withDefaults(out.url, out.variables));
    if (template !== out.url) {
        out.template = template;
    }
    const left = [...new Set([...out.url.matchAll(SERVER_VARIABLE_RE)].map((m) => m[1]))];
    if (0 < left.length) {
        warn?.('server URL ' + tick(given) + ' of ' + where + ' has no default for ' +
            left.map(tick).join(', ') + ': taken as ' + tick(out.url));
    }
    return out;
}
// The origin is the scheme and authority, or a leading variable standing for
// them as it does in a server URL.
function splitUrl(url) {
    const lead = LEADING_VARIABLE_RE.exec(url);
    const origin = URL_AUTHORITY_RE.exec(url)?.[0] ?? (null == lead ? '' : '{' + lead[1] + '}');
    const rest = url.slice(origin.length);
    const at = rest.search(/[?#]/);
    return at < 0 ? { origin, path: rest, suffix: '' } :
        { origin, path: rest.slice(0, at), suffix: rest.slice(at) };
}
// RFC 3986, section 5.2.2.
function resolveReference(base, ref) {
    const r = splitUrl(ref);
    if ('' === r.origin && URI_SCHEME_RE.test(ref)) {
        return ref;
    }
    const b = splitUrl(base);
    let origin = r.origin;
    let path = r.path;
    if (origin.startsWith('//')) {
        origin = (URI_SCHEME_RE.exec(b.origin)?.[0] ?? 'https:') + origin;
    }
    else if ('' === origin) {
        origin = b.origin;
        path = '' === r.path ? b.path : r.path.startsWith('/') ? r.path :
            '' !== b.origin && '' === b.path ? '/' + r.path :
                b.path.slice(0, b.path.lastIndexOf('/') + 1) + r.path;
    }
    return origin + removeDotSegments(path) + r.suffix;
}
// RFC 3986, section 5.2.4.
function removeDotSegments(path) {
    let input = path;
    let output = '';
    const dropLast = () => output.slice(0, Math.max(0, output.lastIndexOf('/')));
    while ('' !== input) {
        if (input.startsWith('../')) {
            input = input.slice(3);
        }
        else if (input.startsWith('./') || input.startsWith('/./')) {
            input = input.slice(2);
        }
        else if ('/.' === input) {
            input = '/';
        }
        else if (input.startsWith('/../')) {
            input = input.slice(3);
            output = dropLast();
        }
        else if ('/..' === input) {
            input = '/';
            output = dropLast();
        }
        else if ('.' === input || '..' === input) {
            input = '';
        }
        else {
            const next = input.indexOf('/', 1);
            const end = next < 0 ? input.length : next;
            output += input.slice(0, end);
            input = input.slice(end);
        }
    }
    return output;
}
function pathUnder(target, base) {
    const b = splitUrl(base);
    const t = splitUrl(target);
    if ('' !== b.suffix || originKey(b.origin) !== originKey(t.origin)) {
        return null;
    }
    const prefix = b.path.replace(/\/+$/, '') + '/';
    if (!t.path.startsWith(prefix)) {
        return null;
    }
    const path = t.path.slice(prefix.length).replace(/^\/+/, '');
    return '' === path ? null : path + t.suffix;
}
// RFC 3986, sections 6.2.2.1 and 6.2.3: the scheme and host without case,
// and a port as the number it names, dropped when empty or the default.
function originKey(origin) {
    const parts = ORIGIN_RE.exec(origin);
    if (null == parts) {
        return asciiLower(origin);
    }
    const scheme = asciiLower(parts[1] ?? '');
    const authority = parts[2];
    const at = authority.lastIndexOf('@');
    const hostport = authority.slice(at + 1);
    const bracket = hostport.startsWith('[') ? hostport.indexOf(']') : -1;
    const colon = hostport.indexOf(':', bracket + 1);
    const host = colon < 0 ? hostport : hostport.slice(0, colon);
    let port = colon < 0 ? '' : hostport.slice(colon + 1);
    if (DIGITS_RE.test(port)) {
        port = port.replace(/^0+(?=.)/, '');
    }
    return scheme + '//' + authority.slice(0, at + 1) + asciiLower(host) +
        ('' === port || DEFAULT_PORTS[scheme] === port ? '' : ':' + port);
}
function asciiLower(text) {
    return text.replace(/[A-Z]/g, (c) => c.toLowerCase());
}
function findAuthPrefix(text) {
    if ('string' !== typeof text || '' === text) {
        return null;
    }
    const explicit = text.match(/Authorization:[ \t]*([A-Za-z][A-Za-z0-9._-]{0,14})[ \t]+(?:<[^>\n]+>|\{[^}\n]+\}|\$[A-Za-z_][A-Za-z0-9_]*|[Yy][Oo][Uu][Rr][A-Za-z0-9_-]*|[A-Za-z0-9._~+/=-]{8,})/);
    if (null != explicit) {
        return explicit[1];
    }
    const example = text.match(/(?:example|e\.g\.)[:\s][^\n]{0,20}?\b(Bearer|OAuth2?|Token|Basic)\b[ \t]+(?:<[^>\n]+>|\{[^}\n]+\}|[A-Za-z0-9._~+/=-]{6,})/i);
    if (null != example) {
        return canonAuthScheme(example[1]);
    }
    const named = text.match(/\b(Bearer|OAuth2?|Token|Basic)\b[ \t]+(?:scheme|authentication|auth\b|credentials?)/i);
    if (null != named) {
        return canonAuthScheme(named[1]);
    }
    return null;
}
function canonAuthScheme(word) {
    const w = word.toLowerCase();
    if (w.startsWith('oauth'))
        return 'OAuth';
    if ('bearer' === w)
        return 'Bearer';
    if ('token' === w)
        return 'Token';
    if ('basic' === w)
        return 'Basic';
    return word;
}
function specDeclaresAuth(def) {
    if (null == def || 'object' !== typeof def)
        return false;
    const nonEmptyObj = (v) => null != v && 'object' === typeof v && Object.keys(v).length > 0;
    if (nonEmptyObj(def.components?.securitySchemes))
        return true;
    if (nonEmptyObj(def.securityDefinitions))
        return true;
    // `[{}]` asks for nothing.
    const names = (security) => Array.isArray(security) && security.some(nonEmptyObj);
    if (names(def.security))
        return true;
    const paths = def.paths;
    if (paths && 'object' === typeof paths) {
        for (const pathItem of Object.values(paths)) {
            if (null == pathItem || 'object' !== typeof pathItem)
                continue;
            for (const op of Object.values(pathItem)) {
                if (op && 'object' === typeof op && names(op.security)) {
                    return true;
                }
            }
        }
    }
    return false;
}
// A guide entry counts as a scheme when withGuideSecurity reads it as one.
function declaresScheme(def, guide) {
    const declared = isObject(guide?.security) ? guide.security : {};
    return specDeclaresAuth((0, resolved_1.guidedDef)(def, guide)) || Object.values(declared).some(isObject);
}
function stringifyInfoScalars(node) {
    if (null == node)
        return node;
    if (Array.isArray(node))
        return node.map(stringifyInfoScalars);
    if ('object' === typeof node) {
        const out = {};
        for (const [k, v] of Object.entries(node)) {
            out[k] = stringifyInfoScalars(v);
        }
        return out;
    }
    if ('number' === typeof node || 'boolean' === typeof node) {
        return String(node);
    }
    return node;
}
//# sourceMappingURL=top.js.map