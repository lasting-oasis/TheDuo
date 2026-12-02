import hashlib, json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
dist=root/'dist'
files=sorted([*dist.glob('audio/*.mp3'),*dist.glob('fonts/*.woff2')])
(root/'assets.json').write_text(json.dumps({'origin':'https://the-duo-book.blue-ocean-4946.chatgpt.site','sha256':{f.relative_to(dist).as_posix():hashlib.sha256(f.read_bytes()).hexdigest() for f in files}},indent=2)+'\n')
