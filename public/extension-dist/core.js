var BandcampCore = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/services/bandcampCore.ts
  var bandcampCore_exports = {};
  __export(bandcampCore_exports, {
    BANDCAMP_FETCH_HEADERS: () => BANDCAMP_FETCH_HEADERS,
    cleanBandcampUrl: () => cleanBandcampUrl,
    cleanHtmlText: () => cleanHtmlText,
    cleanPhotoSectionTitle: () => cleanPhotoSectionTitle,
    debugLog: () => debugLog,
    discoverCatalogItemsFromHtml: () => discoverCatalogItemsFromHtml,
    extractArtistBioDetails: () => extractArtistBioDetails,
    extractArtistBioPicUrl: () => extractArtistBioPicUrl,
    extractBandcampTralbum: () => extractBandcampTralbum,
    extractCollectionUrlFromHtml: () => extractCollectionUrlFromHtml,
    extractExtraPhotosWithTitles: () => extractExtraPhotosWithTitles,
    extractImageNumericId: () => extractImageNumericId,
    extractPagedataBlob: () => extractPagedataBlob,
    extractTrackCandidatesForNoDigitalAlbum: () => extractTrackCandidatesForNoDigitalAlbum,
    formatDateToDotString: () => formatDateToDotString,
    formatFilenameBySchema: () => formatFilenameBySchema,
    getCompanionInfoZipName: () => getCompanionInfoZipName,
    inspectAlbumTracksFallback: () => inspectAlbumTracksFallback,
    isDebugLogging: () => isDebugLogging,
    matchCollectionDownloadUrl: () => matchCollectionDownloadUrl,
    matchCollectionDownloadUrlFromHtml: () => matchCollectionDownloadUrlFromHtml,
    parseReleasePageData: () => parseReleasePageData,
    resolveBandcampDownload: () => resolveBandcampDownload,
    resolveReleaseOrigin: () => resolveReleaseOrigin,
    setDebugLogging: () => setDebugLogging
  });
  var BANDCAMP_FETCH_HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9"
  };
  var _debugLoggingEnabled = false;
  function setDebugLogging(enabled) {
    _debugLoggingEnabled = enabled;
  }
  function isDebugLogging() {
    return _debugLoggingEnabled;
  }
  function debugLog(module, ...args) {
    if (_debugLoggingEnabled) {
      console.log(`[BandcampDL:${module}]`, ...args);
    }
  }
  function extractArtistBioDetails(html) {
    if (!html) {
      return { artistName: "", location: "", bioText: "", links: [], formattedBlock: "" };
    }
    let artistName = "";
    let location = "";
    const bnlMatch = html.match(/<p[^>]*id=["']band-name-location["'][^>]*>([\s\S]*?)<\/p>/i);
    if (bnlMatch?.[1]) {
      const bnlHtml = bnlMatch[1];
      const titleMatch = bnlHtml.match(/<span[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
      const locMatch = bnlHtml.match(/<span[^>]*class=["'][^"']*\blocation\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
      artistName = cleanHtmlText(titleMatch?.[1]);
      location = cleanHtmlText(locMatch?.[1]);
    }
    let bioText = "";
    const bioContainerMatch = html.match(/<div[^>]*class=["'][^"']*(?:signed-out-artists-bio-text|artists-bio-text)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const bioSearchScope = bioContainerMatch?.[1] || html;
    const bioPMatch = bioSearchScope.match(/<p[^>]*id=["']bio-text["'][^>]*>([\s\S]*?)<\/p>/i);
    if (bioPMatch?.[1]) {
      let rawBio = bioPMatch[1];
      rawBio = rawBio.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "").replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");
      rawBio = rawBio.replace(
        /<span[^>]*class=["'][^"']*\b(?:peekaboo-ellipsis|bcTruncateEllipsis)\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi,
        ""
      );
      rawBio = rawBio.replace(
        /<span[^>]*class=["'][^"']*\bpeekaboo-link\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi,
        ""
      );
      rawBio = rawBio.replace(/<span[^>]*>(?:\s|&nbsp;|&#160;)*<a\b[^>]*>\s*(?:more|less)\s*<\/a>(?:\s|&nbsp;|&#160;)*<\/span>/gi, "").replace(/<a\b[^>]*>\s*(?:more|less)\s*<\/a>/gi, "");
      rawBio = rawBio.replace(/[\r\n\t]+/g, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<\/div>/gi, "\n");
      const decoded = cleanHtmlText(rawBio);
      bioText = decoded.split("\n").map((line) => line.replace(/[ \t]{2,}/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    }
    const links = [];
    const seenLinks = /* @__PURE__ */ new Set();
    const linksMatch = html.match(/<ol[^>]*id=["']band-links["'][^>]*>([\s\S]*?)<\/ol>/i);
    if (linksMatch?.[1]) {
      const normalizeUrlForCompare = (val) => val.trim().toLowerCase().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
      const anchorMatches = Array.from(linksMatch[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi));
      for (const am of anchorMatches) {
        const attrs = am[1] || "";
        const hrefMatch = attrs.match(/href=["']([^"']+)["']/i);
        if (!hrefMatch?.[1]) continue;
        const href = cleanHtmlText(hrefMatch[1]).trim();
        if (!href || href === "#" || /^javascript:/i.test(href)) continue;
        const label = cleanHtmlText(am[2] || "").replace(/\s+/g, " ").trim();
        const normHref = normalizeUrlForCompare(href);
        const normLabel = normalizeUrlForCompare(label);
        let normHost = "";
        try {
          normHost = new URL(href).hostname.toLowerCase().replace(/^www\./i, "");
        } catch {
        }
        const isSameAsUrl = !label || normLabel === normHref || normHost !== "" && normLabel === normHost;
        const formatted = isSameAsUrl ? href : `${label}: ${href}`;
        const dedupeKey = formatted.toLowerCase();
        if (!seenLinks.has(dedupeKey)) {
          seenLinks.add(dedupeKey);
          links.push(formatted);
        }
      }
    }
    const parts = [];
    const headerLines = [];
    if (artistName) headerLines.push(artistName);
    if (location) headerLines.push(`Location: ${location}`);
    if (headerLines.length > 0) parts.push(headerLines.join("\n"));
    if (bioText) parts.push(bioText);
    if (links.length > 0) parts.push(`Links:
${links.join("\n")}`);
    return {
      artistName,
      location,
      bioText,
      links,
      formattedBlock: parts.join("\n\n").trim()
    };
  }
  function cleanHtmlText(raw) {
    if (!raw) return "";
    return raw.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "").replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<\/div>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&euml;/g, "\xEB").replace(/&Euml;/g, "\xCB").replace(/&auml;/g, "\xE4").replace(/&Auml;/g, "\xC4").replace(/&ouml;/g, "\xF6").replace(/&Ouml;/g, "\xD6").replace(/&uuml;/g, "\xFC").replace(/&Uuml;/g, "\xDC").replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10))).replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function formatDateToDotString(raw) {
    if (!raw) return "";
    try {
      const clean = String(raw).replace(/released\s+/i, "").trim();
      const d = new Date(clean);
      if (!isNaN(d.getTime())) {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        return `${yyyy}.${mm}.${dd}`;
      }
    } catch (e) {
    }
    const match = String(raw).match(/(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
    if (match) {
      return `${match[1]}.${match[2].padStart(2, "0")}.${match[3].padStart(2, "0")}`;
    }
    return "";
  }
  function extractBandcampTralbum(html) {
    if (!html) return null;
    try {
      const tralbumDataMatch = html.match(/data-tralbum="([^"]+)"/);
      if (tralbumDataMatch) {
        const decoded = tralbumDataMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
        return JSON.parse(decoded);
      }
      const tralbumVarMatch = html.match(/var\s+TralbumData\s*=\s*(\{[\s\S]*?\})\s*;/);
      if (tralbumVarMatch) {
        try {
          return JSON.parse(tralbumVarMatch[1]);
        } catch (e) {
          const fn = new Function(`return (${tralbumVarMatch[1]});`);
          return fn();
        }
      }
      const ldJsonMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
      if (ldJsonMatch) {
        const parsedLd = JSON.parse(ldJsonMatch[1]);
        if (parsedLd) {
          return {
            current: {
              title: parsedLd.name,
              release_date: parsedLd.datePublished || parsedLd.dateModified,
              about: parsedLd.description
            },
            artist: parsedLd.byArtist?.name
          };
        }
      }
    } catch (err) {
      console.warn("Error extracting TralbumData:", err);
    }
    return null;
  }
  function extractPagedataBlob(html) {
    if (!html) return null;
    const patterns = [
      /id=["']pagedata["'][^>]*data-blob=["']([^"']+)["']/i,
      /data-blob=["']([^"']+)["'][^>]*id=["']pagedata["']/i,
      /id=["']pagedata["'][^>]*data-blob="([\s\S]*?)"\s*(?:>|class|data-)/i
    ];
    for (const rx of patterns) {
      const m = html.match(rx);
      if (m && m[1]) {
        try {
          const decoded = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
          return JSON.parse(decoded);
        } catch (e) {
        }
      }
    }
    return null;
  }
  function extractCollectionUrlFromHtml(html) {
    if (!html) return void 0;
    const normalizeCollectionHref = (rawHref) => {
      if (!rawHref) return void 0;
      const cleaned = cleanHtmlText(rawHref).trim();
      if (!cleaned || cleaned === "#" || cleaned.startsWith("javascript:")) return void 0;
      try {
        const u = cleaned.startsWith("http") ? new URL(cleaned) : new URL(cleaned.startsWith("/") ? cleaned : `/${cleaned}`, "https://bandcamp.com");
        if (!u.hostname.endsWith("bandcamp.com")) return void 0;
        const path = u.pathname.replace(/\/+$/, "");
        if (!path || path === "/") return void 0;
        return `https://bandcamp.com${path}`;
      } catch (e) {
        return void 0;
      }
    };
    const linkMatch = html.match(/<a[^>]*class=["'][^"']*you-own-this-link[^"']*["'][^>]*href=["']([^"']+)["']/i) || html.match(/<a[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*you-own-this-link[^"']*["']/i) || html.match(/class=["'][^"']*you-own-this[^"']*["'][^>]*>[\s\S]{0,400}?<a[^>]*href=["']([^"']+)["']/i);
    if (linkMatch?.[1]) {
      const norm = normalizeCollectionHref(linkMatch[1]);
      if (norm) return norm;
    }
    const pagedata = extractPagedataBlob(html);
    const fan = pagedata?.identities?.fan || pagedata?.current_fan || pagedata?.fan_data;
    if (fan?.url) {
      const norm = normalizeCollectionHref(fan.url);
      if (norm) return norm;
    }
    if (fan?.username) {
      return `https://bandcamp.com/${encodeURIComponent(String(fan.username).trim())}`;
    }
    return void 0;
  }
  function matchCollectionDownloadUrl(items, redownloadUrls, target) {
    if (!redownloadUrls || typeof redownloadUrls !== "object") return null;
    const normUrl = (raw) => {
      if (!raw) return "";
      try {
        const u = new URL(raw, "https://bandcamp.com");
        return `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
      } catch (e) {
        return String(raw).split("?")[0].replace(/\/+$/, "").toLowerCase();
      }
    };
    const normText = (raw) => cleanHtmlText(raw || "").toLowerCase().replace(/['"`’“”]/g, "").replace(/\s+/g, " ").trim();
    const stripParens = (raw) => raw.replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, " ").replace(/\s+/g, " ").trim();
    const targetUrlNorm = normUrl(target.url);
    const targetTitleNorm = normText(target.title);
    const targetTitleBase = stripParens(targetTitleNorm);
    const targetArtistNorm = normText(target.artist);
    const targetIdNum = target.itemId ? Number(target.itemId) : 0;
    const findRedownloadForItem = (it) => {
      if (!it) return null;
      const typeChar = it.item_type === "package" ? "p" : it.item_type === "track" ? "t" : it.item_type === "album" ? "a" : "";
      const candidateKeys = [];
      if (it.sale_item_id) {
        if (it.sale_item_type) candidateKeys.push(`${it.sale_item_type}${it.sale_item_id}`);
        candidateKeys.push(`p${it.sale_item_id}`, `a${it.sale_item_id}`, `t${it.sale_item_id}`, String(it.sale_item_id));
      }
      if (it.item_id) {
        if (typeChar) candidateKeys.push(`${typeChar}${it.item_id}`);
        candidateKeys.push(`p${it.item_id}`, `a${it.item_id}`, `t${it.item_id}`);
      }
      if (it.tralbum_id) {
        if (it.tralbum_type) candidateKeys.push(`${it.tralbum_type}${it.tralbum_id}`);
        candidateKeys.push(`a${it.tralbum_id}`, `t${it.tralbum_id}`, `p${it.tralbum_id}`);
      }
      if (it.why_key) {
        candidateKeys.push(String(it.why_key));
      }
      for (const k of candidateKeys) {
        if (k && redownloadUrls[k]) {
          return String(redownloadUrls[k]).replace(/&amp;/g, "&").trim();
        }
      }
      if (it.sale_item_id) {
        const sIdStr = String(it.sale_item_id);
        for (const val of Object.values(redownloadUrls)) {
          if (typeof val === "string" && val.includes(`sitem_id=${sIdStr}`)) {
            return val.replace(/&amp;/g, "&").trim();
          }
        }
      }
      return null;
    };
    const scored = [];
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || typeof it !== "object") continue;
      const dlUrl = findRedownloadForItem(it);
      if (!dlUrl) continue;
      let score = 0;
      const itTralbumId = Number(it.tralbum_id || 0);
      const itItemId = Number(it.item_id || 0);
      const itUrlNorm = normUrl(it.item_url || it.tralbum_url);
      const itTitleNorm = normText(it.item_title || it.title);
      const itTitleBase = stripParens(itTitleNorm);
      const itArtistNorm = normText(it.band_name || it.artist);
      if (targetIdNum && (itTralbumId === targetIdNum || itItemId === targetIdNum)) {
        score = 100;
      } else if (targetUrlNorm && itUrlNorm && itUrlNorm === targetUrlNorm) {
        score = 90;
      } else if (targetTitleNorm && itTitleNorm && itTitleNorm === targetTitleNorm) {
        score = 70 + (targetArtistNorm && itArtistNorm && itArtistNorm.includes(targetArtistNorm) ? 15 : 0);
      } else if (targetTitleBase && itTitleBase && itTitleBase === targetTitleBase) {
        score = 50 + (targetArtistNorm && itArtistNorm && itArtistNorm.includes(targetArtistNorm) ? 15 : 0);
      } else if (targetTitleBase && itTitleNorm && (itTitleNorm.includes(targetTitleBase) || targetTitleBase.includes(itTitleNorm))) {
        score = 35 + (targetArtistNorm && itArtistNorm && itArtistNorm.includes(targetArtistNorm) ? 15 : 0);
      }
      if (score > 0) {
        scored.push({ score, dlUrl });
      }
    }
    if (scored.length > 0) {
      scored.sort((a, b) => b.score - a.score);
      return scored[0].dlUrl;
    }
    if (targetIdNum) {
      for (const k of [`a${targetIdNum}`, `t${targetIdNum}`, `p${targetIdNum}`]) {
        if (redownloadUrls[k]) {
          return String(redownloadUrls[k]).replace(/&amp;/g, "&").trim();
        }
      }
    }
    return null;
  }
  function matchCollectionDownloadUrlFromHtml(html, target) {
    if (!html) return null;
    const targetTitle = cleanHtmlText(target.title || "").toLowerCase().trim();
    const targetIdStr = target.itemId ? String(target.itemId) : "";
    const liBlocks = Array.from(
      html.matchAll(/<li[^>]*class=["'][^"']*collection-item-container[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)
    );
    for (const m of liBlocks) {
      const fullLi = m[0];
      const dlMatch = fullLi.match(/class=["'][^"']*redownload-item[^"']*["'][^>]*>[\s\S]*?<a[^>]*href=["']([^"']+)["']/i);
      if (!dlMatch?.[1]) continue;
      const dlUrl = dlMatch[1].replace(/&amp;/g, "&").trim();
      if (targetIdStr && (fullLi.includes(`data-tralbumid="${targetIdStr}"`) || fullLi.includes(`data-itemid="${targetIdStr}"`))) {
        return dlUrl;
      }
      if (target.url && fullLi.toLowerCase().includes(target.url.replace(/\/+$/, "").toLowerCase())) {
        return dlUrl;
      }
      if (targetTitle) {
        const liTitleMatch = fullLi.match(/data-title=["']([^"']+)["']/i) || fullLi.match(/class=["'][^"']*collection-item-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
        const liTitle = cleanHtmlText(liTitleMatch?.[1] || "").toLowerCase().trim();
        if (liTitle && (liTitle === targetTitle || liTitle.includes(targetTitle))) {
          return dlUrl;
        }
      }
    }
    return null;
  }
  function extractArtistBioPicUrl(html, tralbum, globalBioUrl) {
    if (!html && !tralbum) return globalBioUrl;
    const bioPicId = tralbum?.band?.bio_pic_id || tralbum?.bio_pic_id || tralbum?.band_photo_id;
    if (bioPicId) {
      return `https://f4.bcbits.com/img/00${bioPicId}_10.jpg`;
    }
    if (html) {
      const bioContainerMatch = html.match(/id="bio-container"[^>]*>([\s\S]*?)<\/div>/i);
      if (bioContainerMatch) {
        const imgInBio = bioContainerMatch[1].match(/(?:src|data-original)="([^"]+)"/i) || bioContainerMatch[1].match(/https?:\/\/f4\.bcbits\.com\/img\/(?:00\d+|a\d+)_\d+\.jpg/i);
        if (imgInBio) {
          const raw = imgInBio[1] || imgInBio[0];
          return raw.replace(/_\d+\.jpg/, "_10.jpg");
        }
      }
      const bioPicMatch = html.match(/class="[^"]*bio-pic[^"]*"[^>]*src="([^"]+)"/i) || html.match(/class="[^"]*band-photo[^"]*"[^>]*src="([^"]+)"/i) || html.match(/<img[^>]*class="[^"]*(?:bio-pic|band-photo)[^"]*"[^>]*src="([^"]+)"/i);
      if (bioPicMatch?.[1]) {
        return bioPicMatch[1].replace(/_\d+\.jpg/, "_10.jpg");
      }
    }
    return globalBioUrl || void 0;
  }
  function cleanBandcampUrl(input) {
    if (!input) return "";
    let cleaned = input.trim();
    if (cleaned.includes("url=")) {
      const match = cleaned.match(/url=([^&]+)/);
      if (match) {
        try {
          cleaned = decodeURIComponent(match[1]);
        } catch (e) {
          cleaned = match[1];
        }
      }
    }
    try {
      if (cleaned.includes("%3A") || cleaned.includes("%2F") || cleaned.includes("%3a") || cleaned.includes("%2f")) {
        cleaned = decodeURIComponent(cleaned);
      }
    } catch (e) {
    }
    cleaned = cleaned.replace(/(\/music)+$/i, "/music");
    cleaned = cleaned.replace(/\/+$/, "");
    if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
      cleaned = "https://" + cleaned;
    }
    try {
      const parsed = new URL(cleaned);
      if (parsed.hostname.endsWith(".bandcamp.com") && (parsed.pathname === "" || parsed.pathname === "/")) {
        cleaned = `${parsed.origin}/music`;
      }
    } catch (e) {
    }
    return cleaned;
  }
  function extractImageNumericId(url) {
    if (!url) return "";
    const m = url.match(/[a0-9]*?(\d{6,})_/);
    return m ? m[1].replace(/^0+/, "") : "";
  }
  function cleanPhotoSectionTitle(rawTitle) {
    if (!rawTitle) return "";
    let clean = cleanHtmlText(rawTitle);
    clean = clean.replace(/["'“”‘’]/g, "");
    clean = clean.replace(/[:*?"<>|\\\/]/g, " - ");
    clean = clean.replace(/\s+package\s+image$/i, "");
    clean = clean.replace(/\s+image$/i, "");
    clean = clean.replace(/\s*-\s*-\s*/g, " - ");
    clean = clean.replace(/\s{2,}/g, " ");
    clean = clean.replace(/^[\s\-_.]+/, "").replace(/[\s\-_.]+$/, "");
    if (/^package(\s+image)?$/i.test(clean) || /^photo(\s+\d+)?$/i.test(clean)) {
      return "";
    }
    return clean;
  }
  function extractExtraPhotosWithTitles(html, artUrl, artistBioPicUrl) {
    if (!html) return { extraImages: [], extraPhotos: [] };
    const coverId = extractImageNumericId(artUrl);
    const bioId = extractImageNumericId(artistBioPicUrl);
    const seenIds = /* @__PURE__ */ new Set();
    if (coverId) seenIds.add(coverId);
    if (bioId) seenIds.add(bioId);
    const excludedImageIds = /* @__PURE__ */ new Set();
    const collectorsBlocks = Array.from(
      html.matchAll(
        /<(?:div|section|ul|ol)[^>]*(?:id=["']collectors-token["']|class=["'][^"']*(?:collected-by|collectors|deper-fans|fans-wrapper|fans)[^"']*["'])[^>]*>([\s\S]*?)<\/(?:div|section|ul|ol)>/gi
      )
    ).concat(
      Array.from(html.matchAll(/<(?:li|a|div)[^>]*class=["'][^"']*(?:collector|fan-pic|fan\b)[^"']*["'][^>]*>([\s\S]*?)<\/(?:li|a|div)>/gi))
    );
    for (const cb of collectorsBlocks) {
      const fanImgs = Array.from(cb[0].matchAll(/bcbits\.com\/img\/([a-z0-9_-]+_\d+\.jpg)/gi)).map((x) => x[0]);
      for (const fi of fanImgs) {
        const id = extractImageNumericId(fi);
        if (id) excludedImageIds.add(id);
      }
    }
    const discoBlocks = Array.from(
      html.matchAll(/<(?:li|div|section)[^>]*(?:id=["']buyFullDiscography["']|class=["'][^"']*buyFullDiscography[^"']*["'])[^>]*>([\s\S]*?)<\/(?:li|div|section)>/gi)
    );
    for (const dm of discoBlocks) {
      const discoImgs = Array.from(dm[0].matchAll(/bcbits\.com\/img\/([a-z0-9_-]+_\d+\.jpg)/gi)).map((x) => x[0]);
      for (const di of discoImgs) {
        const id = extractImageNumericId(di);
        if (id) excludedImageIds.add(id);
      }
    }
    const extraPhotos = [];
    const addPhoto = (rawUrl, sectionTitle) => {
      if (!rawUrl || typeof rawUrl !== "string") return;
      const cleanUrl = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
      const highResUrl = cleanUrl.replace(/_\d+\.jpg/, "_10.jpg");
      const id = extractImageNumericId(highResUrl);
      if (!id || excludedImageIds.has(id)) return;
      let title = cleanPhotoSectionTitle(sectionTitle || "");
      if (/^package(\s+image)?$/i.test(title) || /^photo(\s+\d+)?$/i.test(title)) {
        title = "";
      }
      const existing = extraPhotos.find((p) => extractImageNumericId(p.url) === id);
      if (existing) {
        if (!existing.title && title) {
          existing.title = title;
        }
        return;
      }
      if (seenIds.has(id)) return;
      seenIds.add(id);
      extraPhotos.push({
        url: highResUrl,
        title: title || void 0
      });
    };
    const extractPackageTitle = (block) => {
      const mSpan = block.match(/<span[^>]*id=["']package[-_]title(?:[-_][^"']*)?["'][^>]*>([\s\S]*?)<\/span>/i);
      if (mSpan) {
        const innerHtml = mSpan[1];
        const subSpanMatch = innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) || innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) || innerHtml.match(/<span[^>]*class=["'][^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
        let rawText = "";
        if (subSpanMatch) {
          rawText = subSpanMatch[1];
        } else {
          rawText = innerHtml;
        }
        const t = cleanPhotoSectionTitle(cleanHtmlText(rawText));
        if (t && !/discography/i.test(t)) return t;
      }
      const mIdLoose = block.match(/id=["']package[-_]title(?:[-_][^"']*)?["'][^>]*>\s*([^<\r\n]+)/i);
      if (mIdLoose) {
        const t = cleanPhotoSectionTitle(mIdLoose[1]);
        if (t && !/discography/i.test(t)) return t;
      }
      const mId = block.match(/<([a-z0-9]+)[^>]*id=["']package[-_]title(?:[-_][^"']*)?["'][^>]*>([\s\S]*?)<\/\1>/i);
      if (mId) {
        const t = cleanPhotoSectionTitle(mId[2].split("<")[0].trim() || mId[2]);
        if (t && !/discography/i.test(t)) return t;
      }
      const m1 = block.match(/<([a-z0-9]+)[^>]*class=["'][^"']*buyItemPackageTitle[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
      if (m1) {
        const t = cleanPhotoSectionTitle(m1[2]);
        if (t) return t;
      }
      const m2 = block.match(/<([a-z0-9]+)[^>]*class=["'][^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
      if (m2) {
        const t = cleanPhotoSectionTitle(m2[2]);
        if (t && !/discography/i.test(t)) return t;
      }
      const m3 = block.match(/<([a-z0-9]+)[^>]*class=["'][^"']*(?:package-title|merch-item-title)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
      if (m3) {
        const t = cleanPhotoSectionTitle(m3[2]);
        if (t) return t;
      }
      const m4 = block.match(/<(h[34])[^>]*>([\s\S]*?)<\/\1>/i);
      if (m4) {
        const t = cleanPhotoSectionTitle(m4[2]);
        if (t && !/discography/i.test(t)) return t;
      }
      return "";
    };
    const startRegex = /<(?:li|div)[^>]*class=["'][^"']*(?:buyItem|merch-item|package)[^"']*["'][^>]*>/gi;
    const allMatches = Array.from(html.matchAll(startRegex));
    const topLevelStarts = allMatches.filter((m) => !/more-thumbs|thumb/i.test(m[0]));
    for (let i = 0; i < topLevelStarts.length; i++) {
      const startIndex = topLevelStarts[i].index;
      const nextIndex = i + 1 < topLevelStarts.length ? topLevelStarts[i + 1].index : html.length;
      let block = html.substring(startIndex, nextIndex);
      const boundaryMatch = block.match(/<\/li>\s*(?=<li\s+id=|<li\s+class=|<table\s+class=|<div\s+class=["'](?:collected-by|collectors|fans)["']|<section|<footer)/i);
      if (boundaryMatch && boundaryMatch.index !== void 0) {
        block = block.substring(0, boundaryMatch.index + boundaryMatch[0].length);
      } else {
        const endBoundary = block.search(
          /<(?:div|section|table|ul|ol)[^>]*(?:id=["']collectors-token["']|class=["'][^"']*(?:collected-by|collectors|fans)[^"']*|id=["']track_table["']|<footer)/i
        );
        if (endBoundary !== -1) {
          block = block.substring(0, endBoundary);
        }
      }
      if (/buyFullDiscography|full\s+digital\s+discography/i.test(block)) {
        const discoImgs = Array.from(
          block.matchAll(/(?:href|src|data-original|data-lazy-src)=["']([^"']*bcbits\.com\/img\/[^"']+_\d+\.jpg)["']/gi)
        ).map((m) => m[1]);
        for (const u of discoImgs) {
          const id = extractImageNumericId(u);
          if (id) excludedImageIds.add(id);
        }
        continue;
      }
      if (/buyItemDigital|buyItem\s+digital|\bdigital\b/i.test(block) && !/package/i.test(block)) {
        continue;
      }
      const packageTitle = extractPackageTitle(block);
      const imgUrls = Array.from(
        block.matchAll(/(?:href|src|data-original|data-lazy-src)=["']([^"']*bcbits\.com\/img\/[^"']+_\d+\.jpg)["']/gi)
      ).map((m) => m[1]);
      for (const u of imgUrls) {
        addPhoto(u, packageTitle);
      }
    }
    const popupAnchors = Array.from(
      html.matchAll(/<a[^>]*class=["'][^"']*popupImage[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)
    );
    for (const pa of popupAnchors) {
      const fullAnchor = pa[0];
      if (/discography/i.test(fullAnchor)) continue;
      const href = pa[1];
      const inner = pa[2];
      const rawTitle = fullAnchor.match(/title=["']([^"']+)["']/i)?.[1] || inner.match(/alt=["']([^"']+)["']/i)?.[1] || "";
      const cleanTitle = cleanPhotoSectionTitle(rawTitle);
      addPhoto(href, cleanTitle || void 0);
    }
    const moreThumbsMatch = Array.from(html.matchAll(/<ul[^>]*class=["'][^"']*more-thumbs[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi));
    for (const mtm of moreThumbsMatch) {
      const thumbBlocks = Array.from(mtm[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi));
      for (const tb of thumbBlocks) {
        const uMatch = tb[1].match(/(?:href|src|data-original|data-lazy-src)=["']([^"']*bcbits\.com\/img\/[^"']+_\d+\.jpg)["']/i);
        const rawTitle = tb[1].match(/(?:title|alt)=["']([^"']+)["']/i)?.[1] || "";
        const cleanTitle = cleanPhotoSectionTitle(rawTitle);
        if (uMatch) {
          addPhoto(uMatch[1], cleanTitle || void 0);
        }
      }
    }
    for (const photo of extraPhotos) {
      if (!photo.title || /^photo/i.test(photo.title)) {
        const imgId = extractImageNumericId(photo.url);
        if (imgId) {
          let idx = -1;
          let searchFrom = 0;
          while ((idx = html.indexOf(imgId, searchFrom)) !== -1) {
            searchFrom = idx + imgId.length;
            const scriptStart = html.lastIndexOf("<script", idx);
            const scriptEnd = html.indexOf("<\/script>", idx);
            if (scriptStart !== -1 && scriptEnd !== -1 && scriptEnd > idx) {
              const tag = html.substring(scriptStart, idx);
              if (/application\/ld\+json/i.test(tag)) {
                continue;
              }
            }
            const start = Math.max(0, idx - 3e3);
            const end = Math.min(html.length, idx + 3e3);
            const snippet = html.substring(start, end);
            const nearbySpan = snippet.match(/<span[^>]*id=["']package[-_]title(?:[-_][^"']*)?["'][^>]*>([\s\S]*?)<\/span>/i);
            if (nearbySpan) {
              const innerHtml = nearbySpan[1];
              const sub = innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) || innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) || innerHtml.match(/<span[^>]*class=["'][^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
              const raw = sub ? sub[1] : innerHtml;
              const clean = cleanPhotoSectionTitle(cleanHtmlText(raw));
              if (clean && !/discography/i.test(clean)) {
                photo.title = clean;
                break;
              }
            }
          }
        }
      }
    }
    return {
      extraImages: extraPhotos.map((p) => p.url),
      extraPhotos
    };
  }
  function parseReleasePageData(subHtml, tralbum, item, origin, fallbackArtist, globalArtistBioPicUrl) {
    const current = tralbum?.current;
    const isPurchased = Boolean(
      tralbum?.is_purchased || tralbum?.has_purchased || tralbum?.you_own_it || /you\s+own\s+this|you\s+own\s+it|class="[^"]*you-own-this/i.test(subHtml)
    );
    const collectionUrl = extractCollectionUrlFromHtml(subHtml);
    const minPrice = current?.minimum_price != null ? current.minimum_price : 0;
    const isSetPrice = Boolean(current?.is_set_price);
    const rawFreeDlPage = tralbum?.freeDownloadPage || null;
    const isFullPageHtml = /class=["'][^"']*tralbumCommands[^"']*["']|<li[^>]*class=["'][^"']*buyItem[^"']*["']|band-name-location|name-section|trackView/i.test(subHtml);
    const cmdScanHtml = subHtml.replace(/<li[^>]*class=["'][^"']*buyFullDiscography[^"']*["'][^>]*>(?:(?!<li\b)[\s\S])*?<\/li>/gi, "").replace(/<(?:li|div)[^>]*id=["']buyFullDiscography["'][^>]*>(?:(?!<(?:li|div)\b)[\s\S])*?<\/(?:li|div)>/gi, "");
    const tralbumCmdsMatch = cmdScanHtml.match(
      /<ul[^>]*class=["'][^"']*tralbumCommands[^"']*["'][^>]*>([\s\S]*?)(?=<div\b[^>]*(?:id=["']trackInfo|class=["'][^"']*tralbum-(?:about|credits))|<table\b|$)/i
    );
    const cmdsScopeHtml = tralbumCmdsMatch ? tralbumCmdsMatch[1] : isFullPageHtml ? "" : cmdScanHtml;
    const digitalBuyMatch = cmdsScopeHtml.match(
      /<li\b([^>]*class=["'][^"']*(?:\bbuyItem\b[^"']*\bdigital\b|\bdigital\b[^"']*\bbuyItem\b|buyItemDigital)[^"']*["'][^>]*)>([\s\S]*?)<\/li>/i
    );
    const isDigitalBuyHidden = Boolean(
      digitalBuyMatch && /style=["'][^"']*display\s*:\s*none/i.test(digitalBuyMatch[1] || "")
    );
    const digitalBuyBlock = digitalBuyMatch && !isDigitalBuyHidden ? digitalBuyMatch[2] : "";
    const extractActionLinks = (htmlFragment) => {
      const links = [];
      const rx = /<(button|a)\b([^>]*)>([\s\S]{0,450}?)<\/\1>/gi;
      let m;
      while ((m = rx.exec(htmlFragment)) !== null) {
        const attrs = m[2] || "";
        const classMatch = attrs.match(/class=["']([^"']*)["']/i);
        const classes = classMatch ? classMatch[1] : "";
        if (!/(?:buy-link|download-link)/i.test(classes)) continue;
        const text = cleanHtmlText((m[3] || "").replace(/<[^>]+>/g, " "));
        if (text) links.push({ classes, text });
      }
      return links;
    };
    const digitalBlockLinks = digitalBuyBlock ? extractActionLinks(digitalBuyBlock) : [];
    const scopedCmdLinks = extractActionLinks(cmdsScopeHtml);
    const isFreeButtonLabel = (text) => /^free\s+download$/i.test(text.trim());
    const isDigitalActionLabel = (text) => /^(?:buy\s+digital(?:\s+(?:album|track))?|pre-?order\s+digital(?:\s+(?:album|track))?|free\s+download|download\s+(?:album|track))$/i.test(
      text.trim()
    );
    const hasFreeDownloadButton = Boolean(
      digitalBlockLinks.some((l) => isFreeButtonLabel(l.text)) || digitalBuyBlock && /<(?:button|a)\b[^>]*>[\s\S]{0,200}?\bfree\s+download\b[\s\S]{0,200}?<\/(?:button|a)>/i.test(digitalBuyBlock) || scopedCmdLinks.some((l) => isFreeButtonLabel(l.text))
    );
    const hasNypText = Boolean(
      digitalBuyBlock && (/name\s+your\s+price/i.test(digitalBuyBlock) || /buyItemNyp/i.test(digitalBuyBlock))
    );
    const digitalBlockHasAction = Boolean(
      digitalBlockLinks.some((l) => isDigitalActionLabel(l.text) || /buy\s+digital|pre-?order\s+digital|free\s+download|download/i.test(l.text)) || hasNypText || digitalBuyBlock && /<(?:button|a)\b[^>]*>[\s\S]{0,200}?\b(?:free\s+download|buy\s+digital|pre-?order\s+digital)\b[\s\S]{0,200}?<\/(?:button|a)>/i.test(digitalBuyBlock)
    );
    const hasExplicitUnavailableDigitalBlock = Boolean(
      digitalBuyBlock && !digitalBlockHasAction && /\b(?:not\s+available|unavailable|streaming\s+only|no\s+digital|physical\s+only)\b/i.test(
        cleanHtmlText(digitalBuyBlock.replace(/<[^>]+>/g, " "))
      )
    );
    const isSubscriberOnlyDigitalBlock = Boolean(
      digitalBuyBlock && /\bsubscrib/i.test(digitalBuyBlock) && !digitalBlockLinks.some((l) => isDigitalActionLabel(l.text)) && !hasNypText
    );
    const hasExplicitNoDigitalFlag = tralbum?.has_digital_download === false || current?.has_digital_download === false;
    const tracksArrForAudioCheck = Array.isArray(tralbum?.trackinfo) ? tralbum.trackinfo : [];
    const hasAnyAudioOrDownloadableTrack = tracksArrForAudioCheck.some(
      (t) => Boolean(t?.file) || Boolean(t?.is_downloadable)
    );
    const hasNoAudioData = tralbum?.hasAudio === false && (tracksArrForAudioCheck.length === 0 || !hasAnyAudioOrDownloadableTrack);
    const isDigitalPreorderHint = Boolean(
      current?.is_preorder === true || current?.is_preorder === 1 || tralbum?.is_preorder === true || tralbum?.is_preorder === 1 || digitalBlockLinks.some((l) => /pre-?order\s+digital/i.test(l.text))
    );
    const hasDigitalBuyBlock = Boolean(
      digitalBuyBlock && digitalBlockHasAction && !isSubscriberOnlyDigitalBlock && !hasExplicitUnavailableDigitalBlock || !tralbumCmdsMatch && !isFullPageHtml && /class=["'][^"']*buyItemDigital[^"']*["']/i.test(cmdScanHtml) && !isSubscriberOnlyDigitalBlock || scopedCmdLinks.some((l) => isDigitalActionLabel(l.text))
    );
    const hasDownloadDescId = Boolean(
      current?.download_desc_id != null && Number(current.download_desc_id) > 0
    );
    const digitalBlockPaidOnly = Boolean(
      digitalBuyBlock && digitalBlockHasAction && !hasFreeDownloadButton && !hasNypText && minPrice > 0
    );
    const rawHasDigitalDownload = Boolean(
      isPurchased || !hasExplicitNoDigitalFlag && (hasDigitalBuyBlock || hasFreeDownloadButton || !isFullPageHtml && (hasDownloadDescId || Boolean(rawFreeDlPage) || current?.download_pref === 1 || current?.minimum_price != null && current.minimum_price > 0))
    );
    const hasDigitalDownload = Boolean(
      isPurchased || rawHasDigitalDownload && (isDigitalPreorderHint || digitalBlockPaidOnly || !hasNoAudioData)
    );
    const hasFreeButton = Boolean(
      hasFreeDownloadButton || hasDigitalDownload && !digitalBuyBlock && current?.download_pref === 1 || hasDigitalDownload && digitalBuyBlock && current?.download_pref === 1 && minPrice === 0
    );
    const isZeroEligible = hasDigitalDownload && (minPrice === 0 || hasFreeButton);
    const emailFlagSet = current?.require_email === 1 || current?.require_email_0 === 1;
    const isEmailWalled = Boolean(
      isZeroEligible && (hasFreeButton && (emailFlagSet || !rawFreeDlPage) || !hasFreeButton && (emailFlagSet || current?.download_pref === 2 || hasNypText))
    );
    const isNypEligible = isZeroEligible && (hasNypText || emailFlagSet);
    const freeDlPage = hasDigitalDownload && !isEmailWalled && hasFreeButton && !emailFlagSet ? rawFreeDlPage : null;
    const requireEmail = isEmailWalled;
    let isFutureDate = false;
    let hasValidReleaseDate = false;
    let preorderShortDate = "";
    if (current?.release_date) {
      try {
        const rd = new Date(current.release_date);
        if (!isNaN(rd.getTime())) {
          hasValidReleaseDate = true;
          const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
          preorderShortDate = `${monthNames[rd.getMonth()]}, ${rd.getDate()}`;
          if (rd.getTime() > Date.now()) {
            isFutureDate = true;
          }
        }
      } catch (e) {
      }
    }
    const hasDigitalPreorderButton = Boolean(
      /<button[^>]*class="[^"]*(?:buy-link|download-link)[^"]*"[^>]*>\s*pre-?order\s+digital/i.test(subHtml) || /<li[^>]*class="[^"]*buyItem[^"]*digital[^"]*"[^>]*>[\s\S]{0,300}?pre-?order\s+digital/i.test(subHtml) || /buyItemDigital[^"]*"[^>]*>[\s\S]{0,300}?pre-?order\s+digital/i.test(subHtml)
    );
    const hasExplicitTralbumPreorder = Boolean(
      current?.is_preorder === true || current?.is_preorder === 1 || tralbum?.is_preorder === true || tralbum?.is_preorder === 1
    );
    let isPreorder = false;
    if (!hasDigitalDownload) {
      isPreorder = false;
    } else if (hasValidReleaseDate && !isFutureDate) {
      isPreorder = false;
    } else if (hasExplicitTralbumPreorder) {
      isPreorder = true;
    } else if (hasDigitalPreorderButton) {
      isPreorder = true;
    } else if (isFutureDate && (/\breleases\s+[A-Za-z]+\s+\d+/i.test(subHtml) || /pre-?order\s+digital/i.test(subHtml))) {
      isPreorder = true;
    }
    const hasPlayableTrackStream = tracksArrForAudioCheck.some(
      (t) => Boolean(t?.file && typeof t.file === "object" && Object.values(t.file).some(Boolean))
    );
    const trackTableForPlayCheck = subHtml.match(/<table[^>]*id=["']track_table["'][^>]*>([\s\S]*?)<\/table>/i)?.[1] || "";
    const hasEnabledPlayStatusDiv = /<(?:div|a|button)\b[^>]*class=["'][^"']*\bplay_status\b(?![^"']*\bdisabled\b)[^"']*["']/i.test(trackTableForPlayCheck);
    const noDigitalBadge = hasPlayableTrackStream || hasEnabledPlayStatusDiv ? "listen_only" : "no_digital";
    let isFree = false;
    let isNyp = false;
    let isPaid = false;
    let isNoDigital = false;
    let badgeType = "free";
    if (isPurchased) {
      isFree = true;
      badgeType = "own";
    } else if (!hasDigitalDownload) {
      isNoDigital = true;
      isPaid = false;
      isFree = false;
      isNyp = false;
      badgeType = noDigitalBadge;
    } else if (isPreorder) {
      badgeType = "preorder";
      isPaid = true;
      isFree = false;
      isNyp = false;
    } else if (isEmailWalled) {
      isNyp = true;
      isFree = true;
      isPaid = false;
      badgeType = "email";
    } else if (Boolean(freeDlPage)) {
      isFree = true;
      badgeType = "free";
    } else if (minPrice > 0 && !isZeroEligible) {
      isPaid = true;
      isFree = false;
      isNyp = false;
      badgeType = "paid";
    } else if (hasFreeButton || minPrice === 0 && current?.download_pref === 1) {
      isFree = true;
      badgeType = "free";
    } else if (isNypEligible) {
      isNyp = true;
      badgeType = "email";
    } else if (minPrice > 0) {
      isPaid = true;
      badgeType = "paid";
    } else {
      isNoDigital = true;
      isFree = false;
      badgeType = noDigitalBadge;
    }
    const cur = current?.currency || "EUR";
    const curSymbol = cur === "EUR" ? "\u20AC" : cur === "USD" ? "$" : cur === "GBP" ? "\xA3" : cur;
    let priceFormatted = "Paid";
    if (badgeType === "own") {
      priceFormatted = "Own";
    } else if (badgeType === "listen_only") {
      priceFormatted = "Listen-Only";
    } else if (badgeType === "no_digital") {
      priceFormatted = "No Digital";
    } else if (badgeType === "preorder") {
      const pricePart = minPrice > 0 ? `(${curSymbol}${minPrice})` : "";
      priceFormatted = ["Pre-order", pricePart, preorderShortDate].filter(Boolean).join(" ");
    } else if (badgeType === "free") {
      priceFormatted = "Free";
    } else if (badgeType === "email") {
      priceFormatted = minPrice > 0 ? `Email (${curSymbol}${minPrice})` : "Email";
    } else if (badgeType === "paid") {
      priceFormatted = minPrice > 0 ? `Paid (${curSymbol}${minPrice})` : "Paid";
    }
    const audioStreams = [];
    if (tralbum?.trackinfo && Array.isArray(tralbum.trackinfo)) {
      tralbum.trackinfo.forEach((t, idx) => {
        const stream = t.file?.["mp3-128"];
        audioStreams.push({
          trackNum: t.track_num || idx + 1,
          title: cleanHtmlText(t.title) || `Track ${idx + 1}`,
          streamUrl: stream || void 0,
          url: stream || void 0,
          duration: t.duration ? Math.round(t.duration) : void 0,
          lyrics: t.lyrics ? String(t.lyrics).trim() : void 0
        });
      });
    }
    const artId = tralbum?.art_id;
    const artUrl = artId ? `https://f4.bcbits.com/img/a${artId}_10.jpg` : item.artUrl || "";
    const artistBioPicUrl = extractArtistBioPicUrl(subHtml, tralbum, globalArtistBioPicUrl);
    const { extraImages, extraPhotos } = extractExtraPhotosWithTitles(subHtml, artUrl, artistBioPicUrl);
    const allImages = extraImages;
    const aboutMatch = subHtml.match(/class="[^"]*tralbum-about[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || subHtml.match(/class="[^"]*track_story[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const creditsMatch = subHtml.match(/class="[^"]*tralbum-credits[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const licenseMatch = subHtml.match(/<div[^>]*id="license"[^>]*>([\s\S]*?)<\/div>/i) || subHtml.match(/<div[^>]*class="[^"]*license[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const lyricsDivMatch = subHtml.match(/class="[^"]*lyricsText[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const fromAlbumMatch = subHtml.match(/from\s+the\s+album\s*<a[^>]*>([^<]+)<\/a>/i) || subHtml.match(/class="[^"]*albumTitle[^"]*"[^>]*>([^<]+)</i);
    const fromAlbumTitle = tralbum?.album_title || tralbum?.current?.album_title || cleanHtmlText(fromAlbumMatch?.[1]);
    const firstTrackAbout = tralbum?.trackinfo?.[0]?.about ? cleanHtmlText(tralbum.trackinfo[0].about) : "";
    const firstTrackCredits = tralbum?.trackinfo?.[0]?.credits ? cleanHtmlText(tralbum.trackinfo[0].credits) : "";
    const aboutText = cleanHtmlText(current?.about) || cleanHtmlText(tralbum?.about) || firstTrackAbout || cleanHtmlText(aboutMatch?.[1]);
    const creditsText = cleanHtmlText(current?.credits) || cleanHtmlText(tralbum?.credits) || firstTrackCredits || cleanHtmlText(creditsMatch?.[1]);
    const licenseText = cleanHtmlText(licenseMatch?.[1]);
    const pageLyrics = cleanHtmlText(lyricsDivMatch?.[1]);
    let tagsMatches = tralbum?.tags && Array.isArray(tralbum.tags) && tralbum.tags.length > 0 ? tralbum.tags : Array.from(subHtml.matchAll(/<a[^>]*class="tag"[^>]*>([^<]+)<\/a>/gi)).map((tm) => cleanHtmlText(tm[1]));
    tagsMatches = Array.from(new Set(tagsMatches)).filter(Boolean);
    const albumArtistMatch = subHtml.match(/class="albumTitle"[^>]*>[\s\S]*?<span[^>]*class="artist"[^>]*>[\s\S]*?by\s*<a[^>]*>([^<]+)<\/a>/i) || subHtml.match(/<h3 class="albumTitle"[^>]*>[\s\S]*?<span>by\s*<a[^>]*>([^<]+)<\/a>/i) || subHtml.match(/<h3 class="albumTitle"[^>]*>[\s\S]*?by\s*<span>\s*<a[^>]*>([^<]+)<\/a>/i) || subHtml.match(/by\s+<span itemprop="byArtist">[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
    const artistElMatch = albumArtistMatch || subHtml.match(/#band-name-location[^>]*class="title"[^>]*>([^<]+)/i) || subHtml.match(/<span[^>]*class="title"[^>]*>([^<]+)<\/span>/i) || subHtml.match(/<span\s+class="artist"[^>]*>([^<]+)<\/span>/i) || subHtml.match(/property="og:site_name"[^>]*content="([^"]+)"/i);
    const artist = cleanHtmlText(
      current?.artist || tralbum?.artist || tralbum?.band?.name || artistElMatch?.[1] || fallbackArtist
    );
    const dateMetaMatch = subHtml.match(/itemprop="datePublished"[^>]*content="([^"]+)"/i) || subHtml.match(/class="released"[^>]*>[\s\S]*?released\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i) || subHtml.match(/property="music:release_date"[^>]*content="([^"]+)"/i);
    const rawDate = current?.release_date || current?.publish_date || tralbum?.album_release_date || dateMetaMatch?.[1];
    const dotDate = formatDateToDotString(rawDate);
    let humanDate = void 0;
    if (rawDate) {
      try {
        const d = new Date(String(rawDate).replace(/released\s+/i, "").trim());
        if (!isNaN(d.getTime())) {
          humanDate = d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
        }
      } catch (e) {
      }
    }
    if (!humanDate && dotDate) {
      humanDate = dotDate;
    }
    const releaseTitle = cleanHtmlText(current?.title || item.title);
    const formatDuration = (sec) => {
      if (!sec) return "";
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return ` (${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")})`;
    };
    const trackListFormatted = audioStreams.length > 0 ? audioStreams.map((s) => `${s.trackNum}. ${s.title}${formatDuration(s.duration)}`) : [];
    const eqDivider = "=".repeat(80);
    const dashDivider = "-".repeat(80);
    const tracksWithLyrics = audioStreams.filter((s) => s.lyrics && s.lyrics.trim().length > 0);
    let lyricsBlock = "";
    if (tracksWithLyrics.length > 0) {
      lyricsBlock = `${eqDivider}
LYRICS
${dashDivider}
(Track lyrics are also saved as separate .lrc files inside info ZIP)

` + tracksWithLyrics.map((t) => `--- Track ${t.trackNum}: ${t.title} ---
${t.lyrics}
`).join("\n") + "\n";
    } else if (pageLyrics) {
      lyricsBlock = `${eqDivider}
LYRICS
${dashDivider}
${pageLyrics}

`;
    }
    let infoText = `Artist       : ${artist}
Title        : ${releaseTitle}
`;
    infoText += `Release Date : ${humanDate || "Unknown"}${dotDate && humanDate !== dotDate ? ` (${dotDate})` : ""}
`;
    infoText += `Type         : ${item.type.toUpperCase()}
`;
    if (fromAlbumTitle) {
      infoText += `From Album   : ${fromAlbumTitle}
`;
    }
    const effectiveReleaseOrigin = resolveReleaseOrigin(subHtml, tralbum, item.url, origin);
    infoText += `Bandcamp URL : ${item.url}
`;
    infoText += `Artist Page  : ${effectiveReleaseOrigin}

`;
    if (trackListFormatted.length > 0) {
      const totalSec = audioStreams.reduce((acc, s) => acc + (s.duration || 0), 0);
      let totalDurationFormatted = "";
      if (totalSec > 0) {
        const hours = Math.floor(totalSec / 3600);
        const minutes = Math.floor(totalSec % 3600 / 60);
        const seconds = Math.floor(totalSec % 60);
        if (hours > 0) {
          totalDurationFormatted = `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
        } else {
          totalDurationFormatted = `${minutes}:${String(seconds).padStart(2, "0")}`;
        }
      }
      const countStr = `${trackListFormatted.length} Track${trackListFormatted.length > 1 ? "s" : ""}`;
      const headerDetails = totalDurationFormatted ? `${countStr}, ${totalDurationFormatted}` : countStr;
      infoText += `${eqDivider}
TRACKLIST (${headerDetails})
${dashDivider}
${trackListFormatted.join("\n")}

`;
    }
    if (aboutText) {
      infoText += `${eqDivider}
LINER NOTES / ABOUT
${dashDivider}
${aboutText}

`;
    }
    if (creditsText) {
      infoText += `${eqDivider}
CREDITS
${dashDivider}
${creditsText}

`;
    }
    const artistBio = extractArtistBioDetails(subHtml);
    if (artistBio.formattedBlock) {
      infoText += `${eqDivider}
ARTIST BIO
${dashDivider}
${artistBio.formattedBlock}

`;
    }
    if (tagsMatches.length > 0) {
      infoText += `${eqDivider}
TAGS & GENRES
${dashDivider}
${tagsMatches.join(", ")}

`;
    }
    if (lyricsBlock) {
      infoText += lyricsBlock;
    }
    infoText += `${eqDivider}
Downloaded with Bandcamp Free & NYP Bulk Downloader
`;
    const aqMatch = subHtml.match(/<([a-z0-9]+)\b[^>]*class=["']([^"']*\baudio-quality\b[^"']*)["'][^>]*>([\s\S]*?)<\/\1>/i);
    const aqClasses = aqMatch?.[2] || "";
    const isHiRes = /\bhi-res\b/i.test(aqClasses) || void 0;
    let audioQuality = void 0;
    if (aqMatch && aqMatch[3]) {
      const rawAq = cleanHtmlText(aqMatch[3]);
      const specMatch = rawAq.match(/(\d+\s*-?\s*bit\s*\/\s*[\d.]+\s*k?Hz)/i);
      const cleanedAq = specMatch ? specMatch[1].replace(/\s+/g, "") : rawAq.replace(/^Download\s+available\s+in\s+/i, "").replace(/\.+$/, "").trim();
      if (cleanedAq) {
        audioQuality = cleanedAq;
      }
    }
    return {
      releaseTitle,
      artist,
      artUrl,
      artistBioPicUrl,
      extraImages,
      extraPhotos,
      allImages,
      humanDate,
      dotDate,
      isFree,
      isNyp,
      isPurchased,
      isPaid,
      isPreorder,
      isNoDigital,
      badgeType,
      minPrice,
      priceFormatted,
      requireEmail,
      freeDlPage: freeDlPage || void 0,
      collectionUrl,
      trackListFormatted,
      audioStreams,
      aboutText,
      creditsText,
      licenseText,
      tagsMatches,
      infoText,
      artistBioText: artistBio.formattedBlock || void 0,
      fromAlbumTitle,
      audioQuality,
      isHiRes
    };
  }
  function resolveReleaseOrigin(subHtml, tralbum, itemUrl, fallbackOrigin = "") {
    const tryOrigin = (raw) => {
      if (!raw || typeof raw !== "string") return "";
      try {
        const cleaned = cleanHtmlText(raw).trim();
        if (!/^https?:\/\//i.test(cleaned)) return "";
        return new URL(cleaned).origin;
      } catch {
        return "";
      }
    };
    const fromItemUrl = tryOrigin(itemUrl);
    if (fromItemUrl) return fromItemUrl;
    const fromTralbum = tryOrigin(tralbum?.url);
    if (fromTralbum) return fromTralbum;
    if (subHtml) {
      const ogMatch = subHtml.match(/<meta[^>]*property=["']og:url["'][^>]*content=["']([^"']+)["']/i) || subHtml.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:url["']/i);
      const fromOg = tryOrigin(ogMatch?.[1]);
      if (fromOg) return fromOg;
      const canonicalMatch = subHtml.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) || subHtml.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
      const fromCanonical = tryOrigin(canonicalMatch?.[1]);
      if (fromCanonical) return fromCanonical;
    }
    return tryOrigin(fallbackOrigin) || fallbackOrigin || "";
  }
  function extractTrackCandidatesForNoDigitalAlbum(subHtml, tralbum, origin, releaseUrl) {
    const effectiveOrigin = resolveReleaseOrigin(subHtml, tralbum, releaseUrl, origin);
    if (!subHtml || !effectiveOrigin) return [];
    const trackTableMatch = subHtml.match(/<table[^>]*id=["']track_table["'][^>]*>([\s\S]*?)<\/table>/i);
    const trackTableHtml = trackTableMatch ? trackTableMatch[1] : "";
    const dlColMatches = trackTableHtml ? Array.from(trackTableHtml.matchAll(/<td[^>]*class=["'][^"']*download-col[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi)) : [];
    const hasDownloadColSignal = dlColMatches.some((m) => {
      const cell = m[1] || "";
      return /<(?:a|button)\b[^>]*>|\b(?:buy\s+track|free\s+download|download)\b/i.test(cell);
    });
    const tracksArr = Array.isArray(tralbum?.trackinfo) ? tralbum.trackinfo : [];
    const hasTralbumTrackSignal = tracksArr.some(
      (t) => Boolean(t?.is_downloadable) || Boolean(t?.has_free_download)
    );
    if (!hasDownloadColSignal && !hasTralbumTrackSignal) {
      return [];
    }
    const seenUrls = /* @__PURE__ */ new Set();
    const candidates = [];
    const addCandidate = (trackNum, trackId, title, rawHref) => {
      if (!rawHref) return;
      let absUrl = "";
      try {
        const u = new URL(rawHref.replace(/#.*$/, ""), effectiveOrigin);
        if (!u.pathname.includes("/track/")) return;
        absUrl = u.href;
      } catch {
        return;
      }
      const normKey = absUrl.toLowerCase();
      if (seenUrls.has(normKey)) return;
      seenUrls.add(normKey);
      candidates.push({
        trackNum,
        trackId,
        title: cleanHtmlText(title) || `Track ${trackNum}`,
        url: absUrl
      });
    };
    for (let idx = 0; idx < tracksArr.length; idx++) {
      const t = tracksArr[idx];
      if (t?.title_link) {
        addCandidate(
          Number(t.track_num || idx + 1),
          Number(t.track_id || t.id || 0),
          String(t.title || `Track ${idx + 1}`),
          String(t.title_link)
        );
      }
    }
    if (trackTableHtml) {
      const rowMatches = Array.from(trackTableHtml.matchAll(/<tr\b[^>]*class=["'][^"']*track_row_view[^"']*["'][^>]*>([\s\S]*?)<\/tr>/gi));
      for (let idx = 0; idx < rowMatches.length; idx++) {
        const rowHtml = rowMatches[idx][1] || "";
        const linkMatch = rowHtml.match(/<a[^>]*href=["']([^"']*\/track\/[^"'#?]+(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/i);
        if (!linkMatch) continue;
        const trackIdMatch = rowHtml.match(/rel=["']tracknum=(\d+)["']/i) || rowHtml.match(/data-track-id=["'](\d+)["']/i);
        const trackNum = trackIdMatch ? parseInt(trackIdMatch[1], 10) : idx + 1;
        const trackTitle = cleanHtmlText((linkMatch[2] || "").replace(/<[^>]+>/g, " "));
        addCandidate(trackNum, 0, trackTitle, linkMatch[1]);
      }
    }
    return candidates.sort((a, b) => a.trackNum - b.trackNum);
  }
  async function inspectAlbumTracksFallback(params) {
    const { subHtml, tralbum, origin, releaseUrl, artistName, globalBioUrl, fetchHtml, concurrency = 3 } = params;
    const effectiveOrigin = resolveReleaseOrigin(subHtml, tralbum, releaseUrl, origin);
    const candidates = extractTrackCandidatesForNoDigitalAlbum(subHtml, tralbum, effectiveOrigin, releaseUrl);
    if (candidates.length === 0) return null;
    const results = new Array(candidates.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < candidates.length) {
        const idx = cursor++;
        const cand = candidates[idx];
        try {
          const trackHtml = await fetchHtml(cand.url);
          if (!trackHtml) {
            results[idx] = {
              trackNum: cand.trackNum,
              trackId: cand.trackId,
              title: cand.title,
              url: cand.url,
              badgeType: "no_digital",
              isFree: false,
              isEmail: false,
              isPaid: false,
              isPurchased: false,
              minPrice: 0,
              priceFormatted: "No Digital"
            };
            continue;
          }
          const trackTralbum = extractBandcampTralbum(trackHtml);
          const parsed = parseReleasePageData(
            trackHtml,
            trackTralbum,
            {
              id: `track-${cand.trackId || idx + 1}`,
              itemId: Number(trackTralbum?.current?.id || cand.trackId || 0),
              url: cand.url,
              title: cand.title,
              artUrl: "",
              type: "track"
            },
            effectiveOrigin,
            artistName,
            globalBioUrl
          );
          results[idx] = {
            trackNum: cand.trackNum,
            trackId: Number(trackTralbum?.current?.id || cand.trackId || 0),
            title: parsed.releaseTitle || cand.title,
            url: cand.url,
            badgeType: parsed.badgeType,
            isFree: parsed.isFree,
            isEmail: parsed.badgeType === "email",
            isPaid: parsed.isPaid,
            isPurchased: parsed.isPurchased,
            minPrice: parsed.minPrice,
            currency: trackTralbum?.current?.currency || "EUR",
            priceFormatted: parsed.priceFormatted,
            freeDownloadPageUrl: parsed.freeDlPage || void 0,
            requiresEmail: parsed.requireEmail,
            audioQuality: parsed.audioQuality,
            isHiRes: parsed.isHiRes
          };
        } catch {
          results[idx] = {
            trackNum: cand.trackNum,
            trackId: cand.trackId,
            title: cand.title,
            url: cand.url,
            badgeType: "no_digital",
            isFree: false,
            isEmail: false,
            isPaid: false,
            isPurchased: false,
            minPrice: 0,
            priceFormatted: "No Digital"
          };
        }
      }
    };
    const workerCount = Math.min(Math.max(1, concurrency), candidates.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    const validTracks = results.filter(Boolean).sort((a, b) => a.trackNum - b.trackNum);
    const downloadable = validTracks.filter((t) => t.badgeType !== "no_digital" && t.badgeType !== "listen_only" && t.badgeType !== "preorder");
    if (downloadable.length === 0) return null;
    const ownTracks = downloadable.filter((t) => t.badgeType === "own");
    const freeTracks = downloadable.filter((t) => t.badgeType === "free");
    const emailTracks = downloadable.filter((t) => t.badgeType === "email");
    const paidTracks = downloadable.filter((t) => t.badgeType === "paid");
    const freeOrEmailOrOwn = [...ownTracks, ...freeTracks, ...emailTracks];
    const cur = tralbum?.current?.currency || downloadable[0]?.currency || "EUR";
    const curSymbol = cur === "EUR" ? "\u20AC" : cur === "USD" ? "$" : cur === "GBP" ? "\xA3" : cur;
    let badgeType = "paid";
    let isFree = false;
    let isNyp = false;
    let isPaid = false;
    let isPurchased = false;
    let requireEmail = false;
    let minPrice = 0;
    let priceFormatted = "Paid (Tracks)";
    if (ownTracks.length === validTracks.length) {
      badgeType = "own";
      isPurchased = true;
      isFree = true;
      priceFormatted = "Own (Tracks)";
    } else if (freeOrEmailOrOwn.length > 0 && emailTracks.length === 0 && freeTracks.length > 0) {
      badgeType = "free";
      isFree = true;
      priceFormatted = paidTracks.length === 0 && freeOrEmailOrOwn.length === validTracks.length ? "Free (Tracks)" : `Free (${freeOrEmailOrOwn.length}/${validTracks.length} trk)`;
    } else if (freeOrEmailOrOwn.length > 0) {
      badgeType = "email";
      isFree = true;
      isNyp = true;
      requireEmail = true;
      priceFormatted = paidTracks.length === 0 && freeOrEmailOrOwn.length === validTracks.length ? "Email (Tracks)" : `Email (${freeOrEmailOrOwn.length}/${validTracks.length} trk)`;
    } else {
      badgeType = "paid";
      isPaid = true;
      const positivePrices = paidTracks.map((t) => t.minPrice).filter((p) => p > 0);
      minPrice = positivePrices.length > 0 ? Math.min(...positivePrices) : 0;
      priceFormatted = minPrice > 0 ? `Paid (Tracks ${curSymbol}${minPrice}+)` : "Paid (Tracks)";
    }
    return {
      hasDownloadableTracks: true,
      tracks: validTracks,
      badgeType,
      isFree,
      isNyp,
      isPaid,
      isPurchased,
      isNoDigital: false,
      requireEmail,
      minPrice,
      currency: cur,
      priceFormatted
    };
  }
  async function resolveBandcampDownload(downloadPageUrl, requestedFormat = "flac", expectedItemId) {
    const expectedCleanId = expectedItemId !== void 0 && expectedItemId !== null ? String(expectedItemId).replace(/^(album|track)-/, "").replace(/\D/g, "") : "";
    try {
      if (!downloadPageUrl || typeof downloadPageUrl !== "string" || !downloadPageUrl.trim()) {
        return {
          success: false,
          error: "Valid download page URL is required"
        };
      }
      const cleanUrl = downloadPageUrl.replace(/&amp;/g, "&").trim();
      if (!cleanUrl.startsWith("http")) {
        return {
          success: false,
          error: "Invalid download page URL protocol"
        };
      }
      if (expectedCleanId) {
        try {
          const parsedCheck = new URL(cleanUrl);
          const urlItemId = (parsedCheck.searchParams.get("id") || "").replace(/\D/g, "");
          if (urlItemId && urlItemId !== expectedCleanId) {
            return {
              success: false,
              error: `Download page ID mismatch (expected ${expectedCleanId}, got ${urlItemId}). Aborting to prevent filename/archive mix-up.`
            };
          }
        } catch {
        }
      }
      if (cleanUrl.includes("bcbits.com/download/") || cleanUrl.includes("popplers")) {
        debugLog("resolver", "cleanUrl is already a direct bcbits download URL:", cleanUrl);
        return {
          success: true,
          downloadUrl: cleanUrl,
          format: requestedFormat,
          isArchive: cleanUrl.includes("/album/"),
          itemType: cleanUrl.includes("/album/") ? "album" : "track",
          itemId: expectedCleanId ? parseInt(expectedCleanId, 10) : void 0
        };
      }
      debugLog("resolver", "Fetching Bandcamp download page:", cleanUrl);
      const dlRes = await fetch(cleanUrl, {
        credentials: "include",
        headers: {
          ...BANDCAMP_FETCH_HEADERS
        }
      });
      if (!dlRes.ok) throw new Error(`Download page HTTP ${dlRes.status}`);
      let cookieHeader = "";
      if (typeof dlRes.headers.getSetCookie === "function") {
        const cookies = dlRes.headers.getSetCookie();
        if (Array.isArray(cookies) && cookies.length > 0) {
          cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
        }
      } else {
        const sc = dlRes.headers.get("set-cookie");
        if (sc) cookieHeader = sc.split(";")[0];
      }
      const dlHtml = await dlRes.text();
      if (dlHtml.includes("<title>Client Challenge</title>") || dlHtml.includes("_fs-ch-")) {
        debugLog("resolver", "Bandcamp Cloudflare Bot Challenge triggered on server IP.");
        return {
          success: false,
          error: "Bandcamp Cloudflare Bot Challenge active on datacenter IP. Please use the Chrome Extension to download this email-walled release directly via your local browser session."
        };
      }
      const bcbitsMatches = Array.from(
        dlHtml.matchAll(/https?:\/\/[a-z0-9.]*bcbits\.com\/download\/(?:album|track)\/[^\s"'<>]+/gi)
      ).map((m) => m[0].replace(/&amp;/g, "&"));
      let directFormatUrl = "";
      if (bcbitsMatches.length > 0) {
        debugLog("resolver", `Found ${bcbitsMatches.length} direct bcbits download link(s) in HTML:`, bcbitsMatches);
        const matchForFormat = bcbitsMatches.find((u) => u.toLowerCase().includes(`/${requestedFormat.toLowerCase()}/`)) || bcbitsMatches.find((u) => u.toLowerCase().includes(requestedFormat.toLowerCase())) || bcbitsMatches.find((u) => u.toLowerCase().includes("/flac/")) || bcbitsMatches.find((u) => u.toLowerCase().includes("/mp3-320/")) || bcbitsMatches[0];
        if (matchForFormat) {
          directFormatUrl = matchForFormat;
        }
      }
      let blob = null;
      const blobRegexes = [
        /data-blob=["']([\s\S]*?)["']\s*(?:>|class|id)/i,
        /id=["']pagedata["'][^>]*data-blob=["']([\s\S]*?)["']/i,
        /<div[^>]*data-blob=["']([\s\S]*?)["']/i,
        /data-blob="([^"]+)"/i,
        /data-blob='([^']+)'/i,
        /var\s+pagedata\s*=\s*(\{[\s\S]*?\})\s*;/i,
        /window\.pagedata\s*=\s*(\{[\s\S]*?\})\s*;/i
      ];
      for (const rx of blobRegexes) {
        const m = dlHtml.match(rx);
        if (m && m[1]) {
          try {
            const decoded = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
            blob = JSON.parse(decoded);
            if (blob && (blob.digital_items || blob.downloads)) break;
          } catch (e) {
          }
        }
      }
      if (!blob) {
        const diMatch = dlHtml.match(/\{[\s\S]*?"digital_items"\s*:\s*\[[\s\S]*?\}\s*;/);
        if (diMatch) {
          try {
            blob = JSON.parse(diMatch[0].replace(/;\s*$/, ""));
          } catch (e) {
          }
        }
      }
      const digitalItem = blob?.digital_items?.[0] || blob;
      const downloads = digitalItem?.downloads;
      const resolvedItemIdNum = Number(digitalItem?.item_id || digitalItem?.id || 0) || void 0;
      if (expectedCleanId && resolvedItemIdNum && String(resolvedItemIdNum) !== expectedCleanId) {
        throw new Error(`Resolved download page item_id (${resolvedItemIdNum}) does not match requested release ID (${expectedCleanId})`);
      }
      if (!downloads && directFormatUrl) {
        debugLog("resolver", "Resolved via direct HTML bcbits link:", directFormatUrl);
        const titleFromHtml = cleanHtmlText(dlHtml.match(/<title>([^<]+)<\/title>/i)?.[1]?.replace(/\|\s*Bandcamp/i, ""));
        return {
          success: true,
          downloadUrl: directFormatUrl,
          format: requestedFormat,
          description: requestedFormat.toUpperCase(),
          isArchive: directFormatUrl.includes("/album/"),
          itemType: directFormatUrl.includes("/album/") ? "album" : "track",
          itemId: resolvedItemIdNum || (expectedCleanId ? parseInt(expectedCleanId, 10) : void 0),
          title: titleFromHtml || "Album",
          artist: "Artist"
        };
      }
      if (!downloads) {
        throw new Error("No download links or data-blob found on download page. Please verify that the download link is active.");
      }
      const itemType = digitalItem.item_type || digitalItem.type || "album";
      const releaseTitle = cleanHtmlText(digitalItem.title);
      const releaseArtist = cleanHtmlText(digitalItem.artist);
      const target = downloads[requestedFormat] || downloads["flac"] || downloads["mp3-320"] || downloads["mp3-v0"] || downloads["wav"] || Object.values(downloads)[0];
      if (!target?.url) {
        if (directFormatUrl) {
          return {
            success: true,
            downloadUrl: directFormatUrl,
            format: requestedFormat,
            description: requestedFormat.toUpperCase(),
            isArchive: directFormatUrl.includes("/album/"),
            itemType,
            title: releaseTitle,
            artist: releaseArtist
          };
        }
        throw new Error("No target download URL available");
      }
      let finalUrl = "";
      let nextStatUrl = target.url;
      async function callStat(urlToStat) {
        try {
          if (!urlToStat) return null;
          const fullUrl = urlToStat.startsWith("//") ? `https:${urlToStat}` : urlToStat.startsWith("http") ? urlToStat : `https://${urlToStat}`;
          const parsed = new URL(fullUrl);
          parsed.pathname = parsed.pathname.replace("/download/", "/statdownload/");
          parsed.searchParams.set(".rand", String(Math.floor(Math.random() * 1e9)));
          parsed.searchParams.set(".vrs", "1");
          const statUrl = parsed.toString();
          const res = await fetch(statUrl, {
            method: "GET",
            credentials: "include",
            headers: {
              ...BANDCAMP_FETCH_HEADERS,
              Referer: cleanUrl,
              ...cookieHeader ? { Cookie: cookieHeader } : {}
            }
          });
          if (!res.ok) return null;
          const text = await res.text();
          const jsonMatch = text.match(/Downloads\.statResult\s*\(\s*(\{[\s\S]*?\})\s*\)/);
          if (jsonMatch) return JSON.parse(jsonMatch[1]);
          try {
            return JSON.parse(text);
          } catch (pe) {
          }
        } catch (e) {
          console.warn("callStat error:", e);
        }
        return null;
      }
      {
        let attempts = 0;
        const maxAttempts = 45;
        let lastStat = null;
        let errRetryCount = 0;
        while (attempts < maxAttempts) {
          attempts++;
          const stat = await callStat(nextStatUrl);
          if (stat) {
            lastStat = stat;
            if (stat.result === "ok" && stat.download_url) {
              debugLog("resolver", `Statdownload ready on attempt ${attempts}:`, stat.download_url);
              finalUrl = stat.download_url.startsWith("http") ? stat.download_url : stat.download_url.startsWith("//") ? `https:${stat.download_url}` : `https://${stat.download_url}`;
              break;
            }
            if (stat.retry_url) {
              nextStatUrl = stat.retry_url.startsWith("http") ? stat.retry_url : stat.retry_url.startsWith("//") ? `https:${stat.retry_url}` : `https://${stat.retry_url}`;
            }
            if (stat.result === "err") {
              debugLog("resolver", `Statdownload returned err (${stat.errortype || "unknown"}) on attempt ${attempts}:`, stat);
              if (stat.retry_url && errRetryCount < 6) {
                errRetryCount++;
                debugLog("resolver", `Following retry_url (${errRetryCount}/6):`, nextStatUrl);
                await new Promise((r) => setTimeout(r, 600));
                continue;
              }
              break;
            }
            if (stat.result === "busy") {
              debugLog("resolver", `Statdownload busy (attempt ${attempts}/${maxAttempts}), waiting 2s...`);
            }
          }
          await new Promise((r) => setTimeout(r, 2e3));
        }
        if (!finalUrl && lastStat?.download_url) {
          finalUrl = lastStat.download_url;
        }
      }
      if (!finalUrl && directFormatUrl) {
        finalUrl = directFormatUrl;
      }
      if (!finalUrl) {
        try {
          const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
          const retryCheck = await fetch(nextStatUrl || target.url, {
            method: "GET",
            credentials: "include",
            headers: {
              ...BANDCAMP_FETCH_HEADERS,
              Referer: cleanUrl,
              ...cookieHeader ? { Cookie: cookieHeader } : {}
            },
            redirect: "manual",
            signal: controller ? controller.signal : void 0
          });
          const contentType = (retryCheck.headers.get("content-type") || "").toLowerCase();
          if ([301, 302, 303, 307, 308].includes(retryCheck.status)) {
            const loc = retryCheck.headers.get("location");
            if (loc) {
              finalUrl = loc.startsWith("http") ? loc : loc.startsWith("//") ? `https:${loc}` : `https://${loc}`;
            }
          } else if (retryCheck.status === 200 && (contentType.includes("application/zip") || contentType.includes("application/octet-stream") || contentType.includes("audio/"))) {
            finalUrl = nextStatUrl || target.url;
          }
          if (controller) {
            controller.abort();
          }
        } catch (e) {
        }
      }
      if (!finalUrl) {
        throw new Error(
          "Archive preparation timed out on Bandcamp server. Please retry."
        );
      }
      const isArchive = itemType === "album" || target.url.includes("/album?") || target.url.includes("type=album") || target.encoding_name === "zip" || finalUrl.includes("/album?") || finalUrl.includes(".zip");
      return {
        success: true,
        downloadUrl: finalUrl,
        format: target.encoding_name || requestedFormat,
        description: target.description,
        sizeMb: target.size_mb,
        isArchive,
        itemType,
        itemId: resolvedItemIdNum || (expectedCleanId ? parseInt(expectedCleanId, 10) : void 0),
        title: releaseTitle,
        artist: releaseArtist
      };
    } catch (err) {
      return {
        success: false,
        error: err.message
      };
    }
  }
  function formatFilenameBySchema(schema, meta, options = { allowSubfolders: false }) {
    const template = schema || "%artist% - %date% - %album%[%title%.%format%]";
    const isArchive = meta.isArchive || meta.type === "album" && meta.format === "zip";
    const isSingleTrackRelease = meta.type === "track" && (meta.album === meta.title || !meta.album || (meta.totalTracks || 1) <= 1);
    const clean = (s) => {
      if (!s) return "";
      let res = s.replace(/[:*?"<>|\\/]/g, "_").trim();
      if (!options.allowSubfolders) {
        res = res.replace(/[\\/]/g, "_");
      }
      return res;
    };
    const total = meta.totalTracks || 1;
    const padLen = Math.max(2, String(total).length);
    const trackNumStr = !isArchive && total > 1 && meta.trackNum != null ? String(meta.trackNum).padStart(padLen, "0") : "";
    const rawDate = meta.date || meta.year || "2026.01.01";
    let dateStr = "2026.01.01";
    try {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) {
        dateStr = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
      }
    } catch (e) {
    }
    const yearStr = dateStr.slice(0, 4);
    const defaultExt = isArchive ? "zip" : (meta.format || "flac").replace(/[^a-zA-Z0-9]/g, "");
    const titleVal = isArchive || isSingleTrackRelease ? "" : clean(meta.title || "");
    const values = {
      "%artist%": clean(meta.artist || "Bandcamp"),
      "%album%": clean(meta.album || meta.title || "Album"),
      "%title%": titleVal,
      "%track_num%": trackNumStr,
      "%date%": dateStr,
      "%year%": yearStr,
      "%format%": defaultExt,
      "%type%": clean(meta.type || "album")
    };
    const ESC_OPEN = "\uE000";
    const ESC_CLOSE = "\uE001";
    let str = template.replace(/\\\[/g, ESC_OPEN).replace(/\\\]/g, ESC_CLOSE);
    const bracketRegex = /\[([^\[\]]*)\]/;
    while (bracketRegex.test(str)) {
      str = str.replace(bracketRegex, (_, inner) => {
        const tokens = inner.match(/%[a-zA-Z0-9_]+%/g);
        if (!tokens || tokens.length === 0) return inner;
        const allValid = tokens.every((token) => {
          const val = values[token.toLowerCase()];
          return val != null && String(val).trim() !== "";
        });
        return allValid ? inner : "";
      });
    }
    str = str.replace(new RegExp(ESC_OPEN, "g"), "[").replace(new RegExp(ESC_CLOSE, "g"), "]");
    for (const [token, val] of Object.entries(values)) {
      str = str.replace(new RegExp(token, "gi"), val);
    }
    let result = str.replace(/[\[\]]/g, "").replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g, " ").replace(/\s+/g, " ").replace(/\s*-\s*-\s*/g, " - ").replace(/\s*-\s*\./g, ".").replace(/\.{2,}/g, ".").trim();
    if (!options.allowSubfolders) {
      result = result.replace(/[\\/]/g, " - ").replace(/[<>:"|?*]/g, "_").replace(/\s+/g, " ").trim();
    }
    if (!result.toLowerCase().endsWith("." + defaultExt)) {
      result = `${result}.${defaultExt}`;
    }
    const dotIdx = result.lastIndexOf(".");
    if (dotIdx > 0) {
      let stem = result.slice(0, dotIdx).replace(/^[.\s]+|[.\s]+$/g, "").trim() || "download";
      if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(stem)) {
        stem = "_" + stem;
      }
      const extPart = "." + result.slice(dotIdx + 1).replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
      const maxStem = Math.max(24, 160 - extPart.length);
      if (stem.length > maxStem) {
        stem = stem.slice(0, maxStem).replace(/[.\s]+$/g, "").trim() || "download";
      }
      result = `${stem}${extPart}`;
    }
    return result;
  }
  function getCompanionInfoZipName(audioFilename) {
    const lastDot = audioFilename.lastIndexOf(".");
    if (lastDot > 0) {
      const base = audioFilename.slice(0, lastDot);
      return `${base} (info).zip`;
    }
    return `${audioFilename} (info).zip`;
  }
  function discoverCatalogItemsFromHtml(html, targetUrl) {
    const parsedUrl = new URL(targetUrl.startsWith("http") ? targetUrl : `https://${targetUrl}`);
    const origin = parsedUrl.origin;
    const artistName = cleanHtmlText(html.match(/#band-name-location[^>]*class="title"[^>]*>([^<]+)/i)?.[1]) || cleanHtmlText(html.match(/<span[^>]*class="title"[^>]*>([^<]+)<\/span>/i)?.[1]) || cleanHtmlText(html.match(/property="og:site_name"[^>]*content="([^"]+)"/i)?.[1]) || cleanHtmlText(html.match(/<title>([^|<]+)/i)?.[1]) || parsedUrl.hostname.split(".")[0];
    const artistBioPicUrl = extractArtistBioPicUrl(html);
    const itemsMap = /* @__PURE__ */ new Map();
    const addItem = (rawHref, rawId, rawTitle, rawArtUrl, itemArtist) => {
      if (!rawHref) return;
      let pathname = "";
      let hostname = "";
      let fullUrl = "";
      try {
        const u = new URL(rawHref, origin);
        pathname = u.pathname;
        hostname = u.hostname.toLowerCase();
        fullUrl = u.href;
      } catch {
        return;
      }
      const isAlbum = pathname.startsWith("/album/");
      const isTrack = pathname.startsWith("/track/");
      if (!isAlbum && !isTrack) return;
      const cleanPath = pathname.replace(/\/+$/, "").toLowerCase();
      const normKey = `${hostname}${cleanPath}`;
      if (itemsMap.has(normKey)) return;
      const id = rawId && rawId.trim() ? rawId.trim() : `${isAlbum ? "album" : "track"}-${cleanPath.replace(/^\/(?:album|track)\//, "").replace(/[^a-zA-Z0-9_-]/g, "_")}`;
      const numId = parseInt(id.replace(/\D/g, "") || "0", 10);
      const cleanTitle = cleanHtmlText(rawTitle) || "Release";
      const cleanArt = (rawArtUrl || "").replace(/_\d+\.jpg/, "_10.jpg");
      itemsMap.set(normKey, {
        id,
        itemId: numId,
        url: fullUrl,
        title: cleanTitle,
        artUrl: cleanArt,
        artist: cleanHtmlText(itemArtist || artistName),
        type: isAlbum ? "album" : "track"
      });
    };
    const isDirectReleasePage = parsedUrl.pathname.startsWith("/album/") || parsedUrl.pathname.startsWith("/track/");
    const tralbum = typeof extractBandcampTralbum === "function" ? extractBandcampTralbum(html) : null;
    if (tralbum && tralbum.current) {
      const isAlbum = tralbum.current.type === "album" || parsedUrl.pathname.startsWith("/album/");
      const releaseTitle = cleanHtmlText(tralbum.current.title) || "Release";
      const artUrl = tralbum.art_id ? `https://f4.bcbits.com/img/a${tralbum.art_id}_10.jpg` : "";
      const rawId = `${tralbum.current.type || (isAlbum ? "album" : "track")}-${tralbum.current.id}`;
      addItem(parsedUrl.pathname || "/", rawId, releaseTitle, artUrl, artistName);
    }
    if (isDirectReleasePage && itemsMap.size > 0) {
      return {
        artistName,
        origin,
        artistBioPicUrl,
        items: Array.from(itemsMap.values())
      };
    }
    const cleanScanHtml = html.replace(/<li[^>]*class="[^"]*buyFullDiscography[^"]*"[^>]*>(?:(?!<li\b)[\s\S])*?<\/li>/gi, "").replace(/<(?:li|div)[^>]*id="buyFullDiscography"[^>]*>(?:(?!<(?:li|div)\b)[\s\S])*?<\/(?:li|div)>/gi, "").replace(/<(?:div|section)[^>]*id="collectors-token"[^>]*>[\s\S]*?<\/(?:div|section)>/gi, "");
    const featuredMatch = cleanScanHtml.match(/<(?:div|li)[^>]*id=["']featured-item["'][^>]*>([\s\S]*?)<\/(?:div|li)>/i) || cleanScanHtml.match(/<(?:div|li)[^>]*class=["'][^"']*featured-item[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|li)>/i);
    if (featuredMatch) {
      const fContent = featuredMatch[1];
      const linkMatch = fContent.match(/href=["']([^"']*(?:\/album\/|\/track\/)[^"']*)["']/i);
      if (linkMatch) {
        const idMatch = featuredMatch[0].match(/data-item-id=["']([^"']+)["']/i) || fContent.match(/data-item-id=["']([^"']+)["']/i);
        const titleMatch = fContent.match(/<[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
        const imgMatch = fContent.match(/<img[^>]*>/i);
        const artMatch = imgMatch ? imgMatch[0].match(/data-original=["']([^"']+)["']/i) || imgMatch[0].match(/src=["']([^"']+)["']/i) : null;
        addItem(linkMatch[1], idMatch?.[1], titleMatch?.[1], artMatch?.[1], artistName);
      }
    }
    const gridMatches = Array.from(cleanScanHtml.matchAll(/<ol[^>]*id=["']music-grid["'][^>]*>([\s\S]*?)<\/ol>/gi));
    const liMatches = [];
    if (gridMatches.length > 0) {
      for (const gm of gridMatches) {
        liMatches.push(...Array.from(gm[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)));
      }
    } else {
      liMatches.push(...Array.from(cleanScanHtml.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)));
    }
    liMatches.push(...Array.from(cleanScanHtml.matchAll(/<li[^>]*class=["'][^"']*music-grid-item[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)));
    for (const m of liMatches) {
      const fullLiTag = m[0];
      const content = m[1];
      const linkMatch = content.match(/href=["']([^"']*(?:\/album\/|\/track\/)[^"']*)["']/i);
      if (!linkMatch) continue;
      const rawHref = linkMatch[1];
      const idMatch = fullLiTag.match(/data-item-id=["']([^"']+)["']/i) || content.match(/data-item-id=["']([^"']+)["']/i);
      const rawId = idMatch ? idMatch[1] : void 0;
      const titleElMatch = content.match(/<p[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) || content.match(/<[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
      let titleStr = "";
      let itemArtistStr = "";
      if (titleElMatch) {
        const fullTitleHtml = titleElMatch[1];
        const artistSubMatch = fullTitleHtml.match(/<span[^>]*class=["'](?:artist-override|artist)["'][^>]*>([^<]+)<\/span>/i) || content.match(/<span[^>]*class=["'](?:artist-override|artist)["'][^>]*>([^<]+)<\/span>/i);
        if (artistSubMatch) {
          itemArtistStr = artistSubMatch[1].trim();
        }
        titleStr = fullTitleHtml.replace(/<span[^>]*class=["'](?:artist-override|artist)["'][^>]*>[\s\S]*?<\/span>/gi, "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").trim();
      }
      if (!titleStr) {
        const imgAltMatch = content.match(/<img[^>]*alt=["']([^"']+)["']/i);
        if (imgAltMatch && imgAltMatch[1].trim()) {
          titleStr = imgAltMatch[1].trim();
        }
      }
      const imgMatch = content.match(/<img[^>]*>/i);
      let artUrlStr = "";
      if (imgMatch) {
        const tag = imgMatch[0];
        const origMatch = tag.match(/data-original=["']([^"']+)["']/i);
        const srcMatch = tag.match(/src=["']([^"']+)["']/i);
        const chosen = origMatch && origMatch[1] || srcMatch && !srcMatch[1].includes("blank.gif") && srcMatch[1] || "";
        artUrlStr = chosen.replace(/_\d+\.jpg/, "_10.jpg");
      }
      addItem(rawHref, rawId, titleStr, artUrlStr, itemArtistStr);
    }
    const clientMatches = Array.from(html.matchAll(/data-client-items=(["'])([\s\S]*?)\1(?=[\s>]|$)/gi));
    for (const clientMatch of clientMatches) {
      try {
        const raw = clientMatch[2].replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&#x27;/gi, "'").replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
        const clientItems = JSON.parse(raw);
        if (Array.isArray(clientItems)) {
          for (const item of clientItems) {
            const itemUrl = item.page_url || item.url || item.tralbum_url;
            if (!itemUrl) continue;
            const artUrl = item.art_id ? `https://f4.bcbits.com/img/a${item.art_id}_10.jpg` : "";
            const rawId = `${item.type || "album"}-${item.id}`;
            const itemArtist = item.band_name || item.artist_name || item.artist || artistName;
            addItem(itemUrl, rawId, item.title, artUrl, itemArtist);
          }
        }
      } catch (e) {
        debugLog("scanner", "Failed parsing data-client-items:", e);
      }
    }
    if (itemsMap.size === 0) {
      const allLinks = Array.from(cleanScanHtml.matchAll(/<a[^>]*href=["']([^"']*(?:\/album\/|\/track\/)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi));
      for (const lMatch of allLinks) {
        const rawHref = lMatch[1];
        const linkBody = lMatch[2];
        const textTitle = cleanHtmlText(linkBody.replace(/<[^>]+>/g, ""));
        addItem(rawHref, void 0, textTitle || "Release", void 0, artistName);
      }
    }
    return {
      artistName,
      origin,
      artistBioPicUrl,
      items: Array.from(itemsMap.values())
    };
  }
  return __toCommonJS(bandcampCore_exports);
})();

if (typeof self !== 'undefined') { Object.assign(self, BandcampCore); }
if (typeof window !== 'undefined') { Object.assign(window, BandcampCore); }
if (typeof globalThis !== 'undefined') { Object.assign(globalThis, BandcampCore); }
if (typeof module !== 'undefined' && module.exports) { Object.assign(module.exports, BandcampCore); }

