import type { MethodName } from './types';
import type { Credential } from './credential';
type OpName = 'load' | 'list' | 'create' | 'update' | 'remove' | 'patch' | 'head' | 'options';
type ArgKind = 'param' | 'query' | 'header' | 'cookie';
type NamesCluster = {
    name: string;
    Name: string;
    NAME: string;
};
type Model = NamesCluster & {
    origin?: string;
    def?: string;
    const: NamesCluster & {
        year?: number;
    };
    main: {
        kit: {
            info: any;
            config: any;
            entity: Record<string, ModelEntity>;
            feature: Record<string, any>;
            area?: Record<string, ModelArea>;
            flow: Record<string, ModelEntityFlow>;
            target: Record<string, any>;
            option?: Record<string, any>;
        };
    };
};
type RelationKind = 'param' | 'segment' | 'query' | 'body' | 'field';
type ModelRelationLink = {
    kind: RelationKind;
    via?: string;
    entity: string;
};
type ModelEntityRelations = {
    ancestors: ModelRelationLink[][];
    area?: string;
};
type ModelArea = {
    name: string;
    segment: string;
};
type ModelOpMap = Partial<Record<OpName, ModelOp | undefined>>;
type ModelFieldOp = {
    type: any;
    req: boolean;
};
type ModelField = {
    n: string;
    h: string;
    t: any;
    r: boolean;
    op: Partial<Record<OpName, ModelFieldOp>>;
    sh?: string;
    ro?: boolean;
    wo?: boolean;
    de?: boolean;
    fo?: string;
    syn?: boolean;
    union?: {
        count: number;
        branches: number;
        depth: number;
    };
};
type ModelArg = {
    a?: boolean;
    n: string;
    or?: string;
    t: any;
    k: ArgKind;
    r: boolean;
    ex?: any;
    style?: string;
    explode?: boolean;
};
type ModelPage = {
    total?: string;
    cursor?: string;
    more?: string;
    next?: string;
    pages?: string;
    size?: string;
    param?: {
        page?: string;
        limit?: string;
        cursor?: string;
    };
    start?: number;
};
type PointKind = 'http' | 'graphql';
type ModelGraphqlPage = {
    style: string;
    nodes: string;
    cursor: string;
    more: string;
};
type ModelGraphqlVar = {
    name: string;
    from: string;
    gqltype: string;
};
type ModelGraphql = {
    optype: 'query' | 'mutation';
    field: string;
    doc: string;
    vars: ModelGraphqlVar[];
    page?: ModelGraphqlPage;
};
type ModelPathSegment = {
    lit?: string;
    var?: string;
};
type BodyKind = 'json' | 'raw' | 'multipart' | 'form';
type ModelBodyField = {
    name: string;
    required?: boolean;
    binary?: boolean;
    list?: boolean;
    join?: string;
    style?: 'deepObject';
    media?: string;
};
type ModelBody = {
    kind: BodyKind;
    media: string;
    binary?: boolean;
    fields?: ModelBodyField[];
    alternatives?: ModelBody[];
};
type ModelPoint = {
    co?: {
        version: 2;
        id: string;
        source: string;
    };
    cr?: Credential;
    li?: boolean | Record<string, any>;
    o: string;
    k?: PointKind;
    gq?: ModelGraphql;
    m: MethodName;
    s: ModelPathSegment[];
    r: Partial<{
        param: Record<string, string>;
        query: Record<string, string>;
        header: Record<string, string>;
        cookie: Record<string, string>;
    }>;
    g: Partial<{
        params: ModelArg[];
        query: ModelArg[];
        header: ModelArg[];
        cookie: ModelArg[];
    }>;
    t: {
        req?: any;
        res?: any;
        page?: ModelPage;
    };
    q: {
        exist: string[];
        $action?: string;
    };
    rb?: ModelBody;
    bf?: string[] | false;
    br?: string[] | false;
    nb?: boolean;
    rs?: ModelBody;
    bn?: ModelBinary;
    sv?: ModelServer[];
};
type ModelServer = {
    url: string;
    template?: string;
    description?: string;
    variables?: Record<string, any>;
};
type ModelBinary = {
    field?: string;
    head?: boolean;
    max?: number;
    link?: ModelLink[];
};
type ModelLink = {
    url: string;
    slot: string;
    dir: 'read' | 'write';
    expires?: string;
    method?: string;
    headers?: string | Record<string, string>;
    fields?: string;
    digest?: string;
    session?: string;
    origins?: string[];
    send?: {
        method?: string;
        headers?: Record<string, string>;
        file?: string;
    };
    complete?: {
        op: string;
        action?: string;
        fields?: Record<string, string>;
    };
    media?: string;
};
type ModelSession = {
    dialect: string;
    append?: string;
    offset?: string;
    part?: ModelSessionOp & {
        first?: number;
    };
    complete?: ModelSessionOp & {
        list?: string;
        item?: string | Record<string, string>;
    };
    abort?: ModelSessionOp;
    held?: ModelSessionOp;
    size?: {
        part?: number | string;
        total?: string;
        min?: number;
        max?: number;
        multiple?: number;
        count?: number;
    };
    slot?: {
        entity: string;
        action: string;
    };
};
type ModelSessionOp = {
    entity?: string;
    op: string;
    action?: string;
    fields?: Record<string, string>;
};
type ModelOp = {
    name: OpName;
    points: ModelPoint[];
};
type ModelEntity = {
    name: string;
    Name?: string;
    NAME?: string;
    op: ModelOpMap;
    fields: Record<string, ModelField>;
    id?: {
        name: string;
        field: string;
        parts?: string[];
        sep?: string;
        from?: Record<string, string>;
    };
    relations: ModelEntityRelations;
    session?: ModelSession;
};
type ModelEntityFlow = {
    name: string;
    entity: string;
    kind: string;
    step: ModelEntityFlowStep[];
    active?: boolean;
};
type ModelEntityFlowStepInput = {
    ref?: string;
    entvar?: string;
    matchvar?: string;
    datavar?: string;
    listvar?: string;
    resdatavar?: string;
    markdefvar?: string;
    srcdatavar?: string;
    suffix?: string;
    textfield?: string;
    id?: any;
    [extra: string]: any;
};
type ModelEntityFlowStepValidator = {
    apply: string;
    def: Record<string, any>;
};
type ModelEntityFlowStepSpec = {
    apply: string;
    def: Record<string, any>;
};
type ModelEntityFlowStep = {
    a?: boolean;
    o: OpName;
    i: ModelEntityFlowStepInput;
    m: Record<string, any>;
    d: Record<string, any>;
    s: ModelEntityFlowStepSpec[];
    v: ModelEntityFlowStepValidator[];
    f?: ModelFlowFile[];
};
type ModelFlowFile = {
    via: 'slot' | 'field' | 'body';
    action: string;
    field?: string;
    dir: 'put' | 'get';
    content: 'bytes' | 'text';
    size?: number;
    seed?: number;
};
export type { OpName, ArgKind, PointKind, ModelGraphql, ModelGraphqlVar, ModelGraphqlPage, NamesCluster, Model, RelationKind, ModelRelationLink, ModelEntityRelations, ModelArea, ModelOpMap, ModelFieldOp, ModelField, ModelArg, ModelBinary, ModelLink, ModelSession, ModelSessionOp, ModelPoint, ModelServer, ModelPage, ModelPathSegment, BodyKind, ModelBodyField, ModelBody, ModelOp, ModelEntity, ModelEntityFlow, ModelEntityFlowStep, ModelEntityFlowStepInput, ModelEntityFlowStepValidator, ModelEntityFlowStepSpec, ModelFlowFile, };
