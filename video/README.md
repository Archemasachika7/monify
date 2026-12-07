# Landing page film

This is the Remotion source for "What is money?", the 24-second silent film on the landing page. `src/MoneyFilm.tsx` draws it, and [TREATMENT.md](TREATMENT.md) has the story and rules. `Film.tsx` and `data.ts` are from the old film and are not used. All prices and results in it are made up.

The website does not build or load this folder. It uses only the finished files in `public/film`. `FilmTravel.tsx` moves the `-scroll` files as visitors scroll. `LandingFilm.tsx` plays the normal files in the standard version of the page.

| Composition | Size | Used for | Finished files |
|---|---|---|---|
| `wide` | 1920×1080 | Screens wider than 620 px | `kellyos-wide.mp4`, `kellyos-wide-scroll.mp4`, `kellyos-wide.jpg`, `kellyos-wide-start.jpg` |
| `tall` | 1080×1350 | Screens up to 620 px | `kellyos-tall.mp4`, `kellyos-tall-scroll.mp4`, `kellyos-tall.jpg`, `kellyos-tall-start.jpg` |

## Change the film

The Remotion packages in `package.json` are not installed here. **Ask the owner before downloading them.** Then, in this folder:

```powershell
npx remotion studio src/index.ts
npx remotion render src/index.ts wide out/kellyos-wide.mp4
npx remotion render src/index.ts tall out/kellyos-tall.mp4
```

Before replacing the files in `public/film`:

1. Check that each video is H.264, `yuv420p`, BT.709 limited range and 576 frames at 24 fps, with no audio. The first renders came out as full-range `yuvj420p` and had to be converted.
2. Turn on fast start, so the video can begin before it has fully downloaded.
3. The finished files are smaller than the table sizes: wide is 1600×900 (1440×810 for scrolling), and tall is 864×1080. Scroll files use crf 34 and a full frame every 8 frames. Keep each one under 5 MB.
4. Do not add grain to the video. It made one file 24 MB, so `workspace.css` adds the grain instead.
5. Make both still pictures for each size. `-start` is the first frame.
6. If the story changes, update the hidden descriptions in `LandingFilm.tsx` and `FilmTravel.tsx`.

Do not commit `node_modules` or `out`.
