# Hexplorers en modo individual

Este procedimiento sirve el build estático mediante Vite Preview en `127.0.0.1:4173`. Abrí una terminal en la raíz del checkout, con Node.js y npm disponibles, sin credenciales reales ni archivos `.env` locales. Para el checkout validado se usó Node.js 22.24.0 y npm 10.9.9.

## Preparar y arrancar

Prepará un entorno temporal sin configuración de npm ni credenciales de usuario. Cuando cambie el lockfile, instalá desde el registro oficial con los scripts deshabilitados. Si ya contás con una caché verificada que contiene los paquetes del lockfile, podés sumar `--offline --cache=/ruta/a/la/cache` al comando de instalación.

```sh
hexplorers_run=$(mktemp -d)
mkdir "$hexplorers_run/home"
touch "$hexplorers_run/user.npmrc" "$hexplorers_run/global.npmrc"
hexplorers_path="$(dirname "$(command -v node)"):/usr/bin:/bin"

env -i HOME="$hexplorers_run/home" PATH="$hexplorers_path" \
  npm ci --ignore-scripts --no-audit --no-fund \
  --registry=https://registry.npmjs.org/ \
  --userconfig="$hexplorers_run/user.npmrc" \
  --globalconfig="$hexplorers_run/global.npmrc" &&
env -i HOME="$hexplorers_run/home" PATH="$hexplorers_path" \
  npm ls --depth=0 vite ws \
  --userconfig="$hexplorers_run/user.npmrc" \
  --globalconfig="$hexplorers_run/global.npmrc"
```

Para este lockfile, las versiones esperadas son `vite@8.3.7` y `ws@8.23.0`. Después de cambiar el código, reconstruí solo el cliente. En modo individual, mantené `HEXP_DEV_ONLINE=0`. Si `4173` está ocupado, `--strictPort` hace que Vite se detenga para que puedas liberar ese puerto.

```sh
env -i HOME="$hexplorers_run/home" PATH="$hexplorers_path" HEXP_DEV_ONLINE=0 \
  npm --ignore-scripts run build &&
env -i HOME="$hexplorers_run/home" PATH="$hexplorers_path" HEXP_DEV_ONLINE=0 \
  ./node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort
```

Si `dist/` ya está actualizado, basta el último comando. Usá `Ctrl+C` para cerrar un preview iniciado en esa terminal. Con el preview activo, podés comprobar desde el sandbox que el cliente responde y que la API está deshabilitada. Los resultados esperados son `200` y `404`, respectivamente.

```sh
curl --noproxy 127.0.0.1 -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4173/
curl --noproxy 127.0.0.1 -sS -o /dev/null -w '%{http_code}\n' \
  -H 'Accept: application/json' http://127.0.0.1:4173/api/config
```

## Acceder con el túnel SSH de Visual Studio Code

1. Abrí el workspace en una ventana de VS Code conectada al sandbox con **Remote - SSH**.
2. Abrí **Ports** y elegí **Forward a Port**. Ingresá `4173`. Si VS Code ya detectó el puerto, usá esa fila.
3. Confirmá que la dirección local sea `127.0.0.1:4173` o `localhost:4173` y que el puerto tenga visibilidad privada si la interfaz muestra esa opción. Si el `4173` local está ocupado, liberalo y fijá el puerto local en `4173` con **Change Local Address Port**.
4. Abrí `http://127.0.0.1:4173/` en el navegador de tu equipo, elegí **Singleplayer** y luego **Set sail**.

El túnel usa la sesión SSH de VS Code. El preview sigue escuchando en loopback del sandbox y el cliente funciona sin el backend online.
