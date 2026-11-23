# Living Worlds verification · November 23, 2026

The initial frozen installation used a clean checkout of `KeelMatrix/traittide` at `2527bb545c34923455511069d3ca176c67c580e8`. The baseline passed 418 tests. The existing canonical checkout was clean at that same commit and received a fast-forward. Its final verification run at `afabae8` passed from `Documents/Programming/vibe/TraitTide/TraitTide` with separate artifacts in `output/verification-wv8ij5`. Engine implementation is in `038de4e`, generated recipe version 2 in `317d71a`, and final camera behavior in `13dcdb4`. The engine is 1.2.0 and the habitat generator is version 1.

| Environment | Executed checks | Observed result |
| --- | --- | --- |
| Native Windows 10 x64, build 19045, Node 26.7.0, npm 11.4.1 | Frozen install, Vitest, strict TypeScript, production build at `/traittide/`, real CLI runs, study verification | 434 tests passed. An isolated frozen install of the canonical package files preserved SHA-256 `5AFF91AF1B471F61EBAE69A7CA20FF03BDA9132EF054059E19B7910199937014` byte-for-byte. The installed lockfile matched Git blob `23595cc6314c4e1ef8ba48aaf1097b755b7ee6f2`. |
| Native Windows Chromium 159.0.8154.6 | Production assets, preview and simulation workers, cold startup failure, stale previews, seed zero, focus, narrow layout, following, Lab switching, study verification and CLI replay of a download | Eight Playwright tests passed with one worker. The complete suite, including the amended resize assertion, passed again in the canonical checkout (output/browser-fxkHDy). |
| Debian Bookworm x64 container, Node 24.21.0, npm 11.19.0 | Frozen install with byte comparison of the lockfile, full headless verification under `--network none` | 434 tests passed. TypeScript, subpath build, fixed-seed references, mutation-active studies and all biome replays passed. |
| Alpine production container, Windows Chromium | Actual loopback-published static server and module workers at `/traittide/` | Eight tests passed. The final image also passed the amended end-to-end follow, resize and replay test. Runtime UID 1000, read-only root filesystem, 1 CPU, 256 MiB. |
| Linux-native Chromium 159.0.8154.6 | Offline production browser suite from the canonical Git archive, one Playwright worker | Eight tests passed, including a Linux browser download reproduced by the Windows CLI. |
| macOS ARM64 and x64 | Static review of the frozen lockfile | Native packages present for esbuild, Rolldown, TypeScript and Lightning CSS on both architectures. Native macOS execution **not run**. |

## Scientific evidence

Each seed-zero recipe ran for 60 ticks in both Windows Node and Linux Node. All fields in each result agreed exactly after excluding its creation timestamp. Each result also replayed through the real headless CLI. The wetland study used seeds 0 and 1, 90 ticks per condition, and reproduced all four completed conditions. The classic mutation-active reference still measured 15 heritable births, 9 changed offspring and maximum generation 2.

| Biome | Habitat ID, seed 0 | Fingerprint, tick 60 |
| --- | --- | --- |
| Meadow | `hab1-3a503283` | `d7f6bd1d` |
| Drylands | `hab1-5b030347` | `9f4377d9` |
| Wetlands | `hab1-b6f77f22` | `8e19692d` |

For seed 42, ten constructions of each beginner recipe were timed on Windows. Below are medians for full simulation construction. Sizes are UTF-8 JSON byte counts at tick zero. Worker structured-clone transfer has different encoding and overhead. The rightmost columns summarize one ordinary 900-tick run per biome, starting with 54 creatures. These are observations for one seed and horizon.

| Biome | Median construction | Terrain bytes | Snapshot bytes | Final population | Births / deaths | Heritable births / changed offspring | Final fingerprint |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Meadow | 0.946 ms | 8,560 | 54,618 | 38 | 14 / 30 | 7 / 4 | `27f93711` |
| Drylands | 0.845 ms | 8,244 | 50,986 | 32 | 8 / 30 | 3 / 1 | `ba5a8ebb` |
| Wetlands | 0.864 ms | 8,398 | 54,662 | 40 | 17 / 31 | 9 / 3 | `065d245d` |

The worker test observed one terrain grid per epoch, zero scheduled timers during pause, and no extra publications over two seconds of simulated timer time. Native Chromium recorded zero animation callbacks during a settled 300 ms pause. The final idle static-server container showed 0.00% CPU and 18.62 MiB in one Docker sample. That sample measures the server process. Simulation and rendering run in the browser.

## Local commands

Run each command from the project root. Verification scripts allocate unique output directories. The external URL checks below used the actual ephemeral ports assigned during this run.

```powershell
npm.cmd ci --no-fund --no-audit
npm.cmd test -- --maxWorkers=2
npm.cmd run verify -- --base /traittide/
npm.cmd run test:browser
npm.cmd run test:browser -- -- --grep "starts the previewed"
npm.cmd run test:browser -- --url http://127.0.0.1:62049/traittide/
npm.cmd run test:browser -- --url http://127.0.0.1:62400/traittide/ -- --grep "starts the previewed"
```

The illustration review caught off-screen habitat when following a creature near a bank, a zoom reset on resize and low-contrast text over water. The committed [screenshots](images/living-worlds.png) come from the production build after those corrections. Windows headless evidence is in `output/verification-UxsYBl`, the Linux copy in `output/linux-worlds-a918`, and the final Windows screenshot set in `output/browser-4RjxC0` on the verification machine.

Reproduce the construction and snapshot measurement with this one-liner. Timing varies by machine and load.

```powershell
node --import tsx --input-type=module -e "import {Simulation} from './src/engine/Simulation.ts';import {livingWorldConfig} from './src/experiments/livingWorld.ts';for(const biome of ['meadow','drylands','wetlands']){const c=livingWorldConfig(biome,42),ms=[];for(let i=0;i<10;i++){const t=performance.now();new Simulation(c);ms.push(performance.now()-t)}ms.sort((a,b)=>a-b);const s=new Simulation(c),bytes=v=>Buffer.byteLength(JSON.stringify(v)),terrain=s.world.terrain;console.log(biome,terrain.id,(ms[4]+ms[5])/2,bytes(terrain),bytes(s.snapshot()));s.step(900);const r=s.result(),g=r.genetics.final;console.log(r.summary.population,r.summary.births,r.summary.deaths,g.heritableBirths,g.mutatedOffspring,r.stateHash)}"
```

## Container procedure

Docker Engine 29.7.2 ran Linux x64. All application images and test containers used the label `org.traittide.run=traittide-worlds-1123-a918`. Build cache belonged to the dedicated `traittide-worlds-1123-a918` builder. Before the run, `docker system df` reported 13 images (14.81 GB), zero containers, two volumes (7.195 MB), and 28.12 GB of build cache. One initial builder, `be62d6687e06`, rejected a BuildKit startup option. It was inspected and removed with `--keep-state`. Its replacement, `6f4d18031288`, used the resource limits below.

These commands describe the run from a project checkout. The two production passes used different ephemeral loopback ports. Each command is a separate invocation.

```powershell
docker system df
docker buildx create --name traittide-worlds-1123-a918 --driver docker-container --driver-opt memory=2g,cpu-quota=200000
docker buildx build --builder traittide-worlds-1123-a918 --target dependencies --output type=cacheonly .
docker buildx build --builder traittide-worlds-1123-a918 --load --target verification --build-arg TRAITTIDE_RUN=traittide-worlds-1123-a918 --build-arg APP_BASE=/traittide/ --tag traittide-worlds-verify:a918 .
docker run --name traittide-worlds-headless-a918 --label org.traittide.run=traittide-worlds-1123-a918 --cpus 2 --memory 1536m --network none traittide-worlds-verify:a918
docker cp traittide-worlds-headless-a918:/app/output/verification-MYb1ye output/linux-worlds-a918
docker buildx build --builder traittide-worlds-1123-a918 --load --target production --build-arg TRAITTIDE_RUN=traittide-worlds-1123-a918 --build-arg APP_BASE=/traittide/ --tag traittide-worlds-production:a918 .
docker run --detach --name traittide-worlds-runtime-a918 --label org.traittide.run=traittide-worlds-1123-a918 --cpus 1 --memory 256m --read-only --cap-drop ALL --security-opt no-new-privileges --publish 127.0.0.1::8080 traittide-worlds-production:a918
docker port traittide-worlds-runtime-a918 8080/tcp
docker buildx build --builder traittide-worlds-1123-a918 --load --target production --build-arg TRAITTIDE_RUN=traittide-worlds-1123-a918 --build-arg APP_BASE=/traittide/ --tag traittide-worlds-production-final:a918 .
docker run --detach --name traittide-worlds-final-a918 --label org.traittide.run=traittide-worlds-1123-a918 --cpus 1 --memory 256m --read-only --cap-drop ALL --security-opt no-new-privileges --publish 127.0.0.1::8080 traittide-worlds-production-final:a918
docker port traittide-worlds-final-a918 8080/tcp
docker exec traittide-worlds-final-a918 id -u
docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' traittide-worlds-final-a918
```

The Linux browser image has a separate build target. Its dependency stage installs Chromium Headless Shell and system libraries. The application runtime image ships static assets and the non-root server only. For this run, the image build reused the clean checkout's dependency cache. The test container unpacked the canonical Git archive over the application source before building. The browser suite then ran offline.

```powershell
docker buildx build --builder traittide-worlds-1123-a918 --load --target browser-verification --build-arg TRAITTIDE_RUN=traittide-worlds-1123-a918 --tag traittide-worlds-browser:a918 .
git archive --format=tar --output=output/living-worlds-a918-canonical.tar afabae8
docker run --name traittide-worlds-chromium-a918 --label org.traittide.run=traittide-worlds-1123-a918 --cpus 2 --memory 1536m --shm-size 256m --pids-limit 256 --network none --mount "type=bind,source=${PWD}\output\living-worlds-a918-canonical.tar,target=/tmp/canonical.tar,readonly" traittide-worlds-browser:a918 sh -ec 'tar -xf /tmp/canonical.tar -C /app && node --version && npm --version && npm run test:browser'
```

Linux-native Chromium Headless Shell 159.0.8154.6 on Debian x64 passed all eight production tests in 18.7 seconds with one Playwright worker. The canonical Windows CLI replayed the Linux browser's downloaded seed-zero wetlands result at tick 7. All deterministic measurements matched, including habitat ID `hab1-b6f77f22` and state fingerprint `f7549e16`. The evidence is in `output/linux-chromium-worlds-a918`.

### Resource cleanup

| Use | Inspected container | Inspected image |
| --- | --- | --- |
| Linux headless | `f5ac389d396c` | `a645bc704836` |
| First production pass | `3da237749982` | `8ae6af8257a3` |
| Final production pass | `af38296edbb7` | `5706fc3e2576` |
| Linux-native Chromium | `6e960cf1909e` | `014763401c1e` |

The four test containers were removed after inspection. The exact-label image prune reclaimed **1.037 GB**. The dedicated builder reported **1.835 GB** reclaimed. The state volume was retained with `--keep-state`. The final label queries returned zero images and zero containers. Docker retained the shared BuildKit image, volumes and other builders' caches. Final daemon totals were 14 images (15.06 GB), zero containers, three volumes (13.07 MB) and 28.97 GB of build cache. Daemon totals include shared resources; the prune figures describe only the two scoped operations.

```powershell
docker ps -a --filter label=org.traittide.run=traittide-worlds-1123-a918 --format '{{.ID}} {{.Names}} {{.Status}}'
docker image ls --filter label=org.traittide.run=traittide-worlds-1123-a918 --format '{{.ID}} {{.Repository}}:{{.Tag}}'
docker buildx du --builder traittide-worlds-1123-a918
docker image prune --all --force --filter label=org.traittide.run=traittide-worlds-1123-a918
docker buildx prune --builder traittide-worlds-1123-a918 --all --force
docker buildx rm --keep-state traittide-worlds-1123-a918
docker system df
```
