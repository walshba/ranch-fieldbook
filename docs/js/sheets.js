// Optional, user-initiated Google access. No token is persisted or sent to our static host.
import { validate } from './engine.js'
import { openStore } from './storage.js'

const scope = 'https://www.googleapis.com/auth/spreadsheets'
const key = 'ranch-fieldbook:connection:' + new URL('../', import.meta.url).pathname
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
export const sheetStore=cfg=>openStore({source:null,scope:'sheet:'+cfg.deploymentId})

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
  // Call from a user click so mobile browsers allow the authorization popup.
  function authorize(){
    return new Promise((resolve,reject)=>{
      const client=globalThis.google.accounts.oauth2.initTokenClient({
        client_id:clientId,scope,include_granted_scopes:false,
        error_callback:()=>reject(Error('Authorization closed. Enable pop-ups and try again.')),
        callback:result=>{
          if(!result.access_token||result.error||!globalThis.google.accounts.oauth2.hasGrantedAllScopes(result,scope)){
            reject(Error('Google did not grant the required Sheets access. Your draft is unchanged.'))
            return
          }
          token=result.access_token
          expiry=Date.now()+Math.max(0,Number(result.expires_in)-60)*1000
          resolve()
        }
      })
      client.requestAccessToken({prompt:''})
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
    const data=body.response?.result
    if(typeof data?.revision!=='string'||!data.revision||(!data.plan&&data.plan!==null))
      throw Error('Unexpected Apps Script response. Check the deployed version.')
    if(data.plan!==null){
      const problems=validate(data.plan)
      if(problems.length)throw Error('Invalid sheet data. '+problems.slice(0,3).join(' '))
    }
    return data
  }
  async function save(plan,revision) {
    const errors=validate(plan)
    if(errors.length)throw Error(errors[0])
    if(!revision)throw Error('Read the spreadsheet before saving.')
    return run('saveFieldbook',[plan,revision])
  }
  return {authorize,connected,disconnect,load:()=>run('loadFieldbook'),save}
}
