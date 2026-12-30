# Dirección, controles y guía visual

## 1. Propósito y referencias

- ***God of War* (2005, PlayStation 2):** fuente de la historia, los enemigos, la progresión y el repertorio de las Cuchillas del Caos. El primer tramo jugable adapta la travesía del mar Egeo y el enfrentamiento con la Hidra.
- ***God of War: Betrayal* (2007):** referencia de encuadre lateral 2D, lectura de siluetas, plataformas y ritmo de subniveles breves. Sus capturas en [`referencias/god-of-war-betrayal.md`](referencias/god-of-war-betrayal.md) se usan solo como estudio.
- **Originalidad:** todos los sprites, fondos, efectos y sonidos del repositorio son originales.

## 2. Mapa de controles

Los botones son los del primer *God of War* de PS2 (D-65). La tabla sale de `src/input/buttonMap.ts` y `src/input/touchControls.ts`; `tests/button-map.test.ts` la protege. La comodidad en celular y el mando físico aún esperan prueba.

| Acción de dominio | Teclado | Mando y celular | Uso |
| --- | --- | --- | --- |
| `move-left` / `move-right` / `move-down` | `A` / `D` / `S` | Stick izquierdo; `◀` `▶` `▼` | Movimiento y orientación; con la guardia arriba, solo orientación. Abajo + ✕ baja de una plataforma. |
| `walk` | — | Stick izquierdo a media inclinación | Caminar. Con el stick a fondo, en teclado y en celular, Kratos corre. |
| `jump` | `K` | ✕ | Salto y doble salto (✕, ✕). Un ataque en el aire gasta el doble salto hasta aterrizar (D-40). |
| `light-attack` | `J` | □ | Combo de 6 □ en el suelo y de 3 en el aire. La dirección pulsada junto con el botón da vuelta a Kratos (D-37). |
| `heavy-attack` | `I` | △ | Tocar: tajo doble. **Mantener: levanta al enemigo** y, si se sigue sosteniendo, Kratos salta tras él. En el aire, el golpe vertical. |
| `grab` | `L` | ○ | Agarre (§6.1); con un enemigo en el aire, *Orion's Harpoon* desde el suelo y el agarre aéreo si Kratos también está en el aire. |
| `guard` | `Q` | L1 | Guardia frontal. Tocada justo antes del golpe, también lo desvía (§6.2). |
| `counter` | `U` | **R1** | **Contraataque:** pulsado justo antes del golpe, lo desvía (§6.2). Si no había golpe que desviar, Kratos queda vulnerable. |
| `magic` | `E` | L2 | Magia activa (*Ira de Poseidón*). |
| `context-action` | `O` | **R2** | Interacción con el entorno. Los cofres se abren **manteniéndolo**; al soltar o recibir un golpe se cierran. |
| `dodge-forward` / `dodge-back` | `Shift` / `Ñ` | Stick derecho; botones «Adelante» y «Atrás» | Rodar, con invulnerabilidad. `dodge-back` retrocede sin girar; el stick derecho gira a Kratos hacia donde rueda. Lo último pulsado durante la rodada (otra rodada, ✕, □, △, ○ o R1) sale al terminar. |
| `pause` | `Esc` | Start; botón de pausa | Pausa. En los menús, L1 y R1 cambian de pestaña. |

Ningún movimiento pide L1 más otro botón: levantar es △ mantenido, nunca L1 + △ (con la guardia arriba, △ no hace nada).

Tras 2 a 4 □, △ da el golpe fuerte sencillo hacia el piso (*Plume of Prometheus*); tras 5 □, el más fuerte, con un salto (*Spirit of Hercules*, §6). Cuentan los □ pulsados, a cualquier ritmo: si △ llega antes de que salgan todos, Kratos los da y remata. Rodar, saltar, cubrirse o lanzar magia corta al instante cualquier □ o △ básico, aun antes de pegar; los remates comprometen hasta su cierre (D-61). El repertorio completo, golpe por golpe, está en §6.

### Pendiente del mapa

La selección de magia (flechas en teclado, cruceta en el mando) está por definir.

«Adelante» y «atrás» se refieren a la orientación de Kratos. El lanzamiento de la magia actual con una pulsación es una adaptación del proyecto. En mandos que no sean PlayStation se mostrarán los equivalentes cuando sea posible.

Antes de dar el diseño por definitivo, probar el alcance de `L1`, `L2`, `R1` y `R2`, el multitoque y la visibilidad con dos rodadas en un celular real; probar también `Shift` y `Ñ` durante el combate. Permitir reasignar teclas es una mejora recomendada para teclados sin `Ñ`, pendiente de decisión.

**Distribución en celular, pendiente de probar con el usuario:**

- **Horizontal:** pantalla de juego centrada; controles de movimiento a la izquierda y de combate a la derecha. Los botones de prueba «Reiniciar» y «Añadir enemigos» quedan debajo de la pantalla de juego.
- **Vertical:** pantalla de juego arriba, con «Reiniciar» y «Añadir enemigos» inmediatamente debajo; los controles de juego se organizan más abajo para que se alcancen con los dedos.
- Los botones de prueba y los controles de juego ocupan zonas separadas. El tamaño y la ubicación exactos se comprueban en un celular real, sin tapar la pantalla de juego.

## 3. Reglas visuales y de pixel art

- **Resolución lógica:** 480×270 píxeles, escalada en navegador con `pixelArt: true` (nearest-neighbor, sin suavizado).
- **Jerarquía de lectura:** Kratos y sus armas → enemigo activo y anticipación de ataque → suelo y bordes de plataforma → fondo marino y lluvia.
- **Construcción desde ASCII:**
  - Los sprites de personajes se editan en grids de texto (`grids/`) y se convierten a PNG mediante `scripts/ascii_to_png.py`. El PNG nunca se edita a mano.
  - Cada carácter del grid representa un **material o rol de color** claro (contorno, piel, piel en sombra, marca roja, bronce, cuero, metal) y `.` representa transparencia. Los grids de Kratos usan `palette/kratos.json` (letras mnemónicas con `roles` nombrados, declarada en el campo `palette` del `manifest.json` del personaje).
  - **Estilo de sombreado:** luz desde arriba a la izquierda. Del lado de la luz el borde es de color (granate `c` o bronce `b`); el contorno oscuro `o` va solo del lado de la sombra. Las formas se modelan pasando por los tonos intermedios (`s` → `m` → `b` → `d`), no saltando de claro a contorno. La cara es mínima, como en *Betrayal*: cráneo claro, franja roja con borde granate, oreja, cuenca del ojo granate bajo la ceja iluminada, pómulo con luz y chivera insinuada bajo el mentón; sin nariz ni boca dibujadas. El modelo de la cara y del sombreado es la cabeza aprobada de `idle-00` dibujado a mano (`git show 0af23ae:grids/kratos/idle-00.txt`, filas 12 a 17).
  - **Separación de capas:** el sprite del personaje contiene únicamente su anatomía y vestimenta. Las Espadas del Caos y la sombra de contacto se dibujan en capas separadas del motor (`WeaponLayer` y sombra en escena) para no duplicar armas ni arrastrar la sombra durante el salto.
  - **Trabajo incremental:** cada cuadro nuevo se dibuja completo en ASCII, se rasteriza y se presenta ampliado junto al cuadro base para aprobación visual antes de pasar al cuadro siguiente.

### Espadas del Caos: posición y brillo (D-60)

- **Atacar y quedarse quieto:** al terminar el golpe, Kratos conserva las espadas en las manos, sin envainarlas por el solo hecho de que terminó el ataque.
- **Correr sin atacar o rodar:** las espadas vuelven a la espalda. Al caminar también van en la espalda.
- **Brillo:** el filo brilla al empuñarlas. En la espalda se lee como metal apagado, sin brillo incandescente. El brillo del filo no es una estela ni un destello de impacto.

Es el comportamiento objetivo, aún no implementado. La referencia es la observación del usuario sobre *God of War* de PS2, no una medición fotograma a fotograma.

## 4. Esencia de *God of War*: brechas y plan

Revisión inicial (2026-10-29) contra el primer *God of War*, puesta al día el 2026-11-17. Cada brecha es un trabajo independiente; el reparto y el estado vivo están en el backlog de `docs/estado.md` §3.

**Ya cumple:** guardia con *parry* y rodada con invulnerabilidad, *Ira de Poseidón*, orbes, cofres con Ojos de Gorgona y Plumas de Fénix, checkpoints, el tramo de la nave con la Hidra, el moveset de nivel 1 completo (□, △ y el agarre con ○, §6) y un sonido en capas con tormenta de fondo (§13).

| ID | Brecha | Estado | Depende del arte |
| --- | --- | --- | --- |
| **ESE-01** | Remates contextuales en enemigos debilitados. | Implementado y probado, pero **inalcanzable con el legionario común** (decisión C-O1 en `estado.md`). | No. |
| **ESE-02** | Agarre con ○ y *Orion's Harpoon*. | **Resuelto**: especificación en §6.1, dos auditorías independientes de la presentación y pruebas de contacto, continuidad e hitstop. Falta la revisión visual del usuario. | Parcial: los cuadros son borradores 3D. |
| **ESE-03** | Impacto (hitstop, empuje, sacudida, chispas, sangre, sonido). | **Hecho para □, △ y ○**: escala de impacto única (§6.1) con valores en `CONFIG` y una sola sacudida por golpe; falta ajustar con lo que el usuario sienta al jugar (BL-04 cerrada). | No. |
| **ESE-04** | Enemigos de un solo truco: el legionario solo tiene un tajo con anticipación. | Abierta: al menos un segundo comportamiento que dé sentido a la guardia o a la magia (por ejemplo, un ataque que solo se puede parar). | No. |
| **ESE-05** | Sin historia: el título pasa directo al nivel. | Abierta: el cómic de apertura (BL-33, D-50), sujeto a la regla D-30 (nunca estorba las pruebas). | No. |
| **ESE-06** | Un solo hechizo y pocos enemigos; el original tiene cuatro hechizos. | Diferida hasta que exista el arte base (BL-12). | Sí. |
| **ESE-07** | El arte aún no transmite a Kratos (borradores 3D sin la terminación a mano). | Abierta: terminación a mano de la cabeza (F4 en `estado.md`) y los enemigos con arte (BL-08, BL-21, BL-22, BL-26). El audio ya no es una brecha (D-55). | Sí. |

## 5. Método de dibujo para agentes

**Decisión:** el ASCII sigue siendo la fuente versionada (D-25), pero el agente deja de dibujar a ciegas. Lo que falló en los intentos archivados no fue el formato sino la falta de referencias y de retroalimentación: el agente situaba mal las partes y no podía comprobarlo. El método:

| Pieza | Qué es | Estado |
| --- | --- | --- |
| **Lienzo solo-cuerpo** | 64×56, pies en la fila 55. El 97×59 heredado reservaba espacio para armas y cadenas que ya no van en el sprite. La física no depende del lienzo (D-29). | Aplicado |
| **Tres pasadas** | Silueta (2 colores, el usuario la aprueba), sombreado y contorno con detalle. Cada pasada es el cuadro completo dibujado a mano. | Regla vigente |
| **Vista previa con reglas** | `scripts/preview_grid.py`: ampliación con coordenadas y comparación lado a lado. Permite decir "codo en x=14, y=30" en vez de contar caracteres. | Existe |
| **Arranque desde referencia** | `scripts/quantize_reference.py`: recorta una región de una imagen existente y la convierte a `palette/kratos.json` por color más cercano (no por luminancia), como referencia ASCII para leer y calcar a mano. Escribe fuera de `grids/` (se niega a escribir dentro). Sus letras son por color, no por material; los roles se deciden al dibujar. | Existe |
| **Bucle visual** | El agente rasteriza, mira la vista previa ampliada, compara con la lista de comprobación y corrige, con un máximo de rondas. Requiere un modelo que vea imágenes. | Regla vigente |

**Regla dura:** ningún script, función o bucle puede generar o modificar el contenido de `grids/*.txt`. La única excepción es el borrador de D-34: `scripts/pose_render/to_grid.py` produce el grid inicial de un cuadro de animación, que después se termina con una herramienta de escritura de archivos, con filas literales.

**Borrador 3D (D-34), reemplaza la alternativa descartada:** el método de arriba no alcanzó la calidad de `idle-00` en los cuadros de movimiento. Ahora cada animación arranca de un render del maniquí CC0 de Quaternius:

1. `blender -b --python scripts/pose_render/render.py -- scripts/pose_render/kratos.json <acción> <carpeta> <cuadros> [poses/<pose>.json]` renderiza la acción con la complejidad de Kratos (volumen por hueso, faldón, cámara a 20°, luz arriba a la izquierda). Un archivo de `poses/` suma rotaciones por hueso cuando la acción no tiene la actitud de Kratos y puede fijar otra cámara (por ejemplo, `idle-pant-*.json` arman el jadeo encorvado del reposo con el pecho a 45°). El modelo se descarga en `docs/tmp/` (fuente en `kratos.json`).
2. `python3 scripts/pose_render/to_grid.py <render.png> <grid.txt> [--ground 55]` lo reduce a la paleta de Kratos: piel, cuero y sandalias por hueso, lado cercano y lejano, cuatro tonos y contorno; `--ground` apoya en el suelo las poses cuya raíz se despega (salto, rodada).
3. El borrador entra al juego como revisión pendiente para probar el movimiento. Cada cuadro nuevo se anota con su receta en `scripts/pose_render/frames.json` y se corre `python3 scripts/pose_render/build_anchors.py`, que exporta la espalda, la mano cercana (`hand`), la mano lejana (`farHand`) y el hombro cercano (`shoulder`) del esqueleto para las espadas y las cadenas. En los golpes, la pose puede ubicar cada mano en un punto con IK de dos huesos (`ik` en `poses/*.json`, con un polo para el codo), para que el brazo apunte a la hoja.
   Un ciclo de pasos (correr, caminar) no se posa cuadro a cuadro: `scripts/pose_render/gait.py` toma un ciclo CC0 del maniquí, acorta o alarga el vaivén de piernas y brazos, le da el porte de Kratos y escribe las ocho poses. La zancada (`stridePx`) es lo que retrocede el pie de apoyo de un cuadro al siguiente por el número de cuadros; una prueba lo mide sobre los grids. El orden de las fases se contrasta con Eadweard Muybridge, *Animal Locomotion* (1887, dominio público): [lámina 7, carrera](https://wellcomecollection.org/works/df49p5cx) y [lámina 1, caminata](https://wellcomecollection.org/works/bgd7pfcz).
4. Sin terminación a mano: el render es el sprite final. Lo que antes se agregaba a mano (marcas, faldón, tonos) vive en el modelo: grietas rojas originales que suben del pecho al cuello y la mejilla (`marks` en `kratos.json`) y la falda (`skirt`). Para cambiar un cuadro se cambia la pose, la receta o el modelo y se corre `build_anchors.py --write`.

## 6. Moveset de nivel 1 de GoW 1: fuentes y decisiones

Criterio: se implementa lo que respaldan el manual oficial, el cartel del juego o los cuadros del video; lo que no tiene respaldo y el usuario pide igual se hace y se anota como decisión suya. Los videos y capturas se usan solo como estudio (D-04).

**Fuentes:** manual oficial de PS2 en español (SCES-53133, archive.org `god-of-war-manueal-espan-ol-a-color`: controles de suelo y aire, sin lista de combos); video de la colección remasterizada con el nombre y los botones de cada golpe (YouTube `0X9RiODtCB4`, "Kratos Moveset Showcase"); guía de GameFAQs (A_I_e_x) y controles de Neoseeker (vía web.archive.org); wiki de Fandom *Blades of Chaos*. GameSpot, StrategyWiki y GameFAQs directos dan 403.

**Regla (D-65):** los ataques y los movimientos son los del set inicial, sin mejoras. Lo que no tiene equivalente sigue como está y espera decisión en `docs/estado.md` («Fuera del set inicial: por decidir»).

**Tiempos.** Se miden en ticks (60 por segundo) sobre `moveset.mp4`. Nuestra cadena de □, aprobada, corre a 0,8 del video; esa es la escala con la que se compara el resto. El video no muestra cuándo se pulsa el botón y hay una sola toma de cada golpe: el primer impacto es aproximado.

**Distancias.** Una altura es Kratos de pie: 51 px en nuestro juego. En el video se compara también con la misma pose (carrera o combate) y se sigue la cubierta a la altura de sus pies, porque la cámara se mueve. Las duraciones de los movimientos se comparan sin la escala de 0,8.

| Movimiento | Botón | Antes | Ahora | Fuente | Estado |
| --- | --- | --- | --- | --- | --- |
| Combo de □ | □ ×6 | 6 golpes de 10; impactos cada 19 a 34 ticks | Igual | Cartel "Light Attack" del video (6 □, impactos cada 18 a 30 ticks) | Coincide. La forma del sexto es del usuario. |
| Tajo doble | △ | Dos impactos de 10, ticks 12 y 26 | Igual | El video muestra dos hojas, una tras otra (ticks 44 y 52, dentro de △△□); sin toma de un △ suelto | Coincide en forma. El ritmo es del usuario (pasos 68 a 71): en la lista. |
| Lanzador | △ mantenido, soltado tras el corte | Sube al enemigo en vertical; Kratos se queda | Igual | Neoseeker ("lanzar, luego saltar"); el clip *Harpoon* del video lo muestra sin salto | Coincide. |
| *Ascension* | △ mantenido | Lanza en el tick 24 y salta en el 33; vuelo de 63 | Igual | Manual ("△ mantener: lanzar al enemigo y seguirlo"), StrategyWiki; video: 54, 78 y vuelo de 72 | Botón, efecto y vuelo coinciden. La carga corta es del usuario (pasos 63 a 65): en la lista. |
| *Plume of Prometheus* | □ □ △ | Azote al suelo 19 ticks después de △ | **26 ticks**, con el mismo recorrido de las hojas; 20 de daño y fuego | StrategyWiki, Supercheats (□□△, nivel 1); video: 32 a 36 ticks | **Cambió.** |
| *Plume* tras 3 o 4 □ | □ ×3-4 △ | Sale igual que tras 2, pero a ritmo rápido se perdían □ | Igual, **a cualquier ritmo** | Decisión del usuario (D-41) | **Cambió.** |
| *Spirit of Hercules* | □ ×5 △ | 64 de daño en dos impactos; con menos de unos 18 ticks entre toques salía *Plume*; salto de 10 px | **Sale siempre tras 5 □ pulsados**, con un **salto de 24 px** (media altura de Kratos); mismo daño | Decisión del usuario (D-41). Supercheats da el nombre a △△△, de nivel 3 | **Cambió.** |
| □ aéreos | □ ×3 en el aire | Tres golpes de 10, impactos en 4, 10 y 22; ninguno bajaba de la cintura | Los dos primeros, igual; **el tercero baja en diagonal hasta la línea de los pies** y alcanza a un soldado de pie | Cartel AIR □□□ y manual ("ataque horizontal"); video: 18, 30 y 54, y el tercero termina a la altura de los pies (25,8 a 26,0 s) | **Cambió** la trayectoria del tercero. Van al doble de rápido: en la lista. |
| △ aéreo | △ en el aire | Lazo vertical y caída, impacto en el tick 14 | Igual | Cartel AIR △, manual ("ataque vertical"); video: 20 | Coincide. |
| *Orion's Harpoon* | ○ desde el suelo con un enemigo que Kratos lanzó al aire: la hoja sube, se le clava y lo baja de un tirón | Igual (D-72); si el enemigo salta, cae o lo empuja otro, ○ es el agarre normal. También en el aire si el enemigo queda lejos de la mano | **Corregido:** antes la hoja pasaba de largo y salía también por un soldado que caía solo | [Supercheats](https://www.supercheats.com/playstation2/walkthroughs/godofwar-walkthrough35.txt): «After launching an enemy into the air, do this move to slam him/her/it back to the ground» y «With Kratos on the ground, he will throw out a Blade of Chaos and spear the soldier and yank him down to the ground». [Almar's Guides](https://almarsguides.com/retro/walkthroughs/ps2/games/godofwar/misc/controls/): «Chain grab (when an enemy is in air)». Ninguna dice qué pasa si el enemigo está en el aire por su cuenta: la condición es del usuario | Coincide. |
| Agarre aéreo | ○ con los dos en el aire | Lo atrapa, lo apuñala en el pecho, lo aleja con las cadenas, lo trae de vuelta y lo manda al suelo de un puñetazo; rebota y se puede repetir | Igual (D-70) | [Al Mar's Guides](https://almarsguides.com/retro/walkthroughs/ps2/games/godofwar/misc/controls/) distingue *air grab* de *chain grab*; la [wiki](https://godofwar.fandom.com/wiki/Undead_Legionnaire) describe la secuencia | Coincide en qué pasa y en qué orden. La duración y el daño del original no constan: son nuestros. |
| *Icarus Lift* | ✕ ✕ | Doble salto: 1,5 alturas, 58 ticks en el aire | Igual | StrategyWiki, Supercheats; video: 1,4 y 1,55 alturas en dos tomas, 66 ticks | Coincide. Un golpe aéreo lo gasta (D-40): en la lista. |
| Agarre y *whiff* | ○ | §6.1 | Igual | Manual, Supercheats | Coincide. |
| *Pummel* | ○ ○ ○ | §6.1 | Igual | Supercheats, *Grab 1* del video | Coincide; tres puñetazos y puñaladas solas son del usuario. |
| *Toss* | ○ □ | §6.1 | Igual | Supercheats, *Grab 3* del video | Coincide; el giro dirigido es del usuario. |
| *Rip* | ○ △ | §6.1 | Igual | Supercheats, *Grab 2* del video | Coincide. |
| Rodar | Stick derecho | 82 px en 20 ticks; pulsar otra rodada, ✕ o R1 durante la rodada no hacía nada | **95 px** en 20 ticks; **otra rodada, ✕ o R1 salen al terminar**, como □, △ y ○ | Rótulo del juego («derecho: evadir»), manual; Supercheats (dos o tres seguidas, agarre y □ al salir). Video: 95 a 125 px a nuestra escala en 22 ticks, una toma útil | **Cambió.** La invulnerabilidad (15 ticks) no tiene fuente: en la lista. |
| Bloqueo | L1 | De frente no quita vida; se alza en 2 ticks y baja en 4; no se podía girar | **Gira hacia donde se mantiene la dirección**, sin andar | Rótulo del juego («mantén L1»), manual; Supercheats (dirigir el bloqueo hacia el ataque). Video: alzada en 2 ticks o menos, bajada en 6 | **Cambió.** |
| Contraataque (*Hades Reverse*) | **R1**, o L1 tocado a tiempo | Solo L1 tocado (6 ticks) | **R1 desvía desde que se pulsa durante 8 ticks**; al fallar, 18 ticks vulnerable. L1 tocado sigue igual | R1: StrategyWiki y un foro de GameFAQs. L1: Supercheats, Neoseeker y el rótulo del video | **Cambió.** Contradicción en §6.2. |
| Interactuar | **R2**; cofres, **mantenido** | R1; un toque abría en 0,4 s | **R2 mantenido 2 s**; soltar o recibir un golpe lo cancela | Rótulo del juego («mantén R2 para abrir cofres»); cuatro cofres del video: 1,95 a 2,25 s | **Cambió.** Que soltar cancele es nuestra lectura de «mantén». |
| Caminar | Stick izquierdo a medias | No existía | **60 px/s**, con los cuadros de la carrera que apoyan un pie y a su paso | Guías: el stick izquierdo camina y corre. Sin toma para medir la velocidad | **Nuevo.** Solo con mando; revisión visual pendiente. |
| Correr | Stick izquierdo a fondo | 140 px/s | **176 px/s**; llega en 0,18 s, frena en 0,11 s, gira sin derrape | Video: 4 alturas por segundo (3,7 a 4,3 en tres tramos), 176 a 204 px/s a nuestra escala; frena en 0,1 s | **Cambió.** Se tomó el valor bajo: en la lista. |
| Salto | ✕ | 0,8 alturas (42 px), altura fija | Igual | Video: 0,8 alturas, una toma | Coincide. Si mantener ✕ cambia la altura no se pudo ver: en la lista. |
| Control en el aire | Stick izquierdo | Dos tercios de la aceleración del suelo | Igual | Sin toma para medirlo | Sin cambios. |
| Caída y aterrizaje | — | Sin pausa: cualquier botón sale al tocar el suelo | Igual; **○ y R1 pulsados justo antes también salen** | Video: queda agachado unos 0,25 s si no se pulsa nada | Coincide en el control. La pose agachada dura 9 ticks y cualquier botón la corta. |
| Bajar de plataformas | Abajo + ✕ | Adición del 2D | Igual | Sin equivalente | En la lista. |
| Alcance del agarre | ○ | 64 px (1,3 alturas), quieto, corriendo o al salir de una rodada | Igual | Supercheats (agarrar al salir de la rodada); alcance sin medida fiable | Coincide en cuándo sale. |
| *Ira de Poseidón* | L2 | Lanzada en un salto no tocaba a nadie de pie, aunque la onda le cruzara el cuerpo | **Alcanza a quien la onda atraviesa** | Manual; guía Prima (versión aérea) | **Cambió** en el aire; en el suelo, igual. Se recibe en el altar (D-63). |
| Remate contextual | ○ sobre un enemigo débil | Inalcanzable con el legionario (C-O1) | Igual | Supercheats: solo enemigos grandes | En la lista. |

**Ninguna orden se pierde (D-67).** Es la regla de ○ llevada a todos los ataques:

- **Cierres** (□6, △, *Plume*, *Spirit* y lanzador): desde que la hoja empieza a cortar se guarda el último botón pulsado, y sale en cuanto las hojas vuelven, sin esperar el resto del gesto. Rodar, saltar, ○ y la *Ira* se guardan desde el primer instante. □ y △ pulsados antes del corte no cuentan: son el mismo golpe pulsado de más.
- **Lanzador, ✕ y □:** aunque se pulsen seguidos, Kratos salta y golpea arriba. El primer □ aéreo lo sube hasta el soldado, y conectan los tres.
- **Al caer:** lo pulsado a menos de `landingPressPx` del suelo sale al tocarlo, por lento que baje.
- **Golpeado o tras un R1 fallado:** el último botón sale cuando recupera el control. El precio de fallar R1 no cambia, y repetir R1 no se guarda.
- **Alcance:** si el golpe anterior empujó al soldado fuera del siguiente, Kratos da el paso que falta (hasta `chainStepMaxPx`).

**Cómo se encadenan.** `scripts/verify/attack-lab.mjs` y `move-lab.mjs` imprimen las tablas completas. Correr, caminar, girar y aterrizar no retrasan ningún botón. Desde la rodada todo sale al terminar, y la *Ira* al instante. En el aire, □, △ y la magia salen al instante; ○, R1, L1 y otra rodada esperan al suelo si está cerca. Durante un ○ fallado, un R1 fallado o la magia no sale nada distinto de L1: es su costo.

Fuera de alcance por ahora: trepar, cuerdas, vigas, nadar, balancearse y empujar objetos.

△ dentro de la cadena de □ (salvo tras 2 a 5 □) arranca el △ normal. No existen, por ser de niveles superiores o no tener respaldo: *Apollo's Ascension*, *Hermes Rush*, *Tempest of the Fates*, *Cyclone of Chaos* (L1 + □), *Valor of Hercules* (△△□), *Rising Helios*, *Hermes Fury*, *Lance of the Furies*, *Might of Hercules* y los golpes tras un desvío (*Hades Revenge*, nivel 3).

### 6.1 El botón Círculo (○): especificación

○ agarra. Con el enemigo sujeto hay tres combinaciones (*Grab and Pummel* ○○○, *Grab and Toss* ○□ y *Grab and Rip* ○△) y, con el enemigo en el aire, *Orion's Harpoon* desde el suelo o el agarre aéreo desde el aire. Los números (alcances, ticks, daños, orbes, hitstop, sacudidas) viven en `CONFIG.player.grab` y en las pruebas; aquí no se copian para que no se desfasen. La razón de cada decisión y las contradicciones entre fuentes están en [`docs/archivo/investigacion-circulo.md`](archivo/investigacion-circulo.md).

**Fuentes, por peso.** (1) Las guías de texto de Supercheats ([orbes](https://www.supercheats.com/playstation2/walkthroughs/godofwar-walkthrough35.txt) y [por secciones](https://www.supercheats.com/playstation2/walkthroughs/godofwar-walkthrough33.txt)): lista de movimientos por nivel y orden de orbes. (2) El video: `moveset.mp4` (YouTube `0X9RiODtCB4`, 854×480; *Grab 2 ○△* a los 448 s, *Grab 3 ○□* a los 452 s, *Harpoon* a los 456 s) y `hd.mp4` (*Grab 1* a los 82 s), con las hojas ya extraídas en `docs/tmp/grab-ref/`; sirven para forma y tiempos. (3) El manual de PS2. (4) Resúmenes de búsqueda de StrategyWiki, GameFAQs, Fandom y GameSpot, marcados como tales; la ficha del legionario de Fandom mezcla juegos y no se usa.

**Lo que consta en GoW 1.** *Toss* da los menos orbes y lanza contra otro enemigo cercano; *Rip* desgarra en dos y da orbes medios; *Pummel* es la más rápida y la que más orbes da, y se alarga con ○ repetido; el *Rip* también se puede alargar con ○ antes de △. Muchos enemigos (el legionario común entre ellos) se agarran sin más; los grandes y blindados muestran un círculo sobre la cabeza al debilitarse y piden un remate propio (minotauro, cíclope, Medusa, Hidra). Una arpía sin alas muere al instante sin orbes. *Orion's Harpoon* es ○ tras lanzar al enemigo al aire: lo estrella contra el suelo y rebota (*Death Bounce*), y se repite con ○.

**Decisiones del usuario** (lo que no tiene respaldo o lo corrige):

- ***Pummel*:** 3 puñetazos sujetándolo en alto (un toque de ○ cada uno), el azote al suelo (un toque) y **4 puñaladas que salen solas** ("después del azote debe acuchillar solo"), **con rabia**: ráfaga corta y fuerte, no una tarea; la última siempre mata. El video lo respalda en el suelo (el contador de golpes pasa de 4 a 8) y las guías se contradicen en los golpes en alto.
- ***Toss*:** **gira al soldado alrededor de Kratos y lo suelta hacia donde apunta el jugador** (decisión del 2026-12-23: "da un giro alrededor y luego lo manda a donde apunta"; en 2D el giro se lee de lado a lado, como en *Grab 3* del video, 454,0 a 455,0 s). Tras la puñalada lo alza por encima de la cabeza hasta el final de las cadenas, atrás; pasa por delante de Kratos, vuelve por detrás y sale con un **latigazo**, cada media vuelta más rápida que la anterior. Kratos gira con él. La dirección se lee cuando el soldado está delante: sin tocar nada sale hacia donde miraba Kratos; apuntando atrás, el latigazo empieza ahí y sale hacia el otro lado. No apunta solo y **mantener una dirección mientras solo sujeta no gira a Kratos** (el usuario lo probó y no le gustó; se quitó el 2026-11-23). **Dos cadenas juntas, bien visibles**; el soldado, vivo o muerto por el tiro, sale disparado hasta un punto fijo (~145 px) para **golpear a los otros no muertos** del camino. **En el giro también golpea a los que toca** (decisión del 2026-12-23, con respaldo: la guía dice que Kratos balancea al enemigo contra otros): los daña, los levanta hacia afuera y los derriba, una sola vez por *Toss* sumando giro y vuelo.
- ***Rip*:** lo parte en dos (mata siempre, orbes medios); las dos mitades salen despedidas.
- **Orbes:** *Pummel* > *Rip* > *Toss* (orden de la guía; las cifras, del equipo). Salen de la víctima en el golpe que los paga y vuelan hasta Kratos como los demás (§11, «Orbes»).
- **Remate contextual** con ○ sobre el legionario débil: idea del usuario, hoy inalcanzable (C-O1 en `docs/estado.md`).

**Secuencias.** Cada movimiento, en el orden en que el jugador lo ve (la columna de la derecha dice qué cuadros y efectos lo sostienen):

| Movimiento | Qué pasa | Cómo se ve y se oye |
| --- | --- | --- |
| *Whiff* (○ sin enemigo) | Zarpazo al aire, Kratos recoge el brazo despacio y queda vulnerable un instante, sin i-frames. | `grab-lunge`, `grab-whiff-recover`; silbido de brazo. |
| *Lunge* y presa (○ con enemigo) | Kratos avanza a pasos cortos (`lungeStepPx`) hasta cubrir toda la distancia, el soldado queda quieto, y al llegar lo levanta del cuello en pocos ticks; i-frames. Lo que se elija durante la embestida (□, △ u ○) se guarda y sale cuando la mano llega al cuello. Sin elegir nada, el soldado forcejea y al final se suelta empujando a Kratos. | `grab-lunge`→`grab-hold`; el cuello del soldado va en la mano lejana de Kratos (anclajes), colgando a ≥ 6 px del suelo; dobla y endereza el cuerpo al forcejear; sonido de la mano al cerrarse. |
| ○ ○ ○ (*Pummel*) | Tres puñetazos con la otra mano (`grab-punch-a/b`), cada uno dobla al soldado y lo echa hacia atrás; luego el azote: lo alza horizontal sobre la cabeza, lo balancea y lo estrella en picada; después cuatro puñaladas solas sobre el cuerpo tendido, la última con remate; Kratos se levanta de la rodilla. | `grab-slam-a/c/b`, `legionnaire-flip-00..02`, `grab-stab-up/a/b` (la hoja sube alta y baja de golpe, ángulo `grabBladeAngle`); hitstop y sacudida de la escala de impacto; sangre en el punto de contacto. |
| ○ □ (*Toss*) | Sujeto de lado, hoja alzada, puñalada, alzada por encima de la cabeza, giro de lado a lado alrededor de Kratos y suelta hacia donde apunta el jugador; el soldado golpea a quien toque mientras gira y mientras vuela dando vueltas. Poco después de soltarlo (`toss.cancelTicks`) □, △, ○, la rodada o el salto cortan el final del gesto; lo pulsado desde el latigazo se guarda hasta entonces y manda la última pulsación. | `grab-toss-raise/stab`, `grab-slam-a`, `grab-throw-a/b`, `grab-spin-a/b` (contrapeso y barrido bajo), `legionnaire-flip-00`, `legionnaire-tumble-00..03`; dos cadenas de hierro con eslabones, al rojo junto a la hoja, que terminan en las Espadas encendidas clavadas en el soldado (`src/scene/tossChain.ts`): salen ondulando, se tensan de golpe con un destello que las recorre, y las hojas se desclavan y vuelven ardiendo a las manos (más rápido si se corta el gesto); el latigazo deja un arco de fuego como el de los otros golpes; sonido de latigazo y cadenas. |
| ○ △ (*Rip*) | Lo alza sobre la cabeza, lo baja al pecho y lo estira entre las manos (tiembla, cada vez más); en `ripTick` lo parte en dos. Poco después del desgarro (`ripCancelTicks`) □, △, ○, la rodada o el salto cortan el final del gesto, igual que en el *Toss*; lo pulsado desde el desgarro se guarda hasta entonces y manda la última pulsación. Las mitades siguen su vuelo. | `grab-break-a/b`, `grab-slam-c`; `RipHalves` dibuja la mitad de la cabeza hacia delante y la de las piernas hacia atrás, con borde rojo y sangre; destello y congelado; sonido de huesos y carne. |
| *Orion's Harpoon* (○ tras lanzar al aire) | Cadena, azote contra la cubierta y rebote; ○ otra vez lo estrella de nuevo. | Hitstop y sacudida como el azote del agarre. La cadena, como las de □ y △, es de hierro con los eslabones del *Toss* pero más fina (`src/entities/chainLinks.ts`), al rojo junto a la hoja: los golpes son rápidos y dos cadenas juntas deben distinguirse. |
| Agarre aéreo (○ con los dos en el aire, a menos de 52 px) | Mano al cuello, puñalada en el pecho, balanceo con las dos cadenas, tirón y puñetazo que lo estrella y lo hace rebotar; ○ lo atrapa otra vez en el rebote. | `src/sim/airGrab.ts`, números en `CONFIG.player.grab.air`. Los dos quedan suspendidos hasta el puñetazo y nadie puede golpear a Kratos. Usa el arte y las grabaciones que ya había. Siempre muere contra la cubierta. Un botón pulsado desde el tirón se guarda y corta el final. |

**Reglas de presentación** (cómo se traduce un movimiento 3D de la cámara en perspectiva del juego original a nuestra vista lateral ortográfica):

1. **Se copia la silueta y la intención, no el encuadre.** Cada pose clave lleva su fotograma de referencia y una condición que se cumple (qué toca a qué, a qué altura, qué se dobla).
2. **El contacto entre los dos cuerpos se mide, no se adivina.** `src/scene/grabPose.ts` coloca la víctima a partir de anclajes del esqueleto (`src/assets/kratos-anchors.json`, `legionnaire-anchors.json`); las pruebas `tests/grab-pose.test.ts` comprueban cada tick que el cuello esté en la mano, que cuelgue del suelo, que la hoja caiga en el cuerpo tendido y que nada salte entre ticks (la primera versión pasó las pruebas de un instante y se veía rota: lo vio una auditoría).
3. **Nada de píxeles rotados.** Un cuerpo horizontal o en picada es un cuadro propio (el maniquí renderizado con la cámara girada, `camera_roll_deg`), no un sprite girado en pantalla.
4. **Orden de dibujo:** colgado del cuello, el soldado va detrás de Kratos (su mano cierra la garganta); tendido, detrás y debajo; en vuelo, delante.
5. **Todo golpe tiene peso:** hitstop, **una sola** sacudida de cámara (el aviso de la simulación y el de la escena no se acumulan), partículas y sonido en el tick del contacto, disparados por flanco y no por igualdad de tick (la escena corre una vez por fotograma de pantalla).

**Escala de impacto** (de menos a más): puñetazo < puñalada < puñalada final < *Toss* < *Rip* < azote. Hitstop en `CONFIG.player.grab.hitstop` y sacudida en `CONFIG.player.grab.shake`; el sonido sigue la misma escala (§13).

**Calidad y cómo se mide.** Pruebas de continuidad y de contacto con mutación comprobada; grabación del juego real tick a tick junto al fotograma del video (`scripts/verify/grab_rec.sh`, `grab_sheet.py`); y auditorías independientes de solo lectura (`docs/archivo/auditoria-circulo-*.md`) que dieron NO APROBADO a la primera versión (notas medias de 3) y 6 a la segunda, con las puñaladas aprobadas. Los cuadros siguen siendo borradores 3D con la cabeza sin terminar (F4).


### 6.2 Bloqueo (L1) y contraataque (R1)

**Qué dicen las fuentes del GoW 1 de PS2** ([guía por secciones de Supercheats](https://www.supercheats.com/playstation2/walkthroughs/godofwar-walkthrough33.txt), la misma que sirvió para ○):
- L1 bloquea. "Púlsalo justo antes del ataque de un enemigo para desviarlo (*parry*)": en nivel 1 es el movimiento *Hades Reverse*.
- **Las fuentes se contradicen en el botón del desvío.** StrategyWiki y un foro de GameFAQs dicen R1 justo antes del golpe; Supercheats, Neoseeker y el rótulo del video ("Press L1 right before enemy's attack") dicen L1. El usuario eligió R1; L1 tocado a tiempo se conserva porque también tiene respaldo.
- El contraataque tras el desvío (*Hades Revenge*) es de nivel 3: fuera de este juego.
- Los ataques bloqueables no quitan vida al cubrirse. El usuario señala como excepción el mordisco de la hidra mayor contra el soporte alto del barco; no se debe identificar con un ataque actual sin contrastarlo.
- Los enemigos también bloquean: los minotauros se guardan de muchos golpes y los soldados no-muertos llevan escudo (se rompen con *Plume of Prometheus*). **Nuestro legionario no lleva escudo (D-51), así que no bloquea.**
- Rodar es con el stick derecho. No se describe un ataque que atraviese siempre el bloqueo ni una marca visual para él.

**Cómo está en el juego:**

| Regla | Valor | Respaldo |
| --- | --- | --- |
| Bloquear con `Q` en suelo | Guardia frontal con ambas espadas alzadas (`guard-a` al subir, `guard-b` en guardia sostenida); la pose sostenida está aprobada (BL-28) | Fuente + decisión del usuario |
| Contraataque con R1 (`U`) | En el suelo y con las manos libres, o cortando un □ o △ básico, desvía desde el tick en que se pulsa y durante `counter.windowTicks` (8) los golpes y flechas de frente, sin daño, y aturde al atacante. La dirección pulsada a la vez gira a Kratos. Al desviar, el tiempo se detiene, sigue lento y vuelve (abajo), y Kratos queda libre | Orden del usuario (D-65); el video muestra el momento lento |
| Precio de fallar R1 | Si no desvió nada, `counter.missTicks` (18) sin poder cubrirse, rodar, saltar, atacar ni lanzar magia, y los golpes entran completos: pulsarlo sin parar cubre menos de un tercio del tiempo | Decisión del equipo; sin fuente |
| Desvío con L1 | Los primeros `parryWindowTicks` (6) de la guardia desvían igual. Un toque, por corto que sea, abre la ventana entera y luego la guardia baja; un golpe o una rodada no esperan a que se cierre | Fuente (*Hades Reverse*); la duración mínima es del equipo |
| Bloqueo sostenido | Los ataques bloqueables de frente no quitan vida; un ataque desde atrás alcanza a Kratos | Decisión del usuario |
| Golpe que rompe la guardia | No pertenece a los ataques del legionario inicial; queda para otros enemigos. El mordisco de la hidra mayor contra el soporte alto es una excepción que falta identificar en el juego | Decisión del usuario |

**El choque del desvío (D-71).** El tiempo se detiene 70 ms, sigue al 22 % durante 430 ms y recupera su ritmo en 240 ms (`CONFIG.sim.parryTime`). Ninguna pulsación se pierde: atacar, saltar, rodar, agarrar o usar la magia adelanta la vuelta a partir de los 200 ms; sostener la guardia o caminar, no. Donde chocan las hojas (`CONFIG.vfx.parryClash`) se abre una estrella de acero con un anillo que se rompe y saltan chispas hacia el atacante; las chispas y la lluvia van con el tiempo del juego y quedan suspendidas. El mundo se oscurece detrás de los personajes mientras dura, y la cámara se sacude 190 ms. El destello y la sacudida obedecen a los ajustes de accesibilidad. Bajo el acero aprobado del contraataque suena `parryClash`: un golpe grave, dos resonancias largas y el aire que se arrastra.

No se añadió nada que el juego no tenga: no hay bloqueo en el aire, ni contraataque tras el desvío, ni enemigos con guardia propia.

## 7. Legionario no-muerto: ficha de diseño (BL-21)

**Qué consta en fuentes:** es el soldado común de GoW 1; un concepto descartado era "un esqueleto con espada y escudo" y el legionario maldito es más blindado y de espadas más grandes (God of War Wiki, vía búsqueda; la página del legionario devuelve 402). No se pudo confirmar su casco, escudo ni sus ataques exactos.

**Diseño vigente (D-51, observado en el combate original de la cubierta del barco y aprobado por el usuario):**

| Elemento | Diseño |
| --- | --- |
| Silueta | Bruto encorvado de torso grueso, piernas abiertas y rodillas flexionadas; se lee distinto de Kratos en una mancha de 2 colores. |
| Cabeza | Casco de bronce con cresta roja hacia atrás; la cara no tiene facciones (el usuario lo aceptó). |
| Cuerpo | Piel gris cálida y oscura, torso costroso, paño oscuro en la cintura. **Sin escudo** (en el concepto inventado primero lo tenía y la referencia lo desmintió). |
| Arma | Espada larga de hoja curva color cobre, con filo claro, canal oscuro en el centro y guarda; se sostiene baja y mide lo mismo en pantalla en todas las poses. |
| Paleta | Propia (`palette/legionnaire.json`), 11 colores; el bronce y la cresta son el único acento cálido. |
| Cuadros | 27 cuadros aprobados en `grids/legionnaire/`: reposo `idle-00` (1), andar `walk-00..07` (8), aviso `windup-00..03` (4), tajo `slash-00..03` (4), recuperación `recover-00..02` (3), aturdimiento `hitstun-00..01` (2), aire `juggle-00..01` (2) y muerte `death-00..02` (3). |
| Lienzo | El mismo de Kratos, 64×56 con los pies en la fila 55, para reutilizar la física y la sombra. |

### Ritmo y conducta del legionario (diseño de combate 2D)

Pedido del usuario: en un *hack and slash* no deben caminar siempre hacia Kratos ni correr siempre; tienen que dar espacio, vigilar y turnarse.

| Fase | Qué hace | Cuadros que usa |
| --- | --- | --- |
| Centinela / Patrulla (`idle`, `patrol`) | Fuera del alcance de alerta (>160 px), alterna 50 ticks observando en reposo y 70 ticks patrullando a 30 px/s de un lado a otro. Si Kratos entra en rango, corta de inmediato para encarar. | `idle-00` y `walk-00..07`. |
| Acercarse (`approach`) | Camina hacia Kratos cerrando distancia (de 65 px/s en la primera horda a 81 en la última) hasta 72 px. | Andar `walk-00..07`. |
| Guardia (`guard`) | A 72 px se detiene en postura de guardia entre 30 y 75 ticks, distintos por enemigo, para que un grupo no se mueva en bloque. Si Kratos se aleja más de 88 px, vuelve a perseguir. | Reposo `idle-00`. |
| Tajo frontal (`slash`) | Cuando termina la espera y hay turno libre (máx 2 atacantes), avanza y ataca: aviso (24 ticks, telégrafo con ojos encendidos), tajo con inercia hacia adelante (8 ticks, lunge a 80 px/s durante 5 ticks), recuperación (16 ticks). | Aviso `windup-00..03`, tajo `slash-00..03`, recuperación `recover-00..02`. |
| Derribo y levantada (`knockdown`, `get_up`, ESE-07) | Al azotar el suelo tras caer de suspensión aérea (`juggle`) o recibir un remate pesado (*Plume* o *Spirit*), queda derribado tendido 30 ticks (~500 ms) inhabilitado y tarda 15 ticks en ponerse de pie antes de reanudar el combate. Otorga control de masas y recompensa a los combos pesados. | Tendido `death-02` e incorporación `death-01`/`idle-00`. |
| Segundo ataque (ESE-04) | Ataque vertical descendente o estocada con aviso prolongado (36 ticks) y destello distintivo. Se bloquea sin daño desde el frente; también se puede esquivar o desviar. | Temporalmente sobre aviso/tajo con telégrafo visual hasta contar con cuadros finales. |
| Agarre con ○ (BL-06) | En proximidad cuerpo a cuerpo, pulsar `L` sujeta al legionario inmovilizando a ambos para rematarlo o lanzarlo como proyectil. | Poses de captura compartidas con Kratos. |

## 8. Nivel 1: Mar Egeo (D-44, D-45)

Recorrido decidido, fiel al del primer *God of War*. **Respaldo:** *Original* (fuentes al final de la sección), *Usuario* o *Agente* (propuesta pendiente de aprobación). Las ideas que siguen abiertas están en `docs/ideas.md`.

### Recorrido

| # | Tramo | Qué pasa | Respaldo |
| --- | --- | --- | --- |
| 1 | Proa del primer barco | La jugabilidad empieza en la proa con no-muertos cortando el paso. Una segunda tanda rompe una reja del piso cerrada con cadenas y otros trepan por los costados. Punto de guardado (un haz de luz). La reja se abre machacando ○ (en el original, R2) y antes de bajar hay un cofre rojo. La puerta del camarote del capitán se ve, pero está cerrada. | Original [1] [4] [18] [19]; ○ en vez de R2: Usuario |
| 2 | Interior: primer encuentro con la Hidra | Kratos recorre el interior del barco y a la mitad una cabeza irrumpe; solo se ven el cuello y la cabeza, que emerge desde abajo por el lateral derecho. Se golpea en la cara; cuando agita las orejas y se echa atrás, se bloquea. Al debilitarse aparece ○ sobre su cabeza ("Pulsa ○ para iniciar el minijuego cuando lo veas sobre la cabeza de un enemigo") y el remate pide más botones en pantalla (por ejemplo △). Pilas de escombros cierran el pasillo y se rompen a golpes. El contador de golpes se ve desde este combate. | Original [1] [2] [20]; puesta en escena: Usuario |
| 2b | Vigas sobre la bodega inundada | Inmediatamente después de la Hidra: palos de equilibrio sobre agua baja. Ver "Vigas del vertical slice" en §10. | Original [20]; diseño 2D: Usuario |
| 2c | El prisionero | Un tramo corto con un marinero encerrado en una celda. El texto sale abajo, en un recuadro de pergamino, y se avanza con ✕: "¡Sé quién eres, espartano! ¡Sé lo que has hecho! ¡Preferiría morir antes que ser salvado por ti!". Después, una reja (R2), un cofre de orbes rojos y la puerta a cubierta. | Original [20] |
| 3 | Cubierta: el caos y el segundo encuentro | Bajo la lluvia, marineros que huyen, no-muertos y arpías (el "caos" del vertical slice, §10). En el medio de la cubierta, otra cabeza sale del piso. La cabeza golpea a la izquierda, a la derecha y hacia la cámara (se esquiva rodando), y muerde sin que se pueda bloquear (se escapa machacando el agarre). Marineros que huyen (inofensivos, pueden soltar salud) y arpías en picada (se bloquean al oír su chillido). Cofre de orbes tras unas puertas que se levantan. | Original [1]. *Agente, pendiente:* en 2D el golpe "hacia la cámara" cae sobre la posición de Kratos con una sombra de aviso. |
| 4 | Agua | El agujero que deja la Hidra lleva a un tramo inundado que se cruza a pie: más lento, salto corto y sin doble salto, demasiado largo (o con techo bajo) para saltarlo de orilla a orilla. Se sale trepando una red. | Original [1] [4]; vadeo: Usuario |
| 5 | Redes y vigas | Enemigos y vigas estrechas con una bifurcación: un lado lleva a un cofre de orbes rojos y hay que volver al centro para seguir. | Original [1] |
| 6 | Segundo barco | Cinemática de llegada. No-muertos con arco disparan desde el otro extremo; cajas grandes como cobertura (una patada cargada las desliza) y una caja chica que se empuja contra la pared para subir hasta ellos. Soldados espartanos moribundos en una cubierta inferior. | Original [1] [4] |
| 7 | Mástil | Escalera y red con enemigos que también trepan; el combate es limitado al trepar, conviene saltarlos. En la cima, una viga lleva a un cofre. | Original [1] |
| 8 | Cuerda al tercer barco | Kratos se desliza de lo alto del mástil al barco siguiente, siempre de un punto alto a uno más bajo. Sin enemigos. | Original [1] [4]; sin enemigos: Usuario |
| 9 | Tercer barco | Tres paredes tapiadas: la del centro es el camino, una lateral guarda un Ojo de Gorgona y la otra un cofre de orbes. Tras un pasillo angosto, el salón de Poseidón: una plataforma con un símbolo azul brillante en el piso, entre dos estatuas; al pisarla, Poseidón le da a Kratos la *Ira de Poseidón* y enseguida aparecen enemigos para estrenarla. Cofres de salud y magia y una red larga hasta la cubierta del jefe. | Original [1] [4] [7] [8] |
| 10 | Jefe: la Hidra | Ver "Combate final". | Original; disposición: Usuario |
| 11 | El capitán y la salida | Kratos se mete en la garganta de la Hidra, le arranca la llave del cuello al capitán y lo vuelve a tirar dentro. Junto al punto de guardado del otro lado de la arena hay dos cofres (el segundo Ojo de Gorgona). Una cuerda baja a una cubierta anterior, una caja chica sube a la plataforma superior y la llave abre el camarote ("Pulsa R2 para abrir la puerta con la llave del capitán"), lo que cierra el nivel. Poseidón nombra Atenas como el siguiente destino y al final aparece Atenea. | Original [1] [11] [12] [20] |

### Combate final contra la Hidra (D-45)

- **Arena:** dos cabezas menores, una a cada lado de la pantalla, y la principal arriba, junto a la cima del mástil central. Hay desplazamiento horizontal (cabezas laterales) y vertical (subir por la red hasta la principal). La cámara queda fija sobre la arena y muestra las tres cabezas (§9).
- **Fase 1, cabezas menores:** si Kratos trepa la red sin neutralizarlas, lo tiran. Se bloquea cuando una se echa atrás y se contraataca. Una cabeza derribada que se deja sola se recupera. Para anularla, se la derriba, se sube por una pila de cajas hasta una plataforma colgante con un pincho abajo y, al pisarla, el pincho cae y la clava a la cubierta. Las dos se resuelven igual.
- **Fase 2, cabeza principal:** avisa hacia dónde va a morder con un cabeceo. Se rueda al otro lado (o se la provoca para que muerda la plataforma de madera) y se contraataca. Con la vida baja aparece ○: Kratos la engancha con las espadas y estampa la cabeza contra el mástil. La vida de la Hidra se recupera y el ciclo se repite, y con cada golpe el mástil se quiebra más hasta quedar como una pica.
- **Remate:** Kratos le clava las espadas en los ojos, la engancha por los dos lados de la boca y salta del mástil tirando de ella. Al lanzarse hacia adelante, la Hidra se atraviesa la cabeza con la pica.
- **Depende de:** el agarre y los remates (BL-06, BL-07) y la cámara por zona (BL-23).

### La jefa de las hordas (D-74)

Una sola cabeza, distinta del combate de tres cabezas de arriba, que cierra el nivel de hordas en la proa. La pelea traduce a la vista lateral lo que hace la primera cabeza del original, la del interior del barco: solo muerde, una o dos veces por ataque. El nombre, la escena, la forma, la cara y los colores son propios.

**Ritmo.** Espera delante de Kratos, al alcance de las hojas, 2 s (1,4 s en la segunda mitad), avisa 0,7 s (0,53 s), muerde, se queda sobre él y vuelve en 0,5 s. Un ciclo dura entre 4 y 6 s, y al menos la mitad es ventana para golpearla. El orden es fijo: mordida, mordida, doble. En la segunda mitad alterna mordida y doble.

| Ataque | Aviso | Qué hace | Cómo se evita | Qué abre |
| --- | --- | --- | --- | --- |
| Mordida, 15 de daño | Engancha la cabeza hacia atrás, sobre el cuello, y abre la boca | En arco: sube, pasa por encima y cae sobre Kratos en 0,33 s | Bloquear, rodar o desviar con R1 | 0,73 s sobre él; 1,5 s si se desvía |
| Doble, 15 y 25 de daño | Se alza sobre Kratos con la boca abierta | La primera le pasa por encima de la cabeza y solo alcanza a quien salta; vuelve al centro en 0,47 s y la segunda lo cierra de frente, con la boca lo más abierta que puede | La primera, no saltar; la segunda, bloquear, rodar o desviar | 1,4 s sin aliento: la ventana más larga |

**Qué se midió en el original** (video `f5Gq_zox7bI`, de 3:55 a 5:11, sin guardar): espera unos 2 a 2,5 s; la mordida simple recoge 0,7 s, cruza en arco en 0,35 a 0,4 s y se queda de 0,5 a 0,7 s; en la doble la primera pasa de largo, vuelve al centro en unos 0,5 s y la segunda es frontal, con la boca enorme. Casi todas son simples y cada tanto hay una doble; el orden exacto no se pudo confirmar. La guía de gow-ash dice lo mismo: «one or two-chomp attack». Los números de daño, el orden y la segunda mitad más rápida son criterio nuestro. El cabezazo contra la cubierta es de las cabezas de afuera, y no se usa aquí.

- **Alcance:** 145 px desde el cuello. Los dientes se cierran sobre donde está Kratos al empezar cada mordida, en la cubierta o en el aire; la segunda de la doble vuelve a apuntar. El ojo le destella mientras avisa.
- **Los golpes se sienten en los dos:**
  - **Ella recibe:** la hoja cuenta donde toca el dibujo, en la cabeza o en cualquier parte del cuello (en el cuello, la mitad del daño). El cuello se dobla desde ese punto, la cabeza cabecea, la zona se ilumina 3 ticks y el golpe recorre el cuerpo hasta apagarse.
  - **Kratos recibe:** el juego se detiene 8 ticks, sale despedido doblado sobre el golpe, cae sobre una rodilla y se levanta. En guardia retrocede deslizándose (pausa de 6 ticks) y la cabeza de ella rebota.
  - **Entre golpes:** ella lo sigue con la cabeza, la levanta si él salta y la baja si lo tiene cerca, hasta donde llegan sus hojas.
- **Vida:** 300. Ningún golpe la baja de la mitad ni la mata: ahí se desploma 4 s con la boca abierta y ○ aparece sobre su cabeza. Si nadie lo pulsa, se levanta con un tercio de vida más.
- **Remate:** 2 botones a la mitad (1 y 0,7 s) y 4 al final (1, 0,9, 0,8 y 0,7 s de tiempo real). Son □, △, ○ y ✕ en un orden que cambia en cada intento. Fallar o tardar arroja a Kratos, le quita 16 de vida y le devuelve a ella un tercio de la suya.
- **Qué se ve en el remate:** los botones cambian de orden, pero cada paso hace siempre lo mismo. ○ lo sube de un salto a la cabeza.

| Remate | Paso | Kratos | Ella |
| --- | --- | --- | --- |
| Los dos | 1 | Hunde una hoja en el cráneo con las dos manos | Se sacude con la boca abierta |
| A la mitad | 2 | Arranca la hoja y cae de vuelta a la cubierta | Se suelta y se alza, y deja caer los orbes |
| Final | 2 | Baja con la cadena y tira de ella con todo el cuerpo | Se resiste y se estrella contra la cubierta |
| Final | 3 | Clava la otra hoja en la cubierta: la cadena queda tensa | No puede levantarse |
| Final | 4 | Alza el puño a la tormenta | El rayo baja por la hoja y la cadena; queda inerte, cierra el ojo y se hunde de vuelta en el mar |

- **Puesta en escena** (`src/scene/finisherCamera.ts`, `src/scene/hydraStage.ts`; valores en `presentation.finisher` y `enemy.hydra.finisher`): todo el remate es **una sola toma**. La cámara se acerca una vez al doble mientras Kratos salta (0,65 s), se queda ahí siguiéndolo con suavidad y se abre una vez con el último golpe (0,8 s). Ni los botones ni los aciertos tocan el acercamiento.
  - **Botón:** el juego baja poco a poco al 30 % y el botón aparece en el cielo vacío, a un lado de Kratos, nunca sobre sus manos.
  - **Acción:** después de cada acierto se ve entera, con preparación, golpe, pausa y resto: entre 0,7 y 1,4 s hasta el golpe.
  - **Tirones:** la hoja y la cadena se resisten una o dos veces antes de ceder, y ella se dobla en cada tirón.
  - **Último golpe:** el juego baja al 20 %, con destello y sacudida. Los destellos respetan el ajuste de accesibilidad.
- **Orbes:** los que más le faltan a Kratos (`orbsForNeed`): primero vida, con 2 guardados para la magia si no la tiene llena, y ninguno de lo que ya tiene completo. Son 6 al arrancarle la hoja a la mitad y 6 al morir, junto a los 15 rojos.
- **Si Kratos muere** después de que ella apareció, la partida empieza de nuevo desde el primer bloque, sin lo que había ganado. Si muere en las tres oleadas anteriores, vuelve al inicio del bloque, como en los demás.
- **Aspecto:** el diseño 6 aprobado, sin agregar ni quitar nada (`scripts/hydra_design/reference.txt`): una sola cabeza de dragón marino verde azulada con cuernos, cresta de aletas y boca con colmillos, vientre claro de escudos y ojo azul perlado claro. Son 16 colores planos con contorno de un píxel; no debe volver a verse 3D.
- **Método:** se dobla el dibujo aprobado, sin modelo 3D, y se dibuja **en el momento** (`src/entities/hydraSkin.ts`): el cuello es una sola tira sobre una curva, la mandíbula se estira y cada aleta gira con el cuello donde nace, sin mezclar colores y rehaciendo el contorno. No hay cuadros guardados: hay un dibujo nuevo por cuadro de pantalla, también en cámara lenta. `scripts/hydra_anim/build.py` escribe las capas (`src/entities/hydra-skin.json`) y las poses clave (`src/sim/hydra-poses.json`, desde `poses.py`); no se editan a mano. Una prueba exige que en reposo salga el diseño 6 idéntico, píxel por píxel.
- **Movimiento** (`src/sim/hydraTracks.ts` y `src/sim/hydraBody.ts`): cada acción es una serie de poses con anticipación, exceso y asentamiento. Al cambiar de acción, ella sigue con la velocidad que traía: nunca frena para empezar otra. La onda del cuello no se corta, las aletas quedan atrás y los golpes doblan el cuello encima de todo eso. La base se mueve primero y la cabeza al final. Se golpea lo que se ve, porque la simulación y el dibujo usan el mismo cuerpo.
- **La hoja clavada** queda fija en un punto del cráneo aunque la cabeza gire, y Kratos se ubica donde sus manos alcanzan la empuñadura. Las fotos de las poses de Kratos son las de su tabla, abajo.

| Movimiento | Video o estudio del que sale | Qué se tomó |
| --- | --- | --- |
| Salida del mar | [morena moteada](<https://commons.wikimedia.org/wiki/File:Gymnothorax_isingteena_-_spotted_moray_eel_-_aug_29_2016.webm>) (Nesnad, CC BY-SA 4.0) | La joroba del cuello sube primero y la cabeza se nivela al final |
| Espera y cabeza alzada | [cobra](<https://commons.wikimedia.org/wiki/File:Cobra_video_2017.webm>) (Ganesh Subramaniam, CC BY 2.0) | El cuello se mece en arco y la cabeza queda a nivel |
| Onda del cuello | [morena de las Maldivas](<https://commons.wikimedia.org/wiki/File:Moray_eel_in_the_Maldives.webm>) (Eric Falconi, CC BY 3.0) y [krait marino](<https://commons.wikimedia.org/wiki/File:Colubrine_sea_krait_(Laticauda_colubrina).webm>) (operation blue, CC BY 3.0) | Una sola curva recorre el cuerpo entero, sin cortarse |
| Aviso y mordisco | [culebra de jarretera que ataca](<https://commons.wikimedia.org/wiki/File:Angry_Eastern_Garter_Snake.webm>) (Roger McKee, CC BY 3.0) | Junta el cuello en arco, abre la boca antes de salir y el arco se desenrolla hacia adelante; la mordida cae en arco, como en el original |
| Boca y respiración | [morena moteada](<https://commons.wikimedia.org/wiki/File:Gymnothorax_isingteena_-_spotted_moray_eel_-_aug_29_2016.webm>) (Nesnad, CC BY-SA 4.0) y [morena leopardo](<https://commons.wikimedia.org/wiki/File:Leopard_moray_eel_(Enchelycore_pardalis).webm>) (Christopher, Tania and Isabelle Luna, CC BY 2.0) | La mandíbula se abre y se cierra sin parar |

Los videos no se guardan en el proyecto.

| Pose de Kratos en el remate | Foto de la que sale |
| --- | --- |
| se agarra | [captura de un caimán](<https://commons.wikimedia.org/wiki/File:Alligator_at_Moody_AFB,_GA_(9662887713).jpg>) (USDAgov, dominio público) |
| alza la hoja | [soldado con hacha](<https://commons.wikimedia.org/wiki/File:Flickr_-_The_U.S._Army_-_Keeping_warm_in_Afghanistan.jpg>) (The U.S. Army, dominio público) |
| la hunde | [golpe con maza](<https://commons.wikimedia.org/wiki/File:Flickr_-_keystricken_-_Arlo.jpg>) (keystricken, CC BY-SA 2.0) |
| la arranca | [cinchada](<https://commons.wikimedia.org/wiki/File:2016_KIN_Cup_tug_of_war-8_(29890762551).jpg>) (University of the Fraser Valley, CC BY 2.0) |
| tira de la cadena | [cinchada, agachado](<https://commons.wikimedia.org/wiki/File:101_Days_of_Summer_comes_to_a_close_140822-M-TH981-001.jpg>) (Kristen Wong, dominio público); [arrastre de cadenas](<https://commons.wikimedia.org/wiki/File:Coast_Guard_crews_compete_during_2014_Sector_Jacksonville_Cutter_Roundup_140429-G-JG957-511.jpg>) (Lauren Jorgensen, dominio público) |
| clava la hoja en la cubierta | [obrero de vías](<https://commons.wikimedia.org/wiki/File:Montague_Tube_Work-_April_29,_2014_(13888323519).jpg>) (MTA de Nueva York, CC BY 2.0) |
| llama al rayo | [jugador con maza en alto](<https://commons.wikimedia.org/wiki/File:Baldwin_Wallace_Yellow_Jackets_vs._Heidelberg_Student_Princes_(48835006917).jpg>) (Erik Drost, CC BY 2.0) |
| salta sobre ella | [remate de vóley](<https://commons.wikimedia.org/wiki/File:Volleyball_spike.jpg>) (druchoy / Andrew Choy, CC BY-SA 2.0) |
| la hoja detrás de la cabeza | [golpe con mazo](<https://commons.wikimedia.org/wiki/File:East_Side_Access_Update-_November_23,_2013_(23061188769).jpg>) (Metropolitan Transportation Authority, CC BY 2.0) |
| se agacha sobre la empuñadura; junta fuerza | [cinchada](<https://commons.wikimedia.org/wiki/File:Tug-of-war.jpg>) (Dan Neely, dominio público) |
| cuelga su peso de la cadena | [cinchada, casi acostado](<https://commons.wikimedia.org/wiki/File:Fort_Meade_Soldiers_participate_in_Annapolis_tug-of-war.jpg>) (Fort George G. Meade, CC BY 2.0) |
| despedido por un golpe | [proyección de judo](<https://commons.wikimedia.org/wiki/File:Judo_throw_01.jpg>) (parhessiastes, CC BY-SA 2.0) |
| cae sobre una rodilla | [boxeador derribado](<https://commons.wikimedia.org/wiki/File:SingletonBox-knockout.jpg>) (Jason Huffine, dominio público) |

### Enemigos, recolectables y guardado

- **Enemigos (Usuario):** arpías, no-muertos con espada (legionario, §7), no-muertos con arco y la Hidra. No hay gorgonas, sirenas ni minotauros. Los marineros y los soldados moribundos no atacan.
- **Recolectables:** 2 Ojos de Gorgona (tramos 9 y 11) y ninguna Pluma de Fénix [7]; cofres de orbes rojos, de salud y de magia en los tramos que los nombran.
- **Puntos de guardado confirmados:** 3, en los tramos 1, 9 y 11 [4] [13].
- **Poder nuevo:** la *Ira de Poseidón* (tramo 9). El Tridente no es de este nivel: se obtiene en el Desafío de Poseidón, en el Templo de Pandora [7].

### Por comprobar en el juego

Puntos que las fuentes no aclaran o en los que se contradicen. El usuario los revisa en el juego o en gameplays y se anota acá el resultado.

| # | Qué comprobar | Por qué queda abierto |
| --- | --- | --- |
| P-01 | ~~Qué toca Kratos en el salón de Poseidón.~~ **Resuelto:** una plataforma con un símbolo azul en el piso, entre dos estatuas [20]. | Las guías decían "muro" [4] y "llama" [8]. |
| P-02 | Cuántas veces se estampa la cabeza principal contra el mástil antes del remate. | Las guías dicen tres o "varias" [1] [9]. |
| P-03 | Si hay más de tres puntos de guardado en el Egeo y dónde. | Ninguna fuente da el total. |
| P-04 | Qué ataques tiene la cabeza principal además de la mordida avisada con un cabeceo. | Las fuentes solo describen la mordida. |
| P-05 | Qué hay dentro del camarote del capitán y qué dice Atenea al cerrar el nivel (tramo 11). | El video muestra que se abre con R2 y que aparece Atenea, pero no se leyó el diálogo [20]. |
| P-08 | ~~Cómo se ve la *Ira de Poseidón* del original (D-50).~~ **Resuelto:** rayos pálidos que caen del cielo sobre Kratos, destello local y una onda circular en el suelo que se expande; en 2D se traduce como onda aplanada hacia delante y detrás [20] [22]. | El video [20] sí la muestra en el tutorial (OCR de «ELIGE IRA DE POSEIDON» a 18:34-18:36, descargas a 18:40-18:43 y 18:59); la wiki [22] describe la descarga circular y distingue la pose de GoW 1 de la de GoW 2. |
| P-09 | *Cerrada para este juego por D-64.* Nombre y orden de las pestañas del menú de pausa del original (§11): sin fuente. | Las guías solo dicen que Start abre las mejoras y que R1 o la cruceta cambian de pantalla [21]. |
| P-06 | Qué golpes tiene Kratos colgado de una cuerda horizontal y trepando una red. | El usuario lo deja para después (D-44). |
| P-07 | En *Hollow Knight*, si mirar arriba o abajo exige estar quieto (§9). | La wiki no lo dice. |

### Fuentes

1. Recorrido del Mar Egeo, *Joshua Cheats & Walkthroughs* (2010): https://joshua-cheats-walkthroughs.blogspot.com/2010/05/aegean-sea-god-of-war.html
2. *God of War Wiki*, Hydra (vía buscador; da 402 a fetch directo): https://godofwar.fandom.com/wiki/Hydra
3. Wikipedia, *God of War (2005 video game)*: https://en.wikipedia.org/wiki/God_of_War_(2005_video_game)
4. StrategyWiki, *God of War / Aegean Sea* (vía buscador; da 403 a fetch directo): https://strategywiki.org/wiki/God_of_War/Aegean_Sea
5. *God of War Wiki*, Kratos' Fleet (vía buscador): https://godofwar.fandom.com/wiki/Kratos%27_Fleet
6. Itay Keren, *Scroll Back: The Theory and Practice of Cameras in Side-Scrollers* (GDC 2015): https://www.gamedeveloper.com/design/scroll-back-the-theory-and-practice-of-cameras-in-side-scrollers
7. StrategyWiki, *God of War / Gorgon Eyes* y *Phoenix Feathers* (vía buscador): https://strategywiki.org/wiki/God_of_War/Gorgon_Eyes · https://strategywiki.org/wiki/God_of_War/Phoenix_Feathers
8. PlayStationTrophies, guía de trofeos de *God of War* (vía buscador): https://www.playstationtrophies.org/game/god-of-war/guide/
9. GameFAQs, "How do I beat Boss Hydra Serpent?" (vía buscador): https://gamefaqs.gamespot.com/ps2/919864-god-of-war/answers/351441-how-do-i-beat-boss-hydra-serpent
10. Destructoid, *The Memory Card .27: The battle with the Hydra*: https://www.destructoid.com/the-memory-card-27-the-battle-with-the-hydra/
11. *God of War Wiki*, Captain (vía buscador): https://godofwar.fandom.com/wiki/Captain
12. IMDb, *God of War* (2005), personaje del capitán (vía buscador): https://www.imdb.com/title/tt0416779/characters/nm1584992/
13. *God of War Wiki*, Save Altar (vía buscador): https://godofwar.fandom.com/wiki/Save_Altar
14. *Hollow Knight Wiki*, Controls: https://hollowknight.wiki/w/Controls_(Hollow_Knight)
15. *Hollow Knight Wiki*, Updates (arreglo del "Camera Lock" de White Palace): https://hollowknight.wiki/w/Updates_(Hollow_Knight)
16. Mark Brown (*Game Maker's Toolkit*), *How to Make a Good 2D Camera*: https://gmtk.substack.com/p/how-to-make-a-good-2d-camera
17. Tutoriales que imitan la cámara de *Hollow Knight* (vía buscador): Sasquatch B Studios, https://www.patreon.com/sasquatchbgames/posts/unity-tutorial-79656408 · Terresquall, https://blog.terresquall.com/2023/04/creating-a-metroidvania-like-hollow-knight-part-1/
18. GameSpot, *God of War Walkthrough* (inicio en la proa; segunda tanda por una trampilla con cadenas): https://www.gamespot.com/articles/god-of-war-walkthrough/1100-6121675/
19. *gow-ash*, The Aegean Sea (reja que se abre machacando R2): http://gow-ash.blogspot.com/2010/03/aegean-sea.html
20. Video de la partida del Egeo (colección remasterizada, en español), visto por el usuario y el agente; cuadros extraídos en `docs/tmp/egeo-video/`: https://youtu.be/f5Gq_zox7bI (minuto 5:10: vigas después de la Hidra; 6:20: el prisionero)
21. GameFAQs, guías del original (Start abre la pantalla de mejoras; se mejora manteniendo X con orbes suficientes): https://gamefaqs.gamespot.com/ps2/919864-god-of-war/faqs/37813 · https://gamefaqs.gamespot.com/ps2/919864-god-of-war/answers/245404-collecting-orbs-and-how-to-use-weapons
22. *God of War Wiki*, Poseidon's Rage (vía buscador): https://godofwar.fandom.com/wiki/Poseidon%27s_Rage

## 9. Cámara (D-46)

Modelo: la cámara de los metroidvania 2D actuales, como *Hollow Knight* [14] [15], con las reglas de seguimiento que recopilan Itay Keren [6] y Mark Brown [16]. Team Cherry no publicó el código de su cámara: lo que se atribuye a *Hollow Knight* sale de sus wikis y de tutoriales que la imitan [17], no de valores medidos. **Hoy:** la cámara solo sigue en horizontal (`ShellScene.applyCamera`, CAM-01) y `level1` mide 1440×270, una sola pantalla de alto; los barcos de varios pisos necesitan niveles más altos y seguimiento vertical.

**Tope:** la cámara se mueve como máximo 5 px por tick, también cuando un bloque de hordas la fija o la suelta (D-63).

**Principio:** los dos ejes no se tratan igual [16]. En horizontal la cámara acompaña a Kratos de forma continua y deja más pantalla adelante; en vertical se queda quieta mientras Kratos salta y se mueve solo cuando cambia de piso o cae.

**Cómo sigue a Kratos**

| Regla | Qué hace la cámara |
| --- | --- |
| Zona muerta (*camera-window*) | Kratos se mueve, da pasos cortos o gira dentro de un rectángulo central sin que la cámara reaccione; la cámara arranca cuando él empuja el borde [6] [16]. |
| Seguimiento suavizado (*lerp-smoothing*) | La cámara nunca se pega al píxel de Kratos: en cada tick recorre una fracción fija de la distancia que le falta. Un suavizado demasiado lento deja a Kratos delante de la cámara y se come el espacio de adelante [16]. |
| Adelanto horizontal (*dual-forward-focus*) | El objetivo de la cámara va desplazado hacia donde mira Kratos (`facing`), para ver más de lo que viene que de lo que quedó atrás. Al girar, el objetivo pasa al otro lado y la cámara se desliza hasta él, sin saltar (*Cave Story*, *Hollow Knight*) [16] [17]. |
| Saltos sin mover la cámara (*platform-snapping*) | Mientras Kratos sube y baja dentro de un salto, el eje Y no se mueve. Al aterrizar en una plataforma de otra altura, la cámara se reacomoda suavemente a ese piso: "la cámara se mueve cuando aterrizas, no a mitad del salto" [6] [16]. |
| Caídas | Si Kratos cae por debajo de un umbral (sale por abajo de la zona muerta o cae de un piso), la cámara lo sigue hacia abajo, más rápido que al subir, para que se vea dónde va a aterrizar (*fast Y damping when falling* en los tutoriales que imitan *Hollow Knight*) [17]. |
| Encuadre bajo | Kratos va un poco por debajo del centro de la pantalla, para dejar espacio arriba [16]. |
| Pausa al recibir daño | Cuando Kratos recibe un golpe, la cámara se frena un instante, como en *Hollow Knight* [16]. Se suma al temblor de los golpes que ya existe (D-39). |

**Límites y zonas**

| Regla | Qué hace la cámara |
| --- | --- |
| Límite de borde (*edge-snapping*) | Nunca muestra nada fuera del nivel ni dentro de los muros [6] [16]. |
| Cámara fija por zona (*region-based-anchors*) | Cada zona puede fijar su propio encuadre o trabar un eje; en los jefes la cámara queda trabada sobre la arena y el jugador nunca tiene que acomodarla, como en *Hollow Knight* [14] [15]. La arena de la Hidra muestra las tres cabezas (§8). |

**Además:** mantener una entrada desplaza la cámara para mirar arriba o abajo, como en *Hollow Knight* [14] (si exige estar quieto: P-07). Es un control del jugador, no parte del seguimiento.

## 10. Vertical slice (D-47)

El vertical slice muestra la calidad final en un tramo corto del Egeo. No es el Nivel 1 completo (once tramos y tres barcos). Lo que entra en la primera versión y no en el slice está marcado como tal.

### Recorrido

| # | Tramo | Qué pasa (detalle del original en §8) |
| --- | --- | --- |
| 1 | Cómic de apertura | Kratos en el acantilado ("Los dioses del Olimpo me han abandonado") se tira al mar; "tres semanas antes", la flota en el Egeo atacada por la Hidra. Se salta con cualquier acción (D-30). Debe mostrar que Kratos tiene la *Ira de Poseidón*, o nadie la va a usar. |
| 2 | Proa | Combate obligatorio en cubierta plana (D-53, sin verticalidad). Tope de 5 legionarios, con 2 a 4 en pantalla a la vez. Bloqueo inicial con sellos espectrales rojos (en fase final, reja de piso con cadenas). Los refuerzos trepan por las bordas o salen del piso cuando un enemigo activo llega a vida crítica, alternando lados (izquierda, derecha, reja) e invulnerables hasta apoyar los pies. D-43 limita a máximo 2 atacando a la vez (§8, tramo 1). |
| 3 | Escotilla y cofre | La escotilla se abre machacando ○. Cofre rojo. |
| 4 | Interior del barco y primera Hidra | Recorrido hasta la mitad del barco y combate con la cabeza, con el remate completo de ○ (requiere el agarre y los remates, BL-06 y BL-07) (§8, tramo 2). |
| 5 | Vigas | Circuito de equilibrio sobre la bodega inundada (abajo). |
| 6 | El prisionero | Diálogo en texto abajo de la pantalla (§8, tramo 2c). |
| 7 | Cofre y puerta al caos | Cofre de orbes rojos y la puerta que da a cubierta: marineros que huyen, no-muertos, arpías volando y una Hidra devorando a alguien. **Por definir según el tiempo:** jugable o solo mostrado. |

**Fuera del slice (primera versión):** el resto del Egeo (§8, tramos 3 a 11), la entrega de la *Ira* en el salón de Poseidón y la mejora completa de armas (§11).

### Vigas del vertical slice

Diseño del usuario; en el original las vigas están justo después de la primera Hidra [20], pero en 3D son cortas. En 2D no hay profundidad, así que el circuito es más largo y se arma con alturas:

- **Recorrido:** saltos altos para alcanzar las vigas que siguen, saltos a vigas más bajas y, cerca del final, unos saltos que piden un doble salto preciso.
- **Maderos que ceden:** algunos tablones ceden al poco de pisarlos; otros se caen apenas Kratos los toca y lo dejan colgando del borde, y se sube machacando saltar. Se distinguen un poco de los firmes, pero no tanto: el jugador debería caer al menos una vez.
- **Un tablón caído no vuelve:** el que ya hizo tambalear a Kratos desaparece, porque se cayó.
- **Dos tablas falsas:** una en el primer tramo y otra antes del final, cuando el jugador ya se olvidó de la primera. Si la ve, la salta; si no, cae y repite el circuito.
- **El agua de abajo es baja (D-44):** no se nada; Kratos camina más lento, el salto es corto y no hay doble salto. Una escalera al inicio de las vigas permite volver a subir.

### Cómic

- Cada hoja se compone de paneles, y cada panel tiene texto.
- Cada panel entra con un efecto que refuerza la escena: desvanecido, entrada de golpe, sacudida.
- Las onomatopeyas típicas ("¡PAM!", "¡PUM!") aparecen dibujadas con su sonido.
- Restricción vigente: D-30 (se salta con cualquier acción y nunca estorba las pruebas).

## 11. HUD, combate visible y menús (D-48, D-49, D-50)

- **Guardia (BL-28):** en `guard-b`, Kratos alza las dos Espadas del Caos con un cruce corto por encima de las empuñaduras, sin una X amplia. `WeaponLayer` dibuja ambas hojas un píxel lógico hacia delante respecto de sus anclajes de mano, en la dirección en que mira Kratos. El ajuste es solo visual y no se aplica al subir o bajar la guardia.
- **HUD (BL-29):** una **Espada del Caos dibujada con cuidado** con las barras de **vida** y **magia** sobre ella, el contador de **orbes** y los **puntos**: la espada es lo que tiene que ser bonito, no las barras. Es la composición del original [20]. Se dibuja un cuadro por vez y el usuario lo aprueba a ojo (`AGENTS.md` §3).
- **Contador de golpes, «Impactos» (BL-30):** es una parte central del juego. Sube por golpe conectado, se reinicia tras unos 2 s sin golpear o al recibir daño, y da el multiplicador de orbes de D-49 (×1, ×2, ×3, ×4 desde 0, 10, 25 y 50 golpes). Debe leerse claro en medio del combate: número grande sobre `IMPACTOS`, ambos centrados entre sí en el bloque inferior derecho; al subir puede aparecer `BRUTAL!` y el multiplicador activo.
- **Orbes:** ningún orbe se acredita en silencio. Lo que suelta una muerte o paga un remate sale del cuerpo en abanico, queda suspendido un instante y vuela solo hasta el pecho de Kratos, en curva y cada vez más rápido; salen escalonados para que el contador suba por pasos. Ninguno se pierde: llegan a cualquier distancia, en el aire o durante un conjuro, y si el combate termina con orbes en vuelo se acreditan en ese momento. Se distinguen por color y por forma: rojo redondo (se acredita), verde en cruz (vida) y azul en rombo (magia). Al llegar hay un destello corto en Kratos y otro en el contador rojo del HUD. Los rojos de una muerte llevan el multiplicador de D-49; los que paga un remate, no. Los números viven en `CONFIG.economy.orbs`.
- ***Ira de Poseidón* (BL-32):** traduce la del original (P-08 resuelto [20] [22]): un rayo bifurcado cae sobre Kratos desde más arriba de él y se detiene a media altura del cuerpo, y una onda corre por el suelo hacia delante y hacia atrás.
  - **Respuesta:** desde el tick de la pulsación crepitan las hojas y el suelo, y un hilo de luz baja a buscarlo antes del rayo. Al caer hay una estrella de contacto de seis ticks y una sacudida a la escala de soltar el *Toss*; cada enemigo que la onda alcanza por primera vez suma una sacudida de puñetazo. No hay *hitstop*: congelar el mundo alargaría un conjuro de duración fija.
  - **Dibujo:** píxeles enteros y opacos, sin círculos lisos ni transparencias; la luz alrededor de Kratos es una trama de puntos detrás de él. El rayo cambia de forma cada 3 ticks y se reaviva cada 8. La onda es la misma elipse que hace el daño, con la mitad lejana detrás de los personajes y la cercana delante, y una cresta de chispas de pie en cada frente.
  - **Reglas:** cada enemigo recibe un impacto de 4 al ser alcanzado y otro cada 4 ticks mientras siga dentro de la elipse —14 impactos y 56 de daño en los pies, 11 a 20 px, 2 a 80 px—, con el aturdimiento de 24 ticks renovado en cada uno (BL-49, BL-51). El frente avanza hasta 90 px centrado en los pies de Kratos, así que un enemigo en una plataforma alta queda fuera; lanzada en el aire, tampoco alcanza a los que están en el suelo. Mientras la corriente los tiene, los soldados se sacuden entre sus dos cuadros de aturdimiento con arcos por todo el cuerpo.
  - **Duración y salida:** 84 ticks. Desde el tick 4 de la recuperación, con Kratos otra vez en el suelo y todos los impactos dados, una pulsación (□, △, ○, rodar, saltar, otra magia) o la guardia mantenida corta lo que queda; cuentan las pulsaciones de los últimos 16 ticks de la onda. En el aire solo la cortan □, △ y otra magia. Al cortar termina también la invulnerabilidad.
  - **Pose:** Kratos se eleva 6 px en 4 ticks solo en presentación, entra y sale de la pose de calambre resistido por la misma postura de puente (2 ticks) y baja en 4. El cuadro de tensión, con los brazos flexionados como quien levanta el Ki, sigue pendiente de aprobación; su cabeza es la misma que la de `idle-00` actual, sin la marca roja de la versión aprobada antigua.
  - **Disponibilidad:** en el slice está activa desde el inicio; en `level1` se recibe en el altar, después del segundo bloque de hordas (D-63).
- **Menú principal (BL-31, D-59):** debe **hacer honor al juego** aunque falten cosas. Lleva Nuevo juego, Continuar, Opciones, Extras y Créditos; lo que aún no tiene contenido se muestra **deshabilitado** (atenuado, sin acción y con una marca de «próximamente») y se activa cuando se implementa. Estilo propio de pixel art: marco, tipografía, fondo animado con la tormenta o las espadas, sonido de selección. El diseño se prueba primero sin lógica, y el usuario lo aprueba a ojo antes de conectar nada.
- **Menú de pausa (por pestañas, como el original [21]):** **Pausa** (reanudar, opciones, volver al punto de control, salir al título), **Ataques** y **Armas y magia** (D-64); en el slice, una sola mejora real de las Espadas del Caos con orbes rojos; lo no implementado, deshabilitado.
- **Paso del título al juego:** Nuevo juego no corta: el ítem elegido se enciende, el menú se desvanece sobre la misma cubierta y el HUD entra por la izquierda; Kratos responde desde el primer instante. El primer gesto solo despierta el título, con un relámpago: nunca elige. Con los valores de fábrica, Opciones deja la mezcla y las sacudidas como están diseñadas.

## 12. Construcción del entorno y arquitectura de capas (D-52)

**Principio:** separar la **atmósfera escénica** (fondos no interactivos con volumen e iluminación renderizados en Blender y cuantizados) de la **geometría jugable e interactiva** (piezas modulares posicionadas dinámicamente según las coordenadas y estados de `src/sim/`). Ningún suelo caminable, viga ni objeto rompible va "cocido" en la imagen de fondo, para que ajustar alturas o distancias en la simulación nunca obligue a re-renderizar un escenario entero.

### Planos de profundidad y lectura visual

Todos los elementos del entorno usan una paleta dedicada (`palette/environment.json`) más oscura y desaturada que la de Kratos y los enemigos, preservando la jerarquía de lectura de §3 (`Kratos y armas → enemigo → suelo y bordes → fondo y lluvia`):

| Plano | Profundidad (`depth`) | Qué contiene | Método de creación y renderizado |
| --- | --- | --- | --- |
| **1. Lejano (Parallax)** | `-20` a `-10` | Cielo nocturno de tormenta, relámpagos, mar Egeo embravecido y siluetas de barcos en llamas (en exterior) o penumbra profunda de la sentina (en interior). | Render 3D en Blender cuantizado a `palette/environment.json`, desplazado con factor de parallax reducido (`scrollFactor < 0.3`). |
| **2. Medio (Arquitectura del barco)** | `-5` a `-1` | Mástil, barandillas, cadenas, tragaluz y puerta cerrada del camarote en cubierta; costillas curvas de madera, faroles colgantes con halo cálido y muros en la bodega; barrotes de la celda del prisionero. | Bloques escénicos modelados e iluminados en Blender con cámara ortográfica/lateral y cuantizados a PNG (`public/assets/environment/`). |
| **3. Jugable (Suelo y props de simulación)** | `0` a `1` | Tablones de cubierta y bordes de plataforma, escotilla encadenada que se abre con ○, pilas de escombros destructibles, vigas de equilibrio (firmes, quebradizas y tablas falsas), escaleras de madera, cofres y haz de luz de guardado, junto a `PlayerView` y `EnemyView`. | Sprites y tiles modulares repetibles (generados desde grid ASCII o piezas 3D cuantizadas) que `EnvironmentLayer` instancia y actualiza leyendo en cada cuadro las coordenadas y estados de `src/sim/`. Reemplaza los rectángulos planos de `ShellScene`. |
| **4. Primer plano y atmósfera** | `15` a `30` | Superficie semitransparente y espuma del agua baja (cubre las piernas de Kratos al vadear en BL-25), lluvia diagonal e impactos de gotas en cubierta, siluetas oscuras de aparejos o vigas cercanas a cámara. | Capa frontal de `EnvironmentLayer` y `VfxLayer`. |

### Piezas requeridas para el Vertical Slice (§10)

| Tramo del slice | Fondos (Blender → Paleta) | Piezas modulares e interactivas (`src/sim/` → `EnvironmentLayer`) |
| --- | --- | --- |
| **1. Proa y escotilla** (§10, tramos 2 y 3) | Tormenta marina en parallax + cubierta de proa con barandillas rotas, mástil y puerta cerrada del camarote al fondo. | Suelo de tablones de madera con borde iluminado, escotilla de piso con cadenas (estados: `closed`, `shaking`, `open`), punto de guardado (haz dorado) y cofre rojo. |
| **2. Bodega y primera Hidra** (§10, tramo 4) | Interior del casco con costillas de madera, faroles colgantes y abertura lateral derecha inundada por donde emerge el cuello de la Hidra. | Suelo de bodega, pilas de escombros destructibles que bloquean el paso (estados: `intact`, `damaged`, `broken`). |
| **3. Vigas sobre agua baja** (§10, tramo 5) | Continuación alta de la bodega con entramado de madera al fondo y nivel inferior inundado. | Tres módulos de viga visualmente distinguibles con sutileza (madero firme, madero agrietado que cede/cae y tabla falsa con nudo/tono distinto), escalera vertical de retorno y superficie de agua baja con espuma. |
| **4. El prisionero y salida** (§10, tramos 6 y 7) | Muro de bodega con celda enrejada (marinero detrás de los barrotes) y marco de la puerta hacia cubierta. | Reja interactiva (R2 / `O`), cofre de orbes rojos y puerta final al caos de cubierta. |

### Referencias de arte (D-59)

El mundo hoy es un fondo plano con rectángulos; la meta es un **mundo vivo en pixel art**. Referencias que el usuario eligió:

- ***God of War: Betrayal* (2007):** lectura lateral, siluetas, plataformas y ritmo (ver `docs/referencias/god-of-war-betrayal.md`).
- ***Lucky Luna* (2022):** lo que el usuario admira es **el excelente uso del pixel art, sus animaciones preciosas y la belleza de su mundo**. Datos verificados (fuentes: `en.wikipedia.org/wiki/Lucky_Luna` y `luckylunagame.com/press`, leídas el 2026-11-23): desarrollado por **Snowman** (Toronto; antes proyecto *Cerulean Moon* del programador Nacho Barbas) y publicado por **Netflix Games** para iOS y Android; plataformas de scroll vertical sin salto (se desliza para mover a Luna), con modo historia y modo infinito generado por procedimiento; Luna, una niña con máscara de zorro, baja por un templo con portales a seis niveles (agua, lava, selva). El pixel art lo hicieron varios artistas, **principalmente Anaïs Maamar (directora de arte)**. La prensa que cita Wikipedia lo describe como «absolutely gorgeous with stunning animations» (TouchArcade) y compara su estilo con *Fez* (Edge); su web oficial cita «Gorgeous pixelated adventure» (GameSpot). El kit de prensa habla de un mundo con «environmental features» (fuentes de agua, libélulas, pinchos, lava) que cambian cada nivel. **No se encontró** (en esas páginas) la paleta, el parallax, la iluminación ni la técnica de animación: eso se estudia mirando el juego o sus capturas, y lo medible se anota aquí cuando el usuario aporte material. Es un juego móvil de otro género: **se toma solo como referencia de calidad de arte, color y animación del entorno, no de jugabilidad.**

Qué se busca llevar al Egeo, sea cual sea la fuente: capas de profundidad con parallax, iluminación con color (relámpagos, faroles), **animaciones ambientales continuas** (olas, lluvia, cuerdas y velas que se mueven, espuma, humo) y detalle en el primer plano. Cada tramo se aprueba ampliado junto a su referencia (más abajo).

### Flujo de trabajo y aprobación

1. **Separación simulación / arte:** las pruebas de cámara (BL-23), agua baja (BL-25) y vigas (BL-34) verifican primero la física sobre la geometría de `src/sim/`; `EnvironmentLayer` viste cada elemento sin alterar cajas de colisión.
2. **Aprobación visual por tramo:** igual que con los personajes (`AGENTS.md` §3), cada fondo y lote de piezas modulares se previsualiza ampliado en `docs/tmp/entorno/` junto a los fotogramas de referencia del video (`docs/tmp/egeo-video/`), y solo se da por cerrado tras la aprobación del usuario.

## 13. Sonido (D-66)

**Por qué importa.** Sin peso sonoro un golpe se siente de juguete aunque la animación sea buena. La referencia es la contundencia y la seriedad de *God of War* sobre la cubierta de un barco en una tormenta. Un golpe tiene que sonar a una espada real que choca contra algo, y ese algo se tiene que reconocer.

**Un golpe es ataque y material** (`src/audio/blowSound.ts`). El ataque pone el peso, la velocidad y la forma; el material, lo que se oye al llegar:

| Material | Qué se oye | Dónde |
|---|---|---|
| Carne | golpe sordo al cuerpo, crujido y carne húmeda, corte corto | cuerpos sin armadura, puñaladas y desgarro |
| Acero | yunque y filos que resuenan entre 1 y 4 kHz, con poco grave que los tape | casco y armadura, contraataque, bloqueo |
| Piedra | choque corto y seco, y cascajo que cae después | el sello |
| Madera | tablas y caída de un cuerpo | la cubierta: *Plume*, azote y caída del *Harpoon* |

El peso sube del golpe aéreo y el ligero al sexto □, el △, el △ aéreo y la *Plume of Prometheus*. El *Harpoon* son tres sonidos: la cadena que sale, el mordisco y la caída.

**Todo sale de grabaciones** con licencia CC0. No hay osciladores ni ruido generado en un golpe, y nunca se usa audio de un juego. Las fuentes están en `scripts/audio/sources.mjs` y `worldSources.mjs`; las recetas, en `recipes.mjs` y `worldRecipes.mjs`; y `node scripts/audio/build.mjs` arma los MP3, la tabla `src/audio/recordings.ts` y `public/assets/audio/FUENTES.txt`. Esos tres resultados no se editan a mano.

**Mezcla** (`src/audio/samples.ts`, `SoundManager.ts`):

- Las tomas de un sonido se turnan: nunca suena la misma dos veces seguidas.
- Un golpe nuevo baja a la mitad lo que venía sonando, para que se lea sobre la cola del anterior.
- El segundo material de un mismo ataque va 4 dB por debajo; el mismo ataque repetido en menos de 0,12 s, 3 dB; el sello, 1 dB; y una flecha contra el sello, 9 dB.
- Cada golpe suena del lado de la pantalla en que cae, sin irse del todo a un oído.
- No arrancan más de tres golpes en el mismo momento, y su suma deja sitio a la tormenta.
- El desgarro y el latigazo del *Toss* empiezan antes que su golpe (10 y 3 ticks), para que el pico caiga en él.

**Lo que no es un golpe** (ronda 5, D-68; `src/audio/worldSound.ts`, recetas en `scripts/audio/worldRecipes.mjs`). También sale solo de grabaciones CC0:

- **Kratos** pesa: pasos de sandalia sobre madera, caídas según la velocidad, voz grave y corta. El agarre es mano y aire, sin acero.
- **Los no-muertos** raspan: voz ronca y hoja oxidada. El arquero es más seco y más agudo que el legionario. La flecha arde.
- **La magia y el altar** son bronce, chispa y trueno.
- **Los orbes son aire, sin notas ni campanas** (ronda 6), como en GoW 1: un soplo que crece mientras el grupo vuela y una sola ráfaga cuando llega a Kratos, bajo los golpes. El rojo es la ráfaga base, el azul lleva chispa y el verde es más grave y suave. No suena cada orbe por separado ni su salida del cuerpo.
- **El cofre** es el esfuerzo de Kratos, un golpe seco de metal y su pestillo; si da orbes, el aire crece dos veces sobre un rumor grave y le llega de una vez.
- **En silencio, porque en GoW 1 no suenan** (D-69): el inicio y el final de una horda, la victoria, el punto de control y el giro del arquero. A la horda la anuncian los sellos, que se cierran y se abren, y los esbirros, que gruñen al salir.
- **Los menús** son piedra y metal chicos, muy por debajo del combate.
- **La tormenta** (viento, lluvia y mar, en bucles de distinto largo) va **a volumen suave**, cerca de −36 LUFS: es ánimo, no contenido. Cada relámpago del fondo tiene su trueno, que llega entre 0,4 y 1 segundo después.

Un golpe baja lo que suena detrás, pero nunca a menos de la mitad: un combo no borra un rugido.

**Lo único sintetizado** es el respaldo de los golpes, para cuando una grabación falta o todavía no cargó.

**Cómo se verifica sin oído:** se graba la salida del juego en Chrome y se compara con la mezcla aprobada (nivel, pico y espectro), y se comprueba que varios golpes con la tormenta no saturen. Las medidas protegen lo aprobado; el timbre y el volumen relativo los decide el oído del usuario.

**Música (BL-47, D-73; ronda 1, pendiente de aprobación).** Una pieza original del juego en dos capas que suenan a la vez: una **base** tensa mientras Kratos explora y una de **combate** que entra al empezar una horda (0,9 s) y sale al superarla (3,2 s). Entre dos oleadas de la misma horda el combate sigue. Con la Hidra vuelve a entrar cuando sale del mar y dura hasta que cae, también en los remates.

- **Escritura** (`scripts/audio/music/score.mjs`): 24 compases de 12/8 a 75 negras con puntillo por minuto (76,8 s), en *mi* con la segunda rebajada, con acordes que se mueven por terceras y por el tritono *mi* – *si* bemol. La base rema en 3+3+3+3, como los remos de una galera; el combate golpea en 3+3+2+2+2 encima. El tema sube un semitono, salta y baja por grados, como una ola.
- **Instrumentos** (`orchestra.mjs`): contrabajo, violonchelos, violas y violines en trémolo, trompas, trombón, tuba, timbales, bombo, tambores graves, gong y coro de hombres. Son grabaciones reales: la orquesta es CC0 y el coro, CC BY 4.0, que **obliga a mantener su crédito** en `public/assets/audio/music/FUENTES.txt`. No hay osciladores.
- **Mezcla:** la base queda en -33 LUFS y las dos juntas, en unos -27,6; un golpe ligero está en -20. Hay un hueco alrededor de 2,9 kHz para el acero y las voces, y cada golpe la baja un instante (`Music.duck`). Usa el volumen de AMBIENTE. En el título no suena; en la pausa y en la derrota baja.
- **Construcción:** `node scripts/audio/music/build.mjs` descarga lo que falte, comprueba cada archivo y arma los dos MP3 y `src/audio/musicTracks.ts`, que no se editan a mano.
- **Regla:** solo se toma el estilo general de la época (épica orquestal oscura). Ninguna melodía, motivo ni progresión sale de la banda sonora de *God of War* ni de otra obra; si una herramienta la encuentra parecida a un tema existente, se cambia.

**Lo que le gustó al usuario del sonido de *Ghost of Sparta*:** la contundencia de los golpes. Sirve de referencia al hablar con él, no como fuente de audio (nunca se usa audio extraído de un juego).
