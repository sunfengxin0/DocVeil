import type { RuleTestSuite } from '../../schema';

export const networkSuite: RuleTestSuite = {
  categoryId: 'network',
  pack: 'both',
  title: 'URL, IPv4, IPv6 & MAC Address (网址、IP 与 MAC)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'RFC 5737 / RFC 3849 / RFC 7042 official documentation IPv4, IPv6 & MAC',
      source: 'IETF RFC 5737, RFC 3849, RFC 7042 Documentation Prefixes',
      text: 'Upstream TEST-NET-1: 192.0.2.10, TEST-NET-2: 198.51.100.42, IPv6 peer: 2001:db8::1, MAC: 00-00-5E-00-53-01.',
      expected: ['192.0.2.10', '198.51.100.42', '2001:db8::1', '00-00-5E-00-53-01'],
    },
    {
      name: 'full 8-hextet IPv6, IPv4-mapped IPv6, and colon-separated MAC address',
      source: 'Kubernetes / BGP Dual-Stack Network Topology Note',
      text: 'Gateway 2001:0db8:85a3:0000:0000:8a2e:0370:7334 maps ::ffff:203.0.113.25 on NIC 00:1A:2B:3C:4D:5E.',
      expected: [
        '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
        '::ffff:203.0.113.25',
        '00:1A:2B:3C:4D:5E',
      ],
    },
    {
      name: 'HTTPS and HTTP URLs inside Chinese and English punctuation boundaries',
      source: 'API Webhook Integration Guide (中英文混排)',
      text: '回调地址请配置为 https://api.example.org/v2/webhooks?env=prod（备用：http://198.51.100.88:8080/health），勿加尾部标点。',
      expected: [
        'https://api.example.org/v2/webhooks?env=prod',
        'http://198.51.100.88:8080/health',
      ],
      pack: 'zh',
    },
    {
      name: 'English HTTPS URLs bounded by commas and parentheses',
      source: 'Cloud Architecture Runbook',
      text: 'Check status at (https://status.example.com/incidents/42), or fallback to http://203.0.113.7/metrics!',
      expected: [
        'https://status.example.com/incidents/42',
        'http://203.0.113.7/metrics',
      ],
      pack: 'en',
    },
  ],
  negatives: [
    {
      name: 'software version numbers (v1.2.3.4 / version 2.4.0.1) and OIDs',
      source: 'Release Notes & Changelog',
      text: 'Upgraded agent from v1.2.3.4 to version 2.4.0.1; see ver 10.0.1.2 compatibility matrix.',
      reason: 'Validator rejects IPv4 preceded by v/ver/version.',
    },
    {
      name: 'timestamps HH:MM:SS and invalid IPv4 octets (>255 or leading zero)',
      source: 'System Clock Logs & Malformed Config',
      text: 'Batch finished at 14:35:20 and 09:05:59; invalid IPs 256.100.1.1 and 192.168.01.10 ignored.',
      reason: 'isValidIpv6 rejects HH:MM:SS and isValidIpv4 rejects octets >255 or leading zeros.',
    },
    {
      name: 'mixed-separator MAC address and trivial colon strings',
      source: 'Corrupted Switch Port Dump',
      text: 'Invalid MAC 00:1A-2B:3C-4D:5E and short tokens a:b: or :: or 12:34:56:78.',
      reason: 'MAC validator requires uniform : or - separators; IPv6 rejects short/trivial forms.',
    },
  ],
};
