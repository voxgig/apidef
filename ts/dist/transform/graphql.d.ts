import type { Transform } from '../transform';
import type { ModelPoint, ModelGraphqlVar } from '../model';
declare function documentName(entname: string, opname: string, action?: string): string;
declare function selectionFields(typeName: string, def: any): string[];
type GqlDecl = {
    name: string;
    type: string;
    gqltype: string;
    reqd: boolean;
    deflt?: any;
};
declare function valueType(decl: GqlDecl, def: any): string | undefined;
declare function mustHave(decl: GqlDecl): boolean;
declare function requestFields(mpoint: ModelPoint, def: any): GqlDecl[] | undefined;
declare function buildVars(fielddef: any, def: any, optype: string, renames?: Record<string, any>): ModelGraphqlVar[];
declare function renderDoc(opname: string, optype: string, field: string, vars: ModelGraphqlVar[], selection: string, fragName: string, fragType: string, fragFields: string[]): string;
declare const graphqlTransform: Transform;
export { graphqlTransform, documentName, selectionFields, renderDoc, buildVars, valueType, mustHave, requestFields, };
