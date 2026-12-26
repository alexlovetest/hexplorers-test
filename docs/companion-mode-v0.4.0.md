# Hexplorers v0.4.0 · Plan del modo compañero

**Estado** · Arquitectura y decisiones funcionales aprobadas el 26 de diciembre de 2026. La autorización de implementación cubre únicamente la etapa 1.

Cada jugador podrá elegir **Completo** o **Compañero** para su partida. Compañero prioriza la mano, el turno y las acciones mientras una pantalla aparte proyecta el tablero. El mapa 2D se abre cuando una acción requiere elegir una ubicación y queda disponible para consulta. Completo conserva íntegramente los tableros actuales 2D y 3D. La prioridad es elegir en los ajustes del menú principal y en la sala de espera, antes de inicializar los gráficos. La alternancia durante una partida, si puede realizarse con la misma identidad, asiento, conexión y estado y con un alcance acotado, podrá incorporarse después. [Roadmap 0.4](roadmap.md#5-interfaz-móvil-de-jugador-sin-3d--04) · [Cierre de la 0.3](releases/v0.3.0.md)

## 1. Diagnóstico técnico

- `RoomClient` mantiene la conexión y la reconexión. `RemoteHost` entrega la vista filtrada del asiento, envía acciones y confirma con `seen` la secuencia que ya se presentó. El servidor decide las reglas, el reloj y los permisos. [Conexión](../src/online/client.ts) · [Host remoto](../src/online/remoteHost.ts) · [Validación de jugadas](../server/room/table.ts)
- El HUD compacto responde al tamaño de pantalla. El arranque sondea la GPU, `Session` crea `World` y `Presenter` combina decisiones, estado visible y animaciones. El SVG usa el encuadre de la cámara 3D y delega la selección a `BoardInput`. Al mostrar el SVG, el mundo 3D sigue inicializado y reduce la frecuencia de dibujo. [Arranque](../src/app/bootstrap.ts) · [Sesión](../src/app/session.ts) · [Presentador](../src/game/presenter.ts) · [Mapa SVG](../src/ui/FlatBoard.tsx) · [Cambio de vista](../src/app/viewMode.ts)

## 2. Componentes reutilizables

| Área | Reutilización |
| --- | --- |
| Mano y acciones | `HandChips`, `CompactActions`, `Cards`, los selectores de disponibilidad y `COSTS`. Extraer las dependencias de sesión y escena de los controles que deban cargarse por sí solos. [Controles compactos](../src/ui/Compact.tsx) · [Cartas](../src/ui/Cards.tsx) · [Acciones](../src/game/commands.ts) |
| Decisiones y comercio | Reutilizar los diálogos de descarte, víctima, Invención y Monopolio, los controles de cartas de desarrollo y el comercio con banco, puertos y jugadores. Conservar ofertas entrantes y salientes, respuestas, contraofertas y retiros. [Diálogos](../src/ui/Modals.tsx) · [HUD](../src/ui/Hud.tsx) · [Comercio con el banco](../src/ui/SupplyTrade.tsx) |
| Tableros | Compartir las capas SVG, el zoom y la selección por identificadores de vértice, arista y hexágono. Calcular el encuadre 2D a partir de la geometría visible y el tamaño del panel. Reutilizar `World` y `BoardView` en Completo. [Mapa SVG](../src/ui/FlatBoard.tsx) · [Zoom](../src/app/flatZoom.ts) · [Interacción](../src/app/input.ts) · [Tablero 3D](../src/render/board/boardView.ts) |
| Estado de partida | Compartir reloj, estado de conexión, avisos y catálogos de español e inglés. Usar la vista filtrada del asiento también al dibujar el mapa. [Estado online](../src/online/store.ts) · [Datos visibles](../src/engine/view.ts) · [Traducciones](../src/i18n/) |

## 3. Alternativas

| Alternativa | Ventaja | Desventaja |
| --- | --- | --- |
| Ocultar el tablero dentro del HUD móvil actual | Es el cambio más pequeño y permite probar pronto la disposición de controles. | Arranca `World` y conserva el acoplamiento entre el SVG, la cámara y la escena. Sirve como prototipo de interacción. |
| Dos presentaciones sobre una sesión compartida, con 3D bajo demanda **(recomendada)** | Permite entrar al compañero sin GPU y alternar en la misma partida. Reutiliza los controles y ambos tableros. | Requiere extraer lógica de presentación ligada a `World` y comprobar qué recursos se liberan al salir de Completo. |
| Cliente compañero independiente con su propia sesión | Facilita aislar las dependencias gráficas del arranque. | Duplica admisión, reconexión y avisos, y complica conservar el mismo socket al alternar. |

## 4. Arquitectura recomendada

Una sesión online conserva `RoomClient`, `RemoteHost`, el asiento y el estado de partida. Completo y Compañero comparten la interpretación de la fase, los destinos válidos y el envío de acciones. El modo se guarda como preferencia local y usa el saludo de jugador existente. Espectador y proyector conservan sus entradas y permisos. Las reglas y validaciones siguen en el servidor.

La presentación activa llama a `RemoteHost.presented(seq)` cuando la vista de esa secuencia está disponible para el jugador. Compañero puede hacerlo sin esperar animaciones. Al cambiar de presentación, la sesión conserva la jugada en tránsito y entrega la vista vigente. Durante una resincronización, los envíos quedan bloqueados hasta presentar la vista recuperada. Las decisiones obligatorias se reconstruyen desde el estado recibido, las selecciones obsoletas se descartan y las jugadas pendientes requieren confirmación del usuario antes de volver a enviarse. [Contrato del host](../src/game/host.ts) · [Sincronización y reloj](online/ARCHITECTURE.md)

| Situación | Comportamiento propuesto |
| --- | --- |
| Consultar el tablero | Abrir el mapa 2D con el botón **Mapa** y regresar manualmente al panel. |
| Construcción opcional | Abrir el mapa al elegir la acción y volver al panel al cancelar o cuando el estado recibido confirme la jugada. Si el servidor la rechaza, conservar la tarea mientras siga disponible y actualizar los destinos válidos. |
| Colocación inicial | Mantener el mapa entre poblado y camino. Volver al panel al terminar las selecciones de ese asiento. |
| Ladrón y cartas de desarrollo | Abrir el mapa para mover al ladrón, incluido el Caballero, y para colocar caminos gratuitos. Mantenerlo mientras queden selecciones espaciales exigidas por la partida. Usar los diálogos existentes para elegir víctima, Invención y Monopolio. |
| Descarte obligatorio | Mostrar el diálogo cuando el asiento deba descartar, incluso fuera de su turno. Recuperarlo tras reconectar si la decisión sigue pendiente. |
| Comercio | Mostrar el banco, los puertos y las ofertas desde el panel. Actualizar o retirar los controles al cambiar la oferta o vencer su validez. |

**Ciclo del 3D.** La entrada directa a Compañero evita cargar `three/webgpu` e inicializar `World`. Tras usar Completo, suspender el bucle 3D reduce el trabajo por cuadro y facilita el regreso, con el coste de conservar memoria gráfica. Desmontar con `World.dispose()` y limpiar suscripciones y trabajos pendientes libera más recursos y exige reconstruir la escena al regresar. Medir ambas opciones. Usar la suspensión durante la transición y adoptar el desmontaje al permanecer en Compañero si el coste de regreso resulta aceptable. Si se pierde el contexto gráfico, Compañero debe seguir disponible con la misma sesión. [Liberación de recursos](../src/render/World.ts) · [Renderizador](../src/render/core/stage.ts)

## 5. Plan incremental

| Etapa | Archivos principales previstos | Criterios de aceptación |
| --- | --- | --- |
| 1. Separar sesión online y escena | `src/app/session.ts`, `src/online/session.ts`, `tests/online/session.test.ts` | La sesión online conserva el socket y el host al desvincular la presentación. El presentador actual conserva `seen`, el tratamiento de jugadas en tránsito, la resincronización y el reloj. Completo en 2D y 3D, espectador y proyector conservan sus recorridos. |
| 2. Montar el panel compañero | `src/main.tsx`, `src/app/bootstrap.ts`, `src/ui/App.tsx`, `src/ui/online/Harbour.tsx`, `src/ui/Compact.tsx`, `src/ui/Hud.tsx`, `src/ui/Modals.tsx`, `src/i18n/` | Los ajustes del menú principal y la sala permiten elegir y recordar la presentación antes de levantar la escena. La entrada directa muestra mano, cartas, costes, turno y comercio en ambos idiomas sin cargar `three/webgpu` ni solicitar un contexto WebGPU o WebGL. |
| [3. Abrir el mapa según la acción](#etapa-3-mapa-2d-bajo-demanda) | `src/ui/FlatBoard.tsx`, `src/app/flatZoom.ts`, `src/app/input.ts`, `src/game/commands.ts`, `src/game/presenter.ts`, `src/game/store.ts` | El SVG muestra el tablero visible y permite seleccionar por toque, teclado y lector de pantalla. Se completan la colocación inicial, las construcciones, el movimiento del ladrón y los caminos gratuitos. Al cerrar el mapa, el foco vuelve al control correspondiente. |
| 4. Validar reconexión y ciclo del 3D | `src/app/session.ts`, `src/app/bootstrap.ts`, `src/app/viewMode.ts`, `src/render/World.ts`, `src/render/core/stage.ts`, `tests/`, `scripts/checks/` | Se completa una partida base en loopback con un compañero, un jugador completo y un proyector. Si se incorpora el cambio durante una partida, se valida que conserva la sesión, evita envíos duplicados, detiene los cuadros 3D al salir de Completo y reconstruye la escena desde la vista actual si se desmontó. |

### Etapa 3. Mapa 2D bajo demanda

1. **Separar el SVG de `World` y de la cámara 3D.** Extraer de `src/ui/FlatBoard.tsx` el dibujo y los gestos compartidos. El componente recibirá la vista, el encuadre, los destinos y las funciones de interacción. Compañero calculará el encuadre con la geometría visible del tablero y el tamaño del contenedor, y reutilizará `src/app/flatZoom.ts` para zoom, arrastre y reajuste. `src/app/viewMode.ts` y `src/app/mapFit.ts` seguirán coordinando la transición 2D/3D de Completo.
2. **Compartir los destinos legales.** Llevar la lógica de selección de la partida base de `src/game/presenter.ts` y `src/app/input.ts` a `src/game/commands.ts`, reutilizando `Interaction` e `interactionSpots` de `src/game/store.ts`. Los toques en el SVG y los botones de destino con nombres accesibles usarán los mismos identificadores de vértice, arista y hexágono y el mismo control de confirmación.
3. **Abrir y cerrar según la acción.** Desde `src/ui/Companion.tsx`, `src/ui/Compact.tsx` y `src/ui/Hud.tsx`, abrir el mapa al elegir una construcción opcional y permitir cancelarla antes del envío. Abrirlo automáticamente cuando la vista confirmada del asiento exija una selección, también después de jugar Caballero o Construcción de Caminos. Mantenerlo abierto entre pasos espaciales consecutivos del mismo asiento. Al cerrarlo, enfocar el diálogo siguiente si corresponde. En los demás casos, volver al control de origen si está disponible o al estado del turno. Adaptar `src/styles/companion.css` y los catálogos de `src/i18n/`.
4. **Esperar la confirmación del servidor.** En `src/game/companion.ts` y `src/online/remoteHost.ts`, reutilizar la sesión y los mensajes de red existentes. Bloquear nuevos envíos mientras haya una jugada pendiente. Avanzar o cerrar el mapa al aplicar el registro del servidor. Ante un rechazo, vencimiento o reconexión, liberar la selección pendiente, mostrar el estado correspondiente y recalcular los destinos desde la última vista filtrada y sincronizada del asiento. Permitir omitir caminos gratuitos cuando el motor ofrezca esa acción.

**Riesgos y verificación de la etapa**

- **Regresión visual o carga del motor 3D.** Comprobar el encuadre y la transición de Completo 2D/3D. Ampliar `scripts/checks/companion-gpu.mjs`, versionado en `f3bae7a`, para verificar en el piloto local que Compañero registra cero cargas del motor 3D y cero solicitudes de contexto WebGPU o WebGL, adaptador o dispositivo en la sala, al entrar o reabrir una partida y al usar el mapa. Reutilizar Playwright Core y el ejecutable de Chrome Headless Shell disponible mediante `CHROME_PATH`.
- **Destinos obsoletos o cierres prematuros.** Ampliar `tests/online/session.test.ts` para cubrir las acciones espaciales de la etapa, el doble envío, el rechazo y la reconexión. Una acción rechazada deja el tablero tal como lo confirmó el servidor y permite volver a elegir si la acción sigue disponible.
- **Accesibilidad y gestos.** Verificar los criterios de la tabla en el navegador y comprobar con lector de pantalla los anuncios del paso, los destinos y los errores. Arrastrar o pellizcar el mapa no confirma una jugada.

## 6. Pruebas, privacidad y rendimiento

- **Pruebas dirigidas.** Usar `scripts/local/test.sh <filtro>` para decisiones, `RemoteHost`, resincronización, visibilidad y proyector. Cubrir el cambio de interfaz con jugada en tránsito, la reconexión por lote y por snapshot, la retirada de una oferta antes de responder, el descarte fuera del turno propio y el rechazo de una selección obsoleta. Completar el recorrido en un navegador en español e inglés y comprobar las regresiones de Completo, espectador y proyector. [Decisiones](../tests/decisionFlows.test.ts) · [Host remoto](../tests/online/remoteHost.test.ts) · [Resincronización](../tests/server/resync.test.ts) · [Proyector](../tests/server/projector.test.ts)
- **Privacidad.** Comparar mensajes e interfaz de dos asientos, un espectador y un proyector con manos distintas. Comprobar bienvenida, snapshot, parches y reconexión. La composición de la mano y las decisiones privadas solo están disponibles para su destinatario. El proyector recibe la vista pública. El almacenamiento local de la presentación guarda solo el modo elegido. [Visibilidad](../tests/online/visibility.test.ts) · [Pruebas de no interferencia](../tests/online/noninterference.test.ts)
- **Rendimiento.** Comparar la misma partida en Completo y Compañero, en frío y con caché. Medir el tiempo al primer control utilizable, bytes transferidos, latencia de apertura del mapa, cuadros 3D y memoria tras alternancias repetidas. Verificar cero solicitudes de contexto 3D en la entrada directa y cero cuadros 3D en reposo en Compañero. La medición en dispositivos físicos queda pendiente de un entorno autorizado. La matriz incluye Android Chrome y Safari en iPhone, navegador y PWA, rotación, y regreso desde segundo plano. [Compatibilidad móvil](roadmap.md#2-compatibilidad-móvil) · [Medición de arranque](../scripts/checks/loadtime.mjs) · [Perfiles de rendimiento](../scripts/checks/perf.mjs)

## 7. Decisiones aprobadas

1. **Alcance.** Multijugador y partida base completa en v0.4.0. Para partidas con expansiones sin cobertura, indicar la disponibilidad y ofrecer Completo antes de jugar.
2. **Elección y persistencia.** Usar Completo como valor inicial. Recordar la elección individual en el navegador y priorizar los ajustes del menú principal y la sala de espera. Evaluar el cambio en partida después de validar la selección inicial. Si exige una refactorización amplia, aplazarlo.
3. **Acceso al 3D.** Usar 2D bajo demanda en Compañero. Ofrecer 2D y 3D en Completo, con toda la funcionalidad actual.
4. **Cierre de secuencias obligatorias.** Mantener el mapa mientras haya selecciones espaciales consecutivas y regresar al panel o al diálogo que corresponda al finalizar.

El piloto previsto se limita al entorno local en loopback. La aprobación funcional cubre el plan. La etapa 1 es la única autorizada para implementación en esta entrega. La selección inicial, la entrada directa sin GPU y el panel de Compañero corresponden a etapas posteriores. [Ciclo local](local-solo.md#preparar-y-arrancar)
