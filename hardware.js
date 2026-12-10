'use strict';

// Физические монтажные элементы щита: рейки, панели, каналы, шины, клеммы,
// блоки, сальники, вентиляция, дверная арматура.
// Размеры — типовые для класса изделий, в миллиметрах. Точный размер конкретной
// модели указывает производитель; для типовых позиций стоит пометка typical.
const StudioHardware = (() => {
  const types = ({
    dinRail:      {name:'DIN-рейка 35×7,5', category:'Рейки', w:1000,h:35,d:7.5, source:'IEC 60715:2017', typical:false},
    dinRail15:    {name:'DIN-рейка 35×15', category:'Рейки', w:1000,h:35,d:15, source:'IEC 60715:2017', typical:false},
    endStop:      {name:'Ограничитель рейки', category:'Рейки', w:10,h:45,d:35, source:'IEC 60715:2017', typical:true},
    backPanel:    {name:'Монтажная панель', category:'Панели', w:500,h:600,d:2, source:'IEC 62208:2011', typical:true},
    duct60:       {name:'Кабельный канал 60×40', category:'Каналы', w:2000,h:60,d:40, source:'IEC 61084-2-3:2017', typical:true},
    duct40:       {name:'Кабельный канал 40×40', category:'Каналы', w:2000,h:40,d:40, source:'IEC 61084-2-3:2017', typical:true},
    ductSlot:     {name:'Перфорированный канал 80×60', category:'Каналы', w:2000,h:80,d:60, source:'IEC 61084-2-3:2017', typical:true},
    busN:         {name:'Шина N 12×3, 10 винтов', category:'Шины', w:180,h:12,d:3, source:'IEC 60947-7-1:2009', typical:true},
    busPE:        {name:'Шина PE 12×3, 10 винтов', category:'Шины', w:180,h:12,d:3, source:'IEC 60947-7-1:2009', typical:true},
    busPEN:       {name:'Шина PEN 12×3', category:'Шины', w:180,h:12,d:3, source:'IEC 60947-7-1:2009', typical:true},
    busNInsulated:{name:'Изолированная шина N', category:'Шины', w:180,h:22,d:12, source:'IEC 60947-7-1:2009', typical:true},
    terminal:     {name:'Клеммник проходной 6 мм²', category:'Клеммы', w:6.2,h:60,d:50, source:'IEC 60947-7-1:2009', typical:true},
    terminalMulti:{name:'Клеммник многоуровневый 3 уровня', category:'Клеммы', w:12.4,h:75,d:55, source:'IEC 60947-7-1:2009', typical:true},
    terminalPE:   {name:'Клемма PE на рейку', category:'Клеммы', w:6.2,h:60,d:50, source:'IEC 60947-7-1:2009', typical:true},
    block:        {name:'Распределительный блок 125 А', category:'Блоки', w:70,h:90,d:50, source:'IEC 60947-7-1:2009', typical:true},
    crossModule:  {name:'Кросс-модуль 10 пар', category:'Блоки', w:90,h:70,d:45, source:'IEC 60947-7-1:2009', typical:true},
    comb1:        {name:'Гребёнчатая шина 1P, 12 модулей', category:'Шины', w:210,h:10,d:20, source:'IEC 60947-7-1:2009', typical:true},
    comb3:        {name:'Гребёнчатая шина 3P+N, 12 модулей', category:'Шины', w:210,h:40,d:25, source:'IEC 60947-7-1:2009', typical:true},
    glandM20:     {name:'Кабельный сальник M20', category:'Вводы', w:26,h:26,d:30, source:'IEC 62444:2010', typical:true},
    glandM25:     {name:'Кабельный сальник M25', category:'Вводы', w:32,h:32,d:35, source:'IEC 62444:2010', typical:true},
    entry:        {name:'Кабельный ввод с мембраной', category:'Вводы', w:80,h:60,d:30, source:'IEC 62208:2011', typical:true},
    plug:         {name:'Заглушка модуля', category:'Заглушки', w:17.5,h:45,d:10, source:'IEC 60715:2017', typical:true},
    clamp:        {name:'Кабельное крепление (стяжка)', category:'Крепления', w:20,h:20,d:8, source:'', typical:true},
    fan:          {name:'Вентилятор 120×120', category:'Вентиляция', w:120,h:120,d:38, source:'IEC 62208:2011', typical:true},
    grille:       {name:'Вентиляционная решётка 150×150', category:'Вентиляция', w:150,h:150,d:10, source:'IEC 62208:2011', typical:true},
    thermostat:   {name:'Термостат щита 0…60 °C', category:'Климат', w:65,h:45,d:40, source:'IEC 60730-2-9:2015', typical:true},
    heater:       {name:'Нагреватель щита 50 Вт', category:'Климат', w:100,h:70,d:60, source:'IEC 60335-2-30:2009', typical:true},
    doorButton:   {name:'Кнопка управления на дверь', category:'Дверь', w:22,h:22,d:30, source:'IEC 60947-5-1:2016', typical:true},
    doorLamp:     {name:'Лампа индикации на дверь', category:'Дверь', w:22,h:22,d:30, source:'IEC 60947-5-1:2016', typical:true},
    doorSelector: {name:'Переключатель на дверь', category:'Дверь', w:30,h:30,d:40, source:'IEC 60947-5-1:2016', typical:true},

    // Schneider Electric Linergy TR: реальные аксессуары клеммных колодок.
    trEndPlate22: {name:'Заглушка Linergy TR NSYTRAC22', category:'Клеммы', w:2.2,h:47.5,d:47.7,
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      typical:false, brand:'Schneider Electric', sku:'NSYTRAC22', fits:['seTrv22','seTrv22pe']},
    trEndPlate42: {name:'Заглушка Linergy TR NSYTRACE24', category:'Клеммы', w:2.2,h:47.5,d:47.7,
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      typical:false, brand:'Schneider Electric', sku:'NSYTRACE24', fits:['seTrv42','seTrv42pe','seTrv42sc']},
    trPartition42: {name:'Разделительная пластина NSYTRAPE24', category:'Клеммы', w:2,h:47.5,d:47.7,
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      typical:false, brand:'Schneider Electric', sku:'NSYTRAPE24', fits:['seTrv42','seTrv42pe']},
    trStopClip:  {name:'Фиксатор рейки NSYTRAAB35', category:'Рейки', w:5.2,h:47.5,d:47.7,
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      typical:false, brand:'Schneider Electric', sku:'NSYTRAAB35'},
    trStopScrew: {name:'Фиксатор рейки NSYTRAABV35', category:'Рейки', w:9.5,h:47.5,d:47.7,
      source:'https://cdn-storage-product-mdm-dam-prod-eastus-01.azureedge.net/pdf/D12000156839477.pdf',
      typical:false, brand:'Schneider Electric', sku:'NSYTRAABV35'},
  });
  // Винтовые шины N и PE по числу контактов. Шаг контактов 9 мм — типовой,
  // каталожный размер конкретной шины проверяют по документу производителя.
  for (const count of [4,6,8,10,12,14,16,18,20,24]) {
    const width = count * 9;
    types['busN' + count] = {name:'Шина N, ' + count + ' контактов', category:'Шины', w:width,h:12,d:12,
      source:'IEC 60947-7-1:2009', typical:true, contacts:count, pole:'N'};
    types['busPE' + count] = {name:'Шина PE, ' + count + ' контактов', category:'Шины', w:width,h:12,d:12,
      source:'IEC 60947-7-1:2009', typical:true, contacts:count, pole:'PE'};
  }
  Object.freeze(types);
  const categories = Object.freeze([...new Set(Object.values(types).map(item => item.category))]);
  const rotations = Object.freeze([0, 90, 180, 270]);
  const round = value => Math.round(Number(value) || 0);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function normalizeMounting(raw, index = 0) {
    if (!raw || typeof raw !== 'object') throw Error('Монтажный элемент указан неверно.');
    const type = types[raw.type] ? raw.type : null;
    if (!type || !types[type]) throw Error('Неизвестный тип монтажного элемента.');
    const preset = types[type];
    const rotation = rotations.includes(raw.rotation) ? raw.rotation : 0;
    const turned = rotation === 90 || rotation === 270;
    const width = clamp(round(raw.w) || (turned ? preset.h : preset.w), 5, 3000);
    const height = clamp(round(raw.h) || (turned ? preset.w : preset.h), 5, 3000);
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 40) : 'm-' + (index + 1),
      type, x: clamp(round(raw.x), 0, 5000), y: clamp(round(raw.y), 0, 5000),
      w: width, h: height, rotation,
      label: typeof raw.label === 'string' ? raw.label.trim().slice(0, 40) : '',
      note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 120) : '',
      coverOpen: raw.coverOpen === true,
    };
  }

  // Корпус: реальные размеры в мм, а не только число модулей.
  function normalizeCase(raw) {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'object') throw Error('Корпус указан неверно.');
    const dim = (value, min, max, fallback) => {
      const number = Number(value);
      return Number.isFinite(number) ? clamp(Math.round(number), min, max) : fallback;
    };
    const materials = ['steel','stainless','plastic','polyester'];
    return {
      width: dim(raw.width, 150, 3000, 600),
      height: dim(raw.height, 150, 3000, 800),
      depth: dim(raw.depth, 60, 1000, 200),
      material: materials.includes(raw.material) ? raw.material : 'steel',
      ip: typeof raw.ip === 'string' && /^IP\s?\d{2}$/.test(raw.ip.trim().toUpperCase())
        ? raw.ip.trim().toUpperCase().replace('IP', 'IP') : 'IP31',
      ventilation: raw.ventilation === 'forced' ? 'forced' : raw.ventilation === 'passive' ? 'passive' : 'none',
      enclosure: typeof raw.enclosure === 'string' ? raw.enclosure.slice(0, 60) : '',
      typical: raw.typical !== false,
    };
  }

  function list(category) {
    return Object.entries(types)
      .filter(([, item]) => !category || item.category === category)
      .map(([key, item]) => ({key, ...item}));
  }

  // Пересечение двух прямоугольников в мм.
  function overlaps(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  // Аудит размещения: выход за корпус и наложения элементов.
  function audit(mountings, boardCase) {
    const warnings = [];
    for (let i = 0; i < mountings.length; i++) {
      const item = mountings[i];
      const name = item.label || types[item.type].name;
      if (boardCase && (item.x + item.w > boardCase.width || item.y + item.h > boardCase.height)) {
        warnings.push({id: item.id, level: 'warning', text: name + ': выходит за корпус'});
      }
      for (let j = i + 1; j < mountings.length; j++) {
        const other = mountings[j];
        if (item.type === 'backPanel' || other.type === 'backPanel') continue;
        // Каналы стыкуются углами: пересечение двух каналов — норма.
        if (types[item.type].category === 'Каналы' && types[other.type].category === 'Каналы') continue;
        if (overlaps(item, other)) {
          warnings.push({id: item.id, level: 'warning',
            text: name + ' и ' + (other.label || types[other.type].name) + ': наложение'});
        }
      }
    }
    return warnings;
  }

  // Автоматическое исправление: вернуть элемент внутрь корпуса и сдвинуть
  // наложения вниз на свободное место.
  function autoFix(mountings, boardCase) {
    const placed = [];
    for (const item of mountings) {
      const next = {...item};
      if (boardCase) {
        next.x = clamp(next.x, 0, Math.max(0, boardCase.width - next.w));
        next.y = clamp(next.y, 0, Math.max(0, boardCase.height - next.h));
      }
      const blocked = candidate => placed.some(other =>
        other.type !== 'backPanel' && candidate.type !== 'backPanel' && overlaps(candidate, other));
      if (blocked(next)) {
        const maxX = boardCase ? Math.max(0, boardCase.width - next.w) : 3000;
        const maxY = boardCase ? Math.max(0, boardCase.height - next.h) : 3000;
        let found = false;
        for (let y = 0; y <= maxY && !found; y += 10) {
          for (let x = 0; x <= maxX && !found; x += 10) {
            const candidate = {...next, x, y};
            if (!blocked(candidate)) { next.x = x; next.y = y; found = true; }
          }
        }
      }
      placed.push(next);
    }
    return placed;
  }

  // Реальные корпуса с артикулами производителей. Размеры внесены только там,
  // где они есть в документе производителя; иначе dims = null и это видно
  // пользователю: подставлять типовой размер вместо паспортного нельзя.
  const enclosures = Object.freeze([
    {key:'abb-mistral41-24', brand:'ABB', name:'MISTRAL41 2×12', sku:'1SLM004100A1205',
      rows:[12,12], material:'plastic', ip:'IP65', dinCount:2, dims:null,
      doc:'https://library.e.abb.com/public/735f81bbf22f47a28413c7a392a2c7d0/A_ELSB_Cat_2022_23_Consumer%20units.pdf'},
    {key:'se-minipragma-24', brand:'Schneider Electric', name:'Mini Pragma 2×12', sku:'MIP22212',
      rows:[12,12], material:'plastic', ip:'IP40', dinCount:2, dims:null,
      doc:'https://www.se.com/ph/en/product/MIP22212/mini-pragma-recessed-enclosure-2-x-12-modules-plain-door/'},
    {key:'iek-prime-24', brand:'IEK', name:'PRIME ЩРН-П-24', sku:'MKP82-N-24-41-10',
      rows:[12,12], material:'plastic', ip:'IP41', dinCount:2, dims:null,
      doc:'https://www.iek.ru/upload/pictures/katalogi/metallicheskie-obolochki-i-plastikovye-boksy.pdf'},
    {key:'hager-volta-36', brand:'Hager', name:'Volta 3×12', sku:'VU36NC',
      rows:[12,12,12], material:'plastic', ip:'IP40', dinCount:3, dims:null,
      doc:'https://assets.hager.com/step-content/P/PDS_789307750101DE/Document/std.lang.all/VU36NC_0101_de-DE.pdf'},
    {key:'ekf-unix-24', brand:'EKF', name:'Unix 2×12', sku:'ux-2x12-n',
      rows:[12,12], material:'plastic', ip:'IP40', dinCount:2, dims:null,
      doc:'https://api.ekfgroup.com/storage/lsJYBJZ6Te0HioHxjY6Ow0xm1C43HlY4TiDUSPea.pdf'},
    {key:'dek-shchrn-24', brand:'DEKraft', name:'ЩРН-24', sku:'30203DEK',
      rows:[12,12], material:'steel', ip:'IP31', dinCount:2, dims:{width:300, height:400, depth:120},
      doc:'https://www.dek.ru/all-products/shchitovoe-oborudovanie-i-aksessuary/korpusa-shchitov-raspredelitelnie-navesnie-vstraivaemie-shchrn-shchrv'},
    {key:'dek-shchrn-36', brand:'DEKraft', name:'ЩРН-36', sku:'30204DEK',
      rows:[12,12,12], material:'steel', ip:'IP31', dinCount:3, dims:{width:300, height:520, depth:120},
      doc:'https://www.dek.ru/all-products/shchitovoe-oborudovanie-i-aksessuary/korpusa-shchitov-raspredelitelnie-navesnie-vstraivaemie-shchrn-shchrv'},
    {key:'dek-shchrv-36', brand:'DEKraft', name:'ЩРВ-36', sku:'30103DEK',
      rows:[12,12,12], material:'steel', ip:'IP31', dinCount:3, dims:{width:330, height:550, depth:120},
      doc:'https://www.dek.ru/all-products/shchitovoe-oborudovanie-i-aksessuary/korpusa-shchitov-raspredelitelnie-navesnie-vstraivaemie-shchrn-shchrv'},
    {key:'dek-shchrv-48', brand:'DEKraft', name:'ЩРВ-48', sku:'30105DEK',
      rows:[12,12,12,12], material:'steel', ip:'IP31', dinCount:4, dims:{width:330, height:710, depth:120},
      doc:'https://www.dek.ru/all-products/shchitovoe-oborudovanie-i-aksessuary/korpusa-shchitov-raspredelitelnie-navesnie-vstraivaemie-shchrn-shchrv'},
    {key:'custom', brand:'Свой корпус', name:'Пользовательский корпус', sku:'',
      rows:null, material:'steel', ip:'IP31', dinCount:0, dims:null, doc:''},
  ]);

  function enclosureList() { return enclosures.map(item => ({...item})); }
  function enclosureOf(key) { return enclosures.find(item => item.key === key) || null; }

  return {types, categories, rotations, normalizeMounting, normalizeCase, list, audit, autoFix, overlaps,
    enclosures, enclosureList, enclosureOf, clearance:2, busbarTypes:(count,pole)=>'bus'+String(pole||'N')+String(count||10)};
})();

if (typeof module !== 'undefined') module.exports = StudioHardware;
