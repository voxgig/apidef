import type { Transform } from '../transform';
import type { ModelOp, ModelEntity } from '../model';
declare const selectTransform: Transform;
declare function sortPoints(mop: ModelOp): void;
declare function separateSelectors(ctx: any, ment: ModelEntity, mop: ModelOp): void;
export { selectTransform, sortPoints, separateSelectors, };
