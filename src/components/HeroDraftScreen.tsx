import React, { useState } from 'react';
import { getCardImageUrl, getHeroDef, HEROES } from '../game/cards';
import type { FactionId, HeroDef } from '../game/types';
import { ASSETS, CardInspectModal, FactionCrest, GouyuBar } from './SgsWidgets';
import { ArrowLeft, Eye, LayoutGrid, RefreshCw, Swords } from 'lucide-react';

const FACTION_FILTERS: { id: 'all' | FactionId; label: string }[] = [
  { id: 'all', label: '全部势力' },
  { id: 'tech', label: '科技' },
  { id: 'commerce', label: '电商' },
  { id: 'internet', label: '互联' },
  { id: 'drink', label: '茶饮' },
  { id: 'security', label: '安全' },
];

export const HeroDraftScreen: React.FC<{
  heroIds: string[];
  onSelectHero: (heroId: string) => void;
  onReroll: () => void;
  onBack: () => void;
}> = ({ heroIds, onSelectHero, onReroll, onBack }) => {
  const [inspectHero, setInspectHero] = useState<HeroDef | null>(null);
  const [showAllHeroes, setShowAllHeroes] = useState(false);
  const [factionFilter, setFactionFilter] = useState<'all' | FactionId>('all');

  const visibleIds = showAllHeroes
    ? HEROES.filter((h) => factionFilter === 'all' || h.faction === factionFilter).map((h) => h.id)
    : heroIds;

  return (
    <div className="relative min-h-screen w-full overflow-y-auto bg-[#120d09] flex flex-col">
      {/* Battle Mat Background */}
      <div
        className="fixed inset-0 bg-cover bg-center opacity-50 pointer-events-none"
        style={{ backgroundImage: `url(${ASSETS.battleTable})` }}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 bg-gradient-to-b from-black/75 via-black/45 to-black/85 pointer-events-none"
        aria-hidden="true"
      />

      {/* Top Wood Bar */}
      <header className="relative z-10 sgs-wood-bar px-6 py-3.5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="sgs-bronze-btn px-3.5 py-2 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>返回首页</span>
        </button>

        <div className="text-center">
          <h1 className="font-calligraphy text-3xl sm:text-4xl text-[#ffebc2] tracking-[0.2em]">
            点将台 · 择主坐镇
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAllHeroes((v) => !v)}
            className={`px-3.5 py-2 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              showAllHeroes
                ? 'bg-[#8f1f1a] border border-[#f0c563] text-[#fff2d4]'
                : 'sgs-bronze-btn'
            }`}
          >
            <LayoutGrid className="w-4 h-4 text-[#e0b865]" />
            <span>{showAllHeroes ? '返回随机三将' : `自选全部 ${HEROES.length} 将`}</span>
          </button>

          {!showAllHeroes && (
            <button
              type="button"
              onClick={onReroll}
              className="sgs-bronze-btn px-3.5 py-2 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#e0b865]" />
              <span>换一批武将</span>
            </button>
          )}
        </div>
      </header>

      {/* Main General Selection Stage */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-6 py-7 flex flex-col items-center justify-center">
        <p className="text-sm text-[#d9c196] mb-5 text-center">
          共 {HEROES.length} 位品牌名将各怀三国杀式制衡绝技：爆发、连营空城、反馈卖血、破防拆甲、控场续航互相克制。择主出战，其余两位由电脑执掌。
        </p>

        {showAllHeroes && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 mb-6 p-1 rounded-lg bg-[#1c140e]/90 border border-[#5a4326]">
            {FACTION_FILTERS.map((f) => {
              const count =
                f.id === 'all' ? HEROES.length : HEROES.filter((h) => h.faction === f.id).length;
              const active = factionFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFactionFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#8f1f1a] text-[#fff2d4] border border-[#f0c563]/70 shadow'
                      : 'text-[#cbb58d] hover:text-[#fff0d0] border border-transparent'
                  }`}
                >
                  {f.label} ({count})
                </button>
              );
            })}
          </div>
        )}

        <div
          className={`grid w-full items-stretch gap-5 ${
            showAllHeroes
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid-cols-1 md:grid-cols-3 max-w-6xl'
          }`}
        >
          {visibleIds.map((id) => {
            const hero = getHeroDef(id);
            return (
              <div
                key={hero.id}
                data-testid={`draft-hero-${hero.id}`}
                className="sgs-frame rounded-xl p-4 flex flex-col justify-between gap-3.5 transition-all duration-200 hover:-translate-y-1.5 hover:border-[#f0c259] hover:shadow-[0_0_32px_rgba(230,174,56,0.3)]"
              >
                {/* Header Row: Faction Crest + Name + Gouyu */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FactionCrest faction={hero.faction} />
                    <div className="min-w-0">
                      <div className="font-calligraphy text-2xl text-[#ffefca] leading-none truncate">
                        {hero.name}
                      </div>
                      <div className="text-xs text-[#d6a958] mt-1 truncate">{hero.skillName}</div>
                    </div>
                  </div>
                  <GouyuBar current={hero.hp} max={hero.hp} size="sm" />
                </div>

                {/* Portrait Artwork Frame */}
                <div className="relative w-full aspect-[4/4.2] rounded-lg overflow-hidden border-[1.5px] border-[#b08d52] bg-[#1a120c] shadow-inner">
                  <img
                    src={getCardImageUrl(hero.file)}
                    alt={`${hero.name} ${hero.skillName}`}
                    referrerPolicy="no-referrer"
                    style={
                      hero.customArt
                        ? { filter: 'sepia(0.22) saturate(0.85) contrast(0.95) brightness(1.02)' }
                        : undefined
                    }
                    className={
                      hero.customArt
                        ? 'w-full h-full object-cover object-top pointer-events-none'
                        : 'w-full h-full object-cover object-[54%_22%] scale-[1.45] pointer-events-none'
                    }
                  />
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      boxShadow: 'inset 0 0 28px rgba(18, 12, 8, 0.72)',
                    }}
                  />
                </div>

                {/* Skill Text Box */}
                <div className="p-3 rounded-lg bg-[#160f0a] border border-[#544024] flex-1">
                  <div className="text-xs font-bold text-[#f2c462] mb-1">
                    【{hero.skillName}】
                  </div>
                  <p className="text-xs text-[#f0e2c6] leading-relaxed">{hero.effect}</p>
                  <p className="text-[11px] italic text-[#b59c72] mt-1.5">「{hero.flavor}」</p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onSelectHero(hero.id)}
                    className="sgs-seal-btn flex-1 py-2 px-3 rounded-lg text-sm font-bold tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Swords className="w-4 h-4 text-[#ffdf8c]" />
                    <span>选{hero.name}出战</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectHero(hero)}
                    aria-label={`查看 ${hero.name} 完整武将牌`}
                    className="sgs-bronze-btn py-2 px-2.5 rounded-lg text-xs flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#dfb868]" />
                    <span>看牌</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      <CardInspectModal
        item={inspectHero ? { type: 'hero', hero: inspectHero } : null}
        onClose={() => setInspectHero(null)}
      />
    </div>
  );
};
