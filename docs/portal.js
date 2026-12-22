document.addEventListener('click',e=>{
 if(e.target.closest('[data-action="portal"]'))showPortal(false)
})
async function showPortal(employee){
 const root=document.querySelector('#app')
 root.innerHTML='<header class="topbar"><div class="brand"><img class="logo" alt="AirAsia" src="assets/airasia-logo.png"><strong>Training Matrix 2027</strong></div><span class="phase">Employee Portal</span><div class="account">'+badge(employee?'Viewer':user.role,'red')+(employee?'':'<button id="workspace">Workspace</button>')+button('Sign out','logout','subtle')+'</div></header>'+
 '<main id="employee"><section id="finder"><h1>Find my training</h1><p>Choose a Cost Center or search for your position across all departments.</p><form class="panel"><label>Cost Center<select id="department"><option value="">All Cost Centers</option></select></label><label>Position Title<input type="search" id="titleSearch" placeholder="Search position..." autocomplete="off"></label><button class="primary" disabled>View training</button></form><div id="matches"></div></section><section id="trainingResult" class="panel" aria-live="polite">Loading approved courses…</section></main>'
 const pane=root.querySelector('#employee'),result=pane.querySelector('#trainingResult')
 if(!employee)root.querySelector('#workspace').onclick=()=>render()
 if(Date.now()<Date.parse('2027-01-01T00:00:00+07:00')){
  result.textContent='No training is effective yet. Approved courses will appear from 1 January 2027 (Thailand time).';return
 }
 let centers
 try{centers=await api({op:'portal'})}catch{result.textContent='Unable to load training. Refresh or contact Training Management Center.';return}
 const all=centers.flatMap(c=>c.positions.map(p=>({c,p})))
 if(!all.length){result.textContent='No approved training has been published yet.';return}
 const select=pane.querySelector('select'),search=pane.querySelector('input'),form=pane.querySelector('form'),matches=pane.querySelector('#matches')
 for(const c of centers)select.add(new Option(c.code+' · '+c.name,c.code))
 let selected,rows
 function filter(){
  selected=null
  rows=all.filter(({c,p})=>(!select.value||select.value===c.code)&&p.title.toLowerCase().includes(search.value.trim().toLowerCase()))
  form.querySelector('button').disabled=rows.length!==1
  result.textContent=rows.length?'Select a position to see required courses.':'No matching position. Try another title or Cost Center.'
  matches.replaceChildren()
  if(!select.value&&!search.value.trim())return
  for(const item of rows){
   const b=document.createElement('button')
   b.textContent=item.p.title+' — '+item.c.code+' · '+item.c.name
   b.onclick=()=>display(item)
   matches.append(b)
  }
 }
 select.onchange=()=>{search.value='';filter()}
 search.oninput=filter
 form.onsubmit=e=>{e.preventDefault();if(selected||rows.length===1)display(selected||rows[0])}
 function display(item){
  selected=item
  const {p,c}=item
  search.value=p.title;select.value=c.code;matches.replaceChildren();form.querySelector('button').disabled=false
  const courses=c.courses.filter(x=>x.required.includes(p.id))
  let html='<div class="head"><div><h2>'+esc(p.title)+' '+badge(['Completed','Revised'].includes(c.publication)?c.publication:'Approved','green')+'</h2>'+esc(c.code+' · '+c.name)+' · Effective 1 January 2027</div><button id="printCourses">Print</button></div><div class="counts">'
  for(const [n,label] of [[courses.length,'Required courses'],...['Initial','Recurrent'].map(k=>[courses.filter(x=>x.phase===k).length,k])])html+='<span><b>'+n+'</b> '+label+'</span>'
  html+='</div><div class="tablewrap"><table><thead><tr><th>Course name</th><th>Phase</th><th>Duration</th><th>Interval (Months)</th><th>Delivery</th></tr></thead><tbody>'
  for(const group of new Set(courses.map(x=>x.category))){
   html+='<tr><th colspan="5">'+esc(group)+'</th></tr>'
   for(const x of courses.filter(x=>x.category===group))html+='<tr>'+[x.name,x.phase,x.duration+' '+x.unit,x.interval||'–',x.delivery].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>'
  }
  result.innerHTML=html+'</tbody></table></div>'+(courses.length?'':'No courses required for this position.')
  result.querySelector('button').onclick=()=>window.print()
 }
 filter()
}
