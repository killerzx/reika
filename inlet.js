'use strict';

// Ввод питания — физический объект над DIN-рейками: блок с контактами L/N/PE
// или L1/L2/L3/N/PE. Каждый контакт соединяется с клеммой аппарата, сечение
// жилы выбирается вручную или автоматически по расчётному току линий.
const StudioInlet = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const R = typeof module === 'undefined' ? StudioRouting : require('./routing.js');
  const C = typeof module === 'undefined' ? StudioCalc : require('./engineering.js');
  const g = Object.freeze({left:100, top:125, pitch:24, stride:103, body:62, edge:40, head:48});
  const block = Object.freeze({height:60, minWidth:150, step:34, padding:16});

  function boardOf(project) {
    const width = Math.max(...project.rows) * g.pitch + 2 * g.left;
    const height = g.top + project.rows.length * g.stride + 25;
    return { x:g.edge, y:g.head, width:width - 2 * g.edge, height:height - g.head - 30, width0:width, height0:height };
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const inletsOf = project => project.inlets || (project.inlet ? [project.inlet] : []);

  // Геометрия блока ввода: над рейками, внутри корпуса.
  function blockOf(project, inlet) {
    const board = boardOf(project);
    const cores = M.inletCores(project, inlet);
    const width = Math.max(block.minWidth, block.padding * 2 + cores.length * block.step - (block.step - 20));
    const x = clamp(inlet.x ?? board.x + 20, board.x + 4, Math.max(board.x + 4, board.x + board.width - width - 4));
    const y = clamp(inlet.y ?? board.y + 6, board.y + 4, Math.max(board.y + 4, g.top - block.height - 4));
    const contacts = cores.map((core, index) => {
      const connection = (inlet.connections || []).find(item => item.core === core.name);
      const auto = autoSection(project);
      const manual = connection?.calcMode === 'manual' || inlet.calcMode === 'manual';
      const section = manual ? (connection?.section ?? inlet.cable.section) : (auto.section ?? inlet.cable.section);
      return {...core, connection, auto, manual, section,
        x:x + block.padding + 10 + index * block.step, y:y + 45};
    });
    return {inlet, board, x, y, width, height:block.height, contacts,
      entry:{x:x + width / 2, y}};
  }

  function blocks(project) {
    return inletsOf(project).map(inlet => blockOf(project, inlet));
  }

  // Точка выхода кабеля на выбранной стороне блока.
  function entry(project, inlet = project.inlet) {
    if (!inlet) return null;
    const b = blockOf(project, inlet), side = inlet.side || 'top';
    if (side === 'bottom') return {x:b.x + b.width / 2, y:b.y + b.height, side};
    if (side === 'left') return {x:b.x, y:b.y + b.height / 2, side};
    if (side === 'right') return {x:b.x + b.width, y:b.y + b.height / 2, side};
    return {x:b.x + b.width / 2, y:b.y, side:'top'};
  }

  const inward = side => ({top:{x:0,y:-1}, bottom:{x:0,y:1}, left:{x:-1,y:0}, right:{x:1,y:0}}[side] || {x:0,y:-1});

  function portOf(project, connection) {
    const device = project.devices.find(item => item.id === connection.device);
    if (!device) return null;
    return R.port(device, connection.pin);
  }

  // Трасса жилы: от контакта вниз в свободную полосу над аппаратами, затем к клемме.
  function pathOf(project, inlet, contact, index, total) {
    const b = blockOf(project, inlet);
    // Жила выходит из нижней кромки блока, чтобы не пересекать подписи.
    const from = {x:contact.x, y:b.y + b.height};
    if (!contact.connection) return null;
    const port = portOf(project, contact.connection);
    if (!port) return null;
    const laneOffset = (index % 4) * 3;
    const band = {x:from.x, y:g.top - 10 - laneOffset};
    const points = [from, band, {x:port.x, y:band.y}, port];
    const cleaned = [];
    for (const point of points) {
      const last = cleaned.at(-1);
      if (!last || last.x !== point.x || last.y !== point.y) cleaned.push({x:Math.round(point.x), y:Math.round(point.y)});
    }
    return {points:cleaned, port};
  }

  function length(points) {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += Math.abs(points[i].x - points[i-1].x) + Math.abs(points[i].y - points[i-1].y);
    return Math.round(total);
  }

  // Подбор сечения по расчётному току отходящих линий.
  // Источник допустимых токов: IEC 60364-5-52, таблица B.52.4 (медь, ПВХ, B1).
  function autoSection(project) {
    const summary = M.lineSummary(project);
    if (!summary.count) return {section:null, current:0, basis:'нет отходящих линий — нужно задать нагрузку'};
    const phases = project.supply === 400 ? 3 : 1;
    const current = Math.max(1, summary.current / phases);
    try {
      const pick = C.selectSection({current, method:'B1', ambient:30, grouped:0.8});
      return {section:pick.section, current:Math.round(current * 10) / 10, ampacity:pick.derated,
        basis:'Ib = ' + (Math.round(current * 10) / 10) + ' А, медь, B1, 30 °C, группа 0,8'};
    } catch (error) {
      return {section:null, current:Math.round(current * 10) / 10, basis:error.message};
    }
  }

  // Полная картина одного ввода: контакты, трассы, длины, сечения.
  function build(project, inlet = project.inlet) {
    if (!inlet) return null;
    const b = blockOf(project, inlet);
    const cores = b.contacts.map((contact, index) => {
      const path = pathOf(project, inlet, contact, index, b.contacts.length);
      return {...contact, points:path?.points || null, length:path ? length(path.points) : 0};
    });
    return {
      inlet, block:b, start:b.entry, board:b.board,
      label:inlet.cable.mark + ' ' + inlet.cable.cores + '×' + String(inlet.cable.section).replace('.', ',') + ' мм²',
      cores, connected:cores.filter(core => core.connection).length,
      total:cores.reduce((sum, core) => sum + core.length, 0),
    };
  }

  function all(project) {
    return inletsOf(project).map(inlet => build(project, inlet)).filter(Boolean);
  }

  // Клеммник защитного проводника: тип terminal, в названии есть PE.
  function peTerminal(project) {
    return project.devices.find(device => {
      const part = M.catalog.devices[device.part] || {};
      return part.kind === 'terminal' && /(^|\W)PE(\W|$)|PE-клемм/i.test(String(part.name || ''));
    });
  }

  // Автоматическое подключение: фазные жилы и N идут по порядку на клеммы вводного аппарата,
  // PE — только на PE-клеммник. Защитный проводник не ставится на контакт коммутационного аппарата.
  function autoConnections(project, inlet = project.inlet) {
    const device = M.inletTarget(project);
    const cores = M.inletCores(project, inlet);
    const out = [];
    if (device) {
      const pins = [...M.catalog.devices[device.part].pins];
      let index = 0;
      for (const core of cores) {
        if (core.name === 'PE' || core.name === 'PEN') continue;
        if (!pins[index]) continue;
        out.push({core:core.name, device:device.id, pin:pins[index++]});
      }
    }
    const pe = cores.find(core => core.name === 'PE');
    const terminal = pe ? peTerminal(project) : undefined;
    if (pe && terminal) out.push({core:'PE', device:terminal.id, pin:'P1'});
    return out;
  }

  function freePin(project, deviceId, inlet) {
    const device = project.devices.find(item => item.id === deviceId);
    if (!device) return null;
    const pins = M.catalog.devices[device.part].pins;
    const used = new Set((inlet.connections || []).map(item => item.pin));
    return pins.find(pin => !used.has(pin)) || pins[0];
  }

  return {blockOf, blocks, boardOf, entry, pathOf, length, build, all, autoConnections, autoSection, freePin, peTerminal};
})();

if (typeof module !== 'undefined') module.exports = StudioInlet;
