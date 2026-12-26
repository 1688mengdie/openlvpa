import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './src/index.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { installGlobalErrorReporter } from '@/utils/errorReporter';
import App from './src/App.tsx';

const w = globalThis as any;
w.__OPENALGO_DICT = w.__OPENALGO_DICT || {};
w.__openalgoT = (en: string) => {
  const row = w.__OPENALGO_DICT[en];
  return w.app.t(row || { 'en-US': en }, en);
};
w.__openalgoNavigate = (url: string) => {
  const u = new URL(String(url), w.location.origin);
  if (u.origin === w.location.origin) {
    w.history.pushState({}, '', u.pathname + u.search + u.hash);
    w.dispatchEvent(new PopStateEvent('popstate'));
  } else {
    w.location.href = u.href;
  }
};
document.addEventListener('click', (e: MouseEvent) => {
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (a && a.origin === w.location.origin && a.target !== '_blank' && !e.ctrlKey && !e.metaKey && e.button === 0) {
    e.preventDefault();
    w.__openalgoNavigate(a.pathname + a.search + a.hash);
  }
});

installGlobalErrorReporter();
const root = createRoot(document.getElementById('root')!);
const renderApp = () => root.render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>);
w.app.onLocaleChange(() => renderApp());
renderApp();
