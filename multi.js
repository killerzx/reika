'use strict';

// Проект из нескольких щитов: нагрузки, межщитовые кабели и согласование защит.
// Расчёты повторяют одиночный щит: I = P/(U·cosφ), ΔU = 2·I·L·ρ/S (√3 для трёх фаз),
// Ib ≤ In ≤ Iz и I2 ≤ 1,45·Iz. Сечения — IEC 60364-5-52, таблица B.52.4 (медь, ПВХ).
// Условия прокладки задаёт пользователь: способ, температура, группировка, материал и изоляция.
const StudioMulti = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const C = typeof module === 'undefined' ? StudioCalc : require('./engineering.js');
  const round = (value, digits = 2) => Number(value.toFixed(digits));

  // Умолчания для старых файлов: медный кабель, ПВХ, способ B1, 30 °C, группа 0,9.
  const defaultConditions = Object.freeze({method:'B1', ambient:30, grouped:0.9, insulation:'pvc',
    inside:45, circuits:1});
  const tableSource = 'IEC 60364-5-52:2009+AMD1:2024, таблицы B.52.4 и B.52.5';
  const ambientSource = 'IEC 60364-5-52, таблица B.52.14';
  const groupingSource = 'IEC 60364-5-52, таблица B.52.17';
  const enclosureSource = 'IEC 61439-1; IEC 60890';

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

  function conditionsOf(link) {
    return {...defaultConditions, ...(link.conditions || {})};
  }

  // Автоматический подбор сечения по условиям линии: медь/алюминий и ПВХ/XLPE.
  // Если нормативной таблицы нет, результат null, а проект помечается как неполный.
  function autoSection(p, link) {
    const conditions = conditionsOf(link);
    const material = link.cable.material || 'copper';
    const {amps} = linkCurrent(p, link);
    if (!(amps > 0)) return null;
    // Сечение должно держать не только нагрузку, но и номинал защиты принимающего щита.
    const target = M.boardOf(p, link.to.board);
    const protection = target ? breakerOf(target) : null;
    const required = Math.max(amps, protection?.rating || 0);
    try {
      const pick = C.selectSection({current:required, method:conditions.method,
        ambient:conditions.ambient, grouped:conditions.grouped,
        material, insulation:conditions.insulation});
      return pick.ok ? pick : null;
    } catch {
      return null;
    }
  }

  // Внутренняя коммутация щита: температура внутри корпуса, группировка жил и клеммы.
  function boardWiring(board, options = {}) {
    const inside = options.inside ?? 45;
    const checks = [];
    const rows = [];
    for (const line of board.lines || []) {
      const section = Number(line.cable?.section) || null;
      if (!section) continue;
      const amps = M.lineCurrent(line);
      const report = C.internalWiring({current:amps, method:'B2', ambientInside:inside,
        material:'copper', insulation:'pvc', circuits:options.circuits || 1});
      rows.push({line, amps, section, required:report.section, derated:report.derated});
      if (!report.ok) {
        checks.push({name:'Внутренняя коммутация · ' + line.name, pass:false, level:'nodata',
          detail:'Нет нормативных данных для ' + amps + ' А при температуре внутри корпуса ' + inside + ' °C.'});
        continue;
      }
      const enough = amps <= report.derated;
      checks.push({name:'Внутренняя коммутация · ' + line.name, pass:enough && section >= report.section,
        detail:'I = ' + amps + ' А, нужно ' + report.section + ' мм², принято ' + section +
          ' мм²; Iz = ' + report.derated + ' А (B.52.4, B2, ' + inside + ' °C, ' + enclosureSource + ')',
        level:!enough ? 'critical' : section < report.section ? 'warning' : 'ok'});
      const device = (board.devices || []).find(item => item.id === line.device);
      const spec = device ? M.catalog.devices[device.part] : null;
      if (spec && Number.isFinite(Number(spec.maxSection))) {
        const pass = section <= Number(spec.maxSection);
        checks.push({name:'Клеммы ' + (device.tag || line.name), pass, level:pass ? 'ok' : 'critical',
          detail:'Сечение ' + section + ' мм², клемма до ' + spec.maxSection + ' мм² (' +
            (spec.source || 'паспорт изделия') + ')'});
      } else {
        checks.push({name:'Клеммы ' + (device.tag || line.name), pass:true, level:'warning',
          detail:'Сечение ' + section + ' мм². Паспортное сечение клемм не внесено: ' +
            'проверьте по документу производителя.'});
      }
    }
    return {rows, checks, inside, complete:checks.every(check => check.level !== 'nodata')};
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
    const conditions = conditionsOf(link);
    const load = linkCurrent(p, link);
    const auto = autoSection(p, link);
    const manual = link.calcMode === 'manual';
    const section = manual ? link.cable.section : (auto?.section ?? link.cable.section);
    const material = link.cable.material || 'copper';
    const table = C.tableOf(material, conditions.insulation);
    const tableAvailable = !!table;
    const base = tableAvailable ? C.ampacityOf(material, conditions.insulation, section, conditions.method) : null;
    const ambientFactor = tableAvailable ? C.ambientFactor(conditions.ambient, conditions.insulation) : null;
    const factor = tableAvailable ? round(ambientFactor * conditions.grouped, 3) : null;
    const derated = Number.isFinite(base) ? round(base * factor, 1) : null;
    const drop = C.voltageDrop({current:Math.max(0.1, load.amps), length:link.cable.length,
      section, voltage:load.voltage, phases:link.phases, conductor:material});
    const targetBoard = M.boardOf(p, link.to.board);
    const sourceBoard = M.boardOf(p, link.from.board);
    const protection = targetBoard ? breakerOf(targetBoard) : null;
    const checks = [];
    const add = (name, pass, detail, level) => checks.push({name, pass, detail, level:level || (pass ? 'ok' : 'critical')});
    add('Условия прокладки', true,
      conditions.method + ', ' + conditions.ambient + ' °C, группировка ' +
      String(conditions.grouped).replace('.', ',') + ', ' +
      (conditions.insulation === 'pvc' ? 'изоляция ПВХ' : 'изоляция XLPE') + ', ' +
      (material === 'copper' ? 'медь' : 'алюминий'), 'info');
    add('Расчётный ток нижестоящих щитов', true,
      'S = ' + Math.round(load.power) + ' Вт, Ib = ' + load.amps + ' А', 'info');
    if (tableAvailable) {
      const source = C.tableSources[material + ':' + conditions.insulation];
      add('Таблица допустимых токов', Number.isFinite(base) && base > 0,
        source + ', ' + conditions.method + ': ' +
        (Number.isFinite(base) ? base + ' А для ' + section + ' мм²'
          : 'стандарт не нормирует ' + section + ' мм² для способа ' + conditions.method),
        Number.isFinite(base) && base > 0 ? 'info' : 'nodata');
      add('Поправочные коэффициенты', true,
        'температура ' + conditions.ambient + ' °C → ' + ambientFactor + ' (' + ambientSource +
        '), группировка → ' + String(conditions.grouped).replace('.', ',') +
        (conditions.circuits ? ' (B.52.17: ' + C.groupingFactor(conditions.circuits) + ' для ' + conditions.circuits + ' цепей)' : '') +
        ', итог ' + factor, 'info');
      add('Температура внутри щита', true,
        'принято ' + (conditions.inside ?? 45) + ' °C для внутренней коммутации (' + enclosureSource +
        '); тепловой расчёт корпуса не выполнен', 'info');
    } else {
      add('Допустимый ток кабеля', false,
        'Нет нормативной таблицы для ' + (material === 'aluminium' ? 'алюминиевой' : 'медной') +
        ' жилы с изоляцией ' + (conditions.insulation === 'pvc' ? 'ПВХ' : 'XLPE') +
        ' в применённом наборе. Сечение не проверено.', 'nodata');
    }
    add('Сечение по допустимому току', !auto || section >= auto.section,
      'Нужно ' + (auto?.section ?? '—') + ' мм², принято ' + section + ' мм² при заданных условиях',
      auto && section < auto.section ? 'critical' : auto ? 'ok' : (tableAvailable ? 'info' : 'nodata'));
    if (Number.isFinite(derated)) {
      add('Нагрев кабеля', load.amps <= derated,
        'Ib = ' + load.amps + ' А, Iz = ' + derated + ' А после поправок');
    }
    add('Падение напряжения', drop.percent <= 5,
      'ΔU = ' + drop.percent + ' % при длине ' + link.cable.length + ' м (порог 5 %)',
      drop.percent <= 5 ? 'ok' : 'warning');
    if (protection && protection.rating) {
      const pick = C.selectBreaker({current:load.amps, iz:derated || undefined, curve:'C'});
      add('Номинал аппарата принимающего щита', protection.rating >= load.amps,
        'In = ' + protection.rating + ' А (' + protection.device.tag + '), Ib = ' + load.amps + ' А');
      add('Согласование защит', protection.rating >= load.amps && (!derated || protection.rating <= derated),
        'Отходящий аппарат ' + (sourceBoard?.title || link.from.board) + ' → ' + protection.device.tag +
        '; ' + (pick.rating ? 'рекомендуемый номинал ' + pick.rating + ' А' : 'нет подходящего номинала'),
        protection.rating >= load.amps && (!derated || protection.rating <= derated) ? 'ok' : 'warning');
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
    return {load, auto, section, derated, base, factor, ambientFactor, conditions, material,
      tableAvailable, drop, protection, checks, level, manual,
      dataComplete: !checks.some(item => item.level === 'nodata')};
  }

  function phaseBalance(board) {
    const power = {L1:0, L2:0, L3:0};
    for (const line of board.lines || []) {
      const phase = line.phase || 'L1';
      power[phase] = (power[phase] || 0) + line.power;
    }
    const values = Object.values(power);
    const mean = values.reduce((a,b)=>a+b,0) / (values.length || 1);
    const spread = mean ? (Math.max(...values) - Math.min(...values)) / mean : 0;
    return {power, percent:round(spread * 100)};
  }

  // Путь питания от корневого щита до выбранного: цепочка межщитовых линий.
  function chain(p, boardId, seen = new Set()) {
    if (seen.has(boardId)) return {boards:[boardId], links:[], complete:false};
    seen.add(boardId);
    const board = M.boardOf(p, boardId);
    if (!board) return {boards:[], links:[], complete:false};
    const feeds = incoming(p, boardId);
    if (!feeds.length) return {boards:[boardId], links:[], complete:true};
    const feed = feeds.find(link => (link.role || 'main') === 'main') || feeds[0];
    const up = chain(p, feed.from.board, new Set(seen));
    return {boards:[...up.boards, boardId], links:[...up.links, feed],
      complete:up.complete && !!M.boardOf(p, feed.from.board)};
  }

  // Суммарное падение напряжения от главного ввода до конечного потребителя:
  // все промежуточные межщитовые линии плюс худшая отходящая линия конечного щита.
  function consumerDrop(p, boardId) {
    const path = chain(p, boardId);
    const rows = path.links.map(link => {
      const report = linkReport(p, link);
      return {link, percent:report.drop.percent, complete:report.dataComplete, level:report.level};
    });
    const board = M.boardOf(p, boardId);
    const lines = (board?.lines || []).map(line => {
      const amperes = line.phases === 3 ? line.power / (Math.sqrt(3) * line.voltage) : line.power / line.voltage;
      const drop = C.voltageDrop({current:amperes, length:line.length, section:line.cable.section,
        voltage:line.voltage, phases:line.phases, conductor:'copper'});
      return {line, percent:drop.percent};
    }).sort((a,b) => b.percent - a.percent);
    const worst = lines[0];
    const total = round(rows.reduce((sum, row) => sum + row.percent, 0) + (worst?.percent || 0), 2);
    return {boards:path.boards, links:path.links, rows, line:worst?.line || null,
      linePercent:worst?.percent || 0, percent:total, complete:path.complete &&
      rows.every(row => row.complete), limit:5, pass:total <= 5};
  }

  // Иерархическое дерево щитов от корней.
  function tree(p) {
    const build = (board, seen) => ({
      id:board.id, designation:board.designation, title:board.title,
      power:round(downstreamPower(p, board.id)),
      children:seen.has(board.id) ? [] : outgoing(p, board.id)
        .map(link => M.boardOf(p, link.to.board))
        .filter(Boolean).map(child => build(child, new Set([...seen, board.id]))),
    });
    return roots(p).map(board => build(board, new Set()));
  }

  function cycles(p) {
    return M.boardCycles(p.boardLinks || []);
  }

  function sources(p) {
    return roots(p).map(board => ({board, inlets:board.inlets || [], power:downstreamPower(p, board.id),
      linkCount:outgoing(p, board.id).length}));
  }

  function report(p) {
    const list = boards(p);
    const rows = (p.boardLinks || []).map(link => ({link, ...linkReport(p, link)}));
    const drops = list.map(board => ({board, drop:consumerDrop(p, board.id)}));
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
      drops,
      tagConflicts:M.tagConflicts(p),
      cycles:cycles(p),
      complete:rows.every(row => row.dataComplete) && drops.every(row => row.drop.complete) &&
        M.tagConflicts(p).length === 0,
    };
  }

  return {boards, ownPower, downstreamPower, incoming, outgoing, roots, totalPower,
    linkCurrent, autoSection, conditionsOf, linkReport, phaseBalance, report, breakerOf,
    boardWiring, chain, consumerDrop, tree, cycles, sources, defaultConditions,
    tableSource, ambientSource, groupingSource, enclosureSource};
})();

if (typeof module !== 'undefined') module.exports = StudioMulti;
