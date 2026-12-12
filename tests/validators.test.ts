import { describe, expect, it } from 'vitest';
import {
  isPlausibleDate,
  isValidBech32Btc,
  isValidIpv4,
  isValidIpv6,
  isValidLuhn,
  isValidMacAddress,
  isValidSwiftBic,
  isValidVin,
} from '@docveil/core/engine';
import {
  isValidChineseIdCard,
  isValidCnBizRegNo,
  isValidCnOrgCode,
  isValidCnPatentNo,
  isValidHkId,
  isValidUscc,
} from '@docveil/pack-zh';
import {
  isValidAuAbn,
  isValidAuAcn,
  isValidAuTfn,
  isValidCaSin,
  isValidDeTaxId,
  isValidEsNifNie,
  isValidEuVat,
  isValidIban,
  isValidItFiscalCode,
  isValidNanpPhone,
  isValidPlPesel,
  isValidSgNricFin,
  isValidUkNhs,
  isValidUkNino,
  isValidUsAbaRouting,
  isValidUsDea,
  isValidUsEin,
  isValidUsNpi,
  isValidUsSsn,
} from '@docveil/pack-en';

describe('Regional and universal strong checksum validators', () => {
  it('validates universal network, VIN, SWIFT, crypto, card, and date validators', () => {
    expect(isValidLuhn('4532 0151 1283 0366')).toBe(true);
    expect(isValidLuhn('4532 0151 1283 0367')).toBe(false);
    expect(isValidIpv4('192.168.1.10')).toBe(true);
    expect(isValidIpv4('999.1.1.1')).toBe(false);
    expect(isValidIpv6('2001:db8::1')).toBe(true);
    expect(isValidIpv6('12:30:45')).toBe(false);
    expect(isValidMacAddress('AA:BB:CC:DD:EE:FF')).toBe(true);
    expect(isValidMacAddress('AA:BB-CC:DD:EE:FF')).toBe(false);
    expect(isValidVin('1HGCM82633A004352')).toBe(true);
    expect(isValidVin('1HGCM82643A004352')).toBe(false);
    expect(isValidSwiftBic('CHASUS33')).toBe(true);
    expect(isValidSwiftBic('CHASZZ33')).toBe(false);
    expect(isValidBech32Btc('bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49w')).toBe(true);
    expect(isValidBech32Btc('bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49z')).toBe(false);
    expect(isPlausibleDate('1992-07-18')).toBe(true);
    expect(isPlausibleDate('1992-02-30')).toBe(false);
  });

  it('validates China Resident ID, USCC, HKID, Org Code, Biz Reg, and Patent No', () => {
    expect(isValidChineseIdCard('11010519491231002X')).toBe(true);
    expect(isValidChineseIdCard('110105194912310021')).toBe(false);
    expect(isValidChineseIdCard('11010519991332002X')).toBe(false);

    expect(isValidUscc('91350100M000100Y43')).toBe(true);
    expect(isValidUscc('91350100M000100Y44')).toBe(false);

    expect(isValidHkId('A123456(3)')).toBe(true);
    expect(isValidHkId('AB234567(4)')).toBe(true);
    expect(isValidHkId('A123456(4)')).toBe(false);

    expect(isValidCnOrgCode('71092018-6')).toBe(true);
    expect(isValidCnOrgCode('71092018-7')).toBe(false);

    expect(isValidCnBizRegNo('110108012345670')).toBe(true);
    expect(isValidCnBizRegNo('110108012345671')).toBe(false);

    expect(isValidCnPatentNo('ZL202310123456.6')).toBe(true);
    expect(isValidCnPatentNo('ZL202310123456.7')).toBe(false);
  });

  it('validates US, UK, CA, AU, EU, SG, and Healthcare identifiers', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isValidIban('DE89 3704 0044 0532 0130 01')).toBe(false);

    expect(isValidUsSsn('123-45-6789')).toBe(true);
    expect(isValidUsSsn('000-45-6789')).toBe(false);
    expect(isValidUsSsn('666-45-6789')).toBe(false);
    expect(isValidUsSsn('900-45-6789')).toBe(false);
    expect(isValidUsSsn('912-70-6789')).toBe(true);

    expect(isValidNanpPhone('415-555-0199')).toBe(true);
    expect(isValidNanpPhone('911-555-0199')).toBe(false);

    expect(isValidUkNino('JY 12 34 56 C')).toBe(true);
    expect(isValidUkNino('QQ 12 34 56 C')).toBe(false);
    expect(isValidUkNino('BG 12 34 56 C')).toBe(false);
    expect(isValidUkNhs('943 476 5919')).toBe(true);
    expect(isValidUkNhs('943 476 5910')).toBe(false);

    expect(isValidCaSin('146-454-285')).toBe(true);
    expect(isValidCaSin('146-454-286')).toBe(false);
    expect(isValidCaSin('046-454-286')).toBe(false);

    expect(isValidAuTfn('865 414 088')).toBe(true);
    expect(isValidAuTfn('865 414 089')).toBe(false);
    expect(isValidAuAbn('51 824 753 556')).toBe(true);
    expect(isValidAuAbn('51 824 753 557')).toBe(false);
    expect(isValidAuAcn('004 085 616')).toBe(true);
    expect(isValidAuAcn('004 085 617')).toBe(false);

    expect(isValidDeTaxId('86095742719')).toBe(true);
    expect(isValidDeTaxId('86095742718')).toBe(false);
    expect(isValidEsNifNie('12345678Z')).toBe(true);
    expect(isValidEsNifNie('X1234567L')).toBe(true);
    expect(isValidEsNifNie('12345678A')).toBe(false);
    expect(isValidItFiscalCode('RSSMRA85T10A562S')).toBe(true);
    expect(isValidItFiscalCode('RSSMRA85T10A562A')).toBe(false);
    expect(isValidPlPesel('90051212349')).toBe(true);
    expect(isValidPlPesel('90051212348')).toBe(false);

    expect(isValidSgNricFin('S9012345I')).toBe(true);
    expect(isValidSgNricFin('M1234567K')).toBe(true);
    expect(isValidSgNricFin('S9012345A')).toBe(false);

    expect(isValidUsAbaRouting('021000021')).toBe(true);
    expect(isValidUsAbaRouting('021000022')).toBe(false);
    expect(isValidUsEin('12-3456789')).toBe(true);
    expect(isValidUsEin('00-3456789')).toBe(false);
    expect(isValidEuVat('DE123456789')).toBe(true);
    expect(isValidEuVat('BE0412345614')).toBe(true);
    expect(isValidEuVat('BE0412345615')).toBe(false);

    expect(isValidUsNpi('1234567893')).toBe(true);
    expect(isValidUsNpi('1234567894')).toBe(false);
    expect(isValidUsDea('AB1234563')).toBe(true);
    expect(isValidUsDea('AB1234564')).toBe(false);
  });
});
