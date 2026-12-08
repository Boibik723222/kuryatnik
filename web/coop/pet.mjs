import { appearance, isLegendaryEgg } from '../bird-genetics.js';

export const shells = [
  { key: 'sand', name: 'Песочное' },
  { key: 'clay', name: 'Глиняное' },
  { key: 'sage', name: 'Шалфейное' },
];
export const games = {
  road: { name: 'Перебеги дорогу', detail: '4, 6 и 10 полос · свайпы', unit: 'Участки', art: 'road',
    guide: ['Свайпай в любую сторону, чтобы прыгать по клеткам. На клавиатуре используй стрелки.', 'Пройди три участка. После финиша на десятой полосе откроется бесконечная дорога.'] },
  sling: { name: 'Полёт с рогатки', detail: '45 м · бонусы на трассе', unit: 'Метры', art: 'sling',
    guide: ['Потяни курицу назад и вниз. Длина натяжения задаёт силу, направление — угол. Отпусти, чтобы запустить. Взмахивай в воздухе, чтобы пролететь 45 метров.', 'Яйцо возвращает взмах, золотое пополняет все три. Паутина отнимает взмах. Посадка рядом с C4 подбросит дальше.'] },
  dodge: { name: 'Увернись', detail: 'Прицеливание · яйца · опасности', unit: 'Баллы', art: 'dodge',
    guide: ['Веди курицу пальцем или стрелками. Уходи с линии прицела до того, как она станет красной. С каждой секундой прицел точнее.', 'За секунду — 100 баллов, за яйцо — 500, за золотое — 1000. С 30-й секунды появляются гранаты, с 90-й — огонь.'] },
  endless: { name: 'Бесконечная дорога', detail: '100 баллов за новую полосу', unit: 'Баллы', art: 'road',
    guide: ['Прыгай свайпами или стрелками. За каждую новую полосу получаешь 100 баллов. После восьми полос есть безопасная трава.', 'Обычное яйцо приносит 500 баллов, золотое — 1000. Попробуй превзойти свой рекорд.'] },
};
export const tricks = [
  { name:'По следам', detail:'Пробежка по следам', wins:3, clip:'PlayRight' },
  { name:'Поклон', detail:'Курица кланяется', wins:6, clip:'Bow' },
  { name:'Салют крыльями', detail:'Курица взмахивает крыльями', wins:9, clip:'Salute' },
];
export const roundCost = 20;
const minute = 60_000;
const energyPointMs = 250;
const limit = n => Math.max(0, Math.min(100, n));
export function newSave(seed) {
  return { version: 1, clutch: seed, pet: null, skipGuide: {}, records: {}, wins: 0,
    endless: false, journal: [], activeRound: null, lastResult: null };
}
export function status(p) {
  const values = [p.food, p.mood, p.energy], low = values.filter(x => x < 15).length;
  if (low >= 2) return ['red', 'Срочно нужен уход'];
  if (low === 1) return ['orange', 'Нужна помощь'];
  if (values.every(x => x === 100)) return ['green', 'Всё в порядке'];
  return ['yellow', 'Нужен уход'];
}
export function restingClip(p) {
  if (p.nap) return 'Sleep';
  if (p.sickUntil || p.energy < 15) return 'Tired';
  if (p.food < 15) return 'Hungry';
  if (p.mood < 15) return 'Sulk';
  return 'Idle';
}
export function level(save) { return 1 + tricks.filter(t => save.wins >= t.wins).length; }
export function note(save, time, title, detail = '') {
  save.journal.unshift({ time, title, detail });
  if (save.journal.length > 500) save.journal.length = 500;
}
export function chooseEgg(save, key) {
  if (save.pet || !shells.some(s => s.key === key)) return false;
  const seed = save.clutch + '-' + key;
  save.pet = { seed, shell: key, breed: appearance(seed).breed, legendary:isLegendaryEgg(seed), stage: 'chick', name: '',
    food: 76, mood: 100, energy: 80, first: { fed: false, played: false, woke: false },
    nap: null, sickUntil: 0, lastAge: 0 };
  return true;
}
export function namePet(save, input, now) {
  const p = save.pet, value = String(input).trim();
  if (!p || p.name || !value || Array.from(value).length > 24) return false;
  p.name = value; p.lastAge = now;
  note(save, now, value + ' вылупилась', 'Первый день во дворе');
  return true;
}
function grow(save, now) {
  const p = save.pet;
  if (p.stage !== 'chick' || p.sickUntil || p.nap || Math.min(p.food,p.mood,p.energy)<15 || !Object.values(p.first).every(Boolean)) return;
  p.stage = 'hen';
  p.growthPending = true;
  note(save, now, p.name + ' выросла', p.legendary ? 'Проявилось редкое янтарное оперение.' : 'У курицы появилось взрослое оперение.');
}
function sleepEnergy(nap, now) {
  return limit(nap.energy + Math.floor(Math.max(0,now-nap.start) / energyPointMs));
}
function wake(save, now, reason) {
  const p = save.pet;
  if (!p.nap) return;
  p.energy = sleepEnergy(p.nap,now);
  const rested = p.energy === 100 || p.energy-p.nap.energy > 50;
  if (rested) p.mood = limit(p.mood+20);
  p.nap = null; p.first.woke = true;
  note(save, now, p.name + ' проснулась', reason + ' · энергия ' + p.energy + ' / 100');
  grow(save, now);
}
export function advance(save, now) {
  const p = save.pet;
  if (!p?.name) return;
  if (p.sickUntil) {
    if (now < p.sickUntil) return;
    const recovered = p.sickUntil;
    p.sickUntil = 0; p.lastAge = recovered;
    note(save, recovered, 'Снова в порядке', p.name + ' оправилась после переедания.'); grow(save, recovered);
  }
  if (p.nap) {
    const fullAt = p.nap.start + (100-p.nap.energy)*energyPointMs;
    let until = Math.min(now,fullAt);
    if (Math.min(p.food,p.mood) < 10) until = p.nap.start;
    // Keep the existing minute clock for hunger and mood during sleep.
    while (p.lastAge+minute <= until) {
      p.lastAge += minute;
      p.food = limit(p.food-2);
      p.mood = limit(p.mood-(sleepEnergy(p.nap,p.lastAge)<20 ? 2 : 1));
      if (Math.min(p.food,p.mood)<10) { until=p.lastAge; break; }
    }
    p.energy = sleepEnergy(p.nap,until);
    if (Math.min(p.food,p.mood)<10) wake(save,until,p.food<10?'От голода':'Из-за плохого настроения');
    else if (until>=fullAt) wake(save,fullAt,'Выспалась');
  }
  if (p.nap || save.activeRound) return;
  // Whole minutes only. Opening a tab or repeatedly refreshing never advances the clock.
  const minutes = Math.floor((now - p.lastAge) / minute);
  if (minutes > 0) {
    const tiredMinutes = Math.max(0, minutes - Math.max(0,p.energy-19));
    p.food = limit(p.food-2*minutes); p.mood = limit(p.mood-minutes-tiredMinutes);
    p.energy = limit(p.energy-minutes); p.lastAge += minutes * minute;
  }
}
function nap(save, now, automatic) {
  const p = save.pet;
  p.nap = { start: now, energy: p.energy };
  note(save, now, automatic ? 'Задремала сама' : 'Заснула', 'Восстанавливает энергию.');
}
export function care(save, action, now, random = Math.random) {
  const p = save.pet;
  if (!p?.name || save.activeRound) return { message: 'Сначала вернись во двор.' };
  if (p.sickUntil) return { message: 'Курице плохо. Она отдыхает после переедания.' };
  if (p.nap) {
    if (action === 'sleep') { wake(save, now,'Ты её разбудил'); return { message: 'Доброе утро!' }; }
    return { message: 'Курица спит. Её можно разбудить.' };
  }
  if (action === 'sleep') {
    if (p.energy > 70) return { message: 'Пока не устала. Сон доступен при энергии 70 или ниже.' };
    if (Math.min(p.food,p.mood)<10) return {message:p.food<10?'Слишком голодна, чтобы уснуть.':'Не может уснуть. Подними ей настроение.'};
    nap(save, now, false); return { message: 'Заснула. Можно разбудить раньше.' };
  }
  let clip, message;
  if (action === 'feed') {
    if (p.food === 100 && random() < .5) {
      const low = p.mood<30 || p.food<40 || p.energy<50;
      Object.assign(p,{mood:low?10:30,food:low?10:40,energy:low?10:50,sickUntil:now+minute});
      note(save, now, 'Переела', 'Минута на восстановление.'); return { clip:'Feed', message: 'Курице стало плохо. Ей нужна минута отдыха.' };
    }
    p.food = limit(p.food + 24); p.first.fed = true;
    const beforeMood=p.mood, beforeEnergy=p.energy;
    p.mood = limit(p.mood+10+Math.floor(random()*21));
    p.energy = limit(p.energy+5+Math.floor(random()*6));
    note(save,now,'Поклевала зёрна',`Сытость ${p.food} / 100 · настроение +${p.mood-beforeMood} · энергия +${p.energy-beforeEnergy}`);
    clip='Feed'; message=p.mood>beforeMood?'Поклевала зёрна и повеселела':'Клюёт зёрна';
  } else if (action === 'play') {
    if (p.energy < 15) return { message: 'Слишком устала играть. Уложи её спать.' };
    if (p.food < 15) return { message:'Слишком голодна для пробежки. Покорми её.' };
    p.energy = limit(p.energy - 20); p.food = limit(p.food - 8); p.mood = limit(p.mood + 20); p.first.played = true;
    note(save, now, 'Пробежалась по двору', 'Настроение ' + p.mood + ' / 100');
    clip = random() < .5 ? 'PlayLeft' : 'PlayRight'; message = 'Бежит по двору';
  } else if (action === 'stroke' || action === 'tap') {
    const sulking = restingClip(p)==='Sulk';
    if (action === 'stroke') { clip = sulking ? 'SulkStroke' : 'Stroke'; p.mood = limit(p.mood + 3); }
    else {
      clip = sulking ? 'SulkTap' : ['Tap','TapLook','TapShake'][Math.floor(random()*3)];
      p.mood = limit(p.mood - 2);
    }
    note(save,now,action==='stroke'?'Погладили':'Коснулись курицы','Настроение '+p.mood+' / 100');
  } else return {};
  if ((action==='stroke' || action==='tap') && p.energy<15 && Math.min(p.food,p.mood)>=10 && random()<.28) {
    nap(save, now, true);
    return { message: 'Задремала сама. Её можно разбудить.' };
  }
  grow(save, now);
  return { clip, message };
}
export function blockedGame(save, key) {
  if (!Object.hasOwn(games, key)) return 'Такой игры нет.';
  if (key === 'endless' && !save.endless) return 'Сначала пройди три участка дороги.';
  if (!save.pet?.name) return 'Сначала посели курицу во дворе.';
  if (save.pet.nap) return 'Курица спит. Разбуди её во дворе.';
  if (save.pet.sickUntil) return 'Курице нужен короткий отдых.';
  if (save.pet.food < 10) return 'Курица слишком голодна для игры. Сначала покорми её во дворе.';
  if (save.pet.energy < roundCost) return 'Для раунда нужно 20 энергии. Во дворе можно поспать.';
  return '';
}
export function startRound(save, key, id, now) {
  const problem = blockedGame(save, key);
  if (problem || save.activeRound) return { message: problem || 'Уже идёт раунд.' };
  save.pet.energy -= roundCost;
  save.activeRound = { id, key, started: now };
  return { ok: true };
}
export function endRound(save, id, outcome, now) {
  const active = save.activeRound;
  if (!active || active.id !== id) return null;
  const key = active.key, p = save.pet;
  save.activeRound = null; p.lastAge = now;
  if (!outcome) { note(save, now, 'Выход из раунда', games[key].name + ' · без результата'); return null; }
  const score = Math.max(0, Math.floor(outcome.score));
  const survival = ['dodge', 'endless'].includes(key);
  const won = outcome.status === 'win';
  const best = save.records[key];
  const record = score > (best ?? 0);
  if (best == null || record) save.records[key] = score;
  const mood = Math.min(100-p.mood, record ? 18 : won ? 8 : 5);
  p.mood += mood;
  const oldLevel = level(save);
  if (won || (survival && record)) save.wins++;
  const unlock = key === 'road' && won && !save.endless;
  if (unlock) save.endless = true;
  const title = record ? 'Новый рекорд' : won ? 'Победа' : survival ? 'Раунд окончен' : 'Поражение';
  const moodDetail=mood>0?'настроение +'+mood:'настроение на максимуме';
  note(save, now, title, games[key].name + ' · ' + score + ' · ' + moodDetail);
  if (level(save) > oldLevel) note(save, now, 'Открыт трюк «' + tricks[level(save) - 2].name + '»', 'Уровень ' + level(save));
  if (unlock) note(save, now, 'Открыта бесконечная дорога', 'Пройдены все три участка.');
  grow(save,now);
  return save.lastResult = { key, score, mood, title, tone:record?'record':won?'win':'loss', won, unlock };
}
