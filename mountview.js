'use strict';

// Физическая компоновка щита в миллиметрах: корпус, монтажные элементы,
// аппараты и карта нагрева. Отдельное окно редактора, чтобы не мешать
// однолинейной схеме и сетке DIN-реек.
const StudioMountView = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const H = typeof module === 'undefined' ? StudioHardware : require('./hardware.js');
  const TH = typeof module === 'undefined' ? StudioThermal : require('./thermal.js');
  const colors = Object.freeze({'Рейки':'#d8e2df','Панели':'#e8e2d4','Каналы':'#e2e8f0','Шины':'#f0d9b0',
    'Клеммы':'#d9e8d4','Блоки':'#d6e0ee','Вводы':'#e7d6e4','Вентиляция':'#d4e8ea','Климат':'#f3d2c4',
    'Дверь':'#e0d9f0','Заглушки':'#e8e8e8','Крепления':'#e0e6e8'});
  const NS = 'http://www.w3.org/2000/svg';
  const node = (tag, attrs = {}, text) => {
    const element = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const html = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const round = value => Math.round(Number(value) || 0);
  const snap = (value, step) => Math.round(value / step) * step;

  function open(input, options = {}) {
    let project = M.validate(input);
    let boardId = options.boardId || project.id;
    let selected = null;
    let grid = 5;
    let heat = false;
    const caseOf = board => board.case || {width:600, height:800, depth:200, material:'steel', ip:'IP31', ventilation:'none', typical:true};
    const boardOf = () => M.boardOf(project, boardId) || project;

    const overlay = html('div', 'mount-overlay');
    overlay.innerHTML = `
      <div class="mount-window" role="dialog" aria-label="Физическая компоновка">
        <div class="mount-head"><div><p class="eyebrow">Физическая компоновка · миллиметры</p><h2 data-mv-title></h2></div>
        <div class="group"><label class="mount-check"><input type="checkbox" data-mv-heat> Карта нагрева</label>
        <label>Сетка<select data-mv-grid><option value="1">1 мм</option><option value="5" selected>5 мм</option><option value="10">10 мм</option></select></label>
        <button type="button" data-mv-fit>Вписать</button><button type="button" data-mv-close>Закрыть</button></div></div>
        <div class="mount-body">
          <aside class="mount-palette"><h3>Монтажные элементы</h3>
            <label>Категория<select data-mv-category></select></label>
            <label>Элемент<select data-mv-type></select></label>
            <button type="button" data-mv-add>Добавить элемент</button>
            <p class="fine" data-mv-palette-note></p>
            <h3>Корпус, мм</h3>
            <form data-mv-case><div class="pair"><label>Ширина<input name="width" type="number" min="150" max="3000"></label>
            <label>Высота<input name="height" type="number" min="150" max="3000"></label></div>
            <div class="pair"><label>Глубина<input name="depth" type="number" min="60" max="1000"></label>
            <label>IP<select name="ip"><option>IP20</option><option>IP31</option><option>IP54</option><option>IP65</option></select></label></div>
            <label>Материал<select name="material"><option value="steel">Сталь</option><option value="stainless">Нержавеющая сталь</option><option value="plastic">Пластик</option><option value="polyester">Полиэстер</option></select></label>
            <label>Вентиляция<select name="ventilation"><option value="none">Нет</option><option value="passive">Пассивная</option><option value="forced">Принудительная</option></select></label>
            <label>Модель корпуса<input name="enclosure" maxlength="60" placeholder="Производитель и артикул"></label>
            <button>Применить корпус</button></form></aside>
          <section class="mount-stage"><svg data-mv-svg role="img" aria-label="План щита в миллиметрах"></svg>
            <p class="fine" data-mv-hint>Перетащите элемент мышью. Щелчок выбирает элемент и открывает свойства.</p></section>
          <aside class="mount-props"><h3>Свойства элемента</h3><form data-mv-prop>
            <p class="fine" data-mv-prop-empty>Выберите элемент на плане.</p>
            <div data-mv-prop-fields hidden><label>Подпись<input name="label" maxlength="40"></label>
            <div class="pair"><label>X, мм<input name="x" type="number" min="0" max="5000"></label>
            <label>Y, мм<input name="y" type="number" min="0" max="5000"></label></div>
            <div class="pair"><label>Ширина<input name="w" type="number" min="5" max="3000"></label>
            <label>Высота<input name="h" type="number" min="5" max="3000"></label></div>
            <label>Поворот<select name="rotation"><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>
            <label>Примечание<input name="note" maxlength="120"></label>
            <button>Применить</button><div class="group"><button type="button" data-mv-rotate>Повернуть</button>
            <button type="button" data-mv-delete>Удалить</button></div></div></form>
            <button type="button" data-mv-fix>Исправить наложения</button>
            <h3>Диагностика</h3><div data-mv-audit class="mount-audit"></div></aside>
        </div>
      </div>`;
    document.body.append(overlay);
    const q = key => overlay.querySelector('[data-mv-' + key + ']');
    const svg = q('svg'), title = q('title');

    function apply(next) {
      project = M.validate(next);
      if (!M.boardOf(project, boardId)) boardId = project.id;
      if (options.onChange) options.onChange(project);
      render();
    }

    function renderPalette() {
      const categories = q('category');
      const all = html('option', '', 'Все категории');
      all.value = '';
      categories.replaceChildren(all);
      for (const category of H.categories) {
        const option = html('option', '', category);
        option.value = category;
        categories.append(option);
      }
      fillTypes();
    }

    function fillTypes() {
      const category = q('category').value;
      const select = q('type');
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

    function boardCase() { return caseOf(boardOf()); }

    function mmPoint(event) {
      const rect = svg.getBoundingClientRect();
      const viewBox = svg.viewBox.baseVal;
      const scale = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
      const ox = (rect.width - viewBox.width * scale) / 2, oy = (rect.height - viewBox.height * scale) / 2;
      return {x:(event.clientX - rect.left - ox) / scale + viewBox.x - 60,
        y:(event.clientY - rect.top - oy) / scale + viewBox.y - 60};
    }

    function render() {
      const board = boardOf(), box = boardCase();
      title.textContent = board.designation + ' · ' + board.title + ' · ' + box.width + '×' + box.height + '×' + box.depth + ' мм';
      svg.setAttribute('viewBox', '0 0 ' + (box.width + 120) + ' ' + (box.height + 120));
      svg.replaceChildren();
      svg.append(node('rect', {x:0, y:0, width:box.width + 120, height:box.height + 120, fill:'#f4f7f6'}));
      svg.append(node('rect', {x:60, y:60, width:box.width, height:box.height, fill:'#fff', stroke:'#22343a', 'stroke-width':2}));
      // Линейки в миллиметрах.
      for (let x = 0; x <= box.width; x += 100) {
        svg.append(node('line', {x1:60 + x, y1:44, x2:60 + x, y2:60, stroke:'#5c6b68'}));
        svg.append(node('text', {x:60 + x, y:38, 'font-size':12, 'text-anchor':'middle', fill:'#5c6b68'}, String(x)));
        svg.append(node('line', {x1:60 + x, y1:60, x2:60 + x, y2:60 + box.height, stroke:'#e6ecea', 'stroke-width':1}));
      }
      for (let y = 0; y <= box.height; y += 100) {
        svg.append(node('line', {x1:44, y1:60 + y, x2:60, y2:60 + y, stroke:'#5c6b68'}));
        svg.append(node('text', {x:40, y:64 + y, 'font-size':12, 'text-anchor':'end', fill:'#5c6b68'}, String(y)));
        svg.append(node('line', {x1:60, y1:60 + y, x2:60 + box.width, y2:60 + y, stroke:'#e6ecea', 'stroke-width':1}));
      }
      const heatData = heat ? TH.analyze(project) : null;
      const heatBoard = heatData?.boards.find(item => item.board.id === board.id);
      // Аппараты: физические блоки на рейках.
      const boxMap = new Map();
      const offsetY = Math.max(0, (box.height - (board.rows.length * 110 + 80)) / 2);
      const devices = [];
      for (const device of board.devices) {
        const spec = M.catalog.devices[device.part] || {width:1};
        const x = 20 + device.slot * 17.5, y = 80 + offsetY + device.row * 110;
        const width = Math.max(17.5, spec.width * 17.5);
        devices.push({device, x, y, width, height:90});
      }
      for (const entry of devices) {
        const rowHeat = heatBoard ? Math.max(...(heatBoard.grid[entry.device.row] || [heatBoard.ambient])) : null;
        const fill = heat ? (rowHeat ? TH.colour(rowHeat, heatBoard.ambient) : '#e8eeec') : '#eef2f1';
        const group = node('g', {'data-mv-device':entry.device.id});
        group.append(node('rect', {x:60 + entry.x, y:60 + entry.y, width:entry.width, height:entry.height,
          fill, stroke:'#5c7a72', 'stroke-width':1}));
        group.append(node('text', {x:60 + entry.x + 2, y:60 + entry.y + 14, 'font-size':11, fill:'#22343a'}, entry.device.tag));
        if (heat && rowHeat) group.append(node('text', {x:60 + entry.x + 2, y:60 + entry.y + entry.height - 4,
          'font-size':10, fill:'#5c3a1c'}, rowHeat.toFixed(0) + ' °C'));
        svg.append(group);
      }
      // Монтажные элементы.
      const list = board.mountings || [];
      list.forEach(item => {
        const spec = H.types[item.type];
        const toggle = item.rotation === 90 || item.rotation === 270;
        const width = toggle ? item.h : item.w, height = toggle ? item.w : item.h;
        const group = node('g', {'data-mv-mount':item.id, tabindex:'0', role:'button',
          'aria-label':(item.label || spec.name)});
        const rect = node('rect', {x:60 + item.x, y:60 + item.y, width, height,
          fill:colors[spec.category] || '#e6ecea', stroke:selected === item.id ? '#b2541c' : '#6d807a',
          'stroke-width':selected === item.id ? 3 : 1, 'fill-opacity':item.type === 'backPanel' ? .45 : .9});
        group.append(rect);
        group.append(node('text', {x:60 + item.x + 4, y:60 + item.y + 14, 'font-size':11, fill:'#24343a'},
          (item.label || spec.name).slice(0, 34)));
        group.append(node('text', {x:60 + item.x + 4, y:60 + item.y + 28, 'font-size':10, fill:'#5c6b68'},
          width + '×' + height));
        group.append(node('title', {}, spec.name + ' ' + item.w + '×' + item.h + '×' + spec.d + ' мм'));
        svg.append(group);
      });
      q('prop-empty').hidden = !!selected;
      q('prop-fields').hidden = !selected;
      if (selected) {
        const item = list.find(entry => entry.id === selected);
        if (!item) selected = null;
        else {
          const form = q('prop').elements;
          form.label.value = item.label || '';
          form.x.value = item.x; form.y.value = item.y; form.w.value = item.w; form.h.value = item.h;
          form.rotation.value = String(item.rotation);
          form.note.value = item.note || '';
        }
      }
      const box2 = boardCase();
      const audit = [...H.audit(list, box2)];
      if (heatBoard) {
        audit.unshift({level:heatBoard.pass ? 'ok' : 'critical',
          text:'Оценка ΔT = ' + heatBoard.rise + ' K, допустимо ' + heatBoard.riseLimit +
            ' K (предварительно, IEC TR 60890; не заменяет IEC 61439-1).'});
      }
      if (!list.length) audit.push({level:'warning', text:'Монтажные элементы не добавлены.'});
      const holder = q('audit');
      holder.replaceChildren();
      for (const item of audit) holder.append(html('p', 'mount-audit-item ' + item.level, item.text));
      const caseForm = q('case').elements;
      caseForm.width.value = box2.width; caseForm.height.value = box2.height; caseForm.depth.value = box2.depth;
      caseForm.ip.value = box2.ip; caseForm.material.value = box2.material;
      caseForm.ventilation.value = box2.ventilation; caseForm.enclosure.value = box2.enclosure || '';
    }

    let drag = null;
    svg.addEventListener('pointerdown', event => {
      const mount = event.target.closest('[data-mv-mount]');
      const device = event.target.closest('[data-mv-device]');
      if (mount) {
        selected = mount.dataset.mvMount;
        const item = (boardOf().mountings || []).find(entry => entry.id === selected);
        drag = {id:selected, start:mmPoint(event), origin:{x:item.x, y:item.y}, moved:false};
        svg.setPointerCapture(event.pointerId);
        render();
        return;
      }
      if (device && options.onDevice) {
        options.onDevice(device.dataset.mvDevice);
        return;
      }
      selected = null;
      render();
    });
    svg.addEventListener('pointermove', event => {
      if (!drag) return;
      const point = mmPoint(event);
      const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
      if (Math.hypot(dx, dy) > 2) drag.moved = true;
      if (!drag.moved) return;
      const item = (boardOf().mountings || []).find(entry => entry.id === drag.id);
      if (!item) return;
      const x = Math.max(0, snap(drag.origin.x + dx, grid));
      const y = Math.max(0, snap(drag.origin.y + dy, grid));
      const group = svg.querySelector('[data-mv-mount="' + drag.id + '"]');
      group?.setAttribute('transform', 'translate(' + (x - item.x) + ' ' + (y - item.y) + ')');
    });
    svg.addEventListener('pointerup', event => {
      if (!drag) return;
      const current = drag; drag = null;
      if (current.moved) {
        const point = mmPoint(event);
        const item = (boardOf().mountings || []).find(entry => entry.id === current.id);
        const x = Math.max(0, snap(current.origin.x + point.x - current.start.x, grid));
        const y = Math.max(0, snap(current.origin.y + point.y - current.start.y, grid));
        try { apply(M.moveMounting(project, boardId, current.id, {x, y})); }
        catch (error) { console.error(error); }
      } else render();
    });

    q('category').onchange = fillTypes;
    q('type').onchange = fillTypes;
    q('add').onclick = () => {
      const type = q('type').value;
      const spec = H.types[type];
      if (!spec) return;
      const box2 = boardCase();
      const list = boardOf().mountings || [];
      const width = Math.min(Math.max(20, spec.w), box2.width - 40);
      const height = Math.min(Math.max(20, spec.h), box2.height - 40);
      const overlaps = (x, y) => list.some(item => {
        const turned = item.rotation === 90 || item.rotation === 270;
        const iw = turned ? item.h : item.w, ih = turned ? item.w : item.h;
        return x < item.x + iw && item.x < x + width && y < item.y + ih && item.y < y + height;
      });
      let x = 20, y = 20;
      for (let step = 0; step < 80 && overlaps(x, y); step++) {
        y += 10;
        if (y + height > box2.height - 20) { y = 20; x += 20; }
      }
      try { apply(M.addMounting(project, boardId, type, {x, y, w:width, h:height, label:''})); }
      catch (error) { q('palette-note').textContent = error.message; }
    };
    q('prop').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget.elements, item = selected;
      if (!item) return;
      try {
        apply(M.editMounting(project, boardId, item, {
          label:form.label.value, x:Number(form.x.value), y:Number(form.y.value),
          w:Number(form.w.value), h:Number(form.h.value),
          rotation:Number(form.rotation.value), note:form.note.value,
        }));
      } catch (error) { q('audit').textContent = error.message; }
    };
    q('rotate').onclick = () => {
      const item = (boardOf().mountings || []).find(entry => entry.id === selected);
      if (!item) return;
      const rotation = (item.rotation + 90) % 360;
      const turned = rotation === 90 || rotation === 270;
      try { apply(M.editMounting(project, boardId, item.id, {rotation, w:turned ? item.h : item.w, h:turned ? item.w : item.h})); }
      catch (error) { q('audit').textContent = error.message; }
    };
    q('delete').onclick = () => {
      if (!selected) return;
      try { apply(M.removeMounting(project, boardId, selected)); selected = null; }
      catch (error) { q('audit').textContent = error.message; }
    };
    q('fix').onclick = () => {
      try { apply(M.fixMountings(project, boardId)); } catch (error) { q('audit').textContent = error.message; }
    };
    q('case').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget.elements;
      try {
        apply(M.setCase(project, boardId, {width:Number(form.width.value), height:Number(form.height.value),
          depth:Number(form.depth.value), material:form.material.value, ip:form.ip.value,
          ventilation:form.ventilation.value, enclosure:form.enclosure.value}));
      } catch (error) { q('audit').textContent = error.message; }
    };
    q('heat').onchange = event => { heat = event.currentTarget.checked; render(); };
    q('grid').onchange = event => { grid = Number(event.currentTarget.value); };
    q('fit').onclick = () => render();
    const close = () => { overlay.remove(); if (options.onClose) options.onClose(); };
    q('close').onclick = close;
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
    const esc = event => { if (event.key === 'Escape') { document.removeEventListener('keydown', esc); close(); } };
    document.addEventListener('keydown', esc);
    if (!M.boardOf(project, boardId)?.case) {
      const fallback = {width:600, height:800, depth:200, material:'steel', ip:'IP31',
        ventilation:'none', enclosure:'', typical:true};
      try { apply(M.setCase(project, boardId, fallback)); } catch (error) { console.error(error); }
    }
    renderPalette();
    render();
    return {close, get project() { return project; }};
  }

  return {open};
})();

if (typeof module !== 'undefined') module.exports = StudioMountView;
