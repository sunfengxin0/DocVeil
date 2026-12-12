import type { RuleTestSuite } from '../../schema';

export const cryptoSuite: RuleTestSuite = {
  categoryId: 'crypto',
  pack: 'both',
  title: 'Cryptocurrency Wallet Address (加密货币地址)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Bitcoin BIP-173 (Bech32 v0) & BIP-350 (Bech32m Taproot v1) official test vectors',
      source: 'Bitcoin BIP-173 & BIP-350 Official Test Vector Suite',
      text: [
        'Mainnet P2WPKH: bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',
        'Mainnet Taproot: bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0',
        'Long P2WSH Taproot: bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y',
      ].join('\n'),
      expected: [
        'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',
        'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0',
        'bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'contextual Bitcoin Base58 (P2PKH/P2SH) addresses',
      source: 'Digital Asset Custody & Incident Response Report',
      text: 'Suspect Bitcoin wallet address: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa and BTC multisig 3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy.',
      expected: [
        '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
        '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
      ],
      expectedSource: 'rule',
    },
    {
      name: 'contextual Ethereum ERC20 & TRON TRC20 addresses in Chinese compliance notice',
      source: '区块链司法协查函与数字资产冻结清单',
      text: '涉案以太坊钱包：0x742d35Cc6634C0532925a3b844Bc454e4438f44e，波场 USDT (TRC20) 收款地址：TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE。',
      expected: [
        '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
        'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
      ],
      pack: 'zh',
      expectedSource: 'rule',
    },
    {
      name: 'contextual Ethereum & TRON wallet addresses in English AML audit',
      source: 'AML Blockchain Forensics Summary',
      text: 'ETH treasury wallet: 0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe; USDT TRC20 address: TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t.',
      expected: [
        '0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe',
        'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
      ],
      pack: 'en',
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: 'BIP-350 official invalid Bech32/Bech32m checksum vectors',
      source: 'Bitcoin BIP-350 Official Invalid Test Vectors',
      text: 'Invalid checksum (Bech32 used for v1): bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd and wrong HRP tc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq5zuyut.',
      reason: 'isValidBech32Btc verifies BIP-173 vs BIP-350 constants and rejects tc1 HRP.',
    },
    {
      name: 'Git SHA-1 40-char commit hashes and SHA-256 hex without crypto context',
      source: 'Git Release Log',
      text: 'Merged commit 0x742d35Cc6634C0532925a3b844Bc454e4438f44e in build pipeline #412.',
      reason: '0x40-hex requires crypto/wallet/ETH/ERC20 context within ±32 characters.',
    },
    {
      name: 'mixed-case Bech32 address (violates BIP-173 lowercase requirement)',
      source: 'Case-Corrupted Bech32 Input',
      text: 'Corrupted: BC1Qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4.',
      reason: 'Regex and validator require uniform lowercase bc1.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['钱包地址', '比特币'] },
    { pack: 'en', headers: ['Crypto', 'Wallet Address'] },
  ],
};
