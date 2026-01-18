export interface Language {
  name: string;
  value: SupportedLanguages;
  fontFamily?: string;
}

export enum SupportedLanguages {
  en = "en",
  ar = "ar",
  es = "es",
  fr = "fr",
  de = "de",
  pt = "pt",
  it = "it",
  ja = "ja",
  ko = "ko",
  ru = "ru",
  hi = "hi",
  zh_Hans = "zh-Hans",
}

export const Languages: Language[] = [
  { name: "English", value: SupportedLanguages.en, fontFamily: "LexendDeca" },
  { name: "Arabic", value: SupportedLanguages.ar, fontFamily: "Cairo" },
  { name: "Spanish", value: SupportedLanguages.es },
  { name: "French", value: SupportedLanguages.fr },
  { name: "German", value: SupportedLanguages.de },
  { name: "Portuguese", value: SupportedLanguages.pt },
  { name: "Italian", value: SupportedLanguages.it },
  { name: "Japanese", value: SupportedLanguages.ja, fontFamily: "NotoSansJP" },
  { name: "Korean", value: SupportedLanguages.ko, fontFamily: "NotoSansKR" },
  { name: "Russian", value: SupportedLanguages.ru, fontFamily: "Liter" },
  { name: "Hindi", value: SupportedLanguages.hi, fontFamily: "Mukta" },
  {
    name: "Chinese (Simplified)",
    value: SupportedLanguages.zh_Hans,
    fontFamily: "NotoSansSC",
  },
];

export interface CountryLanguage {
  countryCode: string;
  languageCode: string;
  urlSegment: string;
}

export const countryLanguages: CountryLanguage[] = [
  // English
  { countryCode: "us", languageCode: "en", urlSegment: "en-us" },
  // Arabic
  { countryCode: "sa", languageCode: "ar", urlSegment: "ar-sa" },
  // Spanish
  { countryCode: "us", languageCode: "es", urlSegment: "es-us" },
  // French
  { countryCode: "fr", languageCode: "fr", urlSegment: "fr-fr" },
  // German
  { countryCode: "de", languageCode: "de", urlSegment: "de-de" },
  // Portuguese
  { countryCode: "pt", languageCode: "pt", urlSegment: "pt-pt" },
  // Italian
  { countryCode: "it", languageCode: "it", urlSegment: "it-it" },
  // Japanese
  { countryCode: "jp", languageCode: "ja", urlSegment: "ja-jp" },
  // Korean
  { countryCode: "kr", languageCode: "ko", urlSegment: "ko-kr" },
  // Hindi
  { countryCode: "in", languageCode: "hi", urlSegment: "hi-in" },
  // Russian
  { countryCode: "ru", languageCode: "ru", urlSegment: "ru-ru" },
  // Chinese
  { countryCode: "cn", languageCode: "zh_Hans", urlSegment: "zh_Hans-cn" },
];
