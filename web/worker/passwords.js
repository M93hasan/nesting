import {pbkdf2} from '@noble/hashes/pbkdf2.js';
import {sha256} from '@noble/hashes/sha2.js';

// Use the hosted Workers' native PBKDF2 ceiling for new records.
const NATIVE_ITERATIONS=100000;
const MAX_LEGACY_ITERATIONS=210000;
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));

async function derive(password,salt,iterations){
  // Keep new hashes inside Workers' native Web Crypto limit.
  if(iterations<=NATIVE_ITERATIONS){
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations},key,256));
  }
  // Existing hashes above the native ceiling keep their original work factor.
  // Reuse keyed SHA-256 state instead of allocating a native HMAC per round.
  return pbkdf2(sha256,password,salt,{c:iterations,dkLen:32});
}

export async function hashPassword(password,salt=crypto.getRandomValues(new Uint8Array(16))){
  return `pbkdf2_sha256$${NATIVE_ITERATIONS}$${b64(salt)}$${b64(await derive(password,salt,NATIVE_ITERATIONS))}`;
}

export async function verifyPassword(password,stored){
  try{
    const parts=String(stored||'').trim().split('$');
    const [kind,count,saltText,digestText]=parts,iterations=Number(count);
    if(parts.length!==4||kind!=='pbkdf2_sha256'||!Number.isInteger(iterations)||iterations<1||iterations>MAX_LEGACY_ITERATIONS)return false;
    const salt=decode(saltText),expected=decode(digestText);
    if(salt.length!==16||expected.length!==32)return false;
    const actual=await derive(String(password),salt,iterations);
    let diff=0;for(let i=0;i<32;i++)diff|=actual[i]^expected[i];
    return diff===0;
  }catch{return false}
}
