// ManhuaPlus provider — https://manhuaplus.org
// (Site is sometimes referred to as "ManwhaPlus". Official brand: ManhuaPlus.)
//
// Notes on the site (used to design this scraper):
//   - Search:   GET /search?keyword=<q>&page=<n>     (SSR HTML, ~20/page)
//   - Detail:   GET /manga/<slug>                    (HTML, chapters live in a
//               JSON-LD <script type="application/ld+json"> ItemList block)
//   - Chapter:  /chapters/<slug>/chapter-<n>/<chapterId>
//               The numeric chapter id is the LAST path segment.
//   - Pages:    POST /ajax/image/list/chap/<chapterId>
//               -> { status: true, html: "<div data-index=N>... <img src=cdn...> ..." }
//               Images must be sorted by data-index (server returns them shuffled).
// Cover/page images are hot-linked from cdn.manhuaplus.org and require a Referer.

var SOURCE_ID = 'manhuaplus';
var SITE = 'https://manhuaplus.org';
var REFERER = SITE + '/';

function getInfo() {
  return {
    name: 'ManhuaPlus',
    lang: 'en',
    baseUrl: SITE,
    logo: SITE + '/images/matoon.png?v=2024.04.20',
    type: 'manga',
    version: '1.0.0',
  };
}

// ---------- helpers ----------

function _allMatches(html, regex) {
  var out = [];
  var m;
  regex.lastIndex = 0;
  while ((m = regex.exec(html)) !== null) {
    out.push(m);
    if (m.index === regex.lastIndex) regex.lastIndex++;
  }
  return out;
}

function _clean(s) {
  return htmlText(s || '').replace(/\s+/g, ' ').trim();
}

function _abs(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.charAt(0) === '/') return SITE + url;
  return SITE + '/' + url;
}

function _slugFromMangaUrl(url) {
  var m = String(url).match(/\/manga\/([^\/?#]+)/);
  return m ? m[1] : url;
}

function _chapterIdFromUrl(url) {
  // /chapters/<slug>/chapter-N/<id>
  var m = String(url).match(/\/chapters\/[^\/]+\/[^\/]+\/(\d+)/);
  return m ? m[1] : '';
}

function _chapterNumberFromUrl(url) {
  var m = String(url).match(/\/chapter-([\d.]+)/i);
  return m ? parseFloat(m[1]) : 0;
}

function _statusOf(s) {
  s = (s || '').toLowerCase();
  if (s.indexOf('ongoing') !== -1) return 'ongoing';
  if (s.indexOf('completed') !== -1 || s.indexOf('finished') !== -1) return 'completed';
  if (s.indexOf('hiatus') !== -1) return 'hiatus';
  if (s.indexOf('cancel') !== -1 || s.indexOf('discontinued') !== -1) return 'cancelled';
  return 'unknown';
}

// ---------- search ----------

async function search(query, page, opts) {
  page = page || 1;
  var category = (opts && opts.category) || '';
  var q = (query || '').trim();

  var url;
  if (q) {
    url = SITE + '/search?keyword=' + encodeURIComponent(q) + '&page=' + page;
  } else if (category) {
    url = SITE + '/genres/' + encodeURIComponent(category) + '?page=' + page;
  } else {
    // Browse latest updates when there's no query.
    url = SITE + '/latest-manga?page=' + page;
  }

  var res = await fetch(url, { headers: { Referer: REFERER } });
  if (res.status !== 200) return [];
  var html = res.body || '';

  // Result card: <div class="item-thumbnail"> <a href="..../manga/<slug>">
  //   <img ... data-src="<cover>"> </a> </div> ... <h3 class="post-title ..."> <a href="..../manga/<slug>">TITLE</a> </h3>
  var re = /<div class="item-thumbnail">\s*<a[^>]+href="([^"]*\/manga\/[^"]+)"[^>]*>\s*<img[^>]+(?:data-src|src)="([^"]+)"[\s\S]*?<h3[^>]*class="[^"]*post-title[^"]*"[^>]*>\s*<a[^>]*href="\1"[^>]*>([\s\S]*?)<\/a>/g;

  var out = [];
  var seen = {};
  var matches = _allMatches(html, re);
  for (var i = 0; i < matches.length; i++) {
    var link = matches[i][1];
    if (seen[link]) continue;
    seen[link] = true;
    var cover = _abs(matches[i][2]);
    // Skip the loading placeholder; prefer data-src if it points to /uploads.
    if (/loading\.gif/i.test(cover)) continue;
    var slug = _slugFromMangaUrl(link);
    out.push({
      id: slug,
      sourceId: SOURCE_ID,
      title: _clean(matches[i][3]),
      url: _abs(link),
      cover: cover,
      coverHeaders: { Referer: REFERER },
      type: 'manga',
    });
  }
  return out;
}

// ---------- detail + chapters ----------

async function getDetail(url) {
  var res = await fetch(url, { headers: { Referer: REFERER } });
  if (res.status !== 200) throw new Error('detail HTTP ' + res.status);
  var html = res.body || '';

  var title = '';
  var m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  if (m) title = _clean(m[1]);

  var cover = '';
  m = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/);
  if (m) cover = _abs(m[1]);

  var description = '';
  m = html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/);
  if (m) description = _clean(m[1]);
  // Prefer the richer JSON-LD WebPage.description if present.
  var ldDesc = html.match(/"@type":"WebPage"[\s\S]*?"description":"((?:[^"\\]|\\.)*)"/);
  if (ldDesc) {
    try {
      description = _clean(JSON.parse('"' + ldDesc[1] + '"'));
    } catch (e) { /* ignore */ }
  }

  var status = 'unknown';
  m = html.match(/Status\s*<span[^>]*>\s*([^<]+)/i);
  if (m) status = _statusOf(m[1]);

  var author = '';
  m = html.match(/Authors?\s*<span[^>]*>\s*([\s\S]*?)<\/span>/i);
  if (m) {
    var a = _clean(m[1].replace(/<[^>]+>/g, ' '));
    if (a && !/updating/i.test(a)) author = a;
  }

  // Genres: links to /genres/<slug> shown in the sidebar of the detail page.
  // The header has a global "Genres" dropdown too — that one's links also point
  // at /genres/<slug>, so we restrict to those that appear inside a list item.
  var genres = [];
  var gSeen = {};
  var gRe = /<a[^>]+href="[^"]*\/genres\/[^"\/]+"[^>]*>([^<]+)<\/a>/g;
  var gm = _allMatches(html, gRe);
  for (var i = 0; i < gm.length; i++) {
    var g = _clean(gm[i][1]);
    if (!g || gSeen[g]) continue;
    gSeen[g] = true;
    genres.push(g);
  }
  // The global header injects ~75 genres; if we got that many, the page likely
  // didn't expose its own. Drop them to avoid noise.
  if (genres.length > 30) genres = [];

  var slug = _slugFromMangaUrl(url);
  // JSON-LD only includes ~20 most-recent chapters. Use those numeric ids when
  // we have them, then expand to the full list by reading the chapter reader's
  // <select class="nPL_select"> (which lists every chapter).
  var jsonLdChapters = _parseChaptersFromJsonLd(html);
  var chapters = jsonLdChapters;
  var latestUrl = jsonLdChapters.length ? jsonLdChapters[0].url : '';
  if (!latestUrl) {
    var rn = html.match(/href="([^"]*\/manga\/[^"]+\/chapter-[^"]+)"/);
    if (rn) latestUrl = rn[1];
  }
  if (latestUrl) {
    try {
      var crRes = await fetch(latestUrl, { headers: { Referer: url } });
      if (crRes.status === 200) {
        var full = _parseChaptersFromSelect(crRes.body || '', slug, jsonLdChapters);
        if (full.length > chapters.length) chapters = full;
      }
    } catch (e) { /* fall back to JSON-LD list */ }
  }

  return {
    id: slug,
    sourceId: SOURCE_ID,
    title: title,
    cover: cover,
    coverHeaders: { Referer: REFERER },
    url: url,
    author: author,
    status: status,
    description: description,
    genres: genres,
    type: 'manga',
    chapters: chapters,
  };
}

function _parseChaptersFromJsonLd(html) {
  // JSON-LD ItemList: {"@type":"ListItem","position":N,"url":".../chapters/<slug>/chapter-N/<id>"}
  var out = [];
  var seen = {};
  var re = /"ListItem","position":(\d+),"url":"([^"]+)"/g;
  var matches = _allMatches(html, re);
  for (var i = 0; i < matches.length; i++) {
    var raw = matches[i][2].replace(/\\\//g, '/');
    if (raw.indexOf('/chapters/') === -1) continue;
    if (seen[raw]) continue;
    seen[raw] = true;
    var id = _chapterIdFromUrl(raw);
    var num = _chapterNumberFromUrl(raw);
    var titleM = raw.match(/\/(chapter-[\d.]+)\//i);
    var title = titleM ? titleM[1].replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }) : '';
    out.push({
      id: id || raw,
      title: title,
      number: num,
      url: raw,
      date: '',
    });
  }
  // JSON-LD is already newest-first (position 1 = latest), so keep order.
  return out;
}

function _parseChaptersFromSelect(html, slug, jsonLd) {
  // Chapter reader pages contain:
  //   <select class="... nPL_select ..."> <option value="<url>">Chapter N</option> ... </select>
  // Values look like /manga/<slug>/chapter-N -- no numeric chapter id, so we
  // graft the ids from the JSON-LD list when their chapter numbers match.
  var sel = html.match(/<select[^>]*nPL_select[\s\S]*?<\/select>/);
  if (!sel) return [];
  var idByNum = {};
  if (jsonLd) {
    for (var k = 0; k < jsonLd.length; k++) {
      idByNum[jsonLd[k].number] = jsonLd[k].id;
    }
  }
  var out = [];
  var seen = {};
  var optRe = /<option[^>]+value="([^"]+)"[^>]*>([\s\S]*?)<\/option>/g;
  var opts = _allMatches(sel[0], optRe);
  for (var i = 0; i < opts.length; i++) {
    var url = opts[i][1];
    if (seen[url]) continue;
    seen[url] = true;
    if (!/\/chapter-/i.test(url)) continue;
    var num = _chapterNumberFromUrl(url);
    var title = _clean(opts[i][2]);
    out.push({
      id: idByNum[num] || _slugFromMangaUrl(url) + '/chapter-' + num,
      title: title || ('Chapter ' + num),
      number: num,
      url: _abs(url),
      date: '',
    });
  }
  // Reader's <select> is typically newest-first already; ensure that.
  out.sort(function (a, b) { return b.number - a.number; });
  return out;
}



async function getChapters(seriesUrl) {
  // getDetail returns chapters inline; this is here only to satisfy the contract.
  return [];
}

// ---------- pages ----------

async function getPages(chapterUrl) {
  var chapterId = _chapterIdFromUrl(chapterUrl);
  if (!chapterId) {
    // Fall back to loading the chapter page and extracting the JS constant.
    var pageRes = await fetch(chapterUrl, { headers: { Referer: REFERER } });
    if (pageRes.status !== 200) return [];
    var mm = (pageRes.body || '').match(/CHAPTER_ID\s*=\s*(\d+)/);
    if (!mm) return [];
    chapterId = mm[1];
  }

  var res = await fetch(SITE + '/ajax/image/list/chap/' + chapterId, {
    method: 'POST',
    headers: {
      'Referer': chapterUrl,
      'X-Requested-With': 'XMLHttpRequest',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: '',
  });
  if (res.status !== 200) return [];

  var data;
  try { data = JSON.parse(res.body || '{}'); } catch (e) { return []; }
  if (!data || !data.status || !data.html) return [];

  // The HTML is a sequence of:
  //   <div class="separator" ... data-index="N"> <a href="..."> <img src="<page>" ...> </a> </div>
  // Server returns them out of order — sort by data-index.
  var re = /data-index="(\d+)"[\s\S]*?<a[^>]+href="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"/g;
  var raw = [];
  var matches = _allMatches(data.html, re);
  for (var i = 0; i < matches.length; i++) {
    var idx = parseInt(matches[i][1], 10);
    var href = matches[i][2];
    var src = matches[i][3];
    // Prefer the <a href> (full image); fall back to <img src> if it's the
    // loading placeholder.
    var pick = href;
    if (!pick || /loading\.gif/i.test(pick)) pick = src;
    if (!pick || /loading\.gif/i.test(pick)) continue;
    raw.push({ idx: idx, url: _abs(pick) });
  }
  raw.sort(function (a, b) { return a.idx - b.idx; });

  var out = [];
  for (var j = 0; j < raw.length; j++) {
    out.push({ url: raw[j].url, headers: { Referer: REFERER } });
  }
  return out;
}
