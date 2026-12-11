import type { EditionConfig } from '@docveil/core/engine';
import { enMessages } from './messages';
import { packEn } from './pack';

export { packEn } from './pack';
export { enMessages } from './messages';
export {
  DEFAULT_EN_MODEL_ID,
  EnglishNerProvider,
  filterEnglishNerDetections,
  mapEnglishNerLabel,
} from './ner';
export { isValidIban, isValidUsSsn } from './validators';

export const enEditionConfig: EditionConfig = {
  editionId: 'docveil',
  brandName: 'DocVeil',
  defaultLocale: 'en',
  storagePrefix: 'docveil',
  rulePack: packEn,
  messages: enMessages,
  locales: {
    en: {
      label: 'English',
      messages: enMessages,
    },
  },
};
