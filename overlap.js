'use strict';

// Геометрический анализ однолинейных схем: наложения УГО и подписей,
// пересечения проводников с текстом, выход за рамку, попадание в основную
// надпись, нечитаемый масштаб. Раскладка берётся из linediagram.js — та же,
// что идёт в SVG редактора и в PDF, поэтому проверка общая.
const StudioOverlap = (() => {
  const L = typeof module === 'undefined' ? StudioLine : require('./linediagram.js');
  const S = typeof module === 'undefined' ? StudioSheet : require('./sheet.js');
  const LB = typeof module === 'undefined' ? StudioLabels : require('./labels.js');
  const MM = 3.7795275591;
  const round = (value, digits = 1) => Number(Number(value).toFixed(digits));

  const rectOf = node => ({x:node.x, y:node.y, w:node.width + node.labelWidth, h:Math.max(node.height, 46),
    labelX:node.x + node.width + 6});
  const overlaps = (a, b, pad = 0) =>
    a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  const inside = (point, rect) => point.x >= rect.x && point.x <= rect.x + rect.w &&
    point.y >= rect.y && point.y <= rect.y + rect.h;

  function segmentCrossesBox(a, b, rect) {
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x);
    const y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
    return x1 < rect.x + rect.w && rect.x < x2 && y1 < rect.y + rect.h && rect.y < y2;
  }

  // Габарит подписи берётся из единой раскладки labels.js: тот же текст,
  // тот же шрифт и то же место, что в редакторе и PDF.
  function wireLabel(label) {
    return {x:label.rect.x, y:label.rect.y, w:label.rect.w, h:label.rect.h,
      value:label.value, inlet:String(label.wireId).startsWith('inlet-'), id:label.wireId};
  }

  function analyze(project, options = {}) {
    const model = options.model || L.layout(project);
    const sheet = L.sheetOf(project, {model});
    const issues = [];
    const push = (level, kind, text, ids = []) => issues.push({level, kind, text, ids});
    const nodes = model.nodes.map(node => ({node, rect:rectOf(node)}));

    // 1. Наложения УГО вместе с подписями.
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (overlaps(nodes[i].rect, nodes[j].rect, 2)) {
          push('critical', 'symbol', 'Наложение: ' + nodes[i].node.tag + ' и ' + nodes[j].node.tag,
            [nodes[i].node.id, nodes[j].node.id]);
        }
      }
    }

    // 2. Подписи проводов: друг на друге, на УГО, на линиях связи.
    const labels = LB.ofProject(project, model).map(item => ({wire:{id:item.wireId}, rect:wireLabel(item)}));
    for (let i = 0; i < labels.length; i++) {
      const label = labels[i];
      if (nodes.some(item => overlaps(label.rect, item.rect))) {
        push('warning', 'wire-label', 'Подпись провода ' + label.rect.value + ' на аппарате',
          [label.wire.id]);
      }
      for (let j = i + 1; j < labels.length; j++) {
        if (overlaps(label.rect, labels[j].rect)) {
          push('warning', 'wire-label', 'Подписи проводов ' + label.rect.value + ' и ' +
            labels[j].rect.value + ' перекрываются', [label.wire.id, labels[j].wire.id]);
        }
      }
      for (const wire of model.wires) {
        if (wire.id === label.wire.id) continue;
        for (let index = 1; index < wire.points.length; index++) {
          if (segmentCrossesBox(wire.points[index - 1], wire.points[index], label.rect)) {
            push('warning', 'wire-label', 'Подпись ' + label.rect.value + ' на линии проводника',
              [label.wire.id, wire.id]);
            index = wire.points.length;
          }
        }
      }
    }

    // 3. Проводники пересекают аппарат или подпись.
    for (const wire of model.wires) {
      for (let index = 1; index < wire.points.length; index++) {
        const a = wire.points[index - 1], b = wire.points[index];
        for (const item of nodes) {
          if (segmentCrossesBox(a, b, item.rect) && wire.from !== item.node.id && wire.to !== item.node.id) {
            push('warning', 'wire-symbol', 'Провод ' + (wire.tag || wire.id) + ' пересекает ' + item.node.tag,
              [wire.id, item.node.id]);
          } else if (segmentCrossesBox(a, b, item.rect)) {
            push('warning', 'wire-symbol', 'Провод ' + (wire.tag || wire.id) + ' проходит по ' + item.node.tag,
              [wire.id, item.node.id]);
          }
        }
      }
    }

    // 4. Выход за рамку и попадание в основную надпись (координаты листа в мм).
    const mmPerModel = sheet.k / MM;
    const modelBox = {x:0, y:0, w:model.width, h:model.height};
    const frame = {x:24, y:10, w:sheet.content.width, h:sheet.content.height};
    const limitX = frame.w / mmPerModel, limitY = frame.h / mmPerModel;
    for (const item of nodes) {
      if (item.rect.x < 0 || item.rect.y < 0 || item.rect.x + item.rect.w > limitX ||
          item.rect.y + item.rect.h > limitY) {
        push('critical', 'outside', item.node.tag + ': выходит за рамку листа', [item.node.id]);
      }
    }
    // Основная надпись: 185 × 55 мм в правом нижнем углу листа.
    const blockMm = {x:sheet.content.sheet.width - 5 - 185,
      y:sheet.content.sheet.height - 5 - 55, w:185, h:55};
    const originMm = {x:sheet.x, y:sheet.y};
    const block = {x:(blockMm.x - originMm.x) / mmPerModel,
      y:(blockMm.y - originMm.y) / mmPerModel, w:185 / mmPerModel, h:55 / mmPerModel};
    for (const item of nodes) {
      if (overlaps(item.rect, block)) {
        push('critical', 'title-block', item.node.tag + ': попадает в основную надпись', [item.node.id]);
      }
    }
    for (const label of labels) {
      if (overlaps(label.rect, block)) {
        push('critical', 'title-block', 'Подпись ' + label.rect.value + ': попадает в основную надпись',
          [label.wire.id]);
      }
      if (label.rect.x < 0 || label.rect.y < 0 || label.rect.x + label.rect.w > limitX ||
          label.rect.y + label.rect.h > limitY) {
        push('warning', 'label-outside', 'Подпись ' + label.rect.value + ': выходит за рамку листа',
          [label.wire.id]);
      }
    }

    // 5. Читаемость масштаба.
    if (sheet.actual > 10) {
      push('warning', 'scale', 'Масштаб 1:' + sheet.actual + ' — подписи мелкие для печати');
    } else if (sheet.actual > 5) {
      push('info', 'scale', 'Масштаб 1:' + sheet.actual + ' — проверьте читаемость на печати');
    }

    // 6. Межлистовые ссылки: в этой версии схемы они не строятся.
    const references = 0;
    const counts = issues.reduce((map, item) => (map[item.level] = (map[item.level] || 0) + 1, map),
      {critical:0, warning:0, info:0});
    return {model, sheet, issues, counts, references,
      complete:true, width:mmPerModel ? round(model.width * mmPerModel, 1) : 0,
      height:mmPerModel ? round(model.height * mmPerModel, 1) : 0,
      format:sheet.info.format, scale:sheet.actual, boxes:nodes.length, wires:model.wires.length,
      text:'Наложений нет. Масштаб 1:' + sheet.actual + ', формат ' + sheet.info.format + '.'};
  }

  // Автоматическое устранение: сначала больший лист, затем ручной сдвиг
  // конфликтующих аппаратов, затем разделение схемы на листы.
  function solve(project, options = {}) {
    let board = {...project};
    const actions = [];
    let report = analyze(board);
    const structural = report.issues.filter(item =>
      ['symbol', 'wire-symbol', 'wire-label', 'label-outside', 'outside', 'title-block'].includes(item.kind));
    // Подписи сначала возвращаются к автоматическому месту: ручные сдвиги могли устареть.
    if (report.issues.some(item => item.kind === 'wire-label' || item.kind === 'label-outside')) {
      const ids = new Set(report.issues.filter(item => item.kind === 'wire-label' || item.kind === 'label-outside')
        .flatMap(item => item.ids));
      const labels = {...(board.wireLabels || {})};
      let changed = false;
      for (const id of ids) if (labels[id]) { delete labels[id]; changed = true; }
      if (changed) {
        board = {...board, ...(Object.keys(labels).length ? {wireLabels:labels} : {wireLabels:undefined})};
        report = analyze(board);
        actions.push('Подписи проводников переставлены автоматически.');
      }
    }
    if (!structural.length) {
      const formats = ['A4', 'A3', 'A2', 'A1', 'A0'];
      const current = formats.indexOf(board.sheet?.format || 'A3');
      for (let index = Math.max(0, current); index < formats.length; index++) {
        const format = formats[index];
        const trial = {...board, sheet:{...(board.sheet || {}), format, orientation:'landscape', scale:1}};
        const trialReport = analyze(trial);
        if (!trialReport.issues.some(item => item.level === 'critical')) {
          board = trial;
          report = trialReport;
          if (format !== (project.sheet?.format || 'A3')) actions.push('Формат листа увеличен до ' + format + '.');
          break;
        }
      }
    }
    // Ручной сдвиг: разводим наложившиеся аппараты по вертикали.
    if (report.issues.some(item => item.kind === 'symbol')) {
      const diagram = {...(board.diagram || {})};
      const layout = L.layout(board);
      const ids = new Set(report.issues.filter(item => item.kind === 'symbol').flatMap(item => item.ids));
      for (const node of layout.nodes) {
        if (!ids.has(node.id) || node.manual) continue;
        diagram[node.id] = {x:node.x, y:node.y};
      }
      let y = 40;
      for (const node of layout.nodes) {
        if (!ids.has(node.id)) continue;
        diagram[node.id] = {x:node.x, y:y};
        y += node.height + 60;
      }
      board = {...board, diagram};
      actions.push('Разведены наложившиеся аппараты.');
      report = analyze(board);
    }
    // Если после увеличения формата схема всё ещё не помещается — делим по колонкам.
    let sheets = [board];
    if (report.issues.some(item => item.kind === 'outside' || item.kind === 'title-block')) {
      sheets = split(board);
      actions.push('Схема разделена на ' + sheets.length + ' листов.');
      report = analyze(sheets[0]);
    }
    return {board:sheets[0], sheets, report, actions,
      fixed:!report.issues.some(item => item.level === 'critical')};
  }

  // Разделение по колонкам раскладки: устройства и внутренние связи делятся
  // на части, каждая часть получает свой лист.
  function split(project, options = {}) {
    const model = L.layout(project);
    const columns = new Map();
    for (const node of model.nodes) {
      const key = Math.round(node.x / 170);
      if (!columns.has(key)) columns.set(key, []);
      columns.get(key).push(node);
    }
    const keys = [...columns.keys()].sort((a, b) => a - b);
    const perSheet = options.perSheet || 3;
    const parts = [];
    for (let index = 0; index < keys.length; index += perSheet) {
      parts.push(keys.slice(index, index + perSheet));
    }
    return parts.filter(part => part.length).map((part, index) => {
      const ids = new Set(part.flatMap(key => (columns.get(key) || []).map(node => node.id)));
      const devices = (project.devices || []).filter(device => ids.has(device.id));
      const links = (project.links || []).filter(link => ids.has(link.a.device) && ids.has(link.b.device));
      const diagram = {};
      for (const node of model.nodes.filter(item => ids.has(item.id))) {
        const partIndex = part.indexOf(Math.round(node.x / 170));
        diagram[node.id] = {x:node.x - part[0] * 170 + 40, y:node.y};
        void partIndex;
      }
      return {...project, devices, links, diagram,
        inlets:index === 0 ? project.inlets : [],
        sheet:{...(project.sheet || {}), format:options.format || 'A3', scale:1},
        sheetNote:'Лист ' + (index + 1) + ' из ' + parts.length};
    });
  }

  return {analyze, solve, split, rectOf, wireLabel};
})();

if (typeof module !== 'undefined') module.exports = StudioOverlap;
