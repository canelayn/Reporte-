/* charts.js
 * Mini librería de gráficos en SVG puro, sin dependencias externas.
 * Se creó para evitar depender de un CDN externo (Chart.js), que puede
 * bloquearse en redes corporativas o al abrir el archivo sin internet.
 * Expone: Charts.barLine, Charts.donut, Charts.line, Charts.hbar
 */
const Charts = (function(){
  const SVGNS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs){
    const e = document.createElementNS(SVGNS, tag);
    for(const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function clear(container){
    container.innerHTML = '';
  }

  function niceMax(v){
    if(v<=0) return 10;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v/p;
    let m;
    if(n<=1) m=1; else if(n<=2) m=2; else if(n<=5) m=5; else m=10;
    return m*p;
  }

  /* ---------- Barras + línea (doble eje) ---------- */
  function barLine(container, opts){
    clear(container);
    const {labels, bars, line, barColor='#3B6FE0', lineColor='#E0518C', barLabel='', lineLabel='', lineMax=100} = opts;
    const W = container.clientWidth || 600, H = opts.height || 260;
    const padL = 46, padR = 40, padT = 16, padB = 30;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const n = labels.length;
    const barMax = niceMax(Math.max(...bars, 1));
    const svg = el('svg', {viewBox:`0 0 ${W} ${H}`, width:'100%', height:H, style:'overflow:visible'});

    // gridlines (left axis)
    const gridSteps = 4;
    for(let i=0;i<=gridSteps;i++){
      const y = padT + plotH - (plotH*i/gridSteps);
      const val = Math.round(barMax*i/gridSteps);
      svg.appendChild(el('line',{x1:padL,x2:W-padR,y1:y,y2:y,stroke:'#EEF1F6','stroke-width':1}));
      const t = el('text',{x:padL-8, y:y+4, 'text-anchor':'end','font-size':10,fill:'#8792A8'});
      t.textContent = val.toLocaleString('es-CO');
      svg.appendChild(t);
    }

    const bw = plotW/n * 0.55;
    const step = plotW/n;

    bars.forEach((v,i)=>{
      const bh = barMax>0 ? (v/barMax)*plotH : 0;
      const x = padL + step*i + (step-bw)/2;
      const y = padT + plotH - bh;
      const rect = el('rect',{x, y, width:bw, height:Math.max(bh,0), rx:3, fill:barColor, opacity:0.85});
      const title = el('title',{}); title.textContent = `${labels[i]}: ${v.toLocaleString('es-CO')} ${barLabel}`;
      rect.appendChild(title);
      svg.appendChild(rect);
    });

    // line (secondary axis 0..lineMax)
    if(line){
      const pts = line.map((v,i)=>{
        const x = padL + step*i + step/2;
        const y = padT + plotH - (Math.min(v,lineMax)/lineMax)*plotH;
        return [x,y];
      });
      const path = el('path', {
        d: pts.map((p,i)=> (i===0?'M':'L')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' '),
        fill:'none', stroke:lineColor, 'stroke-width':2.5, 'stroke-linecap':'round','stroke-linejoin':'round'
      });
      svg.appendChild(path);
      pts.forEach((p,i)=>{
        const c = el('circle',{cx:p[0],cy:p[1],r:3,fill:lineColor});
        const title = el('title',{}); title.textContent = `${labels[i]}: ${line[i].toFixed(1)}% ${lineLabel}`;
        c.appendChild(title);
        svg.appendChild(c);
      });
    }

    // x labels (skip some if too many)
    const skip = Math.ceil(n/12);
    labels.forEach((lb,i)=>{
      if(i%skip!==0) return;
      const x = padL + step*i + step/2;
      const t = el('text',{x, y:H-8, 'text-anchor':'middle','font-size':9.5,fill:'#8792A8'});
      t.textContent = lb;
      svg.appendChild(t);
    });

    container.appendChild(svg);
    appendLegend(container, [
      {label:barLabel, color:barColor, shape:'square'},
      {label:lineLabel, color:lineColor, shape:'line'}
    ]);
  }

  /* ---------- Dona ---------- */
  function donut(container, opts){
    clear(container);
    const {labels, values, colors} = opts;
    const total = values.reduce((a,b)=>a+b,0);
    const W = container.clientWidth || 300, H = opts.height || 230;
    const cx = W/2, cy = H/2 - 6, r = Math.min(W,H)/2 - 14, rInner = r*0.62;
    const svg = el('svg', {viewBox:`0 0 ${W} ${H}`, width:'100%', height:H});

    let angle = -Math.PI/2;
    const arcs = [];
    values.forEach((v,i)=>{
      const frac = total>0 ? v/total : 0;
      const a0 = angle, a1 = angle + frac*2*Math.PI;
      arcs.push([a0,a1,i]);
      angle = a1;
    });

    arcs.forEach(([a0,a1,i])=>{
      const large = (a1-a0) > Math.PI ? 1 : 0;
      const x0 = cx + r*Math.cos(a0), y0 = cy + r*Math.sin(a0);
      const x1 = cx + r*Math.cos(a1), y1 = cy + r*Math.sin(a1);
      const xi0 = cx + rInner*Math.cos(a1), yi0 = cy + rInner*Math.sin(a1);
      const xi1 = cx + rInner*Math.cos(a0), yi1 = cy + rInner*Math.sin(a0);
      const d = `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${xi0},${yi0} A${rInner},${rInner} 0 ${large} 0 ${xi1},${yi1} Z`;
      const path = el('path',{d, fill: colors[i % colors.length]});
      const pct = total>0 ? (values[i]/total*100).toFixed(1) : '0.0';
      const title = el('title',{}); title.textContent = `${labels[i]}: ${values[i].toLocaleString('es-CO')} (${pct}%)`;
      path.appendChild(title);
      svg.appendChild(path);
    });

    const centerVal = el('text',{x:cx,y:cy-2,'text-anchor':'middle','font-size':18,'font-weight':800,fill:'#1B2436'});
    centerVal.textContent = total.toLocaleString('es-CO');
    svg.appendChild(centerVal);
    const centerLbl = el('text',{x:cx,y:cy+16,'text-anchor':'middle','font-size':10,fill:'#8792A8'});
    centerLbl.textContent = 'Total';
    svg.appendChild(centerLbl);

    container.appendChild(svg);
    appendLegend(container, labels.map((l,i)=>{
      const pct = total>0 ? (values[i]/total*100).toFixed(1) : '0.0';
      return {label:`${l} (${pct}%)`, color:colors[i % colors.length], shape:'square'};
    }));
  }

  /* ---------- Línea de área simple ---------- */
  function line(container, opts){
    clear(container);
    const {labels, values, color='#F0A93B', max=100, height=220} = opts;
    const W = container.clientWidth || 600, H = height;
    const padL = 40, padR = 20, padT = 14, padB = 28;
    const plotW = W-padL-padR, plotH = H-padT-padB;
    const n = labels.length;
    const svg = el('svg', {viewBox:`0 0 ${W} ${H}`, width:'100%', height:H});

    const gridSteps = 4;
    for(let i=0;i<=gridSteps;i++){
      const y = padT + plotH - (plotH*i/gridSteps);
      const val = Math.round(max*i/gridSteps);
      svg.appendChild(el('line',{x1:padL,x2:W-padR,y1:y,y2:y,stroke:'#EEF1F6','stroke-width':1}));
      const t = el('text',{x:padL-8,y:y+4,'text-anchor':'end','font-size':10,fill:'#8792A8'});
      t.textContent = val;
      svg.appendChild(t);
    }

    const step = plotW/Math.max(n-1,1);
    const pts = values.map((v,i)=>{
      const x = padL + step*i;
      const vv = (v===null||v===undefined) ? 0 : Math.min(v,max);
      const y = padT + plotH - (vv/max)*plotH;
      return [x,y,v];
    });

    const areaPath = 'M'+pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' L')+
      ` L${pts[pts.length-1][0].toFixed(1)},${padT+plotH} L${pts[0][0].toFixed(1)},${padT+plotH} Z`;
    svg.appendChild(el('path',{d:areaPath, fill:color, opacity:0.15}));

    const linePath = 'M'+pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' L');
    svg.appendChild(el('path',{d:linePath, fill:'none', stroke:color,'stroke-width':2.5,'stroke-linecap':'round','stroke-linejoin':'round'}));

    pts.forEach((p,i)=>{
      const c = el('circle',{cx:p[0],cy:p[1],r:2.8,fill:color});
      const title = el('title',{}); title.textContent = `${labels[i]}: ${p[2]!=null?p[2].toFixed(1)+'%':'sin datos'}`;
      c.appendChild(title);
      svg.appendChild(c);
    });

    const skip = Math.ceil(n/12);
    labels.forEach((lb,i)=>{
      if(i%skip!==0) return;
      const t = el('text',{x:padL+step*i, y:H-8, 'text-anchor':'middle','font-size':9.5,fill:'#8792A8'});
      t.textContent = lb;
      svg.appendChild(t);
    });

    container.appendChild(svg);
  }

  /* ---------- Barras horizontales ---------- */
  function hbar(container, opts){
    clear(container);
    const {labels, values, color='#3B6FE0'} = opts;
    const n = labels.length;
    const rowH = 28;
    const W = container.clientWidth || 600, H = n*rowH + 20;
    const padL = 190, padR = 50, padT = 10;
    const plotW = W - padL - padR;
    const max = niceMax(Math.max(...values,1));
    const svg = el('svg', {viewBox:`0 0 ${W} ${H}`, width:'100%', height:H});

    values.forEach((v,i)=>{
      const y = padT + i*rowH;
      const w = max>0 ? (v/max)*plotW : 0;
      const lbl = el('text',{x:padL-8,y:y+rowH*0.62,'text-anchor':'end','font-size':11.5,fill:'#1B2436'});
      lbl.textContent = labels[i].length>26 ? labels[i].slice(0,25)+'…' : labels[i];
      const t2 = el('title',{}); t2.textContent = labels[i]; lbl.appendChild(t2);
      svg.appendChild(lbl);

      const rect = el('rect',{x:padL,y:y+4,width:Math.max(w,2),height:rowH-12,rx:4,fill:color});
      const title = el('title',{}); title.textContent = `${labels[i]}: ${v.toLocaleString('es-CO')}`;
      rect.appendChild(title);
      svg.appendChild(rect);

      const val = el('text',{x:padL+w+8,y:y+rowH*0.62,'font-size':11.5,fill:'#1B2436','font-weight':700});
      val.textContent = v.toLocaleString('es-CO');
      svg.appendChild(val);
    });

    container.appendChild(svg);
  }

  function appendLegend(container, items){
    const wrap = document.createElement('div');
    wrap.className = 'chart-legend';
    items.forEach(it=>{
      const s = document.createElement('span');
      s.className = 'legend-item';
      const sw = document.createElement('i');
      sw.className = 'legend-swatch ' + (it.shape==='line' ? 'legend-line' : 'legend-square');
      sw.style.background = it.color;
      s.appendChild(sw);
      s.appendChild(document.createTextNode(it.label));
      wrap.appendChild(s);
    });
    container.appendChild(wrap);
  }

  return { barLine, donut, line, hbar };
})();
