export interface PrivacyVerifyStep {
  id: 'offline' | 'network' | 'csp' | 'storage';
  title: string;
  desc: string;
}

export interface EditionMessages {
  brandName: string;
  brandAriaLabel: string;
  listSeparator: string;
  cancel: string;
  confirm: string;
  delete: string;
  retry: string;

  // Navigation & global header
  primaryNavAria: string;
  closeAria: string;
  dismissAria: string;
  removeAria: string;
  navWorkbench: string;
  navWorkbenchMobile: string;
  navRestore: string;
  navRestoreMobile: string;
  navRules: string;
  navRulesMobile: string;
  mappingBook: string;
  localRunning: string;
  localRunningTooltip: string;
  switchLanguageAria: string;
  switchLanguageTooltip: string;
  switchLanguageShort: string;

  // Privacy modal
  privacyModalTitle: string;
  privacyModalDesc: string;
  privacyModalGotIt: string;
  privacySteps: PrivacyVerifyStep[];

  // Model banner
  modelReady: string;
  modelLoading: string;
  modelRulesActiveHint: string;
  modelFallback: string;
  modelInitFailedFallback: string;

  // Mapping drawer
  mappingDrawerDesc: string;
  mappingNotice: string;
  mappingSearchPlaceholder: string;
  mappingEmpty: string;
  mappingDeleteAria: string;
  mappingClearConfirmDesc: string; // {count}
  mappingConfirmClear: string;
  mappingExportFilenamePrefix: string; // e.g. 'yinmo-mapping' | 'docveil-mapping'
  mappingImportSuccess: string; // {count}
  mappingImportInvalid: string;
  mappingImportNoEntries: string;
  exportJson: string;
  importJson: string;
  newTask: string;
  clearMapping: string;

  // Rules page
  rulesPageTitle: string;
  rulesPageDesc: string;
  resetDefaults: string;
  enableAll: string;
  disableAll: string;
  whitelistTitle: string;
  customTermsTitle: string;
  customCategoryLabel: string;
  rulesSearchPlaceholder: string;
  rulesOnlyEnabled: string;
  rulesEnabledSummary: string; // {enabled} {total}
  rulesPresetLabel: string;
  rulesResetConfirmTitle: string;
  rulesResetConfirmDesc: string;
  rulesResetConfirmAction: string;
  rulesTermCount: string; // {count}

  // Source pane & Workbench
  importFile: string;
  fillDemo: string;
  demoModeBadge: string;
  clear: string;
  charsUnit: string;
  textareaPlaceholder: string;
  emptyDropTitle: string;
  emptyDropSubtitle: string;
  emptyDropAction: string;
  sourceBottomHint: string;
  warnLegacyDoc: string; // {files}
  warnLegacySheet: string; // {files}
  warnOversized: string; // {files}
  warnUnsupported: string; // {files}
  warnOnlyDocBatchAppend: string; // {files}
  replaceBatchWithTextTitle: string;
  replaceBatchWithTextDesc: string;
  replaceBatchWithSheetTitle: string;
  replaceBatchWithSheetDesc: string;
  replaceDemoTitle: string;
  replaceDemoDesc: string;
  confirmReplace: string;
  unsupportedFileTitle: string;
  unsupportedFileFallbackDesc: string;
  replaceContentTitle: string;
  replaceContentWithDocsDesc: string; // {count}
  gotIt: string;
  sourceTip: string;

  // Review pane & Redaction pill
  copyRedacted: string;
  copied: string;
  exportRedacted: string;
  exportCurrentDoc: string;
  exportAllDocsZip: string; // {count}
  reviewView: string;
  docxReviewView: string;
  layoutPreviewView: string;
  entitiesView: string;
  footerNotice: string;
  reviewEmptyHint: string;
  entitiesEmpty: string;
  allFilter: string;
  keepAll: string;
  redactAll: string;
  editOrWhitelistTitle: string;
  placeholderEmptyError: string;
  placeholderConflictError: string;
  customPlaceholderLabel: string;
  applyCustomPlaceholder: string;
  addToWhitelist: string;
  pillTooltipRedact: string; // {original}
  pillTooltipKeep: string; // {placeholder}
  maskedCountBadge: string; // {masked}/{total}
  keptTag: string;
  copiedDemoToast: string;
  copiedToast: string;
  exportedWithGlossaryToast: string; // {count} {glossaryCount}
  exportedDocsToast: string; // {count}
  exportFailedToast: string;
  crossSegmentError: string;
  crossSyntaxError: string;
  maskedSummary: string; // {masked} {total}
  editLabelPrefix: string;
  renameAction: string;
  whitelistShort: string;
  goToRestore: string;
  includeExportGlossaryBundle: string;
  keepAllCategory: string;
  redactAllCategory: string;

  // Manual mark popover
  manualMarkTitle: string;
  manualMarkAllInDoc: string;
  manualMarkSubmit: string;

  // Docx batch sidebar & viewers
  docxBatchFilesTitle: string; // {count}
  docxBatchSidebarTitle: string;
  docxSidebarCollapseAria: string;
  docxSidebarExpandAria: string;
  docxAddMore: string;
  docxAddShort: string;
  docxClearButtonTitle: string;
  docxParsingShort: string;
  docxDetectingShort: string;
  docxFailedShort: string;
  docxHitCount: string; // {count}
  docxRemoveDocAria: string;
  docxBatchTotalMasked: string;
  docxBatchSidebarHint: string;
  docxBackToText: string;
  docxClearBatchTitle: string;
  docxClearBatchDesc: string;
  docxClearBatchConfirm: string;
  docxParsingStructure: string;
  docxRenderingSource: string;
  docxParseFailed: string;
  docxSourceParseFailed: string;
  docxImageNotice: string;
  docxReviewImageNotice: string;
  docxRedactedPreviewImageNotice: string;
  docxRedactedPreviewCommentNotice: string;
  docxGeneratingPreview: string;
  docxPreviewRenderFailed: string;
  docxSourceRenderFailed: string;
  docxAuxHeader: string;
  docxAuxFooter: string;
  docxAuxComments: string;
  docxAuxFootnotes: string;
  docxAuxEndnotes: string;

  // Text / Markdown document viewers
  docParsing: string;
  docParsingContent: string;
  docParseFailed: string;
  docEmpty: string;
  mdImageNotice: string;
  mdFrontmatterTitle: string;
  mdExternalImagePlaceholder: string;
  mdLocalImagePlaceholder: string;
  mdLinkTargetLabel: string;

  // Spreadsheet workbench
  sheetHeaderRowsLabel: string;
  sheetHiddenBadge: string;
  sheetShuffleIds: string;
  sheetStaticValues: string;
  sheetIncludeGlossary: string;
  sheetPreviewModeAria: string;
  sheetPreviewRedacted: string;
  sheetPreviewOriginal: string;
  sheetExportRedacted: string;
  sheetClickHeaderHint: string;
  sheetPolicyRedactColumn: string;
  sheetPolicyFormatPreserving: string;
  sheetPolicyContentScan: string;
  sheetPolicyKeep: string;
  sheetCustomPrefixOption: string;
  sheetPrefixPlaceholder: string;
  sheetAffineOption: string;
  sheetDateShiftOption: string;
  sheetEnableNer: string;
  sheetRiskBadge: string;
  sheetRiskHint: string; // {category} {count} {sample}
  sheetTruncationWarning: string;
  sheetFormulaNotice: string;
  sheetOver1000Title: string;
  sheetOver1000Desc: string; // {count}
  sheetSaveToVault: string;
  sheetExportGlossaryOnly: string;
  sheetProcessingParsing: string;
  sheetProcessingScanning: string;
  sheetProcessingMaterializing: string;

  // Restore page & previews
  restorePlaceholder: string;
  copyRestored: string;
  restoreCopiedToast: string;
  exportRestored: string;
  exportCurrentDocx: string;
  exportAllDocxZip: string; // {count}
  importRestoreFiles: string;
  restoreImportButton: string;
  importGlossary: string;
  importedGlossaryBadge: string;
  clearImportedGlossary: string;
  backToTextRestore: string;
  addMoreDocx: string;
  fullwidthCompat: string;
  highlightRestored: string;
  restorePreviewTitle: string;
  restoreUpdatingPreview: string;
  restoreCommentNotice: string; // {count}
  restoreReadonlyHint: string;
  restoreUnmatchedLabel: string;
  restorePlaceholderCountHeader: string; // {matched} {total}
  restoreInlineInputPlaceholder: string;
  restoreSourceOverride: string;
  restoreSourceGlossary: string;
  restoreResetOverride: string;
  restoreEditValue: string;
  restoreNoPlaceholders: string;
  restoreTextNoPlaceholders: string;
  restoreEmptyPreview: string;
  restoreParsingDocx: string;
  restoreRenderingWord: string;
  restoreRenderWordFailed: string;
  restoreReplaceTitle: string;
  restoreReplaceDesc: string; // {count}
  restoreReplaceSpreadsheetTitle: string;
  restoreReplaceSpreadsheetDesc: string; // {count}
  restoreReplaceConfirm: string;
  restoreCancel: string;
  restoreGlossaryLoadedNotice: string; // {fileName} {count}

  // Spreadsheet restore workspace
  sheetRestoreParsing: string;
  sheetRestoreExportSingle: string;
  sheetRestoreExportCurrent: string;
  sheetRestoreExportAllZip: string; // {count}
  sheetRestoreBackToText: string;
  sheetRestoreAddFiles: string;
  sheetRestoreTransformsTitle: string;
  sheetRestoreUnmatchedCount: string; // {count}
  sheetRestoreAutoMatched: string;
  sheetRestoreUnbound: string;
  sheetRestoreSkipColumn: string;
  sheetRestoreCategoriesTitle: string;
  sheetRestoreEmpty: string;

  // Export bundle filenames & CSV headers
  exportFileRedactedSuffix: string; // e.g. '_已脱敏' | '_redacted'
  exportFileRestoredSuffix: string; // e.g. '_已还原' | '_restored'
  exportGlossaryJsonName: string; // e.g. '导出词表.json' | 'export-glossary.json'
  exportGlossaryCsvName: string; // e.g. '导出词表.csv' | 'export-glossary.csv'
  exportGlossaryCsvHeaders: [string, string, string, string, string];
  exportZipDocRedactedPrefix: string; // e.g. '隐墨_脱敏导出' | 'DocVeil_Redacted'
  exportZipDocRestoredPrefix: string; // e.g. '隐墨_还原导出' | 'DocVeil_Restored'
  exportZipSheetRedactedPrefix: string; // e.g. '隐墨_表格脱敏导出' | 'DocVeil_Spreadsheet_Redacted'
  exportZipSheetRestoredPrefix: string; // e.g. '隐墨_表格还原导出' | 'DocVeil_Spreadsheet_Restored'

  // Workbench parse & restore warnings
  docParseInvalidFailed: string; // {kind}
  restoreWarningLegacyDoc: string; // {files}
  restoreWarningLegacySheet: string; // {files}
  restoreWarningOversized: string; // {files}
  restoreWarningInvalidGlossary: string; // {files}
  restoreWarningUnsupported: string; // {files}
  restoreListSeparator: string;
  restoreClauseSeparator: string;
  restorePreviewFailedFallback: string;
  restoreExportFailedFallback: string;
  restoreRemoveDocTooltip: string;

  // Additional spreadsheet workbench
  sheetBack: string;
  sheetBackConfirmTitle: string;
  sheetBackConfirmDesc: string;
  sheetBackConfirmAction: string;
  sheetTogglePoliciesShow: string;
  sheetTogglePoliciesHide: string;
  sheetPoliciesCount: string; // {active} {total}
  sheetAdd: string;
  sheetHeaderOverrideHint: string;
  sheetStaticValuesFormulaHint: string; // {total} {affectedPart}
  sheetStaticValuesAffectedPart: string; // {affected}
  sheetFormatPreservingHint: string;
  sheetRiskTooltip: string; // {count} {sample}
  sheetRiskLabel: string;
  sheetTransformAffine: string;
  sheetTransformDateShift: string;
  sheetTransformParamPreview: string; // {summary}
  sheetHeaderOverrideTip: string;
  sheetFooterDimensions: string; // {rows} {cols}
  sheetStageParsing: string;
  sheetStageScanning: string;
  sheetStageMaterializing: string;
  sheetFooterStats: string; // {mappings} {newCount} {transforms}
  sheetLegacyFormatWarning: string; // {files}
  sheetParseFailedFallback: string;
  sheetExportFailedFallback: string;
  sheetRowCountBadge: string; // {count}
  sheetNerModelNotReadyTip: string;
  sheetParsingLabel: string;
  sheetVaultModalTitle: string;
  sheetVaultModalDesc: string; // {count}
  sheetVaultModalConfirm: string;
  sheetVaultModalCancel: string;

  // Additional spreadsheet restore workspace keys
  sheetRestoreTransformsHeader: string; // {count}
  sheetRestoreKindAffine: string;
  sheetRestoreKindDateShift: string;
  sheetRestoreTargetColLabel: string;
  sheetRestoreUnmatchedSelectOption: string;
  sheetRestoreByCategoryTitle: string;
  sheetRestoreByColumnTitle: string;
  sheetRestoreSearchTitle: string;
  sheetRestoreUnmatchedOnly: string;
  sheetRestoreSearchPlaceholder: string;
  sheetRestoreNoSearchMatches: string;
  sheetRestoreExportFailedFallback: string;
  sheetRestoreCategoryStats: string; // {count} {occ}
  sheetRestoreColUnmatchedBadge: string; // {count}
  sheetRestoreTruncatedHint: string; // {shown} {total}
}
