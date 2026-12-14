import {tasks,milestoneFor,localDate,blockers} from './engine.js'
import {setStatus,baseline,actualFrom,durationText,difference} from './log.js'
import {focus,taskBy,statuses,biomeOf,roster,uniqueId,advance,steps} from './guide.js'
import {e,h,btn,opt,icon,hint} from './ui.js'
const lines=value=>value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
const number=value=>value===''?null:Number(value)
export const input=(title,name,value,attrs='')=>`<label>${e(title)}<input name="${name}" value="${e(value)}" ${attrs}></label>`
const textarea=(title,name,value,rows=3)=>`<label>${e(title)}<textarea rows="${rows}" name="${name}">${e(value)}</textarea></label>`
const amountInput=(title,name,value,required=false)=>input(title,name,value,`type="number" min="0" step="any" inputmode="decimal" ${required?'required':''}`)
export const form=(name,content,button,id='',extra='')=>`<form class="fields" data-form="${name}" data-id="${e(id)}">${content}
    <div class="form-actions"><button type="submit" class="primary">${icon('check')}${e(button)}</button>${btn('close','Cancel',null,'secondary')}${extra}</div></form>`
function workflowField(plan,t){
  const labels=new Set(['Programming','Art','Design','Playtesting','Bug fixes','Writing','Audio',...tasks(plan).map(v=>v.workflow).filter(Boolean)])
  return input('Workflow (optional)','workflow',t.workflow,`list="workflows" placeholder="${e(t.area||'Defaults to task area')}"`)+
    `<datalist id="workflows">${[...labels].map(v=>opt(v,v)).join('')}</datalist>`
}
function dateField(t,required=false){
  return input('Completed on','completedOn',t.status==='done'?t.completedOn:localDate(),`type="date" max="${localDate()}" ${required?'required':''}`)
}
export function timePreview(actual,planned){
  return actual==null?'Leave time blank to log it later.':durationText(actual)+' actual · '+difference(actual,planned)
}
export function finishForm(plan,t){
  const editing=t.status==='done'
  const unchecked=steps(t).filter(s=>!s.checked).length
  const prior=blockers(plan,t)
  const expected=baseline(plan,t)
  const mins=t.actualHours==null?null:Math.round(t.actualHours*60)
  return form('finish',`
    <div class="finish-intro"><b>${e(t.title)}</b>
      <p class="quiet">${e(t.area)} · ${expected==null?'No original estimate':e(durationText(expected))+' estimated'}</p>
      ${editing?'':hint((unchecked?unchecked+' unchecked playtest steps. ':'')+'Confirm you tested this in Godot.'+
        (prior.length?' Earlier work still open: '+prior.map(p=>p.title).join(', ')+'. You can finish this task independently.':''))}
    </div>
    <div class="time-entry">
      <div class="two">
        ${amountInput('Total hours','actualHours',mins==null?'':Math.floor(mins/60))}
        ${input('Minutes','minutes',mins==null?'':mins%60,'type="number" min="0" max="59" step="1" inputmode="numeric"')}
      </div>
      <output id="time-preview" aria-live="polite">${e(timePreview(t.actualHours,expected))}</output>
    </div>
    ${dateField(t,true)}
    ${workflowField(plan,t)}
    <small>Analytics credits the whole task to the day you finish. The workflow defaults to the task area.</small>`,
    editing?'Save time & date':'Mark complete',t.id)
}
export function editProject(plan){
  const p=plan.project
  return form('project',input('Fieldbook name','plannerTitle',p.plannerTitle,'required maxlength="64"')+
    input('Working title','workingTitle',p.workingTitle)+input('Current milestone','focus',focus(plan),'required maxlength="80"')+
    textarea('Development status','buildStatus',p.buildStatus)+textarea('Release goal','releaseGoal',p.releaseGoal)+
    textarea('Later ideas, one per line','laterIdeas',p.laterIdeas.join('\n'),4),'Save project')
}
export function editTask(plan,id,groupId,regionId) {
  const group=plan.milestones.find(m=>m.id===(groupId||regionId))||milestoneFor(plan,id)||plan.milestones.find(m=>m.scope==='release')
  const t=taskBy(plan,id)||{title:'',area:regionId?'Echoes':'',dependsOn:[],inputFiles:[],status:'todo',estimateHours:regionId?8:1}
  const bio=biomeOf(t)||regionId
  const prerequisites=new Set(t.dependsOn)
  if(regionId) {
    const map=taskBy(plan,(regionId==='echo-wilds'?'wilds':regionId)+'-map')
    if(map)prerequisites.add(map.id)
  }
  const candidates=tasks(plan).filter(v=>v!==t&&(!v.archived||prerequisites.has(v.id)))
  candidates.sort((a,b)=>Number(prerequisites.has(b.id))-Number(prerequisites.has(a.id)))
  const text=`${id?`<small class="quiet">Stable ID · ${t.id}</small>`:''}
    ${input('Task title','title',t.title,'required')}
    ${bio?input('Species name (leave blank if unassigned)','speciesName',t.speciesName)+`<input type="hidden" name="speciesBiome" value="${e(bio)}">`:''}
    <div class="two">
      ${input('Area','area',t.area,'required list="areas"')}<datalist id="areas">${[...new Set(tasks(plan).map(v=>v.area))].map(v=>opt(v,v)).join('')}</datalist>
      <label>Status<select name="status">${Object.entries(statuses).map(([v,label])=>opt(v,label,t.status)).join('')}</select></label>
    </div>
    <label>Checkpoint<select name="group">${plan.milestones.map(m=>opt(m.id,m.title,group.id)).join('')}</select></label>
    <div class="three">${amountInput('Estimate (h)','estimateHours',t.estimateHours,true)}
      ${amountInput('Actual (h)','actualHours',t.actualHours)}
      ${amountInput('Left (h)','remainingHours',t.remainingHours)}</div>
    <small class="quiet">Leave hours left blank to use the estimate. Zero hours leaves the status unchanged.</small>
    <div class="completion-fields" ${t.status==='done'?'':'hidden'}>${dateField(t)}</div>
    ${workflowField(plan,t)}
    ${id?`<div class="row move"><label>Position in checkpoint<input name="position" type="number" inputmode="numeric" min="1" value="${group.tasks.indexOf(t)+1}" required></label>
       ${btn('position','Up','up','secondary','-1') }${btn('position','Down','down','secondary','1')}</div>`:''}
    <details class="deps"><summary>Prerequisites (${prerequisites.size}) ${icon('down')}</summary>
      <input id="dep-search" placeholder="Find a task" type="search" aria-label="Search prerequisites">
      <div>${candidates.map(v=>`<label class="tick"><input type="checkbox" name="dep" value="${v.id}" ${prerequisites.has(v.id)?'checked':''}>${e(v.title)}</label>`).join('')}</div>
    </details>
    ${textarea('Player outcome (optional)','outcome',t.outcome,2)}
    ${textarea('Game notes','notes',t.notes,4)}
    ${textarea('In-game playtest','playtest',t.playtest,4)}
    ${textarea('Required files, one per line','inputFiles',t.inputFiles.join('\n'),3)}
    ${id?'<small>Changing the playtest resets its checkmarks.</small>':''}`
  return form('task',text,id?'Save changes':'Add task',id,id?btn('archive',t.archived?'Restore':'Archive','archive','text danger',id):'')
}

export function updateTask(plan,id,data) {
  const old=taskBy(plan,id)
  const prior=milestoneFor(plan,id)
  const value=key=>data.get(key).trim()
  const t=old||{id:uniqueId(value('title'),tasks(plan))}
  if(old&&value('playtest')!==t.playtest){
    delete t.checklist
    delete t.checklistSource
  }
  for (const key of ['title','area','notes','playtest'])t[key]=value(key)
  if(t.outcome||value('outcome'))t.outcome=value('outcome')
  if(data.has('speciesBiome')){
    t.speciesBiome=value('speciesBiome')
    t.speciesName=value('speciesName')
  }
  for(const key of ['estimateHours','actualHours','remainingHours'])t[key]=number(value(key))
  if(data.has('workflow'))t.workflow=value('workflow')
  setStatus(t,value('status'),data.get('completedOn')??undefined)
  t.dependsOn=data.getAll('dep')
  t.inputFiles=lines(data.get('inputFiles'))
  const group=plan.milestones.find(m=>m.id===data.get('group'))
  if(old)prior.tasks.splice(prior.tasks.indexOf(old),1)
  if(prior===group)group.tasks.splice(Number(data.get('position'))-1,0,t)
  else group.tasks.push(t)
  advance(plan)
  return t
}

export function decisionForm(d) {
  return form('decision',`<p>${e(d.context)}</p>
    ${textarea('Resolution','resolution',d.resolution,5)}
    <label class="tick"><input type="checkbox" name="resolved" ${d.status==='resolved'?'checked':''}>Mark resolved</label>`,'Save decision',d.id)
}
export function auditForm(plan,id) {
  const slot=roster(plan).audits.find(s=>s.id===id)
  return form('audit',`${input('Species name','species',slot.name)}
    <label class="tick"><input type="checkbox" name="audited" ${slot.audited?'checked':''}>Audit complete</label>
    <p>Check the art, behavior, taming, diet, drops and save identity. Add a task for any missing work.</p>`,'Save audit',id)
}
export function targetForm(plan) {
  return form('targets',plan.world.biomes.map(b=>`<fieldset><legend>${e(b.name)}</legend><div class="two">
    ${input('Base','base-'+b.id,b.baseSpecies,'type="number" min="0" inputmode="numeric" required')}
    ${input('With stretch','stretch-'+b.id,b.stretchSpecies,'type="number" min="0" inputmode="numeric" required')}</div></fieldset>`).join('')+
    hint('Update tasks separately to budget for roster changes.'),'Save targets')
}

export function applyForm(p,type,id,data) {
  const val=key=>data.get(key)?.trim()
  if(type==='task')return updateTask(p,id,data)
  if(type==='finish'){
    const t=taskBy(p,id)
    t.actualHours=actualFrom(data)
    t.workflow=val('workflow')||''
    setStatus(t,'done',val('completedOn'))
    advance(p)
    return t
  }
  if(type==='project') {
    const values=Object.fromEntries(data)
    values.laterIdeas=lines(values.laterIdeas)
    Object.assign(p.project,values)
  }
  if(type==='decision') {
    const d=p.decisions.find(v=>v.id===id)
    d.resolution=val('resolution')
    d.status=data.has('resolved')?'resolved':'open'
    if(!d.resolution&&d.status==='resolved')throw Error('Add a resolution before closing this question.')
  }
  if(type==='audit') {
    const {audits}=roster(p)
    const s=audits.find(v=>v.id===id)
    s.name=val('species')
    s.audited=data.has('audited')
    if(s.audited&&!s.name)throw Error('Name the species before completing its audit.')
    p.world.species=[...audits,...(p.world.species||[]).filter(v=>v.taskId)]
  }
  if(type==='targets')for(const b of p.world.biomes) {
    b.baseSpecies=Number(val('base-'+b.id))
    b.stretchSpecies=Number(val('stretch-'+b.id))
  }
  if(type==='schedule') {
    for(const key of ['targetWeeks','hoursPerWeek','contingencyPercent'])p.schedule[key]=Number(val(key))
    p.schedule.startDate=val('startDate')||null
    p.schedule.includeStretch=data.has('includeStretch')
    advance(p)
  }
}
