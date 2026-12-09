'use strict';

// Однолинейная схема по связям проекта.
// Обозначения строятся по ГОСТ 2.755-87 (коммутационные устройства),
// позиционные обозначения — по ГОСТ 2.710-81, правила оформления — по ГОСТ 2.702-2011.
// Схема расчётная: она показывает связи проекта, а не монтажную схему щита.
const StudioLine = (() => {
  const ns = 'http://www.w3.org/2000/svg';
  const catalog = typeof module === 'undefined' ? StudioCatalog : require('./catalog.js');
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const grid = Object.freeze({left:70, top:134, column:196, rowGap:26, pole:28, body:78, pad:26, maxRows:8});

  function el(tag, attrs = {}, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Число полюсов: из номинала вида «3P · C25», иначе из ширины модуля.
  function polesOf(part) {
    const match = /(\d)\s*P/.exec(part.rating || '');
    if (match) return Math.min(4, Math.max(1, Number(match[1])));
    if (part.kind === 'breaker') return Math.min(4, Math.max(1, Math.round(part.width)));
    return 2;
  }

  function ratingOf(part) {
    const source = part.rating || part.name || '';
    const current = /(?:C|B|D)(\d+)/.exec(source);
    return current ? current[1] + ' А' : '';
  }

  // Глубина по связям: аппараты без входящих соединений — источники.
  function depths(project) {
    const links = project.links;
    const targets = new Set(links.map(link => link.b.device));
    const roots = project.devices.filter(device => !targets.has(device.id)).map(device => device.id);
    const start = roots.length ? roots : project.devices.slice(0, 1).map(device => device.id);
    const depth = new Map(start.map(id => [id, 0]));
    const queue = [...start];
    while (queue.length) {
      const id = queue.shift();
      for (const link of links) {
        for (const [from, to] of [[link.a.device, link.b.device], [link.b.device, link.a.device]]) {
          if (from !== id) continue;
          if (!depth.has(to) || depth.get(to) > depth.get(id) + 1) {
            depth.set(to, depth.get(id) + 1);
            queue.push(to);
          }
        }
      }
    }
    const known = [...depth.values()];
    const fallback = (known.length ? Math.max(...known) : 0) + 1;
    for (const device of project.devices) if (!depth.has(device.id)) depth.set(device.id, fallback);
    return depth;
  }

  function layout(project) {
    const depth = depths(project);
    const columns = new Map();
    for (const device of project.devices) {
      const key = depth.get(device.id);
      if (!columns.has(key)) columns.set(key, []);
      columns.get(key).push(device);
    }
    const nodes = [];
    let width = grid.left, columnIndex = 0;
    const cores = project.inlet ? M.inletCores(project) : [];
    if (project.inlet) {
      // Ввод стоит отдельной колонкой слева, чтобы связи читались сверху вниз.
      nodes.push({ id:'__inlet', tag:'ВВОД', label:project.inlet.cable.mark, part:'inlet', kind:'inlet',
        brand:'', sku:'', rating:project.inlet.system, poles:1, phase:'',
        x:grid.left, y:grid.top, width:Math.max(60, cores.length * 26), height:grid.body, cores,
        cable:project.inlet.cable });
      width = Math.max(width, grid.left + Math.max(60, cores.length * 26) + 40);
      columnIndex = 1;
    }
    for (const key of [...columns.keys()].sort((a, b) => a - b)) {
      const list = columns.get(key).sort((a, b) => a.row - b.row || a.slot - b.slot || a.tag.localeCompare(b.tag));
      // Высокая группа переносится в соседнюю полосу, чтобы схема читалась на экране.
      for (let start = 0; start < Math.max(1, list.length); start += grid.maxRows) {
      const chunk = list.slice(start, start + grid.maxRows);
      let y = grid.top;
      const x = grid.left + columnIndex * grid.column;
      columnIndex++;
      for (const device of chunk) {
        const spec = catalog.devices[device.part] || {};
        const poles = polesOf(spec);
        const manual = project.diagram?.[device.id];
        const node = {
          id: device.id, tag: device.tag, label: device.label, part: device.part,
          kind: spec.kind || 'breaker', brand: spec.brand || '', sku: spec.sku || '',
          rating: ratingOf(spec), poles, phase: device.phase || '',
          x: manual ? manual.x : x, y: manual ? manual.y : y,
          width: Math.max(2, poles) * grid.pole, height: grid.body,
        };
        nodes.push(node);
        y += grid.body + grid.rowGap;
        width = Math.max(width, node.x + node.width + grid.column * 0.55);
      }
      }
    }
    const byId = new Map(nodes.map(node => [node.id, node]));
    const inletWires = (project.inlet?.connections || []).map((connection, index) => {
      const source = byId.get('__inlet'), target = byId.get(connection.device);
      if (!source || !target) return null;
      const ax = source.x + 13 + index * 26, ay = source.y + source.height;
      const bx = target.x + target.width / 2, by = target.y;
      const busY = Math.min(ay, by) - 26;
      const points = ax === bx && ay <= by ? [{x:ax,y:ay},{x:ax,y:by}] : [{x:ax,y:ay},{x:ax,y:busY},{x:bx,y:busY},{x:bx,y:by}];
      return { id:'inlet-'+connection.core, tag:'Ввод '+connection.core, phase:connection.core, section:project.inlet.cable.section, points,
        from:'__inlet', to:connection.device };
    }).filter(Boolean);
    const wires = [...inletWires, ...project.links.map(link => {
      const a = byId.get(link.a.device), b = byId.get(link.b.device);
      const ax = a.x + a.width / 2, ay = a.y + a.height, bx = b.x + b.width / 2, by = b.y;
      const busY = Math.min(ay, by) - 26;
      const points = ax === bx && ay <= by
        ? [{ x: ax, y: ay }, { x: ax, y: by }]
        : [{ x: ax, y: ay }, { x: ax, y: busY }, { x: bx, y: busY }, { x: bx, y: by }];
      return { id: link.id, tag: link.tag, phase: link.phase || '', section: link.section, points,
        from: link.a.device, to: link.b.device };
    })];
    const height = Math.max(...nodes.map(node => node.y + node.height + 70), grid.top + 160);
    return { nodes, wires, width: Math.ceil(width + 40), height: Math.ceil(height), columns: columns.size };
  }

  // --- Графические обозначения -------------------------------------------------
  function contact(x, top, bottom, kind) {
    const g = el('g');
    const gapTop = top + 12, gapBottom = bottom - 12;
    g.append(el('line', { x1: x, y1: top, x2: x, y2: gapTop, class: 'ld-line' }),
      el('line', { x1: x, y1: gapBottom, x2: x, y2: bottom, class: 'ld-line' }),
      el('circle', { cx: x, cy: gapTop, r: 2.2, class: 'ld-node' }),
      el('circle', { cx: x, cy: gapBottom, r: 2.2, class: 'ld-node' }),
      el('line', { x1: x, y1: gapTop, x2: x + (kind === 'contactor' ? 7 : 5), y2: gapBottom, class: 'ld-contact' }));
    if (kind === 'contactor') {
      // Катушка контактора: полуокружность по ГОСТ 2.756.
      g.append(el('path', { d: `M${x + 9} ${(gapTop + gapBottom) / 2 - 7} a7 7 0 0 1 0 14`, class: 'ld-coil' }));
    }
    return g;
  }

  // Тепловой расцепитель — прямоугольник, электромагнитный — короткая дуга.
  function releases(x, top, bottom) {
    const mid = (top + bottom) / 2;
    const g = el('g');
    g.append(el('rect', { x: x - 17, y: mid - 8, width: 7, height: 9, class: 'ld-release' }),
      el('path', { d: `M${x - 17} ${mid + 2} q5 4 10 0`, class: 'ld-release' }));
    return g;
  }

  function busBar(node) {
    const g = el('g');
    const y = node.y + node.height / 2;
    g.append(el('rect', { x: node.x, y, width: node.width, height: 7, class: 'ld-bus' }));
    for (let x = node.x; x < node.x + node.width; x += 9) {
      g.append(el('line', { x1: x, y1: y + 7, x2: x + 4, y2: y, class: 'ld-hatch' }));
    }
    return g;
  }

  function symbolOf(node) {
    const g = el('g', { 'data-line-node': node.id, class: 'ld-node-group' });
    const top = node.y, bottom = node.y + node.height;
    if (node.kind === 'inlet') {
      // Ввод: жилы кабеля с цветом и обозначением.
      node.cores.forEach((core, index) => {
        const x = node.x + 13 + index * 26;
        g.append(el('line', { x1: x, y1: top, x2: x, y2: top + node.height, class: 'ld-line' }),
          el('circle', { cx: x, cy: top + 12, r: 3.4, fill: core.color, stroke: '#1d3444', 'stroke-width': '1' }),
          el('text', { x: x, y: top + node.height + 12, 'text-anchor': 'middle', class: 'ld-spec' }, core.label));
      });
      g.append(el('rect', { x: node.x - 4, y: top + node.height / 2 - 3, width: node.width + 8, height: 6, class: 'ld-bus' }));
      return g;
    }
    if (node.kind === 'busbar' || node.kind === 'terminal') {
      g.append(busBar(node));
      return g;
    }
    if (node.kind === 'meter') {
      const cx = node.x + node.width / 2;
      g.append(el('rect', { x: node.x, y: top + 6, width: node.width, height: node.height - 12, class: 'ld-box' }),
        el('line', { x1: node.x, y1: top, x2: node.x, y2: top + 6, class: 'ld-line' }),
        el('line', { x1: node.x + node.width, y1: top, x2: node.x + node.width, y2: top + 6, class: 'ld-line' }),
        el('text', { x: cx, y: top + node.height / 2 + 4, 'text-anchor': 'middle', class: 'ld-glyph' }, 'Wh'));
      return g;
    }
    if (node.kind === 'spd') {
      const cx = node.x + node.width / 2;
      g.append(el('line', { x1: cx, y1: top, x2: cx, y2: top + 18, class: 'ld-line' }),
        el('rect', { x: cx - 7, y: top + 18, width: 14, height: 18, class: 'ld-box' }),
        el('path', { d: `M${cx - 4} ${top + 33} l4 -10`, class: 'ld-contact' }),
        el('line', { x1: cx, y1: top + 36, x2: cx, y2: top + 52, class: 'ld-line' }),
        el('line', { x1: cx - 7, y1: top + 52, x2: cx + 7, y2: top + 52, class: 'ld-line' }),
        el('line', { x1: cx - 4, y1: top + 57, x2: cx + 4, y2: top + 57, class: 'ld-line' }),
        el('line', { x1: cx - 1.5, y1: top + 62, x2: cx + 1.5, y2: top + 62, class: 'ld-line' }));
      return g;
    }
    if (node.kind === 'relay') {
      const cx = node.x + node.width / 2;
      g.append(el('line', { x1: cx, y1: top, x2: cx, y2: top + 12, class: 'ld-line' }),
        el('rect', { x: cx - 11, y: top + 12, width: 22, height: 26, class: 'ld-box' }),
        el('text', { x: cx, y: top + 30, 'text-anchor': 'middle', class: 'ld-glyph' }, 'K'),
        el('line', { x1: cx, y1: top + 38, x2: cx, y2: top + 52, class: 'ld-line' }),
        el('line', { x1: cx - 6, y1: top + 52, x2: cx + 6, y2: top + 52, class: 'ld-line' }));
      return g;
    }
    const width = Math.max(1, node.poles) * grid.pole;
    for (let pole = 0; pole < node.poles; pole++) {
      const x = node.x + grid.pole / 2 + pole * grid.pole;
      g.append(contact(x, top, bottom, node.kind));
      if (node.kind === 'breaker' || node.kind === 'rcbo') g.append(releases(x, top, bottom));
    }
    if (node.kind === 'rcd' || node.kind === 'rcbo') {
      // Дифференциальная защита: пунктирная рамка и знак Δ.
      g.append(el('rect', { x: node.x - 6, y: top + 2, width, height: node.height - 4, class: 'ld-diff' }),
        el('text', { x: node.x + node.width - 2, y: top + 14, class: 'ld-glyph' }, 'Δ'));
    }
    return g;
  }

  function labelsOf(node) {
    const g = el('g', { class: 'ld-labels' });
    g.append(el('text', { x: node.x, y: node.y - 22, class: 'ld-tag' }, node.tag),
      el('text', { x: node.x, y: node.y - 10, class: 'ld-spec' },
        [node.rating, node.poles + 'P'].filter(Boolean).join(' · ')));
    if (node.phase) g.append(el('text', { x: node.x + node.width + 6, y: node.y + 16, class: 'ld-phase' }, node.phase));
    if ((node.rating || node.sku)) g.append(el('text', { x: node.x, y: node.y + node.height + 16, class: 'ld-spec' }, node.rating || node.sku));
    if (node.cable) g.append(el('text', { x: node.x, y: node.y + node.height + 30, class: 'ld-spec' },
      node.cable.mark + ' ' + node.cable.cores + '×' + String(node.cable.section).replace('.', ',') + ' мм²'));
    return g;
  }

  const styles = `
    .ld-line{stroke:#1d3444;stroke-width:1.5;fill:none}
    .ld-contact{stroke:#1d3444;stroke-width:1.6;fill:none}
    .ld-node{fill:#fff;stroke:#1d3444;stroke-width:1.3}
    .ld-box{fill:#fff;stroke:#1d3444;stroke-width:1.5}
    .ld-coil{fill:none;stroke:#1d3444;stroke-width:1.4}
    .ld-release{fill:none;stroke:#1d3444;stroke-width:1.2}
    .ld-diff{fill:none;stroke:#1d3444;stroke-width:1.1;stroke-dasharray:5 3}
    .ld-bus{fill:#1d3444;stroke:none}.ld-hatch{stroke:#1d3444;stroke-width:1.2}
    .ld-wire{fill:none;stroke:#1d3444;stroke-width:1.5}
    .ld-wire.manual{stroke-dasharray:6 3}
    .ld-tag{fill:#10293a;font:bold 12px Arial,sans-serif}
    .ld-spec{fill:#3c5768;font:10px Arial,sans-serif}
    .ld-phase{fill:#0e6b78;font:bold 10px Arial,sans-serif}
    .ld-glyph{fill:#1d3444;font:bold 11px Arial,sans-serif}
    .ld-wire-label{fill:#1f3d4f;font:9px Arial,sans-serif}
    .ld-post{fill:#7d95a5;font:9px Arial,sans-serif}
    .ld-frame{fill:#fff;stroke:#8ba1b0;stroke-width:1.5}
    .ld-title{fill:#10293a;font:bold 13px Arial,sans-serif}
    .ld-caption{fill:#41607a;font:10px Arial,sans-serif}
    .ld-node-group.selected .ld-box,.ld-node-group.selected .ld-contact{stroke:#087585}`;

  function draw(target, project, options = {}) {
    const model = layout(project);
    const stage = el('g', { class: 'ld-stage' });
    stage.append(el('style', {}, styles));
    stage.append(el('rect', { x: 20, y: 42, width: model.width - 30, height: model.height - 52, class: 'ld-frame' }));
    stage.append(el('text', { x: 34, y: 64, class: 'ld-title' },
      'Однолинейная схема · ' + project.title));
    stage.append(el('text', { x: 34, y: 79, class: 'ld-caption' },
      'ГОСТ 2.702-2011 · обозначения по ГОСТ 2.755-87 · позиции по ГОСТ 2.710-81'));
    for (const wire of model.wires) {
      const points = wire.points.map(point => point.x + ',' + point.y).join(' ');
      stage.append(el('polyline', { points, class: 'ld-wire', 'data-line-wire': wire.id }));
      const label = wire.points[Math.ceil((wire.points.length - 1) / 2)];
      const text = [wire.tag, wire.phase, wire.section ? wire.section + ' мм²' : ''].filter(Boolean).join(' · ');
      stage.append(el('text', { x: label.x + 4, y: label.y - 5, class: 'ld-wire-label' }, text));
    }
    for (const node of model.nodes) {
      const group = el('g', { class: 'ld-node-group' + (options.selected === node.id ? ' selected' : '') });
      group.append(symbolOf(node), labelsOf(node));
      group.setAttribute('tabindex', '0');
      group.setAttribute('role', 'button');
      group.setAttribute('aria-label', node.tag + ' ' + (node.rating || node.kind));
      stage.append(group);
    }
    stage.append(el('text', { x: 34, y: model.height - 8, class: 'ld-post' },
      'Расчётная схема по соединениям проекта. Проверку и подпись выполняет проектировщик.'));
    target.replaceChildren(stage);
    return model;
  }

  function toSvg(project) {
    const model = layout(project);
    const svg = el('svg', { xmlns: ns, width: model.width, height: model.height,
      viewBox: '0 0 ' + model.width + ' ' + model.height, role: 'img' });
    svg.append(el('title', {}, 'Однолинейная схема · ' + project.title));
    const holder = el('g');
    draw(holder, project, {});
    svg.append(...holder.firstChild.childNodes);
    return { xml: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg), width: model.width, height: model.height };
  }

  return { grid, layout, draw, toSvg, polesOf, styles };
})();

if (typeof module !== 'undefined') module.exports = StudioLine;
