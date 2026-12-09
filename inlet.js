'use strict';

// Ввод питания как физический объект: точка ввода на корпусе щита, кабель,
// жилы и их трассы до клемм аппаратов. Геометрия совпадает с холстом компоновки.
const StudioInlet = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const R = typeof module === 'undefined' ? StudioRouting : require('./routing.js');
  const g = Object.freeze({left:100, top:125, pitch:24, stride:103, body:62, edge:40, head:48});

  function boardOf(project) {
    const width = Math.max(...project.rows) * g.pitch + 2 * g.left;
    const height = g.top + project.rows.length * g.stride + 25;
    return { x:g.edge, y:g.head, width:width - 2 * g.edge, height:height - g.head - 30, width0:width, height0:height };
  }

  // Точка ввода на выбранной стороне корпуса.
  function entry(project) {
    const board = boardOf(project), inlet = project.inlet;
    if (!inlet) return null;
    const side = inlet.side;
    if (side === 'top') return { x:clamp(inlet.x, board.x + 20, board.x + board.width - 20), y:board.y, side };
    if (side === 'bottom') return { x:clamp(inlet.x, board.x + 20, board.x + board.width - 20), y:board.y + board.height, side };
    if (side === 'left') return { x:board.x, y:clamp(inlet.y, board.y + 20, board.y + board.height - 20), side };
    return { x:board.x + board.width, y:clamp(inlet.y, board.y + 20, board.y + board.height - 20), side };
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // Направление входа внутрь щита.
  function inward(side) {
    return { top:{x:0,y:1}, bottom:{x:0,y:-1}, left:{x:1,y:0}, right:{x:-1,y:0} }[side];
  }

  function portOf(project, connection) {
    const device = project.devices.find(item => item.id === connection.device);
    if (!device) return null;
    return R.port(device, connection.pin);
  }

  // Ортогональная трасса жилы: от точки ввода к клемме аппарата.
  function pathOf(project, connection, index, count) {
    const start = entry(project);
    if (!start) return null;
    const dir = inward(start.side), spread = (index - (count - 1) / 2) * 7;
    const from = { x:Math.round(start.x + (dir.x === 0 ? spread : 0)), y:Math.round(start.y + (dir.y === 0 ? spread : 0)) };
    const inside = { x:from.x + dir.x * 28, y:from.y + dir.y * 28 };
    const port = portOf(project, connection);
    if (!port) return { points:[from, inside], start:from };
    const vertical = dir.x === 0;
    const points = vertical
      ? [from, inside, { x:inside.x, y:port.y }, { x:port.x, y:port.y }]
      : [from, inside, { x:port.x, y:inside.y }, { x:port.x, y:port.y }];
    return { points, start:from, port };
  }

  function length(points) {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
    return Math.round(total);
  }

  // Полная картина ввода: жилы, трассы, длины. Используется холстом и экспортом.
  function build(project) {
    const cores = M.inletCores(project);
    if (!cores.length) return null;
    const plan = cores.map((core, index) => {
      const connection = (project.inlet.connections || []).find(item => item.core === core.name);
      const path = connection ? pathOf(project, connection, index, cores.length) : null;
      return { ...core, connection, points:path?.points || null, length:path ? length(path.points) : 0 };
    });
    const start = entry(project), board = boardOf(project);
    return {
      inlet: project.inlet, start, board,
      label: project.inlet.cable.mark + ' ' + project.inlet.cable.cores + '×' + String(project.inlet.cable.section).replace('.', ',') + ' мм²',
      cores: plan, connected: plan.filter(core => core.connection).length,
      total: plan.reduce((sum, core) => sum + core.length, 0),
    };
  }

  // Автоматическое подключение: жилы идут по порядку на клеммы вводного аппарата.
  function autoConnections(project) {
    const device = M.inletTarget(project);
    if (!device) return [];
    const pins = M.catalog.devices[device.part].pins;
    const cores = M.inletCores(project);
    return cores.map((core, index) => pins[index] ? { core:core.name, device:device.id, pin:pins[index] } : null).filter(Boolean);
  }

  return { boardOf, entry, pathOf, length, build, autoConnections };
})();

if (typeof module !== 'undefined') module.exports = StudioInlet;
