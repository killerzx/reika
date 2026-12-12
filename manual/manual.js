'use strict';
(() => {
  const data = window.REIKA_MANUAL;
  if (!data) return;
  const articles = data.articles;
  const byId = new Map(articles.map(article => [article.id, article]));
  const content = document.getElementById('manual-content');
  const toc = document.getElementById('manual-toc');
  const search = document.getElementById('manual-search');
  const printMode = new URLSearchParams(location.search).get('print') === '1';
  const token = document.querySelector('meta[name="reika-build"]')?.content || '';
  const build = token && token !== '__BUILD__' ? token : data.build;
  document.getElementById('manual-version').textContent =
    'Версия руководства ' + data.version + ' · сборка ' + build + ' · обновлено ' + data.updated;
  document.getElementById('footer-build').textContent = build;

  const groupTitle = id => data.groups.find(group => group.id === id)?.title || 'Руководство';
  const normalize = value => String(value || '').toLowerCase().replace(/ё/g, 'е');
  const plain = article => normalize([
    article.title, article.purpose, article.where, ...(article.steps || []),
    ...(article.params || []), ...(article.errors || []), groupTitle(article.group),
  ].join(' '));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const printedShots = new Set();
  function figure(article) {
    const shot = data.shots[article.shot];
    if (!shot) return null;
    // Один и тот же снимок печатаем один раз: раньше одинаковые рисунки
    // повторялись на десятках страниц.
    if (printMode && printedShots.has(article.shot)) return null;
    if (printMode) printedShots.add(article.shot);
    const wrap = el('figure', 'm-figure');
    // Рамки-подсветки считаются в процентах от рисунка, а не от карточки
    // с подписью: иначе они сползают на текст подписи.
    const frame = el('div', 'm-shot');
    const image = document.createElement('img');
    image.src = shot.src;
    image.alt = shot.alt;
    image.loading = 'lazy';
    frame.append(image);
    wrap.append(frame);
    (shot.hotspots || []).forEach((spot, index) => {
      const box = el('span', 'm-hot');
      box.style.left = spot.x + '%';
      box.style.top = spot.y + '%';
      box.style.width = spot.w + '%';
      box.style.height = spot.h + '%';
      const badge = el('span', '', String(index + 1));
      box.append(badge);
      const label = el('span', '', spot.label);
      label.style.display = 'none';
      label.style.left = '0';
      label.style.top = '100%';
      label.style.whiteSpace = 'nowrap';
      label.style.maxWidth = '46vw';
      label.style.overflow = 'hidden';
      label.style.textOverflow = 'ellipsis';
      box.append(label);
      frame.append(box);
    });
    const caption = el('figcaption', 'm-caption', 'Рисунок: ' + shot.alt + '. Номера на рисунке: ' +
      (shot.hotspots || []).map((spot, index) => (index + 1) + ' — ' + spot.label).join('; ') + '.');
    wrap.append(caption);
    return wrap;
  }

  function block(title, node) {
    const section = el('section', 'm-block');
    section.append(el('h2', '', title), node);
    return section;
  }

  function renderArticle(article, options = {}) {
    const node = el('article', 'm-article');
    node.id = 'article-' + article.id;
    if (article.wip) node.append(el('span', 'm-wip', 'В разработке'));
    node.append(el('h1', '', article.title));
    node.append(el('p', 'm-kicker', groupTitle(article.group) + ' · раздел руководства'));

    const purpose = el('p', '', article.purpose);
    node.append(block('Назначение', purpose));

    if (article.where) node.append(block('Где находится', el('p', '', article.where)));

    if (article.steps?.length) {
      const list = el('ol');
      article.steps.forEach(step => list.append(el('li', '', step)));
      node.append(block('Что сделать', list));
    }
    if (article.params?.length) {
      const list = el('ul');
      article.params.forEach(item => list.append(el('li', '', item)));
      node.append(block('Параметры и правила', list));
    }
    if (article.errors?.length) {
      const list = el('ul');
      article.errors.forEach(item => list.append(el('li', '', item)));
      const callout = el('div', 'm-callout m-errors');
      callout.append(el('p', '', 'Если что-то не получилось:'), list);
      node.append(block('Ошибки и способы устранения', callout));
    }
    const shot = figure(article);
    if (shot) node.append(block('Как это выглядит', shot));
    if (article.demo) {
      const box = el('div', 'm-callout');
      box.append(el('p', '', 'Пример: откройте демонстрационный проект. Он не изменяет ваши проекты.'));
      const link = el('a', 'm-demo', 'Открыть демо →');
      link.href = article.demo;
      box.append(link);
      node.append(block('Пример результата', box));
    }
    if (!options.print) {
      const pager = el('nav', 'm-pager');
      const index = articles.indexOf(article);
      const prev = articles[index - 1], next = articles[index + 1];
      if (prev) {
        const link = el('a', '', '← ' + prev.title);
        link.href = '#' + prev.id;
        pager.append(link);
      } else pager.append(el('span'));
      if (next) {
        const link = el('a', '', next.title + ' →');
        link.href = '#' + next.id;
        pager.append(link);
      } else pager.append(el('span'));
      node.append(pager);
    }
    return node;
  }

  function renderToc(activeId) {
    toc.replaceChildren();
    toc.append(el('h2', '', 'Оглавление'));
    for (const group of data.groups) {
      const items = articles.filter(article => article.group === group.id);
      if (!items.length) continue;
      toc.append(el('h2', '', group.title));
      for (const article of items) {
        const link = el('a', article.id === activeId ? 'active' : '', article.title);
        link.href = '#' + article.id;
        if (article.wip) link.textContent += ' · в разработке';
        toc.append(link);
      }
    }
  }

  function renderSearchResults(term) {
    const found = articles.filter(article => plain(article).includes(term));
    content.replaceChildren();
    const box = el('div', 'm-results');
    box.append(el('p', 'm-kicker', 'Найдено статей: ' + found.length));
    for (const article of found) {
      const link = el('a');
      link.href = '#' + article.id;
      link.append(el('b', '', article.title));
      const text = article.purpose;
      const at = normalize(text).indexOf(term);
      link.append(el('small', '', groupTitle(article.group) + ' · ' +
        (at >= 0 ? '…' + text.slice(Math.max(0, at - 40), at + 120) + '…' : text.slice(0, 140))));
      box.append(link);
    }
    if (!found.length) box.append(el('p', '', 'Ничего не найдено. Попробуйте «клеммник», «сечение», «ввод», «перемычка», «печать».'));
    content.append(box);
    if (!printMode) renderToc(null);
  }

  function show(id) {
    if (printMode) return;
    const article = byId.get(id) || articles[0];
    content.replaceChildren(renderArticle(article));
    renderToc(article.id);
    document.title = article.title + ' — Мануал Рейка PRO';
    if (location.hash.slice(1) !== article.id) history.replaceState(null, '', '#' + article.id);
    window.scrollTo({top:0, behavior:'instant'});
    search.value = '';
  }

  function renderPrint() {
    document.title = 'Руководство пользователя Рейка PRO';
    content.replaceChildren();
    const cover = el('div', 'm-print-cover');
    cover.append(el('p', 'm-kicker', 'Рейка PRO'), el('h1', '', 'Руководство пользователя'),
      el('p', '', 'Версия ' + data.version + ' · сборка ' + build + ' · ' + data.updated),
      el('p', '', 'Инструкции, примеры, расчёты и документация электрощитов.'));
    const tocPage = el('div', 'm-print-toc');
    tocPage.append(el('h1', '', 'Оглавление'));
    const list = el('ol');
    articles.forEach(article => list.append(el('li', '', article.title + (article.wip ? ' (в разработке)' : ''))));
    tocPage.append(list);
    content.append(cover, tocPage);
    for (const article of articles) content.append(renderArticle(article, {print:true}));
  }

  search.addEventListener('input', () => {
    const term = normalize(search.value.trim());
    if (!term) {
      const current = location.hash.slice(1);
      if (current) show(current); else show(articles[0].id);
      return;
    }
    renderSearchResults(term);
  });
  search.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const term = normalize(search.value.trim());
    if (!term) return;
    const first = articles.find(article => plain(article).includes(term));
    if (first) show(first.id);
  });
  document.getElementById('print-button').onclick = () => window.print();
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  document.addEventListener('keydown', event => {
    if (event.key === '/' && document.activeElement !== search) {
      event.preventDefault(); search.focus();
    }
  });

  if (printMode) renderPrint(); else show(location.hash.slice(1) || 'intro');
})();
