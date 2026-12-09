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

  // Допустимые токи для меди с изоляцией ПВХ, три нагруженные жилы.
  // Источник: IEC 60364-5-52:2009+AMD1:2024, таблица B.52.4.
  const ampacity = Object.freeze({
    '1.5':{A1:13.5,A2:13,B1:15.5,B2:15,C:17.5,D1:18,D2:19},
    '2.5':{A1:18,A2:17.5,B1:21,B2:20,C:24,D1:24,D2:24},
    '4':{A1:24,A2:23,B1:28,B2:27,C:32,D1:30,D2:33},
    '6':{A1:31,A2:29,B1:36,B2:34,C:41,D1:38,D2:41},
    '10':{A1:42,A2:39,B1:50,B2:46,C:57,D1:50,D2:54},
    '16':{A1:56,A2:52,B1:68,B2:62,C:76,D1:64,D2:70},
    '25':{A1:73,A2:68,B1:89,B2:80,C:96,D1:82,D2:92},
    '35':{A1:89,A2:83,B1:110,B2:99,C:119,D1:98,D2:110},
    '50':{A1:108,A2:99,B1:134,B2:118,C:144,D1:116,D2:130},
    '70':{A1:136,A2:125,B1:171,B2:149,C:184,D1:143,D2:162},
    '95':{A1:164,A2:150,B1:207,B2:179,C:223,D1:169,D2:193},
    '120':{A1:188,A2:172,B1:239,B2:206,C:259,D1:192,D2:220},
    '150':{A1:216,A2:196,B1:262,B2:225,C:299,D1:217,D2:246},
    '185':{A1:245,A2:223,B1:296,B2:255,C:341,D1:243,D2:278},
    '240':{A1:286,A2:261,B1:346,B2:297,C:403,D1:280,D2:320},
    '300':{A1:328,A2:298,B1:394,B2:339,C:464,D1:316,D2:359},
  });
  // Порядок рядов задаётся явно: ключи вида «4» и «10» в объекте идут раньше дробных.
  const sections = Object.freeze([1.5,2.5,4,6,10,16,25,35,50,70,95,120,150,185,240,300]);
  // Поправка на температуру воздуха для ПВХ, IEC 60364-5-52, таблица B.52.14.
  const ambientFactors = Object.freeze([[10,1.22],[15,1.17],[20,1.12],[25,1.06],[30,1],[35,.94],[40,.87],[45,.79],[50,.71]]);
  const methods = Object.freeze(['A1','A2','B1','B2','C','D1','D2']);

  function ambientFactor(temperature) {
    range(temperature, -5, 50, 'температура воздуха');
    const row = ambientFactors.filter(([limit]) => limit <= temperature).at(-1) || ambientFactors[0];
    return row[1];
  }

  // Предварительный подбор сечения по длительно допустимому току.
  // Групповой коэффициент и способ прокладки задаёт пользователь.
  function selectSection({ current: amperes, method = 'B1', ambient = 30, grouped = 1 }) {
    range(amperes, 0.1, 2000, 'ток');
    if (!methods.includes(method)) throw Error('Способ прокладки: A1, A2, B1, B2, C, D1 или D2.');
    range(grouped, 0.2, 1, 'групповой коэффициент');
    const factor = round(ambientFactor(ambient) * grouped, 3);
    for (const section of sections) {
      const base = ampacity[String(section)][method];
      const derated = round(base * factor, 1);
      if (derated >= amperes) {
        return { section, ampacity:base, factor, derated, ok:true,
          note:'Медь, изоляция ПВХ, три нагруженные жилы. Таблица B.52.4 и поправка B.52.14. Коэффициенты на группу приняты по вводу пользователя.' };
      }
    }
    return { section:null, ampacity:null, factor, derated:null, ok:false,
      note:'В таблице нет сечения, которое держит такой ток при заданных условиях.' };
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
    ampacity, sections, methods, ambientFactor, selectSection, lineCheck,
    breakerSeriesGost, breakerSource, protectionSource, selectBreaker};
})();

if (typeof module !== 'undefined') module.exports = StudioCalc;
