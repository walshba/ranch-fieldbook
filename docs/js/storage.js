import { validate } from './engine.js'

function checked(plan) {
  const problems = validate(plan)
  if (problems.length) throw new Error(problems.slice(0, 3).join(' '))
  return plan
}

export function parsePlan(text) {
  let plan
  try {
    // Some UTF-8 editors add a byte order mark before the first brace.
    plan = JSON.parse(text.trim())
  } catch {
    throw new Error('The file contains invalid JSON. Choose a complete plan.json backup.')
  }
  return checked(plan)
}

export function planJSON(plan) {
  return JSON.stringify(checked(plan), null, 2) + '\n'
}

export function downloadPlan(plan) {
  const file = new Blob([planJSON(plan)], { type: 'application/json;charset=utf-8' })
  const link = document.createElement('a')
  link.download = 'plan.json'
  link.href = URL.createObjectURL(file)
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Allow mobile browsers time to hand the download off to their file manager.
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

// Formatting and object key order can change in transit. Array order matters.
function same(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]))
}

// This optional field travels through the existing Metadata tab. Only an
// actual edit advances it. Reading or retrying an offline save never does.
function editedAt(plan) {
  const time=plan?.fieldbookEditedAt
  return Number.isSafeInteger(time)&&time>0&&time<8640000000000000 ? time : 0
}

const cacheKey=scope=>'ranch-fieldbook:v1:' + new URL('../', import.meta.url).pathname + ':' + scope
let database
// Photos can exceed localStorage even on a small board. Store each draft and
// its conflict copies in a single transaction. Read legacy drafts on first use.
export async function openStore(options) {
  const key=cacheKey(options.scope)
  try{
    database??=new Promise((resolve,reject)=>{
      const request=indexedDB.open('ranch-fieldbook',1)
      request.onupgradeneeded=()=>request.result.createObjectStore('drafts')
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
    const db=await database
    let prior=await new Promise((resolve,reject)=>{
      const request=db.transaction('drafts').objectStore('drafts').get(key)
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
    let initial=prior
    if(initial===undefined){
      try{initial=localStorage.getItem(key)}catch{initial=null}
    }
    const commit=next=>new Promise((resolve,reject)=>{
      const tx=db.transaction('drafts','readwrite')
      const drafts=tx.objectStore('drafts')
      const read=drafts.get(key)
      let stale=false
      read.onsuccess=()=>{
        stale=read.result!==prior&&read.result!==next
        if(!stale&&read.result!==next)drafts.put(next,key)
      }
      tx.oncomplete=()=>{
        if(!stale)prior=next
        resolve(!stale)
      }
      tx.onabort=()=>reject(tx.error)
    })
    return createStore({...options,storage:{getItem:()=>initial,commit}})
  }catch{
    return createStore(options)
  }
}

// Each Pages subdirectory gets its own cache, even when sharing an origin.
// Use source: null with a distinct scope for an externally managed plan.
export function createStore(options = {}) {
  const { source = './plan.json', scope = source ?? 'external' } = options
  const key = cacheKey(scope)
  const unavailable = 'Browser storage is unavailable or full. Export a backup before closing.'
  const otherTab = 'Another tab changed the browser draft. Export this copy before reloading.'
  let storage, lastRaw, damaged = false, persisted = false
  let storageWarning = '', loadWarning = '', request = 0
  let base = null, plan = null, conflict = null, recovery = null
  let remoteUpdates=0, resolutions=0

  try {
    storage = 'storage' in options ? options.storage : globalThis.localStorage
    lastRaw = storage.getItem(key)
    if (lastRaw !== null) {
      const saved = JSON.parse(lastRaw)
      const draft = checked(saved.draft)
      const prior = saved.base === null ? null : checked(saved.base)
      const pending = saved.conflict == null ? null : checked(saved.conflict)
      plan = draft
      base = prior
      conflict = pending
      if(options.sheet && saved.recovery && !validate(saved.recovery).length) recovery=saved.recovery
      persisted = true
    }
  } catch {
    damaged = typeof lastRaw === 'string'
    storageWarning = damaged
      ? 'A browser draft could not be read. Editing will replace that copy.'
      : unavailable
  }

  function snapshot() {
    // A form can mutate its copy without touching either the base or the last valid draft.
    const action = plan ? 'Showing the last valid plan.' : 'Retry or import a backup.'
    return {
      plan: structuredClone(plan), base: structuredClone(base), conflict: structuredClone(conflict),
      dirty: !same(base, plan), persisted,
      warnings: [loadWarning && loadWarning + ' ' + action, storageWarning].filter(Boolean)
    }
  }

  function persist(explicit = false) {
    if (damaged && !explicit) return snapshot()
    persisted = false
    try {
      const next = JSON.stringify({ base, draft: plan, conflict, ...(recovery ? {recovery} : {}) })
      if (storage?.commit) {
        return storage.commit(next).then(ok=>{
          persisted=ok
          if(ok)damaged=false
          storageWarning=ok?'':otherTab
          return snapshot()
        }).catch(()=>{
          storageWarning=unavailable
          persisted=false
          return snapshot()
        })
      }
      const current = storage.getItem(key)
      if (current !== lastRaw && current !== next) {
        storageWarning = otherTab
        return snapshot()
      }
      if (current !== next) storage.setItem(key, next)
      lastRaw = next
      damaged = false
      persisted = true
      storageWarning = ''
    } catch {
      storageWarning = unavailable
    }
    return snapshot()
  }

  // Reconcile a downloaded revision with the base and current draft. This also
  // acknowledges a successful remote save when it matches the browser draft.
  function receive(incoming,accepted=null) {
    const remote = structuredClone(checked(incoming))
    const before=plan
    request++
    loadWarning = ''
    if (options.sheet && accepted) {
      // An edit made during an upload belongs to the next write. Advancing
      // the base here also handles a Sheets-normalized copy of the upload.
      if (same(plan,accepted)) plan=remote
      base=remote
      conflict=null
    } else if (!plan || same(plan, base) || same(plan, remote)) {
      base = plan = remote
      conflict = null
    } else if (options.sheet) {
      if (!same(remote,base)) {
        // Prefer the sheet for tied or absent edit times. A draft made for
        // an empty sheet cannot implicitly replace a populated workbook.
        const keepLocal=base && editedAt(plan)>editedAt(remote)
        recovery=keepLocal ? remote : plan
        resolutions++
        if (!keepLocal) plan=remote
        base=remote
      }
      conflict=null
    } else {
      conflict = same(base, remote) ? null : remote
    }
    if (options.sheet && !same(before,plan)) remoteUpdates++
    return persist()
  }

  async function load() {
    if (source === null) return snapshot()
    const ticket = ++request
    try {
      const response = await (options.fetch ?? globalThis.fetch)(source, { cache: 'no-store' })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const incoming = parsePlan(await response.text())
      if (ticket === request) return receive(incoming)
    } catch (error) {
      if (ticket === request) {
        loadWarning = `Could not load plan.json (${error.message}).`
      }
    }
    return snapshot()
  }

  function save(edited) {
    const next=structuredClone(checked(edited))
    if(options.sheet)next.fieldbookEditedAt=Math.max(Date.now(),editedAt(plan)+1)
    plan=next
    if (conflict && same(plan, conflict)) {
      base = conflict
      conflict = null
    }
    return persist(true)
  }

  function resolve(choice) {
    if (choice !== 'local' && choice !== 'published') throw new Error('Unknown draft choice.')
    if (!conflict) return snapshot()
    request++
    base = conflict
    if (choice === 'published') plan = base
    conflict = null
    return persist(true)
  }

  return {
    scope,
    get state() { return snapshot() },
    // Embedded browsers can block storage. A stale tab or damaged draft
    // must still stop a write, even when using the private Google link.
    get memoryOnly() { return !damaged && !persisted && storageWarning===unavailable },
    get hasRecovery() { return !!recovery },
    get recovery() { return structuredClone(recovery) },
    get remoteUpdates() { return remoteUpdates },
    get resolutions() { return resolutions },
    load, receive, save, resolve
  }
}
