// The contribution pages: the free issues with their filters, the crew and what was just merged.
// The header, its menu and the theme are in site.js. Nothing is stored, and only this site is asked:
// on opening, every five minutes while the page is looked at, and on coming back to it.
(() => {
  const $ = (id) => document.getElementById(id);
  const fr = document.documentElement.lang === 'fr';
  const t = (en, french) => (fr ? french : en);
  const gh = 'https://github.com/shipkeepdev/shipkeep/';
  const page = 8;
  const [minute, every] = [60000, 300000];
  const topics = {
    ts: 'TypeScript',
    angular: 'Angular',
    go: 'Go',
    docker: 'Docker',
    docs: 'Documentation',
    other: t('Other', 'Autre'),
  };
  const levels = {
    first: t('Good first issue', 'Pour débuter'),
    help: t('Help wanted', 'Aide demandée'),
  };
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const icon = (name) => {
    const el = make('i', 'ti ti-' + name);
    el.setAttribute('aria-hidden', 'true');
    return el;
  };
  const day = (iso, options) =>
    new Date(iso).toLocaleString(fr ? 'fr-FR' : 'en-GB', { timeZone: 'UTC', ...options });

  // A line of a list: a number, a title in English, two details, and the way to GitHub.
  const row = (path, id, title, details) => {
    const link = make('a', 'row');
    link.href = gh + path + '/' + id;
    link.rel = 'noopener';
    const name = make('strong', '', title);
    name.lang = 'en';
    link.append(make('span', 'id mono', '#' + id), name, ...details, icon('arrow-up-right'));
    const li = make('li');
    li.append(link);
    return li;
  };
  const press = (group, value) => {
    for (const button of group.children)
      button.setAttribute('aria-pressed', String(button.value === value));
  };
  // Newer lines take the place of the old ones, and the keyboard stays on the one it was on.
  const fill = (list, nodes) => {
    const key = (el) => el.href ?? el.value;
    const at = list.contains(document.activeElement) && key(document.activeElement);
    list.replaceChildren(...nodes);
    if (at)
      [...list.querySelectorAll('a, button')]
        .find((el) => key(el) === at)
        ?.focus({ preventScroll: true });
  };

  // The numbers under the ship lead to the list they count, even followed before it is read.
  let level = 'all';
  let follow = () => {};
  for (const link of document.querySelectorAll('.rail [href="#issues"]'))
    link.addEventListener('click', () => {
      level = link.dataset.pick ?? 'all';
      follow();
    });

  // The filters are set once. A newer list goes through refill, and what was chosen stays.
  let refill;
  function board(first) {
    const chosen = { level: 'all', topic: 'all' };
    let tasks = [];
    let limit = page;
    const words = () => $('query').value.trim().toLowerCase();
    const found = (topic) =>
      tasks.filter(
        (task) =>
          (topic === 'all' || task.topic === topic) &&
          (chosen.level === 'all' || task.level === chosen.level) &&
          ('#' + task.id + ' ' + task.title).toLowerCase().includes(words()),
      );
    const render = () => {
      const visible = found(chosen.topic);
      fill(
        $('results'),
        visible
          .slice(0, limit)
          .map((task) =>
            row('issues', task.id, task.title, [
              make('span', 'area', topics[task.topic]),
              make('span', 'level ' + task.level, levels[task.level]),
            ]),
          ),
      );
      if (!visible.length)
        $('results').append(
          make(
            'li',
            'wait',
            t('No issue matches these filters.', 'Aucune issue avec ces filtres.'),
          ),
        );
      for (const button of $('areas').children)
        button.lastElementChild.textContent = found(button.value).length;
      const shown = Math.min(limit, visible.length);
      $('count').textContent = shown + ' / ' + visible.length;
      $('more').hidden = shown === visible.length;
      $('clear').hidden = !words() && chosen.level === 'all' && chosen.topic === 'all';
    };
    const choose = (key, group, value) => {
      chosen[key] = value;
      limit = page;
      press(group, value);
      render();
    };
    const area = (topic) => {
      const button = make('button', '', topic === 'all' ? t('All areas', 'Tout') : topics[topic]);
      button.type = 'button';
      button.value = topic;
      button.append(make('span', 'mono'));
      return button;
    };
    refill = (newer) => {
      tasks = newer;
      // The chosen area keeps its button, even once its last issue is taken.
      const present = Object.keys(topics).filter(
        (topic) => topic === chosen.topic || tasks.some((task) => task.topic === topic),
      );
      fill($('areas'), ['all', ...present].map(area));
      press($('areas'), chosen.topic);
      // The issue the keyboard is on stays listed, even when newer ones push it down.
      const at = document.activeElement.closest('#results a')?.href;
      const place = found(chosen.topic).findIndex((task) => at === gh + 'issues/' + task.id);
      limit = Math.max(limit, place + 1);
      render();
    };
    for (const [key, group] of [
      ['topic', $('areas')],
      ['level', $('levels')],
    ])
      group.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (button) choose(key, group, button.value);
      });
    $('query').addEventListener('input', () => {
      limit = page;
      render();
    });
    const reset = () => {
      $('query').value = '';
      choose('level', $('levels'), 'all');
      choose('topic', $('areas'), 'all');
    };
    $('clear').addEventListener('click', () => {
      reset();
      $('query').focus();
    });
    $('more').addEventListener('click', () => {
      const next = limit;
      limit += page;
      render();
      $('results').children[next]?.firstElementChild.focus();
    });
    follow = () => {
      reset();
      choose('level', $('levels'), level);
    };
    $('filters').hidden = $('foot').hidden = false;
    refill(first);
    follow();
  }

  // A container a person, with the numbers of what they shipped.
  const container = (person) => {
    const li = make('li', 'steel');
    const link = make('a');
    link.href = 'https://github.com/' + encodeURIComponent(person.who);
    link.rel = 'noopener';
    const face = make('span', 'face', person.who.slice(0, 2).toUpperCase());
    face.setAttribute('aria-hidden', 'true');
    const picture = new Image(44, 44);
    picture.alt = '';
    picture.loading = 'lazy';
    picture.addEventListener('error', () => picture.remove());
    picture.src = '/api/community?avatar=' + person.userId;
    face.append(picture);
    const left = person.count - person.ids.length;
    const numbers = person.ids.map((id) => '#' + id).join(' ') + (left > 0 ? ' +' + left : '');
    const who = make('span', 'who');
    who.append(make('strong', '', person.who), make('span', 'mono', numbers));
    link.append(face, who);
    li.append(link);
    return li;
  };

  // A list that has not changed is left as it is on the page.
  const seen = {};
  const isNew = (name, list) => {
    const before = seen[name];
    seen[name] = JSON.stringify(list);
    return seen[name] !== before;
  };
  const free = $('leaders').lastElementChild;

  function show(data) {
    const lists = [data.tasks, data.authors, data.changes];
    if (!lists.every(Array.isArray) || !Number.isFinite(Date.parse(data.stamp)))
      throw new Error('Missing data');
    const { tasks, authors, changes } = data;
    // A list GitHub cut short is not counted as if it were whole.
    const some = (n, partial) => n + (partial ? '+' : '');
    $('total').textContent = some(tasks.length, data.partialTasks);
    $('beginners').textContent = some(
      tasks.filter((task) => task.level === 'first').length,
      data.partialTasks,
    );
    $('shipped').textContent = some(data.merged, data.partialChanges);
    $('crew').textContent = some(authors.length, data.partialChanges);
    $('status').textContent =
      t('Checked ', 'Relevé du ') +
      day(data.stamp, { dateStyle: 'medium', timeStyle: 'short' }) +
      ' UTC.';
    if (isNew('tasks', tasks)) (refill ?? board)(tasks);
    if (isNew('authors', authors)) fill($('leaders'), [...authors.map(container), free]);
    if (!isNew('changes', changes)) return;
    const merged = changes.map((change) =>
      row('pull', change.id, change.title, [
        make('span', 'area', '@' + change.who),
        make('span', 'level', day(change.date, { day: 'numeric', month: 'short' })),
      ]),
    );
    fill(
      $('recent'),
      merged.length
        ? merged
        : [
            make(
              'li',
              'wait',
              t('Nothing merged yet: yours could be the first.', 'Rien pour le moment : à vous.'),
            ),
          ],
    );
  }

  function fail() {
    // A list already shown stays, with the time it was checked.
    if (refill) return;
    for (const id of ['total', 'beginners', 'shipped', 'crew']) $(id).textContent = '–';
    for (const id of ['results', 'recent'])
      $(id).replaceChildren(
        make(
          'li',
          'wait',
          t('The list cannot be read right now.', 'La liste ne peut pas être lue pour le moment.'),
        ),
      );
  }

  let asked = 0;
  let timer;
  function read() {
    clearTimeout(timer);
    timer = setTimeout(read, every);
    // A page nobody looks at asks for nothing more: it reads the list when it is looked at again.
    if (asked && document.hidden) return;
    asked = Date.now();
    fetch('/api/community', { signal: AbortSignal.timeout(8500) })
      .then((res) => {
        if (!res.ok) throw new Error('No list');
        return res.json();
      })
      .then(show)
      .catch(fail);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - asked >= minute) read();
  });
  read();
})();
