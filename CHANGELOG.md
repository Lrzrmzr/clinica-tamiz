# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [1.0.0] - 2026-10-15

Primera versión completa del plan v2.

### Agregado
- Base de datos local con migraciones (`001_initial`, `002_saved_reports`) y seed desde `catalogos-seed.json`.
- Identidad y auditoría: administrador local, permisos, `assertCan` y bitácora.
- Catálogos de sistema protegidos, catálogos de operación y maestro de pediatras con fusión.
- Captura de atenciones con las reglas de §5.2, listado, edición y borrado lógico.
- Seguimiento de pendientes.
- Reportes R1–R9 y constructor con favoritos; PDF, Excel compatible, Excel y CSV.
- Importador del histórico de Excel con pruebas golden.
- Módulo de administración completo.
- Dashboard.
- Respaldos cifrados, respaldos automáticos, configuración portable y PIN de bloqueo.
- Proyecto Android (Capacitor 8) con SQLCipher, `FLAG_SECURE` y sin Internet en release.
