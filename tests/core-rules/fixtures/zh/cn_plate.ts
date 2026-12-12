import type { RuleTestSuite } from '../../schema';

export const cnPlateSuite: RuleTestSuite = {
  categoryId: 'cn_plate',
  pack: 'zh',
  title: 'China Vehicle License Plate (中国车牌号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'traditional 7-char blue/yellow plates across provinces & separators',
      source: '高速公路ETC通行明细与交警执法记录',
      text: '入站车辆：京A·88888，高速抓拍：粤B•12345，外埠货车：沪C 9988A，无分隔符：浙A7B89C。',
      expected: ['京A·88888', '粤B•12345', '沪C 9988A', '浙A7B89C'],
    },
    {
      name: 'new energy 8-char green plates (纯电 D / 混动 F)',
      source: '园区新能源充电桩结算清单与网约车备案表',
      text: '新能源乘用车：京AD12345、粤B·F88899、苏ED01234，商用新能源：川AF56789。',
      expected: ['京AD12345', '粤B·F88899', '苏ED01234', '川AF56789'],
    },
    {
      name: 'special plates ending in 挂/学/警/港/澳',
      source: '驾校教练车、挂车运输及跨境口岸车辆备案单',
      text: '跨境车牌：粤Z·8888港、粤Z1234澳，教练车：鲁A3456学，挂车：冀B7890挂，警务用车：京A0012警。',
      expected: ['粤Z·8888港', '粤Z1234澳', '鲁A3456学', '冀B7890挂', '京A0012警'],
    },
    {
      name: 'Western & Northeastern provinces (琼/藏/新/青/黑/辽)',
      source: '跨省冷链物流车队调度单',
      text: '冷链车队：黑A12345、新B67890、琼C23456、藏A00998。',
      expected: ['黑A12345', '新B67890', '琼C23456', '藏A00998'],
    },
  ],
  negatives: [
    {
      name: 'forbidden letters I or O in plate suffix (excluded by GB/GA 36)',
      source: '伪造车牌与设备编号测试',
      text: '非法车牌：京A·I2345、粤B1234O、沪C·O8888。',
      reason: 'GA 36-2018 excludes letters I and O from civil plate sequences.',
    },
    {
      name: 'non-province prefix + uppercase code + digits',
      source: '产品型号与设备编号',
      text: '设备型号：测A12345、款B99887，或长度不足6位：京A1234。',
      reason: 'First character must be one of 31 mainland province abbreviations and total suffix 5-6 chars.',
    },
    {
      name: 'VIN-like or longer alphanumeric strings immediately following province char',
      source: '仓库物料批号',
      text: '批次号：沪A12345678。',
      reason: 'Negative lookahead (?![A-Za-z0-9]) rejects 8+ char suffixes.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['车牌号', '车牌'] },
  ],
};
