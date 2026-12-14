import {dayName,history,baseline,difference,durationText,workflow} from './log.js'
import {e,n,art,icon,label,btn,paper,opt,only} from './ui.js'
import {progressStrip} from './views.js'
import {timeline} from './timeline.js'
import {outcome} from './guide.js'

const clock=value=>e(durationText(value))
const count=t=>t+' task'+(t===1?'':'s')
const percent=(value,total)=>total?value/total*100:0

function comparison(row){
  if(!row.timed)return '<span class="quiet">No time logged</span>'
  if(row.expected==null)return '<span class="quiet">No original estimate</span>'
  const actual=row.measured??row.actual
  const delta=actual-row.expected
  return `<span class="variance ${delta>0?'late':delta<0?'early':''}">${difference(actual,row.expected)}</span>`
}
function contribution(row,total){
  return `${row.delivered} of ${total} project tasks · ${n(row.share)}% of current scope`
}
function picker(name,values,current,caption){
  return `<select aria-label="${caption}" data-report="${name}">${values.map(([id,text])=>opt(id,text,current)).join('')}</select>`
}

function entries(plan,items,byDay=false){
  return items.map(t=>`<div class="entry">
    <button class="entry-open" data-act="inspect" data-id="${t.id}">
      <b>${e(t.title)}</b>
      <small>${!byDay&&t.completedOn?dayName(t.completedOn)+' · ':''}${e(workflow(t))}${t.archived?' · Archived':''}</small>
    </button>
    ${only('finish','Edit time and date for '+t.title,'edit',t.id)}
    <div class="entry-detail">
      ${byDay?`<p>${e(outcome(plan,t))}</p>`:''}
      <span>${t.actualHours==null?'Time unlogged':clock(t.actualHours)+' actual'}${baseline(plan,t)==null?'':' · '+clock(baseline(plan,t))+' estimated'}</span>
      ${t.actualHours==null?'':comparison({actual:t.actualHours,expected:baseline(plan,t),timed:1})}
    </div>
  </div>`).join('')
}
function daily(plan,report,sort){
  const {days,progress}=report
  const key=sort==='recent'?'count':sort
  const peak=Math.max(1,...days.map(row=>row[key]??0))
  const order=picker('sort',[['count','Most tasks'],['actual','Most time'],['planned','Most planned hours'],['recent','Most recent']],sort,'Sort days')
  return paper(`<div class="report-heading">${label('flag','Daily activity')}${order}</div>
    <p class="quiet">Open a day to see what changed in the game. Time is credited to the day each task was completed.</p>
    ${days.map(row=>`<details class="day-row" data-report-row="day-${row.name}">
      <summary>
        <span>
          <time datetime="${row.name}">${dayName(row.name)}</time>
          <span class="bar-line"><i style="width:${percent(row[key],peak)}%"></i></span>
        </span>
        <span class="day-values"><b>${count(row.count)}</b>
        <small>${key==='planned'?clock(row.planned)+' planned':row.timed?clock(row.actual)+' logged':'Unlogged'}</small></span>${icon('down',16)}
      </summary>
      <div class="day-digest">
        <b>${contribution(row,progress.total)}</b>
        <small>${clock(row.planned)} planned · ${row.timed}/${row.count} timed</small>
      </div>
      ${entries(plan,row.items,true)}
    </details>`).join('')}`,'report-card')
}

function compare(plan,report,group){
  const max=Math.max(.01,...report.workflows.flatMap(w=>[w.actual??0,w.expected]))
  return paper(`<div class="report-heading">${label('hourglass','Time spent')}
      ${picker('group',[['workflow','Workflow'],['area','Task area']],group,'Group time by')}
    </div>
    <div class="time-key"><span>Actual</span><span>Estimate</span></div>
    ${report.workflows.map(row=>`<details class="workflow-row" data-report-row="work-${e(row.name)}">
      <summary>
        <span><span class="work-label"><b>${e(row.name)}</b>${comparison(row)}</span>
          ${row.timed?`<span class="time-bar"><span class="bar-line"><i style="width:${percent(row.actual,max)}%"></i></span>${clock(row.actual)}</span>
          ${row.compared===row.timed?`<span class="time-bar plan-time"><span class="bar-line"><i style="width:${percent(row.expected,max)}%"></i></span>${clock(row.expected)}</span>`:''}`:''}
          <small>${row.timed} of ${count(row.count)} timed${row.compared!==row.timed?' · '+row.compared+' with estimates':''}</small>
        </span>
        ${icon('down',16)}
      </summary>${entries(plan,row.items)}
    </details>`).join('')}
    <small>Comparisons use tasks with both an estimate and recorded time. An empty workflow uses the task area.</small>`,'report-card')
}
function overview({total,progress}){
  return paper(`<div>${art('flag')}<span>Completed</span><strong>${count(total.count)}</strong>
    <small>${clock(total.planned)} of planned work</small></div>
    <div>${art('hourglass')}<span>Time logged</span><strong>${total.timed?clock(total.actual):'—'}</strong>
    <small>${total.compared?comparison(total)+' · '+(total.timed===total.compared?clock(total.expected)+' estimated':count(total.compared)+' compared'):comparison(total)}</small></div>
    <div>${art('core')}<span>Project share</span><strong>${n(total.share)}%</strong>
    <small>${total.delivered} of ${progress.total} active tasks</small></div>`,'report-stats')
}
export function analyticsPage(plan,settings){
  const {period,group,sort}=settings
  const report=history(plan,settings)
  const {missing,months,total}=report
  const options=[['all','All time'],['7','Last 7 days'],['30','Last 30 days'],
    ...months.map(m=>[m,dayName(m+'-01',{month:'long',year:'numeric'})])]
  if(!options.some(([v])=>v===period))return analyticsPage(plan,{...settings,period:'all'})
  return `<div class="page-title"><h1>Analytics</h1></div>
    <div class="stack report">
      ${timeline(plan,settings.unit||'day')}
      <div class="report-heading log-heading">${label('book','Completion log')}${picker('period',options,period,'Log period')}</div>
      ${total.count?`${overview(report)}
        <div class="report-columns">${daily(plan,report,sort)}${compare(plan,report,group)}</div>
        <small>Project share counts each finished task once against the current roadmap. Archived tasks and disabled stretch work retain their time history and contribute zero to this share.</small>`:
        `${progressStrip(plan)}
        ${paper(`<div class="empty-log">
          ${art('plains',104)}
          <div>${label('hourglass',months.length?'No finishes in this period':'No dated completions yet')}
          <p>${months.length?'Choose another period to view earlier work.':'Finish a task to see your busiest days, compare workflow times and measure how much of the project you delivered.'}</p>
          ${months.length?btn('all-dates','Show all time','analytics','secondary'):btn('nav','Open roadmap','roadmap','secondary','roadmap')}
          </div></div>`)}`}
      ${missing.length?`<details class="paper undated" data-report-row="undated" ${!months.length?'open':''}>
        <summary>${art('book')} Undated completions (${missing.length}) ${icon('down')}</summary>
        <p class="quiet">These tasks have no completion date. Add a date and any time you remember to include them in daily analytics.</p>
        ${missing.map(t=>`<button class="link-row" data-act="finish" data-id="${t.id}">
          <span>${e(t.title)}<small>${e(t.area)}${t.actualHours!=null?' · '+clock(t.actualHours)+' logged':''}</small></span>
          <span class="add-date">${icon('clock',16)} Add date</span></button>`).join('')}
      </details>`:''}
    </div>`
}
