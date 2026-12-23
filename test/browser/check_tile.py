"""The tile's page in Chromium (Playwright): layout at every size, play, saving, the streak, remembering, copying.

    python test/browser/check_tile.py                 everything (a few minutes)
    python test/browser/check_tile.py --shots DIR     and leave pictures in DIR
    python test/browser/check_tile.py --only layout   one part: layout, order, taps, host, sea, sound

The page's clock is run by hand, so a game takes a moment and any day can be today. Nothing is fetched from outside.
"""
import argparse, functools, http.server, json, pathlib, subprocess, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser()
ap.add_argument('--shots'); ap.add_argument('--only'); ap.add_argument('--size', help='one size for the layout, such as 390x720'); ap.add_argument('--wide', action='store_true', help='the layout with wider letters, as other computers\' fonts are'); ap.add_argument('--break', dest='broken', help='put a fault in the page, to see the layout check catch it: tags, clouds, slip, spill')
args = ap.parse_args()
SHOTS = pathlib.Path(args.shots) if args.shots else None
if SHOTS: SHOTS.mkdir(parents=True, exist_ok=True)

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript'}
    def log_message(self, *a): pass
    def end_headers(self):
        # The policy Robin's tile loader puts on every tile (stricter than Raku's), so a tile that passes here runs there too.
        if self.path.startswith('/tile/'): self.send_header('Content-Security-Policy', "default-src 'self' blob: data:; script-src 'self' blob: data: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' blob: data: 'unsafe-inline'; connect-src 'self' blob: data:; frame-src 'self' blob: data:; worker-src 'self'; form-action 'self'; manifest-src 'none'; object-src 'none'; base-uri 'self'")
        super().end_headers()
BREAKS = {'tags': '#rows{display:grid!important}', 'clouds': '#theatre .cl svg{width:200px!important}', 'slip': '#order{top:45%!important}', 'spill': '.btn{white-space:nowrap;width:60px!important;min-width:0!important;flex:none!important;overflow:hidden}'}
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{server.server_address[1]}'

good = 0; bad = []
def ok(name, passed, detail=''):
    global good
    if passed: good += 1
    else: bad.append(name); print(f'  FAIL {name}  {detail}', flush=True)

def node(code):
    return json.loads(subprocess.run(['node', '--input-type=module', '-e', "import {readFileSync} from 'node:fs';import {loadEngine} from './engine/engine.js';const e=await loadEngine(readFileSync('engine/engine.wasm'));" + code], cwd=ROOT, capture_output=True, text=True, check=True).stdout)

NOON = '2026-12-22T19:00:00Z'       # noon in Denver
def page_for(browser, w, h, errors, when=NOON, calm=False, **more):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce' if calm else 'no-preference', **more)
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(e.message))
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '404' not in m.text else None)
    pg.on('request', lambda r: errors.append('outside: ' + r.url) if not r.url.startswith((BASE, BASE.replace('127.0.0.1', 'localhost'), 'data:', 'blob:')) else None)
    pg.clock.install(time=when)
    return pg

def settle(pg, fr, ms=30000):
    """Run the clock until the game waits for the player (a button to press, or the card)."""
    for _ in range(ms // 250):
        pg.clock.run_for(250)
        if fr.evaluate("()=>!document.querySelector('#card').hidden||[...document.querySelectorAll('#btns .btn')].some(b=>!b.disabled)"): return
    raise RuntimeError('the game never settled')

def do(pg, fr, move):
    if move in ('left', 'right'):
        fr.locator('#rows button.die').nth(1 if move == 'left' else 0).click()
    which = 1 if move == 'stop' else 0
    fr.locator('#btns .btn').nth(which).click()
    settle(pg, fr)

# Everything a player must see is inside the frame, and the words never cover the dice.
MEASURE = """() => {
  const T = document.querySelector('#tile').getBoundingClientRect(), out = [];
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const all = (s) => [...document.querySelectorAll(s)].filter(seen);
  const name = (e) => (e.id || e.className) + ' "' + e.textContent.trim().slice(0, 30) + '"';
  for (const e of all('.die, #news, #say, .btn, #top button, #order, #card, #card h2, #card p, #map, #score')) {
    const r = e.getBoundingClientRect();
    if (e.closest('#rules')) continue;
    if (r.left < T.left - 3 || r.right > T.right + 3 || r.top < T.top - 6 || r.bottom > T.bottom + 1) out.push('outside: ' + name(e));
  }
  const over = (a, b, by = 1) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > by && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > by; };
  const words = all('#news, #say, #btns .btn');
  for (const d of all('.die')) for (const w of words) if (over(d, w)) out.push('covers a die: ' + name(w));
  for (const o of all('#order')) { for (const d of [...all('.die'), ...all('#top button'), ...words]) if (over(o, d)) out.push('the order covers ' + name(d)); }
  for (const e of all('.btn, #order, #say, #news')) if (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3) out.push('spills: ' + name(e));
  for (const t of all('#map text')) { const m = document.querySelector('#map').getBoundingClientRect(), r = t.getBoundingClientRect(); if (r.left < m.left - 1 || r.right > m.right + 1 || r.top < m.top - 1 || r.bottom > m.bottom + 1) out.push('off the map: ' + t.textContent); }
  // Nothing drawn on top of the words or buttons (what the page itself puts there must be what is under its middle).
  if (all('#rules').length === 0) for (const e of all('#news, #say, .btn, #top button, #order, #card h2, #card p, #score')) {
    if (!e.textContent.trim()) continue;
    const r = e.getBoundingClientRect();
    for (const [x, y] of [[0.5, 0.5], [0.06, 0.5], [0.94, 0.5]]) { const t = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); if (t && !e.contains(t) && !t.contains(e)) { out.push('covered by ' + name(t) + ': ' + name(e)); break; } }
  }
  for (const e of all('.hang svg')) { const r = e.getBoundingClientRect(); if (r.bottom > T.top + T.height * 0.345) out.push('hangs below the horizon'); for (const d of all('.die')) if (over(e, d)) out.push('a cloud over the dice'); }
  const card = all('#card')[0];
  if (card && all('.die, .tag').length) out.push('dice or tags under the card');
  if (card) { const kids = [...card.children].filter(seen); for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (over(kids[i], kids[j], 2)) out.push('on the card, over each other: ' + name(kids[i]) + ' / ' + name(kids[j]));
    const c = card.getBoundingClientRect(); for (const k of card.querySelectorAll('h2, p, .btn, svg')) if (seen(k) && k.getBoundingClientRect().bottom > c.bottom + 1) out.push('off the card: ' + name(k)); }
  return out;
}"""

def layout(browser):
    # Free games that stretch the page: four rows of dice, four cargos, the longest order.
    seeds = node("""const want={};const at=(k,s)=>{want[k]??=s};
      for(let s=1;s<200000&&Object.keys(want).length<5;s++){e.startFree(s);while(e.state().phase==='hunt')e.move('roll');let t=e.state();const c=t.crewRoll,o=t.order;
        if(o==='rough')continue; const p=[];while(e.state().phase==='cargo'){e.move('both');p.push('both');}t=e.state();const sunk=t.ending==='sunk';
        if(c===3&&!sunk&&o==='odd')at('hunt of three, odd',s);if(c===1&&!sunk&&t.rolls===4&&o==='row')at('four cargos, row',s);if(c===1&&sunk&&t.rolls===4)at('four cargos, sunk',s);if(c===2&&o==='gap'&&!sunk)at('two and two, gap',s);if(c===2&&sunk&&t.rolls===4)at('two and two, sunk',s);}
      console.log(JSON.stringify(want))""")
    ok('found a seed for each kind of game', len(seeds) == 5, seeds)
    sizes = [(980, 720), (480, 680), (390, 720), (360, 640), (412, 860), (1400, 900), (600, 560), (520, 325), (480, 270), (420, 262), (340, 212), (300, 250), (850, 390), (768, 1024)]
    if args.size: sizes = [tuple(map(int, args.size.split('x')))]
    for w, h in sizes:
        errors = []; found = []
        for kind, seed in seeds.items():
            pg = page_for(browser, w, h, errors, calm=True)
            pg.goto(f'{BASE}/tile/index.html?water=2d&seed={seed}')
            pg.wait_for_selector('#btns .btn')
            pg.click('#freeBtn')
            if args.wide: pg.add_style_tag(content='#tile, #tile *{letter-spacing:.045em}')     # as wide as Palatino on Windows, and a little over
            if args.broken: pg.add_style_tag(content=BREAKS[args.broken])
            pg.clock.run_for(200)
            step = 0
            while True:
                found += [f'{kind}, step {step}: {x}' for x in pg.evaluate(MEASURE)]
                if SHOTS and (kind in ('four cargos, row', 'hunt of three, odd')): pg.screenshot(path=str(SHOTS / f"{w}x{h}-{kind.split(',')[0].replace(' ', '-')}-{step}.png"))
                if step and (pg.is_visible('#order') or pg.is_visible('#oBtn') == (pg.is_visible('#card') and h <= 520)): found.append(f'{kind}, step {step}: the order should be behind its button')
                if pg.is_visible('#card'): break
                if step:                                        # the slip opened again in the middle of a game
                    pg.click('#oBtn'); pg.clock.run_for(100); found += [f'{kind}, step {step}, order open: {x}' for x in pg.evaluate(MEASURE)]
                    if not pg.is_visible('#order'): found.append('Order did not open the slip')
                    pg.click('#oBtn'); pg.clock.run_for(100)
                do(pg, pg, 'both')
                step += 1
            pg.click('text=See the dice'); pg.clock.run_for(100)
            found += [f'{kind}, looking back: {x}' for x in pg.evaluate(MEASURE)]
            pg.click('text=Back to the result')
            pg.click('#rBtn')
            box = pg.eval_on_selector('#rules', "e=>{const r=e.getBoundingClientRect(),c=document.querySelector('#rClose').getBoundingClientRect();return [r.left>=0,r.right<=innerWidth,r.bottom<=innerHeight+1,c.height>0]}")
            if not all(box): found.append(f'rules {box}')
            pg.context.close()
        ok(f'{w} x {h}: nothing outside, covered or spilling', not found, '; '.join(dict.fromkeys(found))[:900])
        ok(f'{w} x {h}: no errors', not errors, errors[:3])
        print(f'  {w} x {h}', flush=True)

def order(browser):
    errors = []
    pg = page_for(browser, 390, 720, errors); pg.goto(f'{BASE}/tile/index.html?water=2d&seed=7'); pg.wait_for_selector('#btns .btn'); pg.click('#freeBtn'); pg.clock.run_for(200)
    up = lambda: (pg.is_visible('#order'), pg.is_visible('#oBtn'), pg.get_attribute('#oBtn', 'aria-expanded'))
    ok('a game begins: the slip, and no button', up()[:2] == (True, False), up())
    pg.click('#order'); ok('a tap on it then does nothing', up()[:2] == (True, False))
    pg.click('#btns .btn'); pg.wait_for_timeout(700); ok('the first roll folds it into the button', up() == (False, True, 'false'), up()); settle(pg, pg)
    pg.click('#oBtn'); pg.wait_for_timeout(450); ok('Order opens it, and stays, lit', up() == (True, True, 'true'), up())
    pg.click('#oBtn'); pg.wait_for_timeout(600); ok('Order folds it', up() == (False, True, 'false'), up())
    pg.click('#oBtn'); pg.wait_for_timeout(450); pg.click('#order'); pg.wait_for_timeout(600); ok('a tap on the slip folds it too', up() == (False, True, 'false'), up())
    pg.click('#oBtn'); pg.click('#oBtn'); pg.click('#oBtn'); pg.wait_for_timeout(700); ok('pressed quickly, three times: open', up() == (True, True, 'true'), up())
    pg.click('#dailyBtn'); pg.clock.run_for(200); ok('another game not begun: the slip, no button', up()[:2] == (True, False), up())
    pg.click('#freeBtn'); pg.clock.run_for(200); ok('back to the one in play: folded', up() == (False, True, 'false'), up())
    ok('no errors with the order', not errors, errors[:3]); pg.context.close()

TILT = """() => { const of = (s) => { const m = new DOMMatrix(getComputedStyle(document.querySelector(s)).transform); return s[1] === 'w' ? m.e : Math.atan2(m.b, m.a) * 180 / Math.PI; };
  return { boat: of('#rock'), moon: of('#moon'), front: of('#wFront'), back: of('#wBack') }; }"""
MIDDLE = """(s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }"""
BOAT = """() => { const r = [...document.querySelectorAll('#rock svg>.cut')].pop().getBoundingClientRect(); return [r.left + r.width * .5, r.top + r.height * .5]; }"""

def taps(browser):
    """The moon, the clouds, the boat and the birds answer a tap, settle again, and leave the game alone."""
    seed = node("for(let s=1;;s++){e.startFree(s);e.move('roll');const t=e.state();if(t.phase==='cargo'){console.log(s);break;}}")
    for w, h in ((390, 720), (760, 560), (480, 270), (300, 250)):
        errors = []; size = f'{w}x{h}'
        pg = page_for(browser, w, h, errors); pg.goto(f'{BASE}/tile/index.html?water=2d&seed={seed}'); pg.wait_for_selector('#btns .btn')
        pg.click('#freeBtn'); pg.clock.run_for(400); pg.click('#btns .btn'); settle(pg, pg); pg.clock.run_for(3000)
        before = pg.evaluate("document.querySelector('#rows').innerHTML + document.querySelector('#btns').innerHTML")
        def swing(where, what, ms=1600, taps=1):
            most = 0
            for _ in range(taps): pg.mouse.click(*where); pg.clock.run_for(100)
            for _ in range(ms // 100): pg.clock.run_for(100); most = max(most, abs(pg.evaluate(TILT)[what]))
            return round(most, 1)
        moon = pg.evaluate(MIDDLE, '#moon svg'); boat = pg.evaluate(BOAT)
        a = swing(moon, 'moon'); b = swing(moon, 'moon', taps=6); pg.clock.run_for(6000); c = swing((w - 3, h * .33), 'moon')
        ok(f'{size}: the moon swings, more with more taps but never wild, and settles', 6 < a < 14 and a < b < 18 and c < 1.5, (a, b, c))
        a = swing(boat, 'boat'); pg.clock.run_for(6000); c = swing((w - 3, h * .33), 'boat'); ok(f'{size}: the boat rocks and settles', 3.5 < a < 9 and c < 2.2, (a, c))
        x = pg.evaluate(TILT); pg.clock.run_for(300); y = pg.evaluate(TILT); pg.mouse.click(*boat); pg.clock.run_for(300); z = pg.evaluate(TILT)
        d = lambda p, q, m: (q - p + m / 2) % m - m / 2
        ok(f'{size}: the waves slosh, each its own way', d(y['front'], z['front'], 120) > d(x['front'], y['front'], 120) + 6 and d(y['back'], z['back'], 90) < d(x['back'], y['back'], 90) - 4, (x, y, z))
        moving = "(ids) => ids.map(i => document.getElementById(i).getAnimations().length)"
        pg.mouse.click(*pg.evaluate(MIDDLE, '#crewG')); one = pg.evaluate(moving, ['gullA', 'gullB', 'wing']); pg.mouse.click(*pg.evaluate(MIDDLE, '#capG')); two = pg.evaluate(moving, ['wing'])
        ok(f'{size}: the crew hops, the captain salutes', one == [1, 1, 0] and two == [1], (one, two))
        ok(f'{size}: the game is where it was', pg.evaluate("document.querySelector('#rows').innerHTML + document.querySelector('#btns').innerHTML") == before)
        ok(f'{size}: no errors with the taps', not errors, errors[:3]); pg.context.close()
    errors = []; pg = page_for(browser, 390, 720, errors, calm=True); pg.goto(f'{BASE}/tile/index.html?water=2d&seed={seed}'); pg.wait_for_selector('#btns .btn')
    pg.mouse.click(*pg.evaluate(BOAT)); pg.mouse.click(*pg.evaluate(MIDDLE, '#moon svg')); pg.clock.run_for(300); s = pg.evaluate(TILT)
    ok('reduced motion: nothing moves for a tap', abs(s['boat']) < .01 and abs(s['moon']) < .01, s); pg.context.close()

def host(browser):
    errors = []
    def open_host(ctx_page, query='', wait=True):
        # (the simple sea: the check plays many games, and WebGL is slow without a graphics card)
        ctx_page.goto(f"{BASE}/test/browser/host.html{query or '?'}&tile=water%3D2d")
        for _ in range(80):
            fr = next((x for x in ctx_page.frames if '/tile/index.html' in x.url), None)
            if fr and fr.query_selector('#btns .btn'): break
            ctx_page.clock.run_for(50); ctx_page.wait_for_timeout(50)
        ctx_page.clock.run_for(300)
        return fr
    text = lambda fr, s: fr.evaluate(f"document.querySelector('{s}').textContent")
    def play(pg, fr, moves):
        for m in moves: do(pg, fr, m)
    days20 = ','.join(f'2026-12-{d:02d}' for d in range(2, 22))
    # A real day, played to a known end: 2026-12-23.
    plan = node("""const d='2026-12-23';e.startDaily(d);const m=[];while(e.state().phase==='hunt'){e.move('roll');m.push('roll');}e.move('left');m.push('left');if(e.state().phase==='cargo'){e.move('stop');m.push('stop');}console.log(JSON.stringify({moves:m,result:e.result(),line:e.line()}))""")
    when = '2026-12-23T19:00:00Z'
    pg = page_for(browser, 1000, 720, errors, when=when)
    fr = open_host(pg, f'?days={days20}')
    ok('the daily is today\'s, in Denver', text(fr, '#dailyBtn') == 'Daily, December 23', text(fr, '#dailyBtn'))
    ok('the order is up before the first roll', len(text(fr, '#orderLine')) > 10)
    # half a game, then a reload
    play(pg, fr, plan['moves'][:-2])
    before = fr.evaluate("[...document.querySelectorAll('.slot')].map(s=>s.querySelector('.die')?.querySelectorAll('circle').length||0).join('')")
    if len(plan['moves']) > 2 and plan['moves'][0] == 'roll' and before:
        pg.reload(); pg.clock.run_for(300); fr = open_host(pg, f'?days={days20}')
        after = fr.evaluate("[...document.querySelectorAll('.slot')].map(s=>s.querySelector('.die')?.querySelectorAll('circle').length||0).join('')")
        ok('a reload carries on from the same dice', before == after, f'{before} / {after}')
    play(pg, fr, plan['moves'][-2:])
    ok('the card is up', fr.is_visible('#card'))
    ok('the score is the engine\'s', text(fr, '#score') == str(plan['result']['score']), text(fr, '#score'))
    ok('the order is under the score\'s heading', text(fr, '#cO') == text(fr, '#orderLine'))
    ok('before saving: the streak so far', text(fr, '#cP') == '17-day streak so far. Save this game to keep it going.', text(fr, '#cP'))
    fr.click('#save'); pg.wait_for_selector('#ask[open]')
    ok('while the host asks', text(fr, '#save') == 'Asking…', text(fr, '#save'))
    ok('the host checked it with the engine', plan['line'] in pg.inner_text('#askCheck'), pg.inner_text('#askCheck'))
    pg.click('#ask button[value=no]'); pg.clock.run_for(100); pg.wait_for_timeout(100)
    ok('declined: said so, and Save is back', text(fr, '#told') == 'Not saved.' and text(fr, '#save') == 'Save this game', text(fr, '#told'))
    fr.click('#save'); pg.wait_for_selector('#ask[open]'); pg.click('#ask button[value=yes]')
    pg.wait_for_timeout(100); pg.clock.run_for(600); pg.wait_for_timeout(200)
    saved = pg.evaluate('window.saved')
    ok('one record saved', len(saved) == 1)
    rec = {k: v for k, v in saved[0]['record'].items() if k not in ('$type', 'game', 'createdAt')} if saved else None
    ok('the record is the engine\'s result', rec == plan['result'], rec)
    ok('said where it went', text(fr, '#told') == 'Saved to @alice.example.', text(fr, '#told'))
    ok('after saving: the streak and the longest', text(fr, '#cP') == '18-day streak. Your longest is 20.', text(fr, '#cP'))
    streak_line = text(fr, '#cP')
    fr.click('#save'); pg.wait_for_timeout(100)
    ok('See it saved opens the record', pg.evaluate('window.opened') == (saved[0]['uri'] if saved else ''))
    pg.reload(); fr = open_host(pg, f'?days={days20}'); pg.clock.run_for(300); pg.wait_for_timeout(100)
    ok('after a reload: the finished card, saved', fr.is_visible('#card') and text(fr, '#save') == 'Saved', text(fr, '#save') if fr.query_selector('#save') else 'no button')
    ok('after a reload: the same streak', text(fr, '#cP') == streak_line, text(fr, '#cP'))
    # free play beside it
    fr.click('#foot >> text=Free play'); pg.clock.run_for(300)
    settle(pg, fr); ok('free play starts a game of its own', fr.is_visible('#btns') and not fr.is_visible('#card'))
    while not fr.is_visible('#card'): do(pg, fr, 'both')
    ok('a free game offers no saving and no streak', fr.query_selector('#save') is None and text(fr, '#cP') == '')
    seen = fr.evaluate("document.querySelector('#score').textContent + document.querySelector('#map').innerHTML")
    pg.reload(); fr = open_host(pg, f'?days={days20}'); pg.clock.run_for(300)
    ok('a reload comes back to the free game', fr.get_attribute('#freeBtn', 'aria-pressed') == 'true' and fr.evaluate("document.querySelector('#score').textContent + document.querySelector('#map').innerHTML") == seen)
    fr.click('text=Play again'); settle(pg, fr); ok('Play again: a new free game', not fr.is_visible('#card'))
    fr.click('#dailyBtn'); pg.clock.run_for(300); ok('back to the finished daily', fr.is_visible('#card') and text(fr, '#save') == 'Saved')
    # the next day
    pg.clock.run_for(1000); pg.clock.set_system_time('2026-12-24T19:00:00Z')
    pg.reload(); fr = open_host(pg, f'?days={days20}'); ok('the next day: a new daily', 'cargo' not in text(fr, '#news') and not fr.is_visible('#card'))
    pg.context.close()
    # a daily finished before midnight, saved after it
    pg = page_for(browser, 1000, 720, errors, when='2026-12-24T06:50:00Z')       # 11:50 at night on the 23rd in Denver
    fr = open_host(pg); play(pg, fr, plan['moves'])
    pg.clock.run_for(1000); pg.clock.set_system_time('2026-12-24T07:10:00Z')
    fr.click('#foot >> text=Free play'); pg.clock.run_for(300); fr.click('#dailyBtn'); pg.clock.run_for(300)
    ok('past midnight, the unsaved daily is still there to save', fr.is_visible('#card') and text(fr, '#save') == 'Save this game')
    fr.click('#save'); pg.wait_for_selector('#ask[open]')
    ok('and it is the 23rd\'s', '"day": "2026-12-23"' in pg.inner_text('#askRecord')); pg.context.close()
    # copying, from a frame on another site (as in Raku) with no clipboard permission given to it
    pg = page_for(browser, 1000, 720, errors, when=when); fr = open_host(pg, f'?cross=1&days={days20}'); play(pg, fr, plan['moves'])
    pg.evaluate("window.got=null;addEventListener('paste',e=>{window.got=e.clipboardData.getData('text/plain')})")
    def copied():
        fr.click('#copy'); pg.wait_for_timeout(250); said = text(fr, '#copy')
        pg.evaluate("()=>{let t=document.querySelector('#pasteHere');if(!t){t=document.createElement('textarea');t.id='pasteHere';document.body.append(t)}t.value='';t.focus()}")
        pg.keyboard.press('Control+V'); pg.wait_for_timeout(100)
        return said, pg.evaluate("document.querySelector('#pasteHere').value")
    end = 'The cargo sank' if plan['result']['ending'] == 'sunk' else f"Home with {plan['result']['score']}"
    want = f"{'\u26c8\ufe0f' if plan['result']['ending'] == 'sunk' else '\u26f5'} Ship, Captain, and Crew #2\n{end}, after one gamble."
    got = copied(); ok('copied from another site\'s frame', got == ('Copied', want), got)
    fr.click('#save'); pg.wait_for_selector('#ask[open]'); pg.click('#ask button[value=yes]'); pg.wait_for_timeout(100); pg.clock.run_for(600); pg.wait_for_timeout(200)
    pg.clock.run_for(2500); got = copied(); ok('once saved, the streak is in it', got[1] == want + '\n18-day streak.', got)
    pg.context.close()
    # other hosts
    for query, name, want in (('?save=0', 'a host that can\'t save this game', None), ('?who=none', 'signed out', 'Save this game')):
        pg = page_for(browser, 1000, 720, errors, when=when); fr = open_host(pg, query); play(pg, fr, plan['moves'])
        b = fr.query_selector('#save'); ok(f'{name}: the right button', (b.inner_text() if b else None) == want); ok(f'{name}: no streak line', text(fr, '#cP') == '', text(fr, '#cP')); pg.context.close()
    pg = page_for(browser, 1000, 720, errors, when=when); fr = open_host(pg, '?days=2026-01-05'); play(pg, fr, plan['moves'])
    ok('a streak of 0: start one', text(fr, '#cP') == 'Save this game to start a streak.', text(fr, '#cP')); pg.context.close()
    pg = page_for(browser, 1000, 720, errors, when=when); fr = open_host(pg, '?keep=0'); play(pg, fr, plan['moves']); ok('a host that knows nothing of remembering: the game plays', fr.is_visible('#card')); pg.context.close()
    # what a host hands in is not trusted
    for bad_data in ('{"v":1,"mode":"daily","daily":{"day":"2026-12-23","moves":["stop"],"saved":true},"free":null}', '{"v":1,"mode":"free","daily":null,"free":{"seed":-4,"moves":[]}}', '{"v":2}', '[1,2]', '{"v":1,"mode":"free","daily":{"day":"2026-12-22","moves":["roll"],"saved":false},"free":{"seed":5,"moves":["roll","roll","roll","roll","roll"]}}'):
        pg = page_for(browser, 1000, 720, errors, when=when)
        pg.add_init_script(f"if(!localStorage.getItem('k')){{localStorage.setItem('k','1');localStorage.setItem('kept:did:plc:aliceexamplealiceexample',JSON.stringify({{day:'2026-12-23',data:{bad_data}}}))}}")
        fr = open_host(pg); ok(f'kept nonsense starts a new game: {bad_data[:40]}', text(fr, '#btns .btn') == 'Roll' and fr.evaluate("document.querySelectorAll('.die').length") == 0); pg.context.close()
    ok('no errors with a host', not errors, errors[:4])

def sea(browser):
    errors = []
    pg = page_for(browser, 980, 720, errors)
    pg.goto(f'{BASE}/tile/index.html'); pg.wait_for_selector('#btns .btn'); pg.clock.run_for(500)
    ok('the WebGL sea starts', pg.is_visible('#gl') and not pg.is_visible('#c2'))
    if SHOTS: pg.screenshot(path=str(SHOTS / 'sea-gl.png'))
    pg.evaluate("document.querySelector('#gl').getContext('webgl').getExtension('WEBGL_lose_context').loseContext()"); pg.wait_for_timeout(200); pg.clock.run_for(200)
    ok('WebGL drops out: the simple sea takes over', pg.is_visible('#c2') and not pg.is_visible('#gl'))
    pg.click('#btns .btn'); settle(pg, pg); ok('and the game goes on', pg.evaluate("document.querySelectorAll('.die').length") == 5)
    pg.context.close()
    pg = page_for(browser, 980, 720, errors, calm=True); pg.goto(f'{BASE}/tile/index.html?water=2d'); pg.wait_for_selector('#btns .btn'); pg.clock.run_for(300)
    a = pg.evaluate("document.querySelector('#c2').toDataURL()"); pg.clock.run_for(3000); ok('reduced motion: the sea is still', a == pg.evaluate("document.querySelector('#c2').toDataURL()"))
    pg.click('#btns .btn'); pg.clock.run_for(100); ok('reduced motion: the dice are simply there', pg.evaluate("document.querySelectorAll('.die.fall').length") == 0); pg.context.close()
    ok('no errors in the sea', not errors, errors[:4])

def sound(browser):
    errors = []
    # Writes down each sound as the game asks for it, and still plays it.
    real = (ROOT / 'tile' / 'sound.js').read_text('utf-8')
    spy = real.replace('export function createSoundEngine', 'function realEngine') + '''
window.heard = []; window.contexts = 0;
const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(...a) { super(...a); window.contexts++; window.audio = this; } };
export function createSoundEngine(s) { const e = realEngine(s), play = e.play, sea = e.sea; let off = false; const mute = e.mute;
  e.mute = (on) => { off = on; mute(on); };
  e.play = (n, t) => { if (!off) window.heard.push(n); play(n, t); }; e.sea = (v) => { window.heard.push(v === null ? 'sea off' : 'sea ' + v.toFixed(3)); sea(v); }; return e; }'''
    def begin(calm=False, when='2026-12-23T19:00:00Z', query=''):
        pg = page_for(browser, 980, 720, errors, when=when, calm=calm)
        pg.route('**/sound.js', lambda r: r.fulfill(body=spy, content_type='text/javascript'))
        pg.goto(f'{BASE}/tile/index.html?water=2d{query}'); pg.wait_for_selector('#btns .btn'); pg.clock.run_for(200); return pg
    heard = lambda pg: pg.evaluate('window.heard.splice(0)')
    pg = begin(); ok('nothing sounds before the first tap', pg.evaluate('window.contexts') == 0)
    ok('the sea is calm at the start', heard(pg)[-1] == 'sea 0.000')
    # a game that sinks on its first gamble after a one-roll hunt, and one that comes home high
    pick = node("""const f={};for(let s=1;s<90000&&!(f.sunk&&f.high);s++){e.startFree(s);e.move('roll');if(e.state().phase!=='cargo'||e.state().order==='rough')continue;const w=e.state().worth;
      if(w>=11&&!f.high)f.high=s; e.move('both');if(e.state().ending==='sunk'&&!f.sunk)f.sunk=s;}console.log(JSON.stringify(f))""")
    pg.context.close(); pg = begin(query=f"&seed={pick['sunk']}"); pg.click('#freeBtn'); pg.clock.run_for(200); heard(pg)
    pg.click('#btns .btn'); settle(pg, pg); h = heard(pg)
    ok('the hunt: a rattle, five landings, then the ship, the captain and the crew', [x for x in h if not x.startswith('sea')] == ['rattle'] + ['land'] * 5 + ['ship', 'captain', 'crew', 'crate', 'crate'], h)
    ok('one audio context, running', pg.evaluate("[window.contexts, window.audio.state]") == [1, 'running'])
    pg.locator('#rows button.die').nth(0).click(); pg.locator('#rows button.die').nth(0).click(); ok('a knock for holding and letting go', heard(pg) == ['hold', 'hold'])
    do(pg, pg, 'both'); h = heard(pg)
    ok('snake eyes: two splashes, the dice, thunder, the crates, the sinking', h == ['sea 0.275', 'splash', 'splash', 'rattle', 'land', 'land', 'sea 1.000', 'thunder', 'crate', 'crate', 'sunk', 'splash', 'splash', 'sea off'], h)
    pg.context.close(); pg = begin(query=f"&seed={pick['high']}"); pg.click('#freeBtn'); pg.clock.run_for(200); pg.click('#btns .btn'); settle(pg, pg); heard(pg); do(pg, pg, 'stop')
    ok('home with 11 or more: the brighter chord, then the sea falls quiet', [x for x in heard(pg) if x in ('home', 'homeHigh', 'sea off')] == ['homeHigh', 'sea off'])
    pg.click('#muteBtn'); heard(pg); ok('muted: says so', pg.get_attribute('#muteBtn', 'aria-pressed') == 'true' and 'off' in pg.get_attribute('#muteBtn', 'aria-label'))
    pg.click('text=Play again'); settle(pg, pg); pg.click('#btns .btn'); settle(pg, pg); ok('muted: no sound at all', [x for x in heard(pg) if not x.startswith('sea')] == [])
    pg.click('#muteBtn'); ok('and back on', heard(pg) == ['click']); pg.context.close()
    pg = begin(calm=True, query=f"&seed={pick['sunk']}"); pg.click('#freeBtn'); pg.clock.run_for(200); heard(pg); pg.click('#btns .btn'); settle(pg, pg)
    ok('reduced motion: the dice land once, together, and the rest still sounds', [x for x in heard(pg) if not x.startswith('sea')] == ['land', 'ship', 'captain', 'crew', 'crate', 'crate']); pg.context.close()
    # the tuning page
    pg = page_for(browser, 1100, 800, errors); pg.goto(f'{BASE}/tools/sound-tuning.html'); pg.wait_for_selector('.play')
    same = pg.evaluate("window.settingsText()"); mine = real[real.index('export const SOUND_SETTINGS'):]; mine = mine[:mine.index('\n};') + 3]
    ok('Copy settings, unchanged, gives back the game\'s own', json.dumps(node(f"console.log(JSON.stringify((0,eval)('('+{json.dumps(same)}.replace('export const SOUND_SETTINGS = ','').replace(/;$/,'')+')')))")) == json.dumps(node("const {{SOUND_SETTINGS:s}}=await import('./tile/sound.js');console.log(JSON.stringify(s))".replace('{{', '{').replace('}}', '}'))))
    pg.locator('section', has_text='A die lands').get_by_role('button', name='Louder').click(); ok('Louder changes it, and says so', 'gain: 0.325' in pg.evaluate("window.settingsText()") and pg.locator('section.changed').count() == 1)
    pg.click('#reset'); ok('and back', pg.evaluate("window.settingsText()") == same and pg.locator('section.changed').count() == 0)
    if SHOTS: pg.screenshot(path=str(SHOTS / 'tuning.png'))
    pg.click('#game'); pg.clock.run_for(40000); pg.context.close()
    ok('no errors in the sounds', not errors, errors[:4])

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    for part in (layout, order, taps, host, sea, sound):
        if args.only in (None, part.__name__): print(part.__name__, flush=True); part(browser)
    browser.close()
print(f'{good} passed, {len(bad)} failed')
sys.exit(1 if bad else 0)
