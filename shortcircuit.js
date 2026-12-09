'use strict';

// Расчёт токов короткого замыкания в сети низкого напряжения.
// Метод: IEC 60909-0:2016 (расчёт по эквивалентной схеме, коэффициенты c),
// проверки: IEC 60364-4-41 (автоматическое отключение), IEC 60364-4-43 (защита
// проводников от перегрузки и КЗ), ГОСТ IEC 60898-1 / 60947-2 (отключающая способность).
// Это инженерная оценка по паспортным данным, а не проект КЗ в смысле IEC 60909-4.
const StudioShortCircuit = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const U = typeof module === 'undefined' ? StudioMulti : require('./multi.js');
  const rho = Object.freeze({copper:0.0175, aluminium:0.028});
  const xCable = 0.08;            // мОм/м, ориентировочное индуктивное сопротивление кабеля
  const cMax = 1.1, cMin = 0.95;  // IEC 60909-0, таблица 1, сеть 230/400 В
  const round = (value, digits = 2) => Number(value.toFixed(digits));
  const sources = Object.freeze({
    method:'IEC 60909-0:2016 (коэффициенты c, эквивалентная схема)',
    disconnection:'IEC 60364-4-41:2005+AMD1:2017, п. 411.3 (автоматическое отключение)',
    thermal:'IEC 60364-4-43:2008+AMD1:2014, таблица 43.1 (k для проводников)',
    breaker:'ГОСТ IEC 60898-1-2020, ГОСТ IEC 60947-2-2019 (отключающая способность, кривые)',
  });
  const kFactors = Object.freeze({'copper:pvc':115, 'aluminium:pvc':76, 'copper:xlpe':143, 'aluminium:xlpe':94});
  const curveFactor = Object.freeze({B:5, C:10, D:20});
  const sections = Object.freeze([1.5,2.5,4,6,10,16,25,35,50,70,95,120,150,185,240,300]);

  function transformerZ({kVA, uk, voltage = 400}) {
    if (!(kVA > 0)) throw Error('Мощность трансформатора должна быть больше нуля.');
    if (!(uk > 0)) throw Error('Напряжение КЗ трансформатора должно быть больше нуля.');
    const z = (uk / 100) * voltage * voltage / (kVA * 1000) * 1000; // мОм
    return {r:0, x:z, z, note:'ZT = (uk/100) · U² / S; активное сопротивление не задано'};
  }

  function gridZ({sk, voltage = 400}) {
    if (!(sk > 0)) throw Error('Мощность КЗ сети должна быть больше нуля.');
    const z = voltage * voltage / (sk * 1e6) * 1000; // мОм
    return {r:0, x:z, z, note:'ZQ = c · U² / S″k; принято X ≫ R'};
  }

  function cableZ(line, material) {
    const length = Number(line?.length) || 0;
    const section = Number(line?.cable?.section ?? line?.section) || 0;
    if (!(length > 0) || !(section > 0)) return null;
    const r = rho[material === 'aluminium' ? 'aluminium' : 'copper'] * length / section * 1000; // мОм
    const x = xCable * length;
    return {r, x, z:Math.hypot(r, x), length, section};
  }

  function breakerInfo(board) {
    const target = M.inletTarget(board);
    const device = target || (board.devices || []).find(item => /[BCD]\d+/.test(M.catalog.devices[item.part]?.rating || ''));
    if (!device) return null;
    const spec = M.catalog.devices[device.part] || {};
    const rating = /(?:^|\s)([BCD])(\d+)/.exec(spec.rating || '');
    return {device, spec, curve:rating ? rating[1] : null, amps:rating ? Number(rating[2]) : null,
      icn:Number(spec.icn) || null, icnSource:spec.icn ? (spec.source || 'каталог') : null};
  }

  // Полная схема замещения от источника до каждого щита.
  function analyze(p, options = {}) {
    const source = p.source && typeof p.source === 'object' ? p.source : null;
    const missing = [];
    let zSource;
    let sourceInfo = null;
    if (!source) {
      missing.push('Не заданы параметры питающей сети или трансформатора.');
    } else if (source.mode === 'grid') {
      if (!(Number(source.sk) > 0)) missing.push('Не задана мощность КЗ сети Sk″.');
      else {
        zSource = gridZ({sk:Number(source.sk)});
        sourceInfo = {type:'Сеть', sk:Number(source.sk), z:zSource, note:zSource.note};
      }
    } else {
      if (!(Number(source.kVA) > 0)) missing.push('Не задана мощность трансформатора.');
      if (!(Number(source.uk) > 0)) missing.push('Не задано напряжение КЗ трансформатора uk.');
      if (!missing.length) {
        zSource = transformerZ({kVA:Number(source.kVA), uk:Number(source.uk)});
        sourceInfo = {type:'Трансформатор', kVA:Number(source.kVA), uk:Number(source.uk), z:zSource, note:zSource.note};
      }
    }

    const nodes = [];
    const checks = [];
    if (zSource) {
      for (const board of M.allBoards(p)) {
        const chain = U.chain(p, board.id);
        let z = {r:zSource.r, x:zSource.x};
        const path = [];
        for (const link of chain.links) {
          const cable = cableZ(link.cable, link.cable.material);
          if (!cable) { missing.push('Нет сечения или длины линии ' + link.tag + '.'); continue; }
          z = {r:z.r + cable.r, x:z.x + cable.x};
          path.push({tag:link.tag, length:cable.length, section:cable.section, z:cable.z});
        }
        const zAbs = Math.hypot(z.r, z.x);
        // zAbs в мОм: результат сразу в килоамперах.
        const ik3max = cMax * 400 / (Math.sqrt(3) * zAbs);
        const ik3min = cMin * 400 / (Math.sqrt(3) * zAbs);
        const ik2 = cMin * 400 / (2 * zAbs);
        // Однофазное КЗ в системе TN: петля «фаза — PE»; PE принят равным фазному проводнику.
        const zLoop = Math.hypot(z.r * 2, z.x * 2);
        const ik1 = cMin * 230 / zLoop;
        const breaker = breakerInfo(board);
        const node = {board, path, z:{...z, abs:zAbs}, ik3max:round(ik3max), ik3min:round(ik3min),
          ik2:round(ik2), ik1:round(ik1), breaker};
        nodes.push(node);

        // Отключающая способность вводного аппарата.
        if (breaker) {
          if (breaker.icn) {
            checks.push({board:board.id, name:'Отключающая способность · ' + board.designation,
              pass:breaker.icn >= ik3max, level:breaker.icn >= ik3max ? 'ok' : 'critical',
              detail:'Icn = ' + breaker.icn + ' кА (' + breaker.spec.name + '), I″k = ' + round(ik3max, 1) +
                ' кА в точке ввода; ' + sources.breaker});
          } else {
            checks.push({board:board.id, name:'Отключающая способность · ' + board.designation,
              pass:false, level:'nodata',
              detail:'I″k = ' + round(ik3max, 1) + ' кА. Отключающая способность аппарата не внесена в каталог — проверьте по паспорту.'});
          }
          // Автоматическое отключение при КЗ на вводе щита.
          if (breaker.curve && breaker.amps) {
            const ia = curveFactor[breaker.curve] * breaker.amps;
            const zsMax = 230 / ia * 1000; // мОм
            const zs = zAbs * 2;
            checks.push({board:board.id, name:'Автоматическое отключение · ' + board.designation,
              pass:zs <= zsMax, level:zs <= zsMax ? 'ok' : 'critical', source:sources.disconnection,
              detail:'Zs = ' + round(zs) + ' мОм, Zs.max = ' + round(zsMax) +
                ' мОм (Ia = ' + breaker.curve + breaker.amps + ' А). ' + sources.disconnection});
          }
        } else {
          missing.push('Не определён вводной аппарат щита ' + board.designation + '.');
        }
      }
    }

    // Термическая стойкость отходящих линий при КЗ на шинах щита.
    if (zSource) {
      for (const board of M.allBoards(p)) {
        const node = nodes.find(item => item.board.id === board.id);
        if (!node) continue;
        for (const line of board.lines || []) {
          const section = Number(line.cable?.section);
          if (!(section > 0)) continue;
          const material = line.cable?.material === 'aluminium' ? 'aluminium' : 'copper';
          const insulation = line.insulation === 'xlpe' ? 'xlpe' : 'pvc';
          const k = kFactors[material + ':' + insulation];
          // Ток КЗ за кабелем линии, а не на шинах щита.
          const lineCable = cableZ(line, line.cable?.material);
          const zLine = lineCable ? Math.hypot(node.z.r + lineCable.r, node.z.x + lineCable.x) : node.z.abs;
          const amps = cMax * 400 / (Math.sqrt(3) * zLine) * 1000;
          const allowed = k * k * section * section / (amps * amps);
          // Время отключения: мгновенное при токе выше отсечки, иначе тепловая зона.
          const device = (board.devices || []).find(item => item.tag === line.device) || node.breaker?.device;
          const rating = /(?:^|\s)([BCD])(\d+)/.exec(M.catalog.devices[device?.part]?.rating || '');
          const threshold = rating ? curveFactor[rating[1]] * Number(rating[2]) : null;
          const tEst = threshold && amps >= threshold ? 0.01 : 0.1;
          const pass = allowed >= tEst;
          checks.push({board:board.id, name:'Термическая стойкость · ' + line.name,
            pass, level:pass ? 'ok' : 'nodata',
            detail:'k = ' + k + ' А·с^0,5/мм², S = ' + section + ' мм², I″k = ' + round(amps / 1000, 2) +
              ' кА: допустимое время ' + round(allowed, 4) + ' с, принято t = ' + tEst + ' с' +
              (pass ? '' : '; нужен I²t аппарата по каталогу производителя') + '; ' + sources.thermal});
        }
      }
    }

    const complete = missing.length === 0 && checks.every(check => check.level !== 'nodata');
    return {source, sourceInfo, nodes, checks, missing:[...new Set(missing)], complete,
      cMax, cMin, sources, formulas:[
        'ZQ = c · U² / S″k',
        'ZT = (uk/100) · U² / S',
        'Zk = ZQ + Σ(Rкаб + jXкаб)',
        'I″k3 = c · U / (√3 · Zk)',
        'Ik2 = c · U / (2 · Zk)',
        'Ik1 = c · U0 / (Zф + Zpe)',
        'k² · S² ≥ I² · t',
        'Zs ≤ U0 / Ia',
      ]};
  }

  // Оценка тока КЗ в произвольной точке линии (для проверки отходящих линий).
  function atLine(p, boardId, line) {
    const base = analyze(p);
    const node = base.nodes.find(item => item.board.id === boardId);
    if (!node || !line) return null;
    const cable = cableZ(line, line.cable?.material);
    const z = cable ? Math.hypot(node.z.r + cable.r, node.z.x + cable.x) : node.z.abs;
    return {z, ik3:round(cMax * 400 / (Math.sqrt(3) * z)), ik1:round(cMin * 230 / (2 * z))};
  }

  return {analyze, atLine, transformerZ, gridZ, cableZ, breakerInfo, kFactors, curveFactor,
    sections, sources, cMax, cMin};
})();

if (typeof module !== 'undefined') module.exports = StudioShortCircuit;
