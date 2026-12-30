import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evidence, instructions, loop, openRouter, review, validate } from '../src/review/index.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'manuel-'));
  t.after(() => rm(dir,{ recursive:true,force:true }));
  const states = {};
  for (const key of ['A','B','C']) {
    states[key] = { url:'private', screenshots:{ '390x844':key+'.png' } };
    await writeFile(join(dir,key+'.png'),Buffer.from('89504e470d0a1a0a'+key+'0','hex'));
  }
  const edges = [{ from:'A', to:'B', status:'passed', action:{label:'Continue'} },
    { from:'B', to:'C', status:'blocked', action:{label:'Delete'} }];
  await writeFile(join(dir,'ledger.json'),JSON.stringify({ states,edges }));
  return { dir, path:['A','B'], viewport:'390x844', goal:'Answer and continue.', rubric:{flow:'Is this cohesive?', response:'Can I reply?'} };
}
const flow = {id:'flow',verdict:'pass',frames:[1,2],reason:'Continue leads to the next exercise.'};
const fail = {id:'response',verdict:'fail',frames:[1],reason:'The question has no answer field.',
  fix:'Place a labelled field immediately below the question.',retest:'Enter a sentence before continuing.'};
const pass = {id:'response',verdict:'pass',frames:[1],reason:'The labelled field contains a sentence.'};
const judge = row => async () => ({ answers:[flow,row] });

test('read a single observed path, never siblings or a blocked transition', async t => {
  const cfg = await fixture(t), run = await evidence(cfg);
  assert.equal(run.frames[1].action,'Continue');
  assert.doesNotMatch(JSON.stringify(instructions(run)), /private|\.png|Delete/);
  for (const path of [['A','C'],['B','C'],['B','A'],['A','Z']])
    await assert.rejects(evidence({...cfg,path}));
  await assert.rejects(evidence({...cfg,viewport:'320x640'}));
});
test('refuse an image symlink outside the selected run',async t => {
  const cfg=await fixture(t);
  await rm(join(cfg.dir,'A.png'));
  await symlink(new URL(import.meta.url).pathname,join(cfg.dir,'A.png'));
  await assert.rejects(evidence(cfg),/outside/);
});
test('reject invented citations, incomplete checks and unexplained failures', async t => {
  const run = await evidence(await fixture(t));
  for (const answers of [[flow],[flow,flow],[flow,{...fail,fix:''}],[flow,{...fail,reason:''}],
      [flow,{...fail,retest:''}],[flow,{...pass,frames:[3]}],[{...flow,frames:[1]},pass]])
    assert.throws(()=>validate(run,{answers}));
});
test('send failures to the host, collect fresh evidence and check every question again', async t => {
  const cfg=await fixture(t);
  let rounds=0;
  const result=await loop({ capture:()=>evidence(cfg), model:'fixture',
    judge:async prompt=>{
      assert.equal(prompt.previousConcerns.length,rounds++);
      if(rounds===2)assert.equal(prompt.previousConcerns[0].retest,fail.retest);
      return {answers:[flow,rounds===1?fail:pass]};
    },revise:async pending=>{
      assert.equal(pending[0].fix,fail.fix);
      await writeFile(join(cfg.dir,'A.png'),Buffer.from('89504e470d0a1a0a99','hex'));
      return true;
    }});
  assert.equal(result.round,2);
  assert.equal(result.state,'passed');
  assert.equal(result.answers[1].change,'now passing');
  assert(!JSON.stringify(result).includes('"image"'));
});
test('stop at the round limit, on unchanged evidence, or when evidence is insufficient',async t=>{
  const run=await evidence(await fixture(t));
  const previous=await review(run,{judge:judge(fail)});
  await assert.rejects(review(run,{previous,judge:judge(pass)}),/not changed/);
  await assert.rejects(review(run,{previous,limit:1,judge:judge(pass)}),/limit/);
  assert.equal((await review(run,{limit:1,judge:judge(fail)})).state,'limit');
  const result=await loop({capture:()=>run,judge:judge({...fail,verdict:'unknown'}),revise:assert.fail});
  assert.equal(result.state,'needs evidence');
});
test('provider receives only the intended images and rejects invalid output',async t=>{
  const run=await evidence(await fixture(t));
  const ask=openRouter('vision','test',async (url,opts)=>{
    const body=JSON.parse(opts.body);
    assert.equal(body.input[0].content.filter(p=>p.type==='input_image').length,2);
    assert.doesNotMatch(opts.body,/private|ledger.json|\.png/);
    return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'not JSON'}]}]})};
  });
  await assert.rejects(review(run,{judge:ask}),/JSON/);
});

test('CLI passes only unresolved questions to the next round',async t=>{
  const {spawnSync}=await import('node:child_process');
  const {readFile}=await import('node:fs/promises');
  const {dir,rubric,goal,viewport}=await fixture(t);
  const file=name=>join(dir,name);
  await writeFile(file('questions.json'),JSON.stringify(rubric));
  await writeFile(file('answers.json'),JSON.stringify({answers:[flow,fail]}));
  function cli(...args) {
    return spawnSync(process.execPath,['bin/agent-manuel.mjs','review','--path','A,B','--run',dir,
      '--viewport',viewport,'--goal',goal,'--questions',file('questions.json'),...args],{encoding:'utf8'});
  }
  const first=cli('--answers',file('answers.json'),'--out',file('one'));
  assert.equal(first.status,1,first.stderr);
  const read=async name=>JSON.parse(await readFile(file(name),'utf8'));
  assert.deepEqual((await read('one/feedback.json')).concerns.map(a=>a.id),['response']);
  await writeFile(file('A.png'),Buffer.from('89504e470d0a1a0a99','hex'));
  const second=cli('--previous',file('one/review.json'),'--prepare','--out',file('two'));
  assert.equal(second.status,0,second.stderr);
  assert.equal((await read('two/prompt.json')).prompt.previousConcerns[0].reason,fail.reason);
});

test('review a single image without forcing a navigation or a next action',async t=>{
  const {dir}=await fixture(t);
  const run=await evidence({dir,imageFile:'A.png',goal:'Recognize earnings.'});
  assert.equal(run.subjects.purpose.scope,'image');
  assert.ok(run.rubric.meaning && !run.rubric.flow);
  const answers=Object.keys(run.rubric).map(id=>({...pass,id}));
  assert.throws(()=>validate(run,{answers}),/takeaway/);
  answers[0].takeaway='My pay increased this quarter.';
  assert.equal(validate(run,{answers})[0].takeaway,answers[0].takeaway);
});

test('give each piece a separate judgment and restrict citations to its frames',async t=>{
  const {dir,goal,path,viewport}=await fixture(t);
  const pieces=[{id:'intro',name:'Introduction',scope:'section',frames:[1]},
    {id:'final',name:'Closing page',scope:'page',frames:[2]}];
  const run=await evidence({dir,goal,path,viewport,pieces});
  assert.equal(Object.keys(run.rubric).length,12);
  assert.ok(run.rubric['intro.connection']&&run.rubric['final.direction']);
  const answers=Object.entries(run.subjects).map(([id,p])=>({...pass,id,frames:p.frames,
    takeaway:'I can answer before I continue.'}));
  const report=await review(run,{judge:async()=>({answers})});
  assert.equal(report.state,'passed');
  answers[0].frames=[2];
  assert.throws(()=>validate(run,{answers}),/Wrong evidence/);
  await assert.rejects(evidence({dir,goal,path,viewport,pieces:[pieces[0],pieces[0]]}),/unique/);
  await assert.rejects(evidence({dir,goal,path,viewport,pieces:[{...pieces[0],frames:[3]}]}),/ordered/);
  const other=await evidence({dir,goal,path,viewport,scope:'page'});
  assert.throws(()=>instructions(other,report),/Keep/);
});

test('one still cannot prove a media sequence',async t=>{
  const {dir}=await fixture(t);
  const run=await evidence({dir,imageFile:'A.png',scope:'media',goal:'Understand a sequence.'});
  const answers=Object.keys(run.rubric).map(id=>({...pass,id,takeaway:'An empty field is visible.'}));
  assert.throws(()=>validate(run,{answers}),/two frames/);
  Object.assign(answers.at(-1),{verdict:'unknown',retest:'Show the later frames.'});
  const result=await review(run,{judge:async()=>({answers})});
  assert.equal(result.state,'needs evidence');
  assert.equal(result.pending[0].subject.rule,'sequence');
});

test('prior feedback guides the review without counting as current evidence',async t=>{
  const {readFile}=await import('node:fs/promises');
  const rubric=JSON.parse(await readFile(new URL('../examples/guided-review/questions.json',import.meta.url),'utf8'));
  const run=await evidence({...await fixture(t),rubric});
  const prompt=instructions(run);
  assert.equal(Object.keys(prompt.questions).length,18);
  assert.match(prompt.questions.visualContinuity,/directly on the background/);
  assert.match(prompt.questions.alignment,/15 pixels left/);
  assert.match(prompt.questions.identity,/calculator appeared/);
  assert.match(prompt.questions.period,/two months/);
  assert.match(prompt.questions.copy,/Last month of Q4/);
  assert.match(prompt.questions.clutter,/stacked/);
  assert.match(prompt.questions.reflection,/routine paycheque/);
  assert.match(prompt.questions.navigation,/beneath the illustration/);
  assert.match(prompt.task,/Never treat them as evidence/);
  assert.throws(()=>validate(run,{answers:[flow,fail]}),/every question/);
});
