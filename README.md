# Clínica Tamiz

App móvil para **llevar el registro de las atenciones de tamiz neonatal de una sucursal**. Sustituye a la hoja de Excel "TABLA MENSUAL" que se llenaba a mano: se captura cada atención tocando opciones, se da seguimiento a los estudios pendientes y se generan los reportes semanales y mensuales.

Funciona **100 % sin conexión** en un solo teléfono Android. No hay servidor, cuentas de usuario ni APIs externas: los datos viven cifrados en el dispositivo y solo salen cuando el usuario exporta un reporte o un respaldo.

<p align="center">
  <img src="docs/img/inicio.png" width="200" alt="Pantalla de inicio">
  <img src="docs/img/nueva-atencion.png" width="200" alt="Captura de una atención">
  <img src="docs/img/pendientes.png" width="200" alt="Estudios pendientes">
  <img src="docs/img/reporte.png" width="200" alt="Reporte de medios de referencia">
</p>
<p align="center"><sub>Capturas con datos ficticios.</sub></p>

## Alcance

- **Una sucursal, un dispositivo, un administrador.** No hay sincronización entre teléfonos ni manejo de varias sucursales. El modelo de datos ya registra `device_id`, actor y bitácora para que una sincronización futura sea posible.
- **Datos de salud de menores.** No se guardan nombres de bebés ni de padres, pero sí un teléfono de contacto opcional; por eso la seguridad del dispositivo no es opcional (ver [Privacidad y seguridad](#privacidad-y-seguridad)).

## Funcionalidad

| Módulo             | Qué hace                                                                                                                                                                                                                                                                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Captura**        | Formulario de botones grandes: fecha, folio sugerido, género, edad, paquete (precarga sus estudios), estado por estudio, datos de los padres, institución y medio de referencia. Buscador de pediatras con alta rápida y detección de nombres parecidos. Validaciones con errores y advertencias que piden confirmación.                                                |
| **Atenciones**     | Listado por mes y semana con el número consecutivo del mes, búsqueda por folio, edición con historial y borrado lógico con "Deshacer".                                                                                                                                                                                                                                  |
| **Pendientes**     | Estudios por completar, ordenados por antigüedad; se marcan como realizados (con fecha) o cancelados.                                                                                                                                                                                                                                                                   |
| **Reportes**       | R1 semanal, R2 mensual, R3 estudios, R4 pediatras, R5 medios, R6 sociodemográfico, R7 pendientes, R8 listado, R9 comparativo y un constructor de tablas cruzadas con favoritos. Exporta a **PDF** (carta, con gráficas), **Excel**, **CSV** y **Excel compatible** (mismas columnas que la TABLA MENSUAL, una hoja por semana). Se puede guardar, imprimir o compartir. |
| **Importador**     | Asistente para los archivos `TABLA MENSUAL *.xlsx` históricos: detecta hojas, normaliza valores, pide resolver los textos desconocidos (y recuerda la respuesta como alias) y no duplica al reimportar.                                                                                                                                                                 |
| **Administración** | Catálogos (protegidos y de operación), paquetes, estudios, medios, pediatras con fusión de duplicados, alias, parámetros (inicio de semana, folio, umbrales), formato de reportes (nombre y logo), perfil, datos, seguridad y bitácora.                                                                                                                                 |
| **Respaldos**      | Respaldo completo cifrado con contraseña, restauración, respaldos automáticos antes de operaciones masivas y exportación de la configuración sin datos de pacientes.                                                                                                                                                                                                    |

La semana de la clínica va de **sábado a viernes** (configurable), igual que en el Excel original.

## Stack

| Capa           | Tecnología                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Interfaz       | React 19, TypeScript 5.8, Tailwind CSS 4, React Router 7 (hash router)                                      |
| Estado y datos | TanStack Query 5, Zod 3                                                                                     |
| Base de datos  | SQLite: **SQLCipher** en Android (`@capacitor-community/sqlite`) y **sql.js** (WASM) en navegador y pruebas |
| App nativa     | Capacitor 8 (Android). Plugin propio `SaveFile` para el "Guardar como" del sistema                          |
| Reportes       | pdfmake (PDF), Apache ECharts 5 (gráficas, SSR a SVG para el PDF), SheetJS 0.20.3 (Excel)                   |
| Herramientas   | Vite 6, Vitest 3, Testing Library, ESLint 9, Prettier 3                                                     |

## Arquitectura

```
UI (React)  →  hooks (TanStack Query)  →  servicios  →  repositorios / SQL  →  DatabaseAdapter
                                          (reglas, permisos, bitácora)          ├─ CapacitorAdapter (SQLCipher)
                                                                                └─ SqlJsAdapter (web / pruebas)
```

- Todos los servicios reciben `ServiceContext { db, actor }`, verifican permisos con `assertCan` y escriben en la bitácora **dentro de la misma transacción** que el cambio.
- Los catálogos son datos, no código: el código solo conoce claves y códigos inmutables (protegidos con triggers en la base).
- La agregación de reportes se hace en memoria sobre "hechos" desnormalizados, con dimensiones en lista blanca (sin SQL dinámico).

Las decisiones de diseño y sus motivos están en [docs/arquitectura.md](docs/arquitectura.md).

## Requisitos

- **Node.js 20 o superior** (desarrollado con Node 24) y **pnpm 11** (`corepack enable` lo activa con la versión fijada en `package.json`).
- **Para generar el APK:** JDK 21 y Android SDK (platform 36, build-tools). No hace falta Android Studio; basta con las _command-line tools_. La primera compilación descarga unos 1.5 GB de Gradle y dependencias.

## Inicio rápido

```bash
pnpm install
pnpm dev             # http://localhost:5173  (base sql.js persistida en IndexedDB)
```

La versión web sirve para **desarrollo**; el uso real es la app Android.

| Script               | Descripción                                |
| -------------------- | ------------------------------------------ |
| `pnpm dev`           | Servidor de desarrollo con recarga en vivo |
| `pnpm build`         | Typecheck y build de producción en `dist/` |
| `pnpm test`          | Pruebas (Vitest)                           |
| `pnpm test:coverage` | Pruebas con cobertura                      |
| `pnpm typecheck`     | Verificación de tipos                      |
| `pnpm lint`          | ESLint                                     |
| `pnpm format`        | Prettier                                   |
| `pnpm android:sync`  | Build web + `cap sync android`             |

> Usa **pnpm**: el lockfile del proyecto es `pnpm-lock.yaml`. Instalar con npm o yarn genera otro árbol de dependencias.

## Generar el APK

### 1. Ruta del SDK

Crea `android/local.properties` (no se versiona). Usa `/`, porque en `.properties` la `\` es un carácter de escape:

```properties
sdk.dir=C\:/Users/<usuario>/AppData/Local/Android/Sdk
```

### 2. APK de depuración

```bash
pnpm android:sync
cd android
JAVA_HOME="/ruta/al/jdk-21" ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

### 3. APK de producción (firmado)

Crea `android/keystore.properties` (no se versiona) apuntando a tu llave:

```properties
storeFile=C:/ruta/a/clinica-tamiz-release.jks
storePassword=...
keyAlias=clinica-tamiz
keyPassword=...
```

Para generar una llave nueva:

```bash
keytool -genkeypair -v -keystore clinica-tamiz-release.jks -storetype PKCS12 \
  -alias clinica-tamiz -keyalg RSA -keysize 4096 -validity 10000
```

Luego:

```bash
pnpm android:sync
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
```

En cada versión sube `versionCode` y `versionName` en [android/app/build.gradle](android/app/build.gradle).

> **Respalda la llave `.jks` y su contraseña fuera del equipo.** Android solo instala una actualización firmada con la misma llave; si se pierde, la única salida es desinstalar, y eso **borra los datos** del teléfono.

## Pruebas

```bash
pnpm test
```

Incluyen pruebas unitarias, de integración contra SQLite en memoria, de interfaz con Testing Library y **pruebas golden** con los Excel reales. Las golden verifican:

- Las cifras del análisis original.
- La importación de los 293 registros.
- Que reimportar no duplique.
- La ida y vuelta: exportar a "Excel compatible" y volver a importar.

Los Excel originales **no están en el repositorio** (contienen datos de salud de menores), ni tampoco el catálogo real de pediatras. Las pruebas golden necesitan ambos: los Excel en la raíz del proyecto o en la carpeta indicada por `GOLDEN_DIR`, y `src/core/db/seed/catalogos-seed.real.json`. Si falta alguno, se omiten:

```bash
GOLDEN_DIR=/ruta/segura/a/los/excel pnpm test
```

## Privacidad y seguridad

| Medida                         | Implementación                                                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base cifrada                   | SQLCipher; clave aleatoria guardada en el Android Keystore                                                                                                                       |
| Sin red                        | El permiso `INTERNET` se elimina del manifiesto de release                                                                                                                       |
| Bloqueo                        | PIN de 4 a 8 dígitos (PBKDF2-SHA256), al abrir y al volver de segundo plano                                                                                                      |
| Capturas de pantalla           | Bloqueadas con `FLAG_SECURE`                                                                                                                                                     |
| Respaldo en la nube de Android | Desactivado (`allowBackup=false`, `data_extraction_rules`)                                                                                                                       |
| Respaldos                      | AES-256-GCM con clave derivada por PBKDF2-SHA256 (310 000 iteraciones)                                                                                                           |
| Auditoría                      | Bitácora de cada alta, cambio, borrado, importación y restauración                                                                                                               |
| Repositorio                    | `.gitignore` excluye Excel, CSV, bases, respaldos (`.ctbk`), APK y llaves de firma                                                                                               |
| Datos de ejemplo               | Los pediatras del seed versionado son ficticios; el catálogo real de la clínica (`catalogos-seed.real.json`) solo existe en local y, si está presente, la app lo usa al compilar |

## Estructura

```
src/
├── app/            arranque, rutas, layout y providers
├── core/
│   ├── db/         DatabaseAdapter, adaptadores, migraciones, seed
│   ├── auth/       actor, permisos, sesión
│   ├── audit/      bitácora
│   ├── backup/     cifrado, respaldos, configuración portable
│   ├── security/   PIN y pantalla de bloqueo
│   ├── platform/   salida de archivos (web y nativa)
│   ├── settings/   parámetros
│   └── utils/      semanas de la clínica, fechas, normalización, similitud
├── features/       atenciones, pendientes, catalogos, pediatras, reportes,
│                   importacion, dashboard, admin
├── shared/         componentes de UI y hooks
└── test-utils/     base en memoria y render con providers
tests/golden/       pruebas con los Excel reales (opcionales)
android/            proyecto nativo (Capacitor 8) y plugin SaveFile
docs/               plan, arquitectura, manual de uso y capturas
```

## Documentación

| Documento                                                                            | Para quién                                               |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| [docs/Manual-de-uso-App-Clinica-Tamiz.pdf](docs/Manual-de-uso-App-Clinica-Tamiz.pdf) | Personal de la sucursal: manual paso a paso con capturas |
| [docs/plan-app-clinica-tamiz.md](docs/plan-app-clinica-tamiz.md)                     | Análisis del Excel original y diseño funcional completo  |
| [docs/arquitectura.md](docs/arquitectura.md)                                         | Decisiones técnicas y desviaciones respecto al plan      |
| [CHANGELOG.md](CHANGELOG.md)                                                         | Historial de versiones                                   |

## Flujo de trabajo

- `main`: versiones liberadas, con etiqueta `vX.Y.Z`.
- `develop`: integración.
- `feature/*`, `fix/*`, `docs/*`: una rama por cambio, fusionada en `develop` con `--no-ff`.
- Commits con [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/) en español.

## Estado

- **v1.0.0** publicada en `main`.
- En `develop` está la **1.1.0**:
  - Nombre del usuario al primer inicio.
  - "Guardar como" nativo al exportar.
  - Gráficas legibles en pantalla y en PDF.
  - APK firmado.
  - Manual de uso.
- La 1.1.0 se pasa a `main` cuando termine la prueba en el dispositivo.

## Autor

Desarrollado por **Lorenzo Ramirez Reyes**. [Portafolio](https://lrzrmzr.github.io/portafolio/)

## Licencia

Copyright © 2026 Lorenzo Ramirez Reyes. Todos los derechos reservados.

Software propietario: no se permite copiar, modificar ni distribuir sin autorización por escrito del autor. Consulta [LICENSE](LICENSE).
