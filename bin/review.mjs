import { parseArgs } from 'node:util';
import { basename, dirname, join } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { evidence, instructions, interactionChecks, openRouter, review } from '../src/review/index.mjs';

const usage = `agent-manuel review --run DIR --path KEY,KEY --viewport 390x844 --goal "..." --out NEW_DIR
agent-manuel review --image FILE.png --goal "..." --out NEW_DIR
  --scope TYPE                   Review an image, media, section, page or journey.
  --pieces FILE                  Review named parts separately against the UX rules.
  --checks                       Use the eight detailed interaction checks instead.
  --prepare                      Write a local prompt and frame list. No network access.
  --answers FILE                 Validate a local JSON response. No network access.
  --model ID --send-images       Send selected test images and action labels to OpenRouter.
  --previous FILE                Compare against a previous review.json.
  --questions FILE               Supply a JSON object of question IDs and questions.
  --limit N                      Stop after N rounds (default 3, maximum 10).`;

const json = async path => JSON.parse(await readFile(path, 'utf8'));
export async function main(args) {
  if (args.includes('--help')) { console.log(usage); return; }
  const strings = ['run','path','viewport','goal','out','answers','model','previous','questions','limit','scope','pieces','image'];
  const { values:o } = parseArgs({ args, options:{
    ...Object.fromEntries(strings.map(k => [k,{ type:'string' }])),
    checks:{ type:'boolean' }, prepare:{ type:'boolean' }, 'send-images':{ type:'boolean' }
  } });
  if ((o.image ? o.run || o.path : !o.run || !o.path) || !o.out ||
      [o.questions,o.checks,o.pieces,o.scope].filter(Boolean).length>1 || [o.prepare,o.answers,o.model].filter(Boolean).length !== 1 ||
      Boolean(o.model) !== Boolean(o['send-images'])) throw new Error(usage);
  const previous = o.previous && await json(o.previous);
  const run = await evidence({ dir:o.image?dirname(o.image):o.run, imageFile:o.image&&basename(o.image),
    path:o.path?.split(','), viewport:o.viewport, scope:o.scope, pieces:o.pieces&&await json(o.pieces),
    goal:o.goal, rubric:o.checks?interactionChecks:o.questions && await json(o.questions) });
  const prompt = instructions(run, previous);
  const judge = o.prepare ? null : o.answers ? () => json(o.answers) : openRouter(o.model,process.env.OPENROUTER_API_KEY);
  await mkdir(o.out, { mode:0o700 });
  const save = (name,data) => writeFile(join(o.out,name), JSON.stringify(data,null,2)+'\n', { flag:'wx',mode:0o600 });
  if (!judge) {
    await save('prompt.json', { prompt, screenshots:run.frames.map(f => f.file) });
    console.log('Review the selected screenshots in order with prompt.json.');
    return;
  }
  const result = await review(run,{ previous, judge, model:o.model || 'external reviewer', limit:Number(o.limit ?? 3) });
  await save('review.json',result);
  await save('feedback.json', { goal:run.goal, state:result.state, concerns:result.pending });
  for (const a of result.answers) {
    console.log(a.id, a.verdict, '('+a.change+')', 'Frames', a.frames.join(', '));
    for (const message of [a.subject?.name,a.principle,a.takeaway,a.reason,a.fix,a.retest]) if (message) console.log('  '+JSON.stringify(message));
  }
  console.log('Round',result.round,result.state);
  if (result.state !== 'passed') process.exitCode = 1;
}
