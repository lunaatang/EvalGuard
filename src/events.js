// Event dispatch and demo entry point.
function openProof(uid, push = true) {
  const p = byId(uid);
  if (!p) return;
  st.uid = uid;
  st.step = focusSteps(p)[0] || 1;
  st.all = false;
  pane();
  historySet(push);
  const row = $('list').querySelector('.current');
  if (!small.matches && row) {
    row.scrollIntoView({
      block: 'nearest'
    });
    railY = $('list').scrollTop;
  }
  if (small.matches) $('detail').querySelector('button')?.focus({
    preventScroll: true
  });
}
function backList() {
  let old = st.uid;
  for (const x of document.querySelectorAll('header,.heading,.rail')) x.inert = false;
  wide = false;
  st.uid = '';
  st.all = false;
  document.body.classList.remove('inspect', 'wide');
  fillRail();
  $('detail').innerHTML = zero('选择一份证明', '从列表中选择要查看的证明。', '', 'ScanSearch');
  historySet(true);
  if (old) $('list').querySelector('[data-cmd="open:' + old + '"]')?.focus({
    preventScroll: true
  });
}
document.addEventListener('click', e => {
  let el = e.target.closest('[data-cmd]');
  if (!el || el.disabled) return;
  const [cmd, arg] = el.dataset.cmd.split(':');
  if ($('list')) railY = $('list').scrollTop;
  let ps = querylist(),
    idx = ps.findIndex(p => p.uid === st.uid);
  switch (cmd) {
    case 'return':
      go('home');
      break;
    case 'home':
      go('home', true);
      break;
    case 'review':
    case 'source':
      go(cmd);
      break;
    case 'tab':
      queueTab = arg;
      $('tasklist').innerHTML = tasks();
      break;
    case 'issue':
      openIssue(arg);
      break;
    case 'coverage':
      coverage();
      break;
    case 'import':
      importUI();
      break;
    case 'proceed':
      filePicker();
      break;
    case 'run':
    case 'sample':
    case 'demo':
    case 'fixed':
      runImport(cmd);
      break;
    case 'example':
      download(specimen(), 'EvalGuard-sample.jsonl', 'application/x-ndjson');
      el.textContent = '已请求下载，请确认保存';
      break;
    case 'results':
      exportResults();
      break;
    case 'summary':
      summary();
      break;
    case 'ask':
      feedback(arg, true);
      break;
    case 'group':
      layer.close();
      st = {
        ...defaultState,
        page: 'review',
        mode: 'group',
        group: arg
      };
      railY = 0;
      wide = false;
      render();
      historySet(true);
      scrollTo(0, 0);
      break;
    case 'sort':
      st.sort = st.sort === 'up' ? 'down' : 'up';
      railY = 0;
      render();
      historySet();
      break;
    case 'mode':
      st.mode = arg;
      changeFilter();
      break;
    case 'reset':
      st.q = '';
      st.mode = 'all';
      st.sort = 'down';
      railY = 0;
      st.uid = '';
      st.step = 1;
      st.all = false;
      render();
      historySet();
      break;
    case 'open':
      openProof(arg);
      break;
    case 'prev':
    case 'next':
      openProof(ps[idx + (cmd === 'prev' ? -1 : 1)]?.uid, false);
      break;
    case 'step':
      st.step = +arg;
      pane(false);
      historySet();
      if (st.all) $('proofbody').querySelector('.step.current')?.scrollIntoView({
        block: 'nearest'
      });
      break;
    case 'allsteps':
      st.all = !st.all;
      pane(false);
      historySet();
      $('proofbody').querySelector('.step.current')?.scrollIntoView({
        block: 'center'
      });
      break;
    case 'wide':
      wide = !wide;
      pane(false);
      break;
    case 'closeDetail':
    case 'backlist':
      backList();
      break;
    case 'feedback':
      feedback();
      break;
    case 'save':
      save();
      break;
    case 'basket':
      basketUI();
      break;
    case 'dismiss':
      layer.close();
      break;
    case 'remove':
      downloadRequested = false;
      delete basket[arg];
      dirty = !!Object.keys(basket).length;
      sync();
      basketUI();
      break;
    case 'copy':
      copyBasket();
      break;
    case 'export':
      exportBasket();
      break;
    case 'saved':
      if (downloadRequested) {
        dirty = false;
        downloadRequested = false;
        layer.close();
        notify('保存已确认。仍可在当前报告中修改反馈。');
      }
      break;
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'query') {
    st.q = e.target.value;
    changeFilter();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !layer.open) {
    if (wide) {
      wide = false;
      pane(false);
    } else if (st.uid && $('detail')) backList();
  }
});
small.addEventListener('change', () => {
  if ($('detail')) {
    wide = false;
    pane(false);
  }
});
window.addEventListener('beforeunload', e => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});
window.addEventListener('popstate', readHash);
const fixedStart = new URLSearchParams(location.search).get('example') === 'fixed';
activate(fixedStart ? fixedData() : demoData(), fixedStart ? "rechecked.jsonl" : "inspection.jsonl", "", true, "", true);
