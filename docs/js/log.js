import {localDate, tasks, milestoneFor} from './engine.js'
import {projectProgress} from './guide.js'

// A task contributes one finish, even if reopened, corrected or moved later.
export function setStatus(t,status,date) {
  if(status==='done'){
    const first=t.status!=='done'
    if(first||t.estimateAtCompletion==null)t.estimateAtCompletion=t.estimateHours
    if(first||date!==undefined){
      const when=date || (first?localDate():null)
      if(when>localDate())throw Error('Choose today or an earlier completion date.')
      if(when)t.completedOn=when
      else delete t.completedOn
    }
  }else{
    delete t.completedOn
    delete t.estimateAtCompletion
  }
  t.status=status
}

export const estimate=t=>t.estimateAtCompletion??t.estimateHours
// The supplied foundations use a zero placeholder for unrecorded past effort.
export const baseline=(plan,t)=>estimate(t)===0&&milestoneFor(plan,t.id)?.scope==='foundation'?null:estimate(t)
export const workflow=t=>t.workflow?.trim()||t.area
export const dayName=(day,opts={weekday:'short',month:'short',day:'numeric',year:'numeric'})=>
  new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{...opts,timeZone:'UTC'})

export function durationText(hours){
  if(hours==null)return 'Unlogged'
  const m=Math.round(hours*60)
  if(!m)return hours>0?'<1m':'0m'
  return [m>=60?Math.floor(m/60)+'h':'',m%60?m%60+'m':''].filter(Boolean).join(' ')
}
export function difference(actual,expected){
  if(actual==null)return 'Time unlogged'
  if(expected==null)return 'No original estimate'
  const delta=Math.round((actual-expected)*60)
  return delta===0?'On estimate':durationText(Math.abs(delta)/60)+(delta>0?' over':' under')
}
export function actualFrom(data) {
  const hr=data.get('actualHours'), min=data.get('minutes')
  if(!hr&&!min)return null
  const h=Number(hr),m=Number(min)
  if(!Number.isFinite(h)||h<0||!Number.isInteger(m)||m<0||m>=60)throw Error('Enter hours and 0 to 59 minutes.')
  return h+m/60
}

export function history(plan,{period='all',group='workflow',sort='count'}={},today=localDate()){
  const done=tasks(plan).filter(t=>t.status==='done')
  const dated=done.filter(t=>t.completedOn)
  const missing=done.filter(t=>!t.completedOn)
  const since=new Date(today+'T00:00:00Z')
  if(period==='7'||period==='30')since.setUTCDate(since.getUTCDate()-Number(period)+1)
  const first=since.toISOString().slice(0,10)
  const live=new Set(plan.milestones.filter(m=>m.scope!=='stretch'||plan.schedule.includeStretch)
    .flatMap(m=>m.tasks.filter(t=>!t.archived)))
  const filtered=dated.filter(t=>period==='all'||(period==='7'||period==='30'
    ?t.completedOn>=first&&t.completedOn<=today:t.completedOn.startsWith(period+'-')))
  const progress=projectProgress(plan)
  function stats(items) {
    const timed=items.filter(t=>t.actualHours!=null)
    const comparable=timed.filter(t=>baseline(plan,t)!=null)
    const delivered=items.filter(t=>live.has(t)).length
    const sum=(list,value)=>+list.reduce((n,t)=>n+value(t),0).toFixed(8)
    return {
      items,count:items.length,timed:timed.length,delivered,
      share:progress.total?delivered*100/progress.total:0,
      planned:sum(items,estimate),compared:comparable.length,
      expected:comparable.length?sum(comparable,estimate):null,
      measured:comparable.length?sum(comparable,t=>t.actualHours):null,
      actual:timed.length?sum(timed,t=>t.actualHours):null
    }
  }
  function grouped(key) {
    const rows=new Map()
    for(const t of filtered){
      const k=key(t)
      if(!rows.has(k))rows.set(k,[])
      rows.get(k).push(t)
    }
    return [...rows].map(([name,items])=>({name,...stats(items)}))
  }
  const days=grouped(t=>t.completedOn).sort((a,b)=>
    (sort==='recent'?0:(b[sort]??-1)-(a[sort]??-1))||b.name.localeCompare(a.name))
  const workflows=grouped(group==='area'?t=>t.area:workflow)
    .sort((a,b)=>(b.actual??-1)-(a.actual??-1)||b.count-a.count||a.name.localeCompare(b.name))
  const months=[...new Set(dated.map(t=>t.completedOn.slice(0,7)))].sort().reverse()
  return {days,workflows,months,missing,progress,total:stats(filtered)}
}
