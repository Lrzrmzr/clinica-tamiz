# Arquitectura y decisiones de implementación

Complementa al [plan](plan-app-clinica-tamiz.md). Aquí se registran las decisiones tomadas al implementarlo y las desviaciones respecto al plan, con su motivo.

## Capas

```
UI (React)  →  hooks (react-query)  →  servicios (reglas, permisos, bitácora)  →  repositorios / SQL  →  DatabaseAdapter
```

- **`DatabaseAdapter`** (`src/core/db/adapter.ts`) es el único punto de contacto con SQLite. Tiene tres implementaciones: `SqlJsAdapter` (navegador y pruebas), `CapacitorAdapter` (Android/iOS con SQLCipher) y la variante web persistida en IndexedDB.
- **Todos los servicios reciben `ServiceContext { db, actor }`**, verifican permisos con `assertCan` y registran en bitácora dentro de la misma transacción que el cambio.
- **Los catálogos son datos.** El código solo conoce claves de catálogo y códigos inmutables. Las validaciones consultan un `CatalogSnapshot`.

## Decisiones

| # | Decisión | Motivo |
|---|---|---|
| D1 | **sql.js también en pruebas** en lugar de `better-sqlite3` | Mismo motor (SQLite 3.54, con FK compuestas y funciones de ventana) en web y pruebas, sin binarios nativos que compilar en Windows/Node 24. |
| D2 | **Candado FIFO en los adaptadores** | SQLite usa una sola conexión; el candado evita que una transacción asíncrona se intercale con otras operaciones. |
| D3 | **Triggers de código inmutable** en `catalogo_items`, `paquetes`, `estudios` y `medios_referencia` | La regla "el código no cambia" (§9.7) queda garantizada en la propia BD, no solo en la UI. |
| D4 | `pediatras.titulo` **es opcional para valores especiales** ("No recuerda", "Clínica"), con un CHECK que lo exige en los demás | Los valores especiales no son doctores; el plan los modela como pediatras. |
| D5 | **Agregación de reportes en memoria** sobre "hechos" desnormalizados, en lugar de generar SQL por dimensión | El volumen es de unos cientos de registros por mes. Una sola consulta parametrizada y dimensiones en lista blanca (funciones, no fragmentos de SQL) eliminan toda posibilidad de inyección y facilitan probar cada dimensión. |
| D6 | **Gráficas del PDF por SSR de ECharts a SVG** | Mismas opciones que en pantalla, sin depender del DOM ni de `getDataURL()`; funciona en pruebas. |
| D7 | **SheetJS 0.20.3 desde el CDN oficial** | La versión 0.18 publicada en npm tiene vulnerabilidades conocidas al leer archivos, y el importador lee archivos del usuario. |
| D8 | **Respaldo de SQLCipher como imagen SQLite estándar** (`dumpDatabase`/`restoreDump`) | Una base SQLCipher solo se abre con la clave del Keystore de ese teléfono. El volcado genérico permite restaurar en otro dispositivo; el archivo se cifra después con la contraseña del usuario. |
| D9 | **Al restaurar se conserva el `device_id` local** | Lo que se capture después queda atribuido al dispositivo real (base para la sincronización de §9.8). |
| D10 | **Respaldos automáticos locales** (últimos 5) antes de importar, fusionar, restaurar, purgar o importar configuración | §9.7 pide respaldo antes de cambios masivos. No llevan contraseña para no interrumpir el flujo y viven en el almacenamiento privado de la app. |
| D11 | **El importador reconoce combinaciones de estudios sin alias** (`esCombinacion`) | Las etiquetas generadas por la exportación compatible ("TAMIZ VISUAL + CADERA") y las combinaciones nuevas se importan sin intervención. Lo exige la prueba de ida y vuelta de §11.2. |
| D12 | **Filas sin FECHA no se importan** aunque el resto esté completo (folio 3236) | Así lo indica el plan (§1.4 #11). El asistente las lista con su folio para capturarlas a mano. |
| D13 | **Reloj inyectable** (`clock`) | Las reglas de fechas (futura, antigüedad, mes distinto) y los reportes se prueban con fechas fijas, sin mocks globales. |
| D14 | **Hash router** | Funciona igual en el WebView de Capacitor y en cualquier servidor estático. |
| D15 | **Configuración portable por claves naturales** (código, `nombre_norm`) en lugar de ids | Los ids son UUID por dispositivo; los códigos son estables entre dispositivos. |

## Seguridad (§10)

| Medida | Implementación |
|---|---|
| Cifrado de la BD | SQLCipher (`@capacitor-community/sqlite`, `androidIsEncryption`), clave aleatoria en Keystore/Keychain |
| Bloqueo | PIN de 4–8 dígitos (PBKDF2-SHA256, comparación en tiempo constante); al abrir y al volver de segundo plano tras N minutos |
| Respaldos | AES-256-GCM con clave PBKDF2-SHA256 (310 000 iteraciones); encabezado autenticado |
| Capturas de pantalla | `FLAG_SECURE` en `MainActivity` |
| Respaldo en la nube de Android | Desactivado (`allowBackup=false`, `data_extraction_rules`) |
| Internet | Permiso eliminado en el manifiesto de release |
| Exportaciones | El pie del PDF avisa que contiene datos sensibles |

## Verificación

- 160 pruebas automáticas (unitarias, de integración con SQLite en memoria, de UI con Testing Library y golden con los Excel reales).
- Recorrido de punta a punta en Edge headless: arranque, captura, importación de los dos Excel reales, reportes y las pantallas de administración.
- **Pendiente:** compilar e instalar el APK en un dispositivo (Fase 0/11). El proyecto `android/` está generado y configurado, pero la compilación no se completó en el equipo de desarrollo por falta de espacio en disco.

## Pendiente y fuera de alcance de esta versión

- **Biometría** para el bloqueo: hoy solo hay PIN. Se puede agregar con un plugin sin cambiar `AppLock`.
- **"Promover a catálogo"** la zona (§9.6): con 2 de 293 registros no hay base para un catálogo (§2.3). Por ahora se ofrece unificar variantes.
- **Cierre semanal**, metas, notificaciones locales y modo tableta: sugerencias de §14 todavía no aprobadas.
- **Respaldos automáticos sin cifrar** en el almacenamiento privado (D10). Si la clínica lo requiere, pueden cifrarse con una clave del Keystore.
- **iOS**: el código lo soporta (adaptador y configuración), pero no se generó el proyecto `ios/`.
