import {tasks} from './engine.js'
import {taskBy,uniqueId} from './guide.js'
import {e,art,btn,icon,only,opt} from './ui.js'
import {input,form} from './forms.js'

const colors=['gold','mint','blue','lilac','peach']
const width=224,height=226,pad=20
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
const $=s=>document.querySelector(s)
const point=v=>clamp(Math.round(v),0,100000)
const label=c=>c.title||c.text.slice(0,50)||(c.image?'Photo':c.url?'Reference':'Task')
const imageInput='image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif'

export function locationFor(cards,{x,y,columns}){
  for(let i=0;i<=cards.length*4;i++){
    const pos={x:point(x+pad+i%columns*(width+pad)),y:point(y+pad+Math.floor(i/columns)*(height+pad))}
    if(cards.every(c=>Math.abs(c.x-pos.x)>=width+4||Math.abs(c.y-pos.y)>=height+4))return pos
  }
  return {x:pad,y:point(Math.max(0,...cards.map(c=>c.y))+height+pad)}
}

// Downscale on the device. Re-encoding also keeps camera metadata out of backups.
export async function compressPhoto(file){
  const url=URL.createObjectURL(file)
  const img=new Image()
  try{
    img.src=url
    await img.decode()
    const canvas=document.createElement('canvas')
    let ratio=Math.min(1,1280/Math.max(img.naturalHeight,img.naturalWidth))
    for(let i=0;i<6;i++){
      canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio))
      canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      const data=canvas.toDataURL('image/webp',.86-i*.055)
      if(data.startsWith('data:image/')&&data.length<220000)return data
      ratio*=.78
    }
    throw Error('Large photo')
  }catch{
    throw Error('Could not prepare this photo. Try a smaller PNG, JPEG or WebP file.')
  }finally{URL.revokeObjectURL(url)}
}

function cardView(plan,c){
  const t=taskBy(plan,c.taskId)
  const name=label(c)
  return `<article class="canvas-card tone-${c.color}" data-card="${c.id}" style="left:${c.x}px;top:${c.y}px">
    <div class="card-heading">
      <button class="grip" aria-label="Move ${e(name)}" title="Drag or use the arrow keys">${icon('move',17)}<i></i></button>
      ${only('board-edit','Edit '+name,'edit',c.id)}
    </div>
    <button class="card-content" data-act="board-open" data-id="${c.id}" aria-label="Open ${e(name)}">
      ${c.image?`<img src="${c.image}" alt="" draggable="false">`:''}
      ${c.title?`<b>${e(c.title)}</b>`:''}
      ${c.text?`<span>${e(c.text)}</span>`:''}
    </button>
    ${c.url||c.taskId?`<div class="card-foot">
      ${c.taskId?btn('inspect',t?.title||'Missing task','check','',c.taskId):''}
      ${c.url?`<a href="${e(c.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open linked page">${icon('link',16)}${c.taskId?'':'Open link'}</a>`:''}
    </div>`:''}
  </article>`
}

function editor(plan,c){
  return form('board',`<div class="photo-input">
      <div id="image-preview"></div>
      <div class="actions">
        <label class="secondary choose-photo">${icon('photo')}<span>Attach photo</span>
          <input id="card-photo" class="sr-only" type="file" accept="${imageInput}">
        </label>
        ${btn('board-detach','Remove photo',null,'text danger')}
      </div>
    </div>
    ${input('Title','title',c.title,'placeholder="What’s the idea?" maxlength="180"')}
    <label>Note<textarea name="text" rows="4" placeholder="Sketch out a mechanic or jot down a thought…">${e(c.text)}</textarea></label>
    <fieldset class="swatches"><legend>Paper color</legend>${colors.map(color=>`<label class="tone-${color}">
      <input type="radio" name="color" value="${color}" aria-label="${color}" ${color===c.color?'checked':''}>${icon('check')}</label>`).join('')}</fieldset>
    ${input('Web link (optional)','url',c.url,'type="url" placeholder="https://"')}
    <label>Related task<select name="taskId">${opt('','No task')}
      ${c.taskId&&!taskBy(plan,c.taskId)?opt(c.taskId,'Unavailable task',c.taskId):''}
      ${tasks(plan).filter(t=>!t.archived||t.id===c.taskId).map(t=>opt(t.id,t.title,c.taskId)).join('')}
    </select></label>
    <div class="notice warn" id="remove-card" hidden>Delete this card and its attachments?
      <div class="actions">${btn('board-confirm','Delete card','trash','text danger',c.id)}${btn('board-keep','Keep editing',null,'text')}</div>
    </div>`,c.id?'Save card':'Add to board',c.id,c.id?only('board-delete','Delete card','trash',c.id,'danger'):'')
}

export function boardController({getPlan,save,modal,close,toast,showError}){
  let scale=1,scrollX=0,scrollY=0,list=false,photo=null,photoTicket=0
  const cards=()=>getPlan().board||[]
  const find=id=>cards().find(c=>c.id===id)
  const bounds=()=>({
    w:Math.max(0,...cards().map(c=>c.x+width))+pad,
    h:Math.max(0,...cards().map(c=>c.y+height))+pad
  })
  const view=()=>$('#idea-view')
  function page(){
    const n=cards().length
    return `<div class="page-title board-title"><h1>Idea board</h1>
      <div class="unit-pick" role="group" aria-label="Board layout">
        ${btn('board-view','Canvas',null,'','canvas',`aria-pressed="${!list}"`)}
        ${btn('board-view','List',null,'','list',`aria-pressed="${list}"`)}
      </div></div>
    <section class="board-panel paper">
      <div class="board-tools">
        <div class="create-tools">
          ${btn('board-add','Sticky note','plus','primary','note')}
          ${btn('board-add','Photo','photo','secondary','photo')}
          ${btn('board-add','Link','link','secondary','url')}
        </div>
        ${!list&&n?`<div class="zoom-tools">
          ${only('board-zoom','Zoom out','minus','out')}
          ${btn('board-zoom',Math.round(scale*100)+'%',null,'zoom-level','reset','aria-label="Reset zoom to 100%"')}
          ${only('board-zoom','Zoom in','plus','in')}
          ${only('board-zoom','Fit all cards','fit','fit')}
        </div>`:''}
      </div>
      <div id="idea-view" class="${list?'card-list':'free-board'}" tabindex="0" aria-label="Idea board">
      ${!n?`<div class="board-empty"><div class="note-stack">${art('forest',82)}</div>
        <h2>Pin your first idea</h2>
        <p>Collect notes, references and photos. Link them to tasks and arrange them on the canvas.</p>
        ${btn('board-add','New sticky note','plus','primary','note')}</div>`:
        `<div class="board-space"><div class="board-surface">${cards().map(c=>cardView(getPlan(),c)).join('')}</div></div>`}
      </div>
      <div class="board-footer"><span>${n} card${n===1?'':'s'}</span><small>${list?'Open a card to read or edit it.':n?'Drag a card by its top edge. Pan the grid to move around.':'Paste or drop a photo here. Photos are resized on this device.'}</small></div>
    </section>`
  }
  function layout(){
    if(!view()||list||!cards().length)return
    const port=view(),space=port.querySelector('.board-space'),surface=port.querySelector('.board-surface')
    const {w,h}=bounds()
    const fullWidth=Math.max(w+port.clientWidth/scale,2100)
    const fullHeight=Math.max(h+port.clientHeight/scale,1400)
    space.style.width=fullWidth*scale+'px'
    space.style.height=fullHeight*scale+'px'
    surface.style.cssText=`width:${fullWidth}px;height:${fullHeight}px;transform:scale(${scale})`
    $('.zoom-level').textContent=Math.round(scale*100)+'%'
    port.scrollTo(scrollX,scrollY)
  }
  function zoom(mode){
    const port=view(),{w,h}=bounds(),prior=scale
    if(mode==='fit'){
      scale=Math.min(1,port.clientWidth/w,port.clientHeight/h)
      scrollX=scrollY=0
    }else{
      scale=mode==='reset'?1:clamp(scale+(mode==='in'?.15:-.15),.2,2)
      scrollX=(port.scrollLeft+port.clientWidth/2)*scale/prior-port.clientWidth/2
      scrollY=(port.scrollTop+port.clientHeight/2)*scale/prior-port.clientHeight/2
    }
    layout()
  }
  function reveal(id,focus=false){
    const port=view()
    if(!port)return
    const c=find(id),el=port.querySelector('[data-card="'+id+'"]')
    if(!c||!el)return
    if(list)el.scrollIntoView({block:'nearest'})
    else{
      const bringIn=(start,size,offset,visible)=>{
        if((start-pad)*scale<offset)return (start-pad)*scale
        if((start+size+pad)*scale>offset+visible)return (start+size+pad)*scale-visible
        return offset
      }
      scrollX=bringIn(c.x,width,port.scrollLeft,port.clientWidth)
      scrollY=bringIn(c.y,height,port.scrollTop,port.clientHeight)
      port.scrollTo(scrollX,scrollY)
      if(focus)el.querySelector('.grip').focus({preventScroll:true})
    }
  }
  async function move(id,x,y,focus=false){
    const draft=structuredClone(getPlan())
    const at=draft.board.findIndex(c=>c.id===id)
    if(at<0)return
    const [card]=draft.board.splice(at,1)
    draft.board.push({...card,x:point(x),y:point(y)})
    await save(draft)
    reveal(id,focus)
  }
  function pointer(ev){
    if(!ev.isPrimary||ev.button!==0)return
    const port=view(),handle=ev.target.closest('.grip')
    const el=handle?.closest('[data-card]')
    if(!el&&(ev.pointerType!=='mouse'||ev.target.closest('[data-card]')))return
    const origin=el?find(el.dataset.card):{x:port.scrollLeft,y:port.scrollTop}
    let x=origin.x,y=origin.y
    ev.preventDefault()
    const target=handle||port
    target.setPointerCapture(ev.pointerId)
    function drag(event){
      if(event.pointerId!==ev.pointerId)return
      const dx=event.clientX-ev.clientX,dy=event.clientY-ev.clientY
      if(el){
        x=point(origin.x+dx/scale);y=point(origin.y+dy/scale)
        el.style.left=x+'px';el.style.top=y+'px'
        el.classList.add('moving')
      }else port.scrollTo(x-dx,y-dy)
    }
    function end(event){
      if(event.pointerId!==ev.pointerId)return
      target.onpointermove=target.onpointerup=target.onpointercancel=target.onlostpointercapture=null
      if(!el)return
      el.classList.remove('moving')
      if(event.type==='pointerup'&&(x!==origin.x||y!==origin.y)){
        move(origin.id,x,y).catch(showError)
      }else{
        el.style.left=origin.x+'px';el.style.top=origin.y+'px'
        handle.focus({preventScroll:true})
      }
    }
    target.onpointermove=drag
    target.onpointerup=target.onpointercancel=target.onlostpointercapture=end
  }
  function mount(){
    const port=view()
    if(!port)return
    layout()
    if(!list&&cards().length){
      port.onscroll=()=>{scrollX=port.scrollLeft;scrollY=port.scrollTop}
      port.onpointerdown=pointer
      port.onkeydown=ev=>{
        const key={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key]
        if(!key||!ev.target.closest('.grip'))return
        ev.preventDefault()
        const item=find(ev.target.closest('[data-card]').dataset.card),step=ev.shiftKey?50:10
        move(item.id,item.x+key[0]*step,item.y+key[1]*step,true).catch(showError)
      }
    }
    port.ondragover=ev=>{ev.preventDefault();port.classList.add('drop')}
    port.ondragleave=()=>port.classList.remove('drop')
    port.ondrop=ev=>{
      ev.preventDefault()
      port.classList.remove('drop')
      const file=ev.dataTransfer.files[0]
      if(file){edit();attach(file)}
    }
  }
  document.addEventListener('paste',ev=>{
    const file=Array.from(ev.clipboardData?.files||[]).find(file=>file.type.startsWith('image/'))
    if(!file||!view())return
    if($('dialog[open]')&&!$('#card-photo'))return
    ev.preventDefault()
    if(!$('#card-photo')||!$('dialog[open]'))edit()
    attach(file)
  })
  function preview(){
    $('#image-preview').innerHTML=photo?`<img src="${photo}" alt="Attached photo">`:''
    $('.choose-photo span').textContent=photo?'Change photo':'Attach photo'
    $('[data-act=board-detach]').hidden=!photo
  }
  async function attach(file){
    const ticket=++photoTicket,area=$('#image-preview'),submit=$('[data-form=board] [type=submit]')
    area.textContent='Preparing photo…'
    submit.disabled=true
    $('[data-act=board-detach]').hidden=true
    try{
      const encoded=await compressPhoto(file)
      if(area.isConnected&&ticket===photoTicket)photo=encoded
    }catch(err){if(area.isConnected&&ticket===photoTicket)showError(err)}
    finally{
      if(area.isConnected&&ticket===photoTicket){
        preview()
        submit.disabled=false
      }
    }
  }
  function edit(c={color:colors[cards().length%colors.length]},mode='note'){
    photoTicket++
    photo=c.image||null
    modal(c.id?'Edit card':mode==='photo'?'Pin a photo':mode==='url'?'Pin a link':'New sticky note',editor(getPlan(),c))
    preview()
    const picker=$('#card-photo')
    picker.onchange=()=>{
      if(picker.files[0])attach(picker.files[0])
      picker.value=''
    }
    if(mode==='photo')picker.click()
    if(mode==='url')$('[data-form=board] [name=url]').focus()
  }
  async function submit(id,data){
    const draft=structuredClone(getPlan())
    const board=draft.board??=[]
    const port=view()
    const c=board.find(c=>c.id===id)
    const values=Object.fromEntries(data)
    const url=values.url.trim()||null
    if(url&&!/^https?:\/\//i.test(url))throw Error('Use an http or https link.')
    const fields={title:values.title.trim(),text:values.text.trim(),color:values.color,
      url,taskId:values.taskId||null,image:photo}
    if(!fields.title&&!fields.text&&!photo&&!url&&!fields.taskId)throw Error('Add a thought, a photo or a reference first.')
    if(c)Object.assign(c,fields)
    else{
      if(scale<.5||scale>1.4)scale=1
      const pos=locationFor(board,{x:port.scrollLeft/scale,y:port.scrollTop/scale,
        columns:Math.max(1,Math.floor((port.clientWidth/scale-pad)/(width+pad)))})
      id=uniqueId('card',board)
      board.push({id,...fields,...pos})
    }
    await save(draft)
    close()
    reveal(id)
  }
  async function action(name,id){
    const c=find(id)
    switch(name){
      case 'board-add':return edit(undefined,id)
      case 'board-edit':return edit(c)
      case 'board-open':{
        const task=taskBy(getPlan(),c.taskId)
        modal(c.title||'Board card',`<div class="read-card">
          ${c.image?`<img class="full-photo" alt="${e(label(c))}" src="${c.image}">`:''}
          ${c.text?`<p class="wrap">${e(c.text)}</p>`:''}
          ${c.url?`<a href="${e(c.url)}" target="_blank" rel="noopener noreferrer">${icon('link')}${e(c.url)}</a>`:''}
          ${task?btn('inspect',task.title,'right','link-row',task.id):''}
          <div class="actions">${btn('board-edit','Edit card','edit','primary',id)}${btn('close','Close',null,'secondary')}</div>
        </div>`)
        return
      }
      case 'board-detach':photo=null;preview();return
      case 'board-delete':$('#remove-card').hidden=false;$('#remove-card').scrollIntoView({block:'center'});return
      case 'board-keep':$('#remove-card').hidden=true;return
      case 'board-confirm':{
        const draft=structuredClone(getPlan())
        draft.board=draft.board.filter(item=>item.id!==id)
        if(!draft.board.length){scrollX=scrollY=0;scale=1}
        await save(draft)
        close();toast('Card removed');return
      }
      case 'board-view':list=id==='list';$('#page').innerHTML=page();mount();return
      case 'board-zoom':return zoom(id)
    }
  }
  return {page,action,mount,submit}
}
