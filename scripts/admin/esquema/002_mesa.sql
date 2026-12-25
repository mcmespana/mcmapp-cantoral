-- Lo que se está editando, compartido entre todos y guardado al momento. Lo
-- publicado sigue en `archivos`: un borrador es la diferencia con ello.

create table mesa (
  uno         boolean primary key default true check (uno),
  rev         bigint not null default 0,       -- sube con cada guardado
  propuestas  jsonb not null default '[]'      -- las aceptadas que van con lo que hay a medias
);
insert into mesa default values;

create table borradores (
  clave    text primary key,                   -- la ruta publicada; '+ruta' si es nueva
  path     text not null,                      -- dónde queda
  de       text,                               -- si se ha movido, dónde está publicada
  antes    text,                               -- lo publicado de lo que se partía; null: es nueva
  texto    text,                               -- null: se borra
  quienes  jsonb not null default '[]',        -- [{id, nombre}], quien la ha tocado
  cuando   timestamptz not null default now(),
  rev      bigint not null
);

-- Cada vez que se pulsa Publicar, y por dónde va hasta las apps.
create table envios (
  id           bigint generated always as identity primary key,
  publicacion  bigint not null references publicaciones,
  estado       text not null default 'espera' check (estado in ('espera', 'lanzado', 'github', 'listo', 'fallo')),
  cambiado     timestamptz not null default now(),
  sha          text not null default '',
  url          text not null default '',       -- la ejecución en GitHub
  nota         text not null default ''        -- si algo ha ido mal, qué
);
