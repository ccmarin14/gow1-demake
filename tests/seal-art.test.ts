import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { ASSETS, SEAL_LION_KEYS } from '../src/assets/manifest';
import { CONFIG } from '../src/config';
import { counterX, paintVeil, SEAL_COLORS, SEAL_HEIGHT, sealLook, VEIL_LOOP_FRAMES } from '../src/entities/sealArt';
import { SealLayer } from '../src/scene/SealLayer';
import { breakSeal, createSeal, raiseSeal, SEAL_WIDTH, stepSeal, strikeSeal, type SealState } from '../src/sim/seal';

const after = (seal: SealState, ticks: number): SealState => {
  let next = seal;
  for (let i = 0; i < ticks; i += 1) next = stepSeal(next);
  return next;
};
const awake = (outward: -1 | 1 = 1): SealState => after(raiseSeal(createSeal(872, outward, 'dormant')), 100);

function paint(seal: SealState, frame = 0): Uint8Array {
  const words = new Uint32Array(SEAL_WIDTH * SEAL_HEIGHT);
  const look = sealLook(seal, frame);
  if (look) paintVeil(words, look, seal.outward);
  return new Uint8Array(words.buffer);
}
const alphaAt = (px: Uint8Array, x: number, y: number) => px[(y * SEAL_WIDTH + x) * 4 + 3];
/** Light the veil adds in a box: colour weighted by its alpha. */
function light(px: Uint8Array, x0 = 0, x1 = SEAL_WIDTH, y0 = 0, y1 = SEAL_HEIGHT): number {
  let sum = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * SEAL_WIDTH + x) * 4;
      sum += (px[i] + px[i + 1] + px[i + 2]) * px[i + 3];
    }
  }
  return sum / ((x1 - x0) * (y1 - y0) * 255);
}

describe('the art of the seal', () => {
  it('has its three faces drawn, registered and with one silhouette', () => {
    const grids = ['lion-dormant', 'lion', 'lion-struck'].map((name) => readFileSync(`grids/seal/${name}.txt`, 'utf8'));
    assert.equal(new Set(grids).size, 3);
    assert.equal(new Set(grids.map((grid) => grid.replace(/[^.\n]/g, '#'))).size, 1);
    for (const key of Object.values(SEAL_LION_KEYS)) {
      const entry = ASSETS.fx.find((asset) => asset.key === key);
      assert.ok(entry, key);
      assert.ok(existsSync(`public/${entry.path}`), entry.path);
    }
  });

  it('paints the veil with the reds of the lion', () => {
    const { colors } = JSON.parse(readFileSync('palette/seal.json', 'utf8')) as { colors: Record<string, string> };
    for (const [letter, color] of Object.entries(SEAL_COLORS)) {
      assert.equal(`#${color.toString(16).padStart(6, '0')}`, colors[letter], letter);
    }
  });
});

describe('the look of each state', () => {
  it('reaches the floor of the level', () => {
    assert.equal(SEAL_HEIGHT, CONFIG.map.level1.groundY);
  });

  it('lets the background through while it stands', () => {
    const alphas: number[] = [];
    const px = paint(awake());
    for (let i = 3; i < px.length; i += 4) alphas.push(px[i]);
    assert.ok(alphas.filter((alpha) => alpha === 0).length < alphas.length * 0.08, 'a veil, not a sieve');
    assert.ok(Math.max(...alphas) < 255, 'never solid');
    assert.ok(alphas.reduce((a, b) => a + b, 0) / alphas.length < 150);
  });

  it('moves in a loop of 128 ticks', () => {
    assert.equal(VEIL_LOOP_FRAMES * 2, 128);
    assert.deepEqual(paint(awake(), 0), paint(awake(), 128));
    assert.notDeepEqual(paint(awake(), 0), paint(awake(), 64));
  });

  it('is dimmer asleep than awake, with the dormant face', () => {
    const dormant = createSeal(872, 1, 'dormant');
    assert.ok(light(paint(dormant)) < light(paint(awake())) * 0.8);
    assert.equal(sealLook(dormant, 0)?.face, 'dormant');
    assert.equal(sealLook(awake(), 0)?.face, 'awake');
  });

  it('lights up over its first ticks awake, and not again after a blow', () => {
    const woken = raiseSeal(createSeal(872, 1, 'dormant'));
    assert.equal(sealLook(after(woken, 11), 0)?.face, 'dormant');
    assert.equal(sealLook(after(woken, 12), 0)?.face, 'awake');
    assert.equal(sealLook(after(strikeSeal(awake(), 200), 14), 0)?.face, 'awake');
  });

  it('grows from the floor while it appears, faceless', () => {
    const raised = raiseSeal(createSeal(872, 1, 'open'));
    let last = 0;
    for (const t of [0, 6, 12, 18, 23]) {
      const seal = after(raised, t);
      const px = paint(seal);
      let rows = 0;
      for (let y = 0; y < SEAL_HEIGHT; y += 1) if (alphaAt(px, 24, y) > 0) rows += 1;
      assert.ok(rows > last, `tick ${t}: ${rows} rows`);
      assert.ok(alphaAt(px, 24, SEAL_HEIGHT - 1) > 0, 'it stands on the floor');
      assert.equal(sealLook(seal, 0)?.face, null);
      last = rows;
    }
  });

  it('flashes where the blow landed and lights the face', () => {
    for (const outward of [1, -1] as const) {
      const struck = strikeSeal(awake(outward), 200);
      const [x0, x1] = outward === 1 ? [0, 12] : [36, 48];
      const box = (px: Uint8Array, y: number) => light(px, x0, x1, y - 10, y + 10);
      assert.ok(box(paint(struck), 200) > box(paint(awake(outward)), 200) * 1.3);
      assert.equal(box(paint(struck), 60), box(paint(awake(outward)), 60), 'far from the blow it does not change');
      for (let t = 0; t < 14; t += 1) assert.equal(sealLook(after(struck, t), 0)?.face, 'struck');
    }
  });

  it('burns from its edges, flares and closes into a column that thins out', () => {
    const broken = breakSeal(awake());
    const edges = paint(after(broken, 6));
    assert.ok(light(edges, 0, 5) > light(edges, 20, 28) * 1.5);
    const widths = [18, 24, 30, 35].map((t) => {
      const px = paint(after(broken, t));
      let n = 0;
      for (let x = 0; x < SEAL_WIDTH; x += 1) if (alphaAt(px, x, 130) > 0) n += 1;
      return n;
    });
    widths.slice(1).forEach((width, i) => assert.ok(width < widths[i], widths.join(' ')));
    assert.deepEqual([0, 11, 12, 17, 18, 35].map((t) => sealLook(after(broken, t), 0)?.face),
      ['awake', 'awake', 'struck', 'struck', null, null]);
    assert.equal(sealLook(after(broken, 36), 0), null);
  });
});

interface FakeImage { x: number; y: number; depth: number; key: string; frame?: unknown; visible: boolean; alpha: number; destroyed: boolean }

function fakeScene() {
  const images: FakeImage[] = [];
  const uploads: string[] = [];
  const textures = new Set<string>();
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      remove: (key: string) => textures.delete(key),
      createCanvas: (key: string) => {
        textures.add(key);
        return {
          context: { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => uploads.push(key) },
          add() {}, refresh() {}, destroy: () => textures.delete(key),
        };
      },
    },
    add: {
      image: (x: number, y: number, key: string) => {
        const state: FakeImage = { x, y, depth: 0, key, visible: true, alpha: 1, destroyed: false };
        images.push(state);
        const image = {
          setOrigin: () => image,
          setDepth: (depth: number) => { state.depth = depth; return image; },
          setPosition: (px: number, py: number) => { state.x = px; state.y = py; return image; },
          setTexture: (k: string, frame?: unknown) => { state.key = k; state.frame = frame; return image; },
          setVisible: (v: boolean) => { state.visible = v; return image; },
          setAlpha: (a: number) => { state.alpha = a; return image; },
          destroy: () => { state.destroyed = true; },
        };
        return image;
      },
    },
  };
  return { scene: scene as unknown as ConstructorParameters<typeof SealLayer>[0], images, uploads, textures };
}

describe('the seal layer', () => {
  it('puts the veil outside the arena on both sides, and under the fighters', () => {
    const { scene, images } = fakeScene();
    new SealLayer(scene).update([{ ...awake(-1), x: 504 }, { ...awake(1), x: 872 }], 0);
    const [leftVeil, leftFace, rightVeil, rightFace] = images;
    assert.deepEqual([leftVeil.x, leftVeil.x + SEAL_WIDTH, rightVeil.x], [456, 504, 872]);
    assert.deepEqual([leftFace.x + 32, rightFace.x + 32], [480, 896], 'the face is centred on the veil');
    assert.ok(leftFace.y + 56 < 200, 'over the heads');
    // The lowest thing of a fighter is its contact shadow (-0.1); platforms are at -2.
    for (const image of images) assert.ok(image.depth < -0.1 && image.depth > -2, `${image.depth}`);
  });

  it('shows the face of the state and nothing once open', () => {
    const { scene, images } = fakeScene();
    const layer = new SealLayer(scene);
    const seen = [createSeal(872, 1, 'dormant'), awake(), strikeSeal(awake(), 200)].map((seal) => {
      layer.update([seal], 0);
      return images[1].key;
    });
    assert.deepEqual(seen, [SEAL_LION_KEYS.dormant, SEAL_LION_KEYS.awake, SEAL_LION_KEYS.struck]);
    layer.update([createSeal(872, 1, 'open')], 0);
    assert.deepEqual(images.map((image) => image.visible), [false, false]);
    layer.update([awake()], 0);
    assert.deepEqual(images.map((image) => image.visible), [true, true]);
    layer.update([], 0);
    assert.deepEqual(images.map((image) => image.visible), [false, false], 'a seal that is gone leaves nothing behind');
  });

  it('paints each frame of a standing veil once: after one loop it costs no more uploads', () => {
    const { scene, images, uploads } = fakeScene();
    const layer = new SealLayer(scene);
    const seals = [awake(), { ...awake(-1), x: 504 }];
    for (let frame = 0; frame < 20; frame += 1) layer.update(seals, frame);
    assert.equal(uploads.length, 2 * 10, 'a veil moves every other tick');
    for (let frame = 20; frame < 128; frame += 1) layer.update(seals, frame);
    assert.equal(uploads.length, 2 * VEIL_LOOP_FRAMES);
    const shown = new Set<unknown>();
    for (let frame = 128; frame < 256; frame += 1) {
      layer.update(seals, frame);
      shown.add(images[0].frame);
    }
    assert.equal(uploads.length, 2 * VEIL_LOOP_FRAMES);
    assert.equal(shown.size, VEIL_LOOP_FRAMES, 'and it keeps moving');
  });

  it('gets the frames ready before the fight, one at most per call, and shows nothing while it does', () => {
    const { scene, images, uploads } = fakeScene();
    const layer = new SealLayer(scene);
    const waiting = [createSeal(872, 1, 'open'), createSeal(504, -1, 'open')];
    for (let call = 0; call < 2 * (VEIL_LOOP_FRAMES + 1); call += 1) {
      const before = uploads.length;
      layer.update(waiting, call);
      layer.prepare(waiting);
      assert.ok(uploads.length - before <= 1);
    }
    assert.equal(uploads.length, 2 * VEIL_LOOP_FRAMES);
    assert.ok(images.every((image) => !image.visible));
    layer.prepare(waiting);
    for (let frame = 0; frame < 128; frame += 1) layer.update([awake(), { ...awake(-1), x: 504 }], frame);
    assert.equal(uploads.length, 2 * VEIL_LOOP_FRAMES, 'the fight finds every frame painted');
  });

  it('keeps in memory only the seals near Kratos, the ones ahead painted before he sees them', () => {
    const { scene, images } = fakeScene();
    const layer = new SealLayer(scene);
    const seals = CONFIG.map.level1.blocks.flatMap(({ minX, maxX }) => [createSeal(minX, -1, 'open'), createSeal(maxX, 1, 'open')]);
    let most = 0;
    for (let x = 240; x <= 1200; x += 1) {
      layer.update(seals, x);
      layer.prepare(seals, x);
      const alive = images.filter((image) => !image.destroyed).length / 2;
      most = Math.max(most, alive);
    }
    assert.ok(most < seals.length && most >= 3, `${most} of ${seals.length}`);
  });

  it('paints a blow while it lasts and goes back to the kept frames', () => {
    const { scene, images, uploads } = fakeScene();
    const layer = new SealLayer(scene);
    for (let frame = 0; frame < 128; frame += 1) layer.update([awake()], frame);
    const standing = images[0].key;
    const before = uploads.length;
    const struck = strikeSeal(awake(), 200);
    for (let t = 0; t < 14; t += 1) layer.update([after(struck, t)], 128 + t);
    assert.equal(uploads.length, before + 14);
    assert.notEqual(images[0].key, standing);
    layer.update([after(struck, 14)], 142);
    assert.deepEqual([uploads.length, images[0].key], [before + 14, standing]);
    layer.update([createSeal(872, 1, 'open')], 143);
    assert.equal(uploads.length, before + 14, 'an open seal costs nothing');
  });

  it('does not reuse the frames of another side when its place in the list changes', () => {
    const { scene, uploads } = fakeScene();
    const layer = new SealLayer(scene);
    layer.update([awake(1)], 0);
    layer.update([awake(-1)], 0);
    assert.equal(uploads.length, 2);
  });

  it('removes its images and textures', () => {
    const { scene, images, textures } = fakeScene();
    const layer = new SealLayer(scene);
    layer.update([awake(), awake(-1)], 0);
    layer.destroy();
    assert.ok(images.every((image) => image.destroyed));
    assert.equal(textures.size, 0);
  });
});

describe('the hit counter beside a seal', () => {
  const base = CONFIG.internal.width - 60;
  const faceOf = (seal: SealState, cameraX: number) => (seal.outward === 1 ? seal.x : seal.x - SEAL_WIDTH) + SEAL_WIDTH / 2 - cameraX;

  it('stays clear of the face of every seal of the level, wherever the camera is', () => {
    for (const { minX, maxX } of CONFIG.map.level1.blocks) {
      for (const seal of [after(raiseSeal(createSeal(maxX, 1, 'dormant')), 50), after(raiseSeal(createSeal(minX, -1, 'open')), 50), createSeal(maxX, 1, 'dormant')]) {
        for (let cameraX = 0; cameraX <= CONFIG.map.level1.width - CONFIG.internal.width; cameraX += 7) {
          const face = faceOf(seal, cameraX);
          if (face < 240 || face > CONFIG.internal.width + 32) continue;
          const x = counterX(base, [seal], cameraX);
          assert.ok(Math.abs(x - face) >= 64, `counter ${x}, face ${face}`);
          assert.ok(x > 150 && x <= base);
        }
      }
    }
  });

  it('keeps its place when no seal is near it or the seal is open', () => {
    assert.equal(counterX(base, [], 0), base);
    assert.equal(counterX(base, [createSeal(400, 1, 'open')], 0), base);
    assert.equal(counterX(base, [awake(1)], 0), base);
  });
});
