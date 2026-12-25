/* Builds p/<slug>.html, a page for every project. Its title, description and cover are written
   into the file itself, because Messenger, WhatsApp, LinkedIn and Google read them without running scripts. */
(function (root) {
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function put(html, re, value) {
    if (!re.test(html)) throw new Error('project.html: ' + re);
    return html.replace(re, function (all, a, b) { return a + value + b; });
  }
  // template: text of project.html, base: public address of the site with a slash at the end
  function projectPage(template, site, p, base) {
    var title = p.title + ' — ' + site.name;
    var desc = String(p.did || p.brief || ((p.role || 'Video') + ' for ' + (p.client || p.title))).replace(/\s+/g, ' ').trim();
    if (desc.length > 155) desc = desc.slice(0, 154).replace(/[\s,.;:(]+\S*$/, '') + '…';
    var url = base + 'p/' + encodeURIComponent(p.slug) + '.html';
    var h = template;
    h = put(h, /(<meta charset="utf-8">\n<meta http-equiv[^\n]*\n)()/, '<base href="../">\n');
    h = put(h, /(<title>)[^<]*(<\/title>)/, esc(title));
    h = put(h, /(<meta name="description" content=")[^"]*(">)/, esc(desc));
    h = put(h, /(<link rel="canonical" href=")[^"]*(">)/, esc(url));
    h = put(h, /(<meta property="og:url" content=")[^"]*(">)/, esc(url));
    h = put(h, /(<meta property="og:title" content=")[^"]*(">)/, esc(title));
    h = put(h, /(<meta property="og:description" content=")[^"]*(">)/, esc(desc));
    h = put(h, /(<meta property="og:image" content=")[^"]*(">)/, esc(base + 'img/' + p.slug + '/' + (p.cover || 'cover.jpg')));
    h = put(h, /(<body data-page="project")(>)/, ' data-slug="' + esc(p.slug) + '"');
    h = put(h, /(<main id="project">)(<\/main>)/, '<section class="wrap p-head"><h1>' + esc(p.title) + '</h1>' + (p.subtitle ? '<p class="sub">' + esc(p.subtitle) + '</p>' : '') + '</section>');
    return h;
  }
  root.projectPage = projectPage;
})(typeof window !== 'undefined' ? window : module.exports);
