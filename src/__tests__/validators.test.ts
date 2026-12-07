import { describe, expect, it } from 'vitest';
import {
  isValidChineseIdCard,
  isValidIban,
  isValidLuhn,
  isValidUscc,
} from '@/engine/rules/validators';

describe('Strong checksum validators', () => {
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

  it('validates IBAN (ISO 7064 MOD-97)', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isValidIban('DE89 3704 0044 0532 0130 01')).toBe(false);
  });
});
