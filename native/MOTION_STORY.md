# Paper, Ink, Promise — the motion story of KellyOS's native apps

The landing page asks **"What is money?"** and answers: *paper, ink and a promise.* It ends with *"Make your mistakes on paper."*
The app is where that promise is kept. Every animation in the Windows and Android apps is made of those three things, and nothing else.

> **What is money? Paper, ink and a promise.**
> You can't grow it. You can't print it. But here, you can practise with it.

## The treatment

**Subject:** one practice note. **Goal:** to become *yours*. **Turn:** it starts blank and ends printed with your name and your practice balance.

Three structures were considered:
1. *A journey:* a camera travels down a corridor of money to one note. Strong depth, easy to read on a phone.
2. *Before / after:* a blank note becomes a printed one. Clear, but flat with no space to travel.
3. *A countdown:* ten notes counted into a wallet. Fun, but it says "money added", which is wrong for a returning login.

**Chosen: 1 + 2.** The launch film is the journey; the auth note and wallet film are the before/after. Every film ends where the next begins: the launch ends on a blank note, the auth page *is* that blank note, and the wallet film prints it.

**Benchmarks** (learn the grammar, take nothing else): banknote-printing documentary shots (the guilloche drawn by a geometric lathe), title sequences that fly through layered paper, and card-stack UIs that place cards in perspective by distance from the active one.
**Don't take:** real notes, portraits, emblems, serial numbers or wording printed on real notes; gradients, glass, blur or glow.

**The one native move:** *an ink drop that becomes the rosette, and a rosette that opens like an iris into the app.* It opens the launch film and closes every film, so the ending echoes the beginning.

## The three materials

| Material | Means | Motion |
|---|---|---|
| **Paper** | Something arrives or leaves | Moves in real 3D perspective: slides, turns, flies. Depth fades toward the background colour (our "focus", with no blur). |
| **Ink** | Something is written | Drawn left to right or ring by ring, like a pen or a printing lathe. Never bounces. |
| **Promise** | Something is committed | The rosette **stamp**: rings close inward to a dot (200 ms). On Android, one light haptic tick. |

## The script

### 1. Launch film — "What is money?" (first open only, about 6 s, skippable)
| Time | Picture | Words |
|---|---|---|
| 0.0–1.4 | Black paper. One lime ink drop falls and spreads into the rosette, ring by ring. | **What is money?** |
| 1.4–2.8 | The camera pulls back in 3D: the rosette sits on a note, and behind it a long corridor of practice notes hangs in the dark, slowly turning. | **Paper. Ink. A promise.** |
| 2.8–4.4 | The camera flies down the corridor. Notes rush past on every side. | **You can't grow it. You can't print it.** |
| 4.4–5.6 | The corridor ends at one note turning to face you. It is blank, then the word PRACTICE is inked across it. | **But here, you can practise with it.** |
| 5.6–6.4 | Its rosette opens like an iris onto the app. | — |

Later launches show only a quiet rosette while data loads; Help → **Play the intro** replays the film.

### 2. The auth page — "a blank note"
The login card sits on the blank note from the end of the launch film. The note tilts toward the pointer (or the finger on Android) by up to 6°, in 3D.
- **Log in / Create account** turns the note over in 3D (260 ms).
- **Name** (sign-up) is printed on the note as you type: *Issued to …*
- **Password:** the note's security thread gains one stitch per character.
- **Waiting:** the rosette rings turn — the note is being printed.
- **Wrong password:** the note creases (three ±2° turns, 240 ms). Warning colour, never red.

### 3. The wallet film — "the promise is kept" (after log in or sign-up, about 6.5 s, skippable)
| Time | Picture | Words |
|---|---|---|
| 0.0–1.6 | Practice notes in rupee-note colours orbit the camera in 3D, like leaves in the wind. | Sign-up: **It never grows on trees…** Login: **Welcome back.** |
| 1.6–3.4 | A wallet rises from below. One by one the notes arc through depth into it. | **…but practice money? Catch!** / **Your practice money waited.** |
| 3.4–4.0 | The flap closes in 3D and the clasp **stamps**. | — |
| 4.0–5.4 | The camera dives into the clasp. The balance is inked: masked digits (₹••,••,•••) resolve into the real amount. Sign-up also inks *Issued to <name>*. | **Straight into your wallet.** |
| 5.4–6.5 | The rosette opens like an iris onto the wallet page. | — |
Sign-up never says "added" for a returning login. It is always *practice* money.

### 4. Three promises (first sign-up only)
Three full-screen stops, each one colour from the rupee-note family, with one practice note turning in 3D and tilting with the pointer. The iris opens each stop from the previous one's rosette.
1. **Money is a promise.** — Here, the promise is practice: ₹10,00,000 and $10,000, all virtual.
2. **Every price is two people disagreeing.** — One thinks it's cheap. One thinks it's dear. The Desk shows you both.
3. **Make your mistakes on paper.** — Test a strategy here for a week or more. Then decide if it is worth taking to your own broker. → **Start the tour** · Skip

### 5. The watermark tour (interactive)
The screen dims except a clear circle around one part of the app, ringed by the rosette. Each step ends only when you **do** it; then the ring stamps and glides to the next part.
| Step | Ring around | Instruction | Done when |
|---|---|---|---|
| 1 | Command line | **Ask the market a question.** Type `TCS VOL`, then Enter. | A VOL pane is showing |
| 2 | The pane | **Every pane is a lens.** Pick another view from its menu. | The pane's view changes |
| 3 | Markets (Windows list, Android button) | **Choose what to look at.** | A ticker is picked |
| 4 | Account | **Spend paper. Keep the lesson.** Open Account and review a 1-share demo order. | A demo order is confirmed |
| 5 | Your funds | **Your promise, counted.** | 2 seconds, then the final stamp |
Finish: *Tour done. The rest is practice.* Help → **Take the tour** restarts it. Skip is always there.

## Rules that never bend
- Long animations only at the doors (launch, auth, wallet film, promises, tour). Inside the app: 150–250 ms.
- Prices, P&L and charts never animate when they update.
- Green and red only for gains and losses. Lime for the one main action. No gradients, glass, blur or glow. No navy or amber.
- Always *practice* or *virtual* money. Never *earn*, *profit* or *win*.
- Every long animation can be skipped with any click, key or tap, and Android's back gesture.
- Notes are KellyOS's own design.

## Where it lives
`desktop/src/film3d.rs` (the 3D notes), `launch.rs`, `welcome.rs` (wallet film), `promises.rs`, `tour.rs`, and the auth note in `account.rs`. Test with the `test-hooks` feature: `MONIFY_TEST_FILM=launch|login|signup|promises|tour`.
