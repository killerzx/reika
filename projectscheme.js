'use strict';

// Полная однолинейная схема проекта: все аппараты каждого щита, физические вводы,
// межщитовые кабели с маркой, числом жил, сечением и длиной. Щит можно свернуть
// в блок и развернуть. Раскладка автоматическая, без наложений; ручные положения
// аппаратов берутся из diagram щита, положения корпусов — из layout проекта.
const StudioProjectScheme = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const U = typeof module === 'undefined' ? StudioMulti : require('./multi.js');
  const L = typeof module === 'undefined' ? StudioLine : require('./linediagram.js');
  const ns = 'http://www.w3.org/2000/svg';
  const grid = Object.freeze({pad:20, header:44, gapX:110, gapY:90, minWidth:360, minHeight:220});
  const collapsedSize = Object.freeze({width:300, height:150});

  function el(tag, attrs = {}, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function cableLabel(link, report) {
    const section = report ? report.section : link.cable.section;
    const copper = (link.cable.material || 'copper') === 'copper';
    return link.tag + ' · ' + (link.role === 'reserve' ? 'резерв · ' : '') +
      link.phases + 'Ф · ' + link.cable.mark + ' ' + link.cable.cores + '×' +
      String(section).replace('.', ',') + ' мм² ' + (copper ? 'Cu' : 'Al') + ' · ' + link.cable.length + ' м';
  }

  // Чистая раскладка: без DOM, пригодна для тестов и PDF.
  function layout(p, options = {}) {
    const collapsed = new Set(options.collapsed || []);
    const boards = M.allBoards(p);
    const depth = new Map();
    for (const board of boards) depth.set(board.id, U.chain(p, board.id).links.length);
    const items = boards.map(board => {
      const inner = collapsed.has(board.id) ? null : L.layout(board);
      const width = inner ? Math.max(grid.minWidth, inner.width + grid.pad * 2) : collapsedSize.width;
      const height = inner ? inner.height + grid.header + grid.pad : collapsedSize.height;
      return {board, inner, collapsed:!inner, width, height, x:0, y:0, depth:depth.get(board.id) || 0,
        power:Math.round(U.downstreamPower(p, board.id))};
    });
    // Колонки по глубине питания; корпуса ставятся столбцом без наложений.
    const columns = new Map();
    for (const item of items) {
      if (!columns.has(item.depth)) columns.set(item.depth, []);
      columns.get(item.depth).push(item);
    }
    // Высокие колонки делятся на подколонки: лист остаётся широким, без наложений.
    const maxColumnHeight = 1500;
    let x = 60;
    for (const key of [...columns.keys()].sort((a, b) => a - b)) {
      const chunks = [[]];
      let used = 0;
      for (const item of columns.get(key)) {
        if (used && used + item.height > maxColumnHeight) { chunks.push([]); used = 0; }
        chunks.at(-1).push(item);
        used += item.height + grid.gapY;
      }
      for (const chunk of chunks) {
        const width = Math.max(...chunk.map(item => item.width));
        let y = 90;
        for (const item of chunk) {
          item.x = x;
          item.y = y;
          const manual = p.layout?.boards?.[item.board.id];
          if (manual) { item.x = manual.x; item.y = manual.y; item.manual = true; }
          y += item.height + grid.gapY;
        }
        x += width + grid.gapX;
      }
    }
    // Смещения аппаратов и проводников щита.
    const byNode = new Map();
    for (const item of items) {
      if (!item.inner) { item.nodes = []; item.wires = []; item.inlets = []; continue; }
      const dx = item.x + grid.pad, dy = item.y + grid.header;
      item.nodes = item.inner.nodes.map(node => {
        const copy = {...node, x:node.x + dx, y:node.y + dy,
          board:item.board.id, localX:node.x, localY:node.y};
        byNode.set(item.board.id + ':' + node.id, copy);
        return copy;
      });
      item.wires = item.inner.wires.map(wire => ({...wire,
        points:wire.points.map(point => ({x:point.x + dx, y:point.y + dy}))}));
      item.inlets = item.nodes.filter(node => node.kind === 'inlet');
    }
    // Межщитовые линии: от аппарата питания к аппарату приёма.
    const links = [];
    for (const link of p.boardLinks || []) {
      const from = byNode.get(link.from.board + ':' + link.from.device);
      const to = byNode.get(link.to.board + ':' + link.to.device);
      const fromItem = items.find(item => item.board.id === link.from.board);
      const toItem = items.find(item => item.board.id === link.to.board);
      if (!fromItem || !toItem) continue;
      const report = U.linkReport(p, link);
      // Кабель идёт по свободным полям: из левого поля корпуса вниз,
      // по общей нижней полосе и вверх в поле принимающего щита.
      const laneY = Math.max(...items.map(item => item.y + item.height)) + 30 + (links.length % 5) * 16;
      const sx = Math.max(10, fromItem.x - 22), sy = fromItem.y + fromItem.height / 2;
      const tx = Math.max(10, toItem.x - 22), ty = toItem.y + toItem.height / 2;
      const points = [{x:fromItem.x, y:sy}, {x:sx, y:sy}, {x:sx, y:laneY},
        {x:tx, y:laneY}, {x:tx, y:ty}, {x:toItem.x, y:ty}];
      const anchor = {x:(sx + tx) / 2, y:laneY};
      // Подписи кабелей разводятся по высоте, чтобы не накладываться друг на друга.
      links.push({link, report, points,
        label:cableLabel(link, report), labelX:anchor.x + 6,
        labelY:anchor.y - 6 + (links.length % 4) * 12,
        level:report.level, dataComplete:report.dataComplete});
    }
    const maxX = Math.max(...items.map(item => item.x + item.width), 600);
    const maxY = Math.max(...items.map(item => item.y + item.height), 400);
    return {items, nodes:[...byNode.values()], links, byNode,
      width:Math.ceil(maxX + 80), height:Math.ceil(maxY + 80), collapsed:[...collapsed]};
  }

  const styles = `
    .ps-frame{fill:#fff;stroke:#24435a;stroke-width:1.4}
    .ps-frame.manual{stroke-dasharray:7 4}
    .ps-head{fill:#eef3f6;stroke:#24435a;stroke-width:1.1}
    .ps-title{fill:#10293a;font:bold 14px Arial,sans-serif}
    .ps-meta{fill:#3c5768;font:11px Arial,sans-serif}
    .ps-tag{fill:#0e6b78;font:bold 11px Arial,sans-serif;cursor:pointer}
    .ps-cable{fill:none;stroke:#b25a18;stroke-width:1.7}
    .ps-cable.nodata{stroke-dasharray:6 4;stroke:#9a6b12}
    .ps-cable.critical{stroke:#a4262c}
    .ps-cable-label{fill:#8a4a12;font:9px Arial,sans-serif;paint-order:stroke;stroke:#fff;stroke-width:2.6px}
    .ps-hint{fill:#6b7f8d;font:10px Arial,sans-serif}`;

  function draw(target, p, options = {}) {
    const model = layout(p, options);
    const stage = el('g', {class:'ps-stage'});
    stage.append(el('style', {}, styles + L.styles));
    for (const link of model.links) {
      const points = link.points.map(point => point.x + ',' + point.y).join(' ');
      const wire = el('polyline', {points, class:'ps-cable ' + link.level, 'data-ps-link':link.link.id});
      wire.append(el('title', {}, link.report.checks.map(item =>
        (item.pass ? '✓ ' : '✗ ') + item.name + ' — ' + item.detail).join('\n')));
      stage.append(wire);
      stage.append(el('text', {x:link.labelX, y:link.labelY, class:'ps-cable-label'}, link.label));
    }
    for (const item of model.items) {
      const frame = el('g', {class:'ps-board', 'data-ps-board':item.board.id,
        transform:`translate(${item.x} ${item.y})`});
      frame.append(el('rect', {width:item.width, height:item.height, class:'ps-frame' + (item.manual ? ' manual' : '')}));
      frame.append(el('rect', {width:item.width, height:grid.header, class:'ps-head'}));
      frame.append(el('text', {x:12, y:24, class:'ps-title'}, item.board.designation + ' · ' + item.board.title));
      frame.append(el('text', {x:12, y:38, class:'ps-meta'},
        'P = ' + item.power + ' Вт · аппаратов ' + item.board.devices.length + ' · ' +
        (M.supplyNames[item.board.supply] || 'сеть не указана')));
      const toggle = el('text', {x:item.width - 12, y:26, 'text-anchor':'end', class:'ps-tag',
        'data-ps-toggle':item.board.id}, item.collapsed ? 'Развернуть ▾' : 'Свернуть ▴');
      toggle.append(el('title', {}, 'Свернуть или развернуть щит на схеме'));
      frame.append(toggle);
      if (item.collapsed) {
        frame.append(el('text', {x:12, y:64, class:'ps-meta'}, 'Аппаратов ' + item.board.devices.length +
          ' · линий ' + (item.board.lines || []).length));
        const breaker = U.breakerOf(item.board);
        frame.append(el('text', {x:12, y:86, class:'ps-meta'},
          'Ввод: ' + (breaker?.device?.tag || '—') + (breaker?.rating ? ' · ' + breaker.rating + ' А' : '')));
        frame.append(el('text', {x:12, y:108, class:'ps-hint'}, 'Блок свёрнут: нажмите «Развернуть»'));
      } else {
        const dx = grid.pad, dy = grid.header;
        frame.append(el('g', {transform:`translate(${dx} ${dy})`}, ''));
        for (const wire of item.wires) {
          const points = wire.points.map(point => (point.x - item.x - dx) + ',' + (point.y - item.y - dy)).join(' ');
          frame.append(el('polyline', {points, class:'ld-wire', transform:`translate(${dx} ${dy})`}));
        }
        for (const node of item.nodes) {
          const local = {...node, x:node.localX, y:node.localY};
          const group = el('g', {class:'ps-node', 'data-ps-node':item.board.id + ':' + node.id,
            transform:`translate(${dx} ${dy})`, tabindex:'0', role:'button',
            'aria-label':node.tag + ' ' + node.label});
          // Прозрачная площадка на весь блок с подписями: перетаскивание работает везде.
          group.append(el('rect', {x:0, y:0, width:Math.max(24, node.width) + 16,
            height:node.height, fill:'transparent', class:'ps-hit'}),
            L.symbolOf(local), L.labelsOf(local));
          frame.append(group);
        }
      }
      stage.append(frame);
    }
    target.replaceChildren(stage);
    return model;
  }

  function bounds(model) {
    return {minX:0, minY:0, width:model.width, height:model.height};
  }

  return {layout, draw, bounds, cableLabel, grid, collapsedSize, styles};
})();

if (typeof module !== 'undefined') module.exports = StudioProjectScheme;
