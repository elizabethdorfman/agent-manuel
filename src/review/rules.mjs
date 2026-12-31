// A principle stays stable. Its evidence depends on what someone is looking at.
export const rules = {
  purpose: 'Each piece has one clear purpose. What would a first-time viewer say it means in one sentence, and does that serve their goal? For every prompt, name the decision its answer informs. Flag irrelevant questions even when they have a working input.',
  coherence: 'The parts tell one story. Do the words, images, numbers and controls support the same idea, or does something contradict or distract from it?',
  hierarchy: 'Visual emphasis follows importance. What draws the eye first and second, and does that order help someone understand the point? Count competing actions in the default view. Identify repeat captions and secondary tools that interrupt the main task.',
  context: 'The viewer has enough context to interpret what they see. Are the subject, relevant time frame, units and relationship to the surrounding content clear? Trace the period and units from the source through the link to the result. A label alone cannot justify dropping part of the data.',
  payoff: 'The piece delivers what it promises. Can someone reach the intended insight, feeling or decision without guessing what is missing?'
};
const scopeRules = {
  image: ['meaning','The image earns its place. What does the picture communicate that supports the surrounding message, and could it suggest a different meaning?'],
  media: ['sequence','Each moment contributes to the whole. Do the visible moments establish a subject, develop the idea and leave a clear impression?'],
  section: ['connection','The section belongs where it appears. Does it build on what came before and prepare the reader for what follows, or give them a satisfying stopping point?'],
  page: ['direction','The page guides attention toward its purpose. Does the most prominent choice or conclusion follow from what the viewer has just learned?'],
  journey: ['flow','The journey has a coherent beginning, progression and outcome. Does each transition follow from the last step and bring the user closer to the stated goal? Check whether direct navigation preserves context and edits.']
};

export function storyPlan({ goal, count, pieces, scope }) {
  if (pieces && scope) throw Error('Choose a scope or a list of pieces.');
  const all = Array.from({length:count},(_,i)=>i+1);
  const targets = pieces ?? [{ id:'review', name:goal, scope:scope ?? (count===1?'page':'journey'), frames:all }];
  if (!Array.isArray(targets) || !targets.length || targets.length>5)
    throw Error('Review one to five pieces at a time.');
  const rubric={}, subjects={}, seen=new Set();
  for (const {id, name, scope:kind, frames} of targets) {
    if (typeof id!=='string' || !/^[a-z][a-z0-9_-]{0,20}$/i.test(id) || seen.has(id) ||
        typeof name!=='string' || !name.trim() || name.length>1200 || !Object.hasOwn(scopeRules,kind) ||
        !Array.isArray(frames) || !frames.length || !frames.every((n,i)=>Number.isInteger(n)&&n>(frames[i-1]??0)&&n<=count))
      throw Error('Each piece needs a unique ID, name, scope and ordered frame numbers.');
    seen.add(id);
    const [extra, rule]=scopeRules[kind];
    for(const [key,question] of Object.entries({...rules,[extra]:rule})){
      const qid=pieces?id+'.'+key:key;
      rubric[qid]=question;
      subjects[qid]={id,name,scope:kind,frames,rule:key};
    }
  }
  return {rubric,subjects};
}
