import type { RuleTestSuite } from '../../schema';

export const zhAddressSuite: RuleTestSuite = {
  categoryId: 'address',
  pack: 'zh',
  title: 'Chinese Street Address (详细地址 / 正则 + 孤立行政区过滤)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'government procurement & tender agency office street addresses',
      source: '北京市政府采购招标公告联系地址字段',
      text: '采购人地址：北京市西城区金融大街12号；代理机构办公地址：北京市海淀区中关村南大街27号中经大厦B座3层。',
      expected: [
        '北京市西城区金融大街12号',
        '北京市海淀区中关村南大街27号中经大厦B座3层',
      ],
    },
    {
      name: 'court summons & judicial service addresses across provinces',
      source: '人民法院送达地址确认书',
      text: '受送达人住所地：广东省深圳市南山区科技南十二路18号，收件人常住地址：上海市浦东新区张江路665号3栋502室。',
      expected: [
        '广东省深圳市南山区科技南十二路18号',
        '上海市浦东新区张江路665号3栋502室',
      ],
    },
    {
      name: 'autonomous region & municipality residential compound address',
      source: '不动产登记及物业交割确认书',
      text: '标的房产坐落：广西壮族自治区南宁市青秀区民族大道136号5栋1201室。',
      expected: ['广西壮族自治区南宁市青秀区民族大道136号5栋1201室'],
    },
    {
      name: 'industrial park & village street addresses in logistics manifest',
      source: '供应链仓储及物流配送单',
      text: '发货仓库：浙江省杭州市余杭区文一西路998号，末端网点：江苏省苏州市工业园区星湖街328号。',
      expected: [
        '浙江省杭州市余杭区文一西路998号',
        '江苏省苏州市工业园区星湖街328号',
      ],
    },
  ],
  negatives: [
    {
      name: 'standalone provinces, municipalities, and districts without street/number',
      source: '全国行政区划统计公报',
      text: '本次试点覆盖北京市、广东省、浙江省、上海市浦东新区及江苏省苏州市。',
      reason: 'Regex requires concrete street/road/building/compound suffix after admin region.',
    },
    {
      name: 'short generic terms under 7 characters',
      source: '日常对话文本',
      text: '短地址不匹配：上海市路1号，广东省街。',
      reason: 'Validator enforces length >= 7 and realistic administrative hierarchy.',
    },
    {
      name: 'ordinary prose mentioning roads or buildings without province/city prefix',
      source: '企业园区公告',
      text: '请于今日下午前往科技大厦3楼会议室参加评审。',
      reason: 'Missing leading province/autonomous-region/municipality prefix.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['address', 'STREET', 'STREET_ADDRESS', 'BUILDING', 'LOC'],
      keptDetections: ['北京市海淀区中关村南大街27号', '上海市浦东新区张江路665号'],
      filteredOutDetections: ['北京', '北京市', '广东省', '海淀区'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['家庭住址', '联系地址', '详细地址'] },
  ],
};
