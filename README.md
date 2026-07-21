# Reporte de Conexiones y Gestiones — Call Center

Dashboard HTML interactivo (sin frameworks ni librerías externas) para el reporte
de conexiones y gestiones de retención, construido a partir de la hoja
**"BDD Estados"** del archivo `Junio_2.xlsm` (exportación Genesys, junio 2026).

## Estructura del proyecto

```
├── index.html          # Página principal
├── css/
│   └── styles.css      # Estilos del dashboard
├── js/
│   ├── charts.js        # Librería propia de gráficos en SVG (sin dependencias)
│   ├── app.js             # Lógica: filtros, KPIs, tablas, paginación, carga de Excel
│   ├── assistant.js      # Asistente de datos (motor de reglas) + generador de alertas
│   └── excel-parser.js   # Convierte un .xlsx/.xlsm subido en datos del reporte (usa SheetJS)
└── data/
    └── records.js       # Datos de ejemplo (uno por agente/día), como variable JS `RECORDS`
```

No hay ninguna dependencia externa (ni CDN, ni npm, ni build step). Todo el
proyecto es HTML + CSS + JavaScript plano.

## Secciones del reporte

- **Resumen Ejecutivo**: KPIs de gestión, contactabilidad y adherencia.
- **Tendencia Diaria**: gestión total y contactabilidad por día, distribución por canal.
- **Desempeño por Alianza / Equipo**: tablas comparativas.
- **Top Agentes**: ranking por volumen de gestión.
- **Conexión y Puntualidad**: % de conexiones a tiempo / con retardo / antes de tiempo,
  cumplimiento de horas de conexión frente a lo programado, ranking de agentes con más
  retardos, y detalle día a día (hora programada vs. hora real de inicio de sesión).
- **Asistente**: chat de preguntas y respuestas sobre los datos cargados, con generación
  de alertas y recomendaciones basadas en umbrales. **Es un motor de reglas que corre
  100% en el navegador — no es un modelo de IA conectado a un servidor ni envía datos a
  ningún lado.** Entiende preguntas sobre gestiones, llamadas, WhatsApp, contactabilidad,
  adherencia, conexión y puntualidad, en general o de una alianza/coach/agente específico.
- **Detalle de Gestiones**: tabla paginada con todas las métricas por agente y día,
  incluida la puntualidad de conexión, exportable a CSV.

## Cómo verlo localmente

Puedes abrir `index.html` **directamente con doble clic** — funciona sin
servidor porque los datos se cargan como un script (`data/records.js`), no
con `fetch`, así que no choca con las restricciones de seguridad de los
navegadores al abrir archivos locales (`file://`).

Si prefieres usar un servidor local de todas formas:
```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## Cómo publicarlo en GitHub Pages

1. Crea un repositorio nuevo en GitHub y sube estos archivos manteniendo la
   estructura de carpetas (`css/`, `js/`, `data/`, `index.html`).
2. En el repositorio: **Settings → Pages → Source**, selecciona la rama
   `main` y la carpeta `/ (root)`.
3. En un par de minutos tu reporte quedará disponible en
   `https://<tu-usuario>.github.io/<nombre-del-repo>/`.

## Cargar un archivo de otro mes (sin tocar código)

El botón **"📤 Cargar Excel de otro mes"**, arriba a la derecha del reporte, te
permite subir el `.xlsx`/`.xlsm` de cualquier mes (misma estructura: hoja
"BDD Estados") y el reporte se recalcula al instante — KPIs, gráficos,
tablas, puntualidad y el asistente, todo.

**Sobre la seguridad de los datos:** el archivo se procesa **100% dentro de
tu navegador**, usando la librería [SheetJS](https://sheetjs.com/) — nunca se
sube a ningún servidor, ni se envía a ninguna API externa. No necesitas
ninguna llave/API key para esto (ni de Groq ni de ningún otro proveedor):
leer un Excel no es una tarea de inteligencia artificial, es lectura de
datos local. De hecho, procesarlo así es más seguro que cualquier opción que
dependa de una API externa, porque la información nunca sale de tu equipo.

**Requisito de red:** esta función sí depende de una librería externa
(SheetJS, cargada desde `cdnjs.cloudflare.com` en `index.html`), a diferencia
del resto del sitio que no tiene dependencias. Si tu red bloquea esa CDN, el
botón de carga mostrará un aviso claro. Para eliminar esa dependencia:
1. Descarga `xlsx.full.min.js` desde [cdn.sheetjs.com](https://cdn.sheetjs.com/) o su repositorio en GitHub (SheetJS/sheetjs).
2. Guárdalo en `js/vendor/xlsx.full.min.js` dentro de este proyecto.
3. En `index.html`, cambia la línea `<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>` por `<script src="js/vendor/xlsx.full.min.js"></script>`.

**Si el archivo de otro mes tiene columnas en otro orden o con mayúsculas/tildes
distintas**, no hay problema — `js/excel-parser.js` busca las columnas **por
nombre**, no por posición. Si falta alguna columna esperada, el reporte te
avisa exactamente cuál.

## Actualizar los datos de referencia (opcional)

El archivo `data/records.js` es solo el **dataset de ejemplo/por defecto**
(junio 2026) que se ve la primera vez que abres el reporte, antes de subir
cualquier archivo. No hace falta tocarlo — cada vez que subas un Excel con el
botón de arriba, esos datos reemplazan lo que se ve en pantalla (no se
guarda nada permanentemente; si recargas la página, vuelve a aparecer el
dataset de ejemplo hasta que subas un archivo de nuevo).

## Alcance y limitaciones de los datos de origen

- Los únicos canales presentes en la fuente son **llamadas de voz** y
  **mensajes de WhatsApp**. El archivo original no contiene SMS ni Email.
- No existen en la fuente campos de motivo de contacto, disposición ni
  resultado (retenido / no retenido) a nivel de estudiante — por eso el
  dashboard usa indicadores operativos reales (contactabilidad, adherencia,
  conexión, TMO, ACW) en vez de esas métricas.
- No se muestran variaciones "vs. período anterior" porque el archivo de
  origen solo cubre junio 2026.
