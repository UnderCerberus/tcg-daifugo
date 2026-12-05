import { DECK, type Card, type Rank } from '../game/cards'

export type Character = {
  name: string
  title: string
  artUrl?: string
  rarity: 'N' | 'R' | 'SR' | 'SSR' | 'UR'
}

const ranks: Record<Rank, Character> = {
  '3': { name: 'リオ', title: '森の射手', rarity: 'N', artUrl: 'cards/rank-3.webp' },
  '4': { name: 'ノア', title: '鋼の鍛冶師', rarity: 'N', artUrl: 'cards/rank-4.webp' },
  '5': { name: 'ミラ', title: '砂の双刃', rarity: 'N', artUrl: 'cards/rank-5.webp' },
  '6': { name: 'ザック', title: '霜の番人', rarity: 'N', artUrl: 'cards/rank-6.webp' },
  '7': { name: 'ユナ', title: '紅の錬金術師', rarity: 'R', artUrl: 'cards/rank-7.webp' },
  '8': { name: 'カイ', title: '焔の浪人', rarity: 'SR', artUrl: 'cards/rank-8.webp' },
  '9': { name: 'セナ', title: '潮の召喚士', rarity: 'R', artUrl: 'cards/rank-9.webp' },
  '10': { name: 'ルカ', title: '竜の騎士', rarity: 'R', artUrl: 'cards/rank-10.webp' },
  J: { name: 'ヴァル', title: '月影の剣士', rarity: 'SR', artUrl: 'cards/rank-J.webp' },
  Q: { name: 'エリス', title: '獅子の槍姫', rarity: 'SR', artUrl: 'cards/rank-Q.webp' },
  K: { name: 'オルド', title: '雷の拳聖', rarity: 'SSR', artUrl: 'cards/rank-K.webp' },
  A: { name: 'アイラ', title: '白夜の剣聖', rarity: 'SSR', artUrl: 'cards/rank-A.webp' },
  '2': { name: 'レオン', title: '星の射手', rarity: 'UR', artUrl: 'cards/rank-2.webp' },
}

const jokers: Record<'JOKER-1' | 'JOKER-2', Character> = {
  'JOKER-1': { name: 'クロウ', title: '仮面の幻術師', rarity: 'UR', artUrl: 'cards/JOKER-1.webp' },
  'JOKER-2': { name: 'ルナ', title: '月影の道化師', rarity: 'UR', artUrl: 'cards/JOKER-2.webp' },
}

export const cardArt = Object.fromEntries(DECK.map(card => [
  card.id, card.suit === null ? jokers[card.id] : { ...ranks[card.rank] },
])) as Record<Card['id'], Character>
