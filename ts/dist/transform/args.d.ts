import type { Transform } from '../transform';
import type { ModelPoint } from '../model';
declare const argsTransform: Transform;
declare function pointCredential(schemes: any, guide: any, def: any, entname: string, opname: string, mpoint: ModelPoint): Map<string, string>;
declare function routeArgNames(def: any, mpoint: ModelPoint, credential?: Map<string, string>): string[];
declare function paramSchema(argdef: any): any;
declare function resolveArgExample(argdef: any, schema: any): any;
export { argsTransform, paramSchema, pointCredential, resolveArgExample, routeArgNames, };
