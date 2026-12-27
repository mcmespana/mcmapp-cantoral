-- Los coros y sus playlists, y los ajustes de MCM Cantoral. Lo que manda es esto; en Firebase queda una copia, que
-- es donde leen y escriben las versiones de las apps de antes (ver `coros.py`).

-- Un documento por cosa que cambia por su cuenta, con la ruta que tiene en Firebase:
--   choirs/<coro>                       quién es: nombre, cuándo y quién lo creó
--   choirs/<coro>/playlists/<código>    su entrada en la lista del coro
--   choirs/<coro>/log/<día>-<código>    lo que se cantó
--   choirs/<coro>/repertorios/<id>      los de un evento, solo como copia: la app los escribe allí
--   playlistShares/<código>             la playlist, con sus canciones
--   songs/cantoralConfig                los ajustes de MCM Cantoral (`app_cantoral.py`)
create table coros_docs (
  ruta         text primary key,
  datos        jsonb,                              -- null: borrado
  huella       text not null default '',           -- la de `datos`; '' = borrado
  en_firebase  text not null default '',           -- la de lo último que se sabe que hay allí
  subidas      text[] not null default '{}',       -- las últimas nuestras: si aparece una, no es de otro
  retoque      boolean not null default false,     -- lo que falta por copiar es solo la caducidad, no un cambio de alguien
  rev          bigint not null,                    -- cambia cada vez que se toca la fila
  cambiado     timestamptz not null default now()  -- cuándo cambió `datos`
);
create sequence coros_rev;
create index coros_docs_pendientes on coros_docs (ruta) where huella <> en_firebase;

-- Todo lo que ha habido: de aquí se recupera.
create table coros_versiones (
  id        bigint generated always as identity primary key,
  ruta      text not null,
  datos     jsonb,
  cuando    timestamptz not null default now(),
  quien     text not null default '',
  aparato   text not null default '',
  origen    text not null check (origen in ('app', 'editor', 'firebase')),
  nota      text not null default ''
);
create index coros_versiones_ruta on coros_versiones (ruta, id desc);

-- Para mirarlo desde la base de datos. No guardan nada.
create view coros as
select substring(c.ruta from '^choirs/([^/]+)$')                       as id,
       c.datos->>'name'                                                as nombre,
       to_timestamp((c.datos->>'createdAt')::numeric / 1000)           as creado,
       (select count(*) from coros_docs p where p.huella <> ''
          and starts_with(p.ruta, c.ruta || '/playlists/'))                    as playlists
from coros_docs c
where c.ruta ~ '^choirs/[^/]+$' and c.huella <> ''
order by 2;

create view playlists as
select split_part(l.ruta, '/', 2)                                      as codigo,
       l.datos->>'name'                                                as nombre,
       e.coro,
       to_timestamp((l.datos->>'updatedAt')::numeric / 1000)           as cambiada,
       jsonb_array_length(coalesce(l.datos->'songs', '[]'))            as canciones,
       l.datos
from coros_docs l
left join lateral (select substring(ruta from '^choirs/([^/]+)/') as coro from coros_docs
                   where huella <> '' and split_part(ruta, '/', 3) = 'playlists'
                     and split_part(ruta, '/', 4) = split_part(l.ruta, '/', 2) limit 1) e on true
where l.ruta like 'playlistShares/%' and l.huella <> ''
order by 4 desc;

create view cantado as
select substring(ruta from '^choirs/([^/]+)/')                         as coro,
       to_timestamp((datos->>'at')::numeric / 1000)                    as cuando,
       datos->>'code'                                                  as playlist,
       jsonb_array_elements_text(datos->'songs')                       as cancion
from coros_docs
where ruta like 'choirs/%/log/%' and huella <> ''
order by 2 desc;

comment on table coros_docs is 'Los coros y sus playlists. Para mirarlos: coros, playlists y cantado';
