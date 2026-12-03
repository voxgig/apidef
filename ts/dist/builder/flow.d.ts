import { ApiDefContext } from '../types';
declare function makeFlowBuilder(ctx: ApiDefContext): Promise<Function>;
declare function flowFiles(flowNames: string[], outprefix: string | undefined): string[];
declare function gcFlowFiles(fs: any, log: any, modelFolder: string, outprefix: string | undefined, flowNames: string[]): string[];
export { makeFlowBuilder, flowFileBases, flowFiles, gcFlowFiles, };
declare function flowFileBases(names: string[]): {
    [name: string]: string;
};
