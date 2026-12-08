import { shells, games, tricks, level, status, restingClip } from './pet.mjs';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const img = name => './coop/assets/' + name + '.png';
export const button = (action, label, primary = false, extra = '') =>
  `<button type="button" class="button ${primary ? 'primary' : ''}" data-do="${esc(action)}" ${extra}>${esc(label)}</button>`;
const chevron = direction => `<i class="chevron ${direction}" aria-hidden="true"></i>`;
const tabLabels = { home:'Дом', journal:'Дневник', games:'Игры' };
export function tabs(active) {
  return `<nav class="tabs glass" aria-label="Основные разделы">${Object.entries(tabLabels).map(([k,v]) =>
    `<button type="button" data-do="nav/${k}" ${active===k?'aria-current="page"':''}>${v}</button>`).join('')}</nav>`;
}
export function top(label, back = false, egg = false) {
  return `<header class="top glass">${back ? `<button class="top-back" data-do="back" aria-label="Назад">${chevron('left')}</button>` : egg ? `<img src="${img('egg-icon')}" alt="">` : ''}<span>${esc(label)}</span></header>`;
}
export function eggs() {
  return top('Выбор яйца',false,true) + `<section class="onboard-heading"><h1>Выбери яйцо</h1><p>Выбор делается один раз. Коснись яйца, чтобы выбрать.</p></section>
    <div class="egg-shelf glass"><div class="egg-row">${shells.map(s => `<button class="egg-card ${s.key}" data-do="egg/${s.key}">
    <span class="egg-display"><img src="${img(s.key)}" alt=""></span><strong>${s.name}</strong></button>`).join('')}</div></div>`;
}
export function hatch(value) {
  return top('Знакомство') + `<h1 class="hatch-title">Птенец вылупился</h1><form id="name-form" class="name-sheet glass">
    <label for="pet-name">Имя курицы</label><div class="field"><input id="pet-name" name="name" autocomplete="off" maxlength="24" placeholder="Введите имя" value="${esc(value)}" required><span aria-hidden="true">⌨</span></div>
    <button class="button primary" id="settle" type="submit" ${value.trim()?'':'disabled'}>Поселить во дворе</button></form>`;
}
export function avatar(src) {
  return `<img class="avatar" alt="" ${src ? 'src="'+esc(src)+'"' : 'hidden'}>`;
}
const meterTitles = [['food','Сытость'],['mood','Настроение'],['energy','Энергия']];
export function home(s, ui) {
  const p = s.pet, [tone,label] = status(p);
  const condition = p.nap ? 'Спит' : p.sickUntil ? 'Переела' : ({ Hungry:'Очень голодна', Sulk:'Обижается', Tired:'Пора отдохнуть' })[restingClip(p)];
  const alert = p.nap ? ['Спит','Энергия восстанавливается. Курицу можно разбудить.'] :
    p.sickUntil ? ['Переела','Курице стало плохо. Ей нужна минута отдыха.'] :
    tone==='red' ? ['Срочно нужен уход','Несколько показателей ниже 15. Открой статистику, чтобы выбрать действие.'] :
    ({Hungry:['Очень голодна','Притворилась мёртвой. Попробуй её покормить.'],
      Tired:['Пора отдохнуть','Энергии мало. Уложи курицу спать.'],
      Sulk:['Обижается','Погладь её или поиграйте вместе.']})[restingClip(p)];
  const banner = `<aside class="condition glass ${tone}" ${!alert || ui.stats || ui.trickNotice?'hidden':''}><strong>${alert?.[0] || ''}</strong><p>${alert?.[1] || ''}</p></aside>
    <aside class="condition glass trick-notice" ${!ui.trickNotice?'hidden':''}><div><strong>${esc(ui.trickNotice?.name)}</strong><p>${esc(ui.trickNotice?.detail)}</p></div>${button('close-trick','Закрыть')}</aside>`;
  const note = p.sickUntil ? 'Переела. Ей нужна минута отдыха.' : p.nap ? 'Спит. Энергия постепенно восстанавливается.' : 'Сытость, настроение и энергия';
  const stats = `<section class="stats glass" id="stats" ${ui.stats?'':'inert aria-hidden="true"'} aria-label="Статистика питомца">
    <button data-do="stats" class="handle" aria-expanded="true" aria-label="Скрыть статистику">${chevron('down')}</button>
    <div class="stats-content"><h2>Состояние · ${esc(p.name)}</h2><p>${note}</p>
    ${meterTitles.map(([key,title])=>`<div class="meter ${key}"><label for="meter-${key}">${title}</label><span><b>${p[key]}</b> / 100</span>
    <meter id="meter-${key}" min="0" max="100" value="${p[key]}">${p[key]}</meter></div>`).join('')}</div></section>`;
  const wheel = ui.wheel ? `<aside class="trick-wheel" aria-label="Выбор трюка"><div class="wheel-title">Трюки · ${esc(p.name)}</div>
    ${tricks.map((t,i)=>`<button class="wheel-option glass" data-do="trick/${i}"><b>${i+1}</b><span>${t.name}</span>${s.wins < t.wins ? '<i class="lock" aria-label="Закрыт"></i>':'<i class="spark"></i>'}</button>`).join('')}</aside>` : '';
  return tabs('home') + banner + `<div class="home-bottom" data-expanded="${ui.stats}"><div class="home-summary" ${ui.stats?'inert':''}>${wheel}<div class="profile-row"><button data-do="profile" class="profile glass ${tone}" aria-label="Состояние · ${esc(p.name)}" aria-expanded="false">
    ${avatar(ui.portrait)}<span><strong>${esc(p.name)}</strong><small>${esc(tone==='red'?label:condition || label)}</small></span>${p.stage==='hen'&&p.legendary?'<em class="legendary">Легендарная</em>':''}</button>
    <button data-do="wheel" class="trick-toggle glass" aria-expanded="${ui.wheel}"><i class="spark"></i>${ui.wheel?'Закрыть':'Трюки'}</button></div>
    <button class="handle glass" data-do="stats" aria-expanded="false" aria-label="Открыть статистику">${chevron('up')}</button></div>${stats}
    <footer class="care-bar glass">${button('care/feed','Покормить',false,p.sickUntil?'disabled':'')}${button('care/play','Поиграть',false,p.sickUntil?'disabled':'')}${button('care/sleep',p.nap?'Разбудить':'Поспать',false,p.sickUntil?'disabled':'')}</footer></div>`;
}
export function journal(s) {
  const days = new Map(), today = new Date().toDateString();
  for (const e of s.journal) {
    const date = new Date(e.time), key = date.toDateString();
    if (!days.has(key)) days.set(key,{ date, events:[] });
    days.get(key).events.push(e);
  }
  return tabs('journal') + `<section class="scroll"><div class="heading"><h1>Дневник</h1><p>События из жизни · ${esc(s.pet.name)}</p></div>
    ${Array.from(days,([key,{date,events}])=>`<section class="journal-day"><h2>${key===today?'Сегодня':esc(date.toLocaleDateString('ru-RU',{day:'numeric',month:'long'}))}</h2>
    <ol>${events.map(e=>`<li><div><strong>${esc(e.title)}</strong><small>${esc(e.detail)}</small></div><time>${new Date(e.time).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</time></li>`).join('')}</ol></section>`).join('')}</section>`;
}
const gameGoals = { road:'Пройди 3 участка', endless:'Набери максимум баллов', sling:'Пролети 45 м', dodge:'Продержись как можно дольше' };
function recordLine(s,key) {
  const best = s.records[key];
  const unit = {road:' из 3', endless:' б.', sling:' м', dodge:' б.'}[key];
  return best == null ? 'Рекорда пока нет' : 'Твой рекорд · ' + best + unit;
}
const previewBird = src => `<img class="preview-bird" alt="" ${src ? 'src="'+esc(src)+'"' : 'hidden'}>`;
export function gameMenu(s,ui) {
  return tabs('games') + `<section class="scroll game-menu"><div class="heading split"><h1>Игры</h1><div class="energy-tag">Энергия <b>${s.pet.energy}</b> %</div></div>
    <div class="banners">${['road','sling','dodge'].map(k=>`<button class="game-banner ${games[k].art}" data-do="select/${k}">
    ${previewBird(ui.portrait)}<span><strong>${games[k].name}</strong><small>${gameGoals[k]}</small><small class="record">${recordLine(s,k)}</small></span><i>${chevron('right')}</i></button>`).join('')}
    <button class="endless-entry button" data-do="select/endless"><span><strong>Бесконечная дорога</strong><small>${s.endless?recordLine(s,'endless'):'Откроется после трёх участков'}</small></span>${s.endless?chevron('right'):'<i class="lock" aria-hidden="true"></i>'}</button></div>
    ${ui.gameNotice?`<p class="game-notice glass" role="status">${esc(ui.gameNotice)}</p>`:''}</section>
    <footer class="footer glass">${button('nav/skills','Навыки')}</footer>`;
}
export function skills(s) {
  const lv = level(s), next = tricks[lv-1];
  return top('Навыки',true) + `<section class="scroll"><div class="heading"><h1>Навыки</h1><p>Победы в мини-играх открывают трюки.</p></div>
    <div class="level-card glass"><h2>Уровень　${lv}</h2><div><span>${next?'Победы в мини-играх':'Все три трюка открыты'}</span><b>${s.wins}${next?' / '+next.wins:''}</b></div>
    <progress max="${next?.wins || 9}" value="${s.wins}"></progress></div><div class="skills-list">
    ${tricks.map((t,i)=>`<button data-do="trick/${i}" class="skill"><span class="skill-icon"><i class="spark"></i></span>
    <span><strong>${t.name}</strong><small>${s.wins>=t.wins?'Выполнить во дворе':i===0?'Выиграй 3 раунда':'Достигни '+(i+2)+'-го уровня'}</small><em>Уровень ${i+2}</em></span>
    ${s.wins<t.wins?'<i class="lock"></i>':chevron('right')}</button>`).join('')}</div></section>
    <footer class="footer glass">${button('back','Назад')}</footer>`;
}
export function guide(key, ui) {
  const g=games[key];
  return top('Как играть',true)+`<section class="scroll"><div class="heading"><h1>${g.name}</h1><p>Правила игры</p></div>
    <div class="guide-art ${g.art}">${previewBird(ui.portrait)}</div><ol class="guide-steps">${g.guide.map((line,i)=>`<li><b>${i+1}</b><span>${esc(line)}</span></li>`).join('')}</ol>
    ${ui.guideReturn?'':`<label class="skip"><input type="checkbox" id="skip-guide" ${ui.skipGuide?'checked':''}>Больше не показывать</label>`}</section>
    <footer class="footer glass">${button('guide-done','Закрыть обучение',true)}</footer>`;
}
export function result(s,ui) {
  const r=ui.result ?? s.lastResult, g=games[r.key];
  return top('Результат',true) + `<section class="result-wrap"><article class="award ${r.tone}">
    <div class="ribbon"><span><strong>${r.score}</strong><small>${g.unit}</small></span><span><strong>${r.mood?'+'+r.mood:'100%'}</strong><small>Настроение</small></span></div>
    <div class="award-avatar">${avatar(ui.portrait)}</div><div class="award-name"><i></i>${esc(s.pet.name)}</div>
    <div class="award-detail"><h1>${r.title}</h1><p>${g.name}${r.tone==='record'&&!['dodge','endless'].includes(r.key)?' · '+(r.won?'Победа':'Поражение'):''}</p>${r.unlock?'<small>Открыта бесконечная дорога</small>':''}</div></article></section>
    <footer class="footer pair glass">${button('nav/home','Домой')}${button('select/'+(r.unlock?'endless':r.key),r.unlock?'Бесконечный режим':'Повторить',true)}</footer>`;
}
export function modal(m,s) {
  let title='', detail='', caption='', actions='', visual='';
  switch(m.type) {
    case 'egg': {
      const shell=shells.find(a=>a.key===m.key);
      title=shell.name;caption='Выбор яйца';detail='Это яйцо определит будущий вид и окрас курицы. После подтверждения выбор сохранится.';
      visual=`<img class="modal-egg" src="${img(shell.key)}" alt="">`;
      actions=button('dismiss','Назад')+button('choose/'+shell.key,'Выбрать это яйцо',true);break;
    }
    case 'game': caption='Мини-игра';title='Начать «'+games[m.key].name+'»?';detail=games[m.key].detail;
      visual='<small class="cost">20 энергии за раунд</small>';actions=button('dismiss','Назад')+button('accept/'+m.key,'Старт',true);break;
    case 'blocked': caption='Уход';title=s.pet.nap?s.pet.name+' спит':s.pet.sickUntil?s.pet.name+' отдыхает':'Сначала загляни во двор';detail=m.message;actions=button('dismiss','Назад')+button('nav/home','Во двор',true);break;
    case 'endless-locked': caption='Бесконечная дорога';title='Сначала пройди маршрут';detail='Заверши все три участка в «Перебеги дорогу», чтобы открыть бесконечный режим.';actions=button('dismiss','Назад')+button('select/road','К маршруту',true);break;
    case 'locked':{const t=tricks[m.i];caption='Трюк закрыт';title=t.name;detail=t.wins===3?'Выиграй 3 раунда любой мини-игры.':'Для этого трюка нужно '+t.wins+' побед в мини-играх.';
      visual=`<small class="cost">Прогресс　${s.wins} / ${t.wins}</small>`;
      actions=button('dismiss','Назад')+button('nav/'+(m.inSkills?'games':'skills'),m.inSkills?'К играм':'Навыки',true);break;}
    case 'grown':caption='Взросление';title=s.pet.name+' выросла';detail=s.pet.legendary?'У неё редкое янтарное оперение. Твоя курица легендарная.':'Теперь видны взрослая порода и узор оперения.';actions=button('dismiss','Во двор',true);break;
    case 'pause':caption=games[m.key].name;title='Пауза';detail='Раунд можно продолжить с этого места.';
      visual=button('how','Как играть');actions=button('leave?','К играм')+button('resume','Продолжить',true);break;
    case 'leave':caption=games[m.key].name;title='Выйти из раунда?';detail='Результат этого раунда не будет засчитан.';
      actions=button('resume','Продолжить')+button('leave','Выйти',true);break;
    case 'busy':caption='Мини-игра';title='Есть незавершённый раунд';detail='Если он открыт в другой вкладке, можно вернуться туда или завершить его здесь.';
      actions=button('dismiss','Назад')+button('abandon','Завершить раунд',true);break;
  }
  return `<div class="modal-content glass ${m.type==='egg'?'with-egg':''}"><small class="eyebrow">${esc(caption)}</small>
    <h2 id="modal-title">${esc(title)}</h2><p>${esc(detail)}</p>${visual}<div class="modal-actions">${actions}</div></div>`;
}
