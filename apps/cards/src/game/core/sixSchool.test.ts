import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceOf } from './cardBalance';
import { pool, rebirthPool } from './content';
import { battleCardEffect, costOf, effectOf, nextTrialSpirit, createSixSchoolRun, intentText, needsCardTarget, reduceRun, runCard, trialArtifactOffer, trialRefinementTargets } from './engine';
import { SIX_SCHOOL_CARDS, SIX_SCHOOLS, SIX_SCHOOL_RULES, TRIAL_ARTIFACTS, YULING_ELEMENTS, YULING_STARTER_PAIR } from './sixSchool';
import type { CardInstance, SixSchoolRun } from './types';

function combat(s: SixSchoolRun, ids: string[]) {
  const current = reduceRun(s,{type:'enter',node:'0-1'});
  current.battle!.hand = ids.map((card,index)=>({card,uid:`test-${index}`,upgraded:false}));
  Object.assign(current.battle!.enemies[0],{hp:100,maxHp:100,damage:7,block:0});
  return current;
}
const play = (s: SixSchoolRun,index = 0) => reduceRun(s,{type:'play',uid:s.battle!.hand[index].uid,target:'e1'});

test('five yuling elements are starter selections inside one of the six schools',()=>{
  assert.deepEqual(SIX_SCHOOLS,['yuling','shengling','zaowu','kongjian','xinling','suoyu']);
  for (const element of YULING_ELEMENTS) {
    const s = createSixSchoolRun({primary:'yuling',element},31);
    const starter = s.deck.map(({card})=>runCard(card,s)).filter(c=>c.school);
    assert.equal(s.deck.length,10);
    assert.deepEqual(starter.map(c=>[c.school,c.element]),[['yuling',YULING_STARTER_PAIR[element]],['yuling',element],['yuling',element]]);
  }
  for(const primary of SIX_SCHOOLS.filter(s=>s!=='yuling')) {
    const trial=createSixSchoolRun({primary,element:'huo'},0);
    assert(trial.deck.some(c=>runCard(c.card,trial).element==='huo'));
    assert(reduceRun(trial,{type:'enter',node:'0-1'}).battle!.hand.some(c=>runCard(c.card,trial).element==='huo'));
  }
  assert.throws(()=>createSixSchoolRun({primary:'kongjian',secondary:'yuling'},0),/基础能力/);
  assert.throws(()=>createSixSchoolRun({primary:'xinling',secondary:'xinling'},0),/不同/);
  assert.throws(()=>createSixSchoolRun({primary:'suoyu'},NaN),/种子/);
});

test('reward slots stay in the chosen pools and the trial has no legacy pool entries',()=>{
  for(const primary of SIX_SCHOOLS) {
    for(const secondary of [undefined,...SIX_SCHOOLS.filter(s=>s!==primary&&s!=='yuling')]) {
      const battle = combat(createSixSchoolRun({primary,secondary},4),['six-neutral-strike']);
      battle.battle!.enemies[0].hp = 1;
      const next = play(battle);
      assert.equal(next.phase,'reward');
      assert.deepEqual(next.offers.map(id=>runCard(id,next).school),[primary,secondary??primary,primary==='yuling'?undefined:'yuling']);
      assert.equal(new Set(next.offers).size,3);
      assert.throws(()=>reduceRun(next,{type:'reward',card:'claw'}));
    }
  }
  assert([...pool('xiaohei'),...rebirthPool()].every(c=>!c.id.startsWith('six-')));
});

test('element sequence survives neutral cards and ends at the next turn',()=>{
  const s = combat(createSixSchoolRun({primary:'yuling',element:'mu'},8),
    ['six-yuling-mu-root','six-neutral-strike','six-yuling-jin-arc','six-yuling-huo-flare']);
  const converted = play(play(play(s)));
  assert.equal(converted.battle!.enemies[0].hp,78);
  assert.equal(converted.battle!.lastElement,'jin');
  assert.equal(reduceRun(converted,{type:'end'}).battle!.lastElement,undefined);
  const same = play(play(combat(createSixSchoolRun({primary:'yuling'},8),['six-yuling-jin-edge','six-yuling-jin-arc'])));
  assert.equal(same.battle!.enemies[0].hp,82);
});

test('space retrieves the top discard, then consumes itself before it can be reused',()=>{
  const s = combat(createSixSchoolRun({primary:'kongjian'},8),['six-neutral-strike','six-kongjian-gate']);
  const discarded: CardInstance = s.battle!.hand[0];
  const next = play(play(s));
  assert(next.battle!.hand.some(c=>c.uid===discarded.uid));
  assert.equal(next.battle!.discard.length,0);
  assert.equal(next.battle!.exhaust[0].card,'six-kongjian-gate');
});

test('life gains strength and healing, creation ticks, mind cashes out and artifacts use block',()=>{
  const life = combat(createSixSchoolRun({primary:'shengling'},8),['six-shengling-body','six-shengling-breathe']);
  life.hp = 45;
  const nextLife = reduceRun(play(play(life)),{type:'end'});
  assert.equal(nextLife.battle!.strength,1);
  assert.equal(nextLife.hp,47);
  assert.equal(nextLife.battle!.energy,4);
  assert.equal(nextLife.battle!.reservedEnergy,undefined);
  assert.equal(reduceRun(nextLife,{type:'end'}).battle!.energy,6);
  const creation = combat(createSixSchoolRun({primary:'zaowu'},8),['six-zaowu-paper']);
  assert.equal(reduceRun(play(creation),{type:'end'}).battle!.enemies[0].hp,98);
  const mind = combat(createSixSchoolRun({primary:'xinling'},8),['six-xinling-read','six-xinling-break']);
  const nextMind = play(play(mind)).battle!.enemies[0];
  assert.equal(nextMind.hp,79);
  assert.equal(nextMind.weak,0);
  const artifact = combat(createSixSchoolRun({primary:'suoyu'},8),['six-suoyu-guard','six-suoyu-drive']);
  const nextArtifact = play(play(artifact)).battle!;
  assert.equal(nextArtifact.enemies[0].hp,91);
  assert.equal(nextArtifact.block,9);
});

test('balance revision and seed reproduce the play from an independent start',()=>{
  const start = {primary:'kongjian',secondary:'xinling'} as const;
  const id = 'six-kongjian-rift';
  const balance = {revision:3,overrides:{[id]:{...balanceOf(SIX_SCHOOL_CARDS[id]),cost:2,effect:{damage:25}}}};
  const a = combat(createSixSchoolRun(start,42,balance),[id]);
  const b = combat(createSixSchoolRun(start,42,balance),[id]);
  balance.overrides[id].cost = 3;
  assert.equal(a.sixSchool.balanceRevision,3);
  assert.equal(costOf(a.battle!.hand[0],a),2);
  assert.equal(play(a).battle!.enemies[0].hp,75);
  assert.deepEqual(play(a),play(b));
  assert.equal(costOf(a.battle!.hand[0],createSixSchoolRun(start,42,balance)),3);
});


test('the trial opening reveals a main-school combo without duplicating cards',()=>{
  for(const primary of SIX_SCHOOLS) {
    const run = createSixSchoolRun({primary},16);
    const b = reduceRun(run,{type:'enter',node:'0-1'}).battle!;
    assert.equal(b.hand.filter(c=>runCard(c.card,run).school===primary).length >= 2,true);
    assert.equal(new Set([...b.hand,...b.draw].map(c=>c.uid)).size,run.deck.length);
  }
});

test('early elites are optional; their reward upgrades only the card taken',()=>{
  const first = combat(createSixSchoolRun({primary:'kongjian'},81),['six-neutral-strike']);
  const elite = first.nodes.find(n=>n.floor===1&&n.kind==='elite')!;
  assert(first.nodes.some(n=>n.floor===1&&n.kind!=='elite'));
  first.battle!.enemies[0].hp=1;
  const map=reduceRun(play(first),{type:'reward',card:null});
  const fight=reduceRun(map,{type:'enter',node:elite.id});
  fight.battle!.enemies[0].hp=1;
  fight.battle!.hand=[{card:'six-neutral-strike',uid:'test',upgraded:false}];
  const reward=play(fight);
  const picked=reduceRun(reward,{type:'reward',card:reward.offers[0]});
  assert.equal(picked.deck.at(-1)?.upgraded,true);
  assert.deepEqual(picked.deck.slice(0,-1),reward.deck);
  assert.deepEqual(reduceRun(reward,{type:'reward',card:null}).deck,reward.deck);
  const target=trialRefinementTargets(reward)[0];
  assert.equal(target.card,'six-yuling-jin-edge');
  const refined=reduceRun(reward,{type:'refine',uid:target.uid});
  assert.equal(refined.deck.length,reward.deck.length);
  assert.equal(refined.deck.filter(c=>c.upgraded).length,1);
  assert.equal(refined.deck.find(c=>c.uid===target.uid)?.upgraded,true);
  assert.throws(()=>reduceRun(refined,{type:'refine',uid:target.uid}),/精英奖励/);
  assert.throws(()=>reduceRun(reward,{type:'refine',uid:reward.deck[0].uid}),/专属技能/);
});

test('a boss telegraphs the buff and executes the following heavy attack',()=>{
  const run=createSixSchoolRun({primary:'kongjian'},42);
  run.floor=5;
  let s=reduceRun(run,{type:'enter',node:'6-1'});
  const enemy=()=>s.battle!.enemies[0];
  assert.deepEqual(intentText(enemy()),['攻击 16']);
  s=reduceRun(s,{type:'end'});
  assert.deepEqual(intentText(enemy()),['格挡 8','力量 +1']);
  s=reduceRun(s,{type:'end'});
  assert.deepEqual(intentText(enemy()),['攻击 24']);
  const hp=s.hp;
  s=reduceRun(s,{type:'end'});
  assert.equal(s.hp,hp-24);
});

test('a chain-only card requires a live target only while its combo is active',()=>{
  const run=combat(createSixSchoolRun({primary:'yuling'},4),['six-yuling-jin-arc']);
  run.sixSchool.cards['six-yuling-jin-arc'].effect={elementChain:5};
  const card=run.battle!.hand[0];
  assert.equal(needsCardTarget(card,run),false);
  run.battle!.lastElement='shui';
  assert.equal(needsCardTarget(card,run),true);
  assert.throws(()=>reduceRun(run,{type:'play',uid:card.uid,target:''}),/敌人/);
});


test('healing is a life branch, not a seventh school; both combo inputs are required',()=>{
  assert.throws(()=>createSixSchoolRun({primary:'shengling',secondary:'kongjian',healing:true},0),/不能/);
  assert.throws(()=>createSixSchoolRun({primary:'kongjian',healing:true},0),/生灵/);
  const heal=createSixSchoolRun({primary:'shengling',element:'shui',healing:true},0);
  assert(heal.deck.some(c=>c.card==='six-shengling-healing'));
  assert.equal(runCard('six-shengling-healing',createSixSchoolRun({primary:'shengling'},0)),undefined);
  for(const [secondary,name] of [['zaowu','画灵'],['xinling','灵誓']] as const) {
    const start=createSixSchoolRun({primary:'shengling',secondary},2);
    const combo=Object.values(start.sixSchool.cards).find(c=>c.name===name)!;
    assert(combo);
    assert(!start.deck.some(c=>c.card===combo.id));
    const s=combat(start,['six-neutral-strike']);
    const node=s.nodes.find(n=>n.floor===1&&n.kind==='elite')!;
    s.visited=[node.id]; s.floor=node.floor;
    s.battle!.enemies[0].hp=1;
    const reward=play(s);
    assert(reward.offers.includes(combo.id));
    assert.equal(reduceRun(reward,{type:'reward',card:combo.id}).deck.at(-1)?.upgraded,true);
  }
});

test('bounded attributes and a skill-specific refinement are snapped at the start',()=>{
  assert.throws(()=>createSixSchoolRun({primary:'shengling',attributes:{con:500,siz:50,pow:85}},0),/0–100/);
  const id='six-shengling-body';
  const balance={revision:3,overrides:{[id]:{...balanceOf(SIX_SCHOOL_CARDS[id]),effect:{block:7,strength:1,reserveEnergy:1}}}};
  const run=createSixSchoolRun({primary:'shengling',attributes:{con:75,siz:65,pow:75}},0,balance);
  balance.overrides[id].effect.block=99;
  const battle=combat(run,[id,id]);
  for(const card of battle.battle!.hand) card.upgraded=true;
  assert.equal(run.maxHp,62);
  assert.equal(battle.battle!.energy,4);
  assert.equal(effectOf(battle.battle!.hand[0],battle).block,8);
  assert.equal(runCard(id,run).upgrade?.name,'巨力·蓄势');
  const reserved=play(play(battle));
  assert.equal(reserved.battle!.energy,2);
  assert.equal(reserved.battle!.reservedEnergy,2);
  assert.equal(reduceRun(reserved,{type:'end'}).battle!.energy,6);
});


test('puppet art and identity belong to creation, not the mind pool',()=>{
  assert.equal(SIX_SCHOOL_CARDS['six-zaowu-puppet'].school,'zaowu');
  assert.equal(SIX_SCHOOL_CARDS['six-zaowu-puppet'].name,'傀儡术');
  assert.equal(runCard('six-zaowu-puppet',createSixSchoolRun({primary:'xinling'},0)),undefined);
  assert.equal(runCard('legacy-61').school,'zaowu');
  assert.equal(runCard('rebirth:傀儡术').school,'zaowu');
});

test('all five environments react once each turn to eligible Yuling only',()=>{
  const cards=['six-yuling-jin-edge','six-yuling-mu-root','six-yuling-shui-flow','six-yuling-huo-flare','six-yuling-tu-wall'];
  const bonuses=[['damage',3],['block',3],['draw',1],['damage',4],['block',4]] as const;
  for(const [i,element] of YULING_ELEMENTS.entries()){
    const start=createSixSchoolRun({primary:'yuling',element},24);
    start.nodes[0].environment=element;
    const fight=combat(start,['six-neutral-guard',cards[i],cards[i]]);
    fight.battle!.energy=8;
    const [key,qty]=bonuses[i];
    const afterNeutral=play(fight);
    const c=afterNeutral.battle!.hand[0];
    assert.equal(afterNeutral.battle!.environmentUsed,undefined);
    assert.equal(battleCardEffect(c,afterNeutral)[key],(effectOf(c,afterNeutral)[key]??0)+qty);
    const used=play(afterNeutral);
    assert.equal(used.battle!.environmentUsed,true);
    assert.deepEqual(battleCardEffect(used.battle!.hand[0],used),effectOf(used.battle!.hand[0],used));
    assert.equal(reduceRun(used,{type:'end'}).battle!.environmentUsed,undefined);
  }
});

test('unspent energy carries within battle but resets between battles',()=>{
  const s=combat(createSixSchoolRun({primary:'suoyu'},10),['six-neutral-strike']);
  s.battle!.energy=7;s.battle!.reservedEnergy=2;
  assert.equal(nextTrialSpirit(s.battle!),7);
  assert.equal(reduceRun(s,{type:'end'}).battle!.energy,7);
  s.battle!.energy=0;s.battle!.reservedEnergy=undefined;
  assert.equal(reduceRun(s,{type:'end'}).battle!.energy,2);
  s.battle!.energy=7;s.battle!.enemies[0].hp=1;
  const map=reduceRun(play(s),{type:'reward',card:null});
  const next=reduceRun(map,{type:'enter',node:map.nodes.find(n=>n.floor===1&&n.kind==='battle')!.id});
  assert.equal(next.battle!.energy,3);
});

test('artifacts are separate from cards, single-slot and once per battle',()=>{
  const run=createSixSchoolRun({primary:'zaowu'},1);
  assert.throws(()=>reduceRun(run,{type:'use-trial-artifact'}),/法宝/);
  const shop=structuredClone(run);shop.phase='shop'; shop.floor=3;shop.gold=200;
  const id=trialArtifactOffer(shop)!;
  const equipped=reduceRun(shop,{type:'equip-trial-artifact',id});
  assert.equal(equipped.gold,200-SIX_SCHOOL_RULES.economy.artifact);
  assert.deepEqual(equipped.deck,shop.deck);
  assert.equal(trialArtifactOffer(equipped),undefined);
  assert.throws(()=>reduceRun(equipped,{type:'equip-trial-artifact',id}),/法宝/);
  equipped.phase='map';equipped.floor=-1;
  const s=combat(equipped,['six-neutral-strike']);
  s.hp=30;
  const effect=TRIAL_ARTIFACTS[id].effect;
  const used=reduceRun(s,{type:'use-trial-artifact'});
  assert.equal(used.battle!.block,s.battle!.block+(effect.block??0));
  assert.equal(used.battle!.energy,s.battle!.energy+(effect.energy??0));
  assert.equal(used.hp,s.hp+(effect.heal??0));
  assert.throws(()=>reduceRun(used,{type:'use-trial-artifact'}),/法宝/);
  const elite=combat(run,['six-neutral-strike']);
  elite.visited=[elite.nodes.find(n=>n.floor===1&&n.kind==='elite')!.id];elite.floor=1;
  elite.battle!.enemies[0].hp=1;
  const reward=play(elite), taken=reduceRun(reward,{type:'equip-trial-artifact',id:trialArtifactOffer(reward)!});
  assert.equal(taken.phase,'map'); assert.deepEqual(taken.deck,reward.deck);
  assert.throws(()=>reduceRun(taken,{type:'reward',card:reward.offers[0]}));
});
