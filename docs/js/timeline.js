import {tasks,localDate} from './engine.js'
import {dayName} from './log.js'
import {btn,icon,label,paper} from './ui.js'
import {form,input} from './forms.js'

// Use calendar-day integers so daylight saving changes never shift a finish.
const DAY=86400000
const ordinal=iso=>Date.parse(iso+'T00:00:00Z')/DAY
const iso=number=>{
  const date=new Date(number*DAY)
  return Number.isFinite(date.getTime())&&date.getUTCFullYear()>0&&date.getUTCFullYear()<10000
    ?date.toISOString().slice(0,10):null
}
const short=date=>dayName(date,{month:'short',day:'numeric'})
const full=date=>dayName(date,{month:'short',day:'numeric',year:'numeric'})
export const releaseDate=(schedule,today=localDate())=>
  iso(ordinal(schedule.startDate||today)+schedule.targetWeeks*7)

export function releaseForm(plan){
  const {schedule:s}=plan
  return form('target-date',`<p>Fix the right edge of the timeline. Fieldbook will count back ${s.targetWeeks} weeks to set the start date in Forecast and recalculate how much time is left.</p>
    ${input('Release target','targetDate',s.startDate?releaseDate(s):'','type="date"')}
    <small>Clear the date to use a rolling ${s.targetWeeks}-week target from today.</small>`,'Update target')
}
export function setReleaseDate(schedule,date){
  const start=date?iso(ordinal(date)-schedule.targetWeeks*7):null
  if(date&&!start)throw Error('Choose a target within the supported calendar.')
  schedule.startDate=start
}

function bucketStart(day,period){
  const d=new Date(day*DAY)
  if(period==='week')return day-(d.getUTCDay()+6)%7
  if(period==='month')return day-d.getUTCDate()+1
  return day
}
function nextBucket(day,period){
  if(period==='week')return day+7
  if(period==='month'){
    const d=new Date(day*DAY)
    return d.setUTCMonth(d.getUTCMonth()+1,1)/DAY
  }
  return day+1
}
export function series(plan,period,today=localDate()){
  const deadline=releaseDate(plan.schedule,today)
  if(!deadline)return null
  const now=ordinal(today),end=ordinal(deadline)
  const cutoff=Math.min(now,end)
  const dates=tasks(plan).filter(t=>t.status==='done'&&t.completedOn).map(t=>ordinal(t.completedOn))
  // Always leave some visible history even on the first day of planning.
  const start=dates.reduce((a,b)=>Math.min(a,b),Math.min(cutoff-28,ordinal(plan.schedule.startDate||today)))
  const counts=new Map()
  for(const d of dates){
    if(d>cutoff)continue
    const key=bucketStart(d,period)
    counts.set(key,(counts.get(key)||0)+1)
  }
  const approx=(cutoff-start)/(period==='month'?30:period==='week'?7:1)
  if(approx>100000)return null
  const points=[]
  for(let d=bucketStart(start,period);d<=cutoff;d=nextBucket(d,period)){
    const finish=Math.min(cutoff,nextBucket(d,period)-1)
    const from=Math.max(start,d)
    points.push({from:iso(from),to:iso(finish),count:counts.get(d)||0,x:(finish-start)/(end-start)*100})
  }
  return {points,start:iso(start),deadline,today,nowX:(cutoff-start)/(end-start)*100,
    late:Math.max(0,now-end),after:dates.filter(d=>d>end).length}
}
const pointText=p=>{
  const range=p.from===p.to?full(p.to):short(p.from)+' – '+full(p.to)
  return range+' · '+p.count+' task'+(p.count===1?'':'s')
}
export function timeline(plan,unit){
  const data=series(plan,unit)
  const {schedule:s}=plan
  const controls=`<div class="unit-pick" role="group" aria-label="Group timeline by">
    ${['day','week','month'].map(id=>btn('period',id[0].toUpperCase()+id.slice(1),null,'',id,`aria-pressed="${id===unit}"`)).join('')}
  </div>`
  const heading=`<div class="report-heading">${label('flag','Release timeline')}${controls}</div>`
  if(!data)return paper(heading+'<p>Choose a shorter date range in Forecast to draw the timeline.</p>')
  const {points,start,deadline,nowX,late,after}=data
  const peak=points.reduce((v,p)=>Math.max(v,p.count),0)
  const step=Math.max(1,Math.ceil(peak/4)),max=step*4
  const y=p=>100-p.count/max*100
  const path='M0 '+y(points[0])+points.map(p=>' L'+(p.x*10).toFixed(3)+' '+y(p)).join('')
  const last=points.at(-1)
  const todayLabel=late?late+'d past target':'Today'
  const ticks=[.25,.5,.75].map(fraction=>{
    const at=ordinal(start)+Math.round((ordinal(deadline)-ordinal(start))*fraction)
    return `<i class="quarter${fraction===.5?' middle':''}" style="left:${fraction*100}%"><span>${short(iso(at))}</span></i>`
  }).join('')
  const axis=[0,1,2,3,4].map(i=>`<span style="bottom:${i*25}%"><b>${i*step}</b></span>`).join('')
  const dots=points.map(p=>p.count?`<i class="dot" style="left:${p.x}%;top:${y(p)}%"></i>`:'').join('')
  return paper(`${heading}
    <div class="chart-line">
      <span>Tasks completed per ${unit}${unit==='week'?' · Mon–Sun':''}</span>
      <button class="text" data-act="target-date">${s.startDate?'Release target':'Rolling target'} · ${full(deadline)} ${icon('edit',15)}</button>
    </div>
    <div class="chart" tabindex="0" role="slider" aria-label="Completed tasks by ${unit}. Use arrow keys to explore."
       aria-valuemin="0" aria-valuemax="${points.length-1}" aria-valuenow="${points.length-1}" aria-valuetext="${pointText(last)}">
       ${axis}${ticks}
       <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
        <path d="${path}" stroke="var(--pine)" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/>
       </svg>
       ${dots}
       <span class="today" style="left:${nowX}%"></span>
       <b class="now-label" style="left:clamp(${late?60:26}px,${nowX}%,calc(100% - ${late?60:26}px))">${todayLabel}</b>
       <i class="dot spot" style="left:${last.x}%;top:${y(last)}%" data-peak="${max}"></i>
    </div>
    <div class="chart-dates"><span>${full(start)}</span><span>${full(deadline)}</span></div>
    <div class="chart-readout">
      <button class="icon-btn" aria-label="Previous ${unit}" data-act="scrub" data-id="-1">${icon('right')}</button>
      <output>${pointText(last)}</output>
      <button class="icon-btn" aria-label="Next ${unit}" data-act="scrub" data-id="1" disabled>${icon('right')}</button>
    </div>
    <small>${late?'Today is beyond the release date. '+after+' later completions appear in the log below.':
      'Today · '+full(data.today)+'. '+(s.startDate?'':'The target stays '+s.targetWeeks+' weeks ahead until you set a date. ')+
      (peak?'The line stops at today.':'Add completion dates to plot your work.')}</small>`,'timeline')
}

export function attachTimeline(plan,unit){
  const chart=document.querySelector('.chart')
  if(!chart)return
  const {points}=series(plan,unit)
  const box=chart.closest('.timeline'),spot=chart.querySelector('.spot')
  const [prev,next]=box.querySelectorAll('[data-act=scrub]')
  const last=points.length-1
  let index=last
  function show(i){
    index=Math.min(last,Math.max(0,i))
    const p=points[index]
    spot.style.left=p.x+'%'
    spot.style.top=100-p.count/Number(spot.dataset.peak)*100+'%'
    box.querySelector('output').textContent=pointText(p)
    chart.setAttribute('aria-valuenow',index)
    chart.setAttribute('aria-valuetext',pointText(p))
    prev.disabled=index===0
    next.disabled=index===last
  }
  function scrub(ev){
    const bounds=chart.getBoundingClientRect()
    const pos=(ev.clientX-bounds.left)/bounds.width*100
    let lo=0,hi=last
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2)
      if(pos>(points[mid].x+points[mid+1].x)/2)lo=mid+1
      else hi=mid
    }
    if(lo!==index)show(lo)
  }
  chart.onpointerdown=scrub
  chart.onpointermove=ev=>{if(ev.pointerType==='mouse'||ev.buttons)scrub(ev)}
  chart.onkeydown=ev=>{
    const dest={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index+1,ArrowDown:index-1,Home:0,End:last}
    if(Object.hasOwn(dest,ev.key)){ev.preventDefault();show(dest[ev.key])}
  }
  prev.onclick=()=>show(index-1)
  next.onclick=()=>show(index+1)
  show(last)
}
