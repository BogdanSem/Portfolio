// Shared by the admin panel: turns the SITE object back into a readable data/site.js
var SITE_HEADER = [
  '/*',
  '  All site content lives here. The easiest way to change it is the admin panel: <site>/admin/',
  '  You can also edit this file by hand; keep the commas and quotes.',
  '',
  '  Project fields:',
  '    slug      – folder name in img/ and the page address (latin letters, digits, dashes)',
  '    title, subtitle, client, category, role, format, length',
  '    vimeo     – the digits from the Vimeo link',
  '    vertical  – true for 9:16 videos: they go to the Social carousel instead of the Work grid',
  '    parent    – slug of the main project this video belongs to (optional)',
  '    brief, did – texts for "The brief" and "What I did" (empty hides the block)',
  '    frames    – file names of stills in img/<slug>/',
  '    cover, thumb – cover image and its small copy for cards (set by the admin panel)',
  '    preview   – short silent clip that plays on hover (set by the admin panel)',
  '    quote     – optional { text, source }',
  '  order: the order of projects on the site.',
  '  showreel.preview: silent loop that plays as soon as the page opens.',
  '  analytics.goatcounter: code of the GoatCounter visitor counter (optional).',
  '*/',
  ''
].join('\n');
function serializeSite(site) {
  var KEY = /^[A-Za-z_$][\w$]*$/;
  function prim(v) { return v === null || typeof v !== 'object'; }
  function ser(v, ind) {
    if (prim(v)) return JSON.stringify(v);
    var pad = ind + '  ';
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      if (v.every(prim)) return '[' + v.map(function (x) { return JSON.stringify(x); }).join(', ') + ']';
      return '[\n' + v.map(function (x) { return pad + ser(x, pad); }).join(',\n') + '\n' + ind + ']';
    }
    var keys = Object.keys(v).filter(function (k) { return v[k] !== undefined; });
    var parts = keys.map(function (k) { return (KEY.test(k) ? k : JSON.stringify(k)) + ': ' + ser(v[k], pad); });
    var inline = '{ ' + parts.join(', ') + ' }';
    if (keys.every(function (k) { return prim(v[k]); }) && inline.length + ind.length < 110) return inline;
    return '{\n' + parts.map(function (p) { return pad + p; }).join(',\n') + '\n' + ind + '}';
  }
  return SITE_HEADER + 'window.SITE = ' + ser(site, '') + ';\n';
}

(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // A cover that is missing or fails to load gives way to the text under it
  document.addEventListener('error', function (e) { if (e.target.matches && e.target.matches('img[data-img]')) e.target.remove(); }, true);
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function toast(msg, kind, ms, action) {
    document.querySelectorAll('.toast').forEach(function (x) { x.remove(); });
    var t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.setAttribute('role', 'status');
    var span = document.createElement('span'); span.textContent = msg; t.appendChild(span);
    if (action) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = action.label;
      b.addEventListener('click', function () { t.remove(); action.run(); });
      t.appendChild(b);
    }
    var d = document.getElementById('editor');
    (d && d.open ? d : document.body).appendChild(t); setTimeout(function () { t.remove(); }, ms || 4000);
  }
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Cards glide from where they were to where they are now
  function flip(container, update) {
    var before = {};
    container.querySelectorAll('[data-slug]').forEach(function (c) { before[c.dataset.slug] = c.getBoundingClientRect(); });
    update();
    if (REDUCED) return;
    container.querySelectorAll('[data-slug]').forEach(function (c) {
      var a = before[c.dataset.slug]; if (!a || !c.animate) return;
      var b = c.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) return;
      c.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    });
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} }
  // The key lives in sessionStorage (forgotten when the tab closes) unless the owner ticks "remember"
  function getToken() { return ssGet('pa_token') || lsGet('pa_token'); }
  function saveToken(t, remember) { ssSet('pa_token', remember ? null : t); lsSet('pa_token', remember ? t : null); }

  /* ---------------- Storage backends ---------------- */
  function GitHub(repo, token) {
    var base = 'https://api.github.com/repos/' + repo;
    var prefix = '', branch = 'main';
    function api(path, opts) {
      opts = opts || {};
      opts.headers = Object.assign({ Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, opts.headers || {});
      opts.cache = 'no-store'; // GitHub lets browsers cache reads for a minute; a stale read would lose edits
      return fetch(base + path, opts).then(function (r) {
        if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) {
          var m = j.message || ('HTTP ' + r.status);
          if (r.status === 401) m = 'ключ недійсний або прострочений';
          if (r.status === 404) m = 'репозиторій не знайдено або ключ не має до нього доступу';
          if (r.status === 403) m = 'ключу бракує дозволу Contents: Read and write';
          throw new Error(m);
        });
        if (r.status === 204) return null;
        return opts.headers.Accept === 'application/vnd.github.raw' ? r.text() : r.json();
      });
    }
    var last = null; // { prev, commit, tree } of the commit this panel made most recently
    function head() {
      return api('/git/ref/heads/' + branch).then(function (ref) {
        if (last && ref.object.sha === last.prev) return { commit: last.commit, tree: last.tree };
        return api('/git/commits/' + ref.object.sha).then(function (c) { return { commit: ref.object.sha, tree: c.tree.sha }; });
      });
    }
    return {
      isGit: true,
      label: function () { return 'GitHub: <b>' + esc(repo) + '</b>'; },
      init: function () {
        return api('').then(function (info) { branch = info.default_branch; return head(); })
          .then(function (h) { return api('/git/trees/' + h.tree + '?recursive=1'); })
          .then(function (t) {
            var hit = t.tree.filter(function (e) { return /(^|\/)data\/site\.js$/.test(e.path); })
              .sort(function (a, b) { return a.path.length - b.path.length; })[0];
            if (!hit) throw new Error('у репозиторії не знайдено data/site.js');
            prefix = hit.path.replace(/data\/site\.js$/, '');
          });
      },
      listFiles: function () {
        return head().then(function (h) { return api('/git/trees/' + h.tree + '?recursive=1'); })
          .then(function (t) { return t.tree.map(function (e) { return e.path; }).filter(function (x) { return x.indexOf(prefix) === 0; }).map(function (x) { return x.slice(prefix.length); }); });
      },
      readSite: function () {
        return head().then(function (h) {
          return api('/contents/' + prefix + 'data/site.js?ref=' + h.commit, { headers: { Accept: 'application/vnd.github.raw' } });
        });
      },
      commit: function (writes, deletes, message) {
        var h;
        return head().then(function (x) { h = x; return api('/git/trees/' + h.tree + '?recursive=1'); })
          .then(function (t) {
            var existing = {}; t.tree.forEach(function (e) { existing[e.path] = true; });
            return Promise.all(writes.map(function (w) {
              // text goes straight into the tree, only media needs a separate upload
              if (w.text != null) return { path: prefix + w.path, mode: '100644', type: 'blob', content: w.text };
              return blobToB64(w.blob).then(function (b) { return { content: b, encoding: 'base64' }; }).then(function (b) { return api('/git/blobs', { method: 'POST', body: JSON.stringify(b) }); })
                .then(function (r) { return { path: prefix + w.path, mode: '100644', type: 'blob', sha: r.sha }; });
            })).then(function (entries) {
              deletes.forEach(function (d) {
                if (existing[prefix + d]) entries.push({ path: prefix + d, mode: '100644', type: 'blob', sha: null });
              });
              return api('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: h.tree, tree: entries }) });
            });
          })
          .then(function (tree) {
            return api('/git/commits', { method: 'POST', body: JSON.stringify({ message: message, tree: tree.sha, parents: [h.commit] }) })
              .then(function (c) {
                return api('/git/refs/heads/' + branch, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) })
                  .then(function () { last = { prev: h.commit, commit: c.sha, tree: tree.sha }; });
              });
          });
      }
    };
  }
  function Local(dir) {
    function file(path, create) {
      var parts = path.split('/'), name = parts.pop();
      return parts.reduce(function (p, d) { return p.then(function (h) { return h.getDirectoryHandle(d, { create: !!create }); }); }, Promise.resolve(dir))
        .then(function (h) { return { dir: h, name: name }; });
    }
    return {
      isGit: false,
      label: function () { return 'Папка: <b>' + esc(dir.name) + '</b>'; },
      init: function () { return file('data/site.js').then(function (f) { return f.dir.getFileHandle(f.name); }); },
      readSite: function () { return file('data/site.js').then(function (f) { return f.dir.getFileHandle(f.name); }).then(function (h) { return h.getFile(); }).then(function (f) { return f.text(); }); },
      commit: async function (writes, deletes) {
        for (var i = 0; i < writes.length; i++) {
          var f = await file(writes[i].path, true);
          var fh = await f.dir.getFileHandle(f.name, { create: true });
          var w = await fh.createWritable(); await w.write(writes[i].text != null ? writes[i].text : writes[i].blob); await w.close();
        }
        for (var j = 0; j < deletes.length; j++) {
          try { var g = await file(deletes[j]); await g.dir.removeEntry(g.name); } catch (e) {}
        }
      }
    };
  }
  function blobToB64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1]); };
      r.onerror = rej; r.readAsDataURL(blob);
    });
  }

  /* ---------------- State ---------------- */
  var store = null;
  var loadedText = '';   // data/site.js as it was when loaded
  var saved = null;      // SITE as published
  var draft = null;      // SITE with unpublished edits
  var media = {};        // slug -> { cover: {blob,url}?, frames: { name: {blob,url} } }

  function parseSite(text) {
    var w = {};
    new Function('window', text)(w);
    if (!w.SITE || !w.SITE.projects) throw new Error('data/site.js не вдалося прочитати');
    return w.SITE;
  }
  function normalizeOrder(site) {
    var have = {}; site.projects.forEach(function (p) { have[p.slug] = true; });
    var o = (site.order || []).filter(function (s) { return have[s]; });
    site.projects.forEach(function (p) { if (o.indexOf(p.slug) < 0) o.push(p.slug); });
    site.order = o;
    return site;
  }
  function loadSite() {
    return store.readSite().then(function (text) {
      loadedText = text;
      saved = normalizeOrder(parseSite(text));
      draft = clone(saved);
      media = {};
      render();
      return relink();
    });
  }
  // A preview clip that sits in the repository but is not referenced in site.js is linked back
  function relink() {
    if (!store.listFiles) return;
    return store.listFiles().then(function (files) {
      var newest = function (dir, re) {
        return files.filter(function (f) { return f.indexOf(dir) === 0 && re.test(f.slice(dir.length)); }).sort().pop();
      };
      var n = 0;
      draft.projects.forEach(function (p) {
        if (p.preview) return;
        var f = newest('img/' + p.slug + '/', /^p-[a-z0-9]+\.(mp4|webm)$/);
        if (f) { p.preview = f.split('/').pop(); n++; }
      });
      if (!draft.showreel.preview) {
        var l = newest('img/showreel/', /^loop-[a-z0-9]+\.(mp4|webm)$/);
        if (l) { draft.showreel.preview = l; n++; }
      }
      if (n) { render(); toast('Знайшов записані превʼю, які загубили привʼязку (' + n + '). Натисніть «Опублікувати», щоб повернути їх на сайт.', 'ok', 9000); }
    }).catch(function () {});
  }
  function proj(slug, site) { return (site || draft).projects.filter(function (p) { return p.slug === slug; })[0]; }
  function changedSlugs() {
    var out = {};
    draft.projects.forEach(function (p) {
      var s = proj(p.slug, saved);
      if (!s || JSON.stringify(s) !== JSON.stringify(p) || media[p.slug]) out[p.slug] = true;
    });
    saved.projects.forEach(function (p) { if (!proj(p.slug)) out[p.slug] = true; });
    return Object.keys(out);
  }
  function changeCount() {
    if (!draft) return 0;
    var n = changedSlugs().length;
    if (draft.order.join() !== saved.order.join()) n++;
    if (JSON.stringify(draft.clients) !== JSON.stringify(saved.clients)) n++;
    if (srChanged()) n++;
    if (JSON.stringify(draft.analytics || null) !== JSON.stringify(saved.analytics || null)) n++;
    return n;
  }
  function syncButtons() {
    var n = changeCount();
    $('publish').disabled = !n; $('discard').disabled = !n;
    $('publish').textContent = n ? 'Опублікувати (' + n + ')' : 'Опублікувати';
  }
  window.addEventListener('beforeunload', function (e) { if (changeCount()) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- Board ---------------- */
  var ver = Date.now();
  function imgUrl(slug, name) { return '../img/' + slug + '/' + name + '?v=' + ver; }
  function savedCover(slug) { var p = saved && proj(slug, saved); return (p && p.cover) || 'cover.jpg'; }
  function coverUrl(slug) { return media[slug] && media[slug].cover ? media[slug].cover.url : imgUrl(slug, savedCover(slug)); }
  function group(g) { return draft.order.filter(function (s) { return !!proj(s).vertical === (g === 'reels'); }); }
  function setGroup(g, list) { draft.order = g === 'reels' ? group('work').concat(list) : list.concat(group('reels')); }
  var SR = '__showreel';
  function srChanged() { return JSON.stringify(draft.showreel) !== JSON.stringify(saved.showreel) || !!media[SR]; }
  function renderShowreel() {
    var sr = draft.showreel || {};
    var src = media[SR] && media[SR].cover ? media[SR].cover.url : '../' + sr.cover + '?v=' + ver;
    $('grid-sr').innerHTML = '<div class="card" style="cursor:default"><div class="thumb"><span class="ph">Немає обкладинки</span><img src="' + esc(src) + '" alt="" data-img>' +
      (srChanged() ? '<span class="badge">ЗМІНЕНО</span>' : '') + '</div>' +
      '<div class="meta"><div class="title">Showreel</div><div class="cat">Vimeo ' + esc(sr.vimeo) + ' · ' + esc(sr.length || '') + '</div></div>' +
      '<div class="actions"><button class="edit" id="editSr">Обкладинка і посилання</button></div></div>';
    $('editSr').addEventListener('click', openShowreel);
  }
  function render() {
    renderShowreel();
    var gc = (draft.analytics && draft.analytics.goatcounter) || '';
    if (document.activeElement !== $('gcCode')) $('gcCode').value = gc;
    $('gcLink').textContent = (gc || 'ваш-код') + '.goatcounter.com';
    var changed = {}; changedSlugs().forEach(function (s) { changed[s] = true; });
    ['work', 'reels'].forEach(function (g) {
      var list = group(g);
      $('grid-' + g).innerHTML = list.map(function (slug, i) {
        var p = proj(slug), par = p.parent ? proj(p.parent) : null;
        return '<div class="card" draggable="true" data-i="' + i + '" data-slug="' + esc(slug) + '">' +
          '<div class="thumb"><span class="ph">Немає обкладинки</span><img src="' + esc(coverUrl(slug)) + '" alt="" data-img>' +
          '<span class="num">' + (i < 9 ? '0' : '') + (i + 1) + '</span>' +
          (changed[slug] ? '<span class="badge">ЗМІНЕНО</span>' : '') + '</div>' +
          '<div class="meta"><div class="title">' + esc(p.title) + '</div>' +
          (par ? '<div class="parent-tag">Частина: ' + esc(par.title) + '</div>' : '') +
          '<div class="cat">' + esc(p.client || p.category) + '</div></div>' +
          '<div class="actions">' +
          '<button class="icon" data-move="-1" aria-label="Раніше: ' + esc(p.title) + '"' + (i === 0 ? ' disabled' : '') + '>‹</button>' +
          '<button class="edit" data-edit>Редагувати</button>' +
          '<button class="icon" data-move="1" aria-label="Пізніше: ' + esc(p.title) + '"' + (i === list.length - 1 ? ' disabled' : '') + '>›</button>' +
          '</div></div>';
      }).join('') || '<p class="hint">Тут поки порожньо.</p>';
    });
    syncButtons();
  }
  var from = null, fromG = null;
  ['work', 'reels'].forEach(function (g) {
    var el = $('grid-' + g);
    el.addEventListener('click', function (e) {
      var c = e.target.closest('.card'); if (!c) return;
      if (e.target.closest('[data-edit]')) { openEditor(c.dataset.slug); return; }
      var b = e.target.closest('[data-move]'); if (!b) return;
      var list = group(g), i = +c.dataset.i, j = i + +b.dataset.move;
      if (j < 0 || j >= list.length) return;
      list.splice(j, 0, list.splice(i, 1)[0]); setGroup(g, list);
      flip(el, render);
      var again = el.querySelector('.card[data-i="' + j + '"] [data-move="' + b.dataset.move + '"]');
      if (again && !again.disabled) again.focus();
    });
    var dragEl = null, dropped = false, lastOver = null, lastSwap = 0;
    el.addEventListener('dragstart', function (e) {
      var c = e.target.closest('.card'); if (!c) return;
      from = +c.dataset.i; fromG = g; dragEl = c; dropped = false;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', c.dataset.slug); } catch (x) {}
      // the browser takes its drag picture first, then the slot is marked
      requestAnimationFrame(function () { if (dragEl === c) c.classList.add('dragging'); });
    });
    el.addEventListener('dragover', function (e) {
      if (!dragEl || fromG !== g) return;
      e.preventDefault();
      var c = e.target.closest('.card');
      if (!c || c === dragEl) return;
      var now = Date.now();
      if (c === lastOver && now - lastSwap < 350) return; // let the move finish before swapping back
      lastOver = c; lastSwap = now;
      var cards = Array.prototype.slice.call(el.querySelectorAll('.card'));
      var after = cards.indexOf(dragEl) < cards.indexOf(c);
      flip(el, function () { el.insertBefore(dragEl, after ? c.nextSibling : c); });
    });
    el.addEventListener('drop', function (e) { if (dragEl && fromG === g) { e.preventDefault(); dropped = true; } });
    el.addEventListener('dragend', function () {
      var moved = dragEl;
      from = null; dragEl = null; lastOver = null;
      if (!moved) return;
      moved.classList.remove('dragging');
      // What is on screen is the order: the card stays where it was last placed
      var list = Array.prototype.map.call(el.querySelectorAll('.card'), function (x) { return x.dataset.slug; });
      setGroup(g, list);
      render();
      if (!REDUCED) {
        var back = el.querySelector('.card[data-slug="' + moved.dataset.slug + '"]');
        if (back && back.animate) back.animate([{ transform: 'scale(.96)' }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
      }
    });
  });

  /* ---------------- Editor ---------------- */
  var dlg = $('editor'), video = $('video'), scrub = $('scrub');
  var cur = null;     // slug being edited, or null for a new project
  var wp = null;      // working copy of the project
  var wm = null;      // working media: { cover, frames: {name: {blob,url}} }
  var wTrusted = false;

  var tabsEl = document.querySelector('#editor .tabs'), tInd = document.createElement('i'), tabNow = null;
  tInd.className = 't-ind'; tInd.setAttribute('aria-hidden', 'true');
  tabsEl.insertBefore(tInd, tabsEl.firstChild); tabsEl.classList.add('has-ind');
  function placeTab(instant) {
    var on = tabsEl.querySelector('.tab[aria-selected="true"]');
    if (!on || !on.offsetWidth) return;
    if (instant) tInd.style.transition = 'none';
    tInd.style.width = on.offsetWidth + 'px'; tInd.style.height = on.offsetHeight + 'px';
    tInd.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    if (instant) { void tInd.offsetWidth; tInd.style.transition = ''; }
  }
  if ('ResizeObserver' in window) new ResizeObserver(function () { placeTab(true); }).observe(tabsEl);
  function showTab(which) {
    var prev = dlg.open ? tabNow : null; tabNow = which;
    $('tabInfo').setAttribute('aria-selected', which === 'info');
    $('tabMedia').setAttribute('aria-selected', which === 'media');
    $('paneInfo').hidden = which !== 'info';
    $('paneMedia').hidden = which !== 'media';
    if (which !== 'media') video.pause();
    var opening = !dlg.open;
    requestAnimationFrame(function () { placeTab(opening || !prev); });
    // the new pane comes in from the side of the tab you moved to
    if (prev && prev !== which && !REDUCED) {
      var pane = which === 'info' ? $('paneInfo') : $('paneMedia'), d = which === 'media' ? 1 : -1;
      if (pane.animate) pane.animate([{ opacity: 0, transform: 'translateX(' + d * 24 + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    }
  }
  $('tabInfo').addEventListener('click', function () { showTab('info'); });
  $('tabMedia').addEventListener('click', function () { showTab('media'); });

  function uniq(list) { var seen = {}; return list.filter(function (x) { if (!x || seen[x]) return false; seen[x] = true; return true; }); }
  function fillLists() {
    var cats = uniq((draft.categories || []).concat(draft.projects.map(function (p) { return p.category; })));
    $('fCategory').innerHTML = cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
    $('clientList').innerHTML = uniq((draft.clients || []).concat(draft.projects.map(function (p) { return p.client; }))).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    $('roleList').innerHTML = uniq(draft.projects.map(function (p) { return p.role; })).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    $('fParent').innerHTML = '<option value="">— окремий проєкт —</option>' + draft.order.map(function (sl) { return proj(sl); }).filter(function (p) { return p.slug !== cur && !p.parent; })
      .map(function (p) { return '<option value="' + esc(p.slug) + '">' + esc(p.title) + '</option>'; }).join('');
  }
  function setMode(isSr) {
    $('paneInfo').querySelectorAll('.form-grid > *').forEach(function (el) {
      el.hidden = isSr && !el.querySelector('#fVimeo, #fLength');
    });
    $('framesBox').hidden = isSr; $('addFrame').hidden = isSr;
    $('pvLen').innerHTML = isSr
      ? '<option value="45" selected>Весь ролик (до 45 с)</option><option value="20">20 с</option><option value="10">10 с</option>'
      : '<option value="3">3 с</option><option value="5" selected>5 с</option><option value="8">8 с</option>';
    $('pvHint').textContent = isSr
      ? 'Тиха копія шоурилу без звуку. Вона грає на сайті одразу, щойно людина відкрила сторінку. Поставте відео на початок і натисніть «Записати».'
      : 'Короткий кліп без звуку. На сайті він грає, коли наводиш мишку на картку. Поставте відео на початок потрібного фрагмента й натисніть «Записати».';
    $('tabMedia').textContent = isSr ? 'Обкладинка' : 'Обкладинка і кадри';
  }
  function openShowreel() {
    cur = SR;
    var sr = draft.showreel || {};
    wp = { title: 'Showreel', vimeo: sr.vimeo || '', length: sr.length || '', frames: [] };
    wm = { cover: media[SR] && media[SR].cover || null, frames: {}, preview: media[SR] && media[SR].preview || null, pvRemoved: !!(media[SR] && media[SR].pvRemoved) };
    setMode(true);
    $('edTitle').textContent = 'Showreel';
    $('fVimeo').value = wp.vimeo; $('fLength').value = wp.length;
    $('edDelete').hidden = true;
    resetVideo(); showTab('media'); drawMedia(); dlg.showModal();
  }
  function openEditor(slug) {
    setMode(false);
    cur = slug || null;
    if (cur) {
      wp = clone(proj(cur));
      var m = media[cur] || {};
      wm = { cover: m.cover || null, frames: Object.assign({}, m.frames || {}), preview: m.preview || null, pvRemoved: false };
    } else {
      wp = { slug: '', title: '', subtitle: '', client: '', category: (draft.categories || [''])[0], role: '', format: '16:9', length: '', vimeo: '', vertical: false, brief: '', did: '', frames: [] };
      wm = { cover: null, frames: {}, preview: null, pvRemoved: false };
    }
    fillLists();
    $('edTitle').textContent = cur ? wp.title : 'Нове відео';
    $('fTitle').value = wp.title || '';
    $('fSubtitle').value = wp.subtitle || '';
    $('fVimeo').value = wp.vimeo || '';
    if (wp.category && !Array.prototype.some.call($('fCategory').options, function (o) { return o.value === wp.category; })) $('fCategory').insertAdjacentHTML('beforeend', '<option>' + esc(wp.category) + '</option>');
    $('fCategory').value = wp.category || '';
    $('fClient').value = wp.client || '';
    $('fRole').value = wp.role || '';
    $('fFormat').value = wp.format || '';
    $('fLength').value = wp.length || '';
    $('fVertical').checked = !!wp.vertical;
    $('fParent').value = wp.parent || '';
    $('fBrief').value = wp.brief || '';
    $('fDid').value = wp.did || '';
    $('fQuote').value = wp.quote ? wp.quote.text : '';
    $('fQuoteSrc').value = wp.quote ? wp.quote.source : '';
    wTrusted = !!wp.client && (draft.clients || []).indexOf(wp.client) >= 0;
    $('fTrusted').checked = wTrusted;
    $('edDelete').hidden = !cur;
    resetVideo();
    showTab('info');
    drawMedia();
    dlg.showModal();
    $('fTitle').focus();
  }
  function vimeoId(v) { var m = String(v || '').match(/(\d{5,})/); return m ? m[1] : ''; }
  function slugify(s) {
    var map = { а:'a',б:'b',в:'v',г:'h',ґ:'g',д:'d',е:'e',є:'ie',ж:'zh',з:'z',и:'y',і:'i',ї:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ь:'',ю:'iu',я:'ia' };
    var out = String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[а-яіїєґ]/g, function (c) { return map[c] || ''; })
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    return out || 'video';
  }
  function readForm() {
    wp.title = $('fTitle').value.trim();
    wp.subtitle = $('fSubtitle').value.trim();
    wp.vimeo = vimeoId($('fVimeo').value);
    wp.category = $('fCategory').value;
    wp.client = $('fClient').value.trim();
    wp.role = $('fRole').value.trim();
    wp.format = $('fFormat').value.trim();
    wp.length = $('fLength').value.trim();
    wp.vertical = $('fVertical').checked;
    if ($('fParent').value) wp.parent = $('fParent').value; else delete wp.parent;
    wp.brief = $('fBrief').value.trim();
    wp.did = $('fDid').value.trim();
    var q = $('fQuote').value.trim();
    if (q) wp.quote = { text: q, source: $('fQuoteSrc').value.trim() }; else delete wp.quote;
    wTrusted = $('fTrusted').checked;
  }
  // A frame grab takes a moment; closing waits for it, so a quick "cover, then Done" never loses the frame
  var pending = Promise.resolve();
  function closeEditor(apply) { var go = function () { finishEditor(apply); }; pending.then(go, go); }
  function finishEditor(apply) {
    if (apply && cur === SR) {
      var id = vimeoId($('fVimeo').value);
      if (!id) { showTab('info'); toast('Вставте посилання на шоурил у Vimeo.', 'err'); return; }
      draft.showreel = Object.assign({}, draft.showreel, { vimeo: id, length: $('fLength').value.trim() });
      if (wm.cover) {
        if (!wm.cover.name) wm.cover.name = 'cover-' + Date.now().toString(36) + '.jpg';
        draft.showreel.cover = 'img/showreel/' + wm.cover.name;
        media[SR] = wm;
      } else { draft.showreel.cover = saved.showreel.cover; }
      if (wm.preview) {
        if (!wm.preview.name) wm.preview.name = 'loop-' + Date.now().toString(36) + '.' + wm.preview.ext;
        draft.showreel.preview = 'img/showreel/' + wm.preview.name;
      } else if (wm.pvRemoved) delete draft.showreel.preview;
      if (wm.cover || wm.preview) media[SR] = wm; else delete media[SR];
      render(); video.pause(); dlg.close(); return;
    }
    if (apply) {
      readForm();
      if (!wp.title) { showTab('info'); toast('Впишіть назву відео.', 'err'); $('fTitle').focus(); return; }
      if (!wp.vimeo) { showTab('info'); toast('Вставте посилання на відео у Vimeo.', 'err'); $('fVimeo').focus(); return; }
      if (!cur) {
        var base = slugify(wp.title), s = base, n = 2;
        while (proj(s) || (saved && proj(s, saved))) s = base + '-' + n++;
        wp.slug = s;
        draft.projects.push(wp);
        if (wp.vertical) draft.order.push(s); else draft.order.unshift(s);
        // keep the order: new work goes first in Work, new vertical video first in Social
        if (wp.vertical) { var r = group('reels'); r.splice(r.indexOf(s), 1); r.unshift(s); setGroup('reels', r); }
      } else {
        var i = draft.projects.indexOf(proj(cur));
        draft.projects[i] = wp;
      }
      // a new cover gets a new file name, so browsers show it right away
      // The small copy for cards sits next to it
      if (wm.cover) {
        if (!wm.cover.name) wm.cover.name = 'cover-' + Date.now().toString(36) + '.jpg';
        wp.cover = wm.cover.name; wp.thumb = wm.cover.name.replace(/\.jpg$/, '.sm.jpg');
      } else {
        var sp0 = proj(wp.slug, saved);
        if (sp0 && sp0.cover) wp.cover = sp0.cover; else delete wp.cover;
        if (sp0 && sp0.thumb) wp.thumb = sp0.thumb; else delete wp.thumb;
      }
      if (wm.preview) { if (!wm.preview.name) wm.preview.name = 'p-' + Date.now().toString(36) + '.' + wm.preview.ext; wp.preview = wm.preview.name; }
      else if (wm.pvRemoved) delete wp.preview;
      // keep frames list and media in sync
      Object.keys(wm.frames).forEach(function (name) { if (wp.frames.indexOf(name) < 0) delete wm.frames[name]; });
      if (wm.cover || wm.preview || Object.keys(wm.frames).length) media[wp.slug] = wm; else delete media[wp.slug];
      // TRUSTED BY
      draft.clients = draft.clients || [];
      var at = draft.clients.indexOf(wp.client);
      var usedElsewhere = draft.projects.some(function (p) { return p !== wp && p.client === wp.client; });
      if (wTrusted && wp.client && at < 0) draft.clients.push(wp.client);
      if (!wTrusted && at >= 0 && !usedElsewhere) draft.clients.splice(at, 1);
      render();
    }
    video.pause();
    dlg.close();
  }
  $('edDone').addEventListener('click', function () { closeEditor(true); });
  $('edClose').addEventListener('click', function () { closeEditor(true); });
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeEditor(true); });
  $('fTitle').addEventListener('input', function () { $('edTitle').textContent = $('fTitle').value || (cur ? '' : 'Нове відео'); });
  $('fVertical').addEventListener('change', function () {
    var f = $('fFormat');
    if ($('fVertical').checked && (!f.value || f.value === '16:9')) f.value = '9:16';
    if (!$('fVertical').checked && (!f.value || f.value === '9:16')) f.value = '16:9';
    readForm(); drawMedia();
  });
  // Delete right away, with an undo instead of a confirmation dialog
  $('edDelete').addEventListener('click', function () {
    if (!cur) return;
    var slug = cur, title = wp.title;
    var snapDraft = clone(draft), snapMedia = media[slug];
    video.pause(); dlg.close();
    var card = document.querySelector('.card[data-slug="' + slug + '"]');
    var apply = function () {
      var grid = card && card.parentNode;
      var go = function () {
        draft.projects = draft.projects.filter(function (p) { return p.slug !== slug; });
        draft.order = draft.order.filter(function (s) { return s !== slug; });
        draft.projects.forEach(function (p) { if (p.parent === slug) delete p.parent; });
        delete media[slug];
        render();
      };
      if (grid) flip(grid, go); else go();
    };
    if (card && !REDUCED) { card.classList.add('leaving'); setTimeout(apply, 220); } else apply();
    toast('«' + title + '» видалено', 'ok', 7000, { label: 'Повернути', run: function () {
      draft = snapDraft; if (snapMedia) media[slug] = snapMedia;
      flip($('board'), render);
      var back = document.querySelector('.card[data-slug="' + slug + '"]');
      if (back) { back.classList.add('arriving'); back.scrollIntoView({ block: 'nearest', behavior: REDUCED ? 'auto' : 'smooth' }); }
    } });
  });

  function frameUrl(name) { return wm.frames[name] ? wm.frames[name].url : imgUrl(cur, name); }
  function drawMedia() {
    var v = !!wp.vertical;
    $('coverBox').classList.toggle('v', v);
    $('tray').classList.toggle('v', v);
    var src = wm.cover ? wm.cover.url : (cur === SR ? '../' + saved.showreel.cover + '?v=' + ver : cur ? imgUrl(cur, savedCover(cur)) : '');
    $('coverBox').innerHTML = src ? '<span class="ph">Немає обкладинки. Відкрийте відео й натисніть «Зробити обкладинкою».</span><img src="' + esc(src) + '" alt="Обкладинка" data-img style="position:relative">'
      : '<span class="ph">Відкрийте відео й натисніть «Зробити обкладинкою».</span>';
    $('coverReset').hidden = !wm.cover || !cur;
    var pvSrc = wm.preview ? wm.preview.url : wm.pvRemoved ? '' :
      cur === SR ? (draft.showreel.preview ? '../' + draft.showreel.preview + '?v=' + ver : '') :
      (cur && wp.preview ? imgUrl(cur, wp.preview) : '');
    $('pvBox').classList.toggle('v', v);
    $('pvBox').innerHTML = pvSrc ? '<video src="' + esc(pvSrc) + '" muted loop autoplay playsinline></video>'
      : '<span class="ph">Превʼю ще немає.</span>';
    $('pvRemove').hidden = !pvSrc;
    if (cur === SR) return;
    $('tray').innerHTML = wp.frames.length ? wp.frames.map(function (f, i) {
      return '<div class="fr"><img src="' + esc(frameUrl(f)) + '" alt="Кадр ' + (i + 1) + '">' +
        '<span class="n">' + (i + 1) + '</span>' + (wm.frames[f] ? '<span class="new">НОВИЙ</span>' : '') +
        '<button class="x" data-del="' + i + '" aria-label="Прибрати кадр ' + (i + 1) + '">✕</button>' +
        '<span class="mv"><button data-up="' + i + '" aria-label="Раніше">‹</button><button data-down="' + i + '" aria-label="Пізніше">›</button></span></div>';
    }).join('') : '<p class="empty">Кадрів поки немає. Відкрийте відео і натисніть «Додати в кадри».</p>';
    $('fcount').textContent = wp.frames.length ? '(' + wp.frames.length + ')' : '';
  }
  $('coverReset').addEventListener('click', function () { wm.cover = null; drawMedia(); });
  $('pvRemove').addEventListener('click', function () { wm.preview = null; wm.pvRemoved = true; drawMedia(); });
  $('tray').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var i, fr = wp.frames;
    if (b.dataset.del != null) {
      var at = +b.dataset.del, gone = fr.splice(at, 1)[0], keep = wm.frames[gone];
      drawMedia();
      toast('Кадр прибрано', 'ok', 6000, { label: 'Повернути', run: function () {
        fr.splice(Math.min(at, fr.length), 0, gone); if (keep) wm.frames[gone] = keep;
        drawMedia();
        var el = $('tray').children[at]; if (el) el.classList.add('arriving');
      } });
      return;
    }
    else if (b.dataset.up != null && (i = +b.dataset.up) > 0) fr.splice(i - 1, 0, fr.splice(i, 1)[0]);
    else if (b.dataset.down != null && (i = +b.dataset.down) < fr.length - 1) fr.splice(i + 1, 0, fr.splice(i, 1)[0]);
    drawMedia();
  });

  // Video
  function resetVideo() {
    video.pause();
    if (video.src) { URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.load(); }
    video.hidden = true; $('drop').hidden = false; $('otherFile').hidden = true;
    ['play', 'back1s', 'backF', 'fwdF', 'fwd1s', 'setCover', 'addFrame', 'pvRec'].forEach(function (id) { $(id).disabled = true; });
    scrub.disabled = true; scrub.value = 0; $('tc').textContent = '00:00:00:00';
  }
  function loadVideo(file) {
    if (!file || !/^video\//.test(file.type)) { toast('Це не відеофайл. Оберіть mp4 або mov.', 'err'); return; }
    if (video.src) URL.revokeObjectURL(video.src);
    video.src = URL.createObjectURL(file); video.hidden = false; $('drop').hidden = true; $('otherFile').hidden = false;
  }
  $('file').addEventListener('change', function (e) { loadVideo(e.target.files[0]); e.target.value = ''; });
  $('otherFile').addEventListener('click', function () { $('file').click(); });
  var stage = $('stage');
  stage.addEventListener('dragover', function (e) { e.preventDefault(); $('drop').classList.add('over'); });
  stage.addEventListener('dragleave', function () { $('drop').classList.remove('over'); });
  stage.addEventListener('drop', function (e) { e.preventDefault(); $('drop').classList.remove('over'); loadVideo(e.dataTransfer.files[0]); });
  video.addEventListener('loadedmetadata', function () {
    ['play', 'back1s', 'backF', 'fwdF', 'fwd1s', 'setCover', 'addFrame', 'pvRec'].forEach(function (id) { $(id).disabled = false; });
    scrub.disabled = false; video.currentTime = Math.min(1, video.duration / 2);
  });
  function fps() { return parseFloat($('fps').value); }
  function seek(t) { video.pause(); video.currentTime = Math.max(0, Math.min(video.duration - 0.001, t)); }
  function tc(t) {
    var f = fps(), total = Math.round(t * f), fr = Math.round(f), ff = total % fr, s = Math.floor(total / fr);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60) + ':' + p(ff);
  }
  function sync() {
    $('tc').textContent = tc(video.currentTime);
    if (video.duration) scrub.value = Math.round(video.currentTime / video.duration * 1000);
    $('play').textContent = video.paused ? 'Play' : 'Pause';
  }
  ['timeupdate', 'seeked', 'play', 'pause'].forEach(function (ev) { video.addEventListener(ev, sync); });
  scrub.addEventListener('input', function () { seek(scrub.value / 1000 * video.duration); });
  $('play').addEventListener('click', function () { video.paused ? video.play() : video.pause(); });
  $('back1s').addEventListener('click', function () { seek(video.currentTime - 1); });
  $('fwd1s').addEventListener('click', function () { seek(video.currentTime + 1); });
  $('backF').addEventListener('click', function () { seek(video.currentTime - 1 / fps()); });
  $('fwdF').addEventListener('click', function () { seek(video.currentTime + 1 / fps()); });
  dlg.addEventListener('keydown', function (e) {
    if (video.hidden || $('paneMedia').hidden) return;
    var a = document.activeElement;
    if (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && a.type !== 'range') return;
    var k = e.key;
    if (k === ' ') { e.preventDefault(); $('play').click(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); seek(video.currentTime - (e.shiftKey ? 1 : 1 / fps())); }
    else if (k === 'ArrowRight') { e.preventDefault(); seek(video.currentTime + (e.shiftKey ? 1 : 1 / fps())); }
    else if (/^[cCсС]$/.test(k)) (pending = grab().then(setCover));
    else if (/^[fFаА]$/.test(k) && cur !== SR) (pending = grab().then(addFrame));
  });
  function grab() {
    video.pause();
    var w = video.videoWidth, h = video.videoHeight, s = Math.min(1, 1600 / Math.max(w, h));
    var c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    var ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(video, 0, 0, c.width, c.height);
    // small copy for cards: 800 px wide for 16:9, 540 px for vertical
    var sw = Math.min(c.width, h > w ? 540 : 800), c2 = document.createElement('canvas');
    c2.width = sw; c2.height = Math.round(c.height * sw / c.width);
    var x2 = c2.getContext('2d'); x2.imageSmoothingQuality = 'high'; x2.drawImage(c, 0, 0, c2.width, c2.height);
    return new Promise(function (res) {
      c.toBlob(function (b) { c2.toBlob(function (b2) { res({ blob: b, url: URL.createObjectURL(b), sm: b2 }); }, 'image/jpeg', 0.8); }, 'image/jpeg', 0.86);
    });
  }

  /* Preview clip: the chosen fragment is re-recorded small and silent, right in the browser */
  function recType() {
    var t = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    if (!window.MediaRecorder) return '';
    for (var i = 0; i < t.length; i++) if (MediaRecorder.isTypeSupported(t[i])) return t[i];
    return '';
  }
  var recording = false;

  // Main path: frame by frame through WebCodecs into a regular MP4 (H.264, moov at the start),
  // which plays everywhere, iPhone included. MediaRecorder below is only a fallback.
  function seekTo(t) {
    return new Promise(function (res) {
      var done = false, fin = function () { if (done) return; done = true; video.removeEventListener('seeked', fin); res(); };
      video.addEventListener('seeked', fin);
      video.currentTime = t;
      setTimeout(fin, 3000);
    });
  }
  async function encodePreview(seconds, longSide, bitrate, onProgress) {
    var w = video.videoWidth, h = video.videoHeight, s = Math.min(1, longSide / Math.max(w, h));
    var W = Math.round(w * s / 2) * 2, H = Math.round(h * s / 2) * 2;
    var fpsOut = Math.min(30, Math.round(parseFloat($('fps').value)) || 25);
    var start = video.currentTime, end = Math.min(video.duration, start + seconds);
    if (end - start < 0.5) throw new Error('до кінця відео лишилось замало. Поставте відео раніше');
    var config = null, codecs = ['avc1.4d401f', 'avc1.4d4028', 'avc1.42001f', 'avc1.42002a'];
    for (var k = 0; k < codecs.length && !config; k++) {
      var c0 = { codec: codecs[k], width: W, height: H, bitrate: bitrate, framerate: fpsOut, avc: { format: 'avc' }, latencyMode: 'quality' };
      try { if ((await VideoEncoder.isConfigSupported(c0)).supported) config = c0; } catch (e) {}
    }
    if (!config) throw new Error('браузер не має кодека H.264');
    var muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: W, height: H, frameRate: fpsOut },
      fastStart: 'in-memory', firstTimestampBehavior: 'offset'
    });
    var failure = null;
    var enc = new VideoEncoder({ output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); }, error: function (e) { failure = e; } });
    enc.configure(config);
    var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    var step = 1e6 / fpsOut, count = 0, lastTs = -1;
    var grabFrame = function (mediaTime) {
      var ts = Math.round((mediaTime - start) * 1e6);
      if (ts <= lastTs) return;
      lastTs = ts;
      ctx.drawImage(video, 0, 0, W, H);
      var frame = new VideoFrame(canvas, { timestamp: ts, duration: Math.round(step) });
      enc.encode(frame, { keyFrame: count % (fpsOut * 2) === 0 });
      frame.close(); count++;
      onProgress(Math.min(1, (mediaTime - start) / (end - start)));
    };
    try {
      video.pause();
      await seekTo(start);
      if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
        // Real time: every frame the player shows is encoded with its own time
        await new Promise(function (res, rej) {
          var finished = false;
          var stop = function () { if (finished) return; finished = true; video.pause(); res(); };
          var onFrame = function (now, meta) {
            if (finished) return;
            if (failure) { finished = true; video.pause(); rej(failure); return; }
            if (meta.mediaTime >= end - 0.001) { stop(); return; }
            grabFrame(meta.mediaTime);
            video.requestVideoFrameCallback(onFrame);
          };
          video.addEventListener('ended', stop, { once: true });
          video.muted = true;
          video.requestVideoFrameCallback(onFrame);
          var pr = video.play(); if (pr && pr.catch) pr.catch(function (e) { finished = true; rej(e); });
          setTimeout(stop, (end - start) * 1000 + 8000);
        });
      } else {
        // Older browsers: seek frame by frame (slower)
        var n = Math.max(1, Math.round((end - start) * fpsOut));
        for (var i = 0; i < n; i++) {
          if (failure) throw failure;
          await seekTo(start + i / fpsOut);
          grabFrame(start + i / fpsOut);
          while (enc.encodeQueueSize > 4) await new Promise(function (r) { setTimeout(r, 5); });
        }
      }
      if (!count) throw new Error('не вдалося взяти жодного кадру');
      await enc.flush();
      if (failure) throw failure;
      muxer.finalize();
    } finally {
      try { enc.close(); } catch (e) {}
      video.currentTime = start;
    }
    var blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    return { blob: blob, url: URL.createObjectURL(blob), ext: 'mp4' };
  }
  function recordPreview(seconds, longSide, bitrate, onProgress) {
    if (window.VideoEncoder && window.VideoFrame && window.Mp4Muxer) return encodePreview(seconds, longSide, bitrate, onProgress);
    return recordPreviewLive(seconds, longSide, bitrate, onProgress);
  }
  function recordPreviewLive(seconds, longSide, bitrate, onProgress) {
    return new Promise(function (res, rej) {
      var type = recType();
      if (!type || !HTMLCanvasElement.prototype.captureStream) { rej(new Error('цей браузер не вміє записувати відео. Відкрийте адмінку в Chrome')); return; }
      var w = video.videoWidth, h = video.videoHeight, s = Math.min(1, longSide / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.round(w * s / 2) * 2; c.height = Math.round(h * s / 2) * 2;
      var ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
      var start = video.currentTime, end = Math.min(video.duration, start + seconds);
      if (end - start < 0.5) { rej(new Error('до кінця відео лишилось замало. Поставте відео раніше')); return; }
      ctx.drawImage(video, 0, 0, c.width, c.height);
      var stream = c.captureStream(30), rec, chunks = [], done = false;
      try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate }); } catch (e) { rej(e); return; }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = function () { rej(new Error('запис перервався')); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        video.currentTime = start;
        var blob = new Blob(chunks, { type: type.split(';')[0] });
        if (!blob.size) { rej(new Error('запис вийшов порожнім')); return; }
        res({ blob: blob, url: URL.createObjectURL(blob), ext: /mp4/.test(type) ? 'mp4' : 'webm' });
      };
      var finish = function () { if (done) return; done = true; video.pause(); if (rec.state !== 'inactive') rec.stop(); };
      var draw = function () {
        if (done) return;
        ctx.drawImage(video, 0, 0, c.width, c.height);
        onProgress(Math.min(1, (video.currentTime - start) / (end - start)));
        if (video.currentTime >= end - 0.04 || video.ended) { finish(); return; }
        requestAnimationFrame(draw);
      };
      video.muted = true;
      rec.start(250);
      var pr = video.play();
      (pr && pr.then ? pr : Promise.resolve()).then(function () { requestAnimationFrame(draw); }, function (e) { finish(); rej(e); });
      setTimeout(finish, (end - start) * 1000 + 6000);
    });
  }
  $('pvRec').addEventListener('click', function () {
    if (recording) return;
    recording = true;
    var btn = $('pvRec'), label = btn.textContent, isSr = cur === SR;
    btn.disabled = true;
    recordPreview(parseFloat($('pvLen').value), isSr ? 1280 : 720, isSr ? 1800000 : 900000, function (k) { btn.textContent = 'Записую… ' + Math.round(k * 100) + '%'; })
      .then(function (clip) {
        wm.preview = clip; wm.pvRemoved = false; drawMedia();
        toast('Превʼю готове: ' + (clip.blob.size / 1048576).toFixed(1) + ' МБ', 'ok', 3000);
      }, function (e) { toast('Не вдалося записати превʼю: ' + e.message + '.', 'err', 7000); })
      .then(function () { recording = false; btn.textContent = label; btn.disabled = video.hidden; });
  });
  function setCover(f) { wm.cover = f; drawMedia(); toast('Обкладинку вибрано: ' + tc(video.currentTime), 'ok', 2000); }
  var fn = 0;
  function addFrame(f) {
    var name = 'f' + Date.now().toString(36) + (fn++ % 10) + '.jpg';
    wm.frames[name] = f; wp.frames.push(name); drawMedia();
    toast('Кадр додано: ' + tc(video.currentTime), 'ok', 2000);
  }
  $('setCover').addEventListener('click', function () { (pending = grab().then(setCover)); });
  $('addFrame').addEventListener('click', function () { (pending = grab().then(addFrame)); });

  $('addProject').addEventListener('click', function () { openEditor(null); });
  $('gcCode').addEventListener('input', function () {
    var code = $('gcCode').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.goatcounter\.com.*$/, '').replace(/[^a-z0-9-]/g, '');
    if (code) draft.analytics = { goatcounter: code }; else delete draft.analytics;
    $('gcLink').textContent = (code || 'ваш-код') + '.goatcounter.com';
    syncButtons();
  });

  /* ---------------- Publish ---------------- */
  $('publish').addEventListener('click', function () {
    var btn = $('publish'), published = ''; btn.disabled = true; btn.textContent = 'Публікую…';
    $('board').inert = true; // no edits until the fresh state is loaded back
    var writes = [], deletes = [];
    Object.keys(media).forEach(function (slug) {
      var p = proj(slug); if (!p) return;
      var m = media[slug];
      if (m.cover) {
        writes.push({ path: 'img/' + slug + '/' + p.cover, blob: m.cover.blob });
        if (m.cover.sm && p.thumb) writes.push({ path: 'img/' + slug + '/' + p.thumb, blob: m.cover.sm });
      }
      if (m.preview && p.preview === m.preview.name) writes.push({ path: 'img/' + slug + '/' + p.preview, blob: m.preview.blob });
      Object.keys(m.frames).forEach(function (name) {
        if (p.frames.indexOf(name) >= 0) writes.push({ path: 'img/' + slug + '/' + name, blob: m.frames[name].blob });
      });
    });
    if (media[SR] && media[SR].cover) {
      writes.push({ path: draft.showreel.cover, blob: media[SR].cover.blob });
      // the same frame also goes to cover.jpg, which link previews (Upwork, Messenger) use
      writes.push({ path: 'img/showreel/cover.jpg', blob: media[SR].cover.blob });
      if (saved.showreel.cover && saved.showreel.cover !== draft.showreel.cover && !/\/cover\.jpg$/.test(saved.showreel.cover)) deletes.push(saved.showreel.cover);
    }
    if (media[SR] && media[SR].preview) writes.push({ path: draft.showreel.preview, blob: media[SR].preview.blob });
    if (saved.showreel.preview && saved.showreel.preview !== draft.showreel.preview) deletes.push(saved.showreel.preview);
    saved.projects.forEach(function (sp) {
      var dp = proj(sp.slug);
      ['thumb', 'preview'].forEach(function (k) { if (sp[k] && (!dp || dp[k] !== sp[k])) deletes.push('img/' + sp.slug + '/' + sp[k]); });
      var sc = sp.cover || 'cover.jpg';
      if (dp && (dp.cover || 'cover.jpg') !== sc) deletes.push('img/' + sp.slug + '/' + sc);
      if (!dp) { deletes.push('p/' + sp.slug + '.html'); deletes.push('img/' + sp.slug + '/' + sc); (sp.frames || []).forEach(function (f) { deletes.push('img/' + sp.slug + '/' + f); }); return; }
      (sp.frames || []).forEach(function (f) { if (dp.frames.indexOf(f) < 0) deletes.push('img/' + sp.slug + '/' + f); });
    });
    // Old working files that are no longer used on the site
    deletes.push('tools/arrange.html', 'tools/frame-picker.html', 'index.txt', 'assets/style.txt');
    var template = '';
    fetch('../project.html', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }).then(function (t) {
      template = t; return store.readSite();
    }).then(function (text) {
      if (text !== loadedText && !window.confirm('data/site.js на GitHub змінився після того, як ви відкрили адмінку (можливо, ви редагували його вручну). Перезаписати його вашими змінами з адмінки?')) throw new Error('скасовано');
      var out = serializeSite(draft);
      parseSite(out); // safety check before writing
      published = out;
      writes.push({ path: 'data/site.js', text: out });
      // Map of the site for search engines, rebuilt on every publish
      var base = siteBase();
      if (base) {
        var x = function (u) { return u.replace(/&/g, '&amp;'); };
        var urls = [base].concat(draft.order.map(function (sl) { return base + 'p/' + encodeURIComponent(sl) + '.html'; }));
        writes.push({ path: 'sitemap.xml', text: '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          urls.map(function (u) { return '  <url><loc>' + x(u) + '</loc></url>'; }).join('\n') + '\n</urlset>\n' });
        writes.push({ path: 'robots.txt', text: 'User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ' + base + 'sitemap.xml\n' });
      }
      // A page with its own link preview for every project
      if (base && template) draft.projects.forEach(function (p) {
        writes.push({ path: 'p/' + p.slug + '.html', text: projectPage(template, draft, p, base) });
      });
      return store.commit(writes, deletes, 'Update portfolio from admin');
    }).then(function () {
      ver = Date.now();
      toast(store.isGit ? 'Опубліковано. Сайт оновиться за 1–2 хвилини.' : 'Збережено в папку сайту.', 'ok', 6000);
      // What was just written is the new published state; no read-back that could return an older copy
      loadedText = published; saved = normalizeOrder(parseSite(published)); draft = clone(saved); media = {};
      render();
    }).catch(function (err) {
      toast('Не вдалося опублікувати: ' + err.message, 'err', 8000);
      syncButtons();
    }).then(function () { $('board').inert = false; });
  });
  // Public address of the site, worked out from where the admin panel is opened
  function siteBase() {
    if (!/^https:$/.test(location.protocol) || /^(localhost|127\.)/.test(location.hostname)) return '';
    return location.origin + location.pathname.replace(/admin\/(index\.html)?$/, '');
  }
  $('discard').addEventListener('click', function () {
    if (!window.confirm('Скасувати всі неопубліковані зміни?')) return;
    draft = clone(saved); media = {}; render();
  });

  /* ---------------- Connect ---------------- */
  function guessRepo() {
    var m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (!m) return '';
    var seg = location.pathname.split('/').filter(Boolean)[0];
    return m[1] + '/' + (seg && seg !== 'admin' ? seg : m[1] + '.github.io');
  }
  function start(s) {
    return s.init().then(function () {
      store = s;
      $('setup').hidden = true; $('board').hidden = false;
      $('conn').innerHTML = s.label() + ' · <a href="#" id="logout">відключити</a>';
      $('logout').addEventListener('click', function (e) {
        e.preventDefault();
        if (changeCount() && !window.confirm('Є неопубліковані зміни. Все одно відключити?')) return;
        saveToken(null, false); lsSet('pa_token', null); location.reload();
      });
      return loadSite();
    });
  }
  function showSetup(msg) {
    $('setup').hidden = false; $('board').hidden = true;
    $('repo').value = lsGet('pa_repo') || guessRepo();
    if (msg) { $('setupStatus').textContent = msg; $('setupStatus').className = 'status err'; }
  }
  $('connect').addEventListener('click', function () {
    var repo = $('repo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '');
    var token = $('token').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $('setupStatus').textContent = 'Впишіть репозиторій у форматі логін/назва.'; $('setupStatus').className = 'status err'; return; }
    if (!token) { $('setupStatus').textContent = 'Вставте ключ доступу.'; $('setupStatus').className = 'status err'; return; }
    $('setupStatus').textContent = 'Перевіряю…'; $('setupStatus').className = 'status';
    start(GitHub(repo, token)).then(function () {
      lsSet('pa_repo', repo); saveToken(token, $('remember').checked);
    }).catch(function (e) { showSetup('Не вдалося підключитись: ' + e.message + '.'); });
  });
  $('localMode').addEventListener('click', function () {
    if (!('showDirectoryPicker' in window)) { $('setupStatus').textContent = 'Робота з папкою працює лише в Chrome або Edge.'; $('setupStatus').className = 'status err'; return; }
    window.showDirectoryPicker({ id: 'portfolio-site', mode: 'readwrite' }).then(function (dir) {
      return start(Local(dir));
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      showSetup('Це не папка сайту: оберіть папку, де лежить index.html і папка data.');
    });
  });

  var t = getToken(), r = lsGet('pa_repo');
  if (t && r) {
    $('conn').textContent = 'Підключаюсь…';
    start(GitHub(r, t)).catch(function (e) { $('conn').textContent = ''; showSetup('Не вдалося підключитись: ' + e.message + '.'); });
  } else showSetup();
})();
