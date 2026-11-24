# Living Ecology verification

Verified on November 24, 2026. The checkout began clean on main at `1623b8b4c9e861efe6a8108fb376cf00a3cd0152`. The final application and test revision was `bb191b66b921a7feb934a1838e30dba7aab709a8`. The subsequent documentation commit records the results. Engine 1.4.0 writes result, study and checkpoint schema 2. A portable personal world wraps the checkpoint and its separately validated journal in envelope version 1.

## Production and headless results

| Environment | Executed against this milestone | Observed result |
| --- | --- | --- |
| Windows x64, build 19045, Node 26.7.0, npm 11.4.1 | Offline frozen install, Vitest with two workers, strict TypeScript, production build at `/traittide/`, real experiment and study CLIs | 129 packages installed. All 516 tests in 33 files passed. The lockfile and installed copy had SHA-256 `5AFF91AF1B471F61EBAE69A7CA20FF03BDA9132EF054059E19B7910199937014`. |
| Windows production Chromium 159.0.8154.6 | One worker on a local Vite production build, including worker assets and IndexedDB | 22 of 22 scenarios passed in 44.1 seconds. |
| Linux x64, Debian, Node 24.21.0, npm 11.19.0 | Frozen npm install with byte-identical lock, archived source, integrated verification and Linux-native Chromium with one worker | 516 of 516 tests and 22 of 22 browser scenarios passed. Strict TypeScript, build and CLI evidence checks passed. Container exited zero. Browser suite took 37.0 seconds. |
| Alpine production image, UID 1000 | Read-only server at `http://127.0.0.1:54630/traittide/`, tested with Windows Chromium and one worker | 22 of 22 browser scenarios passed in 37.3 seconds against the served production assets and workers. |
| Linux browser export → Windows CLI | Continued the downloaded personal world for one tick with the same serializer and engine | At tick 146 the entire Windows envelope matched both the Linux browser's next export and the Linux CLI output. The creature Sorrel, its family Alder, their retained facts, the intervention, the environment, cached decisions and RNG state all survived. |
| macOS portability | Checked the frozen lock's platform, architecture and SHA-512 integrity fields for both Darwin arm64 and x64 | Eight entries passed, covering esbuild 0.28.2, Rolldown's binding 1.2.19, TypeScript's binding 7.0.2 and Lightning CSS 1.33.0. Native macOS execution was **not run**. |

The 390-pixel-wide journey created a Family grove with seed 24, bookmarked its creature and family, waited for scarcity, inspected local regrowth, marked a sanctuary with the keyboard, selected its intervention fact, followed the family through Lab, saved, reloaded and continued. An independently renamed duplicate and an imported original retained their respective names. A second real fixture took creature #6 across its old-age death at tick 155. Its recorded identity and cause remained visible until the user explicitly inspected a living relative. An empty dryland habitat continued through recovery with no creatures or plant sites.

The same suites exercised quota abort after a successful put, concurrent-tab conflicts, unavailable storage, damaged records, stale workers and competing imports. The settled paused editor registered zero animation callbacks during its 240 ms observation window. A worker test also left a live world inactive for 120 simulated wall-clock seconds before explicit resumption and compared different playback speeds at the same tick. Browser scenarios asserted page and console error lists where instrumented.

The integrated CLI checks compared full biome replay evidence, reproduced matched pairs and detected an altered energy measurement whose fingerprint still matched. The constant-condition six-run fingerprints were `7b1ec99a`, `ba4e6c0f`, `32740ca0`, `4f386539`, `9a5bba88` and `a1f5b1e1`. The mutation-active fixture recorded 15 heritable births, nine offspring with changed genes and a maximum generation of two.

## Ecological measurements and limits

The fixed cohort ran all three biomes at seeds 0, 24 and 42 in seasonal and constant conditions for 3,600 ticks each. All 18 trajectories started with 30 creatures. Wetlands seed 24 recorded 49 births, 53 deaths, 26 survivors, seven living heritable lineages of 22 and a maximum generation of four. Drylands seed 24 recorded 12 births, 40 deaths and two surviving creatures. All 22 heritable lineages had died out. Both experienced ten dry spells. For seed 24, the northwest dryland plants averaged 0.82 energy at onset, 0.28 when recovery began and 0.98 when the local event ended. The full table includes all seeds, constant-condition populations, redistribution counts and the measurements behind these examples. [Environmental model and calibration](ENVIRONMENT.md)

The seasonal wetlands CLI at seed 24 produced state fingerprint `4b4c997d` and quadrant sequence `0111012012`. In the separate 900-tick paired study the respective schedules for seeds 0, 24 and 42 were `320`, `011` and `202`. Each schedule matched across the mutation treatments for its seed.

| Meadow seed 24, eight creatures and four families tracked | Lifetime facts | Recent world facts | Transported chronicle bytes | Full checkpoint bytes |
| ---: | ---: | ---: | ---: | ---: |
| Tick 360 | 164 | 128 | 23,375 | 129,743 |
| Tick 3,600 | 373 | 128 | 22,158 | 227,716 |
| Tick 7,200 | 464 | 128 | 20,273 | 370,036 |

Each measurement restored the JSON checkpoint and matched the uninterrupted state fingerprint. Detailed subject tracks retain up to 32 facts each. The final 7,200-tick world still counted all 464 facts. Metric and genetics histories have separate bounds. Measurements here are serialized UTF-8 lengths, rather than heap measurements. Up to eight worlds share 48 MiB per browser origin, with a 16 MiB limit per portable file. Personal observations record up to eight creature and four family bookmarks plus the current subjects. The default mixed world caps its living population at 216 and Family grove at 120. [World and retention limits](LIVING_WORLDS.md)

During integration, the obsolete-version fixture assigned version 2, which now denotes the current format. The corrected regression explicitly rejects obsolete version 1 and future version 3. The final builds emitted Vite's size advisory for the 520.79 kB main JavaScript chunk (162.46 kB gzip). The simulation checks establish consistency for these model rules and seeds. They do not establish a fitness advantage or explain an individual animal's movement.

## Reproduction commands

Run from the repository root. Each command below is a standalone PowerShell invocation. The frozen install used an isolated subdirectory so the application's existing installation stayed available.

```powershell
New-Item -ItemType Directory -Force output/ecology-frozen-1124-822f | Out-Null
Copy-Item -LiteralPath package.json,package-lock.json -Destination output/ecology-frozen-1124-822f
npm.cmd ci --offline --no-audit --no-fund --prefix output/ecology-frozen-1124-822f
Get-FileHash package-lock.json,output/ecology-frozen-1124-822f/package-lock.json
rtk proxy npm.cmd run verify -- --base /traittide/
rtk proxy npm.cmd run test:browser
rtk proxy npm.cmd run test:browser -- --url http://127.0.0.1:54630/traittide/
node --import tsx scripts/observe-ecology.ts | Tee-Object -FilePath output/ecology-calibration-822f.jsonl
node --import tsx scripts/headless.ts --biome wetlands --community family-grove --seed 24 --environment seasonal --ticks 3600
node --import tsx scripts/natural-selection.ts --biome wetlands --community family-grove --environment seasonal --seeds 0,24,42 --ticks 900 --stdout
node --import tsx scripts/headless.ts --checkpoint output/ecology-linux-journal-822f/field-journal.json --ticks 1 --output output/ecology-continued-windows-822f.json
node --input-type=module -e "import assert from 'node:assert/strict';import{readFileSync}from'node:fs';const file=p=>JSON.parse(readFileSync(p));const w=file('output/ecology-continued-windows-822f.json');assert.deepEqual(w,file('output/ecology-linux-journal-822f/field-journal-next.json'));assert.deepEqual(w,file('output/ecology-linux-journal-822f/cli-field-journal-next.json'));console.log(w.name,w.checkpoint.tick,w.view.journal);"
node --import tsx --input-type=module -e "import assert from 'node:assert/strict';import {Simulation} from './src/engine/Simulation.ts';import {livingWorldConfig} from './src/experiments/livingWorld.ts';const s=new Simulation(livingWorldConfig('meadow',24));s.trackStories(s.agents.slice(0,8).map(a=>a.id),s.agents.filter(a=>a.lineageId).slice(0,4).map(a=>a.lineageId));for(const tick of [360,3600,7200]){s.step(tick-s.tick);const c=s.checkpoint(),v=s.snapshot().chronicle;assert.equal(Simulation.restore(JSON.parse(JSON.stringify(c))).stateHash(),s.stateHash());console.log(tick,v.nextId-1,v.recent.length,Buffer.byteLength(JSON.stringify(v)),Buffer.byteLength(JSON.stringify(c)));}"
node --input-type=module -e "import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';const p=JSON.parse(readFileSync('package-lock.json')).packages;for(const cpu of ['arm64','x64']) for(const prefix of ['@esbuild/darwin-','@rolldown/binding-darwin-','@typescript/typescript-darwin-','lightningcss-darwin-']) {const k='node_modules/'+prefix+cpu,v=p[k];assert(v.os.includes('darwin')&&v.cpu.includes(cpu)&&v.integrity.startsWith('sha512-'));console.log(k,v.version)}"
```

## Docker run and cleanup

The task label was `org.traittide.run=traittide-ecology-1124-822f`. The verification image provided frozen dependencies and Chromium. The Linux command unpacked the final Git archive before running the suites. The bounded production build produced the same image ID for its two local tags.

```powershell
docker buildx create --name traittide-ecology-1124-822f --driver docker-container --driver-opt memory=2g,cpu-quota=200000
docker buildx build --builder traittide-ecology-1124-822f --target browser-dependencies --output type=cacheonly .
docker buildx build --builder traittide-ecology-1124-822f --load --target browser-verification --build-arg TRAITTIDE_RUN=traittide-ecology-1124-822f --tag traittide-ecology-check:1124-822f .
git archive --format=tar --output=output/ecology-1124-822f.tar bb191b66b921a7feb934a1838e30dba7aab709a8
docker run --detach --name traittide-ecology-check-1124-822f --label org.traittide.run=traittide-ecology-1124-822f --cpus 2 --memory 1536m --shm-size 256m --pids-limit 256 --network none --mount "type=bind,source=${PWD}\output\ecology-1124-822f.tar,target=/tmp/ecology.tar,readonly" traittide-ecology-check:1124-822f sh -ec 'tar -xf /tmp/ecology.tar -C /app && node --version && npm --version && npm run verify -- --base /traittide/ && npm run test:browser'
docker buildx build --builder traittide-ecology-1124-822f --load --target production --build-arg TRAITTIDE_RUN=traittide-ecology-1124-822f --build-arg APP_BASE=/traittide/ --tag traittide-ecology-runtime:1124-822f .
docker buildx build --builder traittide-ecology-1124-822f --load --target production --build-arg TRAITTIDE_RUN=traittide-ecology-1124-822f --build-arg APP_BASE=/traittide/ --tag traittide-ecology-runtime:1124-822f-final .
docker run --detach --name traittide-ecology-runtime-1124-822f --label org.traittide.run=traittide-ecology-1124-822f --cpus 1 --memory 256m --pids-limit 64 --read-only --cap-drop ALL --security-opt no-new-privileges --publish 127.0.0.1::8080 traittide-ecology-runtime:1124-822f-final
docker port traittide-ecology-runtime-1124-822f 8080/tcp
docker exec traittide-ecology-runtime-1124-822f id -u
docker cp traittide-ecology-check-1124-822f:/app/output/browser-hASEvz/results/living-ecology-a-field-jou-139b1--intervention-and-reopening output/ecology-linux-journal-822f
docker logs traittide-ecology-check-1124-822f 2>&1 | Set-Content output/ecology-linux-822f.log
```

| Task resource | Inspected container | Inspected image | Disk accounting |
| --- | --- | --- | --- |
| Linux verification | `8dcc9a94d27f` | `4d1803d95f7d` | 1,094,423,853 bytes |
| Production runtime | `da35eb4c8b2c` | `cea4fe77275c` | 171,614,372 bytes |
| Dedicated BuildKit | `4e727311c872` | Shared BuildKit image retained | 1.833 GB dedicated cache reclaimed |

```powershell
docker stop da35eb4c8b2c
docker rm da35eb4c8b2c 8dcc9a94d27f
docker buildx prune --builder traittide-ecology-1124-822f --all --force
docker buildx rm --keep-state traittide-ecology-1124-822f
docker ps -a --filter ancestor=4d1803d95f7d --format '{{.ID}}'
docker ps -a --filter ancestor=cea4fe77275c --format '{{.ID}}'
docker image rm traittide-ecology-check:1124-822f traittide-ecology-runtime:1124-822f traittide-ecology-runtime:1124-822f-final
docker ps -a --filter label=org.traittide.run=traittide-ecology-1124-822f --format '{{.ID}}'
docker image ls --filter label=org.traittide.run=traittide-ecology-1124-822f --format '{{.ID}}'
docker volume inspect --format '{{.Name}}' buildx_buildkit_traittide-ecology-1124-822f0_state
docker system df
```

Both ancestor queries returned zero containers before tag removal. Final task-label queries returned zero containers and zero images. The builder state volume was retained. The shared daemon started with 14 images (15.06 GB), zero containers, four volumes (16.8 MB) and 29.82 GB of build cache. It ended with 16 images (15.9 GB), zero containers, five volumes (21.95 MB) and 30.46 GB of build cache. Cleanup targeted the inspected task-owned resources.

Local cleanup removed 170,424,529 bytes of inspected task-owned installation, archive and intermediate test output. Retained evidence totals 10,119,985 bytes in `output/`, including `verification-cH05iq`, `browser-uR9PsO`, `browser-boKp74`, the Linux journal and log, calibration and Windows continuation.

## Repository checks

The repository-scoped preflight found a private, personal repository, GitHub Actions disabled, Pages disabled, zero active repository webhooks, zero deployments and no workflow files. The previous main push at the reviewed baseline had zero check suites and zero external statuses. Verification used local processes and containers.
