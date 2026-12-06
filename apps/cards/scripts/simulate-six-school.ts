import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { availableNodes, battleCardEffect, canPlayCard, costOf, createSixSchoolRun, effectOf, enemyDamage, reduceRun, runCard, trialArtifactOffer, trialRefinementTargets, upgradeOf } from '../src/game/core/engine';
import { SCHOOL_NAMES, SIX_SCHOOL_RULES, SIX_SCHOOLS, TRIAL_ARTIFACTS, YULING_ELEMENTS } from '../src/game/core/sixSchool';
import type { Action, Card, CardInstance, Effect, SixSchool, SixSchoolRun } from '../src/game/core/types';

type Start = Parameters<typeof createSixSchoolRun>[0];
const { values } = parseArgs({ options: {
  runs: { type: 'string', default: '100' },
  seed: { type: 'string', default: '1' },
  primary: { type: 'string' },
  secondary: { type: 'string' },
  element: { type: 'string' },
  pairs: { type: 'boolean' },
  config: { type: 'string' },
  trace: { type: 'boolean' },
  'avoid-elites': { type: 'boolean' },
} });
const runs = Number(values.runs);
const seed = Number(values.seed);
if (!Number.isInteger(runs) || runs < 1 || runs > 10000 || !Number.isInteger(seed) || seed < 0 || seed + runs - 1 > 0xffffffff) {
  throw new Error('请指定 1–10000 局以及有效的 32 位种子范围。');
}
if (values.pairs && values.secondary) throw new Error('--pairs 和 --secondary 只能使用一个。');
if (values.element && (!values.primary || !YULING_ELEMENTS.includes(values.element as NonNullable<Start['element']>))) {
  throw new Error('--element 需要搭配 --primary，取值 jin/mu/shui/huo/tu。');
}
const primary = values.primary as SixSchool | undefined;
const secondary = values.secondary as SixSchool | undefined;
if ((primary && !SIX_SCHOOLS.includes(primary)) || (secondary && !SIX_SCHOOLS.includes(secondary))) throw new Error('系别编号无效。');
const starts: Start[] = (primary ? [primary] : SIX_SCHOOLS).flatMap(school => {
  if (secondary === school || secondary === 'yuling') return [];
  const picks = values.pairs ? SIX_SCHOOLS.filter(other => other !== school && other !== 'yuling') : [secondary];
  return picks.map(other => ({ primary: school, secondary: other, element: values.element as Start['element'] }));
});
if (!starts.length) throw new Error('主系和副系不能相同。');
if (values.trace && (starts.length !== 1 || runs !== 1)) throw new Error('--trace 需指定单个构筑及 --runs 1。');
const config = values.config ? JSON.parse(readFileSync(values.config, 'utf8').replace(/^\uFEFF/, '')) : undefined;
if (values.config && (!config || !config.overrides || typeof config.overrides !== 'object' || Array.isArray(config.overrides))) {
  throw new Error('数值配置需要 revision 和 overrides，可从灵卡图鉴导出。');
}

function playScore(s: SixSchoolRun, card: Card, c: CardInstance) {
  const b = s.battle!;
  const enemies = b.enemies.filter(enemy => enemy.hp > 0);
  const target = enemies[0];
  const affected = card.target === 'all' ? enemies : [target];
  const e = battleCardEffect(c,s);
  const incoming = Math.max(0, enemies.reduce((n, enemy) => n + (enemy.intent === 'attack' ? enemyDamage(enemy) : 0), 0) - b.block);
  const future = Math.min(4, Math.ceil(enemies.reduce((n, enemy) => n + enemy.hp, 0) / 18));
  const chain = card.element && b.lastElement && card.element !== b.lastElement ? (e.elementChain ?? 0) : 0;
  const damage = (e.damage ?? 0) + (e.damageFromBlock ? b.block : 0) + chain;
  let score = 0;
  for (const enemy of affected) {
    const bonus = (e.damageFromDebuffs ?? 0) * (enemy.weak + (enemy.vulnerable ?? 0));
    const hit = Math.floor((damage || bonus ? damage + bonus + b.strength : 0) * (enemy.vulnerable ? 1.5 : 1));
    const loss = Math.max(0,hit - enemy.block);
    score += Math.min(loss,enemy.hp) + (loss >= enemy.hp ? 18 : 0);
    score += (e.weak && !enemy.weak ? enemy.damage * 0.30 : 0) + (e.vulnerable && !enemy.vulnerable ? 4.5 : 0);
    score += (e.poison ?? 0) * 1.4 + (e.reduceAttack ?? 0) * future * 0.6;
    if (e.clearTargetDebuffs && enemy.weak && enemy.intent === 'attack' && loss < enemy.hp) {
      score -= Math.max(0,enemy.damage - Math.max(enemyDamage(enemy),b.block));
    }
  }
  score += Math.min(e.block ?? 0,incoming) * (s.hp < s.maxHp/2 ? 1.5 : 1.2);
  score += (e.reserveEnergy ?? 0) * (future>1?3:0);
  score += (e.summon ?? 0) * future * 1.4 + (e.domain ?? 0) * (future - 1);
  score += (e.strength ?? 0) * future * 1.4 + Math.min(s.maxHp-s.hp,(e.heal ?? 0) + (e.regen ?? 0)) * 1.1;
  const next = b.discard.at(-1);
  const recallValue = next ? (effectOf(next,s).damage ?? 0) + (effectOf(next,s).damageFromBlock ? 4 : 0) : 0;
  score += (e.recall ? recallValue * 0.4 : 0) + (e.draw ?? 0) * (b.energy > costOf(c,s) ? 2 : 0.5) + (e.energy ?? 0) * 6;
  score -= (e.healthCost ?? 0) * 1.8;
  return { score: score / Math.max(0.7,costOf(c,s)), target: target.id };
}

function valueInDeck(card: Card, s: SixSchoolRun) {
  const e: Effect = card.effect;
  const synergy = card.school === s.sixSchool.primary ? 2 : card.school ? 1 : 0;
  const currentCopies = s.deck.filter(c => c.card === card.id).length;
  const damage = (e.damage ?? 0) * (card.target === 'all' ? 1.4 : 1);
  return synergy + (damage + (e.block ?? 0) + (e.summon ?? 0)*4 + (e.domain ?? 0)*3 +
    (e.reserveEnergy ?? 0)*3 + (e.draw ?? 0)*3 + (e.energy ?? 0)*6 + (e.vulnerable ?? 0)*2 + (e.weak ?? 0)*2 +
    (e.damageFromBlock ? 9 : 0) + (e.recall ? 6 : 0) + (e.elementChain ?? 0)*0.6 +
    (e.damageFromDebuffs ?? 0)*2 + (e.heal ?? 0)*2 + (e.regen ?? 0)*2 +
    (e.strength ?? 0)*4 + (e.poison ?? 0)*1.4 + (e.reduceAttack ?? 0)*2 -
    (e.healthCost ?? 0)*1.5) / Math.max(0.8,card.cost) - currentCopies*3;
}

function nextAction(s: SixSchoolRun): Action {
  const prices=SIX_SCHOOL_RULES.economy;
  const gearOffer=trialArtifactOffer(s);
  const bestOffer = () => [...s.offers].sort((a,b) => valueInDeck(runCard(b,s),s) - valueInDeck(runCard(a,s),s))[0];
  switch (s.phase) {
    case 'battle': {
      const id=s.sixSchool.artifact;
      if(id && !s.battle!.artifactUsed){
        const gear=TRIAL_ARTIFACTS[id].effect;
        const incoming=s.battle!.enemies.filter(e=>e.hp>0&&e.intent==='attack').reduce((n,e)=>n+enemyDamage(e),0)-s.battle!.block;
        if((gear.heal&&s.maxHp-s.hp>=gear.heal)||(gear.block&&incoming>=gear.block/2)||(gear.energy&&s.battle!.energy<2)) return {type:'use-trial-artifact'};
      }
      const candidates = s.battle!.hand.filter(c => canPlayCard(s,c))
        .map(c => ({ c, ...playScore(s,runCard(c.card,s),c) })).sort((a,b) => b.score-a.score);
      return candidates[0]?.score > 0 ? { type: 'play', uid: candidates[0].c.uid, target: candidates[0].target } : { type: 'end' };
    }
    case 'map': {
      const priorities = s.hp < s.maxHp*0.7 ? ['rest','event','battle','shop','elite']
        : values['avoid-elites'] ? ['shop','battle','event','rest','elite'] : ['elite','shop','battle','event','rest'];
      const nodes = availableNodes(s);
      nodes.sort((a,b) => priorities.indexOf(a.kind)-priorities.indexOf(b.kind) || Math.abs(a.lane-1)-Math.abs(b.lane-1));
      return { type: 'enter', node: nodes[0].id };
    }
    case 'reward': {
      const card = bestOffer();
      if(gearOffer && !s.sixSchool.artifact && !s.offers.some(id=>id==='six-zaowu-paint'||id==='six-xinling-oath')) return {type:'equip-trial-artifact',id:gearOffer};
      const refine=trialRefinementTargets(s).sort((a,b)=>valueInDeck(runCard(b.card,s),s)-valueInDeck(runCard(a.card,s),s))[0];
      // A new combo opens a distinct build; otherwise prefer refining an existing signature.
      if(refine && !s.offers.some(id=>id==='six-zaowu-paint'||id==='six-xinling-oath')) return {type:'refine',uid:refine.uid};
      return { type: 'reward', card: s.deck.length < 16 && valueInDeck(runCard(card,s),s) >= 8 ? card : null };
    }
    case 'shop': {
      if(gearOffer && !s.sixSchool.artifact && s.gold>=prices.artifact) return {type:'equip-trial-artifact',id:gearOffer};
      const card = bestOffer();
      const basic = s.deck.find(c => c.card === 'six-neutral-strike');
      if (!s.removed && s.deck.length > 8 && basic && s.gold >= prices.remove) return { type: 'remove', uid: basic.uid };
      if (card && s.gold >= prices.card && s.deck.length < 16 && valueInDeck(runCard(card,s),s) >= 10) return { type: 'buy', card };
      return { type: 'leave' };
    }
    case 'event': return { type: 'event', choice: s.hp > 45 && s.gold < 70 ? 'help' : 'leave' };
    case 'rest': {
      const candidates = s.deck.filter(c => !c.upgraded && Object.keys(effectOf(c,s)).some(k => ['damage','block','heal','draw','energy','summon','domain','strength'].includes(k)));
      candidates.sort((a,b) => valueInDeck(runCard(b.card,s),s) - valueInDeck(runCard(a.card,s),s));
      return s.hp > s.maxHp*0.75 && candidates[0] ? { type: 'rest', choice: 'upgrade', uid: candidates[0].uid } : { type: 'rest', choice: 'heal' };
    }
    default: throw new Error('已是终局。');
  }
}

function simulate(start: Start, currentSeed: number) {
  let s = createSixSchoolRun(start,currentSeed,config);
  let fights = 0;
  let turns = 0;
  while (s.phase !== 'victory' && s.phase !== 'defeat' && s.log.length < 500 && (s.battle?.turn ?? 0) < 50) {
    const action = nextAction(s);
    const prev = s;
    s = reduceRun(s,action);
    if (prev.phase !== 'battle' && s.phase === 'battle') { fights++; turns++; }
    if (action.type === 'end' && s.phase === 'battle') turns++;
    if (values.trace) {
      const played = action.type === 'play' ? prev.battle!.hand.find(c => c.uid === action.uid) : undefined;
      const picked = action.type==='reward' && action.card ? s.deck.at(-1) : action.type==='refine' ? s.deck.find(c=>c.uid===action.uid) : undefined;
      const shown = played ?? picked;
      const card = shown && (upgradeOf(shown,prev)?.name ?? runCard(shown.card,prev).name);
      const handIndex = played ? prev.battle!.hand.indexOf(played) : undefined;
      console.log(JSON.stringify({ step: s.log.length, room: s.floor+1, turn: s.battle?.turn, action, card, handIndex, hp: s.hp,
        enemies: s.battle?.enemies.map(e => ({ name: e.name, hp: e.hp, block: e.block })), phase: s.phase }));
    }
  }
  return { s, fights, turns };
}

const results = starts.map(start => {
  let wins = 0, stalls = 0, elite = 0, bosses = 0, finishHp = 0, rounds = 0, battles = 0;
  for (let i = 0; i < runs; i++) {
    const {s,fights,turns} = simulate(start,seed+i);
    if (s.phase === 'victory') { wins++; finishHp += s.hp; }
    else if (s.phase !== 'defeat') stalls++;
    if(s.visited.some(id => s.nodes.find(n => n.id === id)?.kind === 'elite')) elite++;
    if(s.floor === 6) bosses++;
    rounds += turns;
    battles += fights;
  }
  return {
    主系: SCHOOL_NAMES[start.primary], 副系: start.secondary ? SCHOOL_NAMES[start.secondary] : '—',
    局数: runs, 通关: wins, 到达首领: bosses, 进入精英: elite, 超限: stalls,
    场均回合: (rounds/battles).toFixed(2), 通关均余血: wins ? (finishHp/wins).toFixed(1) : '—',
  };
});
console.log(`数值修订 ${config?.revision ?? 0}，种子 ${seed}–${seed+runs-1}，路线：${values['avoid-elites']?'回避精英':'血量充足优先精英'}`);
console.table(results);
