/* ============================================================
   若依风格管理端原型 - 纯前端 + 本地 mock 数据
   用于验证登录→导航→增删改查→登出 整条流程是否打通
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 工具 ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const fmtDate = (d = new Date()) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };

  function toast(msg, type = 'success') {
    const root = $('#toast-root');
    const t = el(`<div class="toast ${type}">${msg}</div>`);
    root.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 1800);
    setTimeout(() => t.remove(), 2150);
  }

  function openModal({ title, body, onOk, okText = '确 定', width }) {
    const root = $('#modal-root');
    const mask = el(`<div class="modal-mask"></div>`);
    const modal = el(`<div class="modal" ${width ? `style="width:${width}px"` : ''}>
      <div class="modal-head"><span>${title}</span><span class="x">×</span></div>
      <div class="modal-body"></div>
      <div class="modal-foot">
        <button class="btn" data-act="cancel">取 消</button>
        <button class="btn btn-primary" data-act="ok">${okText}</button>
      </div></div>`);
    mask.appendChild(modal);
    $('.modal-body', modal).appendChild(body);
    root.appendChild(mask);
    const close = () => mask.remove();
    $('.x', modal).onclick = close;
    $('[data-act="cancel"]', modal).onclick = close;
    mask.onclick = (e) => { if (e.target === mask) close(); };
    $('[data-act="ok"]', modal).onclick = () => { if (onOk) onOk(close); };
    return { close };
  }

  /* ---------- 持久化 mock 数据 ---------- */
  const LS_USERS = 'ry_users';
  const LS_ROLES = 'ry_roles';

  function seedUsers() {
    return [
      { id: 1, userName: 'admin', nickName: '超级管理员', dept: '研发部门', phone: '15888888888', email: 'admin@ruoyi.com', status: '0', roles: '超级管理员', createTime: '2026-01-01 10:00:00' },
      { id: 2, userName: 'ry', nickName: '若依', dept: '测试部门', phone: '15666666666', email: 'ry@ruoyi.com', status: '0', roles: '普通角色', createTime: '2026-02-11 09:12:00' },
      { id: 3, userName: 'test', nickName: '测试员', dept: '测试部门', phone: '15555555555', email: 'test@ruoyi.com', status: '1', roles: '普通角色', createTime: '2026-03-05 14:30:00' },
      { id: 4, userName: 'dev01', nickName: '张三', dept: '研发部门', phone: '13800001111', email: 'zhang@ruoyi.com', status: '0', roles: '开发角色', createTime: '2026-04-18 16:45:00' },
      { id: 5, userName: 'dev02', nickName: '李四', dept: '研发部门', phone: '13800002222', email: 'li@ruoyi.com', status: '0', roles: '开发角色', createTime: '2026-05-22 11:20:00' },
    ];
  }
  function seedRoles() {
    return [
      { id: 1, roleName: '超级管理员', roleKey: 'admin', sort: 1, status: '0', createTime: '2026-01-01 10:00:00' },
      { id: 2, roleName: '普通角色', roleKey: 'common', sort: 2, status: '0', createTime: '2026-02-11 09:12:00' },
      { id: 3, roleName: '开发角色', roleKey: 'dev', sort: 3, status: '0', createTime: '2026-04-18 16:45:00' },
    ];
  }
  function loadUsers() { try { return JSON.parse(localStorage.getItem(LS_USERS)) || seedUsers(); } catch { return seedUsers(); } }
  function saveUsers(u) { localStorage.setItem(LS_USERS, JSON.stringify(u)); }
  function loadRoles() { try { return JSON.parse(localStorage.getItem(LS_ROLES)) || seedRoles(); } catch { return seedRoles(); } }
  function saveRoles(r) { localStorage.setItem(LS_ROLES, JSON.stringify(r)); }

  if (!localStorage.getItem(LS_USERS)) saveUsers(seedUsers());
  if (!localStorage.getItem(LS_ROLES)) saveRoles(seedRoles());

  const MENUS = [
    { title: '首页', icon: '🏠', path: '/dashboard' },
    { title: '系统管理', icon: '⚙️', children: [
      { title: '用户管理', path: '/system/user' },
      { title: '角色管理', path: '/system/role' },
      { title: '菜单管理', path: '/system/menu' },
      { title: '部门管理', path: '/system/dept' },
      { title: '岗位管理', path: '/system/post' },
      { title: '字典管理', path: '/system/dict' },
      { title: '参数设置', path: '/system/config' },
      { title: '通知公告', path: '/system/notice' },
      { title: '日志管理', path: '/system/log' },
    ]},
    { title: '系统监控', icon: '📡', children: [
      { title: '在线用户', path: '/monitor/online' },
      { title: '定时任务', path: '/monitor/job' },
      { title: '服务监控', path: '/monitor/server' },
      { title: '缓存监控', path: '/monitor/cache' },
    ]},
    { title: '系统工具', icon: '🧰', children: [
      { title: '表单构建', path: '/tool/build' },
      { title: '代码生成', path: '/tool/gen' },
      { title: '系统接口', path: '/tool/swagger' },
    ]},
  ];

  /* ---------- 路由 / 标签页 ---------- */
  const views = {}; // path -> {title, render}
  const tabs = []; // {path, title}
  let activePath = null;
  let sidebarCollapsed = false;

  function registerView(path, title, render) { views[path] = { title, render }; }

  function openTab(path) {
    const v = views[path]; if (!v) return;
    if (!tabs.find((t) => t.path === path)) tabs.push({ path, title: v.title });
    activePath = path;
    renderTabs(); renderContent(); renderBreadcrumb();
  }
  function closeTab(path) {
    const i = tabs.findIndex((t) => t.path === path); if (i < 0) return;
    tabs.splice(i, 1);
    if (activePath === path) activePath = tabs.length ? tabs[tabs.length - 1].path : '/dashboard';
    if (!tabs.length) activePath = '/dashboard';
    openTab(activePath);
  }

  function renderTabs() {
    const root = $('#tabs'); root.innerHTML = '';
    tabs.forEach((t) => {
      const node = el(`<div class="tab ${t.path === activePath ? 'active' : ''}">${t.title}<span class="tab-close">×</span></div>`);
      node.onclick = (e) => { if (e.target.classList.contains('tab-close')) closeTab(t.path); else openTab(t.path); };
      root.appendChild(node);
    });
  }

  function renderContent() {
    const c = $('#content'); c.innerHTML = '';
    const v = views[activePath]; if (v) v.render(c);
  }

  function renderBreadcrumb() {
    const root = $('#breadcrumb');
    const parts = [];
    MENUS.forEach((g) => {
      if (g.path === activePath) parts.push(g.title);
      (g.children || []).forEach((c) => { if (c.path === activePath) { parts.push(g.title); parts.push(c.title); } });
    });
    if (!parts.length) parts.push('首页');
    root.innerHTML = parts.map((p, i) => i === parts.length - 1 ? `<b>${p}</b>` : `<span>${p}</span> / `).join('');
  }

  /* ---------- 侧边菜单 ---------- */
  function renderMenu() {
    const root = $('#menu'); root.innerHTML = '';
    MENUS.forEach((g) => {
      if (g.children) {
        const title = el(`<div class="menu-item"><span class="menu-icon">${g.icon}</span><span class="menu-label">${g.title}</span><span class="arrow">▸</span></div>`);
        const sub = el(`<div class="submenu"></div>`);
        g.children.forEach((c) => {
          const item = el(`<div class="menu-item" data-path="${c.path}"><span class="menu-icon">•</span><span class="menu-label">${c.title}</span></div>`);
          item.onclick = () => openTab(c.path);
          sub.appendChild(item);
        });
        title.onclick = () => { title.classList.toggle('open'); sub.style.display = title.classList.contains('open') ? 'block' : 'none'; };
        root.appendChild(title); root.appendChild(sub);
      } else {
        const item = el(`<div class="menu-item" data-path="${g.path}"><span class="menu-icon">${g.icon}</span><span class="menu-label">${g.title}</span></div>`);
        item.onclick = () => openTab(g.path);
        root.appendChild(item);
      }
    });
  }
  function syncMenuActive() {
    $$('#menu .menu-item[data-path]').forEach((n) => {
      const on = n.dataset.path === activePath;
      n.classList.toggle('active', on);
      if (on) { let p = n.parentElement; while (p && p.id !== 'menu') { if (p.classList.contains('submenu')) { p.style.display = 'block'; p.previousElementSibling.classList.add('open'); } p = p.parentElement; } }
    });
  }

  /* ============================================================
     页面：仪表盘
     ============================================================ */
  registerView('/dashboard', '首页', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">工作台</div></div>`));
    const stats = [
      { num: '12,846', label: '今日访问量', icon: '👁', bg: '#1ab394' },
      { num: '328', label: '在线用户', icon: '🟢', bg: '#409eff' },
      { num: '17', label: '待办事项', icon: '📋', bg: '#e6a23c' },
      { num: '5', label: '未读消息', icon: '✉️', bg: '#f56c6c' },
    ];
    const grid = el(`<div class="stat-grid"></div>`);
    stats.forEach((s) => grid.appendChild(el(`<div class="stat-card"><div class="stat-icon" style="background:${s.bg}">${s.icon}</div><div class="stat-meta"><div class="num">${s.num}</div><div class="label">${s.label}</div></div></div>`)));
    c.appendChild(grid);

    const row = el(`<div class="dash-row"></div>`);
    // 柱状图
    const barCard = el(`<div class="card"><div class="chart-title">近 7 日访问趋势</div></div>`);
    barCard.appendChild(barChart());
    // 饼图
    const pieCard = el(`<div class="card"><div class="chart-title">浏览器占比</div></div>`);
    pieCard.appendChild(pieChart());
    row.appendChild(barCard); row.appendChild(pieCard);
    c.appendChild(row);

    const row2 = el(`<div class="dash-row"></div>`);
    const todoCard = el(`<div class="card"><div class="chart-title">待办事项</div></div>`);
    const todos = [
      { t: '审核「用户管理」新增需求', done: false },
      { t: 'Review 角色权限接口 PR', done: false },
      { t: '更新若依官网公告', done: true },
      { t: '导出 7 月访问数据报表', done: false },
      { t: '修复登录验证码偶发失效', done: true },
    ];
    todos.forEach((td) => {
      const item = el(`<div class="todo-item ${td.done ? 'done' : ''}"><span class="switch ${td.done ? 'on' : ''}"></span><span>${td.t}</span></div>`);
      $('.switch', item).onclick = () => { item.classList.toggle('done'); $('.switch', item).classList.toggle('on'); };
      todoCard.appendChild(item);
    });
    const tlCard = el(`<div class="card"><div class="chart-title">最新动态</div><div class="timeline"></div></div>`);
    const acts = [
      { who: '张三', what: '提交了代码生成模块', time: '10 分钟前' },
      { who: '李四', what: '新增角色「开发角色」', time: '1 小时前' },
      { who: 'admin', what: '修改系统参数配置', time: '3 小时前' },
      { who: 'ry', what: '发布了版本 v3.8.8 公告', time: '昨天' },
    ];
    acts.forEach((a) => tlCard.querySelector('.timeline').appendChild(el(`<div class="tl-item"><b>${a.who}</b> ${a.what}<div class="tl-time">${a.time}</div></div>`)));
    row2.appendChild(todoCard); row2.appendChild(tlCard);
    c.appendChild(row2);
  });

  function barChart() {
    const data = [820, 932, 901, 934, 1290, 1330, 1320];
    const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const W = 560, H = 240, pad = 30, max = 1400;
    const bw = (W - pad * 2) / data.length;
    let bars = '';
    data.forEach((d, i) => {
      const h = (d / max) * (H - pad * 2);
      const x = pad + i * bw + bw * 0.2;
      const y = H - pad - h;
      bars += `<rect x="${x}" y="${y}" width="${bw * 0.6}" height="${h}" rx="3" fill="#1ab394"><title>${labels[i]}: ${d}</title></rect>`;
      bars += `<text x="${x + bw * 0.3}" y="${y - 6}" font-size="11" fill="#666" text-anchor="middle">${d}</text>`;
      bars += `<text x="${x + bw * 0.3}" y="${H - pad + 16}" font-size="11" fill="#888" text-anchor="middle">${labels[i]}</text>`;
    });
    return el(`<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:240px">${bars}
      <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="#eee"/>
      <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" stroke="#eee"/></svg>`);
  }
  function pieChart() {
    const data = [{ n: 'Chrome', v: 48, c: '#1ab394' }, { n: 'Safari', v: 22, c: '#409eff' }, { n: 'Edge', v: 18, c: '#e6a23c' }, { n: 'Firefox', v: 12, c: '#f56c6c' }];
    const total = data.reduce((s, d) => s + d.v, 0), R = 70, cx = 90, cy = 90;
    let ang = -Math.PI / 2, paths = '';
    data.forEach((d) => {
      const a2 = ang + (d.v / total) * Math.PI * 2;
      const x1 = cx + R * Math.cos(ang), y1 = cy + R * Math.sin(ang);
      const x2 = cx + R * Math.cos(a2), y2 = cy + R * Math.sin(a2);
      const large = d.v / total > 0.5 ? 1 : 0;
      paths += `<path d="M${cx} ${cy} L${x1} ${y1} A${R} ${R} 0 ${large} 1 ${x2} ${y2} Z" fill="${d.c}"><title>${d.n}: ${d.v}%</title></path>`;
      ang = a2;
    });
    let legend = '';
    data.forEach((d) => legend += `<div style="display:flex;align-items:center;gap:6px;margin:5px 0;font-size:13px"><span style="width:10px;height:10px;border-radius:2px;background:${d.c}"></span>${d.n} ${d.v}%</div>`);
    const wrap = el(`<div style="display:flex;align-items:center;gap:20px">
      <svg viewBox="0 0 180 180" style="width:160px;height:160px">${paths}</svg>
      <div>${legend}</div></div>`);
    return wrap;
  }

  /* ============================================================
     页面：用户管理（CRUD 全流程）
     ============================================================ */
  let userQuery = { userName: '', phone: '', status: '' };
  let userPage = 1; const userPageSize = 5;

  registerView('/system/user', '用户管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">用户管理</div>
      <div><button class="btn btn-primary" id="u-add">＋ 新增</button></div></div>`));

    const search = el(`<div class="card search-bar">
      <div class="form-item"><label>用户名称</label><input id="q-user" placeholder="请输入用户名称" value="${userQuery.userName}"></div>
      <div class="form-item"><label>手机号码</label><input id="q-phone" placeholder="请输入手机号" value="${userQuery.phone}"></div>
      <div class="form-item"><label>状态</label><select id="q-status">
        <option value="">全部</option><option value="0" ${userQuery.status === '0' ? 'selected' : ''}>正常</option><option value="1" ${userQuery.status === '1' ? 'selected' : ''}>停用</option></select></div>
      <button class="btn btn-primary" id="u-search">搜索</button>
      <button class="btn" id="u-reset">重置</button></div>`);
    c.appendChild(search);

    const tableCard = el(`<div class="card"><table class="table"><thead><tr>
      <th>用户ID</th><th>用户名称</th><th>用户昵称</th><th>部门</th><th>手机号码</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead><tbody id="u-body"></tbody></table>
      <div class="pagination" id="u-page"></div></div>`);
    c.appendChild(tableCard);

    $('#u-add', c).onclick = () => openUserForm(null);
    $('#u-search', c).onclick = () => { userQuery = { userName: $('#q-user', c).value.trim(), phone: $('#q-phone', c).value.trim(), status: $('#q-status', c).value }; userPage = 1; renderUsers(c); };
    $('#u-reset', c).onclick = () => { userQuery = { userName: '', phone: '', status: '' }; userPage = 1; $('#q-user', c).value = ''; $('#q-phone', c).value = ''; $('#q-status', c).value = ''; renderUsers(c); };

    renderUsers(c);
  });

  function renderUsers(c) {
    let list = loadUsers();
    if (userQuery.userName) list = list.filter((u) => u.userName.includes(userQuery.userName));
    if (userQuery.phone) list = list.filter((u) => u.phone.includes(userQuery.phone));
    if (userQuery.status) list = list.filter((u) => u.status === userQuery.status);
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / userPageSize));
    if (userPage > pages) userPage = pages;
    list = list.slice((userPage - 1) * userPageSize, userPage * userPageSize);

    const body = $('#u-body', c); body.innerHTML = '';
    if (!list.length) { body.appendChild(el(`<tr><td colspan="8" class="empty">暂无数据</td></tr>`)); }
    list.forEach((u) => {
      const tr = el(`<tr>
        <td>${u.id}</td><td>${u.userName}</td><td>${u.nickName}</td><td>${u.dept}</td><td>${u.phone}</td>
        <td><span class="tag ${u.status === '0' ? 'tag-green' : 'tag-red'}">${u.status === '0' ? '正常' : '停用'}</span></td>
        <td>${u.createTime}</td>
        <td class="op"><a data-act="edit">编辑</a><a data-act="reset">重置密码</a><a class="danger" data-act="del">删除</a></td></tr>`);
      $('[data-act="edit"]', tr).onclick = () => openUserForm(u);
      $('[data-act="reset"]', tr).onclick = () => { toast(`已发送重置密码邮件至 ${u.email}`, 'info'); };
      $('[data-act="del"]', tr).onclick = () => confirmDel(u);
      body.appendChild(tr);
    });

    const pg = $('#u-page', c); pg.innerHTML = '';
    const mk = (label, page, dis, act) => { const b = el(`<button ${dis ? 'disabled' : ''} class="${act ? 'active' : ''}">${label}</button>`); if (!dis) b.onclick = () => { userPage = page; renderUsers(c); }; return b; };
    pg.appendChild(mk('上一页', userPage - 1, userPage === 1));
    for (let i = 1; i <= pages; i++) pg.appendChild(mk(i, i, false, i === userPage));
    pg.appendChild(mk('下一页', userPage + 1, userPage === pages));
    pg.appendChild(el(`<span style="margin-left:8px">共 ${total} 条</span>`));
  }

  function openUserForm(user) {
    const isEdit = !!user;
    const roles = loadRoles();
    const body = el(`<div>
      <div class="form-row"><div class="form-item"><label>用户昵称 *</label><input id="f-nick" value="${user ? user.nickName : ''}" placeholder="请输入昵称"></div>
        <div class="form-item"><label>归属部门 *</label><select id="f-dept"><option>研发部门</option><option>测试部门</option><option>产品部门</option></select></div></div>
      <div class="form-row"><div class="form-item"><label>用户名 *</label><input id="f-user" value="${user ? user.userName : ''}" ${isEdit ? 'disabled' : ''} placeholder="登录用户名"></div>
        <div class="form-item"><label>用户角色</label><select id="f-role">${roles.map((r) => `<option ${user && user.roles === r.roleName ? 'selected' : ''}>${r.roleName}</option>`).join('')}</select></div></div>
      <div class="form-row"><div class="form-item"><label>手机号码</label><input id="f-phone" value="${user ? user.phone : ''}" placeholder="请输入手机号"></div>
        <div class="form-item"><label>邮箱</label><input id="f-email" value="${user ? user.email : ''}" placeholder="请输入邮箱"></div></div>
      <div class="form-row"><div class="form-item"><label>状态</label><select id="f-status"><option value="0" ${!user || user.status === '0' ? 'selected' : ''}>正常</option><option value="1" ${user && user.status === '1' ? 'selected' : ''}>停用</option></select></div>
        <div class="form-item"><label>备注</label><input id="f-remark" placeholder="请输入备注"></div></div>
    </div>`);

    openModal({
      title: isEdit ? '编辑用户' : '新增用户', width: 620, body,
      onOk: (close) => {
        const nick = $('#f-nick', body).value.trim();
        const uname = $('#f-user', body).value.trim();
        if (!nick || !uname) { toast('请填写昵称与用户名', 'error'); return; }
        let list = loadUsers();
        if (isEdit) {
          const t = list.find((x) => x.id === user.id);
          Object.assign(t, { nickName: nick, dept: $('#f-dept', body).value, phone: $('#f-phone', body).value, email: $('#f-email', body).value, status: $('#f-status', body).value, roles: $('#f-role', body).value });
          toast('用户更新成功');
        } else {
          if (list.find((x) => x.userName === uname)) { toast('用户名已存在', 'error'); return; }
          list.push({ id: Math.max(0, ...list.map((x) => x.id)) + 1, userName: uname, nickName: nick, dept: $('#f-dept', body).value, phone: $('#f-phone', body).value, email: $('#f-email', body).value, status: $('#f-status', body).value, roles: $('#f-role', body).value, createTime: fmtDate() });
          toast('用户新增成功');
        }
        saveUsers(list); close(); renderUsers($('#content'));
      }
    });
  }

  function confirmDel(user) {
    const body = el(`<p style="font-size:14px;line-height:1.7">确认删除用户 <b>${user.userName}</b>（${user.nickName}）吗？此操作不可恢复。</p>`);
    openModal({ title: '删除确认', body, okText: '删 除', onOk: (close) => {
      let list = loadUsers().filter((x) => x.id !== user.id); saveUsers(list); close(); renderUsers($('#content')); toast('删除成功');
    } });
  }

  /* ============================================================
     页面：角色管理
     ============================================================ */
  let roleQuery = { name: '', status: '' }; let rolePage = 1; const rolePageSize = 5;
  registerView('/system/role', '角色管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">角色管理</div><div><button class="btn btn-primary" id="r-add">＋ 新增</button></div></div>`));
    const search = el(`<div class="card search-bar">
      <div class="form-item"><label>角色名称</label><input id="rq-name" value="${roleQuery.name}" placeholder="请输入角色名称"></div>
      <div class="form-item"><label>状态</label><select id="rq-status"><option value="">全部</option><option value="0" ${roleQuery.status === '0' ? 'selected' : ''}>正常</option><option value="1" ${roleQuery.status === '1' ? 'selected' : ''}>停用</option></select></div>
      <button class="btn btn-primary" id="r-search">搜索</button><button class="btn" id="r-reset">重置</button></div>`);
    c.appendChild(search);
    const card = el(`<div class="card"><table class="table"><thead><tr><th>角色编号</th><th>角色名称</th><th>权限字符</th><th>显示顺序</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead><tbody id="r-body"></tbody></table><div class="pagination" id="r-page"></div></div>`);
    c.appendChild(card);
    $('#r-add', c).onclick = () => openRoleForm(null);
    $('#r-search', c).onclick = () => { roleQuery = { name: $('#rq-name', c).value.trim(), status: $('#rq-status', c).value }; rolePage = 1; renderRoles(c); };
    $('#r-reset', c).onclick = () => { roleQuery = { name: '', status: '' }; rolePage = 1; $('#rq-name', c).value = ''; $('#rq-status', c).value = ''; renderRoles(c); };
    renderRoles(c);
  });

  function renderRoles(c) {
    let list = loadRoles();
    if (roleQuery.name) list = list.filter((r) => r.roleName.includes(roleQuery.name));
    if (roleQuery.status) list = list.filter((r) => r.status === roleQuery.status);
    const total = list.length, pages = Math.max(1, Math.ceil(total / rolePageSize));
    if (rolePage > pages) rolePage = pages;
    list = list.slice((rolePage - 1) * rolePageSize, rolePage * rolePageSize);
    const body = $('#r-body', c); body.innerHTML = '';
    if (!list.length) body.appendChild(el(`<tr><td colspan="7" class="empty">暂无数据</td></tr>`));
    list.forEach((r) => {
      const tr = el(`<tr><td>${r.id}</td><td>${r.roleName}</td><td>${r.roleKey}</td><td>${r.sort}</td>
        <td><span class="tag ${r.status === '0' ? 'tag-green' : 'tag-red'}">${r.status === '0' ? '正常' : '停用'}</span></td>
        <td>${r.createTime}</td><td class="op"><a data-act="edit">编辑</a><a data-act="auth">分配权限</a><a class="danger" data-act="del">删除</a></td></tr>`);
      $('[data-act="edit"]', tr).onclick = () => openRoleForm(r);
      $('[data-act="auth"]', tr).onclick = () => toast(`已为「${r.roleName}」打开权限分配`, 'info');
      $('[data-act="del"]', tr).onclick = () => { const b = el(`<p>确认删除角色 <b>${r.roleName}</b>？</p>`); openModal({ title: '删除确认', body: b, okText: '删 除', onOk: (close) => { saveRoles(loadRoles().filter((x) => x.id !== r.id)); close(); renderRoles(c); toast('删除成功'); } }); };
      body.appendChild(tr);
    });
    const pg = $('#r-page', c); pg.innerHTML = '';
    const mk = (l, p, dis, act) => { const b = el(`<button ${dis ? 'disabled' : ''} class="${act ? 'active' : ''}">${l}</button>`); if (!dis) b.onclick = () => { rolePage = p; renderRoles(c); }; return b; };
    pg.appendChild(mk('上一页', rolePage - 1, rolePage === 1));
    for (let i = 1; i <= pages; i++) pg.appendChild(mk(i, i, false, i === rolePage));
    pg.appendChild(mk('下一页', rolePage + 1, rolePage === pages));
    pg.appendChild(el(`<span style="margin-left:8px">共 ${total} 条</span>`));
  }

  function openRoleForm(role) {
    const isEdit = !!role;
    const body = el(`<div><div class="form-row"><div class="form-item"><label>角色名称 *</label><input id="rf-name" value="${role ? role.roleName : ''}" placeholder="请输入角色名称"></div>
      <div class="form-item"><label>权限字符 *</label><input id="rf-key" value="${role ? role.roleKey : ''}" placeholder="如：admin"></div></div>
      <div class="form-row"><div class="form-item"><label>显示顺序</label><input id="rf-sort" type="number" value="${role ? role.sort : 99}"></div>
      <div class="form-item"><label>状态</label><select id="rf-status"><option value="0" ${!role || role.status === '0' ? 'selected' : ''}>正常</option><option value="1" ${role && role.status === '1' ? 'selected' : ''}>停用</option></select></div></div>
      <div class="form-item"><label>菜单权限</label><div style="border:1px solid #e8e8e8;border-radius:4px;padding:10px;max-height:160px;overflow:auto">
        ${['用户管理', '角色管理', '菜单管理', '部门管理', '字典管理', '在线用户', '定时任务', '代码生成'].map((m) => `<label style="display:inline-flex;align-items:center;gap:4px;margin:4px 12px 4px 0;font-size:13px"><input type="checkbox" checked>${m}</label>`).join('')}
      </div></div></div>`);
    openModal({ title: isEdit ? '编辑角色' : '新增角色', width: 600, body, onOk: (close) => {
      const name = $('#rf-name', body).value.trim(), key = $('#rf-key', body).value.trim();
      if (!name || !key) { toast('请填写角色名称与权限字符', 'error'); return; }
      let list = loadRoles();
      if (isEdit) { Object.assign(list.find((x) => x.id === role.id), { roleName: name, roleKey: key, sort: +$('#rf-sort', body).value, status: $('#rf-status', body).value }); toast('角色更新成功'); }
      else { if (list.find((x) => x.roleKey === key)) { toast('权限字符已存在', 'error'); return; } list.push({ id: Math.max(0, ...list.map((x) => x.id)) + 1, roleName: name, roleKey: key, sort: +$('#rf-sort', body).value, status: $('#rf-status', body).value, createTime: fmtDate() }); toast('角色新增成功'); }
      saveRoles(list); close(); renderRoles($('#content'));
    } });
  }

  /* ============================================================
     页面：菜单管理（树形）
     ============================================================ */
  registerView('/system/menu', '菜单管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">菜单管理</div><div><button class="btn btn-primary">＋ 新增</button></div></div>`));
    const tree = [
      { name: '系统管理', icon: '⚙️', children: [
        { name: '用户管理', icon: '👤' }, { name: '角色管理', icon: '🔑' }, { name: '菜单管理', icon: '📑' }, { name: '部门管理', icon: '🏢' } ] },
      { name: '系统监控', icon: '📡', children: [
        { name: '在线用户', icon: '🟢' }, { name: '定时任务', icon: '⏰' }, { name: '服务监控', icon: '🖥️' } ] },
      { name: '系统工具', icon: '🧰', children: [ { name: '代码生成', icon: '⚙️' }, { name: '系统接口', icon: '🔗' } ] },
    ];
    const card = el(`<div class="card"></div>`);
    tree.forEach((n) => card.appendChild(renderTreeNode(n)));
    c.appendChild(card);
  });
  function renderTreeNode(node) {
    const wrap = el(`<div class="tree-node"></div>`);
    const row = el(`<div class="tn-row"><span>${node.icon || '📁'}</span><span>${node.name}</span></div>`);
    wrap.appendChild(row);
    if (node.children) {
      const child = el(`<div class="tree-children"></div>`);
      node.children.forEach((cn) => child.appendChild(renderTreeNode(cn)));
      wrap.appendChild(child);
      row.style.cursor = 'pointer';
      row.onclick = () => { child.style.display = child.style.display === 'none' ? 'block' : 'none'; };
    }
    return wrap;
  }

  /* ============================================================
     占位页（其余菜单项）
     ============================================================ */
  ['/system/dept', '/system/post', '/system/dict', '/system/config', '/system/notice', '/system/log',
   '/monitor/online', '/monitor/job', '/monitor/server', '/monitor/cache',
   '/tool/build', '/tool/gen', '/tool/swagger'].forEach((p) => {
    const title = (MENUS.flatMap((g) => g.children || [g]).find((x) => x.path === p) || {}).title || '页面';
    registerView(p, title, (c) => {
      c.appendChild(el(`<div class="page-head"><div class="page-title">${title}</div></div>`));
      const card = el(`<div class="card"><div class="empty">
        <div style="font-size:48px;margin-bottom:10px">🛠️</div>
        <div style="font-size:15px;color:#666">「${title}」模块已接入路由</div>
        <div style="font-size:13px;color:#999;margin-top:6px">当前为前端原型占位页，接入 RuoYi 后端接口后即可展示真实数据</div>
      </div></div>`);
      c.appendChild(card);
    });
  });

  /* ============================================================
     登录 / 鉴权
     ============================================================ */
  let captchaText = '';
  function drawCaptcha() {
    const cv = $('#captcha-canvas'); if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 110, 40);
    ctx.fillStyle = '#f6f6f6'; ctx.fillRect(0, 0, 110, 40);
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    captchaText = '';
    for (let i = 0; i < 4; i++) {
      const ch = chars[Math.floor(Math.random() * chars.length)]; captchaText += ch;
      ctx.font = 'bold 24px Arial'; ctx.fillStyle = `hsl(${Math.random() * 360},60%,45%)`;
      ctx.save(); ctx.translate(18 + i * 24, 28); ctx.rotate((Math.random() - 0.5) * 0.5);
      ctx.fillText(ch, 0, 0); ctx.restore();
    }
    for (let i = 0; i < 4; i++) { ctx.strokeStyle = `hsl(${Math.random() * 360},60%,70%)`; ctx.beginPath(); ctx.moveTo(Math.random() * 110, Math.random() * 40); ctx.lineTo(Math.random() * 110, Math.random() * 40); ctx.stroke(); }
  }

  function doLogin(e) {
    e.preventDefault();
    const u = $('#username').value.trim(), p = $('#password').value.trim(), cap = $('#captcha').value.trim().toUpperCase();
    if (!u || !p) { toast('请输入用户名和密码', 'error'); return; }
    if (cap !== captchaText) { toast('验证码错误', 'error'); drawCaptcha(); return; }
    if (u === 'admin' && p === 'admin123') {
      localStorage.setItem('ry_token', 'mock-token-' + Date.now());
      localStorage.setItem('ry_user', u);
      enterApp();
    } else {
      toast('用户名或密码错误（演示账号 admin/admin123）', 'error');
    }
  }

  function enterApp() {
    $('#login-view').style.display = 'none';
    $('#app-view').style.display = 'flex';
    $('#user-name').textContent = localStorage.getItem('ry_user') || 'admin';
    renderMenu();
    openTab('/dashboard');
    syncMenuActive();
    toast('登录成功，欢迎使用若依管理系统', 'success');
  }

  function logout() {
    localStorage.removeItem('ry_token');
    $('#app-view').style.display = 'none';
    $('#login-view').style.display = 'flex';
    drawCaptcha();
    toast('已退出登录', 'info');
  }

  /* ============================================================
     事件绑定 / 初始化
     ============================================================ */
  function init() {
    $('#login-form').addEventListener('submit', doLogin);
    $('#captcha-canvas').addEventListener('click', drawCaptcha);
    drawCaptcha();

    $('#toggle-sidebar').onclick = () => { sidebarCollapsed = !sidebarCollapsed; $('#sidebar').classList.toggle('collapsed', sidebarCollapsed); };
    const ud = $('#user-dropdown');
    ud.onclick = (e) => { if (e.target.closest('.dropdown-item')) return; $('#user-menu').classList.toggle('show'); };
    document.addEventListener('click', (e) => { if (!e.target.closest('#user-dropdown')) $('#user-menu').classList.remove('show'); });
    $$('#user-menu .dropdown-item').forEach((it) => it.onclick = () => {
      const a = it.dataset.action; $('#user-menu').classList.remove('show');
      if (a === 'logout') logout();
      else if (a === 'profile') openTab('/system/user');
      else toast('功能演示中', 'info');
    });
    $('#btn-fullscreen').onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); };

    if (localStorage.getItem('ry_token')) enterApp();
  }

  document.addEventListener('DOMContentLoaded', init);

  /* 暴露内部能力给业务模块脚本（business.js）扩展 */
  window.RY = {
    MENUS, registerView, openModal, toast, el, fmtDate,
    $: (s, r) => $(s, r),
    $$: (s, r) => $$(s, r),
    openTab: (p) => openTab(p),
    rerender: () => { renderContent(); syncMenuActive(); renderTabs(); renderBreadcrumb(); },
  };
})();
