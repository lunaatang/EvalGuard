// Proof list, evidence, step-level navigation and responsive detail panel.
const modeNames = {
  all: '全部',
  after: '已标错误后的缺标',
  run: '缺到末尾',
  not: '未反馈',
  warn: '仅训练集警告',
  bad: '仅开发 / 测试集阻断',
  group: '当前缺标组'
};
// In filtered mode navigate the matched steps. Feedback always covers the full proof.
const focusSteps = p => st.mode === 'after' ? p.afterGaps : p.gaps;
const matchName = (p, q) => p.name.toUpperCase().includes(q) || p.name.toUpperCase().replaceAll('-', '').includes(q);
function querylist() {
  const q = st.q.trim().toUpperCase(),
    m = st.mode;
  return (q ? D : gaps).filter(p => (!q || matchName(p, q)) && (m === 'after' ? p.after : m === 'run' ? p.untilEnd : m === 'not' ? p.gaps.length && !basket[p.uid] : m === 'group' ? p.pattern === byId(st.group)?.pattern : m === 'bad' ? p.gaps.length && p.split !== 'train' : m === 'warn' ? p.gaps.length && p.split === 'train' : true)).sort((a, b) => (focusSteps(b).length - focusSteps(a).length) * (st.sort === 'down' ? 1 : -1) || a.line - b.line);
}
function review() {
  if (!D.length) return `<main class="container">${crumbs('标签复核')}<div class="panel">${zero('没有可复核的步骤', '请先修正文件格式、划分或步骤与标签的对应关系。', btn('return', '查看待办', 'btn primary'), 'FileWarning')}</div></main>`;
  return `<main class="review container">${crumbs('标签复核')}
 <div class="row between heading"><div class="stack" style="gap:5px"><div class="row"><h1>${gaps.length ? '部分步骤没有标签' : '逐步标签复核'}</h1>${tag('EG-05')}</div>
 <span class="meta">${gaps.length} 份证明 · ${len(gaps)} 步缺标 · ${patterns.size} 组</span></div>
 <div class="row">${btn('return', i('ArrowLeft') + '返回总览', 'btn hideNarrow')}${gaps.length ? btn('summary', i('Layers') + '缺标分组', 'btn') : btn('coverage', '检查记录')}</div></div>
 <div class="panel work"><aside class="rail"><div class="railTop"><label class="search row">${i('Search', 16)}<input type="search" id="query" maxlength="160" aria-label="搜索证明 UID" placeholder="搜索本批次 UID" value="${esc(st.q)}"></label>
 <div class="filters" id="filters">${filterchips()}</div><div class="row between muted sm wrap matchLine"><span aria-live="polite" id="match"></span><span class="row">${btn('reset', '清除筛选', 'txtbtn')}${btn('sort', i('ArrowUpDown', 14) + (st.mode === 'after' ? ' 命中' : ' 缺标') + (st.sort === 'down' ? '↓' : '↑'), 'txtbtn', st.mode === 'after' ? '按命中数排序' : '按缺标数排序')}</span></div></div>
 <div id="list" class="scroll"></div></aside><section class="detail" id="detail" aria-label="证明详情"></section></div></main>`;
}
const filterchips = () => ['all', 'after', 'run', 'not'].map(v => btn('mode:' + v, modeNames[v], 'chip ' + (st.mode === v ? 'active' : ''))).join('') + (['group', 'bad', 'warn'].includes(st.mode) ? btn('reset', esc(st.mode === 'group' ? byId(st.group)?.shape || '当前组' : modeNames[st.mode]) + ' ×', 'chip active') : '');
function position(p) {
  if (!p.gaps.length && !p.invalid.length && !p.err) return '已标部分未见错误';
  if (p.known) return '首错在第 ' + p.err + ' 步';
  if (p.err) return '首错未定 · 第 ' + p.err + ' 步已标错误';
  if (p.invalid.length) return '含非法标签';
  if (p.gaps.length === p.steps.length) return '全部步骤未标';
  return '已标部分未见错误';
}
function fillRail() {
  const list = querylist(),
    q = st.q.trim().toUpperCase(),
    hit = q && D.find(p => matchName(p, q));
  $('match').textContent = list.length + ' / ' + (q ? D.length : gaps.length) + ' 份证明' +
    (st.mode === 'after' ? ' · 命中 ' + list.reduce((n, p) => n + p.afterGaps.length, 0) + ' 步' : '');
  $('filters').innerHTML = filterchips();
  $('list').innerHTML = list.length ? list.map(p => btn('open:' + p.uid, `<span class="row between"><span class="row mono">${esc(display(p))}${basket[p.uid] ? i('ClipboardCheck', 14) : ''}</span><span class="badge">${st.mode === 'after' ? '命中 ' + p.afterGaps.length + ' 步 / ' : ''}${p.gaps.length ? p.gaps.length + ' 步缺标' : p.invalid.length ? '标签非法' : '无空标签'}</span></span><small class="muted">${position(p)}${p.gaps.length ? ' · ' + (p.spans.length > 1 ? '分段缺标' : p.untilEnd ? '第 ' + p.gaps[0] + ' 步起缺标' : p.shape) : ''}</small>`, 'proofItem ' + (st.uid === p.uid ? 'current' : ''))).join('') : zero(hit ? '当前筛选隐藏了结果' : !q && !gaps.length ? '没有缺标证明' : '没有匹配的证明', hit ? '已在本批次可复核记录中找到。' : q ? '请核对 UID 和结构检查记录。' : '可搜索本批次 UID，或清除筛选。', btn(hit ? 'mode:all' : 'reset', hit ? '在全部证明中查看' : '清除筛选', 'btn soft'), 'Search');
  $('list').scrollTop = railY;
}
function evidence(p) {
  const all = patterns.get(p.pattern) || [p],
    bad = all.filter(x => x.after).length,
    clear = all.filter(x => !x.err && !x.invalid.length && x.gaps.length < x.steps.length).length;
  if (all.length === 1) return '这份证明' + p.shape + '。同一数据集和划分中未找到其他同组证明，请核对原始标注和导出记录。';
  return '同一数据集、同一划分中，' + all.length + ' 份' + p.shape + '。' + bad + ' 份在已标错误后有缺标，' + clear + ' 份已标部分未见错误。' + (all.length > bad + clear ? '另有 ' + (all.length - bad - clear) + ' 份证据不足。' : '') + '缺标规律相似，原因仍需核实。';
}
function summary() {
  popup('按缺标规律分组', `<div class="help">${gaps.length} 份证明 · ${len(gaps)} 步缺标。按数据集、划分和缺标形态分组。连续缺到末尾时按起始步分组，分段缺标合并展示。</div><div>${[...patterns.values()].map(a => `<div class="basketRow stack"><div class="row between wrap"><b>${esc(a[0].shape)}</b>${tag(a.length + ' 份 · ' + len(a) + ' 步', a[0].split === 'train' ? 'warn' : 'bad')}</div><div class="muted sm">${esc(a[0].dataset || '数据集未记录')} · ${splitText(a[0].split)}</div><p>${esc(evidence(a[0]))}</p><div class="row wrap">${btn('group:' + a[0].uid, '查看本组', 'btn')}${btn('ask:' + a[0].uid, '反馈本组 ' + i('ArrowRight', 14), 'btn primary')}</div></div>`).join('')}</div>`);
}
const labeltxt = v => v === null ? '缺标' : v === -1 ? '−1 · 错误' : v === 1 ? '1 · 推进' : v === 0 ? '0 · 无推进' : '非法值';
const findRange = (p, n) => p.spans.find(r => r[0] <= n && r[1] >= n);
function detail() {
  let list = querylist(),
    p = byId(st.uid),
    at = list.indexOf(p);
  if (!p || at < 0) return zero('选择一份证明', '从左侧列表选择证明，查看缺标步骤及前后文。', '', 'ScanSearch');
  const current = st.step,
    block = findRange(p, current),
    marked = basket[p.uid],
    n = p.steps.length,
    g = p.gaps.length,
    idx = p.gaps.indexOf(current),
    focused = focusSteps(p),
    after = st.mode === 'after',
    hits = new Set(after ? focused : []);
  let band = p.steps.map((s, j) => btn('step:' + (j + 1), '', 'stepMark v' + s.label + (hits.has(j + 1) ? ' hit' : '') + (j + 1 === current ? ' active' : ''), '第 ' + (j + 1) + ' 步，' + labeltxt(s.label) + (hits.has(j + 1) ? '，筛选命中' : ''))).join('');
  const next = focused.find(v => v > current) ?? focused[0];
  const nextText = after ? (next > current ? '下一处命中' : '回到首个命中') :
    (next > current ? '下一个空标签' : '回到首个空标签');
  return `<div class="row between detailBar">
<div class="row">${btn('backlist', i('ChevronLeft', 18), 'tool ghost onlyNarrow', '返回证明列表')}<h2 title="${esc(display(p))}">${esc(display(p))}</h2>${tag(marked ? '已加入反馈' : g ? g + ' 步缺标' : p.invalid.length ? '标签非法' : '标签完整', marked ? 'info' : p.invalid.length ? 'bad' : !g ? 'pass' : p.split === 'train' ? 'warn' : 'bad')}</div>
<div class="row">${tool('prev', 'ChevronLeft', '上一份证明', at === 0)}<span class="sm muted">${at + 1} / ${list.length}</span>${tool('next', 'ChevronRight', '下一份证明', at === list.length - 1)}${Object.keys(basket).length ? btn('basket', i('Inbox', 16) + ' ' + Object.keys(basket).length, 'btn quickBasket', '查看反馈篮，' + Object.keys(basket).length + ' 份') : ''}${tool('wide', wide ? 'Minimize2' : 'Maximize2', wide ? '退出全屏' : '全屏查看', false, 'wideBtn')}${tool('closeDetail', 'X', '关闭详情', false, 'ghost hideNarrow')}</div></div>
<div id="proofbody" class="detailBody stack scroll">
<div class="row statusline wrap"><span>第 ${p.line} 行 · ${splitText(p.split)} · ${esc(p.source || '来源缺失')}</span><span>已标 ${n - g - p.invalid.length} 步 · 缺标 ${g} 步${p.invalid.length ? ' · 非法 ' + p.invalid.length + ' 步' : ''}</span>${tag(position(p), p.err ? 'bad' : 'info')}</div>
<div class="q"><small>${esc(p.dataset || '未记录数据集')}　·　题目</small>${esc(p.question || '题目缺失')}</div>
<div class="sm muted">整份记录的标签来源　${esc(p.origin)}　·　未提供逐步来源${g ? "，缺标原因待确认" : ""}</div>

<div><div class="row between wrap"><h3>步骤分布 <span class="muted sm">　共 ${n} 步</span></h3><div class="row statusline">${[[1, '推进'], [0, '无推进'], [-1, '错误'], [null, '缺标']].map(([v, t]) => `<span><i class="key v${v}"></i>${t}</span>`).join('')}</div></div>
<div class="stepBand">${band}</div>
${after ? `<div class="matchNote sm"><b>命中 ${focused.length} 步</b> · 第 ${rangesText(spansOf(focused))} 步在已标错误之后。反馈包含整份证明的 ${g} 步缺标。${!p.known ? '此前有缺标或非法值，首错未定。' : ''}</div>` : ''}
<div class="row between wrap"><span class="sm muted">第 ${current} 步 · ${idx >= 0 ? after ? (hits.has(current) ? '筛选命中' : '缺标 · 未命中') : '缺标 ' + (idx + 1) + ' / ' + g : p.invalid.includes(current) ? '非法值' : '已标注'}</span>${focused.length && (focused.length > 1 || current !== next) ? btn('step:' + next, nextText + i('ArrowRight', 14), 'txtbtn') : ''}</div></div>
<div class="row between"><h3>${st.all ? '全部步骤' : '步骤上下文'}</h3>${btn('allsteps', st.all ? '只看上下文' : '展开全部 ' + n + ' 步', 'txtbtn')}</div>
<div class="steps">${p.steps.map((s, j) => !st.all && Math.abs(j + 1 - current) > 1 ? '' : btn('step:' + (j + 1), `<span class="num">${String(j + 1).padStart(2, '0')}</span><span>${esc(s.text)}</span>${tag(hits.has(j + 1) ? '缺标 · 命中' : labeltxt(s.label), s.label === null ? 'warn' : s.label === -1 || s.label === 'invalid' ? 'bad' : s.label === 1 ? 'pass' : 'info')}`, 'step' + (j + 1 === current ? ' current' : '') + (s.label === null ? ' missing' : ''), '查看第 ' + (j + 1) + ' 步')).join('')}</div>
${block ? `<div class="help alert">${esc(evidence(p))}</div>` : ''}</div>
<div class="row between dock"><div class="grow"><h3>${!g ? p.invalid.length ? '标签非法' : '标签完整' : marked ? '已加入反馈篮' : '请交付人核对'}</h3><p>${!g ? p.invalid.length ? '请核对标为非法值的步骤。' : '本证明没有缺标步骤。' : marked ? esc(marked.reason) + ' · 待复查' : '第 ' + p.range + ' 步 · 共 ' + g + ' 步'}</p></div>
${g ? btn('feedback', i(marked ? 'ClipboardCheck' : 'Plus') + (marked ? '修改反馈' : '加入反馈篮'), 'btn primary') : btn('backlist', '返回列表', 'btn')}</div>`;
}
function pane(reset = true) {
  let list = querylist();
  if (!small.matches && !list.some(p => p.uid === st.uid)) {
    st.uid = list[0]?.uid || '';
    st.step = list.length ? focusSteps(list[0])[0] || 1 : 1;
    st.all = false;
  }
  let p = byId(st.uid);
  if (p) st.step = Math.max(1, Math.min(p.steps.length, st.step || 1));
  if (!list.some(v => v.uid === st.uid)) st.uid = '';
  if (!st.uid) wide = false;
  for (const x of document.querySelectorAll('header,.heading,.rail')) x.inert = !!st.uid && (small.matches || wide);
  document.body.classList.toggle('inspect', !!st.uid);
  document.body.classList.toggle('wide', wide && !small.matches);
  const old = $('proofbody')?.scrollTop || 0;
  fillRail();
  $('detail').innerHTML = detail();
  const mark = document.querySelector('.stepBand .active');
  if (mark) {
    const strip = mark.parentElement;
    strip.scrollLeft = mark.getBoundingClientRect().left - strip.getBoundingClientRect().left - strip.clientWidth / 2;
  }
  if (!reset && $('proofbody')) $('proofbody').scrollTop = old;
}
function render() {
  document.body.className = '';
  root.innerHTML = header() + (st.page === 'home' ? home() : st.page === 'source' ? source() : review());
  if ($('rail')) $('rail').scrollTop = railY;
  if ($('detail')) pane();
}
function go(page, reset = false) {
  if (st.page === 'review' && page !== 'review' && small.matches) st.uid = '';
  if (st.page === 'home' && page !== 'home') mainY = scrollY;
  wide = false;
  if (reset) {
    st = {
      ...defaultState
    };
    railY = 0;
    queueTab = 'all';
  }
  st.page = page;
  render();
  historySet(true);
  scrollTo(0, page === 'home' && !reset ? mainY : 0);
}
function changeFilter() {
  st.uid = '';
  st.step = 1;
  st.all = false;
  railY = 0;
  pane();
  historySet();
}
function notify(t) {
  clearTimeout(toastTimer);
  $('toast').textContent = t;
  $('toast').className = 'show';
  toastTimer = setTimeout(() => $('toast').className = '', 2800);
}
