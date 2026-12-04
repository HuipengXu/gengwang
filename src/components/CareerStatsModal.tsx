import React from 'react';
import { getHeroDef } from '../game/cards';
import { ACHIEVEMENTS, type CareerStats } from '../game/stats';
import { Award, Flame, Trophy, X } from 'lucide-react';

export const CareerStatsModal: React.FC<{
  stats: CareerStats;
  onClose: () => void;
}> = ({ stats, onClose }) => {
  const winRate =
    stats.matches > 0 ? Math.round((stats.wins / stats.matches) * 100) : 0;

  const topHeroEntry = Object.entries(stats.heroWins).sort((a, b) => b[1] - a[1])[0];
  const topHero = topHeroEntry ? getHeroDef(topHeroEntry[0]) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="战绩殿堂与梗王勋章"
      onClick={onClose}
    >
      <div
        className="sgs-frame rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden animate-sgs-card-slam"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="sgs-wood-bar px-5 py-3.5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#f0c563]" />
            <h2 className="font-calligraphy text-3xl text-[#ffebc2] tracking-[0.18em]">
              战绩殿堂 · 梗王勋章
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭战绩殿堂"
            className="sgs-bronze-btn px-3 py-1.5 rounded-md text-xs flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>返回</span>
          </button>
        </header>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Summary Stats Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[#160f0a] border border-[#5e4727] text-center">
              <div className="font-mono-num text-2xl font-bold text-[#ffd670]">
                {stats.wins} / {stats.matches}
              </div>
              <div className="text-[11px] text-[#b89f72] mt-0.5">胜场 / 总对局</div>
            </div>
            <div className="p-3 rounded-lg bg-[#160f0a] border border-[#5e4727] text-center">
              <div className="font-mono-num text-2xl font-bold text-[#86efac]">
                {winRate}%
              </div>
              <div className="text-[11px] text-[#b89f72] mt-0.5">生涯胜率</div>
            </div>
            <div className="p-3 rounded-lg bg-[#160f0a] border border-[#5e4727] text-center">
              <div className="font-mono-num text-2xl font-bold text-[#fb923c] flex items-center justify-center gap-1">
                <Flame className="w-4 h-4" />
                <span>{stats.bestStreak}</span>
              </div>
              <div className="text-[11px] text-[#b89f72] mt-0.5">
                最高连胜（当前 {stats.streak}）
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#160f0a] border border-[#5e4727] text-center">
              <div className="font-calligraphy text-2xl text-[#ffefca] leading-8 truncate">
                {topHero ? topHero.name : '虚位以待'}
              </div>
              <div className="text-[11px] text-[#b89f72] mt-0.5">
                {topHeroEntry ? `本命神将 · ${topHeroEntry[1]} 胜` : '尚无本命记录'}
              </div>
            </div>
          </div>

          {/* Mode Breakdown */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-[#1a120c] border border-[#4d3920] text-xs text-[#d6be92]">
            <span>各模式胜绩：</span>
            <div className="flex flex-wrap items-center gap-4 font-mono-num">
              <span>标准混战 {stats.modeWins.standard} 胜</span>
              <span>双将国战 {stats.modeWins.duo} 胜</span>
              <span>热搜风暴 {stats.modeWins.blitz} 胜</span>
              <span className="text-[#f5c864]">高手博弈 {stats.difficultyWins.master} 胜</span>
            </div>
          </div>

          {/* Achievements Grid */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#ffebc2]">
                <Award className="w-4 h-4 text-[#f0c563]" />
                <span>梗王勋章录</span>
              </div>
              <span className="font-mono-num text-xs text-[#c9ae7e]">
                已解锁 {stats.unlockedIds.length} / {ACHIEVEMENTS.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = stats.unlockedIds.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`p-3 rounded-lg border flex items-center gap-3 transition-colors ${
                      unlocked
                        ? 'bg-[#22170e] border-[#d6ab56] shadow-[0_0_16px_rgba(214,171,86,0.16)]'
                        : 'bg-[#150f0a]/80 border-[#42321e] opacity-70'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-md border-[1.5px] flex items-center justify-center font-calligraphy text-lg shrink-0 ${
                        unlocked
                          ? 'bg-[#8f1f1a] border-[#ffd45c] text-[#fff2d4] shadow'
                          : 'bg-[#1f1711] border-[#594429] text-[#7c6848]'
                      }`}
                    >
                      {ach.seal}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-bold truncate ${
                            unlocked ? 'text-[#ffefca]' : 'text-[#a38c67]'
                          }`}
                        >
                          {ach.title}
                        </span>
                        <span
                          className={`text-[10px] font-semibold whitespace-nowrap ${
                            unlocked ? 'text-[#ffd45c]' : 'text-[#735f42]'
                          }`}
                        >
                          {unlocked ? '已加冕' : '未解锁'}
                        </span>
                      </div>
                      <p className="text-xs text-[#bda374] mt-0.5 leading-snug">
                        {ach.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
