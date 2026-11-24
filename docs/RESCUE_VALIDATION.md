# Ecosystem Rescue public-alpha verification

This report records the original Phase 4 recipes and controls. The [product-quality verification](QUALITY_VALIDATION.md) records the recalibrated rescues and current production journeys.

Tested locally on November 24, 2026. The reviewed and measured starting revision was `8ba1726cf430dc387c0a809f1cf1d137468a9553`. The application, workers and test suites under test were exactly `a536f16937f8d1d5dfa7e049b6aff67124b522af` on main. The subsequent handoff commit adds documentation, screenshots and the standalone idle measurement. The engine remains 1.4.0. Challenge definitions, attempts and results each have their own version-1 contract. [Player and author guide](ECOSYSTEM_RESCUE.md) · [Rules and limits](CHALLENGE_RULES.md)

## Results

| Environment and work | Observed result |
| --- | --- |
| Windows 10 build 19045 x64, Node 26.7.0, npm 11.4.1 | Fresh installation of 129 packages in an empty task directory. The SHA-256 of both copies of the frozen lockfile was `5aff91af1b471f61ebae69a7ca20ff03bda9132ef054059e19b7910199937014`. |
| Windows integrated verification | 37 test files, 547 tests passed. Vitest took 14.86 s. Strict TypeScript, production build under `/traittide/`, headless replay in all three biomes, paired studies and detection of an altered measurement passed. |
| Windows production Chromium 159.0.8154.6 | 31 of 31 Playwright journeys passed with one worker in 1.4 min. Included real downloads, local IndexedDB, workers, desktop and 390-pixel keyboard journeys. |
| Linux Docker, Debian Bookworm, Node 24.21.0, npm 11.19.0 | Dockerfile frozen install and lockfile comparison. Final source archive passed 547 of 547 in 37 files (29.95 s), strict TypeScript, build and CLI checks. Linux-native Chromium passed 31 of 31 journeys in 1.3 min. Container exited 0. |
| Non-root Alpine production container, UID 1000 | Served `/traittide/` on loopback port 58793 with a read-only filesystem, dropped capabilities and no new privileges. Windows Chromium passed all 31 journeys against that server in 1.2 min, including imported files, persistence, actual assets and module workers. |
| Cross-platform rescue evidence | Windows CLI replay of the actual Linux Chromium export matched every original field. The independently played Windows and Linux attempts had different attempt IDs and identical frozen definitions, accepted commands, progress and full ending checkpoints. |
| macOS portability | All eight locked native packages for Darwin x64 and arm64 declared the matching OS, CPU and SHA-512 integrity. Checked esbuild 0.28.2, Rolldown 1.2.19, TypeScript 7.0.2 and Lightning CSS 1.33.0. Native macOS, Safari, physical touch devices and screen-reader sessions were not run. |

### Measured solutions and counterexamples

Each of the nine attempts below was replayed from its frozen checkpoint. The three built-in cards have verified solutions. Seeded variants and shared definitions get structural and work-limit checks. Their solvability requires separate evidence.

| Rescue | Successful ordinary command | Same expenditure, failed | No intervention, failed |
| --- | --- | --- | --- |
| Meadow refuge, seed 24 | Plant at column 3, row 7 at elapsed 0 for 2 credits. After 8 ticks six creatures remained, with 53.72 food and an eight-tick hold. | Plant at elapsed 70. At the deadline the plant held 60, with only five qualifying ticks. | Six creatures and zero food at the deadline. |
| The lean season, seed 0 | Change base regrowth to 10 for 5 credits at world tick 135. Three of ten starting families remained at tick 255 during recovery, with 14.25 food. | Regrowth 4 retained two starting families and 13.87 food. | One starting family and 2.00 food. |
| Open shore, seed 11 | Make two starting deep-water cells shallow for 2 credits. At elapsed 12, two qualifying crossings and four species remained. | Spend 2 on one deep-water and one dry cell. Only one counts toward restoration. | Four species and zero restored crossings at the deadline. |

The Windows verification preserved the incumbent ecology and genetics checks. A mutation-active paired study recorded 15 heritable births, nine changed offspring and a maximum generation of two. An altered measurement failed verification even with its original fingerprint. The capacity fixture used all 256 commands and ended with 512 living agents and 700 samples in each history. Its start occupied 532,630 bytes and its full evidence 2,580,405 bytes. Replay matched. [Curated actions, scenarios and coordinates](RESCUE_RULES.md) · [Exact capacity probe](CHALLENGE_RULES.md#bounded-capacity-probe)

### Production journeys and failure handling

- Opened the Meadow refuge briefing by keyboard, left the world untouched, reached a truthful failure and retained it. Retried under a new ID, planted through the cell controls, saved, reloaded, reopened paused with the debit intact and completed the rescue. Downloaded the result, replayed it in the actual CLI, reimported it, verified it again, and compared it with the failed attempt.
- Edited a saved personal habitat, named and bookmarked a creature, then authored and tested a scenario from its checkpoint. Compared the original and restored personal checkpoints, journal and saved database row. The exported challenge omitted the personal labels. The personal world returned paused at the same tick. Global shortcuts and the Lab could not mutate it during the attempt.
- Exercised a later import overtaking an earlier one, incompatible frozen starts, worker failure and recovery of a paid edit. Tested an IndexedDB transaction abort, unavailable storage, a corrupt entry, two tabs competing for one revision and all 12 shelf slots occupied. Failed writes preserved the previous committed entry and the current exportable state. Unfinished, abandoned and failed records keep their respective outcomes.
- Unit/worker fixtures covered objective interval endpoints, same-tick commands, deadline precedence, editor introductions versus births, original-family preservation, history pruning, copied nonzero scarcity state, rejected transaction/RNG purity, chunking, restoration, unsupported versions, excessive work and altered evidence. Existing sanctuary, personal-world, season, chronicle, genetics, study and Lab race tests also ran.
- An initial integrated pass under concurrent development load exceeded the existing five-second timeout on a 3,000-tick determinism test. The final gate passed with the original assertion and timeout. A 390-pixel test exposed a 441-pixel Lab header during development. Its corrected two-row navigation passed the original width and keyboard assertions. Browser console/page-error checks passed in the guided journeys.

[Desktop, 1280 × 900](images/rescue-desktop.png) · [Narrow, 390 × 844 viewport and 390 × 1605 full page](images/rescue-narrow.png)

### Load, idle work and retention

Measured three cold Chromium contexts per build on loopback. The table counts unique asset response content lengths through the first ready world preview. The preview worker is included. HTML and the favicon are outside that count. Timings describe this machine and run.

| Measurement | Reviewed baseline | Candidate |
| --- | ---: | ---: |
| Landing scripts, CSS and preview worker | 670,817 bytes | 605,730 bytes |
| Main JS, Vite-reported gzip | 162.46 kB | 142.24 kB |
| DOM content loaded, three visits (ms) | 60 / 49 / 89 | 89 / 62 / 64 |
| Preview observed, three visits (ms) | 265 / 245 / 316 | 313 / 298 / 294 |

The landing downloaded 65,087 fewer uncompressed asset bytes (9.7%). Median observed preview time increased from 265 to 298 ms in this sample. The candidate landing loaded 445,692 bytes of entry JS, 20,814 bytes of shared runtime JS, 52,289 bytes of CSS and the same 86,935-byte preview worker. The rescue workspace (59.02 kB JS, 18.65 kB gzip), rescue worker and Lab panels load on demand.

After the map had settled, the ready and completed Meadow refuge each recorded **zero animation callbacks and zero worker messages over 400 ms**. The probe observes mounted browser behavior and first requires a quiet interval within a 1.5 s bound. An earlier probe that started immediately after two animation frames sometimes counted the map's initial layout redraw. A preliminary invocation against a stale checkout-level `dist` timed out before preview readiness. All reported candidate measurements use the verified output directory.

The shelf allows **12 records and 48 MiB per origin**. Portable files are capped at 12 MiB. A frozen start allows 2 MiB and up to 512 previous commands. Attempts allow 1–3,600 ticks within the engine ceiling, 512 maximum population, one million population-cap × ticks, up to 700 projected samples in each history, 1–4 goals, 0–1,000 credits and up to 256 accepted edits of at most 64 cells each. Storage success follows transaction commit. Recovery after a worker failure uses the last coherent capture. Time away from the app contributes zero ticks.

## Native commands

Commands below are standalone PowerShell lines from the repository root. The install used a task-owned directory so existing workspace dependencies stayed intact. The output paths identify this run. The CLI preserves existing files, so repeat runs need fresh output names.

```powershell
New-Item -ItemType Directory -Path output/rescue-frozen-426d
Copy-Item -Path package.json,package-lock.json -Destination output/rescue-frozen-426d
npm.cmd ci --offline --no-audit --no-fund --prefix output/rescue-frozen-426d
Get-FileHash -Algorithm SHA256 -Path package-lock.json,output/rescue-frozen-426d/package-lock.json
rtk proxy npm.cmd run verify -- --base /traittide/
rtk proxy npm.cmd run test:browser
node --import tsx scripts/challenge.ts run --scenario lean-season --solution --output output/rescue-lean-win-426d.json
node --import tsx scripts/challenge.ts run --scenario lean-season --shortfall --output output/rescue-lean-short-426d.json
node --import tsx scripts/challenge.ts validate --input output/rescue-lean-win-426d.json
node --import tsx scripts/challenge.ts verify --input output/rescue-lean-win-426d.json --output output/rescue-lean-verified-426d.json
node --import tsx scripts/challenge.ts verify --input output/rescue-linux-result-426d.json --output output/rescue-linux-on-windows-426d.json
```

The baseline build line ran on the reviewed source before implementation. The verified candidate came from the integrated gate's own output.

```powershell
rtk proxy npx.cmd vite build --base /traittide/ --outDir output/rescue-baseline-426d
node scripts/measure-landing.mjs output/rescue-baseline-426d | Tee-Object -FilePath output/rescue-load-baseline-426d.jsonl
node scripts/measure-landing.mjs output/verification-iOGIhB/dist --idle | Tee-Object -FilePath output/rescue-load-final-426d.jsonl
node --input-type=module -e "import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';const p=JSON.parse(readFileSync('package-lock.json')).packages;for(const c of ['arm64','x64']) for(const prefix of ['@esbuild/darwin-','@rolldown/binding-darwin-','@typescript/typescript-darwin-','lightningcss-darwin-']){const k='node_modules/'+prefix+c,v=p[k];assert(v.os.includes('darwin')&&v.cpu.includes(c)&&v.integrity.startsWith('sha512-'));console.log(k,v.version)}"
```

## Linux and production runtime

The dependency stage compares its lockfile byte-for-byte after `npm ci`. The verification stage used an exact Git archive and no network. The production server used a kernel-assigned loopback port. Resource labels and retained local evidence distinguish this run from other local projects.

```powershell
docker system df
docker buildx create --name traittide-rescue-1124-426d --driver docker-container --driver-opt memory=2g,cpu-quota=200000
docker buildx build --builder traittide-rescue-1124-426d --target browser-dependencies --output type=cacheonly .
docker buildx build --builder traittide-rescue-1124-426d --load --target browser-verification --build-arg TRAITTIDE_RUN=traittide-rescue-1124-426d --tag traittide-rescue-check:1124-426d .
git archive --format=tar --output=output/rescue-426d.tar a536f16937f8d1d5dfa7e049b6aff67124b522af
docker run --detach --name traittide-rescue-check-1124-426d --label org.traittide.run=traittide-rescue-1124-426d --cpus 2 --memory 1536m --shm-size 256m --pids-limit 256 --network none --mount "type=bind,source=${PWD}\output\rescue-426d.tar,target=/tmp/rescue.tar,readonly" traittide-rescue-check:1124-426d sh -ec 'tar -xf /tmp/rescue.tar -C /app && node --version && npm --version && npm run verify -- --base /traittide/ && npm run test:browser'
docker buildx build --builder traittide-rescue-1124-426d --load --target production --build-arg TRAITTIDE_RUN=traittide-rescue-1124-426d --build-arg APP_BASE=/traittide/ --tag traittide-rescue-runtime:1124-426d .
docker run --detach --name traittide-rescue-runtime-1124-426d --label org.traittide.run=traittide-rescue-1124-426d --cpus 1 --memory 256m --pids-limit 64 --read-only --cap-drop ALL --security-opt no-new-privileges --publish 127.0.0.1::8080 traittide-rescue-runtime:1124-426d
docker port traittide-rescue-runtime-1124-426d 8080/tcp
docker exec traittide-rescue-runtime-1124-426d id -u
rtk proxy npm.cmd run test:browser -- --url http://127.0.0.1:58793/traittide/
docker logs traittide-rescue-check-1124-426d 2>&1 | Set-Content output/rescue-linux-426d.log
docker cp traittide-rescue-check-1124-426d:/app/output/browser-Rxho6v/results/rescue-intro-rescue-retain-8e8dd-verifies-a-portable-success/rescue-result.json output/rescue-linux-result-426d.json
```

## Resource and cleanup ledger

| Task-owned resource | Exact container ID | Image and logical size |
| --- | --- | --- |
| Linux check | `249ac732ca786ca3b41396d6f9b4c10422c8015c7494a18f7bc59b9a69029d76` | `sha256:7e9cd3e6c9f9c78e1845aaee144a850e167f859650dd18a1b56981da42b39c2b`, 1,094,633,168 bytes |
| Production server | `b0a854784359124124053493ce22a12426309cbe2569e721e70b6c1ba167949b` | `sha256:807ab80c82736dc05c0cd15aa616cee91143a9e14aa6b2da04bf1587c9a14f0f`, 171,796,467 bytes |
| Dedicated BuildKit | `29ebce94559decae228db82d910fab3f76ff68064feda634d63572b2fce5dcb1` | Shared BuildKit image retained. Builder limited to two CPUs and 2 GiB. |

```powershell
docker inspect --format '{{.Id}} {{.Name}} {{.Image}} {{.Config.User}}' traittide-rescue-runtime-1124-426d traittide-rescue-check-1124-426d
docker stop b0a854784359124124053493ce22a12426309cbe2569e721e70b6c1ba167949b
docker rm b0a854784359 249ac732ca78
docker buildx du --builder traittide-rescue-1124-426d
docker buildx prune --builder traittide-rescue-1124-426d --all --force
docker buildx rm --keep-state traittide-rescue-1124-426d
docker ps -a --filter ancestor=7e9cd3e6c9f9 --format '{{.ID}}'
docker ps -a --filter ancestor=807ab80c8273 --format '{{.ID}}'
docker image rm traittide-rescue-check:1124-426d traittide-rescue-runtime:1124-426d
docker ps -a --filter label=org.traittide.run=traittide-rescue-1124-426d --format '{{.ID}}'
docker image ls --filter label=org.traittide.run=traittide-rescue-1124-426d --format '{{.ID}}'
docker volume inspect --format '{{.Name}}' buildx_buildkit_traittide-rescue-1124-426d0_state
docker system df
```

Both ancestor checks were empty before image removal. The final run-label checks found zero containers and zero images. Docker reported **2.723 GB** removed from the dedicated cache. The builder state volume was retained. Shared Docker totals changed from 14 images (15.06 GB), zero containers, five volumes (21.95 MB) and 263 cache entries (30.69 GB) to 19 images (15.91 GB), three containers (749.1 MB), six volumes (25.85 MB) and 276 cache entries (31.54 GB). The daemon contains other projects. Host disk-space reclamation was not measured.

Local cleanup removed **172,600,444 bytes** of inspected task-owned install, archive and intermediate test files, measured by file length. Retained **12,896,513 bytes** of final local evidence under `output/`, including `verification-iOGIhB`, `browser-0YiHBS`, `browser-vakqOG`, the Linux log and download, cross-platform verification and load samples. The two screenshots are also checked into `docs/images/`.

## Repository preflight and coverage boundary

Read-only repository checks showed private visibility, disabled Actions and Pages, zero tracked workflows, zero remote workflows and prior workflow runs, zero active repository hooks and zero deployments. The previous main revision had zero check suites and zero external statuses. The remote main ref was the reviewed baseline. All production and CLI verification above ran locally.

No release blocker was observed in the tested Chromium workflows. Native macOS, non-Chromium browsers, real mobile hardware and assistive-technology sessions remain outside the tested matrix. Storage is origin-local. Users must retain an export to transfer a challenge or keep it across browser data removal.
