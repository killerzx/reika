'use strict';

const StudioVectors=(()=>{
  const ns='http://www.w3.org/2000/svg';
  function el(tag,attrs={},text) {
    const n=document.createElementNS(ns,tag);
    for(const [key,val] of Object.entries(attrs))n.setAttribute(key,val);
    if(text!==undefined)n.textContent=text;
    return n;
  }
  const styles=`
    text{font-family:Arial,sans-serif}
    .board{fill:#f4f7f9;stroke:#9aaebd;stroke-width:2}
    .board-caption{fill:#294358;font-size:12px;font-weight:bold}
    .rail-track{fill:#abbac5;stroke:#647c8d}.tick{stroke:#859cae}.slot-number{fill:#375063;font-size:10px}
    .module-shell{fill:#edf1f4;stroke:#667d8c}.module.selected .module-shell{stroke:#087585;stroke-width:2.4}
    .module-tag,.module-note{fill:#163445;font-weight:bold;font-size:11px}.module-note{font-size:8px}
    .terminal-port{fill:#fff;stroke:#356375;stroke-width:1.55}.terminal-port.active{fill:#1aa8ab;stroke:#07334d}
    .symbol-label{fill:#193752;font-size:10px;font-weight:bold}
    .wire-label{fill:#13374a;font-size:10px;font-weight:bold;paint-order:stroke;stroke:#f4f7f9;stroke-width:3px}
    .wire-path{fill:none;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}.wire-hit{display:none}
    .route-handle{fill:white;stroke:#0c7180;stroke-width:2}.ghost{display:none}`;
  function svgDoc(width,height,stage,title) {
    const doc=el('svg',{width,height,viewBox:`0 30 ${width} ${height}`,role:'img'});
    const content=stage.cloneNode(true);
    content.removeAttribute('transform');
    for(const node of content.querySelectorAll('.route-handle,.ghost,.wire-hit'))node.remove();
    for(const node of content.querySelectorAll('[tabindex]'))node.removeAttribute('tabindex');
    doc.append(el('title',{},title),el('style',{},styles),content);
    return doc;
  }

  // Винт клеммы: голова с крестообразным шлицем.
  function screw(x,y,r=2.3) {
    const group=el('g');
    group.append(el('circle',{cx:x,cy:y,r,fill:'#c2cfd8',stroke:'#7e94a3','stroke-width':'.7'}),
      el('circle',{cx:x,cy:y,r:r*.62,fill:'none',stroke:'#9fb2bf','stroke-width':'.5'}),
      el('path',{d:`M${x-r*.55} ${y}h${r*1.1}M${x} ${y-r*.55}v${r*1.1}`,stroke:'#71899a','stroke-width':'.7'}));
    return group;
  }

  // Рычаг аппарата: корпус, площадка и цветной флажок.
  function lever(c,top,width,height,color,label) {
    const group=el('g');
    group.append(el('rect',{x:c-width/2,y:top,width,height,rx:1.6,fill:'#26333d'}),
      el('rect',{x:c-width/2+.9,y:top+.9,width:width-1.8,height:height*.52,rx:1,fill:color}),
      el('path',{d:`M${c-width/2+1.6} ${top+height*.72}h${width-3.2}`,stroke:'#aab9c4','stroke-width':'.7'}));
    if(label&&width>13)group.append(el('text',{x:c,y:top+height-2.1,'text-anchor':'middle',fill:'#e8eef2','font-size':4.4,'font-family':'Arial'},label));
    return group;
  }

  function equipment(part,width,height) {
    const w=width-2, c=w/2, kind=part.kind;
    const group=el('g');
    // Объёмная тень и корпус модуля.
    group.append(el('rect',{x:1.6,y:3.4,width:w,height,rx:2.8,fill:'#20394a',opacity:'.2'}));
    group.append(el('rect',{width:w,height,rx:2.8,fill:'#eef2f5',stroke:'#7f95a4','stroke-width':'.95'}));
    group.append(el('rect',{x:.9,y:.9,width:w-1.8,height:height-1.8,rx:2.2,fill:'none',stroke:'#ffffff','stroke-width':'.8',opacity:'.75'}));
    // Клеммные зоны сверху и снизу с винтами.
    group.append(el('rect',{x:1.1,y:1.6,width:w-2.2,height:7.4,rx:1.2,fill:'#c9d6df'}),
      el('rect',{x:1.1,y:height-9,width:w-2.2,height:7.4,rx:1.2,fill:'#c9d6df'}));
    const screwX=w>36?[w*.28,w*.72]:[c];
    for(const x of screwX){group.append(screw(x,5.3),screw(x,height-5.3));}
    // Пазы вентиляции по бокам корпуса.
    for(let y=14;y<height-14;y+=4.4) {
      group.append(el('path',{d:`M1.6 ${y}h2.1M${w-3.7} ${y}h2.1`,stroke:'#a9b9c4','stroke-width':'.7'}));
    }
    const rating=(part.rating||'').match(/C(\d+)/)?.[0]||'';
    if(kind==='meter') {
      group.append(el('rect',{x:4.6,y:17,width:w-9.2,height:22,rx:1.6,fill:'#243d49'}),
        el('rect',{x:6,y:18.4,width:w-12,height:14.4,rx:1,fill:'#bfd8bf'}),
        el('text',{x:c,y:28,'text-anchor':'middle',fill:'#26402f','font-size':8.6,'font-family':'monospace'},'00128'),
        el('text',{x:c,y:36.6,'text-anchor':'middle',fill:'#8fb59a','font-size':5.4,'font-family':'Arial'},'kWh'),
        el('circle',{cx:w-9,cy:43,r:1.5,fill:'#d6a04a'}));
    } else if(kind==='busbar'||kind==='terminal') {
      const brass=kind==='busbar'?'#b98a4c':'#7f95a2';
      group.append(el('rect',{x:3.4,y:18.6,width:w-6.8,height:23,rx:1.8,fill:brass}),
        el('rect',{x:3.4,y:18.6,width:w-6.8,height:4,rx:1.6,fill:'#ffffff',opacity:'.22'}));
      for(let x=8;x<w-4;x+=9.6) {
        group.append(el('circle',{cx:x,cy:30,r:3.1,fill:'#f2f6f8',stroke:'#5f7887','stroke-width':'.7'}),
          el('path',{d:`M${x-1.7} 30h3.4`,stroke:'#4f6a7a','stroke-width':'.8'}));
      }
      if(w>30)group.append(el('text',{x:c,y:height-14,'text-anchor':'middle',fill:'#53697a','font-size':5,'font-family':'Arial'},kind==='busbar'?'N':'XT'));
    } else {
      const switchWidth=Math.min(20,w-10);
      const color=kind==='contactor'?'#d3a052':kind==='rcd'||kind==='rcbo'?'#3f6b78':'#5d7485';
      group.append(lever(c,20.5,switchWidth,19,color,rating));
      // Окно индикации и маркировка серии.
      group.append(el('rect',{x:c-4.2,y:43,width:8.4,height:3.2,rx:.8,fill:'#f7fbfd',stroke:'#9db0bd','stroke-width':'.6'}),
        el('rect',{x:c-3.4,y:43.8,width:6.8,height:1.7,rx:.4,fill:kind==='relay'?'#c9b25c':'#b9c9d3'}));
      if((kind==='rcd'||kind==='rcbo')&&w>28) {
        group.append(el('circle',{cx:w-8,cy:19,r:2.6,fill:'#d59245',stroke:'#a9712f','stroke-width':'.5'}),
          el('text',{x:w-8,y:20.3,'text-anchor':'middle',fill:'#4a3110','font-size':3.6,'font-family':'Arial'},'T'));
      }
      if(w>26)group.append(el('text',{x:c,y:height-13,'text-anchor':'middle',fill:'#5b7181','font-size':4.6,'font-family':'Arial'},
        (part.brand||'').split(' ')[0].slice(0,7).toUpperCase()));
    }
    return group;
  }

  function symbol(kind,x,y,width,height) {
    const cx=x+width/2, cy=y+height/2;
    const group=el('g',{'pointer-events':'none'});
    group.append(el('rect',{x:x+2,y:y+11,width:width-6,height:height-22,rx:3,fill:'#fdfefe',stroke:'#576e80'}));
    const glyph=kind==='meter'?'M':kind==='rcd'||kind==='rcbo'?'Δ':kind==='busbar'?'═':kind==='terminal'?'○':
      kind==='relay'||kind==='contactor'?'K':'╱';
    group.append(el('text',{x:cx,y:cy+5,'text-anchor':'middle',fill:'#38586d','font-size':15},glyph));
    return group;
  }
  return {el,svgDoc,equipment,symbol};
})();
