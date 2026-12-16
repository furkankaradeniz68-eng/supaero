/* =============================================
   supAero Cookie Consent
   Stores choice in localStorage under 'sa-consent'
   Values: 'all' | 'essential'
   GA4 is loaded only after 'all' consent.
   ============================================= */

(function () {
  const STORAGE_KEY = 'sa-consent';
  const GA_ID = 'G-N48RWDGSJ8';

  // Banner text per site language (same codes as js/main.js, default English)
  const TEXTS = {
    en: ['Cookies & Privacy', 'We use essential cookies to run this site and — with your consent — Google Analytics to analyse traffic. This involves transferring data to Google.', 'Privacy Policy', 'Essential only', 'Accept all'],
    de: ['Cookies & Datenschutz', 'Wir verwenden essentielle Cookies für den Betrieb der Seite und — mit Ihrer Zustimmung — Google Analytics zur Analyse des Datenverkehrs. Dabei werden Daten an Google übermittelt.', 'Datenschutzerklärung', 'Nur Essentielle', 'Alle akzeptieren'],
    tr: ['Çerezler ve Gizlilik', 'Sitenin çalışması için zorunlu çerezleri ve — onayınızla — trafik analizi için Google Analytics kullanıyoruz. Bu sırada Google’a veri aktarılır.', 'Gizlilik Politikası', 'Yalnızca zorunlu', 'Tümünü kabul et'],
    ar: ['ملفات تعريف الارتباط والخصوصية', 'نستخدم ملفات تعريف الارتباط الضرورية لتشغيل الموقع، كما نستخدم — بموافقتك — Google Analytics لتحليل حركة الزيارات. ويتم خلال ذلك نقل بيانات إلى Google.', 'سياسة الخصوصية', 'الضرورية فقط', 'قبول الكل'],
    es: ['Cookies y privacidad', 'Utilizamos cookies esenciales para el funcionamiento del sitio y, con su consentimiento, Google Analytics para analizar el tráfico. Para ello se transmiten datos a Google.', 'Política de privacidad', 'Solo esenciales', 'Aceptar todo'],
    it: ['Cookie e privacy', 'Utilizziamo cookie essenziali per il funzionamento del sito e, con il Suo consenso, Google Analytics per analizzare il traffico. In questo caso vengono trasmessi dati a Google.', 'Informativa sulla privacy', 'Solo essenziali', 'Accetta tutti'],
    pt: ['Cookies e privacidade', 'Utilizamos cookies essenciais para o funcionamento do site e, com o seu consentimento, o Google Analytics para analisar o tráfego. Nesse caso, são transmitidos dados à Google.', 'Política de privacidade', 'Apenas essenciais', 'Aceitar todos'],
    zh: ['Cookie 与隐私', '我们使用必要的 Cookie 来运行本网站，并在征得您同意后使用 Google Analytics 分析访问流量。在此过程中，数据会传输给 Google。', '隐私政策', '仅限必要', '全部接受'],
  };

  // ── Load GA4 ────────────────────────────────
  function loadGA() {
    if (!GA_ID) return;
    const s = document.createElement('script');
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    s.async = true;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    function gtag() { dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    gtag('config', GA_ID, { anonymize_ip: true });
  }

  // ── Apply stored choice ──────────────────────
  function applyConsent(choice) {
    localStorage.setItem(STORAGE_KEY, choice);
    if (choice === 'all') loadGA();
  }

  // ── Lock / unlock scroll ─────────────────────
  function lockScroll()   { document.body.classList.add('sa-no-scroll'); }
  function unlockScroll() { document.body.classList.remove('sa-no-scroll'); }

  // ── Build banner HTML ────────────────────────
  function buildBanner() {
    // Overlay — blocks all clicks on page content
    const overlay = document.createElement('div');
    overlay.id = 'sa-cookie-overlay';
    document.body.appendChild(overlay);

    const stored = localStorage.getItem('sa-lang');
    const lang = TEXTS[stored] ? stored : 'en';
    const [title, text, privacy, essential, all] = TEXTS[lang];

    const banner = document.createElement('div');
    banner.id = 'sa-cookie-banner';
    banner.lang = lang;
    if (lang === 'ar') banner.dir = 'rtl';
    banner.innerHTML = `
      <div class="sa-cookie-inner">
        <div class="sa-cookie-text">
          <strong>${title}</strong>
          <p>${text}
          <a href="/pages/privacy.html">${privacy}</a></p>
        </div>
        <div class="sa-cookie-actions">
          <button id="sa-cookie-essential" class="sa-btn-secondary">${essential}</button>
          <button id="sa-cookie-all" class="sa-btn-primary">${all}</button>
        </div>
      </div>
    `;
    document.body.appendChild(banner);

    // Lock scroll immediately
    lockScroll();

    // Animate in after a short delay
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        overlay.classList.add('sa-overlay-visible');
        banner.classList.add('sa-cookie-visible');
      });
    });

    document.getElementById('sa-cookie-all').addEventListener('click', () => {
      applyConsent('all');
      hideBanner(banner, overlay);
    });
    document.getElementById('sa-cookie-essential').addEventListener('click', () => {
      applyConsent('essential');
      hideBanner(banner, overlay);
    });
  }

  function hideBanner(banner, overlay) {
    unlockScroll();
    banner.classList.remove('sa-cookie-visible');
    banner.classList.add('sa-cookie-hiding');
    overlay.classList.remove('sa-overlay-visible');
    setTimeout(() => { banner.remove(); overlay.remove(); }, 400);
  }

  // ── Init ─────────────────────────────────────
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'all') {
    loadGA(); // already consented — load silently
  } else if (!stored) {
    // First visit — show banner after DOM ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', buildBanner);
    } else {
      buildBanner();
    }
  }
  // stored === 'essential' → do nothing, no banner needed
})();
