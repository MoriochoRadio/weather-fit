<img src="docs/readme/banner_en.png" width="100%" alt="Weather Fit — how many layers to wear from leaving until coming home. Solo personal project, Jul – Dec 2026, built with AI coding tools, serverless PWA. 75 outfits · 161 places, 112 tests passing, 12 outfits left by an AI rewrite restored to 75. On the right, a real screen: the answer and layer timeline for leaving at 8 a.m. and returning at 7 p.m.">

<div align="center">

[![Deploy](https://github.com/MoriochoRadio/weather-fit/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/MoriochoRadio/weather-fit/actions/workflows/deploy-pages.yml) ![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black) ![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-2-6E9F18?logo=vitest&logoColor=white)

**See it live → [moriochoradio.github.io/weather-fit](https://moriochoradio.github.io/weather-fit/)**

[한국어](README.md) | **English**

</div>

> [!IMPORTANT]
> A solo project made for personal use. The code and data files were made with AI coding tools (Claude Code · Manus); what I did and what AI did are listed [below](#work-split-with-ai). The app is in Korean; its 75 outfits are a fixed menswear list and the weather is an Open-Meteo forecast, so results can differ from the actual weather or personal taste.

## At a glance

<table>
<tr><th width="130" align="left">Intent</th><td>Turn temperature numbers into one answer, "how many layers and which clothes today", shown right on opening with no wardrobe setup</td></tr>
<tr><th align="left">Period · Team</th><td>Jul – Dec 2026 · solo · personal project</td></tr>
<tr><th align="left">Stack</th><td>TypeScript · React 19 · Vite 7 · Tailwind CSS 4 · Vitest · Open-Meteo forecast API · GitHub Actions · GitHub Pages</td></tr>
<tr><th align="left">My role</th><td><b>Set the problem and goals, handed implementation to AI coding tools and asked for changes while using it, counted the outfits · places · tests that shrank after a rewrite handed to another AI and decided to restore them, published on GitHub Pages</b></td></tr>
<tr><th align="left">Key results</th><td>Deployed web app: <b>75 outfits</b> across 4 styles × 6 temperature bands · <b>161 places</b> in Korea · 75 clothing terms explained<br>Restored <b>75 outfits · 161 places</b> after an AI rewrite left 12 outfits · 5 places · 0 tests (2026-08-14)<br><b>112 tests pass</b> in the check before deploy · all 24 automatic deploys triggered by a code push succeeded (as of 2026-12-24)</td></tr>
</table>

<p align="center">
<a href="#1-why-i-built-it">Why I built it</a> ·
<a href="#2-what-it-does">What it does</a> ·
<a href="#3-how-i-built-it">How I built it</a> ·
<a href="#4-results-and-limits">Results and limits</a> ·
<a href="#5-review">Review</a> ·
<a href="#code-and-running-it">Code and running it</a>
</p>

## 1. Why I built it

I knew the temperature but had to work out each time what clothes it meant. Is 15°C a thin knit or a light jacket, and should I change shoes if rain is coming? I needed something that says "this much thickness for today's weather" without registering a wardrobe first.

| Problem | Today | This project |
|---|---|---|
| **Numbers&nbsp;to&nbsp;clothes** | Reading temperature · rain chance and translating it into clothes by hand | Splits the feels-like temperature into 6 bands and shows a layer count and one outfit |
| **Change&nbsp;over&nbsp;the&nbsp;day** | "Low 3° high 5°" does not tell whether one more layer is needed in the evening | Draws a timeline of what to take off and put on, from leaving until coming home |
| **Getting&nbsp;started** | Registering a wardrobe and taking photos comes first | Answers on opening with no sign-up or login, and keeps records only on that device |

## 2. What it does

Pick a place and the times you leave and return. From the hourly feels-like temperature in between, it gives a one-line answer on how many layers to wear, a layer timeline, and one menswear outfit per style. All calculation runs in the browser, and the chosen place · style · records stay on that device.

<img src="docs/readme/screens_en.png" width="100%" alt="Four real screens on a phone (Seoul forecast, 2026-12-24; app text is in Korean). 1 Answer and layer timeline: leaving at 8 a.m. and returning at 7 p.m. gives 'a knit and a thick padded coat, plus a scarf', a note that the scarf and gloves can come off from 2 p.m. and go back on from 6 p.m., feels-like -6° to 2° from 8:00 to 19:00 with bars for 3 layers plus · 3 layers · 3 layers plus, and a choice of I feel cold · normal · I feel hot. 2 Outfit of the day: tabs for old money · casual · formal · minimal, the outfit 'Navy double coat formal layer' with outer · top · bottom · shoes · accessory, and the outer marked as not owned and replaced by 'the thickest coat or padded jacket you have'. 3 Feels-like by hour: feels-like and temperature lines, a dashed line at 0° where the layer count changes, rain-chance bars, low -3° high 5°. 4 7-day forecast and layers: Dec 24 – 30, 3 layers plus each day with low – high bars">

| Who | What they can do |
|---|---|
| **Someone choosing clothes in the morning** | Pick leave · return times and see how many layers, when to take them off and put them back on, and whether an umbrella or sun cover is needed |
| **Someone who wants an outfit** | See one outfit for today in 4 styles (old money · casual · formal · minimal) and tap "don't have it" on an item to get a substitute |
| **Someone preparing for the week** | Check the layer count per day in the 7-day forecast, tomorrow's 8 a.m. outfit, and what to take out in advance this week |
| **A frequent user** | Install it on the home screen (PWA) and export · import saved looks and wear records as a JSON file |

## 3. How I built it

There is no server; the browser fetches the forecast directly and calculates. The calculation lives in functions under `client/src/engine/` and is checked by tests, and the screen draws the result.

```mermaid
flowchart LR
    A[Goals · requirements<br/>no sign-up · no server] --> B[Open-Meteo forecast<br/>called from the browser]
    B --> C[Validate response<br/>store on device]
    C --> D[Outing-time calculation<br/>6 feels-like bands → layers]
    K[Check after the rewrite<br/>counted, decided to restore] --> E[75 outfits · 161 places<br/>fixed data]
    D --> F[Pick an outfit<br/>same day, same result · rain adjustment]
    E --> F
    F --> G[Screen<br/>React · PWA]
    G --> H[Check, then deploy<br/>tests · GitHub Pages]
    classDef mine fill:#FFFFFF,stroke:#C8322B,stroke-width:3px,color:#C8322B
    classDef plain fill:#FFFFFF,stroke:#9AA0A8,stroke-width:1px,color:#2B3038
    class A,K mine
    class B,C,D,E,F,G,H plain
```

<p align="center"><sub>Thick red border = steps I decided or checked · gray = steps made with AI coding tools</sub></p>

### Work split with AI

| | Work |
|---|---|
| **AI&nbsp;coding&nbsp;tools** | Claude Code: help writing the requirements · design documents, code · data files · tests, the cleanup and restore work, the December screen redesign. Manus: a full rewrite of screens and features on 2026-08-13 – 14. Of the 86 commits up to 2026-12-23, 47 carry a Claude co-author line and 39 come from the Manus rewrite |
| **Me** | Set the problem and goals (instant with no sign-up · no server), used it and asked for changes, counted outfits · places · tests after the rewrite and confirmed what had shrunk, decided to keep the new screens and restore only the data, published on GitHub Pages |

<img src="docs/readme/restore_en.png" width="100%" alt="Numbers counted before and after the AI rewrite. Before the rewrite (2026-08-09, 92465b2): 75 outfits · 161 places · 283 tests · 2 runtime dependencies. After the AI rewrite (2026-08-14 12:51, d2e7390): 12 outfits · 5 places · 0 tests · 51 runtime dependencies. Data restored (2026-08-14 15:04, 102c51b): 75 outfits · 161 places · 79 tests · 8 runtime dependencies. Now (2026-12-23, c7f38ec): 75 outfits · 161 places · 112 tests · 8 runtime dependencies">

<p align="center"><sub>The rewrite cut outfits · places · tests and added unused dependencies. The test count did not return to the 283 from before the rewrite, even after the restore.</sub></p>

<table>
<tr><th width="90" align="left">Situation</th><td>On 2026-08-13 I asked another AI agent (Manus) to "make it better" and got back a full rewrite. Screens and features had grown, but outfits went 75 → 12, places 161 → 5, and tests to 0, and none of the 39 commit titles said so.</td></tr>
<tr><th align="left">Action</th><td>After counting the numbers myself and confirming the loss, I <b>decided to keep the new screens and features</b> and handed Claude Code the work of restoring only the outfit · place · term data and the tests from a backup branch holding the state just before the rewrite. A debug-collection script (about 25 KB) and an analytics tag with unfilled values, both mixed into the public deploy, were removed with the same tool in the cleanup commit before it.</td></tr>
<tr><th align="left">Result</th><td>The restore commit (2026-08-14) brought it to <b>12 → 75 outfits · 5 → 161 places · 0 → 79 tests</b> and added tests to the check before deploy, where 112 run now. The external libraries shipped with the running app (runtime dependencies) went from 51 to 8 in the earlier cleanup commit.</td></tr>
</table>

## 4. Results and limits

| Item | Result |
|---|---|
| Deployment | Running at [moriochoradio.github.io/weather-fit](https://moriochoradio.github.io/weather-fit/) (checked 2026-12-24). No server · API key · login |
| Data | **75 outfits** (4 styles × 6 temperature bands, 4 – 7 per cell) · **161 places** in Korea (10 regions) · 75 clothing terms explained |
| Automatic check | A push to main runs type check → **112 tests** (11 files) → build → deploy. **All 24 push runs succeeded** (10 on the current workflow · 14 on the workflow used before the rewrite); 2 of 10 manual runs failed (commits fixing the deploy setup during the rewrite) (as of 2026-12-24) |
| Restore | After the AI rewrite, 12 outfits · 5 places · 0 tests → **75 outfits · 161 places** · 79 tests (2026-08-14 commit) |

> [!WARNING]
> **Limits** — The app does not know your wardrobe, so whether you own a suggested item is reflected only when you tap "don't have it". The 75 outfits are a fixed list that does not learn taste, and the layer count is a direct mapping of 6 feels-like bands that does not measure fabric thickness. Open-Meteo is the only weather source, so no new forecast arrives if it stops. The 112 tests cover calculation functions and data only, not screen behavior, and since no usage data is sent to a server, how much it is used and whether suggestions were right are not measured.

## 5. Review

I learned that handing an AI agent "improvement" as a whole can add screens and features while the data shrinks, and that **I have to say first what must be kept**. Every rewrite commit read like an ordinary improvement, so the loss showed only when I counted the numbers myself, not from commit messages.

**If I did it again**, I would write down what must be kept (outfit · place counts, tests) before handing it over, and recount those numbers before reading the commit messages when the result comes back.

## Code and running it

| Location | Contents |
|---|---|
| [`client/src/pages/Home.tsx`](client/src/pages/Home.tsx) | The whole screen and forecast loading |
| [`client/src/engine/`](client/src/engine/) | Outing-time calculation · layer count (`plan.ts`), outfit picking (`recommend.ts`), rain · occasion adjustment, tests |
| [`client/src/data/`](client/src/data/) | 75 outfits · 161 places · clothing terms |
| [`client/src/components/`](client/src/components/) | Time picker · layer timeline · feels-like chart |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Type check → tests → build → GitHub Pages deploy |

```bash
pnpm install
pnpm dev      # dev server
pnpm check    # type check
pnpm test     # 112 tests
pnpm build    # writes static files to dist/
```

The deploy workflow uses Node 24 · pnpm 10.4.1, and no API key is needed. `pnpm check` · `pnpm test` · `pnpm build` passed in the GitHub Actions run for the latest commit.

## More

| Document | Contents |
|---|---|
| [Full&nbsp;project&nbsp;notes](docs/프로젝트_기록.md) | The entire previous README (feature table · how a suggestion is chosen · dependencies · limits · retrospective, in Korean) |
| [Branch&nbsp;before&nbsp;the&nbsp;rewrite](https://github.com/MoriochoRadio/weather-fit/tree/backup/pre-managed-sync-20260813) | The state just before the 2026-08-13 rewrite. Development plan · requirements · design · test report (`docs/00 – 03`, in Korean) |
| [Inspection&nbsp;notes](docs/inspection_notes.md) · [Verification&nbsp;notes](docs/verification_notes.md) | Working documents left by the AI agent (Manus) during the rewrite (in Korean) |
| [Design&nbsp;directions](docs/ideas.md) · [Task&nbsp;list](docs/todo.md) | Design brainstorming · outfit image task list from the same time (in Korean) |
| [fit-atlas](https://github.com/MoriochoRadio/fit-atlas) | A workout-log web app made the same way (no server · no account, stored in the browser) |

<sub>Weather data [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) · MIT License · outfits are a fixed list and can differ from the actual weather · taste</sub>
