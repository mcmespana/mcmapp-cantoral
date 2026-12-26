-- Para mirar el cantoral desde la base de datos. No guarda nada: sale de `archivos`,
-- donde cada canción va entera, en ChordPro, que es lo que manda.
create view canciones as
select substring(path from '^songs/([^/]+)/')                                as categoria,
       substring(path from '/(\d+)\s*\.[^/]*$')::int                         as numero,
       trim(substring(texto from '(?in)^\{\s*(?:title|t)\s*:([^}]*)\}'))      as titulo,
       trim(substring(texto from '(?in)^\{\s*(?:artist|composer)\s*:([^}]*)\}')) as autor,
       trim(substring(texto from '(?in)^\{\s*key\s*:([^}]*)\}'))              as tono,
       texto, path, publicacion
from archivos
where texto is not null and path like 'songs/%/%.cho'
order by 1, 2;

comment on table archivos is 'Lo publicado: canciones (.cho), categorías, etiquetas y repertorios, con la misma ruta que en GitHub. Para ver solo las canciones: canciones';
comment on view canciones is 'Las canciones publicadas. Solo para mirar: se edita en la web del editor';
