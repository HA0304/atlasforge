export type Workflow = 'cloud' | 'spatial-query' | 'generate-map' | 'provider';
export interface Usage { inputTokens: number; outputTokens: number }
export interface WorkflowEvent {
  kind?:'workflow'|'ai_usage';workflow: Workflow; status: number; durationMs: number; requestId?: string;
  inputTokens?: number; outputTokens?: number; estimatedCostMicro?: number;
}
// Deliberate allowlist: no prompts, documents, property values, identities, URLs,
// cookies, provider responses or free-form exception messages enter telemetry.
export function workflowEvent(input: WorkflowEvent): void {
  const event: Record<string,string|number> = { event:input.kind??'workflow',workflow:input.workflow,status:input.status,
    durationMs:Math.round(Math.max(0,input.durationMs)*100)/100 };
  if(input.requestId&&/^[a-f0-9-]{36}$/i.test(input.requestId))event.requestId=input.requestId;
  for(const key of ['inputTokens','outputTokens','estimatedCostMicro'] as const) {
    const value=input[key];if(typeof value==='number'&&Number.isFinite(value)&&value>=0)event[key]=value;
  }
  console.info(JSON.stringify(event));
}
export function measuredHandler<T extends unknown[]>(workflow:Workflow,handler:(...args:T)=>Promise<Response>) {
  return async(...args:T):Promise<Response>=>{
    const started=performance.now(),requestId=crypto.randomUUID();let status=500;
    try{const response=await handler(...args);status=response.status;response.headers.set('x-request-id',requestId);return response;}
    finally{workflowEvent({workflow,status,durationMs:performance.now()-started,requestId});}
  };
}
