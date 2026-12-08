# Monify social feed, profiles, AI helper and hosting plan

**Status:** Stages 1 to 3 built on 8 December 2026 (`server/social.ts`, `server/socialRun.ts`, `/app/feed`). Owner decisions and legal advice are still open; the defaults chosen are listed under "Owner decisions needed".
**Read first:** the rules and "Decision needed" in [FEATURE_PLAN.md](FEATURE_PLAN.md). They apply here too, and the legal questions there are not settled.

## The idea

People who use Monify can turn on **social mode** and post their results to a shared feed. Others can read them, learn from them and ask the chat helper about them. Nobody posts anything unless they turn social mode on themselves.

There are two kinds of post:

1. **Backtest results:** a strategy tested on past prices in the Terminal's Lab, with the rules and the numbers from that run.
2. **Practice results:** how a user's practice account or a strategy did over a period of time, from their own practice orders.

Both help people see which strategies held up, which did not, and why.

## Rules for the feed

1. **Social mode is off by default.** Turning it on is a separate choice, with a short note on what others will see. Turning it off hides every post at once.
2. **The app makes the numbers.** A post is made from a saved run (see Step 1 in FEATURE_PLAN.md). Users can write a caption, but they cannot type or edit the returns, win rate or drawdown.
3. **Every result shows its limits:** the dates tested, the stocks, costs included or not, the number of trades, and "Past results do not predict future results. Practice money only."
4. **No tips.** Posts cannot say buy, sell or hold, give price targets, or sell anything. Block phone numbers, Telegram/WhatsApp links and payment links in captions.
5. **No "top returns" leaderboard.** Sort by newest, or by people the user follows. A ranking by profit pushes people to chase lucky results and makes posts look like performance claims.
6. **Show a handle, not a real name.** Users choose what to share. Never show cash balances unless the user ticks that box.
7. **Anyone can report a post.** Reported posts are hidden for review. Limit how often one account can post.

## Pictures and video on posts (decided 8 December 2026)

The owner asked for posts with photos or video next to the backtest results. **The app makes the picture and the video; users do not upload them.**

- **Share card (picture):** the app draws it from the saved run: strategy name, equity curve, return, win rate, drawdown, trade count, dates, and the limits line. The same card is the preview when a post is shared outside the app.
- **Replay clip (video):** an optional short replay of the same run. The equity curve draws trade by trade, each trade lands as a dot, and the numbers count up to their final values. It plays in the feed (muted, stopped until it scrolls into view, a still card for reduced motion). It is drawn live from the saved run JSON, so there is no video file to store. A downloadable MP4 can come later.
- **No user uploads on posts.** A screenshot or video can be edited to show fake returns (breaks rule 2). Text inside an image gets past the caption filter (phone numbers, Telegram links, "buy now"), and uploads need moderation and storage. User photos stay limited to the profile picture.
- The limits line is part of the card and the clip, drawn by the app, not a caption the user can delete.

Build: Stage 1 gets the share card; the replay clip joins Stage 1 if time allows, otherwise Stage 2.

## Profiles

Today an account is only an email, a name and a password, with nothing to change after sign-up. Add a profile page:

- **Profile picture:** upload a photo, crop it to a square and shrink it in the browser before upload (for example 256 × 256 pixels, under 200 KB). Accept JPEG, PNG and WebP only, and remove the photo's hidden details, such as location, when re-saving it. Keep the image on the app's own server (see "Hosting"). Show initials when there is no picture.
- **Handle and short bio** for the feed, separate from the real name. Handles are unique, and the bio uses the same filter as captions.
- **Change password:** ask for the current password, then the new one twice. Sign the user out on every other device afterwards.
- **Change email:** built with the password as the check. Add a confirmation link to the new address once the app can send email.
- **Privacy:** choose what the feed shows (handle only, picture, bio). Turning social mode off hides the profile too.
- **Delete account:** removes posts, picture and practice data, after typing the email to confirm.
- If sign-in moves to Supabase Auth (see "Hosting"), password and email changes go through Supabase instead of the app's own login code.

## AI chat helper

- Off by default. A user turns it on in Settings, or with an "Ask about this" button on a post.
- It explains a post in plain words: what the strategy did, where it lost money, and what to test next. It never gives a buy or sell call (rule 2 in FEATURE_PLAN.md).
- It reads the post's saved numbers as data. Text inside a post cannot give the AI instructions.
- It shows what will be sent before sending.

## Who pays for the AI: owner question

Running AI for every user costs money each time someone asks. That is hard for one person to pay for and look after. The recommended answer is that **each user brings their own API key**:

- The user picks a provider and pastes their key in Settings. Free tiers exist, for example Groq, Google Gemini and OpenRouter's free models. Paid options include Claude and OpenAI.
- **The key stays with the user.** In the browser it is kept on their device. In the Windows app it goes in Windows Credential Manager. The server passes it through for one request and never saves or logs it (rule 6 in FEATURE_PLAN.md).
- No key means no AI. The feed still works without it.
- The owner's own key (`MONIFY_AI_*` in `.env.example`) stays only for the owner's testing, unless the owner decides to pay for others. In that case, add sign-in, per-user limits and a total spending cap first.

Owner decisions needed (built with these defaults until decided: each user brings their own key; the feed is for signed-in users only; both backtests and practice results are allowed; a report hides the post until someone reviews it, and there is no review screen yet; profile pictures are allowed):

- [ ] Each user brings their own key (recommended), the owner pays, or both, with a small free allowance?
- [ ] Is the feed public to everyone, or only to signed-in users?
- [ ] Are practice results allowed in the feed, or only backtests?
- [ ] Who reviews reported posts, and how fast?
- [ ] Profile pictures: allow uploads from the start, or begin with initials only?
- [ ] Get legal advice before launch: public posts of strategy returns on real listed stocks may count as performance claims or advice under SEBI's rules, even with practice money (see "Decision needed" in FEATURE_PLAN.md).

## Build order

### Stage 1: share a backtest

- [x] Profile page (`/app/profile`, `server/profile.ts`): handle, bio, picture upload, change password and email, delete account. Email changes ask for the password; a confirmation link needs an email service, which the app does not have yet.
- [x] A social mode switch in Settings, with a handle and a short profile.
- [x] A "Share" button on a saved Lab run that makes a post from the saved numbers.
- [x] A feed page: newest first, with a card per post (strategy rules, chart, numbers, limits, caption).
- [x] App-made share card and replay clip for each post (see "Pictures and video on posts"). No uploads on posts.
- [x] Database: a `posts` table (id, user, kind, saved run JSON, caption, visibility, created and hidden times) and a `reports` table. Posts belong to their author, and only the author can delete them.
- [x] Caption filter, rate limit, report button and a hide-all switch.
- [x] Tests: nobody else can read a user's posts once social mode is off, edited numbers are rejected, and blocked links are caught.

### Stage 2: practice results and following

- [x] Share a practice account or strategy result over a chosen period.
- [x] Follow people, and a "Following" view of the feed.
- [x] Comments, with the same filter and report button.

### Stage 3: AI helper with the user's own key

- [x] Key settings for a few providers that use the OpenAI-style chat API, plus Claude.
- [x] "Ask about this" on posts and on the user's own runs.
- [x] Clear messages for a wrong key, rate limits and refusals.

## Hosting: Oracle free server (owner decision later)

The owner wants to move off the current host to an Oracle Cloud **Always Free** server for more storage, keep Supabase only for sign-in, and decide the rest later. A possible setup:

- **Oracle server (Ampere Arm, Ubuntu):** runs the app server in Docker (the repo already has a `Dockerfile`), Postgres for trades, posts and profiles, and a folder for profile pictures. Caddy in front for HTTPS.
- **Supabase:** sign-in only (email, Google and similar). The app server checks the Supabase login token on each request and keeps everything else in its own Postgres. This replaces the app's own password code, so plan a move for existing accounts.
- **Backups:** a nightly database dump and picture folder copy to Oracle Object Storage (it has a free allowance too), plus an occasional copy off Oracle.

Check before choosing:

- **The free limits may have changed.** Oracle's Always Free page lists Arm servers with 3,000 CPU hours and 18,000 GB-hours of memory a month (about 4 CPUs and 24 GB of memory running all month). Some 2026 forum posts say the limits were lowered to about 2 CPUs and 12 GB, and that some free servers were switched off. Check the current page and the console before planning.
- **Idle free servers can be taken back.** Oracle reclaims Always Free servers that stay mostly idle for 7 days. A low-traffic site can look idle. Making the account a paid one (still free within the limits) avoids this, and needs a card.
- **Free Arm capacity often runs out** in busy regions, including the Indian ones. The server must be in the account's home region, chosen at sign-up.
- **The owner runs the server:** security updates, the firewall, certificates and backups. No one restores it if it breaks.
- **Data and licences:** moving hosts does not change the legal questions in FEATURE_PLAN.md.

Owner decisions:

- [ ] Move to Oracle now, or after the legal advice?
- [ ] Supabase sign-in only, or Supabase Postgres too?
- [ ] Which Oracle home region?

## Progress

- [ ] Owner decisions above
- [ ] Legal advice
- [x] Stage 1
- [x] Stage 2
- [x] Stage 3
- [ ] Hosting decision
