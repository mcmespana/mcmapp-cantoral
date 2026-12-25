import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leerCatalogo } from './catalogo';
import { apagar, Buscador, desdePlaylist, ediciones, enlazar, escribirPack, leerDuracion, leerPack, repertorios, textoWhatsApp, tiempos } from './repertorios';

const repo = join(__dirname, '..', '..', '..');
const archivos = new Map<string, string>();
const mete = (dir: string) => {
  for (const d of readdirSync(join(repo, dir), { withFileTypes: true })) {
    if (d.isDirectory()) mete(`${dir}/${d.name}`);
    else if (/\.cho$|^(indice|tags)\.json$/.test(d.name) || dir === 'packs') archivos.set(`${dir}/${d.name}`, readFileSync(join(repo, dir, d.name), 'utf8'));
  }
};
mete('songs');
mete('packs');
const cat = leerCatalogo(archivos);
const b = new Buscador(cat);

describe('repertorios', () => {
  it('leer y escribir deja el archivo igual', () => {
    for (const p of repertorios(archivos)) expect(escribirPack(leerPack(p.slug, archivos.get(`packs/${p.slug}.json`) as string)), p.slug).toBe(archivos.get(`packs/${p.slug}.json`));
    expect(repertorios(archivos).length).toBe([...archivos.keys()].filter((k) => k.startsWith('packs/')).length - 1);
  });
  it('los de este año salen primero, con su listado aparte', () => {
    const [e] = ediciones(archivos);
    expect(e.titulo).toBe('Villancicos Solidarios 2026');
    expect(e.packs[0].title).toBe('Mañana 1');
    expect(e.listado?.slug).toBe('vs-2026-repertorio');
  });
  it('apagar y encender una canción deja el listado como estaba', () => {
    const l = ediciones(archivos)[0].listado;
    const tema = l?.items.find((i) => i.tipo === 'cancion' && !i.off && b.fila(i));
    if (!l || tema?.tipo !== 'cancion') throw new Error('sin listado');
    const uno = apagar(b, 'villancicos-solidarios', 2026, tema, true);
    const con = new Map([...archivos, ...uno.pon]) as Map<string, string>;
    expect(con.get('packs/vs-2026-repertorio.json')).not.toBe(archivos.get('packs/vs-2026-repertorio.json'));
    const dos = apagar(new Buscador(leerCatalogo(con)), 'villancicos-solidarios', 2026, tema, false);
    expect(dos.pon.get('packs/vs-2026-repertorio.json')).toBe(archivos.get('packs/vs-2026-repertorio.json'));
  });
  it('duraciones y tiempos', () => {
    expect(['3:30', "3'30", '3 min', '210', '3:75', 'x'].map(leerDuracion)).toEqual([210, 210, 180, 210, 0, 0]);
    const p = leerPack('x', '{"title":"X","items":[{"type":"break","title":"P","minutes":3},{"song":null,"title":"Nada"}]}');
    expect(tiempos(b, p)).toEqual({ empieza: [0, 180], total: 330, aprox: true });
    expect(textoWhatsApp(b, p)).toContain('1. Nada');
  });
  it('playlist de MCM App: el tono sale del transporte', () => {
    const f = cat.filas.find((x) => x.tono === 'G' && x.categoria.clave === 'entrada');
    const r = desdePlaylist(b, { songs: [{ filename: f?.archivo, category: 'entrada', transpose: 2, order: 1 }, { filename: '99.no_existe.cho', order: 0 }] });
    expect(r.faltan).toEqual(['no existe']);
    expect(r.items[1]).toMatchObject({ song: f?.ref, key: 'A' });
  });
  it('enlazar no cambia las que ya van bien', () => {
    for (const p of repertorios(archivos)) {
      const e = enlazar(b, p);
      p.items.forEach((i, k) => { if (i.tipo === 'cancion' && b.buscar(i).como === 'ok' && cat.filas.some((f) => f.ref === i.song)) expect(e.items[k]).toBe(i); });
    }
  });
});
