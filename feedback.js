'use strict';

// Обратная связь: форма с вложениями, номер обращения, «Мои обращения» и «Что нового».
// На статической сборке GitHub Pages серверных функций нет — форма честно
// сообщает об этом и не имитирует отправку.
const StudioFeedback = (() => {
  const FALLBACK = {files:5, fileMb:25, totalMb:100, enabled:true, guests:false, fab:true,
    text:'Опишите проблему или идею. Ответ появится в личном кабинете.',
    categories:['bug','feature','ui','equipment','catalog','calc','scheme','manual','auth','other'],
    meta:{categories:[], statuses:{}, priorities:{}}};
  let meta = FALLBACK;
  let user = null;
  let fabMounted = false;
  const errors = [];
  const areas = ['Рабочее место', 'Компоновка', 'Провода', 'Нагрузки', 'Наклейки', 'Смета',
    'Сравнение производителей', 'Помощник', 'Документы', 'Шаблоны', 'Каталог', 'Личный кабинет',
    'Мануал', 'Сайт', 'Другое'];

  window.addEventListener('error', event => {
    if (errors.length >= 20) return;
    errors.push({message:String(event.message || '').slice(0, 300), source:String(event.filename || '').slice(-120),
      line:event.lineno || 0, at:new Date().toISOString()});
  });
  window.addEventListener('unhandledrejection', event => {
    if (errors.length >= 20) return;
    errors.push({message:String(event.reason?.message || event.reason || '').slice(0, 300), at:new Date().toISOString()});
  });

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const bytes = value => value >= 1048576 ? (value / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(value / 1024)) + ' КБ';
  const when = value => value ? new Date(value).toLocaleString('ru', {dateStyle:'short', timeStyle:'short'}) : '—';
  const label = (text, control) => { const node = el('label'); node.append(document.createTextNode(text), control); return node; };

  async function loadMeta() {
    try {
      const response = await fetch('/api/feedback/meta', {credentials:'same-origin'});
      const type = response.headers.get('content-type') || '';
      if (!response.ok || !type.includes('json')) return {available:false};
      const data = await response.json();
      meta = {...FALLBACK, ...(data.feedback || {}), meta:(data.feedback?.meta || FALLBACK.meta)};
      user = data.user || null;
      return {available:true};
    } catch { return {available:false}; }
  }

  function dialog(title, wide) {
    for (const old of document.querySelectorAll('dialog.feedback-dialog')) old.remove();
    const d = el('dialog', 'ep-dialog feedback-dialog');
    if (wide) d.style.maxWidth = '860px';
    const head = el('div', 'ep-dialog-head');
    head.append(el('h2', '', title));
    const close = el('button', 'ghost', '✕');
    close.type = 'button'; close.setAttribute('aria-label', 'Закрыть');
    close.onclick = () => { d.close(); d.remove(); };
    head.append(close);
    const body = el('div', 'ep-dialog-body');
    body.style.maxHeight = '72vh';
    const foot = el('div', 'ep-dialog-foot');
    d.append(head, body, foot);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', event => { if (event.target === d) { d.close(); d.remove(); } });
    (document.querySelector('.ep-shell') || document.body).append(d);
    return {dialog:d, body, foot};
  }

  const categoryTitle = key => (meta.meta?.categories || []).find(item => item.key === key)?.title || key;
  const statusTitle = key => meta.meta?.statuses?.[key] || key;
  const priorityTitle = key => meta.meta?.priorities?.[key] || key;

  function base(file, onProgress) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = event => { if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total); };
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(Error('Не удалось прочитать файл.'));
      reader.readAsDataURL(file);
    });
  }

  function filePicker({files, limits, hint, redraw}) {
    const box = el('div', 'feedback-drop');
    box.style.cssText = 'border:1px dashed var(--line,#3a5566);border-radius:12px;padding:12px;display:grid;gap:8px';
    const list = el('div'); list.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    const input = el('input'); input.type = 'file'; input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain,application/json,.dxf,video/mp4,video/quicktime';
    input.hidden = true;
    const pick = el('button', '', 'Выбрать файлы');
    pick.type = 'button'; pick.onclick = () => input.click();
    const total = () => files.reduce((sum, item) => sum + item.size, 0);
    const add = incoming => {
      for (const file of incoming) {
        if (files.length >= limits.files) { hint.textContent = 'Не больше ' + limits.files + ' файлов.'; break; }
        if (file.size > limits.fileMb * 1048576) { hint.textContent = 'Файл «' + file.name + '» больше ' + limits.fileMb + ' МБ.'; continue; }
        if (total() + file.size > limits.totalMb * 1048576) { hint.textContent = 'Суммарный размер больше ' + limits.totalMb + ' МБ.'; break; }
        files.push(file);
      }
      draw();
    };
    function draw() {
      list.replaceChildren();
      for (const [index, file] of files.entries()) {
        const row = el('div', 'menu-row');
        row.style.cssText = 'display:flex;align-items:center;gap:8px';
        if (/^image\//.test(file.type)) {
          const img = el('img'); img.alt = file.name;
          img.style.cssText = 'width:42px;height:42px;object-fit:cover;border-radius:6px';
          img.src = URL.createObjectURL(file);
          img.onload = () => URL.revokeObjectURL(img.src);
          row.append(img);
        }
        row.append(el('div', '', file.name + ' · ' + bytes(file.size)));
        const remove = el('button', 'ghost', 'Убрать'); remove.type = 'button';
        remove.onclick = () => { files.splice(index, 1); draw(); hint.textContent = ''; };
        row.append(remove);
        list.append(row);
      }
      redraw?.();
    }
    input.onchange = () => { add([...input.files]); input.value = ''; };
    box.addEventListener('dragover', event => { event.preventDefault(); box.style.borderColor = 'var(--accent,#5cc8ff)'; });
    box.addEventListener('dragleave', () => { box.style.borderColor = ''; });
    box.addEventListener('drop', event => {
      event.preventDefault(); box.style.borderColor = '';
      add([...event.dataTransfer.files]);
    });
    box.append(pick, input, list);
    pick.after(input);
    return {box, add, draw, input};
  }

  async function open(options = {}) {
    const state = await loadMeta();
    const ui = dialog('Обратная связь', true);
    const body = ui.body;
    if (!state.available) {
      body.append(el('p', 'ep-note', 'Серверная часть недоступна: эта сборка открыта как статический сайт (GitHub Pages). Отправка обращений здесь не работает и не имитируется.'),
        el('p', 'ep-note', 'Откройте версию на сервере либо напишите владельцу проекта на почту.'));
      const close = el('button', 'primary', 'Закрыть'); close.type = 'button'; close.onclick = () => ui.dialog.close();
      ui.foot.append(close);
      ui.dialog.showModal();
      return;
    }
    if (!meta.enabled) {
      body.append(el('p', 'ep-note', 'Владелец временно отключил форму обратной связи.'));
      const close = el('button', 'primary', 'Закрыть'); close.type = 'button'; close.onclick = () => ui.dialog.close();
      ui.foot.append(close); ui.dialog.showModal(); return;
    }
    if (!user && !meta.guests) {
      body.append(el('p', 'ep-note', 'Чтобы отправить обращение и получить номер, войдите в учётную запись. Вход нужен и для ответа по обращению.'));
      const link = el('a', 'button primary'); link.href = '/#account'; link.textContent = 'Войти';
      const close = el('button', '', 'Закрыть'); close.type = 'button'; close.onclick = () => ui.dialog.close();
      ui.foot.append(link, close); ui.dialog.showModal(); return;
    }

    const form = el('form'); form.id = 'reika-feedback-form';
    form.style.cssText = 'display:grid;gap:10px';
    body.append(el('p', 'ep-note', meta.text), form);
    const category = el('select');
    for (const item of (meta.meta?.categories || [])) if (meta.categories.includes(item.key)) category.append(new Option(item.title, item.key));
    category.value = [...category.options].some(option => option.value === options.category) ? options.category : (category.options[0]?.value || 'bug');
    const area = el('select'); area.append(new Option('Выберите раздел', ''));
    for (const name of areas) area.append(new Option(name, name));
    if (options.area) area.value = options.area;
    const subject = el('input'); subject.maxLength = 120; subject.required = true; subject.placeholder = 'Кратко: что случилось';
    const grid = el('div', 'ep-field-grid');
    grid.append(label('Категория обращения', category), label('Раздел приложения', area), label('Тема', subject));
    form.append(grid);

    const message = el('textarea'); message.rows = 5; message.maxLength = 8000; message.required = true;
    message.placeholder = 'Опишите, что произошло и что вы делали.';
    const expected = el('textarea'); expected.rows = 2; expected.maxLength = 4000; expected.placeholder = 'Что должно было произойти';
    const actual = el('textarea'); actual.rows = 2; actual.maxLength = 4000; actual.placeholder = 'Что произошло на самом деле';
    const steps = el('textarea'); steps.rows = 3; steps.maxLength = 6000; steps.placeholder = '1. Открыть…\n2. Нажать…\n3. Увидеть…';
    const repro = el('fieldset'); repro.style.cssText = 'display:grid;gap:10px;border:0;padding:0;margin:0';
    repro.append(label('Ожидаемый результат', expected), label('Фактический результат', actual),
      label('Последовательность действий', steps));
    form.append(label('Подробное описание', message), repro);
    const hint = el('p', 'ep-note', 'Скриншоты PNG/JPEG/WEBP, PDF, DOCX, XLSX, CSV, TXT, JSON, DXF, MP4/MOV. ' +
      'До ' + meta.files + ' файлов, ' + meta.fileMb + ' МБ каждый, ' + meta.totalMb + ' МБ всего. Скриншот можно вставить из буфера: Ctrl/⌘+V.');
    const files = [];
    const picker = filePicker({files, limits:meta, hint});
    form.append(label('Вложения', picker.box), hint);

    // Диагностика и проект — только по согласию.
    const diag = el('input'); diag.type = 'checkbox'; diag.checked = true;
    const diagRow = el('label', 'ep-check');
    diagRow.append(diag, document.createTextNode(' Приложить диагностику: версия, сборка, раздел, адрес без секретов, браузер, ОС, окно, ошибки'));
    form.append(diagRow);
    let project = '';
    const projectButton = el('button', '', 'Приложить текущий проект');
    projectButton.type = 'button';
    projectButton.onclick = () => {
      const state = window.StudioDesigner?.state?.api?.project?.() || window.RailEditor?.current?.();
      if (!state) { project = ''; projectButton.textContent = 'Проект недоступен'; return; }
      const ok = confirm('К обращению будет приложен текущий проект: компоновка, кабели, нагрузки и настройки.\n' +
        'Не прикладывайте проект, если он содержит конфиденциальные данные.\n\nПриложить проект?');
      if (!ok) { project = ''; projectButton.textContent = 'Приложить текущий проект'; return; }
      project = JSON.stringify(state);
      projectButton.textContent = 'Проект приложен ✓';
    };
    form.append(projectButton);

    let contact = null;
    if (!user) {
      contact = el('input'); contact.maxLength = 200; contact.required = true; contact.placeholder = 'Почта или телефон';
      form.append(label('Контакт для ответа', contact));
    } else {
      const note = el('p', 'ep-note', 'Ответ придёт в личный кабинет: ' + user.email);
      form.append(note);
    }
    const consent = el('input'); consent.type = 'checkbox'; consent.required = true;
    const consentRow = el('label', 'ep-check');
    consentRow.append(consent, document.createTextNode(' Согласен на обработку данных обращения для ответа и исправления.'));
    form.append(consentRow);

    const toggleRepro = () => {
      const need = (meta.meta?.categories || []).find(item => item.key === category.value)?.repro !== false;
      repro.hidden = !need;
      repro.style.display = need ? 'grid' : 'none';
      steps.required = category.value === 'bug' || category.value === 'calc' || category.value === 'scheme';
    };
    category.onchange = toggleRepro; toggleRepro();

    const status = el('p', 'ep-note'); status.setAttribute('role', 'status');
    const submit = el('button', 'primary', 'Отправить обращение'); submit.type = 'submit';
    submit.setAttribute('form', form.id);
    ui.foot.append(submit);
    body.append(status);

    ui.dialog.addEventListener('paste', event => {
      const pasted = [...(event.clipboardData?.items || [])].filter(item => item.kind === 'file')
        .map(item => item.getAsFile()).filter(Boolean);
      if (pasted.length) {
        event.preventDefault();
        picker.add(pasted.map((file, index) => new File([file], file.name || 'screenshot-' + Date.now() + '-' + index + '.png', {type:file.type || 'image/png'})));
        hint.textContent = 'Скриншот из буфера добавлен.';
      }
    });

    function diagnostics() {
      return JSON.stringify({
        version:window.REIKA_VERSION || document.querySelector('meta[name="version"]')?.content || 'не указана',
        build:window.REIKA_BUILD || document.querySelector('meta[name="build"]')?.content || 'не указана',
        section:document.body.dataset.activeSection || location.hash.replace(/^#/, '') || 'главная',
        url:location.origin + location.pathname,
        browser:navigator.userAgent,
        os:navigator.platform || '',
        screen:innerWidth + '×' + innerHeight + ' @' + (devicePixelRatio || 1),
        errors:errors.slice(-20),
        at:new Date().toISOString(),
      });
    }

    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const payload = {category:category.value, area:area.value, subject:subject.value.trim(),
          message:message.value.trim(), expected:expected.value.trim(), actual:actual.value.trim(),
          steps:steps.value.trim(), page:location.pathname + location.hash};
        if (contact) payload.contact = contact.value.trim();
        if (diag.checked) payload.diagnostics = diagnostics();
        if (project) payload.project = project;
        const encoded = [];
        for (const [index, file] of files.entries()) {
          status.textContent = 'Читаем файлы… ' + (index + 1) + ' из ' + files.length;
          encoded.push({name:file.name, data:await base(file, part => {
            status.textContent = 'Файл ' + (index + 1) + '/' + files.length + ': ' + Math.round(part * 100) + '%';
          })});
        }
        payload.files = encoded;
        status.textContent = 'Отправляем обращение…';
        const response = await fetch('/api/feedback', {method:'POST', credentials:'same-origin',
          headers:{'content-type':'application/json'}, body:JSON.stringify(payload)});
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(data.error || 'Не удалось отправить обращение.');
        ui.dialog.close(); ui.dialog.remove();
        const done = dialog('Обращение принято');
        done.body.append(el('p', '', 'Спасибо! Ваше обращение принято. Номер обращения ' + data.ticket.number + '.'),
          el('p', 'ep-note', 'Сохраните номер: ' + data.ticket.number + '. Ответ появится в разделе «Мои обращения».' +
            (data.ticket.files.some(file => file.status !== 'clean')
              ? ' Вложения проверяются и откроются после проверки.' : '')));
        const account = el('a', 'button primary'); account.href = '/#account'; account.textContent = 'Мои обращения';
        const close = el('button', '', 'Закрыть'); close.type = 'button'; close.onclick = () => done.dialog.close();
        done.foot.append(account, close);
        done.dialog.showModal();
      } catch (error) {
        status.textContent = error.message;
        submit.disabled = false;
      }
    };
    ui.dialog.showModal();
    subject.focus();
  }

  async function ticketDetails(id) {
    const response = await fetch('/api/feedback/' + encodeURIComponent(id), {credentials:'same-origin'});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || 'Не удалось открыть обращение.');
    return data.ticket;
  }

  function fileLinks(ticket, prefix) {
    const box = el('div'); box.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
    for (const file of ticket.files) {
      if (file.status === 'clean') {
        const a = el('a', '', file.name + ' · ' + bytes(file.size));
        a.href = prefix + encodeURIComponent(file.id);
        box.append(a);
      } else {
        box.append(el('span', 'tag ' + (file.status === 'infected' ? 'blocked' : 'pending'),
          file.name + ' · ' + (file.status === 'infected' ? 'заблокирован' : 'на проверке')));
      }
    }
    return box;
  }

  async function mountMine(container) {
    const section = el('section', 'feedback-mine');
    const head = el('div', 'group between');
    head.append(el('h2', '', 'Мои обращения'));
    const openButton = el('button', 'primary', 'Обратная связь');
    openButton.type = 'button'; openButton.onclick = () => open();
    head.append(openButton);
    section.append(head, el('p', 'ep-note', 'Номер обращения присваивает сервер. Здесь видны статус, приоритет и переписка.'));
    const list = el('div', 'cards'); section.append(list);
    container.append(section);
    try {
      const response = await fetch('/api/feedback/mine', {credentials:'same-origin'});
      if (!response.ok) throw Error('Список обращений недоступен.');
      const data = await response.json();
      if (!data.tickets.length) {
        const empty = el('article');
        empty.append(el('h3', '', 'Обращений пока нет'), el('p', '', 'Нашли ошибку или есть предложение? Напишите нам.'));
        list.append(empty);
      }
      for (const item of data.tickets) {
        const card = el('article');
        card.append(el('h3', '', item.number + ' · ' + item.subject));
        card.append(el('p', '', categoryTitle(item.category || item.kind)));
        const badges = el('div', 'group');
        const statusTag = el('span', 'tag ' + item.status, statusTitle(item.status));
        badges.append(statusTag, el('span', 'tag', 'Приоритет: ' + priorityTitle(item.priority)),
          el('span', 'fine', when(item.created_at)));
        card.append(badges);
        if (item.safety) card.append(el('p', 'notice bad', 'Помечено как важное для безопасности проекта.'));
        const detail = el('div');
        const show = el('button', '', 'Показать переписку'); show.type = 'button';
        let loaded = false;
        show.onclick = async () => {
          if (loaded) { detail.hidden = !detail.hidden; show.textContent = detail.hidden ? 'Показать переписку' : 'Скрыть переписку'; return; }
          show.disabled = true;
          try {
            const ticket = await ticketDetails(item.id);
            loaded = true;
            detail.replaceChildren();
            detail.append(el('p', '', ticket.message));
            if (ticket.expected) detail.append(el('p', '', 'Ожидалось: ' + ticket.expected));
            if (ticket.actual) detail.append(el('p', '', 'Фактически: ' + ticket.actual));
            for (const reply of ticket.replies) {
              const box = el('div', 'menu-row');
              box.append(el('div', '', (reply.role === 'admin' ? 'Поддержка' : reply.by) + ' · ' + when(reply.at) + '\n' + reply.text));
              detail.append(box);
            }
            if (!ticket.replies.length) detail.append(el('p', 'ep-note', 'Ответа пока нет.'));
            if (ticket.files.length) detail.append(fileLinks(ticket, '/api/feedback/files/'));
            if (!ticket.archived && !ticket.mergedInto) {
              const form = el('form'); form.style.cssText = 'display:grid;gap:8px;margin-top:12px';
              const text = el('textarea'); text.rows = 2; text.maxLength = 6000; text.placeholder = 'Дополнить обращение…';
              const addFiles = []; const addHint = el('p', 'ep-note', '');
              const addPicker = filePicker({files:addFiles, limits:meta, hint:addHint});
              const send = el('button', 'primary', 'Отправить дополнение'); send.type = 'submit';
              form.append(text, addPicker.box, addHint, send);
              form.onsubmit = async event => {
                event.preventDefault(); send.disabled = true;
                try {
                  const encoded = [];
                  for (const file of addFiles) encoded.push({name:file.name, data:await base(file)});
                  const res = await fetch('/api/feedback/' + encodeURIComponent(item.id) + '/messages',
                    {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'},
                      body:JSON.stringify({message:text.value.trim(), files:encoded})});
                  const result = await res.json().catch(() => ({}));
                  if (!res.ok) throw Error(result.error || 'Не удалось отправить дополнение.');
                  const box = el('div', 'menu-row');
                  box.append(el('div', '', 'Вы · ' + when(new Date().toISOString()) + '\n' + text.value.trim()));
                  detail.append(box); text.value = ''; addFiles.length = 0; addPicker.draw();
                  statusTag.textContent = statusTitle(result.ticket.status);
                } catch (error) { addHint.textContent = error.message; }
                finally { send.disabled = false; }
              };
              detail.append(form);
            } else {
              detail.append(el('p', 'ep-note', 'Обращение закрыто для дополнений.'));
            }
            show.textContent = 'Скрыть переписку';
          } catch (error) {
            detail.replaceChildren(el('p', 'notice bad', error.message));
          } finally { show.disabled = false; }
        };
        card.append(show, detail);
        detail.hidden = true;
        list.append(card);
      }
    } catch (error) {
      list.append(el('p', 'notice bad', error.message));
    }
  }

  async function mountWhatsNew(container) {
    try {
      const response = await fetch('/api/changelog', {credentials:'same-origin'});
      const type = response.headers.get('content-type') || '';
      if (!response.ok || !type.includes('json')) return;
      const data = await response.json();
      if (!data.entries?.length) return;
      const section = el('section', 'feedback-mine');
      section.append(el('h2', '', 'Что нового'));
      for (const entry of data.entries) {
        const card = el('article');
        card.append(el('h3', '', entry.title), el('p', 'fine', 'Сборка ' + entry.version + ' · ' + entry.date));
        if (entry.feedbackNumber) card.append(el('p', 'fine', 'Обращение: ' + entry.feedbackNumber));
        card.append(el('p', '', entry.body));
        section.append(card);
      }
      container.append(section);
    } catch {}
  }

  async function mountFab() {
    if (fabMounted) return;
    const state = await loadMeta();
    if (!state.available || !meta.enabled || !meta.fab) return;
    fabMounted = true;
    const button = el('button', 'feedback-fab', 'Обратная связь');
    button.type = 'button'; button.title = 'Обратная связь';
    button.setAttribute('aria-label', 'Обратная связь');
    button.onclick = () => open();
    document.body.append(button);
  }

  return {open, mountMine, mountWhatsNew, mountFab, statusTitle, priorityTitle, categoryTitle, loadMeta};
})();

if (typeof module !== 'undefined') module.exports = StudioFeedback;
