'use strict';

// Единая библиотека условных графических обозначений (УГО).
// Одна и та же геометрия используется в редакторе (SVG) и в PDF: поэтому схемы совпадают.
// Геометрия задаётся примитивами (линия, прямоугольник, окружность, дуга, текст) в
// координатах узла 0…width × 0…height. Нормативный источник указан у каждого обозначения.
//
// Источники (обозначение стандарта, без выдуманных номеров пунктов):
//   ГОСТ 2.755-87 — устройства коммутационные и контактные соединения;
//   ГОСТ 2.756-76 — воспринимающая часть электромеханических устройств;
//   ГОСТ 2.727-68 — разрядники и ограничители перенапряжений;
//   ГОСТ 2.729-68 — приборы электроизмерительные;
//   ГОСТ 2.723-68 — катушки индуктивности, дроссели, трансформаторы;
//   ГОСТ 2.721-74 — обозначения общего применения (линии связи, шины, заземление);
//   ГОСТ 2.709-89 — обозначения проводов и контактных соединений;
//   ГОСТ 2.710-81 — буквенно-цифровые обозначения;
//   ГОСТ 2.702-2011 — правила выполнения электрических схем;
//   ГОСТ 2.301-68 — форматы.
const StudioUgo = (() => {
  const sources = Object.freeze({
    switching:'ГОСТ 2.755-87',
    receiving:'ГОСТ 2.756-76',
    spd:'ГОСТ 2.727-68',
    meter:'ГОСТ 2.729-68',
    transformer:'ГОСТ 2.723-68',
    general:'ГОСТ 2.721-74',
    wires:'ГОСТ 2.709-89',
    tags:'ГОСТ 2.710-81',
    rules:'ГОСТ 2.702-2011',
    formats:'ГОСТ 2.301-68',
  });

  const library = Object.freeze({
    breaker:{title:'Автоматический выключатель (контакт с расцепителем)', source:sources.switching},
    rcd:{title:'Устройство защитного отключения (дифференциальный ток)', source:sources.switching},
    rcbo:{title:'Дифференциальный автомат (контакт, расцепители, дифзащита)', source:sources.switching},
    contactor:{title:'Контактор (контакт с катушкой)', source:sources.switching + '; ' + sources.receiving},
    relay:{title:'Реле (катушка с контактами)', source:sources.receiving},
    starter:{title:'Пускатель (контактор с тепловым реле)', source:sources.switching},
    meter:{title:'Счётчик электрической энергии', source:sources.meter},
    ammeter:{title:'Измеритель тока', source:sources.meter},
    spd:{title:'Ограничитель перенапряжений (разрядник)', source:sources.spd},
    fuse:{title:'Предохранитель плавкий', source:sources.switching},
    busbar:{title:'Шина сборная', source:sources.general},
    combBus:{title:'Гребенчатая шина', source:sources.general},
    distributionBlock:{title:'Распределительный блок', source:sources.general},
    terminal:{title:'Контактное соединение (клемма)', source:sources.switching},
    inlet:{title:'Ввод питания с жилами', source:sources.general + '; ' + sources.wires},
    transformer:{title:'Трансформатор', source:sources.transformer},
    psu:{title:'Источник питания', source:sources.general},
    ups:{title:'Источник бесперебойного питания', source:sources.general},
    vfd:{title:'Преобразователь частоты', source:sources.general},
    ats:{title:'Автоматический ввод резерва (переключатель)', source:sources.switching},
    manualTransfer:{title:'Переключатель резерва ручной', source:sources.switching},
    button:{title:'Кнопка управления', source:sources.switching},
    lamp:{title:'Лампа индикации', source:sources.general},
    ct:{title:'Трансформатор тока', source:sources.transformer},
    voltageRelay:{title:'Реле напряжения', source:sources.receiving},
    phaseRelay:{title:'Реле контроля фаз', source:sources.receiving},
    timeRelay:{title:'Реле времени', source:sources.receiving},
    impulseRelay:{title:'Импульсное реле', source:sources.receiving},
    thermostat:{title:'Терморегулятор', source:sources.receiving},
    afdd:{title:'Защита от дугового пробоя', source:sources.switching},
    plc:{title:'Программируемый логический контроллер', source:sources.general},
    smartHome:{title:'Модуль автоматизации', source:sources.general},
    grommet:{title:'Кабельный ввод', source:sources.general},
    endStop:{title:'Ограничитель на рейке', source:sources.general},
  });

  const ink = 'line';
  const P = {
    line:(x1,y1,x2,y2,role=ink,w=1.3) => ({t:'line',x1,y1,x2,y2,role,w}),
    rect:(x,y,width,height,role='box',w=1.3,dash) => ({t:'rect',x,y,width,height,role,w,dash}),
    circle:(cx,cy,r,role='node',fill) => ({t:'circle',cx,cy,r,role,fill}),
    arc:(cx,cy,r,a1,a2,role='line') => ({t:'arc',cx,cy,r,a1,a2,role}),
    poly:(points,role='line',w=1.2) => ({t:'poly',points,role,w}),
    text:(text,x,y,size=11,bold=false,anchor='start') => ({t:'text',text,x,y,size,bold,anchor}),
  };

  // Контакт: неподвижная часть, подвижная часть под углом, узлы.
  function contact(x, top, bottom, options = {}) {
    const gapTop = top + 16, gapBottom = bottom - 16, list = [];
    list.push(P.line(x, top, x, gapTop), P.line(x, gapBottom, x, bottom),
      P.circle(x, gapTop, 2.6), P.circle(x, gapBottom, 2.6),
      P.line(x, gapTop, x + 7, gapBottom, 'contact', 1.6));
    if (options.arc) list.push(P.arc(x + 11, (gapTop + gapBottom) / 2, 7, -90, 90, 'coil'));
    return list;
  }

  // Тепловой и электромагнитный расцепитель — ГОСТ 2.755-87.
  function release(x, top, bottom) {
    const mid = (top + bottom) / 2;
    return [P.rect(x - 19, mid - 10, 7, 12, 'release', 1.2),
      P.poly([[x - 19, mid + 2], [x - 15.5, mid + 6], [x - 12, mid + 2]], 'release', 1.1)];
  }

  function bus(node, primitives, hatch = true) {
    const y = node.height / 2;
    primitives.push(P.rect(0, y - 3.5, node.width, 7, 'bus', 1));
    if (hatch) for (let x = 0; x < node.width; x += 9) primitives.push(P.line(x, y + 3.5, x + 4, y - 3.5, 'hatch', 1.1));
  }

  function box(node, primitives, glyph, options = {}) {
    const cx = node.width / 2;
    primitives.push(P.line(cx, 0, cx, 10), P.rect(cx - 13, 10, 26, Math.max(20, node.height - 24), 'box', 1.3),
      P.line(cx, node.height - 14, cx, node.height));
    if (glyph) primitives.push(P.text(glyph, cx, node.height / 2 + 4, 11, true, 'middle'));
    if (options.extra) options.extra(cx, primitives);
  }

  function symbolOf(node) {
    const kind = node.kind || 'breaker';
    const poles = Math.max(1, node.poles || Math.max(1, Math.round(node.width / 30)));
    const top = 0, bottom = node.height;
    const primitives = [];

    if (kind === 'inlet') {
      const cores = node.cores || [];
      cores.forEach((core, index) => {
        const x = 13 + index * 26;
        primitives.push(P.line(x, 0, x, node.height),
          P.circle(x, 12, 3.4, 'node', core.color || '#ffffff'),
          P.text(core.label, x, -6, 9, false, 'middle'));
      });
      primitives.push(P.rect(-4, node.height / 2 - 3, node.width + 8, 6, 'bus', 1));
      return primitives;
    }
    if (kind === 'busbar' || kind === 'combBus' || kind === 'distributionBlock') {
      bus(node, primitives);
      return primitives;
    }
    if (kind === 'terminal') {
      primitives.push(P.circle(node.width / 2, node.height / 2, 5, 'node'), P.line(0, node.height / 2, node.width, node.height / 2));
      return primitives;
    }
    if (kind === 'meter' || kind === 'ammeter') {
      const cx = node.width / 2;
      primitives.push(P.line(cx, 0, cx, 8), P.rect(node.width / 2 - 20, 8, 40, node.height - 16, 'box', 1.3),
        P.text(kind === 'meter' ? 'Wh' : 'A', cx, node.height / 2 + 5, 12, true, 'middle'),
        P.line(cx, node.height - 8, cx, node.height));
      return primitives;
    }
    if (kind === 'spd') {
      const cx = node.width / 2;
      primitives.push(P.line(cx, 0, cx, 16), P.rect(cx - 8, 16, 16, 20, 'box', 1.3),
        P.poly([[cx - 5, 32], [cx - 5, 24], [cx + 2, 30]], 'contact', 1.3),
        P.line(cx, 36, cx, node.height - 12),
        P.line(cx - 8, node.height - 12, cx + 8, node.height - 12),
        P.line(cx - 5, node.height - 7, cx + 5, node.height - 7),
        P.line(cx - 2, node.height - 2, cx + 2, node.height - 2));
      return primitives;
    }
    if (kind === 'fuse') {
      const cx = node.width / 2;
      primitives.push(P.line(cx, 0, cx, node.height), P.rect(cx - 7, 12, 14, node.height - 24, 'box', 1.3),
        P.line(cx - 7, 12, cx + 7, node.height - 12, 'contact', 1.3));
      return primitives;
    }
    if (kind === 'transformer' || kind === 'ct') {
      const cx = node.width / 2, cy = node.height / 2;
      primitives.push(P.line(cx, 0, cx, cy - 14), P.circle(cx, cy - 7, 7), P.circle(cx, cy + 7, 7),
        P.line(cx, cy + 14, cx, node.height));
      if (kind === 'ct') primitives.push(P.text('TA', cx + 12, cy + 4, 9));
      return primitives;
    }
    if (kind === 'ups' || kind === 'psu' || kind === 'vfd' || kind === 'plc' || kind === 'smartHome') {
      const glyph = {ups:'G', psu:'G', vfd:'U', plc:'A', smartHome:'U'}[kind];
      box(node, primitives, glyph, {extra:(cx, list) => {
        if (kind === 'psu' || kind === 'ups') list.push(P.line(cx - 8, node.height / 2 + 12, cx + 8, node.height / 2 + 12, 'line', .9));
        if (kind === 'vfd') list.push(P.poly([[cx - 8, node.height / 2 + 14], [cx - 3, node.height / 2 + 10], [cx + 2, node.height / 2 + 18], [cx + 8, node.height / 2 + 14]], 'line', 1.1));
      }});
      return primitives;
    }
    if (kind === 'button' || kind === 'lamp') {
      const cx = node.width / 2, cy = node.height / 2;
      primitives.push(P.line(cx, 0, cx, cy - 10), P.line(cx, cy + 10, cx, node.height));
      if (kind === 'button') primitives.push(P.line(cx, cy - 10, cx + 6, cy + 8, 'contact', 1.6),
        P.line(cx - 7, cy - 12, cx + 7, cy - 12), P.line(cx, cy - 12, cx, cy - 16));
      else primitives.push(P.circle(cx, cy, 8), P.line(cx - 8, cy - 8, cx + 8, cy + 8), P.line(cx - 8, cy + 8, cx + 8, cy - 8));
      return primitives;
    }
    if (kind === 'ats' || kind === 'manualTransfer') {
      const cx = node.width / 2;
      primitives.push(P.line(10, 0, 10, 16), P.line(node.width - 10, 0, node.width - 10, 16),
        P.circle(10, 16, 2.6), P.circle(node.width - 10, 16, 2.6),
        P.line(10, 16, cx, node.height - 18, 'contact', 1.6),
        P.circle(cx, node.height - 18, 2.6), P.line(cx, node.height - 16, cx, node.height),
        P.text(kind === 'ats' ? 'АВР' : 'QS', cx, node.height / 2, 9, true, 'middle'));
      return primitives;
    }
    if (['relay','starter','voltageRelay','phaseRelay','timeRelay','impulseRelay','thermostat','afdd','grommet','endStop'].includes(kind)) {
      const glyph = {relay:'K', starter:'KM', voltageRelay:'KV', phaseRelay:'KP', timeRelay:'KT',
        impulseRelay:'KI', thermostat:'ST', afdd:'QA', grommet:'', endStop:''}[kind];
      box(node, primitives, glyph);
      return primitives;
    }

    // Автоматы, УЗО, диффавтоматы, контакторы и прочие коммутационные аппараты.
    for (let pole = 0; pole < poles; pole++) {
      const x = 15 + pole * 30;
      primitives.push(...contact(x, top, bottom, {arc:kind === 'contactor'}));
      if (kind === 'breaker' || kind === 'rcbo' || kind === 'afdd') primitives.push(...release(x, top, bottom));
    }
    if (kind === 'rcd' || kind === 'rcbo') {
      primitives.push(P.rect(-6, 2, node.width + 12, node.height - 4, 'diff', 1, [5, 3]),
        P.text('Δ', node.width - 2, 16, 11, true));
    }
    if (kind === 'contactor') primitives.push(P.text('KM', node.width - 2, node.height - 4, 9));
    return primitives;
  }

  // --- Вывод в SVG (редактор) -------------------------------------------------
  const svgClass = {line:'ld-line', contact:'ld-contact', node:'ld-node', box:'ld-box', coil:'ld-coil',
    release:'ld-release', diff:'ld-diff', bus:'ld-bus', hatch:'ld-hatch'};

  function toSvg(node, options = {}) {
    const ns = 'http://www.w3.org/2000/svg';
    const group = document.createElementNS(ns, 'g');
    const label = (text, x, y, size, bold, anchor) => {
      const el = document.createElementNS(ns, 'text');
      el.setAttribute('x', x); el.setAttribute('y', y);
      el.setAttribute('class', 'ld-glyph');
      el.setAttribute('style', 'font-size:' + size + 'px' + (bold ? ';font-weight:bold' : ''));
      if (anchor === 'middle') el.setAttribute('text-anchor', 'middle');
      el.textContent = text;
      group.append(el);
    };
    for (const p of symbolOf(node)) {
      if (p.t === 'line') {
        const el = document.createElementNS(ns, 'line');
        el.setAttribute('x1', p.x1); el.setAttribute('y1', p.y1);
        el.setAttribute('x2', p.x2); el.setAttribute('y2', p.y2);
        el.setAttribute('class', svgClass[p.role] || 'ld-line');
        if (p.w !== 1.3) el.setAttribute('stroke-width', p.w);
        group.append(el);
      } else if (p.t === 'rect') {
        const el = document.createElementNS(ns, 'rect');
        el.setAttribute('x', p.x); el.setAttribute('y', p.y);
        el.setAttribute('width', p.width); el.setAttribute('height', p.height);
        el.setAttribute('class', svgClass[p.role] || 'ld-box');
        if (p.dash) el.setAttribute('stroke-dasharray', p.dash.join(' '));
        group.append(el);
      } else if (p.t === 'circle') {
        const el = document.createElementNS(ns, 'circle');
        el.setAttribute('cx', p.cx); el.setAttribute('cy', p.cy); el.setAttribute('r', p.r);
        el.setAttribute('class', svgClass[p.role] || 'ld-node');
        if (p.fill) { el.setAttribute('fill', p.fill); el.setAttribute('stroke', '#1d3444'); el.setAttribute('stroke-width', '1'); }
        group.append(el);
      } else if (p.t === 'poly') {
        const el = document.createElementNS(ns, 'polyline');
        el.setAttribute('points', p.points.map(([x, y]) => x + ',' + y).join(' '));
        el.setAttribute('class', svgClass[p.role] || 'ld-line');
        group.append(el);
      } else if (p.t === 'arc') {
        const start = [p.cx + p.r * Math.cos(p.a1 * Math.PI / 180), p.cy + p.r * Math.sin(p.a1 * Math.PI / 180)];
        const end = [p.cx + p.r * Math.cos(p.a2 * Math.PI / 180), p.cy + p.r * Math.sin(p.a2 * Math.PI / 180)];
        const el = document.createElementNS(ns, 'path');
        el.setAttribute('d', 'M' + start[0] + ' ' + start[1] + ' A' + p.r + ' ' + p.r + ' 0 0 1 ' + end[0] + ' ' + end[1]);
        el.setAttribute('class', svgClass[p.role] || 'ld-line');
        el.setAttribute('fill', 'none');
        group.append(el);
      } else if (p.t === 'text') {
        label(p.text, p.x, p.y, p.size, p.bold, p.anchor);
      }
    }
    if (options.scale) group.setAttribute('transform', 'scale(' + options.scale + ')');
    return group;
  }

  // --- Вывод в PDF ------------------------------------------------------------
  // pen: { line(x1,y1,x2,y2,{color,width}), label(x,y,size,text,{bold,color}), measure(text,size) }
  const pdfRole = {line:['0.12 0.2 0.26', .8], contact:['0.12 0.2 0.26', .9], node:['0.12 0.2 0.26', .8],
    box:['0.12 0.2 0.26', .8], coil:['0.12 0.2 0.26', .8], release:['0.12 0.2 0.26', .8],
    diff:['0.12 0.2 0.26', .6], bus:['0.12 0.2 0.26', .8], hatch:['0.12 0.2 0.26', .5]};

  function toPdf(pen, node, transform) {
    const T = transform || {x:0, y:0, k:1};
    const X = x => T.x + x * T.k, Y = y => T.y + y * T.k;
    const style = role => pdfRole[role] || pdfRole.line;
    for (const p of symbolOf(node)) {
      const [color, width] = style(p.role);
      if (p.t === 'line') pen.line(X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), {color, width:width * Math.max(.6, T.k)});
      else if (p.t === 'poly') {
        for (let i = 1; i < p.points.length; i++) {
          pen.line(X(p.points[i - 1][0]), Y(p.points[i - 1][1]), X(p.points[i][0]), Y(p.points[i][1]),
            {color, width:width * Math.max(.6, T.k)});
        }
      } else if (p.t === 'circle') {
        const steps = 20;
        for (let i = 1; i <= steps; i++) {
          const a1 = (i - 1) / steps * Math.PI * 2, a2 = i / steps * Math.PI * 2;
          pen.line(X(p.cx + p.r * Math.cos(a1)), Y(p.cy + p.r * Math.sin(a1)),
            X(p.cx + p.r * Math.cos(a2)), Y(p.cy + p.r * Math.sin(a2)), {color, width:width * Math.max(.6, T.k)});
        }
      } else if (p.t === 'arc') {
        const steps = 12;
        for (let i = 1; i <= steps; i++) {
          const a1 = (p.a1 + (p.a2 - p.a1) * (i - 1) / steps) * Math.PI / 180;
          const a2 = (p.a1 + (p.a2 - p.a1) * i / steps) * Math.PI / 180;
          pen.line(X(p.cx + p.r * Math.cos(a1)), Y(p.cy + p.r * Math.sin(a1)),
            X(p.cx + p.r * Math.cos(a2)), Y(p.cy + p.r * Math.sin(a2)), {color, width:width * Math.max(.6, T.k)});
        }
      } else if (p.t === 'text') {
        const size = Math.max(3, p.size * T.k);
        let x = X(p.x);
        if (p.anchor === 'middle') x -= pen.measure(p.text, size, p.bold) / 2;
        pen.label(x, Y(p.y), size, p.text, {bold:p.bold, color});
      }
    }
    // Прямоугольники рисуем четырьмя линиями: у PDF нет команды rect.
    for (const p of symbolOf(node)) {
      if (p.t !== 'rect') continue;
      const [color, width] = style(p.role);
      if (p.dash) {
        // Пунктир: короткие штрихи по верхней и нижней стороне.
        for (let x = p.x; x < p.x + p.width; x += 8) {
          const x2 = Math.min(p.x + p.width, x + 5);
          pen.line(X(x), Y(p.y), X(x2), Y(p.y), {color, width:width * T.k});
          pen.line(X(x), Y(p.y + p.height), X(x2), Y(p.y + p.height), {color, width:width * T.k});
        }
        continue;
      }
      pen.line(X(p.x), Y(p.y), X(p.x + p.width), Y(p.y), {color, width:width * T.k});
      pen.line(X(p.x), Y(p.y + p.height), X(p.x + p.width), Y(p.y + p.height), {color, width:width * T.k});
      pen.line(X(p.x), Y(p.y), X(p.x), Y(p.y + p.height), {color, width:width * T.k});
      pen.line(X(p.x + p.width), Y(p.y), X(p.x + p.width), Y(p.y + p.height), {color, width:width * T.k});
    }
  }

  function legend() {
    return Object.entries(library).map(([kind, item]) => ({kind, ...item}));
  }

  return {library, sources, legend, symbolOf, toSvg, toPdf, contact, release};
})();

if (typeof module !== 'undefined') module.exports = StudioUgo;
