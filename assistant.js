'use strict';

const StudioAssistant = (() => {
  function element(tag, text = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function field(text, control) {
    const label = element('label');
    label.append(element('span', text), control);
    return label;
  }

  function transport() {
    const bridge = window.webkit?.messageHandlers?.ollama;
    if (bridge) return payload => bridge.postMessage(payload);
    if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return undefined;
    return async payload => {
      const response = await fetch('/api/assistant', {
        method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(payload),
      });
      return response.json();
    };
  }

  function mount(container, getProject) {
    if (!container) return;
    const details = element('details');
    details.className = 'local-assistant';
    details.append(element('summary', 'Локальный помощник Ollama'));
    const send = transport();
    if (!send) {
      details.append(element('p','Помощник доступен в приложении macOS или через локальный веб‑запуск.'));
      container.append(details);
      return;
    }
    const form = element('form');
    const port = element('select');
    for (const number of [11434,11435,11436,11437]) port.append(element('option', String(number)));
    const models = element('select');
    models.disabled = true;
    const load = element('button','Найти модели');
    load.type = 'button';
    const question = element('textarea');
    question.maxLength = 4000;
    question.rows = 3;
    question.required = true;
    const include = element('input');
    include.type = 'checkbox';
    const ask = element('button','Спросить');
    ask.type = 'submit';
    ask.disabled = true;
    const status = element('p');
    status.setAttribute('role','status');
    const result = element('pre');
    result.style.whiteSpace = 'pre-wrap';
    form.append(field('Порт Ollama',port), load, field('Модель',models), field('Вопрос',question),
      field('Приложить данные текущего проекта',include), ask, status, result);
    details.append(form);
    container.append(details);
    let busy = false;
    function updateControls() {
      port.disabled = busy;
      load.disabled = busy;
      models.disabled = busy || !models.length;
      ask.disabled = busy || !models.length;
    }
    async function run(payload, onSuccess) {
      busy = true;
      updateControls();
      status.textContent = 'Ожидание ответа Ollama…';
      try {
        const response = await send({...payload,port:Number(port.value)});
        if (response.error) throw Error(response.error);
        status.textContent = '';
        onSuccess(response);
      } catch (error) {
        status.textContent = error.message || 'Ошибка связи с Ollama.';
      } finally {
        busy = false;
        updateControls();
      }
    }
    port.onchange = () => {
      models.replaceChildren();
      updateControls();
    };
    load.onclick = () => {
      models.replaceChildren();
      run({action:'models'}, response => {
        for (const name of response.models) models.append(element('option', name));
        status.textContent = models.length ? 'Модели доступны.' : 'На этом порту нет установленных моделей.';
      });
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (busy || !models.value) return;
      result.textContent = '';
      const payload = {action:'ask',model:models.value,question:question.value.trim()};
      if (include.checked) payload.project = getProject();
      run(payload, response => {
        status.textContent = 'Ответ модели, без инженерной проверки.';
        result.textContent = response.answer;
      });
    };
  }

  return {mount};
})();
