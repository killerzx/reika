'use strict';

// Локальные проекты в браузере: автосохранение, единый файл проекта, копия,
// история версий и восстановление после перезагрузки. Модуль не зависит от DOM:
// хранилище передаётся снаружи, поэтому логика проверяется тестами.
const StudioStore = (() => {
  const M = typeof module === 'undefined' ? Studio : require('./model.js');
  const prefix = 'reika-pro';
  const format = 'reika-project';
  const maxVersions = 30;

  const memory = new Map();
  const fallback = {
    getItem:key => (memory.has(key) ? memory.get(key) : null),
    setItem:(key,value) => memory.set(key, String(value)),
    removeItem:key => memory.delete(key),
  };
  let storage = typeof localStorage === 'undefined' ? fallback : localStorage;
  let idSeed = 0;

  function configure(next) {
    storage = next || fallback;
    return storage;
  }

  function read(key, fallbackValue) {
    try {
      const raw = storage.getItem(key);
      return raw === null ? fallbackValue : JSON.parse(raw);
    } catch { return fallbackValue; }
  }

  function write(key, value) {
    storage.setItem(key, JSON.stringify(value));
    return value;
  }

  const listKey = prefix + '-list';
  const lastKey = prefix + '-last';
  const versionKey = id => prefix + '-versions-' + id;

  function newId() {
    return 'p-' + Date.now().toString(36) + '-' + (idSeed++).toString(36) +
      Math.random().toString(36).slice(2, 6);
  }

  // Единый файл проекта: все щиты, связи, позиции, сечения и маршруты.
  function pack(project, meta = {}) {
    const p = M.validate(project);
    return {format, version:1, savedAt:meta.savedAt || new Date().toISOString(),
      id:meta.id || p.id, title:meta.title || p.title, project:p};
  }

  function unpack(input) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    if (!data || typeof data !== 'object') throw Error('Файл проекта пуст или повреждён.');
    const project = data.format === format || data.project ? data.project : data;
    if (!project) throw Error('В файле нет проекта.');
    return M.validate(project);
  }

  function list() {
    return read(listKey, []).map(item => ({...item}));
  }

  function save(project, meta = {}) {
    const p = M.validate(project);
    const id = meta.id || read(lastKey, null) || newId();
    const entry = {id, title:meta.title || p.title, savedAt:new Date().toISOString(),
      boards:M.allBoards(p).length, links:(p.boardLinks || []).length};
    const items = [entry, ...list().filter(item => item.id !== id)].slice(0, 50);
    write(listKey, items);
    write(prefix + '-project-' + id, pack(p, {id, title:entry.title, savedAt:entry.savedAt}));
    write(lastKey, id);
    const versions = read(versionKey(id), []);
    versions.unshift({revision:(versions[0]?.revision || 0) + 1, savedAt:entry.savedAt, project:p});
    write(versionKey(id), versions.slice(0, maxVersions));
    return entry;
  }

  function load(id) {
    const key = read(lastKey, null);
    const wanted = id || key;
    if (!wanted) return null;
    const file = read(prefix + '-project-' + wanted, null);
    return file ? unpack(file) : null;
  }

  function open(id) {
    const project = load(id);
    if (!project) throw Error('Сохранённый проект не найден.');
    const entry = list().find(item => item.id === id);
    return {id, project, entry};
  }

  // Копия проекта: новый ID, новое название, все щиты и ручные значения сохраняются.
  function duplicate(project, title) {
    const p = M.validate(project);
    const copy = M.validate({...p, id:'board-1', title:(title || p.title + ' (копия)').slice(0, 80)});
    return {...copy, boards:copy.boards.map((board, index) => ({...board, id:'board-' + (index + 2)}))};
  }

  function versions(id) {
    return read(versionKey(id), []).map(({revision, savedAt}) => ({revision, savedAt}));
  }

  function restore(id, revision) {
    const entry = read(versionKey(id), []).find(item => item.revision === revision);
    if (!entry) throw Error('Версия не найдена.');
    return unpack(entry);
  }

  function remove(id) {
    write(listKey, list().filter(item => item.id !== id));
    storage.removeItem(prefix + '-project-' + id);
    storage.removeItem(versionKey(id));
    if (read(lastKey, null) === id) storage.removeItem(lastKey);
  }

  function lastId() {
    return read(lastKey, null);
  }

  function autosave(project, delay = 600) {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(() => save(project), delay);
      return timer;
    };
  }

  return {format, prefix, configure, newId, pack, unpack, list, save, load, open, duplicate,
    versions, restore, remove, lastId, autosave, listKey, lastKey};
})();

if (typeof module !== 'undefined') module.exports = StudioStore;
