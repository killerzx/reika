'use strict';

// Однолинейная схема по связям проекта.
// Обозначения — ГОСТ 2.755-87, позиционные обозначения — ГОСТ 2.710-81,
// правила оформления — ГОСТ 2.702-2011, лист и основная надпись — ГОСТ 2.104 (форма 1).
// Раскладка автоматическая: колонки по глубине связей, подписи справа от аппарата,
// проводники идут по свободным каналам между колонками, поэтому линии не режут подписи.
const StudioLine = (() => {
  const ns = 'http://www.w3.org/2000/svg';
  const catalog = typeof module === 'undefined' ? StudioCatalog : require('./catalog.js');
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const S = typeof module === 'undefined' ? StudioSheet : require('./sheet.js');
  const G = typeof module === 'undefined' ? StudioUgo : require('./ugo.js');
  const LB = typeof module === 'undefined' ? null : require('./labels.js');
  const MM = 3.7795275591; // пикселей SVG на миллиметр при 96 dpi

  const grid = Object.freeze({
    left:60, top:46, column:170, rowGap:44, pole:30, body:58, pad:24, maxRows:5, gutter:64,
  });

  function el(tag, attrs = {}, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Ширина строки без DOM: используется и в тестах, и в браузере.
  function textWidth(value, size = 10, bold = false) {
    return String(value ?? '').length * (bold ? 0.63 : 0.55) * size;
  }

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

  function nodeOf(device, project) {
    const spec = catalog.devices[device.part] || {};
    const rating = ratingOf(spec);
    const poles = polesOf(spec);
    const phase = device.phase || '';
    const label = [rating, poles + 'P'].filter(Boolean).join(' · ');
    const width = Math.max(2, poles) * grid.pole;
    return {
      id:device.id, tag:device.tag, name:device.label, part:device.part, kind:spec.kind || 'breaker',
      brand:spec.brand || '', sku:spec.sku || '', rating, poles, phase, label,
      width, height:grid.body, x:0, y:0, manual:false,
      labelWidth:Math.max(textWidth(device.tag,12,true), textWidth(label,10), textWidth(phase,10)) + 10,
    };
  }

  // Явная точка разделения PEN: подпись ставится у аппарата, который её выполняет.
  // Точка создаётся только пользователем в панели «Разделение PEN».
  function penSplitInfo(project, node) {
    const split = project && project.penSplit;
    if (!split || !split.at || split.at.deviceId !== node.id) return null;
    if (split.at.boardId && split.at.boardId !== project.id) return null;
    const nBar = split.nBar ? (project.devices || []).find(device => device.id === split.nBar.deviceId) : null;
    return {nTag: nBar ? nBar.tag : '—', declaredBy: split.declaredBy || '', source: split.source || ''};
  }

  // Ручные положения сохраняются, но не создают наложений: подписи и аппараты расходятся.
  function separate(nodes) {
    const list = [...nodes].sort((a,b) => a.y - b.y || a.x - b.x);
    for (let round = 0; round < 40; round++) {
      let moved = false;
      for (let i = 0; i < list.length; i++) {
        for (let j = i+1; j < list.length; j++) {
          const a = list[i], b = list[j];
          const pad = 10;
          const overlapX = a.x < b.x + b.width + b.labelWidth + pad && b.x < a.x + a.width + a.labelWidth + pad;
          const overlapY = a.y < b.y + b.height + pad && b.y < a.y + a.height + pad;
          if (!(overlapX && overlapY)) continue;
          // Двигаем вниз менее приоритетный узел: ручной остаётся на месте.
          const [fix, move] = a.manual && !b.manual ? [a,b] : [b,a];
          move.y = fix.y + fix.height + grid.rowGap;
          moved = true;
          if (move === a) { list[i]=move; list[j]=fix; }
        }
      }
      list.sort((p,q) => p.y - q.y || p.x - q.x);
      if (!moved) break;
    }
    return nodes;
  }

  function layout(project) {
    const depth = depths(project);
    const columns = new Map();
    for (const device of project.devices) {
      const key = depth.get(device.id);
      if (!columns.has(key)) columns.set(key, []);
      columns.get(key).push(nodeOf(device, project));
    }
    const inletList = project.inlets || (project.inlet ? [project.inlet] : []);
    const inletNodes = inletList.map((inlet, index) => {
      const cores = M.inletCores(project, inlet);
      const id = index ? '__inlet' + (index + 1) : '__inlet';
      return {
        id, tag:index ? 'ВВОД ' + (index + 1) : 'ВВОД', label:inlet.title, part:'inlet', kind:'inlet',
        brand:'', sku:'', rating:inlet.system, poles:1, phase:'',
        width:Math.max(60, cores.length * 26), height:grid.body + 8, cores,
        x:grid.left, y:grid.top, manual:!!project.diagram?.[id],
        cable:inlet.cable, system:inlet.system, title:inlet.title,
        labelWidth:Math.max(textWidth('ВВОД',12,true), textWidth(inlet.system,10), textWidth(inlet.cable.mark,10))+10,
      };
    });

    const ordered = [...columns.keys()].sort((a,b) => a - b);
    // Барцентрическая сортировка: меньше пересечений связей между колонками.
    for (const key of ordered) {
      const list = columns.get(key);
      list.sort((a,b) => a.y - b.y || a.tag.localeCompare(b.tag));
    }
    const nodes = [];
    let x = grid.left;
    if (inletNodes.length) {
      let y = grid.top;
      for (const node of inletNodes) {
        node.x = x;
        node.y = y;
        nodes.push(node);
        y += node.height + grid.rowGap;
      }
      x = grid.left + Math.max(...inletNodes.map(node => node.width + node.labelWidth + grid.pad), grid.column);
    }
    const source = inletNodes;
    for (const key of ordered) {
      const list = columns.get(key);
      for (let start = 0; start < Math.max(1, list.length); start += grid.maxRows) {
        const chunk = list.slice(start, start + grid.maxRows);
        const previous = nodes.length ? nodes.filter(node => node.x + node.width < x + 1) : source;
        if (previous.length) {
          const centre = node => {
            const near = project.links
              .filter(link => link.a.device === node.id || link.b.device === node.id)
              .map(link => previous.find(other => other.id === (link.a.device === node.id ? link.b.device : link.a.device)))
              .filter(Boolean);
            return near.length ? near.reduce((sum,item)=>sum+item.y,0)/near.length : Number.POSITIVE_INFINITY;
          };
          chunk.sort((a,b) => {
            const ca = centre(a), cb = centre(b);
            if (Number.isFinite(ca) || Number.isFinite(cb)) return (ca - cb) || a.tag.localeCompare(b.tag);
            return a.tag.localeCompare(b.tag);
          });
        }
        let y = grid.top;
        for (const node of chunk) {
          node.x = x;
          node.y = y;
          const manual = project.diagram?.[node.id];
          if (manual) { node.x = manual.x; node.y = manual.y; node.manual = true; }
          const split = penSplitInfo(project, node);
          if (split) {
            node.penSplit = split;
            node.labelWidth = Math.max(node.labelWidth,
              textWidth('Точка разделения PEN', 10, true),
              textWidth('PEN → N + PE', 10), textWidth('Шина N: ' + split.nTag, 10)) + 8;
          }
          nodes.push(node);
          y += node.height + grid.rowGap;
        }
        let columnWidth = 0;
        for (const node of chunk) columnWidth = Math.max(columnWidth, node.width + grid.pad + node.labelWidth);
        x += Math.max(grid.column, columnWidth) + grid.gutter;
      }
    }

    // Ручной сдвиг вводных блоков.
    for (const node of inletNodes) {
      if (project.diagram?.[node.id]) {
        node.x = project.diagram[node.id].x;
        node.y = project.diagram[node.id].y;
      }
    }
    separate(nodes);
    const byId = new Map(nodes.map(node => [node.id, node]));

    // Каналы: горизонтальные полосы в промежутках и вертикальные проходы между колонками.
    const lanes = [], channels = [];
    const rangesOverlap = (a1,a2,b1,b2) => Math.min(a2,b2) > Math.max(a1,b1);
    // Горизонтальная полоса не должна проходить сквозь корпус аппарата.
    const bodyHits = (y, x1, x2) => nodes.some(node =>
      y > node.y - 4 && y < node.y + node.height + 4 &&
      rangesOverlap(Math.min(x1,x2)-4, Math.max(x1,x2)+4, node.x - 2,
        node.x + node.width + node.labelWidth + 4));
    const channelHits = (x, y1, y2) => nodes.some(node =>
      x > node.x - 4 && x < node.x + node.width + node.labelWidth + 4 &&
      rangesOverlap(Math.min(y1,y2)-4, Math.max(y1,y2)+4, node.y - 2, node.y + node.height + 2));
    function laneFor(x1, x2, fromY) {
      let y = fromY;
      for (let step = 0; step < 40; step++) {
        const conflict = lanes.some(lane => Math.abs(lane.y - y) < 9 &&
          rangesOverlap(Math.min(x1,x2)-4, Math.max(x1,x2)+4, lane.x1, lane.x2)) ||
          bodyHits(y, x1, x2);
        if (!conflict) break;
        y += 9;
      }
      lanes.push({y, x1:Math.min(x1,x2), x2:Math.max(x1,x2)});
      return y;
    }
    function channelFor(base, y1, y2) {
      let x = base;
      for (let step = 0; step < 40; step++) {
        const conflict = channels.some(channel => Math.abs(channel.x - x) < 8 &&
          rangesOverlap(Math.min(y1,y2)-4, Math.max(y1,y2)+4, channel.y1, channel.y2)) ||
          channelHits(x, y1, y2);
        if (!conflict) break;
        x -= 9;
      }
      channels.push({x, y1:Math.min(y1,y2), y2:Math.max(y1,y2)});
      return Math.max(8, x);
    }
    // Вертикальный выход из аппарата не должен проходить сквозь соседний аппарат.
    const verticalHits = (x, y1, y2) => nodes.some(node =>
      x > node.x - 4 && x < node.x + node.width + node.labelWidth + 4 &&
      rangesOverlap(Math.min(y1,y2)-4, Math.max(y1,y2)+4, node.y - 2, node.y + node.height + 2));
    function route(ax, exitY, target, extra = {}) {
      // Разные жилы входят в аппарат в разные точки, чтобы линии не слипались.
      const entryY = extra.entryY ?? target.y + target.height / 2;
      const laneY = laneFor(ax, target.x - 18, exitY + 14);
      const chX = channelFor(target.x - 18, laneY, entryY);
      // Если под аппаратом стоит другой аппарат, выходим вбок и уже потом вниз.
      let outX = ax;
      if (verticalHits(ax, exitY, laneY)) {
        for (const shift of [14, -14, 28, -28, 42, -42, 56, -56]) {
          if (!verticalHits(ax + shift, exitY, laneY)) { outX = ax + shift; break; }
        }
      }
      const points = outX === ax
        ? [{x:ax,y:exitY},{x:ax,y:laneY},{x:chX,y:laneY},{x:chX,y:entryY},{x:target.x,y:entryY}]
        : [{x:ax,y:exitY},{x:outX,y:exitY},{x:outX,y:laneY},{x:chX,y:laneY},{x:chX,y:entryY},{x:target.x,y:entryY}];
      return {...extra, points, lane:laneY, channel:chX};
    }

    const inletWires = inletList.flatMap((inlet, inletIndex) => {
      const sourceId = inletIndex ? '__inlet' + (inletIndex + 1) : '__inlet';
      const cores = M.inletCores(project, inlet);
      return (inlet.connections || []).map((connection, index) => {
        const source = byId.get(sourceId), target = byId.get(connection.device);
        if (!source || !target) return null;
        const ax = source.x + 13 + index * 26;
        const core = cores.find(item => item.name === connection.core);
        return route(ax, source.y + source.height, target, {
          id:'inlet-' + inletIndex + '-' + connection.core,
          tag:'Ввод ' + (inletIndex ? (inletIndex + 1) + ' · ' : '') + connection.core,
          phase:connection.core,
          section:core ? core.section : inlet.cable.section, from:sourceId, to:connection.device,
          entryY:target.y + 14 + (index % Math.max(1, target.poles || 1)) * 9,
        });
      });
    }).filter(Boolean);
    const wires = [...inletWires, ...project.links.map(link => {
      const a = byId.get(link.a.device), b = byId.get(link.b.device);
      if (!a || !b) return null;
      return route(a.x + a.width / 2, a.y + a.height, b, {
        id:link.id, tag:link.tag, phase:link.phase || '', section:link.section,
        from:link.a.device, to:link.b.device,
      });
    }).filter(Boolean)];

    const maxX = Math.max(...nodes.map(node => node.x + node.width + node.labelWidth + 20), grid.left + grid.column);
    const height = Math.max(...nodes.map(node => node.y + node.height + 60), grid.top + 160);
    return {nodes, wires, width:Math.ceil(maxX + 20), height:Math.ceil(height), columns:columns.size, inlet:inletNodes.length > 0};
  }

  // --- Графические обозначения -------------------------------------------------
  function contact(x, top, bottom, kind) {
    const g = el('g');
    const gapTop = top + 14, gapBottom = bottom - 14;
    g.append(el('line', { x1:x, y1:top, x2:x, y2:gapTop, class:'ld-line' }),
      el('line', { x1:x, y1:gapBottom, x2:x, y2:bottom, class:'ld-line' }),
      el('circle', { cx:x, cy:gapTop, r:2.4, class:'ld-node' }),
      el('circle', { cx:x, cy:gapBottom, r:2.4, class:'ld-node' }),
      el('line', { x1:x, y1:gapTop, x2:x + (kind === 'contactor' ? 8 : 6), y2:gapBottom, class:'ld-contact' }));
    if (kind === 'contactor') {
      g.append(el('path', { d:`M${x+10} ${(gapTop+gapBottom)/2-7} a7 7 0 0 1 0 14`, class:'ld-coil' }));
    }
    return g;
  }

  function releases(x, top, bottom) {
    const mid = (top + bottom) / 2;
    const g = el('g');
    g.append(el('rect', { x:x-18, y:mid-9, width:7, height:9, class:'ld-release' }),
      el('path', { d:`M${x-18} ${mid+1} q5 4 10 0`, class:'ld-release' }));
    return g;
  }

  function busBar(node) {
    const g = el('g');
    const y = node.y + node.height / 2;
    g.append(el('rect', { x:node.x, y, width:node.width, height:7, class:'ld-bus' }));
    for (let x = node.x; x < node.x + node.width; x += 9) {
      g.append(el('line', { x1:x, y1:y+7, x2:x+4, y2:y, class:'ld-hatch' }));
    }
    return g;
  }

  // УГО берётся из единой библиотеки ugo.js: та же геометрия идёт в PDF.
  function symbolOf(node) {
    const g = el('g', { 'data-line-node':node.id, class:'ld-node-group' });
    const base = G.toSvg({...node, x:0, y:0});
    base.setAttribute('transform', 'translate(' + node.x + ' ' + node.y + ')');
    g.append(base);
    return g;
  }

  function legacySymbolOf(node) {
    const g = el('g', { 'data-line-node':node.id, class:'ld-node-group' });
    const top = node.y, bottom = node.y + node.height;
    if (node.kind === 'inlet') {
      node.cores.forEach((core, index) => {
        const x = node.x + 13 + index * 26;
        g.append(el('line', { x1:x, y1:top, x2:x, y2:bottom, class:'ld-line' }),
          el('circle', { cx:x, cy:top + 12, r:3.4, fill:core.color, stroke:'#1d3444', 'stroke-width':'1' }),
          el('text', { x:x, y:top - 6, 'text-anchor':'middle', class:'ld-spec' }, core.label));
      });
      g.append(el('rect', { x:node.x - 4, y:top + node.height / 2 - 3, width:node.width + 8, height:6, class:'ld-bus' }));
      return g;
    }
    if (node.kind === 'busbar' || node.kind === 'terminal') {
      g.append(busBar(node));
      return g;
    }
    if (node.kind === 'meter') {
      const cx = node.x + node.width / 2;
      g.append(el('rect', { x:node.x, y:top + 6, width:node.width, height:node.height - 12, class:'ld-box' }),
        el('line', { x1:node.x, y1:top, x2:node.x, y2:top + 6, class:'ld-line' }),
        el('line', { x1:node.x + node.width, y1:top, x2:node.x + node.width, y2:top + 6, class:'ld-line' }),
        el('text', { x:cx, y:top + node.height / 2 + 4, 'text-anchor':'middle', class:'ld-glyph' }, 'Wh'));
      return g;
    }
    if (node.kind === 'spd') {
      const cx = node.x + node.width / 2;
      g.append(el('line', { x1:cx, y1:top, x2:cx, y2:top + 18, class:'ld-line' }),
        el('rect', { x:cx - 7, y:top + 18, width:14, height:18, class:'ld-box' }),
        el('path', { d:`M${cx-4} ${top+33} l4 -10`, class:'ld-contact' }),
        el('line', { x1:cx, y1:top + 36, x2:cx, y2:top + 52, class:'ld-line' }),
        el('line', { x1:cx - 7, y1:top + 52, x2:cx + 7, y2:top + 52, class:'ld-line' }),
        el('line', { x1:cx - 4, y1:top + 57, x2:cx + 4, y2:top + 57, class:'ld-line' }),
        el('line', { x1:cx - 1.5, y1:top + 62, x2:cx + 1.5, y2:top + 62, class:'ld-line' }));
      return g;
    }
    if (node.kind === 'relay') {
      const cx = node.x + node.width / 2;
      g.append(el('line', { x1:cx, y1:top, x2:cx, y2:top + 12, class:'ld-line' }),
        el('rect', { x:cx - 11, y:top + 12, width:22, height:26, class:'ld-box' }),
        el('text', { x:cx, y:top + 30, 'text-anchor':'middle', class:'ld-glyph' }, 'K'),
        el('line', { x1:cx, y1:top + 38, x2:cx, y2:top + 52, class:'ld-line' }),
        el('line', { x1:cx - 6, y1:top + 52, x2:cx + 6, y2:top + 52, class:'ld-line' }));
      return g;
    }
    const width = Math.max(1, node.poles) * grid.pole;
    for (let pole = 0; pole < node.poles; pole++) {
      const x = node.x + grid.pole / 2 + pole * grid.pole;
      g.append(contact(x, top, bottom, node.kind));
      if (node.kind === 'breaker' || node.kind === 'rcbo') g.append(releases(x, top, bottom));
    }
    if (node.kind === 'rcd' || node.kind === 'rcbo') {
      g.append(el('rect', { x:node.x - 6, y:top + 2, width, height:node.height - 4, class:'ld-diff' }),
        el('text', { x:node.x + node.width - 2, y:top + 16, class:'ld-glyph' }, 'Δ'));
    }
    return g;
  }

  // Подписи справа от аппарата: не попадают под вертикальные проводники.
  function labelsOf(node) {
    const g = el('g', { class:'ld-labels' });
    const x = node.x + node.width + 9;
    g.append(el('text', { x, y:node.y + 17, class:'ld-tag' }, node.tag),
      el('text', { x, y:node.y + 31, class:'ld-spec' }, [node.label, node.phase].filter(Boolean).join(' · ')));
    if (node.penSplit) {
      // Отметка точки разделения: текст, а не выдуманный условный знак.
      g.append(el('text', { x, y:node.y + 45, class:'ld-split', 'data-pen-split':node.id }, 'Точка разделения PEN'),
        el('text', { x, y:node.y + 57, class:'ld-spec' }, 'PEN → N + PE'),
        el('text', { x, y:node.y + 69, class:'ld-spec' }, 'Шина N: ' + node.penSplit.nTag));
    }
    if (node.kind === 'inlet') {
      g.append(el('text', { x, y:node.y + 45, class:'ld-spec' },
        node.cable.mark + ' ' + node.cable.cores + '×' + String(node.cable.section).replace('.', ',') + ' мм²'));
      g.append(el('text', { x, y:node.y + 57, class:'ld-spec' }, node.system));
    } else if (node.sku) {
      g.append(el('text', { x, y:node.y + (node.penSplit ? 81 : 45), class:'ld-post' }, node.sku));
    }
    return g;
  }

  const styles = `
    .ld-line{stroke:#1d3444;stroke-width:1.3;fill:none}
    .ld-contact{stroke:#1d3444;stroke-width:1.5;fill:none}
    .ld-node{fill:#fff;stroke:#1d3444;stroke-width:1.2}
    .ld-box{fill:#fff;stroke:#1d3444;stroke-width:1.3}
    .ld-coil{fill:none;stroke:#1d3444;stroke-width:1.3}
    .ld-release{fill:none;stroke:#1d3444;stroke-width:1.1}
    .ld-diff{fill:none;stroke:#1d3444;stroke-width:1;stroke-dasharray:5 3}
    .ld-bus{fill:#1d3444;stroke:none}.ld-hatch{stroke:#1d3444;stroke-width:1.1}
    .ld-wire{fill:none;stroke:#1d3444;stroke-width:1.25}
    .ld-wire.manual{stroke-dasharray:6 3}
    .ld-tag{fill:#10293a;font-family:Arial,sans-serif;font-weight:bold;font-size:calc(12px * var(--ld-font,1))}
    .ld-spec{fill:#3c5768;font-family:Arial,sans-serif;font-size:calc(10px * var(--ld-font,1))}
    .ld-phase{fill:#0e6b78;font-family:Arial,sans-serif;font-weight:bold;font-size:calc(10px * var(--ld-font,1))}
    .ld-glyph{fill:#1d3444;font-family:Arial,sans-serif;font-weight:bold;font-size:calc(11px * var(--ld-font,1))}
    .ld-wire-label{fill:#1f3d4f;font-family:Arial,sans-serif;font-size:calc(8px * var(--ld-font,1));paint-order:stroke;stroke:#fff;stroke-width:2.4px}
    .ld-post{fill:#7d95a5;font-family:Arial,sans-serif;font-size:calc(9px * var(--ld-font,1))}
    .ld-split{fill:#8a3b12;font-family:Arial,sans-serif;font-weight:bold;font-size:calc(10px * var(--ld-font,1))}
    .ld-frame{fill:#fff;stroke:#22384a;stroke-width:.5}
    .ld-frame-thin{fill:none;stroke:#22384a;stroke-width:.28}
    .ld-sheet-text{fill:#22384a;font:2.6px Arial,sans-serif}
    .ld-sheet-text.bold{font-weight:bold}
    .ld-title{fill:#10293a;font:bold 3.6px Arial,sans-serif}
    .ld-node-group.selected .ld-box,.ld-node-group.selected .ld-contact{stroke:#087585}
    .ld-node-group{cursor:move}`;

  function svgPainter(stage, scalePx = MM) {
    const css = {size:1.6, anchor:'start', bold:false};
    const style = o => (o.bold ? 'font-weight:bold;' : '') + 'fill:#22384a;' +
      'font-size:' + (o.size ?? css.size) + 'px;font-family:Arial,sans-serif';
    return {
      line:(x1,y1,x2,y2,w=.35) => stage.append(el('line', { x1:x1*scalePx, y1:y1*scalePx, x2:x2*scalePx, y2:y2*scalePx,
        stroke:'#22384a', 'stroke-width':w*scalePx, 'stroke-linecap':'square' })),
      rect:(x,y,w,h,o={}) => stage.append(el('rect', { x:x*scalePx, y:y*scalePx, width:w*scalePx, height:h*scalePx,
        fill:o.fill ?? 'none', stroke:'#22384a', 'stroke-width':(o.width ?? .35)*scalePx,
        'stroke-dasharray':o.dash ? o.dash.map(v => v*scalePx).join(' ') : undefined })),
      text:(value,x,y,o={}) => {
        const size = o.size ?? css.size, anchor = o.anchor ?? css.anchor;
        const node = el('text', { x:x*scalePx, y:y*scalePx, style:style({size:size*scalePx,bold:o.bold}),
          'text-anchor':anchor === 'middle' ? 'middle' : anchor === 'end' ? 'end' : 'start' }, value);
        stage.append(node);
        return node;
      },
    };
  }

  // Параметры листа: формат, ориентация, масштаб.
  function sheetOf(project, options = {}) {
    const raw = project.sheet ? {...project.sheet, ...options.sheet} : options.sheet;
    let info = S.normalize(raw);
    if (options.autoFormat || raw?.format === 'auto') {
      info = S.normalize({...raw, format:S.bestFormat(layout(project).width, layout(project).height,
        info.orientation, options.minK || .45)});
    }
    const content = S.contentBox(info.format, info.orientation);
    const model = options.model || layout(project);
    // Один условный шаг схемы ≈ 0,5 мм на листе при масштабе 1:1.
    const nominal = 0.5 / info.scale;
    const fit = Math.min(content.width / Math.max(1, model.width), content.height / Math.max(1, model.height));
    const k = Math.min(nominal, fit);
    const actual = Math.max(1, Math.round(0.5 / k));
    const w = k * model.width, h = k * model.height;
    return { info, content, model, k, actual,
      x: content.x + (content.width - w) / 2,
      y: content.y + (content.height - h) / 2,
      width: w, height: h };
  }

  function draw(target, project, options = {}) {
    const model = layout(project);
    const sheet = sheetOf(project, {...options, model});
    const stage = el('g', { class:'ld-stage' });
    stage.append(el('style', {}, styles));

    // Лист и основная надпись в миллиметрах.
    const page = el('g');
    const painter = svgPainter(page);
    S.frame(painter, {...sheet.info, title:project.title, subtitle:'Однолинейная схема щита',
      scale:sheet.actual, sheet:1, sheets:1});
    stage.append(page);

    // Чертеж схемы.
    const content = el('g', { transform:`translate(${sheet.x*MM} ${sheet.y*MM}) scale(${sheet.k*MM})` });
    // Подписи проводников: фактические размеры, свободное место, ручной сдвиг.
    // Та же раскладка идёт в проверку наложений и в PDF.
    const labelsLib = typeof StudioLabels !== 'undefined' ? StudioLabels : LB;
    const labels = labelsLib.ofProject(project, model);
    const labelById = new Map(labels.map(label => [label.wireId, label]));
    for (const wire of model.wires) {
      const points = wire.points.map(point => point.x + ',' + point.y).join(' ');
      content.append(el('polyline', { points, class:'ld-wire', 'data-line-wire':wire.id }));
      const label = labelById.get(wire.id);
      if (label) content.append(el('text', { x:label.x, y:label.y, class:'ld-wire-label',
        'data-line-label':wire.id }, label.value));
      content.append(el('circle', { cx:wire.points.at(-1).x, cy:wire.points.at(-1).y, r:2.2, class:'ld-node' }));
    }
    for (const node of model.nodes) {
      const group = el('g', { class:'ld-node-group' + (options.selected === node.id ? ' selected' : ''), 'data-node':node.id });
      group.append(symbolOf(node), labelsOf(node));
      group.setAttribute('tabindex', '0');
      group.setAttribute('role', 'button');
      group.setAttribute('aria-label', node.tag + ' ' + (node.rating || node.kind));
      content.append(group);
    }
    stage.append(content);
    target.replaceChildren(stage);
    return {...model, sheet};
  }

  function sheetSize(project, options = {}) {
    const size = S.size(project.sheet?.format || options.format, project.sheet?.orientation || options.orientation);
    return { width:size.width * MM, height:size.height * MM };
  }

  function toSvg(project, options = {}) {
    const model = layout(project);
    const sheet = sheetOf(project, {...options, model});
    const px = sheetSize(project, {format:sheet.info.format, orientation:sheet.info.orientation});
    const svg = el('svg', { xmlns:ns, width:Math.round(px.width), height:Math.round(px.height),
      viewBox:'0 0 ' + px.width + ' ' + px.height, role:'img' });
    svg.append(el('title', {}, 'Однолинейная схема · ' + project.title));
    const holder = document.createElementNS(ns, 'g');
    draw(holder, project, options);
    svg.append(...holder.firstChild.childNodes);
    return { xml:'<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg),
      width:sheet.info.width, height:sheet.info.height, sheet:sheet.info };
  }

  return { grid, layout, draw, toSvg, sheetOf, sheetSize, polesOf, ratingOf, textWidth, styles,
    symbolOf, labelsOf, depths, el };
})();

if (typeof module !== 'undefined') module.exports = StudioLine;
