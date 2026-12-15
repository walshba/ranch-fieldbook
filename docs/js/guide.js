import { tasks, milestoneFor, suggest, hours, forecast, sessionGoals } from './engine.js'

export const statuses = {todo:'To do', in_progress:'In progress', verify:'To verify', blocked:'Blocked', done:'Done'}
export const focus = plan => plan.project.focus || 'Milestone 4 · Ranch Plots'
export const taskBy = (plan,id) => tasks(plan).find(item => item.id===id)
export const active = group => group.tasks.filter(t => !t.archived)
export const unfinished = group => active(group).filter(t => t.status!=='done')
export const committed = plan => plan.milestones.filter(m=>m.scope==='release'||(m.scope==='stretch'&&plan.schedule.includeStretch)).flatMap(active)
export const amount = list => +list.reduce((n,t)=>n+hours(t),0).toFixed(3)
export const count = list => list.filter(t=>t.status==='done').length
// Count completed tasks separately from release effort: foundations have no hour estimates.
export function projectProgress(plan) {
  const scope = plan.milestones
    .filter(group => group.scope !== 'stretch' || plan.schedule.includeStretch)
    .flatMap(active)
  const done = count(scope)
  const total = scope.length
  const percent = total ? done / total * 100 : 0
  // Don't round an incomplete roadmap up to 100%.
  const label = done === total && total ? 100 : Math.min(99, Math.round(percent))
  return { done, total, percent, label }
}
export const current = plan => {
  const pinned = taskBy(plan,plan.project.nextTaskId)
  if (pinned && !pinned.archived && pinned.status!=='done' &&
      (plan.schedule.includeStretch || milestoneFor(plan,pinned.id).scope!=='stretch')) return pinned
  return suggest(plan) || committed(plan).find(t=>t.status==='verify') || committed(plan).find(t=>t.status!=='done')
}
export function advance(plan) {
  const t=current(plan)
  plan.project.nextTaskId=t?.id ?? null
}

// Keep the agreed list and its original time budget. The roadmap remains
// the only source of task titles, completion, and outstanding prerequisites.
export function planSession(plan,budget){
  return {budget,goals:sessionGoals(plan,budget).map(t=>({id:t.id,estimate:hours(t)}))}
}
export function goalProgress(plan,session){
  if(!Number.isFinite(session?.budget)||session.budget<=0||!Array.isArray(session.goals))return null
  const byId=new Map(tasks(plan).map(t=>[t.id,t]))
  const excluded=new Set(plan.schedule.includeStretch?[]:plan.milestones.filter(m=>m.scope==='stretch').flatMap(m=>m.tasks))
  const positions=new Map(),rows=[]
  let planned=0,remaining=0,completed=0
  for(const goal of session.goals){
    const task=byId.get(goal?.id)
    if(!task||task.archived||excluded.has(task)||positions.has(task.id)||
      !Number.isFinite(goal.estimate)||goal.estimate<0)continue
    const done=task.status==='done'
    const pending=done?[]:task.dependsOn.filter(id=>byId.get(id)?.status!=='done')
    const after=pending.map(id=>positions.get(id)).sort((a,b)=>a-b)
    const changed=after.includes(undefined)||task.status==='blocked'
    positions.set(task.id,rows.length+1)
    planned+=goal.estimate
    remaining+=hours(task)
    if(done)completed++
    rows.push({task,estimate:goal.estimate,done,after,changed})
  }
  return rows.length?{rows,budget:session.budget,planned:+planned.toPrecision(15),remaining:+remaining.toPrecision(15),completed}:null
}

// Changing focus is a real roadmap edit only when finishing the current
// goal. Keep manual pins and out-of-order completions under the user's control.
export function followSession(before,plan,session){
  if(!session)return
  const id=current(before)?.id
  if(!id||taskBy(plan,id)?.status!=='done')return
  const progress=goalProgress(plan,session)
  if(!progress?.rows.some(row=>row.task.id===id))return
  const next=progress.rows.find(row=>!row.done&&!row.changed&&!row.after.length)
  if(next)plan.project.nextTaskId=next.task.id
}
export function uniqueId(label,items) {
  const key=label.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'task'
  let id=key
  for(let i=2;items.some(t=>t.id===id);i++)id=key+'-'+i
  return id
}

const outcomes=new Map(Object.entries({
  'clear-facility':'Players can clear a facility and reuse the same plot without losing its sign or boundary.',
  cliffs:'Echoes can move across terraces and ramps without slipping through cliff faces.',
  masks:'An Echo can move under a canopy without walking through a trunk or bush.',
  'nav-manager':'Every roaming Echo on a level can find its way around the same obstacles.',
  'nav-grid':'Creatures can follow safe routes that fit their bodies, even near water and corners.',
  'nav-debug':'Inspect a creature’s path and destination to catch inaccessible routes.',
  wander:'Roaming Echoes can pick a reachable spot and walk around obstacles.',
  behaviors:'Wild Echoes can pursue, flee and investigate bait around natural obstacles.',
  'dynamic-nav':'When a player moves a building, Echoes adapt their paths to the new layout.',
  contain:'Residents stay in their own pen while free-roaming Echoes can explore the ranch.',
  cores:'Players can move tamed Echoes between a core and a pen without losing a resident.',
  'pen-sign':'Check which Echoes live in the habitat and how much space is left.',
  feeding:'Feeding a hungry Echo rewards players with resources they can use on the ranch.',
  pet:'Players can check hunger by petting a tamed Echo.',
  'first-reward':'Turn the first ranch harvest into an improvement for the next trip.',
  'round-trip':'Complete a whole expedition and farm cycle without relying on debug items.',
  workshop:'Craft from materials stored across one workshop and collect the output at the active station.',
  'chunk-test':'Bring home a wild Echo and revisit its habitat without duplicate spawns.',
  'two-routes':'Either branch can take a player to the final objective on a fresh save.'
}))
export function outcome(plan,t) {
  return t.outcome || outcomes.get(t.id) || milestoneFor(plan,t.id).goal
}
const clearTest='Plant a row, cancel clearing and check all four plants and timers. Clear a starter garden and see no base refund. Install one paid Garden Kit, clear it with a full inventory, collect exactly one set of salvage stacks, then install again at the same sign.'
export function steps(t) {
  if (t.checklist?.length && (t.checklistSource==null || t.checklistSource===t.playtest)) return t.checklist
  const prompts=t.id==='clear-facility'&&t.playtest===clearTest ? [
    'Check the empty-site panel and install a Garden Kit.',
    'Plant a row, cancel clearing and verify all four plants and timers.',
    'Clear the starter garden. Expect no base refund.',
    'Install a paid kit, fill the inventory and hold to clear.',
    'Collect exactly one set of salvage stacks by the sign.',
    'Install another kit at the same sign.'
  ] : t.playtest.trim().split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean)
  return prompts.map(text=>({text,checked:false}))
}
export function buildStatus(plan) {
  // Retain freeform project edits while avoiding the original stale "next task" after progress.
  const initial='Milestones 1–3 complete. Milestone 4, ranch plots, is in progress. The starter garden works. Verify kit installation and tackle Clear Plot next.'
  if (plan.project.buildStatus!==initial) return plan.project.buildStatus
  const clear=taskBy(plan,'clear-facility')
  if(current(plan)?.id==='clear-facility'&&clear.status==='todo')return initial
  return 'Milestones 1–3 complete. '+focus(plan)+'. The starter garden works.'+
    (clear?.status==='done'?' Clear Plot is complete.':'')
}
export function summary(plan) {
  const list=committed(plan), f=forecast(plan),next=current(plan)
  const overall=projectProgress(plan)
  const done=list.filter(t=>t.status==='done')
  const waiting=list.filter(t=>t.status==='verify')
  return [
    plan.project.workingTitle+' — '+focus(plan),buildStatus(plan),
    overall.total?`Project progress including foundations: ${overall.done}/${overall.total} tasks (${overall.label}%).`:'No active tasks.',
    `Release tasks completed: ${done.length}/${list.length}.${done.length?' Completed work includes '+done.slice(-3).map(t=>t.title).join(', ')+'.':''}`,
    waiting.length?'Awaiting verification: '+waiting.map(t=>t.title).join(', '):'',
    next?`Current task: ${next.title} (${statuses[next.status]}, ${hours(next)} h left).`:'No unfinished tasks in the selected scope.',
    next?'Playtest: '+next.playtest:'',
    `Estimate: ${f.work} h remaining, ${f.budget} h including contingency at ${plan.schedule.hoursPerWeek} h/week. Forecast: ${f.weeks} weeks.`
  ].filter(Boolean).join('\n')
}
export function biomeOf(t) {
  return t.speciesBiome || t.id?.match(/^(plains|forest|badlands|wilds)-echo-\d+$/)?.[1]?.replace(/^wilds$/,'echo-wilds')
}
export function regionTasks(plan,place) {
  const region=plan.world.biomes.find(b=>b.name===place)
  if(!place)return tasks(plan)
  return plan.milestones.flatMap(m=>m.tasks.filter(t=>{
    if(place===plan.world.hub)return ['foundation','loop','persistence'].includes(m.id)||['Garden','Plots','Workshop','Habitat','Building'].includes(t.area)
    return region && (m.id===region.id||biomeOf(t)===region.id||(region.id==='plains'&&m.id==='chunk')||t.area===place)
  }))
}
export function roster(plan) {
  const bio=plan.world.biomes
  const slots=tasks(plan).filter(t=>biomeOf(t)&&!t.archived)
  // The roadmap credits four Plains slots without creating completed task records.
  const audits=plan.world.species?.filter(s=>!s.taskId) ?? (bio.some(b=>b.id==='plains')?
    Array.from({length:4},(_,i)=>({id:'plains-audit-'+(i+1),biomeId:'plains',name:'',audited:false})):[])
  return {slots,audits}
}
export const targets = (plan,stretch=plan.schedule.includeStretch) => plan.world.biomes.reduce((n,b)=>n+(stretch?b.stretchSpecies:b.baseSpecies),0)
