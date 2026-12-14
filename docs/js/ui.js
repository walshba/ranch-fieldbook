import {statuses} from './guide.js'
import {blockers} from './engine.js'

const svgPaths={
  session:'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h14V3zM4 19a2 2 0 0 0 2 2h14M9 7h6m-6 4h3',
  roadmap:'M10 6h11M10 12h11M10 18h11M2 5l2 2 3-3M2 11l2 2 3-3M3 18h2',
  world:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17',
  forecast:'M3 3v18h18M6 15l5-6 4 3 6-7m-5 0h5v5',
  analytics:'M3 20h18M5 16v-5h2v5zm6 0V4h2v12zm6 0V8h2v8z',
  board:'M3 4h18v15H3zM7 8h4v4H7zm7 2h3v5h-3zM8 19l-2 3m10-3 2 3',
  photo:'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8a1.5 1.5 0 1 0 0 .1',
  link:'M10 13a4.6 4.6 0 0 0 7 0l3-3a4.6 4.6 0 0 0-6-7l-2 2m2 6a4.6 4.6 0 0 0-7 0l-3 3a4.6 4.6 0 0 0 6 7l2-2',
  minus:'M4 12h16',fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  move:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  device:'M3 4h15l3 3v13H3zM7 4v6h9V4M7 20v-6h10v6M14 6v2',
  save:'M6 18a4 4 0 0 1-.3-8A6.5 6.5 0 0 1 18 8a5 5 0 0 1 .5 10M9 15l2.5 2.5 5-5',
  settings:'M10 2h4l.6 2.6 2 .9 2.4-1.3 2.8 3-1.4 2.3.8 2 2.1.5v3.6l-2.6.6-1 1.8.8 2.2-2.9 2.1-2-1.6-2.5.6-.9 1.7H9l-.7-2.6-2.1-1-2.2.9-2.2-3 1.4-2-.6-2.2-2.1-.9V9.5l2.6-1 1-1.8-.6-2.1 3-1.9 2 1.4zM15.7 12a3.7 3.7 0 1 0-7.4 0 3.7 3.7 0 0 0 7.4 0',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',arrow:'M4 12h16m-6-6 6 6-6 6',
  edit:'M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16zm11-15 4 4',
  copy:'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2M4 16a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2',
  check:'M4 12l5 5L20 6',done:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7 12l3.5 3.5L17 9',
  play:'M6 4l14 8-14 8z',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  folder:'M2 6V4h7l2 3h11v13H2V6M2 10h20',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 13h6m-6 4h5',
  close:'M5 5l14 14M5 19 19 5', plus:'M12 4v16M4 12h16',up:'M6 15l6-6 6 6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',
  upload:'M12 15V3m-5 5 5-5 5 5M3 16v5h18v-5',
  refresh:'M20 8a9 9 0 1 0 .5 8M20 3v6h-6',
  tag:'M3 3v9l9 9 9-9-9-9zM8 7v1',
  alert:'M12 2 1 21h22zM12 9v5m0 3v.3',
  sliders:'M2 6h5m4 0h11M2 18h11m4 0h5M7 3h4v6H7zM13 15h4v6h-4z',
  undo:'M3 10l5-5m-5 5 5 5M3 10h11a6 6 0 1 1 0 12',
  archive:'M3 3h18v5H3zM5 8v13h14V8M10 12h4',
  menu:'M4 12h.1m7.9 0h.1m7.9 0h.1',
  verify:'M9 3h6M10 3v6L3 20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1L14 9V3m-7 12h10'
}
export const e=value=>String(value??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k])
export const n=value=>Number(value).toLocaleString('en-US',{maximumFractionDigits:2})
export const h=value=>n(value)+'h'
export function icon(name,size=18){
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='menu'?4:2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${svgPaths[name]||''}"/></svg>`
}
export function art(name,size=26){
  return `<img class="pixel" src="./assets/${e(name)}.svg" width="${size}" height="${size}" alt="">`
}
export function btn(action,label,ico,cls='',id='',attrs=''){
  return `<button type="button" data-act="${action}" data-id="${e(id)}" class="${cls}" ${attrs}>${ico?icon(ico):''}${e(label)}</button>`
}
export const only=(action,label,ico,id='',cls='')=>btn(action,'',ico,'icon-btn '+cls,id,`aria-label="${e(label)}" title="${e(label)}"`)
export const opt=(val,txt,selected)=>`<option value="${e(val)}" ${String(val)===String(selected)?'selected':''}>${e(txt)}</option>`
export function badge(plan,t,showReady=true) {
  const status=t.archived?'archived':['done','in_progress','verify'].includes(t.status)?t.status:blockers(plan,t).length?'blocked':t.status==='todo'&&showReady?'ready':t.status
  const label=({ready:'Ready', archived:'Archived'})[status]||statuses[status]
  return `<span class="badge ${status}">${status==='blocked'?icon('lock',13):status==='done'?icon('check',14):'<i></i>'}${label}</span>`
}
export const label=(name,txt)=>`<h2 class="panel-title">${art(name)}${e(txt)}</h2>`
export const cardHead=(name,text,action,id='',desc='')=>`<div class="row">${label(name,text)}${action?only(action,desc||'Open '+text,'arrow',id,'circle'):''}</div>`
export const hint=(msg,cls='')=>`<p class="notice ${cls}">${e(msg)}</p>`
export const bar=(amount,total,color='')=>`<div class="meter ${color}" aria-hidden="true"><i style="width:${total?Math.max(0,Math.min(100,amount/total*100)):0}%"></i></div>`
export const empty=(text)=>`<p class="quiet empty">${e(text)}</p>`
export const paper=(content,cls='')=>`<section class="paper ${cls}">${content}</section>`
