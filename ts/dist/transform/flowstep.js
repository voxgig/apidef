"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.flowstepTransform = void 0;
exports.fileContent = fileContent;
exports.hasFileSteps = hasFileSteps;
const jostraca_1 = require("jostraca");
const struct_1 = require("@voxgig/struct");
const utility_1 = require("../utility");
function isEntityIdParam(point, param, opname) {
    if ('id' === param?.n)
        return true;
    const renameMap = point?.r?.param;
    if (renameMap && param?.n) {
        const camel = (0, jostraca_1.lcf)((0, jostraca_1.camelify)(param.n));
        if ('id' === renameMap[camel])
            return true;
    }
    if ('update' === opname || 'patch' === opname || 'load' === opname || 'remove' === opname) {
        const segments = point?.s || [];
        let last = null;
        for (const s of segments) {
            if (null != s?.var)
                last = s.var;
        }
        if (last && last === param?.n)
            return true;
    }
    return false;
}
const parts_1 = require("./parts");
const types_1 = require("../types");
const flowstepTransform = async function (ctx) {
    const { apimodel, guide } = ctx;
    const kit = apimodel.main[types_1.KIT];
    let msg = '';
    (0, jostraca_1.each)(kit.flow, (flow, flowname) => {
        ctx.log.debug({ point: 'flowstep', note: flowname });
        const ent = kit.entity[flow.entity];
        const opmap = ent.op;
        const ref01 = ent.name + '_ref01';
        if ('file' === flow.kind) {
            const files = (0, parts_1.withoutParts)(kit.entity, ent);
            fileSteps(files.op, flow, files, ref01);
            msg += flowname + ' ';
            return;
        }
        createStep(opmap, flow, ent, { input: { ref: ref01 } });
        listStep(opmap, flow, ent, { valid: [{ apply: 'ItemExists', def: { ref: ref01 } }] });
        // The patch writes the update's mark, so the load reads back one mark.
        const mark01 = 'Mark01-' + ref01;
        updateStep(opmap, flow, ent, markArgs(ent, opmap.update, ref01, '_up0', mark01));
        patchStep(opmap, flow, ent, markArgs(ent, opmap.patch, ref01, '_pt0', mark01));
        loadStep(opmap, flow, ent, {
            input: {
                ref: ref01,
                suffix: '_dt0',
                srcdatavar: ref01 + '_data'
            },
            valid: markOff(flow) ? [] : [{
                    apply: 'TextFieldMark',
                    def: { mark: mark01 }
                }]
        });
        // A remove runs only on the record the flow's own create made.
        const created = stepOn(flow, 'create');
        removeStep(opmap, flow, ent, {
            input: { ref: ref01, suffix: '_rm0' },
            active: created,
        });
        // The "removed item is gone" verify LIST only makes sense after a real
        // remove step, so it follows that step on or off.
        if (null != opmap.remove && null != opmap.create) {
            listStep(opmap, flow, ent, {
                input: { suffix: '_rt0' },
                valid: [{ apply: 'ItemNotExists', def: { ref: ref01 } }],
                active: stepOn(flow, 'remove'),
            });
        }
        msg += flowname + ' ';
    });
    return { ok: true, msg };
};
exports.flowstepTransform = flowstepTransform;
// A basic step moves a JSON record; a point whose request or response body is
// anything else waits, switched off, for steps that move files.
function newFlowStep(opname, args, point) {
    const step = {
        o: opname,
        i: args.input ?? {},
        m: args.match ?? {},
        d: args.data ?? {},
        s: args.spec ?? [],
        v: args.valid ?? [],
    };
    if (false === args.active || !recordPoint(point)) {
        step.a = false;
    }
    return step;
}
function recordPoint(point) {
    return [point?.rb, point?.rs].every((body) => null == body || 'json' === body.kind);
}
function stepOn(flow, opname) {
    const step = flow.step.find((step) => opname === step.o);
    return null != step && false !== step.a;
}
function stepOff(flow, opname) {
    const step = flow.step.find((step) => opname === step.o);
    return false === step?.a;
}
// The load checks no mark when the update or patch step is off and neither is on.
function markOff(flow) {
    return (stepOff(flow, 'update') || stepOff(flow, 'patch')) &&
        !stepOn(flow, 'update') && !stepOn(flow, 'patch');
}
// A step calls the op without an action, so it reads the point that call
// reaches: the last plain point, the most generic as points sort the most
// specific first.
function plainPoint(points) {
    const all = points ?? [];
    for (let i = all.length - 1; 0 <= i; i--) {
        if (null == all[i]?.q?.$action) {
            return all[i];
        }
    }
    return (0, struct_1.getelem)(all, -1);
}
// The parameters a step gives a value: a path's all fill it, while a GraphQL argument may be
// optional, such as a list's `after` or its filter.
function stepParams(point) {
    return (point?.g?.params ?? []).filter((param) => 'graphql' !== point.k || false !== param.r);
}
// Reverse-lookup: given a point with rename.param like {spaceId: 'id'} or
// {space_id: 'id'}, return the snake_case ORIGINAL name (e.g. 'space_id') of
// any param whose URL placeholder is now `{id}`. Returns null when no
// rename-to-id is recorded — the literal `id` then represents the entity's
// own id and createStep should skip it.
function originalSnakeNameOfRenamedId(point) {
    const renameMap = point?.r?.param || {};
    for (const [src, dst] of Object.entries(renameMap)) {
        if ('id' === dst) {
            const srcStr = String(src);
            // Already snake_case? Use as-is. Otherwise convert to snake form.
            return srcStr.includes('_') ? srcStr : (srcStr.replace(/[A-Z]/g, m => '_' + m.toLowerCase()).replace(/^_/, ''));
        }
    }
    return null;
}
const createStep = (opmap, flow, ent, args) => {
    if (null != opmap.create) {
        const point = plainPoint(opmap.create.points);
        const step = newFlowStep('create', args, point);
        fillCreateMatch(opmap, point, step, args);
        flow.step.push(step);
    }
};
function fillCreateMatch(opmap, point, step, args) {
    (0, jostraca_1.each)(stepParams(point), (param) => {
        if ('id' === param.n) {
            const origName = originalSnakeNameOfRenamedId(point);
            if (origName) {
                step.m[origName] = args.input?.[origName] ?? origName.replace(/_id/, '') + '01';
            }
            // If there's no rename-from, this is genuinely the entity's id — skip
            // (the create call generates it).
            return;
        }
        step.m[param.n] = args.input?.[param.n] ?? param.n.replace(/_id/, '') + '01';
    });
    seedRelatedOpParams(opmap, point, step);
}
function seedRelatedOpParams(opmap, createPoint, step) {
    const otherOps = ['list', 'load', 'update', 'patch', 'remove'];
    for (const opname of otherOps) {
        const op = opmap[opname];
        if (!op?.points)
            continue;
        // A GraphQL server refuses an input that holds a name it does not declare, so a create
        // sends only what the flow's own steps look the record up by.
        for (const point of 'graphql' === createPoint?.k ? [plainPoint(op.points)] : op.points) {
            for (const param of stepParams(point)) {
                if (!param?.n)
                    continue;
                if (isEntityIdParam(point, param, opname))
                    continue;
                if (step.m[param.n] !== undefined)
                    continue;
                if ('id' === param.n)
                    continue;
                step.m[param.n] =
                    param.n.replace(/_id/, '') + '01';
            }
        }
    }
}
const listStep = (opmap, flow, ent, args) => {
    if (null != opmap.list) {
        const point = plainPoint(opmap.list.points);
        const step = newFlowStep('list', args, point);
        (0, jostraca_1.each)(stepParams(point), (param) => {
            if ('id' === param.n) {
                const origName = originalSnakeNameOfRenamedId(point);
                if (origName) {
                    step.m[origName] = args.input?.[origName] ?? origName.replace(/_id/, '') + '01';
                }
                return;
            }
            step.m[param.n] = args.input?.[param.n] ?? param.n.replace(/_id/, '') + '01';
        });
        flow.step.push(step);
    }
};
function changeStep(opname) {
    return (opmap, flow, ent, args) => {
        if (null != opmap[opname]) {
            const point = plainPoint(opmap[opname].points);
            const step = newFlowStep(opname, args, point);
            (0, jostraca_1.each)(stepParams(point), (param) => {
                if (isEntityIdParam(point, param, opname)) {
                    // Entity's own id — supplied at test time via the loaded/created
                    // entity's id field, not as a separate body parameter. Skip.
                    return;
                }
                step.d[param.n] = args.input?.[param.n] ?? param.n.replace(/_id/, '') + '01';
            });
            flow.step.push(step);
        }
    };
}
const updateStep = changeStep('update');
const patchStep = changeStep('patch');
function markArgs(ent, op, ref, suffix, mark) {
    return {
        input: {
            ref,
            textfield: markField(ent, op, mark)?.n,
            suffix,
            srcdatavar: ref + '_data',
        },
        spec: [{
                apply: 'TextFieldMark',
                def: { mark },
            }],
    };
}
const loadStep = (opmap, flow, ent, args) => {
    if (null != opmap.load) {
        const point = plainPoint(opmap.load.points);
        const step = newFlowStep('load', args, point);
        (0, jostraca_1.each)(stepParams(point), (param) => {
            if (isEntityIdParam(point, param, 'load')) {
                step.m.id = args.input?.id ?? ent.name + '01';
            }
            else {
                step.m[param.n] = args.input?.[param.n] ?? param.n.replace(/_id/, '') + '01';
            }
        });
        flow.step.push(step);
    }
};
const removeStep = (opmap, flow, ent, args) => {
    // A REMOVE must operate on an entity the flow itself CREATEd — never on
    // pre-existing data. If the entity has no create op (e.g. merchant), emit
    // no remove step at all; a create-less remove would delete real records in
    // live mode and makes no sense as a self-contained CRUD test.
    if (null != opmap.remove && null != opmap.create) {
        const point = plainPoint(opmap.remove.points);
        const step = newFlowStep('remove', args, point);
        (0, jostraca_1.each)(stepParams(point), (param) => {
            if (isEntityIdParam(point, param, 'remove')) {
                step.m.id = args.input?.id ?? ent.name + '01';
            }
            else {
                step.m[param.n] = args.input?.[param.n] ?? param.n.replace(/_id/, '') + '01';
            }
        });
        flow.step.push(step);
    }
};
// The names of fields that hold a person's words, which a server seldom checks.
const WORDS = ['description', 'summary', 'title', 'subtitle', 'note', 'comment', 'message', 'text',
    'body', 'content', 'label', 'name'];
const SECRET = /secret|passw|token|credential|api_?key|private_?key/i;
// The points a step on a known record may reach: each without an action that takes the
// record's id, or, where none does, the one a call without arguments reaches.
function recordPoints(points) {
    const keyed = (points ?? []).filter((point) => null == point?.q?.$action &&
        (point?.g?.params ?? []).some((param) => 'id' === param.n));
    return 0 < keyed.length ? keyed : [plainPoint(points) ?? {}];
}
// The text field that an update writes a mark into, and that a live test then reads back:
// one that each point the update may reach takes, without rules for its text, long enough
// for the mark, a separator and a time in milliseconds, and that each point the update or a
// load may reach gives back. A point that doesn't declare it leaves the entity's own field.
function markField(ent, op, mark) {
    const paramNames = new Set((op?.points ?? [])
        .flatMap((pt) => (pt?.g?.params ?? []).map((p) => p?.n)));
    const identity = identityFields(ent);
    const writes = recordPoints(op?.points);
    const reads = [...writes, ...recordPoints(ent.op.load?.points)];
    const free = (name) => writes.every(({ text$ }) => null == text$ || mark.length + 14 <= (text$[name] ?? 0)) &&
        reads.every(({ answer$ }) => null == answer$ || answer$.has(name));
    const fields = Object.keys(ent.fields).sort().map(n => ent.fields[n]).filter((field) => '`$STRING`' === (0, utility_1.nonNullType)(field.t) && true !== identity[field.n] && true !== field.ro &&
        null == field.fo && !paramNames.has(field.n) && !SECRET.test(field.n) && free(field.n));
    return fields.find((field) => field.n === WORDS.find((name) => fields.some((f) => name === f.n))) ??
        fields[0];
}
// The fields holding the record's identity, which a mark would overwrite: `id`,
// the identity field, each composite part, and each record field a part is
// read from.
function identityFields(ent) {
    const out = { id: true };
    const id = ent.id;
    if (null != id?.field) {
        out[id.field] = true;
    }
    for (const part of (Array.isArray(id?.parts) ? id.parts : [])) {
        out[part] = true;
    }
    for (const where of Object.values(id?.from ?? {})) {
        if (!String(where).includes('.')) {
            out[String(where)] = true;
        }
    }
    return out;
}
// Content is described, never carried; docs/reference/model.md states the rule.
const FILE_BYTES = 512;
const FILE_TEXT = 192;
// The ops that write a slot, in the order the generator chooses among them.
const SLOT_WRITERS = ['update', 'patch', 'create'];
function fileContent(content, size, seed) {
    const n = 'text' === content ? 96 : 256;
    const ks = Array.from({ length: size }, (_, i) => (seed + 7 * Math.floor(i / 2)) % n);
    return 'text' === content ?
        ks.map((k) => 95 === k ? '\n' : String.fromCharCode(32 + k)).join('') :
        Uint8Array.from(ks);
}
function livePoints(opmap, opname) {
    return (opmap?.[opname]?.points ?? []).filter((point) => false !== point?.a);
}
function actionOf(point) {
    return null == point?.q?.$action ? '' : String(point.q.$action);
}
// Slots as sdkgen derives them, then the raw bodies no slot takes: text, and
// bytes the plain point sends where the entity has no unnamed slot.
function fileWays(ent) {
    const opmap = ent.op ?? {};
    const slots = {};
    const bodies = {};
    const way = (into, via, action, content) => (into[action] = into[action] ?? { via, action, content });
    for (const point of livePoints(opmap, 'load')) {
        if ('raw' !== point?.rs?.kind)
            continue;
        const action = actionOf(point);
        const found = true === point.rs.binary ?
            way(slots, 'slot', action, 'bytes') : way(bodies, 'body', action, 'text');
        found.read = found.read ?? point;
    }
    for (const opname of SLOT_WRITERS) {
        for (const point of livePoints(opmap, opname)) {
            if ('raw' !== point?.rb?.kind)
                continue;
            const action = actionOf(point);
            const binary = true === point.rb.binary;
            const found = binary && ('' !== action || null != slots['']) ?
                way(slots, 'slot', action, 'bytes') :
                way(bodies, 'body', action, binary ? 'bytes' : 'text');
            if (null == found.write) {
                found.write = point;
                found.writeop = opname;
                found.content = binary ? 'bytes' : found.content;
            }
        }
    }
    return [
        ...(0, utility_1.sortedKeys)(slots).map((action) => slots[action]),
        ...(0, utility_1.sortedKeys)(bodies).map((action) => bodies[action]),
    ];
}
function binaryFields(point) {
    const body = point?.rb;
    if ('multipart' !== body?.kind && 'form' !== body?.kind)
        return [];
    return (body.fields ?? []).filter((field) => true === field?.binary)
        .map((field) => String(field.name));
}
// The points other than the plain create whose multipart or form body carries a file.
function fieldPoints(opmap, create) {
    return SLOT_WRITERS.flatMap((opname) => livePoints(opmap, opname)
        .filter((point) => point !== create && 0 < binaryFields(point).length)
        .map((point) => ({ opname, point })));
}
// A file flow exercises what moves bytes or text; a session's append is its dialect's.
function hasFileSteps(ent) {
    if (null != ent.session && 'parts' !== ent.session.dialect)
        return false;
    const opmap = ent.op ?? {};
    const create = null == opmap.create ? undefined : plainPoint(opmap.create.points);
    return 0 < fileWays(ent).length || 0 < fieldPoints(opmap, create).length ||
        (null != create && false !== create.a && 0 < binaryFields(create).length);
}
// Create the record, move each file and text body in and out of it, remove it.
// A write needs the record the flow created; a read without a write before it
// checks only that content arrives.
function fileSteps(opmap, flow, ent, ref) {
    const ways = fileWays(ent);
    let seed = 0;
    let tf = 0;
    // A transfer names the record as its own operation does.
    const transfer = (opname, point, f, on) => {
        const step = {
            o: opname, i: { ref, suffix: '_tf' + (tf++) }, m: {}, d: {}, s: [], v: [], f,
        };
        (0, jostraca_1.each)(stepParams(point), (param) => {
            if (isEntityIdParam(point, param, opname)) {
                step.m.id = ent.name + '01';
            }
            else {
                step.m[param.n] = param.n.replace(/_id/, '') + '01';
            }
        });
        if (!on)
            step.a = false;
        flow.step.push(step);
    };
    const put = (via, action, content, size, field) => ({
        via, action, ...(null == field ? {} : { field }), dir: 'put', content, size, seed: ++seed,
    });
    // A read compares with what the flow wrote, when it wrote content of that kind.
    const get = (way, written) => {
        const content = 'slot' === way.via ? 'bytes' : 'text';
        transfer('load', way.read, [{
                via: way.via, action: way.action, dir: 'get', content,
                ...(content !== written?.content ? {} : { size: written.size, seed: written.seed }),
            }], true);
    };
    const sizeOf = (point, content) => {
        const max = point?.bn?.max;
        const size = 'text' === content ? FILE_TEXT : FILE_BYTES;
        return Number.isSafeInteger(max) && 0 <= max && max < size ? max : size;
    };
    const slotRead = (name) => ways.find((way) => 'slot' === way.via && name === way.action && null != way.read);
    let created = false;
    const create = null == opmap.create ? undefined : plainPoint(opmap.create.points);
    const atCreate = ways.find((way) => null != create && create === way.write);
    if (null != create) {
        // An action is no plain create: the flow cannot make its record with one.
        const action = actionOf(create);
        created = '' === action && (null == create.rs || 'json' === create.rs.kind);
        const step = { o: 'create', i: { ref }, m: {}, d: {}, s: [], v: [] };
        fillCreateMatch(opmap, create, step, {});
        // The create's own raw body, whichever point its way prefers as writer.
        const binary = true === create.rb?.binary;
        const own = 'raw' !== create.rb?.kind ? undefined : ways.find((way) => action === way.action &&
            way.via === (binary && ('' !== action || null != slotRead('')) ? 'slot' : 'body'));
        const content = binary ? 'bytes' : 'text';
        const f = null != own ? [put(own.via, action, content, sizeOf(create, content))] :
            binaryFields(create).map((field) => put('field', action, 'bytes', FILE_BYTES, field));
        if (0 < f.length)
            step.f = f;
        if (!created || f.some((file) => (file.size ?? 0) < 1))
            step.a = false;
        created = created && false !== step.a;
        flow.step.push(step);
        for (const file of f) {
            const way = null != own ? (null == own.read ? undefined : own) : slotRead(file.field);
            if (null != way)
                get(way, created ? file : undefined);
        }
    }
    for (const { opname, point } of fieldPoints(opmap, create)) {
        const f = binaryFields(point).map((field) => put('field', actionOf(point), 'bytes', FILE_BYTES, field));
        transfer(opname, point, f, created);
        for (const file of f) {
            const way = slotRead(file.field);
            if (null != way)
                get(way, created ? file : undefined);
        }
    }
    for (const way of ways) {
        if (way === atCreate)
            continue;
        let written;
        if (null != way.write) {
            const file = put(way.via, way.action, way.content, sizeOf(way.write, way.content));
            const on = created && 0 < (file.size ?? 0);
            transfer(way.writeop, way.write, [file], on);
            written = on ? file : undefined;
        }
        if (null != way.read)
            get(way, written);
    }
    if (null != opmap.create) {
        removeStep(opmap, flow, ent, { input: { ref, suffix: '_rm0' }, active: created });
    }
}
//# sourceMappingURL=flowstep.js.map