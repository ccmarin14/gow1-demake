# Arquitectura

El estado medido del proyecto y sus pendientes están en [`estado.md`](estado.md); la dirección creativa y la especificación de cada mecánica, en [`direccion.md`](direccion.md).

## Flujo de datos

```text
Teclado / botones táctiles → InputManager → acciones de dominio
                                   ↓
                     Simulación determinista (60 Hz, src/sim/)
                                   ↓ snapshot + avisos (impacto, golpe)
        ShellScene → PlayerView · EnemyView · WeaponLayer · VfxLayer · RipHalves · HudLayer
                                   ↓ eventos de sonido
                     SoundManager (Web Audio, src/audio/)
```

La simulación no sabe nada de Phaser ni del audio: dice **dónde está cada entidad y qué pasó en este tick**; la presentación decide **cómo se ve y suena**. Un efecto de presentación se dispara por **cambio de estado** (el flanco), nunca por igualdad de tick, porque la escena corre una vez por fotograma de pantalla y la simulación por tick.

## Módulos principales (`src/`)

| Ruta | Responsabilidad |
| --- | --- |
| `src/sim/` | Estado autoritativo (`world.ts`), movimiento, salto y plataformas (`movement.ts`, `vertical.ts`, `roll.ts`), combate (`guard.ts`, `damage.ts`, `magic.ts`; `strike.ts`: los golpes de □ y △ como datos, D-37; `grab.ts`: la máquina de estados del agarre de ○), IA (`legionnaire.ts`, `archer.ts`, `hydra.ts`), oleadas y arenas, cofres, orbes, checkpoints y escenarios. |
| `src/config.ts` | Todos los números de balance, tiempos y geometría (`CONFIG`). El bloque `player.grab` fija los tiempos del agarre, el hitstop y la sacudida de cada golpe de ○. |
| `src/input/` | Teclado y botones táctiles a acciones de dominio. |
| `src/assets/` | `manifest.ts` (claves de texturas), `kratos-anchors.json` y `legionnaire-anchors.json` (puntos del esqueleto 3D por cuadro: manos, cuello, espalda; los usan `WeaponLayer` y `grabPose`). |
| `src/scene/ShellScene.ts` | Conecta el bucle de simulación con vistas, cámara, efectos y sonido (los efectos por flanco con `crosses`). |
| `src/scene/PlayerView.ts`, `EnemyView.ts` | Eligen el cuadro de Kratos y del legionario y los colocan; sombra de contacto. |
| `src/scene/grabPose.ts` | Funciones puras que deciden qué cuadro y dónde dibujar a Kratos y a la víctima en el agarre, a partir de anclajes; las usan las vistas, los efectos y las pruebas de contacto. |
| `src/scene/RipHalves.ts` | Las dos mitades del desgarro (*Rip*): física simple, borde rojo y desvanecimiento. |
| `src/entities/WeaponLayer.ts` y `pixelBuffer.ts`, `pixelLayer.ts`, `strikeArt.ts`, `strikeWindow.ts` | Las Espadas del Caos: a la espalda, en la mano (puñaladas, *Toss*) y en los golpes (hoja, cadena, estela de fuego, destello), dibujadas en un búfer de píxeles por capa de profundidad. |
| `src/scene/VfxLayer.ts` | Lluvia, relámpagos, chispas, sangre y polvo. |
| `src/ui/` | `HudLayer.ts` (salud, maná, orbes, jefe), `GameFlowOverlay.ts` (victoria, derrota) y `fitGame.ts` (tamaño del juego en la página). |
| `src/ui/menu/` | Título y pausa. `menuFlow.ts` (sin Phaser) abre y cierra los menús según `flowState`, da un paso por tick y ejecuta lo elegido en `World`; `ShellScene` solo le pasa los controles y dibuja. `World` no arranca, reinicia ni reaparece con botones desde el título o la pausa; `loadScenario` cierra cualquier menú (D-30). |
| `src/settings.ts` | Guarda las opciones del jugador en el dispositivo y las traduce a efectos. Toda sacudida de cámara pasa por `ShellScene.shakeCamera` y todo destello nuevo debe respetar `setFlashScale` (`src/config.ts`). |
| `src/scene/SealLayer.ts` y `src/entities/sealArt.ts` | El sello de los bloques de hordas (D-63): prepara el velo antes de la pelea y lo dibuja según su estado. Los bloques son datos en `CONFIG.map.level1.blocks`; `World` los cierra, abre y reinicia. |
| `src/sim/temper.ts` | Cuánto presiona un legionario según su horda (`CONFIG.enemy.legionnaire.hordes`): velocidad, espera en guardia y pausa entre golpes. El dato es `horde` en cada soldado del nivel. |
| `src/sim/kratosPose.ts` y `src/sim/kratos-silhouettes.json` | Qué cuadro de Kratos se ve (`PlayerView` muestra el que este módulo nombra) y qué píxeles cubre. Las flechas chocan con esa silueta, no con una caja. El JSON se genera desde `grids/kratos/` con `python3 scripts/kratos_silhouettes.py` cada vez que cambia un cuadro; `tests/arrow-contact.test.ts` falla si quedó viejo. |
| `ArcherView` (`src/scene/EnemyView.ts`) y `src/entities/archerArt.ts` | El arquero: `ArcherActor` elige el cuadro según su estado y recuerda lo que la simulación no guarda (distancia caminada, giro, aterrizaje, muerte); `ArrowView` dibuja la flecha. Los anclajes del cuello, la cintura y la punta de la flecha salen de `src/assets/archer-anchors.json`. |
| `src/input/endScreen.ts` | Textos y toque de las pantallas de victoria y derrota. |
| `src/sim/altar.ts`, `src/scene/AltarLayer.ts`, `src/entities/altarArt.ts` | El altar que da la *Ira de Poseidón* en `level1`. `ownsMagic` (`src/sim/magic.ts`) dice si Kratos la tiene; lo leen el HUD y los menús. |
| `src/audio/` | `blowSound.ts` (qué suena con cada ataque y material, y a qué nivel), `worldSound.ts` (los demás sonidos), `worldCues.ts` (qué suena al cambiar el estado del mundo entre dos cuadros de pantalla), `recordings.ts` (tabla generada de las tomas grabadas), `samples.ts` (carga en segundo plano, turno de las tomas y mezcla de las grabaciones), `SoundManager.ts` (reproducción, respaldo sintetizado, volúmenes y contadores). |
| `src/dev/harness.ts` | `window.__GOW8B` en desarrollo (`snapshot`, `loadScenario`, `reset`, `step`, `advance`, `metrics`). |

## Reglas de separación

1. Ninguna regla de simulación depende de Phaser ni del audio; `src/sim/` opera sobre datos serializables y por eso se prueba sin navegador.
2. Los parámetros de balance, tiempos y geometría viven en `src/config.ts`; las pruebas leen las constantes, no copian números.
3. Los PNG de personajes en `public/assets/characters/` se generan desde `grids/` (`pnpm art`); nunca se editan a mano. Los grids parten del borrador 3D (D-34). La excepción es la Hidra, que no tiene cuadros: `src/entities/hydraSkin.ts` dobla su dibujo aprobado en cada cuadro de pantalla con el cuerpo que calcula `src/sim/hydraBody.ts`. `python3 scripts/hydra_anim/build.py` escribe sus capas y poses (`src/entities/hydra-skin.json`, `src/sim/hydra-poses.json`); `--check` comprueba que estén al día.
4. Un cuerpo girado o en picada es un cuadro propio (cámara girada en el render), nunca un sprite rotado en pantalla.

## Pruebas y verificación

`pnpm test` corre `tests/*.test.ts` con el runner nativo de Node (`--experimental-transform-types` y el hook de `scripts/test/`), sin dependencias. Cada regla tiene su prueba y, en lo nuevo, **se comprueba que la prueba falla al romper lo que cubre** (mutación). Para el combate con contacto entre dos cuerpos hay tres familias: `tests/grab.test.ts` (reglas de la simulación), `tests/grab-pose.test.ts` (contacto y continuidad entre ticks de lo que se dibuja) y `tests/grab-hitstop.test.ts` (peso de cada golpe y búfer de entrada). Las pruebas que cuentan ticks de la cadena corren sin hitstop (`tests/helpers/grab-hitstop.ts`).

## Herramientas (`scripts/`)

| Ruta | Para qué |
| --- | --- |
| `scripts/ascii_to_png.py`, `check_grid.py`, `preview_grid.py`, `quantize_reference.py` | De grid de texto a PNG, validación (`pnpm art`, `pnpm art:check`), vista previa ampliada y arranque desde una referencia. |
| `scripts/pose_render/` | El borrador 3D (D-34): `render.py` (Blender), `to_grid.py`, `frames.json` y `legionnaire-frames.json` (recetas), `build_anchors.py` (`--only` recalcula solo algunos en segundos), `build_legionnaire_anchors.py`, `measure_pose.py` (manos y cabeza de una pose sin tocar los grids), `poses/`. |
| `scripts/verify/` | Sin depender de ningún modelo: `browser-check.sh` (Vite + Chrome sin cabeza; debe decir `errors 0 failed 0`), `workspace.sh` (la carpeta temporal común de las pruebas de navegador, que se borra termine como termine), `fit-check.py` (el juego entero en la pantalla de un celular, en Firefox con su barra dinámica; necesita `geckodriver` y debe decir `bad 0`), `perf.mjs` (cuadros con la CPU frenada), `grab_rec.sh` + `grab_sheet.py` (graban el juego real tick a tick y arman tiras para compararlas con el video), `audio_render.sh` (renderiza los sonidos fuera de línea a WAV y los mide: `pnpm audio:check`), `capture.mjs`, `sheet.py`, `make_preview.py`. |
