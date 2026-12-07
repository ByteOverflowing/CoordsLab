// Must be the first import of app.js. Inside Electron, preload.js has already defined window.api; in a browser
// this loads the web implementation of the same bridge and registers the offline cache.
if (!window.api) {
  document.documentElement.dataset.platform = 'web';
  await import('./web-api.js');
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => undefined);
  }
}
