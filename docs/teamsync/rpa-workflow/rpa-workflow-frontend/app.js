// ============================================================
// RPA Workflow Demo — frontend logic
// ============================================================

const state = {
  baseUrl: localStorage.getItem('baseUrl') || 'http://localhost:8000',
  token: localStorage.getItem('token') || null,
  currentProjectId: null,
  currentWorkflowId: null,
  nodes: [],          // [{id, node_content_id, ...}]
  edges: [],          // [{id, source_node_id, target_node_id, label, edge_type}]
  contentsById: {},   // node_content_id -> NodeContentInfo
  positions: {},      // node_id -> {x, y}
  executionId: null,
  logs: [],           // [{id, workflow_node_id, status, input_data, output_data, ...}]
  pollHandle: null,
  pendingApproval: null,  // {log, node, content, choices}
};

// ------------------------------------------------------------
// Utilities
// ------------------------------------------------------------

const $ = (id) => document.getElementById(id);

function jsonPretty(obj) {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

function authHeaders() {
  return state.token ? { 'Authorization': `Bearer ${state.token}` } : {};
}

async function api(path, opts = {}) {
  const url = `${state.baseUrl}${path}`;
  const headers = { 'Content-Type': 'application/json', ...authHeaders(), ...(opts.headers || {}) };
  const res = await fetch(url, { ...opts, headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status} ${res.statusText}: ${text}`);
  }
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json') ? res.json() : res.text();
}

function setStatus(elId, text, color = 'text-slate-600') {
  const el = $(elId);
  el.className = `text-sm ${color}`;
  el.textContent = text;
}

// ------------------------------------------------------------
// Backend ping
// ------------------------------------------------------------

async function ping() {
  setStatus('pingStatus', '...', 'text-slate-500');
  try {
    await api('/public/webhook/ping');
    setStatus('pingStatus', '✓ backend 通', 'text-emerald-600');
  } catch (e) {
    setStatus('pingStatus', `✗ ${e.message}`, 'text-red-600');
  }
}

// ------------------------------------------------------------
// Login / logout
// ------------------------------------------------------------

const AUTH_URL = 'https://api.scfg.io/public/auth/signin';

async function login() {
  const u = $('loginUser').value.trim();
  const p = $('loginPass').value;
  const clientId = ($('authClientId') && $('authClientId').value.trim()) || 'string';
  const clientSecret = ($('authClientSecret') && $('authClientSecret').value) || 'string';
  if (!u || !p) { setStatus('loginStatus', '請輸入帳密', 'text-red-600'); return; }
  setStatus('loginStatus', '登入中...', 'text-slate-500');
  try {
    const body = new URLSearchParams({
      grant_type: 'password',
      username: u,
      password: p,
      scope: '',
      client_id: clientId,
      client_secret: clientSecret,
    }).toString();
    const res = await fetch(AUTH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
      },
      body,
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    state.token = data.access_token;
    localStorage.setItem('token', state.token);
    localStorage.setItem('authClientId', clientId);
    setStatus('loginStatus', `✓ 已登入 ${u}`, 'text-emerald-600');
    refreshAuthUI();
    await loadProjects();
    if (typeof loadNodeContents === 'function') await loadNodeContents();
    if (typeof loadProjectsIntoBuilder === 'function') await loadProjectsIntoBuilder();
  } catch (e) {
    setStatus('loginStatus', `✗ ${e.message}`, 'text-red-600');
  }
}

function logout() {
  state.token = null;
  localStorage.removeItem('token');
  setStatus('loginStatus', '已登出', 'text-slate-500');
  refreshAuthUI();
}

function refreshAuthUI() {
  const loggedIn = !!state.token;
  $('btnLogin').classList.toggle('hidden', loggedIn);
  $('btnLogout').classList.toggle('hidden', !loggedIn);
}

// ------------------------------------------------------------
// Projects / workflows
// ------------------------------------------------------------

async function loadProjects() {
  if (!state.token) return;
  try {
    const projects = await api('/private/projects/');
    const sel = $('projectSelect');
    sel.innerHTML = '<option value="">-- 選專案 --</option>';
    for (const p of projects) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.name} (${p.id.slice(0, 8)})`;
      sel.appendChild(opt);
    }
  } catch (e) {
    console.error(e);
    setStatus('loginStatus', `載入專案失敗: ${e.message}`, 'text-red-600');
  }
}

async function loadWorkflowsForProject(projectId) {
  if (!projectId) return;
  state.currentProjectId = projectId;
  const sel = $('workflowSelect');
  sel.innerHTML = '<option value="">載入中...</option>';
  try {
    const workflows = await api(`/private/workflows/projects/${projectId}/workflows`);
    sel.innerHTML = '<option value="">-- 選 workflow --</option>';
    for (const wf of workflows) {
      const opt = document.createElement('option');
      opt.value = wf.id;
      opt.textContent = `${wf.name} ${wf.is_active ? '' : '[停用]'}`;
      sel.appendChild(opt);
    }
  } catch (e) {
    sel.innerHTML = '<option value="">載入失敗</option>';
    console.error(e);
  }
}

// ------------------------------------------------------------
// Load workflow graph (nodes + edges + contents)
// ------------------------------------------------------------

async function loadGraph(workflowId) {
  if (!workflowId) return;
  state.currentWorkflowId = workflowId;
  $('manualWfId').value = workflowId;
  $('graphPlaceholder').style.display = 'none';
  $('graphMeta').textContent = '載入中...';

  try {
    const [nodes, edges] = await Promise.all([
      api(`/private/workflows/${workflowId}/nodes`),
      api(`/private/workflows/${workflowId}/edges`),
    ]);

    // contents 已隨 node payload 帶下來?如果沒有就逐個 fetch
    state.nodes = nodes;
    state.edges = edges;
    state.contentsById = {};
    for (const n of nodes) {
      // WorkflowNodeInfo 可能直接攜帶 node_content
      const c = n.node_content || n.content;
      if (c) state.contentsById[n.node_content_id || c.id] = c;
    }
    // 補抓沒拿到的 content
    const missing = nodes.filter(n => !state.contentsById[n.node_content_id]);
    for (const n of missing) {
      try {
        const c = await api(`/private/node-contents/${n.node_content_id}`);
        state.contentsById[n.node_content_id] = c;
      } catch (e) {
        console.warn('content fetch failed', n.node_content_id, e);
      }
    }

    layoutGraph();
    renderGraph();
    $('graphMeta').textContent = `${nodes.length} nodes / ${edges.length} edges`;
    if (typeof refreshEdgeSelects === 'function') refreshEdgeSelects();
  } catch (e) {
    $('graphPlaceholder').style.display = 'flex';
    $('graphPlaceholder').textContent = `載入失敗: ${e.message}`;
    $('graphMeta').textContent = '';
  }
}

// ------------------------------------------------------------
// Simple layered layout — BFS from start nodes
// ------------------------------------------------------------

function layoutGraph() {
  const { nodes, edges } = state;
  const inDeg = {};
  const outAdj = {};
  for (const n of nodes) { inDeg[n.id] = 0; outAdj[n.id] = []; }
  for (const e of edges) {
    if (inDeg[e.target_node_id] !== undefined) inDeg[e.target_node_id]++;
    if (outAdj[e.source_node_id]) outAdj[e.source_node_id].push(e.target_node_id);
  }
  // 起點:in-degree=0,如果沒有就用全部第一個
  const roots = nodes.filter(n => inDeg[n.id] === 0).map(n => n.id);
  if (roots.length === 0 && nodes.length > 0) roots.push(nodes[0].id);

  const level = {};
  const queue = roots.map(id => ({ id, lv: 0 }));
  const seen = new Set();
  while (queue.length) {
    const { id, lv } = queue.shift();
    if (seen.has(id)) { level[id] = Math.max(level[id], lv); continue; }
    seen.add(id);
    level[id] = lv;
    for (const next of (outAdj[id] || [])) queue.push({ id: next, lv: lv + 1 });
  }
  // 沒被 BFS 到的(孤兒)放最後一層
  const maxLv = Math.max(0, ...Object.values(level));
  for (const n of nodes) if (level[n.id] === undefined) level[n.id] = maxLv + 1;

  // 同層分散 Y
  const colCount = {};
  for (const n of nodes) colCount[level[n.id]] = (colCount[level[n.id]] || 0) + 1;
  const colIndex = {};
  const positions = {};
  const COL_W = 220;
  const ROW_H = 110;
  const PAD_X = 40;
  const PAD_Y = 30;
  for (const n of nodes) {
    const lv = level[n.id];
    const idx = (colIndex[lv] = (colIndex[lv] || 0) + 1) - 1;
    positions[n.id] = {
      x: PAD_X + lv * COL_W,
      y: PAD_Y + idx * ROW_H,
    };
  }
  state.positions = positions;
}

// ------------------------------------------------------------
// Render graph (HTML cards + SVG edges)
// ------------------------------------------------------------

const NODE_W = 180;
const NODE_H = 70;
const TYPE_BADGE = {
  start: 'bg-emerald-100 text-emerald-700',
  end: 'bg-slate-200 text-slate-700',
  manual: 'bg-amber-100 text-amber-800',
  api_call: 'bg-blue-100 text-blue-700',
  parser: 'bg-purple-100 text-purple-700',
  if_else: 'bg-pink-100 text-pink-700',
  switch: 'bg-cyan-100 text-cyan-700',
  loop: 'bg-orange-100 text-orange-700',
};

function renderGraph() {
  const layer = $('nodeLayer');
  layer.innerHTML = '';
  const { nodes, edges, positions, contentsById } = state;
  if (nodes.length === 0) {
    $('graphPlaceholder').style.display = 'flex';
    return;
  }

  // 算 container 大小
  let maxX = 0, maxY = 0;
  for (const id in positions) {
    maxX = Math.max(maxX, positions[id].x + NODE_W);
    maxY = Math.max(maxY, positions[id].y + NODE_H);
  }
  layer.style.width = `${maxX + 40}px`;
  layer.style.height = `${maxY + 40}px`;

  // Map log status onto node
  const lastLogPerNode = {};
  for (const log of state.logs) {
    const cur = lastLogPerNode[log.workflow_node_id];
    if (!cur || new Date(log.started_at) > new Date(cur.started_at)) {
      lastLogPerNode[log.workflow_node_id] = log;
    }
  }

  // Nodes
  for (const n of nodes) {
    const pos = positions[n.id];
    const content = contentsById[n.node_content_id] || {};
    const type = content.type || '?';
    const name = content.name || n.id.slice(0, 8);
    const log = lastLogPerNode[n.id];
    const statusClass = log ? `is-${log.status}` : '';

    const card = document.createElement('div');
    card.className = `node-card absolute bg-white border-2 border-slate-300 rounded-lg p-2 text-xs shadow-sm cursor-pointer hover:shadow-md ${statusClass}`;
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.width = `${NODE_W}px`;
    card.style.minHeight = `${NODE_H}px`;
    card.dataset.nodeId = n.id;
    card.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="px-1.5 py-0.5 rounded text-[10px] ${TYPE_BADGE[type] || 'bg-slate-100 text-slate-600'}">${type}</span>
        ${log ? `<span class="text-[10px] text-slate-500">${log.status}</span>` : ''}
      </div>
      <div class="font-semibold mt-1 truncate" title="${name}">${name}</div>
      <div class="text-[10px] text-slate-400 mt-0.5 truncate" title="${n.id}">${n.id.slice(0, 12)}…</div>
    `;
    card.addEventListener('click', () => showNodeDetail(n.id));
    layer.appendChild(card);
  }

  // Edges (SVG)
  const svg = $('edgeLayer');
  svg.setAttribute('width', `${maxX + 40}`);
  svg.setAttribute('height', `${maxY + 40}`);
  svg.innerHTML = `
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8"/>
      </marker>
    </defs>
  `;
  for (const e of edges) {
    const src = positions[e.source_node_id];
    const tgt = positions[e.target_node_id];
    if (!src || !tgt) continue;
    const x1 = src.x + NODE_W;
    const y1 = src.y + NODE_H / 2;
    const x2 = tgt.x;
    const y2 = tgt.y + NODE_H / 2;
    const mx = (x1 + x2) / 2;
    const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', 'edge-path');
    path.setAttribute('marker-end', 'url(#arrow)');
    svg.appendChild(path);

    if (e.label) {
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', mx);
      text.setAttribute('y', (y1 + y2) / 2 - 4);
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('class', 'edge-label');
      text.textContent = e.label;
      svg.appendChild(text);
    }
  }
}

function showNodeDetail(nodeId) {
  const node = state.nodes.find(n => n.id === nodeId);
  const content = state.contentsById[node?.node_content_id] || {};
  const log = state.logs
    .filter(l => l.workflow_node_id === nodeId)
    .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))[0];

  alert(
    `Node: ${content.name || nodeId}\n` +
    `Type: ${content.type}\n` +
    `Args: ${jsonPretty(content.args)}\n\n` +
    (log
      ? `Latest log:\nstatus=${log.status}\ninput=${jsonPretty(log.input_data)}\noutput=${jsonPretty(log.output_data)}`
      : '尚無執行記錄')
  );
}

// ------------------------------------------------------------
// Execute workflow
// ------------------------------------------------------------

async function fetchApiKey() {
  const wfId = state.currentWorkflowId || $('manualWfId').value.trim();
  if (!wfId) return;
  try {
    const data = await api(`/public/workflow/${wfId}/api-key`);
    $('apiKey').value = data.apiKey || data.api_key || '';
    setStatus('execStatus', '✓ API key 已帶入', 'text-emerald-600');
  } catch (e) {
    setStatus('execStatus', `取 key 失敗: ${e.message}`, 'text-red-600');
  }
}

function parseInitialInput() {
  const raw = $('initialInput').value.trim();
  if (!raw) return null;
  try { return JSON.parse(raw); }
  catch (e) { throw new Error(`初始輸入不是合法 JSON: ${e.message}`); }
}

async function executePublic() {
  const wfId = state.currentWorkflowId || $('manualWfId').value.trim();
  const key = $('apiKey').value.trim();
  if (!wfId || !key) { setStatus('execStatus', '需要 workflow_id 與 api_key', 'text-red-600'); return; }
  try {
    const initial = parseInitialInput();
    setStatus('execStatus', '送出中...', 'text-slate-500');
    const data = await fetch(`${state.baseUrl}/public/workflow/${wfId}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify(initial || {}),
    }).then(r => r.json().then(j => ({ ok: r.ok, body: j })));
    if (!data.ok) throw new Error(JSON.stringify(data.body));
    state.executionId = data.body.execution_id;
    $('executionIdLabel').textContent = `execution: ${state.executionId}`;
    setStatus('execStatus', `✓ ${data.body.status || 'started'}`, 'text-emerald-600');
    await refreshLogs();
    startPolling();
  } catch (e) {
    setStatus('execStatus', `✗ ${e.message}`, 'text-red-600');
  }
}

async function executePrivate() {
  const wfId = state.currentWorkflowId || $('manualWfId').value.trim();
  if (!wfId) { setStatus('execStatus', '需要 workflow_id', 'text-red-600'); return; }
  if (!state.token) { setStatus('execStatus', '請先登入', 'text-red-600'); return; }
  try {
    const initial = parseInitialInput();
    setStatus('execStatus', '送出中...', 'text-slate-500');
    const data = await api(`/private/workflows/${wfId}/execute`, {
      method: 'POST',
      body: JSON.stringify(initial || {}),
    });
    state.executionId = data.execution_id;
    $('executionIdLabel').textContent = `execution: ${state.executionId}`;
    setStatus('execStatus', `✓ ${data.status || 'started'}`, 'text-emerald-600');
    await refreshLogs();
    startPolling();
  } catch (e) {
    setStatus('execStatus', `✗ ${e.message}`, 'text-red-600');
  }
}

// ------------------------------------------------------------
// Polling logs
// ------------------------------------------------------------

async function refreshLogs() {
  if (!state.executionId) return;
  try {
    const logs = await api(`/private/executions/${state.executionId}/logs`);
    state.logs = logs;
    renderLogs();
    renderGraph();    // refresh node colors
    detectPendingManual();
  } catch (e) {
    console.warn('refreshLogs failed', e);
  }
}

function renderLogs() {
  const container = $('logsContainer');
  if (state.logs.length === 0) {
    container.innerHTML = '<div class="text-slate-400 text-sm">尚無執行記錄</div>';
    return;
  }
  const sorted = [...state.logs].sort((a, b) => new Date(a.started_at) - new Date(b.started_at));
  container.innerHTML = sorted.map(log => {
    const node = state.nodes.find(n => n.id === log.workflow_node_id);
    const content = node ? state.contentsById[node.node_content_id] : null;
    const type = content?.type || '?';
    const name = content?.name || log.workflow_node_id.slice(0, 8);
    const statusColor = {
      pending: 'bg-slate-100 text-slate-600',
      running: 'bg-blue-100 text-blue-700',
      success: 'bg-emerald-100 text-emerald-700',
      failed: 'bg-red-100 text-red-700',
    }[log.status] || 'bg-slate-100 text-slate-600';
    return `
      <div class="border rounded p-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="px-1.5 py-0.5 rounded text-[10px] ${TYPE_BADGE[type] || 'bg-slate-100'}">${type}</span>
            <span class="font-semibold">${name}</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] ${statusColor}">${log.status}</span>
          </div>
          <span class="text-[10px] text-slate-400">${log.id.slice(0, 12)}…</span>
        </div>
        <details class="mt-1">
          <summary class="cursor-pointer text-slate-500">input / output</summary>
          <div class="grid grid-cols-2 gap-2 mt-1">
            <div><div class="text-slate-400">input</div><pre class="json bg-slate-50 p-1 rounded">${escapeHtml(jsonPretty(log.input_data))}</pre></div>
            <div><div class="text-slate-400">output</div><pre class="json bg-slate-50 p-1 rounded">${escapeHtml(jsonPretty(log.output_data))}</pre></div>
          </div>
          ${log.error_message ? `<div class="mt-1 text-red-600">error: ${escapeHtml(log.error_message)}</div>` : ''}
        </details>
      </div>
    `;
  }).join('');
}

function escapeHtml(s) {
  return (s ?? '').toString()
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function startPolling() {
  stopPolling();
  if (!$('autoPoll').checked) return;
  state.pollHandle = setInterval(refreshLogs, 1500);
}
function stopPolling() {
  if (state.pollHandle) { clearInterval(state.pollHandle); state.pollHandle = null; }
}

// ------------------------------------------------------------
// Detect & handle manual approval
// ------------------------------------------------------------

function detectPendingManual() {
  // 找一個還在 pending/running 且是 manual 型別的 log
  const pending = state.logs.find(log => {
    if (!['pending', 'running'].includes(log.status)) return false;
    const node = state.nodes.find(n => n.id === log.workflow_node_id);
    const content = node ? state.contentsById[node.node_content_id] : null;
    return content?.type === 'manual';
  });

  if (!pending) {
    state.pendingApproval = null;
    $('approvalSection').classList.add('hidden');
    return;
  }

  if (state.pendingApproval?.log?.id === pending.id) return;  // 已經顯示同一個

  const node = state.nodes.find(n => n.id === pending.workflow_node_id);
  const content = state.contentsById[node.node_content_id];
  const outgoing = state.edges.filter(e => e.source_node_id === pending.workflow_node_id);
  state.pendingApproval = { log: pending, node, content, choices: outgoing };

  $('approvalSection').classList.remove('hidden');
  $('approvalNodeInfo').innerHTML = `
    <div><strong>${content.name}</strong> (log_id: <code class="text-xs">${pending.id}</code>)</div>
    <div class="mt-1">指示: ${content.args?.instruction || '(無)'}</div>
    <div class="mt-1">input: <code class="text-xs">${escapeHtml(jsonPretty(pending.input_data))}</code></div>
  `;
  $('approvalOutput').value = jsonPretty(pending.input_data || {});

  const labelBox = $('approvalLabelButtons');
  labelBox.innerHTML = '';
  if (outgoing.length <= 1) {
    labelBox.innerHTML = '<span class="text-xs text-slate-500">只有一條出邊,不需指定 label</span>';
  } else {
    for (const e of outgoing) {
      const btn = document.createElement('button');
      btn.className = 'px-2 py-1 text-xs rounded border border-amber-400 bg-white hover:bg-amber-100';
      btn.textContent = e.label || '(no label)';
      btn.dataset.label = e.label || '';
      btn.addEventListener('click', () => {
        for (const b of labelBox.children) b.classList.remove('bg-amber-300');
        btn.classList.add('bg-amber-300');
      });
      labelBox.appendChild(btn);
    }
  }
}

async function submitApproval() {
  const pa = state.pendingApproval;
  if (!pa) return;
  if (!state.token) { alert('Manual approve 需要 JWT 登入'); return; }

  let label = null;
  for (const b of $('approvalLabelButtons').children) {
    if (b.classList.contains('bg-amber-300')) { label = b.dataset.label || null; break; }
  }

  let outputData;
  try { outputData = JSON.parse($('approvalOutput').value || '{}'); }
  catch (e) { alert(`output_data 不是合法 JSON: ${e.message}`); return; }

  const body = {
    node_log_id: pa.log.id,
    approved: true,
    approved_by: $('approvalBy').value || 'demo_user',
    label,
    comment: $('approvalComment').value || null,
    output_data: outputData,
  };

  try {
    await api(`/private/executions/${state.executionId}/manual-approve`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    $('approvalSection').classList.add('hidden');
    state.pendingApproval = null;
    await refreshLogs();
  } catch (e) {
    alert(`審核失敗: ${e.message}`);
  }
}

// ============================================================
// Builder — create NodeContent / Workflow / WorkflowNode / Edge
// ============================================================

// 各 type 的 args 範例(套用範例 args 按鈕用)
const ARGS_PRESETS = {
  start: {},
  end: {},
  api_call: {
    url: 'https://httpbin.org/anything',
    method: 'POST',
    query: { kw: '${input.keyword}' },
    body: { customer_id: '${input.customer_id}', amount: '${input.amount}' },
    body_schema: {
      customer_id: { type: 'string', required: true },
      amount: { type: 'number', required: true, default: 0 }
    },
    headers: { 'Content-Type': 'application/json' },
  },
  parser: {
    rules: {
      user: {
        name: '${input.name}',
        is_vip: true,
        tags: ['${input.tag}', 'fixed-tag']
      },
      raw_amount: '${input.amount}'
    }
  },
  if_else: {
    condition: 'input.amount > 1000'
  },
  switch: {
    mode: 'value',
    value_path: 'input.status',
    cases: [
      { label: 'paid', match: 'paid' },
      { label: 'pending', match: 'pending' },
      { label: 'refund', match: 'refund' }
    ],
    default_label: 'unknown'
  },
  loop: {
    mode: 'for_each',
    items_path: 'input.items',
    max_iter: 1000
  },
  manual: {
    instruction: '請審核此筆訂單',
    timeout_seconds: 3600
  }
};

function setBuilderStatus(elId, text, ok = true) {
  const el = $(elId);
  el.className = `text-xs ${ok ? 'text-emerald-600' : 'text-red-600'}`;
  el.textContent = text;
}

function applyArgsPreset() {
  const t = $('ncType').value;
  $('ncArgs').value = JSON.stringify(ARGS_PRESETS[t] || {}, null, 2);
}

async function createNodeContent() {
  const name = $('ncName').value.trim();
  const type = $('ncType').value;
  if (!name) { setBuilderStatus('ncStatus', '請輸入名稱', false); return; }

  let args;
  try { args = JSON.parse($('ncArgs').value || '{}'); }
  catch (e) { setBuilderStatus('ncStatus', `args JSON 錯誤: ${e.message}`, false); return; }

  const payload = {
    name,
    type,
    args,
    is_active: true,
    company_id: $('ncCompany').value.trim() || null,
    department_id: $('ncDept').value.trim() || null,
  };

  if (!state.token) { setBuilderStatus('ncStatus', '需要 JWT 登入', false); return; }
  try {
    const res = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setBuilderStatus('ncStatus', `✓ 建好了 id=${res.id.slice(0, 12)}`);
    await loadNodeContents();
  } catch (e) {
    setBuilderStatus('ncStatus', `✗ ${e.message}`, false);
  }
}

async function loadNodeContents() {
  if (!state.token) return;
  try {
    const list = await api('/private/node-contents?limit=200&include_usage=false');
    const sel = $('ncSelect');
    const cur = sel.value;
    sel.innerHTML = '<option value="">-- 選 NodeContent 模板 --</option>';
    for (const c of list) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `[${c.type}] ${c.name}`;
      sel.appendChild(opt);
    }
    if (cur) sel.value = cur;
  } catch (e) {
    console.error('load node-contents failed', e);
  }
}

async function loadProjectsIntoBuilder() {
  if (!state.token) return;
  try {
    const projects = await api('/private/projects/');
    const sel = $('bWorkflowProject');
    sel.innerHTML = '<option value="">-- 選專案 --</option>';
    for (const p of projects) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.name}`;
      sel.appendChild(opt);
    }
  } catch (e) {
    console.error('load projects (builder) failed', e);
  }
}

async function createWorkflow() {
  const projectId = $('bWorkflowProject').value;
  const name = $('bWorkflowName').value.trim();
  if (!projectId) { setBuilderStatus('wfStatus', '請選專案', false); return; }
  if (!name) { setBuilderStatus('wfStatus', '請輸入名稱', false); return; }
  try {
    const res = await api(`/private/workflows/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({ name, is_active: true }),
    });
    setBuilderStatus('wfStatus', `✓ workflow 建好 id=${res.id.slice(0, 12)}`);
    // 重新載 workflow 下拉,並自動選中
    await loadWorkflowsForProject(projectId);
    $('projectSelect').value = projectId;
    $('workflowSelect').value = res.id;
    await loadGraph(res.id);
  } catch (e) {
    setBuilderStatus('wfStatus', `✗ ${e.message}`, false);
  }
}

async function addNodeToWorkflow() {
  const wfId = state.currentWorkflowId;
  if (!wfId) { setBuilderStatus('addNodeStatus', '請先在上方 dropdown 選 workflow', false); return; }
  const contentId = $('ncSelect').value;
  if (!contentId) { setBuilderStatus('addNodeStatus', '請選 NodeContent 模板', false); return; }
  try {
    const res = await api(`/private/workflows/${wfId}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: contentId }),
    });
    setBuilderStatus('addNodeStatus', `✓ 已加入 node_id=${res.id.slice(0, 12)}`);
    await loadGraph(wfId);
    refreshEdgeSelects();
  } catch (e) {
    setBuilderStatus('addNodeStatus', `✗ ${e.message}`, false);
  }
}

function refreshEdgeSelects() {
  const src = $('edgeSource');
  const tgt = $('edgeTarget');
  src.innerHTML = '<option value="">-- 來源節點 --</option>';
  tgt.innerHTML = '<option value="">-- 目標節點 --</option>';
  for (const n of state.nodes) {
    const c = state.contentsById[n.node_content_id] || {};
    const label = `[${c.type || '?'}] ${c.name || n.id.slice(0, 8)}`;
    for (const sel of [src, tgt]) {
      const opt = document.createElement('option');
      opt.value = n.id;
      opt.textContent = label;
      sel.appendChild(opt);
    }
  }
}

// ------------------------------------------------------------
// 一鍵 seed:巢狀 Parser + API query demo
// ------------------------------------------------------------

async function seedComplexDemo() {
  const projectId = $('bWorkflowProject').value;
  if (!projectId) { setBuilderStatus('seedStatus', '請先在上方選專案', false); return; }
  if (!state.token) { setBuilderStatus('seedStatus', '需要 JWT 登入', false); return; }

  const ts = Date.now().toString().slice(-6);
  const log = (msg) => setBuilderStatus('seedStatus', msg, true);

  try {
    log('1/4 建 5 個 NodeContent 模板...');

    const ncStart = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_start_${ts}`,
        type: 'start',
        args: {},
        is_active: true,
      }),
    });

    // Parser 1:把 flat input 轉成深巢狀結構
    const ncParserNorm = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_parser_normalize_${ts}`,
        type: 'parser',
        args: {
          rules: {
            profile: {
              user: {
                name: '${input.name}',
                is_vip: true,
                tags: ['${input.region}', 'premium'],
              },
              stats: {
                score: '${input.score}',
                passing: true,
              },
            },
            lookup_key: '${input.name}',
          },
        },
        is_active: true,
      }),
    });

    // API call:GET httpbin 帶 query (不要 body)
    const ncApi = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_api_fetch_${ts}`,
        type: 'api_call',
        args: {
          url: 'https://httpbin.org/get',
          method: 'GET',
          query: {
            name: '${input.lookup_key}',
            vip: 'true',
            region_from: '${input.profile.user.tags}',
          },
          headers: { Accept: 'application/json' },
        },
        is_active: true,
      }),
    });

    // Parser 2:從 httpbin 巢狀回應中抽欄位重組
    const ncParserExtract = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_parser_extract_${ts}`,
        type: 'parser',
        args: {
          rules: {
            echoed: {
              name_received: '${input.args.name}',
              vip_flag: '${input.args.vip}',
              region_received: '${input.args.region_from}',
            },
            request_meta: {
              origin_ip: '${input.origin}',
              full_url: '${input.url}',
            },
            system: {
              status: 'ok',
              version: 1,
              audit: {
                pipeline: 'demo',
                hops: ['parser_normalize', 'api_fetch', 'parser_extract'],
              },
            },
          },
        },
        is_active: true,
      }),
    });

    const ncEnd = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_end_${ts}`,
        type: 'end',
        args: {},
        is_active: true,
      }),
    });

    log('2/4 建 workflow...');
    const wf = await api(`/private/workflows/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({
        name: `複雜 Demo (Parser+API query) ${ts}`,
        is_active: true,
        description: '示範巢狀 Parser 與 API node query',
      }),
    });

    log('3/4 加 5 個節點到 workflow...');
    const nodeStart = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncStart.id }),
    });
    const nodeNorm = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncParserNorm.id }),
    });
    const nodeApi = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncApi.id }),
    });
    const nodeExtract = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncParserExtract.id }),
    });
    const nodeEnd = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncEnd.id }),
    });

    log('4/4 連 4 條邊...');
    const edges = [
      [nodeStart.id, nodeNorm.id],
      [nodeNorm.id, nodeApi.id],
      [nodeApi.id, nodeExtract.id],
      [nodeExtract.id, nodeEnd.id],
    ];
    for (const [s, t] of edges) {
      await api(`/private/workflows/${wf.id}/edges`, {
        method: 'POST',
        body: JSON.stringify({
          source_node_id: s,
          target_node_id: t,
          edge_type: 'default',
        }),
      });
    }

    // 重整 dropdown + 自動載入 + 預填初始輸入
    await loadWorkflowsForProject(projectId);
    $('projectSelect').value = projectId;
    $('workflowSelect').value = wf.id;
    await loadGraph(wf.id);
    $('initialInput').value = JSON.stringify(
      { name: 'Alice', region: 'TW', score: 95 },
      null, 2
    );

    log(`✓ 完成!workflow id=${wf.id.slice(0, 12)}... 已自動載入,initial input 已預填,按「Run (private/JWT)」就能跑`);
  } catch (e) {
    setBuilderStatus('seedStatus', `✗ 失敗: ${e.message}`, false);
  }
}

// ------------------------------------------------------------
// 一鍵 seed:for_each loop + API per item demo
// ------------------------------------------------------------

async function seedLoopDemo() {
  const projectId = $('bWorkflowProject').value;
  if (!projectId) { setBuilderStatus('seedLoopStatus', '請先在上方選專案', false); return; }
  if (!state.token) { setBuilderStatus('seedLoopStatus', '需要 JWT 登入', false); return; }

  const ts = Date.now().toString().slice(-6);
  const log = (msg) => setBuilderStatus('seedLoopStatus', msg, true);

  try {
    log('1/4 建 4 個 NodeContent 模板...');

    const ncStart = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_loop_start_${ts}`,
        type: 'start',
        args: {},
        is_active: true,
      }),
    });

    const ncLoop = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_loop_${ts}`,
        type: 'loop',
        args: {
          mode: 'for_each',
          items_path: 'input.items',
          max_iter: 1000,
        },
        is_active: true,
      }),
    });

    // 每個 item 打一次 httpbin,query 帶 item 的 name
    const ncApi = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_loop_api_${ts}`,
        type: 'api_call',
        args: {
          url: 'https://httpbin.org/anything',
          method: 'GET',
          query: {
            name: '${input.item.name}',
            amount: '${input.item.amount}',
            region: '${input.region}',
            iter: '${input.index}',
          },
          headers: { Accept: 'application/json' },
        },
        is_active: true,
      }),
    });

    const ncEnd = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `demo_loop_end_${ts}`,
        type: 'end',
        args: {},
        is_active: true,
      }),
    });

    log('2/4 建 workflow...');
    const wf = await api(`/private/workflows/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({
        name: `迴圈 Demo (for_each + API) ${ts}`,
        is_active: true,
        description: '示範 loop 節點 for_each 模式,每個 item 打一次 API',
      }),
    });

    log('3/4 加 4 個節點...');
    const nodeStart = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncStart.id }),
    });
    const nodeLoop = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncLoop.id }),
    });
    const nodeApi = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncApi.id }),
    });
    const nodeEnd = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST',
      body: JSON.stringify({ node_content_id: ncEnd.id }),
    });

    log('4/4 連 4 條邊 (含 body→loop 回連)...');
    // start → loop (default)
    await api(`/private/workflows/${wf.id}/edges`, {
      method: 'POST',
      body: JSON.stringify({
        source_node_id: nodeStart.id,
        target_node_id: nodeLoop.id,
        edge_type: 'default',
      }),
    });
    // loop → api (label=iter)
    await api(`/private/workflows/${wf.id}/edges`, {
      method: 'POST',
      body: JSON.stringify({
        source_node_id: nodeLoop.id,
        target_node_id: nodeApi.id,
        edge_type: 'default',
        label: 'iter',
      }),
    });
    // api → loop (回連,讓迴圈再跑一輪)
    await api(`/private/workflows/${wf.id}/edges`, {
      method: 'POST',
      body: JSON.stringify({
        source_node_id: nodeApi.id,
        target_node_id: nodeLoop.id,
        edge_type: 'default',
      }),
    });
    // loop → end (label=done)
    await api(`/private/workflows/${wf.id}/edges`, {
      method: 'POST',
      body: JSON.stringify({
        source_node_id: nodeLoop.id,
        target_node_id: nodeEnd.id,
        edge_type: 'default',
        label: 'done',
      }),
    });

    await loadWorkflowsForProject(projectId);
    $('projectSelect').value = projectId;
    $('workflowSelect').value = wf.id;
    await loadGraph(wf.id);
    $('initialInput').value = JSON.stringify(
      {
        items: [
          { name: 'A', amount: 10 },
          { name: 'B', amount: 20 },
          { name: 'C', amount: 30 },
        ],
        region: 'TW',
      },
      null, 2
    );

    log(`✓ 完成!workflow id=${wf.id.slice(0, 12)}... 預期 loop 跑 3 輪,end 拿到 results=[3 個 httpbin 回應]`);
  } catch (e) {
    setBuilderStatus('seedLoopStatus', `✗ 失敗: ${e.message}`, false);
  }
}

// ------------------------------------------------------------
// 一鍵 seed:loop + 巢狀 parser + if_else 全特性 demo
// 結構:start → loop(for_each orders)
//          ├ iter → parser_norm → check_amount(if_else)
//          │           ├ true  → api_vip    ─┐
//          │           └ false → api_normal ─┤
//          │←─── 兩條 api 都回連 loop ──────┘
//          └ done → end
// ------------------------------------------------------------

async function seedFullDemo() {
  const projectId = $('bWorkflowProject').value;
  if (!projectId) { setBuilderStatus('seedFullStatus', '請先在上方選專案', false); return; }
  if (!state.token) { setBuilderStatus('seedFullStatus', '需要 JWT 登入', false); return; }

  const ts = Date.now().toString().slice(-6);
  const log = (msg) => setBuilderStatus('seedFullStatus', msg, true);

  try {
    log('1/4 建 7 個 NodeContent 模板...');

    const ncStart = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_start_${ts}`,
        type: 'start',
        args: {},
        is_active: true,
      }),
    });

    // loop:對 input.orders 每筆跑一輪
    const ncLoop = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_loop_${ts}`,
        type: 'loop',
        args: {
          mode: 'for_each',
          items_path: 'input.orders',
          max_iter: 1000,
        },
        is_active: true,
      }),
    });

    // parser:把當前 item 包成巢狀結構,順便 spread 外層 region / index
    const ncParser = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_parser_norm_${ts}`,
        type: 'parser',
        args: {
          rules: {
            profile: {
              customer: '${input.item.customer}',
              order: {
                amount: '${input.item.amount}',
                currency: 'TWD',
                is_high_value: true,
              },
              tags: ['${input.region}', 'demo'],
            },
            meta: {
              iter_index: '${input.index}',
              region: '${input.region}',
            },
          },
        },
        is_active: true,
      }),
    });

    // if_else:判斷金額是否 > 1000
    const ncCheck = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_check_amount_${ts}`,
        type: 'if_else',
        args: {
          condition: 'input.profile.order.amount > 1000',
        },
        is_active: true,
      }),
    });

    // api_vip:走 VIP 流程
    const ncApiVip = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_api_vip_${ts}`,
        type: 'api_call',
        args: {
          url: 'https://httpbin.org/anything',
          method: 'POST',
          query: { tier: 'vip', region: '${input.meta.region}' },
          body: {
            customer: '${input.profile.customer}',
            amount: '${input.profile.order.amount}',
            currency: '${input.profile.order.currency}',
            tier: 'vip',
            iter: '${input.meta.iter_index}',
          },
          headers: { 'Content-Type': 'application/json' },
        },
        is_active: true,
      }),
    });

    // api_normal:走一般流程
    const ncApiNormal = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_api_normal_${ts}`,
        type: 'api_call',
        args: {
          url: 'https://httpbin.org/anything',
          method: 'POST',
          query: { tier: 'normal', region: '${input.meta.region}' },
          body: {
            customer: '${input.profile.customer}',
            amount: '${input.profile.order.amount}',
            currency: '${input.profile.order.currency}',
            tier: 'normal',
            iter: '${input.meta.iter_index}',
          },
          headers: { 'Content-Type': 'application/json' },
        },
        is_active: true,
      }),
    });

    const ncEnd = await api('/private/node-contents', {
      method: 'POST',
      body: JSON.stringify({
        name: `full_end_${ts}`,
        type: 'end',
        args: {},
        is_active: true,
      }),
    });

    log('2/4 建 workflow...');
    const wf = await api(`/private/workflows/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({
        name: `全特性 Demo (loop + 巢狀 parser + if_else) ${ts}`,
        is_active: true,
        description: 'loop 對 orders 每筆 → parser 巢狀化 → if_else 分流 VIP/一般 API → 回連 loop',
      }),
    });

    log('3/4 加 7 個節點...');
    const nodeStart = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncStart.id }),
    });
    const nodeLoop = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncLoop.id }),
    });
    const nodeParser = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncParser.id }),
    });
    const nodeCheck = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncCheck.id }),
    });
    const nodeApiVip = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncApiVip.id }),
    });
    const nodeApiNormal = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncApiNormal.id }),
    });
    const nodeEnd = await api(`/private/workflows/${wf.id}/nodes`, {
      method: 'POST', body: JSON.stringify({ node_content_id: ncEnd.id }),
    });

    log('4/4 連 8 條邊 (含 2 條 api→loop 回連)...');
    const edges = [
      // start → loop
      { s: nodeStart.id, t: nodeLoop.id, type: 'default', label: null },
      // loop → parser  (iter 分支)
      { s: nodeLoop.id, t: nodeParser.id, type: 'default', label: 'iter' },
      // parser → check
      { s: nodeParser.id, t: nodeCheck.id, type: 'default', label: null },
      // check → api_vip (true)
      { s: nodeCheck.id, t: nodeApiVip.id, type: 'default', label: 'true' },
      // check → api_normal (false)
      { s: nodeCheck.id, t: nodeApiNormal.id, type: 'default', label: 'false' },
      // api_vip → loop (回連)
      { s: nodeApiVip.id, t: nodeLoop.id, type: 'default', label: null },
      // api_normal → loop (回連)
      { s: nodeApiNormal.id, t: nodeLoop.id, type: 'default', label: null },
      // loop → end (done)
      { s: nodeLoop.id, t: nodeEnd.id, type: 'default', label: 'done' },
    ];
    for (const e of edges) {
      await api(`/private/workflows/${wf.id}/edges`, {
        method: 'POST',
        body: JSON.stringify({
          source_node_id: e.s,
          target_node_id: e.t,
          edge_type: e.type,
          label: e.label,
        }),
      });
    }

    await loadWorkflowsForProject(projectId);
    $('projectSelect').value = projectId;
    $('workflowSelect').value = wf.id;
    await loadGraph(wf.id);
    $('initialInput').value = JSON.stringify(
      {
        orders: [
          { customer: 'Alice', amount: 1500 },
          { customer: 'Bob',   amount: 300 },
          { customer: 'Carol', amount: 2500 },
        ],
        region: 'TW',
      },
      null, 2
    );

    log(`✓ 完成!workflow id=${wf.id.slice(0, 12)}... 預期:Alice/Carol → vip API,Bob → normal API,end.results 有 3 筆`);
  } catch (e) {
    setBuilderStatus('seedFullStatus', `✗ 失敗: ${e.message}`, false);
  }
}

// ------------------------------------------------------------
// 一鍵 seed:Workflow A — 訂單批次處理(全 8 種 node + switch value mode)
// 結構:start → loop(for_each orders)
//        ├ iter → switch(value, input.item.status)
//        │          ├ paid    → api_ship ─────────────┐
//        │          ├ pending → if(amount > threshold)│
//        │          │             ├ true  → manual    │
//        │          │             │           ├ approve → api_charge ─┤
//        │          │             │           └ reject  → api_cancel ─┤
//        │          │             └ false → api_auto_charge ──────────┤
//        │          ├ refund  → api_refund ───────────────────────────┤
//        │          └ unknown → parser_unknown ───────────────────────┤
//        │   ← 所有分支回連 loop ───────────────────────────────────────┘
//        └ done → api_notify → end
// ------------------------------------------------------------

async function seedWorkflowA() {
  const projectId = $('bWorkflowProject').value;
  if (!projectId) { setBuilderStatus('seedWfAStatus', '請先在上方選專案', false); return; }
  if (!state.token) { setBuilderStatus('seedWfAStatus', '需要 JWT 登入', false); return; }

  const ts = Date.now().toString().slice(-6);
  const log = (msg) => setBuilderStatus('seedWfAStatus', msg, true);

  const createNc = (payload) => api('/private/node-contents', {
    method: 'POST',
    body: JSON.stringify({ is_active: true, ...payload }),
  });

  try {
    log('1/4 建 13 個 NodeContent 模板...');

    const nc = {};
    nc.start = await createNc({ name: `A_start_${ts}`, type: 'start', args: {} });

    nc.loop = await createNc({
      name: `A_loop_orders_${ts}`,
      type: 'loop',
      args: { mode: 'for_each', items_path: 'input.orders', max_iter: 100 },
    });

    nc.switch = await createNc({
      name: `A_switch_status_${ts}`,
      type: 'switch',
      args: {
        mode: 'value',
        value_path: 'input.item.status',
        cases: [
          { label: 'paid', match: 'paid' },
          { label: 'pending', match: 'pending' },
          { label: 'refund', match: 'refund' },
        ],
        default_label: 'unknown',
      },
    });

    nc.ship = await createNc({
      name: `A_ship_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'ship', order: '${input.item.id}' },
        body: { order: '${input.item.id}', amount: '${input.item.amount}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.ifHigh = await createNc({
      name: `A_if_high_amount_${ts}`,
      type: 'if_else',
      args: { condition: 'input.item.amount > input.threshold' },
    });

    nc.manual = await createNc({
      name: `A_manual_review_${ts}`,
      type: 'manual',
      args: { instruction: '請審核高額訂單', timeout_seconds: 3600 },
    });

    nc.charge = await createNc({
      name: `A_charge_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'charge' },
        body: { order: '${input.item.id}', amount: '${input.item.amount}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.cancel = await createNc({
      name: `A_cancel_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'cancel' },
        body: { order: '${input.item.id}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.autoCharge = await createNc({
      name: `A_auto_charge_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'auto_charge' },
        body: { order: '${input.item.id}', amount: '${input.item.amount}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.refund = await createNc({
      name: `A_refund_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'refund' },
        body: { order: '${input.item.id}', amount: '${input.item.amount}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.parserUnknown = await createNc({
      name: `A_parser_unknown_${ts}`,
      type: 'parser',
      args: {
        rules: {
          unknown_order: '${input.item.id}',
          unknown_status: '${input.item.status}',
          iter_index: '${input.index}',
          note: 'order status not recognized',
        },
      },
    });

    nc.notify = await createNc({
      name: `A_notify_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'notify' },
        body: { to: '${input.notify_email}', processed_count: '${input.total}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.end = await createNc({ name: `A_end_${ts}`, type: 'end', args: {} });

    log('2/4 建 workflow...');
    const wf = await api(`/private/workflows/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({
        name: `WfA 訂單批次處理 (switch value+loop+if+manual) ${ts}`,
        is_active: true,
        description: 'switch value mode + for_each loop + if_else + 多分支 manual，全 8 種 node type',
      }),
    });

    log('3/4 加 13 個節點...');
    const node = {};
    for (const key of Object.keys(nc)) {
      node[key] = await api(`/private/workflows/${wf.id}/nodes`, {
        method: 'POST',
        body: JSON.stringify({ node_content_id: nc[key].id }),
      });
    }

    log('4/4 連 18 條邊 (含 6 條回連 loop)...');
    const edges = [
      { s: node.start.id,         t: node.loop.id,           label: null      },
      { s: node.loop.id,          t: node.switch.id,         label: 'iter'    },
      { s: node.loop.id,          t: node.notify.id,         label: 'done'    },
      { s: node.switch.id,        t: node.ship.id,           label: 'paid'    },
      { s: node.switch.id,        t: node.ifHigh.id,         label: 'pending' },
      { s: node.switch.id,        t: node.refund.id,         label: 'refund'  },
      { s: node.switch.id,        t: node.parserUnknown.id,  label: 'unknown' },
      { s: node.ship.id,          t: node.loop.id,           label: null      },
      { s: node.ifHigh.id,        t: node.manual.id,         label: 'true'    },
      { s: node.ifHigh.id,        t: node.autoCharge.id,     label: 'false'   },
      { s: node.manual.id,        t: node.charge.id,         label: 'approve' },
      { s: node.manual.id,        t: node.cancel.id,         label: 'reject'  },
      { s: node.charge.id,        t: node.loop.id,           label: null      },
      { s: node.cancel.id,        t: node.loop.id,           label: null      },
      { s: node.autoCharge.id,    t: node.loop.id,           label: null      },
      { s: node.refund.id,        t: node.loop.id,           label: null      },
      { s: node.parserUnknown.id, t: node.loop.id,           label: null      },
      { s: node.notify.id,        t: node.end.id,            label: null      },
    ];
    for (const e of edges) {
      await api(`/private/workflows/${wf.id}/edges`, {
        method: 'POST',
        body: JSON.stringify({
          source_node_id: e.s,
          target_node_id: e.t,
          edge_type: 'default',
          label: e.label,
        }),
      });
    }

    await loadWorkflowsForProject(projectId);
    $('projectSelect').value = projectId;
    $('workflowSelect').value = wf.id;
    await loadGraph(wf.id);
    $('initialInput').value = JSON.stringify({
      orders: [
        { id: 'A001', status: 'paid',    amount: 12000 },
        { id: 'A002', status: 'pending', amount: 50000 },
        { id: 'A003', status: 'pending', amount: 500   },
        { id: 'A004', status: 'refund',  amount: 8000  },
        { id: 'A005', status: 'weird',   amount: 100   },
      ],
      threshold: 10000,
      notify_email: 'ops@example.com',
    }, null, 2);

    log(`✓ wf=${wf.id.slice(0,12)}... 預期:A001→ship,A002→manual(approve→charge / reject→cancel),A003→auto_charge,A004→refund,A005→unknown,最後 notify`);
  } catch (e) {
    setBuilderStatus('seedWfAStatus', `✗ 失敗: ${e.message}`, false);
  }
}

// ------------------------------------------------------------
// 一鍵 seed:Workflow B — 履歷篩選(switch expression + while loop)
// 結構:start → loop_cand(for_each candidates)
//        ├ iter → switch_grade(expression)
//        │          ├ A → manual ─ approve   → schedule    ─┐
//        │          │       └ reschedule → reschedule_api ─┤
//        │          ├ B → add_pool ─────────────────────────┤
//        │          └ C → loop_retry(while max_iter=3)      │
//        │                  ├ iter → recheck → (回 loop_retry)
//        │                  └ done → parser_eliminated ────┤
//        │   ← 所有分支回連 loop_cand ────────────────────────┘
//        └ done → if_done(input.candidates[0].score > 60)
//                   ├ true  → send_summary → end
//                   └ false → alert_recruiter → end
// ------------------------------------------------------------

async function seedWorkflowB() {
  const projectId = $('bWorkflowProject').value;
  if (!projectId) { setBuilderStatus('seedWfBStatus', '請先在上方選專案', false); return; }
  if (!state.token) { setBuilderStatus('seedWfBStatus', '需要 JWT 登入', false); return; }

  const ts = Date.now().toString().slice(-6);
  const log = (msg) => setBuilderStatus('seedWfBStatus', msg, true);

  const createNc = (payload) => api('/private/node-contents', {
    method: 'POST',
    body: JSON.stringify({ is_active: true, ...payload }),
  });

  try {
    log('1/4 建 14 個 NodeContent 模板...');

    const nc = {};
    nc.start = await createNc({ name: `B_start_${ts}`, type: 'start', args: {} });

    nc.loopCand = await createNc({
      name: `B_loop_candidates_${ts}`,
      type: 'loop',
      args: { mode: 'for_each', items_path: 'input.candidates', max_iter: 100 },
    });

    nc.switchGrade = await createNc({
      name: `B_switch_grade_${ts}`,
      type: 'switch',
      args: {
        mode: 'expression',
        cases: [
          { when: 'input.item.score >= 90', label: 'A' },
          { when: 'input.item.score >= 60', label: 'B' },
        ],
        default_label: 'C',
      },
    });

    nc.manual = await createNc({
      name: `B_manual_interview_${ts}`,
      type: 'manual',
      args: { instruction: '高分候選人請選擇處理方式 (approve / reschedule)', timeout_seconds: 3600 },
    });

    nc.schedule = await createNc({
      name: `B_schedule_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'schedule' },
        body: { candidate: '${input.item.name}', score: '${input.item.score}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.reschedule = await createNc({
      name: `B_reschedule_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'reschedule' },
        body: { candidate: '${input.item.name}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.addPool = await createNc({
      name: `B_add_pool_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'add_pool' },
        body: { candidate: '${input.item.name}', score: '${input.item.score}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    // while loop:用 stop_condition="False" + max_iter=3 強制跑 3 輪
    // (parser 沒有算術,沒辦法在 body 內 increment counter,所以靠 max_iter 收尾)
    nc.loopRetry = await createNc({
      name: `B_loop_retry_${ts}`,
      type: 'loop',
      args: { mode: 'while', stop_condition: 'False', max_iter: 3 },
    });

    nc.recheck = await createNc({
      name: `B_recheck_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'recheck', iter: '${input.index}' },
        body: { candidate: '${input.item.name}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.parserElim = await createNc({
      name: `B_parser_eliminated_${ts}`,
      type: 'parser',
      args: {
        rules: {
          eliminated_candidate: '${input.item.name}',
          final_score: '${input.item.score}',
          recheck_attempts: '${input.total}',
          note: 'eliminated after retries exhausted',
        },
      },
    });

    nc.ifDone = await createNc({
      name: `B_if_has_top_${ts}`,
      type: 'if_else',
      args: { condition: 'input.candidates[0].score > 60' },
    });

    nc.sendSummary = await createNc({
      name: `B_send_summary_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'summary' },
        body: { processed: '${input.total}' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.alertRecruiter = await createNc({
      name: `B_alert_recruiter_${ts}`,
      type: 'api_call',
      args: {
        url: 'https://httpbin.org/anything',
        method: 'POST',
        query: { action: 'alert' },
        body: { reason: 'no top candidate' },
        headers: { 'Content-Type': 'application/json' },
      },
    });

    nc.end = await createNc({ name: `B_end_${ts}`, type: 'end', args: {} });

    log('2/4 建 workflow...');
    const wf = await api(`/private/workflows/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({
        name: `WfB 履歷篩選 (switch expression+while loop) ${ts}`,
        is_active: true,
        description: 'switch expression mode + 巢狀 while loop(靠 max_iter 收尾) + 多分支 manual + if_else，全 8 種 node type',
      }),
    });

    log('3/4 加 14 個節點...');
    const node = {};
    for (const key of Object.keys(nc)) {
      node[key] = await api(`/private/workflows/${wf.id}/nodes`, {
        method: 'POST',
        body: JSON.stringify({ node_content_id: nc[key].id }),
      });
    }

    log('4/4 連 19 條邊 (含 4 條回連 loop_cand + 1 條回連 loop_retry)...');
    const edges = [
      { s: node.start.id,          t: node.loopCand.id,    label: null         },
      { s: node.loopCand.id,       t: node.switchGrade.id, label: 'iter'       },
      { s: node.loopCand.id,       t: node.ifDone.id,      label: 'done'       },
      { s: node.switchGrade.id,    t: node.manual.id,      label: 'A'          },
      { s: node.switchGrade.id,    t: node.addPool.id,     label: 'B'          },
      { s: node.switchGrade.id,    t: node.loopRetry.id,   label: 'C'          },
      { s: node.manual.id,         t: node.schedule.id,    label: 'approve'    },
      { s: node.manual.id,         t: node.reschedule.id,  label: 'reschedule' },
      { s: node.schedule.id,       t: node.loopCand.id,    label: null         },
      { s: node.reschedule.id,     t: node.loopCand.id,    label: null         },
      { s: node.addPool.id,        t: node.loopCand.id,    label: null         },
      { s: node.loopRetry.id,      t: node.recheck.id,     label: 'iter'       },
      { s: node.loopRetry.id,      t: node.parserElim.id,  label: 'done'       },
      { s: node.recheck.id,        t: node.loopRetry.id,   label: null         },
      { s: node.parserElim.id,     t: node.loopCand.id,    label: null         },
      { s: node.ifDone.id,         t: node.sendSummary.id, label: 'true'       },
      { s: node.ifDone.id,         t: node.alertRecruiter.id, label: 'false'   },
      { s: node.sendSummary.id,    t: node.end.id,         label: null         },
      { s: node.alertRecruiter.id, t: node.end.id,         label: null         },
    ];
    for (const e of edges) {
      await api(`/private/workflows/${wf.id}/edges`, {
        method: 'POST',
        body: JSON.stringify({
          source_node_id: e.s,
          target_node_id: e.t,
          edge_type: 'default',
          label: e.label,
        }),
      });
    }

    await loadWorkflowsForProject(projectId);
    $('projectSelect').value = projectId;
    $('workflowSelect').value = wf.id;
    await loadGraph(wf.id);
    $('initialInput').value = JSON.stringify({
      candidates: [
        { name: 'Alice', score: 95 },
        { name: 'Bob',   score: 70 },
        { name: 'Carol', score: 30 },
      ],
    }, null, 2);

    log(`✓ wf=${wf.id.slice(0,12)}... 預期:Alice→manual(approve→schedule / reschedule→reschedule),Bob→add_pool,Carol→while loop 3 輪→淘汰,最後 send_summary(if_done true)`);
  } catch (e) {
    setBuilderStatus('seedWfBStatus', `✗ 失敗: ${e.message}`, false);
  }
}

async function addEdge() {
  const wfId = state.currentWorkflowId;
  if (!wfId) { setBuilderStatus('addEdgeStatus', '請先載入 workflow', false); return; }
  const source = $('edgeSource').value;
  const target = $('edgeTarget').value;
  if (!source || !target) { setBuilderStatus('addEdgeStatus', '請選來源 / 目標', false); return; }
  const payload = {
    source_node_id: source,
    target_node_id: target,
    edge_type: $('edgeType').value || 'default',
    label: $('edgeLabel').value.trim() || null,
  };
  try {
    await api(`/private/workflows/${wfId}/edges`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setBuilderStatus('addEdgeStatus', '✓ 邊已建立');
    await loadGraph(wfId);
    refreshEdgeSelects();
  } catch (e) {
    setBuilderStatus('addEdgeStatus', `✗ ${e.message}`, false);
  }
}

// ------------------------------------------------------------
// Wire up DOM
// ------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
  $('baseUrl').value = state.baseUrl;
  $('baseUrl').addEventListener('change', () => {
    state.baseUrl = $('baseUrl').value.trim();
    localStorage.setItem('baseUrl', state.baseUrl);
  });
  $('btnPing').addEventListener('click', ping);
  $('btnLogin').addEventListener('click', login);
  $('btnLogout').addEventListener('click', logout);
  $('btnReload').addEventListener('click', loadProjects);
  $('projectSelect').addEventListener('change', (e) => loadWorkflowsForProject(e.target.value));
  $('workflowSelect').addEventListener('change', (e) => {
    if (e.target.value) loadGraph(e.target.value);
  });
  $('btnLoadGraph').addEventListener('click', () => loadGraph($('manualWfId').value.trim()));
  $('btnFetchKey').addEventListener('click', fetchApiKey);
  $('btnExecutePublic').addEventListener('click', executePublic);
  $('btnExecutePrivate').addEventListener('click', executePrivate);
  $('btnRefreshLogs').addEventListener('click', refreshLogs);
  $('autoPoll').addEventListener('change', () => {
    if ($('autoPoll').checked && state.executionId) startPolling();
    else stopPolling();
  });
  $('btnApprove').addEventListener('click', submitApproval);

  // --- Builder ---
  $('btnToggleBuilder').addEventListener('click', () => {
    $('builderBody').classList.toggle('hidden');
  });
  $('btnNcPreset').addEventListener('click', applyArgsPreset);
  $('ncType').addEventListener('change', applyArgsPreset);
  $('btnCreateNc').addEventListener('click', createNodeContent);
  $('btnReloadNc').addEventListener('click', loadNodeContents);
  $('btnCreateWf').addEventListener('click', createWorkflow);
  $('btnAddNode').addEventListener('click', addNodeToWorkflow);
  $('btnAddEdge').addEventListener('click', addEdge);
  $('btnSeedDemo').addEventListener('click', seedComplexDemo);
  $('btnSeedLoopDemo').addEventListener('click', seedLoopDemo);
  $('btnSeedFullDemo').addEventListener('click', seedFullDemo);
  $('btnSeedWfA').addEventListener('click', seedWorkflowA);
  $('btnSeedWfB').addEventListener('click', seedWorkflowB);
  applyArgsPreset(); // 預設帶入 start 的 args
  if (state.token) {
    loadNodeContents();
    loadProjectsIntoBuilder();
  }

  // 回填 client_id
  const savedClientId = localStorage.getItem('authClientId');
  if (savedClientId) $('authClientId').value = savedClientId;

  refreshAuthUI();
  if (state.token) loadProjects();
  ping();
});
