let records={},settingsVersion=0,centralVersion=0,savedInk=null,api,googleLogin,logout
let queue=Promise.resolve(),fault=false,busy=0
const roles=['Prepared','Reviewed','Approved']
const statusText=text=>{const node=$('#sync')||$('#auth-status');if(node)node.textContent=text}
const message=e=>String(e?.message||e)
const flowLabel=()=>({Prepared:'Awaiting preparation',Reviewed:'Awaiting review',Approved:'Awaiting approval',Complete:records[cc]?.signedVersion?'Revised · v'+records[cc].version:Object.keys(records[cc]?.exception||{}).length?'Completed':'Approved'})[records[cc]?.stage]||'Draft'
const flowDate=t=>new Date(t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'})+' ICT'
function validateContacts(c){for(const r of roles)if(c[r+'Email']&&!validContactEmail(c[r+'Email']))throw Error('Use @airasia.com contacts.')}
function install(data){
 if(data.employee){user=data.user;showPortal(true);return}
 records=Object.fromEntries(data.centers.map(d=>[d.center.code,d]))
 settingsVersion=data.version;centralVersion=data.revision;savedInk=data.ink
 user=data.user;OWNER=user.email
 const destination=new URLSearchParams(location.search).get('admin')
 if(user.role==='Super Admin'&&['centers','users'].includes(destination)){
  page=destination;history.replaceState(null,'',location.pathname)
 }
 state={users:data.users,centers:data.centers.map(d=>d.center),courses:data.centers.flatMap(d=>d.courses),audit:data.audit,basics:data.basics,basicRevision:data.revision,contacts:{},stages:{},imports:{}}
 for(const [id,d] of Object.entries(records)){
  state.contacts[id]=d.contacts;state.stages[id]=d.stage==='Draft'?'Draft':'Submitted'
  if(d.imports)state.imports[id]=d.imports
 }
 const link=new URLSearchParams(location.search).get('cc')
 if(link&&Object.hasOwn(records,link)){cc=link;page='matrix'}
 else if(link&&data.centers.length){showNotice('This Cost Center is not assigned to your account.');cc=user.centers[0]}
 else if(!records[cc])cc=user.centers[0]||''
 render()
}
async function connect(){
 if(!firebaseConfig.projectId){$('#app button').disabled=true;statusText('Firebase configuration required. Contact Training Management Center.');return}
 try{
 const base='https://www.gstatic.com/firebasejs/13.5.1/'
 const [sdk,a,f]=await Promise.all(['app','auth','firestore'].map(n=>import(base+'firebase-'+n+'.js')))
 const app=sdk.initializeApp(firebaseConfig),auth=a.getAuth(app)
 api=sparkApi(f,f.getFirestore(app),auth)
 logout=async()=>{await queue;await a.signOut(auth);location.reload()}
 googleLogin=async()=>{
  try{const provider=new a.GoogleAuthProvider();provider.setCustomParameters({hd:'airasia.com',prompt:'select_account'})
  await a.signInWithPopup(auth,provider)}catch(e){statusText(message(e))}
 }
 a.onAuthStateChanged(auth,async current=>{
  if(!current){if(user)location.reload();else $('#app button').disabled=false;return}
  if(user&&current.email.toLowerCase()!==user.email){location.reload();return}
  statusText('Loading workspace…')
  try{install(await api({op:'load'}))}
  catch(e){await a.signOut(auth);login();statusText(e.code==='permission-denied'?'Access denied. Check your assigned Cost Center or use the latest approval link.':message(e))}
 })
 }catch(e){statusText('Unable to connect to Firebase. '+message(e))}
}
function persist(op,target){
 if(op==='save')for(const c of state.courses)if(c.cc===cc&&['One-time','Event-based'].includes(c.recurrence))c.interval=''
 const code=cc
 const payload=structuredClone(op==='users'?state.users.filter(u=>u.email===target):op==='basics'?state.basics:{
  center:center(),courses:state.courses.filter(c=>c.cc===code),contacts:state.contacts[code]||{},imports:state.imports[code]})
 busy++
 queue=queue.then(async()=>{
  if(fault)return
  statusText('Saving…')
  const version=await api({op,code,version:op==='save'?records[code].version:settingsVersion,revision:centralVersion,payload:JSON.parse(JSON.stringify(payload))})
  if(op==='save')Object.assign(records[code],payload,{version})
  else{settingsVersion=version;if(op==='basics')centralVersion++}
  statusText('Saved to Firebase')
 }).catch(e=>{
  fault=true
  $('#modal').close()
  modal('<h2>Changes not saved</h2><p>'+esc(message(e))+'</p><p>Reload to restore server data. Unsaved edits will be lost.</p>','<button id="reload">Reload</button>')
  $('#reload').onclick=()=>location.reload()
  $('#app').inert=true
  $('#modal [data-action="close-modal"]').hidden=true
  $('#modal').oncancel=e=>e.preventDefault()
 }).finally(()=>busy--)
}
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}})
function approvalPanel(){
 const d=records[cc]
 if(!d||matrixWritable())return ''
 const assigned=d.contacts[d.stage+'Email']?.toLowerCase()===user.email
 const buttons=[button('Copy link','share-link')]
 if(d.stage==='Draft'&&can('Submit to TMC'))buttons.push(button('Start approval','submit','primary'))
 if(user.role==='Super Admin'){
  if(d.stage!=='Complete')buttons.push(button('Force complete','force-all','primary'))
  if(['Prepared','Reviewed'].includes(d.stage))buttons.push(button('Complete '+d.stage,'force-step'))
  if(d.stage==='Complete')buttons.push(button('Edit Matrix','amend','primary'))
  buttons.push(button('Version history','versions','subtle'))
 }
 if(assigned)buttons.push(button('Return for changes','send-back'),button({Prepared:'Sign & Submit',Reviewed:'Sign & Review',Approved:'Sign & Approve'}[d.stage],'open-sign','primary'))
 if(d.stage!=='Draft'&&can('Edit draft'))buttons.push(button('Reopen draft','reopen','link'))
 return `<section class="flow-panel"><div><strong>Prepared → Reviewed → Approved</strong><p class="help">${esc(flowLabel())} · ${esc(d.contacts[d.stage+'Email']||d.reason||'Share this link with the assigned signers.')}</p></div><div class="buttonrow">${buttons.join('')}</div></section>`
}
function inkSvg(lines){
 return `<svg viewBox="0 0 600 180" width="104" height="32" aria-label="Signature">${lines.map(l=>`<polyline points="${esc(l.map(pair=>pair.join(',')).join(' '))}" fill="none" stroke="#174883" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`
}
function signMark(r){
 const record=records[cc],entry=record?.exception?.[r]
 if(record?.signedVersion)return '<small>Original record · v'+esc(record.signedVersion)+'</small>'
 if(entry)return entry.image?'<div class="external-mark"><button data-proof="'+r+'"><img alt="Attachment" src="'+esc(entry.image)+'"></button><small>Attachment</small></div>':'<small>Step waived</small>'
 const s=record?.signatures?.[r]
 if(s?.method==='external')return '<div class="external-mark"><button type="button" data-action="view-evidence" aria-label="View signed approval"><img alt="Signed approval" src="'+esc(s.image)+'"></button><small>External approval · Round '+esc(s.round)+'<br>Recorded by '+esc(s.email)+' · '+esc(flowDate(s.at))+'</small></div>'
 return s?`<div class="ink">${inkSvg(s.ink)}<small>${esc(flowDate(s.at))}</small></div>`:''
}
async function routeMatrix(){
 if(changing||fault)return
 const issues=conflicts(matrixCourses())
 if(issues.length)return reviewCourses(issues)
 const people=state.contacts[cc]||{}
 const emails=roles.map(r=>String(people[r+'Email']||'').trim().toLowerCase())
 if(roles.some((r,i)=>!people[r+'Name']?.trim()||!validContactEmail(emails[i]))||new Set(emails).size!==3){
  if(await askUser('Enter three names and three distinct @airasia.com addresses for Prepared, Reviewed and Approved.', 'Check signing contacts',can('Edit draft')?'Edit contacts':'OK')&&can('Edit draft')){
   page='matrix';editingCenter=cc;render();$('[data-action="edit-contact"]')?.click()
  }
  return
 }
 if(await askUser('Lock the current revision for CC '+cc+' and collect signatures in order. Share the link with the three signers.', 'Start approval?', 'Start approval'))changeStage('route')
}
let changing=false
async function changeStage(op,payload={}){
 if(changing)return
 const code=cc
 if(op==='return'||op==='reopen'){
  const reason=await askUser('Existing signatures will stay in revision history.',op==='return'?'Return for changes':'Reopen draft','Continue',true)
  if(!reason?.trim())return
  payload={reason}
 }
 changing=true
 const dialog=$('#modal')
 try{
  $('#app').inert=true;dialog.inert=true
  await queue;if(fault)return
  await api({op,code,version:records[code]?.version??settingsVersion,revision:centralVersion,payload})
  location.replace(location.pathname+'?cc='+encodeURIComponent(code)+'&v='+Date.now())
 }catch(e){showNotice(message(e));changing=false;$('#app').inert=false;dialog.inert=false}
}
function signatureDialog(){
 const role=records[cc].stage
 modal(`<h2>${esc(role)} · CC ${esc(cc)}</h2><p>${esc(user.email)}</p><p class="help">Sign below to confirm the entire matrix, including all positions.</p>
 <canvas id="ink" width="600" height="180"></canvas>
 <div class="buttonrow">${button('Clear','clear-ink')}${savedInk?button('Use saved signature','use-ink'):''}</div>
 <label class="check"><input type="checkbox" id="remember">Save my signature for future use</label>`,button('Confirm signature','confirm-ink','primary'))
 const canvas=$('#ink'),ctx=canvas.getContext('2d')
 let lines=[],pointer=null
 function draw(){
  ctx.clearRect(0,0,600,180);ctx.lineWidth=4;ctx.strokeStyle='#174883';ctx.lineCap='round';ctx.lineJoin='round'
  for(const l of lines){ctx.beginPath();for(const pair of l)ctx.lineTo(...pair);ctx.stroke()}
 }
 function point(e){
  if(pointer!==e.pointerId)return
  const b=canvas.getBoundingClientRect()
  lines.at(-1).push([Math.max(0,Math.min(600,Math.round((e.clientX-b.left)*600/b.width))),Math.max(0,Math.min(180,Math.round((e.clientY-b.top)*180/b.height)))])
  draw()
 }
 canvas.onpointerdown=e=>{pointer=e.pointerId;canvas.setPointerCapture(pointer);lines.push([]);point(e)}
 canvas.onpointermove=point;canvas.onlostpointercapture=()=>pointer=null
 $('[data-action="clear-ink"]').onclick=()=>{lines=[];draw()}
 if(savedInk)$('[data-action="use-ink"]').onclick=()=>{lines=structuredClone(savedInk);draw()}
 $('[data-action="confirm-ink"]').onclick=()=>{
  if(!lines.some(l=>l.length>2)){showNotice('Please draw a signature.');return}
  changeStage('sign',{ink:lines,remember:$('#remember').checked})
 }
}
document.addEventListener('click',async e=>{
 const action=e.target.closest('[data-action]')?.dataset.action
 if(action==='open-sign')signatureDialog()
 if(action==='send-back')changeStage('return')
 if(action==='share-link'){
  const url=location.origin+location.pathname+'?cc='+encodeURIComponent(cc)
  try{await navigator.clipboard.writeText(url);toast('Link copied. Share with the assigned signers.')}catch{askUser(url,'Copy link','Done')}
 }
})
document.addEventListener('change',async e=>{
 if(e.target.id==='registry'&&e.target.files[0]){
  try{const payload=JSON.parse(await e.target.files[0].text());await api({op:'initialize',version:settingsVersion,payload});location.reload()}catch(err){showNotice(message(err))}
 }
})
$('#app button').disabled=true
connect()


function askUser(message,title='Confirm changes',action='Continue',reason=false){
 return new Promise(resolve=>{
  const box=document.createElement('dialog')
  box.className='tm-notice'
  box.setAttribute('aria-label',title)
  box.innerHTML='<form method="dialog"><div class="dialog-body"><div class="tm-symbol">i</div><h2>'+esc(title)+'</h2><p>'+esc(message)+'</p>'+
   (reason?'<label>Reason<textarea required maxlength="500" autofocus></textarea></label>':'')+
   '</div><div class="dialogfooter">'+(action==='OK'?'':'<button value="cancel" formnovalidate>Cancel</button>')+'<button class="primary" value="yes">'+esc(action)+'</button></div></form>'
  document.body.append(box)
  if(reason)box.querySelector('textarea').oninput=e=>e.target.setCustomValidity(e.target.value.trim()?'':'Enter a reason.')
  box.onclose=()=>{const answer=box.returnValue==='yes';resolve(answer&&reason?box.querySelector('textarea').value.trim():answer);box.remove()}
  box.showModal()
 })
}
function showNotice(message){return askUser(message,'Training Matrix','OK')}
function reviewCourses(issues){
 const editable=can('Edit draft')&&state.stages[cc]==='Draft'
 const box=$('#modal')
 const cards=issues.map((c,i)=>{
  const month=c.recurrence==='Periodic'
  const field=month?'<input type="number" min="1" step="1" placeholder="Months" inputmode="numeric">':'<textarea placeholder="Describe the event that triggers training"></textarea>'
  return '<section class="tm-issue"><div><small>'+esc(c.phase)+' · '+esc(c.recurrence)+(c.sourceRow?' · Excel row '+esc(c.sourceRow):'')+'</small><strong>'+esc(c.name)+'</strong><span>'+(month?'Enter a positive whole number of months.':'Add the event trigger in Conditions / Remark.')+'</span></div>'+
  (editable&&!c.central?'<label>'+(month?'Interval (Months)':'Conditions / Remark')+field+'</label><button class="tm-edit" data-fix="'+i+'">Edit</button>':'<strong>Contact '+(c.central?'TMC':'your Department Admin')+'</strong>')+'</section>'
 }).join('')
 modal('<div class="tm-review"><small>CC '+esc(cc)+' &nbsp; / &nbsp; APPROVAL CHECK</small><h2>'+issues.length+' course'+(issues.length===1?' needs':'s need')+' attention</h2><p>Review all flagged courses before starting approval. You can save corrections in batches.</p></div><div class="tm-list">'+cards+'</div>',
 '<span id="tm-count" role="status"></span>'+(editable&&issues.some(c=>!c.central)?'<button id="tm-fix" class="primary" disabled>Save corrections</button>':''))
 const rows=[...box.querySelectorAll('.tm-issue')]
 const save=box.querySelector('#tm-fix')
 if(!save)return
 const changes=new Map()
 rows.forEach((row,i)=>{
  const field=row.querySelector('input,textarea')
  if(!field)return
  const month=field.type==='number'
  field.setAttribute('aria-invalid','true')
  row.querySelector('button').onclick=()=>field.focus()
  field.oninput=()=>{
   const value=month?field.valueAsNumber:field.value.trim()
   const valid=month?Number.isSafeInteger(value)&&value>0:!!value
   field.setAttribute('aria-invalid',String(!valid))
   row.classList.toggle('ready',valid)
   if(valid)changes.set(i,value);else changes.delete(i)
   row.classList.toggle('bad',!valid&&(field.validity.badInput||!!field.value))
   save.disabled=!changes.size||!!box.querySelector('.bad')
   $('#tm-count').textContent=changes.size+' of '+issues.length+' ready'
  }
 })
 save.onclick=async()=>{
  if(!changes.size||save.disabled)return
  save.disabled=true
  for(const [i,value] of changes){
   const c=issues[i]
   if(c.recurrence==='Periodic')c.interval=value
   else c.remark=value
  }
  box.close();persist('save');render()
  await queue
  if(!fault)toast('Saved to Firebase · '+(issues.length-changes.size)+' remaining')
 }
}

async function approvalImage(file){
 if(!file||!['image/png','image/jpeg'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a PNG or JPEG up to 8 MB.')
 const bitmap=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas')
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*scale))
  canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data
  let dark=0,light=0
  for(let i=0;i<data.length;i+=4){
   if(data[i]+data[i+1]+data[i+2]<600)dark++
   else light++
  }
  if(dark<20||light<20)throw Error('The attachment appears blank.')
  for(const q of [.92,.82,.72,.62,.5]){
   const image=canvas.toDataURL('image/jpeg',q)
   if(image.length<=135000)return image
  }
  throw Error('Crop to the signed approval section and try again.')
 }finally{bitmap.close()}
}
document.addEventListener('click',e=>{
 const action=e.target.closest('[data-action]')?.dataset.action
 const d=records[cc]

 if(action==='view-evidence'){
  const s=d?.signatures?.Approved
  if(s?.method!=='external')return
  modal('<h2>External approval · '+esc(cc)+'</h2><p>Approver · '+esc(s.approver)+'</p><p>Recorded by '+esc(s.email)+' · '+esc(flowDate(s.at))+'</p><p style="overflow-wrap:anywhere">'+esc(s.reason)+'</p><img class="proof-view" alt="Signed approval" src="'+esc(s.image)+'">','')
 }
})
function revisionBox(title,content,action){
 modal('<h2>'+esc(title)+'</h2><p>'+esc(cc+' · '+center().name+' · v'+records[cc].version)+'</p><section class="proof-form">'+content+'<label>Reason for this revision<textarea id="version-note" maxlength="300"></textarea></label><p role="alert" id="revision-error"></p></section>','<button class="primary" id="commit-revision">'+esc(action)+'</button>')
}
function forceDialog(d,single){
 const steps=single?[d.stage]:roles.filter(r=>!d.signatures[r]&&!d.exception?.[r])
 const issues=conflicts(matrixCourses())
 if(issues.length&&d.stage==='Draft')return reviewCourses(issues)
 const action=single?'Complete '+d.stage:'Force complete'
 revisionBox(action,'<p>'+(single?'Advance to the next signer.':'Complete this matrix immediately without waiting for signatures.')+' Missing signatures will be marked as waived. Attach only authorized evidence for this revision.</p>'+steps.map(r=>'<label>'+r+' · '+esc(d.contacts[r+'Name']||'Unassigned')+'<input type="file" accept="image/png,image/jpeg" data-upload="'+r+'"><img class="proof-view" hidden alt="Preview"></label>').join(''),action)
 const images={},save=$('#commit-revision'),error=$('#revision-error')
 for(const input of $$('#modal [data-upload]'))input.onchange=async()=>{
  const role=input.dataset.upload,file=input.files[0],img=input.nextElementSibling
  delete images[role];img.hidden=true;error.textContent=''
  if(!file)return
  try{
   const image=await approvalImage(file)
   if(input.files[0]!==file)return
   images[role]=img.src=image;img.hidden=false
  }catch(e){error.textContent=message(e)}
 }
 save.onclick=async()=>{
  const reason=$('#version-note').value.trim()
  if(reason.length<5){error.textContent='Enter a reason (at least 5 characters).';return}
  if($$('#modal [data-upload]').some(i=>i.files.length&&!images[i.dataset.upload])){error.textContent='Wait for each attachment preview or remove invalid files.';return}
  if(await askUser('CC '+cc+' · '+steps.join(', ')+'. This action is recorded in Version history.',action+'?',action))changeStage('force',{images,single,reason})
 }
}
function correctionDialog(d){
 const items=d.courses
 if(!items.length)return showNotice('No department courses to edit.')
 revisionBox('Edit Matrix','<p>Save a new version without restarting approval. Previous signatures stay with the original version.</p><label>Course<select id="rev-course">'+items.map((c,i)=>'<option value="'+i+'">'+(i+1)+' · '+esc(c.name+' · '+c.phase)+'</option>').join('')+'</select></label><div id="rev-fields"></div>','Save revision')
 const select=$('#rev-course'),fields=$('#rev-fields'),error=$('#revision-error')
 const positions=activePositions()
 select.onchange=()=>{
  const c=items[select.value]
  fields.innerHTML='<label>Course name<input id="rev-name" value="'+esc(c.name)+'"></label><label>Duration ('+esc(c.unit)+')<input id="rev-duration" type="number" step="any" value="'+esc(c.duration)+'"></label><label>Recurrence<select id="rev-cycle">'+options(['One-time','Periodic','Event-based'],c.recurrence)+'</select></label><label>Interval (Months)<input type="number" min="1" id="rev-months" value="'+esc(c.interval)+'"></label><label>Conditions / Remark<textarea id="rev-remark">'+esc(c.remark)+'</textarea></label><strong>Required positions</strong>'+positions.map((p,i)=>'<label><input type="checkbox" data-rev="'+i+'" '+(c.positions[p.id]==='Required'?'checked':'')+'> '+esc(p.title)+'</label>').join('')
  const cycle=$('#rev-cycle'),months=$('#rev-months')
  cycle.onchange=()=>{months.disabled=cycle.value!=='Periodic';if(months.disabled)months.value=''}
  cycle.onchange()
  error.textContent=''
 }
 select.onchange()
 $('#commit-revision').onclick=async()=>{
  const c=items[select.value],values={...c.positions}
  for(const input of $$('#rev-fields [data-rev]'))values[positions[input.dataset.rev].id]=input.checked?'Required':'Not required'
  const payload={id:c.id,positions:values,name:$('#rev-name').value.trim(),duration:$('#rev-duration').valueAsNumber,recurrence:$('#rev-cycle').value,interval:$('#rev-months').disabled?'':$('#rev-months').valueAsNumber,remark:$('#rev-remark').value.trim(),reason:$('#version-note').value.trim()}
  if(!payload.name||!(payload.duration>0)||conflicts([payload]).length||payload.reason.length<5){error.textContent='Check name, duration, recurrence, event trigger and revision reason (5 characters minimum).';return}
  if(await askUser(payload.name+' · This revision updates the Employee Portal without requesting signatures again.','Save revision?','Save revision'))changeStage('amend',payload)
 }
}
async function revisionList(){
 const code=cc
 try{
  const rows=await api({op:'versions',code})
  if(cc!==code)return
  modal('<h2>Version history · '+esc(code)+'</h2><div class="proof-form">'+(rows.map((v,i)=>'<section><strong>v'+v.version+' · '+(v.operation==='force'?'Force complete':'Matrix revision')+'</strong><p>'+esc(v.actor+' · '+flowDate(v.at))+'</p><p>'+esc(v.reason)+'</p><button data-before="'+i+'">View previous v'+v.original.version+'</button></section>').join('')||'No emergency revisions.')+'</div>','')
  for(const b of $$('#modal [data-before]'))b.onclick=()=>{
   const old=rows[b.dataset.before].original
   const signatures=roles.map(r=>{
    const sig=old.signatures[r],image=old.exception?.[r]?.image||sig?.image
    return '<div>'+r+' · '+esc(sig?.email||old.contacts[r+'Email']||'–')+(image?'<img class="proof-view" src="'+esc(image)+'">':sig?.ink?inkSvg(sig.ink):'')+'</div>'
   }).join('')
   modal('<h2>CC '+esc(code)+' · v'+old.version+'</h2><div class="proof-form">'+signatures+old.courses.map(c=>'<div><strong>'+esc(c.name)+'</strong><p>'+esc([c.phase,c.duration+' '+c.unit,c.recurrence,c.interval,c.remark].filter(Boolean).join(' · '))+'</p><small>'+esc(old.center.positions.filter(p=>c.positions[p.id]==='Required').map(p=>p.title).join(', '))+'</small></div>').join('')+'</div>','')
  }
 }catch(e){showNotice(message(e))}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button'),d=records[cc]
 if(!b||!d||page!=='matrix')return
 if(b.dataset.proof&&d.exception?.[b.dataset.proof]?.image)modal('<h2>'+esc(b.dataset.proof)+'</h2><img class="proof-view" src="'+esc(d.exception[b.dataset.proof].image)+'">','')
 if(user?.role!=='Super Admin')return
 const a=b.dataset.action
 if(['force-step','force-all'].includes(a)&&d.stage!=='Complete')forceDialog(d,a==='force-step')
 if(a==='amend'&&d.stage==='Complete')correctionDialog(d)
 if(a==='versions')revisionList()
})
