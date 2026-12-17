'use strict';

const page=document.getElementById('page');
const localKey='reika-v2-local';
let routeToken=0, editor, currentUrl=location.pathname+location.hash;
// Публичная статическая сборка: без входа, облака и обращений.
const staticDemo=window.REIKA_STATIC===true;
const web=/^https?:$/.test(location.protocol);
// На сервере и на GitHub Pages адрес страницы задаёт путь, а не решётка:
// сборка создаёт отдельную папку для каждого маршрута, поэтому F5 не теряет страницу.
const pathRouting=web;
const hosted=!staticDemo&&web;
// Импортированные карточки Schneider Electric восстанавливаются до загрузки проекта:
// иначе сохранённый проект с такой позицией не пройдёт проверку формата.
try { if (typeof StudioCatPanel !== 'undefined') StudioCatPanel.hydrate(); } catch {}

function navigate(route){
  const target=pathRouting?(route==='home'?'/':'/'+route):'#'+route;
  if(target===location.pathname+location.hash||target===location.hash)return;
  history.pushState(null,'',target);
  showPage();
}

function node(tag,text,className) {
  const item=document.createElement(tag);
  item.textContent=text;
  if(className) item.className=className;
  return item;
}

async function api(url,method='GET',body) {
  const response=await fetch('/api'+url,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw Error(result.error||'Сервер недоступен.');
  return result;
}

const home=`
<section class="hero"><div><p class="eyebrow">Рабочая среда для компоновки щитов</p><h1>От пустой рейки<br>до проекта щита</h1>
<p>Соберите компоновку, промаркируйте аппараты и получите ведомость оборудования в одном проекте.</p>
<div class="group"><a class="button primary" href="#demo">Открыть интерактивное демо</a><a class="button" href="#local">Работать локально</a></div></div>
<div class="hero-board"><div class="hero-board-head"><span>Щит мастерской</span><span>18 × 3 DIN</span></div>
<svg id="home-panel" viewBox="0 0 640 330" role="img" aria-label="Векторный вид компоновки щита"></svg>
<a href="#demo" class="hero-board-link">Исследовать проект ↗</a></div></section>
<section class="marketing"><p class="eyebrow">Рабочий процесс</p><h2>Одна модель проекта, несколько представлений</h2><div class="features">
<article><h3>Компоновка</h3><p>Выберите корпус и аппараты. Редактор привязывает их к DIN-рейкам и проверяет занятость мест.</p><a href="#demo">Открыть редактор →</a></article>
<article><h3>Каталог</h3><p>Ищите по производителю и артикулу. Карточки ведут к техническим источникам.</p><a href="#catalog">Посмотреть каталог →</a></article>
<article><h3>Схема и ведомость</h3><p>Порты и соединения формируют эскиз топологии. Маркировка и количество попадают в CSV.</p><a href="#docs">Читать документацию →</a></article></div></section>
<section class="marketing faq"><h2>Частые вопросы</h2>
<details><summary>Можно попробовать без регистрации?</summary><p>Да. Откройте демо, добавьте аппараты и переключитесь на однолинейное представление. Результат можно скачать в JSON.</p></details>
<details><summary>Где хранятся проекты?</summary><p>В локальном режиме — в вашем браузере. В кабинете — в базе SQLite на сервере, где запущена Рейка.</p></details>
<details><summary>Подходит ли схема для монтажа?</summary><p>Текущая версия выдаёт эскиз компоновки и топологии. Для монтажа необходима проверенная проектная документация.</p></details></section>
<section class="marketing"><p class="eyebrow">Демонстрационные проекты</p><h2>Готовые примеры</h2><p>Три проекта из подтверждённых карточек каталога: компоновка, трассы, паспортные карты клемм и документы.</p><div class="features" id="demo-list"></div></section>`;

const docs=`<article class="prose"><p class="eyebrow">Документация</p><h1>Как работать с Рейкой</h1>
<h2>Создать проект</h2><p>${staticDemo?'В публичной демонстрации проекты хранятся в браузере. В серверной версии проект создаётся в личном кабинете.':'В личном кабинете создайте проект для хранения на сервере. Локальный редактор сохраняет один проект в браузере.'} Используйте JSON для переноса и резервного копирования. Поддерживаются файлы первого MVP.</p>
<h2>Компоновка</h2><p>Выберите корпус или задайте рейки вручную. Нажатие на позицию каталога занимает ближайший свободный участок, перетаскивание задаёт позицию. На телефоне и планшете доступны нажатие по каталогу и точный перенос через поля «Рейка» и «Место». Пустая область холста перемещает вид. Кнопки масштаба доступны на любом экране. Ctrl/⌘+Z отменяет действие, Ctrl/⌘+Shift+Z повторяет.</p>
<h2>Соединения и документы</h2><p>На вкладке «Провода» выберите последовательно два порта. Рейка строит ортогональную трассу вдоль свободных полей рисунка. В журнале меняются маркировка и цвет, добавляются ручные точки и восстанавливается автоматический маршрут. Пересечения с корпусами аппаратов отмечаются пунктиром. Порты и расстояния эскизные.</p>
<h2>Форматы</h2><p>SVG содержит текущее представление, DXF R12 — эскизную геометрию в условных единицах, XLSX — спецификацию, журнал соединений и монтажные позиции. В меню «Экспорт» можно скачать векторный PDF с транслитерацией. «Печать / PDF» открывает браузерную версию документа на русском языке.</p>
<h2>Точность данных</h2><p>Каталог содержит проверенные артикулы и условные шаблоны с явной маркировкой. Ширина отдельных изделий округляется для компоновки. Порты и графические формы условны. Проверяются границы, пересечения, заполнение реек, валидность соединений и пересечения трассы с корпусами аппаратов. Сумма потерь по введённым паспортным значениям вычисляется как мощность одного аппарата × количество + прочие потери. Это арифметическая оценка, а не вычисление температуры. Полные проверки по <a href="https://webstore.iec.ch/en/publication/32338">IEC 61439-1</a> и методика нагрева <a href="https://webstore.iec.ch/en/publication/66007">IEC TR 60890</a> в сервисе пока отсутствуют. Падение напряжения для установившегося DC рассчитывается как I × R для введённого сопротивления всей петли и показывается в вольтах и процентах. Метод не оценивает требования <a href="https://webstore.iec.ch/en/publication/71254">IEC 60364-5-52</a> и не подходит для выбора защиты. <a href="https://openstax.org/books/physics/pages/19-1-ohms-law">Источник формулы</a>. Электрический подбор, защитная координация и пригодность для монтажа не подтверждены.</p>
<h2>Хранение</h2><p>Проект в кабинете сохраняется кнопкой «Сохранить». При конфликте версий экспортируйте текущие правки в JSON перед перезагрузкой. Демо доступно без регистрации и может выгрузить JSON.</p></article>`;

const pricing=`<section class="marketing"><p class="eyebrow">Тарифы</p><h1>Доступ к текущей версии</h1>
<div class="features"><article><h3>Демо</h3><p>Бесплатно, без аккаунта. Пример щита, редактор, экспорт JSON и CSV.</p><a href="#demo">Попробовать →</a></article>
<article><h3>Локально</h3><p>Бесплатно. Данные в браузере и перенос через JSON.</p><a href="#local">Начать →</a></article>
<article><h3>Свой сервер</h3><p>Регистрация, личный кабинет и хранение в SQLite. При самостоятельном размещении оплачивается только выбранная вами инфраструктура.</p>${staticDemo?'<p class="fine">В публичной демонстрации вход и облачное хранение отключены.</p>':'<a href="#account">Личный кабинет →</a>'}</article></div>
<p class="fine">Платные тарифы, выставление счетов и платежи пока не реализованы.</p></section>`;

function catalogPage() {
  page.innerHTML='<section class="marketing"><p class="eyebrow">Каталог</p><h1>Оборудование</h1><p>Артикулы с техническими источниками и условные шаблоны для эскизов.</p><p><a class="button" href="/local/?catalog=schneider#local">Полный каталог Schneider Electric ↗</a></p><label>Поиск по основной библиотеке<input id="catalog-search" placeholder="Например, ABB"></label><div class="cards" id="catalog-list"></div><div class="group" id="catalog-pages"></div></section>';
  const list=page.querySelector('#catalog-list'), search=page.querySelector('#catalog-search');
  const items=[...Object.values(Studio.catalog.devices),...Object.values(Studio.catalog.enclosures)];
  let offset=0;
  const step=36;
  function filter() {
    const term=search.value.toLowerCase().trim();
    const matches=items.filter(item=>[item.name,item.brand,item.sku,item.kind].join(' ').toLowerCase().includes(term));
    list.replaceChildren(...matches.slice(offset,offset+step).map(item=>{
      const card=node('article','');
      card.append(node('p',item.status==='template'||!item.source?'Условный шаблон':item.status==='rounded'?'Размер округлён для эскиза':'Карточка со ссылкой на источник','eyebrow'),
        node('h2',item.name),node('p',[item.brand,item.sku].filter(Boolean).join(' ')),
        node('p',item.rows?'Мест по рейкам: '+item.rows.join(' / '):item.width+' мод.'));
      if(item.source&&/^https:\/\//.test(item.source)) {
        const link=node('a','Технический источник ↗');link.href=item.source;link.target='_blank';link.rel='noopener noreferrer';card.append(link);
      }
      return card;
    }));
    if(!list.children.length)list.append(node('p','Ничего не найдено.'));
    const pages=page.querySelector('#catalog-pages'), prev=node('button','Назад'), next=node('button','Далее');
    prev.disabled=offset===0;next.disabled=offset+step>=matches.length;
    prev.onclick=()=>{offset-=step;filter();search.scrollIntoView({block:'start'});};
    next.onclick=()=>{offset+=step;filter();search.scrollIntoView({block:'start'});};
    pages.replaceChildren(prev,node('span',matches.length?(offset+1)+'–'+Math.min(offset+step,matches.length)+' из '+matches.length:'0 позиций'),next);
  }
  search.oninput=()=>{offset=0;filter();};filter();
}

function betaBanner(settings){
  const beta=settings&&settings.beta;
  if(!beta||!beta.enabled)return null;
  const banner=node('p','Тестирование: '+(beta.notice||'приложение находится на этапе тестирования. Инженерные результаты требуют проверки специалистом.'),'beta-banner');
  banner.setAttribute('role','status');
  return banner;
}

function accountForms() {
  page.innerHTML=`<section class="marketing auth"><p class="eyebrow">Личный кабинет</p><h1>Ваши проекты</h1>
  <div class="auth-shell"><div class="auth-panel"><div class="group" aria-label="Режим авторизации"><button type="button" data-auth-mode="login" aria-pressed="true">Вход</button><button type="button" data-auth-mode="register" aria-pressed="false">Регистрация</button></div><form id="login"><h2>Войти в рабочее пространство</h2><label>Почта<input name="email" type="email" autocomplete="username" required></label>
  <label>Пароль<input name="password" type="password" autocomplete="current-password" required></label><button class="primary">Войти</button></form>
  <form id="register" hidden><h2>Создать рабочее пространство</h2><label>Почта<input name="email" type="email" autocomplete="username" required></label>
  <label>Пароль, от 12 символов<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
  <button class="primary">Создать аккаунт</button></form><p role="status" id="account-status"></p></div>
  <aside class="auth-info"><h2>Все щиты в одном кабинете</h2><p>Создавайте проекты с нуля, открывайте прошлые версии через сохранённые JSON-файлы и выпускайте ведомости прямо из редактора.</p>
  <a href="#demo">Открыть демо без аккаунта →</a></aside></div></section>`;
  for(const toggle of page.querySelectorAll('[data-auth-mode]')){
    toggle.onclick=()=>{
      const active=toggle.dataset.authMode;
      for(const control of page.querySelectorAll('[data-auth-mode]'))control.setAttribute('aria-pressed',String(control===toggle));
      for(const key of ['login','register'])page.querySelector('#'+key).hidden=key!==active;
      page.querySelector('#account-status').textContent='';
    };
  }
  // Пилот: регистрация только по приглашению, ссылка приходит от владельца.
  const inviteToken=new URLSearchParams(location.search).get('invite')||'';
  if(inviteToken){
    for(const control of page.querySelectorAll('[data-auth-mode]'))control.setAttribute('aria-pressed',String(control.dataset.authMode==='register'));
    for(const key of ['login','register'])page.querySelector('#'+key).hidden=key!=='register';
    const hint=page.querySelector('#register h2');
    if(hint)hint.textContent='Регистрация по приглашению';
  }
  if(!staticDemo) api('/auth/me').then(data=>{
    const banner=betaBanner(data&&data.settings);
    const shell=page.querySelector('.auth-shell');
    if(banner&&shell&&shell.isConnected)shell.before(banner);
  }).catch(()=>{});
  for(const key of ['login','register']) {
    const form=page.querySelector('#'+key);
    form.onsubmit=async e=>{
      e.preventDefault();
      const button=form.querySelector('button'), status=page.querySelector('#account-status');
      button.disabled=true;
      try {
        await api('/auth/'+key,'POST',{...Object.fromEntries(new FormData(form)),
          ...(key==='register'&&inviteToken?{invite:inviteToken}:{})});
        if(form.isConnected) showPage();
      } catch(error) {status.textContent=error.message;}
      finally {button.disabled=false;}
    };
  }
}

async function account(token) {
  const {user,settings}=await api('/auth/me');
  if(token!==routeToken)return;
  if(!user)return accountForms();
  const {projects}=await api('/projects');
  if(token!==routeToken)return;
  page.innerHTML=`<section class="marketing account"><p class="eyebrow">Личный кабинет</p><div class="group between"><h1>Мои проекты</h1><button id="logout">Выйти</button></div>
  <p id="email"></p><form id="create" class="group"><label>Название нового проекта<input name="title" maxlength="80" required></label><button class="primary">Создать проект</button></form>
  <p id="account-status" role="status"></p><label class="project-filter">Поиск проектов<input id="project-search" placeholder="Название щита"></label><div class="cards" id="projects"></div></section>`;
  page.querySelector('#email').textContent=user.email;
  const banner=betaBanner(settings);
  if(banner)page.querySelector('section').prepend(banner);
  const status=page.querySelector('#account-status');
  const request=async (button,run)=>{
    button.disabled=true;
    try{await run();}
    catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  };
  page.querySelector('#logout').onclick=e=>request(e.currentTarget,async()=>{await api('/auth/logout','POST',{});if(token===routeToken)showPage();});
  const form=page.querySelector('#create');
  form.onsubmit=e=>{
    e.preventDefault();
    request(form.querySelector('button'),async()=>{
      const {record}=await api('/projects','POST',{project:Studio.empty(form.elements.title.value)});
      if(token===routeToken)navigate('editor/'+encodeURIComponent(record.id));
    });
  };
  const cards=page.querySelector('#projects');
  if(!projects.length){
    const empty=node('article','','empty-state'), link=node('a','Открыть демо →');link.href='#demo';
    empty.append(node('h2','Первый проект'),node('p','Создайте чистый щит или изучите компоновку и документы на готовом примере.'),link);cards.append(empty);
  }
  const date=new Intl.DateTimeFormat('ru',{dateStyle:'medium',timeStyle:'short'});
  for(const item of projects){
    const card=node('article',''), link=node('a','Открыть →'), del=node('button','Удалить');
    link.href='#editor/'+encodeURIComponent(item.id);
    del.onclick=()=>{
      if(!confirm('Удалить проект «'+item.title+'»?'))return;
      request(del,async()=>{await api('/projects/'+encodeURIComponent(item.id),'DELETE',{revision:item.revision});if(token===routeToken)showPage();});
    };
    card.dataset.projectTitle=item.title.toLowerCase();
    const revision=node('p','Версия '+item.revision+' · '+date.format(new Date(item.updatedAt)),'fine');
    card.append(node('h2',item.title),revision,link,del);
    cards.append(card);
  }
  const search=page.querySelector('#project-search');
  search.oninput=()=>{
    const needle=search.value.toLowerCase().trim();
    for(const card of cards.querySelectorAll('[data-project-title]'))card.hidden=!card.dataset.projectTitle.includes(needle);
  };
  // Обращения пользователя и история улучшений.
  if(typeof StudioFeedback!=='undefined'){
    StudioFeedback.mountMine(page);
    StudioFeedback.mountWhatsNew(page);
  }
}

function showEditor(initial,save,demo,options={}) {
  const root=node('div','','editor');
  page.replaceChildren(root);
  editor=RailEditor.mount(root,initial,save,demo,options);
}

const localHistoryKey=localKey+'-history';
function readLocalHistory(){
  try{
    const list=JSON.parse(localStorage.getItem(localHistoryKey)||'[]');
    return Array.isArray(list)?list:[];
  }catch{return[];}
}
function pushLocalHistory(project){
  const list=readLocalHistory();
  list.unshift({revision:(list[0]?.revision||0)+1,createdAt:new Date().toISOString(),project});
  try{localStorage.setItem(localHistoryKey,JSON.stringify(list.slice(0,30)));}catch{}
}
const localHistory={
  list:async()=>readLocalHistory().map(({revision,createdAt})=>({revision,createdAt})),
  load:async revision=>{
    const entry=readLocalHistory().find(item=>item.revision===revision);
    if(!entry)throw Error('Версия не найдена в этом браузере.');
    return Studio.validate(entry.project);
  },
};

async function showPage() {
  if(editor?.dirty() && !confirm('Покинуть проект без сохранения изменений?')){
    history.replaceState(null,'',currentUrl);
    return;
  }
  currentUrl=location.pathname+location.hash;
  editor?.dispose();editor=undefined;
  const token=++routeToken;
  const pathRoute=pathRouting?decodeURIComponent(location.pathname).replace(/^\/+|\/+$/g,''):'';
  const [route,id]=(location.hash.slice(1)||pathRoute).split('/');
  for(const link of document.querySelectorAll('header nav a')){
    if(link.hash==='#'+route)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  window.scrollTo(0,0);
  try {
    if(route==='demo'){
      const demo=Studio.demos().find(item=>item.id===id)??Studio.demos()[0];
      return showEditor(demo.project,async()=>{throw Error('Для сохранения выгрузите JSON или откройте локальный редактор.');},true,
        {notice:'Демонстрационный проект «'+demo.title+'». Правки не сохраняются.'});
    }
    if(route==='local'){
      let project=Studio.demo(), projectId;
      try{
        // ?new=1 — новый пустой проект с вводом питания, без сохранённых данных.
        if(new URLSearchParams(location.search).has('new')){
          project=Studio.validate({...Studio.empty('Новый щит'),supply:230});
        } else {
          const stored=StudioStore.load();
          if(stored){ project=stored; projectId=StudioStore.lastId(); }
          else {
            const saved=localStorage.getItem(localKey)||localStorage.getItem('railplan-project-v1');
            if(saved)project=Studio.validate(JSON.parse(saved));
          }
        }
      }catch{}
      return showEditor(project,async data=>{
        pushLocalHistory(data);
        localStorage.setItem(localKey,JSON.stringify(data));
      },false,{history:localHistory,projects:StudioStore,autosave:true,projectId});
    }
    if(route==='catalog')return catalogPage();
    if(route==='docs'){page.innerHTML=docs;return;}
    if(route==='pricing'){page.innerHTML=pricing;return;}
    if(route==='account'){
      if(staticDemo){
        page.innerHTML=`<section class="marketing"><p class="eyebrow">Публичная демонстрация</p><h1>Личный кабинет не входит в демо</h1>
        <p>Здесь работает только редактор. Проекты сохраняются в этом браузере. Регистрация, вход и облачное хранение доступны в серверной версии «Рейка PRO».</p>
        <div class="group"><a class="button primary" href="#demo">Открыть демо</a><a class="button" href="#local">Работать локально</a></div></section>`;
        return;
      }
      page.replaceChildren(node('p','Загрузка кабинета…','loading'));await account(token);return;
    }
    if(route==='editor'&&id){
      page.replaceChildren(node('p','Загрузка проекта…','loading'));
      let {record}=await api('/projects/'+encodeURIComponent(decodeURIComponent(id)));
      if(token!==routeToken)return;
      const projectId=record.id;
      const endpoint='/projects/'+encodeURIComponent(projectId);
      return showEditor(record.project,async project=>{
        const result=await api(endpoint,'PUT',{project,revision:record.revision});
        record=result.record;
      },false,{
        history:{
          list:async()=>(await api(endpoint+'/revisions')).revisions,
          load:async revision=>(await api(endpoint+'/revisions/'+revision)).record.project,
        },
        share:{
          create:async()=>{
            const {token}=await api(endpoint+'/share','POST',{});
            return location.origin+'/s/'+token;
          },
          revoke:async()=>{await api(endpoint+'/share','DELETE',{});},
        },
      });
    }
    if(route==='s'&&id){
      page.replaceChildren(node('p','Загрузка проекта по ссылке…','loading'));
      const {record}=await api('/share/'+encodeURIComponent(id));
      if(token!==routeToken)return;
      return showEditor(record.project,async()=>{throw Error('Просмотр по ссылке не сохраняет изменения.');},true,{
        readonly:true,
        notice:'Проект по ссылке доступа · только просмотр. Версия '+record.revision+'.',
      });
    }
    page.innerHTML=home;
    const list=page.querySelector('#demo-list');
    for(const demo of Studio.demos()){
      const card=node('article','');
      const link=node('a','Открыть демо →');link.href='#demo/'+demo.id;
      card.append(node('h3',demo.title),node('p',demo.summary),link);
      list.append(card);
    }
    const preview=page.querySelector('#home-panel'), V=StudioVectors, p=Studio.demo();
    preview.append(V.el('rect',{x:3,y:3,width:634,height:324,rx:14,fill:'#142735',stroke:'#396278'}));
    for(let i=0;i<p.rows.length;i++){
      const y=55+i*92;
      preview.append(V.el('text',{x:40,y:y+11,fill:'#9ab3c3','font-size':13},'0'+(i+1)),
        V.el('rect',{x:100,y:y-2,width:432,height:19,rx:4,fill:'#34576a',stroke:'#61869a'}));
    }
    for(const device of p.devices){
      const shape=V.equipment(Studio.catalog.devices[device.part],Studio.catalog.devices[device.part].width*24,62);
      shape.setAttribute('transform',`translate(${100+device.slot*24} ${33+device.row*92})`);
      preview.append(shape);
    }
  }catch(error){
    if(token!==routeToken)return;
    page.replaceChildren(node('p',error.message,'loading'));
    const fallback=node('a','Открыть локальный редактор','button');
    fallback.href='#local';page.append(fallback);
  }
}

document.addEventListener('click',event=>{
  const link=event.target.closest('a[href^="#"]');
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  navigate(link.getAttribute('href').slice(1));
});
window.addEventListener('popstate',()=>{if(currentUrl!==location.pathname+location.hash)showPage();});
window.addEventListener('hashchange',()=>{if(currentUrl!==location.pathname+location.hash)showPage();});

// Позиции, добавленные владельцем в панели, доступны в редакторе без правки кода.
async function loadPlatformCatalog(){
  if(staticDemo||!/^https?:$/.test(location.protocol))return;
  try{
    const response=await fetch('/api/catalog',{credentials:'same-origin'});
    if(!response.ok)return;
    const data=await response.json();
    for(const item of data.items||[]){
      const key='plat-'+String(item.id).replace(/[^a-z0-9-]/gi,'').slice(0,40);
      if(Studio.catalog.devices[key])continue;
      const prefix={breaker:'QF',rcd:'QD',rcbo:'QFD',distributionBlock:'XD',accessory:'XA'}[item.kind]||'Q';
      Studio.catalog.devices[key]={name:item.name,brand:item.brand||'Каталог',sku:item.sku,
        kind:item.kind,width:Math.max(1,Number(item.width)||1),prefix,
        color:item.kind==='accessory'?'gray':item.kind==='breaker'?'blue':'teal',
        rating:item.rating||'',widthMm:null,source:item.source||'',category:'Каталог платформы',
        status:item.status,calcAllowed:!!item.calcAllowed,pins:['P1','P2'],pinStatus:'schematic',
        imported:item.status!=='documented',passportConfirmed:item.status==='documented',platformId:item.id};
    }
  }catch{}
}

(async()=>{
  await loadPlatformCatalog();
  showPage();
  if(!staticDemo&&typeof StudioFeedback!=='undefined') StudioFeedback.mountFab();
})();
