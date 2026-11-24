# Habitat Creator and Persistent Worlds verification

Verified November 24, 2026 in the private local checkout. Work began on clean `main` at `5b95b4c0a8ce4a4378f7568a3226af7840ecf410`. The final executable revision was `ea1cfd7`, engine 1.3.0, generator 1, checkpoint format 1. The results below come from this implementation.

## Results

| Environment | Observed result |
| --- | --- |
| Windows x64 10.0.19045, Node 26.7.0, npm 11.4.1 | Isolated frozen install added 129 packages. Original and installed lockfile SHA-256 both equaled `5aff91af1b471f61ebae69a7ca20ff03bda9132ef054059e19b7910199937014`. The final verification gate passed 475 tests in 29 files, strict TypeScript, production bundling under `/traittide/`, headless CLI continuation, study verification and all three biome replays. |
| Windows Chromium Headless Shell 159.0.8154.6 | All 19 production scenarios passed with one browser worker in 35.5 s. |
| Linux x64, Debian Bookworm, Node 24.21.0, npm 11.19.0 | Frozen install with byte comparison of the lockfile. Offline verification of the committed Git archive passed the same 475 tests, strict TypeScript, subpath build and CLI checks. Linux-native Chromium passed all 19 production scenarios in 39.7 s with one browser worker. |
| Alpine production server, Windows Chromium | All 19 scenarios passed in 43.2 s against the actual read-only, UID 1000 container at `http://127.0.0.1:50686/traittide/`. This exercised bundled assets, module workers, browser storage, exports and local CLI continuation. |
| macOS ARM64 and x64 | Static checks passed for all eight native lockfile entries. The OS, CPU and SHA-512 integrity fields matched for esbuild 0.28.2, Rolldown 1.2.19, TypeScript 7.0.2 and Lightning CSS 1.33.0 on both architectures. Native macOS execution **not run**. |

## Continuation and failure cases

The production journey created a seed-24 meadow, flooded two cells, rejected a plant in deep water, added a shallow crossing, planted a food site and introduced a heritable hare. Undo and redo restored the introduction. The simulation resumed before the world was paused, named and saved. The Windows checkpoint at tick 8 contained 55 creatures, 65 food sites, five ordered interventions and terrain revision 3. Its 92,437-byte export kept the initial habitat ID `hab1-2cb08111`.

Reloading the page and choosing **My Worlds → Continue** restored the entire saved checkpoint. One browser step and one real CLI step produced equal full states. The Linux browser's exported checkpoint also matched its Linux browser continuation after one step in the Windows CLI, at tick 8. Comparisons use exact JSON values, including ordered arrays, regardless of object key order. Duplicate, export, import and sanctuary editing preserved the original. Both browsers also replayed the edited experiment result from its seed and interventions.

A separate fixture saved at tick 172 between decisions and metric samples, with six mutated offspring, five deaths, two extinct lineages, remembered food and cached actions. It continued across further live commands and ticks with identical checkpoint state and experiment measurements. An additional Windows probe restored each biome for seeds 0, 24 and 42 at ticks 1, 172, 333 and 900. All 36 full states, subsequent ticks and experiment results matched.

The production suite reproduced all three Lab defects at the reviewed baseline. A delayed file reset the seed from 222 to 111, quota failure still announced a save, and the rendered speed control lacked the correct multiplication sign. The three regression tests passed against the finished app. World storage tests injected an unavailable database and an aborted transaction after a successful IndexedDB put. They checked exportability, retry, a real two-tab conflict, damaged-record preservation and confirmed deletion. Worker tests retained the previous simulation on a failed restore and rejected retired requests. The narrow editor test used a 390 px viewport, panning, zoom, keyboard painting, undo, redo and Escape. It observed zero animation callbacks over a settled 240 ms edit-mode interval.

During integration a build caught invalid text encoding in a new source file. An intermediate browser/CLI run also exposed inconsistent version reads while the checkpoint parsers and engine version were being reorganized. The final run used UTF-8 source and the shared version constant. Matching fingerprints with an altered measurement fail the CLI evidence check. The final suites had zero failures.

## Local commands

From the checkout root on Windows, the frozen install used an isolated directory to preserve the existing working dependencies.

```powershell
$d = New-Item -ItemType Directory -Force output/creator-frozen-1124
Copy-Item -LiteralPath package.json,package-lock.json -Destination $d
npm.cmd ci --offline --no-audit --no-fund --prefix $d
Get-FileHash package-lock.json,output/creator-frozen-1124/package-lock.json

npm.cmd run test:browser -- -- lab-reliability.spec.ts --timeout=5000
rtk proxy npx.cmd vitest run src/tests/worker-bridge.test.ts src/tests/regressions.test.ts --maxWorkers=2
rtk proxy npm.cmd run verify -- --base /traittide/
rtk proxy npm.cmd run test:browser
rtk proxy npm.cmd run test:browser -- --url http://127.0.0.1:50686/traittide/
```

The first browser command was the expected red run against the baseline. The final two browser commands launched one Chromium worker each. The cross-platform test used the files copied from Linux.

```powershell
$dir = (Get-ChildItem -Directory -LiteralPath output/creator-linux-results-2e20 | Where-Object Name -like 'persistent-worlds-a-named*').FullName
node --import tsx scripts/headless.ts --checkpoint (Join-Path $dir pond.json) --ticks 1 --output output/creator-linux-on-windows-2e20.json
node --input-type=module -e "import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; let a=JSON.parse(readFileSync(process.argv[1])), b=JSON.parse(readFileSync(process.argv[2])); assert.deepStrictEqual(a,b); console.log('Cross-platform full checkpoint matched at tick',a.tick)" (Join-Path $dir browser-continued.json) output/creator-linux-on-windows-2e20.json
```

Node's existing headless verification script also checked a six-condition paired study, the mutation-active fixture, changed-measurement detection, three seed-zero biome result replays, and two matched wetland seed pairs. The checkpoint and CLI tests run within its Vitest suite.

## Docker procedure and cleanup

Each application container and image carried `org.traittide.run=traittide-creator-1124-2e20`. The dedicated BuildKit container had a 2 GiB memory limit and two CPUs. Linux verification ran without external networking, with two CPUs, 1,536 MiB memory, 256 MiB shared memory and a 256-process cap. The production server had one CPU, 256 MiB memory, a read-only root filesystem, dropped capabilities and an ephemeral loopback port.

```powershell
docker system df
docker buildx create --name traittide-creator-1124-2e20 --driver docker-container --driver-opt memory=2g,cpu-quota=200000
docker buildx build --builder traittide-creator-1124-2e20 --target browser-dependencies --output type=cacheonly .
docker buildx build --builder traittide-creator-1124-2e20 --load --target browser-verification --build-arg TRAITTIDE_RUN=traittide-creator-1124-2e20 --tag traittide-creator-check:1124-2e20 .
git archive --format=tar --output=output/creator-1124-2e20.tar ea1cfd7
docker run --detach --name traittide-creator-check-1124-2e20 --label org.traittide.run=traittide-creator-1124-2e20 --cpus 2 --memory 1536m --shm-size 256m --pids-limit 256 --network none --mount "type=bind,source=${PWD}\output\creator-1124-2e20.tar,target=/tmp/creator.tar,readonly" traittide-creator-check:1124-2e20 sh -ec 'tar -xf /tmp/creator.tar -C /app && node --version && npm --version && npm run verify -- --base /traittide/ && npm run test:browser'
docker buildx build --builder traittide-creator-1124-2e20 --load --target production --build-arg TRAITTIDE_RUN=traittide-creator-1124-2e20 --build-arg APP_BASE=/traittide/ --tag traittide-creator-runtime:1124-2e20 .
docker run --detach --name traittide-creator-runtime-1124-2e20 --label org.traittide.run=traittide-creator-1124-2e20 --cpus 1 --memory 256m --pids-limit 64 --read-only --cap-drop ALL --security-opt no-new-privileges --publish 127.0.0.1::8080 traittide-creator-runtime:1124-2e20
docker port traittide-creator-runtime-1124-2e20 8080/tcp
docker exec traittide-creator-runtime-1124-2e20 id -u
docker cp traittide-creator-check-1124-2e20:/app/output/browser-kSqvzJ/results output/creator-linux-results-2e20
```

| Resource | Inspected container ID | Inspected image ID | Image size |
| --- | --- | --- | --- |
| Linux verification and Chromium | `fcfcc5b9cfd2` | `31dd4ad98634` | 1,094,259,901 bytes |
| Production server | `11269a7b2747` | `4cc3209e017e` | 171,516,647 bytes |
| Dedicated BuildKit | `a1a45435de4e` | Shared BuildKit image retained | Dedicated cache 1.829 GB |

The verification container exited zero. After the runtime suite finished, its inspected production container was stopped. Both containers were removed by ID. The remaining-container query for each image returned zero before image removal. Dedicated builder cache cleanup reclaimed 1.829 GB. The builder was removed with its state volume retained. The final task-label queries returned zero images and zero containers.

```powershell
docker stop 11269a7b2747
docker rm 11269a7b2747 fcfcc5b9cfd2
docker buildx prune --builder traittide-creator-1124-2e20 --all --force
docker buildx rm --keep-state traittide-creator-1124-2e20
docker ps -a --filter ancestor=31dd4ad98634 --format '{{.ID}}'
docker ps -a --filter ancestor=4cc3209e017e --format '{{.ID}}'
docker image rm traittide-creator-check:1124-2e20 traittide-creator-runtime:1124-2e20
docker ps -a --filter label=org.traittide.run=traittide-creator-1124-2e20 --format '{{.ID}}'
docker image ls --filter label=org.traittide.run=traittide-creator-1124-2e20 --format '{{.ID}}'
docker volume inspect --format '{{.Name}}' buildx_buildkit_traittide-creator-1124-2e200_state
docker system df
```

The daemon started with 14 images (15.06 GB), zero containers, three volumes (13.07 MB) and 28.97 GB of build cache. Final totals were 18 images (15.9 GB), three containers, four volumes (16.8 MB) and 29.82 GB of build cache. Other work used the shared daemon during verification. Cleanup used the inspected task resources only.

Local cleanup removed 171,906,231 bytes of task-owned transient files, including the isolated dependency installation and verification archive. The retained baseline reproduction, final Windows and Linux test outputs, Linux log and cross-platform checkpoint total 12,047,032 bytes under `output/`. Final Windows outputs are in `verification-J3QTl5`, `browser-et3W7L` and `browser-Na1Bmu`.

## Repository status

Repository inspection reported private visibility, GitHub Actions disabled and zero active repository webhooks. Repository-level GitHub App inspection required an App credential (HTTP 401). The account-wide installation query was rejected by automatic approval review because it exceeded the repository scope. The commits stayed local. Repository settings remained as inspected.
