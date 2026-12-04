import JSZip from 'jszip';
import jszipMinSource from 'jszip/dist/jszip.min.js?raw';
import { ExtensionFileItem } from '../types/bandcamp';
import { getExtensionIconBuffers } from './iconGenerator';
import { GAS_SCRIPT_TEMPLATE } from './gasTemplate';

const icons = getExtensionIconBuffers();

export const EXTENSION_FILES: ExtensionFileItem[] = [
  {
    name: 'jszip.min.js',
    path: 'jszip.min.js',
    language: 'javascript',
    description: 'JSZip library for client-side companion info ZIP packaging.',
    content: jszipMinSource,
  },
  {
    name: 'core.js',
    path: 'core.js',
    language: 'javascript',
    description: 'Unified Bandcamp core engine (parsing, statdownload polling, and naming schema).',
    content: '// Compiled from src/services/bandcampCore.ts',
  },
  {
    name: 'manifest.json',
    path: 'manifest.json',
    language: 'json',
    description: 'Manifest V3 configuration with host permissions for Bandcamp, bcbits, and Google Apps Script webhooks.',
    content: `{
  "manifest_version": 3,
  "name": "Bandcamp Free & NYP Bulk Downloader",
  "version": "2.0.0",
  "description": "Bulk download Bandcamp discographies: true lossless studio FLAC, companion (info).zip with untruncated info.txt, cover.jpg, artist.jpg, photos/, and lyrics, Gmail watchdog, and anti-captcha pacing.",
  "permissions": [
    "activeTab",
    "downloads",
    "storage",
    "unlimitedStorage",
    "scripting",
    "declarativeNetRequestWithHostAccess"
  ],
  "host_permissions": [
    "*://*.bandcamp.com/*",
    "*://*.bcbits.com/*",
    "*://script.google.com/*",
    "*://script.googleusercontent.com/*"
  ],
  "action": {
    "default_popup": "popup.html",
    "default_title": "Bandcamp Bulk Downloader",
    "default_icon": {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    }
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "background": {
    "service_worker": "background.js"
  },
  "options_ui": {
    "page": "options.html",
    "open_in_tab": true
  },
  "content_scripts": [
    {
      "matches": [
        "*://*.bandcamp.com/*",
        "*://bandcamp.com/*"
      ],
      "js": ["core.js", "content.js"],
      "run_at": "document_idle"
    }
  ]
}`
  },
  {
    name: 'background.js',
    path: 'background.js',
    language: 'javascript',
    description: 'Background Service Worker handling CORS-free fetching, token dispatch, statdownload resolution, GAS watchdog queries, and Chrome downloads.',
    content: `// Bandcamp Bulk Downloader - Unified Background Service Worker (Manifest V3)
importScripts('core.js');

// NOTE: Intentionally does NOT register chrome.downloads.onDeterminingFilename.
// Registering onDeterminingFilename in an MV3 Service Worker causes Chromium IPC races
// ("Download must be in progress" / "Invalid downloadId") and collides with 3P download managers (e.g. Chrono).
// Instead, we inject real HTTP Content-Disposition headers on both:
//   1. Bandcamp HTTP audio downloads via declarativeNetRequest session rules (SET_DNR_DOWNLOAD_FILENAME)
//   2. Client-generated Blobs (companion info.zip) via Service Worker /__bc_dl__/ virtual HTTP responses
// so Chrome's default Download Manager and third-party managers receive the exact filename natively.

const DNR_DOWNLOAD_RULE_ID = 94001;
const VIRTUAL_DL_DB_NAME = 'bc-virtual-dl-db';
const VIRTUAL_DL_STORE_NAME = 'entries';

function buildContentDispositionHeader(filename) {
  const safeName = String(filename || 'download.zip').replace(/[\\r\\n]+/g, ' ').trim() || 'download.zip';
  const asciiFallback = safeName
    .replace(/[^\\x20-\\x7E]/g, '_')
    .replace(/["\\\\;]/g, '_')
    .trim() || 'download.zip';
  const utf8Encoded = encodeURIComponent(safeName).replace(/['()*]/g, (c) =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
  return 'attachment; filename="' + asciiFallback + '"; filename*=UTF-8\\'\\'' + utf8Encoded;
}

function readVirtualDownloadEntry(pathKey) {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(VIRTUAL_DL_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIRTUAL_DL_STORE_NAME)) {
          db.createObjectStore(VIRTUAL_DL_STORE_NAME, { keyPath: 'path' });
        }
      };
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains(VIRTUAL_DL_STORE_NAME)) {
            db.close();
            resolve(null);
            return;
          }
          const tx = db.transaction(VIRTUAL_DL_STORE_NAME, 'readonly');
          const store = tx.objectStore(VIRTUAL_DL_STORE_NAME);
          const getReq = store.get(pathKey);
          getReq.onerror = () => {
            try { db.close(); } catch (e) {}
            reject(getReq.error || new Error('IndexedDB get failed'));
          };
          getReq.onsuccess = () => {
            const val = getReq.result || null;
            try { db.close(); } catch (e) {}
            resolve(val);
          };
        } catch (err) {
          try { db.close(); } catch (e) {}
          reject(err);
        }
      };
    } catch (err) {
      reject(err);
    }
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      await self.clients.claim();
    } catch (e) {}
    try {
      indexedDB.deleteDatabase(VIRTUAL_DL_DB_NAME);
    } catch (e) {}
  })());
});

// Serve client-generated Blobs (e.g. companion info.zip) from IndexedDB via genuine HTTP 200
// responses with Content-Disposition: attachment headers so Chrome's default Download Manager
// and third-party managers (e.g. Chrono) receive the exact suggested filename natively.
self.addEventListener('fetch', (event) => {
  try {
    const reqUrl = new URL(event.request.url);
    if (!reqUrl.pathname.startsWith('/__bc_dl__/')) return;

    event.respondWith((async () => {
      try {
        const entry = await readVirtualDownloadEntry(reqUrl.pathname);
        if (!entry || !entry.data) {
          return new Response('Virtual download entry expired or not found.', {
            status: 404,
            headers: { 'Content-Type': 'text/plain' },
          });
        }
        const fallbackName = decodeURIComponent(reqUrl.pathname.split('/').pop() || 'download.zip');
        const headers = new Headers({
          'Content-Type': entry.contentType || 'application/zip',
          'Content-Disposition': entry.contentDisposition || buildContentDispositionHeader(fallbackName),
          'Content-Length': String(entry.size != null ? entry.size : entry.data.byteLength || 0),
          'Cache-Control': 'no-store',
        });
        if (event.request.method === 'HEAD') {
          return new Response(null, {
            status: 200,
            statusText: 'OK',
            headers,
          });
        }
        return new Response(entry.data, {
          status: 200,
          statusText: 'OK',
          headers,
        });
      } catch (err) {
        return new Response('Virtual download error: ' + (err && err.message ? err.message : String(err)), {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        });
      }
    })());
  } catch (e) {}
});


chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get([
    'defaultFormat',
    'createCompanionInfoZip',
    'fallbackEmail',
    'namingSchema',
    'gasWebhookUrl',
    'gasSecret',
    'pacingBaseDelaySeconds',
    'pacingJitterPercent',
    'cooldownBatchInterval',
    'cooldownDurationSeconds'
  ], (res) => {
    const updates = {};
    if (!res.defaultFormat) updates.defaultFormat = 'flac';
    if (res.createCompanionInfoZip === undefined) updates.createCompanionInfoZip = true;
    if (!res.namingSchema) updates.namingSchema = '%artist% - %date% - %album%[%title%.%format%]';
    if (res.pacingBaseDelaySeconds === undefined) updates.pacingBaseDelaySeconds = 2.5;
    if (res.pacingJitterPercent === undefined) updates.pacingJitterPercent = 40;
    if (res.cooldownBatchInterval === undefined) updates.cooldownBatchInterval = 5;
    if (res.cooldownDurationSeconds === undefined) updates.cooldownDurationSeconds = 12;

    if (Object.keys(updates).length > 0) {
      chrome.storage.local.set(updates);
    }
  });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // 1. Discover full catalog (CORS-free in background worker)
  if (request.action === 'DISCOVER_CATALOG') {
    (async () => {
      try {
        const { url } = request;
        let targetUrl = typeof cleanBandcampUrl === 'function' ? cleanBandcampUrl(url) : url;
        const parsedUrl = new URL(targetUrl);
        const origin = parsedUrl.origin;
        const isTrackOrAlbumPage = parsedUrl.pathname.startsWith('/track/') || parsedUrl.pathname.startsWith('/album/');

        if (!isTrackOrAlbumPage && !targetUrl.includes('/music')) {
          while (targetUrl.endsWith('/')) targetUrl = targetUrl.slice(0, -1);
          targetUrl += '/music';
        }

        const res = await fetch(targetUrl, {
          credentials: 'include',
          headers: {
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*'
          }
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const html = await res.text();

        const catalog = typeof discoverCatalogItemsFromHtml === 'function'
          ? discoverCatalogItemsFromHtml(html, targetUrl)
          : { artistName: parsedUrl.hostname.split('.')[0], origin, items: [] };

        sendResponse({
          success: true,
          ...catalog
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  async function fetchWithRetry(targetUrl, options, maxRetries = 3) {
    let lastErr;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(targetUrl, options);
        if ((res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
          const retryAfter = parseInt(res.headers.get('retry-after') || '0', 10);
          const delayMs = retryAfter > 0 ? Math.min(retryAfter * 1000, 10000) : (1500 * (attempt + 1));
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        return res;
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
      }
    }
    throw lastErr || new Error('Network request failed');
  }

  // 2. Inspect single release subpage (with automatic HTTP 429/5xx backoff retry)
  if (request.action === 'INSPECT_RELEASE') {
    (async () => {
      try {
        const origin = request.origin || '';
        const artistName = request.artistName || '';
        const item = request.item || {};
        const globalBioUrl = request.globalBioUrl || '';
        if (!item.url) {
          throw new Error('Missing release URL in item');
        }
        const res = await fetchWithRetry(item.url, {
          credentials: 'include',
          headers: {
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*'
          }
        }, 3);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const subHtml = await res.text();
        const tralbum = typeof extractBandcampTralbum === 'function' ? extractBandcampTralbum(subHtml) : null;
        const releaseUrl = res.url || item.url;
        const releaseOrigin = typeof resolveReleaseOrigin === 'function'
          ? resolveReleaseOrigin(subHtml, tralbum, releaseUrl, origin)
          : (() => {
              try { return new URL(releaseUrl).origin; } catch (e) { return origin; }
            })();
        let parsed = typeof parseReleasePageData === 'function'
          ? parseReleasePageData(subHtml, tralbum, item, releaseOrigin, artistName, globalBioUrl)
          : {
              releaseTitle: item.title || 'Release',
              artist: artistName,
              artUrl: item.artUrl || '',
              artistBioPicUrl: globalBioUrl,
              allImages: [],
              isFree: true,
              isNyp: false,
              isPurchased: false,
              isPaid: false,
              isNoDigital: false,
              badgeType: 'free',
              minPrice: 0,
              priceFormatted: 'Free',
              requireEmail: false,
              freeDlPage: null,
              trackListFormatted: [item.title || 'Track 1'],
              audioStreams: [],
              aboutText: '',
              creditsText: '',
              infoText: '',
              tagsMatches: []
            };

        let trackDigitalMode = false;
        let downloadableTracks = undefined;
        if (
          (parsed.badgeType === 'no_digital' || parsed.badgeType === 'listen_only') &&
          (item.type === 'album' || String(item.url || '').includes('/album/')) &&
          typeof inspectAlbumTracksFallback === 'function'
        ) {
          const trackFallback = await inspectAlbumTracksFallback({
            subHtml,
            tralbum,
            origin: releaseOrigin,
            releaseUrl,
            artistName,
            globalBioUrl,
            fetchHtml: async (trackUrl) => {
              try {
                const trRes = await fetchWithRetry(trackUrl, {
                  credentials: 'include',
                  headers: { 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*' }
                }, 2);
                return trRes && trRes.ok ? await trRes.text() : null;
              } catch (e) {
                return null;
              }
            }
          });
          if (trackFallback && trackFallback.hasDownloadableTracks) {
            trackDigitalMode = true;
            downloadableTracks = trackFallback.tracks;
            parsed = {
              ...parsed,
              badgeType: trackFallback.badgeType,
              isFree: trackFallback.isFree,
              isNyp: trackFallback.isNyp,
              isPaid: trackFallback.isPaid,
              isPurchased: trackFallback.isPurchased,
              isNoDigital: trackFallback.isNoDigital,
              requireEmail: trackFallback.requireEmail,
              minPrice: trackFallback.minPrice,
              priceFormatted: trackFallback.priceFormatted,
            };
          }
        }

        sendResponse({
          success: true,
          release: {
            id: item.id,
            itemId: tralbum?.current?.id || item.itemId || 0,
            itemType: item.type || 'album',
            title: parsed.releaseTitle,
            artist: parsed.artist,
            artistUrl: releaseOrigin,
            url: item.url,
            artUrl: parsed.artUrl,
            artistBioPicUrl: parsed.artistBioPicUrl,
            extraImages: parsed.allImages,
            extraPhotos: parsed.extraPhotos,
            isPreorder: parsed.isPreorder,
            isNoDigital: parsed.isNoDigital,
            releaseDate: parsed.humanDate,
            isoDate: parsed.dotDate,
            isFree: parsed.isFree,
            isNameYourPrice: parsed.isNyp,
            isPurchased: parsed.isPurchased,
            isPaid: parsed.isPaid,
            badgeType: parsed.badgeType,
            minPrice: parsed.minPrice,
            currency: tralbum?.current?.currency || 'EUR',
            priceFormatted: parsed.priceFormatted,
            requiresEmail: parsed.requireEmail,
            freeDownloadPageUrl: parsed.freeDlPage || undefined,
            collectionUrl: parsed.collectionUrl || undefined,
            trackCount: parsed.trackListFormatted.length,
            trackList: parsed.trackListFormatted,
            audioStreams: parsed.audioStreams,
            aboutText: parsed.aboutText,
            creditsText: parsed.creditsText,
            infoText: parsed.infoText,
            tags: parsed.tagsMatches,
            audioQuality: parsed.audioQuality,
            isHiRes: parsed.isHiRes,
            trackDigitalMode,
            downloadableTracks,
            selected: parsed.badgeType !== 'paid' && parsed.badgeType !== 'preorder' && parsed.badgeType !== 'no_digital' && parsed.badgeType !== 'listen_only',
          }
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  // Collection lookup helper & cache for "Own" (purchased) releases
  let cachedBandcampFan = { collectionUrl: '', fanId: 0 };

  async function resolveOwnedCollectionDownload(params) {
    const { albumUrl, itemId, title, artist, collectionUrl } = params || {};
    let effectiveCollectionUrl = collectionUrl || cachedBandcampFan.collectionUrl || '';
    let resolvedItemId = itemId ? Number(itemId) : 0;
    let resolvedTitle = title || '';
    let resolvedArtist = artist || '';

    // 1. If we don't know the user's collection URL (bandcamp.com/<user_id>), extract it from albumUrl ("you-own-this-link") or bandcamp.com
    if (!effectiveCollectionUrl && albumUrl) {
      try {
        const albumRes = await fetch(albumUrl, {
          credentials: 'include',
          headers: { 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*' }
        });
        if (albumRes.ok) {
          const albumHtml = await albumRes.text();
          if (typeof extractCollectionUrlFromHtml === 'function') {
            effectiveCollectionUrl = extractCollectionUrlFromHtml(albumHtml) || '';
          }
          if (!resolvedItemId && typeof extractBandcampTralbum === 'function') {
            const tr = extractBandcampTralbum(albumHtml);
            if (tr?.current?.id) resolvedItemId = Number(tr.current.id);
            if (!resolvedTitle && tr?.current?.title) resolvedTitle = String(tr.current.title);
            if (!resolvedArtist && tr?.artist) resolvedArtist = String(tr.artist);
          }
        }
      } catch (e) {}
    }

    if (!effectiveCollectionUrl) {
      try {
        const homeRes = await fetch('https://bandcamp.com', {
          credentials: 'include',
          headers: { 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*' }
        });
        if (homeRes.ok) {
          const homeHtml = await homeRes.text();
          if (typeof extractCollectionUrlFromHtml === 'function') {
            effectiveCollectionUrl = extractCollectionUrlFromHtml(homeHtml) || '';
          }
        }
      } catch (e) {}
    }

    if (!effectiveCollectionUrl) {
      return {
        found: false,
        error: 'Could not determine logged-in Bandcamp user collection URL. Make sure you are signed in on bandcamp.com.'
      };
    }

    cachedBandcampFan.collectionUrl = effectiveCollectionUrl;
    const target = { itemId: resolvedItemId, title: resolvedTitle, url: albumUrl, artist: resolvedArtist };

    // 2. Fetch collection page to obtain fan_id and check initial cached items / DOM redownload links
    let fanId = cachedBandcampFan.collectionUrl === effectiveCollectionUrl ? cachedBandcampFan.fanId : 0;
    try {
      const colRes = await fetch(effectiveCollectionUrl, {
        credentials: 'include',
        headers: { 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*' }
      });
      if (colRes.ok) {
        const colHtml = await colRes.text();
        if (typeof extractPagedataBlob === 'function') {
          const blob = extractPagedataBlob(colHtml);
          if (blob) {
            const detectedFanId = Number(blob?.fan_data?.fan_id || blob?.current_fan?.fan_id || blob?.identities?.fan?.id || 0);
            if (detectedFanId) {
              fanId = detectedFanId;
              cachedBandcampFan.fanId = fanId;
            }
            const colItems = Object.values(blob?.item_cache?.collection || {});
            const hiddenItems = Object.values(blob?.item_cache?.hidden || {});
            if (typeof matchCollectionDownloadUrl === 'function') {
              const directHit =
                matchCollectionDownloadUrl(colItems, blob?.collection_data?.redownload_urls, target) ||
                matchCollectionDownloadUrl(hiddenItems, blob?.hidden_data?.redownload_urls || blob?.collection_data?.redownload_urls, target);
              if (directHit) {
                return { found: true, downloadPageUrl: directHit, source: 'collection_cache', collectionUrl: effectiveCollectionUrl };
              }
            }
          }
        }
        if (typeof matchCollectionDownloadUrlFromHtml === 'function') {
          const htmlHit = matchCollectionDownloadUrlFromHtml(colHtml, target);
          if (htmlHit) {
            return { found: true, downloadPageUrl: htmlHit, source: 'collection_html', collectionUrl: effectiveCollectionUrl };
          }
        }
      }
    } catch (e) {}

    if (!fanId) {
      return {
        found: false,
        collectionUrl: effectiveCollectionUrl,
        error: 'Could not read fan_id from collection page. Ensure you are logged into bandcamp.com in this browser.'
      };
    }

    // 3. Query Bandcamp collection search API (same endpoint behind <input class="search-box" placeholder="search your collection...">)
    const searchCandidates = [];
    if (resolvedTitle) {
      const trimmed = resolvedTitle.trim();
      if (trimmed) searchCandidates.push(trimmed);
      const noParens = trimmed.replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (noParens && noParens !== trimmed) searchCandidates.push(noParens);
    }
    if (resolvedArtist && resolvedArtist.trim() && !searchCandidates.includes(resolvedArtist.trim())) {
      searchCandidates.push(resolvedArtist.trim());
    }

    for (const searchKey of searchCandidates) {
      try {
        const searchRes = await fetch('https://bandcamp.com/api/fancollection/1/search_items', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json, text/javascript, */*; q=0.01',
            'X-Requested-With': 'XMLHttpRequest'
          },
          body: JSON.stringify({
            fan_id: fanId,
            search_key: searchKey,
            search_type: 'collection'
          })
        });
        if (!searchRes.ok) continue;
        const searchJson = await searchRes.json();
        const items = Array.isArray(searchJson?.tralbums) ? searchJson.tralbums : [];
        if (typeof matchCollectionDownloadUrl === 'function') {
          const hit = matchCollectionDownloadUrl(items, searchJson?.redownload_urls, target);
          if (hit) {
            return { found: true, downloadPageUrl: hit, source: 'collection_search', collectionUrl: effectiveCollectionUrl };
          }
        }
      } catch (e) {}
    }

    return {
      found: false,
      collectionUrl: effectiveCollectionUrl,
      error: 'Item not matched in collection redownload links.'
    };
  }

  // 3a. Search Bandcamp user collection for purchased "Own" release download link
  if (request.action === 'FIND_COLLECTION_DOWNLOAD') {
    (async () => {
      try {
        const result = await resolveOwnedCollectionDownload(request);
        sendResponse({ success: Boolean(result.found), ...result });
      } catch (err) {
        sendResponse({ success: false, found: false, error: err.message });
      }
    })();
    return true;
  }

  // 3. Resolve download link via statdownload / popplers CDN
  if (request.action === 'RESOLVE_DOWNLOAD') {
    (async () => {
      try {
        const { downloadPageUrl, format, albumUrl, release } = request;
        let effectivePageUrl = downloadPageUrl || release?.freeDownloadPageUrl;
        const isOwned = Boolean(release?.isPurchased || release?.badgeType === 'own');
        const isEmailWalled = !isOwned && Boolean(
          release?.requiresEmail ||
          release?.badgeType === 'email' ||
          release?.isNameYourPrice
        );

        // Never use a raw fsig= temporary download page for email-walled releases (requires real email delivery)
        if (effectivePageUrl && isEmailWalled && !effectivePageUrl.includes('from=email') && !effectivePageUrl.includes('payment_id=')) {
          effectivePageUrl = undefined;
        }

        // If no downloadPageUrl and this is an Own (purchased) release, search user collection first
        if (!effectivePageUrl && isOwned) {
          try {
            const colResult = await resolveOwnedCollectionDownload({
              albumUrl: albumUrl || release?.url,
              itemId: request.itemId || release?.itemId,
              title: release?.title,
              artist: release?.artist,
              collectionUrl: release?.collectionUrl,
            });
            if (colResult?.found && colResult.downloadPageUrl) {
              effectivePageUrl = colResult.downloadPageUrl;
            }
          } catch (colErr) {}
        }

        // If no downloadPageUrl but albumUrl is present, fetch album page to see if freeDownloadPage is available (only for direct free releases)
        if (!effectivePageUrl && albumUrl && !isEmailWalled && !isOwned) {
          try {
            const pageRes = await fetch(albumUrl, {
              credentials: 'include',
              headers: {
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*'
              }
            });
            if (pageRes.ok) {
              const pageHtml = await pageRes.text();
              const tralbum = typeof extractBandcampTralbum === 'function' ? extractBandcampTralbum(pageHtml) : null;
              if (tralbum && tralbum.freeDownloadPage) {
                effectivePageUrl = tralbum.freeDownloadPage;
              }
            }
          } catch (pageErr) {}
        }

        const expectedItemId = request.expectedItemId || request.itemId || release?.itemId || '';

        if (effectivePageUrl) {
          let resolved = await resolveBandcampDownload(effectivePageUrl, format || 'flac', expectedItemId);
          // If cached freeDownloadPageUrl failed/expired and this is a direct free release, re-fetch albumUrl for a fresh token
          if ((!resolved || !resolved.success) && !isEmailWalled && !isOwned && albumUrl) {
            try {
              const freshRes = await fetch(albumUrl, {
                credentials: 'include',
                headers: {
                  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*'
                }
              });
              if (freshRes.ok) {
                const freshHtml = await freshRes.text();
                const freshTralbum = typeof extractBandcampTralbum === 'function' ? extractBandcampTralbum(freshHtml) : null;
                if (freshTralbum && freshTralbum.freeDownloadPage && freshTralbum.freeDownloadPage !== effectivePageUrl) {
                  resolved = await resolveBandcampDownload(freshTralbum.freeDownloadPage, format || 'flac', expectedItemId);
                }
              }
            } catch (freshErr) {}
          }
          sendResponse({
            ...resolved,
            infoText: release?.infoText,
            artUrl: release?.artUrl,
            artistBioPicUrl: release?.artistBioPicUrl,
            extraImages: release?.extraImages,
            extraPhotos: release?.extraPhotos,
            audioStreams: release?.audioStreams,
          });
        } else {
          const isPreorder = Boolean(release?.badgeType === 'preorder' || release?.isPreorder);
          const isNoDigital = Boolean(release?.badgeType === 'no_digital' || release?.isNoDigital);
          const isPaid = !isOwned && (isPreorder || isNoDigital || Boolean(release?.badgeType === 'paid' || release?.isPaid));
          sendResponse({
            success: false,
            isPaid,
            isPreorder,
            isNoDigital,
            skipAudio: isPaid,
            message: isNoDigital
              ? 'No digital download available for this release. Packaging companion info ZIP.'
              : (isPreorder
                ? 'Pre-order release: audio master is not yet available prior to official release date. Packaging companion info ZIP.'
                : (isOwned
                  ? 'Owned release: download link not found in Gmail or your Bandcamp collection (verify you are signed in to bandcamp.com).'
                  : (isPaid ? 'Paid release: audio skipped per policy. Packaging companion info ZIP.' : 'Direct download link not yet resolved from mailbox.'))),
            title: release?.title,
            artist: release?.artist,
            artUrl: release?.artUrl,
            artistBioPicUrl: release?.artistBioPicUrl,
            extraImages: release?.extraImages,
            extraPhotos: release?.extraPhotos,
            infoText: release?.infoText,
            audioStreams: release?.audioStreams,
          });
        }
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  // 4. Trigger Bandcamp email dispatch
  if (request.action === 'TRIGGER_EMAIL') {
    (async () => {
      try {
        const { origin, formatId, itemId, itemType, email, itemUrl } = request;
        const targetOrigin = origin || (itemUrl ? new URL(itemUrl).origin : 'https://bandcamp.com');
        const body = new URLSearchParams({
          encoding_name: 'none',
          item_id: String(itemId),
          item_type: itemType || 'album',
          address: email || 'listener@example.com',
          country: 'US',
          postcode: '0'
        });
        const res = await fetch(targetOrigin + '/email_download', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'Accept': 'application/json, text/javascript, */*; q=0.01',
            'X-Requested-With': 'XMLHttpRequest',
            'Origin': targetOrigin,
            'Referer': itemUrl || targetOrigin
          },
          body
        });
        const text = await res.text();
        let data = {};
        try { data = JSON.parse(text); } catch(e) {}
        if (text.includes('Client Challenge')) {
          sendResponse({ success: false, ok: false, error: 'Bandcamp bot challenge triggered on email request' });
          return;
        }
        if (data && data.ok === false) {
          sendResponse({ success: false, ok: false, error: data.error || data.error_message || 'Bandcamp rejected email dispatch', data });
          return;
        }
        sendResponse({ success: true, ok: true, data });
      } catch (err) {
        sendResponse({ success: false, ok: false, error: err.message });
      }
    })();
    return true;
  }

  // 5. Query Google Apps Script Webhook
  if (request.action === 'CHECK_GAS_WEBHOOK') {
    (async () => {
      try {
        const { webhookUrl, secret, releaseId, title, since, hours, days, startDate, timeoutSeconds, timeoutMs } = request;
        const effectiveTimeoutMs = timeoutMs || ((timeoutSeconds || 90) * 1000);
        const url = new URL(webhookUrl);
        url.searchParams.set('secret', secret);
        if (releaseId) url.searchParams.set('id', String(releaseId));
        if (title) url.searchParams.set('title', title);
        if (since) url.searchParams.set('since', String(since));
        if (hours) url.searchParams.set('hours', String(hours));
        if (days) url.searchParams.set('days', String(days));
        if (startDate) url.searchParams.set('startDate', String(startDate));

        const res = await fetch(url.toString(), {
          redirect: 'follow',
          headers: { 'Accept': 'application/json, text/plain, */*' },
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(effectiveTimeoutMs) : undefined
        });
        const text = await res.text();
        if (text.includes('accounts.google.com') || text.includes('ServiceLogin') || text.includes('Google Accounts')) {
          sendResponse({
            found: false,
            error: 'Google Login required: In Google Apps Script, click Deploy -> Manage deployments -> Edit (pencil icon), and set "Who has access" to "Anyone" (currently set to "Only myself").',
            raw: text.slice(0, 300)
          });
          return;
        }
        try {
          const data = JSON.parse(text);
          if (data && data.downloadPageUrl) {
            data.downloadPageUrl = data.downloadPageUrl.replace(/&amp;/g, '&').trim();
          }
          sendResponse({ success: true, ...data });
        } catch(e) {
          sendResponse({ success: false, error: 'Non-JSON response from GAS webhook', raw: text.slice(0, 300) });
        }
      } catch (err) {
        sendResponse({ success: false, error: err && err.message ? err.message : String(err) });
      }
    })();
    return true;
  }

  // 5a. Batch Query Google Apps Script Webhook (POST { secret, since?, items } -> JSON array)
  if (request.action === 'CHECK_GAS_WEBHOOK_BATCH') {
    (async () => {
      try {
        const { webhookUrl, secret, since, items, timeoutSeconds, timeoutMs } = request;
        if (!webhookUrl || !secret) {
          sendResponse({ success: false, results: [], error: 'Missing webhookUrl or secret' });
          return;
        }
        const effectiveTimeoutMs = timeoutMs || ((timeoutSeconds || 90) * 1000);
        const url = new URL(webhookUrl);

        const cleanItems = Array.isArray(items) ? items.map((it) => {
          const obj = {
            title: it.title || '',
            id: it.id !== undefined ? it.id : ''
          };
          if (it.since !== undefined && it.since !== null && Number(it.since) > 0) {
            obj.since = Number(it.since);
          }
          return obj;
        }) : [];

        const payload = {
          secret: String(secret),
          items: cleanItems
        };
        if (since !== undefined && since !== null && Number(since) > 0) {
          payload.since = Number(since);
        }

        const res = await fetch(url.toString(), {
          method: 'POST',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
            'Accept': 'application/json, text/plain, */*'
          },
          body: JSON.stringify(payload),
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(effectiveTimeoutMs) : undefined
        });
        const text = await res.text();
        if (text.includes('accounts.google.com') || text.includes('ServiceLogin') || text.includes('Google Accounts')) {
          sendResponse({
            success: false,
            results: [],
            error: 'Google Login required: In Google Apps Script, click Deploy -> Manage deployments -> Edit (pencil icon), and set "Who has access" to "Anyone" (currently set to "Only myself").',
            raw: text.slice(0, 300)
          });
          return;
        }
        if (text.includes('Script function not found: doPost')) {
          sendResponse({
            success: false,
            results: [],
            error: 'Google Apps Script deployment is missing doPost(). Please copy the updated Code.gs from Settings and deploy a New version.'
          });
          return;
        }
        try {
          const parsed = JSON.parse(text);
          const rawResults = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.results) ? parsed.results : [parsed]);
          const firstError = rawResults.find((e) => e && e.error)?.error;
          const normalized = rawResults.map((entry) => {
            if (entry && entry.downloadPageUrl) {
              return { ...entry, downloadPageUrl: String(entry.downloadPageUrl).replace(/&amp;/g, '&').trim() };
            }
            return entry;
          });
          sendResponse({
            success: !firstError || normalized.some((e) => e && e.found),
            results: normalized,
            ...(firstError ? { error: firstError } : {})
          });
        } catch (e) {
          sendResponse({ success: false, results: [], error: 'Non-JSON response from GAS batch webhook', raw: text.slice(0, 300) });
        }
      } catch (err) {
        sendResponse({ success: false, results: [], error: err && err.message ? err.message : String(err) });
      }
    })();
    return true;
  }

  // 5b. Test Google Apps Script Webhook connection (POST { secret, test: 'true' })
  if (request.action === 'TEST_GAS_WEBHOOK') {
    (async () => {
      try {
        const { webhookUrl, secret } = request;
        if (!webhookUrl || !secret) {
          sendResponse({ success: false, ok: false, error: 'Missing webhookUrl or secret' });
          return;
        }
        const url = new URL(webhookUrl);

        const res = await fetch(url.toString(), {
          method: 'POST',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
            'Accept': 'application/json, text/plain, */*'
          },
          body: JSON.stringify({ secret: String(secret), test: 'true' }),
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined
        });
        const text = await res.text();
        if (text.includes('accounts.google.com') || text.includes('ServiceLogin') || text.includes('Google Accounts')) {
          sendResponse({
            success: false,
            ok: false,
            error: 'Google Login required: In Google Apps Script, click Deploy -> Manage deployments -> Edit (pencil icon), and set "Who has access" to "Anyone" (currently set to "Only myself").'
          });
          return;
        }
        try {
          const parsed = JSON.parse(text);
          const data = Array.isArray(parsed) ? (parsed[0] || {}) : parsed;
          if (data.test || data.ok || data.success) {
            sendResponse({
              success: true,
              ok: true,
              serverTime: typeof data.serverTime === 'number' ? data.serverTime : undefined,
              message: data.message || 'Connected successfully! Webhook verified.'
            });
          } else if (data.error) {
            sendResponse({ success: false, ok: false, error: data.error });
          } else {
            sendResponse({
              success: true,
              ok: true,
              serverTime: typeof data.serverTime === 'number' ? data.serverTime : undefined,
              message: 'Connected to Webhook!'
            });
          }
        } catch(e) {
          sendResponse({
            success: false,
            ok: false,
            error: 'Non-JSON response from Google Apps Script. Ensure "Who has access" is set to "Anyone" in Web App deployment settings.',
            raw: text.slice(0, 300)
          });
        }
      } catch (err) {
        sendResponse({ success: false, ok: false, error: err && err.message ? err.message : String(err) });
      }
    })();
    return true;
  }

  // 6. Optional declarativeNetRequest Content-Disposition rewrite for giant (>1.4GB) or unfetchable fallback downloads
  if (request.action === 'SET_DNR_DOWNLOAD_FILENAME') {
    (async () => {
      try {
        if (!chrome.declarativeNetRequest || typeof chrome.declarativeNetRequest.updateSessionRules !== 'function') {
          sendResponse({ success: false, error: 'declarativeNetRequest API unavailable' });
          return;
        }
        const rawUrl = String(request.url || '');
        const cleanFilename = String(request.filename || 'download.zip');
        let urlFilter = '*://*.bcbits.com/*';
        try {
          const parsed = new URL(rawUrl);
          urlFilter = '|' + parsed.origin + parsed.pathname;
        } catch (e) {}

        await chrome.declarativeNetRequest.updateSessionRules({
          removeRuleIds: [DNR_DOWNLOAD_RULE_ID],
          addRules: [
            {
              id: DNR_DOWNLOAD_RULE_ID,
              priority: 10,
              action: {
                type: 'modifyHeaders',
                responseHeaders: [
                  {
                    header: 'content-disposition',
                    operation: 'set',
                    value: buildContentDispositionHeader(cleanFilename),
                  },
                ],
              },
              condition: {
                urlFilter,
                resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest', 'other'],
              },
            },
          ],
        });
        sendResponse({ success: true });
      } catch (err) {
        sendResponse({ success: false, error: err && err.message ? err.message : String(err) });
      }
    })();
    return true;
  }

  if (request.action === 'CLEAR_DNR_DOWNLOAD_FILENAME') {
    (async () => {
      try {
        if (chrome.declarativeNetRequest && typeof chrome.declarativeNetRequest.updateSessionRules === 'function') {
          await chrome.declarativeNetRequest.updateSessionRules({
            removeRuleIds: [DNR_DOWNLOAD_RULE_ID],
          });
        }
        sendResponse({ success: true });
      } catch (err) {
        sendResponse({ success: false, error: err && err.message ? err.message : String(err) });
      }
    })();
    return true;
  }

  // 7. Fetch binary image as Data URL (for companion info zip packing without CORS)
  if (request.action === 'FETCH_BINARY_DATA_URL') {
    (async () => {
      try {
        const res = await fetch(request.url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const reader = new FileReader();
        reader.onloadend = () => {
          sendResponse({ success: true, dataUrl: reader.result });
        };
        reader.onerror = () => {
          sendResponse({ success: false, error: 'FileReader error' });
        };
        reader.readAsDataURL(blob);
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  // 8. Open dashboard tab
  if (request.action === 'OPEN_DASHBOARD_TAB') {
    let targetUrl = 'dashboard.html';
    const params = [];
    if (request.url) params.push('url=' + encodeURIComponent(request.url));
    if (request.autostart) params.push('autostart=1');
    if (params.length > 0) targetUrl += '?' + params.join('&');
    chrome.tabs.create({ url: chrome.runtime.getURL(targetUrl) }, (tab) => {
      sendResponse({ success: true, tabId: tab ? tab.id : null });
    });
    return true;
  }
});
`
  },
  {
    name: 'content.js',
    path: 'content.js',
    language: 'javascript',
    description: 'Content script scanning all discography releases with high-res artwork and bio image.',
    content: `// Bandcamp Content Script: Discography & Free Release Scanner

(function() {
  function scanFullDiscography() {
    const isBandcamp = window.location.hostname.endsWith('bandcamp.com');
    if (!isBandcamp) return { error: 'Not on a Bandcamp domain.' };

    if (typeof discoverCatalogItemsFromHtml === 'function') {
      try {
        const result = discoverCatalogItemsFromHtml(document.documentElement.outerHTML, window.location.href);
        return {
          success: true,
          ...result,
          url: window.location.href
        };
      } catch (e) {}
    }

    const artistName = document.querySelector('#band-name-location .title')?.textContent?.trim() ||
                       document.querySelector('meta[property="og:site_name"]')?.content ||
                       window.location.hostname.split('.')[0];

    const bioImg = document.querySelector('#bio-container .bio-pic img') ||
                   document.querySelector('.band-photo') ||
                   document.querySelector('img.photo');
    const artistBioPicUrl = bioImg ? (bioImg.getAttribute('src') || '').replace(/_\\d+\\.jpg/, '_10.jpg') : '';

    const itemsMap = new Map();

    const isDirectRelease = window.location.pathname.startsWith('/album/') || window.location.pathname.startsWith('/track/');
    if (isDirectRelease) {
      const pageTitle = document.querySelector('#name-section .trackTitle, .trackTitle, h2.trackTitle')?.textContent?.trim() || document.title;
      const coverImg = document.querySelector('#tralbumArt img, .tralbumArt img');
      const coverUrl = coverImg ? (coverImg.getAttribute('src') || '').replace(/_\\d+\\.jpg/, '_10.jpg') : '';
      const isAlbum = window.location.pathname.startsWith('/album/');
      const normKey = window.location.pathname.replace(/\\/+$/, '').toLowerCase();
      itemsMap.set(normKey, {
        id: (isAlbum ? 'album-' : 'track-') + normKey.replace('/album/', '').replace('/track/', ''),
        itemId: 0,
        href: window.location.href,
        pageUrl: window.location.pathname,
        title: pageTitle,
        artUrl: coverUrl,
        artist: artistName,
        artistBioPicUrl,
        type: isAlbum ? 'album' : 'track'
      });
      return {
        success: true,
        artist: artistName,
        artistBioPicUrl,
        url: window.location.href,
        items: Array.from(itemsMap.values())
      };
    }

    // 1. Initial rendered <li> items from music-grid (matches any li inside music-grid or music-grid-item)
    const gridItems = document.querySelectorAll('#music-grid li, ol.music-grid li, li.music-grid-item, #featured-item');
    gridItems.forEach((li) => {
      const link = li.querySelector('a[href*="/album/"], a[href*="/track/"]');
      if (!link) return;

      const rawHref = link.getAttribute('href');
      if (!rawHref) return;

      let pathname;
      let hostname;
      let fullHref;
      try {
        const u = new URL(rawHref, window.location.origin);
        pathname = u.pathname;
        hostname = u.hostname.toLowerCase();
        fullHref = u.href;
      } catch {
        return;
      }

      const isAlbum = pathname.startsWith('/album/');
      const isTrack = pathname.startsWith('/track/');
      if (!isAlbum && !isTrack) return;

      const cleanPath = pathname.replace(/\\/+$/, '').toLowerCase();
      const normKey = hostname + cleanPath;
      if (itemsMap.has(normKey)) return;

      const titleEl = li.querySelector('p.title') || li.querySelector('.title');
      let title = 'Untitled';
      let itemArtist = artistName;
      if (titleEl) {
        const artistSpan = titleEl.querySelector('.artist-override, .artist') || li.querySelector('.artist-override, .artist');
        if (artistSpan && artistSpan.textContent.trim()) {
          itemArtist = artistSpan.textContent.trim();
        }
        const clone = titleEl.cloneNode(true);
        clone.querySelectorAll('.artist-override, .artist').forEach((el) => el.remove());
        title = clone.textContent.trim().replace(/\\s+/g, ' ');
      }

      const img = li.querySelector('img');
      const rawSrc = img ? (img.getAttribute('data-original') || img.getAttribute('src') || '') : '';
      const artUrl = rawSrc && !rawSrc.includes('blank.gif') ? rawSrc.replace(/_\\d+\\.jpg/, '_10.jpg') : '';
      const rawId = li.getAttribute('data-item-id') || link.getAttribute('data-item-id') || (isAlbum ? 'album-' : 'track-') + cleanPath.replace('/album/', '').replace('/track/', '');

      itemsMap.set(normKey, {
        id: rawId,
        itemId: parseInt(rawId.replace(/\\D/g, '') || '0', 10),
        href: fullHref,
        pageUrl: pathname,
        title,
        artUrl,
        artist: itemArtist,
        artistBioPicUrl,
        type: isAlbum ? 'album' : 'track'
      });
    });

    // 2. Remaining items from data-client-items on ol#music-grid
    const musicGrid = document.querySelector('ol#music-grid');
    if (musicGrid) {
      const clientData = musicGrid.getAttribute('data-client-items');
      if (clientData) {
        try {
          const clientItems = JSON.parse(clientData);
          clientItems.forEach((item) => {
            const pageUrl = item.page_url || item.url || item.tralbum_url;
            if (!pageUrl) return;
            let parsedClientUrl;
            try {
              parsedClientUrl = new URL(pageUrl, window.location.origin);
            } catch {
              return;
            }
            const pathname = parsedClientUrl.pathname;
            const normKey = parsedClientUrl.hostname.toLowerCase() + pathname.replace(/\\/+$/, '').toLowerCase();
            if (!itemsMap.has(normKey)) {
              const isAlbum = item.type === 'album' || pathname.toLowerCase().startsWith('/album/');
              itemsMap.set(normKey, {
                id: (item.type || 'item') + '-' + item.id,
                itemId: item.id || 0,
                href: parsedClientUrl.href,
                pageUrl: pathname,
                title: item.title,
                artUrl: item.art_id ? ('https://f4.bcbits.com/img/a' + item.art_id + '_10.jpg') : '',
                artist: item.band_name || item.artist_name || item.artist || artistName,
                artistBioPicUrl,
                type: isAlbum ? 'album' : 'track'
              });
            }
          });
        } catch(e) {}
      }
    }

    return {
      success: true,
      artist: artistName,
      artistBioPicUrl,
      url: window.location.href,
      items: Array.from(itemsMap.values())
    };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'SCAN_DISCOGRAPHY') {
      sendResponse(scanFullDiscography());
    }
  });

  // Resilient floating button on Bandcamp pages to open Dedicated Scanner Tab directly
  function injectPageButton() {
    if (window.top !== window.self) return;
    if (document.getElementById('bc-bulk-open-tab-host')) return;

    const rootTarget = document.documentElement;
    if (!rootTarget) {
      setTimeout(injectPageButton, 100);
      return;
    }

    const host = document.createElement('div');
    host.id = 'bc-bulk-open-tab-host';
    host.style.cssText = 'all: initial !important; position: fixed !important; bottom: 20px !important; left: 20px !important; top: auto !important; right: auto !important; z-index: 2147483647 !important; pointer-events: auto !important; display: block !important; width: auto !important; height: auto !important; margin: 0 !important; padding: 0 !important;';

    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = \`
      .bc-dl-btn {
        all: unset !important;
        display: inline-flex !important;
        align-items: center !important;
        gap: 8px !important;
        background: linear-gradient(135deg, #00b4d8 0%, #0096c7 100%) !important;
        color: #0b0f17 !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-size: 13px !important;
        font-weight: 800 !important;
        letter-spacing: 0.3px !important;
        line-height: 1 !important;
        padding: 9px 14px !important;
        border-radius: 9999px !important;
        border: 2px solid #ffffff !important;
        box-shadow: 0 4px 18px rgba(0, 0, 0, 0.6), 0 0 10px rgba(0, 180, 216, 0.4) !important;
        cursor: grab !important;
        user-select: none !important;
        touch-action: none !important;
        transition: transform 0.15s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.15s ease !important;
      }
      .bc-dl-btn:hover {
        transform: scale(1.06) translateY(-1px) !important;
        box-shadow: 0 6px 22px rgba(0, 0, 0, 0.7), 0 0 16px rgba(0, 180, 216, 0.6) !important;
      }
      .bc-dl-btn:active {
        transform: scale(0.97) !important;
        cursor: grabbing !important;
      }
      .bc-icon-svg {
        width: 18px !important;
        height: 18px !important;
        flex-shrink: 0 !important;
      }
    \`;

    const btn = document.createElement('button');
    btn.className = 'bc-dl-btn';
    btn.setAttribute('type', 'button');
    btn.setAttribute('title', 'Open Bandcamp Bulk Downloader Dashboard (drag to reposition)');
    btn.innerHTML = \`
      <svg class="bc-icon-svg" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="128" height="128" rx="26" fill="#0b0f17"/>
        <path d="M26 86 L50 26 H86 L62 86 Z" fill="#00b4d8"/>
        <path d="M68 38 V64 H56 L76 90 L96 64 H84 V38 Z" fill="#ffffff"/>
        <rect x="56" y="96" width="40" height="6" rx="3" fill="#38bdf8"/>
      </svg>
      <span>Downloader</span>
    \`;

    // Restore saved non-overlapping position if user dragged the button previously
    const clampPos = (leftPx, topPx) => {
      const btnWidth = host.offsetWidth || 150;
      const btnHeight = host.offsetHeight || 42;
      const maxX = Math.max(12, window.innerWidth - btnWidth - 12);
      const maxY = Math.max(12, window.innerHeight - btnHeight - 12);
      return {
        left: Math.round(Math.min(Math.max(12, leftPx), maxX)),
        top: Math.round(Math.min(Math.max(12, topPx), maxY)),
      };
    };

    const setHostPosition = (leftPx, topPx) => {
      const clamped = clampPos(leftPx, topPx);
      host.style.setProperty('bottom', 'auto', 'important');
      host.style.setProperty('right', 'auto', 'important');
      host.style.setProperty('left', clamped.left + 'px', 'important');
      host.style.setProperty('top', clamped.top + 'px', 'important');
      return clamped;
    };

    try {
      if (chrome?.storage?.local) {
        chrome.storage.local.get(['bc_floating_btn_pos_v2'], (res) => {
          if (res && res.bc_floating_btn_pos_v2 && typeof res.bc_floating_btn_pos_v2.left === 'number' && typeof res.bc_floating_btn_pos_v2.top === 'number') {
            setHostPosition(res.bc_floating_btn_pos_v2.left, res.bc_floating_btn_pos_v2.top);
          }
        });
      }
    } catch (e) {}

    let isDragging = false;
    let dragMoved = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    const onPointerMove = (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragMoved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        dragMoved = true;
      }
      if (dragMoved) {
        e.preventDefault();
        setHostPosition(origLeft + dx, origTop + dy);
      }
    };

    const finishDrag = () => {
      if (!isDragging) return;
      isDragging = false;
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', finishDrag, true);
      window.removeEventListener('pointercancel', finishDrag, true);
      if (dragMoved) {
        const rect = host.getBoundingClientRect();
        const clamped = setHostPosition(rect.left, rect.top);
        try {
          if (chrome?.storage?.local) {
            chrome.storage.local.set({ bc_floating_btn_pos_v2: clamped });
          }
        } catch (err) {}
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const rect = host.getBoundingClientRect();
      isDragging = true;
      dragMoved = false;
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('pointerup', finishDrag, true);
      window.addEventListener('pointercancel', finishDrag, true);
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragMoved) {
        dragMoved = false;
        return;
      }
      try {
        chrome.runtime.sendMessage({
          action: 'OPEN_DASHBOARD_TAB',
          url: window.location.href,
          autostart: false
        });
      } catch (err) {
        console.warn('[BandcampDL] Failed to open dashboard tab:', err);
      }
    });

    shadow.appendChild(style);
    shadow.appendChild(btn);
    rootTarget.appendChild(host);
    console.log('[BandcampDL] Floating button mounted successfully on', window.location.hostname);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectPageButton);
  } else {
    injectPageButton();
  }
  window.addEventListener('load', injectPageButton);
  setTimeout(injectPageButton, 300);
  setTimeout(injectPageButton, 1200);
  setTimeout(injectPageButton, 3000);

  // Re-inject if page dynamically updates or navigates via SPA
  try {
    const observer = new MutationObserver(() => {
      if (!document.getElementById('bc-bulk-open-tab-host')) {
        injectPageButton();
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: false });
  } catch(e) {}
})();
`
  },
  {
    name: 'popup.html',
    path: 'popup.html',
    language: 'html',
    description: 'Popup launcher with direct full tab redirection to prevent background worker termination.',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Bandcamp Bulk Downloader</title>
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div class="top-header">
    <div class="brand">
      <img src="icons/icon16.png" width="16" height="16" alt="Icon">
      <span>Bandcamp Bulk DL</span>
    </div>
    <div class="header-actions">
      <a href="options.html" target="_blank" class="opt-btn" title="Settings">⚙️ Settings</a>
    </div>
  </div>

  <div class="card-box">
    <div class="site-header">
      <span class="site-title" id="siteTitle">Detecting active page...</span>
      <span class="session-badge" id="sessionBadge">Checking</span>
    </div>
    <p class="desc" id="statusDesc">Connect to any Bandcamp catalog to scan releases, negotiate FLAC/320, and download paired studio audio & companion (info).zip.</p>

    <div class="actions">
      <button id="btnOpenDashboard" class="btn primary">
        ↗ Open Download Dashboard
      </button>
      <button id="btnQuickResume" class="btn resume" style="display:none;">
        ▶ Resume Download in Download Dashboard
      </button>
    </div>
  </div>

  <div class="footer-info">
    <span>Downloads run in a dedicated full tab to ensure worker and file streams stay alive.</span>
  </div>

  <script src="popup.js"></script>
</body>
</html>
`
  },
  {
    name: 'popup.css',
    path: 'popup.css',
    language: 'css',
    description: 'Popup launcher styling.',
    content: `* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 340px;
  background: #0b0f17;
  color: #f1f5f9;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  padding: 14px;
}
.top-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  color: #00b4d8;
  font-size: 14px;
}
.opt-btn {
  color: #94a3b8;
  text-decoration: none;
  font-size: 12px;
  padding: 3px 6px;
  border-radius: 4px;
  background: #1e293b;
}
.opt-btn:hover { color: #fff; background: #334155; }
.card-box {
  background: #111827;
  border: 1px solid #1e293b;
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.site-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.site-title {
  font-weight: 600;
  font-size: 13px;
  color: #fff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
}
.session-badge {
  font-size: 10px;
  font-family: monospace;
  padding: 2px 6px;
  border-radius: 4px;
  background: #1e293b;
  color: #94a3b8;
}
.session-badge.ready { background: #064e3b; color: #6ee7b7; }
.session-badge.resume { background: #0284c7; color: #bae6fd; }
.desc {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.4;
}
.actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}
.btn {
  width: 100%;
  padding: 10px;
  border-radius: 6px;
  border: none;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
  transition: opacity 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.btn.primary { background: #00b4d8; color: #0b0f17; }
.btn.resume { background: #10b981; color: #0b0f17; }
.btn:hover { opacity: 0.9; }
.footer-info {
  margin-top: 10px;
  font-size: 10px;
  color: #64748b;
  text-align: center;
  line-height: 1.3;
}
`
  },
  {
    name: 'popup.js',
    path: 'popup.js',
    language: 'javascript',
    description: 'Popup launcher controller opening full dashboard to preserve downloads.',
    content: `// Bandcamp Bulk Downloader - Popup Script
document.addEventListener('DOMContentLoaded', () => {
  const siteTitle = document.getElementById('siteTitle');
  const sessionBadge = document.getElementById('sessionBadge');
  const statusDesc = document.getElementById('statusDesc');
  const btnOpenDashboard = document.getElementById('btnOpenDashboard');
  const btnQuickResume = document.getElementById('btnQuickResume');

  let activeUrl = 'https://esoctrilihum.bandcamp.com/music';
  let activeHostname = 'esoctrilihum.bandcamp.com';

  function normalizeUrl(raw) {
    if (!raw) return 'https://esoctrilihum.bandcamp.com/music';
    var c = raw.trim();
    if (c.indexOf('url=') !== -1) {
      var m = c.match(/url=([^&]+)/);
      if (m) {
        try { c = decodeURIComponent(m[1]); } catch(e) { c = m[1]; }
      }
    }
    try {
      if (c.indexOf('%3A') !== -1 || c.indexOf('%2F') !== -1) c = decodeURIComponent(c);
    } catch(e) {}
    c = c.replace(new RegExp('(/music)+$', 'i'), '/music');
    while (c.endsWith('/')) c = c.slice(0, -1);
    if (c.indexOf('http://') !== 0 && c.indexOf('https://') !== 0) c = 'https://' + c;
    try {
      var u = new URL(c);
      if (u.hostname.endsWith('.bandcamp.com') && (u.pathname === '' || u.pathname === '/')) {
        c = u.origin + '/music';
      }
    } catch(e) {}
    return c;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (
      tab &&
      tab.url &&
      !tab.url.startsWith('chrome-extension://') &&
      !tab.url.startsWith('moz-extension://') &&
      !tab.url.includes('dashboard.html') &&
      (tab.url.includes('.bandcamp.com') || tab.url.includes('bandcamp.com/'))
    ) {
      activeUrl = normalizeUrl(tab.url);
      try {
        activeHostname = new URL(activeUrl).hostname;
      } catch(e) {}
    }

    siteTitle.textContent = activeHostname;

    const sessionKey = 'bc_session_v2_' + activeHostname.toLowerCase();
    chrome.storage.local.get([sessionKey], (res) => {
      const sess = res && res[sessionKey];
      if (sess && sess.items) {
        const itemIds = Object.keys(sess.items);
        const completed = itemIds.filter(id => sess.items[id].stage === 'completed').length;
        const failed = itemIds.filter(id => sess.items[id].stage === 'failed').length;
        const pending = itemIds.filter(id => sess.items[id].stage === 'pending').length;

        if (completed > 0 && (pending > 0 || failed > 0)) {
          sessionBadge.textContent = 'Can Resume';
          sessionBadge.className = 'session-badge resume';
          statusDesc.textContent = 'Session active: ' + completed + ' completed, ' + (pending + failed) + ' remaining (' + failed + ' failed). Click Resume to continue without re-downloading finished releases.';
          btnQuickResume.style.display = 'block';
          btnQuickResume.textContent = '▶ Resume Download (' + (pending + failed) + ' remaining)';
        } else {
          sessionBadge.textContent = completed + '/' + itemIds.length + ' done';
          sessionBadge.className = 'session-badge ready';
          statusDesc.textContent = 'Catalog cached: ' + itemIds.length + ' releases discovered. Ready to scan and download paired studio audio & companion info ZIPs.';
        }
      } else {
        sessionBadge.textContent = 'New Site';
        statusDesc.textContent = 'Ready to discover releases and download lossless FLAC with untruncated info.txt, artwork, photos, and lyrics.';
      }
    });
  });

  function openDedicatedTab(autostart) {
    let targetUrl = 'dashboard.html';
    const params = [];
    const clean = normalizeUrl(activeUrl);
    if (clean) params.push('url=' + encodeURIComponent(clean));
    if (autostart) params.push('autostart=1');
    if (params.length > 0) targetUrl += '?' + params.join('&');

    const fullUrl = chrome.runtime.getURL(targetUrl);
    if (chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: fullUrl }, () => {
        window.close();
      });
    } else {
      chrome.runtime.sendMessage({
        action: 'OPEN_DASHBOARD_TAB',
        url: activeUrl,
        autostart: Boolean(autostart)
      }, () => {
        window.close();
      });
    }
  }

  btnOpenDashboard.addEventListener('click', (e) => {
    e.preventDefault();
    openDedicatedTab(false);
  });

  btnQuickResume.addEventListener('click', (e) => {
    e.preventDefault();
    openDedicatedTab(true);
  });
});
`
  },
  {
    name: 'dashboard.html',
    path: 'dashboard.html',
    language: 'html',
    description: 'Full-page Live Scanner React dashboard mounting the unified discography crawler, multi-site queue, GAS watchdog, and anti-captcha pacing.',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bandcamp Bulk Downloader - Download Dashboard</title>
  <link rel="icon" type="image/svg+xml" href="icons/icon.svg">
  <link rel="icon" type="image/png" href="icons/icon16.png">
  <link rel="stylesheet" href="dashboard.css">
</head>
<body class="bg-[#0b0f17] text-slate-100 min-h-screen">
  <div id="root"></div>
  <script src="dashboard.bundle.js"></script>
</body>
</html>`
  },
  {
    name: 'dashboard.css',
    path: 'dashboard.css',
    language: 'css',
    description: 'Tailwind CSS stylesheet for the Live Scanner React Dashboard.',
    content: `/* Bandcamp Bulk Downloader - Live Scanner Dashboard Stylesheet */
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; background-color: #0b0f17; color: #f1f5f9; min-height: 100vh; }
code, pre, .font-mono { font-family: 'JetBrains Mono', monospace; }
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: #0b0f17; }
::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 3px; }
::-webkit-scrollbar-thumb:hover { background: #334155; }`
  },
  {
    name: 'dashboard.bundle.js',
    path: 'dashboard.bundle.js',
    language: 'javascript',
    description: 'Compiled React 19 Live Scanner Dashboard bundle (built with esbuild and 100% Manifest V3 CSP compliance).',
    content: `// Bandcamp Bulk Downloader - Live Scanner React Dashboard Bundle
// Compiled with esbuild, React 19, Lucide Icons, and Full MV3 CSP Compliance
// (The full standalone production bundle is packaged into the downloaded extension zip)
console.log('Bandcamp Bulk Downloader: Live Scanner React Dashboard initialized.');`
  },
  {
    name: 'options.html',
    path: 'options.html',
    language: 'html',
    description: 'Extension settings interface with GAS watchdog, companion info zip, and anti-captcha pacing.',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Bandcamp Downloader Preferences</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background-color: #0b0f17;
      color: #f1f5f9;
      padding: 40px;
      max-width: 680px;
      margin: 0 auto;
    }
    h2 { color: #00b4d8; margin-bottom: 24px; font-size: 22px; display: flex; align-items: center; gap: 10px; }
    h3 { color: #fbbf24; margin: 24px 0 12px; font-size: 15px; border-top: 1px solid #1e293b; padding-top: 16px; }
    .form-group { margin-bottom: 18px; }
    label { display: block; margin-bottom: 6px; font-weight: 600; font-size: 13px; color: #e2e8f0; }
    p.hint { font-size: 12px; color: #94a3b8; margin-top: 4px; line-height: 1.4; }
    input[type="text"], input[type="email"], input[type="url"], input[type="number"], select {
      width: 100%;
      padding: 9px 12px;
      background: #131c2e;
      border: 1px solid #334155;
      border-radius: 6px;
      color: #fff;
      box-sizing: border-box;
      font-size: 13px;
    }
    .grid-2 { display: grid; grid-cols: 1fr 1fr; gap: 12px; }
    .cb-row { display: flex; align-items: center; gap: 8px; cursor: pointer; }
    .btn {
      background: #00b4d8;
      color: #0b0f17;
      border: none;
      padding: 12px 24px;
      border-radius: 6px;
      font-weight: 700;
      cursor: pointer;
      font-size: 14px;
    }
    .btn.sec { background: #1e293b; color: #fbbf24; border: 1px solid #334155; margin-right: 10px; }
    .btn:hover { opacity: 0.9; }
    .toast {
      margin-top: 14px;
      color: #10b981;
      font-weight: 600;
      display: none;
    }
  </style>
</head>
<body>
  <h2>
    <img src="icons/icon48.png" width="32" height="32" alt="Icon">
    Bandcamp Bulk Downloader Settings
  </h2>

  <div class="form-group">
    <label for="defaultFormat">Default Audio Format</label>
    <select id="defaultFormat">
      <option value="flac" selected>FLAC (Lossless Studio Master - Default)</option>
      <option value="mp3-320">MP3 320kbps (High Quality CBR)</option>
      <option value="mp3-v0">MP3 V0 (High Quality VBR)</option>
      <option value="wav">WAV 16-bit PCM</option>
      <option value="aac-hi">AAC (VBR)</option>
      <option value="alac">ALAC</option>
    </select>
  </div>

  <div class="form-group">
    <label class="cb-row">
      <input type="checkbox" id="createCompanionInfoZip" checked>
      <span>Generate Companion (info).zip Alongside Audio Release</span>
    </label>
    <p class="hint">Creates a paired zip with untruncated info.txt, cover.jpg, artist.jpg (bio_pic), photos/, and .lrc lyrics.</p>
  </div>

  <div class="form-group">
    <label for="namingSchema">File Naming Schema</label>
    <input type="text" id="namingSchema" value="%artist% - %date% - %album%[%title%.%format%]">
    <p class="hint">For whole-album archives, [%title%.%format%] is automatically omitted.</p>
  </div>

  <div class="form-group">
    <label for="fallbackEmail">Auto-fill Fallback Email</label>
    <input type="email" id="fallbackEmail" placeholder="listener@example.com">
    <p class="hint">Sent to Bandcamp when receiving free or NYP download tokens.</p>
  </div>

  <h3>Google Apps Script Email-Walled Watchdog</h3>
  <div class="form-group">
    <label for="gasWebhookUrl">GAS Web App URL</label>
    <input type="url" id="gasWebhookUrl" placeholder="https://script.google.com/macros/s/.../exec">
    <p class="hint">Deployed Web App URL for automatic Gmail search of incoming download links.</p>
  </div>

  <div class="form-group">
    <label for="gasSecret">Secret Password</label>
    <input type="text" id="gasSecret" placeholder="my_secret_key">
  </div>

  <div class="form-group">
    <label for="gasSearchOffsetHours">Mailbox Search Window (Time Offset)</label>
    <select id="gasSearchOffsetHours">
      <option value="1">Last 1 Hour</option>
      <option value="6">Last 6 Hours</option>
      <option value="24">Last 24 Hours (1 Day)</option>
      <option value="72" selected>Last 3 Days (Recommended)</option>
      <option value="168">Last 7 Days (1 Week)</option>
      <option value="720">Last 30 Days (1 Month)</option>
    </select>
    <p class="hint">Searching only recent emails drastically speeds up search and avoids reading unrelated emails.</p>
  </div>

  <h3>Anti-Captcha Pacing & Rate Limits</h3>
  <div style="display:flex; gap:12px;">
    <div class="form-group" style="flex:1;">
      <label for="pacingBaseDelay">Base Delay (seconds)</label>
      <input type="number" step="0.5" id="pacingBaseDelay" value="2.5">
    </div>
    <div class="form-group" style="flex:1;">
      <label for="pacingJitter">Jitter Variation (%)</label>
      <input type="number" id="pacingJitter" value="40">
    </div>
  </div>

  <div style="display:flex; gap:12px;">
    <div class="form-group" style="flex:1;">
      <label for="cooldownBatch">Cool-Down Frequency</label>
      <input type="number" id="cooldownBatch" value="5">
      <p class="hint">Pause every N downloads.</p>
    </div>
    <div class="form-group" style="flex:1;">
      <label for="cooldownDuration">Cool-Down Pause (seconds)</label>
      <input type="number" id="cooldownDuration" value="12">
    </div>
  </div>

  <div style="margin-top:24px;">
    <button id="copyScriptBtn" class="btn sec">Copy Code.gs Script</button>
    <button id="saveBtn" class="btn">Save Preferences</button>
  </div>
  <div id="toast" class="toast">✓ Preferences saved successfully!</div>

  <script src="options.js"></script>
</body>
</html>
`
  },
  {
    name: 'options.js',
    path: 'options.js',
    language: 'javascript',
    description: 'Options page controller handling chrome.storage.sync persistence.',
    content: `(function() {
  'use strict';
  // Bandcamp Bulk Downloader - Options Script
  const GAS_CODE_GS = ${JSON.stringify(GAS_SCRIPT_TEMPLATE)};

  document.addEventListener('DOMContentLoaded', () => {
  const defaultFormat = document.getElementById('defaultFormat');
  const createCompanionInfoZip = document.getElementById('createCompanionInfoZip');
  const namingSchema = document.getElementById('namingSchema');
  const fallbackEmail = document.getElementById('fallbackEmail');
  const gasWebhookUrl = document.getElementById('gasWebhookUrl');
  const gasSecret = document.getElementById('gasSecret');
  const gasSearchOffsetHours = document.getElementById('gasSearchOffsetHours');
  const pacingBaseDelay = document.getElementById('pacingBaseDelay');
  const pacingJitter = document.getElementById('pacingJitter');
  const cooldownBatch = document.getElementById('cooldownBatch');
  const cooldownDuration = document.getElementById('cooldownDuration');
  const copyScriptBtn = document.getElementById('copyScriptBtn');
  const saveBtn = document.getElementById('saveBtn');
  const toast = document.getElementById('toast');

  chrome.storage.local.get([
    'defaultFormat',
    'createCompanionInfoZip',
    'namingSchema',
    'fallbackEmail',
    'gasWebhookUrl',
    'gasSecret',
    'gasSearchOffsetHours',
    'pacingBaseDelay',
    'pacingJitter',
    'cooldownBatch',
    'cooldownDuration'
  ], (data) => {
    if (data.defaultFormat) defaultFormat.value = data.defaultFormat;
    if (data.createCompanionInfoZip !== undefined) createCompanionInfoZip.checked = data.createCompanionInfoZip;
    if (data.namingSchema) namingSchema.value = data.namingSchema;
    if (data.fallbackEmail) fallbackEmail.value = data.fallbackEmail;
    if (data.gasWebhookUrl) gasWebhookUrl.value = data.gasWebhookUrl;
    if (data.gasSecret) gasSecret.value = data.gasSecret;
    if (data.gasSearchOffsetHours) gasSearchOffsetHours.value = String(data.gasSearchOffsetHours);
    if (data.pacingBaseDelay !== undefined) pacingBaseDelay.value = data.pacingBaseDelay;
    if (data.pacingJitter !== undefined) pacingJitter.value = data.pacingJitter;
    if (data.cooldownBatch !== undefined) cooldownBatch.value = data.cooldownBatch;
    if (data.cooldownDuration !== undefined) cooldownDuration.value = data.cooldownDuration;
  });

  copyScriptBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(GAS_CODE_GS);
    toast.textContent = '✓ Copied Code.gs template to clipboard!';
    toast.style.display = 'block';
    setTimeout(() => { toast.style.display = 'none'; }, 3000);
  });

  saveBtn.addEventListener('click', () => {
    chrome.storage.local.set({
      defaultFormat: defaultFormat.value,
      createCompanionInfoZip: createCompanionInfoZip.checked,
      namingSchema: namingSchema.value,
      fallbackEmail: fallbackEmail.value,
      gasWebhookUrl: gasWebhookUrl.value.trim(),
      gasSecret: gasSecret.value.trim(),
      gasSearchOffsetHours: parseInt(gasSearchOffsetHours.value, 10) || 72,
      pacingBaseDelay: parseFloat(pacingBaseDelay.value) || 2.5,
      pacingJitter: parseInt(pacingJitter.value, 10) || 40,
      cooldownBatch: parseInt(cooldownBatch.value, 10) || 5,
      cooldownDuration: parseInt(cooldownDuration.value, 10) || 12
    }, () => {
      toast.textContent = '✓ Preferences saved successfully!';
      toast.style.display = 'block';
      setTimeout(() => { toast.style.display = 'none'; }, 3000);
    });
  });
});
})();
`
  },
  {
    name: 'icons/icon.svg',
    path: 'icons/icon.svg',
    language: 'html',
    description: 'Vector SVG 2x2 Bandcamp bulk download logo.',
    content: icons.iconSvg
  },
  {
    name: 'icons/icon16.png',
    path: 'icons/icon16.png',
    language: 'html',
    description: '16x16 PNG extension icon.',
    content: '',
    binaryBuffer: icons.icon16
  },
  {
    name: 'icons/icon48.png',
    path: 'icons/icon48.png',
    language: 'html',
    description: '48x48 PNG extension icon.',
    content: '',
    binaryBuffer: icons.icon48
  },
  {
    name: 'icons/icon128.png',
    path: 'icons/icon128.png',
    language: 'html',
    description: '128x128 PNG extension icon.',
    content: '',
    binaryBuffer: icons.icon128
  },
  {
    name: 'README.md',
    path: 'README.md',
    language: 'markdown',
    description: 'Complete user guide for loading the unpacked extension into Chrome, Brave, and Edge.',
    content: `# Bandcamp Free & Name-Your-Price Bulk Downloader (Chrome Extension)

A Chrome-compatible browser extension designed to scan Bandcamp artist music catalogs, identify free and pay-what-you-want ($0.00) albums, and bulk download genuine audio paired with companion info archives.

## Key Features
- **Paired Studio Audio & Companion Info ZIP Architecture**:
  - Downloads the studio master audio file or archive (\`Artist - 2026.10.30 - Album.zip\` or \`Artist - 2026.10.30 - Track.flac\`).
  - Automatically pairs it with a companion \`(info).zip\` containing untruncated \`info.txt\` (with complete liner notes from raw \`tralbumData\`), hi-res \`cover.jpg\`, \`artist.jpg\` (from bio_pic), album artwork in \`photos/\`, and synchronized/plain \`*.lrc\` lyrics files.
  - The companion ZIP never includes audio tracks.
- **Idempotent Multi-Site Persistent Queue**:
  - Discography sessions are automatically tracked and namespaced by artist domain (\`bc_session_v2_<hostname>\`).
  - Seamless resume: if a session is interrupted, 1-click **Resume Download** picks up remaining items, auto-retries failed releases, and skips completed items.
- **Email-Walled Watchdog via Google Apps Script (GAS)**:
  - Automates retrieving unique payment/signature signed download links from Bandcamp emails.
  - Checks existing emails before triggering, polls deployed web app every 5s up to 3 minutes, and resolves final studio master downloads.
- **Anti-Captcha Pacing & Cool-Down**:
  - Randomized jitter delay (2.5s ± 1.0s) and configurable cool-down pauses prevent bot detection and 429 rate limits.
- **Dedicated Full Tab Workflow**:
  - Starts and resumes directly inside a dedicated tab (\`dashboard.html\`) to keep the service worker and download streams alive.

## Installation in Google Chrome / Brave / Edge

1. **Download and Extract**:
   - Click **Download Extension (.zip)** from the web companion and extract the folder.
2. **Open Extensions Manager**:
   - In Chrome, open a new tab and enter: \`chrome://extensions\`
   - (In Brave: \`brave://extensions\` | In Edge: \`edge://extensions\`)
3. **Enable Developer Mode**:
   - Toggle the switch in the upper-right corner labeled **"Developer mode"**.
4. **Load the Extension**:
   - Click the button in the top-left labeled **"Load unpacked"**.
   - In the file dialog, select the folder containing \`manifest.json\`.
5. **Pin to Toolbar**:
   - Click the puzzle piece icon in Chrome's top bar and pin **Bandcamp Bulk DL**.
6. **Usage**:
   - Visit an artist page, such as \`https://esoctrilihum.bandcamp.com/music\`
   - Click the extension icon to view cached items or open the full tab scanner!
`
  }
];

export async function createExtensionZip(): Promise<Blob> {
  const zip = new JSZip();
  for (const file of EXTENSION_FILES) {
    if (file.path === 'core.js') {
      try {
        let res = await fetch('/extension-dist/core.js');
        if (!res.ok) {
          res = await fetch('/public/extension-dist/core.js');
        }
        if (res.ok) {
          const txt = await res.text();
          zip.file(file.path, txt);
          continue;
        }
      } catch (e) {}
    }
    if (file.path === 'dashboard.bundle.js') {
      try {
        let res = await fetch('/extension-dist/dashboard.bundle.js');
        if (!res.ok) {
          res = await fetch('/public/extension-dist/dashboard.bundle.js');
        }
        if (res.ok) {
          const txt = await res.text();
          zip.file(file.path, txt);
          continue;
        }
      } catch (e) {}
    }
    if (file.path === 'dashboard.css') {
      try {
        let res = await fetch('/extension-dist/dashboard.css');
        if (!res.ok) {
          res = await fetch('/public/extension-dist/dashboard.css');
        }
        if (res.ok) {
          const txt = await res.text();
          zip.file(file.path, txt);
          continue;
        }
      } catch (e) {}
    }
    if (file.binaryBuffer) {
      zip.file(file.path, file.binaryBuffer);
    } else {
      zip.file(file.path, file.content);
    }
  }
  return await zip.generateAsync({ type: 'blob' });
}

export async function createExtensionZipBuffer(): Promise<Uint8Array> {
  const zip = new JSZip();

  // Load compiled dashboard bundle, core engine, and css if running on Node.js
  let bundleContent = '';
  let cssContent = '';
  let coreContent = '';
  try {
    const fs = await import('fs');
    const path = await import('path');
    const corePath = path.join(process.cwd(), 'public', 'extension-dist', 'core.js');
    const bundlePath = path.join(process.cwd(), 'public', 'extension-dist', 'dashboard.bundle.js');
    const cssPath = path.join(process.cwd(), 'public', 'extension-dist', 'dashboard.css');
    if (fs.existsSync(corePath)) {
      coreContent = fs.readFileSync(corePath, 'utf8');
    }
    if (fs.existsSync(bundlePath)) {
      bundleContent = fs.readFileSync(bundlePath, 'utf8');
    }
    if (fs.existsSync(cssPath)) {
      cssContent = fs.readFileSync(cssPath, 'utf8');
    }
  } catch (e) {}

  for (const file of EXTENSION_FILES) {
    if (file.path === 'core.js' && coreContent) {
      zip.file(file.path, coreContent);
      continue;
    }
    if (file.path === 'dashboard.bundle.js' && bundleContent) {
      zip.file(file.path, bundleContent);
      continue;
    }
    if (file.path === 'dashboard.css' && cssContent) {
      zip.file(file.path, cssContent);
      continue;
    }
    if (file.binaryBuffer) {
      zip.file(file.path, file.binaryBuffer);
    } else {
      zip.file(file.path, file.content);
    }
  }
  return await zip.generateAsync({ type: 'uint8array' });
}
