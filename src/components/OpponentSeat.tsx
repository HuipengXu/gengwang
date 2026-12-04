import React from 'react';
import {
  CATEGORY_META,
  getCardDef,
  getCardImageUrl,
  getHeroDef,
  shortEquipName,
} from '../game/cards';
import type { AttackPreview, CardDef, HeroDef, PlayerState } from '../game/types';
import { ActiveSeatEffect, SeatVfxOverlay } from './BattleFxLayer';
import { FactionCrest, GouyuBar, HeatGauge } from './SgsWidgets';
import { Crosshair, Shield, Clock, Sparkles } from 'lucide-react';

export const OpponentSeat: React.FC<{
  player: PlayerState;
  heatMax?: number;
  isActiveTurn: boolean;
  isTargetable: boolean;
  isTargetSelected: boolean;
  attackPreview?: AttackPreview | null;
  shaking: boolean;
  seatEffect?: ActiveSeatEffect | null;
  onSelectTarget?: () => void;
  onHoverTarget?: (hovering: boolean) => void;
  onInspectHero: (hero: HeroDef) => void;
  onInspectCard: (card: CardDef) => void;
}> = ({
  player,
  heatMax = 6,
  isActiveTurn,
  isTargetable,
  isTargetSelected,
  attackPreview,
  shaking,
  seatEffect,
  onSelectTarget,
  onHoverTarget,
  onInspectHero,
  onInspectCard,
}) => {
  const hero = getHeroDef(player.characterId);
  const secondaryHero = player.secondaryCharacterId
    ? getHeroDef(player.secondaryCharacterId)
    : null;

  const frameClass = !player.alive
    ? 'sgs-frame opacity-65 grayscale'
    : isTargetSelected || isTargetable
    ? 'sgs-frame sgs-frame-target cursor-pointer'
    : isActiveTurn
    ? 'sgs-frame sgs-frame-active'
    : 'sgs-frame';

  return (
    <div
      data-testid={`seat-${player.id}`}
      onMouseEnter={() => isTargetable && onHoverTarget?.(true)}
      onMouseLeave={() => isTargetable && onHoverTarget?.(false)}
      className={`relative rounded-xl p-3 w-full max-w-[430px] transition-all duration-150 ${frameClass} ${
        shaking ? 'animate-sgs-shake' : ''
      }`}
    >
      {/* Targetable Overlay Button for Accessible Click + Live Tactical Preview */}
      {isTargetable && player.alive && (
        <button
          type="button"
          onClick={onSelectTarget}
          aria-label={`指定对手 ${player.name}`}
          className="absolute inset-0 z-20 rounded-xl bg-red-600/14 hover:bg-red-500/24 flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span className="px-3.5 py-1.5 rounded-md bg-[#991b1b]/95 border border-[#fca5a5] text-[#fff2d6] text-xs font-bold tracking-wider flex items-center gap-1.5 shadow-lg">
            <Crosshair className="w-3.5 h-3.5" />
            <span>锁定 {player.name}</span>
            {attackPreview && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-black/45 text-[#ffd45c] font-mono-num">
                预计 {attackPreview.expectedDamage} 伤
              </span>
            )}
          </span>
          {attackPreview && attackPreview.notes.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1 px-2">
              {attackPreview.notes.map((note) => (
                <span
                  key={note}
                  className="px-1.5 py-0.5 rounded bg-[#1c100a]/92 border border-[#f0c563]/80 text-[10px] font-bold text-[#ffebc2] shadow"
                >
                  {note}
                </span>
              ))}
            </div>
          )}
        </button>
      )}

      {/* Per-Seat Slash / Shield / Heal VFX */}
      <SeatVfxOverlay effect={seatEffect} />

      {/* KO Crimson Wax Stamp when eliminated */}
      {!player.alive && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <div className="px-4 py-1.5 rounded border-2 border-[#ef4444] bg-[#450a0a]/90 font-calligraphy text-3xl text-[#fca5a5] tracking-[0.25em] -rotate-12 shadow-xl">
            退场
          </div>
        </div>
      )}

      <div className="flex gap-3 items-stretch">
        {/* Left: Authentic SGS Portrait Frame (Dual split if duo mode) */}
        <div className="relative w-[86px] h-[116px] shrink-0">
          <button
            type="button"
            onClick={() => onInspectHero(hero)}
            aria-label={`查看敌将 ${hero.name} 技能`}
            className="relative w-full h-full rounded-lg overflow-hidden border-[1.5px] border-[#b08d52] bg-[#1a120c] cursor-pointer group"
          >
            <img
              src={getCardImageUrl(hero.file)}
              alt={hero.name}
              referrerPolicy="no-referrer"
              className={
                hero.customArt
                  ? 'w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.06]'
                  : 'w-full h-full object-cover object-[56%_22%] scale-[1.58] transition-transform duration-200 group-hover:scale-[1.68]'
              }
            />
            <div className="absolute top-1 left-1">
              <FactionCrest faction={hero.faction} size="sm" />
            </div>
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-1.5 pt-4 pb-1 text-left">
              <div className="font-calligraphy text-lg text-[#ffefca] leading-none truncate">
                {hero.name}
              </div>
            </div>
          </button>

          {/* Secondary General Inset Medallion in Duo Mode */}
          {secondaryHero && (
            <button
              type="button"
              onClick={() => onInspectHero(secondaryHero)}
              aria-label={`查看副将 ${secondaryHero.name} 技能`}
              title={`副将 ${secondaryHero.name}【${secondaryHero.skillName}】：${secondaryHero.effect}`}
              className="absolute -right-1.5 -top-1.5 w-9 h-9 rounded-md overflow-hidden border-[1.5px] border-[#ffd45c] bg-[#1a120c] shadow-lg cursor-pointer hover:scale-110 transition-transform z-10"
            >
              <img
                src={getCardImageUrl(secondaryHero.file)}
                alt={secondaryHero.name}
                referrerPolicy="no-referrer"
                className={
                  secondaryHero.customArt
                    ? 'w-full h-full object-cover object-top'
                    : 'w-full h-full object-cover object-[56%_22%] scale-[1.5]'
                }
              />
            </button>
          )}
        </div>

        {/* Right: Stats, Gouyu HP, Heat, Equip/Delayed, Open Hand Preview */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
          {/* Top line: Skill(s) & Active Turn Status */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0 truncate">
              <button
                type="button"
                onClick={() => onInspectHero(hero)}
                className="text-xs font-semibold text-[#e6be6c] hover:text-[#ffebc2] truncate cursor-pointer"
              >
                【{hero.skillName}】
              </button>
              {secondaryHero && (
                <button
                  type="button"
                  onClick={() => onInspectHero(secondaryHero)}
                  className="text-[11px] font-semibold text-[#f7c873] hover:text-[#fff2d4] truncate cursor-pointer"
                >
                  【{secondaryHero.skillName}】
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {player.duoSynergy && (
                <span
                  title="珠联璧合（同势力双将）"
                  className="text-[10px] text-[#ffd45c] font-bold flex items-center gap-0.5"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  合璧
                </span>
              )}
              {player.emo > 0 && (
                <span className="text-[10px] text-[#93c5fd] font-semibold">网抑云</span>
              )}
              {isActiveTurn && player.alive && (
                <span className="text-[11px] font-bold text-[#ffd966] tracking-wide whitespace-nowrap">
                  回合中
                </span>
              )}
            </div>
          </div>

          {/* Gouyu HP & Heat Gauge */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <GouyuBar current={player.koubei} max={player.maxKoubei} size="sm" />
            <HeatGauge heat={player.heat} max={heatMax} compact />
          </div>

          {/* Equipment & Delayed Trick Strip */}
          {(player.equips.length > 0 || player.delayed.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              {player.equips.map((eq) => (
                <button
                  key={eq.uid}
                  type="button"
                  onClick={() => onInspectCard(getCardDef(eq.defId))}
                  className="px-1.5 py-0.5 rounded bg-[#272017] border border-[#8e7448] text-[#e8d5ad] flex items-center gap-1 hover:border-[#f0c563] cursor-pointer"
                >
                  <Shield className="w-2.5 h-2.5 text-[#9bc4b6]" />
                  <span>{shortEquipName(eq.defId)}</span>
                </button>
              ))}
              {player.delayed.map((dl) => (
                <button
                  key={dl.card.uid}
                  type="button"
                  onClick={() => onInspectCard(getCardDef(dl.card.defId))}
                  className="px-1.5 py-0.5 rounded bg-[#361c14] border border-[#c96f40] text-[#ffd6ba] flex items-center gap-1 hover:border-[#ffaa7a] cursor-pointer"
                >
                  <Clock className="w-2.5 h-2.5 text-[#f59e0b]" />
                  <span>{shortEquipName(dl.card.defId)}</span>
                </button>
              ))}
            </div>
          )}

          {/* Open-Hand Mini Bar (明牌混战) */}
          <div className="flex items-center gap-1.5 pt-1 border-t border-[#42311c]">
            <span className="font-mono-num text-[10px] text-[#bda374] whitespace-nowrap shrink-0">
              明牌 {player.hand.length}
            </span>
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {player.hand.length === 0 ? (
                <span className="text-[10px] text-[#7a6749]">空城</span>
              ) : (
                player.hand.map((card) => {
                  const def = getCardDef(card.defId);
                  const cat = CATEGORY_META[def.category];
                  return (
                    <button
                      key={card.uid}
                      type="button"
                      onClick={() => onInspectCard(def)}
                      title={`${def.name}：${def.effect}`}
                      className="px-1.5 py-0.5 rounded bg-[#19120c] border border-[#5e492b] hover:border-[#e6be6c] text-[10px] text-[#ecdab7] whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <span
                        className="font-bold"
                        style={{ color: cat.color }}
                      >
                        {cat.short}
                      </span>
                      <span className="max-w-[54px] truncate">
                        {def.name.includes('·') ? def.name.split('·')[1] : def.name}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
