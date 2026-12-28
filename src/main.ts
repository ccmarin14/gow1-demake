import Phaser from 'phaser';
import './styles.css';
import { CONFIG } from './config';
import { installHarness } from './dev/harness';
import {
  isScaleReferenceVisible,
  toggleScaleReference,
} from './dev/scaleOverlay';
import { installTouchControls, setLargeTouchButtons, setTouchControlsHidden } from './input/touchControls';
import { FrameMetrics } from './metrics';
import { ShellScene } from './scene/ShellScene';
import { RESIZE_MS, gameSize, sizeBetween, visibleSpace, type GameSize } from './ui/fitGame';
import { Simulation } from './sim/engine';
import type { PresentationMetrics } from './sim/types';

const simulation = new Simulation();
const metrics = new FrameMetrics();
const shellScene = new ShellScene(simulation, metrics);

const game = new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'game-root',
  width: CONFIG.internal.width,
  height: CONFIG.internal.height,
  backgroundColor: CONFIG.presentation.background,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: false,
    pixelArt: true,
    roundPixels: true,
  },
  scene: [shellScene],
});

// Botonera de prueba rápida para reiniciar o añadir enemigos en caliente
document.getElementById('btn-restart')?.addEventListener('click', () => {
  shellScene.restartScene();
});
document.getElementById('btn-spawn-legionnaire')?.addEventListener('click', () => {
  shellScene.spawnDebugEnemy('legionnaire');
});
document.getElementById('btn-spawn-archer')?.addEventListener('click', () => {
  shellScene.spawnDebugEnemy('archer');
});

/** While a menu is open the touch buttons leave the page and the game takes their room. */
let menuOpen = false;
let largeButtons = false;
let shownSize: GameSize = { width: CONFIG.internal.width, height: CONFIG.internal.height };
let resizing = 0;

shellScene.onMenuToggle = (open) => {
  menuOpen = open;
  setTouchControlsHidden(open);
  cancelAnimationFrame(resizing);
  const from = shownSize;
  const to = targetSize();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    showSize(to);
    return;
  }
  const start = performance.now();
  const step = (now: number): void => {
    showSize(sizeBetween(from, to, now - start));
    if (now - start < RESIZE_MS) resizing = requestAnimationFrame(step);
  };
  step(start);
};

shellScene.onSettings = (settings) => {
  largeButtons = settings.largeButtons;
  setLargeTouchButtons(largeButtons);
  fitIntegerScale();
};

function targetSize(): GameSize {
  return gameSize({
    ...visibleSpace(window),
    touch: document.body.classList.contains('has-touch-controls'),
    menuOpen,
    largeButtons,
  });
}

/** Gives the game its size on the page; Phaser FIT fills it. */
function showSize(size: GameSize): void {
  const root = document.getElementById('game-root');
  if (!root || (size.width === shownSize.width && size.height === shownSize.height && root.style.width)) return;
  shownSize = size;
  root.style.width = `${size.width}px`;
  root.style.height = `${size.height}px`;
  game.scale.setParentSize(size.width, size.height);
}

function fitIntegerScale(): void {
  cancelAnimationFrame(resizing);
  // the page on a phone is as tall as what can be seen (styles.css)
  document.documentElement.style.setProperty('--visible-height', `${visibleSpace(window).height}px`);
  showSize(targetSize());
}

installTouchControls();
fitIntegerScale();
window.addEventListener('resize', fitIntegerScale);
// Phones settle their viewport late (address bar, rotation): refit then too.
window.addEventListener('load', fitIntegerScale);
window.visualViewport?.addEventListener('resize', fitIntegerScale);
// Turning the phone: some browsers tell before they know the new size, and never again.
window.screen.orientation?.addEventListener('change', () => {
  for (const ms of [0, 150, 400, 1000]) window.setTimeout(fitIntegerScale, ms);
});

installHarness({
  simulation,
  getPresentationMetrics: (): PresentationMetrics => {
    const scene = game.scene.getScene('shell');
    const displayObjects = scene ? scene.children.length : 0;
    return {
      fps: metrics.fps,
      frameDeltaMs: metrics.frameTimeMs,
      displayObjects,
    };
  },
  getScaleReference: () => CONFIG.scale,
  toggleScaleReference,
  isScaleReferenceVisible,
});
