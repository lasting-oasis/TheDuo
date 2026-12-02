"""Prepare the narration manuscript from a checkout of the canonical book."""
import argparse
import json
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('book', type=Path, help='Checkout containing the book README and chapters')
source = parser.parse_args().book
chapters = []
for title, rel in re.findall(r'^\d+\. \[([^\]]+)\]\(([^)]+)\)', (source/'README.md').read_text(), re.M):
    if not rel.startswith(('charlotte/', 'chapters/')):
        continue
    section = 'Charlotte' if rel.startswith('charlotte/') else 'The station years'
    parts = re.split(r'\n\s*\n', (source/rel).read_text().strip())[1:]
    blocks = []
    for part in parts:
        if part.startswith(('[Next', '[Previous', '[Back')) or part == '---':
            continue
        kind = 'heading' if part.startswith('### ') else 'note' if re.fullmatch(r'\*[^*].*\*',part,re.S) and 'fiction' in part.lower() else 'p'
        blocks.append({'kind':kind, 'md':part.removeprefix('### ')})
    chapters.append({'id':re.sub(r'^\d+-', '', Path(rel).stem),'title':title,'section':section,
                     'ordinal':1+sum(c['section']==section for c in chapters),'path':rel,'blocks':blocks})
if not chapters or len({c['id'] for c in chapters}) != len(chapters):
    raise ValueError('An edition needs unique chapter identifiers.')
(root/'manuscript.json').write_text(json.dumps(chapters,ensure_ascii=False))
