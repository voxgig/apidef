"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.flowTransform = void 0;
const jostraca_1 = require("jostraca");
const utility_1 = require("../utility");
const flowstep_1 = require("./flowstep");
const parts_1 = require("./parts");
const types_1 = require("../types");
const flowTransform = async function (ctx) {
    const { apimodel, guide } = ctx;
    const kit = apimodel.main[types_1.KIT];
    let msg = '';
    (0, jostraca_1.each)(guide.entity, (guideEntity, entname) => {
        if (!(0, utility_1.guideActive)(guideEntity))
            return;
        ctx.log.debug({ point: 'guide-flow', note: entname });
        const modelent = kit.entity[entname];
        const basicflow = {
            name: 'Basic' + (0, utility_1.nom)(modelent, 'Name') + 'Flow',
            entity: entname,
            kind: 'basic',
            step: [],
        };
        kit.flow[basicflow.name] = basicflow;
        msg += basicflow.name + ' ';
        if ((0, flowstep_1.hasFileSteps)((0, parts_1.withoutParts)(kit.entity, modelent))) {
            const fileflow = {
                name: 'File' + (0, utility_1.nom)(modelent, 'Name') + 'Flow',
                entity: entname,
                kind: 'file',
                step: [],
            };
            kit.flow[fileflow.name] = fileflow;
            msg += fileflow.name + ' ';
        }
    });
    return { ok: true, msg };
};
exports.flowTransform = flowTransform;
//# sourceMappingURL=flow.js.map