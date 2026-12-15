// The draft and the OAuth grant have independent lifetimes. Only a sealed
// access token and its non-exportable CryptoKey go in this separate database.
// Scripts on the same origin can still use the key. Use a trusted origin.
const database='ranch-fieldbook-auth'
const storeName='sessions'
const encoder=new TextEncoder()

// Do crypto outside IDB transactions. WebKit may commit a transaction at
// the first await. Storage failures must never prevent a live sign-in.
function access(mode,work){
  return new Promise((resolve,reject)=>{
    let db,tx,finished=false
    const timer=setTimeout(()=>{
      try{tx?.abort()}catch{}
      finish(false)
    },3000)
    function finish(ok,value){
      if(finished)return
      finished=true
      clearTimeout(timer)
      db?.close()
      if(ok)resolve(value)
      else reject(Error('Session storage unavailable.'))
    }
    try{
      const open=indexedDB.open(database,1)
      open.onupgradeneeded=()=>open.result.createObjectStore(storeName)
      open.onerror=open.onblocked=()=>finish(false)
      open.onsuccess=()=>{
        db=open.result
        if(finished)return db.close()
        try{
          tx=db.transaction(storeName,mode)
          tx.onabort=()=>finish(false)
          const result=work(tx.objectStore(storeName))
          tx.oncomplete=()=>finish(true,result?.result)
        }catch{finish(false)}
      }
    }catch{finish(false)}
  })
}

// Match the grant when expiring it. An old tab's delayed 401 must never
// remove a newer sign-in. Explicit disconnect clears the whole site's slot.
export async function clearGrant(site,id){
  try{
    await access('readwrite',store=>{
      if(id===undefined)return store.delete(site)
      const request=store.get(site)
      request.onsuccess=()=>{if(request.result?.id===id)store.delete(site)}
    })
  }catch{}
}

function params(site,binding,{iv,id,expiry}){
  const additionalData=encoder.encode(JSON.stringify([site,binding,id,expiry]))
  return {name:'AES-GCM',iv,additionalData}
}

export async function storeGrant(site,binding,token,expiry){
  try{
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const record={key,expiry,id:crypto.randomUUID(),iv:crypto.getRandomValues(new Uint8Array(12))}
    record.ciphertext=await crypto.subtle.encrypt(params(site,binding,record),key,encoder.encode(token))
    if(expiry<=Date.now())return null
    await access('readwrite',store=>store.put(record,site))
    return record.id
  }catch{return null}
}

export async function restoreGrant(site,binding){
  let record
  try{
    record=await access('readonly',store=>store.get(site))
    if(!record)return null
    const {id,expiry,key,ciphertext}=record
    const remaining=expiry-Date.now()
    if(typeof id==='string'&&remaining>0&&remaining<=3600000&&key?.extractable===false){
      const bytes=await crypto.subtle.decrypt(params(site,binding,record),key,ciphertext)
      const token=new TextDecoder().decode(bytes)
      if(token&&expiry>Date.now())return {id,expiry,token}
    }
  }catch{/* Storage unavailable, corrupted data or a different connection. */}
  if(record)await clearGrant(site,record.id)
  return null
}
