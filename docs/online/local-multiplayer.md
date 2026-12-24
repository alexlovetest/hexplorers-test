# Hexplorers 0.2 · Piloto multijugador local

El piloto usa invitados y salas del servidor Node. El anfitrión comparte un código de seis caracteres, un enlace o su QR. Cada invitado tiene 12 horas desde la creación de su sesión. Conservá la pestaña para volver al mismo asiento después de un corte o una recarga. **Perfil → Cerrar sesión de invitado** revoca la sesión también en el servidor.

## Preparar y arrancar en loopback

Usá Node.js 22.13 o posterior y las dependencias del lockfile. Para preparar otra instalación, seguí la [instalación limpia del modo individual](../local-solo.md#preparar-y-arrancar), con `npm ci --ignore-scripts --no-audit --no-fund` y el registro oficial. Las versiones de Vite y ws son 8.3.7 y 8.23.0.

En la copia aislada, ejecutá estos comandos mediante el wrapper de Bubblewrap del [informe de validación](../security/validation-report.md).

```sh
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json --noEmit
./node_modules/.bin/vitest run --maxWorkers=6 --no-color
HEXP_DEV_ONLINE=0 ./node_modules/.bin/vite build
HEXP_DEV_ONLINE=0 ./node_modules/.bin/vite build --ssr server/node/main.ts --outDir dist-server --emptyOutDir
node scripts/checks/multiplayer-local.mjs
```

Desde la carpeta que contiene los dos builds inspeccionados y las dependencias verificadas, iniciá el servidor en primer plano.

```sh
hexplorers_state="${hexplorers_state:-${XDG_STATE_HOME:-$HOME/.local/state}/hexplorers-pilot}"
hexplorers_node="$(command -v node)"
mkdir -p -m 700 "$hexplorers_state/home" "$hexplorers_state/data"

env -i HOME="$hexplorers_state/home" PATH="$(dirname "$hexplorers_node"):/usr/bin:/bin" \
  PORT=8787 PUBLIC_URL=http://127.0.0.1:8787 \
  HEXP_LOCAL_MULTIPLAYER=1 HEXP_LOCAL_DATA_DIR="$hexplorers_state/data" \
  "$hexplorers_node" dist-server/main.js
```

Detenelo con **Ctrl+C**. Para reiniciar, ejecutá el mismo bloque y conservá el directorio de datos. Usá un directorio de datos nuevo para una prueba descartable. Ubicalo fuera del checkout y de la raíz de archivos servidos. Node escucha únicamente en `127.0.0.1:8787` y termina si el puerto ya está ocupado.

```sh
curl --noproxy 127.0.0.1 -fsS http://127.0.0.1:8787/api/config
```

La respuesta debe incluir `"localGuestsOnly":true` y `"online":true`. La vista previa individual usa el puerto 4173.

El piloto de esta validación quedó iniciado en segundo plano. Para detenerlo en este sandbox, verificá el proceso con `ps` y enviá `SIGTERM`. Para reiniciar con esa misma copia, entrá en `/tmp/hexplorers-v02.8dbqvgX1/validation-work`, fijá `hexplorers_state=/tmp/hexplorers-v02.8dbqvgX1/pilot-run` y ejecutá el bloque de arranque con ese valor.

```sh
hexplorers_pid="$(cat /tmp/hexplorers-v02.8dbqvgX1/pilot-run/pid)"
ps -p "$hexplorers_pid" -o pid,command
kill -TERM "$hexplorers_pid"
```

## Acceso y aceptación por túnel SSH

1. En VS Code **Remote - SSH**, abrí **Ports → Forward a Port** y reenviá **8787** a **127.0.0.1:8787** en tu equipo. Mantené el puerto privado. Abrí [http://127.0.0.1:8787/](http://127.0.0.1:8787/) con esa IP y puerto exactos.
2. Abrí dos perfiles independientes de navegador con alias sintéticos. En uno, entrá a **Multijugador → Crear una sala**. En el segundo, elegí **Unirse con un código** o pegá el enlace.
3. Elegí asientos y colores distintos, agregá un bot y cambiale la dificultad. Verificá que solo el anfitrión pueda ajustar reglas e iniciar. Marcá al invitado como listo e iniciá.
4. Completá la colocación inicial y un comercio entre ambos. Cada jugador debe ver su propia mano y la información pública del otro. Recargá el segundo cliente y confirmá que vuelve al asiento con el tablero sincronizado.
5. En una sala en preparación, abrí el enlace para espectadores en otro perfil. Desactivá **Espectadores** desde el anfitrión y comprobá que la sesión se cierre y que el enlace ya no admita espectadores. Probá también copiar el enlace y generar el QR de invitación. El QR de loopback requiere que el dispositivo donde se abre tenga acceso al mismo túnel.
6. Probá un cliente en español y el otro en inglés. Verificá que el cambio en **Ajustes → Idioma** conserve la partida.

Después de la aceptación, prepará el tag anotado sobre el commit validado. Comprobá primero que el nombre esté libre.

```sh
git status --short
git tag --list v0.2.0
git tag -a v0.2.0 -m "Hexplorers 0.2.0 — Multijugador local seguro"
```

## Diseño para celulares en LAN · pendiente de autorización

Usar un proxy TLS instalado en el equipo anfitrión. Mantener Node en loopback del sandbox y reenviar su puerto privado mediante Remote SSH. El proxy escucha solo en la IP LAN del anfitrión y usa el túnel como upstream. En el sandbox se reinicia Node con `PUBLIC_URL=https://mesa.hexplorers.test` y el mismo `PORT=8787`. El navegador y el WebSocket usan ese origen exacto.

- Resolver el nombre elegido en el DNS local hacia el proxy. Emitir un certificado con SAN para ese nombre mediante una CA local dedicada. Importar solo el certificado público de la CA en los equipos autorizados. En iOS, verificar la confianza completa del perfil. Guardar las claves privadas fuera del repo y del directorio servido.
- Configurar el firewall del host para permitir TCP 443 solo desde las IP de los equipos de prueba. Restringir el proxy a la interfaz LAN y conservar el puerto Node dentro del túnel. Al terminar, cerrar el listener y retirar el permiso del firewall.
- Preservar el `Host` público y el `Origin` del navegador en el upstream. Reenviar el upgrade WebSocket y limitar cuerpos HTTP en el proxy a 128 KiB. Node usa la IP real del socket y descarta la IP declarada en cabeceras, por lo que todos los clientes detrás del túnel comparten cuotas. Probar reconexiones simultáneas antes de permitir el piloto en LAN.
- Comprobar en Android e iOS que el certificado sea confiable, que `wss://` conecte desde el mismo origen, que el QR anuncie el nombre HTTPS y que un dispositivo fuera de la lista no pueda conectarse. Repetir las verificaciones de asientos, privacidad y revocación con dos dispositivos.

Ejemplo de **Caddyfile para revisar antes de aplicar**, con una IP de documentación como marcador. Caddy se ejecutaría en el host, donde el túnel escucha en `127.0.0.1:8787`.

```caddyfile
{
    auto_https disable_redirects
}

https://mesa.hexplorers.test {
    bind 192.0.2.10
    tls internal
    request_body {
        max_size 128KiB
    }
    reverse_proxy 127.0.0.1:8787 {
        header_up Host {host}
    }
}
```

El piloto depende de una red de confianza y de los códigos compartidos entre sus participantes. Los códigos permiten solicitar acceso a la sala y, según la configuración, mirar la partida. Compartí el enlace de transferencia de asiento únicamente con el dispositivo que debe tomar el control.
