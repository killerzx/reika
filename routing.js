'use strict';

const StudioRouting = (() => {
  const M=typeof module==='undefined'?Studio:require('./model');
  const C=typeof module==='undefined'?StudioCalc:require('./engineering.js');
  const g=M.geometry;
  const aliases=Object.freeze({
    'автомат':'breaker','автомата':'breaker','автоматов':'breaker','узо':'rcd',
    'дифавтомат':'rcbo','дифавтомата':'rcbo','дифавтоматов':'rcbo',
    'контактор':'contactor','контактора':'contactor','контакторов':'contactor',
    'реле':'relay','счётчик':'meter','счетчик':'meter','счётчика':'meter','счетчика':'meter',
    'шина':'busbar','шины':'busbar','шин':'busbar','клеммник':'terminal','клеммника':'terminal','клеммников':'terminal'
  });
  const point=(x,y)=>({x,y});
  const equal=(a,b)=>a.x===b.x&&a.y===b.y;

  function box(device) {
    return {x:g.left+device.slot*g.pitch,y:g.top+device.row*g.stride,
      width:M.catalog.devices[device.part].width*g.pitch-2,height:g.height};
  }

  function port(device,pin) {
    const {x,y,width,height}=box(device);
    const pins=M.catalog.devices[device.part].pins;
    const index=pins.indexOf(pin), top=Math.ceil(pins.length/2);
    const isTop=index<top, count=isTop?top:pins.length-top;
    return point(Math.round(x+width*((isTop?index:index-top)+1)/(count+1)),isTop?y:y+height);
  }

  function lead(device,pin,lane) {
    const p=port(device,pin), up=p.y===box(device).y;
    return point(p.x,p.y+(up?-1:1)*(9+lane));
  }

  function simplify(points) {
    const next=[];
    for(const p of points) {
      if(next.length&&equal(next.at(-1),p)) continue;
      const a=next.at(-2), b=next.at(-1);
      const straight=a&&((a.x===b.x&&b.x===p.x&&(b.y-a.y)*(p.y-b.y)>0)||
        (a.y===b.y&&b.y===p.y&&(b.x-a.x)*(p.x-b.x)>0));
      if(straight)next.pop();
      next.push(p);
    }
    return next;
  }

  function manual(a,b,via) {
    return [...via,b].reduce((points,next)=>{
      const previous=points.at(-1);
      return [...points,point(next.x,previous.y),next];
    },[a]);
  }

  function crossesBox(a,b,rect) {
    const within=(v,min,max)=>v>min&&v<max;
    const overlap=(p,q,min,max)=>Math.min(Math.max(p,q),max)>Math.max(Math.min(p,q),min);
    return a.x===b.x?within(a.x,rect.x,rect.x+rect.width)&&overlap(a.y,b.y,rect.y,rect.y+rect.height):
      within(a.y,rect.y,rect.y+rect.height)&&overlap(a.x,b.x,rect.x,rect.x+rect.width);
  }

  // Пределы анализа наложений. Полнота проверки возвращается отдельно от
  // найденных пар: при достижении предела часть пар не проверяется, но уже
  // найденные предупреждения сохраняются.
  const intersectionLimits = Object.freeze({segments:20000,pairs:20000,group:2000});
  const limitReason = Object.freeze({segments:'слишком много отрезков для полной проверки',
    pairs:'достигнут предел числа найденных наложений',group:'слишком много отрезков на одной линии'});

  // Наложения разных трасс: перпендикулярное пересечение или общий участок
  // на одной линии. Пара отмечается для обоих проводов.
  function intersections(list) {
    const pairs = new Map();
    const check = {complete:true,reason:'',segments:0,pairs:0};
    let links = 0;
    const limit = () => {
      check.complete = false;
      if (!check.reason) check.reason = 'pairs';
    };
    const link = (a,b) => {
      if (a === b) return;
      if (pairs.get(a)?.has(b)) return;
      if (links >= intersectionLimits.pairs) { limit(); return; }
      if (!pairs.has(a)) pairs.set(a,new Set());
      if (!pairs.has(b)) pairs.set(b,new Set());
      pairs.get(a).add(b);
      pairs.get(b).add(a);
      links++;
    };
    const segments = [];
    for (const route of list) {
      for (let index=1; index<route.points.length; index++) {
        const a=route.points[index-1], b=route.points[index];
        if (a.x===b.x && a.y!==b.y) segments.push({id:route.id,axis:'v',line:a.x,from:Math.min(a.y,b.y),to:Math.max(a.y,b.y)});
        else if (a.y===b.y && a.x!==b.x) segments.push({id:route.id,axis:'h',line:a.y,from:Math.min(a.x,b.x),to:Math.max(a.x,b.x)});
      }
    }
    check.segments = segments.length;
    if (segments.length > intersectionLimits.segments) {
      check.complete = false;
      if (!check.reason) check.reason = 'segments';
      segments.length = intersectionLimits.segments;
    }
    const byAxis = {v:[],h:[]};
    for (const segment of segments) byAxis[segment.axis].push(segment);
    for (const axis of ['v','h']) {
      const lines = new Map();
      for (const segment of byAxis[axis]) {
        if (!lines.has(segment.line)) lines.set(segment.line,[]);
        lines.get(segment.line).push(segment);
      }
      for (const group of lines.values()) {
        if (group.length > intersectionLimits.group) {
          check.complete = false;
          if (!check.reason) check.reason = 'group';
          continue;
        }
        for (let i=0;i<group.length;i++) for (let j=i+1;j<group.length;j++) {
          if (check.reason === 'pairs') break;
          if (group[i].id !== group[j].id &&
              Math.min(group[i].to,group[j].to) - Math.max(group[i].from,group[j].from) > 0.5) {
            link(group[i].id,group[j].id);
          }
        }
      }
    }
    const verticals = byAxis.v.sort((a,b)=>a.line-b.line);
    const xs = verticals.map(segment=>segment.line);
    const lower = value => {
      let low=0, high=xs.length;
      while (low<high) { const middle=(low+high)>>1; if (xs[middle]<value) low=middle+1; else high=middle; }
      return low;
    };
    for (const horizontal of byAxis.h) {
      if (check.reason === 'pairs') break;
      for (let index=lower(horizontal.from); index<verticals.length && verticals[index].line<=horizontal.to; index++) {
        const vertical=verticals[index];
        if (vertical.id !== horizontal.id && vertical.from < horizontal.line && vertical.to > horizontal.line &&
            horizontal.from < vertical.line && vertical.line < horizontal.to) {
          link(horizontal.id,vertical.id);
        }
      }
    }
    check.pairs = links;
    return {pairs,check};
  }

  function checkText(check) {
    if (!check) return 'Проверка наложений не выполнялась';
    if (check.complete) return check.pairs ? 'Проверка наложений полная' : 'Проверка наложений полная, наложений нет';
    return 'Проверка наложений неполная: ' + (limitReason[check.reason] || 'достигнут предел анализа') +
      '. Показаны только найденные предупреждения';
  }

  function routes(project) {
    const devices=new Map(project.devices.map(d=>[d.id,d]));
    const boxes=project.devices.map(d=>[d.tag,box(d)]);
    const outer=g.left+Math.max(...project.rows)*g.pitch;
    // Проверка пары трасс по их отрезкам: пересечение или общий участок.
    function segmentsOf(points) {
      const result=[];
      for(let index=1;index<points.length;index++) {
        const a=points[index-1], b=points[index];
        if(a.x===b.x&&a.y!==b.y) result.push({axis:'v',line:a.x,from:Math.min(a.y,b.y),to:Math.max(a.y,b.y)});
        else if(a.y===b.y&&a.x!==b.x) result.push({axis:'h',line:a.y,from:Math.min(a.x,b.x),to:Math.max(a.x,b.x)});
      }
      return result;
    }
    function clashes(a,b) {
      for(const first of a) for(const second of b) {
        if(first.axis!==second.axis) {
          const vertical=first.axis==='v'?first:second, horizontal=first.axis==='v'?second:first;
          if(vertical.from<horizontal.line&&vertical.to>horizontal.line&&
             horizontal.from<vertical.line&&horizontal.to>vertical.line) return true;
        } else if(Math.abs(first.line-second.line)<0.5 &&
            Math.min(first.to,second.to)-Math.max(first.from,second.from)>0.5) return true;
      }
      return false;
    }
    const manualRoutes=new Map(project.links.filter(link=>link.via?.length).map(link=>{
      const a=devices.get(link.a.device), b=devices.get(link.b.device);
      return [link.id,simplify([port(a,link.a.pin),...manual(lead(a,link.a.pin,0),lead(b,link.b.pin,0),link.via),port(b,link.b.pin)])];
    }));
    const accepted=[...manualRoutes.values()].map(segmentsOf);
    const lengthOf=points=>points.slice(1).reduce((sum,p,i)=>sum+Math.abs(p.x-points[i].x)+Math.abs(p.y-points[i].y),0);
    const report = project.links.map(link=>{
      const a=devices.get(link.a.device), b=devices.get(link.b.device);
      let points=manualRoutes.get(link.id);
      if(!points){
        let best;
        for(let lane=0;lane<8;lane++){
          const from=lead(a,link.a.pin,lane),to=lead(b,link.b.pin,lane);
          const paths=[g.left-20-lane*3,outer+20+lane*3].map(x=>[from,point(x,from.y),point(x,to.y),to]);
          if(from.y===to.y)paths.unshift([from,to]);
          for(const path of paths){
            const candidate=simplify([port(a,link.a.pin),...path,port(b,link.b.pin)]);
            const segments=segmentsOf(candidate), length=lengthOf(candidate);
            let collisions=0;
            for(const other of accepted){
              if(clashes(segments,other))collisions++;
              if(best&&collisions>best.collisions)break;
            }
            if(!best||collisions<best.collisions||(collisions===best.collisions&&length<best.length)){
              best={points:candidate,segments,collisions,length};
            }
          }
        }
        points=best.points;
        accepted.push(best.segments);
      }
      const segments=points.slice(1).map((p,i)=>[points[i],p]);
      const crosses=boxes.filter(([,rect])=>segments.some(([s,t])=>crossesBox(s,t,rect))).map(([tag])=>tag);
      const length=segments.reduce((n,[s,t])=>n+Math.abs(s.x-t.x)+Math.abs(s.y-t.y),0);
      return {...link,points,crosses,length,stroke:M.wireColors[link.color||'blue']};
    });
    const tags = new Map(report.map(route=>[route.id,route.tag]));
    const {pairs,check}=intersections(report);
    const result=report.map(route=>({...route,
      collides:[...(pairs.get(route.id)??[])].map(id=>tags.get(id)).filter(Boolean).sort()}));
    return Object.assign(result,{check});

  }

  function inspect(project,report=routes(project)) {
    const used=Array(project.rows.length).fill(0);
    for(const d of project.devices)used[d.row]+=M.catalog.devices[d.part].width;
    return {rows:project.rows.map((size,index)=>({size,used:used[index],free:size-used[index],
      utilization:Math.round(100*used[index]/size)})),
      interference:report.filter(route=>route.crosses.length),
      collisions:report.filter(route=>route.collides.length),check:report.check,
      schematicPins:project.links.length,estimatedLength:report.reduce((n,r)=>n+r.length,0)};
  }

  function power(watts,count,other) {
    if(![watts,count,other].every(n=>Number.isFinite(n)&&n>=0)||!Number.isInteger(count)||
        count>432||watts>10000||other>100000) throw Error('Проверьте мощность потерь и целое число аппаратов.');
    return Math.round((watts*count+other)*100)/100;
  }

  function dcDrop(current,resistance,supply) {
    if(![current,resistance,supply].every(n=>Number.isFinite(n)&&n>=0)||supply===0||
        current>100000||resistance>100000||supply>100000) throw Error('Введите неотрицательные ток и сопротивление, напряжение больше нуля.');
    const volts=current*resistance;
    return {volts,percent:volts*100/supply};
  }

  function proposal(input) {
    if(typeof input!=='string'||input.length>3000) throw Error('Введите перечень до 3000 символов.');
    const lines=input.trim().split(/[\n;]+/).filter(line=>line.trim());
    if(!lines.length||lines.length>40)throw Error('Введите от 1 до 40 строк перечня.');
    const results=lines.map(line=>{
      const match=/^\s*(\d{1,3})\s+([^\n;]+?)\s*$/.exec(line);
      if(!match)throw Error('Формат строки: количество и тип или точный артикул.');
      const quantity=Number(match[1]), term=match[2].toLowerCase();
      const bySku=Object.entries(M.catalog.devices).filter(([,d])=>d.sku?.toLowerCase()===term);
      const part=Object.hasOwn(aliases,term)?aliases[term]:Object.hasOwn(M.catalog.devices,term)?term:
        bySku.length===1?bySku[0][0]:undefined;
      if(!part||!quantity)throw Error('Неизвестная или неоднозначная позиция: '+match[2]);
      return {part,quantity};
    });
    if(results.reduce((sum,row)=>sum+row.quantity,0)>120)throw Error('Не более 120 аппаратов за один импорт.');
    return results;
  }

  function applyProposal(project,items,id) {
    let count=0;
    for(const {part,quantity} of items) {
      for(let i=0;i<quantity;i++)project=M.add(project,part,id(count++));
    }
    return project;
  }

  // Предварительный подбор по текстовому заданию. Результат — арифметическая
  // оценка по введённой мощности, а не проектное решение.
  function design(input) {
    if (typeof input !== 'string' || !input.trim() || input.length > 2000) {
      throw Error('Опишите задание текстом до 2000 символов.');
    }
    const text = input.toLowerCase().replace(/\u00a0/g,' ');
    const kw = /(\d+(?:[.,]\d+)?)\s*(?:квт|киловатт)/.exec(text);
    const w = /(\d+(?:[.,]\d+)?)\s*(?:вт|ватт)(?![а-я])/.exec(text);
    const power = kw ? Number(kw[1].replace(',','.'))*1000 : w ? Number(w[1].replace(',','.')) : undefined;
    if (!power) throw Error('Укажите мощность нагрузки, например «8 кВт».');
    const phases = /тр[её]хфаз|3\s*фаз|380|400\s*в/.test(text) ? 3 : 1;
    const groupMatch = /(\d{1,2})\s*(?:групп|лини)/.exec(text);
    const groups = Math.min(24,Math.max(1,groupMatch?Number(groupMatch[1]):4));
    const voltage = phases===3 ? 400 : 230;
    const load = C.current({power,voltage,phases});
    const inputRating = C.nearestRating(load.amperes);
    const averageGroupCurrent = load.amperes/groups;
    const groupRating = C.nearestRating(averageGroupCurrent);
    const find = (kind,width,rating) => Object.keys(M.catalog.devices).find(key=>{
      const spec = M.catalog.devices[key];
      return spec.kind===kind && spec.status==='documented' && (!width || spec.width===width) &&
        (!rating || (spec.rating||'').includes(rating));
    });
    const inputPart = find('breaker',phases===3?4:2,'C'+inputRating) || find('breaker',phases===3?4:2);
    const groupPart = find('breaker',1,'C'+groupRating) || find('breaker',1);
    if (!inputPart || !groupPart) throw Error('В каталоге нет аппаратов для такого задания.');
    const items = [{part:inputPart,quantity:1},{part:groupPart,quantity:groups}];
    const notes = [
      'Расчётный ток: ' + load.formula + ' = ' + load.amperes + ' А.',
      'Вводной аппарат принят по ближайшему большему номиналу: ' + inputRating + ' А.',
      'Групповые аппараты по среднему току на группу ' + Math.round(averageGroupCurrent*100)/100 +
        ' А: ' + groupRating + ' А × ' + groups + '.',
    ];
    if (/узо|диф/.test(text)) {
      const rcdPart = find('rcd',2) || find('rcd');
      if (rcdPart) items.unshift({part:rcdPart,quantity:1});
      notes.push('УЗО добавлено по упоминанию в задании. Номинал и тип проверяет проектировщик.');
    }
    notes.push('Средний ток на группу — арифметика, а не распределение нагрузок. Селективность, токи КЗ, сечения и пусковые режимы не рассчитываются.');
    return {
      power,phases,voltage,groups,amperes:load.amperes,inputRating,groupRating,items,notes,
      title:'Щит по заданию — '+Math.round(power/100)/10+' кВт',
    };
  }

  function applyDesign(project,plan,id) {
    let next=project;
    for(const {part,quantity} of plan.items) {
      for(let index=0;index<quantity;index++) next=M.add(next,part,id());
    }
    return {...next,title:plan.title};
  }

  return {box,port,routes,inspect,intersections,checkText,power,dcDrop,proposal,applyProposal,design,applyDesign};
})();
if(typeof module!=='undefined')module.exports=StudioRouting;
