import { cardText } from './cardText';
import type { Element } from '@lxh/shared-types/models';
import type { Card, Effect, Intent, NodeKind, SixSchool, TrialArtifactId } from './types';

export const SIX_SCHOOLS = ['yuling', 'shengling', 'zaowu', 'kongjian', 'xinling', 'suoyu'] as const;
export const SCHOOL_NAMES: Record<SixSchool, string> = {
  yuling: '御灵', shengling: '生灵', zaowu: '造物', kongjian: '空间', xinling: '心灵', suoyu: '锁御',
};
export const YULING_ELEMENTS = ['jin', 'mu', 'shui', 'huo', 'tu'] as const;
export const YULING_STARTER_PAIR: Record<Element, Element> = {
  jin: 'shui', mu: 'huo', shui: 'jin', huo: 'tu', tu: 'jin',
};
export const SIX_SCHOOL_RULES = {
  version: 4,
  gold: 40,
  spirit: {opening:3, recovery:2, carry:3, cap:8, reserve:2},
  economy: {card:42, remove:30, artifact:55, eliteGold:50, battleGold:24, eliteRecovery:5},
  map: [
    ['battle'],
    ['battle', 'event', 'elite'],
    ['elite', 'battle', 'event'],
    ['rest', 'shop', 'battle'],
    ['battle', 'event', 'battle'],
    ['elite', 'rest', 'shop'],
    ['boss'],
  ] satisfies NodeKind[][],
  encounters: {
    battle: { hp: 26, hpPerFloor: 4, damage: 7, damagePerTwoFloors: 1 },
    elite: { hp: 49, hpPerFloor: 5, damage: 12, damagePerTwoFloors: 1 },
    boss: { hp: 131, hpPerFloor: 0, damage: 16, damagePerTwoFloors: 0 },
  },
  companion: { hp: 17, damage: 5, firstFloor: 4 },
} as const;

export const TRIAL_ENVIRONMENTS: Record<Element,{name:string; description:string}> = {
  jin:{name:'金鸣遗墟',description:'每回合首张金牌：有基础伤害时 +3，否则格挡 +2。'},
  mu:{name:'长生古林',description:'每回合首张木牌：有基础伤害时施加侵蚀 2，否则格挡 +3。'},
  shui:{name:'寒涧',description:'每回合首张水牌：额外抽 1 张。'},
  huo:{name:'赤焰炉谷',description:'每回合首张火牌：有基础伤害时 +4，否则格挡 +2。'},
  tu:{name:'岩脊石庭',description:'每回合首张土牌：额外获得 4 格挡。'},
};

export const TRIAL_ARTIFACTS: Record<TrialArtifactId,{name:string; description:string; effect:Effect}> = {
  ward:{name:'石庭护印', description:'主动：获得 10 格挡。',effect:{block:10}},
  reservoir:{name:'蓄灵灯', description:'主动：获得 2 灵力，抽 1 张。',effect:{energy:2,draw:1}},
  sprout:{name:'回春枝', description:'主动：恢复 5 生命。',effect:{heal:5}},
};

export function trialEnvironmentEffect(element:Element, base:Effect):Effect {
  switch(element) {
    case 'jin': return base.damage?{damage:3}:{block:2};
    case 'mu': return base.damage?{poison:2}:{block:3};
    case 'shui': return {draw:1};
    case 'huo': return base.damage?{damage:4}:{block:2};
    case 'tu': return {block:4};
  }
}

/** Role is derived from effects; schools and legacy action types still drive existing rules. */
export function trialCardRole(e:Effect,type:Card['type']) {
  if(e.damage||e.damageFromBlock||e.damageFromDebuffs||e.elementChain) return '攻击';
  if(type==='能力'||e.strength||e.summon||e.domain||e.regen||e.reserveEnergy) return '增益';
  if(e.block) return '防御';
  return '辅助';
}

/** Visible, repeatable enemy patterns. A guarded setup round announces the next heavy hit. */
export function trialIntents(kind: NodeKind, floor: number, damage: number): Intent[] {
  if (kind === 'boss') return [{damage}, {block: 8, strength: 1}, {damage: damage+7}];
  if (kind === 'elite') return [{damage}, {block: 6, strength: 2}, {damage: damage+4}, {damage: damage-3}];
  if (floor === 0) return [{damage}, {block: 6}, {damage}];
  return floor % 2 === 0 ? [{damage}, {block: 6}, {damage: damage+3}] : [{damage: damage-2}, {damage: damage+3}, {block: 7}];
}

type CardOptions = Pick<Partial<Card>, 'exhaust' | 'target' | 'type' | 'element'>;
function define(
  school: SixSchool | 'neutral', key: string, name: string,
  cost: number, effect: Effect, options: CardOptions = {},
): Card {
  const glyph = school === 'neutral' ? '通' : SCHOOL_NAMES[school];
  const card: Card = {
    id: `six-${school}-${key}`, owner: 'all', name, cost, effect, glyph,
    text: '', source: `六系试炼 · ${glyph}`,
    type: effect.damage || effect.damageFromBlock || effect.damageFromDebuffs ? '攻击' : '技能',
    school: school === 'neutral' ? undefined : school, ...options,
  };
  card.text = cardText(card);
  return card;
}

// 每系前两张为主系开局牌，御灵则取所选元素的两张。副系只提供第一张。
export const SCHOOL_DECKS: Record<SixSchool, Card[]> = {
  yuling: [
    define('yuling', 'jin-edge', '金刃', 1, { damage: 9 }, { element: 'jin' }),
    define('yuling', 'jin-arc', '交刃', 1, { damage: 9, elementChain: 6 }, { element: 'jin' }),
    define('yuling', 'mu-root', '御木·生长', 1, { block: 10 }, { element: 'mu' }),
    define('yuling', 'mu-thorn', '回棘', 1, { damage: 7, poison: 2, elementChain: 4 }, { element: 'mu' }),
    define('yuling', 'shui-flow', '引流', 1, { block: 9, draw: 1 }, { element: 'shui' }),
    define('yuling', 'shui-wave', '叠潮', 1, { damage: 7, draw: 1, elementChain: 4 }, { element: 'shui' }),
    define('yuling', 'huo-flare', '炎爆术', 1, { damage: 10, healthCost: 1 }, { element: 'huo' }),
    define('yuling', 'huo-storm', '卷焰', 2, { damage: 10, elementChain: 6 }, { element: 'huo', target: 'all' }),
    define('yuling', 'tu-wall', '土盾', 1, { block: 11 }, { element: 'tu' }),
    define('yuling', 'tu-slope', '覆岩', 1, { damage: 6, block: 4, elementChain: 4 }, { element: 'tu' }),
  ],
  shengling: [
    define('shengling', 'breathe', '养息', 1, { block: 6, regen: 2 }, { exhaust: true }),
    define('shengling', 'body', '巨力', 1, { strength: 1, block: 4, reserveEnergy: 1 }, { exhaust: true, type: '能力' }),
    define('shengling', 'pulse', '按脉', 1, { damage: 7, block: 3 }),
    define('shengling', 'recovery', '复元', 1, { heal: 4, block: 5 }, { exhaust: true }),
    define('shengling', 'vigor', '壮气', 1, { strength: 1, healthCost: 3, draw: 1, reserveEnergy: 1 }, { exhaust: true }),
    define('shengling', 'swift', '迅身', 0, { damage: 4 }),
  ],
  zaowu: [
    define('zaowu', 'paper', '裁纸成灵', 1, { summon: 2, block: 3 }, { exhaust: true, type: '能力' }),
    define('zaowu', 'mold', '塑形', 1, { damage: 8, block: 4 }),
    define('zaowu', 'pair', '双偶', 2, { summon: 3, block: 5 }, { exhaust: true, type: '能力' }),
    define('zaowu', 'rework', '重构', 1, { block: 8, draw: 1 }),
    define('zaowu', 'tools', '放飞', 2, { damage: 11 }, { target: 'all' }),
    define('zaowu', 'puppet', '傀儡术', 1, { summon: 2, block: 4 }, { exhaust:true, type:'能力' }),
  ],
  kongjian: [
    define('kongjian', 'fold', '折径', 0, { recall: 1, block: 5, draw: 1 }, { exhaust: true }),
    define('kongjian', 'rift', '划界', 1, { damage: 11 }),
    define('kongjian', 'gate', '借门', 1, { recall: 1, draw: 1, block: 7 }, { exhaust: true }),
    define('kongjian', 'anchor', '留锚', 0, { recall: 1, energy: 1 }, { exhaust: true }),
    define('kongjian', 'cross', '错位', 1, { damage: 8, block: 6 }),
    define('kongjian', 'split', '分界', 2, { damage: 11 }, { target: 'all' }),
  ],
  xinling: [
    define('xinling', 'read', '窥念', 1, { damage: 8, weak: 2, block: 2 }),
    define('xinling', 'break', '破念', 1, { damage: 7, damageFromDebuffs: 3, clearTargetDebuffs: 1 }),
    define('xinling', 'dream', '扰梦', 1, { vulnerable: 2, block: 7 }),
    define('xinling', 'faint', '失神', 1, { weak: 1, block: 6 }, { target: 'all' }),
    define('xinling', 'split', '断念', 2, { damage: 14, damageFromDebuffs: 3, clearTargetDebuffs: 1 }),
    define('xinling', 'echo', '余念', 0, { weak: 1, vulnerable: 1 }, { exhaust: true }),
  ],
  suoyu: [
    define('suoyu', 'seal', '布阵', 1, { domain: 2, block: 7 }, { exhaust: true, type: '能力' }),
    define('suoyu', 'drive', '引阵', 1, { damageFromBlock: 1 }),
    define('suoyu', 'guard', '御灵环', 1, { block: 9 }),
    define('suoyu', 'lock', '七星锁', 1, { block: 6, reduceAttack: 1 }, { exhaust: true }),
    define('suoyu', 'rampart', '合阵', 2, { damageFromBlock: 1, block: 6 }, { target: 'all' }),
    define('suoyu', 'clasp', '扣阵', 1, { damage: 7, block: 4 }),
  ],
};

export function schoolStarter(school: SixSchool, element: Element = 'jin') {
  const cards = SCHOOL_DECKS[school];
  return school === 'yuling' ? cards.filter(card => card.element === element) : cards.slice(0, 2);
}

export const SIX_BASICS = [
  define('neutral', 'strike', '探锋', 1, { damage: 7 }),
  define('neutral', 'guard', '定息', 1, { block: 6 }),
];
export const SIX_NEUTRAL_REWARDS = [
  define('neutral', 'aid', '敷药', 1, { heal: 4, block: 4 }, { exhaust: true }),
  define('neutral', 'sweep', '拦路扫', 1, { damage: 5 }, { target: 'all' }),
  define('neutral', 'guardbreak', '开路', 1, { damage: 9 }),
];
export const TRIAL_HEALING = define('shengling','healing','清凝仙术',2,{heal:5,block:8},{exhaust:true});
const COMBOS: {schools:SixSchool[]; card:Card}[] = [
  {schools:['shengling','zaowu'], card:define('zaowu','paint','画灵',2,{summon:3,regen:2},{exhaust:true,type:'能力'})},
  {schools:['shengling','xinling'], card:define('xinling','oath','灵誓',2,{weak:2,block:8,strength:1},{exhaust:true,target:'all'})},
];

export function trialCombo(primary:SixSchool, secondary?:SixSchool) {
  return COMBOS.find(({schools})=>schools.includes(primary)&&secondary&&schools.includes(secondary))?.card;
}

/** 人设细表兼容的手动投影。只读数值，不上传 OC／身份记录；没有细表就用基线。 */
export function projectTrialAttributes(input?: {con:number; siz:number; pow:number}) {
  if(input && ![input.con,input.siz,input.pow].every(n=>Number.isInteger(n)&&n>=0&&n<=100)) {
    throw new Error('体质、体型、意志须为 0–100 的整数。');
  }
  const {con,siz,pow}=input??{con:50,siz:50,pow:50};
  return {hp:60+Math.floor((con+siz)/20)-5, openingEnergy:pow>=75?1:0};
}

export function trialStarter(primary:SixSchool, element:Element, secondary?:SixSchool, healing=false) {
  const base = primary==='yuling'
    ? [schoolStarter('yuling',YULING_STARTER_PAIR[element])[0],...schoolStarter('yuling',element)]
    : [schoolStarter('yuling',element)[0],...schoolStarter(primary)];
  if(healing) base[1]=TRIAL_HEALING;
  if(secondary) base.push(schoolStarter(secondary)[0]);
  return base;
}

// Named, distinct refinements. Add to the configured base (never overwrite a balance revision).
const GROWTH: Record<string,{name:string; delta:Effect; cost?:number}> = {
  'six-yuling-jin-edge':{name:'金刃·锋锐',delta:{damage:3,elementChain:3}},
  'six-yuling-mu-root':{name:'御木·生长·盘根',delta:{domain:1}},
  'six-yuling-huo-flare':{name:'炎爆术·余焰',delta:{damage:2,poison:2}},
  'six-yuling-tu-wall':{name:'土盾·固垒',delta:{block:2,domain:1}},
  'six-shengling-body':{name:'巨力·蓄势',delta:{reserveEnergy:1,block:1}},
  'six-shengling-healing':{name:'清凝仙术·净息',delta:{regen:2},cost:-1},
  'six-zaowu-rework':{name:'重构·复刻',delta:{summon:1}},
  'six-zaowu-paint':{name:'画灵·赋生',delta:{summon:1,regen:1}},
  'six-zaowu-puppet':{name:'傀儡术·牵偶',delta:{summon:1,block:3}},
  'six-xinling-oath':{name:'灵誓·同心',delta:{weak:1,block:4}},
  'six-suoyu-guard':{name:'御灵环·守阵',delta:{domain:1}},
  'six-suoyu-lock':{name:'七星锁·锁势',delta:{reduceAttack:1,block:2}},
};
export function refineTrialCard(card: Card): Card {
  const growth=Object.hasOwn(GROWTH,card.id)?GROWTH[card.id]:undefined;
  if(!growth) return card;
  const effect={...card.effect};
  for(const [key,value] of Object.entries(growth.delta) as [keyof Effect,number][]) {
    effect[key]=(effect[key]??0)+value;
  }
  if(effect.reserveEnergy) effect.reserveEnergy=Math.min(2,effect.reserveEnergy);
  const upgrade={name:growth.name,cost:Math.max(0,card.cost+(growth.cost??0)),effect,
    condition:card.condition,conditionPct:card.conditionPct,
    text:cardText({...card,effect})};
  return {...card,upgrade};
}

export const SIX_SCHOOL_CARDS = Object.fromEntries(
  [...SIX_BASICS, ...SIX_NEUTRAL_REWARDS, ...Object.values(SCHOOL_DECKS).flat(), TRIAL_HEALING, ...COMBOS.map(c=>c.card)]
    .map(card => [card.id, refineTrialCard(card)]),
) as Record<string, Card>;
