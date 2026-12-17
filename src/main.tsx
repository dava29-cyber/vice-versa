import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/anton/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import './styles/fonts-cyrillic.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import './styles/v.css';
import './lib/theme';
import { StoreProvider } from './store';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { appIsIdle } from './lib/updateGate';
import { setLang, startLang } from './i18n';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // A home-screen app on iPhone is resumed from memory rather than reloaded, so it would keep
  // running an old version. Check for a new version whenever the app comes back to the screen,
  // and reload once the new service worker takes over.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  // The new version is only switched in while the app is in the background or idle,
  // so a half-written mission or an upload is never cut off by the reload.
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    const tryApply = () => {
      if (!reg.waiting || !navigator.serviceWorker.controller) return;
      if (document.visibilityState === 'hidden' || appIsIdle()) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
      tryApply();
    });
    setInterval(tryApply, 2000);
  }).catch(() => {});
  // a tapped push notification asks the open app to show a mission
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open-url' && typeof e.data.url === 'string') location.href = e.data.url;
  });
}

// Load the language before the first paint, so nobody sees English flash before their own language.
void setLang(startLang()).catch(() => {}).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <StoreProvider>
          <App />
        </StoreProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
});
