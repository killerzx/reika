'use strict';

// Комплект документации проекта: титульный лист, общая схема электроснабжения,
// общая компоновка, схемы и компоновки каждого щита, схемы соединений, журналы,
// спецификации, расчёты и результаты проверок. Один многостраничный PDF.
// Рамка и основная надпись — ГОСТ 2.104 (форма 1), формат листа выбирает пользователь.
const StudioDocs = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const U = typeof module === 'undefined' ? StudioMulti : require('./multi.js');
  const E = typeof module === 'undefined' ? StudioExports : require('./exports.js');
  const L = typeof module === 'undefined' ? StudioLine : require('./linediagram.js');
  const P = typeof module === 'undefined' ? StudioProjectScheme : require('./projectscheme.js');
  const G = typeof module === 'undefined' ? StudioUgo : require('./ugo.js');
  const SC = typeof module === 'undefined' ? StudioShortCircuit : require('./shortcircuit.js');
  const SEL = typeof module === 'undefined' ? StudioSelectivity : require('./selectivity.js');
  const TH = typeof module === 'undefined' ? StudioThermal : require('./thermal.js');
  const H = typeof module === 'undefined' ? StudioHardware : require('./hardware.js');
  const PL = typeof module === 'undefined' ? StudioPlacement : require('./placement.js');
  const DR = typeof module === 'undefined' ? StudioDuctRoute : require('./ductroute.js');
  const OV = typeof module === 'undefined' ? StudioOverlap : require('./overlap.js');
  const LB = typeof module === 'undefined' ? StudioLabels : require('./labels.js');
  const MM = 72 / 25.4;
  const sizes = Object.freeze({A4:[297,210],A3:[420,297],A2:[594,420],A1:[841,594],A0:[1189,841]});
  const paper = E.internals.paper;
  const formats = Object.freeze(['A4','A3','A2','A1','A0']);

  function sheetSize(format) {
    const key = formats.includes(format) ? format : 'A4';
    const [width, height] = sizes[key];
    return {format:key, width:width * MM, height:height * MM};
  }

  function dateText() {
    return new Intl.DateTimeFormat('ru', {dateStyle:'short'}).format(new Date());
  }

  // Основная надпись и рамка в координатах A4; для других форматов масштабируется.
  function frame(page, info) {
    const left = 20 * MM, other = 5 * MM;
    const width = paper.width, height = paper.height;
    page.line(left, other, width - other, other, {color:'0.13 0.2 0.24', width:1.2});
    page.line(left, height - other, width - other, height - other, {color:'0.13 0.2 0.24', width:1.2});
    page.line(left, other, left, height - other, {color:'0.13 0.2 0.24', width:1.2});
    page.line(width - other, other, width - other, height - other, {color:'0.13 0.2 0.24', width:1.2});
    // Основная надпись 185 × 55 мм: ГОСТ 2.104, форма 1.
    const bw = 185 * MM, bh = 55 * MM;
    const bx = width - other - bw, by = height - other - bh;
    page.line(bx, by, bx + bw, by, {color:'0.13 0.2 0.24', width:1});
    page.line(bx, by, bx, by + bh, {color:'0.13 0.2 0.24', width:1});
    page.line(bx + 65 * MM, by, bx + 65 * MM, by + bh, {color:'0.13 0.2 0.24', width:.8});
    page.line(bx + 150 * MM, by, bx + 150 * MM, by + bh, {color:'0.13 0.2 0.24', width:.8});
    const fit = (value, maxWidth, size) => {
      let text = String(value || '');
      while (text.length > 1 && page.measure(text, size) > maxWidth) text = text.slice(0, -2) + '…';
      return text;
    };
    const center = (value, x, y, size, bold = false, maxWidth = 80 * MM, color) => {
      const text = fit(value, maxWidth, size);
      page.label(x - page.measure(text, size, bold) / 2, y, size, text, {bold, ...(color ? {color} : {})});
    };
    const middle = bx + 107.5 * MM;
    center(info.code || 'РП.01.00.00', middle, by + 7 * MM, 9, true, 80 * MM);
    center('Обозначение документа', middle, by + 12 * MM, 4.6, false, 80 * MM);
    center(info.title || 'Комплект документации', middle, by + 24 * MM, 8, true, 82 * MM);
    center(info.subtitle || '', middle, by + 29 * MM, 5.4, false, 82 * MM);
    center('Наименование', middle, by + 50 * MM, 4.6, false, 80 * MM);
    const right = bx + 151 * MM, rightWidth = 32 * MM;
    center('Масштаб', right + rightWidth / 2, by + 6 * MM, 4.6, false, rightWidth);
    center('1:' + (info.scale || 100), right + rightWidth / 2, by + 12 * MM, 7, true, rightWidth);
    center('Лист ' + info.sheet, right + rightWidth / 2, by + 19 * MM, 6, false, rightWidth);
    center('Листов ' + info.sheets, right + rightWidth / 2, by + 24 * MM, 6, false, rightWidth);
    center(info.organization || 'Рейка · учебный проект', right + rightWidth / 2, by + 30 * MM, 4.6, false, rightWidth);
    center('Разраб. ' + (info.author || '—'), bx + 32.5 * MM, by + 36 * MM, 5, false, 62 * MM);
    center('Пров. ' + (info.checker || '—'), bx + 32.5 * MM, by + 42 * MM, 5, false, 62 * MM);
    center('Дата ' + (info.date || dateText()), bx + 32.5 * MM, by + 48 * MM, 5, false, 62 * MM);
    center('Эскиз. Не для монтажа.', bx + 32.5 * MM, by + 52 * MM, 4.2, false, 62 * MM, '0.6 0.25 0.1');
  }

  function blank(title, project, fonts, withHead = true) {
    const page = E.internals.pdfPage(title, project.title, fonts);
    if (!withHead) {
      page.commands.length = 0;
    }
    return page;
  }

  function titlePage(p, fonts, options) {
    const page = blank('', p, fonts, false);
    const cx = paper.width / 2;
    const center = (value, y, size, opts = {}) => page.label(
      cx - page.measure(value, size, !!opts.bold) / 2, y, size, value, opts);
    center('КОМПЛЕКТ ДОКУМЕНТАЦИИ', 120, 22, {bold:true, color:'0.09 0.17 0.22'});
    center('Электрощитовое оборудование', 145, 12, {color:'0.3 0.42 0.5'});
    page.line(paper.margin, 162, paper.width - paper.margin, 162, {color:'0.6 0.67 0.7'});
    center(p.title, 210, 18, {bold:true});
    center('Щитов в проекте: ' + M.allBoards(p).length +
      ' · межщитовых связей: ' + (p.boardLinks || []).length, 238, 10);
    center('Аппаратов: ' + M.allBoards(p).reduce((sum, board) => sum + board.devices.length, 0) +
      ' · отходящих линий: ' + M.allBoards(p).reduce((sum, board) => sum + (board.lines || []).length, 0), 254, 10);
    center('Документ: ' + (options.code || 'РП.01.00.00'), 288, 9.5);
    center('Организация: ' + (options.organization || 'Рейка · учебный проект'), 304, 9.5);
    center('Дата: ' + (options.date || dateText()), 320, 9.5);
    center('Формат листов: ' + sheetSize(options.format).format, 336, 9.5);
    center('Состав: общая схема электроснабжения, общая компоновка,', 368, 8, {color:'0.35 0.45 0.5'});
    center('схемы и компоновки щитов, схемы соединений, кабельные журналы,', 380, 8, {color:'0.35 0.45 0.5'});
    center('спецификации, инженерные расчёты и результаты проверок.', 392, 8, {color:'0.35 0.45 0.5'});
    center('Эскизная документация. Не для монтажа.', 412, 8.5, {color:'0.6 0.25 0.1'});
    return page;
  }

  function box(x, y, width, height) {
    return {x, y, width, height};
  }

  // УГО берётся из единой библиотеки ugo.js — та же геометрия, что в редакторе.
  function glyph(page, node, x, y, w, h, scale) {
    G.toPdf(page, {...node, x:0, y:0}, {x, y, k:Math.max(.15, scale)});
  }

  // Однолинейная схема щита: все аппараты, ввод, проводники и подписи.
  function boardScheme(page, board, area, options = {}) {
    const model = L.layout(board);
    const k = Math.min(area.width / model.width, area.height / model.height);
    const ox = area.x + (area.width - model.width * k) / 2, oy = area.y;
    const tx = x => ox + x * k, ty = y => oy + y * k;
    // Подписи проводников берутся из общей раскладки: те же размеры, что в редакторе.
    const labels = LB.ofProject(board, model);
    for (const wire of model.wires) {
      for (let index = 1; index < wire.points.length; index++) {
        const a = wire.points[index - 1], b = wire.points[index];
        page.line(tx(a.x), ty(a.y), tx(b.x), ty(b.y), {color:'0.12 0.2 0.26', width:.7});
      }
    }
    for (const item of labels) {
      page.label(tx(item.x), ty(item.y), Math.max(3.2, 7.5 * k), item.value,
        {color:'0.25 0.35 0.4'});
    }
    for (const node of model.nodes) {
      const x = tx(node.x), y = ty(node.y), w = node.width * k, h = node.height * k;
      if (node.kind === 'inlet') {
        page.label(x, y - 8, Math.max(4, 8 * k), node.tag, {bold:true});
        node.cores.forEach((core, index) => {
          const cx = x + (13 + index * 26) * k;
          page.line(cx, y, cx, y + h, {color:'0.12 0.2 0.26', width:.7});
          page.label(cx - 2, y - 2, Math.max(3.4, 6.5 * k), core.label, {color:'0.2 0.4 0.45'});
        });
        page.label(x, y + h + 16, Math.max(3.2, 6 * k),
          node.cable.mark + ' ' + node.cable.cores + '×' + String(node.cable.section).replace('.', ',') + ' мм² · ' + node.system,
          {color:'0.3 0.4 0.45'});
        continue;
      }
      page.line(x, y, x + Math.max(1, w), y, {color:'0.12 0.2 0.26', width:.6});
      page.line(x, y + h, x + Math.max(1, w), y + h, {color:'0.12 0.2 0.26', width:.6});
      glyph(page, node, x, y, Math.max(2, w), h, Math.max(.3, k));
      page.label(x, y - 2, Math.max(4, 9 * k), node.tag, {bold:true});
      page.label(x, y + h + 7, Math.max(3.4, 7 * k), [node.rating, node.phase].filter(Boolean).join(' · '));
      if (node.sku && k > .55) page.label(x + w + 3, y + h + 7, Math.max(3, 6 * k), node.sku, {color:'0.45 0.55 0.6'});
      // Явная точка разделения PEN: отметка у аппарата, который её выполняет.
      const split = board.penSplit;
      if (split && split.at && split.at.deviceId === node.id &&
        (!split.at.boardId || split.at.boardId === board.id)) {
        const nBar = (board.devices || []).find(device => split.nBar && device.id === split.nBar.deviceId);
        const size = Math.max(3.4, 7 * k);
        page.label(x + w + 3, y + h + 18, size, 'Точка разделения PEN', {bold:true, color:'0.54 0.23 0.07'});
        page.label(x + w + 3, y + h + 28, size, 'PEN → N + PE', {color:'0.25 0.35 0.4'});
        page.label(x + w + 3, y + h + 38, size, 'Шина N: ' + (nBar ? nBar.tag : '—'), {color:'0.25 0.35 0.4'});
      }
    }
    if (options.connections) {
      for (const link of board.links) {
        const a = model.nodes.find(node => node.id === link.a.device);
        const b = model.nodes.find(node => node.id === link.b.device);
        if (!a || !b) continue;
        page.line(tx(a.x + a.width / 2), ty(a.y + a.height), tx(b.x + b.width / 2), ty(b.y),
          {color:'0.5 0.3 0.1', width:.8});
      }
    }
    return k;
  }

  // Разбиение общей схемы на листы: не больше трёх щитов и ограниченный габарит.
  function schemeChunks(p, area) {
    const model = P.layout(p);
    const items = [...model.items].sort((a, b) => (a.x - b.x) || (a.y - b.y));
    const bounds = chunk => {
      const width = Math.max(...chunk.map(entry => entry.x + entry.width)) - Math.min(...chunk.map(entry => entry.x));
      const height = Math.max(...chunk.map(entry => entry.y + entry.height)) - Math.min(...chunk.map(entry => entry.y));
      return {width, height};
    };
    const limit = area ? Math.min(area.width, area.height) : 0;
    const fits = chunk => {
      if (!area) return true;
      const {width, height} = bounds(chunk);
      const k = Math.min(area.width / Math.max(1, width), area.height / Math.max(1, height));
      return k >= .6 || chunk.length === 1;
    };
    // Делим группу пополам, пока обозначения остаются читаемыми (k ≥ 0,6) или пока не останется один щит.
    const split = chunk => chunk.length > 1 && !fits(chunk)
      ? [...split(chunk.slice(0, Math.ceil(chunk.length / 2))), ...split(chunk.slice(Math.ceil(chunk.length / 2)))]
      : [chunk];
    const chunks = split(items);
    return {model, chunks:chunks.map(chunk => chunk.map(item => item.board.id))};
  }

  // Лист общей схемы: выбранные щиты, их аппараты, вводы и межщитовые кабели.
  // Кабель, который уходит на другой лист, помечается ссылкой «см. лист N».
  function projectScheme(page, p, area, options = {}) {
    const model = options.model || P.layout(p);
    const ids = options.boards ? new Set(options.boards) : null;
    const items = ids ? model.items.filter(item => ids.has(item.board.id)) : model.items;
    if (!items.length) return 1;
    const minX = Math.min(...items.map(item => item.x));
    const minY = Math.min(...items.map(item => item.y));
    const spanX = Math.max(...items.map(item => item.x + item.width)) - minX;
    const spanY = Math.max(...items.map(item => item.y + item.height)) - minY;
    const k = Math.min(area.width / Math.max(1, spanX), area.height / Math.max(1, spanY));
    const ox = area.x + (area.width - spanX * k) / 2 - minX * k, oy = area.y - minY * k;
    const tx = x => ox + x * k, ty = y => oy + y * k;
    for (const item of items) {
      const x = tx(item.x), y = ty(item.y), w = item.width * k, h = item.height * k;
      page.line(x, y, x + w, y, {color:'0.16 0.27 0.34', width:.8});
      page.line(x, y + h, x + w, y + h, {color:'0.16 0.27 0.34', width:.8});
      page.line(x, y, x, y + h, {color:'0.16 0.27 0.34', width:.8});
      page.line(x + w, y, x + w, y + h, {color:'0.16 0.27 0.34', width:.8});
      page.label(x + 2, y + 8, Math.max(4, 8 * k), item.board.designation + ' · ' + item.board.title, {bold:true});
      if (item.collapsed) continue;
      for (const node of item.nodes) {
        const nx = tx(node.x), ny = ty(node.y);
        glyph(page, node, nx, ny, node.width * k, node.height * k, k);
        page.label(nx, ny - 1.5, Math.max(3.2, 6.5 * k), node.tag);
        page.label(nx, ny + node.height * k + 5, Math.max(2.8, 5.4 * k), node.rating || '');
      }
      for (const wire of item.wires) {
        for (let index = 1; index < wire.points.length; index++) {
          const a = wire.points[index - 1], b = wire.points[index];
          page.line(tx(a.x), ty(a.y), tx(b.x), ty(b.y), {color:'0.35 0.45 0.5', width:.4});
        }
      }
    }
    // Нижняя полоса кабелей для этого листа: не уходит под основную надпись.
    const localBottom = Math.max(...items.map(item => item.y + item.height));
    const cut = [];
    let drawn = 0;
    for (const link of model.links) {
      const inside = items.some(item => item.board.id === link.link.from.board) &&
        items.some(item => item.board.id === link.link.to.board);
      if (!inside) { cut.push(link); continue; }
      // Горизонтальный участок кабеля переносится к нижней границе листа.
      const lane = localBottom + 30 + (drawn % 4) * 16;
      const points = [link.points[0], link.points[1],
        {x:link.points[2].x, y:lane}, {x:link.points[3].x, y:lane},
        link.points[4], link.points[5]].filter(Boolean);
      for (let index = 1; index < points.length; index++) {
        const a = points[index - 1], b = points[index];
        page.line(tx(a.x), ty(a.y), tx(b.x), ty(b.y),
          {color:link.level === 'critical' ? '0.64 0.15 0.17' : '0.7 0.35 0.1', width:1.1});
      }
      page.label(tx((link.points[2].x + link.points[3].x) / 2) + 6, ty(lane) - 5,
        Math.max(3.4, 6.5 * k), link.label, {color:'0.55 0.29 0.07'});
      drawn++;
    }
    // Межлистовые ссылки: обозначение линии и номер листа продолжения.
    if (options.sheetOfBoard && cut.length) {
      cut.slice(0, 6).forEach((link, index) => {
        const sheet = options.sheetOfBoard(link.link.to.board);
        page.label(area.x, area.y + area.height - 14 - index * 10, 7,
          'Линия ' + link.link.tag + ' продолжается на листе ' + sheet, {color:'0.45 0.3 0.1'});
      });
    }
    return k;
  }

  // Лист условных графических обозначений с нормативными источниками.
  function legendPages(p, fonts) {
    const entries = G.legend();
    const perPage = 12;
    const pages = [];
    for (let start = 0; start < entries.length; start += perPage) {
      const page = blank('УСЛОВНЫЕ ОБОЗНАЧЕНИЯ И НОРМАТИВНЫЕ ИСТОЧНИКИ', p, fonts);
      let y = 100;
      entries.slice(start, start + perPage).forEach((entry, index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        const x = 60 + column * 380;
        const top = y + row * 52;
        const node = {kind:entry.kind, width:entry.kind === 'inlet' ? 90 : 60, height:58, poles:2,
          cores:[{label:'L1',color:'#c8d3da'},{label:'N',color:'#c8d3da'}]};
        G.toPdf(page, node, {x, y:top, k:.5});
        page.label(x + 50, top + 14, 9, entry.title, {bold:true});
        page.label(x + 50, top + 28, 7.5, 'Источник: ' + entry.source, {color:'0.4 0.45 0.5'});
        page.label(x + 50, top + 40, 7.5, 'Обозначение на схеме: ' + entry.kind, {color:'0.4 0.45 0.5'});
      });
      pages.push(page);
    }
    return pages;
  }

  // Физическая компоновка щита: корпус, рейки, аппараты и блок ввода.
  function boardLayout(page, board, area) {
    const g = M.geometry;
    const width = Math.max(...board.rows) * g.pitch + 2 * g.left;
    const height = g.top + board.rows.length * g.stride + 25;
    const k = Math.min(area.width / width, area.height / height);
    const ox = area.x + (area.width - width * k) / 2, oy = area.y;
    const tx = x => ox + x * k, ty = y => oy + y * k;
    const boxLines = (x, y, w, h, color = '0.16 0.27 0.34', size = .7) => {
      page.line(x, y, x + w, y, {color, width:size});
      page.line(x, y + h, x + w, y + h, {color, width:size});
      page.line(x, y, x, y + h, {color, width:size});
      page.line(x + w, y, x + w, y + h, {color, width:size});
    };
    boxLines(tx(40), ty(48), (width - 80) * k, (height - 78) * k);
    board.rows.forEach((slots, row) => {
      const y = ty(g.top + row * g.stride + 21);
      page.line(tx(g.left), y, tx(g.left + slots * g.pitch), y, {color:'0.2 0.3 0.36', width:1});
      page.line(tx(g.left), y + 23 * k, tx(g.left + slots * g.pitch), y + 23 * k, {color:'0.2 0.3 0.36', width:1});
      page.label(tx(g.left) - 26 * k, y + 14 * k, Math.max(4, 8 * k), 'DIN ' + (row + 1));
      for (let slot = 0; slot <= slots; slot += 6) {
        page.line(tx(g.left + slot * g.pitch), y, tx(g.left + slot * g.pitch), y + 23 * k,
          {color:'0.55 0.62 0.66', width:.3});
      }
    });
    for (const device of board.devices) {
      const part = M.catalog.devices[device.part];
      const x = tx(g.left + device.slot * g.pitch), y = ty(g.top + device.row * g.stride);
      const w = Math.max(4, part.width * g.pitch * k - 1), h = g.height * k;
      boxLines(x, y, w, h, '0.12 0.2 0.26', .6);
      page.label(x + 2, y + h * .55, Math.max(3.4, 7 * k), device.tag, {bold:true});
      if (k > .55) page.label(x + 2, y + h * .9, Math.max(3, 5.5 * k), part.rating || part.name);
    }
    for (const inlet of board.inlets || []) {
      const cores = M.inletCores(board, inlet);
      const x = tx(inlet.x || 100), y = ty(Math.max(30, inlet.y || 54));
      const w = Math.max(60, cores.length * 26) * k, h = (g.height + 8) * k;
      boxLines(x, y, w, h, '0.45 0.3 0.12', .7);
      cores.forEach((core, index) => {
        const cx = x + (13 + index * 26) * k;
        page.line(cx, y, cx, y + h, {color:'0.45 0.3 0.12', width:.5});
        page.label(cx - 1, y - 2, Math.max(3.2, 6 * k), core.label, {color:'0.4 0.3 0.15'});
      });
      page.label(x + w + 8, y + h * 0.6, Math.max(3.2, 6 * k),
        'Ввод · ' + inlet.cable.mark + ' ' + inlet.cable.cores + '×' +
        String(inlet.cable.section).replace('.', ',') + ' мм² · ' + inlet.system);
    }
  }

  // Общая компоновка щитов: корпуса, рейки и межщитовые кабели.
  // Таблица с рамкой: не заходит в основную надпись.
  function tablePages(p, title, cols, rows, foot, fonts, options = {}) {
    const pages = [];
    const bottom = options.bottom || 410;
    const xs = cols.map((_, i) => paper.margin + cols.slice(0, i).reduce((x, col) => x + col[1], 0));
    let page, y;
    const start = () => {
      page = E.internals.pdfPage(title, p.title, fonts);
      pages.push(page);
      cols.forEach(([heading], i) => page.label(xs[i], 117, 9, heading, {bold:true}));
      page.line(paper.margin, 123, paper.width - paper.margin, 123, {color:'0.58 0.65 0.63'});
      if (foot) page.label(paper.margin, 132, 7.5, foot, {color:'0.4 0.5 0.55'});
      y = 148;
    };
    start();
    if (!rows.length) page.label(paper.margin, y, 9, 'Нет записей.');
    for (const row of rows) {
      const cells = row.map((value, i) => E.internals.wrap(page, value, cols[i][1] - 9));
      const height = Math.max(...cells.map(cell => cell.length)) * 12 + 8;
      if (y + height > bottom) start();
      cells.forEach((cell, i) => cell.forEach((text, j) => page.label(xs[i], y + j * 12, 9, text)));
      page.line(paper.margin, y + height - 13, paper.width - paper.margin, y + height - 13,
        {color:'0.83 0.86 0.85', width:.4});
      y += height;
    }
    return pages;
  }

  function endpoint(board, endpoint) {
    const device = board.devices.find(item => item.id === endpoint.device);
    const label = device ? device.tag : '—';
    const pin = board.devices.flatMap(item => item.terminals || []).find(entry => entry.pin === endpoint.pin)?.label;
    return label + ' · ' + endpoint.pin + (pin ? ' («' + pin + '»)' : '');
  }

  function interBoardJournal(p) {
    const rows = [['Марка','Питающий щит','Куда','Принимающий щит','Куда','Ф','Кабель','Жил','мм²','Материал','м','Условия','Ib, А','In, А','ΔU, %','Проверка']];
    for (const link of p.boardLinks || []) {
      const report = U.linkReport(p, link);
      const from = M.boardOf(p, link.from.board), to = M.boardOf(p, link.to.board);
      const c = report.conditions;
      rows.push([link.tag, from?.designation || '', endpoint(from, link.from), to?.designation || '', endpoint(to, link.to),
        link.phases, link.cable.mark, link.cable.cores, report.section,
        (link.cable.material || 'copper') === 'copper' ? 'Медь' : 'Алюминий', link.cable.length,
        c.method + ' · ' + c.ambient + ' °C · ' + String(c.grouped).replace('.', ',') + ' · ' + c.insulation.toUpperCase(),
        report.load.amps, report.protection?.rating || '—', report.drop.percent,
        report.level === 'critical' ? 'Не выполнено' : report.level === 'warning' ? 'Внимание'
          : report.level === 'nodata' ? 'Нет данных' : 'Норма']);
    }
    return rows;
  }

  function internalJournal(p) {
    const rows = [['Щит','Провод','Откуда','Куда','Фаза','Сечение, мм²','Длина, м','Марка']];
    for (const board of M.allBoards(p)) {
      for (const link of board.links || []) {
        rows.push([board.designation, link.tag, endpoint(board, link.a), endpoint(board, link.b),
          link.phase || '', link.section ?? '', link.length ?? '', link.mark || '']);
      }
      for (const inlet of board.inlets || []) {
        for (const connection of inlet.connections || []) {
          rows.push([board.designation, inlet.title + ' · ' + connection.core,
            inlet.cable.mark + ' ' + inlet.cable.cores + '×' + String(inlet.cable.section).replace('.', ',') + ' мм²',
            endpoint(board, connection), connection.core, connection.section ?? inlet.cable.section, '', inlet.cable.mark]);
        }
      }
    }
    return rows;
  }

  function calculations(p) {
    const rows = [['Щит','Путь питания','ΣΔU участков, %','Линия','ΔU линии, %','ΣΔU до потребителя, %','Порог, %','Данные']];
    for (const board of M.allBoards(p)) {
      const drop = U.consumerDrop(p, board.id);
      const path = drop.rows.map(row => row.link.tag).join(' → ') || 'ввод';
      rows.push([board.designation, path, Number(drop.rows.reduce((sum, row) => sum + row.percent, 0).toFixed(2)),
        drop.line ? drop.line.name : '—', drop.linePercent, drop.percent, drop.limit,
        drop.complete ? (drop.pass ? 'Проверено' : 'Превышение') : 'Недостаточно данных']);
    }
    return rows;
  }

  function checks(p) {
    const rows = [['Щит / линия','Проверка','Результат','Пояснение']];
    for (const link of p.boardLinks || []) {
      const report = U.linkReport(p, link);
      for (const item of report.checks) {
        rows.push([link.tag + ' · ' + link.cable.mark, item.name,
          item.level === 'nodata' ? 'Нет данных' : item.pass ? 'Выполнено' : 'Не выполнено', item.detail]);
      }
    }
    const fault = SC.analyze(p), select = SEL.project(p), thermal = TH.analyze(p);
    rows.push(['Проект', 'Расчёт токов КЗ (' + fault.sources.method.replace(/ \(.*/, '') + ')',
      fault.complete ? 'Выполнено' : 'Нет данных',
      fault.missing.length ? fault.missing.slice(0, 2).join(' ')
        : 'Точек расчёта: ' + fault.nodes.length + ', проверок: ' + fault.checks.length +
          (fault.complete ? '' : '; не все проверки подтверждены паспортными данными')]);
    rows.push(['Проект', 'Селективность последовательных защит',
      select.complete ? 'Выполнено' : (select.rows.length ? 'Нет данных' : 'Нет пар для проверки'),
      'Пар: ' + select.rows.length + '; критичных: ' + select.critical + '; предупреждений: ' + select.warnings +
        '; таблицы производителя не встроены']);
    rows.push(['Проект', 'Тепловой расчёт корпуса (оценка IEC TR 60890)',
      thermal.complete ? 'Выполнено' : 'Нет данных',
      'Щитов: ' + thermal.boards.length + '; модель ' + (thermal.confirmed ? 'подтверждена' : 'предварительная, не заменяет IEC 61439-1')]);
    const conflicts = M.tagConflicts(p);
    rows.push(['Проект', 'Уникальность обозначений', conflicts.length ? 'Не выполнено' : 'Выполнено',
      conflicts.length ? conflicts.map(item => item.tag + ' в ' + item.boards.join(' и ')).join('; ')
        : 'Все обозначения аппаратов уникальны']);
    rows.push(['Проект', 'Циклические соединения щитов', U.cycles(p).length ? 'Не выполнено' : 'Выполнено',
      U.cycles(p).length ? 'Найден цикл' : 'Циклов нет']);
    for (const board of M.allBoards(p)) {
      const scheme = OV.analyze(board);
      rows.push([board.designation, 'Наложения на однолинейной схеме',
        scheme.counts.critical ? 'Не выполнено' : 'Выполнено',
        'Критичных: ' + scheme.counts.critical + ', предупреждений: ' + scheme.counts.warning +
          '; формат ' + scheme.format + ', масштаб 1:' + scheme.scale +
          (scheme.issues.length ? '; ' + scheme.issues.slice(0, 2).map(item => item.text).join('; ') : '')]);
      const wire = DR.routeAll(board);
      rows.push([board.designation, 'Автоматическая прокладка проводов',
        !(board.links || []).length ? 'Нет связей' : wire.unresolved.length ? 'Не выполнено' : 'Выполнено',
        'Проводов: ' + (board.links || []).length + '; по трассам: ' + wire.routes.length +
          '; непроложено: ' + wire.unresolved.length + '; трассы — эскизные, каналы типовые']);
    }
    for (const board of M.allBoards(p)) {
      const missing = M.inletCores(board).filter(core => !(board.inlets || []).flatMap(inlet => inlet.connections || [])
        .some(connection => connection.core === core.name));
      rows.push([board.designation, 'Физический ввод и контакты жил',
        (board.inlets || []).length && !missing.length ? 'Выполнено' : 'Не выполнено',
        (board.inlets || []).length ? (missing.length ? 'Не подключены: ' + missing.map(core => core.label).join(', ')
          : 'Все жилы подключены к аппаратам') : 'Ввод не задан']);
    }
    return rows;
  }

  function specRows(board) {
    return [['Маркировка','Аппарат','Производитель','Артикул','Мод.','Кол-во','Номинал'],
      ...M.bom(board).map(part => [part.tags.join(', '), part.name, part.brand, part.sku, part.width,
        part.quantity, part.rating])];
  }

  function totalSpec(p) {
    const rows = [['Позиция','Аппарат','Производитель','Артикул','Мод.','Кол-во','Где установлен']];
    const usage = new Map();
    for (const board of M.allBoards(p)) {
      for (const device of board.devices) {
        const key = device.part;
        if (!usage.has(key)) usage.set(key, {count:0, boards:new Set()});
        usage.get(key).count++;
        usage.get(key).boards.add(board.designation);
      }
    }
    for (const [part, info] of usage) {
      const spec = M.catalog.devices[part];
      rows.push([part, spec.name, spec.brand, spec.sku, spec.width, info.count, [...info.boards].join(', ')]);
    }
    return rows;
  }


  // Физическая компоновка в миллиметрах: корпус, монтажные элементы, аппараты.
  function mountPage(board, fonts) {
    const mounts = board.mountings || [];
    const box = board.case;
    if (!box && !mounts.length) return null;
    const dims = box || {width:600, height:800, depth:200};
    const page = blank('ФИЗИЧЕСКАЯ КОМПОНОВКА · ' + board.designation + ' · ' +
      dims.width + '×' + dims.height + '×' + dims.depth + ' мм', board, fonts);
    const area = {x:paper.margin + 10, y:110, width:paper.width - 2 * paper.margin - 20,
      height:paper.height - 110 - 190};
    const scale = Math.min(area.width / dims.width, area.height / dims.height);
    const ox = area.x, oy = area.y;
    page.line(ox, oy, ox + dims.width * scale, oy, {color:'0.13 0.2 0.24', width:1.2});
    page.line(ox, oy + dims.height * scale, ox + dims.width * scale, oy + dims.height * scale,
      {color:'0.13 0.2 0.24', width:1.2});
    page.line(ox, oy, ox, oy + dims.height * scale, {color:'0.13 0.2 0.24', width:1.2});
    page.line(ox + dims.width * scale, oy, ox + dims.width * scale, oy + dims.height * scale,
      {color:'0.13 0.2 0.24', width:1.2});
    const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
    for (const item of mounts) {
      const spec = H.types[item.type] || {category:'', name:item.type};
      const turned = item.rotation === 90 || item.rotation === 270;
      const w = (turned ? item.h : item.w) * scale, h = (turned ? item.w : item.h) * scale;
      page.fillRect(ox + item.x * scale, oy + item.y * scale, w, h,
        {rgb:rgb(MOUNT_COLORS[spec.category] || '#eef2f1')});
      page.line(ox + item.x * scale, oy + item.y * scale, ox + item.x * scale + w, oy + item.y * scale,
        {color:'0.4 0.5 0.47', width:.5});
      if (w > 30) page.label(ox + item.x * scale + 2, oy + item.y * scale + 8, 5.5,
        (item.label || spec.name).slice(0, 28), {color:'0.16 0.24 0.22'});
    }
    // Аппараты стоят по физическим координатам в миллиметрах.
    for (const device of board.devices) {
      const spec = M.catalog.devices[device.part] || {width:1};
      const rect = PL.ofBoard(board, device, spec);
      const w = rect.w * scale, h = rect.h * scale;
      page.fillRect(ox + rect.x * scale, oy + rect.y * scale, w, h, {rgb:[0.93, 0.95, 0.94]});
      page.line(ox + rect.x * scale, oy + rect.y * scale, ox + rect.x * scale + w, oy + rect.y * scale,
        {color:'0.35 0.45 0.42', width:.4});
      if (w > 9) page.label(ox + rect.x * scale + 1.5, oy + rect.y * scale + 8, 5, device.tag,
        {color:'0.16 0.24 0.22'});
    }
    // Проводники по автоматическим трассам через кабельные каналы.
    const wiring = DR.routeAll(board);
    for (const route of wiring.routes) {
      for (let index = 1; index < route.points.length; index++) {
        const a = route.points[index - 1], b = route.points[index];
        page.line(ox + a.x * scale, oy + a.y * scale, ox + b.x * scale, oy + b.y * scale,
          {color:route.klass === 'power' ? '0.1 0.3 0.55' : '0.3 0.45 0.25', width:.7});
      }
    }
    E.internals.wrap(page, 'Размеры в миллиметрах. Элементы типовые: точные размеры и крепление уточняйте по паспорту. ' +
      'Масштаб 1:' + Math.round(1 / scale * 10) / 10, paper.width - 2 * paper.margin, 7)
      .forEach((text, index) => page.label(area.x, area.y + dims.height * scale + 14 + index * 10, 7, text,
        {color:'0.4 0.45 0.42'}));
    const warnings = H.audit(mounts, box);
    page.label(area.x, area.y + dims.height * scale + 36, 6.5,
      warnings.length ? 'Замечания: ' + warnings.slice(0, 3).map(item => item.text).join('; ')
        : 'Наложений и выходов за корпус нет.', {color:warnings.length ? '0.64 0.15 0.17' : '0.2 0.45 0.32'});
    return page;
  }
  // Ведомость проводов: марка, сечение, цвет, длина по трассе и контакты.
  function wireSchedule(board, fonts) {
    const result = DR.routeAll(board);
    if (!result.routes.length) return [];
    const rows = [['Маркировка','Марка','мм²','Цвет','Фаза','Откуда','Контакт','Куда','Контакт',
      'Трасса, мм','С запасом, м','Класс','Маршрут']];
    const catalog = M.catalog;
    const byId = new Map((board.devices || []).map(device => [device.id, device]));
    for (const row of DR.schedule(board, result, board.wireOptions || {marginPercent:10, reserveMm:150})) {
      void catalog;
      rows.push([row.tag, row.mark, row.section ?? '—', row.color, row.phase || '—',
        row.from, row.fromPin, row.to, row.toPin, row.routeMm, row.totalM, row.klass,
        row.locked ? 'Зафиксирован' : 'Автоматический']);
    }
    void byId;
    return tablePages(board, 'ВЕДОМОСТЬ ПРОВОДОВ · ' + board.designation,
      [['Маркировка',52],['Марка',62],['мм²',22],['Цвет',34],['Фаза',26],['Откуда',46],['Контакт',32],
        ['Куда',46],['Контакт',32],['Трасса',40],['Запас',40],['Класс',38],['Маршрут',58]],
      rows.slice(1), 'Длина — по построенным трассам через кабельные каналы с технологическим запасом 10 % ' +
        'и запасом на разделку 150 мм. Каналы типовые: проверьте по паспорту корпуса.', fonts);
  }

  const MOUNT_COLORS = Object.freeze({'Рейки':'#d8e2df','Панели':'#e8e2d4','Каналы':'#e2e8f0','Шины':'#f0d9b0',
    'Клеммы':'#d9e8d4','Блоки':'#d6e0ee','Вводы':'#e7d6e4','Вентиляция':'#d4e8ea','Климат':'#f3d2c4',
    'Дверь':'#e0d9f0','Заглушки':'#e8e8e8','Крепления':'#e0e6e8'});

  // Расчёт токов КЗ: исходные данные и результаты по точкам.
  function faultRows(p) {
    const result = SC.analyze(p);
    const rows = [['Точка','Z, мОм','I″k3 max, кА','I″k3 min, кА','Ik2, кА','Ik1, кА','Аппарат','Icn','Итог']];
    for (const node of result.nodes) {
      const own = result.checks.filter(check => check.board === node.board.id);
      rows.push([node.board.designation, node.z.abs.toFixed(1), node.ik3max.toFixed(2),
        node.ik3min.toFixed(2), node.ik2.toFixed(2), node.ik1.toFixed(2),
        node.breaker ? node.breaker.spec.name : '—', node.breaker?.icn ?? '—',
        own.some(check => check.level === 'critical') ? 'Не выполнено'
          : own.every(check => check.level === 'ok') ? 'Выполнено' : 'Не проверено']);
    }
    return rows;
  }

  function sourcePage(p, fonts) {
    const page = blank('РАСЧЁТ ТОКОВ КОРОТКОГО ЗАМЫКАНИЯ · ИСХОДНЫЕ ДАННЫЕ', p, fonts);
    const result = SC.analyze(p);
    let y = 120;
    const line = (text, size = 9, bold = false, color) =>
      page.label(paper.margin, y, size, text, {bold, ...(color ? {color} : {})}) && (y += 13);
    line('Метод: ' + result.sources.method, 9, true);
    line('Коэффициенты: c max = ' + result.cMax + ', c min = ' + result.cMin + '; сеть 230/400 В.');
    line('Источник: ' + (result.sourceInfo
      ? (result.sourceInfo.type === 'Трансформатор'
        ? 'трансформатор ' + result.sourceInfo.kVA + ' кВ·А, uk = ' + result.sourceInfo.uk + ' %'
        : 'сеть Sk″ = ' + result.sourceInfo.sk + ' МВ·А') +
        ', Z = ' + result.sourceInfo.z.z.toFixed(2) + ' мОм'
      : 'не задан'));
    y += 6;
    for (const formula of result.formulas) line(formula, 9);
    y += 4;
    if (result.missing.length) {
      line('Не хватает данных:', 9, true, '0.64 0.15 0.17');
      for (const item of result.missing.slice(0, 6)) line('· ' + item, 8.5);
    } else {
      line('Проверки по паспортным данным: отключающая способность, термическая стойкость, автоматическое отключение.', 9);
    }
    line('Источники: ' + result.sources.disconnection + '; ' + result.sources.thermal + '.', 8);
    return page;
  }

  // График время-токовых характеристик в PDF: логарифмические оси.
  function selectivityChart(page, rows, box) {
    const xMin = 1, xMax = 20000, yMin = .01, yMax = 3600;
    const X = value => box.x + (Math.log10(value) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin)) * box.width;
    const Y = value => box.y + box.height - (Math.log10(value) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin)) * box.height;
    for (let decade = 1; decade <= 20000; decade *= 10) {
      page.line(X(decade), box.y, X(decade), box.y + box.height, {color:'0.82 0.86 0.87', width:.4});
      page.label(X(decade) - 6, box.y + box.height + 10, 6, String(decade), {color:'0.4 0.45 0.5'});
    }
    for (const seconds of [.01, .1, 1, 10, 100, 1000]) {
      page.line(box.x, Y(seconds), box.x + box.width, Y(seconds), {color:'0.82 0.86 0.87', width:.4});
      page.label(box.x - 24, Y(seconds) + 2, 6, seconds + ' с', {color:'0.4 0.45 0.5'});
    }
    const colors = ['0.06 0.4 0.35', '0.7 0.35 0.1', '0.45 0.3 0.6', '0.64 0.15 0.17'];
    rows.forEach((row, index) => {
      const color = colors[index % colors.length];
      [row.up, row.down].forEach((breaker, order) => {
        if (!breaker?.amps || !breaker.curve) return;
        for (let ratio = 1.25; ratio <= 20; ratio *= 1.18) {
          const amps = breaker.amps * ratio;
          const time = SEL.thermalTime(breaker, amps);
          if (time && time <= yMax) {
            page.line(X(amps), Y(time), X(amps * 1.18), Y(SEL.thermalTime(breaker, amps * 1.18) || time),
              {color, width:order ? .5 : .8});
          }
        }
        const mag = breaker.magnetic ? breaker.magnetic * breaker.amps : null;
        if (mag) page.line(X(mag), box.y, X(mag), box.y + box.height, {color, width:.5});
      });
    });
    for (const breaker of rows.flatMap(row => [row.up, row.down])) {
      if (!breaker?.curve) continue;
      page.label(box.x + 6, box.y + 4, 6.5, breaker.curve + String(breaker.amps || ''), {color:'0.35 0.4 0.45'});
      break;
    }
  }

  // Селективность: таблица пар и график.
  function selectivityPages(p, fonts) {
    const select = SEL.project(p);
    const rows = [['Линия','Вышестоящий','In, А','Кривая','Нижестоящий','In, А','Отношение','Ik, кА','Зона сверхтока','Перегрузка','Итог']];
    for (const row of select.rows) {
      rows.push([row.link.tag,
        row.up?.spec?.name || '—', row.up?.amps || '—', row.up?.curve || '—',
        row.down?.spec?.name || '—', row.down?.amps || '—', row.ratio,
        row.ik ? row.ik.toFixed(2) : '—',
        row.checks.find(item => item.name === 'Зона сверхтока')?.level === 'ok' ? 'Да' : 'Нет',
        row.checks.find(item => item.name === 'Перегрузка')?.level === 'ok' ? 'Да' : 'Нет',
        row.cascade ? 'Каскадирование' + (row.status === 'nodata' ? '; нет Icn' : '')
          : row.status === 'full' ? 'Полная (таблица)' : row.status === 'partial' ? 'Частичная до Ik'
          : row.status === 'nodata' ? 'Недостаточно данных' : 'Не подтверждена']);
    }
    const pairs = tablePages(p, 'СЕЛЕКТИВНОСТЬ ПОСЛЕДОВАТЕЛЬНЫХ АППАРАТОВ',
      [['Линия',48],['Вышестоящий',140],['In',36],['Кривая',48],['Нижестоящий',140],['In',36],
        ['Отношение',70],['Ik, кА',52],['Сверхток',66],['Перегрузка',72],['Итог',76]],
      rows.slice(1), 'Таблицы селективности производителей не встроены. ' + select.sources.table + '; ' + select.sources.rule,
      fonts);
    const chart = blank('ВРЕМЯ-ТОКОВЫЕ ХАРАКТЕРИСТИКИ · СЕЛЕКТИВНОСТЬ', p, fonts);
    selectivityChart(chart, select.rows, {x:80, y:130, width:640, height:250});
    chart.label(80, 410, 7, 'Сплошная линия — нижестоящий аппарат, тонкая — вышестоящий. Оси логарифмические. ' + select.sources.curve,
      {color:'0.4 0.45 0.5'});
    return [...pairs, chart];
  }

  // Тепловой расчёт: таблица и карта нагрева.
  function thermalPages(p, fonts) {
    const thermal = TH.analyze(p);
    const rows = [['Щит','P аппаратов, Вт','P кабелей, Вт','ΣP, Вт','A, м²','k','ΔT, K','Допустимо, K','Размеры, мм','Оценка']];
    for (const item of thermal.boards) {
      rows.push([item.board.designation, item.deviceLoss, item.cableLoss, item.total, item.area, item.k,
        item.rise, item.riseLimit, item.dims.width + '×' + item.dims.height + '×' + item.dims.depth,
        item.pass ? (item.checks.every(check => check.level !== 'nodata') ? 'В пределах' : 'Нет данных по потерям') : 'Превышение']);
    }
    const pages = tablePages(p, 'ТЕПЛОВОЙ РАСЧЁТ КОРПУСА · ПРЕДВАРИТЕЛЬНАЯ ОЦЕНКА',
      [['Щит',60],['P апп., Вт',84],['P каб., Вт',80],['ΣP, Вт',60],['A, м²',50],['k',40],
        ['ΔT, K',52],['Доп., K',58],['Размеры, мм',132],['Оценка',130]],
      rows.slice(1), thermal.sources.method + '. ' + thermal.sources.note, fonts);
    for (const item of thermal.boards) {
      const page = blank('КАРТА НАГРЕВА · ' + item.board.designation, p, fonts);
      const cell = {width:64, height:34, gap:3};
      item.grid.forEach((row, rowIndex) => row.forEach((temperature, columnIndex) => {
        const x = 60 + columnIndex * (cell.width + cell.gap);
        const y = 130 + rowIndex * (cell.height + cell.gap);
        const hex = TH.colour(temperature, thermal.ambient);
        const rgb = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
        page.fillRect(x, y, cell.width, cell.height, {rgb});
        page.line(x, y, x + cell.width, y, {color:'0.7 0.75 0.75', width:.3});
        page.label(x + 4, y + 14, 7, temperature.toFixed(1) + ' °C', {color:'0.2 0.24 0.24'});
      }));
      page.label(60, 120, 8, 'Оценка температуры по ячейкам рейки, °C. ΔT = ' + item.rise + ' K, P = ' + item.total +
        ' Вт, A = ' + item.area + ' м².', {color:'0.35 0.4 0.45'});
      const note = 'Модель предварительная: ' + thermal.sources.method + '. ' + thermal.sources.note +
        ' Распределение по ячейкам — по числу аппаратов и их паспортным потерям.';
      E.internals.wrap(page, note, paper.width - 120, 7.5).forEach((text, index) =>
        page.label(60, 130 + item.grid.length * 37 + 14 + index * 10, 7.5, text, {color:'0.6 0.25 0.1'}));
      pages.push(page);
    }
    return pages;
  }

  function pdf(input, options = {}) {
    const p = M.validate(input);
    const fonts = options.fonts ? {
      regular:E.internals.parseFont(options.fonts.regular),
      bold:E.internals.parseFont(options.fonts.bold ?? options.fonts.regular),
    } : null;
    const size = sheetSize(options.format);
    const info = {code:options.code || 'РП.01.00.00', organization:options.organization || 'Рейка · учебный проект',
      author:options.author || '', checker:options.checker || '', date:options.date || dateText(),
      status:E.internals.status};
    const area = box(26, 30, paper.width - 52, 375);
    const pages = [];
    pages.push(titlePage(p, fonts, options));
    // Общая схема электроснабжения: листы по три щита, с межлистовыми ссылками.
    const {model:schemeModel, chunks} = schemeChunks(p, {x:area.x, y:96, width:area.width, height:area.height - 72});
    const boardSheet = new Map();
    chunks.forEach((ids, index) => ids.forEach(id => boardSheet.set(id, index + 2)));
    chunks.forEach((ids, index) => {
      const schemePage = blank('ОБЩАЯ СХЕМА ЭЛЕКТРОСНАБЖЕНИЯ · ЛИСТ ' + (index + 1) + ' ИЗ ' + chunks.length, p, fonts);
      projectScheme(schemePage, p, {x:area.x, y:96, width:area.width, height:area.height - 72},
        {model:schemeModel, boards:ids, sheetOfBoard:board => boardSheet.get(board) || 1});
      pages.push(schemePage);
    });
    // Условные обозначения и нормативные источники.
    pages.push(...legendPages(p, fonts));
    // Общая компоновка.
    const layoutPage = blank('ОБЩАЯ КОМПОНОВКА ЩИТОВ', p, fonts);
    const summary = P.layout(p, {collapsed:M.allBoards(p).map(board => board.id)});
    const k = Math.min(area.width / summary.width, (area.height - 66) / summary.height);
    const ox = area.x + (area.width - summary.width * k) / 2, oy = 96;
    for (const item of summary.items) {
      const x = ox + item.x * k, y = oy + item.y * k, w = item.width * k, h = item.height * k;
      layoutPage.line(x, y, x + w, y, {color:'0.14 0.24 0.3', width:.9});
      layoutPage.line(x, y + h, x + w, y + h, {color:'0.14 0.24 0.3', width:.9});
      layoutPage.line(x, y, x, y + h, {color:'0.14 0.24 0.3', width:.9});
      layoutPage.line(x + w, y, x + w, y + h, {color:'0.14 0.24 0.3', width:.9});
      layoutPage.label(x + 4, y + 12, Math.max(4, 9 * k), item.board.designation + ' · ' + item.board.title, {bold:true});
      layoutPage.label(x + 4, y + 24, Math.max(3.4, 7 * k), 'Аппаратов ' + item.board.devices.length +
        ' · реек ' + item.board.rows.length + ' · ' + (M.supplyNames[item.board.supply] || 'сеть не указана'));
      layoutPage.label(x + 4, y + 36, Math.max(3.4, 7 * k), 'P = ' + item.power + ' Вт');
      item.board.rows.forEach((slots, row) => layoutPage.line(x + 4, y + 44 + row * 8 * k + 4,
        x + w - 4, y + 44 + row * 8 * k + 4, {color:'0.25 0.36 0.42', width:.6}));
    }
    for (const link of summary.links) {
      for (let index = 1; index < link.points.length; index++) {
        const a = link.points[index - 1], b = link.points[index];
        layoutPage.line(ox + a.x * k, oy + a.y * k, ox + b.x * k, oy + b.y * k,
          {color:'0.7 0.35 0.1', width:1});
      }
      layoutPage.label(ox + link.labelX * k, oy + link.labelY * k, Math.max(3, 6 * k), link.label,
        {color:'0.55 0.29 0.07'});
    }
    pages.push(layoutPage);
    // Каждый щит: схема, компоновка, схема соединений.
    for (const board of M.allBoards(p)) {
      const scheme = blank('ОДНОЛИНЕЙНАЯ СХЕМА · ' + board.designation, board, fonts);
      boardScheme(scheme, board, {x:area.x, y:96, width:area.width, height:area.height - 66});
      pages.push(scheme);
      const layout = blank('КОМПОНОВКА ЩИТА · ' + board.designation, board, fonts);
      boardLayout(layout, board, {x:area.x, y:96, width:area.width, height:area.height - 66});
      pages.push(layout);
      const physical = mountPage(board, fonts);
      if (physical) pages.push(physical);
      pages.push(...wireSchedule(board, fonts));
      const wiring = blank('СХЕМА СОЕДИНЕНИЙ · ' + board.designation, board, fonts);
      boardScheme(wiring, board, {x:area.x, y:96, width:area.width, height:area.height - 66},
        {connections:true});
      pages.push(wiring);
    }
    // Журналы, спецификации, расчёты и проверки.
    pages.push(...tablePages(p, 'МЕЖЩИТОВОЙ КАБЕЛЬНЫЙ ЖУРНАЛ',
      [['Марка',34],['Щит',58],['Куда',96],['Щит',58],['Куда',96],['Ф',18],['Кабель',74],['Жил',20],
        ['мм²',22],['Мат.',34],['м',24],['Условия',52],['Ib',24],['In',22],['ΔU',28],['Проверка',58]],
      interBoardJournal(p).slice(1),
      'Расчёт по IEC 60364-5-52 с условиями пользователя. Автосечение можно заменить вручную.', fonts));
    pages.push(...tablePages(p, 'ЖУРНАЛ ВНУТРЕННЕЙ КОММУТАЦИИ',
      [['Щит',58],['Провод',90],['Откуда',190],['Куда',190],['Фаза',44],['мм²',40],['м',32],['Марка',100]],
      internalJournal(p).slice(1), 'Клеммы условные: сверяйте с паспортом изделия.', fonts));
    for (const board of M.allBoards(p)) {
      pages.push(...tablePages(p, 'СПЕЦИФИКАЦИЯ · ' + board.designation + ' · ' + board.title,
        [['Маркировка',120],['Аппарат',200],['Производитель',120],['Артикул',140],['Мод.',36],['Кол.',36],['Номинал',80]],
        specRows(board).slice(1), 'Позиции щита ' + board.designation + '.', fonts));
    }
    pages.push(...tablePages(p, 'ОБЩАЯ СПЕЦИФИКАЦИЯ ОБОРУДОВАНИЯ И МАТЕРИАЛОВ',
      [['Позиция',60],['Аппарат',200],['Производитель',120],['Артикул',140],['Мод.',36],['Кол.',36],['Где',120]],
      totalSpec(p).slice(1), 'Все щиты проекта.', fonts));
    pages.push(...tablePages(p, 'ИНЖЕНЕРНЫЕ РАСЧЁТЫ',
      [['Щит',52],['Путь питания',230],['ΣΔU уч., %',60],['Линия',170],['ΔU линии, %',58],['ΣΔU, %',48],['Порог',36],['Данные',90]],
      calculations(p).slice(1), 'Суммарное падение от главного ввода до конечного потребителя.', fonts));
    pages.push(sourcePage(p, fonts));
    pages.push(...tablePages(p, 'РАСЧЁТ ТОКОВ КОРОТКОГО ЗАМЫКАНИЯ · РЕЗУЛЬТАТЫ',
      [['Точка',96],['Z, мОм',48],['Ik3 max, кА',56],['Ik3 min, кА',56],['Ik2, кА',48],['Ik1, кА',48],
        ['Аппарат',140],['Icn',34],['Итог',70]],
      faultRows(p).slice(1), 'Источник данных — параметры сети и паспортные значения каталога. ' + SC.analyze(p).sources.method,
      fonts));
    pages.push(...selectivityPages(p, fonts));
    pages.push(...thermalPages(p, fonts));
    pages.push(...tablePages(p, 'РЕЗУЛЬТАТЫ НОРМАТИВНЫХ ПРОВЕРОК',
      [['Щит / линия',120],['Проверка',190],['Результат',80],['Пояснение',280]],
      checks(p).slice(1), 'Неполные данные отмечены как «Нет данных». Проект не считается проверенным полностью.', fonts));
    // Рамки, основные надписи и номера листов.
    const subtitles = ['Титульный лист','Общая схема электроснабжения','Общая компоновка щитов'];
    pages.forEach((page, index) => {
      frame(page, {...info, sheet:index + 1, sheets:pages.length, scale:1,
        code:info.code + (index ? ' л.' + (index + 1) : ''),
        title:index === 0 ? p.title : (subtitles[index] || page.title || p.title),
        subtitle:index === 0 ? 'Комплект документации' : 'Схемы, журналы и спецификации'});
      page.size = size;
    });
    return E.internals.writePdf(pages, fonts);
  }

  return {pdf, sheetSize, formats, projectScheme, boardScheme, boardLayout, interBoardJournal,
    internalJournal, calculations, checks, totalSpec, specRows};
})();

if (typeof module !== 'undefined') module.exports = StudioDocs;
