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

  function open(input, options = {}) {
    let project = M.validate(input);
    let boardId = options.boardId || project.id;
    let selected = null;              // {kind, id}
    let multi = new Set();
    let grid = 5, snapRail = true, heat = false, full = false;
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
              <label>Сетка<select data-mv-grid><option value="1">1 мм</option><option value="5" selected>5 мм</option><option value="10">10 мм</option></select></label>
              <label class="mount-check"><input type="checkbox" data-mv-snap checked> К рейке</label>
              <label class="mount-check"><input type="checkbox" data-mv-heat> Карта нагрева</label>
              <button type="button" data-mv-zoom-out>−</button><button type="button" data-mv-zoom-in>+</button>
              <button type="button" data-mv-fit>Вписать</button>
            </div>
            <div class="stage-scroll"><svg data-mv-svg role="img" aria-label="План щита в миллиметрах"></svg></div>
            <p class="fine" data-mv-hint>Перетащите аппарат или элемент. Shift — выбор нескольких, рамкой не выделяется.</p>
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
      project = M.validate(next);
      if (note) message = note;
      if (!M.boardOf(project, boardId)) boardId = project.id;
      if (options.onChange) options.onChange(project);
      render();
    }
    function fail(error) { message = error.message; render(); }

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
          data.icn ? 'Icn ' + data.icn + ' кА' : 'Icn: нет данных',
          data.dims.height ? data.dims.width + '×' + data.dims.height + '×' + data.dims.depth + ' мм' : 'габариты: нет данных',
          data.torque ? 'момент ' + data.torque + ' Н·м' : 'момент: нет данных',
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

    function render() {
      if (!M.boardOf(project, boardId)) boardId = project.id;
      const board = boardOf(), box = caseOf(board);
      const routes = refreshRoute();
      const devices = (board.devices || []).map(device => ({device, rect:deviceRect(device)}));
      const mounts = board.mountings || [];
      const ducts = routes.ducts || [];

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

      const heatData = heat ? TH.analyze(project) : null;
      const heatBoard = heatData ? heatData.boards.find(item => item.board.id === board.id) : null;

      // Кабельные каналы подсвечены: видно, где идёт автоматическая трасса.
      for (const duct of ducts) {
        stage.append(node('rect', {x:60 + duct.x, y:60 + duct.y, width:duct.w, height:duct.h,
          fill:'#cfe3f0', 'fill-opacity':.55, stroke:'#7fa6c1', 'stroke-dasharray':'4 3'}));
      }

      // Монтажные элементы.
      mounts.forEach(item => {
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
        group.append(node('title', {}, spec.name + ' ' + item.w + '×' + item.h + '×' + spec.d + ' мм'));
        stage.append(group);
      });

      // Аппараты с физическими размерами.
      for (const entry of devices) {
        const {device, rect} = entry;
        const spec = M.catalog.devices[device.part] || {width:1};
        const selectedNow = (selected && selected.kind === 'device' && selected.id === device.id) ||
          multi.has(device.id);
        const row = device.row || 0;
        const rowHeat = heatBoard ? Math.max(...(heatBoard.grid[row] || [heatBoard.ambient])) : null;
        const fill = heat && rowHeat ? TH.colour(rowHeat, heatBoard.ambient) : '#eef2f1';
        const group = node('g', {'data-mv-device':device.id, tabindex:'0', role:'button',
          'aria-label':device.tag + ' ' + spec.name});
        group.append(node('rect', {x:60 + rect.x, y:60 + rect.y, width:rect.w, height:rect.h,
          fill, stroke:selectedNow ? '#b2541c' : '#5c7a72', 'stroke-width':selectedNow ? 3 : 1,
          'data-mv-hit':device.id}));
        group.append(node('text', {x:60 + rect.x + 2, y:60 + rect.y + 13, 'font-size':10,
          fill:'#22343a', 'pointer-events':'none'}, device.tag));
        if (rect.w >= 34) group.append(node('text', {x:60 + rect.x + 2, y:60 + rect.y + 25,
          'font-size':9, fill:'#5c6b68', 'pointer-events':'none'}, spec.sku || (spec.width + 'М')));
        if (heat && rowHeat) group.append(node('text', {x:60 + rect.x + 2, y:60 + rect.y + rect.h - 4,
          'font-size':9, fill:'#5c3a1c', 'pointer-events':'none'}, rowHeat.toFixed(0) + ' °C'));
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

      // Проводники по построенным трассам; длина с запасом.
      const routeById = new Map((routes.routes || []).map(route => [route.link.id, route]));
      for (const link of board.links || []) {
        const route = routeById.get(link.id);
        if (!route) continue;
        const selectedNow = selected && selected.kind === 'wire' && selected.id === link.id;
        const points = route.points.map(point => (60 + point.x) + ',' + (60 + point.y)).join(' ');
        const poly = node('polyline', {points, fill:'none',
          stroke:wireColors[link.color || 'blue'] || '#2879cd',
          'stroke-width':selectedNow ? 3 : Math.max(1, Math.min(3, (Number(link.section) || 1.5) / 2)),
          'stroke-opacity':.9, 'stroke-linejoin':'round', 'data-mv-wire':link.id,
          'pointer-events':'stroke'});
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
        if (duct.percent >= 40) audit.push({level:duct.percent >= 60 ? 'critical' : 'warning',
          text:'Канал «' + duct.name + '»: заполнение ' + duct.percent + ' % (' + duct.used + ' из ' + duct.capacity + ')'});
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
        holder.innerHTML = `<h3>Выбрано аппаратов: ${multi.size}</h3>
          <p class="fine">Выравнивание по краям группы.</p>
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
            <button type="button" data-mv-act="dup">Дублировать</button>
            <button type="button" data-mv-act="del">Удалить</button></div>
          <h3>Инженерные данные</h3>
          <dl class="spec-list">
            <dt>Icn</dt><dd>${data.icn ? data.icn + ' кА' : 'нет данных'}</dd>
            <dt>Icu / Ics</dt><dd>${data.icu || '—'} / ${data.ics || '—'}</dd>
            <dt>I²t</dt><dd>${data.i2t ?? 'нет данных'}</dd>
            <dt>Габариты</dt><dd>${data.dims.width}×${data.dims.height ?? '—'}×${data.dims.depth ?? '—'} мм</dd>
            <dt>Потери</dt><dd>${data.losses ? data.losses + ' Вт' : 'нет данных'}</dd>
            <dt>Клеммы</dt><dd>${data.terminalSection ? data.terminalSection + ' мм²' : 'нет данных'}</dd>
            <dt>Момент</dt><dd>${data.torque ? data.torque + ' Н·м' : 'нет данных'}</dd>
          </dl>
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
            <button>Применить</button></form>
          <div class="group"><button type="button" data-mv-act="rotate">Повернуть</button>
          <button type="button" data-mv-act="del">Удалить</button></div>`;
        holder.querySelector('[name=rotation]').value = String(item.rotation);
        holder.querySelector('form').onsubmit = event => {
          event.preventDefault();
          const form = event.currentTarget.elements;
          try {
            applyProject(M.editMounting(project, boardId, item.id, {label:form.label.value,
              x:Number(form.x.value), y:Number(form.y.value), w:Number(form.w.value),
              h:Number(form.h.value), rotation:Number(form.rotation.value)}), 'Элемент обновлён.');
          } catch (error) { fail(error); }
        };
        return;
      }
      if (selected.kind === 'wire') {
        const link = (board.links || []).find(item => item.id === selected.id);
        if (!link) { selected = null; return renderProps(routes); }
        const route = routeById.get(link.id);
        const {a, b} = wireEndpoints(link, board);
        const length = route ? DR.lengthOf(route, {}) : null;
        holder.innerHTML = `<h3>Провод ${escape(link.tag)}</h3>
          <p class="fine">${escape((a?.tag || '—') + ' · ' + link.a.pin + ' → ' + (b?.tag || '—') + ' · ' + link.b.pin)}</p>
          <form data-mv-form="wire">
            <div class="pair"><label>Марка<input name="mark" maxlength="40" value="${escape(link.mark || '')}"></label>
              <label>Сечение, мм²<input name="section" type="number" step="any" min="0.14" max="300" value="${link.section ?? ''}"></label></div>
            <div class="pair"><label>Цвет<select name="color">${Object.keys(wireColors).map(key =>
              `<option value="${key}"${link.color === key ? ' selected' : ''}>${key}</option>`).join('')}</select></label>
              <label>Фаза<select name="phase">${['','L','L1','L2','L3','N','PE'].map(value =>
                `<option value="${value}"${(link.phase || '') === value ? ' selected' : ''}>${value || '—'}</option>`).join('')}</select></label></div>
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

    // --- События ----------------------------------------------------------
    let drag = null;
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
        drag = {kind:'device', ids:[...multi], start:mmPoint(event),
          origin:new Map([...multi].map(item => {
            const target = boardOf().devices.find(entry => entry.id === item);
            return [item, {...deviceRect(target)}];
          })),
          primary:device ? {...deviceRect(device)} : null, moved:false};
        svg.setPointerCapture(event.pointerId);
        render();
        return;
      }
      if (mountGroup) {
        const id = mountGroup.dataset.mvMount;
        selected = {kind:'mount', id};
        multi.clear();
        const item = (boardOf().mountings || []).find(entry => entry.id === id);
        drag = {kind:'mount', id, start:mmPoint(event), origin:{x:item.x, y:item.y}, moved:false};
        svg.setPointerCapture(event.pointerId);
        render();
        return;
      }
      selected = null; multi.clear();
      render();
    });

    svg.addEventListener('pointermove', event => {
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
          group.setAttribute('transform', 'translate(' + (snap(dx, grid)) + ' ' + (snap(dy, grid)) + ')');
        }
      } else {
        const group = svg.querySelector('[data-mv-mount="' + drag.id + '"]');
        group?.setAttribute('transform', 'translate(' + snap(dx, grid) + ' ' + snap(dy, grid) + ')');
      }
    });

    svg.addEventListener('pointerup', event => {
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
              const bound = P.bindRail(M.boardOf(next, boardId), {...device, mm:{...origin, x, y}});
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
    q('snap').onchange = event => { snapRail = event.currentTarget.checked; };
    q('heat').onchange = event => { heat = event.currentTarget.checked; render(); };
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
        if (manual) { manual = null; render(); }
        else if (full) { full = false; overlay.classList.remove('is-full'); render(); }
        else close();
      }
      if (event.key === 'Enter' && manual) finishManual();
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
    render();
    return {close, get project() { return project; }};
  }

  return {open};
})();

if (typeof module !== 'undefined') module.exports = StudioMountView;
