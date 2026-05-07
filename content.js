chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'ping') {
    sendResponse({ alive: true });
    return true;
  }
  if (request.action === 'getGroupInfo') {
    const name = document.title.replace(' | Facebook', '').trim();
    sendResponse({ name });
    return true;
  }
});

console.log('⚡ FacebookPoster content script carregado em:', window.location.href);
