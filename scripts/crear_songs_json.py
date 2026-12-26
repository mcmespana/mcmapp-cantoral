#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import os
import re
import json
import sys

import chordpro as cp  # módulo común: mapeo campos ↔ directivas + parseo

# Encuentra la última versión existente de songs-v<major>[.<minor>].json
def find_latest_version(songs_dir):
    version_pattern = re.compile(r'^songs-v(\d+)(?:\.(\d+))?\.json$')
    versions = []
    # Recorre todos los archivos en la carpeta songs
    for fname in os.listdir(songs_dir):
        m = version_pattern.match(fname)
        if m:
            major = int(m.group(1))
            minor = int(m.group(2)) if m.group(2) else 0
            versions.append((major, minor))
    # Retorna el máximo (major, minor) o (0,0) si no hay versiones
    return max(versions) if versions else (0, 0)

# Incrementa el número de versión: de .0 a .1 hasta .9, luego salta a próxima major
def bump_version(major, minor):
    if minor < 9:
        return major, minor + 1
    return major + 1, 0

# Da formato al número de versión: "1" o "1.2"
def format_version(major, minor):
    return f"{major}" if minor == 0 else f"{major}.{minor}"

# Metadatos básicos (title/author/key/capo) y directivas multimedia se parsean
# desde el módulo común `chordpro` (cp.parse_basic_meta / cp.parse_media /
# cp.strip_media), única fuente del mapeo campos ↔ directivas.

# El cantoral entero, tal y como lo leen las apps. `dice` cuenta cómo va: el
# editor de la nube (`admin/catalogo.py`) lo llama callado.
def genera(songs_dir, dice=print):
    # Carga el índice base
    dice(f"🔍 Leyendo índice base desde: {os.path.join(songs_dir, 'indice.json')}")
    with open(os.path.join(songs_dir, 'indice.json'), encoding='utf-8') as f:
        indice = json.load(f)

    # Catálogo de etiquetas (opcional). Solo se usa para avisar de las que
    # aparecen en los .cho sin estar declaradas: las etiquetas son LIBRES y
    # funcionan igual sin catálogo.
    tag_catalog = cp.load_tag_catalog(songs_dir)
    tag_aliases = cp.catalog_aliases(tag_catalog)
    tag_counts = {}

    # Subcategorías declaradas en indice.json ({categoria: {slug: {...}}}) y
    # los avisos de las que no cuadran (se avisa, no se rompe nada).
    subcats = cp.load_subcategories(indice)
    sub_warnings = []
    also_in_seen = []  # (categoría destino, subcategoría, fichero) para validar al final

    result = {}  # Diccionario final que se volcará a JSON

    # Mapea carpetas como "A"->"A. Entrada"
    dice(f"📂 Buscando carpetas en: {songs_dir}")
    folders = [d for d in os.listdir(songs_dir)
               if os.path.isdir(os.path.join(songs_dir, d)) and re.match(r'^[A-Z]\.', d)]
    prefix_map = {f.split('.')[0]: f for f in folders}

    # Recorre cada categoría definida en el índice
    for cat_key, cat_info in indice.items():
        title = cat_info.get('categoryTitle', '')
        prefix = title.split('.')[0].strip()  # "A" de "A. Entrada"
        folder = prefix_map.get(prefix)
        if not folder:
            dice(f"⚠️ No hay carpeta para '{cat_key}' ({title}), la salto.")
            continue

        cat_path = os.path.join(songs_dir, folder)
        # Filtra solo archivos .cho
        cho_files = sorted(f for f in os.listdir(cat_path) if f.lower().endswith('.cho'))
        # Si no hay .cho, omite esta categoría
        if not cho_files:
            dice(f"⚠️ Carpeta '{folder}' sin archivos .cho, omitiendo categoría '{cat_key}'.")
            continue

        dice(f"🎯 Procesando '{cat_key}' en '{folder}' con {len(cho_files)} archivos")
        songs = []
        # Para cada archivo .cho,
        for fname in cho_files:
            path = os.path.join(cat_path, fname)
            text = open(path, encoding='utf-8').read()
            meta = cp.parse_basic_meta(text)  # title/author/key/capo
            extra = cp.parse_media(text)      # multimedia + meta extra
            clean_content = cp.content_for_app(text)

            # Extrae código numérico inicial, ej. "01" → "01. "
            code = ''
            m = re.match(r'^(\d+)', fname)
            if m:
                code = f"{m.group(1)}. "

            # Construye la entrada de canción
            entry = {
                'title':    f"{code}{meta['title']}".strip(),  # "01. Título"
                'filename': fname,
                'author':   meta['author'],  # Autor o artista
                'key':      meta['key'],
                'capo':     meta['capo'],
                'info':     '',
                'content':  clean_content  # Cuerpo sin custom meta directives
            }
            # Emitir campos extra solo si tienen valor (evita inflar el JSON)
            if extra['rhythm']:         entry['rhythm'] = extra['rhythm']
            if extra['album']:          entry['album'] = extra['album']
            if extra['liturgicalTime']: entry['liturgicalTime'] = extra['liturgicalTime']
            if extra['source']:         entry['source'] = extra['source']
            if extra['videoEmbed']:     entry['videoEmbed'] = extra['videoEmbed']
            if extra['youtubeLinks']:   entry['youtubeLinks'] = extra['youtubeLinks']
            if extra['audioLinks']:     entry['audioLinks'] = extra['audioLinks']
            if extra['spotifyLinks']:   entry['spotifyLinks'] = extra['spotifyLinks']
            if extra['driveLinks']:     entry['driveLinks'] = extra['driveLinks']
            if extra['otherLinks']:     entry['otherLinks'] = extra['otherLinks']
            if extra['comment']:        entry['comment'] = extra['comment']
            if extra['duration']:       entry['duration'] = extra['duration']
            markup = cp.content_markup(text)
            if markup:                  entry['contentMarkup'] = markup  # solo lo lee MCM Cantoral
            if extra['subcategory']:
                entry['subcategory'] = extra['subcategory']
                if extra['subcategory'] not in subcats.get(cat_key, {}):
                    sub_warnings.append(
                        f"{folder}/{fname}: subcategoría '{extra['subcategory']}' "
                        f"no declarada en '{cat_key}'")
            if extra['alsoIn']:
                entry['alsoIn'] = extra['alsoIn']
                for ref in extra['alsoIn']:
                    also_in_seen.append((ref['category'], ref.get('subcategory'),
                                         f"{folder}/{fname}"))
            tags = cp.normalize_tags(extra['tags'], tag_aliases)
            if tags:
                entry['tags'] = tags
                for slug in tags:
                    tag_counts[slug] = tag_counts.get(slug, 0) + 1
            dice(f"   🎵 {fname} -> {entry['title']} (Key={entry['key']}, Capo={entry['capo']})")
            songs.append(entry)

        # Solo si hay canciones, añadimos la categoría
        result[cat_key] = {
            'categoryTitle': cat_info['categoryTitle'],
            'songs': songs
        }
        if subcats.get(cat_key):
            # Mapa por slug (como songs/tags): Firebase se lleva mejor con
            # objetos que con arrays. El orden va en `order`.
            result[cat_key]['subcategories'] = subcats[cat_key]

    # «También en» que apunta a una categoría o subcategoría que no existe:
    # la canción no aparecería en ningún sitio nuevo. Mejor saberlo ya.
    for cat, sub, where in also_in_seen:
        if cat not in indice:
            sub_warnings.append(f"{where}: {{tambien_en}} a la categoría '{cat}', que no existe")
        elif sub and sub not in subcats.get(cat, {}):
            sub_warnings.append(f"{where}: {{tambien_en}} a '{cat}/{sub}', subcategoría no declarada")
    if subcats:
        for cat_key, subs in subcats.items():
            counts = {}
            for song in (result.get(cat_key) or {}).get('songs', []):
                counts[song.get('subcategory') or ''] = counts.get(song.get('subcategory') or '', 0) + 1
            for cat, sub, _ in also_in_seen:
                if cat == cat_key:
                    counts[sub or ''] = counts.get(sub or '', 0) + 1
            if not counts:
                continue
            dice(f"\n🗂  Subcategorías de '{cat_key}':")
            for slug, info in sorted(subs.items(), key=lambda kv: kv[1].get('order', 99)):
                dice(f"   {info.get('short', ''):>3} {info['title']:<28} {counts.get(slug, 0):>3}")
            if counts.get(''):
                dice(f"       {'(sin subcategoría)':<28} {counts['']:>3}")
    if sub_warnings:
        dice("\n⚠️  Subcategorías / «también en» a revisar:")
        for w in sub_warnings:
            dice(f"   - {w}")

    # Aviso de higiene del vocabulario: el momento barato de cazar un typo es
    # cuando la etiqueta aparece por primera vez, antes de que se consolide.
    if tag_counts:
        total = sum(tag_counts.values())
        dice(f"\n🏷  {len(tag_counts)} etiquetas en {total} usos:")
        for slug, count in sorted(tag_counts.items(), key=lambda kv: (-kv[1], kv[0])):
            mark = '  ' if slug in tag_catalog else '🆕'
            label = (tag_catalog.get(slug) or {}).get('label') or cp.pretty_tag_label(slug)
            dice(f"   {mark} {slug:<24} {count:>3}  {label}")
        nuevas = [s for s in tag_counts if s not in tag_catalog]
        if nuevas:
            dice(f"   → Sin declarar en songs/{cp.TAG_CATALOG_FILENAME} "
                  f"({len(nuevas)}): {', '.join(sorted(nuevas))}")
            dice("     Funcionan igual; decláralas cuando se consoliden "
                  "(o desde el admin, pestaña 🏷 Etiquetas).")
        huerfanas = [s for s in tag_catalog if s not in tag_counts]
        if huerfanas:
            dice(f"   ⚠️  Declaradas pero sin usar: {', '.join(sorted(huerfanas))}")

    return result

# Función principal
def main():
    # Directorio donde está este script
    script_dir = os.path.dirname(os.path.abspath(__file__))
    # Asumimos ../songs desde scripts/
    songs_dir = os.path.abspath(os.path.join(script_dir, '..', 'songs'))
    result = genera(songs_dir)

    # Calcula siguiente versión
    major, minor = find_latest_version(songs_dir)
    new_major, new_minor = bump_version(major, minor)
    version_str = format_version(new_major, new_minor)
    new_fname = f"songs-v{version_str}.json"
    new_path = os.path.join(songs_dir, new_fname)
    print(f"🚀 Generando nueva versión: {new_fname}")

    # Escribe el JSON final
    with open(new_path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=2)

    print(f"✅ ¡Hecho! {new_path} creado.")

# Punto de entrada
if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        # Muestra error y sale con código distinto de cero
        print(f"💥 Error: {e}", file=sys.stderr)
        sys.exit(1)
