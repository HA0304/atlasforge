import {expect,it} from 'vitest';
import {pricedUsage} from './usage';
it('distinguishes measured usage, estimated configured cost and unavailable usage',()=>{
 expect(pricedUsage(undefined,undefined)).toBeUndefined();
 expect(pricedUsage({inputTokens:10,outputTokens:5},undefined)?.estimatedCostMicro).toBeNull();
 expect(pricedUsage({inputTokens:10,outputTokens:5},{requestId:'id',maxOutputTokens:1200,reservedMicro:100,inputPriceMicroPerMillion:1000000,outputPriceMicroPerMillion:2000000,headers:new Headers()})).toMatchObject({estimatedCostMicro:20,reservedCostMicro:100});
});
