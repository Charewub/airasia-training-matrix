async function readTemplate(file,access=false){
 if(file.size>15000000)throw Error('File exceeds 15 MB.')
 const buf=await file.arrayBuffer(),v=new DataView(buf),u=i=>v.getUint16(i,true),n=i=>v.getUint32(i,true),decode=b=>new TextDecoder().decode(b)
 let end=buf.byteLength-22
 while(end>=0&&n(end)!==0x06054b50)end--
 if(end<0)throw Error('Choose an unencrypted .xlsx workbook.')
 const files=new Map()
 for(let i=0,p=n(end+16);i<u(end+10);i++){
  if(n(p)!==0x02014b50)throw Error('Invalid ZIP directory.')
  files.set(decode(buf.slice(p+46,p+46+u(p+28))),p)
  p+=46+u(p+28)+u(p+30)+u(p+32)
 }
 async function xml(path){
  const p=files.get(path)
  if(p==null||n(p+24)>20000000)throw Error('Missing or oversized workbook component: '+path)
  const h=n(p+42),start=h+30+u(h+26)+u(h+28)
  let b=buf.slice(start,start+n(p+20))
  if(u(p+10)===8){
   const reader=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),chunks=[]
   let size=0
   while(true){const {value,done}=await reader.read();if(done)break
    if((size+=value.length)>20000000){reader.cancel();throw Error('Worksheet too large.')}chunks.push(value)}
   b=await new Blob(chunks).arrayBuffer()
  }
  const str=decode(b)
  if(b.byteLength!==n(p+24)||str.includes('<!DOCTYPE'))throw Error('Unsupported workbook.')
  const doc=new DOMParser().parseFromString(str,'application/xml')
  if(doc.querySelector('parsererror'))throw Error('Invalid worksheet XML.')
  return doc
 }
 const tags=(el,t)=>[...el.getElementsByTagNameNS('*',t)],attr=(el,k)=>el.getAttribute(k)
 const tabs=tags(await xml('xl/workbook.xml'),'sheet').filter(s=>access?attr(s,'name')==='Users':/^02_Template_\d+$/i.test(attr(s,'name')))
 if(tabs.length!==1)throw Error(access?'Expected one Users sheet.':'Expected one 02_Template_<CC> sheet.')
 const id=[...tabs[0].attributes].find(a=>a.localName==='id').value
 const rel=tags(await xml('xl/_rels/workbook.xml.rels'),'Relationship').find(r=>attr(r,'Id')===id)
 const sheet=await xml(new URL(attr(rel,'Target'),'https://local.invalid/xl/workbook.xml').pathname.slice(1))
 const string=el=>tags(el,'t').map(t=>t.textContent).join('')
 const strings=files.has('xl/sharedStrings.xml')?tags(await xml('xl/sharedStrings.xml'),'si').map(string):[]
 const rows=[]
 for(const cell of tags(sheet,'c')){
  const [,letters,r]=/^([A-Z]+)(\d+)$/.exec(attr(cell,'r')),col=[...letters].reduce((a,c)=>26*a+c.charCodeAt(0)-64,0)-1
  if(access&&tags(cell,'f').length)throw Error('Row '+r+' contains a formula. Paste values only.')
  const type=attr(cell,'t'),val=tags(cell,'v')[0]?.textContent||''
  if(+r>20000||col>1000)throw Error('Worksheet exceeds template bounds.')
  ;(rows[r-1]??=[])[col]=type==='s'?strings[+val]:type==='inlineStr'?string(cell):val
 }
 if(access)return rows
 return parseTraining(rows,attr(tabs[0],'name').split('_').pop())
}
const cleanCell=x=>String(x??'').trim().replace(/\s+/g,' ')
function parseTraining(rows,code){
 if(!mayImport(code))throw Error('Select the matching assigned Cost Center in Draft before importing.')
 const target=state.centers.find(c=>c.code===code)
 if(!target||cleanCell(rows[0]?.[0]).match(/\bCC\s*(\d+)\b/i)?.[1]!==code)throw Error('Unknown or conflicting Cost Center.')
 const start=rows.findIndex(r=>cleanCell(r?.[0])==='Course name'),head=rows[start]
 if(!head||['Course name','Category','Phase','Duration','Unit','Recurrence','Interval (Months)','Delivery','Test','Conditions / Remark'].some((x,i)=>cleanCell(head[i])!==x))throw Error('Check column headers A–J.')
 const cols=new Map(),added=[],reactivate=[],seen=new Set()
 const key=x=>cleanCell(x).toLowerCase()
 head.forEach((x,i)=>{
  if(i<10||!cleanCell(x))return
  if(seen.has(key(x)))throw Error('Duplicate Position Title: '+x)
  seen.add(key(x))
  let p=target.positions.find(p=>key(p.title)===key(x))
  if(!p){p={id:uid(),title:cleanCell(x),active:true};added.push(p)}
  else if(!p.active)reactivate.push(p)
  cols.set(p.id,i)
 })
 if(!cols.size)throw Error('No Position Titles found.')
 const missing=target.positions.filter(p=>p.active&&!cols.has(p.id))
 const end=rows.findIndex((r,i)=>i>start&&/^คำแนะนำสั้น/.test(cleanCell(r?.[0])))
 if(end<0)throw Error('Missing template footer.')
 const courses=[],contacts={},requests=[]
 for(let i=start+1;i<end;i++){
  const row=rows[i]||[],[name,category,phase,duration,unit,recurrence,interval,delivery,test,remark]=Array.from({length:10},(_,j)=>String(row[j]??'').trim())
  const check=(ok,msg)=>{if(!ok)throw Error('Row '+(i+1)+' · '+msg)}
  if(!name){check(!row.slice(1,10).some(cleanCell)&&!row.includes('Required'),'Missing Course name');continue}
  check(['Mandatory by Function','Non-Mandatory'].includes(category),'Check Category. Company requirements are managed centrally.')
  check(['Initial','Recurrent','Refresher','Conversion','OJT','Other'].includes(phase),'Check Phase')
  check(Number.isFinite(+duration)&&+duration>0&&['Hours','Days','Sectors'].includes(unit),'Check Duration and Unit')
  check(['One-time','Periodic','Event-based'].includes(recurrence),'Check Recurrence / Remark')
  check(recurrence!=='Periodic'||!interval||Number.isInteger(+interval)&&+interval>0,'Check Interval (Months)')
  check(['On-site','eLearning','CBT','Blended','Flight','Other'].includes(delivery)&&['Yes','No'].includes(test),'Check Delivery / Test')
  check(!row.some((v,j)=>j>=10&&cleanCell(v)&&!cleanCell(head[j])),'Missing Position Title above a selection');const selections={}
  for(const [id,j] of cols){const value=cleanCell(row[j]);check(['Required','Not required'].includes(value),'Check '+head[j]);selections[id]=value}
  courses.push({id:uid(),cc:code,name,category,phase,duration:+duration,unit,recurrence,interval:recurrence==='Periodic'&&interval?+interval:'',delivery,test,remark,positions:selections,sourceRow:i+1,rawName:row[0]})
 }
 if(!courses.length)throw Error('No courses found in 02_Template_'+code)
 for(const role of ['Prepared','Reviewed','Approved']){
  const r=rows.slice(end).find(r=>cleanCell(r?.[0])===role+' by')
  if(!r)throw Error('Missing '+role+' by section.')
  contacts[role+'Name']=cleanCell(r[1]);contacts[role+'Email']=cleanCell(r[3]);contacts[role+'Remark']=cleanCell(r[7])
 }
 const idx=rows.findIndex((r,i)=>i>end&&cleanCell(r?.[0])==='ประเภทคำขอ')
 if(idx>=0)for(const r of rows.slice(idx+1))if(r&&[0,1,4,7].some(j=>cleanCell(r[j])))requests.push([0,1,4,7].map(j=>cleanCell(r[j])))
 return {code,courses,contacts,requests,count:cols.size,added,missing,reactivate}
}
function installTraining(pack){
 const {code,courses,contacts,requests}=pack
 const roster=state.centers.find(c=>c.code===code).positions
 const changes=[]
 for(const p of pack.missing){
  const existing=roster.find(x=>x.id===p.id)
  const replacement=pack.added.find(a=>a.rename===p.id)
  if(replacement){
   changes.push(p.title+' → '+replacement.title)
   existing.title=replacement.title
   for(const c of courses){c.positions[p.id]=c.positions[replacement.id];delete c.positions[replacement.id]}
  }else{existing.active=false;changes.push('Inactive: '+p.title)}
 }
 for(const p of pack.added)if(!p.rename){roster.push({id:p.id,title:p.title,active:true});changes.push('Added: '+p.title)}
 for(const p of pack.reactivate){roster.find(x=>x.id===p.id).active=true;changes.push('Reactivated: '+p.title)}
 pack.summary=changes.join(' · ')
 state.courses=state.courses.filter(c=>c.cc!==code).concat(courses)
 state.contacts[code]=contacts
 ;(state.imports??={})[code]={requests,at:new Date().toISOString()}
 state.stages[code]='Draft'
}
function conflicts(list){return list.filter(c=>c.recurrence==='Periodic'?!(Number.isInteger(c.interval)&&c.interval>0):(c.recurrence==='Event-based'&&!cleanCell(c.remark)))}
function reviewNotes(list,requests){
 const issues=conflicts(list)
 return issues.length||requests.length?`<details class="panel" style="margin:12px 0;padding:14px"><summary style="cursor:pointer">Import review · ${issues.length} course checks · ${requests.length} position requests</summary>
 ${issues.map(c=>`<p>Row ${esc(c.sourceRow)} · ${esc(c.name)} — ${esc(c.recurrence)} / ${c.interval?esc(c.interval)+' months':c.recurrence==='Periodic'?'Missing interval':'Missing event trigger'}</p>`).join('')}
 ${requests.length?'<p>For TMC review only. Requests below are not applied automatically.</p>'+requests.map(r=>`<p>${r.filter(Boolean).map(esc).join(' · ')}</p>`).join(''):''}</details>`:''
}
const beforeImportPage=coursesPage
coursesPage=function(){
 let html=beforeImportPage()
 if(mayImport(cc))html=html.replace('<span class="searchresult">',button('Import Excel','import-xlsx')+'<span class="searchresult">')
 const notes=reviewNotes(state.courses.filter(c=>c.cc===cc),state.imports?.[cc]?.requests||[])
 return html.replace('<div class="panel"><div class="toolbar">',()=>notes+'<div class="panel"><div class="toolbar">')
}
function mayImport(code){
 return user?.role==='Super Admin'||(user?.role==='Department Admin'&&cc===code&&state.stages[code]==='Draft'&&can('Edit draft'))
}
let staging=null
document.addEventListener('click',e=>{
 const action=e.target.closest('[data-action]')?.dataset.action
 if(!user||!mayImport(cc))return
 if(action==='import-xlsx'){
  staging=null
  modal('<h2>Import Excel</h2><p>Select a completed Training Need workbook. The template sheet determines the Cost Center.</p><input id="training-file" type="file" accept=".xlsx"><div id="training-check" style="max-height:42vh;overflow:auto" role="status"></div>',button('Import draft','commit-import','primary','disabled'))
  const input=$('#training-file'),out=$('#training-check'),commit=$('[data-action="commit-import"]')
  input.onchange=async()=>{
   staging=null;commit.disabled=true
   const file=input.files[0];if(!file)return
   out.textContent='Checking workbook…'
   try{
    const pack=await readTemplate(file)
    if(input.files[0]!==file||!input.isConnected)return
    const {code,courses,count,requests}=pack
    if(!can('Manage positions')&&(pack.added.length||pack.missing.length||pack.reactivate.length))throw Error('Position changes require Manage positions access.')
    if(state.stages[code]==='Submitted')throw Error('Reopen the submitted draft for CC '+code+' first.')
    const old=state.courses.filter(c=>c.cc===code).length
    out.innerHTML=`<h3>${esc(code)} · ${esc(state.centers.find(c=>c.code===code).name)}</h3><p>${courses.length} courses · ${count} positions · ${courses.reduce((n,c)=>n+Object.values(c.positions).filter(x=>x==='Required').length,0)} Required</p>${positionReview(pack)}${reviewNotes(courses,requests)}<p>Replaces ${old} courses, contacts and requests for CC ${esc(code)} only.</p>`
    staging=pack;commit.disabled=false
    out.onchange=()=>{
     const ids=new Set()
     commit.disabled=false
     out.querySelectorAll('[data-rename]').forEach(el=>{
      pack.added[+el.dataset.rename].rename=el.value
      if(el.value&&ids.has(el.value))commit.disabled=true
      ids.add(el.value)
     })
     out.querySelectorAll('[data-missing]').forEach(el=>el.hidden=ids.has(el.dataset.missing))
     out.querySelector('#mapping-error').hidden=!commit.disabled
    }
   }catch(err){if(input.files[0]===file)out.textContent=err.message}
  }
 }
 if(action==='commit-import'&&staging&&mayImport(staging.code)&&state.stages[staging.code]!=='Submitted'){
  const prev=state
  try{
   state=structuredClone(prev);installTraining(staging)
   validateContacts(staging.contacts)
  }catch{state=prev;$('#training-check').textContent='Use @airasia.com addresses for the three contacts.';return}
  cc=staging.code;query='';log('Imported Excel draft',cc+' · '+staging.summary);staging=null;$('#modal').close();render();toast('Saving CC '+cc+'…')
 }
})
function positionReview({added,missing,reactivate}){
 if(!added.length&&!missing.length&&!reactivate.length)return '<p>All Position Titles match.</p>'
 return `<section style="padding:12px;background:#f3f6fa;border-radius:8px"><b>Position changes</b>
 ${added.map((p,i)=>`<label style="display:block;margin:8px 0">${esc(p.title)}
 <select data-rename="${i}" style="width:100%"><option value="">Add as new position</option>
 ${missing.map(m=>`<option value="${esc(m.id)}">Rename from · ${esc(m.title)}</option>`).join('')}</select></label>`).join('')}
 ${reactivate.map(p=>'<div>Reactivate · '+esc(p.title)+'</div>').join('')}
 ${missing.map(p=>`<div data-missing="${esc(p.id)}" style="color:#92400e">Set inactive · ${esc(p.title)}</div>`).join('')}
 <div hidden id="mapping-error" style="color:#b00">Choose each previous title only once.</div>
 </section>`
}
