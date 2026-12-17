'use strict';

const RailEditor = (() => {
  const M = Studio, R=StudioRouting, V=StudioVectors, U=StudioMulti;
  const SC = StudioShortCircuit, SEL = StudioSelectivity, TH = StudioThermal;
  const svgNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, value) {
    const node = document.createElementNS(svgNS,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (value !== undefined) node.textContent = value;
    return node;
  }
  function html(tag,text,cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function download(name, contents, type) {
    const url = URL.createObjectURL(new Blob([contents],{type}));
    const link = document.createElement('a');
    link.href=url;
    link.download=name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  const csv = rows => '\ufeff'+rows.map(row=>row.map(M.csvCell).join(';')).join('\r\n');

  function mount(root, initial, save, demo=false, options={}) {
    root.innerHTML = `
      <div class="editor-head"><div><p class="eyebrow">${demo?'Интерактивная демонстрация':'Рабочее пространство'}</p><h1 data-title></h1></div>
      <div class="group"><button data-act="undo" aria-label="Отменить">↶</button><button data-act="redo" aria-label="Повторить">↷</button>
      <button data-act="new">Новый проект</button><button data-act="import">Импорт</button><input data-file type="file" accept=".json,application/json" hidden>
      <details class="export-menu"><summary>Экспорт</summary><div class="group"><button data-act="json">JSON</button><button data-act="pdf">PDF щита</button><button data-act="pdf-full">PDF проекта</button><select data-format aria-label="Формат листа"><option value="A4">A4</option><option value="A3">A3</option><option value="A2">A2</option><option value="A1">A1</option><option value="A0">A0</option></select><button data-act="pdf-preview">Просмотр PDF</button><button data-act="svg">SVG</button><button data-act="schedule-csv">Ведомость проводов CSV</button><button data-act="dxf">DXF</button><button data-act="xlsx">XLSX</button></div></details><details class="export-menu" data-act="history-menu"><summary>История</summary><div class="menu-body" data-history></div></details>
      <details class="export-menu" data-act="share-menu"><summary>Ссылка</summary><div class="menu-body" data-share></div></details><button data-act="print">Печать / PDF</button><button class="primary" data-act="save">Сохранить</button></div></div>
      <p class="editor-status" role="status" data-status></p>
      <p class="safety-bar" role="alert" data-safety hidden></p>
      <div class="editor-grid"><aside class="editor-side"><div class="ep-lib-search"><input data-filter aria-label="Поиск оборудования" placeholder="Поиск: артикул, серия, номинал"></div><div class="ep-lib-row"><select data-brand aria-label="Производитель"><option value="">Все производители</option></select><button data-act="full-catalog" type="button" class="ep-schneider" title="Полный каталог Schneider Electric">Полный каталог Schneider</button></div><div class="ep-chips" data-chips><button type="button" class="ep-chip" data-cat="all" aria-pressed="true">Все</button><button type="button" class="ep-chip" data-cat="breaker" aria-pressed="false">Автоматы</button><button type="button" class="ep-chip" data-cat="rcd" aria-pressed="false">УЗО и дифавтоматы</button><button type="button" class="ep-chip" data-cat="contactor" aria-pressed="false">Контакторы и реле</button><button type="button" class="ep-chip" data-cat="terminal" aria-pressed="false">Клеммники</button><button type="button" class="ep-chip" data-cat="busbar" aria-pressed="false">Шины</button><button type="button" class="ep-chip" data-cat="meter" aria-pressed="false">Счётчики</button></div><div class="ep-lib-tabs"><button type="button" class="ep-lib-tab" data-lib-tab="all" aria-pressed="true">Все</button><button type="button" class="ep-lib-tab" data-lib-tab="fav" aria-pressed="false">★ Избранное</button><button type="button" class="ep-lib-tab" data-lib-tab="recent" aria-pressed="false">Недавние</button></div><div data-parts class="parts ep-cards"></div>      <div class="group list-pages" data-part-pages></div><div class="ep-lib-foot"><button data-act="catalog" type="button">Открыть каталог…</button></div></aside>
      <dialog data-catalog class="catalog-dialog"><form method="dialog"><div class="group between"><h2>Каталог оборудования</h2><button value="close">Закрыть</button></div><p><button type="button" data-act="catalog-schneider">Полный каталог Schneider Electric</button></p>
      <div class="catalog-filters"><label>Производитель<select name="brand"></select></label><label>Тип<select name="kind"></select></label><button type="button" data-act="catalog-import">Импорт своего оборудования…</button><input type="file" accept="application/json,.json" data-user-parts hidden aria-label="Файл оборудования">
      <label>Полюса<select name="poles"></select></label><label>Ток, А<select name="current"></select></label>
      <label>Поиск<input name="query" placeholder="Серия, модель, артикул"></label></div>
      <p class="fine" data-catalog-count></p>
      <div class="table-wrap"><table><thead><tr><th>Производитель</th><th>Модель</th><th>Артикул</th><th>Номинал</th><th>Мод.</th><th>Данные</th><th></th></tr></thead><tbody data-catalog-rows></tbody></table></div>
      </form></dialog>
      <section class="canvas-card" aria-label="Композиция щита"><div class="board-bar">
      <label>Щит<select data-board></select></label>
      <button data-act="boards" aria-pressed="false">Все щиты</button>
      <button data-act="board-add">Добавить щит</button>
      <button data-act="board-dup">Дублировать</button>
      <button data-act="board-edit">Редактировать</button>
      <button data-act="board-del">Удалить</button>
      <button data-act="board-connect">Соединить щиты</button>
      <button data-act="scheme">Схема проекта</button>
      <button data-act="mount">Физическая компоновка</button>
      <button data-act="overlap-scheme">Наложения схемы</button>
      <button data-act="expand-all">Развернуть все</button>
      <button data-act="collapse-all">Свернуть все</button>
      <button data-act="project-check">Проверить проект</button>
      <span class="fine" data-board-count></span></div><div class="canvas-tools">
      <button data-act="layout" aria-pressed="true">Компоновка</button><button data-act="wiring" aria-pressed="false">Провода</button><button data-act="diagram" aria-pressed="false">Однолинейная</button><button data-act="spec" aria-pressed="false">Спецификация</button>
      <button data-act="out" aria-label="Уменьшить">−</button><output data-scale></output><button data-act="in" aria-label="Увеличить">+</button>
      <button data-act="fit">Вписать</button><button data-act="fullscreen" aria-label="Полный экран" title="Полный экран (F11)">⛶</button><output data-selection hidden></output>
      <span class="sel-tools" data-sel-tools hidden><button data-act="align-left" title="Выровнять по левому краю">⇤</button><button data-act="align-center" title="Выровнять по центру">↔</button><button data-act="align-top" title="Выровнять по верху">⇧</button><button data-act="group-delete" title="Удалить выбранные аппараты">Удалить</button></span><label class="font-size">Шрифт<select data-font aria-label="Размер подписей"><option value="0.8">Мелкий</option><option value="1" selected>Обычный</option><option value="1.25">Крупный</option><option value="1.5">Очень крупный</option></select></label><button data-act="auto-format">Формат авто</button><button data-act="animate" hidden>Показать сборку</button></div>
      <svg class="canvas" data-svg role="group" aria-label="Графический холст"></svg><p class="fine canvas-note" data-hint>Перетащите аппарат на рейку. Пустая область перемещает холст. Масштаб — колесом или кнопками.</p></section>
      <aside class="editor-side inspector"><h2>Свойства</h2><form data-device hidden><h3 data-device-name></h3>
      <label class="ep-comb-toggle"><input data-comb-toggle type="checkbox" role="switch"> Гребёнка на компоновке</label><p class="fine ep-comb-hint" data-comb-hint></p><label>Маркировка<input name="tag" maxlength="24" required></label>
      <label>Название<input name="label" maxlength="80" required></label><div class="pair"><label>Рейка<input name="row" type="number" min="1" max="12" required></label>
      <label>Место<input name="slot" type="number" min="1" max="36" required></label></div>
      <label>Фаза<select name="phase"><option value="">Не указана</option><option value="L">L (однофазная)</option><option value="L1">L1</option><option value="L2">L2</option><option value="L3">L3</option><option value="N">N</option><option value="PE">PE</option></select></label><button>Применить</button><button type="button" data-act="remove" class="ep-remove-device">Удалить аппарат</button></form>
      <details data-bus-panel hidden><summary>Секции и перемычки шины</summary><div data-bus-editor></div></details>
      <form data-project><h3>Параметры щита</h3><p class="fine" data-shield-size></p>
      <label>Сеть<select name="supply"><option value="">Укажите сеть</option><option value="230">Однофазная · 230 В</option><option value="400">Трёхфазная · 400 В</option></select></label><label>Название<input name="title" maxlength="80" required></label><label>Корпус<select name="enclosure"><option value="">Пользовательские рейки</option></select></label>
      <label>Мест по рейкам<input name="rows" maxlength="60" required></label><button>Применить</button></form>
            <details data-board-panel open><summary>Щит</summary>
      <form data-board-form><label>Название щита<input name="title" maxlength="80" required></label>
      <label>Обозначение<input name="designation" maxlength="24" required></label>
      <label>Место установки<input name="location" maxlength="60" placeholder="Этажный щит, коридор"></label>
      <button>Применить данные щита</button></form></details>
      <details data-boardlinks-panel open><summary>Межщитовые связи</summary>
      <form data-boardlink-form><div class="pair"><label>Питающий щит<select name="fromBoard" required></select></label>
      <label>Питаемый щит<select name="toBoard" required></select></label></div>
      <div class="pair"><label>Аппарат питания<select name="fromDevice" required></select></label>
      <label>Клемма питания<select name="fromPin" required></select></label></div>
      <div class="pair"><label>Аппарат приёма<select name="toDevice" required></select></label>
      <label>Клемма приёма<select name="toPin" required></select></label></div>
      <div class="pair"><label>Маркировка кабеля<input name="tag" maxlength="24" value="К1" required></label>
      <label>Фаз<select name="phases"><option value="1">1</option><option value="3">3</option></select></label></div>
      <label>Марка кабеля<select name="mark"><option value="ВВГнг(А)-LS">ВВГнг(А)-LS</option><option value="ВВГнг(А)-FRLS">ВВГнг(А)-FRLS</option><option value="NYM">NYM</option><option value="ПВС">ПВС</option></select></label>
      <div class="pair"><label>Жил<select name="cores"><option value="3">3</option><option value="4">4</option><option value="5">5</option><option value="2">2</option></select></label>
      <label>Длина, м<input name="length" type="number" step="any" min="0.5" max="2000" value="20" required></label></div>
      <div class="pair"><label>Сечение, мм²<input name="section" type="number" step="any" min="0.5" max="300" value="2.5" required></label>
      <label>Сечение<select name="calcMode"><option value="auto">Авто</option><option value="manual">Ручное</option></select></label></div>
      <div class="pair"><label>Материал жилы<select name="material"><option value="copper">Медь</option><option value="aluminium">Алюминий</option></select></label>
      <label>Тип жилы<select name="conductor"><option value="rigid">Жёсткая</option><option value="flexible">Гибкая</option></select></label></div>
      <label>Назначение линии<select name="role"><option value="main">Основная</option><option value="reserve">Резервная</option><option value="generator">Генератор</option><option value="inverter">Инвертор</option></select></label>
      <fieldset class="conditions"><legend>Условия прокладки</legend>
      <div class="pair"><label>Способ<select name="method"><option>A1</option><option>A2</option><option selected>B1</option><option>B2</option><option>C</option><option>D1</option><option>D2</option></select></label>
      <label>Изоляция<select name="insulation"><option value="pvc">ПВХ</option><option value="xlpe">XLPE</option></select></label></div>
      <div class="pair"><label>Температура, °C<input name="ambient" type="number" min="-5" max="50" value="30" required></label>
      <label>Групповой коэффициент<input name="grouped" type="number" step="0.05" min="0.2" max="1" value="1" required></label></div></fieldset>
      <fieldset data-core-set><legend>Жилы кабеля</legend>
      <p class="fine">Жилы задаются явно. По умолчанию — по системе заземления проекта. Концы жил N и PE можно перенести на свои клеммники или шины.</p>
      <div class="table-wrap"><table><thead><tr><th>Жила</th><th>Сечение, мм²</th><th>Откуда: аппарат</th><th>Клемма</th><th>Куда: аппарат</th><th>Клемма</th><th>Наконечник со стороны питания</th><th>Наконечник со стороны приёма</th><th></th></tr></thead><tbody data-core-rows></tbody></table></div>
      <button type="button" data-core-add>Добавить жилу</button></fieldset>
      <button data-link-submit>Соединить щиты</button><button type="button" data-link-cancel hidden>Отменить редактирование</button></form>
      <div data-boardlinks-list></div><p class="fine" data-boardlink-result></p></details>
      <details data-project-panel open><summary>Проект: дерево, проверки и обозначения</summary>
      <div data-tree class="tree"></div><p class="fine" data-project-check></p>
      <button type="button" data-act="unique-tags">Сделать обозначения уникальными</button>
      <label>Перейти к аппарату другого щита<select data-jump></select></label>
      <button type="button" data-act="jump">Открыть аппарат</button></details>
      <details data-wires-panel open><summary>Провода: свойства и группа</summary>
      <form data-wire-form><p class="fine" data-wire-empty>Щёлкните провод на виде «Провода».</p>
      <div data-wire-fields hidden><label>Маркировка<input name="tag" maxlength="24"></label>
      <div class="pair"><label>Сечение, мм²<input name="section" type="number" step="any" min="0.14" max="300"></label>
      <label>Фаза<select name="phase"><option value="">Не указана</option><option value="L">L</option><option value="L1">L1</option><option value="L2">L2</option><option value="L3">L3</option><option value="N">N</option><option value="PE">PE</option><option value="PEN">PEN</option></select></label></div>
      <div class="pair"><label>Цвет<select name="color"></select></label>
      <label>Марка провода<input name="mark" maxlength="40" placeholder="ПуГВ, ВВГнг"></label></div>
      <div class="pair"><label>Длина, м<input name="length" type="number" step="any" min="0.01" max="500"></label>
      <label class="mount-check"><input name="locked" type="checkbox"> Зафиксировать</label></div>
      <label class="mount-check"><input name="labelLock" type="checkbox"> Подпись закреплена</label>
      <button type="button" data-act="label-reset">Вернуть подпись</button>
      <div class="group"><button>Применить</button><button type="button" data-act="wire-via">Точка трассы</button>
      <button type="button" data-act="wire-delete">Удалить провод</button><button type="button" data-act="wire-show">Соединения аппарата</button></div>
      <p class="fine" data-wire-status></p></div></form>
      <h3>Групповая правка</h3><form data-wire-group-form>
      <label>Проводники<select name="tags" multiple size="6"></select></label>
      <div class="pair"><label>Сечение, мм²<input name="section" type="number" step="any" min="0.14" max="300"></label>
      <label>Марка<input name="mark" maxlength="40"></label></div>
      <button>Применить к выбранным</button></form></details>
      <details data-calcs-panel><summary>КЗ, селективность и нагрев</summary>
      <form data-source-form><label>Источник<select name="mode"><option value="transformer">Трансформатор</option><option value="grid">Сеть</option></select></label>
      <div class="pair"><label>Мощность, кВ·А<input name="kVA" type="number" step="any" min="1" max="25000"></label>
      <label>uk, %<input name="uk" type="number" step="any" min="0.5" max="20"></label></div>
      <div class="pair"><label>Sk сети, МВ·А<input name="sk" type="number" step="any" min="1" max="500"></label>
      <label>Температура, °C<input name="ambient" type="number" step="any" min="-40" max="60"></label></div>
      <button>Применить параметры</button></form>
      <div data-calc-summary class="fine"></div><div data-sel-chart></div>
      <button type="button" data-act="sel-full">График селективности на весь экран</button></details>
      <details data-projects-panel><summary>Сохранённые проекты</summary>
      <div data-projects-list></div><p class="fine" data-autosave>Автосохранение включается в локальном режиме.</p>
      <button type="button" data-act="save-copy">Создать копию проекта</button>
      <button type="button" data-act="version-list">История версий</button></details>
      <details data-inlet-panel open><summary>Ввод питания</summary>
      <p class="fine" data-inlet-empty>Сеть не указана. Выберите сеть в свойствах проекта или добавьте однофазный ввод кнопкой ниже. <button type="button" data-act="inlet-supply">Добавить ввод 230 В</button></p>
      <div data-inlet-list class="inlet-list"></div>
      <button type="button" data-act="inlet-add">Добавить резервный ввод</button>
      <form data-inlet-form><label>Название ввода<input name="title" maxlength="40" required placeholder="Основной ввод"></label>
      <label>Кабель ввода<select name="side"><option value="top">Сверху блока</option><option value="bottom">Снизу блока</option><option value="left">Слева блока</option><option value="right">Справа блока</option></select></label>
      <label>Система заземления<select name="system"><option value="TN-C-S">TN-C-S</option><option value="TN-S">TN-S</option><option value="TN-C">TN-C (PEN)</option><option value="TT">TT</option></select></label>
      <label>Марка кабеля<select name="mark"><option value="ВВГнг(А)-LS">ВВГнг(А)-LS</option><option value="ВВГнг(А)-FRLS">ВВГнг(А)-FRLS</option><option value="ВВГнг(А)-LSLTx">ВВГнг(А)-LSLTx</option><option value="NYM">NYM</option><option value="ПВС">ПВС</option></select></label>
      <div class="pair"><label>Жил<select name="cores"><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option></select></label>
      <label>Сечение кабеля, мм²<input name="section" type="number" step="any" min="0.14" max="300" required></label></div>
      <div class="pair"><label>Блок по X<input name="x" type="number" min="0" max="4000" required></label><label>Блок по Y<input name="y" type="number" min="0" max="4000" required></label></div>
      <button>Применить ввод</button><button type="button" data-act="inlet-auto">Подключить автоматически</button></form>
      <p class="fine" data-inlet-info></p></details>
      <details data-lines-panel><summary>Отходящие линии</summary>
      <form data-line-form><label>Потребитель<select name="consumer"></select></label>
      <label>Название<input name="name" maxlength="60" required placeholder="Розетки кухни"></label>
      <div class="pair"><label>Мощность, Вт<input name="power" type="number" min="1" max="200000" required></label><label>Фаз<select name="phases"><option value="1">1</option><option value="3">3</option></select></label></div>
      <div class="pair"><label>Напряжение, В<input name="voltage" type="number" min="100" max="1000" required></label><label>Длина, м<input name="length" type="number" step="any" min="0.1" max="500" required></label></div>
      <div class="pair"><label>Марка<select name="mark"></select></label><label>Жил<select name="cores"><option value="3">3</option><option value="4">4</option><option value="5">5</option><option value="2">2</option></select></label></div>
      <div class="pair"><label>Сечение, мм²<input name="section" type="number" step="any" min="0.14" max="300" required></label><label>Вывод<select name="side"><option value="bottom">Снизу</option><option value="top">Сверху</option><option value="left">Слева</option><option value="right">Справа</option></select></label></div>
      <label>Аппарат линии<select name="device"><option value="">Не указан</option></select></label>
      <button>Добавить линию</button></form>
      <div data-lines-list></div><p class="fine" data-lines-summary></p></details>
      <details data-passport hidden><summary>Паспортная карта клемм</summary>
      <p class="fine">Поля заполняются по документу производителя. Пустые поля остаются условными.</p>
      <div class="table-wrap passport" data-passport-body></div></details>
      <details><summary>Соединить порты</summary><form data-link><label>Откуда<select name="a" required></select></label><label>Куда<select name="b" required></select></label><button>Добавить соединение</button></form></details>
      <details><summary>Предварительные проверки</summary><div data-check></div><form data-power>
      <label>Потери одного аппарата, Вт<input name="watts" type="number" step="any" min="0" required></label><label>Одинаковых аппаратов<input name="count" type="number" min="0" max="432" required></label>
      <label>Другие потери, Вт<input name="other" type="number" step="any" min="0" value="0" required></label>
      <button>Суммировать потери</button><output data-power-result></output></form>
      <p class="fine">Сумма паспортных потерь. Температура и соответствие IEC не рассчитываются.</p>
      <form data-drop><h3>Падение напряжения DC</h3><label>Ток, А<input name="current" type="number" step="any" min="0" required></label>
      <label>Сопротивление всей петли, Ом<input name="resistance" type="number" step="any" min="0" required></label>
      <label>Напряжение источника, В<input name="supply" type="number" step="any" min="0" required></label>
      <button>Рассчитать оценку DC</button><output data-drop-result></output></form>
      <p class="fine">Закон Ома для установившегося постоянного тока. Допустимость по нормам не оценивается.</p></details>
      <details><summary>Инженерные проверки</summary><form data-engineering>
      <div class="pair"><label>Мощность, Вт<input name="power" type="number" step="any" min="1" value="2300" required></label>
      <label>Фаз<select name="phases"><option value="1">1</option><option value="3">3</option></select></label></div>
      <div class="pair"><label>Напряжение, В<input name="voltage" type="number" step="any" min="50" max="1000" value="230" required></label>
      <label>cos φ<input name="cos" type="number" step="0.01" min="0.5" max="1" value="1" required></label></div>
      <div class="pair"><label>Длина линии, м<input name="length" type="number" step="any" min="0.1" value="20" required></label>
      <label>Сечение, мм²<input name="section" type="number" step="any" min="0.5" value="2.5" required></label></div>
      <div class="pair"><label>Материал жилы<select name="conductor"><option value="copper">Медь</option><option value="aluminium">Алюминий</option></select></label>
      <label>Номинал, А<input name="rating" type="number" step="any" min="0.5" value="16" required></label></div>
      <label>Допустимый ток кабеля, А (из таблицы)<input name="ampacity" type="number" step="any" min="0" value="21" required></label>
      <button>Рассчитать и проверить</button><output data-engineering-result></output></form>
      <p class="fine">I = P/(U·cosφ) и ΔU = 2·I·L·ρ/S (√3 для трёх фаз), проверка Ib ≤ In ≤ Iz. Коэффициенты прокладки, селективность и токи КЗ не рассчитываются.</p></details>
      <details><summary>Предварительный проект по заданию</summary><form data-design>
      <label>Задание<textarea name="brief" rows="3" placeholder="Квартира 8 кВт, одна фаза, 5 групп, УЗО" required></textarea></label>
      <button>Разобрать задание</button></form><p data-design-preview class="fine"></p><button data-act="apply-design" hidden>Разместить предварительный проект</button>
      <p class="fine">Детерминированный разбор без модели: мощность, фазы, число групп. Это оценка, а не проектное решение.</p></details>
      <details><summary>Добавить по перечню</summary><form data-proposal><label>Количество и тип или артикул<textarea name="brief" rows="3" placeholder="3 автомата&#10;1 УЗО" required></textarea></label>
      <button>Проверить перечень</button></form><p data-proposal-preview class="fine"></p><button data-act="apply-proposal" hidden>Разместить аппараты</button></details>
      <p class="fine">Эскиз. Положение портов и размеры условны. Требуется инженерная проверка перед монтажом.</p></aside></div>
      <dialog data-sel-dialog class="sel-dialog"><div class="sel-full-head"><h2>Время-токовые характеристики</h2>
      <div class="group"><button type="button" data-act="sel-svg">Скачать SVG</button><button type="button" data-act="sel-close">Закрыть</button></div></div>
      <div data-sel-toggles class="sel-toggles"></div><div data-sel-full class="sel-full-body"></div>
      <p class="fine">Оси логарифмические. Кривые — приближение по ГОСТ IEC 60898-1; таблицы селективности производителя не встроены.</p></dialog>
      <section class="records" data-records><div class="group between"><h2>Спецификация</h2><button data-act="csv">Скачать CSV</button></div>
      <div class="table-wrap"><table><thead><tr><th>Маркировка</th><th>Аппарат</th><th>Производитель</th><th>Артикул</th><th>Модулей</th><th>Кол-во</th></tr></thead><tbody data-bom></tbody></table></div>
      <div class="group between"><h2>Журнал соединений</h2><button data-act="wire-csv">Скачать журнал CSV</button></div><p data-wire-check role="status"></p><div data-links></div></section>`;
    if(options.notice) root.prepend(html('p',options.notice,'eyebrow'));
    // Окно экспорта живёт в body: верхнюю панель редактор собирает заново.
    // При повторном входе в редактор старое окно удаляется, дубликатов не остаётся.
    let exportDialog;
    (function(){
      for(const node of document.querySelectorAll('[data-export-dialog]')) node.remove();
      const dialog=document.createElement('dialog');
      dialog.className='catalog-dialog ep-export-dialog';
      dialog.setAttribute('data-export-dialog','');
      dialog.setAttribute('aria-label','Экспорт документации');
      dialog.innerHTML='<form method="dialog"><div class="group between"><h2>Экспорт</h2><button value="close">Закрыть</button></div>'+
        '<p class="fine">Выберите результат. Файлы сохраняются в папку загрузок браузера. Пометка «Не для монтажа» сохраняется.</p>'+
        '<div class="ep-export-grid">'+
        '<fieldset><legend>Комплект и PDF</legend>'+
        '<button type="button" data-export="full">Полный комплект документации</button>'+
        '<button type="button" data-export="pdf-full">PDF проекта</button>'+
        '<button type="button" data-export="pdf">PDF щита</button>'+
        '<button type="button" data-export="pdf-preview">Просмотр PDF</button></fieldset>'+
        '<fieldset><legend>Форматы</legend>'+
        '<button type="button" data-export="xlsx">XLSX</button>'+
        '<button type="button" data-export="svg">SVG</button>'+
        '<button type="button" data-export="dxf">DXF</button>'+
        '<button type="button" data-export="json">JSON</button></fieldset>'+
        '<fieldset><legend>Отдельные документы</legend>'+
        '<button type="button" data-export="diagram">Однолинейная схема SVG</button>'+
        '<button type="button" data-export="schedule-csv">Ведомость проводов CSV</button>'+
        '<button type="button" data-export="spec-xlsx">Спецификация XLSX</button>'+
        '<button type="button" data-export="labels">Маркировка</button></fieldset>'+
        '</div></form>';
      document.body.append(dialog);
      exportDialog=dialog;
    })();
    if (typeof StudioDesigner !== 'undefined') StudioDesigner.chrome(root);
    const q = key => root.querySelector('[data-'+key+']');
    const action = key => root.querySelector('[data-act="'+key+'"]');
    const canvas = q('svg'), g = M.geometry;
    let history = M.history(M.validate(initial)), selected, drag, mode='layout', view={x:0,y:0,k:1};
    // Групповое выделение: Shift+щелчок добавляет аппарат, обычный щелчок сбрасывает.
    let selectedIds = new Set(), clipDevices = [], previewItem;
    let saving = false, saved=history.now, animationTimer, portStart, wireId, addingVia=false, proposed;
    let inletId, pendingCore, startInletCore, collapsedBoards=new Set(), projectId=options.projectId, autosaveTimer;
    let lastRoutesProject, cachedRoutes, partPage=0, planned, fontsLoaded, autoSheet;
    const routes=()=>{if(lastRoutesProject!==project()){lastRoutesProject=project();cachedRoutes=R.routes(project());}return cachedRoutes;};
    const dirty=()=>!demo&&JSON.stringify(saved)!==JSON.stringify(history.now);
    const project = () => history.now;
    const status = text => { q('status').textContent=text; };
    const newId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
    function commit(change,message='Есть изменения') {
      try {
        history = M.record(history,change(project()));
        status(message);
        render();
        scheduleAutosave();
      } catch(error) { status(error.message); }
    }

    async function store() {
      if(options.projects){
        try{
          const entry=StudioStore.save(project(),{id:projectId});
          projectId=entry.id; saved=project();
          status('Проект сохранён в браузере: '+entry.title+'.');
          renderProjectsPanel();
        }catch(error){ status(error.message); }
        return;
      }
      if (saving) return;
      const snapshot = project();
      saving = true;
      action('save').disabled=true;
      try {
        await save(snapshot);
        saved=snapshot;
        status(project()===snapshot?'Проект сохранён.':'Сохранена предыдущая версия. Есть изменения.');
      } catch(error) { status(error.message); }
      finally { saving=false; action('save').disabled=false; }
    }

    const dateFormat=new Intl.DateTimeFormat('ru',{dateStyle:'short',timeStyle:'short'});
    function describeEndpoint(endpoint) {
      const unit=project().devices.find(d=>d.id===endpoint.device);
      if(!unit) return endpoint.pin;
      const passport=M.terminals(unit,endpoint.pin);
      return unit.tag+' · '+endpoint.pin+(passport.label?' («'+passport.label+'»)':'');
    }
    async function loadFonts() {
      if(fontsLoaded!==undefined) return fontsLoaded;
      fontsLoaded=null;
      try {
        const buffers=await Promise.all(['fonts/PT_Sans-Web-Regular.ttf','fonts/PT_Sans-Web-Bold.ttf'].map(url=>
          fetch(url).then(response=>{
            if(!response.ok) throw Error('Шрифт недоступен');
            return response.arrayBuffer();
          })));
        fontsLoaded={regular:new Uint8Array(buffers[0]),bold:new Uint8Array(buffers[1])};
      } catch { fontsLoaded=null; }
      return fontsLoaded;
    }
    function connectInletCore(inletId,core,deviceId,pin,extra={}){
      const index=(project().inlets||[]).findIndex(item=>item.id===inletId);
      if(index<0) return;
      const inlet=project().inlets[index];
      const previous=(inlet.connections||[]).find(item=>item.core===core)||{};
      const chosen=project().devices.find(d=>d.id===deviceId);
      const chosenPart=chosen?M.catalog.devices[chosen.part]:null;
      if((core==='PE'||core==='PEN')&&chosenPart&&M.switchingKinds.includes(chosenPart.kind)){
        status('Жилу '+core+' нельзя подключить к контактам аппарата «'+[chosenPart.brand,chosenPart.name].filter(Boolean).join(' ')+
          '». Выберите клеммник или шину PE.');
        return;
      }
      const target=pin||StudioInlet.freePin(project(),deviceId,inlet);
      commit(pr=>M.setInlet(pr,{connections:[...(inlet.connections||[]).filter(item=>item.core!==core),
        {core,device:deviceId,pin:target,section:previous.section,calcMode:previous.calcMode,
          mark:previous.mark,material:previous.material,color:previous.color,...extra}].filter(item=>item.device)},index),
        'Жила '+core+' подключена к '+describeEndpoint({device:deviceId,pin:target})+'.');
    }

    function renderInlet(){
      const p=project(), form=q('inlet-form');
      const list=p.inlets||[];
      q('inlet-empty').hidden=list.length>0;
      form.hidden=!list.length;
      action('inlet-add').hidden=!list.length;
      const ports=p.devices.flatMap(device=>M.catalog.devices[device.part].pins.map(pin=>[JSON.stringify({device:device.id,pin}),device.tag+' · '+pin]));
      q('inlet-list').replaceChildren(...list.map((inlet,index)=>{
        const card=html('div',undefined,'inlet-card'), head=html('div',undefined,'inlet-head');
        const connected=(inlet.connections||[]).length, total=M.inletCores(p,inlet).length;
        const pick=html('button',inlet.id===inletId?'Выбран':'Изменить');
        pick.type='button';
        pick.onclick=()=>{inletId=inlet.id;renderInlet();draw();};
        head.append(html('strong',inlet.title),html('span',connected===total&&total?'Соединён':'Жил '+connected+' из '+total,
          connected===total&&total?'inlet-chip ok':'inlet-chip'),pick);
        const cable=html('p',inlet.cable.mark+' '+inlet.cable.cores+'×'+String(inlet.cable.section).replace('.',',')+' мм² · '+inlet.system,'fine');
        const table=html('div',undefined,'inlet-cores');
        for(const core of M.inletCores(p,inlet)){
          const connection=(inlet.connections||[]).find(item=>item.core===core.name);
          const row=html('div',undefined,'inlet-core-row');
          const badge=html('span',core.label,'core-badge');
          badge.style.background=core.color;
          const select=html('select');
          select.setAttribute('aria-label','Клемма для жилы '+core.name);
          select.add(new Option('Не подключена',''));
          for(const [value,label] of ports)select.add(new Option(label,value));
          if(connection)select.value=JSON.stringify({device:connection.device,pin:connection.pin});
          select.onchange=()=>{
            if(!select.value){
              commit(pr=>M.setInlet(pr,{connections:(inlet.connections||[]).filter(item=>item.core!==core.name)},index),'Жила '+core.label+' отключена.');
              return;
            }
            const target=JSON.parse(select.value);
            connectInletCore(inlet.id,core.name,target.device,target.pin);
          };
          const mode=html('select');
          mode.setAttribute('aria-label','Режим сечения жилы '+core.name);
          mode.add(new Option('Авто','auto'));mode.add(new Option('Ручное','manual'));
          mode.value=connection?.calcMode||inlet.calcMode||'auto';
          mode.onchange=()=>commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{calcMode:mode.value}),'Режим сечения изменён.');
          const section=html('input');
          section.type='number';section.step='any';section.min='0.14';section.max='300';
          section.value=core.section;section.disabled=mode.value!=='manual';
          section.setAttribute('aria-label','Сечение жилы '+core.name);
          section.onchange=()=>{if(!section.reportValidity())return;
            commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{section:section.valueAsNumber,calcMode:'manual'}),'Сечение жилы изменено.');};
          const to=html('span',connection?describeEndpoint(connection):'не подключена','fine');
          // Марка, материал и цвет жилы: ручной выбор проводника ввода.
          const mark=html('input');
          mark.placeholder='Марка';mark.maxLength=40;mark.value=connection?.mark||'';
          mark.setAttribute('aria-label','Марка жилы '+core.name);
          mark.onchange=()=>{if(!connection)return;commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{mark:mark.value||undefined}),'Марка жилы изменена.');};
          const metal=html('select');
          metal.add(new Option('Медь','copper'));metal.add(new Option('Алюминий','aluminium'));
          metal.value=connection?.material||'copper';metal.disabled=!connection;
          metal.setAttribute('aria-label','Материал жилы '+core.name);
          metal.onchange=()=>{if(!connection)return;commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{material:metal.value}),'Материал жилы изменён.');};
          const color=html('select');
          for(const key of Object.keys(M.wireColors))color.add(new Option(key,key));
          color.value=connection?.color||'blue';color.disabled=!connection;
          color.setAttribute('aria-label','Цвет жилы '+core.name);
          color.onchange=()=>{if(!connection)return;commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{color:color.value}),'Цвет жилы изменён.');};
          row.append(badge,select,section,html('span','мм²','fine'),mode,mark,metal,color,to);
          table.append(row);
        }
        const move=html('div',undefined,'group inlet-move');
        for(const [label,dx,dy,name] of [['←',-20,0,'влево'],['↑',0,-10,'вверх'],['↓',0,10,'вниз'],['→',20,0,'вправо']]){
          const button=html('button',label);button.type='button';button.title='Переместить ввод '+name;
          button.setAttribute('aria-label','Переместить ввод '+name);
          button.onclick=()=>commit(pr=>M.setInlet(pr,{x:Math.max(0,Math.min(3000,inlet.x+dx)),
            y:Math.max(0,Math.min(3000,inlet.y+dy))},index),'Ввод перемещён '+name+'.');
          move.append(button);
        }
        const auto=html('button','Подключить автоматически');auto.type='button';
        auto.onclick=()=>commit(pr=>M.setInlet(pr,{connections:StudioInlet.autoConnections(pr,inlet)},index),'Жилы ввода подключены к вводному аппарату.');
        const del=html('button','Удалить ввод');del.type='button';
        del.onclick=()=>commit(pr=>M.removeInlet(pr,inlet.id),'Ввод удалён.');
        card.append(head,cable,table,move,auto,del);
        return card;
      }));
      if(!list.length){q('inlet-info').textContent='';return;}
      const active=list.find(item=>item.id===inletId)||list[0];
      inletId=active.id;
      const f=form.elements;
      if(![...f.mark.options].some(option=>option.value===active.cable.mark))f.mark.add(new Option(active.cable.mark,active.cable.mark));
      f.title.value=active.title;f.side.value=active.side;f.system.value=active.system;f.mark.value=active.cable.mark;
      f.cores.value=String(active.cable.cores);f.section.value=active.cable.section;f.x.value=active.x;f.y.value=active.y;
      const plan=StudioInlet.build(p,active);
      const auto=StudioInlet.autoSection(p);
      q('inlet-info').textContent=plan? plan.label+' · жил подключено '+plan.connected+' из '+plan.cores.length+
        ' · длина трасс по эскизу '+plan.total+' ед. · автосечение: '+(auto.section?auto.section+' мм²':'нет данных')+' ('+auto.basis+')':'Ввод не построен.';
    }

    function renderLines(){
      const p=project(), form=q('line-form'), f=form.elements;
      if(!form.dataset.ready){
        form.dataset.ready='1';
        f.consumer.replaceChildren(...M.catalog.consumers.map(item=>new Option(item.name,item.id)));
        f.mark.replaceChildren(...M.cableMarksList.map(mark=>new Option(mark,mark)));
        f.consumer.onchange=()=>{
          const item=M.catalog.consumers.find(entry=>entry.id===f.consumer.value);
          if(!item)return;
          f.name.value=f.name.value||item.name;
          f.power.value=item.power;f.phases.value=String(item.phases);
          f.voltage.value=String(item.phases===3?400:230);
          f.cores.value=String(item.phases===3?5:3);
          // namedItem обязателен: у формы есть одноимённое свойство «length».
          const lengthField=f.namedItem('length');
          if(!lengthField.value)lengthField.value='10';
          f.section.value=f.section.value||'2.5';
        };
      }
      f.device.replaceChildren(new Option('Не указан',''),...p.devices.map(device=>new Option(device.tag+' · '+device.label,device.id)));
      const lines=p.lines||[], summary=M.lineSummary(p);
      q('lines-summary').textContent=lines.length
        ? 'Линий: '+summary.count+' · установленная мощность '+Math.round(summary.installed)+' Вт · сумма токов '+Math.round(summary.current)+' А · по фазам '+summary.byPhase.map(item=>item.phase+': '+Math.round(item.power)+' Вт').join(', ')
        : 'Линии не заданы.';
      q('lines-list').replaceChildren(...lines.map(line=>{
        const row=html('div','','link-row');
        const text=html('span',line.name+' · '+Math.round(line.power)+' Вт · '+M.lineCurrent(line)+' А · '+line.cable.mark+' '+
          line.cable.cores+'×'+String(line.cable.section).replace('.',',')+' · '+line.length+' м');
        const section=html('input');
        section.type='number';section.step='any';section.min='0.14';section.max='300';section.value=line.cable.section;
        section.setAttribute('aria-label','Сечение линии '+line.name);
        section.onchange=()=>{if(!section.reportValidity())return;
          commit(pr=>M.editLine(pr,line.id,{cable:{...line.cable,section:section.valueAsNumber}}),'Сечение линии изменено.');};
        const del=html('button','Удалить');
        del.onclick=()=>commit(pr=>M.removeLine(pr,line.id),'Линия удалена.');
        row.append(text,section,del);
        return row;
      }));
    }

    function drawLines(stage){
      const p=project(), lines=p.lines||[];
      if(!lines.length) return;
      const board=StudioInlet.boardOf(p);
      lines.forEach((line,index)=>{
        const side=line.side||'bottom', t=(index+1)/(lines.length+1);
        const point=side==='bottom'?{x:board.x+board.width*t,y:board.y+board.height,dx:0,dy:1}
          :side==='top'?{x:board.x+board.width*t,y:board.y,dx:0,dy:-1}
          :side==='left'?{x:board.x,y:board.y+board.height*t,dx:-1,dy:0}
          :{x:board.x+board.width,y:board.y+board.height*t,dx:1,dy:0};
        stage.append(svg('line',{x1:point.x,y1:point.y,x2:point.x+point.dx*46,y2:point.y+point.dy*46,class:'cable-jacket'}));
        stage.append(svg('circle',{cx:point.x,cy:point.y,r:4,class:'line-hole'}));
        // Подпись вдоль кабеля: для верхних и нижних выводов — вертикально, иначе надписи слипаются.
        const label=line.name+' · '+line.cable.mark+' '+line.cable.cores+'×'+String(line.cable.section).replace('.',',')+' мм²';
        const lx=point.x+point.dx*52+(point.dx?0:4), ly=point.y+point.dy*52+(point.dy?0:4+index*11);
        if(point.dy){
          stage.append(svg('text',{x:lx,y:ly,class:'cable-label','text-anchor':point.dy>0?'end':'start',
            transform:'rotate(-90 '+lx+' '+ly+')'},label));
        } else {
          stage.append(svg('text',{x:lx,y:ly,class:'cable-label','text-anchor':point.dx<0?'end':'start'},label));
        }
      });
    }

    // Физический ввод питания: блок с контактами над рейками, кабель и жилы до клемм.
    function drawInlet(stage){
      const p=project(), plans=StudioInlet.all(p);
      for(const plan of plans){
        const inlet=plan.inlet, b=plan.block;
        const out={top:{x:0,y:-1},bottom:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}}[inlet.side]||{x:0,y:-1};
        const tail={x:plan.start.x+out.x*34,y:plan.start.y+out.y*34};
        stage.append(svg('line',{x1:tail.x,y1:tail.y,x2:plan.start.x,y2:plan.start.y,class:'cable-jacket'}));
        stage.append(svg('text',{x:tail.x+out.x*4+(out.x?0:4),y:tail.y+(out.y>0?13:-7),class:'cable-label',
          'text-anchor':out.x<0?'end':out.x>0?'start':'middle'},plan.label));
        // Корпус блока ввода и подписи.
        const group=svg('g',{class:'inlet-block','data-inlet-block':inlet.id});
        group.append(svg('rect',{x:b.x,y:b.y,width:b.width,height:b.height,rx:6,class:'inlet-shell'}));
        group.append(svg('text',{x:b.x+10,y:b.y+12,class:'inlet-caption'},'ВВОД ПИТАНИЯ'));
        group.append(svg('text',{x:b.x+10,y:b.y+22,class:'inlet-sub'},inlet.title+' · '+inlet.system));
        for(const core of plan.cores){
          const contact=svg('g',{class:'inlet-contact'+(pendingCore&&pendingCore.inlet===inlet.id&&pendingCore.core===core.name?' active':''),
            'data-inlet-core':JSON.stringify({inlet:inlet.id,core:core.name}),tabindex:'0',role:'button',
            'aria-label':'Контакт '+core.label+' ввода '+inlet.title});
          contact.append(svg('title',{},core.label+' · '+(core.connection?'подключён':'свободен')+' · '+core.section+' мм²'));
          contact.append(svg('circle',{cx:core.x,cy:core.y,r:7,fill:core.color,class:'inlet-terminal'}));
          contact.append(svg('circle',{cx:core.x,cy:core.y,r:3.2,class:'inlet-terminal-hole'}));
          contact.append(svg('text',{x:core.x,y:core.y-10,class:'inlet-core-name','text-anchor':'middle'},core.label));
          contact.append(svg('text',{x:core.x+9,y:core.y+3,class:'inlet-section'},
            String(core.section).replace('.',',')+' мм²'));
          group.append(contact);
          if(core.points){
            group.append(svg('polyline',{points:core.points.map(pt=>pt.x+','+pt.y).join(' '),class:'inlet-wire',
              stroke:core.color,'data-inlet-wire':inlet.id+'-'+core.name}));
            group.append(svg('circle',{cx:core.points.at(-1).x,cy:core.points.at(-1).y,r:3.4,fill:core.color,class:'inlet-junction'}));
          } else {
            group.append(svg('line',{x1:core.x,y1:core.y+9,x2:core.x,y2:core.y+17,class:'inlet-stub'}));
          }
        }
        stage.append(group);
      }
      if(pendingCore){
        stage.append(svg('text',{x:24,y:38,class:'inlet-hint'},'Выберите аппарат на рейке для жилы '+pendingCore.core));
      }
    }

    // --- Несколько щитов -------------------------------------------------
    function boardBoxOf(board){
      const rows=board.rows.length;
      return {x:board.position.x,y:board.position.y,
        width:Math.max(240,Math.max(...board.rows)*9+44),height:118+rows*16};
    }
    function boardBounds(){
      const boxes=M.allBoards(project()).map(board=>({...boardBoxOf(board),board}));
      const minX=Math.min(...boxes.map(b=>b.x))-40, minY=Math.min(...boxes.map(b=>b.y))-40;
      const maxX=Math.max(...boxes.map(b=>b.x+b.width))+40, maxY=Math.max(...boxes.map(b=>b.y+b.height))+40;
      return {boxes,minX,minY,width:maxX-minX,height:maxY-minY};
    }
    function drawBoards(){
      const p=project(), bounds=canvas.getBoundingClientRect(), area=boardBounds();
      canvas.setAttribute('viewBox','0 0 '+Math.max(1,bounds.width)+' '+Math.max(1,bounds.height));
      const stage=svg('g',{transform:`translate(${view.x} ${view.y}) scale(${view.k})`});
      const boxes=new Map(area.boxes.map(item=>[item.board.id,item]));
      // Межщитовые кабели.
      for(const link of p.boardLinks||[]){
        const a=boxes.get(link.from.board), b=boxes.get(link.to.board);
        if(!a||!b) continue;
        const ax=a.x+a.width, ay=a.y+a.height/2, bx=b.x, by=b.y+b.height/2;
        const mx=(ax+bx)/2;
        const points=[[ax,ay],[mx,ay],[mx,by],[bx,by]].map(([x,y])=>x+','+y).join(' ');
        const report=U.linkReport(p,link);
        stage.append(svg('polyline',{points,class:'board-cable'}));
        stage.append(svg('circle',{cx:ax,cy:ay,r:4,class:'board-cable-end'}));
        stage.append(svg('circle',{cx:bx,cy:by,r:4,class:'board-cable-end'}));
        const label=svg('text',{x:mx+4,y:(ay+by)/2-6,class:'board-cable-label'},
          link.tag+' · '+link.cable.mark+' '+link.cable.cores+'×'+String(report.section).replace('.',',')+' · '+link.cable.length+' м');
        label.append(svg('title',{},report.checks.map(item=>item.name+': '+item.detail).join('\n')));
        stage.append(label);
      }
      for(const item of area.boxes){
        const board=item.board, active=board.id===p.id;
        const g=svg('g',{class:'board-box'+(active?' active':''),'data-board-box':board.id,
          transform:`translate(${item.x} ${item.y})`});
        g.append(svg('rect',{width:item.width,height:item.height,rx:10,class:'board-shell'}));
        g.append(svg('text',{x:12,y:20,class:'board-title'},board.title));
        g.append(svg('text',{x:12,y:36,class:'board-meta'},board.designation+(board.location?' · '+board.location:'')));
        g.append(svg('text',{x:12,y:52,class:'board-meta'},'Аппаратов '+board.devices.length+' · '+
          (M.supplyNames[board.supply]||'Сеть не указана')));
        g.append(svg('text',{x:12,y:68,class:'board-meta'},'Нагрузка с нижестоящими: '+Math.round(U.downstreamPower(p,board.id))+' Вт'));
        board.rows.forEach((slots,row)=>{
          const y=84+row*16;
          g.append(svg('rect',{x:12,y,width:item.width-24,height:7,rx:2,class:'board-rail'}));
          g.append(svg('text',{x:12,y:y+15,class:'board-row'},String(row+1).padStart(2,'0')+' · '+slots+' мест'));
          g.append(svg('rect',{x:52,y:y,width:Math.max(4,(item.width-64)*Math.min(1,board.devices.filter(d=>d.row===row).length/Math.max(1,slots))),height:7,rx:2,class:'board-fill'}));
        });
        if(active) g.append(svg('text',{x:item.width-12,y:20,class:'board-active','text-anchor':'end'},'открыт'));
        stage.append(g);
      }
      canvas.replaceChildren(stage);
      canvas.dataset.diagramWidth=area.width;
      q('scale').textContent=Math.round(view.k*100)+'%';
    }
    // Общая однолинейная схема проекта: щиты блоками, межщитовые кабели — линиями.
    function schemeLayout(){
      const p=project(), list=M.allBoards(p), depth=new Map(list.map(board=>[board.id,0]));
      for(let pass=0;pass<list.length;pass++)
        for(const link of p.boardLinks||[])
          depth.set(link.to.board,Math.max(depth.get(link.to.board)||0,(depth.get(link.from.board)||0)+1));
      const columns=new Map();
      for(const board of list){ const d=depth.get(board.id)||0; if(!columns.has(d))columns.set(d,[]); columns.get(d).push(board); }
      const boxes=new Map();
      for(const [d,items] of columns) items.forEach((board,i)=>{
        boxes.set(board.id,{board,x:70+d*470,y:70+i*170,width:220,height:125,depth:d});
      });
      return {boxes,width:130+(Math.max(0,...columns.keys())+1)*470,height:140+Math.max(1,...[...columns.values()].map(items=>items.length))*170};
    }
    function drawSchemeLegacy(){
      const p=project(), bounds=canvas.getBoundingClientRect(), area=schemeLayout(), boxes=area.boxes;
      canvas.setAttribute('viewBox','0 0 '+Math.max(1,bounds.width)+' '+Math.max(1,bounds.height));
      const stage=svg('g',{transform:`translate(${view.x} ${view.y}) scale(${view.k})`});
      stage.append(svg('text',{x:70,y:36,class:'sheet-title'},'Однолинейная схема проекта · щитов '+M.allBoards(p).length+' · связей '+(p.boardLinks||[]).length));
      for(const link of p.boardLinks||[]){
        const a=boxes.get(link.from.board), b=boxes.get(link.to.board);
        if(!a||!b) continue;
        const report=U.linkReport(p,link);
        const ax=a.x+a.width, ay=a.y+a.height/2, bx=b.x, by=b.y+b.height/2, mx=(ax+bx)/2;
        stage.append(svg('polyline',{points:[ax,ay,mx,ay,mx,by,bx,by].join(' '),class:'board-cable'}));
        const cx=mx, cy=(ay+by)/2;
        stage.append(svg('text',{x:cx,y:cy-10,'text-anchor':'middle',class:'board-cable-label'},
          link.tag+' · '+link.phases+'Ф · '+link.cable.mark+' '+(link.phases===3?'5':'3')+'×'+String(report.section).replace('.',',')));
        stage.append(svg('text',{x:cx,y:cy+12,'text-anchor':'middle',class:'board-cable-label'},
          link.cable.length+' м · ΔU '+String(report.drop.percent).replace('.',',')+' % · Ib '+String(report.load.amps).replace('.',',')+' А'));
      }
      for(const item of boxes.values()){
        const board=item.board, k=U.downstreamPower(p,board.id), amps=k/(board.supply===400?Math.sqrt(3)*400:230);
        const g=svg('g',{class:'board-box'+(board.id===p.id?' active':''),'data-board-box':board.id,transform:`translate(${item.x} ${item.y})`});
        g.append(svg('rect',{width:item.width,height:item.height,rx:6,class:'board-shell'}));
        g.append(svg('text',{x:10,y:20,class:'board-title'},board.designation));
        g.append(svg('text',{x:10,y:36,class:'board-meta'},board.title));
        g.append(svg('text',{x:10,y:56,class:'board-meta'},'P = '+Math.round(k)+' Вт · Ib = '+amps.toFixed(1).replace('.',',')+' А'));
        g.append(svg('text',{x:10,y:72,class:'board-meta'},'Аппаратов '+board.devices.length+' · '+(M.supplyNames[board.supply]||'сеть не указана')));
        const breaker=U.breakerOf(board), feed=M.inletTarget(board)||breaker?.device;
        g.append(svg('text',{x:10,y:94,class:'board-row'},'Ввод: '+(feed?.tag||'—')+(breaker?.rating?' · '+breaker.rating+' А':'')));
        g.append(svg('text',{x:10,y:110,class:'board-row'},'Схема щита: режим «Схема»'));
        stage.append(g);
      }
      canvas.replaceChildren(stage);
      canvas.dataset.diagramWidth=area.width;
      q('scale').textContent=Math.round(view.k*100)+'%';
    }
    // Полная схема проекта: все аппараты, вводы и межщитовые кабели.
    function schemeModel(){ return StudioProjectScheme.layout(project(),{collapsed:[...collapsedBoards]}); }
    function drawScheme(){
      const bounds=canvas.getBoundingClientRect();
      const model=schemeModel();
      canvas.setAttribute('viewBox','0 0 '+Math.max(1,bounds.width)+' '+Math.max(1,bounds.height));
      const stage=svg('g',{transform:`translate(${view.x} ${view.y}) scale(${view.k})`});
      stage.append(svg('text',{x:60,y:56,class:'sheet-title'},'Однолинейная схема проекта · щитов '+M.allBoards(project()).length+
        ' · аппаратов '+model.nodes.length+' · связей '+(project().boardLinks||[]).length));
      const drawing=svg('g',{});
      StudioProjectScheme.draw(drawing,project(),{collapsed:[...collapsedBoards]});
      stage.append(drawing);
      canvas.replaceChildren(stage);
      canvas.dataset.diagramWidth=model.width;
      q('scale').textContent=Math.round(view.k*100)+'%';
    }
    function renderProjectTools(){
      const p=project(), tree=q('tree'), check=q('project-check'), jump=q('jump');
      const report=U.report(p);
      const line=node=>{
        const row=html('div',undefined,'tree-row');
        row.style.paddingLeft=(node.depth*12)+'px';
        row.append(html('strong',node.designation),html('span',node.title+' · '+Math.round(node.power)+' Вт','fine'));
        return row;
      };
      const flatten=(list,depth=0)=>list.flatMap(item=>[{...item,depth},...flatten(item.children,depth+1)]);
      tree.replaceChildren(...flatten(U.tree(p)).map(line));
      const conflicts=M.tagConflicts(p);
      const data=[ 'Щитов: '+report.boards+' · связей: '+report.links.length+' · аппаратов: '+report.devices,
        'Нагрузка проекта: '+Math.round(report.power)+' Вт',
        'Критичных проверок: '+report.critical+' · предупреждений: '+report.warnings+' · без данных: '+report.noData,
        conflicts.length?'Повторные обозначения: '+conflicts.map(item=>item.tag).join(', '):'Обозначения аппаратов уникальны',
        U.cycles(p).length?'Найдены циклы питания':'Циклов питания нет',
        report.complete?'Данных достаточно для проверки всех линий':'Проект не проверен полностью: не хватает данных' ];
      check.textContent=data.join(' · ');
      const devices=M.allBoards(p).flatMap(board=>board.devices.map(device=>[board,device]));
      jump.replaceChildren(...devices.map(([board,device])=>new Option(board.designation+' · '+device.tag+' · '+device.label,board.id+'|'+device.id)));
    }
    function renderProjectsPanel(){
      const box=q('projects-list');
      if(!box) return;
      if(!options.projects){ box.replaceChildren(html('p','Сохранение списка проектов доступно в локальном режиме.','fine')); return; }
      const items=StudioStore.list();
      if(!items.length){ box.replaceChildren(html('p','В этом браузере пока нет сохранённых проектов.','fine')); return; }
      box.replaceChildren(...items.map(entry=>{
        const row=html('div',undefined,'menu-row'), info=html('div');
        info.append(html('strong',entry.title),html('span','Щитов '+entry.boards+' · '+dateFormat.format(new Date(entry.savedAt)),'fine'));
        const open=html('button','Открыть');open.type='button';
        open.onclick=()=>{ try{ const opened=StudioStore.open(entry.id); projectId=entry.id; commit(()=>opened.project,'Открыт проект «'+entry.title+'».'); fit(); }catch(error){ status(error.message); } };
        const del=html('button','Удалить');del.type='button';
        del.onclick=()=>{ if(!confirm('Удалить сохранённый проект «'+entry.title+'»?'))return; StudioStore.remove(entry.id); renderProjectsPanel(); };
        row.append(info,open,del);
        return row;
      }));
      q('autosave').textContent=projectId?'Автосохранение включено · проект '+projectId:'Автосохранение включено: первое сохранение создаст проект.';
    }
    function scheduleAutosave(){
      if(!options.autosave||!options.projects){ return; }
      clearTimeout(autosaveTimer);
      autosaveTimer=setTimeout(()=>{
        try{ const entry=StudioStore.save(history.now,{id:projectId}); projectId=entry.id; saved=history.now;
          status('Автосохранено в браузере: '+dateFormat.format(new Date(entry.savedAt))); renderProjectsPanel(); }catch(error){ status(error.message); }
      },700);
    }
    function renderBoards(){
      const p=project(), list=M.allBoards(p), select=q('board');
      select.replaceChildren(...list.map(board=>new Option(board.designation+' · '+board.title,board.id)));
      select.value=p.id;
      q('board-count').textContent='Щитов: '+list.length+' · связей: '+(p.boardLinks||[]).length+
        ' · общая нагрузка '+Math.round(U.totalPower(p))+' Вт';
      const f=q('board-form').elements;
      f.title.value=p.title;f.designation.value=p.designation;f.location.value=p.location||'';
      for(const key of ['layout','wiring','diagram','spec']) action(key).setAttribute('aria-pressed',String(key===mode));
      action('boards').setAttribute('aria-pressed',String(mode==='boards'));
      action('scheme').setAttribute('aria-pressed',String(mode==='scheme'));
      renderBoardLinks();
    }
    function fillBoardLinkForm(){
      const p=project(), form=q('boardlink-form'), f=form.elements;
      const list=M.allBoards(p);
      const fill=(select,label,items)=>select.replaceChildren(new Option(label,''),...items.map(item=>new Option(item[1],item[0])));
      fill(f.fromBoard,'Выберите щит',list.map(board=>[board.id,board.designation+' · '+board.title]));
      fill(f.toBoard,'Выберите щит',list.map(board=>[board.id,board.designation+' · '+board.title]));
      f.fromBoard.value=p.id;
      f.toBoard.value=(p.boards[0]||p).id;
      const fillEnds=()=>{
        for(const [boardKey,deviceKey,pinKey] of [['fromBoard','fromDevice','fromPin'],['toBoard','toDevice','toPin']]){
          const board=M.boardOf(project(),f[boardKey].value);
          fill(f[deviceKey],'Аппарат',(board?board.devices:[]).map(device=>[device.id,device.tag+' · '+device.label]));
          fill(f[pinKey],'Клемма',[]);
          const device=board?.devices.find(item=>item.id===f[deviceKey].value)||board?.devices[0];
          if(device){f[deviceKey].value=device.id;
            f[pinKey].replaceChildren(...M.catalog.devices[device.part].pins.map(pin=>new Option(pin,pin)));}
        }
      };
      f.fromBoard.onchange=()=>{fillEnds();renderCoreRows();};
      f.toBoard.onchange=()=>{fillEnds();renderCoreRows();};
      f.fromDevice.onchange=()=>{
        const board=M.boardOf(project(),f.fromBoard.value);
        const device=board?.devices.find(item=>item.id===f.fromDevice.value);
        const pins=device?M.catalog.devices[device.part].pins:[];
        fill(f.fromPin,'Клемма',pins.map(pin=>[pin,pin]));
        if(pins.length)f.fromPin.value=pins[0];
      };
      f.toDevice.onchange=()=>{
        const board=M.boardOf(project(),f.toBoard.value);
        const device=board?.devices.find(item=>item.id===f.toDevice.value);
        const pins=device?M.catalog.devices[device.part].pins:[];
        fill(f.toPin,'Клемма',pins.map(pin=>[pin,pin]));
        if(pins.length)f.toPin.value=pins[0];
      };
      fillEnds();
      renderCoreRows();

      // Явные жилы кабеля: состав по системе заземления, концы на аппаратах и клеммах.
      function renderCoreRows(seed){
        const rowsBox=q('core-rows');
        if(!rowsBox) return;
        const source=project(), system=source.earthingSystem||'TN-C-S';
        const names=(typeof StudioNetwork!=='undefined'?StudioNetwork.requiredCores(system,Number(f.phases.value)):null)||['L','N','PE'];
        const previous=new Map([...rowsBox.querySelectorAll('tr')].map(tr=>[tr.dataset.core,{
          section:tr.querySelector('input').value,
          fromDevice:tr.querySelector('[data-cf-device]').value,
          fromPin:tr.querySelector('[data-cf-pin]').value,
          toDevice:tr.querySelector('[data-ct-device]').value,
          toPin:tr.querySelector('[data-ct-pin]').value,
          lugFrom:tr.querySelector('[data-cf-lug]').value,
          lugTo:tr.querySelector('[data-ct-lug]').value,
          name:tr.querySelector('[data-core-name]').value}]));
        // Исходные жилы существующего кабеля: порядок, имена и концы из проекта.
        const seeded=Array.isArray(seed)&&seed.length?seed:null;
        if(seeded){
          previous.clear();
          for(const core of seeded)previous.set(core.name,{
            section:core.section===undefined?'':String(core.section),
            fromDevice:(core.from||{}).device||'',fromPin:(core.from||{}).pin||'',
            toDevice:(core.to||{}).device||'',toPin:(core.to||{}).pin||'',
            lugFrom:core.lugFrom||'',lugTo:core.lugTo||'',name:core.name});
        }
        const boardOf=key=>M.boardOf(source,f[key].value);
        const endCells=(board,valueDevice,valuePin,deviceKey,pinKey)=>{
          const deviceCell=document.createElement('td');
          const device=document.createElement('select');
          device.setAttribute('data-'+deviceKey,'');
          for(const item of board?board.devices:[])device.add(new Option(item.tag+' · '+item.label,item.id));
          device.value=board&&board.devices.some(item=>item.id===valueDevice)?valueDevice:(board&&board.devices[0]?board.devices[0].id:'');
          const pinCell=document.createElement('td');
          const pin=document.createElement('select');
          pin.setAttribute('data-'+pinKey,'');
          const fillPin=()=>{
            const found=board?board.devices.find(item=>item.id===device.value):null;
            const pins=found?((M.catalog.devices[found.part]||{}).pins||[]):[];
            pin.replaceChildren(...pins.map(name=>new Option(name,name)));
            if(pins.includes(valuePin))pin.value=valuePin;
            valuePin='';
          };
          device.onchange=fillPin;fillPin();
          deviceCell.append(device);pinCell.append(pin);
          return [deviceCell,pinCell];
        };
        const lugCell=(value,key)=>{
          const cell=document.createElement('td');
          const select=document.createElement('select');
          select.setAttribute('data-'+key,'');
          select.add(new Option('Не указан',''));
          for(const [id,label] of Object.entries(M.wireLugs))select.add(new Option(label,id));
          select.value=value||'';
          cell.append(select);
          return cell;
        };
        const listNames=seeded?seeded.map(core=>core.name):names;
        rowsBox.replaceChildren(...listNames.map(name=>{
          const old=previous.get(name)||{};
          const tr=document.createElement('tr');
          tr.dataset.core=name;
          const nameCell=document.createElement('td');
          const nameSelect=document.createElement('select');
          nameSelect.setAttribute('data-core-name','');
          const allowed=(typeof StudioNetwork!=='undefined'?StudioNetwork.allowedCores(system):null)||['L','L1','L2','L3','N','PE','PEN'];
          for(const core of allowed)nameSelect.add(new Option(core,core));
          nameSelect.value=allowed.includes(old.name)?old.name:name;
          nameCell.append(nameSelect);tr.append(nameCell);
          const sectionCell=document.createElement('td');
          const section=document.createElement('input');
          section.type='number';section.step='any';section.min='0.5';section.max='300';
          section.required=true;section.value=old.section||f.section.value||'2.5';
          section.setAttribute('aria-label','Сечение жилы '+name);
          sectionCell.append(section);tr.append(sectionCell);
          tr.append(...endCells(boardOf('fromBoard'),old.fromDevice||f.fromDevice.value,old.fromPin||f.fromPin.value,'cf-device','cf-pin'));
          tr.append(...endCells(boardOf('toBoard'),old.toDevice||f.toDevice.value,old.toPin||f.toPin.value,'ct-device','ct-pin'));
          tr.append(lugCell(old.lugFrom,'cf-lug'),lugCell(old.lugTo,'ct-lug'));
          const remove=document.createElement('td');
          const removeButton=document.createElement('button');
          removeButton.type='button';removeButton.textContent='×';
          removeButton.setAttribute('aria-label','Удалить жилу '+name);removeButton.title='Удалить жилу';
          removeButton.onclick=()=>{
            const rest=readCoreRowsFrom(rowsBox).filter(item=>item.name!==name);
            if(!rest.length){status('В кабеле должна остаться хотя бы одна жила.');return;}
            renderCoreRows(rest);
          };
          remove.append(removeButton);tr.append(remove);
          return tr;
        }));
        if(!seeded){
          const option=Array.from(f.cores.options).find(item=>Number(item.value)===names.length);
          if(option)f.cores.value=option.value;
        }
      }
      f.phases.onchange=()=>renderCoreRows();
      const addCore=form.querySelector('[data-core-add]');
      if(addCore)addCore.onclick=()=>{
        const current=readCoreRowsFrom(q('core-rows'));
        const system=project().earthingSystem||'TN-C-S';
        const allowed=(typeof StudioNetwork!=='undefined'?StudioNetwork.allowedCores(system):null)||['L','L1','L2','L3','N','PE','PEN'];
        const required=(typeof StudioNetwork!=='undefined'?StudioNetwork.requiredCores(system,Number(f.phases.value)):null)||[];
        const used=new Set(current.map(item=>item.name));
        const name=[...required,...allowed].find(item=>!used.has(item));
        if(!name){status('Все допустимые жилы уже есть в кабеле.');return;}
        renderCoreRows([...current,{name,section:Number(f.section.value)||2.5,
          from:{device:f.fromDevice.value,pin:f.fromPin.value},to:{device:f.toDevice.value,pin:f.toPin.value}}]);
      };
      const cancel=form.querySelector('[data-link-cancel]');
      if(cancel)cancel.onclick=()=>{clearLinkEdit();fillBoardLinkForm();};
      function clearLinkEdit(){
        delete form.dataset.linkId;
        const submit=form.querySelector('[data-link-submit]');
        if(submit)submit.textContent='Соединить щиты';
        if(cancel)cancel.hidden=true;
      }
      // Загрузка существующего кабеля в форму: правка жил без удаления и повторного создания.
      form._editLink=link=>{
        form.dataset.linkId=link.id;
        f.fromBoard.value=link.from.board;f.toBoard.value=link.to.board;
        fillEnds();
        f.fromDevice.value=link.from.device;
        f.fromDevice.dispatchEvent(new Event('change'));
        f.fromPin.value=link.from.pin;
        f.toDevice.value=link.to.device;
        f.toDevice.dispatchEvent(new Event('change'));
        f.toPin.value=link.to.pin;
        f.tag.value=link.tag;f.phases.value=String(link.phases);
        f.role.value=link.role||'main';
        f.mark.value=link.cable.mark||'ВВГнг(А)-LS';
        f.namedItem('length').value=link.cable.length;
        f.section.value=link.cable.section;
        f.material.value=link.cable.material||'copper';
        f.conductor.value=(link.cores&&link.cores[0]&&link.cores[0].conductor)||'rigid';
        f.calcMode.value=link.calcMode||'auto';
        const c=link.conditions||{};
        if(c.method)f.method.value=c.method;
        if(c.insulation)f.insulation.value=c.insulation;
        if(c.ambient!==undefined)f.ambient.value=c.ambient;
        if(c.grouped!==undefined)f.grouped.value=c.grouped;
        renderCoreRows(link.cores||[]);
        const submit=form.querySelector('[data-link-submit]');
        if(submit)submit.textContent='Сохранить кабель';
        if(cancel)cancel.hidden=false;
      };
      form._clearEdit=clearLinkEdit;
    }
    // Жилы, выбранные в таблице формы межщитовой связи.
    function readCoreRowsFrom(rowsBox){
      if(!rowsBox||!rowsBox.querySelector('tr'))return [];
      const form=q('boardlink-form');
      return [...rowsBox.querySelectorAll('tr')].map(tr=>{
        const lugFrom=tr.querySelector('[data-cf-lug]').value;
        const lugTo=tr.querySelector('[data-ct-lug]').value;
        return {name:tr.querySelector('[data-core-name]').value,section:Number(tr.querySelector('input').value),
          conductor:form.elements.conductor.value,
          from:{device:tr.querySelector('[data-cf-device]').value,pin:tr.querySelector('[data-cf-pin]').value},
          to:{device:tr.querySelector('[data-ct-device]').value,pin:tr.querySelector('[data-ct-pin]').value},
          ...(lugFrom?{lugFrom}:{}),...(lugTo?{lugTo}:{})};
      });
    }
    function readCoreRows(){
      const rowsBox=q('core-rows');
      const rows=readCoreRowsFrom(rowsBox);
      return rows.length?rows:undefined;
    }
    function renderBoardLinks(){
      const p=project(), list=p.boardLinks||[];
      if(!q('boardlink-form').dataset.ready){q('boardlink-form').dataset.ready='1';}
      fillBoardLinkForm();
      const report=U.report(p);
      q('boardlink-result').textContent=list.length
        ? 'Связей: '+list.length+' · критических: '+report.critical+' · предупреждений: '+report.warnings+' · без данных: '+report.noData
        : 'Межщитовых связей пока нет.';
      q('boardlinks-list').replaceChildren(...list.map(link=>{
        const row=U.linkReport(p,link), from=M.boardOf(p,link.from.board), to=M.boardOf(p,link.to.board);
        const box=html('div',undefined,'board-link-row');
        const head=html('div',undefined,'group between');
        const badge=html('span',row.level==='critical'?'Критично':row.level==='warning'?'Предупреждение':row.level==='nodata'?'Нет данных':'Норма',
          'link-level '+row.level);
        head.append(html('strong',link.tag+' · '+from.designation+' → '+to.designation),badge);
        const detail=html('p','Ib = '+row.load.amps+' А · S = '+Math.round(row.load.power)+' Вт · сечение '+row.section+' мм² · ΔU = '+row.drop.percent+' % · '+link.cable.length+' м','fine');
        const mode=html('select');
        mode.setAttribute('aria-label','Режим сечения '+link.tag);
        mode.add(new Option('Авто','auto'));mode.add(new Option('Ручное','manual'));
        mode.value=link.calcMode;
        mode.onchange=()=>commit(pr=>M.editBoardLink(pr,link.id,{calcMode:mode.value}),'Режим сечения межщитовой линии изменён.');
        const section=html('input');
        section.type='number';section.step='any';section.min='0.5';section.max='300';
        section.value=link.cable.section;section.disabled=link.calcMode!=='manual';
        section.setAttribute('aria-label','Сечение '+link.tag);
        section.onchange=()=>{if(!section.reportValidity())return;
          commit(pr=>M.editBoardLink(pr,link.id,{cable:{section:section.valueAsNumber},calcMode:'manual'}),'Сечение межщитовой линии изменено.');};
        const edit=html('button','Изменить');
        edit.setAttribute('aria-label','Изменить кабель '+link.tag);
        edit.onclick=()=>{
          q('boardlinks-panel').open=true;
          const form=q('boardlink-form');
          if(form._editLink)form._editLink(link);
          status('Кабель '+link.tag+' открыт для правки жил и параметров.');
        };
        const del=html('button','Удалить');
        del.onclick=()=>commit(pr=>M.disconnectBoards(pr,link.id),'Межщитовая связь удалена.');
        const check=html('details');
        check.append(html('summary','Проверки ('+row.checks.length+')'));
        check.append(...row.checks.map(item=>html('p',(item.pass?'✓ ':'✗ ')+item.name+' — '+item.detail,'fine')));
        const tools=html('div',undefined,'group');tools.append(edit,mode,section,html('span','мм²','fine'),del);
        box.append(tools,check);
        return box;
      }));
    }
    // Визуальный редактор секций и перемычек шины. Связи создаются только явно.
    function renderBusEditor(d) {
      const panel=q('bus-panel'), box=q('bus-editor');
      if(!panel||!box) return;
      const spec=d?(M.catalog.devices[d.part]||null):null;
      if(!d||!spec||spec.kind!=='busbar'){panel.hidden=true;box.replaceChildren();return;}
      panel.hidden=false;
      if(typeof StudioNetwork==='undefined'){box.replaceChildren(html('p','Модуль сети не загружен.','fine'));return;}
      const p=project(), pins=(spec.pins||[]).slice();
      const sections=StudioNetwork.busSectionsOf(d);
      const ties=StudioNetwork.busTiesOf(d);
      const groups=StudioNetwork.busGroups(p);
      const rows=StudioNetwork.busRows(p).filter(row=>row.board===(p.designation||p.title)&&row.tag===d.tag);
      const usedBy=pin=>{
        const out=[];
        for(const link of p.links||[]) for(const end of [link.a,link.b])
          if(end.device===d.id&&end.pin===pin) out.push('Провод '+link.tag);
        for(const inlet of p.inlets||[]) for(const connection of inlet.connections||[])
          if(connection.device===d.id&&connection.pin===pin) out.push('Ввод '+inlet.title+' · '+connection.core);
        return out;
      };
      const secs=sections.map(section=>({id:section.id,title:section.title,pins:[...section.pins]}));
      const lists=ties.map(tie=>({id:tie.id,from:{...tie.from},to:{...tie.to},kind:tie.kind,
        confirmed:tie.confirmed,sku:tie.sku,source:tie.source}));
      const save=(next,message)=>{
        const patch={};
        if(next.secs){
          const full=next.secs.length===1&&next.secs[0].pins.length===pins.length;
          patch.busSections=full?undefined:next.secs.map(section=>({id:section.id,
            ...(section.title?{title:section.title}:{}),pins:section.pins}));
        }
        if(next.lists!==undefined)patch.busTies=next.lists.length?next.lists:undefined;
        try{ commit(pr=>M.editDevice(pr,d.id,patch),message||'Секции шины обновлены.'); }
        catch(error){ status(error.message); }
      };
      box.replaceChildren();
      // Занятость контактов и проверка совместимости.
      const title=html('p','Занятость контактов','fine strong');
      const wrap=html('div',undefined,'table-wrap');
      const table=html('table'), head=html('tr'), body=html('tbody');
      head.append(...['Контакт','Секция','Занят','Проверка'].map(text=>html('th',text)));
      for(const row of rows){
        const tr=html('tr');
        const section=secs.find(item=>item.pins.includes(row.pin));
        const used=usedBy(row.pin);
        tr.append(html('td',row.pin),html('td',section?section.id:'—'),
          html('td',used.length?used.join(', '):'свободен'),
          html('td',row.status==='mismatch'?'✗ '+(row.text||'несовместимо'):row.status==='ok'?'✓':'—'));
        body.append(tr);
      }
      table.append(head,body);wrap.append(table);box.append(title,wrap);
      // Секции.
      box.append(html('p','Секции','fine strong'));
      for(const section of secs){
        const card=html('div',undefined,'bus-section');
        const nameInput=html('input');nameInput.value=section.title||section.id;
        nameInput.setAttribute('aria-label','Название секции '+section.id);
        nameInput.onchange=()=>{section.title=nameInput.value.trim()||section.id;
          save({secs,lists},'Название секции изменено.');};
        const headRow=html('div',undefined,'group between');
        headRow.append(html('strong',section.id),nameInput);
        const del=html('button','Удалить');
        del.setAttribute('aria-label','Удалить секцию '+section.id);
        del.onclick=()=>{
          if(secs.length<2){status('В шине должна остаться хотя бы одна секция.');return;}
          const occupied=section.pins.filter(pin=>usedBy(pin).length);
          const affected=lists.filter(tie=>tie.from.section===section.id||tie.to.section===section.id);
          if(occupied.length){
            const list=occupied.map(pin=>pin+': '+usedBy(pin).join(', ')).join('; ');
            if(!confirm('Секция '+section.id+' занята: '+list+'. '+
              (affected.length?'Будут удалены перемычки: '+affected.map(t=>t.id).join(', ')+'. ':'')+
              'Контакты перейдут в первую оставшуюся секцию. Продолжить?')) return;
          }
          const nextSecs=secs.filter(item=>item.id!==section.id);
          // Контакты удалённой секции переходят в первую оставшуюся. Новых связей не создаётся.
          const target=nextSecs[0];
          for(const pin of section.pins) if(!nextSecs.some(item=>item.pins.includes(pin))) target.pins.push(pin);
          const nextLists=lists.filter(tie=>tie.from.section!==section.id&&tie.to.section!==section.id);
          save({secs:nextSecs,lists:nextLists},'Секция '+section.id+' удалена.');
        };
        headRow.append(del);card.append(headRow);
        const pinBox=html('div',undefined,'bus-pins');
        for(const pin of pins){
          const label=document.createElement('label');label.className='mount-check';
          const boxPin=document.createElement('input');boxPin.type='checkbox';boxPin.checked=section.pins.includes(pin);
          boxPin.setAttribute('aria-label','Контакт '+pin+' в секции '+section.id);
          boxPin.onchange=()=>{
            if(boxPin.checked){
              for(const other of secs)other.pins=other.pins.filter(item=>item!==pin);
              section.pins.push(pin);
              // Перемычки, ссылавшиеся на перенесённый контакт, убираются.
              for(const tie of [...lists]){
                if((tie.from.pin===pin&&tie.from.section!==section.id)||(tie.to.pin===pin&&tie.to.section!==section.id))
                  lists.splice(lists.indexOf(tie),1);
              }
            }else{
              for(const tie of [...lists])
                if((tie.from.section===section.id&&tie.from.pin===pin)||(tie.to.section===section.id&&tie.to.pin===pin))
                  lists.splice(lists.indexOf(tie),1);
              section.pins=section.pins.filter(item=>item!==pin);
            }
            save({secs,lists},'Состав секции изменён.');
          };
          const busy=usedBy(pin).length?' · занят':'';
          label.append(boxPin,document.createTextNode(' '+pin+busy));
          pinBox.append(label);
        }
        card.append(pinBox);
        const group=(groups.get(p.id+':'+d.id+':'+section.id)||[]);
        card.append(html('p','Группа УЗО: '+(group.length?group.join(' | '):'нет питания'),'fine'));
        box.append(card);
      }
      const addSection=html('button','Добавить секцию');
      addSection.type='button';
      addSection.onclick=()=>{
        const id='S'+(Math.max(0,...secs.map(section=>Number(String(section.id).replace(/\D/g,''))||0))+1);
        let free=pins.filter(pin=>!secs.some(section=>section.pins.includes(pin)));
        if(!free.length&&secs.length===1&&secs[0].pins.length>1){
          // Явное деление единственной секции: последний контакт переходит в новую.
          free=[secs[0].pins[secs[0].pins.length-1]];
          secs[0].pins=secs[0].pins.filter(pin=>pin!==free[0]);
        }
        if(!free.length){status('Свободных контактов нет: перенесите контакт из другой секции.');return;}
        secs.push({id,title:'Секция '+id,pins:free});
        save({secs,lists},'Секция '+id+' создана.');
      };
      box.append(addSection);
      box.append(html('p','Независимые секции не соединяются автоматически. Связь задаётся только явной перемычкой.','fine'));
      // Перемычки.
      box.append(html('p','Перемычки и связи секций','fine strong'));
      const points=[];
      for(const section of secs) for(const pin of section.pins) points.push({section:section.id,pin,label:section.id+' · '+pin});
      for(const tie of lists){
        const card=html('div',undefined,'bus-tie');
        const from=document.createElement('select');from.setAttribute('aria-label','Начало перемычки '+tie.id);
        const to=document.createElement('select');to.setAttribute('aria-label','Конец перемычки '+tie.id);
        const fill=(select,value)=>{
          select.replaceChildren(...points.map(point=>new Option(point.label,point.section+':'+point.pin)));
          const key=value.section+':'+value.pin;
          if(points.some(point=>point.section+':'+point.pin===key))select.value=key;
          else if(points[0])select.value=points[0].section+':'+points[0].pin;
        };
        fill(from,tie.from);fill(to,tie.to);
        const apply=()=>{
          const [fs,fp]=from.value.split(':'),[ts,tp]=to.value.split(':');
          tie.from={section:fs,pin:fp};tie.to={section:ts,pin:tp};
          save({lists},'Перемычка '+tie.id+' обновлена.');
        };
        from.onchange=apply;to.onchange=apply;
        const kind=document.createElement('select');kind.setAttribute('aria-label','Тип связи '+tie.id);
        kind.add(new Option('Перемычка','jumper'));kind.add(new Option('Штатная шина','busbar'));
        kind.value=tie.kind==='busbar'?'busbar':'jumper';
        kind.onchange=()=>{tie.kind=kind.value;save({lists},'Тип связи изменён.');};
        const confirmLabel=document.createElement('label');confirmLabel.className='mount-check';
        const confirmBox=document.createElement('input');confirmBox.type='checkbox';confirmBox.checked=tie.confirmed===true;
        confirmBox.onchange=()=>{tie.confirmed=confirmBox.checked;save({lists},'Подтверждение связи изменено.');};
        confirmLabel.append(confirmBox,document.createTextNode(' Подтверждено паспортом'));
        const del=html('button','Удалить');
        del.setAttribute('aria-label','Удалить перемычку '+tie.id);
        del.onclick=()=>{
          lists.splice(lists.indexOf(tie),1);
          save({lists},'Перемычка '+tie.id+' удалена.');
        };
        card.append(html('strong',tie.id),from,to,kind,confirmLabel,del);
        box.append(card);
      }
      const addTie=html('button','Добавить перемычку');
      addTie.type='button';
      addTie.onclick=()=>{
        if(secs.length<2||points.length<2){status('Нужны хотя бы две секции с контактами.');return;}
        const id='T'+(Math.max(0,...lists.map(tie=>Number(String(tie.id).replace(/\D/g,''))||0))+1);
        const first=points[0];
        const second=points.find(point=>point.section!==first.section)||points[1];
        lists.push({id,from:{section:first.section,pin:first.pin},to:{section:second.section,pin:second.pin},
          kind:'jumper',confirmed:false});
        save({lists},'Перемычка '+id+' создана.');
      };
      box.append(addTie);
      // Ошибки секций и связей этой шины.
      const issues=StudioNetwork.busSectionIssues(p).filter(item=>String(item.text).includes(d.tag));
      if(issues.length){
        box.append(html('p','Замечания','fine strong'));
        for(const item of issues) box.append(html('p',(item.level==='critical'?'✗ ':'! ')+item.text,'fine'));
      }else{
        box.append(html('p','Замечаний по секциям нет.','fine'));
      }
    }
    function renderPassport(device) {
      const box=q('passport');
      box.hidden=!device;
      if(!device) return;
      const part=M.catalog.devices[device.part];
      const table=html('table'), head=html('tr'), body=html('tbody');
      head.append(...['Порт','Клемма','Назначение','мм²','Н·м'].map(label=>html('th',label)));
      table.append(html('thead'),body);
      table.querySelector('thead').append(head);
      for(const pin of part.pins) {
        const terminal=M.terminals(device,pin), row=html('tr');
        const cell=(key,limit,placeholder)=>{
          const input=html('input');
          input.value=terminal[key]||'';
          input.maxLength=limit;
          input.placeholder=placeholder;
          input.setAttribute('aria-label',pin+' '+placeholder);
          input.onchange=()=>commit(p=>M.setTerminal(p,device.id,pin,{[key]:input.value}),'Паспортная карта обновлена.');
          const wrapper=html('td');
          wrapper.append(input);
          return wrapper;
        };
        row.append(html('td',pin),cell('label',24,'1/L1'),cell('purpose',40,'ввод'),cell('section',12,'2,5'),cell('torque',12,'0,8'));
        body.append(row);
      }
      q('passport-body').replaceChildren(table);
    }
    function historyHint(message) { q('history').replaceChildren(html('p',message,'fine')); }
    async function openHistory() {
      const api=options.history;
      if(!api) return historyHint('История версий доступна для проектов в личном кабинете.');
      historyHint('Загрузка истории…');
      try {
        const revisions=await api.list();
        if(!revisions.length) return historyHint('Сохранённых версий пока нет. Сохраните проект.');
        q('history').replaceChildren(...revisions.map(entry=>{
          const row=html('div',undefined,'menu-row'), detail=html('div'), open=html('button','Открыть');
          detail.append(html('strong','Версия '+entry.revision),html('span',dateFormat.format(new Date(entry.createdAt))));
          open.onclick=async()=>{
            try {
              const project=await api.load(entry.revision);
              commit(()=>project,'Открыта версия '+entry.revision+'. Сохраните проект, чтобы создать новую версию.');
              action('history-menu').open=false;
            } catch(error) { status(error.message); }
          };
          row.append(detail,open);
          return row;
        }));
      } catch(error) { historyHint(error.message); }
    }
    function qrCode(value) {
      const qr=globalThis.qrcode(0,'M');
      qr.addData(value);
      qr.make();
      const count=qr.getModuleCount(), scale=4;
      const image=svg('svg',{viewBox:'0 0 '+(count*scale)+' '+(count*scale),class:'qr',role:'img','aria-label':'QR-код ссылки доступа'});
      image.append(svg('rect',{width:count*scale,height:count*scale,fill:'#fff'}));
      for(let row=0;row<count;row++)for(let column=0;column<count;column++) {
        if(qr.isDark(row,column)) image.append(svg('rect',{x:column*scale,y:row*scale,width:scale,height:scale,fill:'#10222e'}));
      }
      return image;
    }
    function shareView(url) {
      const box=html('div');
      if(!url) {
        const create=html('button','Создать ссылку');
        create.onclick=async()=>{
          create.disabled=true;
          try { q('share').replaceChildren(shareView(await options.share.create())); }
          catch(error) { status(error.message); create.disabled=false; }
        };
        box.append(html('p','Ссылка открывает проект в режиме просмотра. Доступ можно отозвать.','fine'),create);
        return box;
      }
      const field=html('input');
      field.value=url;
      field.readOnly=true;
      field.setAttribute('aria-label','Ссылка доступа');
      const copy=html('button','Копировать');
      copy.onclick=async()=>{
        try { await navigator.clipboard.writeText(url); status('Ссылка скопирована.'); }
        catch { field.select(); status('Скопируйте ссылку вручную.'); }
      };
      const revoke=html('button','Отозвать');
      revoke.onclick=async()=>{
        revoke.disabled=true;
        try { await options.share.revoke(); q('share').replaceChildren(shareView(undefined)); status('Ссылка отозвана.'); }
        catch(error) { status(error.message); revoke.disabled=false; }
      };
      box.append(field,copy);
      if(globalThis.qrcode) box.append(qrCode(url));
      box.append(revoke);
      return box;
    }
    async function openShare() {
      const box=q('share');
      if(!options.share) {
        box.replaceChildren(html('p','Ссылка доступа доступна для сохранённых проектов в кабинете.','fine'));
        return;
      }
      box.replaceChildren(shareView(undefined));
    }

    function panelSize() {
      const points=routes().flatMap(wire=>wire.via||[]);
      return {width:Math.max(Math.max(...project().rows)*g.pitch+2*g.left,...points.map(p=>p.x+50)),
        height:Math.max(g.top+project().rows.length*g.stride+25,...points.map(p=>p.y+50))};
    }
    function fit() {
      if(mode==='scheme'){
        const area=schemeModel(), bounds=canvas.getBoundingClientRect();
        const k=Math.max(.15,Math.min(1.4,(bounds.width-20)/area.width,(bounds.height-20)/area.height));
        view={x:20,y:20,k};
        drawScheme();
        return;
      }
      if(mode==='boards'){
        const area=boardBounds(), bounds=canvas.getBoundingClientRect();
        const k=Math.max(.15,Math.min(1.4,(bounds.width-20)/area.width,(bounds.height-20)/area.height));
        view={x:(bounds.width-area.width*k)/2-area.minX*k,y:(bounds.height-area.height*k)/2-area.minY*k,k};
        drawBoards();
        return;
      }
      if(mode==='diagram'){
        const size=StudioLine.sheetSize(project(), autoSheet?{format:autoSheet}:{});
        const bounds=canvas.getBoundingClientRect();
        const k=Math.max(.15,Math.min(1.6,(bounds.width-16)/size.width,(bounds.height-16)/size.height));
        view={x:(bounds.width-size.width*k)/2,y:(bounds.height-size.height*k)/2,k};
        draw();
        return;
      }
      const {width,height} = panelSize();
      const bounds = canvas.getBoundingClientRect();
      const k = Math.max(.2,Math.min(1.3,(bounds.width-20)/width,(bounds.height-20)/height));
      view={x:(bounds.width-width*k)/2,y:(bounds.height-height*k)/2,k};
      draw();
    }
    function point(event) {
      const bounds=canvas.getBoundingClientRect();
      return {x:event.clientX-bounds.left,y:event.clientY-bounds.top};
    }
    function world(p) { return {x:(p.x-view.x)/view.k,y:(p.y-view.y)/view.k}; }
    function xy(d) { return {x:g.left+d.slot*g.pitch,y:g.top+d.row*g.stride}; }
    function positionStage(){
      q('scale').textContent=Math.round(view.k*100)+'%';
      canvas.firstElementChild?.setAttribute('transform',`translate(${view.x} ${view.y}) scale(${view.k})`);
    }
    function setDevicePreview(item) {
      if (item?.dataset.id===selected) item=undefined;
      if (item===previewItem) return;
      previewItem?.classList.remove('device-preview');
      previewItem=item;
      previewItem?.classList.add('device-preview');
      const device=project().devices.find(d=>d.id===item?.dataset.id);
      // Подсветка контактов и связанных проводников наведённого аппарата.
      const links=project().links||[];
      const linked=new Set((device?links.filter(l=>l.a.device===device.id||l.b.device===device.id):[]).map(l=>l.id));
      for(const wire of canvas.querySelectorAll('[data-wire]')){
        wire.classList.toggle('preview-linked',linked.has(wire.dataset.wire));
      }
      for(const port of canvas.querySelectorAll('.terminal-port[data-port]')){
        let hit=false;
        if(device){ try{ hit=JSON.parse(port.dataset.port).device===device.id; }catch(error){ hit=false; } }
        port.classList.toggle('preview-port',hit);
      }
      if (typeof StudioDesigner!=='undefined') StudioDesigner.updateObjectHead(root,project(),device||null);
    }
    function draw(print=false) {
      setDevicePreview();
      if(mode==='boards'){ drawBoards(); return; }
      if(mode==='scheme'){ drawScheme(); return; }
      const bounds=canvas.getBoundingClientRect();
      if(mode==='diagram'){
        const model=StudioLine.draw(canvas,project(),{selected, ...(autoSheet?{sheet:{format:autoSheet, scale:1, orientation:'landscape'}}:{})});
        const size=StudioLine.sheetSize(project(), autoSheet?{format:autoSheet}:{});
        // Показываем весь лист с рамкой и основной надписью, а не только чертёж.
        canvas.setAttribute('viewBox',print?'0 0 '+size.width+' '+size.height:'0 0 '+Math.max(1,bounds.width)+' '+Math.max(1,bounds.height));
        q('scale').textContent=Math.round(view.k*100)+'%';
        canvas.firstElementChild?.setAttribute('transform',print?'':`translate(${view.x} ${view.y}) scale(${view.k})`);
        canvas.dataset.diagramWidth=size.width;
        return model;
      }
      const {width,height}=panelSize();
      canvas.setAttribute('viewBox',print?'0 32 '+width+' '+(height-32):'0 0 '+Math.max(1,bounds.width)+' '+Math.max(1,bounds.height));
      q('scale').textContent=Math.round(view.k*100)+'%';
      const stage=svg('g',{transform:print?'':`translate(${view.x} ${view.y}) scale(${view.k})`});
      stage.append(svg('rect',{x:40,y:48,width:width-80,height:height-78,rx:14,class:'board'}));
      // Подпись справа сверху: левый верх занят блоком ввода питания.
      stage.append(svg('text',{x:width-24,y:68,class:'board-caption','text-anchor':'end'},({layout:'КОМПОНОВКА ЩИТА',wiring:'ТРАССЫ · ЭСКИЗ',diagram:'ОДНОЛИНЕЙНАЯ · ЭСКИЗ'})[mode]));
      const byId=new Map(project().devices.map(d=>[d.id,d]));
      if (mode!=='diagram') {
        project().rows.forEach((size,row)=>{
          const y=g.top+row*g.stride;
          stage.append(svg('text',{x:56,y:y+35,class:'board-caption'},String(row+1).padStart(2,'0')));
          stage.append(svg('rect',{x:g.left,y:y+21,width:size*g.pitch,height:23,rx:3,class:'rail-track'}));
          for (let slot=0;slot<size;slot++) {
            const x=g.left+slot*g.pitch;
            stage.append(svg('line',{x1:x,y1:y+20,x2:x,y2:y+48,class:'tick'}));
            stage.append(svg('text',{x:x+g.pitch/2,y:y+77,class:'slot-number','text-anchor':'middle'},slot+1));
          }
        });
      } else {
        const groups=new Map();
        for(const edge of M.diagram(project()).edges){
          const key=JSON.stringify([edge.from,edge.to].sort());
          if(!groups.has(key))groups.set(key,{...edge,tags:[]});
          groups.get(key).tags.push(edge.tag);
        }
        groups.forEach(edge=>{
          const a=xy(byId.get(edge.from)), b=xy(byId.get(edge.to));
          const ax=a.x+11,bx=b.x+11, ay=a.y+26, by=b.y+26, route=Math.min(ay,by)-28;
          const d=ax===bx&&ay===by ? `M${ax} ${ay} v-32 h28 v32 h-28` : `M${ax} ${ay} V${route} H${bx} V${by}`;
          stage.append(svg('path',{d,class:'wire'}));
          const marking=svg('text',{x:(ax+bx)/2+4,y:route-5,class:'wire-label'},edge.tags.length>2?edge.tags.slice(0,2).join(', ')+' +'+(edge.tags.length-2):edge.tags.join(', '));
          marking.append(svg('title',{},edge.tags.join(', ')));
          stage.append(marking);
        });
      }
      if(mode==='wiring'){
        for(const wire of routes()){
          const points=wire.points.map(p=>p.x+','+p.y).join(' ');
          const hit=svg('polyline',{points,class:'wire-hit','data-wire':wire.id});
          const path=svg('polyline',{points,class:'wire-path',stroke:wire.stroke,'data-wire':wire.id,
            'stroke-dasharray':wire.crosses.length?'5 3':''});
          const label=wire.points[Math.ceil((wire.points.length-1)/2)];
          const text=[wire.tag,wire.section?wire.section+' мм²':'',wire.phase||'',wire.length?wire.length+' м':'']
            .filter(Boolean).join(' · ');
          stage.append(hit,path,svg('text',{x:label.x+4,y:label.y-4,class:'wire-label','pointer-events':'none'},text));
        }
      }
      if(mode!=='diagram'){drawInlet(stage);drawLines(stage);}
      for (const [index,d] of project().devices.entries()) {
        const {x,y}=xy(d), part=M.catalog.devices[d.part], w=part.width*g.pitch;
        const item=svg('g',{'data-id':d.id,tabindex:'0',role:'button','aria-label':d.tag+' '+d.label,
          transform:`translate(${x} ${y})`,class:'module '+(selectedIds.has(d.id)?'selected':'')});
        item.style.setProperty('--arrival',Math.min(index,30)*75+'ms');
        item.append(svg('title',{},d.tag+' · '+d.label));
        if(mode==='diagram')item.append(V.symbol(part.kind,0,0,w,g.height));
        else item.append(V.equipment(part,w,g.height));
        item.append(svg('text',{x:(w-2)/2,y:mode==='diagram'?9:17,'text-anchor':'middle',class:'module-tag'},d.tag.length>5&&w<48?d.tag.slice(0,4)+'…':d.tag));
        // На однолинейной схеме показываем характеристику аппарата, а не артикул.
        const note=mode==='diagram'?(part.rating||part.kind):(part.sku||d.label);
        if (w>=46) item.append(svg('text',{x:(w-2)/2,y:mode==='diagram'?57:53,'text-anchor':'middle',class:'module-note'},note.slice(0,Math.floor(w/5))));
        item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selected=d.id;selectedIds=new Set([d.id]);syncSelection();render();q('device').elements.tag.focus();}});
        // Подтверждённые габариты: ширина модуля 17,5 мм, высота 90 мм по DIN 43880.
        if(selectedIds.has(d.id)){
          const mmW=Number(part.widthMm)||Number((part.width*17.5).toFixed(1));
          item.append(svg('text',{x:(w-2)/2,y:g.height+16,'text-anchor':'middle',class:'module-size'},mmW+' × 90 мм'));
        }
        if(!print&&mode==='layout'&&d.combPlanned) {
          const mark=svg('rect',{x:3,y:g.height-4,width:Math.max(1,w-8),height:4,rx:1,
            class:'comb-plan-mark',fill:'#e5a325','pointer-events':'none'});
          item.append(mark);
        }
        stage.append(item);
        if(mode==='wiring'){
          for(const pin of part.pins){
            const pt=R.port(d,pin), endpoint={device:d.id,pin};
            const dot=svg('circle',{cx:pt.x,cy:pt.y,r:4.7,tabindex:'0',role:'button',
              class:'terminal-port'+(portStart?.device===d.id&&portStart.pin===pin?' active':''),
              'data-port':JSON.stringify(endpoint),'aria-label':d.tag+' · '+pin});
            dot.append(svg('title',{},d.tag+' · '+pin+' (условный порт)'));
            dot.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();selectPort(endpoint);}};
            stage.append(dot);
          }
        }
      }
      if(mode==='wiring'){
        const active=project().links.find(l=>l.id===wireId);
        for(const pos of active?.via||[])stage.append(svg('circle',{cx:pos.x,cy:pos.y,r:4,class:'route-handle'}));
      }
      if (drag?.ghost && mode==='layout') {
        const {row,slot}=drag.ghost;
        const x=g.left+slot*g.pitch,y=g.top+row*g.stride;
        stage.append(svg('rect',{x,y,width:drag.width*g.pitch-2,height:g.height,rx:3,class:'ghost'}));
      }
      canvas.replaceChildren(stage);
    }

    function updateCalcs() {
      const p = project();
      const form = q('source-form');
      const source = p.source || {};
      form.elements.mode.value = source.mode || 'transformer';
      for (const key of ['kVA','uk','sk','ambient']) form.elements[key].value = source[key] ?? '';
      const fault = SC.analyze(p);
      const select = SEL.project(p);
      const thermal = TH.analyze(p);
      const worst = thermal.boards.some(item => !item.pass);
      q('calc-summary').textContent = (fault.nodes.length
        ? 'КЗ: ' + fault.nodes.map(node => node.board.designation + ' ' + node.ik3max + ' кА').join(' · ')
        : 'КЗ: задайте параметры источника') +
        ' | Селективность: пар ' + select.rows.length + ', критичных ' + select.critical +
        ' | Нагрев: ' + (worst ? 'есть превышение' : 'в пределах оценки') +
        ' | ' + (fault.complete && select.complete && thermal.complete ? 'Проверено' : 'Не хватает данных');
      q('sel-chart').innerHTML = select.rows.length ? SEL.chartSvg(select.rows) : '';
    }
    const wireForm = q('wire-form');
    for (const [key, value] of Object.entries(M.wireColors)) {
      const option = document.createElement('option');
      option.value = key; option.textContent = value;
      wireForm.elements.color.append(option);
    }
    function fillWireForm() {
      const link = project().links.find(item => item.id === wireId);
      q('wire-empty').hidden = !!link;
      q('wire-fields').hidden = !link;
      if (!link) return;
      const f = name => wireForm.elements.namedItem(name);
      f('tag').value = link.tag; f('section').value = link.section ?? '';
      f('phase').value = link.phase || ''; f('color').value = link.color || Object.keys(M.wireColors)[0];
      f('mark').value = link.mark || ''; f('length').value = link.length ?? '';
      f('locked').checked = !!link.locked;
      f('labelLock').checked = link && project().wireLabels?.[link.id]?.locked === true;
    }
    wireForm.onsubmit = e => {
      e.preventDefault();
      const link = project().links.find(item => item.id === wireId);
      if (!link) return;
      const form = e.currentTarget;
      const field = name => form.elements.namedItem(name);
      const patch = {tag:field('tag').value, color:field('color').value, phase:field('phase').value || undefined,
        mark:field('mark').value || undefined, locked:field('locked').checked};
      if (field('section').value !== '') patch.section = Number(field('section').value);
      if (field('length').value !== '') patch.length = Number(field('length').value);
      try {
        commit(pr => {
          let next = M.editLink(pr, link.id, patch);
          next = M.moveWireLabel(next, next.id, link.id, {locked:field('labelLock').checked});
          return next;
        }, 'Свойства провода сохранены.');
        fillWireForm();
      }
      catch (error) { q('wire-status').textContent = error.message; }
    };
    action('label-reset').onclick = () => {
      if (!wireId) return;
      try { commit(pr => M.resetWireLabel(pr, pr.id, wireId), 'Подпись возвращена на автоматическое место.'); fillWireForm(); }
      catch (error) { q('wire-status').textContent = error.message; }
    };
    action('wire-via').onclick = () => { if (wireId) beginRoute(wireId); };
    action('wire-delete').onclick = () => {
      if (!wireId) return;
      try { commit(pr => M.disconnect(pr, wireId), 'Провод удалён.'); wireId = undefined; fillWireForm(); }
      catch (error) { q('wire-status').textContent = error.message; }
    };
    action('wire-show').onclick = () => {
      const link = project().links.find(item => item.id === wireId);
      if (!link) return;
      status('Соединения аппарата: ' + link.a.device + ' · ' + link.b.device + '. Нажмите провод, чтобы перейти.');
      draw();
    };
    q('wire-group-form').onsubmit = e => {
      e.preventDefault();
      const f = e.currentTarget.elements;
      const ids = [...f.tags.selectedOptions].map(option => option.value);
      if (!ids.length) { q('wire-status').textContent = 'Выберите проводники в списке.'; return; }
      const patch = {};
      if (f.section.value !== '') patch.section = Number(f.section.value);
      if (f.mark.value !== '') patch.mark = f.mark.value;
      try {
        commit(pr => ids.reduce((next, id) => M.editLink(next, id, patch), pr), 'Группа проводов обновлена: ' + ids.length + '.');
        status('Групповая правка применена.');
      } catch (error) { q('wire-status').textContent = error.message; }
    };
    q('calcs-panel').addEventListener('toggle', e => { if (e.currentTarget.open) updateCalcs(); });
    q('source-form').onsubmit = e => {
      e.preventDefault();
      const f = e.currentTarget.elements;
      const source = {...(project().source || {}), mode:f.mode.value};
      for (const key of ['kVA','uk','sk','ambient']) {
        if (f[key].value !== '') source[key] = Number(f[key].value);
      }
      try { commit(pr => M.validate({...pr, source}), 'Параметры источника сохранены.'); updateCalcs(); }
      catch (error) { status(error.message); }
    };
    function render() {
      const p=project(), form=q('project').elements;
      if(typeof renderProjectTools==='function'){ renderProjectTools(); renderProjectsPanel(); }
      q('title').textContent=p.title;
      form.title.value=p.title;
      form.supply.value=p.supply??'';
      form.rows.value=p.rows.join(', ');
      q('shield-size').textContent='Размер: '+p.rows.reduce((sum,n)=>sum+n,0)+' мод. · '+p.rows.join(' + ')+' по рейкам';
      form.enclosure.value=p.enclosure||'';
      form.rows.disabled=!!p.enclosure;
      action('undo').disabled=!history.past.length;
      action('redo').disabled=!history.future.length;
      const d=p.devices.find(d=>d.id===selected), df=q('device');
      // Выделение могло устареть после отмены или удаления.
      for(const id of [...selectedIds]) if(!p.devices.some(item=>item.id===id)) selectedIds.delete(id);
      if(selected&&!p.devices.some(item=>item.id===selected)) selected=undefined;
      syncSelection();
      df.hidden=!d;
      if(d) {
        const part=M.catalog.devices[d.part];
        q('device-name').textContent='Выбран: '+d.tag+' · '+d.label;
        const toggle=q('comb-toggle'), supported=M.supportsCombPlan(part);
        toggle.checked=d.combPlanned===true;
        toggle.disabled=options.readonly||!supported;
        q('comb-hint').textContent=supported?'Отметка на компоновке. Не соединяет аппараты.':
          part.busbar===false?'Шина не предусмотрена по паспорту.':'Для гребёнки нет подтверждённых данных по этому аппарату.';
        for(const [name,value] of Object.entries({tag:d.tag,label:d.label,row:d.row+1,slot:d.slot+1,phase:d.phase??''})) df.elements[name].value=value;
      }
      renderPassport(d);
      renderBusEditor(d);
      renderInlet();
      renderLines();
      renderBoards();
      const ports = p.devices.flatMap(d=>M.catalog.devices[d.part].pins.map(pin=>[JSON.stringify({device:d.id,pin}),d.tag+' · '+pin]));
      for(const field of ['a','b']) {
        const select = q('link').elements[field];
        const old=select.value;
        select.replaceChildren(new Option('Выберите порт',''),...ports.map(([value,label])=>new Option(label,value)));
        if(ports.some(([value])=>value===old)) select.value=old;
      }
      const bom=M.bom(p).map(part=>{
        const row=html('tr');
        row.append(...[part.tags.join(', '),part.name,part.brand||'—',part.sku||'—',part.width,part.quantity].map(v=>html('td',v)));
        return row;
      });
      q('bom').replaceChildren(...bom);
      // Не для монтажа: ошибка защитного проводника видна сразу при открытии файла.
      const safety=q('safety'), faults=M.protectiveFaults(p);
      safety.hidden=!faults.length;
      if(faults.length){
        safety.replaceChildren(html('strong','Не для монтажа: PE/PEN на контактах аппарата. '),
          html('span',faults.map(f=>f.boardTitle+' · '+f.tag+' · '+f.pin+' ('+f.core+', '+f.part+')').join('; ')+
            '. Защитный проводник идёт только на клеммник или шину PE. Документация не готова к монтажу.'));
      }
      const routeById=new Map(routes().map(route=>[route.id,route]));
      // Жилы ввода видны в журнале связей: маркировка, клемма и сечение.
      const inletRows=(p.inlets||[]).flatMap(inlet=>M.inletCores(p,inlet).map(core=>{
        const connection=(inlet.connections||[]).find(item=>item.core===core.name);
        const row=html('div',undefined,'link-row inlet-link');
        var row2=row;
        const section=html('input');
        section.type='number';section.step='any';section.min='0.14';section.max='300';
        section.value=core.section;
        section.disabled=!core.manual;
        section.setAttribute('aria-label','Сечение жилы '+core.label+' ввода '+inlet.title);
        section.onchange=()=>{if(!section.reportValidity())return;
          commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{section:section.valueAsNumber,calcMode:'manual'}),'Сечение жилы изменено.');};
        const mode=html('select');
        mode.setAttribute('aria-label','Режим сечения жилы '+core.label);
        mode.add(new Option('Авто','auto'));mode.add(new Option('Ручное','manual'));
        mode.value=core.manual?'manual':'auto';
        mode.onchange=()=>commit(pr=>M.editInletConnection(pr,inlet.id,core.name,{calcMode:mode.value}),'Режим сечения изменён.');
        const badge=html('strong',inlet.title+' · '+core.label);
        badge.style.color=core.color;
        row.append(badge,html('span',connection?describeEndpoint(connection):'не подключена'),section,html('span','мм²','fine'),mode);
        return row;
      }));
      q('links').replaceChildren(...inletRows,...p.links.map(link=>{
        const row=html('div',undefined,'link-row'), input=html('input');
        input.value=link.tag;input.maxLength=24;input.setAttribute('aria-label','Маркировка '+link.tag);
        input.onchange=()=>commit(p=>M.renameLink(p,link.id,input.value));
        const color=html('select');
        color.setAttribute('aria-label','Цвет '+link.tag);
        for(const [key,label] of Object.entries({blue:'Синий',red:'Красный',green:'Зелёный',gray:'Серый',orange:'Оранжевый',purple:'Фиолетовый'}))color.add(new Option(label,key));
        color.value=link.color||'blue';
        color.onchange=()=>commit(p=>M.editLink(p,link.id,{color:color.value}));
        const phase=html('select');
        phase.setAttribute('aria-label','Фаза проводника '+link.tag);
        for(const value of ['','L','L1','L2','L3','N','PE']) phase.add(new Option(value||'Фаза —',value));
        phase.value=link.phase||'';
        phase.onchange=()=>commit(p=>M.editLink(p,link.id,{phase:phase.value||undefined}));
        const route=routeById.get(link.id);
        const manual=html('button',link.via?.length?'Добавить точку':'Ручная трасса');
        manual.onclick=()=>beginRoute(link.id);
        const reset=html('button','Авто');
        reset.onclick=()=>{addingVia=false;commit(p=>M.editLink(p,link.id,{via:[]}),'Автоматическая трасса восстановлена.');};
        const del=html('button','Удалить');
        del.onclick=()=>commit(p=>M.disconnect(p,link.id));
        const section=html('input');
        section.type='number';section.step='any';section.min='0.14';section.max='300';
        section.placeholder='мм²';section.value=link.section??'';
        section.setAttribute('aria-label','Сечение '+link.tag+', мм²');
        section.onchange=()=>{
          if(!section.reportValidity())return;
          commit(p=>M.editLink(p,link.id,{section:section.value===''?undefined:section.valueAsNumber}));
        };
        const conductor=html('select');
        conductor.setAttribute('aria-label','Тип жилы '+link.tag);
        conductor.add(new Option('Тип жилы —',''));
        conductor.add(new Option('Жёсткая','rigid'));
        conductor.add(new Option('Гибкая','flexible'));
        conductor.value=link.conductor||'';
        conductor.onchange=()=>commit(p=>M.editLink(p,link.id,{conductor:conductor.value||undefined}));
        const material=html('select');
        material.setAttribute('aria-label','Материал жилы '+link.tag);
        material.add(new Option('Медь','copper'));material.add(new Option('Алюминий','aluminium'));
        material.value=link.material||'copper';
        material.onchange=()=>commit(p=>M.editLink(p,link.id,{material:material.value}));
        const lug=html('select');
        lug.setAttribute('aria-label','Наконечник '+link.tag);
        for(const [key,label] of Object.entries(M.wireLugs)) lug.add(new Option(label,key));
        lug.value=link.lug||'none';
        lug.onchange=()=>commit(p=>M.editLink(p,link.id,{lug:lug.value}));
        const cores=html('select');
        cores.setAttribute('aria-label','Проводников в клемме '+link.tag);
        for(let count=1;count<=5;count++) cores.add(new Option(count+' в клемме',String(count)));
        cores.value=String(link.cores||1);
        cores.onchange=()=>commit(p=>M.editLink(p,link.id,{cores:Number(cores.value)}));
        row.append(input,html('span',describeEndpoint(link.a)+' ↔ '+describeEndpoint(link.b)+
          (route.crosses.length?' · пересечение корпусов: '+route.crosses.join(', '):'')+
          (route.collides.length?' · наложение трасс: '+route.collides.join(', '):'')),phase,color,conductor,material,lug,cores,section,manual,reset,del);
        return row;
      }));
      if(!p.links.length) q('links').append(html('p','Соединений пока нет.','fine'));
      const check=R.inspect(p, routes());
      q('wire-check').textContent=R.checkText(check.check);
      q('check').replaceChildren(...check.rows.map((r,i)=>html('p',`Рейка ${i+1}: ${r.used}/${r.size} мест, резерв ${r.free}.`,'fine')),
        html('p',`Трассы с пересечением корпусов: ${check.interference.length}. Проводов с найденными наложениями: ${check.collisions.length}. ${R.checkText(check.check)}. Условных соединений: ${check.schematicPins}.`,'fine'),
        html('p',p.supply===undefined?'Сеть не указана: проверка фаз не выполняется.':'Сеть: '+(M.supplyNames[p.supply]||p.supply),'fine'),
        html('p','Фазы: '+M.phaseSummary(p).filter(item=>item.phase).map(item=>item.label+' — аппаратов '+item.devices+', проводников '+item.links).join('; '),'fine'),
        ...M.phaseWarnings(p).map(message=>html('p','⚠ '+message,'fine')),
        ...M.inletChecks(p).map(item=>html('p',(item.pass?'✓ ':'⚠ ')+item.message,'fine')));
      draw();
      if (typeof StudioDesigner !== 'undefined') StudioDesigner.update(root, p);
    }

    function renderWiresPanel() {
      const select = q('wire-group-form').elements.tags;
      const current = new Set([...select.selectedOptions].map(option => option.value));
      select.replaceChildren();
      for (const link of project().links) {
        const option = document.createElement('option');
        option.value = link.id;
        option.textContent = link.tag + (link.section ? ' · ' + link.section + ' мм²' : '');
        if (current.has(link.id)) option.selected = true;
        select.append(option);
      }
      fillWireForm();
    }
    function selectPort(endpoint) {
      if(!portStart){portStart=endpoint;status('Выберите второй порт.');draw();return;}
      const start=portStart;
      portStart=undefined;
      commit(p=>M.connect(p,newId(),start,endpoint),'Создана автоматическая трасса.');
      draw();
    }
    function beginRoute(id) {
      action('wiring').click();
      wireId=id; addingVia=true;
      canvas.scrollIntoView({block:'nearest'});
      status('Щёлкните на холсте, чтобы добавить точку. Повторите для дополнительных точек. Esc завершает.');
      draw();
    }
    // Статус данных: импортированная позиция не выдаётся за паспорт производителя.
    function partDataStatus(part,full) {
      if (part.status==='template') return full?'Шаблон':'условный';
      if (part.status==='rounded') return full?'Округлено':'округлено';
      if (part.status==='imported') return full?(part.paramsConfirmed?'Параметры заполнены':'Каталог, нет паспорта'):'каталог';
      if (part.status==='user') return full?'Своё оборудование':'своё';
      return full?'Данные производителя':'';
    }
    // Библиотека оборудования: карточки с категориями, избранным и недавними.
    let partCat='all', partTab='all';
    const favKey='reika-library-favorites-v1', recentKey='reika-library-recent-v1';
    const readList=key=>{try{const list=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(list)?list:[];}catch{return[];}};
    const favs=new Set(readList(favKey));
    let recents=readList(recentKey);
    const rememberPart=id=>{
      recents=[id,...recents.filter(item=>item!==id)].slice(0,24);
      try{localStorage.setItem(recentKey,JSON.stringify(recents));}catch{}
    };
    const partCategory=part=>part.kind==='rcbo'?'rcd':(part.kind||'other');
    function partIcon(part) {
      const icon=svg('svg',{viewBox:'0 0 44 44','aria-hidden':'true'});
      const fill={breaker:'#e3eff2',rcd:'#e4f2e8',rcbo:'#e4f2e8',contactor:'#f6ecd6',relay:'#f6ecd6',meter:'#e9e8f5',terminal:'#e6efe1',busbar:'#f5e7cd'}[part.kind]||'#e8eef1';
      icon.append(svg('rect',{x:'8',y:'5',width:'28',height:'34',rx:'3',fill,stroke:'#7d949e','stroke-width':'1.2'}));
      const bars=Math.min(4,Math.max(1,Number(part.width)||1));
      for(let index=0;index<bars;index++)icon.append(svg('line',{x1:String(13+index*6),x2:String(13+index*6),y1:'10',y2:'34',stroke:'#55707c','stroke-width':'2'}));
      icon.append(svg('line',{x1:'12',y1:'22',x2:'32',y2:'22',stroke:'#0b7c86','stroke-width':'2.4'}));
      return icon;
    }
    function listParts() {
      const needle=q('filter').value.toLowerCase().trim();
      const brand=q('brand').value;
      let matches=Object.entries(M.catalog.devices).filter(([,p])=>
        (!brand||p.brand===brand)&&(partCat==='all'||partCategory(p)===partCat)&&
        [p.name,p.brand,p.sku,p.kind,p.series,p.rating].join(' ').toLowerCase().includes(needle));
      if(partTab==='fav') matches=matches.filter(([id])=>favs.has(id));
      if(partTab==='recent') matches.sort((a,b)=>{const ia=recents.indexOf(a[0]),ib=recents.indexOf(b[0]);return (ia<0?999:ia)-(ib<0?999:ib);});
      else matches.sort((a,b)=>{const rank=p=>p.status==='documented'&&p.sku?0:p.status==='imported'?1:2;
        return rank(a[1])-rank(b[1])||String(a[1].name).localeCompare(String(b[1].name),'ru');});
      const size=20;
      if(partPage*size>=matches.length)partPage=0;
      q('parts').replaceChildren(...matches.slice(partPage*size,(partPage+1)*size).map(([id,part])=>{
        const card=html('article',undefined,'ep-card');
        card.draggable=true;
        card.dataset.part=id;
        const add=html('button','＋','add');
        add.type='button';add.title='Добавить на свободное место';
        add.setAttribute('aria-label','Добавить '+part.name);
        add.onclick=event=>{event.stopPropagation();const uid=newId();commit(p=>M.add(p,id,uid));rememberPart(id);};
        const star=html('button',favs.has(id)?'★':'☆','star');
        star.type='button';star.title='Избранное';star.setAttribute('aria-pressed',String(favs.has(id)));
        star.onclick=event=>{event.stopPropagation();if(favs.has(id))favs.delete(id);else favs.add(id);
          try{localStorage.setItem(favKey,JSON.stringify([...favs]));}catch{}
          listParts();};
        const thumb=html('div',undefined,'thumb');thumb.append(partIcon(part));
        const info=html('div');info.style.minWidth='0';
        const tagline=html('div',undefined,'tagline');
        const status=partDataStatus(part);
        if(status){const tag=html('span',status,'ep-tag '+(part.status==='documented'?'ok':'warn'));tagline.append(tag);}
        tagline.append(html('span',(part.width||1)+' мод.','ep-tag'));
        info.append(html('div',part.name,'title'),html('div',[part.brand,part.sku].filter(Boolean).join(' · ')||'—','meta'),
          html('div',[part.rating,part.series].filter(Boolean).join(' · ')||'','meta'),tagline);
        const actions=html('div',undefined,'actions');actions.append(add,star);
        card.append(thumb,info,actions);
        card.title=[part.name,part.brand,part.sku,part.rating].filter(Boolean).join(' · ');
        card.ondragstart=e=>{e.dataTransfer.setData('application/x-rail-part',id);e.dataTransfer.effectAllowed='copy';};
        card.ondblclick=()=>{commit(p=>M.add(p,id,newId()));rememberPart(id);};
        return card;
      }));
      if(!matches.length)q('parts').replaceChildren(html('p',partTab==='fav'?'В избранном пока пусто — отметьте аппарат звездой.':'Ничего не найдено. Уточните запрос или категорию.','fine'));
      const previous=html('button','←'),next=html('button','→');
      previous.type='button';next.type='button';
      previous.setAttribute('aria-label','Предыдущие аппараты');next.setAttribute('aria-label','Следующие аппараты');
      previous.disabled=partPage===0;next.disabled=(partPage+1)*size>=matches.length;
      previous.onclick=()=>{partPage--;listParts();q('parts').scrollTop=0;};
      next.onclick=()=>{partPage++;listParts();q('parts').scrollTop=0;};
      q('part-pages').replaceChildren(previous,html('small',matches.length?Math.min(partPage*size+1,matches.length)+'–'+Math.min((partPage+1)*size,matches.length)+' из '+matches.length:'0 позиций',),next);
    }
    for(const chip of root.querySelectorAll('[data-cat]')) chip.onclick=()=>{
      partCat=chip.dataset.cat;partPage=0;
      for(const other of root.querySelectorAll('[data-cat]'))other.setAttribute('aria-pressed',String(other===chip));
      listParts();
    };
    for(const tab of root.querySelectorAll('[data-lib-tab]')) tab.onclick=()=>{
      partTab=tab.dataset.libTab;partPage=0;
      for(const other of root.querySelectorAll('[data-lib-tab]'))other.setAttribute('aria-pressed',String(other===tab));
      listParts();
    };

    for(const [key,value] of Object.entries(M.catalog.enclosures)) q('project').elements.enclosure.add(new Option(value.name,key));
    for(const brand of [...new Set(Object.values(M.catalog.devices).map(p=>p.brand).filter(Boolean))].sort()){
      q('brand').add(new Option(brand,brand));
    }

    // Позиции, которые владелец добавил в панели администрирования, показываются в
    // редакторе без правки кода: ключ совпадает с ключом на сайте (plat-<id>).
    const platformPartKey = item => 'plat-'+String(item.id).replace(/[^a-z0-9-]/gi,'').slice(0,40);
    const platformPart = item => {
      const prefix={breaker:'QF',rcd:'QD',rcbo:'QFD',distributionBlock:'XD',accessory:'XA'}[item.kind]||'Q';
      return {name:item.name,brand:item.brand||'Каталог',sku:item.sku,kind:item.kind,
        width:Math.max(1,Number(item.width)||1),prefix,
        color:item.kind==='accessory'?'gray':item.kind==='breaker'?'blue':'teal',
        rating:item.rating||'',widthMm:null,source:item.source||'',category:'Каталог платформы',
        status:item.status,calcAllowed:!!item.calcAllowed,pins:['P1','P2'],pinStatus:'schematic',
        imported:item.status!=='documented',passportConfirmed:item.status==='documented',platformId:item.id};
    };
    async function loadPlatformCatalog(){
      if(window.REIKA_STATIC===true||!/^https?:$/.test(location.protocol))return;
      try{
        const response=await fetch('/api/catalog',{credentials:'same-origin'});
        if(!response.ok)return;
        const data=await response.json();
        const items=Array.isArray(data.items)?data.items:[];
        let added=0;
        for(const item of items){
          const key=platformPartKey(item);
          if(M.catalog.devices[key])continue;
          M.catalog.devices[key]=platformPart(item);
          added+=1;
        }
        if(!added)return;
        const known=new Set([...q('brand').options].map(option=>option.value));
        for(const brand of [...new Set(items.map(item=>item.brand).filter(Boolean))].sort()){
          if(!known.has(brand)) q('brand').add(new Option(brand,brand));
        }
        catalogReady=false;partPage=0;listParts();
        status('Из каталога платформы добавлено позиций: '+added+'.');
      }catch{}
    }
    loadPlatformCatalog();
    q('filter').oninput=()=>{
      // Поиск идёт по всему каталогу: скрытая категория не должна давать пустую выдачу.
      if(q('filter').value.trim()&&partCat!=='all'){
        partCat='all';
        for(const chip of root.querySelectorAll('[data-cat]'))chip.setAttribute('aria-pressed',String(chip.dataset.cat==='all'));
      }
      partPage=0;listParts();
    };
    q('brand').onchange=()=>{partPage=0;listParts();};
    const filterBox=root.querySelector('.ep-lib-search');
    if(filterBox)filterBox.addEventListener('click',()=>q('filter').focus());
    q('project').elements.enclosure.onchange=e=>{
      q('project').elements.rows.disabled=!!e.target.value;
      if(e.target.value) q('project').elements.rows.value=M.catalog.enclosures[e.target.value].rows.join(', ');
    };
    q('project').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      const enclosure=f.enclosure.value||null;
      const supply=f.supply.value?Number(f.supply.value):undefined;
      commit(p=>{
        const next={...p,title:f.title.value,supply,enclosure,rows:enclosure?M.catalog.enclosures[enclosure].rows:f.rows.value.split(',').map(Number)};
        // При смене сети число жил ввода приводится к системе заземления.
        if(supply!==undefined&&Array.isArray(p.inlets)){
          next.inlets=p.inlets.map(inlet=>{
            const required=M.earthing[inlet.system].cores[supply];
            return {...inlet,cable:{...inlet.cable,cores:required.length},
              connections:(inlet.connections||[]).filter(item=>required.includes(item.core))};
          });
          next.inlet=undefined;
        }
        return M.validate(next);
      });
    };
    q('comb-toggle').onchange=e=>{
      const d=project().devices.find(item=>item.id===selected);
      if (options.readonly||!d||!M.supportsCombPlan(M.catalog.devices[d.part])) return;
      const enabled=e.currentTarget.checked;
      commit(p=>M.editDevice(p,d.id,{combPlanned:enabled}),
        enabled?'Гребёнка отмечена на компоновке. Электрические связи не изменены.':'Отметка гребёнки снята.');
    };
    q('device').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      commit(p=>M.editDevice(p,selected,{tag:f.tag.value,label:f.label.value,row:Number(f.row.value)-1,slot:Number(f.slot.value)-1,
        phase:f.phase.value||undefined}));
    };
    q('link').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      commit(p=>M.connect(p,newId(),JSON.parse(f.a.value),JSON.parse(f.b.value)));
    };
    action('remove').onclick=()=>commit(p=>M.remove(p,selected));
    const kindLabels={breaker:'Автомат',rcd:'УЗО',rcbo:'Дифавтомат',contactor:'Контактор',relay:'Реле',meter:'Счётчик',busbar:'Шина',terminal:'Клеммник'};
    const poleCount=part=>Number(/(\d)\s*P/.exec(part.rating||'')?.[1]||(part.kind==='breaker'?part.width:0));
    const ampCount=part=>Number(/[CBRD](\d+)/.exec(part.rating||'')?.[1]||0);
    const catalogEntries=()=>Object.entries(M.catalog.devices).map(([key,part])=>({key,part}));
    let catalogReady=false;
    function prepareCatalog(){
      if(catalogReady)return;
      catalogReady=true;
      const form=q('catalog').querySelector('form'), entries=catalogEntries();
      const fill=(select,label,values)=>{select.replaceChildren(new Option(label,''),...values.map(v=>new Option(String(v[0]),String(v[1]))));};
      fill(form.elements.brand,'Все производители',[...new Set(entries.map(e=>e.part.brand).filter(Boolean))].sort().map(v=>[v,v]));
      fill(form.elements.kind,'Все типы',Object.entries(kindLabels));
      fill(form.elements.poles,'Все полюса',[1,2,3,4].map(v=>[v+'P',v]));
      fill(form.elements.current,'Любой ток',[...new Set(entries.map(e=>ampCount(e.part)).filter(Boolean))].sort((a,b)=>a-b).map(v=>[v+' А',v]));
      for(const field of ['brand','kind','poles','current'])form.elements[field].onchange=renderCatalog;
      form.elements.query.oninput=renderCatalog;
    }
    function renderCatalog(){
      const form=q('catalog').querySelector('form'), f=form.elements;
      const query=f.query.value.trim().toLowerCase();
      const rows=catalogEntries().filter(({part})=>
        (!f.brand.value||part.brand===f.brand.value)&&(!f.kind.value||part.kind===f.kind.value)&&
        (!f.poles.value||String(poleCount(part))===f.poles.value)&&
        (!f.current.value||part.rating&&new RegExp('(?:^|[^\\d])'+f.current.value+'(?:[^\\d]|$)').test(part.rating))&&
        (!query||[part.name,part.sku,part.brand,part.rating,part.series].filter(Boolean).join(' ').toLowerCase().includes(query)));
      q('catalog-count').textContent='Найдено: '+rows.length+'. Показаны первые 60. Условные шаблоны помечены отдельно.';
      q('catalog-rows').replaceChildren(...rows.slice(0,60).map(({key,part})=>{
        const tr=html('tr'), add=html('button','Добавить');
        add.type='button';
        add.onclick=()=>{q('catalog').close();commit(p=>M.add(p,key,newId()),'Аппарат добавлен из каталога.');};
        const cell=html('td');cell.append(add);
        tr.append(...[part.brand||'—',part.name,part.sku||'—',part.rating||'—',part.width,
          partDataStatus(part,true)].map(v=>html('td',v)),cell);
        return tr;
      }));
      if(!rows.length)q('catalog-rows').append(html('tr'));
    }
    action('catalog').onclick=()=>{prepareCatalog();renderCatalog();q('catalog').showModal();};
    // Полный каталог Schneider Electric: отдельное окно, отдельный файл данных.
    const fullCatalogButton=action('full-catalog');
    async function openFullSchneider(){
      if (typeof StudioCatPanel==='undefined'){status('Модуль каталога не загружен.');return;}
      if (fullCatalogButton.disabled) return;
      fullCatalogButton.disabled=true;
      fullCatalogButton.textContent='Загружаю Schneider…';
      status('Загрузка полного каталога Schneider Electric…');
      try {
        await StudioCatPanel.open({
          canOpen:()=>root.isConnected,
          add:key=>{ try { commit(pr=>M.add(pr,key,newId()),'Аппарат добавлен из каталога Schneider Electric.'); }
            catch(error) { status(error.message); } },
          replace:key=>{ try {
            if(!selected) return status('Сначала выберите аппарат на плане или в спецификации.');
            commit(pr=>M.replacePart(pr,selected,key),'Модель заменена. Маркировка сохранена.');
          } catch(error) { status(error.message); } },
          selection:()=>project().devices.find(device=>device.id===selected)||null,
          closed:()=>{ render(); listParts(); },
        });
        if(root.isConnected) status('');
      } catch(error) { if(root.isConnected) status(error.message); }
      finally {
        fullCatalogButton.disabled=false;
        fullCatalogButton.textContent='Полный каталог Schneider';
      }
    }
    fullCatalogButton.onclick=openFullSchneider;
    action('catalog-schneider').onclick=()=>{q('catalog').close();openFullSchneider();};
    const USER_KEY='reika-user-parts';
    function registerUserParts(list){
      let added=0;
      for(const raw of list){
        try { M.catalog.registerUser(raw); added++; } catch(error) { status(error.message); }
      }
      return added;
    }
    try {
      const saved=JSON.parse(localStorage.getItem(USER_KEY)||'[]');
      if(Array.isArray(saved)&&saved.length) registerUserParts(saved);
    } catch {}
    action('catalog-import').onclick=()=>q('user-parts').click();
    q('user-parts').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file) return;
      try {
        const raw=JSON.parse(await file.text());
        const list=Array.isArray(raw)?raw:Array.isArray(raw.devices)?raw.devices:[raw];
        const added=registerUserParts(list);
        const saved=JSON.parse(localStorage.getItem(USER_KEY)||'[]');
        localStorage.setItem(USER_KEY,JSON.stringify([...saved,...list]));
        catalogReady=false;prepareCatalog();renderCatalog();listParts();
        status('Добавлено своего оборудования: '+added+'.');
      } catch(error) { status('Не удалось прочитать файл: '+error.message); }
    };
    q('line-form').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      try {
        commit(pr=>M.addLine(pr,{id:newId(),consumer:f.consumer.value,name:f.name.value,power:f.power.valueAsNumber,
          voltage:f.voltage.valueAsNumber,phases:Number(f.phases.value),length:f.namedItem('length').valueAsNumber,
          cable:{mark:f.mark.value,cores:Number(f.cores.value),section:f.section.valueAsNumber},side:f.side.value,
          ...(f.device.value?{device:f.device.value}:{})}),'Линия добавлена.');
        f.name.value='';
      } catch(error) { status(error.message); }
    };
    q('inlet-form').elements.system.onchange=e=>{
      const p=project(), required=M.earthing[e.target.value].cores[p.supply||230];
      q('inlet-form').elements.cores.value=String(required.length);
    };
    q('inlet-form').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements, p=project();
      const index=(p.inlets||[]).findIndex(item=>item.id===inletId);
      if(index<0) return status('Сначала добавьте ввод питания.');
      const inlet=p.inlets[index];
      try {
        commit(pr=>M.setInlet(pr,{title:f.title.value,side:f.side.value,system:f.system.value,
          cable:{mark:f.mark.value,cores:Number(f.cores.value),section:f.section.valueAsNumber},
          x:f.x.valueAsNumber,y:f.y.valueAsNumber,connections:inlet.connections||[]},index),'Параметры ввода обновлены.');
      } catch(error) { status(error.message); }
    };
    action('inlet-auto').onclick=()=>{
      try {
        const p=project(), index=(p.inlets||[]).findIndex(item=>item.id===inletId);
        const inlet=p.inlets[index];
        const target=M.inletTarget(p), cores=M.inletCores(p,inlet);
        const pins=target?M.catalog.devices[target.part].pins.length:0;
        const message=pins<cores.length
          ? 'У вводного аппарата '+target.tag+' клемм меньше, чем жил: подключено '+pins+' из '+cores.length+'.'
          : 'Жилы ввода подключены к вводному аппарату. Проверьте трассы.';
        commit(pr=>M.setInlet(pr,{connections:StudioInlet.autoConnections(pr,inlet)},index),message);
      } catch(error) { status(error.message); }
    };
    action('inlet-add').onclick=()=>{
      try {
        const p=project();
        if(p.supply===undefined) return action('inlet-supply').click();
        const before=(p.inlets||[]).length;
        commit(pr=>M.addInlet(pr),'Добавлен резервный ввод питания.');
        const next=(project().inlets||[])[before];
        if(next) inletId=next.id;
        render();
      } catch(error) { status(error.message); }
    };
    action('inlet-supply').onclick=()=>commit(pr=>M.validate({...pr,supply:230}),'Сеть 230 В и ввод питания добавлены.');
    q('board').onchange=e=>{
      try{ commit(pr=>M.switchBoard(pr,e.target.value),'Открыт щит «'+M.boardOf(project(),e.target.value).title+'».'); fit(); }
      catch(error){ status(error.message); }
    };
    action('board-add').onclick=()=>commit(pr=>M.addBoard(pr),'Щит добавлен. Укажите его название и размеры.');
    action('board-dup').onclick=()=>commit(pr=>M.duplicateBoard(pr),'Щит продублирован вместе с аппаратами и связями.');
    action('board-edit').onclick=()=>{
      q('board-panel').open=true;
      q('board-form').elements.title.focus();
      status('Меняются название, обозначение и место установки открытого щита.');
    };
    action('board-del').onclick=()=>{
      const p=project();
      if(M.allBoards(p).length<2) return status('В проекте остался один щит. Удалять его нельзя.');
      if(!confirm('Удалить щит «'+p.title+'» вместе с его аппаратами и связями?')) return;
      commit(pr=>M.removeBoard(pr,pr.id),'Щит удалён.');
      fit();
    };
    action('board-connect').onclick=()=>{
      q('boardlinks-panel').open=true;
      q('boardlink-form')._clearEdit?.();
      fillBoardLinkForm();
      q('boardlink-form').elements.fromDevice.focus();
      status('Выберите аппараты и клеммы двух щитов, затем задайте кабель.');
    };
    action('boards').onclick=()=>{
      mode='boards';addingVia=false;portStart=undefined;pendingCore=undefined;
      canvas.hidden=false;q('hint').hidden=false;q('records').classList.remove('focused');
      q('hint').textContent='Общий вид: перетащите корпус щита, щёлкните по нему, чтобы открыть детали.';
      for(const key of ['layout','wiring','diagram','spec']) action(key).setAttribute('aria-pressed','false');
      action('boards').setAttribute('aria-pressed','true');
      action('scheme').setAttribute('aria-pressed','false');
      fit();
    };
    function renderFullChart() {
      const rows = SEL.project(project()).rows;
      const allowed = new Set([...q('sel-toggles').querySelectorAll('input:checked')].map(input => input.value));
      const visible = rows.filter(row => allowed.size === 0 || allowed.has(row.link.tag));
      q('sel-full').innerHTML = visible.length
        ? SEL.chartSvg(visible, {width:1200, height:620})
        : '<p class="fine">Выберите хотя бы одну пару аппаратов.</p>';
      q('sel-toggles').dataset.rows = JSON.stringify(visible.map(row => row.link.tag));
    }
    action('sel-full').onclick=()=>{
      const rows = SEL.project(project()).rows;
      const holder = q('sel-toggles');
      holder.replaceChildren();
      for (const row of rows) {
        const label = document.createElement('label');
        label.className = 'mount-check';
        const box = document.createElement('input');
        box.type = 'checkbox'; box.value = row.link.tag; box.checked = true;
        box.onchange = renderFullChart;
        label.append(box, document.createTextNode(' ' + row.link.tag + ' · ' + (row.up?.amps || '—') + '/' + (row.down?.amps || '—') + ' А'));
        holder.append(label);
      }
      renderFullChart();
      q('sel-dialog').showModal();
    };
    action('sel-close').onclick=()=>q('sel-dialog').close();
    action('sel-svg').onclick=()=>{
      const svg = q('sel-full').querySelector('svg');
      if (!svg) { status('Нет графика для выгрузки.'); return; }
      const body = '<?xml version="1.0" encoding="UTF-8"?>\n' + svg.outerHTML;
      download('reika-selectivity.svg', body, 'image/svg+xml');
    };
    action('mount').onclick=()=>{
      if (typeof StudioMountView==='undefined'){status('Модуль компоновки не загружен.');return;}
      StudioMountView.open(project(),{boardId:project().id,
        onChange:next=>{ try{ commit(()=>next,'Физическая компоновка обновлена.'); }catch(error){ status(error.message); } }});
    };
    action('overlap-scheme').onclick=()=>{
      if (typeof StudioOverlap==='undefined'){status('Модуль проверки наложений не загружен.');return;}
      try{
        const result=StudioOverlap.solve(project());
        if(result.actions.length){
          commit(()=>result.board,'Проверка схемы: '+result.actions.join(' '));
        } else {
          status(result.fixed?'Критичных наложений нет. Предупреждений: '+result.report.counts.warning+'. '+result.report.text:'Остались замечания: '
            +result.report.issues.filter(item=>item.level==='critical').slice(0,3).map(item=>item.text).join('; '));
        }
      }catch(error){ status(error.message); }
    };
    action('scheme').onclick=()=>{
      mode='scheme';addingVia=false;portStart=undefined;pendingCore=undefined;
      canvas.hidden=false;q('hint').hidden=false;q('records').classList.remove('focused');
      q('hint').textContent='Полная схема проекта: разверните щит, перетащите аппарат или корпус. Двойной щелчок открывает щит.';
      for(const key of ['layout','wiring','diagram','spec']) action(key).setAttribute('aria-pressed','false');
      action('boards').setAttribute('aria-pressed','false');
      action('scheme').setAttribute('aria-pressed','true');
      fit();
    };
    action('expand-all').onclick=()=>{ collapsedBoards.clear(); if(mode!=='scheme') action('scheme').click(); else fit(); };
    action('collapse-all').onclick=()=>{ collapsedBoards=new Set(M.allBoards(project()).map(board=>board.id)); if(mode!=='scheme') action('scheme').click(); else fit(); };
    action('project-check').onclick=()=>{ q('project-panel').open=true; renderProjectTools(); status('Проверка проекта: см. панель «Проект».'); };
    action('unique-tags').onclick=()=>{
      const before=M.tagConflicts(project()).length;
      try{ commit(pr=>M.uniqueTags(pr),before?'Повторные обозначения переименованы.':'Повторных обозначений не было.'); }
      catch(error){ status(error.message); }
    };
    action('jump').onclick=()=>{
      const value=q('jump').value; if(!value) return;
      const [boardId,deviceId]=value.split('|');
      try{
        let next=project();
        if(boardId!==next.id) next=M.switchBoard(next,boardId);
        commit(()=>next,'Открыт щит для выбранного аппарата.');
        selected=deviceId; mode='layout'; action('layout').click(); fit();
        q('device').hidden=false;
      }catch(error){ status(error.message); }
    };
    action('save-copy').onclick=()=>{
      if(!options.projects) return status('Копия сохраняется в локальном режиме.');
      try{
        const copy=StudioStore.duplicate(project(),project().title+' (копия)');
        const entry=StudioStore.save(copy,{});
        projectId=entry.id;
        commit(()=>copy,'Создана копия проекта: '+entry.title);
        renderProjectsPanel(); fit();
      }catch(error){ status(error.message); }
    };
    action('version-list').onclick=()=>{ if(options.history) openHistory(); else status('История версий доступна в локальном режиме и кабинете.'); };
    q('board-form').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      commit(pr=>M.editBoard(pr,pr.id,{title:f.title.value,designation:f.designation.value,location:f.location.value}),
        'Данные щита обновлены.');
    };
    q('boardlink-form').onsubmit=e=>{
      e.preventDefault();
      const form=e.currentTarget, f=form.elements, p=project();
      const cores=readCoreRows();
      try {
        const data={tag:f.tag.value,from:{board:f.fromBoard.value,device:f.fromDevice.value,pin:f.fromPin.value},
          to:{board:f.toBoard.value,device:f.toDevice.value,pin:f.toPin.value},phases:Number(f.phases.value),
          role:f.role.value,
          conditions:{method:f.method.value,ambient:f.ambient.valueAsNumber,
            grouped:f.grouped.valueAsNumber,insulation:f.insulation.value},
          cable:{mark:f.mark.value,cores:Number(f.cores.value),section:f.section.valueAsNumber,
            material:f.material.value,length:f.namedItem('length').valueAsNumber},calcMode:f.calcMode.value,
          ...(cores?{cores}:{})};
        const editing=form.dataset.linkId;
        if(editing){
          form._clearEdit();
          commit(pr=>M.editBoardLink(pr,editing,data),'Кабель обновлён. Жилы и концы сохранены.');
        }else{
          commit(pr=>M.connectBoards(pr,{id:newId(),...data}),'Щиты соединены. Сечение и падение напряжения посчитаны.');
          const used=new Set((project().boardLinks||[]).map(item=>item.tag));
          let number=used.size+1;
          while(used.has('К'+number))number++;
          f.tag.value='К'+number;
        }
      } catch(error) { status(error.message); }
    };
    action('undo').onclick=()=>{history=M.undo(history);status('Действие отменено.');render();};
    action('redo').onclick=()=>{history=M.redo(history);status('Действие повторено.');render();};
    action('save').onclick=store;
    // Отдельная кнопка «Экспорт»: выбор результата в одном окне, без вложенных меню.
    action('export').onclick=()=>{ exportDialog.showModal(); };
    const clickAct=name=>{ const button=root.querySelector('[data-act="'+name+'"]'); if(button)button.click(); };
    exportDialog.addEventListener('click',e=>{
      const button=e.target.closest('[data-export]');
      if(!button) return;
      const kind=button.dataset.export;
      exportDialog.close();
      if(kind==='full'){
        clickAct('pdf-full');
        setTimeout(()=>clickAct('xlsx'),900);
        setTimeout(()=>clickAct('json'),1400);
        status('Полный комплект: PDF проекта, XLSX и JSON.');
        return;
      }
      if(kind==='spec-xlsx'){ clickAct('xlsx'); status('Спецификация выгружена в XLSX.'); return; }
      if(kind==='diagram'){
        action('diagram').click();
        setTimeout(()=>clickAct('svg'),400);
        status('Однолинейная схема выгружена в SVG.');
        return;
      }
      if(kind==='labels'){
        const tab=root.querySelector('[data-tab="labels"]');
        if(tab)tab.click(); else status('Панель маркировки доступна в рабочем пространстве.');
        return;
      }
      clickAct(kind);
    });
    action('history-menu').ontoggle=()=>{if(action('history-menu').open)openHistory();};
    action('share-menu').ontoggle=()=>{if(action('share-menu').open)openShare();};
    q('engineering').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements, out=q('engineering-result');
      const number=new Intl.NumberFormat('ru',{maximumSignificantDigits:4});
      // namedItem обязателен: у поля «length» есть одноимённое свойство коллекции.
      const field=name=>f.namedItem(name).valueAsNumber;
      try {
        const phases=Number(f.namedItem('phases').value), voltage=field('voltage');
        const load=StudioCalc.current({power:field('power'),voltage,cosPhi:field('cos'),phases});
        const drop=StudioCalc.voltageDrop({current:load.amperes,length:field('length'),
          section:field('section'),voltage,phases,conductor:f.namedItem('conductor').value});
        const check=StudioCalc.breaker({designCurrent:load.amperes,rating:field('rating'),
          cableAmpacity:field('ampacity'),dropPercent:drop.percent});
        out.textContent=[load.formula+' = '+number.format(load.amperes)+' А',
          drop.formula+' = '+number.format(drop.volts)+' В ('+number.format(drop.percent)+' %)',
          ...check.checks.map(item=>(item.pass?'✓ ':'✕ ')+item.name+' — '+item.detail),
          check.ok?'Предварительная проверка пройдена.':'Есть невыполненные условия.',
          'Не является нормативным расчётом.'].join('\n');
      } catch(error) { out.textContent=error.message; }
    };
    q('design').onsubmit=e=>{
      e.preventDefault();
      try {
        planned=R.design(e.currentTarget.elements.brief.value);
        q('design-preview').textContent=[...planned.notes,
          'Состав: '+planned.items.map(item=>item.quantity+' × '+M.catalog.devices[item.part].name).join(', ')].join('\n');
        action('apply-design').hidden=false;
      } catch(error) {
        planned=undefined;
        action('apply-design').hidden=true;
        q('design-preview').textContent=error.message;
      }
    };
    action('apply-design').onclick=()=>{
      if(!planned) return;
      commit(p=>R.applyDesign(p,planned,newId),'Размещён предварительный проект. Соединения не добавлены.');
      planned=undefined;
      action('apply-design').hidden=true;
      q('design-preview').textContent='';
    };
    action('json').onclick=()=>download('reika.json',JSON.stringify(project(),null,2),'application/json');
    action('csv').onclick=()=>{
      const p=project();
      // Та же спецификация, что в PDF и XLSX: аппараты, вводы, монтажные изделия и перемычки.
      const mountings=StudioExports.internals.mountingItems(p);
      download('reika.csv',csv([['Проверка','Значение'],['Статус документа',M.documentStatus(p)],
        ['Замечания по защитному проводнику',M.protectiveFaults(p).map(f=>f.boardTitle+' · '+f.tag+' · '+f.pin+' ('+f.core+')').join('; ')],
        [],['Щит','Маркировка','Аппарат','Производитель','Артикул','Модулей','Количество','Место установки','Статус данных','Источник'],
        ...M.allBoards(p).flatMap(board=>M.bom(board).map(item=>[board.designation,item.tags.join(', '),item.name,item.brand,item.sku,item.width,item.quantity,'','',item.source])),
        ...(p.inlets||(p.inlet?[p.inlet]:[])).map(inlet=>[board0(p),inlet.title,'Кабель '+inlet.cable.mark+' '+inlet.cable.cores+'×'+String(inlet.cable.section).replace('.',',')+' мм² · '+inlet.system,'','','','1','','Задание проектировщика','Параметры ввода в проекте']),
        ...mountings.map(item=>[item.board,item.tags,item.name,item.brand,item.sku,'',item.quantity,item.places,item.type==='bridge'?'Перемычка':(item.brand?'Данные производителя':'Типоразмер по IEC'),item.source])]),'text/csv;charset=utf-8');
    };
    const board0=p=>M.allBoards(p)[0]?.designation||'';
    action('schedule-csv').onclick=()=>{
      if (typeof StudioDuctRoute==='undefined'){status('Модуль трассировки не загружен.');return;}
      try{
        const p=project(), board=M.boardOf(p,p.id)||p;
        const result=StudioDuctRoute.routeAll(board,{});
        const rows=StudioDuctRoute.schedule(board,result,board.wireOptions||{marginPercent:10,reserveMm:150});
        download('reika-schedule.csv',csv([['Маркировка','Марка','Сечение, мм²','Цвет','Фаза',
          'Откуда','Контакт','Куда','Контакт','Трасса, мм','С запасом, м','Класс','Зафиксирован'],
          ...rows.map(row=>[row.tag,row.mark,row.section??'',row.color,row.phase,
            row.from,row.fromPin,row.to,row.toPin,row.routeMm,row.totalM,row.klass,row.locked?'да':'нет'])]),
          'text/csv;charset=utf-8');
        status('Ведомость проводов: '+rows.length+' строк, длина по трассам и технологический запас 10 %. Непроложенных: '+result.unresolved.length+'.');
      }catch(error){ status(error.message); }
    };
    action('wire-csv').onclick=()=>{
      const p=project(), tags=new Map(p.devices.map(d=>[d.id,d.tag]));
      const endpoint=({device,pin})=>tags.get(device)+' · '+pin;
      const report=routes();
      const status=R.checkText(report.check);
      const inletRows=(p.inlets||(p.inlet?[p.inlet]:[])).flatMap(inlet=>M.inletCores(p,inlet).map(core=>{
        const connection=(inlet.connections||[]).find(item=>item.core===core.name);
        return [inlet.title+' · '+core.label,'Кабель ввода · '+inlet.cable.mark,
          connection?endpoint({device:connection.device,pin:connection.pin}):'Не подключена',core.name,'—','Ввод питания · '+(core.manual?'ручное сечение':'автосечение'),core.section];
      }));
      download('reika-wires.csv',csv([['Маркировка','Откуда','Куда','Фаза','Найденные наложения','Статус проверки','Сечение, мм²'],
        ...inletRows,
        ...(report.length?report.map(l=>[l.tag,endpoint(l.a),endpoint(l.b),l.phase??'',l.collides.join(', '),status,l.section??'']):[['','','','',status]])]),'text/csv;charset=utf-8');
    };
    action('print').onclick=()=>window.print();
    action('pdf').onclick=async()=>{
      action('pdf').disabled=true;
      try {
        const fonts=await loadFonts();
        download('reika.pdf',StudioExports.pdf(project(),
          {routes:routes(),diagram:mode==='diagram',...(fonts?{fonts}:{})}),'application/pdf');
        if(!fonts) status('PDF без встроенного шрифта: кириллица может не отобразиться.');
      } catch(error) { status(error.message); }
      finally { action('pdf').disabled=false; }
    };
    action('pdf-full').onclick=async()=>{
      action('pdf-full').disabled=true;
      try{
        const fonts=await loadFonts();
        const format=q('format').value;
        download('reika-project-'+format+'.pdf',StudioDocs.pdf(project(),
          {format,routes:routes(),...(fonts?{fonts}:{})}),'application/pdf');
        status('Комплект PDF на листах '+format+' сформирован: схема, компоновки, журналы, спецификации, расчёты и проверки.');
      }catch(error){ status(error.message); }
      finally{ action('pdf-full').disabled=false; }
    };
    action('pdf-preview').onclick=async()=>{
      action('pdf-preview').disabled=true;
      try{
        const fonts=await loadFonts();
        const format=q('format').value;
        const data=StudioDocs.pdf(project(),{format,routes:routes(),...(fonts?{fonts}:{})});
        const url=URL.createObjectURL(new Blob([data],{type:'application/pdf'}));
        window.open(url,'reika-pdf-preview');
        status('Предварительный просмотр PDF открыт в новой вкладке. Файл не скачан.');
        setTimeout(()=>URL.revokeObjectURL(url),120000);
      }catch(error){ status(error.message); }
      finally{ action('pdf-preview').disabled=false; }
    };
    action('svg').onclick=()=>{
      if(mode==='diagram'){
        const result=StudioLine.toSvg(project());
        download('reika-diagram.svg',result.xml,'image/svg+xml');
        return;
      }
      const {width,height}=panelSize();
      const svg=V.svgDoc(width,height,canvas.firstElementChild,project().title+' · Эскиз');
      svg.append(V.el('text',{x:58,y:height+15,'font-size':11,fill:'#294358'},'Эскиз · условные порты · не для монтажа'));
      download('reika.svg','<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(svg),'image/svg+xml');
    };
    action('dxf').onclick=()=>download('reika.dxf',StudioExports.dxf(project(),{routes:routes(),diagram:mode==='diagram'}),'application/dxf');
    action('xlsx').onclick=()=>download('reika.xlsx',StudioExports.xlsx(project(),{routes:routes()}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    q('power').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      try{q('power-result').textContent=R.power(f.watts.valueAsNumber,f.count.valueAsNumber,f.other.valueAsNumber)+' Вт · арифметическая оценка';}
      catch(error){q('power-result').textContent=error.message;}
    };
    q('drop').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget.elements;
      const number=new Intl.NumberFormat('ru',{maximumSignificantDigits:5});
      try{
        const result=R.dcDrop(f.current.valueAsNumber,f.resistance.valueAsNumber,f.supply.valueAsNumber);
        q('drop-result').textContent=number.format(result.volts)+' В · '+number.format(result.percent)+' % · расчётная оценка';
      }catch(error){q('drop-result').textContent=error.message;}
    };
    q('proposal').oninput=()=>{proposed=undefined;action('apply-proposal').hidden=true;q('proposal-preview').textContent='';};
    q('proposal').onsubmit=e=>{
      e.preventDefault();
      try{
        proposed=R.proposal(e.currentTarget.elements.brief.value);
        q('proposal-preview').textContent=proposed.map(item=>item.quantity+' × '+M.catalog.devices[item.part].name).join(' · ');
        action('apply-proposal').hidden=false;
      }catch(error){q('proposal-preview').textContent=error.message;}
    };
    action('apply-proposal').onclick=()=>{
      if(!proposed)return;
      const previous=project();
      commit(p=>R.applyProposal(p,proposed,newId),'Аппараты из перечня размещены. Соединения не добавлены.');
      if(project()!==previous){proposed=undefined;action('apply-proposal').hidden=true;q('proposal-preview').textContent='';}
    };
    action('new').onclick=()=>{
      if(!confirm('Создать новый пустой проект? Несохранённые изменения будут потеряны.')) return;
      commit(()=>M.validate({...M.empty('Новый щит'),supply:230}),'Создан новый проект с однофазным вводом питания.');
      pendingCore=undefined;
      fit();
    };
    action('import').onclick=()=>q('file').click();
    q('file').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file) return;
      if(file.size>1048576) return status('Файл проекта слишком большой.');
      try {
        const raw=JSON.parse(await file.text());
        const validate=()=>typeof StudioStore!=='undefined'?StudioStore.unpack(raw):M.validate(raw);
        const input=(raw?.format==='reika-project'||raw?.project)?raw.project:raw;
        const next=typeof StudioCatPanel!=='undefined'
          ? await StudioCatPanel.validateProjectParts(input,validate) : validate();
        if(root.isConnected) {commit(()=>next,'Проект импортирован.');fit();}
      } catch(error) {status(error.message);}
    };
    for(const next of ['layout','wiring','diagram','spec']) action(next).onclick=()=>{
      mode=next;addingVia=false;portStart=undefined;
      // Режим «Спецификация» показывает документы вместо холста.
      canvas.hidden=next==='spec';
      q('hint').hidden=next==='spec';
      q('records').classList.toggle('focused',next==='spec');
      q('hint').textContent=next==='wiring'?'Выберите два порта для соединения. Цвет и ручные точки меняются в журнале.':next==='diagram'?'Эскиз топологии. Символы условны.':'Перетащите аппарат на рейку. Пустая область перемещает холст. Масштаб — колесом или кнопками.';
      for(const key of ['layout','wiring','diagram','spec']) action(key).setAttribute('aria-pressed',String(key===mode));
      if(next==='spec'){q('records').scrollIntoView({block:'start',behavior:'smooth'});return;}
      draw();
      fit();
    };
    function zoomAt(anchor,factor){view=M.zoom(view,anchor,view.k*factor);positionStage();}
    for(const [key,factor] of [['in',1.25],['out',.8]]) action(key).onclick=()=>zoomAt({x:canvas.clientWidth/2,y:canvas.clientHeight/2},factor);
    action('fit').onclick=fit;
    action('fullscreen').onclick=()=>{
      if(document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.().catch(()=>status('Браузер не разрешил полноэкранный режим.'));
    };
    // Выравнивание и групповые действия работают по выделенным аппаратам.
    for(const [act,modeAlign] of [['align-left','left'],['align-center','centerX'],['align-top','top']]){
      const button=action(act); if(!button) continue;
      button.onclick=()=>{
        const ids=[...selectedIds];
        if(ids.length<2) return status('Выделите два аппарата и больше: Shift+щелчок.');
        commit(pr=>M.alignDevices(pr,pr.id,ids,modeAlign),'Аппараты выровнены.');
        render();
      };
    }
    const deleteButton=action('group-delete');
    if(deleteButton) deleteButton.onclick=()=>{
      const ids=[...selectedIds];
      if(!ids.length) return status('Нет выделенных аппаратов.');
      if(!confirm('Удалить аппаратов: '+ids.length+'? Проводники этих аппаратов тоже будут удалены.')) return;
      try{ commit(pr=>ids.reduce((next,id)=>M.remove(next,id),pr),'Удалено аппаратов: '+ids.length+'.'); }
      catch(error){ status(error.message); }
      selected=undefined;selectedIds=new Set();syncSelection();render();
    };
    function syncSelection(){
      const out=q('selection'), tools=q('sel-tools');
      const count=selectedIds.size;
      if(out){ out.hidden=count<2; out.textContent='Выбрано: '+count; }
      if(tools) tools.hidden=count<1;
    }
    canvas.style.setProperty('--ld-font','1');
    q('font').onchange=()=>{
      // Крупный шрифт применяется к однолинейной схеме: на общей схеме подписи щитов уже мелкие.
      const value=mode==='diagram'?q('font').value:'1';
      canvas.style.setProperty('--ld-font',value);draw();
    };
    action('auto-format').onclick=()=>{
      const model=StudioLine.layout(project());
      autoSheet=StudioSheet.bestFormat(model.width, model.height,
        project().sheet?.orientation||'landscape', .5);
      status('Формат листа выбран автоматически: '+autoSheet+'.');
      if(mode==='diagram'||mode==='scheme'){fit();}else{action('diagram').click();}
    };
    if(demo){
      action('animate').hidden=false;
      action('animate').onclick=()=>{
        action('layout').click();
        fit();
        clearTimeout(animationTimer);
        canvas.classList.remove('assembling');
        void canvas.getBoundingClientRect();
        canvas.classList.add('assembling');
        animationTimer=setTimeout(()=>canvas.classList.remove('assembling'),2800);
      };
    }
    canvas.addEventListener('wheel',e=>{e.preventDefault();zoomAt(point(e),Math.exp(-Math.max(-160,Math.min(e.deltaY,160))*.002));},{passive:false});
    const moduleAt=node=>node?.closest?.('.module[data-id]');
    const previewMode=()=>mode==='layout'||mode==='wiring';
    canvas.addEventListener('pointerover',e=>{
      if(previewMode()&&!drag&&e.pointerType!=='touch') setDevicePreview(moduleAt(e.target)||undefined);
    });
    canvas.addEventListener('pointerout',e=>{
      if(previewMode()&&!drag&&e.pointerType!=='touch'&&moduleAt(e.target)===previewItem)
        setDevicePreview(moduleAt(e.relatedTarget)||undefined);
    });
    canvas.addEventListener('pointerleave',()=>setDevicePreview());
    canvas.addEventListener('focusin',e=>{
      if(previewMode()&&!drag&&e.target.matches(':focus-visible'))
        setDevicePreview(moduleAt(e.target)||undefined);
    });
    canvas.addEventListener('focusout',e=>{
      if(moduleAt(e.target)===previewItem) setDevicePreview();
    });
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0) return;
      setDevicePreview();
      // Схема проекта: свернуть щит, перетащить корпус или аппарат.
      const toggle=e.target.closest('[data-ps-toggle]');
      if(toggle&&mode==='scheme'){
        const id=toggle.dataset.psToggle;
        if(collapsedBoards.has(id))collapsedBoards.delete(id);else collapsedBoards.add(id);
        fit();return;
      }
      const psNode=e.target.closest('[data-ps-node]');
      if(psNode&&mode==='scheme'){
        const [boardId,nodeId]=psNode.dataset.psNode.split(':');
        const board=M.boardOf(project(),boardId);
        const node=board?StudioLine.layout(board).nodes.find(item=>item.id===nodeId):null;
        if(node){drag={pointer:e.pointerId,origin:point(e),psNode:node,boardId,start:view,moved:false};selected=nodeId;canvas.setPointerCapture(e.pointerId);return;}
      }
      const psBoard=e.target.closest('[data-ps-board]');
      if(psBoard&&mode==='scheme'){
        const board=M.boardOf(project(),psBoard.dataset.psBoard);
        const item=schemeModel().items.find(entry=>entry.board.id===psBoard.dataset.psBoard);
        if(board&&item){drag={pointer:e.pointerId,origin:point(e),psBoard:board,start:{x:item.x,y:item.y},moved:false};canvas.setPointerCapture(e.pointerId);return;}
      }
      const boardHit=e.target.closest('[data-board-box]');
      if(boardHit&&mode==='scheme'){
        commit(pr=>M.switchBoard(pr,boardHit.dataset.boardBox),'Открыт щит проекта.');
        action('layout').click();return;
      }
      if(boardHit&&mode==='boards'){
        const board=M.boardOf(project(),boardHit.dataset.boardBox);
        drag={pointer:e.pointerId,origin:point(e),board,start:{x:board.position.x,y:board.position.y},moved:false};
        canvas.setPointerCapture(e.pointerId);return;
      }
      const terminal=e.target.closest('[data-port]');
      if(terminal&&!addingVia){selectPort(JSON.parse(terminal.dataset.port));return;}
      // Физические контакты ввода: выбор жилы, затем аппарат на рейке.
      const coreHit=e.target.closest('[data-inlet-core]');
      if(coreHit&&mode!=='diagram'){
        const target=JSON.parse(coreHit.dataset.inletCore);
        // Обратное направление: сначала выбран контакт аппарата — жила ввода становится вторым концом.
        if(portStart){
          const start=portStart;portStart=undefined;
          if(start.device) connectInletCore(target.inlet,target.core,start.device,start.pin);
          else status('Начните с контакта аппарата или клеммы.');
          draw();return;
        }
        if(startInletCore&&startInletCore.inlet!==target.inlet){
          status('Выберите жилу другого ввода: объединять вводы нельзя.');
        }
        startInletCore=target;
        pendingCore=target;inletId=target.inlet;
        status('Контакт '+target.core+' выбран. Щёлкните аппарат на рейке, чтобы подключить жилу.');
        draw();return;
      }
      const inletBlock=e.target.closest('[data-inlet-block]');
      if(inletBlock&&mode!=='diagram'){
        const inlet=project().inlets.find(item=>item.id===inletBlock.dataset.inletBlock);
        const plan=StudioInlet.build(project(),inlet);
        if(plan){drag={pointer:e.pointerId,origin:point(e),inletBlock:plan,moved:false};canvas.setPointerCapture(e.pointerId);return;}
      }
      if(addingVia){
        const p=world(point(e));
        const active=project().links.find(l=>l.id===wireId);
        if(active)commit(pr=>M.editLink(pr,wireId,{via:[...(active.via||[]),{x:Math.round(p.x),y:Math.round(p.y)}]}),'Точка добавлена. Esc завершает.');
        return;
      }
      const path=e.target.closest('[data-wire]');
      if(path){
        wireId=path.dataset.wire;
        selectedIds=new Set();syncSelection();
        q('wires-panel').open=true;
        fillWireForm();
        draw();
        return;
      }

      // Подпись проводника: перетаскивание мышью, замок запрещает сдвиг при экспорте.
      const labelHit=mode==='diagram'?e.target.closest('[data-line-label]'):null;
      if(labelHit){
        const id=labelHit.dataset.lineLabel;
        const layout=StudioLine.layout(project());
        const label=StudioLabels.ofProject(project(),layout).find(item=>item.wireId===id);
        if(label){
          drag={pointer:e.pointerId,origin:point(e),label,moved:false};
          selected=id;canvas.setPointerCapture(e.pointerId);return;
        }
      }

      const lineId=mode==='diagram'?e.target.closest('[data-line-node]')?.dataset.lineNode:null;
      if(lineId){
        const model=StudioLine.layout(project());
        const node=model.nodes.find(item=>item.id===lineId);
        drag={pointer:e.pointerId,origin:point(e),line:node,start:view};
        selected=lineId;render();
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      const id=e.target.closest('[data-id]')?.dataset.id;
      const d=project().devices.find(d=>d.id===id);
      if(d&&mode==='layout'){
        if(e.shiftKey){ if(selectedIds.has(d.id))selectedIds.delete(d.id); else selectedIds.add(d.id); }
        else if(!selectedIds.has(d.id)) selectedIds=new Set([d.id]);
        selected=d.id;syncSelection();render();
      }
      if(pendingCore&&d&&mode!=='diagram'){
        connectInletCore(pendingCore.inlet,pendingCore.core,d.id);
        pendingCore=undefined;
        return;
      }
      const origin=point(e);
      drag={pointer:e.pointerId,origin,start:view,d,offset:d?world(origin).x-xy(d).x:0,width:d?M.catalog.devices[d.part].width:0};
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if(drag?.pointer!==e.pointerId) return;
      const p=point(e),dx=p.x-drag.origin.x,dy=p.y-drag.origin.y;
      if(Math.hypot(dx,dy)>4) drag.moved=true;
      if(drag.psBoard&&drag.moved) {
        const gEl=canvas.querySelector('[data-ps-board="'+drag.psBoard.id+'"]');
        gEl?.setAttribute('transform',`translate(${Math.round(drag.start.x+dx/view.k)} ${Math.round(drag.start.y+dy/view.k)})`);
      } else if(drag.psNode&&drag.moved) {
        drag.delta={x:Math.round(dx/view.k),y:Math.round(dy/view.k)};
      } else if(drag.board&&drag.moved) {
        const gEl=canvas.querySelector('[data-board-box="'+drag.board.id+'"]');
        gEl?.setAttribute('transform',`translate(${Math.round(drag.start.x+dx/view.k)} ${Math.round(drag.start.y+dy/view.k)})`);
      } else if(drag.line&&drag.moved) {
        drag.delta={x:Math.round(dx/view.k),y:Math.round(dy/view.k)};
        const group=canvas.querySelector('[data-line-node="'+drag.line.id+'"]');
        group?.setAttribute('transform',`translate(${drag.delta.x} ${drag.delta.y})`);
      } else if(drag.label&&drag.moved) {
        drag.delta={x:dx/view.k,y:dy/view.k};
        const text=canvas.querySelector('[data-line-label="'+drag.label.wireId+'"]');
        text?.setAttribute('transform',`translate(${drag.delta.x} ${drag.delta.y})`);
      } else if(drag.inletBlock&&drag.moved) {
        const group=canvas.querySelector('[data-inlet-block="'+drag.inletBlock.inlet.id+'"]');
        group?.setAttribute('transform',`translate(${dx/view.k} ${dy/view.k})`);
      } else if(drag.d&&mode==='layout'&&drag.moved) {
        const w=world(p);
        drag.ghost=M.railTarget(w.x-drag.offset,w.y,project().rows);
        draw();
      } else if(!drag.d&&!drag.line) {
        view={...drag.start,x:drag.start.x+dx,y:drag.start.y+dy};
        positionStage();
      }
    };
    canvas.onpointerup=e=>{
      if(drag?.pointer!==e.pointerId) return;
      const current=drag;drag=null;
      if(current.label){
        const delta=current.delta||{x:0,y:0};
        if(Math.hypot(delta.x,delta.y)>2){
          const id=current.label.wireId;
          try {
            commit(pr=>M.moveWireLabel(pr,pr.id,id,{
              dx:Math.round(current.label.dx+delta.x),dy:Math.round(current.label.dy+delta.y)}),
              'Подпись проводника перемещена.');
          } catch(error){ status(error.message); }
        }
        return;
      }
      if(current.psBoard){
        const moved=Math.hypot(point(e).x-current.origin.x,point(e).y-current.origin.y)>4;
        if(moved){
          const x=Math.max(0,Math.round(current.start.x+(point(e).x-current.origin.x)/view.k));
          const y=Math.max(0,Math.round(current.start.y+(point(e).y-current.origin.y)/view.k));
          commit(pr=>M.setBoardPosition(pr,current.psBoard.id,{x,y}),'Положение щита на схеме сохранено.');
        } else {
          commit(pr=>M.switchBoard(pr,current.psBoard.id),'Открыт щит «'+current.psBoard.title+'».');
          action('layout').click();
        }
        return;
      }
      if(current.psNode){
        const delta=current.delta||{x:0,y:0};
        if(delta.x||delta.y){
          const board=M.boardOf(project(),current.boardId);
          const target={x:Math.max(0,Math.round(current.psNode.x+delta.x)),y:Math.max(0,Math.round(current.psNode.y+delta.y))};
          commit(pr=>M.editBoard(pr,current.boardId,{diagram:{...(board.diagram||{}),[current.psNode.id]:target}}),
            'Аппарат перемещён на схеме проекта.');
        } else drawScheme();
        return;
      }
      if(current.board){
        if(current.moved){
          const p=point(e), x=Math.max(0,Math.round(current.start.x+(p.x-current.origin.x)/view.k));
          const y=Math.max(0,Math.round(current.start.y+(p.y-current.origin.y)/view.k));
          commit(pr=>M.moveBoard(pr,current.board.id,{x,y}),'Положение щита на общем поле сохранено.');
        } else {
          commit(pr=>M.switchBoard(pr,current.board.id),'Открыт щит «'+current.board.title+'».');
          action('layout').click();
        }
        return;
      }
      if(current.inletBlock){
        const p=point(e), inlet=current.inletBlock.inlet, block=current.inletBlock.block;
        const x=Math.max(0,Math.round(block.x+(p.x-current.origin.x)/view.k));
        const y=Math.max(0,Math.round(block.y+(p.y-current.origin.y)/view.k));
        if(Math.hypot(p.x-current.origin.x,p.y-current.origin.y)>3){
          const index=(project().inlets||[]).findIndex(item=>item.id===inlet.id);
          commit(pr=>M.setInlet(pr,{x,y},index),'Ввод питания перемещён.');
        }
        render();
        return;
      }
      if(current.line){
        const delta=current.delta||{x:0,y:0};
        if(delta.x||delta.y){
          const target={x:Math.max(0,Math.round(current.line.x+delta.x)),y:Math.max(0,Math.round(current.line.y+delta.y))};
          commit(p=>M.validate({...p,diagram:{...(p.diagram||{}),[current.line.id]:target}}),'Элемент схемы перемещён вручную.');
        }
        render();
        return;
      }
      if(current.d) {
        selected=current.d.id;
        if(current.ghost) commit(p=>M.move(p,selected,current.ghost.row,current.ghost.slot));
        else if(current.moved&&mode==='layout') status('Перетащите аппарат к другой рейке.');
        if(e.pointerType==='touch'&&!current.moved&&mode==='layout'&&matchMedia('(max-width:1000px)').matches) {
          const shell=root.querySelector('.ep-shell');
          shell?.classList.remove('ep-show-left');
          shell?.classList.add('ep-show-right');
        }
        render();
      } else draw();
    };
    canvas.onpointercancel=()=>{drag=null;draw();};
    canvas.ondragover=e=>{if(mode==='layout'&&e.dataTransfer.types.includes('application/x-rail-part'))e.preventDefault();};
    canvas.ondrop=e=>{
      e.preventDefault();
      const id=e.dataTransfer.getData('application/x-rail-part'),w=world(point(e));
      const target=M.railTarget(w.x,w.y,project().rows);
      if(id&&target) commit(p=>M.add(p,id,newId(),target));
      else status('Перетащите аппарат к монтажной рейке.');
    };
    const keys=e=>{
      if(e.key==='Escape'&&(addingVia||portStart)){addingVia=false;portStart=undefined;status('Редактирование трассы завершено.');draw();return;}
      if(!root.isConnected||!(e.ctrlKey||e.metaKey)||e.altKey||e.target.matches('input,textarea,select'))return;
      if(e.key.toLowerCase()==='s'){e.preventDefault();action('save').click();return;}
      if(e.key.toLowerCase()==='z') {e.preventDefault();action(e.shiftKey?'redo':'undo').click();return;}
      if(e.key.toLowerCase()==='c'&&selectedIds.size){
        clipDevices=[...selectedIds];
        status('Аппаратов скопировано: '+clipDevices.length+'. Ctrl+V вставляет копии без проводников.');
        return;
      }
      if(e.key.toLowerCase()==='v'&&clipDevices.length){
        const ids=clipDevices.map(()=>newId());
        try {
          commit(pr=>{
            let next=pr;
            for(let index=0;index<clipDevices.length;index++){
              const source=clipDevices[index];
              if(!next.devices.some(item=>item.id===source)) throw Error('Аппарат-источник удалён: копия невозможна.');
              next=M.duplicateDevice(next,source,()=>ids[index]);
            }
            return next;
          },'Вставлено аппаратов: '+ids.length+'. Проводники нужно проложить заново.');
          selectedIds=new Set(ids); selected=ids.at(-1); syncSelection(); render();
        } catch(error) { status(error.message); }
      }
    };
    document.addEventListener('keydown',keys);
    if(demo) action('save').hidden=true;
    if(options.readonly) {
      action('save').hidden=true;
      action('import').hidden=true;
      action('share-menu').hidden=true;
    }
    else if(location.protocol==='http:'&&location.hostname==='127.0.0.1'&&typeof StudioAssistant!=='undefined') StudioAssistant.mount(root.querySelector('.inspector'),project);
    if (typeof StudioDesigner !== 'undefined') StudioDesigner.panels(root, {project, commit, status, action,
      selected:()=>project().devices.find(d=>d.id===selected)});
    if (typeof StudioDesigner !== 'undefined') StudioDesigner.dedupe?.(root);
    const beforePrint=()=>draw(true), afterPrint=()=>draw();
    const beforeUnload=e=>{if(dirty()){e.preventDefault();e.returnValue='';}};
    window.addEventListener('beforeprint',beforePrint);
    window.addEventListener('afterprint',afterPrint);
    window.addEventListener('beforeunload',beforeUnload);
    const observer=new ResizeObserver(()=>{if(!matchMedia('print').matches)draw();});
    observer.observe(canvas);
    listParts();render();fit();
    if (typeof StudioDesigner !== 'undefined') StudioDesigner.update(root, project());
    // Ссылка на режим: ?view=wiring|diagram|layout|boards|scheme открывает нужный вид сразу.
    const query=new URLSearchParams(location.search);
    if(query.get('catalog')==='schneider' && !options.readonly) openFullSchneider();
    const wanted=query.get('view');
    if(['layout','wiring','diagram','spec','boards','scheme'].includes(wanted))action(wanted).click();
    return {dirty,dispose(){
      clearTimeout(animationTimer);observer.disconnect();document.removeEventListener('keydown',keys);
      window.removeEventListener('beforeprint',beforePrint);window.removeEventListener('afterprint',afterPrint);
      window.removeEventListener('beforeunload',beforeUnload);
    }};
  }
  return {mount};
})();
