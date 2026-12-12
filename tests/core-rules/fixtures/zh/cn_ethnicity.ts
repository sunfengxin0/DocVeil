import type { RuleTestSuite } from '../../schema';

export const cnEthnicitySuite: RuleTestSuite = {
  categoryId: 'cn_ethnicity',
  pack: 'zh',
  title: 'China Official 56 Ethnicities (民族 / Aho-Corasick)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'HR employee roster & household registration ethnicity fields',
      source: '企事业单位人事档案与户籍登记表',
      text: '员工民族分布：汉族12人、回族3人、藏族2人、维吾尔族1人、蒙古族2人、满族1人。',
      expected: ['汉族', '回族', '藏族', '维吾尔族', '蒙古族', '满族'],
    },
    {
      name: 'minority autonomous prefecture demographic census excerpt',
      source: '西南民族自治地区统计公报样式',
      text: '常住人口主要包含苗族、彝族、壮族、布依族、土家族、哈尼族及傣族群众。',
      expected: ['苗族', '彝族', '壮族', '布依族', '土家族', '哈尼族', '傣族'],
    },
    {
      name: 'rare / small-population official ethnic groups (达斡尔族/塔吉克族/鄂伦春族/基诺族)',
      source: '全国56个民族法定全称核验清单',
      text: '代表团成员包括达斡尔族、塔吉克族、鄂伦春族、赫哲族与基诺族代表。',
      expected: ['达斡尔族', '塔吉克族', '鄂伦春族', '赫哲族', '基诺族'],
    },
    {
      name: 'overlapping & consecutive ethnic names in single-pass AC search',
      source: '民族团结进步表彰名单摘录',
      text: '表彰对象涵盖朝鲜族、白族、瑶族、侗族、门巴族、珞巴族。',
      expected: ['朝鲜族', '白族', '瑶族', '侗族', '门巴族', '珞巴族'],
    },
  ],
  negatives: [
    {
      name: 'non-ethnicity words ending in 族 (上班族/月光族/家族/民族)',
      source: '消费洞察与社会新闻文本',
      text: '当代都市上班族、银发族与户外族人群消费报告，强调民族品牌认同与家族传承。',
      reason: 'Aho-Corasick matches only the exact 56 statutory full ethnicity names.',
    },
    {
      name: 'abbreviated single-character ethnicity references without 族',
      source: '古籍及地理概述',
      text: '汉藏文化交融与满蒙联姻历史考察。',
      reason: 'Only full official names ending in 族 are in CN_ETHNICITIES.',
    },
    {
      name: 'foreign nationalities or fictional group names',
      source: '国际新闻与文学文本',
      text: '涉及盎格鲁族、日耳曼族及精灵族等跨文化研究。',
      reason: 'Not in China official 56-ethnicity dictionary.',
    },
  ],
};
