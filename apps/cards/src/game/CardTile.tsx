import { useState } from 'react';
import { ABILITY_SYSTEMS, ELEMENTS } from '@lxh/shared-types/world';
import { HEROES } from './core/content';
import { effectText } from './core/cardText';
import { costOf, effectOf, runCard, upgradeOf } from './core/engine';
import type { CardInstance, RunState } from './core/types';
import { portrait } from './assets';
import { CardFace } from './CardArtwork';
import { trialCardRole } from './core/sixSchool';

/** 入世历练原有的灵卡与头像组件；众生牌录和出行共用同一套。 */
export function Portrait({name,className=''}:{name:string;className?:string}) {const [failed,setFailed]=useState(false);return failed?<span className={`portrait-fallback ${className}`}>{name.slice(-1)}</span>:<img className={className} src={portrait(name)} alt={name} onError={()=>setFailed(true)}/>;}
export function CardTile({card, run, onClick, disabled = false, label, small = false}: {
  card: CardInstance; run?: RunState; onClick?: () => void; disabled?: boolean; label?: string; small?: boolean;
}) {
  const c = runCard(card.card,run);
  const upgrade = upgradeOf(card,run);
  const name = upgrade?.name ?? c.name;
  const description = card.upgraded ? (upgrade?.text ?? (c.upgrade ? c.text : effectText(effectOf(card,run),run?.sixSchool ? c.school : undefined))) : c.text;
  const cost = costOf(card,run);
  const role = c.id.startsWith('six-') ? trialCardRole(effectOf(card,run),c.type) : c.type;
  const kind = [role, c.school && ABILITY_SYSTEMS[c.school], c.element && ELEMENTS[c.element]].filter(Boolean).join(' · ');
  const source = c.exhaust ? '消耗 · 本场仅用一次' : c.source || (c.owner === 'all' ? '通用灵术' : HEROES[c.owner].name);
  return <button type="button" className={`spirit-card ${small ? 'small' : ''} card-${c.owner}`}
    data-card-type={role} data-element={c.element} data-school={c.school} onClick={onClick} disabled={disabled}
    aria-label={`${name}${card.upgraded && !upgrade ? '，已精进' : ''}，${kind}，费用 ${cost}，${description}${label ? `，${label}` : ''}`}>
    <CardFace glyph={c.glyph} cost={cost} element={c.element} kind={kind} name={<>{name}{card.upgraded && !upgrade && <sup>＋</sup>}</>}
      description={description} source={source} actionLabel={label} />
  </button>;
}
