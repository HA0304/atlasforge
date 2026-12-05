import type { BudgetPermit } from './access';
import type { Usage } from '../observability/events';
export function pricedUsage(usage:Usage|undefined,permit:BudgetPermit|void) {
 if(!usage)return undefined;
 const cost=permit?Math.ceil((usage.inputTokens*permit.inputPriceMicroPerMillion+usage.outputTokens*permit.outputPriceMicroPerMillion)/1000000):null;
 return {...usage,estimatedCostMicro:cost,reservedCostMicro:permit?.reservedMicro??null};
}
