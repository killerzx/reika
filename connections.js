'use strict';
// Проверка коммутации: подходит ли выбранный проводник к клемме конкретного
// аппарата по паспорту. Это отдельная проверка. Она не заменяет расчёт
// допустимого тока, падение напряжения, селективность и защиту.
// Нет паспортных данных — проверка невозможна: это недостаточно данных,
// а не «ок». Отсутствие данных никогда не считается успешной проверкой.
//
// Формы проводника различаются, потому что у клеммы разные пределы:
//   rigid        — жёсткий проводник без наконечника;
//   flexible     — гибкий проводник без наконечника;
//   ferrule      — гибкий проводник с наконечником НШВИ;
//   dualFerrule  — два проводника в одном двойном наконечнике;
//   multiple     — два и более проводника без наконечника;
//   unknown      — тип проводника не указан.
//
// Статусы:
//   ok       — совместимость подтверждена паспортом артикула;
//   mismatch — несовместимость;
//   nodata   — недостаточно данных (в том числе тип жилы не указан);
//   na       — параметр неприменим к изделию.
const StudioConnections = (() => {
  const LUGS = Object.freeze({none:'без наконечника', tulip:'ножевой', tube:'НШВИ',
    dual:'двойной, два проводника', ring:'кольцевой', fork:'вилка'});
  const MATERIALS = Object.freeze({copper:'медь', aluminium:'алюминий'});
  const CONDUCTORS = Object.freeze({rigid:'жёсткий', flexible:'гибкий'});
  const FORMS = Object.freeze({rigid:'жёсткий проводник', flexible:'гибкий проводник без наконечника',
    ferrule:'гибкий проводник с наконечником НШВИ',
    dualFerrule:'два проводника с двойным наконечником',
    multiple:'несколько проводников без наконечника', unknown:'тип проводника не указан'});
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

  // Форма проводника по отдельным параметрам: тип жилы, наконечник, число жил.
  function formOf(conductor, lug, count) {
    if (count >= 2 && lug === 'dual') return 'dualFerrule';
    if (lug !== 'none') return 'ferrule';
    if (count >= 2) return 'multiple';
    if (conductor) return conductor;
    return 'unknown';
  }

  const describe = wire => {
    const parts = [];
    const section = Number(num(wire.section));
    if (Number.isFinite(section) && section > 0) parts.push('сечение ' + fmt(section) + ' мм²');
    const count = Number(wire.conductors ?? wire.cores);
    if (Number.isFinite(count) && count > 1) parts.push('проводников ' + Math.round(count));
    if (LUGS[wire.lug] && wire.lug !== 'none') parts.push('наконечник: ' + LUGS[wire.lug]);
    if (CONDUCTORS[wire.conductor]) parts.push(CONDUCTORS[wire.conductor] + ' проводник');
    if (wire.material === 'aluminium') parts.push('алюминий');
    return parts.join(', ');
  };

  // Проверка одной связи. data — результат catalog.engineeringOf(part).
  // wire — {section, material, lug, conductors, conductor:'rigid'|'flexible'}.
  function check(data, wire = {}) {
    if (!data) {
      return {status:'nodata', form:'unknown', reasons:['Аппарат не найден в каталоге: проверить клемму нельзя.'],
        notes:[]};
    }
    if (data.terminalApplicable === false) {
      return {status:'na', form:'unknown', reasons:[],
        notes:['Проверка клеммы для этого изделия неприменима.']};
    }
    const spec = {brand:data.provenance?.brand || '', sku:data.sku || ''};
    const ranges = data.terminalSections || null;
    if (!ranges || (!range(ranges.rigid) && !range(ranges.flexible) && !range(ranges.ferrule) &&
        !range(ranges.ferruleDouble) && !range(ranges.twin?.rigid) && !range(ranges.twin?.flexible))) {
      return {status:'nodata', form:'unknown',
        reasons:['Нет паспортных данных клеммы' + (spec.sku ? ' ' + spec.sku : '') +
          ': совместимость проводника не проверить.'],
        notes:[]};
    }
    const section = Number(num(wire.section));
    if (!Number.isFinite(section) || section <= 0) {
      return {status:'nodata', form:'unknown',
        reasons:['Сечение проводника не задано: совместимость не проверить.'], notes:[]};
    }
    const material = wire.material === 'aluminium' ? 'aluminium' : 'copper';
    const lug = LUGS[wire.lug] ? wire.lug : 'none';
    const conductor = Object.hasOwn(CONDUCTORS, wire.conductor) ? wire.conductor : null;
    const rawCount = Number(wire.conductors ?? wire.cores);
    const conductors = Number.isFinite(rawCount) && rawCount > 0 ? Math.round(rawCount) : 1;
    const form = formOf(conductor, lug, conductors);
    const fails = [], gaps = [], notes = [];
    let verified = false;

    const fits = list => !!list && section >= list[0] && section <= list[1];
    const use = (list, label) => {
      if (!range(list)) {
        gaps.push('Диапазон сечения (' + label + ') не подтверждён: совместимость не проверить.');
        return;
      }
      verified = true;
      if (!fits(list)) {
        fails.push('Сечение ' + fmt(section) + ' мм² вне диапазона (' + label + ') ' +
          fmt(list[0]) + '–' + fmt(list[1]) + ' мм².');
      }
    };

    // Материал: паспорт указывает медь, если поле заполнено.
    if (data.terminalMaterial && data.terminalMaterial !== material) {
      fails.push('Клемма рассчитана на ' + (MATERIALS[data.terminalMaterial] || data.terminalMaterial) +
        ', а выбран ' + (MATERIALS[material] || material) + '.');
    }
    // Число проводников в одной клемме: отдельный параметр паспорта.
    if (conductors > 1) {
      const perTerminal = data.conductorsPerTerminal;
      if (perTerminal === null || perTerminal === undefined ||
          !Number.isFinite(Number(perTerminal))) {
        gaps.push('Число проводников в клемме (' + conductors + ') не подтверждено паспортом: ' +
          'совместимость не проверить.');
      } else if (conductors > Number(perTerminal)) {
        fails.push('В клемме допустимо ' + perTerminal + ' проводник(а), выбрано ' +
          conductors + '.');
      }
    }

    if (form === 'rigid') {
      use(ranges.rigid, 'жёсткий проводник');
    } else if (form === 'flexible') {
      use(ranges.flexible, 'гибкий проводник');
    } else if (form === 'ferrule') {
      if (conductor === 'rigid') {
        fails.push('Наконечник ' + LUGS[lug] + ' ставится на гибкий проводник, выбран жёсткий.');
      } else if (!conductor) {
        gaps.push('Тип проводника не указан: наконечник ставится на гибкий проводник, ' +
          'совместимость не подтверждена.');
      }
      use(ranges.ferrule, 'с наконечником ' + LUGS[lug]);
      if (!range(ranges.ferrule)) notes.push('Нет паспортного диапазона для наконечника: ' +
        'проверено только без наконечника.');
    } else if (form === 'dualFerrule') {
      if (conductor === 'rigid') {
        fails.push('Двойной наконечник ставится на гибкие проводники, выбран жёсткий.');
      } else if (!conductor) {
        gaps.push('Тип проводника не указан: двойной наконечник ставится на гибкие проводники, ' +
          'совместимость не подтверждена.');
      }
      use(ranges.ferruleDouble, 'два проводника с двойным наконечником');
    } else if (form === 'multiple') {
      if (conductor) {
        use(ranges.twin?.[conductor], 'два проводника без наконечника, ' + CONDUCTORS[conductor]);
      } else {
        const rigid = range(ranges.twin?.rigid), flexible = range(ranges.twin?.flexible);
        const rigidOk = fits(rigid), flexibleOk = fits(flexible);
        if (!rigid && !flexible) {
          gaps.push('Диапазон для двух проводников в клемме не подтверждён: совместимость не проверить.');
        } else if (rigidOk && flexibleOk) {
          verified = true;
        } else if (rigidOk || flexibleOk) {
          const list = rigidOk ? rigid : flexible;
          gaps.push('Тип проводника не указан. Совместимость двух проводников не подтверждена: ' +
            'сечение ' + fmt(section) + ' мм² входит только в диапазон ' +
            (rigidOk ? 'жёсткого' : 'гибкого') + ' проводника ' + fmt(list[0]) + '–' + fmt(list[1]) + ' мм².');
        } else {
          fails.push('Два проводника по ' + fmt(section) + ' мм² не подходят: ' +
            [range(rigid) ? 'жёсткий ' + fmt(rigid[0]) + '–' + fmt(rigid[1]) : '',
              range(flexible) ? 'гибкий ' + fmt(flexible[0]) + '–' + fmt(flexible[1]) : '']
              .filter(Boolean).join(', ') + ' мм².');
        }
      }
    } else {
      // Тип жилы не указан. Жёсткий проводник автоматически не подставляется:
      // если сечение входит только в один диапазон, совместимость не подтверждена.
      const rigid = range(ranges.rigid), flexible = range(ranges.flexible);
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
    return {status, form, reasons:fails.concat(gaps), notes};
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
        const wire = {section:link.section, material:link.material, lug:link.lug,
          conductors:link.cores || 1, conductor:link.conductor};
        const result = check(data, wire);
        const spec = catalog.devices[device.part] || {};
        out.push({link:link.tag, linkId:link.id, end, device:device.id, tag:device.tag,
          part:device.part, board:project.designation || '', purpose:'',
          sku:spec.sku || '', pin:pos.pin, section:link.section ?? null,
          conductor:link.conductor || null, lug:link.lug || null,
          conductors:link.cores || 1, form:result.form, formLabel:FORMS[result.form] || '',
          wire:describe(wire), range:rangesText(data?.terminalSections || {}),
          source:data?.provenance?.source || '', status:result.status,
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

  // Допустимые диапазоны паспорта одним текстом: причина отказа называет числа.
  function rangesTextOf(data) {
    const ranges = data?.terminalSections || {};
    const parts = [];
    if (range(ranges.rigid)) parts.push('жёсткий ' + fmt(ranges.rigid[0]) + '–' + fmt(ranges.rigid[1]) + ' мм²');
    if (range(ranges.flexible)) parts.push('гибкий ' + fmt(ranges.flexible[0]) + '–' + fmt(ranges.flexible[1]) + ' мм²');
    if (range(ranges.ferrule)) parts.push('с наконечником ' + fmt(ranges.ferrule[0]) + '–' + fmt(ranges.ferrule[1]) + ' мм²');
    if (range(ranges.ferruleDouble)) parts.push('два с двойным НШВИ ' + fmt(ranges.ferruleDouble[0]) + '–' + fmt(ranges.ferruleDouble[1]) + ' мм²');
    if (range(ranges.twin?.rigid)) parts.push('два без наконечника, жёсткий ' + fmt(ranges.twin.rigid[0]) + '–' + fmt(ranges.twin.rigid[1]) + ' мм²');
    if (range(ranges.twin?.flexible)) parts.push('два без наконечника, гибкий ' + fmt(ranges.twin.flexible[0]) + '–' + fmt(ranges.twin.flexible[1]) + ' мм²');
    return parts.join(', ');
  }

  return Object.freeze({check, checkProject, issuesOf, textOf, formOf, describe, rangesText:rangesTextOf,
    LUGS, MATERIALS, CONDUCTORS, FORMS});
})();

if (typeof module !== 'undefined') module.exports = StudioConnections;
