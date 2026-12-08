import firebaseConfig from '../firebase-applet-config.json';

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function renderAuthPopupHtml(options: {
  targetOrigin: string | null;
  baseUrl: string;
}): string {
  const publicFirebaseConfig = {
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
    appId: firebaseConfig.appId,
  };

  const originWarning = !options.targetOrigin
    ? 'سيتم إظهار رمز الجلسة للنسخ اليدوي لأن رابط المصدر الخارجي غير محدد في بارامتر origin.'
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>تسجيل الدخول — Anime Zero</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #070507;
      --surface: #17100e;
      --border: rgba(168, 108, 72, 0.28);
      --cream: #f7f1eb;
      --sand: #bba698;
      --red: #dc2626;
      --purple: #7c3aed;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background:
        radial-gradient(ellipse 65% 44% at 50% -4%, rgba(220, 38, 38, 0.22) 0%, transparent 66%),
        radial-gradient(circle at 14% 32%, rgba(124, 58, 237, 0.18) 0%, transparent 48%),
        var(--bg);
      color: var(--cream);
      font-family: "Cairo", system-ui, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: linear-gradient(180deg, rgba(25, 17, 14, 0.94) 0%, rgba(11, 8, 9, 0.98) 100%);
      border: 1px solid var(--border);
      border-radius: 24px;
      padding: 28px 24px;
      box-shadow: 0 24px 54px -16px rgba(0, 0, 0, 0.88);
      text-align: center;
    }
    .brand {
      font-size: 28px;
      font-weight: 900;
      letter-spacing: 0.5px;
      margin: 0 0 6px;
      background: linear-gradient(160deg, #fffaf5 0%, #fca5a5 44%, #dc2626 74%, #a855f7 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      direction: ltr;
    }
    .sub {
      font-size: 13px;
      color: var(--sand);
      margin: 0 0 20px;
      line-height: 1.7;
    }
    .origin-badge {
      display: inline-block;
      margin-bottom: 18px;
      padding: 6px 12px;
      border-radius: 12px;
      background: rgba(124, 58, 237, 0.14);
      border: 1px solid rgba(124, 58, 237, 0.32);
      color: #ddd6fe;
      font-size: 11px;
      direction: ltr;
      word-break: break-all;
    }
    .btn {
      width: 100%;
      border: 1px solid rgba(248, 113, 113, 0.35);
      background: linear-gradient(135deg, #dc2626 0%, #991b1b 100%);
      color: #fff;
      font-family: inherit;
      font-size: 14px;
      font-weight: 800;
      padding: 13px 18px;
      border-radius: 14px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      box-shadow: 0 10px 24px -8px rgba(220, 38, 38, 0.55);
      transition: filter 0.15s ease, transform 0.15s ease;
    }
    .btn:hover:not(:disabled) { filter: brightness(1.08); transform: translateY(-1px); }
    .btn:disabled { opacity: 0.6; cursor: wait; }
    .status {
      margin-top: 16px;
      font-size: 12px;
      color: var(--sand);
      line-height: 1.65;
      min-height: 20px;
    }
    .error { color: #fca5a5; }
    .success { color: #86efac; }
    .token-box {
      display: none;
      margin-top: 16px;
      text-align: right;
      background: rgba(0, 0, 0, 0.45);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 14px;
      padding: 12px;
    }
    .token-box textarea {
      width: 100%;
      height: 82px;
      background: transparent;
      color: #f7f1eb;
      border: none;
      resize: none;
      font-family: monospace;
      font-size: 11px;
      direction: ltr;
      outline: none;
    }
    .copy-btn {
      margin-top: 8px;
      background: #211613;
      color: #f7f1eb;
      border: 1px solid var(--border);
      padding: 6px 12px;
      border-radius: 10px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1 class="brand">Anime Zero</h1>
    <p class="sub">بوابة تسجيل الدخول الموحدة عبر حساب غوغل لربط حسابك مع المواقع المعتمدة على الواجهة البرمجية.</p>
    ${
      options.targetOrigin
        ? `<div class="origin-badge" id="origin-badge"></div>`
        : ''
    }
    <button id="login-btn" class="btn" type="button">
      <span>المتابعة بحساب غوغل</span>
    </button>
    <p id="status" class="status">${originWarning}</p>
    <div id="token-box" class="token-box">
      <textarea id="token-output" readonly></textarea>
      <button id="copy-btn" class="copy-btn" type="button">نسخ رمز الجلسة (Bearer Token)</button>
    </div>
  </div>

  <script type="module">
    import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js';
    import { getAuth, GoogleAuthProvider, signInWithPopup } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';

    const FIREBASE_CONFIG = ${safeInlineJson(publicFirebaseConfig)};
    const TARGET_ORIGIN = ${safeInlineJson(options.targetOrigin)};
    const API_BASE = ${safeInlineJson(options.baseUrl)};

    const originBadge = document.getElementById('origin-badge');
    if (originBadge && TARGET_ORIGIN) {
      originBadge.textContent = TARGET_ORIGIN;
    }

    const app = initializeApp(FIREBASE_CONFIG);
    const auth = getAuth(app);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const btn = document.getElementById('login-btn');
    const statusEl = document.getElementById('status');
    const tokenBox = document.getElementById('token-box');
    const tokenOut = document.getElementById('token-output');
    const copyBtn = document.getElementById('copy-btn');

    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(tokenOut.value);
        statusEl.textContent = 'تم نسخ رمز الجلسة بنجاح.';
        statusEl.className = 'status success';
      } catch {
        tokenOut.select();
      }
    });

    btn.addEventListener('click', async () => {
      btn.disabled = true;
      statusEl.className = 'status';
      statusEl.textContent = 'جاري فتح نافذة التحقق من حساب غوغل...';

      try {
        const result = await signInWithPopup(auth, provider);
        const idToken = await result.user.getIdToken(true);
        const refreshToken = result.user.refreshToken || '';

        const verifyRes = await fetch(API_BASE + '/api/v1/auth/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + idToken,
          },
          body: JSON.stringify({ idToken }),
        });

        const verifyJson = await verifyRes.json();
        if (!verifyRes.ok || !verifyJson.ok) {
          throw new Error(verifyJson.error || 'تعذر التحقق من الجلسة');
        }

        const payload = {
          type: 'ANIME_ZERO_AUTH_RESULT',
          ok: true,
          idToken,
          refreshToken,
          expiresIn: 3600,
          user: verifyJson.user,
        };

        if (window.opener && TARGET_ORIGIN) {
          window.opener.postMessage(payload, TARGET_ORIGIN);
          statusEl.className = 'status success';
          statusEl.textContent = 'تم تسجيل الدخول بنجاح! سيتم إغلاق النافذة...';
          setTimeout(() => window.close(), 700);
        } else {
          statusEl.className = 'status success';
          statusEl.textContent = 'تم تسجيل الدخول بنجاح باسم: ' + (verifyJson.user.displayName || verifyJson.user.email);
          tokenOut.value = idToken;
          tokenBox.style.display = 'block';
        }
      } catch (err) {
        statusEl.className = 'status error';
        statusEl.textContent = 'فشل تسجيل الدخول: ' + (err?.message || 'خطأ غير معروف');
        if (window.opener && TARGET_ORIGIN) {
          window.opener.postMessage(
            { type: 'ANIME_ZERO_AUTH_RESULT', ok: false, error: err?.message || 'Auth failed' },
            TARGET_ORIGIN
          );
        }
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}
