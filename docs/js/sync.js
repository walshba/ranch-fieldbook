import {btn, hint, e, h} from './ui.js'
import {input, form} from './forms.js'
import {tasks, forecast} from './engine.js'
import {createSheets, forgetSession, privateSheets, prepareGoogle, readConnection, remember, settings, sheetStore} from './sheets.js'

const saveDelay=1500
const retries=[10000,30000,90000]

// Work only in the linked sheet's private draft. The first write into an
// empty workbook still needs the owner's confirmation.
export async function syncController({modal,close,toast,replaceStore,getStore,openData,notify,privateBook}){
  let saved=privateBook?null:readConnection(),client=privateBook?privateSheets():null
  let revision='',blank=false,prepared=null
  const cached=privateBook?getStore():saved?.active?await sheetStore(saved):null
  let active=!!privateBook||!!cached?.state.plan
  const writable=(store,state)=>state.persisted||!!privateBook&&store.memoryOnly
  let busy=false, phase='', failed='', tried=false, retry=0, lastRead=0
  let timer,expiryTimer,needRead=false,delayed=false,editDue=0
  const dialog=document.querySelector('dialog')
  const online=()=>navigator.onLine!==false
  const connected=()=>active&&!!client?.connected()
  const editing=()=>dialog.open&&!dialog.querySelector('.sync')||
      document.activeElement?.matches('#page input:not([type=checkbox]),#page textarea')||
      !!document.querySelector('#page [data-card]:active')
  function status(state){
    if(!active)return ''
    if(!online())return state.dirty?'Offline draft':'Offline'
    if(phase)return phase
    if(!connected())return tried?'Reconnect':'Checking…'
    if(failed)return 'Retry sync'
    if(blank)return 'Empty sheet'
    return state.dirty?'Pending':'Synced'
  }
  function notice(state){
    if(!active||phase)return ''
    let text='', action=''
    if(!online())text=state.dirty?'Offline. Edits will sync when you reconnect.':'Offline. Viewing your saved copy.'
    else if(!connected()&&tried){
      text=state.dirty?'Changes are on this device. Reconnect to sync.':'Viewing your saved copy. Reconnect for updates.'
      action=btn('sheet-reconnect','Reconnect','refresh','secondary')
    }else if(failed){
      text=failed
      action=btn('sheet-now','Retry sync','refresh','secondary')
    }else if(blank){
      text='This sheet is empty. Review the plan before the first upload.'
      action=btn('data','Review plan','save','secondary')
    }
    return text?`<div class="notice row wrap-row sync-hint"><span>${e(text)}</span>${action}</div>`:''
  }
  function panel(state){
    const label=connected()?'Sync now':active?'Reconnect to Google':'Connect Google Sheets'
    const details=!active?'Connect your private sheet to sync changes across your devices.':
      !online()?'Offline. Changes stay on this device until you reconnect.':
      phase?'Sync in progress. You can keep editing.':
      !connected()?'Reconnect to check for changes and upload pending edits.':
      failed?failed:
      blank?'Review the current plan before the first upload.':
      'Changes sync automatically, including board photos. If devices disagree, the latest edit wins for the whole plan.'
    const recovery=active&&getStore().hasRecovery
    const session=privateBook||!connected()?'':client.remembered()?
      'Google access saved on this device until '+new Date(Date.now()+client.expiresIn()).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'. Returning to the local plan clears it.':
      'Google access is available in this tab only. This browser could not save the session.'
    return `<div class="sync">
      <h3>${privateBook?'Private Google Sheet':'Google Sheets'}${active?' · '+e(status(state)):''}</h3><p class="quiet">${e(details)}</p>
      <div class="stack small-gap">
      ${session?`<small>${e(session)}</small>`:''}
      ${busy?'':[
        connected()&&blank?btn('sheet-review','Initialize sheet','save','primary'):'',
        btn(connected()?'sheet-now':active?'sheet-reconnect':'sheet-options',label,active?'refresh':'save','secondary'),
        active&&!connected()?btn('sheet-options','Edit IDs',null,'text'):'',
        active&&!privateBook?btn('sheet-local','Return to local plan',null,'text'):''
      ].join('')}
      ${recovery?`<small>Another copy was replaced during sync. The last replaced plan is available on this device.</small>
        ${btn('recovery','Export previous copy','download','secondary')}`:''}
      </div></div>`
  }

  function armExpiry(){
    clearTimeout(expiryTimer)
    const api=client
    expiryTimer=setTimeout(()=>{
      if(api!==client||!active)return
      if(connected())return armExpiry()
      api.disconnect()
      if(online()&&!document.hidden)prepareGoogle().catch(()=>{})
      notify()
    },client.expiresIn()+100)
  }
  function schedule(ms=0){
    clearTimeout(timer)
    if(!active||!online()||busy||(!connected()&&tried))return
    timer=setTimeout(()=>sync(),ms)
  }
  function edited(){
    if(!active||blank)return
    editDue=Date.now()+saveDelay
    if(!failed)schedule(saveDelay)
  }
  function resume(force=false){
    if(!active||busy||document.hidden||!online())return
    if(!force&&Date.now()-lastRead<3000)return
    needRead=true
    retry=0
    // A different tab may have reconnected since this one lost access.
    // Check the local grant only. Never repeat blocked Google prompts.
    if(tried&&!connected())return sync()
    schedule()
  }
  function afterEditing(){
    if(delayed&&!editing())schedule()
  }
  function settle(store,result,accepted){
    revision=result.revision
    blank=!result.plan
    lastRead=Date.now()
    if(blank)return store.state
    return store.receive(result.plan,accepted)
  }

  // One request at a time, always read before the first write or after an
  // uncertain response. A stale revision returns the newer sheet in place
  // of a write. Reconcile against edits made while the request was running.
  async function sync(interactive=false){
    if(!active||busy||!online())return
    const store=getStore()
    const reading=needRead||!revision||!connected()||!!failed
    const start=store.state
    if(!reading&&(!start.dirty||!writable(store,start)||blank))return
    if(reading&&!interactive&&editing()){delayed=true;return}
    clearTimeout(timer)
    delayed=false
    busy=true
    const cacheOnly=!connected()&&tried&&!interactive
    phase=cacheOnly?'':reading?'Checking…':'Saving…'
    failed=''
    notify()
    let nextDelay=null
    try{
      if(!connected()){
        tried=true
        const api=createSheets(saved)
        if(interactive||!await api.restore()){
          if(cacheOnly){
            prepareGoogle().catch(()=>{})
            return
          }
          if(!globalThis.google?.accounts?.oauth2)await prepareGoogle()
          await api.authorize(!interactive)
          await api.persist()
        }
        client=api
        armExpiry()
      }
      const result=reading?await client.load():await client.save(start.plan,revision)
      if(getStore()!==store)return
      const accepted=!reading&&!result.conflict&&result.plan?start.plan:null
      if(!accepted&&editing()){
        needRead=delayed=true
        return
      }
      needRead=false
      retry=0
      const previous=store.remoteUpdates,resolutions=store.resolutions
      const snapshot=await settle(store,result,accepted)
      notify(snapshot,previous!==store.remoteUpdates)
      if(resolutions!==store.resolutions)toast('Latest edit kept. Previous copy available in Plan & backups.')
      if(snapshot.dirty&&!blank&&writable(store,snapshot))nextDelay=Math.max(250,editDue-Date.now())
    }catch(error){
      needRead=true
      if(connected()){
        failed=error.message||'Unable to reach Sheets. Your draft is still here.'
        if(retry<retries.length)nextDelay=retries[retry++]
      }else{
        if(online()&&!privateBook)prepareGoogle().catch(()=>{})
        if(interactive)toast(error.message)
      }
    }finally{
      busy=false
      phase=''
      notify()
      if(nextDelay!==null)schedule(nextDelay)
    }
  }
  const options=()=>modal('Connect Google Sheets',form('link',
    `<p>Use your web client ID and owner-only Apps Script deployment. Fieldbook will sync edits and photos automatically on this device.</p>
      ${input('OAuth web client ID','clientId',saved?.clientId,'required autocapitalize="none" autocomplete="off" spellcheck="false"')}
      ${input('API executable deployment ID','deploymentId',saved?.deploymentId,'required autocapitalize="none" autocomplete="off" spellcheck="false"')}
      <small>Never paste a password, secret or access token. This device remembers the IDs and your draft.</small>`,
    'Continue'))
  async function prepare(data){
    const config=settings(data.get('clientId').trim(),data.get('deploymentId').trim())
    await prepareGoogle()
    prepared=config
    modal('Authorize Google',`<p>Use the account that owns the deployment. Google’s permission covers all spreadsheets you can access.</p>
       <p>This device will keep encrypted Google access until it expires, for up to one hour. Use a device you trust.</p>
       <p>Edits to a connected plan sync automatically. A new, empty sheet asks before the first upload.</p>
       <div class="actions">${btn('sheet-authorize','Authorize and read','save','primary')}${btn('sheet-options','Edit IDs',null,'secondary')}</div>`)
  }
  async function connect(){
    const anchor=document.querySelector('#dialog-title')
    const api=createSheets(prepared)
    await api.authorize()
    const result=await api.load()
    if(!anchor?.isConnected||!dialog.open)return
    const prior=getStore()
    const next=active&&saved.deploymentId===prepared.deploymentId?prior:await sheetStore(prepared)
    if(next!==prior&&prior.state.dirty&&!prior.state.persisted)throw Error('Export the unsaved draft before changing sources. Browser storage is unavailable.')
    if(!result.plan&&!next.state.plan&&prior.state.plan)await next.save(prior.state.plan)
    if(!result.plan&&!next.state.plan)throw Error('The sheet is empty. Import a plan here or initialize the sheet from the local planner first.')
    await settle(next,result)
    await client?.disconnect()
    client=api
    saved=prepared
    active=tried=true
    needRead=delayed=false
    retry=0
    failed=''
    if(remember(saved))await client.persist()
    armExpiry()
    close()
    await replaceStore(next)
    if(blank)openData()
    else toast('Connected to Google Sheets')
  }
  function review(){
    if(!connected()||!blank)return openData()
    const p=getStore().state.plan
    modal('Save to Sheets?',`<p><b>${e(p.project.plannerTitle)}</b><br>${tasks(p).length} tasks · ${h(forecast(p).work)} of planned work</p>
      ${p.project.example?hint('This is the example. Import your full plan first to include your personal notes.','warn'):''}
      <p>This will populate the empty sheet. Future edits and board photos will sync automatically.</p>
      <div class="actions">${btn('sheet-save','Save to Sheets','save','primary')}${btn('data','Go back',null,'secondary')}</div>`)
  }
  async function initialize(){
    if(!connected()||!blank)return openData()
    const store=getStore(),sent=store.state.plan
    const result=await client.save(sent,revision)
    if(!result.plan)throw Error('The sheet changed. Check it before initializing again.')
    await settle(store,result,result.conflict?null:sent)
    close()
    await replaceStore(store)
    toast(result.conflict?'Sheet already populated. Loaded the existing plan.':'Synced with Google Sheets')
  }
  async function perform(action,data) {
    if(busy||(privateBook&&action!=='sheet-now'))return
    if(action==='sheet-reconnect'||action==='sheet-now'){
      if(!online())return toast('Offline. Your draft will sync when you reconnect.')
      if(action==='sheet-reconnect'&&!globalThis.google?.accounts?.oauth2){
        await prepareGoogle()
        return modal('Reconnect to Google',btn('sheet-reconnect','Reconnect','refresh','primary'))
      }
      close()
      needRead=true
      retry=0
      return sync(true)
    }
    if(action==='sheet-options')return options()
    if(action==='sheet-review')return review()
    const waiting=['sheet-save','link','sheet-authorize'].includes(action)
    const button=dialog.querySelector('.primary')
    const label=button?.innerHTML
    const stop=ev=>ev.preventDefault()
    const interactive=dialog.querySelectorAll('button')
    busy=true
    try {
      if(waiting){
        interactive.forEach(b=>b.disabled=true)
        if(button)button.textContent='Working…'
        dialog.addEventListener('cancel',stop,true)
        dialog.dataset.busy='true'
      }
      switch(action){
        case 'link':return await prepare(data)
        case 'sheet-authorize':return await connect()
        case 'sheet-save':return await initialize()
        case 'sheet-local':
          if(!getStore().state.persisted&&getStore().state.dirty)throw Error('Export this draft before switching plans. Browser storage is unavailable.')
          clearTimeout(timer)
          clearTimeout(expiryTimer)
          active=false
          remember(saved,false)
          await client?.disconnect()
          client=null
          await forgetSession()
          close()
          await replaceStore(null)
          return toast('Local plan restored. Your sheet draft stays on this device.')
      }
    }finally{
      busy=false
      if(waiting){
        delete dialog.dataset.busy
        dialog.removeEventListener('cancel',stop,true)
        interactive.forEach(b=>b.disabled=false)
        if(button)button.innerHTML=label
      }
      if(active){
        notify()
        if(getStore().state.dirty&&!blank)edited()
      }
    }
  }
  function start(){
    dialog.addEventListener('close',afterEditing)
    document.addEventListener('focusout',()=>{if(delayed)setTimeout(afterEditing,0)})
    document.addEventListener('pointerup',()=>{if(delayed)setTimeout(afterEditing,0)})
    document.addEventListener('visibilitychange',()=>{
      if(!active)return
      if(document.hidden){
        if(connected()&&!needRead&&!failed&&getStore().state.dirty)sync()
      }else{
        notify()
        resume(true)
      }
    })
    window.addEventListener('pageshow',event=>{if(event.persisted)resume(true)})
    window.addEventListener('focus',()=>resume())
    window.addEventListener('online',()=>{if(active){notify();resume(true)}})
    window.addEventListener('offline',()=>{if(active)notify()})
    resume(true)
  }
  return {cache:active?cached:null,active:()=>active,connected,status,panel,notice,perform,start,edited}
}
