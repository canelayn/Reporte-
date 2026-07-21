/* excel-parser.js
 * Convierte un archivo .xlsx/.xlsm (hoja "BDD Estados", mismo formato que
 * Junio_2.xlsm) en el mismo arreglo de registros que usa el dashboard
 * (records.js), pero corriendo 100% en el navegador — el archivo NUNCA
 * se envía a ningún servidor ni requiere ninguna llave/API.
 *
 * Requiere la librería SheetJS (window.XLSX), cargada antes de este archivo.
 */
const ExcelParser = (function(){

  function norm(s){
    return (s==null ? '' : String(s))
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
      .replace(/\s+/g,' ')
      .trim();
  }

  // nombre de columna (normalizado) -> clave interna del registro
  const HEADER_MAP = {
    'coach': 'coach',
    'agente': 'agente',
    'alianza': 'alianza',
    'tmo promedio': 'tmo',
    'acw promedio': 'acw',
    'llamadas contactadas': 'llamCont',
    'llamadas gestiones': 'llamGest',
    '% adherencia': 'pctAdh',
    '% conexion': 'pctConexion',
    'horas de conexion': 'horasConexion',
    'horas conexion': 'horasConexion',
    'horas programadas': 'horasProg',
    'horario ingreso programado': 'horarioProg',
    'fin de sesion': 'finSesion',
    'inicio de sesion': 'inicioSesion',
    'fecha': 'fecha',
    'conexion': 'estadoConexion',
    'tiempo diferencia conexion': 'diffTiempo',
    'mensajes gestiones': 'msgGest',
    'mensajes contactados': 'msgCont',
    'total gestion': 'totGest',
    'total contactada': 'totCont',
  };

  const ALIANZA_MAP = {
    'CONTINENTAL  Especiliaziones/Maestrías': 'CONTINENTAL',
    'CONTINENTAL Maestrías/CONTINENTAL Especializaciones': 'CONTINENTAL',
    'Sabana Apoyo gestión telefónica': 'SABANA',
    'UNAPEC Maestrías/UNAPEC Diplomados': 'UNAPEC',
    '#N/A': 'Sin Alianza',
  };

  function excelSerialToYMD(serial){
    // 25569 = días entre 1899-12-30 (época de Excel) y 1970-01-01 (época Unix)
    const utcMs = Math.round((serial - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    const y = d.getUTCFullYear(), m = d.getUTCMonth()+1, day = d.getUTCDate();
    return `${y}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  }

  function serialToHours(serial){
    if(serial==null || typeof serial!=='number' || isNaN(serial)) return 0;
    return serial*24;
  }

  function serialToHHMM(serial){
    if(serial==null || typeof serial!=='number' || isNaN(serial)) return null;
    const frac = serial - Math.floor(serial);
    let totalMin = Math.round(frac*24*60);
    if(totalMin===1440) totalMin = 0;
    const h = Math.floor(totalMin/60), m = totalMin%60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  }

  function normEstado(v){
    if(typeof v !== 'string') return 'Sin dato';
    const v2 = v.trim();
    if(v2==='' || v2==='#VALUE!' || v2==='#N/A') return 'Sin dato';
    const nv = v2.toLowerCase();
    if(nv==='antes de tiempo') return 'Antes de tiempo';
    if(nv==='a tiempo') return 'A tiempo';
    if(nv==='retardo') return 'Retardo';
    return v2;
  }

  function findSheet(workbook){
    const names = workbook.SheetNames;
    if(names.includes('BDD Estados')) return 'BDD Estados';
    const alt = names.find(n => norm(n).includes('bdd') && norm(n).includes('estado'));
    return alt || null;
  }

  /**
   * @param {ArrayBuffer} arrayBuffer - contenido del archivo subido
   * @returns {{records: Array, warnings: Array<string>, sheetUsed: string}}
   */
  function parse(arrayBuffer){
    const warnings = [];
    const workbook = XLSX.read(arrayBuffer, {type:'array', cellDates:false});
    const sheetName = findSheet(workbook);
    if(!sheetName){
      throw new Error('No se encontró una hoja llamada "BDD Estados" (ni similar) en este archivo. Verifica que sea el mismo formato de reporte de Genesys.');
    }
    const ws = workbook.Sheets[sheetName];
    if(!ws['!ref']) throw new Error('La hoja "'+sheetName+'" está vacía.');
    const range = XLSX.utils.decode_range(ws['!ref']);

    function cellAt(r,c){ return ws[XLSX.utils.encode_cell({r,c})]; }
    function rawVal(r,c){ const cell = cellAt(r,c); return cell ? cell.v : null; }
    function textVal(r,c){
      const cell = cellAt(r,c);
      if(!cell) return null;
      if(cell.t==='e') return cell.w || null; // celda de error (#VALUE!, #N/A...)
      if(typeof cell.v === 'string') return cell.v;
      return cell.w!=null ? cell.w : cell.v;
    }

    // 1) construir índice de columnas por nombre de encabezado (fila 0)
    const idx = {}; // claveInterna -> índice de columna
    for(let c=range.s.c; c<=range.e.c; c++){
      const raw = textVal(range.s.r, c);
      if(raw==null) continue;
      const key = HEADER_MAP[norm(raw)];
      if(key && !(key in idx)) idx[key] = c;
    }
    const required = ['fecha','agente','alianza','coach','llamGest','llamCont','msgGest','msgCont','totGest','totCont','horasConexion','horasProg'];
    const missing = required.filter(k => !(k in idx));
    if(missing.length){
      throw new Error('Faltan columnas esperadas en la hoja "'+sheetName+'": ' + missing.join(', ') + '. Verifica que el archivo tenga la misma estructura que el reporte original.');
    }

    // 2) recorrer filas de datos
    const records = [];
    let skipped = 0;
    for(let r=range.s.r+1; r<=range.e.r; r++){
      const fechaSerial = rawVal(r, idx.fecha);
      let agenteRaw = textVal(r, idx.agente);
      if(fechaSerial==null || typeof fechaSerial!=='number' || agenteRaw==null || String(agenteRaw).trim()===''){
        skipped++; continue;
      }
      const fecha = excelSerialToYMD(fechaSerial);
      if(fecha < '2000-01-01' || fecha > '2100-01-01'){ skipped++; continue; } // filtro de sanidad

      let agente = String(agenteRaw).trim().replace(/\s+/g,' ');
      if(agente === '#N/A') agente = 'Agente sin identificar';

      let alianzaRaw = textVal(r, idx.alianza);
      alianzaRaw = alianzaRaw!=null ? String(alianzaRaw).trim() : null;
      let alianza = ALIANZA_MAP[alianzaRaw] || alianzaRaw || 'Sin Alianza';

      let coach = textVal(r, idx.coach);
      coach = coach!=null ? String(coach).trim() : 'Sin Coach';
      if(coach==='' || coach==='#N/A') coach = 'Sin Coach';

      const llamGest = Number(rawVal(r, idx.llamGest)) || 0;
      const llamCont = Number(rawVal(r, idx.llamCont)) || 0;
      const msgGest = Number(rawVal(r, idx.msgGest)) || 0;
      const msgCont = Number(rawVal(r, idx.msgCont)) || 0;
      const totGest = Number(rawVal(r, idx.totGest)) || 0;
      const totCont = Number(rawVal(r, idx.totCont)) || 0;
      const horasConexion = Math.round(serialToHours(rawVal(r, idx.horasConexion))*100)/100;
      const horasProg = Math.round(serialToHours(rawVal(r, idx.horasProg))*100)/100;

      const pctConexionRaw = idx.pctConexion!=null ? rawVal(r, idx.pctConexion) : null;
      const pctConexion = typeof pctConexionRaw==='number' ? Math.round(pctConexionRaw*10000)/10000 : null;
      const pctAdhRaw = idx.pctAdh!=null ? rawVal(r, idx.pctAdh) : null;
      const pctAdh = typeof pctAdhRaw==='number' ? Math.round(pctAdhRaw*10000)/10000 : null;
      const tmoRaw = idx.tmo!=null ? rawVal(r, idx.tmo) : null;
      const tmo = typeof tmoRaw==='number' ? Math.round(tmoRaw*10)/10 : null;
      const acwRaw = idx.acw!=null ? rawVal(r, idx.acw) : null;
      const acw = typeof acwRaw==='number' ? Math.round(acwRaw*10)/10 : null;

      const horaProg = idx.horarioProg!=null ? serialToHHMM(rawVal(r, idx.horarioProg)) : null;
      const horaInicio = idx.inicioSesion!=null ? serialToHHMM(rawVal(r, idx.inicioSesion)) : null;
      const diffSerial = idx.diffTiempo!=null ? rawVal(r, idx.diffTiempo) : null;
      const diffMin = typeof diffSerial==='number' ? Math.round(diffSerial*24*60*10)/10 : null;
      const estadoConexion = idx.estadoConexion!=null ? normEstado(textVal(r, idx.estadoConexion)) : 'Sin dato';

      records.push({
        fecha, alianza, coach, agente,
        llamGest, llamCont, msgGest, msgCont, totGest, totCont,
        horasConexion, horasProg, pctConexion, pctAdh, tmo, acw,
        horaProg, horaInicio, diffMin, estadoConexion
      });
    }

    if(records.length===0){
      throw new Error('No se encontraron registros válidos (con fecha y agente) en la hoja "'+sheetName+'".');
    }
    records.sort((a,b)=> (a.fecha+a.alianza+a.agente).localeCompare(b.fecha+b.alianza+b.agente));
    if(skipped>0) warnings.push(`Se omitieron ${skipped} fila(s) sin fecha o agente válidos.`);
    if(!('tmo' in idx)) warnings.push('No se encontró la columna "TMO promedio"; ese dato no estará disponible.');
    if(!('acw' in idx)) warnings.push('No se encontró la columna "ACW promedio"; ese dato no estará disponible.');
    if(!('horarioProg' in idx) || !('inicioSesion' in idx) || !('estadoConexion' in idx)){
      warnings.push('No se encontraron todas las columnas de puntualidad (horario programado / inicio de sesión / estado de conexión); esa sección podría salir incompleta.');
    }

    return { records, warnings, sheetUsed: sheetName };
  }

  return { parse };
})();
