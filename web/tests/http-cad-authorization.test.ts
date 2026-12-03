import { afterEach, expect, it, vi } from 'vitest';
import { authorizeExport } from '../src/infrastructure/cad/HttpCadAuthorization';

afterEach(()=>vi.unstubAllGlobals());

it('keeps the same key through lost responses and manual retry, then starts a new export after success', async()=>{
  const keys:string[]=[];
  const fetch=vi.fn(async (_url:string, options:RequestInit)=>{
    keys.push(new Headers(options.headers).get('Idempotency-Key')!);
    if(keys.length<=2)throw new TypeError('network unavailable');
    return Response.json({ok:true,exportId:123});
  });
  vi.stubGlobal('fetch',fetch);
  const authorize=()=>authorizeExport('Project','input.dxf','output.dxf','DXF','{}');

  await expect(authorize()).rejects.toThrow('network unavailable');
  await expect(authorize()).resolves.toMatchObject({exportId:123});
  await expect(authorize()).resolves.toMatchObject({exportId:123});
  expect(keys).toHaveLength(4);
  expect(keys[0]).toMatch(/^[a-f0-9]{32}$/);
  expect(keys.slice(0,3)).toEqual(Array(3).fill(keys[0]));
  expect(keys[3]).not.toBe(keys[0]);
});
