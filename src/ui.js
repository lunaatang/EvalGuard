// Shared rendering helpers. Escape input before inserting it into HTML.
const $ = id => document.getElementById(id),
  root = $('root'),
  layer = $('layer'),
  iconsize = 16;
const i = (name, n = 16) => `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name] || ''}</svg>`;
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const btn = (cmd, txt, cls = 'btn', title = '', dis = false) => `<button class="${cls}" data-cmd="${cmd}" ${title ? 'aria-label="' + esc(title) + '" title="' + esc(title) + '"' : ''} ${dis ? 'disabled' : ''}>${txt}</button>`;
const tool = (cmd, icon, title, disabled = false, extra = '') => btn(cmd, i(icon), 'tool ' + extra, title, disabled);
const tag = (txt, cls = 'info') => `<span class="tag ${cls}">${txt}</span>`;
const logo = `<svg width="31" height="34" viewBox="0 0 32 34" fill="none" aria-hidden="true"><path d="M16 1 30 6v11c0 7-7 13-14 16C9 30 2 24 2 17V6Z" fill="#006f62"/><path d="M16 5.3 26 9v7.5c0 4.3-4.6 9.1-10 12V5.3Z" fill="#14967b"/><path d="m8.7 16 5 5 10-11" stroke="#dbffea" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const art = `<svg class="art" viewBox="0 0 500 220" preserveAspectRatio="none" aria-hidden="true">${Array.from({
  length: 32
}, (_, j) => `<path d="M ${115 + j * 10} -30 C ${160 + j * 8} 42 ${350 + j * 4} 35 ${236 + j * 5} 128 S ${156 + j * 12} 200 ${64 + j * 10} 276" stroke="#70c6ad" stroke-width=".75" fill="none" opacity="${.25 + .52 * Math.sin(j / 32 * Math.PI)}"/>`).join('')}</svg>`;
function header() {
  return `<header><div class="container bar row"><button data-cmd="home" class="brand row" aria-label="EvalGuard，回到报告首页">${logo}<span>Eval<i>Guard</i></span></button><nav class="nav" aria-label="主导航">${[['home', '检查总览'], ['review', '标签复核'], ['source', '来源分析']].map(([p, l]) => btn(p, l, 'tab ' + (st.page === p ? 'on' : ''))).join('')}</nav><div class="barTools row">${btn('import', i('FolderOpen') + '导入 JSONL', 'btn primary')}${btn('basket', i('Inbox', 16) + '反馈篮 <span class="counter" id="count">' + Object.keys(basket).length + '</span>', 'btn basketBtn')}</div></div></header>`;
}
const heading = (name, sub, actions = '') => `<div class="row between heading"><div class="stack" style="gap:6px"><h1>${name}</h1><div class="meta row wrap">${sub}</div></div>${actions}</div>`;
const zero = (title, msg, actions = '', icon = 'CircleCheck') => `<div class="zero"><div class="round">${i(icon, 24)}</div><h3>${title}</h3><p>${msg}</p>${actions}</div>`;
const crumbs = where => `<div class="row crumbs">${btn('return', '检查总览', 'txtbtn')}${i('ChevronRight', 13)}${where}</div>`;
