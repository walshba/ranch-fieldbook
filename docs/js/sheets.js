// Only previously connected devices try to resume. Tokens stay in memory.
import { validate } from './engine.js'
import { openStore } from './storage.js'

const scope = 'https://www.googleapis.com/auth/spreadsheets'
const key = 'ranch-fieldbook:connection:' + new URL('../', import.meta.url).pathname
const ticketKey=key+':reload'
export function settings(clientId, deploymentId) {
  if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId || ''))
    throw Error('Enter the web client ID ending in .apps.googleusercontent.com.')
  if (!/^[A-Za-z0-9_-]{12,}$/.test(deploymentId || ''))
    throw Error('Enter the deployment ID from Manage deployments. Paste only the ID.')
  return {clientId, deploymentId}
}
export function readConnection() {
  try {
    const saved=JSON.parse(localStorage.getItem(key))
    return {...settings(saved.clientId,saved.deploymentId), active:saved.active===true}
  } catch { return null }
}
export function remember(config,active=true) {
  try {
    const {clientId,deploymentId}=config
    localStorage.setItem(key,JSON.stringify({clientId,deploymentId,active}))
    return true
  } catch { return false }
}
export const sheetStore=cfg=>openStore({source:null,scope:'sheet:'+cfg.deploymentId,sheet:true})

function checkedResult(data){
  if(typeof data?.revision!=='string'||!data.revision||(!data.plan&&data.plan!==null))
    throw Error('Unexpected Apps Script response. Check the deployed version.')
  if(data.plan!==null){
    const problems=validate(data.plan)
    if(problems.length)throw Error('Invalid sheet data. '+problems.slice(0,3).join(' '))
  }
  return data
}

// The owner-only HTML Service page has Google's built-in RPC bridge. It
// never needs the Pages OAuth client or an access token in the browser.
export function privateSheets(){
  async function call(plan,revision){
    const result=await new Promise((resolve,reject)=>{
      const bridge=globalThis.google?.script?.run
      if(!bridge)return reject(Error('Open your private /exec link in the browser signed in to Google.'))
      const timeout=setTimeout(()=>reject(Error('No response from Apps Script. Retry sync or reopen your private link.')),45000)
      const fail=error=>{clearTimeout(timeout);reject(Error(error?.message||'Apps Script could not sync the plan.'))}
      try {
        const runner=bridge.withFailureHandler(fail).withSuccessHandler(data=>{clearTimeout(timeout);resolve(data)})
        if(!plan)runner.loadFieldbook()
        else runner.saveFieldbook(plan,revision)
      }catch(error){fail(error)}
    })
    const data=checkedResult(result)
    if(!data.plan)throw Error('This sheet is empty. Check your original spreadsheet before making changes.')
    return data
  }
  return {
    connected:()=>true,
    load:()=>call(),
    save(plan,revision){
      const errors=validate(plan)
      if(errors.length)throw Error(errors[0])
      if(!revision)throw Error('Read the spreadsheet before saving.')
      return call(plan,revision)
    }
  }
}

let scriptPromise
export async function prepareGoogle(){
  if(globalThis.google?.accounts?.oauth2)return
  if(!scriptPromise)scriptPromise=new Promise((ok,fail)=>{
    const loader=document.createElement('script')
    loader.src='https://accounts.google.com/gsi/client'
    loader.async=true
    const timeout=setTimeout(()=>loader.onerror(),15000)
    loader.onload=()=>{clearTimeout(timeout);ok()}
    loader.onerror=()=>{
      clearTimeout(timeout)
      scriptPromise=null
      loader.remove()
      fail(Error('Cannot reach Google. Check your connection, then try again.'))
    }
    document.head.append(loader)
  })
  return scriptPromise
}

export function createSheets(config,fetcher=globalThis.fetch) {
  const {clientId,deploymentId}=settings(config.clientId,config.deploymentId)
  let token='', expiry=0
  function disconnect(){token='';expiry=0}
  const connected=()=>!!token&&Date.now()<expiry

  // Hand off a still-valid grant on a same-tab reload. Only a one-use random
  // ticket enters tab storage. There is no token in storage, URLs or caches.
  function leaving(){
    try {
      const worker=navigator.serviceWorker?.controller
      if(!worker||!connected())return
      const ticket=crypto.randomUUID()
      sessionStorage.setItem(ticketKey,ticket)
      worker.postMessage({kind:'fieldbook-leave',ticket,clientId,deploymentId,token,expiry})
    }catch{/* The next page can use Google authorization instead. */}
  }
  async function restore(){
    try {
      const ticket=sessionStorage.getItem(ticketKey)
      sessionStorage.removeItem(ticketKey)
      const worker=navigator.serviceWorker?.controller
      if(!ticket||!worker||performance.getEntriesByType('navigation')[0]?.type!=='reload')return false
      const {port1,port2}=new MessageChannel()
      const grant=await new Promise(resolve=>{
        const timeout=setTimeout(()=>resolve(null),600)
        port1.onmessage=event=>{clearTimeout(timeout);resolve(event.data)}
        worker.postMessage({kind:'fieldbook-resume',ticket,clientId,deploymentId},[port2])
      })
      port1.close()
      if(!grant?.token||!(grant.expiry>Date.now()))return false
      token=grant.token
      expiry=grant.expiry
      return true
    }catch{return false}
  }
  // On boot, ask only for an existing grant. If a browser blocks the popup
  // or Google needs interaction, the user can reconnect from a direct tap.
  function authorize(quiet=false){
    return new Promise((resolve,reject)=>{
      let closed=false,timeout
      function finish(error) {
        if(closed)return
        closed=true
        clearTimeout(timeout)
        if(error)reject(error)
        else resolve()
      }
      const client=globalThis.google.accounts.oauth2.initTokenClient({
        client_id:clientId,scope,include_granted_scopes:false,
        error_callback:()=>finish(Error('Authorization closed. Enable pop-ups and try again.')),
        callback:result=>{
          if(closed)return
          if(!result.access_token||result.error||!globalThis.google.accounts.oauth2.hasGrantedAllScopes(result,scope)){
            finish(Error('Google did not grant the required Sheets access. Your draft is unchanged.'))
            return
          }
          expiry=Date.now()+Math.max(0,Number(result.expires_in)-60)*1000
          if(!(expiry>Date.now()))return finish(Error('Google access expired. Reconnect to continue.'))
          token=result.access_token
          finish()
        }
      })
      timeout=setTimeout(()=>finish(Error('Reconnect to Google to continue.')),quiet?8000:120000)
      try{client.requestAccessToken({prompt:quiet?'none':''})}catch(error){finish(error)}
    })
  }

  async function run(fn,parameters=[]) {
    if(!connected())throw Error('Reconnect to Google before syncing. Your draft is still here.')
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),45000)
    let response,body
    try {
      response=await fetcher(`https://script.googleapis.com/v1/scripts/${deploymentId}:run`,{
        method:'POST',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({function:fn,parameters}),
        credentials:'omit',cache:'no-store',signal:controller.signal
      })
      body=await response.json()
    } catch {
      throw Error('Could not confirm the Google response. Refresh from Sheets before retrying. Your local copy is unchanged.')
    } finally { clearTimeout(timeout) }
    if(response.status===401){
      disconnect()
      throw Error('Your Google session expired. Reconnect to continue.')
    }
    if(response.status===403)throw Error('Google denied access. Check the account, shared Cloud project, API permissions and deployment.')
    if(!response.ok||body.error)throw Error(body.error?.details?.[0]?.errorMessage || body.error?.message || 'Apps Script could not complete the request.')
    return checkedResult(body.response?.result)
  }
  async function save(plan,revision) {
    const errors=validate(plan)
    if(errors.length)throw Error(errors[0])
    if(!revision)throw Error('Read the spreadsheet before saving.')
    return run('saveFieldbook',[plan,revision])
  }
  return {authorize,connected,disconnect,leaving,restore,expiresIn:()=>Math.max(0,expiry-Date.now()),load:()=>run('loadFieldbook'),save}
}
