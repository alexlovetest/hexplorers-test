# Hexplorers v0.4.0 · Modo compañero

**Objetivo.** Ofrecer una interfaz móvil opcional para partidas base multijugador. Completo sigue como modo predeterminado con sus tableros 2D y 3D. Compañero usará la misma sesión del jugador y abrirá el mapa 2D cuando haga falta. [Plan aprobado](docs/companion-mode-v0.4.0.md)

**Estado.** `feature/mobile-companion` parte de `v0.3.0` (`af22a8b`). La etapa 1 terminó en `b603fff`. `OnlineSession` coordina la sala, `RoomClient` conserva el socket y el host remoto, y el presentador confirma `seen`. El servidor conserva el reloj, las reglas y los permisos. [Sesión online](src/online/session.ts) · [Presentación](src/app/session.ts)

**Decisiones.** Priorizar la elección persistente en los ajustes del menú principal y la sala, antes de iniciar los gráficos. Mantener el mapa durante selecciones espaciales obligatorias consecutivas y ofrecer Completo para expansiones sin cobertura. Evaluar más adelante el cambio de interfaz durante una partida. [Alcance aprobado](docs/companion-mode-v0.4.0.md#7-decisiones-aprobadas)

**Pruebas.** Pasaron 69 pruebas dirigidas en 13 archivos sobre la base 0.3, y 78 en 16 archivos tras la etapa 1. Cubrieron el ciclo del host, jugadas en tránsito sin duplicados, reconexión por lote y snapshot, reloj, comercio, privacidad, proyector y lógica de vista 2D. `scripts/local/build.sh multiplayer` completó ambos chequeos TypeScript y builds de producción. [Pruebas de sesión](tests/online/session.test.ts)

**Pendientes.** En esta rama falta la revisión gráfica manual de Completo 2D y 3D, espectador y proyector. Siguen abiertas las pruebas con móviles físicos, QR con cámara y LAN. La continuidad de pantalla completa y Screen Wake Lock depende del navegador y del sistema. [Riesgos del piloto](docs/releases/v0.2.0.md#riesgos-residuales) · [Validación del proyector](docs/releases/v0.3.0.md#cierre-de-la-030)

**Próxima tarea.** Etapa 2, pendiente de autorización. Añadir el selector y la preferencia persistente, y permitir la entrada al panel Compañero sin iniciar la GPU. [Plan incremental](docs/companion-mode-v0.4.0.md#5-plan-incremental)

**Versiones cerradas.** [0.1.0](docs/releases/v0.1.0.md) · [0.2.0](docs/releases/v0.2.0.md) · [0.3.0](docs/releases/v0.3.0.md)
