'use strict';

// Единое рабочее место щита: каталог слева, план в миллиметрах в центре,
// свойства справа, диагностика снизу. В одном окне — аппараты, монтажные
// элементы, кабельные каналы и проводники.
const StudioMountView = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const H = typeof module === 'undefined' ? StudioHardware : require('./hardware.js');
  const P = typeof module === 'undefined' ? StudioPlacement : require('./placement.js');
  const DR = typeof module === 'undefined' ? StudioDuctRoute : require('./ductroute.js');
  const TH = typeof module === 'undefined' ? StudioThermal : require('./thermal.js');
  const OV = typeof module === 'undefined' ? StudioOverlap : require('./overlap.js');
  const NS = 'http://www.w3.org/2000/svg';
  const colors = Object.freeze({'Рейки':'#d8e2df','Панели':'#e8e2d4','Каналы':'#dbe7ef','Шины':'#f0d9b0',
    'Клеммы':'#d9e8d4','Блоки':'#d6e0ee','Вводы':'#e7d6e4','Вентиляция':'#d4e8ea','Климат':'#f3d2c4',
    'Дверь':'#e0d9f0','Заглушки':'#e8e8e8','Крепления':'#e0e6e8'});
  const wireColors = Object.freeze({blue:'#2879cd',red:'#ca3f52',green:'#218165',gray:'#596875',orange:'#bf6b20',purple:'#815ac2'});
  const node = (tag, attrs = {}, text) => {
    const element = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const html = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const snap = (value, step) => Math.round(value / step) * step;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const idOf = prefix => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  // Сечения клеммы: диапазон из паспорта артикула или «Нет данных».
  const sectionsOf = list => Array.isArray(list) && list.length === 2
    ? String(list[0]).replace('.', ',') + '–' + String(list[1]).replace('.', ',') + ' мм²'
    : 'Нет данных';

  // Неподтверждённые характеристики аппарата: видны в свойствах и в документах.
  function unconfirmedOf(data) {
    if (!data) return [];
    const gaps = [];
    if (!(data.dims.height > 0)) gaps.push('высота');
    if (!(data.dims.depth > 0)) gaps.push('глубина');
    if (!(data.torque > 0)) gaps.push('момент затяжки');
    if (!(data.terminalSection > 0)) gaps.push('сечение клемм');
    if (!(data.stripLength > 0)) gaps.push('длина зачистки');
    if (data.terminalSections && !data.terminalSections.ferrule) gaps.push('сечение с наконечником');
    if (!(data.losses > 0)) gaps.push('тепловые потери');
    return gaps;
  }
  // Результат проверки обоих концов проводника по паспорту артикула.
  function wireCheckBlock(project, link) {
    const checks = (M.connectionChecks ? M.connectionChecks(project) : [])
      .filter(item => item.linkId === link.id);
    if (!checks.length) return '';
    const rows = checks.map(item => '<p class="fine">' + escape((item.end === 'a' ? 'Сторона A' : 'Сторона B') +
      ' · ' + item.tag + ' · ' + item.pin + ': ' + M.connections.textOf(item) +
      (item.text ? ' — ' + item.text : '')) + '</p>').join('');
    return '<h3>Проверка клемм</h3>' + rows;
  }

  function unconfirmedBlock(data) {
    const gaps = unconfirmedOf(data);
    return '<h3>Неподтверждённые характеристики</h3><p class="fine">' +
      (gaps.length ? escape(gaps.join(', ')) + '. Значения не подставлены и в расчёте не участвуют.'
        : 'Все монтажные поля подтверждены документом артикула.') + '</p>';
  }

  function open(input, options = {}) {
    let project = M.validate(input);
    let boardId = options.boardId || project.id;
    let selected = null;              // {kind, id}
    let multi = new Set();
    let grid = 5, snapRail = true, heat = false, full = false;
    let mode = 'technical';
    let historyStack = [], futureStack = [], rubber = null, menu = null;
    let tab = 'catalog';
    let caseKey = '';
    let manual = null;               // {linkId, points}
    let overlapReport = null;
    let message = '';
    let zoom = 1;

    const overlay = html('div', 'mount-overlay unified');
    overlay.innerHTML = `
      <div class="mount-window unified-window" role="dialog" aria-modal="true" aria-label="Рабочее место щита">
        <header class="mount-head unified-head">
          <div><p class="eyebrow">Рабочее место · план в миллиметрах</p><h2 data-mv-title></h2></div>
          <div class="group unified-tools">
            <button type="button" data-mv-all>Проложить все провода</button>
            <button type="button" data-mv-rebuild>Перестроить маршруты</button>
            <button type="button" data-mv-optimize>Оптимизировать трассы</button>
            <button type="button" data-mv-manual>Ручная прокладка</button>
            <button type="button" data-mv-lock>Зафиксировать маршрут</button>
            <button type="button" data-mv-fix>Исправить план</button>
            <button type="button" data-mv-overlap>Наложения схемы</button>
            <button type="button" data-mv-undo title="Отменить (Ctrl+Z)">↶</button>
            <button type="button" data-mv-redo title="Повторить (Ctrl+Shift+Z)">↷</button>
            <button type="button" data-mv-full>Полный экран</button>
            <button type="button" data-mv-close>Закрыть</button>
          </div>
        </header>
        <div class="unified-body">
          <aside class="unified-left" data-mv-left>
            <div class="panel-tabs" role="tablist">
              <button type="button" data-mv-tab="catalog" aria-pressed="true">Каталог</button>
              <button type="button" data-mv-tab="mount" aria-pressed="false">Монтаж</button>
              <button type="button" data-mv-tab="boards" aria-pressed="false">Щиты</button>
            </div>
            <div data-mv-pane="catalog">
              <label>Поиск<input type="search" data-mv-search placeholder="Название, артикул, бренд"></label>
              <label class="mount-check"><input type="checkbox" data-mv-f-complete> Полные характеристики</label>
              <label class="mount-check"><input type="checkbox" data-mv-f-dims> Подтверждённые габариты</label>
              <label class="mount-check"><input type="checkbox" data-mv-f-contacts> Координаты контактов</label>
              <label class="mount-check"><input type="checkbox" data-mv-f-image> Есть изображение</label>
              <label class="mount-check"><input type="checkbox" data-mv-f-sc> Данные для КЗ</label>
              <label class="mount-check"><input type="checkbox" data-mv-f-thermal> Данные для тепла</label>
              <p class="fine" data-mv-stats></p>
              <div class="catalog-list" data-mv-catalog></div>
            </div>
            <div data-mv-pane="mount" hidden>
              <label>Категория<select data-mv-category></select></label>
              <label>Элемент<select data-mv-type></select></label>
              <button type="button" data-mv-add>Добавить элемент</button>
              <p class="fine" data-mv-palette-note></p>
              <h3>Корпус</h3>
              <label>Модель<select data-mv-case-model></select></label>
              <p class="fine" data-mv-case-note></p>
              <form data-mv-case><div class="pair"><label>Ширина<input name="width" type="number" min="150" max="3000"></label>
                <label>Высота<input name="height" type="number" min="150" max="3000"></label></div>
              <div class="pair"><label>Глубина<input name="depth" type="number" min="60" max="1000"></label>
                <label>IP<select name="ip"><option>IP20</option><option>IP31</option><option>IP54</option><option>IP65</option></select></label></div>
              <label>Материал<select name="material"><option value="steel">Сталь</option><option value="stainless">Нержавеющая сталь</option><option value="plastic">Пластик</option><option value="polyester">Полиэстер</option></select></label>
              <label>Вентиляция<select name="ventilation"><option value="none">Нет</option><option value="passive">Пассивная</option><option value="forced">Принудительная</option></select></label>
              <label>Модель корпуса<input name="enclosure" maxlength="60" placeholder="Производитель и артикул"></label>
              <button>Применить корпус</button></form>
            </div>
            <div data-mv-pane="boards" hidden><div class="tree" data-mv-tree></div></div>
          </aside>
          <section class="unified-stage">
            <div class="stage-tools group">
              <label>Вид<select data-mv-mode>
                <option value="technical">Техническая компоновка</option>
                <option value="realistic">Лицевые панели</option>
                <option value="devices">Только аппараты</option>
                <option value="mounts">Только монтаж</option>
                <option value="wires">Только проводники</option>
                <option value="circuit">Выбранная цепь</option>
                <option value="heat">Карта нагрева</option>
              </select></label>
              <label>Сетка<select data-mv-grid><option value="1">1 мм</option><option value="5" selected>5 мм</option><option value="10">10 мм</option></select></label>
              <label class="mount-check"><input type="checkbox" data-mv-snap checked> К рейке</label>
              <label class="mount-check"><input type="checkbox" data-mv-heat> Карта нагрева</label>
              <button type="button" data-mv-zoom-out>−</button><button type="button" data-mv-zoom-in>+</button>
              <button type="button" data-mv-fit>Вписать</button>
              <label class="short">Запас, %<input type="number" data-mv-margin min="0" max="50" step="1"></label>
              <label class="short">Разделка, мм<input type="number" data-mv-reserve min="0" max="2000" step="10"></label>
            </div>
            <div class="stage-scroll"><svg data-mv-svg role="img" aria-label="План щита в миллиметрах"></svg></div>
            <p class="fine" data-mv-hint>Перетащите аппарат. Alt — без привязки к рейке. Рамка — групповой выбор. ПКМ — меню. R — поворот, Ctrl+Z — отмена.</p>
            <p class="mount-message" data-mv-message></p>
          </section>
          <aside class="unified-right" data-mv-right><div data-mv-props></div></aside>
        </div>
        <footer class="unified-bottom" data-mv-bottom>
          <div class="bottom-head"><h3>Диагностика</h3><button type="button" data-mv-collapse="bottom">Свернуть</button></div>
          <div class="bottom-body" data-mv-audit></div>
        </footer>
      </div>`;
    document.body.append(overlay);
    const q = key => overlay.querySelector('[data-mv-' + key + ']');
    const svg = q('svg');

    const boardOf = () => M.boardOf(project, boardId) || project;
    const caseOf = board => board.case || {width:600, height:800, depth:200, material:'steel', ip:'IP31', ventilation:'none'};

    function applyBoard(board) {
      const patch = {...board, id:board.id};
      project = M.editBoard(project, board.id, patch);
      if (options.onChange) options.onChange(project);
      render();
    }
    function applyProject(next, note) {
      const target = M.validate(next);
      if (JSON.stringify(target) !== JSON.stringify(project)) {
        historyStack.push(project);
        if (historyStack.length > 40) historyStack.shift();
        futureStack = [];
      }
      project = target;
      if (note) message = note;
      if (!M.boardOf(project, boardId)) boardId = project.id;
      if (options.onChange) options.onChange(project);
      render();
    }
    function fail(error) { message = error.message; render(); }

    function undo() {
      if (!historyStack.length) { message = 'Отменять нечего.'; return render(); }
      futureStack.push(project);
      project = historyStack.pop();
      selected = null; multi.clear(); overlapReport = null;
      message = 'Действие отменено.';
      if (options.onChange) options.onChange(project);
      render();
    }
    function redo() {
      if (!futureStack.length) { message = 'Повторять нечего.'; return render(); }
      historyStack.push(project);
      project = futureStack.pop();
      selected = null; multi.clear(); overlapReport = null;
      message = 'Действие повторено.';
      if (options.onChange) options.onChange(project);
      render();
    }

    function refreshRoute() {
      const board = boardOf();
      try { return DR.routeAll(board, {}); }
      catch (error) { return {routes:[], unresolved:[], fill:[], error:error.message}; }
    }

    // --- Левая панель ------------------------------------------------------
    function renderTabs() {
      for (const button of overlay.querySelectorAll('[data-mv-tab]'))
        button.setAttribute('aria-pressed', String(button.dataset.mvTab === tab));
      for (const pane of overlay.querySelectorAll('[data-mv-pane]'))
        pane.hidden = pane.dataset.mvPane !== tab;
    }

    function catalogFilters() {
      return {
        complete:q('f-complete').checked, dims:q('f-dims').checked,
        contacts:q('f-contacts').checked, image:q('f-image').checked,
        sc:q('f-sc').checked, thermal:q('f-thermal').checked,
      };
    }

    function renderCatalog() {
      const text = q('search').value.trim().toLowerCase();
      const filters = catalogFilters();
      const allowed = new Set(M.catalog.filterDevices(filters));
      const holder = q('catalog');
      holder.replaceChildren();
      const entries = Object.entries(M.catalog.devices).filter(([key, spec]) => {
        if (!allowed.has(key)) return false;
        if (!text) return true;
        return [spec.name, spec.brand, spec.sku, spec.rating].some(value =>
          String(value || '').toLowerCase().includes(text));
      });
      if (!entries.length) {
        holder.append(html('p', 'fine', 'Нет позиций с такими данными. Снимите фильтры.'));
        return;
      }
      const stats = M.catalog.fieldStats();
      q('stats').textContent = 'Всего ' + stats.total + '; полные характеристики — ' + stats.complete +
        ', габариты — ' + stats.dims + ', контакты — ' + stats.contacts + ', изображения — ' + stats.image + '.';
      for (const [key, spec] of entries.slice(0, 120)) {
        const data = M.catalog.engineeringOf(key);
        const card = html('div', 'catalog-card');
        const title = html('strong', '', spec.name);
        const meta = html('p', 'fine', [spec.brand, spec.sku].filter(Boolean).join(' · ') + ' · ' + spec.width + ' мод.');
        const tech = html('p', 'fine', [
          data.icn ? 'Icn ' + data.icn + ' кА' : 'Icn: Нет данных',
          data.dims.height ? data.dims.width + '×' + data.dims.height + '×' + data.dims.depth + ' мм' : 'габариты: Нет данных',
          data.torque ? 'момент ' + data.torque + ' Н·м' : 'момент: Нет данных',
        ].join(' · '));
        const add = html('button', 'small', 'Добавить на план');
        add.type = 'button';
        add.onclick = () => addDevice(key);
        card.append(title, meta, tech, add);
        holder.append(card);
      }
    }

    function renderPalette() {
      const categories = q('category');
      if (!categories.options.length) {
        const all = html('option', '', 'Все категории');
        all.value = '';
        categories.append(all);
        for (const category of H.categories) {
          const option = html('option', '', category);
          option.value = category;
          categories.append(option);
        }
      }
      fillTypes();
      const select = q('case-model');
      if (!select.options.length) {
        const custom = html('option', '', 'Свой размер');
        custom.value = '';
        select.append(custom);
        for (const item of H.enclosureList()) {
          const option = html('option', '', [item.brand, item.name, item.sku].filter(Boolean).join(' · '));
          option.value = item.key;
          select.append(option);
        }
        select.value = caseKey;
      }
    }

    function fillTypes() {
      const category = q('category').value;
      const select = q('type');
      if (select.dataset.category === (category || '*')) return;
      select.dataset.category = category || '*';
      select.replaceChildren();
      for (const item of H.list(category || null)) {
        const option = html('option', '', item.name + (item.typical ? ' · типовой' : ''));
        option.value = item.key;
        select.append(option);
      }
      const spec = H.types[select.value];
      q('palette-note').textContent = spec
        ? spec.w + '×' + spec.h + '×' + spec.d + ' мм' + (spec.source ? ' · ' + spec.source : '') +
          (spec.typical ? ' · типовой размер, уточните по паспорту' : '')
        : '';
    }

    function renderTree() {
      const holder = q('tree');
      holder.replaceChildren();
      for (const board of M.allBoards(project)) {
        const row = html('button', 'tree-row' + (board.id === boardId ? ' active' : ''));
        row.type = 'button';
        const box = caseOf(board);
        row.textContent = board.designation + ' · ' + board.title + ' · ' +
          (board.devices || []).length + ' ап. · ' + box.width + '×' + box.height;
        row.onclick = () => {
          boardId = board.id; selected = null; multi.clear(); overlapReport = null;
          render();
        };
        holder.append(row);
      }
    }

    function renderCaseNote() {
      const item = H.enclosureOf(q('case-model').value);
      if (!item) { q('case-note').textContent = 'Введите ширину, высоту и глубину вручную. Для размера по паспорту проверьте документ производителя.'; return; }
      q('case-note').textContent = [item.brand, item.name, item.sku].filter(Boolean).join(' · ') +
        ' · IP' + String(item.ip).replace(/^IP/, '') + ' · ' + (item.material === 'steel' ? 'сталь' : 'пластик') +
        ' · реек ' + item.dinCount +
        (item.dims ? ' · ' + item.dims.width + '×' + item.dims.height + '×' + item.dims.depth + ' мм по документу'
          : ' · размеры в документе не указаны — заполните вручную');
      if (item.doc) q('case-note').title = item.doc;
    }

    // --- План -------------------------------------------------------------
    function mmPoint(event) {
      const point = svg.createSVGPoint();
      point.x = event.clientX; point.y = event.clientY;
      const matrix = svg.getScreenCTM();
      if (!matrix) return {x:0, y:0};
      const local = point.matrixTransform(matrix.inverse());
      return {x:local.x - 60, y:local.y - 60};
    }

    function deviceRect(device) {
      const spec = M.catalog.devices[device.part];
      return P.ofBoard(boardOf(), device, spec);
    }

    // Цепь выбранного провода: связанные аппараты и проводники для режима «Выбранная цепь».
    function circuitOf(board) {
      if (mode !== 'circuit' || selected?.kind !== 'wire') return null;
      const links = board.links || [];
      const start = links.find(link => link.id === selected.id);
      if (!start) return null;
      const ids = new Set([start.id]), devices = new Set([start.a.device, start.b.device]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const link of links) {
          if (ids.has(link.id)) continue;
          if (devices.has(link.a.device) || devices.has(link.b.device)) {
            ids.add(link.id); devices.add(link.a.device); devices.add(link.b.device); grew = true;
          }
        }
      }
      return {links:ids, devices};
    }

    function render() {
      if (!M.boardOf(project, boardId)) boardId = project.id;
      const board = boardOf(), box = caseOf(board);
      const routes = refreshRoute();
      const devices = (board.devices || []).map(device => ({device, rect:deviceRect(device)}));
      const mounts = board.mountings || [];
      const ducts = routes.ducts || [];
      const realistic = mode === 'realistic';
      const showDevices = mode !== 'mounts';
      const showMounts = mode !== 'devices' && mode !== 'wires' && mode !== 'circuit';
      const showWires = mode !== 'devices' && mode !== 'mounts';
      const circuit = circuitOf(board);
      const heatMode = mode === 'heat' || heat;

      q('title').textContent = board.designation + ' · ' + board.title + ' · ' +
        box.width + '×' + box.height + '×' + box.depth + ' мм';
      q('message').textContent = message;
      message = '';
      const scale = 1;
      const width = (box.width + 120) * scale, height = (box.height + 120) * scale;
      svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      svg.replaceChildren();
      const stage = node('g', {'data-zoom':zoom});
      svg.append(node('rect', {x:0, y:0, width, height, fill:'#f4f7f6'}));

      // Корпус, сетка 50 мм, линейки через 100 мм.
      stage.append(node('rect', {x:60, y:60, width:box.width, height:box.height,
        fill:'#fff', stroke:'#22343a', 'stroke-width':2}));
      for (let x = 0; x <= box.width; x += 50)
        stage.append(node('line', {x1:60 + x, y1:60, x2:60 + x, y2:60 + box.height,
          stroke:x % 100 === 0 ? '#edf2f0' : '#f7faf9', 'stroke-width':1}));
      for (let y = 0; y <= box.height; y += 50)
        stage.append(node('line', {x1:60, y1:60 + y, x2:60 + box.width, y2:60 + y,
          stroke:y % 100 === 0 ? '#edf2f0' : '#f7faf9', 'stroke-width':1}));
      for (let x = 0; x <= box.width; x += 100) {
        stage.append(node('line', {x1:60 + x, y1:44, x2:60 + x, y2:60, stroke:'#5c6b68'}));
        stage.append(node('text', {x:60 + x, y:38, 'font-size':12, 'text-anchor':'middle', fill:'#5c6b68'}, String(x)));
      }
      for (let y = 0; y <= box.height; y += 100) {
        stage.append(node('line', {x1:44, y1:60 + y, x2:60, y2:60 + y, stroke:'#5c6b68'}));
        stage.append(node('text', {x:40, y:64 + y, 'font-size':12, 'text-anchor':'end', fill:'#5c6b68'}, String(y)));
      }

      const heatData = heatMode ? TH.analyze(project) : null;
      const heatBoard = heatData ? heatData.boards.find(item => item.board.id === board.id) : null;

      // Кабельные каналы: открытая крышка — голубая трасса, закрытая — серый короб.
      if (showMounts || mode === 'technical') for (const duct of ducts) {
        const mount = mounts.find(item => item.id === duct.id);
        const open = mount?.coverOpen === true;
        stage.append(node('rect', {x:60 + duct.x, y:60 + duct.y, width:duct.w, height:duct.h,
          fill:open ? '#cfe3f0' : '#b7c4cb', 'fill-opacity':open ? .55 : .9,
          stroke:'#7fa6c1', 'stroke-dasharray':open ? '4 3' : undefined,
          'data-mv-duct':duct.id, 'pointer-events':'all'}));
        if (!open) stage.append(node('text', {x:60 + duct.x + 4, y:60 + duct.y + 11, 'font-size':8,
          fill:'#3d5560', 'pointer-events':'none'}, 'крышка'));
      }

      // Монтажные элементы.
      if (showMounts) mounts.forEach(item => {
        const spec = H.types[item.type];
        const turned = item.rotation === 90 || item.rotation === 270;
        const w = turned ? item.h : item.w, h = turned ? item.w : item.h;
        const selectedNow = selected && selected.kind === 'mount' && selected.id === item.id;
        const group = node('g', {'data-mv-mount':item.id, tabindex:'0', role:'button',
          'aria-label':(item.label || spec.name)});
        group.append(node('rect', {x:60 + item.x, y:60 + item.y, width:w, height:h,
          fill:colors[spec.category] || '#e6ecea', stroke:selectedNow ? '#b2541c' : '#6d807a',
          'stroke-width':selectedNow ? 3 : 1, 'fill-opacity':item.type === 'backPanel' ? .45 : .9,
          'data-mv-hit':item.id}));
        if (w > 26) group.append(node('text', {x:60 + item.x + 3, y:60 + item.y + 12, 'font-size':10,
          fill:'#24343a', 'pointer-events':'none'}, (item.label || spec.name).slice(0, 26)));
        // Винтовая шина: каждый контакт виден и пронумерован.
        if (spec.contacts) {
          const count = spec.contacts, pitch = (w - 8) / Math.max(1, count - 1);
          for (let index = 0; index < count; index++) {
            const x = 60 + item.x + 4 + index * pitch;
            stage.append(node('line', {x1:x, y1:60 + item.y + 1, x2:x, y2:60 + item.y + h - 1,
              stroke:'#7a5a2e', 'stroke-width':.6, 'pointer-events':'none'}));
            stage.append(node('circle', {cx:x, cy:60 + item.y + h / 2, r:1.8, fill:'#5a4320',
              'pointer-events':'none'}));
            if (pitch >= 6) stage.append(node('text', {x:x, y:60 + item.y - 2, 'font-size':6, fill:'#5a4320',
              'text-anchor':'middle', 'pointer-events':'none'}, String(index + 1)));
          }
        }
        group.append(node('title', {}, spec.name + ' ' + item.w + '×' + item.h + '×' + spec.d + ' мм'));
        stage.append(group);
      });

      // Аппараты с физическими размерами.
      if (showDevices) for (const entry of devices) {
        const {device, rect} = entry;
        const spec = M.catalog.devices[device.part] || {width:1};
        const inCircuit = !circuit || circuit.devices.has(device.id);
        const selectedNow = (selected && selected.kind === 'device' && selected.id === device.id) ||
          multi.has(device.id);
        const row = device.row || 0;
        const rowHeat = heatBoard ? Math.max(...(heatBoard.grid[row] || [heatBoard.ambient])) : null;
        const fill = heatMode && rowHeat ? TH.colour(rowHeat, heatBoard.ambient) : (realistic ? '#f3f1ea' : '#eef2f1');
        const group = node('g', {'data-mv-device':device.id, tabindex:'0', role:'button',
          'aria-label':device.tag + ' ' + spec.name});
        group.append(node('rect', {x:60 + rect.x, y:60 + rect.y, width:rect.w, height:rect.h,
          fill, stroke:selectedNow ? '#b2541c' : '#5c7a72', 'stroke-width':selectedNow ? 3 : 1,
          'data-mv-hit':device.id}));
        group.append(node('text', {x:60 + rect.x + 2, y:60 + rect.y + 13, 'font-size':10,
          fill:'#22343a', 'pointer-events':'none'}, device.tag));
        if (rect.w >= 34) group.append(node('text', {x:60 + rect.x + 2, y:60 + rect.y + 25,
          'font-size':9, fill:'#5c6b68', 'pointer-events':'none'}, spec.sku || (spec.width + 'М')));
        // Лицевая панель: корпус, бренд, рычаг и винты клемм. Это схема, не паспортное фото.
        if (realistic) {
          group.append(node('rect', {x:60 + rect.x + 2, y:60 + rect.y + 2, width:Math.max(1, rect.w - 4),
            height:Math.max(1, rect.h - 4), rx:2, fill:'#fbfaf6', stroke:'#b9b6a9', 'stroke-width':.6}));
          group.append(node('text', {x:60 + rect.x + 4, y:60 + rect.y + rect.h - 6, 'font-size':6,
            fill:'#8a8578', 'pointer-events':'none'}, (spec.brand || '').slice(0, 14)));
          const leverW = Math.max(6, Math.min(14, rect.w / 3));
          group.append(node('rect', {x:60 + rect.x + (rect.w - leverW) / 2, y:60 + rect.y + 20,
            width:leverW, height:Math.max(8, rect.h * .32), rx:1.5,
            fill:spec.kind === 'rcd' ? '#cfdae6' : '#3c4a52', stroke:'#22282b', 'stroke-width':.5}));
          if (spec.pins) for (const terminal of P.terminals(device, spec))
            group.append(node('circle', {cx:60 + terminal.x, cy:60 + terminal.y + (terminal.side === 'top' ? 2 : -2),
              r:1.4, fill:'#8f9187', 'pointer-events':'none'}));
        }
        if (heatMode && rowHeat) group.append(node('text', {x:60 + rect.x + 2, y:60 + rect.y + rect.h - 4,
          'font-size':9, fill:'#5c3a1c', 'pointer-events':'none'}, rowHeat.toFixed(0) + ' °C'));
        if (!inCircuit) group.setAttribute('opacity', '.25');
        group.append(node('title', {}, device.tag + ' · ' + spec.name + ' · ' +
          rect.w + '×' + rect.h + '×' + rect.d + ' мм'));
        stage.append(group);
        if (selectedNow) {
          for (const terminal of P.terminals(device, spec)) {
            stage.append(node('circle', {cx:60 + terminal.x, cy:60 + terminal.y, r:2.4,
              fill:'#0f6658', stroke:'#fff', 'stroke-width':.6}));
          }
        }
      }

      // Перемычки между клеммниками: планка на месте установки.
      for (const bridge of board.bridges || []) {
        const rects = bridge.devices.map(id => devices.find(entry => entry.device.id === id)?.rect).filter(Boolean);
        if (rects.length < 2) continue;
        const left = Math.min(...rects.map(rect => rect.x)), right = Math.max(...rects.map(rect => rect.x + rect.w));
        const top = Math.min(...rects.map(rect => rect.y)) + 24 + (bridge.level - 1) * 10;
        stage.append(node('rect', {x:60 + left, y:60 + top, width:right - left, height:5, rx:1.5,
          fill:'#b2541c', 'fill-opacity':.85, stroke:'#7a3810', 'stroke-width':.6,
          'data-mv-bridge':bridge.id}));
        stage.append(node('text', {x:60 + left + 2, y:60 + top - 2, 'font-size':7, fill:'#7a3810',
          'pointer-events':'none'}, bridge.sku || ('перемычка ' + bridge.devices.length + ' конт.')));
      }

      // Проводники по построенным трассам; длина с запасом.
      const routeById = new Map((routes.routes || []).map(route => [route.link.id, route]));
      if (showWires) for (const link of board.links || []) {
        const route = routeById.get(link.id);
        if (!route) continue;
        const inCircuit = !circuit || circuit.links.has(link.id);
        const selectedNow = selected && selected.kind === 'wire' && selected.id === link.id;
        const points = route.points.map(point => (60 + point.x) + ',' + (60 + point.y)).join(' ');
        const poly = node('polyline', {points, fill:'none',
          stroke:wireColors[link.color || 'blue'] || '#2879cd',
          'stroke-width':selectedNow ? 3 : Math.max(1, Math.min(3, (Number(link.section) || 1.5) / 2)),
          'stroke-opacity':.9, 'stroke-linejoin':'round', 'data-mv-wire':link.id,
          'pointer-events':'stroke'});
        if (!inCircuit) poly.setAttribute('stroke-opacity', '.12');
        stage.append(poly);
        const anchor = route.points[0];
        const label = [link.tag, link.section ? link.section + ' мм²' : '', link.phase || '',
          route.length ? (route.length / 1000).toFixed(2) + ' м' : ''].filter(Boolean).join(' · ');
        stage.append(node('text', {x:60 + anchor.x + 4, y:60 + anchor.y - 4, 'font-size':8,
          fill:'#1f3d4f', 'paint-order':'stroke', stroke:'#fff', 'stroke-width':2.2,
          'pointer-events':'none'}, label));
      }
      if (manual) {
        const points = manual.points.map(point => (60 + point.x) + ',' + (60 + point.y)).join(' ');
        stage.append(node('polyline', {points, fill:'none', stroke:'#b2541c', 'stroke-width':2,
          'stroke-dasharray':'6 4'}));
        for (const point of manual.points)
          stage.append(node('circle', {cx:60 + point.x, cy:60 + point.y, r:3, fill:'#b2541c'}));
      }
      svg.append(stage);

      // Свойства.
      renderProps(routes);
      // Диагностика.
      const audit = P.audit(board).map(item => ({level:item.level, text:item.text}));
      for (const duct of routes.fill || []) {
        if (duct.percent >= 55) audit.push({level:duct.percent >= 85 ? 'critical' : 'warning',
          text:'Канал «' + duct.name + '»: заполнение ' + duct.percent + ' % площади (' +
            duct.areaUsed + ' из ' + duct.areaTotal + ' мм², проводов ' + duct.used + ')' +
            (duct.impossible ? '. Прокладка невозможна: канал переполнен' : '')});
        if (duct.power && duct.control) audit.push({level:'warning',
          text:'Канал «' + duct.name + '»: вместе силовые и управляющие цепи (' + duct.power + '/' + duct.control + ')'});
      }
      for (const route of routes.routes || []) {
        for (const warning of route.warnings || [])
          audit.push({level:'warning', text:'Провод ' + route.link.tag + ': ' + warning});
      }
      if (routes.unresolved?.length) audit.push({level:'critical',
        text:'Не проложены провода: ' + routes.unresolved.map(link => link.tag).join(', ')});
      if (!(board.links || []).length) audit.push({level:'info', text:'Электрических связей нет: трассировка не выполняется.'});
      if (!mounts.length) audit.push({level:'warning', text:'Монтажные элементы не добавлены.'});
      if (overlapReport) {
        audit.push({level:overlapReport.counts.critical ? 'critical' : 'ok',
          text:'Однолинейная схема: ' + (overlapReport.issues.length
            ? overlapReport.issues.slice(0, 4).map(item => item.text).join('; ')
            : 'наложений нет') + '. Формат ' + overlapReport.format + ', масштаб 1:' + overlapReport.scale});
      }
      const holder = q('audit');
      holder.replaceChildren();
      if (!audit.length) audit.push({level:'ok', text:'Замечаний нет.'});
      for (const item of audit) holder.append(html('p', 'mount-audit-item ' + item.level, item.text));
      q('hint').textContent = manual
        ? 'Ручная прокладка: щёлкайте по плану, чтобы добавить точку. Кнопка «Зафиксировать маршрут» или Enter завершает.'
        : 'Перетащите аппарат или элемент. Shift — несколько аппаратов. Провод выбирается щелчком.';

      q('margin').value = (board.wireOptions?.marginPercent ?? 10);
      q('reserve').value = (board.wireOptions?.reserveMm ?? 150);
      const caseForm = q('case').elements;
      caseForm.width.value = box.width; caseForm.height.value = box.height; caseForm.depth.value = box.depth;
      caseForm.ip.value = box.ip; caseForm.material.value = box.material;
      caseForm.ventilation.value = box.ventilation; caseForm.enclosure.value = box.enclosure || '';
      renderTabs();
      renderCatalog();
      renderPalette();
      renderTree();
      renderCaseNote();
    }

    function wireEndpoints(link, board) {
      const a = (board.devices || []).find(device => device.id === link.a.device);
      const b = (board.devices || []).find(device => device.id === link.b.device);
      return {a, b};
    }

    function renderProps(routes) {
      const holder = q('props');
      const board = boardOf();
      const routeById = new Map((routes.routes || []).map(route => [route.link.id, route]));
      if (multi.size > 1) {
        const chosen = (boardOf().devices || []).filter(device => multi.has(device.id));
        const terminals = chosen.length > 1 && chosen.every(device => M.catalog.devices[device.part]?.kind === 'terminal');
        holder.innerHTML = `<h3>Выбрано аппаратов: ${multi.size}</h3>
          <p class="fine">Выравнивание по краям группы.</p>
          ${terminals ? '<div class="group"><button type="button" data-mv-act="bridge">Установить перемычку</button>' +
            '<button type="button" data-mv-act="accessories">Заглушки и фиксаторы</button></div>' +
            '<p class="fine">Клеммники одной серии и фазы получат общую перемычку. Заглушки ставятся по краям колодки.</p>' : ''}
          <div class="group align-grid">
            <button type="button" data-mv-align="left">Влево</button><button type="button" data-mv-align="centerX">По центру</button><button type="button" data-mv-align="right">Вправо</button>
            <button type="button" data-mv-align="top">Вверх</button><button type="button" data-mv-align="centerY">По середине</button><button type="button" data-mv-align="bottom">Вниз</button>
          </div>
          <div class="group"><button type="button" data-mv-act="dup">Дублировать группу</button>
          <button type="button" data-mv-act="del">Удалить группу</button></div>`;
        return;
      }
      if (!selected) {
        holder.innerHTML = '<h3>Свойства</h3><p class="fine">Выберите аппарат, монтажный элемент или провод на плане.</p>' +
          '<div class="group"><button type="button" data-mv-act="audit-devices">Проверить зазоры</button></div>';
        return;
      }
      if (selected.kind === 'device') {
        const device = (board.devices || []).find(item => item.id === selected.id);
        if (!device) { selected = null; return renderProps(routes); }
        const spec = M.catalog.devices[device.part];
        const rect = deviceRect(device);
        const data = M.catalog.engineeringOf(device.part);
        const terminals = P.terminals(device, spec);
        holder.innerHTML = `<h3>Аппарат ${escape(device.tag)}</h3>
          <p class="fine">${escape([spec.brand, spec.sku, spec.name].filter(Boolean).join(' · '))}</p>
          <form data-mv-form="device">
            <div class="pair"><label>Маркировка<input name="tag" maxlength="24" value="${escape(device.tag)}"></label>
              <label>Название<input name="label" maxlength="80" value="${escape(device.label)}"></label></div>
            <div class="pair"><label>X, мм<input name="x" type="number" value="${rect.x}"></label>
              <label>Y, мм<input name="y" type="number" value="${rect.y}"></label></div>
            <div class="pair"><label>Ширина<input name="w" type="number" value="${rect.w}"></label>
              <label>Высота<input name="h" type="number" value="${rect.h}"></label></div>
            <label>Поворот<select name="rotation"><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>
            <button>Применить</button>
          </form>
          <div class="group"><button type="button" data-mv-act="rail">На DIN-рейку</button>
            <button type="button" data-mv-act="rotate-device">Повернуть на 90°</button>
            <button type="button" data-mv-act="dup">Дублировать</button>
            <button type="button" data-mv-act="del">Удалить</button></div>
          <h3>Инженерные данные</h3>
          <dl class="spec-list">
            <dt>Icn</dt><dd>${data.icn ? data.icn + ' кА' : 'Нет данных'}</dd>
            <dt>Icu / Ics</dt><dd>${data.icu ? data.icu + ' кА' : 'Нет данных'} / ${data.ics ? data.ics + ' кА' : 'Нет данных'}</dd>
            <dt>I²t</dt><dd>${data.i2t ?? 'Нет данных'}</dd>
            <dt>Габариты</dt><dd>${data.dims.height && data.dims.depth ? data.dims.width + '×' + data.dims.height + '×' + data.dims.depth + ' мм' : (data.dims.width ? data.dims.width + ' мм по модулям; высота и глубина — нет данных' : 'Нет данных')}</dd>
            <dt>Потери</dt><dd>${data.losses ? data.losses + ' Вт' + (data.lossesNote ? ' (' + escape(data.lossesNote) + ')' : '') : 'Нет данных'}</dd>
            <dt>Клеммы</dt><dd>${data.terminalSection ? data.terminalSection + ' мм²' : 'Нет данных'}</dd>
            <dt>Жёсткий проводник</dt><dd>${sectionsOf(data.terminalSections?.rigid)}</dd>
            <dt>Гибкий проводник</dt><dd>${sectionsOf(data.terminalSections?.flexible)}</dd>
            <dt>С наконечником НШВИ</dt><dd>${sectionsOf(data.terminalSections?.ferrule)}</dd>
            <dt>Два с двойным НШВИ</dt><dd>${sectionsOf(data.terminalSections?.ferruleDouble)}</dd>
            <dt>Два без наконечника</dt><dd>${sectionsOf(data.terminalSections?.twin?.rigid)}</dd>
            <dt>Проводников в клемме</dt><dd>${data.conductorsPerTerminal ?? 'Нет данных'}</dd>
            <dt>Момент</dt><dd>${data.torqueRange ? String(data.torqueRange[0]).replace('.', ',') + '–' + String(data.torqueRange[1]).replace('.', ',') + ' Н·м' : data.torque ? data.torque + ' Н·м' : 'Нет данных'}</dd>
            <dt>Длина зачистки</dt><dd>${data.stripLength ? data.stripLength + ' мм' : 'Нет данных'}</dd>
            <dt>Тип клеммы</dt><dd>${escape(data.terminalType || 'Нет данных')}</dd>
            <dt>Соединительная шина</dt><dd>${data.busbar === true ? 'допустима' : data.busbar === false ? 'не предусмотрена' : 'Нет данных'}</dd>
            <dt>Рабочая температура</dt><dd>${escape(data.temperatures?.operation || 'Нет данных')}</dd>
            <dt>Расчётные проверки</dt><dd>Совместимость клеммы проверяется отдельно от расчёта тока и потерь.</dd>
            ${(M.connectionChecks ? M.connectionChecks(project) : [])
              .filter(item => item.device === device.id && item.status !== 'ok' && item.status !== 'na')
              .map(item => '<dt>Проверка клемм</dt><dd>' + escape(item.link + ' · ' + item.pin + ': ' +
                M.connections.textOf(item) + (item.text ? ' — ' + item.text : '')) + '</dd>').join('')}
          </dl>
          ${unconfirmedBlock(data)}
          <h3>Клеммы, мм</h3>
          <table class="mini"><thead><tr><th>Порт</th><th>X</th><th>Y</th></tr></thead><tbody>
          ${terminals.map(item => `<tr><td>${item.pin}</td><td>${item.x}</td><td>${item.y}</td></tr>`).join('')}
          </tbody></table>`;
        holder.querySelector('[name=rotation]').value = String(rect.rotation || 0);
        holder.querySelector('form').onsubmit = event => {
          event.preventDefault();
          const form = event.currentTarget.elements;
          try {
            let next = M.editDevice(project, device.id, {tag:form.tag.value, label:form.label.value});
            const boardNext = M.boardOf(next, boardId);
            next = M.placeDevice(next, boardId, device.id, {
              x:Number(form.x.value), y:Number(form.y.value), w:Number(form.w.value), h:Number(form.h.value),
              rotation:Number(form.rotation.value)});
            void boardNext;
            applyProject(next, 'Аппарат обновлён.');
          } catch (error) { fail(error); }
        };
        return;
      }
      if (selected.kind === 'mount') {
        const item = (board.mountings || []).find(entry => entry.id === selected.id);
        if (!item) { selected = null; return renderProps(routes); }
        const spec = H.types[item.type];
        holder.innerHTML = `<h3>${escape(item.label || spec.name)}</h3>
          <p class="fine">${escape(spec.category)} · ${spec.w}×${spec.h}×${spec.d} мм${spec.typical ? ' · типовой размер' : ''}</p>
          <form data-mv-form="mount">
            <label>Подпись<input name="label" maxlength="40" value="${escape(item.label)}"></label>
            <div class="pair"><label>X, мм<input name="x" type="number" value="${item.x}"></label>
              <label>Y, мм<input name="y" type="number" value="${item.y}"></label></div>
            <div class="pair"><label>Ширина<input name="w" type="number" value="${item.w}"></label>
              <label>Высота<input name="h" type="number" value="${item.h}"></label></div>
            <label>Поворот<select name="rotation"><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>
            ${H.types[item.type].category === 'Каналы' ? `<label class="mount-check"><input type="checkbox" name="cover"${item.coverOpen ? ' checked' : ''}> Крышка открыта</label>` : ''}
            <button>Применить</button></form>
          <div class="group"><button type="button" data-mv-act="rotate">Повернуть</button>
          <button type="button" data-mv-act="del">Удалить</button></div>`;
        holder.querySelector('[name=rotation]').value = String(item.rotation);
        holder.querySelector('form').onsubmit = event => {
          event.preventDefault();
          const form = event.currentTarget.elements;
          try {
            const cover = form.namedItem('cover');
            applyProject(M.editMounting(project, boardId, item.id, {label:form.label.value,
              x:Number(form.x.value), y:Number(form.y.value), w:Number(form.w.value),
              h:Number(form.h.value), rotation:Number(form.rotation.value),
              ...(cover ? {coverOpen:cover.checked} : {})}), 'Элемент обновлён.');
          } catch (error) { fail(error); }
        };
        return;
      }
      if (selected.kind === 'wire') {
        const link = (board.links || []).find(item => item.id === selected.id);
        if (!link) { selected = null; return renderProps(routes); }
        const route = routeById.get(link.id);
        const {a, b} = wireEndpoints(link, board);
        const options = board.wireOptions || {marginPercent:10, reserveMm:150};
        const length = route ? DR.lengthOf(route, options) : null;
        holder.innerHTML = `<h3>Провод ${escape(link.tag)}</h3>
          <p class="fine">${escape((a?.tag || '—') + ' · ' + link.a.pin + ' → ' + (b?.tag || '—') + ' · ' + link.b.pin)}</p>
          <form data-mv-form="wire">
            <div class="pair"><label>Марка<input name="mark" maxlength="40" value="${escape(link.mark || '')}"></label>
              <label>Сечение, мм²<input name="section" type="number" step="any" min="0.14" max="300" value="${link.section ?? ''}"></label></div>
            <div class="pair"><label>Цвет<select name="color">${Object.keys(wireColors).map(key =>
              `<option value="${key}"${link.color === key ? ' selected' : ''}>${key}</option>`).join('')}</select></label>
              <label>Фаза<select name="phase">${['','L','L1','L2','L3','N','PE'].map(value =>
                `<option value="${value}"${(link.phase || '') === value ? ' selected' : ''}>${value || '—'}</option>`).join('')}</select></label></div>
            <label>Тип жилы<select name="conductor"><option value="">Не указан</option>
              <option value="rigid"${link.conductor === 'rigid' ? ' selected' : ''}>Жёсткая</option>
              <option value="flexible"${link.conductor === 'flexible' ? ' selected' : ''}>Гибкая</option></select></label>
            <div class="pair"><label>Материал жилы<select name="material">
              <option value="copper"${link.material !== 'aluminium' ? ' selected' : ''}>Медь</option>
              <option value="aluminium"${link.material === 'aluminium' ? ' selected' : ''}>Алюминий</option></select></label>
              <label>Наконечник<select name="lug">${Object.entries(M.wireLugs).map(([key, title]) =>
                `<option value="${key}"${(link.lug || 'none') === key ? ' selected' : ''}>${escape(title)}</option>`).join('')}</select></label></div>
            <label>Проводников в клемме<select name="cores">${[1,2,3,4,5].map(count =>
              `<option value="${count}"${(link.cores || 1) === count ? ' selected' : ''}>${count}</option>`).join('')}</select></label>
            ${wireCheckBlock(project, link)}
            <button>Применить</button></form>
          <p class="fine">Трасса: ${length ? length.routeMm + ' мм + запас ' + length.marginPercent + ' % + '
            + length.reserveMm + ' мм = ' + length.totalM + ' м' : 'не построена'}. Заполнение каналов учтено.</p>
          <label class="mount-check"><input type="checkbox" data-mv-lock-route${link.routeLocked ? ' checked' : ''}> Зафиксировать маршрут</label>
          <label class="mount-check"><input type="checkbox" data-mv-lock-section${link.sectionLocked ? ' checked' : ''}> Зафиксировать сечение</label>
          <div class="group"><button type="button" data-mv-act="rebuild">Перестроить маршрут</button>
            <button type="button" data-mv-act="manual-wire">Ручная прокладка</button>
            <button type="button" data-mv-act="clear-route">Сбросить трассу</button>
            <button type="button" data-mv-act="del-wire">Удалить провод</button></div>`;
        holder.querySelector('form').onsubmit = event => {
          event.preventDefault();
          const form = event.currentTarget.elements;
          try {
            applyProject(M.editLink(project, link.id, {
              mark:form.mark.value.trim() || undefined,
              section:form.section.value === '' ? undefined : Number(form.section.value),
              conductor:form.conductor.value || undefined,
              material:form.material.value, lug:form.lug.value,
              cores:Number(form.cores.value),
              color:form.color.value, phase:form.phase.value || undefined}), 'Провод обновлён.');
          } catch (error) { fail(error); }
        };
        holder.querySelector('[data-mv-lock-route]').onchange = event => {
          try { applyProject(M.setWireRoute(project, boardId, link.id, undefined,
            {routeLocked:event.currentTarget.checked}), 'Маршрут зафиксирован.'); } catch (error) { fail(error); }
        };
        holder.querySelector('[data-mv-lock-section]').onchange = event => {
          try { applyProject(M.setWireRoute(project, boardId, link.id, undefined,
            {sectionLocked:event.currentTarget.checked}), 'Сечение зафиксировано.'); } catch (error) { fail(error); }
        };
      }
    }

    // --- Действия ---------------------------------------------------------
    function addDevice(part) {
      const board = boardOf();
      const spec = M.catalog.devices[part];
      if (!spec) return;
      const slot = P.slotFor(board, spec);
      try {
        let next = M.add(project, part, idOf('d'), slot || undefined);
        const spot = P.freeSpot(M.boardOf(next, boardId), spec);
        next = M.placeDevice(next, boardId, M.boardOf(next, boardId).devices.at(-1).id, spot);
        applyProject(next, 'Добавлен ' + spec.name + '.');
      } catch (error) { fail(error); }
    }

    function routeLinks(links, note) {
      const board = boardOf();
      let next = project;
      const result = DR.routeAll(board, {});
      let count = 0;
      for (const route of result.routes) {
        if (!links || links.includes(route.link.id)) {
          if (route.link.routeLocked) continue;
          next = M.setWireRoute(next, boardId, route.link.id, route.points.map(point => ({x:point.x, y:point.y})));
          count++;
        }
      }
      applyProject(next, (note || 'Проложено проводов: ' + count + '.') +
        (result.unresolved.length ? ' Не найдено путь: ' + result.unresolved.length + '.' : '') +
        ' Длина по трассам в ведомости.');
    }

    function selectedWire() {
      return selected && selected.kind === 'wire'
        ? (boardOf().links || []).find(link => link.id === selected.id) : null;
    }

    // --- Свободное перемещение и поворот -----------------------------------
    function rotateDevice(id) {
      const device = boardOf().devices.find(item => item.id === id);
      if (!device) return;
      const rect = deviceRect(device);
      const rotation = ((rect.rotation || 0) + 90) % 360;
      const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
      const w = rect.h, h = rect.w;
      applyProject(M.placeDevice(project, boardId, id, {
        x:Math.max(0, snap(cx - w / 2, grid)), y:Math.max(0, snap(cy - h / 2, grid)),
        w, h, rotation}), 'Аппарат повёрнут на 90°.');
    }

    function nudge(dx, dy) {
      const ids = multi.size ? [...multi] : (selected?.kind === 'device' ? [selected.id] : []);
      if (!ids.length) return;
      let next = project;
      for (const id of ids) {
        const device = M.boardOf(next, boardId).devices.find(item => item.id === id);
        const rect = deviceRect(device);
        next = M.placeDevice(next, boardId, id, {x:Math.max(0, rect.x + dx), y:Math.max(0, rect.y + dy)});
      }
      applyProject(next, 'Аппарат сдвинут на ' + grid + ' мм.');
    }

    function deleteSelection() {
      if (multi.size || selected?.kind === 'device') {
        const ids = multi.size ? [...multi] : [selected.id];
        let next = project;
        for (const id of ids) next = M.remove(next, id);
        multi.clear(); selected = null;
        applyProject(next, 'Аппарат удалён вместе со связями.');
      } else if (selected?.kind === 'mount') {
        applyProject(M.removeMounting(project, boardId, selected.id), 'Элемент удалён.');
        selected = null;
      } else if (selected?.kind === 'wire') {
        applyProject(M.disconnect(project, selected.id), 'Провод удалён.');
        selected = null;
      }
    }

    function closeMenu() {
      if (menu) { menu.remove(); menu = null; }
    }

    // Контекстное меню: те же действия, что в свойствах, без открытия панели.
    function showMenu(event) {
      closeMenu();
      const deviceGroup = event.target.closest('[data-mv-device]');
      const mountGroup = event.target.closest('[data-mv-mount]');
      const wire = event.target.closest('[data-mv-wire]');
      const items = [];
      if (deviceGroup) {
        const id = deviceGroup.dataset.mvDevice;
        if (!multi.has(id)) { multi.clear(); multi.add(id); }
        selected = {kind:'device', id};
        items.push(['Повернуть на 90°', () => rotateDevice(id)],
          ['На DIN-рейку', () => {
            const device = boardOf().devices.find(item => item.id === id);
            const bound = device ? P.bindRail(boardOf(), device) : null;
            if (bound) applyProject(M.placeDevice(project, boardId, id, {x:bound.x, y:bound.y}), 'Аппарат на DIN-рейке.');
          }],
          ['Дублировать', () => {
            let next = project;
            for (const item of [...multi]) next = M.duplicateDevice(next, item, () => idOf('d'));
            multi.clear(); selected = null;
            applyProject(next, 'Аппарат продублирован.');
          }],
          ['Удалить', deleteSelection]);
      } else if (mountGroup) {
        const id = mountGroup.dataset.mvMount;
        selected = {kind:'mount', id}; multi.clear();
        const item = (boardOf().mountings || []).find(entry => entry.id === id);
        const duct = item && H.types[item.type].category === 'Каналы';
        if (duct) items.push([item.coverOpen ? 'Закрыть крышку канала' : 'Открыть крышку канала', () =>
          applyProject(M.editMounting(project, boardId, id, {coverOpen:!item.coverOpen}),
            item.coverOpen ? 'Крышка закрыта.' : 'Крышка открыта.')]);
        items.push(['Повернуть на 90°', () => {
          const rotation = (item.rotation + 90) % 360;
          const turned = rotation === 90 || rotation === 270;
          applyProject(M.editMounting(project, boardId, id,
            {rotation, w:turned ? item.h : item.w, h:turned ? item.w : item.h}), 'Элемент повёрнут.');
        }], ['Удалить', deleteSelection]);
      } else if (wire) {
        const id = wire.dataset.mvWire;
        selected = {kind:'wire', id}; multi.clear();
        const link = boardOf().links.find(item => item.id === id);
        items.push([link?.routeLocked ? 'Освободить маршрут' : 'Зафиксировать маршрут', () =>
          applyProject(M.setWireRoute(project, boardId, id, undefined, {routeLocked:!link?.routeLocked}),
            link?.routeLocked ? 'Маршрут освобождён.' : 'Маршрут зафиксирован.')],
          ['Ручная прокладка', () => { manual = {linkId:id, points:[]}; render(); }],
          ['Удалить провод', deleteSelection]);
      }
      if (!items.length) return;
      event.preventDefault();
      render();
      menu = html('div', 'mount-menu');
      menu.setAttribute('role', 'menu');
      for (const [label, action] of items) {
        const button = html('button', '', label);
        button.type = 'button';
        button.setAttribute('role', 'menuitem');
        button.onclick = () => { closeMenu(); action(); };
        menu.append(button);
      }
      menu.style.left = Math.min(window.innerWidth - 220, event.clientX) + 'px';
      menu.style.top = Math.min(window.innerHeight - 40 * items.length, event.clientY) + 'px';
      document.body.append(menu);
    }

    // --- События ----------------------------------------------------------
    let drag = null;
    // Рамка выделения. Задняя панель занимает весь щит, поэтому рамка
    // начинается и на ней, иначе выделить группу мышью невозможно.
    function beginRubber(event) {
      const start = mmPoint(event);
      rubber = {start, current:start, add:event.shiftKey, el:node('rect', {
        x:60 + start.x, y:60 + start.y, width:0, height:0, fill:'#087585', 'fill-opacity':.08,
        stroke:'#087585', 'stroke-dasharray':'5 4', 'pointer-events':'none'})};
      svg.append(rubber.el);
      selected = null;
    }
    svg.addEventListener('contextmenu', showMenu);
    document.addEventListener('pointerdown', event => {
      if (menu && !event.target.closest('.mount-menu')) closeMenu();
    });
    svg.addEventListener('pointerdown', event => {
      // В режиме ручной прокладки любой щелчок по плану — новая точка изгиба.
      if (manual) {
        const point = mmPoint(event);
        manual.points.push({x:Math.max(0, snap(point.x, grid)), y:Math.max(0, snap(point.y, grid))});
        render();
        return;
      }
      const wire = event.target.closest('[data-mv-wire]');
      if (wire) {
        selected = {kind:'wire', id:wire.dataset.mvWire};
        multi.clear();
        render();
        return;
      }
      // Канал: щелчок по коробу открывает или закрывает крышку.
      const ductHit = event.target.closest('[data-mv-duct]');
      if (ductHit) {
        const item = (boardOf().mountings || []).find(entry => entry.id === ductHit.dataset.mvDuct);
        if (item) {
          applyProject(M.editMounting(project, boardId, item.id, {coverOpen:!item.coverOpen}),
            item.coverOpen ? 'Крышка канала закрыта.' : 'Крышка канала открыта.');
          return;
        }
      }
      const deviceGroup = event.target.closest('[data-mv-device]');
      const mountGroup = event.target.closest('[data-mv-mount]');
      if (deviceGroup) {
        const id = deviceGroup.dataset.mvDevice;
        if (event.shiftKey) {
          if (multi.has(id)) multi.delete(id); else multi.add(id);
          selected = {kind:'device', id};
          render();
          return;
        }
        if (!multi.has(id)) multi.clear();
        multi.add(id);
        selected = {kind:'device', id};
        const device = boardOf().devices.find(item => item.id === id);
        drag = {kind:'device', ids:[...multi], start:mmPoint(event), free:event.altKey,
          origin:new Map([...multi].map(item => {
            const target = boardOf().devices.find(entry => entry.id === item);
            return [item, {...deviceRect(target)}];
          })),
          primary:device ? {...deviceRect(device)} : null, moved:false};
        try { svg.setPointerCapture(event.pointerId); } catch {}
        render();
        return;
      }
      if (mountGroup) {
        const id = mountGroup.dataset.mvMount;
        const item = (boardOf().mountings || []).find(entry => entry.id === id);
        if (item?.type === 'backPanel') { beginRubber(event); return; }
        selected = {kind:'mount', id};
        multi.clear();
        drag = {kind:'mount', id, start:mmPoint(event), origin:{x:item.x, y:item.y}, moved:false};
        try { svg.setPointerCapture(event.pointerId); } catch {}
        render();
        return;
      }
      // Пустая область: рамка группового выбора.
      beginRubber(event);
    });

    svg.addEventListener('pointermove', event => {
      if (rubber) {
        const point = mmPoint(event);
        rubber.current = point;
        const x = Math.min(rubber.start.x, point.x), y = Math.min(rubber.start.y, point.y);
        rubber.el.setAttribute('x', String(60 + x)); rubber.el.setAttribute('y', String(60 + y));
        rubber.el.setAttribute('width', String(Math.abs(point.x - rubber.start.x)));
        rubber.el.setAttribute('height', String(Math.abs(point.y - rubber.start.y)));
        return;
      }
      if (!drag) return;
      const point = mmPoint(event);
      const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
      if (Math.hypot(dx, dy) > 1.5) drag.moved = true;
      if (!drag.moved) return;
      if (drag.kind === 'device') {
        for (const id of drag.ids) {
          const group = svg.querySelector('[data-mv-device="' + id + '"]');
          const origin = drag.origin.get(id);
          if (!group || !origin) continue;
          group.setAttribute('transform', 'translate(' + (drag.free ? dx : snap(dx, grid)) + ' ' +
            (drag.free ? dy : snap(dy, grid)) + ')');
        }
      } else {
        const group = svg.querySelector('[data-mv-mount="' + drag.id + '"]');
        group?.setAttribute('transform', 'translate(' + snap(dx, grid) + ' ' + snap(dy, grid) + ')');
      }
    });

    svg.addEventListener('pointerup', event => {
      if (rubber) {
        const box = {x:Math.min(rubber.start.x, rubber.current.x), y:Math.min(rubber.start.y, rubber.current.y),
          w:Math.abs(rubber.current.x - rubber.start.x), h:Math.abs(rubber.current.y - rubber.start.y)};
        const moved = box.w > 3 || box.h > 3;
        if (!rubber.add) multi.clear();
        if (moved) for (const device of boardOf().devices || []) {
          const rect = deviceRect(device);
          if (rect.x < box.x + box.w && box.x < rect.x + rect.w &&
              rect.y < box.y + box.h && box.y < rect.y + rect.h) multi.add(device.id);
        }
        rubber.el.remove();
        rubber = null;
        selected = multi.size ? {kind:'device', id:[...multi][0]} : null;
        render();
        return;
      }
      if (!drag) return;
      const current = drag; drag = null;
      const point = mmPoint(event);
      const dx = point.x - current.start.x, dy = point.y - current.start.y;
      if (!current.moved) { render(); return; }
      try {
        if (current.kind === 'device') {
          let next = project;
          for (const id of current.ids) {
            const origin = current.origin.get(id);
            if (!origin) continue;
            let x = Math.max(0, snap(origin.x + dx, grid));
            let y = Math.max(0, snap(origin.y + dy, grid));
            if (snapRail) {
              const device = M.boardOf(next, boardId).devices.find(item => item.id === id);
              const bound = current.free ? null : P.bindRail(M.boardOf(next, boardId), {...device, mm:{...origin, x, y}});
              if (bound) { x = bound.x; y = bound.y; }
            }
            next = M.placeDevice(next, boardId, id, {x, y});
          }
          applyProject(next, 'Положение аппаратов обновлено. Незафиксированные трассы перестроены.');
        } else {
          const item = (boardOf().mountings || []).find(entry => entry.id === current.id);
          const x = Math.max(0, snap(current.origin.x + dx, grid));
          const y = Math.max(0, snap(current.origin.y + dy, grid));
          void item;
          applyProject(M.moveMounting(project, boardId, current.id, {x, y}), 'Элемент перемещён.');
        }
      } catch (error) { fail(error); }
    });

    svg.addEventListener('dblclick', () => {
      if (manual && manual.points.length >= 2) finishManual();
    });

    function finishManual() {
      if (!manual) return;
      if (manual.points.length < 2) { manual = null; render(); return; }
      try {
        applyProject(M.setWireRoute(project, boardId, manual.linkId,
          manual.points.map(point => ({x:point.x, y:point.y})), {routeLocked:true}),
          'Ручной маршрут сохранён и зафиксирован.');
        manual = null;
      } catch (error) { manual = null; fail(error); }
    }

    q('search').oninput = renderCatalog;
    for (const key of ['f-complete','f-dims','f-contacts','f-image','f-sc','f-thermal'])
      q(key).onchange = renderCatalog;
    q('category').onchange = fillTypes;
    q('type').onchange = fillTypes;
    q('case-model').onchange = () => {
      caseKey = q('case-model').value;
      const item = H.enclosureOf(caseKey);
      if (item && item.rows) {
        try {
          applyProject(M.editBoard(project, boardId, {rows:item.rows, enclosure:null}),
            'Рейки корпуса ' + item.name + ' применены.');
        } catch (error) { fail(error); }
      }
      renderCaseNote();
    };
    q('case').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget.elements;
      try {
        applyProject(M.setCase(project, boardId, {width:Number(form.width.value), height:Number(form.height.value),
          depth:Number(form.depth.value), material:form.material.value, ip:form.ip.value,
          ventilation:form.ventilation.value, enclosure:form.enclosure.value}), 'Корпус обновлён.');
      } catch (error) { fail(error); }
    };
    q('add').onclick = () => {
      const type = q('type').value, spec = H.types[type];
      if (!spec) return;
      try { applyProject(M.addMounting(project, boardId, type, {x:20, y:20}), 'Элемент добавлен.'); }
      catch (error) { fail(error); }
    };
    for (const tabButton of overlay.querySelectorAll('[data-mv-tab]')) {
      tabButton.onclick = () => { tab = tabButton.dataset.mvTab; renderTabs(); };
    }
    q('grid').onchange = event => { grid = Number(event.currentTarget.value); };
    const applyWireOptions = () => {
      try {
        applyProject(M.editBoard(project, boardId, {wireOptions:{marginPercent:Number(q('margin').value),
          reserveMm:Number(q('reserve').value)}}), 'Запас провода обновлён: ' + q('margin').value + ' %, разделка ' +
          q('reserve').value + ' мм.');
      } catch (error) { fail(error); }
    };
    q('margin').onchange = applyWireOptions;
    q('reserve').onchange = applyWireOptions;
    q('snap').onchange = event => { snapRail = event.currentTarget.checked; };
    q('heat').onchange = event => { heat = event.currentTarget.checked; mode = heat ? 'heat' : 'technical'; q('mode').value = mode; render(); };
    q('mode').onchange = event => {
      mode = event.currentTarget.value;
      heat = mode === 'heat';
      q('heat').checked = heat;
      render();
    };
    q('undo').onclick = undo;
    q('redo').onclick = redo;
    q('zoom-in').onclick = () => { zoom = Math.min(2.5, zoom * 1.15); svg.style.transform = 'scale(' + zoom + ')'; };
    q('zoom-out').onclick = () => { zoom = Math.max(.5, zoom / 1.15); svg.style.transform = 'scale(' + zoom + ')'; };
    q('fit').onclick = () => { zoom = 1; svg.style.transform = ''; render(); };

    q('all').onclick = () => routeLinks(null, 'Проложены все провода.');
    q('rebuild').onclick = () => routeLinks(null, 'Маршруты перестроены, зафиксированные сохранены.');
    q('optimize').onclick = () => routeLinks(null, 'Трассы оптимизированы по длине и заполнению каналов.');
    q('manual').onclick = () => {
      const link = selectedWire();
      if (!link) { message = 'Выберите провод на плане.'; render(); return; }
      manual = {linkId:link.id, points:[]};
      render();
    };
    q('lock').onclick = () => {
      const link = selectedWire();
      if (!link) { message = 'Выберите провод на плане.'; render(); return; }
      if (manual) { finishManual(); return; }
      try { applyProject(M.setWireRoute(project, boardId, link.id, undefined,
        {routeLocked:!link.routeLocked}), link.routeLocked ? 'Маршрут освобождён.' : 'Маршрут зафиксирован.'); }
      catch (error) { fail(error); }
    };
    q('fix').onclick = () => {
      try {
        const fixed = P.autoFix(boardOf());
        applyBoard(fixed);
        message = 'План исправлен: аппараты внутри корпуса и без наложений.';
        render();
      } catch (error) { fail(error); }
    };
    q('overlap').onclick = () => {
      try {
        const result = OV.solve(boardOf());
        overlapReport = result.report;
        const warnings = result.report.counts.warning;
        if (result.fixed && result.board !== boardOf()) {
          applyBoard(result.board);
          message = (result.actions.join(' ') || 'Критичных наложений нет.') +
            (warnings ? ' Предупреждений: ' + warnings + ' — см. диагностику.' : '');
        } else {
          message = result.fixed
            ? 'Критичных наложений нет.' + (warnings ? ' Предупреждений: ' + warnings + ' — см. диагностику.' : '')
            : 'Автоматически устранено не всё: ' + result.report.issues.filter(item => item.level === 'critical')
              .slice(0, 3).map(item => item.text).join('; ');
        }
        render();
      } catch (error) { fail(error); }
    };
    q('full').onclick = () => { full = !full; overlay.classList.toggle('is-full', full); render(); };
    const collapseBottom = overlay.querySelector('[data-mv-collapse="bottom"]');
    collapseBottom.onclick = () => {
      overlay.classList.toggle('is-collapsed');
      collapseBottom.textContent = overlay.classList.contains('is-collapsed') ? 'Развернуть' : 'Свернуть';
    };

    overlay.addEventListener('click', event => {
      const align = event.target.closest('[data-mv-align]');
      if (align) {
        try { applyProject(M.alignDevices(project, boardId, [...multi], align.dataset.mvAlign),
          'Аппараты выровнены.'); } catch (error) { fail(error); }
        return;
      }
      const act = event.target.closest('[data-mv-act]');
      if (!act) return;
      const action = act.dataset.mvAct;
      try {
        if (action === 'del-wire') {
          if (selected?.kind === 'wire') { applyProject(M.disconnect(project, selected.id), 'Провод удалён.'); selected = null; }
        } else if (action === 'clear-route') {
          const link = selectedWire();
          if (link) applyProject(M.editLink(project, link.id, {route:undefined, routeLocked:false}), 'Трасса сброшена.');
        } else if (action === 'rebuild') {
          if (selectedWire()) routeLinks([selected.id], 'Маршрут провода перестроен.');
        } else if (action === 'manual-wire') {
          const link = selectedWire();
          if (link) { manual = {linkId:link.id, points:[]}; render(); }
        } else if (action === 'del') {
          if (selected?.kind === 'device') {
            const ids = multi.size ? [...multi] : [selected.id];
            let next = project;
            for (const id of ids) next = M.remove(next, id);
            multi.clear(); selected = null;
            applyProject(next, 'Аппарат удалён вместе со связями.');
          } else if (selected?.kind === 'mount') {
            applyProject(M.removeMounting(project, boardId, selected.id), 'Элемент удалён.');
            selected = null;
          }
        } else if (action === 'dup') {
          const ids = multi.size ? [...multi] : (selected?.kind === 'device' ? [selected.id] : []);
          let next = project;
          for (const id of ids) next = M.duplicateDevice(next, id, () => idOf('d'));
          multi.clear(); selected = null;
          applyProject(next, 'Аппарат продублирован.');
        } else if (action === 'rail') {
          const device = selected?.kind === 'device'
            ? boardOf().devices.find(item => item.id === selected.id) : null;
          if (device) {
            const bound = P.bindRail(boardOf(), device);
            if (!bound) throw Error('В щите нет DIN-рейки.');
            applyProject(M.placeDevice(project, boardId, device.id, {x:bound.x, y:bound.y}), 'Аппарат на DIN-рейке.');
          }
        } else if (action === 'accessories') {
          const chosen = (boardOf().devices || []).filter(device => multi.has(device.id));
          const rects = chosen.map(device => deviceRect(device));
          if (!rects.length) return;
          const left = Math.min(...rects.map(rect => rect.x));
          const right = Math.max(...rects.map(rect => rect.x + rect.w));
          const top = Math.min(...rects.map(rect => rect.y));
          const sku = chosen[0] ? (M.catalog.devices[chosen[0].part]?.sku || '') : '';
          const plate = /NSYTRV2/.test(sku) ? 'trEndPlate22' : 'trEndPlate42';
          let next = project;
          next = M.addMounting(next, boardId, plate, {x:Math.max(0, left - 3), y:top, label:'Заглушка ' + sku, w:2.2, h:48});
          next = M.addMounting(next, boardId, plate, {x:right + 1, y:top, label:'Заглушка ' + sku, w:2.2, h:48});
          next = M.addMounting(next, boardId, 'trStopClip', {x:Math.max(0, left - 10), y:top, label:'Фиксатор рейки', w:5.2, h:48});
          applyProject(next, 'Добавлены заглушки и фиксатор рейки.');
        } else if (action === 'bridge') {
          const ids = [...multi];
          try { applyProject(M.addBridge(project, boardId, ids, {poles:ids.length}),
            'Перемычка установлена: ' + ids.length + ' контактов.'); }
          catch (error) { fail(error); }
        } else if (action === 'rotate-device') {
          if (selected?.kind === 'device') rotateDevice(selected.id);
        } else if (action === 'rotate') {
          const item = (boardOf().mountings || []).find(entry => entry.id === selected?.id);
          if (item) {
            const rotation = (item.rotation + 90) % 360;
            const turned = rotation === 90 || rotation === 270;
            applyProject(M.editMounting(project, boardId, item.id,
              {rotation, w:turned ? item.h : item.w, h:turned ? item.w : item.h}), 'Элемент повёрнут.');
          }
        } else if (action === 'audit-devices') {
          const issues = P.audit(boardOf());
          message = issues.length ? issues.slice(0, 4).map(item => item.text).join('; ') : 'Зазоры и глубина в норме.';
          render();
        }
      } catch (error) { fail(error); }
    });

    const keydown = event => {
      if (event.key === 'Escape') {
        if (menu) { closeMenu(); return; }
        if (manual) { manual = null; render(); }
        else if (full) { full = false; overlay.classList.remove('is-full'); render(); }
        else close();
        return;
      }
      if (event.key === 'Enter' && manual) { finishManual(); return; }
      const tag = String(event.target?.tagName || '').toUpperCase();
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if (mod && key === 'y') { event.preventDefault(); redo(); return; }
      if (mod && key === 'd') {
        event.preventDefault();
        const ids = multi.size ? [...multi] : (selected?.kind === 'device' ? [selected.id] : []);
        if (!ids.length) return;
        let next = project;
        for (const id of ids) next = M.duplicateDevice(next, id, () => idOf('d'));
        multi.clear(); selected = null;
        applyProject(next, 'Аппарат продублирован.');
        return;
      }
      if (mod && key === 'a') {
        event.preventDefault();
        multi = new Set((boardOf().devices || []).map(device => device.id));
        selected = multi.size ? {kind:'device', id:[...multi][0]} : null;
        render();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelection(); return; }
      if (key === 'r' && selected?.kind === 'device') { rotateDevice(selected.id); return; }
      if (selected?.kind === 'device' && event.key.startsWith('Arrow')) {
        event.preventDefault();
        const step = event.shiftKey ? grid * 10 : grid;
        if (event.key === 'ArrowLeft') nudge(-step, 0);
        if (event.key === 'ArrowRight') nudge(step, 0);
        if (event.key === 'ArrowUp') nudge(0, -step);
        if (event.key === 'ArrowDown') nudge(0, step);
      }
    };
    document.addEventListener('keydown', keydown);
    const close = () => {
      if (manual) finishManual();
      document.removeEventListener('keydown', keydown);
      overlay.remove();
      if (options.onClose) options.onClose(project);
    };
    q('close').onclick = close;
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });

    if (!boardOf().case) {
      try { applyProject(M.setCase(project, boardId, {width:600, height:800, depth:200,
        material:'steel', ip:'IP31', ventilation:'none'}), 'Корпус 600×800×200 мм добавлен.'); }
      catch (error) { console.error(error); }
    }
    // Раздельные винтовые шины N и PE добавляются при первом открытии щита.
    try {
      const next = M.ensureBusbars(project, boardId);
      if (next !== project) { historyStack = []; project = next; if (options.onChange) options.onChange(project); }
    } catch (error) { console.error(error); }
    render();
    return {close, get project() { return project; }};
  }

  return {open};
})();

if (typeof module !== 'undefined') module.exports = StudioMountView;
