import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RESIZE_MS, gameSize, sizeBetween, visibleSpace } from '../src/ui/fitGame';

const phone = { width: 844, height: 390, touch: true };

describe('the part of the page that can be seen', () => {
  const window = { innerWidth: 800, innerHeight: 360 };

  it('leaves out what the bar of the browser covers, whichever of the two measures knows it', () => {
    assert.deepEqual(visibleSpace({ ...window, visualViewport: { width: 800, height: 304, scale: 1 } }), { width: 800, height: 304 });
    assert.deepEqual(visibleSpace({ innerWidth: 800, innerHeight: 304, visualViewport: { width: 800, height: 360, scale: 1 } }), { width: 800, height: 304 });
  });

  it('is the window where there is nothing else to ask', () => {
    assert.deepEqual(visibleSpace({ ...window, visualViewport: null }), { width: 800, height: 360 });
  });

  it('does not shrink the game when the page is zoomed in', () => {
    assert.deepEqual(visibleSpace({ ...window, visualViewport: { width: 400, height: 180, scale: 2 } }), { width: 800, height: 360 });
  });
});

describe('size of the game on the page', () => {
  it('leaves room for the thumbs while fighting on a phone', () => {
    const { width, height } = gameSize({ ...phone, menuOpen: false });
    assert.equal(Math.round(width), 544);
    assert.equal(Math.round(height), 306);
  });

  it('leaves more room when the buttons are large, on any phone', () => {
    for (const [width, height] of [[844, 390], [390, 844], [320, 568]]) {
      const page = { width, height, touch: true, menuOpen: false };
      const normal = gameSize(page);
      const large = gameSize({ ...page, largeButtons: true });
      assert.ok(width < height ? large.width === normal.width : large.width < normal.width, `${width}x${height}`);
      // three buttons to move and three to fight, their gaps and the edges of the page
      if (width > height) assert.ok(large.width + 6 * 54 + 4 * 4 + 8 <= width + 1);
    }
    assert.deepEqual(gameSize({ ...phone, menuOpen: true, largeButtons: true }), gameSize({ ...phone, menuOpen: true }));
    const desktop = { width: 1920, height: 1080, touch: false, menuOpen: false };
    assert.deepEqual(gameSize({ ...desktop, largeButtons: true }), gameSize(desktop));
  });

  it('grows to the whole height while a menu is open: rows of 31 px are 44 px or more under the finger', () => {
    const { width, height } = gameSize({ ...phone, menuOpen: true });
    assert.equal(Math.round(width), 693);
    assert.equal(height, 390);
    assert.ok((31 * height) / 270 >= 44);
  });

  it('never leaves the screen, turned either way', () => {
    for (const [width, height] of [[844, 390], [390, 844], [640, 320], [320, 640], [667, 375]]) {
      for (const menuOpen of [false, true]) {
        const size = gameSize({ width, height, touch: true, menuOpen });
        assert.ok(size.width <= width && size.height <= height, `${width}x${height}`);
        assert.ok(Math.abs(size.width / size.height - 16 / 9) < 0.001);
      }
    }
  });

  it('changes size little by little when a menu opens or closes: a jump would look like a cut', () => {
    const from = gameSize({ ...phone, menuOpen: true });
    const to = gameSize({ ...phone, menuOpen: false });
    assert.deepEqual(sizeBetween(from, to, 0), from);
    assert.deepEqual(sizeBetween(from, to, RESIZE_MS), to);
    assert.deepEqual(sizeBetween(from, to, RESIZE_MS * 9), to);
    let last = from.width;
    for (let ms = 16; ms <= RESIZE_MS + 16; ms += 16) {
      const { width, height } = sizeBetween(from, to, ms);
      assert.ok(last - width >= 0 && last - width < 30, `${ms} ms: ${last} -> ${width}`);
      assert.ok(Math.abs(width / height - 16 / 9) < 0.001);
      last = width;
    }
  });

  it('keeps whole multiples on a desktop, and the same ones with a menu open', () => {
    for (const menuOpen of [false, true]) {
      assert.deepEqual(gameSize({ width: 1920, height: 1080, touch: false, menuOpen }), { width: 1440, height: 810 });
      assert.deepEqual(gameSize({ width: 400, height: 300, touch: false, menuOpen }), { width: 480, height: 270 });
    }
  });
});
