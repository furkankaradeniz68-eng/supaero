// Builds the blog from content/blog/<id>/{meta.json,de.html,en.html}.
//   node scripts/build-blog.mjs           validate + write blog/ and sitemap.xml
//   node scripts/build-blog.mjs --check   validate only
// No dependencies. Any validation error stops the build before a file is written.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'content/blog');
const SITE = 'https://www.supaero.de';
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

export const TOPICS = ['fluid-transfer', 'aktuelles', 'an-adapter', 'aerospace-uav', 'produktvorteile', 'preise-rohstoffe', 'motorsport', 'luftfahrt', 'aluminium'];

const T = {
  de: {
    base: '/blog', home: 'Startseite', blog: 'Blog', locale: 'de-DE',
    h1: 'Wissen rund um Fluid-Transfer-Systeme',
    intro: 'Fachartikel zu AN-Fittings, PTFE-Schläuchen, Adaptern und Aluminium – für Motorsport, Luftfahrt, UAV und Industrie.',
    title: 'Blog: AN-Fittings, PTFE-Schläuche & Adapter | supAero',
    desc: 'Fachwissen zu AN-Fittings, PTFE-Schläuchen, Adaptern und Aluminium: verständlich erklärt, mit Quellen, für Motorsport, Luftfahrt, UAV und Industrie.',
    sources: 'Quellen', accessed: 'abgerufen am', faq: 'Häufige Fragen', more: 'Weitere Artikel', read: 'Artikel lesen', min: 'Min. Lesezeit', flag: 'de',
    ctaT: 'Sie planen ein Leitungssystem?', ctaP: 'Unser technisches Team hilft bei der Auswahl von Schlauch, Fitting und Adapter.', ctaB: 'Anfrage senden',
  },
  en: {
    base: '/blog/en', home: 'Home', blog: 'Blog', locale: 'en-GB',
    h1: 'Fluid Transfer System Know-how',
    intro: 'Technical articles on AN fittings, PTFE hoses, adapters and aluminium – for motorsport, aerospace, UAV and industry.',
    title: 'Blog: AN Fittings, PTFE Hoses & Adapters | supAero',
    desc: 'Know-how on AN fittings, PTFE hoses, adapters and aluminium: clearly explained, with sources, for motorsport, aerospace, UAV and industrial use.',
    sources: 'Sources', accessed: 'accessed', faq: 'Frequently asked questions', more: 'More articles', read: 'Read article', min: 'min read', flag: 'gb',
    ctaT: 'Planning a fluid line system?', ctaP: 'Our technical team helps you choose the right hose, fitting and adapter.', ctaB: 'Send enquiry',
  },
};

// ── Load + validate ───────────────────────────────────────────
const errors = [];
const plain = h => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();
const fileExists = url => fs.existsSync(path.join(ROOT, decodeURI(url)));

// Claims that contradict the supAero catalogue or the rest of the website.
const CLAIMS = [
  [/(^|[^\d])[-−–]\s?80\s?°/, 'Temperatur: Katalog nennt -73 °C bis +260 °C (Edelstahlgeflecht), nicht -80 °C'],
  [/\b50\+?\s?(Länder|countries)|über 50 Länder|over 50 countries/i, 'Länder: Website nennt 15+'],
  [/(seit|über|over|more than)\s+\d+\s+(Jahre|years)[^.]{0,40}supAero|supAero[^.]{0,60}\b\d+\+?\s?(Jahre|years)/i, 'Keine Jahreszahlen zur Firmenerfahrung nennen'],
  [/garantiert leckagefrei|guaranteed leak|100\s?% (dicht|sicher|leak)/i, 'Keine absoluten Garantieaussagen'],
];
const pressureOk = s => !/1[.,\s]?200\s?bar/i.test(s) || /berst|burst/i.test(s);

function internalTarget(href) {
  const p = href.split(/[?#]/)[0].replace(/\/$/, '');
  if (p === '') return true;
  return ['', '.html', '/index.html'].some(x => { const f = path.join(ROOT, p + x); return fs.existsSync(f) && fs.statSync(f).isFile(); });
}

function loadPosts() {
  const dirs = fs.readdirSync(SRC, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const slugs = new Set();
  const posts = dirs.map(id => {
    const bad = m => errors.push(`${id}: ${m}`);
    let meta, body;
    try {
      meta = JSON.parse(fs.readFileSync(path.join(SRC, id, 'meta.json'), 'utf8'));
      body = { de: fs.readFileSync(path.join(SRC, id, 'de.html'), 'utf8').trim(), en: fs.readFileSync(path.join(SRC, id, 'en.html'), 'utf8').trim() };
    } catch (e) { bad(e.message); return null; }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date) || meta.date > today) bad('date fehlt, hat das falsche Format oder liegt in der Zukunft');
    if (!TOPICS.includes(meta.topic)) bad(`topic muss eines sein von: ${TOPICS.join(', ')}`);
    if (!meta.image?.startsWith('/') || !fileExists(meta.image)) bad(`image nicht gefunden: ${meta.image}`);
    if (!/\.(webp|jpe?g|png)$/i.test(meta.image || '')) bad('image muss .webp, .jpg oder .png sein');
    const sources = meta.sources || [];
    if (sources.length < 3) bad('mindestens 3 Quellen nötig');
    sources.forEach((s, i) => { if (!s.title || !/^https:\/\//.test(s.url || '') || !/^\d{4}-\d{2}-\d{2}$/.test(s.accessed || '')) bad(`Quelle ${i + 1}: title, https-url und accessed nötig`); });
    if (new Set(sources.filter(s => !s.url?.includes('supaero.de')).map(s => { try { return new URL(s.url).hostname; } catch { return s.url; } })).size < 2) bad('mindestens 2 verschiedene externe Quellen-Websites nötig');

    for (const l of ['de', 'en']) {
      const m = meta[l] || {}, h = body[l], w = x => bad(`[${l}] ${x}`);
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.slug || '') || m.slug === 'en') w('slug ungültig');
      const key = `${l}/${m.slug}`; if (slugs.has(key)) w(`slug doppelt: ${m.slug}`); slugs.add(key);
      if (!m.title || m.title.length > 65) w(`title fehlt oder ist länger als 65 Zeichen (${m.title?.length})`);
      if (!m.description || m.description.length < 110 || m.description.length > 165) w(`description muss 110–165 Zeichen haben (${m.description?.length})`);
      if (!Array.isArray(m.keywords) || m.keywords.length < 6 || m.keywords.length > 15) w('6–15 keywords nötig');
      if (!m.imageAlt) w('imageAlt fehlt');
      if ((m.faq || []).length < 2 || m.faq.some(f => !f.q || !f.a)) w('mindestens 2 FAQ-Einträge mit q und a nötig');
      const text = plain(h), words = text.split(' ').length;
      if (words < 500) w(`Text zu kurz (${words} Wörter, mindestens 500)`);
      if ((h.match(/<h2[\s>]/g) || []).length < 3) w('mindestens 3 <h2> nötig');
      if (/<h1|<script|<style|<iframe|<form|<link|<meta|\son\w+\s*=|javascript:/i.test(h)) w('unerlaubtes HTML (h1, script, style, iframe, form, on…)');
      const cited = new Set([...h.matchAll(/\[\[(\d+)\]\]/g)].map(x => +x[1]));
      sources.forEach((_, i) => { if (!cited.has(i + 1)) w(`Quelle ${i + 1} wird im Text nicht zitiert ([[${i + 1}]])`); });
      cited.forEach(n => { if (!sources[n - 1]) w(`Zitat [[${n}]] ohne Quelle`); });
      for (const [, src] of h.matchAll(/<img[^>]+src="([^"]+)"/g)) if (!src.startsWith('/') || !fileExists(src)) w(`Bild nicht gefunden: ${src}`);
      for (const [, src] of h.matchAll(/<img[^>]+src="([^"]+\.svg)"/g)) if (fileExists(src) && /<script|\son\w+\s*=|<foreignObject|(href|src)\s*=\s*["'](https?:)?\/\//i.test(read(decodeURI(src.slice(1))))) w(`SVG mit Skript oder externem Inhalt: ${src}`);
      for (const [tag] of h.matchAll(/<img[^>]*>/g)) if (!/alt="[^"]+"/.test(tag)) w('Bild ohne alt-Text');
      let internal = 0;
      for (const [, href] of h.matchAll(/<a[^>]+href="([^"]+)"/g)) {
        if (href.startsWith('/')) { internal++; if (!internalTarget(href)) w(`interner Link führt ins Leere: ${href}`); }
        else if (!sources.some(s => s.url === href)) w(`externer Link nur auf eine der Quellen erlaubt: ${href}`);
      }
      if (internal < 2) w('mindestens 2 interne Links nötig');
      const all = [m.title, m.description, text, ...(m.faq || []).flatMap(f => [f.q, f.a])].join('. ');
      for (const [re, msg] of CLAIMS) if (re.test(all)) w(msg);
      if (all.split(/(?<=[.!?])\s+/).some(s => !pressureOk(s))) w('1200 bar ist der Berstdruck (600-03), nicht der Arbeitsdruck – im selben Satz klarstellen');
      m.minutes = Math.max(1, Math.round(words / 200));
    }
    return { id, ...meta, body };
  }).filter(Boolean);
  return posts.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

// ── Page shell: nav + footer come from pages/service.html, so they stay in sync ──
const TR = new Function(read('i18n/translations.js') + ';return TRANSLATIONS;')();
const service = read('pages/service.html');
const cut = (a, b) => { const i = service.indexOf(a), j = service.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`Vorlage geändert: ${a} nicht gefunden`); return service.slice(i, j + b.length); };
const NAV = cut('<nav id="nav"', '</nav>'), FOOTER = cut('<footer id="footer">', '</footer>');

function localize(html, l) {
  return html
    .replace(/(href|src)="\.\.\/index\.html"/g, '$1="/"')
    .replace(/(href|src)="\.\.\//g, '$1="/')
    .replace(/href="([a-z]+)\.html"/g, 'href="/pages/$1"')
    .replace(/ class="active"/g, '')
    .replace(/<a href="\/blog(\/en)?"/g, `<a href="${T[l].base}"`)
    // data-i18n stays, so js/main.js can show menu and footer in the other site languages
    .replace(/(<(\w+)[^>]*? data-i18n="(\w+)"[^>]*>)([^<]*)(<\/\2>)/g, (_, a, _t, k, txt, c) => a + (TR[l][k] !== undefined ? esc(TR[l][k]) : txt) + c);
}

function shell({ l, url, altUrl, title, desc, keywords, image, type, head, main }) {
  const nav = localize(NAV, l)
    .replace(/(<button class="lang-btn"[^>]*><img src="\/img\/flags\/)\w+(\.png"[^>]*><span class="lang-label">)\w+/, `$1${T[l].flag}$2${l.toUpperCase()}`)
    .replace(`class="lang-option" data-lang="${l}"`, `class="lang-option active" data-lang="${l}"`)
    .replace(`<li><a href="${T[l].base}"`, `<li><a class="active" href="${T[l].base}"`);
  if (!nav.includes(`<span class="lang-label">${l.toUpperCase()}</span>`) || !nav.includes(`lang-option active" data-lang="${l}"`)) throw new Error('Sprachumschalter in der Navigation nicht gefunden');
  const de = l === 'de' ? url : altUrl, en = l === 'en' ? url : altUrl;
  return `<!DOCTYPE html>
<!-- Generated by scripts/build-blog.mjs – edit content/blog/ instead -->
<html lang="${l}" data-static-lang>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
${keywords ? `  <meta name="keywords" content="${esc(keywords.join(', '))}">\n` : ''}  <link rel="canonical" href="${SITE}${url}">
  <link rel="alternate" hreflang="de" href="${SITE}${de}">
  <link rel="alternate" hreflang="en" href="${SITE}${en}">
  <link rel="alternate" hreflang="x-default" href="${SITE}${en}">
  <meta property="og:type" content="${type}">
  <meta property="og:url" content="${SITE}${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${SITE}${encodeURI(image)}">
  <meta property="og:site_name" content="supAero Superb Hydraulics">
  <meta property="og:locale" content="${l === 'de' ? 'de_DE' : 'en_GB'}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" media="print" onload="this.media='all'">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/blog.css">
  <script>
    // Keep the language the visitor chose on the site; without a choice, this page's language applies from here on
    (function(){try{
      var l = localStorage.getItem('sa-lang');
      if (!l) localStorage.setItem('sa-lang', '${l}');
      else if ((l === 'de') !== ${l === 'de'}) location.replace('${altUrl}' + location.search + location.hash);
    }catch(e){}})();
  </script>
  <script src="/js/main.js" defer></script>
  <script src="/js/cookies.js" defer></script>
${head}
</head>
<body>
${nav}

${main}

${localize(FOOTER, l)}
</body>
</html>
`;
}

const fmtDate = (d, l) => new Date(d + 'T12:00:00Z').toLocaleDateString(T[l].locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const postUrl = (p, l) => `${T[l].base}/${p[l].slug}`;
const crumbs = (l, last) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [[T[l].home, '/'], [T[l].blog, T[l].base], ...(last ? [last] : [])].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + u })) });

const card = (p, l, h) => `<a class="blog-card" href="${postUrl(p, l)}">
        <img src="${encodeURI(p.image)}" alt="${esc(p[l].imageAlt)}" loading="lazy">
        <div class="blog-card-body">
          <div class="blog-meta"><time datetime="${p.date}">${fmtDate(p.date, l)}</time> · ${p[l].minutes} ${T[l].min}</div>
          <${h}>${esc(p[l].title)}</${h}>
          <p>${esc(p[l].description)}</p>
          <span class="blog-more">${T[l].read} →</span>
        </div>
      </a>`;

function renderPost(p, posts, l) {
  const t = T[l], m = p[l], url = postUrl(p, l);
  const body = p.body[l].replace(/\s?\[\[(\d+)\]\]/g, (_, n) => `<sup class="cite"><a href="#src-${n}" aria-label="${t.sources} ${n}">[${n}]</a></sup>`).replace(/<img /g, '<img loading="lazy" ')
    .replace(/<table>/g, '<div class="blog-table"><table>').replace(/<\/table>/g, '</table></div>');
  const more = posts.filter(x => x.id !== p.id).slice(0, 3);
  const head = [
    jsonLd({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: m.title, description: m.description, inLanguage: l, datePublished: p.date, dateModified: p.updated || p.date, keywords: m.keywords.join(', '), image: SITE + encodeURI(p.image), mainEntityOfPage: SITE + url,
      author: { '@type': 'Organization', name: 'supAero', url: SITE }, publisher: { '@type': 'Organization', name: 'supAero', url: SITE, logo: { '@type': 'ImageObject', url: `${SITE}/Logos/supAero-WortLogo-B.png` } }, citation: p.sources.map(s => s.url) }),
    jsonLd({ '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: l, mainEntity: m.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }),
    jsonLd(crumbs(l, [m.title, url])),
  ].map(x => '  ' + x).join('\n');
  const main = `<main class="blog-main">
  <article class="blog-article">
    <div class="breadcrumb"><a href="/">${t.home}</a><span class="breadcrumb-sep">›</span><a href="${t.base}">${t.blog}</a></div>
    <h1>${esc(m.title)}</h1>
    <div class="blog-meta"><time datetime="${p.date}">${fmtDate(p.date, l)}</time> · supAero · ${m.minutes} ${t.min}</div>
    <img class="blog-hero" src="${encodeURI(p.image)}" alt="${esc(m.imageAlt)}" fetchpriority="high">
    <div class="blog-body">
${body}
    </div>
    <section class="blog-faq">
      <h2>${t.faq}</h2>
${m.faq.map(f => `      <h3>${esc(f.q)}</h3>\n      <p>${esc(f.a)}</p>`).join('\n')}
    </section>
    <section class="blog-sources">
      <h2>${t.sources}</h2>
      <ol>
${p.sources.map((s, i) => `        <li id="src-${i + 1}"><a href="${esc(s.url)}"${s.url.startsWith(SITE) ? '' : ' target="_blank" rel="noopener"'}>${esc(s.title)}</a> <span>(${t.accessed} ${fmtDate(s.accessed, l)})</span></li>`).join('\n')}
      </ol>
    </section>
    <aside class="blog-cta">
      <h2>${t.ctaT}</h2>
      <p>${t.ctaP}</p>
      <a class="btn btn-primary" href="/pages/contact">${t.ctaB}</a>
    </aside>
  </article>
${more.length ? `  <section class="blog-related"><h2>${t.more}</h2>\n    <div class="blog-grid">\n      ${more.map(x => card(x, l, 'h3')).join('\n      ')}\n    </div>\n  </section>\n` : ''}</main>`;
  return shell({ l, url, altUrl: postUrl(p, l === 'de' ? 'en' : 'de'), title: m.title.length <= 55 ? `${m.title} | supAero` : m.title, desc: m.description, keywords: m.keywords, image: p.image, type: 'article', head, main });
}

function renderIndex(posts, l) {
  const t = T[l];
  const head = [jsonLd({ '@context': 'https://schema.org', '@type': 'Blog', name: t.h1, url: SITE + t.base, inLanguage: l, blogPost: posts.map(p => ({ '@type': 'BlogPosting', headline: p[l].title, url: SITE + postUrl(p, l), datePublished: p.date })) }), jsonLd(crumbs(l))].map(x => '  ' + x).join('\n');
  const main = `<main class="blog-main">
  <header class="blog-index-head">
    <div class="breadcrumb"><a href="/">${t.home}</a><span class="breadcrumb-sep">›</span>${t.blog}</div>
    <h1>${t.h1}</h1>
    <p>${t.intro}</p>
  </header>
  <div class="blog-grid">
      ${posts.map(p => card(p, l, 'h2')).join('\n      ')}
  </div>
</main>`;
  return shell({ l, url: t.base, altUrl: T[l === 'de' ? 'en' : 'de'].base, title: t.title, desc: t.desc, image: '/img/og-image.jpg', type: 'website', head, main });
}

// ── Run ───────────────────────────────────────────────────────
const posts = loadPosts();
if (errors.length) { console.error(`✗ ${errors.length} Fehler:\n- ${errors.join('\n- ')}`); process.exit(1); }
if (process.argv.includes('--check')) { console.log(`✓ ${posts.length} Artikel geprüft`); process.exit(0); }

const out = new Map();
for (const l of ['de', 'en']) {
  out.set(`${T[l].base.slice(1)}/index.html`, renderIndex(posts, l));
  for (const p of posts) out.set(`${postUrl(p, l).slice(1)}.html`, renderPost(p, posts, l));
}
const entry = (u, date, prio) => `  <url>\n    <loc>${SITE}${u}</loc>\n${date ? `    <lastmod>${date}</lastmod>\n` : ''}    <changefreq>${prio === '0.8' ? 'weekly' : 'monthly'}</changefreq>\n    <priority>${prio}</priority>\n  </url>\n`;
const urls = ['de', 'en'].map(l => entry(T[l].base, posts[0]?.date, '0.8') + posts.map(p => entry(postUrl(p, l), p.updated || p.date, '0.7')).join('')).join('');
const block = `  <!-- blog:start -->\n${urls}  <!-- blog:end -->\n`;
const sm = read('sitemap.xml').replace(/  <!-- blog:start -->[\s\S]*?<!-- blog:end -->\n/, '').replace('</urlset>', block + '</urlset>');
out.set('sitemap.xml', sm);

// Remove generated pages whose article no longer exists
for (const dir of ['blog', 'blog/en']) if (fs.existsSync(path.join(ROOT, dir))) for (const f of fs.readdirSync(path.join(ROOT, dir)))
  if (f.endsWith('.html') && !f.startsWith('._') && !out.has(`${dir}/${f}`)) fs.unlinkSync(path.join(ROOT, dir, f));
for (const [f, c] of out) { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), c); }
console.log(`✓ ${posts.length} Artikel, ${out.size - 1} Seiten, Sitemap aktualisiert`);
