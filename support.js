'use strict';
// Контекстная справка «?», кнопка «Мануал / Справка», F1 и пошаговое обучение.
// Работает на всех страницах приложения и не меняет проекты пользователя.
(() => {
  const MANUAL = '/manual/';
  const state = {tour:null, index:0};

  function manualUrl(id) { return MANUAL + (id ? '#' + encodeURIComponent(id) : ''); }
  function openManual(id) {
    const win = window.open(manualUrl(id), '_blank', 'noopener');
    if (!win) location.href = manualUrl(id);
  }

  const style = document.createElement('style');
  style.textContent = `
  .manual-fab{position:fixed;right:18px;bottom:18px;z-index:9000;border:0;border-radius:999px;background:#0f6658;color:#fff;font:600 14px/1 system-ui,sans-serif;padding:12px 16px;box-shadow:0 8px 22px rgba(15,102,88,.32);cursor:pointer}
  .manual-fab:hover{background:#0b5146}
  .help-dot{border:1px solid #9db8b2;background:#fff;color:#0f6658;border-radius:50%;width:18px;height:18px;font:700 11px/1 system-ui,sans-serif;cursor:pointer;padding:0;margin-left:4px;vertical-align:middle}
  .help-dot:hover{background:#e7f4f1}
  .tour-backdrop{position:fixed;inset:0;background:rgba(8,20,18,.55);z-index:9050}
  .tour-card{position:fixed;z-index:9060;left:50%;top:50%;transform:translate(-50%,-50%);width:min(480px,calc(100vw - 32px));background:#fff;border-radius:14px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.3);font:14px/1.5 system-ui,sans-serif;color:#17211f}
  .tour-card h2{margin:0 0 6px;font-size:19px}
  .tour-card p{margin:0 0 10px;color:#3a4a47}
  .tour-card .tour-step{color:#0f6658;font-weight:700;font-size:12px;letter-spacing:.06em;text-transform:uppercase}
  .tour-card .tour-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}
  .tour-card button{border:1px solid #cdd9d6;background:#fff;border-radius:8px;padding:8px 12px;font:600 13px system-ui,sans-serif;cursor:pointer}
  .tour-card button.primary{background:#0f6658;border-color:#0f6658;color:#fff}
  .tour-spot{position:fixed;z-index:9055;border:3px solid #ffd166;border-radius:10px;box-shadow:0 0 0 9999px rgba(8,20,18,.45);pointer-events:none}
  `;
  document.head.append(style);

  function addFab() {
    if (document.querySelector('.manual-fab')) return;
    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'manual-fab';
    fab.textContent = 'Мануал / Справка';
    fab.title = 'Руководство пользователя (F1)';
    fab.onclick = () => openManual();
    document.body.append(fab);
  }

  // Кнопки «?» рядом с инструментами. Селектор → статья мануала.
  const helpMap = [
    ['.export-menu', 'export'],
    ['[data-act="pdf-preview"]', 'export'],
    ['[data-act="schedule-csv"]', 'journal'],
    ['[data-engineering]', 'engineering'],
    ['form[data-inlet]', 'inlet'],
    ['form[data-inlet-wire]', 'inlet-wiring'],
    ['.editor-side [data-parts]', 'catalog'],
    ['[data-board-panel]', 'enclosure'],
    ['[data-boardlinks-panel]', 'board-links'],
    ['[data-link]', 'manual-wiring'],
    ['[data-act="bridge"]', 'bridges'],
    ['[data-act="accessories"]', 'accessories'],
    ['[data-mv-category]', 'buses'],
    ['[data-mv-mode]', 'placement'],
    ['[data-mv-all]', 'auto-routing'],
    ['[data-mv-manual]', 'manual-route'],
    ['[data-mv-margin]', 'auto-routing'],
  ];

  function decorate() {
    for (const [selector, article] of helpMap) {
      for (const node of document.querySelectorAll(selector)) {
        if (node.dataset.helpReady) continue;
        node.dataset.helpReady = '1';
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'help-dot';
        dot.textContent = '?';
        dot.title = 'Справка: ' + article;
        dot.setAttribute('aria-label', 'Открыть справку');
        dot.onclick = event => {
          event.preventDefault();
          event.stopPropagation();
          openManual(article);
        };
        if (node.matches('details')) node.querySelector('summary')?.after(dot);
        else node.after(dot);
      }
    }
    addFab();
    const head = document.querySelector('.editor-head .group');
    if (head && !head.querySelector('[data-tour-start]')) {
      const help = document.createElement('button');
      help.type = 'button';
      help.textContent = 'Мануал';
      help.dataset.tourStart = 'manual';
      help.onclick = () => openManual();
      const tour = document.createElement('button');
      tour.type = 'button';
      tour.textContent = 'Обучение';
      tour.onclick = () => location.assign('/demo/house/?tour=1');
      head.prepend(tour);
      head.prepend(help);
    }
  }

  // --- Обучение ---------------------------------------------------------
  const tourSteps = [
    {title:'Создайте проект', text:'Нажмите «Новый проект». В демо проект уже создан — можно сразу изучить план и панели.', target:'[data-act="new"]'},
    {title:'Выберите сеть', text:'В свойствах ввода выберите однофазную (230 В) или трёхфазную (400 В) сеть. От этого зависят жилы ввода и шины.', target:'form[data-inlet]'},
    {title:'Выберите корпус', text:'Откройте свойства щита: ширина, высота и глубина корпуса задаются в миллиметрах. Модель корпуса можно выбрать из списка.', target:'[data-board-panel]'},
    {title:'Добавьте ввод питания', text:'Ввод уже стоит на плане. Щёлкните его, чтобы увидеть жилы L, N и PE и параметры подключения.', target:'[data-device="in-1"], [data-inlet-card], form[data-inlet]'},
    {title:'Добавьте аппараты', text:'Слева выберите производителя и нажмите «Добавить». Аппарат появится на рейке. Перетаскивайте его мышью.', target:'.editor-side [data-parts]'},
    {title:'Поставьте шины и клеммники', text:'Откройте «План щита» → вкладка «Монтаж». В категории «Шины» и «Клеммники» выберите элемент и нажмите «Добавить элемент».', target:'[data-act="mount"], [data-mv-tab="mount"]'},
    {title:'Соедините контакты', text:'В свойствах ввода щёлкните жилу, затем контакт аппарата. Или выберите два контакта в блоке «Соединить порты».', target:'form[data-inlet]'},
    {title:'Выберите сечения', text:'В строке жилы задайте сечение, марку, материал и цвет. Режим «Авто» подбирает сечение по току и длине.', target:'[data-inlet-wire]'},
    {title:'Выполните проверку', text:'Нажмите «Проверить проект» или откройте «Инженерные проверки». Ошибки и предупреждения появятся под планом.', target:'[data-act="validate"], [data-engineering]'},
    {title:'Сформируйте схему', text:'Однолинейная схема строится из соединений автоматически. Её можно посмотреть в PDF проекта.', target:'[data-act="pdf-full"]'},
    {title:'Сохраните проект', text:'Кнопка «Сохранить» записывает проект. В локальном режиме проект остаётся в браузере.', target:'[data-act="save"]'},
    {title:'Экспортируйте документацию', text:'Меню «Экспорт» содержит PDF, SVG, XLSX, CSV, DXF и JSON.', target:'.export-menu'}
  ];

  function findTarget(selector) {
    for (const part of selector.split(',')) {
      const node = document.querySelector(part.trim());
      if (node) return node;
    }
    return null;
  }
  function endTour() {
    state.tour?.remove();
    state.tour = null;
    document.querySelector('.tour-spot')?.remove();
    try { localStorage.setItem('reika-tour-done', '1'); } catch {}
  }
  function showStep() {
    const step = tourSteps[state.index];
    if (!step) return endTour();
    const spot = document.querySelector('.tour-spot') || (() => {
      const node = document.createElement('div'); node.className = 'tour-spot'; document.body.append(node); return node;
    })();
    const target = findTarget(step.target);
    if (target) {
      const rect = target.getBoundingClientRect();
      Object.assign(spot.style, {left:Math.max(4, rect.left - 6) + 'px', top:Math.max(4, rect.top - 6) + 'px',
        width:Math.min(innerWidth - 8, rect.width + 12) + 'px', height:Math.min(innerHeight - 8, rect.height + 12) + 'px'});
    } else Object.assign(spot.style, {left:'50%', top:'35%', width:'2px', height:'2px'});
    const card = state.tour.querySelector('.tour-card');
    card.querySelector('.tour-step').textContent = 'Шаг ' + (state.index + 1) + ' из ' + tourSteps.length;
    card.querySelector('h2').textContent = step.title;
    card.querySelector('p').textContent = step.text;
    card.querySelector('[data-tour-prev]').disabled = state.index === 0;
    card.querySelector('[data-tour-next]').textContent = state.index === tourSteps.length - 1 ? 'Завершить' : 'Далее';
  }
  function startTour() {
    endTour();
    const wrap = document.createElement('div');
    wrap.className = 'tour-backdrop';
    wrap.innerHTML = `<div class="tour-card" role="dialog" aria-modal="true" aria-label="Обучение">
      <p class="tour-step"></p><h2></h2><p></p>
      <p class="fine">Обучение идёт на демонстрационном проекте. Ваши проекты не изменяются.</p>
      <div class="tour-actions"><button type="button" data-tour-skip>Пропустить</button>
      <button type="button" data-tour-prev>Назад</button><button type="button" class="primary" data-tour-next>Далее</button></div></div>`;
    document.body.append(wrap);
    state.tour = wrap; state.index = 0;
    wrap.querySelector('[data-tour-skip]').onclick = endTour;
    wrap.querySelector('[data-tour-prev]').onclick = () => { state.index = Math.max(0, state.index - 1); showStep(); };
    wrap.querySelector('[data-tour-next]').onclick = () => {
      state.index++;
      if (state.index >= tourSteps.length) endTour(); else showStep();
    };
    showStep();
    addEventListener('resize', () => state.tour && showStep(), {passive:true});
  }

  document.addEventListener('keydown', event => {
    if (event.key === 'F1') { event.preventDefault(); openManual(); }
    if (event.key === 'Escape' && state.tour) endTour();
  });

  const ready = () => {
    decorate();
    if (new URLSearchParams(location.search).get('tour') === '1') startTour();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
  const observer = new MutationObserver(() => decorate());
  observer.observe(document.documentElement, {childList:true, subtree:true});
})();
