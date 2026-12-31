import type { ModelEntity, ModelPoint } from '../model';
declare function partsErrors(guide: any): string[];
declare function modelFields(points: ModelPoint[], fields: any): {
    fields: Record<string, string>;
    unknown: string[];
};
declare function applyParts(ctx: any): void;
declare function withoutParts(entities: Record<string, ModelEntity>, ment: ModelEntity): ModelEntity;
export { applyParts, modelFields, partsErrors, withoutParts, };
