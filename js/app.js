(function(){
'use strict';

const COLORS = { blue:'#3B6FE0', green:'#1FAE7A', purple:'#7C5CE0', orange:'#F0A93B', pink:'#E0518C', red:'#E14F4F', navy:'#0B1E3D' };

// ---------- helpers ----------
const fmtInt = n => Math.round(n).toLocaleString('es-CO');
const fmtPct = n => (n===null||n===undefined||isNaN(n)) ? '—' : (n*100).toFixed(1)+'%';
const fmtHrs = n => (n===null||n===undefined||isNaN(n)) ? '—' : n.toLocaleString('es-CO',{maximumFractionDigits:1})+' h';
const fmtSec = n => {
  if(n===null||n===undefined||isNaN(n)) return '—';
  const m = Math.floor(n/60), s = Math.round(n%60);
  return (m<10?'0':'')+m+':'+(s<10?'0':'')+s;
};
const fmtDate = s => { const [y,m,d]=s.split('-'); return d+'/'+m+'/'+y; };
const fmtDiff = n => {
  if(n===null||n===undefined||isNaN(n)) return '—';
  const sign = n>0 ? '+' : '';
  return sign + Math.round(n) + ' min';
};
function estadoBadge(estado){
  if(!estado) return '—';
  const map = {'A tiempo':'good','Antes de tiempo':'good','Retardo':'bad','Sin dato':'warn'};
  const cls = map[estado] || 'warn';
  return `<span class="badge ${cls}">${estado}</span>`;
}

function uniqueSorted(arr){ return Array.from(new Set(arr)).sort((a,b)=>a.localeCompare(b,'es')); }

let RAW = [];
let filtered = [];
let detailSort = {key:'fecha', dir:1};
let detailPage = 1;
let puntPage = 1;
let puntSort = {key:'fecha', dir:1};
const PAGE_SIZE = 25;
let detailSearch = '';

let fAlianza, fCoach, fDesde, fHasta, fAgente, minFecha, maxFecha;

// ---------- boot ----------
// La app ya no arranca sola con los datos de ejemplo: espera a que el usuario
// suba un archivo o pulse "usar datos de ejemplo" en la pantalla de bienvenida.

function showDashboard(){
  document.getElementById('landingScreen').style.display = 'none';
  document.getElementById('dashboardApp').style.display = '';
}

function landingShowStatus(html, type){
  document.getElementById('landingStatus').innerHTML = `<div class="upload-banner ${type}">${html}</div>`;
}

function processLandingFile(file){
  if(!file) return;
  if(typeof XLSX === 'undefined'){
    landingShowStatus('No se pudo cargar la librería de lectura de Excel (revisa tu conexión a internet) — intenta de nuevo en unos segundos.', 'error');
    return;
  }
  landingShowStatus(`Procesando <b>${file.name}</b>…`, 'info');
  const reader = new FileReader();
  reader.onerror = () => landingShowStatus('No se pudo leer el archivo. Intenta de nuevo.', 'error');
  reader.onload = (ev) => {
    try {
      const result = ExcelParser.parse(ev.target.result);
      RAW = result.records;
      showDashboard();
      init();
      if(result.warnings.length){
        showBanner(`Archivo <b>${file.name}</b> cargado (${RAW.length.toLocaleString('es-CO')} registros) con algunos avisos:<ul>${result.warnings.map(w=>`<li>${w}</li>`).join('')}</ul>`, 'warn');
      }
    } catch(err){
      landingShowStatus(`No se pudo procesar el archivo: ${err.message}`, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

document.getElementById('dropzoneBrowse').addEventListener('click', ()=> document.getElementById('landingFileInput').click());
document.getElementById('landingFileInput').addEventListener('change', e=> processLandingFile(e.target.files[0]));

const dz = document.getElementById('dropzone');
dz.addEventListener('click', ()=> document.getElementById('landingFileInput').click());
dz.addEventListener('dragover', e=>{ e.preventDefault(); dz.classList.add('drag-over'); });
dz.addEventListener('dragleave', ()=> dz.classList.remove('drag-over'));
dz.addEventListener('drop', e=>{
  e.preventDefault(); dz.classList.remove('drag-over');
  if(e.dataTransfer.files.length) processLandingFile(e.dataTransfer.files[0]);
});

const demoLink = document.getElementById('useDemoData');
if(typeof RECORDS !== 'undefined' && Array.isArray(RECORDS)){
  demoLink.addEventListener('click', ()=>{ RAW = RECORDS; showDashboard(); init(); });
} else {
  demoLink.style.display = 'none';
}

function init(){
  fAlianza = document.getElementById('fAlianza');
  fCoach = document.getElementById('fCoach');
  fDesde = document.getElementById('fDesde');
  fHasta = document.getElementById('fHasta');
  fAgente = document.getElementById('fAgente');

  const alianzas = uniqueSorted(RAW.map(r=>r.alianza));
  const coaches = uniqueSorted(RAW.map(r=>r.coach));
  alianzas.forEach(a=>{ const o=document.createElement('option'); o.value=a; o.textContent=a; fAlianza.appendChild(o); });
  coaches.forEach(c=>{ const o=document.createElement('option'); o.value=c; o.textContent=c; fCoach.appendChild(o); });

  const fechas = uniqueSorted(RAW.map(r=>r.fecha));
  minFecha = fechas[0]; maxFecha = fechas[fechas.length-1];
  fDesde.min = minFecha; fDesde.max = maxFecha; fDesde.value = minFecha;
  fHasta.min = minFecha; fHasta.max = maxFecha; fHasta.value = maxFecha;

  document.querySelectorAll('#tblDetalle thead th').forEach(th=>{
    th.addEventListener('click', ()=>{
      const k = th.dataset.k;
      if(detailSort.key===k) detailSort.dir *= -1; else { detailSort.key=k; detailSort.dir=1; }
      detailPage = 1;
      renderDetail();
    });
  });

  document.querySelectorAll('#tblPuntualidad thead th').forEach(th=>{
    th.addEventListener('click', ()=>{
      const k = th.dataset.k;
      if(puntSort.key===k) puntSort.dir *= -1; else { puntSort.key=k; puntSort.dir=1; }
      puntPage = 1;
      renderPuntualidadTable();
    });
  });

  document.getElementById('detSearch').addEventListener('input', e=>{
    detailSearch = e.target.value; detailPage = 1; renderDetail();
  });

  document.getElementById('btnExport').addEventListener('click', exportCSV);

  document.getElementById('btnUpload').addEventListener('click', ()=>{
    document.getElementById('fileUpload').click();
  });
  document.getElementById('fileUpload').addEventListener('change', handleFileUpload);

  document.getElementById('btnReset').addEventListener('click', ()=>{
    fAlianza.value=''; fCoach.value=''; fDesde.value=minFecha; fHasta.value=maxFecha; fAgente.value='';
    applyFilters();
  });

  [fAlianza,fCoach,fDesde,fHasta].forEach(el=>el.addEventListener('change', applyFilters));
  fAgente.addEventListener('input', ()=>{ clearTimeout(window.__t); window.__t = setTimeout(applyFilters, 250); });

  document.querySelectorAll('.nav a').forEach(a=>{
    a.addEventListener('click', e=>{
      e.preventDefault();
      document.querySelectorAll('.nav a').forEach(x=>x.classList.remove('active'));
      a.classList.add('active');
      const target = document.querySelector(a.getAttribute('href'));
      if(target) target.scrollIntoView({behavior:'smooth', block:'start'});
    });
  });

  window.addEventListener('resize', ()=>{ clearTimeout(window.__r); window.__r = setTimeout(render, 200); });

  applyFilters();
}

function showBanner(html, type){
  document.getElementById('uploadStatus').innerHTML =
    `<div class="upload-banner ${type}"><div>${html}</div><span class="close-x" id="bannerClose">✕</span></div>`;
  const closeBtn = document.getElementById('bannerClose');
  if(closeBtn) closeBtn.addEventListener('click', ()=>{ document.getElementById('uploadStatus').innerHTML=''; });
}

function handleFileUpload(e){
  const file = e.target.files[0];
  if(!file) return;
  if(typeof XLSX === 'undefined'){
    showBanner(`No se pudo cargar la librería de lectura de Excel (posiblemente por falta de conexión a internet o un bloqueo de red). Esta librería se carga una sola vez desde una CDN pública; si tu red la bloquea, avísale a quien mantiene este reporte para dejarla incluida directamente en el proyecto.`, 'error');
    e.target.value = '';
    return;
  }
  showBanner(`Procesando <b>${file.name}</b>… esto puede tardar unos segundos si el archivo es grande.`, 'info');

  const reader = new FileReader();
  reader.onerror = () => showBanner('No se pudo leer el archivo. Intenta de nuevo.', 'error');
  reader.onload = (ev) => {
    try {
      const result = ExcelParser.parse(ev.target.result);
      RAW = result.records;

      // re-inicializar filtros con los nuevos datos
      fAlianza.innerHTML = '<option value="">Todas</option>';
      fCoach.innerHTML = '<option value="">Todos</option>';
      const alianzas = uniqueSorted(RAW.map(r=>r.alianza));
      const coaches = uniqueSorted(RAW.map(r=>r.coach));
      alianzas.forEach(a=>{ const o=document.createElement('option'); o.value=a; o.textContent=a; fAlianza.appendChild(o); });
      coaches.forEach(c=>{ const o=document.createElement('option'); o.value=c; o.textContent=c; fCoach.appendChild(o); });
      const fechas = uniqueSorted(RAW.map(r=>r.fecha));
      minFecha = fechas[0]; maxFecha = fechas[fechas.length-1];
      fDesde.min = minFecha; fDesde.max = maxFecha; fDesde.value = minFecha;
      fHasta.min = minFecha; fHasta.max = maxFecha; fHasta.value = maxFecha;
      fAgente.value = '';

      let msg = `Archivo <b>${file.name}</b> cargado correctamente desde la hoja "${result.sheetUsed}": <b>${RAW.length.toLocaleString('es-CO')}</b> registros agente/día, del <b>${fmtDate(minFecha)}</b> al <b>${fmtDate(maxFecha)}</b>. El reporte de abajo ya se actualizó.`;
      let type = 'success';
      if(result.warnings.length){
        msg += `<ul>${result.warnings.map(w=>`<li>${w}</li>`).join('')}</ul>`;
        type = 'warn';
      }
      showBanner(msg, type);
      applyFilters();
    } catch(err){
      showBanner(`No se pudo procesar el archivo: ${err.message}`, 'error');
    }
    e.target.value = ''; // permite volver a subir el mismo archivo si hace falta
  };
  reader.readAsArrayBuffer(file);
}

function applyFilters(){
  const a = fAlianza.value, c = fCoach.value, d0 = fDesde.value, d1 = fHasta.value;
  const q = fAgente.value.trim().toLowerCase();
  filtered = RAW.filter(r=>{
    if(a && r.alianza!==a) return false;
    if(c && r.coach!==c) return false;
    if(d0 && r.fecha<d0) return false;
    if(d1 && r.fecha>d1) return false;
    if(q && !r.agente.toLowerCase().includes(q)) return false;
    return true;
  });
  detailPage = 1;
  puntPage = 1;
  render();
}

// ---------- aggregation ----------
function sum(arr, key){ return arr.reduce((s,r)=>s+(r[key]||0),0); }
function weightedAvg(arr, valKey, wKey){
  let ws=0, s=0;
  arr.forEach(r=>{ if(r[valKey]!=null && r[wKey]!=null){ s += r[valKey]*r[wKey]; ws += r[wKey]; } });
  return ws>0 ? s/ws : null;
}

function computeKPIs(rows){
  const llamGest = sum(rows,'llamGest'), llamCont = sum(rows,'llamCont');
  const msgGest = sum(rows,'msgGest'), msgCont = sum(rows,'msgCont');
  const totGest = sum(rows,'totGest'), totCont = sum(rows,'totCont');
  const horasConexion = sum(rows,'horasConexion'), horasProg = sum(rows,'horasProg');
  const contactRate = totGest>0 ? totCont/totGest : null;
  const adh = weightedAvg(rows,'pctAdh','horasProg');
  return {llamGest,llamCont,msgGest,msgCont,totGest,totCont,horasConexion,horasProg,contactRate,adh};
}

function renderKPIs(rows){
  const k = computeKPIs(rows);
  const nAgentes = new Set(rows.map(r=>r.agente)).size;
  const nDias = new Set(rows.map(r=>r.fecha)).size;
  const cards = [
    {icon:'📞', color:COLORS.blue, label:'Gestiones Totales', value:fmtInt(k.totGest), sub:`${fmtInt(k.llamGest)} llamadas + ${fmtInt(k.msgGest)} WhatsApp`},
    {icon:'☎️', color:COLORS.green, label:'Llamadas Gestionadas', value:fmtInt(k.llamGest), sub:`${fmtInt(k.llamCont)} contactadas`},
    {icon:'💬', color:COLORS.purple, label:'Mensajes WhatsApp', value:fmtInt(k.msgGest), sub:`${fmtInt(k.msgCont)} contactados`},
    {icon:'✅', color:COLORS.pink, label:'Contactabilidad Total', value:fmtPct(k.contactRate), sub:'Contactadas / Gestión total'},
    {icon:'🎯', color:COLORS.orange, label:'Adherencia', value:fmtPct(k.adh), sub:'Promedio ponderado por hrs. programadas'},
    {icon:'🕒', color:COLORS.navy, label:'Horas de Conexión', value:fmtHrs(k.horasConexion), sub:`vs ${fmtHrs(k.horasProg)} programadas · ${nAgentes} agentes / ${nDias} días`},
  ];
  document.getElementById('kpiRow').innerHTML = cards.map(c=>`
    <div class="kpi">
      <div class="icon" style="background:${c.color}">${c.icon}</div>
      <div class="label">${c.label}</div>
      <div class="value">${c.value}</div>
      <div class="sub">${c.sub}</div>
    </div>`).join('');
}

function renderPeriodLabel(rows){
  const ds = uniqueSorted(rows.map(r=>r.fecha));
  const label = ds.length ? `Período: <b>${fmtDate(ds[0])} — ${fmtDate(ds[ds.length-1])}</b> · ${ds.length} días con datos` : 'Sin datos para los filtros seleccionados';
  document.getElementById('periodLabel').innerHTML = label;
}

// ---------- charts ----------
function renderTrend(rows){
  const byDay = {};
  rows.forEach(r=>{
    if(!byDay[r.fecha]) byDay[r.fecha] = {totGest:0, totCont:0};
    byDay[r.fecha].totGest += r.totGest;
    byDay[r.fecha].totCont += r.totCont;
  });
  const days = uniqueSorted(Object.keys(byDay));
  const gestData = days.map(d=>byDay[d].totGest);
  const contPct = days.map(d=> byDay[d].totGest>0 ? (byDay[d].totCont/byDay[d].totGest*100) : 0);
  const labels = days.map(d=>d.slice(8,10)+'/'+d.slice(5,7));
  Charts.barLine(document.getElementById('chartTrend'), {
    labels, bars:gestData, line:contPct,
    barColor:COLORS.blue, lineColor:COLORS.pink,
    barLabel:'Gestión total', lineLabel:'Contactabilidad (%)', lineMax:100
  });
}

function renderChannel(rows){
  const llam = sum(rows,'llamGest'), msg = sum(rows,'msgGest');
  Charts.donut(document.getElementById('chartChannel'), {
    labels:['Llamadas','WhatsApp'], values:[llam,msg], colors:[COLORS.blue, COLORS.purple]
  });
}

function renderAdh(rows){
  const byDay = {};
  rows.forEach(r=>{
    if(!byDay[r.fecha]) byDay[r.fecha] = {s:0,w:0};
    if(r.pctAdh!=null){ byDay[r.fecha].s += r.pctAdh*(r.horasProg||1); byDay[r.fecha].w += (r.horasProg||1); }
  });
  const days = uniqueSorted(Object.keys(byDay));
  const data = days.map(d=> byDay[d].w>0 ? (byDay[d].s/byDay[d].w*100) : null);
  const labels = days.map(d=>d.slice(8,10)+'/'+d.slice(5,7));
  Charts.line(document.getElementById('chartAdh'), {labels, values:data, color:COLORS.orange, max:100});
}

function renderTopAgentes(rows){
  const byAgent = {};
  rows.forEach(r=>{
    if(r.agente==='Agente sin identificar') return; // no tiene sentido rankear un agente no identificado
    if(!byAgent[r.agente]) byAgent[r.agente] = 0;
    byAgent[r.agente] += r.totGest;
  });
  const top = Object.entries(byAgent).sort((a,b)=>b[1]-a[1]).slice(0,10);
  Charts.hbar(document.getElementById('chartTopAgentes'), {
    labels: top.map(t=>t[0]), values: top.map(t=>t[1]), color: COLORS.blue
  });

  const sinId = rows.filter(r=>r.agente==='Agente sin identificar');
  const note = document.getElementById('agenteSinIdNote');
  if(sinId.length>0){
    const gest = sum(sinId,'totGest');
    note.innerHTML = `⚠ Nota de calidad de datos: ${sinId.length} registro(s) agente-día (${fmtInt(gest)} gestiones) vienen con agente sin identificar en la fuente original (Genesys). Se excluyen de este ranking pero sí se cuentan en los KPIs y totales generales.`;
  } else {
    note.textContent = '';
  }
}

// ---------- Conexión y Puntualidad ----------
function renderPuntualidadKPIs(rows){
  const withDato = rows.filter(r=>r.estadoConexion && r.estadoConexion!=='Sin dato');
  const n = withDato.length || 1;
  const aTiempo = withDato.filter(r=>r.estadoConexion==='A tiempo').length;
  const antes = withDato.filter(r=>r.estadoConexion==='Antes de tiempo').length;
  const retardo = withDato.filter(r=>r.estadoConexion==='Retardo').length;
  const retardos = withDato.filter(r=>r.estadoConexion==='Retardo' && r.diffMin!=null);
  const retardoProm = retardos.length ? retardos.reduce((s,r)=>s+r.diffMin,0)/retardos.length : null;
  const horasConexion = sum(rows,'horasConexion'), horasProg = sum(rows,'horasProg');
  const cumplimiento = horasProg>0 ? horasConexion/horasProg : null;

  const cards = [
    {icon:'✅', color:COLORS.green, label:'% A Tiempo', value:fmtPct(aTiempo/n), sub:`${aTiempo} de ${n} registros con dato`},
    {icon:'🕓', color:COLORS.orange, label:'% Retardo', value:fmtPct(retardo/n), sub: retardoProm!=null ? `Retraso promedio: ${Math.round(retardoProm)} min` : 'Sin retrasos registrados'},
    {icon:'⏱️', color:COLORS.blue, label:'% Antes de Tiempo', value:fmtPct(antes/n), sub:`${antes} de ${n} registros con dato`},
    {icon:'❔', color:COLORS.muted||'#6B7690', label:'Sin Dato de Puntualidad', value:fmtInt(rows.length-withDato.length), sub:'Sin horario programado o inicio registrado'},
    {icon:'📶', color:COLORS.navy, label:'Cumplimiento Hrs. Conexión', value:fmtPct(cumplimiento), sub:`${fmtHrs(horasConexion)} de ${fmtHrs(horasProg)} programadas`},
  ];
  document.getElementById('kpiPuntualidad').innerHTML = cards.map(c=>`
    <div class="kpi">
      <div class="icon" style="background:${c.color}">${c.icon}</div>
      <div class="label">${c.label}</div>
      <div class="value">${c.value}</div>
      <div class="sub">${c.sub}</div>
    </div>`).join('');
}

function renderPuntualidadChart(rows){
  const withDato = rows.filter(r=>r.estadoConexion && r.estadoConexion!=='Sin dato');
  const counts = {'A tiempo':0,'Antes de tiempo':0,'Retardo':0};
  withDato.forEach(r=>{ counts[r.estadoConexion] = (counts[r.estadoConexion]||0)+1; });
  Charts.donut(document.getElementById('chartPuntualidad'), {
    labels:['A tiempo','Antes de tiempo','Retardo'],
    values:[counts['A tiempo'], counts['Antes de tiempo'], counts['Retardo']],
    colors:[COLORS.green, COLORS.blue, COLORS.red]
  });
}

function renderRetardosChart(rows){
  const byAgent = {};
  rows.forEach(r=>{
    if(r.agente==='Agente sin identificar') return;
    if(r.estadoConexion==='Retardo'){
      byAgent[r.agente] = (byAgent[r.agente]||0)+1;
    }
  });
  const top = Object.entries(byAgent).sort((a,b)=>b[1]-a[1]).slice(0,10);
  if(top.length===0){
    document.getElementById('chartRetardos').innerHTML = '<p style="color:var(--muted);font-size:12.5px;padding:20px 0;text-align:center;">No hay retardos registrados en el período/filtros seleccionados.</p>';
    return;
  }
  Charts.hbar(document.getElementById('chartRetardos'), {
    labels: top.map(t=>t[0]), values: top.map(t=>t[1]), color: COLORS.red
  });
}

function puntRows(){
  let rows = filtered.slice();
  const {key,dir} = puntSort;
  rows.sort((a,b)=>{
    let va=a[key], vb=b[key];
    if(typeof va==='string') return va.localeCompare(vb,'es')*dir;
    if(va==null) va=-Infinity; if(vb==null) vb=-Infinity;
    return (va-vb)*dir;
  });
  return rows;
}

function renderPuntualidadTable(){
  const rows = puntRows();
  const totalPages = Math.max(1, Math.ceil(rows.length/PAGE_SIZE));
  if(puntPage>totalPages) puntPage = totalPages;
  const start = (puntPage-1)*PAGE_SIZE;
  const pageRows = rows.slice(start, start+PAGE_SIZE);

  document.querySelector('#tblPuntualidad tbody').innerHTML = pageRows.map(r=>`
    <tr>
      <td>${fmtDate(r.fecha)}</td><td>${r.alianza}</td><td>${r.coach}</td><td>${r.agente}</td>
      <td>${r.horaProg||'—'}</td><td>${r.horaInicio||'—'}</td><td>${fmtDiff(r.diffMin)}</td>
      <td>${estadoBadge(r.estadoConexion)}</td>
      <td>${fmtHrs(r.horasConexion)}</td><td>${fmtHrs(r.horasProg)}</td><td>${fmtPct(r.pctConexion)}</td>
    </tr>`).join('') || `<tr><td colspan="11" style="color:var(--muted)">Sin resultados</td></tr>`;

  document.getElementById('pagerInfoPunt').textContent = rows.length ? `Mostrando ${start+1}–${Math.min(start+PAGE_SIZE,rows.length)} de ${rows.length.toLocaleString('es-CO')} registros` : 'Sin registros';
  const pagesDiv = document.getElementById('pagerPagesPunt');
  let html = `<button ${puntPage===1?'disabled':''} data-p="${puntPage-1}">‹</button>`;
  const windowSize = 5;
  let s = Math.max(1, puntPage-Math.floor(windowSize/2));
  let e = Math.min(totalPages, s+windowSize-1);
  s = Math.max(1, e-windowSize+1);
  if(s>1) html += `<button data-p="1">1</button>` + (s>2?'<span>…</span>':'');
  for(let p=s;p<=e;p++) html += `<button class="${p===puntPage?'active':''}" data-p="${p}">${p}</button>`;
  if(e<totalPages) html += (e<totalPages-1?'<span>…</span>':'') + `<button data-p="${totalPages}">${totalPages}</button>`;
  html += `<button ${puntPage===totalPages?'disabled':''} data-p="${puntPage+1}">›</button>`;
  pagesDiv.innerHTML = html;
  pagesDiv.querySelectorAll('button[data-p]').forEach(b=>{
    b.addEventListener('click', ()=>{ puntPage = parseInt(b.dataset.p); renderPuntualidadTable(); });
  });
}

// ---------- insights ----------
function renderInsights(rows){
  const list = document.getElementById('insightList');
  if(rows.length===0){ list.innerHTML = '<li>No hay datos para los filtros seleccionados.</li>'; return; }
  const byDay = {};
  rows.forEach(r=>{
    if(!byDay[r.fecha]) byDay[r.fecha] = {totGest:0,totCont:0};
    byDay[r.fecha].totGest += r.totGest; byDay[r.fecha].totCont += r.totCont;
  });
  let bestDay=null,bestRate=-1, worstDay=null, worstRate=2;
  Object.entries(byDay).forEach(([d,v])=>{
    if(v.totGest<5) return;
    const rate = v.totCont/v.totGest;
    if(rate>bestRate){bestRate=rate;bestDay=d;}
    if(rate<worstRate){worstRate=rate;worstDay=d;}
  });

  const byAlianza = {};
  rows.forEach(r=>{
    if(!byAlianza[r.alianza]) byAlianza[r.alianza]={totGest:0,totCont:0};
    byAlianza[r.alianza].totGest += r.totGest; byAlianza[r.alianza].totCont += r.totCont;
  });
  let topAlianza=null, topAlianzaVol=-1;
  Object.entries(byAlianza).forEach(([a,v])=>{ if(v.totGest>topAlianzaVol){topAlianzaVol=v.totGest; topAlianza=a;} });

  const k = computeKPIs(rows);
  const items = [];
  if(bestDay) items.push(`El <b>${fmtDate(bestDay)}</b> registró la mejor contactabilidad diaria (${fmtPct(bestRate)}).`);
  if(worstDay && worstDay!==bestDay) items.push(`El <b>${fmtDate(worstDay)}</b> registró la contactabilidad más baja (${fmtPct(worstRate)}).`);
  if(topAlianza) items.push(`<b>${topAlianza}</b> concentra el mayor volumen de gestión (${fmtInt(topAlianzaVol)} gestiones).`);
  items.push(`El canal de <b>WhatsApp</b> representa ${fmtPct(k.msgGest/(k.totGest||1))} del total de gestiones del período filtrado.`);
  items.push(`La adherencia promedio ponderada del período es de <b>${fmtPct(k.adh)}</b>.`);
  list.innerHTML = items.map(t=>`<li>${t}</li>`).join('');
}

// ---------- alianza / coach tables ----------
function renderGroupTable(rows, groupKey, tableId){
  const groups = {};
  rows.forEach(r=>{
    const key = r[groupKey];
    if(!groups[key]) groups[key] = {agentes:new Set(), llamGest:0, msgGest:0, totGest:0, totCont:0, adhS:0, adhW:0, horasConexion:0};
    const g = groups[key];
    g.agentes.add(r.agente);
    g.llamGest += r.llamGest; g.msgGest += r.msgGest; g.totGest += r.totGest; g.totCont += r.totCont;
    g.horasConexion += r.horasConexion;
    if(r.pctAdh!=null){ g.adhS += r.pctAdh*(r.horasProg||1); g.adhW += (r.horasProg||1); }
  });
  const entries = Object.entries(groups).sort((a,b)=>b[1].totGest-a[1].totGest);
  const tbody = document.querySelector('#'+tableId+' tbody');
  const tfoot = document.querySelector('#'+tableId+' tfoot');

  let totRow = {llamGest:0,msgGest:0,totGest:0,totCont:0,horasConexion:0,agentes:new Set(),adhS:0,adhW:0};
  entries.forEach(([k,g])=>{ totRow.llamGest+=g.llamGest; totRow.msgGest+=g.msgGest; totRow.totGest+=g.totGest; totRow.totCont+=g.totCont; totRow.horasConexion+=g.horasConexion; totRow.adhS+=g.adhS; totRow.adhW+=g.adhW; g.agentes.forEach(a=>totRow.agentes.add(a)); });

  if(tableId==='tblAlianza'){
    tbody.innerHTML = entries.map(([name,g])=>`
      <tr>
        <td><b>${name}</b></td><td>${g.agentes.size}</td>
        <td>${fmtInt(g.llamGest)}</td><td>${fmtInt(g.msgGest)}</td>
        <td>${fmtInt(g.totGest)}</td>
        <td>${contactBadge(g.totGest>0?g.totCont/g.totGest:null)}</td>
        <td>${fmtPct(g.adhW>0?g.adhS/g.adhW:null)}</td>
      </tr>`).join('') || `<tr><td colspan="7" style="color:var(--muted)">Sin datos</td></tr>`;
    tfoot.innerHTML = `<tr><td>Total</td><td>${totRow.agentes.size}</td><td>${fmtInt(totRow.llamGest)}</td><td>${fmtInt(totRow.msgGest)}</td><td>${fmtInt(totRow.totGest)}</td><td>${fmtPct(totRow.totGest>0?totRow.totCont/totRow.totGest:null)}</td><td>${fmtPct(totRow.adhW>0?totRow.adhS/totRow.adhW:null)}</td></tr>`;
  } else {
    tbody.innerHTML = entries.map(([name,g])=>`
      <tr>
        <td><b>${name}</b></td><td>${g.agentes.size}</td>
        <td>${fmtInt(g.totGest)}</td>
        <td>${contactBadge(g.totGest>0?g.totCont/g.totGest:null)}</td>
        <td>${fmtPct(g.adhW>0?g.adhS/g.adhW:null)}</td>
        <td>${fmtHrs(g.horasConexion)}</td>
      </tr>`).join('') || `<tr><td colspan="6" style="color:var(--muted)">Sin datos</td></tr>`;
    tfoot.innerHTML = `<tr><td>Total</td><td>${totRow.agentes.size}</td><td>${fmtInt(totRow.totGest)}</td><td>${fmtPct(totRow.totGest>0?totRow.totCont/totRow.totGest:null)}</td><td>${fmtPct(totRow.adhW>0?totRow.adhS/totRow.adhW:null)}</td><td>${fmtHrs(totRow.horasConexion)}</td></tr>`;
  }
}

function contactBadge(rate){
  if(rate==null) return '—';
  const pct = fmtPct(rate);
  const cls = rate>=0.6 ? 'good' : rate>=0.4 ? 'warn' : 'bad';
  return `<span class="badge ${cls}">${pct}</span>`;
}

// ---------- detail table ----------
function detailRows(){
  let rows = filtered.slice();
  if(detailSearch){
    const q = detailSearch.toLowerCase();
    rows = rows.filter(r=> r.agente.toLowerCase().includes(q) || r.alianza.toLowerCase().includes(q) || r.coach.toLowerCase().includes(q));
  }
  const {key,dir} = detailSort;
  rows.sort((a,b)=>{
    let va=a[key], vb=b[key];
    if(typeof va==='string') return va.localeCompare(vb,'es')*dir;
    if(va==null) va=-Infinity; if(vb==null) vb=-Infinity;
    return (va-vb)*dir;
  });
  return rows;
}

function renderDetail(){
  const rows = detailRows();
  document.getElementById('detalleCount').textContent = `(${rows.length.toLocaleString('es-CO')} registros agente-día)`;
  const totalPages = Math.max(1, Math.ceil(rows.length/PAGE_SIZE));
  if(detailPage>totalPages) detailPage = totalPages;
  const start = (detailPage-1)*PAGE_SIZE;
  const pageRows = rows.slice(start, start+PAGE_SIZE);

  const tbody = document.querySelector('#tblDetalle tbody');
  tbody.innerHTML = pageRows.map(r=>`
    <tr>
      <td>${fmtDate(r.fecha)}</td><td>${r.alianza}</td><td>${r.coach}</td><td>${r.agente}</td>
      <td>${fmtInt(r.llamGest)}</td><td>${fmtInt(r.llamCont)}</td>
      <td>${fmtPct(r.llamGest>0?r.llamCont/r.llamGest:null)}</td>
      <td>${fmtInt(r.msgGest)}</td><td>${fmtInt(r.msgCont)}</td>
      <td>${fmtInt(r.totGest)}</td>
      <td>${contactBadge(r.totGest>0?r.totCont/r.totGest:null)}</td>
      <td>${fmtHrs(r.horasConexion)}</td><td>${fmtPct(r.pctConexion)}</td>
      <td>${fmtPct(r.pctAdh)}</td><td>${fmtSec(r.tmo)}</td><td>${fmtSec(r.acw)}</td>
      <td>${r.horaInicio||'—'}</td><td>${fmtDiff(r.diffMin)}</td><td>${estadoBadge(r.estadoConexion)}</td>
    </tr>`).join('') || `<tr><td colspan="19" style="color:var(--muted)">Sin resultados</td></tr>`;

  document.getElementById('pagerInfo').textContent = rows.length ? `Mostrando ${start+1}–${Math.min(start+PAGE_SIZE,rows.length)} de ${rows.length.toLocaleString('es-CO')} registros` : 'Sin registros';

  const pagesDiv = document.getElementById('pagerPages');
  let html = `<button ${detailPage===1?'disabled':''} data-p="${detailPage-1}">‹</button>`;
  const windowSize = 5;
  let s = Math.max(1, detailPage-Math.floor(windowSize/2));
  let e = Math.min(totalPages, s+windowSize-1);
  s = Math.max(1, e-windowSize+1);
  if(s>1) html += `<button data-p="1">1</button>` + (s>2?'<span>…</span>':'');
  for(let p=s;p<=e;p++) html += `<button class="${p===detailPage?'active':''}" data-p="${p}">${p}</button>`;
  if(e<totalPages) html += (e<totalPages-1?'<span>…</span>':'') + `<button data-p="${totalPages}">${totalPages}</button>`;
  html += `<button ${detailPage===totalPages?'disabled':''} data-p="${detailPage+1}">›</button>`;
  pagesDiv.innerHTML = html;
  pagesDiv.querySelectorAll('button[data-p]').forEach(b=>{
    b.addEventListener('click', ()=>{ detailPage = parseInt(b.dataset.p); renderDetail(); window.scrollTo({top:document.getElementById('detalle').offsetTop-10, behavior:'smooth'}); });
  });
}

// ---------- CSV export ----------
function exportCSV(){
  const rows = detailRows();
  const headers = ['Fecha','Alianza','Coach','Agente','Llamadas Gestion','Llamadas Contactadas','% Contacto Llamadas','Mensajes Gestion','Mensajes Contactados','Gestion Total','Contactada Total','% Contactabilidad','Horas Conexion','% Conexion','% Adherencia','TMO (seg)','ACW (seg)','Hora Programada','Hora Inicio Real','Diferencia (min)','Estado Conexion'];
  const lines = [headers.join(',')];
  rows.forEach(r=>{
    lines.push([
      r.fecha, r.alianza, r.coach, '"'+r.agente+'"', r.llamGest, r.llamCont,
      r.llamGest>0?(r.llamCont/r.llamGest*100).toFixed(1):'', r.msgGest, r.msgCont,
      r.totGest, r.totCont, r.totGest>0?(r.totCont/r.totGest*100).toFixed(1):'',
      r.horasConexion, r.pctConexion!=null?(r.pctConexion*100).toFixed(1):'',
      r.pctAdh!=null?(r.pctAdh*100).toFixed(1):'', r.tmo||'', r.acw||'',
      r.horaProg||'', r.horaInicio||'', r.diffMin!=null?r.diffMin:'', r.estadoConexion||''
    ].join(','));
  });
  const blob = new Blob([lines.join('\n')], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'detalle_gestiones_filtrado.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ---------- master render ----------
function render(){
  renderPeriodLabel(filtered);
  renderKPIs(filtered);
  renderTrend(filtered);
  renderChannel(filtered);
  renderAdh(filtered);
  renderInsights(filtered);
  renderGroupTable(filtered, 'alianza', 'tblAlianza');
  renderGroupTable(filtered, 'coach', 'tblCoach');
  renderTopAgentes(filtered);
  renderPuntualidadKPIs(filtered);
  renderPuntualidadChart(filtered);
  renderRetardosChart(filtered);
  renderPuntualidadTable();
  renderDetail();

  // Expose current state for the assistant module (js/assistant.js)
  window.Dashboard = {
    getFiltered: () => filtered,
    getRaw: () => RAW,
    getMeta: () => ({
      alianzas: uniqueSorted(RAW.map(r=>r.alianza)),
      coaches: uniqueSorted(RAW.map(r=>r.coach)),
      agentes: uniqueSorted(RAW.map(r=>r.agente)),
      filtroActivo: {
        alianza: fAlianza.value || null, coach: fCoach.value || null,
        desde: fDesde.value, hasta: fHasta.value, agenteBusqueda: fAgente.value || null
      }
    }),
    computeKPIs, sum, weightedAvg, fmtInt, fmtPct, fmtHrs, fmtDate, uniqueSorted
  };
  if(window.Assistant && window.Assistant.onDataUpdate) window.Assistant.onDataUpdate();
}

})();
