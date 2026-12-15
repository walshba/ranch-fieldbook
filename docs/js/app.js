import {syncController} from './sync.js'
import {openStore, copyText, parsePlan, planJSON, downloadPlan} from './storage.js'
import {tasks,milestoneFor} from './engine.js'
import {current,taskBy,advance,steps,summary,followSession,goalProgress,planSession} from './guide.js'
import {e,art,icon,btn,only,h,paper,hint} from './ui.js'
import {sessionPage,roadmapPage,groups,taskBody,goalPreview} from './views.js'
import {worldPage,rosterBody} from './atlas.js'
import {forecastPage} from './forecast.js'
import {analyticsPage} from './analytics.js'
import {boardController} from './board.js'
import {attachTimeline,releaseForm,setReleaseDate} from './timeline.js'
import {setStatus,baseline,actualFrom,difference,durationText} from './log.js'
import {finishForm,timePreview,form,input,editProject,editTask,applyForm,auditForm,targetForm,decisionForm} from './forms.js'

const $=s=>document.querySelector(s)
const dialog=$('dialog')
const tabs={session:'Session',roadmap:'Roadmap',world:'Ranch & world',forecast:'Forecast',analytics:'Analytics',board:'Board'}
const report={period:'all',sort:'count',group:'workflow',unit:'day'}
const pageName=()=>Object.hasOwn(tabs,location.hash.slice(1))?location.hash.slice(1):'session'
const initialFilters=()=>({query:'',area:'',status:'',region:'',group:''})
// Only the Apps Script HTML entry point supplies this draft namespace.
// Never select a connection from user-provided query or hash values.
const privateBook=$('#main').dataset.privateBook
const isLocal=!privateBook&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)
// Public sites open a device draft or ask the owner to connect. Roadmap
// files are only fetched on the loopback preview.
let source=isLocal?'./plan.json':null
let store=await openStore({scope:privateBook?'private:'+privateBook:'fieldbook',source,sheet:!!privateBook})
let state=store.state,plan=state.plan,tab=pageName(),duration=2,filters=initialFilters()
let pendingImport,toastTimer,returnFocus
const board=boardController({getPlan:()=>plan,save,modal,close,toast,showError})
const sync=await syncController({modal,close,toast,openData:dataPanel,getStore:()=>store,privateBook,
  notify(snapshot,changed=false){
    if(snapshot){
      state=snapshot
      plan=state.plan
    }
    if(changed)render(true)
    else chrome()
    const panel=dialog.open&&dialog.querySelector('.sync')
    if(panel&&!dialog.dataset.busy)panel.outerHTML=sync.panel(state)
  },
  async replaceStore(next){
    if(!next){
      store=await openStore({scope:'fieldbook',source})
      return boot()
    }
    store=next
    update(store.state,false)
  }
})
const sessionKey='ranch-fieldbook:duration:'+location.pathname
try{
  const saved=Number(localStorage.getItem(sessionKey))
  if(Number.isFinite(saved)&&saved>=.01)duration=saved
}catch{}

// Available time is personal to this device. Setting goals must not cause
// an upload or overwrite a newer roadmap from another device.
const goalDrafts=new Map()
const goalKey=()=>sessionKey+':goals:'+store.scope
function workSession(){
  const key=goalKey()
  if(!goalDrafts.has(key)){
    let saved=null
    try{saved=JSON.parse(localStorage.getItem(key))}catch{}
    goalDrafts.set(key,saved)
  }
  return goalDrafts.get(key)
}
function saveGoals(session){
  const key=goalKey()
  goalDrafts.set(key,session)
  try{
    if(session)localStorage.setItem(key,JSON.stringify(session))
    else localStorage.removeItem(key)
  }catch{toast('Session goals are only available in this tab.')}
}
function setGoals(budget){
  if(!Number.isFinite(budget)||budget<.01)return
  duration=budget
  try{localStorage.setItem(sessionKey,String(duration))}catch{}
  const session=planSession(plan,budget)
  close()
  saveGoals(session.goals.length?session:null)
  render(true)
  $('.goal-panel')?.scrollIntoView({block:'nearest'})
}

function toast(message) {
  clearTimeout(toastTimer)
  const target=dialog.open?$('#dialog-status'):$('#toast')
  target.textContent=message
  toastTimer=setTimeout(()=>target.textContent='',3500)
}
function showError(err) {
  const message=err?.message||String(err)
  if(dialog.open) {
    $('#form-error').textContent=message
    $('#form-error').scrollIntoView({block:'nearest'})
  }else toast(message)
}
function modal(title,content) {
  if(!dialog.open)returnFocus=document.activeElement
  $('#modal').innerHTML=`<div class="modal-head"><h2 id="dialog-title">${e(title)}</h2>${only('close','Close','close')}</div>
    <div id="dialog-status" role="status"></div><div class="modal-body">${content}<p class="error" role="alert" id="form-error"></p></div>`
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  $('.modal-head button').focus({preventScroll:true})
}
function close(){
  if(dialog.open)dialog.close()
  const replacement=returnFocus?.dataset.act?[...document.querySelectorAll('main button,header button')].find(
    b=>b.dataset.act===returnFocus.dataset.act&&b.dataset.id===returnFocus.dataset.id):null
  const focusTarget=returnFocus?.isConnected?returnFocus:replacement
  focusTarget?.focus({preventScroll:true})
  returnFocus=null
}
dialog.addEventListener('cancel',ev=>{ev.preventDefault();if(!dialog.dataset.busy)close()})
dialog.addEventListener('click',ev=>{
  if(ev.target===dialog&&!dialog.dataset.busy&&!dialog.querySelector('form'))close()
})
function chrome() {
  const title=plan?.project.plannerTitle||'Ranch Fieldbook'
  document.title=plan?title+' · '+tabs[tab]:title
  const conflict=state.conflict&&!sync.active()
  $('#warnings').innerHTML=state.warnings.map(m=>hint(m,'warn')).join('')+sync.notice(state)+(conflict?`<div class="notice warn row wrap-row">Both copies changed. Your local edits are safe. ${btn('conflict','Review changes',null,'secondary')}</div>`:'')
  if(!plan&&!source){
    $('#masthead').innerHTML=''
    return
  }
  const saved=!state.persisted&&!(privateBook&&store.memoryOnly)?'Unsaved':conflict?'Conflict':sync.status(state)||(state.dirty?'Local draft':source?.includes('example')?'Example plan':'Saved locally')
  const storageIcon=!state.persisted||conflict?'alert':saved==='Synced'?'save':saved==='Saving…'||saved==='Checking…'?'refresh':'device'
  $('#masthead').innerHTML=`<a class="brand" href="#session">${art('book',43)}<span>${e(title)}</span></a>
    <nav aria-label="Fieldbook">${Object.entries(tabs).map(([id,name])=>`<a href="#${id}" ${id===tab?'aria-current="page"':''}>${icon(id,20)}<span>${id==='world'?'<span class="desktop-only">Ranch &amp; </span>World':name}</span></a>`).join('')}</nav>
    <div class="utilities">
      <button data-act="data" class="save-state ${sync.active()?'linked':''} ${state.dirty?'dirty':''}" aria-label="${saved}. Manage data" title="${saved} · Manage data">${icon(storageIcon,20)}<span>${saved}</span></button>
      ${only('settings','Fieldbook settings','settings')}
    </div>`
}
function openFieldbook() {
  if(privateBook)return `<section class="welcome milestone">
    <img class="welcome-art" src="./assets/ranch-phone.svg" alt="">
    <div class="welcome-body">${art('book',60)}
      <h1>Ranch Fieldbook</h1>
      <p role="status">Opening your private sheet…</p>
      <small>Use the Google account that owns the spreadsheet.</small>
    </div>
  </section>`
  if(source)return paper(`<h1>Open your fieldbook</h1><div class="actions">${btn('refresh','Retry','refresh','primary') }${btn('import','Import a backup','upload','secondary')}</div>`)
  return `<section class="welcome milestone">
    <img class="welcome-art" src="./assets/ranch-phone.svg" alt="">
    <div class="welcome-body">
      ${art('book',60)}
      <h1>Ranch Fieldbook</h1>
      <p>Open your private roadmap on this device.</p>
      <div class="stack small-gap">
        ${btn('sheet-options','Connect Google Sheets','save','primary')}
        ${btn('import','Import a backup','upload','secondary')}
      </div>
      <small>This browser keeps a copy for offline use. Only connect on a device you trust.</small>
    </div>
  </section>`
}
function render(keep=false) {
  const opened=keep?new Map([...document.querySelectorAll('details[data-group]')].map(el=>[el.dataset.group,el.open])):new Map()
  const note=keep&&$('.session-card .notes')?.open
  const logRows=keep?new Map([...document.querySelectorAll('[data-report-row]')].map(el=>[el.dataset.reportRow,el.open])):new Map()
  const focusEl=document.activeElement
  chrome()
  $('#page').innerHTML=!plan?openFieldbook():
    ({session:()=>sessionPage(plan,duration,workSession()),roadmap:()=>roadmapPage(plan,filters),world:()=>worldPage(plan),
      forecast:()=>forecastPage(plan),analytics:()=>analyticsPage(plan,report),board:board.page})[tab]()
  if(tab==='board'&&plan)board.mount()
  for(const d of document.querySelectorAll('details[data-group]'))if(opened.has(d.dataset.group))d.open=opened.get(d.dataset.group)
  if(note&&$('.session-card .notes'))$('.session-card .notes').open=true
  if(tab==='analytics'&&plan){
    attachTimeline(plan,report.unit)
    for(const d of document.querySelectorAll('[data-report-row]'))if(logRows.has(d.dataset.reportRow))d.open=logRows.get(d.dataset.reportRow)
  }
  if(keep&&focusEl?.dataset.step!=null)document.querySelector('#page input[data-step="'+focusEl.dataset.step+'"]')?.focus({preventScroll:true})
}
function update(snapshot,keep=true) {
  state=snapshot
  plan=state.plan
  render(keep)
}
async function save(draft) {
  const activeStore=store
  const next=activeStore.save(draft)
  plan=draft
  $('#page').setAttribute('aria-busy','true')
  try{
    const snapshot=await next
    if(activeStore===store){
      update(snapshot)
      sync.edited()
    }
  }finally{$('#page').removeAttribute('aria-busy')}
}
function go(dest,values={},push=true) {
  close()
  filters={...initialFilters(),...values}
  tab=dest
  if(push&&!privateBook&&location.hash!=='#'+dest)history.pushState(null,'','#'+dest)
  render()
  window.scrollTo(0,0)
  $('#main').focus({preventScroll:true})
}
window.addEventListener('popstate',()=>go(pageName(),{},false))

async function clipboard(text,description) {
  if(await copyText(text))toast(description+' copied')
  else {
    modal('Copy '+description.toLowerCase(),`<p>Select the text and use your device’s copy command.</p><textarea id="copy" readonly rows="12">${e(text)}</textarea>${btn('select','Select all','copy','secondary')}`)
    $('#copy').focus()
    $('#copy').select()
  }
}
function dataPanel() {
  const status=sync.active()?'Viewing your linked sheet draft.':state.dirty||!source?'Viewing a local draft.':'Viewing the bundled '+(source.includes('example')?'example.':'roadmap.')
  const storage=privateBook&&store.memoryOnly?'Keep this page open until Synced. This browser cannot store a local copy.':'Drafts save in this browser. Export a backup before clearing site data.'
  modal('Plan & backups',`<p>${status} ${storage}</p>
    <div class="stack small-gap">
      ${plan?btn('download','Export plan.json','download',sync.active()?'secondary':'primary')+btn('copy-json','Copy JSON','copy','secondary'):''}
      ${btn('import','Import JSON','upload','secondary')}
      ${!sync.active()&&source?btn('refresh','Check for updates','refresh','secondary'):''}
    </div>${sync.panel(state)}`,'data')
}
function changedFields(local,remote) {
  const differences=[]
  const oldTasks=tasks(local), newTasks=tasks(remote)
  const oldById=new Map(oldTasks.map(t=>[t.id,t]))
  const newById=new Map(newTasks.map(t=>[t.id,t]))
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  for(const item of newTasks){
    const old=oldById.get(item.id)
    if(!old)differences.push('Source only · '+item.title)
    else {
      const keys=new Set([...Object.keys(item),...Object.keys(old)])
      const fields=[...keys].filter(k=>!same(old[k],item[k]))
      if(fields.length)differences.push(item.title+' · '+fields.join(', '))
    }
  }
  for(const item of oldTasks)if(!newById.has(item.id))differences.push('Local only · '+item.title)
  for(const key of ['project','schedule','decisions','world','board'])if(!same(local[key],remote[key]))differences.push('Changes in '+key)
  const outline=p=>p.milestones.map(({tasks,...m})=>[m.id,m.title,m.scope,m.goal,tasks.map(t=>t.id)])
  if(!same(outline(local),outline(remote)))differences.push('Checkpoint details or order changed')
  if(!differences.length)return ''
  return `<details class="deps"><summary>Compare changes (${differences.length}) ${icon('down')}</summary>
    <div><ul>${differences.map(item=>`<li>${e(item)}</li>`).join('')}</ul></div></details>`
}
function conflictPanel() {
  const diff=state.conflict
  if(!diff)return dataPanel()
  modal('Review changes',`<p>The source changed since your last edit. You can save either version as a backup before choosing.</p>
    ${changedFields(plan,diff)}
    <div class="stack small-gap">
      ${[plan,diff].map((p,i)=>`<div class="version"><b>${i?'Updated source':'This browser'}</b><small>${e(p.project.plannerTitle)} · ${tasks(p).length} tasks · ${e(current(p)?.title||'Complete')}</small>
        ${btn(i?'incoming':'download','Export copy','download','text')}</div>`).join('')}
      ${btn('local','Keep local changes','check','primary')}
      ${btn('replace','Load updated source','refresh','secondary')}
    </div>`)
}
function inspect(t,previewTime) {
  if(!t)return toast('This task is unavailable in the current plan.')
  const back=previewTime?btn('back-goals','Back to session goals','undo','text',previewTime):''
  modal(milestoneFor(plan,t.id).title,back+taskBody(plan,t),'inspect')
}
function sessionLength(previewTime){
  const active=goalProgress(plan,workSession())
  const value=previewTime??active?.budget??duration
  modal('Fits my session',form('duration',
    input('Available hours','duration',value,'type="number" step="any" min="0.01" inputmode="decimal" required')+
    `<div class="row presets">${[.5,1,2,4].map(j=>btn('preset',h(j),null,'secondary',j)).join('')}</div>
      <div id="fits" aria-live="polite"></div>
      ${active?'<small>This replaces your session goals. Task progress stays saved.</small>':''}`,
    active?'Replace goals':'Use this time'))
  matching(value)
}
function matching(value){
  for(const button of dialog.querySelectorAll('.presets button'))button.setAttribute('aria-pressed',String(Number(button.dataset.id)===value))
  $('#fits').innerHTML=goalPreview(plan,value)
}
function complete(t) {
  modal(t.status==='done'?'Completion log':'Finish task',finishForm(plan,t))
}
async function changeStatus(t,action) {
  const draft=structuredClone(plan)
  const item=taskBy(draft,t.id)
  if(action==='pin')draft.project.nextTaskId=t.id
  else if(action==='archive'||item.archived)item.archived=!item.archived
  else if(action==='advance'&&item.status==='verify')return complete(item)
  else {
    setStatus(item,({todo:'in_progress',in_progress:'verify',done:'todo',blocked:'in_progress'})[t.status])
    if(item.status==='in_progress'&& (draft.schedule.includeStretch||milestoneFor(draft,t.id).scope!=='stretch'))
      draft.project.nextTaskId=t.id
  }
  advance(draft)
  close()
  await save(draft)
  if(action==='pin')go('session')
  else toast(item.archived?'Task archived':item.status==='verify'?'Awaiting in-game verification':'Task updated')
}
async function actions(action,id,el) {
  const task=plan&&taskBy(plan,id)
  if(action.startsWith('board-'))return board.action(action,id)
  if(action.startsWith('sheet-'))return sync.perform(action)
  switch(action){
    case 'close':return close()
    case 'nav':return go(id)
    case 'group':return go('roadmap',{group:id})
    case 'region':return go('roadmap',{region:id})
    case 'verify':return go('roadmap',{status:'verify'})
    case 'schedule-jump':$('#schedule').parentElement.scrollIntoView({block:'start'});return
    case 'reset':return go('roadmap')
    case 'all-dates':report.period='all';return render()
    case 'period':
      report.unit=id
      render(true)
      return $('.unit-pick [aria-pressed=true]').focus({preventScroll:true})
    case 'target-date':return modal('Set release target',releaseForm(plan))
    case 'duration':return sessionLength()
    case 'back-goals':return sessionLength(Number(id))
    case 'set-goals':return setGoals(duration)
    case 'end-session':saveGoals(null);render(true);return toast('Session ended. Task progress saved.')
    case 'preset':$('input[name=duration]').value=id;return matching(Number(id))
    case 'inspect':return inspect(task,el.closest('#fits')?$('input[name=duration]').value:el.closest('dialog')?.querySelector('[data-act=back-goals]')?.dataset.id)
    case 'edit':return modal('Edit task',editTask(plan,id),'edit')
    case 'new':return modal('Add task',editTask(plan,'',id||filters.group),'new')
    case 'add-species':return modal('Schedule species',editTask(plan,'',id,id),'species')
    case 'position':{
      const field=$('input[name=position]'),group=plan.milestones.find(m=>m.id===$('select[name=group]').value)
      field.value=Math.max(1,Math.min(group.tasks.length,Number(field.value)+Number(id)))
      return
    }
    case 'archive':case 'pin':case 'advance':return changeStatus(task,action)
    case 'finish':return complete(task)
    case 'summary':return clipboard(summary(plan),'Progress summary')
    case 'roster':return modal('Echo roster',rosterBody(plan),'roster')
    case 'audit':return modal('Existing species',auditForm(plan,id))
    case 'targets':return modal('Species targets',targetForm(plan))
    case 'decision':{
      const d=plan.decisions.find(v=>v.id===id)
      return modal(d.topic,decisionForm(d))
    }
    case 'settings':return plan?modal('Fieldbook settings',`<div class="stack small-gap">
       ${btn('project','Edit project & milestone','edit','secondary')}
       ${btn('data','Plan & backups','save','secondary')}
       ${btn('summary','Copy progress summary','copy','secondary')}
       ${btn('nav','Schedule & scope','forecast','secondary','forecast')}
       </div><h3>${e(plan.project.workingTitle)}</h3><small>${e(plan.project.engine)}</small><p>${e(plan.project.goal)}</p>`):dataPanel()
    case 'project':return modal('Project details',editProject(plan))
    case 'data':return dataPanel()
    case 'copy-json':return clipboard(planJSON(plan),'JSON')
    case 'select':$('#copy').focus();return $('#copy').select()
    case 'download':return downloadPlan(plan)
    case 'recovery':return downloadPlan(store.recovery)
    case 'incoming':return downloadPlan(state.conflict)
    case 'import':return $('#upload').click()
    case 'import-now':{
      await save(pendingImport)
      saveGoals(null)
      pendingImport=null;go('session');return toast(sync.active()?'Imported into the linked draft':'Imported into this browser')
    }
    case 'refresh':{
      el.disabled=true
      update(await store.load());close()
      if(state.conflict)return conflictPanel()
      return toast(state.warnings.length?'Check the warning in your fieldbook':'Up to date')
    }
    case 'conflict':return conflictPanel()
    case 'replace':return modal('Replace local edits?',`<p>This replaces your local draft with the updated source.</p><div class="actions">${btn('published','Replace draft',null,'primary') }${btn('conflict','Go back',null,'secondary')}</div>`)
    case 'local':case 'published':close();return update(await store.resolve(action),false)
  }
}

document.addEventListener('click',ev=>{
  const a=ev.target.closest('a[href^="#"]')
  if(privateBook&&a?.hash==='#main'){ev.preventDefault();$('#main').focus();return}
  if(a&&Object.hasOwn(tabs,a.hash.slice(1))&&!ev.ctrlKey&&!ev.metaKey&&!ev.shiftKey){
    ev.preventDefault();go(a.hash.slice(1));return
  }
  const el=ev.target.closest('button[data-act]')
  if(el)actions(el.dataset.act,el.dataset.id,el).catch(showError)
})
document.addEventListener('input',({target:el})=>{
  if(el.id==='search'||['area','status'].includes(el.id)){
    filters[el.id==='search'?'query':el.id]=el.value
    $('#groups').innerHTML=groups(plan,filters)
  }
  if(el.id==='dep-search')for(const label of document.querySelectorAll('.deps .tick')){
    label.hidden=!label.textContent.toLowerCase().includes(el.value.toLowerCase())
  }
  if(el.name==='duration')matching(el.valueAsNumber)
  if(el.name==='status'&&el.form?.dataset.form==='task'){
    el.form.querySelector('.completion-fields').hidden=el.value!=='done'
  }
  if(el.form?.dataset.form==='finish'&&['actualHours','minutes'].includes(el.name)){
    const preview=$('#time-preview')
    try{
      preview.textContent=timePreview(actualFrom(new FormData(el.form)),baseline(plan,taskBy(plan,el.form.dataset.id)))
    }catch(err){preview.textContent=err.message}
  }
})
document.addEventListener('change',async({target:el})=>{
  try{
    if(el.dataset.report){
      report[el.dataset.report]=el.value
      render()
      document.querySelector('[data-report="'+el.dataset.report+'"]')?.focus({preventScroll:true})
    }
    if(el.id==='upload'&&el.files[0]) {
      const file=el.files[0]
      el.value=''
      pendingImport=parsePlan(await file.text())
      modal('Import roadmap?',`<p>${e(pendingImport.project.plannerTitle)} · ${tasks(pendingImport).length} tasks.</p>
        <p>${sync.active()?'Importing replaces the linked draft and syncs the imported plan to Sheets.':'Importing replaces this browser’s current draft.'} Export it first if you want a backup.</p>
        <div class="actions">${btn('import-now','Import plan','upload','primary') }${plan?btn('download','Export current','download','secondary'):''}</div>`)
    }
    if(el.dataset.step!=null){
      const draft=structuredClone(plan),t=taskBy(draft,el.dataset.task)
      t.checklist=steps(t)
      t.checklistSource=t.playtest
      t.checklist[el.dataset.step].checked=el.checked
      await save(draft)
      if(dialog.open){
        const scroll=dialog.scrollTop
        inspect(t,dialog.querySelector('[data-act=back-goals]')?.dataset.id)
        dialog.scrollTop=scroll
        dialog.querySelector('input[data-step="'+el.dataset.step+'"]').focus({preventScroll:true})
      }
    }
  }catch(err){showError(err)}
})
document.addEventListener('submit',async ev=>{
  ev.preventDefault()
  const target=ev.target,data=new FormData(target)
  if(target.dataset.saving)return
  target.dataset.saving='true'
  const type=target.dataset.form||target.id
  try {
    if(type==='link')return sync.perform(type,data).catch(showError)
    if(type==='board')return await board.submit(target.dataset.id,data)
    if(type==='duration')return setGoals(Number(data.get('duration')))
    const draft=structuredClone(plan)
    if(type==='target-date')setReleaseDate(draft.schedule,data.get('targetDate'))
    const changed=applyForm(draft,type,target.dataset.id,data)
    if(type==='finish'||type==='task')followSession(plan,draft,workSession())
    await save(draft)
    close()
    if(type==='finish')return toast(changed.actualHours==null?'Completion saved':durationText(changed.actualHours)+' logged · '+difference(changed.actualHours,baseline(plan,changed)))
    if(['targets','audit'].includes(type))modal('Echo roster',rosterBody(plan),'roster')
    if(type==='schedule')window.scrollTo(0,0)
    toast(type==='schedule'?'Forecast updated':'Changes saved'+(state.persisted?' locally':' in memory'))
  }catch(err){showError(err)}
  finally{delete target.dataset.saving}
})

async function boot() {
  if(sync.active()&&sync.cache)store=sync.cache
  let loaded=await store.load()
  if(!sync.active()&&isLocal&&loaded.warnings.some(m=>m.includes('HTTP 404'))){
    source='./example.json'
    store=await openStore({scope:'fieldbook',source})
    loaded=await store.load()
  }
  update(loaded)
}
boot().then(sync.start).catch(showError)

if(!privateBook&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').catch(()=>{
    // Offline reopening is optional. Browser drafts and exports still work.
  })
}

