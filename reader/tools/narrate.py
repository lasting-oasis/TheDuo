"""Render the synthetic narrator offline. Chapter text and timings stay together."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import wave

import numpy as np
import onnxruntime as ort
ort.disable_telemetry_events()
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parents[1]
RATE = 24000
VOICE = "af_heart"
SPEED = 0.98

def spoken(text):
    text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', text).replace("*", "").replace('`', '')
    return text.replace('✅', 'check mark').replace('→', ', then ').replace('J&D', 'J and D')

def render(chapter):
    base = ROOT / 'dist' / 'audio'
    fingerprint = hashlib.sha256(json.dumps([chapter, VOICE, SPEED, 1], sort_keys=True).encode()).hexdigest()[:10]
    name = chapter['id'] + '-' + fingerprint
    metadata = base / (name + '.json')
    target = base / (name + '.mp3')
    if metadata.exists() and target.exists():
        return chapter['id'], json.loads(metadata.read_text())
    session_options = ort.SessionOptions()
    session_options.intra_op_num_threads = 2
    session_options.inter_op_num_threads = 1
    session_options.add_session_config_entry('session.intra_op.allow_spinning','0')
    session = ort.InferenceSession(os.environ['DUO_MODEL'], sess_options=session_options, providers=['CPUExecutionProvider'])
    engine = Kokoro.from_session(session, os.environ['DUO_VOICES'])
    cues, samples = [], 0
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'chapter.wav'
        with wave.open(str(wav), 'wb') as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(RATE)
            for i, block in enumerate([{'kind':'title','md':chapter['title']+'.'}] + chapter['blocks']):
                if i:
                    cues.append(round(samples/RATE,3))
                line = spoken(block['md'])
                if not re.search(r'[.!?…”’]$', line):
                    line += '.'
                sound, rate = engine.create(line, voice=VOICE, speed=SPEED, lang='en-us')
                if rate != RATE:
                    raise ValueError('Unexpected output sample rate')
                pcm = (np.clip(sound, -0.999, .999)*32767).astype('<i2')
                if pcm.size <= 100 or np.max(np.abs(pcm.astype('int32'))) < 100:
                    raise ValueError('Empty speech at '+chapter['id']+' '+str(i))
                gap = int(RATE*(0.48 if block['kind'] in ['title','heading','note'] else .25))
                f.writeframes(pcm.tobytes() + bytes(gap*2))
                samples += len(pcm) + gap
        encoded = Path(tmp)/'chapter.mp3'
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-codec:a','libmp3lame','-b:a','64k','-metadata','title='+chapter['title'],'-metadata','artist=The Duo · Synthetic narration',str(encoded)],check=True)
        target.write_bytes(encoded.read_bytes())
    result = {'src':'audio/'+target.name, 'duration':round(samples/RATE,3), 'cues':cues}
    metadata.write_text(json.dumps(result))
    print(chapter['title'], result['duration'], flush=True)
    return chapter['id'], result

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--workers',type=int,default=2)
    args = parser.parse_args()
    chapters=json.loads((ROOT/'manuscript.json').read_text())
    (ROOT/'dist/audio').mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as pool:
        assets=dict(pool.map(render,chapters))
    for chapter in chapters:
        chapter['audio'] = assets[chapter['id']]
    (ROOT/'dist/book.json').write_text(json.dumps(chapters, ensure_ascii=False))
