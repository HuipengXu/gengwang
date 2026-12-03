import React from 'react';
import { getCardDef, getCardImageUrl, getHeroDef } from '../game/cards';
import type { FxEvent } from '../game/types';
import { SgsCardFace } from './SgsWidgets';

export interface ActiveSeatEffect {
  id: number;
  kind: 'damage' | 'block' | 'heal' | 'out';
  text: string;
  amount?: number;
}

export interface ActiveSkillBanner {
  id: number;
  title: string;
  quote?: string;
  characterId?: string;
  isCombo?: boolean;
}

export interface ActiveLegendFlash {
  id: number;
  defId: string;
  actorName: string;
}

export interface TrajectoryLine {
  id: number;
  from: 'p0' | 'p1' | 'p2';
  to: 'p0' | 'p1' | 'p2';
  color: 'crimson' | 'gold' | 'azure';
}

const SEAT_ANCHORS: Record<'p0' | 'p1' | 'p2', { x: number; y: number }> = {
  p0: { x: 50, y: 80 },
  p1: { x: 25, y: 21 },
  p2: { x: 75, y: 21 },
};

/** Classic Three Kingdoms Kill animated targeting trajectory arrow between seats */
export const TargetingArcLayer: React.FC<{
  lines: TrajectoryLine[];
  hoverLine?: TrajectoryLine | null;
}> = ({ lines, hoverLine }) => {
  const all = hoverLine ? [...lines, hoverLine] : lines;
  if (!all.length) return null;

  return (
    <svg
      className="fixed inset-0 w-full h-full pointer-events-none z-30"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <defs>
        <marker id="sgs-arrow-crimson" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 L1.5,3 Z" fill="#ff4d42" />
        </marker>
        <marker id="sgs-arrow-gold" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 L1.5,3 Z" fill="#ffd25a" />
        </marker>
        <marker id="sgs-arrow-azure" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 L1.5,3 Z" fill="#63b3ed" />
        </marker>
      </defs>
      {all.map((line) => {
        const a = SEAT_ANCHORS[line.from];
        const b = SEAT_ANCHORS[line.to];
        if (!a || !b || line.from === line.to) return null;
        const midX = (a.x + b.x) / 2 + (a.y === b.y ? 0 : a.x < b.x ? -4 : 4);
        const midY = (a.y + b.y) / 2 - (a.y === b.y ? 8 : 5);
        const stroke =
          line.color === 'crimson' ? '#ff4d42' : line.color === 'azure' ? '#63b3ed' : '#ffd25a';
        const marker =
          line.color === 'crimson'
            ? 'url(#sgs-arrow-crimson)'
            : line.color === 'azure'
            ? 'url(#sgs-arrow-azure)'
            : 'url(#sgs-arrow-gold)';

        return (
          <g key={line.id}>
            {/* Soft outer glow */}
            <path
              d={`M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}`}
              fill="none"
              stroke={stroke}
              strokeOpacity="0.28"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            {/* Crisp animated sword trajectory */}
            <path
              d={`M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}`}
              fill="none"
              stroke={stroke}
              strokeWidth="0.48"
              strokeLinecap="round"
              markerEnd={marker}
              className="animate-sgs-dash"
            />
          </g>
        );
      })}
    </svg>
  );
};

/** Per-seat Slash / Shield / Heal / Damage Floating Stamp Overlay */
export const SeatVfxOverlay: React.FC<{ effect?: ActiveSeatEffect | null }> = ({ effect }) => {
  if (!effect) return null;

  return (
    <div
      key={effect.id}
      className="absolute inset-0 pointer-events-none z-30 flex items-center justify-center overflow-visible"
    >
      {effect.kind === 'damage' && (
        <>
          {/* Crimson ink blade slash */}
          <div className="animate-sgs-slash absolute w-[135%] h-3 bg-gradient-to-r from-transparent via-[#ff3b30] to-transparent shadow-[0_0_24px_#ff3b30]" />
          <div className="animate-sgs-float-num relative font-calligraphy text-5xl text-[#ff4d42] drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]">
            -{effect.amount ?? 1}
          </div>
        </>
      )}

      {effect.kind === 'block' && (
        <>
          <div className="animate-sgs-shield absolute w-28 h-28 rounded-full border-4 border-[#63b3ed] bg-[#3b82f6]/15 shadow-[0_0_24px_#60a5fa]" />
          <div className="animate-sgs-stamp relative font-calligraphy text-4xl text-[#d6ecff] drop-shadow-[0_3px_10px_rgba(14,40,66,0.95)]">
            {effect.text || '闪'}
          </div>
        </>
      )}

      {effect.kind === 'heal' && (
        <>
          <div className="animate-sgs-shield absolute w-24 h-24 rounded-full border-4 border-[#4ade80] bg-[#22c55e]/15 shadow-[0_0_24px_#4ade80]" />
          <div className="animate-sgs-float-num relative font-calligraphy text-4xl text-[#86efac] drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]">
            +{effect.amount ?? 1}
          </div>
        </>
      )}
    </div>
  );
};

/** Iconic Three Kingdoms Kill Horizontal Skill Cut-In Banner */
export const SkillCutInBanner: React.FC<{ banner: ActiveSkillBanner | null }> = ({ banner }) => {
  if (!banner) return null;
  const hero = banner.characterId ? getHeroDef(banner.characterId) : null;

  return (
    <div
      key={banner.id}
      className="fixed inset-x-0 top-[36%] z-40 pointer-events-none flex items-center justify-center"
    >
      <div
        className="animate-sgs-banner relative w-full max-w-3xl px-8 py-4 flex items-center gap-6 overflow-hidden"
        style={{
          background: banner.isCombo
            ? 'linear-gradient(90deg, transparent 0%, rgba(120, 48, 12, 0.94) 14%, rgba(176, 98, 22, 0.96) 50%, rgba(120, 48, 12, 0.94) 86%, transparent 100%)'
            : 'linear-gradient(90deg, transparent 0%, rgba(30, 18, 12, 0.94) 14%, rgba(110, 22, 18, 0.95) 50%, rgba(30, 18, 12, 0.94) 86%, transparent 100%)',
          borderTop: '2px solid #f0c259',
          borderBottom: '2px solid #f0c259',
          boxShadow: '0 14px 44px rgba(0, 0, 0, 0.85)',
        }}
      >
        {hero && (
          <div className="w-16 h-20 rounded-md overflow-hidden border-2 border-[#f0c259] shrink-0 shadow-lg ml-10">
            <img
              src={getCardImageUrl(hero.file)}
              alt={hero.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="text-xs text-[#ffd77a] tracking-[0.25em] mb-0.5">
            {banner.isCombo ? '连携触发' : `${hero?.name ?? ''} · 武将技发动`}
          </div>
          <div className="font-calligraphy text-4xl sm:text-5xl text-[#fff5dc] drop-shadow-[0_3px_8px_rgba(0,0,0,0.9)] tracking-wider">
            {banner.title}
          </div>
          {banner.quote && (
            <div className="text-sm text-[#f7ddb0] italic mt-1 truncate">「{banner.quote}」</div>
          )}
        </div>
      </div>
    </div>
  );
};

/** Full-Screen Legendary Imperial Decree Animation */
export const LegendFlashOverlay: React.FC<{ flash: ActiveLegendFlash | null }> = ({ flash }) => {
  if (!flash) return null;
  const def = getCardDef(flash.defId);

  return (
    <div
      key={flash.id}
      className="fixed inset-0 z-45 pointer-events-none flex items-center justify-center bg-black/55"
    >
      <div className="animate-sgs-banner flex flex-col sm:flex-row items-center gap-6 px-10 py-6 rounded-xl border-2 border-[#ffd45c] bg-gradient-to-r from-[#281509]/95 via-[#5c1a12]/95 to-[#281509]/95 shadow-[0_0_65px_rgba(245,193,74,0.6)]">
        <div className="w-36 aspect-[5/7] rounded-lg overflow-hidden border-2 border-[#ffe79c] shadow-[0_0_28px_rgba(255,212,92,0.75)]">
          <SgsCardFace item={{ type: 'card', def }} />
        </div>
        <div className="text-center sm:text-left max-w-sm">
          <div className="text-xs tracking-[0.3em] text-[#ffd773] mb-1">
            {flash.actorName} · 传说降临
          </div>
          <div className="font-calligraphy text-4xl text-[#fff7df] drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] mb-2">
            {def.name}
          </div>
          <p className="text-sm text-[#f6e2bc] leading-relaxed mb-2">{def.effect}</p>
          <p className="text-xs italic text-[#ffd275]">「{def.flavor}」</p>
        </div>
      </div>
    </div>
  );
};

export function fxToTrajectoryColor(fx: FxEvent): TrajectoryLine['color'] {
  if (fx.type === 'damage') return 'crimson';
  if (fx.type === 'block') return 'azure';
  if (fx.defId) {
    try {
      const cat = getCardDef(fx.defId).category;
      if (cat === 'attack') return 'crimson';
      if (cat === 'defense' || cat === 'reaction') return 'azure';
    } catch {
      return 'gold';
    }
  }
  return 'gold';
}
