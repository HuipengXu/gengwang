import React, { useState } from 'react';
import { getCardDef } from '../game/cards';
import type { CardDef, Difficulty, Pace } from '../game/types';
import { ASSETS, CardInspectModal, SgsCardFace } from './SgsWidgets';
import { BookOpen, Swords } from 'lucide-react';

const SHOWCASE_IDS = ['44', '54', '50', '63'];

export const TitleScreen: React.FC<{
  difficulty: Difficulty;
  pace: Pace;
  onChangeDifficulty: (d: Difficulty) => void;
  onChangePace: (p: Pace) => void;
  onStart: () => void;
  onOpenCodex: () => void;
}> = ({ difficulty, pace, onChangeDifficulty, onChangePace, onStart, onOpenCodex }) => {
  const [inspectCard, setInspectCard] = useState<CardDef | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#120d09] flex flex-col justify-between select-none">
      {/* Full-bleed Three Kingdoms War Council Hall Key Art */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url(${ASSETS.titleBackdrop})` }}
        aria-hidden="true"
      />
      {/* Measured atmospheric vignette keeping left negative space deep & legible */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(14,10,7,0.95) 0%, rgba(16,11,8,0.82) 44%, rgba(16,11,8,0.34) 76%, rgba(12,8,6,0.68) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(12,8,6,0.5) 0%, transparent 25%, transparent 72%, rgba(12,8,6,0.92) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Main Content Split: Left Negative-Space Lockup & Controls / Right Interactive Card Fan */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-6 sm:px-10 lg:px-14 py-10 flex flex-col lg:flex-row items-center justify-between gap-10">
        {/* Left Region: Bespoke SVG Seal + Calligraphy Lockup + Actions */}
        <div className="w-full lg:w-[48%] flex flex-col items-start">
          {/* Custom Inline SVG Imperial Seal + Calligraphy Title Lockup */}
          <div className="flex items-center gap-4 mb-4">
            <svg
              width="66"
              height="66"
              viewBox="0 0 68 68"
              className="shrink-0 drop-shadow-[0_6px_18px_rgba(184,41,36,0.6)]"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="sealGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#c42b23" />
                  <stop offset="100%" stopColor="#7a1510" />
                </linearGradient>
              </defs>
              <rect
                x="4"
                y="4"
                width="60"
                height="60"
                rx="8"
                fill="url(#sealGrad)"
                stroke="#f0c869"
                strokeWidth="2.4"
              />
              <rect
                x="9"
                y="9"
                width="50"
                height="50"
                rx="4"
                fill="none"
                stroke="#f5d58e"
                strokeWidth="1"
                strokeOpacity="0.65"
              />
              <text
                x="34"
                y="46"
                textAnchor="middle"
                fill="#fff4d6"
                fontSize="36"
                fontFamily="'Ma Shan Zheng', serif"
              >
                梗
              </text>
            </svg>

            <div>
              <h1 className="font-calligraphy text-5xl sm:text-6xl lg:text-[68px] leading-none text-[#ffefca] tracking-wider drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)]">
                梗王争霸
              </h1>
              <p className="text-sm sm:text-base text-[#d9c196] mt-2 tracking-wide">
                品牌梗不只是用来笑，还能用来赢。
              </p>
            </div>
          </div>

          {/* Ornamental Gold Hairline Divider */}
          <div className="w-72 h-px bg-gradient-to-r from-[#d4aa57] via-[#91703a] to-transparent my-4" />

          {/* Primary & Secondary CTAs */}
          <div className="flex flex-wrap items-center gap-3.5 mt-2 mb-6">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="sgs-seal-btn px-8 py-3.5 rounded-lg text-lg font-bold tracking-[0.18em] flex items-center gap-2.5 whitespace-nowrap cursor-pointer"
            >
              <Swords className="w-5 h-5 text-[#ffdf8c]" />
              <span>开始游戏</span>
            </button>

            <button
              type="button"
              onClick={onOpenCodex}
              className="sgs-bronze-btn px-6 py-3.5 rounded-lg text-base font-semibold tracking-wider flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-[#e0b865]" />
              <span>典藏图鉴</span>
            </button>
          </div>

          {/* Compact World-Matched Segmented Match Settings */}
          <div
            className="flex flex-wrap items-center gap-4 text-xs"
            role="group"
            aria-label="对局设置"
          >
            <div className="flex items-center p-1 rounded-lg bg-[#1c140e]/90 border border-[#6e542e]">
              <button
                type="button"
                onClick={() => onChangeDifficulty('rookie')}
                className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  difficulty === 'rookie'
                    ? 'bg-[#8f1f1a] text-[#fff2d4] shadow'
                    : 'text-[#bfa578] hover:text-[#f5e3be]'
                }`}
              >
                新手教学
              </button>
              <button
                type="button"
                onClick={() => onChangeDifficulty('normal')}
                className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  difficulty === 'normal'
                    ? 'bg-[#8f1f1a] text-[#fff2d4] shadow'
                    : 'text-[#bfa578] hover:text-[#f5e3be]'
                }`}
              >
                正常对局
              </button>
            </div>

            <div className="flex items-center p-1 rounded-lg bg-[#1c140e]/90 border border-[#6e542e]">
              <button
                type="button"
                onClick={() => onChangePace('slow')}
                className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  pace === 'slow'
                    ? 'bg-[#4f3922] text-[#ffebc2] border border-[#c89e52]'
                    : 'text-[#bfa578] hover:text-[#f5e3be] border border-transparent'
                }`}
              >
                从容慢思
              </button>
              <button
                type="button"
                onClick={() => onChangePace('fast')}
                className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  pace === 'fast'
                    ? 'bg-[#4f3922] text-[#ffebc2] border border-[#c89e52]'
                    : 'text-[#bfa578] hover:text-[#f5e3be] border border-transparent'
                }`}
              >
                疾风快战
              </button>
            </div>
          </div>
        </div>

        {/* Right Region: Interactive Three Kingdoms Signature Card Fan */}
        <div className="w-full lg:w-[50%] flex flex-col items-center lg:items-end">
          <div className="relative flex items-center justify-center py-6 px-2">
            {SHOWCASE_IDS.map((id, idx) => {
              const def = getCardDef(id);
              const isHovered = hoveredIdx === idx;
              const baseAngle = (idx - 1.5) * 7.5;
              const baseY = Math.abs(idx - 1.5) * 10;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInspectCard(def)}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  aria-label={`预览卡牌 ${def.name}`}
                  style={{
                    transform: isHovered
                      ? `translateY(-22px) rotate(0deg) scale(1.12)`
                      : `translateY(${baseY}px) rotate(${baseAngle}deg)`,
                    zIndex: isHovered ? 30 : 10 + idx,
                  }}
                  className={`relative w-[124px] sm:w-[152px] aspect-[5/7] -mx-4 sm:-mx-5 rounded-xl overflow-hidden border-2 transition-all duration-200 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffd56b] ${
                    id === '44' || id === '63'
                      ? 'border-[#ffd45c] shadow-[0_14px_38px_rgba(0,0,0,0.85),0_0_24px_rgba(245,193,74,0.45)]'
                      : 'border-[#b99352] shadow-[0_14px_34px_rgba(0,0,0,0.82)]'
                  }`}
                >
                  <SgsCardFace item={{ type: 'card', def }} compact />
                </button>
              );
            })}
          </div>
          <div className="text-xs text-[#d6bc8e]/90 tracking-wide mt-2">
            点击任意名牌可放大赏析 · 传说牌需攒满 6 点热度兑换
          </div>
        </div>
      </main>

      {/* Bottom Safe-Margin Rule & Key Hint Strip */}
      <footer className="relative z-10 px-6 py-4 text-center text-xs text-[#cbb48c]/90 tracking-wide">
        三人明牌混战 · 初始口碑 4 · 起手 4 牌 · 每回合摸 2 · 热度满 6 换传说 · 按 Enter / Space 快捷开局
      </footer>

      <CardInspectModal
        item={inspectCard ? { type: 'card', def: inspectCard } : null}
        onClose={() => setInspectCard(null)}
      />
    </div>
  );
};
