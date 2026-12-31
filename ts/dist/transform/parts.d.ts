import type { ModelEntity, ModelPoint } from '../model';
import type { GuideSessionOp } from '../types';
declare const SESSION_OPS: readonly ['part', 'complete', 'abort', 'held'];
type SessionOpKey = typeof SESSION_OPS[number];
declare function partsErrors(guide: any): string[];
declare function markParts(guide: any, def: any): void;
declare function modelFields(points: ModelPoint[], fields: any): {
    fields: Record<string, string>;
    unknown: string[];
};
type Resolved = {
    key: SessionOpKey;
    gsop: GuideSessionOp;
    entity: string;
    op: string;
    action?: string;
    points: ModelPoint[];
};
declare function modelPoints(guide: any, entities: any, ename: string, gsop: any, own: boolean): Pick<Resolved, 'op' | 'action' | 'points'>;
declare function applyParts(ctx: any): void;
declare function withoutParts(entities: Record<string, ModelEntity>, ment: ModelEntity): ModelEntity;
export { applyParts, markParts, modelFields, modelPoints, partsErrors, withoutParts, };
