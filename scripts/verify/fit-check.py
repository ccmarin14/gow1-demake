#!/usr/bin/env python3
"""Does the whole game fit in what can be seen on a phone? Real Firefox (headless, through geckodriver) at phone sizes, with the
dynamic toolbar of Firefox for Android set by Gecko's own hook: with it, `100vh` is taller than what can be seen, as on a phone.

Usage: scripts/verify/fit-check.py [--url http://...] [--shots folder]
Without --url it starts Vite and stops it at the end. Turns each phone both ways with a menu open and then in play, and lets
the toolbar leave and come back. The last line must say `bad 0`."""
import argparse, base64, json, os, signal, socket, subprocess, sys, tempfile, time, urllib.error, urllib.request

PHONES = [(360, 740), (412, 915), (320, 568)]
TOOLBAR = 56
ENTER = '\ue007'
MEASURE = """
const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
const seen = (s) => getComputedStyle(document.querySelector(s)).visibility === 'visible' && document.querySelector(s).offsetParent !== null;
return { width: innerWidth, height: visualViewport.height, menu: document.body.classList.contains('menu-open'),
  scroll: [scrollX, scrollY], canvas: box('#game-root canvas'),
  buttons: [...document.querySelectorAll('.touch-button')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }),
  tests: box('.test-controls') };"""


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Firefox:
    def __init__(self):
        self.port = free_port()
        # the snap of Firefox cannot read a profile under /tmp
        snap = os.path.expanduser('~/snap/firefox/common')
        self.profiles = tempfile.TemporaryDirectory(dir=snap if os.path.isdir(snap) else None)
        # deletes the profile if this program is stopped in a way it cannot answer to (see workspace.sh)
        subprocess.Popen(['bash', 'scripts/verify/workspace.sh', 'guard', str(os.getpid()), self.profiles.name], start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        command = ['geckodriver', '--port', str(self.port), '--profile-root', self.profiles.name, '--allow-system-access']
        self.driver = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.session = ''
        self.note(self.driver.pid)

    def note(self, pid):
        """For the guard: what to stop."""
        with open(os.path.join(self.profiles.name, 'pids'), 'a') as file:
            file.write(f'{pid}\n')

    def open(self):
        time.sleep(1.5)
        prefs = {'dom.w3c_touch_events.enabled': 1, 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1}
        options = {'args': ['-headless'], 'prefs': prefs}
        made = self.ask('POST', '/session', {'capabilities': {'alwaysMatch': {'browserName': 'firefox', 'moz:firefoxOptions': options}}})
        self.session = f"/session/{made['sessionId']}"

    def ask(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(f'http://127.0.0.1:{self.port}{self.session}{path}', method=method, data=data, headers={'Content-Type': 'application/json'})
        try:
            return json.load(urllib.request.urlopen(request, timeout=40))['value']
        except urllib.error.HTTPError as error:
            raise RuntimeError(error.read().decode()[:400]) from error

    def run(self, script, *args, chrome=False):
        self.ask('POST', '/moz/context', {'context': 'chrome' if chrome else 'content'})
        try:
            return self.ask('POST', '/execute/sync', {'script': script, 'args': list(args)})
        finally:
            self.ask('POST', '/moz/context', {'context': 'content'})

    def screen(self, width, height):
        """The room of the page with the toolbar away."""
        self.run("""const [w, h] = arguments; const s = gBrowser.selectedBrowser.style;
            for (const [k, v] of [['width', w], ['height', h]]) for (const e of ['min-', 'max-']) s.setProperty(e + k, v + 'px', 'important');""", width, height, chrome=True)

    def toolbar(self, height):
        self.run("""gBrowser.selectedBrowser.messageManager.loadFrameScript('data:,content.windowUtils.setDynamicToolbarMaxHeight(' + arguments[0] + ')', false);""", height, chrome=True)

    def press(self, key):
        self.ask('POST', '/actions', {'actions': [{'type': 'key', 'id': 'k', 'actions': [{'type': 'keyDown', 'value': key}, {'type': 'pause', 'duration': 80}, {'type': 'keyUp', 'value': key}]}]})

    def close(self):
        try:
            if self.session:
                self.ask('DELETE', '')
        finally:
            self.driver.terminate()
            self.driver.wait(10)
            subprocess.run(['bash', '-c', 'source scripts/verify/workspace.sh; verify_clean "$1"', '-', self.profiles.name], check=True)
            self.profiles.cleanup()


def faults(seen, height):
    """What is wrong with the page, in words."""
    (left, top, right, bottom), width = seen['canvas'], seen['width']
    found = []
    if abs(seen['height'] - height) > 1:
        found.append(f"the browser shows {seen['height']} px, not {height}")
    if left < -0.5 or top < -0.5 or right > width + 0.5 or bottom > height + 0.5:
        found.append('the game is cut')
    if abs((right - left) / (bottom - top) - 16 / 9) > 0.01:
        found.append('the game is stretched')
    if seen['scroll'] != [0, 0]:
        found.append('the page scrolled')
    if seen['menu']:
        if abs(right - left - width) > 1 and abs(bottom - top - height) > 1:
            found.append('the menu could be larger')
        return found
    for a, b, c, d in seen['buttons']:
        if a < -0.5 or b < -0.5 or c > width + 0.5 or d > height + 0.5:
            found.append('a button is cut')
        if a < right - 0.5 and c > left + 0.5 and b < bottom - 0.5 and d > top + 0.5:
            found.append('a button is over the game')
    boxes = seen['buttons']
    if any(p[0] < q[2] - 0.5 and q[0] < p[2] - 0.5 and p[1] < q[3] - 0.5 and q[1] < p[3] - 0.5 for i, p in enumerate(boxes) for q in boxes[:i]):
        found.append('a button is over another')
    if seen['tests'][3] > height + 0.5:
        found.append('the test buttons are cut')
    return sorted(set(found))


def main():
    options = argparse.ArgumentParser()
    options.add_argument('--url')
    options.add_argument('--shots')
    options = options.parse_args()
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
    # a closed terminal or a `kill` ends as any other failure does: through the `finally` below
    for number in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, lambda number, _: sys.exit(128 + number))
    vite, url = None, options.url
    if not url:
        port = free_port()
        vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--port', str(port), '--strictPort'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        url = f'http://127.0.0.1:{port}/'
        time.sleep(3)
    firefox, bad, count = None, 0, 0
    try:
        firefox = Firefox()
        if vite:
            firefox.note(vite.pid)
        firefox.open()
        firefox.ask('POST', '/url', {'url': url})
        time.sleep(3)
        for playing in (False, True):
            for _ in range(12):
                if not playing or not firefox.run(MEASURE)['menu']:
                    break
                firefox.press(ENTER)
                time.sleep(0.7)
            for short, tall in PHONES:
                for name, width, height, bar in (('vertical', short, tall, TOOLBAR), ('horizontal', tall, short, TOOLBAR), ('horizontal-sin-barra', tall, short, 0), ('horizontal-otra-vez', tall, short, TOOLBAR), ('vertical-otra-vez', short, tall, TOOLBAR)):
                    firefox.screen(width, height)
                    firefox.toolbar(bar)
                    for _ in range(8):
                        time.sleep(0.15)
                        if abs(firefox.run('return visualViewport.height') - height + bar) < 1:
                            break
                        # Gecko applies the new toolbar with the next change of size
                        firefox.screen(width, height - 1)
                        firefox.screen(width, height)
                    time.sleep(0.2)
                    seen = firefox.run(MEASURE)
                    found = faults(seen, height - bar)
                    if playing == seen['menu']:
                        found.append('not in play' if playing else 'no menu')
                    label = f"{'juego' if playing else 'menu'}-{width}x{height}-{name}"
                    print(label, [round(v) for v in seen['canvas']], 'visible', height - bar, '; '.join(found) or 'ok')
                    bad += bool(found)
                    count += 1
                    if options.shots:
                        os.makedirs(options.shots, exist_ok=True)
                        with open(os.path.join(options.shots, f'{label}.png'), 'wb') as file:
                            file.write(base64.b64decode(firefox.ask('GET', '/screenshot')))
    finally:
        if firefox:
            firefox.close()
        if vite:
            vite.terminate()
    print(f'checked {count} bad {bad}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
