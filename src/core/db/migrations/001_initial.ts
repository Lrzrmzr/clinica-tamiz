import type { Migration } from './types';

/** Bloque de auditoría común a todas las tablas de negocio y catálogos (§3.2). */
const AUDIT = `
  created_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL REFERENCES usuarios(id),
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL REFERENCES usuarios(id)`;

/**
 * Columna de catálogo de sistema con FK compuesta (catalogo, id): impide, en la
 * propia BD, guardar un ítem de "escolaridad" en un campo de "género".
 */
function catalogRef(column: string, catalogo: string): { cols: string; fk: string } {
  const cat = `${column}_cat`;
  return {
    cols: `
  ${cat} TEXT NOT NULL DEFAULT '${catalogo}' CHECK (${cat} = '${catalogo}'),
  ${column}_id TEXT NOT NULL,`,
    fk: `  FOREIGN KEY (${cat}, ${column}_id) REFERENCES catalogo_items(catalogo, id)`,
  };
}

const refs = [
  catalogRef('genero', 'genero'),
  catalogRef('rango_edad', 'rango_edad_paciente'),
  catalogRef('madre_rango_edad', 'rango_edad_padres'),
  catalogRef('madre_escolaridad', 'escolaridad'),
  catalogRef('padre_rango_edad', 'rango_edad_padres'),
  catalogRef('padre_escolaridad', 'escolaridad'),
  catalogRef('institucion', 'institucion'),
];

export const m001Initial: Migration = {
  version: 1,
  name: 'initial',
  up: `
-- ── Identidad y auditoría (§9.3) ──────────────────────────────────────────
CREATE TABLE usuarios (
  id            TEXT PRIMARY KEY,
  nombre        TEXT NOT NULL,
  usuario       TEXT UNIQUE,
  secreto_hash  TEXT,
  es_sistema    INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE roles (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  nombre      TEXT NOT NULL,
  es_sistema  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE permisos (
  code        TEXT PRIMARY KEY,
  modulo      TEXT NOT NULL,
  descripcion TEXT NOT NULL
);

CREATE TABLE rol_permisos (
  rol_id       TEXT NOT NULL REFERENCES roles(id),
  permiso_code TEXT NOT NULL REFERENCES permisos(code),
  PRIMARY KEY (rol_id, permiso_code)
);

CREATE TABLE usuario_roles (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  rol_id     TEXT NOT NULL REFERENCES roles(id),
  PRIMARY KEY (usuario_id, rol_id)
);

CREATE TABLE bitacora (
  id           TEXT PRIMARY KEY,
  fecha        TEXT NOT NULL,
  usuario_id   TEXT NOT NULL REFERENCES usuarios(id),
  device_id    TEXT NOT NULL,
  accion       TEXT NOT NULL,
  entidad      TEXT NOT NULL,
  entidad_id   TEXT,
  antes_json   TEXT,
  despues_json TEXT,
  motivo       TEXT
);
CREATE INDEX idx_bitacora_entidad ON bitacora(entidad, entidad_id);
CREATE INDEX idx_bitacora_fecha   ON bitacora(fecha);

-- ── Catálogos de sistema (listas cerradas, protegidas) ─────────────────────
CREATE TABLE catalogos (
  key              TEXT PRIMARY KEY,
  nombre           TEXT NOT NULL,
  proteccion       TEXT NOT NULL CHECK (proteccion IN ('alta','normal')),
  permite_agregar  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE catalogo_items (
  id              TEXT PRIMARY KEY,
  catalogo        TEXT NOT NULL REFERENCES catalogos(key),
  code            TEXT NOT NULL,
  label           TEXT NOT NULL,
  export_label    TEXT,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  solo_historico  INTEGER NOT NULL DEFAULT 0,
  sistema         INTEGER NOT NULL DEFAULT 0,${AUDIT},
  UNIQUE (catalogo, code),
  UNIQUE (catalogo, id)
);

-- El código es inmutable una vez creado (§9.7).
CREATE TRIGGER trg_catalogo_items_code_inmutable
BEFORE UPDATE OF code, catalogo ON catalogo_items
WHEN NEW.code <> OLD.code OR NEW.catalogo <> OLD.catalogo
BEGIN
  SELECT RAISE(ABORT, 'CODIGO_INMUTABLE');
END;

-- ── Catálogos de operación ─────────────────────────────────────────────────
CREATE TABLE medios_referencia (
  id                TEXT PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,
  label             TEXT NOT NULL,
  export_label      TEXT,
  requiere_pediatra INTEGER NOT NULL DEFAULT 0,
  requiere_texto    INTEGER NOT NULL DEFAULT 0,
  sort_order        INTEGER NOT NULL,
  active            INTEGER NOT NULL DEFAULT 1,${AUDIT}
);

CREATE TABLE estudios (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  label       TEXT NOT NULL,
  grupo       TEXT,
  excel_col   TEXT NOT NULL,
  sort_order  INTEGER NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1,${AUDIT}
);

CREATE TABLE paquetes (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,
  label           TEXT NOT NULL,
  export_label    TEXT,
  seleccion_libre INTEGER NOT NULL DEFAULT 0,
  sort_order      INTEGER NOT NULL,
  active          INTEGER NOT NULL DEFAULT 1,
  solo_historico  INTEGER NOT NULL DEFAULT 0,${AUDIT}
);

CREATE TABLE paquete_estudios (
  paquete_id  TEXT NOT NULL REFERENCES paquetes(id),
  estudio_id  TEXT NOT NULL REFERENCES estudios(id),
  PRIMARY KEY (paquete_id, estudio_id)
);

CREATE TRIGGER trg_medios_code_inmutable BEFORE UPDATE OF code ON medios_referencia
WHEN NEW.code <> OLD.code BEGIN SELECT RAISE(ABORT, 'CODIGO_INMUTABLE'); END;
CREATE TRIGGER trg_estudios_code_inmutable BEFORE UPDATE OF code ON estudios
WHEN NEW.code <> OLD.code BEGIN SELECT RAISE(ABORT, 'CODIGO_INMUTABLE'); END;
CREATE TRIGGER trg_paquetes_code_inmutable BEFORE UPDATE OF code ON paquetes
WHEN NEW.code <> OLD.code BEGIN SELECT RAISE(ABORT, 'CODIGO_INMUTABLE'); END;

-- ── Maestro dinámico ───────────────────────────────────────────────────────
-- Los valores especiales ("No recuerda", "Clínica u hospital") no llevan título.
CREATE TABLE pediatras (
  id           TEXT PRIMARY KEY,
  titulo       TEXT CHECK (titulo IS NULL OR titulo IN ('Dr','Dra')),
  nombre       TEXT NOT NULL,
  nombre_norm  TEXT NOT NULL,
  especial     TEXT CHECK (especial IS NULL OR especial IN ('NO_RECUERDA','CLINICA')),
  telefono     TEXT,
  notas        TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  fusionado_en TEXT REFERENCES pediatras(id),${AUDIT},
  CHECK (titulo IS NOT NULL OR especial IS NOT NULL)
);
CREATE INDEX idx_pediatras_norm ON pediatras(nombre_norm);

CREATE TABLE import_aliases (
  campo       TEXT NOT NULL,
  alias_norm  TEXT NOT NULL,
  valor_id    TEXT NOT NULL,
  PRIMARY KEY (campo, alias_norm)
);

-- ── Registro principal ─────────────────────────────────────────────────────
CREATE TABLE atenciones (
  id                     TEXT PRIMARY KEY,
  folio                  INTEGER NOT NULL UNIQUE,
  fecha                  TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
${refs.map((r) => r.cols).join('')}
  paquete_id             TEXT NOT NULL REFERENCES paquetes(id),
  medio_referencia_id    TEXT NOT NULL REFERENCES medios_referencia(id),
  pediatra_id            TEXT REFERENCES pediatras(id),
  medio_referencia_otro  TEXT,
  zona                   TEXT,
  contacto               TEXT CHECK (contacto IS NULL OR (length(contacto) = 10 AND contacto NOT GLOB '*[^0-9]*')),
  notas                  TEXT,
  origen                 TEXT NOT NULL DEFAULT 'captura' CHECK (origen IN ('captura','importacion')),
  origen_ref             TEXT,
  device_id              TEXT NOT NULL,
  deleted_at             TEXT,
  deleted_by             TEXT REFERENCES usuarios(id),${AUDIT},
${refs.map((r) => r.fk).join(',\n')}
);
CREATE INDEX idx_atenciones_fecha    ON atenciones(fecha);
CREATE INDEX idx_atenciones_paquete  ON atenciones(paquete_id);
CREATE INDEX idx_atenciones_pediatra ON atenciones(pediatra_id);
CREATE INDEX idx_atenciones_medio    ON atenciones(medio_referencia_id);
CREATE INDEX idx_atenciones_updated  ON atenciones(updated_at);

CREATE TABLE atencion_estudios (
  atencion_id     TEXT NOT NULL REFERENCES atenciones(id) ON DELETE CASCADE,
  estudio_id      TEXT NOT NULL REFERENCES estudios(id),
  estado          TEXT NOT NULL CHECK (estado IN ('realizado','pendiente','cancelado')),
  fecha_realizado TEXT,
  realizado_by    TEXT REFERENCES usuarios(id),
  PRIMARY KEY (atencion_id, estudio_id)
);
CREATE INDEX idx_ae_estado ON atencion_estudios(estado);

-- ── Configuración ──────────────────────────────────────────────────────────
CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL REFERENCES usuarios(id)
);
`,
};
