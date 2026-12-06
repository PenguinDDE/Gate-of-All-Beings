import type { ReactNode } from 'react';
import type { Element } from '@lxh/shared-types/models';
import './card-artwork.css';

const elementNames: Record<Element,string> = {jin:'金',mu:'木',shui:'水',huo:'火',tu:'土'};
const tagElements = {'金系':'jin','木系':'mu','水系':'shui','火系':'huo','土系':'tu'} as const;

export function cardElementFromTags(tags: string[] = []): Element | undefined {
  for (const tag of tags) if (Object.hasOwn(tagElements,tag)) return tagElements[tag as keyof typeof tagElements];
}

export function ElementBadge({element}: {element?: Element}) {
  return element && <span className="card-element-badge" data-element={element} aria-hidden="true">{elementNames[element]}</span>;
}

type CardFaceProps = {
  glyph: string;
  cost: number;
  element?: Element;
  kind: string;
  name: ReactNode;
  description: string;
  source: string;
  actionLabel?: string;
};

/** 同一张竖版卡上的背景、费用圆章、系别、说明和落款。各玩法只传现有数据。 */
export function CardFace({glyph, cost, element, kind, name, description, source, actionLabel}: CardFaceProps) {
  return <span className="card-face is-template">
    <span className="card-art-placeholder" aria-hidden="true"><span>{glyph}</span></span>
    <span className="card-face-top">
      <b className="card-cost" aria-hidden="true">{cost}</b>
      <span className="card-face-kind"><ElementBadge element={element}/>{kind}</span>
    </span>
    <span className="card-face-info">
      <strong>{name}</strong>
      <span className="card-face-description">{description}</span>
      <span className="card-face-source">{source}</span>
      {actionLabel && <span className="card-face-action">{actionLabel}</span>}
    </span>
  </span>;
}
