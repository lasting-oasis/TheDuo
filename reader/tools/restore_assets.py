"""Fetch and verify the published edition's audio and fonts in a GitHub checkout."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import quote
ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'assets.json').read_text())
for name, expected in manifest['sha256'].items():
    path=ROOT/'dist'/name
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==expected:
        continue
    with urlopen(manifest['origin']+'/'+quote(name),timeout=90) as response:
        data=response.read()
    if hashlib.sha256(data).hexdigest()!=expected:
        raise RuntimeError('Release asset does not match: '+name)
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(data)
    print('Restored', name)
