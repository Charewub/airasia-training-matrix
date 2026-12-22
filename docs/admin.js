function centersPage(){
 if(user.role!=='Super Admin')return ''
 return '<div class="head"><div><h1>Cost Centers</h1><p>'+state.centers.length+' departments · Names can be edited in Draft.</p></div><button id="new-center" class="primary">+ Add Cost Center</button></div><div class="panel"><input id="center-search" placeholder="Search code or department..." style="max-width:420px;margin-bottom:18px"><div class="tablewrap"><table><thead><tr><th>Code</th><th>Department</th><th>Active positions</th><th>Status</th><th>Actions</th></tr></thead><tbody id="center-list">'+state.centers.map(c=>'<tr><td>'+esc(c.code)+'</td><td>'+esc(c.name)+'</td><td>'+c.positions.filter(p=>p.active).length+'</td><td>'+badge(records[c.code].stage)+'</td><td><button class="mini" data-roster="'+esc(c.code)+'">Positions</button> <button class="mini" data-rename-center="'+esc(c.code)+'" '+(records[c.code].stage==='Draft'?'':'disabled')+'>Edit</button></td></tr>').join('')+'</tbody></table></div></div>'
}
async function adminCommit(op,code,payload){
 const dialog=$('#modal')
 dialog.inert=true
 busy++
 try{
  await queue
  if(fault)return
  await api({op,code,payload,version:settingsVersion})
  dialog.close()
  location.replace(location.pathname+'?admin='+(op==='center'?'centers':'users'))
 }catch(err){
  dialog.inert=false
  $('#admin-error').textContent=message(err)
 }finally{busy--}
}
function centerEditor(c){
 modal('<h2>'+(c?'Edit':'Add')+' Cost Center</h2><form id="center-form" class="admin-form"><label>Cost Center code<input id="cen-code" required maxlength="6" inputmode="numeric" value="'+esc(c?.code||'')+'" '+(c?'readonly':'')+'></label><small>Use 3–6 digits. The code cannot change after creation.</small><label>Department name<input required maxlength="120" id="cen-name" value="'+esc(c?.name||'')+'"></label>'+(c?'':'<label>Position Titles (optional)<textarea id="cen-titles" placeholder="One title per line"></textarea></label>')+'<p id="admin-error" role="alert"></p></form>','<button class="primary" type="submit" form="center-form">Save Cost Center</button>')
 $('#center-form').onsubmit=async e=>{
  e.preventDefault()
  const code=$('#cen-code').value.trim(),name=$('#cen-name').value.trim()
  const titles=($('#cen-titles')?.value||'').split('\n').map(cleanCell).filter(Boolean)
  let error=''
  if(!/^\d{3,6}$/.test(code)||!name)error='Enter a valid code and name.'
  else if(!c&&records[code])error='This code already exists.'
  else if(new Set(titles.map(x=>x.toLowerCase())).size!==titles.length)error='Remove duplicate position titles.'
  $('#admin-error').textContent=error
  if(!error&&await askUser(code+' · '+name,c?'Rename Cost Center?':'Create Cost Center?','Save'))adminCommit('center',code,{name,create:!c,titles,version:records[code]?.version})
 }
}
const accessHeader=['Email','Role','Cost Centers','Status']
const normalRoles=['Department Admin','Reviewer','Viewer']
function planUsers(rows){
 const changes=[],errors=[],seen=new Set()
 let unchanged=0
 const cells=r=>Array.from({length:4},(_,i)=>cleanCell(r?.[i]))
 if(cells(rows[0]).join('|')!==accessHeader.join('|'))throw Error('Use the Users template with the original column headings.')
 rows.forEach((row,i)=>{
  if(!i||!row.some(cleanCell))return
  const [raw,role,ids,status]=cells(row),email=raw.toLowerCase(),old=state.users.find(u=>u.email===email)
  const centers=[...new Set(ids.split(/[,;]/).map(cleanCell))]
  const fail=msg=>errors.push('Row '+(i+1)+' · '+msg)
  if(row.slice(4).some(cleanCell))return fail('Unexpected columns.')
  if(!validContactEmail(email))return fail('Use an @airasia.com email.')
  if(seen.has(email))return fail('Duplicate email '+email)
  seen.add(email)
  if(email===user.email||old?.role==='Super Admin'||role==='Super Admin')return fail('Manage Super Admins individually.')
  if(!normalRoles.includes(role)||!['Active','Inactive'].includes(status))return fail('Check role and status.')
  if(!centers.every(id=>state.centers.some(c=>c.code===id)))return fail('Missing or unknown Cost Center: '+ids)
  const next={email,role,active:status==='Active',centers,permissions:old?.role===role?old.permissions:roleDefaults(role)}
  if(old&&old.role===role&&old.active===next.active&&[...old.centers].sort().join() === [...centers].sort().join()){unchanged++;return}
  changes.push({old,next})
 })
 if(changes.length>400)errors.push('Import up to 400 changes at a time.')
 return {changes,errors,unchanged}
}
function accessImport(){
 modal('<div class="access-import"><h2>Import users</h2><p>Match by email. Each row replaces the assigned Cost Centers. Accounts omitted from the file stay unchanged.</p><p>Use commas for multiple codes. Changing a role applies its default permissions. Super Admins are managed individually.</p><button id="blank-users">Download template</button><input id="access-file" type="file" accept=".xlsx"><div id="access-preview" aria-live="polite"></div><p id="admin-error" role="alert"></p></div>','<button class="primary" id="apply-access" disabled>Apply changes</button>')
 const input=$('#access-file'),out=$('#access-preview'),apply=$('#apply-access')
 input.onchange=async()=>{
  const file=input.files[0]
  apply.disabled=true;apply.onclick=null;out.textContent='';$('#admin-error').textContent=''
  if(!file)return
  try{
   const rows=await readTemplate(file,true)
   if(file!==input.files[0]||!input.isConnected)return
   const {changes,errors,unchanged}=planUsers(rows)
   const added=changes.filter(x=>!x.old).length
   const summary=u=>u?esc([u.role,u.centers.join(', '),u.active?'Active':'Inactive'].join(' · ')):'New user'
   out.innerHTML='<strong>'+added+' new · '+(changes.length-added)+' updates · '+unchanged+' unchanged · '+errors.length+' errors</strong>'+errors.map(t=>'<p class="access-error">'+esc(t)+'</p>').join('')+(changes.length?'<div class="tablewrap"><table><thead><tr><th>Email</th><th>Current</th><th>New access</th></tr></thead><tbody>'+changes.map(({old,next})=>'<tr><td>'+esc(next.email)+'</td><td>'+summary(old)+'</td><td>'+summary(next)+'</td></tr>').join('')+'</tbody></table></div>':'')
   apply.disabled=!!errors.length||!changes.length
   apply.onclick=async()=>{
    if(await askUser(added+' new accounts and '+(changes.length-added)+' updates. Existing assignments for these emails will be replaced.','Apply user access?','Apply changes'))adminCommit('bulk','system',changes.map(x=>x.next))
   }
  }catch(err){if(file===input.files[0])out.textContent=message(err)}
 }
}
document.addEventListener('input',e=>{
 if(e.target.id==='center-search')for(const row of $('#center-list').rows)row.hidden=!row.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())
})
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b||user?.role!=='Super Admin')return
 if(b.id==='new-center')centerEditor()
 if(b.dataset.renameCenter)centerEditor(state.centers.find(c=>c.code===b.dataset.renameCenter))
 if(b.dataset.roster){cc=b.dataset.roster;page='positions';render()}
 if(b.id==='users-import')accessImport()
 if(b.id==='blank-users'||b.id==='users-export')downloadAccess(b.id==='users-export').catch(err=>showNotice(message(err)))
})

async function downloadAccess(existing){
 const zip=new JSZip()
 const rows=[accessHeader]
 if(existing)for(const u of state.users)if(u.role!=='Super Admin')rows.push([u.email,u.role,u.centers.join(', '),u.active?'Active':'Inactive'])
 const tabs=[['Users',rows,[42,29,42,18]],['Cost Centers',[['Code','Department'],...state.centers.map(c=>[c.code,c.name])],[18,64]],['Guide',[
 ['Column','How to fill in Users'],['Email','One @airasia.com account per row. Email identifies the account.'],
 ['Role','Department Admin, Reviewer or Viewer. New roles use default permissions.'],
 ['Cost Centers','Use codes from the Cost Centers tab. Separate multiple codes with commas.'],
 ['Status','Active or Inactive. Omitted users stay unchanged.'],
 ['Updates','Each row replaces all assigned codes. Keep the same role to retain custom permissions.'],
 ['Super Admin','Manage separately in Users & Access.']],[24,96]]]
 const ns='http://schemas.openxmlformats.org/',main=ns+'spreadsheetml/2006/main',rel=ns+'officeDocument/2006/relationships'
 const relationships=entries=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+entries.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>'
 zip.file('_rels/.rels',relationships([['officeDocument','xl/workbook.xml']]))
 zip.file('xl/_rels/workbook.xml.rels',relationships([...tabs.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]))
 zip.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook','sheet.main'],['styles','styles'],...tabs.map((_,i)=>['worksheets/sheet'+(i+1),'worksheet'])].map(([file,type])=>'<Override PartName="/xl/'+file+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>').join('')+'</Types>')
 zip.file('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+tabs.map(([name],i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>')
 zip.file('xl/styles.xml','<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF233044"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment wrapText="1"/></xf><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
 tabs.forEach(([name,data,widths],i)=>{
 const dropdowns=i?'':'<dataValidations count="2"><dataValidation type="list" showErrorMessage="1" sqref="B2:B20000"><formula1>"Department Admin,Reviewer,Viewer"</formula1></dataValidation><dataValidation type="list" showErrorMessage="1" sqref="D2:D20000"><formula1>"Active,Inactive"</formula1></dataValidation></dataValidations>'
 zip.file('xl/worksheets/sheet'+(i+1)+'.xml','<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+w+'" style="0" customWidth="1"/>').join('')+'</cols><sheetData>'+data.map((row,r)=>'<row r="'+(r+1)+'" '+(r?'':'ht="25" customHeight="1"')+'>'+row.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(r+1)+'" t="inlineStr" s="'+(r?0:1)+'"><is><t>'+esc(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData>'+dropdowns+'</worksheet>')
 })
 const a=document.createElement('a')
 a.href=URL.createObjectURL(await zip.generateAsync({type:'blob',compression:'DEFLATE'}))
 a.download=existing?'Training-Users.xlsx':'Training-Users-Template.xlsx'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

