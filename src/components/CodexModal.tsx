import React, { useMemo, useState } from 'react';
import { CARDS, CATEGORY_META, getCardDef, getHeroDef, HEROES } from '../game/cards';
import type { CardDef, HeroDef } from '../game/types';
import {
  CARD_BACK_DESIGNS,
  CardInspectModal,
  getCardBackForItem,
  SgsCardFace,
} from './SgsWidgets';
import { ArrowLeft, BookOpen, RotateCw } from 'lucide-react';

type FilterTab =
  | 'all'
  | 'cardback'
  | 'hero'
  | 'basic'
  | 'attack'
  | 'defense'
  | 'heal'
  | 'trick'
  | 'equip'
  | 'legend';

const TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'cardback', label: '精致卡背 (9)' },
  { id: 'hero', label: '名将角色' },
  { id: 'basic', label: '基础' },
  { id: 'attack', label: '攻击' },
  { id: 'defense', label: '防御' },
  { id: 'heal', label: '回复' },
  { id: 'trick', label: '锦囊' },
  { id: 'equip', label: '装备' },
  { id: 'legend', label: '传说' },
];

export const CodexModal: React.FC<{
  onClose: () => void;
  closeLabel?: string;
}> = ({ onClose, closeLabel = '返回' }) => {
  const [tab, setTab] = useState<FilterTab>('all');
  const [showBackAll, setShowBackAll] = useState(false);
  const [flippedBacks, setFlippedBacks] = useState<Record<string, boolean>>({});
  const [inspect, setInspect] = useState<
    { type: 'card'; def: CardDef } | { type: 'hero'; hero: HeroDef } | null
  >(null);

  const toggleBackCard = (id: string) => {
    setFlippedBacks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const sections = useMemo(() => {
    const groups: {
      title: string;
      backTitle: string;
      count: number;
      items: ({ type: 'hero'; hero: HeroDef } | { type: 'card'; def: CardDef })[];
    }[] = [];

    if (tab === 'all' || tab === 'hero') {
      groups.push({
        title: '品牌名将',
        backTitle: '专属卡背 · 青玉盘龙',
        count: HEROES.length,
        items: HEROES.map((hero) => ({ type: 'hero' as const, hero })),
      });
    }

    const addCards = (title: string, backTitle: string, predicate: (c: CardDef) => boolean) => {
      const matched = CARDS.filter(predicate);
      if (matched.length) {
        groups.push({
          title,
          backTitle,
          count: matched.length,
          items: matched.map((def) => ({ type: 'card' as const, def })),
        });
      }
    };

    if (tab === 'all' || tab === 'basic')
      addCards('基础牌', '专属卡背 · 鎏金铜镜', (c) => Boolean(c.basic));
    if (tab === 'all' || tab === 'attack')
      addCards('攻击牌', '专属卡背 · 赤焰画戟', (c) => !c.basic && c.category === 'attack');
    if (tab === 'all' || tab === 'defense')
      addCards('防御牌', '专属卡背 · 玄武青盾', (c) => !c.basic && c.category === 'defense');
    if (tab === 'all' || tab === 'heal')
      addCards('回复牌', '专属卡背 · 翠玉仙桃', (c) => !c.basic && c.category === 'heal');
    if (tab === 'all' || tab === 'trick')
      addCards(
        '锦囊与反制',
        '专属卡背 · 玄蓝八卦（锦囊）/ 鎏金沙漏（响应与延时）',
        (c) => c.category === 'trick' || c.category === 'reaction' || c.category === 'delayed',
      );
    if (tab === 'all' || tab === 'equip')
      addCards('装备牌', '专属卡背 · 玄铁宝甲', (c) => c.category === 'equip');
    if (tab === 'all' || tab === 'legend')
      addCards('传说牌', '专属卡背 · 黑金帝龙', (c) => c.category === 'legend');

    return groups;
  }, [tab]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#120d09]/96 flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="典藏图鉴"
    >
      {/* Top Wood Header */}
      <div className="sgs-wood-bar px-6 py-3.5 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onClose}
            className="sgs-bronze-btn px-3.5 py-2 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{closeLabel}</span>
          </button>
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#e6be6c]" />
            <h2 className="font-calligraphy text-3xl text-[#ffeac0] tracking-wider whitespace-nowrap">
              典藏图鉴
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowBackAll((v) => !v)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              showBackAll
                ? 'bg-[#8f1f1a] border border-[#f0c563] text-[#fff2d4]'
                : 'sgs-bronze-btn'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5 text-[#f0c563]" />
            <span>{showBackAll ? '全览翻回正面' : '全览翻看分类卡背'}</span>
          </button>
          <div className="text-xs text-[#bfa577] hidden lg:block whitespace-nowrap">
            {HEROES.length} 位名将 · {CARDS.length} 种品牌牌 · 9 款分门别类专属卡背
          </div>
        </div>
      </div>

      {/* Segmented Category Bar */}
      <div className="px-6 py-3 bg-[#1a120c] border-b border-[#4e3a21] flex items-center gap-1.5 overflow-x-auto shrink-0">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#8f1f1a] text-[#fff1d0] border border-[#e6be6c]'
                  : 'text-[#cbb58d] hover:text-[#fff0d0] hover:bg-[#2a1e15] border border-transparent'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Gallery */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-7xl mx-auto space-y-8">
          {/* 9 Distinct Category Card Back Showcase */}
          {(tab === 'all' || tab === 'cardback') && (
            <section data-testid="codex-cardback-section">
              <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4 pb-2 border-b border-[#4c3820]">
                <div className="flex items-baseline gap-3">
                  <h3 className="font-calligraphy text-2xl text-[#f7dca2] tracking-wide">
                    九大典藏分类卡背
                  </h3>
                  <span className="text-xs text-[#ad9264]">
                    不同牌种独享专属浮雕漆艺卡背 · 点击任意卡背可 3D 翻看对应代表牌
                  </span>
                </div>
                {tab === 'all' && (
                  <button
                    type="button"
                    onClick={() => setTab('cardback')}
                    className="text-xs text-[#e8c374] hover:text-[#fff0c2] underline-offset-4 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    展开全部工艺详览
                  </button>
                )}
              </div>

              {tab === 'cardback' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {CARD_BACK_DESIGNS.map((cb) => {
                    const isFrontShown = Boolean(flippedBacks[cb.id]);
                    const sampleItem: { type: 'hero'; hero: HeroDef } | { type: 'card'; def: CardDef } =
                      cb.sampleHeroId
                        ? { type: 'hero', hero: getHeroDef(cb.sampleHeroId) }
                        : { type: 'card', def: getCardDef(cb.sampleDefId ?? 'b1') };

                    return (
                      <div
                        key={cb.id}
                        className="sgs-frame rounded-xl p-4 flex items-center gap-4"
                      >
                        <button
                          type="button"
                          onClick={() => toggleBackCard(cb.id)}
                          aria-label={`翻转预览 ${cb.title}`}
                          className="sgs-flip-scene w-28 sm:w-32 aspect-[5/7] shrink-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-[#ffd56b]"
                        >
                          <div className={`sgs-flip-inner ${isFrontShown ? '' : 'is-flipped'}`}>
                            <div className="sgs-flip-face rounded-lg overflow-hidden border-[1.5px] border-[#d6ae5a] bg-[#1a120c] shadow-lg">
                              <SgsCardFace item={sampleItem} compact />
                            </div>
                            <div
                              className="sgs-flip-face sgs-flip-back rounded-lg overflow-hidden border-2 bg-[#1a120c]"
                              style={{
                                borderColor: cb.borderColor,
                                boxShadow: `0 10px 26px rgba(0,0,0,0.85), 0 0 18px ${cb.glowColor}`,
                              }}
                            >
                              <img
                                src={cb.image}
                                alt={cb.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>
                        </button>

                        <div className="flex-1 min-w-0 space-y-2 text-left">
                          <div className="text-[11px] font-semibold" style={{ color: cb.borderColor }}>
                            {cb.categoryLabel}
                          </div>
                          <h4 className="font-calligraphy text-2xl text-[#ffefca] leading-tight">
                            {cb.title}
                          </h4>
                          <p className="text-xs text-[#e0cca8] leading-relaxed">
                            {cb.description}
                          </p>
                          <button
                            type="button"
                            onClick={() => toggleBackCard(cb.id)}
                            className="sgs-bronze-btn px-2.5 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3 text-[#f0c563]" />
                            <span>{isFrontShown ? '翻回专属卡背' : '翻看代表牌面'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-3">
                  {CARD_BACK_DESIGNS.map((cb) => {
                    const isFrontShown = Boolean(flippedBacks[cb.id]);
                    const sampleItem: { type: 'hero'; hero: HeroDef } | { type: 'card'; def: CardDef } =
                      cb.sampleHeroId
                        ? { type: 'hero', hero: getHeroDef(cb.sampleHeroId) }
                        : { type: 'card', def: getCardDef(cb.sampleDefId ?? 'b1') };

                    return (
                      <button
                        key={cb.id}
                        type="button"
                        onClick={() => toggleBackCard(cb.id)}
                        aria-label={`翻转 ${cb.title}`}
                        className="group text-center flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffd56b] rounded-lg"
                      >
                        <div className="sgs-flip-scene w-full aspect-[5/7] transition-transform duration-150 group-hover:-translate-y-1">
                          <div className={`sgs-flip-inner ${isFrontShown ? '' : 'is-flipped'}`}>
                            <div className="sgs-flip-face rounded-md overflow-hidden border border-[#d6ae5a] bg-[#1a120c]">
                              <SgsCardFace item={sampleItem} compact hideFooter />
                            </div>
                            <div
                              className="sgs-flip-face sgs-flip-back rounded-md overflow-hidden border-[1.5px] bg-[#1a120c]"
                              style={{
                                borderColor: cb.borderColor,
                                boxShadow: `0 6px 16px rgba(0,0,0,0.75), 0 0 12px ${cb.glowColor}`,
                              }}
                            >
                              <img
                                src={cb.image}
                                alt={cb.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>
                        </div>
                        <div className="text-[11px] font-semibold text-[#f3e1bd] truncate w-full group-hover:text-[#ffd97a]">
                          {cb.title.split(' · ')[0]}
                        </div>
                        <div className="text-[10px] text-[#ad9264] truncate w-full">
                          {cb.categoryLabel.split(' · ')[0]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {sections.map((section) => (
            <section key={section.title}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4 pb-2 border-b border-[#4c3820]">
                <div className="flex items-baseline gap-3">
                  <h3 className="font-calligraphy text-2xl text-[#f7dca2] tracking-wide">
                    {section.title}
                  </h3>
                  <span className="font-mono-num text-xs text-[#ad9264]">{section.count} 张</span>
                </div>
                <span className="text-xs text-[#bfa476]">{section.backTitle}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {section.items.map((item) => {
                  const key = item.type === 'hero' ? `h-${item.hero.id}` : `c-${item.def.id}`;
                  const name = item.type === 'hero' ? item.hero.name : item.def.name;
                  const sub =
                    item.type === 'hero'
                      ? item.hero.skillName
                      : CATEGORY_META[item.def.category].label;
                  const cardBack = getCardBackForItem(item);

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setInspect(item)}
                      className="group text-left flex flex-col gap-2 focus-visible:outline-2 focus-visible:outline-[#ffd56b] rounded-lg cursor-pointer"
                    >
                      <div className="sgs-flip-scene w-full aspect-[5/7] transition-transform duration-150 group-hover:-translate-y-1.5">
                        <div className={`sgs-flip-inner ${showBackAll ? 'is-flipped' : ''}`}>
                          <div className="sgs-flip-face rounded-lg overflow-hidden border-[1.5px] border-[#785e36] group-hover:border-[#f0c563] bg-[#21170f] shadow-[0_8px_20px_rgba(0,0,0,0.65)]">
                            <SgsCardFace item={item} compact />
                          </div>
                          <div
                            className="sgs-flip-face sgs-flip-back rounded-lg overflow-hidden border-[1.5px] bg-[#21170f] shadow-[0_8px_20px_rgba(0,0,0,0.75)]"
                            style={{ borderColor: cardBack.borderColor }}
                          >
                            <img
                              src={cardBack.image}
                              alt={`${name} ${cardBack.title}`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="px-0.5">
                        <div className="text-xs font-semibold text-[#f5e5c6] truncate group-hover:text-[#ffd97a]">
                          {name}
                        </div>
                        <div className="text-[11px] text-[#ad9368] truncate">
                          {showBackAll ? cardBack.title.split(' · ')[0] : sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      <CardInspectModal item={inspect} onClose={() => setInspect(null)} />
    </div>
  );
};
