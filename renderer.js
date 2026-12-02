let accounts = [];
let activeId = null;

const $list = document.getElementById('account-list');
const $stat = document.getElementById('stat');

function render() {
  $list.innerHTML = '';
  for (const a of accounts) {
    const li = document.createElement('li');
    li.dataset.id = a.id;
    if (a.id === activeId) li.classList.add('active');

    const av = document.createElement('div');
    av.className = 'avatar';
    av.textContent = (a.name || '豆').slice(0, 1);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const nm = document.createElement('div');
    nm.className = 'name';
    nm.textContent = a.name;
    const st = document.createElement('div');
    st.className = 'status ' + (a.loggedIn === true ? 'ok' : a.loggedIn === false ? 'bad' : 'unk');
    st.textContent = a.loggedIn === true ? '● 已登录' : a.loggedIn === false ? '○ 未登录' : '－ 状态未知';
    meta.appendChild(nm);
    meta.appendChild(st);

    const acts = document.createElement('div');
    acts.className = 'acts';
    const bR = document.createElement('button');
    bR.className = 'mini'; bR.textContent = '改';
    bR.onclick = (ev) => { ev.stopPropagation(); doRename(a); };
    const bD = document.createElement('button');
    bD.className = 'mini'; bD.textContent = '删';
    bD.onclick = (ev) => { ev.stopPropagation(); doRemove(a); };
    acts.appendChild(bR); acts.appendChild(bD);

    li.appendChild(av); li.appendChild(meta); li.appendChild(acts);
    li.onclick = () => select(a);
    $list.appendChild(li);
  }
  $stat.textContent = `共 ${accounts.length} 个账号`;
}

async function refresh() {
  accounts = await window.api.list();
  render();
}

async function select(a) {
  activeId = a.id;
  render();
  await window.api.switchTo(a.id);
}

async function doRename(a) {
  const name = prompt('改名：', a.name);
  if (name && name.trim()) {
    await window.api.rename(a.id, name.trim());
    await refresh();
  }
}

async function doRemove(a) {
  if (confirm(`删除「${a.name}」？将同时清除该号的本地登录数据，不可恢复。`)) {
    if (activeId === a.id) activeId = null;
    await window.api.remove(a.id);
    await refresh();
  }
}

document.getElementById('btn-add').onclick = async () => {
  await window.api.add();
  await refresh();
};

document.getElementById('btn-checkall').onclick = async () => {
  const results = await window.api.checkAll();
  const map = Object.fromEntries(results.map(r => [r.id, r.loggedIn]));
  accounts = accounts.map(a => ({ ...a, loggedIn: map[a.id] }));
  render();
};

window.api.onChanged(refresh);
refresh();
