// Core Bandcamp Processing Engine (Unified Single Source of Truth for Server, Client, and Extension)
import { ExtraPhotoItem } from '../types/bandcamp';

export const BANDCAMP_FETCH_HEADERS: Record<string, string> = {
  'Accept':
    'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

let _debugLoggingEnabled = false;
export function setDebugLogging(enabled: boolean): void {
  _debugLoggingEnabled = enabled;
}

export function isDebugLogging(): boolean {
  return _debugLoggingEnabled;
}

export function debugLog(module: string, ...args: any[]): void {
  if (_debugLoggingEnabled) {
    console.log(`[BandcampDL:${module}]`, ...args);
  }
}

export interface ParsedReleaseDetails {
  releaseTitle: string;
  artist: string;
  artUrl: string;
  artistBioPicUrl?: string;
  extraImages: string[];
  extraPhotos?: ExtraPhotoItem[];
  allImages: string[];
  humanDate?: string;
  dotDate?: string;
  isFree: boolean;
  isNyp: boolean;
  isPurchased: boolean;
  isPaid: boolean;
  isPreorder?: boolean;
  isNoDigital: boolean;
  badgeType: 'own' | 'free' | 'email' | 'paid' | 'preorder' | 'no_digital' | 'listen_only';
  minPrice: number;
  priceFormatted: string;
  requireEmail: boolean;
  freeDlPage?: string | null;
  collectionUrl?: string;
  trackListFormatted: string[];
  audioStreams: {
    trackNum: number;
    title: string;
    streamUrl?: string;
    url?: string;
    duration?: number;
    lyrics?: string;
  }[];
  aboutText: string;
  creditsText: string;
  licenseText: string;
  tagsMatches: string[];
  infoText: string;
  artistBioText?: string;
  fromAlbumTitle?: string;
  audioQuality?: string;
  isHiRes?: boolean;
}

export interface ArtistBioDetails {
  artistName: string;
  location: string;
  bioText: string;
  links: string[];
  formattedBlock: string;
}

export function extractArtistBioDetails(html: string): ArtistBioDetails {
  if (!html) {
    return { artistName: '', location: '', bioText: '', links: [], formattedBlock: '' };
  }

  // 1. Artist name & location from <p id="band-name-location">
  let artistName = '';
  let location = '';
  const bnlMatch = html.match(/<p[^>]*id=["']band-name-location["'][^>]*>([\s\S]*?)<\/p>/i);
  if (bnlMatch?.[1]) {
    const bnlHtml = bnlMatch[1];
    const titleMatch = bnlHtml.match(/<span[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const locMatch = bnlHtml.match(/<span[^>]*class=["'][^"']*\blocation\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    artistName = cleanHtmlText(titleMatch?.[1]);
    location = cleanHtmlText(locMatch?.[1]);
  }

  // 2. Full bio description from <div class="signed-out-artists-bio-text"> / <p id="bio-text">
  //    Preserves full untruncated text inside peekaboo-text & bcTruncateMore while stripping ellipsis and "more"/"less" links
  let bioText = '';
  const bioContainerMatch =
    html.match(/<div[^>]*class=["'][^"']*(?:signed-out-artists-bio-text|artists-bio-text)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const bioSearchScope = bioContainerMatch?.[1] || html;
  const bioPMatch = bioSearchScope.match(/<p[^>]*id=["']bio-text["'][^>]*>([\s\S]*?)<\/p>/i);
  if (bioPMatch?.[1]) {
    let rawBio = bioPMatch[1];
    // Strip scripts/styles if any
    rawBio = rawBio
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
    // First strip inner ellipsis spans (no nested spans inside them) so peekaboo-link has no nested spans
    rawBio = rawBio.replace(
      /<span[^>]*class=["'][^"']*\b(?:peekaboo-ellipsis|bcTruncateEllipsis)\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi,
      ''
    );
    // Strip peekaboo-link wrapper containing "... more"
    rawBio = rawBio.replace(
      /<span[^>]*class=["'][^"']*\bpeekaboo-link\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi,
      ''
    );
    // Strip trailing bcTruncate "more" / "less" link spans and bare "more"/"less" anchor links
    rawBio = rawBio
      .replace(/<span[^>]*>(?:\s|&nbsp;|&#160;)*<a\b[^>]*>\s*(?:more|less)\s*<\/a>(?:\s|&nbsp;|&#160;)*<\/span>/gi, '')
      .replace(/<a\b[^>]*>\s*(?:more|less)\s*<\/a>/gi, '');
    // Collapse raw HTML source newlines/tabs (not explicit <br>) into spaces, then turn <br> into newlines
    rawBio = rawBio
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/div>/gi, '\n');

    const decoded = cleanHtmlText(rawBio);
    bioText = decoded
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // 3. Links from <ol id="band-links">
  const links: string[] = [];
  const seenLinks = new Set<string>();
  const linksMatch = html.match(/<ol[^>]*id=["']band-links["'][^>]*>([\s\S]*?)<\/ol>/i);
  if (linksMatch?.[1]) {
    const normalizeUrlForCompare = (val: string) =>
      val
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .replace(/\/+$/, '');

    const anchorMatches = Array.from(linksMatch[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi));
    for (const am of anchorMatches) {
      const attrs = am[1] || '';
      const hrefMatch = attrs.match(/href=["']([^"']+)["']/i);
      if (!hrefMatch?.[1]) continue;
      const href = cleanHtmlText(hrefMatch[1]).trim();
      if (!href || href === '#' || /^javascript:/i.test(href)) continue;

      const label = cleanHtmlText(am[2] || '').replace(/\s+/g, ' ').trim();
      const normHref = normalizeUrlForCompare(href);
      const normLabel = normalizeUrlForCompare(label);
      let normHost = '';
      try {
        normHost = new URL(href).hostname.toLowerCase().replace(/^www\./i, '');
      } catch {}

      const isSameAsUrl =
        !label ||
        normLabel === normHref ||
        (normHost !== '' && normLabel === normHost);

      const formatted = isSameAsUrl ? href : `${label}: ${href}`;
      const dedupeKey = formatted.toLowerCase();
      if (!seenLinks.has(dedupeKey)) {
        seenLinks.add(dedupeKey);
        links.push(formatted);
      }
    }
  }

  const parts: string[] = [];
  const headerLines: string[] = [];
  if (artistName) headerLines.push(artistName);
  if (location) headerLines.push(`Location: ${location}`);
  if (headerLines.length > 0) parts.push(headerLines.join('\n'));
  if (bioText) parts.push(bioText);
  if (links.length > 0) parts.push(`Links:\n${links.join('\n')}`);

  return {
    artistName,
    location,
    bioText,
    links,
    formattedBlock: parts.join('\n\n').trim(),
  };
}

export function cleanHtmlText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&euml;/g, 'ë')
    .replace(/&Euml;/g, 'Ë')
    .replace(/&auml;/g, 'ä')
    .replace(/&Auml;/g, 'Ä')
    .replace(/&ouml;/g, 'ö')
    .replace(/&Ouml;/g, 'Ö')
    .replace(/&uuml;/g, 'ü')
    .replace(/&Uuml;/g, 'Ü')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatDateToDotString(raw?: string): string {
  if (!raw) return '';
  try {
    const clean = String(raw).replace(/released\s+/i, '').trim();
    const d = new Date(clean);
    if (!isNaN(d.getTime())) {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${yyyy}.${mm}.${dd}`;
    }
  } catch (e) {}

  const match = String(raw).match(/(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  if (match) {
    return `${match[1]}.${match[2].padStart(2, '0')}.${match[3].padStart(2, '0')}`;
  }
  return '';
}

export function extractBandcampTralbum(html: string): any {
  if (!html) return null;
  try {
    const tralbumDataMatch = html.match(/data-tralbum="([^"]+)"/);
    if (tralbumDataMatch) {
      const decoded = tralbumDataMatch[1]
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      return JSON.parse(decoded);
    }

    const tralbumVarMatch = html.match(/var\s+TralbumData\s*=\s*(\{[\s\S]*?\})\s*;/);
    if (tralbumVarMatch) {
      try {
        return JSON.parse(tralbumVarMatch[1]);
      } catch (e) {
        // Evaluate loosely if unquoted keys are present
        const fn = new Function(`return (${tralbumVarMatch[1]});`);
        return fn();
      }
    }

    // Try JSON-LD as fallback
    const ldJsonMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
    if (ldJsonMatch) {
      const parsedLd = JSON.parse(ldJsonMatch[1]);
      if (parsedLd) {
        return {
          current: {
            title: parsedLd.name,
            release_date: parsedLd.datePublished || parsedLd.dateModified,
            about: parsedLd.description,
          },
          artist: parsedLd.byArtist?.name,
        };
      }
    }
  } catch (err) {
    console.warn('Error extracting TralbumData:', err);
  }
  return null;
}

export function extractPagedataBlob(html: string): any {
  if (!html) return null;
  const patterns = [
    /id=["']pagedata["'][^>]*data-blob=["']([^"']+)["']/i,
    /data-blob=["']([^"']+)["'][^>]*id=["']pagedata["']/i,
    /id=["']pagedata["'][^>]*data-blob="([\s\S]*?)"\s*(?:>|class|data-)/i,
  ];
  for (const rx of patterns) {
    const m = html.match(rx);
    if (m && m[1]) {
      try {
        const decoded = m[1]
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>');
        return JSON.parse(decoded);
      } catch (e) {}
    }
  }
  return null;
}

export function extractCollectionUrlFromHtml(html: string): string | undefined {
  if (!html) return undefined;

  const normalizeCollectionHref = (rawHref?: string): string | undefined => {
    if (!rawHref) return undefined;
    const cleaned = cleanHtmlText(rawHref).trim();
    if (!cleaned || cleaned === '#' || cleaned.startsWith('javascript:')) return undefined;
    try {
      const u = cleaned.startsWith('http')
        ? new URL(cleaned)
        : new URL(cleaned.startsWith('/') ? cleaned : `/${cleaned}`, 'https://bandcamp.com');
      if (!u.hostname.endsWith('bandcamp.com')) return undefined;
      const path = u.pathname.replace(/\/+$/, '');
      if (!path || path === '/') return undefined;
      return `https://bandcamp.com${path}`;
    } catch (e) {
      return undefined;
    }
  };

  // 1. Direct "You own this" link: <a class="you-own-this-link" href="https://bandcamp.com/<user_id>">
  const linkMatch =
    html.match(/<a[^>]*class=["'][^"']*you-own-this-link[^"']*["'][^>]*href=["']([^"']+)["']/i) ||
    html.match(/<a[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*you-own-this-link[^"']*["']/i) ||
    html.match(/class=["'][^"']*you-own-this[^"']*["'][^>]*>[\s\S]{0,400}?<a[^>]*href=["']([^"']+)["']/i);
  if (linkMatch?.[1]) {
    const norm = normalizeCollectionHref(linkMatch[1]);
    if (norm) return norm;
  }

  // 2. Fallback from #pagedata identities.fan
  const pagedata = extractPagedataBlob(html);
  const fan = pagedata?.identities?.fan || pagedata?.current_fan || pagedata?.fan_data;
  if (fan?.url) {
    const norm = normalizeCollectionHref(fan.url);
    if (norm) return norm;
  }
  if (fan?.username) {
    return `https://bandcamp.com/${encodeURIComponent(String(fan.username).trim())}`;
  }

  return undefined;
}

export function matchCollectionDownloadUrl(
  items: any[],
  redownloadUrls: Record<string, string> | undefined,
  target: { itemId?: number; title?: string; url?: string; artist?: string }
): string | null {
  if (!redownloadUrls || typeof redownloadUrls !== 'object') return null;

  const normUrl = (raw?: string): string => {
    if (!raw) return '';
    try {
      const u = new URL(raw, 'https://bandcamp.com');
      return `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
    } catch (e) {
      return String(raw).split('?')[0].replace(/\/+$/, '').toLowerCase();
    }
  };

  const normText = (raw?: string): string =>
    cleanHtmlText(raw || '')
      .toLowerCase()
      .replace(/['"`’“”]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const stripParens = (raw: string): string =>
    raw.replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();

  const targetUrlNorm = normUrl(target.url);
  const targetTitleNorm = normText(target.title);
  const targetTitleBase = stripParens(targetTitleNorm);
  const targetArtistNorm = normText(target.artist);
  const targetIdNum = target.itemId ? Number(target.itemId) : 0;

  const findRedownloadForItem = (it: any): string | null => {
    if (!it) return null;
    const typeChar = it.item_type === 'package' ? 'p' : (it.item_type === 'track' ? 't' : (it.item_type === 'album' ? 'a' : ''));
    const candidateKeys: string[] = [];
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
        return String(redownloadUrls[k]).replace(/&amp;/g, '&').trim();
      }
    }

    if (it.sale_item_id) {
      const sIdStr = String(it.sale_item_id);
      for (const val of Object.values(redownloadUrls)) {
        if (typeof val === 'string' && val.includes(`sitem_id=${sIdStr}`)) {
          return val.replace(/&amp;/g, '&').trim();
        }
      }
    }
    return null;
  };

  const scored: { score: number; dlUrl: string }[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it !== 'object') continue;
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

  // Fallback direct lookup by target.itemId
  if (targetIdNum) {
    for (const k of [`a${targetIdNum}`, `t${targetIdNum}`, `p${targetIdNum}`]) {
      if (redownloadUrls[k]) {
        return String(redownloadUrls[k]).replace(/&amp;/g, '&').trim();
      }
    }
  }

  return null;
}

export function matchCollectionDownloadUrlFromHtml(
  html: string,
  target: { itemId?: number; title?: string; url?: string; artist?: string }
): string | null {
  if (!html) return null;
  const targetTitle = cleanHtmlText(target.title || '').toLowerCase().trim();
  const targetIdStr = target.itemId ? String(target.itemId) : '';
  const liBlocks = Array.from(
    html.matchAll(/<li[^>]*class=["'][^"']*collection-item-container[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)
  );

  for (const m of liBlocks) {
    const fullLi = m[0];
    const dlMatch = fullLi.match(/class=["'][^"']*redownload-item[^"']*["'][^>]*>[\s\S]*?<a[^>]*href=["']([^"']+)["']/i);
    if (!dlMatch?.[1]) continue;

    const dlUrl = dlMatch[1].replace(/&amp;/g, '&').trim();
    if (targetIdStr && (fullLi.includes(`data-tralbumid="${targetIdStr}"`) || fullLi.includes(`data-itemid="${targetIdStr}"`))) {
      return dlUrl;
    }
    if (target.url && fullLi.toLowerCase().includes(target.url.replace(/\/+$/, '').toLowerCase())) {
      return dlUrl;
    }
    if (targetTitle) {
      const liTitleMatch = fullLi.match(/data-title=["']([^"']+)["']/i) || fullLi.match(/class=["'][^"']*collection-item-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      const liTitle = cleanHtmlText(liTitleMatch?.[1] || '').toLowerCase().trim();
      if (liTitle && (liTitle === targetTitle || liTitle.includes(targetTitle))) {
        return dlUrl;
      }
    }
  }
  return null;
}

// Extract max-resolution artist bio picture (Bandcamp CDN 00..._10.jpg or bio-pic container)
export function extractArtistBioPicUrl(html: string, tralbum?: any, globalBioUrl?: string): string | undefined {
  if (!html && !tralbum) return globalBioUrl;

  // 1. Direct tralbum bio_pic_id (Bandcamp CDN standard prefix: 00)
  const bioPicId = tralbum?.band?.bio_pic_id || tralbum?.bio_pic_id || tralbum?.band_photo_id;
  if (bioPicId) {
    return `https://f4.bcbits.com/img/00${bioPicId}_10.jpg`;
  }

  // 2. HTML dedicated bio containers (#bio-container, .bio-pic, .band-photo)
  if (html) {
    const bioContainerMatch = html.match(/id="bio-container"[^>]*>([\s\S]*?)<\/div>/i);
    if (bioContainerMatch) {
      const imgInBio =
        bioContainerMatch[1].match(/(?:src|data-original)="([^"]+)"/i) ||
        bioContainerMatch[1].match(/https?:\/\/f4\.bcbits\.com\/img\/(?:00\d+|a\d+)_\d+\.jpg/i);
      if (imgInBio) {
        const raw = imgInBio[1] || imgInBio[0];
        return raw.replace(/_\d+\.jpg/, '_10.jpg');
      }
    }

    const bioPicMatch =
      html.match(/class="[^"]*bio-pic[^"]*"[^>]*src="([^"]+)"/i) ||
      html.match(/class="[^"]*band-photo[^"]*"[^>]*src="([^"]+)"/i) ||
      html.match(/<img[^>]*class="[^"]*(?:bio-pic|band-photo)[^"]*"[^>]*src="([^"]+)"/i);

    if (bioPicMatch?.[1]) {
      return bioPicMatch[1].replace(/_\d+\.jpg/, '_10.jpg');
    }
  }

  return globalBioUrl || undefined;
}

export function cleanBandcampUrl(input: string): string {
  if (!input) return '';
  let cleaned = input.trim();

  // If input contains a dashboard parameter like dashboard.html?url=...
  if (cleaned.includes('url=')) {
    const match = cleaned.match(/url=([^&]+)/);
    if (match) {
      try {
        cleaned = decodeURIComponent(match[1]);
      } catch (e) {
        cleaned = match[1];
      }
    }
  }

  // Attempt decode in case %3A%2F%2F is present
  try {
    if (cleaned.includes('%3A') || cleaned.includes('%2F') || cleaned.includes('%3a') || cleaned.includes('%2f')) {
      cleaned = decodeURIComponent(cleaned);
    }
  } catch (e) {}

  // Strip duplicate trailing /music repeats (e.g. /music/music -> /music)
  cleaned = cleaned.replace(/(\/music)+$/i, '/music');

  // Strip trailing slashes
  cleaned = cleaned.replace(/\/+$/, '');

  // If bare domain e.g. esoctrilihum.bandcamp.com
  if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
    cleaned = 'https://' + cleaned;
  }

  // If artist subdomain root (e.g. https://esoctrilihum.bandcamp.com), append /music
  try {
    const parsed = new URL(cleaned);
    if (parsed.hostname.endsWith('.bandcamp.com') && (parsed.pathname === '' || parsed.pathname === '/')) {
      cleaned = `${parsed.origin}/music`;
    }
  } catch (e) {}

  return cleaned;
}

export function extractImageNumericId(url?: string): string {
  if (!url) return '';
  const m = url.match(/[a0-9]*?(\d{6,})_/);
  return m ? m[1].replace(/^0+/, '') : '';
}

export function cleanPhotoSectionTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  let clean = cleanHtmlText(rawTitle);
  // Clear quotes and illegal filesystem characters: '"Arise" - Picture Vinyl' -> 'Arise - Picture Vinyl'
  clean = clean.replace(/["'“”‘’]/g, '');
  clean = clean.replace(/[:*?"<>|\\\/]/g, ' - ');
  // Remove generic trailing packaging phrases like 'package image'
  clean = clean.replace(/\s+package\s+image$/i, '');
  clean = clean.replace(/\s+image$/i, '');
  clean = clean.replace(/\s*-\s*-\s*/g, ' - ');
  clean = clean.replace(/\s{2,}/g, ' ');
  clean = clean.replace(/^[\s\-_.]+/, '').replace(/[\s\-_.]+$/, '');
  if (/^package(\s+image)?$/i.test(clean) || /^photo(\s+\d+)?$/i.test(clean)) {
    return '';
  }
  return clean;
}

export function extractExtraPhotosWithTitles(
  html: string,
  artUrl?: string,
  artistBioPicUrl?: string
): { extraImages: string[]; extraPhotos: ExtraPhotoItem[] } {
  if (!html) return { extraImages: [], extraPhotos: [] };

  const coverId = extractImageNumericId(artUrl);
  const bioId = extractImageNumericId(artistBioPicUrl);

  const seenIds = new Set<string>();
  if (coverId) seenIds.add(coverId);
  if (bioId) seenIds.add(bioId);

  const excludedImageIds = new Set<string>();

  // 1. Exclude collectors / fans / "Supported by" section completely (targeted container matching only)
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

  // 2. Exclude Full Discography section images completely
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

  const extraPhotos: ExtraPhotoItem[] = [];

  const addPhoto = (rawUrl: string, sectionTitle?: string) => {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const cleanUrl = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    const highResUrl = cleanUrl.replace(/_\d+\.jpg/, '_10.jpg');
    const id = extractImageNumericId(highResUrl);
    if (!id || excludedImageIds.has(id)) return;

    let title = cleanPhotoSectionTitle(sectionTitle || '');
    if (/^package(\s+image)?$/i.test(title) || /^photo(\s+\d+)?$/i.test(title)) {
      title = '';
    }

    // If already added, upgrade title if previously missing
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
      title: title || undefined,
    });
  };

  // Helper to accurately extract package title from buyItemPackageTitle primaryText or span[id^="package-title"]
  const extractPackageTitle = (block: string): string => {
    // 0. Look under span id="package-title-X" either for sub-span having class "buyItemPackageTitle primaryText" or take root span text otherwise
    const mSpan = block.match(/<span[^>]*id=["']package[-_]title(?:[-_][^"']*)?["'][^>]*>([\s\S]*?)<\/span>/i);
    if (mSpan) {
      const innerHtml = mSpan[1];
      const subSpanMatch =
        innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
        innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
        innerHtml.match(/<span[^>]*class=["'][^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);

      let rawText = '';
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
      const t = cleanPhotoSectionTitle(mId[2].split('<')[0].trim() || mId[2]);
      if (t && !/discography/i.test(t)) return t;
    }

    // 1. Direct match on buyItemPackageTitle element with matching closing tag
    const m1 = block.match(/<([a-z0-9]+)[^>]*class=["'][^"']*buyItemPackageTitle[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
    if (m1) {
      const t = cleanPhotoSectionTitle(m1[2]);
      if (t) return t;
    }
    // 2. primaryText inside package
    const m2 = block.match(/<([a-z0-9]+)[^>]*class=["'][^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
    if (m2) {
      const t = cleanPhotoSectionTitle(m2[2]);
      if (t && !/discography/i.test(t)) return t;
    }
    // 3. package-title or merch-item-title
    const m3 = block.match(/<([a-z0-9]+)[^>]*class=["'][^"']*(?:package-title|merch-item-title)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
    if (m3) {
      const t = cleanPhotoSectionTitle(m3[2]);
      if (t) return t;
    }
    // 4. h3 or h4 heading in package block
    const m4 = block.match(/<(h[34])[^>]*>([\s\S]*?)<\/\1>/i);
    if (m4) {
      const t = cleanPhotoSectionTitle(m4[2]);
      if (t && !/discography/i.test(t)) return t;
    }
    return '';
  };

  // 1. Scan merch & physical packages by top-level item starts (handles nested thumb <li>s and sub-divs without truncating)
  const startRegex = /<(?:li|div)[^>]*class=["'][^"']*(?:buyItem|merch-item|package)[^"']*["'][^>]*>/gi;
  const allMatches = Array.from(html.matchAll(startRegex));
  const topLevelStarts = allMatches.filter((m) => !/more-thumbs|thumb/i.test(m[0]));

  for (let i = 0; i < topLevelStarts.length; i++) {
    const startIndex = topLevelStarts[i].index;
    const nextIndex = i + 1 < topLevelStarts.length ? topLevelStarts[i + 1].index : html.length;
    let block = html.substring(startIndex, nextIndex);

    // If block runs past the closing of the buyItem or into track table / share links / collectors, truncate
    const boundaryMatch = block.match(/<\/li>\s*(?=<li\s+id=|<li\s+class=|<table\s+class=|<div\s+class=["'](?:collected-by|collectors|fans)["']|<section|<footer)/i);
    if (boundaryMatch && boundaryMatch.index !== undefined) {
      block = block.substring(0, boundaryMatch.index + boundaryMatch[0].length);
    } else {
      const endBoundary = block.search(
        /<(?:div|section|table|ul|ol)[^>]*(?:id=["']collectors-token["']|class=["'][^"']*(?:collected-by|collectors|fans)[^"']*|id=["']track_table["']|<footer)/i
      );
      if (endBoundary !== -1) {
        block = block.substring(0, endBoundary);
      }
    }

    // Exclude full discography completely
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

    // Exclude digital-only item with no physical package
    if (/buyItemDigital|buyItem\s+digital|\bdigital\b/i.test(block) && !/package/i.test(block)) {
      continue;
    }

    const packageTitle = extractPackageTitle(block);

    // Extract all image URLs in this package block
    const imgUrls = Array.from(
      block.matchAll(/(?:href|src|data-original|data-lazy-src)=["']([^"']*bcbits\.com\/img\/[^"']+_\d+\.jpg)["']/gi)
    ).map((m) => m[1]);

    for (const u of imgUrls) {
      addPhoto(u, packageTitle);
    }
  }

  // 2. popupImage anchors that may be in carousel wrappers or standalone layout
  const popupAnchors = Array.from(
    html.matchAll(/<a[^>]*class=["'][^"']*popupImage[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)
  );
  for (const pa of popupAnchors) {
    const fullAnchor = pa[0];
    if (/discography/i.test(fullAnchor)) continue;
    const href = pa[1];
    const inner = pa[2];
    const rawTitle = fullAnchor.match(/title=["']([^"']+)["']/i)?.[1] || inner.match(/alt=["']([^"']+)["']/i)?.[1] || '';
    const cleanTitle = cleanPhotoSectionTitle(rawTitle);
    addPhoto(href, cleanTitle || undefined);
  }

  // 3. More thumbs list (alternate packaging artwork)
  const moreThumbsMatch = Array.from(html.matchAll(/<ul[^>]*class=["'][^"']*more-thumbs[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi));
  for (const mtm of moreThumbsMatch) {
    const thumbBlocks = Array.from(mtm[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi));
    for (const tb of thumbBlocks) {
      const uMatch = tb[1].match(/(?:href|src|data-original|data-lazy-src)=["']([^"']*bcbits\.com\/img\/[^"']+_\d+\.jpg)["']/i);
      const rawTitle = tb[1].match(/(?:title|alt)=["']([^"']+)["']/i)?.[1] || '';
      const cleanTitle = cleanPhotoSectionTitle(rawTitle);
      if (uMatch) {
        addPhoto(uMatch[1], cleanTitle || undefined);
      }
    }
  }

  // 4. Fallback contextual scan: for any photo still without a title, search HTML near the image ID for span[id^="package-title"]
  for (const photo of extraPhotos) {
    if (!photo.title || /^photo/i.test(photo.title)) {
      const imgId = extractImageNumericId(photo.url);
      if (imgId) {
        let idx = -1;
        let searchFrom = 0;
        while ((idx = html.indexOf(imgId, searchFrom)) !== -1) {
          searchFrom = idx + imgId.length;
          // Skip if this occurrence is inside <script type="application/ld+json">
          const scriptStart = html.lastIndexOf('<script', idx);
          const scriptEnd = html.indexOf('</script>', idx);
          if (scriptStart !== -1 && scriptEnd !== -1 && scriptEnd > idx) {
            const tag = html.substring(scriptStart, idx);
            if (/application\/ld\+json/i.test(tag)) {
              continue;
            }
          }

          const start = Math.max(0, idx - 3000);
          const end = Math.min(html.length, idx + 3000);
          const snippet = html.substring(start, end);
          const nearbySpan = snippet.match(/<span[^>]*id=["']package[-_]title(?:[-_][^"']*)?["'][^>]*>([\s\S]*?)<\/span>/i);
          if (nearbySpan) {
            const innerHtml = nearbySpan[1];
            const sub =
              innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
              innerHtml.match(/<span[^>]*class=["'][^"']*buyItemPackageTitle[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
              innerHtml.match(/<span[^>]*class=["'][^"']*primaryText[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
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
    extraPhotos,
  };
}

// Complete release parser generating exhaustive info.txt and rich metadata
export function parseReleasePageData(
  subHtml: string,
  tralbum: any,
  item: {
    id: string;
    itemId: number;
    url: string;
    title: string;
    artUrl: string;
    type: 'album' | 'track';
  },
  origin: string,
  fallbackArtist: string,
  globalArtistBioPicUrl?: string
): ParsedReleaseDetails {
  const current = tralbum?.current;
  const isPurchased = Boolean(
    tralbum?.is_purchased ||
    tralbum?.has_purchased ||
    tralbum?.you_own_it ||
    /you\s+own\s+this|you\s+own\s+it|class="[^"]*you-own-this/i.test(subHtml)
  );
  const collectionUrl = extractCollectionUrlFromHtml(subHtml);

  const minPrice = current?.minimum_price != null ? current.minimum_price : 0;
  const isSetPrice = Boolean(current?.is_set_price);
  const rawFreeDlPage = tralbum?.freeDownloadPage || null;

  const isFullPageHtml =
    /class=["'][^"']*tralbumCommands[^"']*["']|<li[^>]*class=["'][^"']*buyItem[^"']*["']|band-name-location|name-section|trackView/i.test(subHtml);

  // Exclude "Full Digital Discography" block so its digital links never bleed into single-release detection
  const cmdScanHtml = subHtml
    .replace(/<li[^>]*class=["'][^"']*buyFullDiscography[^"']*["'][^>]*>(?:(?!<li\b)[\s\S])*?<\/li>/gi, '')
    .replace(/<(?:li|div)[^>]*id=["']buyFullDiscography["'][^>]*>(?:(?!<(?:li|div)\b)[\s\S])*?<\/(?:li|div)>/gi, '');

  const tralbumCmdsMatch = cmdScanHtml.match(
    /<ul[^>]*class=["'][^"']*tralbumCommands[^"']*["'][^>]*>([\s\S]*?)(?=<div\b[^>]*(?:id=["']trackInfo|class=["'][^"']*tralbum-(?:about|credits))|<table\b|$)/i
  );
  // On full HTML pages where tralbumCommands is completely absent, do NOT fall back to scanning the whole page
  // (which would inspect #track_table track rows or footer/sidebar links instead of release-level purchase options).
  const cmdsScopeHtml = tralbumCmdsMatch ? tralbumCmdsMatch[1] : (isFullPageHtml ? '' : cmdScanHtml);

  const digitalBuyMatch = cmdsScopeHtml.match(
    /<li\b([^>]*class=["'][^"']*(?:\bbuyItem\b[^"']*\bdigital\b|\bdigital\b[^"']*\bbuyItem\b|buyItemDigital)[^"']*["'][^>]*)>([\s\S]*?)<\/li>/i
  );
  const isDigitalBuyHidden = Boolean(
    digitalBuyMatch && /style=["'][^"']*display\s*:\s*none/i.test(digitalBuyMatch[1] || '')
  );
  const digitalBuyBlock = digitalBuyMatch && !isDigitalBuyHidden ? digitalBuyMatch[2] : '';

  // Strictly inspect individual <button> / <a> elements without crossing closing tags
  const extractActionLinks = (htmlFragment: string): Array<{ classes: string; text: string }> => {
    const links: Array<{ classes: string; text: string }> = [];
    const rx = /<(button|a)\b([^>]*)>([\s\S]{0,450}?)<\/\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(htmlFragment)) !== null) {
      const attrs = m[2] || '';
      const classMatch = attrs.match(/class=["']([^"']*)["']/i);
      const classes = classMatch ? classMatch[1] : '';
      if (!/(?:buy-link|download-link)/i.test(classes)) continue;
      const text = cleanHtmlText((m[3] || '').replace(/<[^>]+>/g, ' '));
      if (text) links.push({ classes, text });
    }
    return links;
  };

  const digitalBlockLinks = digitalBuyBlock ? extractActionLinks(digitalBuyBlock) : [];
  const scopedCmdLinks = extractActionLinks(cmdsScopeHtml);

  const isFreeButtonLabel = (text: string) => /^free\s+download$/i.test(text.trim());
  const isDigitalActionLabel = (text: string) =>
    /^(?:buy\s+digital(?:\s+(?:album|track))?|pre-?order\s+digital(?:\s+(?:album|track))?|free\s+download|download\s+(?:album|track))$/i.test(
      text.trim()
    );

  const hasFreeDownloadButton = Boolean(
    digitalBlockLinks.some((l) => isFreeButtonLabel(l.text)) ||
    (digitalBuyBlock && /<(?:button|a)\b[^>]*>[\s\S]{0,200}?\bfree\s+download\b[\s\S]{0,200}?<\/(?:button|a)>/i.test(digitalBuyBlock)) ||
    scopedCmdLinks.some((l) => isFreeButtonLabel(l.text))
  );

  // IMPORTANT: Check Name Your Price / buyItemNyp ONLY inside digitalBuyBlock (physical merch also uses class="buyItemNyp")
  const hasNypText = Boolean(
    digitalBuyBlock && (
      /name\s+your\s+price/i.test(digitalBuyBlock) ||
      /buyItemNyp/i.test(digitalBuyBlock)
    )
  );

  const digitalBlockHasAction = Boolean(
    digitalBlockLinks.some((l) => isDigitalActionLabel(l.text) || /buy\s+digital|pre-?order\s+digital|free\s+download|download/i.test(l.text)) ||
    hasNypText ||
    (digitalBuyBlock && /<(?:button|a)\b[^>]*>[\s\S]{0,200}?\b(?:free\s+download|buy\s+digital|pre-?order\s+digital)\b[\s\S]{0,200}?<\/(?:button|a)>/i.test(digitalBuyBlock))
  );

  const hasExplicitUnavailableDigitalBlock = Boolean(
    digitalBuyBlock &&
    !digitalBlockHasAction &&
    /\b(?:not\s+available|unavailable|streaming\s+only|no\s+digital|physical\s+only)\b/i.test(
      cleanHtmlText(digitalBuyBlock.replace(/<[^>]+>/g, ' '))
    )
  );

  const isSubscriberOnlyDigitalBlock = Boolean(
    digitalBuyBlock &&
    /\bsubscrib/i.test(digitalBuyBlock) &&
    !digitalBlockLinks.some((l) => isDigitalActionLabel(l.text)) &&
    !hasNypText
  );

  const hasExplicitNoDigitalFlag =
    tralbum?.has_digital_download === false ||
    current?.has_digital_download === false;

  const tracksArrForAudioCheck = Array.isArray(tralbum?.trackinfo) ? tralbum.trackinfo : [];
  const hasAnyAudioOrDownloadableTrack = tracksArrForAudioCheck.some(
    (t: any) => Boolean(t?.file) || Boolean(t?.is_downloadable)
  );
  const hasNoAudioData =
    tralbum?.hasAudio === false &&
    (tracksArrForAudioCheck.length === 0 || !hasAnyAudioOrDownloadableTrack);
  const isDigitalPreorderHint = Boolean(
    current?.is_preorder === true ||
    current?.is_preorder === 1 ||
    tralbum?.is_preorder === true ||
    tralbum?.is_preorder === 1 ||
    digitalBlockLinks.some((l) => /pre-?order\s+digital/i.test(l.text))
  );

  const hasDigitalBuyBlock = Boolean(
    (digitalBuyBlock && digitalBlockHasAction && !isSubscriberOnlyDigitalBlock && !hasExplicitUnavailableDigitalBlock) ||
    (!tralbumCmdsMatch && !isFullPageHtml && /class=["'][^"']*buyItemDigital[^"']*["']/i.test(cmdScanHtml) && !isSubscriberOnlyDigitalBlock) ||
    scopedCmdLinks.some((l) => isDigitalActionLabel(l.text))
  );

  const hasDownloadDescId = Boolean(
    current?.download_desc_id != null && Number(current.download_desc_id) > 0
  );
  const digitalBlockPaidOnly = Boolean(
    digitalBuyBlock &&
    digitalBlockHasAction &&
    !hasFreeDownloadButton &&
    !hasNypText &&
    minPrice > 0
  );
  // Bandcamp populates tralbum.freeDownloadPage, download_pref, and even download_desc_id on
  // physical-only releases whose merch packages carry a download voucher (download_type: "a").
  // On full release HTML pages, NEVER let download_desc_id / download_pref / freeDownloadPage
  // imply standalone digital availability when <li class="buyItem digital"> and digital buttons are absent.
  // Also reject Free/Email claims if Bandcamp explicitly reports hasAudio === false with zero playable/downloadable tracks.
  const rawHasDigitalDownload = Boolean(
    isPurchased ||
    (!hasExplicitNoDigitalFlag && (
      hasDigitalBuyBlock ||
      hasFreeDownloadButton ||
      (!isFullPageHtml && (
        hasDownloadDescId ||
        Boolean(rawFreeDlPage) ||
        current?.download_pref === 1 ||
        (current?.minimum_price != null && current.minimum_price > 0)
      ))
    ))
  );
  const hasDigitalDownload = Boolean(
    isPurchased ||
    (rawHasDigitalDownload && (isDigitalPreorderHint || digitalBlockPaidOnly || !hasNoAudioData))
  );
  const hasFreeButton = Boolean(
    hasFreeDownloadButton ||
    (hasDigitalDownload && !digitalBuyBlock && current?.download_pref === 1) ||
    (hasDigitalDownload && digitalBuyBlock && current?.download_pref === 1 && minPrice === 0)
  );

  // $0 / Free download is available ONLY if digital exists and:
  // 1. minPrice === 0 ($0 NYP or Free)
  // 2. OR Bandcamp explicitly exposes a Free Download button / download_pref === 1 (when eligible)
  // If minPrice > 0 and not Free/NYP (Buy Digital Album button), stale require_email_0 flags do NOT make it free/email!
  const isZeroEligible = hasDigitalDownload && ((minPrice === 0) || hasFreeButton);
  const emailFlagSet = current?.require_email === 1 || current?.require_email_0 === 1;

  const isEmailWalled = Boolean(
    isZeroEligible && (
      (hasFreeButton && (emailFlagSet || !rawFreeDlPage)) ||
      (!hasFreeButton && (emailFlagSet || current?.download_pref === 2 || hasNypText))
    )
  );

  const isNypEligible = isZeroEligible && (hasNypText || emailFlagSet);

  // freeDownloadPage is ONLY a direct download link if it exists and email is NOT required
  const freeDlPage = (hasDigitalDownload && !isEmailWalled && hasFreeButton && !emailFlagSet) ? rawFreeDlPage : null;
  const requireEmail = isEmailWalled;

  // Check for pre-order status
  let isFutureDate = false;
  let hasValidReleaseDate = false;
  let preorderShortDate = '';
  if (current?.release_date) {
    try {
      const rd = new Date(current.release_date);
      if (!isNaN(rd.getTime())) {
        hasValidReleaseDate = true;
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        preorderShortDate = `${monthNames[rd.getMonth()]}, ${rd.getDate()}`;
        if (rd.getTime() > Date.now()) {
          isFutureDate = true;
        }
      }
    } catch (e) {}
  }

  // A release can ONLY be a digital audio pre-order if:
  // 1. Explicitly marked as is_preorder in TralbumData
  // 2. OR the digital buy button specifically offers "Pre-order Digital"
  // 3. OR the official release date is strictly in the future AND it says "releases <date>"
  // AND if the release date is in the past, it is NEVER a pre-order!
  const hasDigitalPreorderButton = Boolean(
    /<button[^>]*class="[^"]*(?:buy-link|download-link)[^"]*"[^>]*>\s*pre-?order\s+digital/i.test(subHtml) ||
    /<li[^>]*class="[^"]*buyItem[^"]*digital[^"]*"[^>]*>[\s\S]{0,300}?pre-?order\s+digital/i.test(subHtml) ||
    /buyItemDigital[^"]*"[^>]*>[\s\S]{0,300}?pre-?order\s+digital/i.test(subHtml)
  );

  const hasExplicitTralbumPreorder = Boolean(
    current?.is_preorder === true ||
    current?.is_preorder === 1 ||
    tralbum?.is_preorder === true ||
    tralbum?.is_preorder === 1
  );

  let isPreorder = false;
  if (!hasDigitalDownload) {
    isPreorder = false;
  } else if (hasValidReleaseDate && !isFutureDate) {
    // Release date is in the past: it has already been released, so digital is NOT a pre-order
    isPreorder = false;
  } else if (hasExplicitTralbumPreorder) {
    isPreorder = true;
  } else if (hasDigitalPreorderButton) {
    isPreorder = true;
  } else if (isFutureDate && (/\breleases\s+[A-Za-z]+\s+\d+/i.test(subHtml) || /pre-?order\s+digital/i.test(subHtml))) {
    isPreorder = true;
  }

  const hasPlayableTrackStream = tracksArrForAudioCheck.some(
    (t: any) => Boolean(t?.file && typeof t.file === 'object' && Object.values(t.file).some(Boolean))
  );
  const trackTableForPlayCheck =
    subHtml.match(/<table[^>]*id=["']track_table["'][^>]*>([\s\S]*?)<\/table>/i)?.[1] || '';
  const hasEnabledPlayStatusDiv =
    /<(?:div|a|button)\b[^>]*class=["'][^"']*\bplay_status\b(?![^"']*\bdisabled\b)[^"']*["']/i.test(trackTableForPlayCheck);
  const noDigitalBadge: 'no_digital' | 'listen_only' =
    (hasPlayableTrackStream || hasEnabledPlayStatusDiv) ? 'listen_only' : 'no_digital';

  let isFree = false;
  let isNyp = false;
  let isPaid = false;
  let isNoDigital = false;
  let badgeType: 'own' | 'free' | 'email' | 'paid' | 'preorder' | 'no_digital' | 'listen_only' = 'free';

  if (isPurchased) {
    isFree = true;
    badgeType = 'own';
  } else if (!hasDigitalDownload) {
    isNoDigital = true;
    isPaid = false;
    isFree = false;
    isNyp = false;
    badgeType = noDigitalBadge;
  } else if (isPreorder) {
    // Pre-order release: audio master is not yet available prior to official release date
    badgeType = 'preorder';
    isPaid = true;
    isFree = false;
    isNyp = false;
  } else if (isEmailWalled) {
    // Free download via email / Name Your Price email gate
    isNyp = true;
    isFree = true;
    isPaid = false;
    badgeType = 'email';
  } else if (Boolean(freeDlPage)) {
    isFree = true;
    badgeType = 'free';
  } else if (minPrice > 0 && !isZeroEligible) {
    // Strictly paid-only: requires payment, no email or free download option
    isPaid = true;
    isFree = false;
    isNyp = false;
    badgeType = 'paid';
  } else if (hasFreeButton || (minPrice === 0 && current?.download_pref === 1)) {
    // Direct free download without email
    isFree = true;
    badgeType = 'free';
  } else if (isNypEligible) {
    // Free download via Name Your Price
    isNyp = true;
    badgeType = 'email';
  } else if (minPrice > 0) {
    isPaid = true;
    badgeType = 'paid';
  } else {
    isNoDigital = true;
    isFree = false;
    badgeType = noDigitalBadge;
  }

  const cur = current?.currency || 'EUR';
  const curSymbol = cur === 'EUR' ? '€' : (cur === 'USD' ? '$' : (cur === 'GBP' ? '£' : cur));

  let priceFormatted = 'Paid';
  if (badgeType === 'own') {
    priceFormatted = 'Own';
  } else if (badgeType === 'listen_only') {
    priceFormatted = 'Listen-Only';
  } else if (badgeType === 'no_digital') {
    priceFormatted = 'No Digital';
  } else if (badgeType === 'preorder') {
    const pricePart = minPrice > 0 ? `(${curSymbol}${minPrice})` : '';
    priceFormatted = ['Pre-order', pricePart, preorderShortDate].filter(Boolean).join(' ');
  } else if (badgeType === 'free') {
    priceFormatted = 'Free';
  } else if (badgeType === 'email') {
    priceFormatted = minPrice > 0 ? `Email (${curSymbol}${minPrice})` : 'Email';
  } else if (badgeType === 'paid') {
    priceFormatted = minPrice > 0 ? `Paid (${curSymbol}${minPrice})` : 'Paid';
  }

  // Audio streams, durations, and lyrics
  const audioStreams: { trackNum: number; title: string; streamUrl?: string; url?: string; duration?: number; lyrics?: string }[] = [];
  if (tralbum?.trackinfo && Array.isArray(tralbum.trackinfo)) {
    tralbum.trackinfo.forEach((t: any, idx: number) => {
      const stream = t.file?.['mp3-128'];
      audioStreams.push({
        trackNum: t.track_num || idx + 1,
        title: cleanHtmlText(t.title) || `Track ${idx + 1}`,
        streamUrl: stream || undefined,
        url: stream || undefined,
        duration: t.duration ? Math.round(t.duration) : undefined,
        lyrics: t.lyrics ? String(t.lyrics).trim() : undefined,
      });
    });
  }

  // Artwork & artist bio picture
  const artId = tralbum?.art_id;
  const artUrl = artId ? `https://f4.bcbits.com/img/a${artId}_10.jpg` : (item.artUrl || '');
  const artistBioPicUrl = extractArtistBioPicUrl(subHtml, tralbum, globalArtistBioPicUrl);

  // Extract extra packaging photos with guessed section titles (excluding cover & artist bio duplicates)
  const { extraImages, extraPhotos } = extractExtraPhotosWithTitles(subHtml, artUrl, artistBioPicUrl);
  const allImages = extraImages;

  // Untruncated liner notes / about (checking current, tralbum root, trackinfo[0], and HTML)
  const aboutMatch = subHtml.match(/class="[^"]*tralbum-about[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ||
                     subHtml.match(/class="[^"]*track_story[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const creditsMatch = subHtml.match(/class="[^"]*tralbum-credits[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const licenseMatch = subHtml.match(/<div[^>]*id="license"[^>]*>([\s\S]*?)<\/div>/i) ||
                       subHtml.match(/<div[^>]*class="[^"]*license[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const lyricsDivMatch = subHtml.match(/class="[^"]*lyricsText[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  // Track parent album title if single track
  const fromAlbumMatch = subHtml.match(/from\s+the\s+album\s*<a[^>]*>([^<]+)<\/a>/i) ||
                         subHtml.match(/class="[^"]*albumTitle[^"]*"[^>]*>([^<]+)</i);
  const fromAlbumTitle = tralbum?.album_title || tralbum?.current?.album_title || cleanHtmlText(fromAlbumMatch?.[1]);

  // For track releases, tralbum.trackinfo[0].about & credits are populated where current.about is null
  const firstTrackAbout = tralbum?.trackinfo?.[0]?.about ? cleanHtmlText(tralbum.trackinfo[0].about) : '';
  const firstTrackCredits = tralbum?.trackinfo?.[0]?.credits ? cleanHtmlText(tralbum.trackinfo[0].credits) : '';

  const aboutText = cleanHtmlText(current?.about) || cleanHtmlText(tralbum?.about) || firstTrackAbout || cleanHtmlText(aboutMatch?.[1]);
  const creditsText = cleanHtmlText(current?.credits) || cleanHtmlText(tralbum?.credits) || firstTrackCredits || cleanHtmlText(creditsMatch?.[1]);
  const licenseText = cleanHtmlText(licenseMatch?.[1]);
  const pageLyrics = cleanHtmlText(lyricsDivMatch?.[1]);

  let tagsMatches = (tralbum?.tags && Array.isArray(tralbum.tags) && tralbum.tags.length > 0)
    ? tralbum.tags
    : Array.from(subHtml.matchAll(/<a[^>]*class="tag"[^>]*>([^<]+)<\/a>/gi)).map(tm => cleanHtmlText(tm[1]));
  tagsMatches = Array.from(new Set(tagsMatches)).filter(Boolean);

  // Artist name detection
  const albumArtistMatch = subHtml.match(/class="albumTitle"[^>]*>[\s\S]*?<span[^>]*class="artist"[^>]*>[\s\S]*?by\s*<a[^>]*>([^<]+)<\/a>/i) ||
                           subHtml.match(/<h3 class="albumTitle"[^>]*>[\s\S]*?<span>by\s*<a[^>]*>([^<]+)<\/a>/i) ||
                           subHtml.match(/<h3 class="albumTitle"[^>]*>[\s\S]*?by\s*<span>\s*<a[^>]*>([^<]+)<\/a>/i) ||
                           subHtml.match(/by\s+<span itemprop="byArtist">[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);

  const artistElMatch = albumArtistMatch ||
                        subHtml.match(/#band-name-location[^>]*class="title"[^>]*>([^<]+)/i) ||
                        subHtml.match(/<span[^>]*class="title"[^>]*>([^<]+)<\/span>/i) ||
                        subHtml.match(/<span\s+class="artist"[^>]*>([^<]+)<\/span>/i) ||
                        subHtml.match(/property="og:site_name"[^>]*content="([^"]+)"/i);

  const artist = cleanHtmlText(
    current?.artist ||
    tralbum?.artist ||
    tralbum?.band?.name ||
    artistElMatch?.[1] ||
    fallbackArtist
  );

  // Format release date (from current, album_release_date, publish_date, or HTML)
  const dateMetaMatch = subHtml.match(/itemprop="datePublished"[^>]*content="([^"]+)"/i) ||
                        subHtml.match(/class="released"[^>]*>[\s\S]*?released\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i) ||
                        subHtml.match(/property="music:release_date"[^>]*content="([^"]+)"/i);

  const rawDate = current?.release_date || current?.publish_date || tralbum?.album_release_date || dateMetaMatch?.[1];
  const dotDate = formatDateToDotString(rawDate);
  let humanDate: string | undefined = undefined;
  if (rawDate) {
    try {
      const d = new Date(String(rawDate).replace(/released\s+/i, '').trim());
      if (!isNaN(d.getTime())) {
        humanDate = d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
      }
    } catch (e) {}
  }
  if (!humanDate && dotDate) {
    humanDate = dotDate;
  }

  const releaseTitle = cleanHtmlText(current?.title || item.title);

  // Tracklist formatting with accurate durations (MM:SS)
  const formatDuration = (sec?: number) => {
    if (!sec) return '';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return ` (${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')})`;
  };

  const trackListFormatted = audioStreams.length > 0
    ? audioStreams.map(s => `${s.trackNum}. ${s.title}${formatDuration(s.duration)}`)
    : [];

  // Track lyrics
  const eqDivider = '='.repeat(80);
  const dashDivider = '-'.repeat(80);
  const tracksWithLyrics = audioStreams.filter(s => s.lyrics && s.lyrics.trim().length > 0);
  let lyricsBlock = '';
  if (tracksWithLyrics.length > 0) {
    lyricsBlock = `${eqDivider}\nLYRICS\n${dashDivider}\n(Track lyrics are also saved as separate .lrc files inside info ZIP)\n\n` +
      tracksWithLyrics.map(t => `--- Track ${t.trackNum}: ${t.title} ---\n${t.lyrics}\n`).join('\n') + '\n';
  } else if (pageLyrics) {
    lyricsBlock = `${eqDivider}\nLYRICS\n${dashDivider}\n${pageLyrics}\n\n`;
  }

  // Build complete, untruncated info.txt
  let infoText = `Artist       : ${artist}\nTitle        : ${releaseTitle}\n`;
  infoText += `Release Date : ${humanDate || 'Unknown'}${dotDate && humanDate !== dotDate ? ` (${dotDate})` : ''}\n`;
  infoText += `Type         : ${item.type.toUpperCase()}\n`;
  if (fromAlbumTitle) {
    infoText += `From Album   : ${fromAlbumTitle}\n`;
  }
  const effectiveReleaseOrigin = resolveReleaseOrigin(subHtml, tralbum, item.url, origin);
  infoText += `Bandcamp URL : ${item.url}\n`;
  infoText += `Artist Page  : ${effectiveReleaseOrigin}\n\n`;

  if (trackListFormatted.length > 0) {
    // Calculate total album running time
    const totalSec = audioStreams.reduce((acc, s) => acc + (s.duration || 0), 0);
    let totalDurationFormatted = '';
    if (totalSec > 0) {
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = Math.floor(totalSec % 60);
      if (hours > 0) {
        totalDurationFormatted = `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      } else {
        totalDurationFormatted = `${minutes}:${String(seconds).padStart(2, '0')}`;
      }
    }
    const countStr = `${trackListFormatted.length} Track${trackListFormatted.length > 1 ? 's' : ''}`;
    const headerDetails = totalDurationFormatted ? `${countStr}, ${totalDurationFormatted}` : countStr;
    infoText += `${eqDivider}\nTRACKLIST (${headerDetails})\n${dashDivider}\n${trackListFormatted.join('\n')}\n\n`;
  }

  if (aboutText) {
    infoText += `${eqDivider}\nLINER NOTES / ABOUT\n${dashDivider}\n${aboutText}\n\n`;
  }

  if (creditsText) {
    infoText += `${eqDivider}\nCREDITS\n${dashDivider}\n${creditsText}\n\n`;
  }

  const artistBio = extractArtistBioDetails(subHtml);
  if (artistBio.formattedBlock) {
    infoText += `${eqDivider}\nARTIST BIO\n${dashDivider}\n${artistBio.formattedBlock}\n\n`;
  }

  if (tagsMatches.length > 0) {
    infoText += `${eqDivider}\nTAGS & GENRES\n${dashDivider}\n${tagsMatches.join(', ')}\n\n`;
  }

  if (lyricsBlock) {
    infoText += lyricsBlock;
  }

  infoText += `${eqDivider}\nDownloaded with Bandcamp Free & NYP Bulk Downloader\n`;

  // Audio quality parameter extraction (e.g. class="audio-quality hi-res" -> "24-bit/48kHz")
  const aqMatch = subHtml.match(/<([a-z0-9]+)\b[^>]*class=["']([^"']*\baudio-quality\b[^"']*)["'][^>]*>([\s\S]*?)<\/\1>/i);
  const aqClasses = aqMatch?.[2] || '';
  const isHiRes = /\bhi-res\b/i.test(aqClasses) || undefined;
  let audioQuality: string | undefined = undefined;
  if (aqMatch && aqMatch[3]) {
    const rawAq = cleanHtmlText(aqMatch[3]);
    const specMatch = rawAq.match(/(\d+\s*-?\s*bit\s*\/\s*[\d.]+\s*k?Hz)/i);
    const cleanedAq = specMatch
      ? specMatch[1].replace(/\s+/g, '')
      : rawAq.replace(/^Download\s+available\s+in\s+/i, '').replace(/\.+$/, '').trim();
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
    freeDlPage: freeDlPage || undefined,
    collectionUrl,
    trackListFormatted,
    audioStreams,
    aboutText,
    creditsText,
    licenseText,
    tagsMatches,
    infoText,
    artistBioText: artistBio.formattedBlock || undefined,
    fromAlbumTitle,
    audioQuality,
    isHiRes,
  };
}

export interface TrackCandidateInfo {
  trackNum: number;
  trackId: number;
  title: string;
  url: string;
}

export interface TrackFallbackSummaryEntry {
  trackNum: number;
  trackId: number;
  title: string;
  url: string;
  badgeType: 'own' | 'free' | 'email' | 'paid' | 'preorder' | 'no_digital' | 'listen_only';
  isFree: boolean;
  isEmail: boolean;
  isPaid: boolean;
  isPurchased: boolean;
  minPrice: number;
  currency?: string;
  priceFormatted?: string;
  freeDownloadPageUrl?: string;
  requiresEmail?: boolean;
  audioQuality?: string;
  isHiRes?: boolean;
}

export function resolveReleaseOrigin(
  subHtml: string,
  tralbum: any,
  itemUrl?: string,
  fallbackOrigin: string = ''
): string {
  const tryOrigin = (raw?: string): string => {
    if (!raw || typeof raw !== 'string') return '';
    try {
      const cleaned = cleanHtmlText(raw).trim();
      if (!/^https?:\/\//i.test(cleaned)) return '';
      return new URL(cleaned).origin;
    } catch {
      return '';
    }
  };

  const fromItemUrl = tryOrigin(itemUrl);
  if (fromItemUrl) return fromItemUrl;

  const fromTralbum = tryOrigin(tralbum?.url);
  if (fromTralbum) return fromTralbum;

  if (subHtml) {
    const ogMatch =
      subHtml.match(/<meta[^>]*property=["']og:url["'][^>]*content=["']([^"']+)["']/i) ||
      subHtml.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:url["']/i);
    const fromOg = tryOrigin(ogMatch?.[1]);
    if (fromOg) return fromOg;

    const canonicalMatch =
      subHtml.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) ||
      subHtml.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
    const fromCanonical = tryOrigin(canonicalMatch?.[1]);
    if (fromCanonical) return fromCanonical;
  }

  return tryOrigin(fallbackOrigin) || fallbackOrigin || '';
}

/**
 * Extracts individual track URLs ONLY when an album has no full-album digital purchase
 * (`badgeType === 'no_digital'`) AND shows track-level download/buy indicators in `#track_table`
 * or `tralbum.trackinfo`. Zero extra requests are made when no track download signals exist.
 */
export function extractTrackCandidatesForNoDigitalAlbum(
  subHtml: string,
  tralbum: any,
  origin: string,
  releaseUrl?: string
): TrackCandidateInfo[] {
  const effectiveOrigin = resolveReleaseOrigin(subHtml, tralbum, releaseUrl, origin);
  if (!subHtml || !effectiveOrigin) return [];

  const trackTableMatch = subHtml.match(/<table[^>]*id=["']track_table["'][^>]*>([\s\S]*?)<\/table>/i);
  const trackTableHtml = trackTableMatch ? trackTableMatch[1] : '';

  const dlColMatches = trackTableHtml
    ? Array.from(trackTableHtml.matchAll(/<td[^>]*class=["'][^"']*download-col[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi))
    : [];
  const hasDownloadColSignal = dlColMatches.some((m) => {
    const cell = m[1] || '';
    return /<(?:a|button)\b[^>]*>|\b(?:buy\s+track|free\s+download|download)\b/i.test(cell);
  });

  const tracksArr = Array.isArray(tralbum?.trackinfo) ? tralbum.trackinfo : [];
  const hasTralbumTrackSignal = tracksArr.some(
    (t: any) => Boolean(t?.is_downloadable) || Boolean(t?.has_free_download)
  );

  if (!hasDownloadColSignal && !hasTralbumTrackSignal) {
    return [];
  }

  const seenUrls = new Set<string>();
  const candidates: TrackCandidateInfo[] = [];

  const addCandidate = (trackNum: number, trackId: number, title: string, rawHref: string) => {
    if (!rawHref) return;
    let absUrl = '';
    try {
      const u = new URL(rawHref.replace(/#.*$/, ''), effectiveOrigin);
      if (!u.pathname.includes('/track/')) return;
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
      url: absUrl,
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
      const rowHtml = rowMatches[idx][1] || '';
      const linkMatch = rowHtml.match(/<a[^>]*href=["']([^"']*\/track\/[^"'#?]+(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;
      const trackIdMatch = rowHtml.match(/rel=["']tracknum=(\d+)["']/i) || rowHtml.match(/data-track-id=["'](\d+)["']/i);
      const trackNum = trackIdMatch ? parseInt(trackIdMatch[1], 10) : idx + 1;
      const trackTitle = cleanHtmlText((linkMatch[2] || '').replace(/<[^>]+>/g, ' '));
      addCandidate(trackNum, 0, trackTitle, linkMatch[1]);
    }
  }

  return candidates.sort((a, b) => a.trackNum - b.trackNum);
}

/**
 * Dedicated track-by-track inspector invoked ONLY when an album lacks a full-album digital
 * edition (`badgeType === 'no_digital'`) yet its track table indicates individual track purchases/downloads.
 * Inspects each track subpage to determine whether tracks are Free, Email/NYP, Own, or Paid.
 */
export async function inspectAlbumTracksFallback(params: {
  subHtml: string;
  tralbum: any;
  origin: string;
  releaseUrl?: string;
  artistName: string;
  globalBioUrl?: string;
  fetchHtml: (url: string) => Promise<string | null>;
  concurrency?: number;
}): Promise<{
  hasDownloadableTracks: boolean;
  tracks: TrackFallbackSummaryEntry[];
  badgeType: 'own' | 'free' | 'email' | 'paid' | 'no_digital';
  isFree: boolean;
  isNyp: boolean;
  isPaid: boolean;
  isPurchased: boolean;
  isNoDigital: boolean;
  requireEmail: boolean;
  minPrice: number;
  currency: string;
  priceFormatted: string;
} | null> {
  const { subHtml, tralbum, origin, releaseUrl, artistName, globalBioUrl, fetchHtml, concurrency = 3 } = params;
  const effectiveOrigin = resolveReleaseOrigin(subHtml, tralbum, releaseUrl, origin);
  const candidates = extractTrackCandidatesForNoDigitalAlbum(subHtml, tralbum, effectiveOrigin, releaseUrl);
  if (candidates.length === 0) return null;

  const results: TrackFallbackSummaryEntry[] = new Array(candidates.length);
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
            badgeType: 'no_digital',
            isFree: false,
            isEmail: false,
            isPaid: false,
            isPurchased: false,
            minPrice: 0,
            priceFormatted: 'No Digital',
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
            artUrl: '',
            type: 'track',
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
          isEmail: parsed.badgeType === 'email',
          isPaid: parsed.isPaid,
          isPurchased: parsed.isPurchased,
          minPrice: parsed.minPrice,
          currency: trackTralbum?.current?.currency || 'EUR',
          priceFormatted: parsed.priceFormatted,
          freeDownloadPageUrl: parsed.freeDlPage || undefined,
          requiresEmail: parsed.requireEmail,
          audioQuality: parsed.audioQuality,
          isHiRes: parsed.isHiRes,
        };
      } catch {
        results[idx] = {
          trackNum: cand.trackNum,
          trackId: cand.trackId,
          title: cand.title,
          url: cand.url,
          badgeType: 'no_digital',
          isFree: false,
          isEmail: false,
          isPaid: false,
          isPurchased: false,
          minPrice: 0,
          priceFormatted: 'No Digital',
        };
      }
    }
  };

  const workerCount = Math.min(Math.max(1, concurrency), candidates.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const validTracks = results.filter(Boolean).sort((a, b) => a.trackNum - b.trackNum);
  const downloadable = validTracks.filter((t) => t.badgeType !== 'no_digital' && t.badgeType !== 'listen_only' && t.badgeType !== 'preorder');
  if (downloadable.length === 0) return null;

  const ownTracks = downloadable.filter((t) => t.badgeType === 'own');
  const freeTracks = downloadable.filter((t) => t.badgeType === 'free');
  const emailTracks = downloadable.filter((t) => t.badgeType === 'email');
  const paidTracks = downloadable.filter((t) => t.badgeType === 'paid');
  const freeOrEmailOrOwn = [...ownTracks, ...freeTracks, ...emailTracks];

  const cur = tralbum?.current?.currency || downloadable[0]?.currency || 'EUR';
  const curSymbol = cur === 'EUR' ? '€' : (cur === 'USD' ? '$' : (cur === 'GBP' ? '£' : cur));

  let badgeType: 'own' | 'free' | 'email' | 'paid' | 'no_digital' = 'paid';
  let isFree = false;
  let isNyp = false;
  let isPaid = false;
  let isPurchased = false;
  let requireEmail = false;
  let minPrice = 0;
  let priceFormatted = 'Paid (Tracks)';

  if (ownTracks.length === validTracks.length) {
    badgeType = 'own';
    isPurchased = true;
    isFree = true;
    priceFormatted = 'Own (Tracks)';
  } else if (freeOrEmailOrOwn.length > 0 && emailTracks.length === 0 && freeTracks.length > 0) {
    badgeType = 'free';
    isFree = true;
    priceFormatted =
      paidTracks.length === 0 && freeOrEmailOrOwn.length === validTracks.length
        ? 'Free (Tracks)'
        : `Free (${freeOrEmailOrOwn.length}/${validTracks.length} trk)`;
  } else if (freeOrEmailOrOwn.length > 0) {
    badgeType = 'email';
    isFree = true;
    isNyp = true;
    requireEmail = true;
    priceFormatted =
      paidTracks.length === 0 && freeOrEmailOrOwn.length === validTracks.length
        ? 'Email (Tracks)'
        : `Email (${freeOrEmailOrOwn.length}/${validTracks.length} trk)`;
  } else {
    badgeType = 'paid';
    isPaid = true;
    const positivePrices = paidTracks.map((t) => t.minPrice).filter((p) => p > 0);
    minPrice = positivePrices.length > 0 ? Math.min(...positivePrices) : 0;
    priceFormatted = minPrice > 0 ? `Paid (Tracks ${curSymbol}${minPrice}+)` : 'Paid (Tracks)';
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
    priceFormatted,
  };
}

// Statdownload resolver: polls Bandcamp until the true studio FLAC/ZIP download URL is ready
export async function resolveBandcampDownload(
  downloadPageUrl: string,
  requestedFormat: string = 'flac',
  expectedItemId?: number | string
): Promise<{
  success: boolean;
  downloadUrl?: string;
  format?: string;
  description?: string;
  sizeMb?: string;
  isArchive?: boolean;
  itemType?: 'album' | 'track';
  itemId?: number;
  title?: string;
  artist?: string;
  error?: string;
}> {
  const expectedCleanId = expectedItemId !== undefined && expectedItemId !== null
    ? String(expectedItemId).replace(/^(album|track)-/, '').replace(/\D/g, '')
    : '';
  try {
    if (!downloadPageUrl || typeof downloadPageUrl !== 'string' || !downloadPageUrl.trim()) {
      return {
        success: false,
        error: 'Valid download page URL is required',
      };
    }
    const cleanUrl = downloadPageUrl.replace(/&amp;/g, '&').trim();
    if (!cleanUrl.startsWith('http')) {
      return {
        success: false,
        error: 'Invalid download page URL protocol',
      };
    }

    // Verify expectedItemId against explicit ?id= query param if present on download page URL
    if (expectedCleanId) {
      try {
        const parsedCheck = new URL(cleanUrl);
        const urlItemId = (parsedCheck.searchParams.get('id') || '').replace(/\D/g, '');
        if (urlItemId && urlItemId !== expectedCleanId) {
          return {
            success: false,
            error: `Download page ID mismatch (expected ${expectedCleanId}, got ${urlItemId}). Aborting to prevent filename/archive mix-up.`,
          };
        }
      } catch {}
    }

    // Direct check: If cleanUrl is already a direct bcbits/popplers CDN download URL
    if (cleanUrl.includes('bcbits.com/download/') || cleanUrl.includes('popplers')) {
      debugLog('resolver', 'cleanUrl is already a direct bcbits download URL:', cleanUrl);
      return {
        success: true,
        downloadUrl: cleanUrl,
        format: requestedFormat,
        isArchive: cleanUrl.includes('/album/'),
        itemType: cleanUrl.includes('/album/') ? 'album' : 'track',
        itemId: expectedCleanId ? parseInt(expectedCleanId, 10) : undefined,
      };
    }

    debugLog('resolver', 'Fetching Bandcamp download page:', cleanUrl);
    const dlRes = await fetch(cleanUrl, {
      credentials: 'include',
      headers: {
        ...BANDCAMP_FETCH_HEADERS,
      },
    });

    if (!dlRes.ok) throw new Error(`Download page HTTP ${dlRes.status}`);

    // Capture session cookies to pass along to statdownload / popplers CDN
    let cookieHeader = '';
    if (typeof (dlRes.headers as any).getSetCookie === 'function') {
      const cookies = (dlRes.headers as any).getSetCookie();
      if (Array.isArray(cookies) && cookies.length > 0) {
        cookieHeader = cookies.map((c: string) => c.split(';')[0]).join('; ');
      }
    } else {
      const sc = dlRes.headers.get('set-cookie');
      if (sc) cookieHeader = sc.split(';')[0];
    }

    const dlHtml = await dlRes.text();

    // Fastly / Cloudflare Bot Challenge Check
    if (dlHtml.includes('<title>Client Challenge</title>') || dlHtml.includes('_fs-ch-')) {
      debugLog('resolver', 'Bandcamp Cloudflare Bot Challenge triggered on server IP.');
      return {
        success: false,
        error: 'Bandcamp Cloudflare Bot Challenge active on datacenter IP. Please use the Chrome Extension to download this email-walled release directly via your local browser session.',
      };
    }

    // Direct Extraction: Match any direct https://p*.bcbits.com/download/(album|track)/... links in HTML
    const bcbitsMatches = Array.from(
      dlHtml.matchAll(/https?:\/\/[a-z0-9.]*bcbits\.com\/download\/(?:album|track)\/[^\s"'<>]+/gi)
    ).map(m => m[0].replace(/&amp;/g, '&'));

    let directFormatUrl = '';
    if (bcbitsMatches.length > 0) {
      debugLog('resolver', `Found ${bcbitsMatches.length} direct bcbits download link(s) in HTML:`, bcbitsMatches);
      const matchForFormat = bcbitsMatches.find(u => u.toLowerCase().includes(`/${requestedFormat.toLowerCase()}/`)) ||
                             bcbitsMatches.find(u => u.toLowerCase().includes(requestedFormat.toLowerCase())) ||
                             bcbitsMatches.find(u => u.toLowerCase().includes('/flac/')) ||
                             bcbitsMatches.find(u => u.toLowerCase().includes('/mp3-320/')) ||
                             bcbitsMatches[0];
      if (matchForFormat) {
        directFormatUrl = matchForFormat;
      }
    }

    // Tolerant Data-Blob Extraction
    let blob: any = null;
    const blobRegexes = [
      /data-blob=["']([\s\S]*?)["']\s*(?:>|class|id)/i,
      /id=["']pagedata["'][^>]*data-blob=["']([\s\S]*?)["']/i,
      /<div[^>]*data-blob=["']([\s\S]*?)["']/i,
      /data-blob="([^"]+)"/i,
      /data-blob='([^']+)'/i,
      /var\s+pagedata\s*=\s*(\{[\s\S]*?\})\s*;/i,
      /window\.pagedata\s*=\s*(\{[\s\S]*?\})\s*;/i,
    ];

    for (const rx of blobRegexes) {
      const m = dlHtml.match(rx);
      if (m && m[1]) {
        try {
          const decoded = m[1]
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&')
            .replace(/&#39;/g, "'")
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>');
          blob = JSON.parse(decoded);
          if (blob && (blob.digital_items || blob.downloads)) break;
        } catch (e) {}
      }
    }

    if (!blob) {
      const diMatch = dlHtml.match(/\{[\s\S]*?"digital_items"\s*:\s*\[[\s\S]*?\}\s*;/);
      if (diMatch) {
        try {
          blob = JSON.parse(diMatch[0].replace(/;\s*$/, ''));
        } catch (e) {}
      }
    }

    const digitalItem = blob?.digital_items?.[0] || blob;
    const downloads = digitalItem?.downloads;

    // Verify expectedItemId against resolved Bandcamp digital item ID
    const resolvedItemIdNum = Number(digitalItem?.item_id || digitalItem?.id || 0) || undefined;
    if (expectedCleanId && resolvedItemIdNum && String(resolvedItemIdNum) !== expectedCleanId) {
      throw new Error(`Resolved download page item_id (${resolvedItemIdNum}) does not match requested release ID (${expectedCleanId})`);
    }

    // If no blob but we have a direct bcbits link in the HTML, return it!
    if (!downloads && directFormatUrl) {
      debugLog('resolver', 'Resolved via direct HTML bcbits link:', directFormatUrl);
      const titleFromHtml = cleanHtmlText(dlHtml.match(/<title>([^<]+)<\/title>/i)?.[1]?.replace(/\|\s*Bandcamp/i, ''));
      return {
        success: true,
        downloadUrl: directFormatUrl,
        format: requestedFormat,
        description: requestedFormat.toUpperCase(),
        isArchive: directFormatUrl.includes('/album/'),
        itemType: directFormatUrl.includes('/album/') ? 'album' : 'track',
        itemId: resolvedItemIdNum || (expectedCleanId ? parseInt(expectedCleanId, 10) : undefined),
        title: titleFromHtml || 'Album',
        artist: 'Artist',
      };
    }

    if (!downloads) {
      throw new Error('No download links or data-blob found on download page. Please verify that the download link is active.');
    }

    const itemType = (digitalItem.item_type || digitalItem.type || 'album') as 'album' | 'track';
    const releaseTitle = cleanHtmlText(digitalItem.title);
    const releaseArtist = cleanHtmlText(digitalItem.artist);

    // Pick target format: strict preference for requested format
    const target =
      downloads[requestedFormat] ||
      downloads['flac'] ||
      downloads['mp3-320'] ||
      downloads['mp3-v0'] ||
      downloads['wav'] ||
      Object.values(downloads)[0];

    if (!target?.url) {
      if (directFormatUrl) {
        return {
          success: true,
          downloadUrl: directFormatUrl,
          format: requestedFormat,
          description: requestedFormat.toUpperCase(),
          isArchive: directFormatUrl.includes('/album/'),
          itemType,
          title: releaseTitle,
          artist: releaseArtist,
        };
      }
      throw new Error('No target download URL available');
    }

    let finalUrl = '';
    let nextStatUrl = target.url;

    // Helper to call statdownload
    async function callStat(urlToStat: string): Promise<any> {
      try {
        if (!urlToStat) return null;
        const fullUrl = urlToStat.startsWith('//') ? `https:${urlToStat}` : (urlToStat.startsWith('http') ? urlToStat : `https://${urlToStat}`);
        const parsed = new URL(fullUrl);
        parsed.pathname = parsed.pathname.replace('/download/', '/statdownload/');
        parsed.searchParams.set('.rand', String(Math.floor(Math.random() * 1000000000)));
        parsed.searchParams.set('.vrs', '1');
        const statUrl = parsed.toString();

        const res = await fetch(statUrl, {
          method: 'GET',
          credentials: 'include',
          headers: {
            ...BANDCAMP_FETCH_HEADERS,
            Referer: cleanUrl,
            ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          },
        });

        if (!res.ok) return null;
        const text = await res.text();
        const jsonMatch = text.match(/Downloads\.statResult\s*\(\s*(\{[\s\S]*?\})\s*\)/);
        if (jsonMatch) return JSON.parse(jsonMatch[1]);
        try {
          return JSON.parse(text);
        } catch (pe) {}
      } catch (e) {
        console.warn('callStat error:', e);
      }
      return null;
    }

    // Primary Resolution: Bandcamp statdownload polling (handles ready links, busy preparation, and ExpiredFreeDownloadError retry_url rotation)
    {
      let attempts = 0;
      const maxAttempts = 45; // 45 attempts * 2s = ~90s max waiting for Bandcamp to prepare audio
      let lastStat: any = null;
      let errRetryCount = 0;

      while (attempts < maxAttempts) {
        attempts++;
        const stat = await callStat(nextStatUrl);
        if (stat) {
          lastStat = stat;
          if (stat.result === 'ok' && stat.download_url) {
            debugLog('resolver', `Statdownload ready on attempt ${attempts}:`, stat.download_url);
            finalUrl = stat.download_url.startsWith('http') ? stat.download_url : (stat.download_url.startsWith('//') ? `https:${stat.download_url}` : `https://${stat.download_url}`);
            break;
          }
          if (stat.retry_url) {
            nextStatUrl = stat.retry_url.startsWith('http') ? stat.retry_url : (stat.retry_url.startsWith('//') ? `https:${stat.retry_url}` : `https://${stat.retry_url}`);
          }
          if (stat.result === 'err') {
            debugLog('resolver', `Statdownload returned err (${stat.errortype || 'unknown'}) on attempt ${attempts}:`, stat);
            if (stat.retry_url && errRetryCount < 6) {
              errRetryCount++;
              debugLog('resolver', `Following retry_url (${errRetryCount}/6):`, nextStatUrl);
              await new Promise(r => setTimeout(r, 600));
              continue;
            }
            break;
          }
          if (stat.result === 'busy') {
            debugLog('resolver', `Statdownload busy (attempt ${attempts}/${maxAttempts}), waiting 2s...`);
          }
        }
        await new Promise(r => setTimeout(r, 2000));
      }

      if (!finalUrl && lastStat?.download_url) {
        finalUrl = lastStat.download_url;
      }
    }

    // Fallback attempt if still no URL: check redirect on nextStatUrl / target.url or use directFormatUrl
    if (!finalUrl && directFormatUrl) {
      finalUrl = directFormatUrl;
    }

    if (!finalUrl) {
      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const retryCheck = await fetch(nextStatUrl || target.url, {
          method: 'GET',
          credentials: 'include',
          headers: {
            ...BANDCAMP_FETCH_HEADERS,
            Referer: cleanUrl,
            ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          },
          redirect: 'manual',
          signal: controller ? controller.signal : undefined,
        });
        const contentType = (retryCheck.headers.get('content-type') || '').toLowerCase();
        if ([301, 302, 303, 307, 308].includes(retryCheck.status)) {
          const loc = retryCheck.headers.get('location');
          if (loc) {
            finalUrl = loc.startsWith('http') ? loc : (loc.startsWith('//') ? `https:${loc}` : `https://${loc}`);
          }
        } else if (retryCheck.status === 200 && (
          contentType.includes('application/zip') ||
          contentType.includes('application/octet-stream') ||
          contentType.includes('audio/')
        )) {
          finalUrl = nextStatUrl || target.url;
        }
        if (controller) {
          controller.abort();
        }
      } catch (e) {}
    }

    if (!finalUrl) {
      throw new Error(
        'Archive preparation timed out on Bandcamp server. Please retry.'
      );
    }

    const isArchive =
      itemType === 'album' ||
      target.url.includes('/album?') ||
      target.url.includes('type=album') ||
      target.encoding_name === 'zip' ||
      finalUrl.includes('/album?') ||
      finalUrl.includes('.zip');

    return {
      success: true,
      downloadUrl: finalUrl,
      format: target.encoding_name || requestedFormat,
      description: target.description,
      sizeMb: target.size_mb,
      isArchive,
      itemType,
      itemId: resolvedItemIdNum || (expectedCleanId ? parseInt(expectedCleanId, 10) : undefined),
      title: releaseTitle,
      artist: releaseArtist,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message,
    };
  }
}

// File naming scheme parser supporting conditional brackets and title deduplication
export function formatFilenameBySchema(
  schema: string,
  meta: {
    artist?: string;
    album?: string;
    title?: string;
    trackNum?: number;
    totalTracks?: number;
    date?: string;
    year?: string;
    format?: string;
    type?: string;
    isArchive?: boolean;
  },
  options: { allowSubfolders?: boolean } = { allowSubfolders: false }
): string {
  const template = schema || '%artist% - %date% - %album%[%title%.%format%]';
  const isArchive = meta.isArchive || (meta.type === 'album' && meta.format === 'zip');
  const isSingleTrackRelease = meta.type === 'track' && (meta.album === meta.title || !meta.album || (meta.totalTracks || 1) <= 1);

  const clean = (s?: string) => {
    if (!s) return '';
    let res = s.replace(/[:*?"<>|\\/]/g, '_').trim();
    if (!options.allowSubfolders) {
      res = res.replace(/[\\/]/g, '_');
    }
    return res;
  };

  const total = meta.totalTracks || 1;
  const padLen = Math.max(2, String(total).length);
  const trackNumStr = (!isArchive && total > 1 && meta.trackNum != null)
    ? String(meta.trackNum).padStart(padLen, '0')
    : '';

  const rawDate = meta.date || meta.year || '2026.01.01';
  let dateStr = '2026.01.01';
  try {
    const d = new Date(rawDate);
    if (!isNaN(d.getTime())) {
      dateStr = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    }
  } catch (e) {}

  const yearStr = dateStr.slice(0, 4);
  const defaultExt = isArchive ? 'zip' : (meta.format || 'flac').replace(/[^a-zA-Z0-9]/g, '');

  // Crucial: Omit track title for whole-album archives and single-track releases
  const titleVal = (isArchive || isSingleTrackRelease) ? '' : clean(meta.title || '');

  const values: Record<string, string> = {
    '%artist%': clean(meta.artist || 'Bandcamp'),
    '%album%': clean(meta.album || meta.title || 'Album'),
    '%title%': titleVal,
    '%track_num%': trackNumStr,
    '%date%': dateStr,
    '%year%': yearStr,
    '%format%': defaultExt,
    '%type%': clean(meta.type || 'album'),
  };

  // Evaluate conditional brackets: [content with %tokens%]
  const ESC_OPEN = '\uE000';
  const ESC_CLOSE = '\uE001';

  let str = template.replace(/\\\[/g, ESC_OPEN).replace(/\\\]/g, ESC_CLOSE);

  const bracketRegex = /\[([^\[\]]*)\]/;
  while (bracketRegex.test(str)) {
    str = str.replace(bracketRegex, (_, inner) => {
      const tokens = inner.match(/%[a-zA-Z0-9_]+%/g);
      if (!tokens || tokens.length === 0) return inner;
      const allValid = tokens.every((token: string) => {
        const val = values[token.toLowerCase()];
        return val != null && String(val).trim() !== '';
      });
      return allValid ? inner : '';
    });
  }

  str = str.replace(new RegExp(ESC_OPEN, 'g'), '[').replace(new RegExp(ESC_CLOSE, 'g'), ']');

  for (const [token, val] of Object.entries(values)) {
    str = str.replace(new RegExp(token, 'gi'), val);
  }

  // Remove any remaining stray brackets, control chars, or trailing dashes
  let result = str
    .replace(/[\[\]]/g, '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*-\s*/g, ' - ')
    .replace(/\s*-\s*\./g, '.')
    .replace(/\.{2,}/g, '.')
    .trim();

  if (!options.allowSubfolders) {
    result = result.replace(/[\\/]/g, ' - ').replace(/[<>:"|?*]/g, '_').replace(/\s+/g, ' ').trim();
  }

  // Ensure valid extension and strict OS-safe stem/length
  if (!result.toLowerCase().endsWith('.' + defaultExt)) {
    result = `${result}.${defaultExt}`;
  }
  const dotIdx = result.lastIndexOf('.');
  if (dotIdx > 0) {
    let stem = result.slice(0, dotIdx).replace(/^[.\s]+|[.\s]+$/g, '').trim() || 'download';
    if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(stem)) {
      stem = '_' + stem;
    }
    const extPart = '.' + result.slice(dotIdx + 1).replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const maxStem = Math.max(24, 160 - extPart.length);
    if (stem.length > maxStem) {
      stem = stem.slice(0, maxStem).replace(/[.\s]+$/g, '').trim() || 'download';
    }
    result = `${stem}${extPart}`;
  }

  return result;
}

export function getCompanionInfoZipName(audioFilename: string): string {
  const lastDot = audioFilename.lastIndexOf('.');
  if (lastDot > 0) {
    const base = audioFilename.slice(0, lastDot);
    return `${base} (info).zip`;
  }
  return `${audioFilename} (info).zip`;
}

export interface DiscoveredCatalogItem {
  id: string;
  itemId: number;
  url: string;
  title: string;
  artUrl: string;
  artist?: string;
  type: 'album' | 'track';
}

export interface DiscoveredCatalogResult {
  artistName: string;
  origin: string;
  artistBioPicUrl?: string;
  items: DiscoveredCatalogItem[];
}

/**
 * Universal Bandcamp Catalog Scanner
 * Robustly parses Bandcamp artist & label discography pages:
 * 1. Initial 16 static HTML <li> items inside ol#music-grid (regardless of whether data-item-id is on the li,
 *    supporting relative or absolute URLs, label artist overrides, and lazy-loaded artwork).
 * 2. Featured releases (e.g. #featured-item).
 * 3. Additional items beyond the initial 16 from data-client-items JSON attribute.
 * 4. Fallback link sweep if layout is unconventional.
 */
export function discoverCatalogItemsFromHtml(html: string, targetUrl: string): DiscoveredCatalogResult {
  const parsedUrl = new URL(targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`);
  const origin = parsedUrl.origin;

  const artistName =
    cleanHtmlText(html.match(/#band-name-location[^>]*class="title"[^>]*>([^<]+)/i)?.[1]) ||
    cleanHtmlText(html.match(/<span[^>]*class="title"[^>]*>([^<]+)<\/span>/i)?.[1]) ||
    cleanHtmlText(html.match(/property="og:site_name"[^>]*content="([^"]+)"/i)?.[1]) ||
    cleanHtmlText(html.match(/<title>([^|<]+)/i)?.[1]) ||
    parsedUrl.hostname.split('.')[0];

  const artistBioPicUrl = extractArtistBioPicUrl(html);
  const itemsMap = new Map<string, DiscoveredCatalogItem>();

  const addItem = (
    rawHref: string | undefined,
    rawId: string | undefined,
    rawTitle: string | undefined,
    rawArtUrl: string | undefined,
    itemArtist: string | undefined
  ) => {
    if (!rawHref) return;
    let pathname = '';
    let hostname = '';
    let fullUrl = '';
    try {
      const u = new URL(rawHref, origin);
      pathname = u.pathname;
      hostname = u.hostname.toLowerCase();
      fullUrl = u.href;
    } catch {
      return;
    }

    const isAlbum = pathname.startsWith('/album/');
    const isTrack = pathname.startsWith('/track/');
    if (!isAlbum && !isTrack) return;

    // Deduplicate by host + clean pathname (prevents cross-band slug collisions on label pages)
    const cleanPath = pathname.replace(/\/+$/, '').toLowerCase();
    const normKey = `${hostname}${cleanPath}`;
    if (itemsMap.has(normKey)) return;

    const id = rawId && rawId.trim()
      ? rawId.trim()
      : `${isAlbum ? 'album' : 'track'}-${cleanPath.replace(/^\/(?:album|track)\//, '').replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    const numId = parseInt(id.replace(/\D/g, '') || '0', 10);
    const cleanTitle = cleanHtmlText(rawTitle) || 'Release';
    const cleanArt = (rawArtUrl || '').replace(/_\d+\.jpg/, '_10.jpg');

    itemsMap.set(normKey, {
      id,
      itemId: numId,
      url: fullUrl,
      title: cleanTitle,
      artUrl: cleanArt,
      artist: cleanHtmlText(itemArtist || artistName),
      type: isAlbum ? 'album' : 'track',
    });
  };

  // 1. Single release detection (when current page is an album or track)
  const isDirectReleasePage = parsedUrl.pathname.startsWith('/album/') || parsedUrl.pathname.startsWith('/track/');
  const tralbum = typeof extractBandcampTralbum === 'function' ? extractBandcampTralbum(html) : null;
  if (tralbum && tralbum.current) {
    const isAlbum = tralbum.current.type === 'album' || parsedUrl.pathname.startsWith('/album/');
    const releaseTitle = cleanHtmlText(tralbum.current.title) || 'Release';
    const artUrl = tralbum.art_id ? `https://f4.bcbits.com/img/a${tralbum.art_id}_10.jpg` : '';
    const rawId = `${tralbum.current.type || (isAlbum ? 'album' : 'track')}-${tralbum.current.id}`;
    addItem(parsedUrl.pathname || '/', rawId, releaseTitle, artUrl, artistName);
  }

  // If this is a direct release page (e.g. /album/... or /track/...), return ONLY this release!
  // Completely skip full discography, recommended items, and sidebar links.
  if (isDirectReleasePage && itemsMap.size > 0) {
    return {
      artistName,
      origin,
      artistBioPicUrl,
      items: Array.from(itemsMap.values()),
    };
  }

  // Strip out Full Discography and collectors sections completely so their linked releases are never discovered
  const cleanScanHtml = html
    .replace(/<li[^>]*class="[^"]*buyFullDiscography[^"]*"[^>]*>(?:(?!<li\b)[\s\S])*?<\/li>/gi, '')
    .replace(/<(?:li|div)[^>]*id="buyFullDiscography"[^>]*>(?:(?!<(?:li|div)\b)[\s\S])*?<\/(?:li|div)>/gi, '')
    .replace(/<(?:div|section)[^>]*id="collectors-token"[^>]*>[\s\S]*?<\/(?:div|section)>/gi, '');

  // 2. Featured item on music page
  const featuredMatch = cleanScanHtml.match(/<(?:div|li)[^>]*id=["']featured-item["'][^>]*>([\s\S]*?)<\/(?:div|li)>/i) ||
                        cleanScanHtml.match(/<(?:div|li)[^>]*class=["'][^"']*featured-item[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|li)>/i);
  if (featuredMatch) {
    const fContent = featuredMatch[1];
    const linkMatch = fContent.match(/href=["']([^"']*(?:\/album\/|\/track\/)[^"']*)["']/i);
    if (linkMatch) {
      const idMatch = featuredMatch[0].match(/data-item-id=["']([^"']+)["']/i) || fContent.match(/data-item-id=["']([^"']+)["']/i);
      const titleMatch = fContent.match(/<[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
      const imgMatch = fContent.match(/<img[^>]*>/i);
      const artMatch = imgMatch ? (imgMatch[0].match(/data-original=["']([^"']+)["']/i) || imgMatch[0].match(/src=["']([^"']+)["']/i)) : null;
      addItem(linkMatch[1], idMatch?.[1], titleMatch?.[1], artMatch?.[1], artistName);
    }
  }

  // 3. Grid items extraction from ol#music-grid (all grids) and li.music-grid-item
  const gridMatches = Array.from(cleanScanHtml.matchAll(/<ol[^>]*id=["']music-grid["'][^>]*>([\s\S]*?)<\/ol>/gi));
  const liMatches: RegExpMatchArray[] = [];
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

    // Find the release link (matches /album/ or /track/ in relative or absolute URL)
    const linkMatch = content.match(/href=["']([^"']*(?:\/album\/|\/track\/)[^"']*)["']/i);
    if (!linkMatch) continue;

    const rawHref = linkMatch[1];
    const idMatch = fullLiTag.match(/data-item-id=["']([^"']+)["']/i) || content.match(/data-item-id=["']([^"']+)["']/i);
    const rawId = idMatch ? idMatch[1] : undefined;

    // Extract Title & Artist (supporting label pages where band name is in artist-override or artist span)
    const titleElMatch = content.match(/<p[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) ||
                         content.match(/<[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
    let titleStr = '';
    let itemArtistStr = '';
    if (titleElMatch) {
      const fullTitleHtml = titleElMatch[1];
      const artistSubMatch = fullTitleHtml.match(/<span[^>]*class=["'](?:artist-override|artist)["'][^>]*>([^<]+)<\/span>/i) ||
                             content.match(/<span[^>]*class=["'](?:artist-override|artist)["'][^>]*>([^<]+)<\/span>/i);
      if (artistSubMatch) {
        itemArtistStr = artistSubMatch[1].trim();
      }
      titleStr = fullTitleHtml
        .replace(/<span[^>]*class=["'](?:artist-override|artist)["'][^>]*>[\s\S]*?<\/span>/gi, '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .trim();
    }

    if (!titleStr) {
      const imgAltMatch = content.match(/<img[^>]*alt=["']([^"']+)["']/i);
      if (imgAltMatch && imgAltMatch[1].trim()) {
        titleStr = imgAltMatch[1].trim();
      }
    }

    // Extract Artwork URL: check data-original first (lazy load), then src (skip blank.gif)
    const imgMatch = content.match(/<img[^>]*>/i);
    let artUrlStr = '';
    if (imgMatch) {
      const tag = imgMatch[0];
      const origMatch = tag.match(/data-original=["']([^"']+)["']/i);
      const srcMatch = tag.match(/src=["']([^"']+)["']/i);
      const chosen = (origMatch && origMatch[1]) || (srcMatch && !srcMatch[1].includes('blank.gif') && srcMatch[1]) || '';
      artUrlStr = chosen.replace(/_\d+\.jpg/, '_10.jpg');
    }

    addItem(rawHref, rawId, titleStr, artUrlStr, itemArtistStr);
  }

  // 4. Remaining items from data-client-items attribute(s) (using matching quote backreference so apostrophes inside double-quoted JSON don't truncate!)
  const clientMatches = Array.from(html.matchAll(/data-client-items=(["'])([\s\S]*?)\1(?=[\s>]|$)/gi));
  for (const clientMatch of clientMatches) {
    try {
      const raw = clientMatch[2]
        .replace(/&quot;/g, '"')
        .replace(/&#34;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/gi, "'")
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      const clientItems: any[] = JSON.parse(raw);
      if (Array.isArray(clientItems)) {
        for (const item of clientItems) {
          const itemUrl = item.page_url || item.url || item.tralbum_url;
          if (!itemUrl) continue;
          const artUrl = item.art_id ? `https://f4.bcbits.com/img/a${item.art_id}_10.jpg` : '';
          const rawId = `${item.type || 'album'}-${item.id}`;
          const itemArtist = item.band_name || item.artist_name || item.artist || artistName;
          addItem(itemUrl, rawId, item.title, artUrl, itemArtist);
        }
      }
    } catch (e) {
      debugLog('scanner', 'Failed parsing data-client-items:', e);
    }
  }

  // 5. Fallback: sweep any release links strictly inside ol#music-grid / .music-grid / ul.music-grid if still incomplete,
  // or full-page fallback if 0 items were found
  if (itemsMap.size === 0) {
    const allLinks = Array.from(cleanScanHtml.matchAll(/<a[^>]*href=["']([^"']*(?:\/album\/|\/track\/)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi));
    for (const lMatch of allLinks) {
      const rawHref = lMatch[1];
      const linkBody = lMatch[2];
      const textTitle = cleanHtmlText(linkBody.replace(/<[^>]+>/g, ''));
      addItem(rawHref, undefined, textTitle || 'Release', undefined, artistName);
    }
  }

  return {
    artistName,
    origin,
    artistBioPicUrl,
    items: Array.from(itemsMap.values()),
  };
}
