'use strict';
// Электрическая модель многощитового проекта: жилы межщитовых кабелей,
// защитная цепь PE, шины N и PE и общая проверка. Это проверка модели,
// а не измерение прибора: физическая непрерывность подтверждается только
// измерительным прибором на собранном щите.
const StudioNetwork = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const C = typeof module === 'undefined' ? StudioCatalog : require('./catalog.js');
  const CN = typeof module === 'undefined' ? StudioConnections : require('./connections.js');
  const SYSTEMS = M.earthing;
  const PROTECTIVE = Object.freeze(['PE', 'PEN']);
  const SWITCHING = Object.freeze(['breaker', 'rcd', 'rcbo', 'switch', 'contactor', 'relay', 'meter']);
  const CORE_COLOR = Object.freeze({L:'Коричневый', L1:'Коричневый', L2:'Чёрный', L3:'Серый',
    N:'Синий', PE:'Жёлто-зелёный', PEN:'Жёлто-зелёный'});

  const systemOf = p => (p && p.earthingSystem && SYSTEMS[p.earthingSystem]) ? p.earthingSystem : null;
  const systemInfo = p => systemOf(p) ? SYSTEMS[systemOf(p)] : null;

  // Состав жил кабеля по системе заземления и числу фаз.
  function requiredCores(system, phases) {
    if (!system || !SYSTEMS[system]) return null;
    const lines = phases === 3 ? ['L1', 'L2', 'L3'] : ['L'];
    if (system === 'TN-C') return [...lines, 'PEN'];
    return [...lines, 'N', 'PE'];
  }
  const allowedCores = system => {
    if (!system || !SYSTEMS[system]) return null;
    if (system === 'TN-C') return ['L', 'L1', 'L2', 'L3', 'PEN'];
    if (system === 'TN-C-S') return [...M.coreNameList];
    return ['L', 'L1', 'L2', 'L3', 'N', 'PE'];
  };
  const protectiveCore = system => system === 'TN-C' ? 'PEN' : 'PE';
  const fmt = value => String(value).replace('.', ',');
  const pinOf = value => value === null || value === undefined ? '' : String(value);

  // Полюс аппарата по паспортному названию: PE, PEN, N или фазный.
  function poleOf(part) {
    const spec = C.devices[part] || {};
    const name = String(spec.name || '');
    if (/PEN/.test(name)) return 'PEN';
    if (/\bPE\b/.test(name) || /PE\s*\d/.test(name)) return 'PE';
    if (/\bN\b/.test(name) || /N\s*\d/.test(name)) return 'N';
    if (spec.kind === 'busbar') return 'N';
    return '';
  }

  function deviceOf(p, boardId, deviceId) {
    const board = M.allBoards(p).find(item => item.id === boardId);
    if (!board) return {board:null, device:null};
    return {board, device:board.devices.find(item => item.id === deviceId) || null};
  }

  function endpointLabel(p, endpoint) {
    if (!endpoint) return 'не указан';
    const {board, device} = deviceOf(p, endpoint.board, endpoint.device);
    if (!device) return 'не найден';
    const spec = C.devices[device.part] || {};
    const pins = spec.pins || [];
    const pin = pinOf(endpoint.pin);
    return (board.designation || board.title) + ' · ' + device.tag + ' · ' + pin +
      (pins.length && !pins.includes(pin) ? ' (контакта нет)' : '');
  }

  // Секции шины. Без явного деления все контакты — одна секция.
  function busSectionsOf(device) {
    const spec = C.devices[device.part] || {};
    const pins = (spec.pins || []).map(pinOf);
    const known = new Set(pins);
    const declared = Array.isArray(device.busSections) && device.busSections.length ? device.busSections : null;
    if (!declared) return [{id:'S1', title:'Секция 1', pins, declared:false}];
    return declared.map((section, index) => {
      const id = String(section.id || 'S' + (index + 1));
      return {id, title:section.title || ('Секция ' + id), declared:true,
        pins:(section.pins || []).map(pinOf).filter(pin => known.has(pin))};
    });
  }

  function sectionOfPin(sections, pin) {
    const name = pinOf(pin);
    for (const section of sections) if (section.pins.includes(name)) return section;
    return null;
  }

  // Явные связи секций: перемычка или штатная шина. Автоматически не создаются.
  function busTiesOf(device) {
    return (Array.isArray(device.busTies) ? device.busTies : []).map((tie, index) => {
      const parse = ref => {
        if (ref && typeof ref === 'object') return {section:pinOf(ref.section), pin:pinOf(ref.pin)};
        const [section, pin] = String(ref || '').split(':');
        return {section:pinOf(section), pin:pinOf(pin)};
      };
      return {id:String(tie.id || ('T' + (index + 1))), from:parse(tie.from), to:parse(tie.to),
        kind:tie.kind === 'busbar' ? 'busbar' : 'jumper', sku:tie.sku || '', source:tie.source || '',
        confirmed:tie.confirmed === true};
    });
  }

  // Ближайшие УЗО и автоматы в щите: нужны для групп нейтрали.
  function upstreamProtection(board, startId) {
    const devices = new Map(board.devices.map(device => [device.id, device]));
    const next = new Map();
    const add = (a, b) => { if (!next.has(a)) next.set(a, []); next.get(a).push(b); };
    for (const link of board.links || []) {
      add(link.a.device, link.b.device);
      add(link.b.device, link.a.device);
    }
    const rcds = new Set();
    const seen = new Set([startId]);
    const queue = [startId];
    while (queue.length) {
      const id = queue.shift();
      const device = devices.get(id);
      const kind = device ? (C.devices[device.part] || {}).kind : '';
      if (device && (kind === 'rcd' || kind === 'rcbo')) { rcds.add(device.tag); continue; }
      for (const other of next.get(id) || []) if (!seen.has(other)) { seen.add(other); queue.push(other); }
    }
    return rcds;
  }

  function busGroups(p) {
    const out = new Map();
    for (const board of M.allBoards(p)) {
      for (const device of board.devices) {
        const spec = C.devices[device.part] || {};
        if (spec.kind !== 'busbar') continue;
        const sections = busSectionsOf(device);
        for (const section of sections) {
          const groups = new Set();
          for (const link of board.links || []) {
            for (const [end, other] of [['a', 'b'], ['b', 'a']]) {
              const point = link[end];
              if (point.device !== device.id || !section.pins.includes(pinOf(point.pin))) continue;
              const rcds = upstreamProtection(board, link[other].device);
              groups.add(rcds.size ? [...rcds].sort().join(' + ') : 'Без УЗО');
            }
          }
          for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
            for (const connection of inlet.connections || []) {
              if (connection.device !== device.id || !section.pins.includes(pinOf(connection.pin))) continue;
              groups.add(inlet.role === 'main' ? 'Ввод' : 'Ввод · ' + (inlet.title || inlet.id));
            }
          }
          out.set(board.id + ':' + device.id + ':' + section.id, [...groups]);
        }
      }
    }
    return out;
  }

  // Строки жил межщитовых кабелей: назначение, сечение, концы, длина, проверка.
  function linkCoreRows(p) {
    const system = systemOf(p);
    const rows = [];
    for (const link of p.boardLinks || []) {
      const required = requiredCores(system, link.phases);
      const allowed = allowedCores(system);
      const cable = link.cable;
      const base = {linkId:link.id, tag:link.tag, from:p.boardLinks ? endpointLabel(p, link.from) : '',
        to:endpointLabel(p, link.to), length:link.cable.length};
      if (!Array.isArray(link.cores) || !link.cores.length) {
        rows.push({...base, core:'—', section:null, status:'nodata', color:'',
          text:'Жилы межщитового кабеля не определены: состав, сечения и точки подключения не подтверждены.'});
        continue;
      }
      const present = new Set(link.cores.map(core => core.name));
      if (required) {
        for (const name of required) {
          if (present.has(name)) continue;
          rows.push({...base, core:name, section:null, status:'mismatch', color:'',
            text:'В кабеле нет обязательной жилы ' + name + ' для системы ' + system + '.'});
        }
        for (const name of present) {
          if (allowed.includes(name)) continue;
          rows.push({...base, core:name, section:null, status:'mismatch', color:'',
            text:'Жила ' + name + ' не применяется в системе ' + system + '.'});
        }
      }
      for (const core of link.cores) {
        const from = core.from || link.from;
        const to = core.to || link.to;
        const fromDevice = deviceOf(p, from.board, from.device);
        const toDevice = deviceOf(p, to.board, to.device);
        const pinMissing = (device, pin) => {
          if (!device) return 'Аппарат не найден.';
          const pins = (C.devices[device.part] || {}).pins || [];
          return pins.length && !pins.includes(pinOf(pin)) ? 'У аппарата ' + device.tag + ' нет контакта в модели.' : '';
        };
        const missing = pinMissing(fromDevice.device, from.pin) || pinMissing(toDevice.device, to.pin);
        const section = core.section ?? cable.section;
        const material = core.material || cable.material || 'copper';
        const fromCheck = fromDevice.device
          ? CN.check(C.engineeringOf(fromDevice.device.part),
            {section, material, conductor:core.conductor, lug:core.lugFrom, conductors:1})
          : {status:'mismatch', reasons:['Начальный аппарат жилы не найден.'], notes:[], form:'unknown'};
        const toCheck = toDevice.device
          ? CN.check(C.engineeringOf(toDevice.device.part),
            {section, material, conductor:core.conductor, lug:core.lugTo, conductors:1})
          : {status:'mismatch', reasons:['Конечный аппарат жилы не найден.'], notes:[], form:'unknown'};
        const rank = {mismatch:0, nodata:1, na:2, ok:3};
        const worst = rank[fromCheck.status] <= rank[toCheck.status] ? fromCheck : toCheck;
        let status = worst.status;
        let text = worst.reasons.concat(worst.notes).join(' ');
        if (missing) { status = 'mismatch'; text = (missing + ' ' + text).trim(); }
        // Полюс аппарата должен совпадать с назначением жилы.
        for (const [device, raw] of [[fromDevice.device, from.pin], [toDevice.device, to.pin]]) {
          if (!device || !['N', 'PE', 'PEN'].includes(core.name)) continue;
          const pole = poleOf(device.part);
          if (pole && pole !== core.name && !(core.name === 'PEN' && pole === 'PE')) {
            status = 'mismatch';
            text = 'Жила ' + core.name + ' подключена к полюсу ' + pole + ' аппарата ' + device.tag + '. ' + text;
          }
        }
        // PE не проходит через коммутационный аппарат. Это ошибка топологии.
        if (PROTECTIVE.includes(core.name)) {
          const through = [fromDevice.device, toDevice.device].filter(device =>
            device && SWITCHING.includes((C.devices[device.part] || {}).kind));
          if (through.length) {
            status = 'mismatch';
            text = 'Защитная жила ' + core.name + ' подключена к коммутационному аппарату ' +
              through.map(device => device.tag).join(', ') + '. PE не коммутируется. ' + text;
          }
        }
        rows.push({...base, core:core.name, section,
          color:core.color || CORE_COLOR[core.name] || '',
          material, conductor:core.conductor || null, lugFrom:core.lugFrom || 'none',
          lugTo:core.lugTo || 'none', length:core.length ?? cable.length,
          from:endpointLabel(p, from), to:endpointLabel(p, to),
          fromStatus:fromCheck.status, toStatus:toCheck.status,
          source:(fromDevice.device && C.engineeringOf(fromDevice.device.part)?.provenance?.source) || '',
          status, text, form:worst.form, fromPin:pinOf(from.pin), toPin:pinOf(to.pin),
          devices:[fromDevice.device ? fromDevice.device.tag : '', toDevice.device ? toDevice.device.tag : ''],
          purposes:core.name === 'N' ? 'Рабочий ноль'
            : PROTECTIVE.includes(core.name) ? 'Защитный проводник'
            : 'Фазный проводник'});
      }
    }
    return rows;
  }

  // Контакты шин N и PE: каждый контакт — отдельная точка подключения.
  function busDevices(p) {
    const out = [];
    for (const board of M.allBoards(p)) {
      for (const device of board.devices) {
        const data = C.engineeringOf(device.part);
        if (!data || (C.devices[device.part] || {}).kind !== 'busbar') continue;
        out.push({board, device, data});
      }
    }
    return out;
  }

  function busRows(p) {
    const rows = [];
    const groups = busGroups(p);
    for (const {board, device, data} of busDevices(p)) {
      const spec = C.devices[device.part] || {};
      const sections = busSectionsOf(device);
      const ties = busTiesOf(device);
      const pole = poleOf(device.part) || 'L';
      const pins = (spec.pins || []).map(pinOf);
      for (const pin of pins) {
        const section = sectionOfPin(sections, pin);
        const sectionId = section ? section.id : '';
        const connections = [];
        for (const link of board.links || []) {
          for (const [side, end] of [['a', link.a], ['b', link.b]]) {
            if (end.device === device.id && end.pin === pin) {
              connections.push({source:'Провод ' + link.tag, side, section:link.section,
                material:link.material, conductor:link.conductor, lug:link.lug,
                link:'W ' + link.tag});
            }
          }
        }
        for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
          for (const connection of inlet.connections || []) {
            if (connection.device !== device.id || connection.pin !== pin) continue;
            const core = M.inletCores(board, inlet).find(item => item.name === connection.core);
            connections.push({source:'Ввод ' + inlet.title + ' · ' + connection.core,
              section:core ? core.section : inlet.cable.section,
              material:connection.material || inlet.cable.material || 'copper',
              conductor:connection.conductor, lug:connection.lug,
              link:'Ввод ' + connection.core});
          }
        }
        const limit = data.conductorsPerTerminal;
        let status = connections.length ? 'ok' : 'na';
        const texts = [];
        if (!data.terminalSections) {
          status = 'nodata';
          texts.push('Нет паспортных данных шины ' + (spec.sku || spec.name) + ': совместимость не проверить.');
        } else {
          for (const connection of connections) {
            const result = CN.check(data, {section:connection.section, material:connection.material,
              conductor:connection.conductor, lug:connection.lug, conductors:1});
            if (result.status === 'mismatch' || (result.status === 'nodata' && status === 'ok')) status = result.status;
            if (result.reasons.length) texts.push(connection.link + ': ' + result.reasons.join(' '));
          }
          if (connections.length && limit !== null && limit !== undefined && connections.length > Number(limit)) {
            status = 'mismatch';
            texts.push('На контакт подключено ' + connections.length + ' проводник(ов), допустимо ' + limit + '.');
          }
        }
        const group = section ? (groups.get(board.id + ':' + device.id + ':' + section.id) || []) : [];
        const linked = ties.filter(tie => tie.from.section === sectionId || tie.to.section === sectionId)
          .map(tie => [tie.id, tie.from.section + '→' + tie.to.section, tie.kind === 'busbar' ? 'шина' : 'перемычка',
            tie.confirmed ? 'подтверждена' : 'не подтверждена'].join(' · '));
        rows.push({board:board.designation || board.title, tag:device.tag, sku:spec.sku || '',
          pole, pin, section:sectionId, sectionTitle:section ? section.title : '',
          sections:sections.map(item => item.id + (item.declared ? '' : ' (не заданы)')).join(', '),
          group:group.length ? group.join(' | ') : 'Нет питания', linked, used:connections.length,
          limit:limit === null || limit === undefined ? 'Нет данных' : limit,
          sectionRules:CN.rangesText(data.terminalSections || {}) || 'Нет данных',
          torque:data.torqueRange ? fmt(data.torqueRange[0]) + '–' + fmt(data.torqueRange[1]) + ' Н·м'
            : data.torque ? fmt(data.torque) + ' Н·м' : 'Нет данных',
          strip:data.stripLength ? data.stripLength + ' мм' : 'Нет данных',
          source:data.provenance?.source || '', status,
          text:texts.join(' ') || (connections.length ? 'Проверено.' : 'Контакт свободен.')});
      }
    }
    return rows;
  }

  // Секции шин: явные связи, занятость контактов и группы нейтрали.
  function busSectionIssues(p) {
    const out = [];
    const groups = busGroups(p);
    for (const {board, device} of busDevices(p)) {
      const spec = C.devices[device.part] || {};
      const pins = (spec.pins || []).map(pinOf);
      const sections = busSectionsOf(device);
      const name = board.designation || board.title;
      const used = new Set();
      for (const section of sections) {
        for (const pin of section.pins) {
          if (used.has(pin)) out.push({code:'bus-pin-twice', level:'critical', board:name,
            text:'Контакт ' + pin + ' шины ' + device.tag + ' указан в двух секциях.'});
          used.add(pin);
        }
      }
      if (sections.length && sections.every(section => section.declared)) {
        for (const pin of pins) if (!used.has(pin)) out.push({code:'bus-pin-orphan', level:'warning',
          board:name, text:'Контакт ' + pin + ' шины ' + device.tag + ' не входит ни в одну секцию.'});
      }
      const ties = busTiesOf(device);
      for (const tie of ties) {
        const from = sectionOfPin(sections, tie.from.pin), to = sectionOfPin(sections, tie.to.pin);
        if (!from || !to || from.id !== tie.from.section || to.id !== tie.to.section ||
          !from.pins.includes(tie.from.pin) || !to.pins.includes(tie.to.pin)) {
          out.push({code:'bus-tie-point', level:'critical', board:name,
            text:'Связь ' + tie.id + ' шины ' + device.tag + ' указывает на несуществующий контакт.'});
          continue;
        }
        if (from.id === to.id) out.push({code:'bus-tie-same', level:'warning', board:name,
          text:'Связь ' + tie.id + ' соединяет контакты одной секции ' + from.id + '.'});
        if (!tie.confirmed) out.push({code:'bus-tie-unconfirmed', level:'warning', board:name,
          text:'Связь ' + tie.id + ' секций шины ' + device.tag + ' не подтверждена паспортом.'});
      }
      // Независимые секции не считаются соединёнными без явной связи.
      // Каждая секция со своим питанием — отдельная группа, это не ошибка.
      if (sections.length > 1) {
        const fed = new Set(Object.keys(Object.fromEntries(groups)).filter(key => key.startsWith(board.id + ':' + device.id + ':'))
          .filter(key => (groups.get(key) || []).length).map(key => key.split(':').pop()));
        const tied = new Set();
        for (const tie of ties) { tied.add(tie.from.section); tied.add(tie.to.section); }
        if (fed.size === 1 && tied.size === 0) out.push({code:'bus-sections-single-feed', level:'warning', board:name,
          text:'Секции шины ' + device.tag + ' не связаны, но запитана только одна секция.'});
      }
      // Группы нейтрали: разные УЗО не должны объединяться на одной секции или перемычкой.
      if (poleOf(device.part) === 'N') {
        for (const section of sections) {
          const own = groups.get(board.id + ':' + device.id + ':' + section.id) || [];
          if (own.length > 1) out.push({code:'n-groups-shared', level:'critical', board:name,
            text:'Секция ' + section.id + ' шины ' + device.tag + ' объединяет разные группы УЗО: ' + own.join(' | ') + '.'});
        }
        for (const tie of ties) {
          const a = groups.get(board.id + ':' + device.id + ':' + tie.from.section) || [];
          const b = groups.get(board.id + ':' + device.id + ':' + tie.to.section) || [];
          if (a.length && b.length && a.join('|') !== b.join('|')) out.push({code:'n-groups-tied', level:'critical',
            board:name, text:'Связь ' + tie.id + ' объединяет нейтрали разных групп УЗО: ' + a.join(' | ') + ' и ' + b.join(' | ') + '.'});
        }
      }
    }
    return out;
  }

  // Источник защитной цепи. Без явного подтверждения главный щит не считается источником.
  function protectiveSource(p) {
    const declared = p.protectiveSource && typeof p.protectiveSource === 'object' ? p.protectiveSource : null;
    const main = M.allBoards(p)[0];
    const fallback = (() => {
      const terminal = main.devices.find(device => {
        const spec = C.devices[device.part] || {};
        return spec.kind === 'terminal' && poleOf(device.part) === 'PE';
      });
      return terminal ? {boardId:main.id, deviceId:terminal.id, pin:(C.devices[terminal.part].pins || [])[0] || 'P1'} : null;
    })();
    const point = declared || fallback;
    if (!point) return {declared:false, point:null, valid:false, message:'На главном щите нет клеммника PE.'};
    const {board, device} = deviceOf(p, point.boardId, point.deviceId);
    if (!device) return {declared:!!declared, point, valid:false, message:'Источник защитной цепи не найден в проекте.'};
    if (poleOf(device.part) !== 'PE' || (C.devices[device.part] || {}).kind === 'busbar' && poleOf(device.part) !== 'PE') {
      return {declared:!!declared, point, valid:false, board, device,
        message:'Источник защитной цепи должен быть клеммником или шиной PE.'};
    }
    const confirmed = !!(declared && declared.confirmed === true && declared.source);
    return {declared:!!declared, confirmed, point, valid:true, board, device,
      source:declared?.source || '', checkedAt:declared?.checkedAt || '',
      message:confirmed ? 'Источник подтверждён документом.' :
        'Источник защитной цепи не подтверждён исходными данными: принят клеммник PE главного щита по топологии.'};
  }

  // Защитная цепь: граф аппаратов, соединённых жилами PE или PEN.
  function peGraph(p) {
    const parent = new Map();
    const find = id => {
      if (!parent.has(id)) parent.set(id, id);
      let root = id;
      while (parent.get(root) !== root) root = parent.get(root);
      while (parent.get(id) !== root) { const next = parent.get(id); parent.set(id, root); id = next; }
      return root;
    };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    const node = endpoint => endpoint.board + ':' + endpoint.device;
    for (const link of p.boardLinks || []) {
      for (const core of link.cores || []) {
        if (!PROTECTIVE.includes(core.name)) continue;
        const from = core.from || link.from;
        const to = core.to || link.to;
        union(node(from), node(to));
      }
    }
    // Жилы вводов: PE/PEN внутри щита связывают контакт с клеммником.
    for (const board of M.allBoards(p)) {
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        for (const connection of inlet.connections || []) {
          if (!PROTECTIVE.includes(connection.core)) continue;
          union(board.id + ':' + connection.device, board.id + ':' + connection.device);
        }
      }
    }
    const peTerminals = board => board.devices.filter(device => {
      const spec = C.devices[device.part] || {};
      return spec.kind === 'terminal' && /PE/.test(String(spec.name)) && !/PEN/.test(String(spec.name));
    });
    const issues = [];
    const system = systemOf(p);
    if (!system) {
      issues.push({code:'earthing-missing', level:'critical', board:'', link:'',
        text:'Система заземления проекта не указана: проверить N, PE и PEN нельзя.'});
      return {issues, connected:false, components:0};
    }
    const protective = protectiveSource(p);
    if (!protective.valid) issues.push({code:'pe-source-invalid', level:'critical', board:'', link:'',
      text:protective.message});
    if (protective.valid && !protective.confirmed) issues.push({code:'pe-source-unconfirmed', level:'warning',
      board:protective.board?.designation || '', link:'',
      text:protective.message});
    const root = protective.valid && protective.device
      ? node({board:protective.board.id, device:protective.device.id}) : null;
    const rootFind = root ? find(root) : null;
    let reachable = 0;
    let terminalMissing = false;
    for (const board of M.allBoards(p)) {
      const terminals = peTerminals(board);
      if (!terminals.length && system !== 'TN-C') {
        terminalMissing = true;
        issues.push({code:'pe-terminal-missing', level:'critical', board:board.designation || board.title,
          link:'', text:'В щите нет клеммника или шины PE для защитного проводника.'});
        continue;
      }
      if (!terminals.length) continue;
      const id = node({board:board.id, device:terminals[0].id});
      if (rootFind !== null && find(id) === rootFind) reachable++;
      else issues.push({code:'pe-break', level:'critical', board:board.designation || board.title,
        link:'', text:'Защитная цепь PE не связана с главным щитом: проверьте жилу PE межщитового кабеля.'});
      // PE на фазных контактах.
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        for (const connection of inlet.connections || []) {
          if (!['PE','PEN'].includes(connection.core)) continue;
          const device = board.devices.find(item => item.id === connection.device);
          if (!device) continue;
          if (SWITCHING.includes((C.devices[device.part] || {}).kind)) {
            issues.push({code:'pe-on-switch', level:'critical', board:board.designation || board.title,
              link:'Ввод ' + connection.core, pin:connection.pin, tag:device.tag,
              text:'Защитная жила ' + connection.core + ' подключена к коммутационному аппарату ' + device.tag + '.'});
          }
        }
      }
    }
    // Ошибочное объединение N и PE в одной клемме или на одном контакте.
    for (const board of M.allBoards(p)) {
      const byPin = new Map();
      const add = (device, pin, core, source) => {
        const key = device + ':' + pin;
        if (!byPin.has(key)) byPin.set(key, []);
        byPin.get(key).push({core, source});
      };
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        for (const connection of inlet.connections || []) add(connection.device, connection.pin, connection.core, 'Ввод');
      }
      for (const link of board.links || []) {
        for (const [end, name] of [[link.a, link.phase], [link.b, link.phase]]) {
          if (name) add(end.device, end.pin, name, 'Провод ' + link.tag);
        }
      }
      for (const [key, list] of byPin) {
        const cores = new Set(list.map(item => item.core));
        if (cores.has('N') && cores.has('PE')) {
          issues.push({code:'n-pe-bond', level:'critical', board:board.designation || board.title,
            link:list.map(item => item.source).join(', '), pin:key.split(':')[1],
            text:'N и PE подключены к одному контакту ' + key.split(':')[1] + '.'});
        }
      }
    }
    const allBoards = M.allBoards(p).length;
    const broken = issues.some(item => item.code === 'pe-break');
    const sources = Array.isArray(p.sources) ? p.sources : [];
    if (sources.length > 1) {
      const components = new Set([...parent.keys()].map(find)).size;
      issues.push({code:'multi-source', level:components > 1 ? 'critical' : 'warning', board:'', link:'',
        text:'В проекте ' + sources.length + ' источника(ов): ' +
          sources.map(item => item.title || item.id).join(', ') + '. ' +
          (components > 1 ? 'Защитные цепи источников не связаны: ' + components + ' компонент(ов).'
            : 'Защитные цепи сведены в одну сеть.')});
    }
    return {issues, connected:rootFind !== null && !terminalMissing && !broken && reachable === allBoards,
      sourceConfirmed:protective.confirmed, source:protective,
      reachable, components:new Set([...parent.keys()].map(find)).size};
  }

  // Связь выбранной системы с составом жил каждого кабеля.
  function systemChecks(p) {
    const system = systemOf(p);
    if (!system) return [{code:'earthing-missing', level:'critical', text:'Система заземления не указана.',
      source:''}];
    const out = [];
    const info = SYSTEMS[system];
    for (const link of p.boardLinks || []) {
      const required = requiredCores(system, link.phases);
      const present = new Set((link.cores || []).map(core => core.name));
      if (!link.cores) {
        out.push({code:'link-cores-undefined', level:'critical', board:'', link:link.tag,
          text:'Кабель ' + link.tag + ': жилы не определены. Состав для системы ' + system +
            ': ' + required.join(', ') + '.', source:info.source});
        continue;
      }
      if (system === 'TN-C') {
        if (present.has('N') || present.has('PE')) {
          out.push({code:'tnc-separate', level:'critical', link:link.tag,
            text:'Кабель ' + link.tag + ': в системе TN-C N и PE не разделяют, применяется PEN.', source:info.source});
        }
      } else if (!present.has('PE') && !(system === 'TN-C-S' && present.has('PEN'))) {
        out.push({code:'pe-missing', level:'critical', link:link.tag,
          text:'Кабель ' + link.tag + ': нет защитной жилы ' + protectiveCore(system) + '.', source:info.source});
      }
      if (system === 'TN-S' && present.has('PEN')) {
        out.push({code:'tns-pen', level:'critical', link:link.tag,
          text:'Кабель ' + link.tag + ': PEN не применяется в системе TN-S.', source:info.source});
      }
      // N и PEN в одном кабеле дают второй путь рабочего нуля.
      if (present.has('N') && present.has('PEN')) {
        out.push({code:'link-n-pen-duplicate', level:'critical', board:'', link:link.tag,
          text:'Кабель ' + link.tag + ': N и PEN в одном кабеле. До разделения PEN идёт только PEN, после разделения — N и PE.',
          source:info.source});
      }
    }
    // PEN после точки разделения: защитный и рабочий проводники уже разделены.
    const split = p.penSplit && typeof p.penSplit === 'object' ? p.penSplit : null;
    const splitBoard = split && split.at ? (split.at.boardId || split.at.board) : null;
    if (splitBoard) {
      for (const link of p.boardLinks || []) {
        const target = link.to && link.to.board;
        if (!target || target === splitBoard) continue;
        if (!(link.cores || []).some(core => core.name === 'PEN')) continue;
        out.push({code:'pen-after-split', level:'critical', board:'', link:link.tag,
          text:'Кабель ' + link.tag + ': PEN приходит в щит после точки разделения. Дальше идут N и PE раздельно.',
          source:info.source});
      }
    }
    return out;
  }

  // Точка разделения PEN: создаётся только пользователем, автоматически не назначается.
  function penSplitIssues(p) {
    const out = [];
    const system = systemOf(p);
    const split = p.penSplit && typeof p.penSplit === 'object' ? p.penSplit : null;
    if (!split) {
      if (system === 'TN-C-S') out.push({code:'pen-split-missing', level:'warning', board:'',
        text:'В системе TN-C-S точка разделения PEN не задана. Разделение не создаётся автоматически.'});
      return out;
    }
    if (!system) {
      out.push({code:'pen-split-system', level:'critical', board:'',
        text:'Точка разделения PEN есть, но система заземления не указана.'});
      return out;
    }
    if (system !== 'TN-C-S') out.push({code:'pen-split-system', level:'critical', board:'',
      text:'Разделение PEN применимо в TN-C-S. Выбрана система ' + system + '.'});
    const at = split.at || {};
    const {board, device} = deviceOf(p, at.boardId || at.board, at.deviceId || at.device);
    if (!board || !device) {
      out.push({code:'pen-split-point', level:'critical', board:'',
        text:'Точка разделения PEN не найдена в проекте.'});
      return out;
    }
    const name = board.designation || board.title;
    const pins = (C.devices[device.part] || {}).pins || [];
    if (poleOf(device.part) !== 'PE') out.push({code:'pen-split-point', level:'critical', board:name,
      text:'Точка разделения PEN должна быть на клеммнике или шине PE, а не на ' + device.tag + '.'});
    if (pins.length && !pins.includes(pinOf(at.pin))) out.push({code:'pen-split-point', level:'critical', board:name,
      text:'У аппарата ' + device.tag + ' нет контакта ' + pinOf(at.pin) + ' для разделения PEN.'});
    const link = (p.boardLinks || []).find(item => item.id === split.linkId);
    const incoming = link ? (link.cores || []).find(core => core.name === 'PEN' &&
      (core.to || link.to).board === board.id && (core.to || link.to).device === device.id &&
      pinOf((core.to || link.to).pin) === pinOf(at.pin)) : null;
    const inletFeed = (board.inlets || (board.inlet ? [board.inlet] : [])).some(inlet =>
      (inlet.connections || []).some(connection => connection.core === 'PEN' &&
        connection.device === device.id && pinOf(connection.pin) === pinOf(at.pin)));
    if (!incoming && !inletFeed) {
      const any = (p.boardLinks || []).some(item => (item.cores || []).some(core => core.name === 'PEN' &&
        (core.to || item.to).board === board.id));
      out.push({code:'pen-split-input', level:'critical', board:name,
        text:any ? 'Входящий PEN не заканчивается в указанной точке разделения.' :
          'К точке разделения не подходит жила PEN.'});
    }
    const bar = (key, pole, required) => {
      const point = split[key];
      if (!point) { if (required) out.push({code:'pen-split-' + key, level:'warning', board:name,
        text:'После разделения PEN не указана шина ' + pole + '.'}); return; }
      const found = deviceOf(p, point.boardId || point.board || board.id, point.deviceId || point.device);
      if (!found.device) { out.push({code:'pen-split-' + key, level:'critical', board:name,
        text:'Шина ' + pole + ' после разделения не найдена.'}); return; }
      if (poleOf(found.device.part) !== pole) out.push({code:'pen-split-' + key, level:'critical', board:name,
        text:'Узел ' + found.device.tag + ' должен быть шиной или клеммником ' + pole + '.'});
    };
    bar('nBar', 'N', true);
    bar('peBar', 'PE', false);
    // Разделение PEN выполняют в одном щите: шина N должна быть там же.
    for (const key of ['nBar', 'peBar']) {
      const point = split[key];
      if (!point) continue;
      const pointBoard = point.boardId || point.board;
      if (pointBoard && pointBoard !== board.id) out.push({code:'pen-split-board', level:'critical', board:name,
        text:'Шина ' + (key === 'nBar' ? 'N' : 'PE') + ' после разделения PEN должна быть в том же щите ' + name + '.'});
    }
    if (!split.declaredBy || !split.source) out.push({code:'pen-split-unconfirmed', level:'warning', board:name,
      text:'Точка разделения PEN не подтверждена: укажите исполнителя и нормативный источник.'});
    // Повторное объединение N и PE после разделения запрещено.
    for (const item of M.allBoards(p)) {
      for (const link of item.links || []) {
        const poleA = poleOf((item.devices.find(device => device.id === link.a.device) || {}).part || '');
        const poleB = poleOf((item.devices.find(device => device.id === link.b.device) || {}).part || '');
        const pair = [poleA, poleB].sort().join('+');
        if (pair === 'N+PE') out.push({code:'n-pe-rebond', level:'critical',
          board:item.designation || item.title,
          text:'Шины N и PE объединены проводом ' + link.tag + ' после разделения PEN.'});
      }
      for (const bus of item.devices) {
        if ((C.devices[bus.part] || {}).kind !== 'busbar' || poleOf(bus.part) !== 'N') continue;
        for (const tie of busTiesOf(bus)) {
          const a = sectionOfPin(busSectionsOf(bus), tie.from.pin);
          const b = sectionOfPin(busSectionsOf(bus), tie.to.pin);
          if (!a || !b) continue;
          if (tie.kind === 'busbar' && !tie.confirmed) out.push({code:'n-pe-rebond', level:'critical',
            board:item.designation || item.title,
            text:'Связь ' + tie.id + ' не подтверждена как изолирующая: возможное объединение N и PE.'});
        }
      }
    }
    return out;
  }

  // Полная проверка модели. ready требует и паспортной готовности.
  function verdict(p) {
    const issues = [];
    const push = (item, level) => issues.push({level:level || item.level || 'critical', ...item});
    for (const item of linkCoreRows(p)) {
      if (item.status === 'mismatch') push({code:'core-mismatch', link:item.linkId, core:item.core,
        board:item.from, text:'Жила ' + item.core + ' кабеля ' + item.tag + ': ' + item.text});
      if (item.status === 'nodata' && item.core !== '—') push({code:'core-nodata', link:item.linkId,
        core:item.core, board:item.from, text:'Жила ' + item.core + ' кабеля ' + item.tag + ': ' + item.text});
      if (item.core === '—') push({code:'link-cores-undefined', link:item.linkId, board:'', text:item.text});
    }
    for (const item of busRows(p)) {
      if (item.status === 'mismatch') push({code:'bus-mismatch', board:item.board, pin:item.pin,
        text:'Шина ' + item.tag + ' · контакт ' + item.pin + ': ' + item.text});
      if (item.status === 'nodata') push({code:'bus-nodata', level:'warning', board:item.board,
        pin:item.pin, text:'Шина ' + item.tag + ' · контакт ' + item.pin + ': ' + item.text});
    }
    for (const item of busSectionIssues(p)) push(item);
    for (const item of penSplitIssues(p)) push(item);
    for (const board of M.allBoards(p)) {
      for (const device of board.devices) {
        if (device.enabled === false || device.disabled === true) {
          push({code:'device-disabled', level:'warning', board:board.designation || board.title,
            text:'Аппарат ' + device.tag + ' отключён в модели. Его контакты не считаются в работе.'});
        }
      }
    }
    for (const item of systemChecks(p)) push(item);
    const pe = peGraph(p);
    for (const item of pe.issues) push(item);
    const readiness = M.mountReadiness(p);
    for (const item of readiness.missing) push({code:'passport-missing', level:'warning',
      board:item.board, text:item.tag + (item.sku ? ' (' + item.sku + ')' : '') + ': ' + item.missing.join(', ')});
    for (const item of readiness.terminals) push({code:'terminal', level:'critical', board:item.board,
      link:item.link, text:item.link + ' · ' + item.tag + ' · ' + item.pin + ': ' + CN.textOf(item)});
    for (const item of M.protectiveFaults(p)) push({code:'protective-fault', level:'critical',
      board:item.boardTitle, text:item.tag + ' · ' + item.pin + ': ' + item.core + ' на коммутационном аппарате.'});
    // Ошибки блокируют готовность; недостаток паспортных полей — тоже.
    return {ready:issues.length === 0 && pe.sourceConfirmed, issues,
      critical:issues.filter(item => item.level === 'critical').length,
      warning:issues.filter(item => item.level !== 'critical').length,
      peConnected:pe.connected, peSourceConfirmed:pe.sourceConfirmed,
      sources:(Array.isArray(p.sources) ? p.sources : []).length};
  }

  function summary(p) {
    const system = systemOf(p);
    return {system, systemName:system ? SYSTEMS[system].name : 'Не определена',
      source:system ? SYSTEMS[system].source : '',
      rule:system ? SYSTEMS[system].rule : '',
      boards:M.allBoards(p).length, links:(p.boardLinks || []).length,
      coreRows:linkCoreRows(p).length, buses:busDevices(p).length,
      verdict:verdict(p)};
  }

  return Object.freeze({requiredCores, allowedCores, systemOf, systemInfo, linkCoreRows,
    busDevices, busRows, busSectionsOf, busTiesOf, busSectionIssues, busGroups, poleOf,
    peGraph, protectiveSource, penSplitIssues, systemChecks, verdict, summary, endpointLabel,
    PROTECTIVE, SWITCHING, CORE_COLOR, fmt});
})();

if (typeof module !== 'undefined') module.exports = StudioNetwork;
