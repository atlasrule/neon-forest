# Neon Forest
A night forest beside a glowing sea, for Meta Quest 3, computers and phones. It runs in the browser, with nothing to install.

**Walk in: https://forest.berkaylabs.com**

Everything in it is made by code: no downloaded textures, models or sounds. The one exception is the song of `?real=1`, composed by AhmetTumis. The grown trees and the traced moonlight are kept in `bake/`, so that it opens quickly; the rest is made while it loads.

## Made by
- [atlasrule](https://github.com/atlasrule): the forest and its world
- [AhmetTumis](https://github.com/AhmetTumis): real mode with its lighting and Mods menu, the performance card and the benchmark; composed the music and made the trip follow it

## Run
You need [Node.js](https://nodejs.org). There is nothing else to install and no build step.

    node serve.mjs

- **USB (best):** enable developer mode on the Quest, plug it in, allow USB debugging, run the command, then open `http://localhost:8080` in the Quest browser.
- **Wi-Fi:** open the printed `https://…:8443` address in the Quest browser and accept the certificate warning once.
- `PORT=9000 node serve.mjs` uses another port (https is port + 363).
- **Docker instead of Node.js:** `docker compose -f docker-compose.local.yml up`, then open `http://localhost:8080` on the same computer. `PORT=9000` in front uses another port. It has no https address, so for Wi-Fi use the command above.
- **Computer:** open `http://localhost:8080` on the computer that runs the command, or the `https://…:8443` address on another computer, and press Walk in.
- **Phone:** same Wi-Fi, open the `https://…:8443` address (the plain http one only answers on the computer itself), accept the certificate warning once, and press Walk in. `?phone=1` shows the phone version on a computer.
- On computers and phones the picture size adjusts by itself to stay fluid; `?scale=1` fixes it.
- `?bench=1` measures this version on a computer: a minute or so, by itself, in five places, always the same picture and without waiting for the screen. Each run is kept in `logs/bench.jsonl` with the version it belongs to; `node perf.mjs bench` lists the versions one under the other, and what trees, grass, water and the rest cost.
- `?real=1` on a computer draws the same forest with light that behaves as it really does. There the **Mods** menu (O, or the button at the top right) changes the look while you stand in it: light, lens, mist, detail and speed, with presets you can save, copy and paste. It is remembered in this browser; `?bench=1` ignores what is remembered, and in the headset the menu rests.
- What stands in the address wins over what the menu remembers: `?bloom=0`, `?exposure=fixed`, `?shafts=0`, `?contact=0`, `?relief=0`, `?taa=0`, `?night=0.4`, `?internal=0.65`, and `neon`, `glow`, `wide`, `speed`, `ev`, `contrast`, `colour`, `warmth`, `vignette`, `grain`, `shine`, `mist` and `close` with a number. All of them are listed in `src/mods.js`.
- `?stats=1` (or P while walking) shows frame rate, frame times, memory, triangles and draw calls on a card, in the headset too. `?hz=90` asks for 90 Hz (72 is the default).
- Every VR visit logs its frame rate, late frames, detail, place and more every 5 seconds into `logs/`. The page also sums up your last walk in one line when you leave VR. Run `node perf.mjs` for a summary. `?log=0` turns it off; on a computer it only logs with `?stats=1`.
- Tree trunks, stones and cave walls are solid: you slide along them. Branches and leaves part right at your eyes, and saplings thinner than a wrist give way.
- Take the headset off whenever you like. When you put it back on, or re-centre it, the view stays dark for a moment and opens where you were.
- `?test=1` finds out what each part of the picture costs on the headset. Enter VR, stand still and look ahead for about two minutes, until it says it is done. Then run `node perf.mjs test`.
- The headset uses lite surfaces: the same light and colours, with mist and air worked out per corner instead of per pixel. What is near keeps its full detail, and level-of-detail distances stay fixed for the whole visit. `?full=1` brings the full surfaces back on the headset; `?lite=1` shows the lite ones on a computer.
- `?real=1` plays one piece of music (3:28) when you eat a trip mushroom, and the trip follows it: it grows with the build-up, sends waves of light through the wood in the chorus and comes home with the last notes. `?music=0`, or the switch in the Mods menu, brings back trips without it; `?volume=0.4` (0 to 1) is how loud it is. For testing, `?song=44` begins at 44 s as soon as you walk in, and `?bench=1&real=1&song=50` measures with the waves running, without sound.
- `?trip=0.8` arrives with the mushroom experience already rising (0.15 to 1). It lasts about six and a half minutes: 80 s rising, 160 s at its height, then slowly back. The mushrooms that do it grow in about forty small groups, the first few close to where you arrive; walk up to one and it wakes, and the threads in the ground light up towards it. One is a good dose, two is the full depth.
- `?acid=0` keeps surfaces plain, `?acid=1` is the default, up to `?acid=2`. It deepens while you stand still and settles when you walk.
- The world remembers how sharp your headset could draw it, and adjusts a little each visit.
- Sharper or faster: add `?scale=1.2` or `?scale=0.8` to the address.

## On the internet
The page's words are in `src/lang.js` in eleven languages; the browser's own language list decides, `?lang=ar` tries one. The English sentence in `index.html` or the code is the key: change one there and in `lang.js` together. The Mods menu (`?real=1`) has its own list, `src/mods.words.js`.

The original stands at https://forest.berkaylabs.com. To put up your own, copy `deploy.conf.example` to `deploy.conf`, name your server there and run `./deploy.sh`. It builds a container on that server: visitor → your proxy or tunnel → nginx (`docker/forest.nginx.example`, limits per visitor) → container. Only the page, `src`, `vendor` and `bake` go in. The container is read-only, without root or privileges, and has no network at all: it answers through one socket in `/run/neonforest` (install `docker/run-neonforest.mount` first), so even someone who broke into it could not reach the server's other services, its network or the internet.

If your line is slow, the big files can come from a Cloudflare R2 bucket: set `STORE` and `BUCKET`, and allow your site's address in the bucket's CORS rules. They are named after their content, `deploy.sh` sends new ones, and the page falls back to your server's copies if that address fails.

Measurements are not collected there: `logs/` works only when the page comes from `serve.mjs` on your own network, so keep using that address for `?test=1`.

## In the headset
| | Controllers | Bare hands |
|---|---|---|
| Walk | left stick | left pinch-hold on the ground, release to glide there |
| Brighter or darker | right stick up / down (remembered) | add `?light=1.4` to the address |
| Eat a colour-changing mushroom | grab it (grip or trigger), bring it to your mouth; eat more to go deeper | pinch it, bring it to your mouth (mouse: click it) |
| Come straight back | B or Y | both hands over your eyes for a second (keyboard: Esc) |
| Make it stronger or softer | A stronger, X softer (remembered) | keyboard: `.` and `,` |
| Turn | right stick | turn your body |
| Reach something far | point, tap trigger | point, quick pinch |
| Gather and throw light | hold trigger, swing, release | right pinch-hold, swing, release |
| Call fireflies | hold grip | open palm to the sky, keep still |

## On a computer or a phone
| | Computer | Phone |
|---|---|---|
| Look | mouse (Esc frees it, click takes it back); drag where the browser will not lock it | right thumb |
| Walk | W A S D, Shift is faster | left thumb |
| Touch, eat a mushroom | click | tap |
| Gather and throw light | hold, release | hold still, release |
| Swim up or down | Space, C | swim where you look |
| Come straight back | Q or Esc | the button at the top |
| Sound on or off | M | the phone's own volume |
| Change the look (`?real=1`) | O | |

## In the sea
Walk in until the ground drops away and you float. In the headset the left stick swims, the right stick goes up and down while you float, and pulling both hands back through the water carries you too. The sea lets you about 58 m out, over sand, weed and stones. Fish make room for you.

## Birds
Dark birds cross the sky now and then, and two keep to the shore. They are hard to see at night. After a mushroom they light up for half a minute or so, go dark again, and may light up later.

Touch anything directly. Clap. Point at the stars. Open all seven star-pods.
Gnomes come every half minute to minute or so, 15 to 30 m away, to the side of where you look: leaning in and out from behind a trunk with a glint in the eyes, or crossing to the next one. One you did not notice comes back sooner. A twig may snap first. Look straight at one for more than a few seconds, or step closer, and it is gone.

The land you can walk is a half circle about 400 m wide along the shore and 200 m deep: seven paths lead to level resting places, and there are three streams, five hollow trees you can stand in, seven glades, one cave and thirty tide pools to come across.

Nothing in this place is put down by hand. Rain carves the land and finds its own way to the sea; the wood grows for 72 years on what that leaves (light, water, wind, age); mushrooms come up where the threads between trees and dead wood cross wet, shaded ground. Follow a stream from either end: it passes willow marsh, dark conifers and a grove of great mushrooms. Touch a mushroom and the word travels through the net to its neighbours, at walking pace. Somewhere there is a tree you can stand inside, a small cave the sea has worked out of the headland, rock pools with anemones that fold when a finger comes near, and one clearing that glows only for those who keep still for a while.

The rock has a history: beds of sand and clay, lifted and cracked by faults, a dyke of lava that ran out over the shore, canyons cut down through all of it. And the living things tell you about it, as they do outside:

- **Rain draws.** Where it is dry, plants stand in bands across the slope, in mazes and in tufts, because they share what runs downhill.
- **A line of green** in dry ground is a dyke or a fault under your feet that holds the water back.
- **Two kinds of fungus.** Trees of two kinds shield their own seedlings with it and end in pure stands. The other three do better under strangers, and stay mixed.
- **Ghost plants**, white and without a leaf, live off that fungus, so they stand only in the darkest of those stands.
- **Foxfire** glows in fallen wood that is damp and neither too young nor too old.
- **Glow-worms** hang their threads under damp roofs of rock, longer where the air is still, and go dark when a hand comes near.
- **Fireflies**, six in ten of them, beat together in a wave, then all go dark.
- **Lichens** on the shore stand by height: black, orange, grey. Orange again on top, where birds would sit.

Keep still, hands too: after a few seconds fireflies drift nearer, mushrooms begin to glow, and at the water's edge fish come to your feet. A firefly may land on a quiet hand. Quick movements send them off.
The forest floor has roots, twigs, cones and seedling ferns, and in flat damp hollows rain water that mirrors the sky. Sand is a mirror too, just after a wave. Grass and ferns stay bent where you passed. Footprints glow in the wood; in sand they last until a wave reaches them.

## Files
`swim.js` floating, diving and what is under water · `birds.js` the birds · `land.js` rain, the stream, the path, pools and cave site · `water.js` stream, rock pools and who lives in them · `cave.js` the sea cave · `net.js` the mycelium net · `ecology.js` where everything grows: water, wind, seeds and competition for light · `life.js` rain bands, ghost plants, glow-worms · `pile.js` `strata.js` the beds and what happened to them · `geology.js` `quarry.js` every rock face, shaped in spare cores · `herd.js` one drawing order for a whole kind, and what hills hide · `night.js` the mist (the moon stands still) · `touch.js` trodden plants, footprints, stillness, haptics · `glsl.js` shared light, mist, colour, night vision · `bakery.js` surfaces baked at load · `sculpt.js` grown wood · `fractal.js` detail that never runs out up close · `far.js` hills, moonbeams · `world.js` land, surf, mycelium, baked skylight · `trees.js` · `flora.js` fungi, ferns, grass · `pods.js` · `sky.js` · `sea.js` · `gnomes.js` · `fx.js` · `audio.js` · `trip.js` the mushroom that lets you see · `song.js` the music of `?real=1` that a trip follows · `post.js` the camera of `?real=1` · `mods.js` its menu and everything it can turn · `main.js` interaction and loop

## Baked light

`bake/` holds light traced in Blender Cycles, one layer per kind: open sky (four heights), moonlight itself with every leaf shadow (four heights; inside a crown the light fades between them, and what is lost there greens the leaves around), moonlight after its first bounce, in colour, and every group of glowing things by itself, so each lights the ground only while it is lit. Trees, fallen wood, rocks, mushrooms and the meadow grass, blade by blade, all take part. `light.js` puts them together.

The bake belongs to this exact forest. If trees or mushrooms are placed differently it is ignored and the page works out simpler light by itself (`?nobake` shows that). To bake again, with the server running: `node tools/export.cjs` (needs `npm i playwright`), then `Blender --background --factory-startup --python tools/bake.py -- work/world.json work <layer> <samples>` for `direct 80 4096`, `sky 192`, `sky10 160`, `moon 320`, `neonA 320`, `neonB 320` (about 25 minutes in all), then `python3 tools/pack.py work bake` (needs numpy). Then `python3 tools/small.py bake` makes the half-size maps for phones. The export also writes `out/trees.bin`, the grown trees; copy it to `bake/` for a quicker start (without it they grow at load).

## Memory

Everywhere, `src/lean.js` lets go of drawing buffers once the pictures are taken and keeps no second copy of what the graphics chip holds. On a computer that leaves about 580 MB in the graphics chip instead of 1420 MB, with the same picture. `?keep` holds on to the page's own copies, which `tools/export.cjs` needs.

Safari closes a page that uses too much memory, so phones also load light maps half as wide (`bake/*S.webp`): about 360 MB in the graphics chip. `?phone` shows it on a computer, `?phone&rich` shows it with the full maps.

## Licence

Free to use, change and share for anything that is not commercial, as long as you credit Berkay Labs:

| What | Licence |
|---|---|
| The code | [PolyForm Noncommercial 1.0.0](LICENSE.md) |
| The art and the words: `bake/`, the texts, and pictures and videos of the world | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) ([full text](LICENSE-ART.txt)): changed versions are shared under the same terms |
| `vendor/`: [three.js](https://threejs.org), by its own authors | [MIT](vendor/LICENSE-three.txt) |

Keep `NOTICE` with every copy. For commercial use, ask first.
