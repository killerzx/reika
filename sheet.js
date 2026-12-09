'use strict';

// Листы и основная надпись.
// Рамка: 20 мм слева, 5 мм с других сторон — ГОСТ 2.301-68.
// Основная надпись: форма 1, 185 × 55 мм — ГОСТ Р 2.104-2023 (взамен ГОСТ 2.104-2006).
// Модуль не зависит от DOM: рисует через «художника» (painter) в миллиметрах.
// Так один и тот же лист выводится в SVG и в векторный PDF.
const StudioSheet = (() => {
  const formats = Object.freeze({
    A4: Object.freeze({width:210,height:297}),
    A3: Object.freeze({width:297,height:420}),
    A2: Object.freeze({width:420,height:594}),
    A1: Object.freeze({width:594,height:841}),
    A0: Object.freeze({width:841,height:1189}),
  });
  const scaleSeries = Object.freeze([1,2,5,10,20,50,100]);
  const titleBlock = Object.freeze({width:185,height:55});

  function size(format='A3', orientation='landscape') {
    const sheet = formats[format] || formats.A3;
    const width = orientation === 'portrait' ? sheet.width : sheet.height;
    const height = orientation === 'portrait' ? sheet.height : sheet.width;
    return {format:formats[format]?format:'A3',orientation:orientation==='portrait'?'portrait':'landscape',width,height};
  }

  // Поле чертежа: внутри рамки и выше основной надписи.
  function contentBox(format='A3', orientation='landscape') {
    const s = size(format, orientation);
    return {x:24, y:10, width:s.width-29, height:s.height-15-titleBlock.height-6, sheet:s};
  }

  function normalize(input) {
    const raw = input && typeof input === 'object' ? input : {};
    const format = Object.hasOwn(formats, raw.format) ? raw.format : 'A3';
    const orientation = raw.orientation === 'portrait' ? 'portrait' : 'landscape';
    const scale = scaleSeries.includes(Number(raw.scale)) ? Number(raw.scale) : 1;
    const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
    return {
      format, orientation, scale,
      designation: text(raw.designation, 32) || 'РП.01.00.00 СХ',
      organization: text(raw.organization, 60) || 'Рейка · учебный проект',
      author: text(raw.author, 40),
      checker: text(raw.checker, 40),
      date: text(raw.date, 12),
    };
  }

  // Основная надпись формы 1. Координаты — от левого верхнего угла блока.
  function titleBlockCells(painter, x0, y0, info, extra={}) {
    const W = titleBlock.width, H = titleBlock.height;
    const thin = extra.width ?? 0.3;
    const line = (x1,y1,x2,y2,w=thin) => painter.line(x1,y1,x2,y2,w);
    const text = (value,x,y,options={}) => painter.text(value,x,y,{size:2.6,anchor:'start',...options});
    painter.rect(x0,y0,W,H,{width:0.7});

    // Левая часть 65 мм: таблица изменений и подписи.
    line(x0+65,y0,x0+65,y0+H,0.7);
    line(x0+150,y0,x0+150,y0+H,0.7);
    // Строки таблицы изменений: 6 строк по 5 мм.
    for (let row=1; row<=5; row++) line(x0,y0+row*5,x0+65,y0+row*5);
    // Подписи разработчиков: 5 строк по 5 мм.
    for (let row=1; row<=5; row++) line(x0,y0+H-row*5,x0+65,y0+H-row*5);
    // Вертикальные графы таблицы изменений.
    for (const dx of [7,17,40,55]) line(x0+dx,y0,x0+dx,y0+30);
    // Вертикальные графы подписей.
    line(x0+17,y0+30,x0+17,y0+H);
    line(x0+40,y0+30,x0+40,y0+H);
    const heads = [['Изм.',3.5],['Лист',12],['№ докум.',28.5],['Подп.',47.5],['Дата',60]];
    for (const [label,x] of heads) text(label,x0+x,y0+3.5,{size:2.2});
    const roles = [['Разраб.',info.author],['Пров.',info.checker],['Т.контр.',''],['Н.контр.',''],['Утв.','']];
    roles.forEach(([role,who],index)=>{
      const y = y0+H-(roles.length-index)*5+3.5;
      text(role,x0+1.5,y,{size:2.2});
      if (who) text(who,x0+18.5,y,{size:2.4});
      if (index===0 && info.date) text(info.date,x0+56,y,{size:2.4});
    });

    // Средняя часть: обозначение и наименование.
    line(x0+65,y0+15,x0+150,y0+15,0.5);
    text(info.designation,x0+107.5,y0+9.5,{size:5,anchor:'middle',bold:true});
    text('Обозначение',x0+107.5,y0+13.4,{size:2.2,anchor:'middle'});
    const title = extra.title || '';
    text(title,x0+107.5,y0+22,{size:3.6,anchor:'middle',bold:true});
    text(extra.subtitle || 'Однолинейная схема щита',x0+107.5,y0+27,{size:2.6,anchor:'middle'});
    text('Наименование',x0+107.5,y0+53,{size:2.2,anchor:'middle'});

    // Правая часть: литера, масса, масштаб, лист, организация.
    for (const dy of [15,30,35,40,45,50]) line(x0+150,y0+dy,x0+185,y0+dy,0.5);
    text('Лит.',x0+151.5,y0+3.5,{size:2.2});text('Масса',x0+151.5,y0+8.5,{size:2.2});
    text('Масштаб',x0+151.5,y0+13.5,{size:2.2});
    text('1:'+extra.scale, x0+181, y0+18.5, {size:3.2, anchor:'end', bold:true});
    text('Лист '+extra.sheet, x0+151.5, y0+34, {size:2.6});
    text('Листов '+extra.sheets, x0+151.5, y0+39, {size:2.6});
    text(info.organization, x0+167.5, y0+44, {size:2.4, anchor:'middle'});
  }

  function frame(painter, options) {
    const info = normalize(options);
    const s = size(info.format, info.orientation);
    const thin = 0.3, main = 0.7;
    painter.rect(5,5,s.width-10,s.height-10,{width:main});
    const bx = s.width-5-titleBlock.width, by = s.height-5-titleBlock.height;
    titleBlockCells(painter, bx, by, info, {...options, scale:options?.scaleLabel??info.scale});
    return {sheet:s, block:{x:bx,y:by,width:titleBlock.width,height:titleBlock.height}, info};
  }

  // Наименьший формат, в котором чертёж помещается без уменьшения мельче заданного.
  // Если не помещается ни в один, возвращается самый большой формат.
  function bestFormat(width, height, orientation = 'landscape', minK = .45) {
    const order = ['A4','A3','A2','A1','A0'];
    for (const format of order) {
      const box = contentBox(format, orientation);
      if (Math.min(box.width / Math.max(1, width), box.height / Math.max(1, height)) >= minK) return format;
    }
    return 'A0';
  }

  return {formats, scaleSeries, titleBlock, size, contentBox, normalize, frame, titleBlockCells, bestFormat};
})();

if (typeof module !== 'undefined') module.exports = StudioSheet;
