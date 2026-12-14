'use strict';
// Проверка коммутации: подходит ли выбранный проводник к клемме конкретного
// аппарата по паспорту. Это отдельная проверка. Она не заменяет расчёт
// допустимого тока, падение напряжения, селективность и защиту.
// Нет паспортных данных — проверка невозможна: это недостаточно данных,
// а не «ок». Отсутствие данных никогда не считается успешной проверкой.
//
// Статусы:
//   ok       — совместимость подтверждена паспортом артикула;
//   mismatch — несовместимость;
//   nodata   — недостаточно данных (в том числе тип жилы не указан);
//   na       — параметр неприменим к изделию.
const StudioConnections = (() => {
  const LUGS = Object.freeze({none:'без наконечника', tulip:'ножевой', tube:'трубчатый',
    ring:'кольцевой', fork:'вилка'});
  const MATERIALS = Object.freeze({copper:'медь', aluminium:'алюминий'});
  const CONDUCTORS = Object.freeze({rigid:'жёсткий', flexible:'гибкий'});
  const range = value => (Array.isArray(value) && value.length === 2 &&
    Number.isFinite(value[0]) && Number.isFinite(value[1])) ? value : null;
  const num = value => String(value ?? '').replace(',', '.');
  const fmt = value => String(value).replace('.', ',');
  const rangesText = ranges => {
    const parts = [];
    if (range(ranges.rigid)) parts.push('жёсткий ' + fmt(ranges.rigid[0]) + '–' + fmt(ranges.rigid[1]) + ' мм²');
    if (range(ranges.flexible)) parts.push('гибкий ' + fmt(ranges.flexible[0]) + '–' + fmt(ranges.flexible[1]) + ' мм²');
    return parts.join(', ');
  };

  // Проверка одной связи. data — результат catalog.engineeringOf(part).
  // wire — {section, material, lug, conductors, conductor:'rigid'|'flexible'}.
  function check(data, wire = {}) {
    if (!data) {
      return {status:'nodata', reasons:['Аппарат не найден в каталоге: проверить клемму нельзя.'],
        notes:[]};
    }
    if (data.terminalApplicable === false) {
      return {status:'na', reasons:[], notes:['Проверка клеммы для этого изделия неприменима.']};
    }
    const spec = {brand:data.provenance?.brand || '', sku:data.sku || ''};
    const ranges = data.terminalSections || null;
    if (!ranges || (!range(ranges.rigid) && !range(ranges.flexible) && !range(ranges.ferrule))) {
      return {status:'nodata',
        reasons:['Нет паспортных данных клеммы' + (spec.sku ? ' ' + spec.sku : '') +
          ': совместимость проводника не проверить.'],
        notes:[]};
    }
    const section = Number(num(wire.section));
    if (!Number.isFinite(section) || section <= 0) {
      return {status:'nodata', reasons:['Сечение проводника не задано: совместимость не проверить.'],
        notes:[]};
    }
    const material = wire.material === 'aluminium' ? 'aluminium' : 'copper';
    const lug = LUGS[wire.lug] ? wire.lug : 'none';
    const conductor = Object.hasOwn(CONDUCTORS, wire.conductor) ? wire.conductor : null;
    const conductors = Number.isFinite(Number(wire.conductors)) && Number(wire.conductors) > 0
      ? Math.round(Number(wire.conductors)) : 1;
    const fails = [], gaps = [], notes = [];
    let verified = false;

    // Материал: паспорт A9F74116 указывает медный проводник.
    if (data.terminalMaterial && data.terminalMaterial !== material) {
      fails.push('Клемма рассчитана на ' + (MATERIALS[data.terminalMaterial] || data.terminalMaterial) +
        ', а выбран ' + (MATERIALS[material] || material) + '.');
    }
    // Число проводников в одной клемме.
    if (Number.isFinite(data.conductorsPerTerminal) && conductors > data.conductorsPerTerminal) {
      fails.push('В клемме допустимо ' + data.conductorsPerTerminal + ' проводник(а), выбрано ' + conductors + '.');
    }
    // Сечение. С наконечником действует диапазон наконечника.
    if (lug !== 'none') {
      const ferrule = range(ranges.ferrule);
      if (!ferrule) {
        gaps.push('Диапазон сечения с наконечником (' + LUGS[lug] + ') не подтверждён: совместимость не проверить.');
        notes.push('Нет паспортного диапазона для наконечника: проверено только без наконечника.');
      } else {
        verified = true;
        if (section < ferrule[0] || section > ferrule[1]) {
          fails.push('Сечение ' + fmt(section) + ' мм² вне диапазона для наконечника ' +
            fmt(ferrule[0]) + '–' + fmt(ferrule[1]) + ' мм².');
        }
      }
    } else if (conductor) {
      const list = range(ranges[conductor]);
      if (!list) {
        gaps.push('Диапазон сечения для ' + CONDUCTORS[conductor] +
          ' проводника не подтверждён: совместимость не проверить.');
      } else {
        verified = true;
        if (section < list[0] || section > list[1]) {
          fails.push('Сечение ' + fmt(section) + ' мм² вне диапазона для ' + CONDUCTORS[conductor] +
            ' проводника ' + fmt(list[0]) + '–' + fmt(list[1]) + ' мм².');
        }
      }
    } else {
      // Тип жилы не указан. Жёсткий проводник автоматически не подставляется:
      // если сечение входит только в один диапазон, совместимость не подтверждена.
      const rigid = range(ranges.rigid), flexible = range(ranges.flexible);
      const fits = list => !!list && section >= list[0] && section <= list[1];
      const rigidOk = fits(rigid), flexibleOk = fits(flexible);
      if (!rigid && !flexible) {
        gaps.push('Диапазон сечения клеммы не подтверждён: совместимость не проверить.');
      } else if (rigidOk && flexibleOk) {
        verified = true;
      } else if (rigidOk || flexibleOk) {
        const only = rigidOk ? 'жёсткого' : 'гибкого';
        const list = rigidOk ? rigid : flexible;
        gaps.push('Тип проводника не указан. Совместимость с клеммой не подтверждена: сечение ' +
          fmt(section) + ' мм² входит только в диапазон ' + only + ' проводника ' +
          fmt(list[0]) + '–' + fmt(list[1]) + ' мм².');
      } else {
        fails.push('Сечение ' + fmt(section) + ' мм² не подходит: ' + rangesText(ranges) + '.');
      }
    }
    const status = fails.length ? 'mismatch' : gaps.length ? 'nodata' : verified ? 'ok' : 'nodata';
    return {status, reasons:fails.concat(gaps), notes};
  }

  // Проверка обоих концов каждого соединения проекта.
  // Возвращает все результаты: и подтверждённые, и проблемные.
  // status !== 'ok' и status !== 'na' блокируют готовность к монтажу.
  function checkProject(project, catalog) {
    if (!project || !catalog) return [];
    const byId = new Map((project.devices || []).map(device => [device.id, device]));
    const out = [];
    for (const link of project.links || []) {
      for (const [end, pos] of [['a', link.a], ['b', link.b]]) {
        const device = pos ? byId.get(pos.device) : null;
        if (!device) continue;
        const data = catalog.engineeringOf(device.part);
        const result = check(data, {section:link.section, material:link.material,
          lug:link.lug, conductors:link.cores || 1, conductor:link.conductor});
        const spec = catalog.devices[device.part] || {};
        out.push({link:link.tag, linkId:link.id, end, device:device.id, tag:device.tag,
          sku:spec.sku || '', pin:pos.pin, section:link.section ?? null,
          conductor:link.conductor || null, status:result.status,
          reasons:result.reasons, notes:result.notes,
          text:result.reasons.concat(result.notes).join(' ')});
      }
    }
    return out;
  }

  // Проблемы коммутации: всё, что не подтверждено и не неприменимо.
  const issuesOf = checks => (checks || []).filter(item =>
    item.status !== 'ok' && item.status !== 'na');

  const textOf = item => item.status === 'ok' ? 'Совместимость подтверждена'
    : item.status === 'mismatch' ? 'Несовместимо'
    : item.status === 'na' ? 'Неприменимо' : 'Недостаточно данных';

  return Object.freeze({check, checkProject, issuesOf, textOf, LUGS, MATERIALS, CONDUCTORS});
})();

if (typeof module !== 'undefined') module.exports = StudioConnections;
