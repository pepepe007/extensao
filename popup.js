// ============================================
// FacebookPoster - popup.js (v5 - COM COUNTDOWN)
// ============================================

let groups = [];
let presets = {};
let templates = {};
let config = {};
let mediaFiles = [];

// ===== INICIALIZAÇÃO =====
document.addEventListener('DOMContentLoaded', async () => {
  await loadAllData();
  renderGroups();
  renderPresets();
  renderTemplates();
  setupTabs();
  setupEventListeners();
  updateCount();
  updateCharCount();
  syncWithBackground();
});

// ===== LISTENER DE MENSAGENS DO BACKGROUND (com countdown) =====
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'stateUpdate') {
    updateUIFromState(msg.state);
  }
  if (msg.action === 'logUpdate') {
    appendLog(msg.log);
  }
  if (msg.action === 'countdown') {
    const remaining = msg.remaining;
    const statusEl = document.getElementById('status');
    const progressText = document.getElementById('progress-text');
    if (remaining > 0) {
      const mins = Math.floor(remaining / 60);
      const secs = remaining % 60;
      const timeStr = mins > 0 ? `${mins}m ${secs.toString().padStart(2, '0')}s` : `${secs}s`;
      if (statusEl) {
        statusEl.textContent = `⏳ Próximo post em ${timeStr}...`;
        statusEl.className = 'status warning';
      }
    }
  }
});

// ===== SYNC COM BACKGROUND =====
function syncWithBackground() {
  chrome.runtime.sendMessage({ action: 'getState' }, (response) => {
    if (chrome.runtime.lastError) return;
    if (response) {
      updateUIFromState(response);
      if (response.logs && response.logs.length > 0) {
        const log = document.getElementById('log-area');
        if (log) log.textContent = response.logs.join('\n') + '\n';
      }
    }
  });
}

function updateUIFromState(state) {
  if (!state) return;
  const btnStart = document.getElementById('btn-start');
  const btnStop = document.getElementById('btn-stop');

  if (state.active) {
    if (btnStart) btnStart.disabled = true;
    if (btnStop) btnStop.disabled = false;
    updateProgress(state.currentIndex + 1, state.totalGroups);
    showStatus(`🚀 Postando... ${state.currentIndex + 1}/${state.totalGroups} (✅${state.successCount} ❌${state.errorCount})`, 'info');
  } else {
    if (btnStart) btnStart.disabled = false;
    if (btnStop) btnStop.disabled = true;
    if (state.totalGroups > 0 && state.currentIndex >= state.totalGroups) {
      updateProgress(state.totalGroups, state.totalGroups);
      showStatus(`🏁 Concluído: ✅${state.successCount} ❌${state.errorCount}`, state.successCount > 0 ? 'success' : 'error');
    }
  }
}

// ===== TABS =====
function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    });
  });
}

// ===== STORAGE =====
async function loadAllData() {
  return new Promise(resolve => {
    chrome.storage.local.get(['fp_groups', 'fp_presets', 'fp_templates', 'fp_config'], data => {
      groups = Array.isArray(data.fp_groups) ? data.fp_groups : [];
      presets = (data.fp_presets && typeof data.fp_presets === 'object') ? data.fp_presets : {};
      templates = (data.fp_templates && typeof data.fp_templates === 'object') ? data.fp_templates : {};
      config = (data.fp_config && typeof data.fp_config === 'object') ? data.fp_config : {
        'delay-seconds': 60,
        'max-posts': 50,
        'random-delay': true,
        'skip-on-error': true,
        'use-spintax': false
      };

      const delayEl = document.getElementById('delay-seconds');
      const maxEl = document.getElementById('max-posts');
      const randomEl = document.getElementById('random-delay');
      const skipEl = document.getElementById('skip-on-error');
      const spintaxEl = document.getElementById('use-spintax');
      if (delayEl) delayEl.value = config['delay-seconds'] || 60;
      if (maxEl) maxEl.value = config['max-posts'] || 50;
      if (randomEl) randomEl.checked = config['random-delay'] !== false;
      if (skipEl) skipEl.checked = config['skip-on-error'] !== false;
      if (spintaxEl) spintaxEl.checked = config['use-spintax'] === true;

      resolve();
    });
  });
}

function saveAll() {
  chrome.storage.local.set({
    fp_groups: groups,
    fp_presets: presets,
    fp_templates: templates,
    fp_config: config
  });
}

function readConfigFromUI() {
  config = {
    'delay-seconds': parseInt(document.getElementById('delay-seconds')?.value) || 60,
    'max-posts': parseInt(document.getElementById('max-posts')?.value) || 50,
    'random-delay': document.getElementById('random-delay')?.checked !== false,
    'skip-on-error': document.getElementById('skip-on-error')?.checked !== false,
    'use-spintax': document.getElementById('use-spintax')?.checked === true
  };
}

// ===== EVENT LISTENERS =====
function setupEventListeners() {
  document.getElementById('btn-add-group')?.addEventListener('click', addGroup);
  document.getElementById('group-url')?.addEventListener('keypress', e => { if (e.key === 'Enter') addGroup(); });
  document.getElementById('btn-fetch-groups')?.addEventListener('click', fetchGroups);
  document.getElementById('btn-select-all')?.addEventListener('click', () => toggleAll(true));
  document.getElementById('btn-select-none')?.addEventListener('click', () => toggleAll(false));
  document.getElementById('btn-save-preset')?.addEventListener('click', savePreset);
  document.getElementById('btn-save-template')?.addEventListener('click', saveTemplate);
  document.getElementById('post-text')?.addEventListener('input', updateCharCount);

  document.getElementById('btn-save-config')?.addEventListener('click', () => {
    readConfigFromUI();
    saveAll();
    showStatus('⚙️ Configurações salvas!', 'success');
  });

  ['delay-seconds', 'max-posts'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => { readConfigFromUI(); saveAll(); });
  });
  ['random-delay', 'skip-on-error', 'use-spintax'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => { readConfigFromUI(); saveAll(); });
  });

  document.getElementById('btn-clear-log')?.addEventListener('click', () => {
    const log = document.getElementById('log-area');
    if (log) log.textContent = '';
    chrome.runtime.sendMessage({ action: 'clearLogs' });
  });

  document.getElementById('btn-start')?.addEventListener('click', startPosting);
  document.getElementById('btn-stop')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'stopPosting' });
    showStatus('⏹️ Parando...', 'warning');
  });

  document.getElementById('btn-add-media')?.addEventListener('click', () => {
    document.getElementById('media-input').click();
  });
  document.getElementById('media-input')?.addEventListener('change', handleMediaInput);
  document.getElementById('btn-clear-media')?.addEventListener('click', clearAllMedia);
}

// ===== MÍDIA =====
function handleMediaInput(e) {
  const files = e.target.files;
  if (!files || files.length === 0) return;
  for (const file of files) {
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) continue;
    const reader = new FileReader();
    reader.onload = ev => {
      mediaFiles.push({ dataUrl: ev.target.result, type: isImage ? 'image' : 'video', name: file.name, mimeType: file.type });
      renderMediaPreview();
    };
    reader.readAsDataURL(file);
  }
  e.target.value = '';
}

function removeMedia(index) {
  mediaFiles.splice(index, 1);
  renderMediaPreview();
}

function clearAllMedia() {
  mediaFiles = [];
  renderMediaPreview();
}

function renderMediaPreview() {
  const container = document.getElementById('media-preview');
  const clearBtn = document.getElementById('btn-clear-media');
  if (!container) return;

  if (mediaFiles.length === 0) {
    container.innerHTML = '';
    if (clearBtn) clearBtn.style.display = 'none';
    return;
  }

  if (clearBtn) clearBtn.style.display = 'inline-block';

  container.innerHTML = mediaFiles.map((m, i) => {
    const badge = m.type === 'video' ? '🎬' : '🖼';
    const content = m.type === 'image'
      ? `<img src="${m.dataUrl}" alt="${m.name}">`
      : `<video src="${m.dataUrl}" muted></video>`;
    return `<div class="media-thumb">${content}<span class="media-badge">${badge}</span><button class="media-remove" data-index="${i}">✕</button></div>`;
  }).join('') + `<span class="media-count">${mediaFiles.length} arquivo(s)</span>`;

  container.querySelectorAll('.media-remove').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      removeMedia(parseInt(btn.dataset.index));
    });
  });
}

// ===== GRUPOS =====
function addGroup() {
  const input = document.getElementById('group-url');
  const url = input.value.trim();
  if (!url) return;
  const match = url.match(/facebook\.com\/groups\/([^\/\?\#]+)/);
  if (!match) { showStatus('❌ URL inválida.', 'error'); return; }
  const id = match[1];
  if (['feed','discover','joins','notifications','settings','create','search'].includes(id)) {
    showStatus('❌ Grupo inválido.', 'error');
    return;
  }
  if (groups.find(g => g.id === id)) {
    showStatus('⚠️ Já adicionado.', 'warning');
    return;
  }
  groups.push({ id, name: id, url: `https://www.facebook.com/groups/${id}`, selected: true });
  saveAll();
  renderGroups();
  updateCount();
  input.value = '';
  showStatus('✅ Grupo adicionado!', 'success');
}

function fetchGroupName(groupId) {
  return new Promise((resolve) => {
    const url = `https://www.facebook.com/groups/${groupId}/`;
    chrome.tabs.create({ url, active: false }, tab => {
      const tabId = tab.id;
      let resolved = false;
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          try { chrome.tabs.remove(tabId); } catch(e) {}
          resolve(groupId);
        }
      }, 15000);
      const listener = (updatedTabId, changeInfo) => {
        if (updatedTabId === tabId && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          setTimeout(() => {
            chrome.scripting.executeScript({
              target: { tabId },
              func: () => {
                let t = document.title || '';
                t = t.replace(/\s*\|\s*Facebook.*$/i, '').replace(/\s*[-–—]\s*Facebook.*$/i, '').trim();
                if (!t || t === 'Facebook') {
                  const h = document.querySelector('h1');
                  if (h) t = h.textContent?.trim() || '';
                }
                if (!t || t === 'Facebook') {
                  const o = document.querySelector('meta[property="og:title"]');
                  if (o) t = o.content?.trim() || '';
                }
                return t || '';
              }
            }).then(r => {
              if (!resolved) {
                resolved = true;
                clearTimeout(timeout);
                try { chrome.tabs.remove(tabId); } catch(e) {}
                const n = r?.[0]?.result || '';
                resolve(n && n !== 'Facebook' && n.length > 1 ? n : groupId);
              }
            }).catch(() => {
              if (!resolved) {
                resolved = true;
                clearTimeout(timeout);
                try { chrome.tabs.remove(tabId); } catch(e) {}
                resolve(groupId);
              }
            });
          }, 2500);
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
    });
  });
}

async function fetchGroups() {
  showStatus('🔄 Buscando grupos...', 'info');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url?.includes('facebook.com')) {
      showStatus('❌ Abra o Facebook primeiro.', 'error');
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const seen = new Set();
        const ignore = new Set(['feed','discover','joins','notifications','settings','create','search','your_groups','suggested','browse','membership_questions']);
        const found = [];
        document.querySelectorAll('a[href*="/groups/"]').forEach(link => {
          try {
            const m = link.href.match(/facebook\.com\/groups\/([^\/\?\&\#]+)/);
            if (!m) return;
            const id = m[1];
            if (ignore.has(id) || seen.has(id) || /^\d{1,5}$/.test(id)) return;
            seen.add(id);
            found.push(id);
          } catch(e) {}
        });
        return found;
      }
    });

    const detectedIds = results?.[0]?.result || [];
    if (detectedIds.length === 0) {
      showStatus('⚠️ Nenhum grupo. Role a sidebar e tente novamente.', 'warning');
      return;
    }

    const newIds = detectedIds.filter(id => !groups.find(g => g.id === id));
    const existingNoName = groups.filter(g => /^\d+$/.test(g.name) || g.name === g.id);
    const toResolve = [...newIds, ...existingNoName.map(g => g.id)];

    if (toResolve.length === 0) {
      showStatus(`ℹ️ ${detectedIds.length} grupos já na lista.`, 'info');
      return;
    }

    newIds.forEach(id => {
      groups.push({ id, name: '⏳ Carregando...', url: `https://www.facebook.com/groups/${id}`, selected: true });
    });
    saveAll();
    renderGroups();
    updateCount();

    let done = 0;
    for (const id of toResolve) {
      const name = await fetchGroupName(id);
      const g = groups.find(x => x.id === id);
      if (g && name?.length > 1) {
        let cn = name.replace(/\s+/g, ' ').trim();
        if (cn.length > 60) cn = cn.substring(0, 57) + '...';
        g.name = cn;
      }
      done++;
      showStatus(`🔄 Resolvendo nomes... (${done}/${toResolve.length})`, 'info');
      renderGroups();
      saveAll();
      if (done < toResolve.length) await new Promise(r => setTimeout(r, 1000));
    }
    updateCount();
    showStatus(`✅ ${newIds.length} novos grupos, ${toResolve.length} nomes resolvidos.`, 'success');
  } catch (err) {
    showStatus('❌ Erro: ' + err.message, 'error');
  }
}

function toggleAll(state) {
  groups.forEach(g => g.selected = state);
  saveAll();
  renderGroups();
  updateCount();
}

function renderGroups() {
  const list = document.getElementById('group-list');
  if (!list) return;

  if (groups.length === 0) {
    list.innerHTML = '<div class="empty">Nenhum grupo adicionado.</div>';
    return;
  }

  list.innerHTML = groups.map((g, i) => `
    <div class="group-item ${g.selected ? 'selected' : ''}">
      <label>
        <input type="checkbox" ${g.selected ? 'checked' : ''} data-index="${i}">
        <span class="group-name" title="${g.url}">${g.name}</span>
      </label>
      <button class="btn-remove" data-index="${i}">✕</button>
    </div>
  `).join('');

  list.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', e => {
      groups[parseInt(e.target.dataset.index)].selected = e.target.checked;
      saveAll();
      renderGroups();
      updateCount();
    });
  });

  list.querySelectorAll('.btn-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      groups.splice(parseInt(btn.dataset.index), 1);
      saveAll();
      renderGroups();
      updateCount();
    });
  });
}

function updateCount() {
  const el = document.getElementById('group-count');
  const s = groups.filter(g => g.selected).length;
  if (el) el.textContent = `${s} de ${groups.length} grupos selecionados`;
}

// ===== PRESETS =====
function savePreset() {
  const nameInput = document.getElementById('preset-name');
  const name = nameInput?.value?.trim();
  if (!name) { showStatus('⚠️ Digite o nome do preset.', 'warning'); return; }
  const ids = groups.filter(g => g.selected).map(g => g.id);
  if (ids.length === 0) { showStatus('⚠️ Selecione grupos.', 'warning'); return; }
  presets[name] = ids;
  saveAll();
  renderPresets();
  if (nameInput) nameInput.value = '';
  showStatus(`✅ Preset "${name}" salvo com ${ids.length} grupos!`, 'success');
}

function loadPreset(name) {
  const ids = presets[name] || [];
  groups.forEach(g => g.selected = ids.includes(g.id));
  saveAll();
  renderGroups();
  updateCount();
  showStatus(`📁 Preset "${name}" carregado.`, 'info');
}

function deletePreset(name) {
  if (!confirm(`Deletar preset "${name}"?`)) return;
  delete presets[name];
  saveAll();
  renderPresets();
  showStatus(`🗑 Preset "${name}" deletado.`, 'info');
}

function renderPresets() {
  const c = document.getElementById('preset-list');
  if (!c) return;
  const n = Object.keys(presets);
  if (n.length === 0) {
    c.innerHTML = '<div class="empty">Nenhum preset salvo.</div>';
    return;
  }
  c.innerHTML = n.map(x => `
    <div class="preset-item">
      <span class="preset-name">${x} (${presets[x].length})</span>
      <button class="btn-load-preset" data-name="${x}">Carregar</button>
      <button class="btn-delete-preset" data-name="${x}">✕</button>
    </div>
  `).join('');
  c.querySelectorAll('.btn-load-preset').forEach(b => b.addEventListener('click', () => loadPreset(b.dataset.name)));
  c.querySelectorAll('.btn-delete-preset').forEach(b => b.addEventListener('click', () => deletePreset(b.dataset.name)));
}

// ===== TEMPLATES =====
function saveTemplate() {
  const nameInput = document.getElementById('template-name');
  const name = nameInput?.value?.trim();
  if (!name) { showStatus('⚠️ Digite o nome do template.', 'warning'); return; }
  const text = document.getElementById('post-text')?.value || '';
  if (!text) { showStatus('⚠️ Escreva algo na aba Post primeiro.', 'warning'); return; }
  templates[name] = text;
  saveAll();
  renderTemplates();
  if (nameInput) nameInput.value = '';
  showStatus(`✅ Template "${name}" salvo!`, 'success');
}

function loadTemplate(name) {
  const el = document.getElementById('post-text');
  if (el && templates[name]) {
    el.value = templates[name];
    updateCharCount();
    showStatus(`📝 Template "${name}" carregado.`, 'info');
  }
}

function deleteTemplate(name) {
  if (!confirm(`Deletar template "${name}"?`)) return;
  delete templates[name];
  saveAll();
  renderTemplates();
  showStatus(`🗑 Template "${name}" deletado.`, 'info');
}

function renderTemplates() {
  const c = document.getElementById('template-list');
  if (!c) return;
  const n = Object.keys(templates);
  if (n.length === 0) {
    c.innerHTML = '<div class="empty">Nenhum template salvo.</div>';
    return;
  }
  c.innerHTML = n.map(x => `
    <div class="template-item">
      <span class="template-name">${x}</span>
      <button class="btn-load-template" data-name="${x}">Carregar</button>
      <button class="btn-delete-template" data-name="${x}">✕</button>
    </div>
  `).join('');
  c.querySelectorAll('.btn-load-template').forEach(b => b.addEventListener('click', () => loadTemplate(b.dataset.name)));
  c.querySelectorAll('.btn-delete-template').forEach(b => b.addEventListener('click', () => deleteTemplate(b.dataset.name)));
}

function updateCharCount() {
  const t = document.getElementById('post-text')?.value || '';
  const c = document.getElementById('char-count');
  if (c) c.textContent = `${t.length} caracteres`;
}

// ===== INICIAR POSTAGEM =====
async function startPosting() {
  const selectedGroups = groups.filter(g => g.selected);
  const postText = document.getElementById('post-text')?.value?.trim();

  if (!postText) { showStatus('❌ Escreva o texto na aba Post.', 'error'); return; }
  if (selectedGroups.length === 0) { showStatus('❌ Selecione grupos.', 'error'); return; }

  readConfigFromUI();
  saveAll();

  const maxPosts = config['max-posts'] || 50;
  const toPost = selectedGroups.slice(0, maxPosts);

  // Limpa log
  const log = document.getElementById('log-area');
  if (log) log.textContent = '';

  // Envia pro background
  chrome.runtime.sendMessage({
    action: 'startPosting',
    groups: toPost,
    text: postText,
    mediaFiles: mediaFiles.map(m => ({
      dataUrl: m.dataUrl,
      type: m.type,
      name: m.name,
      mimeType: m.mimeType
    })),
    config: config
  });

  document.getElementById('btn-start').disabled = true;
  document.getElementById('btn-stop').disabled = false;
  showStatus('🚀 Postagem iniciada!', 'success');

  // Muda pra aba de log automaticamente
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  const logTab = document.querySelector('.tab-btn[data-tab="log"]');
  const logContent = document.getElementById('tab-log');
  if (logTab) logTab.classList.add('active');
  if (logContent) logContent.classList.add('active');
}

// ===== UI HELPERS =====
function appendLog(logLine) {
  const log = document.getElementById('log-area');
  if (!log) return;
  log.textContent += logLine + '\n';
  log.scrollTop = log.scrollHeight;
}

function updateProgress(current, total) {
  const bar = document.getElementById('progress-fill');
  const text = document.getElementById('progress-text');
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  if (bar) bar.style.width = pct + '%';
  if (text) text.textContent = `${current}/${total}`;
}

function showStatus(msg, type = 'info') {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = msg;
  el.className = 'status ' + type;
}
