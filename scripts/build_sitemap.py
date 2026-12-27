#!/usr/bin/env python3
import json,re
from pathlib import Path
from build_candidate_seo import profiles
ROOT=Path(__file__).resolve().parents[1]
BASE='https://www.rhodeislandelectionsproject.org'
run=json.loads((ROOT/'data/whos_running_2026.json').read_text())
res=json.loads((ROOT/'data/primary_results_2026.json').read_text())
urls=['/cranston-sponsorship.html','/','/general-results.html','/cranston-map.html','/primary-results.html','/running.html','/ballot.html','/finance.html','/house-15-finance-model.html','/house-15-election-test.html','/endorsements.html','/lookup.html','/map.html','/methodology.html','/about.html','/support.html']
for chamber in ('house','senate'):
    for district in run.get('chambers',{}).get(chamber,{}):
        urls.append(f'/races/{chamber}-{district}.html')
def party_slug(p):
    p=str(p or '').lower()
    if p.startswith('dem'): return 'democratic'
    if p.startswith('rep'): return 'republican'
    return re.sub(r'[^a-z]+','-',p).strip('-') or 'primary'
for race in res.get('races',[]):
    if race.get('contested') is False: continue
    urls.append(f"/races/{str(race.get('chamber','')).lower()}-{int(race.get('district'))}-{party_slug(race.get('party'))}.html")
urls.append('/candidate-profiles.html')
urls.extend('/' + p['path'] for p in profiles())
municipal_finance=json.loads((ROOT/'data/municipal_campaign_finance_2026.json').read_text())
central_falls_finance={p['slug']:p['finance_url'] for p in municipal_finance['profiles'] if p['municipality']=='Central Falls'}
for page in sorted((ROOT/'finance-candidates').glob('*.html')):
    if page.stem in central_falls_finance:
        urls.append(central_falls_finance[page.stem])
        continue
    head = page.read_text(encoding='utf-8').split('</head>', 1)[0]
    if re.search(r'<meta\b[^>]*http-equiv\s*=\s*["\']refresh["\']', head, re.I):
        continue
    if re.search(r'<meta\b[^>]*content\s*=\s*["\'][^"\']*\bnoindex\b', head, re.I):
        continue
    urls.append('/' + page.relative_to(ROOT).as_posix())
urls.extend(['/central-falls.html', '/central-falls-map.html', '/woonsocket.html', '/woonsocket-mayor.html', '/woonsocket-mayor-map.html'])
seen=[]
for u in urls:
    if u not in seen: seen.append(u)
lines=['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for u in seen:
    lines += ['  <url>',f'    <loc>{BASE}{u}</loc>','  </url>']
lines.append('</urlset>')
(ROOT/'sitemap.xml').write_text('\n'.join(lines)+'\n')
print(f'wrote {len(seen)} sitemap URLs')

