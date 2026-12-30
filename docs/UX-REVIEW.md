# Review a journey and check the fixes.

Record a test flow with Agent Manuel. Open the run’s `ledger.json` and choose up to twelve state keys connected by passed edges. Use one viewport per review. A list of unrelated pages cannot show whether a sequence makes sense.

The default questions cover flow, focus, ways to answer questions, consistency between steps, visible feedback, recovery, readability and task completion. To replace them, pass `--questions questions.json` with a JSON object such as `{"flow":"Does the sequence make sense?", "reply":"Can I answer the question?"}`. Keep the IDs stable.

## Prepare an offline review.

Use Node 22 or later. Replace the sample paths and keys with the ones from your recording. Each output directory must be new.

```sh
review() {
  node bin/agent-manuel.mjs review --path start,summary,return \
    --viewport 390x844 --goal 'Write an answer, see the summary and return to the answer.' "$@"
}
review --run artifacts/first --prepare --out artifacts/prompt1
```

Give a reviewer the instructions in `prompt.json` and the listed PNGs in order. The command reads only local files. Save the response as JSON, then validate it.

```sh
review --run artifacts/first --answers answers1.json --out artifacts/review1
```

Every question needs an answer, a reason and valid frame numbers. A flow judgment needs at least two frames. A failure needs a specific fix and a way to test it. If the evidence is insufficient, use `unknown` and request the missing observation. A screenshot of an empty input cannot prove that it saves.

## Run a model review.

Instead of preparing and importing an answer, set `OPENROUTER_API_KEY` in the environment and set `VISION_MODEL` to a model ID that accepts images through the Responses API.

```sh
review --run artifacts/first --model "$VISION_MODEL" --send-images --out artifacts/ai1
```

Use fictional data. This command sends the selected screenshots, action labels, viewport, goal, questions and previous concerns to OpenRouter and the selected provider. Inspect the images and text first. Nothing automatically redacts sensitive content. Keep the run and report directories private. The combined input files must fit within 16 MiB.

## Check the next version.

Read `feedback.json` for unresolved issues. Give the reasons, proposed fixes and retests to the person or agent editing the test build. Record the changed journey. Use the same goal, viewport and questions. Include the previous report in both preparation and validation, or in the next model call.

```sh
review --run artifacts/second --previous artifacts/review1/review.json --prepare --out artifacts/prompt2
review --run artifacts/second --previous artifacts/review1/review.json --answers answers2.json --out artifacts/review2
```

The reviewer answers all questions again. Inspect `review.json` for changes, including regressions. Identical evidence is rejected. The default limit is three rounds, and `--limit` accepts 1 through 10. The command exits with 0 on success or preparation, 1 on unresolved findings and 2 on invalid input or service errors. A passing result only covers the observed journey.

## Connect the review to a test build.

The host application supplies the recording and editing functions. The CLI never executes suggested changes. This example assumes that `recordTestJourney` returns the directory, ordered path, viewport and goal for a fresh run, and that `applyReviewedFixes` returns true only after a change is ready.

```js
import { evidence, loop, openRouter } from './src/review/index.mjs';

const model = process.env.VISION_MODEL;
const report = await loop({
  model,
  judge: openRouter(model, process.env.OPENROUTER_API_KEY),
  capture: async () => evidence(await recordTestJourney()),
  revise: async pending => applyReviewedFixes(pending),
  limit: 3
});
```

The loop stops when the checks pass, when only unknowns remain, when the host declines an edit or when the limit is reached. Service errors and repeated evidence throw before another edit. The model receives no shell or browser access. Treat suggestions as untrusted text and verify important behavior with browser assertions.
