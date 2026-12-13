'use strict';
// Проверка коммутации: подходит ли выбранный проводник к клемме конкретного
// аппарата по паспорту. Это отдельная проверка. Она не заменяет расчёт
// допустимого тока, падение напряжения, селективность и защиту.
// Нет паспортных данных — проверка невозможна, это предупреждение, а не «ок».
const StudioConnections = (() => {
  const LUGS = Object.freeze({none:'без наконечника', tulip:'ножевой', tube:'трубчатый',
    ring:'кольцевой', fork:'вилка'});
  const MATERIALS = Object.freeze({copper:'медь', aluminium:'алюминий'});
  const range = value => (Array.isArray(value) && value.length === 2 &&
    Number.isFinite(value[0]) && Number.isFinite(value[1])) ? value : null;
  const num = value => String(value ?? '').replace(',', '.');
  const fmt = value => String(value).replace('.', ',');

  // Проверка одной связи. data — результат catalog.engineeringOf(part).
  // wire — {section, material, lug, conductors}.
  function check(data, wire = {}) {
    if (!data) {
      return {status:'nodata', reasons:['Аппарат не найден в каталоге: проверить клемму нельзя.'],
        notes:[]};
    }
    const spec = {brand:data.provenance?.brand || '', sku:data.sku || ''};
    const ranges = data.terminalSections || null;
    const reasons = [], notes = [];
    if (!ranges) {
      return {status:'nodata',
        reasons:['Нет паспортных данных клеммы' + (spec.sku ? ' ' + spec.sku : '') +
          ': совместимость проводника не проверить.'],
        notes:[]};
    }
    const section = Number(num(wire.section));
    const material = wire.material === 'aluminium' ? 'aluminium' : 'copper';
    const lug = LUGS[wire.lug] ? wire.lug : 'none';
    const conductors = Number.isFinite(Number(wire.conductors)) && Number(wire.conductors) > 0
      ? Math.round(Number(wire.conductors)) : 1;
    let verified = false;

    // Материал: паспорт A9F74116 указывает медный проводник.
    if (data.terminalMaterial && data.terminalMaterial !== material) {
      reasons.push('Клемма рассчитана на ' + (MATERIALS[data.terminalMaterial] || data.terminalMaterial) +
        ', а выбран ' + (MATERIALS[material] || material) + '.');
    }
    // Число проводников в одной клемме.
    if (Number.isFinite(data.conductorsPerTerminal) && conductors > data.conductorsPerTerminal) {
      reasons.push('В клемме допустимо ' + data.conductorsPerTerminal + ' проводник(а), выбрано ' + conductors + '.');
    }
    // Сечение: наконечник проверяется по своему диапазону, без него — по гибкому
    // и жёсткому. Тип жилы в связи не задан, поэтому годится любой из двух.
    if (Number.isFinite(section) && section > 0) {
      if (lug !== 'none') {
        const ferrule = range(ranges.ferrule);
        if (!ferrule) {
          notes.push('Диапазон сечения с наконечником не подтверждён: проверено только без наконечника.');
        } else {
          verified = true;
          if (section < ferrule[0] || section > ferrule[1]) {
            reasons.push('Сечение ' + fmt(section) + ' мм² вне диапазона для наконечника ' +
              fmt(ferrule[0]) + '–' + fmt(ferrule[1]) + ' мм².');
          }
        }
      } else {
        const flexible = range(ranges.flexible), rigid = range(ranges.rigid);
        const fits = list => !!list && section >= list[0] && section <= list[1];
        if (!flexible && !rigid) {
          notes.push('Диапазон сечения клеммы не подтверждён.');
        } else {
          verified = true;
          if (!fits(flexible) && !fits(rigid)) {
            const parts = [];
            if (rigid) parts.push('жёсткий ' + fmt(rigid[0]) + '–' + fmt(rigid[1]) + ' мм²');
            if (flexible) parts.push('гибкий ' + fmt(flexible[0]) + '–' + fmt(flexible[1]) + ' мм²');
            reasons.push('Сечение ' + fmt(section) + ' мм² не подходит: ' + parts.join(', ') + '.');
          } else if (!fits(flexible) && fits(rigid)) {
            notes.push('Сечение допускается только для жёсткого проводника: подтвердите тип жилы.');
          }
        }
      }
    }
    if (!Number.isFinite(section) || section <= 0) {
      return {status:'nodata', reasons:['Сечение проводника не задано: совместимость не проверить.'],
        notes};
    }
    const status = reasons.length ? 'mismatch' : verified ? 'ok' : 'nodata';
    return {status, reasons, notes};
  }

  // Проверки всех соединений проекта. Возвращает строки для панели и экспорта.
  function checkProject(project, catalog) {
    if (!project || !catalog) return [];
    const byId = new Map((project.devices || []).map(device => [device.id, device]));
    const out = [];
    for (const link of project.links || []) {
      for (const end of [link.a, link.b]) {
        const device = byId.get(end.device);
        if (!device) continue;
        const data = catalog.engineeringOf(device.part);
        const result = check(data, {section:link.section, material:link.material,
          lug:link.lug, conductors:1});
        if (result.status === 'ok') continue;
        const spec = catalog.devices[device.part] || {};
        out.push({link:link.tag, tag:device.tag, sku:spec.sku || '', pin:end.pin,
          section:link.section ?? null, status:result.status,
          text:result.reasons.concat(result.notes).join(' ')});
      }
    }
    return out;
  }

  const textOf = item => item.status === 'mismatch' ? 'Несовместимо' : 'Проверка невозможна';

  return Object.freeze({check, checkProject, textOf, LUGS, MATERIALS});
})();

if (typeof module !== 'undefined') module.exports = StudioConnections;
