# "What is money?" film plan

**Style:** Risograph Print, from Lemo-Opuscar. It uses solid, see-through inks, visible dots for shadows, and ink layers that don't line up perfectly. Money is printed too, so the style comes from the subject. The 3D journey uses the same dots and inks.

**The owner's line:** "What is money? It never grows on trees. Not mine, not yours at least. So try here."

**Format:** about 24 seconds at 24 fps, in wide (1920×1080) and tall (1080×1350) versions. It has no sound, because scrolling moves the film forwards and backwards. This replaces Lemo-Opuscar's usual voice, music and 30–60 second length. The words are printed into each scene.

## Three possible structures

1. **The gardener (chosen).** Someone plants a coin, waits and gets a joke instead of a fortune. It has one person, one goal and one clear turn. It also works backwards: the leaves fly back onto the tree.
2. **The life of a banknote.** A note passes from hand to hand. It looks good, but the link to practising trades is weak.
3. **Two neighbours.** Two people compare gardens. It suits "not mine, not yours", but it needs more acting than a short, silent film allows.

## Story

A small gardener plants a coin and hopes for a money tree. **A tree grows, but its leaves are blank.** It was never going to pay anyone. The wind takes the leaves, and they land as candles on a practice chart. This is somewhere the gardener can learn without spending money.

- **Start:** hope. **Turn:** the leaves are blank. **End:** somewhere to practise.
- **Never suggest** that practice makes money, that trading is easy, or that profit is likely.

## What to learn from, and what to leave alone

- **Learn from:** two-ink printed picture stories, with a small person in a large flat scene, plenty of empty space, and jokes that are clear from the shapes alone.
- **Do not copy:** any artist's characters or scenes, or the Lemo-Opuscar demo. Do not show real banknote designs, portraits, emblems, serial numbers or signatures. Use banknotes only as the idea behind the colours.

## Shots

| Time | Words | Picture | Camera | Why |
|---|---|---|---|---|
| 0–4 s | What is money? | Extreme close-up of printed dots. Pull back to a giant coin, then the small gardener holding it. | Pull back | The first frame is already full, and the question starts the story. |
| 4–8 s | (none) | The gardener plants the coin and waters it. A shoot pushes up. | Low, beside the ground | Builds hope without words. |
| 8–12.5 s | It never grows on trees. | The tree fills the frame. One leaf turns towards us, and it is blank. | Rise, then stop on the leaf | The joke, and the turn in the story. |
| 12.5–16 s | Not mine. | Wind. The gardener shakes the trunk, and blank leaves fall. | Follow sideways | The gardener's answer. |
| 16–19 s | Not yours, at least. | One leaf flies towards us until it covers the frame. | Push in | It speaks to the visitor. **The leaf also changes the scene.** |
| 19–24 s | So try here. | The leaves land as candles. The gardener stands on the last one, and the Monify logo holds still. | Pull back, then stop | Leads to the website. |

**Best-known moment:** one blank leaf fills the frame, and its colour becomes the practice-chart world.

## Timing

- Each line stays still long enough to read: at least its number of letters ÷ 15, plus 1.5 seconds. "So try here." stays until the end.
- The gardener moves 12 times a second, like a printed flipbook. The camera moves 24 times a second.
- Ink layers shift only on three beats: the coin goes into the ground, the leaf is blank, and the candles land. Between them, they stay still.
- **The first and last frames must be full pictures.** The old film had an empty frame at both ends.

## Before it ships

- Check every second in both sizes. Look closely at the gardener, the blank leaf and the final frame.
- Check every word at phone size.
- Scroll forwards and backwards, and make sure both directions make sense.
- Update the hidden description in `LandingFilm.tsx` and `FilmTravel.tsx`.
- Save H.264, `yuv420p`, BT.709 limited-range files without sound. The scroll versions need a full frame every 6 frames.
- Do not add a LemoLab credit. Check the licence of every font and other asset.
