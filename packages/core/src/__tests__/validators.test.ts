import { describe, expect, it } from 'vitest';
import { isValidIpv4, isValidLuhn } from '../engine';

describe('Core universal checksum validators', () => {
  it('validates payment card numbers (Luhn)', () => {
    expect(isValidLuhn('4532 0151 1283 0366')).toBe(true);
    expect(isValidLuhn('4532 0151 1283 0367')).toBe(false);
  });

  it('validates IPv4 octets', () => {
    expect(isValidIpv4('192.168.1.10')).toBe(true);
    expect(isValidIpv4('256.1.1.1')).toBe(false);
  });
});
