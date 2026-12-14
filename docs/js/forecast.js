import { forecast } from './engine.js'
import { targets, committed, count, roster } from './guide.js'
import { e,n,h,btn,icon,label,bar,cardHead,hint,paper } from './ui.js'

const balanceMessage=f=> (f.balance===0?'At capacity':h(Math.abs(f.balance))+(f.balance>0?' to spare':' short'))
const risk=(plan,f)=>f.balance<0?'over':f.balance<plan.schedule.hoursPerWeek?'tight':'good'
const term=(plan,weeks)=>weeks===0?'0 wk left':plan.schedule.startDate?weeks+' wk left':'Week '+weeks

export function projection(plan,f=forecast(plan)){
  const s=plan.schedule
  return `<div class="projection ${risk(plan,f)}">
    <div class="row align-baseline"><strong>${balanceMessage(f)}</strong><small>${n(s.targetWeeks)}-week target</small></div>
    ${bar(f.budget,f.capacity,'budget')}
    <div class="row"><span>${h(f.budget)} required</span><span>${h(f.capacity)} available</span></div>
  </div>`
}
export function preview(plan){
  const f=forecast(plan)
  const loop=f.checkpoints.find(c=>c.id==='loop'), chunk=f.checkpoints.find(c=>c.id==='chunk')
  return paper(`${cardHead('hourglass','Release forecast','nav','forecast')}
    ${projection(plan,f)}
    <div class="forecast-list">
      ${[[loop,'First playable loop'],[chunk,'Streamed Plains test'],[f,'Release build']].filter(([c])=>c).map(([c,name])=>`<div class="row"><span>${name}</span><b>${term(plan,c.weeks)}</b></div>`).join('')}
    </div>
    <small class="quiet">Estimated at ${n(plan.schedule.hoursPerWeek)}h/week with ${n(plan.schedule.contingencyPercent)}% contingency.</small>`,'compact')
}

export function forecastPage(plan) {
  const f=forecast(plan),s=plan.schedule,list=committed(plan),{audits}=roster(plan)
  const timeline=f.checkpoints.map(c=>{
    const m=plan.milestones.find(m=>m.id===c.id)
    const title=m.scope==='stretch'?'Release with stretch':s.includeStretch&&m.id==='release'?m.title+' (base)':m.title
    return `<button data-act="group" data-id="${m.id}" class="forecast-row">
      <span>${e(title)}</span><span>${h(c.work)}</span><b>${term(plan,c.weeks)}</b>${icon('right',16)}</button>`
  })
  const inputs=[
    ['hoursPerWeek','Focused hours / week',0.01],['contingencyPercent','Contingency (%)',0],
    ['targetWeeks','Target weeks',1],['startDate','Start date (optional)']
  ]
  return `<div class="page-title"><h1>Release forecast</h1>${btn('schedule-jump','Adjust','sliders','secondary compact-only')}
      <span class="quiet total">${count(list)}/${list.length} release tasks complete</span></div>
    <div class="page-grid forecast">
    <div class="stack">
      ${paper(`${label('hourglass','Release estimate')}
        ${projection(plan,f)}
        <p>${h(f.work)} of work + ${h(f.budget-f.work)} contingency. At ${n(s.hoursPerWeek)}h per week, allow <b>${f.weeks} weeks</b>${s.startDate?' of future work':''}.</p>
        ${f.balance<0?hint('The scope exceeds your available time. Review the workload or adjust the target.','warn'):f.balance<s.hoursPerWeek?hint('Less than one focused week to spare. Protect your playtest time.','warn'):''}
        ${s.startDate?`<p class="quiet">${n(f.elapsedWeeks)} weeks elapsed since the planned start (${h(f.elapsedWeeks*s.hoursPerWeek)} of past capacity). ${n(f.remainingWeeks)} weeks left in the target. Only future capacity counts.</p>`:''}
        <h3>Compare release windows</h3>
        <table><thead><tr><th>Weeks</th><th>Available</th><th>Need / wk</th><th>Balance</th></tr></thead><tbody>
        ${f.windows.map(w=>`<tr class="${w.weeks===s.targetWeeks?'selected':''}"><th>${w.weeks}</th><td>${h(w.capacity)}</td><td>${w.neededPerWeek===null?'Past due':h(w.neededPerWeek)}</td><td class="${risk(plan,w)}">${w.balance>=0?'+':'−'}${h(Math.abs(w.balance))}</td></tr>`).join('')}
        </tbody></table>`)}
      ${paper(`${label('flag','Playable checkpoints')}
        <p class="quiet">Work hours exclude contingency. Finish estimates include it once, across all work up to each checkpoint.</p>
        <div class="forecast-row caption"><span>Checkpoint</span><span>Work</span><span>Finish</span></div>
        ${timeline.join('')}`)}
    </div>
    <aside class="stack">
      ${paper(`${label('checklist','Your schedule')}
        <form id="schedule" class="fields">
        ${inputs.map(([k,title,min])=>`<label>${title}<input type="${min==null?'date':'number'}" name="${k}" value="${e(s[k])}" ${min==null?'':`min="${min}" step="${min===1?'1':'any'}" required inputmode="${min===1?'numeric':'decimal'}"`}></label>`).join('')}
        <small class="schedule-help">Contingency adds a buffer for debugging, rework and surprises. ${n(s.contingencyPercent)}% adds ${h(f.budget-f.work)} to the current forecast after rounding. Task estimates stay the same.</small>
        <label class="tick"><input type="checkbox" name="includeStretch" ${s.includeStretch?'checked':''}>Include stretch tasks (${targets(plan,true)} species)</label>
        <button class="primary">Update forecast</button>
        </form>`)}
      ${paper(`${label('core','Roster assumptions')}
        <p>${targets(plan,false)} base species · ${targets(plan,true)} with stretch.</p>
        <p class="quiet">${audits.filter(x=>!x.audited).length} existing slots still need an audit. Only scheduled tasks contribute hours.</p>
        ${btn('roster','Review roster','edit','secondary')}`)}
    </aside>
    </div>`
}
