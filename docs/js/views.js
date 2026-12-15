import {tasks,ready,blockers,hours,milestoneFor} from './engine.js'
import {active,amount,buildStatus,committed,count,current,focus,goalProgress,outcome,planSession,projectProgress,regionTasks,statuses,steps,taskBy} from './guide.js'
import {mapCard,garden,pen} from './atlas.js'
import {dayName,baseline,durationText,difference} from './log.js'
import {preview} from './forecast.js'
import {e,h,art,btn,only,opt,icon,badge,label,cardHead,paper,hint,empty} from './ui.js'

const progress=list=>count(list)+' / '+list.length
function scopeCounts(plan,release){
  const foundations=plan.milestones.filter(m=>m.scope==='foundation').flatMap(active)
  return (foundations.length?progress(foundations)+' foundations · ':'')+
    progress(release)+' release tasks complete'+(plan.schedule.includeStretch?' (with stretch)':'')
}
const goTask=(t,detail='')=>`<button class="link-row" data-act="inspect" data-id="${t.id}"><span>${e(t.title)}${detail?`<small>${e(detail)}</small>`:''}</span>${icon('right',16)}</button>`
export function progressStrip(plan) {
  const {done,total,percent,label}=projectProgress(plan)
  const tally=total?`${done} of ${total} tasks done`:'No active tasks'
  const description='Includes working foundations and release tasks'+(plan.schedule.includeStretch?' plus stretch tasks.':'.')
  return `<div class="project-progress" title="${description}">
    <span class="progress-label">${art('core',24)} Project progress</span>
    <span class="progress-tally">${tally}</span>
    <div class="progress-track" role="progressbar" aria-label="Project progress"
      aria-valuemin="0" aria-valuemax="100" aria-valuenow="${label}"
      aria-valuetext="${label}%. ${tally}. ${description}">
      <i style="width:${percent}%"></i>
    </div>
    <strong>${label}%</strong>
  </div>`
}

function banner(plan){
  const [title,...subtitle]=focus(plan).split(/\s*·\s*/), name=subtitle.join(' · ')||title
  const group=plan.milestones.find(m=>m.id==='loop')
  const list=group?active(group):committed(plan)
  const finished=count(list)
  return `<section class="milestone" aria-label="Current milestone"><div class="banner">
    <picture><source media="(max-width: 760px)" srcset="./assets/ranch-phone.svg">
    <img src="./assets/ranch.svg" alt="" fetchpriority="high"></picture>
    <div class="banner-info">
      <span class="sign">${subtitle.length?e(title):'Current focus'}</span>
      <h1 class="${name.length>16?'long':''}">${e(name)}</h1>
      <button class="loop" data-act="group" data-id="${group?.id||''}">
        ${icon('play',15)}<b>${group?'First playable loop':'Release'}</b> <span>·</span> ${finished===list.length?'Complete':h(amount(list))+' left'} ${icon('right',15)}
      </button>
    </div>
  </div>${progressStrip(plan)}</section>`
}

export function checklist(t) {
  const list=steps(t)
  if(!list.length)return empty('Add a playtest in Edit task.')
  return `<div class="checklist">
    <div class="row">${label('checklist','In-game checklist')}<span class="small-count">${list.filter(s=>s.checked).length} / ${list.length}</span></div>
    ${list.map((item,i)=>`<label class="tick"><input type="checkbox" data-task="${t.id}" data-step="${i}" ${item.checked?'checked':''}><span>${e(item.text)}</span></label>`).join('')}
  </div>`
}

export function details(plan,t,open=false) {
  const files=t.inputFiles.map(file=>`<code>${e(file)}</code>`)
  const diagram=['clear-facility','garden','garden-upgrade','kits'].includes(t.id)?garden():['cores','contain','pen-sign','pen-upgrade'].includes(t.id)?pen():''
  return `<details class="notes" ${open?'open':''}><summary>${icon('folder')} Files &amp; game notes ${files.length?'('+files.length+')':''} ${icon('down')}</summary>
    ${files.length?`<div class="files">${files.join('')}</div>`:'<p class="quiet">No files specified yet.</p>'}
    <p class="wrap">${e(t.notes)}</p>${diagram}
    ${t.dependsOn.length?`<h3>Prerequisites</h3>${t.dependsOn.map(id=>{
      const dep=taskBy(plan,id)
      return goTask(dep,dep.archived?'Archived':statuses[dep.status])
    }).join('')}`:''}
    <small>Task ID · ${e(t.id)}</small></details>`
}
export function taskBody(plan,t,session=false,duration=2,goals='') {
  const blocked=blockers(plan,t)
  const possible=ready(plan)
  const alt=possible.find(v=>v.id!==t.id&&hours(v)<=duration)
  const tooLong=hours(t)>duration
  const fitting=tooLong&&t.id==='clear-facility'?'The starter garden works. Check installation first.':tooLong?'This task may take multiple sessions.':''
  const alternative=session && !goals && (tooLong||!possible.includes(t)) && alt
  const eligible=possible.includes(t)
  const action=t.archived?'Restore task':t.status==='done'?'Reopen':t.status==='verify'?'Mark complete':t.status==='in_progress'?'Mark to verify':'Start task'
  const open=!t.archived&&t.status!=='done'
  const canPin=open&&!session&&current(plan)?.id!==t.id&&
    (plan.schedule.includeStretch||milestoneFor(plan,t.id).scope!=='stretch')
  return `<div class="task-intro">
    <div class="row align-start"><h2 class="task-title">${e(t.title)}</h2>${only('edit','Edit task','edit',t.id,'edit-task')}</div>
    <div class="metadata">${badge(plan,t,eligible)}<span>${icon('clock',16)} ${t.status==='done'?(baseline(plan,t)==null?'No estimate':h(baseline(plan,t))+' estimate'):h(hours(t))+(t.remainingHours!=null?' left':' estimate')}</span><span>${icon('tag',16)} ${e(t.area)}</span>${t.actualHours!=null?`<span>${h(t.actualHours)} logged</span>`:''}</div>
    <p class="outcome">${e(outcome(plan,t))}</p>
    ${open&&(blocked.length||t.status==='blocked')?`<div class="blockers"><strong>${blocked.length?'Usually done first':'Marked as blocked'}</strong>
      <small>You can still start or complete this task now.</small>
      ${blocked.map(b=>goTask(b,b.archived?'Archived':statuses[b.status])).join('')}</div>`:''}
    ${t.status==='done'?`<div class="task-log">
      <b>${t.completedOn?dayName(t.completedOn):'No completion date'}</b>
      <small>${t.actualHours==null?'No time logged':e(durationText(t.actualHours)+' actual · '+difference(t.actualHours,baseline(plan,t)))}${t.workflow?' · '+e(t.workflow):''}</small>
      ${btn('finish',t.completedOn?'Edit time & date':'Add time & date','clock','text',t.id)}</div>`:''}
    ${!t.archived&&milestoneFor(plan,t.id).scope==='stretch'&&!plan.schedule.includeStretch?hint('Stretch scope is off. This work is outside the current estimate.'):''}
    ${alternative?`<div class="blockers"><strong>Fits your session</strong>${goTask(alt,h(hours(alt)))}</div>`:''}
    <div class="actions">
      ${btn('advance',action,action==='Start task'?'play':'check','primary',t.id)}
      ${canPin?btn('pin','Make current','session','secondary',t.id):''}
      ${open&&t.status!=='verify'?btn('finish','Mark complete','check',session?'secondary':'text',t.id):''}
    </div>
    ${session&&tooLong&&!alternative&&!goals?`<div class="fit-note">${icon(t.id==='clear-facility'?'done':'clock',16)}<span>${e(fitting)}</span></div>`:''}
    </div>
    ${goals}
    ${checklist(t)}
    ${details(plan,t,!session)}`
}
export function verification(plan) {
  const verify=committed(plan).filter(t=>t.status==='verify')
  return verify.length?paper(`${cardHead('checklist','To verify · '+verify.length,'verify')}${verify.map(t=>goTask(t)).join('')}`,'compact'):''
}
function goalRows(progress){
  return `<ol class="goal-list">${progress.rows.map(({task,estimate,done,after,changed},i)=>{
    const state=done?'Done':task.status==='blocked'?'Marked as blocked':changed?'Check prerequisites':
      after.length?(after.length===1?'After goal ':'After goals ')+after.join(' + '):
      task.status==='in_progress'?'In progress':task.status==='verify'?'To verify':'Ready now'
    return `<li><button type="button" data-act="inspect" data-id="${e(task.id)}" class="goal-row ${done?'finished':changed||after.length?'later':'available'}">
      <span class="goal-number">${done?icon('check',17):i+1}</span>
      <span class="goal-name"><span>${e(task.title)}</span><small>${state}</small></span>
      <span class="goal-time">${durationText(done?estimate:hours(task))}</span>${icon('right',15)}
    </button></li>`
  }).join('')}</ol>`
}
export function goalPreview(plan,budget){
  if(!Number.isFinite(budget)||budget<.01)return hint('Enter the time you have available in hours.')
  const progress=goalProgress(plan,planSession(plan,budget))
  if(!progress)return hint('No ready task fits this time. The current task stays in view.')
  const {rows,planned}=progress
  const alternatives=ready(plan).filter(t=>hours(t)<=budget&&!rows.some(row=>row.task===t))
  return `<div class="goal-summary"><b>${rows.length} ${rows.length===1?'goal':'goals'}</b>
      <span>${durationText(planned)} of ${durationText(budget)} planned</span></div>
    ${goalRows(progress)}
    ${alternatives.length?`<details class="goal-alternatives"><summary>Other ready tasks (${alternatives.length}) ${icon('down',16)}</summary>
      ${alternatives.map(t=>goTask(t,durationText(hours(t)))).join('')}</details>`:''}`
}
function goalsPanel(progress,tracking){
  const {rows,completed,planned,remaining}=progress
  const finished=completed===rows.length
  const title=finished?'Goals complete':tracking?'Session goals':'Suggested goals'
  const summary=tracking?`${completed} of ${rows.length} done`:`${rows.length} goals`
  const action=tracking?btn('end-session',finished?'Finish session':'End session',null,'text'):
    btn('set-goals','Set goals',null,'text')
  return `<section class="goal-panel" aria-label="${title}">
    <div class="row">${label(finished?'core':'book',title)}${action}</div>
    <div class="goal-summary"><b>${summary}</b><span>${durationText(planned)} planned${tracking&&!finished&&(completed||remaining!==planned)?' · '+durationText(remaining)+' left':''}</span></div>
    ${goalRows(progress)}
  </section>`
}
export function sessionPage(plan,duration,session=null) {
  const t=current(plan)
  const selected=committed(plan)
  const activeGoals=goalProgress(plan,session)
  const suggested=activeGoals?null:goalProgress(plan,planSession(plan,duration))
  const goals=activeGoals||(suggested?.rows.length>1?suggested:null)
  const after=t?selected.filter(item=>['todo','in_progress'].includes(item.status)&&item.dependsOn.includes(t.id)&&blockers(plan,item).length===1&&!goals?.rows.some(row=>row.task===item)):[]
  const panel=goals?goalsPanel(goals,!!activeGoals):''
  const inSession=activeGoals?.rows.some(row=>row.task===t)
  const separate=activeGoals&&!inSession
  const budget=activeGoals?.budget??duration
  return `${banner(plan)}
  <div class="page-grid session">
    <div class="stack">
      ${paper(`${separate?panel:''}<div class="row session-top">
        <div class="kicker">${art('flag',25)}${inSession?'This session':separate?'Current task':'Next session'}</div>
        <button type="button" class="session-length" data-act="duration" aria-label="Fits my session, ${h(budget)} available">${icon('clock',16)} ${h(budget)}<span>${activeGoals?'total':'available'}</span>${icon('down',15)}</button>
      </div>
      ${t?taskBody(plan,t,true,budget,separate?'':panel):`<div class="task-intro"><h2>All caught up</h2><p>Check the roadmap for archived work and optional goals.</p>${btn('nav','Open roadmap','roadmap','primary','roadmap')}</div>`}
      ${after.length?`<div class="up-next"><strong>Suggested next</strong>${after.map(item=>goTask(item,h(hours(item))+' · '+item.area)).join('')}</div>`:''}`,'session-card')}
    </div>
    <aside class="stack">
      ${mapCard(plan)}
      ${preview(plan)}
      ${verification(plan)}
      ${paper(`${cardHead('book','Progress notes','nav','roadmap')}
        <p>${e(buildStatus(plan))}</p><p>${scopeCounts(plan,selected)}</p>
        <p class="quiet">${e(plan.project.releaseGoal)}</p>
        ${btn('summary','Copy progress summary','copy','secondary')}`,'compact')}
    </aside>
  </div>`
}

const areaOptions=plan=>[...new Set(tasks(plan).map(t=>t.area))].sort()
export function roadmapPage(plan,filters) {
  const list=committed(plan)
  return `<div class="page-title"><h1>Roadmap</h1>${btn('new','Add task','plus','primary')}</div>
    ${progressStrip(plan)}
    <div class="row wrap-row"><p class="quiet">${scopeCounts(plan,list)} · ${h(amount(list))} left before contingency</p>${btn('summary','Copy progress','copy','text')}</div>
    ${verification(plan)}
    <div class="filters">
      <label class="search">${icon('search')}<input id="search" aria-label="Search tasks" type="search" placeholder="Search tasks or notes" value="${e(filters.query)}"></label>
      <select id="area" aria-label="Filter by area">${opt('','All areas') }${areaOptions(plan).map(a=>opt(a,a,filters.area)).join('')}</select>
      <select id="status" aria-label="Filter by status">${Object.entries({'':'All statuses',ready:'Ready',...statuses,archived:'Archived'}).map(([v,txt])=>opt(v,txt,filters.status)).join('')}</select>
      ${btn('reset','Reset','refresh','text')}
    </div><div id="groups">${groups(plan,filters)}</div>`
}

export function groups(plan,filters){
  const {region,status,query,area,group}=filters
  const filtering=region||status||query||area||group
  const allowed=new Set(regionTasks(plan,region))
  const eligible=new Set(ready(plan))
  const matches=t=>allowed.has(t)&&!!t.archived===(status==='archived')&&
    (!status||status==='archived'||(status==='ready'?eligible.has(t):status==='blocked'?(t.status==='blocked'||t.status!=='done'&&blockers(plan,t).length):t.status===status))&&
    (!area||t.area===area)&&[t.title,t.area,t.notes,t.id,t.playtest,...t.inputFiles].join(' ').toLowerCase().includes(query.toLowerCase().trim())
  const rows=plan.milestones.map(m=>{
    const filtered=m.tasks.filter(matches)
    if((filtering&&!filtered.length)||(group&&group!==m.id))return ''
    const list=active(m)
    const open=filtering||m.id===milestoneFor(plan,current(plan)?.id)?.id
    return `<details data-group="${m.id}" class="paper chapter" ${open?'open':''}>
      <summary>${icon('right')} <span class="chapter-name">${e(m.title)}${m.scope==='stretch'?' · Optional':''}</span>
        <span class="chapter-numbers">${progress(list)} done · ${h(amount(list))} left</span></summary>
      <p class="quiet">${e(m.scope==='stretch'&&plan.schedule.includeStretch?'Included in the current forecast.':m.goal)}</p>
      ${filtered.map(t=>{
        const waiting=blockers(plan,t)
        const blocker=waiting.length&&t.status!=='done'?'Suggested first · '+waiting.map(b=>b.title).join(', '):''
        return `<div class="task-row ${t.id===current(plan)?.id?'current':''}">
          <button class="inspect" data-act="inspect" data-id="${t.id}">
            <span class="row-title"><b>${e(t.title)}</b>
              <small>${e(t.area)} · ${h(hours(t))}${blocker?' · '+e(blocker):''}</small></span>
            ${badge(plan,t,eligible.has(t))}
          </button>
          ${only('edit','Edit '+t.title,'edit',t.id)}
        </div>`
      }).join('')}
      ${btn('new','Add task','plus','text add-below',m.id)}
    </details>`
  }).join('')
  const filterName=region||plan.milestones.find(m=>m.id===group)?.title
  return (filterName?btn('reset',filterName,'close','secondary filter-token'):'')+(rows||empty('No matching tasks. Try another search or reset the filters.'))
}
