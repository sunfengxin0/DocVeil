import type { RuleTestSuite } from '../../schema';
import { amountSuite } from './amount';
import { bankCardSuite } from './bank_card';
import { cardSecuritySuite } from './card_security';
import { cryptoSuite } from './crypto';
import { dateSuite } from './date';
import { dobSuite } from './dob';
import { emailSuite } from './email';
import { networkSuite } from './network';
import { passportSuite } from './passport';
import { secretSuite } from './secret';
import { swiftBicSuite } from './swift_bic';
import { vinSuite } from './vin';

export const UNIVERSAL_RULE_SUITES: RuleTestSuite[] = [
  emailSuite,
  bankCardSuite,
  cardSecuritySuite,
  passportSuite,
  networkSuite,
  secretSuite,
  vinSuite,
  swiftBicSuite,
  dobSuite,
  dateSuite,
  cryptoSuite,
  amountSuite,
];
