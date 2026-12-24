import { create } from 'zustand';
import { spanishCopy, type CopyKey } from './copy';
import { english, spanish, type MessageKey } from './messages';
import { preferenceKey } from '../app/presentationStorage';

export const LANGUAGES = ['en', 'es'] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', es: 'Español' };
export const LANGUAGE_STORAGE_KEY = 'exploratory.language';

const isLanguage = (value: unknown): value is Language => LANGUAGES.some((language) => language === value);

export function detectLanguage(preferences: readonly string[]): Language {
  for (const preference of preferences) {
    const language = preference.toLowerCase().split('-')[0];
    if (isLanguage(language)) return language;
  }
  return 'en';
}

export function initialLanguage(
  preferences = typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language ?? ''],
  storage?: Pick<Storage, 'getItem'>,
  key = LANGUAGE_STORAGE_KEY,
): Language {
  try {
    const saved = (storage ?? globalThis.localStorage)?.getItem(key);
    if (isLanguage(saved)) return saved;
  } catch {
    // A blocked or unavailable store doesn't prevent language selection.
  }
  return detectLanguage(preferences);
}

function updateDocumentLanguage(language: Language, root = globalThis.document?.documentElement) {
  if (root) root.lang = language;
}

const initial = initialLanguage();
updateDocumentLanguage(initial);

export const useLanguage = create<{ language: Language }>(() => ({ language: initial }));

function showLanguage(language: Language) {
  updateDocumentLanguage(language);
  if (useLanguage.getState().language !== language) useLanguage.setState({ language });
}

const languages: { player?: Language; projector?: Language } = {};

export function switchPresentationLanguage(projector: boolean) {
  const current = useLanguage.getState().language;
  languages[projector ? 'player' : 'projector'] = current;
  showLanguage(languages[projector ? 'projector' : 'player'] ?? initialLanguage([current], undefined, preferenceKey('language')));
}

export function setLanguage(language: Language) {
  showLanguage(language);
  try {
    globalThis.localStorage?.setItem(preferenceKey('language'), language);
  } catch {
    // The in-memory choice applies even when persistence is blocked.
  }
}

type Template<T> = T extends string ? T : T extends { one: infer O; other: infer P } ? O | P : never;
type Slots<T> = T extends `${string}{${infer Slot}}${infer Rest}` ? Slot | Slots<Rest> : never;
export const copyLabel = (text: string) => ({ copy: text });
type Value = string | number | ReturnType<typeof copyLabel>;

type Values<K extends MessageKey> = {
  [S in Slots<Template<(typeof english)[K]>>]: S extends 'count' ? number : Value;
};

type MessageValues = Readonly<Record<string, Value>>;
export interface Message {
  readonly key: MessageKey;
  readonly values: MessageValues;
}
export type DisplayText = string | Message;

export function message<K extends MessageKey>(key: K, values: Values<K>): Message {
  return { key, values };
}

const pluralRules = { en: new Intl.PluralRules('en'), es: new Intl.PluralRules('es') };

export function formatMessage(language: Language, { key, values }: Message): string {
  const entry = (language === 'es' ? spanish[key] : undefined) ?? english[key];
  const template = typeof entry === 'string' ? entry : pluralRules[language].select(Number(values.count)) === 'one' ? entry.one : entry.other;
  return template.replace(/\{(\w+)\}/g, (placeholder, slot: string) => {
    const value = values[slot];
    return typeof value === 'object' ? translateCopy(language, value.copy) : String(value ?? placeholder);
  });
}

/** Compatibility for existing UI dictionaries. Unknown entries keep their original wording. */
export function translateCopy(language: Language, text: string): string {
  return language === 'es' && Object.hasOwn(spanishCopy, text) ? spanishCopy[text as CopyKey] : text;
}

function translator(language: Language) {
  return Object.assign((key: CopyKey) => translateCopy(language, key), {
    language,
    copy: (text: string) => translateCopy(language, text),
    text: (value: DisplayText) => typeof value === 'string' ? translateCopy(language, value) : formatMessage(language, value),
    format: <K extends MessageKey>(key: K, values: Values<K>) => formatMessage(language, message(key, values)),
  });
}

const translators = { en: translator('en'), es: translator('es') };

export function useT() {
  const language = useLanguage((s) => s.language);
  return translators[language];
}
