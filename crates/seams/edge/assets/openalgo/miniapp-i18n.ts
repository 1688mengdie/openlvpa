import { Children, cloneElement, createElement, Fragment, isValidElement, useEffect, useState, type ReactNode } from 'react';
import ROWS from './.miniapp-locales-data';

type Row = Record<string, string>;

const w = globalThis as unknown as { app?: { locale?: string; onLocaleChange?: (fn: (l?: string) => void) => unknown } };
let currentLocale = w.app?.locale || 'en-US';
const subscribers = new Set<(l: string) => void>();
let bridgeBound = false;

const subscribeLocale = (fn: (l: string) => void) => {
  subscribers.add(fn);
  if (!bridgeBound) {
    bridgeBound = true;
    w.app?.onLocaleChange?.((next?: string) => {
      currentLocale = next || w.app?.locale || 'en-US';
      subscribers.forEach((cb) => cb(currentLocale));
    });
  }
  return () => { subscribers.delete(fn); };
};

export function t(key: string, vars?: Array<string | number | null | undefined>): string {
  const locale = w.app?.locale || currentLocale;
  currentLocale = locale;
  const row = (ROWS as unknown as Record<string, Row>)[key];
  const zhFallback = /^zh/i.test(locale)
    ? (/hant|tw|hk|mo/i.test(locale.slice(2)) ? row?.['zh-TW'] : row?.['zh-CN'])
    : '';
  let text = row
    ? row[locale] || zhFallback || row['en-US'] || key
    : key;
  if (vars) vars.forEach((v, i) => { text = text.split(`{${i}}`).join(String(v ?? '')); });
  return text;
}

export function I18nRoot({ children }: { children: ReactNode }) {
  const [, setLocale] = useState(currentLocale);
  useEffect(() => subscribeLocale(setLocale), []);
  return createElement(Fragment, null, Children.map(children, (c) => (isValidElement(c) ? cloneElement(c) : c)));
}
