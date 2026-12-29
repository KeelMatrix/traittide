# The Eighth Animal

Pip survives a dry spell in an untouched meadow. Add two berry patches and Pip starves. You can move one patch. Can all eight animals make it through the dry spell?

Open **Living Worlds → Investigate Pip**. The case starts with two runs side by side. They share one clock, so you can pause at the same instant in both.

## Reading the meadow

- **Pale trail** shows where the selected animal has been. The dashed line points to its food target. The circle marks sensing range. A plant inside the circle may have too little food to detect.
- **New patch in sight** jumps to the first frame where the animal senses the movable patch. A target can reflect a previous decision. An animal may still be heading toward a plant it can no longer sense.
- **First bite** means the animal actually received food. Seeing a patch and reaching it are separate events. Brief visits can involve many feeding ticks.
- **Recovery** counts only the animals alive when the dry spell started. If a newborn replaces a death, the total population can hide the loss.
- **One cycle later** shows a second census if you leave the meadow alone. A hare family is present when at least one living hare belongs to that founder’s line. The badger count includes all living badgers. A single census cannot establish long-term stability.

Choose **Rewind & move a patch**. Select a square by tapping the map, using the arrow keys on the map or choosing a coordinate in the site menu. A1 is the top left square. A locked patch stays in place. Numbers on previously tested squares show how many of the eight survived there during this visit.

**Continue in sandbox** opens your chosen outcome at recovery, paused. Use **Save world** there to keep it in this browser. Leaving the case discards the temporary replays.

## How to verify a run

After installing dependencies, run the following locally from the repository root.

```sh
npm run case:pip -- --site D7
npm run case:pip
```

The first command replays the original two-patch rescue. Replace D7 with any legal site from your own attempt. The report includes the identities of the lost animals, Pip’s first meal and the later census. The second command independently enumerates all legal alternatives, checks the two opening outcomes and exits with an error if the expected totals change.

[The meadow recipe](../src/experiments/CloverHollow.ts) uses seed 31. The case starts at tick 120 with eight animals, their current decisions and both random streams. Both patches are planted in a single habitat edit, in cell order, with L7 fixed. The untouched comparison skips the edit. Each tick is 0.1 simulated seconds.

[The case model](../src/experiments/PipCase.ts) records observations, targets, feeding counters and movement through tick 240. The browser receives these records from a local worker. Rewinding moves through recorded frames. Changing sites runs a fresh simulation. The sandbox gets the full tick-240 checkpoint. A separate continuation advances 360 more ticks for the census.

## Evidence and spoilers

<details>
<summary>See one solution and the placement sweep</summary>

At D7, Pip first senses the new plant after 1.0 s. Pip changes targets 14 times, never eats and dies of starvation at 10.9 s. Without planting, Pip eats after 4.0 s and lives, but Clover, Bramble and Fern die.

Move that patch one square north to D6. Pip sees the patch after 0.5 s, targets it at 0.8 s and eats at 2.6 s. All eight survive to recovery. Pip switches targets 16 times in this run. The timing of feeding helps explain why counting switches alone would be misleading. A switch counts a change between successive food targets, ignoring periods without a target.

| Who could immediately see the relocated patch? | Legal sites | Saved all eight |
| --- | ---: | ---: |
| Both Pip and Clover | 17 | 12 |
| One or neither | 136 | 8 |
| All alternatives | 153 | 20 |

Only three of those 20 retained all four hare families and a badger at tick 600. D6 retained two families and no badgers. D3 retained all four families and one badger.

```sh
npm run case:pip -- --spoilers
```

These are exact counts for this particular meadow. They make the sight clue useful without guaranteeing a rescue. They do not estimate success across other seeds or measure how much fun players will have.

</details>

## Finding another mystery

A useful case needs a surprising result, evidence a player can inspect before acting, and an alternative they can reproduce. Compare the identities of the original animals as well as aggregate population. Test the suggested clue against the full set of available choices when feasible.

A separate local probe found a different mechanism. Start with the meadow’s initial configuration, set seed to 6 and set the agent parameters to `population: 8`, `hunterRatio: 0.125`, `metabolism: 1.5` and `reproductionThreshold: 140`. Run from tick 0 through 120. With no edits, predation kills animals 5, 4 and 2. Put a sanctuary at N9 before the first step and those three survive, while animals 1 and 6 die instead. This is a candidate for further investigation. Only Pip’s case is playable here.

[Replay tests](../src/tests/pip-case.test.ts) · [Browser scenarios](../browser-tests/pip-mystery.spec.ts) · [Habitat and family records](CREATURE_STORIES.md)
