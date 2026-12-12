import type { EditionConfig } from '@docveil/core/engine';
import { zhMessages } from './messages';
import { packZh } from './pack';

export { CN_ETHNICITIES, packZh } from './pack';
export { zhMessages } from './messages';
export {
  ChineseNerProvider,
  DEFAULT_ZH_MODEL_ID,
  filterChineseNerDetections,
  isStandaloneCnAdminRegion,
  mapChineseNerLabel,
} from './ner';
export {
  isValidChineseIdCard,
  isValidCnBizRegNo,
  isValidCnOrgCode,
  isValidCnPatentNo,
  isValidHkId,
  isValidUscc,
} from './validators';

export const zhEditionConfig: EditionConfig = {
  editionId: 'yinmo',
  brandName: '隐墨',
  defaultLocale: 'zh',
  storagePrefix: 'yinmo',
  rulePack: packZh,
  messages: zhMessages,
};
