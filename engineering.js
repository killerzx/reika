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

  // Подбор ближайшего стандартного номинала из ряда, не меньшего расчётного тока.
  const ratingSeries = Object.freeze([6,10,13,16,20,25,32,40,50,63,80,100,125,160,200,250]);
  function nearestRating(amperes) {
    range(amperes, 0.1, 10000, 'расчётный ток');
    return ratingSeries.find(value => value >= amperes) ?? ratingSeries.at(-1);
  }

  return {resistivity, current, voltageDrop, breaker, nearestRating, ratingSeries};
})();

if (typeof module !== 'undefined') module.exports = StudioCalc;
