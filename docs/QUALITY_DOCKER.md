# Product-quality verification on Linux and the production runtime

The final application and tests were taken from `c46ccd7ae116a40af9329627ebcbd4d845f82388` on November 24, 2026. Both final images were built from that exact Git archive. Its SHA-256 was `0785d249d638d8f8acffbb404b885df68eaf913b0872a7c6c4794c7bb8ad29cc`. A previous verification image from `247c56f59e632bbe94db4d8a893259043b6e4977` was superseded during packaging after a navigation fix. It supplied no acceptance results.

## Linux checks

| Environment | Observed result |
| --- | --- |
| Docker Engine 29.7.2, linux/amd64, Debian Bookworm, Node 24.21.0, npm 11.19.0 | Frozen install and byte-for-byte lockfile check passed. The SHA-256 of the Git archive's LF lockfile in the container was `9c6d5360af274c67c5788137546e9ad3f9c9de111b0e8aef54641e0797f71dae`. |
| Network-isolated verification, two CPUs and 1.5 GiB | All 547 tests in 38 files passed in 36.34 s. Strict TypeScript, production build under `/traittide/`, headless runs, full replay and paired-study checks passed. |
| Separate bounded CLI check | Open shore's alternative plan succeeded with one birth and two restored cells at elapsed tick 108. Linux CLI verification reproduced every field. |
| Linux-native Chromium 159.0.8154.6, one worker | All 40 production journeys passed in 1.9 minutes. Verification container exited 0. Browser artifacts were generated under `/app/output/browser-TxLCH5`. |
| Alpine production runtime, Windows Chromium, one worker | All 40 journeys passed in 2.1 minutes against the loopback server, including deliberate map gestures, single-tab storage recovery, author copies and named-world return. Runtime browser artifacts are in `output/browser-z1dcRU`. |
| Linux browser export → Windows CLI | The actual Linux Chromium Meadow result matched its complete Windows CLI replay. Six grazers survived, one command spent two credits, and the clock reached 100 elapsed ticks. A second independently played attempt against the non-root server had a different ID and identical starting definition, commands, progress and full ending checkpoint. |

The runtime process ran as UID 1000 behind `127.0.0.1:50522/traittide/`, on a read-only filesystem with all capabilities dropped. The browser suites exercised real module workers, persisted records and downloads. [Recorded rescue approaches](RESCUE_RULES.md)

## Commands

Commands are standalone PowerShell lines from the repository root. The archive directory was inventoried and removed after both image builds consumed its files. The earlier archive staging directories temporarily doubled native Vitest's test discovery under `output/`; no final native test result used those directories. For future simultaneous Windows verification, place the staging directory outside the checkout or remove it before starting Vitest.

```powershell
docker system df
docker buildx create --name traittide-quality-319b --driver docker-container --driver-opt memory=2g,cpu-quota=200000
docker buildx build --builder traittide-quality-319b --target browser-dependencies --output type=cacheonly .
git archive --format=tar --output=output/quality-319b.tar 247c56f59e632bbe94db4d8a893259043b6e4977
New-Item -ItemType Directory -Path output/quality-source-319b
tar.exe -xf output/quality-319b.tar -C output/quality-source-319b
docker buildx build --builder traittide-quality-319b --load --target browser-verification --build-arg TRAITTIDE_RUN=traittide-quality-319b --tag traittide-quality-check:319b output/quality-source-319b
git archive --format=tar --output=output/quality-final-319b.tar c46ccd7ae116a40af9329627ebcbd4d845f82388
New-Item -ItemType Directory -Path output/quality-final-source-319b
tar.exe -xf output/quality-final-319b.tar -C output/quality-final-source-319b
docker buildx build --builder traittide-quality-319b --load --target browser-verification --build-arg TRAITTIDE_RUN=traittide-quality-319b --tag traittide-quality-check:final-319b output/quality-final-source-319b
docker buildx build --builder traittide-quality-319b --load --target production --build-arg TRAITTIDE_RUN=traittide-quality-319b --build-arg APP_BASE=/traittide/ --tag traittide-quality-runtime:final-319b output/quality-final-source-319b
docker run --detach --name traittide-quality-check-319b --label org.traittide.run=traittide-quality-319b --cpus 2 --memory 1536m --shm-size 256m --pids-limit 256 --network none traittide-quality-check:final-319b sh -ec 'node --version && npm --version && sha256sum package-lock.json && npm run verify -- --base /traittide/ && node --import tsx scripts/challenge.ts run --scenario open-shore --alternative --output /tmp/shore.json && node --import tsx scripts/challenge.ts verify --input /tmp/shore.json --output /tmp/shore-check.json && npm run test:browser'
docker run --detach --name traittide-quality-runtime-319b --label org.traittide.run=traittide-quality-319b --cpus 1 --memory 256m --pids-limit 64 --read-only --cap-drop ALL --security-opt no-new-privileges --publish 127.0.0.1::8080 traittide-quality-runtime:final-319b
docker port traittide-quality-runtime-319b 8080/tcp
docker exec traittide-quality-runtime-319b id -u
rtk proxy npm.cmd run test:browser -- --url http://127.0.0.1:50522/traittide/
docker logs traittide-quality-check-319b 2>&1 | Set-Content output/quality-linux-319b.log
docker cp traittide-quality-check-319b:/tmp/shore-check.json output/quality-linux-shore-check-319b.json
docker cp traittide-quality-check-319b:/app/output/browser-TxLCH5/results/rescue-intro-rescue-retain-8e8dd-verifies-a-portable-success/rescue-result.json output/quality-linux-result-319b.json
node --import tsx scripts/challenge.ts verify --input output/quality-linux-result-319b.json --output output/quality-linux-on-windows-319b.json
```

## Resource ledger

The dedicated builder was constrained to 2 GiB and a CPU quota of 200,000. The verification container had a 256 MiB shared-memory limit and 256 PID limit. The runtime had one CPU, 256 MiB memory and a 64 PID limit.

| Task resource | Exact container ID | Exact image ID | Image size in bytes |
| --- | --- | --- | ---: |
| Final Linux verification | `2877a156451d2203ae4bb31cb7e5678f5c6512ba6de9602536198d7e5fc81264` | `sha256:1c391215a4f4cf6f928e52d3fc81f4ca06352526e3cb5c6621a6f3fcbfe347d1` | 1,095,296,861 |
| Superseded image | No container started | `sha256:b1f5bd6a2f568d640a2b06284fc457533013322fd605881b2a674c24bb51c422` | 1,095,230,277 |
| Production runtime | `d83f2b7ce0cb72f714de97c47d88bbcf2e0ea5444e329033088a2000f3ca4689` | `sha256:76692f5140a3095b19f547fb3cb90fca23ce3439aee24c849af726f600f3d08a` | 171,827,803 |
| Dedicated BuildKit | `dac45f4974f39b60db8c5cf11d8de79d1c7256658069bf11f71fb0f761c25b59` | Shared `sha256:d0ff8587a88d8adf2744704927bc567a23f4e8a1f4e732b579d673623a8a0fb2` | Shared base retained |

Before removal, the two container identities and images were inspected. Each image had zero remaining ancestor containers after the named containers were removed. The final filtered image and container lists were empty. The dedicated builder's state volume was retained.

```powershell
docker inspect --format '{{.Id}} {{.Name}} {{.Image}} {{.HostConfig.ReadonlyRootfs}} {{.HostConfig.Memory}} {{.HostConfig.NanoCpus}}' traittide-quality-runtime-319b traittide-quality-check-319b
docker stop d83f2b7ce0cb72f714de97c47d88bbcf2e0ea5444e329033088a2000f3ca4689
docker rm d83f2b7ce0cb 2877a156451d
docker ps -a --filter ancestor=b1f5bd6a2f56 --format '{{.ID}}'
docker ps -a --filter ancestor=1c391215a4f4 --format '{{.ID}}'
docker ps -a --filter ancestor=76692f5140a3 --format '{{.ID}}'
docker image rm traittide-quality-check:319b traittide-quality-check:final-319b traittide-quality-runtime:final-319b
docker buildx du --builder traittide-quality-319b
docker buildx prune --builder traittide-quality-319b --all --force
docker buildx rm --keep-state traittide-quality-319b
docker ps -a --filter label=org.traittide.run=traittide-quality-319b --format '{{.ID}}'
docker image ls --filter label=org.traittide.run=traittide-quality-319b --format '{{.ID}}'
docker volume inspect --format '{{.Name}}' buildx_buildkit_traittide-quality-319b0_state
docker system df
```

Docker reported **2.737 GB** removed from the dedicated build cache. The builder was removed with `--keep-state` to honor the no-volume-deletion boundary. Its retained volume is `buildx_buildkit_traittide-quality-319b0_state`. Docker's image removal reported deleted layer IDs. Logical image sizes include shared layers. Host disk reclamation was not measured.

The shared daemon initially reported 15 images (15.27 GB), zero containers, six volumes (25.85 MB) and 256 cache entries (30.66 GB). After cleanup it reported 14 images (15.06 GB), one unrelated running container (608.4 MB), seven volumes (30.07 MB) and 268 cache entries (31.52 GB). Task-label queries returned zero remaining containers and zero images. The unrelated container, shared caches and base images were left alone.

The two inspected source directories and tar files accounted for **12,981,914 bytes** of removed local file lengths. The retained runtime browser output accounted for 6,601,383 bytes. The Linux log, Linux CLI check, original Linux browser download and Windows replay together account for another 361,210 bytes in `output/`.
