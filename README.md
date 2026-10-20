# Clínica Tamiz

App **100 % local** para registrar atenciones de tamiz neonatal, dar seguimiento a estudios pendientes y generar los reportes semanales y mensuales que hoy se arman a mano en Excel. Funciona en Android (Capacitor) y en el navegador; no usa APIs ni servicios externos.

El diseño completo está en [docs/plan-app-clinica-tamiz.md](docs/plan-app-clinica-tamiz.md) y las decisiones de implementación en [docs/arquitectura.md](docs/arquitectura.md).

## Qué incluye

| Área | Funcionalidad |
|---|---|
| Captura | Formulario en botones grandes (§5.1), precarga de estudios por paquete, pendientes sugeridos en < 1 mes, buscador de pediatras con alta rápida y detección de similares, reglas de §5.2 (errores y advertencias con confirmación) |
| Atenciones | Listado por mes/semana con `NUMERO` derivado, búsqueda por folio, edición con historial, borrado lógico con "Deshacer" |
| Pendientes | Lista por antigüedad, completar con fecha y cancelar |
| Reportes | R1–R9 de §6.2 y constructor de tablas cruzadas con favoritos. Exportación a **PDF** (carta), **Excel compatible** (mismas columnas que la tabla mensual, una hoja por semana), Excel y CSV; imprimir y compartir |
| Importador | Asistente para `TABLA MENSUAL *.xlsx`: detecta hojas, normaliza con alias, reconstruye estudios y pendientes, agrupa valores desconocidos y los convierte en alias permanentes; idempotente por folio |
| Administración | Catálogos de sistema protegidos (§9.7), paquetes, estudios, medios, pediatras (fusión), texto libre, alias, parámetros, formato de reportes, datos, seguridad, bitácora, perfil |
| Seguridad | SQLCipher en Android, respaldos cifrados (AES-256-GCM + PBKDF2), respaldos automáticos antes de cambios masivos, PIN de bloqueo, `FLAG_SECURE`, sin Internet en release |
| Identidad | Administrador local sin login, con `Actor`, permisos, `assertCan` y bitácora desde la migración 1 (§9) |

## Requisitos

- Node.js ≥ 20 (probado con 24).
- Para Android: Android Studio (con JDK 21 incluido), Android SDK 36 y unos 3 GB libres para Gradle.

## Uso

```bash
npm install
npm run dev          # http://localhost:5173 (base en IndexedDB del navegador)
npm test             # pruebas (Vitest)
npm run lint && npm run typecheck
npm run build        # dist/
```

### Android

```bash
npm run android:sync   # build web + cap sync
npm run android:open   # abre Android Studio
```

#### Compilar sin Android Studio

Solo hacen falta un JDK 21 y el Android SDK (command-line tools, platform-tools, build-tools). Gradle se descarga solo con el wrapper.

1. `android/local.properties` (no se versiona) con la ruta del SDK. Usa `/`: en `.properties` la `\` es carácter de escape.
   ```properties
   sdk.dir=C\:/Users/<usuario>/AppData/Local/Android/Sdk
   ```
2. Compilar:
   ```bash
   npm run android:sync
   cd android
   JAVA_HOME="C:\ruta\al\jdk-21" ./gradlew assembleDebug
   ```
3. El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. Para instalarlo en un teléfono conectado por USB: `adb install -r` con esa ruta.

La primera compilación descarga unos 1.5 GB (Gradle y dependencias en `~/.gradle`).

#### APK de producción (firmado)

Es el que se instala en el teléfono de la clínica: no es depurable y no tiene permiso de Internet.

1. Crea `android/keystore.properties` (no se versiona):
   ```properties
   storeFile=C:/ruta/a/clinica-tamiz-release.jks
   storePassword=...
   keyAlias=clinica-tamiz
   keyPassword=...
   ```
2. `./gradlew assembleRelease` genera `android/app/build/outputs/apk/release/app-release.apk`.
3. En cada versión nueva, sube `versionCode` (y `versionName`) en `android/app/build.gradle`.

> **Respalda el `.jks` y su contraseña fuera de esta PC.** Android solo instala una actualización firmada con la misma llave. Si la pierdes, la única opción es desinstalar, y eso borra los datos (salvo que haya un respaldo de la app).

## Datos sensibles y pruebas golden

Los Excel originales contienen datos de salud de menores y **no se versionan** (`.gitignore`). Las pruebas golden de `tests/golden` los leen desde la raíz del proyecto, o desde `GOLDEN_DIR`, y se omiten si no están. Con los archivos presentes verifican:
- Las cifras de §11.1.
- La importación de los 293 registros.
- La idempotencia.
- La ida y vuelta: exportar el Excel compatible y volver a importarlo.

## Estructura

```
src/
├── app/            arranque, router, layout, providers
├── core/
│   ├── db/         DatabaseAdapter, sql.js (web/pruebas), Capacitor/SQLCipher, migraciones, seed, volcado
│   ├── auth/       Actor, permisos, AuthProvider, <Can>, <RequirePerm>
│   ├── audit/      bitácora
│   ├── backup/     cifrado, respaldos, respaldos automáticos, configuración portable
│   ├── security/   PIN y pantalla de bloqueo
│   ├── platform/   salida de archivos (web y nativa)
│   ├── settings/   parámetros
│   └── utils/      semanas de la clínica, fechas, normalización, similitud
├── features/       atenciones, pendientes, catalogos, pediatras, reportes, importacion, dashboard, admin
├── shared/         componentes de UI y hooks
└── test-utils/     base en memoria y render con providers
tests/golden/       pruebas con los Excel reales (opcionales)
android/            proyecto nativo (Capacitor 8)
```

## Flujo de trabajo con Git

- `main`: versiones liberadas (etiquetas `vX.Y.Z`).
- `develop`: integración.
- `feature/*`: una rama por fase o funcionalidad, fusionada en `develop` con `--no-ff`.
- Commits en formato *Conventional Commits* (`feat`, `fix`, `docs`, `chore`, `style`…).

