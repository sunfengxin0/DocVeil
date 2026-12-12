import type { RuleTestSuite } from '../../schema';
import { zhAddressSuite } from './address';
import { cnBankLicenseSuite } from './cn_bank_license';
import { cnBizRegSuite } from './cn_biz_reg';
import { cnCaseNoSuite } from './cn_case_no';
import { cnContractNoSuite } from './cn_contract_no';
import { cnDocNoSuite } from './cn_doc_no';
import { cnEthnicitySuite } from './cn_ethnicity';
import { cnHkTwIdSuite } from './cn_hk_tw_id';
import { cnIdCardSuite } from './cn_id_card';
import { cnInvoiceSuite } from './cn_invoice';
import { cnIpNoSuite } from './cn_ip_no';
import { cnLandlineSuite } from './cn_landline';
import { cnMedicalNoSuite } from './cn_medical_no';
import { cnMobileSuite } from './cn_mobile';
import { cnPlateSuite } from './cn_plate';
import { cnPostcodeSuite } from './cn_postcode';
import { cnPropertyCertSuite } from './cn_property_cert';
import { cnSocialFundSuite } from './cn_social_fund';
import { cnSocialPaySuite } from './cn_social_pay';
import { cnSpecialIdSuite } from './cn_special_id';
import { cnUsccSuite } from './cn_uscc';
import { zhOrganizationSuite } from './organization';
import { zhPersonSuite } from './person';
import { qqSuite } from './qq';
import { wechatSuite } from './wechat';

export const ZH_GROUP_A_C_SUITES: RuleTestSuite[] = [
  zhPersonSuite,
  zhOrganizationSuite,
  zhAddressSuite,
  cnMobileSuite,
  cnIdCardSuite,
  cnHkTwIdSuite,
  cnSpecialIdSuite,
  cnUsccSuite,
  wechatSuite,
  qqSuite,
  cnSocialPaySuite,
  cnPlateSuite,
  cnLandlineSuite,
  cnPostcodeSuite,
  cnEthnicitySuite,
];

export const ZH_GROUP_D_SUITES: RuleTestSuite[] = [
  cnCaseNoSuite,
  cnDocNoSuite,
  cnInvoiceSuite,
  cnContractNoSuite,
  cnPropertyCertSuite,
  cnBizRegSuite,
  cnBankLicenseSuite,
  cnSocialFundSuite,
  cnMedicalNoSuite,
  cnIpNoSuite,
];

export const ZH_SPECIFIC_RULE_SUITES: RuleTestSuite[] = [
  ...ZH_GROUP_A_C_SUITES,
  ...ZH_GROUP_D_SUITES,
];
