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

  function deviceOf(p, boardId, deviceId) {
    const board = M.allBoards(p).find(item => item.id === boardId);
    if (!board) return {board:null, device:null};
    return {board, device:board.devices.find(item => item.id === deviceId) || null};
  }

  function endpointLabel(p, endpoint) {
    if (!endpoint) return 'не указан';
    const {board, device} = deviceOf(p, endpoint.board, endpoint.device);
    if (!device) return 'не найден';
    return (board.designation || board.title) + ' · ' + device.tag + ' · ' + endpoint.pin;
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
          status, text, form:worst.form,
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
    for (const {board, device, data} of busDevices(p)) {
      const spec = C.devices[device.part] || {};
      const pins = spec.pins || [];
      const pole = /PE/.test(String(spec.name)) ? 'PE' : /PEN/.test(String(spec.name)) ? 'PEN'
        : /N/.test(String(spec.name)) ? 'N' : 'L';
      for (const pin of pins) {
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
        rows.push({board:board.designation || board.title, tag:device.tag, sku:spec.sku || '',
          pole, pin, used:connections.length,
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
    const source = p;
    const sourceTerminals = peTerminals(source);
    if (!sourceTerminals.length) {
      issues.push({code:'pe-terminal-missing', level:'critical', board:source.designation || source.title,
        link:'', text:'На главном щите нет клеммника или шины PE.'});
    }
    const root = sourceTerminals.length ? node({board:source.id, device:sourceTerminals[0].id}) : null;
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
    return {issues, connected:rootFind !== null && !terminalMissing && !broken && reachable === allBoards,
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
    return {ready:issues.length === 0, issues,
      critical:issues.filter(item => item.level === 'critical').length,
      warning:issues.filter(item => item.level !== 'critical').length,
      peConnected:pe.connected};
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
    busDevices, busRows, peGraph, systemChecks, verdict, summary, endpointLabel, PROTECTIVE,
    SWITCHING, CORE_COLOR, fmt});
})();

if (typeof module !== 'undefined') module.exports = StudioNetwork;
