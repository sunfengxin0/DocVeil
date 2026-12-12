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
} from '../engine';

describe('Core universal checksum & structural validators', () => {
  it('validates payment card numbers (Luhn)', () => {
    expect(isValidLuhn('4532 0151 1283 0366')).toBe(true);
    expect(isValidLuhn('4532 0151 1283 0367')).toBe(false);
  });

  it('validates IPv4 octets', () => {
    expect(isValidIpv4('192.168.1.10')).toBe(true);
    expect(isValidIpv4('256.1.1.1')).toBe(false);
    expect(isValidIpv4('192.168.01.1')).toBe(false);
  });

  it('validates IPv6 and rejects timestamps and colon MAC addresses', () => {
    expect(isValidIpv6('2001:0db8:85a3:0000:0000:8a2e:0370:7334')).toBe(true);
    expect(isValidIpv6('fe80::1')).toBe(true);
    expect(isValidIpv6('2001:db8::192.0.2.1')).toBe(true);
    expect(isValidIpv6('14:35:20')).toBe(false);
    expect(isValidIpv6('00:1A:2B:3C:4D:5E')).toBe(false);
    expect(isValidIpv6('::')).toBe(false);
  });

  it('validates MAC addresses with consistent separators', () => {
    expect(isValidMacAddress('00:1A:2B:3C:4D:5E')).toBe(true);
    expect(isValidMacAddress('00-1a-2b-3c-4d-5e')).toBe(true);
    expect(isValidMacAddress('00:1A-2B:3C:4D:5E')).toBe(false);
  });

  it('validates Vehicle Identification Numbers (ISO 3779)', () => {
    expect(isValidVin('1HGCM82633A004352')).toBe(true);
    expect(isValidVin('1HGCM82693A004352')).toBe(false);
    expect(isValidVin('INTERNATIONALBOOK')).toBe(false);
  });

  it('validates SWIFT/BIC codes against ISO 3166-1 alpha-2 country codes', () => {
    expect(isValidSwiftBic('ICBCCNBJ')).toBe(true);
    expect(isValidSwiftBic('DEUTDEFF500')).toBe(true);
    expect(isValidSwiftBic('ICBCXXBJ')).toBe(false);
  });

  it('validates Bitcoin Bech32 and Taproot (BIP-173 / BIP-350) addresses', () => {
    expect(isValidBech32Btc('bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49w')).toBe(true);
    expect(isValidBech32Btc('bc1pr23clxd5mzfsh79vn6pg0kaytjeq8w4ur23clxd5mzfsh79vn6pg8rfv6u')).toBe(true);
    expect(isValidBech32Btc('bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49x')).toBe(false);
  });

  it('validates plausible calendar dates across formats', () => {
    expect(isPlausibleDate('1990-05-12')).toBe(true);
    expect(isPlausibleDate('2024年2月29日')).toBe(true);
    expect(isPlausibleDate('1990年5月')).toBe(true);
    expect(isPlausibleDate('May 12, 1990')).toBe(true);
    expect(isPlausibleDate('2025-02-29')).toBe(false);
    expect(isPlausibleDate('2025-13-01')).toBe(false);
  });
});
