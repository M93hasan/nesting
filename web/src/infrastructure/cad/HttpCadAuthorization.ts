const pendingExports = new Map<string, string>();
const hex = (bytes:Uint8Array) => Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');

function readPendingKey(storageKey: string | undefined) {
  try {
    return storageKey ? sessionStorage.getItem(storageKey) : null;
  } catch {
    return null;
  }
}

function storePendingKey(storageKey: string | undefined, key?: string) {
  if (!storageKey) return;
  try {
    if (key) sessionStorage.setItem(storageKey, key);
    else sessionStorage.removeItem(storageKey);
  } catch {
    // Storage may be disabled. Keep the pending key in memory in that case.
  }
}

/** Existing same-origin billing contract; never download before authorization. */
export async function authorizeExport(projectName:string,sourceFileName:string,fileName:string,dxf:string,projectJson:string){
  const body=JSON.stringify({projectName,sourceFileName,fileName,dxf,projectJson});
  const digest=crypto.subtle
    ? hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))))
    : undefined;
  const storageKey=digest ? `serula-pending-export:${digest}` : undefined;
  const pendingKey=storageKey??body;
  const idempotencyKey=pendingExports.get(pendingKey)??readPendingKey(storageKey)
    ??hex(crypto.getRandomValues(new Uint8Array(16)));
  pendingExports.set(pendingKey,idempotencyKey);
  storePendingKey(storageKey,idempotencyKey);

  const send=()=>fetch('/api/export/authorize',{
    method:'POST',credentials:'same-origin',
    headers:{'content-type':'application/json','Idempotency-Key':idempotencyKey},body,
  });
  const response=await send().catch(()=>send());
  const data=await response.json().catch(()=>({}));
  if(response.status===401){window.dispatchEvent(new Event('serula-login-required'));throw Error(data?.error||'DXF indirmek için giriş yapmalısınız.')}
  if(response.status===402)throw Error((data?.error||'Nesting hakkınız kalmadı.')+' Yeni hak için m93hasan@icloud.com veya +90 539 348 06 22 üzerinden iletişime geçebilirsiniz.');
  if(!response.ok||data?.ok!==true||!Number.isSafeInteger(data.exportId)||data.exportId<=0)throw Error(data?.error||'İndirme yetkisi alınamadı.');
  // An overlapping replay must not clear a newer operation's key.
  if(pendingExports.get(pendingKey)===idempotencyKey){
    pendingExports.delete(pendingKey);
    storePendingKey(storageKey);
  }
  return data;
}
