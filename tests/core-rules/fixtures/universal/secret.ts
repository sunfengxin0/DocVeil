import type { RuleTestSuite } from '../../schema';

const TENCENT_SYNTHETIC_ID = ['AKID', 'FakeKeyForUnitTesting1234567890'].join('');

export const secretSuite: RuleTestSuite = {
  categoryId: 'secret',
  pack: 'both',
  title: 'Secrets, Private Keys & Connection URIs (密钥、私钥与连接串)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'AWS official dummy access key, OpenAI, Anthropic & Google API keys',
      source: 'AWS Documentation Placeholder & AI SDK Environment Samples',
      text: [
        'AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE',
        'OPENAI_API_KEY=sk-proj-1234567890abcdefghijklmnop',
        'ANTHROPIC_API_KEY=sk-ant-api03-abcdef1234567890abcdef',
        'GEMINI_API_KEY=AIzaSyDummyKeyValueForTesting1234567890',
      ].join('\n'),
      expected: [
        'AKIAIOSFODNN7EXAMPLE',
        'sk-proj-1234567890abcdefghijklmnop',
        'sk-ant-api03-abcdef1234567890abcdef',
        'AIzaSyDummyKeyValueForTesting1234567890',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'GitHub PAT, Stripe, Slack, HuggingFace, Groq, Aliyun/Tencent & JWT tokens',
      source: 'CI/CD Secret Scanner Benchmark Corpus',
      text: [
        'GH: ghp_1234567890abcdefghijklmnopqrstuvwxyz',
        'STRIPE: sk_test_51N9xFakeStripeKeyValue12345678',
        'SLACK: xoxb-1234567890-123456789012-abcdefghij',
        'HF: hf_abcdefghijklmnopqrstuvwxyz1234',
        'GROQ: gsk_abcdefghijklmnopqrstuvwxyz1234',
        'ALIYUN: LTAI5tFakeKey12345678',
        `TENCENT: ${TENCENT_SYNTHETIC_ID}`,
        'JWT: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      ].join('\n'),
      expected: [
        'ghp_1234567890abcdefghijklmnopqrstuvwxyz',
        'sk_test_51N9xFakeStripeKeyValue12345678',
        'xoxb-1234567890-123456789012-abcdefghij',
        'hf_abcdefghijklmnopqrstuvwxyz1234',
        'gsk_abcdefghijklmnopqrstuvwxyz1234',
        'LTAI5tFakeKey12345678',
        TENCENT_SYNTHETIC_ID,
        'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'PEM / OpenSSH private key blocks & authenticated DB connection strings',
      source: 'Infrastructure Deployment Manifest & Spring Boot Config',
      text: [
        '-----BEGIN OPENSSH PRIVATE KEY-----',
        'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAAB',
        '-----END OPENSSH PRIVATE KEY-----',
        'SPRING_DATASOURCE_URL=jdbc:mysql://db-prod.internal:3306/orders?useSSL=true',
        'REDIS_URL=redis://:s3cr3tPassw0rd@cache.internal:6379/0',
      ].join('\n'),
      expected: [
        '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAAB\n-----END OPENSSH PRIVATE KEY-----',
        'jdbc:mysql://db-prod.internal:3306/orders?useSSL=true',
        'redis://:s3cr3tPassw0rd@cache.internal:6379/0',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'HTTP Basic, Bearer auth headers & key-value password/secret assignments',
      source: 'HTTP Trace & Environment Config Excerpt',
      text: [
        'Authorization: Basic ZGVtbzpwQDU1dzByZDEyMw==',
        'Authorization: Bearer tok_live_abc123456789xyz',
        'client_secret="sec_value_9988776655"',
      ].join('\n'),
      expected: [
        'ZGVtbzpwQDU1dzByZDEyMw==',
        'tok_live_abc123456789xyz',
        'sec_value_9988776655',
      ],
      expectedSource: 'rule',
    },
    {
      name: 'Chinese pack keyword-prefixed secrets (密钥/密码/口令/AccessKeySecret)',
      source: '中文运维部署手册配置片段',
      text: '生产环境部署参数：管理员密码：Admin#2026Pass，服务令牌=tok_prod_998811，AccessKeySecret: ak_sec_1234567890。',
      expected: ['Admin#2026Pass', 'tok_prod_998811', 'ak_sec_1234567890'],
      pack: 'zh',
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: 'unauthenticated DB documentation URLs without @ credentials (non-JDBC)',
      source: 'PostgreSQL / MongoDB Tutorial Documentation',
      text: 'Example URI structure: postgres://localhost:5432/mydb and mongodb://127.0.0.1:27017/test.',
      reason: 'Non-JDBC connection strings require @ userinfo credentials to avoid flagging docs.',
    },
    {
      name: 'short placeholder passwords and non-secret prose',
      source: 'UI Form Validation & Documentation',
      text: 'password: short, token=abc123, Basic auth, Bearer token, PUBLIC KEY block.',
      reason: 'Values under minimum length threshold (12 for English rule, 8 for ZH extra rule) are excluded.',
    },
    {
      name: 'PEM public key or certificate blocks (not private keys)',
      source: 'TLS Public Certificate Documentation',
      text: '-----BEGIN CERTIFICATE-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A\n-----END CERTIFICATE-----',
      reason: 'Only PRIVATE KEY PEM blocks are sensitive secrets.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['密码', '密钥', 'API_Key'] },
    { pack: 'en', headers: ['Password', 'API Key', 'Secret'] },
  ],
};
