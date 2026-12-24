# Auditoría de dependencias y cadena de suministro

El lockfile fija `vite@8.3.7` y `ws@8.23.0`. La instalación aislada posterior terminó con **71 paquetes verificados contra el lockfile** y la auditoría del registro oficial devolvió **cero avisos**. Las regresiones de la fase 1 quedan pendientes de ejecución. Node.js `22.24.0`, npm `10.9.9`, Linux x86-64. [Auditoría posterior](npm-audit-after.json)

## Revisión de la fase 1

| Hallazgo | Confirmado por inspección | Pendiente en ejecución |
| --- | --- | --- |
| H1 | Vite usa loopback por defecto. El backend es optativo, valida que su directorio de datos quede fuera de las raíces configuradas y monta el filtro de rutas privadas antes de servir archivos. La lectura del Vite instalado confirma el orden de los hooks respecto del middleware estático. | Comportamiento HTTP en desarrollo y preview con datos sintéticos. |
| H3 | El esquema compartido conserva la creación aditiva y el arranque ya carece de los diez `DROP`. La plantilla Wrangler usa marcadores y carece de rutas activas. | Verificar el arranque con SQLite, la primera solicitud con D1 aislado y el control de destinos previo al despliegue. |
| M5 | La entrada de Node fija `127.0.0.1` y comprueba `Host` y los orígenes presentes antes del handler HTTP y del upgrade WebSocket. | Confirmar el bind efectivo y HTTPS/WSS a través del proxy desde otro equipo. |

`git diff --check` pasó y el SHA-256 del informe original coincide con el registrado en la fase 1. Los tres archivos de regresión de `tests/server/` están preparados. El chequeo de tipos habitual hereda la exclusión de `tests/server/` en `tsconfig.server.json`, aunque su `include` vuelva a nombrar esa carpeta. Conviene comprobar esos archivos con una configuración de tipos que los incluya cuando se autorice la validación. [Auditoría inicial](initial-security-audit.md) · [Plan de remediación](remediation-plan.md) · [Registro de remediación](remediation-log.md)

## Hallazgos de la revisión inicial de dependencias

### Manifiesto, lockfile y configuración

- `package-lock.json` v3 tiene 113 entradas distintas, 22 directas y 91 transitivas. Las dependencias, rangos y requisito de Node en la raíz del lockfile coinciden con `package.json`. Las 113 URLs coinciden con el patrón de tarball HTTPS del paquete y su versión en `registry.npmjs.org`. Todas contienen una integridad SHA-512 con un digest bien formado de 64 bytes. El árbol carece de resoluciones por Git, rutas locales, URLs de terceros y enlaces de paquetes. [package.json](../../package.json) · [package-lock.json](../../package-lock.json)
- La raíz del proyecto carece de hooks de instalación. No encontré `.npmrc` en el proyecto, sus ancestros ni en las ubicaciones de configuración de usuario, global y del npm consultado. Los valores efectivos consultados fueron `registry=https://registry.npmjs.org/`, `strict-ssl=true`, `ignore-scripts=false`, `audit=true` y `fund=true`. La instalación usó `--ignore-scripts --no-audit --no-fund`, dos archivos de configuración vacíos distintos y una caché aislada. Un `npm install` normal usaría los valores efectivos y permitiría hooks.
- `package.json` declara Apache-2.0 y la entrada raíz en `packages` del lockfile dice MIT. Las restricciones de Node de Vitest también son más estrechas que el `>=22.13` del proyecto. Node `22.24.0` satisface ambas. Node 23 y 25 quedan admitidos por el proyecto y excluidos por el Vitest fijado. [package.json](../../package.json) · [package-lock.json](../../package-lock.json)

### Integridad e instalación aislada

- Encontré 71 tarballs en la caché por su SRI, incluidos los 22 directos y todos los obligatorios. Recalculé SHA-512 sobre los bytes comprimidos antes de usarlos y verifiqué nombre y versión en cada manifiesto interno. Inspeccioné 5.654 archivos de esos tarballs sin extraerlos durante la revisión. Los 42 tarballs restantes son opcionales y corresponden a otras plataformas o variantes. Aún falta obtenerlos y verificar sus bytes, y contrastar con el registro los 113 valores `dist.integrity` y `dist.tarball`.
- `npm ci --ignore-scripts --no-audit --no-fund --offline` terminó con código 0 en una copia temporal de los dos manifiestos. La caché aislada solo recibió los 71 objetos que ya coincidían con el lockfile. Los 71 paquetes instalados coinciden con ese lockfile. Los 5.661 archivos y enlaces del árbol instalado coinciden con el `node_modules` preexistente del checkout, incluidos el contenido, los destinos de enlaces y los bits de ejecución. La comparación excluyó el lockfile interno generado por npm, que comprobé por separado por nombre, versión y SRI. La instalación preexistente se conservó. Esta verificación vincula los bytes al lockfile local. La procedencia de ese lockfile y las firmas o attestations de publicación siguen pendientes.

### Hooks y artefactos ejecutables

| Paquete | Evidencia | Alcance |
| --- | --- | --- |
| `fsevents@2.3.3` | Único `hasInstallScript` del lockfile. Opcional de desarrollo para macOS, alcanzado por Vite. | Quedó fuera de esta instalación. El tarball y el comando del hook quedan pendientes de revisión. |
| `@tweenjs/tween.js@23.1.3`, `tinyexec@1.3.1`, `lightningcss@1.33.0` | `prepare` en los manifiestos de los tarballs. Los dos primeros ejecutan `npm run build` y Lightning CSS usa `patch-package`. | Los `prepare` son del flujo de preparación del paquete y requieren atención si se cambia a instalación desde su fuente. La instalación auditada usó tarballs y deshabilitó scripts. |
| `csstype@3.2.3` | Declara `prepublish` con dos `npm install` para fixtures del paquete. | Quedó inactivo durante esta instalación. Entre los 71 tarballs no encontré `preinstall`, `install`, `postinstall` ni un `binding.gyp` en la raíz del paquete. |
| Rolldown `1.2.14` y Lightning CSS `1.33.0` | El lockfile contiene 15 bindings de Rolldown y 11 paquetes Lightning CSS por plataforma. Los tarballs GNU y musl de Linux x64 contienen addons `.node` precompilados. | Los addons GNU inspeccionados tienen cabecera ELF de 64 bits para x86-64. Sus familias entran por Vite y pueden cargarse al preparar o ejecutar las pruebas. |
| TypeScript `7.0.2` | 20 variantes de plataforma en el lockfile. `@typescript/typescript-linux-x64` contiene `lib/tsc`, un ELF de 64 bits para x86-64. | Dependencia directa de desarrollo y peer opcional de `valibot`, registrado como `devOptional`. La verificación del hash no revisa el comportamiento del binario. |
| Three.js `0.186.1`, `@dimforge/rapier3d-compat@0.12.0` y `meshoptimizer@1.1.1` | El tarball de Three.js incluye los WASM de Basis y Draco y módulos JavaScript que instancian WASM. Rapier contiene `rapier_wasm3d_bg.wasm` y Meshoptimizer distribuye WASM embebido en JavaScript. Ambos paquetes entran por `@types/three`. | Presencia en los tarballs verificada. Queda pendiente su inclusión y uso efectivos en el build. |

`ws` declara peers nativos opcionales `bufferutil` y `utf-8-validate`, ausentes del lockfile y de la instalación auditada. `playwright-core` trae un CLI que puede instalar navegadores si se lo invoca. La instalación auditada no lo invocó. [Lockfile](../../package-lock.json)

## Riesgos potenciales

- **`torph@0.1.3`.** Es una dependencia directa de producción y `Morph.tsx` usa su exportación `torph/react`, que alcanza el núcleo del paquete. El tarball local y el descargado del registro oficial coinciden con el lockfile. Declara `lochie/torph` como repositorio y carece de dependencias de ejecución propias, hooks de instalación y CLI. El código examinado manipula texto y estilos del DOM. La búsqueda estática de APIs de red, acceso a almacenamiento de sesión, cookies, ejecución dinámica y procesos no dio indicios en JavaScript distribuido. Incluye un `.DS_Store`, una anomalía de empaquetado con la evidencia disponible. Sigue pendiente vincular la publicación con un tag o commit y verificar la firma del registro. [Uso en el cliente](../../src/ui/Morph.tsx)
- **Código de terceros al ejecutar herramientas.** Integridad y ausencia de hooks activos permiten una extracción comprobable. Vite, Vitest y sus dependencias, incluidos los addons nativos, se ejecutan al correr pruebas. Los hashes locales no prueban quién publicó el código ni que su contenido sea benigno. No encontré evidencia de manipulación en los artefactos locales revisados. El alcance del análisis no permite descartar malware.
- **M9 sigue abierto.** El comando de despliegue usa una versión mayor flotante de `wrangler@4`. El pipeline de figuras instala `pele` fuera del lockfile y las herramientas de arte usan Pillow sin versión fijada y un binario Codex elegido por configuración o `PATH`. Esos flujos y los navegadores externos quedan fuera de la instalación auditada. [README](../../README.md) · [Figuras](../figures/render.mjs) · [Arte](../../scripts/art/gen_art.py)

## Red, vulnerabilidades y pasos pendientes

Durante la revisión inicial desde el sandbox `hexplorers-01`, tanto la consulta de metadatos de `torph` como `npm audit --json` fallaron al resolver el proxy `gateway.docker.internal`. El usuario obtuvo después un informe del registro oficial desde su terminal. El acceso funcionó para la verificación posterior del diff, los tarballs afectados y `torph`. El siguiente comando permite comprobar la conectividad al registro desde un entorno sin credenciales.

```sh
curl -q --fail-with-body --proto '=https' --max-time 20 https://registry.npmjs.org/torph/0.1.3
```

Desde la raíz del checkout, este bloque consulta las 113 versiones y verifica la integridad de sus tarballs con el registro oficial, sin extraerlos ni seguir redirecciones.

```sh
python3 - <<'PY'
import base64
import hashlib
import json
import subprocess
from pathlib import Path
from urllib.parse import quote, urlsplit

packages = json.loads(Path('package-lock.json').read_text())['packages']
packages.pop('')
registry = 'https://registry.npmjs.org'
curl = ['curl', '-q', '--fail-with-body', '--silent', '--show-error',
        '--proto', '=https', '--max-time', '120']
for path, entry in sorted(packages.items()):
    name = path.rsplit('node_modules/', 1)[-1]
    version = entry['version']
    metadata = json.loads(subprocess.check_output([
        *curl, f'{registry}/{quote(name, safe="@")}/{quote(version, safe="")}'
    ]))
    if (metadata['name'], metadata['version']) != (name, version):
        raise SystemExit(f'Identidad inesperada: {name}@{version}')
    dist = metadata['dist']
    url = urlsplit(dist['tarball'])
    if (url.scheme, url.netloc) != ('https', 'registry.npmjs.org') or (
        dist['tarball'], dist['integrity']
    ) != (entry['resolved'], entry['integrity']):
        raise SystemExit(f'Procedencia o SRI distintos: {name}@{version}')
    with subprocess.Popen([*curl, dist['tarball']], stdout=subprocess.PIPE) as stream:
        digest = hashlib.file_digest(stream.stdout, 'sha512').digest()
        if stream.wait() or 'sha512-' + base64.b64encode(digest).decode() != entry['integrity']:
            raise SystemExit(f'Falló la descarga o el hash: {name}@{version}')
    print(f'Verificado {name}@{version}', flush=True)
PY
```

Para obtener el informe de vulnerabilidades, ejecutar desde la raíz del checkout en un entorno sin credenciales y con acceso al registro oficial. El comando usa una copia de los manifiestos y guarda la respuesta JSON en un directorio temporal.

```sh
hexplorers_audit_dir=$(mktemp -d)
cp package.json package-lock.json "$hexplorers_audit_dir/"
(
  cd "$hexplorers_audit_dir" || exit 1
  touch npm-user.empty npm-global.empty
  npm audit --json --ignore-scripts --registry=https://registry.npmjs.org/ \
    --userconfig=./npm-user.empty --globalconfig=./npm-global.empty \
    --cache=./npm-cache --no-update-notifier --fetch-retries=0 > npm-audit.json
)
hexplorers_audit_status=$?
printf 'Código de salida %s. Informe en %s/npm-audit.json\n' "$hexplorers_audit_status" "$hexplorers_audit_dir"
```

## Remediación focalizada de Vite y ws

El [informe aportado](npm-audit.json) identifica dos vulnerabilidades directas, una crítica y una alta. Los GHSA y sus intervalos figuran en el JSON. Los identificadores CVE fueron aportados junto con el informe. Las versiones anteriores se leyeron de los manifiestos de `node_modules` del checkout y coinciden con el lockfile anterior a la actualización.

| Paquete y clasificación | Rango anterior | Versión anterior | Aviso y rango afectado | Resolución verificada |
| --- | --- | --- | --- | --- |
| `vite` · `devDependencies` | `^8.3.4` | `8.3.4` | Crítica · CVE-2026-140097 · GHSA-p4f5-76q4-ffq7 · `>=8.3.0 <8.3.7` | Rango `^8.3.7`, lockfile `8.3.7` |
| `ws` · `dependencies` | `^8.22.0` | `8.22.0` | Alta · CVE-2026-140009 · GHSA-37g9-w4hg-h9qr · `>=8.0.0 <8.23.0` | Rango `^8.23.0`, lockfile `8.23.0` |

El aviso de Vite afecta al servidor de desarrollo. H1 reduce su alcance por defecto y cubre la exposición de archivos privados, un hallazgo distinto de la auditoría inicial. El aviso de `ws` afecta al runtime Node, que también monta Vite cuando se habilita el backend en desarrollo. El bind de M5 reduce el alcance por defecto. La admisión de sockets de H2 sigue siendo un control separado. Cloudflare usa sus WebSockets de plataforma. [Auditoría inicial](initial-security-audit.md) · [Runtime Node](../../server/node/runtime.ts)

Vite `8.3.7` satisface los rangos peer de `@vitejs/plugin-react`, `vitest` y `@vitest/mocker`. Ambos paquetes conservan sus requisitos de Node y `ws` conserva sus peers nativos opcionales, ausentes de la instalación. `@types/ws` conserva su versión. Queda por comprobar el funcionamiento de los hooks de Vite, su carga SSR y la configuración de Rolldown, así como el upgrade de Node, la compresión, el límite de mensajes y el latido de la aplicación. [Manifiesto](../../package.json) · [Lockfile](../../package-lock.json)

### Actualización manual y resultado de la revisión

Ejecutar desde la raíz del checkout. `--package-lock-only` permite revisar la resolución sin reemplazar todavía `node_modules`. Se mantienen los rangos con `^` y las clasificaciones actuales.

```sh
npm install --save-dev --save-exact=false --save-prefix='^' --package-lock-only --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ vite@8.3.7 &&
npm install --save-prod --save-exact=false --save-prefix='^' --package-lock-only --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ ws@8.23.0
git diff -- package.json package-lock.json
```

El diff actualiza solo los rangos directos de Vite y `ws`. Vite sube su piso de PostCSS de `^8.5.29` a `^8.5.32` y de Rolldown de `~1.2.12` a `~1.2.18`. El lockfile resuelve PostCSS `8.5.35` con `source-map-js@1.3.0` y Rolldown `1.2.19` con `@oxc-project/types@0.156.0` y sus 15 addons nativos actualizados. Las seis entradas nuevas son opcionales de desarrollo y pertenecen a la cadena del binding WASI de Rolldown. Lightning CSS sigue en `1.33.0`. `ws` conserva su grafo. npm también alineó la licencia raíz del lockfile con Apache-2.0 y marcó como `dev` los 20 paquetes de plataforma de TypeScript, con sus versiones y SRI previos.

Verifiqué los metadatos y los bytes de los **27 tarballs nuevos o actualizados** contra el registro oficial y el lockfile. Sus manifiestos carecen de hooks `preinstall`, `install` y `postinstall`. `@tybys/wasm-util` declara `prepare` para su build y pertenece a la cadena WASI opcional. La instalación aislada con los scripts deshabilitados terminó con código 0 y 71 paquetes. Los 48 paquetes omitidos fueron opcionales. `npm ls` confirmó Vite y `ws` en las versiones objetivo. El `node_modules` del checkout conserva las versiones anteriores.

`npm audit --json` terminó con código 0 y cero avisos, incluidos los dos GHSA del informe inicial. El resultado cubre los avisos conocidos del registro al momento de la consulta. [Auditoría anterior](npm-audit.json) · [Auditoría posterior](npm-audit-after.json)

Para repetir la verificación en una copia descartable con los manifiestos revisados:

```sh
npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
npm ls --depth=0 vite ws
npm audit --json --ignore-scripts --registry=https://registry.npmjs.org/ > docs/security/npm-audit-after.json
```

### Propuesta para validar después de la actualización

1. Usar una copia descartable con las versiones verificadas y los scripts de instalación deshabilitados. Retirar credenciales y acceso saliente antes de ejecutar el runner. La revisión de firmas, de procedencia del código fuente y de otros artefactos de publicación sigue abierta para el flujo de release.
2. Autorizar el chequeo de tipos y las regresiones dirigidas con datos sintéticos. Las pruebas de Vite y Node abren puertos efímeros en loopback durante el test. Ejecutar con los binarios locales ya instalados.

   ```sh
   npm --ignore-scripts run typecheck &&
   ./node_modules/.bin/vitest run tests/server/private-files.test.ts tests/server/service-bootstrap.test.ts tests/server/listener.test.ts tests/server/node.test.ts
   ```

3. Revisar que las pruebas cubran las rutas privadas de Vite, la preservación de tablas en Node y el Worker simulado, la política de Host y Origin, y la apertura y el latido normales de una sala por WebSocket. Reservar preview, D1 real y HTTPS/WSS desde otro equipo para una validación aislada aparte. El comando habitual de tipos sigue sin abarcar todos los archivos bajo `tests/server/`, como se indica en la revisión de fase 1.
