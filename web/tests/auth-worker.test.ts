import {DatabaseSync} from 'node:sqlite';
import {pbkdf2Sync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import worker from '../worker/serula-worker.js';
import {hashPassword,verifyPassword} from '../worker/passwords.js';

// Execute the real Worker queries against SQLite, with D1 batch rollback semantics.
function database(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
  let failChunks=false,chunkWrites=0;
  let receiptReads: (()=>void)[]|undefined;
  const DB={prepare(sql:string){
    let values:unknown[]=[];
    const statement={bind(...args:unknown[]){values=args;return statement},
      first:async()=>{
        const row=sqlite.prepare(sql).get(...values)??null;
        if(receiptReads&&sql.startsWith('SELECT payload_hash,export_id')){
          await new Promise<void>(resolve=>{
            receiptReads!.push(resolve);
            if(receiptReads!.length===2){
              const release=receiptReads!;
              receiptReads=undefined;
              release.forEach(done=>done());
            }
          });
        }
        return row;
      },
      all:async()=>({results:sqlite.prepare(sql).all(...values)}),
      run:async()=>statement.execute(),
      execute(){
        if(failChunks&&sql.startsWith('INSERT INTO export_file_chunks')&&++chunkWrites===2)throw Error('simulated chunk failure');
        const meta=sqlite.prepare(sql).run(...values);
        return {success:true,meta:{changes:Number(meta.changes),last_row_id:Number(meta.lastInsertRowid)}};
      }};return statement;
  },async batch(statements:any[]){
    sqlite.exec('BEGIN');
    try{const results=[];for(const statement of statements)results.push(statement.execute());sqlite.exec('COMMIT');return results}
    catch(error){sqlite.exec('ROLLBACK');throw error}
  }};
  const sentEmails:{to:string;from:string;subject:string;text:string}[]=[];
  return {DB,sqlite,sentEmails,EMAIL:{async send(message:{to:string;from:string;subject:string;text:string}){sentEmails.push(message)}},fail(){failChunks=true},raceExportReceipts(){receiptReads=[]}};
}
async function call(env:any,path:string,data?:unknown,cookie='',key?:string){
  return worker.fetch(new Request('https://serula.site'+path,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json',origin:'https://serula.site',cookie,...(key===undefined?{}:{'Idempotency-Key':key})},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);
}
async function verifyRegistration(env:any,response:Response,email:string){
  expect(response.status).toBe(202);
  expect(response.headers.get('set-cookie')).toBeNull();
  const {challenge,verificationRequired}=await response.json();
  expect(verificationRequired).toBe(true);
  const mail=env.sentEmails.at(-1)?.text||'';
  const code=mail.match(/doğrulama kodunuz: (\d{6})/i)?.[1];
  expect(code).toMatch(/^\d{6}$/);
  const verified=await call(env,'/api/auth/verify-email',{email,challenge,code});
  expect(verified.status).toBe(200);
  return verified.headers.get('set-cookie')!.split(';')[0];
}
async function account(env:any){
  const email='test@example.com';
  const response=await call(env,'/api/auth/register',{email,name:'Test',password:'a-good-password'});
  return verifyRegistration(env,response,email);
}
const payload={projectName:'Project',fileName:'test.dxf',dxf:'0\nSECTION\n0\nEOF',projectJson:'{}'};

describe('Workers password compatibility',()=>{
  it('creates native-compatible hashes and rejects incorrect passwords',async()=>{
    const hash=await hashPassword('parola-123');
    expect(hash.startsWith('pbkdf2_sha256$100000$')).toBe(true);
    expect(await verifyPassword('parola-123',hash)).toBe(true);
    expect(await verifyPassword('wrong',hash)).toBe(false);
  });
  it.each([
    [100001,'old-password'],
    [210000,'Türkçe-🔒'.repeat(10)],
  ] as const)('verifies legacy hashes at %i iterations against Node PBKDF2',async(iterations,password)=>{
    const salt=Buffer.alloc(16,7),digest=pbkdf2Sync(password,salt,iterations,32,'sha256');
    const hash=`pbkdf2_sha256$${iterations}$${salt.toString('base64')}$${digest.toString('base64')}`;
    expect(await verifyPassword(password,hash)).toBe(true);
    expect(await verifyPassword('incorrect',hash)).toBe(false);
    expect(await verifyPassword(password,hash.replace(String(iterations),'210001'))).toBe(false);
  });
});
describe('Worker accounts and credit transactions',()=>{
  it('boots a blank database and supports register, login, logout',async()=>{
    const env=database(),cookie=await account(env);
    expect((await call(env,'/api/auth/me',undefined,cookie)).status).toBe(200);
    expect((await call(env,'/api/auth/login',{email:'test@example.com',password:'wrong'})).status).toBe(401);
    expect((await call(env,'/api/auth/login',{email:'test@example.com',password:'a-good-password'})).status).toBe(200);
    await call(env,'/api/auth/logout',{},cookie);
    expect((await call(env,'/api/auth/me',undefined,cookie)).status).toBe(401);
    env.sqlite.close();
  });
  it('charges exactly once per persisted export and blocks a sixth export',async()=>{
    const env=database(),cookie=await account(env);
    for(let i=0;i<5;i++)expect((await call(env,'/api/export/authorize',payload,cookie)).status).toBe(200);
    expect((await call(env,'/api/export/authorize',payload,cookie)).status).toBe(402);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(0);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_files').get()?.n).toBe(5);
    expect(env.sqlite.prepare('SELECT sum(used_credit) n FROM nesting_history').get()?.n).toBe(5);
    env.sqlite.close();
  });
  it('replays racing keyed exports once, including when no credits remain',async()=>{
    const env=database(),cookie=await account(env);
    env.sqlite.exec('UPDATE users SET nesting_credits=1');
    env.raceExportReceipts();
    const send=(data=payload)=>call(env,'/api/export/authorize',data,cookie,'export-operation');
    const [first,second]=await Promise.all([send(),send()]);
    expect([first.status,second.status]).toEqual([200,200]);
    const {exportId}=await first.json();
    expect((await second.json()).exportId).toBe(exportId);
    expect((await (await send()).json()).exportId).toBe(exportId);
    expect((await send({...payload,dxf:'changed'})).status).toBe(409);
    expect((await call(env,'/api/export/authorize',payload,cookie,'malformed key')).status).toBe(400);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(0);
    for(const table of ['export_files','nesting_history','export_authorization_receipts']){
      expect(env.sqlite.prepare(`SELECT count(*) n FROM ${table}`).get()?.n).toBe(1);
    }
    expect(env.sqlite.prepare("SELECT count(*) n FROM audit_logs WHERE action='export_saved'").get()?.n).toBe(1);
    const deletion=await worker.fetch(new Request(`https://serula.site/api/exports/${exportId}`,{
      method:'DELETE',headers:{origin:'https://serula.site',cookie},
    }),env);
    expect(deletion.status).toBe(200);
    expect((await (await send()).json()).exportId).toBe(exportId);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_files').get()?.n).toBe(0);
    expect(env.sqlite.prepare('SELECT count(*) n FROM nesting_history').get()?.n).toBe(1);
    env.sqlite.close();
  });

  it('rolls back credit, history, metadata and chunks when storage fails',async()=>{
    const env=database(),cookie=await account(env);env.fail();
    expect((await call(env,'/api/export/authorize',payload,cookie)).status).toBe(500);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(5);
    for(const table of ['nesting_history','export_files','export_file_chunks'])expect(env.sqlite.prepare(`SELECT count(*) n FROM ${table}`).get()?.n).toBe(0);
    env.sqlite.close();
  });
  it('rejects invalid and oversized exports without charging credits',async()=>{
    const env=database(),cookie=await account(env);
    expect((await call(env,'/api/export/authorize',{...payload,dxf:''},cookie)).status).toBe(400);
    expect((await call(env,'/api/export/authorize',{...payload,dxf:'X'.repeat(10*1024*1024+1)},cookie)).status).toBe(413);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(5);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_files').get()?.n).toBe(0);
    expect(env.sqlite.prepare('SELECT count(*) n FROM nesting_history').get()?.n).toBe(0);
    env.sqlite.close();
  });
  it('recovers from failed chunk storage and charges once on successful retry',async()=>{
    const env=database(),cookie=await account(env);env.fail();
    const largeDxf='0\\nSECTION\\n'+('LINE\\n'.repeat(60000))+'0\\nEOF';
    expect((await call(env,'/api/export/authorize',{...payload,dxf:largeDxf},cookie,'retry-after-chunk-failure')).status).toBe(500);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_authorization_receipts').get()?.n).toBe(0);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(5);
    const retry=await call(env,'/api/export/authorize',{...payload,dxf:largeDxf},cookie,'retry-after-chunk-failure');
    expect(retry.status).toBe(200);
    const {exportId}=await retry.json();
    expect((await (await call(env,`/api/exports/${exportId}`,undefined,cookie)).text())).toBe(largeDxf);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(4);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_files').get()?.n).toBe(1);
    expect(env.sqlite.prepare('SELECT sum(used_credit) n FROM nesting_history').get()?.n).toBe(1);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_file_chunks').get()?.n).toBeGreaterThan(1);
    env.sqlite.close();
  });
  it('leaves unlimited users uncharged and protects exports/admin APIs',async()=>{
    const env=database(),cookie=await account(env);
    env.sqlite.exec('UPDATE users SET unlimited=1,nesting_credits=0');
    expect((await call(env,'/api/export/authorize',payload,cookie)).status).toBe(200);
    expect(env.sqlite.prepare('SELECT used_credit FROM nesting_history').get()?.used_credit).toBe(0);
    expect((await call(env,'/api/export/authorize',payload)).status).toBe(401);
    expect((await call(env,'/api/admin/users',undefined,cookie)).status).toBe(403);
    expect((await call(env,'/api/nesting/start',{},cookie)).status).toBe(410);
    env.sqlite.close();
  });
  it('rejects unauthenticated, cross-origin and out-of-credit export attempts without storage writes',async()=>{
    const env=database(),cookie=await account(env);
    expect((await call(env,'/api/export/authorize',payload)).status).toBe(401);
    const foreign=await worker.fetch(new Request('https://serula.site/api/export/authorize',{
      method:'POST',headers:{'content-type':'application/json',origin:'https://untrusted.example',cookie},
      body:JSON.stringify(payload)
    }),env);
    expect(foreign.status).toBe(403);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(5);
    env.sqlite.exec('UPDATE users SET nesting_credits=0');
    expect((await call(env,'/api/export/authorize',payload,cookie)).status).toBe(402);
    for(const table of ['nesting_history','export_files','export_file_chunks'])
      expect(env.sqlite.prepare(`SELECT count(*) n FROM ${table}`).get()?.n).toBe(0);
    env.sqlite.close();
  });
  it('rejects an expired license without debiting credit or persisting export files',async()=>{
    const env=database(),cookie=await account(env);
    env.sqlite.exec("INSERT INTO user_licenses(user_id,started_at,expires_at) SELECT id,'2026-01-01T00:00:00.000Z','2026-01-02T00:00:00.000Z' FROM users");
    const denied=await call(env,'/api/export/authorize',payload,cookie);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error).toMatch(/Lisans süreniz doldu/);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(5);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_files').get()?.n).toBe(0);
    expect(env.sqlite.prepare('SELECT count(*) n FROM nesting_history').get()?.n).toBe(0);
    env.sqlite.close();
  });
  it('protects export retrieval between accounts and leaves credits untouched for read-only operations',async()=>{
    const env=database(),owner=await account(env);
    const saved=await call(env,'/api/export/authorize',payload,owner);
    expect(saved.status).toBe(200);
    const {exportId}=await saved.json();
    const otherResponse=await call(env,'/api/auth/register',{email:'other@example.com',name:'Other',password:'different-password'});
    const other=await verifyRegistration(env,otherResponse,'other@example.com');
    const foreign=await call(env,`/api/exports/${exportId}`,undefined,other);
    expect(foreign.status).toBe(404);
    const foreignList=await call(env,'/api/exports',undefined,other);
    expect(foreignList.status).toBe(200);
    expect((await foreignList.json()).items).toEqual([]);
    const ownerFile=await call(env,`/api/exports/${exportId}`,undefined,owner);
    expect(ownerFile.status).toBe(200);
    expect(await ownerFile.text()).toBe(payload.dxf);
    expect(ownerFile.headers.get('cache-control')).toContain('no-store');
    for(let i=0;i<2;i++){
      const repeated=await call(env,`/api/exports/${exportId}`,undefined,owner);
      expect(repeated.status).toBe(200);
      expect(await repeated.text()).toBe(payload.dxf);
    }
    const project=await call(env,`/api/exports/${exportId}?kind=project`,undefined,owner);
    expect(project.status).toBe(200);
    expect(await project.text()).toBe(payload.projectJson);
    expect((await call(env,`/api/exports/${exportId}?kind=project`,undefined,other)).status).toBe(404);
    expect((await call(env,`/api/exports/${exportId}`)).status).toBe(401);
    expect(env.sqlite.prepare("SELECT nesting_credits FROM users WHERE email='test@example.com'").get()?.nesting_credits).toBe(4);
    expect(env.sqlite.prepare("SELECT nesting_credits FROM users WHERE email='other@example.com'").get()?.nesting_credits).toBe(5);
    expect(env.sqlite.prepare('SELECT count(*) n FROM export_files').get()?.n).toBe(1);
    env.sqlite.close();
  });
  it('blocks protected example DXF assets until user permission is granted',async()=>{
    let assetReads=0;
    const env={...database(),ASSETS:{fetch:async()=>{assetReads++;return new Response('DXF DATA',{status:200})}}};
    const file='/examples/test%20klasoru%20dxf/test.dxf';
    const get=(path:string,cookie='')=>worker.fetch(new Request('https://serula.site'+path,{headers:cookie?{cookie}:{}}),env);
    expect((await get(file)).status).toBe(403);
    expect(assetReads).toBe(0);
    const cookie=await account(env);
    expect((await get(file,cookie)).status).toBe(403);
    expect((await get('/examples/test%20klasoru%20dxf/not-allowed.dxf',cookie)).status).toBe(403);
    expect(assetReads).toBe(0);
    env.sqlite.exec('INSERT INTO user_features(user_id,test_dxf_enabled) SELECT id,1 FROM users');
    const allowed=await get(file,cookie);
    expect(allowed.status).toBe(200);
    expect(await allowed.text()).toBe('DXF DATA');
    expect(assetReads).toBe(1);
    env.sqlite.close();
  });
  it('applies the baseline migration twice without changing existing accounts',async()=>{
    const env=database();
    const migration=readFileSync(new URL('../migrations/0001_accounts_and_exports.sql',import.meta.url),'utf8');
    env.sqlite.exec(migration);
    const cookie=await account(env);env.sqlite.exec(migration);
    expect((await call(env,'/api/auth/me',undefined,cookie)).status).toBe(200);
    env.sqlite.close();
  });
  it('lets an authenticated admin list users and change credits',async()=>{
    const env={...database(),ADMIN_PASSWORD:'admin-test-password'};
    await account(env);
    const login=await call(env,'/api/auth/admin-login',{email:'m93hasan@icloud.com',password:env.ADMIN_PASSWORD});
    expect(login.status).toBe(200);
    const cookie=login.headers.get('set-cookie')!.split(';')[0];
    const users=await (await call(env,'/api/admin/users',undefined,cookie)).json();
    expect(users.users).toHaveLength(1);
    expect((await call(env,`/api/admin/users/${users.users[0].id}/credits`,{credits:12},cookie)).status).toBe(200);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users').get()?.nesting_credits).toBe(12);
    env.sqlite.close();
  });
});

describe('Mandatory email activation OTP',()=>{
  const registration={email:'pending@example.com',name:'Pending',password:'safe-password-123'};
  const send=async(env:any)=>call(env,'/api/auth/register',registration);
  const lastCode=(env:any)=>String(env.sentEmails.at(-1)?.text||'').match(/doğrulama kodunuz: (\d{6})/)?.[1]||'';

  it('does not create accounts or a session when no email delivery binding is configured',async()=>{
    const env=database();delete (env as {EMAIL?:unknown}).EMAIL;
    const result=await send(env);
    expect(result.status).toBe(503);
    expect(result.headers.get('set-cookie')).toBeNull();
    expect(env.sqlite.prepare('SELECT COUNT(*) n FROM users').get()?.n).toBe(0);
    env.sqlite.close();
  });

  it('requires a delivered code and 256-bit browser challenge before login or exports',async()=>{
    const env=database();
    const created=await send(env);
    expect(created.status).toBe(202);
    expect(created.headers.get('set-cookie')).toBeNull();
    const data=await created.json();
    expect(data.challenge).toMatch(/^[a-f0-9]{64}$/);
    expect(data.verificationRequired).toBe(true);
    expect(lastCode(env)).toMatch(/^\d{6}$/);
    expect(env.sentEmails).toHaveLength(1);
    const pending=env.sqlite.prepare('SELECT * FROM email_verifications').get();
    expect(JSON.stringify(pending)).not.toContain(lastCode(env));
    expect(JSON.stringify(pending)).not.toContain(data.challenge);
    expect((await call(env,'/api/auth/me')).status).toBe(401);
    expect((await call(env,'/api/auth/login',{email:registration.email,password:'wrong-password'})).status).toBe(401);
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge:'f'.repeat(64),code:lastCode(env)})).status).toBe(400);
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge:data.challenge,code:'999999'===lastCode(env)?'888888':'999999'})).status).toBe(400);
    const verified=await call(env,'/api/auth/verify-email',{email:registration.email,challenge:data.challenge,code:lastCode(env)});
    expect(verified.status).toBe(200);
    const session=verified.headers.get('set-cookie')!.split(';')[0];
    expect((await call(env,'/api/auth/me',undefined,session)).status).toBe(200);
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge:data.challenge,code:lastCode(env)})).status).toBe(400);
    expect((await call(env,'/api/auth/login',{email:registration.email,password:registration.password})).status).toBe(200);
    env.sqlite.close();
  });

  it('never accepts expired codes, even with the right value',async()=>{
    const env=database(),created=await send(env);
    const {challenge}=await created.json(),code=lastCode(env);
    env.sqlite.exec("UPDATE email_verifications SET expires_at='2000-01-01T00:00:00.000Z'");
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge,code})).status).toBe(400);
    expect((await call(env,'/api/auth/login',{email:registration.email,password:registration.password})).status).toBe(429);
    env.sqlite.close();
  });

  it('locks the OTP after five bad attempts and blocks new codes during cooldown',async()=>{
    const env=database(),created=await send(env);
    const {challenge}=await created.json(),code=lastCode(env);
    const wrong=code==='000000'?'111111':'000000';
    for(let i=0;i<5;i++)expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge,code:wrong})).status).toBe(400);
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge,code})).status).toBe(400);
    expect((await call(env,'/api/auth/resend-verification',{email:registration.email,password:registration.password})).status).toBe(429);
    expect(env.sentEmails).toHaveLength(1);
    env.sqlite.close();
  });

  it('resends only with valid password after cooldown and invalidates the old challenge',async()=>{
    const env=database(),created=await send(env);
    const first=await created.json(),oldCode=lastCode(env);
    expect((await call(env,'/api/auth/resend-verification',{email:registration.email,password:'incorrect'})).status).toBe(401);
    env.sqlite.exec("UPDATE email_verifications SET sent_at='2000-01-01T00:00:00.000Z'");
    const resent=await call(env,'/api/auth/resend-verification',{email:registration.email,password:registration.password});
    expect(resent.status).toBe(200);
    const second=await resent.json(),newCode=lastCode(env);
    expect(second.challenge).toMatch(/^[a-f0-9]{64}$/);
    expect(second.challenge).not.toBe(first.challenge);
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge:first.challenge,code:oldCode})).status).toBe(400);
    expect((await call(env,'/api/auth/verify-email',{email:registration.email,challenge:second.challenge,code:newCode})).status).toBe(200);
    env.sqlite.close();
  });

  it('never removes the pending activation marker after delivery failure',async()=>{
    const env=database();env.EMAIL.send=async()=>{throw Error('provider unavailable')};
    const created=await send(env);
    expect(created.status).toBe(503);
    expect(created.headers.get('set-cookie')).toBeNull();
    expect(env.sqlite.prepare('SELECT COUNT(*) n FROM email_verifications').get()?.n).toBe(1);
    expect((await call(env,'/api/auth/login',{email:registration.email,password:registration.password})).status).toBe(429);
    env.sqlite.close();
  });

  it('blocks a previously issued session whenever account activation is pending',async()=>{
    const env=database(),session=await account(env);
    env.sqlite.exec("INSERT INTO email_verifications(user_id,challenge_hash,code_hash,expires_at,attempts,sent_at,window_started_at,window_count) SELECT id,'f','g','2099-01-01',0,'2020-01-01','2020-01-01',1 FROM users");
    expect((await call(env,'/api/auth/me',undefined,session)).status).toBe(401);
    expect((await call(env,'/api/export/authorize',payload,session)).status).toBe(401);
    env.sqlite.close();
  });
});

describe('Administrative history and permission controls',()=>{
  async function adminCookie(env:any){
    const login=await call(env,'/api/auth/admin-login',{email:'m93hasan@icloud.com',password:env.ADMIN_PASSWORD});
    expect(login.status).toBe(200);
    return login.headers.get('set-cookie')!.split(';')[0];
  }
  it('denies anonymous users historical data and returns real export usage to authorized admin',async()=>{
    const env={...database(),ADMIN_PASSWORD:'test-admin-password'};
    const userCookie=await account(env);
    expect((await call(env,'/api/export/authorize',{...payload,sourceFileName:'test.dxf'},userCookie)).status).toBe(200);
    expect((await call(env,'/api/admin/history?days=30')).status).toBe(403);
    expect((await call(env,'/api/admin/history?days=30',undefined,userCookie)).status).toBe(403);
    const cookie=await adminCookie(env);
    const response=await call(env,'/api/admin/history?days=30',undefined,cookie);
    expect(response.status).toBe(200);
    const data=await response.json();
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({email:'test@example.com',projectName:'Project',sourceFileName:'test.dxf',usedCredit:1});
    expect((await call(env,'/api/admin/history?days=999',undefined,cookie)).status).toBe(400);
    env.sqlite.close();
  });

  it('rejects malformed credit values without resetting real user credits',async()=>{
    const env={...database(),ADMIN_PASSWORD:'test-admin-password'};
    await account(env);
    const cookie=await adminCookie(env);
    for(const credits of ['',null,'2','abc',-1,4.5,100001,Number.MAX_SAFE_INTEGER]){
      expect((await call(env,'/api/admin/users/1/credits',{credits},cookie)).status).toBe(400);
      expect(env.sqlite.prepare('SELECT nesting_credits FROM users WHERE id=1').get()?.nesting_credits).toBe(5);
    }
    expect((await call(env,'/api/admin/users/1/credits',{credits:0},cookie)).status).toBe(200);
    expect(env.sqlite.prepare('SELECT nesting_credits FROM users WHERE id=1').get()?.nesting_credits).toBe(0);
    env.sqlite.close();
  });

  it('requires actual booleans for privileged access switches',async()=>{
    const env={...database(),ADMIN_PASSWORD:'test-admin-password'};
    await account(env);
    const cookie=await adminCookie(env);
    expect((await call(env,'/api/admin/users/1/unlimited',{unlimited:'false'},cookie)).status).toBe(400);
    expect((await call(env,'/api/admin/users/1/test-dxf',{enabled:'true'},cookie)).status).toBe(400);
    expect(env.sqlite.prepare('SELECT unlimited FROM users WHERE id=1').get()?.unlimited).toBe(0);
    expect((await call(env,'/api/admin/users/1/unlimited',{unlimited:true},cookie)).status).toBe(200);
    expect((await call(env,'/api/admin/users/1/test-dxf',{enabled:true},cookie)).status).toBe(200);
    env.sqlite.close();
  });

  it('shows pending activation only when verification table exists',async()=>{
    const env={...database(),ADMIN_PASSWORD:'test-admin-password'};
    await account(env);
    const cookie=await adminCookie(env);
    const before=await (await call(env,'/api/admin/users',undefined,cookie)).json();
    expect(before.users[0].emailVerified).toBe(true);
    env.sqlite.exec("INSERT INTO email_verifications(user_id,challenge_hash,code_hash,expires_at,attempts,sent_at,window_started_at,window_count) VALUES(1,'f','g','2099-01-01',0,'2020-01-01','2020-01-01',1)");
    const pending=await (await call(env,'/api/admin/users',undefined,cookie)).json();
    expect(pending.users[0].emailVerified).toBe(false);
    env.sqlite.close();
  });
  it('never resets settings for an unknown user',async()=>{
    const env={...database(),ADMIN_PASSWORD:'test-admin-password'};
    const cookie=await adminCookie(env);
    const result=await worker.fetch(new Request('https://serula.site/api/admin/users/999/settings',{method:'DELETE',headers:{origin:'https://serula.site',cookie}}),env);
    expect(result.status).toBe(404);
    env.sqlite.close();
  });
});
