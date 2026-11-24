# Local alpha verification

The [product-quality verification](QUALITY_VALIDATION.md) covers current rescue play, single-tab recovery and returning worlds. The [Ecosystem Rescue verification report](RESCUE_VALIDATION.md) covers the public-alpha workflows, production load measurements and cross-platform results. The [Living Ecology verification report](LIVING_ECOLOGY_VALIDATION.md) covers seasonal worlds, field journals, and portable continuation. The [Habitat Creator verification report](HABITAT_CREATOR_VALIDATION.md) records the November 24 checkpoint, storage, editor and production tests. See the [Living Worlds verification record](LIVING_WORLDS_VALIDATION.md) for the November 23 engine, browser, replay and container checks. The results below describe earlier revisions.

Validated November 18, 2026 on Windows 10 Pro for Workstations build 19045, Node 26.7.0 and npm 11.4.1. Docker Desktop 4.86.0 ran Linux x64 with Node 24.21.0 and npm 11.19.0. Browser tests used Chromium 159 with one Playwright worker. Vitest ran with at most two workers.

| Environment | Checks executed | Result |
| --- | --- | --- |
| Native Windows x64 | Frozen install, 414 unit/regression tests, strict type check, production build at `/traittide/`, bounded CLI study and headless replay, three production Playwright tests | Passed. The lockfile was byte-identical after installation. |
| Linux x64 Docker | Baseline frozen install and regenerated frozen install, 414 unit/regression tests, strict type check, subpath production build, bounded CLI study and headless replay | Baseline failed on missing optional native lock entries. Regenerated lock installed successfully and stayed byte-identical. The verification container exited zero. |
| Linux production container | Windows Chromium exercised its loopback-published `/traittide/` page with the same three Playwright tests | Passed. Both module workers loaded from the base path. Study export/import, interrupted study, exact CLI agreement, and worker-load failure/recovery were exercised. |
| macOS Intel and Apple Silicon selection | Linux npm simulated both platforms using `npm ci --os=darwin --cpu=<arch> --ignore-scripts` on independent directories | Both selected matching esbuild, Rolldown, TypeScript and Lightning CSS packages with the frozen lockfile. Native macOS execution was **not run**. |

The test suite retains the 3,000-tick baseline fingerprint `4c57df14`. The six-condition verification study used cooperation, seeds 42 and 43, 30 agents, 90 ticks, and the isogenic reference. Windows and Linux reports matched in full after dropping creation timestamps. Fingerprints in execution order were `7b1ec99a`, `ba4e6c0f`, `32740ca0`, `4f386539`, `9a5bba88`, and `a1f5b1e1`. Playwright independently compared the downloaded study against the real CLI output and replayed an exported heritable experiment through the headless CLI.

The quick-start run also completed all 3,600 ticks and wrote JSON and CSV reports. At seeds 42, 43, and 44, both paired conditions finished with total populations of 96, 95, and 102 respectively.

## Verification commands

Run in the repository directory. On Windows, `npm.cmd` and `npx.cmd` can be used in place of `npm` and `npx`.

```sh
npm ci
npm run verify -- --base /traittide/
npx playwright install chromium
npm run test:browser
npm run natural-selection -- --scenario cooperation --seeds 42,43,44 --population 60 --ticks 600 --output output/verification/quick-start.json --csv output/verification/quick-start.csv
```

`verify` runs bounded tests, TypeScript, the production build, a paired CLI study, and individual result replay. The browser command serves those production assets with the same static server used by Docker. Use `--url` to exercise an already running production server.

The Linux baseline used a fresh container directory with only the original manifest and lockfile. After the missing native packages were reproduced, npm regenerated the lockfile in a mounted staging directory with no installed dependencies. Existing dependency versions were preserved, and the browser-test dependency was pinned. The following Docker commands use the validation run's specific names. Use fresh names for a later run.

```sh
docker system df
docker buildx create --name traittide-alpha-20261118 --driver docker-container --driver-opt memory=2g,cpu-period=100000,cpu-quota=200000 desktop-linux
docker buildx build --builder traittide-alpha-20261118 --load --target verification --build-arg TRAITTIDE_RUN=traittide-alpha-20261118 --build-arg APP_BASE=/traittide/ --tag traittide-alpha-verify:20261118 .
docker run --name traittide-alpha-verification --label org.traittide.run=traittide-alpha-20261118 --cpus 2 --memory 2g traittide-alpha-verify:20261118
docker buildx build --builder traittide-alpha-20261118 --load --target production --build-arg TRAITTIDE_RUN=traittide-alpha-20261118 --build-arg APP_BASE=/traittide/ --tag traittide-alpha-production:20261118 .
docker run -d --name traittide-alpha-production --label org.traittide.run=traittide-alpha-20261118 --cpus 1 --memory 256m --read-only --publish 127.0.0.1::8080 traittide-alpha-production:20261118
docker port traittide-alpha-production 8080
npm run test:browser -- --url http://127.0.0.1:53387/traittide/
```

Replace port 53387 with the one reported by Docker on the next run. The image runs the static server as UID 1000. The build accepts `APP_BASE=/` for root deployment.

## Idle observations and Docker cleanup

The worker fake-timer test saw zero pending timers and no extra messages over 1,000 simulated milliseconds after pause. Production Chromium counted zero animation callbacks over an observed 300 ms paused window. The server container showed 0.00% CPU and 19.29 MiB memory in one idle `docker stats --no-stream` sample under its 256 MiB cap. These measurements describe the tested conditions.

The run label was `org.traittide.run=traittide-alpha-20261118`. Docker reported the following short IDs:

| Resource | ID |
| --- | --- |
| Baseline and regenerated-lock containers | `38948a984b12`, `9f4af35f5406` |
| Verification and production containers | `2e2ae864ece2`, `3281a899d306` |
| macOS selection attempts | `4e11d8325db9`, `05b3a4a05ebd` |
| Dedicated BuildKit container | `fc3a438b16ad` |
| Labeled verification images and production image | `6010161c0911`, `664d91a0c2a2`, `54e7274cd239` |

The initial `docker system df` reported 14.57 GB images, no container or volume data, and 26.70 GB build cache. Before cleanup it reported 15.89 GB images, 736.9 MB containers, 866.8 MB volumes and 26.96 GB build cache. After cleanup it reported 15.49 GB images, 240.7 MB containers, 3.588 MB volumes and 27.01 GB build cache. These engine-wide totals include unrelated activity.

Cleanup stopped the task's production container and removed the six labeled containers. After inspecting candidates, label-filtered image pruning reported **398.5 MB** reclaimed. Pruning only the dedicated builder reported **914.8 MB**. The dedicated builder was removed with its state volume retained. Shared Docker images, caches, and other resources were preserved. The pulled BuildKit image `e0eaf1662033` and dedicated state volume `buildx_buildkit_traittide-alpha-202611180_state` remain.

## Remaining release checks

Native macOS execution is pending. A full npm audit reported a high-severity advisory in the build/test dependency chain through `picomatch`, with no patched version listed at verification time. The production-only audit reported zero findings. Reassess the development dependency before public distribution. [GitHub advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)

## Paired study evidence verification

Executed November 18, 2026 against source revision `fc1ceca851382d0e0946e18db3a1009215a02cf6` and baseline `561757537807b541755fbacd9dc68b7886ea6e66`. The follow-up changes leave the simulation model intact. The baseline passed 414 tests.

| Environment | Actual result |
| --- | --- |
| Native Windows 10 x64, Node 26.7.0, npm 11.4.1 | Frozen install kept the lockfile SHA-256 `5aff91af1b471f61ebae69a7ca20ff03bda9132ef054059e19b7910199937014`. All 418 tests, type checking, production build, fast CLI smoke, headless result replay and mutation-active verification passed. Windows Chromium passed 5 production browser tests. |
| Linux x64 Docker headless, Node 24.21.0, npm 11.19.0 | Frozen install passed with an unchanged lockfile. All 418 tests, type checking, build, CLI smoke and both evidence verification cases passed. |
| Linux-native Chromium, Debian Bookworm x64 container | Chromium Headless Shell 159.0.8154.6 ran all 5 production browser tests with one worker. The bundle and module workers were loaded at `/traittide/`. |
| Linux x64 production runtime, Windows Chromium client | All 5 browser tests passed on the loopback-only subpath. The read-only static server ran as UID 1000. One idle measurement was 0.00% CPU and 19.39 MiB with a 256 MiB cap. |
| Native macOS | **Not run.** |

The fast smoke still covers 540 ticks across six conditions. The mutation example uses the cooperation configuration, seed 42, 30 starting agents, 900 ticks per condition at 1/30 second per tick, and samples every 60 ticks. The enabled condition produced **15 heritable births, nine changed offspring, and maximum generation two**. The disabled condition produced 15 heritable births and zero changed offspring. The fingerprints were `227b8f04` and `a3a7cd44` respectively. The runs matched with chunk sizes 7 and 111. Both browsers matched their local CLI's full report, and the Linux CLI artifact matched Windows CLI computation exactly after excluding creation timestamps.

The CLI returned exit 0 for the genuine report and exit 2 after changing `runs[0].result.summary.averageEnergy` with the original fingerprints intact. The browser reported the same field mismatch and separately exported both reports. A cancelled report with one saved condition replayed only that condition. Browser checks included out-of-order imports, malformed files, races with study start and verification, dialog close, selected-pair plots and tables, and a 390 px viewport. Unit tests also exercised real extinction, absent founders, undefined diversity, and truncated histories.

Run the Windows checks from the checkout.

```powershell
npm.cmd ci
npm.cmd run verify -- --base /traittide/
npm.cmd run test:browser
node --import tsx scripts/natural-selection.ts --verify output/verification-gP4Ivh/linux-mutation-study.json
npm.cmd ls picomatch
npm.cmd view picomatch version
npm.cmd audit
npm.cmd audit --omit=dev
```

The verification and browser scripts allocate separate temporary directories under `output` and print their locations. This run used `output/verification-gP4Ivh`, `output/browser-odeJjC` and `output/browser-iL4RzK` on Windows. A normal browser-test run selects a free loopback port and builds into its own directory.

The Linux checks used the following local commands. The recorded port was 55787. Use the port from `docker port` for a new run.

```sh
docker buildx create --name traittide-evidence-20261118-b74a --driver docker-container --driver-opt memory=3g,cpu-period=100000,cpu-quota=200000 desktop-linux
docker buildx build --builder traittide-evidence-20261118-b74a --load --target verification --build-arg TRAITTIDE_RUN=traittide-evidence-20261118-b74a --build-arg APP_BASE=/traittide/ --tag traittide-evidence-verify:b74a --progress plain .
docker run --name traittide-evidence-20261118-b74a-headless --label org.traittide.run=traittide-evidence-20261118-b74a --cpus 2 --memory 2g traittide-evidence-verify:b74a
docker run --name traittide-evidence-20261118-b74a-chromium --label org.traittide.run=traittide-evidence-20261118-b74a --cpus 2 --memory 3g --shm-size 384m --init traittide-evidence-verify:b74a sh -ec 'node -p process.platform; node -v; npm -v; npm run verify -- --base /traittide/; npx playwright install --with-deps chromium; npm run test:browser'
docker buildx build --builder traittide-evidence-20261118-b74a --load --target production --build-arg TRAITTIDE_RUN=traittide-evidence-20261118-b74a --build-arg APP_BASE=/traittide/ --tag traittide-evidence-production:b74a .
docker run -d --name traittide-evidence-20261118-b74a-runtime --label org.traittide.run=traittide-evidence-20261118-b74a --cpus 1 --memory 256m --read-only --publish 127.0.0.1::8080 traittide-evidence-production:b74a
docker port traittide-evidence-20261118-b74a-runtime 8080
npm run test:browser -- --url http://127.0.0.1:55787/traittide/
```

Both verification builds used the same frozen dependencies. The first ran headless. The second included the expanded browser regression cases and ran the headless checks before installing Chromium into the disposable container.

### Docker resources and cleanup

The run label was `org.traittide.run=traittide-evidence-20261118-b74a`. The headless, Chromium and production container IDs were `0c830939f402`, `b15acbfe9067`, and `6bd3fc4fec5b`. The dedicated BuildKit container was `bf0672f8b961`. The two verification images and production image were `4bd037df336b`, `8a5be7038fb5`, and `e1e546cedba3`.

Before work, Docker reported 14.81 GB of images, 0 B of containers, 3.588 MB of volumes, and 27.22 GB of build cache. Before cleanup those totals were 16.06 GB, 1.078 GB, 870.6 MB, and 28.07 GB. After cleanup they were 15.66 GB, 922.1 kB, 7.195 MB, and 28.07 GB. These are engine-wide measurements that include unrelated activity.

The three inspected task containers and three unused labeled images were removed. The image prune reported **398.6 MB** reclaimed. The dedicated builder prune reported **915 MB**. The builder was removed with its state volume retained. Shared images, volumes, caches and unrelated containers were preserved. The label checks returned zero remaining task containers and images.

### Development dependency risk

The full npm audit reported six high severity findings in the Vite/Vitest dependency chain, with `picomatch@4.0.7` coming through Vite, Vitest, and Vite's `tinyglobby` and `fdir` dependencies. The registry returned 4.0.7 as the latest release and the advisory listed no patched version. The production-only audit reported zero findings.

The advisory concerns processing attacker-supplied glob patterns in Node. TraitTide uses the affected chain for local build and test tooling. The application and static server do not interpret imported study text as glob patterns. Risk remains if the development tools process untrusted glob patterns or configuration. The dependency versions and lockfile were kept as tested pending a supported fix. [GitHub advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
