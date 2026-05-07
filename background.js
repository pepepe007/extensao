// ===== ABRIR SIDE PANEL AO CLICAR NO ÍCONE =====
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  .catch(e => console.error('sidePanel error:', e));

// ============================================
// FacebookPoster - background.js (v5 - IMAGE FIX)
// ============================================

let postingState = {
  active: false,
  stopRequested: false,
  currentIndex: 0,
  totalGroups: 0,
  successCount: 0,
  errorCount: 0,
  logs: [],
  groups: [],
  text: '',
  mediaFiles: [],
  config: {}
};

// ===== LISTENERS =====
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case 'startPosting':
      startPostingJob(request.groups, request.text, request.mediaFiles, request.config);
      sendResponse({ started: true });
      return false;

    case 'stopPosting':
      postingState.stopRequested = true;
      addLog('⏹️ Parando após o post atual...');
      sendResponse({ stopped: true });
      return false;

    case 'getState':
      sendResponse({
        active: postingState.active,
        currentIndex: postingState.currentIndex,
        totalGroups: postingState.totalGroups,
        successCount: postingState.successCount,
        errorCount: postingState.errorCount,
        logs: postingState.logs.slice(-100)
      });
      return false;

    case 'clearLogs':
      postingState.logs = [];
      sendResponse({ cleared: true });
      return false;

    case 'postToGroup':
      handlePostToGroup(request.group, request.text, request.mediaFiles || [])
        .then(result => sendResponse(result))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true;
  }
});

function addLog(msg) {
  const time = new Date().toLocaleTimeString('pt-BR');
  const line = `[${time}] ${msg}`;
  postingState.logs.push(line);
  chrome.runtime.sendMessage({ action: 'logUpdate', log: line }).catch(() => {});
}

function processSpintax(text) {
  let result = text;
  let safety = 0;
  while (result.includes('{') && result.includes('}') && safety < 50) {
    result = result.replace(/\{([^{}]+)\}/g, (match, content) => {
      const options = content.split('|');
      return options[Math.floor(Math.random() * options.length)].trim();
    });
    safety++;
  }
  return result;
}

// ===== JOB DE POSTAGEM =====
async function startPostingJob(groups, text, mediaFiles, config) {
  if (postingState.active) {
    addLog('⚠️ Já existe uma postagem em andamento.');
    return;
  }

  postingState = {
    active: true, stopRequested: false, currentIndex: 0,
    totalGroups: groups.length, successCount: 0, errorCount: 0,
    logs: [], groups, text, mediaFiles, config
  };

  const delay = Math.max(30, parseInt(config['delay-seconds']) || 60);
  const randomDelay = config['random-delay'] !== false;
  const skipOnError = config['skip-on-error'] !== false;
  const useSpintax = config['use-spintax'] === true;

  addLog(`🚀 Iniciando postagem em ${groups.length} grupos...`);
  addLog(`⚙️ Delay: ${delay}s | Spintax: ${useSpintax ? 'SIM' : 'NÃO'} | Mídia: ${mediaFiles.length}`);
  broadcastState();

  for (let i = 0; i < groups.length; i++) {
    if (postingState.stopRequested) { addLog('⏹️ Interrompido.'); break; }

    postingState.currentIndex = i;
    const group = groups[i];
    const currentText = useSpintax ? processSpintax(text) : text;

    addLog(`📝 [${i + 1}/${groups.length}] Postando em: ${group.name}...`);
    broadcastState();

    try {
      const result = await postToGroupFast(group, currentText, mediaFiles);
      if (result.success) {
        postingState.successCount++;
        addLog(`✅ [${i + 1}/${groups.length}] Sucesso: ${group.name}`);
      } else {
        postingState.errorCount++;
        addLog(`❌ [${i + 1}/${groups.length}] Erro em ${group.name}: ${result.error}`);
        if (!skipOnError) { addLog('⛔ Parando.'); break; }
      }
    } catch (err) {
      postingState.errorCount++;
      addLog(`❌ [${i + 1}/${groups.length}] Exceção: ${err.message}`);
      if (!skipOnError) break;
    }

    broadcastState();

    if (i < groups.length - 1 && !postingState.stopRequested) {
      const actualDelay = randomDelay ? delay + Math.floor(Math.random() * 31) - 15 : delay;
      const finalDelay = Math.max(30, actualDelay);
      addLog(`⏳ Aguardando ${finalDelay}s...`);
      for (let s = finalDelay; s > 0; s--) {
        if (postingState.stopRequested) break;
        chrome.runtime.sendMessage({ action: 'countdown', remaining: s }).catch(() => {});
        await sleep(1000);
      }
    }
  }

  postingState.currentIndex = groups.length;
  addLog(`🏁 Finalizado! ✅ ${postingState.successCount} sucesso | ❌ ${postingState.errorCount} erros`);
  postingState.active = false;
  broadcastState();
}

function broadcastState() {
  chrome.runtime.sendMessage({
    action: 'stateUpdate',
    state: {
      active: postingState.active,
      currentIndex: postingState.currentIndex,
      totalGroups: postingState.totalGroups,
      successCount: postingState.successCount,
      errorCount: postingState.errorCount
    }
  }).catch(() => {});
}

// ===== POSTAGEM =====
async function postToGroupFast(group, text, mediaFiles) {
  let tabId = null;
  try {
    const tab = await chrome.tabs.create({ url: group.url, active: true });
    tabId = tab.id;
    await waitForTabLoad(tabId, 25000);
    await sleep(3000);

    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: postInGroup,
      args: [text, mediaFiles]
    });

    await sleep(3000);
    try { await chrome.tabs.remove(tabId); } catch(e) {}

    if (results?.[0]?.result) return results[0].result;
    return { success: false, error: 'Sem resposta' };
  } catch (err) {
    if (tabId) try { await chrome.tabs.remove(tabId); } catch(e) {}
    return { success: false, error: err.message };
  }
}

async function handlePostToGroup(group, text, mediaFiles) {
  return postToGroupFast(group, text, mediaFiles);
}

function waitForTabLoad(tabId, timeout = 25000) {
  return new Promise((resolve) => {
    let done = false;
    const listener = (id, changeInfo) => {
      if (id === tabId && changeInfo.status === 'complete' && !done) {
        done = true;
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(() => {
      if (!done) { done = true; chrome.tabs.onUpdated.removeListener(listener); resolve(); }
    }, timeout);
  });
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

// ===== FUNÇÃO INJETADA NO FACEBOOK =====
async function postInGroup(text, mediaFiles) {
  try {
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    async function waitFor(fn, timeout = 10000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const el = fn();
        if (el) return el;
        await sleep(400);
      }
      return null;
    }

    // ---- PASSO 1: Abrir compositor ----
    let composerOpened = false;
    const textMatches = [
      'escreva algo', 'write something', 'no que você está pensando',
      "what's on your mind", 'criar uma publicação', 'create a post',
      'criar publicação', 'o que você tem em mente'
    ];

    const allSpans = document.querySelectorAll('span');
    for (const span of allSpans) {
      if (composerOpened) break;
      const txt = span.textContent.toLowerCase().trim();
      if (textMatches.some(m => txt.includes(m))) {
        const btn = span.closest('[role="button"]') || span.closest('[tabindex="0"]') || span.parentElement;
        if (btn) { btn.click(); await sleep(2000); composerOpened = true; }
      }
    }

    if (!composerOpened) {
      const pagelets = ['div[data-pagelet="GroupInlineComposer"]', 'div[data-pagelet="ProfileComposer"]'];
      for (const sel of pagelets) {
        const el = document.querySelector(sel);
        if (el) {
          (el.querySelector('[role="button"]') || el).click();
          await sleep(2000); composerOpened = true; break;
        }
      }
    }

    if (!composerOpened) {
      const btns = document.querySelectorAll('div[role="button"]');
      for (const div of btns) {
        const rect = div.getBoundingClientRect();
        if (rect.width > 300 && rect.height > 30 && rect.height < 80) {
          const inner = div.textContent.toLowerCase();
          if (inner.length < 100 && (inner.includes('escreva') || inner.includes('write') || inner.includes('publicação') || inner.includes('post') || inner.includes('pensando') || inner.includes('mind'))) {
            div.click(); await sleep(2000); composerOpened = true; break;
          }
        }
      }
    }

    // ---- PASSO 2: Encontrar textbox ----
    const textBox = await waitFor(() => {
      const selectors = [
        'div[role="dialog"] div[contenteditable="true"][role="textbox"]',
        'div[role="dialog"] div[contenteditable="true"][data-lexical-editor="true"]',
        'div[role="dialog"] div[contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
        'div[contenteditable="true"][data-lexical-editor="true"]',
        'div[contenteditable="true"]'
      ];
      for (const sel of selectors) {
        const els = document.querySelectorAll(sel);
        for (const el of els) {
          const r = el.getBoundingClientRect();
          if (r.width > 150 && r.height > 20 && r.top > 0 && r.top < window.innerHeight) return el;
        }
      }
      return null;
    }, 10000);

    if (!textBox) return { success: false, error: 'Não encontrou caixa de texto' };

    // ---- PASSO 3: Inserir texto ----
    textBox.focus();
    await sleep(500);
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    await sleep(200);

    const inserted = document.execCommand('insertText', false, text);
    await sleep(500);

    if (!inserted || textBox.textContent.trim().length < 10) {
      textBox.innerHTML = '';
      await sleep(200);
      textBox.focus();
      await sleep(200);
      const clipData = new DataTransfer();
      clipData.setData('text/plain', text);
      textBox.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipData, bubbles: true, cancelable: true }));
      await sleep(500);

      if (textBox.textContent.trim().length < 10) {
        textBox.textContent = text;
        textBox.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertText', bubbles: true }));
        await sleep(500);
      }
    }

    await sleep(1000);

    // ---- PASSO 4: Upload mídia via PASTE (método que funciona no FB) ----
    if (mediaFiles && mediaFiles.length > 0) {
      let mediaSuccess = 0;

      for (let i = 0; i < mediaFiles.length; i++) {
        try {
          const media = mediaFiles[i];

          // Converte dataUrl em blob
          const response = await fetch(media.dataUrl);
          const blob = await response.blob();
          const mime = media.mimeType || (media.type === 'video' ? 'video/mp4' : 'image/jpeg');
          const ext = media.type === 'video' ? 'mp4' : 'jpg';
          const fileName = media.name || `media_${i}.${ext}`;
          const file = new File([blob], fileName, { type: mime });

          // MÉTODO 1: Paste via ClipboardEvent no textbox
          textBox.focus();
          await sleep(300);

          const dt = new DataTransfer();
          dt.items.add(file);

          const pasteEvent = new ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            clipboardData: dt
          });

          textBox.dispatchEvent(pasteEvent);
          await sleep(2000);

          // Verifica se apareceu preview de imagem
          const dialog = document.querySelector('div[role="dialog"]');
          const previewImgs = dialog ? dialog.querySelectorAll('img[src*="blob:"]') : [];
          if (previewImgs.length > 0) {
            mediaSuccess++;
            continue;
          }

          // MÉTODO 2: Drop event no textbox
          const dropDt = new DataTransfer();
          dropDt.items.add(file);

          const dragEnterEvent = new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dropDt });
          const dragOverEvent = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dropDt });
          const dropEvent = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dropDt });

          textBox.dispatchEvent(dragEnterEvent);
          await sleep(200);
          textBox.dispatchEvent(dragOverEvent);
          await sleep(200);
          textBox.dispatchEvent(dropEvent);
          await sleep(2000);

          // Verifica novamente
          const previewImgs2 = dialog ? dialog.querySelectorAll('img[src*="blob:"]') : [];
          if (previewImgs2.length > 0) {
            mediaSuccess++;
            continue;
          }

          // MÉTODO 3: Clica no botão foto/vídeo e usa input file
          let photoBtn = null;
          const ctx = dialog || document;
          const allBtns = ctx.querySelectorAll('div[role="button"], [aria-label]');
          for (const btn of allBtns) {
            const label = (btn.getAttribute('aria-label') || '').toLowerCase();
            if (label.includes('foto') || label.includes('photo') || label.includes('vídeo') || label.includes('video')) {
              const r = btn.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) { photoBtn = btn; break; }
            }
          }

          if (photoBtn) {
            photoBtn.click();
            await sleep(1500);

            const fileInput = await waitFor(() => {
              const inputs = document.querySelectorAll('input[type="file"]');
              for (const inp of inputs) {
                const accept = (inp.getAttribute('accept') || '').toLowerCase();
                if (accept.includes('image') || accept.includes('video') || accept.includes('*')) return inp;
              }
              return inputs.length > 0 ? inputs[inputs.length - 1] : null;
            }, 5000);

            if (fileInput) {
              const fileDt = new DataTransfer();
              fileDt.items.add(file);
              fileInput.files = fileDt.files;

              // Dispara múltiplos eventos para garantir que React capte
              fileInput.dispatchEvent(new Event('change', { bubbles: true }));
              fileInput.dispatchEvent(new Event('input', { bubbles: true }));

              // Hack React: força setter nativo
              const nativeInputValueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files');
              if (nativeInputValueSetter && nativeInputValueSetter.set) {
                nativeInputValueSetter.set.call(fileInput, fileDt.files);
                fileInput.dispatchEvent(new Event('change', { bubbles: true }));
              }

              await sleep(3000);
              mediaSuccess++;
            }
          }

        } catch (mediaErr) {
          console.log('FacebookPoster: erro mídia item ' + i, mediaErr);
        }
      }

      // Espera extra para processamento das imagens
      if (mediaSuccess > 0) {
        const extraWait = Math.min(3000 + (mediaSuccess * 2000), 15000);
        await sleep(extraWait);
      }
    }

    // ---- PASSO 5: Publicar ----
    await sleep(1500);

    const publishBtn = await waitFor(() => {
      const candidates = document.querySelectorAll('div[role="button"], button');
      for (const btn of candidates) {
        const txt = btn.textContent.trim().toLowerCase();
        const label = (btn.getAttribute('aria-label') || '').toLowerCase();
        if (['publicar','publish','post','postar'].includes(txt) ||
            ['publicar','publish','post','postar'].includes(label)) {
          const r = btn.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            const disabled = btn.getAttribute('aria-disabled') === 'true' || btn.closest('[aria-disabled="true"]');
            if (!disabled) return btn;
          }
        }
      }
      return null;
    }, 15000);

    if (!publishBtn) return { success: false, error: 'Botão publicar não encontrado' };

    publishBtn.click();
    await sleep(3000);
    return { success: true };

  } catch (err) {
    return { success: false, error: err.message };
  }
}
