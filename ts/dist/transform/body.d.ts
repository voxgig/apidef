import type { Transform } from '../transform';
import type { ModelBody, ModelPoint } from '../model';
declare const bodyTransform: Transform;
declare function guideMedia(guide: any, entname: string, opname: string, mpoint: ModelPoint): {
    body?: string;
    response?: string;
};
declare function requestBody(def: any, method: string, path: string, media?: string): ModelBody | undefined;
declare function responseBody(def: any, method: string, path: string, media?: string): ModelBody | undefined;
declare function binarySchema(schema: any): boolean;
declare function requestSchema(def: any, method: string, path: string, media?: string): any;
declare function selectedRequestSchema(def: any, method: string, path: string, media?: string): any;
declare function requestFieldSchema(def: any, mpoint: ModelPoint, media?: string): any;
declare function declaresNoBody(def: any, method: string, path: string, media?: string): boolean;
declare function bodyFields(def: any, mpoint: ModelPoint, media?: string): string[] | false | undefined;
declare function arrayRequestSchema(def: any, method: string, path: string, media?: string): any;
declare function nullOnly(schema: any, within?: any[]): boolean;
declare function nullableType(schema: any): any;
declare function arrayCarrier(def: any, mpoint: ModelPoint, media?: string): {
    name: string;
    required: boolean;
    type: string | string[];
    description?: string;
} | undefined;
declare function requestDecl(def: any, method: string, path: string): any;
declare function sameType(a: any, b: any): boolean;
declare function requestMedia(def: any, method: string, path: string): string[];
declare function binaryBounds(def: any, method: string, path: string): number[];
export { binaryBounds, binarySchema, requestMedia, bodyTransform, bodyFields, declaresNoBody, guideMedia, requestBody, responseBody, requestSchema, arrayRequestSchema, arrayCarrier, requestDecl, requestFieldSchema, nullableType, nullOnly, sameType, selectedRequestSchema, };
