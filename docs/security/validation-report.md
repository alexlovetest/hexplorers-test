# Validación de seguridad · H1, H3 y M5

Fecha de ejecución 2026-12-23. Entorno Linux x86-64 con Node `22.24.0`, npm `10.9.9`, Vitest `5.0.5`, Vite `8.3.7` y `ws` `8.23.0`. Se reutilizó la instalación descartable verificada en la [auditoría de dependencias](dependency-audit.md) y se contrastó su manifiesto y lockfile con el checkout antes de copiar el código. La [auditoría posterior al cambio](npm-audit-after.json) había devuelto cero avisos conocidos.

## Procedencia y aislamiento

- `npm audit signatures --registry=https://registry.npmjs.org/` auditó los 71 paquetes instalados. Resultado con código 0, 71 firmas del registro verificadas y 31 atestaciones verificadas. La variante `--json` devolvió `invalid: []` y `missing: []`. Se ejecutó desde la copia de instalación, con `--ignore-scripts` y archivos npm de usuario y global vacíos. Fue una etapa separada y anterior a la ejecución aislada del proyecto.
- Se cotejaron contra el registro oficial la URL y el SRI de `torph`, Vite, `ws`, Rolldown, Lightning CSS, TypeScript y los paquetes de plataforma presentes, además de Three.js, Rapier y Meshoptimizer. Los metadatos contienen atestaciones para Vite, Rolldown y los dos bindings Linux x64 de Rolldown. `torph`, `ws`, Lightning CSS y TypeScript tienen firma del registro, sin atestación en los metadatos consultados. Las firmas vinculan los artefactos al registro. Sigue pendiente vincular las publicaciones sin atestación con sus fuentes y revisar el comportamiento de los binarios.
- Se inspeccionó el formato de los binarios instalados. Los bindings GNU y musl de Rolldown y Lightning CSS y `tsc` incluyen ELF x86-64. Los módulos WASM de Rapier, Basis y Draco tienen la cabecera esperada. No se instaló el binding WASI opcional de Rolldown en esta plataforma.
- Se copiaron 795 archivos seleccionados del proyecto a la copia de trabajo. La selección excluyó `.git`, directorios de datos, credenciales, archivos de configuración locales y el resto del entorno del usuario. Se comprobaron rutas, enlaces, nombres de archivo y patrones de credenciales en archivos de código y configuración. Los dos hallazgos iniciales por encabezados PEM correspondían a un comentario y a una clave de prueba generada en memoria. La búsqueda con un cuerpo PEM real y otros patrones de credenciales no encontró coincidencias en los archivos seleccionados.
- La compilación y las pruebas usan `bwrap --unshare-all --unshare-user --unshare-net --disable-userns --die-with-parent --new-session --clearenv`. Se montaron el ejecutable de Node, los binarios y bibliotecas del sistema en solo lectura y la copia de trabajo en `/work`. Cada ejecución recibió un hogar vacío, `/tmp` privado y ningún socket de Docker, configuración DNS del host o credencial real. Se verificaron el conjunto vacío de capacidades efectivas, `NoNewPrivs=1`, la ausencia de sockets heredados y una interfaz `lo` como única interfaz, sin rutas externas. Una conexión efímera en `127.0.0.1` funcionó y la conexión de control fuera de loopback devolvió `ENETUNREACH`. Se usaron únicamente bases y datos sintéticos y los servicios de prueba se enlazaron a puertos efímeros de loopback.

## Chequeo de tipos y regresiones dirigidas

Los comandos siguientes se ejecutaron dentro del aislamiento y usaron los binarios instalados localmente.

```sh
./node_modules/.bin/tsc -p tsconfig.json --noEmit --pretty false
./node_modules/.bin/tsc -p tsconfig.server.json --noEmit --pretty false
./node_modules/.bin/tsc -p tsconfig.server.json --listFilesOnly
./node_modules/.bin/vitest run --maxWorkers=2 tests/server/private-files.test.ts tests/server/service-bootstrap.test.ts tests/server/listener.test.ts tests/server/node.test.ts
```

- Los dos chequeos de tipos pasaron y `--listFilesOnly` confirmó los cuatro archivos de regresión. La configuración del servidor ahora incluye `tests/server` pese a la exclusión heredada de la configuración del cliente.
- La primera inclusión explícita de `tests/server` encontró cinco errores de tipos. Se corrigieron una propiedad `diceKey` obsoleta de un fixture de durabilidad, las opciones incompletas de una mesa sintética, una comprobación que usaba el valor `void` de `read()` y dos referencias obsoletas del test de temporizadores. Se conservaron las aserciones.
- Vite avisó sobre una importación sin extensión y React quedaba fuera de la resolución en el cliente sintético. Se añadió la extensión TypeScript a la importación y se autorizó esa sintaxis en la configuración `noEmit` del servidor. El cliente sintético enlaza con los paquetes React ya instalados en la copia aislada. Se conservaron el control de archivos y todas las aserciones originales.
- **4 archivos y 8 pruebas aprobadas.** H1 comprobó el bind local, el backend optativo, la ubicación externa de los datos y el rechazo de rutas privadas. H3 comprobó la conservación de filas e índices con SQLite y un binding D1 simulado. M5 comprobó la configuración del listener y complementó ese chequeo con una sala y un WebSocket reales sobre loopback usando `ws@8.23.0`. Node todavía emite la advertencia experimental de `node:sqlite`.

## Suite general y compilación

```sh
./node_modules/.bin/vitest run --maxWorkers=6 --no-color
./node_modules/.bin/tsc -p tsconfig.json --noEmit --pretty false
./node_modules/.bin/vite build --emptyOutDir
./node_modules/.bin/vite build --ssr server/node/main.ts --outDir dist-server --emptyOutDir
```

La primera suite general terminó con 120 archivos aprobados y 7 omitidos, 1.365 pruebas aprobadas y 10 omitidas por la selección estándar del repositorio. No se activaron ni se cambiaron las selecciones por nivel. La primera compilación generó el cliente y el servidor. La inspección observó que el build SSR copiaba los 136 archivos de `public/` junto a `main.js`, incluido `_headers`, una configuración estática que Node no consume desde `dist-server/`. Se ajustó `copyPublicDir` para conservar esos recursos en la compilación del cliente y excluirlos del SSR.

Con el ajuste aplicado, los dos chequeos de tipos y las ocho regresiones dirigidas volvieron a pasar. La segunda suite general terminó con **1.365 pruebas aprobadas, 10 omitidas y cero fallos** en 97,68 segundos. Las dos compilaciones terminaron con código 0. El proceso de compilación no arrancó el servidor.

## Inspección de los artefactos finales

| Artefacto | Archivos | Bytes | SHA-256 del inventario ordenado de rutas y hashes |
| --- | ---: | ---: | --- |
| `dist/` | 226 | 16.286.465 | `60ebdf1ceff59a0dae9ad01640bd403ac8e3a79cc5cca0ac847475ff6863bbc3` |
| `dist-server/` | 1 | 1.043.163 | `a3c697592ffb1bc8c318d2036af4b5af8ca13772949c4122750f7df0c5ec12ff` |

- `dist/` contiene `index.html`, los recursos generados y los 136 archivos públicos, verificados byte a byte. `dist-server/` contiene únicamente `main.js`. En ambos se buscaron rutas privadas, enlaces simbólicos, archivos de configuración local, bases y archivos auxiliares de SQLite, mapas de fuentes, claves privadas, tokens y credenciales en URLs, el D1 de la configuración anterior y marcadores de configuración exclusiva del backend en los scripts del cliente. La búsqueda no produjo hallazgos.
- Las URLs visibles del sitio quedaron en los metadatos públicos, enlaces, referencias de dependencias y namespaces. El servidor conserva URLs de integraciones externas que se configuran en ejecución. No hubo solicitudes a esos destinos durante la validación.
- Se comprobó el build en el mismo aislamiento mediante `node --input-type=module -` con un script de humo. Vite preview, desde una raíz temporal con un archivo privado sintético, sirvió la página y un archivo público y devolvió `403` para el archivo privado. El proceso `node dist-server/main.js` con `PORT=0`, una base nueva en `/tmp` y un `PUBLIC_URL` sintético escuchó únicamente en el puerto efímero de `127.0.0.1`. Sirvió la página y la API con Host y Origin válidos y devolvió `403` para un Host inesperado y para un Origin de esquema distinto, incluido un upgrade WebSocket. Los procesos temporales se cerraron tras las comprobaciones.

## Riesgos residuales y alcance

- Las verificaciones de H3 cubren SQLite y un binding D1 simulado. Quedan pendientes D1 real en un entorno de prueba y la verificación operativa de destinos y respaldos antes de publicar.
- M5 quedó verificado en loopback para Node. Queda pendiente la validación del proxy TLS y el acceso HTTPS/WSS desde otro equipo, con certificado confiable y entrada limitada a la LAN prevista.
- La inspección de artefactos es estática y usa rutas, contenido conocido y patrones. Vite sigue copiando `public/` al cliente y cualquier dato que se coloque allí requiere control antes de distribuir. El resultado de las firmas y de `npm audit` tiene el alcance de esas fuentes de evidencia.
- No se publicaron puertos hacia el host, no se desplegaron servicios y no se usaron credenciales reales. El `node_modules` del checkout se conservó. Las pruebas y los builds se ejecutaron con las versiones actualizadas en la copia descartable.
