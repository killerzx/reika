'use strict';

const StudioExports = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relationBase = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relationshipNs = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const contentNs = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const enc = new TextEncoder();
  const status = 'Эскизная документация. Не для монтажа. Номиналы, клеммы и электрическая пригодность проекта требуют проверки.';

  function xml(value) {
    return String(value ?? '')
      .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'�')
      .replace(/_x[\da-f]{4}_/gi,value=>'_x005F_'+value.slice(1))
      .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  }

  // Статус проверки наложений печатается отдельно от списка найденных пар,
  // чтобы неполная проверка не выглядела как отсутствие наложений.
  function collisionStatus(check) {
    if(!check) return 'Проверка наложений не выполнялась';
    if(!check.complete) return 'Проверка неполная: ' + (check.reason==='segments' ? 'слишком много отрезков' :
      check.reason==='group' ? 'слишком много отрезков на одной линии' : 'достигнут предел найденных наложений');
    return check.pairs ? 'Проверка полная, найдено наложений: '+check.pairs : 'Проверка полная, наложений нет';
  }

  // В браузере StudioHardware — глобальная переменная скрипта, а не поле window.
  function hardwareModule() {
    if (typeof module !== 'undefined') { try { return require('./hardware.js'); } catch { return null; } }
    try { return typeof StudioHardware !== 'undefined' ? StudioHardware : null; } catch { return null; }
  }

  // Статус данных: импортированная позиция магазина не равна паспорту производителя.
  function statusText(part) {
    return part.status === 'template' ? 'Условный шаблон'
      : part.status === 'rounded' ? 'Посадочное место округлено'
      : part.status === 'imported' ? 'Каталог: характеристики не подтверждены'
      : part.status === 'user' ? 'Своё оборудование'
      : 'Данные производителя';
  }

  // Монтажные изделия и перемычки: заглушки, фиксаторы, шины N/PE, каналы,
  // рейки, сальники и крепёж, которые стоят в проекте.
  function mountingItems(p) {
    const H = hardwareModule();
    const rows = [];
    for (const board of M.allBoards(p)) {
      const counts = new Map();
      for (const item of (board.mountings || [])) {
        if (!item || !item.type) continue;
        const entry = counts.get(item.type) || {type:item.type, items:[]};
        entry.items.push(item);
        counts.set(item.type, entry);
      }
      for (const {type, items} of counts.values()) {
        const spec = H ? H.types[type] : null;
        rows.push({
          board: board.designation,
          type,
          name: spec ? spec.name : type,
          category: spec ? (spec.category || 'Монтаж') : 'Монтаж',
          brand: spec ? (spec.brand || '') : '',
          sku: spec ? (spec.sku || '') : '',
          quantity: items.length,
          tags: items.map(item => item.label).filter(Boolean).join(', '),
          places: items.map(item => item.x + ',' + item.y).join('; '),
          notes: items.map(item => item.note).filter(Boolean).join('; '),
          source: spec ? (spec.source || '') : '',
          confirmed: !!(spec && spec.typical === false),
        });
      }
      for (const [index, bridge] of (board.bridges || []).entries()) {
        rows.push({
          board: board.designation, type:'bridge',
          name:'Перемычка клеммников, ' + bridge.poles + ' полюсов', category:'Перемычки',
          brand: bridge.sku ? 'Schneider Electric' : '', sku: bridge.sku || '', quantity: 1,
          tags: 'Перемычка ' + (index + 1), places:'', notes:'Уровень ' + bridge.level + ', клеммников ' + bridge.devices.length,
          source:'', confirmed:false,
        });
      }
    }
    return rows;
  }

  function multiModule() {
    try { return typeof module === 'undefined' ? (typeof StudioMulti !== 'undefined' ? StudioMulti : null) : require('./multi.js'); }
    catch { return null; }
  }

  function networkModule() {
    try { return typeof module === 'undefined' ? (typeof StudioNetwork !== 'undefined' ? StudioNetwork : null) : require('./network.js'); }
    catch { return null; }
  }

  function boardTable(p) {
    const Multi = multiModule();
    return [['Обозначение','Название','Место установки','Сеть','Аппаратов','Линий','Нагрузка с нижестоящими, Вт','Позиция X','Позиция Y'],
      ...M.allBoards(p).map(board => [board.designation, board.title, board.location || '',
        board.supply === undefined ? '—' : (M.supplyNames[board.supply] || board.supply), board.devices.length,
        (board.lines || []).length, Multi ? Math.round(Multi.downstreamPower(p, board.id)) : '—',
        board.position.x, board.position.y])];
  }

  function boardLinkTable(p) {
    const Multi = multiModule();
    const byId = new Map(M.allBoards(p).map(board => [board.id, board]));
    return [['Маркировка','Откуда','Куда','Фаз','Кабель','Сечение, мм²','Длина, м','Ток, А','ΔU, %','Проверка'],
      ...(p.boardLinks || []).map(link => {
        const report = Multi ? Multi.linkReport(p, link) : null;
        const from = byId.get(link.from.board), to = byId.get(link.to.board);
        const label = (board, endpoint) => board.designation + ' · ' + (board.devices.find(d => d.id === endpoint.device)?.tag || '') + ' · ' + endpoint.pin;
        return [link.tag, from ? label(from, link.from) : '', to ? label(to, link.to) : '', link.phases,
          link.cable.mark, report ? report.section : link.cable.section, link.cable.length,
          report ? report.load.amps : '', report ? report.drop.percent : '',
          report ? (report.level === 'critical' ? 'Критично' : report.level === 'warning' ? 'Предупреждение' : report.level === 'nodata' ? 'Нет данных' : 'Норма') : ''];
      })];
  }

  // Оборудование с разбивкой по щитам: общая и индивидуальные спецификации.
  function boardBomTable(p) {
    const rows = [['Щит','Маркировка','Аппарат','Производитель','Артикул','Модулей','Кол-во','Номиналы']];
    for (const board of M.allBoards(p)) {
      for (const part of M.bom(board)) rows.push([board.designation, part.tags.join(', '), part.name, part.brand,
        part.sku, part.width, part.quantity, part.rating]);
    }
    return rows;
  }

  // Перечень листов комплекта: общая схема проекта и схема каждого щита.
  function schemeList(p) {
    const boards = M.allBoards(p);
    return [['Лист','Содержание'],
      ['Общая однолинейная схема проекта', 'Щитов ' + boards.length + ', межщитовых связей ' + (p.boardLinks || []).length],
      ...boards.map((board, index) => ['Однолинейная схема щита ' + board.designation,
        'Лист ' + (index + 2) + ' · ' + board.title + ' · аппаратов ' + board.devices.length]),
      ['Спецификация оборудования', 'Общая и по щитам'],
      ['Кабельный журнал', 'Групповые и межщитовые линии']];
  }

  function mountingTable(p) {
    const rows = [['Щит','Маркировка','Тип изделия','Наименование','Производитель','Артикул','Кол-во','Позиция, мм','Примечание','Источник']];
    for (const item of mountingItems(p)) {
      rows.push([item.board, item.tags, item.category, item.name, item.brand, item.sku,
        item.quantity, item.places, item.notes, item.source]);
    }
    return rows;
  }

  // Ведомость проводников: каждая жила связи, ввода и межщитового кабеля.
  // Пустое значение — «Не рассчитано» или «Нет данных», а не ноль.
  function wireSchedule(p, routes) {
    const N = networkModule();
    const paths = new Map((routes || []).map(route => [route.id, route]));
    const checks = M.connectionChecks ? M.connectionChecks(p) : [];
    const rows = [['Номер','Щит','Откуда','Контакт','Куда','Контакт','Назначение','Фаза','Цвет',
      'Материал','Сечение, мм²','Тип проводника','Наконечник A','Наконечник B','Проводников в клемме',
      'Длина, м','Зачистка A, мм','Зачистка B, мм','Момент A, Н·м','Момент B, Н·м',
      'Проверка A','Проверка B','Причины','Источник']];
    const colors = {blue:'Синий',red:'Красный',green:'Зелёный',gray:'Серый',orange:'Оранжевый',purple:'Фиолетовый'};
    const heads = {L:'Коричневый',L1:'Коричневый',L2:'Чёрный',L3:'Серый',N:'Синий',PE:'Жёлто-зелёный',PEN:'Жёлто-зелёный'};
    const statusText = status => status === 'ok' ? 'Совместимо' : status === 'mismatch' ? 'Несовместимо'
      : status === 'na' ? 'Неприменимо' : 'Недостаточно данных';
    const range = list => Array.isArray(list) && list.length === 2
      ? String(list[0]).replace('.', ',') + '–' + String(list[1]).replace('.', ',') : '';
    const torqueText = data => data?.torqueRange ? range(data.torqueRange) : (data?.torque ?? '');
    for (const board of M.allBoards(p)) {
      for (const link of board.links || []) {
        const ends = checks.filter(item => item.kind === 'link' && item.linkId === link.id);
        const a = ends.find(item => item.end === 'a'), b = ends.find(item => item.end === 'b');
        const dataA = M.catalog.engineeringOf(a?.part), dataB = M.catalog.engineeringOf(b?.part);
        const route = paths.get(link.id);
        const length = route?.length ?? link.length ?? null;
        rows.push([link.tag, board.designation || board.title,
          a ? a.tag : '—', a ? a.pin : '—', b ? b.tag : '—', b ? b.pin : '—',
          'Связь аппаратов', link.phase || 'Не указана', colors[link.color || 'blue'] || heads[link.phase] || '',
          link.material === 'aluminium' ? 'Алюминий' : 'Медь', link.section ?? 'Нет данных',
          (a?.formLabel || 'Тип не указан') + (link.lug && link.lug !== 'none' ? ', ' + (M.connections.LUGS[link.lug] || link.lug) : ''),
          a ? (M.connections.LUGS[a.lug] || 'Без наконечника') : 'Нет данных',
          b ? (M.connections.LUGS[b.lug] || 'Без наконечника') : 'Нет данных',
          link.cores || 1,
          length === null ? 'Длина не рассчитана' : length,
          dataA?.stripLength ?? 'Нет данных', dataB?.stripLength ?? 'Нет данных',
          torqueText(dataA) || 'Нет данных', torqueText(dataB) || 'Нет данных',
          a ? statusText(a.status) : 'Нет данных', b ? statusText(b.status) : 'Нет данных',
          ends.map(item => item.text).filter(Boolean).join(' '), a?.source || b?.source || '']);
      }
      for (const item of checks.filter(entry => entry.kind === 'inlet')) {
        const data = M.catalog.engineeringOf(item.part);
        rows.push(['Ввод · ' + item.pin, board.designation || board.title, 'Кабель ввода', item.pin,
          item.tag, item.pin, item.purpose || 'Жила ввода', item.purpose ? item.purpose.replace('Жила ввода ', '') : '',
          heads[item.purpose ? item.purpose.replace('Жила ввода ', '') : ''] || '', 'Медь',
          item.section ?? 'Нет данных', item.formLabel || 'Тип не указан',
          M.connections.LUGS[item.lug] || 'Без наконечника', '', item.conductors || 1,
          'Длина не рассчитана', data?.stripLength ?? 'Нет данных', '', torqueText(data) || 'Нет данных', '',
          statusText(item.status), '', item.text, item.source || '']);
      }
    }
    if (N) {
      for (const row of N.linkCoreRows(p)) {
        rows.push([row.tag + ' · ' + row.core, row.from.split(' · ')[0] || '', row.from, '', row.to, '',
          row.core === 'PE' || row.core === 'PEN' ? 'Защитный проводник' : row.core === 'N' ? 'Рабочий ноль' : 'Фазный проводник',
          row.core, row.color, row.material === 'aluminium' ? 'Алюминий' : (row.material ? 'Медь' : 'Нет данных'),
          row.section ?? 'Нет данных', row.conductor === 'rigid' ? 'Жёсткий' : row.conductor === 'flexible' ? 'Гибкий' : 'Тип не указан',
          row.lugFrom ? (M.connections.LUGS[row.lugFrom] || row.lugFrom) : 'Нет данных',
          row.lugTo ? (M.connections.LUGS[row.lugTo] || row.lugTo) : 'Нет данных', 1,
          row.length ?? 'Длина не рассчитана', '', '', '', '',
          statusText(row.fromStatus || 'nodata'), statusText(row.toStatus || 'nodata'), row.text, row.source || '']);
      }
    }
    return rows;
  }

  // Ведомость наконечников: каждая точка подключения учитывается один раз.
  function lugSchedule(p) {
    const N = networkModule();
    const entries = [];
    const label = (board, deviceId) => {
      const device = (board.devices || []).find(item => item.id === deviceId);
      return device ? device.tag : 'Аппарат не найден';
    };
    for (const board of M.allBoards(p)) {
      for (const link of board.links || []) {
        const section = link.section ?? null;
        for (const [side, end] of [['A', link.a], ['B', link.b]]) {
          entries.push({board:board.designation || board.title, wire:link.tag, end:side,
            lug:link.lug || 'none', section, point:label(board, end.device) + ' · ' + end.pin});
        }
      }
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        for (const connection of inlet.connections || []) {
          const core = M.inletCores(board, inlet).find(item => item.name === connection.core);
          entries.push({board:board.designation || board.title, wire:'Ввод ' + inlet.title + ' · ' + connection.core,
            end:'A', lug:connection.lug || 'none', section:core ? core.section : inlet.cable.section,
            point:label(board, connection.device) + ' · ' + connection.pin});
        }
      }
    }
    if (N) for (const row of N.linkCoreRows(p)) {
      if (row.core === '—') continue;
      entries.push({board:row.from.split(' · ')[0] || '', wire:row.tag + ' · ' + row.core,
        end:'A', lug:row.lugFrom || 'none', section:row.section, point:row.from});
      entries.push({board:row.to.split(' · ')[0] || '', wire:row.tag + ' · ' + row.core,
        end:'B', lug:row.lugTo || 'none', section:row.section, point:row.to});
    }
    const rows = [['Категория','Наименование','Ед.','Количество','Где применено','Примечание']];
    const groups = new Map();
    for (const entry of entries) {
      if (!entry.lug || entry.lug === 'none') continue;
      const name = M.connections.LUGS[entry.lug] || entry.lug;
      const key = name + ' · ' + (entry.section === null || entry.section === undefined ? 'сечение не задано' : entry.section + ' мм²');
      const group = groups.get(key) || {name, section:entry.section, count:0, places:[]};
      group.count++;
      group.places.push(entry.board + ' · ' + entry.wire + ' · ' + entry.end);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      rows.push(['Наконечники', group.name + ' · ' +
        (group.section === null || group.section === undefined ? 'сечение не задано' : group.section + ' мм²'),
        'шт.', group.count, group.places.slice(0, 6).join('; ') + (group.places.length > 6 ? '; …' : ''),
        group.section === null ? 'Сечение не задано: подбор не выполнен.' : 'По одной штуке на конец проводника.']);
    }
    const bare = entries.filter(entry => !entry.lug || entry.lug === 'none').length;
    if (bare) rows.push(['Без наконечника', 'Проводники без наконечника', 'шт.', bare, '',
      'Наконечник не задан в модели.']);
    return rows;
  }

  // Точка разделения PEN: только явно заданная пользователем.
  function penSplitRows(p) {
    const N = networkModule();
    const split = p.penSplit;
    if (!split) return [['Точка разделения PEN не задана'],
      ['Автоматически разделение не создаётся. Укажите точку в проекте при системе TN-C-S.']];
    const at = N.endpointLabel ? N.endpointLabel(p, {board:split.at.boardId, device:split.at.deviceId, pin:split.at.pin}) : '';
    const point = ref => ref ? N.endpointLabel(p, {board:ref.boardId || split.at.boardId,
      device:ref.deviceId, pin:ref.pin}) : 'Не задана';
    return [['Параметр','Значение'],
      ['Точка разделения', at], ['Шина N после разделения', point(split.nBar)],
      ['Шина PE', point(split.peBar)], ['Входящий PEN', split.linkId || 'Не указана связь'],
      ['Исполнитель', split.declaredBy || 'Не указан'], ['Нормативный источник', split.source || 'Не указан'],
      ['Дата проверки', split.checkedAt || 'Не указана'],
      ['Диагностика', N.penSplitIssues(p).map(item => item.code + ': ' + item.text).join(' ') || 'Ошибок нет.']];
  }

  // Маркировка обоих концов. Ручное обозначение сохраняется, повтор виден статусом.
  function markingRows(p) {
    const rows = [['Щит','Провод','Начало','Конец','Источник маркировки','Повтор']];
    const seen = new Map();
    for (const board of M.allBoards(p)) {
      for (const link of board.links || []) {
        const mark = (board.wireMarks || {})[link.id] || link.tag;
        seen.set(mark, (seen.get(mark) || 0) + 1);
      }
    }
    for (const board of M.allBoards(p)) {
      for (const link of board.links || []) {
        const mark = (board.wireMarks || {})[link.id] || link.tag;
        rows.push([board.designation || board.title, link.tag, mark + ':A', mark + ':B',
          (board.wireMarks || {})[link.id] ? 'Ручная' : 'Автоматическая',
          seen.get(mark) > 1 ? 'Да' : 'Нет']);
      }
    }
    return rows;
  }

  // Расходные материалы из фактической модели. Длина только по рассчитанной
  // трассе; технологический запас — отдельной строкой.
  function materialRows(p, routes) {
    const H = hardwareModule();
    const N = networkModule();
    const paths = new Map((routes || []).map(route => [route.id, route]));
    const rows = [['Категория','Наименование','Ед.','Количество','Примечание']];
    const wires = new Map();
    const ferrules = new Map();
    const addFerrule = (type, section) => {
      if (!type || type === 'none') return;
      const key = (M.connections.LUGS[type] || type) + ' · ' + (section ?? 'сечение не задано');
      ferrules.set(key, (ferrules.get(key) || 0) + 1);
    };
    for (const board of M.allBoards(p)) {
      for (const link of board.links || []) {
        const section = link.section ?? null;
        const key = (link.mark || 'Марка не указана') + ' · ' + (link.color || 'blue') + ' · ' + (section ?? 'сечение не задано');
        const route = paths.get(link.id);
        const length = route?.length ?? link.length ?? null;
        const entry = wires.get(key) || {mark:link.mark || 'Марка не указана', color:link.color || 'blue',
          section, count:0, known:0, unknown:0};
        entry.count++;
        if (length === null) entry.unknown++; else entry.known += length;
        wires.set(key, entry);
        for (const type of [link.lug, link.lug]) addFerrule(type, section);
      }
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        for (const core of M.inletCores(board, inlet)) {
          const key = inlet.cable.mark + ' · ' + core.name + ' · ' + core.section;
          const entry = wires.get(key) || {mark:inlet.cable.mark, color:core.name,
            section:core.section, count:0, known:0, unknown:0};
          entry.count++; entry.unknown++;
          wires.set(key, entry);
          const connection = (inlet.connections || []).find(item => item.core === core.name);
          if (connection) addFerrule(connection.lug, core.section);
        }
      }
    }
    if (N) {
      for (const row of N.linkCoreRows(p)) {
        if (row.core === '—' || row.section === null) continue;
        addFerrule(row.lugFrom, row.section);
        addFerrule(row.lugTo, row.section);
      }
    }
    for (const entry of wires.values()) {
      rows.push(['Провода', entry.mark + ' · ' + entry.color + ' · ' + (entry.section ?? 'сечение не задано'),
        'м', entry.known ? Math.round(entry.known * 100) / 100 : 'Длина не рассчитана',
        entry.count + ' шт.; без длины: ' + entry.unknown]);
    }
    for (const [name, count] of ferrules) rows.push(['Наконечники НШВИ', name, 'шт.', count, '']);
    const terminals = new Map();
    for (const board of M.allBoards(p)) for (const device of board.devices) {
      const spec = M.catalog.devices[device.part] || {};
      if (spec.kind !== 'terminal') continue;
      const key = [spec.brand, spec.name, spec.sku].filter(Boolean).join(' · ');
      terminals.set(key, (terminals.get(key) || 0) + 1);
    }
    for (const [name, count] of terminals) rows.push(['Клеммники', name, 'шт.', count, '']);
    let bridges = 0;
    for (const board of M.allBoards(p)) bridges += (board.bridges || []).length;
    if (bridges) rows.push(['Перемычки', 'Перемычки клеммников', 'шт.', bridges, '']);
    let endPlates = 0, stops = 0, buses = 0, rails = 0, ducts = 0, extra = new Map();
    for (const board of M.allBoards(p)) {
      for (const item of board.mountings || []) {
        const spec = H ? H.types[item.type] : null;
        if (/^trEndPlate/.test(item.type)) endPlates++;
        else if (/^trStop/.test(item.type)) stops++;
        else if (/^bus/.test(item.type)) buses++;
        else if (/^dinRail/.test(item.type)) rails++;
        else if (/^duct/.test(item.type)) ducts++;
        else {
          const name = spec ? spec.name : item.type;
          extra.set(name, (extra.get(name) || 0) + 1);
        }
      }
    }
    for (const board of M.allBoards(p)) for (const device of board.devices) {
      const spec = M.catalog.devices[device.part] || {};
      if (spec.kind === 'busbar') buses++;
    }
    if (endPlates) rows.push(['Торцевые пластины', 'Заглушки клеммников', 'шт.', endPlates, '']);
    if (stops) rows.push(['Ограничители DIN-реек', 'Фиксаторы рейки', 'шт.', stops, '']);
    if (buses) rows.push(['Шины N и PE', 'Шины и клеммники PE', 'шт.', buses, '']);
    if (rails) rows.push(['DIN-рейки', 'DIN-рейка 35 мм', 'шт.', rails, '']);
    if (ducts) rows.push(['Кабельные каналы', 'Каналы', 'шт.', ducts, '']);
    for (const [name, count] of extra) rows.push(['Дополнительные аксессуары', name, 'шт.', count, '']);
    const enclosure = M.catalog.enclosures[p.enclosure];
    rows.push(['Корпус щита', enclosure ? [enclosure.brand, enclosure.name, enclosure.sku].filter(Boolean).join(' · ') : 'Корпус не выбран', 'шт.', 1, '']);
    let labels = 0;
    for (const board of M.allBoards(p)) labels += (board.links || []).length * 2 + board.devices.length;
    rows.push(['Маркировка', 'Этикетки обоих концов и аппаратов', 'шт.', labels, '']);
    // Технологический запас: процент и резерв на проводник, отдельно от расчётной длины.
    let known = 0, count = 0, margin = 0, reserve = 0, options = false;
    for (const board of M.allBoards(p)) {
      const option = board.wireOptions;
      if (!option) continue;
      options = true;
      margin = Math.max(margin, option.marginPercent);
      reserve = Math.max(reserve, option.reserveMm);
      for (const link of board.links || []) {
        const route = paths.get(link.id);
        const length = route?.length ?? link.length ?? null;
        if (length === null) continue;
        known += length; count++;
      }
    }
    rows.push(['Технологический запас', 'Процент запаса', '%', options ? margin : 'Не задан', 'Настраивается в свойствах щита']);
    rows.push(['Технологический запас', 'Резерв на проводник', 'мм', options ? reserve : 'Не задан', 'Отдельно от расчётной длины']);
    rows.push(['Технологический запас', 'Расчётная длина проводников', 'м', known ? Math.round(known * 100) / 100 : 'Длина не рассчитана',
      'Проводников с длиной: ' + count]);
    if (known > 0 && options) {
      rows.push(['Технологический запас', 'Длина с запасом', 'м',
        Math.round((known * (1 + margin / 100) + reserve / 1000 * count) * 100) / 100, 'Расчёт, не закупка']);
    }
    return rows;
  }

  function records(p,routes) {
    const N = networkModule();
    const enclosure = M.catalog.enclosures[p.enclosure];
    const byId = new Map(p.devices.map(device=>[device.id,device]));
    const paths = new Map(routes.map(route=>[route.id,route]));
    const checkStatus = collisionStatus(routes.check);
    const end = ({device,pin})=>{
      const unit=byId.get(device);
      const passport=(unit.terminals||[]).find(entry=>entry.pin===pin)?.label;
      return unit.tag+' · '+pin+(passport?' («'+passport+'»)':'');
    };
    const readiness = M.mountReadiness ? M.mountReadiness(p) : {ready:false, missing:[]};
    const projectRows = [['Параметр','Значение'],
      ['Проект',p.title],['Статус',M.documentStatus ? M.documentStatus(p) : status],
      ['Готовность к монтажу',readiness.ready?'Все паспортные поля и клеммы проводников подтверждены'
        :'Не готова: '+(readiness.missing.length?readiness.missing.length+' аппарат(ов) без паспортных полей':'')+
          (readiness.missing.length&&readiness.terminals.length?'; ':'')+
          (readiness.terminals.length?readiness.terminals.length+' концов проводников не подтверждены':'')],
      ['Нет данных для монтажа',readiness.missing.length?readiness.missing.map(item=>item.tag+
        (item.sku?' ('+item.sku+')':'')+': '+item.missing.join(', ')).join('; '):'нет'],
      ['Проверка клемм',terminalCheckText(p)],
      ['Замечания по защитному проводнику',(M.protectiveFaults ? M.protectiveFaults(p) : []).map(f=>f.boardTitle+' · '+f.tag+' · '+f.pin+' ('+f.core+')').join('; ')||'нет'],
      ['Корпус',enclosure ? [enclosure.brand,enclosure.name,enclosure.sku].filter(Boolean).join(' · ') : 'Пользовательские рейки'],
      ['Источник данных корпуса',enclosure?.source||''],['Рейки, число мест',p.rows.join(' / ')],
      ['Сеть',p.supply===undefined?'Не указана':(M.supplyNames[p.supply]||p.supply)],
      ['Фазы',M.phaseSummary(p).map(item=>item.label+' — аппаратов '+item.devices+', проводников '+item.links).join('; ')],
      ['Вводы питания',(p.inlets||(p.inlet?[p.inlet]:[])).length
        ? (p.inlets||[p.inlet]).map(inlet=>inlet.title+': '+inlet.cable.mark+' '+inlet.cable.cores+'×'+String(inlet.cable.section).replace('.',',')+' мм², '+inlet.system).join('; ')
        : 'Не задан'],
      ['Щитов',M.allBoards(p).length],
      ['Аппаратов',M.allBoards(p).reduce((sum,board)=>sum+board.devices.length,0)],
      ['Соединений',M.allBoards(p).reduce((sum,board)=>sum+board.links.length,0)],
      ['Межщитовых связей',(p.boardLinks||[]).length],
      ['Проверка наложений',checkStatus],
      ['Порты', 'Обозначения условные. Сверьте клеммы с паспортом конкретного артикула.']];
    const bom = [['Маркировка','Аппарат','Производитель','Артикул','Модулей','Кол-во','Паспортная ширина, мм','Номиналы','Статус данных','Источник'],
      ...M.bom(p).map(part=>[part.tags.join(', '),part.name,part.brand,part.sku,part.width,part.quantity,part.widthMm,part.rating,
        statusText(part),part.source]),
      ...(p.inlets||(p.inlet?[p.inlet]:[])).map(inlet=>[inlet.title,'Кабель '+inlet.cable.mark,'—','—','—',1,'—',
        inlet.cable.cores+'×'+String(inlet.cable.section).replace('.',',')+' мм² · '+inlet.system,'Задание проектировщика','Параметры ввода в проекте']),
      ...mountingItems(p).map(item=>[item.board+' · '+(item.tags||item.category),item.name,item.brand,item.sku,'—',item.quantity,'—',
        item.type==='bridge'?'Монтажное изделие':item.category,item.type==='bridge'?'Перемычка':(item.brand?'Данные производителя':'Типоразмер по IEC'),item.source]),
      ];
    const colors={blue:'Синий',red:'Красный',green:'Зелёный',gray:'Серый',orange:'Оранжевый',purple:'Фиолетовый'};
    const coreColors={L:'Коричневый',L1:'Коричневый',L2:'Чёрный',L3:'Серый',N:'Синий',PE:'Жёлто-зелёный',PEN:'Жёлто-зелёный'};
    const inletRows = (p.inlets||(p.inlet?[p.inlet]:[])).flatMap(inlet=>M.inletCores(p,inlet).map(core=>{
      const connection=(inlet.connections||[]).find(item=>item.core===core.name);
      return [inlet.title+' · '+core.label,'Кабель ввода · '+inlet.cable.mark,
        connection?end({device:connection.device,pin:connection.pin}):'Не подключена',core.name,coreColors[core.name]||'',
        'Подвод к блоку ввода · '+({top:'сверху',bottom:'снизу',left:'слева',right:'справа'})[inlet.side],'','','',
        'Ввод питания: жила '+core.name,'Проверка наложений не применяется',core.section];
    }));
    const wires = [['Маркировка','Откуда','Куда','Фаза','Цвет проекта','Трасса','Длина в единицах эскиза','Пересечения корпусов','Наложения трасс','Статус','Проверка наложений','Сечение, мм²'],
      ...inletRows,
      ...p.links.map(link=>{
        const route=paths.get(link.id);
        const mode=link.via?.length ? 'Ручной эскиз маршрута' : 'Автоматический эскиз маршрута';
        const routeMode=route?.points?.length>1 ? mode : 'Маршрут не приложен';
        return [link.tag,end(link.a),end(link.b),link.phase||'',colors[link.color||'blue'],routeMode,route?.length,
          route?.crosses?.join(', '),route?.collides?.join(', ')||'',
          'Эскизная запись: клеммы условные, сечение и фактическая длина не рассчитаны.',checkStatus,link.section];
      })];
    const mounting = [['Маркировка','Наименование проекта','Артикул','Рейка','Первое место','Последнее место','Посадочных мест'],
      ...M.diagram(p).nodes.map(d=>{
        const part=M.catalog.devices[d.part];
        return [d.tag,d.label,part.sku,d.row+1,d.slot+1,d.slot+part.width,part.width];
      })];
    const lineTable = [['Линия','Тип потребителя','Мощность, Вт','Напряжение, В','Фаз','Ток, А','Длина, м','Кабель','Жил','Сечение, мм²','Аппарат','Сторона'],
      ...(p.lines||[]).map(line=>{
        const consumer=M.catalog.consumers.find(item=>item.id===line.consumer);
        const device=p.devices.find(item=>item.id===line.device);
        return [line.name, consumer?consumer.name:'', line.power, line.voltage, line.phases, M.lineCurrent(line),
          line.length, line.cable.mark, line.cable.cores, line.cable.section, device?device.tag:'', line.side||''];
      })];
    const summary = M.lineSummary(p);
    const loadTable = [['Фаза','Мощность, Вт','Линий'],
      ...summary.byPhase.map(item=>[item.phase||'Не указана', item.power,
        (p.lines||[]).filter(line=>line.phase===item.phase).length]),
      ['Всего', summary.installed, summary.count]];
    const terminals = [['Аппарат','Модель','Порт','Клемма по паспорту','Назначение','Сечение, мм²','Момент, Н·м','Статус'],
      ...M.terminalRows(p).map(row=>[...row,row.slice(3).some(Boolean)?'Заполнено проектировщиком':'Не заполнено'])];
    // Монтажные данные клемм по паспорту артикула. Пустое поле — «Нет данных».
    const range = list => Array.isArray(list) && list.length === 2
      ? String(list[0]).replace('.', ',') + '–' + String(list[1]).replace('.', ',') : 'Нет данных';
    const mountingData = [['Аппарат','Артикул','Момент, Н·м','Длина зачистки, мм',
      'Жёсткий, мм²','Гибкий, мм²','С наконечником, мм²','Два с двойным НШВИ, мм²',
      'Два без наконечника, жёсткий, мм²','Два без наконечника, гибкий, мм²',
      'Проводников в клемме','Тепловые потери, Вт','Тип клеммы','Шина',
      'Неподтверждённые характеристики','Источник документа','Дата проверки'],
      ...M.allBoards(p).flatMap(board=>board.devices.map(device=>{
        const spec = M.catalog.devices[device.part] || {};
        const data = M.catalog.engineeringOf(device.part) || {};
        const gaps = [];
        if (!(data.dims?.height > 0)) gaps.push('высота');
        if (!(data.dims?.depth > 0)) gaps.push('глубина');
        if (!(data.torque > 0)) gaps.push('момент затяжки');
        if (!(data.terminalSection > 0)) gaps.push('сечение клемм');
        if (!(data.stripLength > 0)) gaps.push('длина зачистки');
        if (!(data.losses > 0)) gaps.push('тепловые потери');
        return [board.designation + ' · ' + device.tag, spec.sku || '—',
          data.torqueRange ? range(data.torqueRange) : data.torque ? data.torque : 'Нет данных',
          data.stripLength ? data.stripLength : 'Нет данных',
          range(data.terminalSections?.rigid), range(data.terminalSections?.flexible),
          range(data.terminalSections?.ferrule), range(data.terminalSections?.ferruleDouble),
          range(data.terminalSections?.twin?.rigid), range(data.terminalSections?.twin?.flexible),
          data.conductorsPerTerminal ?? 'Нет данных',
          data.losses ? data.losses + (data.lossesNote ? ' (' + data.lossesNote + ')' : '') : 'Нет данных',
          data.terminalType || 'Нет данных',
          data.busbar === true ? 'допустима' : data.busbar === false ? 'нет' : 'Нет данных',
          gaps.length ? gaps.join(', ') : 'нет',
          data.provenance?.source || '—', data.provenance?.date || 'Нет данных'];
      }))];
    return [
      {name:'Проект', widths:[29,74], rows:projectRows},
      {name:'Спецификация', widths:[23,32,22,22,13,12,24,32,28,58], rows:bom},
      {name:'Журнал соединений', widths:[19,24,24,11,21,33,29,30,30,60,30], rows:wires},
      {name:'Монтажные позиции', widths:[20,36,23,12,18,18,19], rows:mounting},
      {name:'Клеммы', widths:[14,32,9,28,40,14,14,34], rows:terminals},
      {name:'Нагрузка по фазам', widths:[16,20,10], rows:loadTable},
      {name:'Кабельный журнал', widths:[26,26,14,15,8,11,11,20,8,12,12,10], rows:lineTable},
      {name:'Щиты', widths:[16,32,30,22,12,10,26,10,10], rows:boardTable(p)},
      {name:'Оборудование по щитам', widths:[16,30,22,22,12,10,20,24], rows:boardBomTable(p)},
      {name:'Комплект схем', widths:[40,80], rows:schemeList(p)},
      {name:'Межщитовые линии', widths:[14,30,30,8,22,10,10,10,10,16], rows:boardLinkTable(p)},
      {name:'Монтажные изделия', widths:[12,30,26,40,22,20,10,24,34,50], rows:mountingTable(p)},
      {name:'Монтажные данные', widths:[22,16,14,18,18,16,18,20,24,24,16,26,34,12,40,46,14], rows:mountingData},
      {name:'Ведомость проводников', widths:[18,14,20,9,20,9,24,10,16,12,14,24,22,22,14,16,12,12,12,12,18,18,50,46],
        rows:wireSchedule(p,routes)},
      {name:'Жилы межщитовых кабелей', widths:[10,26,26,10,14,12,24,10,24,24,12,18,18,48],
        rows:N ? [['Кабель','Откуда','Куда','Жила','Назначение','Сечение, мм²','Цвет','Материал','Тип','Наконечник А','Наконечник Б','Проверка А','Проверка Б','Причина'],
          ...N.linkCoreRows(p).map(row => [row.tag, row.from, row.to, row.core, row.purposes || '',
            row.section ?? 'Нет данных', row.color || '', row.material === 'aluminium' ? 'Алюминий' : (row.material ? 'Медь' : 'Нет данных'),
            row.conductor === 'rigid' ? 'Жёсткий' : row.conductor === 'flexible' ? 'Гибкий' : 'Тип не указан',
            row.lugFrom ? (M.connections.LUGS[row.lugFrom] || row.lugFrom) : 'Нет данных',
            row.lugTo ? (M.connections.LUGS[row.lugTo] || row.lugTo) : 'Нет данных',
            row.fromStatus || 'Нет данных', row.toStatus || 'Нет данных', row.text])]
          : [['Нет данных о жилах']]},
      {name:'Шины N и PE', widths:[12,10,16,8,8,8,10,16,26,40,14,12,46,22,50],
        rows:N ? [['Щит','Шина','Артикул','Полюс','Контакт','Занято','Допустимо','Секция','Группа','Связи секций','Диапазоны сечения','Момент','Зачистка','Источник','Статус','Текст'],
          ...N.busRows(p).map(row => [row.board, row.tag, row.sku, row.pole, row.pin, row.used, row.limit,
            row.section, row.group, (row.linked || []).join('; '), row.sectionRules, row.torque, row.strip, row.source,
            row.status, row.text])]
          : [['Нет данных о шинах']]},
      {name:'Наконечники', widths:[20,56,8,12,64,46], rows:lugSchedule(p)},
      {name:'Разделение PEN', widths:[40,86], rows:penSplitRows(p)},
      {name:'Материалы', widths:[24,56,8,18,46], rows:materialRows(p,routes)},
      {name:'Маркировка проводников', widths:[16,14,18,18,20,10], rows:markingRows(p)},
    ];
  }

  function sheet({rows,widths}) {
    const columns=widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join('');
    const values=rows.map((row,i)=>{
      const cells=row.map((value,j)=>{
        const coord=String.fromCharCode(65+j)+(i+1), style=i===0?' s="1"':'';
        if (typeof value==='number'&&Number.isFinite(value)) return '<c r="'+coord+'"'+style+'><v>'+value+'</v></c>';
        return '<c r="'+coord+'"'+style+' t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
      }).join('');
      return '<row r="'+(i+1)+'">'+cells+'</row>';
    }).join('');
    const last=String.fromCharCode(64+widths.length)+rows.length;
    return xmlHeader+'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0">'+
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'+
      '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+columns+'</cols><sheetData>'+values+'</sheetData>'+
      '<autoFilter ref="A1:'+last+'"/></worksheet>';
  }

  const crcTable=Uint32Array.from({length:256},(_,value)=>{
    for(let i=0;i<8;i++) value=(value>>>1)^((value&1)?0xedb88320:0);
    return value;
  });

  function crc32(bytes) {
    let crc=0xffffffff;
    for(const byte of bytes) crc=(crc>>>8)^crcTable[(crc^byte)&255];
    return (crc^0xffffffff)>>>0;
  }

  function zip(files) {
    const entries=files.map(([name,body])=>({name:enc.encode(name),data:enc.encode(body)}));
    const localSize=entries.reduce((n,e)=>n+30+e.name.length+e.data.length,0);
    const centralSize=entries.reduce((n,e)=>n+46+e.name.length,0);
    const output=new Uint8Array(localSize+centralSize+22);
    const view=new DataView(output.buffer);
    let local=0, central=localSize;
    for (const {name,data} of entries) {
      const checksum=crc32(data);
      view.setUint32(local,0x04034b50,true);
      view.setUint16(local+4,20,true);
      view.setUint16(local+12,0x21,true);
      view.setUint32(local+14,checksum,true);
      view.setUint32(local+18,data.length,true);
      view.setUint32(local+22,data.length,true);
      view.setUint16(local+26,name.length,true);
      output.set(name,local+30);
      output.set(data,local+30+name.length);

      view.setUint32(central,0x02014b50,true);
      view.setUint16(central+4,20,true);
      view.setUint16(central+6,20,true);
      view.setUint16(central+14,0x21,true);
      view.setUint32(central+16,checksum,true);
      view.setUint32(central+20,data.length,true);
      view.setUint32(central+24,data.length,true);
      view.setUint16(central+28,name.length,true);
      view.setUint32(central+42,local,true);
      output.set(name,central+46);

      local+=30+name.length+data.length;
      central+=46+name.length;
    }
    view.setUint32(central,0x06054b50,true);
    view.setUint16(central+8,entries.length,true);
    view.setUint16(central+10,entries.length,true);
    view.setUint32(central+12,centralSize,true);
    view.setUint32(central+16,localSize,true);
    return output;
  }

  function relationships(inner) {
    return xmlHeader+'<Relationships xmlns="'+relationshipNs+'">'+inner+'</Relationships>';
  }

  const rel=(id,type,target)=>'<Relationship Id="rId'+id+'" Type="'+relationBase+'/'+type+'" Target="'+target+'"/>';
  const type=(part,suffix)=>'<Override PartName="/xl/'+part+'" ContentType="'+xlsxType+'.'+suffix+'+xml"/>';
  const styles=xmlHeader+'<styleSheet xmlns="'+ns+'">'+
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'+
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function xlsx(project,{routes=[]}={}) {
    const sheets=records(M.validate(project),routes);
    const location=i=>'worksheets/sheet'+(i+1)+'.xml';
    const types=xmlHeader+'<Types xmlns="'+contentNs+'">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+type('workbook.xml','sheet.main')+type('styles.xml','styles')+
      sheets.map((_,i)=>type(location(i),'worksheet')).join('')+'</Types>';
    const book=xmlHeader+'<workbook xmlns="'+ns+'" xmlns:r="'+relationBase+'"><bookViews><workbookView/></bookViews><sheets>'+
      sheets.map((s,i)=>'<sheet name="'+xml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
    return zip([
      ['[Content_Types].xml',types],
      ['_rels/.rels',relationships(rel(1,'officeDocument','xl/workbook.xml'))],
      ['xl/workbook.xml',book],
      ['xl/_rels/workbook.xml.rels',relationships(sheets.map((_,i)=>rel(i+1,'worksheet',location(i))).join('')+rel(sheets.length+1,'styles','styles.xml'))],
      ['xl/styles.xml',styles],
      ...sheets.map((s,i)=>['xl/'+location(i),sheet(s)]),
    ]);
  }

  const cyrillic=Object.fromEntries(Array.from('АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
    (char,i)=>[char,['A','B','V','G','D','E','Yo','Zh','Z','I','Y','K','L','M','N','O','P','R','S','T','U','F','Kh','Ts','Ch','Sh','Shch','','Y','','E','Yu','Ya'][i]]));
  function dxfText(value) {
    const raw=String(value).replace(/[А-ЯЁа-яё]/g,char=>{
      const upper=char.toUpperCase();
      return char===upper?cyrillic[upper]:cyrillic[upper].toLowerCase();
    });
    return raw.replace(/[^\x20-\x7e]/g,' ').replaceAll('%','_').trim().slice(0,200)||'-';
  }

  const dxfColors=Object.freeze({red:1,yellow:2,green:3,cyan:4,blue:5,magenta:6,black:7,gray:8,brown:32,orange:30,purple:200,
    '#dc2626':1,'#16a34a':3,'#2563eb':5,'#111827':7,'#a16207':32});
  const pdfColors=Object.freeze({1:'0.8 0.1 0.1',2:'0.7 0.5 0',3:'0.09 0.48 0.26',4:'0 0.5 0.56',5:'0.12 0.32 0.8',
    6:'0.64 0.18 0.56',7:'0.17 0.2 0.23',8:'0.35 0.38 0.42',32:'0.42 0.25 0.1',30:'0.74 0.39 0.1',200:'0.48 0.27 0.74'});

  function panelDrawing(p,{routes=[],diagram=false},line,label) {
    const g=M.geometry;
    const rect=(layer,x,y,w,h)=>{
      line(layer,x,y,x+w,y);
      line(layer,x+w,y,x+w,y+h);
      line(layer,x+w,y+h,x,y+h);
      line(layer,x,y+h,x,y);
    };
    const width=Math.max(...p.rows)*g.pitch+2*g.left, height=g.top+p.rows.length*g.stride+25;
    rect('OUTLINE',40,48,width-80,height-78);
    label('NOTES',54,67,7,(diagram?drawingLabels.topology:drawingLabels.layout)+' - '+p.title);
    label('NOTES',54,83,6,'SKETCH / LOGICAL UNITS / NOT FOR INSTALLATION');
    if(!diagram) p.rows.forEach((slots,row)=>{
      const y=g.top+g.stride*row;
      rect('RAILS',g.left,y+21,slots*g.pitch,23);
      label('RAILS',g.left-33,y+32,7,'DIN '+(row+1));
    });
    const coordinates = new Map();
    for(const d of p.devices) {
      const {width:occupied}=M.catalog.devices[d.part];
      const x=g.left+d.slot*g.pitch, y=g.top+d.row*g.stride, w=occupied*g.pitch-2;
      rect('DEVICES',x,y,w,g.height);
      label('DEVICES',x+3,y+20,6,d.tag);
      coordinates.set(d.id,{x:x+w/2,y});
    }
    if(diagram && !routes.length) {
      for(const wire of p.links) {
        const a=coordinates.get(wire.a.device), b=coordinates.get(wire.b.device);
        const mid=Math.min(a.y,b.y)-10;
        if(a.x===b.x&&a.y===b.y) {
          line('WIRES',a.x,a.y,a.x,mid);
          line('WIRES',a.x,mid,a.x+9,mid);
          line('WIRES',a.x+9,mid,a.x+9,a.y);
          line('WIRES',a.x+9,a.y,a.x,a.y);
        } else {
          line('WIRES',a.x,a.y,a.x,mid);
          line('WIRES',a.x,mid,b.x,mid);
          line('WIRES',b.x,mid,b.x,b.y);
        }
        label('WIRES',(a.x+b.x)/2,mid-3,5,wire.tag);
      }
    }
    const byWire = new Map(p.links.map(link=>[link.id,link]));
    for (const route of routes) {
      const points=route.points;
      if (!Array.isArray(points)||!points.every(pt=>Number.isFinite(pt?.x)&&Number.isFinite(pt?.y))) continue;
      const wire=byWire.get(route.id);
      const color=route.color||wire?.color||'blue';
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i];
        if(a.x!==b.x||a.y!==b.y) line('WIRES',a.x,a.y,b.x,b.y,color);
      }
      if (wire && points.length > 1) {
        const at = points[Math.floor(points.length/2)];
        label('WIRES',at.x+3,at.y-3,5,wire.tag);
      }
    }
    return {width,height};
  }

  function dxf(input,options={}) {
    const p=M.validate(input);
    const layers={0:7,OUTLINE:8,RAILS:4,DEVICES:7,WIRES:3,NOTES:1};
    const lines=[];
    const put=(...pairs)=>{for(const value of pairs) lines.push(String(value));};
    const section=name=>put(0,'SECTION',2,name);
    const end=()=>put(0,'ENDSEC');
    const num=value=>Number(value.toFixed(5));
    const point=(code,x,y)=>put(code,num(x),code+10,num(-y),code+20,0);
    const line=(layer,x1,y1,x2,y2,color)=>{
      put(0,'LINE',8,layer);
      point(10,x1,y1);
      point(11,x2,y2);
      if (Object.hasOwn(dxfColors,color)) put(62,dxfColors[color]);
    };
    const label=(layer,x,y,size,value)=>{
      put(0,'TEXT',8,layer);
      point(10,x,y);
      put(40,size,1,dxfText(value));
    };

    section('HEADER');
    put(9,'$ACADVER',1,'AC1009',9,'$DWGCODEPAGE',3,'ANSI_1252');
    end();
    section('TABLES');
    put(0,'TABLE',2,'LTYPE',70,1,0,'LTYPE',2,'CONTINUOUS',70,0,3,'Solid line',72,65,73,0,40,0,0,'ENDTAB');
    put(0,'TABLE',2,'LAYER',70,Object.keys(layers).length);
    for(const [name,color] of Object.entries(layers)) put(0,'LAYER',2,name,70,0,62,color,6,'CONTINUOUS');
    put(0,'ENDTAB');
    end();
    section('BLOCKS');
    end();
    section('ENTITIES');
    panelDrawing(p,options,line,label);
    end();
    put(0,'EOF');
    return lines.join('\n')+'\n';
  }

  const paper=Object.freeze({width:842,height:595,margin:39});
  const pdfNumber=value=>Number(value.toFixed(3));
  const pdfAscii=value=>dxfText(value).replace(/[\\()]/g,'\\$&');

  // Встроенный TrueType-шрифт (PT Sans, OFL) даёт настоящую кириллицу в PDF.
  // Разбираем только таблицы, нужные для CID-шрифта: метрики, глифы и cmap.
  function parseFont(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length < 12) throw Error('Пустой файл шрифта.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tables = new Map();
    for (let index=0, count=view.getUint16(4); index<count; index++) {
      const base = 12 + index*16;
      const tag = String.fromCharCode(bytes[base],bytes[base+1],bytes[base+2],bytes[base+3]);
      tables.set(tag,{offset:view.getUint32(base+8),length:view.getUint32(base+12)});
    }
    const table = tag => { const found=tables.get(tag); if(!found) throw Error('В шрифте нет таблицы '+tag+'.'); return found; };
    const head=table('head'), hhea=table('hhea'), maxp=table('maxp'), hmtx=table('hmtx'), cmapTable=table('cmap');
    const unitsPerEm = view.getUint16(head.offset+18) || 1000;
    let cmapLookup = null;
    for (let index=0, count=view.getUint16(cmapTable.offset+2); index<count && !cmapLookup; index++) {
      const record = cmapTable.offset + 4 + index*8;
      const platform = view.getUint16(record), encoding = view.getUint16(record+2);
      const offset = cmapTable.offset + view.getUint32(record+4);
      const format = view.getUint16(offset);
      if ((platform===3||platform===0) && format===12) cmapLookup = format12(view,offset);
      else if ((platform===3&&encoding===1||platform===0) && format===4 && !cmapLookup) cmapLookup = format4(view,offset);
    }
    if (!cmapLookup) throw Error('Шрифт не содержит таблицу символов Unicode.');
    const numberOfHMetrics = view.getUint16(hhea.offset+34);
    const numGlyphs = view.getUint16(maxp.offset+4);
    const advance = gid => {
      const index = gid < numberOfHMetrics ? gid : numberOfHMetrics-1;
      return view.getUint16(hmtx.offset + index*4);
    };
    const os2 = tables.get('OS/2');
    const used = new Map();
    function lookup(codePoint) {
      if (codePoint === 0x20 && !cmapLookup(codePoint)) return cmapLookup(0xA0) || 0;
      return cmapLookup(codePoint) || 0;
    }
    return {
      bytes, unitsPerEm, numGlyphs, used,
      ascent:view.getInt16(hhea.offset+4), descent:view.getInt16(hhea.offset+6),
      capHeight: os2 && view.getUint16(os2.offset)>=2 ? view.getInt16(os2.offset+88) : 0,
      bbox:[view.getInt16(head.offset+36),view.getInt16(head.offset+38),
        view.getInt16(head.offset+40),view.getInt16(head.offset+42)],
      encode(value) {
        let hex='';
        for (const char of String(value ?? '')) {
          const codePoint = char.codePointAt(0);
          const gid = lookup(codePoint);
          used.set(gid, codePoint);
          hex += gid.toString(16).padStart(4,'0');
        }
        return hex;
      },
      widthOf(value) {
        let sum=0;
        for (const char of String(value ?? '')) sum += advance(lookup(char.codePointAt(0)));
        return sum*1000/unitsPerEm;
      },
      width(gid) { return Math.round(advance(gid)*1000/unitsPerEm); },
    };
  }

  function format4(view,offset) {
    const segments = view.getUint16(offset+6)/2;
    const ends = offset+14, starts = ends+segments*2+2;
    const deltas = starts+segments*2, ranges = deltas+segments*2;
    const lookup = code => {
      for (let index=0; index<segments; index++) {
        const end = view.getUint16(ends+index*2);
        if (code > end) continue;
        const start = view.getUint16(starts+index*2);
        if (code < start) return 0;
        const delta = view.getInt16(deltas+index*2);
        const range = view.getUint16(ranges+index*2);
        if (!range) return (code+delta) & 0xffff;
        const gid = view.getUint16(ranges+index*2 + range + (code-start)*2);
        return gid ? (gid+delta) & 0xffff : 0;
      }
      return 0;
    };
    return lookup;
  }

  function format12(view,offset) {
    const groups = view.getUint32(offset+12);
    return code => {
      let low=0, high=groups-1;
      while (low<=high) {
        const middle = (low+high)>>1, base = offset+16+middle*12;
        const start = view.getUint32(base), end = view.getUint32(base+4);
        if (code<start) high = middle-1;
        else if (code>end) low = middle+1;
        else return view.getUint32(base+8) + (code-start);
      }
      return 0;
    };
  }

  function fromBytes(bytes) {
    let out='';
    for (let index=0; index<bytes.length; index+=8192) {
      out += String.fromCharCode.apply(null, bytes.subarray(index,index+8192));
    }
    return out;
  }

  function toLatin1(value) {
    const out = new Uint8Array(value.length);
    for (let index=0; index<value.length; index++) out[index] = value.charCodeAt(index) & 255;
    return out;
  }

  function pdfPage(title, projectTitle, fonts) {
    const commands=[];
    const xy=(x,y)=>pdfNumber(x)+' '+pdfNumber(paper.height-y);
    const line=(x1,y1,x2,y2,{color='0.22 0.3 0.28',width=.65}={})=>{
      commands.push(color+' RG '+width+' w '+xy(x1,y1)+' m '+xy(x2,y2)+' l S');
    };
    const label=(x,y,size,value,{bold=false,color='0.12 0.19 0.17'}={})=>{
      const font = fonts ? (bold?fonts.bold:fonts.regular) : null;
      const body = font ? '<'+font.encode(value)+'>' : '('+pdfAscii(value)+')';
      commands.push('BT /'+(bold?'F2':'F1')+' '+pdfNumber(size)+' Tf '+color+' rg '+xy(x,y)+' Td '+body+' Tj ET');
    };
    const measure=(value,size,bold=false)=>{
      const font = fonts ? (bold?fonts.bold:fonts.regular) : null;
      return font ? font.widthOf(value)*size/1000 : dxfText(value).length*size*.52;
    };
    // Заливка прямоугольника: нужна для карты нагрева.
    const fillRect=(x,y,width,height,{rgb=[.9,.9,.9]}={})=>{
      commands.push(rgb.join(' ')+' rg '+pdfNumber(x)+' '+pdfNumber(paper.height-y-height)+' '+
        pdfNumber(width)+' '+pdfNumber(height)+' re f');
    };
    label(paper.margin,46,24,title,{bold:true});
    label(paper.margin,68,11,projectTitle);
    label(paper.margin,84,8,'ЭСКИЗ · НЕ ДЛЯ МОНТАЖА',{bold:true,color:'0.71 0.22 0.11'});
    line(paper.margin,97,paper.width-paper.margin,97,{color:'0.58 0.65 0.63'});
    return {title,projectTitle,commands,line,label,measure,fillRect};
  }

  const drawingLabels = Object.freeze({layout:'КОМПОНОВКА ЩИТА',topology:'ТОПОЛОГИЯ · ЭСКИЗ'});

  function drawingPage(p,options,fonts) {
    const page=pdfPage(options.diagram?drawingLabels.topology:drawingLabels.layout,p.title,fonts);
    const lines=[], labels=[];
    const bounds=panelDrawing(p,options,(...values)=>lines.push(values),(...values)=>labels.push(values));
    const k=Math.min((paper.width-2*paper.margin)/bounds.width,(paper.height-133)/bounds.height);
    const dx=(paper.width-bounds.width*k)/2, dy=106;
    for(const [layer,x1,y1,x2,y2,color] of lines) {
      const code=Object.hasOwn(dxfColors,color)?dxfColors[color]:layer==='WIRES'?3:7;
      page.line(dx+x1*k,dy+y1*k,dx+x2*k,dy+y2*k,{color:pdfColors[code],width:layer==='WIRES'?.85:.55});
    }
    for(const [layer,x,y,size,value] of labels) {
      page.label(dx+x*k,dy+y*k,Math.max(4.5,size*k),value,{bold:layer==='NOTES'});
    }
    return page;
  }

  function wrap(page,value,width,size=9) {
    const limit=Math.max(10,width);
    const words=String(value ?? '').split(/\s+/).filter(Boolean);
    const rows=[];
    let current='';
    for(const word of words) {
      const pieces=page.measure(word,size)>limit ? [...word] : [word];
      for(const piece of pieces) {
        const combined=current?current+' '+piece:piece;
        if(current && page.measure(combined,size)>limit) { rows.push(current); current=piece; }
        else current=combined;
      }
    }
    if(current)rows.push(current);
    return rows.length?rows:[''];
  }

  function reportPages(p,title,cols,rows,foot,fonts) {
    const pages=[];
    const xs=cols.map((_,i)=>paper.margin+cols.slice(0,i).reduce((x,col)=>x+col[1],0));
    const bottom=paper.height-49;
    let page,y;
    function start() {
      page=pdfPage(title,p.title,fonts);
      pages.push(page);
      cols.forEach(([heading],i)=>page.label(xs[i],117,9,heading,{bold:true}));
      page.line(paper.margin,123,paper.width-paper.margin,123,{color:'0.58 0.65 0.63'});
      page.label(paper.margin,paper.height-26,8,foot);
      y=140;
    }
    start();
    if(!rows.length)page.label(paper.margin,y,9,'Нет записей.');
    for(const row of rows) {
      const cells=row.map((value,i)=>wrap(page,value,cols[i][1]-9));
      const height=Math.max(...cells.map(cell=>cell.length))*12+8;
      if(y+height>bottom)start();
      cells.forEach((cell,i)=>cell.forEach((text,j)=>page.label(xs[i],y+j*12,9,text)));
      page.line(paper.margin,y+height-13,paper.width-paper.margin,y+height-13,{color:'0.83 0.86 0.85',width:.4});
      y+=height;
    }
    return pages;
  }

  // Единый текст проверки клемм для проекта: оба конца, аппарат, контакт, причина.
  // Отсутствие данных не считается успешной проверкой и не выдаётся за «нет замечаний».
  function terminalCheckText(p) {
    const checks = M.connectionChecks ? M.connectionChecks(p) : [];
    if (!checks.length) return 'Соединений нет: проверка клемм не выполнялась';
    const issues = checks.filter(item => item.status !== 'ok' && item.status !== 'na');
    if (!issues.length) return 'Совместимость подтверждена: ' + checks.length + ' концов проводников';
    return issues.map(item => item.link + ' · ' + item.tag + (item.sku ? ' (' + item.sku + ')' : '') +
      ' · ' + item.pin + ' · ' + (item.purpose ? item.purpose + ' · ' : '') +
      (item.formLabel || 'проводник') + (item.wire ? ', ' + item.wire : '') + ': ' +
      (item.status === 'mismatch' ? 'Несовместимо' : 'Недостаточно данных') +
      (item.text ? ' — ' + item.text : '') +
      (item.range ? ' Допустимый диапазон: ' + item.range + '.' : '') +
      (item.source ? ' Источник: ' + item.source : '')).join('; ');
  }

  function terminalRows(p) {
    return p.devices.flatMap(device=>{
      const part=M.catalog.devices[device.part];
      return part.pins.map(pin=>{
        const terminal=(device.terminals||[]).find(entry=>entry.pin===pin);
        return [device.tag,[part.brand,part.sku].filter(Boolean).join(' ')||part.name,pin,
          terminal?.label||'',terminal?.purpose||'',terminal?.section||'',terminal?.torque||''];
      });
    });
  }

  function writePdf(pages,fonts) {
    const objects=[];
    const add=body=>objects.push(body);
    const root=add('<< /Type /Catalog /Pages 2 0 R >>');
    const pageTree=add('');
    const resources={};
    function register(font,name,slot) {
      if(!font) return;
      const file=fromBytes(font.bytes);
      const fileId=add('<< /Length '+file.length+' /Length1 '+file.length+' >>\nstream\n'+file+'\nendstream');
      const scale=value=>Math.round(value*1000/font.unitsPerEm);
      const descriptor=add('<< /Type /FontDescriptor /FontName /'+name+' /Flags 32 /FontBBox ['+
        font.bbox.map(scale).join(' ')+'] /ItalicAngle 0 /Ascent '+scale(font.ascent)+' /Descent '+scale(font.descent)+
        ' /CapHeight '+scale(font.capHeight||font.ascent*.7)+' /StemV 80 /FontFile2 '+fileId+' 0 R >>');
      const widths=[...font.used.keys()].sort((a,b)=>a-b).map(gid=>gid+' ['+font.width(gid)+']').join(' ');
      const cid=add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /'+name+
        ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor '+descriptor+
        ' 0 R /DW 1000 /W ['+widths+'] /CIDToGIDMap /Identity >>');
      const pairs=[...font.used.entries()].filter(([,code])=>code<=0xffff).sort((a,b)=>a[0]-b[0])
        .map(([gid,code])=>'<'+gid.toString(16).padStart(4,'0')+'> <'+code.toString(16).padStart(4,'0')+'>');
      let chars='';
      for(let index=0;index<pairs.length;index+=100) {
        const part=pairs.slice(index,index+100);
        chars+=part.length+' beginbfchar\n'+part.join('\n')+'\nendbfchar\n';
      }
      const cmap='\n/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n'+
        '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n'+
        chars+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
      const toUni=add('<< /Length '+cmap.length+' >>\nstream\n'+cmap+'endstream');
      resources[slot]=add('<< /Type /Font /Subtype /Type0 /BaseFont /'+name+' /Encoding /Identity-H /DescendantFonts ['+cid+' 0 R] /ToUnicode '+toUni+' 0 R >>');
    }
    if (fonts) {
      register(fonts.regular,'PTSans','regular');
      register(fonts.bold,'PTSans-Bold','bold');
    } else {
      resources.regular=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
      resources.bold=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    }
    const fontDict='/F1 '+resources.regular+' 0 R /F2 '+resources.bold+' 0 R';
    const kids=pages.map((page,index)=>{
      // Номер листа — в верхнем поле, чтобы не попадать в основную надпись.
      page.label(paper.width-paper.margin-30,10,8,(index+1)+' / '+pages.length);
      const size=page.size||paper;
      // Лист больше A4: содержимое рисуется в координатах A4 и масштабируется целиком.
      const scaled=size.width!==paper.width||size.height!==paper.height;
      const sx=pdfNumber(size.width/paper.width), sy=pdfNumber(size.height/paper.height);
      const content=(scaled?'q\n'+sx+' 0 0 '+sy+' 0 0 cm\n':'')+page.commands.join('\n')+'\n'+(scaled?'Q\n':'');
      const stream=add('<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
      return add('<< /Type /Page /Parent '+pageTree+' 0 R /MediaBox [0 0 '+pdfNumber(size.width)+' '+pdfNumber(size.height)+
        '] /Resources << /Font << '+fontDict+' >> >> /Contents '+stream+' 0 R >>');
    });
    objects[pageTree-1]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.map(id=>id+' 0 R').join(' ')+'] >>';
    let data='%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
    const offsets=[];
    objects.forEach((body,index)=>{
      offsets.push(data.length);
      data+=(index+1)+' 0 obj\n'+body+'\nendobj\n';
    });
    const xref=data.length;
    data+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+
      offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
      'trailer\n<< /Size '+(objects.length+1)+' /Root '+root+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
    return toLatin1(data);
  }

  function pdf(input,options={}) {
    const p=M.validate(input);
    const network = networkModule();
    const fonts = options.fonts ? {
      regular: parseFont(options.fonts.regular),
      bold: parseFont(options.fonts.bold ?? options.fonts.regular),
    } : null;
    const sheets=records(p,options.routes||[]);
    const [,bom,wires,mounting,terminals,,,boardsSheet,,,linksSheet]=sheets;
    const use = rows => rows.slice(1);
    return writePdf([
      drawingPage(p,options,fonts),
      // Статус и проверки клемм — в PDF, а не только в XLSX.
      ...reportPages(p,'СТАТУС И ПРОВЕРКИ',[['Параметр',150],['Значение',420]],
        use(sheets[0].rows), 'Статус предварительный. Не для монтажа без инженерной экспертизы.', fonts),
      ...reportPages(p,'СПЕЦИФИКАЦИЯ',[['Маркировка',160],['Аппарат',227],['Производитель',145],['Артикул',131],['Мод.',48],['Кол.',51]],
        use(bom.rows).map(([tags,...row])=>[tags.length>175?tags.slice(0,172)+'…':tags,...row.slice(0,5)]),
        'Полные маркировки, источники и статус данных — в XLSX.',fonts),
      ...reportPages(p,'МОНТАЖНЫЕ ПОЗИЦИИ',[['Маркировка',92],['Наименование',270],['Артикул',175],['Рейка',69],['С места',78],['По место',78]],
        use(mounting.rows).map(row=>row.slice(0,6)),'Места условные, единицы эскиза.',fonts),
      ...reportPages(p,'ЖУРНАЛ СОЕДИНЕНИЙ',[['Провод',110],['Откуда',169],['Куда',169],['Цвет',115],['Трасса',199]],
        use(wires.rows).map(row=>row.slice(0,5)),collisionStatus(options.routes?.check)+'. Порты и длина условные.',fonts),
      ...reportPages(p,'ПАСПОРТНЫЕ КАРТЫ КЛЕММ',[['Аппарат',88],['Модель',150],['Порт',48],['Клемма',118],['Назначение',170],['мм²',44],['Н·м',44]],
        use(terminals.rows).map(row=>row.slice(0,7)),'Заполняется проектировщиком по паспорту изделия. Пустые поля не подтверждены.',fonts),
      ...reportPages(p,'ЩИТЫ ПРОЕКТА',[['Обозн.',52],['Название',150],['Место',120],['Сеть',72],['Апп.',40],['Вт',58]],
        use(boardsSheet.rows).map(row=>row.slice(0,6)),'Нагрузка — с учётом нижестоящих щитов.',fonts),
      ...reportPages(p,'МЕЖЩИТОВЫЕ ЛИНИИ',[['Марка',50],['Откуда',148],['Куда',148],['Ф',24],['Кабель',92],['мм²',34],['м',30],['А',30],['ΔU %',38],['Проверка',58]],
        use(linksSheet.rows),'Автосечение и проверки — по IEC 60364-5-52.',fonts),
      // Пустой лист не печатается: без монтажных изделий раздела нет.
      ...(mountingTable(p).length > 1 ? reportPages(p,'МОНТАЖНЫЕ ИЗДЕЛИЯ',
        [['Щит',52],['Маркировка',104],['Наименование',222],['Артикул',86],['Кол.',32],['Примечание',210]],
        use(mountingTable(p)).map(row => [row[0], row[1], row[3], row[5], row[6], row[8]]),
        'Заглушки, фиксаторы, шины N/PE, каналы, рейки, сальники и перемычки. Позиции — в единицах эскиза.',fonts) : []),
      // Жилы межщитовых кабелей, защитная цепь и расходные материалы.
      ...reportPages(p,'МЕЖЩИТОВЫЕ ЖИЛЫ',
        [['Кабель',42],['Жила',36],['мм²',38],['Откуда',156],['Куда',156],['Причина',132]],
        network ? network.linkCoreRows(p).map(row => [row.tag, row.core,
          row.section === null ? '—' : String(row.section).replace('.', ','), row.from, row.to,
          (row.status === 'ok' ? 'Совместимо' : row.status === 'mismatch' ? 'Несовместимо' : 'Недостаточно данных') +
          (row.text ? ': ' + row.text : '')]) : [],
        'Причины названы с сечением и допустимым диапазоном. Физическая непрерывность проверяется только прибором.', fonts),
      ...reportPages(p,'ЗАЩИТНАЯ ЦЕПЬ PE',
        [['Параметр',150],['Значение',420]], network ? [
          ['Система заземления', network.systemOf(p) || 'Не определена'],
          ['Правило системы', network.systemInfo(p)?.rule || 'Нет данных'],
          ['Нормативный источник', network.systemInfo(p)?.source || 'Нет данных'],
          ['Топологическая связь PE', network.peGraph(p).connected ? 'Связана в модели' : 'Не подтверждена'],
          ['Источник защитной цепи', network.protectiveSource(p).confirmed
            ? 'Подтверждён: ' + network.protectiveSource(p).point.pin
            : 'Не подтверждён исходными данными'],
          ['Компонент PE', network.peGraph(p).components + ' · достижимо щитов ' + network.peGraph(p).reachable],
          ['Физическая непрерывность', 'Не проверена: требуется измерение прибора'],
          ...network.verdict(p).issues.filter(item => /^pe|earthing|n-pe/.test(item.code))
            .map(item => [item.code, item.text]),
        ] : [], 'Топология модели. Приборная проверка не выполнялась.', fonts),
      ...reportPages(p,'НАКОНЕЧНИКИ',
        [['Наименование',260],['Ед.',36],['Кол.',52],['Где применено',250]],
        use(lugSchedule(p)).map(row => row.slice(1, 5)),
        'Один конец проводника — один наконечник. Сечение не задано — подбор не выполнен.', fonts),
      ...reportPages(p,'РАЗДЕЛЕНИЕ PEN',[['Параметр',140],['Значение',430]],
        use(penSplitRows(p)), 'Разделение создаётся только пользователем. Автоматически не назначается.', fonts),
      ...reportPages(p,'МАТЕРИАЛЫ',
        [['Категория',120],['Наименование',280],['Ед.',36],['Кол-во',80],['Примечание',120]],
        use(materialRows(p, options.routes || [])), 'Длины — только по рассчитанным трассам. Отсутствующее значение не подставляется.', fonts),
      ...reportPages(p,'МАРКИРОВКА ПРОВОДНИКОВ',
        [['Щит',90],['Провод',80],['Начало',130],['Конец',130],['Источник',110],['Повтор',60]],
        use(markingRows(p)), 'Ручная маркировка сохраняется при пересчёте.', fonts),
    ],fonts);
  }

  return {xlsx,dxf,pdf,
    internals:{writePdf,pdfPage,reportPages,wrap,parseFont,paper,status,drawingPage,panelDrawing,collisionStatus,drawingLabels,
      mountingItems,mountingTable,statusText,wireSchedule,lugSchedule,penSplitRows,materialRows,markingRows}};
})();

if (typeof module !== 'undefined') module.exports = StudioExports;
