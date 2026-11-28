# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [Sin publicar] - 1.1.0

En `develop`; se publica en `main` tras la prueba en el dispositivo.

### Agregado

- Pantalla de bienvenida que pide el nombre al primer inicio; el nombre se usa en el saludo y en "Generado por" de los PDF, y se actualiza sin reiniciar.
- Plugin nativo `SaveFile`: "Guardar como" del sistema al exportar PDF, Excel, CSV, configuración y respaldos, con aviso de éxito o error.
- APK de release firmado (llave fuera del repositorio) y compilación desde la terminal sin Android Studio.
- Manual de uso en PDF para el personal ([docs/Manual-de-uso-App-Clinica-Tamiz.pdf](docs/Manual-de-uso-App-Clinica-Tamiz.pdf)).

### Cambiado

- Gestor de paquetes: **pnpm 11** en lugar de npm (`pnpm-lock.yaml` generado desde el `package-lock.json` anterior, con las mismas versiones). Versión fijada con `packageManager`.
- Derechos de autor de Lorenzo Ramirez Reyes (`LICENSE`, encabezados de código y crédito con enlace al portafolio en la pantalla Más).

### Corregido

- Gráficas amontonadas: leyenda abajo con alto calculado, etiquetas rotadas cuando no caben; en el PDF, las gráficas de varias series van a todo el ancho.
- PDF: los números sobre las barras salían en blanco y las flechas de cambio aparecían como un cuadro vacío.
- En Android, exportar no hacía nada visible (se guardaba en silencio y fallaba en Android 10 o anterior).
- Web: la restauración de un respaldo se perdía al recargar la página.
- `tsconfig.app.json`: se elimina `baseUrl`, obsoleto desde TypeScript 6.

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
