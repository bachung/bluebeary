# Bluebeary

A fan tribute to **Bluebeary**, the pale-blue Ty Pluffies bear (2002).

- Real-time 3D Bluebeary sculpted from scratch in Three.js: velvet shell-rendered plush, cream muzzle, mint tummy / ears / foot pads, stitched smile, soft shadows between body parts
- Pick him up: drag him around with the mouse (press and hold on touch) and he dangles, flops and bounces back
- Bath day: a 3D washing machine with a real porthole. Start a cycle and he tumbles in the suds, then comes out extra fluffy
- Tricks: hugs, "uppies", listening, dancing, naps, and factoring in polynomial time (click it: he ponders, a thought bubble works out a small sum, Q.E.D.). He runs through them by himself if you just watch
- He follows your cursor, blinks, waves, and travels from section to section as you scroll; boop his nose for a boop
- "Years of love" slider fades him from factory blue to well-loved, next to a real photo
- Bedtime mode (he falls asleep), optional synthesised sound (boops, squeaks, wash rumble, a music-box lullaby)
- Anatomy hotspots, hug counter (saved on your device), chapter colours and a stitched progress thread
- Certificate of Bear Guardianship generator with his 3D portrait (downloads a PNG)

Everything is generated in code: there are no 3D model files, textures or audio files.

## Develop

```bash
npm install
npm run dev
```

## Deploy to GitHub Pages

1. Push this folder to a GitHub repo (default branch `main`).
2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds and publishes on every push.

The build uses relative asset paths, so it works at `user.github.io/repo/` or on a custom domain.
To build by hand: `npm run build` and serve the `dist/` folder.

## One-file version

```bash
npm run build:single
```

Writes `dist-single/index.html`: the whole site (code, fonts, photo) in a single self-contained file you can open straight from disk.

Unofficial fan page. Not affiliated with or endorsed by Ty Inc.
