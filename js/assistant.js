/* assistant.js
 * Asistente de datos basado en reglas (NO es un modelo de lenguaje conectado a
 * internet). Interpreta preguntas en español sobre el dataset ya cargado en el
 * navegador, calcula respuestas a partir de app.js (vía window.Dashboard), y
 * genera alertas + recomendaciones basadas en umbrales configurables.
 */
const Assistant = (function(){

  const THRESHOLDS = {
    contactabilidadMedia: 0.45, contactabilidadAlta: 0.30,
    adherenciaMedia: 0.70, adherenciaAlta: 0.50,
    retardoMedia: 0.20, retardoAlta: 0.35,
    cumplimientoMedia: 0.85, cumplimientoAlta: 0.70,
  };

  function norm(s){
    return (s||'').toString().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g,'') // quita tildes
      .trim();
  }

  function sum(arr,key){ return arr.reduce((s,r)=>s+(r[key]||0),0); }

  function groupBy(rows, key){
    const g = {};
    rows.forEach(r=>{
      const k = r[key];
      if(!g[k]) g[k] = [];
      g[k].push(r);
    });
    return g;
  }

  function kpis(rows){
    const llamGest=sum(rows,'llamGest'), llamCont=sum(rows,'llamCont');
    const msgGest=sum(rows,'msgGest'), msgCont=sum(rows,'msgCont');
    const totGest=sum(rows,'totGest'), totCont=sum(rows,'totCont');
    const horasConexion=sum(rows,'horasConexion'), horasProg=sum(rows,'horasProg');
    let adhS=0, adhW=0;
    rows.forEach(r=>{ if(r.pctAdh!=null){ adhS+=r.pctAdh*(r.horasProg||1); adhW+=(r.horasProg||1); } });
    const withDato = rows.filter(r=>r.estadoConexion && r.estadoConexion!=='Sin dato');
    const retardos = withDato.filter(r=>r.estadoConexion==='Retardo');
    return {
      llamGest, llamCont, msgGest, msgCont, totGest, totCont,
      contactabilidad: totGest>0 ? totCont/totGest : null,
      horasConexion, horasProg,
      cumplimiento: horasProg>0 ? horasConexion/horasProg : null,
      adherencia: adhW>0 ? adhS/adhW : null,
      pctRetardo: withDato.length>0 ? retardos.length/withDato.length : null,
      nRetardos: retardos.length, nConDato: withDato.length,
      nAgentes: new Set(rows.map(r=>r.agente)).size,
    };
  }

  function fmtPct(n){ return (n==null||isNaN(n)) ? 'sin datos suficientes' : (n*100).toFixed(1)+'%'; }
  function fmtInt(n){ return Math.round(n).toLocaleString('es-CO'); }
  function fmtHrs(n){ return (n==null||isNaN(n)) ? '—' : n.toLocaleString('es-CO',{maximumFractionDigits:1})+' h'; }

  // ---------------- entity matching ----------------
  const GENERIC_WORDS = new Set(['alianza','alianzas','equipo','equipos','coach','coaches','agente','agentes','sin']);

  function findEntity(qNorm, list){
    // exact/substring match against a list of names (normalized), longest match wins
    let best = null, bestLen = 0;
    list.forEach(name=>{
      const n = norm(name);
      if(n.length>=3 && qNorm.includes(n) && n.length>bestLen){ best = name; bestLen = n.length; }
    });
    if(best) return best;
    // try word-level partial match against agent names (first/last name mention),
    // ignoring generic connector words so "cuál alianza..." doesn't match "Sin Alianza"
    const words = qNorm.split(/\s+/).filter(w=>w.length>=4 && !GENERIC_WORDS.has(w));
    for(const name of list){
      const n = norm(name);
      if(GENERIC_WORDS.has(n)) continue;
      if(words.some(w=>n.includes(w))) return name;
    }
    return null;
  }

  // ---------------- alert engine ----------------
  function buildAlerts(rows, meta){
    const alerts = [];
    function pushAlert(scope, name, metric, value, sev, msg, rec){
      alerts.push({scope, name, metric, value, sev, msg, rec});
    }

    ['alianza','coach'].forEach(dim=>{
      const groups = groupBy(rows, dim);
      Object.entries(groups).forEach(([name, grp])=>{
        if(grp.length<3) return; // evita ruido con muestras muy chicas
        const k = kpis(grp);
        const label = dim==='alianza' ? 'Alianza' : 'Coach/Equipo';

        if(k.contactabilidad!=null && k.contactabilidad < THRESHOLDS.contactabilidadMedia){
          const sev = k.contactabilidad < THRESHOLDS.contactabilidadAlta ? 'alta' : 'media';
          pushAlert(dim, name, 'contactabilidad', k.contactabilidad, sev,
            `${label} <b>${name}</b> tiene contactabilidad de ${fmtPct(k.contactabilidad)}, por debajo del umbral esperado (${fmtPct(THRESHOLDS.contactabilidadMedia)}).`,
            `Revisar horarios de marcación/envío frente a la disponibilidad real de los estudiantes, validar bases de contacto desactualizadas y reforzar guiones de primer contacto.`);
        }
        if(k.adherencia!=null && k.adherencia < THRESHOLDS.adherenciaMedia){
          const sev = k.adherencia < THRESHOLDS.adherenciaAlta ? 'alta' : 'media';
          pushAlert(dim, name, 'adherencia', k.adherencia, sev,
            `${label} <b>${name}</b> tiene adherencia de ${fmtPct(k.adherencia)}, por debajo del umbral esperado (${fmtPct(THRESHOLDS.adherenciaMedia)}).`,
            `Revisar cumplimiento de pausas/horarios programados con el coach, y validar si el horario programado sigue siendo realista para el equipo.`);
        }
        if(k.pctRetardo!=null && k.pctRetardo > THRESHOLDS.retardoMedia){
          const sev = k.pctRetardo > THRESHOLDS.retardoAlta ? 'alta' : 'media';
          pushAlert(dim, name, 'retardo', k.pctRetardo, sev,
            `${label} <b>${name}</b> tiene ${fmtPct(k.pctRetardo)} de conexiones con retardo (${k.nRetardos} de ${k.nConDato} registros con dato).`,
            `Conversar con los agentes reincidentes sobre causas del retardo (conectividad, transporte, salud) y evaluar si el horario de ingreso programado es adecuado.`);
        }
        if(k.cumplimiento!=null && k.cumplimiento < THRESHOLDS.cumplimientoMedia){
          const sev = k.cumplimiento < THRESHOLDS.cumplimientoAlta ? 'alta' : 'media';
          pushAlert(dim, name, 'cumplimiento', k.cumplimiento, sev,
            `${label} <b>${name}</b> conecta en promedio ${fmtPct(k.cumplimiento)} de las horas programadas (${fmtHrs(k.horasConexion)} de ${fmtHrs(k.horasProg)}).`,
            `Validar cierres de sesión anticipados, caídas de conectividad, o desalineación entre el horario programado y el horario real de operación.`);
        }
      });
    });

    // agente-level: solo retardos muy frecuentes, para no saturar de alertas individuales
    const byAgent = groupBy(rows,'agente');
    Object.entries(byAgent).forEach(([name, grp])=>{
      if(name==='Agente sin identificar') return;
      if(grp.length<4) return;
      const withDato = grp.filter(r=>r.estadoConexion && r.estadoConexion!=='Sin dato');
      const retardos = withDato.filter(r=>r.estadoConexion==='Retardo');
      const rate = withDato.length>0 ? retardos.length/withDato.length : null;
      if(rate!=null && rate >= 0.4 && retardos.length>=3){
        pushAlert('agente', name, 'retardo', rate, rate>=0.6?'alta':'media',
          `El agente <b>${name}</b> llegó tarde en ${fmtPct(rate)} de sus conexiones (${retardos.length} de ${withDato.length}).`,
          `Conversar directamente con el agente y su coach para identificar la causa raíz y definir un plan de mejora puntual.`);
      }
    });

    alerts.sort((a,b)=> (b.sev==='alta'?1:0)-(a.sev==='alta'?1:0));
    return alerts;
  }

  function renderAlertsHTML(alerts){
    if(alerts.length===0){
      return `No se detectaron alertas con los umbrales configurados para el período/filtros actuales. Los indicadores están dentro de rangos esperados. ✅`;
    }
    const items = alerts.slice(0,12).map(a=>`
      <li><span class="alert-tag ${a.sev}">${a.sev==='alta'?'ALTA':'MEDIA'}</span>${a.msg}<br>
      <span style="color:var(--muted);font-size:11.5px;">→ Sugerencia: ${a.rec}</span></li>`).join('');
    const extra = alerts.length>12 ? `<br><span style="color:var(--muted);font-size:11.5px;">(+${alerts.length-12} alertas adicionales, no listadas para no saturar la respuesta)</span>` : '';
    return `Se detectaron <b>${alerts.length}</b> alerta(s) para el período/filtros actuales:<ul>${items}</ul>${extra}`;
  }

  // ---------------- question answering ----------------
  function answer(question){
    const ctx = window.Dashboard;
    if(!ctx) return 'El reporte todavía está cargando los datos, intenta de nuevo en un segundo.';
    const meta = ctx.getMeta();
    const rows = ctx.getFiltered();
    const q = norm(question);

    // 0. alerts / recommendations intent
    if(/\balert|riesgo|problema|preocup|debo revisar|que revis/.test(q)){
      const alerts = buildAlerts(rows, meta);
      return renderAlertsHTML(alerts);
    }
    if(/soluci|recomend|como mejor|que deberia|que puedo hacer|accion(es)?/.test(q)){
      const alerts = buildAlerts(rows, meta);
      if(alerts.length===0) return 'No hay alertas activas ahora mismo, así que no hay acciones urgentes que sugerir sobre el período/filtros actuales. Puedes preguntarme por una alianza, coach o agente específico si quieres profundizar.';
      return `Con base en las alertas detectadas, estas son las acciones sugeridas más relevantes:<ul>${alerts.slice(0,6).map(a=>`<li><b>${a.name}</b> (${a.metric}): ${a.rec}</li>`).join('')}</ul>`;
    }

    // 1. entity detection
    const agente = findEntity(q, meta.agentes);
    const alianza = !agente ? findEntity(q, meta.alianzas) : null;
    const coach = (!agente && !alianza) ? findEntity(q, meta.coaches) : null;

    let scopeRows = rows, scopeLabel = 'en el período/filtros actuales';
    if(agente){ scopeRows = rows.filter(r=>r.agente===agente); scopeLabel = `de <b>${agente}</b>`; }
    else if(alianza){ scopeRows = rows.filter(r=>r.alianza===alianza); scopeLabel = `de la alianza <b>${alianza}</b>`; }
    else if(coach){ scopeRows = rows.filter(r=>r.coach===coach); scopeLabel = `del equipo de <b>${coach}</b>`; }

    if(scopeRows.length===0){
      return `No encontré registros ${scopeLabel} dentro del rango de fechas / filtros que tienes activos arriba. Prueba ampliando el rango de fechas o quitando el filtro de alianza/coach.`;
    }

    const k = kpis(scopeRows);

    // 2. ranking questions ("cuál alianza tiene mejor/peor...", "top agentes...")
    const isRanking = /\b(mejor|peor|mayor|menor|mas alt[oa]|mas baj[oa]|menos\b|top ?\d*|mejores|peores|mas retardos|mas gestion|mas llamad|mas mensaj)\b/.test(q);
    if(isRanking && !agente){
      const dim = alianza ? null : (coach ? null : (/\bcoach|equipo\b/.test(q) ? 'coach' : (/\bagente/.test(q) ? 'agente' : 'alianza')));
      if(dim){
        const groups = groupBy(rows, dim);
        let metric = 'totGest', metricLabel = 'gestión total', isRate=false;
        if(/contactabilidad/.test(q)) { metric='contactabilidad'; metricLabel='contactabilidad'; isRate=true; }
        else if(/adherencia/.test(q)) { metric='adherencia'; metricLabel='adherencia'; isRate=true; }
        else if(/retardo|puntualidad/.test(q)) { metric='pctRetardo'; metricLabel='% de retardo'; isRate=true; }
        else if(/conexion/.test(q)) { metric='horasConexion'; metricLabel='horas de conexión'; }
        else if(/llamad/.test(q)) { metric='llamGest'; metricLabel='llamadas gestionadas'; }
        else if(/mensaj|whatsapp/.test(q)) { metric='msgGest'; metricLabel='mensajes de WhatsApp'; }

        const wantWorst = /peor|menor|mas baj|\bmenos\b/.test(q);
        const entries = Object.entries(groups).filter(([,g])=>g.length>=2).map(([name,g])=>{
          const kk = kpis(g);
          return [name, kk[metric]];
        }).filter(([,v])=>v!=null);
        entries.sort((a,b)=> wantWorst ? a[1]-b[1] : b[1]-a[1]);
        if(entries.length===0) return `No tengo suficientes datos para comparar ${metricLabel} por ${dim} con los filtros actuales.`;
        const top5 = entries.slice(0,5);
        const dimLabel = dim==='alianza'?'Alianza':dim==='coach'?'Coach/Equipo':'Agente';
        const list = top5.map(([n,v],i)=>`<li>${i+1}. <b>${n}</b>: ${isRate?fmtPct(v):fmtInt(v)}</li>`).join('');
        return `${dimLabel} con ${wantWorst?'menor':'mayor'} ${metricLabel} ${scopeLabel}:<ul>${list}</ul>`;
      }
    }

    // 3. punctuality-specific
    if(/retardo|puntualidad|tarde|llega/.test(q)){
      return `${cap(scopeLabel)}: ${fmtPct(k.pctRetardo)} de las conexiones con dato de puntualidad fueron con retardo (${k.nRetardos} de ${k.nConDato} registros). El cumplimiento de horas de conexión frente a lo programado es de ${fmtPct(k.cumplimiento)} (${fmtHrs(k.horasConexion)} de ${fmtHrs(k.horasProg)} programadas).`;
    }
    if(/conexion|horas conectad/.test(q) && !/gestion/.test(q)){
      return `${cap(scopeLabel)}: horas de conexión totales de ${fmtHrs(k.horasConexion)} frente a ${fmtHrs(k.horasProg)} programadas (cumplimiento de ${fmtPct(k.cumplimiento)}).`;
    }
    if(/adherencia/.test(q)){
      return `La adherencia ${scopeLabel} es de ${fmtPct(k.adherencia)} (promedio ponderado por horas programadas).`;
    }
    if(/contactabilidad|contactad/.test(q)){
      return `La contactabilidad total ${scopeLabel} es de ${fmtPct(k.contactabilidad)} (${fmtInt(k.totCont)} contactadas de ${fmtInt(k.totGest)} gestionadas).`;
    }
    if(/whatsapp|mensaj/.test(q)){
      return `${cap(scopeLabel)}: ${fmtInt(k.msgGest)} mensajes de WhatsApp gestionados, de los cuales ${fmtInt(k.msgCont)} fueron contactados.`;
    }
    if(/llamad/.test(q)){
      return `${cap(scopeLabel)}: ${fmtInt(k.llamGest)} llamadas gestionadas, de las cuales ${fmtInt(k.llamCont)} fueron contactadas.`;
    }
    if(/gestion(es)?|cuant[oa]s?/.test(q)){
      return `${cap(scopeLabel)}: ${fmtInt(k.totGest)} gestiones totales (${fmtInt(k.llamGest)} llamadas + ${fmtInt(k.msgGest)} WhatsApp), con ${fmtInt(k.totCont)} contactadas (${fmtPct(k.contactabilidad)}).`;
    }

    // 4. generic summary if an entity was found but no specific metric asked
    if(agente || alianza || coach){
      return `Resumen ${scopeLabel}: ${fmtInt(k.totGest)} gestiones totales, contactabilidad de ${fmtPct(k.contactabilidad)}, adherencia de ${fmtPct(k.adherencia)}, y ${fmtPct(k.pctRetardo)} de conexiones con retardo.`;
    }

    // 5. fallback
    return `No logré identificar bien tu pregunta. Puedo responder sobre <b>gestiones, llamadas, mensajes de WhatsApp, contactabilidad, adherencia, conexión y puntualidad</b> — en general o de una alianza, coach o agente específico (solo menciónalo en tu pregunta). También puedes pedirme "genera alertas" o "qué debería mejorar".`;
  }

  function cap(s){ return s.charAt(0).toUpperCase()+s.slice(1); }

  return { answer, buildAlerts, renderAlertsHTML };
})();

// ---------------- UI wiring ----------------
(function(){
  const win = document.getElementById('chatWindow');
  const input = document.getElementById('chatInput');
  const sendBtn = document.getElementById('chatSend');
  const alertsBtn = document.getElementById('chatAlerts');
  const suggestionsBox = document.getElementById('chatSuggestions');

  const SUGGESTIONS = [
    '📊 ¿Cuántas gestiones totales hay?',
    '📉 ¿Cuál alianza tiene la contactabilidad más baja?',
    '🕓 ¿Qué agentes tienen más retardos?',
    '🎯 ¿Cómo va la adherencia del equipo?',
    '⚠️ Genera alertas',
    '💡 ¿Qué debería mejorar?'
  ];

  function addMsg(text, who){
    const row = document.createElement('div');
    row.className = 'chat-row ' + who;
    const avatar = document.createElement('div');
    avatar.className = 'chat-avatar';
    avatar.textContent = who==='user' ? '🙋' : '🤖';
    const bubble = document.createElement('div');
    bubble.className = 'chat-msg';
    bubble.innerHTML = text;
    row.appendChild(avatar);
    row.appendChild(bubble);
    win.appendChild(row);
    win.scrollTop = win.scrollHeight;
    return row;
  }

  function addTyping(){
    const row = document.createElement('div');
    row.className = 'chat-row bot';
    row.id = 'chatTypingRow';
    row.innerHTML = `<div class="chat-avatar">🤖</div><div class="chat-msg chat-typing"><span></span><span></span><span></span></div>`;
    win.appendChild(row);
    win.scrollTop = win.scrollHeight;
  }
  function removeTyping(){
    const row = document.getElementById('chatTypingRow');
    if(row) row.remove();
  }

  function ask(text){
    if(!text || !text.trim()) return;
    addMsg(escapeHtml(text), 'user');
    input.value = '';
    addTyping();
    setTimeout(()=>{
      removeTyping();
      const resp = Assistant.answer(text);
      addMsg(resp, 'bot');
    }, 350);
  }

  function escapeHtml(s){
    const d = document.createElement('div'); d.textContent = s; return d.innerHTML;
  }

  function renderSuggestions(){
    suggestionsBox.innerHTML = SUGGESTIONS.map(s=>`<span class="chip">${s}</span>`).join('');
    suggestionsBox.querySelectorAll('.chip').forEach((chip,i)=>{
      chip.addEventListener('click', ()=> ask(SUGGESTIONS[i].replace(/^\S+\s/, '')));
    });
  }

  sendBtn.addEventListener('click', ()=> ask(input.value));
  input.addEventListener('keydown', e=>{ if(e.key==='Enter') ask(input.value); });
  alertsBtn.addEventListener('click', ()=> ask('Genera alertas'));

  renderSuggestions();
  addMsg('Hola 👋 Puedo responder preguntas sobre los datos de este reporte (gestiones, contactabilidad, adherencia, conexión, puntualidad) y generar alertas con recomendaciones. Prueba una de las sugerencias de abajo o escribe tu propia pregunta.', 'bot');

  window.Assistant_UI = { ask };
})();
