# Ecosystem Rescue

Choose **Start this world** for an open-ended habitat or **Try a challenge** for a habitat with a goal, deadline and a limited budget. On a return visit, **Continue your world** opens a named habitat and **Continue your rescue** reopens a saved attempt. Both open paused. Time away adds no simulated time.

![Meadow refuge with an edible patch and an active planting tool](images/quality-active-laptop.png)

## Play a rescue

A rescue starts paused in **Inspect**. Click or tap a creature, or use the creature inspection control. Panning, zooming and reading hints are free. The map distinguishes ringed edible patches from decorative grass and flowers. Watch the patch count and food eaten as the world runs.

When ready, choose a tool above the map. Its pressed state, footprint and price show what the next placement will do. Tap a cell or drag to paint. An invalid target explains the problem and costs nothing. For precise placement, open **Choose a cell by number**. With the map focused, use the arrow keys and Enter. **Inspect** or Escape exits placement.

- **Meadow refuge** starts with hungry grazers and zero edible patches. Look for a group close enough to feed at a planting site. Choose **Run** and watch consumption and the number alive through the deadline.
- **The lean season** starts during scarcity. Compare a change to how fast existing plants refill with the cost of adding food where families live. The goal counts families present at the start.
- **Open shore** asks for new shallows and a birth. Inspect the deep water near feeding creatures and decide where a patch would be reachable. The result reports how many initially deep cells became shallow and whether a natural birth occurred.

**Need a hint?** reveals guidance in stages. Progress shows the required level, how long it has held and any required season. All durations use the starting world's own timestep. Playback speed changes how quickly those seconds pass on screen. The deadline stops the attempt, or it can finish earlier if its rules allow. The result gives the actual outcome, what you spent and a choice for another attempt. [Measured solutions, alternatives and failures](RESCUE_RULES.md)

## Keep an attempt or result

Use **Save attempt** beside the rescue name. Wait for **Saved in this browser**. The Challenge shelf groups unfinished rescues, completed results and saved challenges. **Retry** starts a separate attempt from the same starting world. The original result keeps its own rules even after a built-in scenario gets a new recipe.

If a save fails because storage is full, use **Manage saved records**. Your current attempt stays paused. Inspect an old record, export it if you want to keep a copy, then delete that specific record and retry saving. The shelf holds 12 records and 48 MiB total per browser origin. A file may use up to 12 MiB. A conflicting save from another tab preserves the already committed version. You can export your unsaved attempt.

Import a shared result and choose **Check saved result**. It runs the same simulation from the saved starting world and compares the recorded commands, costs, outcome and final state. Check details retain the original and recomputed measurements. Compare results only when their complete starts and rules agree.

## Create or revise a challenge

1. Open a personal world and choose **Create challenge from this world**. The draft takes an independent copy at the moment you enter. Saved names and bookmarks stay in the personal world.
2. Write a title and briefing. Choose the goals, how long they must hold, the time limit, optional season, permitted tools, costs and budget. **Test challenge** uses exactly these rules.
3. Choose **Save challenge** to keep it here or **Export challenge** to share the starting habitat, rules, retained simulation facts and your briefing. Shared files include numeric identities associated with retained histories. Personal journal labels stay private.
4. To revise it later, open **Challenge shelf → Saved challenges → Open saved challenge → Edit a copy**. Adjust the rules and save the copy. Its new identity keeps existing results associated with the original.

The three curated starts have checked solutions. Generated variants and authored challenges have structural checks. Some can already meet their goals without help, and others can be unwinnable. [Detailed rules and limits](CHALLENGE_RULES.md)

## Implementation map

| Ownership | Files |
| --- | --- |
| Frozen starting state, limits, initial measurements and comparability | `src/challenges/ChallengeDefinition.ts` |
| Objective history, cost accounting, outcomes and evidence replay | `src/challenges/Challenge.ts` |
| Curated starts, variants and measured plans | `src/challenges/scenarios.ts`, `curatedSolutions.ts` |
| Worker scheduler, replies, error recovery and render snapshots | `src/workers/ChallengeWorker.ts`, `challengeProtocol.ts`, `src/useChallengeWorker.ts` |
| Personal-session handoff | `src/App.tsx`, `src/store.ts`, `src/workers/SimulationWorker.ts` |
| Production challenge navigation, authoring, map, debrief and review | `src/components/ChallengeWorkspace.tsx`, `RescueAuthor.tsx`, `RescueAttempt.tsx`, `RescueHabitat.tsx`, `RescueShelf.tsx` |
| Placement and cost feedback before the worker applies an intervention | `src/components/rescuePlacement.ts`, `src/engine/HabitatEdit.ts` |
| Goals, measured outcomes, elapsed seconds and comparisons | `src/components/RescueOutcome.tsx`, `src/challenges/labels.ts`, `duration.ts` |
| Landing cards, personal world saves and in-place rescue storage management | `src/components/ContinueWorlds.tsx`, `LivingWorlds.tsx`, `RescueStorageManager.tsx`, `src/challenges/returning.ts` |
| Shelf transactions and revision checks | `src/challenges/library.ts`, `src/experiments/browserRecords.ts` |
| Local headless validation and verification | `scripts/challenge.ts`, `scripts/boundedFile.ts` |
