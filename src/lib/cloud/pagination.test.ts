import {describe,expect,it} from 'vitest';
import {mergePage} from './client';

describe('cloud history and map pagination',()=>{
 it('keeps ordered pages beyond 100 records without duplicating boundary items',()=>{
  const first=Array.from({length:100},(_,i)=>({id:String(200-i)}));
  const second=Array.from({length:100},(_,i)=>({id:String(101-i)}));
  const merged=mergePage(first,second,true);
  expect(merged).toHaveLength(199);
  expect(merged[0].id).toBe('200');expect(merged.at(-1)?.id).toBe('2');
  expect(first).toHaveLength(100);
 });
 it('replaces pagination after refresh or account/map switch',()=>{
  expect(mergePage([{id:'old-owner'}],[{id:'new-owner'}],false)).toEqual([{id:'new-owner'}]);
 });
});
