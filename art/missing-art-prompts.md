# Prompts for the missing muscle pictures (2026-12-31)

Each is an edit of a picture we already have: attach the named file, paste the block.
Save the results as `art/muscles/<name>` with the name in the heading.

Colours are only markers that say which part is where; the app never shows them.
Red, green, blue, magenta and cyan are the only ones to use: yellow, orange and white
get mixed up with the gold lines. A colour may repeat, never on two parts that touch.
scripts/muscle-art.mjs needs cyan added, and parts told apart by place for the full body.

## 1. Legs: `legs-v2` (attach `art/muscles/legs.jpeg`)

```
Edit the attached picture. Keep everything exactly as it is: same two figures, same size and position, same gold lines, same dark background, same red, green, blue and magenta areas.

Make one change, on the back view (the right figure) only. Fill the soleus on both lower legs with flat pure cyan #00FFFF. The soleus is the muscle that shows below the blue calf and along both of its sides, and narrows down to the Achilles tendon. Start it right under the blue calf and stop it about halfway between the calf and the heel. Draw a gold line between the blue and the cyan, in the same style as the other lines.

The cyan must be one flat solid colour: no shading, gradient, glow, texture or transparency. Do not add text, labels or arrows. Do not change the front view.
```

## 2. Arms: `arms-v2` (attach `art/muscles/arms.jpeg`)

```
Edit the attached picture. Keep everything exactly as it is: same two figures, same size and position, same gold lines, same dark background. Only change the colour areas listed here, the same on the left and right arm.

Front view (the left figure):
- Biceps: stays pure red #FF0000.
- Brachialis: new, pure cyan #00FFFF. A narrow strip on the outer side of the upper arm, right beside the lower half of the red biceps, ending at the elbow.
- Forearm, outer half (thumb side): stays pure blue #0000FF.
- Forearm, inner half (little finger side): change from blue to pure green #00FF00.

Back view (the right figure):
- Triceps: stays pure green #00FF00.
- Whole forearm: change from blue to pure magenta #FF00FF.

Keep a gold line between areas that touch, in the same style as the other lines. Every area is one flat solid colour: no shading, gradient, glow, texture or transparency. Do not add text, labels or arrows.
```

## 3a. Full body, front: `body-front` (attach `art/anatomy/male-2026-12.jpeg`)

```
Use the attached picture as the exact drawing to work from. Make a new tall picture (2:3 portrait, highest resolution) with only its FRONT figure, the left one, centred and filling the height from head to feet with a small even margin. Keep the same body, pose, proportions, gold line style and plain dark background. Remove the title, all names, all pointer lines and the word FRONT.

Then fill these muscles with flat solid colours, the same on the left and right side:
- Upper traps (the slope between neck and shoulder): magenta #FF00FF
- Front delts (front of the shoulder): red #FF0000
- Side delts (outer edge of the shoulder): green #00FF00
- Upper chest (top band of the chest, under the collarbone): cyan #00FFFF
- Middle chest (the large middle band): magenta #FF00FF
- Lower chest (bottom band of the chest): green #00FF00
- Biceps: blue #0000FF
- Brachialis (narrow strip on the outer side of the lower biceps): cyan #00FFFF
- Forearm, outer half (thumb side): red #FF0000
- Forearm, inner half (little finger side): green #00FF00
- Abs (all the blocks, down to the pelvis): red #FF0000
- Obliques (both sides of the abs): blue #0000FF
- Quads (front of the thigh): red #FF0000
- Adductors (inner thigh): green #00FF00
- Tibialis (outer front of the shin): blue #0000FF

Leave everything else unfilled: head, neck, hands, knees, feet. Keep a gold line between areas that touch. Every area is one flat solid colour: no shading, gradient, glow, texture or transparency. No text, labels or arrows.
```

## 3b. Full body, back: `body-back` (attach `art/anatomy/male-2026-12.jpeg`)

```
Use the attached picture as the exact drawing to work from. Make a new tall picture (2:3 portrait, highest resolution) with only its BACK figure, the right one, centred and filling the height from head to feet with a small even margin. Keep the same body, pose, proportions, gold line style and plain dark background. Remove the title, all names, all pointer lines and the word BACK.

Then fill these muscles with flat solid colours, the same on the left and right side:
- Upper traps (from the neck out to the shoulders): red #FF0000
- Middle traps (the band between the shoulder blades, under the upper traps): green #00FF00
- Lower traps (the V that points down the middle of the back): blue #0000FF
- Rear delts (back of the shoulder): blue #0000FF
- Side delts (outer edge of the shoulder): green #00FF00
- Mid back (over the shoulder blade, between the traps, the rear delts and the lats): magenta #FF00FF
- Lats (the wide wings down to the waist): red #FF0000
- Lower back (both sides of the spine, between the lats and above the glutes): cyan #00FFFF
- Triceps: cyan #00FFFF
- Forearms: green #00FF00
- Glutes: blue #0000FF
- Abductors (outer edge of the upper thigh): magenta #FF00FF
- Hamstrings (back of the thigh): green #00FF00
- Gastrocnemius (the two round calf muscles): blue #0000FF
- Soleus (below the round calf and along its sides, down to the Achilles tendon): cyan #00FFFF

Leave everything else unfilled: head, neck, hands, backs of the knees, feet. Keep a gold line between areas that touch. Every area is one flat solid colour: no shading, gradient, glow, texture or transparency. No text, labels or arrows.
```
