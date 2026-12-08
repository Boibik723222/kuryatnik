// The ordinary browser path is entirely local. The bridge is needed only inside Telegram.
export async function connectTelegram(onBack, onActiveChange) {
  if (!window.Telegram?.WebApp && !/(?:^|[?#&])tgWebApp(?:Version|Data|Platform)=/.test(location.hash + '&' + location.search.slice(1))) return null;
  if (!window.Telegram?.WebApp) {
    const ok = await new Promise(resolve => {
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-web-app.js?65';
      script.onload = () => resolve(true); script.onerror = () => resolve(false); document.head.append(script);
    });
    if (!ok) return null;
  }
  const app = window.Telegram?.WebApp;
  if (!app) return null;
  app.ready(); app.expand();
  if (app.isVersionAtLeast('6.1')) app.BackButton.onClick(onBack);
  if (app.isVersionAtLeast('8.0')) app.onEvent('deactivated', onActiveChange);
  return {
    sync(canGoBack, playing) {
      if (app.isVersionAtLeast('6.1')) app.BackButton[canGoBack ? 'show' : 'hide']();
      if (app.isVersionAtLeast('7.7')) app[playing ? 'disableVerticalSwipes' : 'enableVerticalSwipes']();
    },
  };
}
