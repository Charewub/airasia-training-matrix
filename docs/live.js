let records={},settingsVersion=0,centralVersion=0,savedInk=null,api,googleLogin,logout
let queue=Promise.resolve(),fault=false,busy=0
const roles=['Prepared','Reviewed','Approved']
const statusText=text=>{const node=$('#sync')||$('#auth-status');if(node)node.textContent=text}
const message=e=>String(e?.message||e)
const flowLabel=()=>({Prepared:'Awaiting preparation',Reviewed:'Awaiting review',Approved:'Awaiting approval',Complete:'Approved'})[records[cc]?.stage]||'Draft'
const flowDate=t=>new Date(t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'})+' ICT'
function validateContacts(c){for(const r of roles)if(c[r+'Email']&&!validContactEmail(c[r+'Email']))throw Error('Use @airasia.com contacts.')}
function install(data){
 if(data.employee){user=data.user;showPortal(true);return}
 records=Object.fromEntries(data.centers.map(d=>[d.center.code,d]))
 settingsVersion=data.version;centralVersion=data.revision;savedInk=data.ink
 user=data.user;OWNER=user.email
 state={users:data.users,centers:data.centers.map(d=>d.center),courses:data.centers.flatMap(d=>d.courses),audit:data.audit,basics:data.basics,basicRevision:data.revision,contacts:{},stages:{},imports:{}}
 for(const [id,d] of Object.entries(records)){
  state.contacts[id]=d.contacts;state.stages[id]=d.stage==='Draft'?'Draft':'Submitted'
  if(d.imports)state.imports[id]=d.imports
 }
 const link=new URLSearchParams(location.search).get('cc')
 if(link&&Object.hasOwn(records,link)){cc=link;page='matrix'}
 else if(link&&data.centers.length){alert('This Cost Center is not assigned to your account.');cc=user.centers[0]}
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
function persist(op){
 const code=cc
 const payload=structuredClone(op==='users'?state.users:op==='basics'?state.basics:{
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
 if(assigned)buttons.push(button('Return for changes','send-back'),button({Prepared:'Sign & Submit',Reviewed:'Sign & Review',Approved:'Sign & Approve'}[d.stage],'open-sign','primary'))
 if(d.stage!=='Draft'&&can('Edit draft'))buttons.push(button('Reopen draft','reopen','link'))
 return `<section class="flow-panel"><div><strong>Prepared → Reviewed → Approved</strong><p class="help">${esc(flowLabel())} · ${esc(d.contacts[d.stage+'Email']||d.reason||'Share this link with the assigned signers.')}</p></div><div class="buttonrow">${buttons.join('')}</div></section>`
}
function inkSvg(lines){
 return `<svg viewBox="0 0 600 180" width="104" height="32" aria-label="Signature">${lines.map(l=>`<polyline points="${esc(l.map(pair=>pair.join(',')).join(' '))}" fill="none" stroke="#174883" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`
}
function signMark(r){
 const s=records[cc]?.signatures?.[r]
 return s?`<div class="ink">${inkSvg(s.ink)}<small>${esc(flowDate(s.at))}</small></div>`:''
}
function routeMatrix(){
 if(conflicts(matrixCourses()).length){toast('Resolve interval and event conditions before approval.');return}
 if(!confirm('Lock this revision and allow the assigned Prepared, Reviewed and Approved accounts to sign in order? Share the link manually.'))return
 changeStage('route')
}
let changing=false
async function changeStage(op,payload={}){
 if(changing)return
 const code=cc
 if(op==='return'||op==='reopen'){
  const reason=prompt('Reason for reopening this matrix. Existing signatures will stay in revision history.')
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
 }catch(e){alert(message(e));changing=false;$('#app').inert=false;dialog.inert=false}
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
  if(!lines.some(l=>l.length>2)){alert('Please draw a signature.');return}
  changeStage('sign',{ink:lines,remember:$('#remember').checked})
 }
}
document.addEventListener('click',async e=>{
 const action=e.target.closest('[data-action]')?.dataset.action
 if(action==='open-sign')signatureDialog()
 if(action==='send-back')changeStage('return')
 if(action==='share-link'){
  const url=location.origin+location.pathname+'?cc='+encodeURIComponent(cc)
  try{await navigator.clipboard.writeText(url);toast('Link copied. Share with the assigned signers.')}catch{prompt('Copy link',url)}
 }
})
document.addEventListener('change',async e=>{
 if(e.target.id==='registry'&&e.target.files[0]){
  try{const payload=JSON.parse(await e.target.files[0].text());await api({op:'initialize',version:settingsVersion,payload});location.reload()}catch(err){alert(message(err))}
 }
})
$('#app button').disabled=true
connect()

