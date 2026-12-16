import type { ApiDefOptions, ApiDefResult } from './types';
import { KIT } from './types';
import { parse } from './parse';
import { nom, formatJSONIC, depluralize, sanitizeSlug, slugToPascalCase, getModelPath, VALID_CANON, CANON_ONE } from './utility';
import { operationFacts, operationIndex, resolvedSpec } from './resolved';
import type { OperationFacts, OperationSelector, ResolvedSpec } from './resolved';
import { gcAreaFiles, gcEntityFiles } from './builder/entity/entity';
import { gcFlowFiles } from './builder/flow';
declare function warningsFileText(history: any[]): string;
declare function ApiDef(opts: ApiDefOptions): {
    generate: (spec: any) => Promise<ApiDefResult>;
};
declare namespace ApiDef {
    var makeBuild: (opts: ApiDefOptions) => Promise<{
        (model: any, build: any, _ctx: any): Promise<any>;
        step: string;
    }>;
}
export type { ApiDefOptions, };
export type { PathDef, MethodDef, ServerDef, ServerVariableDef, ParameterDef, SchemaDef, } from './def';
export type { CmpDesc, BasicMethodDesc, MethodDesc, MethodEntityDesc, EntityDesc, EntityPathDesc, PathDesc, OpDesc, } from './desc';
export type { OpName, ArgKind, NamesCluster, RelationKind, ModelRelationLink, ModelEntityRelations, ModelArea, ModelOpMap, ModelFieldOp, ModelField, ModelArg, ModelPoint, ModelServer, BodyKind, ModelBodyField, ModelBody, ModelOp, ModelEntity, Model, ModelEntityFlow, ModelEntityFlowStep, ModelEntityFlowStepInput, ModelEntityFlowStepValidator, ModelEntityFlowStepSpec, ModelFlowFile, } from './model';
export type { Credential, CredentialCounts, } from './credential';
export { KIT, ApiDef, gcEntityFiles, gcAreaFiles, gcFlowFiles, warningsFileText, parse, formatJSONIC, depluralize, sanitizeSlug, slugToPascalCase, getModelPath, nom, VALID_CANON, CANON_ONE, operationFacts, operationIndex, resolvedSpec, };
export type { OperationSelector, OperationFacts, ResolvedSpec, };
