import { env, pipeline } from '@huggingface/transformers';
import {
  SlidingWindowNerRunner,
  type CoreCategory,
  type NerProgressCallback,
  type NerProvider,
  type RawDetection,
} from '@docveil/core/engine';

export const DEFAULT_ZH_MODEL_ID = 'uer/roberta-base-finetuned-cluener2020-chinese';

interface TokenClassificationItem {
  entity?: string;
  entity_group?: string;
  score: number;
  word: string;
  start?: number;
  end?: number;
}

const CLUENER_IGNORED_LABELS = new Set(['BOOK', 'GAME', 'MOVIE', 'POSITION', 'SCENIC']);

/**
 * Maps CLUENER2020 labels (`name`, `company`, `organization`, `government`, `address`)
 * as well as standard BIO labels (`PER`, `PERSON`, `ORG`, `ADDRESS`, `LOC`) to CoreCategory.
 */
export function mapChineseNerLabel(rawLabel: string): CoreCategory | null {
  const clean = rawLabel.replace(/^[BIES]-/i, '').toUpperCase().trim();
  if (!clean || clean === 'O' || CLUENER_IGNORED_LABELS.has(clean)) {
    return null;
  }
  if (
    clean === 'NAME' ||
    clean === 'PER' ||
    clean.includes('PERSON') ||
    clean === 'SURNAME' ||
    clean === 'GIVENNAME' ||
    clean === 'GIVEN_NAME'
  ) {
    return 'person';
  }
  if (
    clean === 'COMPANY' ||
    clean === 'GOVERNMENT' ||
    clean.includes('ORG') ||
    clean.includes('INSTITUTION')
  ) {
    return 'organization';
  }
  if (
    clean === 'ADDRESS' ||
    clean.includes('ADDRESS') ||
    clean.includes('STREET') ||
    clean.includes('BUILDING') ||
    clean === 'LOC'
  ) {
    return 'address';
  }
  return null;
}

const CONCRETE_ADDRESS_MARKERS_RE =
  /(?:路|街|大道|大街|巷|弄|胡同|号|栋|幢|座|楼|单元|室|层|大厦|广场|中心|园区|小区|花园|公寓|村|镇|乡|苑|里|坊|馆|院|站|\d)/;

const STANDALONE_ADMIN_SUFFIX_RE =
  /^[\u4e00-\u9fff]{1,6}(?:省|市|自治区|特别行政区|区|县|旗|盟|州)$/;

const COMMON_BARE_ADMIN_NAMES = new Set([
  '中国', '北京', '上海', '天津', '重庆', '香港', '澳门', '台湾',
  '河北', '山西', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽',
  '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '海南',
  '四川', '贵州', '云南', '陕西', '甘肃', '青海', '内蒙古', '广西',
  '西藏', '宁夏', '新疆', '广州', '深圳', '杭州', '南京', '成都',
  '武汉', '西安', '苏州', '郑州', '长沙', '青岛', '宁波', '无锡',
  '合肥', '福州', '厦门', '济南', '哈尔滨', '长春', '沈阳', '大连',
  '昆明', '贵阳', '南宁', '海口', '石家庄', '太原', '呼和浩特', '兰州',
  '银川', '西宁', '乌鲁木齐', '拉萨', '南昌', '佛山', '东莞', '珠海',
]);

/**
 * Guards against over-redacting standalone province/city/district mentions
 * (e.g. "北京市", "上海", "广东省") that lack street, building, or door-number details.
 */
export function isStandaloneCnAdminRegion(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (CONCRETE_ADDRESS_MARKERS_RE.test(trimmed)) return false;
  if (COMMON_BARE_ADMIN_NAMES.has(trimmed)) return true;
  if (STANDALONE_ADMIN_SUFFIX_RE.test(trimmed)) return true;
  return false;
}

export function filterChineseNerDetections(detections: RawDetection[]): RawDetection[] {
  return detections.filter((det) => {
    if (det.category === 'address' && isStandaloneCnAdminRegion(det.original)) {
      return false;
    }
    return true;
  });
}

export class ChineseNerProvider implements NerProvider {
  private classifier:
    | ((text: string, options?: Record<string, unknown>) => Promise<unknown>)
    | null = null;
  private loadingPromise: Promise<void> | null = null;
  private readonly runner = new SlidingWindowNerRunner();

  isReady(): boolean {
    return this.classifier !== null;
  }

  async init(modelSource?: string, onProgress?: NerProgressCallback): Promise<void> {
    if (this.isReady()) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = this.loadInternal(modelSource?.trim() || '', onProgress).finally(() => {
      this.loadingPromise = null;
    });
    return this.loadingPromise;
  }

  private async loadInternal(modelSource: string, onProgress?: NerProgressCallback): Promise<void> {
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    let modelId = DEFAULT_ZH_MODEL_ID;

    if (modelSource) {
      if (modelSource.startsWith('/')) {
        env.allowLocalModels = true;
        env.allowRemoteModels = false;
        env.localModelPath = modelSource.replace(/\/+$/, '') + '/';
        modelId = '';
      } else if (modelSource.includes('hf-mirror.com')) {
        env.remoteHost = 'https://hf-mirror.com/';
      } else if (modelSource.startsWith('http') && !modelSource.includes('huggingface.co')) {
        env.remoteHost = modelSource.replace(/\/+$/, '') + '/';
      }
    }

    let lastPct = -1;
    let lastLoadedMB = -1;

    const pipe = await pipeline('token-classification', modelId, {
      dtype: 'q8',
      progress_callback: (info: {
        status?: string;
        file?: string;
        progress?: number;
        loaded?: number;
        total?: number;
      }) => {
        if (!onProgress) return;
        if (
          info.status !== 'progress' ||
          typeof info.file !== 'string' ||
          !info.file.endsWith('.onnx') ||
          typeof info.loaded !== 'number' ||
          typeof info.total !== 'number' ||
          info.total <= 0
        ) {
          return;
        }
        const pct = Math.min(
          100,
          Math.max(0, Math.round(info.progress ?? (info.loaded / info.total) * 100)),
        );
        const loadedMB = Number((info.loaded / 1024 / 1024).toFixed(1));
        const totalMB = Number((info.total / 1024 / 1024).toFixed(1));
        if (pct <= lastPct && loadedMB <= lastLoadedMB) return;
        lastPct = Math.max(lastPct, pct);
        lastLoadedMB = Math.max(lastLoadedMB, loadedMB);
        onProgress(lastPct, lastLoadedMB, totalMB);
      },
    });

    this.classifier = pipe as unknown as (
      text: string,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
  }

  async detect(
    text: string,
    enabledSemantic: { person: boolean; organization: boolean; address: boolean },
  ): Promise<RawDetection[]> {
    if (!this.classifier) return [];
    const activeClassifier = this.classifier;
    return this.runner.detectWithClassifier(
      text,
      enabledSemantic,
      async (slice) =>
        (await activeClassifier(slice, {
          ignore_labels: ['O'],
          aggregation_strategy: 'simple',
        })) as TokenClassificationItem[],
      mapChineseNerLabel,
      (hits) => filterChineseNerDetections(hits),
    );
  }
}
