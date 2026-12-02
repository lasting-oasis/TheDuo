'use strict';

const get = id => document.getElementById(id);
const audio = get('audio');
const clock = seconds => {
  const n = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
};
const clamp = (n, min, max) => Math.max(min, Math.min(max, Number.isFinite(+n) ? +n : min));
const key = 'the-duo.reader.v1';
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch {}
if (!saved.places || typeof saved.places !== 'object') saved.places = {};
let book = [], chapter, place, active = -1, scrollTimer, suppressScrollUntil = 0;
let manualScrollUntil = 0;
let pendingSeek = null, expectedAudio = '', readyForAudio = false, playingIntent = false, storageWarning = false;
const sizes = ['1.2rem','1.36rem','1.07rem'];
function persist() {
  try { localStorage.setItem(key, JSON.stringify(saved)); }
  catch { if (!storageWarning) get('status').textContent = 'This browser cannot save your place. Use Share to keep a bookmark.'; storageWarning = true; }
}
function inline(node, value) {
  const parts = value.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/);
  for (const part of parts) {
    if (!part) continue;
    const tag = part.startsWith('**') ? 'strong' : part.startsWith('*') ? 'em' : part.startsWith('`') ? 'code' : '';
    if (!tag) { node.append(document.createTextNode(part)); continue; }
    const mark = document.createElement(tag);
    const count = tag === 'strong' ? 2 : 1;
    mark.textContent = part.slice(count, -count);
    node.append(mark);
  }
}
function toc() {
  const nav = get('toc');
  nav.replaceChildren();
  for (const section of [...new Set(book.map(item => item.section))]) {
    const group = document.createElement('div');
    group.className = 'toc-group'; group.textContent = section; nav.append(group);
    for (const item of book.filter(ch => ch.section === section)) {
      const link = document.createElement('a');
      link.href = '#chapter=' + item.id;
      link.className = 'toc-item';
      link.dataset.chapter = item.id;
      const num = document.createElement('small');
      num.textContent = String(item.ordinal).padStart(2, '0');
      link.append(num, document.createTextNode(item.title)); nav.append(link);
    }
  }
}
function neighbor(id, item, label) {
  const link = get(id); link.replaceChildren(); link.hidden = !item;
  if (!item) { link.removeAttribute('href'); return; }
  link.href = '#chapter=' + item.id; link.dataset.chapter = item.id;
  const small = document.createElement('small'); small.textContent = label;
  link.append(small, document.createTextNode(item.title));
}
function cueAt(seconds) {
  const pos = chapter.audio.cues.findIndex(value => value > seconds);
  return pos === -1 ? chapter.blocks.length - 1 : Math.max(0, pos - 1);
}
function showCue(index) {
  if (index === active) return;
  document.querySelector('.speaking')?.classList.remove('speaking');
  active = index;
  if (index >= 0) get('part-' + index)?.classList.add('speaking');
}
function paint(seconds) {
  if (!chapter) return;
  get('seek').value = seconds; get('elapsed').textContent = clock(seconds);
  get('play-state').textContent = !audio.paused ? 'Now playing' : seconds > 1 ? 'Resume audio' : 'Audiobook';
  get('seek').setAttribute('aria-valuetext', clock(seconds) + ' of ' + clock(chapter.audio.duration));
}
function saveAudio(seconds) {
  place.t = clamp(seconds, 0, chapter.audio.duration);
  place.p = cueAt(place.t); place.mode = 'audio'; persist();
}
function seek(seconds, record = true) {
  const t = clamp(seconds, 0, chapter.audio.duration);
  pendingSeek = t;
  if (readyForAudio && audio.readyState >= 1 && audio.currentSrc === expectedAudio) {
    try { audio.currentTime = t; pendingSeek = null; } catch {}
  }
  if (record) saveAudio(t);
  paint(t);
  if (!audio.paused) showCue(cueAt(t));
}
function saveReading() {
  if (!chapter || !audio.paused || Date.now() < suppressScrollUntil) return;
  const line = Math.min(150, window.innerHeight * .2);
  const parts = [...get('story').children];
  const first = parts.findIndex(node => node.getBoundingClientRect().bottom > line);
  const index = first === -1 ? parts.length - 1 : first;
  place.p = Math.max(0, index); place.mode = 'read'; persist();
}
function flush() {
  if (!chapter) return;
  if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = null; saveReading(); }
  if (!audio.paused && readyForAudio && pendingSeek === null && audio.currentSrc === expectedAudio) saveAudio(audio.currentTime);
}
function locate(index) {
  suppressScrollUntil = Date.now() + 600;
  if (index > 0) get('part-' + index)?.scrollIntoView({block:'start'});
  else window.scrollTo(0, 0);
}
function closeContents() {
  get('contents').classList.remove('open'); get('open-contents').setAttribute('aria-expanded', 'false');
}
function openChapter(id, route, initial = false) {
  const target = book.find(item => item.id === id) || book[0];
  flush();
  readyForAudio = false; playingIntent = false; audio.pause(); showCue(-1);
  clearTimeout(scrollTimer); scrollTimer = null; manualScrollUntil = 0; closeContents();
  chapter = target; saved.last = chapter.id;
  place = saved.places[chapter.id] ||= { t:0, p:0, mode:'read' };
  place.p = Math.floor(clamp(place.p, 0, chapter.blocks.length - 1));
  place.t = clamp(place.t, 0, chapter.audio.duration);
  if (route?.has('t')) {
    place.t = clamp(route.get('t'), 0, chapter.audio.duration);
    place.p = route.has('p') ? Math.floor(clamp(route.get('p'), 0, chapter.blocks.length-1)) : cueAt(place.t);
    place.mode = route.get('mode') === 'read' ? 'read' : 'audio';
  }
  persist();
  document.title = chapter.title + ' · The Duo';
  get('title').textContent = get('audio-title').textContent = chapter.title;
  get('group').textContent = chapter.section;
  get('number').textContent = 'Chapter ' + String(chapter.ordinal).padStart(2,'0');
  const words = chapter.blocks.reduce((sum, block) => sum + block.md.split(/\s+/).length,0);
  get('readtime').textContent = Math.max(1, Math.ceil(words / 210)) + ' min read';
  get('seek').max = chapter.audio.duration; get('length').textContent = clock(chapter.audio.duration);
  get('story').replaceChildren(...chapter.blocks.map((block,i) => {
    const el = document.createElement(block.kind === 'heading' ? 'h2' : 'p');
    el.className = block.kind; el.id = 'part-' + i; el.dataset.n = i; inline(el,block.md); return el;
  }));
  document.querySelectorAll('#toc a').forEach(link => {
    if (link.dataset.chapter === chapter.id) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  const idx = book.indexOf(chapter);
  neighbor('previous', book[idx-1], 'Previous chapter'); neighbor('next', book[idx+1], 'Next chapter');
  get('audio-error').hidden = true;
  pendingSeek = place.mode === 'read' && place.p > 0 ? chapter.audio.cues[place.p] : place.t;
  if (place.mode === 'read' && !place.p) pendingSeek = 0;
  paint(pendingSeek);
  expectedAudio = new URL(chapter.audio.src, document.baseURI).href;
  audio.src = expectedAudio; audio.load(); get('play').disabled = false;
  const current = chapter;
  const startP = place.p;
  const restore = () => { if (chapter === current) locate(startP); };
  restore();
  if (initial && document.fonts?.ready) document.fonts.ready.then(restore);
  if (route?.has('t')) history.replaceState(null, '', '#chapter=' + chapter.id);
  if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
    navigator.mediaSession.metadata = new MediaMetadata({title:chapter.title, artist:'The Duo', album:chapter.section});
  }
}
function navigate(hash, initial) {
  const route = new URLSearchParams(hash.replace(/^#/, ''));
  const id = route.get('chapter') || saved.last;
  openChapter(id, route, initial);
}
function showError(message) { get('audio-error').textContent = message; get('audio-error').hidden = false; }
function currentPosition() {
  if (pendingSeek !== null) return pendingSeek;
  if (place.mode === 'read' && audio.paused) return place.p ? chapter.audio.cues[place.p] : 0;
  return readyForAudio ? audio.currentTime : place.t;
}
async function startPlayback() {
  if (!chapter) return;
  const current = chapter;
  let from = currentPosition();
  if (from >= chapter.audio.duration - .25) from = 0;
  seek(from);
  playingIntent = true;
  try {
    await audio.play();
    if (chapter === current) get('audio-error').hidden = true;
  } catch (e) {
    if (e.name !== 'AbortError' && chapter === current) showError('Audio could not start. Check your connection and press Play to retry.');
  }
}
function syncPlay() {
  const playing = !audio.paused;
  if (chapter) paint(currentPosition());
  get('play').classList.toggle('playing',playing);
  get('play').setAttribute('aria-label', playing ? 'Pause narration' : 'Play narration');
  if (playing && chapter) showCue(cueAt(currentPosition())); else showCue(-1);
}
audio.addEventListener('loadedmetadata', () => {
  if (audio.currentSrc !== expectedAudio) return;
  readyForAudio = true;
  const t = pendingSeek ?? place.t;
  seek(t, false); audio.playbackRate = Number(get('speed').value);
});
audio.addEventListener('timeupdate', () => {
  if (!chapter || !readyForAudio || audio.currentSrc !== expectedAudio || pendingSeek !== null || audio.seeking) return;
  if (!audio.paused || playingIntent) {
    saveAudio(audio.currentTime); paint(place.t); showCue(audio.paused ? -1 : place.p);
  }
});
audio.addEventListener('play',syncPlay);
audio.addEventListener('pause', () => {
  if (readyForAudio && playingIntent && audio.currentSrc === expectedAudio && pendingSeek === null) saveAudio(audio.currentTime);
  playingIntent = false; syncPlay();
});
audio.addEventListener('ended', () => { saveAudio(chapter.audio.duration); paint(place.t); syncPlay(); });
audio.addEventListener('error', () => { if (chapter && audio.currentSrc === expectedAudio) showError('The narration could not load. Check your connection and press Play to retry.'); });
get('play').onclick = () => { if (!audio.paused) audio.pause(); else { if (audio.error) { pendingSeek = currentPosition(); audio.load(); } startPlayback(); } };
get('back').onclick = () => seek(currentPosition() - 15);
get('forward').onclick = () => seek(currentPosition() + 15);
get('seek').addEventListener('input', e => seek(+e.target.value));
const speed = get('speed');
if ([...speed.options].some(o => o.value === String(saved.speed))) speed.value = saved.speed;
speed.onchange = () => { audio.playbackRate = Number(speed.value); saved.speed = speed.value; persist(); };
let typeIndex = Math.floor(clamp(saved.typeIndex || 0,0,sizes.length-1));
function setType() { document.documentElement.style.setProperty('--size',sizes[typeIndex]); }
setType();
get('type-size').onclick = () => { typeIndex = (typeIndex+1) % sizes.length; saved.typeIndex = typeIndex; setType(); persist(); get('status').textContent = 'Reading text size changed.'; };
get('open-contents').onclick = () => { get('contents').classList.add('open'); get('open-contents').setAttribute('aria-expanded','true'); get('close-contents').focus(); };
get('close-contents').onclick = () => { closeContents(); get('open-contents').focus(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && get('contents').classList.contains('open')) get('close-contents').click(); });
document.addEventListener('click', e => {
  const link = e.target.closest('a[data-chapter]');
  if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); const hash = '#chapter=' + link.dataset.chapter;
  if (location.hash !== hash) history.pushState(null,'',hash);
  navigate(hash); get('chapter').focus({preventScroll:true});
});
addEventListener('hashchange',() => { if (book.length) navigate(location.hash); });
// Focus changes and browser restoration can scroll too. Only reader-initiated
// movement should replace an exact listening time with a reading paragraph.
function readingGesture() {
  if (!get('share-box').open && audio.paused) manualScrollUntil = Date.now() + 1800;
}
addEventListener('wheel', readingGesture, {passive:true});
addEventListener('touchmove', readingGesture, {passive:true});
addEventListener('keydown', e => {
  if (['PageDown','PageUp','ArrowDown','ArrowUp','Home','End',' '].includes(e.key) &&
      !e.target.closest('button,input,select,dialog')) readingGesture();
});
addEventListener('pointerdown', e => {
  if (e.clientX >= document.documentElement.clientWidth - 12) readingGesture();
});
addEventListener('scroll',() => {
  if (!chapter || !audio.paused || Date.now() < suppressScrollUntil ||
      Date.now() > manualScrollUntil || get('share-box').open) return;
  clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { scrollTimer=null; saveReading(); },140);
},{passive:true});
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange',() => { if (document.hidden) flush(); });
function shareUrl() {
  const url = new URL(location.href);
  const selected = document.querySelector('input[name=link-type]:checked').value;
  const t = currentPosition();
  const args = new URLSearchParams({chapter:chapter.id,t:String(selected === 'spot' ? Math.floor(t) : 0)});
  if (selected === 'spot') { args.set('p', place.mode === 'read' ? place.p : cueAt(t)); args.set('mode',place.mode); }
  url.hash = args.toString(); get('share-link').value = url.href; get('share-time').textContent = '('+clock(t)+')';
}
get('share').onclick = () => {
  if (!chapter) return; flush(); shareUrl(); get('copy-status').textContent = ''; get('share-box').showModal();
};
document.querySelectorAll('input[name=link-type]').forEach(r => r.onchange = shareUrl);
get('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(get('share-link').value); get('copy-status').textContent = 'Link copied.'; }
  catch { get('share-link').select(); get('copy-status').textContent = 'Select and copy the link above.'; }
};
if ('mediaSession' in navigator) {
  for (const [action,fn] of Object.entries({play:startPlayback,pause:()=>audio.pause(),seekbackward:()=>seek(currentPosition()-15),seekforward:()=>seek(currentPosition()+15),seekto:d=>seek(d.seekTime)})) {
    try { navigator.mediaSession.setActionHandler(action,fn); } catch {}
  }
}
fetch('book.json').then(r => { if (!r.ok) throw Error('book'); return r.json(); }).then(data => {
  book = data; toc(); navigate(location.hash,true);
}).catch(() => { get('story').textContent = 'The book could not load. Refresh this page or open the book repository to read.'; });
