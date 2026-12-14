import {btn, hint, e, h} from './ui.js'
import {input, form} from './forms.js'
import {tasks, forecast} from './engine.js'
import {createSheets, prepareGoogle, readConnection, remember, settings, sheetStore} from './sheets.js'

// Keep the bundled example, imported local plan and each linked spreadsheet in
// separate browser drafts. A failed sign-in never selects an empty store.
export async function syncController({modal,close,toast,replaceStore,getStore,openData,conflicts}){
  let saved=readConnection(),client=null,revision='',blank=false,prepared=null,busy=false
  let active=!!saved?.active
  const cached=active?await sheetStore(saved):null
  if(!cached?.state.plan)active=false
  function connected(){return active&&!!client?.connected()}
  function status(state){
    if(!active)return ''
    if(!connected())return state.dirty?'Offline draft':'Reconnect'
    if(blank)return 'Empty sheet'
    return state.dirty?'Unsynced':'Synced'
  }
  function panel(state){
    const label=connected()?'Refresh from Sheets':active?'Reconnect to Google':'Connect Google Sheets'
    return `<div class="sync">
      <h3>Google Sheets</h3>
      <p class="quiet">${active?connected()?
        blank?'The sheet is empty. Review this plan before saving it to Google.':
        state.dirty?'Changes are local until you save to Sheets.':'This copy matches your last sync. Refresh to check for other edits.':
        'Viewing the cached sheet. Reconnect to check for changes and save.':
        'Optional private sync across your devices. Use a Google Apps Script deployment you own.'}</p>
      <div class="stack small-gap">
      ${state.conflict?btn('conflict','Resolve changes','alert','secondary'):''}
      ${connected()&&!state.conflict&&(state.dirty||blank)?btn('sheet-review',blank?'Initialize sheet':'Save to Sheets','save','primary'):''}
      ${btn(connected()?'sheet-refresh':active?'sheet-prepare':'sheet-options',label,connected()?'refresh':'save','secondary')}
      ${active?btn('sheet-local','Return to local plan',null,'text'):''}
      </div></div>`
  }
  const options=()=>modal('Connect Google Sheets',form('link',
    `<p>Use the web client ID and owner-only Apps Script deployment from the setup guide. Your private sheet stays separate from the local plan.</p>
      ${input('OAuth web client ID','clientId',saved?.clientId,'required autocapitalize="none" autocomplete="off" spellcheck="false"')}
      ${input('API executable deployment ID','deploymentId',saved?.deploymentId,'required autocapitalize="none" autocomplete="off" spellcheck="false"')}
      <small>Never paste a password, secret or access token. This device remembers only the IDs and your local draft.</small>`,
    'Continue'))
  async function prepare(data){
    const config=data?settings(data.get('clientId').trim(),data.get('deploymentId').trim()):saved
    await prepareGoogle()
    prepared=config
    modal('Authorize Google',`<p>Use the Google account that owns the deployment. The script needs the Google Sheets permission, which covers all spreadsheets you can access.</p>
       <p>The first step reads your sheet. A separate save confirms any upload.</p>
       <div class="actions">${btn('sheet-authorize','Authorize and read','save','primary')}${btn('sheet-options','Edit IDs',null,'secondary')}</div>`)
  }
  async function read(first=false) {
    const anchor=document.querySelector('#dialog-title')
    const api=first?createSheets(prepared):client
    if(first)await api.authorize()
    const result=await api.load()
    if(!anchor?.isConnected||!document.querySelector('dialog').open)return
    const prior=getStore()
    const next=active&&(!first||saved.deploymentId===prepared.deploymentId)?prior:await sheetStore(prepared)
    if(next!==prior&&prior.state.dirty&&!prior.state.persisted)throw Error('Export the unsaved draft before changing sources. Browser storage is unavailable.')
    if(result.plan)await next.receive(result.plan)
    else if(!next.state.plan&&prior.state.plan)await next.save(prior.state.plan)
    if(!next.state.plan)throw Error('Start with a local plan before initializing an empty sheet.')
    if(first){saved=prepared;client=api}
    active=true
    revision=result.revision
    blank=!result.plan
    remember(saved)
    close()
    replaceStore(next)
    if(next.state.conflict)conflicts()
    else if(blank)openData()
    else toast(next.state.dirty?'Sheet checked. Draft retained.':'Loaded from Google Sheets')
  }
  function review(){
    const state=getStore().state
    if(!connected()||state.conflict)return openData()
    const p=state.plan
    modal('Save to Sheets?',`<p><b>${e(p.project.plannerTitle)}</b><br>${tasks(p).length} tasks · ${h(forecast(p).work)} of planned work</p>
      ${p.project.example?hint('This is the public example. Import your full plan first to include your personal notes.','warn'):''}
      <p>${blank?'This will populate the empty sheet.':'This will update the plan tabs in your spreadsheet. A change since your last read will stop the save.'}</p>
      ${p.board?.length?hint('Includes '+p.board.length+' board cards and all attached photos.'):''}
      <div class="actions">${btn('sheet-save','Save to Sheets','save','primary')}${btn('data','Go back',null,'secondary')}</div>`)
  }
  async function save() {
    const store=getStore(),state=store.state
    if(!active||state.conflict)return conflicts()
    const result=await client.save(state.plan,revision)
    if(result.plan===null)throw Error('The sheet was cleared. Refresh from Sheets before saving again.')
    const updated=await store.receive(result.plan)
    revision=result.revision
    blank=false
    close()
    replaceStore(store)
    if(updated.conflict)conflicts()
    else toast(updated.dirty?'Sheet changed. Draft retained. Review before saving again.':'Synced with Google Sheets')
  }
  async function perform(action,data) {
    if(busy)return
    busy=true
    const dlg=document.querySelector('dialog')
    const button=dlg.querySelector('.primary')
    const label=button?.innerHTML
    const stop=ev=>ev.preventDefault()
    const interactive=dlg.querySelectorAll('button')
    // No concurrent edits during the revision check and write.
    const waiting=['sheet-save','sheet-refresh','link','sheet-prepare'].includes(action)
    try {
      if(waiting){
        interactive.forEach(b=>b.disabled=true)
        if(button)button.textContent='Working…'
        dlg.addEventListener('cancel',stop,true)
        dlg.dataset.busy='true'
      }
      switch(action){
        case 'sheet-options':return options()
        case 'sheet-prepare':case 'link':return await prepare(data)
        case 'sheet-authorize':return await read(true)
        case 'sheet-refresh':return await read()
        case 'sheet-review':return review()
        case 'sheet-save':return await save()
        case 'sheet-local':
          if(!getStore().state.persisted&&getStore().state.dirty)throw Error('Storage unavailable. Export this draft before switching plans.')
          client?.disconnect()
          remember(saved,false)
          active=false
          saved.active=false
          close()
          await replaceStore(null)
          return toast('Local plan restored. Your sheet draft stays on this device.')
      }
    }finally{
      busy=false
      if(waiting){
        delete dlg.dataset.busy
        dlg.removeEventListener('cancel',stop,true)
        interactive.forEach(b=>b.disabled=false)
        if(button)button.innerHTML=label
      }
    }
  }
  return {cache:active?cached:null,active:()=>active,connected,status,panel,perform}
}
