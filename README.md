# God of War 8-bit (`gow-8b`)

Juego de acción lateral 2D en pixel art construido con **Phaser 3.90.0**, **TypeScript** y **Vite** (resolución lógica 480×270). Adapta el inicio del primer *God of War* (PS2) en el mar Egeo al plano lateral, con el encuadre y la lectura en pixel art de *God of War: Betrayal*: el repertorio de combate de nivel 1 (□, △, agarre con ○, guardia), los no muertos de la cubierta y una tormenta que no se calla.

El estado real, lo que falta revisar o decidir y lo que sigue están en **[`docs/estado.md`](docs/estado.md)**.

## Comandos

```bash
pnpm install
pnpm dev          # servidor de desarrollo Vite (también escucha en 0.0.0.0 para probar en el celular)
pnpm build        # typecheck (tsc -b) + build de producción
pnpm test         # pruebas de la simulación y de la presentación (runner nativo de Node 22)
pnpm art          # valida los grids ASCII y regenera sus PNG
pnpm art:check    # solo valida (los PNG deben coincidir con los grids)
pnpm preview      # vista previa del build
```

Verificación completa de un cambio: `pnpm test`, `npx tsc --noEmit -p .`, `pnpm build`, `pnpm art:check` y `scripts/verify/browser-check.sh` (debe decir `errors 0 failed 0`).

## Controles

| Acción | Tecla |
| --- | --- |
| Correr (con mando, el stick a medias camina) | `A` / `D` |
| Saltar / doble salto (`S` + `K` baja de plataforma) | `K` |
| Ataque ligero □ / pesado △ (también en el aire; mantener `I` levanta a los enemigos) | `J` / `I` |
| Agarre ○ (con el enemigo sujeto: `J` lanza, `I` lo parte, `L` otra vez golpea; con un enemigo en el aire, *Harpoon*) | `L` |
| Guardia L1 (tocada justo antes del golpe, también desvía) | `Q` |
| Contraataque R1 (justo antes del golpe) | `U` |
| Rodar adelante / atrás (se encadena con otra rodada, un salto o un golpe) | `Shift` / `Ñ` |
| Magia L2 | `E` |
| Interactuar R2 (mantener para abrir cofres) | `O` |
| Pausa / silenciar | `Escape` / `M` |

En el celular hay botones táctiles equivalentes (□, △, ○, ✕, L1, L2, R1, R2). El mapa completo y la especificación de cada mecánica están en [`docs/direccion.md`](docs/direccion.md).

## Estructura

- `src/` — simulación determinista a 60 Hz (`sim/`), escena y vistas de Phaser (`scene/`, `entities/`, `ui/`), audio (`audio/`: golpes grabados y el resto sintetizado) y configuración (`config.ts`). Detalle en [`docs/arquitectura.md`](docs/arquitectura.md).
- `grids/` y `palette/` — la fuente de verdad del arte en texto ASCII y sus paletas; los PNG de `public/assets/` se generan de ahí.
- `public/assets/audio/` — los golpes grabados (CC0); sus fuentes y licencias están en [`FUENTES.txt`](public/assets/audio/FUENTES.txt) y los arma `node scripts/audio/build.mjs` (necesita `ffmpeg`).
- `scripts/` — rasterizado y validación del arte, el borrador 3D (`pose_render/`, necesita Blender) y la verificación (`verify/`: navegador, rendimiento, grabación del juego tick a tick).
- `tests/` — pruebas con el runner de Node.
- `docs/` — [`estado.md`](docs/estado.md) (estado y pendientes), [`direccion.md`](docs/direccion.md) (dirección y especificación de las mecánicas), [`decisiones.md`](docs/decisiones.md), [`arquitectura.md`](docs/arquitectura.md), [`ideas.md`](docs/ideas.md) (ideas futuras, no activas), [`archivo/`](docs/archivo/README.md) (historial en texto) y `referencias/` (estudio visual de *Betrayal*).

La guía de trabajo para agentes (flujo, reglas de arte, reparto de modelos y lecciones) está en [`AGENTS.md`](AGENTS.md).
