'use strict';

// Размещение подписей проводников на однолинейной схеме.
// Одна геометрия для редактора, проверки наложений и PDF: подпись получает
// фактические размеры текста, ищет свободное место рядом с проводом и может
// быть передвинута вручную. Координаты — в единицах модели схемы.
const StudioLabels = (() => {
  const size = 8;
  const line = 0.55 * size;       // ширина символа Arial без DOM
  const height = size + 3;

  function textWidth(value) {
    return String(value ?? '').length * line;
  }

  function valueOf(wire) {
    const inlet = String(wire.id).startsWith('inlet-');
    return [
      inlet ? '' : wire.tag,
      wire.phase,
      wire.section ? String(wire.section).replace('.', ',') + ' мм²' : '',
    ].filter(Boolean).join(' · ');
  }

  // Точка привязки: у жилы ввода — слева от блока ввода, у связи — на третьем изгибе.
  function anchorOf(wire, index = 0, top = 0) {
    if (String(wire.id).startsWith('inlet-')) {
      return {x:6, y:top + 16 + index * 13};
    }
    const point = wire.points[2] || wire.points[1] || wire.points[0];
    return {x:point.x + 4, y:point.y - 4};
  }

  function boxOf(label) {
    const width = Math.max(10, textWidth(label.value)) + 2;
    return {x:label.x, y:label.y - height + 3, w:width, h:height};
  }

  function overlaps(a, b, pad = 1) {
    return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad &&
      a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  }

  function segmentHitsBox(a, b, rect) {
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x);
    const y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
    return x1 < rect.x + rect.w && rect.x < x2 && y1 < rect.y + rect.h && rect.y < y2;
  }

  // Прямоугольники аппаратов вместе с их подписями: подпись провода не должна
  // закрывать маркировку и номинал.
  function symbolBoxes(model) {
    return model.nodes.map(node => ({node, rect:{x:node.x, y:node.y,
      w:node.width + node.labelWidth + 4, h:Math.max(node.height, 52)}}));
  }

  const offsets = [
    [0, 0], [0, -11], [0, 11], [0, -22], [0, 22], [0, -33], [0, 33], [0, -44], [0, 44],
    [14, 0], [14, -11], [14, 11], [14, -22], [14, 22],
    [-24, 0], [-24, -11], [-24, 11], [28, -11], [28, 11], [42, -11], [42, 11],
  ];

  // Раскладка подписей: ручные сдвиги и замки сохраняются, остальные подписи
  // получают первое свободное место из списка смещений.
  function place(model, options = {}) {
    const manual = options.labels || {};
    const symbols = symbolBoxes(model);
    const wires = model.wires || [];
    const placed = [];
    const result = [];
    // Жилы ввода подписываем столбцом слева от блока: там нет проводников.
    const inletWires = wires.filter(wire => String(wire.id).startsWith('inlet-'))
      .sort((a, b) => a.points[0].y - b.points[0].y || a.points[0].x - b.points[0].x);
    const inletTop = inletWires.length ? Math.min(...inletWires.map(wire => wire.points[0].y)) - 66 : 0;
    let wireIndex = 0;
    for (const wire of wires) {
      const value = valueOf(wire);
      if (!value) continue;
      const inlet = String(wire.id).startsWith('inlet-');
      const order = inlet ? inletWires.indexOf(wire) : 0;
      const anchor = anchorOf(wire, order, inletTop);
      void wireIndex;
      const saved = manual[wire.id] && typeof manual[wire.id] === 'object' ? manual[wire.id] : null;
      const candidates = saved
        ? [[Number(saved.dx) || 0, Number(saved.dy) || 0]]
        : offsets;
      let chosen = null;
      for (const [dx, dy] of candidates) {
        const label = {wireId:wire.id, value, x:anchor.x + dx, y:anchor.y + dy,
          dx, dy, locked:saved?.locked === true};
        const rect = boxOf(label);
        const hitsSymbol = symbols.some(item => overlaps(rect, item.rect, 0));
        const hitsLabel = placed.some(item => overlaps(rect, item.rect, 0));
        const hitsWire = wires.some(other => {
          if (other.id === wire.id) return false;
          for (let index = 1; index < other.points.length; index++)
            if (segmentHitsBox(other.points[index - 1], other.points[index], rect)) return true;
          return false;
        });
        if (!hitsSymbol && !hitsLabel && !hitsWire) { chosen = label; break; }
        if (!chosen) chosen = label; // худший вариант остаётся, проверка покажет наложение
      }
      if (!chosen) continue;
      const rect = boxOf(chosen);
      placed.push({rect, wireId:wire.id});
      result.push({...chosen, rect});
    }
    return result;
  }

  function ofProject(project, model) {
    return place(model, {labels:project.wireLabels || {}});
  }

  // Смещение подписи вручную: dx, dy в единицах модели, замок запрещает
  // автоматический сдвиг при перестроении схемы.
  function move(project, id, patch) {
    const labels = {...(project.wireLabels || {})};
    const current = labels[id] || {dx:0, dy:0, locked:false};
    labels[id] = {
      dx:Number.isFinite(Number(patch.dx)) ? Math.round(Number(patch.dx)) : current.dx,
      dy:Number.isFinite(Number(patch.dy)) ? Math.round(Number(patch.dy)) : current.dy,
      locked:patch.locked === undefined ? current.locked : patch.locked === true,
    };
    return {...project, wireLabels:labels};
  }

  function reset(project, id) {
    const labels = {...(project.wireLabels || {})};
    if (id) delete labels[id];
    else for (const key of Object.keys(labels)) delete labels[key];
    return {...project, wireLabels:labels};
  }

  return {size, height, textWidth, valueOf, anchorOf, boxOf, place, ofProject, move, reset, overlaps};
})();

if (typeof module !== 'undefined') module.exports = StudioLabels;
