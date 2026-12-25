-- El cantoral en Postgres. Las migraciones se aplican solas, en orden y una vez.

-- Cada vez que alguien publica (o llega algo de GitHub) hay una publicación.
create table publicaciones (
  id       bigint generated always as identity primary key,
  cuando   timestamptz not null default now(),
  quien    text not null default '',
  mensaje  text not null,
  origen   text not null default 'editor' check (origen in ('editor', 'github', 'historia'))
);

-- Lo que hay ahora: canciones, repertorios, etiquetas y categorías, con su ruta de siempre.
create table archivos (
  path         text primary key,
  texto        text,                       -- null: borrado
  publicacion  bigint not null references publicaciones,
  en_github    text                        -- huella de lo último que se sabe que hay allí; '' = no está
);

-- Todo lo que ha habido.
create table versiones (
  id           bigint generated always as identity primary key,
  path         text not null,
  texto        text,
  de           text,                       -- si se ha movido, dónde estaba
  publicacion  bigint not null references publicaciones
);
create index versiones_path on versiones (path, id desc);
create index versiones_publicacion on versiones (publicacion);

-- Lo demás que se guarda: usuarios, ajustes, peticiones, propuestas.
create table documentos (
  nombre    text primary key,
  datos     jsonb not null,
  cambiado  timestamptz not null default now()
);

-- Quién está ahora mismo, y en qué canción.
create table presencia (
  id     text primary key,
  datos  jsonb not null,
  visto  timestamptz not null default now()
);
