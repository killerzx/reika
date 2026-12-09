'use strict';

// Проверяемые расчёты. Каждая формула воспроизводима из школьного курса
// электротехники и не подменяет нормативный расчёт в редакции IEC.
const StudioCalc = (() => {
  // Удельное сопротивление при 20 °C, Ом·мм²/м.
  const resistivity = Object.freeze({copper:0.0175, aluminium:0.028});
  const round = (value, digits = 2) => Number(value.toFixed(digits));
  const decimal = value => String(round(value, 2)).replace('.', ',');

  function range(value, min, max, name) {
    if (!Number.isFinite(value) || value < min || value > max) {
      throw Error('Проверьте значение: ' + name + ' (от ' + min + ' до ' + max + ').');
    }
    return value;
  }

  // Ток нагрузки: I = P / (U · cosφ) для одной фазы, I = P / (√3 · U · cosφ) для трёх.
  function current({power, voltage = 230, cosPhi = 1, phases = 1}) {
    range(power, 1, 500000, 'мощность');
    range(voltage, 50, 1000, 'напряжение');
    range(cosPhi, 0.5, 1, 'коэффициент мощности');
    if (phases !== 1 && phases !== 3) throw Error('Выберите одну или три фазы.');
    const amperes = phases === 3
      ? power / (Math.sqrt(3) * voltage * cosPhi)
      : power / (voltage * cosPhi);
    return {
      amperes: round(amperes),
      formula: phases === 3 ? 'I = P / (√3 · U · cosφ)' : 'I = P / (U · cosφ)',
      note: 'Расчётный ток по введённой мощности. Пользователь подтверждает исходные данные.',
    };
  }

  // Падение напряжения: ΔU = 2·I·L·ρ/S (одна фаза) или √3·I·L·ρ/S (три фазы).
  function voltageDrop({current: amperes, length, section, voltage = 230, phases = 1, conductor = 'copper'}) {
    range(amperes, 0, 10000, 'ток');
    range(length, 0.1, 2000, 'длина линии');
    range(section, 0.5, 500, 'сечение');
    range(voltage, 50, 1000, 'напряжение');
    if (phases !== 1 && phases !== 3) throw Error('Выберите одну или три фазы.');
    if (!Object.hasOwn(resistivity, conductor)) throw Error('Материал жилы: медь или алюминий.');
    const rho = resistivity[conductor];
    const volts = (phases === 3 ? Math.sqrt(3) : 2) * amperes * length * rho / section;
    return {
      volts: round(volts), percent: round(volts * 100 / voltage),
      resistance: round(rho * 2 * length / section, 4),
      formula: phases === 3 ? 'ΔU = √3 · I · L · ρ / S' : 'ΔU = 2 · I · L · ρ / S',
      note: 'Установившийся режим, активное сопротивление при 20 °C. Реактивное сопротивление, температура жилы и способ прокладки не учтены.',
    };
  }

  // Предварительная координация: Ib ≤ In ≤ Iz. Нормативные коэффициенты не применяются.
  function breaker({designCurrent, rating, cableAmpacity, dropPercent, dropLimit = 5}) {
    range(designCurrent, 0.1, 10000, 'расчётный ток');
    range(rating, 0.5, 10000, 'номинал аппарата');
    const checks = [];
    checks.push({
      name: 'Номинал не ниже расчётного тока',
      pass: rating >= designCurrent,
      detail: 'In = ' + decimal(rating) + ' А, Ib = ' + decimal(designCurrent) + ' А',
    });
    if (Number.isFinite(cableAmpacity) && cableAmpacity > 0) {
      checks.push({
        name: 'Номинал не выше допустимого тока кабеля',
        pass: rating <= cableAmpacity,
        detail: 'In = ' + decimal(rating) + ' А, Iz = ' + decimal(cableAmpacity) + ' А (введено пользователем)',
      });
    }
    if (Number.isFinite(dropPercent)) {
      checks.push({
        name: 'Падение напряжения в пределах заданного порога',
        pass: dropPercent <= dropLimit,
        detail: 'ΔU = ' + decimal(dropPercent) + ' %, порог ' + decimal(dropLimit) + ' %',
      });
    }
    return {
      ok: checks.every(check => check.pass),
      checks,
      policy: 'Ib ≤ In ≤ Iz. Проверка арифметическая: селективность, токи КЗ, пусковые режимы и коэффициенты прокладки не рассчитываются.',
    };
  }

  // Предпочтительный ряд номиналов автоматических выключателей бытового назначения.
  // Источник: ГОСТ IEC 60898-1-2020, ряд номинальных токов 6…125 А.
  const breakerSeriesGost = Object.freeze([6,8,10,13,16,20,25,32,40,50,63,80,100,125]);
  const breakerSource = 'ГОСТ IEC 60898-1-2020 (ряд номинальных токов), ПУЭ 7-е изд. п. 3.1.4 и 3.1.11';
  const protectionSource = 'ПУЭ 7-е изд. п. 3.1.11; ГОСТ Р 50571.4.43 (условие Ib ≤ In ≤ Iz, I2 ≤ 1,45·Iz)';

  // Подбор номинала с проверкой координации защиты и проводника.
  // I2 — ток гарантированного срабатывания: для бытовых автоматов 1,45·In
  // (ГОСТ IEC 60898-1-2020), для промышленных допускается 1,3·In по ГОСТ IEC 60947-2.
  function selectBreaker({ current: designCurrent, iz, curve = 'C', i2Factor = 1.45, series = breakerSeriesGost }) {
    range(designCurrent, 0.1, 10000, 'расчётный ток');
    range(i2Factor, 1.1, 2, 'коэффициент I2');
    if (!['B','C','D'].includes(curve)) throw Error('Характеристика расцепления: B, C или D.');
    if (iz !== undefined && (!Number.isFinite(iz) || iz <= 0)) throw Error('Допустимый ток проводника должен быть положительным.');
    const rating = series.find(value => value >= designCurrent);
    if (rating === undefined) {
      return { rating:null, ok:false, checks:[], source:protectionSource,
        note:'Расчётный ток больше верхнего номинала ряда. Нужен аппарат по ГОСТ IEC 60947-2.' };
    }
    const checks = [];
    checks.push({ name:'Номинал не ниже расчётного тока (Ib ≤ In)', pass:rating >= designCurrent,
      detail:'Ib = ' + decimal(designCurrent) + ' А, In = ' + decimal(rating) + ' А' });
    let i2 = round(rating * i2Factor);
    if (iz !== undefined) {
      checks.push({ name:'Номинал не выше допустимого тока проводника (In ≤ Iz)', pass:rating <= iz,
        detail:'In = ' + decimal(rating) + ' А, Iz = ' + decimal(iz) + ' А' });
      checks.push({ name:'Координация защиты от перегрузки (I2 ≤ 1,45·Iz)', pass:i2 <= round(1.45 * iz, 2),
        detail:'I2 = ' + decimal(i2) + ' А, 1,45·Iz = ' + decimal(1.45 * iz) + ' А' });
    } else {
      checks.push({ name:'Допустимый ток проводника не задан', pass:false,
        detail:'Без Iz проверка In ≤ Iz и I2 ≤ 1,45·Iz не выполнена — недостаточно данных.' });
    }
    return { rating, curve, i2, ok:checks.every(check => check.pass), checks,
      formula:'Ib ≤ In ≤ Iz; I2 ≤ 1,45·Iz', source:protectionSource };
  }

  // Подбор ближайшего стандартного номинала из ряда, не меньшего расчётного тока.
  const ratingSeries = Object.freeze([6,10,13,16,20,25,32,40,50,63,80,100,125,160,200,250]);
  function nearestRating(amperes) {
    range(amperes, 0.1, 10000, 'расчётный ток');
    return ratingSeries.find(value => value >= amperes) ?? ratingSeries.at(-1);
  }

  // Допустимые токи: IEC 60364-5-52:2009+AMD1:2024.
  // B.52.4 — ПВХ, три нагруженные жилы, медь и алюминий.
  // B.52.5 — XLPE/EPR, три нагруженные жилы, медь и алюминий.
  // Базовые условия: 30 °C в воздухе, 20 °C в земле; жила 70 °C (ПВХ) и 90 °C (XLPE).
  // «—» в стандарте означает, что значение для этого способа не нормировано.
  const methods = Object.freeze(['A1','A2','B1','B2','C','D1','D2']);
  const rows = {
    'copper:pvc': [
      [1.5,13.5,13,15.5,15,17.5,18,19],[2.5,18,17.5,21,20,24,24,24],[4,24,23,28,27,32,30,33],
      [6,31,29,36,34,41,38,41],[10,42,39,50,46,57,50,54],[16,56,52,68,62,76,64,70],
      [25,73,68,89,80,96,82,92],[35,89,83,110,99,119,98,110],[50,108,99,134,118,144,116,130],
      [70,136,125,171,149,184,143,162],[95,164,150,207,179,223,169,193],[120,188,172,239,206,259,192,220],
      [150,216,196,262,225,299,217,246],[185,245,223,296,255,341,243,278],[240,286,261,346,297,403,280,320],
      [300,328,298,394,339,464,316,359]],
    'aluminium:pvc': [
      [2.5,14,13.5,16.5,15.5,18.5,18.5,null],[4,18.5,17.5,22,21,25,24,null],[6,24,23,28,27,32,30,null],
      [10,32,31,39,36,44,39,null],[16,43,41,53,48,59,50,53],[25,57,53,70,62,73,64,69],
      [35,70,65,86,77,90,77,83],[50,84,78,104,92,110,91,99],[70,107,98,133,116,140,112,122],
      [95,129,118,161,139,170,132,148],[120,149,135,186,160,197,150,169],[150,170,155,204,176,227,169,189],
      [185,194,176,230,199,259,190,214],[240,227,207,269,232,305,218,250],[300,261,237,306,265,351,247,282]],
    'copper:xlpe': [
      [1.5,17,16.5,20,19.5,22,21,23],[2.5,23,22,28,26,30,28,30],[4,31,30,37,35,40,36,39],
      [6,40,38,48,44,52,44,49],[10,54,51,66,60,71,58,65],[16,73,68,88,80,96,75,84],
      [25,95,89,117,105,119,96,107],[35,117,109,144,128,147,115,129],[50,141,130,175,154,179,135,153],
      [70,179,164,222,194,229,167,188],[95,216,197,269,233,278,197,226],[120,249,227,312,268,322,223,257],
      [150,285,259,342,300,371,251,287],[185,324,295,384,340,424,281,324],[240,380,346,450,398,500,324,375],
      [300,435,396,514,455,576,365,419]],
    'aluminium:xlpe': [
      [2.5,19,18,22,21,24,22,null],[4,25,24,29,28,32,28,null],[6,32,31,38,35,41,35,null],
      [10,44,41,52,48,57,46,null],[16,58,55,71,64,76,59,64],[25,76,71,93,84,90,75,82],
      [35,94,87,116,103,112,90,98],[50,113,104,140,124,136,106,117],[70,142,131,179,156,174,130,144],
      [95,171,157,217,188,211,154,172],[120,197,180,251,216,245,174,197],[150,226,206,267,240,283,197,220],
      [185,256,233,300,272,323,220,250],[240,300,273,351,318,382,253,290],[300,344,313,402,364,440,286,326]],
  };
  const buildTable = list => Object.fromEntries(list.map(([section, ...values]) => [String(section),
    Object.fromEntries(methods.map((method, index) => [method, values[index] ?? null]))]));
  const ampacityTables = Object.freeze(Object.fromEntries(Object.entries(rows).map(([key, list]) => [key, buildTable(list)])));
  const ampacity = ampacityTables['copper:pvc'];
  const sections = Object.freeze([1.5,2.5,4,6,10,16,25,35,50,70,95,120,150,185,240,300]);
  const tableSources = Object.freeze({
    'copper:pvc':'IEC 60364-5-52, таблица B.52.4 (медь, ПВХ)',
    'aluminium:pvc':'IEC 60364-5-52, таблица B.52.4 (алюминий, ПВХ)',
    'copper:xlpe':'IEC 60364-5-52, таблица B.52.5 (медь, XLPE/EPR)',
    'aluminium:xlpe':'IEC 60364-5-52, таблица B.52.5 (алюминий, XLPE/EPR)',
  });
  // Поправка на температуру воздуха, IEC 60364-5-52, таблица B.52.14.
  const ambientFactors = Object.freeze({
    pvc:Object.freeze([[10,1.22],[15,1.17],[20,1.12],[25,1.06],[30,1],[35,.94],[40,.87],[45,.79],[50,.71],[55,.61],[60,.50]]),
    xlpe:Object.freeze([[10,1.15],[15,1.12],[20,1.08],[25,1.04],[30,1],[35,.96],[40,.91],[45,.87],[50,.82],[55,.76],[60,.71],[65,.65],[70,.58],[75,.50],[80,.41]]),
  });
  // Групповая прокладка в трубе или коробе, IEC 60364-5-52, таблица B.52.17.
  const groupingTable = Object.freeze([[1,1],[2,.8],[3,.7],[4,.65],[5,.6],[6,.57],[7,.54],[8,.52],[9,.5],[12,.45],[16,.41],[20,.38]]);

  function tableOf(material = 'copper', insulation = 'pvc') {
    return ampacityTables[material + ':' + insulation] || null;
  }

  function ampacityOf(material, insulation, section, method) {
    const table = tableOf(material, insulation);
    const value = table?.[String(section)]?.[method];
    return Number.isFinite(value) ? value : null;
  }

  function groupingFactor(circuits) {
    range(circuits, 1, 20, 'число цепей');
    const row = groupingTable.filter(([limit]) => limit <= circuits).at(-1) || groupingTable[0];
    return row[1];
  }

  function ambientFactor(temperature, insulation = 'pvc') {
    const set = ambientFactors[insulation] || ambientFactors.pvc;
    const limit = set.at(-1)[0];
    range(temperature, -5, Math.max(30, limit), 'температура воздуха');
    const row = set.filter(([value]) => value <= temperature).at(-1) || set[0];
    return row[1];
  }

  // Предварительный подбор сечения по длительно допустимому току.
  // Учитываются материал жилы, изоляция, способ прокладки, температура и группировка.
  // Если таблица не даёт значения для сочетания условий, возвращается nodata.
  function selectSection({ current: amperes, method = 'B1', ambient = 30, grouped = 1,
    material = 'copper', insulation = 'pvc' }) {
    range(amperes, 0.1, 2000, 'ток');
    if (!methods.includes(method)) throw Error('Способ прокладки: ' + methods.join(', ') + '.');
    range(grouped, 0.2, 1, 'групповой коэффициент');
    const table = tableOf(material, insulation);
    const source = tableSources[material + ':' + insulation];
    if (!table) {
      return { section:null, ampacity:null, factor:null, derated:null, ok:false, level:'nodata',
        material, insulation, method, source:null,
        note:'Нет нормативной таблицы для сочетания «' + material + ' / ' + insulation + '».' };
    }
    const factor = round(ambientFactor(ambient, insulation) * grouped, 3);
    for (const section of sections) {
      const base = ampacityOf(material, insulation, section, method);
      if (!Number.isFinite(base)) continue;
      const derated = round(base * factor, 1);
      if (derated >= amperes) {
        return { section, ampacity:base, factor, derated, ok:true, level:'ok',
          material, insulation, method, source,
          note:'Жила ' + (material === 'copper' ? 'медь' : 'алюминий') + ', изоляция ' +
            (insulation === 'pvc' ? 'ПВХ' : 'XLPE') + '. ' + source + ' и поправки B.52.14.' };
      }
    }
    return { section:null, ampacity:null, factor, derated:null, ok:false, level:'nodata',
      material, insulation, method, source,
      note:'В таблице нет сечения, которое держит ' + decimal(amperes) + ' А при заданных условиях.' };
  }

  // Внутренняя коммутация щита: температура воздуха внутри корпуса выше наружной.
  // Расчёт по B.52.4/B.52.5 с поправкой B.52.14; полный тепловой расчёт по
  // IEC 61439-1 и IEC 60890 не заменяется.
  function internalWiring({ current: amperes, method = 'B2', ambientInside = 45,
    material = 'copper', insulation = 'pvc', circuits = 1 }) {
    const grouping = groupingFactor(circuits);
    const pick = selectSection({current:amperes, method, ambient:ambientInside,
      grouped:grouping, material, insulation});
    return {...pick, ambientInside, grouping, circuits,
      framework:'IEC 61439-1 (распределение температуры внутри оболочки), IEC 60890 (тепловой расчёт)',
      note:(pick.note || '') + ' Температура внутри корпуса принята ' + ambientInside +
        ' °C. Тепловой расчёт по IEC 60890 не выполнен: проверьте по паспорту корпуса.'};
  }

  // Проверка одной отходящей линии проекта.
  function lineCheck({ power, voltage, phases = 1, length, section, rating }) {
    const amperes = current({ power, voltage, phases }).amperes;
    const drop = voltageDrop({ current:amperes, length, section, voltage, phases });
    const checks = [], pick = selectSection({ current:amperes });
    if (rating !== undefined) {
      const protection = breaker({ designCurrent:amperes, rating, dropPercent:drop.percent });
      checks.push(...protection.checks);
    }
    if (pick.section !== null) checks.push({ name:'Сечение по таблице допустимых токов',
      pass: pick.section <= section, detail: 'Нужно ' + pick.section + ' мм², в проекте ' + section + ' мм² (B1, 30 °C)' });
    return { amperes, drop, checks, ok: checks.every(check => check.pass) };
  }

  return {resistivity, current, voltageDrop, breaker, nearestRating, ratingSeries,
    ampacity, ampacityTables, ampacityOf, tableOf, tableSources, sections, methods,
    ambientFactors, ambientFactor, groupingTable, groupingFactor, selectSection,
    internalWiring, lineCheck, breakerSeriesGost, breakerSource, protectionSource, selectBreaker};
})();

if (typeof module !== 'undefined') module.exports = StudioCalc;
