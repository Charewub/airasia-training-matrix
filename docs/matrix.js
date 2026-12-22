let editingCenter=null
const canEditMatrix=()=>can('Edit draft')&&state.stages[cc]!=='Submitted'

state.basics ??= [];
state.basicRevision ??= 0;
let basicDraft=null,matrixQuery='',matrixPosition='';
const originalCoursesPage=coursesPage,originalRender=render,originalSaveCourse=saveCourse;
const centralCourses=()=>(records[cc]?.basics||state.basics).filter(c=>c.active).map(c=>({...c,central:true,category:'Company basic requirements',positions:Object.fromEntries(activePositions().map(p=>[p.id,'Required']))}));
const matrixCourses=()=>[...centralCourses(),...state.courses.filter(c=>c.cc===cc)];
const cycleLabel=c=>c.recurrence==='Periodic'?`${c.interval} Months`:c.recurrence;
function centralPanel(){const rows=centralCourses();return `<section class="panel central-panel"><div class="head"><div><h2>Company basic requirements ${badge('Managed by TMC')}</h2><p>Automatically Required for every active Position Title in every Cost Center. Departments do not need to enter these courses.</p></div>${user.role==='Super Admin'?button('Manage template','manage-basics'):''}</div>${rows.length?`<div class="tablewrap"><table><thead><tr><th>Course name</th><th>Phase</th><th>Duration</th><th>Recurrence</th><th>Assignment</th></tr></thead><tbody>${rows.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phase)}</td><td>${c.duration} ${esc(c.unit)}</td><td>${esc(cycleLabel(c))}</td><td>${badge('All positions · Required','green')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="help">TMC has not created an active template yet.</p>'}</section>`}
coursesPage=function(){let html=originalCoursesPage();html=html.replace('<div class="panel"><div class="toolbar">',`${centralPanel()}<div class="panel"><div class="toolbar">`);html=html.replace('<span class="searchresult">',`${button('Preview Matrix','preview-matrix')}<span class="searchresult">`);if(centralCourses().length&&state.stages[cc]!=='Submitted')html=html.replace('data-action="submit" disabled','data-action="submit"');return html;};
render=function(){if(!user||page!=='matrix'||editingCenter!==cc)editingCenter=null;originalRender();if(!user)return;const aside=$('aside');if(user.role==='Super Admin'){const nav=document.createElement('button');nav.type='button';nav.className=`nav ${page==='basics'?'active':''}`;nav.dataset.action='manage-basics';nav.innerHTML='<span class="navicon">▤</span><span class="navlabel">Company requirements</span>';aside.insertBefore(nav,aside.querySelector('.collapse'));}if(page==='basics')$('.main').innerHTML=`<div class="breadcrumb">Training Management Center / Administration</div>${basicsPage()}`;if(page==='matrix')$('.main').innerHTML=matrixPage();};
saveCourse=function(){captureDraft();if(draft?.category==='Company basic requirements'){toast('Company basic requirements must be managed in the central template.');return}originalSaveCourse();};
const originalEditorPage=editorPage;
editorPage=function(){return originalEditorPage().replace('<option value="Company basic requirements" >Company basic requirements</option>','').replace('<option value="Company basic requirements" selected>Company basic requirements</option>','');};
function basicsPage(){if(user.role!=='Super Admin')return '<div class="empty">Super Admin access required.</div>';return `<div class="head"><div><h1>Company basic requirements</h1><p>Central template · All Cost Centers · All active Position Titles</p></div>${button('+ Add requirement','add-basic','primary')}</div><div class="panel"><p class="help" style="margin-bottom:18px">Active requirements appear automatically in department lists and Matrix previews. Departments cannot edit or remove these entries. Locked matrices retain their original requirements until reopened.</p><div class="tablewrap"><table><thead><tr><th>Course name</th><th>Phase</th><th>Duration</th><th>Recurrence</th><th>Status</th><th>Actions</th></tr></thead><tbody>${state.basics.map(c=>`<tr><td class="wrap">${esc(c.name)}<br><small>Revision ${esc(c.revision)}</small></td><td>${esc(c.phase)}</td><td>${c.duration} ${esc(c.unit)}</td><td>${esc(cycleLabel(c))}</td><td>${badge(c.active?'Active':'Inactive',c.active?'green':'')}</td><td><div class="actions">${button('Edit','edit-basic','mini',`data-basic="${c.id}"`)}${button(c.active?'Deactivate':'Activate','toggle-basic',c.active?'mini danger':'mini',`data-basic="${c.id}"`)}</div></td></tr>`).join('')||'<tr><td colspan="6" class="empty">No central requirements yet. Add the courses confirmed by TMC.</td></tr>'}</tbody></table></div></div>${basicDraft?basicEditor():''}`}
function basicEditor(){const d=basicDraft;return `<section class="panel" id="basic-editor" style="margin-top:22px"><h2>${d.existing?'Edit requirement':'Add requirement'}</h2><p class="help" style="margin:8px 0 20px">Category: Company basic requirements · Assignment: All Cost Centers / All positions</p><form id="basic-form"><div id="basic-error" class="formerror"></div><div class="fields">${field('Course name *','basic-name',d.name,'text','full')}${selectField('Phase *','basic-phase',['Initial','Recurrent','Refresher','Conversion','OJT','Other'],d.phase)}${selectField('Recurrence *','basic-recurrence',['One-time','Periodic','Event-based'],d.recurrence)}${field('Duration *','basic-duration',d.duration,'number','third')}${selectField('Unit *','basic-unit',['Hours','Days','Sectors'],d.unit,'third')}${field('Interval (Months)','basic-interval',d.interval,'number','third')}${selectField('Delivery *','basic-delivery',['On-site','eLearning','CBT','Blended','Flight','Other'],d.delivery)}${selectField('Test *','basic-test',['Yes','No'],d.test)}<div class="field full"><label for="basic-remark">Conditions / Remark</label><textarea id="basic-remark">${esc(d.remark)}</textarea></div></div><label class="check" style="margin-top:12px"><input id="basic-active" type="checkbox" ${d.active?'checked':''}>Active — show in every department and require every position</label><div class="buttonrow" style="margin-top:18px">${button('Cancel','cancel-basic')}<button type="submit" class="primary">Save template</button></div></form></section>`}
function templateChanged(action,details){state.basicRevision++;log(action,`${details} · Central revision ${records[cc]?.revision??state.basicRevision} · All Cost Centers`)}
function saveBasic(){if(user?.role!=='Super Admin')return;const val=k=>$('#basic-'+k).value.trim();const d={...basicDraft,name:val('name'),phase:val('phase'),duration:Number(val('duration')),unit:val('unit'),recurrence:val('recurrence'),interval:val('interval'),delivery:val('delivery'),test:val('test'),remark:val('remark'),active:$('#basic-active').checked};let error='';if(!d.name)error='Enter a Course name.';else if(!(d.duration>0))error='Duration must be greater than 0.';else if(d.recurrence==='Periodic'&&(!Number.isInteger(Number(d.interval))||Number(d.interval)<=0))error='Interval must be a positive whole number of months.';else if(d.recurrence==='Event-based'&&!d.remark)error='Describe the Event-based trigger in Conditions / Remark.';else if(state.basics.some(c=>c.id!==d.id&&c.name.toLowerCase()===d.name.toLowerCase()&&c.phase===d.phase&&c.active&&d.active))error='An active requirement already exists for this Course name and Phase. Edit that entry instead.';if(error){$('#basic-error').textContent=error;return}d.interval=d.recurrence==='Periodic'?Number(d.interval):'';d.revision=(d.revision||0)+1;delete d.existing;const ix=state.basics.findIndex(c=>c.id===d.id);if(ix<0)state.basics.push(d);else state.basics[ix]=d;templateChanged('Central requirement saved',d.name);basicDraft=null;render();toast('Saving central requirements…')}
function signatureBlock(print=false){
 const c=state.contacts[cc]||{}
 return `<div class="signatures">${['Approved','Reviewed','Prepared'].map(r=>`<div>
 ${!print&&matrixWritable()?button('Edit','edit-contact','link',`style="float:right" data-role="${r}" aria-label="Edit ${r} contact"`):''}
 <strong>${r}</strong><div class="signature-line">${signMark(r)}</div>
 <span style="display:block;overflow-wrap:anywhere">${esc(c[r+'Name']||'Name required')}</span>
 <span style="display:block;overflow-wrap:anywhere">${esc(c[r+'Email']||'Email required')}</span></div>`).join('')}</div>`
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action="edit-contact"]')
 if(!b||page!=='matrix'||!matrixWritable())return
 const c=state.contacts[cc]||{}
 const roles=['Approved','Reviewed','Prepared']
 modal(`<h2>Review & approval contacts</h2><p class="help">${esc(cc+' · '+center().name)} · All names and emails are required.</p>
 <form id="contact-form" style="max-height:55vh;overflow:auto;padding:4px">
 ${roles.map(r=>`<div class="contact-pair">${field(r+' by · Full name','mx'+r+'Name',c[r+'Name'])}${field('Email','mx'+r+'Email',c[r+'Email'],'email')}</div>`).join('')}
 <p id="contact-error" role="alert" style="color:#b00"></p></form>`,
 '<button type="submit" form="contact-form" class="primary">Save contacts</button>')
 const form=$('#contact-form')
 for(const input of form.querySelectorAll('input'))input.required=true
 form.querySelector('#mx'+b.dataset.role+'Name').focus()
 form.onsubmit=ev=>{
  ev.preventDefault()
  if(page!=='matrix'||!matrixWritable())return
  const next={...c}
  for(const r of roles)for(const k of ['Name','Email']){
   const input=form.querySelector('#mx'+r+k),v=input.value.trim()
   if(!v||(k==='Email'&&!validContactEmail(v))){
    $('#contact-error').textContent='Check '+r+' · '+k
    input.focus();return
   }
   next[r+k]=v
  }
  const updated={...state,contacts:{...state.contacts,[cc]:next},audit:[{at:new Date().toISOString(),actor:user.email,action:'Contacts updated',cc,details:cc},...state.audit]}
  state=updated;persist("save")
  $('#modal').close()
  $('.matrix-screen .signatures').outerHTML=signatureBlock()
  $$('.matrix-print .signatures').forEach(node=>node.outerHTML=signatureBlock(true))
  toast('Saving contacts…')
 }
})

function matrixTable(courses,positions,print=false){const categories=['Company basic requirements','Mandatory by Function','Non-Mandatory','Pending'];const phases=['Initial','Recurrent','Refresher','Conversion','OJT','Other','Pending'];let body='';for(const category of categories)for(const phase of phases){const rows=courses.filter(c=>c.category===category&&c.phase===phase);if(!rows.length)continue;body+=`<tr class="matrix-group"><td colspan="${4+positions.length}">${esc(category.toUpperCase())} · ${esc(phase.toUpperCase())}${category==='Company basic requirements'?' <span class="matrix-lock">Managed by TMC</span>':''}</td></tr>`;body+=rows.map(c=>`<tr><td class="matrix-course">${matrixWritable(c)&&!print?button(esc(c.name),'matrix-edit','link',`data-id="${c.id}"`):esc(c.name)}${c.central?'<small class="managed-label">Central template · Read only</small>':''}</td><td>${esc(c.phase)}</td><td>${!print&&matrixWritable(c)?matrixNumber(c,'duration'):esc(c.duration)} ${esc(c.unit)}</td><td>${!print&&matrixWritable(c)?matrixNumber(c,'interval'):c.recurrence==='Periodic'?esc(c.interval)||'–':'–'}</td>${positions.map(p=>{const status=c.central?'Required':c.positions[p.id]||'Not required';if(!print&&matrixWritable(c))return matrixTick(c,p,status);return `<td class="matrix-cell" title="${esc(p.title+' · '+status)}">${status==='Required'?'<span class="matrix-check">✓</span>':status==='Pending'?'<span class="matrix-pending">?</span>':'<span class="matrix-dash">–</span>'}</td>`}).join('')}</tr>`).join('')}
return `<table class="matrix-table ${print?'print-table':''}"><thead><tr><th colspan="4">Course details</th>${positions.length?`<th colspan="${positions.length}">Position Title</th>`:''}</tr><tr><th>Course name</th><th>Phase</th><th>Duration</th><th>Interval<br>(Months)</th>${positions.map(p=>`<th>${esc(p.title)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${4+positions.length}" class="empty">No saved courses match this preview.</td></tr>`}</tbody></table>`}
function matrixPage(){const all=matrixCourses(),courses=all.filter(c=>c.name.toLowerCase().includes(matrixQuery.toLowerCase())),positions=activePositions().filter(p=>!matrixPosition||p.id===matrixPosition);const stage=flowLabel();const sheets=[]
 const count=Math.max(1,Math.ceil(positions.length/18)),size=Math.ceil(positions.length/count)
 for(let i=0;i<count;i++)sheets.push(positions.slice(i*size,(i+1)*size))
 return `<div class="matrix-screen">${context()}${button('‹ Back to course list','matrix-back','back')}<div class="head"><div><h1>${matrixWritable()?'Training Need Matrix':'Preview Training Need Matrix'}</h1><p>${esc(cc+' · '+center().name)} ${badge(stage,'amber')}</p></div><div class="buttonrow">${matrixWritable()?'<span id="matrix-save" role="status" class="help">Auto-save on · Draft</span>':''}${canEditMatrix()?button(matrixWritable()?'Done':'Edit Matrix','toggle-matrix','primary'):''}${button('Print / Save as PDF','print-matrix')}</div></div>${approvalPanel()}${signatureBlock()} ${matrixWritable()?'<p class="help">Tick Required or edit numbers directly. Enter months to set Periodic. Clear months to set One-time. Press Enter or leave the field to save.</p>':''}<div class="toolbar matrix-toolbar"><input id="matrix-search" placeholder="Search course..." value="${esc(matrixQuery)}"><select id="matrix-position" aria-label="Filter Position Title"><option value="">All positions</option>${activePositions().map(p=>`<option value="${p.id}" ${matrixPosition===p.id?'selected':''}>${esc(p.title)}</option>`).join('')}</select><span class="help">${courses.length} courses · ${positions.length} positions</span><button type="button" id="fit-matrix" aria-pressed="${fitMatrix}">${fitMatrix?"Actual size":"Fit to screen"}</button><span class="matrix-legend"><span class="matrix-check">✓</span> Required &nbsp; – Not required</span></div><div class="matrix-scroll ${fitMatrix?"fit-grid":""}" style="--fit-min:${490+positions.length*79}px">${matrixTable(courses,positions).replace("<thead>","<colgroup><col><col><col><col>"+"<col>".repeat(positions.length)+"</colgroup><thead>")}</div><div class="bottom"><p class="help">${matrixWritable()?'Click a course name to edit its details.':''} Company basic requirements are managed by TMC.</p><span class="help">${stage} · Central revision ${records[cc]?.revision??state.basicRevision}</span></div></div><div class="matrix-print">${sheets.map((ps,i)=>auditSheet(courses,ps,i,count,size,positions.length,stage)).join('')}</div>`}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;
 if(a==='toggle-matrix'&&page==='matrix'&&canEditMatrix()){
  const {scrollLeft,scrollTop}=$('.matrix-scroll')
  editingCenter=matrixWritable()?null:cc
  render()
  $('.matrix-scroll').scrollTo(scrollLeft,scrollTop)
 }
 else if(a==='preview-matrix'){editingCenter=null;matrixQuery='';matrixPosition='';page='matrix';render()}
 else if(a==='matrix-back'){page='courses';render()}
 else if(a==='print-matrix'){await queue;if(fault)return;await document.fonts.ready;window.print()}
 else if(a==='matrix-edit'){const c=state.courses.find(c=>c.id===b.dataset.id&&c.cc===cc);if(!c||!matrixWritable(c))return;draft=JSON.parse(JSON.stringify(c));draft.readonly=!can('Edit draft')||state.stages[cc]==='Submitted';draft.existing=true;activePositions().forEach(p=>draft.positions[p.id]=draft.positions[p.id]==='Required'?'Required':'Not required');page='editor';render()}
 else if(a==='manage-basics'&&user?.role==='Super Admin'){page='basics';basicDraft=null;render()}
 else if(a==='add-basic'&&user?.role==='Super Admin'){basicDraft={id:uid(),name:'',phase:'Initial',duration:'',unit:'Hours',delivery:'On-site',recurrence:'One-time',interval:'',test:'Yes',remark:'',active:true};render();$('#basic-editor').scrollIntoView({behavior:'smooth'})}
 else if(a==='edit-basic'&&user?.role==='Super Admin'){basicDraft={...state.basics.find(c=>c.id===b.dataset.basic),existing:true};render();$('#basic-editor').scrollIntoView({behavior:'smooth'})}
 else if(a==='cancel-basic'){basicDraft=null;render()}
 else if(a==='toggle-basic'&&user?.role==='Super Admin'){const c=state.basics.find(c=>c.id===b.dataset.basic);if(await askUser(`${c.active?'Deactivate':'Activate'} "${c.name}" for all Cost Centers?`)){c.active=!c.active;c.revision++;templateChanged('Central requirement status changed',`${c.name} · ${c.active?'Active':'Inactive'}`);render()}}
});
document.addEventListener('submit',e=>{if(e.target.id==='basic-form'){e.preventDefault();saveBasic()}});
document.addEventListener('input',e=>{if(e.target.id==='matrix-search'){const pos=e.target.selectionStart;matrixQuery=e.target.value;render();$('#matrix-search').focus();$('#matrix-search').setSelectionRange(pos,pos)}else if(e.target.id==='basic-interval'&&e.target.value!=='')$('#basic-recurrence').value='Periodic'});
document.addEventListener('change',async e=>{if(e.target.id==='cc-picker'&&page==='matrix'){matrixPosition='';matrixQuery='';render()}else if(e.target.id==='matrix-position'){matrixPosition=e.target.value;render()}else if(e.target.id==='basic-recurrence'&&e.target.value!=='Periodic')$('#basic-interval').value=''});
render();



function matrixWritable(course){
 return editingCenter===cc&&canEditMatrix()&&!course?.central
}
function matrixNumber(c,key){
 const months=key==='interval'
 const label=months?'Interval (Months)':'Duration'
 return `<input class="mx-number" type="number" data-mx="${key}" data-course="${esc(c.id)}" aria-label="${esc(c.name+' · '+label)}" min="${months?1:0}" step="${months?1:'any'}" value="${esc(c[key])}" placeholder="–"><small class="mx-cycle">${months?esc(c.recurrence):''}</small>`
}
function matrixTick(c,p,status){
 return `<td class="matrix-cell"><label class="mx-tick" title="${esc(p.title)}"><input type="checkbox" data-mx="position" data-course="${esc(c.id)}" data-mx-pos="${esc(p.id)}" aria-label="${esc(c.name+' · '+p.title)}" ${status==='Required'?'checked':''}>${status==='Pending'?'<small>?</small>':''}</label></td>`
}
document.addEventListener('keydown',e=>{
 if(e.target.matches('.mx-number')&&e.key==='Enter'){e.preventDefault();e.target.blur()}
})
document.addEventListener('change',async e=>{
 const el=e.target,key=el.dataset.mx
 if(!key||page!=='matrix')return
 const c=state.courses.find(x=>x.cc===cc&&x.id===el.dataset.course)
 if(!c||!matrixWritable(c))return
 const previous=structuredClone(c)
 let details
 if(key==='position'){
  const p=activePositions().find(x=>x.id===el.dataset.mxPos)
  if(!p)return
  c.positions[p.id]=el.checked?'Required':'Not required'
  details=p.title+' → '+c.positions[p.id]
 }else{
  const months=key==='interval',blank=el.value==='',num=el.valueAsNumber
  if(el.validity.badInput||(!(months&&blank)&&(!(num>0)||!Number.isFinite(num)||(months&&!Number.isInteger(num))))) {
   el.value=c[key]??''
   toast(months?'Enter positive whole months or clear the field.':'Duration must be greater than zero.')
   return
  }
  const value=blank?'':num
  if(value===c[key])return
  if(months)c.recurrence=blank?'One-time':'Periodic'
  c[key]=value
  details=key+' '+previous[key]+' → '+value+' · '+c.recurrence
 }
 state.audit.unshift({at:new Date().toISOString(),actor:user.email,action:'Matrix updated',cc,details:c.name+' · '+details})
 persist('save')
 if(key==='position')el.parentElement.querySelector('small')?.remove()
 if(key==='interval')el.nextElementSibling.textContent=c.recurrence
 $('#matrix-save').textContent='Auto-save on'
 const view=document.createElement('template')
 view.innerHTML=matrixPage()
 $('.matrix-print').replaceWith(view.content.querySelector('.matrix-print'))
})


let fitMatrix=true
document.addEventListener('click',e=>{
 if(e.target.id!=='fit-matrix')return
 fitMatrix=!fitMatrix
 const scroll=$('.matrix-scroll')
 scroll.classList.toggle('fit-grid',fitMatrix)
 scroll.scrollLeft=0
 e.target.textContent=fitMatrix?'Actual size':'Fit to screen'
 e.target.setAttribute('aria-pressed',String(fitMatrix))
})


function auditSheet(courses,ps,i,count,size,total,stage){
 const n=ps.length,cols=4+n,d=records[cc]
 const range=count>1?'Positions '+(i*size+1)+'–'+(i*size+n)+' of '+total:n+' positions'
 const filter=matrixQuery||matrixPosition?' · Filtered view':''
 const title='<tr class="audit-id"><th colspan="'+cols+'"><strong>Training Need Matrix 2027</strong> &nbsp; '+esc(cc+' · '+center().name)+'<span>'+esc(stage)+' · v'+esc(d.version)+' · TMC rev. '+esc(d.revision??state.basicRevision)+'</span></th></tr>'
 const meta='<tr class="audit-meta"><th colspan="'+cols+'">'+courses.length+' courses · '+range+filter+'<span>✓ Required &nbsp; / &nbsp; – Not required</span></th></tr>'
 const widths='<colgroup><col style="width:'+(n>0?(n>8?30:34):58)+'%"><col style="width:8%"><col style="width:7%"><col style="width:7%">'+'<col>'.repeat(n)+'</colgroup>'
 const table=matrixTable(courses,ps,true).replace(/<thead>.*?<tr><th>Course name/,'<thead><tr><th>Course name')
  .replace('<thead>',widths+'<thead>'+title+meta)
  .replace(/<th>([^<]*)<\/th>/g,(m,t)=>'<th><span>'+t+'</span></th>')
 return '<section class="print-page '+(n>8?'dense':'')+'">'+table+(i===count-1?signatureBlock(true):'')+'</section>'
}
window.addEventListener('beforeprint',()=>{
 const output=document.querySelector('.matrix-print')
 if(page!=='matrix'||!output)return
 const fresh=document.createElement('template')
 fresh.innerHTML=matrixPage()
 output.replaceWith(fresh.content.querySelector('.matrix-print'))
})
