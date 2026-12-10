'use strict';

// Согласование последовательных защитных аппаратов (селективность).
// Основа: время-токовые характеристики по ГОСТ IEC 60898-1-2020 (бытовые автоматы)
// и ГОСТ IEC 60947-2-2019 (промышленные). Селективность НЕ определяется только
// разницей номиналов: учитываются отсечка (магнитный расцепитель), ток КЗ в точке
// установки нижестоящего аппарата и время-токовые зоны.
// Таблицы селективности производителей в проект не встроены: без них вывод
// помечается как предварительный.
const StudioSelectivity = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const U = typeof module === 'undefined' ? StudioMulti : require('./multi.js');
  const S = typeof module === 'undefined' ? StudioShortCircuit : require('./shortcircuit.js');
  const round = (value, digits = 2) => Number(value.toFixed(digits));
  const sources = Object.freeze({
    curve:'ГОСТ IEC 60898-1-2020, таблица 7 (зоны B, C, D); ГОСТ IEC 60947-2-2019',
    rule:'IEC 60364-4-43:2008+AMD1:2014, п. 432 (селективность последовательных защит)',
    table:'Таблицы селективности производителя (каталог) — не встроены',
  });
  // Верхние границы мгновенного расцепления, кратности номинала.
  const magnetic = Object.freeze({B:5, C:10, D:20});
  const thermal = Object.freeze({B:5, C:10, D:20});
  const ratingOf = spec => {
    const match = /(?:^|\s)([BCD])(\d+)/.exec(spec?.rating || '');
    return match ? {curve:match[1], amps:Number(match[2])} : null;
  };

  function breakerOfDevice(device) {
    if (!device) return null;
    const spec = M.catalog.devices[device.part] || {};
    const rating = ratingOf(spec);
    return {device, spec, curve:rating?.curve || null, amps:rating?.amps || null,
      magnetic:magnetic[rating?.curve] || null, thermal:thermal[rating?.curve] || null};
  }

  // Время срабатывания в тепловой зоне (приближение ГОСТ IEC 60898-1, для графика).
  function thermalTime(breaker, amperes) {
    if (!breaker?.amps) return null;
    const ratio = amperes / breaker.amps;
    if (ratio <= 1.13) return null;
    return round(Math.min(3600, 60 / (ratio * ratio - 1)), 2);
  }

  // Сравнение пары «вышестоящий — нижестоящий» в точке КЗ нижестоящего щита.
  function compare(up, down, ikMax) {
    const checks = [];
    if (!up?.amps || !down?.amps) {
      return {ok:false, level:'nodata', complete:false, checks:[{name:'Селективность', pass:false, level:'nodata',
        detail:'Не определены номиналы или характеристики аппаратов.'}], sources};
    }
    const ik = Number(ikMax) > 0 ? Number(ikMax) : null;
    const upMag = up.magnetic ? up.magnetic * up.amps : null;
    const downMag = down.magnetic ? down.magnetic * down.amps : null;
    const ratio = up.amps / down.amps;

    if (!ik) {
      checks.push({name:'Ток КЗ в точке установки', pass:false, level:'nodata',
        detail:'Нет тока КЗ. Задайте параметры сети: без них селективность не проверяется.'});
    } else if (upMag && ik < upMag) {
      checks.push({name:'Каскадное включение по сверхтоку', pass:true, level:'ok',
        detail:'Ik = ' + round(ik, 1) + ' кА ниже отсечки вышестоящего (' + upMag + ' А): вышестоящий не сработает мгновенно.'});
    } else if (upMag && downMag && upMag >= ik && downMag <= ik) {
      checks.push({name:'Зона сверхтока', pass:true, level:'ok',
        detail:'Отсечка нижестоящего ' + downMag + ' А ≤ Ik = ' + round(ik, 1) * 1000 +
          ' А < отсечки вышестоящего ' + upMag + ' А: отключит нижестоящий.'});
    } else {
      checks.push({name:'Зона сверхтока', pass:false, level:'warning',
        detail:'Ik = ' + round(ik, 1) + ' кА. Отсечки: ' + (downMag ?? '—') + ' / ' + (upMag ?? '—') +
          ' А. Нужна проверка по время-токовым кривым и таблице производителя.'});
    }

    // Тепловая зона перегрузки: отношение номиналов учитывается вместе с кривыми.
    const sameCurve = up.curve && down.curve && up.curve === down.curve;
    if (ratio >= 1.6 && sameCurve) {
      checks.push({name:'Перегрузка', pass:true, level:'ok',
        detail:'In вышестоящего ' + up.amps + ' А, нижестоящего ' + down.amps + ' А (отношение ' +
          round(ratio, 2) + '), кривые ' + up.curve + '. Предварительно селективно.'});
    } else {
      checks.push({name:'Перегрузка', pass:false, level:'warning',
        detail:'Отношение номиналов ' + round(ratio, 2) + ', кривые ' + (up.curve || '—') + '/' +
          (down.curve || '—') + '. Разницы номиналов недостаточно: нужны время-токовые кривые.'});
    }
    // Отключающая способность нижестоящего аппарата.
    if (ik && down.spec?.icn) {
      checks.push({name:'Отключающая способность нижестоящего', pass:down.spec.icn >= ik,
        level:down.spec.icn >= ik ? 'ok' : 'critical',
        detail:'Icn = ' + down.spec.icn + ' кА, Ik = ' + round(ik, 1) + ' кА.'});
    } else if (ik) {
      checks.push({name:'Отключающая способность нижестоящего', pass:false, level:'nodata',
        detail:'Icn аппарата не внесена в каталог. Проверьте по паспорту.'});
    }
    const level = checks.some(item => item.level === 'critical') ? 'critical'
      : checks.some(item => item.level === 'nodata') ? 'nodata'
      : checks.some(item => item.level === 'warning') ? 'warning' : 'ok';
    // Каскадирование и полная селективность — разные характеристики.
    // Каскад означает, что вышестоящий аппарат помогает отключить сверхток;
    // это не подтверждает селективность. Полная селективность подтверждается
    // только таблицей производителя, а её в проекте нет.
    const cascade = checks.find(item => item.name === 'Каскадное включение по сверхтоку')?.level === 'ok';
    const tableVerified = false;
    const zones = checks.filter(item => item.level === 'ok').length;
    const status = level === 'nodata' ? 'nodata'
      : tableVerified && level === 'ok' ? 'full'
      : cascade ? 'cascade' : zones >= 2 ? 'partial' : 'unconfirmed';
    return {ok:level === 'ok', level, status, cascade, full:tableVerified && level === 'ok',
      tableVerified, complete:level !== 'nodata', ratio:round(ratio, 2),
      checks, sources, tableNote:sources.table};
  }

  const statusNames = Object.freeze({
    full:'Полная селективность (таблица производителя)',
    partial:'Частичная селективность до тока КЗ',
    cascade:'Каскадирование, не селективность',
    unconfirmed:'Не подтверждена',
    nodata:'Недостаточно исходных данных',
  });

  // Пары аппаратов по межщитовым линиям проекта.
  function project(p) {
    const fault = S.analyze(p);
    const rows = [];
    for (const link of p.boardLinks || []) {
      const fromBoard = M.boardOf(p, link.from.board);
      const toBoard = M.boardOf(p, link.to.board);
      if (!fromBoard || !toBoard) continue;
      const upDevice = (fromBoard.devices || []).find(item => item.id === link.from.device);
      const downTarget = M.inletTarget(toBoard);
      const up = breakerOfDevice(upDevice);
      const down = breakerOfDevice(downTarget);
      const node = fault.nodes.find(item => item.board.id === toBoard.id);
      const result = compare(up, down, node?.ik3max);
      rows.push({link, fromBoard, toBoard, up, down, ik:node?.ik3max || null, ...result});
    }
    return {rows, complete:rows.length > 0 && rows.every(row => row.complete),
      critical:rows.filter(row => row.level === 'critical').length,
      warnings:rows.filter(row => row.level === 'warning').length,
      noData:rows.filter(row => row.level === 'nodata').length,
      full:rows.filter(row => row.status === 'full').length,
      partial:rows.filter(row => row.status === 'partial').length,
      cascade:rows.filter(row => row.cascade === true).length,
      unconfirmed:rows.filter(row => row.status === 'unconfirmed').length, sources};
  }

  // График время-токовых характеристик: логарифмические оси, зоны B/C/D и пара аппаратов.
  function chartSvg(pairs, options = {}) {
    const width = options.width || 640, height = options.height || 360;
    const pad = {left:44, right:12, top:18, bottom:30};
    const xMin = Math.log10(1), xMax = Math.log10(20000), yMin = Math.log10(0.01), yMax = Math.log10(3600);
    const X = value => pad.left + (Math.log10(value) - xMin) / (xMax - xMin) * (width - pad.left - pad.right);
    const Y = value => height - pad.bottom - (Math.log10(value) - yMin) / (yMax - yMin) * (height - pad.top - pad.bottom);
    const parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" class="sel-chart">'];
    parts.push('<rect width="' + width + '" height="' + height + '" fill="#fff"/>');
    for (let decade = 1; decade <= 20000; decade *= 10) {
      parts.push('<line x1="' + X(decade) + '" y1="' + pad.top + '" x2="' + X(decade) + '" y2="' + (height - pad.bottom) + '" stroke="#dbe4e8"/>');
      parts.push('<text x="' + X(decade) + '" y="' + (height - pad.bottom + 14) + '" font-size="9" text-anchor="middle" fill="#4e6460">' + decade + '</text>');
    }
    for (const seconds of [0.01, 0.1, 1, 10, 100, 1000]) {
      parts.push('<line x1="' + pad.left + '" y1="' + Y(seconds) + '" x2="' + (width - pad.right) + '" y2="' + Y(seconds) + '" stroke="#dbe4e8"/>');
      parts.push('<text x="' + (pad.left - 6) + '" y="' + (Y(seconds) + 3) + '" font-size="9" text-anchor="end" fill="#4e6460">' + seconds + ' с</text>');
    }
    const colors = ['#0f6658', '#b25a18', '#7c4da0', '#a4262c'];
    (pairs || []).forEach((pair, index) => {
      const color = colors[index % colors.length];
      [pair.up, pair.down].forEach((breaker, order) => {
        if (!breaker?.amps || !breaker.curve) return;
        const dash = order ? '6 4' : '';
        const points = [];
        for (let ratio = 1.2; ratio <= 20; ratio *= 1.2) {
          const time = thermalTime(breaker, breaker.amps * ratio);
          if (time) points.push(X(breaker.amps * ratio) + ',' + Y(time));
        }
        if (points.length) parts.push('<polyline points="' + points.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="' + (order ? 1.6 : 2.2) + '" stroke-dasharray="' + dash + '"/>');
        const mag = breaker.magnetic ? breaker.magnetic * breaker.amps : null;
        if (mag) parts.push('<line x1="' + X(mag) + '" y1="' + pad.top + '" x2="' + X(mag) + '" y2="' + (height - pad.bottom) + '" stroke="' + color + '" stroke-width="1" stroke-dasharray="2 3"/>');
      });
    });
    parts.push('<text x="' + (width / 2) + '" y="' + (height - 6) + '" font-size="10" text-anchor="middle" fill="#4e6460">Ток, А (лог. шкала)</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  return {compare, project, chartSvg, thermalTime, breakerOfDevice, magnetic, sources, statusNames};
})();

if (typeof module !== 'undefined') module.exports = StudioSelectivity;
