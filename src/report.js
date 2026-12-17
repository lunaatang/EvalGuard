// Report state, coverage, task routing and descriptive source statistics.
const small = matchMedia('(max-width:740px)');
let downloadRequested = false;
let basket = {},
  dirty = false,
  wide = false,
  queueTab = 'all',
  toastTimer,
  mainY = 0,
  railY = 0,
  formInfo = null,
  lastFocus = null;
let R,
  D,
  gaps,
  allIssues,
  byKey,
  patterns,
  report,
  runs = 0;
const byId = id => byKey.get(id);
const defaultState = {
  page: 'home',
  mode: 'all',
  q: '',
  uid: '',
  step: 1,
  sort: 'down',
  all: false,
  group: ''
};
let st = {
  ...defaultState
};
const statusName = {
  bad: '阻断',
  warn: '警告',
  pass: '通过',
  info: '未执行',
  part: '部分检查'
};
const splitText = v => ({
  train: '训练集',
  test: '测试集',
  dev: '开发集'
})[v];
const len = a => a.reduce((s, p) => s + p.gaps.length, 0);
const display = p => p.name || '第 ' + p.line + ' 行 · 无 UID';
const vText = () => report.data_version || (R.versions.length > 1 ? '多版本' : R.versions.length ? '版本不完整' : '版本未提供');
const reportLabel = () => esc(report.file_name) + ' · ' + esc(vText());
const footer = () => `<footer class="row between"><span>${i('LockKeyhole', 13)}　仅在本机处理 · 刷新将清除导入内容与反馈</span><span>EvalGuard v0.2.2　/　试运行</span></footer>`;
const nRule = j => 'EG-0' + (j + 1);
function activate(raw, file, declared, demo, hash, initial = false) {
  const r = scan(raw);
  demo = demo || r.synthetic;
  const ver = r.versions.length === 1 && r.total === r.versionCount ? r.versions[0] : null;
  if (declared && r.versions.some(v => v !== declared)) throw new Error('手填版本与记录中的 data_version 不同。请核实后重试，或清空手填版本。');
  const stamp = new Date().toISOString(),
    code = Array.from(crypto.getRandomValues(new Uint8Array(6)), v => v.toString(16).padStart(2, '0')).join('');
  report = {
    report_id: 'EG-' + code.toUpperCase(),
    file_name: file,
    data_version: declared || ver,
    version_source: declared ? '手动填写' : ver ? 'data_version' : '未确定',
    file_versions: r.versions,
    versioned_rows: r.versionCount,
    sha256: hash || null,
    generated_at: stamp,
    tool_version: '0.2.2',
    demo
  };
  R = r;
  D = R.rows;
  gaps = D.filter(p => p.gaps.length);
  byKey = new Map(D.map(p => [p.uid, p]));
  patterns = new Map();
  for (let p of gaps) {
    if (!patterns.has(p.pattern)) patterns.set(p.pattern, []);
    patterns.get(p.pattern).push(p);
  }
  allIssues = taskGroups();
  basket = {};
  dirty = false;
  downloadRequested = false;
  wide = false;
  queueTab = 'all';
  mainY = 0;
  railY = 0;
  formInfo = null;
  st = {
    ...defaultState
  };
  runs++;
  if (layer.open) layer.close();
  if (initial) readHash();else {
    historySet();
    render();
    scrollTo(0, 0);
    notify(demo ? '已检查模拟数据，反馈篮已重置。' : '已生成独立检查报告，反馈篮已重置。');
  }
}
function checks() {
  return ruleNames.map((name, j) => {
    const id = nRule(j),
      hits = R.issues.filter(x => x.rule === id),
      count = R.counts[j] || 0;
    return {
      id,
      name: j === 4 ? '逐步标签完整性' : name,
      count,
      status: hits.some(x => x.level === 'bad') ? 'bad' : hits.length ? 'warn' : !count ? 'info' : count < R.total ? 'part' : 'pass',
      hits: hits.length
    };
  });
}
function taskGroups() {
  const out = [];
  for (let j of [0, 1, 2, 3, 4]) {
    const id = nRule(j);
    for (const level of ['bad', 'warn']) {
      const hits = R.issues.filter(x => x.rule === id && x.level === level);
      if (!hits.length) continue;
      let title = ruleNames[j],
        text = hits[0].message,
        val = hits.length + ' 条记录';
      if (j === 0) val = R.total ? hits.length + ' 行' : '空文件';
      if (j === 1 && hits.every(t => t.missing_source && t.message.startsWith('标签来源缺失'))) title = '标签来源缺失';
      if (j === 1 || j === 2) text = (hits[0].uid || '第 ' + hits[0].lines[0] + ' 行') + ' · ' + text;
      if (j === 1 && hits.length > 1 && hits.some(x => x.missing_source) && title !== '标签来源缺失') text = '含标签来源缺失，展开核对其他字段。';
      if (j === 3) val = hits.length + ' 个题组';
      if (j === 4) {
        text = [...new Set(hits.map(x => splitText(x.split)))].join('、') + ' · ' + hits.length + ' 份证明';
        val = hits.reduce((n, x) => n + x.steps.length, 0) + ' 步';
      }
      out.push({
        id,
        title,
        level,
        text,
        val,
        hits
      });
    }
  }
  return out;
}
function tasks() {
  const items = allIssues.map((x, j) => ({
    ...x,
    j
  })).filter(t => queueTab === 'all' || t.level === queueTab);
  return `<div class="head"><h2>待办清单<span class="num">${allIssues.length}</span></h2>${allIssues.length ? `<div class="chips">${[['all', '全部'], ['bad', '阻断'], ['warn', '警告']].map(([k, n]) => btn('tab:' + k, n, 'chip ' + (k === queueTab ? 'active' : ''))).join('')}</div>` : ''}</div>
  <div class="tasks">${items.length ? items.map(({
    id,
    level,
    title,
    text,
    val,
    j
  }) => btn('issue:' + j, `${tag(statusName[level], level)}<span><strong>${title}</strong><span class="sub">${id}　${esc(text)}</span></span><span class="val">${val}${id === 'EG-05' ? '　复核' : ''}</span>${i('ChevronRight', 16)}`, 'task ' + (id === 'EG-05' ? 'special' : ''))).join('') : allIssues.length ? zero('当前筛选没有待办', '切换到全部查看其他问题。', btn('tab:all', '显示全部', 'btn soft'), 'ListFilter') : zero('本批五项检查未发现异常', '仍需核对历史题组、翻译关联和近似重复。', btn('coverage', '查看覆盖范围', 'btn soft'), 'ClipboardCheck')}</div>
  <div class="footrow">${i('Clock3', 16)}<span>未执行　跨批次比对、翻译关联、近似重复</span>${btn('coverage', '详情', 'txtbtn')}</div>`;
}
const bars = (a, b, u) => `<div class="track" role="img" aria-label="正确 ${a} 份，错误 ${b} 份，未知 ${u} 份">${[a, b, u].map((n, j) => n ? `<span class="${['a', 'b', 'u'][j]}" style="flex:${n}"></span>` : '').join('')}</div>`;
const keybar = () => '<div class="track-labels"><span><i class="key a"></i>正确</span><span><i class="key b"></i>错误</span><span><i class="key u"></i>未知</span></div>';
function home() {
  const c = checks(),
    bad = c.filter(x => x.status === 'bad').length,
    warn = c.filter(x => x.status === 'warn').length;
  const leak = allIssues.some(x => x.id === 'EG-04'),
    src = allIssues.some(x => x.id === 'EG-02' && x.hits.some(t => t.missing_source));
  const next = leak ? '先核对题组编号、历史划分和训练记录，再决定题组归属。' + (src ? '标签来源可同步补齐。' : '') : bad ? '按行核对阻断项，修复后重新导入。未执行的检查仍需另行完成。' : warn ? '先请交付人核对训练集的缺标情况，再补做其他检查。' : '本批 5 项基础检查通过。另有 3 项未执行，需单独核对。';
  const origins = R.origins.slice(0, 3);
  return `<main class="container">${heading('数学证明入库检查', tag(report.demo ? '模拟数据' : '本地文件', report.demo ? 'info' : 'pass') + '<span class="mono filelabel">' + esc(report.file_name) + '</span><span class="sep"></span>' + esc(vText()) + '<span class="sep"></span><span class="nrows">' + R.total + ' 条非空记录</span>', '<div class="row act">' + btn('coverage', i('ListChecks') + '检查记录') + btn('results', i('Download') + '导出结果') + '</div>')}
  <section class="hero">${art}<div class="hero-left"><div class="row"><span class="heroicon">${i(bad ? 'OctagonAlert' : 'Clock3', 23)}</span><h1>${bad ? '需要修复，暂不能入库' : '检查未完成，暂缓入库'}</h1></div><p class="meta">${next}</p></div>
  <div class="stats"><div class="row between"><span class="focusN"><b>${bad}</b> 项阻断　 <b>${warn}</b> 项警告</span>${btn('coverage', '检查明细 ' + i('ChevronRight', 14), 'txtbtn')}</div>
  <div class="strip">${c.map(x => `<span class="${x.status}" title="${x.name} · ${statusName[x.status]}"></span>`).join('')}</div>
  <div class="legend">${['bad', 'warn', 'pass', 'part', 'info'].map(k => {
    let n = c.filter(t => t.status === k).length;
    return n ? `<span><i class="${k}"></i>${statusName[k]} ${n}</span>` : '';
  }).join('')}</div></div></section>
  <div class="grid"><div class="stack"><section class="panel" id="tasklist">${tasks()}</section>
  <div class="bottom-note">${i('Info', 16)}<p>${R.total === D.length ? R.total === 0 ? '文件内没有可检查的记录。' : allIssues.filter(x => x.id === 'EG-05').length > 1 ? '同一条规则同时命中阻断和警告时，顶部按最高级别统计，待办分开处理。' : '本次仅检查单个文件。检查记录列出了每条规则的覆盖范围。' : '仅 ' + D.length + ' / ' + R.total + ' 行可做缺标定位。请在检查记录中核对每条规则的覆盖行数。'}</p></div></div>
  <div class="aside"><section class="panel pad stack"><div class="row between"><h2>标签完整性</h2>${tag('EG-05')}</div>
  ${gaps.length ? `<div class="row between"><div><span class="muted sm">缺标步骤</span><h1>${len(gaps)} <small>步</small></h1></div><div><span class="muted sm">涉及证明</span><h1>${gaps.length} <small>份</small></h1></div><div><span class="muted sm">缺标分组</span><h1>${patterns.size} <small>组</small></h1></div></div>${btn('summary', '按缺标规律查看 ' + i('ArrowRight'), 'btn primary')}` : `<p>${D.length ? '可检查范围内未发现空标签。' : '缺少可对齐的步骤和标签。'}</p>${btn('coverage', '查看检查范围', 'txtbtn')}`}</section>
  <section class="panel pad stack"><div class="row between"><h2>来源与正误分布</h2>${btn('source', i('ArrowUpRight', 18), 'tool ghost', '查看来源分析')}</div>${keybar()}
  ${origins.map(({
    dataset,
    source,
    a,
    b,
    u
  }) => `<div class="source-line"><span title="${esc(dataset + ' · ' + source)}">${esc(source)}</span>${bars(a, b, u)}<span class="mono">${a} / ${b} / ${u}</span></div>`).join('')}
  <p class="rule">${origins.length ? '按 proof_label 汇总，不核对整份与逐步标签是否一致。' : '暂无可统计的来源。'}${R.origins.length > 3 ? ' 当前只展示前 3 组。' : ''}</p></section></div></div>${footer()}</main>`;
}
function source() {
  return `<main class="container">${crumbs('来源分析')}${heading('来源与正误分布', reportLabel(), btn('return', i('ArrowLeft') + '返回总览', 'btn hideNarrow'))}
<div class="grid"><section class="panel pad stack">${keybar()}<div class="sourceTable"><table><thead><tr><th>数据集</th><th>作答来源</th><th>正确</th><th>错误</th><th>未知</th><th>正误分布</th></tr></thead><tbody>${R.origins.map(({
    dataset,
    source,
    a,
    b,
    u
  }) => `<tr><td>${esc(dataset)}</td><td>${esc(source)}</td><td>${a}</td><td>${b}</td><td>${u}</td><td>${bars(a, b, u)}${!u && (!a || !b) ? '<small class="muted">' + (b ? '全为错解' : '全为正解') + '</small>' : ''}</td></tr>`).join('')}</tbody></table></div>
<p class="muted">按提交的整份标签汇总，不检查其与逐步标签是否一致。共纳入 ${R.metaCount} / ${R.total} 行。未解析或缺数据集、作答来源的行不计入。未去重。</p></section><section class="panel pad stack"><h2>如何解读</h2><p>整份证明只认 <code>proof_label</code>。<code>correct_complete</code> 计正确，<code>incorrect</code> 计错误，其余计未知。</p><div class="help">逐步标签缺失与整份证明的正误分开统计。来源分布失衡只能提示风险，无法据此判定模型使用了捷径。</div><p class="muted">某来源没有正确证明时，无法单独计算它的正确证明通过率。</p></section></div>${footer()}</main>`;
}
function coverage() {
  const list = checks();
  popup('检查记录', `<div class="help">${reportLabel()}<br><span class="mono">${report.report_id} · ${esc(new Date(report.generated_at).toLocaleString('zh-CN'))}</span><br>${R.total} 条非空记录 · 每项按可读取的字段单独检查</div>
  <div>${list.map(t => `<div class="row between metric"><div><b>${t.id}　${t.name}</b><div class="muted sm">${t.id === 'EG-01' && !R.total ? '文件为空' : t.count ? '已查 ' + t.count + ' / ' + R.total + ' 行' + (t.hits ? ' · 命中 ' + t.hits + ' 项' : '') : t.id < 'EG-06' ? '无可用记录' : '本版未实现'}</div></div>${tag(statusName[t.status], t.status)}</div>`).join('')}</div><p class="help">只检查本文件。尚未核对历史划分、翻译和近似重复。也不检查 UID 唯一性、数学正确性或标注者身份。</p><p class="muted sm">数据版本依据　${esc(report.version_source)}<br>文件 SHA-256　${report.sha256 || (report.demo ? '内置数据无文件指纹' : '浏览器未提供摘要能力')}</p>`, btn('results', i('Download') + '导出结果') + btn('dismiss', '完成', 'btn primary'));
}
function openIssue(k) {
  let x = allIssues[k];
  if (!x) return;
  if (x.id === 'EG-05') {
    go('review', true);
    if (allIssues.filter(t => t.id === x.id).length > 1) {
      st.mode = x.level;
      changeFilter();
      render();
    }
    return;
  }
  popup(x.title, `<div class="row">${tag(statusName[x.level], x.level)}<b>${x.id}　${x.val}</b></div><div class="help">${x.id === 'EG-04' ? '先确认题组编号是否填错，再核对历史划分和训练记录，由负责人决定归属。本版不能跨批次检查。重新划分无法撤销已有训练。' : '请按原文件行号核对记录。补全或修正后，再次导入检查。'}</div><div>${x.hits.slice(0, 100).map(m => `<div class="basketRow"><b>${m.entries ? '题组冲突' : '第 ' + (m.lines[0] || '—') + ' 行'}　${esc(m.uid || '')}</b><p>${esc(m.message)}</p>${(m.entries || []).map(t => `<div class="mono">第 ${t.line} 行 · ${esc(t.uid || '无 UID')} · ${t.split}</div>`).join('')}</div>`).join('')}${x.hits.length > 100 ? '只展示前 100 项，请导出完整结果。' : ''}</div>`, btn('results', '导出结果') + btn('dismiss', '知道了', 'btn primary'));
}
