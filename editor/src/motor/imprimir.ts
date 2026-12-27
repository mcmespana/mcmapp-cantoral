/** Las hojas de un repertorio para imprimir: la lista, el listado general y el cancionero. */
import { mostrar, transportarTono } from './acordes';
import { dato, transportarCancion } from './cancion';
import { conDato } from './catalogo';
import { type Buscador, numeroItem, reloj, type Repertorio, type Tema, tiempos } from './repertorios';
import { aplicar } from './util';

const e = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** «lam C/1»: el menor en minúscula y el mayor «Sol», como lo escribe el coro. */
export function tonoEnPapel(tono: string, capo: number): string {
  // En el papel el mayor va «Sol», no «SOL» como en pantalla.
  const t = mostrar(tono, 'ES').replace(/^[A-Z]+/, (n) => n[0] + n.slice(1).toLowerCase());
  return [t, capo > 0 ? `C/${capo}` : ''].filter(Boolean).join(' ');
}
export const tonoDeTema = (b: Buscador, i: Tema) => {
  const f = b.fila(i);
  return tonoEnPapel(i.key || f?.tono || '', i.capo ?? f?.capo ?? 0);
};

const pagina = (titulo: string, css: string, cuerpo: string, cabeza = '', clase = '') =>
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${e(titulo)}</title>${cabeza}<style>${css}</style></head><body class="${e(clase)}">${cuerpo}</body></html>`;

/** A qué hora empieza cada una si se sabe cuándo se empieza; si no, a los cuántos minutos. */
export function empiezaEn(p: Repertorio, segundos: number): string {
  if (!p.start) return `${Math.floor(segundos / 60)}′`;
  const [h, m] = p.start.split(':').map(Number);
  const t = h * 60 + m + Math.floor(segundos / 60);
  return `${Math.floor(t / 60) % 24}:${String(t % 60).padStart(2, '0')}`;
}

export function hojaLista(b: Buscador, p: Repertorio): string {
  const t = tiempos(b, p);
  // Sin objetivo (las playlists de los coros) no hay horas que dar.
  const conHora = p.targetMinutes > 0;
  const hora = (k: number) => (conHora ? `<td>${empiezaEn(p, t.empieza[k])}</td>` : '');
  let n = 0;
  const filas = p.items.map((i, k) => (i.tipo === 'pausa'
    ? `<tr class="br"><td></td>${hora(k)}<td colspan="4">${e(i.title)}${i.minutes ? ` (${i.minutes}′)` : ''}</td></tr>`
    : `<tr><td>${++n}</td>${hora(k)}<td><b>${e(i.title || b.fila(i)?.titulo)}</b></td><td>${e(tonoDeTema(b, i))}</td><td>${e(i.notes)}</td><td>${e(i.page)}</td></tr>`)).join('');
  return pagina(p.title, `body{font:14px system-ui,sans-serif;margin:24px}h1{margin:0}p{color:#555;margin:4px 0 16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}th{font-size:12px;color:#555}tr{break-inside:avoid}tr.br td{color:#666;font-style:italic;background:#f6f6f6}`,
    `<h1>${e(p.title)}</h1><p>${e([p.event, p.date?.split('-').reverse().join('/')].filter(Boolean).join(', '))}${conHora ? `${p.event || p.date ? '. ' : ''}${t.aprox ? 'Unos ' : ''}${reloj(t.total)} (objetivo ${p.targetMinutes} min)` : ''}</p>
<table><tr><th>Nº</th>${conHora ? '<th>Empieza</th>' : ''}<th>Canción</th><th>Tono</th><th>Notas</th><th>Pág.</th></tr>${filas}</table>${p.notes ? `<p>${e(p.notes)}</p>` : ''}`);
}

const POR_PAGINA = 50;
/** El listado general como el del Drive: dos columnas, cabecera negra y en gris las que no se cantan. */
export function hojaListado(b: Buscador, p: Repertorio, hoy = new Date()): string {
  const filas = p.items.flatMap((i) => (i.tipo === 'pausa' ? [] : [{ n: numeroItem(b, i), t: i.title || b.fila(i)?.titulo || '', tono: tonoDeTema(b, i), pag: i.page ?? '', notas: i.notes ?? '', off: !!i.off }]));
  const tabla = (l: typeof filas) => `<table><colgroup><col class="cn"><col><col class="ct"><col class="cp"><col class="cc"></colgroup><thead><tr><th>N.</th><th>Canción</th><th>Tono</th><th>Pág</th><th>Cosas</th></tr></thead><tbody>${l.map((r) =>
    `<tr${r.off ? ' class="off"' : ''}><td class="n">${r.n ?? ''}</td><td${r.t.length > 22 ? ' class="long"' : ''}>${e(r.t)}</td><td${r.tono.length > 8 ? ' class="long"' : ''}>${e(r.tono)}</td><td>${e(r.pag)}</td><td class="c${r.notas.length > 6 ? ' long' : ''}">${e(r.notas)}</td></tr>`).join('')}</tbody></table>`;
  const paginas: string[] = [];
  for (let i = 0; i < filas.length; i += POR_PAGINA) {
    const t = filas.slice(i, i + POR_PAGINA);
    const m = Math.ceil(t.length / 2);
    paginas.push(`<div class="cols">${tabla(t.slice(0, m))}${tabla(t.slice(m))}</div>`);
  }
  const ev = p.eventTitle || (p.event ?? '').replace(/\s+\d{4}.*$/, '') || 'Villancicos Solidarios';
  const mes = hoy.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const off = filas.filter((r) => r.off).length;
  const cab = `<header><h1>Listado de Canciones<span>${e(ev)}</span></h1><div class="meta">${e([p.year, p.place].filter(Boolean).join(', '))}${off ? `<br><span class="gris">En gris: ${off} que este año no se cantan</span>` : ''}</div></header>`;
  const pie = `<footer><span>${filas.some((r) => /^[AB]\d/.test(r.pag)) ? '<b>Leyenda:</b> A&lt;X&gt; = Cantoral Clásico, parte 1 | B&lt;X&gt; = Cantoral “Nuevo” a 2 columnas' : ''}</span><span>Versión ${e(mes.charAt(0).toUpperCase() + mes.slice(1))}</span></footer>`;
  return pagina(`Listado ${ev} ${p.year ?? ''}`, `@page{size:A4;margin:11mm 10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}body{font-family:"Helvetica Neue",Arial,sans-serif;color:#111;margin:0;padding:14px}
.page{page-break-after:always}.page:last-child{page-break-after:auto}header{display:flex;justify-content:space-between;align-items:flex-end;margin:0 0 14px}h1{font-weight:300;font-size:27px;line-height:1.12;margin:0}h1 span{display:block;color:#555}.meta{text-align:right;font-size:13px;color:#555}.gris{color:#888}
.cols{display:flex;gap:18px;align-items:flex-start}table{border-collapse:collapse;width:50%;table-layout:fixed;font-size:13px}col.cn{width:34px}col.ct{width:66px}col.cp{width:40px}col.cc{width:58px}th{background:#000;color:#fff;font-weight:600;padding:8px 2px;font-size:13.5px}td{border:1px solid #222;height:31px;padding:0 3px;text-align:center;overflow:hidden}
td.n{background:#434343;color:#fff;font-weight:700}td.c{font-size:12px}td.long{font-size:10.5px}tr.off td:not(.n){color:#bbb}footer{display:flex;justify-content:space-between;margin-top:12px;font-size:13px;color:#444}`,
  paginas.map((x, i) => `<div class="page">${i ? '' : cab}${x}${i === paginas.length - 1 ? pie : ''}</div>`).join(''));
}

/** La canción en el tono y con la cejilla de este repertorio. */
export function enSuTono(texto: string, i: Tema): string {
  const de = dato(texto, 'key');
  let t = texto;
  if (i.key && de && i.key !== de) {
    const n = Array.from({ length: 12 }, (_, k) => (k < 7 ? k : k - 12)).find((k) => transportarTono(de, k).tono === i.key || transportarTono(de, k).tono === transportarTono(i.key as string, 0).tono);
    if (n) t = aplicar(t, transportarCancion(t, n));
    t = conDato(t, 'key', [i.key]);
  }
  return i.capo === undefined ? t : conDato(t, 'capo', i.capo ? [String(i.capo)] : []);
}
/** El cancionero: cada canción pintada con la hoja de la app, una por página. */
export function cancionero(b: Buscador, p: Repertorio, pintar: (cho: string) => string): string {
  let cabeza = '';
  let clase = '';
  const hojas = p.items.flatMap((i) => {
    const f = b.fila(i);
    if (i.tipo === 'pausa' || !f) return [];
    const d = new DOMParser().parseFromString(pintar(enSuTono(f.texto, i)), 'text/html');
    for (const s of d.querySelectorAll('script')) s.remove();
    cabeza ||= d.head.innerHTML;
    clase ||= d.body.className;
    return [`<div class="pk">${i.notes ? `<div class="pk-nota">${e(i.notes)}</div>` : ''}${d.body.innerHTML}</div>`];
  });
  if (!hojas.length) return '';
  return pagina(p.title, '.pk{page-break-after:always}.pk-nota{float:right;font-size:13px;color:#666}.pk-tit{text-align:center}@media print{body{padding:0 8px}}', `<h1 class="pk-tit">${e(p.title)}</h1>${hojas.join('')}`, cabeza, clase);
}
