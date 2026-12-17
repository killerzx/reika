'use strict';
// Полный каталог Schneider Electric в редакторе: дерево категорий, поиск, фильтры,
// виртуальный список, отложенные изображения, карточка изделия, избранное,
// недавние, ручное заполнение габаритов и быстрая замена выбранного аппарата.
// Каталог загружается отдельным файлом только при первом открытии, чтобы старт
// редактора не зависел от размера каталога.
const StudioCatPanel = (() => {
  const DATA_URL = 'data/se-catalog.js';
  const FAV_KEY = 'reika-cat-fav';
  const RECENT_KEY = 'reika-cat-recent';
  const PARAM_KEY = 'reika-cat-params';
  const USED_KEY = 'reika-cat-used';
  const ROW = 82;
  const IMG = 'https://schneider-pro.ru/';
  const SITE = 'https://schneider-pro.ru/';
  const KIND_TITLES = {breaker:'Автомат', rcd:'УЗО', rcbo:'Дифавтомат',
    distributionBlock:'Распредблок', enclosure:'Корпус', accessory:'Изделие'};

  const state = {q:'', group:'', subgroup:'', kind:'', poles:'', amps:'', ma:'', fav:false, recent:false,
    sel:null, scroll:0, toast:''};
  let data = null, loading = null, hooks = null, ui = null, bySku = new Map(), byKey = new Map(), search = [], recent = [], favs = new Set(), params = {};

  const store = {
    read(key, fallback) {
      try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
      catch { return fallback; }
    },
    write(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    },
  };

  // el('label', {}, 'Текст', input) принимает и строки, и узлы.
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node[key] = value;
      else node.setAttribute(key, value);
    }
    for (const child of children) {
      if (child === undefined || child === null) continue;
      if (child instanceof Node) node.append(child);
      else node.append(document.createTextNode(String(child)));
    }
    return node;
  }

  function toast(message) {
    state.toast = message;
    if (!ui) return;
    ui.toast.textContent = message;
    ui.toast.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { if (ui) ui.toast.hidden = true; }, 4000);
  }

  // --- данные -------------------------------------------------------------
  function loadData() {
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = DATA_URL + '?v=' + (window.REIKA_CATALOG_HASH || document.querySelector('meta[name="reika-build"]')?.content || '');
      function done(error) {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        if (error) {
          script.remove();
          data = null;
          reject(error);
        } else resolve(data);
      }
      const timer = setTimeout(() => done(Error('Каталог Schneider Electric не ответил. Нажмите ещё раз, чтобы повторить.')), 12000);
      script.onload = () => {
        try {
          const loaded = window.REIKA_SE_CATALOG;
          if (!loaded || !Array.isArray(loaded.items)) throw Error('Файл каталога пуст.');
          data = loaded;
          prepare();
          done();
        } catch (error) { done(error); }
      };
      script.onerror = () => done(Error('Не удалось загрузить каталог Schneider Electric. Нажмите ещё раз, чтобы повторить.'));
      document.head.append(script);
    }).finally(() => { loading = null; });
    return loading;
  }

  function prepare() {
    const catalog = typeof Studio !== 'undefined' ? Studio.catalog : null;
    if (catalog) {
      // Объединение без дублей: ключ ищется по артикулу в уже загруженном каталоге.
      for (const [key, spec] of Object.entries(catalog.devices)) {
        if (spec.sku) bySku.set(String(spec.sku).toUpperCase(), key);
      }
    }
    recent = store.read(RECENT_KEY, []).filter(sku => typeof sku === 'string');
    favs = new Set(store.read(FAV_KEY, []));
    params = store.read(PARAM_KEY, {});
    search = data.items.map(item => (item[0] + ' ' + item[1] + ' ' + (item[12] || '')).toLowerCase());
    for (const item of data.items) byKey.set('se-' + item[0].toLowerCase().replace(/[^a-z0-9]/g, '-'), item);
    applySavedParams();
  }

  function applySavedParams() {
    const catalog = typeof Studio !== 'undefined' ? Studio.catalog : null;
    if (!catalog) return;
    for (const [sku, set] of Object.entries(params)) {
      const key = bySku.get(sku);
      if (!key || !catalog.devices[key]) continue;
      Object.assign(catalog.devices[key], paramFields(set));
    }
  }

  function paramFields(set) {
    const fields = {};
    const number = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
    if (number(set.width)) fields.width = Math.max(1, Math.min(12, Math.round(number(set.width))));
    if (number(set.pins)) fields.pins = Array.from({length:Math.max(2, Math.min(16, Math.round(number(set.pins))))}, (_, i) => 'P' + (i + 1));
    if (number(set.widthMm)) fields.widthMm = number(set.widthMm);
    if (number(set.height) || number(set.depth)) fields.dims = {height:number(set.height), depth:number(set.depth)};
    if (number(set.torque)) fields.torque = number(set.torque);
    if (number(set.icn)) fields.icn = number(set.icn);
    if (number(set.terminalSection)) fields.terminalSection = number(set.terminalSection);
    if (set.note) fields.paramsNote = String(set.note).slice(0, 200);
    fields.paramsConfirmed = true;
    return fields;
  }

  // В данных могут быть полные ссылки и пути: префикс добавляется один раз.
  const absolute = (base, value) => !value ? '' : (/^https?:/i.test(value) ? value : base + value);
  const itemOf = key => byKey.get(key) || null;
  const label = item => (data.groups.find(group => group[0] === item[4]) || [item[4], item[4]])[1] +
    (item[5] ? ' · ' + (data.subgroups.find(group => group[0] === item[5]) || [item[5], item[5]])[1] : '');

  function ratingOf(item) {
    const [, , , kind, , , poles, polesLabel, amps, ma, curve] = item;
    if (kind === 'breaker') return [polesLabel, curve ? curve + amps : '', curve ? 'А' : amps ? amps + ' А' : ''].filter(Boolean).join(' ');
    if (kind === 'rcd') return [polesLabel, amps ? amps + ' А' : '', ma ? ma + ' мА' : ''].filter(Boolean).join(' · ');
    if (kind === 'rcbo') return [polesLabel, curve ? curve + amps + ' А' : amps ? amps + ' А' : '', ma ? ma + ' мА' : ''].filter(Boolean).join(' · ');
    return '';
  }

  function pinsOf(item) {
    const poles = item[6] || 1;
    if (['breaker', 'rcd', 'rcbo'].includes(item[3])) return Math.max(2, poles * 2);
    return 2;
  }

  // Карточка каталога в формат оборудования редактора. Паспорт не выдумывается:
  // ширина в модулях производная от полюсов, габариты и контакты пусты до заполнения.
  function specOf(item) {
    const set = params[item[0]] || {};
    const spec = {
      name: item[1], brand: 'Schneider Electric', sku: item[0], unicode: '',
      kind: item[3], width: item[11] || 1, prefix: {breaker:'QF', rcd:'QD', rcbo:'QFD',
        distributionBlock:'XD', enclosure:'', accessory:'XA'}[item[3]] || 'Q',
      color: item[3] === 'accessory' ? 'gray' : item[3] === 'breaker' ? 'blue' : 'teal',
      rating: ratingOf(item), widthMm: null, source: absolute(SITE, item[13]),
      series: item[12] || '', poles: item[6] || '',
      image: absolute(IMG, item[2]), category: label(item),
      status: 'imported', pins: Array.from({length:pinsOf(item)}, (_, i) => 'P' + (i + 1)),
      pinStatus: 'schematic', imported: true, passportConfirmed: false,
    };
    return Object.assign(spec, paramFields(set));
  }

  // Использованное импортированное оборудование хранится в браузере: без этого
  // сохранённый проект не открывался бы повторно — карточки нет в памяти.
  function saveUsed(key, spec) {
    const used = store.read(USED_KEY, {});
    used[key] = spec;
    const keys = Object.keys(used);
    if (keys.length > 300) delete used[keys[0]];
    store.write(USED_KEY, used);
  }

  function hydrate() {
    const catalog = typeof Studio !== 'undefined' ? Studio.catalog : null;
    if (!catalog) return;
    const used = store.read(USED_KEY, {});
    for (const [key, spec] of Object.entries(used)) {
      if (!spec || typeof spec !== 'object') continue;
      if (!catalog.devices[key]) catalog.devices[key] = {...spec};
      if (spec.sku) bySku.set(String(spec.sku).toUpperCase(), key);
    }
    applySavedParams();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hydrate);
    else hydrate();
  }

  function ensureDevice(item) {
    const catalog = Studio.catalog;
    const existing = bySku.get(item[0]);
    if (existing && catalog.devices[existing]) return existing;
    let key = 'se-' + item[0].toLowerCase().replace(/[^a-z0-9]/g, '-');
    let suffix = 1;
    while (catalog.devices[key]) key = 'se-' + item[0].toLowerCase() + '-' + (++suffix);
    catalog.devices[key] = specOf(item);
    bySku.set(item[0], key);
    byKey.set(key, item);
    saveUsed(key, catalog.devices[key]);
    return key;
  }

  // Проекты хранят ключи каталога, а не копии карточек. В другом браузере
  // восстановить только известные ключи из штатного каталога до проверки JSON.
  async function validateProjectParts(project, validate) {
    if (!project || ![1, 2].includes(project.version)) return validate();
    const devices = Studio.catalog.devices;
    const boards = [project, ...(Array.isArray(project.boards) ? project.boards.slice(0, 64) : [])];
    const missing = new Set();
    for (const board of boards) {
      if (!Array.isArray(board?.devices)) continue;
      for (const device of board.devices) {
        const key = device?.part;
        if (typeof key === 'string' && /^se-[a-z0-9-]+$/.test(key) &&
            !Object.hasOwn(devices, key)) missing.add(key);
      }
    }
    if (!missing.size) return validate();
    await loadData();
    const staged = [];
    let result;
    try {
      for (const key of missing) {
        const item = byKey.get(key);
        if (!item || Object.hasOwn(devices, key)) continue;
        devices[key] = specOf(item);
        staged.push([key, item[0]]);
      }
      result = validate();
    } catch (error) {
      for (const [key] of staged) delete devices[key];
      throw error;
    }
    for (const [key, sku] of staged) {
      bySku.set(sku, key);
      saveUsed(key, devices[key]);
    }
    return result;
  }

  function deviceName(key) {
    const spec = Studio.catalog.devices[key];
    if (!spec) return '';
    return [spec.name, spec.brand, spec.sku].filter(Boolean).join(' ');
  }

  // --- фильтрация ---------------------------------------------------------
  function filtered() {
    const needle = state.q.trim().toLowerCase();
    const terms = needle ? needle.split(/\s+/).filter(Boolean) : [];
    const rows = [];
    const recentSet = new Set(recent);
    for (let index = 0; index < data.items.length; index++) {
      const item = data.items[index];
      if (state.group && item[4] !== state.group) continue;
      if (state.subgroup && item[5] !== state.subgroup) continue;
      if (state.kind && item[3] !== state.kind) continue;
      if (state.poles && String(item[6]) !== state.poles) continue;
      if (state.amps && String(item[8]) !== state.amps) continue;
      if (state.ma && String(item[9]) !== state.ma) continue;
      if (state.fav && !favs.has(item[0])) continue;
      if (state.recent && !recentSet.has(item[0])) continue;
      if (terms.length) {
        const text = search[index];
        if (!terms.every(term => text.includes(term))) continue;
      }
      rows.push(item);
    }
    if (state.recent) {
      const order = new Map(recent.map((sku, i) => [sku, i]));
      rows.sort((a, b) => (order.get(a[0]) ?? 999) - (order.get(b[0]) ?? 999));
    }
    return rows;
  }

  function facetValues(field) {
    const values = new Set();
    for (const item of data.items) {
      if (state.group && item[4] !== state.group) continue;
      const value = item[field];
      if (value && (field !== 6 || item[3] !== 'accessory')) values.add(value);
    }
    return [...values].sort((a, b) => Number(a) - Number(b));
  }

  // --- интерфейс ----------------------------------------------------------
  function styles() {
    if (document.getElementById('catx-style')) return;
    const style = el('style', {id:'catx-style'});
    style.textContent = `
    .catx{position:fixed;inset:0;z-index:8500;background:#0d1614;display:flex;flex-direction:column;color:#17211f;font:14px/1.45 system-ui,-apple-system,sans-serif}
    .catx *{box-sizing:border-box}
    .catx-head{display:flex;gap:10px;align-items:center;background:#fff;padding:10px 14px;border-bottom:1px solid #d7e0de;flex-wrap:wrap}
    .catx-head h2{font-size:16px;margin:0 8px 0 0;white-space:nowrap}
    .catx-head .catx-count{color:#5b6b68;font-size:12px}
    .catx-head input[type=search]{flex:1 1 260px;min-width:180px;padding:9px 12px;border:1px solid #c8d5d2;border-radius:8px;font-size:14px}
    .catx-close{margin-left:auto;border:1px solid #c8d5d2;background:#fff;border-radius:8px;padding:8px 12px;cursor:pointer;font:600 13px system-ui}
    .catx-body{flex:1;display:grid;grid-template-columns:236px minmax(0,1fr) 340px;min-height:0;background:#fff}
    .catx-tree{border-right:1px solid #e1e8e6;overflow:auto;padding:8px}
    .catx-tree button{display:flex;justify-content:space-between;gap:8px;width:100%;border:0;background:none;text-align:left;padding:7px 8px;border-radius:7px;cursor:pointer;font:13px system-ui;color:#22302d}
    .catx-tree button:hover{background:#eef4f2}
    .catx-tree button[aria-current="true"]{background:#0f6658;color:#fff}
    .catx-tree button small{opacity:.72;font-size:11px}
    .catx-tree h3{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#71817e;margin:12px 8px 4px}
    .catx-tree .catx-sub{padding-left:14px;font-size:12.5px}
    .catx-main{display:flex;flex-direction:column;min-width:0}
    .catx-filters{display:flex;gap:6px;padding:8px 10px;border-bottom:1px solid #e1e8e6;flex-wrap:wrap;align-items:center}
    .catx-filters select,.catx-filters input{padding:6px 8px;border:1px solid #c8d5d2;border-radius:7px;font:13px system-ui;background:#fff}
    .catx-filters label{display:flex;align-items:center;gap:4px;font-size:12px;color:#5b6b68}
    .catx-list{flex:1;overflow:auto;position:relative;contain:strict}
    .catx-spacer{position:relative}
    .catx-row{position:absolute;left:0;right:0;height:${ROW}px;display:flex;gap:10px;align-items:center;padding:6px 12px;border-bottom:1px solid #eef2f1;cursor:pointer}
    .catx-row:hover{background:#f4f9f8}
    .catx-row[aria-selected="true"]{background:#e6f3ef}
    .catx-row img{width:60px;height:60px;object-fit:contain;background:#f6f8f7;border-radius:6px;flex:none}
    .catx-row .catx-info{min-width:0;flex:1}
    .catx-row strong{display:block;font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .catx-row small{display:block;color:#64736f;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .catx-row .catx-actions{display:flex;gap:4px;flex:none}
    .catx-star{border:1px solid #d7e0de;background:#fff;border-radius:7px;width:32px;height:32px;cursor:pointer;font-size:15px;line-height:1;color:#c08a12}
    .catx-star[aria-pressed="true"]{background:#fff6dd;border-color:#e3c063}
    .catx-add{border:1px solid #0f6658;background:#0f6658;color:#fff;border-radius:7px;padding:7px 10px;font:600 12.5px system-ui;cursor:pointer;white-space:nowrap}
    .catx-add:hover{background:#0b5146}
    .catx-card{border-left:1px solid #e1e8e6;overflow:auto;padding:12px 14px;background:#fbfdfc}
    .catx-card img.catx-photo{width:100%;height:150px;object-fit:contain;background:#fff;border:1px solid #e7eeec;border-radius:8px}
    .catx-card h3{font-size:15px;margin:10px 0 4px;line-height:1.3}
    .catx-card .catx-sku{font:600 12.5px ui-monospace,monospace;color:#0f6658}
    .catx-card dl{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:12.5px;margin:10px 0}
    .catx-card dt{color:#677673}
    .catx-card dd{margin:0}
    .catx-note{background:#fff7e6;border:1px solid #f0d79a;border-radius:8px;padding:8px 10px;font-size:12px;color:#6a4d10;margin:10px 0}
    .catx-note b{display:block;margin-bottom:3px}
    .catx-card form{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0}
    .catx-card form label{font-size:11.5px;color:#677673;display:flex;flex-direction:column;gap:2px}
    .catx-card form input{padding:5px 7px;border:1px solid #c8d5d2;border-radius:6px;font:12.5px system-ui;width:100%}
    .catx-card .catx-wide{grid-column:1/-1}
    .catx-card button.catx-primary{width:100%;border:0;background:#0f6658;color:#fff;border-radius:8px;padding:10px;font:600 13.5px system-ui;cursor:pointer;margin-top:6px}
    .catx-card button.catx-ghost{width:100%;border:1px solid #c8d5d2;background:#fff;border-radius:8px;padding:8px;font:600 12.5px system-ui;cursor:pointer;margin-top:6px}
    .catx-card ul{list-style:none;padding:0;margin:6px 0;font-size:12.5px}
    .catx-card ul li{padding:5px 0;border-bottom:1px solid #eef2f1;display:flex;justify-content:space-between;gap:8px}
    .catx-card a{color:#0f6658}
    .catx-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#0f6658;color:#fff;padding:10px 16px;border-radius:10px;font:600 13px system-ui;z-index:8600;box-shadow:0 10px 26px rgba(0,0,0,.28)}
    .catx-empty{padding:24px;color:#677673;text-align:center}
    @media (max-width:900px){
      .catx-body{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr) auto}
      .catx-tree{border-right:0;border-bottom:1px solid #e1e8e6;max-height:132px;display:flex;flex-wrap:wrap;gap:2px}
      .catx-tree h3{width:100%}
      .catx-tree button{width:auto}
      .catx-card{border-left:0;border-top:1px solid #e1e8e6;max-height:46vh}
      .catx-card img.catx-photo{height:96px}
    }
    @media (max-width:560px){
      .catx-head h2{font-size:14px}
      .catx-row{height:${ROW + 14}px}
      .catx-row img{width:48px;height:48px}
    }`;
    document.head.append(style);
  }

  function build() {
    styles();
    ui = {};
    const wrap = el('div', {class:'catx', role:'dialog', 'aria-modal':'true', 'aria-label':'Каталог Schneider Electric'});
    ui.wrap = wrap;
    ui.count = el('span', {class:'catx-count'});
    ui.search = el('input', {type:'search', placeholder:'Название, серия или артикул: iC60N, A9F, 16A', 'aria-label':'Поиск по каталогу'});
    ui.search.oninput = () => { state.q = ui.search.value; state.scroll = 0; ui.list.scrollTop = 0; renderList(); };
    const close = el('button', {class:'catx-close', type:'button', text:'Закрыть ✕'});
    close.onclick = () => StudioCatPanel.close();
    wrap.append(el('header', {class:'catx-head'},
      el('h2', {}, 'Каталог Schneider Electric'), ui.count, ui.search, close));

    const body = el('div', {class:'catx-body'});
    ui.tree = el('nav', {class:'catx-tree', 'aria-label':'Категории каталога'});
    ui.filters = el('div', {class:'catx-filters'});
    ui.list = el('div', {class:'catx-list', tabindex:'0', 'aria-label':'Позиции каталога'});
    ui.spacer = el('div', {class:'catx-spacer'});
    ui.list.append(ui.spacer);
    ui.list.onscroll = () => { state.scroll = ui.list.scrollTop; renderRows(); };
    ui.card = el('aside', {class:'catx-card', 'aria-label':'Карточка изделия'});
    const main = el('div', {class:'catx-main'}, ui.filters, ui.list);
    main.className = 'catx-main';
    body.append(ui.tree, main, ui.card);
    wrap.append(body);
    ui.toast = el('div', {class:'catx-toast', role:'status', hidden:'hidden'});
    wrap.append(ui.toast);
    document.body.append(wrap);
    // Слушатель на документе: фокус может уйти с панели после перерисовки строк.
    document.addEventListener('keydown', event => {
      if (!ui || ui.wrap.hidden) return;
      if (event.key === 'Escape') { event.preventDefault(); StudioCatPanel.close(); }
      if (event.key === '/' && document.activeElement !== ui.search) { event.preventDefault(); ui.search.focus(); }
    });
    buildTree();
    buildFilters();
    renderList();
    renderCard();
    ui.search.focus();
  }

  function buildTree() {
    const total = data.items.length;
    const special = (title, pressed, action, count) => {
      const button = el('button', {type:'button', 'aria-current':String(!!pressed)}, title);
      button.append(el('small', {}, String(count)));
      button.onclick = action;
      return button;
    };
    const nodes = [el('h3', {}, 'Подборки'),
      special('Все позиции', !state.group && !state.fav && !state.recent, () => {
        state.group = ''; state.subgroup = ''; state.fav = false; state.recent = false; reset(''); buildTree(); buildFilters(); renderList();
      }, total),
      special('★ Избранное', state.fav, () => {
        state.fav = !state.fav; state.recent = false; reset(''); buildTree(); renderList();
      }, favs.size),
      special('↺ Недавние', state.recent, () => {
        state.recent = !state.recent; state.fav = false; reset(''); buildTree(); renderList();
      }, recent.length),
      el('h3', {}, 'Категории')];
    const counts = new Map();
    for (const item of data.items) counts.set(item[4], (counts.get(item[4]) || 0) + 1);
    for (const [id, title] of data.groups) {
      const active = state.group === id && !state.fav && !state.recent;
      const button = el('button', {type:'button', 'aria-current':String(active)}, title);
      button.append(el('small', {}, String(counts.get(id) || 0)));
      button.onclick = () => {
        state.group = state.group === id ? '' : id; state.subgroup = '';
        state.fav = false; state.recent = false; reset(''); buildTree(); buildFilters(); renderList();
      };
      nodes.push(button);
      if (state.group === id) {
        const subs = new Map();
        for (const item of data.items) if (item[4] === id && item[5]) subs.set(item[5], (subs.get(item[5]) || 0) + 1);
        for (const [subId, subTitle] of data.subgroups) {
          if (!subs.has(subId)) continue;
          const sub = el('button', {type:'button', class:'catx-sub', 'aria-current':String(state.subgroup === subId)}, subTitle);
          sub.append(el('small', {}, String(subs.get(subId))));
          sub.onclick = () => { state.subgroup = state.subgroup === subId ? '' : subId; reset(''); buildTree(); renderList(); };
          nodes.push(sub);
        }
      }
    }
    ui.tree.replaceChildren(...nodes);
  }

  // Сброс прокрутки списка без изменения выбранных фильтров.
  function reset() {
    state.scroll = 0;
    ui.list.scrollTop = 0;
  }

  function select(initial, label, values, current, onChange, allLabel) {
    const node = el('select', {'aria-label':label});
    node.append(new Option(allLabel || label, ''));
    for (const value of values) node.append(new Option(KIND_TITLES[value] || String(value), String(value)));
    node.value = current || '';
    node.onchange = () => onChange(node.value);
    return el('label', {}, label, node);
  }

  function buildFilters() {
    const kind = select('', 'Тип', Object.keys(KIND_TITLES), state.kind, value => { state.kind = value; reset(''); renderList(); }, 'Все типы');
    const poles = select('', 'Полюса', facetValues(6), state.poles, value => { state.poles = String(value); reset(''); renderList(); }, 'Любые полюса');
    const amps = select('', 'Ток', facetValues(8), state.amps, value => { state.amps = String(value); reset(''); renderList(); }, 'Любой ток');
    const ma = select('', 'Уставка', facetValues(9), state.ma, value => { state.ma = String(value); reset(''); renderList(); }, 'Любая уставка');
    const resetBtn = el('button', {type:'button', class:'catx-ghost', style:'width:auto;margin:0;padding:6px 10px'}, 'Сбросить фильтры');
    resetBtn.onclick = () => {
      Object.assign(state, {q:'', subgroup:'', kind:'', poles:'', amps:'', ma:'', fav:false, recent:false});
      ui.search.value = '';
      buildTree(); buildFilters(); reset(''); renderList();
    };
    ui.filters.replaceChildren(kind, poles, amps, ma, resetBtn);
  }

  function renderList() {
    const rows = filtered();
    ui.rows = rows;
    ui.spacer.style.height = (rows.length * ROW) + 'px';
    ui.spacer.replaceChildren();
    ui.count.textContent = rows.length === data.items.length
      ? 'Позиций: ' + rows.length
      : 'Найдено: ' + rows.length + ' из ' + data.items.length;
    if (!rows.length) {
      ui.spacer.style.height = 'auto';
      ui.spacer.append(el('p', {class:'catx-empty'}, 'Ничего не найдено. Измените запрос или сбросьте фильтры.'));
      return;
    }
    renderRows();
    if (state.sel && !rows.includes(state.sel)) { state.sel = null; renderCard(); }
  }

  // Виртуализация: в DOM живут только видимые строки, изображения грузятся лениво.
  function renderRows() {
    const rows = ui.rows || [];
    const height = ui.list.clientHeight || 600;
    const first = Math.max(0, Math.floor(state.scroll / ROW) - 3);
    const last = Math.min(rows.length, Math.ceil((state.scroll + height) / ROW) + 3);
    const nodes = [];
    for (let index = first; index < last; index++) {
      const item = rows[index];
      const row = el('div', {class:'catx-row', 'aria-selected':String(state.sel === item), style:'top:' + (index * ROW) + 'px',
        'aria-posinset':String(index + 1), 'aria-setsize':String(rows.length)});
      const img = el('img', {alt:'', loading:'lazy', decoding:'async', width:'60', height:'60'});
      img.src = absolute(IMG, item[2]);
      img.onerror = () => { img.removeAttribute('src'); img.alt = 'нет фото'; };
      const info = el('div', {class:'catx-info'});
      info.append(el('strong', {}, item[1]),
        el('small', {}, [item[0], ratingOf(item), item[11] > 1 ? item[11] + ' мод.' : ''].filter(Boolean).join(' · ')),
        el('small', {}, label(item)));
      const actions = el('div', {class:'catx-actions'});
      const star = el('button', {class:'catx-star', type:'button', 'aria-pressed':String(favs.has(item[0])),
        'aria-label':favs.has(item[0]) ? 'Убрать из избранного' : 'Добавить в избранное', title:'В избранное'}, '★');
      star.onclick = event => {
        event.stopPropagation();
        if (favs.has(item[0])) favs.delete(item[0]); else favs.add(item[0]);
        store.write(FAV_KEY, [...favs]);
        renderList(); buildTree(); renderCard();
      };
      const add = el('button', {class:'catx-add', type:'button'}, 'Добавить');
      add.onclick = event => { event.stopPropagation(); addItem(item); };
      actions.append(star, add);
      row.append(img, info, actions);
      row.onclick = () => { state.sel = item; renderRows(); renderCard(); };
      nodes.push(row);
    }
    ui.spacer.replaceChildren(...nodes);
  }

  function accessories(item) {
    const hardware = typeof StudioHardware !== 'undefined' ? StudioHardware.types : null;
    if (!hardware) return [];
    const groups = {
      breaker: ['comb1', 'comb3', 'plug', 'dinRail', 'endStop'],
      rcd: ['comb1', 'plug', 'dinRail', 'endStop'],
      rcbo: ['comb1', 'plug', 'dinRail', 'endStop'],
      distributionBlock: ['block', 'terminal', 'dinRail'],
      enclosure: ['dinRail', 'duct40', 'glandM20', 'glandM25'],
      accessory: ['dinRail', 'endStop', 'duct40'],
    }[item[3]] || [];
    return groups.filter(key => hardware[key]).map(key => ({key, ...hardware[key]}));
  }

  // Полнота технических данных позиции каталога. Схематические порты не считаются
  // подтверждёнными контактами: нужно значение из паспорта.
  function completenessOf(item) {
    const set = params[item[0]] || {};
    const fields = [
      ['название', item[1]], ['артикул', item[0]], ['тип', item[3]],
      ['номинал', ratingOf(item)], ['полюса', item[6]], ['модулей', item[11]],
      ['серия', item[12]], ['фото', item[2]], ['источник', item[13]],
      ['ширина, мм', set.widthMm], ['высота, мм', set.height], ['глубина, мм', set.depth],
      ['контакты по паспорту', set.pins], ['сечение клемм', set.terminalSection],
      ['момент затяжки', set.torque],
    ];
    const missing = fields.filter(([, value]) => !value).map(([label]) => label);
    return {have:fields.length - missing.length, all:fields.length, missing,
      percent:Math.round((fields.length - missing.length) / fields.length * 100)};
  }

  function renderCard() {
    const item = state.sel;
    if (!item) {
      ui.card.replaceChildren(el('h3', {}, 'Карточка изделия'),
        el('p', {class:'catx-empty'}, 'Выберите позицию в списке. Здесь появятся фото, артикул, габариты и совместимые аксессуары.'));
      return;
    }
    const nodes = [];
    const photo = el('img', {class:'catx-photo', alt:item[1], loading:'lazy', decoding:'async'});
    photo.src = absolute(IMG, item[2]);
    photo.onerror = () => photo.removeAttribute('src');
    nodes.push(photo, el('h3', {}, item[1]), el('p', {class:'catx-sku'}, item[0]));
    nodes.push(el('p', {class:'fine'}, label(item)));
    const list = el('dl');
    const done = completenessOf(item);
    const rows = [['Тип', KIND_TITLES[item[3]] || item[3]], ['Номинал', ratingOf(item) || '—'],
      ['Полюса', item[7] || '—'], ['Модулей', (item[11] || 1) + (item[14]?.moduleWidthSource === 'manufacturer-table' ? ' — по каталогу производителя' : ' — условно')], ['Серия', item[12] || '—'],
      ['Полнота данных', done.have + ' из ' + done.all + ' · ' + done.percent + ' %']];
    for (const [term, value] of rows) list.append(el('dt', {}, term), el('dd', {}, String(value)));
    nodes.push(list);
    if (done.missing.length) {
      nodes.push(el('p', {class:'fine'}, 'Не хватает: ' + done.missing.join(', ') + '.'));
    }
    if (!params[item[0]]?.note) {
      const note = el('div', {class:'catx-note'});
      note.append(el('b', {}, 'Габариты и контакты не подтверждены'),
        el('span', {}, item[14]?.moduleWidthSource === 'manufacturer-table'
          ? 'Число модулей сверено с каталогом производителя. Точные габариты, схема контактов и данные клемм требуют паспорта артикула.'
          : 'Магазин даёт только название, артикул и фото. Заполните ширину, высоту, глубину и число контактов по паспорту Schneider Electric. Без этого аппарат ставится условно и помечается в спецификации.'));
      nodes.push(note);
    }
    const form = el('form');
    const field = (name, title, value, step) => {
      const input = el('input', {name, type:'number', min:'0', step:step || '1', value:value || ''});
      return el('label', {}, title, input);
    };
    const has = params[item[0]] || {};
    form.append(field('width', 'Модулей', has.width || item[11] || 1),
      field('pins', 'Контактов', has.pins || pinsOf(item)),
      field('widthMm', 'Ширина, мм', has.widthMm, '0.1'),
      field('height', 'Высота, мм', has.height, '0.1'),
      field('depth', 'Глубина, мм', has.depth, '0.1'),
      field('torque', 'Момент, Н·м', has.torque, '0.1'),
      field('terminalSection', 'Клемма, мм²', has.terminalSection, '0.5'),
      field('icn', 'Icn, кА', has.icn, '0.5'));
    const source = el('input', {name:'note', type:'text', placeholder:'Источник: паспорт, страница'});
    source.value = has.note || '';
    form.append(el('label', {class:'catx-wide'}, 'Источник паспорта', source));
    const save = el('button', {class:'catx-ghost', type:'submit'}, 'Сохранить параметры');
    form.append(save);
    form.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      params[item[0]] = values;
      store.write(PARAM_KEY, params);
      const key = bySku.get(item[0]);
      if (key && Studio.catalog.devices[key]) Object.assign(Studio.catalog.devices[key], paramFields(values));
      toast('Параметры сохранены для ' + item[0] + '.');
      renderCard();
    };
    nodes.push(form);

    const add = el('button', {class:'catx-primary', type:'button'},
      state.fav && favs.has(item[0]) ? 'Добавить снова' : 'Добавить на компоновку');
    add.onclick = () => addItem(item);
    nodes.push(add);
    if (hooks && hooks.selection && hooks.selection()) {
      const current = Studio.catalog.devices[hooks.selection().part];
      const replace = el('button', {class:'catx-ghost', type:'button'},
        'Заменить выбранный ' + hooks.selection().tag + (current ? ' (' + current.name + ')' : ''));
      replace.onclick = () => replaceItem(item);
      nodes.push(replace);
    }
    const star = el('button', {class:'catx-ghost', type:'button'},
      favs.has(item[0]) ? '★ Убрать из избранного' : '☆ В избранное');
    star.onclick = () => {
      if (favs.has(item[0])) favs.delete(item[0]); else favs.add(item[0]);
      store.write(FAV_KEY, [...favs]);
      buildTree(); renderList(); renderCard();
    };
    nodes.push(star);

    const fits = accessories(item);
    if (fits.length) {
      nodes.push(el('h3', {}, 'Совместимые аксессуары'));
      const ul = el('ul');
      for (const accessory of fits) {
        const li = el('li');
        li.append(el('span', {}, accessory.name + (accessory.sku ? ' · ' + accessory.sku : '')),
          el('span', {class:'fine'}, accessory.category || ''));
        ul.append(li);
      }
      nodes.push(ul, el('p', {class:'fine'}, 'Аксессуары ставятся на физической компоновке: открытая библиотека монтажных элементов → категория.'));
    }
    if (item[13]) {
      const link = el('a', {href:absolute(SITE, item[13]), target:'_blank', rel:'noopener noreferrer'}, item[14]?.moduleWidthSource === 'manufacturer-table' ? 'Каталог производителя (PDF)' : 'Карточка на сайте магазина');
      nodes.push(el('p', {class:'fine'}, link));
    }
    ui.card.replaceChildren(...nodes);
  }

  function remember(sku) {
    recent = [sku, ...recent.filter(value => value !== sku)].slice(0, 20);
    store.write(RECENT_KEY, recent);
    if (ui) buildTree();
  }

  function addItem(item) {
    if (!hooks || !hooks.add) return;
    try {
      const key = ensureDevice(item);
      remember(item[0]);
      hooks.add(key);
      toast('Добавлено: ' + item[0] + ' · ' + item[1].slice(0, 48));
      renderRows();
      if (!params[item[0]]) {
        ui.card.querySelector('.catx-note')?.scrollIntoView({block:'nearest'});
      }
    } catch (error) {
      toast('Не удалось добавить: ' + error.message);
    }
  }

  function replaceItem(item) {
    if (!hooks || !hooks.replace) return;
    try {
      const key = ensureDevice(item);
      remember(item[0]);
      hooks.replace(key);
      toast('Заменено на ' + item[0] + '.');
    } catch (error) {
      toast('Не удалось заменить: ' + error.message);
    }
  }

  return {
    async open(options = {}) {
      hooks = options;
      if (!ui) {
        await loadData();
        if (hooks !== options || options.canOpen?.() === false) return;
        if (!ui) build();
        return;
      }
      ui.wrap.hidden = false;
      state.sel = null;
      renderList();
      renderCard();
      buildTree();
      ui.search.focus();
    },
    close() {
      if (ui) ui.wrap.hidden = true;
      if (hooks && hooks.closed) hooks.closed();
    },
    isOpen() { return !!ui && !ui.wrap.hidden; },
    // Для тестов и отладки: те же данные, что видит интерфейс.
    hydrate, validateProjectParts,
    data: () => data,
    filter: (patch = {}) => { Object.assign(state, patch); return filtered(); },
    spec: item => specOf(item),
    completeness: item => completenessOf(item),
    state,
  };
})();

if (typeof module !== 'undefined') module.exports = StudioCatPanel;
