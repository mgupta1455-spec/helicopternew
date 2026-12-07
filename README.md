# SkyRift 🚁

A modern take on the classic helicopter cave game, built with plain HTML5 Canvas and JavaScript.
No frameworks and no build step, so it deploys to Vercel as a static site.

## Features

- **Hold to climb, release to dive**: mouse, touch, `Space`, `↑` or `W`
- **Gentle start, gradual challenge**: complexity is added one step at a time
  - Levels 1–2: wide, slow, gently curving cave with coins only. Just learn to fly
  - Level 3: pillars appear, small and far apart
  - Level 6: some pillars start moving
  - Up to level 15: speed, cave width, twistiness and pillar density ramp up smoothly, then keep inching up
- **6 visual themes** (Sunset Canyon, Midnight Reef, Emerald Hollow, Neon Abyss, Ember Rift, Glacier Dawn) that rotate per level
- **High-DPI rendering**: sharp on retina laptops and phones
- **Animations**: parallax mountains, twinkling stars, glowing cave edges, a detailed helicopter with spinning rotors, exhaust smoke, coin sparkles, explosions, screen shake and confetti
- **Synthesised sound effects** (Web Audio API, no audio files): rotor chop that reacts to thrust, coin chime, crash, level-up fanfare
- **Responsive**: works on phones in portrait and landscape, tablets and laptops, with safe-area (notch) support
- **Progress saved** in the browser: unlocked levels, best score, mute setting
- Pause (`P` / `Esc`), mute (`M`), auto-pause when you switch tabs, and a phone vibration on crash

## Project structure

```
skyrift/
├── index.html            # Page layout: canvas, HUD and menus
├── css/style.css         # UI styling (glassmorphism, responsive rules)
├── js/audio.js           # Procedural sound effects
├── js/game.js            # Game engine: physics, levels, rendering, input
├── assets/icon.svg       # App icon / favicon
├── manifest.webmanifest  # "Add to Home Screen" support
├── vercel.json           # Vercel config (clean URLs + caching)
└── package.json          # Optional: `npm start` local server
```

## Run it locally

Option 1: double-click `index.html`. It opens in your browser and plays.

Option 2: use a local server (closer to how Vercel serves it):

```bash
npx serve .
# then open http://localhost:3000
```

In VS Code you can also use the **Live Server** extension: right-click `index.html`, then choose "Open with Live Server".

## Push to GitHub

1. Create a new **empty** repository on https://github.com/new (for example `skyrift`). Don't add a README.
2. In a terminal, inside the unzipped `skyrift` folder:

```bash
git init
git add .
git commit -m "Initial commit: SkyRift game"
git branch -M main
git remote add origin https://github.com/<your-username>/skyrift.git
git push -u origin main
```

## Deploy on Vercel

1. Go to https://vercel.com, sign in with GitHub.
2. Click **Add New → Project**, then **Import** your `skyrift` repository.
3. Use these settings:
   - **Framework Preset:** `Other`
   - **Build Command:** leave empty
   - **Output Directory:** leave empty (root)
4. Click **Deploy**. You'll get a URL like `https://skyrift.vercel.app`.

Every `git push` to `main` redeploys automatically.

Alternative (CLI): `npm i -g vercel`, then run `vercel` inside the folder.

## Tweak the game

All tuning lives at the top of `js/game.js`:

| What | Where |
|---|---|
| Gravity / climb power / max fall speed | `GRAV`, `LIFT`, `MAX_VY` |
| When new features appear | `OBSTACLES_FROM`, `MOVING_FROM` |
| How many levels it takes to reach full difficulty | `RAMP_LEVELS` |
| Difficulty curve per level (speed, gap, obstacles, length) | `levelConfig(n)` |
| Colour themes | `THEMES` array: add your own palette |
| Coin value | `COIN_VALUE` |
| Levels shown in the level picker | `MAX_LEVEL_SHOWN` |

Sounds are in `js/audio.js`. Each effect (`coin()`, `crash()`, `levelUp()`) is a few lines of oscillator code you can experiment with.

## Browser support

Works in current Chrome, Edge, Safari (iOS 15+) and Firefox. Sound starts after your first tap or click, because browsers require that.

## License

MIT. Use it, learn from it, ship your own version.
