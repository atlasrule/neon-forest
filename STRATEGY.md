# Strategy: a world that looks grown, not modelled

## What made it look low poly
| Symptom | Cause | Answer |
|---|---|---|
| Faceted trunks, limbs that jump from thick to thin | swept tubes, 14 sides at most | sculpt wood as one implicit volume, then skin it |
| Blocky surface grain | bumps faked from screen derivatives (2x2 pixel steps) | bake real normal, height and cavity maps |
| Cartoon leaves | drawn on a flat canvas | build 3D leaves, photograph them into an atlas with normals |
| Bare, smooth ground | one noise texture on a coarse mesh | real relief underfoot, made from a baked pile of litter |
| Everything flat and evenly lit | light had no direction, nothing cast a shadow | moon shadows, sky light, neon that comes *from* somewhere |
| Noise, bad timing | music fired by the frame loop, ten layers always on | no music; two quiet beds; one sound per cause, at the moment it happens |

## Principles
1. **Simulate growth, then sculpt.** Skeletons come from space colonisation and the pipe model. Skin comes from a signed distance field, so every joint is one continuous surface.
2. **Bake once, spend nowhere.** Anything costly (litter piles, bark, leaf sprays, shadows) is computed once at load on the GPU or in workers, and read as a texture afterwards.
3. **Detail goes where the eye is.** Three levels of detail per object. A VR viewer sees relief in stereo within about 5 m, so real geometry goes there; normal maps carry the middle distance; silhouettes and mist carry the rest.
4. **One light model.** Moon with soft shadow, sky as image-based light, neon as directed bounce light, wet highlights. Every material calls the same functions.
5. **Dark first.** Emission is small and comes from inside things: gills, veins, edges. Light on surfaces does the rest.
6. **Nature's rules.** Jellyfish live in water. Mushrooms follow real species.
7. **Quiet first, and no music** (only a trip in `?real=1` has a song of its own). Sea and air are the bed. No melody, chords or drones. Every other sound is small, natural, has a visible cause and starts with it.
8. **Invite, never compete.** Things rest dim. What you approach or look at wakes slowly and settles again when you leave. Nothing flashes, chases or performs on its own; rare events stay far away.

## Budget (Quest 3, 72 Hz)
About 1.3 M triangles for both eyes, under 110 draw calls, one main light with one shadow lookup, no post-processing. The quality governor lowers detail before frame rate suffers.

## Order of work
1. Sound and jellyfish · 2. Material bakery and light · 3. Trees · 4. Ground · 5. Fungi, ferns, rocks, sea life · 6. Measure and tune
