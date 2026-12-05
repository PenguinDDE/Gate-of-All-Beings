import { useState } from 'react';
import { ELEMENTS } from '@lxh/shared-types/world';
import { CardTile } from '../game/CardTile';
import { ElementBadge } from '../game/CardArtwork';
import { createSixSchoolRun, reduceRun } from '../game/core/engine';
import { SCHOOL_NAMES, SIX_SCHOOLS, YULING_ELEMENTS, projectTrialAttributes, SIX_SCHOOL_RULES, trialCombo, trialStarter } from '../game/core/sixSchool';
import type { Action, SixSchool, SixSchoolRun } from '../game/core/types';
import type { CardBalanceService } from '../game/useCardBalance';
import { ExpeditionView } from './ExpeditionView';
import './six-school-trial.css';

const STRATEGY: Record<SixSchool,string> = {
  yuling:'同一回合交替出不同元素牌，先铺垫，再吃连携伤害。',
  shengling:'先养息或强化，再用便宜的攻击兑现力量。',
  zaowu:'争取安全回合布置灵偶，让它每回合末出手。',
  kongjian:'先打值得重复的牌，再把最近弃牌回收；回收牌会消耗。',
  xinling:'保留虚弱挡一轮重击，或清掉减益换爆发。',
  suoyu:'先筑阵攒格挡，再用引阵把当前格挡变成攻击。',
};

export function SixSchoolTrial({balance,onExit}: {balance:CardBalanceService; onExit:()=>void}) {
  const [primary,setPrimary] = useState<SixSchool>('yuling');
  const [secondary,setSecondary] = useState<SixSchool>();
  const [element,setElement] = useState<typeof YULING_ELEMENTS[number]>('jin');
  const [healing,setHealing] = useState(false);
  const [attributes,setAttributes] = useState({con:50,siz:50,pow:50});
  const [run,setRun] = useState<SixSchoolRun>();
  const [error,setError] = useState('');
  const reset = () => {setRun(undefined);setError('');};
  async function begin() {
    if (!balance.snapshot || balance.busy || balance.error) return;
    try {
      const current = await balance.reload();
      if (!current) return;
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      setRun(createSixSchoolRun({primary,secondary,element,healing,attributes},seed,current));
      setError('');
    } catch(e) {setError((e as Error).message);}
  }
  if (run && run.phase !== 'victory' && run.phase !== 'defeat') return <>
    <ExpeditionView run={run} busy={false} onAction={(action:Action)=>{
      try {setRun(reduceRun(run,action));setError('');}
      catch(e) {setError((e as Error).message);}
    }} onReturn={onExit} onError={setError}/>
    {error && <p className="trial-error" role="alert">{error}</p>}
  </>;
  if (run) return <section className="trial-setup">
    <span className="eyebrow">六系试炼 · 本局结算</span>
    <h1>{run.phase==='victory'?'走通试炼':'本局止步'}</h1>
    <p>{SCHOOL_NAMES[run.sixSchool.primary]}{run.sixSchool.secondary ? `＋${SCHOOL_NAMES[run.sixSchool.secondary]}` : ' · 单系'}
      {' · '}到达第 {run.floor+1} 层 · 余血 {run.hp}/{run.maxHp} · 牌组 {run.deck.length} 张</p>
    <p className="subtle">种子 {run.seed} · 数值修订 {run.sixSchool.balanceRevision}。本次结算不写入牌录或排行榜。</p>
    <div className="hero-actions"><button className="primary" onClick={reset}>再选一套构筑</button><button className="secondary" onClick={onExit}>回众生牌录</button></div>
  </section>;
  const preview = trialStarter(primary,element,secondary,healing);
  const combo = trialCombo(primary,secondary);
  let projection: ReturnType<typeof projectTrialAttributes> | null = null;
  try {projection=projectTrialAttributes(attributes);} catch { /* report invalid inputs beside fields */ }
  return <section className="trial-setup">
    <span className="eyebrow">七层 · 独立试玩</span><h1>六系试炼</h1>
    <p>御灵人人具备。先选御灵五行，再决定是专研御灵，还是另外修习一至两个大系。路线自带五行环境，精英奖励可精进、解锁合璧或换法宝。</p>
    <fieldset><legend>构筑重点</legend><div className="trial-schools">
      {SIX_SCHOOLS.map(s=><label key={s} className={s===primary?'is-selected':''}>
        <input type="radio" name="trial-primary" checked={s===primary} onChange={()=>{setPrimary(s);setHealing(false);if(secondary===s)setSecondary(undefined);}} />
        <strong>{SCHOOL_NAMES[s]}</strong><span>{STRATEGY[s]}</span>
      </label>)}
    </div></fieldset>
    <fieldset><legend>基础御灵 · 选择本命五行</legend><div className="trial-elements">
      {YULING_ELEMENTS.map(el=><label key={el}><input type="radio" name="trial-element" checked={el===element} onChange={()=>setElement(el)}/><ElementBadge element={el}/>{ELEMENTS[el]}</label>)}
    </div></fieldset>
    <label className="trial-secondary">再修大系（可选） <select disabled={healing} value={secondary??''} onChange={e=>setSecondary(e.target.value as SixSchool || undefined)}>
      <option value="">不选 · 专注主系</option>{SIX_SCHOOLS.filter(s=>s!=='yuling').map(s=><option key={s} value={s} disabled={s===primary}>{SCHOOL_NAMES[s]}</option>)}
    </select></label>
    {primary==='shengling' && <p><label><input type="checkbox" checked={healing} onChange={e=>{setHealing(e.target.checked);if(e.target.checked)setSecondary(undefined);}}/>治愈分支：起手「清凝仙术」，不再兼修其他大系</label></p>}
    {combo && <p className="subtle">合璧 · {combo.name}：占用所选两个额外大系，击败精英后可选。</p>}
    <details><summary>带入人设细表属性（可选，手动填写）</summary>
      <p className="subtle">填写细表的最终值（基础＋加点）；只用于本局，不读取或写入 OC。体质/体型影响生命，意志满 75 首回合多 1 灵力。</p>
      <div className="trial-elements">{([['con','体质'],['siz','体型'],['pow','意志']] as const).map(([key,label])=><label key={key}>{label}<input className="trial-stat" type="number" min="0" max="100" step="1" value={Number.isFinite(attributes[key])?attributes[key]:''} onChange={e=>setAttributes({...attributes,[key]:e.target.valueAsNumber})}/></label>)}</div>
      <p role="status">{projection?`生命 ${projection.hp} · 每场首回合 ${SIX_SCHOOL_RULES.spirit.opening+projection.openingEnergy} 灵力`:'请填写 0–100 的整数。'}</p>
    </details>
    <h2>特色起手牌</h2><p className="subtle">基础御灵和主修关键牌优先入手。后续回合交替回补 2／3，可留 3 点未用灵力；强化能额外蓄灵，最多可持有 8 点。</p>
    <div className="offer-cards compact">{preview.map(c=><CardTile key={c.id} card={{card:c.id,uid:c.id,upgraded:false}} small/>)}</div>
    <p className="subtle" role="status">{balance.busy?'正在读取数值配置…':balance.error||`数值修订 ${balance.snapshot?.revision ?? '—'} · 本局锁定开局数值。`}</p>
    {error && <p className="trial-error" role="alert">{error}</p>}
    <div className="hero-actions">
      <button className="primary" disabled={balance.busy||!balance.snapshot||!!balance.error||!projection} onClick={()=>void begin()}>开始试炼</button>
      {balance.error && <button className="secondary" disabled={balance.busy} onClick={()=>void balance.reload()}>重试读取数值</button>}
      <button className="secondary" onClick={onExit}>回众生牌录</button>
    </div>
  </section>;
}
