import { getContent } from "./content";
import { Language } from "./locale";

// The languages that are on in the dashboard's settings.
export const offeredLanguages = async (): Promise<Language[]> => {
  const { languages } = await getContent("settings");
  return Object.keys(languages).filter((code) => languages[code]);
};

export const isOffered = async (language: Language) =>
  language === "ar" ||
  language === "en" ||
  (await offeredLanguages()).includes(language);
