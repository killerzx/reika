'use strict';

const Studio = (() => {
  const catalog = typeof module === 'undefined' ? StudioCatalog : require('./catalog.js');
const H = typeof module === 'undefined' ? StudioHardware : require('./hardware.js');
  const CN = typeof module === 'undefined' ? StudioConnections : require('./connections.js');
  const limits = {rows:12, slots:36, links:2000};
  const phases = Object.freeze(['L1','L2','L3','N','PE']);
  const supplyNames = Object.freeze({230:'Однофазная · 230 В',400:'Трёхфазная · 400 В'});
  // Старые файлы хранят 220 и 380 В. При загрузке значение приводится к номиналу 230/400 В.
  const supplyAlias = Object.freeze({220:230,230:230,380:400,400:400});
  const supplyPhases = Object.freeze({230:Object.freeze(['L','L1','N','PE']),400:Object.freeze(['L1','L2','L3','N','PE'])});
  const allPhases = Object.freeze(['L','L1','L2','L3','N','PE']);
  const inletSides = Object.freeze(['top','bottom','left','right']);
  // Системы заземления и состав жил. Нормативная основа — IEC 60364-1, 312.2.
  // «Не определена» — отсутствие поля, а не отдельная система.
  const earthing = Object.freeze({
    'TN-S': {name:'TN-S', cores:{230:['L','N','PE'],400:['L1','L2','L3','N','PE']},
      source:'IEC 60364-1, 312.2.1', pe:true, pen:false,
      rule:'N и PE разделены на всём пути. PEN не применяется.'},
    'TN-C': {name:'TN-C', cores:{230:['L','PEN'],400:['L1','L2','L3','PEN']},
      source:'IEC 60364-1, 312.2.2', pe:false, pen:true,
      rule:'Функции N и PE совмещены в PEN. Отдельный PE не применяется.'},
    'TN-C-S': {name:'TN-C-S', cores:{230:['L','N','PE'],400:['L1','L2','L3','N','PE']},
      source:'IEC 60364-1, 312.2.3', pe:true, pen:true,
      rule:'PEN разделён на N и PE. Точка разделения должна быть указана в проекте.'},
    'TT': {name:'TT', cores:{230:['L','N','PE'],400:['L1','L2','L3','N','PE']},
      source:'IEC 60364-1, 312.2.5', pe:true, pen:false,
      rule:'PE присоединён к местному заземлителю. N и PE разделены.'},
    'IT': {name:'IT', cores:{230:['L','N','PE'],400:['L1','L2','L3','N','PE']},
      source:'IEC 60364-1, 312.2.4', pe:true, pen:false,
      rule:'Нейтраль изолирована или заземлена через большое сопротивление.'},
  });
  const coreNameList = Object.freeze(['L','L1','L2','L3','N','PE','PEN']);
  // Явное поле проекта. Пустое значение означает «не определена».
  function earthingSystemOf(raw) {
    if (raw === undefined || raw === null || raw === '') return undefined;
    const value = String(raw);
    if (!Object.hasOwn(earthing, value)) throw Error('Система заземления: TN-S, TN-C, TN-C-S, TT или IT.');
    return value;
  }
  // Цвета жил по ПУЭ 1.1.29 и ГОСТ 33542: L1 коричневый, L2 чёрный, L3 серый, N синий, PE жёлто-зелёный.
  const coreColors = Object.freeze({L:'#8a5a3b',L1:'#8a5a3b',L2:'#232323',L3:'#6e6e6e',N:'#2879cd',PE:'#2f8f3d',PEN:'#2f8f3d'});
  const coreNames = Object.freeze({L:'L',L1:'L1',L2:'L2',L3:'L3',N:'N',PE:'PE',PEN:'PEN'});
  const wireMaterials = Object.freeze({copper:'Медь', aluminium:'Алюминий'});
  const wireLugs = Object.freeze({none:'Без наконечника', tulip:'Ножевой', tube:'НШВИ (трубчатый)',
    dual:'Двойной НШВИ на два проводника', ring:'Кольцевой', fork:'Вилка'});
  const layingMethods = Object.freeze({conduit:'Труба', duct:'Кабельный канал', tray:'Лоток', wall:'Открыто по стене', ground:'В земле'});
  const calcModes = Object.freeze({auto:'Автоматический', manual:'Ручной'});
  const cableMarks = Object.freeze(['ВВГнг(А)-LS','ВВГнг(А)-FRLS','ВВГнг(А)-LSLTx','NYM','ПВС']);
  const wireColors = Object.freeze({blue:'#2879cd',red:'#ca3f52',green:'#218165',gray:'#596875',orange:'#bf6b20',purple:'#815ac2'});
  const geometry = {left:100, top:125, pitch:24, stride:103, height:62};
  const own = (obj,key) => typeof key === 'string' && Object.hasOwn(obj,key);
  const text = (value,limit) => typeof value === 'string' && !!value.trim() && value.length <= limit;
  const empty = (title='Новый щит') => ({version:2,title, enclosure:null,rows:[12,12,12],devices:[],links:[]});

  function rowsOf(project) {
    const {rows,enclosure} = project;
    if (!Array.isArray(rows) || !rows.length || rows.length > limits.rows ||
        !rows.every(n => Number.isInteger(n) && n > 0 && n <= limits.slots)) throw Error('Укажите 1–12 реек по 1–36 мест.');
    if (enclosure !== null && (!own(catalog.enclosures,enclosure) ||
        catalog.enclosures[enclosure].rows.join() !== rows.join())) throw Error('Рейки не соответствуют выбранному корпусу.');
    return [...rows];
  }

  // Это отметка на компоновке, а не электрическая связь или подбор шины.
  function supportsCombPlan(part) {
    return ['breaker','rcd','rcbo'].includes(part?.kind) && part.busbar === true;
  }

  function devicesOf(devices,rows) {
    if (!Array.isArray(devices) || devices.length > limits.rows * limits.slots) throw Error('Некорректный список аппаратов.');
    const occupied = rows.map(n => Array(n).fill(false));
    const ids = new Set(), tags = new Set();
    return devices.map(device => {
      if (!device) throw Error('Некорректный аппарат.');
      const {id,part,row,slot,tag,label,phase} = device;
      if (!text(id,80) || ids.has(id) || !own(catalog.devices,part)) throw Error('Неизвестный аппарат или повторный ID.');
      if (phase !== undefined && !allPhases.includes(phase)) throw Error('Фаза аппарата: L1, L2, L3, N или PE.');
      if (!text(tag,24) || tags.has(tag.trim()) || !text(label,80)) throw Error('Проверьте название и уникальность маркировки аппарата.');
      const width = catalog.devices[part].width;
      if (!Number.isInteger(row) || !Number.isInteger(slot) || row < 0 || slot < 0 ||
          row >= rows.length || slot + width > rows[row]) throw Error('Аппарат выходит за границы рейки.');
      for (let i=slot;i<slot+width;i++) {
        if (occupied[row][i]) throw Error('Аппараты пересекаются.');
        occupied[row][i] = true;
      }
      const terminals = terminalsOf(device, catalog.devices[part]);
      const mm = placementOf(device.mm);
      const busSections = busSectionsOf(device, catalog.devices[part]);
      const busTies = busTiesOf(device, catalog.devices[part], busSections);
      ids.add(id);
      tags.add(tag.trim());
      return {id,part,row,slot,tag:tag.trim(),label:label.trim(),
        ...(mm?{mm}:{}),
        ...(phase===undefined?{}:{phase}),
        ...(terminals===undefined?{}:{terminals}),
        ...(busSections===undefined?{}:{busSections}),
        ...(busTies===undefined?{}:{busTies}),
        ...(device.combPlanned===true&&supportsCombPlan(catalog.devices[part])?{combPlanned:true}:{}),
        ...(device.enabled===false?{enabled:false}:{})};
    });
  }

  // Физическое положение аппарата в миллиметрах. Если его нет, оно считается
  // по рейке и месту в ряду: у файлов прежних версий координат не было.
  function placementOf(raw) {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Физическое положение аппарата указано неверно.');
    const num = (value, min, max, fallback) => {
      const number = Number(value);
      return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback;
    };
    const rotation = [0,90,180,270].includes(raw.rotation) ? raw.rotation : 0;
    return {x:num(raw.x,0,5000,20), y:num(raw.y,0,5000,80),
      w:num(raw.w,5,3000,17.5), h:num(raw.h,5,3000,90), rotation};
  }

  // Секции шины задаются явно. Без поля все контакты остаются одной секцией.
  function busSectionsOf(device, part) {
    const raw = device.busSections;
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw) || !raw.length || raw.length > 16) throw Error('Секции шины: от 1 до 16.');
    const pins = new Set(part.pins || []);
    const seen = new Set();
    return raw.map((section, index) => {
      if (!section || typeof section !== 'object') throw Error('Некорректная секция шины.');
      const id = text(section.id, 16) ? section.id.trim() : 'S' + (index + 1);
      if (seen.has(id)) throw Error('Повторный ID секции шины ' + id + '.');
      seen.add(id);
      if (!Array.isArray(section.pins) || !section.pins.length) throw Error('В секции ' + id + ' нет контактов.');
      const list = section.pins.map(pin => {
        if (!pins.has(pin)) throw Error('Контакт ' + pin + ' не найден на шине.');
        return pin;
      });
      return {id, ...(text(section.title, 40) ? {title:section.title.trim()} : {}), pins:list};
    });
  }

  // Явные связи секций: перемычка или штатная шина. Автоматически не создаются.
  function busTiesOf(device, part, sections) {
    const raw = device.busTies;
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw) || raw.length > 16) throw Error('Связи секций шины: не более 16.');
    const list = sections || [{id:'S1', pins:part.pins || []}];
    const point = (ref, key) => {
      if (!ref || typeof ref !== 'object') throw Error('Связь секций: укажите секцию и контакт ' + key + '.');
      const section = list.find(item => item.id === ref.section);
      if (!section) throw Error('Связь секций: секция ' + ref.section + ' не найдена.');
      if (!section.pins.includes(ref.pin)) throw Error('Связь секций: контакт ' + ref.pin + ' не входит в ' + ref.section + '.');
      return {section:ref.section, pin:ref.pin};
    };
    return raw.map((tie, index) => {
      if (!tie || typeof tie !== 'object') throw Error('Некорректная связь секций.');
      const id = text(tie.id, 16) ? tie.id.trim() : 'T' + (index + 1);
      return {id, from:point(tie.from, 'from'), to:point(tie.to, 'to'),
        ...(tie.kind === 'busbar' ? {kind:'busbar'} : {}),
        ...(text(tie.sku, 40) ? {sku:tie.sku.trim()} : {}),
        ...(text(tie.source, 300) ? {source:tie.source.trim()} : {}),
        ...(tie.confirmed === true ? {confirmed:true} : {})};
    });
  }

  // Паспортная карта заполняется проектировщиком по документу производителя.
  // Пустая карта означает, что данные клемм не подтверждены и остаются условными.
  function terminalsOf(device, part) {
    const raw = device.terminals;
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw) || raw.length > part.pins.length) throw Error('Некорректная паспортная карта клемм.');
    const seen = new Set();
    return raw.map(entry=>{
      if (!entry || !part.pins.includes(entry.pin) || seen.has(entry.pin)) {
        throw Error('Порт паспортной карты не соответствует аппарату.');
      }
      seen.add(entry.pin);
      const terminal = {pin:entry.pin};
      for (const [key,limit] of [['label',24],['purpose',40],['section',12],['torque',12]]) {
        const value = entry[key];
        if (value === undefined) continue;
        if (typeof value !== 'string' || value.length > limit) throw Error('Проверьте поля паспортной карты клемм.');
        if (value.trim()) terminal[key] = value.trim();
      }
      return terminal;
    });
  }

  function terminalRows(p) {
    return p.devices.flatMap(device=>{
      const part = catalog.devices[device.part];
      return part.pins.map(pin=>{
        const terminal = terminals(device,pin);
        return [device.tag,[part.brand,part.sku].filter(Boolean).join(' ')||part.name,pin,
          terminal.label||'',terminal.purpose||'',terminal.section||'',terminal.torque||'',
          Object.keys(terminal).length>1?'Заполнено':'Не заполнено'];
      });
    });
  }

  function terminals(device,pin) {
    return (device.terminals||[]).find(entry=>entry.pin===pin) || {pin};
  }

  function setTerminal(p,id,pin,patch) {
    const device = p.devices.find(d=>d.id===id);
    if (!device) throw Error('Аппарат не найден.');
    if (!catalog.devices[device.part].pins.includes(pin)) throw Error('Неизвестный порт аппарата.');
    const current = (device.terminals||[]).filter(entry=>entry.pin!==pin);
    const next = {...terminals(device,pin),...patch,pin};
    const filled = ['label','purpose','section','torque'].some(key=>typeof next[key]==='string'&&next[key].trim());
    return validate({...p,devices:p.devices.map(d=>d.id===id?{...d,terminals:[...current,...(filled?[next]:[])]}:d)});
  }

  function linksOf(links,devices) {
    if (!Array.isArray(links) || links.length > limits.links) throw Error('Некорректный список соединений.');
    const byId = new Map(devices.map(d => [d.id,d]));
    const ids = new Set(), tags = new Set(), pairs = new Set();
    function endpoint(value) {
      const device = byId.get(value?.device);
      if (!device || !catalog.devices[device.part].pins.includes(value.pin)) throw Error('Неизвестный порт аппарата.');
      return {device:device.id,pin:value.pin};
    }
    return links.map(link => {
      if (!text(link?.id,80) || ids.has(link.id) || !text(link.tag,24) || tags.has(link.tag.trim())) {
        throw Error('Проверьте ID и маркировку соединения.');
      }
      const a = endpoint(link.a), b = endpoint(link.b);
      const keyA = JSON.stringify([a.device,a.pin]), keyB = JSON.stringify([b.device,b.pin]);
      if (keyA === keyB) throw Error('Выберите два разные порта.');
      const pair = JSON.stringify([keyA,keyB].sort());
      if (pairs.has(pair)) throw Error('Соединение уже существует.');
      pairs.add(pair);
      ids.add(link.id);
      tags.add(link.tag.trim());
      const {color,via,section,phase,mark,material,cores,length,lug,laying,calcMode,locked,route,routeLocked,sectionLocked,conductor}=link;
      const physical = route === undefined ? undefined : (()=>{
        if (!Array.isArray(route) || route.length > 64) throw Error('Трасса проводника: до 64 точек.');
        return route.map(point=>{
          if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
              point.x < 0 || point.y < 0 || point.x > 5000 || point.y > 5000) throw Error('Точка трассы вне корпуса.');
          return {x:Math.round(point.x), y:Math.round(point.y)};
        });
      })();
      if (routeLocked !== undefined && typeof routeLocked !== 'boolean') throw Error('Признак фиксации маршрута указан неверно.');
      if (sectionLocked !== undefined && typeof sectionLocked !== 'boolean') throw Error('Признак фиксации сечения указан неверно.');
      if(phase!==undefined&&!allPhases.includes(phase)) throw Error('Фаза проводника: L1, L2, L3, N, PE или PEN.');
      if(section!==undefined&&(!Number.isFinite(section)||section<0.14||section>300)) throw Error('Сечение должно быть от 0,14 до 300 мм².');
      if(color!==undefined&&!own(wireColors,color)) throw Error('Неизвестный цвет провода.');
      if(mark!==undefined&&!text(mark,40)) throw Error('Марка провода — до 40 символов.');
      if(material!==undefined&&!own(wireMaterials,material)) throw Error('Материал проводника: медь или алюминий.');
      if(cores!==undefined&&(!Number.isInteger(cores)||cores<1||cores>5)) throw Error('Число жил провода: от 1 до 5.');
      if(length!==undefined&&(!Number.isFinite(length)||length<0.01||length>500)) throw Error('Длина проводника: от 0,01 до 500 м.');
      if(lug!==undefined&&!own(wireLugs,lug)) throw Error('Неизвестный тип наконечника.');
      if(conductor!==undefined&&!Object.hasOwn({rigid:1,flexible:1},conductor)) throw Error('Тип жилы: жёсткая или гибкая.');
      if(laying!==undefined&&!own(layingMethods,laying)) throw Error('Неизвестный способ прокладки.');
      if(calcMode!==undefined&&!own(calcModes,calcMode)) throw Error('Режим расчёта сечения: автоматический или ручной.');
      if(locked!==undefined&&typeof locked!=='boolean') throw Error('Признак блокировки проводника указан неверно.');
      if(via!==undefined&&(!Array.isArray(via)||via.length>16||via.some(pt=>!pt||
          ![pt.x,pt.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1600)))) throw Error('Некорректные точки трассы.');
      return {id:link.id,tag:link.tag.trim(),a,b,...(section===undefined?{}:{section}),...(color===undefined?{}:{color}),
        ...(phase===undefined?{}:{phase}),...(mark===undefined?{}:{mark:mark.trim()}),
        ...(material===undefined?{}:{material}),...(cores===undefined?{}:{cores}),
        ...(length===undefined?{}:{length}),...(lug===undefined?{}:{lug}),...(laying===undefined?{}:{laying}),
        ...(conductor===undefined?{}:{conductor}),
        ...(calcMode===undefined?{}:{calcMode}),...(locked===undefined?{}:{locked}),
        ...(physical===undefined?{}:{route:physical}),
        ...(routeLocked===true?{routeLocked:true}:{}),
        ...(sectionLocked===true?{sectionLocked:true}:{}),
        ...(via===undefined?{}:{via:via.map(({x,y})=>({x,y}))})};
    });
  }

  // Положение подписей проводников на схеме: ручной сдвиг и замок.
  // Неизвестные ID отбрасываются, координаты ограничены разумными пределами.
  function wireLabelsOf(raw, links) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Подписи проводников указаны неверно.');
    const ids = new Set((links || []).map(link => link.id));
    const out = {};
    for (const [id, item] of Object.entries(raw)) {
      if (!ids.has(id) || !item || typeof item !== 'object' || Array.isArray(item)) continue;
      const dx = Number(item.dx), dy = Number(item.dy);
      out[id] = {
        dx:Number.isFinite(dx) ? Math.max(-500, Math.min(500, Math.round(dx))) : 0,
        dy:Number.isFinite(dy) ? Math.max(-500, Math.min(500, Math.round(dy))) : 0,
        locked:item.locked === true,
      };
    }
    return Object.keys(out).length ? out : undefined;
  }

  // Ручная маркировка проводников. Автоматическая маркировка — tag проводника;
  // ручная сохраняется при пересчёте, повторные обозначения видны проверкой.
  function wireMarksOf(raw, links) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Ручная маркировка проводников указана неверно.');
    const ids = new Set((links || []).map(link => link.id));
    const out = {};
    for (const [id, value] of Object.entries(raw)) {
      if (!ids.has(id)) continue;
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 24) {
        throw Error('Маркировка проводника — до 24 символов.');
      }
      out[id] = value.trim();
    }
    return Object.keys(out).length ? out : undefined;
  }

  function setWireMark(p, boardId, linkId, mark) {
    return withBoard(p, boardId, board => {
      if (!(board.links || []).some(link => link.id === linkId)) throw Error('Провод не найден.');
      const marks = {...(board.wireMarks || {})};
      if (mark === undefined || mark === null || String(mark).trim() === '') delete marks[linkId];
      else marks[linkId] = String(mark).trim();
      return {...board, ...(Object.keys(marks).length ? {wireMarks:marks} : {wireMarks:undefined})};
    });
  }

  // Перемычки между клеммниками: электрическое объединение контактов.
  // Допускаются только клеммники одной серии, ряда и фазы.
  function bridgesOf(raw, devices) {
    if (raw === undefined || raw === null) return undefined;
    if (!Array.isArray(raw) || raw.length > 200) throw Error('Перемычки указаны неверно.');
    const byId = new Map(devices.map(device => [device.id, device]));
    const ids = new Set();
    const out = [];
    for (const item of raw) {
      if (!item || !text(item.id,40) || ids.has(item.id)) throw Error('Проверьте ID перемычки.');
      ids.add(item.id);
      if (!Array.isArray(item.devices) || item.devices.length < 2 || item.devices.length > 24) {
        throw Error('Перемычка соединяет от 2 до 24 клеммников.');
      }
      const parts = item.devices.map(id => byId.get(id));
      if (parts.some(part => !part || catalog.devices[part.part]?.kind !== 'terminal')) {
        throw Error('Перемычка ставится только на клеммники.');
      }
      const series = new Set(parts.map(part => String(catalog.devices[part.part].sku || '').replace(/(PE|BL|RD|GN|AR)$/,'')));
      if (series.size > 1) throw Error('Перемычка: клеммники разных серий.');
      const phases = new Set(parts.map(part => part.phase || ''));
      if (phases.size > 1 || (phases.size === 1 && /^(L1|L2|L3|N|PE)/.test([...phases][0] || '') && parts.length > 1 &&
          parts.some(part => (part.phase || '') !== parts[0].phase))) {
        throw Error('Перемычка: нельзя объединять разные фазы или N и PE.');
      }
      out.push({id:item.id, devices:parts.map(part => part.id),
        poles:Math.min(24, Math.max(2, Number(item.poles) || parts.length)),
        level:[1,2,3].includes(Number(item.level)) ? Number(item.level) : 1,
        sku:text(item.sku,40) ? item.sku.trim() : ''});
    }
    return out.length ? out : undefined;
  }

  // Технологический запас провода и длина разделки: настройки щита.
  function wireOptionsOf(raw) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Настройки запаса провода указаны неверно.');
    const number = (value, min, max, fallback) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(min, Math.min(max, Math.round(parsed))) : fallback;
    };
    return {marginPercent:number(raw.marginPercent, 0, 50, 10), reserveMm:number(raw.reserveMm, 0, 2000, 150)};
  }

  // --- Один щит ----------------------------------------------------------
  // Нормализация одного щита. Проект из нескольких щитов собирает validate().
  function normalizeBoard(input) {
    if (!input || ![1,2].includes(input.version)) throw Error('Формат проекта не поддерживается.');
    let project = input;
    if (input.version === 1) {
      if (!Array.isArray(input.devices)) throw Error('Некорректный список аппаратов.');
      project = {...input,version:2,enclosure:null,links:[],devices:input.devices.map((d,i) => ({...d,part:d?.kind,tag:'QF'+(i+1)}))};
    }
    if (!text(project.title,80)) throw Error('Укажите название проекта до 80 символов.');
    const rows = rowsOf(project), devices = devicesOf(project.devices,rows), links = linksOf(project.links,devices);
    const wireLabels = wireLabelsOf(project.wireLabels, links);
    const wireMarks = wireMarksOf(project.wireMarks, links);
    const wireOptions = wireOptionsOf(project.wireOptions);
    let supply;
    if (project.supply !== undefined && project.supply !== null && project.supply !== '') {
      if (typeof project.supply !== 'number' || !Object.hasOwn(supplyAlias, String(project.supply))) {
        throw Error('Сеть: однофазная 220/230 В или трёхфазная 380/400 В.');
      }
      supply = supplyAlias[project.supply];
    }
    // Фазное обозначение проверяется вместе с выбранной сетью: L2 и L3 недопустимы в однофазной сети.
    const allowed = supply === undefined ? allPhases : supplyPhases[supply];
    for (const item of [...devices, ...links]) {
      if (item.phase !== undefined && !allowed.includes(item.phase)) {
        throw Error('Фаза «' + item.phase + '» не подходит к сети ' + supplyNames[supply] + '.');
      }
    }
    const diagram = diagramPositions(project.diagram, devices);
    const lines = linesOf(project.lines, devices);
    const kind = ['main','sub','distribution'].includes(project.kind) ? project.kind : 'sub';
    const id = text(project.id,40) ? project.id.trim() : 'board-1';
    const designation = text(project.designation,24) ? project.designation.trim() : 'ЩО-1';
    const location = text(project.location,60) ? project.location.trim() : '';
    const rawPosition = project.position;
    const position = rawPosition && Number.isFinite(rawPosition.x) && Number.isFinite(rawPosition.y)
      ? {x:Math.max(0,Math.min(4000,Math.round(rawPosition.x))),y:Math.max(0,Math.min(4000,Math.round(rawPosition.y)))}
      : {x:40,y:40};
    const mountings = (Array.isArray(project.mountings) ? project.mountings : []).slice(0, 200)
      .map((item, index) => H.normalizeMounting(item, index));
    const bridges = bridgesOf(project.bridges, devices);
    const boardCase = H.normalizeCase(project.case);
    const sheet = sheetInfo(project.sheet);
    const normalized = {version:2,id,designation,location,position,kind,...(supply===undefined?{}:{supply}),
      title:project.title.trim(),enclosure:project.enclosure,rows,devices,links,
      ...(wireLabels?{wireLabels}:{}),...(wireMarks?{wireMarks}:{}),...(wireOptions?{wireOptions}:{}),
      ...(mountings.length?{mountings}:{}),...(bridges?{bridges}:{}),...(boardCase?{case:boardCase}:{}),
      ...(sheet?{sheet}:{})};
    const inlets = supply === undefined ? undefined : inletsOf(project, normalized, rows, devices);
    const inlet = inlets ? inlets[0] : undefined;
    return {...normalized,...(lines.length?{lines}:{}),...(diagram===undefined?{}:{diagram}),
      ...(inlets===undefined?{}:{inlets}),...(inlet===undefined?{}:{inlet})};
  }

  // --- Проект из нескольких щитов --------------------------------------
  const boardFields = Object.freeze(['version','id','designation','location','position','supply','title',
    'enclosure','rows','devices','links','lines','diagram','inlets','inlet','kind','mountings','case','sheet','wireLabels','wireMarks','wireOptions','bridges']);
  // Лист схемы: формат, ориентация, масштаб и поля основной надписи.
  function sheetInfo(raw) {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Параметры листа указаны неверно.');
    const formats = ['A4','A3','A2','A1','A0'], scales = [1,2,5,10,20,50,100];
    const text = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 60) : fallback;
    return {
      format:formats.includes(raw.format) ? raw.format : 'A3',
      orientation:raw.orientation === 'portrait' ? 'portrait' : 'landscape',
      scale:scales.includes(Number(raw.scale)) ? Number(raw.scale) : 1,
      designation:text(raw.designation, 'РП.01.00.00 СХ'),
      organization:text(raw.organization, 'Рейка · учебный проект'),
      author:text(raw.author, ''), checker:text(raw.checker, ''), date:text(raw.date, ''),
    };
  }

  // Условия прокладки межщитовой линии: способ, температура воздуха, группировка,
  // материал и изоляция жил. Расчёт по ним выполняет multi.js.
  const layingCodes = Object.freeze(['A1','A2','B1','B2','C','D1','D2']);
  const insulations = Object.freeze(['pvc','xlpe']);
  const linkRoles = Object.freeze(['main','reserve','generator','inverter']);
  const linkKinds = Object.freeze(['cable','ats','busbar']);

  function conditionsOf(raw) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Некорректные условия прокладки линии.');
    const method = raw.method === undefined ? 'B1' : raw.method;
    if (!layingCodes.includes(method)) throw Error('Способ прокладки: A1, A2, B1, B2, C, D1 или D2.');
    const ambient = raw.ambient === undefined ? 30 : raw.ambient;
    if (!Number.isFinite(ambient) || ambient < -5 || ambient > 50) throw Error('Температура воздуха: от −5 до 50 °C.');
    const grouped = raw.grouped === undefined ? 1 : raw.grouped;
    if (!Number.isFinite(grouped) || grouped < 0.2 || grouped > 1) throw Error('Групповой коэффициент: от 0,2 до 1.');
    const insulation = raw.insulation === undefined ? 'pvc' : raw.insulation;
    if (!insulations.includes(insulation)) throw Error('Изоляция жил: ПВХ (pvc) или сшитый полиэтилен (xlpe).');
    return {method, ambient:Math.round(ambient), grouped, insulation};
  }

  // Ошибочные циклические соединения: путь по связям возвращается в свой щит.
  function boardCycles(links) {
    const out = new Map();
    for (const link of links) {
      if (!out.has(link.from.board)) out.set(link.from.board, []);
      out.get(link.from.board).push(link.to.board);
    }
    const state = new Map(), stack = [], found = [];
    function visit(id) {
      if (state.get(id) === 2) return;
      if (state.get(id) === 1) {
        const start = stack.indexOf(id);
        if (start >= 0) found.push([...stack.slice(start), id]);
        return;
      }
      state.set(id, 1);
      stack.push(id);
      for (const next of out.get(id) || []) visit(next);
      stack.pop();
      state.set(id, 2);
    }
    for (const id of out.keys()) visit(id);
    return found;
  }
  const stripBoard = p => Object.fromEntries(boardFields.filter(key=>p[key]!==undefined).map(key=>[key,p[key]]));

  function endpointOf(raw, board, label) {
    if (!raw || typeof raw !== 'object') throw Error('Укажите контакт аппарата для ' + label + '.');
    const device = board.devices.find(item => item.id === raw.device);
    if (!device) throw Error('Аппарат для ' + label + ' не найден в щите «' + board.title + '».');
    const pins = catalog.devices[device.part].pins;
    if (!pins.includes(raw.pin)) throw Error('Клемма для ' + label + ' не найдена.');
    return {device:device.id,pin:raw.pin};
  }

  function boardLinksOf(raw, boards) {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.length > 200) throw Error('Некорректный список межщитовых связей.');
    const byId = new Map(boards.map(board => [board.id, board]));
    const ids = new Set(), tags = new Set();
    return raw.map((link, index) => {
      if (!link || !text(link.id,80) || ids.has(link.id)) throw Error('Проверьте ID межщитовой связи.');
      ids.add(link.id);
      const tag = text(link.tag,24) ? link.tag.trim() : 'К' + index;
      if (tags.has(tag)) throw Error('Повторная маркировка межщитовой линии: ' + tag + '.');
      tags.add(tag);
      const from = byId.get(link.from?.board), to = byId.get(link.to?.board);
      if (!from || !to) throw Error('Щит межщитовой связи не найден.');
      if (from.id === to.id) throw Error('Межщитовая связь соединяет один и тот же щит.');
      const phases = link.phases === 3 ? 3 : 1;
      const role = linkRoles.includes(link.role) ? link.role : (index === 1 ? 'reserve' : 'main');
      const kind = linkKinds.includes(link.kind) ? link.kind : 'cable';
      const conditions = conditionsOf(link.conditions);
      const cable = link.cable || {};
      if (!text(cable.mark,40)) throw Error('Укажите марку межщитового кабеля.');
      if (!Number.isInteger(cable.cores) || cable.cores < 2 || cable.cores > 5) throw Error('Число жил межщитового кабеля: от 2 до 5.');
      if (!Number.isFinite(cable.section) || cable.section < 0.5 || cable.section > 300) throw Error('Сечение межщитового кабеля: от 0,5 до 300 мм².');
      if (cable.material !== undefined && !Object.hasOwn(wireMaterials, cable.material)) throw Error('Материал жилы: медь или алюминий.');
      if (!Number.isFinite(cable.length) || cable.length < 0.5 || cable.length > 2000) throw Error('Длина межщитовой линии: от 0,5 до 2000 м.');
      // Жилы кабеля. Старые файлы поля не имеют: топология не меняется,
      // сеть показывает «жилы не определены» и не подтверждает готовность.
      let cores;
      if (link.cores !== undefined) {
        if (!Array.isArray(link.cores) || !link.cores.length || link.cores.length > 7) {
          throw Error('Жилы межщитового кабеля ' + tag + ': от 1 до 7.');
        }
        const used = new Set();
        cores = link.cores.map((core, coreIndex) => {
          if (!core || !coreNameList.includes(core.name)) throw Error('Жила ' + (coreIndex + 1) + ' кабеля ' + tag + ': неизвестное назначение.');
          if (used.has(core.name)) throw Error('Жила ' + core.name + ' кабеля ' + tag + ' указана дважды.');
          used.add(core.name);
          const section = core.section === undefined ? cable.section : core.section;
          if (!Number.isFinite(section) || section < 0.5 || section > 300) throw Error('Сечение жилы ' + core.name + ' кабеля ' + tag + ': от 0,5 до 300 мм².');
          if (core.conductor !== undefined && !Object.hasOwn({rigid:1, flexible:1}, core.conductor)) throw Error('Тип жилы ' + core.name + ': жёсткая или гибкая.');
          if (core.material !== undefined && !Object.hasOwn(wireMaterials, core.material)) throw Error('Материал жилы ' + core.name + ': медь или алюминий.');
          for (const [key, label] of [['lugFrom','Наконечник со стороны питания'], ['lugTo','Наконечник со стороны приёма']]) {
            if (core[key] !== undefined && !Object.hasOwn(wireLugs, core[key])) throw Error(label + ': неизвестный тип.');
          }
          if (core.length !== undefined && (!Number.isFinite(core.length) || core.length < 0.5 || core.length > 2000)) {
            throw Error('Длина жилы ' + core.name + ' кабеля ' + tag + ': от 0,5 до 2000 м.');
          }
          if (core.color !== undefined && (!text(core.color, 20))) throw Error('Цвет жилы ' + core.name + ': до 20 символов.');
          const fromEnd = core.from === undefined ? undefined : {board:from.id, ...endpointOf(core.from, from, 'жилы ' + core.name)};
          const toEnd = core.to === undefined ? undefined : {board:to.id, ...endpointOf(core.to, to, 'жилы ' + core.name)};
          return {name:core.name, section,
            ...(core.color === undefined ? {} : {color:core.color.trim()}),
            ...(core.material === undefined ? {} : {material:core.material}),
            ...(core.conductor === undefined ? {} : {conductor:core.conductor}),
            ...(core.lugFrom === undefined ? {} : {lugFrom:core.lugFrom}),
            ...(core.lugTo === undefined ? {} : {lugTo:core.lugTo}),
            ...(core.length === undefined ? {} : {length:core.length}),
            ...(fromEnd === undefined ? {} : {from:fromEnd}),
            ...(toEnd === undefined ? {} : {to:toEnd})};
        });
      }
      return {
        id:link.id.trim(),
        tag,
        from:{board:from.id, ...endpointOf(link.from, from, 'питающего щита')},
        to:{board:to.id, ...endpointOf(link.to, to, 'питаемого щита')},
        phases, role, kind,
        cable:{mark:cable.mark.trim(),cores:cable.cores,section:cable.section,
          material:cable.material || 'copper',length:cable.length,
          ...(cable.insulation === undefined ? {} : {insulation:conditionsOf({insulation:cable.insulation}).insulation})},
        ...(conditions === undefined ? {} : {conditions}),
        calcMode:link.calcMode === 'manual' ? 'manual' : 'auto',
        ...(link.locked === true ? {locked:true} : {}),
        ...(cores === undefined ? {} : {cores}),
      };
    });
  }

  // Ручное положение корпусов на общей схеме проекта: {boards:{id:{x,y}}}.
  function projectLayoutOf(raw, boards) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Некорректное положение щитов на схеме.');
    const byId = new Set(boards.map(board => board.id)), out = {};
    const point = value => {
      if (!value || !['x','y'].every(key => Number.isFinite(value[key])) ||
          value.x < 0 || value.y < 0 || value.x > 20000 || value.y > 20000) {
        throw Error('Некорректное положение щита на схеме.');
      }
      return {x:Math.round(value.x), y:Math.round(value.y)};
    };
    if (raw.boards && typeof raw.boards === 'object' && !Array.isArray(raw.boards)) {
      out.boards = {};
      for (const [id, position] of Object.entries(raw.boards)) if (byId.has(id)) out.boards[id] = point(position);
    }
    return Object.keys(out).length ? out : undefined;
  }

  // Параметры источника питания: сеть или трансформатор. Без них расчёт КЗ не выдаётся.
  function sourceOf(raw) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Параметры питающей сети заданы неверно.');
    const number = (value, min, max, name) => {
      if (value === undefined || value === null || value === '') return undefined;
      const result = Number(value);
      if (!Number.isFinite(result) || result < min || result > max) throw Error('Проверьте параметр: ' + name + '.');
      return result;
    };
    const mode = raw.mode === 'grid' ? 'grid' : 'transformer';
    const source = {mode};
    for (const [key, min, max, name] of [['kVA',1,25000,'мощность трансформатора'],
      ['uk',0.5,20,'напряжение КЗ uk'], ['sk',1,500,'мощность КЗ сети'], ['ambient',-40,60,'температура воздуха']]) {
      const value = number(raw[key], min, max, name);
      if (value !== undefined) source[key] = value;
    }
    return source;
  }

  function validate(input) {
    if (!input || ![1,2].includes(input.version)) throw Error('Формат проекта не поддерживается.');
    // Скрытая проверка формата файла: проект и щиты одного вида.
    const rawBoards = Array.isArray(input.boards) ? input.boards : [];
    if (rawBoards.length > 64) throw Error('Слишком много щитов в проекте.');
    const boards = rawBoards.map(board => normalizeBoard({...board, version:2, boards:undefined, boardLinks:undefined}));
    const active = normalizeBoard({...input, boards:undefined, boardLinks:undefined});
    const ids = new Set([active.id]);
    for (const board of boards) {
      if (ids.has(board.id)) throw Error('Повторный ID щита.');
      ids.add(board.id);
    }
    const boardLinks = boardLinksOf(input.boardLinks, [active, ...boards]);
    const cycles = boardCycles(boardLinks);
    if (cycles.length) {
      const names = cycles[0].map(id => (id === active.id ? active : boards.find(board => board.id === id))?.designation || id);
      throw Error('Циклическое соединение щитов: ' + names.join(' → ') + '. Разорвите линию.');
    }
    const layout = projectLayoutOf(input.layout, [active, ...boards]);
    const source = sourceOf(input.source);
    const earthingSystem = earthingSystemOf(input.earthingSystem);
    const allBoards = [active, ...boards];
    const protectiveSource = protectiveSourceOf(input.protectiveSource, allBoards);
    const penSplit = penSplitOf(input.penSplit, allBoards, boardLinks);
    const sources = sourcesOf(input.sources, allBoards);
    return {...active, boards, boardLinks, activeBoard:active.id, ...(layout === undefined ? {} : {layout}),
      ...(source === undefined ? {} : {source}), ...(earthingSystem === undefined ? {} : {earthingSystem}),
      ...(protectiveSource === undefined ? {} : {protectiveSource}),
      ...(penSplit === undefined ? {} : {penSplit}),
      ...(sources === undefined ? {} : {sources})};
  }

  // Точка на аппарате: щит, аппарат и контакт. Проверяется при загрузке файла.
  function pointRefOf(raw, label, boardsAllowed) {
    if (!raw || typeof raw !== 'object') throw Error(label + ': укажите щит, аппарат и контакт.');
    const board = boardsAllowed.find(item => item.id === raw.boardId || item.id === raw.board);
    if (!board) throw Error(label + ': щит не найден.');
    const device = board.devices.find(item => item.id === raw.deviceId || item.id === raw.device);
    if (!device) throw Error(label + ': аппарат не найден в щите.');
    if (!text(raw.pin, 20)) throw Error(label + ': укажите контакт.');
    return {boardId:board.id, deviceId:device.id, pin:raw.pin.trim()};
  }

  function protectiveSourceOf(raw, boards) {
    if (raw === undefined) return undefined;
    if (!raw || typeof raw !== 'object') throw Error('Источник защитной цепи: некорректные данные.');
    const point = pointRefOf(raw, 'Источник защитной цепи', boards);
    return {...point,
      ...(raw.confirmed === true ? {confirmed:true} : {}),
      ...(text(raw.source, 400) ? {source:raw.source.trim()} : {}),
      ...(text(raw.checkedAt, 20) ? {checkedAt:raw.checkedAt.trim()} : {})};
  }

  function penSplitOf(raw, boards, links) {
    if (raw === undefined) return undefined;
    if (!raw || typeof raw !== 'object') throw Error('Точка разделения PEN: некорректные данные.');
    const at = pointRefOf(raw.at, 'Точка разделения PEN', boards);
    const optional = key => raw[key] === undefined ? undefined :
      pointRefOf(raw[key], 'Точка разделения PEN · ' + key, boards);
    const linkId = text(raw.linkId, 80) ? raw.linkId.trim() : undefined;
    if (linkId && !links.some(link => link.id === linkId)) throw Error('Точка разделения PEN: межщитовая связь не найдена.');
    return {id:text(raw.id, 40) ? raw.id.trim() : 'pen-split', at,
      ...(linkId ? {linkId} : {}),
      ...(optional('nBar') ? {nBar:optional('nBar')} : {}),
      ...(optional('peBar') ? {peBar:optional('peBar')} : {}),
      ...(text(raw.declaredBy, 80) ? {declaredBy:raw.declaredBy.trim()} : {}),
      ...(text(raw.source, 400) ? {source:raw.source.trim()} : {}),
      ...(text(raw.checkedAt, 20) ? {checkedAt:raw.checkedAt.trim()} : {})};
  }

  function sourcesOf(raw, boards) {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw) || raw.length > 8) throw Error('Источники питания: не более восьми.');
    const ids = new Set();
    return raw.map((item, index) => {
      if (!item || typeof item !== 'object') throw Error('Некорректный источник питания.');
      const id = text(item.id, 40) ? item.id.trim() : 'src-' + (index + 1);
      if (ids.has(id)) throw Error('Повторный ID источника питания.');
      ids.add(id);
      const board = item.boardId === undefined ? null : boards.find(entry => entry.id === item.boardId);
      if (item.boardId !== undefined && !board) throw Error('Щит источника питания не найден.');
      return {id, title:text(item.title, 80) ? item.title.trim() : id,
        ...(board ? {boardId:board.id} : {}),
        ...(['grid','generator','ups','transformer'].includes(item.kind) ? {kind:item.kind} : {}),
        ...(item.verified === true ? {verified:true} : {}),
        ...(text(item.source, 400) ? {source:item.source.trim()} : {})};
    });
  }

  function allBoards(p) {
    return [p, ...(p.boards || [])];
  }

  function boardOf(p, id) {
    if (id === p.id) return p;
    return (p.boards || []).find(board => board.id === id);
  }

  function switchBoard(p, id) {
    if (id === p.id) return p;
    const target = boardOf(p, id);
    if (!target) throw Error('Щит не найден.');
    const rest = (p.boards || []).filter(board => board.id !== id);
    return validate({...target, boards:[...rest, stripBoard(p)], boardLinks:p.boardLinks || [],
      ...(p.earthingSystem === undefined ? {} : {earthingSystem:p.earthingSystem}),
      ...(p.source === undefined ? {} : {source:p.source}),
      ...(p.protectiveSource === undefined ? {} : {protectiveSource:p.protectiveSource}),
      ...(p.penSplit === undefined ? {} : {penSplit:p.penSplit}),
      ...(p.sources === undefined ? {} : {sources:p.sources}),
      ...(p.layout === undefined ? {} : {layout:p.layout})});
  }

  function editBoard(p, id, patch) {
    if (id === p.id) return validate({...p, ...patch});
    const boards = (p.boards || []).map(board => board.id === id ? normalizeBoard({...board, ...patch}) : board);
    return validate({...p, boards});
  }

  function addBoard(p, patch = {}) {
    const list = p.boards || [];
    const used = new Set([p.id, ...list.map(board => board.id)]);
    let number = 2;
    while (used.has('board-' + number)) number++;
    const board = normalizeBoard({version:2, id:'board-' + number,
      title:patch.title || ('Щит ' + number), designation:patch.designation || ('ЩО-' + number),
      location:patch.location || '', position:patch.position || {x:40 + list.length * 260, y:40},
      supply:230, enclosure:null, rows:[12,12,12], devices:[], links:[], inlets:[], ...patch});
    return validate({...p, boards:[...list, board]});
  }

  function duplicateBoard(p, sourceId = p.id) {
    const source = boardOf(p, sourceId);
    if (!source) throw Error('Щит для копии не найден.');
    const list = p.boards || [];
    const used = new Set([p.id, ...list.map(board => board.id)]);
    let number = 2;
    while (used.has('board-' + number)) number++;
    const suffix = '-' + number;
    const copy = normalizeBoard({...source, id:'board-' + number,
      title:(source.title + ' (копия)').slice(0,80),
      designation:(source.designation || 'ЩО') + suffix,
      position:{x:source.position.x + 40, y:source.position.y + 40},
      devices:source.devices.map(device => ({...device, id:device.id + suffix})),
      links:source.links.map(link => ({...link, id:link.id + suffix,
        a:{...link.a, device:link.a.device + suffix}, b:{...link.b, device:link.b.device + suffix}})),
      lines:(source.lines || []).map(line => ({...line, id:line.id + suffix,
        ...(line.device ? {device:line.device + suffix} : {})})),
      diagram:undefined,
      inlets:(source.inlets || []).map((inlet, index) => ({...inlet,
        id:inlet.id + suffix, connections:inlet.connections.map(connection => ({...connection, device:connection.device + suffix}))})),
      inlet:undefined,
    });
    const next = validate({...p, boards:[...list, copy]});
    return sourceId === p.id ? switchBoard(next, copy.id) : next;
  }

  function removeBoard(p, id) {
    const list = (p.boards || []).filter(board => board.id !== id);
    if (id === p.id) {
      if (!list.length) throw Error('Нельзя удалить последний щит проекта.');
      const next = list[0];
      return validate({...next, boards:list.slice(1), boardLinks:p.boardLinks || [],
        ...(p.earthingSystem === undefined ? {} : {earthingSystem:p.earthingSystem}),
        ...(p.source === undefined ? {} : {source:p.source}),
        ...(p.protectiveSource === undefined ? {} : {protectiveSource:p.protectiveSource}),
        ...(p.penSplit === undefined ? {} : {penSplit:p.penSplit}),
        ...(p.sources === undefined ? {} : {sources:p.sources}),
        ...(p.layout === undefined ? {} : {layout:p.layout})});
    }
    return validate({...p, boards:list, boardLinks:p.boardLinks || []});
  }

  function moveBoard(p, id, position) {
    return editBoard(p, id, {position});
  }

  function connectBoards(p, link) {
    return validate({...p, boardLinks:[...(p.boardLinks || []), link]});
  }

  function editBoardLink(p, id, patch) {
    const list = (p.boardLinks || []).map(link => link.id === id ? {...link, ...patch,
      ...(patch.from ? {from:{...link.from, ...patch.from}} : {}),
      ...(patch.to ? {to:{...link.to, ...patch.to}} : {}),
      ...(patch.cable ? {cable:{...link.cable, ...patch.cable}} : {})} : link);
    return validate({...p, boardLinks:list});
  }

  function disconnectBoards(p, id) {
    return validate({...p, boardLinks:(p.boardLinks || []).filter(link => link.id !== id)});
  }

  function setBoardPosition(p, id, position) {
    const boards = {...(p.layout?.boards || {}), [id]:position};
    return validate({...p, layout:{...p.layout, boards}});
  }

  // Обозначения аппаратов должны быть уникальны во всём проекте.
  function tagConflicts(p) {
    const seen = new Map(), out = [];
    for (const board of allBoards(p)) {
      for (const device of board.devices) {
        const previous = seen.get(device.tag);
        if (previous) out.push({tag:device.tag, boards:[previous.designation, board.designation],
          devices:[previous.id, device.id]});
        else seen.set(device.tag, {id:device.id, designation:board.designation});
      }
    }
    return out;
  }

  // Переименование повторных обозначений с приставкой обозначения щита.
  function uniqueTags(p) {
    const used = new Set();
    const rename = board => board.devices.map(device => {
      let tag = device.tag;
      if (used.has(tag)) {
        const prefix = String(board.designation || board.id).slice(0, 10);
        tag = prefix + '-' + device.tag;
        let number = 2;
        while (used.has(tag)) tag = (prefix + '-' + device.tag + '-' + number++).slice(0, 24);
        tag = tag.slice(0, 24);
      }
      used.add(tag);
      return tag === device.tag ? device : {...device, tag};
    });
    const devices = rename(p), boards = (p.boards || []).map(board => ({...board, devices:rename(board)}));
    return validate({...p, devices, boards});
  }

  // Сводка по фазам: сколько аппаратов и проводников отнесено к каждой фазе.
  const cableMarksList = Object.freeze(['ВВГнг(А)-LS','ВВГнг(А)-FRLS','ВВГнг(А)-LSLTx','NYM','ПВС']);
  const lineSides = Object.freeze(['top','bottom','left','right']);

  // Отходящие линии: потребитель, расчётные данные и кабель к нему.
  function linesOf(raw, devices) {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.length > 200) throw Error('Некорректный список отходящих линий.');
    const ids = new Set(), names = new Set();
    return raw.map(line => {
      if (!line || !text(line.id,80) || ids.has(line.id)) throw Error('Проверьте ID отходящей линии.');
      ids.add(line.id);
      if (!catalog.consumers.some(item => item.id === line.consumer)) throw Error('Неизвестный тип потребителя.');
      if (!text(line.name,60) || names.has(line.name.trim())) throw Error('Укажите уникальное название потребителя до 60 символов.');
      names.add(line.name.trim());
      if (!Number.isFinite(line.power) || line.power < 1 || line.power > 200000) throw Error('Мощность линии: от 1 до 200 000 Вт.');
      if (!Number.isFinite(line.voltage) || line.voltage < 100 || line.voltage > 1000) throw Error('Напряжение линии: от 100 до 1000 В.');
      if (line.phases !== 1 && line.phases !== 3) throw Error('Число фаз линии: одна или три.');
      if (!Number.isFinite(line.length) || line.length < 0.1 || line.length > 500) throw Error('Длина линии: от 0,1 до 500 м.');
      const cable = line.cable || {};
      if (!text(cable.mark,40)) throw Error('Укажите марку кабеля линии.');
      if (!Number.isInteger(cable.cores) || cable.cores < 2 || cable.cores > 5) throw Error('Число жил линии: от 2 до 5.');
      if (!Number.isFinite(cable.section) || cable.section < 0.14 || cable.section > 300) throw Error('Сечение линии: от 0,14 до 300 мм².');
      if (line.side !== undefined && !lineSides.includes(line.side)) throw Error('Сторона вывода кабеля указана неверно.');
      if (line.device !== undefined && !devices.some(device => device.id === line.device)) throw Error('Аппарат линии не найден.');
      if (line.phase !== undefined && !allPhases.includes(line.phase)) throw Error('Фаза линии указана неверно.');
      return {id:line.id, consumer:line.consumer, name:line.name.trim(), power:line.power, voltage:line.voltage,
        phases:line.phases, length:line.length, cable:{mark:cable.mark.trim(), cores:cable.cores, section:cable.section},
        ...(line.side===undefined?{}:{side:line.side}), ...(line.device===undefined?{}:{device:line.device}),
        ...(line.phase===undefined?{}:{phase:line.phase})};
    });
  }

  function lineCurrent(line) {
    const amperes = line.phases === 3
      ? line.power / (Math.sqrt(3) * line.voltage)
      : line.power / line.voltage;
    return Math.round(amperes * 10) / 10;
  }

  function lineSummary(p) {
    const lines = p.lines || [];
    const installed = lines.reduce((sum, line) => sum + line.power, 0);
    const design = installed;
    // Перекос фаз имеет смысл только в трёхфазной сети.
    const names = p.supply === 400 ? ['L1','L2','L3'] : ['L'];
    return { count:lines.length, installed, design, current:lines.reduce((sum, line) => sum + lineCurrent(line), 0),
      byPhase:names.map(name => ({ phase:name,
        power:lines.filter(line => (line.phase || (p.supply === 400 ? '' : 'L')) === name).reduce((sum, line) => sum + line.power, 0) })) };
  }

  // Ввод питания — физический объект над рейками: блок с контактами жил.
  // По умолчанию один основной ввод; резервные вводы добавляются списком.
  function defaultInlet(project, rows) {
    const supply = project.supply || 230;
    const system = 'TN-C-S';
    const coreList = earthing[system].cores[supply];
    return {
      id:'in-1', title:'Основной ввод', side:'top',
      x:geometry.left, y:Math.max(30, geometry.top - 72),
      system, cable:{mark:'ВВГнг(А)-LS', cores:coreList.length, section:supply === 230 ? 6 : 10},
      calcMode:'auto', connections:[],
    };
  }

  function inletOf(raw, project, rows, devices, index = 0) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Некорректные параметры ввода питания.');
    const supply = project.supply || 230;
    const id = text(raw.id,20) ? raw.id.trim() : 'in-' + (index + 1);
    const title = text(raw.title,40) ? raw.title.trim() : (index ? 'Резервный ввод ' + (index + 1) : 'Основной ввод');
    if (raw.side !== undefined && !inletSides.includes(raw.side)) throw Error('Место ввода: сверху, снизу, слева или справа.');
    const side = inletSides.includes(raw.side) ? raw.side : 'top';
    if (!own(earthing, raw.system)) throw Error('Система заземления: TN-S, TN-C, TN-C-S или TT.');
    for (const key of ['x','y']) {
      if (!Number.isFinite(raw[key]) || raw[key] < 0 || raw[key] > 4000) throw Error('Некорректное положение ввода питания.');
    }
    const cable = raw.cable || {};
    if (!text(cable.mark,40)) throw Error('Укажите марку кабеля ввода до 40 символов.');
    if (!Number.isInteger(cable.cores) || cable.cores < 2 || cable.cores > 5) throw Error('Число жил ввода: от 2 до 5.');
    if (!Number.isFinite(cable.section) || cable.section < 0.14 || cable.section > 300) throw Error('Сечение жилы: от 0,14 до 300 мм².');
    const required = earthing[raw.system].cores[supply];
    if (cable.cores !== required.length) {
      throw Error('Для ' + (supply === 230 ? 'однофазного' : 'трёхфазного') + ' ввода ' + raw.system +
        ' нужно ' + required.length + ' жил: ' + required.join(', ') + '.');
    }
    const seen = new Set(), points = new Set(), connections = [];
    for (const entry of Array.isArray(raw.connections) ? raw.connections : []) {
      if (!entry || !required.includes(entry.core)) throw Error('Жила ввода не соответствует системе заземления.');
      const device = devices.find(item => item.id === entry.device);
      if (!device || !catalog.devices[device.part].pins.includes(entry.pin)) throw Error('Клемма для жилы ввода не найдена.');
      if (seen.has(entry.core)) throw Error('Жила ' + entry.core + ' уже подключена.');
      const key = JSON.stringify([device.id, entry.pin]);
      if (points.has(key)) throw Error('Эта клемма уже занята другой жилой ввода.');
      seen.add(entry.core); points.add(key);
      const connection = {core:entry.core, device:device.id, pin:entry.pin};
      if (entry.section !== undefined) {
        if (!Number.isFinite(entry.section) || entry.section < 0.14 || entry.section > 300) throw Error('Сечение жилы: от 0,14 до 300 мм².');
        connection.section = entry.section;
      }
      if (entry.calcMode === 'manual' || entry.calcMode === 'auto') connection.calcMode = entry.calcMode;
      if (entry.mark !== undefined) {
        if (!text(entry.mark,40)) throw Error('Марка проводника ввода — до 40 символов.');
        connection.mark = entry.mark.trim();
      }
      if (entry.material !== undefined) {
        if (!own(wireMaterials, entry.material)) throw Error('Материал жилы ввода: медь или алюминий.');
        connection.material = entry.material;
      }
      if (entry.color !== undefined) {
        if (!own(wireColors, entry.color)) throw Error('Неизвестный цвет жилы ввода.');
        connection.color = entry.color;
      }
      // Тип жилы ввода проверяется тем же механизмом, что и проводник связи.
      if (entry.conductor !== undefined) {
        if (!Object.hasOwn({rigid:1, flexible:1}, entry.conductor)) throw Error('Тип жилы ввода: жёсткая или гибкая.');
        connection.conductor = entry.conductor;
      }
      if (entry.lug !== undefined) {
        if (!own(wireLugs, entry.lug)) throw Error('Неизвестный тип наконечника жилы ввода.');
        connection.lug = entry.lug;
      }
      if (entry.cores !== undefined) {
        if (!Number.isInteger(entry.cores) || entry.cores < 1 || entry.cores > 5) throw Error('Проводников в клемме ввода: от 1 до 5.');
        connection.cores = entry.cores;
      }
      connections.push(connection);
    }
    const order = [...required];
    connections.sort((a,b)=>order.indexOf(a.core)-order.indexOf(b.core));
    const role = ['main','reserve','generator','inverter'].includes(raw.role) ? raw.role : (index ? 'reserve' : 'main');
    return {id, title, role, side, x:Math.round(raw.x), y:Math.round(raw.y), system:raw.system,
      cable:{mark:cable.mark.trim(), cores:cable.cores, section:cable.section},
      calcMode:raw.calcMode === 'manual' ? 'manual' : 'auto', connections};
  }

  // Список вводов. Поле inlet (один ввод) поддерживается для старых файлов.
  function inletsOf(raw, project, rows, devices) {
    const list = Array.isArray(raw.inlets) ? raw.inlets : (raw.inlet ? [raw.inlet] : []);
    if (list.length > 4) throw Error('Не больше четырёх вводов питания.');
    const out = list.map((item, index) => inletOf(item, project, rows, devices, index));
    const ids = new Set();
    for (const inlet of out) {
      if (ids.has(inlet.id)) throw Error('Повторный ID ввода питания.');
      ids.add(inlet.id);
    }
    return out.length ? out : [defaultInlet(project, rows)];
  }

  function inletCores(p, inlet = p.inlet) {
    if (!inlet) return [];
    const names = earthing[inlet.system].cores[p.supply || 230];
    return names.map(name => {
      const connection = (inlet.connections || []).find(item => item.core === name);
      const manual = connection?.calcMode === 'manual' || inlet.calcMode === 'manual';
      return {name, label:coreNames[name], color:coreColors[name],
        section:(manual && connection?.section) || inlet.cable.section,
        manual, connected:!!connection};
    });
  }

  // Автоматическое подключение: вводной аппарат — первый по рейке среди аппаратов без входящих связей.
  function inletTarget(p) {
    if (!p.inlet) return undefined;
    const incoming = new Set(p.links.map(link => link.b.device));
    const candidates = p.devices.filter(device => !incoming.has(device.id));
    const pool = candidates.length ? candidates : p.devices;
    if (!pool.length) return undefined;
    // Вводной аппарат — самый многополюсный из аппаратов без входящих связей.
    const poles = device => Number(/(\d)\s*P/.exec(catalog.devices[device.part].rating || '')?.[1] || catalog.devices[device.part].width);
    const best = [...pool].sort((a,b)=>poles(b) - poles(a) || a.row - b.row || a.slot - b.slot || a.tag.localeCompare(b.tag))[0];
    return best;
  }

  // Совместимость жил ввода с клеммами: сечение сравнивается только с заполненной паспортной картой.
  function inletChecks(p) {
    const rows = [];
    for (const inlet of p.inlets || (p.inlet ? [p.inlet] : [])) {
      for (const connection of inlet.connections) {
        const device = p.devices.find(item => item.id === connection.device);
        if (!device) continue;
        const core = inletCores(p, inlet).find(item => item.name === connection.core);
        const section = core ? core.section : inlet.cable.section;
        const passport = terminals(device, connection.pin).section;
        const limit = passport ? Number(String(passport).replace(',', '.')) : NaN;
        if (!Number.isFinite(limit)) {
          rows.push({ pass:false, message:inlet.title + ', жила '+connection.core+': сечение клеммы '+device.tag+' · '+connection.pin+' не подтверждено.' });
        } else if (section > limit) {
          rows.push({ pass:false, message:inlet.title + ', жила '+connection.core+': '+String(section).replace('.',',')+' мм² больше клеммы '+device.tag+' ('+String(limit).replace('.',',')+' мм²).' });
        } else {
          rows.push({ pass:true, message:inlet.title + ', жила '+connection.core+': '+String(section).replace('.',',')+' мм² входит в клемму '+device.tag+' ('+String(limit).replace('.',',')+' мм²).' });
        }
      }
            const missing = inletCores(p, inlet).filter(core => !inlet.connections.some(item => item.core === core.name));
      for (const core of missing) rows.push({pass:false, message:inlet.title + ', жила '+core.label+' не подключена.'});
    }
    return rows;
  }

  // Виды аппаратов, которые коммутируют или измеряют токовую цепь.
  // Защитный проводник PE и совмещённый PEN к их контактам присоединять нельзя:
  // PE не коммутируется и не разрывается аппаратом.
  const switchingKinds = Object.freeze(['breaker','rcd','rcbo','switch','contactor','relay','meter']);

  // Ошибки защитного проводника. Файл не отвергается: старый проект открывается,
  // чтобы ошибку было видно и можно было исправить.
  function protectiveFaults(p) {
    const out = [];
    for (const board of allBoards(p)) {
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        for (const connection of inlet.connections || []) {
          if (connection.core !== 'PE' && connection.core !== 'PEN') continue;
          const device = board.devices.find(item => item.id === connection.device);
          if (!device) continue;
          const part = catalog.devices[device.part] || {};
          if (!switchingKinds.includes(part.kind)) continue;
          out.push({board:board.id, boardTitle:board.designation || board.title,
            inlet:inlet.id, inletTitle:inlet.title, device:device.id, tag:device.tag,
            pin:connection.pin, core:connection.core, kind:part.kind,
            part:[part.brand, part.name].filter(Boolean).join(' ')});
        }
      }
    }
    return out;
  }

  // Готовность к выпуску: при ошибке защитного проводника документы не выдаются за монтажные.
  // Поля, без которых аппарат нельзя ставить на рейку и затягивать по паспорту.
  // Пустое поле — «нет данных», а не проверенное значение.
  const mountingFields = Object.freeze([
    ['высота', data => data.dims.height > 0],
    ['глубина', data => data.dims.depth > 0],
    ['момент затяжки', data => data.torque > 0],
    ['сечение клемм', data => data.terminalSection > 0],
    ['длина зачистки', data => data.stripLength > 0],
  ]);

  // Одна запись результата проверки для любого вида подключения.
  function checkEntry(kind, board, label, device, pin, wire, purpose) {
    const data = catalog.engineeringOf(device.part);
    const result = CN.check(data, wire);
    const spec = catalog.devices[device.part] || {};
    const section = Number(wire.section);
    return {kind, link:label, linkId:label, end:kind, device:device.id, tag:device.tag,
      part:device.part, board:board.designation || board.title || '', purpose:purpose || '',
      sku:spec.sku || '', pin:pin || '', section:Number.isFinite(section) ? section : null,
      conductor:wire.conductor || null, lug:wire.lug || null, conductors:wire.conductors || 1,
      form:result.form, formLabel:CN.FORMS[result.form] || '', wire:CN.describe(wire),
      range:CN.rangesText(data?.terminalSections || {}), source:data?.provenance?.source || '',
      status:result.status, reasons:result.reasons, notes:result.notes,
      text:result.reasons.concat(result.notes).join(' ')};
  }

  // Единая проверка всех фактических точек подключения: связи аппаратов,
  // жилы физического ввода, межщитовые линии и отходящие кабели.
  // Отдельная проверка не заменяет расчёт тока, потерь и селективности.
  // Несовместимость или недостаток данных на любой точке блокируют готовность.
  function connectionChecks(p) {
    const out = [];
    for (const board of allBoards(p)) {
      for (const item of CN.checkProject(board, catalog)) out.push({kind:'link', ...item});
    }
    for (const board of allBoards(p)) {
      for (const inlet of board.inlets || (board.inlet ? [board.inlet] : [])) {
        const cores = inletCores(board, inlet);
        for (const connection of inlet.connections || []) {
          const device = board.devices.find(item => item.id === connection.device);
          if (!device) continue;
          const core = cores.find(item => item.name === connection.core);
          out.push(checkEntry('inlet', board,
            'Ввод ' + (board.designation || board.title) + ' · ' + connection.core,
            device, connection.pin,
            {section:core ? core.section : inlet.cable.section,
              material:connection.material || inlet.cable.material || 'copper',
              lug:connection.lug, conductors:connection.cores || 1,
              conductor:connection.conductor},
            'Жила ввода ' + connection.core));
        }
      }
      for (const line of board.lines || []) {
        const device = board.devices.find(item => item.id === line.device);
        if (!device) continue;
        out.push(checkEntry('line', board, 'Линия ' + line.name, device, '',
          {section:line.cable.section, material:line.cable.material,
            conductor:line.conductor, lug:line.lug, conductors:1},
          line.name));
      }
    }
    // Межщитовое соединение: проверяются оба конца по паспорту своего аппарата.
    for (const link of p.boardLinks || []) {
      for (const [endpoint, other] of [[link.from, link.to], [link.to, link.from]]) {
        const board = allBoards(p).find(item => item.id === endpoint.board);
        if (!board) continue;
        const device = board.devices.find(item => item.id === endpoint.device);
        if (!device) continue;
        const target = boardOf(p, other.board);
        out.push(checkEntry('boardlink', board, 'Линия ' + link.tag, device, endpoint.pin,
          {section:link.cable.section, material:link.cable.material, conductors:1},
          'Межщитовая линия ' + link.tag + (target ? ' → ' + target.designation : '')));
      }
    }
    return out;
  }
  // Готовность к монтажу: паспортные поля и оба конца каждого проводника.
  // Несовместимость или недостаточно данных хотя бы на одной клемме блокируют готовность.
  function mountReadiness(p) {
    const missing = [];
    for (const board of allBoards(p)) {
      for (const device of board.devices) {
        const data = catalog.engineeringOf ? catalog.engineeringOf(device.part) : null;
        const gaps = data ? mountingFields.filter(([, ok]) => !ok(data)).map(([label]) => label)
          : mountingFields.map(([label]) => label);
        if (!gaps.length) continue;
        const spec = catalog.devices[device.part] || {};
        missing.push({board:board.designation, tag:device.tag, sku:spec.sku || '', missing:gaps});
      }
    }
    const terminals = CN.issuesOf(connectionChecks(p));
    return {ready:missing.length === 0 && terminals.length === 0, missing, terminals};
  }

  function readyForInstall(p) {
    const faults = protectiveFaults(p);
    const passport = mountReadiness(p);
    return {ready:faults.length === 0 && passport.ready, faults,
      missing:passport.missing, terminals:passport.terminals || []};
  }

  const gapText = item => item.tag + (item.sku ? ' (' + item.sku + ')' : '') + ': ' + item.missing.join(', ');

  function documentStatus(p) {
    const faults = protectiveFaults(p);
    const base = 'Эскизная документация. Не для монтажа. Номиналы, клеммы и электрическая пригодность проекта требуют проверки.';
    const passport = mountReadiness(p);
    const gapsText = passport.missing.length ? ' Не готова к монтажу: у ' + passport.missing.length +
      ' аппаратов нет паспортных полей для монтажа — ' + passport.missing.slice(0, 4).map(gapText).join('; ') +
      (passport.missing.length > 4 ? '; и ещё ' + (passport.missing.length - 4) : '') + '.' : '';
    const terminals = passport.terminals || [];
    // Известная несовместимость идёт первой: её нельзя скрыть за недостатком данных.
    const ordered = [...terminals].sort((a, b) =>
      (a.status === 'mismatch' ? 0 : 1) - (b.status === 'mismatch' ? 0 : 1));
    const mismatch = terminals.filter(item => item.status === 'mismatch').length;
    const terminalText = terminals.length ? ' Проверка клемм: не подтверждено ' + terminals.length +
      ' концов проводников' + (mismatch ? ', из них несовместимо ' + mismatch : '') + ' — ' +
      ordered.slice(0, 4).map(item =>
        item.link + ' · ' + item.tag + ' · ' + item.pin + (item.sku ? ' (' + item.sku + ')' : '') + ': ' +
        (item.status === 'mismatch' ? 'несовместимо' : 'недостаточно данных')).join('; ') +
      (terminals.length > 4 ? '; и ещё ' + (terminals.length - 4) : '') + '.' : '';
    const gaps = gapsText + terminalText;
    if (!faults.length) return base + gaps;
    return base + ' Ошибка: ' + (faults.some(item => item.core === 'PEN') ? 'PEN' : 'PE') +
      ' подключён к контактам аппарата — ' + faults.map(item =>
        item.boardTitle + ' · ' + item.tag + ' · ' + item.pin + ' (' + item.core + ')').join('; ') +
      '. Защитный проводник идёт только на клеммник или шину PE.' + gaps;
  }

  // Ручные смещения элементов однолинейной схемы. Позиции удалённых аппаратов отбрасываются.
  function diagramPositions(raw, devices) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Некорректное положение элементов схемы.');
    const ids = new Set(devices.map(d=>d.id)), out = {};
    for (const [id, pos] of Object.entries(raw)) {
      if (!ids.has(id)) continue;
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) ||
          pos.x < 0 || pos.y < 0 || pos.x > 6000 || pos.y > 6000) {
        throw Error('Некорректное положение элемента схемы.');
      }
      out[id] = {x: Math.round(pos.x), y: Math.round(pos.y)};
    }
    return Object.keys(out).length ? out : undefined;
  }

  function phaseSummary(p) {
    // Показываем все фазы выбранной сети, даже если к ним пока ничего не отнесено.
    const order = [...(p.supply === undefined ? allPhases : supplyPhases[p.supply]), undefined];
    return order.map(phase => ({
        phase: phase ?? '',
        label: phase ?? 'Не указана',
        devices: p.devices.filter(d=>d.phase===phase).length,
        links: p.links.filter(l=>l.phase===phase).length,
      }));
  }

  // Мягкие предупреждения о соединениях. Это не нормативный расчёт электрической безопасности.
  function phaseWarnings(p) {
    const messages = [], byId = new Map(p.devices.map(d=>[d.id,d]));
    const linePhases = new Set(['L','L1','L2','L3']);
    for (const link of p.links) {
      const a = byId.get(link.a.device), b = byId.get(link.b.device);
      if (!a || !b) continue;
      if (link.phase && a.phase && link.phase !== a.phase) {
        messages.push('Провод '+link.tag+': фаза '+link.phase+' не совпадает с фазой '+a.tag+'.');
      }
      if (link.phase && b.phase && link.phase !== b.phase) {
        messages.push('Провод '+link.tag+': фаза '+link.phase+' не совпадает с фазой '+b.tag+'.');
      }
      if (!link.phase && a.phase && b.phase && a.phase !== b.phase) {
        messages.push('Провод '+link.tag+': соединяет '+a.phase+' и '+b.phase+', проводник не указан.');
      }
    }
    if (p.supply === 400) {
      const used = new Set(p.devices.map(d=>d.phase).filter(phase=>linePhases.has(phase)));
      if (used.size === 0) messages.push('Трёхфазная сеть: фазы аппаратов не указаны.');
      else if (used.size === 1) messages.push('Трёхфазная сеть: все аппараты на фазе '+[...used][0]+', нагрузка распределена неравномерно.');
    }
    return messages;
  }

  function numberTag(prefix, items) {
    const used = new Set(items.map(item => item.tag));
    let index = 1;
    while (used.has(prefix+index)) index++;
    return prefix+index;
  }

  function add(p,part,id,target) {
    if (!own(catalog.devices,part)) throw Error('Неизвестная позиция каталога.');
    const {width,name} = catalog.devices[part];
    if (!target) {
      for (const [row,capacity] of p.rows.entries()) {
        for (let slot = 0; slot + width <= capacity; slot++) {
          const used = p.devices.some(d => d.row === row && slot < d.slot+catalog.devices[d.part].width && d.slot < slot+width);
          if (!used) {
            target = {row,slot};
            break;
          }
        }
        if (target) break;
      }
    }
    if (!target) throw Error('Нет свободного места нужной ширины.');
    const prefix = catalog.devices[part].prefix || 'Q';
    return validate({...p,devices:[...p.devices,{...target,id,part,tag:numberTag(prefix,p.devices),label:name.slice(0,80)}]});
  }

  function editDevice(p,id,patch) {
    if (!p.devices.some(d => d.id === id)) throw Error('Аппарат не найден.');
    return validate({...p,devices:p.devices.map(d => d.id === id ? {...d,...patch} : d)});
  }

  // Быстрая замена модели: маркировка сохраняется, положение подбирается заново,
  // если новая ширина не влезает. Связи с исчезнувшими контактами удаляются.
  function replacePart(p,id,part) {
    if (!own(catalog.devices,part)) throw Error('Неизвестная позиция каталога.');
    const device = p.devices.find(d => d.id === id);
    if (!device) throw Error('Аппарат не найден.');
    const spec = catalog.devices[part];
    const fits = (row,slot) => slot >= 0 && slot + spec.width <= p.rows[row] &&
      !p.devices.some(d => d.id !== id && d.row === row &&
        slot < d.slot + catalog.devices[d.part].width && d.slot < slot + spec.width);
    let {row,slot} = device;
    if (!fits(row,slot)) {
      let found = null;
      for (let index = 0; index < p.rows.length && !found; index++) {
        for (let start = 0; start + spec.width <= p.rows[index]; start++) {
          if (fits(index,start)) { found = {row:index,slot:start}; break; }
        }
      }
      if (!found) throw Error('Нет свободного места для ' + spec.width + ' мод.');
      ({row,slot} = found);
    }
    const pins = new Set(spec.pins);
    const devices = p.devices.map(d => d.id === id
      ? {...d,part,row,slot,label:spec.name.slice(0,80)} : d);
    const links = p.links.filter(link =>
      (link.a.device !== id || pins.has(link.a.pin)) && (link.b.device !== id || pins.has(link.b.pin)));
    const inlets = (p.inlets || (p.inlet ? [p.inlet] : [])).map(inlet => ({...inlet,
      connections:(inlet.connections || []).filter(item => item.device !== id || pins.has(item.pin))}));
    return validate({...p,devices,links,inlets,inlet:undefined});
  }

  // Копия аппарата: новое обозначение и ближайшее свободное место.
  // Связи самого аппарата не копируются: их маркировка должна остаться уникальной.
  function duplicateDevice(p, id, idFactory) {
    const source = p.devices.find(device => device.id === id);
    if (!source) throw Error('Аппарат не найден.');
    const spec = catalog.devices[source.part];
    let target;
    for (let row = source.row; row < p.rows.length && !target; row++) {
      for (let slot = 0; slot + spec.width <= p.rows[row]; slot++) {
        const used = p.devices.some(device => device.row === row &&
          slot < device.slot + catalog.devices[device.part].width && device.slot < slot + spec.width);
        if (!used) { target = {row, slot}; break; }
      }
    }
    if (!target) return add(p, source.part, idFactory(), undefined);
    let tag = source.tag + '-2', index = 2;
    while (p.devices.some(device => device.tag === tag)) tag = source.tag + '-' + (++index);
    const copy = {...source, ...target, id:idFactory(), tag, label:source.label,
      ...(source.mm ? {mm:{...source.mm, x:source.mm.x + 20, y:source.mm.y}} : {})};
    return validate({...p, devices:[...p.devices, copy]});
  }

  const move = (p,id,row,slot) => editDevice(p,id,{row,slot});
  const remove = (p,id) => ({...p,devices:p.devices.filter(d=>d.id!==id),links:p.links.filter(l=>l.a.device!==id && l.b.device!==id)});
  const connect = (p,id,a,b,tag=numberTag('W',p.links)) => validate({...p,links:[...p.links,{id,a,b,tag}]});
  const disconnect = (p,id) => ({...p,links:p.links.filter(l=>l.id!==id)});
  const editLink = (p,id,patch) => validate({...p,links:p.links.map(l=>l.id===id?{...l,...patch}:l)});
  const renameLink = (p,id,tag) => editLink(p,id,{tag});

  function bom(p) {
    return Object.entries(catalog.devices).flatMap(([part,spec]) => {
      const devices = p.devices.filter(d=>d.part===part);
      return devices.length ? [{...spec,part,quantity:devices.length,tags:devices.map(d=>d.tag)}] : [];
    });
  }

  function diagram(p) {
    return {nodes:[...p.devices].sort((a,b)=>a.row-b.row||a.slot-b.slot),
      edges:p.links.map(({id,a,b,tag})=>({id,from:a.device,to:b.device,tag}))};
  }

  const history = now => ({now,past:[],future:[]});
  const record = (h,now) => JSON.stringify(h.now) === JSON.stringify(now) ? h :
    {now,past:[...h.past.slice(-79),h.now],future:[]};
  const undo = h => h.past.length ? {now:h.past.at(-1),past:h.past.slice(0,-1),future:[h.now,...h.future]} : h;
  const redo = h => h.future.length ? {now:h.future[0],past:[...h.past,h.now],future:h.future.slice(1)} : h;

  function zoom(v,anchor,k) {
    const scale = Math.min(3,Math.max(.2,k));
    return {x:anchor.x-(anchor.x-v.x)*scale/v.k,y:anchor.y-(anchor.y-v.y)*scale/v.k,k:scale};
  }

  const snap = (x,left,pitch) => Math.round((x-left)/pitch);
  function railTarget(x,y,rows) {
    const g = geometry, row = Math.round((y-g.top-g.height/2)/g.stride);
    const slot = snap(x,g.left,g.pitch);
    if (row < 0 || row >= rows.length || slot < 0 || slot >= rows[row] ||
        Math.abs(y-g.top-row*g.stride-g.height/2) > 42) return null;
    return {row,slot};
  }

  function csvCell(value) {
    const raw = String(value ?? '');
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'"+raw : raw;
    return '"'+safe.replaceAll('"','""')+'"';
  }

  function demo() {
    let p = {...empty('Щит мастерской'),rows:[18,18,18]};
    p = add(p,'meter','demo1',{row:0,slot:0});
    p = add(p,'rcd','demo2',{row:0,slot:6});
    p = add(p,'breaker','demo3',{row:0,slot:10});
    p = add(p,'relay','demo4',{row:1,slot:1});
    p = add(p,'terminal','demo5',{row:1,slot:6});
    p = setTerminal(p,'demo3','P1',{label:'1/L1',purpose:'Ввод фазы',section:'2,5',torque:'0,8'});
    p = setTerminal(p,'demo3','P2',{label:'2/T1',section:'2,5',torque:'0,8'});
    p = setTerminal(p,'demo2',catalog.devices.rcd.pins.at(-1),{label:'N/4',section:'2,5'});
    return connect(p,'demo-wire',{device:'demo2',pin:catalog.devices.rcd.pins.at(-1)},
      {device:'demo3',pin:catalog.devices.breaker.pins[0]});
  }

  // Демонстрационные проекты собираются только из карточек с источником производителя,
  // чтобы пример не выглядел как непроверенная рекомендация.
  function verifiedPart(kind,width,test) {
    const key=Object.keys(catalog.devices).find(candidate=>{
      const spec=catalog.devices[candidate];
      return spec.kind===kind && spec.status==='documented' && spec.width===width && test(spec);
    });
    if(!key) throw Error('В каталоге нет подтверждённой позиции для примера.');
    return key;
  }

  function apartmentDemo() {
    let p={...empty('Квартирный щит, 8 линий'),rows:[12,12]};
    const input=verifiedPart('breaker',2,s=>/2P · C32/.test(s.rating||''));
    const rcd=verifiedPart('rcd',2,s=>/40 А · 30 мА/.test(s.rating||''));
    const group16=verifiedPart('breaker',1,s=>/1P · C16/.test(s.rating||''));
    const group10=verifiedPart('breaker',1,s=>/1P · C10/.test(s.rating||''));
    p=add(p,input,'ap-input',{row:0,slot:0});
    p=add(p,rcd,'ap-rcd',{row:0,slot:2});
    p=add(p,group16,'ap-g1',{row:0,slot:4});
    p=add(p,group16,'ap-g2',{row:0,slot:5});
    p=add(p,group10,'ap-g3',{row:0,slot:6});
    p=add(p,group10,'ap-g4',{row:0,slot:7});
    p=add(p,group16,'ap-g5',{row:1,slot:0});
    p=add(p,group10,'ap-g6',{row:1,slot:1});
    // PE 6 мм²: клемма NSYTRV42PE (жёсткий и гибкий 0,14–6 мм²).
    p=add(p,'seTrv42pe','ap-pe',{row:1,slot:6});
    p=editDevice(p,'ap-pe',{tag:'XPE1'});
    p=setTerminal(p,'ap-input','P1',{label:'1/L1',purpose:'Ввод L',section:'6'});
    p=setTerminal(p,'ap-input','P2',{label:'2/N',purpose:'Ввод N',section:'6'});
    p=connect(p,'ap-w1',{device:'ap-input',pin:'P2'},{device:'ap-rcd',pin:'P1'},'W1');
    p=connect(p,'ap-w2',{device:'ap-rcd',pin:'P4'},{device:'ap-g1',pin:'P1'},'W2');
    p={...p,supply:230,inlet:{id:'in-1',title:'Основной ввод',side:'top',x:120,y:54,system:'TN-C-S',
      cable:{mark:'ВВГнг(А)-LS',cores:3,section:6},
      connections:[{core:'L',device:'ap-input',pin:'P1'},{core:'N',device:'ap-input',pin:'P2'},
        {core:'PE',device:'ap-pe',pin:'P1'}]}};
    const groups=[{id:'ap-g1',name:'Розетки комнаты',consumer:'socket',power:1200,length:18,section:2.5},
      {id:'ap-g2',name:'Кухня',consumer:'socket',power:1600,length:12,section:2.5},
      {id:'ap-g3',name:'Освещение',consumer:'lighting',power:600,length:26,section:1.5},
      {id:'ap-g4',name:'Ванная',consumer:'waterHeater',power:2000,length:9,section:2.5},
      {id:'ap-g5',name:'Стиральная машина',consumer:'washer',power:2200,length:11,section:2.5}];
    p={...p,lines:groups.map(g=>({id:'ap-l-'+g.id,consumer:g.consumer,name:g.name,power:g.power,voltage:230,
      phases:1,length:g.length,cable:{mark:'ВВГнг(А)-LS',cores:3,section:g.section},side:'bottom',device:g.id}))};
    return {...p,title:'Квартирный щит, 8 линий',earthingSystem:'TN-C-S'};
  }

  function officeDemo() {
    let p={...empty('Офисный щит, три фазы'),rows:[18,18,18]};
    const input=verifiedPart('breaker',4,s=>/4P · C25/.test(s.rating||''));
    const group=verifiedPart('breaker',1,s=>/1P · C16/.test(s.rating||''));
    const meter=verifiedPart('meter',5,()=>true);
    p=add(p,meter,'of-meter',{row:0,slot:0});
    p=add(p,input,'of-input',{row:0,slot:5});
    // PE 10 мм²: клемма NSYTRV62PE (жёсткий и гибкий 0,2–10 мм²).
    p=add(p,'seTrv62pe','of-pe',{row:2,slot:0});
    p=editDevice(p,'of-pe',{tag:'XPE1'});
    for(let index=0;index<6;index++) {
      p=add(p,group,'of-g'+(index+1),{row:1,slot:index*2});
    }
    p=connect(p,'of-w1',{device:'of-meter',pin:'P4'},{device:'of-input',pin:'P1'},'W1');
    p=connect(p,'of-w2',{device:'of-input',pin:'P2'},{device:'of-g1',pin:'P1'},'W2');
    p={...p,supply:400,inlet:{id:'in-1',title:'Основной ввод',side:'top',x:200,y:54,system:'TN-S',
      cable:{mark:'ВВГнг(А)-LS',cores:5,section:10},
      connections:[...['L1','L2','L3','N'].map((core,index)=>({core,device:'of-input',pin:'P'+(index+1)})),
        {core:'PE',device:'of-pe',pin:'P1'}]}};
    return {...p,title:'Офисный щит, три фазы',earthingSystem:'TN-S'};
  }

  // Два щита одного объекта: квартирный и гаражный, связанные кабелем.
  function multiDemo() {
    let p = {...apartmentDemo(), id:'board-1', designation:'ЩК-1', location:'Квартира, прихожая', position:{x:40,y:60}};
    p = addBoard(p,{title:'Гаражный щит',designation:'ЩГ-1',location:'Гараж, у входа',position:{x:540,y:150}});
    const garage = p.boards[0].id;
    p = switchBoard(p,garage);
    p = add(p,'abbS201C16','gar-1');
    p = validate({...p,lines:[{id:'gar-l1',consumer:'socket',name:'Розетки гаража',power:1800,voltage:230,
      phases:1,length:15,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom',device:'gar-1'}]});
    p = switchBoard(p,'board-1');
    // Пример неполной защитной цепи: в кабеле заданы только L и N,
    // жила PE отсутствует. Проверка должна назвать это ошибкой, а не «ок».
    p = connectBoards(p,{id:'bl-1',tag:'К1',from:{board:'board-1',device:'ap-input',pin:'P2'},
      to:{board:garage,device:'gar-1',pin:'P1'},phases:1,
      cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5,material:'copper',length:18},
      cores:[{name:'L',section:2.5,conductor:'rigid',lugFrom:'none',lugTo:'none',
        from:{device:'ap-input',pin:'P2'},to:{device:'gar-1',pin:'P1'}},
        {name:'N',section:2.5,conductor:'rigid',lugFrom:'none',lugTo:'none',
        from:{device:'ap-input',pin:'P4'},to:{device:'gar-1',pin:'P2'}}]});
    return p;
  }

  // Пять щитов одного дома: главный, два этажа, гараж и баня.
  // Главный щит питает четыре нижестоящих щита межщитовыми линиями К1…К4.
  function houseDemo() {
    let p = {...empty('Главный щит дома'), id:'board-1', designation:'ЩГР-1', kind:'main',
      location:'Вводно-распределительное устройство', position:{x:60,y:60}, rows:[18,18,18]};
    p = add(p,'seA9MEM3150','hq-meter',{row:0,slot:0});
    p = editDevice(p,'hq-meter',{tag:'PI1'});
    p = add(p,'abb2CDS254001R0255','hq-input',{row:0,slot:5});
    p = editDevice(p,'hq-input',{tag:'QF0'});
    p = add(p,'abb2CSR255140R1404','hq-rcd',{row:0,slot:9});
    p = editDevice(p,'hq-rcd',{tag:'QD0'});
    // Защитный проводник ввода идёт на PE-клеммник, а не на контакт автомата.
    // PE ввода 10 мм²: клемма NSYTRV62PE (жёсткий и гибкий 0,2–10 мм²).
    p = add(p,'seTrv62pe','hq-pe',{row:2,slot:0});
    p = editDevice(p,'hq-pe',{tag:'XPE1'});
    // Шина N: восемь отдельных контактов. Паспортных данных в каталоге нет,
    // поэтому проверка каждого контакта честно показывает «недостаточно данных».
    p = add(p,'iekYNN10698DK07','hq-nbus',{row:2,slot:2});
    p = editDevice(p,'hq-nbus',{tag:'XN1'});
    const feeders = [['QF1','F1',2],['QF2','F2',4],['QF3','F3',6],['QF4','F4',8]];
    for (const [tag,id,slot] of feeders) {
      p = add(p,'abb2CDS252001R0325',id,{row:1,slot});
      p = editDevice(p,id,{tag});
    }
    p = connect(p,'hw-1',{device:'hq-meter',pin:'P4'},{device:'hq-input',pin:'P1'},'W1');
    p = connect(p,'hw-2',{device:'hq-input',pin:'P2'},{device:'hq-rcd',pin:'P1'},'W2');
    p = { ...p, supply:400, lines:[
      {id:'hl-1',consumer:'lighting',name:'Освещение общего пользования',power:600,voltage:230,phases:1,
        length:22,cable:{mark:'ВВГнг(А)-LS',cores:3,section:1.5},side:'bottom',device:'F1',phase:'L1'},
      {id:'hl-2',consumer:'socket',name:'Розетки прихожей',power:1200,voltage:230,phases:1,
        length:16,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom',device:'F2',phase:'L2'},
      {id:'hl-3',consumer:'pump',name:'Насос водоснабжения',power:1100,voltage:230,phases:1,
        length:28,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom',device:'F3',phase:'L3'}],
      inlets:[{id:'in-hq',title:'Основной ввод',role:'main',side:'top',x:120,y:54,system:'TN-C-S',
        cable:{mark:'ВВГнг(А)-LS',cores:5,section:10},
        connections:[...['L1','L2','L3','N'].map((core,index)=>({core,device:'hq-input',pin:'P'+(index+1)})),
          {core:'PE',device:'hq-pe',pin:'P1'}]}] };
    const branch = (id, tag, title, designation, location, x, y, inletTitle, lineData) => {
      let inside = {version:2,id,title,designation,kind:'sub',location,position:{x,y},supply:230,
        enclosure:null,rows:[12,12],devices:[],links:[],lines:[]};
      inside = add(inside,'abb2CDS252001R0325','inp'); inside = editDevice(inside,'inp',{tag:tag+'QF0'});
      // QD0 — устройство защитного отключения. ESB20-20N-06 — контактор, для дифавщиты не подходит.
      inside = add(inside,'abbF202A','rcd'); inside = editDevice(inside,'rcd',{tag:tag+'QD0'});
      // PE 6 мм²: клемма NSYTRV42PE (жёсткий и гибкий 0,14–6 мм²).
      inside = add(inside,'seTrv42pe','pe'); inside = editDevice(inside,'pe',{tag:tag+'XPE'});
      inside = add(inside,'abb2CDS251001R0165',tag+'Q1'); inside = editDevice(inside,tag+'Q1',{tag:tag+'Q1'});
      inside = add(inside,'abb2CDS251001R0105',tag+'Q2'); inside = editDevice(inside,tag+'Q2',{tag:tag+'Q2'});
      inside = add(inside,'abb2CDS251001R0165',tag+'Q3'); inside = editDevice(inside,tag+'Q3',{tag:tag+'Q3'});
      inside = connect(inside,'iw-'+id,{device:'inp',pin:'P2'},{device:'rcd',pin:'P1'},'W1');
      inside = {...inside, lines:lineData.map((line,index)=>({...line,id:'l-'+id+'-'+(index+1),
        device:tag+'Q'+(index+1)}))};
      inside = normalizeBoard({...inside, inlets:[{id:'in-'+id,title:inletTitle,role:'main',side:'top',x:120,y:54,
        system:'TN-C-S',cable:{mark:'ВВГнг(А)-LS',cores:3,section:inletTitle.includes('Резерв')?4:6},
        connections:[{core:'L',device:'inp',pin:'P1'},{core:'N',device:'inp',pin:'P2'},{core:'PE',device:'pe',pin:'P1'}]}]});
      return validate({...p, boards:[...(p.boards||[]), inside]});
    };
    p = branch('board-2','F1','Щит первого этажа','ЩЭ-1','Первый этаж, ниша',60,520,'Основной ввод',[
      {consumer:'socket',name:'Розетки гостиной',power:1600,voltage:230,phases:1,length:14,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom'},
      {consumer:'lighting',name:'Освещение этажа',power:500,voltage:230,phases:1,length:22,cable:{mark:'ВВГнг(А)-LS',cores:3,section:1.5},side:'bottom'},
      {consumer:'boiler',name:'Электрокотёл',power:4000,voltage:230,phases:1,length:9,cable:{mark:'ВВГнг(А)-LS',cores:3,section:4},side:'bottom'}]);
    p = branch('board-3','F2','Щит второго этажа','ЩЭ-2','Второй этаж, коридор',520,520,'Основной ввод',[
      {consumer:'socket',name:'Розетки спальни',power:1200,voltage:230,phases:1,length:12,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom'},
      {consumer:'waterHeater',name:'Бойлер',power:2000,voltage:230,phases:1,length:8,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom'},
      {consumer:'washer',name:'Стиральная машина',power:2200,voltage:230,phases:1,length:10,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom'}]);
    p = branch('board-4','G','Гаражный щит','ЩГ-1','Гараж, у ворот',980,520,'Основной ввод',[
      {consumer:'socket',name:'Розетки гаража',power:1800,voltage:230,phases:1,length:15,cable:{mark:'ВВГнг(А)-LS',cores:3,section:2.5},side:'bottom'},
      {consumer:'motor',name:'Сварочный аппарат',power:3500,voltage:230,phases:1,length:12,cable:{mark:'ВВГнг(А)-LS',cores:3,section:4},side:'bottom'}]);
    p = branch('board-5','B','Щит бани','ЩБ-1','Баня, тамбур',60,980,'Основной ввод',[
      {consumer:'waterHeater',name:'Водонагреватель бани',power:3000,voltage:230,phases:1,length:11,cable:{mark:'ВВГнг(А)-LS',cores:3,section:4},side:'bottom'},
      {consumer:'lighting',name:'Освещение бани',power:400,voltage:230,phases:1,length:18,cable:{mark:'ВВГнг(А)-LS',cores:3,section:1.5},side:'bottom'}]);
    const links = [
      {id:'bl-2',tag:'К1',from:{board:'board-1',device:'F1',pin:'P2'},to:{board:'board-2',device:'inp',pin:'P1'},phases:1,
        cable:{mark:'ВВГнг(А)-LS',cores:3,section:6,material:'copper',length:24},conditions:{method:'B1',ambient:30,grouped:1,insulation:'pvc'}},
      {id:'bl-3',tag:'К2',from:{board:'board-1',device:'F2',pin:'P2'},to:{board:'board-3',device:'inp',pin:'P1'},phases:1,
        cable:{mark:'ВВГнг(А)-LS',cores:3,section:6,material:'copper',length:32},conditions:{method:'B1',ambient:30,grouped:1,insulation:'pvc'}},
      {id:'bl-4',tag:'К3',from:{board:'board-1',device:'F3',pin:'P2'},to:{board:'board-4',device:'inp',pin:'P1'},phases:1,
        cable:{mark:'ВВГнг(А)-LS',cores:3,section:4,material:'copper',length:18},conditions:{method:'B2',ambient:25,grouped:0.9,insulation:'pvc'}},
      {id:'bl-5',tag:'К4',from:{board:'board-1',device:'F4',pin:'P2'},to:{board:'board-5',device:'inp',pin:'P1'},phases:1,
        cable:{mark:'ВВГнг(А)-LS',cores:3,section:4,material:'copper',length:46},conditions:{method:'D2',ambient:20,grouped:1,insulation:'pvc'}},
    ];
    // Явные жилы каждого межщитового кабеля: L, N и PE с точками подключения.
    // PE идёт от клеммника главного щита к клеммнику принимающего щита.
    const wired = links.map(link => {
      const section = link.cable.section;
      return {...link, cores:[
        {name:'L', section, conductor:'rigid', lugFrom:'none', lugTo:'none',
          from:{device:link.from.device, pin:link.from.pin}, to:{device:link.to.device, pin:link.to.pin}},
        {name:'N', section, conductor:'rigid', lugFrom:'none', lugTo:'none',
          from:{device:link.from.device, pin:link.from.pin === 'P2' ? 'P4' : link.from.pin},
          to:{device:link.to.device, pin:'P2'}},
        {name:'PE', section, conductor:'rigid', lugFrom:'none', lugTo:'none',
          from:{device:'hq-pe', pin:'P1'}, to:{device:'pe', pin:'P1'}},
      ]};
    });
    p = switchBoard(validate({...p, boardLinks:wired}), 'board-1');
    // Физическая компоновка главного щита: корпус 600×800×200 мм и монтажные элементы.
    p = validate({...p, case:{width:600, height:800, depth:200, material:'steel', ip:'IP31', ventilation:'none'}});
    const mounting = (type, x, y, w, h, label) => ({id:'mount-' + type + '-' + x + '-' + y, type, x, y, w, h, rotation:0, label});
    p = validate({...p, mountings:[
      mounting('backPanel', 20, 20, 560, 700, 'Монтажная панель'),
      mounting('dinRail', 30, 80, 520, 35, 'Рейка 1'),
      mounting('dinRail', 30, 230, 520, 35, 'Рейка 2'),
      mounting('dinRail', 30, 380, 520, 35, 'Рейка 3'),
      mounting('duct40', 30, 20, 550, 40, 'Канал ввода сверху'),
      mounting('duct60', 30, 180, 550, 40, 'Канал над рейкой 2'),
      mounting('duct40', 30, 330, 550, 30, 'Канал над рейкой 3'),
      mounting('duct40', 560, 20, 40, 680, 'Боковой канал'),
      mounting('busN', 30, 700, 180, 12, 'Шина N'),
      mounting('busPE', 250, 700, 180, 12, 'Шина PE'),
      mounting('terminal', 470, 660, 7, 60, 'Клемма ввода'),
      mounting('glandM20', 520, 760, 26, 26, 'Сальник M20'),
    ]});
    // Пример исходных данных для расчёта КЗ: трансформатор 400 кВ·А, uk = 4 %.
    // Это демонстрационные значения, пользователь заменяет их своими.
    // Источник защитной цепи подтверждён проектным решением по IEC 60364-1.
    // Без такого подтверждения программа не считает клеммник PE источником.
    return validate({...p, earthingSystem:'TN-C-S', source:{mode:'transformer', kVA:400, uk:4},
      protectiveSource:{boardId:'board-1',deviceId:'hq-pe',pin:'P1',confirmed:true,
        source:'IEC 60364-1, 312.2.3 · проектное решение',checkedAt:'2026-12-14'},
      sources:[{id:'src-grid',title:'Ввод сетевой',boardId:'board-1',kind:'grid',verified:true,
        source:'Проектные исходные данные'}]});
  }

  function demos() {
    return [
      {id:'workshop',title:'Щит мастерской',summary:'Три рейки, счётчик, УЗО и автомат группы.',project:demo()},
      {id:'house',title:'Дом: пять щитов',summary:'Главный щит, два этажа, гараж и баня. Полный комплект документов.',project:houseDemo()},
      {id:'multi',title:'Два щита: квартира и гараж',summary:'Межщитовая линия, общая схема и отдельные щиты.',project:multiDemo()},
      {id:'apartment',title:'Квартирный щит',summary:'Две рейки, вводной автомат, УЗО и линии групп.',project:apartmentDemo()},
      {id:'office',title:'Офисный щит',summary:'Трёхфазный ввод, счётчик и шесть групп.',project:officeDemo()},
    ];
  }


  // --- Монтажные элементы и корпус ---------------------------------------
  function withBoard(p, id, change) {
    const apply = board => board.id === id ? change(board) : board;
    if (p.id === id) return validate(apply(p));
    return validate({...p, boards:(p.boards || []).map(apply)});
  }

  function addMounting(p, boardId, type, at = {}) {
    if (!H.types[type]) throw Error('Неизвестный тип монтажного элемента.');
    return withBoard(p, boardId, board => {
      const preset = H.types[type];
      const raw = {id:'m-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        type, x:at.x ?? 20, y:at.y ?? 20,
        w:at.w ?? preset.w, h:at.h ?? preset.h, rotation:at.rotation || 0, label:at.label || '', note:at.note || ''};
      return {...board, mountings:[...(board.mountings || []), raw]};
    });
  }

  function editMounting(p, boardId, id, patch) {
    return withBoard(p, boardId, board => {
      const list = board.mountings || [];
      if (!list.some(item => item.id === id)) throw Error('Монтажный элемент не найден.');
      return {...board, mountings:list.map(item => item.id === id ? {...item, ...patch} : item)};
    });
  }

  function removeMounting(p, boardId, id) {
    return withBoard(p, boardId, board => ({...board,
      mountings:(board.mountings || []).filter(item => item.id !== id)}));
  }

  function moveMounting(p, boardId, id, position) {
    return editMounting(p, boardId, id, {x:position.x, y:position.y});
  }

  function fixMountings(p, boardId) {
    return withBoard(p, boardId, board => ({...board,
      mountings:H.autoFix(board.mountings || [], board.case || null)}));
  }

  function setCase(p, boardId, patch) {
    return withBoard(p, boardId, board => ({...board, case:{...(board.case || {width:600,height:800,depth:200}), ...patch}}));
  }

  // Физическое перемещение аппарата. Ряд и место на рейке остаются для
  // однолинейной схемы; мм-координаты — для плана щита.
  function placeDevice(p, boardId, id, mm) {
    return withBoard(p, boardId, board => {
      const device = board.devices.find(item => item.id === id);
      if (!device) throw Error('Аппарат не найден.');
      const spec = catalog.devices[device.part];
      const base = device.mm || {x:20 + (device.slot || 0) * 17.5, y:80 + (device.row || 0) * 120,
        w:Number(spec.widthMm) || spec.width * 17.5, h:90, rotation:0};
      const next = placementOf({...base, ...mm});
      // Незафиксированные трассы зависят от положения аппарата: их надо
      // перестроить, иначе сохранённый план разойдётся с чертежом.
      const links = (board.links || []).map(link => {
        if (link.routeLocked || (link.a.device !== id && link.b.device !== id)) return link;
        const {route, ...rest} = link;
        return rest;
      });
      return {...board, devices:board.devices.map(item => item.id === id ? {...item, mm:next} : item), links};
    });
  }

  // Выравнивание группы: left, right, top, bottom, centerX, centerY.
  function alignDevices(p, boardId, ids, mode) {
    if (!['left','right','top','bottom','centerX','centerY'].includes(mode)) throw Error('Неизвестный способ выравнивания.');
    return withBoard(p, boardId, board => {
      const rectOf = item => {
        if (item.mm) return item.mm;
        const spec = catalog.devices[item.part];
        return {x:20 + (item.slot || 0) * 17.5, y:80 + (item.row || 0) * 120,
          w:Number(spec.widthMm) || spec.width * 17.5, h:90, rotation:0};
      };
      const list = board.devices.filter(item => ids.includes(item.id)).map(item => ({item, rect:rectOf(item)}));
      if (list.length < 2) throw Error('Выберите не меньше двух аппаратов.');
      const xs = list.map(entry => entry.rect.x), ys = list.map(entry => entry.rect.y);
      const rights = list.map(entry => entry.rect.x + entry.rect.w), bottoms = list.map(entry => entry.rect.y + entry.rect.h);
      const value = mode === 'left' ? Math.min(...xs) : mode === 'right' ? Math.max(...rights)
        : mode === 'top' ? Math.min(...ys) : mode === 'bottom' ? Math.max(...bottoms) : null;
      const centerX = (Math.min(...xs) + Math.max(...rights)) / 2, centerY = (Math.min(...ys) + Math.max(...bottoms)) / 2;
      const moved = new Map(list.map(({item, rect}) => {
        let {x, y} = rect;
        if (mode === 'left') x = value;
        if (mode === 'right') x = value - rect.w;
        if (mode === 'top') y = value;
        if (mode === 'bottom') y = value - rect.h;
        if (mode === 'centerX') x = Math.round(centerX - rect.w / 2);
        if (mode === 'centerY') y = Math.round(centerY - rect.h / 2);
        return [item.id, {x, y, w:rect.w, h:rect.h, rotation:rect.rotation || 0}];
      }));
      const idsMoved = new Set(moved.keys());
      const links = (board.links || []).map(link => {
        if (link.routeLocked || (!idsMoved.has(link.a.device) && !idsMoved.has(link.b.device))) return link;
        const {route, ...rest} = link;
        return rest;
      });
      return {...board, links, devices:board.devices.map(item => moved.has(item.id)
        ? {...item, mm:{...moved.get(item.id)}} : item)};
    });
  }

  // Ручной или автоматический физический маршрут проводника.
  function setWireRoute(p, boardId, linkId, route, extra = {}) {
    return withBoard(p, boardId, board => {
      if (!(board.links || []).some(link => link.id === linkId)) throw Error('Провод не найден.');
      return {...board, links:board.links.map(link => link.id !== linkId ? link : {
        ...link, ...(route === undefined ? {} : {route}),
        ...(extra.routeLocked === undefined ? {} : {routeLocked:extra.routeLocked}),
        ...(extra.sectionLocked === undefined ? {} : {sectionLocked:extra.sectionLocked}),
        ...(extra.section === undefined ? {} : {section:extra.section}),
      })};
    });
  }

  // Сдвиг подписи проводника на схеме. locked запрещает автоматический сдвиг.
  function moveWireLabel(p, boardId, linkId, patch = {}) {
    return withBoard(p, boardId, board => {
      if (!(board.links || []).some(link => link.id === linkId)) throw Error('Провод не найден.');
      const labels = {...(board.wireLabels || {})};
      const current = labels[linkId] || {dx:0, dy:0, locked:false};
      labels[linkId] = {
        dx:Number.isFinite(Number(patch.dx)) ? Math.round(Number(patch.dx)) : current.dx,
        dy:Number.isFinite(Number(patch.dy)) ? Math.round(Number(patch.dy)) : current.dy,
        locked:patch.locked === undefined ? current.locked === true : patch.locked === true,
      };
      return {...board, wireLabels:labels};
    });
  }

  function resetWireLabel(p, boardId, linkId) {
    return withBoard(p, boardId, board => {
      const labels = {...(board.wireLabels || {})};
      if (linkId) delete labels[linkId]; else for (const key of Object.keys(labels)) delete labels[key];
      return {...board, ...(Object.keys(labels).length ? {wireLabels:labels} : {wireLabels:undefined})};
    });
  }

  // Винтовые шины N и PE по умолчанию: N сверху, PE снизу корпуса.
  function ensureBusbars(p, boardId) {
    return withBoard(p, boardId, board => {
      const mountings = board.mountings || [];
      const hasN = mountings.some(item => /^busN/.test(item.type) || /^Шина N/.test(item.label || ''));
      const hasPE = mountings.some(item => /^busPE/.test(item.type) || /^Шина PE/.test(item.label || ''));
      if (hasN && hasPE) return board;
      const box = board.case || {width:600, height:800};
      const width = Math.min(180, Math.max(45, box.width - 80));
      const add = (type, x, y, label) => ({id:'bus-' + type + '-' + Math.random().toString(36).slice(2, 6),
        type, x, y, w:width, h:12, rotation:0, label});
      const next = [...mountings];
      if (!hasN) next.push(add('busN10', 40, 16, 'Шина N'));
      if (!hasPE) next.push(add('busPE10', 40, Math.max(16, box.height - 30), 'Шина PE'));
      return {...board, mountings:next};
    });
  }

  function addBridge(p, boardId, ids, options = {}) {
    if (!Array.isArray(ids) || ids.length < 2) throw Error('Выберите два или больше клеммников.');
    return withBoard(p, boardId, board => {
      const list = (board.devices || []).filter(device => ids.includes(device.id));
      if (list.length !== ids.length) throw Error('Клеммник не найден.');
      if (list.some(device => catalog.devices[device.part]?.kind !== 'terminal')) throw Error('Перемычка ставится только на клеммники.');
      if (new Set(list.map(device => device.row)).size > 1) throw Error('Клеммники перемычки должны стоять на одном ряду.');
      const phases = new Set(list.map(device => device.phase || ''));
      if (phases.size > 1) throw Error('Нельзя объединять клеммники разных фаз.');
      const bridge = {id:'br-' + Date.now().toString(36), devices:list.map(device => device.id),
        poles:Math.min(24, Math.max(2, Number(options.poles) || list.length)),
        level:[1,2,3].includes(Number(options.level)) ? Number(options.level) : 1,
        sku:String(options.sku || '').slice(0, 40)};
      return {...board, bridges:[...(board.bridges || []), bridge]};
    });
  }

  function removeBridge(p, boardId, id) {
    return withBoard(p, boardId, board => ({...board,
      ...(board.bridges?.length ? {bridges:board.bridges.filter(item => item.id !== id)} : {})}));
  }

  function clearWireRoutes(p, boardId) {
    return withBoard(p, boardId, board => ({...board,
      links:(board.links || []).map(link => {
        if (link.routeLocked) return link;
        const {route, ...rest} = link;
        return rest;
      })}));
  }

  return {catalog,geometry,wireColors,phases,supplyNames,empty,validate,add,move,editDevice,replacePart,remove,connect,disconnect,renameLink,editLink,bom,supportsCombPlan,
    addMounting,editMounting,removeMounting,moveMounting,fixMountings,setCase,hardware:H,
    placeDevice,alignDevices,setWireRoute,clearWireRoutes,moveWireLabel,resetWireLabel,setWireMark,
    ensureBusbars,addBridge,removeBridge,
    diagram,history,record,undo,redo,zoom,snap,railTarget,csvCell,demo,demos,terminals,terminalRows,setTerminal,
    phaseSummary,phaseWarnings,diagramPositions,inletCores,inletTarget,inletChecks,inletSides,earthing,earthingSystemOf,coreNameList,coreColors,cableMarks,duplicateDevice,sourceOf,
    protectiveFaults,readyForInstall,mountReadiness,documentStatus,switchingKinds,connectionChecks,connections:CN,
    allBoards,boardOf,switchBoard,editBoard,addBoard,duplicateBoard,removeBoard,moveBoard,
    connectBoards,editBoardLink,disconnectBoards,stripBoard,setBoardPosition,
    tagConflicts,uniqueTags,houseDemo,boardCycles,layingCodes,insulations,linkRoles,linkKinds,
    wireMaterials,wireLugs,layingMethods,calcModes,inletSidesList:inletSides,
    setInlet:(p,patch,index=0)=>{
      const list = (p.inlets || (p.inlet ? [p.inlet] : [])).map((item,i)=>i===index?{...item,...patch}:item);
      return validate({...p,inlets:list,inlet:undefined});
    },
    addInlet:(p,patch={})=>{
      const list = p.inlets || (p.inlet ? [p.inlet] : []);
      const used = new Set(list.map(item=>item.id));
      let number = list.length + 1;
      while (used.has('in-' + number)) number++;
      const base = list[0] || defaultInlet(p, p.rows);
      const next = {...base, id:'in-' + number, title:'Резервный ввод ' + number,
        x:Math.min(geometry.left + list.length * 220, 2600), y:base.y, connections:[], ...patch};
      return validate({...p,inlets:[...list,next],inlet:undefined});
    },
    removeInlet:(p,id)=>validate({...p,inlets:(p.inlets || (p.inlet ? [p.inlet] : [])).filter(item=>item.id!==id),inlet:undefined}),
    editInletConnection:(p,id,core,patch)=>{
      const list = (p.inlets || (p.inlet ? [p.inlet] : [])).map(item=>item.id!==id?item:{...item,
        connections:item.connections.map(connection=>connection.core===core?{...connection,...patch}:connection)});
      return validate({...p,inlets:list,inlet:undefined});
    },
    lineCurrent,lineSummary,lineSides,cableMarksList,
    addLine:(p,line)=>validate({...p,lines:[...(p.lines||[]),line]}),
    editLine:(p,id,patch)=>validate({...p,lines:(p.lines||[]).map(item=>item.id===id?{...item,...patch}:item)}),
    removeLine:(p,id)=>validate({...p,lines:(p.lines||[]).filter(item=>item.id!==id)})};
})();
if (typeof module !== 'undefined') module.exports = Studio;
