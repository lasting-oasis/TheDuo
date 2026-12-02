# The Duo · Reading edition

[Read or listen to the public edition](https://the-duo-book.blue-ocean-4946.chatgpt.site/). The [book repository](https://github.com/lasting-oasis/TheDuo) holds the canonical Markdown chapters.

A buildless reader with full chapter narration, measured paragraph timestamps and ordinary seekable MP3 audio. Play, pause, scrub, skip fifteen seconds, or change speed. The last chapter, reading paragraph, audio offset, speed and type size are saved in this browser. Share a link to the start of the chapter or the current place to take a bookmark to another device. Opening a bookmark positions the player without starting playback.

## Run this edition locally

From this directory, run `python tools/restore_assets.py` to fetch any missing verified release audio and fonts. Then run `python -m http.server 8000 --directory dist` and open http://localhost:8000. The full hosting source already includes the assets. Opening index.html directly with a file URL may prevent browsers from loading the book.

## Add or revise chapters

1. Edit the canonical book and its numbered README index. Run `python tools/prepare_text.py /path/to/TheDuo`.
2. Install FFmpeg, Python 3.12 and `kokoro-onnx==0.6.1`. Download `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from the [Kokoro ONNX v1.0 model release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0). Set DUO_MODEL and DUO_VOICES to the two local paths.
3. Run `python tools/narrate.py`. The renderer reads every paragraph with the af_heart synthetic voice and adds space between paragraphs. The content hash preserves audio for unchanged chapters. Model weights do not ship to readers. Narration runs locally without a paid API.
4. Run `python tools/check.py` and `node --check dist/reader.js`. Update assets.json with `python tools/index_assets.py`, publish dist, then update the GitHub reader source. Keep previously released asset URLs available when updating the site.

The narrator uses [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) with the Kokoro ONNX runtime. Instrument Serif and DM Sans are bundled with their font licenses in dist/fonts. All chapters are fiction. Reading positions are saved on-device and can be carried in a link. There are no accounts or analytics in the reader.
