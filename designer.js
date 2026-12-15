'use strict';

// ElectroPanel Designer — оболочка рабочего пространства «Рейка PRO».
// Оболочка не подменяет инженерные модули: она организует их в единое окно
// с верхней панелью, вкладками, библиотекой, холстом и инспектором.
const StudioDesigner = (() => {
  const prefsKey = 'reika-designer-prefs-v1';
  const priceKey = 'reika-estimate-prices-v1';
  const favKey = 'reika-library-favorites-v1';

  const read = (key, fallback) => {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch { return fallback; }
  };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

  const state = {
    prefs: read(prefsKey, {theme:'light', left:298, right:312}),
    prices: read(priceKey, {}),
    favorites: new Set(read(favKey, [])),
    tab: 'visual',
    boardId: null,
    api: null,
    labels: [],
    chat: [],
    offer: null,
    compare: null,
  };

  const h = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const money = value => new Intl.NumberFormat('ru', {style:'currency', currency:'RUB', maximumFractionDigits:2}).format(value);
  const num = value => new Intl.NumberFormat('ru', {maximumFractionDigits:1}).format(value);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const model = () => (typeof Studio !== 'undefined' ? Studio : null);
  const network = () => (typeof StudioNetwork !== 'undefined' ? StudioNetwork : null);

  function svgIcon(part) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 44 44');
    const fill = {'breaker':'#dfeef0','rcd':'#e3f2e7','rcbo':'#e3f2e7','contactor':'#f6ecd6','relay':'#f6ecd6',
      'meter':'#e9e8f5','terminal':'#e6efe1','busbar':'#f5e7cd'}[part.kind] || '#e8eef1';
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x','8'); rect.setAttribute('y','5'); rect.setAttribute('width','28');
    rect.setAttribute('height','34'); rect.setAttribute('rx','3');
    rect.setAttribute('fill', fill); rect.setAttribute('stroke','#7d949e'); rect.setAttribute('stroke-width','1.2');
    svg.append(rect);
    const bars = Math.min(4, Math.max(1, Number(part.width) || 1));
    for (let i = 0; i < bars; i++) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(13 + i * 6)); line.setAttribute('x2', String(13 + i * 6));
      line.setAttribute('y1','10'); line.setAttribute('y2','34');
      line.setAttribute('stroke', '#55707c'); line.setAttribute('stroke-width','2');
      svg.append(line);
    }
    const lever = document.createElementNS(ns, 'line');
    lever.setAttribute('x1','12'); lever.setAttribute('y1','22'); lever.setAttribute('x2','32'); lever.setAttribute('y2','22');
    lever.setAttribute('stroke','#0b7c86'); lever.setAttribute('stroke-width','2.4');
    svg.append(lever);
    return svg;
  }

  function applyPrefs(shell) {
    shell.dataset.theme = state.prefs.theme === 'dark' ? 'dark' : 'light';
    const left = Math.max(220, Math.min(430, Number(state.prefs.left) || 298));
    const right = Math.max(240, Math.min(430, Number(state.prefs.right) || 312));
    shell.style.setProperty('--ep-left', left + 'px');
    shell.style.setProperty('--ep-right', right + 'px');
    const button = shell.querySelector('[data-ep="theme"]');
    if (button) button.textContent = shell.dataset.theme === 'dark' ? '☀' : '☾';
    if (button) button.title = shell.dataset.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
  }

  function chrome(root) {
    const shell = h('div', 'ep-shell');
    shell.dataset.theme = state.prefs.theme;
    root.append(shell);

    const head = root.querySelector('.editor-head');
    const headTitle = head?.querySelector('[data-title]');
    const headGroup = head?.querySelector('.group');
    const status = root.querySelector('[data-status]');
    const safety = root.querySelector('[data-safety]');

    // --- Верхняя панель
    const top = h('header', 'ep-top');
    const brand = h('div', 'ep-brand');
    const logo = h('span', 'ep-logo', '▥');
    brand.append(logo, h('span', '', 'Рейка '), h('b', '', 'PRO'), h('small', '', 'ElectroPanel'));
    const project = h('div', 'ep-project');
    project.append(h('span', 'ep-dot'), headTitle || h('h1', '', 'Проект'), h('span', 'ep-crumb', 'Рабочее пространство'));
    const actions = h('div', 'ep-actions');
    const mk = (label, act, title, cls = '') => {
      const b = h('button', cls, label);
      if (typeof act === 'string') b.dataset.act = act;
      else Object.assign(b.dataset, act);
      b.type = 'button';
      if (title) b.title = title;
      return b;
    };
    const actButton = (label, dataAct, title, cls) => {
      const b = h('button', cls, label);
      b.type = 'button'; b.dataset.act = dataAct;
      if (title) b.title = title;
      // Кнопки-значки получают доступное имя: экранный диктор не читает «↶».
      if (title && String(cls || '').includes('icon')) b.setAttribute('aria-label', title.split(' (')[0]);
      return b;
    };
    actions.append(
      actButton('＋ Новый', 'new', 'Новый проект (Ctrl/⌘+N)'),
      actButton('Открыть', 'import', 'Открыть файл проекта JSON'),
      actButton('Сохранить', 'save', 'Сохранить проект (Ctrl/⌘+S)', 'primary'),
      h('span', 'sep'),
      actButton('↶', 'undo', 'Отменить (Ctrl/⌘+Z)', 'icon'),
      actButton('↷', 'redo', 'Повторить (Ctrl/⌘+Shift+Z)', 'icon'),
      h('span', 'sep hide-sm'),
      mk('Шаблоны', {ep:'templates'}, 'Готовые шаблоны щитов', 'hide-sm'),
      mk('Пакет', {ep:'package'}, 'Собрать комплект документов для клиента', 'hide-sm'),
      mk('Ссылка', {ep:'share'}, 'Ссылка доступа к проекту', 'hide-sm'),
      actButton('Экспорт', 'export', 'Экспорт документации'),
      actButton('DXF', 'dxf', 'Экспорт эскиза DXF', 'hide-sm'),
      mk('Мануал', {ep:'manual'}, 'Руководство пользователя (F1)', 'hide-sm'),
    );
    // Публичная статическая сборка: обращений к серверу нет, форма не нужна.
    if (!window.REIKA_STATIC) actions.append(mk('Обратная связь', {ep:'feedback'}, 'Сообщить об ошибке или предложить улучшение', 'hide-sm'));
    const right = h('div', 'ep-tools');
    const fileInput = head?.querySelector('[data-file]');
    const more = h('details', 'ep-more');
    const moreSummary = h('summary', '', '⋯');
    moreSummary.title = 'Экспорт, история, печать';
    more.append(moreSummary);
    const moreBody = h('div', 'ep-more-body');
    moreBody.append(headGroup || h('div', 'group'));
    if (fileInput) moreBody.append(fileInput);
    more.append(moreBody);
    right.append(
      mk('☾', {ep:'theme'}, 'Тема', 'icon'),
      mk('⛶', {ep:'fullscreen'}, 'Полный экран', 'icon'),
      mk('⇱', {ep:'left'}, 'Свернуть библиотеку', 'icon hide-sm'),
      mk('⇲', {ep:'right'}, 'Свернуть свойства', 'icon hide-sm'),
      more,
    );
    // В публичной демонстрации личного кабинета нет.
    if (!window.REIKA_STATIC) right.append(mk('Кабинет', {ep:'account'}, 'Личный кабинет', 'hide-sm'));
    top.append(brand, project, actions, right);

    // --- Полосы состояния
    const bars = h('div', 'ep-bars');
    if (status) bars.append(status);
    if (safety) bars.append(safety);

    // --- Вкладки
    const tabs = h('nav', 'ep-tabs');
    tabs.setAttribute('aria-label', 'Разделы проекта');
    const tabDefs = [
      ['visual','Визуальный редактор','▦'],
      ['schemes','Схемы и провода','⌁'],
      ['diagram','Однолинейная','⊶'],
      ['supply','Схема электроснабжения','⚡'],
      ['loads','Расчёты','∑'],
      ['labels','Маркировка','▤'],
      ['spec','Спецификация','☰'],
      ['estimate','Смета','₽'],
      ['docs','Документация','▥'],
      ['compare','Сравнение производителей','⇄'],
      ['engineering','Инженерные расчёты','ƒ'],
      ['assistant','AI-ассистент','✦'],
      ['manual','Мануал','?'],
    ];
    for (const [key, label, icon] of tabDefs) {
      const b = h('button', 'ep-tab');
      b.type = 'button';
      b.dataset.tab = key;
      b.setAttribute('role','tab');
      b.setAttribute('aria-selected', String(key === 'visual'));
      b.append(h('span','ep-tab-icon',icon), h('span','',label));
      tabs.append(b);
    }

    // --- Рабочая область
    const body = h('div', 'ep-body');
    const left = h('aside', 'ep-left');
    const center = h('div', 'ep-center');
    const rightPanel = h('aside', 'ep-right');
    body.append(left, center, rightPanel);

    const leftHead = h('div', 'ep-panel-head');
    leftHead.append(h('h2', '', 'Библиотека оборудования'), mk('⇱', {ep:'left'}, 'Свернуть', 'icon'));
    const side = root.querySelector('.editor-side');
    left.append(leftHead);
    if (side) left.append(side);

    const rightHead = h('div', 'ep-panel-head');
    rightHead.append(h('h2', '', 'Свойства'), mk('⇲', {ep:'right'}, 'Свернуть', 'icon'));
    const inspector = root.querySelector('.inspector');
    const objectHead = h('div', 'ep-object-head');
    objectHead.append(h('b','','Объект не выбран'), h('span','','Щёлкните аппарат, провод или щит на поле'));
    const rightBody = h('div', 'ep-panel-body');
    if (inspector) rightBody.append(objectHead, inspector);
    rightPanel.append(rightHead, rightBody);

    const resizerLeft = h('button', 'ep-resizer right');
    resizerLeft.type = 'button'; resizerLeft.setAttribute('aria-label','Изменить ширину библиотеки');
    const resizerRight = h('button', 'ep-resizer left');
    resizerRight.type = 'button'; resizerRight.setAttribute('aria-label','Изменить ширину свойств');
    left.append(resizerLeft); rightPanel.append(resizerRight);

    // Второстепенные кнопки панели щита скрываются на телефоне.
    for (const key of ['boards','board-add','board-dup','board-edit','board-del','board-connect','overlap-scheme','expand-all','collapse-all']) {
      root.querySelector('[data-act="' + key + '"]')?.classList.add('ep-adv');
    }

    // --- Представления
    const views = h('div', 'ep-views');
    views.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0';
    const defs = {
      canvas:['Визуальный редактор','Физическая компоновка, коммутация и однолинейная схема щита'],
      loads:['Расчёты','Нагрузки, токи линий, распределение по фазам и предварительный подбор'],
      supply:['Схема электроснабжения','Источник, щиты, кабели, жилы, шины N и PE и проверка защитной цепи'],
      labels:['Маркировка','Аппараты, клеммы, проводники, линии и предупреждающие надписи'],
      docs:['Документация','Паспорта, журнал соединений, статус готовности и печать проекта'],
      spec:['Спецификация','Оборудование и журнал соединений'],
      estimate:['Смета','Стоимость оборудования с ручной правкой цен'],
      compare:['Сравнение производителей','Альтернативы по характеристикам, размерам и цене'],
      engineering:['Инженерные расчёты','КЗ, селективность, нагрев и проверки линий'],
      assistant:['AI-ассистент','Помощник по данным текущего проекта'],
      manual:['Мануал','Статьи руководства и обучение'],
    };
    const nodes = {};
    for (const [key, [title, sub]] of Object.entries(defs)) {
      const view = h('section', 'ep-view');
      view.dataset.view = key;
      const headRow = h('div', 'ep-view-head');
      const titleBox = h('div');
      titleBox.append(h('h2','',title), h('span','sub',sub));
      headRow.append(titleBox);
      const viewBody = h('div', 'ep-view-body');
      view.append(headRow, viewBody);
      views.append(view);
      nodes[key] = {view, head:headRow, body:viewBody};
    }
    // Холст
    const canvasCard = root.querySelector('.canvas-card');
    nodes.canvas.body.style.cssText = 'padding:0;display:flex;flex-direction:column;flex:1;min-height:0;max-width:none';
    const stage = h('div', 'ep-stage');
    if (canvasCard) stage.append(canvasCard);
    nodes.canvas.body.append(stage);
    nodes.canvas.view.style.overflow = 'hidden';
    nodes.canvas.view.classList.add('active');

    // Схемы — тот же холст, переключение режима.
    const schemeTools = h('div', 'group');
    schemeTools.style.marginLeft = 'auto';
    for (const [key, label] of [['layout','Компоновка'],['wiring','Коммутация'],['diagram','Однолинейная'],['scheme','Все щиты'],['mount','Физическая компоновка']]) {
      const b = h('button','',label); b.type='button'; b.dataset.act = key; b.dataset.epMode = key;
      if (key === 'layout') b.setAttribute('aria-pressed','true');
      schemeTools.append(b);
    }
    nodes.canvas.head.append(schemeTools);
    // Виджеты каталога и инструментов переносим в свой вид.
    const details = sel => root.querySelector(sel);
    const linesPanel = details('[data-lines-panel]');
    if (linesPanel) { linesPanel.open = true; nodes.loads.body.append(linesPanel); }
    const records = root.querySelector('.records');
    if (records) nodes.spec.body.append(records);
    for (const node of root.querySelectorAll('[data-calcs-panel], details')) {
      // Панели расчётов и проверок остаются в инспекторе, пока их не перенесли.
      void node;
    }
    const calcs = details('[data-calcs-panel]');
    const engineeringForms = [];
    for (const d of root.querySelectorAll('.inspector details')) {
      const text = d.querySelector('summary')?.textContent || '';
      if (/Инженерные проверки|Предварительные проверки|Предварительный проект|Добавить по перечню|Соединить порты/.test(text)) engineeringForms.push(d);
    }
    if (calcs) { calcs.open = true; nodes.engineering.body.append(calcs); }
    if (engineeringForms.length) {
      const wrap = h('div','ep-card-panel');
      wrap.append(h('h3','','Проверки и предварительный подбор'));
      for (const d of engineeringForms) wrap.append(d);
      nodes.engineering.body.append(wrap);
    }
    // Мануал
    nodes.manual.body.append(h('p','ep-note','Полное руководство открывается в отдельном окне и доступно с любого экрана.'));
    const manualLinks = h('div','ep-template');
    for (const [title, text, href] of [
      ['Руководство пользователя','Компоновка, каталог, документы и печать','/manual/'],
      ['Каталог оборудования','Поиск по артикулу и источникам','/#catalog'],
      ['Обучение на демо','Пошаговый тур по рабочему месту','/#demo/house?tour=1'],
    ]) {
      const a = h('a','button'); a.href = href; a.target = '_blank'; a.rel = 'noopener';
      a.append(h('b','',title), h('span','',text));
      manualLinks.append(a);
    }
    nodes.manual.body.append(manualLinks);

    center.append(views);
    shell.append(top, bars, tabs, body);

    head?.remove();
    // Старая панель режимов заменена верхней панелью ElectroPanel.
    // Кнопки остаются в DOM с обработчиками, но не дублируются на экране.
    for (const key of ['layout', 'wiring', 'diagram', 'scheme', 'mount']) {
      for (const stale of root.querySelectorAll('.canvas-tools [data-act="' + key + '"], .board-bar [data-act="' + key + '"]')) {
        stale.style.display = 'none';
        stale.setAttribute('tabindex', '-1');
        stale.setAttribute('aria-hidden', 'true');
      }
    }
    const specMode = root.querySelector('.canvas-tools [data-act="spec"]');
    if (specMode) specMode.style.display = 'none';

    // --- Вкладки и темы
    const show = key => {
      state.tab = key;
      for (const b of tabs.querySelectorAll('.ep-tab')) b.setAttribute('aria-selected', String(b.dataset.tab === key));
      // Вкладки «Визуальный редактор» и «Схемы и провода» показывают один холст.
      for (const [name, item] of Object.entries(nodes)) item.view.classList.toggle('active',
        name === key || (['schemes','visual','diagram'].includes(key) && name === 'canvas'));
      if (key === 'schemes') root.querySelector('[data-act="wiring"]')?.click();
      if (key === 'diagram') root.querySelector('[data-act="diagram"]')?.click();
      if (key === 'visual') root.querySelector('[data-act="layout"]')?.click();
      if (key === 'supply') renderSupply(root);
      if (key === 'docs' && !nodes.docs.body.childElementCount) renderDocs(root);
      if (key === 'manual') return;
      if (key === 'loads' || key === 'spec') {
        // Списки обновляются общим render() редактора.
        void 0;
      }
      if (key === 'labels' && !state.labels.length) refreshLabels(root);
    };
    tabs.addEventListener('click', event => {
      const b = event.target.closest('[data-tab]');
      if (b) show(b.dataset.tab);
    });

    shell.addEventListener('click', event => {
      const mode = event.target.closest('[data-ep-mode]');
      if (mode) {
        const act = root.querySelector('[data-act="' + mode.dataset.epMode + '"]');
        if (act) act.click();
        for (const b of nodes.canvas.head.querySelectorAll('[data-ep-mode]')) b.setAttribute('aria-pressed', String(b === mode));
      }
      const button = event.target.closest('[data-ep]');
      if (!button) return;
      const ep = button.dataset.ep;
      if (ep === 'theme') {
        state.prefs.theme = shell.dataset.theme === 'dark' ? 'light' : 'dark';
        write(prefsKey, state.prefs);
        applyPrefs(shell);
      }
      if (ep === 'fullscreen') {
        if (document.fullscreenElement) document.exitFullscreen?.();
        else shell.requestFullscreen?.().catch(() => shell.classList.toggle('ep-focus'));
      }
      if (ep === 'left') {
        if (matchMedia('(max-width:760px)').matches) {
          shell.classList.toggle('ep-show-left');
          shell.classList.remove('ep-show-right');
        } else shell.classList.toggle('ep-collapsed-left');
      }
      if (ep === 'right') {
        if (matchMedia('(max-width:1000px)').matches) {
          shell.classList.toggle('ep-show-right');
          shell.classList.remove('ep-show-left');
        } else shell.classList.toggle('ep-collapsed-right');
      }
      if (ep === 'account') location.href = '/#account';
      if (ep === 'admin') location.href = '/admin/';
      if (ep === 'manual') window.open('/manual/', '_blank', 'noopener');
      if (ep === 'feedback') {
        if (typeof StudioFeedback !== 'undefined') StudioFeedback.open();
        else alert('Модуль обратной связи не загружен. Обновите страницу.');
      }
      if (ep === 'share') root.querySelector('[data-act="share-menu"] summary')?.click();
      if (ep === 'templates') openTemplates(root);
      if (ep === 'package') openPackage(root);
    });

    // --- Изменяемая ширина панелей
    const drag = (which, resizer) => {
      resizer.addEventListener('pointerdown', event => {
        event.preventDefault();
        const startX = event.clientX;
        const start = which === 'left'
          ? left.getBoundingClientRect().width
          : rightPanel.getBoundingClientRect().width;
        const move = e => {
          const delta = which === 'left' ? e.clientX - startX : startX - e.clientX;
          const width = Math.max(which === 'left' ? 230 : 250, Math.min(440, start + delta));
          shell.style.setProperty(which === 'left' ? '--ep-left' : '--ep-right', width + 'px');
          state.prefs[which] = Math.round(width);
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          write(prefsKey, state.prefs);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up, {once:true});
      });
    };
    drag('left', resizerLeft);
    drag('right', resizerRight);

    applyPrefs(shell);
    // Кнопка админ-панели появляется только при доступе.
    // В публичной статической сборке сервера нет: кнопка панели не нужна.
    if (!window.REIKA_STATIC) fetch('/api/auth/me', {credentials:'same-origin'}).then(r => r.ok ? r.json() : null).then(data => {
      const role = data?.user?.role;
      if (role === 'owner' || role === 'admin') {
        const b = h('button', 'hide-sm', 'Админ-панель');
        b.type = 'button'; b.dataset.ep = 'admin';
        right.append(b);
      }
    }).catch(() => {});

    state.nodes = nodes;
    state.shell = shell;
    return {shell, top, tabs, body, left, center, right: rightPanel, views, nodes, show};
  }

  // ---------- Диалоги: шаблоны и пакет ----------
  function dialog(root, title) {
    for (const old of document.querySelectorAll('dialog.ep-dialog')) old.remove();
    const d = h('dialog', 'ep-dialog');
    const head = h('div', 'ep-dialog-head');
    head.append(h('h2', '', title));
    const close = h('button', 'ghost', '✕');
    close.type = 'button'; close.setAttribute('aria-label','Закрыть');
    close.onclick = () => { d.close(); d.remove(); };
    head.append(close);
    const body = h('div', 'ep-dialog-body');
    const foot = h('div', 'ep-dialog-foot');
    d.append(head, body, foot);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', e => { if (e.target === d) { d.close(); d.remove(); } });
    (state.shell || root).append(d);
    return {dialog:d, body, foot};
  }

  function templateProject(demo) {
    const M = model();
    return M.validate({...demo.project, id: demo.project.id || 'board-1'});
  }

  function openTemplates(root) {
    const {dialog:d, body, foot} = dialog(root, 'Шаблоны проектов');
    body.append(h('p','ep-note','Шаблон заменяет текущий проект целиком. Сохраните изменения или выгрузите JSON перед применением.'));
    const grid = h('div','ep-template');
    const demos = model().demos();
    for (const demo of demos) {
      const b = h('button');
      b.type = 'button';
      b.append(h('b','',demo.title), h('span','',demo.summary));
      b.onclick = () => {
        if (!confirm('Применить шаблон «' + demo.title + '»? Текущие правки будут заменены.')) return;
        try { state.api.commit(() => templateProject(demo), 'Применён шаблон: ' + demo.title); d.close(); }
        catch (error) { alert(error.message); }
      };
      grid.append(b);
    }
    body.append(grid);
  }

  function openPackage(root) {
    const {dialog:d, body, foot} = dialog(root, 'Пакет для клиента');
    body.append(h('p','ep-note','Отметьте документы комплекта. PDF собирает инженерный модуль проекта; наклейки печатаются из раздела «Наклейки».'));
    const saved = read('reika-client-package-v1', {});
    const grid = h('div','ep-check-grid');
    const items = [
      ['cover','Титульный лист'],['layout','Визуальная компоновка'],['scheme','Однолинейная схема'],
      ['wiring','Схема соединений'],['spec','Спецификация'],['estimate','Смета'],
      ['journal','Кабельный журнал'],['wires','Ведомость проводников'],['labels','Наклейки'],['engineering','Инженерный отчёт'],
    ];
    const boxes = {};
    for (const [key, label] of items) {
      const lab = h('label','ep-check');
      const box = h('input'); box.type = 'checkbox'; box.checked = saved[key] !== false;
      boxes[key] = box;
      lab.append(box, document.createTextNode(label));
      grid.append(lab);
    }
    body.append(grid);
    const fields = h('div','ep-field-grid');
    const values = {organization:saved.organization || '', object:saved.object || '', designer:saved.designer || '', customer:saved.customer || ''};
    for (const [key, label] of [['organization','Организация'],['object','Объект'],['designer','Проектировщик'],['customer','Заказчик']]) {
      const lab = h('label',''); const input = h('input'); input.value = values[key]; input.name = key;
      lab.append(document.createTextNode(label), input); fields.append(lab);
    }
    body.append(fields);
    const status = h('p','fine'); body.append(status);
    const savePrefs = () => {
      const next = {...saved, organization:fields.querySelector('[name=organization]').value,
        object:fields.querySelector('[name=object]').value,
        designer:fields.querySelector('[name=designer]').value,
        customer:fields.querySelector('[name=customer]').value};
      for (const [key, box] of Object.entries(boxes)) next[key] = box.checked;
      write('reika-client-package-v1', next);
      return next;
    };
    const pdf = h('button','primary','Скачать PDF проекта'); pdf.type='button';
    pdf.onclick = () => { savePrefs(); status.textContent = 'Формирование PDF…'; root.querySelector('[data-act="pdf-full"]')?.click(); };
    const csv = h('button','','Спецификация CSV'); csv.type='button';
    csv.onclick = () => { savePrefs(); root.querySelector('[data-act="csv"]')?.click(); };
    const wire = h('button','','Журнал проводов CSV'); wire.type='button';
    wire.onclick = () => { savePrefs(); root.querySelector('[data-act="schedule-csv"]')?.click(); };
    const labels = h('button','','Наклейки'); labels.type='button';
    labels.onclick = () => { savePrefs(); d.close(); state.tab = 'labels'; showTab('labels'); };
    foot.append(csv, wire, labels, pdf);
    d.showModal();
  }

  // ---------- Наклейки ----------
  const labelSheets = {
    '70x37':{cols:3, rows:8, w:70, h:37},
    '70x30':{cols:3, rows:9, w:70, h:30},
    '105x48':{cols:2, rows:5, w:105, h:48},
    '50x25':{cols:4, rows:10, w:50, h:25},
  };

  function refreshLabels(root) {
    const M = model();
    const project = state.api?.project();
    if (!project || !M) return;
    const items = [];
    const board = M.boardOf(project, project.id) || project;
    for (const device of board.devices || []) {
      const part = M.catalog.devices[device.part] || {};
      items.push({kind:'device', title:device.tag, sub:[part.name, part.rating].filter(Boolean).join(' · '), foot:[device.label, part.sku].filter(Boolean).join(' · '), pic:'⚡'});
    }
    for (const link of board.links || []) {
      items.push({kind:'wire', title:link.tag, sub:[link.phase, link.section ? link.section + ' мм²' : ''].filter(Boolean).join(' · '), foot:link.mark || 'Проводник', pic:'⌁'});
    }
    for (const line of board.lines || []) {
      items.push({kind:'line', title:line.name, sub:line.power + ' Вт · ' + line.voltage + ' В', foot:line.cable?.mark || '', pic:'⌂'});
    }
    for (const other of M.allBoards(project)) {
      items.push({kind:'board', title:other.designation, sub:other.title, foot:other.location || '', pic:'▥'});
    }
    for (const fault of M.protectiveFaults(project)) {
      items.push({kind:'warn', title:'Не для монтажа', sub:fault.boardTitle + ' · ' + fault.tag, foot:'PE/PEN на контакте ' + fault.pin, pic:'⚠'});
    }
    items.push({kind:'warn', title:'Эскиз', sub:'Не для монтажа', foot:'Проверьте документацию', pic:'!'});
    state.labels = items;
    renderLabels(root);
  }

  function renderLabels(root) {
    const nodes = state.nodes;
    if (!nodes) return;
    const panel = h('div');
    const toolbar = h('div','ep-labels-toolbar');
    const mk = (label, control) => { const l = h('label'); l.append(document.createTextNode(label), control); return l; };
    const sheet = h('select');
    for (const [key, s] of Object.entries(labelSheets)) sheet.append(new Option('A4 · ' + s.cols + '×' + s.rows + ' · ' + s.w + '×' + s.h + ' мм', key));
    const kind = h('select');
    for (const [key, label] of [['all','Все маркировки'],['device','Аппараты'],['wire','Проводники'],['line','Линии'],['board','Щиты'],['warn','Предупреждения']]) kind.append(new Option(label, key));
    const size = h('input'); size.type='number'; size.min='8'; size.max='24'; size.value='13';
    const color = h('input'); color.type='color'; color.value='#111111';
    const icon = h('input'); icon.type='checkbox'; icon.checked = true;
    toolbar.append(mk('Лист', sheet), mk('Маркировка', kind), mk('Кегль', size), mk('Цвет', color), mk('Пиктограммы', icon));
    panel.append(toolbar);
    const sheetBox = h('div','ep-labels-sheet');
    panel.append(sheetBox);
    const actions = h('div','group');
    actions.style.marginTop = '10px';
    const print = h('button','primary','Печать листа'); print.type='button';
    const csv = h('button','','Список CSV'); csv.type='button';
    actions.append(print, csv,
      (() => { const b = h('button','','Обновить из проекта'); b.type='button'; b.onclick=() => refreshLabels(root); return b; })());
    panel.append(actions);
    panel.append(h('p','ep-note','Текст наклейки можно править прямо на листе. Печать — на A4 или самоклеящихся листах выбранного формата.'));
    nodes.labels.body.replaceChildren(panel);

    const draw = () => {
      const conf = labelSheets[sheet.value];
      sheetBox.style.gridTemplateColumns = 'repeat(' + conf.cols + ', minmax(0,1fr))';
      sheetBox.replaceChildren();
      const visible = state.labels.filter(item => kind.value === 'all' || item.kind === kind.value);
      for (const item of visible) {
        const card = h('div','ep-label');
        card.dataset.kind = item.kind;
        card.contentEditable = 'true';
        card.title = 'Правьте текст прямо здесь';
        const l1 = h('div','l1', (icon.checked ? item.pic + '  ' : '') + item.title);
        l1.style.fontSize = (Number(size.value) || 13) + 'px';
        l1.style.color = color.value;
        card.append(l1, h('div','l2',item.sub), h('div','l3',item.foot));
        sheetBox.append(card);
      }
      if (!visible.length) sheetBox.append(h('p','fine','Нет маркировок этого типа в проекте.'));
    };
    for (const control of [sheet, kind, size, color, icon]) control.onchange = draw;
    draw();

    print.onclick = () => {
      const conf = labelSheets[sheet.value];
      const holder = h('div','ep-print-labels');
      const page = h('div','sheet');
      page.style.gridTemplateColumns = 'repeat(' + conf.cols + ', ' + conf.w + 'mm)';
      page.style.gap = '3mm';
      for (const card of sheetBox.querySelectorAll('.ep-label')) {
        const copy = card.cloneNode(true);
        copy.removeAttribute('contenteditable');
        copy.style.width = conf.w + 'mm';
        copy.style.height = conf.h + 'mm';
        page.append(copy);
      }
      holder.append(page);
      document.body.append(holder);
      document.body.classList.add('ep-printing');
      window.print();
      setTimeout(() => { document.body.classList.remove('ep-printing'); holder.remove(); }, 300);
    };
    csv.onclick = () => {
      const rows = [['Тип','Строка 1','Строка 2','Строка 3']];
      for (const card of sheetBox.querySelectorAll('.ep-label')) {
        rows.push([card.dataset.kind, ...[...card.querySelectorAll('div')].map(d => d.textContent.trim())]);
      }
      const text = '\ufeff' + rows.map(row => row.map(cell => '"' + String(cell).replace(/"/g,'""') + '"').join(';')).join('\r\n');
      const url = URL.createObjectURL(new Blob([text], {type:'text/csv'}));
      const a = h('a'); a.href = url; a.download = 'reika-labels.csv'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }

  // ---------- Смета ----------
  function priceRow(item) {
    const key = item.sku || item.part || item.name;
    const saved = state.prices[key] || {};
    return {key, price:Number(saved.price) || 0, source:saved.source || '', date:saved.date || ''};
  }

  function estimateItems() {
    const M = model();
    const project = state.api?.project();
    if (!M || !project) return [];
    const map = new Map();
    for (const board of M.allBoards(project)) {
      for (const device of board.devices || []) {
        const part = M.catalog.devices[device.part] || {};
        const key = device.part;
        if (!map.has(key)) map.set(key, {key, part, name:part.name, brand:part.brand || '', sku:part.sku || '', width:part.width || 0, rating:part.rating || '', qty:0, boards:new Set()});
        const row = map.get(key); row.qty++; row.boards.add(board.designation || board.title);
      }
    }
    return [...map.values()].map(row => ({...row, boards:[...row.boards], ...priceRow({sku:row.sku, part:row.key, name:row.name})}));
  }

  function renderEstimate(root) {
    const nodes = state.nodes;
    if (!nodes) return;
    const items = estimateItems();
    const wrap = h('div');
    const stat = h('div','ep-stat-row');
    const total = items.reduce((sum, item) => sum + item.price * (item.qty || 1), 0);
    const defined = items.filter(item => item.price > 0).length;
    stat.append(statCard(items.reduce((sum, i) => sum + i.qty, 0), 'Позиций в щитах'),
      statCard(items.length, 'Артикулов'),
      statCard(defined + ' / ' + items.length, 'Заполнено цен'),
      statCard(money(total), 'Итого', 'data-total'));
    wrap.append(stat);
    const box = h('div','ep-table-wrap');
    const table = h('table');
    const thead = h('thead');
    const hr = h('tr');
    for (const label of ['Производитель','Артикул','Наименование','Кол-во','Цена за ед.','Сумма','Источник цены','Обновлено']) hr.append(h('th','',label));
    thead.append(hr); table.append(thead);
    const tbody = h('tbody');
    for (const item of items) {
      const tr = h('tr');
      const price = h('input','ep-price'); price.type='number'; price.min='0'; price.step='0.01'; price.value = item.price || '';
      price.setAttribute('aria-label','Цена ' + (item.sku || item.name));
      const source = h('input'); source.value = item.source; source.placeholder='Поставщик или счёт'; source.style.width='120px';
      const date = h('input'); date.type='date'; date.value = item.date; date.style.width='120px';
      const sum = h('td','', item.price ? money(item.price * item.qty) : '—');
      const save = () => {
        state.prices[item.key] = {price:Number(price.value) || 0, source:source.value, date:date.value};
        write(priceKey, state.prices);
        renderEstimate(root);
      };
      for (const control of [price, source, date]) control.onchange = save;
      tr.append(h('td','',item.brand || '—'), h('td','',item.sku || '—'), h('td','',item.name || '—'),
        h('td','',String(item.qty)), (() => { const td = h('td'); td.append(price); return td; })(),
        sum, (() => { const td=h('td'); td.append(source); return td; })(), (() => { const td=h('td'); td.append(date); return td; })());
      tbody.append(tr);
    }
    table.append(tbody);
    box.append(table);
    if (!items.length) box.append(h('p','fine','В проекте нет аппаратов.'));
    wrap.append(box);
    const foot = h('div','ep-estimate-total');
    foot.append(document.createTextNode('Итого по смете'), (() => { const b = h('b','',money(total)); b.dataset.total='1'; return b; })());
    wrap.append(foot);
    wrap.append(h('p','ep-note','Цены вводит пользователь: источник и дата сохраняются вместе с ценой. Сервис не загружает прайсы поставщиков и не округляет стоимость.'));
    const actions = h('div','group'); actions.style.marginTop='10px';
    const csv = h('button','','Скачать смету CSV'); csv.type='button';
    csv.onclick = () => {
      const rows = [['Производитель','Артикул','Наименование','Кол-во','Цена','Сумма','Источник','Дата']];
      for (const item of items) rows.push([item.brand,item.sku,item.name,item.qty,item.price,!item.price?'':item.price*item.qty,item.source,item.date]);
      const text = '\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g,'""') + '"').join(';')).join('\r\n');
      const url = URL.createObjectURL(new Blob([text], {type:'text/csv'}));
      const a = h('a'); a.href = url; a.download = 'reika-estimate.csv'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    actions.append(csv);
    wrap.append(actions);
    nodes.estimate.body.replaceChildren(wrap);
  }

  // ---------- Сравнение производителей ----------
  function manufacturerList() {
    const M = model();
    const brands = new Set(Object.values(M.catalog.devices).map(part => part.brand).filter(Boolean));
    return [...brands].sort();
  }

  function renderCompare(root) {
    const nodes = state.nodes;
    const M = model();
    const project = state.api?.project();
    if (!nodes || !M || !project) return;
    const board = M.boardOf(project, project.id) || project;
    const devices = [...new Set((board.devices || []).map(d => d.part))];
    if (!state.compare && devices.length) state.compare = devices[0];
    const wrap = h('div');
    const bar = h('div','group');
    bar.style.marginBottom = '10px';
    const select = h('select');
    select.style.maxWidth = '420px';
    for (const key of devices) {
      const part = M.catalog.devices[key] || {};
      select.append(new Option([part.brand, part.sku, part.name].filter(Boolean).join(' · '), key));
    }
    select.value = state.compare || devices[0] || '';
    select.onchange = () => { state.compare = select.value; renderCompare(root); };
    bar.append(h('span','fine','Аппарат проекта:'), select);
    wrap.append(bar);
    const base = M.catalog.devices[select.value];
    if (!base) { wrap.append(h('p','fine','Добавьте аппараты в проект, чтобы подобрать альтернативы.')); nodes.compare.body.replaceChildren(wrap); return; }
    const basePrice = priceRow({sku:base.sku, part:select.value, name:base.name}).price;
    const candidates = Object.entries(M.catalog.devices)
      .filter(([key, part]) => key !== select.value && part.kind === base.kind)
      .map(([key, part]) => ({key, part, price:priceRow({sku:part.sku, part:key, name:part.name}).price}))
      .slice(0, 24);
    const head = h('div','ep-card-panel');
    head.append(h('h3','','Базовый аппарат'),
      h('p','', [base.brand, base.sku, base.name].filter(Boolean).join(' · ') + ' · ' + (base.rating || '—') + ' · ' + base.width + ' мод.' + (basePrice ? ' · ' + money(basePrice) : ' · цена не задана')));
    wrap.append(head);
    const box = h('div','ep-table-wrap');
    const table = h('table');
    const thead = h('thead'); const hr = h('tr');
    for (const label of ['Производитель','Модель','Артикул','Номинал','Полюса','Ширина','Кривая','Откл. способность','Цена','Совместимость']) hr.append(h('th','',label));
    thead.append(hr); table.append(thead);
    const tbody = h('tbody');
    for (const {part, price} of candidates) {
      const poles = (part.rating || '').match(/(\d)\s*P/)?.[1] || '';
      const curve = (part.rating || '').match(/[BCD]\d/)?.[0]?.charAt(0) || '';
      const baseCurve = (base.rating || '').match(/[BCD]\d/)?.[0]?.charAt(0) || '';
      const basePoles = (base.rating || '').match(/(\d)\s*P/)?.[1] || '';
      const same = part.kind === base.kind && (part.width === base.width) && poles === basePoles && curve === baseCurve;
      const tr = h('tr');
      tr.append(h('td','',part.brand || '—'), h('td','',part.name), h('td','',part.sku || '—'),
        h('td','',part.rating || '—'), h('td','',poles || '—'), h('td','',String(part.width)),
        h('td','',curve || '—'), h('td','',part.icn ? String(part.icn) + ' кА' : '—'),
        h('td','',price ? money(price) : '—'),
        (() => {
          const td = h('td');
          const badge = h('span','ep-verdict ' + (same ? 'same' : 'diff'), same ? 'Похожие параметры' : 'Требует проверки');
          td.append(badge);
          return td;
        })());
      tbody.append(tr);
    }
    table.append(tbody); box.append(table);
    wrap.append(box);
    wrap.append(h('p','ep-note','Совпадение номинального тока не делает аппараты взаимозаменяемыми. Проверяйте род аппарата, число полюсов, кривую, отключающую способность, габарит, клеммы, аксессуары и подтверждённые характеристики по паспорту.'));
    nodes.compare.body.replaceChildren(wrap);
  }

  // ---------- Ассистент ----------
  function projectFacts() {
    const M = model();
    const project = state.api?.project();
    if (!M || !project) return [];
    const facts = [];
    for (const board of M.allBoards(project)) {
      const rows = board.rows || [];
      const used = rows.map((_, index) => (board.devices || []).filter(d => d.row === index)
        .reduce((sum, d) => sum + (M.catalog.devices[d.part]?.width || 1), 0));
      const free = rows.map((size, index) => size - used[index]);
      facts.push({board, used, free});
    }
    return facts;
  }

  function answer(text) {
    const M = model();
    const project = state.api?.project();
    if (!M || !project) return {text:'Проект не загружен.'};
    const q = text.toLowerCase();
    if (/свобод|модул/.test(q)) {
      const lines = projectFacts().map(({board, free}) => board.designation + ': свободно ' + free.join(' / ') + ' мод. по рейкам');
      return {text:'Свободные модули по щитам:\n' + lines.join('\n')};
    }
    if (/добав.*щит|нов.*щит/.test(q)) {
      return {text:'Предлагаю добавить щит «Щит 2» с тремя рейками по 12 модулей. Изменение применится только после подтверждения.',
        apply:{label:'Добавить щит', run:() => M.addBoard(project, {})}};
    }
    if (/автомат|schneider|abb|iek|ekf|legrand|найди/.test(q)) {
      const terms = q.replace(/найди|покажи|автомат|schneider|electric|abb|iek|ekf|legrand|автоматы/g, ' ').trim().split(/\s+/).filter(Boolean);
      const found = Object.values(M.catalog.devices).filter(part => {
        const hay = [part.name, part.brand, part.sku, part.series, part.rating].join(' ').toLowerCase();
        return (/schneider/.test(q) ? part.brand === 'Schneider Electric' : true) && (/abb/.test(q) ? part.brand === 'ABB' : true) &&
          (/iek/.test(q) ? part.brand === 'IEK' : true) && (/ekf/.test(q) ? part.brand === 'EKF' : true) &&
          (/legrand/.test(q) ? /Legrand/.test(part.brand || '') : true) && terms.every(term => hay.includes(term));
      }).slice(0, 8);
      return {text: found.length
        ? 'Найдено в каталоге:\n' + found.map(part => '· ' + [part.brand, part.name, part.sku, part.rating].filter(Boolean).join(' · ')).join('\n')
        : 'По этому запросу в каталоге ничего нет. Уточните марку, серию или номинал.'};
    }
    if (/неподключ|свободн.*контакт/.test(q)) {
      const rows = [];
      for (const board of M.allBoards(project)) {
        for (const device of board.devices || []) {
          const part = M.catalog.devices[device.part];
          if (!part) continue;
          const linked = new Set((board.links || []).flatMap(link => [link.a, link.b]).filter(end => end.device === device.id).map(end => end.pin));
          const free = (part.pins || []).filter(pin => !linked.has(pin));
          if (free.length) rows.push(board.designation + ' · ' + device.tag + ': ' + free.join(', '));
        }
      }
      return {text: rows.length ? 'Контакты без соединений:\n' + rows.slice(0, 20).join('\n') : 'У всех аппаратов задействованы все контакты.'};
    }
    if (/предупрежд|ошибк|причин/.test(q)) {
      const faults = M.protectiveFaults(project);
      const lines = faults.length
        ? faults.map(f => '· ' + f.boardTitle + ' · ' + f.tag + ' · ' + f.pin + ': ' + f.core + ' на контакте аппарата')
        : ['Критичных ошибок защитного проводника нет.'];
      return {text:'Причины предупреждений:\n' + lines.join('\n') + '\n\nЭто проверка структуры, а не нормативный расчёт.'};
    }
    if (/наложен|пересеч/.test(q)) {
      if (typeof StudioOverlap === 'undefined') return {text:'Модуль проверки наложений не загружен.'};
      const result = StudioOverlap.solve(project);
      return {text: result.actions.length
        ? 'Найдены наложения. Предложение: ' + result.actions.join(' ') + '. Применится только после подтверждения.'
        : 'Критичных наложений нет. Предупреждений: ' + result.report.counts.warning + '. ' + result.report.text,
        ...(result.actions.length ? {apply:{label:'Развести наложения', run:() => result.board}} : {})};
    }
    if (/спецификац|ведомост|bom/.test(q)) {
      const rows = [];
      for (const board of M.allBoards(project)) {
        for (const part of M.bom(board)) rows.push([part.tags.join(', '), part.name, part.brand, part.sku, part.quantity].join(' · '));
      }
      return {text: rows.length ? 'Спецификация по щитам:\n' + rows.slice(0, 30).join('\n') : 'В проекте нет аппаратов.'};
    }
    if (/провер|статус|монтаж/.test(q)) {
      const status = M.documentStatus(project);
      return {text:'Статус документа: ' + status.label + '. ' + (status.reasons || []).join(' ')};
    }
    return {text:'Я работаю по данным проекта и умею: показать свободные модули, найти аппарат в каталоге, показать неподключённые контакты, объяснить предупреждения, найти наложения, подготовить спецификацию и добавить щит. Ответы не заменяют инженерный расчёт.'};
  }

  function renderAssistant(root) {
    const nodes = state.nodes;
    if (!nodes) return;
    const wrap = h('div','ep-assistant');
    const quick = h('div','ep-quick');
    for (const [label, text] of [
      ['Свободные модули','Покажи свободные модули'],
      ['Не подключены','Покажи неподключённые контакты'],
      ['Причина предупреждения','Найди причину предупреждения'],
      ['Наложения','Найди наложения на схеме'],
      ['Спецификация','Подготовь спецификацию'],
      ['Добавить щит','Добавь ещё один щит'],
    ]) {
      const b = h('button','',label); b.type='button';
      b.onclick = () => ask(text);
      quick.append(b);
    }
    const chat = h('div','ep-chat');
    const form = h('form','ep-assist-form');
    const input = h('input'); input.placeholder = 'Например: покажи свободные модули на щите'; input.maxLength = 500;
    const send = h('button','primary','Спросить'); send.type='submit';
    form.append(input, send);
    wrap.append(quick, chat, form);
    const note = h('p','ep-note','Ассистент отвечает по структуре текущего проекта. Это подсказки, а не нормативные расчёты. Платные AI-сервисы не подключены.');
    wrap.append(note);
    nodes.assistant.body.replaceChildren(wrap);

    function renderChat() {
      chat.replaceChildren();
      for (const msg of state.chat) {
        const bubble = h('div','ep-msg ' + msg.role, msg.text);
        if (msg.offer) {
          const box = h('div','ep-apply');
          const apply = h('button','primary','Применить'); apply.type='button';
          apply.onclick = () => {
            try {
              state.api.commit(() => msg.offer.run(), 'Изменение применено ассистентом: ' + msg.offer.label);
              state.chat.push({role:'bot', text:'Готово: ' + msg.offer.label + '. Проверьте результат на поле.'});
              renderChat();
            } catch (error) { state.chat.push({role:'bot', text:'Не удалось применить: ' + error.message}); renderChat(); }
          };
          const skip = h('button','','Отмена'); skip.type='button'; skip.onclick = () => { state.chat.push({role:'bot',text:'Отменено. Проект не изменён.'}); renderChat(); };
          box.append(apply, skip); bubble.append(box);
        }
        chat.append(bubble);
      }
      chat.scrollTop = chat.scrollHeight;
    }
    function ask(text) {
      if (!text.trim()) return;
      state.chat.push({role:'user', text:text.trim()});
      const result = answer(text);
      state.chat.push({role:'bot', text:result.text, offer:result.apply || null});
      renderChat();
    }
    form.onsubmit = e => { e.preventDefault(); ask(input.value); input.value=''; };
    if (!state.chat.length) state.chat.push({role:'bot', text:'Здравствуйте. Я вижу текущий проект: щиты, аппараты, связи и линии. Спросите о свободных модулях, предупреждениях или спецификации.'});
    renderChat();
  }

  // ---------- Нагрузки ----------
  function renderLoads(root) {
    const nodes = state.nodes;
    const M = model();
    const project = state.api?.project();
    if (!nodes || !M || !project) return;
    const summary = M.lineSummary(project);
    const wrap = h('div');
    const stat = h('div','ep-stat-row');
    stat.append(statCard(summary.count, 'Линий'), statCard(num(summary.installed) + ' Вт', 'Установленная мощность'),
      statCard(num(summary.current) + ' А', 'Суммарный ток'), statCard(project.supply ? (project.supply === 400 ? '3 × 400 В' : '230 В') : '—', 'Сеть'));
    wrap.append(stat);
    const balance = h('div','ep-card-panel');
    balance.append(h('h3','','Распределение по фазам'));
    const bt = h('table'); const bhead = h('thead'); const bhr = h('tr');
    for (const label of ['Фаза','Мощность, Вт','Доля']) bhr.append(h('th','',label));
    bhead.append(bhr); bt.append(bhead);
    const bbody = h('tbody');
    for (const row of summary.byPhase) {
      const share = summary.installed ? Math.round(row.power / summary.installed * 100) : 0;
      const tr = h('tr');
      tr.append(h('td','',row.phase), h('td','',num(row.power)), h('td','',share + ' %'));
      bbody.append(tr);
    }
    bt.append(bbody); balance.append(bt);
    if (project.supply === 400 && summary.byPhase.length === 3) {
      const powers = summary.byPhase.map(row => row.power);
      const max = Math.max(...powers), min = Math.min(...powers);
      if (max > 0) balance.append(h('p','ep-note','Неравномерность фаз: ' + Math.round((max - min) / max * 100) + ' %. ' + (max - min > 0.2 * max ? 'Распределите линии равномернее.' : 'В пределах 20 %.')));
    } else if (project.supply === 400) {
      balance.append(h('p','ep-note','У линий не указана фаза — распределение неполное. Укажите L1, L2 или L3 в форме линии.'));
    }
    wrap.append(balance);
    const table = h('div','ep-card-panel');
    table.append(h('h3','','Расчёт по линиям'));
    const box = h('div','ep-table-wrap');
    const t = h('table'); const thead = h('thead'); const hr = h('tr');
    for (const label of ['Линия','Потребитель','Мощность','Фаза','Ток, А','Кабель','Сечение','Длина','Статус']) hr.append(h('th','',label));
    thead.append(hr); t.append(thead);
    const tb = h('tbody');
    for (const line of project.lines || []) {
      const amps = M.lineCurrent(line);
      const tr = h('tr');
      tr.append(h('td','',line.name), h('td','',line.consumer || '—'), h('td','',num(line.power) + ' Вт'),
        h('td','',line.phase || '—'), h('td','',num(amps)), h('td','',line.cable?.mark || '—'),
        h('td','',(line.cable?.section ?? '—') + ' мм²'), h('td','',line.length + ' м'),
        h('td','',line.device ? 'Аппарат указан' : 'Аппарат не указан'));
      tb.append(tr);
    }
    t.append(tb); box.append(t); table.append(box);
    if (!(project.lines || []).length) table.append(h('p','ep-note','Линий пока нет. Добавьте их в панели справа или в форме ниже.'));
    wrap.append(table);
    wrap.append(h('p','ep-note','Расчёт токов — по введённым данным. Коэффициенты спроса и нормативный выбор аппаратов выполняются инженером; сервис только предлагает проверку.'));
    nodes.loads.body.replaceChildren(wrap);
  }

  function statCard(value, label, attr) {
    const box = h('div','ep-stat');
    const b = h('b','', String(value)); if (attr) b.setAttribute(attr,'');
    box.append(b, h('span','',label));
    return box;
  }

  // Полнота технических данных: какие паспортные поля известны для карточки.
  // Поле считается заполненным только при наличии значения; выдуманных данных нет.
  const DATA_FIELDS = [
    ['наименование', part => part.name],
    ['производитель', part => part.brand],
    ['артикул', part => part.sku],
    ['серия', part => part.series || part.family],
    ['номинал', part => part.rating],
    ['полюса', part => part.poles || (String(part.rating || '').match(/(\d+)\s*P/) || [])[1]],
    ['ширина, мм', part => part.widthMm],
    ['высота, мм', part => part.heightMm || (part.dims && part.dims.height)],
    ['глубина, мм', part => part.depthMm || (part.dims && part.dims.depth)],
    ['контакты', part => (part.pins || []).length],
    ['сечение клемм', part => part.terminalSection],
    ['жёсткий проводник', part => part.terminalSections?.rigid],
    ['гибкий проводник', part => part.terminalSections?.flexible],
    ['проводник с наконечником НШВИ', part => part.terminalSections?.ferrule],
    ['два проводника с двойным наконечником', part => part.terminalSections?.ferruleDouble],
    ['два проводника без наконечника', part => part.terminalSections?.twin?.rigid || part.terminalSections?.twin?.flexible],
    ['материал проводника', part => part.terminalMaterial],
    ['проводников в клемме', part => part.conductorsPerTerminal],
    ['момент затяжки', part => part.torque],
    ['длина зачистки', part => part.stripLength],
    ['тип клеммы', part => part.terminalType],
    ['соединительная шина', part => part.busbar],
    ['рабочая температура', part => part.temperatures?.operation],
    ['отключающая способность', part => part.icn],
    ['источник паспорта', part => part.source],
  ];
  // Значение подтверждённого паспортного поля из карточки аппарата.
  const sectionText = list => Array.isArray(list) && list.length === 2
    ? num(list[0]) + '–' + num(list[1]) + ' мм²' : 'Нет данных';
  function completeness(part) {
    const have = [];
    const missing = [];
    for (const [label, read] of DATA_FIELDS) {
      let known = false;
      try { known = !!read(part || {}); } catch { known = false; }
      (known ? have : missing).push(label);
    }
    return {have:have.length, all:DATA_FIELDS.length, missing,
      percent:Math.round(have.length / DATA_FIELDS.length * 100)};
  }

  // Карточка паспорта выбранного объекта: только подтверждённые поля.
  function propertyCard(selected, project) {
    const M = model();
    const part = M?.catalog.devices[selected.part] || {};
    const links = (project?.links || []).filter(link => link.a.device === selected.id || link.b.device === selected.id);
    const terminals = Array.isArray(selected.terminals) ? selected.terminals : [];
    const poles = part.poles || (String(part.rating || '').match(/(\d+)\s*P/) || [])[1] || '';
    const width = part.widthMm ? num(part.widthMm) : (part.width ? num(part.width * 17.5) : '');
    const height = part.heightMm ? num(part.heightMm) : (part.dims?.height ? num(part.dims.height) : '90');
    const depth = part.depthMm ? num(part.depthMm) : (part.dims?.depth ? num(part.dims.depth) : '');
    const dims = width ? width + ' × ' + height + (depth ? ' × ' + depth : '') + ' мм' + (part.widthMm ? '' : ' (по модулям)') : '—';
    const status = {documented:'данные производителя', template:'шаблон, требует проверки', rounded:'округлено', imported:'каталог, нет паспорта', user:'своё оборудование'}[part.status] || 'не указан';
    const contactText = (part.pins || []).length ? part.pins.join(', ') + ' · ' + ((part.pinStatus === 'schematic') ? 'условные порты' : 'клеммы по паспорту') : '—';
    const dl = h('dl','ep-fields');
    const row = (label, value, href) => {
      const dt = h('dt','',label);
      const dd = h('dd');
      if (href && value) {
        const a = h('a','',value); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
        dd.append(a);
      } else dd.textContent = value || 'Нет данных';
      dl.append(dt, dd);
    };
    row('Производитель', part.brand);
    row('Серия', part.series || part.family);
    row('Артикул', part.sku);
    row('Назначение', part.name);
    row('Номинальный ток / характеристика', part.rating);
    row('Количество полюсов', poles);
    row('Габариты (Ш × В × Г)', dims);
    row('Контакты', contactText);
    row('Подключённые проводники', links.length ? links.map(link => {
      const other = link.a.device === selected.id ? link.b : link.a;
      const device = (project.devices || []).find(item => item.id === other.device);
      return link.tag + ' → ' + (device ? device.tag : 'другой щит') + ' · ' + other.pin;
    }).join('; ') : 'нет');
    row('Сечение проводников', links.length ? [...new Set(links.map(link => link.section ? link.section + ' мм²' : 'не задано'))].join(', ') : '—');
    if (terminals.length) row('Паспорт клемм', terminals.map(item => item.pin + (item.section ? ': ' + item.section + ' мм²' : '')).join(', '));
    // Монтажные данные клеммы: только из паспорта артикула.
    row('Жёсткий проводник', sectionText(part.terminalSections?.rigid));
    row('Гибкий проводник', sectionText(part.terminalSections?.flexible));
    row('С наконечником', sectionText(part.terminalSections?.ferrule));
    row('Момент затяжки', part.torque ? num(part.torque) + ' Н·м' : '');
    row('Длина зачистки', part.stripLength ? num(part.stripLength) + ' мм' : '');
    row('Тип клеммы', part.terminalType);
    row('Соединительная шина', part.busbar === true ? 'допустима' : part.busbar === false ? 'не предусмотрена' : '');
    row('Рабочая температура', part.temperatures?.operation);
    // Проверка коммутации: несовместимость с клеммой и невозможность проверки.
    const checks = (M && M.connectionChecks ? M.connectionChecks({...project,
      devices:(project.devices || []).filter(item => item.id === selected.id)}) : [])
      .filter(item => item.tag === selected.tag);
    const checkText = [...new Set(checks.map(item =>
      M.connections.textOf(item) + ' · ' + item.link + ' · ' + item.pin +
      (item.text ? ': ' + item.text : '')))];
    row('Проверка клемм', checkText.length ? checkText.join(' ') : 'Соединений нет: проверка клемм не выполнялась');
    row('Источник данных', status);
    const done = completeness(part);
    row('Полнота технических данных', done.have + ' из ' + done.all + ' · ' + done.percent + ' %');
    const bar = h('div', 'ep-complete');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', 'Заполнено ' + done.percent + ' % технических данных');
    const fill = h('i', done.percent >= 75 ? 'high' : done.percent >= 40 ? 'mid' : 'low');
    fill.style.width = done.percent + '%';
    bar.append(fill);
    const doneValue = h('dd', 'ep-complete-row');
    doneValue.append(bar, h('small', '', done.missing.length
      ? 'не хватает: ' + done.missing.join(', ')
      : 'все поля заполнены'));
    dl.append(h('dt', '', 'Заполнено'), doneValue);
    row('Паспорт оборудования', part.source ? 'Открыть документ' : '', part.source);
    return dl;
  }

  function renderDocs(root) {
    const nodes = state.nodes;
    if (!nodes?.docs) return;
    const project = state.project || null;
    const box = h('div','ep-card-panel');
    box.append(h('h3','','Документы проекта'));
    box.append(h('p','ep-note', model()?.documentStatus && project ? model().documentStatus(project) : 'Откройте проект, чтобы получить статус документации.'));
    const list = h('div','ep-template');
    for (const [title, text, act] of [
      ['Пакет PDF', 'Титул, схемы, спецификация и журнал соединений.', 'pdf-full'],
      ['Печать', 'Печать текущего листа или сохранение в PDF браузером.', 'print'],
      ['Журнал проводов CSV', 'Маркировка, аппараты, клеммы и сечения.', 'schedule-csv'],
      ['Маркировка', 'Наклейки на аппараты и клеммы.', 'labels'],
    ]) {
      const card = h('article','ep-tpl');
      card.append(h('b','',title), h('span','',text));
      const b = h('button','', 'Открыть'); b.type = 'button';
      b.onclick = () => {
        if (act === 'labels') return showTab('labels');
        root.querySelector('[data-act="' + act + '"]')?.click();
      };
      card.append(b);
      list.append(card);
    }
    box.append(list);
    nodes.docs.body.replaceChildren(box);
  }

  // Наведение меняет только карточку, не выбранный объект, форму или проект.
  function updateObjectHead(root, project, preview) {
    const objectHead = root.querySelector('.ep-object-head');
    if (!objectHead || !state.api) return;
    const transient = objectHead.querySelector('.ep-object-hover');
    const current = objectHead.querySelector('.ep-object-current');
    if (preview) {
      const part = model()?.catalog.devices[preview.part] || {};
      const box = transient || h('div','ep-object-hover');
      const head = h('div','ep-object-hover-head');
      head.append(h('span','ep-preview-label','Предпросмотр аппарата'),
        h('b','',preview.tag+' · '+preview.label),
        h('span','',[part.brand,part.sku,part.rating].filter(Boolean).join(' · ') || part.name || 'Нет данных'),
        h('span','',part.width ? part.width+' мод. · Рейка '+(preview.row+1) : 'Рейка '+(preview.row+1)));
      const more = h('details','ep-object-passport');
      more.open = true;
      more.append(h('summary','','Характеристики, подключения и замечания'),propertyCard(preview,project));
      box.replaceChildren(head,more);
      box.dataset.previewDevice = preview.id;
      if (current) current.hidden = true;
      if (!transient) objectHead.prepend(box);
      return;
    }
    transient?.remove();
    if (current) current.hidden = false;
    if (preview===null) return;
    const selected = state.api.selected?.();
    const box = h('div','ep-object-current');
    if (selected) {
      const part = model().catalog.devices[selected.part] || {};
      const head = h('div','ep-object');
      head.append(h('b','',selected.tag || 'Аппарат'), h('span','',[part.brand,part.sku,part.rating].filter(Boolean).join(' · ') || part.name || ''));
      const more = h('details','ep-object-passport');
      more.open = current?.dataset.selectedDevice===selected.id && (current.querySelector('.ep-object-passport')?.open ?? false);
      more.append(h('summary','','Паспорт и подключения'),propertyCard(selected,project));
      box.dataset.selectedDevice = selected.id;
      box.append(head,more);
    } else {
      const supply = project?.supply ? (model().supplyNames[project.supply] || project.supply + ' В') : 'сеть не указана';
      box.append(h('b','',project?.title || 'Щит'), h('span','', (project?.rows || []).join(' × ') + ' мест · ' + supply));
    }
    objectHead.replaceChildren(box);
  }

  // ---------- Обновление после render() ----------
  function update(root, project) {
    if (!state.api) return;
    state.project = project;
    const nodes = state.nodes;
    if (!nodes) return;
    updateObjectHead(root,project);
    if (state.tab === 'supply') renderSupply(root);
    if (state.tab === 'docs') renderDocs(root);
    if (state.tab === 'loads') renderLoads(root);
    if (state.tab === 'estimate') renderEstimate(root);
    if (state.tab === 'compare') renderCompare(root);
    if (state.tab === 'labels') refreshLabels(root);
    if (state.tab === 'assistant') { /* чат сохраняется, обновлять не нужно */ }
    const spec = nodes.spec.body.querySelector('[data-spec-stats]');
    void spec;
  }

  // Переход с общей схемы к щиту: выбор щита в редакторе и вкладка «Визуальный редактор».
  function openBoard(root, id) {
    const select = root.querySelector('select[data-board]') || document.querySelector('select[data-board]');
    if (!select) return;
    select.value = id;
    select.dispatchEvent(new Event('change', {bubbles:true}));
    showTab('visual');
  }

  // Вкладка «Схема электроснабжения»: та же модель проекта, что у редактора.
  function renderSupply(root) {
    const M = model(), N = network();
    const body = state.nodes?.supply?.body;
    const project = state.api?.project?.();
    if (!M || !N || !body || !project) return;
    const P = typeof StudioProjectScheme !== 'undefined' ? StudioProjectScheme : null;
    body.replaceChildren();
    const card = h('div','ep-card-panel');
    card.append(h('h3','','Система заземления проекта'));
    const row = h('div','ep-field-grid');
    const label = h('label',''); label.append(document.createTextNode('Система'));
    const select = h('select');
    for (const [value, text] of [['','Не определена'], ...Object.keys(M.earthing).map(name => [name, name])]) {
      const option = h('option','',text); option.value = value; select.append(option);
    }
    select.value = project.earthingSystem || '';
    select.onchange = () => state.api.commit(pr => ({...pr, earthingSystem: select.value || undefined}),
      select.value ? 'Система заземления: ' + select.value + '.' : 'Система заземления не определена.');
    label.append(select); row.append(label); card.append(row);
    const info = N.systemInfo(project);
    card.append(h('p','ep-note', info
      ? info.rule + ' Нормативный источник: ' + info.source + '.'
      : 'Система не указана: проверить N, PE и PEN нельзя. Автоматически система не назначается.'));
    body.append(card);
    if (P) {
      const wrap = h('div','ep-card-panel');
      wrap.append(h('h3','','Источник, щиты и межщитовые кабели'));
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('role','img');
      svg.setAttribute('aria-label','Схема электроснабжения проекта');
      svg.style.cssText = 'width:100%;height:auto;min-height:420px;background:#fff;border:1px solid #d8e0e5;border-radius:10px';
      const target = document.createElementNS('http://www.w3.org/2000/svg','g');
      svg.append(target);
      const layout = P.draw(target, project, {});
      svg.setAttribute('viewBox', '0 0 ' + layout.width + ' ' + layout.height);
      svg.addEventListener('click', event => {
        const cable = event.target.closest('[data-ps-link]');
        if (cable) {
          const found = (project.boardLinks || []).find(item => item.id === cable.dataset.psLink);
          if (found) { openBoard(root, found.from.board); return; }
        }
        const box = event.target.closest('[data-ps-board]');
        if (box) openBoard(root, box.dataset.psBoard);
      });
      wrap.append(svg, h('p','ep-note','Щёлкните щит или кабель, чтобы открыть связанный щит в редакторе.'));
      body.append(wrap);
    }
    const boardsCard = h('div','ep-card-panel');
    boardsCard.append(h('h3','','Щиты'));
    const boards = h('table','ep-table');
    const bhead = h('tr');
    for (const title of ['Обозначение','Название','Сеть','Аппаратов','Входящих линий','Клеммник PE','']) bhead.append(h('th','',title));
    const bbody = h('tbody');
    for (const board of M.allBoards(project)) {
      const tr = h('tr');
      const pe = board.devices.find(device => /PE/.test(String((M.catalog.devices[device.part]||{}).name)));
      tr.append(h('td','',board.designation || board.title), h('td','',board.title),
        h('td','',M.supplyNames[board.supply] || 'Не указана'), h('td','',String(board.devices.length)),
        h('td','',String((project.boardLinks || []).filter(link => link.to.board === board.id).length)),
        h('td','',pe ? pe.tag : 'Нет'));
      const td = h('td'); const button = h('button','button','Открыть');
      button.type = 'button'; button.onclick = () => openBoard(root, board.id); td.append(button); tr.append(td);
      bbody.append(tr);
    }
    boards.append(h('thead','', ''), bbody); boards.querySelector('thead').append(bhead);
    boardsCard.append(boards); body.append(boardsCard);
    const cablesCard = h('div','ep-card-panel');
    cablesCard.append(h('h3','','Межщитовые кабели и жилы'));
    const cables = h('table','ep-table');
    const chead = h('tr');
    for (const title of ['Марка','Откуда','Куда','Фаз','Кабель','Жилы','Сечения','Длина','Защитная жила','Проверка']) chead.append(h('th','',title));
    const cbody = h('tbody');
    for (const link of project.boardLinks || []) {
      const rows = N.linkCoreRows(project).filter(item => item.linkId === link.id);
      const cores = link.cores || [];
      const protective = cores.find(core => core.name === 'PE' || core.name === 'PEN');
      const bad = rows.filter(item => item.status === 'mismatch').length;
      const unknown = rows.filter(item => item.status === 'nodata').length;
      const text = !cores.length ? 'Жилы не определены' : bad ? 'Несовместимо: ' + bad : unknown ? 'Недостаточно данных' : 'Совместимо';
      const tr = h('tr');
      tr.append(h('td','',link.tag), h('td','',N.endpointLabel(project, link.from)),
        h('td','',N.endpointLabel(project, link.to)), h('td','',String(link.phases)),
        h('td','',link.cable.mark + ' ' + link.cable.cores + '×' + String(link.cable.section).replace('.', ',')),
        h('td','',cores.length ? cores.map(core => core.name).join(', ') : 'Не определены'),
        h('td','',cores.length ? cores.map(core => String(core.section ?? link.cable.section).replace('.', ',')).join(' / ') : '—'),
        h('td','',String(link.cable.length) + ' м'),
        h('td','',protective ? protective.name + ' ' + String(protective.section ?? link.cable.section).replace('.', ',') + ' мм²' : 'Нет'),
        h('td','',text));
      cbody.append(tr);
    }
    cables.append(h('thead'), cbody); cables.querySelector('thead').append(chead);
    cablesCard.append(cables);
    if (!(project.boardLinks || []).length) cablesCard.append(h('p','ep-note','Межщитовых связей нет.'));
    body.append(cablesCard);
    const checkCard = h('div','ep-card-panel');
    checkCard.append(h('h3','','Проверка защитной цепи PE'));
    const graph = N.peGraph(project);
    checkCard.append(h('p','ep-note', graph.connected
      ? 'Топологическая связь PE в модели есть. Физическая непрерывность прибором не проверялась.'
      : 'Топологическая связь PE не подтверждена: есть разрыв или жилы не определены.'));
    const list = h('ul','ep-issues');
    // Сначала критичные замечания: иначе ошибки тонут среди «нет данных».
    const rank = {critical:0, warning:1};
    const issues = N.verdict(project).issues
      .filter(item => /^pe|earthing|n-pe|core|bus|pen/.test(item.code))
      .sort((a,b) => (rank[a.level] ?? 2) - (rank[b.level] ?? 2));
    for (const issue of issues.slice(0, 12)) {
      const li = h('li','', (issue.level === 'critical' ? 'Критично: ' : 'Замечание: ') + issue.text);
      list.append(li);
    }
    if (issues.length > 12) list.append(h('li','','Ещё замечаний: ' + (issues.length - 12) + ' (сначала показаны критичные).'));
    if (!issues.length) list.append(h('li','','Ошибок защитной цепи не найдено.'));
    checkCard.append(list); body.append(checkCard);

    // Источник защитной цепи: без подтверждения он не считается доказанным.
    const sourceCard = h('div','ep-card-panel');
    sourceCard.append(h('h3','','Источник защитной цепи'));
    const source = N.protectiveSource(project);
    sourceCard.append(h('p','ep-note', source.valid
      ? (source.confirmed ? 'Подтверждён: ' : 'Не подтверждён: ') + source.message
      : source.message));
    if (source.valid && !source.confirmed) {
      const grid = h('div','ep-field-grid');
      const docInput = h('input');
      docInput.placeholder = 'Ссылка на документ или нормативный пункт';
      docInput.value = source.source || '';
      const byInput = h('input');
      byInput.placeholder = 'Кто подтвердил';
      const confirm = h('button','button','Подтвердить источник');
      confirm.type = 'button';
      confirm.onclick = () => {
        if (!docInput.value.trim() || !byInput.value.trim()) {
          alert('Укажите документ и исполнителя.'); return;
        }
        state.api.commit(pr => ({...pr, protectiveSource:{...pr.protectiveSource || {}, boardId:source.board.id,
          deviceId:source.device.id, pin:source.point.pin, confirmed:true,
          source:docInput.value.trim(), checkedAt:new Date().toISOString().slice(0, 10)}}),
          'Источник защитной цепи подтверждён: ' + source.board.designation + ' · ' + source.device.tag + '.');
      };
      grid.append(docInput, byInput, confirm);
      sourceCard.append(grid);
    } else if (source.valid) {
      sourceCard.append(h('p','ep-note','Документ: ' + (source.source || 'Не указан') +
        (source.checkedAt ? ' · ' + source.checkedAt : '') + '. Физическая непрерывность проверяется прибором.'));
    }
    body.append(sourceCard);

    // Секции шин N и PE: каждая секция — отдельная группа контактов.
    const busRows = N.busRows(project);
    if (busRows.length) {
      const busCard = h('div','ep-card-panel');
      busCard.append(h('h3','','Секции шин N и PE'));
      const busTable = h('table','ep-table');
      const busHead = h('tr');
      for (const title of ['Щит','Шина','Полюс','Контакт','Секция','Группа','Связи секций','Занято']) busHead.append(h('th','',title));
      const busBody = h('tbody');
      for (const item of busRows) {
        const tr = h('tr');
        tr.append(h('td','',item.board), h('td','',item.tag), h('td','',item.pole), h('td','',item.pin),
          h('td','',item.section + (item.sectionTitle ? ' · ' + item.sectionTitle : '')),
          h('td','',item.group), h('td','',(item.linked || []).join('; ') || 'Нет'),
          h('td','',String(item.used) + ' / ' + item.limit));
        busBody.append(tr);
      }
      busTable.append(h('thead'), busBody); busTable.querySelector('thead').append(busHead);
      busCard.append(busTable, h('p','ep-note','Секции не считаются соединёнными без явной перемычки. Независимые группы УЗО не объединяются.'));
      body.append(busCard);
    }

    // Точка разделения PEN: создаётся только по действию пользователя.
    const penCard = h('div','ep-card-panel');
    penCard.append(h('h3','','Разделение PEN'));
    const split = project.penSplit;
    if (split) {
      const at = N.endpointLabel(project, {board:split.at.boardId, device:split.at.deviceId, pin:split.at.pin});
      const point = ref => ref ? N.endpointLabel(project, {board:ref.boardId, device:ref.deviceId, pin:ref.pin}) : 'Не задана';
      penCard.append(h('p','', 'Точка разделения: ' + at), h('p','', 'Шина N: ' + point(split.nBar)),
        h('p','', 'Шина PE: ' + point(split.peBar)),
        h('p','ep-note','Исполнитель: ' + (split.declaredBy || 'Не указан') + '. Источник: ' + (split.source || 'Не указан') +
          '. Автоматически точка не создавалась.'));
      const remove = h('button','button danger','Удалить точку разделения');
      remove.type = 'button';
      remove.onclick = () => state.api.commit(pr => { const {penSplit, ...rest} = pr; return rest; },
        'Точка разделения PEN удалена. Топология жил не изменена.');
      penCard.append(remove);
    } else {
      const candidates = [];
      for (const board of M.allBoards(project)) {
        for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
          for (const connection of inlet.connections || []) {
            if (connection.core !== 'PEN') continue;
            const device = board.devices.find(item => item.id === connection.device);
            if (!device || N.poleOf(device.part) !== 'PE') continue;
            candidates.push({inlet, board, device, pin:connection.pin, link:null});
          }
        }
      }
      for (const link of project.boardLinks || []) {
        for (const core of link.cores || []) {
          if (core.name !== 'PEN') continue;
          const to = core.to || link.to;
          const board = M.allBoards(project).find(item => item.id === to.board);
          const device = board?.devices.find(item => item.id === to.device);
          if (!board || !device) continue;
          const pole = N.poleOf(device.part);
          if (pole !== 'PE' && pole !== 'PEN') continue;
          candidates.push({link, core, board, device, pin:to.pin});
        }
      }
      if (project.earthingSystem !== 'TN-C-S') {
        penCard.append(h('p','ep-note','Разделение PEN применимо в системе TN-C-S. Автоматически не создаётся.'));
      } else if (!candidates.length) {
        penCard.append(h('p','ep-note','Нет жилы PEN, которая заканчивается на клеммнике PE. Добавьте жилу и контакт.'));
      } else {
        const pick = h('select');
        candidates.forEach((candidate, index) => {
          const source = candidate.link ? 'Кабель ' + candidate.link.tag : 'Ввод ' + candidate.inlet.title;
          const option = h('option','',source + ' · PEN → ' + candidate.board.designation + ' · ' + candidate.device.tag);
          option.value = String(index); pick.append(option);
        });
        const nSelect = h('select');
        for (const board of M.allBoards(project)) {
          // Шина N должна быть в том же щите, где выполняют разделение PEN.
          if (board.id !== candidates[0].board.id) continue;
          for (const device of board.devices) {
            if ((M.catalog.devices[device.part] || {}).kind !== 'busbar' || N.poleOf(device.part) !== 'N') continue;
            const option = h('option','',board.designation + ' · ' + device.tag);
            option.value = board.id + '|' + device.id + '|' + (((M.catalog.devices[device.part] || {}).pins || [])[0] || 'P1');
            nSelect.append(option);
          }
        }
        const byInput = h('input'); byInput.placeholder = 'Кто выполнил разделение';
        const docInput = h('input'); docInput.placeholder = 'Нормативный источник или ссылка';
        const create = h('button','button','Создать точку разделения');
        create.type = 'button';
        create.onclick = () => {
          const candidate = candidates[Number(pick.value) || 0];
          const [boardId, deviceId, pin] = nSelect.value.split('|');
          if (!boardId || !candidate) { alert('Выберите кабель PEN и шину N.'); return; }
          state.api.commit(pr => ({...pr, penSplit:{id:'pen-' + Date.now().toString(36),
            ...(candidate.link ? {linkId:candidate.link.id} : {}),
            at:{boardId:candidate.board.id, deviceId:candidate.device.id, pin:candidate.pin},
            nBar:{boardId, deviceId, pin}, declaredBy:byInput.value.trim() || 'Не указан',
            source:docInput.value.trim() || 'Не указан', checkedAt:new Date().toISOString().slice(0, 10)}}),
            'Точка разделения PEN создана вручную.');
        };
        penCard.append(h('p','ep-note','Создание точки — ручное действие. Проверьте, что N и PE после разделения не объединяются.'),
          pick, nSelect, byInput, docInput, create);
      }
    }
    body.append(penCard);
  }

  function showTab(key) {
    const tab = document.querySelector('.ep-tab[data-tab="' + key + '"]');
    if (tab) tab.click();
  }

  function panels(root, api) {
    state.api = api;
    // Диалоги и виджеты.
    renderLoads(root);
    renderEstimate(root);
    renderCompare(root);
    renderAssistant(root);
    refreshLabels(root);
    const nodes = state.nodes;
    // Кнопки инструментов в шапке холста.
    const tools = nodes.canvas.head;
    const extra = h('div','group'); extra.style.marginLeft = 'auto';
    const mount3d = h('button','', '3D · этап 2');
    mount3d.type='button'; mount3d.disabled = true; mount3d.title = 'Интерактивный 3D-редактор — отдельный этап разработки. Статичные изображения его не заменяют.';
    extra.append(mount3d);
    tools.append(extra);
  }

  // Одна кнопка — одно действие: дубли в меню «⋯» убираются после привязки
  // обработчиков, иначе экранный диктор и тесты видят две кнопки «Сохранить».
  function dedupe(root) {
    const top = root.querySelector('.ep-top');
    if (!top) return;
    for (const act of ['new', 'import', 'save', 'undo', 'redo', 'dxf']) {
      const all = top.querySelectorAll('[data-act="' + act + '"]');
      if (all.length < 2) continue;
      const fresh = all[0], old = all[1];
      if (old.onclick) fresh.onclick = old.onclick;
      old.remove();
    }
  }

  return {chrome, panels, update, updateObjectHead, dedupe, showTab, state};
})();
