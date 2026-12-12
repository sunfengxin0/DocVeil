import type { RuleTestSuite } from '../../schema';
import { enAddressSuite } from './address';
import { auIdSuite } from './au_id';
import { bankRoutingSuite } from './bank_routing';
import { caSinSuite } from './ca_sin';
import { driverLicenseSuite } from './driver_license';
import { euNationalIdSuite } from './eu_national_id';
import { ibanSuite } from './iban';
import { icd10CodeSuite } from './icd10_code';
import { intlPhoneSuite } from './intl_phone';
import { medicalIdSuite } from './medical_id';
import { enOrganizationSuite } from './organization';
import { enPersonSuite } from './person';
import { postalCodeSuite } from './postal_code';
import { sgNricSuite } from './sg_nric';
import { taxIdSuite } from './tax_id';
import { ukIdSuite } from './uk_id';
import { usSsnSuite } from './us_ssn';

export const EN_GROUP_A_C_SUITES: RuleTestSuite[] = [
  enPersonSuite,
  enOrganizationSuite,
  enAddressSuite,
  intlPhoneSuite,
  usSsnSuite,
  ukIdSuite,
  caSinSuite,
  auIdSuite,
  euNationalIdSuite,
  sgNricSuite,
  driverLicenseSuite,
  ibanSuite,
  bankRoutingSuite,
  taxIdSuite,
  postalCodeSuite,
];

export const EN_GROUP_D_SUITES: RuleTestSuite[] = [
  medicalIdSuite,
  icd10CodeSuite,
];

export const EN_SPECIFIC_RULE_SUITES: RuleTestSuite[] = [
  ...EN_GROUP_A_C_SUITES,
  ...EN_GROUP_D_SUITES,
];
