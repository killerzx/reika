'use strict';

// Физическое размещение аппаратов в корпусе щита: миллиметры, DIN-рейки,
// координаты клемм, монтажные зазоры и глубина. Модуль не зависит от DOM.
const StudioPlacement = (() => {
  const H = typeof module === 'undefined' ? StudioHardware : require('./hardware.js');
  const CAT = typeof module === 'undefined' ? StudioCatalog : require('./catalog.js');
  const pitch = 17.5;
  const clearance = 2;
  const round = value => Math.round(Number(value) || 0);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const snap = (value, step = 5) => Math.round(value / step) * step;

  const caseOf = board => board.case || {width:600, height:800, depth:200, material:'steel', ip:'IP31', ventilation:'none'};

  // Габариты аппарата: ширина по модулям, высота и глубина — типовые для
  // модульного исполнения, если производитель не дал паспорт.
  function box(device, spec) {
    const part = spec || CAT.devices[device.part] || {};
    const widthMm = Number(part.widthMm) || (Number(part.width) || 1) * pitch;
    const dims = part.dims || {};
    const w = Number(dims.width) || widthMm;
    const h = Number(dims.height) || 90;
    return {w:Math.max(5, w), h:Math.max(5, h), d:Math.max(5, Number(dims.depth) || 70)};
  }

  function of(device, spec) {
    const base = box(device, spec);
    const raw = device.mm || {};
    const turned = raw.rotation === 90 || raw.rotation === 270;
    return {
      x:Number.isFinite(raw.x) ? round(raw.x) : 20 + (device.slot || 0) * pitch,
      y:Number.isFinite(raw.y) ? round(raw.y) : 80 + (device.row || 0) * 120,
      w:Number.isFinite(raw.w) && raw.w > 0 ? round(raw.w) : round(turned ? base.h : base.w),
      h:Number.isFinite(raw.h) && raw.h > 0 ? round(raw.h) : round(turned ? base.w : base.h),
      d:base.d, rotation:raw.rotation || 0,
    };
  }

  function rails(board) {
    return (board.mountings || []).filter(item => item.type === 'dinRail' || item.type === 'dinRail15')
      .sort((a, b) => a.y - b.y || a.x - b.x);
  }

  // Положение аппарата на плане конкретного щита: если координат нет,
  // он встаёт на свою DIN-рейку и место в ряду.
  function ofBoard(board, device, spec) {
    const rect = of(device, spec);
    if (device.mm) return rect;
    const list = rails(board);
    const rail = list[device.row] || list[0];
    if (!rail) return rect;
    // Аппараты ряда ставятся подряд по физической ширине: 90 мм счётчика
    // не даёт наложения на следующий автомат, как при шаге 17,5 мм.
    let x = rail.x;
    for (const other of board.devices || []) {
      if (other.id === device.id || other.row !== device.row) continue;
      if ((other.slot || 0) < (device.slot || 0)) x += of(other).w;
    }
    return {...rect, x:Math.max(0, x), y:rail.y};
  }

  // Привязка к ближайшей рейке: верх аппарата ложится на рейку, шаг — 17,5 мм.
  function bindRail(board, device) {
    const list = rails(board), current = ofBoard(board, device);
    if (!list.length) return null;
    let best = null;
    for (const rail of list) {
      const distance = Math.abs(current.y - rail.y);
      if (!best || distance < best.distance) best = {rail, distance};
    }
    const rail = best.rail;
    const x = snap(rail.x + Math.round((current.x - rail.x) / pitch) * pitch, 5);
    return {x:Math.max(0, x), y:rail.y, railId:rail.id, distance:best.distance};
  }

  // Клеммы аппарата: верхний ряд и нижний ряд, координаты в миллиметрах.
  function terminals(device, spec) {
    const part = spec || CAT.devices[device.part] || {pins:[]};
    const pins = part.pins || [];
    const body = of(device, part);
    const top = Math.ceil(pins.length / 2);
    return pins.map((pin, index) => {
      const isTop = index < top;
      const count = isTop ? top : pins.length - top;
      const order = isTop ? index : index - top;
      return {pin, side:isTop ? 'top' : 'bottom',
        x:body.x + Math.round(body.w * (order + 1) / (count + 1)),
        y:isTop ? body.y : body.y + body.h};
    });
  }

  function terminal(device, pin, spec) {
    return terminals(device, spec).find(item => item.pin === pin) || null;
  }

  function overlaps(a, b, pad = 0) {
    return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad &&
      a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  }

  const mountBox = item => ({x:item.x, y:item.y,
    w:item.rotation === 90 || item.rotation === 270 ? item.h : item.w,
    h:item.rotation === 90 || item.rotation === 270 ? item.w : item.h});

  // Аудит плана: выход за корпус, наложения аппаратов и монтажных элементов,
  // зазоры, глубина, крепление к рейке, попадание в кабельный канал.
  function audit(board, options = {}) {
    const boxCase = caseOf(board);
    const list = (board.devices || []).map(device => ({device, rect:ofBoard(board, device),
      bound:rails(board).length ? bindRail(board, device) : null}));
    const mounts = board.mountings || [];
    const issues = [];
    const push = (level, text, ids = []) => issues.push({level, text, ids});
    for (const {device, rect} of list) {
      if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > boxCase.width || rect.y + rect.h > boxCase.height) {
        push('critical', device.tag + ': выходит за корпус', [device.id]);
      }
      const bound = bindRail(board, device);
      if (!rails(board).length) {
        push('warning', device.tag + ': в щите нет DIN-рейки', [device.id]);
      } else if (bound && bound.distance > 6) {
        push('warning', device.tag + ': не на DIN-рейке (смещение ' + bound.distance + ' мм)', [device.id]);
      }
      if (rect.d > boxCase.depth) {
        push('critical', device.tag + ': глубина ' + rect.d + ' мм больше корпуса ' + boxCase.depth + ' мм', [device.id]);
      }
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        // Соседние модульные аппараты на одной рейке стоят вплотную по стандарту.
        const railNeighbours = a.bound && b.bound && a.bound.distance <= 6 && b.bound.distance <= 6 &&
          a.device.row === b.device.row;
        if (overlaps(a.rect, b.rect)) {
          push('critical', a.device.tag + ' и ' + b.device.tag + ': наложение аппаратов',
            [a.device.id, b.device.id]);
        } else if (!railNeighbours && overlaps(a.rect, b.rect, clearance)) {
          push('warning', a.device.tag + ' и ' + b.device.tag + ': зазор меньше ' + clearance + ' мм',
            [a.device.id, b.device.id]);
        }
      }
    }
    for (const {device, rect} of list) {
      for (const item of mounts) {
        if (item.type === 'backPanel' || item.type === 'dinRail' || item.type === 'dinRail15') continue;
        const mount = mountBox(item);
        if (overlaps(rect, mount)) {
          const spec = H.types[item.type];
          const name = item.label || spec.name;
          const level = spec.category === 'Каналы' ? 'warning' : 'critical';
          push(level, device.tag + ' перекрывает «' + name + '»', [device.id, item.id]);
        }
      }
    }
    for (const item of mounts) {
      const mount = mountBox(item);
      if (mount.x + mount.w > boxCase.width || mount.y + mount.h > boxCase.height) {
        push('warning', (item.label || H.types[item.type].name) + ': выходит за корпус', [item.id]);
      }
    }
    return issues;
  }

  // Автоисправление плана: вернуть внутрь корпуса, снять наложения, поставить
  // аппараты на рейку. Кабельные каналы и шины остаются на месте.
  function autoFix(board) {
    const boxCase = caseOf(board);
    const list = (board.devices || []).map(device => ({device, rect:ofBoard(board, device)}));
    const placed = [];
    const railList = rails(board);
    for (const item of list) {
      const rect = {...item.rect};
      rect.x = clamp(rect.x, 0, Math.max(0, boxCase.width - rect.w));
      rect.y = clamp(rect.y, 0, Math.max(0, boxCase.height - rect.h));
      const bound = railList.length ? bindRail(board, {...item.device, mm:{...rect}}) : null;
      if (bound) {
        rect.x = clamp(bound.x, 0, Math.max(0, boxCase.width - rect.w));
        rect.y = clamp(bound.y, 0, Math.max(0, boxCase.height - rect.h));
      }
      const blocked = candidate => placed.some(other => overlaps(candidate, other, clearance));
      if (blocked(rect)) {
        let found = false;
        for (let y = 0; y <= boxCase.height - rect.h && !found; y += 5) {
          for (let x = 0; x <= boxCase.width - rect.w && !found; x += pitch) {
            const candidate = {...rect, x:snap(x, 5), y:snap(y, 5)};
            if (!blocked(candidate)) { rect.x = candidate.x; rect.y = candidate.y; found = true; }
          }
        }
      }
      placed.push(rect);
      item.rect = rect;
    }
    return {...board, devices:(board.devices || []).map((device, index) => ({
      ...device, mm:{...list[index].rect, rotation:list[index].rect.rotation || device.mm?.rotation || 0}}))};
  }

  // Свободное место для нового аппарата: справа от последнего на рейке,
  // иначе ниже, с проверкой наложений.
  function freeSpot(board, spec) {
    const boxCase = caseOf(board);
    const size = box(spec);
    const list = (board.devices || []).map(device => ofBoard(board, device));
    const railList = rails(board);
    const candidates = [];
    if (railList.length) {
      for (const rail of railList) {
        for (let x = rail.x; x + size.w <= Math.min(boxCase.width, rail.x + (rail.w || boxCase.width)); x += pitch) {
          candidates.push({x:snap(x, 5), y:rail.y});
        }
      }
    }
    for (let y = 20; y + size.h <= boxCase.height - 20; y += 10) {
      for (let x = 20; x + size.w <= boxCase.width - 20; x += 10) candidates.push({x, y});
    }
    for (const candidate of candidates) {
      const rect = {x:candidate.x, y:candidate.y, w:size.w, h:size.h};
      if (!list.some(other => overlaps(rect, other, clearance))) return candidate;
    }
    return {x:20, y:20};
  }

  // Ближайший свободный ряд и место для модели: физическая позиция не влияет
  // на электрические связи, только на план.
  function slotFor(board, spec, at) {
    const rows = board.rows || [];
    for (let row = 0; row < rows.length; row++) {
      for (let slot = 0; slot + spec.width <= rows[row]; slot++) {
        const used = (board.devices || []).some(device => {
          const part = (typeof Studio !== 'undefined' ? Studio.catalog.devices[device.part] : null) || {width:1};
          return device.row === row && slot < device.slot + part.width && device.slot < slot + spec.width;
        });
        if (!used) return {row, slot};
      }
    }
    void at;
    return null;
  }

  return {pitch, clearance, box, of, ofBoard, rails, bindRail, terminals, terminal, overlaps, mountBox,
    audit, autoFix, freeSpot, slotFor, caseOf};
})();

if (typeof module !== 'undefined') module.exports = StudioPlacement;
