import json, os, re, shutil, sys

PROJ = '/home/claude/gold/project'
OUT = '/home/claude/backyard-chess-site'
ROUTES = {'GHome': '', 'GClubs': 'clubs', 'GCamps': 'camps', 'GAbout': 'our-story', 'GResults': 'results',
          'GFAQ': 'faq', 'GShop': 'shop', 'GLichess': 'kids-zone', 'GFreeLesson': 'free-lesson', 'GRegister': 'register',
          'GRegWinter': 'register/winter', 'GRegCamp': 'register/camp', 'GThanks': 'thank-you'}

bm = json.load(open('/tmp/blobmap.json'))['map']
os.makedirs(f'{OUT}/assets', exist_ok=True)
blob_url = {}
for bid, path in bm.items():
    ext = os.path.splitext(path)[1].lower() or '.bin'
    name = f'{bid[:12]}{ext}'
    shutil.copyfile(path, f'{OUT}/assets/{name}')
    blob_url[bid] = f'/assets/{name}'
shutil.copyfile('/home/claude/site/src/dc-lite.js', f'{OUT}/assets/dc-lite.js')
shutil.copyfile('/home/claude/site/src/carousel.js', f'{OUT}/assets/carousel.js')


def fix_links(s):
    def rep(m):
        page, frag = m.group(1), m.group(2) or ''
        r = ROUTES.get(page)
        if r is None:
            return m.group(0)
        return '/' + r + frag
    s = re.sub(r'\b(G[A-Za-z]+)\.dc\.html(#[\w-]+)?', rep, s)
    s = re.sub(r'/_blob/([0-9a-f]{32})', lambda m: blob_url.get(m.group(1), m.group(0)), s)
    return s


import hashlib
VER = hashlib.sha1(open('/home/claude/site/src/dc-lite.js','rb').read() + open('/home/claude/site/src/carousel.js','rb').read()).hexdigest()[:8]
for g, route in ROUTES.items():
    src = open(f'{PROJ}/{g}.dc.html').read()
    title = re.search(r'<title>(.*?)</title>', src).group(1)
    helmet = src[src.index('<helmet>') + 8:src.index('</helmet>')]
    body = src[src.index('</helmet>') + 9:src.index('</x-dc>')]
    m = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', src, re.S)
    script = m.group(1)
    left = re.findall(r'/_blob/[0-9a-f]{32}', fix_links(src))
    if left:
        sys.exit(f'{g}: unmapped {left[:3]}')
    html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="Backyard Chess Club — chess clubs, camps and coaching for kids in Orlando, FL.">
<link rel="icon" href="/assets/favicon.png">
{fix_links(helmet)}
</head>
<body>
<template id="dc-tpl">{fix_links(body)}</template>
<div id="dc-root"></div>
<script src="/assets/dc-lite.js?v={VER}"></script>
<script src="/assets/carousel.js?v={VER}" defer></script>
<script>
{fix_links(script)}
DCLite.mount(document.getElementById('dc-root'), document.getElementById('dc-tpl'), Component);
if (/^#[A-Za-z][\\w-]*$/.test(location.hash)) setTimeout(() => {{ const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }}, 300);
</script>
</body>
</html>
'''
    d = OUT if route == '' else f'{OUT}/{route}'
    os.makedirs(d, exist_ok=True)
    open(f'{d}/index.html', 'w').write(html)
    print(g, '->', '/' + route, len(html))

json.dump({'cleanUrls': True, 'trailingSlash': False,
           'headers': [{'source': '/assets/(.*)', 'headers': [{'key': 'Cache-Control', 'value': 'public, max-age=86400'}]}]},
          open(f'{OUT}/vercel.json', 'w'), indent=2)

# ---- server catalog for /api/checkout ----
sq = json.load(open('/home/claude/shop/catalog_sq.json'))
cat = {'products': {p['id']: {'id': p['id'], 'name': p['name'], 'variants': p['variants']} for p in sq['products']},
       'session': {'name': 'Backyard Chess Club · Winter 2027', 'price_early': 450, 'price': 500, 'per_missed': 55,
                   'early_until_utc': '2026-12-11T05:00:00Z'},
       'camps': {'june': {'name': 'Backyard Chess Camp · June 2027', 'dates': 'June 7–11, 2027', 'base': 600, 'lunch': 50},
                 'july': {'name': 'Backyard Chess Camp · July 2027', 'dates': 'July 26–30, 2027', 'base': 600, 'lunch': 50}}}
os.makedirs(f'{OUT}/api', exist_ok=True)
json.dump(cat, open(f'{OUT}/api/_catalog.json', 'w'), ensure_ascii=False, indent=1)
print('catalog', len(cat['products']), 'products')
