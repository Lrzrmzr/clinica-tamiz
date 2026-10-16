# Plan de desarrollo v2: App local de registro de pacientes (clínica de tamiz)

**Stack:** React + TypeScript + Vite + Capacitor + SQLite (100% local, sin APIs ni servicios externos)
**Base:** este documento reemplaza al plan genérico v1. Conserva su arquitectura (adaptador de BD, migraciones, respaldos, capas) y la concreta para el caso real a partir de los archivos Excel de septiembre y octubre de 2026.
**Archivo complementario:** `catalogos-seed.json` contiene la clasificación de cada campo, las listas cerradas, los catálogos editables y el maestro de pediatras normalizados, con sus alias para el importador de Excel.

---

## 0. Resumen ejecutivo

- La app registra **atenciones de tamiz neonatal**: un registro por bebé atendido, con el paquete o los estudios que se le realizaron, datos sociodemográficos de los padres y el medio por el que llegó.
- Los Excel muestran que hoy **cada hoja es una semana** y cada archivo es un mes, con los mismos campos. La app sustituye esas hojas: se captura una vez y la semana y el mes se calculan solos.
- **No todo es catálogo.** El análisis de patrones de las 23 columnas (§2) da este resultado: 7 columnas usan **listas cerradas** (5 listas, porque madre y padre comparten edad y escolaridad); 2 usan **catálogos editables** (paquete y medio de referencia, más el catálogo de estudios detrás de los indicadores); 1 es un **maestro dinámico** (pediatra); 4 son **datos capturados o texto libre**; y **9 son derivadas**, que hoy se capturan a mano y que la app calcula sola.
- Los campos de selección se escriben de muchas formas (39 maneras de escribir el paquete, 7 la edad y 85 el nombre del pediatra). Capturarlos por selección elimina el problema de raíz.
- Los reportes se generan desde un **motor único**: semanal (eligiendo mes y semana), mensual con desglose por semana, por pediatra, por medio de referencia, de estudios pendientes y un **constructor libre** para cruzar cualquier par de campos. Todos se exportan a **PDF**, se **imprimen**, y se exportan a **Excel con el mismo formato de columnas actual**.
- Incluye un **importador del histórico de Excel** para no empezar en cero.
- **Sin login, con un único usuario administrador** que configura todos los catálogos y parámetros desde la app. Usuario, roles, permisos, auditoría y bitácora existen desde la primera versión, así que pasar a multiusuario o a varios dispositivos solo requiere cambiar el proveedor de identidad (§9).

---

## 1. Análisis de los archivos recibidos

### 1.1 Inventario

| Archivo | Hoja | Contenido | Registros válidos | Rango de fechas |
|---|---|---|---|---|
| TABLA_MENSUAL_SEPTIEMBRE | SEPT 1 | Semana 1 | 41 | 01–04 sep |
| | SEPT 2 | Semana 2 | 49 | 05–11 sep |
| | SEPT 3 | Semana 3 | 34 | 12–17 sep (incluye fecha errónea 14-jun) |
| | SEP 4 | Semanas 4 y 5 juntas | 70 | 19–29 sep |
| | Hoja2 | Tabla dinámica: conteo por pediatra (16 registros, aparentemente de SEPT 1) | — | — |
| TABLA_MENSUAL_OCTUBRE | SEM 1 | Semana 1 | 13 | 01–02 oct (incluye fechas erróneas 02-sep) |
| | SEM 2 | Semana 2 | 60 | 03–09 oct |
| | SEM 3 | Semana 3 (en curso) | 26 | 10–13 oct |
| **Total** | | | **293** | |

### 1.2 Columnas

Septiembre usa 23 columnas. Octubre usa 20, porque **eliminó `CONTEO`, `PENDIENTE` y `FECHA DE CONT`**. Esto indica que el control de estudios pendientes se dejó de llevar en Excel, aunque la información sigue siendo útil. La app lo recupera sin trabajo extra (ver §5.3).

| Columna Excel | Significado inferido | Tipo | Observaciones |
|---|---|---|---|
| FECHA | Fecha de atención | Fecha | Sin hora |
| NUMERO | Consecutivo dentro del mes | Entero | Reinicia cada mes; hay un duplicado (oct, n.º 10) |
| FOLIO | Folio global consecutivo | Entero | Continúa entre meses (3046 → 3358); salto 3250 → 3260 entre sep y oct |
| GENERO | Sexo del bebé | Catálogo | M / F |
| EDAD | Rango de edad del bebé | Catálogo | 3 rangos, 7 formas de escribirlos |
| PAQUETE | Paquete o estudios contratados | Catálogo | 39 variantes de texto |
| CONTEO | Estudios realizados en la visita | Entero (derivado) | Solo septiembre |
| PENDIENTE | Estudios que quedaron pendientes | Entero (derivado) | Solo septiembre |
| FECHA DE CONT | Pendientes completados (probable) | Entero | Solo septiembre; casi siempre 0 |
| META | Tamiz metabólico | Catálogo | 0, MB (básico), MA (ampliado), MAP (ampliado plus) |
| CARDIO / AUDI / VISUAL / CADERA | Estudio realizado (1) o no (0) | Booleano | |
| MAMA | Rango de edad de la madre | Catálogo | |
| ESCOLARIDAD | Escolaridad de la madre | Catálogo | |
| PAPA | Rango de edad del padre | Catálogo | `0` = no proporcionado (16 casos) |
| ESCOLARDAD 2 | Escolaridad del padre | Catálogo | `0` = no proporcionado |
| INSTITUCION | Tipo de institución (pública/privada) | Catálogo | Se asume el lugar de nacimiento; **confirmar** |
| REFERIDO | Medio por el que llegó | Catálogo | |
| PEDIATRA | Pediatra que refirió | Catálogo dinámico | Solo cuando REFERIDO = PEDIATRA; 85 escrituras distintas |
| ZONA | Zona de residencia | Texto/catálogo | 2 de 293 capturados |
| CONTACTO | Teléfono | Texto | 2 de 293 capturados |

### 1.3 Composición de paquetes (inferida de los datos)

Los indicadores de estudio por registro permiten deducir qué incluye cada paquete:

| Paquete | Estudios | Evidencia | Estado |
|---|---|---|---|
| Paquete 2 | Visual + Cadera | 32 de 33 registros | Confirmado por datos |
| Paquete 4 | Cardio + Auditivo + Visual + Cadera | 96 registros completos; en bebés < 1 mes se hacen cardio y auditivo y quedan 2 pendientes | Confirmado por datos |
| Paquete 4 + MA | Paquete 4 + Metabólico ampliado | 6 registros | Confirmar |
| Paquete 5 | Paquete 4 + Metabólico básico | 12 registros con cardio, auditivo y MB, más 2 pendientes | Confirmar |
| Paquete prematuro | Cardio + Auditivo + Cadera | 16 de 17 registros con datos (1 trae visual en lugar de cadera) | **Confirmar** |
| Individual / combinado | Cualquier combinación de estudios | 19 textos distintos ("TAMIZ AUDITIVO + T CADERA", "AUDITIVO + MA", etc.) | Se modela como selección libre |

> **Hallazgo clave:** en bebés de menos de un mes, el Paquete 4 se divide en dos visitas: cardio y auditivo primero, visual y cadera después. Por eso existía la columna PENDIENTE. La app lleva ese seguimiento por estudio (§5.3).

### 1.4 Problemas de calidad detectados

Los resolverán las validaciones del formulario y la limpieza del importador.

| # | Problema | Ejemplo | Solución en la app |
|---|---|---|---|
| 1 | Espacios y mayúsculas inconsistentes | `'PAQUETE 4'` vs `'PAQUETE 4 '` | Catálogos con selección, no texto libre |
| 2 | Abreviaturas | `PUB`, `PRIV`, `PAQ 4`, `T CADERA` | Catálogos + alias en el importador |
| 3 | Fechas fuera del mes | 9 registros del 14-jun en sept; 3 del 02-sep en oct | Advertencia si la fecha está a más de 7 días de hoy o en otro mes que el último registro |
| 4 | Consecutivo duplicado | Oct n.º 10 repetido (folios 3269 y 3270) | `NUMERO` calculado automáticamente |
| 5 | Registros sin estudios marcados | 10 registros de oct (folios 3323–3332) | Los estudios se precargan desde el paquete |
| 6 | Valores tipográficos | `META = 2`, `CARDIO = "0'"` | Casillas, no texto |
| 7 | Pediatra omitido | 11 registros con REFERIDO = PEDIATRA sin nombre | Pediatra obligatorio cuando el medio es Pediatra (con opción "No recuerda") |
| 8 | Mismo pediatra escrito de varias formas | `DR SERGIO MEDRANO`, `DR SERGIO OCTAVIO MEDRANO`, `DR MEDRANO`… | Catálogo de pediatras con alta rápida y búsqueda |
| 9 | Título incorrecto | `DR XIMENA NAVARRETE`, `DR LETICIA ROBLEDO` | Título (Dr./Dra.) como campo separado |
| 10 | Dato del padre como `0` | 16 registros | Opción explícita "No proporcionado" |
| 11 | Filas vacías o incompletas al final de hoja | Folios 3245, 3248, 3249 con solo fecha | El importador las reporta y no las importa |
| 12 | Semanas mezcladas | SEP 4 contiene dos semanas | La semana se calcula; no depende de hojas |

---

## 2. Clasificación de campos: qué es catálogo y qué no

No todas las columnas del Excel deben convertirse en catálogo. Que un campo tenga pocos valores repetidos no basta: hay que ver **si su conjunto de valores es cerrado o abierto, si crece con el uso, quién lo cambiaría y si es un dato capturado o calculado**. Cada campo se clasificó con las métricas medidas sobre los 293 registros.

### 2.1 Criterios

| Tipo | Cuándo aplica | Implementación | Edición por el administrador (§9) |
|---|---|---|---|
| **Lista cerrada** (catálogo de sistema, *protegido*) | Conjunto pequeño y cerrado *por definición*; un cambio mal hecho rompería la comparación con el histórico | Tabla genérica `catalogo_items` con **nivel de protección alto** | Sí, con salvaguardas: código inmutable, no se borra si está en uso, advertencia de impacto, cambios registrados en bitácora |
| **Catálogo editable** (catálogo de operación) | Conjunto pequeño que **la clínica decide por negocio** y puede cambiar (nuevo paquete, nuevo canal de publicidad) | Tabla propia + pantalla de administración; desactivar en lugar de borrar | Sí, libre: alta, edición, orden, activar y desactivar |
| **Maestro dinámico** | Alta cardinalidad, **crece con el uso**, cola larga de valores que aparecen una sola vez | Tabla propia con búsqueda, alta rápida desde el formulario y fusión de duplicados | Sí, desde el formulario y desde administración (fusión, edición) |
| **Texto libre** | Valor único por registro, o patrón todavía no establecido | Columna `TEXT` con validación de formato y, si conviene, autocompletado con valores previos | Limpieza: unificar variantes y **promover a catálogo** cuando surja un patrón |
| **Dato capturado (número / fecha)** | Valor propio del registro | Columna tipada | Parámetros (p. ej., folio siguiente) |
| **Derivado** | Se puede calcular a partir de otros datos | **No se captura ni se almacena**; se calcula en consultas y exportaciones | No se edita; solo se configura cómo se exporta (§6.5) |

> La clasificación ya no decide *si* el administrador puede editar, sino **cómo** (con qué salvaguardas). Todo es configurable desde la app, pero lo que puede romper el histórico va protegido.

### 2.2 Métricas por columna y clasificación resultante

*Lleno* = % de registros con valor. *Crudos* = textos distintos tal como están escritos. *Reales* = valores distintos tras normalizar (mayúsculas, espacios, abreviaturas, alias). *1 vez* = valores reales que aparecen en un solo registro.

| Columna | Lleno | Crudos | Reales | 1 vez | Patrón observado | Clasificación |
|---|---|---|---|---|---|---|
| FECHA | 100% | 33 | 33 | 0 | Fecha de calendario | **Dato capturado** (fecha) |
| NUMERO | 100% | 194 | 194 | — | Consecutivo que reinicia cada mes; tiene duplicados | **Derivado** (orden dentro del mes) |
| FOLIO | 100% | 293 | 293 | 293 | Único y consecutivo entre meses, con huecos (3169→3177, 3250→3260…) | **Dato capturado** (entero único, sugerido automáticamente) |
| GENERO | 100% | 2 | 2 | 0 | M / F | **Lista cerrada** |
| EDAD | 100% | 7 | 3 | 0 | Rangos de una magnitud continua (edad del bebé) | **Lista cerrada** (rangos fijos) |
| PAQUETE | 100% | 38 | 27 | 11 | 5 paquetes reales; los otros 22 textos son **combinaciones de estudios** escritas a mano | **Catálogo editable** (paquetes) + **derivado** (etiqueta de combinaciones) |
| CONTEO | 100%* | 4 | 4 | — | Número de estudios hechos en la visita | **Derivado** |
| PENDIENTE | 100%* | 3 | 3 | — | Número de estudios por hacer | **Derivado** |
| FECHA DE CONT | 99%* | 2 | 2 | — | Siempre 0 o 2; no es una fecha | **Derivado** (pendientes completados) |
| META | 97% | 6 | 4 | — | Ninguno / MB / MA / MAP: indica qué estudio metabólico se hizo | **Derivado** de los estudios de la atención |
| CARDIO, AUDI, VISUAL, CADERA | 97% | 2–3 | 2 | — | Indicadores 0/1 | **Derivado** de los estudios de la atención |
| MAMA / PAPA | 100% | 7 / 8 | 4 / 5 | 0 | Rangos de edad; `0` en el padre = sin dato | **Lista cerrada** (rangos fijos + "No proporcionado") |
| ESCOLARIDAD / ESCOLARDAD 2 | 100% | 13 / 14 | 8 / 9 | 1 | Niveles educativos ordenados; misma lista para madre y padre | **Lista cerrada** (ordinal, compartida) |
| INSTITUCION | 100% | 5 | 2 | 0 | Público / Privado | **Lista cerrada** |
| REFERIDO | 100% | 13 | 10 | 2 | 9 canales en septiembre; en octubre ninguno nuevo, pero aparecen canales esporádicos (ChatGPT, folleto) | **Catálogo editable** + opción "Otro" con texto |
| PEDIATRA | 43%** | 85 | 64 | **45 (70%)** | Lista abierta: 10, 8, 3, 23, 2, 13 y 5 nombres nuevos por semana; el más frecuente apenas suma 4% | **Maestro dinámico** |
| ZONA | 0.7% | 2 | 2 | 2 | Casi nunca se captura; no hay patrón | **Texto libre** con autocompletado (no catálogo por ahora) |
| CONTACTO | 0.7% | 2 | 2 | 2 | Teléfono, único por familia | **Texto libre validado** (10 dígitos) |

\* Solo en los 194 registros de septiembre (octubre ya no tiene la columna).
\*\* Solo aplica cuando REFERIDO = Pediatra (135 registros); en 11 de ellos falta el nombre.

### 2.3 Conclusiones del análisis

- **Solo 3 conjuntos son catálogos de operación** (paquetes, estudios y medios de referencia), con tabla y edición libre. Pediatras es un *maestro*: también es tabla, pero se alimenta desde la captura. Las listas cerradas comparten una tabla genérica con protección.
- **5 campos son listas cerradas** (género, edad del bebé, edad de los padres, escolaridad e institución). El administrador puede editarlas, pero con protección: si cambiara "26 a 30" por "25 a 30" en el mismo registro, los 93 registros históricos cambiarían de significado sin que nadie lo note. Por eso la app **no permite cambiar el código** y, al editar la etiqueta de un rango, propone la forma correcta: crear el valor nuevo y desactivar el anterior.
- **9 columnas del Excel son derivadas** (NUMERO, CONTEO, PENDIENTE, FECHA DE CONT, META, CARDIO, AUDI, VISUAL y CADERA), además de la etiqueta de los paquetes combinados. Hoy se capturan a mano, y de ahí salen muchos de los errores de §1.4. En la app no se capturan; solo se reconstruyen al exportar a Excel.
- **PAQUETE mezcla dos cosas.** Los 22 textos como "TAMIZ AUDITIVO + T CADERA" no son paquetes, sino estudios sueltos combinados. Si cada combinación fuera un elemento de catálogo, este crecería sin control. Se modelan como "Individual / combinado" más la selección de estudios.
- **ZONA y CONTACTO no son catálogos.** Hacerlos catálogo ahora sería diseñar sobre 2 datos. Si la zona empieza a capturarse, en unos meses se reevalúa con datos reales (ver §14: código postal).

### 2.4 Listas cerradas (catálogos de sistema, protegidos)

Se guardan en la tabla genérica `catalogo_items` (§3.2) y se administran desde **Administración → Catálogos** con las reglas de protección de §9.7. El código conserva solo las **claves de catálogo**, nunca los valores, para que el administrador pueda agregarlos o renombrarlos sin publicar una versión nueva:

```ts
// src/core/domain/catalogos.ts
export const CATALOGOS_SISTEMA = {
  genero:              { nombre: 'Género',                   proteccion: 'alta', permiteAgregar: false },
  rango_edad_paciente: { nombre: 'Rango de edad del bebé',   proteccion: 'alta', permiteAgregar: true  },
  rango_edad_padres:   { nombre: 'Rango de edad de padres',  proteccion: 'alta', permiteAgregar: true  },
  escolaridad:         { nombre: 'Escolaridad',              proteccion: 'alta', permiteAgregar: true  },
  institucion:         { nombre: 'Institución',              proteccion: 'alta', permiteAgregar: true  },
} as const;
export type CatalogoSistema = keyof typeof CATALOGOS_SISTEMA;
```

Los valores como "No proporcionado" se marcan con `sistema = 1`: el administrador puede renombrarlos, pero no desactivarlos ni borrarlos, porque las reglas del formulario dependen de ellos.

**Género**

| Código | Etiqueta | Frecuencia |
|---|---|---|
| M | Masculino | 158 |
| F | Femenino | 135 |

**Rango de edad del paciente**

| Código | Etiqueta | Frecuencia | Variantes encontradas |
|---|---|---|---|
| LT1M | < 1 mes | 83 | `< 1 MES`, `<1 MES`, `< 1MES` |
| 1_3M | 1 a 3 meses | 159 | `1-3 MESES`, `1- 3 MESES` |
| 3_6M | 3 a 6 meses | 51 | `3-6 MESES` |

**Rango de edad de madre y padre**

| Código | Etiqueta | Madre | Padre |
|---|---|---|---|
| LT18 | Menor de 18 | 8 | 4 |
| 19_25 | 19 a 25 | 69 | 55 |
| 26_30 | 26 a 30 | 93 | 67 |
| GT30 | Mayor de 30 | 123 | 151 |
| ND | No proporcionado | 0 | 16 |

> Los rangos actuales no cubren exactamente los 18 años (`<18` y `19-25`). Se sugiere definir `≤ 18` o `18 a 25` (ver §14).

**Escolaridad (madre y padre)**

| Código | Etiqueta | Madre | Padre |
|---|---|---|---|
| PRIM | Primaria | 2 | 3 |
| SEC | Secundaria | 18 | 38 |
| PREP | Preparatoria | 99 | 108 |
| TEC | Técnico | 0 | 5 |
| LIC | Licenciatura | 157 | 114 |
| MAE | Maestría | 10 | 5 |
| POS | Posgrado (sin especificar) | 6 | 3 |
| DOC | Doctorado | 1 | 1 |
| ND | No proporcionado | 0 | 16 |

> "Posgrado" se traslapa con Maestría y Doctorado. Se conserva para el histórico, pero se sugiere ocultarlo en capturas nuevas (bandera `solo_historico`, que el administrador puede activar).

**Institución**

| Código | Etiqueta | Frecuencia | Variantes |
|---|---|---|---|
| PUB | Público | 144 | `PUBLICO`, `PUB` |
| PRIV | Privado | 149 | `PRIVADO`, `PRIV` |

### 2.5 Catálogos editables (catálogos de operación)

**Medio de referencia**

| Código | Etiqueta | Frecuencia | Variantes | Regla |
|---|---|---|---|---|
| PED | Pediatra | 135 | `PEDIATRA` | Exige elegir pediatra |
| FB | Facebook | 113 | `FACEBOOK` | |
| FAM | Familiar / conocido | 19 | `FAMILIAR` | |
| LONA | Lona | 12 | `LONA`, `LONAS` | |
| IG | Instagram | 7 | `INSTAGRAM` | |
| WA | WhatsApp | 3 | `WHATSAPP` | |
| GOO | Google | 2 | `GOOGLE` | |
| IA | ChatGPT / asistente IA | 1 | `CHAT GPT` | |
| FOLL | Folleto | 1 | `FOLLETO` | |
| OTRO | Otro | 0 | — | Habilita campo de texto |

**Estudios**

| Código | Estudio | Columna Excel | Grupo |
|---|---|---|---|
| CARDIO | Tamiz cardiológico | CARDIO | — |
| AUDI | Tamiz auditivo | AUDI | — |
| VISUAL | Tamiz visual | VISUAL | — |
| CADERA | Tamiz de cadera | CADERA | — |
| MB | Metabólico básico | META | Metabólico (excluyentes) |
| MA | Metabólico ampliado | META | Metabólico (excluyentes) |
| MAP | Metabólico ampliado plus | META | Metabólico (excluyentes) |

Los tres metabólicos son mutuamente excluyentes en un registro, porque en Excel comparten la columna META.

**Paquetes:** ver tabla §1.3. Cada paquete tiene una relación N:M con estudios (`paquete_estudios`), editable desde Administración. Si cambia el precio o la composición, el histórico no se altera, porque cada registro guarda sus estudios propios.

### 2.6 Maestro dinámico: pediatras

No se administra como lista fija: crece unos 5 a 20 nombres por semana y el 70% aparece una sola vez. Por eso la captura debe poder darlos de alta sin salir del formulario. De **85 escrituras distintas** se obtienen **61 pediatras normalizados** más 3 valores especiales. Los más frecuentes:

| Pediatra | Registros | Variantes unificadas |
|---|---|---|
| Dr. Sergio Octavio Medrano | 11 | `DR SERGIO MEDRANO`, `DR SERGIO  MEDRANO`, `DR SERGIO OCTAVIO`, `DR MEDRANO` |
| Dra. Brenda Olivas | 9 | `DR BRENDA OLIVAS` |
| Dra. Ximena Navarrete | 8 | `DR XIMENA NAVARRETE` |
| Dra. Jazmín Cárdenas | 8 | `DRA JAZMIN  CARDENAS` |
| Dra. Ana del Rocío | 7 | — |
| Dra. Leticia Robledo | 6 | `DR LETICIA ROBLEDO`, `LETICIA ROBLEDO` |
| Dra. Lorena Lara | 5 | — |
| Dr. Bustamante | 3 | — |

**Unificaciones que requieren confirmación** (marcadas con `revisar` en el JSON):

| Propuesta | Duda |
|---|---|
| Rigoberto ← Rigoverto | Ortografía |
| Mireya Cárdenas ← Mireia Cárdenas | Ortografía |
| Gabriela Ornelas ← Dra. Ornelas | ¿Misma persona? |
| Adriana Ochoa ← Dra. Adriana | ¿Misma persona? |
| Beatriz Salgado ← Dra. Beatriz | ¿Misma persona? |
| Ulisis Zamarripa | ¿"Ulises"? |
| Lorena Lara / Lorena Leticia / Leticia Lara | ¿Una, dos o tres personas? |

**Valores especiales:** `No recuerda` (1), `Referido por clínica u hospital` (1) y `D`, un dato inválido que se descarta (1).

El catálogo de pediatras permite **alta rápida desde el formulario** (escribir el nombre y elegir "Agregar"), con detección de similares para evitar duplicados: si se escribe "Sergio Medrano", la app sugiere "Dr. Sergio Octavio Medrano".

### 2.7 Campos que no son catálogo

| Campo | Tipo | Regla |
|---|---|---|
| Fecha | Fecha `YYYY-MM-DD` | Por defecto hoy; no futura |
| Folio | Entero único | Sugerido como `máximo + 1`; editable porque hay huecos legítimos (folios cancelados) |
| Zona | Texto libre (máx. 60) | Autocompletado con los valores ya capturados (`SELECT DISTINCT`) para no generar variantes. Si llega a usarse de forma constante, se reevalúa como catálogo |
| Contacto | Texto validado | 10 dígitos; solo números |
| Medio "Otro" | Texto libre (máx. 80) | Solo visible si el medio es "Otro". En el reporte de medios, los textos repetidos se señalan como candidatos a nuevo medio en el catálogo |
| Notas | Texto libre (máx. 500) | Opcional |

### 2.8 Campos derivados (no se capturan)

| Columna Excel | Cómo se obtiene |
|---|---|
| NUMERO | `ROW_NUMBER() OVER (PARTITION BY strftime('%Y-%m', fecha) ORDER BY fecha, folio)` |
| CONTEO | `COUNT(*)` de estudios con `estado = 'realizado'` y sin `fecha_realizado` posterior (hechos en la visita) |
| PENDIENTE | `COUNT(*)` de estudios con `estado = 'pendiente'` |
| FECHA DE CONT | `COUNT(*)` de estudios completados después (`fecha_realizado` no nula) |
| CARDIO, AUDI, VISUAL, CADERA | `1` si la atención incluye ese estudio |
| META | Código del estudio del grupo metabólico incluido (`MB`, `MA`, `MAP`) o `0` |
| PAQUETE (combinaciones) | En "Individual / combinado": `'TAMIZ ' || group_concat(estudio)`, p. ej. `TAMIZ AUDITIVO + CADERA` |
| Semana / mes | Calculados desde la fecha con la regla de §4 |

---

## 3. Modelo de datos

### 3.1 Diagrama

```
Catálogos de sistema (protegidos)     Catálogos de operación           Maestro
─────────────────────────────────     ──────────────────────           ───────
catalogos ─< catalogo_items            paquetes ─< paquete_estudios >─ estudios      pediatras
   (genero, rangos, escolaridad,          │                                │              │
    institucion)                          │      medios_referencia         │              │
          │                               │             │                  │              │
          └───────────────────────── atenciones ────────┴────────< atencion_estudios      │
                                          └─────────────────────────────────────────────────┘

Identidad y auditoría (§9): usuarios ─< usuario_roles >─ roles ─< rol_permisos   ·   bitacora
Toda tabla de negocio lleva created_by / updated_by → usuarios.id
```

### 3.2 Esquema SQL (migración `001_initial`)

**Columnas de auditoría comunes.** Todas las tablas de negocio y catálogos incluyen este bloque. Hoy `created_by` y `updated_by` siempre valen el id del administrador local; cuando haya varios usuarios no habrá que migrar datos (§9).

```sql
  created_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL REFERENCES usuarios(id),
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL REFERENCES usuarios(id)
```

```sql
-- ── Catálogos de sistema (listas cerradas, protegidas) ─────────────────────
CREATE TABLE catalogos (
  key              TEXT PRIMARY KEY,      -- 'genero' | 'rango_edad_paciente' | ...
  nombre           TEXT NOT NULL,
  proteccion       TEXT NOT NULL CHECK (proteccion IN ('alta','normal')),
  permite_agregar  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE catalogo_items (
  id              TEXT PRIMARY KEY,
  catalogo        TEXT NOT NULL REFERENCES catalogos(key),
  code            TEXT NOT NULL,          -- inmutable una vez creado
  label           TEXT NOT NULL,          -- editable
  export_label    TEXT,                   -- texto en Excel compatible (p. ej. '1-3 MESES')
  sort_order      INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  solo_historico  INTEGER NOT NULL DEFAULT 0,  -- visible en reportes, oculto en captura
  sistema         INTEGER NOT NULL DEFAULT 0,  -- 1 = no se puede desactivar ni borrar (p. ej. 'ND')
  /* auditoría */
  UNIQUE (catalogo, code),
  UNIQUE (catalogo, id)                   -- permite FK compuesta (catalogo, id) desde atenciones
);

-- ── Catálogos de operación ─────────────────────────────────────────────────
CREATE TABLE medios_referencia (
  id                TEXT PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,   -- PED, FB, IG, WA, GOO, IA, FAM, LONA, FOLL, OTRO
  label             TEXT NOT NULL,
  export_label      TEXT,
  requiere_pediatra INTEGER NOT NULL DEFAULT 0,
  requiere_texto    INTEGER NOT NULL DEFAULT 0,  -- 1 para "Otro"
  sort_order        INTEGER NOT NULL,
  active            INTEGER NOT NULL DEFAULT 1
  /* auditoría */
);

CREATE TABLE estudios (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,   -- CARDIO, AUDI, VISUAL, CADERA, MB, MA, MAP
  label       TEXT NOT NULL,
  grupo       TEXT,                   -- 'METABOLICO' => excluyentes entre sí
  excel_col   TEXT NOT NULL,          -- columna destino en exportación compatible
  sort_order  INTEGER NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1
  /* auditoría */
);

CREATE TABLE paquetes (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,
  label           TEXT NOT NULL,
  export_label    TEXT,
  seleccion_libre INTEGER NOT NULL DEFAULT 0,  -- 1 = "Individual / combinado"
  sort_order      INTEGER NOT NULL,
  active          INTEGER NOT NULL DEFAULT 1
  /* auditoría */
);

CREATE TABLE paquete_estudios (
  paquete_id  TEXT NOT NULL REFERENCES paquetes(id),
  estudio_id  TEXT NOT NULL REFERENCES estudios(id),
  PRIMARY KEY (paquete_id, estudio_id)
);

-- ── Maestro dinámico ───────────────────────────────────────────────────────
CREATE TABLE pediatras (
  id           TEXT PRIMARY KEY,
  titulo       TEXT NOT NULL CHECK (titulo IN ('Dr','Dra')),
  nombre       TEXT NOT NULL,
  nombre_norm  TEXT NOT NULL,          -- para búsqueda y detección de duplicados
  especial     TEXT,                   -- 'NO_RECUERDA' | 'CLINICA' | NULL
  telefono     TEXT,
  notas        TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  fusionado_en TEXT REFERENCES pediatras(id)  -- si se fusionó, apunta al registro que quedó
  /* auditoría */
);
CREATE INDEX idx_pediatras_norm ON pediatras(nombre_norm);

-- Alias para el importador de Excel (de texto crudo a id)
CREATE TABLE import_aliases (
  campo       TEXT NOT NULL,          -- 'genero' | 'escolaridad' | 'paquete' | 'pediatra' | ...
  alias_norm  TEXT NOT NULL,          -- normalizado: mayúsculas, sin acentos ni dobles espacios
  valor_id    TEXT NOT NULL,          -- id de catalogo_items, paquetes, medios o pediatras
  PRIMARY KEY (campo, alias_norm)
);

-- ── Registro principal ─────────────────────────────────────────────────────
CREATE TABLE atenciones (
  id                     TEXT PRIMARY KEY,
  folio                  INTEGER NOT NULL UNIQUE,
  fecha                  TEXT NOT NULL,       -- 'YYYY-MM-DD' (fecha local, sin hora)

  -- Catálogos de sistema: FK compuesta (catálogo fijo, id) para garantizar
  -- que, por ejemplo, genero_id solo pueda apuntar a un ítem del catálogo 'genero'
  genero_cat             TEXT NOT NULL DEFAULT 'genero'              CHECK (genero_cat = 'genero'),
  genero_id              TEXT NOT NULL,
  rango_edad_cat         TEXT NOT NULL DEFAULT 'rango_edad_paciente' CHECK (rango_edad_cat = 'rango_edad_paciente'),
  rango_edad_id          TEXT NOT NULL,
  madre_rango_edad_id    TEXT NOT NULL,
  madre_escolaridad_id   TEXT NOT NULL,
  padre_rango_edad_id    TEXT NOT NULL,       -- puede ser el ítem 'ND'
  padre_escolaridad_id   TEXT NOT NULL,
  institucion_id         TEXT NOT NULL,
  -- (el mismo patrón *_cat + FK compuesta se repite para los cinco campos de padres e institución)
  FOREIGN KEY (genero_cat, genero_id)         REFERENCES catalogo_items(catalogo, id),
  FOREIGN KEY (rango_edad_cat, rango_edad_id) REFERENCES catalogo_items(catalogo, id),

  -- Catálogos de operación y maestro
  paquete_id             TEXT NOT NULL REFERENCES paquetes(id),
  medio_referencia_id    TEXT NOT NULL REFERENCES medios_referencia(id),
  pediatra_id            TEXT REFERENCES pediatras(id),

  -- Texto libre
  medio_referencia_otro  TEXT,
  zona                   TEXT,
  contacto               TEXT CHECK (contacto IS NULL OR length(contacto) = 10),
  notas                  TEXT,

  origen                 TEXT NOT NULL DEFAULT 'captura',  -- 'captura' | 'importacion'
  origen_ref             TEXT,                -- archivo|hoja|fila si vino de Excel
  device_id              TEXT NOT NULL,       -- dispositivo donde se creó (preparación para sincronizar)
  deleted_at             TEXT,
  deleted_by             TEXT REFERENCES usuarios(id)
  /* auditoría */
);
CREATE INDEX idx_atenciones_fecha    ON atenciones(fecha);
CREATE INDEX idx_atenciones_paquete  ON atenciones(paquete_id);
CREATE INDEX idx_atenciones_pediatra ON atenciones(pediatra_id);
CREATE INDEX idx_atenciones_medio    ON atenciones(medio_referencia_id);
CREATE INDEX idx_atenciones_updated  ON atenciones(updated_at);   -- para sincronización futura

CREATE TABLE atencion_estudios (
  atencion_id     TEXT NOT NULL REFERENCES atenciones(id),
  estudio_id      TEXT NOT NULL REFERENCES estudios(id),
  estado          TEXT NOT NULL CHECK (estado IN ('realizado','pendiente','cancelado')),
  fecha_realizado TEXT,                -- se llena al completar un pendiente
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
-- claves: 'semana.inicio' = '6' (sábado), 'folio.siguiente', 'clinica.nombre', 'clinica.logo',
--         'validacion.dias_antiguedad' = '7', 'pendientes.sugerir_menor_1_mes' = '1', ...

-- Las tablas de identidad, permisos y bitácora se definen en §9.3 (misma migración).
```

### 3.3 Decisiones de modelado

| Decisión | Motivo |
|---|---|
| **`NUMERO` no se almacena; se calcula** con `ROW_NUMBER() OVER (PARTITION BY mes ORDER BY fecha, folio)` | Elimina duplicados y huecos. Si la clínica necesita el número impreso fijo, se cambia a columna almacenada con una migración. |
| **`FOLIO` sí se almacena**, único, autoincrementado desde `folio.siguiente` y editable | Parece corresponder a un documento físico o recibo; continúa entre meses. |
| **Estudios por registro, no solo el paquete** | Permite pendientes, excepciones (paquete con un estudio no realizado) y estadísticas por estudio aunque cambie la composición del paquete. |
| `CONTEO`, `PENDIENTE` y `FECHA DE CONT` son **derivados** | `conteo = count(estado='realizado' en la visita)`, `pendiente = count(estado='pendiente')`. |
| Listas cerradas en **tabla genérica `catalogo_items`** con nivel de protección | El administrador debe poder configurarlas (§9), pero con salvaguardas. Se guarda el **id** en la atención: renombrar una etiqueta no toca los registros. |
| **FK compuesta `(catalogo, id)`** | Con una tabla genérica, una FK simple permitiría guardar por error un ítem de "escolaridad" en `genero_id`. La FK compuesta lo impide en la propia BD. |
| `code` inmutable; `label` y `export_label` editables | Los reportes, el importador y la exportación compatible se apoyan en el código; las etiquetas son de presentación. |
| Tablas propias para paquetes, estudios, medios y pediatras | Tienen atributos y relaciones propias (composición, grupo excluyente, reglas de pediatra, fusión). |
| Zona como texto con autocompletado | Con 2 datos de 293 no hay base para definir un catálogo. El administrador puede **promoverla a catálogo** cuando haya un patrón (§9.6). |
| Desactivar en lugar de borrar | Un valor desactivado deja de ofrecerse en captura, pero el histórico sigue siendo válido. El borrado físico solo se permite si el valor **nunca se usó**. |
| Auditoría (`created_by`, `updated_by`) y `device_id` **desde la migración 1** | Agregarlos después obligaría a rellenar datos históricos con valores inventados. Hoy cuestan casi nada (§9). |
| `fecha` como `YYYY-MM-DD` local | Es una fecha de calendario de la clínica; guardar UTC causaría corrimientos de día al agrupar por semana. |

---

## 4. Definición de semana y mes

Las hojas actuales siguen este patrón:

- Septiembre 2026: S1 = mar 1 a vie 4; S2 = sáb 5 a vie 11; S3 = sáb 12 a vie 18 …
- Octubre 2026: S1 = jue 1 a vie 2; S2 = sáb 3 a vie 9; S3 = sáb 10 …

**Regla:** la semana de la clínica va de **sábado a viernes**, y la semana 1 de cada mes empieza el día 1 y termina el primer viernes. Las semanas se cortan en el fin de mes, así que **cada semana pertenece a un solo mes**.

```ts
// src/core/utils/weeks.ts  (pad/iso: helpers de formato 'YYYY-MM-DD')
export interface ClinicWeek { month: string; index: number; from: string; to: string }

/** Semanas de un mes según el día de inicio configurado (6 = sábado). */
export function weeksOfMonth(year: number, month: number, weekStart = 6): ClinicWeek[] {
  const weeks: ClinicWeek[] = [];
  const last = new Date(year, month, 0).getDate();
  let from = 1;
  for (let d = 1; d <= last; d++) {
    const dow = new Date(year, month - 1, d).getDay();
    const isWeekEnd = (dow + 1) % 7 === weekStart || d === last; // día anterior al inicio
    if (isWeekEnd) {
      weeks.push({ month: `${year}-${pad(month)}`, index: weeks.length + 1,
                   from: iso(year, month, from), to: iso(year, month, d) });
      from = d + 1;
    }
  }
  return weeks;
}
```

- El día de inicio es **configurable** en Administración → Parámetros (`semana.inicio`), por si la clínica decide cambiar a lunes–domingo.
- Caso borde: octubre 2026 termina en sábado 31, lo que produce una **semana 6 de un solo día**. Parámetros incluye la opción "Unir semana final menor a N días con la anterior" (por defecto: desactivada; **confirmar con la clínica**).
- Pruebas unitarias obligatorias: septiembre y octubre de 2026 deben producir exactamente los rangos de las hojas actuales.

---

## 5. Formulario de registro

### 5.1 Flujo de captura (pantalla "Nueva atención")

Pensado para capturar en menos de 30 segundos y con una mano:

1. **Fecha** (por defecto hoy) y **folio** (sugerido: siguiente disponible; editable).
2. **Bebé:** género (2 botones grandes) y rango de edad (3 botones).
3. **Paquete:** botones con los paquetes activos. Al elegir uno, se **precargan sus estudios**.
4. **Estudios:** casillas con estado por estudio. Por defecto *Realizado*; un toque cambia a *Pendiente*. En "Individual / combinado" se eligen libremente. Si el bebé tiene menos de un mes y el paquete incluye visual o cadera, se sugiere marcarlos como pendientes (configurable, porque así lo hace hoy la clínica).
5. **Madre:** rango de edad y escolaridad.
6. **Padre:** rango de edad y escolaridad, con botón **"No proporcionado"** que llena ambos.
7. **Institución:** Público / Privado.
8. **¿Cómo se enteró?** Medio de referencia. Si es *Pediatra*, aparece el **buscador de pediatras** con alta rápida; si es *Otro*, un campo de texto.
9. Opcionales colapsados: zona, contacto y notas.
10. **Guardar** o **Guardar y capturar otro**. Este segundo botón conserva la fecha y deja el resto limpio.

Atajos:
- **"Repetir datos de los padres"**, útil para gemelos o hermanos.
- Los últimos valores usados aparecen primero en catálogos largos como escolaridad.

### 5.2 Esquema de validación (zod)

```ts
// src/features/atenciones/atencion.schema.ts
export const estudioEstado = z.enum(['realizado', 'pendiente', 'cancelado']);

// Los catálogos son datos (configurables por el administrador), así que el esquema
// valida forma; el servicio valida que cada id exista, esté activo y sea del catálogo correcto.
const itemId = z.string().uuid();

export const atencionSchema = z.object({
  // Datos capturados
  folio: z.number().int().positive(),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  // Catálogos de sistema (ids de catalogo_items)
  generoId: itemId,
  rangoEdadId: itemId,
  madreRangoEdadId: itemId,
  madreEscolaridadId: itemId,
  padreRangoEdadId: itemId,
  padreEscolaridadId: itemId,
  institucionId: itemId,
  // Catálogos editables y maestro (ids de tabla)
  paqueteId: z.string().min(1),
  estudios: z.array(z.object({ estudioId: z.string(), estado: estudioEstado })).min(1,
    'Selecciona al menos un estudio'),
  medioReferenciaId: z.string().min(1),
  pediatraId: z.string().optional(),
  // Texto libre
  medioReferenciaOtro: z.string().max(80).optional(),
  zona: z.string().trim().max(60).optional(),
  contacto: z.string().regex(/^\d{10}$/, '10 dígitos').optional().or(z.literal('')),
  notas: z.string().max(500).optional(),
});
```

**Reglas de negocio** (en el servicio, porque requieren consultar catálogos o la BD):

| Regla | Tipo |
|---|---|
| Folio único | Error |
| Cada id de catálogo existe, está activo, no es `solo_historico` y pertenece al catálogo correcto (al editar un registro viejo se acepta el valor inactivo que ya tenía) | Error |
| Medio = Pediatra ⇒ `pediatraId` obligatorio | Error |
| Medio = Otro ⇒ `medioReferenciaOtro` obligatorio | Error |
| Máximo un estudio del grupo Metabólico | Error |
| Fecha futura | Error |
| Fecha con más de 7 días de antigüedad o en un mes distinto al actual | Advertencia (confirmar para guardar) |
| Estudios distintos a la composición del paquete | Advertencia ("Paquete 4 sin cadera, ¿correcto?") |
| Folio no consecutivo (salto mayor a 1 respecto al último) | Advertencia |
| Padre "No proporcionado" en edad pero no en escolaridad, o al revés | Advertencia |

### 5.3 Seguimiento de pendientes

Pantalla **"Pendientes"**: lista de atenciones con al menos un estudio en estado *pendiente*, ordenada por antigüedad y con indicador de días transcurridos.

- Acción **"Completar"**: marca el estudio como *realizado* y registra `fecha_realizado`, que equivale a la antigua `FECHA DE CONT`.
- Acción **"Cancelar"**: para estudios que el paciente ya no hará. Cuenta aparte en reportes.
- Insignia con el número de pendientes en la navegación.
- Filtro "Pendientes con más de N días" para llamar a los padres (requiere el dato de contacto; ver §14).

### 5.4 Listado y edición

- Lista por semana con selector de mes y semana (mismo componente que reportes) y búsqueda por folio.
- Columnas compactas: folio, fecha, paquete, estudios (íconos ✓ / ⏳) y medio.
- Edición completa con auditoría: `updated_at`/`updated_by` en el registro y el detalle de cada cambio (antes/después) en la bitácora (§9.5).
- Borrado lógico con confirmación y opción "Deshacer" durante unos segundos.

---

## 6. Reportes

### 6.1 Selector de periodo (común a todos)

```
[ Tipo: Semanal | Mensual | Rango libre ]
[ Mes: Octubre 2026 ▼ ]  [ Semana: 2 (3–9 oct) ▼ ]
```

- **Semanal:** mes + semana; las semanas se calculan con §4.
- **Mensual:** mes completo, con desglose por semana en columnas.
- **Rango libre:** fecha inicial y final.
- Filtros adicionales opcionales: paquete, medio, pediatra, institución y género.

### 6.2 Reportes predefinidos

| # | Reporte | Contenido | Gráfica |
|---|---|---|---|
| R1 | **Resumen semanal** | Total de atenciones; por género, rango de edad, paquete, estudio realizado, metabólico (MB/MA/MAP), institución y medio de referencia; pendientes generados | Barras por paquete y pastel por medio |
| R2 | **Resumen mensual** | Lo mismo que R1, con una columna por semana y total del mes; comparación contra el mes anterior (Δ y %) | Línea de atenciones por semana |
| R3 | **Estudios realizados** | Conteo por estudio (cardio, auditivo, visual, cadera, MB, MA, MAP), separando estudios de primera visita y pendientes completados | Barras apiladas |
| R4 | **Pediatras referidores** | Ranking de pediatras por número de pacientes en el periodo, con paquetes referidos; sustituye la "Hoja2" actual | Barras horizontales (top 15) |
| R5 | **Medios de referencia** | Distribución por medio y tendencia mensual (útil para marketing: Facebook vs pediatras vs lonas) | Barras + línea |
| R6 | **Perfil sociodemográfico** | Cruces: edad de la madre × escolaridad, institución × paquete y escolaridad de madre vs padre | Mapa de calor |
| R7 | **Pendientes** | Atenciones con estudios pendientes, días transcurridos y estado | Tabla |
| R8 | **Listado detallado** | La tabla completa del periodo, **con las mismas columnas que el Excel actual**, para imprimir o exportar | Tabla |
| R9 | **Comparativo** | Dos periodos lado a lado (mes vs mes, o semana vs la misma semana del mes anterior) | Barras agrupadas |

### 6.3 Constructor de reportes ("cualquier tipo de reporte")

Para no programar un reporte por cada pregunta, se incluye un constructor de **tablas cruzadas**:

```
Filas:      [ Paquete ▼ ]
Columnas:   [ Semana ▼ ]        (opcional)
Métrica:    [ Atenciones | Estudios realizados | Pendientes ]
Filtros:    Institución = Privado; Medio = Pediatra
Periodo:    Octubre 2026
```

Dimensiones disponibles: género, rango de edad, paquete, estudio, metabólico, edad y escolaridad de madre y padre, institución, medio, pediatra, zona, semana, mes y día de la semana.

**Implementación segura:** las dimensiones son una **lista blanca** que se traduce a fragmentos SQL predefinidos. Nunca se concatena texto del usuario.

```ts
// src/features/reports/builder/dimensions.ts
export const DIMENSIONS = {
  paquete:     { label: 'Paquete',      select: 'p.label',  join: 'JOIN paquetes p ON p.id = a.paquete_id', order: 'p.sort_order' },
  // Catálogo de sistema: join a catalogo_items (la etiqueta vigente la define el administrador)
  genero:      { label: 'Género',       select: 'cg.label', join: 'JOIN catalogo_items cg ON cg.id = a.genero_id', order: 'cg.sort_order' },
  // Catálogo editable: join a su tabla
  medio:       { label: 'Medio',        select: 'm.label',  join: 'JOIN medios_referencia m ON m.id = a.medio_referencia_id', order: 'm.sort_order' },
  pediatra:    { label: 'Pediatra',     select: "pe.titulo || '. ' || pe.nombre", join: 'LEFT JOIN pediatras pe ON pe.id = a.pediatra_id', order: '1' },
  semana:      { label: 'Semana',       select: 'w.idx',    join: 'JOIN temp_weeks w ON a.fecha BETWEEN w.desde AND w.hasta', order: 'w.idx' },
  // ...
} as const satisfies Record<string, Dimension>;
```

`temp_weeks` es una tabla temporal que se llena con `weeksOfMonth()` antes de ejecutar el reporte. Así SQLite agrupa por la semana de la clínica sin lógica de fechas en SQL.

Las configuraciones del constructor se pueden **guardar como reporte favorito** con nombre (tabla `saved_reports`).

### 6.4 Formato del reporte impreso / PDF

```
┌──────────────────────────────────────────────────────────┐
│ [Logo]  NOMBRE DE LA CLÍNICA                             │
│         Reporte semanal · Semana 2 · 3 al 9 de oct 2026  │
├──────────────────────────────────────────────────────────┤
│  Atenciones: 60   Estudios: 123   Pendientes: 8          │  ← tarjetas KPI
├──────────────────────────────────────────────────────────┤
│  [Gráfica]                                               │
│  Tabla por paquete  │ Tabla por medio                    │
│  Tabla por estudio  │ Tabla por pediatra (top)           │
├──────────────────────────────────────────────────────────┤
│ Generado: 15/10/2026 17:40 · Página 1 de 2               │
└──────────────────────────────────────────────────────────┘
```

- Tamaño **carta**, con orientación vertical para resúmenes y horizontal para el listado detallado R8 (23 columnas).
- Encabezado configurable en Administración → Formato de reportes: nombre de la clínica, logo y dirección.
- Encabezados de tabla repetidos en cada página y saltos de página que no parten filas.
- Gráficas incrustadas como imagen (ECharts `getDataURL()`) dentro de pdfmake.

### 6.5 Exportación e impresión

| Salida | Implementación | Notas |
|---|---|---|
| **PDF** | `pdfmake` genera el archivo en el dispositivo; se guarda con `@capacitor/filesystem` | Fuentes embebidas, sin descargas |
| **Compartir** | `@capacitor/share` con el PDF | WhatsApp, correo, Drive, etc. La app no se conecta a nada: el usuario decide el destino |
| **Imprimir** | Abrir el PDF con el visor del sistema (Android incluye "Imprimir" vía Android Print Service), o un plugin de impresión nativa de Capacitor | `window.print()` no es confiable dentro del WebView de Android; **validar el plugin elegido en Fase 0** |
| **Excel compatible** | SheetJS genera un `.xlsx` **con las columnas y el orden del archivo actual** (FECHA, NUMERO, FOLIO, GENERO …) y **una hoja por semana** (`SEM 1`, `SEM 2`…) | Permite seguir entregando el reporte en el formato que ya conocen |
| **CSV** | Para análisis externo | |

Mapeo para la exportación compatible:

| Columna Excel | Valor exportado |
|---|---|
| EDAD | `< 1 MES`, `1-3 MESES`, `3-6 MESES` |
| PAQUETE | Etiqueta del paquete; en "Individual" se genera, p. ej. `TAMIZ AUDITIVO + CADERA` |
| CONTEO / PENDIENTE | Calculados desde `atencion_estudios` (se incluyen como opción) |
| META | `0`, `MB`, `MA` o `MAP` |
| CARDIO, AUDI, VISUAL, CADERA | `1` si el estudio está en la atención (realizado o pendiente), `0` si no. Configurable: "solo realizados" |
| PAPA / ESCOLARDAD 2 | `0` cuando es "No proporcionado", igual que hoy |
| PEDIATRA | `DR NOMBRE` / `DRA NOMBRE` en mayúsculas |

### 6.6 Arquitectura de reportes

Se mantiene el registro de definiciones del plan v1 y se agrega una capa de **secciones reutilizables**:

```ts
export type ReportSection =
  | { kind: 'kpis'; items: { label: string; value: number; delta?: number }[] }
  | { kind: 'table'; title: string; columns: ReportColumn[]; rows: Row[]; totals?: Row }
  | { kind: 'chart'; title: string; spec: ChartSpec }
  | { kind: 'pagebreak' };

export interface ReportDocument {
  title: string;
  subtitle: string;               // "Semana 2 · 3 al 9 de oct 2026"
  orientation: 'portrait' | 'landscape';
  sections: ReportSection[];
}
```

Cada reporte produce un `ReportDocument`. Tres renderizadores lo consumen: **pantalla** (React), **PDF** (pdfmake) y **Excel** (SheetJS). Agregar un reporte nuevo solo requiere escribir la función que arma las secciones.

---

## 7. Importador del histórico de Excel

Permite cargar `TABLA_MENSUAL_*.xlsx` actuales y futuros mientras se hace la transición.

**Flujo (asistente de 4 pasos):**

1. **Seleccionar archivo** desde el dispositivo (`<input type="file">` o un plugin de selector de archivos).
2. **Detección:** lee todas las hojas, ignora tablas dinámicas (como "Hoja2"), reconoce encabezados aunque tengan espacios extra (`'GENERO  '`, `' MAMA '`) y tolera el formato de 20 o de 23 columnas.
3. **Normalización y validación** con `import_aliases` (texto en mayúsculas, sin acentos ni espacios dobles). Cada columna se trata según su clasificación de §2: las listas cerradas y los catálogos se mapean por alias, el pediatra con búsqueda de similares, los derivados (CONTEO, PENDIENTE, CARDIO…) se usan solo para reconstruir los estudios y no se guardan, y zona y contacto pasan como texto:
   - ✅ Filas válidas.
   - ⚠️ Advertencias: fecha fuera del mes del archivo, paquete sin estudios marcados (se rellenan desde la composición del paquete), pediatra desconocido.
   - ❌ Errores: folio duplicado o fila incompleta.
   - Los **valores desconocidos** se muestran agrupados ("`DR MEDRANO` aparece 1 vez") para asignarlos a un elemento existente o crear uno nuevo. La asignación se guarda como alias nuevo y no se vuelve a preguntar.
4. **Confirmar:** importa todo en **una transacción**, con `origen='importacion'` y `origen_ref='archivo|hoja|fila'`. Antes se hace un respaldo automático.

- Idempotente: reimportar el mismo archivo no duplica registros, porque el folio es único. Se ofrece "omitir" o "actualizar".
- Reconstrucción de estados para el histórico: si existe `PENDIENTE > 0`, los estudios del paquete con indicador `0` se marcan *pendiente*. Si no hay columna `PENDIENTE` (formato de octubre), se marcan *realizado* los estudios con `1`.

---

## 8. Arquitectura y estructura del proyecto

Se mantienen las capas del plan v1: UI → hooks → servicios → repositorios → `DatabaseAdapter`, con implementaciones para Capacitor, web y tests.

```
src/
├── app/                      # App, router, providers, bootstrap (BD + migraciones + seed + actor)
├── core/
│   ├── db/                   # adapter, capacitor-adapter, web-adapter, migrations/
│   │   └── seed/             # catalogos-seed.json, usuario admin, rol ADMIN, permisos
│   ├── auth/                 # Actor, Permission, AuthProvider, LocalSingleUserProvider,
│   │                         # SessionContext, useCan, <Can>, <RequirePerm>, assertCan
│   ├── audit/                # bitácora: registrar(), consulta, depuración
│   ├── backup/               # export/import cifrado + exportar/importar configuración
│   ├── security/             # PIN/biometría de bloqueo (no es login)
│   └── utils/
│       ├── weeks.ts          # semanas de la clínica (§4)
│       ├── normalize.ts      # normalización de texto para alias
│       └── dates.ts
├── features/
│   ├── atenciones/           # schema, repository, service, hooks, pages (Nueva, Lista, Detalle)
│   ├── pendientes/           # lista y acciones de completar o cancelar
│   ├── catalogos/            # repos y servicios: catálogos de sistema, paquetes, estudios, medios
│   ├── pediatras/            # maestro, buscador, alta rápida, detección y fusión de duplicados
│   ├── reportes/
│   │   ├── definitions/      # r1-semanal.ts … r9-comparativo.ts
│   │   ├── builder/          # dimensiones, métricas, SQL builder
│   │   ├── renderers/        # screen.tsx, pdf.ts, xlsx.ts, csv.ts
│   │   ├── components/       # PeriodPicker, KpiCards, ReportTable, ReportChart
│   │   └── pages/
│   ├── importacion/          # parser, mapper, validador, asistente
│   ├── dashboard/            # semana actual: KPIs, pendientes, gráfica
│   └── admin/                # §9.6: pantallas de catálogos, paquetes, estudios, medios, pediatras,
│                             # texto libre, alias, parámetros, formato de reportes, datos,
│                             # seguridad, bitácora, perfil
└── shared/                   # componentes UI, layout, hooks
```

**Navegación inferior:** Inicio · Nueva (botón central destacado) · Atenciones · Reportes · Más (Pendientes, Importar, **Administración**). Hoy Administración está siempre visible; cuando existan roles, el menú se arma con los permisos del usuario (§9.4).

**Dashboard (Inicio):** atenciones de hoy, de la semana y del mes; pendientes abiertos; mini gráfica de la semana por día; y accesos rápidos a "Nueva atención" y "Reporte de esta semana".

---

## 9. Administración y modelo de usuario (preparado para evolucionar)

### 9.1 Alcance actual

- **No hay login ni sesiones.** La app la usa una sola persona, que es **administrador** y tiene acceso a todo: captura, reportes, configuración y todos los catálogos.
- **El bloqueo con PIN o biometría (§10) no es un login.** Protege el dispositivo si alguien más lo toma; no identifica usuarios ni da permisos distintos. Se mantienen separados a propósito.
- Aunque hoy hay un solo usuario, **la estructura ya existe**: usuario, rol, permisos y auditoría. Cuando se necesite multiusuario solo se cambia *quién* es el usuario actual, no el resto de la app.

### 9.2 Principios de diseño

| Principio | Hoy | Cuando haya varios usuarios |
|---|---|---|
| **Siempre hay un usuario actual** (`actor`) | El administrador local, creado en el primer arranque | El que inició sesión o eligió su perfil |
| **Se verifican permisos, nunca roles** (`can('catalogos.editar')`, no `if (esAdmin)`) | `can()` siempre responde `true` | `can()` consulta los permisos del rol |
| **La autenticación está detrás de una interfaz** (`AuthProvider`) | `LocalSingleUserProvider` | `LocalPinProvider`, `LocalPasswordProvider` o uno remoto |
| **Los servicios reciben el `actor`** y escriben `created_by` / `updated_by` | Siempre el id del administrador | El id real de cada usuario |
| **Cada cambio relevante queda en bitácora** | Útil para saber qué se cambió y cuándo | Además, quién lo cambió |
| **Ids UUID, `updated_at` y `device_id` en todo** | Sin efecto visible | Base para sincronizar varios dispositivos sin conflictos de id |

Regla práctica: **ningún componente o servicio pregunta "¿hay login?"**. Todos piden el actor y sus permisos al mismo contexto. Así, activar el login es cambiar un proveedor y no tocar pantallas.

### 9.3 Modelo de datos de identidad (incluido en la migración `001_initial`)

```sql
CREATE TABLE usuarios (
  id            TEXT PRIMARY KEY,
  nombre        TEXT NOT NULL,              -- 'Administrador' por defecto; editable
  usuario       TEXT UNIQUE,                -- NULL mientras no haya login
  secreto_hash  TEXT,                       -- NULL mientras no haya login (futuro: PBKDF2/Argon2)
  es_sistema    INTEGER NOT NULL DEFAULT 0, -- 1 = administrador local; no se puede borrar
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE roles (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,         -- 'ADMIN' (hoy el único); futuros: 'CAPTURA', 'CONSULTA'
  nombre      TEXT NOT NULL,
  es_sistema  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE permisos (
  code        TEXT PRIMARY KEY,             -- 'atenciones.crear', 'catalogos.editar', ...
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
  id          TEXT PRIMARY KEY,
  fecha       TEXT NOT NULL,                -- ISO con hora
  usuario_id  TEXT NOT NULL REFERENCES usuarios(id),
  device_id   TEXT NOT NULL,
  accion      TEXT NOT NULL,                -- 'crear' | 'editar' | 'desactivar' | 'fusionar' | 'importar' | 'restaurar' | ...
  entidad     TEXT NOT NULL,                -- 'atencion' | 'catalogo_item' | 'pediatra' | 'paquete' | 'app_settings' | ...
  entidad_id  TEXT,
  antes_json  TEXT,                         -- solo campos modificados
  despues_json TEXT,
  motivo      TEXT                          -- obligatorio en cambios protegidos (§9.7)
);
CREATE INDEX idx_bitacora_entidad ON bitacora(entidad, entidad_id);
CREATE INDEX idx_bitacora_fecha   ON bitacora(fecha);
```

**Seed del primer arranque:** se crea el usuario `Administrador` (`es_sistema = 1`), el rol `ADMIN` con **todos** los permisos y la relación entre ambos. También se genera un `device_id` (UUID), que se guarda en `app_settings`.

### 9.4 Permisos y control de acceso en código

**Catálogo de permisos** (definido desde ahora, aunque hoy todos pertenezcan al administrador):

| Módulo | Permisos |
|---|---|
| Atenciones | `atenciones.ver`, `atenciones.crear`, `atenciones.editar`, `atenciones.eliminar`, `atenciones.editar_cerrada` |
| Pendientes | `pendientes.ver`, `pendientes.completar` |
| Reportes | `reportes.ver`, `reportes.exportar`, `reportes.constructor` |
| Catálogos | `catalogos.ver`, `catalogos.editar`, `catalogos.editar_protegidos`, `pediatras.alta_rapida`, `pediatras.fusionar` |
| Datos | `importacion.ejecutar`, `respaldos.crear`, `respaldos.restaurar`, `datos.purgar` |
| Administración | `parametros.editar`, `bitacora.ver`, `usuarios.administrar` (futuro) |

```ts
// src/core/auth/types.ts
export type Permission =
  | 'atenciones.ver' | 'atenciones.crear' | 'atenciones.editar' | 'atenciones.eliminar' | 'atenciones.editar_cerrada'
  | 'catalogos.ver' | 'catalogos.editar' | 'catalogos.editar_protegidos' | 'pediatras.alta_rapida' | 'pediatras.fusionar'
  | 'reportes.ver' | 'reportes.exportar' | 'reportes.constructor'
  | 'importacion.ejecutar' | 'respaldos.crear' | 'respaldos.restaurar' | 'datos.purgar'
  | 'parametros.editar' | 'bitacora.ver' | 'usuarios.administrar'
  | 'pendientes.ver' | 'pendientes.completar';

export interface Actor { id: string; nombre: string; permisos: ReadonlySet<Permission> }

export interface AuthProvider {
  /** Resuelve el usuario actual al iniciar la app. */
  init(): Promise<Actor>;
  /** Hoy no se usa; existirá cuando haya login o cambio de perfil. */
  signIn?(credenciales: unknown): Promise<Actor>;
  signOut?(): Promise<void>;
}
```

```ts
// src/core/auth/local-single-user.provider.ts
export class LocalSingleUserProvider implements AuthProvider {
  constructor(private usuarios: UsuariosRepository) {}
  async init(): Promise<Actor> {
    const admin = await this.usuarios.getSystemAdmin();      // creado por el seed
    const permisos = await this.usuarios.permisosDe(admin.id); // hoy: todos
    return { id: admin.id, nombre: admin.nombre, permisos: new Set(permisos) };
  }
}
```

```tsx
// src/core/auth/session.tsx
const SessionContext = createContext<Actor | null>(null);
export const useActor = () => useContext(SessionContext)!;
export const useCan = (p: Permission) => useActor().permisos.has(p);

export function Can({ perm, children, fallback = null }: { perm: Permission; children: ReactNode; fallback?: ReactNode }) {
  return useCan(perm) ? <>{children}</> : <>{fallback}</>;
}

// Rutas protegidas
{ path: '/admin/catalogos', element: <RequirePerm perm="catalogos.ver"><CatalogosPage/></RequirePerm> }
```

**Doble verificación:** la UI oculta lo que no se puede hacer (`<Can>`), y **el servicio vuelve a validar** (`assertCan(actor, 'catalogos.editar')`) y lanza `AppError('FORBIDDEN')`. Hoy nunca falla, pero los tests cubren el caso con un actor sin permisos, para que el día que haya roles ya esté probado.

```ts
// Ejemplo de servicio
async function actualizarItem(actor: Actor, id: string, cambios: ItemPatch, motivo?: string) {
  assertCan(actor, cambios.esProtegido ? 'catalogos.editar_protegidos' : 'catalogos.editar');
  return db.transaction(async tx => {
    const antes = await repo.get(tx, id);
    validarReglasDeProteccion(antes, cambios, motivo);           // §9.7
    const despues = await repo.update(tx, id, { ...cambios, updatedBy: actor.id });
    await bitacora.registrar(tx, actor, 'editar', 'catalogo_item', id, antes, despues, motivo);
    return despues;
  });
}
```

### 9.5 Bitácora

- Registra: alta, edición y baja de atenciones; **todo cambio de catálogos, pediatras, paquetes y parámetros**; fusiones; importaciones; restauraciones de respaldo; y cierres de semana.
- Guarda **solo los campos que cambiaron** (antes y después), para no duplicar la base.
- Pantalla **Administración → Bitácora**: filtros por fecha, entidad y acción, y vista "historial" desde el detalle de cualquier atención o elemento de catálogo.
- Se incluye en los respaldos. Opción de depurar entradas con más de N meses (por defecto: conservar todo).

### 9.6 Módulo de administración

Sección **Administración** en el menú "Más". Hoy siempre visible; mañana condicionada por permisos.

| Pantalla | Qué permite configurar |
|---|---|
| **Catálogos de sistema** | Género, rangos de edad del bebé, rangos de edad de padres, escolaridad e institución: etiqueta, etiqueta de exportación, orden (arrastrar), activar/desactivar, "solo histórico" y agregar valores (según §9.7) |
| **Paquetes** | Alta y edición, **composición de estudios** (casillas), orden, etiqueta de exportación, activar/desactivar. Vista previa: "este paquete precargará: Cardio, Auditivo, Visual, Cadera" |
| **Estudios** | Alta y edición, grupo excluyente (Metabólico), columna de exportación Excel y orden |
| **Medios de referencia** | Alta y edición, "requiere pediatra", "requiere texto", orden y activar/desactivar. Muestra los textos capturados en "Otro" más frecuentes, con botón **"Convertir en medio"** |
| **Pediatras** | Lista con búsqueda y número de atenciones; edición; **fusión de duplicados** (elige el que queda; reasigna atenciones y crea alias); sugerencias automáticas de posibles duplicados |
| **Valores de texto libre** | Zona y "Otro": lista de valores distintos con conteo; **unificar variantes** (p. ej. "NEZA" y "Nezahualcóyotl"); y **"Promover a catálogo"**, que crea un catálogo nuevo a partir de los valores actuales y migra los registros |
| **Alias de importación** | Ver y editar los alias que usa el importador de Excel |
| **Parámetros** | Clínica (nombre, logo, dirección), semana (día de inicio, unir semana corta), folio siguiente, umbrales de validación (días de antigüedad, salto de folio), sugerencia de pendientes en < 1 mes, recordatorio de respaldo |
| **Formato de reportes** | Encabezado y pie del PDF, orientación por reporte, columnas incluidas en el Excel compatible (CONTEO/PENDIENTE sí/no; indicadores "incluido" vs "solo realizados") |
| **Datos** | Importar Excel, respaldos (crear, restaurar, programar recordatorio), **exportar/importar configuración** (catálogos + parámetros en JSON, para llevar la configuración a otro dispositivo sin los datos de pacientes), purgar registros eliminados |
| **Seguridad** | Activar y cambiar PIN o biometría de bloqueo, `FLAG_SECURE` y tiempo de bloqueo automático |
| **Bitácora** | §9.5 |
| **Perfil** | Nombre del administrador (aparece en "Generado por" en los PDF) |

### 9.7 Reglas de edición por tipo de catálogo

El administrador puede editar **todo**, pero cada tipo tiene salvaguardas según el riesgo para el histórico:

| Acción | Catálogo de sistema (protegido) | Catálogo de operación | Maestro (pediatras) |
|---|---|---|---|
| Agregar valor | Sí (si `permite_agregar`); pide **motivo** | Sí | Sí, también desde el formulario |
| Cambiar etiqueta | Sí; muestra **"afecta a N registros"** y pide motivo; para rangos sugiere crear un valor nuevo | Sí; muestra el número de registros afectados | Sí |
| Cambiar código | **No** (inmutable) | **No** (inmutable) | No aplica |
| Reordenar | Sí | Sí | No aplica (orden alfabético) |
| Desactivar | Sí, salvo `sistema = 1`; pide motivo | Sí | Sí |
| Marcar "solo histórico" | Sí | Sí | No aplica |
| Borrar físicamente | Solo si **nunca se usó** | Solo si nunca se usó | Solo si nunca se usó; si no, **fusionar** |
| Cambiar composición (paquetes) | — | Sí; **no altera atenciones previas** (cada una guarda sus estudios) y lo avisa | — |
| Bitácora | Siempre, con motivo | Siempre | Siempre |

- Toda edición protegida pasa por un **diálogo de confirmación** con el impacto ("Esta etiqueta aparece en 93 atenciones y en los reportes de sep–oct 2026").
- Antes de cambios masivos (fusión, promover a catálogo o importar configuración) se crea un **respaldo automático**.
- La **exportación de configuración** permite revertir: exportar → cambiar → si algo sale mal, importar la configuración anterior.

### 9.8 Ruta de evolución

| Etapa | Qué se agrega | Qué cambia en el código existente |
|---|---|---|
| **v1 (este plan)** | Un administrador local, sin login, con todas las tablas de identidad y auditoría | — |
| **v1.x · PIN de administrador para acciones sensibles** (opcional) | Pedir PIN antes de restaurar respaldos, purgar o editar catálogos protegidos | Un decorador `requireReauth()` en esos servicios |
| **v2 · Perfiles locales** (varias personas en un mismo dispositivo) | Pantalla "¿Quién eres?" con PIN por usuario; roles `ADMIN`, `CAPTURA` y `CONSULTA`; administración de usuarios | Nuevo `LocalPinProvider`; seed de roles. **Pantallas y servicios no cambian**: ya usan `can()` y `actor` |
| **v3 · Varios dispositivos** (sin servidor) | Intercambio de cambios por archivo o red local usando `updated_at`, `device_id` y la bitácora | Módulo de sincronización; los ids UUID evitan choques |
| **v4 · Servidor propio** (si algún día se decide) | API propia con autenticación (p. ej., JWT) y sincronización en línea | `RemoteAuthProvider` + un adaptador de sincronización; la capa local se conserva como modo sin conexión |

> Cada etapa es opcional y ninguna obliga a rehacer la anterior. Esa es la razón de pagar hoy el pequeño costo de `actor`, `can()`, la auditoría y la bitácora.

---

## 10. Seguridad, privacidad y respaldos

Hoy los datos son casi anónimos (no hay nombre del bebé ni de los padres), pero **son datos de salud de menores** y el teléfono de contacto los hace identificables. Por eso se aplican todas las medidas del plan v1 **como obligatorias**, no opcionales:

| Medida | Estado |
|---|---|
| Cifrado de la BD (SQLCipher) con clave en Keystore/Keychain | Obligatorio |
| Bloqueo con PIN o biometría al abrir y al volver de segundo plano (protege el dispositivo; **no es login**, ver §9.1) | Obligatorio |
| `FLAG_SECURE` (sin capturas de pantalla ni vista en multitarea) | Recomendado |
| Respaldos cifrados con contraseña (AES-GCM + PBKDF2) | Obligatorio |
| Recordatorio de respaldo semanal, al generar el reporte semanal | Recomendado |
| Sin permiso de Internet en el build de release | Obligatorio |
| PDFs y Excel exportados: aviso de que contienen datos sensibles | Recomendado |

> **Nota legal (no soy abogado):** en México, los datos de salud son *datos personales sensibles* bajo la Ley Federal de Protección de Datos Personales en Posesión de los Particulares. La clínica debería tener su aviso de privacidad y su consentimiento al día; conviene validarlo con un asesor. Esta app **no es un expediente clínico** (NOM-004-SSA3-2012), y no debería presentarse como tal a menos que se diseñe para cumplir esa norma.

---

## 11. Pruebas

Además de la estrategia del plan v1 (Vitest, `better-sqlite3` en memoria y React Testing Library):

### 11.1 Pruebas con datos reales ("golden tests")

Se importan los dos Excel en una BD de prueba y se verifican estas cifras, calculadas a partir de las hojas tal como están:

| Hoja | Atenciones | M / F | Cardio | Auditivo | Visual | Cadera | Metabólico |
|---|---|---|---|---|---|---|---|
| SEPT 1 | 41 | 27 / 14 | 25 | 33 | 18 | 26 | 4 |
| SEPT 2 | 49 | 22 / 27 | 33 | 38 | 28 | 36 | 4 |
| SEPT 3 | 34 | 17 / 17 | 19 | 20 | 14 | 24 | 3 |
| SEP 4 | 70 | 38 / 32 | 42 | 46 | 44 | 56 | 3 |
| **Septiembre** | **194** | | | | | | |
| SEM 1 (oct) | 13 | 6 / 7 | 9 | 9 | 8 | 9 | 1 |
| SEM 2 (oct) | 60 | 33 / 27 | 30 | 34 | 23 | 36 | 6 |
| SEM 3 (oct, parcial) | 26 | 15 / 11 | 17 | 19 | 13 | 19 | 5 |
| **Octubre (al 13)** | **99** | | | | | | |

> Las cifras por estudio de octubre SEM 2 cambiarán tras la importación, porque los 10 registros sin indicadores se completan con la composición del paquete. Las fechas erróneas (jun/sep) moverán registros de semana si no se corrigen. La prueba valida ambos escenarios por separado.

Paquetes de septiembre: Paquete 4 = 101, Paquete 2 = 27, Cadera = 23, Prematuro = 11, Paquete 5 = 8, resto individuales y combinados = 24.

### 11.2 Otras pruebas clave

- `weeksOfMonth()` para sep y oct 2026, para febrero de un año bisiesto y para meses que empiezan en sábado.
- Reglas de negocio de §5.2, una prueba por regla.
- Importador: cada problema de §1.4 tiene un caso de prueba.
- PDF: el R1 se genera sin errores con 0, 1 y 500 registros, y el R8 con paginación.
- Ida y vuelta: exportar Excel compatible → importar → mismas cifras.

---

## 12. Fases de desarrollo

| Fase | Entregable | Estimado | Criterio de aceptación |
|---|---|---|---|
| 0 | Fundaciones (plan v1 §12 Fases 0–1) + validar plugin de impresión y SQLCipher en dispositivo | 3–4 días | App vacía en Android en modo avión; BD cifrada persiste |
| 1 | Esquema, migraciones y **seed** (catálogos, pediatras, usuario administrador, rol `ADMIN`, permisos, `device_id`) | 2 días | BD inicial completa; las FK compuestas rechazan ítems del catálogo equivocado; pruebas de migración |
| 1b | **Identidad y auditoría:** `AuthProvider` local, `SessionContext`, `useCan`, `<Can>`, `<RequirePerm>`, `assertCan`, bitácora | 2 días | Todo servicio recibe `actor`; tests con un actor sin permisos devuelven `FORBIDDEN`; cada escritura deja `created_by`/`updated_by` y entrada en bitácora |
| 2 | **Módulo de administración, parte 1:** catálogos de sistema con reglas de protección (§9.7), paquetes con composición, estudios, medios y pediatras (búsqueda, alta rápida, fusión) | 4–5 días | Cada regla de §9.7 tiene prueba; editar un paquete no altera atenciones previas; fusionar pediatras reasigna atenciones y crea alias |
| 3 | **Formulario de atención** + listado + edición | 4–5 días | Captura completa en < 30 s; todas las reglas de §5.2 con pruebas |
| 4 | Pendientes | 1–2 días | Completar un pendiente actualiza los reportes |
| 5 | Semanas + **R1 semanal + R2 mensual** en pantalla | 3 días | Golden tests de §11.1 en verde |
| 6 | Renderizador **PDF** + impresión + compartir | 3 días | PDF carta legible y paginado; impresión probada en dispositivo |
| 7 | **Exportación Excel compatible** + CSV | 2 días | El archivo abre en Excel con el mismo formato que hoy |
| 8 | R3–R9 + constructor de reportes + favoritos | 4–5 días | Cualquier cruce de dos dimensiones con filtros |
| 9 | **Importador** del histórico | 3–4 días | Los dos Excel se importan; los desconocidos se resuelven en pantalla |
| 10 | Dashboard, respaldos cifrados, bloqueo y **módulo de administración, parte 2** (parámetros, formato de reportes, texto libre y promoción a catálogo, alias, exportar/importar configuración, bitácora, perfil) | 4–5 días | Restaurar un respaldo en otro teléfono recupera todo; exportar e importar la configuración reproduce los catálogos sin datos de pacientes |
| 11 | Pruebas en dispositivo, pulido y build de release | 2–3 días | Checklist del plan v1 §14 completo |
| | **Total estimado** | **~7–9 semanas** (una persona) | |

**Ruta crítica para empezar a usarla:** Fases 0–7, incluida la 1b (~4.5 semanas). La capa de identidad no puede posponerse: es más barata al inicio que agregada después ya permiten capturar y entregar el reporte semanal en PDF y en Excel. El resto puede llegar después.

---

## 13. Riesgos específicos

| Riesgo | Mitigación |
|---|---|
| Composición de paquetes inferida incorrectamente | Confirmar con la clínica antes de la Fase 1; composición editable |
| La clínica captura en varios dispositivos | La app es de un solo dispositivo. Si se necesitan varios, ver §14 (sincronización local) |
| Personal acostumbrado a Excel | Exportación con formato idéntico e importador; periodo de convivencia |
| Crecimiento del catálogo de pediatras con duplicados | Detección de similares al dar de alta + función de fusión |
| Definición de semana distinta a la supuesta | Configurable; validar con un mes completo de datos reales |
| Pérdida del teléfono | Respaldos cifrados con recordatorio; bloqueo de la app |
| El administrador cambia por error un catálogo protegido | Código inmutable, aviso de impacto, motivo obligatorio, bitácora, respaldo automático y exportación de configuración para revertir |
| Se "ahorra" la capa de identidad por no tener login | Fase 1b obligatoria; regla de revisión: ningún servicio escribe sin `actor` (verificado con tests y lint) |

---

## 14. Sugerencias para tu revisión

Lo siguiente **no está incluido en el plan base**. Son propuestas para que decidas cuáles integrar.

### 14.1 Datos adicionales sugeridos

| Dato | Para qué sirve | Prioridad |
|---|---|---|
| **Resultado de cada tamiz** (Normal / Referir / Repetir) | Es el dato clínico más relevante: permite reportar casos que requieren seguimiento y la tasa de referencia por estudio | Alta |
| **Teléfono de contacto obligatorio cuando hay pendientes** | Hoy casi no se captura (2 de 293); sin él no se puede dar seguimiento a pendientes | Alta |
| **Precio cobrado y forma de pago** (efectivo, tarjeta, transferencia) | Reporte de ingresos por semana y mes, y por paquete | Alta |
| **Fecha de nacimiento del bebé** | Calcula la edad exacta en días; el rango se deriva solo y se evitan errores de captura | Media |
| **Semanas de gestación al nacer** | Justifica el paquete prematuro y permite estadísticas por prematurez | Media |
| **Nombre del bebé y del tutor** | Identificar al paciente al completar pendientes o entregar resultados (implica más obligaciones de privacidad) | Media |
| **Hospital o institución de nacimiento** (nombre, no solo público/privado) | Detectar convenios o fuentes de pacientes | Media |
| **Quién atendió** (personal/técnico) | Productividad por persona | Media |
| **Código postal en lugar de zona** | Más preciso y fácil de capturar; permite agrupar por alcaldía o municipio | Baja |
| **Consentimiento informado / aviso de privacidad aceptado** (sí/no + fecha) | Cumplimiento | Baja–Media |

### 14.2 Ajustes a los catálogos existentes

- Corregir el traslape de rangos de edad de los padres (`<18` y `19-25` dejan fuera los 18 años).
- Desactivar "Posgrado" en capturas nuevas a favor de Maestría y Doctorado.
- Confirmar el significado de **INSTITUCION** (¿hospital de nacimiento?, ¿servicio médico de la familia?).
- Confirmar las unificaciones de pediatras marcadas en §2.6.
- Confirmar la composición del **Paquete prematuro** y del **Paquete 5**.

### 14.3 Funcionalidades adicionales

| Funcionalidad | Descripción |
|---|---|
| **Versión de escritorio** | Si la recepción captura en una PC, el mismo código puede empaquetarse con Electron o Tauri (también 100% local). Solo cambia el adaptador de BD |
| **Sincronización local entre dispositivos** | Exportar e importar "paquetes de cambios" por archivo, sin servidor, o un modo red local (Wi-Fi de la clínica). La base ya está preparada (§9.8, etapa v3) |
| **Metas semanales y mensuales** | Definir una meta de atenciones y mostrar el avance en el dashboard y en el reporte |
| **Reporte de ingresos** | Si se agrega el precio (§14.1) |
| **Recordatorios de pendientes** | Notificación local (`@capacitor/local-notifications`, sin Internet) cuando un pendiente supera N días |
| **Plantillas de mensaje** | Texto prellenado para avisar a los padres de un pendiente, que se comparte por WhatsApp con el sistema (sin integración con APIs) |
| **Cierre semanal** | Botón "Cerrar semana" que genera el PDF, el Excel y un respaldo en un solo paso, y bloquea la edición de esa semana (editable con PIN) |
| **Modo tableta** | Diseño en dos columnas (lista + formulario) para tabletas en recepción |
