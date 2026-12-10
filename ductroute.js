'use strict';

// Автоматическая прокладка проводников через кабельные каналы.
// Сеть строится по каналам корпуса: отрезки, пересечения, проекции клемм.
// Маршрут ищется по графу с учётом препятствий, заполнения каналов,
// разделения силовых и управляющих цепей и радиуса изгиба.
const StudioDuctRoute = (() => {
  const H = typeof module === 'undefined' ? StudioHardware : require('./hardware.js');
  const P = typeof module === 'undefined' ? StudioPlacement : require('./placement.js');
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const round = (value, digits = 0) => Number(Number(value).toFixed(digits));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const powerPhases = new Set(['L', 'L1', 'L2', 'L3']);

  function isDuct(item) {
    const spec = H.types[item.type];
    return !!spec && spec.category === 'Каналы';
  }

  // Осевые линии каналов: горизонтальный канал — по центру высоты.
  function ducts(board) {
    return (board.mountings || []).filter(isDuct).map(item => {
      const turned = item.rotation === 90 || item.rotation === 270;
      const w = turned ? item.h : item.w, h = turned ? item.w : item.h;
      const spec = H.types[item.type];
      const horizontal = w >= h;
      return {
        id:item.id, name:item.label || spec.name, horizontal,
        width:horizontal ? w : h, depth:spec.d,
        x1:horizontal ? item.x : item.x + w / 2,
        y1:horizontal ? item.y + h / 2 : item.y,
        x2:horizontal ? item.x + w : item.x + w / 2,
        y2:horizontal ? item.y + h / 2 : item.y + h,
        x:item.x, y:item.y, w, h, depth:spec.d,
        // Полезная площадь канала: 35 % габарита с учётом крышки и монтажа.
        area:Math.max(100, Math.round(w * spec.d * 0.35)),
        capacity:Math.max(1, Math.floor(w * spec.d * 0.35 / 12)),
      };
    });
  }

  // Сечение проводника с изоляцией, мм²: нужно для заполнения канала и радиуса.
  function wireArea(section) {
    const copper = Math.max(0.14, Number(section) || 1.5);
    const diameter = Math.sqrt(copper / Math.PI) * 2 + 1.2;
    return Math.PI * diameter * diameter / 4;
  }

  // Наружный диаметр провода с изоляцией, мм: медь плюс 1,2 мм изоляции.
  function diameterOf(section) {
    const copper = Math.max(0.14, Number(section) || 1.5);
    return round(Math.sqrt(copper / Math.PI) * 2 + 1.2, 2);
  }

  function radiusOf(section) {
    return Math.max(4, diameterOf(section) * 3);
  }

  function classOf(link) {
    if (link.phase && powerPhases.has(link.phase)) return 'power';
    if (!link.phase && (Number(link.section) || 0) >= 4) return 'power';
    return 'control';
  }

  function onDuct(duct, point) {
    if (duct.horizontal) {
      return point.x >= Math.min(duct.x1, duct.x2) - 1 && point.x <= Math.max(duct.x1, duct.x2) + 1
        ? {x:point.x, y:duct.y1} : null;
    }
    return point.y >= Math.min(duct.y1, duct.y2) - 1 && point.y <= Math.max(duct.y1, duct.y2) + 1
      ? {x:duct.x1, y:point.y} : null;
  }

  // Точка входа в канал: проекция клеммы на ось канала.
  function projection(duct, point) {
    if (duct.horizontal) {
      return {x:Math.max(Math.min(duct.x1, duct.x2), Math.min(Math.max(duct.x1, duct.x2), point.x)), y:duct.y1};
    }
    return {x:duct.x1, y:Math.max(Math.min(duct.y1, duct.y2), Math.min(Math.max(duct.y1, duct.y2), point.y))};
  }

  function devicesOf(board) {
    const catalog = (typeof Studio !== 'undefined' ? Studio.catalog : M.catalog);
    return (board.devices || []).map(device => ({
      device, rect:P.ofBoard(board, device, catalog.devices[device.part]),
      spec:catalog.devices[device.part] || {},
    }));
  }

  function hitsDevice(a, b, devices, ignore) {
    const box = {x:Math.min(a.x, b.x), y:Math.min(a.y, b.y),
      w:Math.abs(a.x - b.x), h:Math.abs(a.y - b.y)};
    return devices.some(item => item.device.id !== ignore && item.device.id !== ignore &&
      !(box.w === 0 && box.h === 0) && P.overlaps(box, item.rect, -1));
  }

  // Граф каналов: узлы в пересечениях и на концах, рёбра между соседними узлами.
  function network(board) {
    const list = ducts(board);
    const nodes = [], edges = [];
    const addNode = (point, ductId) => {
      const existing = nodes.find(node => Math.abs(node.x - point.x) < 0.5 && Math.abs(node.y - point.y) < 0.5);
      if (existing) { if (ductId && !existing.ducts.includes(ductId)) existing.ducts.push(ductId); return existing; }
      const node = {id:nodes.length, x:round(point.x, 1), y:round(point.y, 1), ducts:ductId ? [ductId] : []};
      nodes.push(node);
      return node;
    };
    for (const duct of list) {
      duct.nodes = [addNode({x:duct.x1, y:duct.y1}, duct.id), addNode({x:duct.x2, y:duct.y2}, duct.id)];
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.horizontal === b.horizontal) continue;
        const h = a.horizontal ? a : b, v = a.horizontal ? b : a;
        const x = v.x1, y = h.y1;
        const withinH = x >= Math.min(h.x1, h.x2) - 1 && x <= Math.max(h.x1, h.x2) + 1;
        const withinV = y >= Math.min(v.y1, v.y2) - 1 && y <= Math.max(v.y1, v.y2) + 1;
        if (!withinH || !withinV) continue;
        const node = addNode({x, y}, h.id);
        if (!node.ducts.includes(v.id)) node.ducts.push(v.id);
        h.nodes.push(node); v.nodes.push(node);
      }
    }
    for (const duct of list) {
      const unique = [...new Set(duct.nodes)].sort((a, b) =>
        duct.horizontal ? a.x - b.x : a.y - b.y);
      for (let i = 1; i < unique.length; i++) {
        const a = unique[i - 1], b = unique[i];
        if (a === b) continue;
        edges.push({a:a.id, b:b.id, duct:duct.id,
          length:dist(a, b), weight:dist(a, b)});
      }
    }
    return {ducts:list, nodes, edges};
  }

  // Поиск маршрута по графу: состояние (узел, направление), штраф за поворот,
  // загрузку канала и смешение силовых и управляющих цепей.
  function shortest(net, start, goal, options) {
    const {occupancy = new Map(), klass = 'control', radius = 6} = options || {};
    const adjacency = new Map();
    for (const edge of net.edges) {
      if (!adjacency.has(edge.a)) adjacency.set(edge.a, []);
      if (!adjacency.has(edge.b)) adjacency.set(edge.b, []);
      adjacency.get(edge.a).push({to:edge.b, edge, reverse:false});
      adjacency.get(edge.b).push({to:edge.a, edge, reverse:true});
    }
    const dirOf = (from, to) => {
      const a = net.nodes[from], b = net.nodes[to];
      return Math.abs(a.x - b.x) >= Math.abs(a.y - b.y) ? (b.x >= a.x ? 0 : 2) : (b.y >= a.y ? 1 : 3);
    };
    const ductById = new Map(net.ducts.map(duct => [duct.id, duct]));
    const key = (node, dir) => node + ':' + dir;
    const best = new Map(), open = [{node:start, dir:-1, cost:0, estimate:0, path:[]}];
    best.set(key(start, -1), 0);
    while (open.length) {
      open.sort((a, b) => (a.cost + a.estimate) - (b.cost + b.estimate));
      const current = open.shift();
      if (current.node === goal) {
        const points = current.path.map(id => ({x:net.nodes[id].x, y:net.nodes[id].y}));
        return points;
      }
      for (const step of adjacency.get(current.node) || []) {
        const nextDir = dirOf(current.node, step.to);
        const duct = ductById.get(step.edge.duct);
        const load = occupancy.get(step.edge.duct) || {power:0, control:0, wires:0};
        const fill = Math.min(1, load.wires / Math.max(1, duct?.capacity || 1));
        const mixed = klass === 'power' ? load.control : load.power;
        let cost = current.cost + step.edge.length * (1 + fill * 0.8) + (mixed ? 260 : 0);
        if (current.dir >= 0 && current.dir !== nextDir) {
          const armA = current.path.length ? dist(net.nodes[current.path.at(-1)], net.nodes[current.node]) : 0;
          cost += 12 + Math.max(0, radius - armA) * 4;
        }
        const nextKey = key(step.to, nextDir);
        if (best.has(nextKey) && best.get(nextKey) <= cost) continue;
        best.set(nextKey, cost);
        open.push({node:step.to, dir:nextDir, cost,
          estimate:dist(net.nodes[step.to], net.nodes[goal]) * 1.05,
          path:[...current.path, step.to]});
      }
      if (best.size > 4000) break;
    }
    return null;
  }

  function simplify(points) {
    const out = [];
    for (const point of points) {
      const last = out.at(-1);
      if (last && Math.abs(last.x - point.x) < 0.5 && Math.abs(last.y - point.y) < 0.5) continue;
      const prev = out.at(-2);
      if (prev && last) {
        const collinear = (Math.abs(prev.x - last.x) < 0.5 && Math.abs(last.x - point.x) < 0.5) ||
          (Math.abs(prev.y - last.y) < 0.5 && Math.abs(last.y - point.y) < 0.5);
        if (collinear) out.pop();
      }
      out.push(point);
    }
    return out;
  }

  function elbow(from, to) {
    if (Math.abs(from.x - to.x) < 0.5 || Math.abs(from.y - to.y) < 0.5) return [to];
    return [{x:to.x, y:from.y}, to];
  }

  // Маршрут одного провода. Если путь через каналы не найден, остаётся
  // ортогональный обход и предупреждение: маршрут требует ручной проверки.
  function routeWire(board, link, options = {}) {
    const catalog = (typeof Studio !== 'undefined' ? Studio.catalog : M.catalog);
    const devices = devicesOf(board);
    const map = new Map(devices.map(item => [item.device.id, item]));
    const a = map.get(link.a.device), b = map.get(link.b.device);
    if (!a || !b) return null;
    const from = P.terminal(a.device, link.a.pin, catalog.devices[a.device.part]);
    const to = P.terminal(b.device, link.b.pin, catalog.devices[b.device.part]);
    if (!from || !to) return null;
    const net = options.network || network(board);
    const klass = classOf(link);
    const radius = radiusOf(link.section);
    const warnings = [];
    // Клемма → ближайшая точка канала.
    const candidates = [];
    // Канал должен быть со стороны клеммы: верхняя клемма — канал выше,
    // нижняя — ниже. Иначе провод проходит сквозь аппарат.
    const fitsSide = (duct, terminal) => terminal.side === 'top'
      ? duct.y1 <= terminal.y - 4 : duct.y1 >= terminal.y + 4;
    for (const duct of net.ducts) {
      if (fitsSide(duct, from)) {
        const point = projection(duct, from);
        const distance = dist(from, point);
        if (distance <= 320 && !hitsDevice(from, point, devices, a.device.id)) {
          candidates.push({duct, point, distance, side:'from'});
        }
      }
      if (fitsSide(duct, to)) {
        const target = projection(duct, to);
        const targetDistance = dist(to, target);
        if (targetDistance <= 320 && !hitsDevice(to, target, devices, b.device.id)) {
          candidates.push({duct, point:target, distance:targetDistance, side:'to'});
        }
      }
    }
    const entries = candidates.filter(item => item.side === 'from');
    const exits = candidates.filter(item => item.side === 'to');
    let best = null;
    for (const entry of entries) {
      for (const exit of exits) {
        const startNode = nodeNear(net, entry.point, entry.duct.id);
        const goalNode = nodeNear(net, exit.point, exit.duct.id);
        if (!startNode || !goalNode) continue;
        const path = shortest(net, startNode.id, goalNode.id, {occupancy:options.occupancy, klass, radius});
        if (!path) continue;
        const last = path.length ? path.at(-1) : entry.point;
        const points = simplify([from, ...elbow(from, entry.point), ...path,
          ...elbow(last, to), to]);
        const length = points.slice(1).reduce((sum, point, index) => sum + dist(points[index], point), 0);
        const cost = length + entry.distance + exit.distance;
        if (!best || cost < best.cost) best = {cost, points, length,
          ducts:[entry.duct.id, exit.duct.id, ...ductsOn(net, path)], entry, exit};
      }
    }
    if (!best) {
      const points = simplify([from, ...elbow(from, {x:to.x, y:from.y}), to]);
      warnings.push('Нет пути через каналы: проложен обход по прямой, проверьте вручную.');
      best = {points, length:points.slice(1).reduce((sum, point, index) => sum + dist(points[index], point), 0),
        ducts:[], entry:null, exit:null, fallback:true};
    }
    // Радиус изгиба: короткое плечо у поворота не даёт изогнуть провод.
    for (let index = 1; index < best.points.length - 1; index++) {
      const prev = best.points[index - 1], point = best.points[index], next = best.points[index + 1];
      const turn = (Math.abs(prev.x - point.x) < 0.5 && Math.abs(point.y - next.y) < 0.5) ||
        (Math.abs(prev.y - point.y) < 0.5 && Math.abs(point.x - next.x) < 0.5);
      if (!turn) continue;
      if (Math.min(dist(prev, point), dist(point, next)) < radius) {
        warnings.push('Изгиб ближе радиуса ' + round(radius, 1) + ' мм.');
        break;
      }
    }
    return {...best, link, klass, radius, warnings:[...new Set(warnings)]};
  }

  function nodeNear(net, point, ductId) {
    const duct = net.ducts.find(item => item.id === ductId);
    if (!duct) return null;
    const node = net.nodes.find(item => Math.abs(item.x - point.x) < 0.6 && Math.abs(item.y - point.y) < 0.6);
    if (node) return node;
    // Проекция между узлами: добавляем временный узел на отрезке канала.
    const along = duct.horizontal ? (a, b) => a.x - b.x : (a, b) => a.y - b.y;
    const on = net.nodes.filter(item => item.ducts.includes(ductId));
    on.sort((a, b) => Math.abs(along(a, point)) - Math.abs(along(b, point)));
    return on[0] || null;
  }

  function ductsOn(net, points) {
    const ids = [];
    for (let i = 1; i < points.length; i++) {
      for (const duct of net.ducts) {
        const a = onDuct(duct, points[i - 1]), b = onDuct(duct, points[i]);
        if (a && b && !ids.includes(duct.id)) ids.push(duct.id);
      }
    }
    return ids;
  }

  // Все провода щита. Заполнение каналов растёт по мере прокладки.
  function routeAll(board, options = {}) {
    const net = network(board);
    const occupancy = new Map();
    const routes = [], unresolved = [];
    const catalog = (typeof Studio !== 'undefined' ? Studio.catalog : M.catalog);
    const byId = new Map((board.devices || []).map(device => [device.id, device]));
    for (const link of board.links || []) {
      if (link.routeLocked && Array.isArray(link.route) && link.route.length >= 2) {
        const length = link.route.slice(1).reduce((sum, point, index) =>
          sum + dist(link.route[index], point), 0);
        const result = {link, points:link.route, length, ducts:[], klass:classOf(link),
          warnings:[], locked:true, fallback:false};
        routes.push(result);
        note(result, occupancy, net);
        continue;
      }
      const route = routeWire(board, link, {net, occupancy});
      if (!route) { unresolved.push(link); continue; }
      routes.push(route);
      note(route, occupancy, net);
    }
    // Заполнение считается по площади проводников, а не только по их числу:
    // толстый кабель занимает место нескольких тонких.
    const fill = net.ducts.map(duct => {
      const load = occupancy.get(duct.id) || {wires:0, power:0, control:0, area:0};
      const percent = Math.round(100 * load.area / Math.max(1, duct.area));
      return {id:duct.id, name:duct.name, capacity:duct.capacity, used:load.wires,
        areaUsed:round(load.area, 1), areaTotal:duct.area, percent,
        power:load.power, control:load.control,
        impossible:percent > 100,
      };
    });
    // Невозможная прокладка: канал переполнен или проводник не прошёл по радиусу.
    for (const duct of fill) {
      if (!duct.impossible) continue;
      for (const route of routes) {
        if (!route.ducts || !route.ducts.includes(duct.id)) continue;
        route.warnings = [...new Set([...(route.warnings || []),
          'Канал «' + duct.name + '» переполнен: ' + duct.percent + ' % площади. Провод не помещается.'])];
      }
    }
    void catalog; void byId;
    return {routes, unresolved, fill, ducts:net.ducts, occupancy};
  }

  function note(route, occupancy, net) {
    if (!route.ducts || !route.ducts.length) return;
    const area = wireArea(route.link.section);
    for (const id of [...new Set(route.ducts)]) {
      const load = occupancy.get(id) || {wires:0, power:0, control:0, area:0};
      load.wires += 1;
      load.area += area;
      load[route.klass] = (load[route.klass] || 0) + 1;
      occupancy.set(id, load);
    }
    void net;
  }

  // Фактическая длина: трасса, технологический запас и запас на разделку.
  function lengthOf(route, options = {}) {
    const marginPercent = Number(options.marginPercent ?? 10);
    const reserveMm = Number(options.reserveMm ?? 150);
    const routeMm = Number(route.length) || 0;
    const total = routeMm * (1 + marginPercent / 100) + reserveMm;
    return {routeMm:round(routeMm, 1), marginPercent, reserveMm,
      totalMm:round(total, 1), totalM:round(total / 1000, 2)};
  }

  // Ведомость проводов: марка, сечение, цвет, длина, контакты.
  function schedule(board, result, options = {}) {
    const catalog = (typeof Studio !== 'undefined' ? Studio.catalog : M.catalog);
    const byId = new Map((board.devices || []).map(device => [device.id, device]));
    return result.routes.map(route => {
      const a = byId.get(route.link.a.device), b = byId.get(route.link.b.device);
      const length = lengthOf(route, options);
      return {
        id:route.link.id, tag:route.link.tag,
        mark:route.link.mark || 'Провод',
        section:route.link.section ?? null,
        color:route.link.color || 'blue',
        phase:route.link.phase || '',
        from:a ? a.tag : '—', fromPin:route.link.a.pin,
        to:b ? b.tag : '—', toPin:route.link.b.pin,
        routeMm:length.routeMm, totalMm:length.totalMm, totalM:length.totalM,
        locked:route.link.routeLocked === true,
        klass:route.klass, warnings:route.warnings || [],
        deviceName:a ? (catalog.devices[a.part]?.name || '') : '',
      };
    });
  }

  return {ducts, network, routeWire, routeAll, schedule, lengthOf, wireArea, radiusOf, diameterOf,
    classOf, isDuct, simplify};
})();

if (typeof module !== 'undefined') module.exports = StudioDuctRoute;
