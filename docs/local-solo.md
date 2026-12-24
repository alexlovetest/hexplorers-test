# Hexplorers en modo individual

## Preparar y arrancar

Desde la raíz del checkout en Docker Sandbox, usá Node.js 22.13 o posterior y npm. Para gestionar los servidores se requiere Linux con pidfd y Python 3.9 o posterior.

```sh
scripts/local/install.sh
scripts/local/build.sh solo
scripts/local/start.sh solo
scripts/local/status.sh solo
scripts/local/stop.sh solo
```

La instalación reutiliza `node_modules` cuando coincide con el lockfile y usa la caché habitual de npm. Si necesitás trabajar sin red, usá `scripts/local/install.sh --offline`. El build reutiliza los artefactos cuya huella coincide con las entradas actuales. Los builds previos sin huella requieren una compilación inicial. El arranque requiere un build vigente.

Con un build vigente, usá `scripts/local/restart.sh solo` o `scripts/local/restart.sh multiplayer` para detener y volver a arrancar el modo elegido.

El preview escucha en `127.0.0.1:4173`. El modo `multiplayer` escucha en `127.0.0.1:8787`. Los PID, datos del piloto y logs se guardan bajo `${XDG_STATE_HOME:-$HOME/.local/state}/hexplorers-local`, separados por checkout. Si necesitás otra ruta, fijá `HEXP_STATE_HOME` a un directorio persistente y escribible fuera del checkout, y usá el mismo valor para todos los comandos.

Para una prueba dirigida, ejecutá `scripts/local/test.sh tests/server/listener.test.ts`. `scripts/local/test.sh --all` corre la suite general. El resumen incluye la ruta al log completo. [Procedimiento de auditoría con Bubblewrap](security/local-workflow.md#auditorías-con-bubblewrap)

## Acceder con el túnel SSH de Visual Studio Code

1. Abrí el workspace en una ventana de VS Code conectada al sandbox con **Remote - SSH**.
2. Abrí **Ports** y elegí **Forward a Port**. Ingresá `4173`. Si VS Code ya detectó el puerto, usá esa fila.
3. Confirmá que la dirección local sea `127.0.0.1:4173` o `localhost:4173` y que el puerto tenga visibilidad privada si la interfaz muestra esa opción. Si el `4173` local está ocupado, liberalo y fijá el puerto local en `4173` con **Change Local Address Port**.
4. Abrí `http://127.0.0.1:4173/` en el navegador de tu equipo, elegí **Singleplayer** y luego **Set sail**.

El túnel usa la sesión SSH de VS Code. El preview sigue escuchando en loopback del sandbox y el cliente funciona sin el backend online.
