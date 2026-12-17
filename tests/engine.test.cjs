'use strict';

// Run with node --test tests/engine.test.cjs. All inputs are synthetic JSONL.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const filename = join(__dirname, '..', 'src', 'engine.js');
const engine = readFileSync(filename, 'utf8');
const record = (patch = {}) => ({
  uid: 'sample_0001', problem_id: 'p001', problem_group_id: 'example_A',
  domain: 'geometry', dataset: 'geometry_fixture', source: 'model_x', split: 'train',
  proof_label: 'incorrect', label_source: 'human_confirmed',
  statement: '<题目>', steps: ['第1步', '第2步'], gold: [1, -1], ...patch,
});
const jsonl = (...items) => items.map(item => JSON.stringify(item)).join('\n');

function scan(raw) {
  // Use a new realm per case to avoid sharing parser state across tests.
  const result = vm.runInNewContext(engine + '\n;scan(__testInput)', { __testInput: raw },
    { filename, timeout: 3000 });
  assert.equal(result.total, raw.split(/\r\n|\r|\n/).filter(s => s.trim()).length, '非空行计数');
  assert.ok(Array.isArray(result.rows), 'rows 应为数组');
  assert.ok(Array.isArray(result.issues), 'issues 应为数组');
  for (const issue of result.issues) {
    assert.match(issue.rule, /^EG-0[1-5]$/);
    assert.ok(['bad', 'warn'].includes(issue.level));
    assert.ok(Array.isArray(issue.lines));
  }
  return result;
}

// Match affected lines regardless of how the scanner groups multiple issues.
function expectRule(result, rule, lines, level = 'bad') {
  const matches = Array.from(result.issues).filter(issue => issue.rule === rule);
  assert.ok(matches.length, '缺少 ' + rule + '，实际为 ' + JSON.stringify(result.issues));
  for (const issue of matches) assert.equal(issue.level, level, rule + ' 严重程度');
  if (lines) {
    const found = [...new Set(matches.flatMap(issue => issue.lines))].sort((a, b) => a - b);
    assert.deepEqual(found, lines, rule + ' 受影响的行号');
  }
}

test('合法样本及数字 0 不产生问题', () => {
  const result = scan(jsonl(record({ steps: ['甲', '乙', '丙'], gold: [1, 0, -1] })));
  assert.equal(result.rows.length, 1);
  assert.equal(result.issues.length, 0);
});

for (const [name, raw] of [['空文件', ''], ['仅含空白', ' \r\n\t\r\n']]) {
  test('EG-01 ' + name + ' 阻断', () => {
    const result = scan(raw);
    expectRule(result, 'EG-01');
    assert.equal(result.rows.length, 0);
  });
}

test('EG-01 跳过空行，保留物理行号，错误行之后仍能读取合法样本', () => {
  const result = scan(' \r\n{"uid":\r\n\r\n' + jsonl(record()) + '\r\n{bad}\r\n');
  expectRule(result, 'EG-01', [2, 5]);
  assert.equal(result.rows.length, 1);
});

for (const [name, value] of [['数组', []], ['null', null], ['数字', 42], ['字符串', '样本']]) {
  test('EG-02 顶层为' + name, () => {
    const result = scan(jsonl(value));
    expectRule(result, 'EG-02', [1]);
    assert.equal(result.rows.length, 0);
  });
}

for (const field of Object.keys(record())) {
  test('EG-02 缺少必填字段 ' + field, () => {
    const sample = record();
    delete sample[field];
    const result = scan(jsonl(sample));
    expectRule(result, 'EG-02', [1]);
    if (field === 'label_source') assert.equal(result.rows.length, 1);
  });
}

for (const [name, patch] of [
  ['无效 split', { split: 'holdout' }],
  ['steps 为分隔字符串', { steps: '第1步|第2步' }],
  ['gold 为分隔字符串', { gold: '1,-1' }],
  ['steps 比 gold 长', { gold: [1] }],
  ['gold 比 steps 长', { steps: ['第1步'] }],
]) {
  test('EG-02 ' + name, () => expectRule(scan(jsonl(record(patch))), 'EG-02', [1]));
}

test('EG-02 来源显式未记录，仍保留可检查的逐步数据', () => {
  const result = scan(jsonl(record({ label_source: 'not_recorded_in_delivery' })));
  expectRule(result, 'EG-02', [1]);
  assert.equal(result.rows.length, 1);
});

for (const value of [2, -2, 0.5, '1', '0', '-1', 'null', true, false, [], {}]) {
  test('EG-03 拒绝错误标签 ' + JSON.stringify(value), () => {
    const result = scan(jsonl(record({ gold: [value, -1] })));
    expectRule(result, 'EG-03', [1]);
    assert.ok(!result.issues.some(i => i.rule === 'EG-05'), '非法值不得当作显式 null');
  });
}

for (const [a, b] of [['train', 'dev'], ['train', 'test'], ['dev', 'test']]) {
  test('EG-04 同组跨 ' + a + '/' + b + '，两行都受影响', () => {
    const result = scan(jsonl(record({ split: a }), record({
      uid: 'sample_0002', problem_id: 'p002', split: b,
    })));
    expectRule(result, 'EG-04', [1, 2]);
  });
}

test('EG-04 同组同分区、不同组跨分区均不报泄漏', () => {
  const result = scan(jsonl(record(), record({ uid: 'sample_0002' }), record({
    uid: 'sample_0003', problem_id: 'p003', problem_group_id: 'example_B', split: 'test',
  })));
  assert.equal(result.rows.length, 3);
  assert.equal(result.issues.length, 0);
});

for (const split of ['train', 'dev', 'test']) {
  test('EG-05 显式 null 在 ' + split + ' 中的严重程度', () => {
    const result = scan(jsonl(record({ split, gold: [null, -1] })));
    expectRule(result, 'EG-05', [1], split === 'train' ? 'warn' : 'bad');
    assert.ok(result.issues.every(issue => issue.rule === 'EG-05'));
    assert.equal(result.rows.length, 1);
  });
}

test('缺少标签来源时仍检测非法标签', () => {
  const result = scan(jsonl(record({ label_source: undefined, gold: ['1', -1] })));
  expectRule(result, 'EG-02', [1]);
  expectRule(result, 'EG-03', [1]);
});

test('标签来源缺失或未记录时仍检查跨分区和空标签，忽略中间空行', () => {
  const result = scan(jsonl(record({ label_source: undefined })) + '\n\n' + jsonl(record({
    uid: 'sample_0002', split: 'test', label_source: 'not_recorded_in_delivery', gold: [null, -1],
  })));
  assert.equal(result.rows.length, 2);
  expectRule(result, 'EG-02', [1, 3]);
  expectRule(result, 'EG-04', [1, 3]);
  expectRule(result, 'EG-05', [3]);
});

// Keep expected results independent of the demo report and its own labels.
const fixture = name => readFileSync(join(__dirname, '..', 'examples', name + '.jsonl'), 'utf8');
const gapRows = result => Array.from(result.rows).filter(r => r.gaps.length);

test('初检样例含 16 份合成记录，两项阻断规则和一项警告规则', () => {
  const r = scan(fixture('inspection'));
  assert.equal(r.synthetic, true);
  assert.equal(r.total, 16);
  assert.deepEqual(Array.from(r.versions), ['DEMO-01']);
  assert.deepEqual(Array.from(r.counts), [16,16,16,16,16]);
  assert.equal(r.issues.length, 10);
  expectRule(r, 'EG-02', [14]);
  expectRule(r, 'EG-04', [12,13]);
  expectRule(r, 'EG-05', [1,2,3,4,5,6,7,8], 'warn');
});

test('初检 8 份共 24 步缺标，4 份命中 11 步，整份反馈覆盖 12 步', () => {
  const gaps = gapRows(scan(fixture('inspection')));
  assert.equal(gaps.length, 8);
  assert.equal(gaps.reduce((sum, r) => sum + r.gaps.length, 0), 24);
  const hits = gaps.filter(r => r.after);
  assert.deepEqual(hits.map(r => r.name), ['GEO-001','GEO-003','GEO-005','GEO-008']);
  assert.equal(hits.reduce((sum, r) => sum + r.afterGaps.length, 0), 11);
  assert.equal(hits.reduce((sum, r) => sum + r.gaps.length, 0), 12);
  assert.equal(new Set(gaps.map(r => r.pattern)).size, 2);
  assert.equal(gaps.filter(r => r.untilEnd && r.gaps[0] === 7).length, 6);
  assert.equal(gaps.filter(r => r.spans.length === 2).length, 2);
});

test('复检样例保留 16 个 UID 且五项均覆盖，未再命中问题', () => {
  const before = scan(fixture('inspection'));
  const after = scan(fixture('rechecked'));
  assert.deepEqual(Array.from(after.rows, r => r.name), Array.from(before.rows, r => r.name));
  assert.equal(after.synthetic, true);
  assert.deepEqual(Array.from(after.versions), ['DEMO-02']);
  assert.deepEqual(Array.from(after.counts), [16,16,16,16,16]);
  assert.equal(after.issues.length, 0);
});

test('三行样例无版本，保留显式空标签与标签来源缺失', () => {
  const testData = scan(fixture('sample'));
  assert.equal(testData.synthetic, true);
  assert.equal(testData.total, 3);
  assert.equal(testData.versions.length, 0);
  expectRule(testData, 'EG-02', [3]);
  expectRule(testData, 'EG-05', [1], 'warn');
  assert.deepEqual(Array.from(testData.issues.find(i => i.rule === 'EG-05').steps), [3,4]);
});

test('GEO-008 缺标跨越第 4 步错误，复检补齐缺标并保留已标错误', () => {
  const row = name => scan(fixture(name)).rows.find(r => r.name === 'GEO-008');
  const before = row('inspection'), after = row('rechecked');
  assert.deepEqual(Array.from(before.gaps), [2, 6, 7]);
  assert.deepEqual(Array.from(before.afterGaps), [6, 7]);
  assert.equal(before.err, 4);
  assert.equal(before.known, false);
  assert.equal(after.known, true);
  assert.equal(after.err, 4);
  assert.equal(after.after, false);
  assert.deepEqual(Array.from(after.steps, s => s.label), [1, 1, 1, -1, 1, 1, 1, 1, 1]);
  assert.deepEqual(Array.from(before.steps, s => s.text), Array.from(after.steps, s => s.text));
});

for (const [name, gold, known, hits] of [
  ['A 连续缺标', [1, -1, null, null], true, [3, 4]],
  ['B 首错未定，仍能定位后续缺标', [1, null, -1, null], false, [4]],
  ['C 无已标错误', [1, null, 1, null], false, []],
  ['D 全部缺标', [null, null, null], false, []],
  ['E 有效标签 0 不影响首错定位', [1, 0, -1, 1, null], true, [5]],
  ['仅已标错误前缺标', [null, 1, -1], false, []],
  ['错误起于第一步，跨多个错误不重复计数', [-1, null, -1, 0, null], true, [2, 5]],
  ['首错确定且没有缺标', [1, -1, 1], true, []],
  ['字符串 -1 不能作为已标错误', [1, '-1', null], false, []],
]) {
  test('已标错误后的缺标 · ' + name, () => {
    const result = scan(jsonl(record({ steps: gold.map((_, i) => '步骤 ' + (i + 1)), gold })));
    const row = result.rows[0];
    assert.equal(row.known, known);
    assert.equal(row.after, hits.length > 0);
    assert.deepEqual(Array.from(row.afterGaps), hits);
    const gaps = gold.flatMap((label, i) => label === null ? [i + 1] : []);
    assert.deepEqual(Array.from(row.gaps), gaps);
    const issue = result.issues.find(x => x.rule === 'EG-05');
    assert.deepEqual(Array.from(issue?.steps ?? []), gaps);
    if (gold.includes('-1')) expectRule(result, 'EG-03', [1]);
  });
}

test('首个错误标签前已有缺标或非法值，首错未定仍命中后续空标签', () => {
  const r = scan(jsonl(...[null, '0', 2].map(v => record({
    steps:['第一步','第二步','第三步'], gold:[v, -1, null]
  }))));
  assert.equal(r.rows.length, 3);
  assert.ok(r.rows.every(row => row.after && !row.known));
  for (const row of r.rows) assert.deepEqual(Array.from(row.afterGaps), [3]);
  expectRule(r, 'EG-03', [2, 3]);
});

test('文件开头的 BOM 和混合换行不会偏移原始问题行号', () => {
  const r = scan('\uFEFF' + JSON.stringify(record()) + '\r\n\r{bad}\n' + JSON.stringify(record({label_source:''})));
  expectRule(r, 'EG-01', [3]);
  expectRule(r, 'EG-02', [4]);
});
