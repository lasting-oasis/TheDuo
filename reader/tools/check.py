"""Validate the reader edition, including decoding every narration."""
import json
from pathlib import Path
import subprocess
from html.parser import HTMLParser

class Page(HTMLParser):
    ids = []
    def handle_starttag(self,tag,attrs):
        ids = dict(attrs)
        if 'id' in ids: self.ids.append(ids['id'])

root = Path(__file__).resolve().parents[1]
dist = root/'dist'
chapters = json.loads((dist/'book.json').read_text())
source = json.loads((root/'manuscript.json').read_text())
assert len(chapters) == len(source) > 0
durations = []
for chapter, original in zip(chapters,source,strict=True):
    sound = chapter['audio']
    assert {k:v for k,v in chapter.items() if k!='audio'} == original
    assert len(sound['cues']) == len(chapter['blocks'])
    assert all(0<=a<b<sound['duration'] for a,b in zip(sound['cues'],sound['cues'][1:]))
    path = dist/sound['src']
    duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(path)]))
    assert abs(duration - sound['duration']) < .20, (path,duration,sound['duration'])
    subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(path),'-f','null','-'],check=True)
    durations.append(duration)
    print('PASS',chapter['title'],len(chapter['blocks']),'timed passages,',round(duration),'seconds')
page=Page();page.feed((dist/'index.html').read_text())
assert len(page.ids) == len(set(page.ids))
print('Total:',len(chapters),'chapters,',round(sum(durations)),'seconds. Page IDs are unique.')
