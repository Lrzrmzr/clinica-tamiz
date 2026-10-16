import type { Migration } from './types';

/** Reportes favoritos del constructor (§6.3). */
export const m002SavedReports: Migration = {
  version: 2,
  name: 'saved_reports',
  up: `
CREATE TABLE saved_reports (
  id          TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL,
  config_json TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL REFERENCES usuarios(id),
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL REFERENCES usuarios(id)
);
CREATE UNIQUE INDEX idx_saved_reports_nombre ON saved_reports(nombre COLLATE NOCASE);
`,
};
