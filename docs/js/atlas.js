import {milestoneFor,hours} from './engine.js'
import {roster,biomeOf,targets} from './guide.js'
import {art,e,h,icon,label,cardHead,btn,only,paper,hint} from './ui.js'

export function route(plan,full=false) {
  const {world}=plan
  const {hub,biomes,routes}=world
  const places=[hub,...biomes.map(b=>b.name)]
  const coordinates=[[11,50],[34,50],[59,22],[59,78],[87,50]]
  const links=new Set()
  routes.forEach(path=>path.slice(1).forEach((place,i)=>links.add(places.indexOf(path[i])+','+places.indexOf(place))))
  const simple=places.length===5
  const artwork=['plains','forest','badlands','echo-wilds']
  const main=`<div class="route ${full?'large':''}" role="group" aria-label="Explore route tasks">
    <svg viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
      ${[...links].map(link=>{
        const [a,b]=link.split(',').map(i=>coordinates[i])
        if(!a||!b)return ''
        const x=a[0]*4,y=a[1]*2,j=b[0]*4,k=b[1]*2
        return `<path d="M${x} ${y}C${x+52} ${y} ${j-52} ${k} ${j} ${k}" stroke="var(--bark)" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 7" fill="none"/>`
      }).join('')}
    </svg>
    ${places.map((place,i)=>{
      const key=biomes[i-1]?.id
      return `<button class="place" style="left:${coordinates[i]?.[0]}%;top:${coordinates[i]?.[1]}%" data-act="region" data-id="${e(place)}" aria-label="Show ${e(place)} tasks">${art(i===0?'hub':artwork.includes(key)?key:'plains',64)}<span>${e(place)}</span></button>`
    }).join('')}
  </div>`
  const trails=`<div class="paths">${routes.map(path=>`<div>${path.map(place=>btn('region',place,null,'text',place)).join(icon('right',14))}</div>`).join('')}</div>`
  return `${simple?main:''}${!simple||full?trails:`<span class="sr-only">${e(routes.map(r=>r.join(' to ')).join('. '))}</span>`}`
}
export const mapCard=plan=>paper(cardHead('map','World routes','nav','world','Open ranch and world')+route(plan),'compact map-card')

export const garden=()=>`<div class="diagram"><div class="garden" role="img" aria-label="9 by 9 garden. Plant spots in rows and columns 2, 4, 6 and 8.">${Array.from({length:81},(_,i)=>`<i class="${Math.floor(i/9)%2&&i%9%2?'crop':''}"></i>`).join('')}</div>
  <p><b>9 × 9 garden</b><br>Four rows, four plants per row. Plant one crop at the sign. Each plant regrows on its own timer.</p></div>
`

export const pen=()=>`<div class="pen">
  <div class="row"><b>Habitat capacity</b><strong>20 / 20</strong></div>
  <div class="capacity" aria-hidden="true">${[4,4,4,4,2,1,1].map(i=>`<i class="size${i}" style="flex:${i}"></i>`).join('')}</div>
  <p class="quiet">4 large × 4, 1 medium × 2 and 2 small × 1. Retrieve a resident before adding another.</p></div>`

export function worldPage(plan) {
  const {world,project}=plan, plot=world.plotLayout
  const open=plan.decisions.filter(d=>d.status==='open').length
  return `<div class="page-title"><h1>Ranch &amp; world</h1>${btn('roster','Echo roster','edit','secondary')}</div>
  <div class="page-grid">
    <div class="stack">
      ${paper(`${label('map','World routes')}<p class="quiet">Choose a location to see its tasks. Either route leads to the Echo Wilds. Both need a fresh-save playtest.</p>
      ${route(plan,true)}
      <div class="biome-list">${world.biomes.map(b=>`<button data-act="region" data-id="${e(b.name)}"><span><b>${e(b.name)}</b><small>${e(b.direction)}</small></span>${icon('right')}</button>`).join('')}</div>`)}
      ${paper(`${label('sprout','The ranch')}
        <p>${plot.totalSites} permanent sites. The target layout starts with ${plot.garden} garden, ${plot.habitat} habitat, ${plot.workshop} workshop and ${plot.empty} unassigned sites.</p>
        <div class="sites">${['Upper terrace','House tier'].map((row,i)=>`<div><span>${row}</span>${(i?['Garden','Habitat','Workshop','Empty']:['Empty','Empty','Empty']).map((t,j)=>`<button data-act="inspect" data-id="${i?['garden','cores','workshop','kits'][j]:'kits'}">${t}</button>`).join('')}</div>`).join('')}<small>Beach · proposed layout</small></div>
        ${garden()}${pen()}`)}
    </div>
    <aside class="stack">
      ${paper(`${cardHead('core','Echo roster','roster')}
       <p>${targets(plan,false)} planned · ${targets(plan,true)} with stretch</p>
       <p class="quiet">${e(world.rosterAssumption)}</p>`,'compact')}
      ${paper(`${label('checklist','Design decisions')}<p class="quiet">${open} open · ${plan.decisions.length-open} resolved</p>
        <div class="decisions">${plan.decisions.map(d=>`<button data-act="decision" data-id="${d.id}"><span>${d.status==='resolved'?icon('done',16):''}${e(d.topic)}</span>${icon('right',16)}</button>`).join('')}</div>`,'compact')}
      ${paper(`${label('flag','Beyond launch')}<ul>${project.laterIdeas.map(idea=>`<li>${e(idea)}</li>`).join('')}</ul><small class="quiet">Excluded from the forecast.</small>`,'compact')}
    </aside>
  </div>`
}

export function rosterBody(plan) {
  const {slots,audits}=roster(plan)
  return `<p>${e(plan.world.rosterAssumption)}</p>
    ${hint('Planning targets are separate from task hours. Only tasks count toward the forecast. Changing a target never removes existing work.')}
    ${btn('targets','Edit species targets','edit','secondary')}
    ${plan.world.biomes.map(b=>{
      const credited=audits.filter(x=>x.biomeId===b.id)
      const scheduled=slots.filter(t=>biomeOf(t)===b.id)
      const stretch=scheduled.filter(t=>milestoneFor(plan,t.id).scope==='stretch').length
      const total=scheduled.length+credited.length
      return `<div class="species">
        <h3>${e(b.name)}</h3><p class="quiet">Base ${total-stretch}/${b.baseSpecies} · With stretch ${total}/${b.stretchSpecies}</p>
        ${credited.map((s,i)=>`<button data-act="audit" data-id="${s.id}"><b>${e(s.name||'Unassigned '+(i+1))}</b><small>${s.audited?'Audited':'Needs audit'}</small>${icon('edit',16)}</button>`).join('')}
        ${scheduled.map((t,i)=>{
          const name=t.speciesName||(!t.title.includes('species slot')?t.title:'')
          return `<button data-act="edit" data-id="${t.id}"><b>${e(name||'Unassigned '+(i+1+credited.length))}</b><small>${milestoneFor(plan,t.id).scope==='stretch'?'Stretch · ':''}${t.status==='done'?'Done':h(hours(t))}</small>${icon('edit',16)}</button>`
        }).join('')}
        ${btn('add-species','Schedule species','plus','text',b.id)}
      </div>`
    }).join('')}`
}
