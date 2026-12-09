'use strict';

// Предварительный тепловой расчёт щита.
// Методика: IEC TR 60890:2022 (температура внутри оболочки, упрощённая модель)
// в объёме, применимом к оценке: P = Σ потерь, ΔT = P / (k · A).
// Требования к оболочке: IEC 61439-1:2020, раздел 10.10 (пределы превышения температуры).
// Это ОЦЕНКА, а не подтверждённый расчёт: TR 60890 требует проверки по разделам 5–12,
// а IEC 61439-1 — испытания или расчёта изготовителя. Результат всегда помечается.
const StudioThermal = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const round = (value, digits = 1) => Number(value.toFixed(digits));
  const sources = Object.freeze({
    method:'IEC TR 60890:2022 (упрощённая оценка температуры внутри оболочки)',
    limits:'IEC 61439-1:2020, п. 10.10 (пределы превышения температуры)',
    note:'Оценка не заменяет испытание или расчёт изготовителя по IEC 61439-1.',
  });
  // Коэффициент теплоотдачи окрашенной стали, Вт/(м²·К), типичное значение TR 60890.
  const kSurface = Object.freeze({wall:5.5, free:5.5, floor:5.0});
  const moduleWidth = 17.5; // мм на один модуль DIN

  function dimensionsOf(board, options = {}) {
    const modules = (board.rows || []).reduce((sum, value) => sum + value, 0);
    const width = options.widthMm ?? Math.max(300, modules * moduleWidth + 120);
    const height = options.heightMm ?? 600;
    const depth = options.depthMm ?? 120;
    return {width, height, depth, assumed:options.widthMm === undefined || options.heightMm === undefined || options.depthMm === undefined};
  }

  function surfaceArea({width, height, depth}) {
    return 2 * (width * height + width * depth + height * depth) / 1e6; // м²
  }

  function cableLosses(board) {
    let watts = 0, known = 0, missing = 0;
    for (const line of board.lines || []) {
      const section = Number(line.cable?.section);
      const length = Number(line.length);
      if (!(section > 0) || !(length > 0) || !(line.power > 0)) { missing++; continue; }
      const amps = M.lineCurrent(line);
      const resistance = 0.0175 * 2 * length / section;
      watts += amps * amps * resistance;
      known++;
    }
    return {watts:round(watts, 2), known, missing};
  }

  function analyze(p, options = {}) {
    const ambient = Number(options.ambient ?? p.source?.ambient ?? 35);
    const maxInside = Number(options.maxInside ?? 70);
    const ventilation = options.ventilation === true;
    const installation = options.installation === 'free' ? 'free' : 'wall';
    const boards = [];
    for (const board of M.allBoards(p)) {
      const dims = dimensionsOf(board, options);
      const area = surfaceArea(dims);
      let deviceLoss = 0, missingDevices = 0;
      const items = [];
      for (const device of board.devices || []) {
        const spec = M.catalog.devices[device.part] || {};
        const loss = Number(spec.lossW);
        if (Number.isFinite(loss) && loss > 0) deviceLoss += loss;
        else missingDevices++;
        items.push({device, loss:Number.isFinite(loss) ? loss : null, slot:device.slot, row:device.row});
      }
      const cables = cableLosses(board);
      const total = round(deviceLoss + cables.watts, 1);
      const k = kSurface[installation] * (ventilation ? 1.2 : 1);
      const rise = total > 0 ? total / (k * Math.max(0.05, area)) : 0;
      const allowed = maxInside - ambient;
      const pass = rise <= allowed;
      // Карта нагрева: по ячейкам рейки, вклад аппаратов и кабелей.
      const rowsCount = (board.rows || [1]).length;
      const maxSlot = Math.max(1, ...(board.rows || [1]).map(value => value));
      const columns = Math.min(12, Math.max(4, Math.ceil(maxSlot / 4)));
      const weights = Array.from({length:rowsCount}, () => Array.from({length:columns}, () => 0));
      for (const item of items) {
        const row = Math.min(rowsCount - 1, Math.max(0, item.row || 0));
        const column = Math.min(columns - 1, Math.max(0, Math.floor((item.slot || 0) / (maxSlot / columns))));
        weights[row][column] += item.loss || 1;
      }
      const maxWeight = Math.max(1, ...weights.flat());
      // Карта нагрева: вклад ячейки пропорционален числу аппаратов (или их потерям).
      const grid = weights.map(row => row.map(weight =>
        round(ambient + rise * (0.05 + 0.95 * weight / maxWeight), 1)));
      const checks = [];
      checks.push({name:'Тепловыделение аппаратов', pass:missingDevices === 0, level:missingDevices ? 'nodata' : 'ok',
        detail:deviceLoss ? round(deviceLoss, 1) + ' Вт по паспортным потерям' : 'потери не внесены',
      });
      if (missingDevices) checks.at(-1).detail = 'Аппаратов без паспортных потерь: ' + missingDevices +
        ' из ' + (board.devices || []).length + '. Значение не подставляется.';
      checks.push({name:'Тепловыделение проводников', pass:cables.missing === 0, level:cables.missing ? 'warning' : 'ok',
        detail:cables.watts + ' Вт (I²·R внутренних линий); без данных: ' + cables.missing});
      checks.push({name:'Превышение температуры', pass, level:pass ? (dims.assumed ? 'warning' : 'ok') : 'critical',
        detail:'ΔT = ' + round(rise) + ' K при P = ' + total + ' Вт, A = ' + round(area, 2) + ' м², k = ' + k +
          ' Вт/(м²·K); допустимо ' + allowed + ' K (внутри ' + maxInside + ' °C, снаружи ' + ambient + ' °C). ' +
          (dims.assumed ? 'Размеры корпуса приняты по числу модулей — уточните.' : '')});
      boards.push({board, dims, area:round(area, 3), k, total, deviceLoss:round(deviceLoss, 1),
        cableLoss:cables.watts, missingDevices, missingCables:cables.missing, rise:round(rise),
        riseLimit:allowed, ambient, maxInside, ventilation, installation, pass, grid,
        confirmed:false, checks});
    }
    const complete = boards.every(item => item.checks.every(check => check.level !== 'nodata'));
    return {boards, ambient, maxInside, complete, confirmed:false, sources, formulas:[
      'A = 2·(W·H + W·D + H·D)',
      'P = ΣPапп + ΣPкаб',
      'Pкаб = I² · R, R = ρ · 2L / S',
      'ΔT = P / (k · A)',
      'ΔT ≤ Tвнутр.доп − Tокр',
    ]};
  }

  // Цвет ячейки карты нагрева: от холодного к горячему.
  function colour(temperature, ambient) {
    const delta = Math.max(0, temperature - ambient);
    if (delta < 5) return '#dcebe6';
    if (delta < 10) return '#c9e2d5';
    if (delta < 20) return '#f3e2b4';
    if (delta < 30) return '#f0c58c';
    return '#e19a8a';
  }

  return {analyze, dimensionsOf, surfaceArea, colour, sources, kSurface};
})();

if (typeof module !== 'undefined') module.exports = StudioThermal;
