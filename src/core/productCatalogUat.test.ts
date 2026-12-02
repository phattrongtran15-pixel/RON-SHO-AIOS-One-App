import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildRonShoCatalogAndUatWorkbook,
  exportRonShoCatalogAndUatExcelBytes,
  RONSHO_FEATURE_CATALOG,
  RONSHO_UAT_TEST_CASES,
  summarizeUatProgress,
} from './productCatalogUat';

test('RONSHO_FEATURE_CATALOG covers all 9 modules with unique IDs and complete operational guidance', () => {
  assert.ok(RONSHO_FEATURE_CATALOG.length >= 35, 'Expected comprehensive feature inventory');
  const ids = new Set<string>();
  const modules = new Set<string>();
  for (const item of RONSHO_FEATURE_CATALOG) {
    assert.ok(!ids.has(item.id), `Duplicate feature id: ${item.id}`);
    ids.add(item.id);
    modules.add(item.moduleId);
    assert.ok(item.name.trim().length > 3);
    assert.ok(item.capability.trim().length > 10);
    assert.ok(item.howToOperate.trim().length > 10);
    assert.ok(item.allowedRoles.trim().length > 2);
  }
  assert.equal(modules.size, 9, 'All 9 product modules must be represented');
});

test('RONSHO_UAT_TEST_CASES links every operational test case to a valid catalog feature with actionable steps', () => {
  assert.equal(RONSHO_UAT_TEST_CASES.length, 30);
  const featureIds = new Set(RONSHO_FEATURE_CATALOG.map((f) => f.id));
  const testIds = new Set<string>();
  let p0Count = 0;

  for (const tc of RONSHO_UAT_TEST_CASES) {
    assert.ok(!testIds.has(tc.id), `Duplicate UAT id: ${tc.id}`);
    testIds.add(tc.id);
    assert.ok(featureIds.has(tc.featureId), `Unknown featureId ${tc.featureId} on ${tc.id}`);
    assert.ok(tc.steps.includes('1.'), `${tc.id} should contain numbered steps`);
    assert.ok(tc.expectedResult.trim().length > 10);
    if (tc.priority === 'P0 - Bắt buộc') p0Count++;
  }
  assert.ok(p0Count >= 12, 'Should have substantial P0 core operational coverage');
});

test('summarizeUatProgress accurately counts pass, fail, pending, and P0 completion', () => {
  const summary = summarizeUatProgress({
    'UAT-01': { status: 'Đạt', note: 'OK', testedAt: '01/12/2026' },
    'UAT-02': { status: 'Chưa đạt', note: 'Cần chỉnh', testedAt: '01/12/2026' },
  });
  assert.equal(summary.totalTests, 30);
  assert.equal(summary.passed, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.pending, 28);
  assert.equal(summary.p0Passed, 1);
});

test('buildRonShoCatalogAndUatWorkbook and exportRonShoCatalogAndUatExcelBytes generate a valid 4-sheet .xlsx file with live formulas and UAT marks', () => {
  const bytes = exportRonShoCatalogAndUatExcelBytes({
    uatRecords: {
      'UAT-01': { status: 'Đạt', note: 'Gõ tiếng Việt mượt', testedAt: '01/12/2026' },
      'UAT-18': { status: 'Đạt', note: 'Pipeline 3 bước chạy ổn', testedAt: '01/12/2026' },
    },
    exportedBy: 'Anh Ron',
  });

  assert.ok(bytes.byteLength > 8000, 'Expected non-trivial XLSX binary size');

  const parsed = XLSX.read(bytes, { type: 'array' });
  assert.deepEqual(parsed.SheetNames, [
    'Tong_Quan_UAT',
    'Danh_Muc_Chuc_Nang',
    'Bai_Test_Van_Hanh_UAT',
    '30_Checkpoints_Ship',
  ]);

  const summarySheet = parsed.Sheets['Tong_Quan_UAT'];
  assert.ok(summarySheet['B6']?.f?.includes('COUNTA(Danh_Muc_Chuc_Nang!'));
  assert.ok(summarySheet['B9']?.f?.includes('COUNTIF(Bai_Test_Van_Hanh_UAT!'));

  const uatRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    parsed.Sheets['Bai_Test_Van_Hanh_UAT'],
  );
  assert.equal(uatRows.length, 30);
  const uat01 = uatRows.find((r) => r['Mã Test'] === 'UAT-01');
  assert.equal(uat01?.['Kết quả thực tế (Đạt / Chưa đạt / Chưa test)'], 'Đạt');
  assert.equal(uat01?.['Ghi chú thực tế của người kiểm thử'], 'Gõ tiếng Việt mượt');

  const wb = buildRonShoCatalogAndUatWorkbook();
  const cpRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wb.Sheets['30_Checkpoints_Ship'],
  );
  assert.equal(cpRows.length, 30);
});
