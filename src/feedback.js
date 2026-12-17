// Feedback scope, grouped export and explicit download acknowledgement.
function popup(title, body, actions = '') {
  if (!layer.open) lastFocus = document.activeElement;
  layer.innerHTML = `<section class="dialog-wrap"><div class="head"><h2 id="d-title">${title}</h2>${tool('dismiss', 'X', '关闭弹窗', false, 'ghost')}</div><div class="dialog-body">${body}</div>${actions ? '<div class="dock">' + actions + '</div>' : ''}</section>`;
  if (!layer.open) layer.showModal();
  layer.querySelector('.dialog-body').scrollTop = 0;
}
layer.addEventListener('close', () => {
  if (lastFocus?.isConnected) lastFocus.focus({
    preventScroll: true
  });else if ($('detail') && st.uid) $('detail').querySelector('[data-cmd=feedback]')?.focus({
    preventScroll: true
  });
});
const reasons = {
  '待交付人确认': '核对原标注及导出记录，确认缺失原因。',
  '漏标': '补齐标签后重新检查。',
  '导出丢失': '核对原标注，修正导出方式后重新检查。',
  '故意不标': '在交付说明中注明原因和适用范围。',
  '切步有误': '修正步骤划分并校对标签。'
};
function feedback(target, whole = false) {
  const p = byId(target || st.uid);
  if (!p?.gaps.length) return;
  const old = basket[p.uid],
    peers = patterns.get(p.pattern),
    available = a => a.filter(x => !basket[x.uid]);
  const local = available(querylist().filter(x => x.pattern === p.pattern)),
    group = available(peers);
  if (whole && !group.length) {
    basketUI();
    return;
  }
  // A saved annotation can only be edited alone. Batch actions skip saved rows.
  const options = whole
    ? [['group', '整组未反馈证明', group]]
    : [['single', '只反馈当前证明', [p]]];
  if (!whole && !old) {
    if (local.length > 1) options.push(['local', '当前筛选内的同组证明', local]);
    if (group.length > local.length) options.push(['group', '扩大至全部同组证明', group]);
  }
  formInfo = {
    p,
    options,
    whole
  };
  popup(whole ? '反馈本组' : old ? '修改反馈' : '加入反馈篮', `<div class="help"><b>${esc(p.dataset || '未记录数据集')} · ${splitText(p.split)} · EG-05</b><br>${esc(evidence(p))}</div>
  <div><b>反馈范围</b><div class="muted sm">${whole ? '来自缺标分组，不受列表筛选限制。' : old ? '仅修改这份证明。批量补发请回总览，选择「按缺标规律查看」下的「反馈本组」。' : '当前筛选　' + esc(modeNames[st.mode]) + (st.q ? ' · UID 含 ' + esc(st.q) : '') + '。仅纳入同组记录。'}已反馈的其他记录不会被覆盖。</div>
  <div class="choices">${options.map(([v, t, a], j) => `<label class="row"><input type="radio" name="scope" value="${v}" ${!j ? 'checked' : ''}>${t}<strong>${a.length} 份</strong></label>`).join('')}</div></div>
  <div><div id="preview" class="preview"></div></div>
  <div id="reasonPart"><span class="label">仅在有证据时填写已确认的原因</span><div class="radioSet">${Object.keys(reasons).map(r => `<label><input name="reason" type="radio" value="${r}" ${(old?.reason || '待交付人确认') === r ? 'checked' : ''}>${r}</label>`).join('')}</div></div>
  <div><label class="label" for="note" id="noteLabel">给交付人的核对说明（可选）</label><textarea rows="2" maxlength="500" id="note" placeholder="请核对原标注、标注时间及导出版本。">${esc(whole ? '' : old?.note || '')}</textarea><div id="error" role="alert"></div></div>`, btn('dismiss', '取消') + btn('save', '加入反馈篮', 'btn primary'));
  layer.querySelectorAll('input[name=scope]').forEach(t => t.onchange = () => {
    $('note').dataset['draft' + formInfo.last] = $('note').value;
    updateScope();
  });
  updateScope();
}
function selectedScope() {
  return formInfo.options.find(a => a[0] === layer.querySelector('[name=scope]:checked').value);
}
// Feedback always covers all gaps, even when the user found a proof through a narrower filter.
function feedbackItem(p) {
  return {
    uid: p.name || null,
    line: p.line,
    problem_group_id: p.group || null,
    ranges: p.spans,
    count: p.gaps.length,
    after_error_ranges: spansOf(p.afterGaps),
    after_error_count: p.afterGaps.length,
    first_error_known: p.known,
    first_recorded_error: p.err || null
  };
}
function feedbackLine(x) {
  const hit = x.after_error_count ? '命中第 ' + rangesText(x.after_error_ranges) + ' 步' : '未命中';
  return (x.uid || '无 UID') + ' · 行 ' + x.line + ' · 全部缺标第 ' + rangesText(x.ranges) +
    ' 步 · 已标错误后' + hit + (x.first_recorded_error && !x.first_error_known ? ' · 首错未定' : '');
}
function countAfterErrors(items) {
  return items.reduce((n, x) => n + x.after_error_count, 0);
}
function updateScope() {
  const [v,, a] = selectedScope(),
    multi = v !== 'single',
    items = a.map(feedbackItem);
  $('preview').innerHTML = `<b>反馈全部缺标　${a.length} 份 · ${len(a)} 步</b>　其中 ${countAfterErrors(items)} 步在已标错误之后。${multi ? '统一发起核对，原因均待确认。' : ''}<div class="roster">${items.map(x => `<div>${esc(feedbackLine(x))}</div>`).join('')}</div>`;
  $('reasonPart').hidden = multi;
  $('noteLabel').textContent = multi ? '本组共用的核对说明（可选，不继承单份备注）' : '给交付人的说明（故意不标时必填）';
  if (formInfo.last) $('note').value = $('note').dataset['draft' + v] ?? (multi ? '' : basket[formInfo.p.uid]?.note || '');
  formInfo.last = v;
  layer.querySelector('[data-cmd=save]').textContent = '确认反馈 ' + a.length + ' 份';
  $('error').textContent = '';
}
function save() {
  const [scope,, group] = selectedScope(),
    reason = scope === 'single' ? layer.querySelector('input[name=reason]:checked').value : '待交付人确认',
    note = $('note').value.trim();
  if (reason === '故意不标' && !note) {
    $('error').textContent = '请写明故意不标的原因。';
    $('note').focus();
    return;
  }
  for (let p of group) basket[p.uid] = {
    key: p.uid,
    reason,
    note
  };
  downloadRequested = false;
  dirty = true;
  layer.close();
  sync();
  notify('已记录 ' + group.length + ' 份反馈，请从反馈篮导出。');
}
function sync() {
  $('count').textContent = Object.keys(basket).length;
  if ($('detail')) {
    if (small.matches && st.mode === 'not' && basket[st.uid]) st.uid = '';
    pane(false);
    historySet();
  }
}
function payload() {
  const map = new Map();
  for (let {
    key,
    reason,
    note
  } of Object.values(basket)) {
    const p = byId(key),
      g = JSON.stringify([p.pattern, reason, note]);
    if (!map.has(g)) map.set(g, {
      report_id: report.report_id,
      data_version: report.data_version,
      rule_id: 'EG-05',
      generated_at: report.generated_at,
      dataset: p.dataset,
      split: p.split,
      pattern: p.shape,
      reason,
      note,
      action: reasons[reason],
      status: '待复查',
      items: []
    });
    map.get(g).items.push(feedbackItem(p));
  }
  const groups = [...map.values()],
    items = groups.flatMap(g => g.items);
  return {
    ...report,
    exported_at: new Date().toISOString(),
    total_proofs: Object.keys(basket).length,
    total_unlabeled_steps: items.reduce((n, x) => n + x.count, 0),
    total_after_error_steps: countAfterErrors(items),
    groups,
    next: '修复或补充说明后，请重新导入并核对问题。'
  };
}
function basketUI() {
  const v = payload();
  if (!v.groups.length) {
    popup('反馈篮', zero('还没有反馈', gaps.length ? '按缺标规律发起核对，也可在证明详情中单独反馈。' : '本批没有可加入反馈篮的缺标步骤。', gaps.length ? btn('summary', '查看缺标分组', 'btn primary') : btn('dismiss', '返回报告', 'btn primary'), 'Inbox'));
    return;
  }
  popup('反馈篮 · ' + v.groups.length + ' 组', `<div class="help"><b>${v.total_proofs} 份证明 · ${v.total_unlabeled_steps} 步缺标</b>　其中 ${v.total_after_error_steps} 步在已标错误之后。${dirty ? downloadRequested ? '待确认保存' : '尚未导出' : '已确认保存'}<br>${reportLabel()}<br><span class="mono">${esc(v.report_id)} · EG-05</span></div>
  <div>${v.groups.map(g => `<div class="basketRow"><div class="row between wrap"><b>${esc(g.pattern)} · ${g.items.length} 份</b>${tag(esc(g.reason))}</div><p class="muted">${esc(g.dataset)} · ${splitText(g.split)}　${esc(g.action)}</p><p>${esc(g.note)}</p><div class="roster">${g.items.map(x => `<div class="row between"><span>${esc(feedbackLine(x))}</span>${tool('remove:r' + x.line, 'Trash2', '移除第 ' + x.line + ' 行', false, 'ghost')}</div>`).join('')}</div></div>`).join('')}</div>
  <p class="muted sm">反馈只在本页暂存。文件包含文件名、标识和备注，不含题目和步骤原文。导出不会发送或修复数据。</p><div id="copymsg" role="status"></div>${downloadRequested && dirty ? '<div class="help row wrap between">请检查下载目录，取消下载时可重新导出。' + btn('saved', '已确认保存', 'btn soft') + '</div>' : ''}`, btn('dismiss', '返回') + btn('copy', i('Copy') + '复制文字') + btn('export', i('Download') + '导出 JSON', 'btn primary'));
}
async function copyBasket() {
  const v = payload(),
    text = [(v.demo ? '【模拟反馈】' : '【缺标反馈】') + v.file_name + ' · ' + vText() + ' · ' + v.report_id + ' · ' + v.generated_at, '请核对 ' + v.total_proofs + ' 份证明的 ' + v.total_unlabeled_steps + ' 个空标签，其中 ' + v.total_after_error_steps + ' 步在已标错误之后。', ...v.groups.flatMap(g => [g.rule_id + ' · ' + g.dataset + ' · ' + g.split + ' · ' + g.pattern + ' · ' + g.reason + '。' + g.action + ' ' + g.note, ...g.items.map(feedbackLine)]), v.next].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    if ($('copymsg')) $('copymsg').textContent = '已复制反馈文字，尚未发送。';
  } catch {
    if (!$('copymsg')) return;
    $('copymsg').innerHTML = '浏览器未授权复制，请手动复制以下内容。<textarea readonly id="manual" rows="4">' + esc(text) + '</textarea>';
    $('manual').select();
  }
  $('copymsg')?.scrollIntoView({
    block: 'nearest'
  });
}
function exportBasket() {
  saveJSON(payload(), 'feedback');
  downloadRequested = true;
  basketUI();
  layer.querySelector('[data-cmd=saved]')?.scrollIntoView({
    block: 'nearest'
  });
}
