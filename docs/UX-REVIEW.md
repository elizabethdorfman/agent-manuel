# Review a journey and check the fixes.

Record a test flow with Agent Manuel. Open the run’s `ledger.json` and choose up to twelve state keys connected by passed edges. Use one viewport per review. A list of unrelated pages cannot show whether a sequence makes sense.

## Start with the story.

The reviewer first writes one sentence in the viewer’s own words explaining what they understood. It tests the visible evidence against five shared rules.

1. **Give each piece one purpose.** Someone seeing it for the first time should be able to say what it means.
2. **Tell one coherent story.** The words, illustrations, numbers and controls should support the same idea.
3. **Make the important thing stand out.** The order in which people notice things should help them understand the message.
4. **Provide enough context.** Readers should know what a number represents, when it applies and what they can compare it with.
5. **Deliver what the opening promises.** Give the viewer a clear insight, feeling or decision. A purely informational image can be complete on its own.

A sixth rule depends on the subject. An image should reinforce the message. A media sequence should develop an idea. A section should connect to its surroundings. A page should lead to a meaningful conclusion or choice. A journey should progress toward an outcome.

For example, an earnings illustration may look clear on its own while the surrounding page suggests that changing a slider answers a personal reflection. Review those two subjects separately. One passing result cannot cancel another subject’s failure.

A single recorded state defaults to a page and a longer path defaults to a journey. Use `--scope image`, `--scope media`, `--scope section`, `--scope page` or `--scope journey` to choose explicitly. For a standalone PNG, use the following command.

```sh
node bin/agent-manuel.mjs review --image illustration.png --goal 'Understand quarterly earnings.' --prepare --out illustration-review
```

For multiple subjects in one review, pass `--pieces pieces.json` with up to five named subjects. Frame numbers start at one and refer to the selected path. Name the visible region precisely. The reviewer receives the full selected frames and may cite only the assigned frames for each subject. Crop sensitive material before including it. Media review uses ordered stills. Audio and exact timing remain unverified.

```json
[
  {"id":"art","name":"The earnings illustration","scope":"image","frames":[1]},
  {"id":"note","name":"The reflection below the illustration","scope":"section","frames":[1,3]},
  {"id":"summary","name":"The spending page","scope":"page","frames":[2]},
  {"id":"lesson","name":"The full exercise","scope":"journey","frames":[1,2,3]}
]
```

Keep the same subjects in subsequent rounds. A missing judgment, a missing takeaway or a citation outside the named frames makes the review invalid.

Use `--checks` for a separate detailed inspection of flow, focus, ways to answer questions, consistency, feedback, recovery, readability and completion. Use `--questions questions.json` for a custom set such as `{"flow":"Does the sequence make sense?", "reply":"Can I answer the question?"}`. Keep the IDs stable.

## Check a design against earlier feedback.

The [guided review questions](../examples/guided-review/questions.json) pair fifteen design principles with earlier examples and a specific test. The examples describe feedback on a financial dashboard. They contain no screenshots, account records or identity details. The examples help a reviewer decide what to inspect. They do not count as evidence that a new design works.

Pass `--questions examples/guided-review/questions.json` to use them. For a shorter review, copy only the relevant entries into a local JSON object and pass that file. Choose the same questions for each round. For instance, to review the opening pair of screens, select purpose, period, navigation, clutter and copy. When the capture cannot show a behavior, mark it unknown and request the missing observation.

Keep proposed changes separate from approved examples. Before training a model, compare its judgments with human reviews on screens the model has not seen as examples. Track missed issues and incorrect flags separately. No training happens during a review.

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
