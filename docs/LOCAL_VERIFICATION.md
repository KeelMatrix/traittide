# Local verification

Use Node.js 24 or 26 and the checked-in lockfile. Run commands from a fresh checkout. On Windows, substitute `npm.cmd` and `npx.cmd` if PowerShell blocks the script shims. Installation needs the npm registry or a populated cache.

```sh
npm ci
npm run verify -- --base /traittide/
```

The [verification script](../scripts/verify.mjs) creates a fresh directory under `output/`. It runs the Vitest suite, TypeScript checks and a production build. Then it checks all of the following locally.

- A multi-seed study with an isogenic reference and a headless replay of a saved condition.
- A mutation-active study and an edited measurement with the original fingerprints. Verification must reject the edit and identify the changed field.
- All three biomes at seed zero, including complete replay comparisons apart from creation time, plus a paired wetlands study.
- All four [experiment records and figures](experiments/README.md) and the [Clover Hollow placement sweep](THE_EIGHTH_ANIMAL.md).

For a quick check during development, use `npm test -- --maxWorkers=2` for the unit suite or run one test file with `npx vitest run src/tests/engine.test.ts`.

## Browser

Install Playwright’s matching Chromium once. On a Linux machine missing system libraries, use `npx playwright install --with-deps chromium` instead.

```sh
npx playwright install chromium
npm run test:browser
```

The [browser wrapper](../scripts/browser-check.mjs) builds the production app at `/traittide/`, starts a loopback server on a free port and runs the [Chromium suite](../browser-tests/) with real module workers. It prints the artifact directory. To select one scenario, keep the extra `--` before Playwright options.

```sh
npm run test:browser -- -- --grep "mutation example"
```

Automated Chromium tests do not establish usability, compatibility with other browser engines or accessibility with assistive technology.

## GitHub Actions and Pages

The [CI workflow](../.github/workflows/ci.yml) checks pushes, pull requests and merge queue entries. It runs the verification script on Linux with Node.js 24 and 26 and on Windows with Node.js 26. A separate Linux job builds the site and runs Chromium against that exact build. To reproduce the browser job after installing Chromium, run these commands from the repository root.

```sh
npm run build -- --base /traittide/
npx playwright test
```

Playwright serves `dist/` on port 49373. After all checks pass on a push to `main` (including a merge) or a manual run on `main`, the deployment job publishes the tested `dist/` to [GitHub Pages](https://keelmatrix.github.io/traittide/). Only the deployment job has permission to publish.

## Serve a production build

```sh
npm run build
npm run serve
```

Open [the root build](http://127.0.0.1:4173/). To test a subpath, pass the same base to both commands. Stop the server with Ctrl+C.

```sh
npm run build -- --base /traittide/
npm run serve -- --base /traittide/
```

Open [the subpath build](http://127.0.0.1:4173/traittide/). Keep the whole `dist/` tree together, including module workers and [license notices](../public/THIRD_PARTY_NOTICES.txt). The local server serves static files. No application backend is required.

## Linux containers

The [Dockerfile](../Dockerfile) separates headless checks, Chromium checks and the static server. Building requires the base images, npm packages and, for the browser target, browser downloads. Tests can run without an external network.

```sh
docker build --target verification --build-arg APP_BASE=/traittide/ -t traittide-verify .
docker run --rm --network none traittide-verify
docker build --target browser-verification -t traittide-browser .
docker run --rm --network none --init --shm-size=384m traittide-browser
docker build --target production --build-arg APP_BASE=/traittide/ -t traittide-local .
docker run --rm --read-only -p 127.0.0.1:4173:8080 traittide-local
```

With the last command running, use the subpath link above. To test that exact build with the host browser, run `npm run test:browser -- --url http://127.0.0.1:4173/traittide/` in a second terminal.
