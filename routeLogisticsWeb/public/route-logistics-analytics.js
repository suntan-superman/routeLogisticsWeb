(function installRouteLogisticsAnalytics(window, document) {
  const MEASUREMENT_ID = 'G-V7GTXZ7BVC';
  const CONSENT_KEY = 'route-logistics-analytics-consent-v1';
  const SCRIPT_ID = 'route-logistics-google-tag';
  const ROOT_ID = 'route-logistics-analytics-consent';
  const STYLE_ID = 'route-logistics-analytics-style';
  const APPROVED_HOSTS = new Set(['route-logistics.com', 'www.route-logistics.com']);
  const PUBLIC_ROUTES = new Set([
    '/',
    '/privacy',
    '/terms',
    '/support',
    '/faqs',
    '/testimonials',
    '/success-stories',
    '/articles/what-is-field-service-management-software',
    '/articles/field-service-estimates-how-to-write-a-quote',
    '/articles/reduce-drive-time-between-service-appointments',
    '/articles/reduce-missed-field-service-appointments',
    '/articles/manage-recurring-pest-control-appointments',
    '/articles/how-to-price-a-pest-control-route',
    '/articles/pest-control-profit-per-service-stop',
    '/articles/reduce-unbilled-field-service-work',
    '/articles/reduce-lawn-care-appointment-no-shows',
    '/articles/pest-control-stops-per-technician-per-day',
    '/articles/how-to-switch-pest-control-software',
    '/compare/gorilladesk-alternative',
    '/signup',
  ]);
  const PRIVATE_QUERY_KEYS = new Set([
    'next', 'token', 'code', 'id', 'uid', 'email', 'phone', 'address', 'state', 'key',
    'invite', 'invitation', 'company', 'companyid', 'customer', 'job', 'returnto',
  ]);
  const CTA_LOCATIONS = new Set(['navigation', 'hero', 'workflow', 'final', 'mobile', 'article', 'content']);

  let consent = readConsent();
  let route = { pathname: '', eligible: false };
  let initialized = false;
  let documentPageViewHandled = false;
  let lastPagePath = null;
  let lastPageLocation = null;
  let root = null;
  let dialog = null;
  let analyticsDraft = Boolean(consent && consent.analytics);

  function isApprovedHost() {
    return window.location.protocol === 'https:' && APPROVED_HOSTS.has(window.location.hostname.toLowerCase());
  }

  function normalizePath(pathname) {
    if (typeof pathname !== 'string' || !pathname.startsWith('/')) return null;
    const path = pathname.replace(/\/+$/, '') || '/';
    return /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/i.test(path) ? path : null;
  }

  function readConsent() {
    try {
      const value = JSON.parse(window.localStorage.getItem(CONSENT_KEY) || 'null');
      return value && typeof value.analytics === 'boolean' ? { analytics: value.analytics, advertising: false } : null;
    } catch {
      return null;
    }
  }

  function storeConsent(analytics) {
    const value = { analytics: Boolean(analytics), advertising: false };
    try { window.localStorage.setItem(CONSENT_KEY, JSON.stringify(value)); } catch { /* In-memory preference still applies for this page. */ }
    consent = value;
    return value;
  }

  function sensitiveSearch(search) {
    if (!search) return false;
    const params = new URLSearchParams(search);
    for (const key of params.keys()) if (PRIVATE_QUERY_KEYS.has(key.toLowerCase())) return true;
    if (route.pathname === '/signup') {
      for (const key of params.keys()) {
        if (key.toLowerCase() !== 'intent' && !key.toLowerCase().startsWith('utm_')) return true;
      }
      const intent = params.get('intent');
      if (intent && intent !== 'company') return true;
    }
    return false;
  }

  function pageLocation(pathname) {
    return `${window.location.origin}${pathname}`;
  }

  function safeReferrer() {
    try { return document.referrer ? new URL(document.referrer).origin : ''; } catch { return ''; }
  }

  function pauseCollection(removeCookies = false) {
    window[`ga-disable-${MEASUREMENT_ID}`] = true;
    if (!removeCookies) return;
    const cookies = new Set(['_ga', '_gid', '_gat']);
    String(document.cookie || '').split(';').forEach((cookie) => {
      const name = cookie.split('=', 1)[0].trim();
      if (name.startsWith('_ga_')) cookies.add(name);
    });
    cookies.forEach((name) => {
      document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
      document.cookie = `${name}=; Max-Age=0; path=/; domain=.route-logistics.com; SameSite=Lax`;
    });
  }

  function initializeTag() {
    if (!route.eligible || !consent?.analytics || !isApprovedHost()) return false;
    window[`ga-disable-${MEASUREMENT_ID}`] = false;
    if (initialized && typeof window.gtag === 'function') return true;

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    window.gtag('config', MEASUREMENT_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: pageLocation(route.pathname),
      page_referrer: safeReferrer(),
    });
    if (!document.getElementById(SCRIPT_ID)) {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
      document.head.appendChild(script);
    }
    initialized = true;
    return true;
  }

  function safeEvent(name, parameters = {}) {
    if (!route.eligible || !consent?.analytics || !isApprovedHost() || window[`ga-disable-${MEASUREMENT_ID}`] || typeof window.gtag !== 'function') return false;
    const pageEvents = new Set(['signup_page_view', 'registration_unavailable']);
    if (pageEvents.has(name)) {
      window.gtag('event', name, {
        page_path: route.pathname,
        page_location: pageLocation(route.pathname),
        page_referrer: lastPageLocation || safeReferrer(),
      });
      return true;
    }
    if (name === 'signup_cta_click') {
      const placement = CTA_LOCATIONS.has(parameters.cta_location) ? parameters.cta_location : 'content';
      window.gtag('event', name, {
        page_path: route.pathname,
        page_location: pageLocation(route.pathname),
        page_referrer: lastPageLocation || safeReferrer(),
        cta_location: placement,
      });
      return true;
    }
    if (name === 'demo_cta_click') {
      window.gtag('event', name, {
        page_path: route.pathname,
        page_location: pageLocation(route.pathname),
        cta_location: 'content',
      });
      return true;
    }
    return false;
  }

  function pageView() {
    if (!route.eligible || !consent?.analytics || !initializeTag() || route.pathname === lastPagePath) return;
    lastPagePath = route.pathname;
    const previousLocation = lastPageLocation || safeReferrer();
    window.gtag('set', { page_location: pageLocation(route.pathname) });
    // The approved GA4 stream sends one Enhanced Measurement page view when the tag
    // initializes. React Router changes are not auto-measured in the live stream,
    // so manually send only after this document's initial view.
    if (documentPageViewHandled) {
      window.gtag('event', 'page_view', {
        page_path: route.pathname,
        page_location: pageLocation(route.pathname),
        page_referrer: previousLocation,
      });
    } else {
      documentPageViewHandled = true;
    }
    lastPageLocation = pageLocation(route.pathname);
    if (route.pathname === '/signup') safeEvent('signup_page_view');
  }

  function activateCurrentRoute() {
    if (!route.eligible || !consent?.analytics) return;
    const search = window.location.search;
    if (sensitiveSearch(search)) {
      route.eligible = false;
      lastPagePath = null;
      pauseCollection();
      renderConsent();
      return;
    }
    // The tag receives an explicit query-free page_location; preserve the app's current URL and query behavior.
    pageView();
  }

  function addStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${ROOT_ID}{position:fixed;z-index:2147483000;left:16px;bottom:16px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#f5faf7}
      #${ROOT_ID} *{box-sizing:border-box}
      #${ROOT_ID} [hidden]{display:none!important}
      #${ROOT_ID} button{font:600 13px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer}
      .rl-ga-banner{width:min(620px,calc(100vw - 32px));display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px 22px;align-items:center;padding:18px 20px;border:1px solid #466357;border-radius:12px;background:#061b16;box-shadow:0 14px 42px #00130f55}
      .rl-ga-copy strong{display:block;color:#fff;font-size:14px}.rl-ga-copy p{margin:6px 0 0;color:#c4d6cd;font-size:12px;line-height:1.5}
      .rl-ga-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}.rl-ga-actions button,.rl-ga-dialog button{min-height:42px;padding:9px 13px;border:1px solid #93ad9e;border-radius:6px;background:#102e24;color:#fff}
      .rl-ga-actions .rl-ga-primary,.rl-ga-dialog .rl-ga-primary{border-color:#9cf2c9;background:#9cf2c9;color:#06251a}
      .rl-ga-manage{grid-column:1/-1;width:max-content;min-height:28px;padding:2px 0;border:0!important;background:none!important;color:#b8e9d0!important;text-decoration:underline}
      .rl-ga-settings-button{position:fixed;left:12px;bottom:12px;min-height:38px;padding:7px 11px;border:1px solid #98b2a4;border-radius:6px;background:#061b16;color:#fff;box-shadow:0 4px 14px #00130f55}
      .rl-ga-dialog-wrap{position:fixed;inset:0;display:grid;place-items:center;padding:20px;background:#00130fa8}
      .rl-ga-dialog{width:min(460px,100%);padding:23px;border:1px solid #d2ded7;border-radius:12px;background:#fff;color:#10251c;box-shadow:0 18px 58px #00130f55}
      .rl-ga-dialog h2{margin:0;color:#10251c;font-size:21px}.rl-ga-dialog p{margin:10px 0;color:#50645a;font-size:13px;line-height:1.6}
      .rl-ga-dialog label{display:flex;align-items:center;gap:10px;margin:18px 0;color:#20382c;font-size:14px;font-weight:650}.rl-ga-dialog input{width:20px;height:20px;accent-color:#16734f}
      .rl-ga-dialog-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.rl-ga-dialog-actions button{background:#fff;color:#18372b}.rl-ga-dialog-actions .rl-ga-primary{background:#16734f;color:#fff;border-color:#16734f}
      .rl-ga-close{margin-top:12px!important;background:transparent!important;color:#385448!important;border-color:transparent!important;text-decoration:underline}
      #${ROOT_ID} button:focus-visible{outline:3px solid #8edbb5;outline-offset:2px}
      @media(max-width:560px){#${ROOT_ID}{left:8px;bottom:8px}.rl-ga-banner{width:calc(100vw - 16px);grid-template-columns:1fr;padding:15px}.rl-ga-actions{justify-content:flex-start}.rl-ga-manage{grid-column:auto}.rl-ga-settings-button{left:8px;bottom:8px}}
    `;
    document.head.appendChild(style);
  }

  function ensureRoot() {
    if (root) return root;
    addStyles();
    root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = ROOT_ID;
      root.innerHTML = `
        <section class="rl-ga-banner" role="region" aria-label="Analytics privacy choice" data-ga-banner>
          <div class="rl-ga-copy"><strong>Your privacy choices</strong><p>Optional analytics help us understand visits to public Route Logistics pages. Advertising tracking is not enabled.</p></div>
          <div class="rl-ga-actions"><button type="button" data-ga-action="reject">Reject analytics</button><button type="button" class="rl-ga-primary" data-ga-action="accept">Allow analytics</button></div>
          <button type="button" class="rl-ga-manage" data-ga-action="open">Privacy choices</button>
        </section>
        <button type="button" class="rl-ga-settings-button" data-ga-action="open" hidden>Privacy choices</button>
        <div class="rl-ga-dialog-wrap" data-ga-dialog-wrap hidden>
          <section class="rl-ga-dialog" role="dialog" aria-modal="true" aria-labelledby="rl-ga-title" tabindex="-1">
            <h2 id="rl-ga-title">Privacy choices</h2>
            <p>Allow Google Analytics to measure public page visits and selected signup interest. Advertising measurement remains off. Query strings are removed before analytics collection.</p>
            <label><input type="checkbox" data-ga-analytics> Allow analytics</label>
            <div class="rl-ga-dialog-actions"><button type="button" data-ga-action="reject">Reject optional tracking</button><button type="button" class="rl-ga-primary" data-ga-action="save">Save choices</button></div>
            <button type="button" class="rl-ga-close" data-ga-action="close">Close</button>
          </section>
        </div>`;
      document.body.appendChild(root);
      root.addEventListener('click', onConsentClick);
      root.addEventListener('change', onConsentChange);
      document.addEventListener('click', onDocumentClick, true);
      document.addEventListener('submit', onDocumentSubmit, true);
      document.addEventListener('keydown', onDialogKeydown);
    }
    return root;
  }

  function renderConsent() {
    const node = ensureRoot();
    const available = Boolean(route.eligible && isApprovedHost());
    node.hidden = !available;
    if (!available) return;
    const banner = node.querySelector('[data-ga-banner]');
    const settings = node.querySelector('.rl-ga-settings-button');
    if (banner) banner.hidden = consent !== null;
    if (settings) settings.hidden = consent === null;
    const checkbox = node.querySelector('[data-ga-analytics]');
    if (checkbox && !node.querySelector('[data-ga-dialog-wrap]:not([hidden])')) checkbox.checked = Boolean(consent?.analytics);
  }

  function openDialog() {
    const node = ensureRoot();
    const wrap = node.querySelector('[data-ga-dialog-wrap]');
    const dialogNode = node.querySelector('.rl-ga-dialog');
    const checkbox = node.querySelector('[data-ga-analytics]');
    if (!wrap || !dialogNode) return;
    analyticsDraft = Boolean(consent?.analytics);
    if (checkbox) checkbox.checked = analyticsDraft;
    wrap.hidden = false;
    dialog = dialogNode;
    dialog.focus();
  }

  function closeDialog() {
    const wrap = root?.querySelector('[data-ga-dialog-wrap]');
    if (wrap) wrap.hidden = true;
    dialog = null;
  }

  function onConsentClick(event) {
    const button = event.target.closest('[data-ga-action]');
    if (!button) return;
    const action = button.dataset.gaAction;
    if (action === 'accept') chooseConsent(true);
    else if (action === 'reject') chooseConsent(false);
    else if (action === 'open') openDialog();
    else if (action === 'save') chooseConsent(analyticsDraft);
    else if (action === 'close') closeDialog();
  }

  function onConsentChange(event) {
    if (event.target.matches('[data-ga-analytics]')) analyticsDraft = Boolean(event.target.checked);
  }

  function onDialogKeydown(event) {
    if (event.key === 'Escape' && dialog) closeDialog();
  }

  function onDocumentClick(event) {
    if (!route.eligible || !consent?.analytics) return;
    const anchor = event.target.closest('a[href]');
    if (!anchor) return;
    if (route.pathname === '/compare/gorilladesk-alternative' && anchor.matches('[data-demo-cta]')) {
      safeEvent('demo_cta_click');
      return;
    }
    let url;
    try { url = new URL(anchor.href, window.location.origin); } catch { return; }
    if (url.origin !== window.location.origin) return;
    if (url.pathname.replace(/\/+$/, '') !== '/signup') return;
    safeEvent('signup_cta_click', { cta_location: ctaLocation(anchor) });
  }

  function ctaLocation(anchor) {
    if (anchor.closest('.marketing-desktop-actions, .marketing-mobile-menu')) return 'navigation';
    if (anchor.closest('.marketing-hero')) return 'hero';
    if (anchor.closest('.marketing-process-section')) return 'workflow';
    if (anchor.closest('.marketing-final-cta')) return 'final';
    if (anchor.closest('.cta')) return 'article';
    if (anchor.closest('.marketing-home')) return 'content';
    return 'content';
  }

  function onDocumentSubmit() {
    if (route.pathname === '/signup') {
      pauseCollection();
      lastPagePath = null;
    }
  }

  function chooseConsent(analytics) {
    const wasEnabled = Boolean(consent?.analytics);
    storeConsent(analytics);
    closeDialog();
    if (!analytics) {
      pauseCollection(true);
      lastPagePath = null;
    } else {
      if (!wasEnabled) lastPagePath = null;
      activateCurrentRoute();
    }
    renderConsent();
  }

  function getCurrentRouteEligibility(pathname, search, authenticated) {
    const normalized = normalizePath(pathname);
    if (!normalized || !PUBLIC_ROUTES.has(normalized) || authenticated || !isApprovedHost()) return { pathname: normalized || '', eligible: false };
    const oldPath = route.pathname;
    route.pathname = normalized;
    const sensitive = sensitiveSearch(search);
    route.pathname = oldPath;
    return { pathname: normalized, eligible: !sensitive };
  }

  function setRoute(pathname, search = '', options = {}) {
    const next = getCurrentRouteEligibility(pathname, search, Boolean(options.authenticated));
    const changed = next.pathname !== route.pathname;
    route = { ...next, search };
    if (!route.eligible) {
      lastPagePath = null;
      pauseCollection();
      renderConsent();
      return false;
    }
    if (changed || window[`ga-disable-${MEASUREMENT_ID}`]) lastPagePath = null;
    if (consent?.analytics) activateCurrentRoute();
    renderConsent();
    return true;
  }

  function trackEvent(name) {
    if (name !== 'registration_unavailable') return false;
    return safeEvent('registration_unavailable');
  }

  const api = Object.freeze({
    setRoute,
    trackEvent,
    // Used by the consent interface and isolated verification tests.
    setConsent: chooseConsent,
  });
  window.routeLogisticsAnalytics = api;
  window[`ga-disable-${MEASUREMENT_ID}`] = true;

  const manualRouting = document.currentScript?.dataset?.manualRoute === 'true';
  if (!manualRouting) {
    const path = normalizePath(window.location.pathname);
    if (path === '/articles/what-is-field-service-management-software' || path === '/articles/field-service-estimates-how-to-write-a-quote' || path === '/articles/reduce-drive-time-between-service-appointments' || path === '/articles/reduce-missed-field-service-appointments' || path === '/articles/manage-recurring-pest-control-appointments' || path === '/articles/how-to-price-a-pest-control-route' || path === '/articles/pest-control-profit-per-service-stop' || path === '/articles/reduce-unbilled-field-service-work' || path === '/articles/reduce-lawn-care-appointment-no-shows' || path === '/articles/pest-control-stops-per-technician-per-day' || path === '/articles/how-to-switch-pest-control-software') setRoute(path, window.location.search, { authenticated: false });
  }
})(window, document);
