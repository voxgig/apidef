import type { ModelEntity, ModelPoint } from '../model';
declare function partsErrors(guide: any): string[];
declare function markParts(guide: any, def: any): void;
declare function modelFields(points: ModelPoint[], fields: any): {
    fields: Record<string, string>;
    unknown: string[];
};
declare function applyParts(ctx: any): void;
declare function withoutParts(entities: Record<string, ModelEntity>, ment: ModelEntity): ModelEntity;
export { applyParts, markParts, modelFields, partsErrors, withoutParts, };
