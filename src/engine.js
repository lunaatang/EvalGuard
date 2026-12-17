// EvalGuard v0.2.2 · deterministic checks over one local batch.
const ruleNames = ['JSONL 解析', '必填字段与结构', '逐步标签取值', '同题组跨集合', '部分步骤没有标签', '跨批次比对', '翻译关联', '近似重复'];
const fields = ['uid', 'problem_id', 'problem_group_id', 'domain', 'dataset', 'source', 'split', 'proof_label', 'label_source', 'statement'];
const labelsOK = v => v === null || v === 1 || v === 0 || v === -1;
const filled = v => typeof v === 'string' && v.trim().length > 0;
const validSplit = v => ['train', 'dev', 'test'].includes(v);
const sourceMissing = v => !filled(v) || v.trim().toLowerCase() === 'not_recorded_in_delivery';
function scan(raw) {
  const issues = [],
    rows = [],
    keys = new Map(),
    meta = [],
    versionSet = new Set(),
    counts = [0, 0, 0, 0, 0];
  let total = 0,
    versionCount = 0,
    syntheticRows = 0;
  const add = (num, lines, msg, extra = {}, level = 'bad') => issues.push({
    rule: 'EG-0' + num,
    level,
    lines,
    message: msg,
    ...extra
  });
  for (const [offset, line] of raw.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).entries()) {
    if (!line.trim()) continue;
    let r,
      ln = offset + 1;
    total++;
    counts[0]++;
    try {
      r = JSON.parse(line);
    } catch {
      add(1, [ln], '无法解析这一行。请检查引号、逗号和换行，每行仅放一条完整 JSON。');
      continue;
    }
    counts[1]++;
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      add(2, [ln], '这一行需要是一个 JSON 对象。');
      continue;
    }
    if (r.synthetic === true) syntheticRows++;
    if (filled(r.data_version)) {
      versionSet.add(r.data_version.trim());
      versionCount++;
    }
    const uid = filled(r.uid) ? r.uid.trim() : '';
    const base = {
      uid,
      split: validSplit(r.split) ? r.split : null
    };
    let defects = fields.filter(k => k !== 'label_source' && !filled(r[k])).map(k => k + ' 缺失或不是非空字符串');
    if (filled(r.split) && !validSplit(r.split)) defects.push('split 应为 train / dev / test');
    if (sourceMissing(r.label_source)) defects.push('标签来源缺失，需补全 label_source');
    const stepsOK = Array.isArray(r.steps) && r.steps.length > 0 && r.steps.every(filled);
    if (!stepsOK) defects.push('steps 应为非空文本数组，每步都要有内容');
    const hasGold = Array.isArray(r.gold);
    if (!hasGold) defects.push('gold 缺失或不是数组');else if (Array.isArray(r.steps) && r.gold.length !== r.steps.length) defects.push('steps 与 gold 长度不一致（' + r.steps.length + ' / ' + r.gold.length + '）');
    if (defects.length) add(2, [ln], defects.join('，'), {
      ...base,
      missing_source: sourceMissing(r.label_source)
    });
    if (filled(r.problem_group_id) && validSplit(r.split)) {
      counts[3]++;
      let id = r.problem_group_id.trim();
      if (!keys.has(id)) keys.set(id, []);
      keys.get(id).push({
        uid,
        line: ln,
        split: r.split
      });
    }
    if (filled(r.dataset) && filled(r.source)) {
      meta.push({
        dataset: r.dataset.trim(),
        source: r.source.trim(),
        result: r.proof_label
      });
    }
    if (!hasGold) continue;
    counts[2]++;
    let invalid = [],
      missing = [];
    r.gold.forEach((v, j) => {
      if (!labelsOK(v)) invalid.push(j + 1);
      if (v === null) missing.push(j + 1);
    });
    if (invalid.length) add(3, [ln], '第 ' + invalid.join('、') + ' 步取值非法。只接受数字 −1、0、1 和显式 null。', {
      ...base,
      steps: invalid
    });
    if (!stepsOK || r.steps.length !== r.gold.length || !validSplit(r.split)) continue;
    counts[4]++;
    if (missing.length) add(5, [ln], '第 ' + rangesText(spansOf(missing)) + ' 步缺标', {
      ...base,
      steps: missing
    }, r.split === 'train' ? 'warn' : 'bad');
    // Earlier gaps or invalid values obscure the true first error, but later gaps still qualify.
    const err = r.gold.indexOf(-1) + 1,
      afterGaps = err > 0 ? missing.filter(step => step > err) : [],
      spans = spansOf(missing),
      first = missing[0],
      untilEnd = spans.length === 1 && spans[0][1] === r.steps.length;
    const known = err > 0 && (!first || err < first) && (!invalid.length || err < invalid[0]);
    const shape = !missing.length ? '标签完整' : spans.length > 1 ? '分段缺标' : untilEnd ? '从第 ' + first + ' 步连续缺到末尾' : '第 ' + rangesText(spans) + ' 步缺标';
    const safe = k => filled(r[k]) ? r[k].trim() : '';
    rows.push({
      uid: 'r' + ln,
      name: uid,
      line: ln,
      group: safe('problem_group_id'),
      problem: safe('problem_id'),
      dataset: safe('dataset'),
      domain: safe('domain'),
      source: safe('source'),
      split: r.split,
      origin: sourceMissing(r.label_source) ? '未记录' : r.label_source.trim(),
      question: safe('statement'),
      steps: r.steps.map((text, j) => ({
        text,
        label: labelsOK(r.gold[j]) ? r.gold[j] : 'invalid'
      })),
      invalid,
      gaps: missing,
      err,
      afterGaps,
      after: afterGaps.length > 0,
      known,
      spans,
      range: rangesText(spans),
      shape,
      untilEnd,
      pattern: JSON.stringify([safe('dataset'), r.split, shape, ...(!safe('dataset') ? [ln] : [])])
    });
  }
  if (!total) add(1, [], '文件中没有可检查的非空记录。');
  for (const [group, entries] of keys) {
    const splits = [...new Set(entries.map(m => m.split))];
    if (splits.length > 1) add(4, entries.map(m => m.line), '题组 ' + group + ' 同时出现在 ' + splits.join(' / '), {
      group,
      entries
    });
  }
  // Report source counts as supplied. Step validity is a separate question.
  const origins = new Map();
  for (let {
    dataset,
    source,
    result
  } of meta) {
    const key = JSON.stringify([dataset, source]);
    if (!origins.has(key)) origins.set(key, {
      dataset,
      source,
      a: 0,
      b: 0,
      u: 0
    });
    origins.get(key)[result === 'correct_complete' ? 'a' : result === 'incorrect' ? 'b' : 'u']++;
  }
  const versions = [...versionSet];
  return {
    synthetic: total > 0 && syntheticRows === total,
    total,
    rows,
    issues,
    counts,
    versions,
    versionCount,
    origins: [...origins.values()],
    metaCount: meta.length
  };
}
function spansOf(gaps) {
  const spans = [];
  for (let j of gaps) {
    let r = spans.at(-1);
    if (r && r[1] === j - 1) r[1] = j;else spans.push([j, j]);
  }
  return spans;
}
function rangesText(spans) {
  return spans.map(([a, b]) => a === b ? String(a) : a + '–' + b).join('、');
}
