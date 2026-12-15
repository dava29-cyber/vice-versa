import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/anton/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import './styles/base.css';
import './styles/app.css';
import { StoreProvider } from './store';
import App from './App';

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
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
  // a tapped push notification asks the open app to show a mission
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open-url' && typeof e.data.url === 'string') location.href = e.data.url;
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
