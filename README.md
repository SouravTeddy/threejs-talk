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

## Live mode (for talks over Teams or Google Meet)

Talk on the call as usual, but instead of sharing your screen, send everyone the deck link.

- **Audience link:** `https://souravteddy.github.io/threejs-talk/`. While you're presenting, everyone's screen follows your slide and they can't wander off, but they can play with each slide themselves, send emoji reactions and post comments everyone sees.
- **Presenter link:** the same address plus `#k=` and your private key. Only that link can move the room: slide changes are signed with the key, and audience browsers ignore anything unsigned. Never share it.
- When you stop presenting, the audience link goes back to normal free browsing after about 12 seconds.
- Runs on Supabase Realtime broadcast: nothing is stored. Late joiners land on your current slide and get recent comments.
- Want a separate room for a second talk? Add `?room=name` to both links.
- **Icebreaker poll:** on slide 1 the presenter sees a **Start the poll** button. It opens a floating card on everyone's screen asking "Do you know Three.js?". Each vote falls as a drop into one of two pools of cube water (crown splash, jet, ripples), and each pool's level is the live score. One vote per person; the presenter's browser counts and signs the tally. **Reset** starts a fresh poll, **Close poll** hides it for everyone.

## Keys

- → / Space / PageDown: next · ← / PageUp: previous (works with most clickers)
- **N**: speaker notes · **F**: fullscreen · Home / End: first / last
- `#12` in the URL jumps to slide 12

## Story

1. **Play** (1–7): push blocks, feel a spring, part grass, paint with light. Then three words: GPU, WebGL, Three.js.
2. **Not motion design** (8–12): a video plays vs a scene listens; their camera; frame budget; loops vs rules; what changes and what you keep.
3. **Peel it back** (13–24): one canvas, WebGL, Three.js, the 4 parts, the render loop, then back to each opening trick: ray, spring, fake physics, shader, post-processing, instancing, baking.
4. **How the sites are built** (25–29): the gallery, each site as a recipe, The Quiet Room and AI, a live AI-built scene.
5. **What you can build** (30–35): ideas beyond websites, learning path, build this week, tools, every link, close.

## Files

- `index.html`: all slides and speaker notes
- `engine/deck.js`: navigation and the scene manager
- `engine/scenes.js`: every live scene
- `engine/deck.css`: the look
- `img/`: site screenshots from the talk notes (taken 7 Dec 2026)

## Credits

The poll's pools borrow the cube-field ripple idea from [rain-drops](https://github.com/iondrimba/rain-drops) (MIT, Ion Drimba F.) and the stages of a real splash as described in [A Stone's Throw](https://github.com/azabrod1/AStonesThrow). All poll code is original.


Slide structure and navigation pattern adapted from [web-presenter](https://github.com/schlunsen/web-presenter) (MIT). Narration and avatar features removed.
