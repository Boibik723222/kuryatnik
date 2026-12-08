// Palette and pattern order are part of the saved seed contract.
export const colors = [
  ['Палевый', [214,167,108]], ['Медный', [172,96,53]], ['Серебристый', [195,195,187]],
  ['Сланцевый', [112,129,145]], ['Угольный', [78,73,67]]
];
export const patterns = ['Светлая голова','Тёмные маховые перья','Пятнистое оперение'];
export const marks = ['на темени','на затылке','на грудке'];
export const legendaryColor = [222,156,61];
function seedHash(seed) {
  let h = 2166136261;
  for(const char of String(seed)) h = Math.imul(h ^ char.charCodeAt(0),16777619);
  return h >>> 0;
}
// A separate roll keeps the established color, pattern and breed for saved seeds.
export const isLegendaryEgg = seed => seedHash('legendary/'+seed)%100 === 0;
export function appearance(seed) {
  let h=seedHash(seed);
  function roll() {
    h = (h + 0x6D2B79F5) >>> 0;
    let v = Math.imul(h ^ h >>> 15, h | 1);
    v ^= v + Math.imul(v ^ v >>> 7, v | 61);
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  }
  return {color:Math.floor(roll()*5), pattern:Math.floor(roll()*3),
    collar:roll()<.5, tips:roll()<.5, phase:roll(), frequency:.9+.22*roll(),
    breed:['catalana','polish','silkie'][Math.floor(roll()*3)]};
}

