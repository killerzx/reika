'use strict';

// Проект из нескольких щитов: нагрузки, межщитовые кабели и согласование защит.
// Расчёты повторяют одиночный щит: I = P/(U·cosφ), ΔU = 2·I·L·ρ/S (√3 для трёх фаз),
// Ib ≤ In ≤ Iz и I2 ≤ 1,45·Iz. Сечения — IEC 60364-5-52, таблица B.52.4 (медь, B1).
const StudioMulti = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const C = typeof module === 'undefined' ? StudioCalc : require('./engineering.js');
  const round = (value, digits = 2) => Number(value.toFixed(digits));

  function boards(p) {
    return M.allBoards(p);
  }

  function ownPower(board) {
    return (board.lines || []).reduce((sum, line) => sum + line.power, 0);
  }

  // Нагрузка щита с учётом всех нижестоящих щитов. Циклы не считаются дважды.
  function downstreamPower(p, boardId, seen = new Set()) {
    if (seen.has(boardId)) return 0;
    seen.add(boardId);
    const board = M.boardOf(p, boardId);
    if (!board) return 0;
    const own = ownPower(board);
    return (p.boardLinks || [])
      .filter(link => link.from.board === boardId)
      .reduce((sum, link) => sum + downstreamPower(p, link.to.board, new Set(seen)), own);
  }

  function incoming(p, boardId) {
    return (p.boardLinks || []).filter(link => link.to.board === boardId);
  }

  function outgoing(p, boardId) {
    return (p.boardLinks || []).filter(link => link.from.board === boardId);
  }

  // Корневые щиты — без входящих межщитовых линий.
  function roots(p) {
    return boards(p).filter(board => incoming(p, board.id).length === 0);
  }

  function totalPower(p) {
    const list = roots(p);
    const source = list.length ? list : [p];
    return source.reduce((sum, board) => sum + downstreamPower(p, board.id), 0);
  }

  function linkCurrent(p, link) {
    const power = downstreamPower(p, link.to.board);
    const voltage = link.phases === 3 ? 400 : 230;
    const amps = power / (link.phases === 3 ? Math.sqrt(3) * voltage : voltage);
    return {power, amps:round(amps), voltage};
  }

  function autoSection(p, link) {
    const {amps} = linkCurrent(p, link);
    if (!(amps > 0)) return null;
    try {
      return C.selectSection({current:amps, method:'B1', ambient:30, grouped:0.9});
    } catch {
      return null;
    }
  }

  function breakerOf(board) {
    const poles = device => Number(/(\d)\s*P/.exec(M.catalog.devices[device.part].rating || '')?.[1] || M.catalog.devices[device.part].width);
    const rated = device => /(?:^|\s)(?:[BCD])(\d+)/.test(M.catalog.devices[device.part].rating || '');
    let target = M.inletTarget(board);
    // У щита без ввода защиту представляет самый многополюсный аппарат с номиналом.
    if (!target) target = [...(board.devices || [])].filter(rated).sort((a,b)=>poles(b)-poles(a))[0];
    if (!target) return null;
    const part = M.catalog.devices[target.part];
    const rating = Number(/(?:C|B|D)(\d+)/.exec(part.rating || '')?.[1] || 0);
    return {device:target, part, rating:rating || null};
  }

  // Полный отчёт по одной межщитовой линии.
  function linkReport(p, link) {
    const load = linkCurrent(p, link);
    const auto = autoSection(p, link);
    const manual = link.calcMode === 'manual';
    const section = manual ? link.cable.section : (auto?.section ?? link.cable.section);
    const derated = C.ampacity[String(section)]?.['B1'] ?? null;
    const drop = C.voltageDrop({current:Math.max(0.1, load.amps), length:link.cable.length,
      section, voltage:load.voltage, phases:link.phases, conductor:link.cable.material});
    const targetBoard = M.boardOf(p, link.to.board);
    const sourceBoard = M.boardOf(p, link.from.board);
    const protection = targetBoard ? breakerOf(targetBoard) : null;
    const checks = [];
    const add = (name, pass, detail, level) => checks.push({name, pass, detail, level:level || (pass ? 'ok' : 'critical')});
    add('Расчётный ток нижестоящих щитов', true,
      'S = ' + Math.round(load.power) + ' Вт, Ib = ' + load.amps + ' А', 'info');
    add('Сечение по допустимому току', !auto || section >= auto.section,
      'Нужно ' + (auto?.section ?? '—') + ' мм², принято ' + section + ' мм² (B1, 30 °C, группа 0,9)',
      auto && section < auto.section ? 'critical' : auto ? 'ok' : 'nodata');
    if (Number.isFinite(derated)) {
      add('Нагрев кабеля', load.amps <= round(derated * 0.9),
        'Ib = ' + load.amps + ' А, Iz = ' + round(derated * 0.9) + ' А с групповой поправкой');
    } else {
      add('Допустимый ток кабеля', false, 'Нет табличного значения для сечения ' + section + ' мм²', 'nodata');
    }
    add('Падение напряжения', drop.percent <= 5,
      'ΔU = ' + drop.percent + ' % при длине ' + link.cable.length + ' м (порог 5 %)',
      drop.percent <= 5 ? 'ok' : 'warning');
    if (protection && protection.rating) {
      const pick = C.selectBreaker({current:load.amps, iz:round((derated || 0) * 0.9), curve:'C'});
      add('Номинал аппарата принимающего щита', protection.rating >= load.amps,
        'In = ' + protection.rating + ' А (' + protection.device.tag + '), Ib = ' + load.amps + ' А');
      add('Согласование защит', pick.ok || protection.rating >= load.amps,
        'Отходящий аппарат ' + sourceBoard.title + ' → ' + protection.device.tag + '; ' +
        (pick.rating ? 'рекомендуемый номинал ' + pick.rating + ' А' : 'нет подходящего номинала'),
        pick.ok ? 'ok' : 'warning');
    } else {
      add('Защита принимающего щита', false, 'Вводной аппарат не определён — согласование не проверено', 'nodata');
    }
    if (targetBoard && targetBoard.supply === 400) {
      const balance = phaseBalance(targetBoard);
      add('Распределение нагрузки по фазам', balance.percent <= 15,
        'Неравномерность ' + balance.percent + ' % (L1 ' + Math.round(balance.power.L1) + ', L2 ' +
        Math.round(balance.power.L2) + ', L3 ' + Math.round(balance.power.L3) + ' Вт, порог 15 %)',
        balance.percent <= 15 ? 'ok' : 'warning');
    }
    if (targetBoard && targetBoard.supply !== undefined) {
      const wanted = link.phases === 3 ? 400 : 230;
      add('Род сети линии', targetBoard.supply === wanted,
        'Линия ' + (link.phases === 3 ? 'трёхфазная' : 'однофазная') + ', щит ' +
        (M.supplyNames[targetBoard.supply] || targetBoard.supply),
        targetBoard.supply === wanted ? 'ok' : 'critical');
    }
    const level = checks.some(item => item.level === 'critical' && !item.pass) ? 'critical'
      : checks.some(item => item.level === 'warning' && !item.pass) ? 'warning'
      : checks.some(item => item.level === 'nodata') ? 'nodata' : 'ok';
    return {load, auto, section, derated, drop, protection, checks, level, manual};
  }

  function phaseBalance(board) {
    const power = {L1:0, L2:0, L3:0};
    for (const line of board.lines || []) {
      const phase = line.phase || (board.supply === 400 ? 'L1' : 'L1');
      power[phase] = (power[phase] || 0) + line.power;
    }
    const values = Object.values(power);
    const mean = values.reduce((a,b)=>a+b,0) / (values.length || 1);
    const spread = mean ? (Math.max(...values) - Math.min(...values)) / mean : 0;
    return {power, percent:round(spread * 100)};
  }

  function report(p) {
    const list = boards(p);
    const rows = (p.boardLinks || []).map(link => ({link, ...linkReport(p, link)}));
    return {
      boards:list.length,
      power:totalPower(p),
      devices:list.reduce((sum, board) => sum + board.devices.length, 0),
      lines:list.reduce((sum, board) => sum + (board.lines || []).length, 0),
      links:rows,
      critical:rows.filter(row => row.level === 'critical').length,
      warnings:rows.filter(row => row.level === 'warning').length,
      noData:rows.filter(row => row.level === 'nodata').length,
      total:list.reduce((sum, board) => sum + downstreamPower(p, board.id), 0),
    };
  }

  return {boards, ownPower, downstreamPower, incoming, outgoing, roots, totalPower,
    linkCurrent, autoSection, linkReport, phaseBalance, report, breakerOf};
})();

if (typeof module !== 'undefined') module.exports = StudioMulti;
