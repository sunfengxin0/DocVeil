import { describe, expect, it } from 'vitest';
import { isValidIpv4, isValidLuhn } from '@docveil/core/engine';
import { isValidChineseIdCard, isValidUscc } from '@docveil/pack-zh';
import { isValidIban, isValidUsSsn } from '@docveil/pack-en';

describe('Regional and universal strong checksum validators', () => {
  it('validates China Resident ID (GB 11643)', () => {
    expect(isValidChineseIdCard('11010519491231002X')).toBe(true);
    expect(isValidChineseIdCard('110105194912310021')).toBe(false);
    expect(isValidChineseIdCard('11010519991332002X')).toBe(false);
  });

  it('validates China USCC (GB 32100)', () => {
    expect(isValidUscc('91350100M000100Y43')).toBe(true);
    expect(isValidUscc('91350100M000100Y44')).toBe(false);
  });

  it('validates payment card numbers (Luhn)', () => {
    expect(isValidLuhn('4532 0151 1283 0366')).toBe(true);
    expect(isValidLuhn('4532 0151 1283 0367')).toBe(false);
  });

  it('validates IPv4 addresses', () => {
    expect(isValidIpv4('192.168.1.10')).toBe(true);
    expect(isValidIpv4('999.1.1.1')).toBe(false);
  });

  it('validates IBAN (ISO 7064 MOD-97)', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isValidIban('DE89 3704 0044 0532 0130 01')).toBe(false);
  });

  it('validates US SSN & IRS ITIN area/group/serial rules', () => {
    expect(isValidUsSsn('123-45-6789')).toBe(true);
    expect(isValidUsSsn('000-45-6789')).toBe(false);
    expect(isValidUsSsn('666-45-6789')).toBe(false);
    expect(isValidUsSsn('900-45-6789')).toBe(false);
    expect(isValidUsSsn('912-70-6789')).toBe(true);
  });
});
