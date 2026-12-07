# How these Three.js sites are built — a live 3D talk

A ~30-minute talk for designers, told as a story: play first, then peel it back layer by layer, then read real sites as recipes, then see what else you can build.

## Run it

Browsers won't load the modules straight from disk, so serve the folder:

```bash
cd deck
python3 -m http.server 8090
# open http://127.0.0.1:8090
```

Three.js and fonts load from the web (jsDelivr, Google Fonts), so you need internet.

## Keys

- → / Space / PageDown: next · ← / PageUp: previous (works with most clickers)
- **N**: speaker notes · **F**: fullscreen · Home / End: first / last
- `#12` in the URL jumps to slide 12

## Story

1. **Play** (1–6): push blocks, feel a spring, part grass, paint with light. No explanations.
2. **Not motion design** (7–11): a video plays vs a scene listens; their camera; frame budget; loops vs rules; what changes and what you keep.
3. **Peel it back** (12–23): one canvas, WebGL, Three.js, the 4 parts, the render loop, then back to each opening trick: ray, spring, fake physics, shader, post-processing, instancing, baking.
4. **How the sites are built** (24–28): the gallery, each site as a recipe, The Quiet Room and AI, a live AI-built scene.
5. **What you can build** (29–33): ideas beyond websites, learning path, build this week, tools, close.

## Files

- `index.html`: all slides and speaker notes
- `engine/deck.js`: navigation and the scene manager
- `engine/scenes.js`: every live scene
- `engine/deck.css`: the look
- `img/`: site screenshots from the talk notes (taken 7 Dec 2026)

## Credits

Slide structure and navigation pattern adapted from [web-presenter](https://github.com/schlunsen/web-presenter) (MIT). Narration and avatar features removed.
