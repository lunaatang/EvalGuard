// Local file import, exports and navigation history.
function download(text, name, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], {
      type: type + ';charset=utf-8'
    })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
function saveJSON(v, t) {
  const vname = (report.data_version || 'unversioned').replace(/[^\p{Letter}\p{Number}._-]/gu, '-').slice(0, 55);
  download(JSON.stringify(v, null, 2), 'EvalGuard-' + vname + '-' + report.report_id + '-' + t + '.json');
}
function exportResults() {
  saveJSON({
    ...report,
    nonempty_lines: R.total,
    decision: allIssues.some(x => x.level === 'bad') ? '需要修复，暂不能入库' : '检查未完成，暂缓入库',
    checks: checks(),
    issues: R.issues,
    distribution: R.origins,
    distribution_rows: R.metaCount,
    limitations: ['只检查单个文件，未执行跨批次、翻译关联和近似重复检查', '未核对数学正确性、UID 唯一性、来源真实性或整份与逐步标签的一致性']
  }, 'results');
  if (layer.open) {
    if (!$('exportstate')) layer.querySelector('.dialog-body').insertAdjacentHTML('afterbegin', '<p class="teal" role="status" id="exportstate"></p>');
    $('exportstate').textContent = '已请求下载检查结果，请确认文件已保存。';
    layer.querySelector('.dialog-body').scrollTop = 0;
  } else notify('已请求下载检查结果 JSON，请核对保存位置。');
}
function importUI() {
  if (dirty && Object.keys(basket).length) {
    popup('切换前请先保存反馈', `<div class="help alert">当前报告　${reportLabel()}<br>有 ${Object.keys(basket).length} 份反馈尚未确认保存。导入新报告后，旧反馈将被清空，即使文件名或 UID 相同。</div><p>取消或关闭这个窗口会保留当前报告。只有在下一次检查完成后，反馈篮才会重置。</p>`, btn('dismiss', '取消') + btn('proceed', '继续换文件') + btn('basket', '前往导出', 'btn primary'));
    return;
  }
  filePicker();
}
function filePicker() {
  popup('导入本地 JSONL', `<div class="help">${i('LockKeyhole', 15)}　只在本机读取，不上传、不改写原文件。<br>本次生成独立报告，刷新后需重新导入。</div>
  <label class="drop" id="drop"><span class="upicon">${i('FolderOpen', 27)}</span><strong id="chosen">选择文件或拖到这里</strong><span class="muted sm">UTF-8 · 每行一份证明 · 最大 64 MiB</span><input id="file" type="file" accept=".jsonl,.ndjson,.txt,application/x-ndjson" aria-label="选择 JSONL 文件"></label>
  <label class="stack edit">数据版本（选填）<input type="text" maxlength="100" placeholder="留空时读取文件内的 data_version" id="version"></label>
  <div class="row between wrap">${btn('example', i('Download', 14) + '下载三条模拟样例', 'txtbtn')}${btn('sample', '直接试用三条样例 ' + i('ArrowRight', 14), 'txtbtn')}</div>
  <div class="practice"><strong>合成案例</strong><div class="row wrap">${btn('demo', '初检样例 · 16 份', 'btn soft')}${btn('fixed', '复检样例 · 16 份', 'btn soft')}</div></div>
  <details><summary>输入规范与检查范围</summary><p class="muted">每行应有以下非空字符串。<br><code>${fields.join('、')}</code></p><p>另需等长数组 steps（非空文本）与 gold（数字 1、0、-1 或 null）。split 取 train、dev 或 test。空白行忽略，保留原行号。</p><p>以 problem_group_id 为划分单位。label_source 为空或 not_recorded_in_delivery 时阻断。缺标在训练集警告，在开发集和测试集阻断。仅对齐的步骤与合法划分可做缺标复核。跨批次检查需另行完成。</p></details>
  <div id="error" role="alert"></div>${dirty ? '<b class="warn">检查完成后将清空尚未确认保存的反馈。</b>' : ''}`, btn('dismiss', '取消') + btn('run', i('ScanLine') + '开始检查', 'btn primary', '', true));
  let drop = $('drop'),
    input = $('file');
  input.onchange = () => {
    let f = input.files[0];
    $('chosen').textContent = f ? f.name : '选择文件或拖到这里';
    $('error').textContent = f && f.size > 64 * 1024 * 1024 ? '文件超过 64 MiB，请换用较小的完整批次。拆分会遗漏跨文件冲突。' : '';
    layer.querySelector('[data-cmd=run]').disabled = !f || f.size > 64 * 1024 * 1024;
  };
  drop.ondragover = e => {
    e.preventDefault();
    drop.classList.add('over');
  };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => {
    e.preventDefault();
    drop.classList.remove('over');
    if (e.dataTransfer.files.length !== 1) {
      input.value = '';
      input.onchange();
      $('error').textContent = '每次只支持一个完整文件。';
      return;
    }
    try {
      input.files = e.dataTransfer.files;
      input.onchange();
    } catch {
      $('error').textContent = '无法拖入，请点击选择文件。';
    }
  };
}
async function runImport(mode) {
  const f = $('file')?.files[0],
    input = $('version'),
    version = mode === 'run' ? input.value.trim() : '',
    section = layer.querySelector('.dialog-wrap');
  if (mode === 'run' && (!f || f.size > 64 * 1024 * 1024)) return;
  let button = section.querySelector('[data-cmd=' + mode + ']'),
    previous = button.innerHTML;
  button.innerHTML = '检查中…';
  section.querySelectorAll('button:not([data-cmd=dismiss]),input').forEach(x => x.disabled = true);
  $('error').textContent = '';
  try {
    const buffer = mode === 'run' ? await f.arrayBuffer() : new TextEncoder().encode(mode === 'sample' ? specimen() : mode === 'fixed' ? fixedData() : demoData());
    let hash = null;
    if (crypto.subtle) try {
      hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(n => n.toString(16).padStart(2, '0')).join('');
    } catch {}
    const raw = new TextDecoder('utf-8', {
      fatal: true
    }).decode(buffer);
    if (!layer.open || !section.isConnected) return;
    activate(raw, mode === 'run' ? f.name : mode === 'sample' ? 'sample.jsonl' : mode === 'fixed' ? 'rechecked.jsonl' : 'inspection.jsonl', version, mode !== 'run', hash);
  } catch (e) {
    if (!layer.open || !section.isConnected) return;
    section.querySelectorAll('button,input').forEach(x => x.disabled = false);
    button.innerHTML = previous;
    if (!f || f.size > 64 * 1024 * 1024) section.querySelector('[data-cmd=run]').disabled = true;
    $('error').textContent = e.message.startsWith('手填版本') ? e.message : '读取失败，请检查文件权限和 UTF-8 编码。当前报告和反馈已保留。';
    $('error').scrollIntoView({
      block: 'nearest'
    });
  }
}
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());
function historySet(push = false) {
  const q = new URLSearchParams();
  if (report.demo && runs === 1) {
    for (let k of Object.keys(defaultState)) if (k !== 'q' && st[k] !== defaultState[k]) q.set(k, st[k]);
  } else q.set('local', '1');
  try {
    history[push ? 'pushState' : 'replaceState']({
      id: report.report_id,
      view: {
        ...st,
        q: ''
      }
    }, '', '#' + q.toString());
  } catch {}
}
function readHash() {
  const h = history.state;
  if (h && h.id === report.report_id && h.view) {
    st = {
      ...h.view,
      q: st.q
    };
  } else if (runs === 1 && !h) {
    const a = new URLSearchParams(location.hash.slice(1)),
      valid = (k, v) => v.includes(a.get(k)) ? a.get(k) : defaultState[k];
    st = {
      ...defaultState,
      page: valid('page', ['review', 'source']),
      mode: valid('mode', ['after', 'run', 'not', 'warn', 'bad', 'group']),
      uid: byId(a.get('uid'))?.uid || '',
      step: parseInt(a.get('step'), 10) || 1,
      sort: valid('sort', ['up']),
      all: a.get('all') === 'true',
      group: byId(a.get('group'))?.uid || ''
    };
    if (st.uid && !a.has('step')) st.step = focusSteps(byId(st.uid))[0] || 1;
    if (a.has('local')) notify('刷新后已返回内置演示。请重新导入本地文件。');
  } else st = {
    ...defaultState
  };
  if (layer.open) layer.close();
  wide = false;
  render();
  if (st.page === 'home') scrollTo(0, mainY);
}
