# Seguridad del flujo local de desarrollo

La implementación endurecida anterior queda en `2fc9219`. Estos cambios afectan las herramientas de desarrollo en Docker Sandbox. Las políticas externas de Docker Sandbox y los controles de la aplicación conservan su configuración.

| Medida | Justificación | Riesgo residual y protecciones vigentes |
| --- | --- | --- |
| Build y pruebas del checkout dentro de Docker Sandbox, sin una segunda capa de red y montajes por defecto | El trabajo diario reutiliza los archivos del checkout y evita copiar fuentes y dependencias en cada ejecución. | Los procesos pueden acceder a archivos y servicios que Docker Sandbox permita, incluido el HOME habitual. Los scripts limpian el entorno de build y pruebas, fijan `HEXP_DEV_ONLINE=0` y rechazan los archivos dotenv que cargaría Vite en esos modos. Usar código de confianza y fixtures sintéticos. |
| Reutilización del `node_modules` del checkout y de la caché habitual de npm | La instalación explícita solo se ejecuta si la metadata de la instalación deja de coincidir con el lockfile o faltan archivos requeridos. | La comparación de metadata no atestigua el contenido de paquetes ya instalados. Si necesita instalar, el script usa `npm ci`, el lockfile con sus comprobaciones de integridad, `--ignore-scripts` y el registro oficial. Puede contactar el registro según la política de Docker Sandbox. `--offline` limita la instalación a la caché. |
| Reutilización de builds con huella en el checkout | Evita recompilar al arrancar y permite separar build y ejecución. | La huella comprueba entradas para detectar desactualización. Carece de garantías de procedencia frente a modificaciones locales del artefacto. Los builds de auditoría siguen produciéndose e inspeccionándose en una copia separada. |
| Ejecución y detención local | El servidor utiliza los artefactos compilados del checkout. | Vite sigue ligado a `127.0.0.1:4173` con puerto estricto. Node sigue ligado a `127.0.0.1:8787` con el origen exacto y modo invitados. El arranque conserva el entorno limpio y los datos privados fuera del checkout y de la raíz servida. La detención verifica el token por modo y checkout y usa pidfd antes de enviar SIGTERM. Se mantienen los controles HTTP y WebSocket de la aplicación. |

## Auditorías con Bubblewrap

Prepará una copia separada del checkout con los archivos seleccionados, las dependencias verificadas y únicamente datos sintéticos. Seguí los criterios de [procedencia y aislamiento del informe anterior](validation-report.md#procedencia-y-aislamiento). El wrapper monta esa copia en `/work` y conserva el namespace de red con solo loopback, el entorno limpio y el `/tmp` privado. Las pruebas de auditoría deben usar puertos efímeros.

```sh
scripts/local/audit.sh "$COPIA_AISLADA" ./node_modules/.bin/vitest run --maxWorkers=2 tests/server/listener.test.ts
```
