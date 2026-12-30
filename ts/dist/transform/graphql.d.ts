import type { Transform } from '../transform';
import type { ModelGraphqlVar } from '../model';
declare function documentName(entname: string, opname: string, action?: string): string;
declare function selectionFields(typeName: string, def: any): string[];
declare function buildVars(fielddef: any, def: any, optype: string, renames?: Record<string, any>): ModelGraphqlVar[];
declare function renderDoc(opname: string, optype: string, field: string, vars: ModelGraphqlVar[], selection: string, fragName: string, fragType: string, fragFields: string[]): string;
declare const graphqlTransform: Transform;
export { graphqlTransform, documentName, selectionFields, renderDoc, buildVars, };
